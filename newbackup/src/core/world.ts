import { DAY_SECONDS, INITIAL_COINS, STREET_EVENTS } from '../data/gameData';
import type { Coin, CoinId } from '../types/game';
import { pickIndex, type Rng } from './rng';

const BASE_PRICE_BY_ID = Object.fromEntries(INITIAL_COINS.map((c) => [c.id, c.price])) as Record<CoinId, number>;
const HIGH_BETA_COINS = new Set<CoinId>(['PEPE', 'SHIB', 'WIF', 'DOGE', 'SUI', 'APT']);

export function getCoinPriceBounds(coinId: CoinId): { base: number; floor: number; ceiling: number; isHighBeta: boolean } {
  const base = BASE_PRICE_BY_ID[coinId] || 1;
  const isHighBeta = HIGH_BETA_COINS.has(coinId);
  const floor = Math.max(0.000005, Number((base * (isHighBeta ? 0.25 : 0.45)).toFixed(6)));
  const ceiling = Number((base * (isHighBeta ? 2.4 : 1.72)).toFixed(base < 1 ? 6 : 2));
  return { base, floor, ceiling, isHighBeta };
}

export interface PriceStepOptions {
  /** Apply a random walk step this second (every other second). */
  walk: boolean;
  /** News headline effect per coin; applied once on rotation with mild follow-through otherwise. */
  newsEffects?: Partial<Record<CoinId, number>>;
  newsChanged: boolean;
  whale: { isActive: boolean; coinId: CoinId; direction: 'pump' | 'dump' };
}

/** One market tick. Consumes exactly one rng draw per coin when `walk` is set. */
export function stepPrices(coins: Coin[], opts: PriceStepOptions, rng: Rng): Coin[] {
  return coins.map((c) => {
    const { base, floor, ceiling, isHighBeta } = getCoinPriceBounds(c.id);
    const newsEffect = opts.newsEffects?.[c.id] || 0;
    const impulse = opts.newsChanged ? newsEffect * 0.45 : newsEffect * 0.015;
    const isWhaleCoin = opts.whale.isActive && opts.whale.coinId === c.id;
    const volMult = isWhaleCoin ? 1.45 : 1;
    const whaleDrift = isWhaleCoin ? (opts.whale.direction === 'pump' ? 0.0055 : -0.0055) : 0;

    // Mean-reverting Ornstein-Uhlenbeck pull in log-price space prevents runaway inflation
    const safeCur = Math.max(floor * 0.5, c.price);
    const logRatio = Math.log(safeCur / base);
    const reversionBase = isHighBeta ? 0.009 : 0.015;
    const bandEdge = isHighBeta ? 0.35 : 0.24;
    const excessPull =
      Math.abs(logRatio) > bandEdge ? 0.036 * Math.sign(logRatio) * (Math.abs(logRatio) - bandEdge) : 0;
    const reversion = -reversionBase * logRatio - excessPull;

    const randomStep = opts.walk ? (rng.next() - 0.5) * c.vol * volMult : 0;
    const netReturn = Math.max(-0.07, Math.min(0.07, randomStep + impulse + whaleDrift + reversion));
    const rawPrice = safeCur * Math.exp(netReturn);
    const clamped = Math.max(floor, Math.min(ceiling, rawPrice));
    const decimals = clamped < 0.01 ? 6 : clamped < 1 ? 4 : 2;
    const price = Number(clamped.toFixed(decimals));

    return { ...c, prevPrice: c.price, price, history: [...c.history, price].slice(-48) };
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
