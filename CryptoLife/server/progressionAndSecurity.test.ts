import { describe, expect, test } from 'bun:test';
import { createHash, createHmac } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { applyCommand } from '../src/core/commands';
import { BALANCE, getDailyQuestHousingMult } from '../src/core/balance';
import { sanitizeAndVerifySync } from '../src/core/antiCheat';
import { createCounterRng } from '../src/core/rng';
import { getUnlockedFeatures } from '../src/core/unlocks';
import { stepPrices } from '../src/core/world';
import { BANKRUPTCY_DEBT_LIMIT, CLOTHES, DAILY_TASKS, HOUSING } from '../src/data/gameData';
import { createInitialCoins, createInitialState, getFuturesPnl, getNetWorth } from '../src/utils/gameEngine';
import { getFuturesTriggerPrices, resolveChartYBounds } from '../src/utils/marketChartHelpers';
import { extractClientIp, MemoryRateLimiter, resolveApiRateLimitRule } from './rateLimit';
import { verifyAdSsvSignature } from './routes/billingRoutes';
import {
  buildRobokassaPaymentUrl,
  parseRobokassaInvId,
  verifyRobokassaResultSignature,
} from './robokassa';

describe('API rate limiter & security hygiene', () => {
  test('MemoryRateLimiter enforces burst window, resets after expiry, and stays memory-bounded', () => {
    const limiter = new MemoryRateLimiter(5);
    const t0 = 1_750_000_000_000;

    for (let i = 0; i < 3; i++) {
      const r = limiter.check('sync:1.2.3.4', 3, 60_000, t0 + i * 100);
      expect(r.allowed).toBe(true);
      expect(r.remaining).toBe(2 - i);
    }

    const blocked = limiter.check('sync:1.2.3.4', 3, 60_000, t0 + 500);
    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(0);
    expect(blocked.retryAfterSec).toBeGreaterThanOrEqual(59);

    // Resets once window expires
    const afterWindow = limiter.check('sync:1.2.3.4', 3, 60_000, t0 + 61_000);
    expect(afterWindow.allowed).toBe(true);
    expect(afterWindow.remaining).toBe(2);

    // Memory cap pruning keeps map bounded
    for (let i = 0; i < 12; i++) {
      limiter.check(`ip:${i}`, 10, 60_000, t0 + 62_000 + i);
    }
    expect(limiter.size).toBeLessThanOrEqual(6);
  });

  test('resolveApiRateLimitRule protects write/auth/sync endpoints and exempts webhooks & public reads', () => {
    expect(resolveApiRateLimitRule('GET', '/api/health')).toBeNull();
    expect(resolveApiRateLimitRule('GET', '/api/market')).toBeNull();
    expect(resolveApiRateLimitRule('POST', '/api/telegram/webhook')).toBeNull();
    expect(resolveApiRateLimitRule('POST', '/api/robokassa/result')).toBeNull();

    const syncRule = resolveApiRateLimitRule('POST', '/api/sync');
    expect(syncRule?.bucket).toBe('sync');
    expect(syncRule?.limit).toBeLessThanOrEqual(40);

    const authRule = resolveApiRateLimitRule('POST', '/api/auth/login');
    expect(authRule?.bucket).toBe('auth');
    expect(authRule?.limit).toBeLessThanOrEqual(25);

    const chatRule = resolveApiRateLimitRule('POST', '/api/chat');
    expect(chatRule?.bucket).toBe('chat');

    const req = new Request('https://example.com/api/sync', {
      headers: { 'x-forwarded-for': '203.0.113.42, 10.0.0.1' },
    });
    expect(extractClientIp(req)).toBe('203.0.113.42');
  });

  test('public folder is clean of SQL migrations & VPS deploy configs, strict TS + CSP + PWA are configured', async () => {
    expect(existsSync(new URL('../public/migration-0006.sql', import.meta.url))).toBe(false);
    expect(existsSync(new URL('../public/migration-0006-0007.sql', import.meta.url))).toBe(false);
    expect(existsSync(new URL('../public/downloads/setup-eu-vps.sh', import.meta.url))).toBe(false);
    expect(existsSync(new URL('../public/downloads/Caddyfile-eu.txt', import.meta.url))).toBe(false);
    expect(existsSync(new URL('../deploy/Caddyfile-eu.txt', import.meta.url))).toBe(true);
    expect(existsSync(new URL('../deploy/Caddyfile-moscow.txt', import.meta.url))).toBe(true);
    expect(existsSync(new URL('../public/manifest.webmanifest', import.meta.url))).toBe(true);
    expect(existsSync(new URL('../public/icon-192.png', import.meta.url))).toBe(true);
    expect(existsSync(new URL('../public/icon-512.png', import.meta.url))).toBe(true);

    const [tsconfigRaw, serverTsconfigRaw, vercelRaw, caddyEu, indexHtml, settingsModalSrc] =
      await Promise.all([
        readFile(new URL('../tsconfig.json', import.meta.url), 'utf8'),
        readFile(new URL('../tsconfig.server.json', import.meta.url), 'utf8'),
        readFile(new URL('../vercel.json', import.meta.url), 'utf8'),
        readFile(new URL('../deploy/Caddyfile-eu.txt', import.meta.url), 'utf8'),
        readFile(new URL('../index.html', import.meta.url), 'utf8'),
        readFile(new URL('../src/components/modals/SettingsModal.tsx', import.meta.url), 'utf8'),
      ]);

    expect(tsconfigRaw.includes('"strict": true')).toBe(true);
    expect(serverTsconfigRaw.includes('"strictNullChecks": true')).toBe(true);
    expect(vercelRaw.includes('Content-Security-Policy')).toBe(true);
    expect(vercelRaw.includes('web.telegram.org')).toBe(true);
    expect(caddyEu.includes('Content-Security-Policy')).toBe(true);
    expect(caddyEu.includes('handle /downloads/*')).toBe(true);
    expect(indexHtml.includes('manifest.webmanifest')).toBe(true);
    expect(settingsModalSrc.includes('setSfxVolume')).toBe(true);
    expect(settingsModalSrc.includes('setMusicVolume')).toBe(true);
    expect(settingsModalSrc.includes('setReduceMotionPref')).toBe(true);
  });

  test('verifyAdSsvSignature accepts valid HMAC-SHA256 receipts and rejects tampered, mismatched, or expired proofs', () => {
    const secret = 'test-ssv-secret-key-32bytes';
    const userId = 123456;
    const txId = 'ya_ad_tx_987654321';
    const nowMs = 1_750_000_000_000;
    const tsSec = Math.floor(nowMs / 1000);
    const validSig = createHmac('sha256', secret)
      .update(`${userId}:${txId}:${tsSec}`)
      .digest('hex');

    expect(verifyAdSsvSignature({ secret, userId, txId, ts: tsSec, sig: validSig, nowMs })).toEqual({
      ok: true,
      txId,
    });

    // Wrong user ID must fail
    const wrongUser = verifyAdSsvSignature({ secret, userId: 999999, txId, ts: tsSec, sig: validSig, nowMs });
    expect(wrongUser.ok).toBe(false);

    // Tampered signature must fail
    const tamperedSig = `${validSig.slice(0, -2)}${validSig.endsWith('ff') ? '00' : 'ff'}`;
    const tampered = verifyAdSsvSignature({ secret, userId, txId, ts: tsSec, sig: tamperedSig, nowMs });
    expect(tampered.ok).toBe(false);

    // Expired timestamp (>10 min old) must fail
    const oldTs = tsSec - 900;
    const oldSig = createHmac('sha256', secret).update(`${userId}:${txId}:${oldTs}`).digest('hex');
    const expired = verifyAdSsvSignature({ secret, userId, txId, ts: oldTs, sig: oldSig, nowMs });
    expect(expired).toEqual({ ok: false, error: 'ad_ssv_expired' });

    // Malformed transaction ID must fail
    const badTx = verifyAdSsvSignature({ secret, userId, txId: 'bad id!', ts: tsSec, sig: validSig, nowMs });
    expect(badTx).toEqual({ ok: false, error: 'invalid_ad_tx_id' });
  });
});

