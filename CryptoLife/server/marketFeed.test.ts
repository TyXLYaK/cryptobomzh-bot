import { describe, expect, test } from 'bun:test';
import { PGlite } from '@electric-sql/pglite';
import {
  MARKET_WINDOW_TICKS,
  ServerMarketEngine,
  getGlobalMarketNews,
} from '../src/core/marketFeed';
import { matchSpotLimitOrders } from '../src/core/limitOrders';
import { applyCommand } from '../src/core/commands';
import { isP2PRateWithinCorridor } from '../src/core/p2pTrust';
import { settleFuturesPositionAtPrice } from '../src/core/futuresSettlement';
import { getPrestigeGameplayBonuses } from '../src/core/prestige';
import { buildCandleBuckets, CANDLE_TICKS, PRICE_TICK_MS } from '../src/core/world';
import { sanitizeAndVerifySync } from '../src/core/antiCheat';
import {
  createInitialState,
  createInitialCoins,
  getFuturesPnl,
  getMaxFocus,
  getMaxLimitOrders,
  getMaxStress,
  getSpotFeeRate,
} from '../src/utils/gameEngine';
import type { DbAdapter } from './db';
import {
  runOfflineLimitOrderSweep,
  settleOfflineSpotLimitOrdersForUser,
} from './offlineLimits';
import {
  buildClientCoinStats,
  buildClientTimeframeCandles,
  computeEma,
  computeRangePositionPct,
  computeRsi,
  computeTrendSignal,
  patchLiveCandle,
} from '../src/utils/technicalIndicators';

