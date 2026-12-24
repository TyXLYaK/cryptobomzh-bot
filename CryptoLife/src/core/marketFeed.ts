import {
  INITIAL_COINS,
  NEWS_INTERVAL_SEC,
  NEWS_ITEMS,
  WHALE_DURATION_SEC,
  WHALE_FAIR_PRICES,
} from '../data/gameData';
import type {
  Coin,
  CoinId,
  FuturesPosition,
  GridBotHistoryEntry,
  GridBotPosition,
} from '../types/game';
import {
  evaluateFuturesTriggerAtPrice,
  type FuturesCloseReasonCode,
} from './futuresSettlement';
import {
  getActiveWhaleCoinAtMs,
  getGridLevelPrices,
  GRID_BOT_LIMITS,
  stepSingleGridBotAtPrice,
} from './gridBot';
import {
  getCoinInternalDecimals,
  getCoinPriceBounds,
  PRICE_HISTORY_LIMIT,
  PRICE_TICK_MS,
  stepPrices,
  type CandlePoint,
  type MarketMicroStateMap,
} from './world';

/**
 * 15-minute seamless Brownian-Bridge simulation window (1125 ticks at 800ms).
 * - Computed once every 15 minutes (~3ms) and cached in RAM (~540KB for 3 windows).
 * - Zero database queries, zero state drift between RU Bun VPS and EU Supabase Edge Functions.
 * - Secret-keyed (`MARKET_SECRET`), so clients can NEVER predict future ticks.
 */
export const MARKET_WINDOW_TICKS = 1125;

const COIN_IDS: CoinId[] = INITIAL_COINS.map((c) => c.id);
const COIN_INDEX_BY_ID = Object.fromEntries(COIN_IDS.map((id, i) => [id, i])) as Record<CoinId, number>;
const BASE_PRICE_BY_ID = Object.fromEntries(INITIAL_COINS.map((c) => [c.id, c.price])) as Record<CoinId, number>;

export interface MarketNewsSnapshot {
  slot: number;
  index: number;
  secLeft: number;
}

export interface MarketCoinSnapshot {
  id: CoinId;
  price: number;
  prevPrice: number;
  history: number[];
}

export type ChartTimeframe = '2m' | '15m' | '1h' | '4h';

export interface CoinMarketStats {
  change1hPct: number;
  change24hPct: number;
  high24h: number;
  low24h: number;
}

export interface AuthoritativeMarketCandlesResponse {
  ok: true;
  coinId: CoinId;
  tf: Exclude<ChartTimeframe, '2m'>;
  tickSeq: number;
  serverTimeMs: number;
  candles: CandlePoint[];
  stats: CoinMarketStats;
}

export interface AuthoritativeMarketFullResponse {
  ok: true;
  mode: 'full';
  tickSeq: number;
  serverTimeMs: number;
  tickMs: number;
  news: MarketNewsSnapshot;
  coins: MarketCoinSnapshot[];
  stats?: Partial<Record<CoinId, CoinMarketStats>>;
}

export interface AuthoritativeMarketDeltaResponse {
  ok: true;
  mode: 'delta';
  fromTick: number;
  tickSeq: number;
  serverTimeMs: number;
  tickMs: number;
  news: MarketNewsSnapshot;
  deltas: Partial<Record<CoinId, number[]>>;
}

export type AuthoritativeMarketResponse =
  | AuthoritativeMarketFullResponse
  | AuthoritativeMarketDeltaResponse;

export interface CoinPriceCorridor {
  current: number;
  prev: number;
  min: number;
  max: number;
}

export interface AuthoritativeMarketCheck {
  tickSeq: number;
  coins: MarketCoinSnapshot[];
  corridors: Record<CoinId, CoinPriceCorridor>;
}

/** Fast, portable, deterministic keyed 32-bit hash (works identically in Bun, Node, Deno, browsers). */
function keyedHash32(secret: string, salt: string): number {
  let h1 = 0x811c9dc5 >>> 0;
  let h2 = 0x9e3779b1 >>> 0;
  for (let i = 0; i < secret.length; i++) {
    const ch = secret.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ ((ch + i * 17) & 0xff), 0x85ebca6b) >>> 0;
  }
  for (let i = 0; i < salt.length; i++) {
    const ch = salt.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ ((ch + i * 31) & 0xff), 0xc2b2ae35) >>> 0;
  }
  let x = (h1 ^ (h2 >>> 13) ^ (h2 << 7)) >>> 0;
  x ^= x >>> 16;
  x = Math.imul(x, 0x7feb352d) >>> 0;
  x ^= x >>> 15;
  x = Math.imul(x, 0x846ca68b) >>> 0;
  x ^= x >>> 16;
  return x >>> 0;
}

function keyedUnit(secret: string, salt: string): number {
  return keyedHash32(secret, salt) / 4294967296;
}

