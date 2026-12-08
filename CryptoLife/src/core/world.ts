import { DAY_SECONDS, INITIAL_COINS, STREET_EVENTS } from '../data/gameData';
import type { Coin, CoinId } from '../types/game';
import { pickIndex, type Rng } from './rng';

const BASE_PRICE_BY_ID = Object.fromEntries(INITIAL_COINS.map((c) => [c.id, c.price])) as Record<CoinId, number>;
const HIGH_BETA_COINS = new Set<CoinId>(['PEPE', 'SHIB', 'WIF', 'DOGE', 'SUI', 'APT']);

export function getCoinPriceDecimals(price: number): number {
  return price < 0.001 ? 7 : price < 0.01 ? 6 : 4;
}

export function getCoinPriceBounds(coinId: CoinId): { base: number; floor: number; ceiling: number; isHighBeta: boolean } {
  const base = BASE_PRICE_BY_ID[coinId] || 1;
  const isHighBeta = HIGH_BETA_COINS.has(coinId);
  const floor = Math.max(0.000005, Number((base * (isHighBeta ? 0.32 : 0.5)).toFixed(6)));
  const ceiling = Number((base * (isHighBeta ? 2.1 : 1.6)).toFixed(base < 0.01 ? 6 : 4));
  return { base, floor, ceiling, isHighBeta };
}

export const PRICE_TICK_MS = 800;
/** Number of 800ms price jumps per candlestick (8 ticks = 6.4 seconds). */
export const CANDLE_TICKS = 8;
/** Strongly damped 0.8s step scale calibrated for 8-tick candles so ticks stay smooth and controlled. */
export const PRICE_STEP_SCALE = 0.048;
/** 144 ticks at 800ms = 18 full eight-tick candles of live chart history. */
export const PRICE_HISTORY_LIMIT = 144;

/**
 * Computes the latest consecutive directional streak (all up or all down) from price history.
 * Returns `streak: 0, dir: 0` when flat or fewer than 2 points exist.
 */
export function getConsecutiveDirectionStreak(
  history: readonly number[],
  currentPrice?: number
): { dir: -1 | 0 | 1; streak: number } {
  if (history.length === 0) return { dir: 0, streak: 0 };
  const appendCur =
    typeof currentPrice === 'number' &&
    Number.isFinite(currentPrice) &&
    history[history.length - 1] !== currentPrice;
  const len = appendCur ? history.length + 1 : history.length;
  if (len < 2) return { dir: 0, streak: 0 };
  const getAt = (idx: number) => (idx < history.length ? history[idx] : (currentPrice as number));

  const lastDiff = getAt(len - 1) - getAt(len - 2);
  if (lastDiff === 0) return { dir: 0, streak: 0 };
  const dir: -1 | 1 = lastDiff > 0 ? 1 : -1;
  let streak = 1;
  for (let i = len - 2; i >= 1; i--) {
    const diff = getAt(i) - getAt(i - 1);
    if (dir > 0 ? diff > 0 : diff < 0) {
      streak++;
    } else {
      break;
    }
  }
  return { dir, streak };
}

/**
 * Gentle probability that the next random tick moves opposite to the current directional streak:
 * - streak 0..1 -> 50.0%
 * - streak 2    -> 52.5%
 * - streak 3    -> 54.0%
 * - streak 4    -> 55.5% (+1.5% per consecutive tick, capped at 90%).
 */
export function getStreakReversalProbability(streak: number): number {
  if (streak < 2) return 0.5;
  return Math.min(0.9, 0.525 + (streak - 2) * 0.015);
}

/**
 * Maps a single uniform draw u in [0, 1] onto a streak-balanced triangular step in [-0.5, +0.5].
 * Preserves 1 RNG draw per coin while tilting direction probability after >=2 consecutive ticks.
 */
export function sampleStreakBalancedTriangular(uRaw: number, dir: -1 | 0 | 1, streak: number): number {
  const u = Math.max(0, Math.min(1, uRaw));
  const pRev = getStreakReversalProbability(streak);
  const downSplit = dir === 1 ? pRev : dir === -1 ? 1 - pRev : 0.5;
  if (u < downSplit) {
    return (Math.sqrt(u / downSplit) - 1) * 0.5;
  }
  return (1 - Math.sqrt(1 - (u - downSplit) / (1 - downSplit))) * 0.5;
}

export interface CandlePoint {
  open: number;
  high: number;
  low: number;
  close: number;
  isLive: boolean;
}

/**
 * Group price history into fixed CANDLE_TICKS-jump buckets aligned to `priceTickSeq`
 * so closed candles stay frozen and only the rightmost candle updates live.
 */
