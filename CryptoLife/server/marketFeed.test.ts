import { describe, expect, test } from 'bun:test';
import {
  MARKET_WINDOW_TICKS,
  ServerMarketEngine,
  getGlobalMarketNews,
} from '../src/core/marketFeed';
import { buildCandleBuckets, CANDLE_TICKS, PRICE_TICK_MS } from '../src/core/world';
import { sanitizeAndVerifySync } from '../src/core/antiCheat';
import { createInitialState, getFuturesPnl } from '../src/utils/gameEngine';
import { createInitialCoins } from '../src/utils/gameEngine';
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

    const [marketPanelSrc, marketChartDrawSrc] = await Promise.all([
      Bun.file(new URL('../src/components/MarketPanel.tsx', import.meta.url)).text(),
      Bun.file(new URL('../src/components/market/marketChartDraw.ts', import.meta.url)).text(),
    ]);
    expect(marketPanelSrc.includes('if (displayCandles.length >= 15) return displayCandles.map')).toBe(true);
    expect(marketPanelSrc.includes('prevSignalByTfRef')).toBe(true);
    expect(marketPanelSrc.includes('tfBadgeLabel')).toBe(true);
    expect(marketPanelSrc.includes('isMeaningfulSpotPos')).toBe(true);
    expect((marketPanelSrc + '\n' + marketChartDrawSrc).includes('emaPeriod')).toBe(true);
  });
});
