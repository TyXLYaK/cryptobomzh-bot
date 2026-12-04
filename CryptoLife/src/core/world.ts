import { DAY_SECONDS, INITIAL_COINS, STREET_EVENTS } from '../data/gameData';
import type { Coin, CoinId } from '../types/game';
import { pickIndex, type Rng } from './rng';

const BASE_PRICE_BY_ID = Object.fromEntries(INITIAL_COINS.map((c) => [c.id, c.price])) as Record<CoinId, number>;
const HIGH_BETA_COINS = new Set<CoinId>(['PEPE', 'SHIB', 'WIF', 'DOGE', 'SUI', 'APT']);

export function getCoinPriceBounds(coinId: CoinId): { base: number; floor: number; ceiling: number; isHighBeta: boolean } {
  const base = BASE_PRICE_BY_ID[coinId] || 1;
  const isHighBeta = HIGH_BETA_COINS.has(coinId);
  const floor = Math.max(0.000005, Number((base * (isHighBeta ? 0.32 : 0.5)).toFixed(6)));
  const ceiling = Number((base * (isHighBeta ? 2.1 : 1.6)).toFixed(base < 1 ? 6 : 2));
  return { base, floor, ceiling, isHighBeta };
}

export const PRICE_TICK_MS = 800;
/** Balanced 0.8s step scale (~0.24/s volatility) so charts feel lively and organic without erratic spikes. */
export const PRICE_STEP_SCALE = 0.215;
/** 90 ticks at 800ms = 72 seconds of live chart history (18 four-second candles). */
export const PRICE_HISTORY_LIMIT = 90;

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
    const impulse = opts.newsChanged ? newsEffect * 0.14 : newsEffect * 0.022 * scale;
    const isWhaleCoin = opts.whale.isActive && opts.whale.coinId === c.id;
    const volMult = isWhaleCoin ? 1.12 : 1;
    const whaleDrift = isWhaleCoin ? (opts.whale.direction === 'pump' ? 0.0012 : -0.0012) * scale : 0;

    // Mean-reverting Ornstein-Uhlenbeck pull in log-price space prevents runaway inflation
    const safeCur = Math.max(floor * 0.5, c.price);
    const logRatio = Math.log(safeCur / base);
    const reversionBase = (isHighBeta ? 0.01 : 0.016) * scale;
    const bandEdge = isHighBeta ? 0.32 : 0.22;
    const excessPull =
      Math.abs(logRatio) > bandEdge
        ? 0.04 * scale * Math.sign(logRatio) * (Math.abs(logRatio) - bandEdge)
        : 0;
    const reversion = -reversionBase * logRatio - excessPull;

    const randomStep = opts.walk ? (rng.next() - 0.5) * c.vol * volMult * scale : 0;
    const maxStep = opts.newsChanged ? 0.02 : 0.045 * scale;
    const netReturn = Math.max(-maxStep, Math.min(maxStep, randomStep + impulse + whaleDrift + reversion));
    const rawPrice = safeCur * Math.exp(netReturn);
    const clamped = Math.max(floor, Math.min(ceiling, rawPrice));
    const decimals = clamped < 0.001 ? 7 : clamped < 0.01 ? 6 : clamped < 1 ? 4 : 2;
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