export function buildCandleBuckets(
  series: number[],
  priceTickSeq: number,
  candleTicks = CANDLE_TICKS
): CandlePoint[] {
  if (series.length === 0) return [];
  const safeTicks = Math.max(1, Math.floor(candleTicks));
  const grouped = new Map<number, number[]>();
  const orderedBuckets: number[] = [];
  for (let i = 0; i < series.length; i++) {
    const tickIdx = priceTickSeq - (series.length - 1 - i);
    const bucketId = Math.floor(tickIdx / safeTicks);
    let arr = grouped.get(bucketId);
    if (!arr) {
      arr = [];
      grouped.set(bucketId, arr);
      orderedBuckets.push(bucketId);
    }
    arr.push(series[i]);
  }

  // Drop partial remnant bucket on the far left so the leftmost candle never shrinks/flickers
  if (orderedBuckets.length > 2) {
    const firstBucket = grouped.get(orderedBuckets[0]);
    if (firstBucket && firstBucket.length < safeTicks) {
      orderedBuckets.shift();
    }
  }

  const candles: CandlePoint[] = [];
  let prevClose: number | null = null;
  for (let idx = 0; idx < orderedBuckets.length; idx++) {
    const pts = grouped.get(orderedBuckets[idx]);
    if (!pts || pts.length === 0) continue;
    const open = prevClose ?? pts[0];
    const close = pts[pts.length - 1];
    let high = open;
    let low = open;
    for (let j = 0; j < pts.length; j++) {
      if (pts[j] > high) high = pts[j];
      if (pts[j] < low) low = pts[j];
    }
    prevClose = close;
    candles.push({
      open,
      high,
      low,
      close,
      isLive: idx === orderedBuckets.length - 1,
    });
  }
  return candles;
}

export interface PriceStepOptions {
  /** Apply a random walk step this tick (every 800ms). */
  walk: boolean;
  /** News headline effect per coin; applied once on rotation with mild follow-through otherwise. */
  newsEffects?: Partial<Record<CoinId, number>>;
  newsChanged: boolean;
  whale: { isActive: boolean; coinId: CoinId; direction: 'pump' | 'dump' };
}

/** One market tick (800ms). Consumes exactly one rng draw per coin when `walk` is set. */
export function stepPrices(coins: Coin[], opts: PriceStepOptions, rng: Rng): Coin[] {
  const scale = PRICE_STEP_SCALE;
  return coins.map((c) => {
    const { base, floor, ceiling, isHighBeta } = getCoinPriceBounds(c.id);
    const newsEffect = opts.newsEffects?.[c.id] || 0;
    const impulse = opts.newsChanged ? newsEffect * 0.025 : newsEffect * 0.007 * scale;
    const isWhaleCoin = opts.whale.isActive && opts.whale.coinId === c.id;
    const volMult = isWhaleCoin ? 1.06 : 1;
    const whaleDrift = isWhaleCoin ? (opts.whale.direction === 'pump' ? 0.0125 : -0.0125) * scale : 0;

    // Mean-reverting Ornstein-Uhlenbeck pull in log-price space prevents runaway swings
    const safeCur = Math.max(floor * 0.5, c.price);
    const logRatio = Math.log(safeCur / base);
    const reversionBase = (isHighBeta ? 0.018 : 0.025) * scale;
    const bandEdge = isHighBeta ? 0.24 : 0.16;
    const excessPull =
      Math.abs(logRatio) > bandEdge
        ? 0.06 * scale * Math.sign(logRatio) * (Math.abs(logRatio) - bandEdge)
        : 0;
    const reversion = -reversionBase * logRatio - excessPull;

    // Streak-balanced single-draw triangular noise: after >=2 consecutive ticks in one direction,
    // reversal probability increases smoothly with streak length while keeping 1 rng.next() per coin.
    let randomStep = 0;
    if (opts.walk) {
      const { dir, streak } = getConsecutiveDirectionStreak(c.history, c.price);
      const tri = sampleStreakBalancedTriangular(rng.next(), dir, streak);
      randomStep = tri * c.vol * volMult * scale;
    }

    const maxStep = opts.newsChanged ? 0.0045 : 0.02 * scale;
    const netReturn = Math.max(-maxStep, Math.min(maxStep, randomStep + impulse + whaleDrift + reversion));
    const rawPrice = safeCur * Math.exp(netReturn);
    const clamped = Math.max(floor, Math.min(ceiling, rawPrice));
    const decimals = getCoinPriceDecimals(clamped);
    const price = Number(clamped.toFixed(decimals));

    return { ...c, prevPrice: c.price, price, history: [...c.history, price].slice(-PRICE_HISTORY_LIMIT) };
  });
}

export interface NextStreetEvent {
  eventId: string;
  nextInSec: number;
}

/** Picks the street event to spawn and waits 1-2 game days (300-599s) before the next one. */
export function rollStreetEvent(rng: Rng): NextStreetEvent {
  const picked = STREET_EVENTS[pickIndex(rng, STREET_EVENTS.length)];
  return { eventId: picked.id, nextInSec: DAY_SECONDS + pickIndex(rng, DAY_SECONDS) };
}

/** Delay before a user's P2P order fills, 6-15s (1 draw). */
export function rollP2pFillDelayMs(rng: Rng): number {
  return 6000 + pickIndex(rng, 9000);
}
