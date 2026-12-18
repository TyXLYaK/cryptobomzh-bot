import { DAY_SECONDS, INITIAL_COINS, STREET_EVENTS } from '../data/gameData';
import type { Coin, CoinId } from '../types/game';
import { pickIndex, type Rng } from './rng';

const BASE_PRICE_BY_ID = Object.fromEntries(INITIAL_COINS.map((c) => [c.id, c.price])) as Record<CoinId, number>;
const HIGH_BETA_COINS = new Set<CoinId>(['PEPE', 'SHIB', 'WIF', 'DOGE', 'SUI', 'APT']);

const BTC_BETA_BY_ID: Record<CoinId, number> = {
  BTC: 0,
  ETH: 0.52,
  BNB: 0.46,
  SOL: 0.44,
  LTC: 0.45,
  AVAX: 0.42,
  LINK: 0.40,
  ADA: 0.40,
  DOT: 0.39,
  NEAR: 0.38,
  APT: 0.38,
  SUI: 0.37,
  ARB: 0.40,
  XRP: 0.36,
  TON: 0.35,
  TRX: 0.32,
  DOGE: 0.30,
  WIF: 0.27,
  PEPE: 0.25,
  SHIB: 0.25,
};

/** Display decimals (preserved for formatting & UI tests). */
export function getCoinPriceDecimals(price: number): number {
  return price < 0.001 ? 7 : price < 0.01 ? 6 : 4;
}

/**
 * Higher internal precision used during price stepping so low-priced coins
 * (TRX, DOGE, ADA, PEPE, SHIB) never freeze from rounding small ticks to zero.
 */
export function getCoinInternalDecimals(price: number): number {
  if (price < 0.001) return 8;
  if (price < 0.01) return 7;
  if (price < 1) return 6;
  if (price < 100) return 5;
  return 4;
}

