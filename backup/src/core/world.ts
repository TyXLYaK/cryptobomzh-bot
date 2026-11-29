import { STREET_EVENTS } from '../data/gameData';
import type { Coin, CoinId } from '../types/game';
import { pickIndex, type Rng } from './rng';

export interface PriceStepOptions {
  /** Apply a random walk step this second (every other second). */
  walk: boolean;
  /** News headline effect per coin; applied fully on rotation, as a small drift otherwise. */
  newsEffects?: Partial<Record<CoinId, number>>;
  newsChanged: boolean;
  whale: { isActive: boolean; coinId: CoinId; direction: 'pump' | 'dump' };
}

/** One market tick. Consumes exactly one rng draw per coin when `walk` is set. */
export function stepPrices(coins: Coin[], opts: PriceStepOptions, rng: Rng): Coin[] {
  return coins.map((c) => {
    const floor = c.id === 'PEPE' ? 0.0001 : 0.5;
    const newsEffect = opts.newsEffects?.[c.id] || 0;
    const impulse = opts.newsChanged ? newsEffect : newsEffect * 0.12;
    const isWhaleCoin = opts.whale.isActive && opts.whale.coinId === c.id;
    const volMult = isWhaleCoin ? 1.55 : 1;
    const whaleDrift = isWhaleCoin ? (opts.whale.direction === 'pump' ? 0.009 : -0.009) : 0;
    const randomStep = opts.walk ? (rng.next() - 0.5) * c.vol * volMult : 0;
    const price = Math.max(
      floor,
      Number((c.price * (1 + randomStep + impulse + whaleDrift)).toFixed(c.price < 1 ? 6 : 2))
    );
    return { ...c, prevPrice: c.price, price, history: [...c.history, price].slice(-48) };
  });
}

export interface NextStreetEvent {
  eventId: string;
  nextInSec: number;
}

/** Picks the street event to spawn and the delay before the following one (2 draws). */
export function rollStreetEvent(rng: Rng): NextStreetEvent {
  const picked = STREET_EVENTS[pickIndex(rng, STREET_EVENTS.length)];
  return { eventId: picked.id, nextInSec: 55 + pickIndex(rng, 35) };
}

/** Delay before a user's P2P order fills, 6-15s (1 draw). */
export function rollP2pFillDelayMs(rng: Rng): number {
  return 6000 + pickIndex(rng, 9000);
}