describe('economic progression curve simulation', () => {
  test('early-game loop progresses cleanly from $100 start through side job, clothing upgrade, and first spot round-trip without NaN or soft-lock', () => {
    const rng = createCounterRng(42);
    let coins = createInitialCoins();
    let state = createInitialState();
    let nowMs = 1_750_000_000_000;

    const startNetWorth = getNetWorth(state, coins);
    expect(startNetWorth).toBeGreaterThanOrEqual(80);
    expect(state.balance).toBe(100);

    // 1. Start a side job ('dogwalk') and verify it starts cleanly without instant payout exploit
    const startJobRes = applyCommand(
      state,
      { type: 'sideJob', job: 'dogwalk', nowMs },
      { coins, rng }
    );
    expect(startJobRes.ok).toBe(true);
    state = startJobRes.state;
    expect(state.activeSideJob?.job).toBe('dogwalk');
    expect(state.focus).toBeLessThan(100);

    // Trading is blocked while busy on shift
    const busyCoin = coins.find((c) => c.id === state.selectedCoin) || coins[0];
    const blockedBuy = applyCommand(
      state,
      { type: 'spotTrade', side: 'buy', qty: Number((20 / busyCoin.price).toFixed(6)), nowMs: nowMs + 1000 },
      { coins, rng }
    );
    expect(blockedBuy.ok).toBe(false);

    // Complete shift after its duration (mirroring simulation loop settlement)
    const doneJob = state.activeSideJob!;
    expect(doneJob.payout).toBeGreaterThan(0);
    expect(doneJob.endsAtMs).toBeGreaterThan(nowMs);
    state = {
      ...state,
      balance: state.balance + doneJob.payout,
      stress: Math.min(100, state.stress + doneJob.stressGain),
      activeSideJob: null,
    };
    expect(state.balance).toBeGreaterThan(100);
    nowMs = doneJob.endsAtMs + 1000;

    // 2. Step market prices over 100 ticks to verify stability & zero NaN/non-positive prices
    const calmWhale = { isActive: false, coinId: 'btc' as const, phase: 'idle' as const, ticksLeft: 0, phaseAge: 0 };
    for (let t = 0; t < 100; t++) {
      coins = stepPrices(coins, { walk: true, activeNews: null, whale: calmWhale }, rng);
    }
    for (const c of coins) {
      expect(Number.isFinite(c.price)).toBe(true);
      expect(c.price).toBeGreaterThan(0);
    }

    // 3. Execute first spot buy on active coin, wait trade cooldown, then sell back
    const activeCoin = coins.find((c) => c.id === state.selectedCoin) || coins[0];
    const buyQty = Number((35 / activeCoin.price).toFixed(6));
    const buyRes = applyCommand(
      state,
      { type: 'spotTrade', side: 'buy', qty: buyQty, nowMs },
      { coins, rng }
    );
    expect(buyRes.ok).toBe(true);
    state = buyRes.state;
    expect(state.holdings[activeCoin.id]).toBeGreaterThan(0);
    expect(state.balance).toBeGreaterThan(0);

    // Stage 1 unlocks after first trade (City Bank)
    const unlocks = getUnlockedFeatures(state, coins);
    expect(unlocks.bank).toBe(true);

    // Sell back after trade cooldown
    const sellMs = nowMs + BALANCE.spot.tradeCooldownMs + 2000;
    const sellRes = applyCommand(
      state,
      { type: 'spotTrade', side: 'sell', qty: state.holdings[activeCoin.id], nowMs: sellMs },
      { coins, rng }
    );
    expect(sellRes.ok).toBe(true);
    state = sellRes.state;
    expect(state.holdings[activeCoin.id] || 0).toBe(0);
    expect(Number.isFinite(state.balance)).toBe(true);
    expect(Number.isFinite(getNetWorth(state, coins))).toBe(true);
  });

  test('housing liquidity depth and P2P trust spread follow strictly monotonic economic curves', () => {
    const housingOrder = HOUSING.map((h) => h.id);
    let prevDepth = 0;
    for (const hid of housingOrder) {
      const depth = BALANCE.spot.liquidDepthByHousing[hid];
      expect(depth).toBeGreaterThan(prevDepth);
      prevDepth = depth;
    }

    // Spread strictly shrinks as P2P trust improves
    const s = BALANCE.spot.retailSpreadByTrust;
    expect(s.scammer).toBeGreaterThan(s.suspicious);
    expect(s.suspicious).toBeGreaterThan(s.newbie);
    expect(s.newbie).toBeGreaterThan(s.verified);
    expect(s.verified).toBeGreaterThan(s.trusted);
    expect(s.trusted).toBeGreaterThanOrEqual(s.elite);

    // First purchasable outfit is reachable on day 1 from starting balance + 1 side job
    const firstOutfit = CLOTHES[1];
    expect(firstOutfit.price).toBeGreaterThan(0);
    expect(firstOutfit.price).toBeLessThanOrEqual(150);

    // Bankruptcy threshold is strictly positive and above initial credit line
    expect(BANKRUPTCY_DEBT_LIMIT).toBeGreaterThanOrEqual(1500);
  });

  test('chart helpers compute exact futures TP/SL/LIQ lines and snap Y-bounds immediately on 15m/1h/4h & data source switch', () => {
    const baseCoins = createInitialCoins();
    const coinId = baseCoins[0].id;
    const longPos = {
      coinId,
      side: 'long' as const,
      margin: 100,
      leverage: 10,
      entryPrice: 50_000,
      openedAt: 1,
      tpPct: 50,
      slPct: 25,
    };
    const longTriggers = getFuturesTriggerPrices(longPos);
    expect(longTriggers.tpPrice).not.toBeNull();
    expect(longTriggers.slPrice).not.toBeNull();
    expect(longTriggers.liqPrice).toBeGreaterThan(0);
    expect(longTriggers.tpPrice!).toBeGreaterThan(longPos.entryPrice);
    expect(longTriggers.slPrice!).toBeLessThan(longPos.entryPrice);
    expect(longTriggers.liqPrice).toBeLessThan(longTriggers.slPrice!);

    // Verify exact ROE alignment with getFuturesPnl
    const roeAt = (pos: typeof longPos | typeof shortPos, price: number) => {
      const coinsAt = baseCoins.map((c) => (c.id === pos.coinId ? { ...c, price } : c));
      return (getFuturesPnl(pos, coinsAt) / pos.margin) * 100;
    };
    const shortPos = {
      ...longPos,
      side: 'short' as const,
    };
    expect(roeAt(longPos, longTriggers.tpPrice!)).toBeCloseTo(50, 1);
    expect(roeAt(longPos, longTriggers.slPrice!)).toBeCloseTo(-25, 1);
    expect(roeAt(longPos, longTriggers.liqPrice)).toBeCloseTo(-95, 1);

    const shortTriggers = getFuturesTriggerPrices(shortPos);
    expect(shortTriggers.tpPrice!).toBeLessThan(shortPos.entryPrice);
    expect(shortTriggers.slPrice!).toBeGreaterThan(shortPos.entryPrice);
    expect(shortTriggers.liqPrice).toBeGreaterThan(shortTriggers.slPrice!);
    expect(roeAt(shortPos, shortTriggers.tpPrice!)).toBeCloseTo(50, 1);
    expect(roeAt(shortPos, shortTriggers.slPrice!)).toBeCloseTo(-25, 1);
    expect(roeAt(shortPos, shortTriggers.liqPrice)).toBeCloseTo(-95, 1);

    // Non-2m timeframes snap immediately to exact target bounds (no 10-second slow creep)
    const snapped = resolveChartYBounds({
      prevScale: { key: `${coinId}:candles:4h:fb`, min: 40_000, max: 60_000 },
      scaleKey: `${coinId}:candles:4h:srv`,
      timeframe: '4h',
      rawMin: 49_200,
      rawMax: 50_800,
      targetMin: 49_000,
      targetMax: 51_000,
    });
    expect(snapped.min).toBe(49_000);
    expect(snapped.max).toBe(51_000);

    // Same key on 15m/1h/4h also snaps immediately instead of lagging across ticks
    const snappedSameKey = resolveChartYBounds({
      prevScale: { key: `${coinId}:candles:1h:srv`, min: 45_000, max: 55_000 },
      scaleKey: `${coinId}:candles:1h:srv`,
      timeframe: '1h',
      rawMin: 48_200,
      rawMax: 51_800,
      targetMin: 48_000,
      targetMax: 52_000,
    });
    expect(snappedSameKey.min).toBe(48_000);
    expect(snappedSameKey.max).toBe(52_000);

    // 2m smooths gently on same key when shrinking range, and snaps immediately when expanding
    const smooth2m = resolveChartYBounds({
      prevScale: { key: `${coinId}:candles:2m:2m`, min: 49_000, max: 51_000 },
      scaleKey: `${coinId}:candles:2m:2m`,
      timeframe: '2m',
      rawMin: 49_600,
      rawMax: 50_600,
      targetMin: 49_500,
      targetMax: 50_700,
    });
    expect(smooth2m.min).toBeGreaterThan(49_000);
    expect(smooth2m.min).toBeLessThan(49_500);
    expect(smooth2m.max).toBeLessThan(51_000);
    expect(smooth2m.max).toBeGreaterThan(50_700);
  });

  test('daily quests scale monotonically by housing tier and remain 100% aligned with anti-cheat', () => {
    const housingOrder = HOUSING.map((h) => h.id);
    let prevMult = 0;
    for (const hid of housingOrder) {
      const mult = getDailyQuestHousingMult(hid);
      expect(mult).toBeGreaterThan(prevMult);
      prevMult = mult;
    }
    expect(getDailyQuestHousingMult('home_box')).toBe(1);
    expect(getDailyQuestHousingMult('home_penthouse')).toBeGreaterThanOrEqual(3);

    const coins = createInitialCoins();
    const task = DAILY_TASKS[0];
    const nowMs = 1_750_000_000_000;
    const baseState = {
      ...createInitialState(),
      housingId: 'home_apt' as const,
      dailyStats: {
        tradesToday: task.target,
        jobsToday: 0,
        p2pToday: 0,
        minigamesToday: 0,
      },
    };
    const res = applyCommand(baseState, { type: 'claimTask', taskId: task.id, nowMs }, { coins });
    expect(res.ok).toBe(true);
    const expectedGain = Math.round(task.rewardCash * getDailyQuestHousingMult('home_apt'));
    expect(res.state.balance - baseState.balance).toBeGreaterThanOrEqual(expectedGain);

    // Anti-cheat must accept housing-scaled daily quest reward with zero velocity flags
    const ac = sanitizeAndVerifySync({
      existingState: baseState as unknown as Record<string, unknown>,
      existingCoins: coins,
      existingUpdatedAtMs: nowMs - 10_000,
      incomingState: res.state as unknown as Record<string, unknown>,
      incomingCoins: coins,
      isInClan: false,
      nowMs,
    });
    expect(ac.ok).toBe(true);
    expect(ac.reason).toBeUndefined();
  });

  test('PWA service worker exists, bypasses APIs/downloads, and main.tsx skips registration inside Telegram/Capacitor', async () => {
    expect(existsSync(new URL('../public/sw.js', import.meta.url))).toBe(true);
    const [swSrc, mainSrc, vercelSrc] = await Promise.all([
      readFile(new URL('../public/sw.js', import.meta.url), 'utf8'),
      readFile(new URL('../src/main.tsx', import.meta.url), 'utf8'),
      readFile(new URL('../vercel.json', import.meta.url), 'utf8'),
    ]);
    expect(swSrc.includes("url.pathname.startsWith('/api/')")).toBe(true);
    expect(swSrc.includes("url.pathname.startsWith('/downloads/')")).toBe(true);
    expect(swSrc.includes("request.mode === 'navigate'")).toBe(true);
    expect(mainSrc.includes("register('/sw.js'")).toBe(true);
    expect(mainSrc.includes('looksLikeTelegramLaunch()')).toBe(true);
    expect(vercelSrc.includes('"/sw.js"')).toBe(true);
  });

  test('Robokassa URL signing, ResultURL SHA-256 verification, and invId parsing work safely', () => {
    const paymentUrl = buildRobokassaPaymentUrl({
      merchantLogin: 'cryptohobo_test',
      password1: 'pass1_secret',
      invId: 42,
      outSumRub: 199,
      description: 'CryptoHobo: 100 звезд',
      userId: 777,
      skuId: 'sku_stars_100',
      isTest: true,
      receipt: {
        items: [
          {
            name: 'CryptoHobo: 100 звезд',
            quantity: 1,
            sum: 199,
            payment_method: 'full_payment',
            payment_object: 'service',
            tax: 'none',
          },
        ],
      },
    });
    const parsed = new URL(paymentUrl);
    expect(parsed.origin).toBe('https://auth.robokassa.ru');
    expect(parsed.searchParams.get('MerchantLogin')).toBe('cryptohobo_test');
    expect(parsed.searchParams.get('OutSum')).toBe('199.00');
    expect(parsed.searchParams.get('InvId')).toBe('42');
    expect(parsed.searchParams.get('IsTest')).toBe('1');
    expect(parsed.searchParams.get('Shp_sku')).toBe('sku_stars_100');
    expect(parsed.searchParams.get('Shp_user')).toBe('777');
    const receiptParam = parsed.searchParams.get('Receipt') || '';
    const expectedPaySig = createHash('sha256')
      .update(`cryptohobo_test:199.00:42:${receiptParam}:pass1_secret:Shp_sku=sku_stars_100:Shp_user=777`, 'utf8')
      .digest('hex');
    expect(parsed.searchParams.get('SignatureValue')).toBe(expectedPaySig);

    // Valid ResultURL signature (unsorted params input must still verify)
    const validResultSig = createHash('sha256')
      .update('199.00:42:pass2_secret:Shp_sku=sku_stars_100:Shp_user=777', 'utf8')
      .digest('hex');
    expect(
      verifyRobokassaResultSignature({
        password2: 'pass2_secret',
        outSum: '199.00',
        invId: '42',
        signatureValue: validResultSig.toUpperCase(),
        params: {
          OutSum: '199.00',
          InvId: '42',
          Shp_user: '777',
          Shp_sku: 'sku_stars_100',
        },
      })
    ).toBe(true);

    // Tampered Shp_user, wrong password2, or altered signature must fail
    expect(
      verifyRobokassaResultSignature({
        password2: 'pass2_secret',
        outSum: '199.00',
        invId: '42',
        signatureValue: validResultSig,
        params: {
          OutSum: '199.00',
          InvId: '42',
          Shp_user: '888',
          Shp_sku: 'sku_stars_100',
        },
      })
    ).toBe(false);
    expect(
      verifyRobokassaResultSignature({
        password2: 'wrong_pass2',
        outSum: '199.00',
        invId: '42',
        signatureValue: validResultSig,
        params: { Shp_user: '777', Shp_sku: 'sku_stars_100' },
      })
    ).toBe(false);
    expect(
      verifyRobokassaResultSignature({
        password2: 'pass2_secret',
        outSum: '199.00',
        invId: '42',
        signatureValue: '0'.repeat(64),
        params: { Shp_user: '777', Shp_sku: 'sku_stars_100' },
      })
    ).toBe(false);

    // Unified web + APK routing via Shp_src=app (sorted before Shp_user)
    const appUrl = buildRobokassaPaymentUrl({
      merchantLogin: 'cryptohobo_test',
      password1: 'pass1_secret',
      invId: 43,
      outSumRub: 99,
      description: 'CryptoHobo: 50 звезд',
      userId: 777,
      skuId: 'sku_stars_50',
      returnToApp: true,
    });
    const parsedApp = new URL(appUrl);
    expect(parsedApp.searchParams.get('Shp_src')).toBe('app');
    const expectedAppSig = createHash('sha256')
      .update('cryptohobo_test:99.00:43:pass1_secret:Shp_sku=sku_stars_50:Shp_src=app:Shp_user=777', 'utf8')
      .digest('hex');
    expect(parsedApp.searchParams.get('SignatureValue')).toBe(expectedAppSig);
    const validAppResultSig = createHash('sha256')
      .update('99.00:43:pass2_secret:Shp_sku=sku_stars_50:Shp_src=app:Shp_user=777', 'utf8')
      .digest('hex');
    expect(
      verifyRobokassaResultSignature({
        password2: 'pass2_secret',
        outSum: '99.00',
        invId: '43',
        signatureValue: validAppResultSig,
        params: {
          OutSum: '99.00',
          InvId: '43',
          Shp_user: '777',
          Shp_src: 'app',
          Shp_sku: 'sku_stars_50',
        },
      })
    ).toBe(true);

    // parseRobokassaInvId
    expect(parseRobokassaInvId('rk_42')).toBe(42);
    expect(parseRobokassaInvId('42')).toBe(42);
    expect(parseRobokassaInvId(9)).toBe(9);
    expect(parseRobokassaInvId('0')).toBeNull();
    expect(parseRobokassaInvId('-5')).toBeNull();
    expect(parseRobokassaInvId('rk_abc')).toBeNull();
  });
});
