import { describe, expect, test } from 'bun:test';
import {
  MARKET_WINDOW_TICKS,
  ServerMarketEngine,
  getGlobalMarketNews,
} from '../src/core/marketFeed';
import { sharedServerMarket as denoEdgeMarket } from '../supabase/functions/game-api/marketFeed';
import { buildCandleBuckets, CANDLE_TICKS, PRICE_TICK_MS } from '../src/core/world';
import { sanitizeAndVerifySync } from '../src/core/antiCheat';
import { createInitialState, getFuturesPnl } from '../src/utils/gameEngine';
import { createInitialCoins } from '../src/utils/gameEngine';

describe('server-authoritative global market feed & anti-hack integrity', () => {
  const TEST_SECRET = 'test-market-secret-key-for-ru-eu-sync-verification-2026';

  test('RU Bun engine and EU Supabase Edge engine produce bit-for-bit identical prices and news', () => {
    const bunEngine = new ServerMarketEngine();
    const nowMs = Date.UTC(2026, 11, 8, 14, 53, 12); // Inside Whale Wave (:50-:59)

    const bunFull = bunEngine.getSnapshot(nowMs, TEST_SECRET, null);
    const edgeFull = denoEdgeMarket.getSnapshot(nowMs, TEST_SECRET, null);

    expect(bunFull.mode).toBe('full');
    expect(edgeFull.mode).toBe('full');
    if (bunFull.mode !== 'full' || edgeFull.mode !== 'full') return;

    expect(bunFull.tickSeq).toBe(edgeFull.tickSeq);
    expect(bunFull.news).toEqual(edgeFull.news);
    expect(bunFull.coins.length).toBe(edgeFull.coins.length);

    for (let i = 0; i < bunFull.coins.length; i++) {
      expect(bunFull.coins[i].id).toBe(edgeFull.coins[i].id);
      expect(bunFull.coins[i].price).toBe(edgeFull.coins[i].price);
      expect(bunFull.coins[i].prevPrice).toBe(edgeFull.coins[i].prevPrice);
      expect(bunFull.coins[i].history).toEqual(edgeFull.coins[i].history);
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
});