/** Smooth whale fair-price probability (mirrors getWhaleUpProbability in gameEngine.ts). */
function getWhaleUpProbInternal(coinId: CoinId, currentPrice: number): number {
  const fairPrice = WHALE_FAIR_PRICES[coinId] || BASE_PRICE_BY_ID[coinId] || 1;
  const safePrice = Number.isFinite(currentPrice) && currentPrice > 0 ? currentPrice : fairPrice;
  const logDeviation = Math.log(fairPrice / safePrice);
  const prob = 0.5 + 0.35 * Math.tanh(3.4 * logDeviation);
  return Math.max(0.15, Math.min(0.85, prob));
}

/** Deterministic UTC-hour whale target coin (matches getWhaleWaveState in gameEngine.ts). */
function getWhaleCoinForHour(hourIndex: number): CoinId {
  const x = Math.sin((hourIndex * 313 + 17) * 9301 + 49297) * 233280;
  const r = x - Math.floor(x);
  return COIN_IDS[Math.floor(r * COIN_IDS.length)] || 'BTC';
}

/** Global synchronized news state for any wall-clock timestamp (secret-keyed so clients cannot peek). */
export function getGlobalMarketNews(nowMs: number, secret: string): MarketNewsSnapshot {
  const slot = Math.floor(nowMs / (NEWS_INTERVAL_SEC * 1000));
  const len = Math.max(1, NEWS_ITEMS.length);
  const rawIdx = keyedHash32(secret, `news:idx:${slot}`) % len;
  const prevIdx = keyedHash32(secret, `news:idx:${slot - 1}`) % len;
  const index = rawIdx === prevIdx ? (rawIdx + 1) % len : rawIdx;
  const secIntoSlot = Math.floor((((nowMs % (NEWS_INTERVAL_SEC * 1000)) + NEWS_INTERVAL_SEC * 1000) % (NEWS_INTERVAL_SEC * 1000)) / 1000);
  const secLeft = Math.max(1, NEWS_INTERVAL_SEC - secIntoSlot);
  return { slot, index, secLeft };
}

function isSellTheNewsSlot(slot: number, secret: string): boolean {
  // 25% of news headlines turn into a delayed sell-the-news reversal after initial wave
  return keyedUnit(secret, `news:trap:${slot}`) < 0.25;
}

/**
 * Computes the continuous macro log-price anchor at boundary `windowId` for `coinId`.
 * Smoothly blends multi-horizon secret harmonics so prices wander realistically across
 * hours/days while remaining strictly inside safe bounds and never jumping at window edges.
 */
function computeWindowAnchorLog(coinId: CoinId, windowId: number, secret: string): number {
  const { base, floor, ceiling, isHighBeta } = getCoinPriceBounds(coinId);
  const fair = WHALE_FAIR_PRICES[coinId] || base;
  const maxSwing = isHighBeta ? 0.34 : 0.22;

  // Shared BTC macro wave (gives realistic crypto cycle alignment across coins)
  const btcPhase1 = keyedUnit(secret, 'macro:btc:p1') * Math.PI * 2;
  const btcPhase2 = keyedUnit(secret, 'macro:btc:p2') * Math.PI * 2;
  const btcPhase3 = keyedUnit(secret, 'macro:btc:p3') * Math.PI * 2;
  const btcMacro =
    0.45 * Math.sin(windowId * 0.085 + btcPhase1) +
    0.35 * Math.sin(windowId * 0.23 + btcPhase2) +
    0.20 * Math.cos(windowId * 0.51 + btcPhase3);

  // Coin-specific independent cycle + local secret knot jitter
  const cPhase1 = keyedUnit(secret, `macro:${coinId}:p1`) * Math.PI * 2;
  const cPhase2 = keyedUnit(secret, `macro:${coinId}:p2`) * Math.PI * 2;
  const coinCycle =
    0.55 * Math.sin(windowId * 0.14 + cPhase1) +
    0.45 * Math.cos(windowId * 0.37 + cPhase2);

  // Smooth interpolated random knot per window (filtered with neighbors to avoid sharp jumps)
  const kPrev = (keyedUnit(secret, `knot:${coinId}:${windowId - 1}`) - 0.5) * 2;
  const kCur = (keyedUnit(secret, `knot:${coinId}:${windowId}`) - 0.5) * 2;
  const kNext = (keyedUnit(secret, `knot:${coinId}:${windowId + 1}`) - 0.5) * 2;
  const smoothKnot = 0.25 * kPrev + 0.5 * kCur + 0.25 * kNext;

  const btcWeight = coinId === 'BTC' ? 0.65 : isHighBeta ? 0.25 : 0.38;
  const combined = btcWeight * btcMacro + (0.62 - btcWeight * 0.5) * coinCycle + 0.32 * smoothKnot;
  const targetPrice = fair * Math.exp(Math.max(-maxSwing, Math.min(maxSwing, combined * maxSwing)));
  const safeFloor = floor * 1.08;
  const safeCeiling = ceiling * 0.92;
  const clamped = Math.max(safeFloor, Math.min(safeCeiling, targetPrice));
  return Math.log(clamped);
}

interface ComputedMarketWindow {
  windowId: number;
  startTickSeq: number;
  /** `prices[coinIdx]` has length `MARKET_WINDOW_TICKS + 1` (indices 0..N inclusive). */
  prices: Float64Array[];
}