export function getCoinBtcBeta(coinId: CoinId): number {
  return BTC_BETA_BY_ID[coinId] ?? 0.35;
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
/** Calibrated 0.8s step scale for 8-tick candles so price action stays lively yet controlled. */
export const PRICE_STEP_SCALE = 0.06;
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

/**
 * Heavy-tailed (Student-t-like mixture) single-draw step with exact streak-reversal probabilities.
 * - Core 78% of ticks produce natural organic chop.
 * - Outer 22% of ticks produce realistic liquidity spikes that carve genuine candle wicks.
 * - Neutral draw u=0.5 (with dir=0, streak=0) maps cleanly to 0.
 */
export function sampleHeavyTailedStep(uRaw: number, dir: -1 | 0 | 1, streak: number): number {
  const u = Math.max(0, Math.min(1, uRaw));
  const pRev = getStreakReversalProbability(streak);
  const downSplit = dir === 1 ? pRev : dir === -1 ? 1 - pRev : 0.5;

  let sign: -1 | 1;
  let p: number; // 0 = center (calm), 1 = extreme tail
  if (u < downSplit) {
    sign = -1;
    p = 1 - u / downSplit;
  } else {
    sign = 1;
    p = (u - downSplit) / Math.max(1e-9, 1 - downSplit);
  }

  let mag: number;
  if (p < 0.78) {
    mag = 0.56 * Math.pow(p / 0.78, 1.32);
  } else {
    mag = 0.56 + 1.04 * Math.pow((p - 0.78) / 0.22, 1.62);
  }
  return sign * mag;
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

export type CoinRegimeKind = 'chop' | 'bull' | 'bear' | 'trap_up' | 'trap_down';

export interface CoinMicroState {
  volCluster: number;
  regime: CoinRegimeKind;
  regimeAge: number;
  regimeDuration: number;
}

export type MarketMicroStateMap = Partial<Record<CoinId, CoinMicroState>>;

export interface PriceStepOptions {
  /** Apply a random walk step this tick (every 800ms). */
  walk: boolean;
  /** News headline effect per coin; priced-in quickly with decay & sell-the-news risk. */
  newsEffects?: Partial<Record<CoinId, number>>;
  newsChanged: boolean;
  /** Ticks elapsed since current news headline dropped (0 on drop tick). */
  newsAgeTicks?: number;
  /** True when the current headline turns into a sell-the-news / buy-the-dip trap. */
  newsSellTheNews?: boolean;
  whale: {
    isActive: boolean;
    coinId: CoinId;
    direction: 'pump' | 'dump';
    /** Ticks elapsed inside current irregular whale phase (0 = initial sweep). */
    phaseAge?: number;
    /** True when this whale phase is a stop-hunt liquidity grab before reversing. */
    stopHunt?: boolean;
  };
  /** Optional mutable GARCH volatility + hidden regime state (used by server feed & live loop). */
  microState?: MarketMicroStateMap;
}

function advanceCoinMicroState(
  prev: CoinMicroState | undefined,
  uRegime: number
): CoinMicroState {
  const base: CoinMicroState = prev ?? {
    volCluster: 1.0,
    regime: 'chop',
    regimeAge: 0,
    regimeDuration: 28,
  };
  const nextAge = base.regimeAge + 1;
  if (nextAge < base.regimeDuration) {
    return { ...base, regimeAge: nextAge };
  }
  // Pick next hidden regime weighted toward choppy/tricky real crypto conditions
  let regime: CoinRegimeKind;
  if (uRegime < 0.42) regime = 'chop';
  else if (uRegime < 0.60) regime = 'bull';
  else if (uRegime < 0.80) regime = 'bear';
  else if (uRegime < 0.90) regime = 'trap_up';
  else regime = 'trap_down';

  const durFrac = (uRegime * 97.31) % 1;
  const regimeDuration = 18 + Math.floor(durFrac * 36); // 18..53 ticks (~14s..42s)
  return {
    volCluster: base.volCluster,
    regime,
    regimeAge: 0,
    regimeDuration,
  };
}

function computeRegimeDrift(ms: CoinMicroState, vol: number, scale: number): number {
  const progress = ms.regimeDuration > 0 ? ms.regimeAge / ms.regimeDuration : 0;
  switch (ms.regime) {
    case 'bull':
      return 0.095 * vol * scale;
    case 'bear':
      return -0.105 * vol * scale;
    case 'trap_up':
      // Fake breakout for first 35% of phase, then sharp reversal into trapped longs
      return (progress < 0.35 ? 0.16 : -0.18) * vol * scale;
    case 'trap_down':
      // Fake breakdown for first 35% of phase, then short squeeze
      return (progress < 0.35 ? -0.16 : 0.17) * vol * scale;
    case 'chop':
    default:
      return 0;
  }
}

/** One market tick (800ms). Consumes exactly one rng draw per coin when `walk` is set. */
export function stepPrices(coins: Coin[], opts: PriceStepOptions, rng: Rng): Coin[] {
  const scale = PRICE_STEP_SCALE;
  const newsAge = opts.newsChanged ? 0 : (opts.newsAgeTicks ?? 4);
  const sellTheNews = Boolean(opts.newsSellTheNews);
  const phaseAge = opts.whale.phaseAge ?? 0;
  const stopHunt = Boolean(opts.whale.stopHunt);

  // Track BTC's normalized shock first so alts exhibit realistic crypto market beta correlation
  let btcShockNorm = 0;

  return coins.map((c) => {
    const { base, floor, ceiling } = getCoinPriceBounds(c.id);
    const isWhaleCoin = opts.whale.isActive && opts.whale.coinId === c.id;
    const rawNewsEffect = opts.newsEffects?.[c.id] || 0;
    const newsDampen = isWhaleCoin ? 0.25 : 1;

    // Fair tradable news wave (~30s reaction window after 5s early signal):
    // - Ticks 0..6 (~0–5.6s): early rumor spark so players can read & click Analyze before the main wave finishes
    // - Ticks 7..38 (~5.6–30.4s): sustained directional wave with elevated volatility
    // - 25% sell-the-news traps push first (ticks 7..18) then reverse smoothly (ticks 19..38)
    let newsImpulse = 0;
    let newsVolBoost = 1;
    if (rawNewsEffect !== 0) {
      if (opts.newsChanged || newsAge === 0) {
        newsImpulse = rawNewsEffect * 0.005 * newsDampen;
        newsVolBoost = 1.25;
      } else if (newsAge <= 6) {
        newsVolBoost = 1.28;
        newsImpulse = rawNewsEffect * 0.004 * scale * newsDampen;
      } else if (newsAge <= 38) {
        const waveAge = newsAge - 7;
        newsVolBoost = 1 + 0.48 * Math.exp(-waveAge * 0.065);
        if (sellTheNews) {
          if (newsAge <= 18) {
            newsImpulse = rawNewsEffect * 0.0072 * Math.exp(-waveAge * 0.08) * scale * newsDampen;
          } else {
            const revAge = newsAge - 19;
            newsImpulse = -rawNewsEffect * 0.0092 * Math.exp(-revAge * 0.075) * scale * newsDampen;
          }
        } else {
          newsImpulse = rawNewsEffect * 0.0085 * Math.exp(-waveAge * 0.055) * scale * newsDampen;
        }
      }
    }

    // Whale Wave physics:
    // - High volatility surge (1.8x) creates dramatic genuine wicks
    // - Scaled to c.vol so BTC is never a 3x-noise straight elevator & meme coins feel equally intense
    // - Decaying liquidity sweeps + 30% stop-hunt fakeouts punish greedy 25x-50x leverage
    let whaleDrift = 0;
    let whaleVolBoost = 1;
    if (isWhaleCoin) {
      whaleVolBoost = 1.8;
      const mainSign = opts.whale.direction === 'pump' ? 1 : -1;
      if (stopHunt) {
        if (phaseAge <= 1) {
          // Violent liquidity grab opposite to main whale direction
          whaleDrift = -mainSign * c.vol * (phaseAge === 0 ? 1.45 : 0.75) * scale;
        } else {
          // Snap-back in main whale direction, decaying below noise amplitude
          whaleDrift = mainSign * c.vol * 0.82 * Math.exp(-(phaseAge - 2) * 0.42) * scale;
        }
      } else if (phaseAge === 0) {
        // Initial orderbook sweep (on BTC: 0.009 * 1.45 * 0.06 = 0.000783 -> smooth & exciting)
        whaleDrift = mainSign * c.vol * 1.45 * scale;
      } else {
        // Decaying follow-through — weaker than 1.8x whale noise so pullbacks & wicks occur naturally
        whaleDrift = mainSign * c.vol * 0.52 * Math.exp(-phaseAge * 0.48) * scale;
      }
    }

    // Gentle soft centering near absolute boundaries prevents permanent trapping without rubber-band snapping
    const safeCur = Math.max(floor * 0.5, c.price);
    const logRatio = Math.log(safeCur / base);
    const reversion = -0.0016 * scale * logRatio;

    // Optional GARCH-lite volatility cluster & hidden market regime
    let volCluster = 1;
    let regimeDrift = 0;
    let micro: CoinMicroState | undefined;
    const rawDraw = opts.walk ? rng.next() : 0.5;
    if (opts.microState) {
      // Derive an uncorrelated fractional draw for regime switching without consuming extra RNG calls
      const regimeU = ((rawDraw * 7919.13 + c.history.length * 0.371) % 1 + 1) % 1;
      micro = advanceCoinMicroState(opts.microState[c.id], regimeU);
      volCluster = micro.volCluster * (micro.regime === 'chop' ? 0.94 : 1.04);
      regimeDrift = computeRegimeDrift(micro, c.vol, scale);
    }

    // Heavy-tailed single-draw noise with soft streak reversal
    let randomStep = 0;
    if (opts.walk) {
      const { dir, streak } = getConsecutiveDirectionStreak(c.history, c.price);
      const stepFactor = sampleHeavyTailedStep(rawDraw, dir, streak);
      const totalVolMult = Math.min(2.8, volCluster * whaleVolBoost * newsVolBoost);
      const idioStep = stepFactor * c.vol * totalVolMult * scale;

      // Cross-coin crypto correlation with BTC (when microState is active, i.e., live market)
      if (c.id === 'BTC') {
        randomStep = idioStep;
        btcShockNorm = c.vol > 0 ? idioStep / (c.vol * scale) : 0;
      } else if (opts.microState && btcShockNorm !== 0) {
        const beta = getCoinBtcBeta(c.id);
        const correlatedPart = btcShockNorm * beta * c.vol * scale;
        const idioWeight = Math.sqrt(Math.max(0.25, 1 - beta * beta));
        randomStep = correlatedPart + idioStep * idioWeight;
      } else {
        randomStep = idioStep;
      }
    }

    const maxStep = opts.newsChanged ? 0.0055 : isWhaleCoin ? 0.032 * scale : 0.026 * scale;
    const netReturn = Math.max(
      -maxStep,
      Math.min(maxStep, randomStep + newsImpulse + whaleDrift + regimeDrift + reversion)
    );

    // Update GARCH-lite volatility cluster from realized shock
    if (opts.microState && micro) {
      const normShock = Math.abs(netReturn) / Math.max(1e-7, c.vol * scale);
      const nextCluster = 0.87 * micro.volCluster + 0.13 * (0.72 + 1.55 * normShock);
      opts.microState[c.id] = {
        ...micro,
        volCluster: Math.max(0.65, Math.min(2.25, nextCluster)),
      };
    }

    const rawPrice = safeCur * Math.exp(netReturn);
    const clamped = Math.max(floor, Math.min(ceiling, rawPrice));
    const decimals = getCoinInternalDecimals(clamped);
    const price = Number(clamped.toFixed(decimals));

    const nextHistory =
      c.history.length < PRICE_HISTORY_LIMIT
        ? [...c.history, price]
        : [...c.history.slice(c.history.length - (PRICE_HISTORY_LIMIT - 1)), price];
    return { ...c, prevPrice: c.price, price, history: nextHistory };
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