describe('server-authoritative global market feed & anti-hack integrity', () => {
  const TEST_SECRET = 'test-market-secret-key-for-ru-eu-sync-verification-2026';

  test('RU VPS and EU VPS ServerMarketEngine instances produce bit-for-bit identical prices and news', () => {
    const ruEngine = new ServerMarketEngine();
    const euEngine = new ServerMarketEngine();
    const nowMs = Date.UTC(2026, 11, 8, 14, 53, 12); // Inside Whale Wave (:50-:59)

    const ruFull = ruEngine.getSnapshot(nowMs, TEST_SECRET, null);
    const euFull = euEngine.getSnapshot(nowMs, TEST_SECRET, null);

    expect(ruFull.mode).toBe('full');
    expect(euFull.mode).toBe('full');
    if (ruFull.mode !== 'full' || euFull.mode !== 'full') return;

    expect(ruFull.tickSeq).toBe(euFull.tickSeq);
    expect(ruFull.news).toEqual(euFull.news);
    expect(ruFull.coins.length).toBe(euFull.coins.length);

    for (let i = 0; i < ruFull.coins.length; i++) {
      expect(ruFull.coins[i].id).toBe(euFull.coins[i].id);
      expect(ruFull.coins[i].price).toBe(euFull.coins[i].price);
      expect(ruFull.coins[i].prevPrice).toBe(euFull.coins[i].prevPrice);
      expect(ruFull.coins[i].history).toEqual(euFull.coins[i].history);
    }
  });

  test('different server secrets produce unpredictable distinct trajectories', () => {
    const engine = new ServerMarketEngine();
    const nowMs = Date.UTC(2026, 11, 8, 12, 15, 0);
    const a = engine.getSnapshot(nowMs, TEST_SECRET, null);
    const b = engine.getSnapshot(nowMs, 'another-completely-different-secret-999', null);
    expect(a.mode).toBe('full');
    expect(b.mode).toBe('full');
    if (a.mode !== 'full' || b.mode !== 'full') return;
    expect(a.coins[0].price).not.toBe(b.coins[0].price);
    expect(getGlobalMarketNews(nowMs, TEST_SECRET).index).toBeGreaterThanOrEqual(0);
  });

  test('15-minute window boundaries connect seamlessly with zero jump', () => {
    const engine = new ServerMarketEngine();
    const boundaryTick = 2_180_000 * MARKET_WINDOW_TICKS;
    const beforeMs = (boundaryTick - 1) * PRICE_TICK_MS;
    const exactMs = boundaryTick * PRICE_TICK_MS;
    const afterMs = (boundaryTick + 1) * PRICE_TICK_MS;

    const before = engine.getSnapshot(beforeMs, TEST_SECRET, null);
    const exact = engine.getSnapshot(exactMs, TEST_SECRET, null);
    const after = engine.getSnapshot(afterMs, TEST_SECRET, null);
    if (before.mode !== 'full' || exact.mode !== 'full' || after.mode !== 'full') return;

    for (let i = 0; i < before.coins.length; i++) {
      const p0 = before.coins[i].price;
      const p1 = exact.coins[i].price;
      const p2 = after.coins[i].price;
      expect(Math.abs((p1 - p0) / p0)).toBeLessThan(0.01);
      expect(Math.abs((p2 - p1) / p1)).toBeLessThan(0.01);
    }
  });

  test('cheap coins never freeze and candles develop genuine natural wicks', () => {
    const engine = new ServerMarketEngine();
    const nowMs = Date.UTC(2026, 11, 8, 15, 22, 40);
    const snap = engine.getSnapshot(nowMs, TEST_SECRET, null);
    expect(snap.mode).toBe('full');
    if (snap.mode !== 'full') return;

    for (const cid of ['PEPE', 'SHIB', 'DOGE', 'TRX'] as const) {
      const coin = snap.coins.find((c) => c.id === cid)!;
      let nonFlat = 0;
      for (let i = 1; i < coin.history.length; i++) {
        if (coin.history[i] !== coin.history[i - 1]) nonFlat++;
      }
      // At least 90% of ticks move genuinely (no quantization freeze)
      expect(nonFlat / (coin.history.length - 1)).toBeGreaterThan(0.9);
    }

    const btc = snap.coins.find((c) => c.id === 'BTC')!;
    const candles = buildCandleBuckets(btc.history, snap.tickSeq, CANDLE_TICKS);
    expect(candles.length).toBeGreaterThanOrEqual(15);
    const candlesWithWicks = candles.filter(
      (c) => c.high > Math.max(c.open, c.close) || c.low < Math.min(c.open, c.close)
    );
    expect(candlesWithWicks.length / candles.length).toBeGreaterThan(0.75);
  });

  test('delta snapshot matches full snapshot ticks cleanly', () => {
    const engine = new ServerMarketEngine();
    const baseMs = Date.UTC(2026, 11, 8, 16, 10, 0);
    const baseTick = Math.floor(baseMs / PRICE_TICK_MS);
    const laterMs = (baseTick + 4) * PRICE_TICK_MS;

    const delta = engine.getSnapshot(laterMs, TEST_SECRET, baseTick);
    const full = engine.getSnapshot(laterMs, TEST_SECRET, null);
    expect(delta.mode).toBe('delta');
    expect(full.mode).toBe('full');
    if (delta.mode !== 'delta' || full.mode !== 'full') return;

    expect(delta.deltas.BTC?.length).toBe(4);
    expect(delta.deltas.BTC?.[3]).toBe(full.coins[0].price);
  });

  test('anti-cheat blocks tampered coin prices and forged futures/options entry prices', () => {
    const engine = new ServerMarketEngine();
    const nowMs = Date.UTC(2026, 11, 8, 18, 5, 0);
    const authCtx = engine.getVerificationContext(nowMs, TEST_SECRET, 180);
    const realBtc = authCtx.corridors.BTC.current;

    const baseState = createInitialState() as unknown as Record<string, unknown>;
    baseState.balance = 500;

    // 1. Legitimate sync passes and stores authoritative server coins
    const legit = sanitizeAndVerifySync({
      existingState: baseState,
      existingCoins: authCtx.coins,
      existingUpdatedAtMs: nowMs - 15_000,
      incomingState: {
        ...baseState,
        futuresPos: {
          coinId: 'BTC',
          side: 'long',
          entryPrice: realBtc,
          margin: 100,
          leverage: 10,
          tpPct: null,
          slPct: null,
        },
      },
      incomingCoins: authCtx.coins,
      isInClan: false,
      nowMs,
      authoritativeMarket: authCtx,
    });
    expect(legit.ok).toBe(true);
    expect(legit.verifiedCoins[0].price).toBe(realBtc);

    // 2. Tampered coin price (DevTools hack setting BTC to 55% of real price) -> rejected!
    const tamperedCoins = authCtx.coins.map((c) =>
      c.id === 'BTC' ? { ...c, price: Number((realBtc * 0.65).toFixed(2)) } : c
    );
    const priceHack = sanitizeAndVerifySync({
      existingState: baseState,
      existingCoins: authCtx.coins,
      existingUpdatedAtMs: nowMs - 15_000,
      incomingState: baseState,
      incomingCoins: tamperedCoins,
      isInClan: false,
      nowMs,
      authoritativeMarket: authCtx,
    });
    expect(priceHack.ok).toBe(false);
    expect(priceHack.reason).toBe('price_tamper_detected');

    // 3. Forged futures entryPrice (trying to open BTC long at 70% of real market) -> rejected!
    const forgedFut = sanitizeAndVerifySync({
      existingState: baseState,
      existingCoins: authCtx.coins,
      existingUpdatedAtMs: nowMs - 15_000,
      incomingState: {
        ...baseState,
        futuresPos: {
          coinId: 'BTC',
          side: 'long',
          entryPrice: Number((realBtc * 0.7).toFixed(2)),
          margin: 100,
          leverage: 50,
          tpPct: null,
          slPct: null,
        },
      },
      incomingCoins: authCtx.coins,
      isInClan: false,
      nowMs,
      authoritativeMarket: authCtx,
    });
    expect(forgedFut.ok).toBe(false);
    expect(forgedFut.reason).toBe('forged_trade_price');

    // 4. Realistic futures taker fee charges 0.10% round-trip notional (-5% ROE at 50x on 0 move)
    const coins = createInitialCoins();
    const btc = coins.find((c) => c.id === 'BTC')!;
    const pnlAtOpen = getFuturesPnl(
      {
        coinId: 'BTC',
        side: 'long',
        entryPrice: btc.price,
        margin: 100,
        leverage: 50,
        tpPct: null,
        slPct: null,
      },
      coins
    );
    expect(pnlAtOpen).toBeCloseTo(-5, 2);
  });

  test('RU VPS and EU VPS engines match bit-for-bit on 1h/24h stats and 15m/1h/4h candles', () => {
    const ruEngine = new ServerMarketEngine();
    const euEngine = new ServerMarketEngine();
    const nowMs = Date.UTC(2026, 11, 12, 10, 34, 18);

    const bunFull = ruEngine.getSnapshot(nowMs, TEST_SECRET, null);
    const euFull = euEngine.getSnapshot(nowMs, TEST_SECRET, null);
    expect(bunFull.mode).toBe('full');
    expect(euFull.mode).toBe('full');
    if (bunFull.mode !== 'full' || euFull.mode !== 'full') return;

    expect(bunFull.stats).toBeDefined();
    expect(bunFull.stats).toEqual(euFull.stats);
    expect(bunFull.stats!.BTC!.high24h).toBeGreaterThanOrEqual(bunFull.stats!.BTC!.low24h);

    for (const tf of ['15m', '1h', '4h'] as const) {
      const bunCandles = ruEngine.getTimeframeCandles('SOL', tf, nowMs, TEST_SECRET);
      const euCandles = euEngine.getTimeframeCandles('SOL', tf, nowMs, TEST_SECRET);
      expect(bunCandles).toEqual(euCandles);
      expect(bunCandles.candles.length).toBe(24);
      expect(bunCandles.candles[23].isLive).toBe(true);
      for (const c of bunCandles.candles) {
        expect(c.high).toBeGreaterThanOrEqual(Math.max(c.open, c.close));
        expect(c.low).toBeLessThanOrEqual(Math.min(c.open, c.close));
        expect(c.low).toBeGreaterThan(0);
      }

      // Closed candles 0..22 stay frozen across consecutive ticks inside the same bucket
      const midBucketMs = Date.UTC(2026, 11, 12, 10, 34, 20);
      const bunMid = ruEngine.getTimeframeCandles('SOL', tf, midBucketMs, TEST_SECRET);
      const bunNextTick = ruEngine.getTimeframeCandles('SOL', tf, midBucketMs + 800, TEST_SECRET);
      expect(bunNextTick.candles.slice(0, 23)).toEqual(bunMid.candles.slice(0, 23));
    }
  });

  test('technical indicators (EMA, RSI, range position, trend signal, live candle patch) work accurately', async () => {
    const rising = Array.from({ length: 24 }, (_, i) => 100 + i * 2.5);
    const falling = Array.from({ length: 24 }, (_, i) => 200 - i * 3);

    const emaUp = computeEma(rising, 7);
    expect(emaUp.length).toBe(rising.length);
    expect(emaUp[emaUp.length - 1]).toBeGreaterThan(emaUp[0]);

    const rsiUp = computeRsi(rising, 14);
    const rsiDown = computeRsi(falling, 14);
    expect(rsiUp).toBe(100);
    expect(rsiDown).toBe(0);
    expect(computeRsi([1, 2, 3], 14)).toBeNull();

    expect(computeTrendSignal(rising, emaUp, rsiUp).kind).toBe('overbought_peak');
    expect(computeTrendSignal(falling, computeEma(falling, 7), rsiDown).kind).toBe('oversold_bounce');

    // Hysteresis keeps RSI zones & trend signals steady around thresholds instead of flickering
    const { getRsiZone } = await import('../src/utils/technicalIndicators');
    expect(getRsiZone(33)).toBe('oversold');
    expect(getRsiZone(36, 'oversold')).toBe('oversold');
    expect(getRsiZone(39, 'oversold')).toBe('neutral');
    expect(getRsiZone(67)).toBe('overbought');
    expect(getRsiZone(64, 'overbought')).toBe('overbought');
    expect(getRsiZone(61, 'overbought')).toBe('neutral');

    expect(computeRangePositionPct(100, 100, 200)).toBe(0);
    expect(computeRangePositionPct(150, 100, 200)).toBe(50);
    expect(computeRangePositionPct(200, 100, 200)).toBe(100);

    const patched = patchLiveCandle(
      [
        { open: 100, high: 105, low: 98, close: 102, isLive: false },
        { open: 102, high: 104, low: 101, close: 103, isLive: true },
      ],
      110
    );
    expect(patched[1].close).toBe(110);
    expect(patched[1].high).toBe(110);
    expect(patched[1].low).toBe(101);

    const nowMs = Date.UTC(2026, 11, 12, 11, 0, 0);
    const c15m = buildClientTimeframeCandles('BTC', 0.04, 82000, 82150, '15m', nowMs);
    const c1h = buildClientTimeframeCandles('BTC', 0.04, 82000, 82150, '1h', nowMs);
    const c4h = buildClientTimeframeCandles('BTC', 0.04, 82000, 82150, '4h', nowMs);
    expect(c15m.length).toBe(24);
    expect(c1h.length).toBe(24);
    expect(c4h.length).toBe(24);
    expect(c15m[0].close).not.toBe(c1h[0].close);
    expect(c1h[0].close).not.toBe(c4h[0].close);
    // Live tick updates candle #24 while keeping closed candle #0 frozen
    const c15mTick2 = buildClientTimeframeCandles('BTC', 0.04, 82000, 82500, '15m', nowMs + 800);
    expect(c15mTick2[0]).toEqual(c15m[0]);
    expect(c15mTick2[23].close).toBe(82500);

    const st = buildClientCoinStats('BTC', 0.04, 82000, nowMs);
    expect(st.high24h).toBeGreaterThanOrEqual(st.low24h);

    const [marketPanelSrc, marketChartSectionSrc, marketActionVerdictSrc, marketChartDrawSrc] = await Promise.all([
      Bun.file(new URL('../src/components/MarketPanel.tsx', import.meta.url)).text(),
      Bun.file(new URL('../src/components/market/MarketChartSection.tsx', import.meta.url)).text(),
      Bun.file(new URL('../src/components/market/MarketActionVerdict.tsx', import.meta.url)).text(),
      Bun.file(new URL('../src/components/market/marketChartDraw.ts', import.meta.url)).text(),
    ]);
    const marketUiSrc = `${marketPanelSrc}\n${marketChartSectionSrc}`;
    expect(marketUiSrc.includes('if (displayCandles.length >= 15) return displayCandles.map')).toBe(true);
    expect(marketUiSrc.includes('prevSignalByTfRef')).toBe(true);
    expect(marketUiSrc.includes('tfBadgeLabel')).toBe(true);
    expect((marketUiSrc + '\n' + marketActionVerdictSrc).includes('isMeaningfulSpotPos')).toBe(true);
    expect((marketUiSrc + '\n' + marketChartDrawSrc).includes('emaPeriod')).toBe(true);
  });

  test('ServerMarketEngine.findLimitOrderTriggerPrice detects historical buy/sell crossings and ignores untouched targets', () => {
    const engine = new ServerMarketEngine();
    const fromMs = Date.UTC(2026, 11, 14, 10, 0, 0);
    const toMs = fromMs + 45 * 60_000; // 45-minute offline window

    const startSnap = engine.getSnapshot(fromMs, TEST_SECRET, null);
    expect(startSnap.mode).toBe('full');
    if (startSnap.mode !== 'full') return;
    const startBtc = startSnap.coins.find((c) => c.id === 'BTC')!.price;

    // Impossible deep buy / sky-high sell targets should never trigger
    expect(
      engine.findLimitOrderTriggerPrice('BTC', 'buy', startBtc * 0.25, fromMs, toMs, TEST_SECRET)
    ).toBeNull();
    expect(
      engine.findLimitOrderTriggerPrice('BTC', 'sell', startBtc * 3.5, fromMs, toMs, TEST_SECRET)
    ).toBeNull();

    // Targets crossed right at/above or at/below market must resolve to a valid historical tick price
    const buyHit = engine.findLimitOrderTriggerPrice(
      'BTC',
      'buy',
      startBtc * 1.15,
      fromMs,
      toMs,
      TEST_SECRET
    );
    expect(buyHit).not.toBeNull();
    expect(buyHit!.fillPrice).toBeLessThanOrEqual(startBtc * 1.15);
    expect(buyHit!.triggeredAtMs).toBeGreaterThanOrEqual(fromMs);
    expect(buyHit!.triggeredAtMs).toBeLessThanOrEqual(toMs);

    const sellHit = engine.findLimitOrderTriggerPrice(
      'BTC',
      'sell',
      startBtc * 0.85,
      fromMs,
      toMs,
      TEST_SECRET
    );
    expect(sellHit).not.toBeNull();
    expect(sellHit!.fillPrice).toBeGreaterThanOrEqual(startBtc * 0.85);
    expect(sellHit!.triggeredAtMs).toBeGreaterThanOrEqual(fromMs);
    expect(sellHit!.triggeredAtMs).toBeLessThanOrEqual(toMs);
  });

  test('matchSpotLimitOrders executes buy and sell limit orders cleanly with refunds, avgEntry, and PnL', () => {
    const nowMs = Date.UTC(2026, 11, 14, 12, 0, 0);
    const base = createInitialState();
    base.balance = 500;
    base.holdings.ETH = 2;
    base.avgEntryPrices.ETH = 2500;
    base.spotLimitOrders = [
      {
        id: 'lim_buy_1',
        coinId: 'BTC',
        side: 'buy',
        targetPrice: 80000,
        qty: 0.01,
        lockedUsd: 820, // Reserved above actual execution cost -> triggers partial refund
        lockedCoinQty: 0,
        createdAtMs: nowMs - 120_000,
      },
      {
        id: 'lim_sell_1',
        coinId: 'ETH',
        side: 'sell',
        targetPrice: 3000,
        qty: 1,
        lockedUsd: 0,
        lockedCoinQty: 1,
        createdAtMs: nowMs - 120_000,
      },
      {
        id: 'lim_open_1',
        coinId: 'SOL',
        side: 'buy',
        targetPrice: 10,
        qty: 5,
        lockedUsd: 55,
        lockedCoinQty: 0,
        createdAtMs: nowMs - 120_000,
      },
    ];

    const res = matchSpotLimitOrders(
      base,
      (ord) => {
        if (ord.id === 'lim_buy_1') return { fillPrice: 79000, triggeredAtMs: nowMs - 60_000 };
        if (ord.id === 'lim_sell_1') return { fillPrice: 3100, triggeredAtMs: nowMs - 30_000 };
        return null;
      },
      nowMs
    );

    expect(res.filledCount).toBe(2);
    expect(res.filledOrders.length).toBe(2);
    expect(res.state.spotLimitOrders.map((o) => o.id)).toEqual(['lim_open_1']);
    expect(res.state.holdings.BTC).toBeCloseTo(0.01, 6);
    expect(res.state.avgEntryPrices.BTC).toBeGreaterThan(78000);
    expect(res.state.holdings.ETH).toBeCloseTo(2, 6); // Sell order already reserved qty from holdings when placed
    expect(res.state.balance).toBeGreaterThan(3500); // Initial $500 + buy refund + ~$3100 ETH proceeds
    expect(res.state.tradeHistory.length).toBe(2);
    const sellSummary = res.filledOrders.find((f) => f.orderId === 'lim_sell_1');
    expect(sellSummary?.pnlUsd).not.toBeNull();
    expect(sellSummary!.pnlUsd!).toBeGreaterThan(400);
  });

  test('settleOfflineSpotLimitOrdersForUser & runOfflineLimitOrderSweep settle offline orders atomically and idempotently', async () => {
    const pg = new PGlite();
    await pg.exec(`
      create table players (
        user_id bigint primary key,
        balance double precision not null default 0,
        net_worth double precision not null default 0,
        season_points double precision not null default 0,
        is_banned boolean not null default false,
        tg_notifications_enabled boolean not null default true,
        tg_notif_prefs jsonb not null default '{"trading":true,"social":true,"retention":true}'::jsonb,
        updated_at timestamptz not null default now()
      );
      create table saves (
        user_id bigint primary key,
        state jsonb not null,
        coins jsonb not null,
        updated_at timestamptz not null default now()
      );
    `);

    const adapter: DbAdapter = {
      async query<T = Record<string, any>>(text: string, params?: unknown[]) {
        const res = await pg.query<T>(text, params);
        return { rows: res.rows, rowCount: res.affectedRows ?? res.rows.length };
      },
      async exec(sql: string) {
        await pg.exec(sql);
      },
    };
    const runInTx = async <T>(fn: (tx: DbAdapter) => Promise<T>): Promise<T> => {
      await adapter.exec('BEGIN');
      try {
        const out = await fn(adapter);
        await adapter.exec('COMMIT');
        return out;
      } catch (e) {
        await adapter.exec('ROLLBACK');
        throw e;
      }
    };

    const engine = new ServerMarketEngine();
    const placedAtMs = Date.UTC(2026, 11, 14, 14, 0, 0);
    const sweepAtMs = placedAtMs + 20 * 60_000;
    const snap = engine.getSnapshot(placedAtMs, TEST_SECRET, null);
    expect(snap.mode).toBe('full');
    if (snap.mode !== 'full') return;
    const btcPrice = snap.coins.find((c) => c.id === 'BTC')!.price;

    const initialState = createInitialState();
    initialState.balance = 1000;
    initialState.saveSeq = 7;
    initialState.adminRevision = 2;
    initialState.spotLimitOrders = [
      {
        id: 'offline_buy_btc',
        coinId: 'BTC',
        side: 'buy',
        targetPrice: btcPrice * 1.1,
        qty: 0.01,
        lockedUsd: btcPrice * 0.0115,
        lockedCoinQty: 0,
        createdAtMs: placedAtMs,
      },
    ];

    const offlineUpdatedAt = new Date(Date.now() - 10 * 60_000).toISOString();
    await adapter.query(
      `insert into players (user_id, balance, net_worth, season_points, updated_at)
       values ($1, $2, $3, $4, $5::timestamptz)`,
      [42, initialState.balance, initialState.balance, 0, offlineUpdatedAt]
    );
    await adapter.query(
      `insert into saves (user_id, state, coins, updated_at)
       values ($1, $2::jsonb, $3::jsonb, $4::timestamptz)`,
      [42, JSON.stringify(initialState), JSON.stringify(createInitialCoins()), new Date(placedAtMs).toISOString()]
    );

    const beforePlayer = await adapter.query<{ updated_at: string }>(
      `select updated_at::text as updated_at from players where user_id = 42`
    );

    // Background sweep picks up offline player and settles their limit order
    const sweepRes = await runOfflineLimitOrderSweep(
      adapter,
      runInTx,
      engine,
      TEST_SECRET,
      '',
      sweepAtMs
    );
    expect(sweepRes.checked).toBe(1);
    expect(sweepRes.playersSettled).toBe(1);
    expect(sweepRes.ordersFilled).toBe(1);

    // Save now has BTC holding, empty spotLimitOrders, and bumped saveSeq + adminRevision
    const afterSave = await adapter.query<{ state: Record<string, any> }>(
      `select state from saves where user_id = 42`
    );
    expect(afterSave.rows[0].state.spotLimitOrders.length).toBe(0);
    expect(afterSave.rows[0].state.holdings.BTC).toBeCloseTo(0.01, 6);
    expect(afterSave.rows[0].state.saveSeq).toBe(8);
    expect(afterSave.rows[0].state.adminRevision).toBe(3);

    // players.updated_at is preserved so online/offline presence is not falsified
    const afterPlayer = await adapter.query<{ updated_at: string; net_worth: number }>(
      `select updated_at::text as updated_at, net_worth from players where user_id = 42`
    );
    expect(afterPlayer.rows[0].updated_at).toBe(beforePlayer.rows[0].updated_at);
    expect(afterPlayer.rows[0].net_worth).toBeGreaterThan(1000);

    // Second call (e.g. player returning right after sweep) is cleanly idempotent (zero double-fills)
    const secondCall = await settleOfflineSpotLimitOrdersForUser(
      runInTx,
      42,
      engine,
      TEST_SECRET,
      sweepAtMs + 5_000
    );
    expect(secondCall.settled).toBe(false);
    expect(secondCall.filledCount).toBe(0);

    await pg.close();
  });

  test('ServerMarketEngine.findFuturesTriggerPrice & settleFuturesPositionAtPrice handle TP, SL, and Liquidation Shield deterministically', () => {
    const engine = new ServerMarketEngine();
    const fromMs = Date.UTC(2026, 11, 15, 9, 0, 0);
    const toMs = fromMs + 45 * 60_000;
    const snap = engine.getSnapshot(fromMs, TEST_SECRET, null);
    expect(snap.mode).toBe('full');
    if (snap.mode !== 'full') return;
    const startBtc = snap.coins.find((c) => c.id === 'BTC')!.price;

    // 1. Long opened artificially well below real market triggers TP immediately on scan
    const tpPos = {
      coinId: 'BTC' as const,
      side: 'long' as const,
      entryPrice: startBtc * 0.9,
      margin: 200,
      leverage: 10,
      tpPct: 50,
      slPct: 40,
      openedAtMs: fromMs,
    };
    const tpHit = engine.findFuturesTriggerPrice(tpPos, fromMs, toMs, TEST_SECRET);
    expect(tpHit).not.toBeNull();
    expect(tpHit!.reasonCode).toBe('tp');
    expect(tpHit!.triggeredAtMs).toBeGreaterThanOrEqual(fromMs);

    const tpBase = createInitialState();
    tpBase.balance = 500;
    tpBase.futuresPos = tpPos;
    const tpSettled = settleFuturesPositionAtPrice(
      tpBase,
      tpHit!.fillPrice,
      tpHit!.triggeredAtMs,
      tpHit!.reasonCode
    );
    expect(tpSettled.closed).toBe(true);
    expect(tpSettled.state.futuresPos).toBeNull();
    expect(tpSettled.summary?.reasonCode).toBe('tp');
    expect(tpSettled.summary!.pnlUsd).toBeGreaterThan(0);
    expect(tpSettled.state.balance).toBeGreaterThan(500 + 200);
    expect(tpSettled.state.stats.tradesCount).toBe(1);

    // 2. Long opened artificially far above market triggers Liquidation + consumes Liquidation Shield (saves 50% margin)
    const liqPos = {
      coinId: 'BTC' as const,
      side: 'long' as const,
      entryPrice: startBtc * 1.25,
      margin: 400,
      leverage: 10,
      tpPct: null,
      slPct: null,
      openedAtMs: fromMs,
    };
    const liqHit = engine.findFuturesTriggerPrice(liqPos, fromMs, toMs, TEST_SECRET);
    expect(liqHit).not.toBeNull();
    expect(liqHit!.reasonCode).toBe('liq');

    const shieldBase = createInitialState();
    shieldBase.balance = 100;
    shieldBase.futuresPos = liqPos;
    shieldBase.boostVault = {
      ...shieldBase.boostVault,
      liquidationShields: 1,
    };
    const liqSettled = settleFuturesPositionAtPrice(
      shieldBase,
      liqHit!.fillPrice,
      liqHit!.triggeredAtMs,
      'liq'
    );
    expect(liqSettled.closed).toBe(true);
    expect(liqSettled.state.futuresPos).toBeNull();
    expect(liqSettled.summary?.reasonCode).toBe('liq');
    expect(liqSettled.summary?.shieldSaved).toBe(true);
    expect(liqSettled.state.balance).toBeCloseTo(300, 2); // $100 + 50% of $400 saved
    expect(liqSettled.state.boostVault.liquidationShields).toBe(0);
  });

  test('runOfflineLimitOrderSweep settles open offline futures positions atomically, preserves updated_at, and stays idempotent', async () => {
    const pg = new PGlite();
    await pg.exec(`
      create table players (
        user_id bigint primary key,
        balance double precision not null default 0,
        net_worth double precision not null default 0,
        season_points double precision not null default 0,
        is_banned boolean not null default false,
        tg_notifications_enabled boolean not null default true,
        tg_notif_prefs jsonb not null default '{"trading":true,"social":true,"retention":true}'::jsonb,
        updated_at timestamptz not null default now()
      );
      create table saves (
        user_id bigint primary key,
        state jsonb not null,
        coins jsonb not null,
        updated_at timestamptz not null default now()
      );
    `);

    const adapter: DbAdapter = {
      async query<T = Record<string, any>>(text: string, params?: unknown[]) {
        const res = await pg.query<T>(text, params);
        return { rows: res.rows, rowCount: res.affectedRows ?? res.rows.length };
      },
      async exec(sql: string) {
        await pg.exec(sql);
      },
    };
    const runInTx = async <T>(fn: (tx: DbAdapter) => Promise<T>): Promise<T> => {
      await adapter.exec('BEGIN');
      try {
        const out = await fn(adapter);
        await adapter.exec('COMMIT');
        return out;
      } catch (e) {
        await adapter.exec('ROLLBACK');
        throw e;
      }
    };

    const engine = new ServerMarketEngine();
    const openedAtMs = Date.UTC(2026, 11, 15, 13, 0, 0);
    const sweepAtMs = openedAtMs + 25 * 60_000;
    const snap = engine.getSnapshot(openedAtMs, TEST_SECRET, null);
    expect(snap.mode).toBe('full');
    if (snap.mode !== 'full') return;
    const btcPrice = snap.coins.find((c) => c.id === 'BTC')!.price;

    const initialState = createInitialState();
    initialState.balance = 500;
    initialState.saveSeq = 12;
    initialState.adminRevision = 4;
    initialState.futuresPos = {
      coinId: 'BTC',
      side: 'long',
      entryPrice: btcPrice * 0.9,
      margin: 250,
      leverage: 10,
      tpPct: 40,
      slPct: 30,
      openedAtMs,
    };

    const offlineUpdatedAt = new Date(Date.now() - 12 * 60_000).toISOString();
    await adapter.query(
      `insert into players (user_id, balance, net_worth, season_points, updated_at)
       values ($1, $2, $3, $4, $5::timestamptz)`,
      [77, initialState.balance, initialState.balance + 250, 0, offlineUpdatedAt]
    );
    await adapter.query(
      `insert into saves (user_id, state, coins, updated_at)
       values ($1, $2::jsonb, $3::jsonb, $4::timestamptz)`,
      [77, JSON.stringify(initialState), JSON.stringify(createInitialCoins()), new Date(openedAtMs).toISOString()]
    );

    const beforePlayer = await adapter.query<{ updated_at: string }>(
      `select updated_at::text as updated_at from players where user_id = 77`
    );

    const sweepRes = await runOfflineLimitOrderSweep(
      adapter,
      runInTx,
      engine,
      TEST_SECRET,
      '',
      sweepAtMs
    );
    expect(sweepRes.checked).toBe(1);
    expect(sweepRes.playersSettled).toBe(1);
    expect(sweepRes.futuresClosed).toBe(1);

    const afterSave = await adapter.query<{ state: Record<string, any> }>(
      `select state from saves where user_id = 77`
    );
    expect(afterSave.rows[0].state.futuresPos).toBeNull();
    expect(afterSave.rows[0].state.balance).toBeGreaterThan(750);
    expect(afterSave.rows[0].state.saveSeq).toBe(13);
    expect(afterSave.rows[0].state.adminRevision).toBe(5);

    const afterPlayer = await adapter.query<{ updated_at: string; balance: number }>(
      `select updated_at::text as updated_at, balance from players where user_id = 77`
    );
    expect(afterPlayer.rows[0].updated_at).toBe(beforePlayer.rows[0].updated_at);
    expect(afterPlayer.rows[0].balance).toBeGreaterThan(750);

    // Second settle call is cleanly idempotent
    const secondCall = await settleOfflineSpotLimitOrdersForUser(
      runInTx,
      77,
      engine,
      TEST_SECRET,
      sweepAtMs + 5_000
    );
    expect(secondCall.settled).toBe(false);
    expect(secondCall.futuresClose).toBeNull();

    await pg.close();
  });

  test('permanent prestige tiers grant real spot fee discounts, extra limit slots, and max energy/calm bonuses', () => {
    const base = createInitialState();
    const baseBonuses = getPrestigeGameplayBonuses(base);
    expect(baseBonuses).toEqual({
      spotFeeMult: 1,
      spotFeeDiscountPct: 0,
      extraLimitSlots: 0,
      maxFocusBonus: 0,
      maxStressBonus: 0,
    });
    const baseFee = getSpotFeeRate(base);
    const baseLimits = getMaxLimitOrders(base);
    const baseFocus = getMaxFocus(base);
    const baseStress = getMaxStress(base);

    const whale = createInitialState();
    whale.upgrades = {
      ...whale.upgrades,
      prestige_insider: true,
      prestige_whale_club: true,
      prestige_hedge_fund: true,
    };
    const whaleBonuses = getPrestigeGameplayBonuses(whale);
    const expectedMult = (1 - 0.05) * (1 - 0.05) * (1 - 0.08);
    expect(whaleBonuses.spotFeeMult).toBeCloseTo(expectedMult, 6);
    expect(whaleBonuses.spotFeeDiscountPct).toBe(Math.round((1 - expectedMult) * 100));
    expect(whaleBonuses.extraLimitSlots).toBe(3);
    expect(whaleBonuses.maxFocusBonus).toBe(10);
    expect(whaleBonuses.maxStressBonus).toBe(10);

    expect(getSpotFeeRate(whale)).toBeLessThan(baseFee);
    expect(getSpotFeeRate(whale)).toBeCloseTo(baseFee * expectedMult, 4);
    expect(getMaxLimitOrders(whale)).toBe(baseLimits + 3);
    expect(getMaxFocus(whale)).toBe(baseFocus + 10);
    expect(getMaxStress(whale)).toBe(baseStress + 10);
  });

  test('sell limit orders preserve exact entryPrice cost basis across spot sells, new buys, and cancellations', () => {
    const t0 = 1_750_000_000_000;
    const coinsAt53k = createInitialCoins().map((c) => (c.id === 'BTC' ? { ...c, price: 53_000 } : c));
    const coinsAt70k = createInitialCoins().map((c) => (c.id === 'BTC' ? { ...c, price: 70_000 } : c));

    // Scenario A: Buy 1 BTC @ 53k, place sell limit for 0.5 BTC @ 70k, sell remaining 0.5 BTC on spot, then fill limit @ 70k
    let st = createInitialState();
    st.selectedCoin = 'BTC';
    st.balance = 100_000;
    st.focus = 100;
    st.holdings = { ...st.holdings, BTC: 1 };
    st.avgEntryPrices = { ...st.avgEntryPrices, BTC: 53_000 };

    const placedA = applyCommand(
      st,
      { type: 'createLimitOrder', side: 'sell', qty: 0.5, targetPrice: 70_000, nowMs: t0 },
      { coins: coinsAt53k }
    );
    expect(placedA.ok).toBe(true);
    expect(placedA.state.spotLimitOrders[0].entryPrice).toBe(53_000);

    const spotSold = applyCommand(
      placedA.state,
      { type: 'spotTrade', side: 'sell', qty: 0.5, nowMs: t0 + 10_000 },
      { coins: coinsAt70k }
    );
    expect(spotSold.ok).toBe(true);
    expect(spotSold.state.holdings.BTC).toBe(0);
    // avgEntryPrices.BTC must NOT be wiped while a sell limit is still open
    expect(spotSold.state.avgEntryPrices.BTC).toBe(53_000);

    const filledA = matchSpotLimitOrders(
      spotSold.state,
      () => ({ fillPrice: 70_000, triggeredAtMs: t0 + 20_000 }),
      t0 + 20_000
    );
    expect(filledA.filledCount).toBe(1);
    expect(filledA.filledOrders[0].pnlUsd).toBeGreaterThan(8_000);
    expect(filledA.state.avgEntryPrices.BTC).toBeUndefined();

    // Scenario B: Lock 100% of 0.5 BTC (bought @ 53k) in sell limit @ 70k, buy 0.1 BTC @ 70k on spot, then fill limit @ 70k
    let stB = createInitialState();
    stB.selectedCoin = 'BTC';
    stB.balance = 50_000;
    stB.focus = 100;
    stB.holdings = { ...stB.holdings, BTC: 0.5 };
    stB.avgEntryPrices = { ...stB.avgEntryPrices, BTC: 53_000 };

    const placedB = applyCommand(
      stB,
      { type: 'createLimitOrder', side: 'sell', qty: 0.5, targetPrice: 70_000, nowMs: t0 },
      { coins: coinsAt53k }
    );
    expect(placedB.ok).toBe(true);
    expect(placedB.state.holdings.BTC).toBe(0);

    const boughtMore = applyCommand(
      placedB.state,
      { type: 'spotTrade', side: 'buy', qty: 0.1, nowMs: t0 + 10_000 },
      { coins: coinsAt70k }
    );
    expect(boughtMore.ok).toBe(true);
    // Free spot lot reflects its own ~70k cost basis
    expect(boughtMore.state.avgEntryPrices.BTC).toBeGreaterThan(69_500);

    const filledB = matchSpotLimitOrders(
      boughtMore.state,
      () => ({ fillPrice: 70_000, triggeredAtMs: t0 + 20_000 }),
      t0 + 20_000
    );
    expect(filledB.filledCount).toBe(1);
    // Sell limit still calculates profit against its 53k snapshot (not -89!)
    expect(filledB.filledOrders[0].pnlUsd).toBeGreaterThan(8_000);
    // Remaining 0.1 BTC spot lot keeps its ~70k avgEntry
    expect(filledB.state.avgEntryPrices.BTC).toBeGreaterThan(69_500);

    // Scenario C: Cancelling sell limit merges entryPrice (53k) back with current spot holdings (70k)
    const cancelled = applyCommand(
      boughtMore.state,
      { type: 'cancelLimitOrder', orderId: placedB.state.spotLimitOrders[0].id },
      { coins: coinsAt70k }
    );
    expect(cancelled.ok).toBe(true);
    expect(cancelled.state.holdings.BTC).toBeCloseTo(0.6, 5);
    // Weighted average of ~0.1 @ ~70k + 0.5 @ 53k ≈ 55.8k
    expect(cancelled.state.avgEntryPrices.BTC).toBeGreaterThan(54_500);
    expect(cancelled.state.avgEntryPrices.BTC).toBeLessThan(57_500);

    // Scenario D: Legacy sell limit order (missing entryPrice) is still protected on subsequent spot buy
    let stLegacy = createInitialState();
    stLegacy.selectedCoin = 'BTC';
    stLegacy.balance = 50_000;
    stLegacy.focus = 100;
    stLegacy.holdings = { ...stLegacy.holdings, BTC: 0 };
    stLegacy.avgEntryPrices = { ...stLegacy.avgEntryPrices, BTC: 53_000 };
    stLegacy.spotLimitOrders = [
      {
        id: 'legacy_sell_1',
        side: 'sell',
        coinId: 'BTC',
        qty: 0.5,
        targetPrice: 70_000,
        lockedUsd: 0,
        lockedCoinQty: 0.5,
        createdAtMs: t0,
      },
    ];
    const boughtLegacy = applyCommand(
      stLegacy,
      { type: 'spotTrade', side: 'buy', qty: 0.1, nowMs: t0 + 10_000 },
      { coins: coinsAt70k }
    );
    expect(boughtLegacy.ok).toBe(true);
    expect(boughtLegacy.state.avgEntryPrices.BTC).toBeLessThan(58_000);
    const filledLegacy = matchSpotLimitOrders(
      boughtLegacy.state,
      () => ({ fillPrice: 70_000, triggeredAtMs: t0 + 20_000 }),
      t0 + 20_000
    );
    expect(filledLegacy.filledOrders[0].pnlUsd).toBeGreaterThan(6_500);
  });

  test('P2P rate corridor allows normal ±12% spreads and blocks off-market RMT pricing', () => {
    const btcMarket = 70_000;
    expect(isP2PRateWithinCorridor(70_000, btcMarket).ok).toBe(true);
    expect(isP2PRateWithinCorridor(62_000, btcMarket).ok).toBe(true); // -11.4%
    expect(isP2PRateWithinCorridor(78_000, btcMarket).ok).toBe(true); // +11.4%
    expect(isP2PRateWithinCorridor(10, btcMarket).ok).toBe(false); // RMT dump
    expect(isP2PRateWithinCorridor(140_000, btcMarket).ok).toBe(false); // 2x RMT wash
    expect(isP2PRateWithinCorridor(-5, btcMarket).ok).toBe(false);
  });

  test('2-order SOL + BTC scenario: filling SOL never closes or burns an untriggered BTC buy limit (live & offline), dust buy refunds lockedUsd, and out-of-bounds target is rejected', async () => {
    const t0 = Date.UTC(2026, 11, 22, 10, 0, 0);
    const coins = createInitialCoins().map((c) => {
      if (c.id === 'SOL') return { ...c, price: 150, openPrice: 150 };
      if (c.id === 'BTC') return { ...c, price: 70_000, openPrice: 70_000 };
      return c;
    });

    let st = createInitialState();
    st.balance = 50_000;
    st.focus = 100;
    st.upgrades = { ...st.upgrades, prestige_insider: true, prestige_whale_club: true };
    st.holdings = { ...st.holdings, SOL: 0, BTC: 0 };

    // Out-of-bounds BTC limit target must be rejected before creation (never creating an order that anti-cheat would later drop)
    st.selectedCoin = 'BTC';
    const outOfBoundsRes = applyCommand(
      st,
      { type: 'createLimitOrder', side: 'buy', qty: 0.01, targetPrice: 1, nowMs: t0 },
      { coins }
    );
    expect(outOfBoundsRes.ok).toBe(false);
    expect(outOfBoundsRes.state.spotLimitOrders.length).toBe(0);
    expect(outOfBoundsRes.state.balance).toBe(50_000);

    // 1) Place SOL buy limit at $145 (qty 10)
    st.selectedCoin = 'SOL';
    const placedSol = applyCommand(
      st,
      { type: 'createLimitOrder', side: 'buy', qty: 10, targetPrice: 145, nowMs: t0 },
      { coins }
    );
    expect(placedSol.ok).toBe(true);
    expect(placedSol.state.spotLimitOrders.length).toBe(1);

    // 2) Place BTC buy limit at $55,000 (qty 0.2) — far below market
    const stForBtc = { ...placedSol.state, selectedCoin: 'BTC' };
    const placedBoth = applyCommand(
      stForBtc,
      { type: 'createLimitOrder', side: 'buy', qty: 0.2, targetPrice: 55_000, nowMs: t0 + 1_000 },
      { coins }
    );
    expect(placedBoth.ok).toBe(true);
    expect(placedBoth.state.spotLimitOrders.length).toBe(2);
    const solOrd = placedBoth.state.spotLimitOrders.find((o) => o.coinId === 'SOL')!;
    const btcOrd = placedBoth.state.spotLimitOrders.find((o) => o.coinId === 'BTC')!;
    expect(solOrd.id).not.toBe(btcOrd.id);
    expect(btcOrd.lockedUsd).toBeGreaterThan(10_000);

    // 3) Live match: SOL drops to $140 (triggers), BTC stays at $69,500 (does NOT trigger)
    const liveMatch = matchSpotLimitOrders(
      placedBoth.state,
      (ord) => {
        if (ord.coinId === 'SOL') return { fillPrice: 140, triggeredAtMs: t0 + 5_000 };
        return null;
      },
      t0 + 5_000
    );
    expect(liveMatch.filledOrders.length).toBe(1);
    expect(liveMatch.filledOrders[0].coinId).toBe('SOL');
    expect(liveMatch.state.holdings.SOL).toBeGreaterThan(9);
    expect(liveMatch.state.holdings.BTC).toBe(0);
    // BTC order MUST remain intact with exact frozen funds
    expect(liveMatch.state.spotLimitOrders.length).toBe(1);
    expect(liveMatch.state.spotLimitOrders[0].id).toBe(btcOrd.id);
    expect(liveMatch.state.spotLimitOrders[0].coinId).toBe('BTC');
    expect(liveMatch.state.spotLimitOrders[0].lockedUsd).toBe(btcOrd.lockedUsd);

    // 4) Dust zero-qty buy fill must refund lockedUsd instead of burning it
    const dustState = {
      ...createInitialState(),
      balance: 100,
      spotLimitOrders: [
        {
          id: 'dust_buy_1',
          side: 'buy' as const,
          coinId: 'BTC',
          qty: 0.00001,
          targetPrice: 70_000,
          lockedUsd: 0.01,
          lockedCoinQty: 0,
          createdAtMs: t0,
        },
      ],
    };
    const dustMatch = matchSpotLimitOrders(
      dustState,
      () => ({ fillPrice: 500_000, triggeredAtMs: t0 + 1_000 }),
      t0 + 1_000
    );
    expect(dustMatch.filledOrders.length).toBe(0);
    expect(dustMatch.state.spotLimitOrders.length).toBe(0);
    expect(dustMatch.state.balance).toBeCloseTo(100.01, 4);

    // 5) Offline settlement via PGlite: SOL fills while BTC far-below-market limit stays intact
    const pg = new PGlite();
    await pg.exec(`
      create table players (
        user_id bigint primary key,
        balance double precision not null default 0,
        net_worth double precision not null default 0,
        season_points double precision not null default 0,
        is_banned boolean not null default false,
        tg_notifications_enabled boolean not null default true,
        tg_notif_prefs jsonb not null default '{"trading":true,"social":true,"retention":true}'::jsonb,
        updated_at timestamptz not null default now()
      );
      create table saves (
        user_id bigint primary key,
        state jsonb not null,
        coins jsonb not null,
        updated_at timestamptz not null default now()
      );
    `);
    const adapter: DbAdapter = {
      async query<T = Record<string, any>>(text: string, params?: unknown[]) {
        const res = await pg.query<T>(text, params);
        return { rows: res.rows, rowCount: res.affectedRows ?? res.rows.length };
      },
      async exec(sql: string) {
        await pg.exec(sql);
      },
    };
    const runInTx = async <T>(fn: (tx: DbAdapter) => Promise<T>): Promise<T> => {
      await adapter.exec('BEGIN');
      try {
        const out = await fn(adapter);
        await adapter.exec('COMMIT');
        return out;
      } catch (e) {
        await adapter.exec('ROLLBACK');
        throw e;
      }
    };

    const engine = new ServerMarketEngine();
    const savedAtMs = Date.UTC(2026, 11, 22, 11, 0, 0);
    const sweepAtMs = savedAtMs + 5 * 60_000;
    const snap = engine.getSnapshot(savedAtMs, TEST_SECRET, null);
    expect(snap.mode).toBe('full');
    if (snap.mode !== 'full') return;
    const solNow = snap.coins.find((c) => c.id === 'SOL')!.price;
    const btcNow = snap.coins.find((c) => c.id === 'BTC')!.price;

    // SOL buy limit slightly above current price triggers immediately in offline scan;
    // BTC buy limit at 35% of market never triggers, even with skewed client createdAtMs
    const offlineState = createInitialState();
    offlineState.balance = 20_000;
    offlineState.saveSeq = 30;
    offlineState.adminRevision = 1;
    offlineState.holdings = { ...offlineState.holdings, SOL: 0, BTC: 0 };
    offlineState.spotLimitOrders = [
      {
        id: 'off_sol_1',
        side: 'buy',
        coinId: 'SOL',
        qty: 5,
        targetPrice: solNow * 1.15,
        lockedUsd: solNow * 1.15 * 5 * 1.005,
        lockedCoinQty: 0,
        createdAtMs: savedAtMs + 30_000, // skewed future clock must still be clamped & filled
      },
      {
        id: 'off_btc_1',
        side: 'buy',
        coinId: 'BTC',
        qty: 0.1,
        targetPrice: btcNow * 0.35,
        lockedUsd: btcNow * 0.35 * 0.1 * 1.005,
        lockedCoinQty: 0,
        createdAtMs: savedAtMs - 60_000,
      },
    ];

    await adapter.query(
      `insert into players (user_id, balance, net_worth, season_points, updated_at)
       values ($1, $2, $3, $4, $5::timestamptz)`,
      [88, offlineState.balance, 35_000, 0, new Date(savedAtMs).toISOString()]
    );
    await adapter.query(
      `insert into saves (user_id, state, coins, updated_at)
       values ($1, $2::jsonb, $3::jsonb, $4::timestamptz)`,
      [88, JSON.stringify(offlineState), JSON.stringify(snap.coins), new Date(savedAtMs).toISOString()]
    );

    const settled = await settleOfflineSpotLimitOrdersForUser(
      runInTx,
      88,
      engine,
      TEST_SECRET,
      sweepAtMs,
      { botToken: '', sendPush: false }
    );
    expect(settled.filledCount).toBe(1);
    const savedRow = await adapter.query<{ state: Record<string, any> }>(
      `select state from saves where user_id = 88`
    );
    const afterSt = savedRow.rows[0].state;
    expect(afterSt.holdings.SOL).toBeGreaterThan(4.5);
    expect(afterSt.holdings.BTC).toBe(0);
    expect(afterSt.spotLimitOrders.length).toBe(1);
    expect(afterSt.spotLimitOrders[0].id).toBe('off_btc_1');
    expect(afterSt.spotLimitOrders[0].coinId).toBe('BTC');
    expect(afterSt.spotLimitOrders[0].lockedUsd).toBeCloseTo(offlineState.spotLimitOrders[1].lockedUsd, 4);
  });
});




