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
export const PRICE_STEP_SCALE = 0.065;
/** 144 ticks at 800ms = 18 full eight-tick candles of live chart history. */
export const PRICE_HISTORY_LIMIT = 144;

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
    const impulse = opts.newsChanged ? newsEffect * 0.032 : newsEffect * 0.008 * scale;
    const isWhaleCoin = opts.whale.isActive && opts.whale.coinId === c.id;
    const volMult = isWhaleCoin ? 1.08 : 1;
    const whaleDrift = isWhaleCoin ? (opts.whale.direction === 'pump' ? 0.009 : -0.009) * scale : 0;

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

    // Map single uniform draw to symmetric triangular [-0.5, +0.5] so typical moves stay calm
    // and extreme single-tick spikes become rare while preserving 1 rng.next() call per coin.
    let randomStep = 0;
    if (opts.walk) {
      const u = Math.max(0, Math.min(1, rng.next()));
      const tri = u < 0.5 ? (Math.sqrt(2 * u) - 1) * 0.5 : (1 - Math.sqrt(2 * (1 - u))) * 0.5;
      randomStep = tri * c.vol * volMult * scale;
    }

    const maxStep = opts.newsChanged ? 0.006 : 0.022 * scale;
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