function buildMarketWindow(windowId: number, secret: string): ComputedMarketWindow {
  const startTickSeq = windowId * MARKET_WINDOW_TICKS;
  const N = MARKET_WINDOW_TICKS;

  const anchorStartLog = COIN_IDS.map((id) => computeWindowAnchorLog(id, windowId, secret));
  const anchorEndLog = COIN_IDS.map((id) => computeWindowAnchorLog(id, windowId + 1, secret));

  // Initialize working coins at anchorStartLog
  let workingCoins: Coin[] = INITIAL_COINS.map((c, idx) => {
    const startP = Math.exp(anchorStartLog[idx]);
    const dec = getCoinInternalDecimals(startP);
    const rounded = Number(startP.toFixed(dec));
    return {
      ...c,
      price: rounded,
      prevPrice: rounded,
      history: [rounded],
    };
  });

  // Deterministic window-local RNG seeded by secret + windowId
  let rngState = keyedHash32(secret, `winrng:${windowId}`) || 0x13579bdf;
  const winRng = {
    next(): number {
      rngState = (rngState + 0x6d2b79f5) | 0;
      let t = Math.imul(rngState ^ (rngState >>> 15), 1 | rngState);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
  };

  // Seed initial micro-state deterministically per coin for this window
  const microState: MarketMicroStateMap = {};
  for (const cid of COIN_IDS) {
    const u0 = keyedUnit(secret, `micro0:${cid}:${windowId}`);
    microState[cid] = {
      volCluster: 0.85 + u0 * 0.35,
      regime: u0 < 0.42 ? 'chop' : u0 < 0.60 ? 'bull' : u0 < 0.80 ? 'bear' : u0 < 0.90 ? 'trap_up' : 'trap_down',
      regimeAge: Math.floor(((u0 * 31.7) % 1) * 14),
      regimeDuration: 22 + Math.floor(((u0 * 73.1) % 1) * 28),
    };
  }

  // Track raw log path [0..N] for each coin
  const rawLogs: Float64Array[] = COIN_IDS.map((_, idx) => {
    const arr = new Float64Array(N + 1);
    arr[0] = anchorStartLog[idx];
    return arr;
  });

  // Irregular Whale Wave phase tracker (4..11 ticks = 3.2s..8.8s per phase, 30% stop-hunt!)
  let whalePhaseDir: 'pump' | 'dump' = 'pump';
  let whalePhaseAge = 0;
  let whalePhaseDur = 6;
  let whaleStopHunt = false;
  let whaleActiveHour = -1;

  let prevNewsSlot = Math.floor((startTickSeq * PRICE_TICK_MS) / (NEWS_INTERVAL_SEC * 1000));
  let newsAgeTicks = 6;

  for (let step = 1; step <= N; step++) {
    const tickSeq = startTickSeq + step;
    const tickMs = tickSeq * PRICE_TICK_MS;

    // Global synchronized news
    const newsSnap = getGlobalMarketNews(tickMs, secret);
    const newsChanged = newsSnap.slot !== prevNewsSlot;
    if (newsChanged) {
      prevNewsSlot = newsSnap.slot;
      newsAgeTicks = 0;
    } else {
      newsAgeTicks = Math.min(60, newsAgeTicks + 1);
    }
    const newsItem = NEWS_ITEMS[newsSnap.index % NEWS_ITEMS.length];
    const sellTheNews = isSellTheNewsSlot(newsSnap.slot, secret);

    // Whale Wave (:50-:59 UTC) with irregular phases & 30% stop-hunts
    const hourIndex = Math.floor(tickMs / 3_600_000);
    const secIntoHour = Math.floor((((tickMs % 3_600_000) + 3_600_000) % 3_600_000) / 1000);
    const whaleIsActive = secIntoHour >= 3600 - WHALE_DURATION_SEC;
    const whaleCoinId = getWhaleCoinForHour(hourIndex);

    if (whaleIsActive) {
      if (whaleActiveHour !== hourIndex || whalePhaseAge >= whalePhaseDur) {
        whaleActiveHour = hourIndex;
        whalePhaseAge = 0;
        const targetCoin = workingCoins[COIN_INDEX_BY_ID[whaleCoinId]];
        const upProb = getWhaleUpProbInternal(whaleCoinId, targetCoin ? targetCoin.price : 1);
        const dirRoll = keyedUnit(secret, `whale:dir:${tickSeq}`);
        const durRoll = keyedUnit(secret, `whale:dur:${tickSeq}`);
        const huntRoll = keyedUnit(secret, `whale:hunt:${tickSeq}`);
        whalePhaseDir = dirRoll < upProb ? 'pump' : 'dump';
        whalePhaseDur = 4 + Math.floor(durRoll * 8); // 4..11 ticks (3.2s..8.8s)
        whaleStopHunt = huntRoll < 0.30; // 30% liquidity-grab stop-hunt phases
      } else {
        whalePhaseAge += 1;
      }
    } else {
      whaleActiveHour = -1;
      whalePhaseAge = 0;
      whaleStopHunt = false;
    }

    workingCoins = stepPrices(
      workingCoins,
      {
        walk: true,
        newsEffects: newsItem?.effects,
        newsChanged,
        newsAgeTicks,
        newsSellTheNews: sellTheNews,
        whale: {
          isActive: whaleIsActive,
          coinId: whaleCoinId,
          direction: whalePhaseDir,
          phaseAge: whalePhaseAge,
          stopHunt: whaleStopHunt,
        },
        microState,
      },
      winRng
    );

    for (let c = 0; c < COIN_IDS.length; c++) {
      rawLogs[c][step] = Math.log(Math.max(1e-8, workingCoins[c].price));
    }
  }

  // Apply seamless Brownian-Bridge endpoint alignment so window[W][N] === window[W+1][0] with ZERO jump
  const prices: Float64Array[] = COIN_IDS.map((cid, c) => {
    const { floor, ceiling } = getCoinPriceBounds(cid);
    const out = new Float64Array(N + 1);
    const rawEnd = rawLogs[c][N];
    const totalBridgeDelta = anchorEndLog[c] - rawEnd;
    for (let t = 0; t <= N; t++) {
      const bridgedLog = rawLogs[c][t] + (t / N) * totalBridgeDelta;
      const rawP = Math.exp(bridgedLog);
      const clamped = Math.max(floor, Math.min(ceiling, rawP));
      const dec = getCoinInternalDecimals(clamped);
      out[t] = Number(clamped.toFixed(dec));
    }
    return out;
  });

  return { windowId, startTickSeq, prices };
}

/**
 * Lightweight stateful RAM cache (~540KB max) that keeps the 3 most recent 15-minute windows.
 * Safe for both persistent Bun servers AND warm Supabase Deno Edge Function isolates.
 */
export class ServerMarketEngine {
  private readonly cache = new Map<string, ComputedMarketWindow>();
  private readonly maxCachedWindows = 18;

  private getWindow(windowId: number, secret: string): ComputedMarketWindow {
    const key = `${windowId}:${keyedHash32(secret, 'id')}`;
    const hit = this.cache.get(key);
    if (hit) return hit;

    const built = buildMarketWindow(windowId, secret);
    this.cache.set(key, built);
    if (this.cache.size > this.maxCachedWindows) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey !== undefined) this.cache.delete(oldestKey);
    }
    return built;
  }

  public getPriceAtTick(coinId: CoinId, tickSeq: number, secret: string): number {
    const cIdx = COIN_INDEX_BY_ID[coinId] ?? 0;
    const windowId = Math.floor(tickSeq / MARKET_WINDOW_TICKS);
    const offset = tickSeq - windowId * MARKET_WINDOW_TICKS;
    const win = this.getWindow(windowId, secret);
    return win.prices[cIdx][offset];
  }

  public getHistoryForCoin(
    coinId: CoinId,
    endTickSeq: number,
    count: number,
    secret: string
  ): number[] {
    const safeCount = Math.max(1, Math.min(PRICE_HISTORY_LIMIT, Math.trunc(count)));
    const cIdx = COIN_INDEX_BY_ID[coinId] ?? 0;
    const out = new Array<number>(safeCount);
    const startTick = endTickSeq - safeCount + 1;

    let curWinId = Math.floor(startTick / MARKET_WINDOW_TICKS);
    let win = this.getWindow(curWinId, secret);

    for (let i = 0; i < safeCount; i++) {
      const t = startTick + i;
      const wId = Math.floor(t / MARKET_WINDOW_TICKS);
      if (wId !== curWinId) {
        curWinId = wId;
        win = this.getWindow(curWinId, secret);
      }
      const offset = t - curWinId * MARKET_WINDOW_TICKS;
      out[i] = win.prices[cIdx][offset];
    }
    return out;
  }

  /**
   * Returns authoritative market snapshot for `nowMs`.
   * - If `sinceTickSeq` is provided and within 60 ticks (~48s), returns compact delta ticks (~350 bytes).
   * - Otherwise returns full 144-tick candlestick history for all 20 coins.
   */
  public getSnapshot(
    nowMs: number,
    secret: string,
    sinceTickSeq?: number | null
  ): AuthoritativeMarketResponse {
    const tickSeq = Math.floor(nowMs / PRICE_TICK_MS);
    const news = getGlobalMarketNews(nowMs, secret);

    if (
      typeof sinceTickSeq === 'number' &&
      Number.isSafeInteger(sinceTickSeq) &&
      sinceTickSeq > 0 &&
      sinceTickSeq <= tickSeq &&
      tickSeq - sinceTickSeq <= 60
    ) {
      const missingCount = tickSeq - sinceTickSeq;
      const deltas: Partial<Record<CoinId, number[]>> = {};
      if (missingCount > 0) {
        for (const cid of COIN_IDS) {
          deltas[cid] = this.getHistoryForCoin(cid, tickSeq, missingCount, secret);
        }
      }
      return {
        ok: true,
        mode: 'delta',
        fromTick: sinceTickSeq,
        tickSeq,
        serverTimeMs: nowMs,
        tickMs: PRICE_TICK_MS,
        news,
        deltas,
      };
    }

    const coins: MarketCoinSnapshot[] = COIN_IDS.map((cid) => {
      const history = this.getHistoryForCoin(cid, tickSeq, PRICE_HISTORY_LIMIT, secret);
      const price = history[history.length - 1];
      const prevPrice = history[history.length - 2] ?? price;
      return { id: cid, price, prevPrice, history };
    });

    const stats: Partial<Record<CoinId, CoinMarketStats>> = {};
    for (let i = 0; i < coins.length; i++) {
      stats[coins[i].id] = this.computeCoinOverviewStats(coins[i].id, tickSeq, coins[i].price, secret);
    }

    return {
      ok: true,
      mode: 'full',
      tickSeq,
      serverTimeMs: nowMs,
      tickMs: PRICE_TICK_MS,
      news,
      coins,
      stats,
    };
  }

  /**
   * Computes O(1)-fast 1h change %, 24h change %, and 24h High/Low from continuous 15m macro anchors
   * plus the live price. Takes <0.01ms per coin with zero extra window builds.
   */
  public computeCoinOverviewStats(
    coinId: CoinId,
    tickSeq: number,
    currentPrice: number,
    secret: string
  ): CoinMarketStats {
    const curWin = Math.floor(tickSeq / MARKET_WINDOW_TICKS);
    const frac = (tickSeq - curWin * MARKET_WINDOW_TICKS) / MARKET_WINDOW_TICKS;

    // Interpolated exact anchor 1h (4 windows) and 24h (96 windows) ago
    const log1hA = computeWindowAnchorLog(coinId, curWin - 4, secret);
    const log1hB = computeWindowAnchorLog(coinId, curWin - 3, secret);
    const price1hAgo = Math.exp(log1hA + (log1hB - log1hA) * frac);

    const log24hA = computeWindowAnchorLog(coinId, curWin - 96, secret);
    const log24hB = computeWindowAnchorLog(coinId, curWin - 95, secret);
    const price24hAgo = Math.exp(log24hA + (log24hB - log24hA) * frac);

    let high24h = currentPrice;
    let low24h = currentPrice;
    for (let w = curWin - 96; w <= curWin; w++) {
      const p = Math.exp(computeWindowAnchorLog(coinId, w, secret));
      if (p > high24h) high24h = p;
      if (p < low24h) low24h = p;
    }

    const dec = getCoinInternalDecimals(currentPrice);
    const change1hPct = price1hAgo > 0 ? Number((((currentPrice - price1hAgo) / price1hAgo) * 100).toFixed(2)) : 0;
    const change24hPct = price24hAgo > 0 ? Number((((currentPrice - price24hAgo) / price24hAgo) * 100).toFixed(2)) : 0;
    return {
      change1hPct,
      change24hPct,
      high24h: Number(high24h.toFixed(dec)),
      low24h: Number(low24h.toFixed(dec)),
    };
  }

  /**
   * Builds 24 OHLC candlesticks for higher timeframes (`15m`, `1h`, `4h`) from authoritative server windows.
   * - `15m`: 24 candles × ~37.5s (47 ticks each) = 15 minutes
   * - `1h`:  24 candles × ~2.5m (188 ticks each) = 1 hour
   * - `4h`:  24 candles × 10m (750 ticks each)   = 4 hours
   */
  public getTimeframeCandles(
    coinId: CoinId,
    tf: Exclude<ChartTimeframe, '2m'>,
    nowMs: number,
    secret: string
  ): AuthoritativeMarketCandlesResponse {
    const tickSeq = Math.floor(nowMs / PRICE_TICK_MS);
    const cIdx = COIN_INDEX_BY_ID[coinId] ?? 0;
    const candleCount = 24;
    const ticksPerCandle = tf === '15m' ? 47 : tf === '1h' ? 188 : 750;
    const currentBucketStartTick = Math.floor(tickSeq / ticksPerCandle) * ticksPerCandle;
    const startTick = currentBucketStartTick - (candleCount - 1) * ticksPerCandle;

    // For 4h (18,000 ticks), sample every 5 ticks (4s resolution) inside each 10m candle to stay <1ms while keeping accurate wicks
    const stride = tf === '4h' ? 5 : tf === '1h' ? 2 : 1;
    const candles: CandlePoint[] = [];
    let curWinId = Math.floor(startTick / MARKET_WINDOW_TICKS);
    let win = this.getWindow(curWinId, secret);
    let prevClose: number | null = null;

    const readPrice = (t: number): number => {
      const wId = Math.floor(t / MARKET_WINDOW_TICKS);
      if (wId !== curWinId) {
        curWinId = wId;
        win = this.getWindow(curWinId, secret);
      }
      return win.prices[cIdx][t - curWinId * MARKET_WINDOW_TICKS];
    };

    for (let i = 0; i < candleCount; i++) {
      const cStart = startTick + i * ticksPerCandle;
      const cEnd = Math.min(tickSeq, cStart + ticksPerCandle - 1);
      const firstP = readPrice(cStart);
      const open = prevClose ?? firstP;
      const close = readPrice(cEnd);
      let high = Math.max(open, close);
      let low = Math.min(open, close);
      for (let t = cStart; t <= cEnd; t += stride) {
        const p = readPrice(t);
        if (p > high) high = p;
        if (p < low) low = p;
      }
      prevClose = close;
      candles.push({
        open,
        high,
        low,
        close,
        isLive: i === candleCount - 1,
      });
    }

    const livePrice = candles.length > 0 ? candles[candles.length - 1].close : this.getPriceAtTick(coinId, tickSeq, secret);
    const stats = this.computeCoinOverviewStats(coinId, tickSeq, livePrice, secret);

    return {
      ok: true,
      coinId,
      tf,
      tickSeq,
      serverTimeMs: nowMs,
      candles,
      stats,
    };
  }

  /**
   * Builds server-authoritative coins + recent price corridors `[min, max]` for `/api/sync` anti-hack verification.
   * Covers `lookbackSec` (clamped 60s..1800s) so legitimate open positions/recent trades always validate cleanly,
   * while forged DevTools prices are caught immediately.
   */
  public getVerificationContext(
    nowMs: number,
    secret: string,
    lookbackSec = 180
  ): AuthoritativeMarketCheck {
    const tickSeq = Math.floor(nowMs / PRICE_TICK_MS);
    const safeLookbackTicks = Math.max(
      75,
      Math.min(MARKET_WINDOW_TICKS * 2, Math.ceil((Math.max(60, Math.min(1800, lookbackSec)) * 1000) / PRICE_TICK_MS))
    );

    const coins: MarketCoinSnapshot[] = [];
    const corridors = {} as Record<CoinId, CoinPriceCorridor>;

    for (const cid of COIN_IDS) {
      const history = this.getHistoryForCoin(cid, tickSeq, PRICE_HISTORY_LIMIT, secret);
      const current = history[history.length - 1];
      const prev = history[history.length - 2] ?? current;
      coins.push({ id: cid, price: current, prevPrice: prev, history });

      let min = current;
      let max = current;
      const startTick = tickSeq - safeLookbackTicks + 1;
      const cIdx = COIN_INDEX_BY_ID[cid];
      let curWinId = Math.floor(startTick / MARKET_WINDOW_TICKS);
      let win = this.getWindow(curWinId, secret);
      for (let t = startTick; t <= tickSeq; t++) {
        const wId = Math.floor(t / MARKET_WINDOW_TICKS);
        if (wId !== curWinId) {
          curWinId = wId;
          win = this.getWindow(curWinId, secret);
        }
        const p = win.prices[cIdx][t - curWinId * MARKET_WINDOW_TICKS];
        if (p < min) min = p;
        if (p > max) max = p;
      }
      corridors[cid] = { current, prev, min, max };
    }

    return { tickSeq, coins, corridors };
  }

  /**
   * Scans the authoritative server price curve for `coinId` between `fromMs` and `toMs`
   * (capped to the last 24h) to detect whether a spot limit order crossed `targetPrice`
   * while the player was offline.
   *
   * Uses adaptive sampling stride for multi-hour offline windows so even 24h catch-up
   * runs in a couple milliseconds with zero database queries.
   */
  public findLimitOrderTriggerPrice(
    coinId: CoinId,
    side: 'buy' | 'sell',
    targetPrice: number,
    fromMs: number,
    toMs: number,
    secret: string
  ): { fillPrice: number; triggeredAtMs: number } | null {
    if (!Number.isFinite(targetPrice) || targetPrice <= 0) return null;
    const cIdx = COIN_INDEX_BY_ID[coinId];
    if (cIdx === undefined) return null;

    const endMs = Math.max(0, Math.floor(toMs));
    const maxLookbackMs = 24 * 60 * 60 * 1000;
    const startMs = Math.max(endMs - maxLookbackMs, Math.min(endMs, Math.floor(fromMs)));

    const startTick = Math.floor(startMs / PRICE_TICK_MS);
    const endTick = Math.floor(endMs / PRICE_TICK_MS);
    if (endTick < startTick) return null;

    const totalTicks = endTick - startTick + 1;
    // Exact 1-tick resolution up to 30m; 4s stride up to 4h; 12s stride up to 24h
    const stride = totalTicks <= 2250 ? 1 : totalTicks <= 18_000 ? 5 : 15;

    let curWinId = Math.floor(startTick / MARKET_WINDOW_TICKS);
    let win = this.getWindow(curWinId, secret);

    const readTickPrice = (t: number): number => {
      const wId = Math.floor(t / MARKET_WINDOW_TICKS);
      if (wId !== curWinId) {
        curWinId = wId;
        win = this.getWindow(curWinId, secret);
      }
      return win.prices[cIdx][t - curWinId * MARKET_WINDOW_TICKS];
    };

    const matches = (p: number): boolean => (side === 'buy' ? p <= targetPrice : p >= targetPrice);

    for (let t = startTick; t <= endTick; t += stride) {
      const p = readTickPrice(t);
      if (matches(p)) {
        // Refine back to the exact first crossing tick inside this stride bucket
        let exactTick = t;
        let exactPrice = p;
        if (stride > 1 && t > startTick) {
          const refineFrom = Math.max(startTick, t - stride + 1);
          for (let rt = refineFrom; rt <= t; rt++) {
            const rp = readTickPrice(rt);
            if (matches(rp)) {
              exactTick = rt;
              exactPrice = rp;
              break;
            }
          }
        }
        // If already crossed on the very first tick, fill at market price; otherwise fill at the limit/crossed price
        const fillPrice =
          exactTick === startTick
            ? exactPrice
            : side === 'buy'
              ? Math.min(targetPrice, exactPrice)
              : Math.max(targetPrice, exactPrice);
        return {
          fillPrice,
          triggeredAtMs: Math.min(endMs, exactTick * PRICE_TICK_MS),
        };
      }
    }

    // Always inspect the final live tick if stride stepped past it
    if ((endTick - startTick) % stride !== 0) {
      const finalPrice = readTickPrice(endTick);
      if (matches(finalPrice)) {
        return {
          fillPrice:
            side === 'buy' ? Math.min(targetPrice, finalPrice) : Math.max(targetPrice, finalPrice),
          triggeredAtMs: endMs,
        };
      }
    }

    return null;
  }

  /**
   * Scans the authoritative server price curve for an open futures position between `fromMs` and `toMs`
   * (capped to 24h) to detect the chronologically FIRST Take-Profit, Stop-Loss, or Liquidation trigger
   * while the player was offline.
   */
  public findFuturesTriggerPrice(
    pos: FuturesPosition,
    fromMs: number,
    toMs: number,
    secret: string
  ): { reasonCode: FuturesCloseReasonCode; fillPrice: number; triggeredAtMs: number } | null {
    if (!pos || !Number.isFinite(pos.entryPrice) || pos.entryPrice <= 0 || pos.margin <= 0) {
      return null;
    }
    const cIdx = COIN_INDEX_BY_ID[pos.coinId];
    if (cIdx === undefined) return null;

    const endMs = Math.max(0, Math.floor(toMs));
    const maxLookbackMs = 24 * 60 * 60 * 1000;
    const startMs = Math.max(endMs - maxLookbackMs, Math.min(endMs, Math.floor(fromMs)));

    const startTick = Math.floor(startMs / PRICE_TICK_MS);
    const endTick = Math.floor(endMs / PRICE_TICK_MS);
    if (endTick < startTick) return null;

    const totalTicks = endTick - startTick + 1;
    // Exact 1-tick resolution up to 30m; 4s stride up to 4h; 12s stride up to 24h
    const stride = totalTicks <= 2250 ? 1 : totalTicks <= 18_000 ? 5 : 15;

    let curWinId = Math.floor(startTick / MARKET_WINDOW_TICKS);
    let win = this.getWindow(curWinId, secret);

    const readTickPrice = (t: number): number => {
      const wId = Math.floor(t / MARKET_WINDOW_TICKS);
      if (wId !== curWinId) {
        curWinId = wId;
        win = this.getWindow(curWinId, secret);
      }
      return win.prices[cIdx][t - curWinId * MARKET_WINDOW_TICKS];
    };

    for (let t = startTick; t <= endTick; t += stride) {
      const p = readTickPrice(t);
      const hit = evaluateFuturesTriggerAtPrice(pos, p, 'ru');
      if (hit) {
        let exactTick = t;
        let exactPrice = p;
        let exactReason = hit.reasonCode;
        if (stride > 1 && t > startTick) {
          const refineFrom = Math.max(startTick, t - stride + 1);
          for (let rt = refineFrom; rt <= t; rt++) {
            const rp = readTickPrice(rt);
            const rHit = evaluateFuturesTriggerAtPrice(pos, rp, 'ru');
            if (rHit) {
              exactTick = rt;
              exactPrice = rp;
              exactReason = rHit.reasonCode;
              break;
            }
          }
        }
        return {
          reasonCode: exactReason,
          fillPrice: exactPrice,
          triggeredAtMs: Math.min(endMs, exactTick * PRICE_TICK_MS),
        };
      }
    }

    if ((endTick - startTick) % stride !== 0) {
      const finalPrice = readTickPrice(endTick);
      const finalHit = evaluateFuturesTriggerAtPrice(pos, finalPrice, 'ru');
      if (finalHit) {
        return {
          reasonCode: finalHit.reasonCode,
          fillPrice: finalPrice,
          triggeredAtMs: endMs,
        };
      }
    }

    return null;
  }

  /**
   * Replays a single active Spot Grid Bot across the authoritative server price curve
   * up to `GRID_BOT_LIMITS.maxOfflineReplayMs` (12h) using adaptive stride.
   */
  public replayGridBotOffline(
    bot: GridBotPosition,
    fromMs: number,
    toMs: number,
    day: number,
    secret: string
  ): {
    bot: GridBotPosition | null;
    changed: boolean;
    fillsCount: number;
    stopLoss: { coinId: CoinId; pnlUsd: number; returnedUsd: number } | null;
    historyEntry: GridBotHistoryEntry | null;
  } {
    const batch = this.replayGridBotsOffline([bot], fromMs, toMs, day, secret);
    return {
      bot: batch.bots[0] ?? null,
      changed: batch.changed,
      fillsCount: batch.fillsCount,
      stopLoss: batch.stopLosses[0] ?? null,
      historyEntry: batch.historyEntries[0] ?? null,
    };
  }

  /**
   * Single-pass batched offline replay for all active Spot Grid Bots of a player.
   * Walks each 15-minute authoritative market window ONCE across all bots (up to 12h),
   * respecting per-bot `lastEvalAtMs` watermarks for strict idempotency.
   */
  public replayGridBotsOffline(
    bots: GridBotPosition[],
    savedAtMs: number,
    toMs: number,
    day: number,
    secret: string
  ): {
    bots: GridBotPosition[];
    changed: boolean;
    fillsCount: number;
    stopLosses: Array<{ coinId: CoinId; pnlUsd: number; returnedUsd: number }>;
    historyEntries: GridBotHistoryEntry[];
  } {
    if (!Array.isArray(bots) || bots.length === 0) {
      return { bots: [], changed: false, fillsCount: 0, stopLosses: [], historyEntries: [] };
    }

    const endMs = Math.max(0, Math.floor(toMs));
    const endTick = Math.floor(endMs / PRICE_TICK_MS);
    const maxLookbackFloorMs = Math.max(0, endMs - GRID_BOT_LIMITS.maxOfflineReplayMs);

    interface ActiveReplayItem {
      bot: GridBotPosition;
      cIdx: number;
      startTick: number;
      levelPrices: number[];
      stopped: boolean;
    }

    const items: ActiveReplayItem[] = [];
    let minStartTick = endTick + 1;

    for (const bot of bots) {
      const cIdx = COIN_INDEX_BY_ID[bot.coinId];
      if (cIdx === undefined) {
        items.push({
          bot,
          cIdx: -1,
          startTick: endTick + 1,
          levelPrices: [],
          stopped: false,
        });
        continue;
      }
      const watermarkMs = Math.max(
        savedAtMs,
        Number(bot.startedAtMs) || 0,
        Number(bot.lastEvalAtMs) || 0
      );
      const effectiveFromMs = Math.max(maxLookbackFloorMs, watermarkMs);
      // Start strictly after the already-evaluated tick to prevent duplicate fills
      const botStartTick = Math.floor(effectiveFromMs / PRICE_TICK_MS) + 1;
      if (botStartTick <= endTick && botStartTick < minStartTick) {
        minStartTick = botStartTick;
      }
      const safeLevels = Math.max(2, Math.min(12, Math.floor(bot.levels)));
      items.push({
        bot,
        cIdx,
        startTick: botStartTick,
        levelPrices: getGridLevelPrices(bot.lowerPrice, bot.upperPrice, safeLevels),
        stopped: false,
      });
    }

    if (minStartTick > endTick) {
      return { bots, changed: false, fillsCount: 0, stopLosses: [], historyEntries: [] };
    }

    const totalTicks = endTick - minStartTick + 1;
    // Exact 1-tick resolution up to 30m; 4s stride up to 4h; ~9.6s stride up to 12h
    const stride = totalTicks <= 2250 ? 1 : totalTicks <= 18_000 ? 5 : 12;

    let curWinId = Math.floor(minStartTick / MARKET_WINDOW_TICKS);
    let win = this.getWindow(curWinId, secret);
    let changed = false;
    let fillsCount = 0;
    const stopLosses: Array<{ coinId: CoinId; pnlUsd: number; returnedUsd: number }> = [];
    const historyEntries: GridBotHistoryEntry[] = [];

    const evalAtTick = (t: number, tickNowMs: number, isFinal: boolean) => {
      const wId = Math.floor(t / MARKET_WINDOW_TICKS);
      if (wId !== curWinId) {
        curWinId = wId;
        win = this.getWindow(curWinId, secret);
      }
      const localIdx = t - curWinId * MARKET_WINDOW_TICKS;
      const whaleCoinId = getActiveWhaleCoinAtMs(tickNowMs);

      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        if (it.stopped || it.cIdx < 0 || t < it.startTick) continue;
        const p = win.prices[it.cIdx][localIdx];
        const res = stepSingleGridBotAtPrice(it.bot, p, tickNowMs, day, {
          levelPrices: it.levelPrices,
          whaleCoinId,
          stampEvalAtMs: isFinal,
        });
        if (res.stopLoss) {
          it.stopped = true;
          changed = true;
          stopLosses.push(res.stopLoss);
          if (res.historyEntry) historyEntries.unshift(res.historyEntry);
          continue;
        }
        if (res.changed) {
          changed = true;
          fillsCount += res.fillsCount;
        }
        if (res.bot) {
          it.bot = res.bot;
        }
      }
    };

    for (let t = minStartTick; t <= endTick; t += stride) {
      const isFinal = t === endTick;
      const tickNowMs = isFinal ? endMs : Math.min(endMs, t * PRICE_TICK_MS);
      evalAtTick(t, tickNowMs, isFinal);
    }

    if ((endTick - minStartTick) % stride !== 0) {
      evalAtTick(endTick, endMs, true);
    }

    const nextBots: GridBotPosition[] = [];
    for (let i = 0; i < items.length; i++) {
      if (!items[i].stopped) {
        nextBots.push(items[i].bot);
      }
    }

    return {
      bots: nextBots,
      changed,
      fillsCount,
      stopLosses,
      historyEntries,
    };
  }
}

export const sharedServerMarket = new ServerMarketEngine();
