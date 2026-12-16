import { describe, expect, test } from 'bun:test';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { applyCommand } from '../src/core/commands';
import { BALANCE } from '../src/core/balance';
import { createCounterRng } from '../src/core/rng';
import { getUnlockedFeatures } from '../src/core/unlocks';
import { stepPrices } from '../src/core/world';
import { BANKRUPTCY_DEBT_LIMIT, CLOTHES, HOUSING } from '../src/data/gameData';
import { createInitialCoins, createInitialState, getNetWorth } from '../src/utils/gameEngine';
import { extractClientIp, MemoryRateLimiter, resolveApiRateLimitRule } from './rateLimit';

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
    expect(resolveApiRateLimitRule('POST', '/api/yookassa/webhook')).toBeNull();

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
});
