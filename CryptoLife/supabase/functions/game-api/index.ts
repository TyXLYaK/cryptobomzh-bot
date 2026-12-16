import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
// Inlined authoritative market engine (bit-for-bit mirror of src/core/marketFeed.ts + src/core/world.ts).
// Keeps supabase/functions/game-api/index.ts single-file self-contained for direct Supabase Dashboard deploys.
type MarketCoinId =
  | 'BTC'
  | 'ETH'
  | 'SOL'
  | 'TON'
  | 'PEPE'
  | 'BNB'
  | 'XRP'
  | 'DOGE'
  | 'ADA'
  | 'AVAX'
  | 'LINK'
  | 'DOT'
  | 'TRX'
  | 'LTC'
  | 'NEAR'
  | 'APT'
  | 'SUI'
  | 'ARB'
  | 'SHIB'
  | 'WIF';

const PRICE_TICK_MS = 800;
const PRICE_STEP_SCALE = 0.06;
const PRICE_HISTORY_LIMIT = 144;
const MARKET_WINDOW_TICKS = 1125;
const NEWS_INTERVAL_SEC = 35;
const WHALE_DURATION_SEC = 600;

interface MarketCoinSpec {
  id: MarketCoinId;
  price: number;
  vol: number;
}

const INITIAL_COIN_SPECS: MarketCoinSpec[] = [
  { id: 'BTC', price: 62000, vol: 0.009 },
  { id: 'ETH', price: 3100, vol: 0.02 },
  { id: 'SOL', price: 145, vol: 0.028 },
  { id: 'TON', price: 6.4, vol: 0.024 },
  { id: 'PEPE', price: 0.0012, vol: 0.045 },
  { id: 'BNB', price: 580, vol: 0.019 },
  { id: 'XRP', price: 0.62, vol: 0.025 },
  { id: 'DOGE', price: 0.16, vol: 0.036 },
  { id: 'ADA', price: 0.48, vol: 0.026 },
  { id: 'AVAX', price: 36, vol: 0.029 },
  { id: 'LINK', price: 15.5, vol: 0.026 },
  { id: 'DOT', price: 7.2, vol: 0.025 },
  { id: 'TRX', price: 0.14, vol: 0.021 },
  { id: 'LTC', price: 82, vol: 0.021 },
  { id: 'NEAR', price: 5.8, vol: 0.03 },
  { id: 'APT', price: 9.4, vol: 0.031 },
  { id: 'SUI', price: 1.85, vol: 0.034 },
  { id: 'ARB', price: 1.12, vol: 0.03 },
  { id: 'SHIB', price: 0.00024, vol: 0.044 },
  { id: 'WIF', price: 2.4, vol: 0.048 },
];

const WHALE_FAIR_PRICES: Record<MarketCoinId, number> = {
  BTC: 60000,
  ETH: 3100,
  SOL: 145,
  TON: 6.4,
  PEPE: 0.0012,
  BNB: 580,
  XRP: 0.62,
  DOGE: 0.16,
  ADA: 0.48,
  AVAX: 36,
  LINK: 15.5,
  DOT: 7.2,
  TRX: 0.14,
  LTC: 82,
  NEAR: 5.8,
  APT: 9.4,
  SUI: 1.85,
  ARB: 1.12,
  SHIB: 0.00024,
  WIF: 2.4,
};

const NEWS_EFFECTS_LIST: Array<Partial<Record<MarketCoinId, number>>> = [
  { BTC: 0.022, ETH: 0.014 },
  { PEPE: 0.045, SOL: 0.024 },
  { BTC: -0.015, ETH: -0.022, SOL: -0.028, TON: -0.018 },
  { TON: 0.032, SOL: 0.01 },
  { ETH: -0.025, BTC: -0.008 },
  { BTC: 0.026, ETH: 0.018 },
  { SOL: 0.034, PEPE: 0.018 },
  { ETH: -0.024, SOL: -0.022, PEPE: -0.03 },
  { BTC: 0.018, ETH: 0.016, SOL: 0.02, TON: 0.014 },
  { PEPE: -0.048, SOL: -0.01 },
  { TON: 0.036, BTC: 0.006 },
  { ETH: 0.03, SOL: -0.008 },
  { BTC: -0.02, ETH: -0.02, PEPE: -0.032 },
  { PEPE: 0.038, WIF: 0.036, TON: 0.025 },
  { DOGE: 0.042, SHIB: 0.046, WIF: 0.044, PEPE: 0.02 },
  { XRP: 0.036, LINK: 0.03, AVAX: 0.022 },
  { SUI: 0.038, APT: 0.034, NEAR: 0.03 },
  { BNB: 0.026, ARB: 0.032, TRX: 0.02 },
  { LTC: 0.024, ADA: 0.026, DOT: 0.024 },
  { BTC: -0.028, ETH: -0.018, LTC: -0.02 },
  { SUI: -0.036, APT: -0.034, ARB: -0.03, NEAR: -0.024 },
  { BTC: -0.024, BNB: -0.022, AVAX: -0.028, LINK: -0.024 },
  { DOGE: -0.038, SHIB: -0.042, WIF: -0.04, PEPE: -0.022 },
];

const HIGH_BETA_COINS = new Set<MarketCoinId>(['PEPE', 'SHIB', 'WIF', 'DOGE', 'SUI', 'APT']);

const BTC_BETA_BY_ID: Record<MarketCoinId, number> = {
  BTC: 0,
  ETH: 0.52,
  BNB: 0.46,
  SOL: 0.44,
  LTC: 0.45,
  AVAX: 0.42,
  LINK: 0.4,
  ADA: 0.4,
  DOT: 0.39,
  NEAR: 0.38,
  APT: 0.38,
  SUI: 0.37,
  ARB: 0.4,
  XRP: 0.36,
  TON: 0.35,
  TRX: 0.32,
  DOGE: 0.3,
  WIF: 0.27,
  PEPE: 0.25,
  SHIB: 0.25,
};

const COIN_IDS: MarketCoinId[] = INITIAL_COIN_SPECS.map((c) => c.id);
const COIN_INDEX_BY_ID = Object.fromEntries(COIN_IDS.map((id, i) => [id, i])) as Record<MarketCoinId, number>;
const BASE_PRICE_BY_ID = Object.fromEntries(INITIAL_COIN_SPECS.map((c) => [c.id, c.price])) as Record<MarketCoinId, number>;

function getCoinInternalDecimals(price: number): number {
  if (price < 0.001) return 8;
  if (price < 0.01) return 7;
  if (price < 1) return 6;
  if (price < 100) return 5;
  return 4;
}

function getCoinPriceBounds(coinId: MarketCoinId): { base: number; floor: number; ceiling: number; isHighBeta: boolean } {
  const base = BASE_PRICE_BY_ID[coinId] || 1;
  const isHighBeta = HIGH_BETA_COINS.has(coinId);
  const floor = Math.max(0.000005, Number((base * (isHighBeta ? 0.32 : 0.5)).toFixed(6)));
  const ceiling = Number((base * (isHighBeta ? 2.1 : 1.6)).toFixed(base < 0.01 ? 6 : 4));
  return { base, floor, ceiling, isHighBeta };
}

function getConsecutiveDirectionStreak(history: readonly number[], currentPrice: number): { dir: -1 | 0 | 1; streak: number } {
  if (history.length === 0) return { dir: 0, streak: 0 };
  const appendCur = Number.isFinite(currentPrice) && history[history.length - 1] !== currentPrice;
  const len = appendCur ? history.length + 1 : history.length;
  if (len < 2) return { dir: 0, streak: 0 };
  const getAt = (idx: number) => (idx < history.length ? history[idx] : currentPrice);
  const lastDiff = getAt(len - 1) - getAt(len - 2);
  if (lastDiff === 0) return { dir: 0, streak: 0 };
  const dir: -1 | 1 = lastDiff > 0 ? 1 : -1;
  let streak = 1;
  for (let i = len - 2; i >= 1; i--) {
    const diff = getAt(i) - getAt(i - 1);
    if (dir > 0 ? diff > 0 : diff < 0) streak++;
    else break;
  }
  return { dir, streak };
}

function getStreakReversalProbability(streak: number): number {
  if (streak < 2) return 0.5;
  return Math.min(0.9, 0.525 + (streak - 2) * 0.015);
}

function sampleHeavyTailedStep(uRaw: number, dir: -1 | 0 | 1, streak: number): number {
  const u = Math.max(0, Math.min(1, uRaw));
  const pRev = getStreakReversalProbability(streak);
  const downSplit = dir === 1 ? pRev : dir === -1 ? 1 - pRev : 0.5;
  let sign: -1 | 1;
  let p: number;
  if (u < downSplit) {
    sign = -1;
    p = 1 - u / downSplit;
  } else {
    sign = 1;
    p = (u - downSplit) / Math.max(1e-9, 1 - downSplit);
  }
  const mag =
    p < 0.78
      ? 0.56 * Math.pow(p / 0.78, 1.32)
      : 0.56 + 1.04 * Math.pow((p - 0.78) / 0.22, 1.62);
  return sign * mag;
}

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

function getWhaleUpProbInternal(coinId: MarketCoinId, currentPrice: number): number {
  const fairPrice = WHALE_FAIR_PRICES[coinId] || BASE_PRICE_BY_ID[coinId] || 1;
  const safePrice = Number.isFinite(currentPrice) && currentPrice > 0 ? currentPrice : fairPrice;
  const logDeviation = Math.log(fairPrice / safePrice);
  const prob = 0.5 + 0.35 * Math.tanh(3.4 * logDeviation);
  return Math.max(0.15, Math.min(0.85, prob));
}

function getWhaleCoinForHour(hourIndex: number): MarketCoinId {
  const x = Math.sin((hourIndex * 313 + 17) * 9301 + 49297) * 233280;
  const r = x - Math.floor(x);
  return COIN_IDS[Math.floor(r * COIN_IDS.length)] || 'BTC';
}

interface MarketNewsSnapshot {
  slot: number;
  index: number;
  secLeft: number;
}

interface MarketCoinSnapshot {
  id: MarketCoinId;
  price: number;
  prevPrice: number;
  history: number[];
}

interface CoinPriceCorridor {
  current: number;
  prev: number;
  min: number;
  max: number;
}

interface AuthoritativeMarketCheck {
  tickSeq: number;
  coins: MarketCoinSnapshot[];
  corridors: Record<MarketCoinId, CoinPriceCorridor>;
}

function getGlobalMarketNews(nowMs: number, secret: string): MarketNewsSnapshot {
  const slot = Math.floor(nowMs / (NEWS_INTERVAL_SEC * 1000));
  const len = NEWS_EFFECTS_LIST.length;
  const rawIdx = keyedHash32(secret, `news:idx:${slot}`) % len;
  const prevIdx = keyedHash32(secret, `news:idx:${slot - 1}`) % len;
  const index = rawIdx === prevIdx ? (rawIdx + 1) % len : rawIdx;
  const secIntoSlot = Math.floor(
    (((nowMs % (NEWS_INTERVAL_SEC * 1000)) + NEWS_INTERVAL_SEC * 1000) % (NEWS_INTERVAL_SEC * 1000)) / 1000
  );
  const secLeft = Math.max(1, NEWS_INTERVAL_SEC - secIntoSlot);
  return { slot, index, secLeft };
}

function computeWindowAnchorLog(coinId: MarketCoinId, windowId: number, secret: string): number {
  const { base, floor, ceiling, isHighBeta } = getCoinPriceBounds(coinId);
  const fair = WHALE_FAIR_PRICES[coinId] || base;
  const maxSwing = isHighBeta ? 0.34 : 0.22;

  const btcPhase1 = keyedUnit(secret, 'macro:btc:p1') * Math.PI * 2;
  const btcPhase2 = keyedUnit(secret, 'macro:btc:p2') * Math.PI * 2;
  const btcPhase3 = keyedUnit(secret, 'macro:btc:p3') * Math.PI * 2;
  const btcMacro =
    0.45 * Math.sin(windowId * 0.085 + btcPhase1) +
    0.35 * Math.sin(windowId * 0.23 + btcPhase2) +
    0.2 * Math.cos(windowId * 0.51 + btcPhase3);

  const cPhase1 = keyedUnit(secret, `macro:${coinId}:p1`) * Math.PI * 2;
  const cPhase2 = keyedUnit(secret, `macro:${coinId}:p2`) * Math.PI * 2;
  const coinCycle =
    0.55 * Math.sin(windowId * 0.14 + cPhase1) +
    0.45 * Math.cos(windowId * 0.37 + cPhase2);

  const kPrev = (keyedUnit(secret, `knot:${coinId}:${windowId - 1}`) - 0.5) * 2;
  const kCur = (keyedUnit(secret, `knot:${coinId}:${windowId}`) - 0.5) * 2;
  const kNext = (keyedUnit(secret, `knot:${coinId}:${windowId + 1}`) - 0.5) * 2;
  const smoothKnot = 0.25 * kPrev + 0.5 * kCur + 0.25 * kNext;

  const btcWeight = coinId === 'BTC' ? 0.65 : isHighBeta ? 0.25 : 0.38;
  const combined = btcWeight * btcMacro + (0.62 - btcWeight * 0.5) * coinCycle + 0.32 * smoothKnot;
  const targetPrice = fair * Math.exp(Math.max(-maxSwing, Math.min(maxSwing, combined * maxSwing)));
  const clamped = Math.max(floor * 1.08, Math.min(ceiling * 0.92, targetPrice));
  return Math.log(clamped);
}

type CoinRegimeKind = 'chop' | 'bull' | 'bear' | 'trap_up' | 'trap_down';
interface CoinMicroState {
  volCluster: number;
  regime: CoinRegimeKind;
  regimeAge: number;
  regimeDuration: number;
}

interface ComputedMarketWindow {
  windowId: number;
  prices: Float64Array[];
}

function advanceCoinMicroState(prev: CoinMicroState, uRegime: number): CoinMicroState {
  const nextAge = prev.regimeAge + 1;
  if (nextAge < prev.regimeDuration) return { ...prev, regimeAge: nextAge };
  let regime: CoinRegimeKind;
  if (uRegime < 0.42) regime = 'chop';
  else if (uRegime < 0.6) regime = 'bull';
  else if (uRegime < 0.8) regime = 'bear';
  else if (uRegime < 0.9) regime = 'trap_up';
  else regime = 'trap_down';
  const durFrac = (uRegime * 97.31) % 1;
  return { volCluster: prev.volCluster, regime, regimeAge: 0, regimeDuration: 18 + Math.floor(durFrac * 36) };
}

function computeRegimeDrift(ms: CoinMicroState, vol: number, scale: number): number {
  const progress = ms.regimeDuration > 0 ? ms.regimeAge / ms.regimeDuration : 0;
  switch (ms.regime) {
    case 'bull':
      return 0.095 * vol * scale;
    case 'bear':
      return -0.105 * vol * scale;
    case 'trap_up':
      return (progress < 0.35 ? 0.16 : -0.18) * vol * scale;
    case 'trap_down':
      return (progress < 0.35 ? -0.16 : 0.17) * vol * scale;
    default:
      return 0;
  }
}

function buildMarketWindow(windowId: number, secret: string): ComputedMarketWindow {
  const startTickSeq = windowId * MARKET_WINDOW_TICKS;
  const N = MARKET_WINDOW_TICKS;
  const anchorStartLog = COIN_IDS.map((id) => computeWindowAnchorLog(id, windowId, secret));
  const anchorEndLog = COIN_IDS.map((id) => computeWindowAnchorLog(id, windowId + 1, secret));

  const working = INITIAL_COIN_SPECS.map((spec, idx) => {
    const startP = Math.exp(anchorStartLog[idx]);
    const rounded = Number(startP.toFixed(getCoinInternalDecimals(startP)));
    return { ...spec, price: rounded, history: [rounded] as number[] };
  });

  let rngState = keyedHash32(secret, `winrng:${windowId}`) || 0x13579bdf;
  const nextRng = () => {
    rngState = (rngState + 0x6d2b79f5) | 0;
    let t = Math.imul(rngState ^ (rngState >>> 15), 1 | rngState);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const microState: Record<MarketCoinId, CoinMicroState> = {} as Record<MarketCoinId, CoinMicroState>;
  for (const cid of COIN_IDS) {
    const u0 = keyedUnit(secret, `micro0:${cid}:${windowId}`);
    microState[cid] = {
      volCluster: 0.85 + u0 * 0.35,
      regime: u0 < 0.42 ? 'chop' : u0 < 0.6 ? 'bull' : u0 < 0.8 ? 'bear' : u0 < 0.9 ? 'trap_up' : 'trap_down',
      regimeAge: Math.floor(((u0 * 31.7) % 1) * 14),
      regimeDuration: 22 + Math.floor(((u0 * 73.1) % 1) * 28),
    };
  }

  const rawLogs: Float64Array[] = COIN_IDS.map((_, idx) => {
    const arr = new Float64Array(N + 1);
    arr[0] = anchorStartLog[idx];
    return arr;
  });

  let whalePhaseDir: 'pump' | 'dump' = 'pump';
  let whalePhaseAge = 0;
  let whalePhaseDur = 6;
  let whaleStopHunt = false;
  let whaleActiveHour = -1;
  let prevNewsSlot = Math.floor((startTickSeq * PRICE_TICK_MS) / (NEWS_INTERVAL_SEC * 1000));
  let newsAgeTicks = 6;
  const scale = PRICE_STEP_SCALE;

  for (let step = 1; step <= N; step++) {
    const tickSeq = startTickSeq + step;
    const tickMs = tickSeq * PRICE_TICK_MS;
    const newsSnap = getGlobalMarketNews(tickMs, secret);
    const newsChanged = newsSnap.slot !== prevNewsSlot;
    if (newsChanged) {
      prevNewsSlot = newsSnap.slot;
      newsAgeTicks = 0;
    } else {
      newsAgeTicks = Math.min(60, newsAgeTicks + 1);
    }
    const newsEffects = NEWS_EFFECTS_LIST[newsSnap.index % NEWS_EFFECTS_LIST.length] || {};
    const sellTheNews = keyedUnit(secret, `news:trap:${newsSnap.slot}`) < 0.25;

    const hourIndex = Math.floor(tickMs / 3_600_000);
    const secIntoHour = Math.floor((((tickMs % 3_600_000) + 3_600_000) % 3_600_000) / 1000);
    const whaleIsActive = secIntoHour >= 3600 - WHALE_DURATION_SEC;
    const whaleCoinId = getWhaleCoinForHour(hourIndex);

    if (whaleIsActive) {
      if (whaleActiveHour !== hourIndex || whalePhaseAge >= whalePhaseDur) {
        whaleActiveHour = hourIndex;
        whalePhaseAge = 0;
        const target = working[COIN_INDEX_BY_ID[whaleCoinId]];
        const upProb = getWhaleUpProbInternal(whaleCoinId, target ? target.price : 1);
        whalePhaseDir = keyedUnit(secret, `whale:dir:${tickSeq}`) < upProb ? 'pump' : 'dump';
        whalePhaseDur = 4 + Math.floor(keyedUnit(secret, `whale:dur:${tickSeq}`) * 8);
        whaleStopHunt = keyedUnit(secret, `whale:hunt:${tickSeq}`) < 0.3;
      } else {
        whalePhaseAge += 1;
      }
    } else {
      whaleActiveHour = -1;
      whalePhaseAge = 0;
      whaleStopHunt = false;
    }

    let btcShockNorm = 0;
    for (let c = 0; c < working.length; c++) {
      const coin = working[c];
      const { base, floor, ceiling } = getCoinPriceBounds(coin.id);
      const isWhaleCoin = whaleIsActive && whaleCoinId === coin.id;
      const rawNewsEffect = newsEffects[coin.id] || 0;
      const newsDampen = isWhaleCoin ? 0.25 : 1;

      let newsImpulse = 0;
      let newsVolBoost = 1;
      if (rawNewsEffect !== 0) {
        if (newsChanged || newsAgeTicks === 0) {
          newsImpulse = rawNewsEffect * 0.005 * newsDampen;
          newsVolBoost = 1.25;
        } else if (newsAgeTicks <= 6) {
          newsVolBoost = 1.28;
          newsImpulse = rawNewsEffect * 0.004 * scale * newsDampen;
        } else if (newsAgeTicks <= 38) {
          const waveAge = newsAgeTicks - 7;
          newsVolBoost = 1 + 0.48 * Math.exp(-waveAge * 0.065);
          if (sellTheNews) {
            if (newsAgeTicks <= 18) {
              newsImpulse = rawNewsEffect * 0.0072 * Math.exp(-waveAge * 0.08) * scale * newsDampen;
            } else {
              const revAge = newsAgeTicks - 19;
              newsImpulse = -rawNewsEffect * 0.0092 * Math.exp(-revAge * 0.075) * scale * newsDampen;
            }
          } else {
            newsImpulse = rawNewsEffect * 0.0085 * Math.exp(-waveAge * 0.055) * scale * newsDampen;
          }
        }
      }

      let whaleDrift = 0;
      let whaleVolBoost = 1;
      if (isWhaleCoin) {
        whaleVolBoost = 1.8;
        const mainSign = whalePhaseDir === 'pump' ? 1 : -1;
        if (whaleStopHunt) {
          if (whalePhaseAge <= 1) {
            whaleDrift = -mainSign * coin.vol * (whalePhaseAge === 0 ? 1.45 : 0.75) * scale;
          } else {
            whaleDrift = mainSign * coin.vol * 0.82 * Math.exp(-(whalePhaseAge - 2) * 0.42) * scale;
          }
        } else if (whalePhaseAge === 0) {
          whaleDrift = mainSign * coin.vol * 1.45 * scale;
        } else {
          whaleDrift = mainSign * coin.vol * 0.52 * Math.exp(-whalePhaseAge * 0.48) * scale;
        }
      }

      const safeCur = Math.max(floor * 0.5, coin.price);
      const reversion = -0.0016 * scale * Math.log(safeCur / base);
      const rawDraw = nextRng();
      const regimeU = ((rawDraw * 7919.13 + coin.history.length * 0.371) % 1 + 1) % 1;
      const micro = advanceCoinMicroState(microState[coin.id], regimeU);
      const volCluster = micro.volCluster * (micro.regime === 'chop' ? 0.94 : 1.04);
      const regimeDrift = computeRegimeDrift(micro, coin.vol, scale);

      const { dir, streak } = getConsecutiveDirectionStreak(coin.history, coin.price);
      const stepFactor = sampleHeavyTailedStep(rawDraw, dir, streak);
      const totalVolMult = Math.min(2.8, volCluster * whaleVolBoost * newsVolBoost);
      const idioStep = stepFactor * coin.vol * totalVolMult * scale;

      let randomStep = idioStep;
      if (coin.id === 'BTC') {
        btcShockNorm = coin.vol > 0 ? idioStep / (coin.vol * scale) : 0;
      } else if (btcShockNorm !== 0) {
        const beta = BTC_BETA_BY_ID[coin.id] ?? 0.35;
        const idioWeight = Math.sqrt(Math.max(0.25, 1 - beta * beta));
        randomStep = btcShockNorm * beta * coin.vol * scale + idioStep * idioWeight;
      }

      const maxStep = newsChanged ? 0.0055 : isWhaleCoin ? 0.032 * scale : 0.026 * scale;
      const netReturn = Math.max(
        -maxStep,
        Math.min(maxStep, randomStep + newsImpulse + whaleDrift + regimeDrift + reversion)
      );

      const normShock = Math.abs(netReturn) / Math.max(1e-7, coin.vol * scale);
      const nextCluster = 0.87 * micro.volCluster + 0.13 * (0.72 + 1.55 * normShock);
      microState[coin.id] = { ...micro, volCluster: Math.max(0.65, Math.min(2.25, nextCluster)) };

      const clamped = Math.max(floor, Math.min(ceiling, safeCur * Math.exp(netReturn)));
      const price = Number(clamped.toFixed(getCoinInternalDecimals(clamped)));
      coin.price = price;
      coin.history.push(price);
      if (coin.history.length > PRICE_HISTORY_LIMIT) coin.history.shift();
      rawLogs[c][step] = Math.log(Math.max(1e-8, price));
    }
  }

  const prices: Float64Array[] = COIN_IDS.map((cid, c) => {
    const { floor, ceiling } = getCoinPriceBounds(cid);
    const out = new Float64Array(N + 1);
    const totalBridgeDelta = anchorEndLog[c] - rawLogs[c][N];
    for (let t = 0; t <= N; t++) {
      const clamped = Math.max(floor, Math.min(ceiling, Math.exp(rawLogs[c][t] + (t / N) * totalBridgeDelta)));
      out[t] = Number(clamped.toFixed(getCoinInternalDecimals(clamped)));
    }
    return out;
  });

  return { windowId, prices };
}

class DenoMarketEngine {
  private readonly cache = new Map<string, ComputedMarketWindow>();
  private readonly maxCachedWindows = 18;

  private getWindow(windowId: number, secret: string): ComputedMarketWindow {
    const key = `${windowId}:${keyedHash32(secret, 'id')}`;
    const hit = this.cache.get(key);
    if (hit) return hit;
    const built = buildMarketWindow(windowId, secret);
    this.cache.set(key, built);
    if (this.cache.size > this.maxCachedWindows) {
      const oldest = this.cache.keys().next().value;
      if (oldest !== undefined) this.cache.delete(oldest);
    }
    return built;
  }

  public getHistoryForCoin(coinId: MarketCoinId, endTickSeq: number, count: number, secret: string): number[] {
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
      out[i] = win.prices[cIdx][t - curWinId * MARKET_WINDOW_TICKS];
    }
    return out;
  }

  public getSnapshot(nowMs: number, secret: string, sinceTickSeq?: number | null) {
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
      const deltas: Partial<Record<MarketCoinId, number[]>> = {};
      if (missingCount > 0) {
        for (const cid of COIN_IDS) {
          deltas[cid] = this.getHistoryForCoin(cid, tickSeq, missingCount, secret);
        }
      }
      return { ok: true as const, mode: 'delta' as const, fromTick: sinceTickSeq, tickSeq, serverTimeMs: nowMs, tickMs: PRICE_TICK_MS, news, deltas };
    }

    const coins: MarketCoinSnapshot[] = COIN_IDS.map((cid) => {
      const history = this.getHistoryForCoin(cid, tickSeq, PRICE_HISTORY_LIMIT, secret);
      const price = history[history.length - 1];
      const prevPrice = history[history.length - 2] ?? price;
      return { id: cid, price, prevPrice, history };
    });
    const stats: Partial<Record<MarketCoinId, { change1hPct: number; change24hPct: number; high24h: number; low24h: number }>> = {};
    for (let i = 0; i < coins.length; i++) {
      stats[coins[i].id] = this.computeCoinOverviewStats(coins[i].id, tickSeq, coins[i].price, secret);
    }
    return { ok: true as const, mode: 'full' as const, tickSeq, serverTimeMs: nowMs, tickMs: PRICE_TICK_MS, news, coins, stats };
  }

  public computeCoinOverviewStats(coinId: MarketCoinId, tickSeq: number, currentPrice: number, secret: string) {
    const curWin = Math.floor(tickSeq / MARKET_WINDOW_TICKS);
    const frac = (tickSeq - curWin * MARKET_WINDOW_TICKS) / MARKET_WINDOW_TICKS;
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

  public getTimeframeCandles(coinId: MarketCoinId, tf: '15m' | '1h' | '4h', nowMs: number, secret: string) {
    const tickSeq = Math.floor(nowMs / PRICE_TICK_MS);
    const cIdx = COIN_INDEX_BY_ID[coinId] ?? 0;
    const candleCount = 24;
    const ticksPerCandle = tf === '15m' ? 47 : tf === '1h' ? 188 : 750;
    const currentBucketStartTick = Math.floor(tickSeq / ticksPerCandle) * ticksPerCandle;
    const startTick = currentBucketStartTick - (candleCount - 1) * ticksPerCandle;
    const stride = tf === '4h' ? 5 : tf === '1h' ? 2 : 1;
    const candles: Array<{ open: number; high: number; low: number; close: number; isLive: boolean }> = [];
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
      candles.push({ open, high, low, close, isLive: i === candleCount - 1 });
    }

    const livePrice = candles.length > 0 ? candles[candles.length - 1].close : readPrice(tickSeq);
    const stats = this.computeCoinOverviewStats(coinId, tickSeq, livePrice, secret);
    return { ok: true as const, coinId, tf, tickSeq, serverTimeMs: nowMs, candles, stats };
  }

  public getVerificationContext(nowMs: number, secret: string, lookbackSec = 180): AuthoritativeMarketCheck {
    const tickSeq = Math.floor(nowMs / PRICE_TICK_MS);
    const safeLookbackTicks = Math.max(
      75,
      Math.min(MARKET_WINDOW_TICKS * 2, Math.ceil((Math.max(60, Math.min(1800, lookbackSec)) * 1000) / PRICE_TICK_MS))
    );
    const coins: MarketCoinSnapshot[] = [];
    const corridors = {} as Record<MarketCoinId, CoinPriceCorridor>;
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
}

const sharedServerMarket = new DenoMarketEngine();

function getServerIsoWeekKey(nowMs = Date.now()): string {
  const d = new Date(Number.isFinite(nowMs) ? nowMs : Date.now());
  const day = d.getUTCDay();
  const diffToMon = (day + 6) % 7;
  const mon = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - diffToMon));
  return `W-${mon.toISOString().slice(0, 10)}`;
}

const AC_CLAN_WEEKLY_CONTRACT_DEFS = [
  { id: 'cw_trades', metric: 'trades' as const, target: 40, clanXp: 120, clanTreasury: 150, energy: 20, stress: 0, pts: 20 },
  { id: 'cw_minigames', metric: 'minigames' as const, target: 12, clanXp: 140, clanTreasury: 180, energy: 0, stress: 15, pts: 30 },
  { id: 'cw_treasury', metric: 'treasuryUsd' as const, target: 500, clanXp: 160, clanTreasury: 250, energy: 15, stress: 10, pts: 35 },
] as const;

function normalizeClanWeeklyContracts(raw: unknown, weekKey = getServerIsoWeekKey()): {
  weekKey: string;
  trades: number;
  minigames: number;
  treasuryUsd: number;
  completedIds: string[];
} {
  const rec = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : null;
  if (!rec || rec.weekKey !== weekKey) {
    return { weekKey, trades: 0, minigames: 0, treasuryUsd: 0, completedIds: [] };
  }
  const completedSet = new Set(
    Array.isArray(rec.completedIds)
      ? rec.completedIds.filter((x): x is string => typeof x === 'string' && /^cw_[a-z_]+$/.test(x))
      : []
  );
  return {
    weekKey,
    trades: Math.max(0, Math.floor(Number(rec.trades) || 0)),
    minigames: Math.max(0, Math.floor(Number(rec.minigames) || 0)),
    treasuryUsd: Math.max(0, Math.round((Number(rec.treasuryUsd) || 0) * 100) / 100),
    completedIds: Array.from(completedSet),
  };
}

function depositEnergyStressToEdgeVault(
  rawVault: unknown,
  energyGain: number,
  stressReliefGain: number,
  nowMs = Date.now()
): {
  vault: Record<string, unknown>;
  overflowEnergy: number;
  overflowStress: number;
} {
  const todayStr = new Date(Number.isFinite(nowMs) ? nowMs : Date.now()).toISOString().slice(0, 10);
  const obj = rawVault && typeof rawVault === 'object' && !Array.isArray(rawVault)
    ? (rawVault as Record<string, unknown>)
    : {};
  const curEn = Math.max(0, Math.min(120, Math.floor(Number(obj.energyPool) || 0)));
  const curSt = Math.max(0, Math.min(100, Math.floor(Number(obj.antistressPool) || 0)));
  const sameDay = String(obj.dailyUsedDate || '') === todayStr;
  const dailyEnergyUsed = sameDay ? Math.max(0, Math.min(100, Math.floor(Number(obj.dailyEnergyUsed) || 0))) : 0;
  const dailyStressUsed = sameDay ? Math.max(0, Math.min(80, Math.floor(Number(obj.dailyStressUsed) || 0))) : 0;
  const tickets =
    obj.tickets && typeof obj.tickets === 'object' && !Array.isArray(obj.tickets)
      ? { ...(obj.tickets as Record<string, unknown>) }
      : {};

  const eGain = Math.max(0, Math.round(energyGain));
  const storedEn = Math.min(eGain, Math.max(0, 120 - curEn));
  const overflowEnergy = Math.max(0, eGain - storedEn);

  const sGain = Math.max(0, Math.round(stressReliefGain));
  const storedSt = Math.min(sGain, Math.max(0, 100 - curSt));
  const overflowStress = Math.max(0, sGain - storedSt);

  return {
    vault: {
      energyPool: curEn + storedEn,
      antistressPool: curSt + storedSt,
      tickets,
      dailyUsedDate: todayStr,
      dailyEnergyUsed,
      dailyStressUsed,
    },
    overflowEnergy,
    overflowStress,
  };
}

type StarSkuCategory = 'avatars' | 'cosmetics' | 'boosts' | 'cash' | 'pass' | 'stars';
type StarBoostId =
  | 'boost_focus_24h'
  | 'boost_energy_24h'
  | 'boost_job_24h'
  | 'boost_trader_24h'
  | 'boost_vip_7d';

interface ServerStarSku {
  id: string;
  category: StarSkuCategory;
  stars: number;
  usdCents: number;
  ruTitle: string;
  ruDesc: string;
  avatarId?: string;
  cosmeticId?: string;
  messageFrameId?: string;
  boostId?: StarBoostId;
  durationHours?: number;
  cashAmount?: number;
  seasonPass?: boolean;
  starsCredit?: number;
}

const MAX_CASH_PACKS_PER_UTC_DAY = 3;

function starsToUsdCents(stars: number): number {
  const s = Math.max(1, Math.round(Number(stars) || 0));
  if (s <= 55) return 99;
  if (s <= 85) return 149;
  if (s <= 115) return 199;
  if (s <= 155) return 299;
  if (s <= 205) return 399;
  if (s <= 265) return 499;
  if (s <= 330) return 599;
  if (s <= 430) return 799;
  if (s <= 550) return 999;
  if (s <= 800) return 1499;
  if (s <= 1200) return 1999;
  if (s <= 1900) return 3499;
  if (s <= 2700) return 4999;
  return 9999;
}

const RAW_SERVER_STAR_CATALOG: Omit<ServerStarSku, 'usdCents'>[] = [
  // Exclusive Collector Avatars
  {
    id: 'sku_av_star_street_hacker',
    category: 'avatars',
    stars: 85,
    ruTitle: 'Кибер-Хакер',
    ruDesc: 'Ночной скальпер.',
    avatarId: 'av_star_street_hacker',
  },
  {
    id: 'sku_av_star_shiba_ronin',
    category: 'avatars',
    stars: 100,
    ruTitle: 'Шиба-Ронин',
    ruDesc: 'Уличный мем-трейдер.',
    avatarId: 'av_star_shiba_ronin',
  },
  {
    id: 'sku_av_star_abyss_whale',
    category: 'avatars',
    stars: 180,
    ruTitle: 'Глубинный Кит',
    ruDesc: 'Кит-маркетмейкер.',
    avatarId: 'av_star_abyss_whale',
  },
  {
    id: 'sku_av_star_golden_bull',
    category: 'avatars',
    stars: 225,
    ruTitle: 'Золотой Бык',
    ruDesc: 'Символ буллрана.',
    avatarId: 'av_star_golden_bull',
  },
  {
    id: 'sku_av_star_moon_cosmonaut',
    category: 'avatars',
    stars: 270,
    ruTitle: 'Туземун-Пилот',
    ruDesc: 'Курс на орбиту.',
    avatarId: 'av_star_moon_cosmonaut',
  },
  {
    id: 'sku_av_star_satoshi_ghost',
    category: 'avatars',
    stars: 380,
    ruTitle: 'Призрак Сатоши',
    ruDesc: 'Мифическая маска сети.',
    avatarId: 'av_star_satoshi_ghost',
  },
  {
    id: 'sku_av_star_diamond_hands',
    category: 'avatars',
    stars: 35,
    ruTitle: 'Алмазные Руки',
    ruDesc: 'Железная выдержка.',
    avatarId: 'av_star_diamond_hands',
  },
  {
    id: 'sku_av_star_street_wolf',
    category: 'avatars',
    stars: 45,
    ruTitle: 'Волк Района',
    ruDesc: 'Охотник за сделками.',
    avatarId: 'av_star_street_wolf',
  },
  {
    id: 'sku_av_star_bull_fire',
    category: 'avatars',
    stars: 50,
    ruTitle: 'Пиро-Ликвидатор',
    ruDesc: 'Мастер фьючерсов.',
    avatarId: 'av_star_bull_fire',
  },
  {
    id: 'sku_av_star_degen_ape',
    category: 'avatars',
    stars: 60,
    ruTitle: 'Альфа-Обезьяна',
    ruDesc: 'Классика мем-коинов.',
    avatarId: 'av_star_degen_ape',
  },
  {
    id: 'sku_av_star_quantum_owl',
    category: 'avatars',
    stars: 75,
    ruTitle: 'Квантовый Филин',
    ruDesc: 'Ночной аналитик.',
    avatarId: 'av_star_quantum_owl',
  },
  {
    id: 'sku_av_star_vip_cat',
    category: 'avatars',
    stars: 120,
    ruTitle: 'Кот-Миллионер',
    ruDesc: 'Резидент пентхауса.',
    avatarId: 'av_star_vip_cat',
  },
  {
    id: 'sku_av_star_cyber_samurai',
    category: 'avatars',
    stars: 135,
    ruTitle: 'Кибер-Самурай',
    ruDesc: 'Холодный скальпинг.',
    avatarId: 'av_star_cyber_samurai',
  },
  {
    id: 'sku_av_star_cyber_dragon',
    category: 'avatars',
    stars: 145,
    ruTitle: 'Дракон Биржи',
    ruDesc: 'Хранитель пампов.',
    avatarId: 'av_star_cyber_dragon',
  },
  {
    id: 'sku_av_star_void_king',
    category: 'avatars',
    stars: 210,
    ruTitle: 'Король Волатильности',
    ruDesc: 'Повелитель свечей.',
    avatarId: 'av_star_void_king',
  },

  // Exclusive Profile Frames
  {
    id: 'sku_cos_cyber',
    category: 'cosmetics',
    stars: 80,
    ruTitle: 'Неоновый контур',
    ruDesc: 'Фиолетово-индиго рамка профиля.',
    cosmeticId: 'cos_star_cyber',
  },
  {
    id: 'sku_cos_emerald',
    category: 'cosmetics',
    stars: 100,
    ruTitle: 'Изумрудный Бык',
    ruDesc: 'Изумрудная оправа зелёных свечей.',
    cosmeticId: 'cos_star_emerald',
  },
  {
    id: 'sku_cos_crimson',
    category: 'cosmetics',
    stars: 125,
    ruTitle: 'Пламя Ликвидатора',
    ruDesc: 'Огненно-рубиновая оправа профиля.',
    cosmeticId: 'cos_star_crimson',
  },
  {
    id: 'sku_cos_oligarch',
    category: 'cosmetics',
    stars: 160,
    ruTitle: 'Аура Олигарха',
    ruDesc: 'Золотая рамка и акцент тега.',
    cosmeticId: 'cos_star_oligarch',
  },
  {
    id: 'sku_cos_solar',
    category: 'cosmetics',
    stars: 195,
    ruTitle: 'Солнечный Импульс',
    ruDesc: 'Янтарно-солнечное свечение аватара.',
    cosmeticId: 'cos_star_solar',
  },
  {
    id: 'sku_cos_obsidian',
    category: 'cosmetics',
    stars: 235,
    ruTitle: 'Обсидиановый Кит',
    ruDesc: 'Обсидиановая оправа с бирюзой.',
    cosmeticId: 'cos_star_obsidian',
  },
  {
    id: 'sku_cos_prism',
    category: 'cosmetics',
    stars: 295,
    ruTitle: 'Квантовый Спектр',
    ruDesc: 'Сапфирово-индиговый ореол.',
    cosmeticId: 'cos_star_prism',
  },
  {
    id: 'sku_cos_satoshi',
    category: 'cosmetics',
    stars: 390,
    ruTitle: 'Печать Сатоши',
    ruDesc: 'Платиново-изумрудная рамка.',
    cosmeticId: 'cos_star_satoshi',
  },

  // Exclusive Chat Message Frames
  {
    id: 'sku_msg_neon',
    category: 'cosmetics',
    stars: 65,
    ruTitle: 'Неоновый импульс',
    ruDesc: 'Фиолетово-неоновый стиль в чатах.',
    messageFrameId: 'msg_star_neon',
  },
  {
    id: 'sku_msg_plasma',
    category: 'cosmetics',
    stars: 80,
    ruTitle: 'Плазма-Тренд',
    ruDesc: 'Электрический синий стиль в чатах.',
    messageFrameId: 'msg_star_plasma',
  },
  {
    id: 'sku_msg_emerald',
    category: 'cosmetics',
    stars: 95,
    ruTitle: 'Зелёная свеча',
    ruDesc: 'Изумрудный терминальный стиль.',
    messageFrameId: 'msg_star_emerald',
  },
  {
    id: 'sku_msg_crimson',
    category: 'cosmetics',
    stars: 135,
    ruTitle: 'Огонь ликвидации',
    ruDesc: 'Рубиново-огненный стиль чата.',
    messageFrameId: 'msg_star_crimson',
  },
  {
    id: 'sku_msg_gold',
    category: 'cosmetics',
    stars: 175,
    ruTitle: 'Золотой тикер',
    ruDesc: 'Золотой стиль с короной в чате.',
    messageFrameId: 'msg_star_gold',
  },
  {
    id: 'sku_msg_aurora',
    category: 'cosmetics',
    stars: 205,
    ruTitle: 'Полярный Памп',
    ruDesc: 'Сияние изумруда и фиолета.',
    messageFrameId: 'msg_star_aurora',
  },
  {
    id: 'sku_msg_obsidian',
    category: 'cosmetics',
    stars: 240,
    ruTitle: 'Обсидиан VIP',
    ruDesc: 'Чёрно-бирюзовый VIP-стиль.',
    messageFrameId: 'msg_star_obsidian',
  },
  {
    id: 'sku_msg_satoshi',
    category: 'cosmetics',
    stars: 350,
    ruTitle: 'Генезис Сатоши',
    ruDesc: 'Платиново-бирюзовая легенда.',
    messageFrameId: 'msg_star_satoshi',
  },

  // Soft Integer Boosts
  {
    id: 'sku_boost_focus_24h',
    category: 'boosts',
    stars: 55,
    ruTitle: 'Антистресс-пропуск',
    ruDesc: '+25🧠/max · ⏱️-10с 🧠 · +8⚡/сон · +4⚡/еда',
    boostId: 'boost_focus_24h',
    durationHours: 24,
  },
  {
    id: 'sku_boost_energy_24h',
    category: 'boosts',
    stars: 65,
    ruTitle: 'Энерго-резерв',
    ruDesc: '+25⚡/max · ⏱️-15с ⚡ · +6⚡/утро · -4🧠/утро',
    boostId: 'boost_energy_24h',
    durationHours: 24,
  },
  {
    id: 'sku_boost_job_24h',
    category: 'boosts',
    stars: 80,
    ruTitle: 'Ритм трейдера',
    ruDesc: '+1% P2P · +0.6% сделка · +4⚡/еда · -4🧠/сон',
    boostId: 'boost_job_24h',
    durationHours: 24,
  },
  {
    id: 'sku_boost_trader_24h',
    category: 'boosts',
    stars: 105,
    ruTitle: 'Терминал PRO-пасс',
    ruDesc: '+20⚡/max · +20🧠/max · 🛡️ антипаника · +1% сделка',
    boostId: 'boost_trader_24h',
    durationHours: 24,
  },
  {
    id: 'sku_boost_vip_7d',
    category: 'boosts',
    stars: 225,
    ruTitle: 'VIP-комфорт',
    ruDesc: '+35⚡/max · +35🧠/max · +1⚡/пассив · -1🧠/пассив · ⏱️-15с ⚡ · ⏱️-5с 🧠 · +8⚡/утро · -5🧠/утро · +0.8% сделка',
    boostId: 'boost_vip_7d',
    durationHours: 168,
  },

  // Cash Packs
  {
    id: 'sku_cash_micro',
    category: 'cash',
    stars: 25,
    ruTitle: 'Быстрый кэш',
    ruDesc: 'Быстрое пополнение на старт.',
    cashAmount: 90,
  },
  {
    id: 'sku_cash_small',
    category: 'cash',
    stars: 40,
    ruTitle: 'Карманный старт',
    ruDesc: 'На первые сделки и еду.',
    cashAmount: 150,
  },
  {
    id: 'sku_cash_pro',
    category: 'cash',
    stars: 75,
    ruTitle: 'Портфель скальпера',
    ruDesc: 'Бонус +5% к базовому курсу.',
    cashAmount: 300,
  },
  {
    id: 'sku_cash_medium',
    category: 'cash',
    stars: 120,
    ruTitle: 'Рабочий депозит',
    ruDesc: 'Бонус +10% к базовому курсу.',
    cashAmount: 500,
  },
  {
    id: 'sku_cash_large',
    category: 'cash',
    stars: 240,
    ruTitle: 'Кейс трейдера',
    ruDesc: 'Бонус +15% к базовому курсу.',
    cashAmount: 1150,
  },
  {
    id: 'sku_cash_whale',
    category: 'cash',
    stars: 480,
    ruTitle: 'Чемодан кита',
    ruDesc: 'Бонус +20% к базовому курсу.',
    cashAmount: 2600,
  },
  {
    id: 'sku_cash_fund',
    category: 'cash',
    stars: 750,
    ruTitle: 'Капитал фонда',
    ruDesc: 'Бонус +25% к базовому курсу.',
    cashAmount: 4500,
  },
  {
    id: 'sku_cash_syndicate',
    category: 'cash',
    stars: 1150,
    ruTitle: 'Банк синдиката',
    ruDesc: 'Бонус +30% к базовому курсу.',
    cashAmount: 7500,
  },
  {
    id: 'sku_cash_oligarch',
    category: 'cash',
    stars: 1800,
    ruTitle: 'Сейф олигарха',
    ruDesc: 'Бонус +35% к базовому курсу.',
    cashAmount: 12600,
  },
  {
    id: 'sku_cash_emperor',
    category: 'cash',
    stars: 2500,
    ruTitle: 'Казна биржи',
    ruDesc: 'Бонус +40% к базовому курсу.',
    cashAmount: 18750,
  },
  {
    id: 'sku_cash_titan',
    category: 'cash',
    stars: 5000,
    ruTitle: 'Фонд миллиардера',
    ruDesc: 'Бонус +45% максимальной выгоды для крипто-китов.',
    cashAmount: 40000,
  },
  // Season Pass PRO
  {
    id: 'sku_season_pass',
    category: 'pass',
    stars: 300,
    ruTitle: 'Сезонный пропуск PRO',
    ruDesc: 'Открывает PRO-ветку всех 30 уровней текущего сезона.',
    seasonPass: true,
  },
  // Stars Top-Up Packs
  {
    id: 'sku_stars_50',
    category: 'stars',
    stars: 50,
    starsCredit: 50,
    ruTitle: 'Малый пакет звёзд',
    ruDesc: '+50 ⭐ на баланс Премиум магазина.',
  },
  {
    id: 'sku_stars_100',
    category: 'stars',
    stars: 100,
    starsCredit: 100,
    ruTitle: 'Базовый пакет звёзд',
    ruDesc: '+100 ⭐ на баланс Премиум магазина.',
  },
  {
    id: 'sku_stars_250',
    category: 'stars',
    stars: 250,
    starsCredit: 250,
    ruTitle: 'Пакет PRO-трейдера',
    ruDesc: '+250 ⭐ на баланс Премиум магазина.',
  },
  {
    id: 'sku_stars_500',
    category: 'stars',
    stars: 500,
    starsCredit: 500,
    ruTitle: 'Кейс звёзд кита',
    ruDesc: '+500 ⭐ на баланс Премиум магазина.',
  },
  {
    id: 'sku_stars_1000',
    category: 'stars',
    stars: 1000,
    starsCredit: 1000,
    ruTitle: 'Сейф звёзд олигарха',
    ruDesc: '+1000 ⭐ на баланс Премиум магазина.',
  },
  {
    id: 'sku_stars_2500',
    category: 'stars',
    stars: 2500,
    starsCredit: 2500,
    ruTitle: 'Казна звёзд биржи',
    ruDesc: '+2500 ⭐ на баланс Премиум магазина одним платежом.',
  },
  {
    id: 'sku_stars_5000',
    category: 'stars',
    stars: 5000,
    starsCredit: 5000,
    ruTitle: 'Императорский сейф звёзд',
    ruDesc: '+5000 ⭐ на баланс Премиум магазина одним платежом.',
  },
];

const SERVER_STAR_CATALOG: ServerStarSku[] = RAW_SERVER_STAR_CATALOG.map((item) => ({
  ...item,
  usdCents: starsToUsdCents(item.stars),
}));

const SERVER_STAR_MAP: Record<string, ServerStarSku> = Object.fromEntries(
  SERVER_STAR_CATALOG.map((item) => [item.id, item])
);

function getServerStarSku(skuId: string): ServerStarSku | null {
  return SERVER_STAR_MAP[skuId] ?? null;
}

function utcDateKey(nowMs = Date.now()): string {
  const d = new Date(nowMs);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function applyStarPurchaseToSnapshot(
  rawState: Record<string, unknown> | null | undefined,
  sku: ServerStarSku,
  chargeId: string,
  nowMs = Date.now()
): { ok: boolean; error?: string; state: Record<string, unknown> } {
  const base: Record<string, unknown> =
    rawState && typeof rawState === 'object' && !Array.isArray(rawState)
      ? structuredClone(rawState)
      : {};

  const donateRaw =
    base.donate && typeof base.donate === 'object' && !Array.isArray(base.donate)
      ? (base.donate as Record<string, unknown>)
      : {};

  const claimedChargeIds = Array.isArray(donateRaw.claimedChargeIds)
    ? donateRaw.claimedChargeIds.filter((x): x is string => typeof x === 'string')
    : [];

  if (claimedChargeIds.includes(chargeId)) {
    return { ok: false, error: 'Покупка уже начислена.', state: base };
  }

  const unlockedAvatars = Array.from(
    new Set([
      ...(Array.isArray(base.unlockedAvatars)
        ? base.unlockedAvatars.filter((x): x is string => typeof x === 'string')
        : []),
      ...(Array.isArray(base.ownedAvatars)
        ? base.ownedAvatars.filter((x): x is string => typeof x === 'string')
        : []),
    ])
  );
  const unlockedCosmetics = Array.from(
    new Set([
      'cos_default',
      ...(Array.isArray(base.unlockedCosmetics)
        ? base.unlockedCosmetics.filter((x): x is string => typeof x === 'string')
        : []),
      ...(Array.isArray(base.ownedCosmetics)
        ? base.ownedCosmetics.filter((x): x is string => typeof x === 'string')
        : []),
    ])
  );
  const unlockedMessageFrames = Array.isArray(base.unlockedMessageFrames)
    ? Array.from(new Set(['msg_default', ...base.unlockedMessageFrames.filter((x): x is string => typeof x === 'string')]))
    : ['msg_default'];

  const activeBoostsRaw =
    donateRaw.activeBoosts &&
    typeof donateRaw.activeBoosts === 'object' &&
    !Array.isArray(donateRaw.activeBoosts)
      ? { ...(donateRaw.activeBoosts as Record<string, number>) }
      : {};

  const todayUtc = utcDateKey(nowMs);
  const dailyDate = typeof donateRaw.dailyCashPacksDate === 'string' ? donateRaw.dailyCashPacksDate : todayUtc;
  let dailyCount =
    dailyDate === todayUtc && typeof donateRaw.dailyCashPacksCount === 'number'
      ? Math.max(0, Math.floor(donateRaw.dailyCashPacksCount))
      : 0;

  if (sku.category === 'avatars' && sku.avatarId) {
    if (unlockedAvatars.includes(sku.avatarId)) {
      return { ok: false, error: 'Этот аватар уже открыт в твоём профиле.', state: base };
    }
    unlockedAvatars.push(sku.avatarId);
    base.unlockedAvatars = unlockedAvatars;
    base.ownedAvatars = unlockedAvatars;
    base.avatar = sku.avatarId;
  } else if (sku.category === 'cosmetics' && sku.messageFrameId) {
    if (unlockedMessageFrames.includes(sku.messageFrameId)) {
      return { ok: false, error: 'Эта рамка сообщений уже открыта в твоём профиле.', state: base };
    }
    unlockedMessageFrames.push(sku.messageFrameId);
    base.unlockedMessageFrames = unlockedMessageFrames;
    base.equippedMessageFrameId = sku.messageFrameId;
  } else if (sku.category === 'cosmetics' && sku.cosmeticId) {
    if (unlockedCosmetics.includes(sku.cosmeticId)) {
      return { ok: false, error: 'Эта рамка уже открыта в твоём профиле.', state: base };
    }
    unlockedCosmetics.push(sku.cosmeticId);
    base.unlockedCosmetics = unlockedCosmetics;
    base.ownedCosmetics = unlockedCosmetics;
    base.equippedCosmeticId = sku.cosmeticId;
    base.equippedCosmetic = sku.cosmeticId;
  } else if (sku.category === 'boosts' && sku.boostId && sku.durationHours) {
    const curExpiry = Number(activeBoostsRaw[sku.boostId] || 0);
    const startFrom = curExpiry > nowMs ? curExpiry : nowMs;
    activeBoostsRaw[sku.boostId] = startFrom + sku.durationHours * 3_600_000;
  } else if (sku.category === 'cash' && sku.cashAmount) {
    if (dailyCount >= MAX_CASH_PACKS_PER_UTC_DAY) {
      return {
        ok: false,
        error: `Достигнут дневной лимит пакетов валюты (${MAX_CASH_PACKS_PER_UTC_DAY}/день).`,
        state: base,
      };
    }
    dailyCount += 1;
    const prevBalance = typeof base.balance === 'number' && Number.isFinite(base.balance) ? base.balance : 100;
    base.balance = Number((prevBalance + sku.cashAmount).toFixed(2));
  } else if (sku.category === 'pass' && sku.seasonPass) {
    const curSeason = Math.floor(Math.max(0, nowMs - SEASON_EPOCH_MS) / (SEASON_DAYS * 86_400_000)) + 1;
    const activePassSeason = Math.floor(Number(donateRaw.seasonPassProSeason) || 0);
    if (activePassSeason === curSeason) {
      return { ok: false, error: 'Сезонный пропуск PRO уже активен в этом сезоне.', state: base };
    }
    donateRaw.seasonPassProSeason = curSeason;
    base.activeSeasonNumber = Math.max(Number(base.activeSeasonNumber) || 0, curSeason);
  } else if (sku.category === 'stars' && sku.starsCredit) {
    const prevStarsBal = Math.max(0, Math.floor(Number(donateRaw.starsBalance) || 0));
    donateRaw.starsBalance = prevStarsBal + sku.starsCredit;
  } else {
    return { ok: false, error: 'Некорректный товар.', state: base };
  }

  const prevStars =
    typeof donateRaw.totalStarsSpent === 'number' && Number.isFinite(donateRaw.totalStarsSpent)
      ? donateRaw.totalStarsSpent
      : 0;

  base.donate = {
    ...donateRaw,
    activeBoosts: activeBoostsRaw,
    dailyCashPacksDate: todayUtc,
    dailyCashPacksCount: dailyCount,
    totalStarsSpent: prevStars + (sku.category === 'stars' ? 0 : sku.stars),
    claimedChargeIds: [...claimedChargeIds, chargeId].slice(-50),
  };

  return { ok: true, state: base };
}

type Identity = { id: number; username: string; displayName: string; startParam?: string };

function normalizeTrafficSourceTag(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  let trimmed = raw.trim();
  if (!trimmed) return '';
  const upper = trimmed.toUpperCase();
  if (/^(REF[_-]?)?CB-[A-Z0-9]{6}$/.test(upper) || /^CB[A-Z0-9]{6}$/.test(upper)) {
    return 'referral';
  }
  trimmed = trimmed.toLowerCase().replace(/^src[_-]?/, '');
  return trimmed
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^[_-]+|[_-]+$/g, '')
    .slice(0, 36);
}

const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
const botToken = Deno.env.get('TELEGRAM_BOT_TOKEN') || '';
const webhookSecret = Deno.env.get('TELEGRAM_WEBHOOK_SECRET') || '';
const sessionSecret = Deno.env.get('SESSION_SECRET') || '';
const marketSecret =
  (Deno.env.get('MARKET_SECRET') || sessionSecret || '').trim() ||
  `${crypto.randomUUID()}-${crypto.randomUUID()}`;
const miniAppUrl = (Deno.env.get('MINI_APP_URL') || '').trim().replace(/\/+$/, '');
const paddleApiKey = (Deno.env.get('PADDLE_API_KEY') || '').trim();
const paddleWebhookSecret = (Deno.env.get('PADDLE_WEBHOOK_SECRET') || '').trim();
const paddleEnvRaw = (Deno.env.get('PADDLE_ENV') || '').trim().toLowerCase();
const paddleEnv: 'sandbox' | 'production' =
  paddleEnvRaw === 'production' || paddleEnvRaw === 'live'
    ? 'production'
    : paddleEnvRaw === 'sandbox'
      ? 'sandbox'
      : paddleApiKey.startsWith('pdl_live_')
        ? 'production'
        : 'sandbox';
const paddleCheckoutUrl = (Deno.env.get('PADDLE_CHECKOUT_URL') || '').trim().replace(/\/+$/, '');
const paddlePriceMapRaw = (Deno.env.get('PADDLE_PRICE_MAP_JSON') || '').trim();
const supportEmailBase = (Deno.env.get('SUPPORT_EMAIL_TO') || 'novellvisual@gmail.com').trim();
const supportEmailFrom = (
  Deno.env.get('SUPPORT_EMAIL_FROM') || 'CryptoHobo Support <support@cryptohobo.ru>'
).trim();
const authEmailFrom = (
  Deno.env.get('AUTH_EMAIL_FROM') || 'CryptoHobo <noreply@cryptohobo.ru>'
).trim();
const resendApiKey = (Deno.env.get('RESEND_API_KEY') || '').trim();
const fcmServiceAccountRaw = (Deno.env.get('FCM_SERVICE_ACCOUNT_JSON') || '').trim();
const supportWebhookUrl = (Deno.env.get('SUPPORT_WEBHOOK_URL') || '').trim();
const supportWebhookSecret = (Deno.env.get('SUPPORT_WEBHOOK_SECRET') || '').trim();
const cronSecret = (Deno.env.get('CRON_SECRET') || '').trim();
const adminUserIds = new Set(
  (Deno.env.get('ADMIN_USER_IDS') || '')
    .split(',')
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isSafeInteger(n) && n > 0)
);
const isAdminUser = (uid: number | null): boolean => Boolean(uid && adminUserIds.has(uid));

const ADMIN_FREE_AVATARS = ['🥷', '🐸', '🦊', '🤖', '👑', '🤡', '🐋', '👻', '🦥', '😎'];
const ADMIN_PREMIUM_AVATAR_IDS = SERVER_STAR_CATALOG.filter((s) => s.category === 'avatars' && s.avatarId).map(
  (s) => s.avatarId as string
);
const ADMIN_ALL_AVATAR_IDS = [...ADMIN_FREE_AVATARS, ...ADMIN_PREMIUM_AVATAR_IDS];
const ADMIN_ALL_COSMETIC_IDS = [
  'cos_default',
  'cos_bronze',
  'cos_silver',
  'cos_gold',
  'cos_diamond',
  'cos_whale',
  'cos_legend',
  'cos_star_cyber',
  'cos_star_emerald',
  'cos_star_crimson',
  'cos_star_oligarch',
  'cos_star_obsidian',
  'cos_star_solar',
  'cos_star_prism',
  'cos_star_satoshi',
  'cos_season_champ',
  'cos_season_podium',
  'cos_clan_champ',
];
const ADMIN_ALL_MESSAGE_FRAME_IDS = [
  'msg_default',
  'msg_star_neon',
  'msg_star_emerald',
  'msg_star_plasma',
  'msg_star_crimson',
  'msg_star_gold',
  'msg_star_aurora',
  'msg_star_obsidian',
  'msg_star_satoshi',
  'msg_season_champ',
  'msg_season_top10',
  'msg_clan_champ',
  'msg_clan_top10',
];
const ALLOWED_MESSAGE_FRAME_SET = new Set(ADMIN_ALL_MESSAGE_FRAME_IDS);

function resolveVerifiedMessageFrameId(snap: Record<string, unknown> | null | undefined): string {
  if (!snap || typeof snap !== 'object') return 'msg_default';
  const eq = typeof snap.equippedMessageFrameId === 'string' ? snap.equippedMessageFrameId.trim() : '';
  if (!eq || !ALLOWED_MESSAGE_FRAME_SET.has(eq) || eq === 'msg_default') return 'msg_default';
  const unlocked = Array.isArray(snap.unlockedMessageFrames) ? snap.unlockedMessageFrames : [];
  return unlocked.includes(eq) ? eq : 'msg_default';
}

type ClanRoleId = 'leader' | 'deputy' | 'officer' | 'veteran' | 'member';
const CLAN_ROLE_RANK: Record<ClanRoleId, number> = {
  leader: 5,
  deputy: 4,
  officer: 3,
  veteran: 2,
  member: 1,
};
const CLAN_ROLE_DEFAULTS: Record<ClanRoleId, { ru: string; en: string }> = {
  leader: { ru: 'Глава', en: 'Leader' },
  deputy: { ru: 'Заместитель', en: 'Deputy' },
  officer: { ru: 'Вербовщик', en: 'Recruiter' },
  veteran: { ru: 'Ветеран', en: 'Veteran' },
  member: { ru: 'Участник', en: 'Member' },
};
const CLAN_ROLE_LIMITS = {
  leader: 1,
  deputy: 2,
  officer: 5,
  veteran: Infinity,
  member: Infinity,
} as const;

const CLAN_LEVEL_CAPACITIES: { level: number; minXp: number; maxMembers: number }[] = [
  { level: 1, minXp: 0, maxMembers: 25 },
  { level: 2, minXp: 150, maxMembers: 26 },
  { level: 3, minXp: 350, maxMembers: 27 },
  { level: 4, minXp: 650, maxMembers: 28 },
  { level: 5, minXp: 1050, maxMembers: 30 },
  { level: 6, minXp: 1550, maxMembers: 31 },
  { level: 7, minXp: 2150, maxMembers: 32 },
  { level: 8, minXp: 2900, maxMembers: 34 },
  { level: 9, minXp: 3800, maxMembers: 35 },
  { level: 10, minXp: 4900, maxMembers: 36 },
  { level: 11, minXp: 6200, maxMembers: 38 },
  { level: 12, minXp: 7800, maxMembers: 39 },
  { level: 13, minXp: 9700, maxMembers: 40 },
  { level: 14, minXp: 12000, maxMembers: 42 },
  { level: 15, minXp: 14800, maxMembers: 43 },
  { level: 16, minXp: 18200, maxMembers: 44 },
  { level: 17, minXp: 22400, maxMembers: 46 },
  { level: 18, minXp: 27800, maxMembers: 47 },
  { level: 19, minXp: 35000, maxMembers: 48 },
  { level: 20, minXp: 45000, maxMembers: 50 },
];

function getClanMaxMembers(level: number): number {
  const safeLv = Math.max(1, Math.min(CLAN_LEVEL_CAPACITIES.length, Math.floor(level || 1)));
  return CLAN_LEVEL_CAPACITIES[safeLv - 1]?.maxMembers || 25;
}

function getClanLevelFromXp(xp: number): number {
  const safeXp = Math.max(0, Number(xp) || 0);
  let level = 1;
  for (let i = 0; i < CLAN_LEVEL_CAPACITIES.length; i++) {
    if (safeXp >= CLAN_LEVEL_CAPACITIES[i].minXp) {
      level = CLAN_LEVEL_CAPACITIES[i].level;
    }
  }
  return level;
}

const VALID_ASSIGNABLE_ROLES = new Set<ClanRoleId>(['deputy', 'officer', 'veteran', 'member']);
const ALL_CLAN_ROLE_IDS: ClanRoleId[] = ['leader', 'deputy', 'officer', 'veteran', 'member'];

function normalizeClanRole(raw: unknown): ClanRoleId {
  return raw === 'deputy' || raw === 'officer' || raw === 'veteran' || raw === 'member' ? raw : 'member';
}

type SanitizedRoleLabels = Partial<Record<ClanRoleId, string>> & {
  __icons?: Partial<Record<ClanRoleId, string>>;
  __announcement?: string;
  __announcementBy?: string;
  __announcementAt?: string;
  __research?: string[];
};

function sanitizeRoleLabels(raw: unknown): SanitizedRoleLabels {
  const out: SanitizedRoleLabels = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  const rec = raw as Record<string, unknown>;
  for (const key of ALL_CLAN_ROLE_IDS) {
    if (typeof rec[key] !== 'string') continue;
    const clean = rec[key]
      .replace(/[\u0000-\u001F\u007F]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 22);
    if (clean) out[key] = clean;
  }
  if (rec.__icons && typeof rec.__icons === 'object' && !Array.isArray(rec.__icons)) {
    const rawIcons = rec.__icons as Record<string, unknown>;
    const cleanIcons: Partial<Record<ClanRoleId, string>> = {};
    for (const key of ALL_CLAN_ROLE_IDS) {
      if (typeof rawIcons[key] !== 'string') continue;
      const ic = rawIcons[key].trim().slice(0, 8);
      if (ic) cleanIcons[key] = ic;
    }
    if (Object.keys(cleanIcons).length > 0) {
      out.__icons = cleanIcons;
    }
  }
  if (typeof rec.__announcement === 'string') {
    const ann = rec.__announcement
      .replace(/[\u0000-\u001F\u007F]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 180);
    if (ann) {
      out.__announcement = ann;
      if (typeof rec.__announcementBy === 'string') {
        out.__announcementBy = rec.__announcementBy.trim().slice(0, 32);
      }
      if (typeof rec.__announcementAt === 'string') {
        out.__announcementAt = rec.__announcementAt.trim().slice(0, 32);
      }
    }
  }
  if (Array.isArray(rec.__research)) {
    const cleanRes = Array.from(
      new Set(
        rec.__research
          .filter((x): x is string => typeof x === 'string' && /^clan_[a-z0-9_]{2,24}$/.test(x))
          .slice(0, 15)
      )
    );
    if (cleanRes.length > 0) {
      out.__research = cleanRes;
    }
  }
  return out;
}

function getMemberRoleFromClan(
  founderId: string,
  memberRoles: unknown,
  targetUid: string
): ClanRoleId {
  if (founderId && String(targetUid) === String(founderId)) return 'leader';
  if (memberRoles && typeof memberRoles === 'object' && !Array.isArray(memberRoles)) {
    return normalizeClanRole((memberRoles as Record<string, unknown>)[String(targetUid)]);
  }
  return 'member';
}

function getRoleDisplayTitles(
  roleId: ClanRoleId,
  roleLabels: Partial<Record<ClanRoleId, string>>
): { roleRu: string; roleEn: string } {
  const custom = roleLabels[roleId];
  const def = CLAN_ROLE_DEFAULTS[roleId] || CLAN_ROLE_DEFAULTS.member;
  return {
    roleRu: custom || def.ru,
    roleEn: custom || def.en,
  };
}
const ADMIN_ALL_UPGRADE_IDS = [
  'upg_coffee_press',
  'upg_ergo_chair',
  'upg_thermal_mug',
  'upg_ebike_tune',
  'upg_blue_light',
  'upg_sleep_mask',
  'terminal_pro',
  'stress_shield',
  'upg_alert_bot',
  'upg_news_feed',
  'upg_p2p_trust',
  'upg_night_routine',
  'upg_quant_script',
  'upg_low_latency',
  'upg_meditation',
  'upg_fee_opt',
  'upg_mentor_notes',
  'upg_pro_desk',
];
const ADMIN_ALL_HOUSING_IDS = [
  'home_box',
  'home_basement',
  'home_dorm',
  'home_pod',
  'home_studio',
  'home_loft',
  'home_villa',
  'home_penthouse',
];
const ADMIN_ALL_CAR_IDS = [
  'car_none',
  'car_moped',
  'car_beater',
  'car_sedan_old',
  'car_sedan',
  'car_crossover',
  'car_coupe',
  'car_hyper',
];
const ADMIN_ALL_CLOTHING_IDS = [
  'cloth_rags',
  'cloth_beanie',
  'cloth_hoodie',
  'cloth_jacket',
  'cloth_street',
  'cloth_casual',
  'cloth_founder',
  'cloth_suit',
  'cloth_italian',
  'cloth_tux',
];
const ADMIN_ALL_COIN_IDS = [
  'BTC', 'ETH', 'SOL', 'TON', 'PEPE', 'BNB', 'XRP', 'DOGE', 'ADA', 'AVAX',
  'LINK', 'DOT', 'TRX', 'LTC', 'NEAR', 'APT', 'SUI', 'ARB', 'SHIB', 'WIF',
];
const ADMIN_ALL_BOOST_IDS = [
  'boost_focus_24h',
  'boost_energy_24h',
  'boost_job_24h',
  'boost_trader_24h',
  'boost_vip_7d',
];

function applyAdminGrantToSnapshot(
  existingState: Record<string, unknown> | null,
  payload: Record<string, unknown>,
  nowMs = Date.now()
): { ok: true; state: Record<string, unknown> } | { ok: false; error: string } {
  const base: Record<string, unknown> =
    existingState && typeof existingState === 'object' && !Array.isArray(existingState)
      ? { ...existingState }
      : {};

  if (payload.resetAccount === true) {
    const prevRev = Number.isFinite(Number(base.adminRevision)) ? Math.floor(Number(base.adminRevision)) : 0;
    const prevSeq = Number.isFinite(Number(base.saveSeq)) ? Math.max(0, Math.floor(Number(base.saveSeq))) : 0;
    const prevRef =
      base.referral && typeof base.referral === 'object' && !Array.isArray(base.referral)
        ? (base.referral as Record<string, unknown>)
        : null;
    const keepMyCode = typeof prevRef?.myCode === 'string' ? prevRef.myCode : '';
    const keepLang = base.lang === 'en' ? 'en' : 'ru';
    const keepSound = typeof base.soundEnabled === 'boolean' ? base.soundEnabled : true;
    const keepHaptics = typeof base.hapticsEnabled === 'boolean' ? base.hapticsEnabled : true;
    const zeroHoldings: Record<string, number> = {};
    for (const cid of ADMIN_ALL_COIN_IDS) zeroHoldings[cid] = 0;

    return {
      ok: true,
      state: {
        lang: keepLang,
        soundEnabled: keepSound,
        hapticsEnabled: keepHaptics,
        avatar: '🥷',
        housingId: 'home_box',
        carId: 'car_none',
        clothingId: 'cloth_rags',
        ownedClothingIds: ['cloth_rags'],
        activeTab: 'home',
        citySubtab: 'shop',
        socialSubtab: 'top',
        marketTradeTab: 'spot',
        clanSubtab: 'hq',
        balance: 100,
        debt: 0,
        focus: 100,
        stress: 90,
        stressScaleVersion: 2,
        day: 1,
        daySecLeft: 180,
        rentDaysLeft: 7,
        holdings: zeroHoldings,
        avgEntryPrices: {},
        spotLimitOrders: [],
        tradeHistory: [],
        futuresPos: null,
        upgrades: {},
        userP2pOrders: [],
        p2pActivityLog: [],
        dailyStats: { tradesToday: 0, jobsToday: 0, p2pDealsToday: 0, p2pUserOrdersToday: 0 },
        claimedDailyTaskIds: [],
        loginStreak: 1,
        lastStreakClaimDate: null,
        claimedCareerTierIds: ['tier_1'],
        stats: { tradesCount: 0, futuresOpened: 0, p2pDealsCount: 0, streetEventsResolved: 0 },
        peakNetWorth: 100,
        seasonStartNetWorth: 100,
        seasonBonusPoints: 0,
        seasonP2pProfit: 0,
        seasonPeakPoints: 0,
        seasonMedals: [],
        unlockedCosmetics: ['cos_default', 'cos_bronze'],
        equippedCosmeticId: 'cos_default',
        unlockedMessageFrames: ['msg_default'],
        equippedMessageFrameId: 'msg_default',
        unlockedAvatars: [],
        syndicateId: '',
        customSyndicate: null,
        clanCooldownUntilMs: 0,
        clanXp: 0,
        clanTreasury: 0,
        clanContribTotal: 0,
        clanUpgrades: {},
        dailyTournamentPnl: 0,
        dailyTournamentWins: 0,
        chatMessages: [],
        clanChatMessages: [],
        unreadChat: false,
        unreadClanChat: false,
        profileHidden: false,
        donate: {
          claimedChargeIds: [],
          activeBoosts: {},
          dailyCashPacksDate: '',
          dailyCashPacksCount: 0,
        },
        p2pTrust: {
          ratingPct: null,
          ratedDeals: 0,
          scamStrikes: 0,
          dealsToday: 0,
          dealsDate: '',
        },
        referral: {
          myCode: keepMyCode,
          referredByCode: null,
          invitees: [],
          claimedMilestones: [],
          bonusClaimedForInvite: false,
        },
        tutorialDone: false,
        tutorialStep: 0,
        seenFeatureTutorials: [],
        storySeenIds: [],
        lastPassiveAtMs: nowMs,
        adminRevision: prevRev + 1,
        saveSeq: prevSeq + 1,
      },
    };
  }

  let changed = false;

  const unlockedAvatars = new Set<string>(
    Array.isArray(base.unlockedAvatars)
      ? base.unlockedAvatars.filter((x): x is string => typeof x === 'string')
      : []
  );
  const unlockedCosmetics = new Set<string>(
    Array.isArray(base.unlockedCosmetics)
      ? base.unlockedCosmetics.filter((x): x is string => typeof x === 'string')
      : ['cos_default', 'cos_bronze']
  );

  if (payload.grantAllAvatars === true) {
    for (const id of ADMIN_PREMIUM_AVATAR_IDS) unlockedAvatars.add(id);
    changed = true;
  }

  if (typeof payload.avatarId === 'string' && payload.avatarId.trim()) {
    const cleanAv = payload.avatarId.trim();
    if (!ADMIN_ALL_AVATAR_IDS.includes(cleanAv)) return { ok: false, error: 'invalid_avatar' };
    if (cleanAv.startsWith('av_star_')) unlockedAvatars.add(cleanAv);
    base.avatar = cleanAv;
    changed = true;
  }

  if (payload.grantAllCosmetics === true) {
    for (const id of ADMIN_ALL_COSMETIC_IDS) unlockedCosmetics.add(id);
    changed = true;
  }

  if (typeof payload.cosmeticId === 'string' && payload.cosmeticId.trim()) {
    const cleanCos = payload.cosmeticId.trim();
    if (!ADMIN_ALL_COSMETIC_IDS.includes(cleanCos)) return { ok: false, error: 'invalid_cosmetic' };
    unlockedCosmetics.add(cleanCos);
    base.equippedCosmeticId = cleanCos;
    changed = true;
  }

  const unlockedMessageFrames = new Set<string>(
    Array.isArray(base.unlockedMessageFrames)
      ? base.unlockedMessageFrames.filter((x): x is string => typeof x === 'string')
      : ['msg_default']
  );
  unlockedMessageFrames.add('msg_default');

  if (payload.grantAllMessageFrames === true) {
    for (const id of ADMIN_ALL_MESSAGE_FRAME_IDS) unlockedMessageFrames.add(id);
    changed = true;
  }

  if (typeof payload.messageFrameId === 'string' && payload.messageFrameId.trim()) {
    const cleanFrame = payload.messageFrameId.trim();
    if (!ADMIN_ALL_MESSAGE_FRAME_IDS.includes(cleanFrame)) return { ok: false, error: 'invalid_message_frame' };
    unlockedMessageFrames.add(cleanFrame);
    base.equippedMessageFrameId = cleanFrame;
    changed = true;
  }

  base.unlockedAvatars = Array.from(unlockedAvatars);
  base.unlockedCosmetics = Array.from(unlockedCosmetics);
  base.unlockedMessageFrames = Array.from(unlockedMessageFrames);

  if (payload.grantAllUpgrades === true) {
    const curUpgrades =
      base.upgrades && typeof base.upgrades === 'object' && !Array.isArray(base.upgrades)
        ? { ...(base.upgrades as Record<string, boolean>) }
        : {};
    for (const id of ADMIN_ALL_UPGRADE_IDS) curUpgrades[id] = true;
    base.upgrades = curUpgrades;
    changed = true;
  }

  if (typeof payload.housingId === 'string' && payload.housingId.trim()) {
    const cleanHome = payload.housingId.trim();
    if (!ADMIN_ALL_HOUSING_IDS.includes(cleanHome)) return { ok: false, error: 'invalid_housing' };
    base.housingId = cleanHome;
    changed = true;
  }

  if (typeof payload.carId === 'string' && payload.carId.trim()) {
    const cleanCar = payload.carId.trim();
    if (!ADMIN_ALL_CAR_IDS.includes(cleanCar)) return { ok: false, error: 'invalid_car' };
    base.carId = cleanCar;
    changed = true;
  }

  if (typeof payload.clothingId === 'string' && payload.clothingId.trim()) {
    const cleanCloth = payload.clothingId.trim();
    const targetIdx = ADMIN_ALL_CLOTHING_IDS.indexOf(cleanCloth);
    if (targetIdx < 0) return { ok: false, error: 'invalid_clothing' };
    const ownedSet = new Set<string>(
      Array.isArray(base.ownedClothingIds)
        ? base.ownedClothingIds.filter((x): x is string => typeof x === 'string')
        : ['cloth_rags']
    );
    for (let i = 0; i <= targetIdx; i++) {
      ownedSet.add(ADMIN_ALL_CLOTHING_IDS[i]);
    }
    base.clothingId = cleanCloth;
    base.ownedClothingIds = Array.from(ownedSet);
    changed = true;
  }

  if (payload.setBalance !== undefined) {
    const val = Number(payload.setBalance);
    if (!Number.isFinite(val) || val < 0 || val > 1_000_000_000) {
      return { ok: false, error: 'invalid_balance' };
    }
    base.balance = Number(val.toFixed(2));
    changed = true;
  } else if (payload.addBalance !== undefined) {
    const delta = Number(payload.addBalance);
    if (!Number.isFinite(delta) || Math.abs(delta) > 100_000_000) {
      return { ok: false, error: 'invalid_balance' };
    }
    const curBal = Number.isFinite(Number(base.balance)) ? Number(base.balance) : 100;
    base.balance = Math.max(0, Math.min(1_000_000_000, Number((curBal + delta).toFixed(2))));
    changed = true;
  }

  if (payload.coinId !== undefined || payload.addCoinQty !== undefined) {
    const coinId = String(payload.coinId || '');
    const qty = Number(payload.addCoinQty);
    if (!ADMIN_ALL_COIN_IDS.includes(coinId) || !Number.isFinite(qty) || qty <= 0 || qty > 1_000_000_000) {
      return { ok: false, error: 'invalid_coin' };
    }
    const holdings =
      base.holdings && typeof base.holdings === 'object' && !Array.isArray(base.holdings)
        ? { ...(base.holdings as Record<string, number>) }
        : {};
    const prevQty = Number.isFinite(Number(holdings[coinId])) ? Number(holdings[coinId]) : 0;
    holdings[coinId] = Number(Math.min(1_000_000_000, prevQty + qty).toFixed(6));
    base.holdings = holdings;
    changed = true;
  }

  if (payload.grantAllBoostsDays !== undefined) {
    const days = Number(payload.grantAllBoostsDays);
    if (!Number.isFinite(days) || days <= 0 || days > 365) {
      return { ok: false, error: 'invalid_boost_days' };
    }
    const donateRaw =
      base.donate && typeof base.donate === 'object' && !Array.isArray(base.donate)
        ? { ...(base.donate as Record<string, unknown>) }
        : {};
    const activeBoosts =
      donateRaw.activeBoosts && typeof donateRaw.activeBoosts === 'object' && !Array.isArray(donateRaw.activeBoosts)
        ? { ...(donateRaw.activeBoosts as Record<string, number>) }
        : {};
    const targetExp = nowMs + Math.round(days * 86_400_000);
    for (const bid of ADMIN_ALL_BOOST_IDS) {
      const prevExp = Number(activeBoosts[bid]) || 0;
      activeBoosts[bid] = Math.max(prevExp, targetExp);
    }
    donateRaw.activeBoosts = activeBoosts;
    base.donate = donateRaw;
    changed = true;
  }

  if (payload.resetDebtAndStress === true) {
    base.debt = 0;
    base.stress = 100;
    base.stressScaleVersion = 2;
    base.focus = 100;
    changed = true;
  }

  if (payload.resetAdsLimit === true) {
    const donateRaw =
      base.donate && typeof base.donate === 'object' && !Array.isArray(base.donate)
        ? { ...(base.donate as Record<string, unknown>) }
        : {};
    donateRaw.dailyAdsDate = '';
    donateRaw.dailyAdsCount = 0;
    base.donate = donateRaw;
    changed = true;
  }

  if (payload.addSeasonBonusPoints !== undefined) {
    const pts = Math.trunc(Number(payload.addSeasonBonusPoints));
    if (!Number.isFinite(pts) || pts <= 0 || pts > 100_000) {
      return { ok: false, error: 'invalid_points' };
    }
    const prevPts = Number.isFinite(Number(base.seasonBonusPoints)) ? Number(base.seasonBonusPoints) : 0;
    base.seasonBonusPoints = Math.min(100_000, prevPts + pts);
    changed = true;
  }

  if (payload.setBanned !== undefined || payload.clearStrikes) {
    changed = true;
  }

  if (!changed) return { ok: false, error: 'empty_grant' };

  const prevRev = Number.isFinite(Number(base.adminRevision)) ? Math.floor(Number(base.adminRevision)) : 0;
  const prevSeq = Number.isFinite(Number(base.saveSeq)) ? Math.max(0, Math.floor(Number(base.saveSeq))) : 0;
  base.adminRevision = prevRev + 1;
  base.saveSeq = prevSeq + 1;
  return { ok: true, state: base };
}

const ANTI_CHEAT_BAN_THRESHOLD = 3;
const AC_COIN_BASES: Record<string, number> = {
  BTC: 62000, ETH: 3100, SOL: 145, TON: 6.4, PEPE: 0.0012,
  BNB: 580, XRP: 0.62, DOGE: 0.16, ADA: 0.48, AVAX: 36,
  LINK: 15.5, DOT: 7.2, TRX: 0.14, LTC: 82, NEAR: 5.8,
  APT: 9.4, SUI: 1.85, ARB: 1.12, SHIB: 0.00024, WIF: 2.4,
};
const AC_HIGH_BETA = new Set(['PEPE', 'SHIB', 'WIF', 'DOGE', 'SUI', 'APT']);
const AC_UPGRADE_COSTS: Record<string, number> = {
  upg_coffee_press: 90, upg_ergo_chair: 140, upg_thermal_mug: 175, upg_ebike_tune: 220,
  upg_blue_light: 280, upg_sleep_mask: 350, terminal_pro: 440, stress_shield: 580,
  upg_alert_bot: 750, upg_news_feed: 950, upg_p2p_trust: 1180, upg_night_routine: 1450,
  upg_quant_script: 1780, upg_low_latency: 2150, upg_meditation: 2600, upg_fee_opt: 3050,
  upg_mentor_notes: 3550, upg_pro_desk: 4200,
};
const AC_HOUSING_COSTS: Record<string, number> = {
  home_box: 0,
  home_basement: 220,
  home_dorm: 520,
  home_pod: 980,
  home_studio: 1750,
  home_loft: 3200,
  home_villa: 5400,
  home_penthouse: 8600,
};
const AC_CAR_COSTS: Record<string, number> = {
  car_none: 0,
  car_moped: 160,
  car_beater: 380,
  car_sedan_old: 760,
  car_sedan: 1400,
  car_crossover: 2500,
  car_coupe: 4100,
  car_hyper: 7000,
};
const AC_CLOTHING_COSTS: Record<string, number> = {
  cloth_rags: 0,
  cloth_beanie: 75,
  cloth_hoodie: 170,
  cloth_jacket: 310,
  cloth_street: 520,
  cloth_casual: 820,
  cloth_founder: 1250,
  cloth_suit: 1950,
  cloth_italian: 3100,
  cloth_tux: 4800,
};
const AC_FREE_AVATAR_SET = new Set(ADMIN_FREE_AVATARS);
const AC_STARS_AVATAR_SET = new Set(ADMIN_PREMIUM_AVATAR_IDS);
const AC_EARNABLE_COSMETIC_SET = new Set([
  'cos_default', 'cos_bronze', 'cos_silver', 'cos_gold', 'cos_diamond', 'cos_whale', 'cos_legend',
  'cos_season_champ', 'cos_season_podium', 'cos_clan_champ',
]);
const AC_STARS_COSMETIC_SET = new Set([
  'cos_star_cyber', 'cos_star_emerald', 'cos_star_crimson', 'cos_star_oligarch',
  'cos_star_obsidian', 'cos_star_solar', 'cos_star_prism', 'cos_star_satoshi',
]);
const AC_EARNABLE_FRAME_SET = new Set([
  'msg_default', 'msg_season_champ', 'msg_season_top10', 'msg_clan_champ', 'msg_clan_top10',
]);
const AC_STARS_FRAME_SET = new Set([
  'msg_star_neon', 'msg_star_emerald', 'msg_star_plasma', 'msg_star_crimson',
  'msg_star_gold', 'msg_star_aurora', 'msg_star_obsidian', 'msg_star_satoshi',
]);
const AC_VALID_COIN_SET = new Set(ADMIN_ALL_COIN_IDS);
const AC_VALID_LEVERAGES = new Set([2, 5, 10, 25, 50]);
const AC_LEGACY_CLANS = new Set(['syn_moon', 'syn_p2p', 'syn_degen', 'syn_whale']);
const SEASON_DAYS = 21;
const SEASON_EPOCH_MS = Date.UTC(2026, 10, 16, 0, 0, 0);
const AC_LEAGUES = [
  { id: 'league_bronze', min: 0 },
  { id: 'league_silver', min: 400 },
  { id: 'league_gold', min: 1200 },
  { id: 'league_diamond', min: 3000 },
  { id: 'league_legend', min: 7500 },
];

function acObj(v: unknown): Record<string, unknown> | null {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

function acClamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function acCoinBounds(coinId: string): { base: number; floor: number; ceiling: number } {
  const base = AC_COIN_BASES[coinId] || 1;
  const hb = AC_HIGH_BETA.has(coinId);
  const floor = Math.max(0.000005, Number((base * (hb ? 0.32 : 0.5)).toFixed(6)));
  const ceiling = Number((base * (hb ? 2.1 : 1.6)).toFixed(base < 0.01 ? 6 : 4));
  return { base, floor, ceiling };
}

function acMetrics(stateObj: Record<string, unknown>, coins: Array<{ id: string; price: number }>) {
  const priceMap = new Map<string, number>(coins.map((c) => [c.id, c.price]));
  for (const cid of ADMIN_ALL_COIN_IDS) {
    if (!priceMap.has(cid)) priceMap.set(cid, AC_COIN_BASES[cid] || 1);
  }
  const balance = acClamp(Number(stateObj.balance) || 0, 0, 1_000_000_000);
  const debt = acClamp(Number(stateObj.debt) || 0, 0, 1_000_000_000);
  const holdings = acObj(stateObj.holdings) || acObj(stateObj.portfolio) || {};
  let holdingsVal = 0;
  let holdingsSum = 0;
  for (const cid of ADMIN_ALL_COIN_IDS) {
    const qty = Math.max(0, Number(holdings[cid]) || 0);
    const p = priceMap.get(cid) || 0;
    if (qty > 0 && p > 0 && Number.isFinite(qty * p)) {
      holdingsSum += qty;
      holdingsVal += qty * p;
    }
  }
  let futuresVal = 0;
  const fut = acObj(stateObj.futuresPos);
  if (fut) {
    const margin = Math.max(0, Number(fut.margin) || 0);
    const entryPrice = Number(fut.entryPrice) || 0;
    const lev = Math.max(1, Number(fut.leverage) || 1);
    const curPrice = priceMap.get(String(fut.coinId || '')) || entryPrice;
    if (margin > 0 && entryPrice > 0 && curPrice > 0) {
      const sideMult = fut.side === 'short' ? -1 : 1;
      const pnl = margin * ((curPrice - entryPrice) / entryPrice) * sideMult * lev;
      futuresVal = Math.max(0, margin + (Number.isFinite(pnl) ? pnl : 0));
    } else {
      futuresVal = margin;
    }
  }
  let limitVal = 0;
  for (const raw of Array.isArray(stateObj.spotLimitOrders) ? stateObj.spotLimitOrders : []) {
    const ord = acObj(raw);
    if (!ord) continue;
    const p = priceMap.get(String(ord.coinId || '')) || 0;
    limitVal += Math.max(0, Number(ord.lockedUsd) || 0) + Math.max(0, Number(ord.lockedCoinQty) || 0) * p;
  }
  let p2pVal = 0;
  for (const raw of Array.isArray(stateObj.userP2pOrders) ? stateObj.userP2pOrders : []) {
    const ord = acObj(raw);
    if (!ord) continue;
    const p = priceMap.get(String(ord.coinId || '')) || 0;
    p2pVal += Math.max(0, Number(ord.lockedUsd) || 0) + Math.max(0, Number(ord.lockedCoinQty) || 0) * p;
  }
  const crashBet = acObj(stateObj.crashBet);
  const crashVal = crashBet && !crashBet.cashedOut ? Math.max(0, Number(crashBet.stake) || 0) : 0;
  const activeMines = acObj(stateObj.activeMines);
  const minesVal = activeMines ? Math.max(0, Number(activeMines.stake) || 0) : 0;
  const activeListing = acObj(stateObj.activeListing);
  const listingVal = activeListing ? Math.max(0, Number(activeListing.investedUsd) || 0) : 0;
  const activeOption = acObj(stateObj.activeOption);
  const optionVal = activeOption ? Math.max(0, Number(activeOption.stake) || 0) : 0;
  const activeCopy = acObj(stateObj.activeCopy);
  const copyVal = activeCopy ? Math.max(0, Number(activeCopy.investedUsd) || 0) : 0;

  const grossAssets = acClamp(
    Math.round(
      (balance + holdingsVal + futuresVal + limitVal + p2pVal + crashVal + minesVal + listingVal + optionVal + copyVal) *
        100
    ) / 100,
    0,
    1_000_000_000
  );
  const netWorth = acClamp(Math.round((grossAssets - debt) * 100) / 100, 0, 1_000_000_000);
  return { grossAssets, netWorth, balance, debt, holdingsSum };
}

function computeSnapshotLeaderboardMetrics(
  stateObj: Record<string, unknown>,
  coins: Array<{ id?: unknown; price?: unknown }> | null | undefined,
  nowMs = Date.now()
) {
  const normalizedCoins: Array<{ id: string; price: number }> = [];
  if (Array.isArray(coins)) {
    for (const raw of coins) {
      const obj = acObj(raw);
      if (!obj) continue;
      const cid = String(obj.id || '');
      const price = Number(obj.price);
      if (AC_VALID_COIN_SET.has(cid) && Number.isFinite(price) && price > 0) {
        normalizedCoins.push({ id: cid, price });
      }
    }
  }
  const metrics = acMetrics(stateObj, normalizedCoins);
  const authoritativeSeason =
    Math.floor(Math.max(0, nowMs - SEASON_EPOCH_MS) / (SEASON_DAYS * 86_400_000)) + 1;
  const savedSeasonNum = Math.max(
    1,
    Math.trunc(Number(stateObj.activeSeasonNumber || stateObj.seasonNumber) || authoritativeSeason)
  );
  let seasonPoints = 0;
  if (savedSeasonNum >= authoritativeSeason) {
    const seasonStartNW = acClamp(Number(stateObj.seasonStartNetWorth) || 0, 0, 1_000_000_000);
    const seasonP2pProfit = acClamp(Number(stateObj.seasonP2pProfit) || 0, -1_000_000_000, 1_000_000_000);
    const seasonBonus = acClamp(Math.round(Number(stateObj.seasonBonusPoints) || 0), 0, 100_000);
    const seasonEffectiveNW = metrics.netWorth - Math.max(0, seasonP2pProfit);
    seasonPoints = acClamp(
      Math.max(0, Math.round(seasonEffectiveNW - seasonStartNW)) + seasonBonus,
      0,
      10_000_000
    );
  }
  let leagueId = AC_LEAGUES[0].id;
  for (const lg of AC_LEAGUES) {
    if (seasonPoints >= lg.min) leagueId = lg.id;
  }
  const rawAvatar = typeof stateObj.avatar === 'string' ? stateObj.avatar.trim().slice(0, 64) : '';
  return {
    balance: metrics.balance,
    netWorth: metrics.netWorth,
    grossAssets: metrics.grossAssets,
    seasonPoints,
    seasonNumber: authoritativeSeason,
    leagueId,
    avatar: rawAvatar || null,
  };
}

function acActivity(stateObj: Record<string, unknown>): number {
  const stats = acObj(stateObj.stats) || {};
  const daily = acObj(stateObj.dailyStats) || {};
  const weekly = acObj(stateObj.weeklyStats) || {};
  return (
    Math.max(0, Number(stats.tradesCount) || 0) +
    Math.max(0, Number(stats.futuresOpened) || 0) +
    Math.max(0, Number(stats.p2pDealsCount) || 0) +
    Math.max(0, Number(stats.streetEventsResolved) || 0) +
    Math.max(0, Number(stats.mafiaGames) || 0) +
    Math.max(0, Number(stats.battleshipGames) || 0) +
    Math.max(0, Number(stats.raceGames) || 0) +
    Math.max(0, Number(daily.jobsToday) || 0) +
    Math.max(0, Number(weekly.jobsWeek) || 0) +
    (Array.isArray(stateObj.optionHistory) ? stateObj.optionHistory.length : 0) +
    (Array.isArray(stateObj.listingHistory) ? stateObj.listingHistory.length : 0) +
    (Array.isArray(stateObj.copyHistory) ? stateObj.copyHistory.length : 0) +
    (Array.isArray(stateObj.tradeHistory) ? stateObj.tradeHistory.length : 0) +
    (Array.isArray(stateObj.crashBetHistory) ? stateObj.crashBetHistory.length : 0) +
    (Array.isArray(stateObj.claimedDailyTaskIds) ? stateObj.claimedDailyTaskIds.length : 0) +
    Math.max(0, Math.floor(Number(stateObj.rngCounter) || 0))
  );
}

function acHistHeadId(arr: unknown): string {
  if (!Array.isArray(arr) || arr.length === 0) return '';
  const head = acObj(arr[0]);
  return typeof head?.id === 'string' ? head.id : '';
}

function acParseCalendarDateMs(raw: unknown): number | null {
  if (typeof raw !== 'string') return null;
  const s = raw.trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const ms = Date.UTC(y, mo - 1, d);
  const dt = new Date(ms);
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return ms;
}

function acParseWeekKeyMs(raw: unknown): number | null {
  if (typeof raw !== 'string') return null;
  const s = raw.trim();
  if (s.startsWith('W-')) {
    return acParseCalendarDateMs(s.slice(2));
  }
  const isoM = /^(\d{4})-W(\d{2})$/.exec(s);
  if (isoM) {
    const y = Number(isoM[1]);
    const w = Number(isoM[2]);
    if (w < 1 || w > 53) return null;
    const jan4 = Date.UTC(y, 0, 4);
    const jan4Day = (new Date(jan4).getUTCDay() + 6) % 7;
    const week1Mon = jan4 - jan4Day * 86_400_000;
    return week1Mon + (w - 1) * 7 * 86_400_000;
  }
  return null;
}

function acIsValidForwardDateAdvance(prevRaw: unknown, nextRaw: unknown, nowMs: number): boolean {
  const nextMs = acParseCalendarDateMs(nextRaw);
  if (nextMs === null) return false;
  const maxAllowedMs = Math.floor(nowMs / 86_400_000) * 86_400_000 + 86_400_000;
  if (nextMs > maxAllowedMs) return false;
  const prevMs = acParseCalendarDateMs(prevRaw);
  if (prevMs === null) return true;
  return nextMs > prevMs;
}

function acIsValidForwardWeekAdvance(prevRaw: unknown, nextRaw: unknown, nowMs: number): boolean {
  const nextMs = acParseWeekKeyMs(nextRaw);
  if (nextMs === null) return false;
  const maxAllowedMs = Math.floor(nowMs / 86_400_000) * 86_400_000 + 86_400_000;
  if (nextMs > maxAllowedMs) return false;
  const prevMs = acParseWeekKeyMs(prevRaw);
  if (prevMs === null) return true;
  return nextMs >= prevMs + 6 * 86_400_000;
}

function acActivityDelta(
  prev: Record<string, unknown>,
  next: Record<string, unknown>,
  nowMs: number
): number {
  const prevStats = acObj(prev.stats) || {};
  const nextStats = acObj(next.stats) || {};
  const prevDaily = acObj(prev.dailyStats) || {};
  const nextDaily = acObj(next.dailyStats) || {};
  const prevWeekly = acObj(prev.weeklyStats) || {};
  const nextWeekly = acObj(next.weeklyStats) || {};

  const posDiff = (a: unknown, b: unknown) =>
    Math.max(0, Math.floor(Number(b) || 0) - Math.floor(Number(a) || 0));

  const dailyDateChanged =
    Boolean(prev.dailyQuestDate) && acIsValidForwardDateAdvance(prev.dailyQuestDate, next.dailyQuestDate, nowMs);
  const weeklyKeyChanged =
    Boolean(prev.weeklyQuestKey) && acIsValidForwardWeekAdvance(prev.weeklyQuestKey, next.weeklyQuestKey, nowMs);

  const dailyDelta = dailyDateChanged
    ? Math.max(0, Math.floor(Number(nextDaily.jobsToday) || 0)) +
      Math.max(0, Math.floor(Number(nextDaily.tradesToday) || 0)) +
      Math.max(0, Math.floor(Number(nextDaily.p2pDealsToday) || 0)) +
      Math.max(0, Math.floor(Number(nextDaily.minigamesToday) || 0)) +
      (Array.isArray(next.claimedDailyTaskIds) ? next.claimedDailyTaskIds.length : 0)
    : posDiff(prevDaily.jobsToday, nextDaily.jobsToday) +
      posDiff(prevDaily.tradesToday, nextDaily.tradesToday) +
      posDiff(prevDaily.p2pDealsToday, nextDaily.p2pDealsToday) +
      posDiff(prevDaily.minigamesToday, nextDaily.minigamesToday) +
      posDiff(
        Array.isArray(prev.claimedDailyTaskIds) ? prev.claimedDailyTaskIds.length : 0,
        Array.isArray(next.claimedDailyTaskIds) ? next.claimedDailyTaskIds.length : 0
      );

  const weeklyDelta = weeklyKeyChanged
    ? Math.max(0, Math.floor(Number(nextWeekly.tradesWeek) || 0)) +
      Math.max(0, Math.floor(Number(nextWeekly.jobsWeek) || 0)) +
      Math.max(0, Math.floor(Number(nextWeekly.p2pWeek) || 0)) +
      Math.max(0, Math.floor(Number(nextWeekly.minigamesWeek) || 0))
    : posDiff(prevWeekly.tradesWeek, nextWeekly.tradesWeek) +
      posDiff(prevWeekly.jobsWeek, nextWeekly.jobsWeek) +
      posDiff(prevWeekly.p2pWeek, nextWeekly.p2pWeek) +
      posDiff(prevWeekly.minigamesWeek, nextWeekly.minigamesWeek);

  const histDelta = (key: string) => {
    const pArr = Array.isArray(prev[key]) ? prev[key] : [];
    const nArr = Array.isArray(next[key]) ? next[key] : [];
    const lenGain = Math.max(0, nArr.length - pArr.length);
    if (lenGain > 0) return lenGain;
    const pHead = acHistHeadId(pArr);
    const nHead = acHistHeadId(nArr);
    return nHead && nHead !== pHead ? 1 : 0;
  };

  const closedPosDelta =
    (acObj(prev.futuresPos) && !acObj(next.futuresPos) ? 1 : 0) +
    (acObj(prev.activeOption) && !acObj(next.activeOption) ? 1 : 0) +
    (acObj(prev.activeListing) && !acObj(next.activeListing) ? 1 : 0) +
    (acObj(prev.activeCopy) && !acObj(next.activeCopy) ? 1 : 0) +
    (posDiff(prev.listingLastSettledRoundId, next.listingLastSettledRoundId) > 0 ? 1 : 0);

  return (
    posDiff(prevStats.tradesCount, nextStats.tradesCount) +
    posDiff(prevStats.futuresOpened, nextStats.futuresOpened) +
    posDiff(prevStats.p2pDealsCount, nextStats.p2pDealsCount) +
    posDiff(prevStats.streetEventsResolved, nextStats.streetEventsResolved) +
    posDiff(prevStats.mafiaGames, nextStats.mafiaGames) +
    posDiff(prevStats.battleshipGames, nextStats.battleshipGames) +
    posDiff(prevStats.raceGames, nextStats.raceGames) +
    posDiff(prev.rngCounter, next.rngCounter) +
    dailyDelta +
    weeklyDelta +
    histDelta('tradeHistory') +
    histDelta('optionHistory') +
    histDelta('listingHistory') +
    histDelta('copyHistory') +
    histDelta('crashBetHistory') +
    closedPosDelta
  );
}

function sanitizeAndVerifySync(input: {
  existingState: Record<string, unknown> | null;
  existingCoins: unknown[] | null;
  existingUpdatedAtMs: number;
  incomingState: Record<string, unknown>;
  incomingCoins: unknown[];
  isInClan: boolean;
  serverReferralCode: string | null;
  serverReferralData?: {
    inviteeIds: string[];
    qualifiedInviteeIds: string[];
    claimedInviteeIds?: string[];
    boundReferralCode?: string | null;
  } | null;
  nowMs: number;
  isAdmin: boolean;
  authoritativeMarket?: AuthoritativeMarketCheck | null;
}) {
  const { nowMs, isAdmin } = input;
  const existing = acObj(input.existingState);
  const nextState: Record<string, unknown> = structuredClone(input.incomingState);
  let violation: string | undefined;
  const flag = (r: string) => {
    if (isAdmin) return;
    if (!violation) violation = r;
  };

  delete nextState.bet;
  delete nextState.spinning;
  delete nextState.casinoMode;
  delete nextState.activeMines;
  delete nextState.crashBetAmount;
  delete nextState.crashBet;
  delete nextState.crashLastSettledRoundId;
  delete nextState.crashHistory;
  delete nextState.crashBetHistory;

  const numOrNaN = (v: unknown) => {
    const n = Number(v);
    return Number.isFinite(n) ? n : Number.NaN;
  };
  const rawBalance = numOrNaN(nextState.balance);
  const rawDebt = nextState.debt === undefined ? 0 : numOrNaN(nextState.debt);
  const rawDay = nextState.day === undefined ? 1 : numOrNaN(nextState.day);

  if (
    !Number.isFinite(rawBalance) || rawBalance < 0 || rawBalance > 1_000_000_000 ||
    !Number.isFinite(rawDebt) || rawDebt < 0 || rawDebt > 1_000_000_000 ||
    !Number.isFinite(rawDay) || rawDay < 1
  ) {
    flag('invalid_payload_values');
  }
  if (nextState.leverage !== undefined && !AC_VALID_LEVERAGES.has(Number(nextState.leverage))) {
    flag('invalid_payload_values');
  }

  const rawHoldings = acObj(nextState.holdings) || {};
  const cleanHoldings: Record<string, number> = {};
  for (const cid of ADMIN_ALL_COIN_IDS) {
    const q = rawHoldings[cid] === undefined ? 0 : numOrNaN(rawHoldings[cid]);
    if (!Number.isFinite(q) || q < 0 || q > 1_000_000_000) {
      flag('invalid_payload_values');
      cleanHoldings[cid] = 0;
    } else {
      cleanHoldings[cid] = Number(q.toFixed(6));
    }
  }
  nextState.holdings = cleanHoldings;

  const rawCoinMap = new Map<string, Record<string, unknown>>();
  for (const item of input.incomingCoins) {
    const c = acObj(item);
    if (c && AC_VALID_COIN_SET.has(String(c.id || ''))) rawCoinMap.set(String(c.id), c);
  }
  const authMarket = input.authoritativeMarket ?? null;
  const authCoinMap = authMarket ? new Map(authMarket.coins.map((c) => [c.id, c])) : null;
  const dtSinceExistingSec = existing
    ? Math.max(0, (nowMs - (input.existingUpdatedAtMs || nowMs)) / 1000)
    : Number.POSITIVE_INFINITY;

  const verifiedCoins = ADMIN_ALL_COIN_IDS.map((cid) => {
    const rawC = rawCoinMap.get(cid);
    const { base, floor, ceiling } = acCoinBounds(cid);
    const authCoin = authCoinMap?.get(cid as MarketCoinId);
    const corridor = authMarket?.corridors?.[cid as MarketCoinId];

    if (rawC) {
      const rp = numOrNaN(rawC.price);
      if (!Number.isFinite(rp) || rp <= 0 || rp < floor * 0.75 || rp > ceiling * 1.25) {
        flag('invalid_payload_values');
      } else if (corridor && !isAdmin && dtSinceExistingSec <= 120) {
        if (rp < corridor.min * 0.78 || rp > corridor.max * 1.25) {
          flag('price_tamper_detected');
        }
      }
    }

    if (authCoin) {
      return { id: cid, price: authCoin.price, prevPrice: authCoin.prevPrice, history: authCoin.history.slice(-144) };
    }

    if (!rawC) return { id: cid, price: base, prevPrice: base, history: [] as number[] };
    const rp = numOrNaN(rawC.price);
    const price = Number.isFinite(rp) && rp > 0 ? acClamp(rp, floor, ceiling) : base;
    const rprev = numOrNaN(rawC.prevPrice);
    const prevPrice = Number.isFinite(rprev) && rprev > 0 ? acClamp(rprev, floor, ceiling) : price;
    const rhist = Array.isArray(rawC.history) ? rawC.history.slice(-144) : [];
    const history = rhist.map((h) => {
      const n = numOrNaN(h);
      return Number.isFinite(n) && n > 0 ? acClamp(n, floor, ceiling) : price;
    });
    return { id: cid, price, prevPrice, history };
  });

  const existingAdminRev = existing ? Math.max(0, Math.floor(Number(existing.adminRevision) || 0)) : 0;
  const incomingAdminRev = Math.max(0, Math.floor(Number(nextState.adminRevision) || 0));
  if (!isAdmin && incomingAdminRev > existingAdminRev) flag('invalid_payload_values');
  nextState.adminRevision = existingAdminRev;

  const existingDonate = acObj(existing?.donate) || {};
  const incomingDonate = acObj(nextState.donate) || {};
  if (!isAdmin && (Number(incomingDonate.totalStarsSpent) || 0) > (Number(existingDonate.totalStarsSpent) || 0)) {
    flag('unauthorized_stars_tamper');
  }

  // Validate Season Pass claims & Boost Vault (mirrors src/core/antiCheat.ts)
  const AC_SEASON_PASS_BOOST_TIERS: ReadonlyArray<{
    tier: number;
    points: number;
    freeCash?: number;
    proCash?: number;
    freeBoost?: [string, number];
    proBoost?: [string, number];
    freeEnergy?: number;
    freeStress?: number;
    proEnergy?: number;
    proStress?: number;
  }> = [
    { tier: 1, points: 100, freeCash: 40, proCash: 100, freeEnergy: 8, proEnergy: 12, proStress: 8 },
    { tier: 2, points: 220, freeCash: 50, proCash: 120, freeStress: 8, proBoost: ['boost_focus_24h', 24] },
    { tier: 3, points: 360, freeCash: 60, proCash: 140, freeEnergy: 10, proEnergy: 15, proStress: 10 },
    { tier: 4, points: 520, freeCash: 70, proCash: 160, freeStress: 10, proBoost: ['boost_energy_24h', 24] },
    { tier: 5, points: 700, freeCash: 85, proCash: 180, freeEnergy: 12, freeStress: 8, proBoost: ['boost_job_24h', 24] },
    { tier: 6, points: 900, freeCash: 95, proCash: 200, freeEnergy: 12, proEnergy: 18, proStress: 12 },
    { tier: 7, points: 1150, freeCash: 110, proCash: 220, freeStress: 12, proBoost: ['boost_trader_24h', 24] },
    { tier: 8, points: 1450, freeCash: 125, proCash: 240, freeEnergy: 14, proEnergy: 20, proStress: 14 },
    { tier: 9, points: 1800, freeCash: 140, proCash: 260, freeStress: 12, proBoost: ['boost_focus_24h', 24] },
    { tier: 10, points: 2200, freeCash: 160, proCash: 300, freeEnergy: 15, freeStress: 12, proBoost: ['boost_vip_7d', 48] },
    { tier: 11, points: 2650, freeCash: 175, proCash: 320, freeEnergy: 14, proEnergy: 20, proStress: 15 },
    { tier: 12, points: 3150, freeCash: 190, proCash: 340, freeStress: 14, proBoost: ['boost_energy_24h', 24] },
    { tier: 13, points: 3700, freeCash: 210, proCash: 360, freeEnergy: 16, proEnergy: 22, proStress: 16 },
    { tier: 14, points: 4300, freeCash: 230, proCash: 380, freeStress: 15, proBoost: ['boost_job_24h', 24] },
    { tier: 15, points: 4950, freeCash: 250, proCash: 420, freeBoost: ['boost_energy_24h', 24], proBoost: ['boost_trader_24h', 24] },
    { tier: 16, points: 5650, freeCash: 270, proCash: 440, freeEnergy: 16, proEnergy: 22, proStress: 18 },
    { tier: 17, points: 6400, freeCash: 290, proCash: 460, freeStress: 16, proBoost: ['boost_focus_24h', 48] },
    { tier: 18, points: 7200, freeCash: 310, proCash: 480, freeEnergy: 18, proEnergy: 25, proStress: 20 },
    { tier: 19, points: 8050, freeCash: 330, proCash: 500, freeStress: 18, proBoost: ['boost_job_24h', 48] },
    { tier: 20, points: 8950, freeCash: 360, proCash: 550, freeEnergy: 20, freeStress: 18, proBoost: ['boost_vip_7d', 72] },
    { tier: 21, points: 9500, freeCash: 380, proCash: 560, freeEnergy: 18, proEnergy: 25, proStress: 20 },
    { tier: 22, points: 10100, freeCash: 400, proCash: 580, freeStress: 20, proBoost: ['boost_energy_24h', 48] },
    { tier: 23, points: 10700, freeCash: 420, proCash: 600, freeEnergy: 20, proEnergy: 28, proStress: 22 },
    { tier: 24, points: 11300, freeCash: 440, proCash: 620, freeStress: 20, proBoost: ['boost_trader_24h', 48] },
    { tier: 25, points: 11900, freeCash: 470, proCash: 660, freeEnergy: 22, proStress: 20, proBoost: ['boost_focus_24h', 48] },
    { tier: 26, points: 12500, freeCash: 490, proCash: 680, freeEnergy: 22, proEnergy: 30, proStress: 25 },
    { tier: 27, points: 13100, freeCash: 520, proCash: 720, freeStress: 22, proBoost: ['boost_job_24h', 48] },
    { tier: 28, points: 13700, freeCash: 550, proCash: 760, freeEnergy: 24, proBoost: ['boost_trader_24h', 48] },
    { tier: 29, points: 14350, freeCash: 600, proCash: 820, freeStress: 25, proEnergy: 35, proStress: 30 },
    { tier: 30, points: 15000, freeCash: 750, proCash: 1200, freeEnergy: 30, freeStress: 30, freeBoost: ['boost_trader_24h', 24], proEnergy: 40, proStress: 35, proBoost: ['boost_vip_7d', 168] },
  ];
  const AC_BOOST_TO_TICKET: Record<string, { ticketId: string; maxStack: number; maxDays: number }> = {
    boost_vip_7d: { ticketId: 'ticket_vip_24h', maxStack: 7, maxDays: 14 },
    boost_trader_24h: { ticketId: 'ticket_trader_24h', maxStack: 5, maxDays: 7 },
    boost_energy_24h: { ticketId: 'ticket_energy_24h', maxStack: 5, maxDays: 7 },
    boost_focus_24h: { ticketId: 'ticket_focus_24h', maxStack: 5, maxDays: 7 },
    boost_job_24h: { ticketId: 'ticket_job_24h', maxStack: 5, maxDays: 7 },
  };
  const acAuthoritativeSeason =
    Math.floor(Math.max(0, nowMs - SEASON_EPOCH_MS) / (SEASON_DAYS * 86_400_000)) + 1;
  const acExistingPassSeasonNum = existing
    ? Math.max(
        1,
        Math.trunc(Number(existing.activeSeasonNumber || existing.seasonNumber) || acAuthoritativeSeason)
      )
    : acAuthoritativeSeason;
  const acSeasonChangedForPass = Boolean(existing) && acExistingPassSeasonNum !== acAuthoritativeSeason;
  const acExistingProActive = Number(existingDonate.seasonPassProSeason) === acAuthoritativeSeason;
  const acExistingFree = new Set<number>(
    acSeasonChangedForPass
      ? []
      : (Array.isArray(existing?.seasonPassClaimedFree) ? existing.seasonPassClaimedFree : [])
          .map((x) => Math.floor(Number(x)))
          .filter((n) => n >= 1 && n <= 30)
  );
  const acExistingPro = new Set<number>(
    acSeasonChangedForPass
      ? []
      : (Array.isArray(existing?.seasonPassClaimedPro) ? existing.seasonPassClaimedPro : [])
          .map((x) => Math.floor(Number(x)))
          .filter((n) => n >= 1 && n <= 30)
  );
  const acIncomingFree = Array.from(
    new Set<number>(
      (Array.isArray(nextState.seasonPassClaimedFree) ? nextState.seasonPassClaimedFree : [])
        .map((x) => Math.floor(Number(x)))
        .filter((n) => n >= 1 && n <= 30)
    )
  );
  const acIncomingProRaw = Array.from(
    new Set<number>(
      (Array.isArray(nextState.seasonPassClaimedPro) ? nextState.seasonPassClaimedPro : [])
        .map((x) => Math.floor(Number(x)))
        .filter((n) => n >= 1 && n <= 30)
    )
  );
  const acIncomingPro: number[] = [];
  for (const tNum of acIncomingProRaw) {
    if (acExistingPro.has(tNum) || acExistingProActive || isAdmin) {
      acIncomingPro.push(tNum);
    } else {
      flag('unauthorized_stars_tamper');
    }
  }
  nextState.seasonPassClaimedFree = acIncomingFree;
  nextState.seasonPassClaimedPro = acIncomingPro;

  let acAllowedEnergyGain = 90; // covers daily/weekly quest claims + buffer
  let acAllowedStressGain = 70;
  const acAllowedTicketsGain: Record<string, number> = {};
  for (const tr of AC_SEASON_PASS_BOOST_TIERS) {
    if (acIncomingFree.includes(tr.tier) && !acExistingFree.has(tr.tier)) {
      acAllowedEnergyGain += tr.freeEnergy || 0;
      acAllowedStressGain += tr.freeStress || 0;
      if (tr.freeBoost) {
        const meta = AC_BOOST_TO_TICKET[tr.freeBoost[0]];
        if (meta) acAllowedTicketsGain[meta.ticketId] = (acAllowedTicketsGain[meta.ticketId] || 0) + Math.max(1, Math.round(tr.freeBoost[1] / 24));
      }
    }
    if (acIncomingPro.includes(tr.tier) && !acExistingPro.has(tr.tier)) {
      acAllowedEnergyGain += tr.proEnergy || 0;
      acAllowedStressGain += tr.proStress || 0;
      if (tr.proBoost) {
        const meta = AC_BOOST_TO_TICKET[tr.proBoost[0]];
        if (meta) acAllowedTicketsGain[meta.ticketId] = (acAllowedTicketsGain[meta.ticketId] || 0) + Math.max(1, Math.round(tr.proBoost[1] / 24));
      }
    }
  }

  // Daily & Weekly quest payout allowances (mirrors src/core/antiCheat.ts)
  const AC_DAILY_TASKS_CASH: Record<string, number> = {
    dt_trades: 75,
    dt_jobs: 55,
    dt_p2p: 85,
    dt_minigame: 65,
  };
  const AC_WEEKLY_TASKS: Record<string, { cash: number; pts: number }> = {
    wt_trades: { cash: 220, pts: 90 },
    wt_minigames: { cash: 180, pts: 80 },
    wt_p2p: { cash: 240, pts: 100 },
  };
  const AC_STREAK_CASH = [45, 65, 90, 120, 155, 195, 300];
  const AC_CAREER_TIERS: Array<{ id: string; minNw: number; cash: number }> = [
    { id: 'tier_1', minNw: 0, cash: 0 },
    { id: 'tier_2', minNw: 800, cash: 50 },
    { id: 'tier_3', minNw: 2000, cash: 120 },
    { id: 'tier_4', minNw: 5000, cash: 250 },
    { id: 'tier_5', minNw: 12000, cash: 500 },
    { id: 'tier_6', minNw: 25000, cash: 1000 },
  ];

  let acAllowedDailyCash = 0;
  let acAllowedWeeklyCash = 0;
  let acAllowedWeeklySeasonPts = 0;

  const acExDaily = new Set<string>(
    (Array.isArray(existing?.claimedDailyTaskIds) ? existing.claimedDailyTaskIds : []).filter(
      (x): x is string => typeof x === 'string'
    )
  );
  const acInDaily = (
    Array.isArray(nextState.claimedDailyTaskIds) ? nextState.claimedDailyTaskIds : []
  ).filter((x): x is string => typeof x === 'string');
  const acMaxAllowedCalMs = Math.floor(nowMs / 86_400_000) * 86_400_000 + 86_400_000;
  const acPrevDailyMs = acParseCalendarDateMs(existing?.dailyQuestDate);
  const acNextDailyMs = acParseCalendarDateMs(nextState.dailyQuestDate);
  if (!isAdmin && existing && acPrevDailyMs !== null) {
    if (acNextDailyMs === null || acNextDailyMs < acPrevDailyMs || acNextDailyMs > acMaxAllowedCalMs) {
      nextState.dailyQuestDate = existing.dailyQuestDate;
    }
  } else if (!isAdmin && acNextDailyMs !== null && acNextDailyMs > acMaxAllowedCalMs) {
    nextState.dailyQuestDate = new Date(nowMs).toISOString().slice(0, 10);
  }
  const acDailyDateChanged =
    Boolean(existing?.dailyQuestDate) &&
    acIsValidForwardDateAdvance(existing?.dailyQuestDate, nextState.dailyQuestDate, nowMs);
  const acDailyIds = Object.keys(AC_DAILY_TASKS_CASH);
  for (const tid of acDailyIds) {
    if (acInDaily.includes(tid) && (acDailyDateChanged || !acExDaily.has(tid))) {
      acAllowedDailyCash += Math.ceil(AC_DAILY_TASKS_CASH[tid] * 2.25);
    }
  }
  if (acDailyIds.every((tid) => acInDaily.includes(tid))) {
    const wasAllDaily = !acDailyDateChanged && acDailyIds.every((tid) => acExDaily.has(tid));
    if (!wasAllDaily) acAllowedDailyCash += Math.ceil(60 * 2.25);
  }

  const acExWeekly = new Set<string>(
    (Array.isArray(existing?.claimedWeeklyTaskIds) ? existing.claimedWeeklyTaskIds : []).filter(
      (x): x is string => typeof x === 'string'
    )
  );
  const acInWeekly = (
    Array.isArray(nextState.claimedWeeklyTaskIds) ? nextState.claimedWeeklyTaskIds : []
  ).filter((x): x is string => typeof x === 'string');
  const acPrevWeeklyMs = acParseWeekKeyMs(existing?.weeklyQuestKey);
  const acNextWeeklyMs = acParseWeekKeyMs(nextState.weeklyQuestKey);
  if (!isAdmin && existing && acPrevWeeklyMs !== null) {
    if (acNextWeeklyMs === null || acNextWeeklyMs < acPrevWeeklyMs || acNextWeeklyMs > acMaxAllowedCalMs) {
      nextState.weeklyQuestKey = existing.weeklyQuestKey;
    }
  } else if (!isAdmin && acNextWeeklyMs !== null && acNextWeeklyMs > acMaxAllowedCalMs) {
    nextState.weeklyQuestKey = `W-${new Date(nowMs).toISOString().slice(0, 10)}`;
  }
  const acWeeklyKeyChanged =
    Boolean(existing?.weeklyQuestKey) &&
    acIsValidForwardWeekAdvance(existing?.weeklyQuestKey, nextState.weeklyQuestKey, nowMs);
  const acWeeklyIds = Object.keys(AC_WEEKLY_TASKS);
  for (const wid of acWeeklyIds) {
    if (acInWeekly.includes(wid) && (acWeeklyKeyChanged || !acExWeekly.has(wid))) {
      acAllowedWeeklyCash += AC_WEEKLY_TASKS[wid].cash;
      acAllowedWeeklySeasonPts += AC_WEEKLY_TASKS[wid].pts;
    }
  }
  if (acWeeklyIds.every((wid) => acInWeekly.includes(wid))) {
    const wasAllWeekly = !acWeeklyKeyChanged && acWeeklyIds.every((wid) => acExWeekly.has(wid));
    if (!wasAllWeekly) {
      acAllowedWeeklyCash += 250;
      acAllowedWeeklySeasonPts += 150;
    }
  }

  // Minigame Hot Hand (every 3rd consecutive PvP win -> +15⚡ +10🧠 to Vault, +25 season pts)
  const acExStatsObj = acObj(existing?.stats) || {};
  const acInStatsObj = acObj(nextState.stats) || {};
  const acPrevStreakRewards = Math.max(0, Math.floor(Number(acExStatsObj.minigameStreakRewards) || 0));
  const acNextStreakRewards = Math.max(0, Math.floor(Number(acInStatsObj.minigameStreakRewards) || 0));
  const acPvpMinigameGain = existing
    ? Math.max(
        Math.max(0, Math.floor(Number(acInStatsObj.mafiaGames) || 0) - Math.floor(Number(acExStatsObj.mafiaGames) || 0)) +
          Math.max(0, Math.floor(Number(acInStatsObj.battleshipGames) || 0) - Math.floor(Number(acExStatsObj.battleshipGames) || 0)) +
          Math.max(0, Math.floor(Number(acInStatsObj.raceGames) || 0) - Math.floor(Number(acExStatsObj.raceGames) || 0)),
        Math.max(0, Math.floor(Number(acInStatsObj.seasonMinigameGames) || 0) - Math.floor(Number(acExStatsObj.seasonMinigameGames) || 0))
      )
    : Math.max(0, Math.floor(Number(acInStatsObj.seasonMinigameGames) || 0));
  const acMaxNewStreakRewards = existing
    ? acPvpMinigameGain >= 1
      ? Math.min(8, Math.floor((acPvpMinigameGain + 2) / 3))
      : 0
    : Math.min(8, Math.floor(acPvpMinigameGain / 3));
  const acVerifiedNewStreakRewards = Math.max(
    0,
    Math.min(acMaxNewStreakRewards, acNextStreakRewards - acPrevStreakRewards)
  );
  if (!isAdmin && acNextStreakRewards > acPrevStreakRewards + acMaxNewStreakRewards) {
    nextState.stats = {
      ...acInStatsObj,
      minigameStreakRewards: acPrevStreakRewards + acVerifiedNewStreakRewards,
    };
  }
  acAllowedEnergyGain += acVerifiedNewStreakRewards * 15;
  acAllowedStressGain += acVerifiedNewStreakRewards * 10;
  const acAllowedStreakBonusPts = acVerifiedNewStreakRewards * 25;

  // Reconcile server-backed referral state BEFORE Boost Vault check (milestones deposit energy to Vault)
  const existingRef = acObj(existing?.referral);
  const incomingRef = acObj(nextState.referral) || {};
  const srvRef = input.serverReferralData;
  const serverInviteeSet = new Set<string>(Array.isArray(srvRef?.inviteeIds) ? srvRef.inviteeIds : []);
  const serverQualifiedSet = new Set<string>(
    Array.isArray(srvRef?.qualifiedInviteeIds) ? srvRef.qualifiedInviteeIds : []
  );
  const serverClaimedSet = new Set<string>(
    Array.isArray(srvRef?.claimedInviteeIds) ? srvRef.claimedInviteeIds : []
  );

  const existingInvMap = new Map<string, Record<string, unknown>>();
  if (existingRef && Array.isArray(existingRef.invitees)) {
    for (const rawInv of existingRef.invitees) {
      const inv = acObj(rawInv);
      if (inv && typeof inv.id === 'string' && inv.id) {
        existingInvMap.set(inv.id, inv);
      }
    }
  }

  let verifiedNewInvClaimCount = 0;
  const newlyClaimedInviteeUserIds: number[] = [];
  const mergedInviteesMap = new Map<string, Record<string, unknown>>();
  if (Array.isArray(incomingRef.invitees)) {
    for (const rawInv of incomingRef.invitees) {
      const inv = acObj(rawInv);
      const iid = inv && typeof inv.id === 'string' ? inv.id : '';
      if (!inv || !iid) continue;
      const prevInv = existingInvMap.get(iid);
      const isKnown = Boolean(prevInv) || serverInviteeSet.has(iid);
      if (!isKnown) continue;
      const isQualified = Boolean(prevInv?.qualified) || serverQualifiedSet.has(iid);
      const wasClaimed = Boolean(prevInv?.rewardClaimed) || serverClaimedSet.has(iid);
      let finalClaimed = wasClaimed;
      if (!wasClaimed && isQualified && Boolean(inv.rewardClaimed) && verifiedNewInvClaimCount < 3) {
        verifiedNewInvClaimCount += 1;
        finalClaimed = true;
        const m = /^tg_(\d+)$/.exec(iid);
        if (m) {
          const parsedUid = Number(m[1]);
          if (Number.isSafeInteger(parsedUid) && parsedUid > 0) {
            newlyClaimedInviteeUserIds.push(parsedUid);
          }
        }
      }
      mergedInviteesMap.set(iid, {
        ...inv,
        id: iid,
        qualified: isQualified,
        rewardClaimed: finalClaimed,
      });
    }
  }
  for (const [iid, prevInv] of existingInvMap.entries()) {
    if (!mergedInviteesMap.has(iid)) {
      mergedInviteesMap.set(iid, {
        ...prevInv,
        qualified: Boolean(prevInv.qualified) || serverQualifiedSet.has(iid),
        rewardClaimed: Boolean(prevInv.rewardClaimed) || serverClaimedSet.has(iid),
      });
    }
  }
  const verifiedInvitees = Array.from(mergedInviteesMap.values()).slice(0, 60);
  const verifiedQualifiedCount = Math.max(
    serverQualifiedSet.size,
    verifiedInvitees.filter((i) => Boolean(i.qualified)).length
  );

  const AC_REFERRAL_MILESTONES = [
    { id: 'ref_m1', req: 1, cash: 50, focus: 15 },
    { id: 'ref_m3', req: 3, cash: 120, focus: 25 },
    { id: 'ref_m5', req: 5, cash: 250, focus: 35 },
    { id: 'ref_m10', req: 10, cash: 500, focus: 50 },
  ];
  const existingMilestoneSet = new Set<string>(
    (existingRef && Array.isArray(existingRef.claimedMilestoneIds) ? existingRef.claimedMilestoneIds : []).filter(
      (x): x is string => typeof x === 'string'
    )
  );
  const incomingMilestoneArr = (
    Array.isArray(incomingRef.claimedMilestoneIds) ? incomingRef.claimedMilestoneIds : []
  ).filter((x): x is string => typeof x === 'string');
  const verifiedMilestoneSet = new Set<string>(existingMilestoneSet);
  let acAllowedRefMilestoneCash = 0;
  for (const ms of AC_REFERRAL_MILESTONES) {
    if (
      incomingMilestoneArr.includes(ms.id) &&
      !existingMilestoneSet.has(ms.id) &&
      verifiedQualifiedCount >= ms.req
    ) {
      verifiedMilestoneSet.add(ms.id);
      acAllowedRefMilestoneCash += ms.cash;
      acAllowedEnergyGain += ms.focus;
    }
  }

  const resolvedReferredByCode =
    (typeof srvRef?.boundReferralCode === 'string' && srvRef.boundReferralCode ? srvRef.boundReferralCode : null) ||
    (existingRef && typeof existingRef.referredByCode === 'string' && existingRef.referredByCode
      ? existingRef.referredByCode
      : null) ||
    (typeof incomingRef.referredByCode === 'string' && incomingRef.referredByCode
      ? incomingRef.referredByCode
      : null);
  const wasInviteeBonusClaimed = Boolean(existingRef?.inviteeBonusClaimed);
  const allowedInviteeBonusClaim =
    !wasInviteeBonusClaimed && Boolean(incomingRef.inviteeBonusClaimed) && Boolean(resolvedReferredByCode);
  const acAllowedInviteeBonusCash = allowedInviteeBonusClaim ? 35 : 0;
  const finalInviteeBonusClaimed = wasInviteeBonusClaimed || allowedInviteeBonusClaim;

  const acExVault = acObj(existing?.boostVault) || {};
  const acExTickets = acObj(acExVault.tickets) || {};
  const acInVault = acObj(nextState.boostVault) || {};
  const acInTickets = acObj(acInVault.tickets) || {};
  const acTodayStr = new Date(nowMs).toISOString().slice(0, 10);
  const acSanitizedTickets: Record<string, number> = {};
  const acAllowedBoostExtMs: Record<string, number> = {};

  for (const [bid, meta] of Object.entries(AC_BOOST_TO_TICKET)) {
    const prevCnt = existing ? Math.max(0, Math.min(meta.maxStack, Math.floor(Number(acExTickets[meta.ticketId]) || 0))) : 0;
    const earned = acAllowedTicketsGain[meta.ticketId] || 0;
    const maxCnt = Math.min(meta.maxStack, prevCnt + earned);
    const incCnt = Math.max(0, Math.min(meta.maxStack, Math.floor(Number(acInTickets[meta.ticketId]) || 0)));
    let finalCnt = incCnt;
    if (!isAdmin && incCnt > maxCnt) {
      flag('unauthorized_stars_tamper');
      finalCnt = maxCnt;
    }
    if (finalCnt > 0) acSanitizedTickets[meta.ticketId] = finalCnt;
    const consumed = Math.max(0, prevCnt + earned - finalCnt);
    if (consumed > 0) acAllowedBoostExtMs[bid] = consumed * 24 * 3_600_000;
  }

  const acBaseEn = existing ? Math.max(0, Math.min(120, Math.floor(Number(acExVault.energyPool) || 0))) : 0;
  const acBaseSt = existing ? Math.max(0, Math.min(100, Math.floor(Number(acExVault.antistressPool) || 0))) : 0;
  let acFinalEn = Math.max(0, Math.min(120, Math.floor(Number(acInVault.energyPool) || 0)));
  let acFinalSt = Math.max(0, Math.min(100, Math.floor(Number(acInVault.antistressPool) || 0)));
  if (!isAdmin) {
    const maxEn = Math.min(120, acBaseEn + acAllowedEnergyGain);
    const maxSt = Math.min(100, acBaseSt + acAllowedStressGain);
    if (acFinalEn > maxEn) acFinalEn = maxEn;
    if (acFinalSt > maxSt) acFinalSt = maxSt;
  }
  const acSameDay = String(acInVault.dailyUsedDate || '') === acTodayStr;
  nextState.boostVault = {
    energyPool: acFinalEn,
    antistressPool: acFinalSt,
    tickets: acSanitizedTickets,
    dailyUsedDate: acTodayStr,
    dailyEnergyUsed: acSameDay ? Math.max(0, Math.min(100, Math.floor(Number(acInVault.dailyEnergyUsed) || 0))) : 0,
    dailyStressUsed: acSameDay ? Math.max(0, Math.min(80, Math.floor(Number(acInVault.dailyStressUsed) || 0))) : 0,
  };

  const existingBoosts = acObj(existingDonate.activeBoosts) || {};
  const incomingBoosts = acObj(incomingDonate.activeBoosts) || {};
  const acVerifiedBoosts: Record<string, number> = {};
  for (const bid of ADMIN_ALL_BOOST_IDS) {
    const incExp = Number(incomingBoosts[bid]) || 0;
    const exExp = Number(existingBoosts[bid]) || 0;
    if (exExp > 0) acVerifiedBoosts[bid] = exExp;
    if (incExp > exExp) {
      const extMs = acAllowedBoostExtMs[bid] || 0;
      const maxDays = AC_BOOST_TO_TICKET[bid]?.maxDays ?? 14;
      const maxLegit = Math.min(nowMs + maxDays * 86_400_000, Math.max(nowMs, exExp) + extMs + 5 * 60_000);
      if (isAdmin) {
        acVerifiedBoosts[bid] = incExp;
      } else if (extMs > 0 && incExp <= maxLegit) {
        acVerifiedBoosts[bid] = incExp;
      } else if (extMs > 0 && incExp <= maxLegit + 15 * 60_000) {
        // Mild mobile device clock skew on legitimate Boost Vault ticket activation: clamp without striking.
        acVerifiedBoosts[bid] = maxLegit;
      } else if (incExp > Math.max(nowMs, exExp) + 5_000) {
        flag('unauthorized_stars_tamper');
      }
    }
  }

  const existingStarAvatars = new Set<string>(
    [
      ...(Array.isArray(existing?.unlockedAvatars) ? existing.unlockedAvatars : []),
      ...(Array.isArray(existing?.ownedAvatars) ? existing.ownedAvatars : []),
    ].filter((x): x is string => typeof x === 'string' && AC_STARS_AVATAR_SET.has(x))
  );
  const cleanStarAvatars = new Set<string>(existingStarAvatars);
  for (const av of Array.isArray(nextState.unlockedAvatars) ? nextState.unlockedAvatars : []) {
    if (typeof av === 'string' && AC_STARS_AVATAR_SET.has(av)) {
      if (isAdmin) {
        cleanStarAvatars.add(av);
      } else if (!existingStarAvatars.has(av)) {
        flag('unauthorized_stars_tamper');
      }
    }
  }
  nextState.unlockedAvatars = Array.from(cleanStarAvatars);

  const existingStarCosmetics = new Set<string>(
    [
      ...(Array.isArray(existing?.unlockedCosmetics) ? existing.unlockedCosmetics : []),
      ...(Array.isArray(existing?.ownedCosmetics) ? existing.ownedCosmetics : []),
    ].filter((x): x is string => typeof x === 'string' && AC_STARS_COSMETIC_SET.has(x))
  );
  const cleanCosmetics = new Set<string>(['cos_default', 'cos_bronze', ...existingStarCosmetics]);
  for (const cos of Array.isArray(nextState.unlockedCosmetics) ? nextState.unlockedCosmetics : []) {
    if (typeof cos !== 'string') continue;
    if (AC_STARS_COSMETIC_SET.has(cos)) {
      if (isAdmin) {
        cleanCosmetics.add(cos);
      } else if (!existingStarCosmetics.has(cos)) {
        flag('unauthorized_stars_tamper');
      }
    } else if (AC_EARNABLE_COSMETIC_SET.has(cos)) {
      cleanCosmetics.add(cos);
    }
  }
  nextState.unlockedCosmetics = Array.from(cleanCosmetics);

  const existingStarFrames = new Set<string>(
    (Array.isArray(existing?.unlockedMessageFrames) ? existing.unlockedMessageFrames : []).filter(
      (x): x is string => typeof x === 'string' && AC_STARS_FRAME_SET.has(x)
    )
  );
  const cleanFrames = new Set<string>(['msg_default', ...existingStarFrames]);
  for (const fr of Array.isArray(nextState.unlockedMessageFrames) ? nextState.unlockedMessageFrames : []) {
    if (typeof fr !== 'string') continue;
    if (AC_STARS_FRAME_SET.has(fr)) {
      if (isAdmin) {
        cleanFrames.add(fr);
      } else if (!existingStarFrames.has(fr)) {
        flag('unauthorized_stars_tamper');
      }
    } else if (AC_EARNABLE_FRAME_SET.has(fr)) {
      cleanFrames.add(fr);
    }
  }
  nextState.unlockedMessageFrames = Array.from(cleanFrames);

  nextState.donate = existing
    ? {
        ...structuredClone(existingDonate),
        activeBoosts: acVerifiedBoosts,
      }
    : {
        activeBoosts: acVerifiedBoosts,
        dailyCashPacksDate: new Date(nowMs).toISOString().slice(0, 10),
        dailyCashPacksCount: 0,
        totalStarsSpent: 0,
        claimedChargeIds: [],
        starsBalance: 0,
        dailyAdsDate: new Date(nowMs).toISOString().slice(0, 10),
        dailyAdsCount: 0,
      };

  const todayUtcRef = new Date(nowMs).toISOString().slice(0, 10);
  const prevRefDailyDate =
    existingRef && typeof existingRef.dailyClaimsDate === 'string' ? existingRef.dailyClaimsDate : todayUtcRef;
  const prevRefDailyCount =
    prevRefDailyDate === todayUtcRef ? Math.max(0, Number(existingRef?.dailyClaimsCount) || 0) : 0;
  const prevTotalClaimed = existingRef ? Math.max(0, Number(existingRef.totalClaimedInvitees) || 0) : 0;
  const prevLastClaimAt = existingRef ? Math.max(0, Number(existingRef.lastClaimAtMs) || 0) : 0;

  nextState.referral = {
    ...incomingRef,
    myCode: input.serverReferralCode || (typeof incomingRef.myCode === 'string' ? incomingRef.myCode : ''),
    referredByCode: resolvedReferredByCode,
    inviteeBonusClaimed: finalInviteeBonusClaimed,
    invitees: verifiedInvitees,
    claimedMilestoneIds: Array.from(verifiedMilestoneSet),
    totalClaimedInvitees: prevTotalClaimed + verifiedNewInvClaimCount,
    dailyClaimsCount: Math.min(3, prevRefDailyCount + verifiedNewInvClaimCount),
    dailyClaimsDate: verifiedNewInvClaimCount > 0 ? todayUtcRef : prevRefDailyDate,
    lastClaimAtMs: verifiedNewInvClaimCount > 0 ? nowMs : prevLastClaimAt,
  };

  const rawAvatar = typeof nextState.avatar === 'string' ? nextState.avatar.trim().slice(0, 64) : '';
  const safeAvatar =
    AC_FREE_AVATAR_SET.has(rawAvatar) || cleanStarAvatars.has(rawAvatar) ? rawAvatar : ADMIN_FREE_AVATARS[0];
  nextState.avatar = safeAvatar;

  const rawCos = typeof nextState.equippedCosmeticId === 'string' ? nextState.equippedCosmeticId.trim() : '';
  nextState.equippedCosmeticId = cleanCosmetics.has(rawCos) ? rawCos : 'cos_default';

  const rawFr = typeof nextState.equippedMessageFrameId === 'string' ? nextState.equippedMessageFrameId.trim() : '';
  nextState.equippedMessageFrameId = cleanFrames.has(rawFr) ? rawFr : 'msg_default';

  const rawSynId = typeof nextState.syndicateId === 'string' ? nextState.syndicateId : '';
  const customSyn = acObj(nextState.customSyndicate);
  if (!input.isInClan || AC_LEGACY_CLANS.has(rawSynId) || !customSyn?.tag) {
    nextState.syndicateId = '';
    nextState.customSyndicate = null;
    nextState.clanXp = 0;
    nextState.clanTreasury = 0;
    nextState.clanContribTotal = 0;
    nextState.clanUpgrades = {};
  }

  const safeBalance = acClamp(Number.isFinite(rawBalance) ? rawBalance : 0, 0, 1_000_000_000);
  const safeDebt = acClamp(Number.isFinite(rawDebt) ? rawDebt : 0, 0, 1_000_000_000);
  const safeDay = Math.max(1, Math.min(1_000_000, Math.floor(Number.isFinite(rawDay) ? rawDay : 1)));
  nextState.balance = Number(safeBalance.toFixed(2));
  nextState.debt = Number(safeDebt.toFixed(2));
  nextState.day = safeDay;
  nextState.focus = acClamp(Math.round(Number(nextState.focus) || 0), 0, 300);
  nextState.stress = acClamp(Math.round(Number(nextState.stress) || 0), 0, 300);
  if (!(String(nextState.housingId || '') in AC_HOUSING_COSTS)) nextState.housingId = 'home_box';
  if (!(String(nextState.carId || '') in AC_CAR_COSTS)) nextState.carId = 'car_none';
  if (!(String(nextState.clothingId || '') in AC_CLOTHING_COSTS)) nextState.clothingId = 'cloth_rags';
  const rawOwnedClothes = Array.isArray(nextState.ownedClothingIds) ? nextState.ownedClothingIds : [];
  const cleanOwnedClothes = new Set<string>(['cloth_rags']);
  for (const cid of rawOwnedClothes) {
    if (typeof cid === 'string' && cid in AC_CLOTHING_COSTS) cleanOwnedClothes.add(cid);
  }
  cleanOwnedClothes.add(String(nextState.clothingId));
  nextState.ownedClothingIds = Array.from(cleanOwnedClothes);
  if (Array.isArray(nextState.storySeenIds)) {
    nextState.storySeenIds = nextState.storySeenIds
      .filter((x): x is string => typeof x === 'string')
      .slice(0, 64);
  } else {
    nextState.storySeenIds = [];
  }

  // Validate open positions & pending orders against negative/NaN/forged bounds
  const rawFutures = acObj(nextState.futuresPos);
  if (rawFutures) {
    const fCoin = String(rawFutures.coinId || '');
    const fSide = rawFutures.side;
    const fMargin = numOrNaN(rawFutures.margin);
    const fLev = numOrNaN(rawFutures.leverage);
    const fEntry = numOrNaN(rawFutures.entryPrice);
    const bounds = AC_VALID_COIN_SET.has(fCoin) ? acCoinBounds(fCoin) : null;
    if (
      !bounds ||
      (fSide !== 'long' && fSide !== 'short') ||
      !Number.isFinite(fMargin) ||
      fMargin <= 0 ||
      fMargin > 1_000_000_000 ||
      !AC_VALID_LEVERAGES.has(fLev) ||
      !Number.isFinite(fEntry) ||
      fEntry <= 0 ||
      fEntry < bounds.floor * 0.75 ||
      fEntry > bounds.ceiling * 1.25
    ) {
      flag('invalid_payload_values');
      nextState.futuresPos = null;
    } else if (authMarket && !isAdmin) {
      const prevFut = acObj(existing?.futuresPos);
      const isNewOrChangedFut =
        !prevFut ||
        String(prevFut.coinId || '') !== fCoin ||
        Math.abs((Number(prevFut.entryPrice) || 0) - fEntry) > 1e-8;
      const corridor = authMarket.corridors[fCoin as MarketCoinId];
      if (isNewOrChangedFut && corridor && (fEntry < corridor.min * 0.85 || fEntry > corridor.max * 1.15)) {
        flag('forged_trade_price');
        nextState.futuresPos = null;
      }
    }
  }

  if (Array.isArray(nextState.spotLimitOrders)) {
    if (nextState.spotLimitOrders.length > 20) flag('invalid_payload_values');
    const cleanLimits: Record<string, unknown>[] = [];
    for (const rawOrd of nextState.spotLimitOrders.slice(0, 20)) {
      const ord = acObj(rawOrd);
      if (!ord) {
        flag('invalid_payload_values');
        continue;
      }
      const oCoin = String(ord.coinId || '');
      const oSide = ord.side;
      const oQty = numOrNaN(ord.qty);
      const oTarget = numOrNaN(ord.targetPrice);
      const oLocked = ord.lockedUsd === undefined ? 0 : numOrNaN(ord.lockedUsd);
      const oLockedCoin = ord.lockedCoinQty === undefined ? 0 : numOrNaN(ord.lockedCoinQty);
      const bounds = AC_VALID_COIN_SET.has(oCoin) ? acCoinBounds(oCoin) : null;
      if (
        !bounds ||
        (oSide !== 'buy' && oSide !== 'sell') ||
        !Number.isFinite(oQty) ||
        oQty <= 0 ||
        oQty > 1_000_000_000 ||
        !Number.isFinite(oTarget) ||
        oTarget <= 0 ||
        oTarget < bounds.floor * 0.1 ||
        oTarget > bounds.ceiling * 10 ||
        !Number.isFinite(oLocked) ||
        oLocked < 0 ||
        oLocked > 1_000_000_000 ||
        !Number.isFinite(oLockedCoin) ||
        oLockedCoin < 0 ||
        oLockedCoin > 1_000_000_000
      ) {
        flag('invalid_payload_values');
        continue;
      }
      cleanLimits.push(ord);
    }
    nextState.spotLimitOrders = cleanLimits;
  }

  if (Array.isArray(nextState.userP2pOrders)) {
    if (nextState.userP2pOrders.length > 20) flag('invalid_payload_values');
    const cleanP2p: Record<string, unknown>[] = [];
    for (const rawOrd of nextState.userP2pOrders.slice(0, 20)) {
      const ord = acObj(rawOrd);
      if (!ord) {
        flag('invalid_payload_values');
        continue;
      }
      const oQty = ord.qty === undefined ? 0 : numOrNaN(ord.qty);
      const oUsd = ord.usdAmount === undefined ? 0 : numOrNaN(ord.usdAmount);
      const oLocked = ord.lockedUsd === undefined ? 0 : numOrNaN(ord.lockedUsd);
      const oLockedCoin = ord.lockedCoinQty === undefined ? 0 : numOrNaN(ord.lockedCoinQty);
      if (
        !Number.isFinite(oQty) ||
        oQty < 0 ||
        oQty > 1_000_000_000 ||
        !Number.isFinite(oUsd) ||
        oUsd < 0 ||
        oUsd > 1_000_000_000 ||
        !Number.isFinite(oLocked) ||
        oLocked < 0 ||
        oLocked > 1_000_000_000 ||
        !Number.isFinite(oLockedCoin) ||
        oLockedCoin < 0 ||
        oLockedCoin > 1_000_000_000
      ) {
        flag('invalid_payload_values');
        continue;
      }
      cleanP2p.push(ord);
    }
    nextState.userP2pOrders = cleanP2p;
  }

  const rawOptObj = acObj(nextState.activeOption);
  if (rawOptObj) {
    const st = numOrNaN(rawOptObj.stake);
    const oCoin = String(rawOptObj.coinId || '');
    const oEntry = numOrNaN(rawOptObj.entryPrice);
    if (!Number.isFinite(st) || st <= 0 || st > 1_000_000_000) {
      flag('invalid_payload_values');
      nextState.activeOption = null;
    } else if (authMarket && !isAdmin && AC_VALID_COIN_SET.has(oCoin) && Number.isFinite(oEntry) && oEntry > 0) {
      const corridor = authMarket.corridors[oCoin as MarketCoinId];
      if (corridor && (oEntry < corridor.min * 0.85 || oEntry > corridor.max * 1.15)) {
        flag('forged_trade_price');
        nextState.activeOption = null;
      }
    }
  }
  const rawListObj = acObj(nextState.activeListing);
  if (rawListObj) {
    const st = numOrNaN(rawListObj.investedUsd);
    if (!Number.isFinite(st) || st <= 0 || st > 1_000_000_000) {
      flag('invalid_payload_values');
      nextState.activeListing = null;
    }
  }
  const rawCopyObj = acObj(nextState.activeCopy);
  if (rawCopyObj) {
    const st = numOrNaN(rawCopyObj.investedUsd);
    if (!Number.isFinite(st) || st <= 0 || st > 1_000_000_000) {
      flag('invalid_payload_values');
      nextState.activeCopy = null;
    }
  }

  const existingCoinsList = Array.isArray(input.existingCoins)
    ? input.existingCoins
        .map(acObj)
        .filter((c): c is Record<string, unknown> => Boolean(c && AC_VALID_COIN_SET.has(String(c.id || ''))))
        .map((c) => ({ id: String(c.id), price: Math.max(0.000001, Number(c.price) || 1) }))
    : verifiedCoins;
  const nextMetrics = acMetrics(nextState, verifiedCoins);
  const authoritativeSeason = acAuthoritativeSeason;

  const incomingSeasonStart = Math.max(1, Number(nextState.seasonStartNetWorth) || 100);
  let seasonStartNW = Math.max(100, incomingSeasonStart);
  const rawIncomingP2p = Number(nextState.seasonP2pProfit);
  let seasonP2pProfit = Number.isFinite(rawIncomingP2p)
    ? acClamp(Number(rawIncomingP2p.toFixed(2)), -10_000_000, 10_000_000)
    : 0;
  const prevMetricsForBaseline = existing ? acMetrics(existing, existingCoinsList) : null;

  if (existing && !isAdmin && prevMetricsForBaseline) {
    const existingSeasonNum = Math.max(
      1,
      Math.trunc(Number(existing.activeSeasonNumber || existing.seasonNumber) || authoritativeSeason)
    );
    const existingSeasonStart = Math.max(1, Number(existing.seasonStartNetWorth) || 100);
    const existingP2p = Number.isFinite(Number(existing.seasonP2pProfit))
      ? Number(existing.seasonP2pProfit)
      : 0;
    const isHonestReset = safeDay === 1 && nextMetrics.grossAssets <= 250;
    if (existingSeasonNum === authoritativeSeason && !isHonestReset) {
      if (incomingSeasonStart < existingSeasonStart - 1 && nextMetrics.netWorth > incomingSeasonStart + 250) {
        flag('invalid_payload_values');
      }
      seasonStartNW = Math.max(existingSeasonStart, incomingSeasonStart);
      seasonP2pProfit = Number(Math.max(existingP2p, seasonP2pProfit).toFixed(2));
    } else if (isHonestReset) {
      seasonStartNW = Math.max(100, incomingSeasonStart);
      seasonP2pProfit = 0;
    } else {
      seasonStartNW = Math.max(100, prevMetricsForBaseline.netWorth, incomingSeasonStart);
      seasonP2pProfit = 0;
    }
  } else if (isAdmin) {
    seasonStartNW = incomingSeasonStart;
  }
  nextState.seasonStartNetWorth = Number(seasonStartNW.toFixed(2));
  nextState.activeSeasonNumber = authoritativeSeason;
  nextState.seasonP2pProfit = seasonP2pProfit;

  const acPrevStreakDate =
    typeof existing?.lastStreakClaimDate === 'string' ? existing.lastStreakClaimDate.trim() : '';
  const acPrevStreakMs = acParseCalendarDateMs(acPrevStreakDate);
  let acNextStreakDate =
    typeof nextState.lastStreakClaimDate === 'string' ? nextState.lastStreakClaimDate.trim() : '';
  const acNextStreakMs = acParseCalendarDateMs(acNextStreakDate);
  if (!isAdmin && existing && acPrevStreakMs !== null) {
    if (acNextStreakMs === null || acNextStreakMs < acPrevStreakMs || acNextStreakMs > acMaxAllowedCalMs) {
      nextState.lastStreakClaimDate = acPrevStreakDate;
      acNextStreakDate = acPrevStreakDate;
    }
  } else if (!isAdmin && acNextStreakMs !== null && acNextStreakMs > acMaxAllowedCalMs) {
    nextState.lastStreakClaimDate = null;
    acNextStreakDate = '';
  }
  let acAllowedStreakCash = 0;
  if (acIsValidForwardDateAdvance(acPrevStreakDate || null, acNextStreakDate, nowMs)) {
    const prevSt = Math.max(0, Math.floor(Number(existing?.loginStreak) || 0));
    const nextSt = Math.max(1, Math.floor(Number(nextState.loginStreak) || 1));
    const boundedSt = existing && !isAdmin && nextSt > prevSt + 1 ? 1 : nextSt;
    acAllowedStreakCash = AC_STREAK_CASH[(boundedSt - 1) % AC_STREAK_CASH.length] ?? 45;
  }

  let acAllowedRolloverCash = 0;
  let acAllowedDailyTournamentCash = 0;
  if (existing) {
    if (acExistingPassSeasonNum < authoritativeSeason) acAllowedRolloverCash = 5_500;
    const prevTDate = typeof existing.dailyTournamentDate === 'string' ? existing.dailyTournamentDate : '';
    const prevTMs = acParseCalendarDateMs(prevTDate);
    let nextTDate = typeof nextState.dailyTournamentDate === 'string' ? nextState.dailyTournamentDate : '';
    const nextTMs = acParseCalendarDateMs(nextTDate);
    if (!isAdmin && prevTMs !== null) {
      if (nextTMs === null || nextTMs < prevTMs || nextTMs > acMaxAllowedCalMs) {
        nextState.dailyTournamentDate = prevTDate;
        nextTDate = prevTDate;
      }
    }
    if (input.isInClan && prevTDate && acIsValidForwardDateAdvance(prevTDate, nextTDate, nowMs)) {
      acAllowedDailyTournamentCash = 120;
    }
  }

  const acRequestedPassCash = AC_SEASON_PASS_BOOST_TIERS.reduce((sum, tr) => {
    let add = 0;
    if (acIncomingFree.includes(tr.tier) && !acExistingFree.has(tr.tier)) add += tr.freeCash ?? 0;
    if (acIncomingPro.includes(tr.tier) && !acExistingPro.has(tr.tier)) add += tr.proCash ?? 0;
    return sum + add;
  }, 0);

  if (existing && !isAdmin && prevMetricsForBaseline) {
    const prevMetrics = prevMetricsForBaseline;
    const prevDay = Math.max(1, Math.floor(Number(existing.day) || 1));
    const dtSec = Math.max(1, (nowMs - (input.existingUpdatedAtMs || nowMs)) / 1000);
    if (safeDay > prevDay && safeDay - prevDay > Math.max(4, Math.ceil(dtSec / 60) + 3)) {
      flag('time_warp_detected');
    }
    const actDelta = acActivityDelta(existing, nextState, nowMs);
    const nwDelta = nextMetrics.netWorth - prevMetrics.netWorth;
    const prevExposed =
      prevMetrics.holdingsSum > 0 ||
      Boolean(acObj(existing.futuresPos)) ||
      Boolean(acObj(existing.crashBet) || acObj(existing.activeMines)) ||
      Boolean(acObj(existing.activeOption) || acObj(existing.activeListing) || acObj(existing.activeCopy)) ||
      (Array.isArray(existing.spotLimitOrders) && existing.spotLimitOrders.length > 0) ||
      (Array.isArray(existing.userP2pOrders) && existing.userP2pOrders.length > 0);

    const cappedNewInvClaims = Math.min(3, verifiedNewInvClaimCount);
    const acAllowedReferralBonusPts = cappedNewInvClaims * 120;
    const acAllowedReferralCash =
      cappedNewInvClaims * 200 + acAllowedRefMilestoneCash + acAllowedInviteeBonusCash;

    const prevBonusPts = Math.max(0, Number(existing.seasonBonusPoints) || 0);
    const nextBonusPts = Math.max(0, Number(nextState.seasonBonusPoints) || 0);
    const bonusDelta = nextBonusPts - prevBonusPts;
    const prevClanContrib = Math.max(0, Number(existing.clanContribTotal) || 0);
    const nextClanContrib = Math.max(0, Number(nextState.clanContribTotal) || 0);
    const clanContribDelta = Math.max(0, nextClanContrib - prevClanContrib);
    const hasTradeOrExposureAct = actDelta > 0 || clanContribDelta > 0 || prevExposed;
    const realizedProfitBase = Math.max(0, nwDelta, prevExposed ? prevMetrics.grossAssets * 2 : 0);
    const tradeClanBonusAllowance = !hasTradeOrExposureAct
      ? 0
      : Math.min(
          25_000,
          Math.round(realizedProfitBase * 0.55 + clanContribDelta * 0.25) +
            (actDelta > 0 || prevExposed ? 60 : 15)
        );
    const maxAllowedBonusDelta =
      acAllowedWeeklySeasonPts + acAllowedReferralBonusPts + acAllowedStreakBonusPts + tradeClanBonusAllowance;
    if (bonusDelta > maxAllowedBonusDelta) {
      if (
        bonusDelta > maxAllowedBonusDelta + (!hasTradeOrExposureAct ? 5 : 500) ||
        (!hasTradeOrExposureAct &&
          bonusDelta - acAllowedWeeklySeasonPts - acAllowedReferralBonusPts - acAllowedStreakBonusPts > 5)
      ) {
        flag('invalid_payload_values');
      }
      nextState.seasonBonusPoints = prevBonusPts + Math.max(0, maxAllowedBonusDelta);
    }

    const verifiedBonusForPass = acClamp(Math.round(Number(nextState.seasonBonusPoints) || 0), 0, 100_000);
    const prePassBaseNW =
      actDelta === 0 && !prevExposed
        ? prevMetrics.netWorth +
          acAllowedDailyCash +
          acAllowedWeeklyCash +
          acAllowedStreakCash +
          acAllowedRolloverCash +
          acAllowedDailyTournamentCash
        : Math.max(prevMetrics.netWorth, nextMetrics.netWorth - acRequestedPassCash);
    let unlockedPassCashSoFar = 0;
    let acAllowedPassCash = 0;
    for (const tr of AC_SEASON_PASS_BOOST_TIERS) {
      const isNewFree = acIncomingFree.includes(tr.tier) && !acExistingFree.has(tr.tier);
      const isNewPro = acIncomingPro.includes(tr.tier) && !acExistingPro.has(tr.tier);
      if (!isNewFree && !isNewPro) continue;
      const curPassPts =
        Math.max(
          0,
          Math.round(prePassBaseNW + unlockedPassCashSoFar - Math.max(0, seasonP2pProfit) - seasonStartNW)
        ) + verifiedBonusForPass;
      if (curPassPts < tr.points) continue;
      if (isNewFree) {
        const c = tr.freeCash ?? 0;
        acAllowedPassCash += c;
        unlockedPassCashSoFar += c;
      }
      if (isNewPro) {
        const c = tr.proCash ?? 0;
        acAllowedPassCash += c;
        unlockedPassCashSoFar += c;
      }
    }

    const prevCareerSet = new Set<string>(
      (Array.isArray(existing.claimedCareerTierIds) ? existing.claimedCareerTierIds : []).filter(
        (x): x is string => typeof x === 'string'
      )
    );
    const nextCareerArr = (
      Array.isArray(nextState.claimedCareerTierIds) ? nextState.claimedCareerTierIds : []
    ).filter((x): x is string => typeof x === 'string');
    const careerReachableNW = Math.max(prevMetrics.netWorth, prePassBaseNW + acAllowedPassCash);
    let acAllowedCareerCash = 0;
    for (const ct of AC_CAREER_TIERS) {
      if (nextCareerArr.includes(ct.id) && !prevCareerSet.has(ct.id) && careerReachableNW >= ct.minNw) {
        acAllowedCareerCash += ct.cash;
      }
    }

    const acAllowedNonTradeCash =
      acAllowedDailyCash +
      acAllowedWeeklyCash +
      acAllowedStreakCash +
      acAllowedRolloverCash +
      acAllowedDailyTournamentCash +
      acAllowedReferralCash +
      acAllowedPassCash +
      acAllowedCareerCash;

    const unexplainedNwDelta = nwDelta - acAllowedNonTradeCash;
    if (actDelta === 0 && !prevExposed && unexplainedNwDelta > Math.max(1500, prevMetrics.netWorth * 0.7)) {
      flag('zero_activity_wealth_injection');
    }
    const baseCapital = Math.max(100, prevMetrics.grossAssets);
    const maxVelocityGain =
      Math.max(3_500, baseCapital * 4.5) + Math.min(200_000, dtSec * Math.max(120, baseCapital * 0.2));
    if (unexplainedNwDelta > maxVelocityGain) {
      flag('impossible_wealth_velocity');
    }

    const prevDailyPnl = Number(existing.dailyTournamentPnl) || 0;
    const nextDailyPnl = Number(nextState.dailyTournamentPnl) || 0;
    if (actDelta === 0 && !prevExposed && nextDailyPnl > prevDailyPnl + 50) {
      flag('invalid_payload_values');
      nextState.dailyTournamentPnl = prevDailyPnl;
    }

    let addedAssetCost = 0;
    const prevUpg = acObj(existing.upgrades) || {};
    const nextUpg = acObj(nextState.upgrades) || {};
    for (const uid of ADMIN_ALL_UPGRADE_IDS) {
      if (Boolean(nextUpg[uid]) && !Boolean(prevUpg[uid])) addedAssetCost += AC_UPGRADE_COSTS[uid] || 0;
    }
    const prevH = String(existing.housingId || 'home_box');
    const nextH = String(nextState.housingId || 'home_box');
    if (nextH !== prevH) addedAssetCost += AC_HOUSING_COSTS[nextH] || 0;
    const prevC = String(existing.carId || 'car_none');
    const nextC = String(nextState.carId || 'car_none');
    if (nextC !== prevC) addedAssetCost += AC_CAR_COSTS[nextC] || 0;
    const prevClothesSet = new Set<string>(
      [
        'cloth_rags',
        ...(Array.isArray(existing.ownedClothingIds) ? existing.ownedClothingIds : []),
        ...(typeof existing.clothingId === 'string' ? [existing.clothingId] : []),
      ].filter((x): x is string => typeof x === 'string')
    );
    const nextClothesArr = Array.isArray(nextState.ownedClothingIds) ? nextState.ownedClothingIds : [];
    for (const cid of nextClothesArr) {
      if (typeof cid === 'string' && !prevClothesSet.has(cid)) {
        addedAssetCost += AC_CLOTHING_COSTS[cid] || 0;
      }
    }

    if (addedAssetCost > 0) {
      const cashSpent =
        Math.max(
          Math.max(0, prevMetrics.grossAssets - nextMetrics.grossAssets),
          Math.max(0, prevMetrics.balance - nextMetrics.balance)
        ) + Math.max(0, nextMetrics.debt - prevMetrics.debt);
      const buf =
        (actDelta > 0 || prevExposed ? Math.max(1000, prevMetrics.grossAssets * 3) : 500) + acAllowedNonTradeCash;
      if (addedAssetCost > cashSpent + buf) flag('unearned_asset_injection');
    }
  } else if (!existing && !isAdmin) {
    const startAct = acActivity(nextState);
    const rawStartBonus = Math.max(0, Math.round(Number(nextState.seasonBonusPoints) || 0));
    const maxAllowedStartBonus =
      acAllowedWeeklySeasonPts +
      acAllowedStreakBonusPts +
      (startAct > 0 ? Math.min(2_500, Math.round(startAct * 60) + 60) : 0);
    if (rawStartBonus > maxAllowedStartBonus) {
      if (rawStartBonus > maxAllowedStartBonus + 20) {
        flag('invalid_payload_values');
      }
      nextState.seasonBonusPoints = maxAllowedStartBonus;
    }
    const startBonus = acClamp(Math.round(Number(nextState.seasonBonusPoints) || 0), 0, 100_000);
    const prePassBaseNW = Math.max(0, nextMetrics.netWorth - acRequestedPassCash);
    let unlockedPassCashSoFar = 0;
    let acAllowedPassCash = 0;
    for (const tr of AC_SEASON_PASS_BOOST_TIERS) {
      const isNewFree = acIncomingFree.includes(tr.tier);
      const isNewPro = acIncomingPro.includes(tr.tier);
      if (!isNewFree && !isNewPro) continue;
      const curPassPts =
        Math.max(
          0,
          Math.round(prePassBaseNW + unlockedPassCashSoFar - Math.max(0, seasonP2pProfit) - seasonStartNW)
        ) + startBonus;
      if (curPassPts < tr.points) continue;
      if (isNewFree) {
        const c = tr.freeCash ?? 0;
        acAllowedPassCash += c;
        unlockedPassCashSoFar += c;
      }
      if (isNewPro) {
        const c = tr.proCash ?? 0;
        acAllowedPassCash += c;
        unlockedPassCashSoFar += c;
      }
    }
    const acFirstSyncCash =
      acAllowedDailyCash + acAllowedWeeklyCash + acAllowedStreakCash + acAllowedPassCash;
    const unexplainedStartGross = nextMetrics.grossAssets - acFirstSyncCash;
    if (startAct === 0 && unexplainedStartGross > 2_500) {
      flag('zero_activity_wealth_injection');
    } else if (startAct > 0 && unexplainedStartGross > Math.min(50_000, 2_500 + startAct * 2_000)) {
      flag('impossible_wealth_velocity');
    }
  }

  const seasonBonus = acClamp(Math.round(Number(nextState.seasonBonusPoints) || 0), 0, 100_000);
  const seasonEffectiveNW = nextMetrics.netWorth - Math.max(0, seasonP2pProfit);
  const seasonPoints = acClamp(Math.max(0, Math.round(seasonEffectiveNW - seasonStartNW)) + seasonBonus, 0, 10_000_000);
  const seasonNumber = authoritativeSeason;
  let leagueId = AC_LEAGUES[0].id;
  for (const lg of AC_LEAGUES) {
    if (seasonPoints >= lg.min) leagueId = lg.id;
  }
  const syndicateTag =
    input.isInClan && !AC_LEGACY_CLANS.has(rawSynId) && typeof customSyn?.tag === 'string'
      ? customSyn.tag.trim().toUpperCase().slice(0, 4)
      : '';
  const nick = typeof nextState.nick === 'string' ? nextState.nick.trim().slice(0, 32) : '';
  const lang = nextState.lang === 'en' ? 'en' : 'ru';

  return {
    ok: !violation,
    reason: violation,
    verifiedState: nextState,
    verifiedCoins,
    balance: nextMetrics.balance,
    netWorth: nextMetrics.netWorth,
    seasonPoints,
    seasonNumber,
    leagueId,
    syndicateTag,
    avatar: safeAvatar || null,
    lang,
    nick,
    day: safeDay,
    tradesCount: Math.max(0, Math.trunc(Number((acObj(nextState.stats) || {}).tradesCount) || 0)),
    grossAssets: nextMetrics.grossAssets,
    newlyClaimedInviteeUserIds,
  };
}

const allowedOrigins = (Deno.env.get('ALLOWED_ORIGINS') || '')
  .split(',')
  .map((origin) => origin.trim().replace(/\/+$/, ''))
  .filter(Boolean);

const CAPACITOR_APP_ORIGINS = new Set([
  'https://localhost',
  'http://localhost',
  'capacitor://localhost',
]);

function isOriginAllowed(origin: string | null): boolean {
  if (!origin) return true;
  if (allowedOrigins.includes(origin)) return true;
  return CAPACITOR_APP_ORIGINS.has(origin);
}

const maxInitDataAgeSec = 60 * 60 * 24;
const maxBodyBytes = 256_000;
const encoder = new TextEncoder();
const decoder = new TextDecoder();

if (!supabaseUrl || !serviceRoleKey || !botToken || sessionSecret.length < 32 || !allowedOrigins.length) {
  throw new Error('Missing required Supabase Edge Function secrets or allowed origin');
}

const db = createClient(supabaseUrl, serviceRoleKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const REF_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const REF_CODE_PATTERN = /^CB-[A-Z0-9]{6}$/;

function generateReferralCode(seed: number, attempt = 0): string {
  const n = Math.abs(Math.floor(seed)) || 1337;
  const hi = Math.floor(n / 0x100000000) >>> 0;
  const lo = ((n >>> 0) ^ Math.imul((attempt + 1) >>> 0, 0x9e3779b1)) >>> 0;
  let h1 = (lo ^ Math.imul(hi ^ 0x85ebca6b, 0xc2b2ae35)) >>> 0;
  let h2 = (hi ^ Math.imul(lo ^ 0x27d4eb2f, 0x165667b1)) >>> 0;
  let body = '';
  for (let i = 0; i < 6; i++) {
    h1 = Math.imul(h1 ^ (h1 >>> 16), 0x85ebca6b) >>> 0;
    h1 = Math.imul(h1 ^ (h1 >>> 13), 0xc2b2ae35) >>> 0;
    h1 = ((h1 ^ (h1 >>> 16)) + h2 + 0x9e3779b9) >>> 0;
    h2 = (Math.imul(h2, 1664525) + 1013904223) >>> 0;
    body += REF_CODE_ALPHABET[(h1 >>> 27) & 31];
  }
  return `CB-${body}`;
}

function normalizeReferralCode(raw: string): string {
  const cleaned = String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/^REF[_-]?/, '')
    .replace(/[^A-Z0-9-]/g, '');
  if (!cleaned) return '';
  if (cleaned.startsWith('CB-')) return cleaned;
  if (cleaned.startsWith('CB') && cleaned.length === 8) return `CB-${cleaned.slice(2)}`;
  if (cleaned.length === 6 && !cleaned.includes('-')) return `CB-${cleaned}`;
  return cleaned;
}

function corsHeaders(origin: string | null): HeadersInit {
  const permitted = origin && isOriginAllowed(origin) ? origin : 'null';
  return {
    'Access-Control-Allow-Origin': permitted,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, apikey',
    Vary: 'Origin',
  };
}

function json(data: unknown, status: number, origin: string | null): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders(origin), 'Content-Type': 'application/json' },
  });
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (value) => value.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(hex: string): Uint8Array | null {
  if (!/^[a-f0-9]+$/i.test(hex) || hex.length % 2 !== 0) return null;
  return new Uint8Array(hex.match(/.{2}/g)!.map((value) => Number.parseInt(value, 16)));
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

function secretMatches(provided: string, expected: string): boolean {
  if (!provided || !expected) return false;
  return constantTimeEqual(encoder.encode(provided), encoder.encode(expected));
}

async function hmac(keyBytes: Uint8Array, message: string): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', keyBytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(message)));
}

function base64UrlEncode(value: string): string {
  const bytes = encoder.encode(value);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

function base64UrlDecode(value: string): string | null {
  try {
    const padded = value.replaceAll('-', '+').replaceAll('_', '/') + '='.repeat((4 - (value.length % 4)) % 4);
    const binary = atob(padded);
    return decoder.decode(Uint8Array.from(binary, (char) => char.charCodeAt(0)));
  } catch {
    return null;
  }
}

async function validateInitData(initData: string): Promise<Identity | null> {
  if (!initData || initData.length > 16_384) return null;
  const params = new URLSearchParams(initData);
  const hash = params.get('hash') || '';
  const providedHash = hexToBytes(hash);
  if (!providedHash || providedHash.length !== 32) return null;

  const authDate = Number(params.get('auth_date') || 0);
  const nowSec = Date.now() / 1000;
  if (!authDate || authDate > nowSec + 30 || nowSec - authDate > maxInitDataAgeSec) return null;

  const pairs: string[] = [];
  params.forEach((value, key) => {
    if (key !== 'hash') pairs.push(`${key}=${value}`);
  });
  pairs.sort();
  const secret = await hmac(encoder.encode('WebAppData'), botToken);
  const expected = await hmac(secret, pairs.join('\n'));
  if (!constantTimeEqual(expected, providedHash)) return null;

  try {
    const user = JSON.parse(params.get('user') || '') as {
      id?: number;
      username?: string;
      first_name?: string;
      last_name?: string;
    };
    if (!Number.isSafeInteger(user.id) || !user.id || user.id <= 0) return null;
    const name = [user.first_name, user.last_name].filter(Boolean).join(' ').trim();
    const startParam = (params.get('start_param') || '').trim().slice(0, 80);
    return {
      id: user.id,
      username: (user.username || '').slice(0, 64),
      displayName: (name || user.username || 'CryptoBum').slice(0, 128),
      ...(startParam ? { startParam } : {}),
    };
  } catch {
    return null;
  }
}

async function issueSession(userId: number): Promise<string> {
  const payload = base64UrlEncode(
    JSON.stringify({ uid: userId, exp: Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 30 })
  );
  const signature = await hmac(encoder.encode(sessionSecret), payload);
  return `${payload}.${bytesToHex(signature)}`;
}

async function readSession(request: Request): Promise<number | null> {
  const header = request.headers.get('authorization') || '';
  if (!header.startsWith('Bearer ')) return null;
  const token = header.slice(7);
  const separator = token.lastIndexOf('.');
  if (separator < 1) return null;
  const payload = token.slice(0, separator);
  const supplied = hexToBytes(token.slice(separator + 1));
  if (!supplied) return null;
  const expected = await hmac(encoder.encode(sessionSecret), payload);
  if (!constantTimeEqual(expected, supplied)) return null;
  const raw = base64UrlDecode(payload);
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as { uid?: number; exp?: number };
    if (!Number.isSafeInteger(value.uid) || !value.uid || !value.exp || value.exp < Date.now() / 1000) return null;
    return value.uid;
  } catch {
    return null;
  }
}

async function readBody(request: Request, limit = maxBodyBytes): Promise<Record<string, unknown> | null> {
  const declaredSize = Number(request.headers.get('content-length') || 0);
  if (declaredSize > limit) return null;
  if (request.signal?.aborted) {
    throw new DOMException('The connection was closed.', 'AbortError');
  }
  const text = await request.text();
  if (request.signal?.aborted) {
    throw new DOMException('The connection was closed.', 'AbortError');
  }
  if (encoder.encode(text).byteLength > limit) return null;
  try {
    const body = JSON.parse(text);
    return body && typeof body === 'object' && !Array.isArray(body) ? body : null;
  } catch {
    return null;
  }
}

const WEB_PBKDF2_ITERATIONS = 120_000;
const webLoginFailures = new Map<string, number[]>();

function isWebLoginRateLimited(email: string, nowMs = Date.now()): boolean {
  const prev = webLoginFailures.get(email);
  if (!prev || prev.length === 0) return false;
  const recent = prev.filter((ts) => nowMs - ts < 300_000);
  if (recent.length !== prev.length) {
    if (recent.length === 0) webLoginFailures.delete(email);
    else webLoginFailures.set(email, recent);
  }
  return recent.length >= 8;
}

function recordWebLoginFailure(email: string, nowMs = Date.now()): void {
  const prev = (webLoginFailures.get(email) || []).filter((ts) => nowMs - ts < 300_000);
  prev.push(nowMs);
  webLoginFailures.set(email, prev);
}

function normalizeWebEmail(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().toLowerCase().slice(0, 120);
}

function isValidWebEmail(email: string): boolean {
  return Boolean(email && email.length <= 120 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email));
}

function isValidWebPassword(password: unknown): password is string {
  return typeof password === 'string' && password.length >= 8 && password.length <= 128;
}

function sanitizeWebDisplayName(raw: unknown, emailFallback: string): string {
  const cleaned =
    typeof raw === 'string'
      ? raw
          .replace(/[\u0000-\u001F\u007F]/g, ' ')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 32)
      : '';
  if (cleaned.length >= 2) return cleaned;
  const local = emailFallback.split('@')[0]?.replace(/[^a-zA-Z0-9а-яА-ЯёЁ _-]/g, '').trim().slice(0, 20) || '';
  return local.length >= 2 ? local : 'CryptoBum';
}

async function sha256HexString(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(value));
  return bytesToHex(new Uint8Array(digest));
}

function generateAuthLinkCode(): string {
  const raw = crypto.getRandomValues(new Uint8Array(24));
  let binary = '';
  for (const b of raw) binary += String.fromCharCode(b);
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

let cachedBotUsername = (Deno.env.get('TELEGRAM_BOT_USERNAME') || '').trim().replace(/^@/, '');

async function resolveTelegramBotUsername(): Promise<string> {
  if (cachedBotUsername) return cachedBotUsername;
  if (!botToken) return '';
  try {
    const res = await fetch(`https://api.telegram.org/bot${botToken}/getMe`);
    if (res.ok) {
      const data = (await res.json()) as { ok?: boolean; result?: { username?: string } };
      const name = typeof data?.result?.username === 'string' ? data.result.username.trim().replace(/^@/, '') : '';
      if (name) {
        cachedBotUsername = name;
        return name;
      }
    }
  } catch {
    // ignore
  }
  return '';
}

const RESERVED_ACCOUNT_NICKNAMES = new Set([
  'admin',
  'administrator',
  'moderator',
  'system',
  'support',
  'hidden trader',
  'админ',
  'администратор',
  'модератор',
  'система',
  'поддержка',
  'скрытый трейдер',
]);

function validateAndNormalizeAccountNickname(
  raw: unknown
):
  | { ok: true; nickname: string }
  | {
      ok: false;
      error: 'nickname_too_short' | 'nickname_too_long' | 'nickname_invalid_chars' | 'nickname_reserved';
    } {
  if (typeof raw !== 'string') return { ok: false, error: 'nickname_too_short' };
  const cleaned = raw
    .replace(/[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleaned.length < 3) return { ok: false, error: 'nickname_too_short' };
  if (cleaned.length > 24) return { ok: false, error: 'nickname_too_long' };
  if (!/^[\p{L}\p{N} _.-]+$/u.test(cleaned)) {
    return { ok: false, error: 'nickname_invalid_chars' };
  }
  const alnumCount = (cleaned.match(/[\p{L}\p{N}]/gu) || []).length;
  if (alnumCount < 2) {
    return { ok: false, error: 'nickname_invalid_chars' };
  }
  if (RESERVED_ACCOUNT_NICKNAMES.has(cleaned.toLowerCase())) {
    return { ok: false, error: 'nickname_reserved' };
  }
  return { ok: true, nickname: cleaned };
}

async function issueTelegramPlayerSession(
  identity: Identity,
  startParamFallback = ''
): Promise<{
  ok: true;
  token: string;
  user: Identity;
  referralCode: string;
  nicknameChanges: number;
  nicknameChangesLeft: number;
  isNewAccount: boolean;
  isAdmin: boolean;
  mode: 'prod';
} | {
  ok: false;
  banned: true;
  reason: string;
}> {
  const authSeasonNum =
    Math.floor(Math.max(0, Date.now() - Date.UTC(2026, 10, 16, 0, 0, 0)) / (21 * 86_400_000)) + 1;

  let existingPlayer: {
    display_name?: string | null;
    nickname_changes?: number | null;
    referral_code?: string | null;
    is_banned?: boolean | null;
    cheat_reason?: string | null;
    traffic_source?: string | null;
  } | null = null;
  const { data: epFull, error: epErr } = await db
    .from('players')
    .select('display_name, nickname_changes, referral_code, is_banned, cheat_reason, traffic_source')
    .eq('user_id', identity.id)
    .maybeSingle();
  if (epErr) {
    const { data: epBasic } = await db
      .from('players')
      .select('display_name, referral_code, is_banned, cheat_reason')
      .eq('user_id', identity.id)
      .maybeSingle();
    existingPlayer = epBasic;
  } else {
    existingPlayer = epFull;
  }

  if (existingPlayer?.is_banned) {
    return {
      ok: false,
      banned: true,
      reason: existingPlayer.cheat_reason || 'integrity_violation',
    };
  }

  const isNewAccount = !existingPlayer;
  const nicknameChanges = Math.max(0, Math.min(1, Math.trunc(Number(existingPlayer?.nickname_changes) || 0)));
  const existingName =
    typeof existingPlayer?.display_name === 'string' && existingPlayer.display_name.trim()
      ? existingPlayer.display_name.trim()
      : '';
  const incomingIsFallback = identity.displayName === 'Player' || identity.displayName === 'CryptoBum';
  const effectiveDisplayName =
    existingName && (nicknameChanges > 0 || incomingIsFallback)
      ? existingName
      : identity.displayName;

  const incomingSource = normalizeTrafficSourceTag(identity.startParam || startParamFallback);
  const trafficSource =
    typeof existingPlayer?.traffic_source === 'string' && existingPlayer.traffic_source
      ? existingPlayer.traffic_source
      : incomingSource;

  let referralCode =
    typeof existingPlayer?.referral_code === 'string' && existingPlayer.referral_code
      ? existingPlayer.referral_code
      : generateReferralCode(identity.id, 0);

  let upsertError: { code?: string; message?: string } | null = null;
  let includeTrafficSource = true;
  for (let attempt = 0; attempt < 6; attempt++) {
    if (attempt > 0 && upsertError?.code === '23505') {
      referralCode = generateReferralCode(identity.id, attempt);
    }
    const payload: Record<string, unknown> = {
      user_id: identity.id,
      username: identity.username || null,
      display_name: effectiveDisplayName,
      referral_code: referralCode,
      updated_at: new Date().toISOString(),
    };
    if (!existingPlayer) {
      payload.season_number = authSeasonNum;
    }
    if (includeTrafficSource) {
      payload.traffic_source = trafficSource;
    }
    const { error } = await db.from('players').upsert(payload, { onConflict: 'user_id' });
    upsertError = error;
    if (!error) break;
    if (includeTrafficSource && error.code !== '23505') {
      includeTrafficSource = false;
      continue;
    }
    if (error.code !== '23505') break;
  }
  if (upsertError) throw upsertError;

  return {
    ok: true,
    token: await issueSession(identity.id),
    user: { ...identity, displayName: effectiveDisplayName },
    referralCode,
    nicknameChanges,
    nicknameChangesLeft: Math.max(0, 1 - nicknameChanges),
    isNewAccount,
    isAdmin: isAdminUser(identity.id),
    mode: 'prod',
  };
}

async function loadPlayerSave(userId: number): Promise<{
  state: Record<string, unknown>;
  coins: unknown[];
  updated_at: string;
} | null> {
  const { data, error } = await db
    .from('saves')
    .select('state, coins, updated_at')
    .eq('user_id', userId)
    .maybeSingle();
  if (error || !data || !data.state || typeof data.state !== 'object' || Array.isArray(data.state)) {
    return null;
  }
  return {
    state: data.state as Record<string, unknown>,
    coins: Array.isArray(data.coins) ? data.coins : [],
    updated_at: typeof data.updated_at === 'string' ? data.updated_at : new Date().toISOString(),
  };
}

async function hashWebPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: WEB_PBKDF2_ITERATIONS },
    key,
    256
  );
  return `pbkdf2_sha256$${WEB_PBKDF2_ITERATIONS}$${bytesToHex(salt)}$${bytesToHex(new Uint8Array(bits))}`;
}

async function verifyWebPassword(password: string, storedHash: string): Promise<boolean> {
  if (!password || !storedHash) return false;
  const parts = storedHash.split('$');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2_sha256') return false;
  const iterations = Number(parts[1]);
  if (!Number.isFinite(iterations) || iterations < 10_000 || iterations > 1_000_000) return false;
  const salt = hexToBytes(parts[2]);
  const expected = hexToBytes(parts[3]);
  if (!salt || !expected || salt.length < 8 || expected.length !== 32) return false;
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
    key,
    256
  );
  return constantTimeEqual(new Uint8Array(bits), expected);
}

const EMAIL_OTP_TTL_MS = 10 * 60_000;
const EMAIL_OTP_COOLDOWN_MS = 60_000;
const EMAIL_OTP_MAX_ATTEMPTS = 5;

function normalizeLoginIdentifier(raw: unknown): { kind: 'email' | 'nickname'; value: string } | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .trim();
  if (!trimmed || trimmed.length > 120) return null;
  if (trimmed.includes('@')) {
    const email = normalizeWebEmail(trimmed);
    return isValidWebEmail(email) ? { kind: 'email', value: email } : null;
  }
  const nick = trimmed.replace(/\s+/g, ' ');
  if (nick.length < 3 || nick.length > 24) return null;
  return { kind: 'nickname', value: nick };
}

function normalizeEmailOtpCode(raw: unknown): string {
  if (typeof raw !== 'string' && typeof raw !== 'number') return '';
  return String(raw).replace(/\D/g, '').slice(0, 6);
}

function isValidEmailOtpCode(code: string): boolean {
  return /^\d{6}$/.test(code);
}

function generateEmailOtpCode(): string {
  const maxUnbiased = 4_294_000_000;
  const buf = new Uint32Array(1);
  let val = 0;
  do {
    crypto.getRandomValues(buf);
    val = buf[0];
  } while (val >= maxUnbiased);
  return String(val % 1_000_000).padStart(6, '0');
}

async function hashEmailOtpCode(email: string, code: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const saltHex = bytesToHex(salt);
  const payload = encoder.encode(`otp_v1:${normalizeWebEmail(email)}:${saltHex}:${code}`);
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', payload));
  return `otp_sha256$${saltHex}$${bytesToHex(digest)}`;
}

async function verifyEmailOtpCode(
  email: string,
  code: string,
  storedHash: string
): Promise<boolean> {
  if (!isValidEmailOtpCode(code) || !storedHash) return false;
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'otp_sha256') return false;
  const saltHex = parts[1];
  const expected = hexToBytes(parts[2]);
  if (!saltHex || saltHex.length < 16 || !expected || expected.length !== 32) return false;
  const payload = encoder.encode(`otp_v1:${normalizeWebEmail(email)}:${saltHex}:${code}`);
  const actual = new Uint8Array(await crypto.subtle.digest('SHA-256', payload));
  return constantTimeEqual(actual, expected);
}

async function verifyPaddleWebhookSignature(
  signatureHeader: string | null,
  rawBody: string,
  secret: string,
  nowSec = Math.floor(Date.now() / 1000),
  maxToleranceSec = 300
): Promise<boolean> {
  if (!signatureHeader || !secret) return false;
  let tsRaw = '';
  const signatures: string[] = [];
  for (const segment of signatureHeader.split(';')) {
    const trimmed = segment.trim();
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const k = trimmed.slice(0, eq).trim();
    const v = trimmed.slice(eq + 1).trim();
    if (k === 'ts' && !tsRaw) tsRaw = v;
    else if (k === 'h1' && v) signatures.push(v);
  }
  if (!tsRaw || signatures.length === 0 || !/^\d+$/.test(tsRaw)) return false;
  const ts = Number(tsRaw);
  if (!Number.isFinite(ts) || Math.abs(nowSec - ts) > maxToleranceSec) return false;
  const expected = await hmac(encoder.encode(secret), `${tsRaw}:${rawBody}`);
  for (const h1 of signatures) {
    const provided = hexToBytes(h1);
    if (provided && constantTimeEqual(expected, provided)) {
      return true;
    }
  }
  return false;
}

function parsePaddlePriceMap(rawJson: string): Record<string, string> {
  if (!rawJson) return {};
  try {
    const parsed = JSON.parse(rawJson) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'string' && v.trim().startsWith('pri_')) {
        out[k] = v.trim();
      }
    }
    return out;
  } catch {
    return {};
  }
}

function extractPaddleTransactionCredit(
  eventBody: Record<string, unknown>
):
  | {
      kind: 'credit';
      transactionId: string;
      userId: number;
      skuId: string;
      currency: string;
      paidMinorUnits: number | null;
    }
  | { kind: 'ignore' } {
  if (eventBody.event_type !== 'transaction.completed') return { kind: 'ignore' };
  const tx = eventBody.data;
  if (!tx || typeof tx !== 'object' || Array.isArray(tx)) return { kind: 'ignore' };
  const txRec = tx as Record<string, unknown>;
  if (txRec.status !== 'completed') return { kind: 'ignore' };
  const transactionId = typeof txRec.id === 'string' ? txRec.id.trim() : '';
  const custom =
    txRec.custom_data && typeof txRec.custom_data === 'object' && !Array.isArray(txRec.custom_data)
      ? (txRec.custom_data as Record<string, unknown>)
      : {};
  const skuId = typeof custom.skuId === 'string' ? custom.skuId.trim() : '';
  const userId = Number(custom.userId);
  if (!transactionId || !skuId || !Number.isSafeInteger(userId) || userId <= 0) {
    return { kind: 'ignore' };
  }
  const currency = typeof txRec.currency_code === 'string' ? txRec.currency_code.trim().toUpperCase() : 'USD';
  const details =
    txRec.details && typeof txRec.details === 'object' && !Array.isArray(txRec.details)
      ? (txRec.details as Record<string, unknown>)
      : null;
  const totals =
    details?.totals && typeof details.totals === 'object' && !Array.isArray(details.totals)
      ? (details.totals as Record<string, unknown>)
      : null;
  const rawAmt = totals?.subtotal ?? totals?.total ?? null;
  const paidNum = rawAmt !== null && rawAmt !== undefined ? Number(rawAmt) : NaN;
  const paidMinorUnits = Number.isFinite(paidNum) ? Math.round(paidNum) : null;
  return { kind: 'credit', transactionId, userId, skuId, currency, paidMinorUnits };
}

function resolveAction(url: URL): string {
  const fromQuery = url.searchParams.get('action');
  if (fromQuery) return fromQuery.replace(/^\/+|\/+$/g, '');
  const parts = url.pathname.split('/').filter(Boolean);
  const fnIdx = parts.lastIndexOf('game-api');
  if (fnIdx >= 0 && fnIdx + 1 < parts.length) {
    return parts.slice(fnIdx + 1).join('/');
  }
  return parts.at(-1) || '';
}

async function callTelegramApi(method: string, payload: Record<string, unknown>): Promise<Record<string, unknown> | null> {
  if (!botToken) return null;
  const res = await fetch(`https://api.telegram.org/bot${botToken}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  if (!res.ok || !data?.ok) return null;
  return data;
}

// --- Real Player-to-Player (P2P) Exchange Helpers ---------------------------
const P2P_ALLOWED_METHODS = new Set([
  'СБП / Карта',
  'Тинькофф / Сбер',
  'USDT TRC-20',
  'Наличные / Курьер',
  'TON Wallet',
]);

const P2P_MIN_DEALS_FOR_RATING = 5;
const P2P_NEWBIE_MAX_DEAL_USD = 150;
const P2P_DEAL_WINDOW_MS = 2 * 60 * 60 * 1000;
const P2P_MAX_OPEN_ORDERS = 3;
const P2P_SCAM_STRIKE_PENALTY_PCT = 15;
const P2P_SCAM_FINE_RATE = 0.15;
const P2P_MIN_SCAM_FINE_USD = 15;
const P2P_COMPLETION_WEIGHT = 0.65;
const P2P_SPEED_WEIGHT = 0.35;
const P2P_DEFAULT_AUTO_SLEEP_MIN = 120;
const P2P_CARRYOVER_MIN_RATING_PCT = 75;

function getCurrentP2PSeasonWindow(nowMs = Date.now()): { seasonNumber: number; seasonStartIso: string } {
  const seasonLengthMs = 21 * 86_400_000;
  const epochMs = Date.UTC(2026, 10, 16, 0, 0, 0);
  const elapsed = Math.max(0, nowMs - epochMs);
  const seasonNumber = Math.floor(elapsed / seasonLengthMs) + 1;
  const seasonStartMs = epochMs + (seasonNumber - 1) * seasonLengthMs;
  return {
    seasonNumber,
    seasonStartIso: new Date(seasonStartMs).toISOString(),
  };
}

function getP2PSpeedScorePct(avgResponseSec: number): number {
  const sec = Math.max(0, Number(avgResponseSec) || 0);
  if (sec <= 5 * 60) return 100;
  if (sec <= 15 * 60) return 95;
  if (sec <= 30 * 60) return 90;
  if (sec <= 60 * 60) return 80;
  if (sec <= 90 * 60) return 70;
  if (sec <= 120 * 60) return 55;
  return 40;
}

function sanitizeP2PAutoSleepMin(raw: unknown): number {
  const n = Math.round(Number(raw));
  if (!Number.isFinite(n) || n < 0) return P2P_DEFAULT_AUTO_SLEEP_MIN;
  if (n === 0) return 0;
  return Math.max(15, Math.min(720, n));
}

function isP2PMakerSleeping(
  lastActiveMs: number,
  autoSleepMin: number,
  manualOffline: boolean,
  nowMs = Date.now()
): boolean {
  if (manualOffline) return true;
  const mins = sanitizeP2PAutoSleepMin(autoSleepMin);
  if (mins <= 0) return false;
  if (!Number.isFinite(lastActiveMs) || lastActiveMs <= 0) return false;
  return nowMs - lastActiveMs > mins * 60_000;
}

interface ServerP2PTrustProfile {
  tier: 'newbie' | 'elite' | 'trusted' | 'standard' | 'shaky' | 'scammer';
  maxDealUsd: number;
  maxDealsPerDay: number;
  p2pFeeRate: number;
}

function getServerP2PTrustProfile(trust: {
  ratingPct: number | null;
  ratedDeals: number;
  scamStrikes: number;
  prevSeasonRatingPct?: number | null;
}): ServerP2PTrustProfile {
  const strikes = Math.max(0, Math.floor(Number(trust.scamStrikes) || 0));
  const rated = Math.max(0, Math.floor(Number(trust.ratedDeals) || 0));
  const rating =
    trust.ratingPct === null || trust.ratingPct === undefined || !Number.isFinite(Number(trust.ratingPct))
      ? null
      : Math.max(0, Math.min(100, Number(trust.ratingPct)));

  if (strikes >= 2 && (rating === null || rating < 50)) {
    return { tier: 'scammer', maxDealUsd: 75, maxDealsPerDay: 2, p2pFeeRate: 0.045 };
  }
  if (rated < P2P_MIN_DEALS_FOR_RATING || rating === null) {
    if (
      trust.prevSeasonRatingPct !== null &&
      trust.prevSeasonRatingPct !== undefined &&
      Number(trust.prevSeasonRatingPct) >= P2P_CARRYOVER_MIN_RATING_PCT
    ) {
      return { tier: 'newbie', maxDealUsd: 1_200, maxDealsPerDay: 7, p2pFeeRate: 0.012 };
    }
    return { tier: 'newbie', maxDealUsd: P2P_NEWBIE_MAX_DEAL_USD, maxDealsPerDay: 4, p2pFeeRate: 0.015 };
  }
  if (rating >= 98) return { tier: 'elite', maxDealUsd: 10_000, maxDealsPerDay: 15, p2pFeeRate: 0.004 };
  if (rating >= 90) return { tier: 'trusted', maxDealUsd: 3_500, maxDealsPerDay: 10, p2pFeeRate: 0.008 };
  if (rating >= 75) return { tier: 'standard', maxDealUsd: 1_200, maxDealsPerDay: 7, p2pFeeRate: 0.012 };
  if (rating >= 50) return { tier: 'shaky', maxDealUsd: 350, maxDealsPerDay: 4, p2pFeeRate: 0.025 };
  return { tier: 'scammer', maxDealUsd: 75, maxDealsPerDay: 2, p2pFeeRate: 0.045 };
}

function getP2PUtcDateKey(nowMs = Date.now()): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

function getPlayerDealsToday(
  row: { p2p_deals_today?: unknown; p2p_deals_date?: unknown } | null | undefined,
  todayKey: string
): number {
  if (!row || String(row.p2p_deals_date || '') !== todayKey) return 0;
  return Math.max(0, Math.floor(Number(row.p2p_deals_today) || 0));
}

async function bumpPlayerP2PDealsToday(targetUserId: number, todayKey: string): Promise<number> {
  const { data: row } = await db
    .from('players')
    .select('p2p_deals_today, p2p_deals_date')
    .eq('user_id', targetUserId)
    .maybeSingle();
  const nextCount = getPlayerDealsToday(row, todayKey) + 1;
  await db
    .from('players')
    .update({ p2p_deals_today: nextCount, p2p_deals_date: todayKey })
    .eq('user_id', targetUserId);
  return nextCount;
}

interface EfFcmServiceAccount {
  project_id: string;
  client_email: string;
  private_key: string;
}

let efCachedFcmAccount: EfFcmServiceAccount | null | undefined;
let efCachedFcmToken: { token: string; expiresAt: number } | null = null;

function getEfFcmServiceAccount(): EfFcmServiceAccount | null {
  if (efCachedFcmAccount !== undefined) return efCachedFcmAccount;
  if (!fcmServiceAccountRaw) {
    efCachedFcmAccount = null;
    return null;
  }
  try {
    const parsed = JSON.parse(fcmServiceAccountRaw) as Partial<EfFcmServiceAccount>;
    if (
      typeof parsed.project_id === 'string' &&
      typeof parsed.client_email === 'string' &&
      typeof parsed.private_key === 'string' &&
      parsed.project_id &&
      parsed.client_email &&
      parsed.private_key.includes('PRIVATE KEY')
    ) {
      efCachedFcmAccount = {
        project_id: parsed.project_id,
        client_email: parsed.client_email,
        private_key: parsed.private_key.replace(/\\n/g, '\n'),
      };
      return efCachedFcmAccount;
    }
  } catch {
    // ignore malformed FCM JSON
  }
  efCachedFcmAccount = null;
  return null;
}

function efBase64UrlEncode(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function efPemToArrayBuffer(pem: string): ArrayBuffer {
  const b64 = pem
    .replace(/-----BEGIN [^-]+-----/g, '')
    .replace(/-----END [^-]+-----/g, '')
    .replace(/\s+/g, '');
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out.buffer;
}

async function getEfFcmAccessToken(sa: EfFcmServiceAccount): Promise<string | null> {
  const now = Date.now();
  if (efCachedFcmToken && efCachedFcmToken.expiresAt - 60_000 > now) {
    return efCachedFcmToken.token;
  }
  try {
    const nowSec = Math.floor(now / 1000);
    const header = efBase64UrlEncode(encoder.encode(JSON.stringify({ alg: 'RS256', typ: 'JWT' })));
    const claim = efBase64UrlEncode(
      encoder.encode(
        JSON.stringify({
          iss: sa.client_email,
          scope: 'https://www.googleapis.com/auth/firebase.messaging',
          aud: 'https://oauth2.googleapis.com/token',
          iat: nowSec,
          exp: nowSec + 3500,
        })
      )
    );
    const unsigned = `${header}.${claim}`;
    const key = await crypto.subtle.importKey(
      'pkcs8',
      efPemToArrayBuffer(sa.private_key),
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['sign']
    );
    const sig = new Uint8Array(
      await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, encoder.encode(unsigned))
    );
    const jwt = `${unsigned}.${efBase64UrlEncode(sig)}`;
    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      signal: AbortSignal.timeout(6_000),
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion: jwt,
      }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { access_token?: string; expires_in?: number };
    if (!data.access_token) return null;
    efCachedFcmToken = {
      token: data.access_token,
      expiresAt: now + Math.max(300, Number(data.expires_in) || 3500) * 1000,
    };
    return data.access_token;
  } catch {
    return null;
  }
}

function inferEfNotificationMeta(text: string): { category: string; title: string } {
  const lower = text.toLowerCase();
  if (lower.includes('p2p') || lower.includes('сделк') || lower.includes('ордер')) {
    return { category: 'p2p', title: 'CryptoHobo · P2P сделка' };
  }
  if (lower.includes('клан') || lower.includes('приглаш')) {
    return { category: 'clan', title: 'CryptoHobo · Клан' };
  }
  if (lower.includes('мафи') || lower.includes('морск') || lower.includes('гонк')) {
    return { category: 'minigame', title: 'CryptoHobo · Мини-игры' };
  }
  if (lower.includes('личн') || lower.includes('сообщен')) {
    return { category: 'dm', title: 'CryptoHobo · Сообщение' };
  }
  return { category: 'general', title: 'CryptoHobo' };
}

async function sendEfFcmPushToPlayer(
  targetUserId: number,
  title: string,
  body: string,
  category: string
): Promise<boolean> {
  const sa = getEfFcmServiceAccount();
  if (!sa) return false;
  try {
    const { data: tokenRows } = await db
      .from('player_device_tokens')
      .select('token')
      .eq('user_id', targetUserId)
      .order('updated_at', { ascending: false })
      .limit(5);
    if (!Array.isArray(tokenRows) || tokenRows.length === 0) return false;
    const accessToken = await getEfFcmAccessToken(sa);
    if (!accessToken) return false;
    let deliveredAny = false;
    for (const row of tokenRows) {
      const token = typeof row.token === 'string' ? row.token : '';
      if (!token) continue;
      const fcmRes = await fetch(
        `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(sa.project_id)}/messages:send`,
        {
          method: 'POST',
          signal: AbortSignal.timeout(6_000),
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({
            message: {
              token,
              notification: { title: title.slice(0, 80), body: body.slice(0, 240) },
              android: {
                priority: 'HIGH',
                notification: { channel_id: 'gameplay_alerts' },
              },
              data: { category },
            },
          }),
        }
      );
      if (fcmRes.ok) {
        deliveredAny = true;
      } else if (fcmRes.status === 404 || fcmRes.status === 410) {
        await db.from('player_device_tokens').delete().eq('token', token);
      }
    }
    return deliveredAny;
  } catch {
    return false;
  }
}

const efNotifyEventCooldowns = new Map<string, number>();

async function notifyPlayerViaTelegramBot(
  targetUserId: number,
  text: string,
  buttonLabel = '🤝 Открыть игру',
  options?: { category?: string; title?: string }
): Promise<void> {
  if (!Number.isSafeInteger(targetUserId) || targetUserId <= 0) return;
  const cleanBody = String(text || '').trim().slice(0, 900);
  if (!cleanBody) return;
  try {
    const { data: pref } = await db
      .from('players')
      .select('tg_notifications_enabled')
      .eq('user_id', targetUserId)
      .maybeSingle();
    if (pref && pref.tg_notifications_enabled === false) return;
  } catch {
    // Column may not exist prior to migration 0014; proceed gracefully
  }

  const inferred = inferEfNotificationMeta(cleanBody);
  const category = options?.category || inferred.category;
  const title = (options?.title || inferred.title).slice(0, 80);

  // 1. Always enqueue into player_notifications + optional FCM push for APK/Web users
  try {
    const fcmDelivered = await sendEfFcmPushToPlayer(targetUserId, title, cleanBody, category);
    await db.from('player_notifications').insert({
      user_id: targetUserId,
      category,
      title,
      body: cleanBody,
      delivered_at: fcmDelivered ? new Date().toISOString() : null,
    });
  } catch {
    // Graceful no-op prior to migration 0021
  }

  // 2. Telegram Bot delivery for real Telegram accounts (< 9T web account ID range)
  if (!botToken || targetUserId >= 9_000_000_000_000) return;
  const launchUrl = miniAppUrl || allowedOrigins[0] || '';
  const payload: Record<string, unknown> = {
    chat_id: targetUserId,
    text: cleanBody,
  };
  if (launchUrl && launchUrl.startsWith('https://')) {
    payload.reply_markup = {
      inline_keyboard: [[{ text: buttonLabel, web_app: { url: launchUrl } }]],
    };
  }
  await callTelegramApi('sendMessage', payload).catch(() => null);
}

const efErrorAlertCooldowns = new Map<string, number>();

function isClientAbortError(err: unknown, request?: Request): boolean {
  if (request?.signal?.aborted) return true;
  if (!err || typeof err !== 'object') {
    const msg = String(err || '');
    return /connection was closed|client closed|aborted|broken pipe|ECONNRESET|ECONNABORTED|socket hang up/i.test(msg);
  }
  const e = err as { name?: unknown; message?: unknown; code?: unknown };
  const name = typeof e.name === 'string' ? e.name : '';
  const msg = typeof e.message === 'string' ? e.message : '';
  const code = typeof e.code === 'string' ? e.code : '';
  if (name === 'AbortError' || code === 'ECONNRESET' || code === 'ECONNABORTED' || code === 'EPIPE') {
    return true;
  }
  return /connection was closed|client closed|aborted|broken pipe|ECONNRESET|ECONNABORTED|socket hang up/i.test(msg);
}

async function notifyAdminsServerError(routeLabel: string, err: unknown): Promise<void> {
  if (isClientAbortError(err)) return;
  if (!botToken || adminUserIds.size === 0) return;
  const rawMsg = err instanceof Error ? `${err.name}: ${err.message}` : String(err || 'unknown_error');
  const safeMsg = rawMsg.replace(/[\r\n\t]+/g, ' ').trim().slice(0, 240);
  const sig = `${routeLabel}:${safeMsg.slice(0, 60)}`;
  const nowMs = Date.now();
  const prevAt = efErrorAlertCooldowns.get(sig) || 0;
  if (nowMs - prevAt < 5 * 60_000) return;
  if (efErrorAlertCooldowns.size > 200) {
    const cutoff = nowMs - 10 * 60_000;
    for (const [k, ts] of efErrorAlertCooldowns.entries()) {
      if (ts < cutoff) efErrorAlertCooldowns.delete(k);
    }
  }
  efErrorAlertCooldowns.set(sig, nowMs);
  const alertText =
    `🚨 [EU 500 ALERT]\n` +
    `Route: ${routeLabel.slice(0, 100)}\n` +
    `Error: ${safeMsg}\n` +
    `UTC: ${new Date(nowMs).toISOString().slice(0, 19)}Z`;
  const tgAdmins = Array.from(adminUserIds).filter((aid) => aid > 0 && aid < 9_000_000_000_000);
  if (tgAdmins.length === 0) return;
  await Promise.allSettled(
    tgAdmins.map((aid) =>
      callTelegramApi('sendMessage', { chat_id: aid, text: alertText.slice(0, 900) })
    )
  ).catch(() => null);
}

async function runEfOfflineRetentionSweep(nowMs = Date.now()): Promise<{
  ok: true;
  streakSent: number;
  energySent: number;
  seasonSent: number;
  totalSent: number;
}> {
  const curSeason = Math.floor(Math.max(0, nowMs - SEASON_EPOCH_MS) / (SEASON_DAYS * 86_400_000)) + 1;
  const nextSeasonStartMs = SEASON_EPOCH_MS + curSeason * SEASON_DAYS * 86_400_000;
  const msLeftInSeason = nextSeasonStartMs - nowMs;
  const isSeasonFinal24h = msLeftInSeason > 0 && msLeftInSeason <= 24 * 3_600_000;

  const isoMinus = (ms: number) => new Date(nowMs - ms).toISOString();
  const recentCutoff48h = isoMinus(48 * 3_600_000);
  const recentCutoff24h = isoMinus(24 * 3_600_000);
  const recentCutoff22h = isoMinus(22 * 3_600_000);

  const { data: recentNotifs } = await db
    .from('player_notifications')
    .select('user_id, category, created_at')
    .in('category', ['retention_streak', 'retention_energy', 'retention_season'])
    .gte('created_at', recentCutoff48h)
    .limit(5000);

  const sentStreakRecently = new Set<number>();
  const sentEnergyRecently = new Set<number>();
  const sentSeasonRecently = new Set<number>();
  for (const n of recentNotifs || []) {
    const uid = Number(n.user_id);
    if (!Number.isSafeInteger(uid)) continue;
    const cat = String(n.category || '');
    const cAt = String(n.created_at || '');
    if (cat === 'retention_streak' && cAt >= recentCutoff22h) sentStreakRecently.add(uid);
    if (cat === 'retention_energy' && cAt >= recentCutoff24h) sentEnergyRecently.add(uid);
    if (cat === 'retention_season') sentSeasonRecently.add(uid);
  }

  let streakSent = 0;
  let energySent = 0;
  let seasonSent = 0;

  // Fetch offline candidates (6h..28h idle) in one query
  const { data: offlinePlayers } = await db
    .from('players')
    .select('user_id, updated_at, tg_notifications_enabled')
    .eq('is_banned', false)
    .lte('updated_at', isoMinus(6 * 3_600_000))
    .gte('updated_at', isoMinus(28 * 3_600_000))
    .order('updated_at', { ascending: true })
    .limit(400);

  const eligibleOffline = (offlinePlayers || []).filter(
    (p: Record<string, unknown>) => p.tg_notifications_enabled !== false
  );
  const offlineIds = eligibleOffline
    .map((p: Record<string, unknown>) => Number(p.user_id))
    .filter((id: number) => Number.isSafeInteger(id) && id > 0);

  const saveByUid = new Map<number, Record<string, unknown>>();
  if (offlineIds.length > 0) {
    const { data: saveRows } = await db
      .from('saves')
      .select('user_id, state')
      .in('user_id', offlineIds);
    for (const s of saveRows || []) {
      const uid = Number(s.user_id);
      const st = acObj(s.state);
      if (Number.isSafeInteger(uid) && st) saveByUid.set(uid, st);
    }
  }

  for (const p of eligibleOffline) {
    const uid = Number(p.user_id);
    const updatedMs = Date.parse(String(p.updated_at || ''));
    if (!Number.isSafeInteger(uid) || !Number.isFinite(updatedMs)) continue;
    const idleMs = nowMs - updatedMs;
    const st = saveByUid.get(uid);
    if (!st) continue;

    // 1) Streak at risk (16..28h offline, loginStreak >= 1)
    const streakDays = Math.trunc(Number(st.loginStreak ?? st.dailyStreak) || 0);
    if (
      streakSent < 60 &&
      idleMs >= 16 * 3_600_000 &&
      idleMs <= 28 * 3_600_000 &&
      streakDays >= 1 &&
      !sentStreakRecently.has(uid)
    ) {
      await notifyPlayerViaTelegramBot(
        uid,
        `🔥 Твой стрик (${streakDays} дн.) скоро сгорит! Зайди в CryptoHobo забрать ежедневную награду и сохранить серию.`,
        '🔥 Забрать награду дня',
        { category: 'retention_streak', title: '🔥 Стрик скоро сгорит' }
      );
      sentStreakRecently.add(uid);
      streakSent += 1;
      continue;
    }

    // 2) Full energy recovered (6..20h offline, saved focus < 70)
    const savedEnergy = Number(st.focus ?? st.energy);
    if (
      energySent < 60 &&
      idleMs >= 6 * 3_600_000 &&
      idleMs <= 20 * 3_600_000 &&
      Number.isFinite(savedEnergy) &&
      savedEnergy < 70 &&
      !sentEnergyRecently.has(uid)
    ) {
      await notifyPlayerViaTelegramBot(
        uid,
        '⚡ Энергия и фокус полностью восстановились до 100%! Залетай на биржу CryptoHobo, рынок движется.',
        '📈 Открыть биржу',
        { category: 'retention_energy', title: '⚡ Энергия 100%' }
      );
      sentEnergyRecently.add(uid);
      energySent += 1;
    }
  }

  // 3) Season ending within 24 hours
  if (isSeasonFinal24h) {
    const { data: seasonRows } = await db
      .from('players')
      .select('user_id, tg_notifications_enabled')
      .eq('is_banned', false)
      .eq('season_number', curSeason)
      .gt('season_points', 0)
      .order('season_points', { ascending: false })
      .limit(120);

    for (const row of seasonRows || []) {
      if (seasonSent >= 80) break;
      if (row.tg_notifications_enabled === false) continue;
      const uid = Number(row.user_id);
      if (!Number.isSafeInteger(uid) || uid <= 0 || sentSeasonRecently.has(uid)) continue;
      await notifyPlayerViaTelegramBot(
        uid,
        `🏆 До конца Сезона #${curSeason} осталось меньше 24 часов! Успей подняться в рейтинге и забрать награды пропуска.`,
        '🏆 Открыть рейтинг',
        { category: 'retention_season', title: `🏆 Финал Сезона #${curSeason}` }
      );
      sentSeasonRecently.add(uid);
      seasonSent += 1;
    }
  }

  return {
    ok: true,
    streakSent,
    energySent,
    seasonSent,
    totalSent: streakSent + energySent + seasonSent,
  };
}

async function efIncrementPlayerMinigameStat(
  targetUserId: number,
  game: 'mafia' | 'battleship',
  won: boolean
): Promise<void> {
  if (!Number.isSafeInteger(targetUserId) || targetUserId <= 0) return;
  const gamesCol = game === 'mafia' ? 'mafia_games' : 'battleship_games';
  const winsCol = game === 'mafia' ? 'mafia_wins' : 'battleship_wins';
  try {
    const { data } = await db
      .from('players')
      .select(`${gamesCol}, ${winsCol}`)
      .eq('user_id', targetUserId)
      .maybeSingle();
    if (!data) return;
    const rec = data as Record<string, unknown>;
    const nextGames = Math.max(0, Math.trunc(Number(rec[gamesCol]) || 0)) + 1;
    const nextWins = Math.max(0, Math.trunc(Number(rec[winsCol]) || 0)) + (won ? 1 : 0);
    await db
      .from('players')
      .update({ [gamesCol]: nextGames, [winsCol]: nextWins })
      .eq('user_id', targetUserId);
  } catch {
    // Graceful no-op before migration 0014
  }
}

const SUPPORT_COOLDOWN_MS = 180_000;
const SUPPORT_VALID_CATEGORIES = new Set(['bug', 'idea', 'partner', 'report']);
const SUPPORT_VALID_STATUSES = new Set(['new', 'in_progress', 'resolved', 'closed']);
const SUPPORT_META_MAP: Record<
  string,
  { icon: string; label: string; subjectTag: string; plusTag: string }
> = {
  bug: { icon: '🐞', label: 'Баг / Абуз', subjectTag: 'Баг/Абуз', plusTag: 'bug' },
  idea: { icon: '💡', label: 'Предложения по улучшению игры', subjectTag: 'Улучшение', plusTag: 'idea' },
  partner: { icon: '🤝', label: 'Предложения по сотрудничеству', subjectTag: 'Сотрудничество', plusTag: 'partner' },
  report: { icon: '🚨', label: 'Жалоба на игрока', subjectTag: 'Жалоба', plusTag: 'report' },
};

function buildSupportPlusEmail(baseEmail: string, plusTag: string): string {
  const trimmed = baseEmail.trim();
  const atIdx = trimmed.lastIndexOf('@');
  if (atIdx <= 0 || atIdx >= trimmed.length - 1) {
    return `novellvisual+${plusTag}@gmail.com`;
  }
  const rawLocal = trimmed.slice(0, atIdx).split('+')[0] || 'novellvisual';
  const domain = trimmed.slice(atIdx + 1) || 'gmail.com';
  return `${rawLocal}+${plusTag}@${domain}`;
}

function escapeSupportHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeSupportText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/\r\n/g, '\n')
    .replace(/\n{4,}/g, '\n\n\n')
    .trim()
    .slice(0, maxLen);
}

function isSafeHttpsUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      !host ||
      host === 'localhost' ||
      host.endsWith('.localhost') ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host === '[::1]' ||
      /^127\./.test(host) ||
      /^10\./.test(host) ||
      /^0\./.test(host) ||
      /^169\.254\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function mapSupportTicketRow(r: Record<string, unknown>) {
  return {
    id: Number(r.id),
    userId: String(r.user_id || ''),
    username: String(r.username || ''),
    displayName: String(r.display_name || 'CryptoBum'),
    category: String(r.category || 'bug'),
    message: String(r.message || ''),
    playerDay: Number(r.player_day || 1),
    playerBalance: Number(r.player_balance || 0),
    playerNetWorth: Number(r.player_net_worth || 0),
    status: String(r.status || 'new'),
    adminNote: String(r.admin_note || ''),
    emailSent: Boolean(r.email_sent),
    emailTarget: String(r.email_target || ''),
    emailError: String(r.email_error || ''),
    createdAt: String(r.created_at || ''),
    updatedAt: String(r.updated_at || ''),
  };
}

async function deliverSupportTicketAlerts(params: {
  ticketId: number;
  userId: number;
  username: string;
  displayName: string;
  category: string;
  message: string;
  playerDay: number;
  playerBalance: number;
  playerNetWorth: number;
  emailTarget: string;
}): Promise<{ emailSent: boolean; emailError: string }> {
  const meta = SUPPORT_META_MAP[params.category] || SUPPORT_META_MAP.bug;
  const authorLabel = params.username ? `@${params.username}` : params.displayName || 'Игрок';
  const subject = `[CryptoHobo · ${meta.subjectTag}] от ${authorLabel} (ID ${params.userId})`;
  const netWorthFmt = `$${Math.round(params.playerNetWorth).toLocaleString('en-US')}`;
  const balFmt = `$${Math.round(params.playerBalance).toLocaleString('en-US')}`;

  const plainBody = [
    `Тикет #${params.ticketId} · ${meta.icon} ${meta.label}`,
    `----------------------------------------`,
    `Игрок: ${params.displayName}${params.username ? ` (@${params.username})` : ''}`,
    `Telegram ID: ${params.userId}`,
    `День: ${params.playerDay} | Капитал: ${netWorthFmt} | Баланс: ${balFmt}`,
    `Почта назначения: ${params.emailTarget}`,
    `----------------------------------------`,
    `Обращение:`,
    params.message,
  ].join('\n');

  const htmlBody = `
    <div style="font-family:Inter,Arial,sans-serif;background:#0b101b;color:#e2e8f0;padding:20px;border-radius:12px;max-width:620px;">
      <div style="font-size:13px;color:#fbbf24;font-weight:700;margin-bottom:6px;">
        ${escapeSupportHtml(meta.icon)} Тикет #${params.ticketId} · ${escapeSupportHtml(meta.label)}
      </div>
      <h2 style="margin:0 0 12px 0;font-size:18px;color:#ffffff;">
        ${escapeSupportHtml(subject)}
      </h2>
      <div style="background:#111827;border:1px solid #1e293b;border-radius:10px;padding:12px;font-size:13px;line-height:1.6;margin-bottom:14px;">
        <div><strong>Игрок:</strong> ${escapeSupportHtml(params.displayName)}${params.username ? ` (@${escapeSupportHtml(params.username)})` : ''}</div>
        <div><strong>Telegram ID:</strong> ${params.userId}</div>
        <div><strong>Прогресс:</strong> День ${params.playerDay} · Капитал ${escapeSupportHtml(netWorthFmt)} · Баланс ${escapeSupportHtml(balFmt)}</div>
      </div>
      <div style="background:#0f172a;border:1px solid #334155;border-radius:10px;padding:14px;font-size:14px;line-height:1.55;white-space:pre-wrap;color:#f8fafc;">${escapeSupportHtml(params.message)}</div>
    </div>
  `.trim();

  // Notify admins via Telegram Bot DM (fire-and-forget safe)
  if (botToken && adminUserIds.size > 0) {
    const tgText = [
      `${meta.icon} Новый тикет #${params.ticketId} [${meta.subjectTag}]`,
      `От: ${params.displayName}${params.username ? ` (@${params.username})` : ''} · ID ${params.userId}`,
      `День ${params.playerDay} · Капитал ${netWorthFmt}`,
      ``,
      params.message.slice(0, 600),
    ].join('\n');
    await Promise.all(
      Array.from(adminUserIds).map((adminId) =>
        callTelegramApi('sendMessage', {
          chat_id: adminId,
          text: tgText.slice(0, 950),
        }).catch(() => null)
      )
    );
  }

  let emailSent = false;
  let emailError = '';

  if (resendApiKey) {
    try {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        signal: AbortSignal.timeout(6500),
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${resendApiKey}`,
        },
        body: JSON.stringify({
          from: supportEmailFrom,
          to: [params.emailTarget],
          subject,
          text: plainBody,
          html: htmlBody,
        }),
      });
      if (res.ok) {
        emailSent = true;
      } else {
        const errTxt = await res.text().catch(() => '');
        emailError = `resend_${res.status}:${errTxt.slice(0, 140)}`;
      }
    } catch (e) {
      emailError = `resend_err:${String(e).slice(0, 120)}`;
    }
  } else if (supportWebhookUrl) {
    if (!isSafeHttpsUrl(supportWebhookUrl)) {
      emailError = 'unsafe_webhook_url';
    } else {
      try {
        const res = await fetch(supportWebhookUrl, {
          method: 'POST',
          signal: AbortSignal.timeout(6500),
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            secret: supportWebhookSecret,
            to: params.emailTarget,
            plusTag: meta.plusTag,
            subjectTag: meta.subjectTag,
            subject,
            text: plainBody,
            html: htmlBody,
            ticketId: params.ticketId,
            category: params.category,
            userId: params.userId,
            username: params.username,
            displayName: params.displayName,
            playerDay: params.playerDay,
            playerNetWorth: params.playerNetWorth,
            playerBalance: params.playerBalance,
          }),
        });
        if (res.ok) {
          emailSent = true;
        } else {
          emailError = `webhook_${res.status}`;
        }
      } catch (e) {
        emailError = `webhook_err:${String(e).slice(0, 120)}`;
      }
    }
  } else {
    emailError = 'mail_provider_not_configured';
  }

  return { emailSent, emailError };
}

async function recomputePlayerP2PTrust(targetUserId: number): Promise<{
  ratingPct: number | null;
  ratedDeals: number;
  scamStrikes: number;
  completionPct: number | null;
  avgResponseSec: number | null;
  speedPct: number | null;
  seasonNumber: number;
  prevSeasonRatingPct: number | null;
  likesCount: number;
  dislikesCount: number;
}> {
  const { seasonNumber, seasonStartIso } = getCurrentP2PSeasonWindow();
  const [{ data: playerRow }, { data: deals }, { data: reviews }] = await Promise.all([
    db
      .from('players')
      .select('p2p_trust_score, p2p_trust_season, p2p_prev_season_rating')
      .eq('user_id', targetUserId)
      .maybeSingle(),
    db
      .from('p2p_deals')
      .select('maker_user_id, taker_user_id, status, created_at, payer_marked_paid_at, settled_at, expired_fault')
      .or(`maker_user_id.eq.${targetUserId},taker_user_id.eq.${targetUserId}`)
      .gte('created_at', seasonStartIso)
      .in('status', ['completed', 'expired', 'disputed_scam_caught', 'completed_scam'])
      .order('created_at', { ascending: true })
      .limit(500),
    db
      .from('p2p_reviews')
      .select('rating')
      .eq('target_user_id', targetUserId)
      .limit(1000),
  ]);

  const prevStoredSeason = Math.max(0, Math.floor(Number(playerRow?.p2p_trust_season) || 0));
  let prevSeasonRatingPct =
    playerRow?.p2p_prev_season_rating === null || playerRow?.p2p_prev_season_rating === undefined
      ? null
      : Number(playerRow.p2p_prev_season_rating);
  if (prevStoredSeason > 0 && prevStoredSeason < seasonNumber) {
    prevSeasonRatingPct =
      playerRow?.p2p_trust_score === null || playerRow?.p2p_trust_score === undefined
        ? prevSeasonRatingPct
        : Number(playerRow.p2p_trust_score);
  }

  const pairDayCount = new Map<string, number>();
  let totalCounted = 0;
  let completedDeals = 0;
  let scamStrikes = 0;
  const responseSecSamples: number[] = [];

  for (const d of deals || []) {
    const makerId = Number(d.maker_user_id);
    const takerId = Number(d.taker_user_id);
    const isMaker = makerId === targetUserId;
    const isTaker = takerId === targetUserId;
    if (!isMaker && !isTaker) continue;

    const st = String(d.status || '');
    const createdMs = Date.parse(String(d.created_at || '')) || 0;
    const paidMs = d.payer_marked_paid_at ? Date.parse(String(d.payer_marked_paid_at)) || null : null;
    const settledMs = d.settled_at ? Date.parse(String(d.settled_at)) || null : null;
    const counterpartyId = isMaker ? takerId : makerId;
    const pairKey = `${counterpartyId}:${new Date(createdMs).toISOString().slice(0, 10)}`;

    if (st === 'completed') {
      const seenToday = pairDayCount.get(pairKey) || 0;
      if (seenToday >= 2) continue;
      pairDayCount.set(pairKey, seenToday + 1);

      totalCounted += 1;
      completedDeals += 1;

      if (isTaker && paidMs && createdMs) {
        responseSecSamples.push(Math.max(0, Math.min(7200, (paidMs - createdMs) / 1000)));
      } else if (isMaker && settledMs && (paidMs || createdMs)) {
        const startMs = paidMs || createdMs;
        responseSecSamples.push(Math.max(0, Math.min(7200, (settledMs - startMs) / 1000)));
      }
    } else if (st === 'expired') {
      const fault =
        d.expired_fault === 'maker' || d.expired_fault === 'taker'
          ? String(d.expired_fault)
          : paidMs
            ? 'maker'
            : 'taker';
      if ((fault === 'taker' && isTaker) || (fault === 'maker' && isMaker)) {
        totalCounted += 1;
      }
    } else if (st === 'disputed_scam_caught' || st === 'completed_scam') {
      if (isTaker) {
        totalCounted += 1;
        scamStrikes += 1;
      }
    }
  }

  let likesCount = 0;
  let dislikesCount = 0;
  for (const r of reviews || []) {
    const rt = Number(r.rating) || 0;
    if (rt >= 4) likesCount += 1;
    else if (rt <= 2) dislikesCount += 1;
  }

  let completionPct: number | null = null;
  let avgResponseSec: number | null = null;
  let speedPct: number | null = null;
  let ratingPct: number | null = null;

  if (totalCounted > 0) {
    completionPct = Number(((completedDeals / totalCounted) * 100).toFixed(1));
    avgResponseSec =
      responseSecSamples.length > 0
        ? Math.round(responseSecSamples.reduce((a, b) => a + b, 0) / responseSecSamples.length)
        : null;
    speedPct = avgResponseSec !== null ? getP2PSpeedScorePct(avgResponseSec) : 0;
    const baseScore = completionPct * P2P_COMPLETION_WEIGHT + speedPct * P2P_SPEED_WEIGHT;
    const penalized = Math.max(0, Math.min(100, baseScore - scamStrikes * P2P_SCAM_STRIKE_PENALTY_PCT));
    const rounded = Number(penalized.toFixed(1));
    if (scamStrikes >= 2) {
      ratingPct = Math.min(45, rounded);
    } else if (totalCounted >= P2P_MIN_DEALS_FOR_RATING) {
      ratingPct = rounded;
    }
  } else if (scamStrikes >= 2) {
    ratingPct = Math.max(0, 45 - scamStrikes * 10);
  }

  await db
    .from('players')
    .update({
      p2p_trust_score: ratingPct,
      p2p_rated_deals: totalCounted,
      p2p_scam_strikes: scamStrikes,
      p2p_completion_pct: completionPct,
      p2p_avg_response_sec: avgResponseSec,
      p2p_speed_pct: speedPct,
      p2p_trust_season: seasonNumber,
      p2p_prev_season_rating: prevSeasonRatingPct,
      p2p_likes: likesCount,
      p2p_dislikes: dislikesCount,
    })
    .eq('user_id', targetUserId);

  return {
    ratingPct,
    ratedDeals: totalCounted,
    scamStrikes,
    completionPct,
    avgResponseSec,
    speedPct,
    seasonNumber,
    prevSeasonRatingPct,
    likesCount,
    dislikesCount,
  };
}

async function applyP2PSaveMutation(
  targetUserId: number,
  opts: {
    balanceDelta?: number;
    coinDeltas?: Record<string, number>;
    dealsCountDelta?: number;
    requireSufficient?: boolean;
  }
): Promise<
  | {
      ok: true;
      adminRevision: number;
      balance: number;
      holdings: Record<string, number>;
      appliedBalanceDelta: number;
      appliedCoinDeltas: Record<string, number>;
      seasonP2pProfit: number;
    }
  | { ok: false; error: string }
> {
  const { data: saveRow } = await db
    .from('saves')
    .select('state, coins')
    .eq('user_id', targetUserId)
    .maybeSingle();

  const stateObj: Record<string, unknown> =
    saveRow?.state && typeof saveRow.state === 'object' && !Array.isArray(saveRow.state)
      ? { ...(saveRow.state as Record<string, unknown>) }
      : { balance: 100, holdings: {}, stats: { p2pDealsCount: 0 }, dailyStats: { p2pDealsToday: 0 } };

  const prevBal = Math.max(0, Number(stateObj.balance) || 0);
  const balDelta = Number(opts.balanceDelta) || 0;
  if (opts.requireSufficient && balDelta < 0 && prevBal + balDelta < -0.005) {
    return { ok: false, error: 'insufficient_balance' };
  }
  const nextBal = Math.max(0, Number((prevBal + balDelta).toFixed(2)));
  const appliedBalanceDelta = Number((nextBal - prevBal).toFixed(2));

  const prevHoldings: Record<string, number> =
    stateObj.holdings && typeof stateObj.holdings === 'object' && !Array.isArray(stateObj.holdings)
      ? { ...(stateObj.holdings as Record<string, number>) }
      : {};
  const appliedCoinDeltas: Record<string, number> = {};
  for (const [cid, rawDelta] of Object.entries(opts.coinDeltas || {})) {
    if (!AC_VALID_COIN_SET.has(cid)) continue;
    const d = Number(rawDelta) || 0;
    if (d === 0) continue;
    const cur = Math.max(0, Number(prevHoldings[cid]) || 0);
    if (opts.requireSufficient && d < 0 && cur + d < -0.000001) {
      return { ok: false, error: 'insufficient_coins' };
    }
    const nextQty = Math.max(0, Number((cur + d).toFixed(6)));
    prevHoldings[cid] = nextQty;
    appliedCoinDeltas[cid] = Number((nextQty - cur).toFixed(6));
  }

  const prevStats =
    stateObj.stats && typeof stateObj.stats === 'object' && !Array.isArray(stateObj.stats)
      ? { ...(stateObj.stats as Record<string, unknown>) }
      : {};
  const prevDaily =
    stateObj.dailyStats && typeof stateObj.dailyStats === 'object' && !Array.isArray(stateObj.dailyStats)
      ? { ...(stateObj.dailyStats as Record<string, unknown>) }
      : {};
  const dealsDelta = Math.max(0, Math.floor(Number(opts.dealsCountDelta) || 0));
  if (dealsDelta > 0) {
    prevStats.p2pDealsCount = Math.max(0, Math.floor(Number(prevStats.p2pDealsCount) || 0)) + dealsDelta;
    prevDaily.p2pDealsToday = Math.max(0, Math.floor(Number(prevDaily.p2pDealsToday) || 0)) + dealsDelta;
  }

  const coinPriceMap = new Map<string, number>();
  if (Array.isArray(saveRow?.coins)) {
    for (const rawC of saveRow.coins) {
      if (rawC && typeof rawC === 'object') {
        const c = rawC as Record<string, unknown>;
        const cid = String(c.id || '');
        const p = Number(c.price);
        if (AC_VALID_COIN_SET.has(cid) && Number.isFinite(p) && p > 0) {
          coinPriceMap.set(cid, p);
        }
      }
    }
  }
  let p2pNetWorthDelta = appliedBalanceDelta;
  for (const [cid, qtyDelta] of Object.entries(appliedCoinDeltas)) {
    const px = coinPriceMap.get(cid) ?? AC_COIN_BASES[cid] ?? 0;
    p2pNetWorthDelta += qtyDelta * px;
  }
  const prevSeasonP2p = Number.isFinite(Number(stateObj.seasonP2pProfit))
    ? Number(stateObj.seasonP2pProfit)
    : 0;
  const nextSeasonP2p = Number((prevSeasonP2p + p2pNetWorthDelta).toFixed(2));

  const nextAdminRev = Math.max(0, Math.floor(Number(stateObj.adminRevision) || 0)) + 1;
  const nextSaveSeq = Math.max(0, Math.floor(Number(stateObj.saveSeq) || 0)) + 1;
  const nextState: Record<string, unknown> = {
    ...stateObj,
    balance: nextBal,
    holdings: prevHoldings,
    stats: prevStats,
    dailyStats: prevDaily,
    seasonP2pProfit: nextSeasonP2p,
    adminRevision: nextAdminRev,
    saveSeq: nextSaveSeq,
  };

  const nowIso = new Date().toISOString();
  const { error: upsertErr } = await db.from('saves').upsert(
    {
      user_id: targetUserId,
      state: nextState,
      coins: Array.isArray(saveRow?.coins) ? saveRow.coins : [],
      updated_at: nowIso,
    },
    { onConflict: 'user_id' }
  );
  if (upsertErr) throw upsertErr;

  await db
    .from('players')
    .update({ balance: nextBal, updated_at: nowIso })
    .eq('user_id', targetUserId);

  return {
    ok: true,
    adminRevision: nextAdminRev,
    balance: nextBal,
    holdings: prevHoldings,
    appliedBalanceDelta,
    appliedCoinDeltas,
    seasonP2pProfit: nextSeasonP2p,
  };
}

async function expireStaleP2PDealsForUser(uid: number): Promise<void> {
  const nowIso = new Date().toISOString();
  const { data: expiredDeals } = await db
    .from('p2p_deals')
    .select(
      'id, order_id, maker_user_id, taker_user_id, buyer_user_id, seller_user_id, coin_id, qty, usd_total, status, taker_escrow_locked, is_scam_attempt'
    )
    .in('status', ['active', 'paid'])
    .lt('expires_at', nowIso)
    .or(`maker_user_id.eq.${uid},taker_user_id.eq.${uid}`)
    .limit(20);

  for (const deal of expiredDeals || []) {
    const prevStatus = String(deal.status);
    const expiredFault: 'taker' | 'maker' = prevStatus === 'paid' ? 'maker' : 'taker';
    const { data: updated } = await db
      .from('p2p_deals')
      .update({
        status: 'expired',
        expired_fault: expiredFault,
        settled_at: nowIso,
        updated_at: nowIso,
      })
      .eq('id', deal.id)
      .eq('status', prevStatus)
      .select('id');
    if (!updated || updated.length === 0) continue;

    await db
      .from('p2p_orders')
      .update({ status: 'cancelled', updated_at: nowIso })
      .eq('id', deal.order_id);

    const makerId = Number(deal.maker_user_id);
    const takerId = Number(deal.taker_user_id);
    const buyerId = Number(deal.buyer_user_id);
    const makerIsBuyer = makerId === buyerId;
    const takerIsBuyer = takerId === buyerId;

    const refunds: Record<string, unknown>[] = [
      {
        user_id: makerId,
        deal_id: Number(deal.id),
        order_id: Number(deal.order_id),
        balance_delta: makerIsBuyer ? Number(deal.usd_total) : 0,
        coin_id: makerIsBuyer ? null : String(deal.coin_id),
        coin_delta: makerIsBuyer ? 0 : Number(deal.qty),
        deals_count_delta: 0,
        reason: `Возврат эскроу по истёкшей сделке #${deal.id}`,
      },
    ];
    if (prevStatus === 'paid' && Boolean(deal.taker_escrow_locked) && !Boolean(deal.is_scam_attempt)) {
      refunds.push({
        user_id: takerId,
        deal_id: Number(deal.id),
        order_id: Number(deal.order_id),
        balance_delta: takerIsBuyer ? Number(deal.usd_total) : 0,
        coin_id: takerIsBuyer ? null : String(deal.coin_id),
        coin_delta: takerIsBuyer ? 0 : Number(deal.qty),
        deals_count_delta: 0,
        reason: `Возврат эскроу по истёкшей сделке #${deal.id} (создатель не подтвердил за 2ч)`,
      });
    }
    await db.from('p2p_settlements').insert(refunds);

    await db.from('p2p_deal_messages').insert({
      deal_id: Number(deal.id),
      sender_user_id: makerId,
      is_system: true,
      text:
        prevStatus === 'paid'
          ? '⏰ Создатель ордера не подтвердил сделку за 2ч. Сделка отменена, замороженные активы возвращены владельцам.'
          : '⏰ Время на перевод (2ч) вышло. Сделка отменена, эскроу возвращён создателю ордера.',
    });

    await recomputePlayerP2PTrust(expiredFault === 'maker' ? makerId : takerId);
  }
}

const ONLINE_WINDOW_MS = 120_000;

function isWithinOnlineWindow(updatedAt: unknown, nowMs = Date.now()): boolean {
  if (!updatedAt) return false;
  const ms = typeof updatedAt === 'number' ? updatedAt : Date.parse(String(updatedAt));
  return Number.isFinite(ms) && ms > 0 && nowMs - ms <= ONLINE_WINDOW_MS;
}

async function touchPlayerPresence(uid: number): Promise<void> {
  try {
    await db
      .from('players')
      .update({ updated_at: new Date().toISOString() })
      .eq('user_id', uid)
      .eq('is_banned', false);
  } catch {
    // non-fatal heartbeat update
  }
}

Deno.serve(async (request) => {
  const origin = request.headers.get('origin');
  const headers = corsHeaders(origin);
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (origin && !isOriginAllowed(origin)) return json({ error: 'origin_not_allowed' }, 403, origin);

  const url = new URL(request.url);
  const action = resolveAction(url);

  try {
    // --- Health check -------------------------------------------------------
    if (action === 'health' && request.method === 'GET') {
      return json(
        {
          ok: true,
          mode: 'prod',
          paymentsEnabled: Boolean(botToken && webhookSecret),
          paddleEnabled: Boolean(paddleApiKey && paddleWebhookSecret),
          paddleEnv,
        },
        200,
        origin
      );
    }

    // --- Scheduled Cron Trigger for Offline Retention Pushes ----------------
    if (action === 'cron/retention-pushes' && request.method === 'POST') {
      const provided = (request.headers.get('x-cron-secret') || '').trim();
      const expected = cronSecret || serviceRoleKey;
      if (!expected || !provided || !secretMatches(provided, expected)) {
        return json({ ok: false, error: 'forbidden' }, 403, origin);
      }
      const sweep = await runEfOfflineRetentionSweep(Date.now());
      return json(sweep, 200, origin);
    }

    // --- Authoritative global market feed (public read, zero DB load) -------
    if (action === 'market' && request.method === 'GET') {
      const sinceRaw = url.searchParams.get('since');
      const sinceTick = sinceRaw !== null && sinceRaw !== '' ? Number(sinceRaw) : null;
      const snapshot = sharedServerMarket.getSnapshot(
        Date.now(),
        marketSecret,
        sinceTick !== null && Number.isSafeInteger(sinceTick) ? sinceTick : null
      );
      return new Response(JSON.stringify(snapshot), {
        status: 200,
        headers: {
          'Content-Type': 'application/json',
          'Cache-Control': 'no-store',
          ...headers,
        },
      });
    }

    if (action === 'market/candles' && request.method === 'GET') {
      const rawCoin = String(url.searchParams.get('coin') || 'BTC').toUpperCase() as MarketCoinId;
      const rawTf = String(url.searchParams.get('tf') || '15m');
      const coinId: MarketCoinId = COIN_IDS.includes(rawCoin) ? rawCoin : 'BTC';
      const tf: '15m' | '1h' | '4h' = rawTf === '1h' || rawTf === '4h' ? rawTf : '15m';
      const payload = sharedServerMarket.getTimeframeCandles(coinId, tf, Date.now(), marketSecret);
      return new Response(JSON.stringify(payload), {
        status: 200,
        headers: {
          'Content-Type': 'application/json',
          'Cache-Control': 'no-store',
          ...headers,
        },
      });
    }

    // --- Telegram Stars & Paddle USD catalog (public read) ------------------
    if (action === 'stars/catalog' && request.method === 'GET') {
      return json(
        {
          paymentsEnabled: Boolean(botToken && webhookSecret),
          paddleEnabled: Boolean(paddleApiKey && paddleWebhookSecret),
          paddleEnv,
          items: SERVER_STAR_CATALOG,
        },
        200,
        origin
      );
    }

    // --- Paddle Billing Webhook (HMAC-SHA256 verified) ----------------------
    if (action === 'paddle/webhook' && request.method === 'POST') {
      if (!paddleWebhookSecret) {
        return json({ ok: false, error: 'paddle_not_configured' }, 503, origin);
      }
      const declaredSize = Number(request.headers.get('content-length') || 0);
      if (declaredSize > 128_000) return json({ error: 'payload_too_large' }, 413, origin);
      const rawBody = await request.text();
      if (encoder.encode(rawBody).byteLength > 128_000) {
        return json({ error: 'payload_too_large' }, 413, origin);
      }

      const sigOk = await verifyPaddleWebhookSignature(
        request.headers.get('paddle-signature'),
        rawBody,
        paddleWebhookSecret
      );
      if (!sigOk) {
        return json({ ok: false, error: 'invalid_paddle_signature' }, 403, origin);
      }

      let eventBody: Record<string, unknown> | null = null;
      try {
        const parsed = JSON.parse(rawBody);
        eventBody = parsed && typeof parsed === 'object' && !Array.isArray(parsed)
          ? (parsed as Record<string, unknown>)
          : null;
      } catch {
        return json({ ok: false, error: 'invalid_json' }, 400, origin);
      }
      if (!eventBody) return json({ ok: false, error: 'invalid_json' }, 400, origin);

      const extracted = extractPaddleTransactionCredit(eventBody);
      if (extracted.kind === 'ignore') {
        return json({ ok: true, ignored: true }, 200, origin);
      }

      const sku = getServerStarSku(extracted.skuId);
      if (!sku) {
        return json({ ok: true, ignored: true, reason: 'unknown_sku' }, 200, origin);
      }
      if (
        extracted.currency === 'USD' &&
        extracted.paidMinorUnits !== null &&
        extracted.paidMinorUnits < sku.usdCents
      ) {
        return json({ ok: false, error: 'underpaid_transaction' }, 400, origin);
      }

      const chargeId = `paddle_${extracted.transactionId}`;
      await db.from('players').upsert(
        {
          user_id: extracted.userId,
          referral_code: generateReferralCode(extracted.userId),
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id', ignoreDuplicates: true }
      );

      let insertedCharge: unknown[] | null = null;
      let chargeErr: { message?: string } | null = null;
      const fullInsert = await db
        .from('star_purchases')
        .upsert(
          {
            charge_id: chargeId,
            user_id: extracted.userId,
            sku_id: sku.id,
            stars_amount: sku.stars,
            provider: 'paddle',
            currency: extracted.currency.slice(0, 8),
            amount_cents: sku.usdCents,
          },
          { onConflict: 'charge_id', ignoreDuplicates: true }
        )
        .select('charge_id');
      if (fullInsert.error) {
        const legacyInsert = await db
          .from('star_purchases')
          .upsert(
            {
              charge_id: chargeId,
              user_id: extracted.userId,
              sku_id: sku.id,
              stars_amount: sku.stars,
            },
            { onConflict: 'charge_id', ignoreDuplicates: true }
          )
          .select('charge_id');
        insertedCharge = legacyInsert.data;
        chargeErr = legacyInsert.error;
      } else {
        insertedCharge = fullInsert.data;
        chargeErr = null;
      }

      if (!chargeErr && Array.isArray(insertedCharge) && insertedCharge.length > 0) {
        const { data: saveRow } = await db
          .from('saves')
          .select('state, coins')
          .eq('user_id', extracted.userId)
          .maybeSingle();
        const applied = applyStarPurchaseToSnapshot(
          (saveRow?.state as Record<string, unknown> | null) ?? null,
          sku,
          chargeId,
          Date.now()
        );
        if (applied.ok) {
          let syncedStarsBalance = Number((applied.state.donate as Record<string, unknown> | undefined)?.starsBalance) || 0;
          if (sku.starsCredit && sku.starsCredit > 0) {
            const { data: curP } = await db
              .from('players')
              .select('stars_balance')
              .eq('user_id', extracted.userId)
              .maybeSingle();
            const nextPStars = Math.max(0, Number(curP?.stars_balance) || 0) + sku.starsCredit;
            await db
              .from('players')
              .update({ stars_balance: nextPStars, updated_at: new Date().toISOString() })
              .eq('user_id', extracted.userId);
            syncedStarsBalance = nextPStars;
          }
          const prevDonateObj =
            applied.state.donate && typeof applied.state.donate === 'object'
              ? (applied.state.donate as Record<string, unknown>)
              : {};
          const stampedState: Record<string, unknown> = {
            ...applied.state,
            adminRevision: Math.max(0, Math.floor(Number(applied.state.adminRevision) || 0)) + 1,
            saveSeq: Math.max(0, Math.floor(Number(applied.state.saveSeq) || 0)) + 1,
            donate: {
              ...prevDonateObj,
              starsBalance: syncedStarsBalance,
            },
          };
          await db.from('saves').upsert(
            {
              user_id: extracted.userId,
              state: stampedState,
              coins: Array.isArray(saveRow?.coins) ? saveRow.coins : [],
              updated_at: new Date().toISOString(),
            },
            { onConflict: 'user_id' }
          );
        }
      }

      return json({ ok: true }, 200, origin);
    }

    // --- Telegram Bot Webhook (/start, pre_checkout_query, successful_payment)
    if (action === 'telegram/webhook' && request.method === 'POST') {
      const providedSecret = request.headers.get('x-telegram-bot-api-secret-token') || '';
      if (!webhookSecret || !secretMatches(providedSecret, webhookSecret)) {
        return json({ error: 'forbidden' }, 403, origin);
      }

      const update = await readBody(request, 64_000);
      if (!update) return json({ error: 'invalid_update' }, 400, origin);

      // 1) Pre-checkout validation before Telegram debits user's Stars
      const preCheckout = update.pre_checkout_query as Record<string, unknown> | undefined;
      if (preCheckout && typeof preCheckout.id === 'string') {
        let valid = false;
        let errorMessage = 'Некорректный товар или сумма платежа.';
        try {
          const meta = JSON.parse(String(preCheckout.invoice_payload || '{}')) as {
            skuId?: string;
            userId?: number;
          };
          const payerId = Number((preCheckout.from as Record<string, unknown> | undefined)?.id);
          const sku = typeof meta.skuId === 'string' ? getServerStarSku(meta.skuId) : null;
          const userId = Number(meta.userId);
          const baseValid =
            Boolean(sku) &&
            preCheckout.currency === 'XTR' &&
            Number(preCheckout.total_amount) === sku?.stars &&
            Number.isSafeInteger(userId) &&
            userId > 0 &&
            payerId === userId;

          if (baseValid && sku) {
            const { data: saveRow } = await db
              .from('saves')
              .select('state')
              .eq('user_id', userId)
              .maybeSingle();
            const dryRun = applyStarPurchaseToSnapshot(
              (saveRow?.state as Record<string, unknown> | null) ?? null,
              sku,
              `precheck_${preCheckout.id}`,
              Date.now()
            );
            if (dryRun.ok) {
              valid = true;
            } else {
              errorMessage = dryRun.error || 'Товар уже куплен или достигнут дневной лимит.';
            }
          }
        } catch {
          valid = false;
        }

        await callTelegramApi(
          'answerPreCheckoutQuery',
          valid
            ? { pre_checkout_query_id: preCheckout.id, ok: true }
            : { pre_checkout_query_id: preCheckout.id, ok: false, error_message: errorMessage }
        );
        return json({ ok: true }, 200, origin);
      }

      // 2) Successful Telegram Stars payment -> idempotent credit in Supabase
      const message = update.message as Record<string, unknown> | undefined;
      const payment = message?.successful_payment as Record<string, unknown> | undefined;
      if (payment && payment.currency === 'XTR') {
        const chargeId = String(payment.telegram_payment_charge_id || '').trim();
        let meta: { skuId?: string; userId?: number } = {};
        try {
          meta = JSON.parse(String(payment.invoice_payload || '{}')) as {
            skuId?: string;
            userId?: number;
          };
        } catch {
          return json({ error: 'invalid_payload' }, 400, origin);
        }

        const payerId = Number((message?.from as Record<string, unknown> | undefined)?.id);
        const sku = typeof meta.skuId === 'string' ? getServerStarSku(meta.skuId) : null;
        const userId = Number(meta.userId);

        if (
          chargeId &&
          sku &&
          Number.isSafeInteger(userId) &&
          userId > 0 &&
          payerId === userId &&
          Number(payment.total_amount) === sku.stars
        ) {
          await db.from('players').upsert(
            {
              user_id: userId,
              referral_code: generateReferralCode(userId),
              updated_at: new Date().toISOString(),
            },
            { onConflict: 'user_id', ignoreDuplicates: true }
          );

          const { data: insertedCharge, error: chargeErr } = await db
            .from('star_purchases')
            .upsert(
              {
                charge_id: chargeId,
                user_id: userId,
                sku_id: sku.id,
                stars_amount: sku.stars,
              },
              { onConflict: 'charge_id', ignoreDuplicates: true }
            )
            .select('charge_id');

          if (!chargeErr && Array.isArray(insertedCharge) && insertedCharge.length > 0) {
            const { data: saveRow } = await db
              .from('saves')
              .select('state, coins')
              .eq('user_id', userId)
              .maybeSingle();

            const applied = applyStarPurchaseToSnapshot(
              (saveRow?.state as Record<string, unknown> | null) ?? null,
              sku,
              chargeId,
              Date.now()
            );

            if (applied.ok) {
              let syncedStarsBalance = Number((applied.state.donate as Record<string, unknown> | undefined)?.starsBalance) || 0;
              if (sku.starsCredit && sku.starsCredit > 0) {
                const { data: curP } = await db
                  .from('players')
                  .select('stars_balance')
                  .eq('user_id', userId)
                  .maybeSingle();
                const nextPStars = Math.max(0, Number(curP?.stars_balance) || 0) + sku.starsCredit;
                await db
                  .from('players')
                  .update({ stars_balance: nextPStars, updated_at: new Date().toISOString() })
                  .eq('user_id', userId);
                syncedStarsBalance = nextPStars;
              }
              const prevDonateObj =
                applied.state.donate && typeof applied.state.donate === 'object'
                  ? (applied.state.donate as Record<string, unknown>)
                  : {};
              const stampedState: Record<string, unknown> = {
                ...applied.state,
                adminRevision: Math.max(0, Math.floor(Number(applied.state.adminRevision) || 0)) + 1,
                saveSeq: Math.max(0, Math.floor(Number(applied.state.saveSeq) || 0)) + 1,
                donate: {
                  ...prevDonateObj,
                  starsBalance: syncedStarsBalance,
                },
              };
              await db.from('saves').upsert(
                {
                  user_id: userId,
                  state: stampedState,
                  coins: Array.isArray(saveRow?.coins) ? saveRow.coins : [],
                  updated_at: new Date().toISOString(),
                },
                { onConflict: 'user_id' }
              );
            }
          }
        }
        return json({ ok: true }, 200, origin);
      }

      // 3) Bot /start command -> welcome message + Launch Mini App button
      const text = typeof message?.text === 'string' ? message.text.trim() : '';
      const chatId = Number((message?.chat as Record<string, unknown> | undefined)?.id);
      if (text.startsWith('/start') && Number.isSafeInteger(chatId) && chatId > 0) {
        const startArg = text.slice('/start'.length).trim();

        if (startArg.startsWith('auth_')) {
          const rawCode = startArg.slice('auth_'.length).trim();
          const from = message?.from as Record<string, unknown> | undefined;
          const tgUserId = Number(from?.id);
          if (/^[A-Za-z0-9_-]{16,64}$/.test(rawCode) && Number.isSafeInteger(tgUserId) && tgUserId > 0) {
            const tgUsername = typeof from?.username === 'string' ? from.username.trim().slice(0, 64) : '';
            const tgDisplayName =
              [from?.first_name, from?.last_name]
                .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
                .join(' ')
                .trim()
                .slice(0, 64) ||
              tgUsername ||
              'Player';

            if (rawCode.startsWith('ru_')) {
              const ruBaseUrl = (Deno.env.get('RU_SERVER_URL') || 'https://ru.cryptohobo.ru')
                .trim()
                .replace(/\/+$/, '');
              let bridgeOk = false;
              try {
                const bridgeRes = await fetch(`${ruBaseUrl}/api/auth/telegram-link/bridge-approve`, {
                  method: 'POST',
                  headers: {
                    'Content-Type': 'application/json',
                    'x-telegram-bot-api-secret-token': webhookSecret,
                  },
                  body: JSON.stringify({
                    rawCode,
                    tgUserId,
                    username: tgUsername,
                    displayName: tgDisplayName,
                  }),
                  signal: AbortSignal.timeout(10_000),
                });
                const bridgeJson = (await bridgeRes.json().catch(() => null)) as { ok?: boolean } | null;
                bridgeOk = Boolean(bridgeRes.ok && bridgeJson?.ok);
              } catch {
                bridgeOk = false;
              }
              await callTelegramApi('sendMessage', {
                chat_id: chatId,
                text: bridgeOk
                  ? '✅ Вход в «CryptoHobo» (сервер Москва) подтверждён!\n\nВернись в приложение — твой аккаунт подключится автоматически.'
                  : '⚠️ Ссылка для входа на сервер Москва устарела или сервер временно недоступен. Запроси новую в приложении.',
              });
              return json({ ok: true }, 200, origin);
            }

            const codeHash = await sha256HexString(rawCode);
            const nowIso = new Date().toISOString();
            const { data: approvedRows, error: approveErr } = await db
              .from('telegram_auth_links')
              .update({
                status: 'approved',
                tg_user_id: tgUserId,
                tg_username: tgUsername || null,
                tg_display_name: tgDisplayName,
              })
              .eq('code_hash', codeHash)
              .eq('status', 'pending')
              .gt('expires_at', nowIso)
              .select('code_hash');

            if (!approveErr && Array.isArray(approvedRows) && approvedRows.length > 0) {
              await callTelegramApi('sendMessage', {
                chat_id: chatId,
                text:
                  '✅ Вход в «CryptoHobo» подтверждён!\n\n' +
                  'Вернись в приложение — твой аккаунт подключится автоматически.',
              });
            } else {
              const { data: existingRow } = await db
                .from('telegram_auth_links')
                .select('status, tg_user_id, expires_at')
                .eq('code_hash', codeHash)
                .maybeSingle();
              const alreadySameUserApproved =
                existingRow &&
                existingRow.status === 'approved' &&
                Number(existingRow.tg_user_id) === tgUserId &&
                Date.parse(String(existingRow.expires_at || '')) > Date.now();
              await callTelegramApi('sendMessage', {
                chat_id: chatId,
                text: alreadySameUserApproved
                  ? '✅ Вход уже подтверждён!\n\nВернись в приложение — твой аккаунт подключится автоматически.'
                  : '⚠️ Ссылка для входа устарела или уже использована. Запроси новую в приложении.',
              });
            }
          }
          return json({ ok: true }, 200, origin);
        }

        const refCode = normalizeReferralCode(startArg);
        const targetBase = miniAppUrl || allowedOrigins[0] || '';
        const isDeepStartArg = /^(?:race|mafia|bs|src|ref)[_-][A-Za-z0-9_-]{2,48}$/i.test(startArg);
        const launchUrl =
          targetBase && REF_CODE_PATTERN.test(refCode)
            ? `${targetBase}/?ref=${encodeURIComponent(refCode)}`
            : targetBase && isDeepStartArg
              ? `${targetBase}/?startapp=${encodeURIComponent(startArg)}`
              : targetBase;

        if (launchUrl) {
          await callTelegramApi('sendMessage', {
            chat_id: chatId,
            text:
              '📉 Добро пожаловать в «CryptoHobo»!\n\n' +
              'Поднимись с $100 на споте, фьючерсах, P2P и городских подработках до собственного крипто-олимпа.\n\n' +
              'Жми кнопку ниже, чтобы запустить игру 👇',
            reply_markup: {
              inline_keyboard: [[{ text: '🚀 Играть в CryptoHobo', web_app: { url: launchUrl } }]],
            },
          });
        }
        return json({ ok: true }, 200, origin);
      }

      return json({ ok: true }, 200, origin);
    }

    // --- Telegram Mini App Auth (initData -> signed Bearer session) ---------
    if (action === 'auth' && request.method === 'POST') {
      const body = await readBody(request, 20_000);
      const identity = body && typeof body.initData === 'string' ? await validateInitData(body.initData) : null;
      if (!identity) return json({ error: 'invalid_init_data' }, 401, origin);

      const authSeasonNum =
        Math.floor(Math.max(0, Date.now() - Date.UTC(2026, 10, 16, 0, 0, 0)) / (21 * 86_400_000)) + 1;

      let existingPlayer: {
        display_name?: string | null;
        nickname_changes?: number | null;
        referral_code?: string | null;
        is_banned?: boolean | null;
        cheat_reason?: string | null;
        traffic_source?: string | null;
      } | null = null;
      const { data: epFull, error: epErr } = await db
        .from('players')
        .select('display_name, nickname_changes, referral_code, is_banned, cheat_reason, traffic_source')
        .eq('user_id', identity.id)
        .maybeSingle();
      if (epErr) {
        const { data: epBasic } = await db
          .from('players')
          .select('display_name, referral_code, is_banned, cheat_reason')
          .eq('user_id', identity.id)
          .maybeSingle();
        existingPlayer = epBasic;
      } else {
        existingPlayer = epFull;
      }

      if (existingPlayer?.is_banned) {
        return json(
          { error: 'account_banned', reason: existingPlayer.cheat_reason || 'integrity_violation' },
          403,
          origin
        );
      }

      const isNewAccount = !existingPlayer;
      const nicknameChanges = Math.max(0, Math.min(1, Math.trunc(Number(existingPlayer?.nickname_changes) || 0)));
      const effectiveDisplayName =
        nicknameChanges > 0 && typeof existingPlayer?.display_name === 'string' && existingPlayer.display_name.trim()
          ? existingPlayer.display_name.trim()
          : identity.displayName;

      const incomingSource = normalizeTrafficSourceTag(
        identity.startParam || (typeof body?.startParam === 'string' ? body.startParam : '')
      );
      const trafficSource =
        typeof existingPlayer?.traffic_source === 'string' && existingPlayer.traffic_source
          ? existingPlayer.traffic_source
          : incomingSource;

      let referralCode =
        typeof existingPlayer?.referral_code === 'string' && existingPlayer.referral_code
          ? existingPlayer.referral_code
          : generateReferralCode(identity.id, 0);

      let upsertError: { code?: string; message?: string } | null = null;
      let includeTrafficSource = true;
      for (let attempt = 0; attempt < 6; attempt++) {
        if (attempt > 0 && upsertError?.code === '23505') {
          referralCode = generateReferralCode(identity.id, attempt);
        }
        const payload: Record<string, unknown> = {
          user_id: identity.id,
          username: identity.username || null,
          display_name: effectiveDisplayName,
          referral_code: referralCode,
          updated_at: new Date().toISOString(),
        };
        if (!existingPlayer) {
          payload.season_number = authSeasonNum;
        }
        if (includeTrafficSource) {
          payload.traffic_source = trafficSource;
        }
        const { error } = await db.from('players').upsert(payload, { onConflict: 'user_id' });
        upsertError = error;
        if (!error) break;
        if (includeTrafficSource && error.code !== '23505') {
          includeTrafficSource = false;
          continue;
        }
        if (error.code !== '23505') break;
      }
      if (upsertError) throw upsertError;

      const playerSave = await loadPlayerSave(identity.id);
      return json(
        {
          token: await issueSession(identity.id),
          user: { ...identity, displayName: effectiveDisplayName },
          referralCode,
          nicknameChanges,
          nicknameChangesLeft: Math.max(0, 1 - nicknameChanges),
          isNewAccount,
          isAdmin: isAdminUser(identity.id),
          mode: 'prod',
          save: playerSave,
        },
        200,
        origin
      );
    }

    // --- Non-mutating check whether Telegram user already has progress ---
    if (action === 'auth/telegram-probe' && request.method === 'POST') {
      const body = await readBody(request, 20_000);
      const identity = body && typeof body.initData === 'string' ? await validateInitData(body.initData) : null;
      if (!identity) return json({ ok: false, error: 'invalid_init_data' }, 401, origin);

      const [{ data: p }, { data: sRow }] = await Promise.all([
        db
          .from('players')
          .select('display_name, net_worth, balance, created_at')
          .eq('user_id', identity.id)
          .maybeSingle(),
        db.from('saves').select('state').eq('user_id', identity.id).maybeSingle(),
      ]);
      const s =
        sRow?.state && typeof sRow.state === 'object' && !Array.isArray(sRow.state)
          ? (sRow.state as Record<string, unknown>)
          : null;
      const stats =
        s && typeof s.stats === 'object' && s.stats !== null
          ? (s.stats as Record<string, unknown>)
          : {};
      const day = Math.max(1, Math.floor(Number(s?.day) || 1));
      const tradesCount = Math.max(0, Math.floor(Number(stats.tradesCount) || 0));
      const netWorth = Math.max(0, Number(p?.net_worth ?? s?.balance) || 0);
      const hasSave = Boolean(s && (day > 1 || tradesCount > 0 || netWorth > 105 || Boolean(s.tutorialDone)));
      const createdAtMs = p?.created_at ? Date.parse(String(p.created_at)) || 0 : 0;
      const LEGACY_TG_TRANSFER_CUTOFF_MS = Date.UTC(2026, 11, 7, 19, 15, 0);
      const legacyTransferEligible = Boolean(
        identity.id < 9_000_000_000_000 &&
          p &&
          hasSave &&
          createdAtMs > 0 &&
          createdAtMs < LEGACY_TG_TRANSFER_CUTOFF_MS
      );
      const migratedFromRegion =
        typeof s?.migratedFromRegion === 'string' && s.migratedFromRegion ? s.migratedFromRegion : null;
      return json(
        {
          ok: true,
          exists: Boolean(p),
          hasSave,
          day,
          netWorth,
          nick: p?.display_name || identity.displayName,
          legacyTransferEligible,
          migratedFromRegion,
        },
        200,
        origin
      );
    }

    // --- Web / Android APK Email OTP Send Code ------------------------------
    if (action === 'auth/send-code' && request.method === 'POST') {
      const body = await readBody(request, 4_000);
      if (!body) return json({ ok: false, error: 'invalid_request' }, 400, origin);

      const email = normalizeWebEmail(body.email);
      if (!isValidWebEmail(email)) return json({ ok: false, error: 'invalid_email' }, 400, origin);
      if (isWebLoginRateLimited(`otp:${email}`)) {
        return json({ ok: false, error: 'too_many_attempts' }, 429, origin);
      }

      const { data: existingAcc, error: accCheckErr } = await db
        .from('web_accounts')
        .select('user_id')
        .eq('email', email)
        .maybeSingle();
      if (accCheckErr) return json({ ok: false, error: 'web_auth_not_migrated' }, 503, origin);
      if (existingAcc) return json({ ok: false, error: 'email_taken' }, 409, origin);

      const { data: existingOtp, error: otpCheckErr } = await db
        .from('email_verification_codes')
        .select('last_sent_at, sent_count')
        .eq('email', email)
        .maybeSingle();
      if (otpCheckErr) return json({ ok: false, error: 'web_auth_not_migrated' }, 503, origin);
      if (existingOtp?.last_sent_at) {
        const elapsedMs = Date.now() - Date.parse(String(existingOtp.last_sent_at));
        if (Number.isFinite(elapsedMs) && elapsedMs < EMAIL_OTP_COOLDOWN_MS) {
          const retryAfterSec = Math.max(1, Math.ceil((EMAIL_OTP_COOLDOWN_MS - elapsedMs) / 1000));
          return json({ ok: false, error: 'code_cooldown', retryAfterSec }, 429, origin);
        }
      }

      if (!resendApiKey) {
        return json({ ok: false, error: 'email_service_not_configured' }, 503, origin);
      }

      const otpCode = generateEmailOtpCode();
      const codeHash = await hashEmailOtpCode(email, otpCode);
      const nowIso = new Date().toISOString();
      const expiresAtIso = new Date(Date.now() + EMAIL_OTP_TTL_MS).toISOString();
      const langEn = body.lang === 'en';
      const subject = langEn
        ? `CryptoHobo verification code: ${otpCode}`
        : `Код подтверждения CryptoHobo: ${otpCode}`;
      const textBody = langEn
        ? `Your CryptoHobo registration code is: ${otpCode}\n\nThis code expires in 10 minutes. If you did not request it, ignore this email.`
        : `Ваш код для регистрации в CryptoHobo: ${otpCode}\n\nКод действует 10 минут. Если вы не запрашивали регистрацию, просто проигнорируйте это письмо.`;
      const htmlBody = `<div style="font-family:Arial,sans-serif;max-width:440px;margin:0 auto;padding:24px;background:#0b101b;color:#e2e8f0;border-radius:14px;border:1px solid #1e293b;">
        <h2 style="margin:0 0 8px;color:#34d399;font-size:20px;">CryptoHobo</h2>
        <p style="margin:0 0 18px;color:#cbd5e1;font-size:14px;">${langEn ? 'Enter this 6-digit code in the app to confirm your email:' : 'Введи этот 6-значный код в приложении, чтобы подтвердить почту:'}</p>
        <div style="font-size:32px;font-weight:900;letter-spacing:8px;text-align:center;padding:14px 18px;background:#0f172a;border:1px solid #334155;border-radius:12px;color:#ffffff;">${otpCode}</div>
        <p style="margin:18px 0 0;color:#64748b;font-size:12px;">${langEn ? 'Valid for 10 minutes. Never share this code with anyone.' : 'Код действует 10 минут. Никому его не сообщай.'}</p>
      </div>`;

      try {
        const mailRes = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          signal: AbortSignal.timeout(7_000),
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${resendApiKey}`,
          },
          body: JSON.stringify({
            from: authEmailFrom,
            to: [email],
            subject,
            text: textBody,
            html: htmlBody,
          }),
        });
        if (!mailRes.ok) {
          const errBody = await mailRes.text().catch(() => '');
          console.error(`[auth/send-code] Resend HTTP ${mailRes.status}: ${errBody.slice(0, 240)}`);
          return json({ ok: false, error: 'email_send_failed' }, 502, origin);
        }
      } catch (mailErr) {
        console.error('[auth/send-code] Resend request failed:', mailErr);
        return json({ ok: false, error: 'email_send_failed' }, 502, origin);
      }

      const nextCount = Math.max(1, Number(existingOtp?.sent_count || 0) + 1);
      const { error: upsertErr } = await db.from('email_verification_codes').upsert(
        {
          email,
          code_hash: codeHash,
          attempts: 0,
          sent_count: nextCount,
          last_sent_at: nowIso,
          expires_at: expiresAtIso,
        },
        { onConflict: 'email' }
      );
      if (upsertErr) throw upsertErr;
      recordWebLoginFailure(`otp:${email}`);

      return json({ ok: true, cooldownSec: Math.round(EMAIL_OTP_COOLDOWN_MS / 1000) }, 200, origin);
    }

    // --- Web / Android APK Email + Password Registration --------------------
    if (action === 'auth/register' && request.method === 'POST') {
      const body = await readBody(request, 8_000);
      if (!body) return json({ ok: false, error: 'invalid_request' }, 400, origin);

      const email = normalizeWebEmail(body.email);
      if (!isValidWebEmail(email)) return json({ ok: false, error: 'invalid_email' }, 400, origin);
      if (!isValidWebPassword(body.password)) {
        return json({ ok: false, error: 'weak_password' }, 400, origin);
      }

      const validatedNick = validateAndNormalizeAccountNickname(body.displayName);
      if (!validatedNick.ok) {
        return json({ ok: false, error: validatedNick.error }, 400, origin);
      }
      const displayName = validatedNick.nickname;
      const escapedNick = displayName.replace(/[\\%_]/g, (m) => `\\${m}`);
      const targetNickLower = displayName.toLowerCase();

      const [{ data: existingAcc, error: accCheckErr }, { data: nickMatches }] = await Promise.all([
        db.from('web_accounts').select('user_id').eq('email', email).maybeSingle(),
        db.from('players').select('user_id, display_name').ilike('display_name', escapedNick).limit(10),
      ]);
      if (accCheckErr) return json({ ok: false, error: 'web_auth_not_migrated' }, 503, origin);
      if (existingAcc) return json({ ok: false, error: 'email_taken' }, 409, origin);
      const nickTaken = Array.isArray(nickMatches)
        ? nickMatches.some(
            (row) => String(row.display_name || '').trim().toLowerCase() === targetNickLower
          )
        : false;
      if (nickTaken) return json({ ok: false, error: 'nickname_taken' }, 409, origin);

      const otpCode = normalizeEmailOtpCode(body.code);
      if (!isValidEmailOtpCode(otpCode)) {
        return json({ ok: false, error: 'invalid_code' }, 400, origin);
      }

      const { data: otpRow, error: otpErr } = await db
        .from('email_verification_codes')
        .select('code_hash, attempts, expires_at')
        .eq('email', email)
        .maybeSingle();
      if (otpErr) return json({ ok: false, error: 'web_auth_not_migrated' }, 503, origin);
      if (!otpRow) return json({ ok: false, error: 'code_required' }, 400, origin);
      if (Number(otpRow.attempts || 0) >= EMAIL_OTP_MAX_ATTEMPTS) {
        return json({ ok: false, error: 'too_many_code_attempts' }, 429, origin);
      }
      if (Date.parse(String(otpRow.expires_at)) < Date.now()) {
        return json({ ok: false, error: 'code_expired' }, 400, origin);
      }
      const otpOk = await verifyEmailOtpCode(email, otpCode, String(otpRow.code_hash || ''));
      if (!otpOk) {
        await db
          .from('email_verification_codes')
          .update({ attempts: Math.min(20, Number(otpRow.attempts || 0) + 1) })
          .eq('email', email);
        return json({ ok: false, error: 'invalid_code' }, 400, origin);
      }

      let newUserId = 0;
      const { data: rpcId, error: rpcErr } = await db.rpc('allocate_web_user_id');
      if (!rpcErr && Number.isSafeInteger(Number(rpcId)) && Number(rpcId) > 0) {
        newUserId = Number(rpcId);
      } else {
        const randBytes = crypto.getRandomValues(new Uint32Array(1));
        newUserId = 9_000_000_000_000 + (randBytes[0] % 400_000_000) + 1;
      }

      const authSeasonNum =
        Math.floor(Math.max(0, Date.now() - Date.UTC(2026, 10, 16, 0, 0, 0)) / (21 * 86_400_000)) + 1;
      const incomingSource = normalizeTrafficSourceTag(
        typeof body.startParam === 'string' ? body.startParam : ''
      );
      const referralCode = generateReferralCode(newUserId, 0);
      const passwordHash = await hashWebPassword(body.password);
      const nowIso = new Date().toISOString();

      const { error: playerInsErr } = await db.from('players').insert({
        user_id: newUserId,
        username: null,
        display_name: displayName,
        referral_code: referralCode,
        season_number: authSeasonNum,
        traffic_source: incomingSource,
        updated_at: nowIso,
      });
      if (playerInsErr) throw playerInsErr;

      const { error: accInsErr } = await db.from('web_accounts').insert({
        user_id: newUserId,
        email,
        password_hash: passwordHash,
        created_at: nowIso,
        last_login_at: nowIso,
      });
      if (accInsErr) {
        await db.from('players').delete().eq('user_id', newUserId);
        if (accInsErr.code === '23505') {
          return json({ ok: false, error: 'email_taken' }, 409, origin);
        }
        throw accInsErr;
      }
      await db.from('email_verification_codes').delete().eq('email', email);

      return json(
        {
          ok: true,
          token: await issueSession(newUserId),
          user: { id: newUserId, username: '', displayName, email },
          referralCode,
          nicknameChanges: 0,
          nicknameChangesLeft: 1,
          isNewAccount: true,
          isAdmin: isAdminUser(newUserId),
          mode: 'prod',
        },
        200,
        origin
      );
    }

    // --- Web / Android APK Email or Nickname + Password Sign In -------------
    if (action === 'auth/login' && request.method === 'POST') {
      const body = await readBody(request, 8_000);
      if (!body) return json({ ok: false, error: 'invalid_request' }, 400, origin);

      const rawIdent =
        typeof body.identifier === 'string' && body.identifier.trim()
          ? body.identifier
          : body.email;
      const parsedIdent = normalizeLoginIdentifier(rawIdent);
      const password = typeof body.password === 'string' ? body.password : '';
      if (!parsedIdent || !password || password.length > 128) {
        return json({ ok: false, error: 'invalid_credentials' }, 401, origin);
      }
      const rateKey = `${parsedIdent.kind}:${parsedIdent.value.toLowerCase()}`;
      if (isWebLoginRateLimited(rateKey)) {
        return json({ ok: false, error: 'too_many_attempts' }, 429, origin);
      }

      let accRow: { user_id: number; email: string; password_hash: string } | null = null;
      if (parsedIdent.kind === 'email') {
        const { data, error: accErr } = await db
          .from('web_accounts')
          .select('user_id, email, password_hash')
          .eq('email', parsedIdent.value)
          .maybeSingle();
        if (accErr) return json({ ok: false, error: 'web_auth_not_migrated' }, 503, origin);
        accRow = data as { user_id: number; email: string; password_hash: string } | null;
      } else {
        const escapedNick = parsedIdent.value.replace(/[\\%_]/g, (m) => `\\${m}`);
        const targetLower = parsedIdent.value.toLowerCase();
        const { data: nickMatches } = await db
          .from('players')
          .select('user_id, display_name')
          .ilike('display_name', escapedNick)
          .limit(10);
        const matchedPlayer = Array.isArray(nickMatches)
          ? nickMatches.find(
              (r) => String(r.display_name || '').trim().toLowerCase() === targetLower
            )
          : null;
        if (matchedPlayer?.user_id) {
          const { data, error: accErr } = await db
            .from('web_accounts')
            .select('user_id, email, password_hash')
            .eq('user_id', Number(matchedPlayer.user_id))
            .maybeSingle();
          if (accErr) return json({ ok: false, error: 'web_auth_not_migrated' }, 503, origin);
          accRow = data as { user_id: number; email: string; password_hash: string } | null;
        }
      }

      if (!accRow || !(await verifyWebPassword(password, String(accRow.password_hash || '')))) {
        recordWebLoginFailure(rateKey);
        return json({ ok: false, error: 'invalid_credentials' }, 401, origin);
      }

      const accUid = Number(accRow.user_id);
      const email = String(accRow.email || '');
      let playerRow: {
        display_name?: string | null;
        nickname_changes?: number | null;
        referral_code?: string | null;
        is_banned?: boolean | null;
        cheat_reason?: string | null;
      } | null = null;
      const { data: prFull, error: prErr } = await db
        .from('players')
        .select('display_name, nickname_changes, referral_code, is_banned, cheat_reason')
        .eq('user_id', accUid)
        .maybeSingle();
      if (prErr) {
        const { data: prBasic } = await db
          .from('players')
          .select('display_name, referral_code, is_banned, cheat_reason')
          .eq('user_id', accUid)
          .maybeSingle();
        playerRow = prBasic;
      } else {
        playerRow = prFull;
      }
      if (playerRow?.is_banned) {
        return json(
          { error: 'account_banned', reason: playerRow.cheat_reason || 'integrity_violation' },
          403,
          origin
        );
      }

      const referralCode =
        typeof playerRow?.referral_code === 'string' && playerRow.referral_code
          ? playerRow.referral_code
          : generateReferralCode(accUid, 0);
      const displayName =
        typeof playerRow?.display_name === 'string' && playerRow.display_name
          ? playerRow.display_name
          : sanitizeWebDisplayName('', email);
      const nicknameChanges = Math.max(0, Math.min(1, Math.trunc(Number(playerRow?.nickname_changes) || 0)));

      const nowIso = new Date().toISOString();
      await Promise.all([
        db.from('web_accounts').update({ last_login_at: nowIso }).eq('user_id', accUid),
        db.from('players').update({ updated_at: nowIso }).eq('user_id', accUid),
      ]);

      const [sessionToken, playerSave] = await Promise.all([
        issueSession(accUid),
        loadPlayerSave(accUid),
      ]);
      return json(
        {
          ok: true,
          token: sessionToken,
          user: { id: accUid, username: '', displayName, email },
          referralCode,
          nicknameChanges,
          nicknameChangesLeft: Math.max(0, 1 - nicknameChanges),
          isNewAccount: false,
          isAdmin: isAdminUser(accUid),
          mode: 'prod',
          save: playerSave,
        },
        200,
        origin
      );
    }

    // --- Telegram bot deep-link login (for Android APK & external Web) -----
    if (action === 'auth/telegram-link/start' && request.method === 'POST') {
      const body = (await readBody(request, 4_000)) || {};
      const botUsername = await resolveTelegramBotUsername();
      if (!botUsername) {
        return json({ ok: false, error: 'bot_username_unavailable' }, 503, origin);
      }

      const code = generateAuthLinkCode();
      const codeHash = await sha256HexString(code);
      const startParam = typeof body.startParam === 'string' ? body.startParam.trim().slice(0, 80) : '';
      const expiresAt = new Date(Date.now() + 30 * 60_000).toISOString();

      const { error: insErr } = await db.from('telegram_auth_links').insert({
        code_hash: codeHash,
        status: 'pending',
        start_param: startParam,
        expires_at: expiresAt,
      });
      if (insErr) {
        return json({ ok: false, error: 'tg_link_not_migrated' }, 503, origin);
      }

      return json(
        {
          ok: true,
          code,
          botUrl: `https://t.me/${botUsername}?start=auth_${code}`,
          expiresInSec: 1800,
        },
        200,
        origin
      );
    }

    if (action === 'auth/telegram-link/poll' && request.method === 'POST') {
      const body = await readBody(request, 4_000);
      const code = typeof body?.code === 'string' ? body.code.trim() : '';
      if (!/^[A-Za-z0-9_-]{16,64}$/.test(code)) {
        return json({ ok: false, status: 'expired', error: 'invalid_code' }, 400, origin);
      }

      const codeHash = await sha256HexString(code);
      const { data: linkRow, error: linkErr } = await db
        .from('telegram_auth_links')
        .select('code_hash, status, tg_user_id, tg_username, tg_display_name, start_param, expires_at')
        .eq('code_hash', codeHash)
        .maybeSingle();

      if (linkErr) {
        return json({ ok: false, status: 'error', error: 'tg_link_not_migrated' }, 503, origin);
      }

      const nowMs = Date.now();
      const expMs = linkRow?.expires_at ? Date.parse(String(linkRow.expires_at)) || 0 : 0;
      if (!linkRow || linkRow.status === 'consumed' || expMs <= nowMs) {
        return json({ ok: false, status: 'expired' }, 200, origin);
      }

      if (linkRow.status === 'pending') {
        return json({ ok: true, status: 'pending' }, 200, origin);
      }

      const { data: consumedRows, error: consumeErr } = await db
        .from('telegram_auth_links')
        .update({ status: 'consumed' })
        .eq('code_hash', codeHash)
        .eq('status', 'approved')
        .select('tg_user_id, tg_username, tg_display_name, start_param');

      const consumed = !consumeErr && Array.isArray(consumedRows) ? consumedRows[0] : null;
      const tgUid = Number(consumed?.tg_user_id);
      if (!consumed || !Number.isSafeInteger(tgUid) || tgUid <= 0) {
        return json({ ok: false, status: 'expired' }, 200, origin);
      }

      const identity: Identity = {
        id: tgUid,
        username: typeof consumed.tg_username === 'string' ? consumed.tg_username.slice(0, 64) : '',
        displayName:
          typeof consumed.tg_display_name === 'string' && consumed.tg_display_name.trim()
            ? consumed.tg_display_name.trim().slice(0, 128)
            : typeof consumed.tg_username === 'string' && consumed.tg_username
              ? consumed.tg_username.slice(0, 64)
              : 'CryptoBum',
        ...(typeof consumed.start_param === 'string' && consumed.start_param
          ? { startParam: consumed.start_param.slice(0, 80) }
          : {}),
      };

      const sessionRes = await issueTelegramPlayerSession(identity);
      if (!sessionRes.ok) {
        return json({ error: 'account_banned', reason: sessionRes.reason }, 403, origin);
      }

      const playerSave = await loadPlayerSave(tgUid);
      return json(
        {
          ok: true,
          status: 'approved',
          token: sessionRes.token,
          user: sessionRes.user,
          referralCode: sessionRes.referralCode,
          nicknameChanges: sessionRes.nicknameChanges,
          nicknameChangesLeft: sessionRes.nicknameChangesLeft,
          isNewAccount: sessionRes.isNewAccount,
          isAdmin: sessionRes.isAdmin,
          mode: sessionRes.mode,
          save: playerSave,
        },
        200,
        origin
      );
    }

    // --- Google OAuth Sign In (via Supabase Auth verified user token) ------
    if (action === 'auth/google' && request.method === 'POST') {
      const body = await readBody(request, 12_000);
      const accessToken = typeof body?.accessToken === 'string' ? body.accessToken.trim() : '';
      if (!accessToken || accessToken.length > 8_000) {
        return json({ ok: false, error: 'google_token_invalid' }, 400, origin);
      }

      const authRes = await fetch(`${supabaseUrl}/auth/v1/user`, {
        headers: {
          apikey: serviceRoleKey,
          Authorization: `Bearer ${accessToken}`,
        },
      });
      if (!authRes.ok) {
        return json({ ok: false, error: 'google_token_invalid' }, 401, origin);
      }

      const supaUser = (await authRes.json().catch(() => null)) as {
        id?: unknown;
        email?: unknown;
        email_confirmed_at?: unknown;
        confirmed_at?: unknown;
        user_metadata?: { full_name?: unknown; name?: unknown };
      } | null;
      const email = normalizeWebEmail(supaUser?.email);
      const subId = typeof supaUser?.id === 'string' ? supaUser.id.trim().slice(0, 64) : '';
      if (!isValidWebEmail(email) || !subId) {
        return json({ ok: false, error: 'invalid_email' }, 400, origin);
      }
      if (!supaUser?.email_confirmed_at && !supaUser?.confirmed_at) {
        return json({ ok: false, error: 'email_not_verified' }, 403, origin);
      }

      const { data: existingAcc, error: accCheckErr } = await db
        .from('web_accounts')
        .select('user_id, email')
        .eq('email', email)
        .maybeSingle();
      if (accCheckErr) return json({ ok: false, error: 'web_auth_not_migrated' }, 503, origin);

      const rawMetaName = supaUser?.user_metadata?.full_name || supaUser?.user_metadata?.name;
      const nowIso = new Date().toISOString();

      if (existingAcc) {
        const accUid = Number(existingAcc.user_id);
        let playerRow: {
          display_name?: string | null;
          nickname_changes?: number | null;
          referral_code?: string | null;
          is_banned?: boolean | null;
          cheat_reason?: string | null;
        } | null = null;
        const { data: prFull, error: prErr } = await db
          .from('players')
          .select('display_name, nickname_changes, referral_code, is_banned, cheat_reason')
          .eq('user_id', accUid)
          .maybeSingle();
        if (prErr) {
          const { data: prBasic } = await db
            .from('players')
            .select('display_name, referral_code, is_banned, cheat_reason')
            .eq('user_id', accUid)
            .maybeSingle();
          playerRow = prBasic;
        } else {
          playerRow = prFull;
        }
        if (playerRow?.is_banned) {
          return json(
            { error: 'account_banned', reason: playerRow.cheat_reason || 'integrity_violation' },
            403,
            origin
          );
        }

        const referralCode =
          typeof playerRow?.referral_code === 'string' && playerRow.referral_code
            ? playerRow.referral_code
            : generateReferralCode(accUid, 0);
        const displayName =
          typeof playerRow?.display_name === 'string' && playerRow.display_name
            ? playerRow.display_name
            : sanitizeWebDisplayName(rawMetaName, email);
        const nicknameChanges = Math.max(0, Math.min(1, Math.trunc(Number(playerRow?.nickname_changes) || 0)));

        await Promise.all([
          db.from('web_accounts').update({ last_login_at: nowIso }).eq('user_id', accUid),
          db.from('players').update({ updated_at: nowIso }).eq('user_id', accUid),
        ]);

        const [sessionToken, playerSave] = await Promise.all([
          issueSession(accUid),
          loadPlayerSave(accUid),
        ]);
        return json(
          {
            ok: true,
            token: sessionToken,
            user: { id: accUid, username: '', displayName, email },
            referralCode,
            nicknameChanges,
            nicknameChangesLeft: Math.max(0, 1 - nicknameChanges),
            isNewAccount: false,
            isAdmin: isAdminUser(accUid),
            mode: 'prod',
            save: playerSave,
          },
          200,
          origin
        );
      }

      let newUserId = 0;
      const { data: rpcId, error: rpcErr } = await db.rpc('allocate_web_user_id');
      if (!rpcErr && Number.isSafeInteger(Number(rpcId)) && Number(rpcId) > 0) {
        newUserId = Number(rpcId);
      } else {
        const randBytes = crypto.getRandomValues(new Uint32Array(1));
        newUserId = 9_000_000_000_000 + (randBytes[0] % 400_000_000) + 1;
      }

      const displayName = sanitizeWebDisplayName(rawMetaName, email);
      const authSeasonNum =
        Math.floor(Math.max(0, Date.now() - Date.UTC(2026, 10, 16, 0, 0, 0)) / (21 * 86_400_000)) + 1;
      const incomingSource = normalizeTrafficSourceTag(
        typeof body?.startParam === 'string' ? body.startParam : ''
      );
      const referralCode = generateReferralCode(newUserId, 0);

      const { error: playerInsErr } = await db.from('players').insert({
        user_id: newUserId,
        username: null,
        display_name: displayName,
        referral_code: referralCode,
        season_number: authSeasonNum,
        traffic_source: incomingSource,
        updated_at: nowIso,
      });
      if (playerInsErr) throw playerInsErr;

      const { error: accInsErr } = await db.from('web_accounts').insert({
        user_id: newUserId,
        email,
        password_hash: `oauth:google:${subId}`,
        created_at: nowIso,
        last_login_at: nowIso,
      });
      if (accInsErr) {
        await db.from('players').delete().eq('user_id', newUserId);
        throw accInsErr;
      }

      return json(
        {
          ok: true,
          token: await issueSession(newUserId),
          user: { id: newUserId, username: '', displayName, email },
          referralCode,
          nicknameChanges: 0,
          nicknameChangesLeft: 1,
          isNewAccount: true,
          isAdmin: isAdminUser(newUserId),
          mode: 'prod',
        },
        200,
        origin
      );
    }

    // --- Authenticated routes below -----------------------------------------
    const userId = await readSession(request);
    if (!userId) return json({ error: 'unauthorized' }, 401, origin);

    if (action === 'presence/ping' && request.method === 'POST') {
      const { data: meBan } = await db
        .from('players')
        .select('is_banned')
        .eq('user_id', userId)
        .maybeSingle();
      if (meBan?.is_banned) {
        return json({ ok: false, error: 'account_banned' }, 403, origin);
      }
      await touchPlayerPresence(userId);
      return json({ ok: true, serverNow: Date.now() }, 200, origin);
    }

    // --- One-time verified import from Moscow (RU) -> EU --------------------
    if (action === 'transfer/import-from-peer' && request.method === 'POST') {
      const body = await readBody(request, 12_000);
      const sourceRegion = body?.sourceRegion === 'ru' ? 'ru' : '';
      const sourceToken = typeof body?.sourceToken === 'string' ? body.sourceToken.trim() : '';
      if (sourceRegion !== 'ru' || !sourceToken || sourceToken.length > 2_000) {
        return json({ ok: false, error: 'invalid_source' }, 400, origin);
      }

      const dotIdx = sourceToken.lastIndexOf('.');
      if (dotIdx <= 0) {
        return json({ ok: false, error: 'invalid_source_token' }, 400, origin);
      }
      let sourceUid = 0;
      try {
        const b64 = sourceToken.slice(0, dotIdx).replace(/-/g, '+').replace(/_/g, '/');
        const pad = b64.length % 4 === 0 ? '' : '='.repeat(4 - (b64.length % 4));
        const rawJson = new TextDecoder().decode(
          Uint8Array.from(atob(b64 + pad), (c) => c.charCodeAt(0))
        );
        const payload = JSON.parse(rawJson) as { uid?: unknown };
        sourceUid = Number(payload?.uid || 0);
      } catch {
        sourceUid = 0;
      }
      if (!Number.isSafeInteger(sourceUid) || sourceUid !== userId) {
        return json({ ok: false, error: 'account_mismatch' }, 403, origin);
      }

      const [{ data: targetPlayer }, { data: targetSave }] = await Promise.all([
        db.from('players').select('is_banned, referral_code').eq('user_id', userId).maybeSingle(),
        db.from('saves').select('state').eq('user_id', userId).maybeSingle(),
      ]);
      if (targetPlayer?.is_banned) {
        return json({ ok: false, error: 'account_banned' }, 403, origin);
      }
      const existingTargetState =
        targetSave?.state && typeof targetSave.state === 'object' && !Array.isArray(targetSave.state)
          ? (targetSave.state as Record<string, unknown>)
          : null;
      if (existingTargetState && typeof existingTargetState.migratedFromRegion === 'string' && existingTargetState.migratedFromRegion) {
        return json({ ok: false, error: 'already_migrated' }, 409, origin);
      }

      const ruBaseUrl = (Deno.env.get('RU_SERVER_URL') || 'https://ru.cryptohobo.ru')
        .trim()
        .replace(/\/+$/, '');
      let peerSave: { state?: unknown; coins?: unknown } | null = null;
      try {
        const peerRes = await fetch(`${ruBaseUrl}/api/state`, {
          method: 'GET',
          headers: { Authorization: `Bearer ${sourceToken}` },
          signal: AbortSignal.timeout(8_000),
        });
        if (peerRes.status === 401 || peerRes.status === 403) {
          return json({ ok: false, error: 'source_auth_expired' }, 401, origin);
        }
        if (!peerRes.ok) {
          return json({ ok: false, error: 'source_unavailable' }, 502, origin);
        }
        const peerData = (await peerRes.json().catch(() => null)) as {
          save?: { state?: unknown; coins?: unknown } | null;
        } | null;
        peerSave = peerData?.save || null;
      } catch {
        return json({ ok: false, error: 'source_unreachable' }, 502, origin);
      }

      if (!peerSave || !peerSave.state || typeof peerSave.state !== 'object' || Array.isArray(peerSave.state) || !Array.isArray(peerSave.coins)) {
        return json({ ok: false, error: 'source_save_empty' }, 404, origin);
      }

      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const targetRefCode =
        typeof targetPlayer?.referral_code === 'string' && targetPlayer.referral_code
          ? targetPlayer.referral_code
          : generateReferralCode(userId, 0);
      const clonedState = structuredClone(peerSave.state) as Record<string, unknown>;
      clonedState.adminRevision = 0;
      clonedState.syndicateId = '';
      clonedState.customSyndicate = null;
      clonedState.clanXp = 0;
      clonedState.clanTreasury = 0;
      clonedState.clanContribTotal = 0;
      clonedState.clanUpgrades = {};
      clonedState.referral = {
        myCode: targetRefCode,
        invitees: [],
        claimedMilestoneIds: [],
        totalClaimedInvitees: 0,
        dailyClaimsCount: 0,
        dailyClaimsDate: nowIso.slice(0, 10),
        lastClaimAtMs: 0,
      };

      const verified = sanitizeAndVerifySync({
        existingState: clonedState,
        existingCoins: peerSave.coins,
        existingUpdatedAtMs: nowMs,
        incomingState: clonedState,
        incomingCoins: peerSave.coins,
        isInClan: false,
        serverReferralCode: targetRefCode,
        nowMs,
        isAdmin: false,
      });
      if (!verified.ok) {
        return json({ ok: false, error: 'invalid_source_save' }, 422, origin);
      }

      const prevTargetRev = Math.max(0, Math.floor(Number(existingTargetState?.adminRevision) || 0));
      const prevTargetSeq = Math.max(0, Math.floor(Number(existingTargetState?.saveSeq) || 0));
      const peerSeq = Math.max(0, Math.floor(Number(clonedState.saveSeq) || 0));
      const finalState: Record<string, unknown> = {
        ...verified.verifiedState,
        adminRevision: prevTargetRev + 1,
        saveSeq: Math.max(prevTargetSeq, peerSeq) + 1,
        migratedFromRegion: 'ru',
        migratedAtMs: nowMs,
      };

      const { error: saveErr } = await db.from('saves').upsert(
        {
          user_id: userId,
          state: finalState,
          coins: verified.verifiedCoins,
          updated_at: nowIso,
        },
        { onConflict: 'user_id' }
      );
      if (saveErr) throw saveErr;

      const coreUpdate: Record<string, unknown> = {
        lang: verified.lang,
        balance: verified.balance,
        net_worth: verified.netWorth,
        season_points: verified.seasonPoints,
        season_number: verified.seasonNumber,
        league_id: verified.leagueId,
        syndicate_tag: null,
        score_verified: true,
        last_verified_at: nowIso,
        updated_at: nowIso,
      };
      if (verified.avatar) coreUpdate.avatar = verified.avatar;
      await db.from('players').update(coreUpdate).eq('user_id', userId);

      return json(
        {
          ok: true,
          migratedFromRegion: 'ru',
          save: {
            state: finalState,
            coins: verified.verifiedCoins,
            updated_at: nowIso,
          },
        },
        200,
        origin
      );
    }

    // --- Cloud save sync (recovery snapshot + referral qualification check) -
    if (action === 'sync' && request.method === 'POST') {
      const body = await readBody(request);
      if (!body || !body.state || typeof body.state !== 'object' || Array.isArray(body.state)) {
        return json({ error: 'invalid_snapshot' }, 400, origin);
      }
      const snapshotState = body.state as Record<string, unknown>;
      const coins = Array.isArray(body.coins) ? body.coins.slice(0, 20) : [];
      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();

      const [playerFullRes, { data: existingSave }, { data: invitedRefsRows }, { data: myRefBindRow }] =
        await Promise.all([
          db
            .from('players')
            .select('is_banned, cheat_strikes, cheat_reason, syndicate_tag, referral_code, first_trades_count')
            .eq('user_id', userId)
            .maybeSingle(),
          db.from('saves').select('state, coins, updated_at').eq('user_id', userId).maybeSingle(),
          db
            .from('referrals')
            .select('invitee_user_id, qualified, inviter_reward_claimed')
            .eq('inviter_user_id', userId),
          db
            .from('referrals')
            .select('referral_code')
            .eq('invitee_user_id', userId)
            .maybeSingle(),
        ]);

      let playerRow: {
        is_banned?: boolean | null;
        cheat_strikes?: number | null;
        cheat_reason?: string | null;
        syndicate_tag?: string | null;
        referral_code?: string | null;
        first_trades_count?: number | null;
      } | null = playerFullRes.data;
      if (playerFullRes.error) {
        const { data: playerBasic } = await db
          .from('players')
          .select('is_banned, cheat_strikes, cheat_reason, syndicate_tag, referral_code')
          .eq('user_id', userId)
          .maybeSingle();
        playerRow = playerBasic;
      }

      if (playerRow?.is_banned) {
        return json(
          { ok: false, error: 'account_banned', reason: playerRow.cheat_reason || 'integrity_violation' },
          403,
          origin
        );
      }

      const existingState =
        existingSave?.state && typeof existingSave.state === 'object' && !Array.isArray(existingSave.state)
          ? (existingSave.state as Record<string, unknown>)
          : null;

      // Never let a stale queued client sync overwrite a freshly credited Telegram Stars purchase or Admin Grant
      const existingDonate =
        existingState?.donate && typeof existingState.donate === 'object'
          ? (existingState.donate as Record<string, unknown>)
          : null;
      const serverChargeIds = Array.isArray(existingDonate?.claimedChargeIds)
        ? existingDonate.claimedChargeIds.filter((x): x is string => typeof x === 'string')
        : [];
      const clientDonate =
        snapshotState.donate && typeof snapshotState.donate === 'object'
          ? (snapshotState.donate as Record<string, unknown>)
          : null;
      const clientChargeSet = new Set(
        Array.isArray(clientDonate?.claimedChargeIds)
          ? clientDonate.claimedChargeIds.filter((x): x is string => typeof x === 'string')
          : []
      );
      const existingAdminRev = Math.floor(Number(existingState?.adminRevision) || 0);
      const clientAdminRev = Math.floor(Number(snapshotState.adminRevision) || 0);
      if (existingAdminRev > clientAdminRev || serverChargeIds.some((cid) => !clientChargeSet.has(cid))) {
        await touchPlayerPresence(userId);
        return json(
          {
            ok: true,
            authoritative: false,
            skippedStale: true,
            serverState: existingState,
            serverCoins: Array.isArray(existingSave?.coins) ? existingSave.coins : [],
          },
          200,
          origin
        );
      }

      // Guard against stale saves from another device or stale background session
      if (existingState) {
        const existingSaveSeq = Math.max(0, Math.floor(Number(existingState.saveSeq) || 0));
        const incomingSaveSeq = Math.max(0, Math.floor(Number(snapshotState.saveSeq) || 0));
        if (existingSaveSeq > incomingSaveSeq && existingSaveSeq > 0) {
          await touchPlayerPresence(userId);
          return json(
            {
              ok: true,
              authoritative: false,
              skippedStale: true,
              serverState: existingState,
              serverCoins: Array.isArray(existingSave?.coins) ? existingSave.coins : [],
            },
            200,
            origin
          );
        }

        // Guard against an untouched fresh Day-1 client accidentally overwriting a real cloud save
        const existingStats =
          existingState.stats && typeof existingState.stats === 'object'
            ? (existingState.stats as Record<string, unknown>)
            : {};
        const existingHasProgress =
          Number(existingState.day || 1) >= 2 ||
          Number(existingStats.tradesCount || 0) >= 2 ||
          Number(existingStats.p2pDealsCount || 0) >= 1 ||
          Number(existingStats.jobsDone || 0) >= 1 ||
          (Array.isArray(existingState.seasonPassClaimedFree) && existingState.seasonPassClaimedFree.length > 0) ||
          Number(existingState.balance || 0) > 150 ||
          Boolean(existingState.tutorialDone);
        const incomingStats =
          snapshotState.stats && typeof snapshotState.stats === 'object'
            ? (snapshotState.stats as Record<string, unknown>)
            : {};
        const incomingIsUntouchedDay1 =
          Number(snapshotState.day || 1) <= 1 &&
          Number(incomingStats.tradesCount || 0) === 0 &&
          Number(incomingStats.jobsDone || 0) === 0 &&
          !snapshotState.tutorialDone &&
          Number(snapshotState.balance || 0) <= 150;
        if (existingHasProgress && incomingIsUntouchedDay1) {
          await touchPlayerPresence(userId);
          return json(
            {
              ok: true,
              authoritative: false,
              skippedStale: true,
              serverState: existingState,
              serverCoins: Array.isArray(existingSave?.coins) ? existingSave.coins : [],
            },
            200,
            origin
          );
        }
      }

      const existingUpdatedAtMs = existingSave?.updated_at ? Date.parse(existingSave.updated_at) || nowMs : nowMs;
      const isInClan = Boolean(
        typeof playerRow?.syndicate_tag === 'string' && playerRow.syndicate_tag.trim().length > 0
      );
      const lookbackSec = existingSave
        ? Math.max(180, Math.min(1800, Math.ceil((nowMs - existingUpdatedAtMs) / 1000) + 120))
        : 180;
      const authoritativeMarket = sharedServerMarket.getVerificationContext(nowMs, marketSecret, lookbackSec);
      const serverReferralData = {
        inviteeIds: (invitedRefsRows || []).map((r) => `tg_${r.invitee_user_id}`),
        qualifiedInviteeIds: (invitedRefsRows || [])
          .filter((r) => Boolean(r.qualified))
          .map((r) => `tg_${r.invitee_user_id}`),
        claimedInviteeIds: (invitedRefsRows || [])
          .filter((r) => Boolean(r.inviter_reward_claimed))
          .map((r) => `tg_${r.invitee_user_id}`),
        boundReferralCode: typeof myRefBindRow?.referral_code === 'string' ? myRefBindRow.referral_code : null,
      };
      const verified = sanitizeAndVerifySync({
        existingState,
        existingCoins: Array.isArray(existingSave?.coins) ? existingSave.coins : null,
        existingUpdatedAtMs,
        incomingState: snapshotState,
        incomingCoins: coins,
        isInClan,
        serverReferralCode: typeof playerRow?.referral_code === 'string' ? playerRow.referral_code : null,
        serverReferralData,
        nowMs,
        isAdmin: isAdminUser(userId),
        authoritativeMarket,
      });

      if (!verified.ok && !isAdminUser(userId)) {
        const nextStrikes = (Number(playerRow?.cheat_strikes) || 0) + 1;
        const nowBanned = nextStrikes >= ANTI_CHEAT_BAN_THRESHOLD;
        await db
          .from('players')
          .update({
            cheat_strikes: nextStrikes,
            cheat_reason: verified.reason || 'integrity_violation',
            score_verified: false,
            is_banned: nowBanned,
            updated_at: nowIso,
          })
          .eq('user_id', userId);
        return json(
          {
            ok: false,
            error: 'integrity_violation',
            reason: verified.reason || 'integrity_violation',
            banned: nowBanned,
            strikes: nextStrikes,
            serverState: existingState,
            serverCoins: Array.isArray(existingSave?.coins) ? existingSave.coins : null,
          },
          422,
          origin
        );
      }

      const { error } = await db.from('saves').upsert(
        {
          user_id: userId,
          state: verified.verifiedState,
          coins: verified.verifiedCoins,
          updated_at: nowIso,
        },
        { onConflict: 'user_id' }
      );
      if (error) throw error;

      const coreProfileUpdate: Record<string, unknown> = {
        lang: verified.lang,
        balance: verified.balance,
        net_worth: verified.netWorth,
        season_points: verified.seasonPoints,
        season_number: verified.seasonNumber,
        league_id: verified.leagueId,
        syndicate_tag: verified.syndicateTag || null,
        score_verified: true,
        last_verified_at: nowIso,
        updated_at: nowIso,
      };
      if (verified.avatar) coreProfileUpdate.avatar = verified.avatar;

      const fullProfileUpdate: Record<string, unknown> = {
        ...coreProfileUpdate,
        first_trades_count: Math.max(
          Math.max(0, Math.trunc(Number(playerRow?.first_trades_count) || 0)),
          Math.max(0, Math.trunc(Number(verified.tradesCount) || 0))
        ),
      };
      if (typeof snapshotState.tgNotificationsEnabled === 'boolean') {
        fullProfileUpdate.tg_notifications_enabled = snapshotState.tgNotificationsEnabled;
      }

      const { error: profileUpdErr } = await db
        .from('players')
        .update(fullProfileUpdate)
        .eq('user_id', userId);
      if (profileUpdErr) {
        const { error: coreUpdErr } = await db
          .from('players')
          .update(coreProfileUpdate)
          .eq('user_id', userId);
        if (coreUpdErr) throw coreUpdErr;
      }

      // Persist newly claimed inviter rewards back to referrals table for cross-device consistency
      if (verified.newlyClaimedInviteeUserIds.length > 0) {
        await db
          .from('referrals')
          .update({ inviter_reward_claimed: true })
          .eq('inviter_user_id', userId)
          .in('invitee_user_id', verified.newlyClaimedInviteeUserIds)
          .eq('qualified', true);
      }

      // Mark referral qualified if invitee crossed day >= 2, trades >= 3, grossAssets >= 150
      if (verified.day >= 2 && verified.tradesCount >= 3 && verified.grossAssets >= 150) {
        await db
          .from('referrals')
          .update({ qualified: true, qualified_at: nowIso })
          .eq('invitee_user_id', userId)
          .eq('qualified', false);
      }

      // Persist bounded profitable-trade clan XP deltas directly onto authoritative clans.clan_xp
      const activeClanTag =
        typeof playerRow?.syndicate_tag === 'string'
          ? playerRow.syndicate_tag.trim().toUpperCase().slice(0, 4)
          : '';
      if (activeClanTag.length >= 2 && existingState && typeof existingState === 'object') {
        const prevStats = (existingState.stats && typeof existingState.stats === 'object'
          ? existingState.stats
          : {}) as Record<string, unknown>;
        const nextStats = (verified.verifiedState.stats && typeof verified.verifiedState.stats === 'object'
          ? verified.verifiedState.stats
          : {}) as Record<string, unknown>;
        const prevXp = Math.max(0, Math.round(Number(existingState.clanXp || 0)));
        const nextXp = Math.max(0, Math.round(Number(verified.verifiedState.clanXp || 0)));
        const prevContrib = Math.max(0, Number(existingState.clanContribTotal || 0));
        const nextContrib = Math.max(0, Number(verified.verifiedState.clanContribTotal || 0));
        const tradesGain = Math.max(
          0,
          Math.min(40, Math.trunc(Number(nextStats.tradesCount || 0)) - Math.trunc(Number(prevStats.tradesCount || 0)))
        );
        const prevMiniWins =
          Math.max(0, Math.trunc(Number(prevStats.mafiaWins || 0))) +
          Math.max(0, Math.trunc(Number(prevStats.battleshipWins || 0))) +
          Math.max(0, Math.trunc(Number(prevStats.raceWins || 0)));
        const nextMiniWins =
          Math.max(0, Math.trunc(Number(nextStats.mafiaWins || 0))) +
          Math.max(0, Math.trunc(Number(nextStats.battleshipWins || 0))) +
          Math.max(0, Math.trunc(Number(nextStats.raceWins || 0)));
        const miniWinsGain = Math.max(0, Math.min(10, nextMiniWins - prevMiniWins));

        // Only credit trade-earned XP (donations go through authoritative /clans/contribute)
        const tradeXpDelta =
          tradesGain > 0 && nextContrib <= prevContrib + 0.01 && nextXp > prevXp
            ? Math.min(80, Math.min(tradesGain * 12, nextXp - prevXp))
            : 0;

        if (tradeXpDelta > 0 || tradesGain > 0 || miniWinsGain > 0) {
          const { data: clanWcRow, error: clanWcErr } = await db
            .from('clans')
            .select('clan_xp, weekly_contracts')
            .eq('tag', activeClanTag)
            .maybeSingle();
          if (!clanWcErr && clanWcRow) {
            const curClanXp = Math.max(0, Math.round(Number(clanWcRow.clan_xp ?? 100)));
            const curWeekKey = getServerIsoWeekKey();
            const nextWc = normalizeClanWeeklyContracts(clanWcRow.weekly_contracts, curWeekKey);
            nextWc.trades += tradesGain;
            nextWc.minigames += miniWinsGain;
            await db
              .from('clans')
              .update({
                clan_xp: curClanXp + tradeXpDelta,
                weekly_contracts: nextWc,
              })
              .eq('tag', activeClanTag);
          } else if (tradeXpDelta > 0) {
            const { data: clanXpRow, error: clanXpErr } = await db
              .from('clans')
              .select('clan_xp')
              .eq('tag', activeClanTag)
              .maybeSingle();
            if (!clanXpErr && clanXpRow) {
              const curClanXp = Math.max(0, Math.round(Number(clanXpRow.clan_xp ?? 100)));
              await db
                .from('clans')
                .update({ clan_xp: curClanXp + tradeXpDelta })
                .eq('tag', activeClanTag);
            }
          }
        }
      }

      return json({ ok: true, authoritative: true }, 200, origin);
    }

    // --- One-time account nickname change (strictly enforced 1x limit) ------
    if (action === 'profile/nickname' && request.method === 'POST') {
      const body = await readBody(request, 2_000);
      const validated = validateAndNormalizeAccountNickname(body?.nickname);
      if (!validated.ok) {
        return json({ ok: false, error: validated.error }, 400, origin);
      }

      const { data: curRow, error: curErr } = await db
        .from('players')
        .select('display_name, nickname_changes, is_banned, cheat_reason')
        .eq('user_id', userId)
        .maybeSingle();
      if (curErr) {
        return json({ ok: false, error: 'nickname_not_migrated' }, 503, origin);
      }
      if (!curRow) {
        return json({ ok: false, error: 'player_not_found' }, 404, origin);
      }
      if (curRow.is_banned) {
        return json(
          { ok: false, error: 'account_banned', reason: curRow.cheat_reason || 'integrity_violation' },
          403,
          origin
        );
      }
      if (Math.trunc(Number(curRow.nickname_changes) || 0) >= 1) {
        return json(
          { ok: false, error: 'nickname_limit_reached', nicknameChanges: 1, nicknameChangesLeft: 0 },
          409,
          origin
        );
      }
      if (String(curRow.display_name || '').trim() === validated.nickname) {
        return json({ ok: false, error: 'same_nickname' }, 400, origin);
      }

      const escapedNick = validated.nickname.replace(/[\\%_]/g, (m) => `\\${m}`);
      const targetNickLower = validated.nickname.toLowerCase();
      const { data: takenRows } = await db
        .from('players')
        .select('user_id, display_name')
        .ilike('display_name', escapedNick)
        .neq('user_id', userId)
        .limit(10);
      const nickTaken = Array.isArray(takenRows)
        ? takenRows.some(
            (row) => String(row.display_name || '').trim().toLowerCase() === targetNickLower
          )
        : false;
      if (nickTaken) {
        return json({ ok: false, error: 'nickname_taken' }, 409, origin);
      }

      const nowIso = new Date().toISOString();
      const { data: updatedRows, error: updErr } = await db
        .from('players')
        .update({
          display_name: validated.nickname,
          nickname_changes: 1,
          nickname_changed_at: nowIso,
          updated_at: nowIso,
        })
        .eq('user_id', userId)
        .eq('nickname_changes', 0)
        .select('display_name, nickname_changes');
      if (updErr) {
        return json({ ok: false, error: 'nickname_not_migrated' }, 503, origin);
      }
      const updated = Array.isArray(updatedRows) ? updatedRows[0] : null;
      if (!updated) {
        return json(
          { ok: false, error: 'nickname_limit_reached', nicknameChanges: 1, nicknameChangesLeft: 0 },
          409,
          origin
        );
      }

      // Keep clan founder display name in sync if this player founded a clan
      await db.from('clans').update({ founder_name: updated.display_name }).eq('founder_user_id', userId);

      return json(
        {
          ok: true,
          displayName: updated.display_name,
          nicknameChanges: 1,
          nicknameChangesLeft: 0,
        },
        200,
        origin
      );
    }

    // --- Telegram Bot Notification Preference Toggle ------------------------
    if (action === 'settings/notifications' && request.method === 'POST') {
      const body = await readBody(request, 1_000);
      const enabled = body?.enabled !== false;
      try {
        await db
          .from('players')
          .update({ tg_notifications_enabled: enabled, updated_at: new Date().toISOString() })
          .eq('user_id', userId);
      } catch {
        // Ignore if column not yet migrated
      }
      return json({ ok: true, enabled }, 200, origin);
    }

    // --- In-app Account & Cloud Data Deletion (Google Play compliant) -------
    if (action === 'account/delete' && request.method === 'POST') {
      const body = await readBody(request, 2_000);
      if (!body || body.confirm !== 'DELETE') {
        return json({ ok: false, error: 'confirm_required' }, 400, origin);
      }
      const nowIso = new Date().toISOString();
      const [{ data: pRow }, { data: webAccRow }] = await Promise.all([
        db.from('players').select('user_id, syndicate_tag').eq('user_id', userId).maybeSingle(),
        db.from('web_accounts').select('email').eq('user_id', userId).maybeSingle(),
      ]);
      if (!pRow) {
        return json({ ok: false, error: 'player_not_found' }, 404, origin);
      }

      const prevTag = String(pRow.syndicate_tag || '')
        .trim()
        .toUpperCase()
        .slice(0, 4);
      if (prevTag) {
        const { data: clanRow } = await db
          .from('clans')
          .select('founder_user_id, member_roles')
          .eq('tag', prevTag)
          .maybeSingle();
        if (clanRow) {
          const isFounder = String(clanRow.founder_user_id || '') === String(userId);
          const nextRoles =
            clanRow.member_roles &&
            typeof clanRow.member_roles === 'object' &&
            !Array.isArray(clanRow.member_roles)
              ? { ...(clanRow.member_roles as Record<string, unknown>) }
              : {};
          delete nextRoles[String(userId)];
          if (isFounder) {
            let { data: others, error: othErr } = await db
              .from('players')
              .select('user_id, display_name, season_points, net_worth, clan_joined_at, created_at')
              .eq('syndicate_tag', prevTag)
              .neq('user_id', userId)
              .eq('is_banned', false);
            if (othErr) {
              const legacyOth = await db
                .from('players')
                .select('user_id, display_name, season_points, net_worth, created_at')
                .eq('syndicate_tag', prevTag)
                .neq('user_id', userId)
                .eq('is_banned', false);
              others = legacyOth.data as typeof others;
            }
            if (!others || others.length === 0) {
              await db.from('chat_messages').delete().eq('channel', 'clan').eq('clan_tag', prevTag);
              await db.from('clan_invites').delete().eq('clan_tag', prevTag);
              await db.from('clans').delete().eq('tag', prevTag);
            } else {
              const candidates = others.map((cand) => {
                const roleId = normalizeClanRole(nextRoles[String(cand.user_id)]);
                const rank = CLAN_ROLE_RANK[roleId] || 1;
                const joinedIso = cand.clan_joined_at || cand.created_at || '9999-12-31T00:00:00.000Z';
                const joinedMs = Number.isFinite(Date.parse(String(joinedIso)))
                  ? Date.parse(String(joinedIso))
                  : Number.MAX_SAFE_INTEGER;
                return { ...cand, rank, joinedMs };
              });
              candidates.sort(
                (a, b) =>
                  b.rank - a.rank ||
                  a.joinedMs - b.joinedMs ||
                  Number(b.season_points || 0) - Number(a.season_points || 0) ||
                  Number(b.net_worth || 0) - Number(a.net_worth || 0)
              );
              const successor = candidates[0];
              delete nextRoles[String(successor.user_id)];
              await db
                .from('clans')
                .update({
                  founder_user_id: successor.user_id,
                  founder_name: String(successor.display_name || 'CryptoBum'),
                  member_roles: nextRoles,
                })
                .eq('tag', prevTag);
            }
          } else {
            await db.from('clans').update({ member_roles: nextRoles }).eq('tag', prevTag);
          }
        }
      }

      const webEmail = String(webAccRow?.email || '').trim().toLowerCase();
      await Promise.all([
        webEmail
          ? db.from('email_verification_codes').delete().eq('email', webEmail)
          : Promise.resolve({ error: null }),
        db
          .from('clan_invites')
          .delete()
          .or(`invitee_user_id.eq.${userId},inviter_user_id.eq.${userId}`),
        db
          .from('p2p_orders')
          .update({ status: 'cancelled', updated_at: nowIso })
          .eq('maker_user_id', userId)
          .eq('status', 'open'),
        db
          .from('p2p_settlements')
          .update({ claimed_at: nowIso })
          .eq('user_id', userId)
          .is('claimed_at', null),
      ]);

      const { error: delErr } = await db.from('players').delete().eq('user_id', userId);
      if (delErr) throw delErr;
      return json({ ok: true, deleted: true }, 200, origin);
    }

    // --- Authenticated Allowlisted Game Event Bot Push ----------------------
    if (action === 'notify/event' && request.method === 'POST') {
      const body = await readBody(request, 2_000);
      if (!body || typeof body !== 'object') {
        return json({ ok: false, error: 'invalid_payload' }, 400, origin);
      }
      const rawType = typeof body.eventType === 'string' ? body.eventType.trim() : '';
      const allowedTypes = new Set(['limit_filled', 'futures_closed', 'side_job_done', 'weekend_sprint']);
      if (!allowedTypes.has(rawType)) {
        return json({ ok: false, error: 'unsupported_event' }, 400, origin);
      }

      const nowMs = Date.now();
      const cooldownMs = rawType === 'weekend_sprint' ? 12 * 3_600_000 : 3 * 60_000;
      const rateKey = `${userId}:${rawType}`;
      const lastSentAt = efNotifyEventCooldowns.get(rateKey) || 0;
      if (nowMs - lastSentAt < cooldownMs) {
        return json({ ok: true, throttled: true }, 200, origin);
      }
      if (efNotifyEventCooldowns.size > 5_000) {
        const cutoff = nowMs - 12 * 3_600_000;
        for (const [k, ts] of efNotifyEventCooldowns.entries()) {
          if (ts < cutoff) efNotifyEventCooldowns.delete(k);
        }
      }
      efNotifyEventCooldowns.set(rateKey, nowMs);

      const rawCoin = typeof body.coinId === 'string' ? body.coinId.trim().toUpperCase() : '';
      const coin = /^[A-Z0-9]{2,6}$/.test(rawCoin) ? rawCoin : 'CRYPTO';
      const rawSide = typeof body.side === 'string' ? body.side.trim().toLowerCase() : '';
      const side = rawSide === 'buy' || rawSide === 'sell' || rawSide === 'long' || rawSide === 'short' ? rawSide : '';
      const rawReason = typeof body.reason === 'string' ? body.reason.trim().toLowerCase() : '';
      const reason = rawReason === 'tp' || rawReason === 'sl' || rawReason === 'liq' ? rawReason : '';
      const rawPnl = typeof body.pnlUsd === 'number' && Number.isFinite(body.pnlUsd)
        ? Math.max(-1_000_000, Math.min(1_000_000, Math.round(body.pnlUsd * 100) / 100))
        : null;
      const pnlStr = rawPnl !== null ? `${rawPnl >= 0 ? '+' : '-'}$${Math.abs(rawPnl).toLocaleString('en-US', { maximumFractionDigits: 2 })}` : '';

      let text = '';
      let title = 'CryptoHobo';
      let category = 'trade';
      let buttonLabel = '📈 Открыть биржу';
      if (rawType === 'limit_filled') {
        const sideLabel = side === 'sell' ? 'ПРОДАЖА' : 'ПОКУПКА';
        title = `📌 Лимитник исполнен (${coin})`;
        text = `📌 Лимитный ордер ${sideLabel} по ${coin} сработал в CryptoHobo! Зайди на биржу проверить позицию.`;
        category = 'trade';
        buttonLabel = '📈 Открыть биржу';
      } else if (rawType === 'futures_closed') {
        const dirLabel = side === 'short' ? 'SHORT' : 'LONG';
        const reasonLabel = reason === 'tp' ? 'Take-Profit 🎯' : reason === 'sl' ? 'Stop-Loss 🛡️' : 'Ликвидация 💀';
        title = `⚡ Фьючерс закрыт (${coin})`;
        text = `⚡ Фьючерс ${dirLabel} ${coin} закрыт (${reasonLabel})${pnlStr ? `: ${pnlStr}` : ''}.`;
        category = 'trade';
        buttonLabel = '⚡ Открыть фьючерсы';
      } else if (rawType === 'side_job_done') {
        title = '💼 Подработка завершена';
        text = `💼 Твоя подработка в CryptoHobo завершена${pnlStr ? ` (${pnlStr})` : ''}! Зайди забрать награду и запустить новую.`;
        category = 'work';
        buttonLabel = '💼 Открыть подработки';
      } else {
        title = '🏁 Спринт выходных открыт!';
        text = '🏁 Стартовал Спринт выходных в CryptoHobo! Торгуй и играй в мини-игры за x1.35 бонус и награды уик-энда.';
        category = 'season';
        buttonLabel = '🏁 Открыть спринт';
      }

      void notifyPlayerViaTelegramBot(userId, text, buttonLabel, { category, title });
      return json({ ok: true, sent: true }, 200, origin);
    }

    // --- APK / Mobile Phone Notifications (Inbox + FCM device token) --------
    if (action === 'notifications/inbox' && request.method === 'GET') {
      const cutoffIso = new Date(Date.now() - 7 * 86_400_000).toISOString();
      const { data: rows, error: inboxErr } = await db
        .from('player_notifications')
        .select('id, category, title, body, created_at')
        .eq('user_id', userId)
        .is('delivered_at', null)
        .gte('created_at', cutoffIso)
        .order('id', { ascending: true })
        .limit(20);
      if (inboxErr) {
        return json({ ok: true, items: [] }, 200, origin);
      }
      return json(
        {
          ok: true,
          items: (rows || []).map((r) => ({
            id: Number(r.id),
            category: String(r.category || 'general'),
            title: String(r.title || 'CryptoHobo'),
            body: String(r.body || ''),
            createdAt: String(r.created_at || ''),
          })),
        },
        200,
        origin
      );
    }

    if (action === 'notifications/ack' && request.method === 'POST') {
      const body = await readBody(request, 4_000);
      const rawIds = Array.isArray(body?.ids) ? body.ids : [];
      const ids = rawIds
        .map((v) => Math.trunc(Number(v)))
        .filter((n) => Number.isSafeInteger(n) && n > 0)
        .slice(0, 50);
      if (ids.length > 0) {
        await db
          .from('player_notifications')
          .update({ delivered_at: new Date().toISOString() })
          .eq('user_id', userId)
          .is('delivered_at', null)
          .in('id', ids);
      }
      return json({ ok: true, acked: ids.length }, 200, origin);
    }

    if (action === 'notifications/device-token' && request.method === 'POST') {
      const body = await readBody(request, 4_000);
      const token = typeof body?.token === 'string' ? body.token.trim() : '';
      const platformRaw = typeof body?.platform === 'string' ? body.platform.trim().toLowerCase() : 'android';
      const platform = platformRaw === 'ios' || platformRaw === 'web' ? platformRaw : 'android';
      if (!token || token.length < 20 || token.length > 512) {
        return json({ ok: false, error: 'invalid_token' }, 400, origin);
      }
      await db.from('player_device_tokens').upsert(
        {
          user_id: userId,
          token,
          platform,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'token' }
      );
      return json({ ok: true }, 200, origin);
    }

    if (action === 'notifications/device-token' && request.method === 'DELETE') {
      const body = (await readBody(request, 4_000)) || {};
      const token = typeof body.token === 'string' ? body.token.trim() : '';
      if (token) {
        await db
          .from('player_device_tokens')
          .delete()
          .eq('user_id', userId)
          .eq('token', token);
      } else {
        await db.from('player_device_tokens').delete().eq('user_id', userId);
      }
      return json({ ok: true }, 200, origin);
    }

    // --- Lightweight Mini-Games Waiting Rooms Counter -----------------------
    if (action === 'minigames/summary' && request.method === 'GET') {
      const cutoff = new Date(Date.now() - 3 * 3600_000).toISOString();
      const [mRes, bRes, rRes] = await Promise.all([
        db
          .from('mafia_rooms')
          .select('id', { count: 'exact', head: true })
          .eq('is_public', true)
          .eq('status', 'lobby')
          .gte('updated_at', cutoff),
        db
          .from('battleship_rooms')
          .select('id', { count: 'exact', head: true })
          .eq('is_public', true)
          .eq('status', 'waiting')
          .gte('updated_at', cutoff),
        db
          .from('race_rooms')
          .select('id', { count: 'exact', head: true })
          .eq('is_public', true)
          .eq('status', 'waiting')
          .gte('updated_at', cutoff),
      ]);
      const waitingMafia = Math.max(0, Number(mRes.count) || 0);
      const waitingBattleship = Math.max(0, Number(bRes.count) || 0);
      const waitingRace = Math.max(0, Number(rRes.count) || 0);
      return json(
        {
          ok: true,
          waitingMafia,
          waitingBattleship,
          waitingRace,
          totalWaiting: waitingMafia + waitingBattleship + waitingRace,
        },
        200,
        origin
      );
    }

    // --- Cloud save fetch ---------------------------------------------------
    if (action === 'state' && request.method === 'GET') {
      await touchPlayerPresence(userId);
      const playerSave = await loadPlayerSave(userId);
      const market = sharedServerMarket.getSnapshot(Date.now(), marketSecret, null);
      const mergedSave = playerSave
        ? {
            ...playerSave,
            coins: market.mode === 'full' ? market.coins : playerSave.coins,
          }
        : null;
      return json({ save: mergedSave, market }, 200, origin);
    }

    // --- Live season & all-time leaderboard ---------------------------------
    if (action === 'leaderboard' && request.method === 'GET') {
      const rawSeason = Number(url.searchParams.get('season') || 1);
      const rawLimit = Number(url.searchParams.get('limit') || 100);
      const scope = url.searchParams.get('scope') === 'all' ? 'all' : 'season';
      const season = Math.max(1, Math.min(1_000_000, Number.isFinite(rawSeason) ? Math.trunc(rawSeason) : 1));
      const limit = Math.max(1, Math.min(500, Number.isFinite(rawLimit) ? Math.trunc(rawLimit) : 100));
      let query = db
        .from('players')
        .select('user_id, season_number, season_points, net_worth, display_name, avatar, syndicate_tag, updated_at', {
          count: 'exact',
        })
        .eq('is_banned', false)
        .eq('score_verified', true);
      if (scope === 'all') {
        query = query
          .order('net_worth', { ascending: false })
          .order('season_points', { ascending: false })
          .order('updated_at', { ascending: false });
      } else {
        query = query
          .eq('season_number', season)
          .order('season_points', { ascending: false })
          .order('net_worth', { ascending: false })
          .order('updated_at', { ascending: false });
      }
      const { data: scores, error, count } = await query.limit(limit);
      if (error) throw error;

      const nowMs = Date.now();
      const mapRow = (score: {
        user_id: number | string;
        display_name?: string | null;
        avatar?: string | null;
        syndicate_tag?: string | null;
        season_points?: number | null;
        net_worth?: number | null;
        updated_at?: string | null;
      }) => {
        const isOnline = isWithinOnlineWindow(score.updated_at, nowMs);
        return {
          id: String(score.user_id),
          nick: score.display_name || 'CryptoBum',
          avatar: score.avatar || '👤',
          tag: score.syndicate_tag || '',
          points: Number(score.season_points || 0),
          netWorth: Number(score.net_worth || 0),
          isPlayer: String(score.user_id) === String(userId),
          isOnline,
          lastSeenAt: score.updated_at || null,
        };
      };

      const rows = (scores || []).map(mapRow);
      const idxInRows = rows.findIndex((r) => r.isPlayer);
      let myRank: number | null = idxInRows >= 0 ? idxInRows + 1 : null;
      let myEntry: ReturnType<typeof mapRow> | null = idxInRows >= 0 ? rows[idxInRows] : null;

      if (myRank === null) {
        const { data: meRow } = await db
          .from('players')
          .select('user_id, season_number, season_points, net_worth, display_name, avatar, syndicate_tag, updated_at, is_banned, score_verified')
          .eq('user_id', userId)
          .maybeSingle();
        if (
          meRow &&
          !meRow.is_banned &&
          meRow.score_verified &&
          (scope === 'all' || Number(meRow.season_number) === season)
        ) {
          const myPts = Number(meRow.season_points || 0);
          const myNw = Number(meRow.net_worth || 0);
          let aheadQuery = db
            .from('players')
            .select('user_id', { count: 'exact', head: true })
            .eq('is_banned', false)
            .eq('score_verified', true);
          if (scope === 'all') {
            aheadQuery = aheadQuery.or(`net_worth.gt.${myNw},and(net_worth.eq.${myNw},season_points.gt.${myPts})`);
          } else {
            aheadQuery = aheadQuery
              .eq('season_number', season)
              .or(`season_points.gt.${myPts},and(season_points.eq.${myPts},net_worth.gt.${myNw})`);
          }
          const { count: aheadCount } = await aheadQuery;
          myRank = Math.max(rows.length + 1, (Number(aheadCount) || 0) + 1);
          myEntry = mapRow(meRow);
        }
      }

      return json(
        {
          season,
          scope,
          totalPlayers: Math.max(rows.length, Number(count) || rows.length),
          rows,
          myRank,
          myEntry,
        },
        200,
        origin
      );
    }

    // --- Live Copy Trading roster from Top leaderboard ----------------------
    if (action === 'copy-traders' && request.method === 'GET') {
      const rawSeason = Number(url.searchParams.get('season') || 1);
      const rawLimit = Number(url.searchParams.get('limit') || 12);
      const season = Math.max(1, Math.min(1_000_000, Number.isFinite(rawSeason) ? Math.trunc(rawSeason) : 1));
      const limit = Math.max(1, Math.min(25, Number.isFinite(rawLimit) ? Math.trunc(rawLimit) : 12));
      const { data: scores, error } = await db
        .from('players')
        .select('user_id, season_points, net_worth, display_name, avatar, syndicate_tag, updated_at')
        .eq('season_number', season)
        .eq('is_banned', false)
        .eq('score_verified', true)
        .order('season_points', { ascending: false })
        .order('net_worth', { ascending: false })
        .order('updated_at', { ascending: true })
        .limit(limit + 5);
      if (error) throw error;

      const userIds = (scores || []).map((s) => s.user_id).filter(Boolean);
      const saveMap = new Map<number, Record<string, unknown>>();
      if (userIds.length > 0) {
        const { data: saveRows } = await db
          .from('saves')
          .select('user_id, state')
          .in('user_id', userIds);
        for (const row of saveRows || []) {
          if (row.state && typeof row.state === 'object' && !Array.isArray(row.state)) {
            saveMap.set(Number(row.user_id), row.state as Record<string, unknown>);
          }
        }
      }

      const VALID_COINS = new Set([
        'BTC', 'ETH', 'SOL', 'TON', 'PEPE', 'BNB', 'XRP', 'DOGE', 'ADA', 'AVAX',
        'LINK', 'DOT', 'TRX', 'LTC', 'NEAR', 'APT', 'SUI', 'ARB', 'SHIB', 'WIF',
      ]);
      const nowMs = Date.now();
      const traders = [];
      for (let i = 0; i < (scores || []).length; i++) {
        const score = scores![i];
        const rank = i + 1;
        if (String(score.user_id) === String(userId)) continue;
        const snap = saveMap.get(Number(score.user_id)) || null;
        if (snap?.profileHidden) continue;

        const statsObj =
          snap?.stats && typeof snap.stats === 'object' ? (snap.stats as Record<string, unknown>) : {};
        const rawHistory = Array.isArray(snap?.tradeHistory) ? snap.tradeHistory : [];
        const futPos =
          snap?.futuresPos && typeof snap.futuresPos === 'object'
            ? (snap.futuresPos as Record<string, unknown>)
            : null;

        let maxLev = Number(futPos?.leverage) || 1;
        const coinSet: string[] = [];
        const realRecent: Array<{
          coinId: string;
          side: 'LONG' | 'SHORT' | 'SPOT';
          leverage: number;
          returnPct: number;
        }> = [];
        let histWins = 0;
        let histClosed = 0;

        for (const item of rawHistory.slice(0, 16)) {
          if (!item || typeof item !== 'object') continue;
          const rec = item as Record<string, unknown>;
          const cid = typeof rec.coinId === 'string' && VALID_COINS.has(rec.coinId) ? rec.coinId : '';
          if (cid && !coinSet.includes(cid)) coinSet.push(cid);
          const lev = Math.max(1, Number(rec.leverage) || 1);
          if (lev > maxLev) maxLev = lev;
          const pnl = typeof rec.pnlUsd === 'number' && Number.isFinite(rec.pnlUsd) ? rec.pnlUsd : null;
          if (pnl !== null) {
            histClosed += 1;
            if (pnl > 0) histWins += 1;
            if (realRecent.length < 4 && cid) {
              const rawSide = String(rec.side || '').toUpperCase();
              const side = rawSide === 'LONG' || rawSide === 'SHORT' ? rawSide : 'SPOT';
              const pct = Math.max(
                -25,
                Math.min(35, Number(((pnl / Math.max(25, Number(score.net_worth) || 100)) * 100).toFixed(1)))
              );
              realRecent.push({
                coinId: cid,
                side,
                leverage: lev,
                returnPct: pct === 0 ? (pnl > 0 ? 1.2 : -1.2) : pct,
              });
            }
          }
        }

        const futOpened = Math.max(0, Number(statsObj.futuresOpened) || 0);
        const style = maxLev >= 15 ? 'degen' : maxLev >= 5 || futOpened >= 2 || futPos ? 'momentum' : 'steady';
        const profitShareRate = style === 'degen' ? 0.2 : style === 'momentum' ? 0.15 : 0.1;
        const entryStress = style === 'degen' ? 6 : style === 'momentum' ? 4 : 2;
        const winRatePct =
          histClosed >= 3
            ? Math.round((histWins / histClosed) * 100)
            : style === 'degen'
              ? 38
              : style === 'momentum'
                ? 48
                : 54;
        const favCoins = coinSet.length > 0 ? coinSet.slice(0, 6) : ['BTC', 'ETH', 'SOL', 'TON'];
        const updatedMs = score.updated_at ? Date.parse(score.updated_at) : 0;

        traders.push({
          id: String(score.user_id),
          rank,
          nick: score.display_name || 'CryptoBum',
          avatar: score.avatar || '👤',
          tag: score.syndicate_tag || '',
          cosmeticId:
            typeof snap?.equippedCosmeticId === 'string'
              ? snap.equippedCosmeticId.slice(0, 32)
              : 'cos_default',
          isOnline: isWithinOnlineWindow(score.updated_at, nowMs),
          points: Number(score.season_points || 0),
          netWorth: Math.max(0, Math.round(Number(score.net_worth || 0) * 100) / 100),
          tradesCount: Math.max(0, Math.trunc(Number(statsObj.tradesCount) || 0)),
          dailyPnl: Math.round(Number(snap?.dailyTournamentPnl || 0) * 100) / 100,
          winRatePct,
          style,
          profitShareRate,
          entryStress,
          favCoins,
          recentTrades: realRecent,
        });
        if (traders.length >= limit) break;
      }

      return json({ season, traders }, 200, origin);
    }

    // --- Telegram Stars invoice creation ------------------------------------
    if (action === 'stars/create-invoice' && request.method === 'POST') {
      if (!botToken || !webhookSecret) {
        return json({ ok: false, error: 'stars_not_configured' }, 503, origin);
      }
      const { data: banCheck } = await db
        .from('players')
        .select('is_banned')
        .eq('user_id', userId)
        .maybeSingle();
      if (banCheck?.is_banned) {
        return json({ ok: false, error: 'account_banned' }, 403, origin);
      }

      const body = await readBody(request, 4_000);
      const skuId = typeof body?.skuId === 'string' ? body.skuId.trim() : '';
      const sku = getServerStarSku(skuId);
      if (!sku) return json({ ok: false, error: 'invalid_sku' }, 400, origin);

      // Dry-run ownership & daily cap check before creating a Telegram invoice
      const { data: saveRow } = await db
        .from('saves')
        .select('state')
        .eq('user_id', userId)
        .maybeSingle();
      const dryRun = applyStarPurchaseToSnapshot(
        (saveRow?.state as Record<string, unknown> | null) ?? null,
        sku,
        `invoice_check_${Date.now()}`,
        Date.now()
      );
      if (!dryRun.ok) {
        return json({ ok: false, error: dryRun.error || 'sku_not_eligible' }, 400, origin);
      }

      const tgStarsAmount = Math.max(1, Math.floor(Number(sku.stars) || 0));
      const payload = JSON.stringify({ skuId: sku.id, userId });
      const tgData = await callTelegramApi('createInvoiceLink', {
        title: sku.ruTitle,
        description: sku.ruDesc,
        payload,
        currency: 'XTR',
        prices: [{ label: sku.ruTitle, amount: tgStarsAmount }],
      });
      if (!tgData || typeof tgData.result !== 'string') {
        return json({ ok: false, error: 'telegram_invoice_failed' }, 502, origin);
      }

      return json({ ok: true, invoiceUrl: tgData.result }, 200, origin);
    }

    // --- In-game Premium Stars Wallet, Rewarded Ads & Promo Codes -----------
    const AD_DAILY_LIMIT = 5;
    const AD_COOLDOWN_SEC = 60;
    const AD_REWARD_STARS = 5;
    const AD_REWARD_FOCUS = 10;
    const PROMO_CODE_RE = /^[A-Z0-9_-]{3,24}$/;
    const normalizePromoInput = (raw: unknown): string =>
      typeof raw === 'string' ? raw.trim().toUpperCase().replace(/\s+/g, '') : '';

    if (action === 'stars/wallet' && request.method === 'GET') {
      const nowMs = Date.now();
      const todayUtc = new Date(nowMs).toISOString().slice(0, 10);
      const todayMsk = new Date(nowMs + 3 * 3600 * 1000).toISOString().slice(0, 10);
      const { data: pRow, error: pErr } = await db
        .from('players')
        .select('stars_balance, daily_ads_date, daily_ads_count, last_ad_reward_at, is_banned')
        .eq('user_id', userId)
        .maybeSingle();
      if (pErr && String(pErr.message || '').includes('stars_balance')) {
        // Schema lag fallback before migration 0022 is applied
        return json(
          {
            ok: true,
            starsBalance: 0,
            dailyAdsUsed: 0,
            dailyAdsLimit: AD_DAILY_LIMIT,
            adRewardStars: AD_REWARD_STARS,
            adRewardFocus: AD_REWARD_FOCUS,
            cooldownRemainingSec: 0,
            rubPaymentsEnabled: false,
          },
          200,
          origin
        );
      }
      if (pErr) throw pErr;
      if (!pRow) return json({ ok: false, error: 'player_not_found' }, 404, origin);
      const isSameDay = pRow.daily_ads_date === todayUtc || pRow.daily_ads_date === todayMsk;
      const adsUsed = isSameDay ? Math.max(0, Number(pRow.daily_ads_count) || 0) : 0;
      const lastMs = pRow.last_ad_reward_at ? Date.parse(String(pRow.last_ad_reward_at)) : 0;
      const cooldownRemainingSec =
        !isSameDay
          ? 0
          : Number.isFinite(lastMs) && lastMs > 0
            ? Math.max(0, Math.ceil((lastMs + AD_COOLDOWN_SEC * 1000 - nowMs) / 1000))
            : 0;
      return json(
        {
          ok: true,
          starsBalance: Math.max(0, Number(pRow.stars_balance) || 0),
          dailyAdsUsed: adsUsed,
          dailyAdsLimit: AD_DAILY_LIMIT,
          adRewardStars: AD_REWARD_STARS,
          adRewardFocus: AD_REWARD_FOCUS,
          cooldownRemainingSec,
          rubPaymentsEnabled: false,
        },
        200,
        origin
      );
    }

    if (action === 'stars/spend' && request.method === 'POST') {
      const body = await readBody(request, 4_000);
      const skuId = typeof body?.skuId === 'string' ? body.skuId.trim() : '';
      const sku = getServerStarSku(skuId);
      if (!sku || sku.category === 'stars') return json({ ok: false, error: 'invalid_sku' }, 400, origin);

      const { data: pRow, error: pErr } = await db
        .from('players')
        .select('stars_balance, is_banned')
        .eq('user_id', userId)
        .maybeSingle();
      if (pErr && String(pErr.message || '').includes('stars_balance')) {
        return json({ ok: false, error: 'migration_0022_required' }, 503, origin);
      }
      if (pErr) throw pErr;
      if (!pRow) return json({ ok: false, error: 'player_not_found' }, 404, origin);
      if (pRow.is_banned) return json({ ok: false, error: 'account_banned' }, 403, origin);

      const currentStars = Math.max(0, Number(pRow.stars_balance) || 0);
      if (currentStars < sku.stars) {
        return json(
          { ok: false, error: 'insufficient_stars', starsBalance: currentStars, requiredStars: sku.stars },
          400,
          origin
        );
      }

      const { data: saveRow } = await db
        .from('saves')
        .select('state, coins')
        .eq('user_id', userId)
        .maybeSingle();
      const nowMs = Date.now();
      const chargeId = `wallet_${userId}_${sku.id}_${nowMs}_${crypto.randomUUID().slice(0, 8)}`;
      const applied = applyStarPurchaseToSnapshot(
        (saveRow?.state as Record<string, unknown> | null) ?? null,
        sku,
        chargeId,
        nowMs
      );
      if (!applied.ok) {
        return json({ ok: false, error: applied.error || 'sku_not_eligible' }, 400, origin);
      }

      const nextStars = currentStars - sku.stars;
      const { data: deductedRow, error: updErr } = await db
        .from('players')
        .update({ stars_balance: nextStars, updated_at: new Date(nowMs).toISOString() })
        .eq('user_id', userId)
        .eq('stars_balance', currentStars)
        .select('stars_balance')
        .maybeSingle();
      if (updErr) throw updErr;
      if (!deductedRow) {
        return json({ ok: false, error: 'balance_conflict_retry' }, 409, origin);
      }

      const prevDonate =
        applied.state.donate && typeof applied.state.donate === 'object'
          ? (applied.state.donate as Record<string, unknown>)
          : {};
      const prevRev = Number.isFinite(Number(applied.state.adminRevision))
        ? Math.floor(Number(applied.state.adminRevision))
        : 0;
      const prevSeq = Number.isFinite(Number(applied.state.saveSeq))
        ? Math.max(0, Math.floor(Number(applied.state.saveSeq)))
        : 0;
      const nextState: Record<string, unknown> = {
        ...applied.state,
        adminRevision: prevRev + 1,
        saveSeq: prevSeq + 1,
        donate: {
          ...prevDonate,
          starsBalance: nextStars,
        },
      };
      const { error: saveErr } = await db.from('saves').upsert(
        {
          user_id: userId,
          state: nextState,
          coins: saveRow?.coins ?? [],
          updated_at: new Date(nowMs).toISOString(),
        },
        { onConflict: 'user_id' }
      );
      if (saveErr) throw saveErr;

      return json({ ok: true, skuId: sku.id, starsBalance: nextStars, state: nextState }, 200, origin);
    }

    if (action === 'ads/reward' && request.method === 'POST') {
      const nowMs = Date.now();
      const todayUtc = new Date(nowMs).toISOString().slice(0, 10);
      const todayMsk = new Date(nowMs + 3 * 3600 * 1000).toISOString().slice(0, 10);
      const { data: pRow, error: pErr } = await db
        .from('players')
        .select('stars_balance, daily_ads_date, daily_ads_count, last_ad_reward_at, is_banned')
        .eq('user_id', userId)
        .maybeSingle();
      if (pErr && String(pErr.message || '').includes('stars_balance')) {
        return json({ ok: false, error: 'migration_0022_required' }, 503, origin);
      }
      if (pErr) throw pErr;
      if (!pRow) return json({ ok: false, error: 'player_not_found' }, 404, origin);
      if (pRow.is_banned) return json({ ok: false, error: 'account_banned' }, 403, origin);

      const isSameDay = pRow.daily_ads_date === todayUtc || pRow.daily_ads_date === todayMsk;
      const usedToday = isSameDay ? Math.max(0, Number(pRow.daily_ads_count) || 0) : 0;
      if (usedToday >= AD_DAILY_LIMIT) {
        return json({ ok: false, error: 'ad_daily_limit_reached' }, 429, origin);
      }
      const lastMs = pRow.last_ad_reward_at ? Date.parse(String(pRow.last_ad_reward_at)) : 0;
      if (isSameDay && Number.isFinite(lastMs) && lastMs > 0) {
        const remSec = Math.ceil((lastMs + AD_COOLDOWN_SEC * 1000 - nowMs) / 1000);
        if (remSec > 0) {
          return json({ ok: false, error: 'ad_cooldown', cooldownRemainingSec: remSec }, 429, origin);
        }
      }

      const currentStars = Math.max(0, Number(pRow.stars_balance) || 0);
      const nextStars = currentStars + AD_REWARD_STARS;
      const nextCount = usedToday + 1;
      const nowIso = new Date(nowMs).toISOString();
      const dateToStore = todayMsk;

      let updQuery = db
        .from('players')
        .update({
          stars_balance: nextStars,
          daily_ads_date: dateToStore,
          daily_ads_count: nextCount,
          last_ad_reward_at: nowIso,
          updated_at: nowIso,
        })
        .eq('user_id', userId)
        .eq('stars_balance', currentStars);
      if (pRow.last_ad_reward_at) {
        updQuery = updQuery.eq('last_ad_reward_at', pRow.last_ad_reward_at);
      }
      const { data: updatedPlayer, error: updErr } = await updQuery.select('stars_balance').maybeSingle();
      if (updErr) throw updErr;
      if (!updatedPlayer) {
        return json({ ok: false, error: 'ad_cooldown', cooldownRemainingSec: AD_COOLDOWN_SEC }, 429, origin);
      }

      const { data: saveRow } = await db
        .from('saves')
        .select('state, coins')
        .eq('user_id', userId)
        .maybeSingle();
      const prevState =
        saveRow?.state && typeof saveRow.state === 'object'
          ? (structuredClone(saveRow.state) as Record<string, unknown>)
          : {};
      const prevDonate =
        prevState.donate && typeof prevState.donate === 'object'
          ? (prevState.donate as Record<string, unknown>)
          : {};
      const curFocus = Math.max(0, Math.round(Number(prevState.focus) || 0));
      const nextFocus = Math.max(curFocus, Math.min(150, curFocus + AD_REWARD_FOCUS));
      const nextAdminRev = Math.max(0, Math.floor(Number(prevState.adminRevision) || 0)) + 1;
      const nextSaveSeq = Math.max(0, Math.floor(Number(prevState.saveSeq) || 0)) + 1;
      const nextState: Record<string, unknown> = {
        ...prevState,
        focus: nextFocus,
        adminRevision: nextAdminRev,
        saveSeq: nextSaveSeq,
        donate: {
          ...prevDonate,
          starsBalance: nextStars,
          dailyAdsDate: dateToStore,
          dailyAdsCount: nextCount,
        },
      };

      const { error: saveErr } = await db.from('saves').upsert(
        {
          user_id: userId,
          state: nextState,
          coins: saveRow?.coins ?? [],
          updated_at: nowIso,
        },
        { onConflict: 'user_id' }
      );
      if (saveErr) throw saveErr;

      return json(
        {
          ok: true,
          starsGranted: AD_REWARD_STARS,
          focusGranted: AD_REWARD_FOCUS,
          starsBalance: nextStars,
          dailyAdsUsed: nextCount,
          dailyAdsLimit: AD_DAILY_LIMIT,
          cooldownRemainingSec: AD_COOLDOWN_SEC,
          state: nextState,
        },
        200,
        origin
      );
    }

    if (action === 'promo/redeem' && request.method === 'POST') {
      const body = await readBody(request, 2_000);
      const code = normalizePromoInput(body?.code);
      if (!PROMO_CODE_RE.test(code)) {
        return json({ ok: false, error: 'invalid_promo_code' }, 400, origin);
      }

      const { data: pRow, error: pErr } = await db
        .from('players')
        .select('stars_balance, balance, is_banned')
        .eq('user_id', userId)
        .maybeSingle();
      if (pErr && String(pErr.message || '').includes('stars_balance')) {
        return json({ ok: false, error: 'migration_0022_required' }, 503, origin);
      }
      if (pErr) throw pErr;
      if (!pRow) return json({ ok: false, error: 'player_not_found' }, 404, origin);
      if (pRow.is_banned) return json({ ok: false, error: 'account_banned' }, 403, origin);

      const { data: promo, error: promoErr } = await db
        .from('promo_codes')
        .select('code, reward_stars, reward_cash, max_uses, used_count, active, expires_at')
        .eq('code', code)
        .maybeSingle();
      if (promoErr && String(promoErr.message || '').includes('promo_codes')) {
        return json({ ok: false, error: 'migration_0022_required' }, 503, origin);
      }
      if (promoErr) throw promoErr;
      if (!promo || !promo.active) return json({ ok: false, error: 'promo_not_found' }, 404, origin);
      if (promo.expires_at && Date.parse(String(promo.expires_at)) <= Date.now()) {
        return json({ ok: false, error: 'promo_expired' }, 400, origin);
      }
      const usedCount = Math.max(0, Number(promo.used_count) || 0);
      const maxUses = Math.max(1, Number(promo.max_uses) || 1);
      if (usedCount >= maxUses) {
        return json({ ok: false, error: 'promo_exhausted' }, 400, origin);
      }

      const rewardStars = Math.max(0, Math.floor(Number(promo.reward_stars) || 0));
      const rewardCash = Math.max(0, Number(promo.reward_cash) || 0);

      // Insert redemption first (primary key (code, user_id) atomically blocks double redeem)
      const { error: redErr } = await db.from('promo_redemptions').insert({
        code,
        user_id: userId,
        reward_stars: rewardStars,
        reward_cash: rewardCash,
      });
      if (redErr) {
        if (String(redErr.code || '') === '23505' || String(redErr.message || '').toLowerCase().includes('duplicate')) {
          return json({ ok: false, error: 'promo_already_redeemed' }, 400, origin);
        }
        throw redErr;
      }

      // Optimistically increment used_count
      await db
        .from('promo_codes')
        .update({ used_count: usedCount + 1 })
        .eq('code', code)
        .eq('used_count', usedCount);

      const nextStars = Math.max(0, Number(pRow.stars_balance) || 0) + rewardStars;
      const nowIso = new Date().toISOString();
      const { data: saveRow } = await db
        .from('saves')
        .select('state, coins')
        .eq('user_id', userId)
        .maybeSingle();
      const prevState =
        saveRow?.state && typeof saveRow.state === 'object'
          ? (structuredClone(saveRow.state) as Record<string, unknown>)
          : {};
      const prevDonate =
        prevState.donate && typeof prevState.donate === 'object'
          ? (prevState.donate as Record<string, unknown>)
          : {};
      const nextBalance = Number(((Number(prevState.balance) || Number(pRow.balance) || 0) + rewardCash).toFixed(2));
      const curAdminRev = Math.max(0, Math.floor(Number(prevState.adminRevision) || 0));
      const nextAdminRev = curAdminRev + 1;
      const nextSaveSeq = Math.max(0, Math.floor(Number(prevState.saveSeq) || 0)) + 1;
      const nextState: Record<string, unknown> = {
        ...prevState,
        balance: nextBalance,
        adminRevision: nextAdminRev,
        saveSeq: nextSaveSeq,
        donate: {
          ...prevDonate,
          starsBalance: nextStars,
        },
      };

      await db
        .from('players')
        .update({
          stars_balance: nextStars,
          balance: Math.max(Number(pRow.balance) || 0, nextBalance),
          updated_at: nowIso,
        })
        .eq('user_id', userId);
      await db.from('saves').upsert(
        {
          user_id: userId,
          state: nextState,
          coins: saveRow?.coins ?? [],
          updated_at: nowIso,
        },
        { onConflict: 'user_id' }
      );

      return json(
        {
          ok: true,
          code,
          rewardStars,
          rewardCash,
          starsBalance: nextStars,
          state: nextState,
        },
        200,
        origin
      );
    }

    if (action === 'admin/promos' && request.method === 'GET') {
      if (!isAdminUser(userId)) return json({ error: 'forbidden' }, 403, origin);
      const { data: rows, error: listErr } = await db
        .from('promo_codes')
        .select('code, reward_stars, reward_cash, max_uses, used_count, active, note, expires_at, created_at')
        .order('created_at', { ascending: false })
        .limit(100);
      if (listErr && String(listErr.message || '').includes('promo_codes')) {
        return json({ ok: true, promos: [] }, 200, origin);
      }
      if (listErr) throw listErr;
      return json(
        {
          ok: true,
          promos: (rows || []).map((r) => ({
            code: String(r.code || ''),
            rewardStars: Number(r.reward_stars) || 0,
            rewardCash: Number(r.reward_cash) || 0,
            maxUses: Number(r.max_uses) || 0,
            usedCount: Number(r.used_count) || 0,
            active: Boolean(r.active),
            note: String(r.note || ''),
            expiresAt: r.expires_at ? String(r.expires_at) : null,
            createdAt: String(r.created_at || ''),
          })),
        },
        200,
        origin
      );
    }

    if (action === 'admin/promos' && request.method === 'POST') {
      if (!isAdminUser(userId)) return json({ error: 'forbidden' }, 403, origin);
      const body = await readBody(request, 4_000);
      const code = normalizePromoInput(body?.code);
      if (!PROMO_CODE_RE.test(code)) {
        return json({ ok: false, error: 'invalid_promo_code' }, 400, origin);
      }
      const rewardStars = Math.max(0, Math.min(5000, Math.floor(Number(body?.rewardStars) || 0)));
      const rewardCash = Math.max(0, Math.min(100000, Math.round((Number(body?.rewardCash) || 0) * 100) / 100));
      if (rewardStars <= 0 && rewardCash <= 0) {
        return json({ ok: false, error: 'empty_promo_reward' }, 400, origin);
      }
      const maxUses = Math.max(1, Math.min(1_000_000, Math.floor(Number(body?.maxUses) || 100)));
      const expiresInDays = Math.max(0, Math.min(3650, Math.floor(Number(body?.expiresInDays) || 0)));
      const expiresAt =
        expiresInDays > 0 ? new Date(Date.now() + expiresInDays * 86_400_000).toISOString() : null;
      const note = typeof body?.note === 'string' ? body.note.trim().slice(0, 120) : '';

      const { error: upErr } = await db.from('promo_codes').upsert(
        {
          code,
          reward_stars: rewardStars,
          reward_cash: rewardCash,
          max_uses: maxUses,
          active: true,
          note,
          expires_at: expiresAt,
        },
        { onConflict: 'code' }
      );
      if (upErr) throw upErr;
      return json(
        { ok: true, promo: { code, rewardStars, rewardCash, maxUses, active: true, note, expiresAt } },
        200,
        origin
      );
    }

    if (action === 'admin/promos/toggle' && request.method === 'POST') {
      if (!isAdminUser(userId)) return json({ error: 'forbidden' }, 403, origin);
      const body = await readBody(request, 2_000);
      const code = normalizePromoInput(body?.code);
      if (!PROMO_CODE_RE.test(code)) {
        return json({ ok: false, error: 'invalid_promo_code' }, 400, origin);
      }
      const active = Boolean(body?.active);
      const { data: updated, error: updErr } = await db
        .from('promo_codes')
        .update({ active })
        .eq('code', code)
        .select('code, active')
        .maybeSingle();
      if (updErr) throw updErr;
      if (!updated) return json({ ok: false, error: 'promo_not_found' }, 404, origin);
      return json({ ok: true, code: String(updated.code), active: Boolean(updated.active) }, 200, origin);
    }

    // --- Paddle Billing international USD checkout creation -----------------
    if (action === 'paddle/create-checkout' && request.method === 'POST') {
      if (!paddleApiKey || !paddleWebhookSecret) {
        return json({ ok: false, error: 'paddle_not_configured' }, 503, origin);
      }
      const { data: banCheck } = await db
        .from('players')
        .select('is_banned')
        .eq('user_id', userId)
        .maybeSingle();
      if (banCheck?.is_banned) {
        return json({ ok: false, error: 'account_banned' }, 403, origin);
      }

      const body = await readBody(request, 4_000);
      const skuId = typeof body?.skuId === 'string' ? body.skuId.trim() : '';
      const sku = getServerStarSku(skuId);
      if (!sku) return json({ ok: false, error: 'invalid_sku' }, 400, origin);

      const { data: saveRow } = await db
        .from('saves')
        .select('state')
        .eq('user_id', userId)
        .maybeSingle();
      const dryRun = applyStarPurchaseToSnapshot(
        (saveRow?.state as Record<string, unknown> | null) ?? null,
        sku,
        `paddle_check_${Date.now()}`,
        Date.now()
      );
      if (!dryRun.ok) {
        return json({ ok: false, error: dryRun.error || 'sku_not_eligible' }, 400, origin);
      }

      const apiBase =
        paddleEnv === 'production' ? 'https://api.paddle.com' : 'https://sandbox-api.paddle.com';
      const priceMap = parsePaddlePriceMap(paddlePriceMapRaw);
      const mappedPriceId = priceMap[sku.id];
      const itemPayload = mappedPriceId
        ? { quantity: 1, price_id: mappedPriceId }
        : {
            quantity: 1,
            price: {
              description: sku.ruDesc,
              name: sku.ruTitle,
              unit_price: {
                amount: String(sku.usdCents),
                currency_code: 'USD',
              },
              tax_mode: 'account_setting',
              product: {
                name: `CryptoHobo: ${sku.ruTitle}`,
                tax_category: 'standard',
                description: sku.ruDesc,
                type: 'custom',
              },
            },
          };

      const targetCheckoutBase =
        paddleCheckoutUrl ||
        (miniAppUrl.startsWith('https://') ? miniAppUrl : '') ||
        (allowedOrigins[0]?.startsWith('https://') ? allowedOrigins[0] : '');

      const txPayload: Record<string, unknown> = {
        items: [itemPayload],
        collection_mode: 'automatic',
        custom_data: {
          userId: String(userId),
          skuId: sku.id,
          source: 'paddle',
        },
        ...(targetCheckoutBase ? { checkout: { url: targetCheckoutBase } } : {}),
      };

      const paddleRes = await fetch(`${apiBase}/transactions`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${paddleApiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(txPayload),
      });
      const paddleData = (await paddleRes.json().catch(() => null)) as {
        data?: { id?: string; checkout?: { url?: string | null } | null };
      } | null;

      if (!paddleRes.ok || !paddleData?.data?.id) {
        return json({ ok: false, error: 'paddle_checkout_failed' }, 502, origin);
      }

      return json(
        {
          ok: true,
          transactionId: String(paddleData.data.id),
          checkoutUrl:
            typeof paddleData.data.checkout?.url === 'string' ? paddleData.data.checkout.url : '',
          env: paddleEnv,
          amountUsdCents: sku.usdCents,
        },
        200,
        origin
      );
    }

    // --- Server-backed Referrals: bind inviter code -------------------------
    if (action === 'referral/bind' && request.method === 'POST') {
      const { data: banCheck } = await db
        .from('players')
        .select('is_banned')
        .eq('user_id', userId)
        .maybeSingle();
      if (banCheck?.is_banned) {
        return json({ ok: false, error: 'account_banned' }, 403, origin);
      }
      const body = await readBody(request, 4_000);
      const normalized = normalizeReferralCode(typeof body?.code === 'string' ? body.code : '');
      if (!REF_CODE_PATTERN.test(normalized)) {
        return json({ ok: false, error: 'invalid_code' }, 400, origin);
      }

      const { data: existingRef } = await db
        .from('referrals')
        .select('inviter_user_id')
        .eq('invitee_user_id', userId)
        .maybeSingle();
      if (existingRef) {
        return json({ ok: false, error: 'already_bound' }, 409, origin);
      }

      const { data: inviter } = await db
        .from('players')
        .select('user_id, referral_code')
        .eq('referral_code', normalized)
        .maybeSingle();
      if (!inviter) {
        return json({ ok: false, error: 'inviter_not_found' }, 404, origin);
      }
      if (Number(inviter.user_id) === userId) {
        return json({ ok: false, error: 'self_referral' }, 400, origin);
      }

      const { error: insErr } = await db.from('referrals').insert({
        invitee_user_id: userId,
        inviter_user_id: inviter.user_id,
        referral_code: normalized,
      });
      if (insErr) {
        return json({ ok: false, error: 'already_bound' }, 409, origin);
      }

      return json({ ok: true, code: normalized }, 200, origin);
    }

    // --- Server-backed Referrals: fetch real invited friends ----------------
    if (action === 'referral/status' && request.method === 'GET') {
      const { data: me } = await db
        .from('players')
        .select('referral_code')
        .eq('user_id', userId)
        .maybeSingle();

      const { data: myBind } = await db
        .from('referrals')
        .select('referral_code, qualified, created_at')
        .eq('invitee_user_id', userId)
        .maybeSingle();

      const { data: invitedRows, error: invErr } = await db
        .from('referrals')
        .select('invitee_user_id, qualified, inviter_reward_claimed, created_at')
        .eq('inviter_user_id', userId)
        .order('created_at', { ascending: false })
        .limit(50);
      if (invErr) throw invErr;

      const inviteeIds = (invitedRows || []).map((r) => r.invitee_user_id);
      const playerMap = new Map<
        number,
        {
          display_name: string;
          avatar: string | null;
          updated_at: string | null;
          net_worth: number;
          first_trades_count: number;
          state: Record<string, unknown> | null;
        }
      >();
      if (inviteeIds.length > 0) {
        const [{ data: profiles }, { data: saves }] = await Promise.all([
          db
            .from('players')
            .select('user_id, display_name, avatar, updated_at, net_worth, first_trades_count')
            .in('user_id', inviteeIds),
          db.from('saves').select('user_id, state').in('user_id', inviteeIds),
        ]);
        const saveMap = new Map<number, Record<string, unknown>>();
        for (const s of saves || []) {
          if (s.state && typeof s.state === 'object' && !Array.isArray(s.state)) {
            saveMap.set(Number(s.user_id), s.state as Record<string, unknown>);
          }
        }
        for (const p of profiles || []) {
          playerMap.set(Number(p.user_id), {
            display_name: p.display_name || 'CryptoBum',
            avatar: p.avatar,
            updated_at: p.updated_at || null,
            net_worth: Number(p.net_worth || 0),
            first_trades_count: Math.max(0, Math.trunc(Number(p.first_trades_count || 0))),
            state: saveMap.get(Number(p.user_id)) || null,
          });
        }
      }

      const nowMs = Date.now();
      return json(
        {
          myCode: me?.referral_code || generateReferralCode(userId),
          referredByCode: myBind?.referral_code || null,
          invitees: (invitedRows || []).map((row) => {
            const prof = playerMap.get(Number(row.invitee_user_id));
            const st = prof?.state;
            const hidden = Boolean(st?.profileHidden);
            const statsObj =
              st?.stats && typeof st.stats === 'object' ? (st.stats as Record<string, unknown>) : {};
            const day = Math.max(1, Math.trunc(Number(st?.day || 1)));
            const tradesCount = Math.max(
              prof?.first_trades_count || 0,
              Math.trunc(Number(statsObj.tradesCount || 0))
            );
            const netWorth = Math.max(0, Math.round(Number(prof?.net_worth || st?.balance || 0) * 100) / 100);
            const isOnline = hidden ? false : isWithinOnlineWindow(prof?.updated_at, nowMs);
            return {
              id: `tg_${row.invitee_user_id}`,
              nick: hidden ? 'Скрытый трейдер' : prof?.display_name || 'CryptoBum',
              avatar: hidden ? '🕵️' : prof?.avatar || '👤',
              joinedAtMs: Date.parse(row.created_at) || Date.now(),
              qualified: Boolean(row.qualified),
              rewardClaimed: Boolean(row.inviter_reward_claimed),
              isOnline,
              lastSeenAt: hidden ? null : prof?.updated_at || null,
              hidden,
              day,
              netWorth: hidden ? 0 : netWorth,
              tradesCount: hidden ? 0 : tradesCount,
            };
          }),
        },
        200,
        origin
      );
    }

    // --- Live Multiplayer Chat (Global & Clan) ------------------------------
    if (action === 'chat' && request.method === 'GET') {
      const channel = url.searchParams.get('channel') === 'clan' ? 'clan' : 'global';
      const rawLimit = Number(url.searchParams.get('limit') || 40);
      const limit = Math.max(1, Math.min(50, Number.isFinite(rawLimit) ? Math.trunc(rawLimit) : 40));

      let clanTag = '';
      if (channel === 'clan') {
        const { data: me } = await db
          .from('players')
          .select('syndicate_tag')
          .eq('user_id', userId)
          .maybeSingle();
        clanTag = typeof me?.syndicate_tag === 'string' ? me.syndicate_tag.trim().toUpperCase().slice(0, 6) : '';
        if (!clanTag) {
          return json({ channel, clanTag: '', messages: [] }, 200, origin);
        }
      }

      const { data: rows, error: chatErr } = await db
        .from('chat_messages')
        .select('id, user_id, sender_name, avatar, role, text, message_frame_id, created_at')
        .eq('channel', channel)
        .eq('clan_tag', clanTag)
        .order('id', { ascending: false })
        .limit(limit);
      if (chatErr) throw chatErr;

      const authorIds = Array.from(
        new Set((rows || []).map((r) => Number(r.user_id)).filter((n) => Number.isSafeInteger(n) && n > 0))
      );
      const authorOnlineMap = new Map<string, boolean>();
      const authorTagMap = new Map<string, string>();
      if (authorIds.length > 0) {
        const [{ data: authorPlayers }, { data: authorSaves }] = await Promise.all([
          db.from('players').select('user_id, updated_at, syndicate_tag').in('user_id', authorIds),
          db.from('saves').select('user_id, state').in('user_id', authorIds),
        ]);
        const hiddenSet = new Set<string>();
        for (const s of authorSaves || []) {
          const st = s.state && typeof s.state === 'object' && !Array.isArray(s.state)
            ? (s.state as Record<string, unknown>)
            : null;
          if (st?.profileHidden) hiddenSet.add(String(s.user_id));
        }
        const nowMs = Date.now();
        for (const p of authorPlayers || []) {
          const uidStr = String(p.user_id);
          const isSelfAuthor = uidStr === String(userId);
          const hidden = hiddenSet.has(uidStr) && !isSelfAuthor;
          authorOnlineMap.set(uidStr, !hidden && isWithinOnlineWindow(p.updated_at, nowMs));
          const cleanTag =
            typeof p.syndicate_tag === 'string' ? p.syndicate_tag.trim().toUpperCase().slice(0, 6) : '';
          if (cleanTag && !hidden) {
            authorTagMap.set(uidStr, cleanTag);
          }
        }
      }

      const messages = (rows || []).reverse().map((row) => ({
        id: `srv_${row.id}`,
        userId: String(row.user_id),
        sender: row.sender_name || 'CryptoBum',
        avatar: row.avatar || '👤',
        role: row.role || undefined,
        tag: authorTagMap.get(String(row.user_id)) || undefined,
        text: row.text,
        messageFrameId:
          typeof row.message_frame_id === 'string' && ALLOWED_MESSAGE_FRAME_SET.has(row.message_frame_id)
            ? row.message_frame_id
            : 'msg_default',
        createdAt: row.created_at,
        isSelf: String(row.user_id) === String(userId),
        isOnline: authorOnlineMap.get(String(row.user_id)) ?? false,
      }));

      return json({ channel, clanTag, messages }, 200, origin);
    }

    if (action === 'chat' && request.method === 'POST') {
      const body = await readBody(request, 2_048);
      if (!body) return json({ ok: false, error: 'invalid_request' }, 400, origin);

      const channel = body.channel === 'clan' ? 'clan' : 'global';
      const rawText = typeof body.text === 'string' ? body.text : '';
      const cleanText = rawText
        .replace(/[\u0000-\u001F\u007F]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 140);
      if (!cleanText) {
        return json({ ok: false, error: 'empty_message' }, 400, origin);
      }

      const rawRole = typeof body.role === 'string' ? body.role : '';
      let cleanRole =
        channel === 'clan'
          ? rawRole
              .replace(/[\u0000-\u001F\u007F]/g, '')
              .trim()
              .slice(0, 24) || null
          : null;

      const { data: me } = await db
        .from('players')
        .select('display_name, avatar, syndicate_tag, is_banned')
        .eq('user_id', userId)
        .maybeSingle();

      if (me?.is_banned) {
        return json({ ok: false, error: 'account_banned' }, 403, origin);
      }

      const clanTag =
        channel === 'clan' && typeof me?.syndicate_tag === 'string'
          ? me.syndicate_tag.trim().toUpperCase().slice(0, 6)
          : '';
      if (channel === 'clan' && !clanTag) {
        return json({ ok: false, error: 'not_in_clan' }, 403, origin);
      }

      if (channel === 'clan' && clanTag) {
        const { data: clanInfo } = await db
          .from('clans')
          .select('founder_user_id, role_labels, member_roles')
          .eq('tag', clanTag)
          .maybeSingle();
        if (clanInfo) {
          const rId = getMemberRoleFromClan(String(clanInfo.founder_user_id || ''), clanInfo.member_roles, String(userId));
          const rLabels = sanitizeRoleLabels(clanInfo.role_labels);
          cleanRole = getRoleDisplayTitles(rId, rLabels).roleRu;
        }
      }

      const { data: saveRow } = await db
        .from('saves')
        .select('state')
        .eq('user_id', userId)
        .maybeSingle();
      const messageFrameId = resolveVerifiedMessageFrameId(
        saveRow?.state && typeof saveRow.state === 'object' ? (saveRow.state as Record<string, unknown>) : null
      );

      const { data: latestMsg } = await db
        .from('chat_messages')
        .select('created_at')
        .eq('user_id', userId)
        .order('id', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (latestMsg?.created_at && Date.now() - Date.parse(latestMsg.created_at) < 2000) {
        return json({ ok: false, error: 'rate_limited' }, 429, origin);
      }

      const { data: inserted, error: insErr } = await db
        .from('chat_messages')
        .insert({
          channel,
          clan_tag: clanTag,
          user_id: userId,
          sender_name: (me?.display_name || 'CryptoBum').slice(0, 48),
          avatar: (me?.avatar || '👤').slice(0, 64),
          role: cleanRole,
          text: cleanText,
          message_frame_id: messageFrameId,
        })
        .select('id, user_id, sender_name, avatar, role, text, message_frame_id, created_at')
        .single();
      if (insErr) throw insErr;

      await touchPlayerPresence(userId);

      const selfTag =
        typeof me?.syndicate_tag === 'string' ? me.syndicate_tag.trim().toUpperCase().slice(0, 6) : '';
      return json(
        {
          ok: true,
          message: {
            id: `srv_${inserted.id}`,
            userId: String(inserted.user_id),
            sender: inserted.sender_name || 'CryptoBum',
            avatar: inserted.avatar || '👤',
            role: inserted.role || undefined,
            tag: selfTag || undefined,
            text: inserted.text,
            messageFrameId: inserted.message_frame_id || 'msg_default',
            createdAt: inserted.created_at,
            isSelf: true,
            isOnline: true,
          },
        },
        200,
        origin
      );
    }

    // --- Public Player Profile Inspection (with live online status) ---------
    if (action === 'player' && request.method === 'GET') {
      const targetId = Number(url.searchParams.get('id') || 0);
      if (!Number.isSafeInteger(targetId) || targetId <= 0) {
        return json({ error: 'invalid_player_id' }, 400, origin);
      }

      let player: Record<string, unknown> | null = null;
      const { data: playerFull, error: pErr } = await db
        .from('players')
        .select('user_id, display_name, avatar, net_worth, season_points, season_number, syndicate_tag, mafia_wins, mafia_games, battleship_wins, battleship_games, race_wins, race_podiums, race_games, race_mmr, created_at, updated_at')
        .eq('user_id', targetId)
        .maybeSingle();
      if (pErr) {
        const { data: playerBasic, error: pBasicErr } = await db
          .from('players')
          .select('user_id, display_name, avatar, net_worth, season_points, season_number, syndicate_tag, created_at, updated_at')
          .eq('user_id', targetId)
          .maybeSingle();
        if (pBasicErr) throw pBasicErr;
        player = playerBasic as Record<string, unknown> | null;
      } else {
        player = playerFull as Record<string, unknown> | null;
      }
      if (!player) return json({ error: 'player_not_found' }, 404, origin);

      const { data: saveRow } = await db
        .from('saves')
        .select('state')
        .eq('user_id', targetId)
        .maybeSingle();

      const snap =
        saveRow?.state && typeof saveRow.state === 'object' && !Array.isArray(saveRow.state)
          ? (saveRow.state as Record<string, unknown>)
          : null;

      const isSelf = String(player.user_id) === String(userId);
      let friendStatus: 'none' | 'friend' | 'incoming' | 'outgoing' = 'none';
      let friendshipId: string | null = null;
      if (!isSelf) {
        const { data: frRow } = await db
          .from('friendships')
          .select('id, requester_user_id, status')
          .or(
            `and(requester_user_id.eq.${userId},addressee_user_id.eq.${targetId}),and(requester_user_id.eq.${targetId},addressee_user_id.eq.${userId})`
          )
          .limit(1)
          .maybeSingle();
        if (frRow) {
          friendshipId = String(frRow.id);
          friendStatus =
            frRow.status === 'accepted'
              ? 'friend'
              : String(frRow.requester_user_id) === String(userId)
                ? 'outgoing'
                : 'incoming';
        }
      }
      const isHidden = Boolean(snap?.profileHidden) && !isSelf;

      if (isHidden) {
        return json(
          {
            profile: {
              id: String(player.user_id),
              nick: 'Скрытый трейдер',
              avatar: '🕵️',
              tag: '',
              syndicateId: 'none',
              customSyndicate: null,
              cosmeticId: 'cos_none',
              isSelf: false,
              hidden: true,
              friendStatus,
              friendshipId,
              isOnline: false,
              lastSeenAt: null,
              seasonPoints: Number(player.season_points || 0),
              seasonNumber: Number(player.season_number || 1),
              netWorth: 0,
              peakNetWorth: 0,
              day: 1,
              housingId: 'h_street',
              carId: 'c_none',
              tradesCount: 0,
              futuresOpened: 0,
              p2pDealsCount: 0,
              achievementsCount: 0,
              loginStreak: 0,
              dailyTournamentWins: 0,
              seasonMedals: [],
              joinedAt: player.created_at || null,
            },
          },
          200,
          origin
        );
      }

      const isOnline = isWithinOnlineWindow(player.updated_at);
      const statsObj =
        snap?.stats && typeof snap.stats === 'object' ? (snap.stats as Record<string, unknown>) : {};
      const upgradesObj =
        snap?.upgrades && typeof snap.upgrades === 'object' ? (snap.upgrades as Record<string, unknown>) : {};
      const achievementsCount = Object.keys(upgradesObj).filter(
        (k) => k.startsWith('ach_') && Boolean(upgradesObj[k])
      ).length;
      const rawCustomSyn =
        snap?.customSyndicate && typeof snap.customSyndicate === 'object'
          ? (snap.customSyndicate as Record<string, unknown>)
          : null;
      const customSyndicate =
        rawCustomSyn && typeof rawCustomSyn.tag === 'string' && typeof rawCustomSyn.name === 'string'
          ? {
              tag: rawCustomSyn.tag.trim().toUpperCase().slice(0, 6),
              name: rawCustomSyn.name.trim().slice(0, 32),
              icon: typeof rawCustomSyn.icon === 'string' ? rawCustomSyn.icon.slice(0, 8) : '🛡️',
            }
          : null;
      const rawMedals = Array.isArray(snap?.seasonMedals) ? snap.seasonMedals : [];
      const seasonMedals = rawMedals
        .filter((m): m is Record<string, unknown> => Boolean(m && typeof m === 'object'))
        .slice(0, 6)
        .map((m) => ({
          id: String(m.id || '').slice(0, 48),
          season: Math.max(1, Math.trunc(Number(m.season) || 1)),
          rank: Math.max(1, Math.trunc(Number(m.rank) || 1)),
          icon: typeof m.icon === 'string' ? m.icon.slice(0, 8) : '🏅',
          ruTitle: typeof m.ruTitle === 'string' ? m.ruTitle.slice(0, 48) : '',
          enTitle: typeof m.enTitle === 'string' ? m.enTitle.slice(0, 48) : '',
          points: Math.max(0, Math.round(Number(m.points) || 0)),
        }));

      const netWorth = Math.max(0, Math.round(Number(player.net_worth || 0) * 100) / 100);
      const peakNetWorth = Math.max(netWorth, Math.round(Number(snap?.peakNetWorth || netWorth) * 100) / 100);

      return json(
        {
          profile: {
            id: String(player.user_id),
            nick: player.display_name || 'CryptoBum',
            avatar: player.avatar || '👤',
            tag: player.syndicate_tag || '',
            syndicateId: typeof snap?.syndicateId === 'string' ? snap.syndicateId.slice(0, 32) : 'none',
            customSyndicate,
            cosmeticId:
              typeof snap?.equippedCosmeticId === 'string' ? snap.equippedCosmeticId.slice(0, 32) : 'cos_none',
            isSelf,
            hidden: false,
            isOnline,
            lastSeenAt: player.updated_at || null,
            seasonPoints: Number(player.season_points || 0),
            seasonNumber: Number(player.season_number || 1),
            netWorth,
            peakNetWorth,
            day: Math.max(1, Math.trunc(Number(snap?.day) || 1)),
            housingId: typeof snap?.housingId === 'string' ? snap.housingId.slice(0, 32) : 'h_street',
            carId: typeof snap?.carId === 'string' ? snap.carId.slice(0, 32) : 'c_none',
            tradesCount: Math.max(0, Math.trunc(Number(statsObj.tradesCount) || 0)),
            futuresOpened: Math.max(0, Math.trunc(Number(statsObj.futuresOpened) || 0)),
            p2pDealsCount: Math.max(0, Math.trunc(Number(statsObj.p2pDealsCount) || 0)),
            achievementsCount,
            loginStreak: Math.max(0, Math.trunc(Number(snap?.loginStreak) || 0)),
            dailyTournamentWins: Math.max(0, Math.trunc(Number(snap?.dailyTournamentWins) || 0)),
            mafiaWins: Math.max(
              Math.max(0, Math.trunc(Number(player.mafia_wins) || 0)),
              Math.max(0, Math.trunc(Number(statsObj.mafiaWins) || 0))
            ),
            mafiaGames: Math.max(
              Math.max(0, Math.trunc(Number(player.mafia_games) || 0)),
              Math.max(0, Math.trunc(Number(statsObj.mafiaGames) || 0))
            ),
            battleshipWins: Math.max(
              Math.max(0, Math.trunc(Number(player.battleship_wins) || 0)),
              Math.max(0, Math.trunc(Number(statsObj.battleshipWins) || 0))
            ),
            battleshipGames: Math.max(
              Math.max(0, Math.trunc(Number(player.battleship_games) || 0)),
              Math.max(0, Math.trunc(Number(statsObj.battleshipGames) || 0))
            ),
            raceWins: Math.max(
              Math.max(0, Math.trunc(Number(player.race_wins) || 0)),
              Math.max(0, Math.trunc(Number(statsObj.raceWins) || 0))
            ),
            racePodiums: Math.max(
              Math.max(0, Math.trunc(Number(player.race_podiums) || 0)),
              Math.max(0, Math.trunc(Number(statsObj.racePodiums) || 0))
            ),
            raceGames: Math.max(
              Math.max(0, Math.trunc(Number(player.race_games) || 0)),
              Math.max(0, Math.trunc(Number(statsObj.raceGames) || 0))
            ),
            raceMmr: Math.max(600, Math.trunc(Number(player.race_mmr) || Number(statsObj.raceMmr) || 1000)),
            seasonMedals,
            joinedAt: player.created_at || null,
            friendStatus,
            friendshipId,
          },
        },
        200,
        origin
      );
    }

    // --- Player-Created Clans Directory & Management ------------------------
    if (action === 'clans' && request.method === 'GET') {
      let { data: clanRows, error: clanErr } = await db
        .from('clans')
        .select('tag, name, icon, motto, founder_user_id, founder_name, role_labels, clan_xp, treasury_usd, created_at')
        .order('created_at', { ascending: false })
        .limit(100);
      if (clanErr) {
        const legacyClans = await db
          .from('clans')
          .select('tag, name, icon, motto, founder_user_id, founder_name, role_labels, created_at')
          .order('created_at', { ascending: false })
          .limit(100);
        clanRows = legacyClans.data as typeof clanRows;
        clanErr = legacyClans.error;
      }

      const clanMap = new Map<
        string,
        {
          tag: string;
          name: string;
          icon: string;
          motto: string;
          founderUserId: string;
          founderName: string;
          roleLabels: Partial<Record<ClanRoleId, string>>;
          clanXp: number;
          clanTreasury: number;
          createdAt: string;
        }
      >();

      if (!clanErr && Array.isArray(clanRows)) {
        for (const c of clanRows) {
          const tag = String(c.tag || '').trim().toUpperCase().slice(0, 4);
          if (tag.length < 2) continue;
          clanMap.set(tag, {
            tag,
            name: String(c.name || tag).slice(0, 20),
            icon: String(c.icon || '⚔️').slice(0, 8),
            motto: String(c.motto || '').slice(0, 120),
            founderUserId: String(c.founder_user_id || ''),
            founderName: String(c.founder_name || 'CryptoBum').slice(0, 48),
            roleLabels: sanitizeRoleLabels(c.role_labels),
            clanXp: Math.max(0, Math.round(Number(c.clan_xp ?? 100))),
            clanTreasury: Math.max(0, Math.round(Number(c.treasury_usd ?? 50) * 100) / 100),
            createdAt: String(c.created_at || new Date().toISOString()),
          });
        }
      }

      const { data: activePlayers } = await db
        .from('players')
        .select('user_id, display_name, season_points, season_number, syndicate_tag, updated_at')
        .eq('is_banned', false)
        .not('syndicate_tag', 'is', null)
        .limit(500);

      const memberUserIds = (activePlayers || []).map((p) => p.user_id);
      const saveMap = new Map<number, Record<string, unknown>>();
      if (memberUserIds.length > 0) {
        const { data: saveRows } = await db
          .from('saves')
          .select('user_id, state')
          .in('user_id', memberUserIds);
        for (const s of saveRows || []) {
          if (s.state && typeof s.state === 'object' && !Array.isArray(s.state)) {
            saveMap.set(Number(s.user_id), s.state as Record<string, unknown>);
          }
        }
      }

      const nowMs = Date.now();
      const currentSeasonNum =
        Math.floor(Math.max(0, nowMs - Date.UTC(2026, 10, 16, 0, 0, 0)) / (21 * 86_400_000)) + 1;
      const statsMap = new Map<
        string,
        { members: number; onlineCount: number; teamPnl: number; totalPoints: number }
      >();

      for (const p of activePlayers || []) {
        const tag = typeof p.syndicate_tag === 'string' ? p.syndicate_tag.trim().toUpperCase().slice(0, 4) : '';
        if (tag.length < 2) continue;
        const snap = saveMap.get(Number(p.user_id));
        const customSyn =
          snap?.customSyndicate && typeof snap.customSyndicate === 'object'
            ? (snap.customSyndicate as Record<string, unknown>)
            : null;
        if (!clanMap.has(tag)) {
          if (typeof customSyn?.tag === 'string' && typeof customSyn?.name === 'string') {
            clanMap.set(tag, {
              tag,
              name: String(customSyn.name).trim().slice(0, 20),
              icon: typeof customSyn.icon === 'string' ? customSyn.icon.slice(0, 8) : '⚔️',
              motto: typeof customSyn.motto === 'string' ? customSyn.motto.slice(0, 120) : '',
              founderUserId: String(customSyn.founderUserId || p.user_id),
              founderName: String(customSyn.founderName || p.display_name || 'CryptoBum').slice(0, 48),
              roleLabels: {},
              clanXp: Math.max(100, Math.round(Number(snap?.clanXp || 100))),
              clanTreasury: Math.max(0, Math.round(Number(snap?.clanTreasury || 50) * 100) / 100),
              createdAt: String(p.updated_at || new Date().toISOString()),
            });
          } else {
            continue;
          }
        }

        const prev = statsMap.get(tag) || { members: 0, onlineCount: 0, teamPnl: 0, totalPoints: 0 };
        const isOnline = isWithinOnlineWindow(p.updated_at, nowMs);
        const dailyPnl = Number(snap?.dailyTournamentPnl || 0);
        const playerSeasonNum = Number(p.season_number || 1);
        const seasonPtsContribution =
          playerSeasonNum === currentSeasonNum ? Math.max(0, Math.round(Number(p.season_points || 0))) : 0;
        statsMap.set(tag, {
          members: prev.members + 1,
          onlineCount: prev.onlineCount + (isOnline ? 1 : 0),
          teamPnl: Math.round((prev.teamPnl + (Number.isFinite(dailyPnl) ? dailyPnl : 0)) * 100) / 100,
          totalPoints: prev.totalPoints + seasonPtsContribution,
        });
      }

      const clans = Array.from(clanMap.values())
        .map((c) => {
          const st = statsMap.get(c.tag) || { members: 0, onlineCount: 0, teamPnl: 0, totalPoints: 0 };
          const level = getClanLevelFromXp(c.clanXp);
          const maxMembers = getClanMaxMembers(level);
          return { ...c, level, maxMembers, ...st };
        })
        .sort((a, b) => b.totalPoints - a.totalPoints || b.teamPnl - a.teamPnl || b.members - a.members);

      return json({ clans }, 200, origin);
    }

    if (action === 'clan-roster' && request.method === 'GET') {
      const requestedTag = (url.searchParams.get('tag') || '').trim().toUpperCase().slice(0, 4);
      const { data: me } = await db
        .from('players')
        .select('syndicate_tag')
        .eq('user_id', userId)
        .maybeSingle();
      const myTag = typeof me?.syndicate_tag === 'string' ? me.syndicate_tag.trim().toUpperCase().slice(0, 4) : '';
      const clanTag = requestedTag || myTag;
      if (!clanTag) return json({ members: [], myTag: '', isMember: false }, 200, origin);

      let { data: clanRow, error: clanRowErr } = await db
        .from('clans')
        .select('founder_user_id, founder_name, motto, icon, role_labels, member_roles, clan_xp, treasury_usd, weekly_contracts')
        .eq('tag', clanTag)
        .maybeSingle();
      if (clanRowErr) {
        const { data: midClanRow, error: midErr } = await db
          .from('clans')
          .select('founder_user_id, founder_name, motto, icon, role_labels, member_roles, clan_xp, treasury_usd')
          .eq('tag', clanTag)
          .maybeSingle();
        if (!midErr) {
          clanRow = midClanRow as typeof clanRow;
        } else {
          const legacyClanRow = await db
            .from('clans')
            .select('founder_user_id, founder_name, motto, icon, role_labels, member_roles')
            .eq('tag', clanTag)
            .maybeSingle();
          clanRow = legacyClanRow.data as typeof clanRow;
        }
      }
      const founderId = clanRow?.founder_user_id ? String(clanRow.founder_user_id) : '';
      const founderName = typeof clanRow?.founder_name === 'string' ? clanRow.founder_name : '';
      const roleLabels = sanitizeRoleLabels(clanRow?.role_labels);
      const memberRoles = clanRow?.member_roles || {};

      let { data: memberRows, error: memErr } = await db
        .from('players')
        .select('user_id, display_name, avatar, syndicate_tag, updated_at, clan_joined_at, created_at')
        .eq('syndicate_tag', clanTag)
        .eq('is_banned', false)
        .limit(100);
      if (memErr) {
        const legacyMembers = await db
          .from('players')
          .select('user_id, display_name, avatar, syndicate_tag, updated_at, created_at')
          .eq('syndicate_tag', clanTag)
          .eq('is_banned', false)
          .limit(100);
        memberRows = legacyMembers.data as typeof memberRows;
        memErr = legacyMembers.error;
      }
      if (memErr) throw memErr;

      const ids = (memberRows || []).map((m) => m.user_id);
      const saveMap = new Map<number, Record<string, unknown>>();
      if (ids.length > 0) {
        const { data: saveRows } = await db.from('saves').select('user_id, state').in('user_id', ids);
        for (const s of saveRows || []) {
          if (s.state && typeof s.state === 'object' && !Array.isArray(s.state)) {
            saveMap.set(Number(s.user_id), s.state as Record<string, unknown>);
          }
        }
      }

      const nowMs = Date.now();
      let deputyCount = 0;
      let officerCount = 0;
      const currentRoles = (clanRow?.member_roles && typeof clanRow.member_roles === 'object' && !Array.isArray(clanRow.member_roles))
        ? (clanRow.member_roles as Record<string, string>)
        : {};
      for (const r of Object.values(currentRoles)) {
        if (r === 'deputy') deputyCount++;
        if (r === 'officer') officerCount++;
      }

      const members = (memberRows || [])
        .map((m) => {
          const snap = saveMap.get(Number(m.user_id));
          const isPlayer = String(m.user_id) === String(userId);
          const hidden = Boolean(snap?.profileHidden) && !isPlayer;
          const customSyn =
            snap?.customSyndicate && typeof snap.customSyndicate === 'object'
              ? (snap.customSyndicate as Record<string, unknown>)
              : null;
          const isFounder = founderId
            ? String(m.user_id) === founderId
            : Boolean(customSyn?.isFounder);
          const roleId: ClanRoleId = isFounder
            ? 'leader'
            : getMemberRoleFromClan(founderId, memberRoles, String(m.user_id));
          const { roleRu, roleEn } = getRoleDisplayTitles(roleId, roleLabels);
          const contrib = Math.max(0, Math.round(Number(snap?.clanContribTotal || 0)));
          const dailyPnl = Number(snap?.dailyTournamentPnl || 0);
          const isOnline = isWithinOnlineWindow(m.updated_at, nowMs);
          const joinedAt =
            typeof m.clan_joined_at === 'string'
              ? m.clan_joined_at
              : typeof m.created_at === 'string'
                ? m.created_at
                : undefined;

          return {
            id: String(m.user_id),
            nick: hidden ? 'Скрытый трейдер' : m.display_name || 'CryptoBum',
            avatar: hidden ? '🕵️' : m.avatar || '👤',
            roleId,
            roleRu,
            roleEn,
            contrib,
            dailyPnl: Number.isFinite(dailyPnl) ? Math.round(dailyPnl * 100) / 100 : 0,
            isPlayer,
            isOnline: hidden ? false : isOnline,
            isFounder,
            hidden,
            joinedAt,
          };
        })
        .sort(
          (a, b) =>
            CLAN_ROLE_RANK[b.roleId] - CLAN_ROLE_RANK[a.roleId] ||
            b.dailyPnl - a.dailyPnl ||
            b.contrib - a.contrib
        );

      // Authoritative clan XP & treasury from clans table (never drops when a member leaves)
      const clanXp = Math.max(0, Math.round(Number(clanRow?.clan_xp ?? 100)));
      const clanTreasury = Math.max(0, Math.round(Number(clanRow?.treasury_usd ?? 50) * 100) / 100);
      const clanLevel = getClanLevelFromXp(clanXp);
      const maxMembers = getClanMaxMembers(clanLevel);
      const isMember = myTag === clanTag;
      const myRole = isMember
        ? getMemberRoleFromClan(founderId, memberRoles, String(userId))
        : undefined;
      const curWeekKey = getServerIsoWeekKey(nowMs);
      const wc = normalizeClanWeeklyContracts((clanRow as Record<string, unknown> | null)?.weekly_contracts, curWeekKey);
      let claimedContractIds: string[] = [];
      if (isMember) {
        const { data: claimRows, error: claimListErr } = await db
          .from('clan_contract_claims')
          .select('contract_id')
          .eq('user_id', userId)
          .eq('week_key', curWeekKey);
        if (!claimListErr && Array.isArray(claimRows)) {
          claimedContractIds = claimRows.map((r) => String(r.contract_id));
        }
      }

      return json(
        {
          members,
          clanMotto: typeof clanRow?.motto === 'string' ? clanRow.motto : '',
          clanIcon: typeof clanRow?.icon === 'string' ? clanRow.icon : '⚔️',
          founderUserId: founderId,
          founderName,
          roleLabels,
          myRole,
          myTag,
          isMember,
          clanLevel,
          clanXp,
          clanTreasury,
          maxMembers,
          deputyCount,
          officerCount,
          deputyLimit: CLAN_ROLE_LIMITS.deputy,
          officerLimit: CLAN_ROLE_LIMITS.officer,
          weeklyContracts: {
            ...wc,
            claimedContractIds,
          },
        },
        200,
        origin
      );
    }

    if (action === 'clans/create' && request.method === 'POST') {
      const body = await readBody(request, 2_048);
      if (!body) return json({ ok: false, error: 'invalid_request' }, 400, origin);

      const tag = (typeof body.tag === 'string' ? body.tag : '')
        .replace(/[^A-Z0-9А-ЯЁ]/gi, '')
        .toUpperCase()
        .slice(0, 4);
      const name = (typeof body.name === 'string' ? body.name : '').trim().slice(0, 20);
      const icon = (typeof body.icon === 'string' ? body.icon : '⚔️').trim().slice(0, 8) || '⚔️';
      const motto = (typeof body.motto === 'string' ? body.motto : '')
        .replace(/[\u0000-\u001F\u007F]/g, ' ')
        .trim()
        .slice(0, 120);

      if (tag.length < 2 || name.length < 2) {
        return json({ ok: false, error: 'invalid_clan_fields' }, 400, origin);
      }

      const { data: me } = await db
        .from('players')
        .select('display_name, syndicate_tag, is_banned')
        .eq('user_id', userId)
        .maybeSingle();
      if (me?.is_banned) return json({ ok: false, error: 'account_banned' }, 403, origin);
      if (typeof me?.syndicate_tag === 'string' && me.syndicate_tag.trim()) {
        return json({ ok: false, error: 'already_in_clan' }, 409, origin);
      }
      const founderName = (me?.display_name || 'CryptoBum').slice(0, 48);

      const { data: existingTag } = await db
        .from('clans')
        .select('tag')
        .eq('tag', tag)
        .maybeSingle();
      if (existingTag) {
        return json({ ok: false, error: 'tag_taken' }, 409, origin);
      }

      let { data: created, error: createErr } = await db
        .from('clans')
        .insert({
          tag,
          name,
          icon,
          motto,
          founder_user_id: userId,
          founder_name: founderName,
          role_labels: {},
          member_roles: {},
          clan_xp: 100,
          treasury_usd: 50,
        })
        .select('tag, name, icon, motto, founder_user_id, founder_name, role_labels, clan_xp, treasury_usd, created_at')
        .maybeSingle();

      if (createErr && (createErr as { code?: string }).code !== '23505') {
        const legacyCreated = await db
          .from('clans')
          .insert({
            tag,
            name,
            icon,
            motto,
            founder_user_id: userId,
            founder_name: founderName,
            role_labels: {},
            member_roles: {},
          })
          .select('tag, name, icon, motto, founder_user_id, founder_name, role_labels, created_at')
          .maybeSingle();
        created = legacyCreated.data as typeof created;
        createErr = legacyCreated.error;
      }

      if (createErr && (createErr as { code?: string }).code === '23505') {
        return json({ ok: false, error: 'tag_taken' }, 409, origin);
      }

      const nowIso = new Date().toISOString();
      const { error: joinUpdErr } = await db
        .from('players')
        .update({ syndicate_tag: tag, clan_joined_at: nowIso })
        .eq('user_id', userId);
      if (joinUpdErr) {
        await db.from('players').update({ syndicate_tag: tag }).eq('user_id', userId);
      }

      const clanXp = Math.max(0, Math.round(Number(created?.clan_xp ?? 100)));
      const clanTreasury = Math.max(0, Math.round(Number(created?.treasury_usd ?? 50) * 100) / 100);
      const clanLevel = getClanLevelFromXp(clanXp);
      const maxMembers = getClanMaxMembers(clanLevel);

      return json(
        {
          ok: true,
          clan: {
            tag,
            name: created?.name || name,
            icon: created?.icon || icon,
            motto: created?.motto || motto,
            founderUserId: String(created?.founder_user_id || userId),
            founderName: created?.founder_name || founderName,
            roleLabels: sanitizeRoleLabels(created?.role_labels),
            clanXp,
            clanTreasury,
            level: clanLevel,
            maxMembers,
            members: 1,
            onlineCount: 1,
            teamPnl: 0,
            totalPoints: 0,
            createdAt: created?.created_at || nowIso,
          },
        },
        200,
        origin
      );
    }

    if (action === 'clans/join' && request.method === 'POST') {
      const { data: banCheck } = await db
        .from('players')
        .select('syndicate_tag, is_banned')
        .eq('user_id', userId)
        .maybeSingle();
      if (banCheck?.is_banned) return json({ ok: false, error: 'account_banned' }, 403, origin);
      if (typeof banCheck?.syndicate_tag === 'string' && banCheck.syndicate_tag.trim()) {
        return json({ ok: false, error: 'already_in_clan' }, 409, origin);
      }
      const body = await readBody(request, 1_024);
      const tag = (typeof body?.tag === 'string' ? body.tag : '')
        .replace(/[^A-Z0-9А-ЯЁ]/gi, '')
        .toUpperCase()
        .slice(0, 4);
      if (tag.length < 2) {
        return json({ ok: false, error: 'invalid_tag' }, 400, origin);
      }

      let { data: clanRow, error: clanLookupErr } = await db
        .from('clans')
        .select('tag, name, icon, motto, founder_user_id, founder_name, role_labels, clan_xp, treasury_usd, created_at')
        .eq('tag', tag)
        .maybeSingle();
      if (clanLookupErr) {
        const legacyClan = await db
          .from('clans')
          .select('tag, name, icon, motto, founder_user_id, founder_name, role_labels, created_at')
          .eq('tag', tag)
          .maybeSingle();
        clanRow = legacyClan.data as typeof clanRow;
      }

      let resolved = clanRow
        ? {
            tag: clanRow.tag,
            name: clanRow.name,
            icon: clanRow.icon,
            motto: clanRow.motto,
            founderUserId: String(clanRow.founder_user_id),
            founderName: clanRow.founder_name,
            roleLabels: sanitizeRoleLabels(clanRow.role_labels),
            clanXp: Math.max(0, Math.round(Number(clanRow.clan_xp ?? 100))),
            clanTreasury: Math.max(0, Math.round(Number(clanRow.treasury_usd ?? 50) * 100) / 100),
            createdAt: clanRow.created_at,
          }
        : null;

      if (!resolved) {
        const { data: members } = await db
          .from('players')
          .select('user_id, display_name')
          .eq('syndicate_tag', tag)
          .limit(5);
        for (const m of members || []) {
          const { data: sRow } = await db.from('saves').select('state').eq('user_id', m.user_id).maybeSingle();
          const snap = sRow?.state as Record<string, unknown> | null;
          const cs = snap?.customSyndicate as Record<string, unknown> | null;
          if (cs && typeof cs.name === 'string') {
            resolved = {
              tag,
              name: cs.name.slice(0, 20),
              icon: typeof cs.icon === 'string' ? cs.icon.slice(0, 8) : '⚔️',
              motto: typeof cs.motto === 'string' ? cs.motto.slice(0, 120) : '',
              founderUserId: String(cs.founderUserId || m.user_id),
              founderName: String(cs.founderName || m.display_name || 'CryptoBum'),
              roleLabels: {},
              clanXp: Math.max(100, Math.round(Number(snap?.clanXp || 100))),
              clanTreasury: Math.max(0, Math.round(Number(snap?.clanTreasury || 50) * 100) / 100),
              createdAt: new Date().toISOString(),
            };
            break;
          }
        }
      }

      if (!resolved) {
        return json({ ok: false, error: 'clan_not_found' }, 404, origin);
      }

      const { data: memberRows } = await db
        .from('players')
        .select('user_id')
        .eq('syndicate_tag', resolved.tag)
        .eq('is_banned', false);
      const currentMembers = memberRows?.length || 0;
      const clanLevel = getClanLevelFromXp(resolved.clanXp);
      const maxMembers = getClanMaxMembers(clanLevel);
      if (currentMembers >= maxMembers) {
        return json({ ok: false, error: 'clan_full', maxMembers, currentMembers }, 409, origin);
      }

      const { error: joinSetErr } = await db
        .from('players')
        .update({ syndicate_tag: resolved.tag, clan_joined_at: new Date().toISOString() })
        .eq('user_id', userId);
      if (joinSetErr) {
        await db.from('players').update({ syndicate_tag: resolved.tag }).eq('user_id', userId);
      }
      await db
        .from('clan_invites')
        .update({ status: 'accepted' })
        .eq('clan_tag', resolved.tag)
        .eq('invitee_user_id', userId)
        .eq('status', 'pending');

      return json(
        {
          ok: true,
          clan: {
            ...resolved,
            level: clanLevel,
            maxMembers,
            members: currentMembers + 1,
            onlineCount: 1,
            teamPnl: 0,
            totalPoints: 0,
          },
        },
        200,
        origin
      );
    }

    if (action === 'clans/leave' && request.method === 'POST') {
      const { data: me } = await db
        .from('players')
        .select('syndicate_tag, is_banned')
        .eq('user_id', userId)
        .maybeSingle();
      if (me?.is_banned) return json({ ok: false, error: 'account_banned' }, 403, origin);
      const prevTag = typeof me?.syndicate_tag === 'string' ? me.syndicate_tag.trim().toUpperCase().slice(0, 4) : '';
      let disbanded = false;
      let newLeaderId: string | undefined;
      let newLeaderName: string | undefined;

      if (prevTag) {
        const { data: clanRow } = await db
          .from('clans')
          .select('founder_user_id, founder_name, member_roles')
          .eq('tag', prevTag)
          .maybeSingle();
        const isFounder = clanRow && String(clanRow.founder_user_id) === String(userId);

        if (isFounder) {
          let { data: otherPlayers, error: otherErr } = await db
            .from('players')
            .select('user_id, display_name, season_points, balance, net_worth, clan_joined_at, created_at')
            .eq('syndicate_tag', prevTag)
            .neq('user_id', userId)
            .eq('is_banned', false);
          if (otherErr) {
            const legacyOthers = await db
              .from('players')
              .select('user_id, display_name, season_points, balance, net_worth, created_at')
              .eq('syndicate_tag', prevTag)
              .neq('user_id', userId)
              .eq('is_banned', false);
            otherPlayers = legacyOthers.data as typeof otherPlayers;
          }

          if (!otherPlayers || otherPlayers.length === 0) {
            await db.from('chat_messages').delete().eq('channel', 'clan').eq('clan_tag', prevTag);
            await db.from('clan_invites').delete().eq('clan_tag', prevTag);
            await db.from('clans').delete().eq('tag', prevTag);
            disbanded = true;
          } else {
            const currentRoles =
              clanRow.member_roles && typeof clanRow.member_roles === 'object' && !Array.isArray(clanRow.member_roles)
                ? { ...(clanRow.member_roles as Record<string, unknown>) }
                : {};
            delete currentRoles[String(userId)];

            const otherIds = otherPlayers.map((p) => p.user_id);
            const { data: sRows } = await db.from('saves').select('user_id, state').in('user_id', otherIds);
            const sMap = new Map<number, Record<string, unknown>>();
            for (const s of sRows || []) {
              if (s.state && typeof s.state === 'object') sMap.set(Number(s.user_id), s.state as Record<string, unknown>);
            }

            const candidates = otherPlayers.map((cand) => {
              const targetUidStr = String(cand.user_id);
              const roleId = normalizeClanRole(currentRoles[targetUidStr]);
              const rank = CLAN_ROLE_RANK[roleId] || 1;
              const joinedIso = cand.clan_joined_at || cand.created_at || '9999-12-31T00:00:00.000Z';
              const joinedMs = Number.isFinite(Date.parse(String(joinedIso)))
                ? Date.parse(String(joinedIso))
                : Number.MAX_SAFE_INTEGER;
              const snap = sMap.get(Number(cand.user_id));
              const contrib = Math.max(0, Math.round(Number(snap?.clanContribTotal || 0)));
              const seasonPoints = Math.max(0, Math.round(Number(cand.season_points || 0)));
              const netWorth = Math.max(0, Math.round(Number(cand.net_worth || 0)));
              return {
                ...cand,
                roleId,
                rank,
                joinedMs,
                contrib,
                seasonPoints,
                netWorth,
              };
            });

            // Auto-transfer leadership: Deputy longest in clan first; fallback to highest rank then longest tenure
            candidates.sort(
              (a, b) =>
                b.rank - a.rank ||
                a.joinedMs - b.joinedMs ||
                b.contrib - a.contrib ||
                b.seasonPoints - a.seasonPoints ||
                b.netWorth - a.netWorth
            );

            const successor = candidates[0];
            delete currentRoles[String(successor.user_id)];
            newLeaderId = String(successor.user_id);
            newLeaderName = String(successor.display_name || 'CryptoBum');

            await db
              .from('clans')
              .update({
                founder_user_id: successor.user_id,
                founder_name: newLeaderName,
                member_roles: currentRoles,
              })
              .eq('tag', prevTag);
          }
        } else if (clanRow?.member_roles && typeof clanRow.member_roles === 'object') {
          const nextRoles = { ...(clanRow.member_roles as Record<string, unknown>) };
          delete nextRoles[String(userId)];
          await db.from('clans').update({ member_roles: nextRoles }).eq('tag', prevTag);
        }
      }
      const { error: leaveClrErr } = await db
        .from('players')
        .update({ syndicate_tag: null, clan_joined_at: null })
        .eq('user_id', userId);
      if (leaveClrErr) {
        await db.from('players').update({ syndicate_tag: null }).eq('user_id', userId);
      }
      return json({ ok: true, disbanded, newLeaderId, newLeaderName }, 200, origin);
    }

    if (action === 'clans/disband' && request.method === 'POST') {
      const body = await readBody(request, 1_024);
      const confirmTag = (typeof body?.confirmTag === 'string' ? body.confirmTag : '')
        .replace(/[^A-Z0-9А-ЯЁ]/gi, '')
        .toUpperCase()
        .slice(0, 4);

      const { data: me } = await db
        .from('players')
        .select('syndicate_tag, is_banned')
        .eq('user_id', userId)
        .maybeSingle();
      if (me?.is_banned) return json({ ok: false, error: 'account_banned' }, 403, origin);
      const clanTag = typeof me?.syndicate_tag === 'string' ? me.syndicate_tag.trim().toUpperCase().slice(0, 4) : '';
      if (!clanTag) return json({ ok: false, error: 'not_in_clan' }, 403, origin);
      if (confirmTag !== clanTag) {
        return json({ ok: false, error: 'confirm_tag_mismatch' }, 400, origin);
      }

      const { data: clanRow } = await db
        .from('clans')
        .select('tag, founder_user_id')
        .eq('tag', clanTag)
        .maybeSingle();
      if (!clanRow) return json({ ok: false, error: 'clan_not_found' }, 404, origin);
      if (String(clanRow.founder_user_id || '') !== String(userId)) {
        return json({ ok: false, error: 'leader_only' }, 403, origin);
      }

      const { data: memberRows } = await db
        .from('players')
        .select('user_id')
        .eq('syndicate_tag', clanTag);
      const memberIds = (memberRows || []).map((r) => Number(r.user_id)).filter((n) => Number.isSafeInteger(n) && n > 0);

      const { error: disbandClrErr } = await db
        .from('players')
        .update({ syndicate_tag: null, clan_joined_at: null })
        .eq('syndicate_tag', clanTag);
      if (disbandClrErr) {
        await db.from('players').update({ syndicate_tag: null }).eq('syndicate_tag', clanTag);
      }

      let leaderAdminRev: number | undefined;
      let leaderSaveSeq: number | undefined;
      if (memberIds.length > 0) {
        const { data: saveRows } = await db
          .from('saves')
          .select('user_id, state')
          .in('user_id', memberIds);
        const nowIso = new Date().toISOString();
        for (const row of saveRows || []) {
          if (row.state && typeof row.state === 'object' && !Array.isArray(row.state)) {
            const st = row.state as Record<string, unknown>;
            const nextAdminRev = Math.max(0, Math.floor(Number(st.adminRevision) || 0)) + 1;
            const nextSaveSeq = Math.max(0, Math.floor(Number(st.saveSeq) || 0)) + 1;
            if (Number(row.user_id) === userId) {
              leaderAdminRev = nextAdminRev;
              leaderSaveSeq = nextSaveSeq;
            }
            const nextState = {
              ...st,
              syndicateId: '',
              customSyndicate: null,
              clanXp: 0,
              clanTreasury: 0,
              clanContribTotal: 0,
              clanUpgrades: {},
              clanChatMessages: [],
              unreadClanChat: false,
              adminRevision: nextAdminRev,
              saveSeq: nextSaveSeq,
            };
            await db
              .from('saves')
              .update({ state: nextState, updated_at: nowIso })
              .eq('user_id', row.user_id);
          }
        }
      }

      await db.from('chat_messages').delete().eq('channel', 'clan').eq('clan_tag', clanTag);
      await db.from('clan_invites').delete().eq('clan_tag', clanTag);
      await db.from('clans').delete().eq('tag', clanTag);

      return json(
        {
          ok: true,
          disbandedTag: clanTag,
          ...(leaderAdminRev !== undefined ? { adminRevision: leaderAdminRev } : {}),
          ...(leaderSaveSeq !== undefined ? { saveSeq: leaderSaveSeq } : {}),
        },
        200,
        origin
      );
    }

    if (action === 'clans/contribute' && request.method === 'POST') {
      const body = await readBody(request, 1_024);
      const amt = Math.round(Number(body?.amountUsd || 0) * 100) / 100;
      if (!Number.isFinite(amt) || amt < 10 || amt > 5_000) {
        return json({ ok: false, error: 'invalid_amount' }, 400, origin);
      }

      const { data: me } = await db
        .from('players')
        .select('syndicate_tag, is_banned')
        .eq('user_id', userId)
        .maybeSingle();
      if (me?.is_banned) return json({ ok: false, error: 'account_banned' }, 403, origin);
      const clanTag = typeof me?.syndicate_tag === 'string' ? me.syndicate_tag.trim().toUpperCase().slice(0, 4) : '';
      if (!clanTag) return json({ ok: false, error: 'not_in_clan' }, 403, origin);

      const { data: saveRow } = await db
        .from('saves')
        .select('state')
        .eq('user_id', userId)
        .maybeSingle();
      const snap = saveRow?.state && typeof saveRow.state === 'object' && !Array.isArray(saveRow.state)
        ? (saveRow.state as Record<string, unknown>)
        : null;
      if (!snap) return json({ ok: false, error: 'save_not_found' }, 400, origin);

      const curBal = Math.round(Number(snap.balance || 0) * 100) / 100;
      if (!Number.isFinite(curBal) || curBal < amt) {
        return json({ ok: false, error: 'insufficient_balance' }, 400, origin);
      }

      let { data: clanRow, error: clanWcSelErr } = await db
        .from('clans')
        .select('clan_xp, treasury_usd, weekly_contracts')
        .eq('tag', clanTag)
        .maybeSingle();
      if (clanWcSelErr) {
        const fallbackClanRow = await db
          .from('clans')
          .select('clan_xp, treasury_usd')
          .eq('tag', clanTag)
          .maybeSingle();
        clanRow = fallbackClanRow.data as typeof clanRow;
      }
      if (!clanRow) return json({ ok: false, error: 'clan_not_found' }, 404, origin);

      const gainedXp = Math.max(5, Math.round(amt * 0.6));
      const gainedSeasonPts = Math.max(2, Math.round(amt * 0.2));
      const nextClanXp = Math.max(0, Math.round(Number(clanRow.clan_xp ?? 100))) + gainedXp;
      const nextClanTreasury = Math.round((Math.max(0, Number(clanRow.treasury_usd ?? 50)) + amt) * 100) / 100;
      const nextBalance = Math.max(0, Math.round((curBal - amt) * 100) / 100);
      const nextContrib = Math.round((Math.max(0, Number(snap.clanContribTotal || 0)) + amt) * 100) / 100;
      const nextBonusPts = Math.max(0, Math.round(Number(snap.seasonBonusPoints || 0))) + gainedSeasonPts;
      const curStress = Math.round(Number(snap.stress ?? (snap.stressScaleVersion === 2 ? 90 : 0)));
      const nextStress =
        snap.stressScaleVersion === 2
          ? Math.min(300, Math.max(0, curStress + 2))
          : Math.max(0, curStress - 2);
      const nowIso = new Date().toISOString();

      if (!clanWcSelErr) {
        const curWeekKey = getServerIsoWeekKey();
        const nextWc = normalizeClanWeeklyContracts((clanRow as Record<string, unknown>).weekly_contracts, curWeekKey);
        nextWc.treasuryUsd = Math.round((nextWc.treasuryUsd + amt) * 100) / 100;
        const { error: clanUpdErr } = await db
          .from('clans')
          .update({ clan_xp: nextClanXp, treasury_usd: nextClanTreasury, weekly_contracts: nextWc })
          .eq('tag', clanTag);
        if (clanUpdErr) throw clanUpdErr;
      } else {
        const { error: clanUpdErr } = await db
          .from('clans')
          .update({ clan_xp: nextClanXp, treasury_usd: nextClanTreasury })
          .eq('tag', clanTag);
        if (clanUpdErr) throw clanUpdErr;
      }

      const nextAdminRev = Math.max(0, Math.floor(Number(snap.adminRevision) || 0)) + 1;
      const nextSaveSeq = Math.max(0, Math.floor(Number(snap.saveSeq) || 0)) + 1;
      const nextState = {
        ...snap,
        balance: nextBalance,
        clanXp: nextClanXp,
        clanTreasury: nextClanTreasury,
        clanContribTotal: nextContrib,
        seasonBonusPoints: nextBonusPts,
        stress: nextStress,
        adminRevision: nextAdminRev,
        saveSeq: nextSaveSeq,
      };
      await db.from('saves').update({ state: nextState, updated_at: nowIso }).eq('user_id', userId);
      await db.from('players').update({ balance: nextBalance, updated_at: nowIso }).eq('user_id', userId);

      return json(
        {
          ok: true,
          amountUsd: amt,
          gainedXp,
          gainedSeasonPts,
          clanXp: nextClanXp,
          clanTreasury: nextClanTreasury,
          balance: nextBalance,
          clanContribTotal: nextContrib,
          seasonBonusPoints: nextBonusPts,
          stress: nextStress,
          adminRevision: nextAdminRev,
          saveSeq: nextSaveSeq,
        },
        200,
        origin
      );
    }

    if (action === 'clans/contracts/claim' && request.method === 'POST') {
      const body = await readBody(request, 1_024);
      const contractId = typeof body?.contractId === 'string' ? body.contractId.trim() : '';
      const def = AC_CLAN_WEEKLY_CONTRACT_DEFS.find((c) => c.id === contractId);
      if (!def) {
        return json({ ok: false, error: 'invalid_contract' }, 400, origin);
      }

      const { data: me } = await db
        .from('players')
        .select('syndicate_tag, is_banned')
        .eq('user_id', userId)
        .maybeSingle();
      if (me?.is_banned) return json({ ok: false, error: 'account_banned' }, 403, origin);
      const clanTag = typeof me?.syndicate_tag === 'string' ? me.syndicate_tag.trim().toUpperCase().slice(0, 4) : '';
      if (!clanTag) return json({ ok: false, error: 'not_in_clan' }, 403, origin);

      const { data: clanRow, error: clanWcErr } = await db
        .from('clans')
        .select('clan_xp, treasury_usd, weekly_contracts')
        .eq('tag', clanTag)
        .maybeSingle();
      if (clanWcErr) return json({ ok: false, error: 'contracts_not_migrated' }, 503, origin);
      if (!clanRow) return json({ ok: false, error: 'clan_not_found' }, 404, origin);

      const nowMs = Date.now();
      const curWeekKey = getServerIsoWeekKey(nowMs);
      const wc = normalizeClanWeeklyContracts(clanRow.weekly_contracts, curWeekKey);
      const progressVal = Number(wc[def.metric] || 0);
      if (progressVal < def.target) {
        return json({ ok: false, error: 'contract_not_completed' }, 400, origin);
      }

      const { data: existingClaim, error: existingClaimErr } = await db
        .from('clan_contract_claims')
        .select('id')
        .eq('user_id', userId)
        .eq('week_key', curWeekKey)
        .eq('contract_id', def.id)
        .maybeSingle();
      if (existingClaimErr) return json({ ok: false, error: 'contracts_not_migrated' }, 503, origin);
      if (existingClaim) return json({ ok: false, error: 'already_claimed' }, 409, origin);

      const { data: saveRow } = await db
        .from('saves')
        .select('state')
        .eq('user_id', userId)
        .maybeSingle();
      const snap = saveRow?.state && typeof saveRow.state === 'object' && !Array.isArray(saveRow.state)
        ? (saveRow.state as Record<string, unknown>)
        : null;
      if (!snap) return json({ ok: false, error: 'save_not_found' }, 400, origin);

      const { error: insertClaimErr } = await db
        .from('clan_contract_claims')
        .insert({
          clan_tag: clanTag,
          user_id: userId,
          week_key: curWeekKey,
          contract_id: def.id,
        });
      if (insertClaimErr) {
        if (String(insertClaimErr.code || '') === '23505') {
          return json({ ok: false, error: 'already_claimed' }, 409, origin);
        }
        throw insertClaimErr;
      }

      let nextClanXp = Math.max(0, Math.round(Number(clanRow.clan_xp ?? 100)));
      let nextClanTreasury = Math.max(0, Math.round(Number(clanRow.treasury_usd ?? 50) * 100) / 100);
      let clanXpGain = 0;
      let clanTreasuryGain = 0;
      if (!wc.completedIds.includes(def.id)) {
        wc.completedIds.push(def.id);
        clanXpGain = def.clanXp;
        clanTreasuryGain = def.clanTreasury;
        nextClanXp += clanXpGain;
        nextClanTreasury = Math.round((nextClanTreasury + clanTreasuryGain) * 100) / 100;
      }

      const { error: clanUpdErr } = await db
        .from('clans')
        .update({
          clan_xp: nextClanXp,
          treasury_usd: nextClanTreasury,
          weekly_contracts: wc,
        })
        .eq('tag', clanTag);
      if (clanUpdErr) throw clanUpdErr;

      const dep = depositEnergyStressToEdgeVault(snap.boostVault, def.energy, def.stress, nowMs);
      const curFocus = Math.max(0, Math.round(Number(snap.focus ?? 100)));
      const nextFocus =
        dep.overflowEnergy > 0 ? Math.min(300, Math.max(0, curFocus + dep.overflowEnergy)) : curFocus;
      const isV2 = snap.stressScaleVersion === 2;
      const curStress = Math.round(Number(snap.stress ?? (isV2 ? 90 : 0)));
      const nextStress =
        dep.overflowStress > 0
          ? isV2
            ? Math.min(300, Math.max(0, curStress + dep.overflowStress))
            : Math.max(0, curStress - dep.overflowStress)
          : curStress;
      const nextSeasonPts = Math.max(0, Math.round(Number(snap.seasonBonusPoints || 0))) + def.pts;
      const nextAdminRev = Math.max(0, Math.floor(Number(snap.adminRevision) || 0)) + 1;
      const nextSaveSeq = Math.max(0, Math.floor(Number(snap.saveSeq) || 0)) + 1;
      const nowIso = new Date(nowMs).toISOString();

      const nextState = {
        ...snap,
        boostVault: dep.vault,
        focus: nextFocus,
        stress: nextStress,
        seasonBonusPoints: nextSeasonPts,
        clanXp: nextClanXp,
        clanTreasury: nextClanTreasury,
        adminRevision: nextAdminRev,
        saveSeq: nextSaveSeq,
      };
      await db.from('saves').update({ state: nextState, updated_at: nowIso }).eq('user_id', userId);

      const { data: claimRows } = await db
        .from('clan_contract_claims')
        .select('contract_id')
        .eq('user_id', userId)
        .eq('week_key', curWeekKey);
      const claimedContractIds = Array.isArray(claimRows) ? claimRows.map((r) => String(r.contract_id)) : [def.id];

      return json(
        {
          ok: true,
          contractId: def.id,
          clanXp: nextClanXp,
          clanTreasury: nextClanTreasury,
          clanXpGain,
          clanTreasuryGain,
          gainedEnergy: def.energy,
          gainedStress: def.stress,
          gainedSeasonPts: def.pts,
          boostVault: dep.vault,
          focus: nextFocus,
          stress: nextStress,
          seasonBonusPoints: nextSeasonPts,
          weeklyContracts: { ...wc, claimedContractIds },
          adminRevision: nextAdminRev,
          saveSeq: nextSaveSeq,
        },
        200,
        origin
      );
    }

    if (action === 'clans/research' && request.method === 'POST') {
      const CLAN_UPGRADE_CATALOG: ReadonlyArray<{ id: string; costTreasury: number; minLevel: number; requiresId?: string }> = [
        { id: 'clan_fee_cut', costTreasury: 150, minLevel: 1 },
        { id: 'clan_trade_2', costTreasury: 350, minLevel: 4, requiresId: 'clan_fee_cut' },
        { id: 'clan_slip_desk', costTreasury: 750, minLevel: 8, requiresId: 'clan_trade_2' },
        { id: 'clan_trade_4', costTreasury: 1400, minLevel: 13, requiresId: 'clan_slip_desk' },
        { id: 'clan_citadel', costTreasury: 2500, minLevel: 18, requiresId: 'clan_trade_4' },
        { id: 'clan_stress_lounge', costTreasury: 150, minLevel: 1 },
        { id: 'clan_mind_2', costTreasury: 350, minLevel: 4, requiresId: 'clan_stress_lounge' },
        { id: 'clan_sleep_suite', costTreasury: 750, minLevel: 8, requiresId: 'clan_mind_2' },
        { id: 'clan_vip_lounge', costTreasury: 1400, minLevel: 13, requiresId: 'clan_sleep_suite' },
        { id: 'clan_mind_5', costTreasury: 2500, minLevel: 18, requiresId: 'clan_vip_lounge' },
        { id: 'clan_p2p_1', costTreasury: 150, minLevel: 1 },
        { id: 'clan_p2p_desk', costTreasury: 350, minLevel: 4, requiresId: 'clan_p2p_1' },
        { id: 'clan_p2p_3', costTreasury: 750, minLevel: 8, requiresId: 'clan_p2p_desk' },
        { id: 'clan_p2p_4', costTreasury: 1400, minLevel: 13, requiresId: 'clan_p2p_3' },
        { id: 'clan_p2p_5', costTreasury: 2500, minLevel: 18, requiresId: 'clan_p2p_4' },
        { id: 'clan_whale_1', costTreasury: 150, minLevel: 1 },
        { id: 'clan_whale_2', costTreasury: 350, minLevel: 4, requiresId: 'clan_whale_1' },
        { id: 'clan_whale_radar', costTreasury: 750, minLevel: 8, requiresId: 'clan_whale_2' },
        { id: 'clan_whale_4', costTreasury: 1400, minLevel: 13, requiresId: 'clan_whale_radar' },
        { id: 'clan_whale_5', costTreasury: 2500, minLevel: 18, requiresId: 'clan_whale_4' },
        { id: 'clan_job_1', costTreasury: 150, minLevel: 1 },
        { id: 'clan_job_2', costTreasury: 350, minLevel: 4, requiresId: 'clan_job_1' },
        { id: 'clan_job_agency', costTreasury: 750, minLevel: 8, requiresId: 'clan_job_2' },
        { id: 'clan_job_4', costTreasury: 1400, minLevel: 13, requiresId: 'clan_job_agency' },
        { id: 'clan_job_5', costTreasury: 2500, minLevel: 18, requiresId: 'clan_job_4' },
      ];
      const CLAN_MAX_RESEARCH_NODES = 15;

      const body = await readBody(request, 1_024);
      const op = body?.action === 'reset' ? 'reset' : body?.action === 'buy' ? 'buy' : '';
      if (!op) return json({ ok: false, error: 'invalid_action' }, 400, origin);

      const { data: me } = await db
        .from('players')
        .select('syndicate_tag, is_banned')
        .eq('user_id', userId)
        .maybeSingle();
      if (me?.is_banned) return json({ ok: false, error: 'account_banned' }, 403, origin);
      const clanTag = typeof me?.syndicate_tag === 'string' ? me.syndicate_tag.trim().toUpperCase().slice(0, 4) : '';
      if (!clanTag) return json({ ok: false, error: 'not_in_clan' }, 403, origin);

      const { data: clanRow } = await db
        .from('clans')
        .select('founder_user_id, member_roles, role_labels, clan_xp, treasury_usd')
        .eq('tag', clanTag)
        .maybeSingle();
      if (!clanRow) return json({ ok: false, error: 'clan_not_found' }, 404, origin);

      const myRole = getMemberRoleFromClan(String(clanRow.founder_user_id || ''), clanRow.member_roles, String(userId));
      if (myRole !== 'leader' && myRole !== 'deputy') {
        return json({ ok: false, error: 'forbidden' }, 403, origin);
      }

      const nextLabels = sanitizeRoleLabels(clanRow.role_labels);
      const currentResearch = new Set<string>(Array.isArray(nextLabels.__research) ? nextLabels.__research : []);
      const clanXp = Math.max(0, Math.round(Number(clanRow.clan_xp ?? 100)));
      const curTreasury = Math.max(0, Math.round(Number(clanRow.treasury_usd ?? 50) * 100) / 100);

      if (op === 'reset') {
        const ownedNodes = CLAN_UPGRADE_CATALOG.filter((u) => currentResearch.has(u.id));
        if (ownedNodes.length === 0) {
          return json({ ok: false, error: 'nothing_to_reset' }, 400, origin);
        }
        const refund = Math.round(ownedNodes.reduce((sum, u) => sum + u.costTreasury, 0) * 0.5);
        const nextTreasury = Math.round((curTreasury + refund) * 100) / 100;
        delete nextLabels.__research;
        const { error: updErr } = await db
          .from('clans')
          .update({ treasury_usd: nextTreasury, role_labels: nextLabels })
          .eq('tag', clanTag);
        if (updErr) throw updErr;
        return json(
          {
            ok: true,
            clanXp,
            clanTreasury: nextTreasury,
            research: [],
            roleLabels: nextLabels,
            refund,
          },
          200,
          origin
        );
      }

      const upgradeId = typeof body?.upgradeId === 'string' ? body.upgradeId.trim() : '';
      const upg = CLAN_UPGRADE_CATALOG.find((u) => u.id === upgradeId);
      if (!upg) return json({ ok: false, error: 'invalid_upgrade' }, 400, origin);
      if (currentResearch.has(upg.id)) return json({ ok: false, error: 'already_researched' }, 409, origin);
      if (currentResearch.size >= CLAN_MAX_RESEARCH_NODES) {
        return json({ ok: false, error: 'research_cap_reached' }, 409, origin);
      }
      if (upg.requiresId && !currentResearch.has(upg.requiresId)) {
        return json({ ok: false, error: 'missing_prerequisite' }, 400, origin);
      }
      const clanLevel = getClanLevelFromXp(clanXp);
      if (clanLevel < upg.minLevel) {
        return json({ ok: false, error: 'level_too_low' }, 400, origin);
      }
      if (curTreasury < upg.costTreasury) {
        return json({ ok: false, error: 'insufficient_treasury' }, 400, origin);
      }

      const nextTreasury = Math.round((curTreasury - upg.costTreasury) * 100) / 100;
      currentResearch.add(upg.id);
      const researchList = Array.from(currentResearch);
      nextLabels.__research = researchList;
      const { error: updErr } = await db
        .from('clans')
        .update({ treasury_usd: nextTreasury, role_labels: nextLabels })
        .eq('tag', clanTag);
      if (updErr) throw updErr;

      return json(
        {
          ok: true,
          clanXp,
          clanTreasury: nextTreasury,
          research: researchList,
          roleLabels: nextLabels,
        },
        200,
        origin
      );
    }

    if (action === 'clans/update' && request.method === 'POST') {
      const body = await readBody(request, 2_048);
      if (!body) return json({ ok: false, error: 'invalid_request' }, 400, origin);

      const { data: me } = await db
        .from('players')
        .select('syndicate_tag, is_banned, display_name')
        .eq('user_id', userId)
        .maybeSingle();
      if (me?.is_banned) return json({ ok: false, error: 'account_banned' }, 403, origin);
      const clanTag = typeof me?.syndicate_tag === 'string' ? me.syndicate_tag.trim().toUpperCase().slice(0, 4) : '';
      if (!clanTag) return json({ ok: false, error: 'not_in_clan' }, 403, origin);

      const { data: clanRow } = await db
        .from('clans')
        .select('tag, icon, motto, founder_user_id, member_roles, role_labels')
        .eq('tag', clanTag)
        .maybeSingle();
      if (!clanRow) return json({ ok: false, error: 'clan_not_found' }, 404, origin);

      const myRole = getMemberRoleFromClan(String(clanRow.founder_user_id || ''), clanRow.member_roles, String(userId));
      if (myRole !== 'leader' && myRole !== 'deputy') {
        return json({ ok: false, error: 'forbidden' }, 403, origin);
      }

      const updates: Record<string, unknown> = {};
      if (typeof body.motto === 'string') {
        updates.motto = body.motto
          .replace(/[\u0000-\u001F\u007F]/g, ' ')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 120);
      }
      if (typeof body.icon === 'string' && myRole === 'leader') {
        const cleanIcon = body.icon.trim().slice(0, 8);
        if (cleanIcon) updates.icon = cleanIcon;
      }
      const nextLabels = sanitizeRoleLabels(clanRow.role_labels);
      if (typeof body.announcement === 'string') {
        const cleanAnn = body.announcement
          .replace(/[\u0000-\u001F\u007F]/g, ' ')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 180);
        if (cleanAnn) {
          nextLabels.__announcement = cleanAnn;
          nextLabels.__announcementBy = me?.display_name || 'Leader';
          nextLabels.__announcementAt = new Date().toISOString();
        } else {
          delete nextLabels.__announcement;
          delete nextLabels.__announcementBy;
          delete nextLabels.__announcementAt;
        }
        updates.role_labels = nextLabels;
      }
      if (Object.keys(updates).length === 0) {
        return json({ ok: false, error: 'nothing_to_update' }, 400, origin);
      }

      const { error: updErr } = await db.from('clans').update(updates).eq('tag', clanTag);
      if (updErr) throw updErr;

      return json(
        {
          ok: true,
          motto: typeof updates.motto === 'string' ? updates.motto : clanRow.motto,
          icon: typeof updates.icon === 'string' ? updates.icon : clanRow.icon,
          roleLabels: nextLabels,
        },
        200,
        origin
      );
    }

    if (action === 'clans/kick' && request.method === 'POST') {
      const body = await readBody(request, 1_024);
      const targetUserId = Number(body?.targetUserId || 0);
      if (!Number.isSafeInteger(targetUserId) || targetUserId <= 0 || targetUserId === userId) {
        return json({ ok: false, error: 'invalid_target' }, 400, origin);
      }

      const { data: me } = await db
        .from('players')
        .select('syndicate_tag, is_banned')
        .eq('user_id', userId)
        .maybeSingle();
      if (me?.is_banned) return json({ ok: false, error: 'account_banned' }, 403, origin);
      const clanTag = typeof me?.syndicate_tag === 'string' ? me.syndicate_tag.trim().toUpperCase().slice(0, 4) : '';
      if (!clanTag) return json({ ok: false, error: 'not_in_clan' }, 403, origin);

      const { data: clanRow } = await db
        .from('clans')
        .select('tag, founder_user_id, member_roles')
        .eq('tag', clanTag)
        .maybeSingle();
      if (!clanRow) return json({ ok: false, error: 'clan_not_found' }, 404, origin);

      const founderId = String(clanRow.founder_user_id || '');
      if (String(targetUserId) === founderId) {
        return json({ ok: false, error: 'cannot_kick_leader' }, 403, origin);
      }

      const callerRole = getMemberRoleFromClan(founderId, clanRow.member_roles, String(userId));
      const targetRole = getMemberRoleFromClan(founderId, clanRow.member_roles, String(targetUserId));
      if (
        (callerRole !== 'leader' && callerRole !== 'deputy') ||
        CLAN_ROLE_RANK[callerRole] <= CLAN_ROLE_RANK[targetRole]
      ) {
        return json({ ok: false, error: 'forbidden' }, 403, origin);
      }

      const { data: targetRow } = await db
        .from('players')
        .select('syndicate_tag')
        .eq('user_id', targetUserId)
        .maybeSingle();
      const targetTag =
        typeof targetRow?.syndicate_tag === 'string' ? targetRow.syndicate_tag.trim().toUpperCase().slice(0, 4) : '';
      if (targetTag !== clanTag) {
        return json({ ok: false, error: 'not_in_same_clan' }, 404, origin);
      }

      const nextRoles =
        clanRow.member_roles && typeof clanRow.member_roles === 'object' && !Array.isArray(clanRow.member_roles)
          ? { ...(clanRow.member_roles as Record<string, unknown>) }
          : {};
      delete nextRoles[String(targetUserId)];
      await db.from('clans').update({ member_roles: nextRoles }).eq('tag', clanTag);
      const { error: kickClrErr } = await db
        .from('players')
        .update({ syndicate_tag: null, clan_joined_at: null })
        .eq('user_id', targetUserId);
      if (kickClrErr) {
        await db.from('players').update({ syndicate_tag: null }).eq('user_id', targetUserId);
      }

      // Clear clan fields from target's cloud snapshot so they cleanly sync out
      const { data: targetSave } = await db
        .from('saves')
        .select('state, coins')
        .eq('user_id', targetUserId)
        .maybeSingle();
      if (targetSave?.state && typeof targetSave.state === 'object' && !Array.isArray(targetSave.state)) {
        const st = targetSave.state as Record<string, unknown>;
        const nextState = {
          ...st,
          syndicateId: '',
          customSyndicate: null,
          clanXp: 0,
          clanTreasury: 0,
          clanContribTotal: 0,
          clanUpgrades: {},
          clanChatMessages: [],
          unreadClanChat: false,
          adminRevision: Math.max(0, Math.floor(Number(st.adminRevision) || 0)) + 1,
          saveSeq: Math.max(0, Math.floor(Number(st.saveSeq) || 0)) + 1,
        };
        await db
          .from('saves')
          .update({ state: nextState, updated_at: new Date().toISOString() })
          .eq('user_id', targetUserId);
      }

      return json({ ok: true }, 200, origin);
    }

    if (action === 'clans/role' && request.method === 'POST') {
      const body = await readBody(request, 1_024);
      const targetUserId = Number(body?.targetUserId || 0);
      const nextRoleRaw = String(body?.role || '').trim() as ClanRoleId;
      if (
        !Number.isSafeInteger(targetUserId) ||
        targetUserId <= 0 ||
        targetUserId === userId ||
        !VALID_ASSIGNABLE_ROLES.has(nextRoleRaw)
      ) {
        return json({ ok: false, error: 'invalid_role_payload' }, 400, origin);
      }

      const { data: me } = await db
        .from('players')
        .select('syndicate_tag, is_banned')
        .eq('user_id', userId)
        .maybeSingle();
      if (me?.is_banned) return json({ ok: false, error: 'account_banned' }, 403, origin);
      const clanTag = typeof me?.syndicate_tag === 'string' ? me.syndicate_tag.trim().toUpperCase().slice(0, 4) : '';
      if (!clanTag) return json({ ok: false, error: 'not_in_clan' }, 403, origin);

      const { data: clanRow } = await db
        .from('clans')
        .select('tag, founder_user_id, member_roles')
        .eq('tag', clanTag)
        .maybeSingle();
      if (!clanRow) return json({ ok: false, error: 'clan_not_found' }, 404, origin);

      const founderId = String(clanRow.founder_user_id || '');
      if (String(targetUserId) === founderId) {
        return json({ ok: false, error: 'cannot_change_leader' }, 403, origin);
      }

      const callerRole = getMemberRoleFromClan(founderId, clanRow.member_roles, String(userId));
      const targetRole = getMemberRoleFromClan(founderId, clanRow.member_roles, String(targetUserId));
      if (
        (callerRole !== 'leader' && callerRole !== 'deputy') ||
        CLAN_ROLE_RANK[callerRole] <= CLAN_ROLE_RANK[targetRole] ||
        CLAN_ROLE_RANK[callerRole] <= CLAN_ROLE_RANK[nextRoleRaw]
      ) {
        return json({ ok: false, error: 'forbidden' }, 403, origin);
      }

      const { data: targetRow } = await db
        .from('players')
        .select('syndicate_tag')
        .eq('user_id', targetUserId)
        .maybeSingle();
      const targetTag =
        typeof targetRow?.syndicate_tag === 'string' ? targetRow.syndicate_tag.trim().toUpperCase().slice(0, 4) : '';
      if (targetTag !== clanTag) {
        return json({ ok: false, error: 'not_in_same_clan' }, 404, origin);
      }

      const nextRoles =
        clanRow.member_roles && typeof clanRow.member_roles === 'object' && !Array.isArray(clanRow.member_roles)
          ? { ...(clanRow.member_roles as Record<string, unknown>) }
          : {};

      if (nextRoleRaw === 'deputy') {
        let deputyCount = 0;
        for (const [mId, r] of Object.entries(nextRoles)) {
          if (String(mId) !== String(targetUserId) && r === 'deputy') {
            deputyCount++;
          }
        }
        if (deputyCount >= CLAN_ROLE_LIMITS.deputy) {
          return json({ ok: false, error: 'deputy_limit_reached', max: CLAN_ROLE_LIMITS.deputy }, 409, origin);
        }
      } else if (nextRoleRaw === 'officer') {
        let officerCount = 0;
        for (const [mId, r] of Object.entries(nextRoles)) {
          if (String(mId) !== String(targetUserId) && r === 'officer') {
            officerCount++;
          }
        }
        if (officerCount >= CLAN_ROLE_LIMITS.officer) {
          return json({ ok: false, error: 'officer_limit_reached', max: CLAN_ROLE_LIMITS.officer }, 409, origin);
        }
      }

      if (nextRoleRaw === 'member') {
        delete nextRoles[String(targetUserId)];
      } else {
        nextRoles[String(targetUserId)] = nextRoleRaw;
      }

      const { error: updErr } = await db.from('clans').update({ member_roles: nextRoles }).eq('tag', clanTag);
      if (updErr) throw updErr;

      return json({ ok: true, role: nextRoleRaw }, 200, origin);
    }

    if (action === 'clans/transfer-leader' && request.method === 'POST') {
      const body = await readBody(request, 1_024);
      const targetUserId = Number(body?.targetUserId || 0);
      if (!Number.isSafeInteger(targetUserId) || targetUserId <= 0 || targetUserId === userId) {
        return json({ ok: false, error: 'invalid_target' }, 400, origin);
      }

      const { data: me } = await db
        .from('players')
        .select('syndicate_tag, is_banned, display_name')
        .eq('user_id', userId)
        .maybeSingle();
      if (me?.is_banned) return json({ ok: false, error: 'account_banned' }, 403, origin);
      const clanTag = typeof me?.syndicate_tag === 'string' ? me.syndicate_tag.trim().toUpperCase().slice(0, 4) : '';
      if (!clanTag) return json({ ok: false, error: 'not_in_clan' }, 403, origin);

      const { data: clanRow } = await db
        .from('clans')
        .select('founder_user_id, member_roles')
        .eq('tag', clanTag)
        .maybeSingle();
      if (!clanRow) return json({ ok: false, error: 'clan_not_found' }, 404, origin);
      if (String(clanRow.founder_user_id || '') !== String(userId)) {
        return json({ ok: false, error: 'leader_only' }, 403, origin);
      }

      const { data: targetRow } = await db
        .from('players')
        .select('user_id, syndicate_tag, is_banned, display_name')
        .eq('user_id', targetUserId)
        .maybeSingle();
      if (!targetRow || (targetRow.syndicate_tag || '').trim().toUpperCase() !== clanTag) {
        return json({ ok: false, error: 'not_in_same_clan' }, 404, origin);
      }
      if (targetRow.is_banned) return json({ ok: false, error: 'target_banned' }, 403, origin);

      const nextRoles =
        clanRow.member_roles && typeof clanRow.member_roles === 'object' && !Array.isArray(clanRow.member_roles)
          ? { ...(clanRow.member_roles as Record<string, unknown>) }
          : {};
      delete nextRoles[String(targetUserId)];

      let deputyKeys = Object.entries(nextRoles)
        .filter(([mId, r]) => String(mId) !== String(userId) && r === 'deputy')
        .map(([mId]) => mId);
      if (deputyKeys.length >= CLAN_ROLE_LIMITS.deputy) {
        const demoteKey = deputyKeys[deputyKeys.length - 1];
        nextRoles[demoteKey] = 'officer';
      }
      nextRoles[String(userId)] = 'deputy';

      const { error: updErr } = await db
        .from('clans')
        .update({
          founder_user_id: targetUserId,
          founder_name: targetRow.display_name || 'CryptoBum',
          member_roles: nextRoles,
        })
        .eq('tag', clanTag);
      if (updErr) throw updErr;

      return json({
        ok: true,
        newLeaderId: String(targetUserId),
        newLeaderName: targetRow.display_name,
      }, 200, origin);
    }

    if (action === 'clans/role-names' && request.method === 'POST') {
      const body = await readBody(request, 2_048);
      if (!body || typeof body.roleLabels !== 'object' || Array.isArray(body.roleLabels)) {
        return json({ ok: false, error: 'invalid_request' }, 400, origin);
      }

      const { data: me } = await db
        .from('players')
        .select('syndicate_tag, is_banned')
        .eq('user_id', userId)
        .maybeSingle();
      if (me?.is_banned) return json({ ok: false, error: 'account_banned' }, 403, origin);
      const clanTag = typeof me?.syndicate_tag === 'string' ? me.syndicate_tag.trim().toUpperCase().slice(0, 4) : '';
      if (!clanTag) return json({ ok: false, error: 'not_in_clan' }, 403, origin);

      const { data: clanRow } = await db
        .from('clans')
        .select('tag, founder_user_id, role_labels')
        .eq('tag', clanTag)
        .maybeSingle();
      if (!clanRow) return json({ ok: false, error: 'clan_not_found' }, 404, origin);

      // STRICT: Only the clan leader (founder) may rename role titles or icons
      if (String(clanRow.founder_user_id || '') !== String(userId)) {
        return json({ ok: false, error: 'leader_only' }, 403, origin);
      }

      const existingLabels = sanitizeRoleLabels(clanRow.role_labels);
      const cleanLabels = sanitizeRoleLabels(body.roleLabels);
      if (existingLabels.__announcement && cleanLabels.__announcement === undefined) {
        cleanLabels.__announcement = existingLabels.__announcement;
        cleanLabels.__announcementBy = existingLabels.__announcementBy;
        cleanLabels.__announcementAt = existingLabels.__announcementAt;
      }
      if (existingLabels.__research && cleanLabels.__research === undefined) {
        cleanLabels.__research = existingLabels.__research;
      }
      const { error: updErr } = await db.from('clans').update({ role_labels: cleanLabels }).eq('tag', clanTag);
      if (updErr) throw updErr;

      return json({ ok: true, roleLabels: cleanLabels }, 200, origin);
    }

    if (action === 'clans/invite' && request.method === 'POST') {
      const body = await readBody(request, 1_024);
      const targetUserId = Number(body?.targetUserId || 0);
      if (!Number.isSafeInteger(targetUserId) || targetUserId <= 0 || targetUserId === userId) {
        return json({ ok: false, error: 'invalid_target' }, 400, origin);
      }

      const { data: me } = await db
        .from('players')
        .select('syndicate_tag, is_banned')
        .eq('user_id', userId)
        .maybeSingle();
      if (me?.is_banned) return json({ ok: false, error: 'account_banned' }, 403, origin);
      const clanTag = typeof me?.syndicate_tag === 'string' ? me.syndicate_tag.trim().toUpperCase().slice(0, 4) : '';
      if (!clanTag) return json({ ok: false, error: 'not_in_clan' }, 403, origin);

      let { data: clanRow, error: invClanErr } = await db
        .from('clans')
        .select('tag, founder_user_id, member_roles, clan_xp')
        .eq('tag', clanTag)
        .maybeSingle();
      if (invClanErr) {
        const legacyInvClan = await db
          .from('clans')
          .select('tag, founder_user_id, member_roles')
          .eq('tag', clanTag)
          .maybeSingle();
        clanRow = legacyInvClan.data as typeof clanRow;
      }
      if (!clanRow) return json({ ok: false, error: 'clan_not_found' }, 404, origin);

      const callerRole = getMemberRoleFromClan(String(clanRow.founder_user_id || ''), clanRow.member_roles, String(userId));
      if (CLAN_ROLE_RANK[callerRole] < CLAN_ROLE_RANK.officer) {
        return json({ ok: false, error: 'forbidden' }, 403, origin);
      }

      const { data: memberRows } = await db
        .from('players')
        .select('user_id')
        .eq('syndicate_tag', clanTag)
        .eq('is_banned', false);
      const currentMembers = memberRows?.length || 0;
      const clanXp = Math.max(0, Math.round(Number(clanRow.clan_xp ?? 100)));
      const clanLevel = getClanLevelFromXp(clanXp);
      const maxMembers = getClanMaxMembers(clanLevel);
      if (currentMembers >= maxMembers) {
        return json({ ok: false, error: 'clan_full', maxMembers, currentMembers }, 409, origin);
      }

      const { data: targetRow } = await db
        .from('players')
        .select('user_id, syndicate_tag')
        .eq('user_id', targetUserId)
        .maybeSingle();
      if (!targetRow) return json({ ok: false, error: 'player_not_found' }, 404, origin);
      if (typeof targetRow.syndicate_tag === 'string' && targetRow.syndicate_tag.trim().length > 0) {
        return json({ ok: false, error: 'already_in_clan' }, 409, origin);
      }

      const { data: existingInvite } = await db
        .from('clan_invites')
        .select('id')
        .eq('clan_tag', clanTag)
        .eq('invitee_user_id', targetUserId)
        .eq('status', 'pending')
        .maybeSingle();
      if (existingInvite) {
        return json({ ok: true, alreadyInvited: true }, 200, origin);
      }

      const { error: insErr } = await db.from('clan_invites').insert({
        clan_tag: clanTag,
        inviter_user_id: userId,
        invitee_user_id: targetUserId,
        status: 'pending',
      });
      if (insErr && (insErr as { code?: string }).code !== '23505') {
        throw insErr;
      }

      void notifyPlayerViaTelegramBot(
        targetUserId,
        `🛡️ Вас пригласили в клан [${clanTag}]! Зайдите в раздел «Клан», чтобы принять приглашение.`,
        '🛡️ Открыть клан',
        { category: 'clan', title: `Приглашение в клан [${clanTag}]` }
      );

      return json({ ok: true }, 200, origin);
    }

    if (action === 'clans/invites' && request.method === 'GET') {
      const { data: invRows, error: invErr } = await db
        .from('clan_invites')
        .select('id, clan_tag, inviter_user_id, created_at')
        .eq('invitee_user_id', userId)
        .eq('status', 'pending')
        .order('id', { ascending: false })
        .limit(20);

      if (invErr || !Array.isArray(invRows) || invRows.length === 0) {
        return json({ invites: [] }, 200, origin);
      }

      const tags = Array.from(new Set(invRows.map((r) => String(r.clan_tag || '').toUpperCase()).filter(Boolean)));
      const inviterIds = Array.from(new Set(invRows.map((r) => Number(r.inviter_user_id)).filter((n) => n > 0)));

      const [{ data: clanRows }, { data: inviterRows }, { data: memberRows }] = await Promise.all([
        db.from('clans').select('tag, name, icon, motto').in('tag', tags),
        db.from('players').select('user_id, display_name').in('user_id', inviterIds),
        db.from('players').select('syndicate_tag').in('syndicate_tag', tags),
      ]);

      const clanMap = new Map<string, { name: string; icon: string; motto: string }>();
      for (const c of clanRows || []) {
        clanMap.set(String(c.tag).toUpperCase(), {
          name: String(c.name || c.tag).slice(0, 20),
          icon: String(c.icon || '⚔️').slice(0, 8),
          motto: String(c.motto || '').slice(0, 120),
        });
      }
      const inviterMap = new Map<string, string>();
      for (const p of inviterRows || []) {
        inviterMap.set(String(p.user_id), String(p.display_name || 'CryptoBum').slice(0, 48));
      }
      const countMap = new Map<string, number>();
      for (const m of memberRows || []) {
        const t = String(m.syndicate_tag || '').toUpperCase();
        if (t) countMap.set(t, (countMap.get(t) || 0) + 1);
      }

      const invites = invRows
        .map((r) => {
          const tag = String(r.clan_tag || '').toUpperCase();
          const c = clanMap.get(tag);
          if (!c) return null;
          return {
            id: String(r.id),
            clanTag: tag,
            clanName: c.name,
            clanIcon: c.icon,
            clanMotto: c.motto,
            members: countMap.get(tag) || 1,
            inviterId: String(r.inviter_user_id),
            inviterNick: inviterMap.get(String(r.inviter_user_id)) || 'CryptoBum',
            createdAt: r.created_at,
          };
        })
        .filter(Boolean);

      return json({ invites }, 200, origin);
    }

    if (action === 'clans/invite/respond' && request.method === 'POST') {
      const body = await readBody(request, 1_024);
      const inviteId = Number(body?.inviteId || 0);
      const accept = Boolean(body?.accept);
      if (!Number.isSafeInteger(inviteId) || inviteId <= 0) {
        return json({ ok: false, error: 'invalid_invite_id' }, 400, origin);
      }

      const { data: invRow } = await db
        .from('clan_invites')
        .select('id, clan_tag, invitee_user_id, status')
        .eq('id', inviteId)
        .eq('invitee_user_id', userId)
        .maybeSingle();
      if (!invRow || invRow.status !== 'pending') {
        return json({ ok: false, error: 'invite_not_found' }, 404, origin);
      }

      if (!accept) {
        await db.from('clan_invites').update({ status: 'declined' }).eq('id', inviteId);
        return json({ ok: true }, 200, origin);
      }

      const { data: me } = await db
        .from('players')
        .select('syndicate_tag, is_banned')
        .eq('user_id', userId)
        .maybeSingle();
      if (me?.is_banned) return json({ ok: false, error: 'account_banned' }, 403, origin);
      if (typeof me?.syndicate_tag === 'string' && me.syndicate_tag.trim().length > 0) {
        return json({ ok: false, error: 'already_in_clan' }, 409, origin);
      }

      let { data: clanRow, error: accClanErr } = await db
        .from('clans')
        .select('tag, name, icon, motto, founder_user_id, founder_name, role_labels, clan_xp, treasury_usd, created_at')
        .eq('tag', invRow.clan_tag)
        .maybeSingle();
      if (accClanErr) {
        const legacyAccClan = await db
          .from('clans')
          .select('tag, name, icon, motto, founder_user_id, founder_name, role_labels, created_at')
          .eq('tag', invRow.clan_tag)
          .maybeSingle();
        clanRow = legacyAccClan.data as typeof clanRow;
      }
      if (!clanRow) {
        await db.from('clan_invites').update({ status: 'declined' }).eq('id', inviteId);
        return json({ ok: false, error: 'clan_not_found' }, 404, origin);
      }

      const { data: memberRows } = await db
        .from('players')
        .select('user_id')
        .eq('syndicate_tag', clanRow.tag)
        .eq('is_banned', false);
      const currentMembers = memberRows?.length || 0;
      const clanXp = Math.max(0, Math.round(Number(clanRow.clan_xp ?? 100)));
      const clanTreasury = Math.max(0, Math.round(Number(clanRow.treasury_usd ?? 50) * 100) / 100);
      const clanLevel = getClanLevelFromXp(clanXp);
      const maxMembers = getClanMaxMembers(clanLevel);
      if (currentMembers >= maxMembers) {
        return json({ ok: false, error: 'clan_full', maxMembers, currentMembers }, 409, origin);
      }

      const { error: accJoinErr } = await db
        .from('players')
        .update({ syndicate_tag: clanRow.tag, clan_joined_at: new Date().toISOString() })
        .eq('user_id', userId);
      if (accJoinErr) {
        await db.from('players').update({ syndicate_tag: clanRow.tag }).eq('user_id', userId);
      }
      await db.from('clan_invites').update({ status: 'accepted' }).eq('id', inviteId);
      await db
        .from('clan_invites')
        .update({ status: 'declined' })
        .eq('invitee_user_id', userId)
        .eq('status', 'pending');

      return json(
        {
          ok: true,
          clan: {
            tag: clanRow.tag,
            name: clanRow.name,
            icon: clanRow.icon,
            motto: clanRow.motto,
            founderUserId: String(clanRow.founder_user_id),
            founderName: clanRow.founder_name,
            roleLabels: sanitizeRoleLabels(clanRow.role_labels),
            clanXp,
            clanTreasury,
            level: clanLevel,
            maxMembers,
            members: currentMembers + 1,
            onlineCount: 1,
            teamPnl: 0,
            totalPoints: 0,
            createdAt: clanRow.created_at,
          },
        },
        200,
        origin
      );
    }

    // --- Private Direct Messages (1-to-1) -----------------------------------
    if (action === 'dm/threads' && request.method === 'GET') {
      const { data: rows, error: dmErr } = await db
        .from('direct_messages')
        .select('id, sender_user_id, recipient_user_id, text, read_at, created_at')
        .or(`sender_user_id.eq.${userId},recipient_user_id.eq.${userId}`)
        .order('id', { ascending: false })
        .limit(300);

      if (dmErr) {
        // Graceful fallback if table hasn't been migrated yet
        return json({ threads: [], totalUnread: 0 }, 200, origin);
      }

      const threadMap = new Map<
        string,
        { peerId: string; lastText: string; lastAt: string; lastFromSelf: boolean; unreadCount: number }
      >();
      for (const row of rows || []) {
        const isSelf = String(row.sender_user_id) === String(userId);
        const peerId = isSelf ? String(row.recipient_user_id) : String(row.sender_user_id);
        const existing = threadMap.get(peerId);
        if (!existing) {
          threadMap.set(peerId, {
            peerId,
            lastText: String(row.text || ''),
            lastAt: String(row.created_at || ''),
            lastFromSelf: isSelf,
            unreadCount: !isSelf && !row.read_at ? 1 : 0,
          });
        } else if (!isSelf && !row.read_at) {
          existing.unreadCount += 1;
        }
      }

      const peerIds = Array.from(threadMap.keys())
        .map((id) => Number(id))
        .filter((n) => Number.isSafeInteger(n) && n > 0);
      const peerMap = new Map<string, { nick: string; avatar: string; tag: string; isOnline: boolean }>();
      if (peerIds.length > 0) {
        const { data: pRows } = await db
          .from('players')
          .select('user_id, display_name, avatar, syndicate_tag, updated_at')
          .in('user_id', peerIds);
        const nowMs = Date.now();
        for (const p of pRows || []) {
          peerMap.set(String(p.user_id), {
            nick: p.display_name || 'CryptoBum',
            avatar: p.avatar || '👤',
            tag: p.syndicate_tag || '',
            isOnline: isWithinOnlineWindow(p.updated_at, nowMs),
          });
        }
      }

      const threads = Array.from(threadMap.values()).map((t) => {
        const info = peerMap.get(t.peerId);
        return {
          peerId: t.peerId,
          nick: info?.nick || 'CryptoBum',
          avatar: info?.avatar || '👤',
          tag: info?.tag || '',
          isOnline: Boolean(info?.isOnline),
          lastText: t.lastText,
          lastAt: t.lastAt,
          lastFromSelf: t.lastFromSelf,
          unreadCount: t.unreadCount,
        };
      });
      const totalUnread = threads.reduce((sum, t) => sum + t.unreadCount, 0);
      return json({ threads, totalUnread }, 200, origin);
    }

    if (action === 'dm' && request.method === 'GET') {
      const peerId = Number(url.searchParams.get('peerId') || 0);
      if (!Number.isSafeInteger(peerId) || peerId <= 0 || peerId === userId) {
        return json({ error: 'invalid_peer_id' }, 400, origin);
      }
      const rawLimit = Number(url.searchParams.get('limit') || 60);
      const limit = Math.max(1, Math.min(80, Number.isFinite(rawLimit) ? Math.trunc(rawLimit) : 60));

      const { data: peerRow, error: pErr } = await db
        .from('players')
        .select('user_id, display_name, avatar, syndicate_tag, updated_at')
        .eq('user_id', peerId)
        .maybeSingle();
      if (pErr) throw pErr;
      if (!peerRow) return json({ error: 'player_not_found' }, 404, origin);

      const nowIso = new Date().toISOString();
      await touchPlayerPresence(userId);
      await db
        .from('direct_messages')
        .update({ read_at: nowIso })
        .eq('sender_user_id', peerId)
        .eq('recipient_user_id', userId)
        .is('read_at', null);

      const { data: rows, error: dmErr } = await db
        .from('direct_messages')
        .select('id, sender_user_id, recipient_user_id, text, message_frame_id, read_at, created_at')
        .or(
          `and(sender_user_id.eq.${userId},recipient_user_id.eq.${peerId}),and(sender_user_id.eq.${peerId},recipient_user_id.eq.${userId})`
        )
        .order('id', { ascending: false })
        .limit(limit);
      if (dmErr) throw dmErr;

      return json(
        {
          peer: {
            id: String(peerRow.user_id),
            nick: peerRow.display_name || 'CryptoBum',
            avatar: peerRow.avatar || '👤',
            tag: peerRow.syndicate_tag || '',
            isOnline: isWithinOnlineWindow(peerRow.updated_at),
          },
          messages: (rows || []).reverse().map((row) => ({
            id: `dm_${row.id}`,
            senderId: String(row.sender_user_id),
            recipientId: String(row.recipient_user_id),
            text: row.text,
            messageFrameId:
              typeof row.message_frame_id === 'string' && ALLOWED_MESSAGE_FRAME_SET.has(row.message_frame_id)
                ? row.message_frame_id
                : 'msg_default',
            createdAt: row.created_at,
            readAt: row.read_at,
            isSelf: String(row.sender_user_id) === String(userId),
          })),
        },
        200,
        origin
      );
    }

    if (action === 'dm' && request.method === 'POST') {
      const body = await readBody(request, 2_048);
      if (!body) return json({ ok: false, error: 'invalid_request' }, 400, origin);

      const peerId = Number(body.peerId || 0);
      if (!Number.isSafeInteger(peerId) || peerId <= 0 || peerId === userId) {
        return json({ ok: false, error: 'invalid_peer_id' }, 400, origin);
      }

      const rawText = typeof body.text === 'string' ? body.text : '';
      const cleanText = rawText
        .replace(/[\u0000-\u001F\u007F]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 280);
      if (!cleanText) {
        return json({ ok: false, error: 'empty_message' }, 400, origin);
      }

      const [{ data: senderRow }, { data: peerRow }] = await Promise.all([
        db.from('players').select('is_banned, display_name').eq('user_id', userId).maybeSingle(),
        db.from('players').select('user_id').eq('user_id', peerId).maybeSingle(),
      ]);
      if (senderRow?.is_banned) {
        return json({ ok: false, error: 'account_banned' }, 403, origin);
      }
      if (!peerRow) {
        return json({ ok: false, error: 'player_not_found' }, 404, origin);
      }

      const { data: saveRow } = await db
        .from('saves')
        .select('state')
        .eq('user_id', userId)
        .maybeSingle();
      const messageFrameId = resolveVerifiedMessageFrameId(
        saveRow?.state && typeof saveRow.state === 'object' ? (saveRow.state as Record<string, unknown>) : null
      );

      const { data: latestDm } = await db
        .from('direct_messages')
        .select('created_at')
        .eq('sender_user_id', userId)
        .order('id', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (latestDm?.created_at && Date.now() - Date.parse(latestDm.created_at) < 2000) {
        return json({ ok: false, error: 'rate_limited' }, 429, origin);
      }

      const { data: inserted, error: insErr } = await db
        .from('direct_messages')
        .insert({
          sender_user_id: userId,
          recipient_user_id: peerId,
          text: cleanText,
          message_frame_id: messageFrameId,
        })
        .select('id, sender_user_id, recipient_user_id, text, message_frame_id, read_at, created_at')
        .single();
      if (insErr) throw insErr;

      await touchPlayerPresence(userId);

      return json(
        {
          ok: true,
          message: {
            id: `dm_${inserted.id}`,
            senderId: String(inserted.sender_user_id),
            recipientId: String(inserted.recipient_user_id),
            text: inserted.text,
            messageFrameId: inserted.message_frame_id || 'msg_default',
            createdAt: inserted.created_at,
            readAt: inserted.read_at,
            isSelf: true,
          },
        },
        200,
        origin
      );
    }

    // --- Friends System & Batch DM Room Invites ---------------------------
    if (action === 'friends' && request.method === 'GET') {
      const { data: frRows, error: frErr } = await db
        .from('friendships')
        .select('id, requester_user_id, addressee_user_id, status, created_at, updated_at')
        .or(`requester_user_id.eq.${userId},addressee_user_id.eq.${userId}`)
        .order('updated_at', { ascending: false })
        .limit(200);
      if (frErr) {
        return json({ friends: [], incoming: [], outgoing: [] }, 200, origin);
      }

      const otherIds = Array.from(
        new Set(
          (frRows || [])
            .map((r) =>
              Number(String(r.requester_user_id) === String(userId) ? r.addressee_user_id : r.requester_user_id)
            )
            .filter((n) => Number.isSafeInteger(n) && n > 0)
        )
      );
      const peerMap = new Map<
        string,
        { nick: string; avatar: string; tag: string; netWorth: number; seasonPoints: number; isOnline: boolean }
      >();
      if (otherIds.length > 0) {
        const { data: pRows } = await db
          .from('players')
          .select('user_id, display_name, avatar, syndicate_tag, net_worth, season_points, updated_at')
          .in('user_id', otherIds)
          .eq('is_banned', false);
        const nowMs = Date.now();
        for (const p of pRows || []) {
          peerMap.set(String(p.user_id), {
            nick: p.display_name || 'CryptoBum',
            avatar: p.avatar || '👤',
            tag: p.syndicate_tag || '',
            netWorth: Math.max(0, Number(p.net_worth) || 0),
            seasonPoints: Math.max(0, Math.trunc(Number(p.season_points) || 0)),
            isOnline: isWithinOnlineWindow(p.updated_at, nowMs),
          });
        }
      }

      const friends: Array<{
        friendshipId: string;
        id: string;
        nick: string;
        avatar: string;
        tag: string;
        netWorth: number;
        seasonPoints: number;
        isOnline: boolean;
        sinceAt: string;
      }> = [];
      const incoming: Array<{
        friendshipId: string;
        id: string;
        nick: string;
        avatar: string;
        tag: string;
        seasonPoints: number;
        isOnline: boolean;
        createdAt: string;
      }> = [];
      const outgoing: Array<{
        friendshipId: string;
        id: string;
        nick: string;
        avatar: string;
        tag: string;
        seasonPoints: number;
        isOnline: boolean;
        createdAt: string;
      }> = [];

      for (const r of frRows || []) {
        const isReq = String(r.requester_user_id) === String(userId);
        const otherId = isReq ? String(r.addressee_user_id) : String(r.requester_user_id);
        const info = peerMap.get(otherId);
        if (!info) continue;
        if (r.status === 'accepted') {
          friends.push({
            friendshipId: String(r.id),
            id: otherId,
            nick: info.nick,
            avatar: info.avatar,
            tag: info.tag,
            netWorth: info.netWorth,
            seasonPoints: info.seasonPoints,
            isOnline: info.isOnline,
            sinceAt: String(r.updated_at || r.created_at || ''),
          });
        } else if (isReq) {
          outgoing.push({
            friendshipId: String(r.id),
            id: otherId,
            nick: info.nick,
            avatar: info.avatar,
            tag: info.tag,
            seasonPoints: info.seasonPoints,
            isOnline: info.isOnline,
            createdAt: String(r.created_at || ''),
          });
        } else {
          incoming.push({
            friendshipId: String(r.id),
            id: otherId,
            nick: info.nick,
            avatar: info.avatar,
            tag: info.tag,
            seasonPoints: info.seasonPoints,
            isOnline: info.isOnline,
            createdAt: String(r.created_at || ''),
          });
        }
      }

      friends.sort((a, b) => Number(b.isOnline) - Number(a.isOnline) || b.seasonPoints - a.seasonPoints);
      return json({ friends, incoming, outgoing }, 200, origin);
    }

    if (action === 'friends/search' && request.method === 'GET') {
      const rawQ = (url.searchParams.get('q') || '').trim().slice(0, 32);
      const numericId = /^\d{1,19}$/.test(rawQ) ? Number(rawQ) : 0;
      if (!numericId && rawQ.length < 2) {
        return json({ players: [] }, 200, origin);
      }

      const escaped = rawQ.replace(/[\\%_,()]/g, '');
      let pQuery = db
        .from('players')
        .select('user_id, display_name, avatar, syndicate_tag, season_points, updated_at')
        .eq('is_banned', false)
        .neq('user_id', userId)
        .order('updated_at', { ascending: false })
        .limit(20);
      if (Number.isSafeInteger(numericId) && numericId > 0) {
        pQuery = pQuery.eq('user_id', numericId);
      } else {
        if (escaped.length < 2) return json({ players: [] }, 200, origin);
        pQuery = pQuery.ilike('display_name', `%${escaped}%`);
      }

      const { data: pRows, error: pErr } = await pQuery;
      if (pErr) throw pErr;

      const foundIds = (pRows || [])
        .map((p) => Number(p.user_id))
        .filter((n) => Number.isSafeInteger(n) && n > 0);
      const relMap = new Map<string, { relation: 'friend' | 'incoming' | 'outgoing'; friendshipId: string }>();
      if (foundIds.length > 0) {
        const listCsv = foundIds.join(',');
        const { data: frRows } = await db
          .from('friendships')
          .select('id, requester_user_id, addressee_user_id, status')
          .or(
            `and(requester_user_id.eq.${userId},addressee_user_id.in.(${listCsv})),and(addressee_user_id.eq.${userId},requester_user_id.in.(${listCsv}))`
          );
        for (const fr of frRows || []) {
          const isReq = String(fr.requester_user_id) === String(userId);
          const otherId = isReq ? String(fr.addressee_user_id) : String(fr.requester_user_id);
          relMap.set(otherId, {
            relation: fr.status === 'accepted' ? 'friend' : isReq ? 'outgoing' : 'incoming',
            friendshipId: String(fr.id),
          });
        }
      }

      const nowMs = Date.now();
      return json(
        {
          players: (pRows || []).map((p) => {
            const rel = relMap.get(String(p.user_id));
            return {
              id: String(p.user_id),
              nick: p.display_name || 'CryptoBum',
              avatar: p.avatar || '👤',
              tag: p.syndicate_tag || '',
              seasonPoints: Math.max(0, Math.trunc(Number(p.season_points) || 0)),
              isOnline: isWithinOnlineWindow(p.updated_at, nowMs),
              relation: rel?.relation || 'none',
              friendshipId: rel?.friendshipId || null,
            };
          }),
        },
        200,
        origin
      );
    }

    if (action === 'friends/request' && request.method === 'POST') {
      const body = await readBody(request, 1_024);
      const targetId = Number(body?.targetUserId || 0);
      if (!Number.isSafeInteger(targetId) || targetId <= 0 || targetId === userId) {
        return json({ ok: false, error: 'invalid_player_id' }, 400, origin);
      }

      const [{ data: senderRow }, { data: targetRow }] = await Promise.all([
        db.from('players').select('is_banned').eq('user_id', userId).maybeSingle(),
        db.from('players').select('user_id, is_banned').eq('user_id', targetId).maybeSingle(),
      ]);
      if (senderRow?.is_banned) return json({ ok: false, error: 'account_banned' }, 403, origin);
      if (!targetRow || targetRow.is_banned) return json({ ok: false, error: 'player_not_found' }, 404, origin);

      const { data: existing } = await db
        .from('friendships')
        .select('id, requester_user_id, status')
        .or(
          `and(requester_user_id.eq.${userId},addressee_user_id.eq.${targetId}),and(requester_user_id.eq.${targetId},addressee_user_id.eq.${userId})`
        )
        .limit(1)
        .maybeSingle();

      if (existing) {
        if (existing.status === 'accepted') {
          return json({ ok: true, status: 'accepted', friendshipId: String(existing.id) }, 200, origin);
        }
        if (String(existing.requester_user_id) !== String(userId)) {
          await db
            .from('friendships')
            .update({ status: 'accepted', updated_at: new Date().toISOString() })
            .eq('id', existing.id);
          return json(
            { ok: true, status: 'accepted', autoAccepted: true, friendshipId: String(existing.id) },
            200,
            origin
          );
        }
        return json({ ok: true, status: 'pending', friendshipId: String(existing.id) }, 200, origin);
      }

      const { count } = await db
        .from('friendships')
        .select('id', { count: 'exact', head: true })
        .or(`requester_user_id.eq.${userId},addressee_user_id.eq.${userId}`);
      if ((count || 0) >= 120) {
        return json({ ok: false, error: 'friends_limit_reached' }, 400, origin);
      }

      const { data: insRow, error: insErr } = await db
        .from('friendships')
        .insert({
          requester_user_id: userId,
          addressee_user_id: targetId,
          status: 'pending',
        })
        .select('id')
        .single();
      if (insErr) throw insErr;

      await touchPlayerPresence(userId);
      return json({ ok: true, status: 'pending', friendshipId: String(insRow.id) }, 200, origin);
    }

    if (action === 'friends/respond' && request.method === 'POST') {
      const body = await readBody(request, 1_024);
      const friendshipId = Number(body?.friendshipId || 0);
      const accept = Boolean(body?.accept);
      if (!Number.isSafeInteger(friendshipId) || friendshipId <= 0) {
        return json({ ok: false, error: 'invalid_friendship_id' }, 400, origin);
      }

      const { data: row } = await db
        .from('friendships')
        .select('id, requester_user_id, addressee_user_id, status')
        .eq('id', friendshipId)
        .maybeSingle();
      if (!row) return json({ ok: false, error: 'request_not_found' }, 404, origin);

      const isAddressee = String(row.addressee_user_id) === String(userId);
      const isRequester = String(row.requester_user_id) === String(userId);
      if (!isAddressee && !isRequester) return json({ ok: false, error: 'forbidden' }, 403, origin);

      if (accept) {
        if (!isAddressee) return json({ ok: false, error: 'forbidden' }, 403, origin);
        await db
          .from('friendships')
          .update({ status: 'accepted', updated_at: new Date().toISOString() })
          .eq('id', row.id);
        await touchPlayerPresence(userId);
        return json({ ok: true, status: 'accepted' }, 200, origin);
      }

      await db.from('friendships').delete().eq('id', row.id).eq('status', 'pending');
      return json({ ok: true, status: 'declined' }, 200, origin);
    }

    if (action === 'friends/remove' && request.method === 'POST') {
      const body = await readBody(request, 1_024);
      const friendUserId = Number(body?.friendUserId || 0);
      if (!Number.isSafeInteger(friendUserId) || friendUserId <= 0 || friendUserId === userId) {
        return json({ ok: false, error: 'invalid_player_id' }, 400, origin);
      }

      await db
        .from('friendships')
        .delete()
        .or(
          `and(requester_user_id.eq.${userId},addressee_user_id.eq.${friendUserId}),and(requester_user_id.eq.${friendUserId},addressee_user_id.eq.${userId})`
        );
      return json({ ok: true }, 200, origin);
    }

    if (action === 'friends/invite-room' && request.method === 'POST') {
      const body = await readBody(request, 4_096);
      if (!body) return json({ ok: false, error: 'invalid_request' }, 400, origin);

      const game = body.game === 'mafia' || body.game === 'battleship' || body.game === 'race' ? body.game : null;
      if (!game) return json({ ok: false, error: 'invalid_game' }, 400, origin);

      const cleanCode = String(body.code || '')
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, '')
        .slice(0, 8);
      if (cleanCode.length < 4) return json({ ok: false, error: 'invalid_code' }, 400, origin);

      const rawRecipients = Array.isArray(body.recipientIds) ? body.recipientIds : [];
      const targetIds = Array.from(
        new Set(
          rawRecipients
            .map((v) => Number(v))
            .filter((n) => Number.isSafeInteger(n) && n > 0 && n !== userId)
        )
      ).slice(0, 20);
      if (targetIds.length === 0) return json({ ok: false, error: 'no_recipients' }, 400, origin);

      const { data: senderRow } = await db
        .from('players')
        .select('is_banned')
        .eq('user_id', userId)
        .maybeSingle();
      if (senderRow?.is_banned) return json({ ok: false, error: 'account_banned' }, 403, origin);

      const { data: latestDm } = await db
        .from('direct_messages')
        .select('created_at')
        .eq('sender_user_id', userId)
        .order('id', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (latestDm?.created_at && Date.now() - Date.parse(latestDm.created_at) < 3_000) {
        return json({ ok: false, error: 'rate_limited' }, 429, origin);
      }

      const listCsv = targetIds.join(',');
      const { data: frRows, error: frErr } = await db
        .from('friendships')
        .select('requester_user_id, addressee_user_id')
        .eq('status', 'accepted')
        .or(
          `and(requester_user_id.eq.${userId},addressee_user_id.in.(${listCsv})),and(addressee_user_id.eq.${userId},requester_user_id.in.(${listCsv}))`
        );
      if (frErr) throw frErr;

      const validFriendIds = Array.from(
        new Set(
          (frRows || []).map((r) =>
            Number(String(r.requester_user_id) === String(userId) ? r.addressee_user_id : r.requester_user_id)
          )
        )
      );
      if (validFriendIds.length === 0) {
        return json({ ok: false, error: 'no_valid_friends' }, 400, origin);
      }

      const rawTitle = typeof body.roomTitle === 'string' ? body.roomTitle : '';
      const cleanTitle = rawTitle
        .replace(/[\u0000-\u001F\u007F]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 36);
      const marker =
        game === 'mafia'
          ? `[MAFIA_INVITE:${cleanCode}] 🎭 Приглашаю в Крипто-Мафию${cleanTitle ? ` «${cleanTitle}»` : ''}!`
          : game === 'battleship'
            ? `[BS_INVITE:${cleanCode}] ⚓ Вызов на Морской бой${cleanTitle ? ` «${cleanTitle}»` : ''}!`
            : `[RACE_INVITE:${cleanCode}] 🏎️ Зову в Крипто Гран-При${cleanTitle ? ` «${cleanTitle}»` : ''}!`;
      const cleanText = marker.slice(0, 280);

      const { data: saveRow } = await db
        .from('saves')
        .select('state')
        .eq('user_id', userId)
        .maybeSingle();
      const messageFrameId = resolveVerifiedMessageFrameId(
        saveRow?.state && typeof saveRow.state === 'object' ? (saveRow.state as Record<string, unknown>) : null
      );

      const rowsToInsert = validFriendIds.map((rid) => ({
        sender_user_id: userId,
        recipient_user_id: rid,
        text: cleanText,
        message_frame_id: messageFrameId,
      }));
      const { error: insErr } = await db.from('direct_messages').insert(rowsToInsert);
      if (insErr) throw insErr;

      await touchPlayerPresence(userId);
      return json(
        {
          ok: true,
          sentCount: validFriendIds.length,
          skippedCount: Math.max(0, targetIds.length - validFriendIds.length),
        },
        200,
        origin
      );
    }

    // --- Secret Admin Panel Routes (strict ADMIN_USER_IDS gate) ------------
    if (action === 'admin/players' && request.method === 'GET') {
      if (!isAdminUser(userId)) return json({ error: 'forbidden' }, 403, origin);
      const rawQ = (url.searchParams.get('q') || '').trim();
      const numericQ = /^\d+$/.test(rawQ) ? Number(rawQ) : 0;

      let rows: Array<{
        user_id: number;
        username: string | null;
        display_name: string | null;
        avatar: string | null;
        balance: number | null;
        net_worth: number | null;
        season_points: number | null;
        syndicate_tag: string | null;
        cheat_strikes: number | null;
        cheat_reason: string | null;
        is_banned: boolean | null;
        score_verified: boolean | null;
        updated_at: string | null;
      }> = [];

      if (Number.isSafeInteger(numericQ) && numericQ > 0) {
        const { data, error } = await db
          .from('players')
          .select(
            'user_id, username, display_name, avatar, balance, net_worth, season_points, syndicate_tag, cheat_strikes, cheat_reason, is_banned, score_verified, updated_at'
          )
          .eq('user_id', numericQ)
          .limit(5);
        if (error) throw error;
        rows = data || [];
      } else {
        const { data, error } = await db
          .from('players')
          .select(
            'user_id, username, display_name, avatar, balance, net_worth, season_points, syndicate_tag, cheat_strikes, cheat_reason, is_banned, score_verified, updated_at'
          )
          .order('updated_at', { ascending: false })
          .limit(200);
        if (error) throw error;
        const needle = rawQ.replace(/^@/, '').toLowerCase();
        rows = (data || [])
          .filter((p) => {
            if (!needle) return true;
            return (
              String(p.user_id).includes(needle) ||
              (p.username || '').toLowerCase().includes(needle) ||
              (p.display_name || '').toLowerCase().includes(needle)
            );
          })
          .slice(0, 30);
      }

      const ids = rows.map((r) => r.user_id);
      const saveSummaryMap = new Map<
        number,
        { avatarsCount: number; cosmeticsCount: number; housingId: string; carId: string; vipActive: boolean; balance: number }
      >();
      if (ids.length > 0) {
        const { data: saveRows } = await db.from('saves').select('user_id, state').in('user_id', ids);
        const nowMs = Date.now();
        for (const sr of saveRows || []) {
          const st = sr.state && typeof sr.state === 'object' ? (sr.state as Record<string, unknown>) : {};
          const av = Array.isArray(st.unlockedAvatars) ? st.unlockedAvatars.length : 0;
          const cos = Array.isArray(st.unlockedCosmetics) ? st.unlockedCosmetics.length : 0;
          const don = st.donate && typeof st.donate === 'object' ? (st.donate as Record<string, unknown>) : {};
          const boosts =
            don.activeBoosts && typeof don.activeBoosts === 'object'
              ? (don.activeBoosts as Record<string, number>)
              : {};
          const vipActive = Number(boosts.boost_vip_7d || 0) > nowMs;
          saveSummaryMap.set(Number(sr.user_id), {
            avatarsCount: av,
            cosmeticsCount: cos,
            housingId: typeof st.housingId === 'string' ? st.housingId : 'home_box',
            carId: typeof st.carId === 'string' ? st.carId : 'car_none',
            vipActive,
            balance: Number.isFinite(Number(st.balance)) ? Number(st.balance) : 0,
          });
        }
      }

      const nowMs = Date.now();
      return json(
        {
          players: rows.map((r) => {
            const sum = saveSummaryMap.get(Number(r.user_id));
            return {
              id: String(r.user_id),
              username: r.username || '',
              nick: r.display_name || 'CryptoBum',
              avatar: r.avatar || '👤',
              tag: r.syndicate_tag || '',
              balance: sum ? sum.balance : Number(r.balance || 0),
              netWorth: Number(r.net_worth || 0),
              seasonPoints: Number(r.season_points || 0),
              isOnline: isWithinOnlineWindow(r.updated_at, nowMs),
              updatedAt: r.updated_at || null,
              avatarsCount: sum?.avatarsCount ?? 0,
              cosmeticsCount: sum?.cosmeticsCount ?? 0,
              housingId: sum?.housingId ?? 'home_box',
              carId: sum?.carId ?? 'car_none',
              vipActive: Boolean(sum?.vipActive),
              cheatStrikes: Number(r.cheat_strikes || 0),
              cheatReason: r.cheat_reason || null,
              isBanned: Boolean(r.is_banned),
              scoreVerified: Boolean(r.score_verified),
            };
          }),
        },
        200,
        origin
      );
    }

    if (action === 'admin/grant' && request.method === 'POST') {
      if (!isAdminUser(userId)) return json({ error: 'forbidden' }, 403, origin);
      const body = await readBody(request, 16_000);
      if (!body) return json({ ok: false, error: 'invalid_request' }, 400, origin);

      const targetUserId = Number(body.targetUserId);
      if (!Number.isSafeInteger(targetUserId) || targetUserId <= 0) {
        return json({ ok: false, error: 'invalid_target_user_id' }, 400, origin);
      }

      const { data: targetPlayer } = await db
        .from('players')
        .select('user_id, balance, net_worth, avatar, syndicate_tag')
        .eq('user_id', targetUserId)
        .maybeSingle();
      if (!targetPlayer) {
        return json({ ok: false, error: 'player_not_found' }, 404, origin);
      }

      const { data: saveRow } = await db
        .from('saves')
        .select('state, coins')
        .eq('user_id', targetUserId)
        .maybeSingle();

      const nowMs = Date.now();
      const isResetAccount = body.resetAccount === true;
      const applied = applyAdminGrantToSnapshot(
        (saveRow?.state as Record<string, unknown> | null) ?? null,
        body,
        nowMs
      );
      if (!applied.ok) {
        return json({ ok: false, error: applied.error }, 400, origin);
      }

      const nowIso = new Date(nowMs).toISOString();
      const { error: upsertErr } = await db.from('saves').upsert(
        {
          user_id: targetUserId,
          state: applied.state,
          coins: isResetAccount ? [] : Array.isArray(saveRow?.coins) ? saveRow.coins : [],
          updated_at: nowIso,
        },
        { onConflict: 'user_id' }
      );
      if (upsertErr) throw upsertErr;

      if (isResetAccount) {
        const prevTag = String(targetPlayer.syndicate_tag || '').trim().toUpperCase().slice(0, 4);
        if (prevTag) {
          const { data: clanRow } = await db
            .from('clans')
            .select('founder_user_id, member_roles')
            .eq('tag', prevTag)
            .maybeSingle();
          if (clanRow) {
            const isFounder = String(clanRow.founder_user_id || '') === String(targetUserId);
            const nextRoles =
              clanRow.member_roles && typeof clanRow.member_roles === 'object' && !Array.isArray(clanRow.member_roles)
                ? { ...(clanRow.member_roles as Record<string, unknown>) }
                : {};
            delete nextRoles[String(targetUserId)];
            if (isFounder) {
              let { data: others, error: othErr } = await db
                .from('players')
                .select('user_id, display_name, season_points, net_worth, clan_joined_at, created_at')
                .eq('syndicate_tag', prevTag)
                .neq('user_id', targetUserId)
                .eq('is_banned', false);
              if (othErr) {
                const legacyOth = await db
                  .from('players')
                  .select('user_id, display_name, season_points, net_worth, created_at')
                  .eq('syndicate_tag', prevTag)
                  .neq('user_id', targetUserId)
                  .eq('is_banned', false);
                others = legacyOth.data as typeof others;
              }
              if (!others || others.length === 0) {
                await db.from('chat_messages').delete().eq('channel', 'clan').eq('clan_tag', prevTag);
                await db.from('clan_invites').delete().eq('clan_tag', prevTag);
                await db.from('clans').delete().eq('tag', prevTag);
              } else {
                const candidates = others.map((cand) => {
                  const roleId = normalizeClanRole(nextRoles[String(cand.user_id)]);
                  const rank = CLAN_ROLE_RANK[roleId] || 1;
                  const joinedIso = cand.clan_joined_at || cand.created_at || '9999-12-31T00:00:00.000Z';
                  const joinedMs = Number.isFinite(Date.parse(String(joinedIso)))
                    ? Date.parse(String(joinedIso))
                    : Number.MAX_SAFE_INTEGER;
                  return { ...cand, rank, joinedMs };
                });
                candidates.sort(
                  (a, b) =>
                    b.rank - a.rank ||
                    a.joinedMs - b.joinedMs ||
                    Number(b.season_points || 0) - Number(a.season_points || 0) ||
                    Number(b.net_worth || 0) - Number(a.net_worth || 0)
                );
                const successor = candidates[0];
                delete nextRoles[String(successor.user_id)];
                await db
                  .from('clans')
                  .update({
                    founder_user_id: successor.user_id,
                    founder_name: String(successor.display_name || 'CryptoBum'),
                    member_roles: nextRoles,
                  })
                  .eq('tag', prevTag);
              }
            } else {
              await db.from('clans').update({ member_roles: nextRoles }).eq('tag', prevTag);
            }
          }
        }
        await Promise.all([
          db
            .from('clan_invites')
            .delete()
            .or(`invitee_user_id.eq.${targetUserId},inviter_user_id.eq.${targetUserId}`),
          db
            .from('p2p_orders')
            .update({ status: 'cancelled', updated_at: nowIso })
            .eq('maker_user_id', targetUserId)
            .eq('status', 'open'),
          db
            .from('p2p_settlements')
            .update({ claimed_at: nowIso })
            .eq('user_id', targetUserId)
            .is('claimed_at', null),
        ]);
        const resetBal =
          typeof applied.state.balance === 'number' && Number.isFinite(applied.state.balance)
            ? applied.state.balance
            : 100;
        const resetPayload: Record<string, unknown> = {
          avatar: '👤',
          balance: resetBal,
          net_worth: resetBal,
          season_points: 0,
          league_id: 'league_bronze',
          syndicate_tag: null,
          clan_joined_at: null,
          cheat_strikes: 0,
          cheat_reason: null,
          is_banned: false,
          score_verified: true,
          message_frame_id: 'msg_default',
          cosmetic_id: 'cos_default',
          daily_tournament_pnl: 0,
          clan_contrib_total: 0,
          profile_hidden: false,
          trades_count: 0,
          copy_profile: {},
          p2p_trust_score: null,
          p2p_rated_deals: 0,
          p2p_scam_strikes: 0,
          p2p_deals_today: 0,
          p2p_deals_date: '',
          updated_at: nowIso,
        };
        const { error: resetPlErr } = await db.from('players').update(resetPayload).eq('user_id', targetUserId);
        if (resetPlErr) {
          delete resetPayload.clan_joined_at;
          await db.from('players').update(resetPayload).eq('user_id', targetUserId);
        }
        return json({ ok: true, targetUserId, state: applied.state, resetAccount: true }, 200, origin);
      }

      const grantMarketSnap = sharedServerMarket.getSnapshot(nowMs, marketSecret, null);
      const liveMarketCoins = grantMarketSnap.mode === 'full' ? grantMarketSnap.coins : [];
      const grantMetrics = computeSnapshotLeaderboardMetrics(
        applied.state,
        liveMarketCoins.length > 0
          ? liveMarketCoins
          : Array.isArray(saveRow?.coins)
            ? (saveRow.coins as Array<{ id?: unknown; price?: unknown }>)
            : [],
        nowMs
      );
      const playerPatch: Record<string, unknown> = {
        updated_at: nowIso,
        balance: grantMetrics.balance,
        net_worth: grantMetrics.netWorth,
        season_points: grantMetrics.seasonPoints,
        season_number: grantMetrics.seasonNumber,
        league_id: grantMetrics.leagueId,
      };
      if (grantMetrics.avatar) {
        playerPatch.avatar = grantMetrics.avatar;
      }
      if (Boolean(body.clearStrikes) || body.setBanned === false || isAdminUser(targetUserId)) {
        playerPatch.cheat_strikes = 0;
        playerPatch.cheat_reason = null;
        playerPatch.is_banned = false;
        playerPatch.score_verified = true;
      }
      if (body.setBanned === true && !isAdminUser(targetUserId)) {
        playerPatch.is_banned = true;
        playerPatch.score_verified = false;
      }
      if (body.resetAdsLimit === true) {
        playerPatch.daily_ads_date = null;
        playerPatch.daily_ads_count = 0;
        playerPatch.last_ad_reward_at = null;
      }
      await db.from('players').update(playerPatch).eq('user_id', targetUserId);

      return json({ ok: true, targetUserId, state: applied.state }, 200, origin);
    }

    if (action === 'admin/reconcile-leaderboard' && request.method === 'POST') {
      if (!isAdminUser(userId)) {
        return json({ ok: false, error: 'forbidden' }, 403, origin);
      }

      const nowMs = Date.now();
      const reconcileMarketSnap = sharedServerMarket.getSnapshot(nowMs, marketSecret, null);
      const liveMarketCoins = reconcileMarketSnap.mode === 'full' ? reconcileMarketSnap.coins : [];

      const { data: saveRows, error: savesErr } = await db
        .from('saves')
        .select('user_id, state, coins');
      if (savesErr) throw savesErr;

      let updatedCount = 0;
      let activeSeasonNumber =
        Math.floor(Math.max(0, nowMs - SEASON_EPOCH_MS) / (SEASON_DAYS * 86_400_000)) + 1;

      const rowsList = Array.isArray(saveRows) ? saveRows : [];
      const BATCH_SIZE = 15;
      for (let i = 0; i < rowsList.length; i += BATCH_SIZE) {
        const batch = rowsList.slice(i, i + BATCH_SIZE);
        await Promise.all(
          batch.map(async (row: Record<string, unknown>) => {
            const targetId = Number(row.user_id);
            const st = acObj(row.state);
            if (!Number.isSafeInteger(targetId) || targetId <= 0 || !st) return;
            const metrics = computeSnapshotLeaderboardMetrics(
              st,
              liveMarketCoins.length > 0
                ? liveMarketCoins
                : Array.isArray(row.coins)
                  ? (row.coins as Array<{ id?: unknown; price?: unknown }>)
                  : [],
              nowMs
            );
            activeSeasonNumber = metrics.seasonNumber;
            const isTargetAdmin = isAdminUser(targetId);
            const patch: Record<string, unknown> = {
              balance: metrics.balance,
              net_worth: metrics.netWorth,
              season_points: metrics.seasonPoints,
              season_number: metrics.seasonNumber,
              league_id: metrics.leagueId,
            };
            if (metrics.avatar) {
              patch.avatar = metrics.avatar;
            }
            if (isTargetAdmin) {
              patch.cheat_strikes = 0;
              patch.cheat_reason = null;
              patch.is_banned = false;
              patch.score_verified = true;
            }
            const { error: updErr } = await db.from('players').update(patch).eq('user_id', targetId);
            if (!updErr) {
              updatedCount += 1;
            }
          })
        );
      }

      return json({ ok: true, updatedCount, seasonNumber: activeSeasonNumber }, 200, origin);
    }

    // --- Support Tickets Routes (Player + Admin 4-Folder Inbox) -----------
    if (action === 'support/my' && request.method === 'GET') {
      const { data: rows, error: listErr } = await db
        .from('support_tickets')
        .select(
          'id, user_id, username, display_name, category, message, player_day, player_balance, player_net_worth, status, admin_note, email_sent, email_target, created_at, updated_at'
        )
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(12);
      if (listErr) throw listErr;

      let cooldownSecLeft = 0;
      const latest = rows?.[0];
      if (latest?.created_at) {
        const elapsedMs = Date.now() - Date.parse(String(latest.created_at));
        if (elapsedMs >= 0 && elapsedMs < SUPPORT_COOLDOWN_MS) {
          cooldownSecLeft = Math.ceil((SUPPORT_COOLDOWN_MS - elapsedMs) / 1000);
        }
      }

      return json(
        {
          ok: true,
          cooldownSecLeft,
          tickets: (rows || []).map((r) => mapSupportTicketRow(r as Record<string, unknown>)),
        },
        200,
        origin
      );
    }

    if (action === 'support/submit' && request.method === 'POST') {
      const body = await readBody(request, 8_000);
      if (!body) return json({ ok: false, error: 'invalid_request' }, 400, origin);

      const category = typeof body.category === 'string' ? body.category.trim() : '';
      if (!SUPPORT_VALID_CATEGORIES.has(category)) {
        return json({ ok: false, error: 'invalid_category' }, 400, origin);
      }

      const message = sanitizeSupportText(body.message, 1500);
      if (message.length < 10) {
        return json({ ok: false, error: 'message_too_short' }, 400, origin);
      }

      const [{ data: playerRow }, { data: saveRow }, { data: lastTickets }] = await Promise.all([
        db
          .from('players')
          .select('user_id, username, display_name, balance, net_worth, is_banned')
          .eq('user_id', userId)
          .maybeSingle(),
        db.from('saves').select('state').eq('user_id', userId).maybeSingle(),
        db
          .from('support_tickets')
          .select('id, created_at')
          .eq('user_id', userId)
          .order('created_at', { ascending: false })
          .limit(1),
      ]);

      if (!playerRow) {
        return json({ ok: false, error: 'player_not_found' }, 404, origin);
      }
      if (playerRow.is_banned) {
        return json({ ok: false, error: 'account_banned' }, 403, origin);
      }

      const lastCreated = lastTickets?.[0]?.created_at ? Date.parse(String(lastTickets[0].created_at)) : 0;
      if (lastCreated > 0) {
        const elapsedMs = Date.now() - lastCreated;
        if (elapsedMs >= 0 && elapsedMs < SUPPORT_COOLDOWN_MS) {
          const retryAfterSec = Math.ceil((SUPPORT_COOLDOWN_MS - elapsedMs) / 1000);
          return json({ ok: false, error: 'cooldown', retryAfterSec }, 429, origin);
        }
      }

      const saveState =
        saveRow?.state && typeof saveRow.state === 'object' ? (saveRow.state as Record<string, unknown>) : {};
      const playerDay = Math.max(
        1,
        Math.trunc(Number(saveState.day) || Number(body.day) || 1)
      );
      const playerBalance = Number.isFinite(Number(playerRow.balance))
        ? Number(playerRow.balance)
        : Math.max(0, Number(body.balance) || 0);
      const playerNetWorth = Number.isFinite(Number(playerRow.net_worth)) && Number(playerRow.net_worth) > 0
        ? Number(playerRow.net_worth)
        : Math.max(playerBalance, Number(body.netWorth) || 0);

      const meta = SUPPORT_META_MAP[category];
      const useResendSandbox =
        Boolean(resendApiKey) && !supportWebhookUrl && /@resend\.dev\b/i.test(supportEmailFrom);
      const emailTarget = useResendSandbox
        ? supportEmailBase
        : buildSupportPlusEmail(supportEmailBase, meta.plusTag);
      const username = String(playerRow.username || '').trim();
      const displayName = String(playerRow.display_name || 'CryptoBum').trim() || 'CryptoBum';

      const { data: inserted, error: insertErr } = await db
        .from('support_tickets')
        .insert({
          user_id: userId,
          username,
          display_name: displayName,
          category,
          message,
          player_day: playerDay,
          player_balance: Number(playerBalance.toFixed(2)),
          player_net_worth: Number(playerNetWorth.toFixed(2)),
          status: 'new',
          email_target: emailTarget,
        })
        .select('*')
        .single();
      if (insertErr) throw insertErr;

      const ticketId = Number(inserted.id);
      const delivery = await deliverSupportTicketAlerts({
        ticketId,
        userId,
        username,
        displayName,
        category,
        message,
        playerDay,
        playerBalance,
        playerNetWorth,
        emailTarget,
      });

      const nowIso = new Date().toISOString();
      const { data: finalRow } = await db
        .from('support_tickets')
        .update({
          email_sent: delivery.emailSent,
          email_error: delivery.emailError.slice(0, 240),
          updated_at: nowIso,
        })
        .eq('id', ticketId)
        .select('*')
        .maybeSingle();

      return json(
        {
          ok: true,
          emailSent: delivery.emailSent,
          cooldownSec: Math.round(SUPPORT_COOLDOWN_MS / 1000),
          ticket: mapSupportTicketRow((finalRow || inserted) as Record<string, unknown>),
        },
        200,
        origin
      );
    }

    if (action === 'admin/support' && request.method === 'GET') {
      if (!isAdminUser(userId)) return json({ error: 'forbidden' }, 403, origin);
      const categoryFilter = (url.searchParams.get('category') || 'all').trim();
      const statusFilter = (url.searchParams.get('status') || 'all').trim();

      const { data: allSummaryRows, error: sumErr } = await db
        .from('support_tickets')
        .select('category, status')
        .order('id', { ascending: false })
        .limit(1000);
      if (sumErr) throw sumErr;

      const countsByCategory: Record<string, number> = { all: 0, bug: 0, idea: 0, partner: 0, report: 0 };
      const newCountsByCategory: Record<string, number> = { all: 0, bug: 0, idea: 0, partner: 0, report: 0 };
      for (const r of allSummaryRows || []) {
        const cat = String(r.category || '');
        if (!SUPPORT_VALID_CATEGORIES.has(cat)) continue;
        countsByCategory.all += 1;
        countsByCategory[cat] += 1;
        if (r.status === 'new') {
          newCountsByCategory.all += 1;
          newCountsByCategory[cat] += 1;
        }
      }

      let q = db
        .from('support_tickets')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(80);
      if (SUPPORT_VALID_CATEGORIES.has(categoryFilter)) {
        q = q.eq('category', categoryFilter);
      }
      if (SUPPORT_VALID_STATUSES.has(statusFilter)) {
        q = q.eq('status', statusFilter);
      }
      const { data: rows, error: rowsErr } = await q;
      if (rowsErr) throw rowsErr;

      return json(
        {
          ok: true,
          tickets: (rows || []).map((r) => mapSupportTicketRow(r as Record<string, unknown>)),
          countsByCategory,
          newCountsByCategory,
        },
        200,
        origin
      );
    }

    if (action === 'admin/support/update' && request.method === 'POST') {
      if (!isAdminUser(userId)) return json({ error: 'forbidden' }, 403, origin);
      const body = await readBody(request, 4_000);
      if (!body) return json({ ok: false, error: 'invalid_request' }, 400, origin);

      const ticketId = Number(body.ticketId);
      const status = typeof body.status === 'string' ? body.status.trim() : '';
      if (!Number.isSafeInteger(ticketId) || ticketId <= 0 || !SUPPORT_VALID_STATUSES.has(status)) {
        return json({ ok: false, error: 'invalid_ticket_update' }, 400, origin);
      }
      const adminNote = sanitizeSupportText(body.adminNote, 500);
      const nowIso = new Date().toISOString();

      const { data: updated, error: updErr } = await db
        .from('support_tickets')
        .update({
          status,
          admin_note: adminNote,
          updated_at: nowIso,
        })
        .eq('id', ticketId)
        .select('*')
        .maybeSingle();
      if (updErr) throw updErr;
      if (!updated) return json({ ok: false, error: 'ticket_not_found' }, 404, origin);

      if (body.notifyPlayer === true && botToken) {
        const targetUid = Number(updated.user_id);
        const statusRu =
          status === 'resolved'
            ? 'Решено ✅'
            : status === 'in_progress'
              ? 'В работе 🛠️'
              : status === 'closed'
                ? 'Закрыто'
                : 'Открыто';
        const noteText = adminNote ? `\nКомментарий: ${adminNote}` : '';
        void callTelegramApi('sendMessage', {
          chat_id: targetUid,
          text: `📩 Ответ по обращению #${ticketId}\nСтатус: ${statusRu}${noteText}`.slice(0, 900),
        }).catch(() => null);
      }

      return json(
        { ok: true, ticket: mapSupportTicketRow(updated as Record<string, unknown>) },
        200,
        origin
      );
    }

    if (action === 'admin/sources' && request.method === 'GET') {
      if (!isAdminUser(userId)) return json({ error: 'forbidden' }, 403, origin);

      const nowMs = Date.now();
      const todayUtc = new Date(nowMs).toISOString().slice(0, 10);
      const curSeason =
        Math.floor(Math.max(0, nowMs - SEASON_EPOCH_MS) / (SEASON_DAYS * 86_400_000)) + 1;

      const [{ data: playerRows, error: srcErr }, { data: saveRows }] = await Promise.all([
        db
          .from('players')
          .select('traffic_source, first_trades_count, net_worth, created_at, updated_at, daily_ads_date, daily_ads_count')
          .order('created_at', { ascending: false })
          .limit(5000),
        db.from('saves').select('state').limit(5000),
      ]);
      if (srcErr) throw srcErr;

      const buckets = new Map<
        string,
        {
          source: string;
          users: number;
          clickedUsers: number;
          retainedUsers: number;
          netWorthSum: number;
          lastJoinedAt: string;
        }
      >();

      let totalUsers = 0;
      let onlineNow = 0;
      let dau = 0;
      let wau = 0;
      let newToday = 0;
      let new7d = 0;
      let d1Base = 0;
      let d1Retained = 0;
      let d7Base = 0;
      let d7Retained = 0;
      let adsTodayCount = 0;

      for (const r of playerRows || []) {
        totalUsers += 1;
        const src = String(r.traffic_source || '').trim() || 'organic';
        const trades = Math.max(0, Math.trunc(Number(r.first_trades_count) || 0));
        const nw = Math.max(0, Number(r.net_worth) || 0);
        const createdAt = String(r.created_at || '');
        const updatedAt = String(r.updated_at || createdAt);
        const createdMs = Date.parse(createdAt);
        const updatedMs = Date.parse(updatedAt);

        if (Number.isFinite(updatedMs)) {
          const idleMs = nowMs - updatedMs;
          if (idleMs <= 5 * 60_000) onlineNow += 1;
          if (idleMs <= 24 * 3_600_000) dau += 1;
          if (idleMs <= 7 * 86_400_000) wau += 1;
        }
        if (Number.isFinite(createdMs)) {
          const ageMs = nowMs - createdMs;
          if (ageMs <= 24 * 3_600_000) newToday += 1;
          if (ageMs <= 7 * 86_400_000) new7d += 1;
          if (ageMs >= 24 * 3_600_000 && ageMs <= 72 * 3_600_000) {
            d1Base += 1;
            if (Number.isFinite(updatedMs) && updatedMs - createdMs >= 20 * 3_600_000) {
              d1Retained += 1;
            }
          }
          if (ageMs >= 7 * 86_400_000 && ageMs <= 21 * 86_400_000) {
            d7Base += 1;
            if (Number.isFinite(updatedMs) && updatedMs - createdMs >= 6 * 86_400_000) {
              d7Retained += 1;
            }
          }
        }
        if (String(r.daily_ads_date || '') === todayUtc) {
          adsTodayCount += Math.max(0, Math.trunc(Number(r.daily_ads_count) || 0));
        }

        const existing = buckets.get(src) || {
          source: src,
          users: 0,
          clickedUsers: 0,
          retainedUsers: 0,
          netWorthSum: 0,
          lastJoinedAt: createdAt,
        };
        existing.users += 1;
        if (trades >= 1) existing.clickedUsers += 1;
        if (trades >= 3 || nw >= 150) existing.retainedUsers += 1;
        existing.netWorthSum += nw;
        if (createdAt && (!existing.lastJoinedAt || createdAt > existing.lastJoinedAt)) {
          existing.lastJoinedAt = createdAt;
        }
        buckets.set(src, existing);
      }

      let starsSpentTotal = 0;
      let payingUsersCount = 0;
      let seasonProCount = 0;
      for (const s of saveRows || []) {
        const st = acObj(s.state);
        const don = st ? acObj(st.donate) : null;
        if (!don) continue;
        const spent = Math.max(0, Number(don.totalStarsSpent) || 0);
        if (spent > 0) {
          starsSpentTotal += spent;
          payingUsersCount += 1;
        }
        if (Math.trunc(Number(don.seasonPassProSeason) || 0) === curSeason) {
          seasonProCount += 1;
        }
      }

      const liveOps = {
        onlineNow,
        dau,
        wau,
        newToday,
        new7d,
        retentionD1Pct: d1Base > 0 ? Math.round((d1Retained / d1Base) * 100) : 0,
        retentionD1Base: d1Base,
        retentionD7Pct: d7Base > 0 ? Math.round((d7Retained / d7Base) * 100) : 0,
        retentionD7Base: d7Base,
        adsTodayCount,
        starsSpentTotal: Math.round(starsSpentTotal),
        payingUsersCount,
        seasonProCount,
        seasonNumber: curSeason,
      };

      const sources = Array.from(buckets.values())
        .sort((a, b) => b.users - a.users || b.clickedUsers - a.clickedUsers)
        .slice(0, 50)
        .map((b) => ({
          source: b.source,
          users: b.users,
          clickedUsers: b.clickedUsers,
          retainedUsers: b.retainedUsers,
          avgNetWorth: b.users > 0 ? Math.round(b.netWorthSum / b.users) : 0,
          lastJoinedAt: b.lastJoinedAt,
        }));

      return json({ ok: true, totalUsers, sources, liveOps }, 200, origin);
    }

    if (action === 'admin/run-retention-pushes' && request.method === 'POST') {
      if (!isAdminUser(userId)) return json({ ok: false, error: 'forbidden' }, 403, origin);
      const sweep = await runEfOfflineRetentionSweep(Date.now());
      return json(sweep, 200, origin);
    }

    // --- Real Player-to-Player (P2P) Exchange Routes ------------------------
    if (action === 'p2p/board' && request.method === 'GET') {
      const todayKey = getP2PUtcDateKey();
      const { seasonNumber } = getCurrentP2PSeasonWindow();
      const nowIso = new Date().toISOString();

      await db.from('players').update({ updated_at: nowIso }).eq('user_id', userId);

      let { data: mePlayer } = await db
        .from('players')
        .select(
          'user_id, is_banned, cheat_reason, p2p_trust_score, p2p_rated_deals, p2p_scam_strikes, p2p_deals_today, p2p_deals_date, p2p_completion_pct, p2p_avg_response_sec, p2p_speed_pct, p2p_trust_season, p2p_prev_season_rating, p2p_auto_sleep_min, p2p_manual_offline, p2p_likes, p2p_dislikes'
        )
        .eq('user_id', userId)
        .maybeSingle();
      if (mePlayer?.is_banned) {
        return json({ ok: false, error: 'account_banned' }, 403, origin);
      }

      await expireStaleP2PDealsForUser(userId);

      if (mePlayer && Number(mePlayer.p2p_trust_season || 0) !== seasonNumber) {
        await recomputePlayerP2PTrust(userId);
        const refreshed = await db
          .from('players')
          .select(
            'user_id, is_banned, cheat_reason, p2p_trust_score, p2p_rated_deals, p2p_scam_strikes, p2p_deals_today, p2p_deals_date, p2p_completion_pct, p2p_avg_response_sec, p2p_speed_pct, p2p_trust_season, p2p_prev_season_rating, p2p_auto_sleep_min, p2p_manual_offline, p2p_likes, p2p_dislikes'
          )
          .eq('user_id', userId)
          .maybeSingle();
        if (refreshed.data) mePlayer = refreshed.data;
      }

      const [{ data: openOrders }, { data: myDeals }, { data: myReviews }, { data: unclaimedRows }] =
        await Promise.all([
          db
            .from('p2p_orders')
            .select('id, maker_user_id, side, coin_id, qty, rate, usd_total, method, status, created_at')
            .eq('status', 'open')
            .order('created_at', { ascending: false })
            .limit(80),
          db
            .from('p2p_deals')
            .select(
              'id, order_id, maker_user_id, taker_user_id, buyer_user_id, seller_user_id, coin_id, qty, rate, usd_total, fee_rate, method, maker_escrow_locked, taker_escrow_locked, payer_marked_paid_at, status, expired_fault, expires_at, settled_at, created_at'
            )
            .or(`maker_user_id.eq.${userId},taker_user_id.eq.${userId}`)
            .order('created_at', { ascending: false })
            .limit(30),
          db
            .from('p2p_reviews')
            .select('deal_id, target_user_id, rating')
            .eq('reviewer_user_id', userId)
            .limit(200),
          db
            .from('p2p_settlements')
            .select('id')
            .eq('user_id', userId)
            .is('claimed_at', null)
            .limit(50),
        ]);

      const relatedIds = new Set<number>([userId]);
      for (const o of openOrders || []) relatedIds.add(Number(o.maker_user_id));
      for (const d of myDeals || []) {
        relatedIds.add(Number(d.maker_user_id));
        relatedIds.add(Number(d.taker_user_id));
      }

      const { data: playersList } = await db
        .from('players')
        .select(
          'user_id, display_name, username, avatar, syndicate_tag, updated_at, p2p_trust_score, p2p_rated_deals, p2p_scam_strikes, p2p_completion_pct, p2p_avg_response_sec, p2p_auto_sleep_min, p2p_manual_offline, p2p_likes, p2p_dislikes'
        )
        .in('user_id', Array.from(relatedIds));

      const nowMs = Date.now();
      const playerMap = new Map<
        number,
        {
          userId: number;
          nick: string;
          avatar: string;
          tag: string;
          isOnline: boolean;
          isSleeping: boolean;
          ratingPct: number | null;
          ratedDeals: number;
          scamStrikes: number;
          completionPct: number | null;
          avgResponseSec: number | null;
          likesCount: number;
          dislikesCount: number;
        }
      >();
      for (const p of playersList || []) {
        const uid = Number(p.user_id);
        const updMs = p.updated_at ? Date.parse(String(p.updated_at)) : 0;
        const autoSleepMin = sanitizeP2PAutoSleepMin(p.p2p_auto_sleep_min);
        const manualOffline = Boolean(p.p2p_manual_offline);
        playerMap.set(uid, {
          userId: uid,
          nick: String(p.display_name || p.username || `Trader#${uid}`),
          avatar: String(p.avatar || '🥷'),
          tag: String(p.syndicate_tag || ''),
          isOnline: isWithinOnlineWindow(p.updated_at, nowMs) && !manualOffline,
          isSleeping: isP2PMakerSleeping(updMs, autoSleepMin, manualOffline, nowMs),
          ratingPct:
            p.p2p_trust_score === null || p.p2p_trust_score === undefined
              ? null
              : Number(p.p2p_trust_score),
          ratedDeals: Math.max(0, Math.floor(Number(p.p2p_rated_deals) || 0)),
          scamStrikes: Math.max(0, Math.floor(Number(p.p2p_scam_strikes) || 0)),
          completionPct:
            p.p2p_completion_pct === null || p.p2p_completion_pct === undefined
              ? null
              : Number(p.p2p_completion_pct),
          avgResponseSec:
            p.p2p_avg_response_sec === null || p.p2p_avg_response_sec === undefined
              ? null
              : Math.max(0, Math.round(Number(p.p2p_avg_response_sec))),
          likesCount: Math.max(0, Math.floor(Number(p.p2p_likes) || 0)),
          dislikesCount: Math.max(0, Math.floor(Number(p.p2p_dislikes) || 0)),
        });
      }

      const reviewedDealIds = new Set<number>((myReviews || []).map((r) => Number(r.deal_id)));

      const formattedOrders = (openOrders || [])
        .filter((o) => {
          const isOwn = Number(o.maker_user_id) === userId;
          if (isOwn) return true;
          const maker = playerMap.get(Number(o.maker_user_id));
          return !maker?.isSleeping;
        })
        .map((o) => {
          const maker = playerMap.get(Number(o.maker_user_id));
          return {
            id: Number(o.id),
            makerUserId: Number(o.maker_user_id),
            isOwn: Number(o.maker_user_id) === userId,
            makerNick: maker?.nick || `Trader#${o.maker_user_id}`,
            makerAvatar: maker?.avatar || '🥷',
            makerTag: maker?.tag || '',
            makerOnline: Boolean(maker?.isOnline),
            makerSleeping: Boolean(maker?.isSleeping),
            makerRatingPct: maker?.ratingPct ?? null,
            makerRatedDeals: maker?.ratedDeals ?? 0,
            makerScamStrikes: maker?.scamStrikes ?? 0,
            makerCompletionPct: maker?.completionPct ?? null,
            makerAvgResponseSec: maker?.avgResponseSec ?? null,
            makerLikes: maker?.likesCount ?? 0,
            makerDislikes: maker?.dislikesCount ?? 0,
            side: o.side as 'buy' | 'sell',
            coinId: String(o.coin_id),
            qty: Number(o.qty),
            rate: Number(o.rate),
            usdTotal: Number(o.usd_total),
            method: String(o.method),
            createdAt: String(o.created_at),
          };
        });

      const formattedDeals = (myDeals || []).map((d) => {
        const dealId = Number(d.id);
        const makerId = Number(d.maker_user_id);
        const takerId = Number(d.taker_user_id);
        const buyerId = Number(d.buyer_user_id);
        const sellerId = Number(d.seller_user_id);
        const maker = playerMap.get(makerId);
        const taker = playerMap.get(takerId);
        const counterpartyId = makerId === userId ? takerId : makerId;
        const counterparty = playerMap.get(counterpartyId);
        const st = String(d.status);
        const expiredFault =
          d.expired_fault === 'maker' || d.expired_fault === 'taker'
            ? (String(d.expired_fault) as 'maker' | 'taker')
            : null;

        let canReview = false;
        const allowedMinStars = 1;
        const allowedMaxStars = 5;
        let allowScamFlag = false;

        if (!reviewedDealIds.has(dealId)) {
          if (st === 'completed') {
            canReview = true;
          } else if (st === 'expired') {
            if (expiredFault === 'maker') {
              canReview = userId === takerId;
            } else {
              canReview = userId === makerId;
            }
          } else if ((st === 'completed_scam' || st === 'disputed_scam_caught') && userId === makerId) {
            canReview = true;
            allowScamFlag = true;
          }
        }

        return {
          id: dealId,
          orderId: Number(d.order_id),
          makerUserId: makerId,
          takerUserId: takerId,
          buyerUserId: buyerId,
          sellerUserId: sellerId,
          myRole: userId === buyerId ? ('buyer' as const) : ('seller' as const),
          amIMaker: userId === makerId,
          buyerNick: playerMap.get(buyerId)?.nick || `Trader#${buyerId}`,
          buyerAvatar: playerMap.get(buyerId)?.avatar || '🥷',
          sellerNick: playerMap.get(sellerId)?.nick || `Trader#${sellerId}`,
          sellerAvatar: playerMap.get(sellerId)?.avatar || '🥷',
          counterpartyUserId: counterpartyId,
          counterpartyNick: counterparty?.nick || `Trader#${counterpartyId}`,
          counterpartyAvatar: counterparty?.avatar || '🥷',
          counterpartyOnline: Boolean(counterparty?.isOnline),
          counterpartyRatingPct: counterparty?.ratingPct ?? null,
          counterpartyRatedDeals: counterparty?.ratedDeals ?? 0,
          counterpartyScamStrikes: counterparty?.scamStrikes ?? 0,
          counterpartyCompletionPct: counterparty?.completionPct ?? null,
          counterpartyAvgResponseSec: counterparty?.avgResponseSec ?? null,
          counterpartyLikes: counterparty?.likesCount ?? 0,
          counterpartyDislikes: counterparty?.dislikesCount ?? 0,
          makerNick: maker?.nick || `Trader#${makerId}`,
          takerNick: taker?.nick || `Trader#${takerId}`,
          coinId: String(d.coin_id),
          qty: Number(d.qty),
          rate: Number(d.rate),
          usdTotal: Number(d.usd_total),
          feeRate: Number(d.fee_rate),
          method: String(d.method),
          makerEscrowLocked: Boolean(d.maker_escrow_locked),
          takerEscrowLocked: Boolean(d.taker_escrow_locked),
          payerMarkedPaidAt: d.payer_marked_paid_at ? String(d.payer_marked_paid_at) : null,
          status: st,
          expiredFault,
          expiresAt: String(d.expires_at),
          settledAt: d.settled_at ? String(d.settled_at) : null,
          createdAt: String(d.created_at),
          canReview,
          allowedMinStars,
          allowedMaxStars,
          allowScamFlag,
        };
      });

      const myTrust = {
        ratingPct:
          mePlayer?.p2p_trust_score === null || mePlayer?.p2p_trust_score === undefined
            ? null
            : Number(mePlayer.p2p_trust_score),
        ratedDeals: Math.max(0, Math.floor(Number(mePlayer?.p2p_rated_deals) || 0)),
        scamStrikes: Math.max(0, Math.floor(Number(mePlayer?.p2p_scam_strikes) || 0)),
        dealsToday: getPlayerDealsToday(mePlayer, todayKey),
        completionPct:
          mePlayer?.p2p_completion_pct === null || mePlayer?.p2p_completion_pct === undefined
            ? null
            : Number(mePlayer.p2p_completion_pct),
        avgResponseSec:
          mePlayer?.p2p_avg_response_sec === null || mePlayer?.p2p_avg_response_sec === undefined
            ? null
            : Math.max(0, Math.round(Number(mePlayer.p2p_avg_response_sec))),
        speedPct:
          mePlayer?.p2p_speed_pct === null || mePlayer?.p2p_speed_pct === undefined
            ? null
            : Number(mePlayer.p2p_speed_pct),
        seasonNumber,
        prevSeasonRatingPct:
          mePlayer?.p2p_prev_season_rating === null || mePlayer?.p2p_prev_season_rating === undefined
            ? null
            : Number(mePlayer.p2p_prev_season_rating),
        likesCount: Math.max(0, Math.floor(Number(mePlayer?.p2p_likes) || 0)),
        dislikesCount: Math.max(0, Math.floor(Number(mePlayer?.p2p_dislikes) || 0)),
        autoSleepMin: sanitizeP2PAutoSleepMin(mePlayer?.p2p_auto_sleep_min),
        manualOffline: Boolean(mePlayer?.p2p_manual_offline),
      };

      return json(
        {
          ok: true,
          me: {
            userId,
            trust: myTrust,
            profile: getServerP2PTrustProfile(myTrust),
          },
          orders: formattedOrders,
          deals: formattedDeals,
          unclaimedSettlementsCount: Array.isArray(unclaimedRows) ? unclaimedRows.length : 0,
        },
        200,
        origin
      );
    }

    if (action === 'p2p/settings' && request.method === 'POST') {
      const body = await readBody(request, 2_000);
      if (!body) return json({ ok: false, error: 'invalid_request' }, 400, origin);
      const autoSleepMin = sanitizeP2PAutoSleepMin(body.autoSleepMin);
      const manualOffline = Boolean(body.manualOffline);

      await db
        .from('players')
        .update({
          p2p_auto_sleep_min: autoSleepMin,
          p2p_manual_offline: manualOffline,
          updated_at: new Date().toISOString(),
        })
        .eq('user_id', userId);

      return json({ ok: true, autoSleepMin, manualOffline }, 200, origin);
    }

    if (action === 'p2p/reviews' && request.method === 'GET') {
      const rawTarget = Number(url.searchParams.get('userId') || userId);
      const targetUserId = Number.isSafeInteger(rawTarget) && rawTarget > 0 ? rawTarget : userId;

      const [{ data: targetPlayer }, { data: rows }] = await Promise.all([
        db
          .from('players')
          .select('user_id, display_name, username, avatar, p2p_likes, p2p_dislikes')
          .eq('user_id', targetUserId)
          .maybeSingle(),
        db
          .from('p2p_reviews')
          .select('id, deal_id, reviewer_user_id, rating, comment, verified_outcome, created_at')
          .eq('target_user_id', targetUserId)
          .order('created_at', { ascending: false })
          .limit(30),
      ]);

      const reviewerIds = Array.from(new Set((rows || []).map((r) => Number(r.reviewer_user_id))));
      const { data: reviewers } = reviewerIds.length
        ? await db
            .from('players')
            .select('user_id, display_name, username, avatar')
            .in('user_id', reviewerIds)
        : { data: [] };
      const rMap = new Map<number, { nick: string; avatar: string }>();
      for (const r of reviewers || []) {
        rMap.set(Number(r.user_id), {
          nick: String(r.display_name || r.username || `Trader#${r.user_id}`),
          avatar: String(r.avatar || '🥷'),
        });
      }

      return json(
        {
          ok: true,
          targetUserId,
          nick: String(targetPlayer?.display_name || targetPlayer?.username || `Trader#${targetUserId}`),
          avatar: String(targetPlayer?.avatar || '🥷'),
          likesCount: Math.max(0, Math.floor(Number(targetPlayer?.p2p_likes) || 0)),
          dislikesCount: Math.max(0, Math.floor(Number(targetPlayer?.p2p_dislikes) || 0)),
          reviews: (rows || []).map((r) => {
            const rid = Number(r.reviewer_user_id);
            const info = rMap.get(rid);
            return {
              id: Number(r.id),
              dealId: Number(r.deal_id),
              reviewerUserId: rid,
              reviewerNick: info?.nick || `Trader#${rid}`,
              reviewerAvatar: info?.avatar || '🥷',
              sentiment: Number(r.rating) >= 4 ? ('like' as const) : ('dislike' as const),
              comment: String(r.comment || ''),
              verifiedOutcome: String(r.verified_outcome || 'completed_honest'),
              createdAt: String(r.created_at),
            };
          }),
        },
        200,
        origin
      );
    }

    if (action === 'p2p/orders/create' && request.method === 'POST') {
      const body = await readBody(request, 8_000);
      if (!body) return json({ ok: false, error: 'invalid_request' }, 400, origin);

      const side = body.side === 'buy' || body.side === 'sell' ? body.side : null;
      const coinId = typeof body.coinId === 'string' ? body.coinId.trim().toUpperCase() : '';
      const qty = Number(body.qty);
      const rate = Number(body.rate);
      const methodRaw = typeof body.method === 'string' ? body.method.trim() : '';
      const method = P2P_ALLOWED_METHODS.has(methodRaw) ? methodRaw : 'СБП / Карта';

      if (
        !side ||
        !AC_VALID_COIN_SET.has(coinId) ||
        !Number.isFinite(qty) ||
        qty <= 0 ||
        !Number.isFinite(rate) ||
        rate <= 0
      ) {
        return json({ ok: false, error: 'invalid_order_params' }, 400, origin);
      }

      const usdTotal = Number((qty * rate).toFixed(2));
      if (!Number.isFinite(usdTotal) || usdTotal < 10) {
        return json({ ok: false, error: 'min_order_10_usd' }, 400, origin);
      }

      const todayKey = getP2PUtcDateKey();
      const [{ data: mePlayer }, { data: myOpenOrders }] = await Promise.all([
        db
          .from('players')
          .select(
            'is_banned, p2p_trust_score, p2p_rated_deals, p2p_scam_strikes, p2p_prev_season_rating, p2p_deals_today, p2p_deals_date'
          )
          .eq('user_id', userId)
          .maybeSingle(),
        db
          .from('p2p_orders')
          .select('id')
          .eq('maker_user_id', userId)
          .eq('status', 'open'),
      ]);

      if (mePlayer?.is_banned) return json({ ok: false, error: 'account_banned' }, 403, origin);

      const trust = {
        ratingPct:
          mePlayer?.p2p_trust_score === null || mePlayer?.p2p_trust_score === undefined
            ? null
            : Number(mePlayer.p2p_trust_score),
        ratedDeals: Math.max(0, Math.floor(Number(mePlayer?.p2p_rated_deals) || 0)),
        scamStrikes: Math.max(0, Math.floor(Number(mePlayer?.p2p_scam_strikes) || 0)),
        prevSeasonRatingPct:
          mePlayer?.p2p_prev_season_rating === null || mePlayer?.p2p_prev_season_rating === undefined
            ? null
            : Number(mePlayer.p2p_prev_season_rating),
      };
      const profile = getServerP2PTrustProfile(trust);
      const dealsToday = getPlayerDealsToday(mePlayer, todayKey);

      if ((myOpenOrders?.length || 0) >= P2P_MAX_OPEN_ORDERS) {
        return json({ ok: false, error: 'max_open_orders_reached', limit: P2P_MAX_OPEN_ORDERS }, 400, origin);
      }
      if (dealsToday >= profile.maxDealsPerDay) {
        return json({ ok: false, error: 'daily_p2p_limit_reached', limit: profile.maxDealsPerDay }, 400, origin);
      }
      if (usdTotal > profile.maxDealUsd) {
        return json({ ok: false, error: 'deal_limit_exceeded', maxDealUsd: profile.maxDealUsd }, 400, origin);
      }

      const safeQty = Number(qty.toFixed(6));
      const lockedUsd = side === 'buy' ? usdTotal : 0;
      const lockedCoinQty = side === 'sell' ? safeQty : 0;

      const debit = await applyP2PSaveMutation(userId, {
        balanceDelta: lockedUsd > 0 ? -lockedUsd : 0,
        coinDeltas: lockedCoinQty > 0 ? { [coinId]: -lockedCoinQty } : {},
        requireSufficient: true,
      });
      if (!debit.ok) {
        return json({ ok: false, error: debit.error }, 400, origin);
      }

      const { data: inserted, error: insertErr } = await db
        .from('p2p_orders')
        .insert({
          maker_user_id: userId,
          side,
          coin_id: coinId,
          qty: safeQty,
          rate: Number(rate.toFixed(rate < 0.01 ? 6 : 4)),
          usd_total: usdTotal,
          method,
          locked_usd: lockedUsd,
          locked_coin_qty: lockedCoinQty,
          status: 'open',
        })
        .select('id, side, coin_id, qty, rate, usd_total, method, status, created_at')
        .single();

      if (insertErr) {
        await applyP2PSaveMutation(userId, {
          balanceDelta: lockedUsd,
          coinDeltas: lockedCoinQty > 0 ? { [coinId]: lockedCoinQty } : {},
        });
        throw insertErr;
      }

      return json(
        {
          ok: true,
          order: inserted,
          adminRevision: debit.adminRevision,
          balanceDelta: debit.appliedBalanceDelta,
          coinDeltas: debit.appliedCoinDeltas,
          seasonP2pProfit: debit.seasonP2pProfit,
        },
        200,
        origin
      );
    }

    if (action === 'p2p/orders/cancel' && request.method === 'POST') {
      const body = await readBody(request, 4_000);
      const orderId = Number(body?.orderId);
      if (!Number.isSafeInteger(orderId) || orderId <= 0) {
        return json({ ok: false, error: 'invalid_order_id' }, 400, origin);
      }

      const nowIso = new Date().toISOString();
      const { data: cancelled } = await db
        .from('p2p_orders')
        .update({ status: 'cancelled', updated_at: nowIso })
        .eq('id', orderId)
        .eq('maker_user_id', userId)
        .eq('status', 'open')
        .select('id, coin_id, locked_usd, locked_coin_qty')
        .maybeSingle();

      if (!cancelled) {
        return json({ ok: false, error: 'order_not_open' }, 404, origin);
      }

      const refundUsd = Number(cancelled.locked_usd) || 0;
      const refundQty = Number(cancelled.locked_coin_qty) || 0;
      const coinId = String(cancelled.coin_id);

      const refund = await applyP2PSaveMutation(userId, {
        balanceDelta: refundUsd,
        coinDeltas: refundQty > 0 ? { [coinId]: refundQty } : {},
      });

      await db.from('p2p_settlements').insert({
        user_id: userId,
        order_id: orderId,
        balance_delta: refundUsd,
        coin_id: refundQty > 0 ? coinId : null,
        coin_delta: refundQty,
        deals_count_delta: 0,
        reason: `Отмена ордера #${orderId}`,
        claimed_at: nowIso,
      });

      return json(
        {
          ok: true,
          orderId,
          adminRevision: refund.ok ? refund.adminRevision : undefined,
          balanceDelta: refund.ok ? refund.appliedBalanceDelta : 0,
          coinDeltas: refund.ok ? refund.appliedCoinDeltas : {},
          seasonP2pProfit: refund.ok ? refund.seasonP2pProfit : undefined,
        },
        200,
        origin
      );
    }

    if (action === 'p2p/orders/take' && request.method === 'POST') {
      const body = await readBody(request, 4_000);
      const orderId = Number(body?.orderId);
      if (!Number.isSafeInteger(orderId) || orderId <= 0) {
        return json({ ok: false, error: 'invalid_order_id' }, 400, origin);
      }

      const todayKey = getP2PUtcDateKey();
      const [{ data: takerPlayer }, { data: candidateOrder }] = await Promise.all([
        db
          .from('players')
          .select(
            'user_id, display_name, username, is_banned, p2p_trust_score, p2p_rated_deals, p2p_scam_strikes, p2p_prev_season_rating, p2p_deals_today, p2p_deals_date'
          )
          .eq('user_id', userId)
          .maybeSingle(),
        db
          .from('p2p_orders')
          .select('id, maker_user_id, side, coin_id, qty, rate, usd_total, method, status')
          .eq('id', orderId)
          .maybeSingle(),
      ]);

      if (takerPlayer?.is_banned) return json({ ok: false, error: 'account_banned' }, 403, origin);
      if (!candidateOrder || candidateOrder.status !== 'open') {
        return json({ ok: false, error: 'order_unavailable' }, 404, origin);
      }
      if (Number(candidateOrder.maker_user_id) === userId) {
        return json({ ok: false, error: 'cannot_take_own_order' }, 400, origin);
      }

      const makerUserId = Number(candidateOrder.maker_user_id);
      const { data: makerPlayer } = await db
        .from('players')
        .select(
          'display_name, username, updated_at, p2p_trust_score, p2p_rated_deals, p2p_scam_strikes, p2p_prev_season_rating, p2p_auto_sleep_min, p2p_manual_offline'
        )
        .eq('user_id', makerUserId)
        .maybeSingle();

      const nowMs = Date.now();
      const makerUpdMs = makerPlayer?.updated_at ? Date.parse(String(makerPlayer.updated_at)) : 0;
      if (
        isP2PMakerSleeping(
          makerUpdMs,
          sanitizeP2PAutoSleepMin(makerPlayer?.p2p_auto_sleep_min),
          Boolean(makerPlayer?.p2p_manual_offline),
          nowMs
        )
      ) {
        return json({ ok: false, error: 'maker_sleeping' }, 400, origin);
      }

      const takerTrust = {
        ratingPct:
          takerPlayer?.p2p_trust_score === null || takerPlayer?.p2p_trust_score === undefined
            ? null
            : Number(takerPlayer.p2p_trust_score),
        ratedDeals: Math.max(0, Math.floor(Number(takerPlayer?.p2p_rated_deals) || 0)),
        scamStrikes: Math.max(0, Math.floor(Number(takerPlayer?.p2p_scam_strikes) || 0)),
        prevSeasonRatingPct:
          takerPlayer?.p2p_prev_season_rating === null || takerPlayer?.p2p_prev_season_rating === undefined
            ? null
            : Number(takerPlayer.p2p_prev_season_rating),
      };
      const takerProfile = getServerP2PTrustProfile(takerTrust);
      const takerDealsToday = getPlayerDealsToday(takerPlayer, todayKey);

      if (takerDealsToday >= takerProfile.maxDealsPerDay) {
        return json({ ok: false, error: 'daily_p2p_limit_reached', limit: takerProfile.maxDealsPerDay }, 400, origin);
      }
      if (Number(candidateOrder.usd_total) > takerProfile.maxDealUsd) {
        return json(
          { ok: false, error: 'deal_limit_exceeded', maxDealUsd: takerProfile.maxDealUsd },
          400,
          origin
        );
      }

      const nowIso = new Date(nowMs).toISOString();
      const { data: lockedOrder } = await db
        .from('p2p_orders')
        .update({ status: 'matched', updated_at: nowIso })
        .eq('id', orderId)
        .eq('status', 'open')
        .neq('maker_user_id', userId)
        .select('id, maker_user_id, side, coin_id, qty, rate, usd_total, method')
        .maybeSingle();

      if (!lockedOrder) {
        return json({ ok: false, error: 'order_already_taken' }, 409, origin);
      }

      const makerProfile = getServerP2PTrustProfile({
        ratingPct:
          makerPlayer?.p2p_trust_score === null || makerPlayer?.p2p_trust_score === undefined
            ? null
            : Number(makerPlayer.p2p_trust_score),
        ratedDeals: Math.max(0, Math.floor(Number(makerPlayer?.p2p_rated_deals) || 0)),
        scamStrikes: Math.max(0, Math.floor(Number(makerPlayer?.p2p_scam_strikes) || 0)),
        prevSeasonRatingPct:
          makerPlayer?.p2p_prev_season_rating === null || makerPlayer?.p2p_prev_season_rating === undefined
            ? null
            : Number(makerPlayer.p2p_prev_season_rating),
      });

      const buyerUserId = lockedOrder.side === 'sell' ? userId : makerUserId;
      const sellerUserId = lockedOrder.side === 'sell' ? makerUserId : userId;
      const expiresAtIso = new Date(nowMs + P2P_DEAL_WINDOW_MS).toISOString();

      const { data: deal, error: dealErr } = await db
        .from('p2p_deals')
        .insert({
          order_id: Number(lockedOrder.id),
          maker_user_id: makerUserId,
          taker_user_id: userId,
          buyer_user_id: buyerUserId,
          seller_user_id: sellerUserId,
          coin_id: String(lockedOrder.coin_id),
          qty: Number(lockedOrder.qty),
          rate: Number(lockedOrder.rate),
          usd_total: Number(lockedOrder.usd_total),
          fee_rate: makerProfile.p2pFeeRate,
          method: String(lockedOrder.method),
          maker_escrow_locked: true,
          taker_escrow_locked: false,
          status: 'active',
          expires_at: expiresAtIso,
        })
        .select('*')
        .single();

      if (dealErr) throw dealErr;

      const takerNick = String(takerPlayer?.display_name || takerPlayer?.username || `Trader#${userId}`);
      await Promise.all([
        bumpPlayerP2PDealsToday(userId, todayKey),
        bumpPlayerP2PDealsToday(makerUserId, todayKey),
        db.from('p2p_deal_messages').insert({
          deal_id: Number(deal.id),
          sender_user_id: userId,
          is_system: true,
          text: `🤝 ${takerNick} взял ордер #${lockedOrder.id} в исполнение. Активы создателя заморожены в эскроу. На перевод даётся 2 часа.`,
        }),
      ]);

      const sideText = lockedOrder.side === 'sell' ? 'продажу' : 'покупку';
      void notifyPlayerViaTelegramBot(
        makerUserId,
        `🤝 Ваш P2P-ордер #${lockedOrder.id} на ${sideText} ${lockedOrder.qty} ${lockedOrder.coin_id} ($${lockedOrder.usd_total}) взяли в исполнение!\n` +
          `Контрагент: ${takerNick}\n` +
          `У контрагента 2 часа на перевод. Зайдите в игру → Рынок → Обмен → Сделки.`
      );

      return json({ ok: true, dealId: Number(deal.id), deal }, 200, origin);
    }

    if (action === 'p2p/deals/messages' && request.method === 'GET') {
      const dealId = Number(url.searchParams.get('dealId') || 0);
      if (!Number.isSafeInteger(dealId) || dealId <= 0) {
        return json({ ok: false, error: 'invalid_deal_id' }, 400, origin);
      }
      const { data: deal } = await db
        .from('p2p_deals')
        .select('id, maker_user_id, taker_user_id, status')
        .eq('id', dealId)
        .maybeSingle();
      if (!deal || (Number(deal.maker_user_id) !== userId && Number(deal.taker_user_id) !== userId)) {
        return json({ ok: false, error: 'forbidden' }, 403, origin);
      }

      const { data: rows } = await db
        .from('p2p_deal_messages')
        .select('id, sender_user_id, is_system, text, created_at')
        .eq('deal_id', dealId)
        .order('id', { ascending: true })
        .limit(80);

      const senderIds = Array.from(new Set((rows || []).map((r) => Number(r.sender_user_id))));
      const { data: senders } = senderIds.length
        ? await db.from('players').select('user_id, display_name, username, avatar').in('user_id', senderIds)
        : { data: [] };
      const sMap = new Map<number, { nick: string; avatar: string }>();
      for (const s of senders || []) {
        sMap.set(Number(s.user_id), {
          nick: String(s.display_name || s.username || `Trader#${s.user_id}`),
          avatar: String(s.avatar || '🥷'),
        });
      }

      return json(
        {
          ok: true,
          dealStatus: deal.status,
          messages: (rows || []).map((r) => {
            const uid = Number(r.sender_user_id);
            const info = sMap.get(uid);
            return {
              id: Number(r.id),
              senderUserId: uid,
              senderNick: info?.nick || `Trader#${uid}`,
              senderAvatar: info?.avatar || '🥷',
              isSelf: uid === userId,
              isSystem: Boolean(r.is_system),
              text: String(r.text),
              createdAt: String(r.created_at),
            };
          }),
        },
        200,
        origin
      );
    }

    if (action === 'p2p/deals/messages' && request.method === 'POST') {
      const body = await readBody(request, 4_000);
      const dealId = Number(body?.dealId);
      const text = typeof body?.text === 'string' ? body.text.trim().slice(0, 240) : '';
      if (!Number.isSafeInteger(dealId) || dealId <= 0 || !text) {
        return json({ ok: false, error: 'invalid_message' }, 400, origin);
      }

      const { data: deal } = await db
        .from('p2p_deals')
        .select('id, maker_user_id, taker_user_id, status')
        .eq('id', dealId)
        .maybeSingle();
      if (!deal || (Number(deal.maker_user_id) !== userId && Number(deal.taker_user_id) !== userId)) {
        return json({ ok: false, error: 'forbidden' }, 403, origin);
      }
      if (!['active', 'paid'].includes(String(deal.status))) {
        return json({ ok: false, error: 'deal_closed' }, 400, origin);
      }

      const { data: inserted, error: msgErr } = await db
        .from('p2p_deal_messages')
        .insert({
          deal_id: dealId,
          sender_user_id: userId,
          is_system: false,
          text,
        })
        .select('id, sender_user_id, is_system, text, created_at')
        .single();
      if (msgErr) throw msgErr;

      return json({ ok: true, message: inserted }, 200, origin);
    }

    if (action === 'p2p/deals/mark-paid' && request.method === 'POST') {
      const body = await readBody(request, 4_000);
      const dealId = Number(body?.dealId);
      const attemptScam = Boolean(body?.attemptScam);
      if (!Number.isSafeInteger(dealId) || dealId <= 0) {
        return json({ ok: false, error: 'invalid_deal_id' }, 400, origin);
      }

      const { data: deal } = await db
        .from('p2p_deals')
        .select('*')
        .eq('id', dealId)
        .maybeSingle();

      if (!deal || Number(deal.taker_user_id) !== userId) {
        return json({ ok: false, error: 'forbidden' }, 403, origin);
      }
      if (deal.status !== 'active') {
        return json({ ok: false, error: 'deal_not_active' }, 400, origin);
      }
      if (Date.parse(String(deal.expires_at)) <= Date.now()) {
        await expireStaleP2PDealsForUser(userId);
        return json({ ok: false, error: 'deal_expired' }, 400, origin);
      }

      const takerIsBuyer = Number(deal.buyer_user_id) === userId;
      let debitRes:
        | {
            ok: true;
            adminRevision: number;
            appliedBalanceDelta: number;
            appliedCoinDeltas: Record<string, number>;
          }
        | { ok: false; error: string };
      let scamCollateral = 0;

      if (!attemptScam) {
        debitRes = await applyP2PSaveMutation(userId, {
          balanceDelta: takerIsBuyer ? -Number(deal.usd_total) : 0,
          coinDeltas: takerIsBuyer ? {} : { [String(deal.coin_id)]: -Number(deal.qty) },
          requireSufficient: true,
        });
        if (!debitRes.ok) {
          return json({ ok: false, error: debitRes.error }, 400, origin);
        }
      } else {
        scamCollateral = Number(
          Math.max(P2P_MIN_SCAM_FINE_USD, Number(deal.usd_total) * P2P_SCAM_FINE_RATE).toFixed(2)
        );
        debitRes = { ok: true, adminRevision: 0, appliedBalanceDelta: 0, appliedCoinDeltas: {} };
      }

      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const nextExpiresIso = new Date(nowMs + P2P_DEAL_WINDOW_MS).toISOString();
      const { data: updated } = await db
        .from('p2p_deals')
        .update({
          status: 'paid',
          taker_escrow_locked: !attemptScam,
          is_scam_attempt: attemptScam,
          scam_collateral_usd: scamCollateral,
          payer_marked_paid_at: nowIso,
          expires_at: nextExpiresIso,
          updated_at: nowIso,
        })
        .eq('id', dealId)
        .eq('status', 'active')
        .select('id');

      if (!updated || updated.length === 0) {
        if (!attemptScam) {
          await applyP2PSaveMutation(userId, {
            balanceDelta: takerIsBuyer ? Number(deal.usd_total) : 0,
            coinDeltas: takerIsBuyer ? {} : { [String(deal.coin_id)]: Number(deal.qty) },
          });
        }
        return json({ ok: false, error: 'deal_already_updated' }, 409, origin);
      }

      await db.from('p2p_deal_messages').insert({
        deal_id: dealId,
        sender_user_id: userId,
        is_system: true,
        text: '💸 Контрагент отметил перевод средств. У создателя ордера 2 часа, чтобы проверить перевод и отпустить эскроу (иначе сделка отменится и средства вернутся обеим сторонам).',
      });

      void notifyPlayerViaTelegramBot(
        Number(deal.maker_user_id),
        `💸 По сделке #${dealId} (${deal.qty} ${deal.coin_id} / $${deal.usd_total}) контрагент отметил перевод!\nУ вас 2 часа, чтобы зайти в игру, проверить перевод и подтвердить отпуск эскроу.`
      );

      return json(
        {
          ok: true,
          dealId,
          adminRevision: debitRes.adminRevision || undefined,
          balanceDelta: debitRes.appliedBalanceDelta,
          coinDeltas: debitRes.appliedCoinDeltas,
          seasonP2pProfit: 'seasonP2pProfit' in debitRes ? debitRes.seasonP2pProfit : undefined,
        },
        200,
        origin
      );
    }

    if (action === 'p2p/deals/release' && request.method === 'POST') {
      const body = await readBody(request, 4_000);
      const dealId = Number(body?.dealId);
      if (!Number.isSafeInteger(dealId) || dealId <= 0) {
        return json({ ok: false, error: 'invalid_deal_id' }, 400, origin);
      }

      const { data: deal } = await db
        .from('p2p_deals')
        .select('*')
        .eq('id', dealId)
        .maybeSingle();

      if (!deal || Number(deal.maker_user_id) !== userId) {
        return json({ ok: false, error: 'forbidden' }, 403, origin);
      }
      if (deal.status !== 'paid') {
        return json({ ok: false, error: 'deal_not_paid' }, 400, origin);
      }

      const nowIso = new Date().toISOString();
      const isScam = Boolean(deal.is_scam_attempt);
      const nextStatus = isScam ? 'completed_scam' : 'completed';

      const { data: transitioned } = await db
        .from('p2p_deals')
        .update({ status: nextStatus, settled_at: nowIso, updated_at: nowIso })
        .eq('id', dealId)
        .eq('status', 'paid')
        .select('id');
      if (!transitioned || transitioned.length === 0) {
        return json({ ok: false, error: 'deal_already_settled' }, 409, origin);
      }

      await db
        .from('p2p_orders')
        .update({ status: 'completed', updated_at: nowIso })
        .eq('id', deal.order_id);

      const makerIsSeller = Number(deal.seller_user_id) === userId;
      const takerUserId = Number(deal.taker_user_id);
      const feeRate = Math.max(0, Math.min(0.1, Number(deal.fee_rate) || 0.015));
      const netUsd = Number((Number(deal.usd_total) * (1 - feeRate)).toFixed(2));
      const netQty = Number((Number(deal.qty) * (1 - feeRate)).toFixed(6));
      const coinId = String(deal.coin_id);

      if (!isScam) {
        const makerMutation = await applyP2PSaveMutation(userId, {
          balanceDelta: makerIsSeller ? netUsd : 0,
          coinDeltas: makerIsSeller ? {} : { [coinId]: netQty },
          dealsCountDelta: 1,
        });

        await db.from('p2p_settlements').insert([
          {
            user_id: userId,
            deal_id: dealId,
            order_id: Number(deal.order_id),
            balance_delta: makerIsSeller ? netUsd : 0,
            coin_id: makerIsSeller ? null : coinId,
            coin_delta: makerIsSeller ? 0 : netQty,
            deals_count_delta: 1,
            reason: `Сделка #${dealId} завершена`,
            claimed_at: nowIso,
          },
          {
            user_id: takerUserId,
            deal_id: dealId,
            order_id: Number(deal.order_id),
            balance_delta: makerIsSeller ? 0 : netUsd,
            coin_id: makerIsSeller ? coinId : null,
            coin_delta: makerIsSeller ? netQty : 0,
            deals_count_delta: 1,
            reason: `Сделка #${dealId} завершена`,
          },
        ]);

        await db.from('p2p_deal_messages').insert({
          deal_id: dealId,
          sender_user_id: userId,
          is_system: true,
          text: '✅ Эскроу отпущен! Активы зачислены обеим сторонам, сезонный рейтинг обновлён. Можно оставить письменный отзыв 👍/👎.',
        });

        await Promise.all([
          recomputePlayerP2PTrust(userId),
          recomputePlayerP2PTrust(takerUserId),
        ]);

        void notifyPlayerViaTelegramBot(
          takerUserId,
          `✅ P2P-сделка #${dealId} завершена! Ваша часть (${makerIsSeller ? `${netQty} ${coinId}` : `$${netUsd}`}) зачислена. Сезонный рейтинг обновлён.`
        );

        return json(
          {
            ok: true,
            status: 'completed',
            scammed: false,
            adminRevision: makerMutation.ok ? makerMutation.adminRevision : undefined,
            balanceDelta: makerMutation.ok ? makerMutation.appliedBalanceDelta : 0,
            coinDeltas: makerMutation.ok ? makerMutation.appliedCoinDeltas : {},
            seasonP2pProfit: makerMutation.ok ? makerMutation.seasonP2pProfit : undefined,
            dealsCountDelta: 1,
          },
          200,
          origin
        );
      }

      await db.from('p2p_settlements').insert({
        user_id: takerUserId,
        deal_id: dealId,
        order_id: Number(deal.order_id),
        balance_delta: makerIsSeller ? 0 : Number(deal.usd_total),
        coin_id: makerIsSeller ? coinId : null,
        coin_delta: makerIsSeller ? Number(deal.qty) : 0,
        deals_count_delta: 1,
        reason: `Сделка #${dealId} (скам — записан страйк доверия)`,
      });

      await recomputePlayerP2PTrust(takerUserId);

      await db.from('p2p_deal_messages').insert({
        deal_id: dealId,
        sender_user_id: userId,
        is_system: true,
        text: '🚨 КИДОК! Перевод оказался фейком — вы отпустили эскроу без проверки. Нарушителю выдан сезонный страйк (-15% к рейтингу)!',
      });

      void notifyPlayerViaTelegramBot(
        takerUserId,
        `🚨 По сделке #${dealId} вам выдан страйк за фейк-перевод! Ваш сезонный рейтинг доверия P2P снижен.`
      );

      return json(
        {
          ok: true,
          status: 'completed_scam',
          scammed: true,
          balanceDelta: 0,
          coinDeltas: {},
        },
        200,
        origin
      );
    }

    if (action === 'p2p/deals/dispute' && request.method === 'POST') {
      const body = await readBody(request, 4_000);
      const dealId = Number(body?.dealId);
      if (!Number.isSafeInteger(dealId) || dealId <= 0) {
        return json({ ok: false, error: 'invalid_deal_id' }, 400, origin);
      }

      const { data: deal } = await db
        .from('p2p_deals')
        .select('*')
        .eq('id', dealId)
        .maybeSingle();

      if (!deal || (Number(deal.maker_user_id) !== userId && Number(deal.taker_user_id) !== userId)) {
        return json({ ok: false, error: 'forbidden' }, 403, origin);
      }

      // Expired deal refund (works for BOTH Stage 1 'active' and Stage 2 'paid')
      if (deal.status === 'active') {
        if (Date.parse(String(deal.expires_at)) > Date.now()) {
          return json({ ok: false, error: 'deal_not_expired_yet' }, 400, origin);
        }
        await expireStaleP2PDealsForUser(userId);
        return json({ ok: true, status: 'expired' }, 200, origin);
      }

      if (deal.status === 'paid' && Date.parse(String(deal.expires_at)) <= Date.now()) {
        await expireStaleP2PDealsForUser(userId);
        return json({ ok: true, status: 'expired' }, 200, origin);
      }

      if (deal.status !== 'paid' || Number(deal.maker_user_id) !== userId) {
        return json({ ok: false, error: 'dispute_not_allowed' }, 400, origin);
      }

      if (!deal.is_scam_attempt) {
        await db.from('p2p_deal_messages').insert({
          deal_id: dealId,
          sender_user_id: userId,
          is_system: true,
          text: '✅ Проверка сервера пройдена: активы контрагента реально заморожены в эскроу! Сделка честная — можно безопасно подтвердить отпуск.',
        });
        return json({ ok: true, verifiedHonest: true, status: 'paid' }, 200, origin);
      }

      const nowIso = new Date().toISOString();
      const { data: transitioned } = await db
        .from('p2p_deals')
        .update({ status: 'disputed_scam_caught', settled_at: nowIso, updated_at: nowIso })
        .eq('id', dealId)
        .eq('status', 'paid')
        .select('id');
      if (!transitioned || transitioned.length === 0) {
        return json({ ok: false, error: 'deal_already_settled' }, 409, origin);
      }

      await db
        .from('p2p_orders')
        .update({ status: 'cancelled', updated_at: nowIso })
        .eq('id', deal.order_id);

      const makerIsBuyer = Number(deal.buyer_user_id) === userId;
      const takerUserId = Number(deal.taker_user_id);
      const fineUsd = Math.max(P2P_MIN_SCAM_FINE_USD, Number(deal.scam_collateral_usd) || P2P_MIN_SCAM_FINE_USD);
      const rewardUsd = Number((fineUsd * 0.5).toFixed(2));
      const coinId = String(deal.coin_id);

      const makerRefund = await applyP2PSaveMutation(userId, {
        balanceDelta: (makerIsBuyer ? Number(deal.usd_total) : 0) + rewardUsd,
        coinDeltas: makerIsBuyer ? {} : { [coinId]: Number(deal.qty) },
      });

      await db.from('p2p_settlements').insert([
        {
          user_id: userId,
          deal_id: dealId,
          order_id: Number(deal.order_id),
          balance_delta: (makerIsBuyer ? Number(deal.usd_total) : 0) + rewardUsd,
          coin_id: makerIsBuyer ? null : coinId,
          coin_delta: makerIsBuyer ? 0 : Number(deal.qty),
          deals_count_delta: 0,
          reason: `Кидала пойман по сделке #${dealId} (+$${rewardUsd} компенсация)`,
          claimed_at: nowIso,
        },
        {
          user_id: takerUserId,
          deal_id: dealId,
          order_id: Number(deal.order_id),
          balance_delta: -fineUsd,
          coin_id: null,
          coin_delta: 0,
          deals_count_delta: 0,
          reason: `Штраф за попытку кидка по сделке #${dealId}`,
        },
      ]);

      await db.from('p2p_reviews').upsert(
        {
          deal_id: dealId,
          reviewer_user_id: userId,
          target_user_id: takerUserId,
          rating: 1,
          is_scam_flag: true,
          weight: 1,
          comment: 'Попытка фейк-перевода (выявлено сервером)',
          verified_outcome: 'disputed_scam_caught',
        },
        { onConflict: 'deal_id,reviewer_user_id', ignoreDuplicates: true }
      );
      await recomputePlayerP2PTrust(takerUserId);

      await db.from('p2p_deal_messages').insert({
        deal_id: dealId,
        sender_user_id: userId,
        is_system: true,
        text: `🛡️ СКАМ ВЫЯВЛЕН! Эскроу возвращён создателю ордера + компенсация $${rewardUsd}. Кидала оштрафован на $${fineUsd} и получил сезонный страйк.`,
      });

      void notifyPlayerViaTelegramBot(
        takerUserId,
        `🛡️ Ваша попытка кидка по сделке #${dealId} раскрыта! Штраф -$${fineUsd} и сезонный страйк доверия.`
      );

      return json(
        {
          ok: true,
          status: 'disputed_scam_caught',
          scamCaught: true,
          rewardUsd,
          adminRevision: makerRefund.ok ? makerRefund.adminRevision : undefined,
          balanceDelta: makerRefund.ok ? makerRefund.appliedBalanceDelta : 0,
          coinDeltas: makerRefund.ok ? makerRefund.appliedCoinDeltas : {},
          seasonP2pProfit: makerRefund.ok ? makerRefund.seasonP2pProfit : undefined,
        },
        200,
        origin
      );
    }

    if (action === 'p2p/reviews/submit' && request.method === 'POST') {
      const body = await readBody(request, 4_000);
      const dealId = Number(body?.dealId);
      const sentimentRaw = typeof body?.sentiment === 'string' ? body.sentiment.trim().toLowerCase() : '';
      const rawRating = Math.round(Number(body?.rating) || 0);
      const isLike =
        sentimentRaw === 'like'
          ? true
          : sentimentRaw === 'dislike'
            ? false
            : rawRating >= 4
              ? true
              : rawRating >= 1 && rawRating <= 3
                ? false
                : null;
      const comment = typeof body?.comment === 'string' ? body.comment.trim().slice(0, 120) : '';
      if (!Number.isSafeInteger(dealId) || dealId <= 0 || isLike === null) {
        return json({ ok: false, error: 'invalid_review' }, 400, origin);
      }

      const { data: deal } = await db
        .from('p2p_deals')
        .select('id, maker_user_id, taker_user_id, status, expired_fault')
        .eq('id', dealId)
        .maybeSingle();

      if (!deal || (Number(deal.maker_user_id) !== userId && Number(deal.taker_user_id) !== userId)) {
        return json({ ok: false, error: 'forbidden' }, 403, origin);
      }

      const makerId = Number(deal.maker_user_id);
      const takerId = Number(deal.taker_user_id);
      const targetUserId = userId === makerId ? takerId : makerId;
      const st = String(deal.status);

      let verifiedOutcome = 'completed_honest';
      let isScamFlag = false;

      if (st === 'completed') {
        verifiedOutcome = 'completed_honest';
      } else if (st === 'expired') {
        const fault = deal.expired_fault === 'maker' ? 'maker' : 'taker';
        if ((fault === 'taker' && userId !== makerId) || (fault === 'maker' && userId !== takerId)) {
          return json({ ok: false, error: 'cannot_review_own_timeout' }, 400, origin);
        }
        verifiedOutcome = 'expired_ghost';
      } else if (st === 'completed_scam' || st === 'disputed_scam_caught') {
        if (userId !== makerId) {
          return json({ ok: false, error: 'scammer_cannot_review_victim' }, 400, origin);
        }
        verifiedOutcome = st;
        isScamFlag = true;
      } else {
        return json({ ok: false, error: 'deal_not_finished' }, 400, origin);
      }

      const storedRating = isLike ? 5 : 1;

      const { error: revErr } = await db.from('p2p_reviews').insert({
        deal_id: dealId,
        reviewer_user_id: userId,
        target_user_id: targetUserId,
        rating: storedRating,
        is_scam_flag: isScamFlag,
        weight: 1,
        comment,
        verified_outcome: verifiedOutcome,
      });

      if (revErr) {
        if (revErr.code === '23505') {
          return json({ ok: false, error: 'already_reviewed' }, 409, origin);
        }
        throw revErr;
      }

      const targetTrust = await recomputePlayerP2PTrust(targetUserId);
      return json(
        {
          ok: true,
          targetUserId,
          sentiment: isLike ? 'like' : 'dislike',
          targetTrust,
        },
        200,
        origin
      );
    }

    if (action === 'p2p/settlements/claim' && request.method === 'POST') {
      const { data: rows } = await db
        .from('p2p_settlements')
        .select('id, balance_delta, coin_id, coin_delta, deals_count_delta, reason')
        .eq('user_id', userId)
        .is('claimed_at', null)
        .order('id', { ascending: true })
        .limit(50);

      if (!rows || rows.length === 0) {
        return json({ ok: true, claimedCount: 0, balanceDelta: 0, coinDeltas: {}, dealsCountDelta: 0 }, 200, origin);
      }

      const nowIso = new Date().toISOString();
      const ids = rows.map((r) => Number(r.id));
      const { data: claimed } = await db
        .from('p2p_settlements')
        .update({ claimed_at: nowIso })
        .in('id', ids)
        .eq('user_id', userId)
        .is('claimed_at', null)
        .select('id, balance_delta, coin_id, coin_delta, deals_count_delta, reason');

      if (!claimed || claimed.length === 0) {
        return json({ ok: true, claimedCount: 0, balanceDelta: 0, coinDeltas: {}, dealsCountDelta: 0 }, 200, origin);
      }

      let totalBal = 0;
      let totalDeals = 0;
      const coinDeltas: Record<string, number> = {};
      const reasons: string[] = [];

      for (const r of claimed) {
        totalBal += Number(r.balance_delta) || 0;
        totalDeals += Math.max(0, Math.floor(Number(r.deals_count_delta) || 0));
        if (typeof r.coin_id === 'string' && AC_VALID_COIN_SET.has(r.coin_id) && Number(r.coin_delta)) {
          coinDeltas[r.coin_id] = Number(((coinDeltas[r.coin_id] || 0) + Number(r.coin_delta)).toFixed(6));
        }
        if (typeof r.reason === 'string' && r.reason) reasons.push(r.reason);
      }

      const mutation = await applyP2PSaveMutation(userId, {
        balanceDelta: Number(totalBal.toFixed(2)),
        coinDeltas,
        dealsCountDelta: totalDeals,
      });

      return json(
        {
          ok: true,
          claimedCount: claimed.length,
          adminRevision: mutation.ok ? mutation.adminRevision : undefined,
          balanceDelta: mutation.ok ? mutation.appliedBalanceDelta : 0,
          coinDeltas: mutation.ok ? mutation.appliedCoinDeltas : {},
          seasonP2pProfit: mutation.ok ? mutation.seasonP2pProfit : undefined,
          dealsCountDelta: totalDeals,
          reasons,
        },
        200,
        origin
      );
    }

    // ─── Shared Minigame Cash Helpers (Mafia & Battleship $0/$5/$25 stakes) ───
    const efMinigameCashSnap = async (targetUserId: number): Promise<{ balance: number; adminRevision: number }> => {
      const [{ data: saveRow }, { data: playerRow }] = await Promise.all([
        db.from('saves').select('state').eq('user_id', targetUserId).maybeSingle(),
        db.from('players').select('balance').eq('user_id', targetUserId).maybeSingle(),
      ]);
      const st =
        saveRow?.state && typeof saveRow.state === 'object' && !Array.isArray(saveRow.state)
          ? (saveRow.state as Record<string, unknown>)
          : null;
      if (st && Number.isFinite(Number(st.balance))) {
        return {
          balance: Math.max(0, Number(st.balance) || 0),
          adminRevision: Math.max(0, Math.floor(Number(st.adminRevision) || 0)),
        };
      }
      return { balance: Math.max(0, Number(playerRow?.balance ?? 100) || 0), adminRevision: 0 };
    };

    const efApplyMinigameCashMutation = async (
      targetUserId: number,
      balanceDelta: number,
      requireSufficient = false
    ): Promise<{ ok: true; balance: number; adminRevision: number } | { ok: false; error: string }> => {
      const [{ data: saveRow }, { data: playerRow }] = await Promise.all([
        db.from('saves').select('state, coins').eq('user_id', targetUserId).maybeSingle(),
        db.from('players').select('balance').eq('user_id', targetUserId).maybeSingle(),
      ]);
      const stateObj: Record<string, unknown> =
        saveRow?.state && typeof saveRow.state === 'object' && !Array.isArray(saveRow.state)
          ? { ...(saveRow.state as Record<string, unknown>) }
          : { balance: Number(playerRow?.balance ?? 100), holdings: {} };
      const fallbackBal = Number.isFinite(Number(stateObj.balance))
        ? Number(stateObj.balance)
        : Number(playerRow?.balance ?? 100);
      const prevBal = Math.max(0, fallbackBal);
      if (requireSufficient && balanceDelta < 0 && prevBal + balanceDelta < -0.005) {
        return { ok: false, error: 'insufficient_balance' };
      }
      const nextBal = Math.max(0, Number((prevBal + balanceDelta).toFixed(2)));
      const nextAdminRev = Math.max(0, Math.floor(Number(stateObj.adminRevision) || 0)) + 1;
      const nextSaveSeq = Math.max(0, Math.floor(Number(stateObj.saveSeq) || 0)) + 1;
      const nextState: Record<string, unknown> = {
        ...stateObj,
        balance: nextBal,
        adminRevision: nextAdminRev,
        saveSeq: nextSaveSeq,
      };
      const nowIso = new Date().toISOString();
      const { error: upsertErr } = await db.from('saves').upsert(
        {
          user_id: targetUserId,
          state: nextState,
          coins: Array.isArray(saveRow?.coins) ? saveRow.coins : [],
          updated_at: nowIso,
        },
        { onConflict: 'user_id' }
      );
      if (upsertErr) return { ok: false, error: 'save_update_failed' };
      await db.from('players').update({ balance: nextBal, updated_at: nowIso }).eq('user_id', targetUserId);
      return { ok: true, balance: nextBal, adminRevision: nextAdminRev };
    };

    // ─── Crypto Mafia Multiplayer Rooms (self-contained Edge Function routes) ───
    if (action.startsWith('mafia/')) {
      type EfMafiaRole = 'citizen' | 'scammer' | 'don' | 'sheriff' | 'doctor' | 'blocker';
      type EfMafiaPhase = 'lobby' | 'role_reveal' | 'night' | 'day_discuss' | 'day_vote' | 'finished';
      type EfMafiaChannel = 'public' | 'mafia' | 'ghost' | 'system';

      const EF_MAFIA_MIN = 5;
      const EF_MAFIA_MAX = 10;
      const EF_MAFIA_REVEAL_SEC = 10;
      const EF_MAFIA_VOTE_SEC = 25;
      const EF_MAFIA_ROLE_SHORT: Record<EfMafiaRole, { icon: string; ru: string; en: string; night: boolean }> = {
        citizen: { icon: '🐹', ru: 'Мирный', en: 'Town', night: false },
        scammer: { icon: '🎭', ru: 'Скамер', en: 'Scammer', night: true },
        don: { icon: '🐋', ru: 'Кит-Дон', en: 'Whale Don', night: true },
        sheriff: { icon: '🕵️', ru: 'Хакер', en: 'Hacker', night: true },
        doctor: { icon: '🛡️', ru: 'Админ', en: 'Doctor', night: true },
        blocker: { icon: '⚡', ru: 'ДДоСер', en: 'Blocker', night: true },
      };

      const efIsMafiaRole = (r: string | null | undefined): boolean => r === 'scammer' || r === 'don';

      const efSanitizeCode = (raw: unknown): string =>
        typeof raw === 'string' ? raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8) : '';

      const efSanitizeTitle = (raw: unknown): string =>
        typeof raw === 'string'
          ? raw.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 36)
          : '';

      const efSanitizeChat = (raw: unknown): string =>
        typeof raw === 'string'
          ? raw.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 280)
          : '';

      const efNormalizeConfig = (raw: unknown) => {
        const rec = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
        const dRaw = Number(rec.discussSec);
        const nRaw = Number(rec.nightSec);
        const feeRaw = Number(rec.entryFeeUsd);
        return {
          discussSec: [45, 60, 90].includes(dRaw) ? dRaw : 60,
          nightSec: [25, 30, 35].includes(nRaw) ? nRaw : 30,
          revealRoleOnDeath: rec.revealRoleOnDeath === false ? false : true,
          entryFeeUsd: [0, 5, 25].includes(feeRaw) ? feeRaw : 0,
        };
      };

      const efEmptyGameState = () => ({
        nightActions: { mafiaVotes: {} as Record<string, number>, doctorTarget: undefined as number | undefined, sheriffTarget: undefined as number | undefined, blockerTarget: undefined as number | undefined },
        lastDoctorTarget: null as number | null,
        lastBlockerTarget: null as number | null,
        sheriffChecks: [] as Array<{ round: number; targetUserId: number; targetNick: string; isScammer: boolean; blocked?: boolean }>,
        readyToVoteIds: [] as number[],
        lastSummaryRu: '',
        lastSummaryEn: '',
        eliminatedLastRoundId: null as number | null,
        history: [] as Array<{ round: number; phase: 'night' | 'day_vote'; ru: string; en: string }>,
        potUsd: 0,
        payoutSettled: false,
      });

      const efNormalizeGameState = (raw: unknown) => {
        const base = efEmptyGameState();
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base;
        const rec = raw as Record<string, unknown>;
        const na = rec.nightActions && typeof rec.nightActions === 'object' ? (rec.nightActions as Record<string, unknown>) : {};
        const rawVotes = na.mafiaVotes && typeof na.mafiaVotes === 'object' ? (na.mafiaVotes as Record<string, unknown>) : {};
        const mafiaVotes: Record<string, number> = {};
        for (const [k, v] of Object.entries(rawVotes)) {
          const n = Number(v);
          if (Number.isSafeInteger(n) && n > 0) mafiaVotes[k] = n;
        }
        return {
          nightActions: {
            mafiaVotes,
            doctorTarget: Number.isSafeInteger(Number(na.doctorTarget)) && Number(na.doctorTarget) > 0 ? Number(na.doctorTarget) : undefined,
            sheriffTarget: Number.isSafeInteger(Number(na.sheriffTarget)) && Number(na.sheriffTarget) > 0 ? Number(na.sheriffTarget) : undefined,
            blockerTarget: Number.isSafeInteger(Number(na.blockerTarget)) && Number(na.blockerTarget) > 0 ? Number(na.blockerTarget) : undefined,
          },
          lastDoctorTarget: Number.isSafeInteger(Number(rec.lastDoctorTarget)) && Number(rec.lastDoctorTarget) > 0 ? Number(rec.lastDoctorTarget) : null,
          lastBlockerTarget: Number.isSafeInteger(Number(rec.lastBlockerTarget)) && Number(rec.lastBlockerTarget) > 0 ? Number(rec.lastBlockerTarget) : null,
          sheriffChecks: Array.isArray(rec.sheriffChecks) ? (rec.sheriffChecks as typeof base.sheriffChecks).slice(-15) : [],
          readyToVoteIds: Array.isArray(rec.readyToVoteIds)
            ? Array.from(new Set(rec.readyToVoteIds.map((x) => Number(x)).filter((n) => Number.isSafeInteger(n) && n > 0)))
            : [],
          lastSummaryRu: typeof rec.lastSummaryRu === 'string' ? rec.lastSummaryRu.slice(0, 320) : '',
          lastSummaryEn: typeof rec.lastSummaryEn === 'string' ? rec.lastSummaryEn.slice(0, 320) : '',
          eliminatedLastRoundId:
            Number.isSafeInteger(Number(rec.eliminatedLastRoundId)) && Number(rec.eliminatedLastRoundId) > 0
              ? Number(rec.eliminatedLastRoundId)
              : null,
          history: Array.isArray(rec.history) ? (rec.history as typeof base.history).slice(-24) : [],
          potUsd: Math.max(0, Math.floor(Number(rec.potUsd) || 0)),
          payoutSettled: Boolean(rec.payoutSettled),
        };
      };

      const efHashRoomPassword = async (password: string): Promise<string> => {
        const clean = password.trim().slice(0, 24);
        if (!clean) return '';
        const saltBytes = new Uint8Array(12);
        crypto.getRandomValues(saltBytes);
        const saltHex = Array.from(saltBytes).map((b) => b.toString(16).padStart(2, '0')).join('');
        const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`mafia_pw:${saltHex}:${clean}`));
        const hashHex = Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
        return `${saltHex}:${hashHex}`;
      };

      const efVerifyRoomPassword = async (password: string, storedHash: string): Promise<boolean> => {
        if (!storedHash) return true;
        const parts = storedHash.split(':');
        if (parts.length !== 2) return false;
        const [saltHex, expectedHex] = parts;
        const clean = (password || '').trim().slice(0, 24);
        if (!clean) return false;
        const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`mafia_pw:${saltHex}:${clean}`));
        const actualHex = Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
        if (actualHex.length !== expectedHex.length) return false;
        let diff = 0;
        for (let i = 0; i < actualHex.length; i++) diff |= actualHex.charCodeAt(i) ^ expectedHex.charCodeAt(i);
        return diff === 0;
      };

      const efGenerateRoomCode = (): string => {
        const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
        const buf = new Uint8Array(6);
        crypto.getRandomValues(buf);
        let out = '';
        for (let i = 0; i < 6; i++) out += alphabet[buf[i] % alphabet.length];
        return out;
      };

      const efBuildAndShuffleRoles = (count: number): EfMafiaRole[] => {
        const n = Math.max(EF_MAFIA_MIN, Math.min(EF_MAFIA_MAX, count));
        const pool: EfMafiaRole[] = [];
        if (n <= 6) pool.push('scammer', 'sheriff', 'doctor');
        else if (n === 7) pool.push('don', 'scammer', 'sheriff', 'doctor');
        else if (n <= 9) pool.push('don', 'scammer', 'sheriff', 'doctor', 'blocker');
        else pool.push('don', 'scammer', 'scammer', 'sheriff', 'doctor', 'blocker');
        while (pool.length < n) pool.push('citizen');
        for (let i = pool.length - 1; i > 0; i--) {
          const buf = new Uint32Array(1);
          crypto.getRandomValues(buf);
          const j = Math.floor((buf[0] / 0x1_0000_0000) * (i + 1));
          const tmp = pool[i];
          pool[i] = pool[j];
          pool[j] = tmp;
        }
        return pool;
      };

      const efEvaluateWinner = (players: Array<{ alive: boolean; role: string }>): '' | 'town' | 'mafia' => {
        let aliveMafia = 0;
        let aliveTown = 0;
        for (const p of players) {
          if (!p.alive) continue;
          if (efIsMafiaRole(p.role)) aliveMafia += 1;
          else aliveTown += 1;
        }
        if (aliveMafia === 0) return 'town';
        if (aliveMafia >= aliveTown) return 'mafia';
        return '';
      };

      const efLoadPlayers = async (roomId: number) => {
        const { data } = await db
          .from('mafia_room_players')
          .select('user_id, seat, nick, avatar, is_ready, alive, role, voted_for_user_id, last_seen_at')
          .eq('room_id', roomId)
          .order('seat', { ascending: true });
        return (data || []).map((r) => ({
          userId: Number(r.user_id),
          seat: Number(r.seat) || 1,
          nick: String(r.nick || 'CryptoBum'),
          avatar: String(r.avatar || '👤'),
          isReady: Boolean(r.is_ready),
          alive: Boolean(r.alive),
          role: String(r.role || '') as EfMafiaRole | '',
          votedForUserId: r.voted_for_user_id === null || r.voted_for_user_id === undefined ? null : Number(r.voted_for_user_id),
          lastSeenAt: String(r.last_seen_at || new Date().toISOString()),
        }));
      };

      const efLoadMessages = async (roomId: number) => {
        const { data } = await db
          .from('mafia_messages')
          .select('id, channel, user_id, sender_name, avatar, text, created_at')
          .eq('room_id', roomId)
          .order('id', { ascending: false })
          .limit(120);
        return (data || [])
          .map((r) => ({
            id: Number(r.id),
            channel: String(r.channel) as EfMafiaChannel,
            userId: r.user_id === null || r.user_id === undefined ? null : Number(r.user_id),
            senderName: String(r.sender_name || 'Система'),
            avatar: String(r.avatar || '🎭'),
            text: String(r.text || ''),
            createdAt: String(r.created_at || new Date().toISOString()),
          }))
          .reverse();
      };

      const efPushSystemMsg = async (roomId: number, text: string) => {
        await db.from('mafia_messages').insert({
          room_id: roomId,
          channel: 'system',
          user_id: null,
          sender_name: 'Ведущий',
          avatar: '🎭',
          text: text.slice(0, 320),
        });
      };

      const efLoadIdentity = async (uid: number) => {
        const { data } = await db
          .from('players')
          .select('display_name, avatar')
          .eq('user_id', uid)
          .maybeSingle();
        return {
          nick: String(data?.display_name || 'CryptoBum').slice(0, 24),
          avatar: String(data?.avatar || '👤').slice(0, 32),
        };
      };

      const efLeaveAllRooms = async (uid: number, exceptRoomId?: number) => {
        const { data: seats } = await db
          .from('mafia_room_players')
          .select('room_id')
          .eq('user_id', uid);
        for (const s of seats || []) {
          const rid = Number(s.room_id);
          if (exceptRoomId && rid === exceptRoomId) continue;
          const { data: rm } = await db
            .from('mafia_rooms')
            .select('id, host_user_id, status, game_state')
            .eq('id', rid)
            .maybeSingle();
          await db.from('mafia_room_players').delete().eq('room_id', rid).eq('user_id', uid);
          if (!rm) continue;
          const rem = await efLoadPlayers(rid);
          if (rem.length === 0) {
            await db.from('mafia_rooms').delete().eq('id', rid);
          } else {
            if (Number(rm.host_user_id) === uid) {
              await db.from('mafia_rooms').update({ host_user_id: rem[0].userId, updated_at: new Date().toISOString() }).eq('id', rid);
            }
            if (rm.status !== 'lobby' && rm.status !== 'finished') {
              const winner = efEvaluateWinner(rem);
              if (winner) {
                const gs = efNormalizeGameState(rm.game_state);
                const potUsd = Math.max(0, Math.floor(Number(gs.potUsd) || 0));
                const shouldSettle = potUsd > 0 && !gs.payoutSettled;
                const nextGs = shouldSettle ? { ...gs, payoutSettled: true } : gs;
                const { data: claimed } = await db
                  .from('mafia_rooms')
                  .update({ status: 'finished', winner, phase_ends_at: null, game_state: nextGs, updated_at: new Date().toISOString() })
                  .eq('id', rid)
                  .neq('status', 'finished')
                  .select('id')
                  .maybeSingle();
                if (claimed) {
                  await efPushSystemMsg(
                    rid,
                    winner === 'town'
                      ? '🏆 Победа Мирных! Последний скамер покинул партию.'
                      : '🎭 Победа Скамеров! Мафия получила численное преимущество.'
                  );
                  if (shouldSettle) {
                    const winners = rem.filter((p) => {
                      const isMaf = efIsMafiaRole(p.role);
                      return (winner === 'mafia' && isMaf) || (winner === 'town' && !isMaf);
                    });
                    const share = winners.length > 0 ? Math.floor(potUsd / winners.length) : 0;
                    if (share > 0) {
                      for (const w of winners) {
                        await efApplyMinigameCashMutation(w.userId, share, false);
                      }
                      await efPushSystemMsg(
                        rid,
                        `💰 Призовой банк $${potUsd} разделён между победителями (+$${share} каждому)!`
                      );
                    }
                  }
                }
              }
            }
          }
        }
      };

      const efAdvanceIfNeeded = async (roomId: number) => {
        const { data: roomRow } = await db
          .from('mafia_rooms')
          .select('*')
          .eq('id', roomId)
          .maybeSingle();
        let room = roomRow;
        if (!room || room.status === 'lobby' || room.status === 'finished') return room;

        const nowMs = Date.now();
        const endsMs = room.phase_ends_at ? Date.parse(String(room.phase_ends_at)) : 0;
        const players = await efLoadPlayers(roomId);
        const config = efNormalizeConfig(room.config);
        const gs = efNormalizeGameState(room.game_state);

        if (room.status === 'role_reveal') {
          if (endsMs && nowMs < endsMs) return room;
          const nextEnds = new Date(nowMs + config.nightSec * 1000).toISOString();
          const { data: upd } = await db
            .from('mafia_rooms')
            .update({ status: 'night', round_num: 1, phase_ends_at: nextEnds, updated_at: new Date(nowMs).toISOString() })
            .eq('id', roomId)
            .eq('status', 'role_reveal')
            .select('*')
            .maybeSingle();
          if (upd) {
            await efPushSystemMsg(roomId, '🌙 Город засыпает — наступает Ночь 1. Скамеры, Хакер, Админ и ДДоСер делают свой выбор.');
            room = upd;
          }
          return room;
        }

        if (room.status === 'night') {
          const alivePlayers = players.filter((p) => p.alive);
          const aliveMafia = alivePlayers.filter((p) => efIsMafiaRole(p.role));
          const allMafiaDone = aliveMafia.every((m) => Number(gs.nightActions.mafiaVotes[String(m.userId)]) > 0);
          const docDone = !alivePlayers.some((p) => p.role === 'doctor') || Boolean(gs.nightActions.doctorTarget);
          const sherDone = !alivePlayers.some((p) => p.role === 'sheriff') || Boolean(gs.nightActions.sheriffTarget);
          const blkDone = !alivePlayers.some((p) => p.role === 'blocker') || Boolean(gs.nightActions.blockerTarget);
          const allActed = allMafiaDone && docDone && sherDone && blkDone;
          const timedOut = !endsMs || nowMs >= endsMs;
          if (!allActed && !timedOut) return room;

          const byId = new Map(players.map((p) => [p.userId, p]));
          const aliveIds = new Set(alivePlayers.map((p) => p.userId));
          const blocker = alivePlayers.find((p) => p.role === 'blocker');
          const blockedId = blocker && gs.nightActions.blockerTarget && aliveIds.has(gs.nightActions.blockerTarget) ? gs.nightActions.blockerTarget : null;
          const doctor = alivePlayers.find((p) => p.role === 'doctor');
          const docBlocked = Boolean(doctor && blockedId === doctor.userId);
          const healedId = doctor && !docBlocked && gs.nightActions.doctorTarget && aliveIds.has(gs.nightActions.doctorTarget) ? gs.nightActions.doctorTarget : null;

          const voteCounts = new Map<number, number>();
          let donChoice: number | null = null;
          for (const m of aliveMafia) {
            if (blockedId === m.userId) continue;
            const tgt = gs.nightActions.mafiaVotes[String(m.userId)];
            if (!tgt || !aliveIds.has(tgt) || efIsMafiaRole(byId.get(tgt)?.role)) continue;
            voteCounts.set(tgt, (voteCounts.get(tgt) || 0) + 1);
            if (m.role === 'don') donChoice = tgt;
          }
          let mafiaTargetId: number | null = null;
          let bestVotes = 0;
          let tiedTargets: number[] = [];
          for (const [tid, cnt] of voteCounts.entries()) {
            if (cnt > bestVotes) { bestVotes = cnt; tiedTargets = [tid]; }
            else if (cnt === bestVotes) tiedTargets.push(tid);
          }
          if (tiedTargets.length === 1) mafiaTargetId = tiedTargets[0];
          else if (tiedTargets.length > 1) mafiaTargetId = donChoice && tiedTargets.includes(donChoice) ? donChoice : tiedTargets[0];

          const sheriff = alivePlayers.find((p) => p.role === 'sheriff');
          const nextChecks = [...gs.sheriffChecks];
          if (sheriff && gs.nightActions.sheriffTarget && aliveIds.has(gs.nightActions.sheriffTarget)) {
            const tp = byId.get(gs.nightActions.sheriffTarget);
            if (tp) {
              nextChecks.push({
                round: Number(room.round_num) || 1,
                targetUserId: tp.userId,
                targetNick: tp.nick,
                isScammer: blockedId === sheriff.userId ? false : tp.role === 'scammer',
                blocked: blockedId === sheriff.userId,
              });
            }
          }

          let killedId: number | null = null;
          let summaryRu = '🌅 Ночь прошла тихо — все кошельки на месте.';
          let summaryEn = '🌅 Quiet night — every wallet stayed intact.';
          if (mafiaTargetId) {
            const victim = byId.get(mafiaTargetId);
            if (healedId === mafiaTargetId) {
              summaryRu = `🛡️ Ночью скамеры атаковали ${victim?.nick || 'игрока'}, но Админ вовремя перехватил взлом! Все живы.`;
              summaryEn = `🛡️ Scammers attacked ${victim?.nick || 'a player'} tonight, but the Admin shielded the wallet! Everyone survived.`;
            } else if (victim) {
              killedId = victim.userId;
              const rm = victim.role ? EF_MAFIA_ROLE_SHORT[victim.role as EfMafiaRole] : null;
              const sufRu = config.revealRoleOnDeath && rm ? ` (${rm.icon} ${rm.ru})` : '';
              const sufEn = config.revealRoleOnDeath && rm ? ` (${rm.icon} ${rm.en})` : '';
              summaryRu = `💀 Ночью у ${victim.nick}${sufRu} угнали сид-фразу — игрок выбыл из партии!`;
              summaryEn = `💀 ${victim.nick}${sufEn} had their seed phrase drained overnight — eliminated!`;
            }
          }

          const nextPlayers = players.map((p) => (killedId && p.userId === killedId ? { ...p, alive: false } : p));
          const winner = efEvaluateWinner(nextPlayers);
          const nextStatus: EfMafiaPhase = winner ? 'finished' : 'day_discuss';
          const nextEnds = winner ? null : new Date(nowMs + config.discussSec * 1000).toISOString();
          const potBeforeNight = Math.max(0, Math.floor(Number(gs.potUsd) || 0));
          const shouldSettleNight = Boolean(
            (winner === 'town' || winner === 'mafia') && potBeforeNight > 0 && !gs.payoutSettled
          );
          const nextGs = {
            nightActions: { mafiaVotes: {} },
            lastDoctorTarget: healedId,
            lastBlockerTarget: blockedId,
            sheriffChecks: nextChecks.slice(-15),
            readyToVoteIds: [],
            lastSummaryRu: summaryRu,
            lastSummaryEn: summaryEn,
            eliminatedLastRoundId: killedId,
            history: [...gs.history, { round: Number(room.round_num) || 1, phase: 'night' as const, ru: summaryRu, en: summaryEn }].slice(-24),
            potUsd: potBeforeNight,
            payoutSettled: shouldSettleNight ? true : Boolean(gs.payoutSettled),
          };

          const { data: upd } = await db
            .from('mafia_rooms')
            .update({ status: nextStatus, phase_ends_at: nextEnds, winner, game_state: nextGs, updated_at: new Date(nowMs).toISOString() })
            .eq('id', roomId)
            .eq('status', 'night')
            .eq('round_num', room.round_num)
            .select('*')
            .maybeSingle();
          if (upd) {
            if (killedId) {
              await db.from('mafia_room_players').update({ alive: false }).eq('room_id', roomId).eq('user_id', killedId);
            }
            await db.from('mafia_room_players').update({ voted_for_user_id: null }).eq('room_id', roomId);
            await efPushSystemMsg(roomId, summaryRu);
            if (winner === 'town') await efPushSystemMsg(roomId, '🏆 Победа Мирных! Все скамеры разоблачены и выгнаны с биржи.');
            else if (winner === 'mafia') await efPushSystemMsg(roomId, '🎭 Победа Скамеров! Мафия захватила контроль над рынком.');
            if (winner === 'town' || winner === 'mafia') {
              await Promise.all(
                nextPlayers.map((p) => {
                  const isMaf = efIsMafiaRole(p.role);
                  const won = (winner === 'mafia' && isMaf) || (winner === 'town' && !isMaf);
                  return efIncrementPlayerMinigameStat(p.userId, 'mafia', won);
                })
              );
              if (shouldSettleNight) {
                const winners = nextPlayers.filter((p) => {
                  const isMaf = efIsMafiaRole(p.role);
                  return (winner === 'mafia' && isMaf) || (winner === 'town' && !isMaf);
                });
                const share = winners.length > 0 ? Math.floor(potBeforeNight / winners.length) : 0;
                if (share > 0) {
                  for (const w of winners) {
                    await efApplyMinigameCashMutation(w.userId, share, false);
                  }
                  await efPushSystemMsg(
                    roomId,
                    `💰 Призовой банк $${potBeforeNight} разделён между победителями (+$${share} каждому)!`
                  );
                }
              }
            }
            room = upd;
          }
          return room;
        }

        if (room.status === 'day_discuss') {
          const alivePlayers = players.filter((p) => p.alive);
          const readyAlive = gs.readyToVoteIds.filter((id) => alivePlayers.some((p) => p.userId === id)).length;
          const majorityReady = alivePlayers.length > 0 && readyAlive > alivePlayers.length / 2;
          const timedOut = !endsMs || nowMs >= endsMs;
          if (!majorityReady && !timedOut) return room;

          const nextEnds = new Date(nowMs + EF_MAFIA_VOTE_SEC * 1000).toISOString();
          const { data: upd } = await db
            .from('mafia_rooms')
            .update({ status: 'day_vote', phase_ends_at: nextEnds, updated_at: new Date(nowMs).toISOString() })
            .eq('id', roomId)
            .eq('status', 'day_discuss')
            .eq('round_num', room.round_num)
            .select('*')
            .maybeSingle();
          if (upd) {
            await db.from('mafia_room_players').update({ voted_for_user_id: null }).eq('room_id', roomId);
            await efPushSystemMsg(roomId, `🗳️ День ${room.round_num}: время голосования! Выберите подозреваемого или пропустите.`);
            room = upd;
          }
          return room;
        }

        if (room.status === 'day_vote') {
          const alivePlayers = players.filter((p) => p.alive);
          const allVoted = alivePlayers.length > 0 && alivePlayers.every((p) => p.votedForUserId !== null);
          const timedOut = !endsMs || nowMs >= endsMs;
          if (!allVoted && !timedOut) return room;

          const byId = new Map(players.map((p) => [p.userId, p]));
          const aliveIds = new Set(alivePlayers.map((p) => p.userId));
          const tally = new Map<number, number>();
          let skipVotes = 0;
          for (const p of alivePlayers) {
            if (p.votedForUserId === 0 || p.votedForUserId === null) skipVotes += 1;
            else if (aliveIds.has(p.votedForUserId)) tally.set(p.votedForUserId, (tally.get(p.votedForUserId) || 0) + 1);
          }
          let topTarget: number | null = null;
          let topCount = 0;
          let tied = false;
          for (const [tid, cnt] of tally.entries()) {
            if (cnt > topCount) { topCount = cnt; topTarget = tid; tied = false; }
            else if (cnt === topCount) tied = true;
          }

          let elimId: number | null = null;
          let summaryRu = '⚖️ Голоса разделились — город никого не выгнал. Наступает ночь.';
          let summaryEn = '⚖️ Votes were tied or skipped — nobody was banished. Night falls.';
          if (topTarget && !tied && topCount > skipVotes) {
            const tgt = byId.get(topTarget);
            if (tgt) {
              elimId = tgt.userId;
              const rm = tgt.role ? EF_MAFIA_ROLE_SHORT[tgt.role as EfMafiaRole] : null;
              const sufRu = config.revealRoleOnDeath && rm ? ` (${rm.icon} ${rm.ru})` : '';
              const sufEn = config.revealRoleOnDeath && rm ? ` (${rm.icon} ${rm.en})` : '';
              summaryRu = `⚖️ Город забанил ${tgt.nick}${sufRu} (${topCount} гол.). Наступает ночь!`;
              summaryEn = `⚖️ Town banished ${tgt.nick}${sufEn} (${topCount} votes). Night falls!`;
            }
          } else if (skipVotes >= topCount && topCount > 0) {
            summaryRu = '⚖️ Большинство решило пропустить голосование — все остаются. Наступает ночь.';
            summaryEn = '⚖️ Majority skipped the vote — everyone stays. Night falls.';
          }

          const nextPlayers = players.map((p) => (elimId && p.userId === elimId ? { ...p, alive: false } : p));
          const winner = efEvaluateWinner(nextPlayers);
          const nextStatus: EfMafiaPhase = winner ? 'finished' : 'night';
          const nextRound = winner ? Number(room.round_num) : Number(room.round_num) + 1;
          const nextEnds = winner ? null : new Date(nowMs + config.nightSec * 1000).toISOString();
          const potBeforeVote = Math.max(0, Math.floor(Number(gs.potUsd) || 0));
          const shouldSettleVote = Boolean(
            (winner === 'town' || winner === 'mafia') && potBeforeVote > 0 && !gs.payoutSettled
          );
          const nextGs = {
            ...gs,
            nightActions: { mafiaVotes: {} },
            readyToVoteIds: [],
            lastSummaryRu: summaryRu,
            lastSummaryEn: summaryEn,
            eliminatedLastRoundId: elimId,
            history: [...gs.history, { round: Number(room.round_num) || 1, phase: 'day_vote' as const, ru: summaryRu, en: summaryEn }].slice(-24),
            potUsd: potBeforeVote,
            payoutSettled: shouldSettleVote ? true : Boolean(gs.payoutSettled),
          };

          const { data: upd } = await db
            .from('mafia_rooms')
            .update({ status: nextStatus, round_num: nextRound, phase_ends_at: nextEnds, winner, game_state: nextGs, updated_at: new Date(nowMs).toISOString() })
            .eq('id', roomId)
            .eq('status', 'day_vote')
            .eq('round_num', room.round_num)
            .select('*')
            .maybeSingle();
          if (upd) {
            if (elimId) {
              await db.from('mafia_room_players').update({ alive: false }).eq('room_id', roomId).eq('user_id', elimId);
            }
            await db.from('mafia_room_players').update({ voted_for_user_id: null }).eq('room_id', roomId);
            await efPushSystemMsg(roomId, summaryRu);
            if (winner === 'town') await efPushSystemMsg(roomId, '🏆 Победа Мирных! Все скамеры разоблачены.');
            else if (winner === 'mafia') await efPushSystemMsg(roomId, '🎭 Победа Скамеров! Город пал под их контролем.');
            if (winner === 'town' || winner === 'mafia') {
              await Promise.all(
                nextPlayers.map((p) => {
                  const isMaf = efIsMafiaRole(p.role);
                  const won = (winner === 'mafia' && isMaf) || (winner === 'town' && !isMaf);
                  return efIncrementPlayerMinigameStat(p.userId, 'mafia', won);
                })
              );
              if (shouldSettleVote) {
                const winners = nextPlayers.filter((p) => {
                  const isMaf = efIsMafiaRole(p.role);
                  return (winner === 'mafia' && isMaf) || (winner === 'town' && !isMaf);
                });
                const share = winners.length > 0 ? Math.floor(potBeforeVote / winners.length) : 0;
                if (share > 0) {
                  for (const w of winners) {
                    await efApplyMinigameCashMutation(w.userId, share, false);
                  }
                  await efPushSystemMsg(
                    roomId,
                    `💰 Призовой банк $${potBeforeVote} разделён между победителями (+$${share} каждому)!`
                  );
                }
              }
            }
            room = upd;
          }
          return room;
        }

        return room;
      };

      const efBuildRoomView = async (roomId: number, viewerUserId: number) => {
        const room = await efAdvanceIfNeeded(roomId);
        if (!room) return null;
        const players = await efLoadPlayers(roomId);
        const messages = await efLoadMessages(roomId);
        const config = efNormalizeConfig(room.config);
        const gs = efNormalizeGameState(room.game_state);
        const nowMs = Date.now();
        const viewer = players.find((p) => p.userId === viewerUserId) || null;
        const viewerRole = viewer?.role ? (viewer.role as EfMafiaRole) : null;
        const viewerIsMafia = efIsMafiaRole(viewerRole);
        const viewerAlive = viewer ? viewer.alive : false;
        const isFinished = room.status === 'finished';

        const votesAgainst = new Map<number, number>();
        if (room.status === 'day_vote' || isFinished) {
          for (const p of players) {
            if (p.alive && p.votedForUserId && p.votedForUserId > 0) {
              votesAgainst.set(p.votedForUserId, (votesAgainst.get(p.votedForUserId) || 0) + 1);
            }
          }
        }

        const publicPlayers = players.map((p) => {
          const isSelf = p.userId === viewerUserId;
          const pRole = p.role ? (p.role as EfMafiaRole) : null;
          const canSeeRole =
            isFinished ||
            isSelf ||
            (!p.alive && config.revealRoleOnDeath) ||
            (viewerIsMafia && efIsMafiaRole(pRole));
          const seenMs = Date.parse(p.lastSeenAt || '');
          return {
            userId: p.userId,
            seat: p.seat,
            nick: p.nick,
            avatar: p.avatar,
            isHost: p.userId === Number(room.host_user_id),
            isSelf,
            isReady: p.isReady,
            alive: p.alive,
            role: canSeeRole ? pRole : null,
            votedForUserId: room.status === 'day_vote' || isFinished ? p.votedForUserId : null,
            votesAgainst: votesAgainst.get(p.userId) || 0,
            isOnline: Number.isFinite(seenMs) ? nowMs - seenMs <= 45_000 : true,
          };
        });

        const filteredMessages = messages
          .filter((m) => {
            if (m.channel === 'public' || m.channel === 'system') return true;
            if (m.channel === 'mafia') return isFinished || viewerIsMafia;
            if (m.channel === 'ghost') return isFinished || (viewer !== null && !viewerAlive);
            return false;
          })
          .map((m) => ({ ...m, isSelf: m.userId === viewerUserId }));

        let myNightTarget: number | null = null;
        let lastBlockedSelfTarget: number | null = null;
        if (viewer && viewerAlive && viewerRole) {
          if (efIsMafiaRole(viewerRole)) myNightTarget = gs.nightActions.mafiaVotes[String(viewer.userId)] ?? null;
          else if (viewerRole === 'doctor') { myNightTarget = gs.nightActions.doctorTarget ?? null; lastBlockedSelfTarget = gs.lastDoctorTarget; }
          else if (viewerRole === 'sheriff') myNightTarget = gs.nightActions.sheriffTarget ?? null;
          else if (viewerRole === 'blocker') { myNightTarget = gs.nightActions.blockerTarget ?? null; lastBlockedSelfTarget = gs.lastBlockerTarget; }
        }

        const endsMs = room.phase_ends_at ? Date.parse(String(room.phase_ends_at)) : Number.NaN;
        const secLeft = Number.isFinite(endsMs) ? Math.max(0, Math.ceil((endsMs - nowMs) / 1000)) : 0;

        return {
          id: Number(room.id),
          code: String(room.code),
          title: String(room.title),
          hostUserId: Number(room.host_user_id),
          isPublic: Boolean(room.is_public),
          hasPassword: Boolean(room.password_hash),
          maxPlayers: Number(room.max_players) || 8,
          status: room.status as EfMafiaPhase,
          roundNum: Number(room.round_num) || 0,
          phaseEndsAt: room.phase_ends_at ? String(room.phase_ends_at) : null,
          secLeft,
          winner: String(room.winner || ''),
          config,
          players: publicPlayers,
          me: {
            userId: viewerUserId,
            isHost: viewerUserId === Number(room.host_user_id),
            alive: viewerAlive,
            role: viewerRole,
            isReady: viewer?.isReady ?? false,
            readyToVote: gs.readyToVoteIds.includes(viewerUserId),
            myNightTarget,
            myVoteTarget: viewer?.votedForUserId ?? null,
            canVote: room.status === 'day_vote' && viewerAlive,
            canActNight: room.status === 'night' && viewerAlive && Boolean(viewerRole && EF_MAFIA_ROLE_SHORT[viewerRole].night),
            lastBlockedSelfTarget,
            sheriffChecks: viewerRole === 'sheriff' || isFinished ? gs.sheriffChecks : [],
            mafiaTeammateIds: viewerIsMafia ? players.filter((p) => efIsMafiaRole(p.role)).map((p) => p.userId) : [],
            mafiaTeamVotes: viewerIsMafia ? { ...gs.nightActions.mafiaVotes } : {},
          },
          readyToVoteCount: gs.readyToVoteIds.filter((uid2) => players.some((p) => p.userId === uid2 && p.alive)).length,
          aliveCount: players.filter((p) => p.alive).length,
          potUsd: Math.max(0, Math.floor(Number(gs.potUsd) || 0)),
          lastSummaryRu: gs.lastSummaryRu,
          lastSummaryEn: gs.lastSummaryEn,
          history: gs.history,
          messages: filteredMessages,
        };
      };

      if (action === 'mafia/rooms' && request.method === 'GET') {
        const staleIso = new Date(Date.now() - 3 * 3600_000).toISOString();
        await db.from('mafia_rooms').delete().lt('updated_at', staleIso);

        const { data: mySeats } = await db
          .from('mafia_room_players')
          .select('room_id')
          .eq('user_id', userId)
          .order('joined_at', { ascending: false })
          .limit(1);
        const myRoomId = mySeats?.[0]?.room_id ? Number(mySeats[0].room_id) : null;

        const { data: rawRooms } = await db
          .from('mafia_rooms')
          .select('id, code, title, host_user_id, is_public, password_hash, max_players, status, round_num, config, updated_at')
          .order('updated_at', { ascending: false })
          .limit(40);

        const visibleRooms = (rawRooms || []).filter((r) => Boolean(r.is_public) || Number(r.id) === myRoomId);
        const roomIds = visibleRooms.map((r) => Number(r.id));
        const hostIds = Array.from(new Set(visibleRooms.map((r) => Number(r.host_user_id))));

        const [seatsRes, hostsRes] = await Promise.all([
          roomIds.length > 0
            ? db.from('mafia_room_players').select('room_id, user_id').in('room_id', roomIds)
            : Promise.resolve({ data: [] as Array<{ room_id: number; user_id: number }> }),
          hostIds.length > 0
            ? db.from('players').select('user_id, display_name').in('user_id', hostIds)
            : Promise.resolve({ data: [] as Array<{ user_id: number; display_name: string }> }),
        ]);

        const countMap = new Map<number, number>();
        const joinedSet = new Set<number>();
        for (const s of seatsRes.data || []) {
          const rid = Number(s.room_id);
          countMap.set(rid, (countMap.get(rid) || 0) + 1);
          if (Number(s.user_id) === userId) joinedSet.add(rid);
        }
        const hostMap = new Map<number, string>();
        for (const h of hostsRes.data || []) hostMap.set(Number(h.user_id), String(h.display_name || 'Host'));

        let myRoomCode: string | null = null;
        const rooms = visibleRooms
          .filter((r) => (countMap.get(Number(r.id)) || 0) > 0)
          .map((r) => {
            const rid = Number(r.id);
            const cfg = efNormalizeConfig(r.config);
            const isJoined = joinedSet.has(rid);
            if (isJoined) myRoomCode = String(r.code);
            return {
              id: rid,
              code: String(r.code),
              title: String(r.title),
              hostUserId: Number(r.host_user_id),
              hostNick: hostMap.get(Number(r.host_user_id)) || 'Host',
              isPublic: Boolean(r.is_public),
              hasPassword: Boolean(r.password_hash),
              maxPlayers: Number(r.max_players) || 8,
              playerCount: countMap.get(rid) || 0,
              status: String(r.status) as EfMafiaPhase,
              roundNum: Number(r.round_num) || 0,
              discussSec: cfg.discussSec,
              nightSec: cfg.nightSec,
              revealRoleOnDeath: cfg.revealRoleOnDeath,
              entryFeeUsd: cfg.entryFeeUsd,
              isJoined,
            };
          })
          .sort((a, b) => Number(b.status === 'lobby') - Number(a.status === 'lobby'));

        return json({ ok: true, rooms, myRoomCode }, 200, origin);
      }

      if (action === 'mafia/room' && request.method === 'GET') {
        const reqCode = efSanitizeCode(url.searchParams.get('code') || '');
        let roomId: number | null = null;
        if (reqCode) {
          const { data: rm } = await db.from('mafia_rooms').select('id').eq('code', reqCode).maybeSingle();
          if (rm) {
            const { data: seat } = await db
              .from('mafia_room_players')
              .select('room_id')
              .eq('room_id', Number(rm.id))
              .eq('user_id', userId)
              .maybeSingle();
            if (seat) roomId = Number(rm.id);
          }
        } else {
          const { data: seat } = await db
            .from('mafia_room_players')
            .select('room_id')
            .eq('user_id', userId)
            .order('joined_at', { ascending: false })
            .limit(1)
            .maybeSingle();
          if (seat) roomId = Number(seat.room_id);
        }
        if (!roomId) return json({ ok: false, error: 'not_in_room' }, 404, origin);
        await db.from('mafia_room_players').update({ last_seen_at: new Date().toISOString() }).eq('room_id', roomId).eq('user_id', userId);
        const view = await efBuildRoomView(roomId, userId);
        if (!view) return json({ ok: false, error: 'room_not_found' }, 404, origin);
        const myEconomy = await efMinigameCashSnap(userId);
        return json({ ok: true, room: view, myEconomy }, 200, origin);
      }

      if (action === 'mafia/rooms/create' && request.method === 'POST') {
        const body = await readBody(request, 4_000);
        const title = efSanitizeTitle(body?.title);
        if (title.length < 2) return json({ ok: false, error: 'invalid_title' }, 400, origin);
        const isPublic = body?.isPublic !== false;
        const maxPlayers = Math.max(EF_MAFIA_MIN, Math.min(EF_MAFIA_MAX, Math.floor(Number(body?.maxPlayers) || 8)));
        const config = efNormalizeConfig({
          discussSec: body?.discussSec,
          nightSec: body?.nightSec,
          revealRoleOnDeath: body?.revealRoleOnDeath,
          entryFeeUsd: body?.entryFeeUsd,
        });
        if (config.entryFeeUsd > 0) {
          const snap = await efMinigameCashSnap(userId);
          if (snap.balance < config.entryFeeUsd) {
            return json({ ok: false, error: 'insufficient_balance' }, 400, origin);
          }
        }
        const passwordRaw = typeof body?.password === 'string' ? body.password.trim() : '';
        if (passwordRaw.length > 24) return json({ ok: false, error: 'invalid_password' }, 400, origin);
        const passwordHash = passwordRaw ? await efHashRoomPassword(passwordRaw) : '';

        await efLeaveAllRooms(userId);
        let createdRoomId: number | null = null;
        for (let attempt = 0; attempt < 6; attempt++) {
          const code = efGenerateRoomCode();
          const { data: ins, error: insErr } = await db
            .from('mafia_rooms')
            .insert({
              code,
              title,
              host_user_id: userId,
              is_public: isPublic,
              password_hash: passwordHash,
              max_players: maxPlayers,
              config,
              game_state: efEmptyGameState(),
            })
            .select('id')
            .single();
          if (!insErr && ins?.id) {
            createdRoomId = Number(ins.id);
            break;
          }
        }
        if (!createdRoomId) return json({ ok: false, error: 'create_failed' }, 500, origin);

        const ident = await efLoadIdentity(userId);
        await db.from('mafia_room_players').insert({
          room_id: createdRoomId,
          user_id: userId,
          seat: 1,
          nick: ident.nick,
          avatar: ident.avatar,
          is_ready: true,
          alive: true,
        });
        await efPushSystemMsg(
          createdRoomId,
          `🎭 ${ident.nick} создал(а) комнату «${title}»${config.entryFeeUsd > 0 ? ` · ставка $${config.entryFeeUsd}` : ''}. Ждём от 5 игроков!`
        );
        const view = await efBuildRoomView(createdRoomId, userId);
        return json({ ok: true, room: view }, 200, origin);
      }

      if (action === 'mafia/rooms/join' && request.method === 'POST') {
        const body = await readBody(request, 4_000);
        const code = efSanitizeCode(body?.code);
        const password = typeof body?.password === 'string' ? body.password : '';
        if (code.length < 4) return json({ ok: false, error: 'invalid_code' }, 400, origin);

        const { data: room } = await db.from('mafia_rooms').select('*').eq('code', code).maybeSingle();
        if (!room) return json({ ok: false, error: 'room_not_found' }, 404, origin);

        const roomId = Number(room.id);
        const existingPlayers = await efLoadPlayers(roomId);
        if (existingPlayers.some((p) => p.userId === userId)) {
          const view = await efBuildRoomView(roomId, userId);
          return json({ ok: true, room: view }, 200, origin);
        }
        if (room.status !== 'lobby') return json({ ok: false, error: 'game_already_started' }, 409, origin);
        if (existingPlayers.length >= Number(room.max_players)) return json({ ok: false, error: 'room_full' }, 409, origin);
        if (room.password_hash) {
          const okPw = await efVerifyRoomPassword(password, String(room.password_hash));
          if (!okPw) return json({ ok: false, error: 'wrong_password' }, 403, origin);
        }
        const roomCfg = efNormalizeConfig(room.config);
        if (roomCfg.entryFeeUsd > 0) {
          const snap = await efMinigameCashSnap(userId);
          if (snap.balance < roomCfg.entryFeeUsd) {
            return json({ ok: false, error: 'insufficient_balance' }, 400, origin);
          }
        }

        await efLeaveAllRooms(userId, roomId);
        const usedSeats = new Set(existingPlayers.map((p) => p.seat));
        let seat = 1;
        while (usedSeats.has(seat) && seat <= EF_MAFIA_MAX) seat += 1;

        const ident = await efLoadIdentity(userId);
        await db.from('mafia_room_players').upsert(
          {
            room_id: roomId,
            user_id: userId,
            seat,
            nick: ident.nick,
            avatar: ident.avatar,
            is_ready: false,
            alive: true,
            last_seen_at: new Date().toISOString(),
          },
          { onConflict: 'room_id,user_id' }
        );
        await db.from('mafia_rooms').update({ updated_at: new Date().toISOString() }).eq('id', roomId);
        await efPushSystemMsg(roomId, `➕ ${ident.nick} зашёл(а) в комнату.`);
        if (existingPlayers.length + 1 === EF_MAFIA_MIN && Number(room.host_user_id) !== userId) {
          void notifyPlayerViaTelegramBot(
            Number(room.host_user_id),
            `🎭 В комнате Крипто-Мафии «${String(room.title || '')}» собралось ${EF_MAFIA_MIN} игроков — можно начинать партию!`,
            '🎭 Открыть Мафию'
          );
        }
        const view = await efBuildRoomView(roomId, userId);
        return json({ ok: true, room: view }, 200, origin);
      }

      if (action === 'mafia/rooms/leave' && request.method === 'POST') {
        await efLeaveAllRooms(userId);
        return json({ ok: true }, 200, origin);
      }

      if (action === 'mafia/rooms/ready' && request.method === 'POST') {
        const body = await readBody(request, 2_000);
        const code = efSanitizeCode(body?.code);
        const { data: room } = await db.from('mafia_rooms').select('*').eq('code', code).maybeSingle();
        if (!room) return json({ ok: false, error: 'room_not_found' }, 404, origin);
        const roomId = Number(room.id);
        const players = await efLoadPlayers(roomId);
        const me = players.find((p) => p.userId === userId);
        if (!me) return json({ ok: false, error: 'not_in_room' }, 404, origin);

        if (room.status === 'lobby') {
          await db.from('mafia_room_players').update({ is_ready: !me.isReady, last_seen_at: new Date().toISOString() }).eq('room_id', roomId).eq('user_id', userId);
        } else if (room.status === 'day_discuss') {
          if (!me.alive) return json({ ok: false, error: 'not_alive' }, 403, origin);
          const gs = efNormalizeGameState(room.game_state);
          const nextReady = gs.readyToVoteIds.includes(userId)
            ? gs.readyToVoteIds.filter((id) => id !== userId)
            : [...gs.readyToVoteIds, userId];
          await db.from('mafia_rooms').update({ game_state: { ...gs, readyToVoteIds: nextReady }, updated_at: new Date().toISOString() }).eq('id', roomId);
        }
        const view = await efBuildRoomView(roomId, userId);
        return json({ ok: true, room: view }, 200, origin);
      }

      if (action === 'mafia/rooms/kick' && request.method === 'POST') {
        const body = await readBody(request, 2_000);
        const code = efSanitizeCode(body?.code);
        const targetUserId = Number(body?.targetUserId);
        if (!Number.isSafeInteger(targetUserId) || targetUserId <= 0 || targetUserId === userId) {
          return json({ ok: false, error: 'invalid_target' }, 400, origin);
        }
        const { data: room } = await db.from('mafia_rooms').select('*').eq('code', code).maybeSingle();
        if (!room || Number(room.host_user_id) !== userId) return json({ ok: false, error: 'forbidden' }, 403, origin);
        if (room.status !== 'lobby') return json({ ok: false, error: 'only_in_lobby' }, 409, origin);
        await db.from('mafia_room_players').delete().eq('room_id', Number(room.id)).eq('user_id', targetUserId);
        const view = await efBuildRoomView(Number(room.id), userId);
        return json({ ok: true, room: view }, 200, origin);
      }

      if (action === 'mafia/rooms/start' && request.method === 'POST') {
        const body = await readBody(request, 2_000);
        const code = efSanitizeCode(body?.code);
        const { data: room } = await db.from('mafia_rooms').select('*').eq('code', code).maybeSingle();
        if (!room || Number(room.host_user_id) !== userId) return json({ ok: false, error: 'forbidden' }, 403, origin);
        if (room.status !== 'lobby') return json({ ok: false, error: 'already_started' }, 409, origin);
        const roomId = Number(room.id);
        const players = await efLoadPlayers(roomId);
        if (players.length < EF_MAFIA_MIN) return json({ ok: false, error: 'need_more_players' }, 400, origin);

        const cfg = efNormalizeConfig(room.config);
        const startGs = efEmptyGameState();
        if (cfg.entryFeeUsd > 0) {
          const charged: number[] = [];
          for (const p of players) {
            const d = await efApplyMinigameCashMutation(p.userId, -cfg.entryFeeUsd, true);
            if (!d.ok) {
              for (const ru of charged) await efApplyMinigameCashMutation(ru, cfg.entryFeeUsd, false);
              return json({ ok: false, error: 'insufficient_balance' }, 400, origin);
            }
            charged.push(p.userId);
          }
          startGs.potUsd = cfg.entryFeeUsd * players.length;
          startGs.payoutSettled = false;
        }

        const roles = efBuildAndShuffleRoles(players.length);
        for (let i = 0; i < players.length; i++) {
          await db
            .from('mafia_room_players')
            .update({ role: roles[i], alive: true, voted_for_user_id: null, is_ready: false })
            .eq('room_id', roomId)
            .eq('user_id', players[i].userId);
        }
        const revealEnds = new Date(Date.now() + EF_MAFIA_REVEAL_SEC * 1000).toISOString();
        await db
          .from('mafia_rooms')
          .update({
            status: 'role_reveal',
            round_num: 1,
            phase_ends_at: revealEnds,
            winner: '',
            game_state: startGs,
            updated_at: new Date().toISOString(),
          })
          .eq('id', roomId);
        await efPushSystemMsg(
          roomId,
          `🎬 Партия началась (${players.length} игроков${startGs.potUsd ? ` · банк $${startGs.potUsd}` : ''})! Изучите свою секретную роль — через ${EF_MAFIA_REVEAL_SEC}с наступит Ночь 1.`
        );
        const view = await efBuildRoomView(roomId, userId);
        const myEconomy = await efMinigameCashSnap(userId);
        return json({ ok: true, room: view, myEconomy }, 200, origin);
      }

      if (action === 'mafia/rooms/restart' && request.method === 'POST') {
        const body = await readBody(request, 2_000);
        const code = efSanitizeCode(body?.code);
        const { data: room } = await db.from('mafia_rooms').select('*').eq('code', code).maybeSingle();
        if (!room || Number(room.host_user_id) !== userId) return json({ ok: false, error: 'forbidden' }, 403, origin);
        if (room.status !== 'finished') return json({ ok: false, error: 'not_finished' }, 409, origin);
        const roomId = Number(room.id);
        await db.from('mafia_room_players').update({ role: '', alive: true, voted_for_user_id: null, is_ready: false }).eq('room_id', roomId);
        await db.from('mafia_room_players').update({ is_ready: true }).eq('room_id', roomId).eq('user_id', userId);
        await db
          .from('mafia_rooms')
          .update({
            status: 'lobby',
            round_num: 0,
            phase_ends_at: null,
            winner: '',
            game_state: efEmptyGameState(),
            updated_at: new Date().toISOString(),
          })
          .eq('id', roomId);
        await efPushSystemMsg(roomId, '🔄 Комната открыта для новой партии!');
        const view = await efBuildRoomView(roomId, userId);
        return json({ ok: true, room: view }, 200, origin);
      }

      if (action === 'mafia/rooms/action' && request.method === 'POST') {
        const body = await readBody(request, 2_000);
        const code = efSanitizeCode(body?.code);
        const targetUserId = Number(body?.targetUserId);
        if (!Number.isSafeInteger(targetUserId) || targetUserId <= 0) return json({ ok: false, error: 'invalid_target' }, 400, origin);
        const { data: room } = await db.from('mafia_rooms').select('*').eq('code', code).maybeSingle();
        if (!room) return json({ ok: false, error: 'room_not_found' }, 404, origin);
        if (room.status !== 'night') return json({ ok: false, error: 'not_night' }, 409, origin);
        const roomId = Number(room.id);
        const players = await efLoadPlayers(roomId);
        const me = players.find((p) => p.userId === userId);
        const target = players.find((p) => p.userId === targetUserId);
        if (!me || !me.alive || !me.role || !EF_MAFIA_ROLE_SHORT[me.role as EfMafiaRole]?.night) {
          return json({ ok: false, error: 'no_night_ability' }, 403, origin);
        }
        if (!target || !target.alive) return json({ ok: false, error: 'invalid_target' }, 400, origin);

        const gs = efNormalizeGameState(room.game_state);
        if (efIsMafiaRole(me.role)) {
          if (efIsMafiaRole(target.role)) return json({ ok: false, error: 'cannot_target_teammate' }, 400, origin);
          gs.nightActions.mafiaVotes[String(userId)] = targetUserId;
        } else if (me.role === 'doctor') {
          if (gs.lastDoctorTarget === targetUserId) return json({ ok: false, error: 'consecutive_target_blocked' }, 400, origin);
          gs.nightActions.doctorTarget = targetUserId;
        } else if (me.role === 'sheriff') {
          if (targetUserId === userId) return json({ ok: false, error: 'cannot_target_self' }, 400, origin);
          gs.nightActions.sheriffTarget = targetUserId;
        } else if (me.role === 'blocker') {
          if (targetUserId === userId) return json({ ok: false, error: 'cannot_target_self' }, 400, origin);
          if (gs.lastBlockerTarget === targetUserId) return json({ ok: false, error: 'consecutive_target_blocked' }, 400, origin);
          gs.nightActions.blockerTarget = targetUserId;
        }

        await db.from('mafia_rooms').update({ game_state: gs, updated_at: new Date().toISOString() }).eq('id', roomId);
        const view = await efBuildRoomView(roomId, userId);
        return json({ ok: true, room: view }, 200, origin);
      }

      if (action === 'mafia/rooms/vote' && request.method === 'POST') {
        const body = await readBody(request, 2_000);
        const code = efSanitizeCode(body?.code);
        const targetUserId = Number(body?.targetUserId);
        if (!Number.isSafeInteger(targetUserId) || targetUserId < 0) return json({ ok: false, error: 'invalid_target' }, 400, origin);
        const { data: room } = await db.from('mafia_rooms').select('*').eq('code', code).maybeSingle();
        if (!room) return json({ ok: false, error: 'room_not_found' }, 404, origin);
        if (room.status !== 'day_vote') return json({ ok: false, error: 'not_vote_phase' }, 409, origin);
        const roomId = Number(room.id);
        const players = await efLoadPlayers(roomId);
        const me = players.find((p) => p.userId === userId);
        if (!me || !me.alive) return json({ ok: false, error: 'not_alive' }, 403, origin);
        if (targetUserId > 0) {
          const target = players.find((p) => p.userId === targetUserId && p.alive);
          if (!target || targetUserId === userId) return json({ ok: false, error: 'invalid_target' }, 400, origin);
        }
        await db
          .from('mafia_room_players')
          .update({ voted_for_user_id: targetUserId, last_seen_at: new Date().toISOString() })
          .eq('room_id', roomId)
          .eq('user_id', userId);
        const view = await efBuildRoomView(roomId, userId);
        return json({ ok: true, room: view }, 200, origin);
      }

      if (action === 'mafia/rooms/chat' && request.method === 'POST') {
        const body = await readBody(request, 2_000);
        const code = efSanitizeCode(body?.code);
        const channel = String(body?.channel || 'public') as EfMafiaChannel;
        const text = efSanitizeChat(body?.text);
        if (!text) return json({ ok: false, error: 'empty_message' }, 400, origin);
        if (channel !== 'public' && channel !== 'mafia' && channel !== 'ghost') {
          return json({ ok: false, error: 'invalid_channel' }, 400, origin);
        }
        const { data: room } = await db.from('mafia_rooms').select('*').eq('code', code).maybeSingle();
        if (!room) return json({ ok: false, error: 'room_not_found' }, 404, origin);
        const roomId = Number(room.id);
        const players = await efLoadPlayers(roomId);
        const me = players.find((p) => p.userId === userId);
        if (!me) return json({ ok: false, error: 'not_in_room' }, 404, origin);

        if (channel === 'public') {
          if (room.status === 'night') return json({ ok: false, error: 'night_silence' }, 403, origin);
          if (room.status !== 'lobby' && room.status !== 'finished' && !me.alive) {
            return json({ ok: false, error: 'ghosts_use_ghost_chat' }, 403, origin);
          }
        } else if (channel === 'mafia') {
          if (!me.alive || !efIsMafiaRole(me.role) || (room.status !== 'night' && room.status !== 'role_reveal')) {
            return json({ ok: false, error: 'mafia_chat_forbidden' }, 403, origin);
          }
        } else if (channel === 'ghost') {
          if (me.alive || room.status === 'lobby' || room.status === 'finished') {
            return json({ ok: false, error: 'ghost_chat_forbidden' }, 403, origin);
          }
        }

        await db.from('mafia_messages').insert({
          room_id: roomId,
          channel,
          user_id: userId,
          sender_name: me.nick,
          avatar: me.avatar,
          text,
        });
        await db.from('mafia_room_players').update({ last_seen_at: new Date().toISOString() }).eq('room_id', roomId).eq('user_id', userId);
        const view = await efBuildRoomView(roomId, userId);
        return json({ ok: true, room: view }, 200, origin);
      }
    }

    // =========================================================================
    // CRYPTO BATTLESHIP ("Морской бой") 1v1 MULTIPLAYER ROOMS (Self-Contained)
    // =========================================================================
    if (action.startsWith('battleship/')) {
      const BS_GRID = 10;
      const BS_FLEET = [4, 3, 3, 2, 2, 2, 1, 1, 1, 1];
      const BS_PLACE_SEC = 90;
      const BS_COLS_RU = ['А', 'Б', 'В', 'Г', 'Д', 'Е', 'Ж', 'З', 'И', 'К'];
      const BS_COLS_EN = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'];

      type EfBsShip = { x: number; y: number; len: number; dir: 'H' | 'V' };
      type EfBsShot = { x: number; y: number; kind: 'miss' | 'hit' | 'sunk' | 'auto_miss' };
      type EfBsSkillId = 'sonar' | 'torpedo_h' | 'torpedo_v' | 'cross';
      type EfBsSkills = { sonar: number; torpedo: number; cross: number };
      type EfBsSonarScan = { x: number; y: number; count: number };
      type EfBsState = {
        hostShips: EfBsShip[];
        guestShips: EfBsShip[];
        hostShots: EfBsShot[];
        guestShots: EfBsShot[];
        hostSkills: EfBsSkills;
        guestSkills: EfBsSkills;
        hostSonarScans: EfBsSonarScan[];
        guestSonarScans: EfBsSonarScan[];
        rematchVotes: number[];
        lastEventRu: string;
        lastEventEn: string;
        entryFeeUsd?: number;
        potUsd?: number;
        payoutSettled?: boolean;
      };

      const efBsSanitizeCode = (raw: unknown): string =>
        typeof raw === 'string' ? raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8) : '';
      const efBsSanitizeTitle = (raw: unknown): string =>
        typeof raw === 'string' ? raw.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 36) : '';
      const efBsSanitizeText = (raw: unknown): string =>
        typeof raw === 'string' ? raw.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 220) : '';
      const efBsGenCode = (): string => {
        const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
        const buf = new Uint8Array(6);
        crypto.getRandomValues(buf);
        let out = '';
        for (let i = 0; i < 6; i++) out += alphabet[buf[i] % alphabet.length];
        return out;
      };
      const efBsHashPw = async (pw: string): Promise<string> => {
        const clean = pw.trim().slice(0, 24);
        if (!clean) return '';
        const saltBytes = new Uint8Array(12);
        crypto.getRandomValues(saltBytes);
        const saltHex = Array.from(saltBytes).map((b) => b.toString(16).padStart(2, '0')).join('');
        const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`bs_pw:${saltHex}:${clean}`));
        const hashHex = Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
        return `${saltHex}:${hashHex}`;
      };
      const efBsVerifyPw = async (pw: string, stored: string): Promise<boolean> => {
        if (!stored) return true;
        const parts = stored.split(':');
        if (parts.length !== 2) return false;
        const [saltHex, expectedHex] = parts;
        const clean = (pw || '').trim().slice(0, 24);
        if (!clean) return false;
        const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`bs_pw:${saltHex}:${clean}`));
        const actualHex = Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
        if (actualHex.length !== expectedHex.length) return false;
        let diff = 0;
        for (let i = 0; i < actualHex.length; i++) diff |= actualHex.charCodeAt(i) ^ expectedHex.charCodeAt(i);
        return diff === 0;
      };
      const efBsShipCells = (s: EfBsShip): Array<{ x: number; y: number }> => {
        const out: Array<{ x: number; y: number }> = [];
        for (let i = 0; i < s.len; i++) {
          out.push({ x: s.dir === 'H' ? s.x + i : s.x, y: s.dir === 'V' ? s.y + i : s.y });
        }
        return out;
      };
      const efBsCanPlace = (existing: EfBsShip[], cand: EfBsShip): boolean => {
        if (!Number.isInteger(cand.x) || !Number.isInteger(cand.y) || !Number.isInteger(cand.len)) return false;
        if (cand.len < 1 || cand.len > 4 || (cand.dir !== 'H' && cand.dir !== 'V')) return false;
        const cells = efBsShipCells(cand);
        for (const c of cells) {
          if (c.x < 0 || c.x >= BS_GRID || c.y < 0 || c.y >= BS_GRID) return false;
        }
        const forb = new Set<string>();
        for (const s of existing) {
          for (const c of efBsShipCells(s)) {
            for (let dx = -1; dx <= 1; dx++) {
              for (let dy = -1; dy <= 1; dy++) {
                const nx = c.x + dx;
                const ny = c.y + dy;
                if (nx >= 0 && nx < BS_GRID && ny >= 0 && ny < BS_GRID) forb.add(`${nx},${ny}`);
              }
            }
          }
        }
        return cells.every((c) => !forb.has(`${c.x},${c.y}`));
      };
      const efBsValidateFleet = (raw: unknown): { ok: true; ships: EfBsShip[] } | { ok: false; error: string } => {
        if (!Array.isArray(raw) || raw.length !== BS_FLEET.length) return { ok: false, error: 'invalid_fleet_count' };
        const ships: EfBsShip[] = [];
        for (const it of raw) {
          if (!it || typeof it !== 'object') return { ok: false, error: 'invalid_ship' };
          const r = it as Record<string, unknown>;
          if (r.dir !== 'H' && r.dir !== 'V') return { ok: false, error: 'invalid_ship_dir' };
          const cand: EfBsShip = { x: Number(r.x), y: Number(r.y), len: Number(r.len), dir: r.dir };
          if (!efBsCanPlace(ships, cand)) return { ok: false, error: 'invalid_ship_placement' };
          ships.push(cand);
        }
        const exp = [...BS_FLEET].sort((a, b) => b - a);
        const act = ships.map((s) => s.len).sort((a, b) => b - a);
        for (let i = 0; i < exp.length; i++) if (exp[i] !== act[i]) return { ok: false, error: 'invalid_fleet_composition' };
        return { ok: true, ships };
      };
      const efBsRandomFleet = (): EfBsShip[] => {
        for (let attempt = 0; attempt < 80; attempt++) {
          const fleet: EfBsShip[] = [];
          let ok = true;
          for (const len of BS_FLEET) {
            let placed = false;
            for (let t = 0; t < 120; t++) {
              const dir: 'H' | 'V' = Math.random() < 0.5 ? 'H' : 'V';
              const maxX = dir === 'H' ? BS_GRID - len : BS_GRID - 1;
              const maxY = dir === 'V' ? BS_GRID - len : BS_GRID - 1;
              const cand: EfBsShip = { x: Math.floor(Math.random() * (maxX + 1)), y: Math.floor(Math.random() * (maxY + 1)), len, dir };
              if (efBsCanPlace(fleet, cand)) {
                fleet.push(cand);
                placed = true;
                break;
              }
            }
            if (!placed) { ok = false; break; }
          }
          if (ok && fleet.length === BS_FLEET.length) return fleet;
        }
        return [
          { x: 0, y: 0, len: 4, dir: 'H' }, { x: 6, y: 0, len: 3, dir: 'H' },
          { x: 0, y: 2, len: 3, dir: 'H' }, { x: 5, y: 2, len: 2, dir: 'H' },
          { x: 8, y: 2, len: 2, dir: 'H' }, { x: 0, y: 4, len: 2, dir: 'H' },
          { x: 4, y: 4, len: 1, dir: 'H' }, { x: 6, y: 4, len: 1, dir: 'H' },
          { x: 8, y: 4, len: 1, dir: 'H' }, { x: 0, y: 6, len: 1, dir: 'H' },
        ];
      };
      const efBsNormEntryFee = (raw: unknown): number => {
        const n = Number(raw);
        return [0, 5, 25].includes(n) ? n : 0;
      };
      const efBsDefSkills = (): EfBsSkills => ({ sonar: 1, torpedo: 1, cross: 1 });
      const efBsEmptyState = (): EfBsState => ({
        hostShips: [], guestShips: [], hostShots: [], guestShots: [],
        hostSkills: efBsDefSkills(), guestSkills: efBsDefSkills(),
        hostSonarScans: [], guestSonarScans: [],
        rematchVotes: [], lastEventRu: '', lastEventEn: '',
        entryFeeUsd: 0, potUsd: 0, payoutSettled: false,
      });
      const efBsNormState = (raw: unknown): EfBsState => {
        const base = efBsEmptyState();
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base;
        const r = raw as Record<string, unknown>;
        const pShips = (a: unknown): EfBsShip[] =>
          Array.isArray(a)
            ? a.filter((it) => it && typeof it === 'object').map((it) => {
                const o = it as Record<string, unknown>;
                return { x: Number(o.x), y: Number(o.y), len: Number(o.len), dir: o.dir === 'V' ? 'V' : 'H' };
              })
            : [];
        const pShots = (a: unknown): EfBsShot[] =>
          Array.isArray(a)
            ? a.filter((it) => it && typeof it === 'object').map((it) => {
                const o = it as Record<string, unknown>;
                const k = o.kind;
                const kind: EfBsShot['kind'] = k === 'hit' || k === 'sunk' || k === 'auto_miss' ? k : 'miss';
                return { x: Number(o.x), y: Number(o.y), kind };
              })
            : [];
        const pSkills = (obj: unknown): EfBsSkills => {
          if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return efBsDefSkills();
          const s = obj as Record<string, unknown>;
          const clamp = (v: unknown) => Number.isInteger(Number(v)) ? Math.max(0, Math.min(1, Number(v))) : 1;
          return { sonar: clamp(s.sonar), torpedo: clamp(s.torpedo), cross: clamp(s.cross) };
        };
        const pScans = (a: unknown): EfBsSonarScan[] => {
          if (!Array.isArray(a)) return [];
          const out: EfBsSonarScan[] = [];
          for (const it of a) {
            if (!it || typeof it !== 'object') continue;
            const o = it as Record<string, unknown>;
            const x = Number(o.x), y = Number(o.y), count = Number(o.count);
            if (Number.isInteger(x) && Number.isInteger(y) && Number.isInteger(count) && x >= 0 && x < BS_GRID && y >= 0 && y < BS_GRID && count >= 0 && count <= 9) {
              out.push({ x, y, count });
            }
          }
          return out;
        };
        return {
          hostShips: pShips(r.hostShips),
          guestShips: pShips(r.guestShips),
          hostShots: pShots(r.hostShots),
          guestShots: pShots(r.guestShots),
          hostSkills: pSkills(r.hostSkills),
          guestSkills: pSkills(r.guestSkills),
          hostSonarScans: pScans(r.hostSonarScans),
          guestSonarScans: pScans(r.guestSonarScans),
          rematchVotes: Array.isArray(r.rematchVotes) ? r.rematchVotes.map(Number).filter((n) => Number.isSafeInteger(n) && n > 0) : [],
          lastEventRu: typeof r.lastEventRu === 'string' ? r.lastEventRu.slice(0, 220) : '',
          lastEventEn: typeof r.lastEventEn === 'string' ? r.lastEventEn.slice(0, 220) : '',
          entryFeeUsd: efBsNormEntryFee(r.entryFeeUsd),
          potUsd: Math.max(0, Math.floor(Number(r.potUsd) || 0)),
          payoutSettled: Boolean(r.payoutSettled),
        };
      };
      const efBsIsSunk = (ship: EfBsShip, shots: EfBsShot[]): boolean => {
        const hits = new Set(shots.filter((s) => s.kind === 'hit' || s.kind === 'sunk').map((s) => `${s.x},${s.y}`));
        return efBsShipCells(ship).every((c) => hits.has(`${c.x},${c.y}`));
      };
      const efBsRemaining = (ships: EfBsShip[], shots: EfBsShot[]): number =>
        ships.filter((s) => !efBsIsSunk(s, shots)).length;
      const efBsApplyShot = (targetShips: EfBsShip[], existing: EfBsShot[], x: number, y: number) => {
        if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || x >= BS_GRID || y < 0 || y >= BS_GRID) {
          return { ok: false as const, error: 'invalid_coord' };
        }
        if (existing.some((s) => s.x === x && s.y === y)) {
          return { ok: false as const, error: 'already_shot' };
        }
        let hitShip: EfBsShip | null = null;
        for (const s of targetShips) {
          if (efBsShipCells(s).some((c) => c.x === x && c.y === y)) { hitShip = s; break; }
        }
        const nextShots = existing.map((s) => ({ ...s }));
        if (!hitShip) {
          nextShots.push({ x, y, kind: 'miss' });
          return { ok: true as const, outcome: 'miss' as const, sunkShip: null as EfBsShip | null, nextShots, allSunk: false };
        }
        nextShots.push({ x, y, kind: 'hit' });
        if (!efBsIsSunk(hitShip, nextShots)) {
          return { ok: true as const, outcome: 'hit' as const, sunkShip: null as EfBsShip | null, nextShots, allSunk: false };
        }
        const sunkKeys = new Set(efBsShipCells(hitShip).map((c) => `${c.x},${c.y}`));
        for (const s of nextShots) if (sunkKeys.has(`${s.x},${s.y}`)) s.kind = 'sunk';
        const occ = new Set(nextShots.map((s) => `${s.x},${s.y}`));
        for (const c of efBsShipCells(hitShip)) {
          for (let dx = -1; dx <= 1; dx++) {
            for (let dy = -1; dy <= 1; dy++) {
              const nx = c.x + dx;
              const ny = c.y + dy;
              const k = `${nx},${ny}`;
              if (nx >= 0 && nx < BS_GRID && ny >= 0 && ny < BS_GRID && !occ.has(k)) {
                occ.add(k);
                nextShots.push({ x: nx, y: ny, kind: 'auto_miss' });
              }
            }
          }
        }
        return {
          ok: true as const,
          outcome: 'sunk' as const,
          sunkShip: hitShip,
          nextShots,
          allSunk: efBsRemaining(targetShips, nextShots) === 0,
        };
      };
      const efBsSkillCells = (skill: EfBsSkillId, x: number, y: number): Array<{ x: number; y: number }> => {
        if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || x >= BS_GRID || y < 0 || y >= BS_GRID) return [];
        const offsets: Array<[number, number]> =
          skill === 'sonar'
            ? [[-1, -1], [0, -1], [1, -1], [-1, 0], [0, 0], [1, 0], [-1, 1], [0, 1], [1, 1]]
            : skill === 'torpedo_h'
              ? [[-1, 0], [0, 0], [1, 0]]
              : skill === 'torpedo_v'
                ? [[0, -1], [0, 0], [0, 1]]
                : [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]];
        const out: Array<{ x: number; y: number }> = [];
        for (const [dx, dy] of offsets) {
          const nx = x + dx, ny = y + dy;
          if (nx >= 0 && nx < BS_GRID && ny >= 0 && ny < BS_GRID) out.push({ x: nx, y: ny });
        }
        return out;
      };
      const efBsApplySonar = (targetShips: EfBsShip[], existingShots: EfBsShot[], existingScans: EfBsSonarScan[], x: number, y: number) => {
        if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || x >= BS_GRID || y < 0 || y >= BS_GRID) {
          return { ok: false as const, error: 'invalid_coord' };
        }
        if (existingScans.some((sc) => sc.x === x && sc.y === y)) {
          return { ok: false as const, error: 'already_scanned' };
        }
        const hitKeys = new Set(existingShots.filter((s) => s.kind === 'hit' || s.kind === 'sunk').map((s) => `${s.x},${s.y}`));
        const intact = new Set<string>();
        for (const sh of targetShips) {
          for (const c of efBsShipCells(sh)) {
            const k = `${c.x},${c.y}`;
            if (!hitKeys.has(k)) intact.add(k);
          }
        }
        let count = 0;
        for (const c of efBsSkillCells('sonar', x, y)) if (intact.has(`${c.x},${c.y}`)) count += 1;
        return { ok: true as const, count, nextScans: [...existingScans, { x, y, count }] };
      };
      const efBsApplySalvo = (targetShips: EfBsShip[], existing: EfBsShot[], skill: 'torpedo_h' | 'torpedo_v' | 'cross', x: number, y: number) => {
        if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || x >= BS_GRID || y < 0 || y >= BS_GRID) {
          return { ok: false as const, error: 'invalid_coord' };
        }
        const taken = new Set(existing.map((s) => `${s.x},${s.y}`));
        const pattern = efBsSkillCells(skill, x, y).filter((c) => !taken.has(`${c.x},${c.y}`));
        if (pattern.length === 0) return { ok: false as const, error: 'already_shot' };
        let running = existing.map((s) => ({ ...s }));
        let hitCount = 0;
        const sunkShips: EfBsShip[] = [];
        let allSunk = false;
        for (const c of pattern) {
          const res = efBsApplyShot(targetShips, running, c.x, c.y);
          if (!res.ok) continue;
          running = res.nextShots;
          if (res.outcome === 'hit') hitCount += 1;
          else if (res.outcome === 'sunk') {
            hitCount += 1;
            if (res.sunkShip) sunkShips.push(res.sunkShip);
            if (res.allSunk) { allSunk = true; break; }
          }
        }
        const outcome: 'miss' | 'hit' | 'sunk' = sunkShips.length > 0 ? 'sunk' : hitCount > 0 ? 'hit' : 'miss';
        const keepTurn = !allSunk && skill !== 'cross' && hitCount > 0;
        return { ok: true as const, outcome, hitCount, sunkShips, nextShots: running, allSunk, keepTurn };
      };
      const efBsPickRandomCell = (shots: EfBsShot[]) => {
        const taken = new Set(shots.map((s) => `${s.x},${s.y}`));
        const avail: Array<{ x: number; y: number }> = [];
        for (let y = 0; y < BS_GRID; y++) for (let x = 0; x < BS_GRID; x++) if (!taken.has(`${x},${y}`)) avail.push({ x, y });
        return avail.length ? avail[Math.floor(Math.random() * avail.length)] : null;
      };
      const efBsAddSysMsg = async (roomId: number, text: string) => {
        await db.from('battleship_messages').insert({
          room_id: roomId, user_id: null, sender_name: 'Адмирал', avatar: '⚓', text,
        });
      };

      const efBsAdvanceIfDue = async (room: Record<string, unknown>): Promise<Record<string, unknown>> => {
        const status = String(room.status || 'waiting');
        if (status !== 'placing' && status !== 'playing') return room;
        const endsMs = room.phase_ends_at ? Date.parse(String(room.phase_ends_at)) : Number.NaN;
        const nowMs = Date.now();
        if (!Number.isFinite(endsMs) || nowMs < endsMs) return room;

        const roomId = Number(room.id);
        const hostUid = Number(room.host_user_id);
        const guestUid = room.guest_user_id ? Number(room.guest_user_id) : null;
        if (!guestUid) return room;
        const gs = efBsNormState(room.game_state);
        const turnSec = Number(room.turn_sec) || 40;

        if (status === 'placing') {
          const hostShips = Boolean(room.host_ready) && gs.hostShips.length === 10 ? gs.hostShips : efBsRandomFleet();
          const guestShips = Boolean(room.guest_ready) && gs.guestShips.length === 10 ? gs.guestShips : efBsRandomFleet();
          const firstTurn = Math.random() < 0.5 ? hostUid : guestUid;
          const firstNick = firstTurn === hostUid ? String(room.host_nick) : String(room.guest_nick);
          const nextGs: EfBsState = {
            ...gs,
            hostShips,
            guestShips,
            lastEventRu: `⏱ Время расстановки вышло — недостающие флоты расставлены автоматически. Первым стреляет ${firstNick}!`,
            lastEventEn: `⏱ Placement time up — remaining fleets auto-placed. ${firstNick} fires first!`,
          };
          const nextEnds = new Date(nowMs + turnSec * 1000).toISOString();
          const { data: upd } = await db
            .from('battleship_rooms')
            .update({
              status: 'playing', host_ready: true, guest_ready: true,
              turn_user_id: firstTurn, phase_ends_at: nextEnds,
              game_state: nextGs, updated_at: new Date(nowMs).toISOString(),
            })
            .eq('id', roomId)
            .eq('status', 'placing')
            .select('*')
            .maybeSingle();
          if (upd) {
            await efBsAddSysMsg(roomId, nextGs.lastEventRu);
            return upd as Record<string, unknown>;
          }
          return room;
        }

        if (status === 'playing' && room.turn_user_id) {
          const turnUid = Number(room.turn_user_id);
          const isHostTurn = turnUid === hostUid;
          const shooterNick = isHostTurn ? String(room.host_nick) : String(room.guest_nick);
          const oppUid = isHostTurn ? guestUid : hostUid;
          const targetShips = isHostTurn ? gs.guestShips : gs.hostShips;
          const myShots = isHostTurn ? gs.hostShots : gs.guestShots;
          const cell = efBsPickRandomCell(myShots);
          if (!cell) return room;
          const shotRes = efBsApplyShot(targetShips, myShots, cell.x, cell.y);
          if (!shotRes.ok) return room;
          const cRu = `${BS_COLS_RU[cell.x] || '?'}${cell.y + 1}`;
          const cEn = `${BS_COLS_EN[cell.x] || '?'}${cell.y + 1}`;
          const nextGs: EfBsState = {
            ...gs,
            hostShots: isHostTurn ? shotRes.nextShots : gs.hostShots,
            guestShots: isHostTurn ? gs.guestShots : shotRes.nextShots,
            lastEventRu:
              shotRes.outcome === 'miss'
                ? `⏱ Авто-выстрел ${shooterNick} по ${cRu} — мимо!`
                : shotRes.outcome === 'sunk'
                  ? `⏱ Авто-выстрел ${shooterNick} по ${cRu} — потопил корабль!`
                  : `⏱ Авто-выстрел ${shooterNick} по ${cRu} — попадание!`,
            lastEventEn:
              shotRes.outcome === 'miss'
                ? `⏱ Auto-shot by ${shooterNick} at ${cEn} — miss!`
                : shotRes.outcome === 'sunk'
                  ? `⏱ Auto-shot by ${shooterNick} at ${cEn} — ship sunk!`
                  : `⏱ Auto-shot by ${shooterNick} at ${cEn} — hit!`,
          };
          const nextStatus = shotRes.allSunk ? 'finished' : 'playing';
          const nextTurn = shotRes.allSunk ? null : shotRes.outcome === 'miss' ? oppUid : turnUid;
          const nextWinner = shotRes.allSunk ? turnUid : null;
          const nextEnds = shotRes.allSunk ? null : new Date(nowMs + turnSec * 1000).toISOString();
          const autoPot = Math.max(0, Math.floor(Number(gs.potUsd) || 0));
          const shouldSettleAuto = Boolean(shotRes.allSunk && autoPot > 0 && !gs.payoutSettled);
          if (shouldSettleAuto) nextGs.payoutSettled = true;
          const { data: upd } = await db
            .from('battleship_rooms')
            .update({
              status: nextStatus, turn_user_id: nextTurn, winner_user_id: nextWinner,
              phase_ends_at: nextEnds, game_state: nextGs, updated_at: new Date(nowMs).toISOString(),
            })
            .eq('id', roomId)
            .eq('status', 'playing')
            .eq('turn_user_id', turnUid)
            .select('*')
            .maybeSingle();
          if (upd) {
            if (shotRes.allSunk) {
              await efBsAddSysMsg(roomId, `🏆 Победа ${shooterNick}! Все корабли соперника потоплены.`);
              if (shouldSettleAuto) {
                await efApplyMinigameCashMutation(turnUid, autoPot, false);
                await efBsAddSysMsg(roomId, `💰 Банк $${autoPot} зачислен победителю!`);
              }
            }
            return upd as Record<string, unknown>;
          }
        }
        return room;
      };

      const efBsBuildView = async (roomId: number, viewerUid: number) => {
        const { data: rRaw } = await db.from('battleship_rooms').select('*').eq('id', roomId).maybeSingle();
        if (!rRaw) return null;
        const room = await efBsAdvanceIfDue(rRaw as Record<string, unknown>);
        const { data: msgsRaw } = await db
          .from('battleship_messages')
          .select('id, user_id, sender_name, avatar, text, created_at')
          .eq('room_id', roomId)
          .order('id', { ascending: false })
          .limit(60);
        const msgs = (msgsRaw || []).reverse();

        const nowMs = Date.now();
        const hostUid = Number(room.host_user_id);
        const guestUid = room.guest_user_id ? Number(room.guest_user_id) : null;
        const isHost = viewerUid === hostUid;
        const gs = efBsNormState(room.game_state);
        const myShips = isHost ? gs.hostShips : gs.guestShips;
        const enemyShips = isHost ? gs.guestShips : gs.hostShips;
        const myShots = isHost ? gs.hostShots : gs.guestShots;
        const incomingShots = isHost ? gs.guestShots : gs.hostShots;
        const isFinished = String(room.status) === 'finished';
        const revealedEnemyShips = isFinished
          ? enemyShips
          : enemyShips.filter((s) => efBsIsSunk(s, myShots));
        const endsMs = room.phase_ends_at ? Date.parse(String(room.phase_ends_at)) : Number.NaN;
        const secLeft = Number.isFinite(endsMs) ? Math.max(0, Math.ceil((endsMs - nowMs) / 1000)) : 0;
        const hostSeenMs = Date.parse(String(room.host_last_seen || ''));
        const guestSeenMs = room.guest_last_seen ? Date.parse(String(room.guest_last_seen)) : Number.NaN;
        const oppUid = isHost ? guestUid : hostUid;

        return {
          id: Number(room.id),
          code: String(room.code),
          title: String(room.title),
          isPublic: Boolean(room.is_public),
          hasPassword: Boolean(room.password_hash),
          status: String(room.status),
          turnSec: Number(room.turn_sec) || 40,
          entryFeeUsd: efBsNormEntryFee(gs.entryFeeUsd),
          potUsd: Math.max(0, Math.floor(Number(gs.potUsd) || 0)),
          turnUserId: room.turn_user_id ? Number(room.turn_user_id) : null,
          winnerUserId: room.winner_user_id ? Number(room.winner_user_id) : null,
          phaseEndsAt: room.phase_ends_at ? String(room.phase_ends_at) : null,
          secLeft,
          lastEventRu: gs.lastEventRu,
          lastEventEn: gs.lastEventEn,
          host: {
            userId: hostUid,
            nick: String(room.host_nick || 'Игрок'),
            avatar: String(room.host_avatar || '⚓'),
            ready: Boolean(room.host_ready),
            isOnline: Number.isFinite(hostSeenMs) ? nowMs - hostSeenMs <= 45_000 : true,
          },
          guest: guestUid
            ? {
                userId: guestUid,
                nick: String(room.guest_nick || 'Игрок'),
                avatar: String(room.guest_avatar || '⚓'),
                ready: Boolean(room.guest_ready),
                isOnline: Number.isFinite(guestSeenMs) ? nowMs - guestSeenMs <= 45_000 : true,
              }
            : null,
          me: {
            userId: viewerUid,
            side: isHost ? 'host' : 'guest',
            isHost,
            isMyTurn: String(room.status) === 'playing' && Number(room.turn_user_id) === viewerUid,
            myReady: isHost ? Boolean(room.host_ready) : Boolean(room.guest_ready),
            opponentReady: isHost ? Boolean(room.guest_ready) : Boolean(room.host_ready),
            myShips,
            incomingShots,
            myShots,
            revealedEnemyShips,
            myShipsRemaining: efBsRemaining(myShips, incomingShots),
            enemyShipsRemaining: efBsRemaining(enemyShips, myShots),
            mySkills: isHost ? gs.hostSkills : gs.guestSkills,
            enemySkills: isHost ? gs.guestSkills : gs.hostSkills,
            mySonarScans: isHost ? gs.hostSonarScans : gs.guestSonarScans,
            rematchVoted: gs.rematchVotes.includes(viewerUid),
            opponentRematchVoted: Boolean(oppUid && gs.rematchVotes.includes(oppUid)),
          },
          messages: msgs.map((m) => ({
            id: Number(m.id),
            userId: m.user_id !== null ? Number(m.user_id) : null,
            senderName: String(m.sender_name || ''),
            avatar: String(m.avatar || '⚓'),
            text: String(m.text || ''),
            createdAt: String(m.created_at || ''),
            isSelf: m.user_id !== null && Number(m.user_id) === viewerUid,
            isSystem: m.user_id === null,
          })),
        };
      };

      const efBsLoadIdentity = async (uid: number) => {
        const { data } = await db
          .from('players')
          .select('display_name, avatar')
          .eq('user_id', uid)
          .maybeSingle();
        return {
          nick: String(data?.display_name || 'Игрок').slice(0, 24),
          avatar: String(data?.avatar || '⚓').slice(0, 32),
        };
      };

      if (action === 'battleship/rooms' && request.method === 'GET') {
        const cutoff = new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString();
        await db.from('battleship_rooms').delete().lt('updated_at', cutoff);

        const { data: rawRooms } = await db
          .from('battleship_rooms')
          .select('*')
          .order('updated_at', { ascending: false })
          .limit(40);

        let myRoomCode: string | null = null;
        const visible = (rawRooms || []).filter((r) => {
          const isMine = Number(r.host_user_id) === userId || Number(r.guest_user_id) === userId;
          if (isMine && !myRoomCode) myRoomCode = String(r.code);
          return isMine || (Boolean(r.is_public) && ['waiting', 'placing', 'playing'].includes(String(r.status)));
        });

        const rooms = visible
          .map((r) => ({
            id: Number(r.id),
            code: String(r.code),
            title: String(r.title),
            hostUserId: Number(r.host_user_id),
            hostNick: String(r.host_nick || 'Игрок'),
            hostAvatar: String(r.host_avatar || '⚓'),
            guestUserId: r.guest_user_id ? Number(r.guest_user_id) : null,
            guestNick: String(r.guest_nick || ''),
            isPublic: Boolean(r.is_public),
            hasPassword: Boolean(r.password_hash),
            status: String(r.status),
            turnSec: Number(r.turn_sec) || 40,
            entryFeeUsd: efBsNormEntryFee(efBsNormState(r.game_state).entryFeeUsd),
            isJoined: Number(r.host_user_id) === userId || Number(r.guest_user_id) === userId,
          }))
          .sort((a, b) => (a.status === 'waiting' ? 0 : 1) - (b.status === 'waiting' ? 0 : 1));
        return json({ ok: true, myRoomCode, rooms }, 200, origin);
      }

      if (action === 'battleship/room' && request.method === 'GET') {
        const code = efBsSanitizeCode(url.searchParams.get('code') || '');
        let q = db
          .from('battleship_rooms')
          .select('*')
          .or(`host_user_id.eq.${userId},guest_user_id.eq.${userId}`);
        if (code) q = q.eq('code', code);
        const { data: rows } = await q.order('updated_at', { ascending: false }).limit(1);
        const room = rows?.[0];
        if (!room) return json({ ok: false, error: 'not_in_room' }, 404, origin);

        const nowIso = new Date().toISOString();
        if (Number(room.host_user_id) === userId) {
          await db.from('battleship_rooms').update({ host_last_seen: nowIso }).eq('id', Number(room.id));
        } else {
          await db.from('battleship_rooms').update({ guest_last_seen: nowIso }).eq('id', Number(room.id));
        }
        const [view, myEconomy] = await Promise.all([
          efBsBuildView(Number(room.id), userId),
          efMinigameCashSnap(userId),
        ]);
        return json({ ok: true, room: view, myEconomy }, 200, origin);
      }

      if (action === 'battleship/rooms/create' && request.method === 'POST') {
        const body = await readBody(request, 4_000);
        const me = await efBsLoadIdentity(userId);

        const title = efBsSanitizeTitle(body?.title) || 'Морской бой';
        const isPublic = body?.isPublic === false ? false : true;
        const tRaw = Number(body?.turnSec);
        const turnSec = [25, 40, 60].includes(tRaw) ? tRaw : 40;
        const entryFeeUsd = efBsNormEntryFee(body?.entryFeeUsd);
        if (entryFeeUsd > 0) {
          const snap = await efMinigameCashSnap(userId);
          if (snap.balance < entryFeeUsd) {
            return json({ ok: false, error: 'insufficient_balance' }, 400, origin);
          }
        }
        await db.from('battleship_rooms').delete().eq('host_user_id', userId).eq('status', 'waiting');
        const pwHash = typeof body?.password === 'string' && body.password.trim()
          ? await efBsHashPw(body.password)
          : '';
        const initGs = efBsEmptyState();
        initGs.entryFeeUsd = entryFeeUsd;

        let roomId: number | null = null;
        let lastErr: unknown = null;
        for (let attempt = 0; attempt < 6; attempt++) {
          const code = efBsGenCode();
          const { data: ins, error: insErr } = await db
            .from('battleship_rooms')
            .insert({
              code,
              title,
              host_user_id: userId,
              host_nick: me.nick,
              host_avatar: me.avatar,
              is_public: isPublic,
              password_hash: pwHash,
              status: 'waiting',
              turn_sec: turnSec,
              game_state: initGs,
            })
            .select('id')
            .single();
          if (!insErr && ins?.id) {
            roomId = Number(ins.id);
            break;
          }
          lastErr = insErr;
        }
        if (!roomId) {
          console.error('[battleship/rooms/create]', lastErr);
          return json({ ok: false, error: 'create_failed' }, 500, origin);
        }
        await efBsAddSysMsg(
          roomId,
          `⚓ ${me.nick} создал стол «${title}»${entryFeeUsd > 0 ? ` · ставка $${entryFeeUsd}` : ''}. Ждём соперника!`
        );
        const view = await efBsBuildView(roomId, userId);
        return json({ ok: true, room: view }, 200, origin);
      }

      if (action === 'battleship/rooms/join' && request.method === 'POST') {
        const body = await readBody(request, 2_000);
        const code = efBsSanitizeCode(body?.code);
        const password = typeof body?.password === 'string' ? body.password : '';
        if (!code) return json({ ok: false, error: 'room_not_found' }, 404, origin);

        const { data: room } = await db.from('battleship_rooms').select('*').eq('code', code).maybeSingle();
        if (!room) return json({ ok: false, error: 'room_not_found' }, 404, origin);
        if (Number(room.host_user_id) === userId || Number(room.guest_user_id) === userId) {
          const view = await efBsBuildView(Number(room.id), userId);
          return json({ ok: true, room: view }, 200, origin);
        }
        if (String(room.status) !== 'waiting' || room.guest_user_id !== null) {
          return json({ ok: false, error: 'room_full' }, 400, origin);
        }
        if (room.password_hash) {
          const okPw = await efBsVerifyPw(password, String(room.password_hash));
          if (!okPw) return json({ ok: false, error: 'wrong_password' }, 403, origin);
        }
        const me = await efBsLoadIdentity(userId);

        const nowIso = new Date().toISOString();
        const placeEnds = new Date(Date.now() + BS_PLACE_SEC * 1000).toISOString();
        const gs = efBsNormState(room.game_state);
        const fee = efBsNormEntryFee(gs.entryFeeUsd);
        if (fee > 0) {
          const dGuest = await efApplyMinigameCashMutation(userId, -fee, true);
          if (!dGuest.ok) return json({ ok: false, error: 'insufficient_balance' }, 400, origin);
          const dHost = await efApplyMinigameCashMutation(Number(room.host_user_id), -fee, true);
          if (!dHost.ok) {
            await efApplyMinigameCashMutation(userId, fee, false);
            return json({ ok: false, error: 'host_insufficient_balance' }, 400, origin);
          }
          gs.potUsd = fee * 2;
          gs.payoutSettled = false;
        }
        gs.lastEventRu = `🚢 ${me.nick} присоединился${fee > 0 ? ` (банк $${fee * 2})` : ''}! Расставьте свои 10 кораблей (${BS_PLACE_SEC}с).`;
        gs.lastEventEn = `🚢 ${me.nick} joined${fee > 0 ? ` (pot $${fee * 2})` : ''}! Place your 10 ships (${BS_PLACE_SEC}s).`;

        const { data: upd } = await db
          .from('battleship_rooms')
          .update({
            guest_user_id: userId,
            guest_nick: me.nick,
            guest_avatar: me.avatar,
            guest_last_seen: nowIso,
            status: 'placing',
            host_ready: false,
            guest_ready: false,
            phase_ends_at: placeEnds,
            game_state: gs,
            updated_at: nowIso,
          })
          .eq('id', Number(room.id))
          .eq('status', 'waiting')
          .is('guest_user_id', null)
          .select('id')
          .maybeSingle();
        if (!upd) {
          if (fee > 0) {
            await efApplyMinigameCashMutation(userId, fee, false);
            await efApplyMinigameCashMutation(Number(room.host_user_id), fee, false);
          }
          return json({ ok: false, error: 'room_full' }, 400, origin);
        }

        await efBsAddSysMsg(Number(room.id), gs.lastEventRu);
        void notifyPlayerViaTelegramBot(
          Number(room.host_user_id),
          `⚓ ${me.nick} принял вызов в Морской бой («${String(room.title || '')}»)! Пора расставить флот.`,
          '⚓ Открыть Морской бой'
        );
        const [view, myEconomy] = await Promise.all([
          efBsBuildView(Number(room.id), userId),
          efMinigameCashSnap(userId),
        ]);
        return json({ ok: true, room: view, myEconomy }, 200, origin);
      }

      if (action === 'battleship/rooms/leave' && request.method === 'POST') {
        const body = await readBody(request, 1_000);
        const code = efBsSanitizeCode(body?.code);
        const { data: room } = await db
          .from('battleship_rooms')
          .select('*')
          .eq('code', code)
          .or(`host_user_id.eq.${userId},guest_user_id.eq.${userId}`)
          .maybeSingle();
        if (!room) return json({ ok: true }, 200, origin);

        const roomId = Number(room.id);
        const isHost = Number(room.host_user_id) === userId;
        if (!room.guest_user_id) {
          await db.from('battleship_rooms').delete().eq('id', roomId);
          return json({ ok: true }, 200, origin);
        }
        if (String(room.status) === 'playing' || String(room.status) === 'placing') {
          const oppUid = isHost ? Number(room.guest_user_id) : Number(room.host_user_id);
          const leaverNick = isHost ? String(room.host_nick) : String(room.guest_nick);
          const oppNick = isHost ? String(room.guest_nick) : String(room.host_nick);
          const gs = efBsNormState(room.game_state);
          const forfeitPot = Math.max(0, Math.floor(Number(gs.potUsd) || 0));
          const shouldSettle = forfeitPot > 0 && !gs.payoutSettled;
          if (shouldSettle) gs.payoutSettled = true;
          gs.lastEventRu = `🏳️ ${leaverNick} покинул бой — победа присуждена ${oppNick}!`;
          gs.lastEventEn = `🏳️ ${leaverNick} left the battle — ${oppNick} wins!`;
          const { data: claimed } = await db
            .from('battleship_rooms')
            .update({
              status: 'finished', winner_user_id: oppUid, turn_user_id: null,
              phase_ends_at: null, game_state: gs, updated_at: new Date().toISOString(),
            })
            .eq('id', roomId)
            .in('status', ['playing', 'placing'])
            .select('id')
            .maybeSingle();
          if (claimed) {
            await efBsAddSysMsg(roomId, gs.lastEventRu);
            if (shouldSettle) {
              await efApplyMinigameCashMutation(oppUid, forfeitPot, false);
              await efBsAddSysMsg(roomId, `💰 Банк $${forfeitPot} зачислен победителю!`);
            }
            if (String(room.status) === 'playing') {
              await Promise.all([
                efIncrementPlayerMinigameStat(oppUid, 'battleship', true),
                efIncrementPlayerMinigameStat(userId, 'battleship', false),
              ]);
            }
          }
        } else if (isHost) {
          await db.from('battleship_rooms').delete().eq('id', roomId);
        } else {
          const prevGs = efBsNormState(room.game_state);
          const resetGs = efBsEmptyState();
          resetGs.entryFeeUsd = efBsNormEntryFee(prevGs.entryFeeUsd);
          await db
            .from('battleship_rooms')
            .update({
              guest_user_id: null, guest_nick: '', guest_avatar: '', guest_ready: false,
              host_ready: false, status: 'waiting', winner_user_id: null, turn_user_id: null,
              phase_ends_at: null, game_state: resetGs, updated_at: new Date().toISOString(),
            })
            .eq('id', roomId);
        }
        return json({ ok: true }, 200, origin);
      }

      if (action === 'battleship/rooms/place' && request.method === 'POST') {
        const body = await readBody(request, 6_000);
        const code = efBsSanitizeCode(body?.code);
        const { data: room } = await db
          .from('battleship_rooms')
          .select('*')
          .eq('code', code)
          .or(`host_user_id.eq.${userId},guest_user_id.eq.${userId}`)
          .maybeSingle();
        if (!room) return json({ ok: false, error: 'not_in_room' }, 404, origin);
        if (String(room.status) !== 'placing') return json({ ok: false, error: 'wrong_phase' }, 400, origin);

        const validated = efBsValidateFleet(body?.ships);
        if (!validated.ok) return json({ ok: false, error: validated.error }, 400, origin);

        const roomId = Number(room.id);
        const isHost = Number(room.host_user_id) === userId;
        const gs = efBsNormState(room.game_state);
        if (isHost) gs.hostShips = validated.ships;
        else gs.guestShips = validated.ships;

        const hostReady = isHost ? true : Boolean(room.host_ready);
        const guestReady = !isHost ? true : Boolean(room.guest_ready);
        const nowIso = new Date().toISOString();

        if (hostReady && guestReady && room.guest_user_id) {
          const firstTurn = Math.random() < 0.5 ? Number(room.host_user_id) : Number(room.guest_user_id);
          const firstNick = firstTurn === Number(room.host_user_id) ? String(room.host_nick) : String(room.guest_nick);
          gs.lastEventRu = `🔥 Оба флота готовы! Бой начался — первым стреляет ${firstNick}!`;
          gs.lastEventEn = `🔥 Both fleets ready! Battle begins — ${firstNick} fires first!`;
          const turnEnds = new Date(Date.now() + (Number(room.turn_sec) || 40) * 1000).toISOString();
          await db
            .from('battleship_rooms')
            .update({
              status: 'playing', host_ready: true, guest_ready: true,
              turn_user_id: firstTurn, phase_ends_at: turnEnds, game_state: gs, updated_at: nowIso,
            })
            .eq('id', roomId)
            .eq('status', 'placing');
          await efBsAddSysMsg(roomId, gs.lastEventRu);
        } else {
          const readyNick = isHost ? String(room.host_nick) : String(room.guest_nick);
          gs.lastEventRu = `✅ ${readyNick} расставил флот и ждёт соперника...`;
          gs.lastEventEn = `✅ ${readyNick} locked in their fleet and is waiting...`;
          await db
            .from('battleship_rooms')
            .update({ host_ready: hostReady, guest_ready: guestReady, game_state: gs, updated_at: nowIso })
            .eq('id', roomId)
            .eq('status', 'placing');
        }
        const view = await efBsBuildView(roomId, userId);
        return json({ ok: true, room: view }, 200, origin);
      }

      if (action === 'battleship/rooms/fire' && request.method === 'POST') {
        const body = await readBody(request, 1_500);
        const code = efBsSanitizeCode(body?.code);
        const x = Number(body?.x);
        const y = Number(body?.y);

        const { data: rRaw } = await db
          .from('battleship_rooms')
          .select('*')
          .eq('code', code)
          .or(`host_user_id.eq.${userId},guest_user_id.eq.${userId}`)
          .maybeSingle();
        if (!rRaw) return json({ ok: false, error: 'not_in_room' }, 404, origin);
        const room = await efBsAdvanceIfDue(rRaw as Record<string, unknown>);
        if (String(room.status) !== 'playing') return json({ ok: false, error: 'wrong_phase' }, 400, origin);
        if (Number(room.turn_user_id) !== userId) return json({ ok: false, error: 'not_your_turn' }, 400, origin);

        const roomId = Number(room.id);
        const isHost = Number(room.host_user_id) === userId;
        const oppUid = isHost ? Number(room.guest_user_id) : Number(room.host_user_id);
        const shooterNick = isHost ? String(room.host_nick) : String(room.guest_nick);
        const gs = efBsNormState(room.game_state);
        const targetShips = isHost ? gs.guestShips : gs.hostShips;
        const myShots = isHost ? gs.hostShots : gs.guestShots;

        const shotRes = efBsApplyShot(targetShips, myShots, x, y);
        if (!shotRes.ok) return json({ ok: false, error: shotRes.error }, 400, origin);

        const cRu = `${BS_COLS_RU[x] || '?'}${y + 1}`;
        const cEn = `${BS_COLS_EN[x] || '?'}${y + 1}`;
        const nextGs: EfBsState = {
          ...gs,
          hostShots: isHost ? shotRes.nextShots : gs.hostShots,
          guestShots: isHost ? gs.guestShots : shotRes.nextShots,
          lastEventRu:
            shotRes.outcome === 'miss'
              ? `💧 ${shooterNick} выстрелил по ${cRu} — мимо! Ход переходит.`
              : shotRes.outcome === 'sunk'
                ? `💥 ${shooterNick} потопил ${shotRes.sunkShip?.len || 1}-палубный корабль (${cRu})!${shotRes.allSunk ? ' Победа!' : ' Стреляет ещё раз!'}`
                : `🔥 ${shooterNick} попал по ${cRu}! Стреляет ещё раз!`,
          lastEventEn:
            shotRes.outcome === 'miss'
              ? `💧 ${shooterNick} fired at ${cEn} — miss! Turn passes.`
              : shotRes.outcome === 'sunk'
                ? `💥 ${shooterNick} sunk a ${shotRes.sunkShip?.len || 1}-deck ship (${cEn})!${shotRes.allSunk ? ' Victory!' : ' Shoots again!'}`
                : `🔥 ${shooterNick} hit at ${cEn}! Shoots again!`,
        };
        const nextStatus = shotRes.allSunk ? 'finished' : 'playing';
        const nextTurn = shotRes.allSunk ? null : shotRes.outcome === 'miss' ? oppUid : userId;
        const nextWinner = shotRes.allSunk ? userId : null;
        const nextEnds = shotRes.allSunk
          ? null
          : new Date(Date.now() + (Number(room.turn_sec) || 40) * 1000).toISOString();

        const firePot = Math.max(0, Math.floor(Number(gs.potUsd) || 0));
        const shouldSettleFire = Boolean(shotRes.allSunk && firePot > 0 && !gs.payoutSettled);
        if (shouldSettleFire) nextGs.payoutSettled = true;

        const { data: fireUpd } = await db
          .from('battleship_rooms')
          .update({
            status: nextStatus, turn_user_id: nextTurn, winner_user_id: nextWinner,
            phase_ends_at: nextEnds, game_state: nextGs, updated_at: new Date().toISOString(),
          })
          .eq('id', roomId)
          .eq('status', 'playing')
          .eq('turn_user_id', userId)
          .select('id')
          .maybeSingle();
        if (fireUpd && shotRes.allSunk) {
          await efBsAddSysMsg(roomId, `🏆 Победа ${shooterNick}! Все 10 кораблей соперника уничтожены.`);
          if (shouldSettleFire) {
            await efApplyMinigameCashMutation(userId, firePot, false);
            await efBsAddSysMsg(roomId, `💰 Банк $${firePot} зачислен победителю!`);
          }
          await Promise.all([
            efIncrementPlayerMinigameStat(userId, 'battleship', true),
            efIncrementPlayerMinigameStat(oppUid, 'battleship', false),
          ]);
        } else if (fireUpd && shotRes.outcome === 'sunk') {
          await efBsAddSysMsg(roomId, nextGs.lastEventRu);
        }

        const view = await efBsBuildView(roomId, userId);
        const myEconomy = shotRes.allSunk ? await efMinigameCashSnap(userId) : undefined;
        return json({ ok: true, outcome: shotRes.outcome, room: view, ...(myEconomy ? { myEconomy } : {}) }, 200, origin);
      }

      if (action === 'battleship/rooms/skill' && request.method === 'POST') {
        const body = await readBody(request, 1_500);
        const code = efBsSanitizeCode(body?.code);
        const sRaw = body?.skill;
        const skill: EfBsSkillId | null =
          sRaw === 'sonar' || sRaw === 'torpedo_h' || sRaw === 'torpedo_v' || sRaw === 'cross' ? sRaw : null;
        if (!skill) return json({ ok: false, error: 'invalid_skill' }, 400, origin);
        const x = Number(body?.x);
        const y = Number(body?.y);

        const { data: rRaw } = await db
          .from('battleship_rooms')
          .select('*')
          .eq('code', code)
          .or(`host_user_id.eq.${userId},guest_user_id.eq.${userId}`)
          .maybeSingle();
        if (!rRaw) return json({ ok: false, error: 'not_in_room' }, 404, origin);
        const room = await efBsAdvanceIfDue(rRaw as Record<string, unknown>);
        if (String(room.status) !== 'playing') return json({ ok: false, error: 'wrong_phase' }, 400, origin);
        if (Number(room.turn_user_id) !== userId) return json({ ok: false, error: 'not_your_turn' }, 400, origin);

        const roomId = Number(room.id);
        const isHost = Number(room.host_user_id) === userId;
        const oppUid = isHost ? Number(room.guest_user_id) : Number(room.host_user_id);
        const shooterNick = isHost ? String(room.host_nick) : String(room.guest_nick);
        const gs = efBsNormState(room.game_state);
        const targetShips = isHost ? gs.guestShips : gs.hostShips;
        const myShots = isHost ? gs.hostShots : gs.guestShots;
        const mySkills = { ...(isHost ? gs.hostSkills : gs.guestSkills) };
        const myScans = isHost ? gs.hostSonarScans : gs.guestSonarScans;
        const chargeKey = skill === 'sonar' ? 'sonar' : skill === 'cross' ? 'cross' : 'torpedo';
        if ((mySkills[chargeKey] || 0) <= 0) return json({ ok: false, error: 'no_skill_charges' }, 400, origin);

        const cRu = `${BS_COLS_RU[x] || '?'}${y + 1}`;
        const cEn = `${BS_COLS_EN[x] || '?'}${y + 1}`;

        if (skill === 'sonar') {
          const sonarRes = efBsApplySonar(targetShips, myShots, myScans, x, y);
          if (!sonarRes.ok) return json({ ok: false, error: sonarRes.error }, 400, origin);
          mySkills.sonar = 0;
          const nextGs: EfBsState = {
            ...gs,
            hostSkills: isHost ? mySkills : gs.hostSkills,
            guestSkills: isHost ? gs.guestSkills : mySkills,
            hostSonarScans: isHost ? sonarRes.nextScans : gs.hostSonarScans,
            guestSonarScans: isHost ? gs.guestSonarScans : sonarRes.nextScans,
            lastEventRu: `📡 ${shooterNick} просканировал сектор 3×3 (${cRu}).`,
            lastEventEn: `📡 ${shooterNick} scanned a 3×3 sector (${cEn}).`,
          };
          await db
            .from('battleship_rooms')
            .update({ game_state: nextGs, updated_at: new Date().toISOString() })
            .eq('id', roomId)
            .eq('status', 'playing')
            .eq('turn_user_id', userId);
          const view = await efBsBuildView(roomId, userId);
          return json({ ok: true, sonarCount: sonarRes.count, room: view }, 200, origin);
        }

        const salvoRes = efBsApplySalvo(targetShips, myShots, skill, x, y);
        if (!salvoRes.ok) return json({ ok: false, error: salvoRes.error }, 400, origin);
        mySkills[chargeKey] = 0;

        const skillLabelRu = skill === 'cross' ? 'Залп «Крест»' : 'Торпедный залп';
        const skillLabelEn = skill === 'cross' ? 'Cross Salvo' : 'Torpedo Salvo';
        const nextGs: EfBsState = {
          ...gs,
          hostShots: isHost ? salvoRes.nextShots : gs.hostShots,
          guestShots: isHost ? gs.guestShots : salvoRes.nextShots,
          hostSkills: isHost ? mySkills : gs.hostSkills,
          guestSkills: isHost ? gs.guestSkills : mySkills,
          lastEventRu: salvoRes.allSunk
            ? `🏆 ${shooterNick} применил ${skillLabelRu} (${cRu}) и потопил последний корабль!`
            : salvoRes.sunkShips.length > 0
              ? `💥 ${shooterNick} · ${skillLabelRu} (${cRu}): потоплено ${salvoRes.sunkShips.length}, попаданий ${salvoRes.hitCount}!${salvoRes.keepTurn ? ' Стреляет ещё!' : ' Ход переходит.'}`
              : salvoRes.hitCount > 0
                ? `🔥 ${shooterNick} · ${skillLabelRu} (${cRu}): попаданий ${salvoRes.hitCount}!${salvoRes.keepTurn ? ' Стреляет ещё!' : ' Ход переходит.'}`
                : `💧 ${shooterNick} · ${skillLabelRu} (${cRu}) — мимо! Ход переходит.`,
          lastEventEn: salvoRes.allSunk
            ? `🏆 ${shooterNick} used ${skillLabelEn} (${cEn}) and sank the final ship!`
            : salvoRes.sunkShips.length > 0
              ? `💥 ${shooterNick} · ${skillLabelEn} (${cEn}): ${salvoRes.sunkShips.length} sunk, ${salvoRes.hitCount} hits!${salvoRes.keepTurn ? ' Shoots again!' : ' Turn passes.'}`
              : salvoRes.hitCount > 0
                ? `🔥 ${shooterNick} · ${skillLabelEn} (${cEn}): ${salvoRes.hitCount} hits!${salvoRes.keepTurn ? ' Shoots again!' : ' Turn passes.'}`
                : `💧 ${shooterNick} · ${skillLabelEn} (${cEn}) — all miss! Turn passes.`,
        };
        const nextStatus = salvoRes.allSunk ? 'finished' : 'playing';
        const nextTurn = salvoRes.allSunk ? null : salvoRes.keepTurn ? userId : oppUid;
        const nextWinner = salvoRes.allSunk ? userId : null;
        const nextEnds = salvoRes.allSunk ? null : new Date(Date.now() + (Number(room.turn_sec) || 40) * 1000).toISOString();

        const skillPot = Math.max(0, Math.floor(Number(gs.potUsd) || 0));
        const shouldSettleSkill = Boolean(salvoRes.allSunk && skillPot > 0 && !gs.payoutSettled);
        if (shouldSettleSkill) nextGs.payoutSettled = true;

        const { data: skillUpd } = await db
          .from('battleship_rooms')
          .update({
            status: nextStatus, turn_user_id: nextTurn, winner_user_id: nextWinner,
            phase_ends_at: nextEnds, game_state: nextGs, updated_at: new Date().toISOString(),
          })
          .eq('id', roomId)
          .eq('status', 'playing')
          .eq('turn_user_id', userId)
          .select('id')
          .maybeSingle();
        if (skillUpd && salvoRes.allSunk) {
          await efBsAddSysMsg(roomId, `🏆 Победа ${shooterNick}! Все 10 кораблей соперника уничтожены.`);
          if (shouldSettleSkill) {
            await efApplyMinigameCashMutation(userId, skillPot, false);
            await efBsAddSysMsg(roomId, `💰 Банк $${skillPot} зачислен победителю!`);
          }
          await Promise.all([
            efIncrementPlayerMinigameStat(userId, 'battleship', true),
            efIncrementPlayerMinigameStat(oppUid, 'battleship', false),
          ]);
        } else if (skillUpd && salvoRes.sunkShips.length > 0) {
          await efBsAddSysMsg(roomId, nextGs.lastEventRu);
        }
        const view = await efBsBuildView(roomId, userId);
        const myEconomy = salvoRes.allSunk ? await efMinigameCashSnap(userId) : undefined;
        return json({ ok: true, outcome: salvoRes.outcome, room: view, ...(myEconomy ? { myEconomy } : {}) }, 200, origin);
      }

      if (action === 'battleship/rooms/rematch' && request.method === 'POST') {
        const body = await readBody(request, 1_000);
        const code = efBsSanitizeCode(body?.code);
        const { data: room } = await db
          .from('battleship_rooms')
          .select('*')
          .eq('code', code)
          .or(`host_user_id.eq.${userId},guest_user_id.eq.${userId}`)
          .maybeSingle();
        if (!room) return json({ ok: false, error: 'not_in_room' }, 404, origin);
        if (String(room.status) !== 'finished' || !room.guest_user_id) {
          return json({ ok: false, error: 'wrong_phase' }, 400, origin);
        }

        const roomId = Number(room.id);
        const gs = efBsNormState(room.game_state);
        const entryFee = efBsNormEntryFee(gs.entryFeeUsd);
        const votes = new Set(gs.rematchVotes);
        votes.add(userId);
        const bothVoted = votes.has(Number(room.host_user_id)) && votes.has(Number(room.guest_user_id));

        if (bothVoted) {
          const fresh = efBsEmptyState();
          fresh.entryFeeUsd = entryFee;
          if (entryFee > 0) {
            const d1 = await efApplyMinigameCashMutation(Number(room.host_user_id), -entryFee, true);
            if (!d1.ok) return json({ ok: false, error: 'insufficient_balance_for_rematch' }, 400, origin);
            const d2 = await efApplyMinigameCashMutation(Number(room.guest_user_id), -entryFee, true);
            if (!d2.ok) {
              await efApplyMinigameCashMutation(Number(room.host_user_id), entryFee, false);
              return json({ ok: false, error: 'insufficient_balance_for_rematch' }, 400, origin);
            }
            fresh.potUsd = entryFee * 2;
            fresh.payoutSettled = false;
          }
          fresh.lastEventRu = `🔄 Реванш принят${entryFee > 0 ? ` (банк $${entryFee * 2})` : ''}! Расставьте корабли заново (${BS_PLACE_SEC}с).`;
          fresh.lastEventEn = `🔄 Rematch accepted${entryFee > 0 ? ` (pot $${entryFee * 2})` : ''}! Place your fleets again (${BS_PLACE_SEC}s).`;
          const placeEnds = new Date(Date.now() + BS_PLACE_SEC * 1000).toISOString();
          const { data: claimed } = await db
            .from('battleship_rooms')
            .update({
              status: 'placing', host_ready: false, guest_ready: false,
              turn_user_id: null, winner_user_id: null, phase_ends_at: placeEnds,
              game_state: fresh, updated_at: new Date().toISOString(),
            })
            .eq('id', roomId)
            .eq('status', 'finished')
            .select('id')
            .maybeSingle();
          if (!claimed) {
            if (entryFee > 0) {
              await efApplyMinigameCashMutation(Number(room.host_user_id), entryFee, false);
              await efApplyMinigameCashMutation(Number(room.guest_user_id), entryFee, false);
            }
            return json({ ok: false, error: 'wrong_phase' }, 400, origin);
          }
          await efBsAddSysMsg(roomId, fresh.lastEventRu);
        } else {
          gs.rematchVotes = Array.from(votes);
          await db
            .from('battleship_rooms')
            .update({ game_state: gs, updated_at: new Date().toISOString() })
            .eq('id', roomId);
          const oppUid = Number(room.host_user_id) === userId ? Number(room.guest_user_id) : Number(room.host_user_id);
          const voterNick = Number(room.host_user_id) === userId ? String(room.host_nick) : String(room.guest_nick);
          void notifyPlayerViaTelegramBot(
            oppUid,
            `🔄 ${voterNick} предлагает реванш в Морском бое («${String(room.title || '')}»)!`,
            '⚓ Принять реванш'
          );
        }
        const view = await efBsBuildView(roomId, userId);
        const myEconomy = bothVoted && entryFee > 0 ? await efMinigameCashSnap(userId) : undefined;
        return json({ ok: true, room: view, ...(myEconomy ? { myEconomy } : {}) }, 200, origin);
      }

      if (action === 'battleship/rooms/chat' && request.method === 'POST') {
        const body = await readBody(request, 1_500);
        const code = efBsSanitizeCode(body?.code);
        const text = efBsSanitizeText(body?.text);
        if (!text) return json({ ok: false, error: 'empty_message' }, 400, origin);

        const { data: room } = await db
          .from('battleship_rooms')
          .select('*')
          .eq('code', code)
          .or(`host_user_id.eq.${userId},guest_user_id.eq.${userId}`)
          .maybeSingle();
        if (!room) return json({ ok: false, error: 'not_in_room' }, 404, origin);

        const roomId = Number(room.id);
        const isHost = Number(room.host_user_id) === userId;
        await db.from('battleship_messages').insert({
          room_id: roomId,
          user_id: userId,
          sender_name: isHost ? String(room.host_nick) : String(room.guest_nick),
          avatar: isHost ? String(room.host_avatar) : String(room.guest_avatar),
          text,
        });
        const view = await efBsBuildView(roomId, userId);
        return json({ ok: true, room: view }, 200, origin);
      }
    }

    // --- Crypto Grand Prix ("Пит-Уолл / Гран-При") 2-4p Racing Mini-Game ----
    if (action.startsWith('race/')) {
      const RACE_TICK_MS = 750;
      const RACE_SETUP_SEC = 22;
      const RACE_ENTRY_FEE_USD = 25;
      const RACE_DAILY_REWARD_CAP = 5;
      const RACE_PRIZES_USD = [75, 40, 15, 0] as const;
      const RACE_ERS_BOOST_COST = 25;
      const RACE_ERS_DEFEND_COST = 20;
      const RACE_FASTEST_LAP_MMR_BONUS = 5;
      const RACE_SAFETY_CAR_TICKS = 15;
      const RACE_FINISH_GRACE_TICKS = 36;
      const RACE_MAX_TICKS = 510;
      const RACE_CAR_ORDER = [
        'car_none', 'car_moped', 'car_beater', 'car_sedan_old',
        'car_sedan', 'car_crossover', 'car_coupe', 'car_hyper',
      ] as const;
      const RACE_CAR_SPECS: Record<string, { carClass: 'D' | 'B' | 'S'; ruName: string; topSpeed: number; cornering: number; tireSave: number; wetGrip: number; defense: number }> = {
        car_none: { carClass: 'D', ruName: 'Прокатный карт', topSpeed: 81, cornering: 90, tireSave: 96, wetGrip: 86, defense: 82 },
        car_moped: { carClass: 'D', ruName: 'Старый мопед', topSpeed: 83, cornering: 92, tireSave: 94, wetGrip: 83, defense: 84 },
        car_beater: { carClass: 'D', ruName: 'Ржавый хэтчбек', topSpeed: 87, cornering: 86, tireSave: 92, wetGrip: 95, defense: 90 },
        car_sedan_old: { carClass: 'B', ruName: 'Праворульный японец', topSpeed: 91, cornering: 95, tireSave: 88, wetGrip: 87, defense: 88 },
        car_sedan: { carClass: 'B', ruName: 'Надёжный седан', topSpeed: 93, cornering: 89, tireSave: 90, wetGrip: 90, defense: 92 },
        car_crossover: { carClass: 'B', ruName: 'Городской кроссовер', topSpeed: 95, cornering: 86, tireSave: 87, wetGrip: 97, defense: 96 },
        car_coupe: { carClass: 'S', ruName: 'Заряженное купе', topSpeed: 98, cornering: 93, tireSave: 82, wetGrip: 84, defense: 83 },
        car_hyper: { carClass: 'S', ruName: 'Суперкар «Apex»', topSpeed: 102, cornering: 96, tireSave: 79, wetGrip: 82, defense: 80 },
      };
      const RACE_TRACKS: Record<string, { ruName: string; totalLaps: number; lapLengthM: number; straightWeight: number; cornerWeight: number; wearMul: number; baseRainChance: number }> = {
        industrial: { ruName: 'Кольцо Промзоны', totalLaps: 15, lapLengthM: 1000, straightWeight: 0.65, cornerWeight: 0.35, wearMul: 0.85, baseRainChance: 20 },
        avenue: { ruName: 'Ночной Проспект', totalLaps: 16, lapLengthM: 1000, straightWeight: 0.5, cornerWeight: 0.5, wearMul: 1.0, baseRainChance: 35 },
        mountain: { ruName: 'Горный Серпантин', totalLaps: 17, lapLengthM: 1000, straightWeight: 0.32, cornerWeight: 0.68, wearMul: 1.25, baseRainChance: 60 },
        port: { ruName: 'Дождевой Порт', totalLaps: 14, lapLengthM: 1050, straightWeight: 0.42, cornerWeight: 0.58, wearMul: 0.9, baseRainChance: 80 },
        highway: { ruName: 'Неоновый Автобан', totalLaps: 18, lapLengthM: 1100, straightWeight: 0.8, cornerWeight: 0.2, wearMul: 1.12, baseRainChance: 10 },
        canyon: { ruName: 'Каньон Эндуранс', totalLaps: 20, lapLengthM: 1050, straightWeight: 0.44, cornerWeight: 0.56, wearMul: 1.32, baseRainChance: 15 },
        monaco: { ruName: 'Лазурный Квартал', totalLaps: 16, lapLengthM: 950, straightWeight: 0.24, cornerWeight: 0.76, wearMul: 0.95, baseRainChance: 30 },
        desert: { ruName: 'Дюны Заката', totalLaps: 17, lapLengthM: 1080, straightWeight: 0.62, cornerWeight: 0.38, wearMul: 1.28, baseRainChance: 5 },
        tokyo: { ruName: 'Токио Экспресс', totalLaps: 16, lapLengthM: 1020, straightWeight: 0.58, cornerWeight: 0.42, wearMul: 1.02, baseRainChance: 50 },
        nordic: { ruName: 'Северный Лес', totalLaps: 19, lapLengthM: 1060, straightWeight: 0.48, cornerWeight: 0.52, wearMul: 1.18, baseRainChance: 70 },
      };
      const RACE_UPGRADES_CATALOG: Array<{ id: 'aero' | 'cooling' | 'ers' | 'pitcrew'; maxLevel: number; prices: number[] }> = [
        { id: 'aero', maxLevel: 5, prices: [120, 280, 580, 1100, 2000] },
        { id: 'cooling', maxLevel: 5, prices: [110, 260, 540, 1050, 1900] },
        { id: 'ers', maxLevel: 5, prices: [130, 300, 620, 1180, 2100] },
        { id: 'pitcrew', maxLevel: 5, prices: [100, 240, 500, 950, 1750] },
      ];

      const efRaceToday = (): string => new Date().toISOString().slice(0, 10);
      const efRaceSanCode = (raw: unknown): string =>
        typeof raw === 'string' ? raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8) : '';
      const efRaceSanTitle = (raw: unknown): string =>
        typeof raw === 'string' ? raw.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 36) : '';
      const efRaceSanText = (raw: unknown): string =>
        typeof raw === 'string' ? raw.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 220) : '';
      const efRaceFmtLap = (ms: number | null | undefined): string => {
        if (typeof ms !== 'number' || !Number.isFinite(ms) || ms <= 0) return '—';
        const totalSec = ms / 1000;
        const mins = Math.floor(totalSec / 60);
        const secs = totalSec - mins * 60;
        return mins > 0 ? `${mins}:${secs.toFixed(2).padStart(5, '0')}` : `${secs.toFixed(2)}s`;
      };
      const efRaceGenCode = (): string => {
        const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
        const buf = new Uint8Array(6);
        crypto.getRandomValues(buf);
        let out = '';
        for (let i = 0; i < 6; i++) out += alphabet[buf[i] % alphabet.length];
        return out;
      };
      const efRaceHashPw = async (pw: string): Promise<string> => {
        const clean = pw.trim().slice(0, 24);
        if (!clean) return '';
        const saltBytes = new Uint8Array(12);
        crypto.getRandomValues(saltBytes);
        const saltHex = Array.from(saltBytes).map((b) => b.toString(16).padStart(2, '0')).join('');
        const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`bs_pw:${saltHex}:${clean}`));
        const hashHex = Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
        return `${saltHex}:${hashHex}`;
      };
      const efRaceVerifyPw = async (pw: string, stored: string): Promise<boolean> => {
        if (!stored) return true;
        const [saltHex, expectedHex] = stored.split(':');
        if (!saltHex || !expectedHex) return false;
        const clean = pw.trim().slice(0, 24);
        const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`bs_pw:${saltHex}:${clean}`));
        const actualHex = Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
        return actualHex === expectedHex;
      };
      const efNormUpgrades = (raw: unknown): Record<'aero' | 'cooling' | 'ers' | 'pitcrew', number> => {
        const out = { aero: 0, cooling: 0, ers: 0, pitcrew: 0 };
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
        const obj = raw as Record<string, unknown>;
        for (const s of RACE_UPGRADES_CATALOG) {
          out[s.id] = Math.max(0, Math.min(s.maxLevel, Math.trunc(Number(obj[s.id]) || 0)));
        }
        return out;
      };
      const efNormTrack = (raw: unknown) =>
        raw === 'industrial' ||
        raw === 'avenue' ||
        raw === 'mountain' ||
        raw === 'port' ||
        raw === 'highway' ||
        raw === 'canyon' ||
        raw === 'monaco' ||
        raw === 'desert' ||
        raw === 'tokyo' ||
        raw === 'nordic'
          ? raw
          : 'avenue';
      const efNormWeatherPreset = (raw: unknown) =>
        raw === 'dry' || raw === 'mixed' || raw === 'wet' || raw === 'auto' ? raw : 'auto';
      const efNormClass = (raw: unknown) => (raw === 'D' || raw === 'B' || raw === 'S' || raw === 'all' ? raw : 'all');
      const efNormMode = (raw: unknown) => (raw === 'practice' ? 'practice' : 'ranked');
      const efNormTire = (raw: unknown) => (raw === 'soft' || raw === 'medium' || raw === 'hard' || raw === 'wet' ? raw : 'medium');
      const efNormPace = (raw: unknown) => (raw === 'conserve' || raw === 'balanced' || raw === 'push' ? raw : 'balanced');
      const efNormPerk = (raw: unknown) => (raw === 'fast_pit' || raw === 'cold_rubber' || raw === 'launch_control' || raw === 'regen_pro' ? raw : 'fast_pit');
      const efRankTitle = (mmr: number) => {
        if (mmr >= 1650) return { ru: 'Легенда Гран-При', en: 'Grand Prix Legend' };
        if (mmr >= 1400) return { ru: 'Мастер Пит-Уолла', en: 'Pit-Wall Strategist' };
        if (mmr >= 1200) return { ru: 'Стрит-Профи', en: 'Street Pro' };
        if (mmr >= 1050) return { ru: 'Уличный пилот', en: 'Street Racer' };
        return { ru: 'Картингист', en: 'Kart Rookie' };
      };
      const efPickCar = (reqId: unknown, highestCarId: string, carClass: string): string => {
        const idx = RACE_CAR_ORDER.indexOf(highestCarId as any);
        const unlocked = RACE_CAR_ORDER.slice(0, (idx >= 0 ? idx : 0) + 1);
        const allow = (id: string) => carClass === 'all' || RACE_CAR_SPECS[id]?.carClass === carClass;
        if (typeof reqId === 'string' && unlocked.includes(reqId as any) && allow(reqId)) return reqId;
        for (let i = unlocked.length - 1; i >= 0; i--) {
          if (allow(unlocked[i])) return unlocked[i];
        }
        if (carClass === 'B') return 'car_sedan_old';
        if (carClass === 'S') return 'car_coupe';
        return unlocked[unlocked.length - 1] || 'car_none';
      };
      const efBuildForecast = (trackId: string, seed: number, weatherPreset: string = 'auto') => {
        const track = RACE_TRACKS[trackId] || RACE_TRACKS.avenue;
        const preset = efNormWeatherPreset(weatherPreset);
        const w1End = Math.max(4, Math.floor(track.totalLaps / 3));
        const w2End = Math.max(w1End + 3, Math.floor((track.totalLaps * 2) / 3));
        if (preset === 'dry') {
          return [
            { fromLap: 1, toLap: w1End, weather: 'dry', rainChancePct: 5 },
            { fromLap: w1End + 1, toLap: w2End, weather: 'dry', rainChancePct: 5 },
            { fromLap: w2End + 1, toLap: track.totalLaps, weather: 'dry', rainChancePct: 5 },
          ];
        }
        if (preset === 'wet') {
          return [
            { fromLap: 1, toLap: w1End, weather: 'rain', rainChancePct: 88 },
            { fromLap: w1End + 1, toLap: w2End, weather: 'rain', rainChancePct: 92 },
            { fromLap: w2End + 1, toLap: track.totalLaps, weather: 'rain', rainChancePct: 90 },
          ];
        }
        const h = (n: number) => Math.abs((Math.imul(seed + n * 2654435761, 1597334677) >>> 0) % 100);
        const w1 = h(1); const w2 = h(2); const w3 = h(3);
        if (preset === 'mixed') {
          const rainInMid = w2 % 2 === 0;
          const startW = w1 < 45 ? 'cloudy' : 'dry';
          const midW = rainInMid ? 'rain' : 'cloudy';
          const lateW = rainInMid ? (w3 < 55 ? 'dry' : 'cloudy') : 'rain';
          return [
            { fromLap: 1, toLap: w1End, weather: startW, rainChancePct: startW === 'cloudy' ? 32 : 18 },
            { fromLap: w1End + 1, toLap: w2End, weather: midW, rainChancePct: midW === 'rain' ? 82 : 42 },
            { fromLap: w2End + 1, toLap: track.totalLaps, weather: lateW, rainChancePct: lateW === 'rain' ? 86 : lateW === 'cloudy' ? 36 : 16 },
          ];
        }
        const midRain = Math.min(92, Math.max(8, Math.round(track.baseRainChance + (w2 % 35) - 12)));
        const lateRain = Math.min(90, Math.max(8, Math.round(track.baseRainChance + (w3 % 30) - 10)));
        const sw = track.baseRainChance >= 72
          ? (w1 < 50 ? 'rain' : 'cloudy')
          : (w1 < Math.round(track.baseRainChance * 0.4) ? 'cloudy' : 'dry');
        const mw = midRain >= 52 ? 'rain' : midRain >= 32 ? 'cloudy' : 'dry';
        const lw = lateRain >= 56 ? 'rain' : lateRain >= 35 ? 'cloudy' : 'dry';
        return [
          { fromLap: 1, toLap: w1End, weather: sw, rainChancePct: sw === 'rain' ? Math.max(60, track.baseRainChance - 10) : sw === 'cloudy' ? 28 : 10 },
          { fromLap: w1End + 1, toLap: w2End, weather: mw, rainChancePct: midRain },
          { fromLap: w2End + 1, toLap: track.totalLaps, weather: lw, rainChancePct: lateRain },
        ];
      };
      const efDefenseStrength = (car: any, carClass: string) => {
        const raw = typeof car?.defense === 'number' ? car.defense : 88;
        const eff = carClass === 'all' ? 88 + (raw - 88) * 0.6 : raw;
        return Math.max(0.25, Math.min(0.95, (eff - 72) / 28));
      };
      const efStepTick = (state: any, tickAtMs: number) => {
        const next = JSON.parse(JSON.stringify(state));
        const track = RACE_TRACKS[next.trackId] || RACE_TRACKS.avenue;
        next.tick += 1;
        next.lastTickAtMs = tickAtMs;
        const dtSec = RACE_TICK_MS / 1000;
        const tickScale = RACE_TICK_MS / 1500;
        const leaderLap = Math.min(track.totalLaps, Math.max(1, ...next.racers.map((r: any) => r.lap + 1)));
        const win = (next.forecast || []).find((w: any) => leaderLap >= w.fromLap && leaderLap <= w.toLap) || next.forecast?.[next.forecast.length - 1];
        const prevW = next.weather;
        if (win) {
          if (win.weather === 'rain') next.rainLevel = Math.min(0.85, Number((next.rainLevel + 0.08 * tickScale).toFixed(3)));
          else if (win.weather === 'cloudy') next.rainLevel = Number((next.rainLevel + (0.2 - next.rainLevel) * 0.25 * tickScale).toFixed(3));
          else next.rainLevel = Math.max(0, Number((next.rainLevel - 0.07 * tickScale).toFixed(3)));
          next.weather = next.rainLevel >= 0.38 ? 'rain' : next.rainLevel >= 0.14 ? 'cloudy' : 'dry';
        }
        const pushFeed = (lap: number, ru: string, en: string) => {
          const id = (next.feed?.[0]?.id || 0) + 1;
          next.feed = [{ id, lap, ru, en }, ...(next.feed || [])].slice(0, 20);
        };
        if (prevW !== 'rain' && next.weather === 'rain') pushFeed(leaderLap, '🌧️ Пошёл дождь! Слики теряют сцепление!', '🌧️ Rain arrived! Slicks lose grip!');
        else if (prevW === 'rain' && next.weather !== 'rain') pushFeed(leaderLap, '☀️ Трасса подсыхает — пора на слики!', '☀️ Track drying — switch to slicks!');
        if (typeof next.safetyCarTicks !== 'number') next.safetyCarTicks = 0;
        if (typeof next.safetyCarCount !== 'number') next.safetyCarCount = 0;
        if (next.safetyCarReason === undefined) next.safetyCarReason = null;
        const canDeploySc = next.safetyCarTicks === 0 && next.safetyCarCount < 1 && leaderLap >= 3 && leaderLap <= track.totalLaps - 2;
        if (canDeploySc && next.rainLevel >= 0.62) {
          const slicksInStorm = next.racers.filter((r: any) => !r.finished && r.pitRemainingTicks === 0 && r.tireCompound !== 'wet').length;
          if (slicksInStorm >= 2) {
            const raceSeed = Math.trunc((next.lastTickAtMs || 0) / 1000) >>> 0;
            const stormHash = Math.imul(((next.tick + 71) ^ raceSeed) * 1103515245, 2654435761) >>> 0;
            if ((stormHash % 100) < 6) {
              next.safetyCarTicks = RACE_SAFETY_CAR_TICKS; next.safetyCarReason = 'storm'; next.safetyCarCount += 1;
              pushFeed(leaderLap, '🟡 Машина безопасности! Ливень и аквапланирование — обгоны запрещены, выгодный пит-стоп!', '🟡 Safety Car deployed! Aquaplaning hazard — no overtaking, cheap pit window!');
            }
          }
        }
        const scActive = next.safetyCarTicks > 0;
        const sortedPrev = [...next.racers].sort((a: any, b: any) => b.totalDistanceM - a.totalDistanceM).map((r: any) => ({ ...r }));
        const slotToNewTotal = new Map<number, number>();
        const racersInOrder = [...next.racers].sort((a: any, b: any) => b.totalDistanceM - a.totalDistanceM);
        for (const racer of racersInOrder) {
          if (typeof racer.ersDefendTicks !== 'number') racer.ersDefendTicks = 0;
          if (typeof racer.punctured !== 'boolean') racer.punctured = false;
          if (racer.bestLapMs === undefined) racer.bestLapMs = null;
          if (typeof racer.lapStartMs !== 'number') racer.lapStartMs = 0;
          if (racer.finished) { racer.inSlipstream = false; slotToNewTotal.set(racer.slot, racer.totalDistanceM); continue; }
          if (racer.isBot && racer.pitRemainingTicks === 0) {
            const lapsLeft = track.totalLaps - racer.lap;
            const isRain = next.rainLevel >= 0.38;
            if (!racer.pitQueuedCompound) {
              if (racer.punctured && lapsLeft >= 1) racer.pitQueuedCompound = isRain ? 'wet' : lapsLeft <= 6 ? 'soft' : 'medium';
              else if (scActive && next.safetyCarTicks >= 4 && lapsLeft >= 3 && (racer.tireWear <= 56 || (isRain && racer.tireCompound !== 'wet') || (!isRain && racer.tireCompound === 'wet'))) racer.pitQueuedCompound = isRain ? 'wet' : lapsLeft <= 6 ? 'soft' : 'medium';
              else if (isRain && racer.tireCompound !== 'wet' && lapsLeft >= 2) racer.pitQueuedCompound = 'wet';
              else if (!isRain && racer.tireCompound === 'wet' && lapsLeft >= 2) racer.pitQueuedCompound = lapsLeft <= 5 ? 'soft' : 'medium';
              else if (racer.tireWear <= 24 && lapsLeft >= 2) racer.pitQueuedCompound = lapsLeft <= 6 ? 'soft' : 'medium';
            }
            if (scActive || racer.tireTemp >= 90 || (racer.tireWear < 16 && lapsLeft > 1) || (racer.tireWear < 34 && lapsLeft <= 2)) racer.pace = 'conserve';
            else if (!racer.punctured && racer.tireTemp <= 76 && racer.tireWear >= 38 && (racer.botStyle === 'aggressive' || racer.position > 1)) racer.pace = 'push';
            else racer.pace = 'balanced';
            if (!scActive && racer.ersBoostTicks === 0 && racer.ersDefendTicks === 0 && !racer.pitQueuedCompound && !racer.punctured) {
              const bIdx = sortedPrev.findIndex((x: any) => x.slot === racer.slot);
              const carBehind = bIdx >= 0 && bIdx + 1 < sortedPrev.length ? sortedPrev[bIdx + 1] : null;
              const gapBehind = carBehind ? racer.totalDistanceM - carBehind.totalDistanceM : 999;
              const wantDef = carBehind && !carBehind.finished && gapBehind >= 4 && gapBehind <= 34 && racer.ers >= RACE_ERS_DEFEND_COST + 12 && ((carBehind.ersBoostTicks || 0) > 0 || (next.tick + racer.slot) % 5 === 0);
              if (wantDef) {
                racer.ers = Number(Math.max(0, racer.ers - RACE_ERS_DEFEND_COST).toFixed(1));
                racer.ersDefendTicks = Math.max(3, Math.round(4.5 / dtSec));
              } else if (racer.ers >= 45 && (racer.position > 1 || lapsLeft <= 2)) {
                racer.ers = Number(Math.max(0, racer.ers - RACE_ERS_BOOST_COST).toFixed(1));
                racer.ersBoostTicks = Math.max(3, Math.round(4.5 / dtSec));
              }
            }
          }
          racer.currentLapTicks += 1;
          if (racer.pitRemainingTicks > 0) {
            racer.pitRemainingTicks -= 1; racer.lastSpeedMs = 0; racer.inSlipstream = false; racer.ersDefendTicks = 0;
            if (racer.pitRemainingTicks === 0 && racer.pitQueuedCompound) {
              racer.tireCompound = racer.pitQueuedCompound; racer.pitQueuedCompound = null;
              racer.tireWear = 100; racer.tireTemp = 58; racer.punctured = false; racer.pitStopsCount += 1;
            }
            slotToNewTotal.set(racer.slot, racer.totalDistanceM);
            continue;
          }
          const car = RACE_CAR_SPECS[racer.carId] || RACE_CAR_SPECS.car_none;
          const upg = efNormUpgrades(racer.upgrades);
          const effTop = next.carClass === 'all' ? 91 + (car.topSpeed - 91) * 0.35 : car.topSpeed;
          const effCorner = next.carClass === 'all' ? 90 + (car.cornering - 90) * 0.55 : car.cornering;
          const carMul = (effTop * track.straightWeight + effCorner * track.cornerWeight) / 92;
          const aeroMul = 1 + upg.aero * 0.011;
          let compoundMul = 1.0; let baseWear = 1.58;
          if (racer.tireCompound === 'soft') { compoundMul = 1.044; baseWear = 2.13; }
          else if (racer.tireCompound === 'medium') { compoundMul = 1.008; baseWear = 1.58; }
          else if (racer.tireCompound === 'hard') { compoundMul = 0.986; baseWear = 0.96; }
          else if (racer.tireCompound === 'wet') { compoundMul = next.rainLevel >= 0.3 ? 0.995 : 0.905; baseWear = next.rainLevel >= 0.3 ? 1.62 : 3.45; }
          if (next.rainLevel >= 0.32 && racer.tireCompound !== 'wet') {
            const wetSave = ((next.carClass === 'all' ? 90 + (car.wetGrip - 90) * 0.7 : car.wetGrip) - 80) * 0.0022;
            compoundMul -= Math.max(0.06, next.rainLevel * 0.28 - wetSave);
          } else if (next.rainLevel >= 0.32 && racer.tireCompound === 'wet') {
            compoundMul += Math.max(0, (car.wetGrip - 85) * 0.0018);
          }
          let paceMul = 1.0; let wearPace = 1.0; let tempDelta = 0;
          if (scActive) { wearPace = 0.42; tempDelta = -1.4; }
          else if (racer.pace === 'push') { paceMul = 1.042; wearPace = 1.42; tempDelta = 3.3; }
          else if (racer.pace === 'conserve') { paceMul = 0.96; wearPace = 0.62; tempDelta = -3.1; }
          else tempDelta = racer.tireTemp > 72 ? -0.9 : racer.tireTemp < 62 ? 0.9 : 0;
          if (next.rainLevel >= 0.32) tempDelta -= 1.2;
          const coolF = Math.max(0.55, 1 - upg.cooling * 0.045 - (racer.perk === 'cold_rubber' ? 0.2 : 0));
          if (tempDelta > 0) tempDelta *= coolF;
          racer.tireTemp = Math.max(24, Math.min(115, Number((racer.tireTemp + tempDelta * tickScale).toFixed(1))));
          let tempMul = 1.0; let overWear = 1.0;
          if (racer.tireTemp > 92) { tempMul = Math.max(0.88, 1 - (racer.tireTemp - 92) * 0.0055); overWear = 1.35; }
          else if (racer.tireTemp < 42) { tempMul = Math.max(0.93, 1 - (42 - racer.tireTemp) * 0.003); }
          const carTireF = 100 / Math.max(70, car.tireSave);
          racer.tireWear = Math.max(0, Number((racer.tireWear - baseWear * track.wearMul * wearPace * overWear * coolF * carTireF * tickScale).toFixed(1)));
          if (!scActive && racer.tireWear < 15 && !racer.punctured) {
            let riskPct = 0;
            if (racer.tireWear < 6) riskPct = 28;
            else if (racer.pace === 'push' || racer.tireTemp > 92) riskPct = 18;
            else if (racer.tireWear < 11) riskPct = 7;
            if (riskPct > 0) {
              const pHash = Math.imul((next.tick + 13) * 48271 ^ (racer.slot + 31) * 16807, 2654435761) >>> 0;
              if ((pHash % 100) < riskPct) {
                racer.punctured = true; racer.ersBoostTicks = 0; racer.ersDefendTicks = 0;
                pushFeed(Math.min(track.totalLaps, racer.lap + 1), `💥 Прокол шины у ${racer.nick}! Темп резко упал — срочно в боксы!`, `💥 Tyre puncture for ${racer.nick}! Pace dropped — box immediately!`);
                if (next.safetyCarTicks === 0 && next.safetyCarCount < 1 && leaderLap >= 3 && leaderLap <= track.totalLaps - 2) {
                  const raceSeed = Math.trunc((next.lastTickAtMs || 0) / 1000) >>> 0;
                  const scHash = Math.imul(((next.tick + 97) ^ raceSeed) * 2246822519 ^ (racer.slot + 7), 3266489917) >>> 0;
                  if ((scHash % 100) < 35) {
                    next.safetyCarTicks = RACE_SAFETY_CAR_TICKS; next.safetyCarReason = 'debris'; next.safetyCarCount += 1;
                    pushFeed(Math.min(track.totalLaps, racer.lap + 1), '🟡 Машина безопасности! Обломки покрышки на трассе — обгоны запрещены, выгодный пит-стоп!', '🟡 Safety Car deployed! Tyre debris on track — no overtaking, cheap pit window!');
                  }
                }
              }
            }
          }
          const cliffMul = racer.tireWear <= 25 ? Math.max(0.76, 1 - ((25 - racer.tireWear) / 25) * 0.22) : 1.0;
          const puncMul = racer.punctured ? 0.66 : 1.0;
          const ersUpg = 1 + upg.ers * 0.06; const regenPerk = racer.perk === 'regen_pro' ? 1.3 : 1.0;
          const wasBoosting = !scActive && racer.ersBoostTicks > 0;
          let ersMul = 1.0;
          if (scActive) {
            racer.ersBoostTicks = 0; racer.ersDefendTicks = 0;
            racer.ers = Math.min(100, Number((racer.ers + 2.2 * ersUpg * regenPerk * tickScale).toFixed(1)));
          } else if (racer.ersBoostTicks > 0) { ersMul = 1.085 + upg.ers * 0.007; racer.ersBoostTicks -= 1; racer.ersDefendTicks = 0; }
          else if (racer.ersDefendTicks > 0) { ersMul = 1.0; racer.ersDefendTicks -= 1; }
          else {
            const baseCh = racer.pace === 'conserve' ? 5.2 : racer.pace === 'balanced' ? 2.6 : 1.2;
            racer.ers = Math.min(100, Number((racer.ers + baseCh * ersUpg * regenPerk * tickScale).toFixed(1)));
          }
          const myIdx = sortedPrev.findIndex((x: any) => x.slot === racer.slot);
          let slipMul = 1.0; racer.inSlipstream = false;
          if (!scActive && myIdx > 0 && !racer.punctured) {
            const ahead = sortedPrev[myIdx - 1];
            const gapM = ahead.totalDistanceM - racer.totalDistanceM;
            if (gapM >= 6 && gapM <= 82 && !ahead.finished && ahead.pitRemainingTicks === 0) {
              const aheadSpec = RACE_CAR_SPECS[ahead.carId] || RACE_CAR_SPECS.car_none;
              const defStr = efDefenseStrength(aheadSpec, next.carClass);
              const prox = Math.max(0.15, 1 - Math.max(0, gapM - 10) / 76);
              const rawSlip = 0.036 * (0.65 + track.straightWeight * 0.55) * prox;
              const aheadDef = (ahead.ersDefendTicks || 0) > 0;
              const blockF = aheadDef ? 1.0 : defStr * 0.16;
              const effSlip = rawSlip * (1 - blockF);
              slipMul = 1 + effSlip;
              racer.inSlipstream = effSlip >= 0.006;
              if (aheadDef && gapM <= 40 && wasBoosting) {
                const ersBlockF = Math.min(0.9, 0.72 + defStr * 0.18);
                const rawErsB = Math.max(0, ersMul - 1);
                ersMul = 1 + rawErsB * (1 - ersBlockF);
                const liveAhead = next.racers.find((x: any) => x.slot === ahead.slot);
                if (liveAhead && !liveAhead.finished) {
                  liveAhead.ers = Math.min(100, Number((liveAhead.ers + 2.0 * tickScale).toFixed(1)));
                  const curLap = Math.min(track.totalLaps, liveAhead.lap + 1);
                  const recentBlk = Array.isArray(next.feed) && next.feed.slice(-2).some((f: any) => f.lap === curLap && String(f.ru || '').includes(`🛡️ ${liveAhead.nick}`));
                  if (!recentBlk) {
                    pushFeed(curLap, `🛡️ ${liveAhead.nick} перекрыл траекторию — ERS-атака ${racer.nick} отбита!`, `🛡️ ${liveAhead.nick} held the inside line — ${racer.nick}'s ERS attack blocked!`);
                  }
                }
              }
              if (!wasBoosting && racer.ersDefendTicks === 0 && !aheadDef) {
                racer.ers = Math.min(100, Number((racer.ers + 1.35 * regenPerk * tickScale).toFixed(1)));
              }
            }
          }
          const launchMul = !scActive && racer.perk === 'launch_control' && racer.lap === 0 ? 1.1 : 1.0;
          const hNoise = (Math.imul(next.tick * 73856093 ^ (racer.slot + 17) * 19349663, 83492791) >>> 0);
          const noise = ((hNoise % 1000) / 1000 - 0.5) * 0.018;
          let speedMs = 108 * carMul * aeroMul * compoundMul * paceMul * tempMul * cliffMul * puncMul * ersMul * slipMul * launchMul * (1 + noise);
          const prevTot = racer.totalDistanceM;
          let advM = speedMs * dtSec;
          if (scActive) {
            const scBase = racer.punctured ? 58 : 70;
            const aheadOnTrack = sortedPrev.slice(0, Math.max(0, myIdx)).reverse().find((x: any) => !x.finished && x.pitRemainingTicks === 0);
            if (!aheadOnTrack) {
              speedMs = scBase; advM = speedMs * dtSec;
            } else {
              const aheadNew = slotToNewTotal.get(aheadOnTrack.slot) ?? (aheadOnTrack.totalDistanceM + 70 * dtSec);
              const gapPrev = aheadOnTrack.totalDistanceM - prevTot;
              const catchSpd = racer.punctured ? 58 : gapPrev > 24 ? Math.min(90, 70 + (gapPrev - 24) * 0.28) : 70;
              const maxTot = Math.max(prevTot + 20 * dtSec, aheadNew - 12);
              advM = Math.min(catchSpd * dtSec, Math.max(20 * dtSec, maxTot - prevTot));
              speedMs = advM / dtSec;
            }
          }
          racer.lastSpeedMs = Number(speedMs.toFixed(1));
          racer.lapDistanceM += advM;
          racer.totalDistanceM = prevTot + advM;
          slotToNewTotal.set(racer.slot, racer.totalDistanceM);
          if (racer.lapDistanceM >= track.lapLengthM) {
            const over = racer.lapDistanceM - track.lapLengthM;
            const frac = Math.max(0.02, Math.min(1, 1 - over / Math.max(1, advM)));
            const crossMs = Math.round(((next.tick - 1) + frac) * RACE_TICK_MS);
            const lapDurMs = Math.max(3500, crossMs - (racer.lapStartMs || 0));
            racer.lapStartMs = crossMs;
            racer.lap += 1;
            if (!scActive) {
              if (racer.bestLapMs === null || lapDurMs < racer.bestLapMs) racer.bestLapMs = lapDurMs;
              if (racer.bestLapTicks === null || racer.currentLapTicks < racer.bestLapTicks) racer.bestLapTicks = racer.currentLapTicks;
              if (next.fastestLapMs == null || lapDurMs < next.fastestLapMs) {
                const prevFast = next.fastestLapMs;
                next.fastestLapMs = lapDurMs; next.fastestLapSlot = racer.slot;
                if (racer.lap >= 3 && (prevFast == null || prevFast - lapDurMs >= 120)) {
                  const lt = efRaceFmtLap(lapDurMs);
                  pushFeed(Math.min(track.totalLaps, racer.lap), `⚡ Лучший круг: ${racer.nick} (${lt})!`, `⚡ Fastest lap: ${racer.nick} (${lt})!`);
                }
              }
            }
            racer.currentLapTicks = 0;
            if (racer.lap >= track.totalLaps) {
              racer.finished = true; racer.lap = track.totalLaps; racer.lapDistanceM = track.lapLengthM;
              racer.finishTimeMs = crossMs; racer.ersBoostTicks = 0; racer.ersDefendTicks = 0; racer.inSlipstream = false;
              if (next.racers.filter((x: any) => x.finished).length === 1) {
                pushFeed(track.totalLaps, `🏁 ${racer.nick} пересекает финиш первым!`, `🏁 ${racer.nick} takes the flag!`);
              }
            } else if (racer.pitQueuedCompound) {
              racer.lapDistanceM = 0;
              const basePitSec = 4.5 - (upg.pitcrew || 0) * 0.3 - (racer.perk === 'fast_pit' ? 1.2 : 0);
              racer.pitRemainingTicks = Math.max(1, Math.round(Math.max(1.5, basePitSec) / dtSec));
              racer.ersBoostTicks = 0; racer.ersDefendTicks = 0; racer.inSlipstream = false;
              const ruTire = racer.pitQueuedCompound === 'soft' ? 'Софт' : racer.pitQueuedCompound === 'hard' ? 'Хард' : racer.pitQueuedCompound === 'wet' ? 'Дождь' : 'Медиум';
              pushFeed(racer.lap + 1, `🔧 ${racer.nick} в боксах (${ruTire})`, `🔧 ${racer.nick} pits`);
            } else {
              racer.lapDistanceM = over;
            }
          }
        }
        if (scActive && next.safetyCarTicks > 0) {
          next.safetyCarTicks -= 1;
          if (next.safetyCarTicks <= 0) {
            next.safetyCarTicks = 0; next.safetyCarReason = null;
            pushFeed(leaderLap, '🟢 Машина безопасности уходит в боксы — зелёный флаг, рестарт!', '🟢 Safety Car in — green flag racing resumes!');
          }
        }
        const ordered = [...next.racers].sort((a: any, b: any) => {
          if (a.finished && b.finished) return (a.finishTimeMs || 0) - (b.finishTimeMs || 0);
          if (a.finished !== b.finished) return a.finished ? -1 : 1;
          return b.totalDistanceM - a.totalDistanceM;
        });
        const lead = ordered[0];
        ordered.forEach((r: any, idx: number) => {
          const prevPos = r.position;
          r.position = idx + 1;
          if (idx === 0) r.gapToLeaderSec = 0;
          else if (r.finished && lead.finished) r.gapToLeaderSec = Number((((r.finishTimeMs || 0) - (lead.finishTimeMs || 0)) / 1000).toFixed(2));
          else r.gapToLeaderSec = Number((Math.max(0, lead.totalDistanceM - r.totalDistanceM) / Math.max(60, r.lastSpeedMs || 105)).toFixed(2));
          if (prevPos > 1 && r.position === 1 && next.tick > 2 && !r.finished) {
            pushFeed(Math.min(track.totalLaps, r.lap + 1), `🔥 ${r.nick} выходит в лидеры!`, `🔥 ${r.nick} takes the lead!`);
          }
        });
        const humans = next.racers.filter((r: any) => !r.isBot);
        const allHumansFin = humans.length > 0 && humans.every((r: any) => r.finished);
        const firstFin = next.racers.filter((r: any) => r.finished && r.finishTimeMs !== null).sort((a: any, b: any) => (a.finishTimeMs || 0) - (b.finishTimeMs || 0))[0];
        const ticksSinceFirst = firstFin?.finishTimeMs ? next.tick - Math.round(firstFin.finishTimeMs / RACE_TICK_MS) : 0;
        const ended = allHumansFin || next.racers.every((r: any) => r.finished) || ticksSinceFirst >= RACE_FINISH_GRACE_TICKS || next.tick >= RACE_MAX_TICKS;
        if (ended) {
          const baseEnd = next.tick * RACE_TICK_MS;
          ordered.forEach((r: any, idx: number) => {
            if (!r.finished) { r.finished = true; r.finishTimeMs = baseEnd + Math.round(r.gapToLeaderSec * 1000) + idx * 50; }
          });
        }
        return { state: next, raceEnded: ended };
      };
      const efPopulateBotsAndStart = (state: any, nowMs: number) => {
        const next = JSON.parse(JSON.stringify(state));
        const used = new Set(next.racers.map((r: any) => r.slot));
        const allow = (id: string) => next.carClass === 'all' || RACE_CAR_SPECS[id]?.carClass === next.carClass;
        const pool = RACE_CAR_ORDER.filter(allow);
        const bots = [
          { nick: 'Витя Турбо', avatar: '🦊', style: 'aggressive', perk: 'launch_control' },
          { nick: 'Анна Апекс', avatar: '🐱', style: 'balanced', perk: 'fast_pit' },
          { nick: 'Серега Дрифт', avatar: '🐺', style: 'saver', perk: 'cold_rubber' },
        ];
        if (next.fillBots || next.racers.length < 2) {
          let bi = 0;
          for (let s = 0; s < 4; s++) {
            if (used.has(s)) continue;
            const bp = bots[bi++ % bots.length];
            const botCar = pool[(s + (next.tick || 0)) % pool.length] || 'car_beater';
            const stTire = next.weather === 'rain' ? 'wet' : bp.style === 'aggressive' ? 'soft' : bp.style === 'saver' ? 'hard' : 'medium';
            next.racers.push({
              slot: s, userId: null, isBot: true, nick: bp.nick, avatar: bp.avatar, carId: botCar,
              carClass: RACE_CAR_SPECS[botCar]?.carClass || 'D', upgrades: { aero: 1, cooling: 1, ers: 1, pitcrew: 1 },
              perk: bp.perk, startTire: stTire, ready: true, joinedAtMs: nowMs, lastSeenMs: nowMs,
              position: s + 1, lap: 0, lapDistanceM: 0, totalDistanceM: 0, lastSpeedMs: 0,
              tireCompound: stTire, tireWear: 100, tireTemp: 62, pace: bp.style === 'aggressive' ? 'push' : 'balanced',
              ers: bp.perk === 'launch_control' ? 55 : 30, ersBoostTicks: 0, ersDefendTicks: 0, punctured: false, inSlipstream: false,
              pitQueuedCompound: null, pitRemainingTicks: 0, pitStopsCount: 0,
              finished: false, finishTimeMs: null, gapToLeaderSec: 0, bestLapTicks: null, bestLapMs: null, lapStartMs: 0, currentLapTicks: 0, botStyle: bp.style,
            });
          }
        }
        next.racers.sort((a: any, b: any) => a.slot - b.slot);
        next.racers.forEach((r: any, idx: number) => {
          r.position = idx + 1; r.lap = 0; r.lapDistanceM = Math.max(0, 18 - idx * 6); r.totalDistanceM = r.lapDistanceM;
          r.tireCompound = r.startTire; r.tireWear = 100; r.tireTemp = 62;
          r.pace = r.isBot && r.botStyle === 'aggressive' ? 'push' : 'balanced';
          r.ers = r.perk === 'launch_control' ? 55 : 30; r.ersBoostTicks = 0; r.ersDefendTicks = 0; r.punctured = false; r.inSlipstream = false;
          r.pitQueuedCompound = null; r.pitRemainingTicks = 0; r.pitStopsCount = 0;
          r.finished = false; r.finishTimeMs = null; r.gapToLeaderSec = idx * 0.15;
          r.bestLapTicks = null; r.bestLapMs = null; r.lapStartMs = 0; r.currentLapTicks = 0;
        });
        next.tick = 0; next.lastTickAtMs = nowMs; next.fastestLapSlot = null; next.fastestLapMs = null;
        next.safetyCarTicks = 0; next.safetyCarReason = null; next.safetyCarCount = 0;
        next.feed = [{ id: 1, lap: 1, ru: '🚦 Огни погасли! Гонка началась!', en: '🚦 Lights out!' }];
        return next;
      };
      const efApplyRaceCashMutation = async (
        targetUserId: number,
        balanceDelta: number,
        requireSufficient = false
      ): Promise<{ ok: true; balance: number; adminRevision: number } | { ok: false; error: string }> => {
        const [{ data: saveRow }, { data: playerRow }] = await Promise.all([
          db.from('saves').select('state, coins').eq('user_id', targetUserId).maybeSingle(),
          db.from('players').select('balance').eq('user_id', targetUserId).maybeSingle(),
        ]);
        const stateObj: Record<string, unknown> =
          saveRow?.state && typeof saveRow.state === 'object' && !Array.isArray(saveRow.state)
            ? { ...(saveRow.state as Record<string, unknown>) }
            : { balance: Number(playerRow?.balance ?? 100), holdings: {} };
        const fallbackBal = Number.isFinite(Number(stateObj.balance))
          ? Number(stateObj.balance)
          : Number(playerRow?.balance ?? 100);
        const prevBal = Math.max(0, fallbackBal);
        if (requireSufficient && balanceDelta < 0 && prevBal + balanceDelta < -0.005) {
          return { ok: false, error: 'insufficient_balance' };
        }
        const nextBal = Math.max(0, Number((prevBal + balanceDelta).toFixed(2)));
        const nextAdminRev = Math.max(0, Math.floor(Number(stateObj.adminRevision) || 0)) + 1;
        const nextSaveSeq = Math.max(0, Math.floor(Number(stateObj.saveSeq) || 0)) + 1;
        const nextState: Record<string, unknown> = {
          ...stateObj,
          balance: nextBal,
          adminRevision: nextAdminRev,
          saveSeq: nextSaveSeq,
        };
        const nowIso = new Date().toISOString();
        const { error: upsertErr } = await db.from('saves').upsert(
          {
            user_id: targetUserId,
            state: nextState,
            coins: Array.isArray(saveRow?.coins) ? saveRow.coins : [],
            updated_at: nowIso,
          },
          { onConflict: 'user_id' }
        );
        if (upsertErr) return { ok: false, error: 'save_update_failed' };
        await db.from('players').update({ balance: nextBal, updated_at: nowIso }).eq('user_id', targetUserId);
        return { ok: true, balance: nextBal, adminRevision: nextAdminRev };
      };
      const efLoadRaceEconomy = async (uid: number) => {
        const [{ data: p }, { data: s }] = await Promise.all([
          db.from('players').select('display_name, avatar, balance, race_mmr, race_wins, race_podiums, race_games, race_upgrades, race_rewards_today, race_reward_day').eq('user_id', uid).maybeSingle(),
          db.from('saves').select('state').eq('user_id', uid).maybeSingle(),
        ]);
        const st = (s?.state && typeof s.state === 'object' ? s.state : {}) as Record<string, unknown>;
        const today = efRaceToday();
        const rewardsToday = p?.race_reward_day === today ? Math.max(0, Number(p.race_rewards_today) || 0) : 0;
        const highestCarId = typeof st.carId === 'string' && RACE_CAR_SPECS[st.carId] ? st.carId : 'car_none';
        const rawBal = Number.isFinite(Number(st.balance)) ? Number(st.balance) : Number(p?.balance ?? 0);
        return {
          displayName: String(p?.display_name || 'Гонщик'),
          avatar: String(p?.avatar || '🏎️'),
          balance: Math.max(0, Number(rawBal.toFixed(2))),
          adminRevision: Math.max(0, Math.floor(Number(st.adminRevision) || 0)),
          mmr: Math.max(600, Number(p?.race_mmr) || 1000),
          wins: Math.max(0, Number(p?.race_wins) || 0),
          podiums: Math.max(0, Number(p?.race_podiums) || 0),
          games: Math.max(0, Number(p?.race_games) || 0),
          upgrades: efNormUpgrades(p?.race_upgrades),
          rewardsToday,
          dailyRewardCap: RACE_DAILY_REWARD_CAP,
          highestCarId,
        };
      };
      const efFinalizeRace = async (room: any, gs: any) => {
        if (gs.rewardsDistributed) return gs;
        const nextGs = { ...gs, rewardsDistributed: true };
        const humans = nextGs.racers.filter((r: any) => !r.isBot && r.userId > 0);
        const rankedOk = nextGs.mode === 'ranked' && humans.length >= 2;
        const today = efRaceToday();
        const participants: Array<{ userId: number; position: number; mmr: number }> = [];
        for (const hr of humans) {
          const { data: pr } = await db.from('players').select('race_mmr').eq('user_id', Number(hr.userId)).maybeSingle();
          participants.push({ userId: Number(hr.userId), position: hr.position, mmr: Math.max(600, Number(pr?.race_mmr) || 1000) });
        }
        const mmrDeltas: Record<number, number> = {};
        if (rankedOk && participants.length >= 2) {
          const k = participants.length >= 4 ? 22 : participants.length === 3 ? 24 : 28;
          for (const p of participants) {
            let ds = 0;
            for (const o of participants) {
              if (o.userId === p.userId) continue;
              const exp = 1 / (1 + Math.pow(10, (o.mmr - p.mmr) / 400));
              const act = p.position < o.position ? 1 : p.position > o.position ? 0 : 0.5;
              ds += k * (act - exp);
            }
            const nextM = Math.max(600, p.mmr + Math.round(ds / (participants.length - 1)));
            mmrDeltas[p.userId] = nextM - p.mmr;
          }
        }
        const fastestRacer = [...nextGs.racers]
          .filter((r: any) => typeof r.bestLapMs === 'number' && Number.isFinite(r.bestLapMs) && r.bestLapMs >= 3500)
          .sort((a: any, b: any) => (a.bestLapMs || 999999) - (b.bestLapMs || 999999))[0] || null;
        if (fastestRacer) {
          nextGs.fastestLapSlot = fastestRacer.slot;
          nextGs.fastestLapMs = fastestRacer.bestLapMs;
          if (rankedOk && !fastestRacer.isBot && fastestRacer.userId) {
            const fUid = Number(fastestRacer.userId);
            mmrDeltas[fUid] = (mmrDeltas[fUid] || 0) + RACE_FASTEST_LAP_MMR_BONUS;
          }
        }
        const trackId = efNormTrack(room.track_id || nextGs.trackId);
        const raceMode = efNormMode(room.mode || nextGs.mode);
        for (const hr of humans) {
          const uid = Number(hr.userId);
          const { data: pr } = await db.from('players').select('race_mmr, race_wins, race_podiums, race_games, race_rewards_today, race_reward_day').eq('user_id', uid).maybeSingle();
          if (!pr) continue;
          const usedToday = pr.race_reward_day === today ? Math.max(0, Number(pr.race_rewards_today) || 0) : 0;
          let nextRewardsToday = usedToday;
          if (rankedOk) {
            const prize = RACE_PRIZES_USD[Math.max(0, Math.min(3, hr.position - 1))] || 0;
            if (usedToday < RACE_DAILY_REWARD_CAP) {
              nextRewardsToday = usedToday + 1;
              if (prize > 0) await efApplyRaceCashMutation(uid, prize, false);
            }
          }
          await db.from('players').update({
            race_mmr: rankedOk ? Math.max(600, (Number(pr.race_mmr) || 1000) + (mmrDeltas[uid] || 0)) : (Number(pr.race_mmr) || 1000),
            race_wins: (Number(pr.race_wins) || 0) + (rankedOk && hr.position === 1 ? 1 : 0),
            race_podiums: (Number(pr.race_podiums) || 0) + (rankedOk && hr.position <= 3 ? 1 : 0),
            race_games: (Number(pr.race_games) || 0) + (rankedOk ? 1 : 0),
            race_favorite_car: hr.carId,
            race_rewards_today: nextRewardsToday,
            race_reward_day: today,
            updated_at: new Date().toISOString(),
          }).eq('user_id', uid);
          if (typeof hr.bestLapMs === 'number' && Number.isFinite(hr.bestLapMs) && hr.bestLapMs >= 3500) {
            const lapMs = Math.round(hr.bestLapMs);
            const carClass = RACE_CAR_SPECS[hr.carId]?.carClass || 'D';
            const { data: topRows } = await db
              .from('race_lap_records')
              .select('best_lap_ms')
              .eq('track_id', trackId)
              .eq('car_class', carClass)
              .order('best_lap_ms', { ascending: true })
              .limit(1);
            const prevTopMs =
              Array.isArray(topRows) && topRows[0]?.best_lap_ms != null
                ? Number(topRows[0].best_lap_ms)
                : null;
            const { data: exLap } = await db.from('race_lap_records').select('best_lap_ms').eq('user_id', uid).eq('track_id', trackId).eq('car_class', carClass).maybeSingle();
            if (!exLap || lapMs < Number(exLap.best_lap_ms)) {
              await db.from('race_lap_records').upsert({
                user_id: uid, track_id: trackId, car_class: carClass, car_id: hr.carId,
                best_lap_ms: lapMs, mode: raceMode, updated_at: new Date().toISOString(),
              }, { onConflict: 'user_id,track_id,car_class' });
            }
            if (prevTopMs !== null && lapMs < prevTopMs) {
              try {
                const sinceIso = new Date(Date.now() - 10 * 60 * 1000).toISOString();
                const { data: recentRec } = await db
                  .from('chat_messages')
                  .select('id')
                  .eq('channel', 'global')
                  .eq('role', 'system')
                  .eq('sender_name', 'CryptoHobo · Рекорд')
                  .gt('created_at', sinceIso)
                  .limit(1);
                if (!recentRec || recentRec.length === 0) {
                  const trackRu = RACE_TRACKS[trackId]?.ruName || trackId;
                  const recText = `🏆 ${hr.nick} побил абсолютный рекорд трассы «${trackRu}» (${carClass}): ${efRaceFmtLap(lapMs)} (было ${efRaceFmtLap(prevTopMs)})!`.slice(0, 195);
                  await db.from('chat_messages').insert({
                    channel: 'global',
                    clan_tag: '',
                    user_id: uid,
                    sender_name: 'CryptoHobo · Рекорд',
                    avatar: '🏆',
                    role: 'system',
                    text: recText,
                    message_frame_id: 'msg_default',
                  });
                }
              } catch {
                // Non-critical announcement
              }
            }
          }
        }
        const winner = [...nextGs.racers].sort((a: any, b: any) => a.position - b.position)[0];
        if (winner) {
          const flNote = fastestRacer?.bestLapMs
            ? ` ⚡ Лучший круг: ${fastestRacer.nick} (${efRaceFmtLap(fastestRacer.bestLapMs)}${rankedOk && !fastestRacer.isBot ? `, +${RACE_FASTEST_LAP_MMR_BONUS} MMR` : ''}).`
            : '';
          await db.from('race_messages').insert({
            room_id: Number(room.id), user_id: null, sender_name: 'Пит-Уолл', avatar: '🏁',
            text: `🏆 Финиш! 1-е место: ${winner.nick} (${RACE_CAR_SPECS[winner.carId]?.ruName || winner.carId})!${flNote}`,
          });
        }
        return nextGs;
      };
      const efBuildRaceView = async (roomId: number, viewerUid: number) => {
        const { data: roomRow } = await db.from('race_rooms').select('*').eq('id', roomId).maybeSingle();
        if (!roomRow) return null;
        let room = roomRow;
        let gs = room.game_state && typeof room.game_state === 'object' ? room.game_state : {};
        const now = Date.now();
        if (room.status === 'setup' && room.phase_ends_at) {
          const humans = Array.isArray(gs.racers) ? gs.racers.filter((r: any) => !r.isBot) : [];
          if (efNormMode(room.mode) === 'ranked' && humans.length < 2) {
            for (const h of humans) h.ready = false;
            const { data: reverted } = await db
              .from('race_rooms')
              .update({ status: 'waiting', phase_ends_at: null, game_state: gs, updated_at: new Date().toISOString() })
              .eq('id', roomId)
              .eq('status', 'setup')
              .select('*')
              .maybeSingle();
            if (reverted) {
              room = reverted;
              await db.from('race_messages').insert({
                room_id: roomId,
                user_id: null,
                sender_name: 'Пит-Уолл',
                avatar: '🏁',
                text: '⏸️ Соперник вышел до старта — возвращаемся в лобби ожидания (для рейтинга нужно 2+ игрока).',
              });
            }
          } else {
            const endMs = new Date(room.phase_ends_at).getTime();
            const allReady = humans.every((r: any) => r.ready);
            if ((Number.isFinite(endMs) && now >= endMs) || allReady) {
              const started = efPopulateBotsAndStart(gs, now);
              const { data: upd } = await db.from('race_rooms').update({ status: 'racing', phase_ends_at: null, game_state: started, updated_at: new Date().toISOString() }).eq('id', roomId).eq('status', 'setup').select('*').maybeSingle();
              if (upd) { room = upd; gs = started; }
            }
          }
        }
        if (room.status === 'racing') {
          const elapsed = Math.max(0, now - (Number(gs.lastTickAtMs) || now));
          const steps = Math.min(34, Math.floor(elapsed / RACE_TICK_MS));
          if (steps > 0) {
            let cur = gs; let ended = false;
            for (let i = 0; i < steps; i++) {
              const res = efStepTick(cur, (Number(gs.lastTickAtMs) || now) + (i + 1) * RACE_TICK_MS);
              cur = res.state;
              if (res.raceEnded) { ended = true; break; }
            }
            if (ended) {
              // Atomically claim racing -> finished BEFORE distributing payouts so concurrent polls cannot double-pay
              const claimedGs = { ...cur, rewardsDistributed: true };
              const { data: claimed } = await db
                .from('race_rooms')
                .update({ status: 'finished', game_state: claimedGs, updated_at: new Date().toISOString() })
                .eq('id', roomId)
                .eq('status', 'racing')
                .select('*')
                .maybeSingle();
              if (claimed) {
                const finalized = await efFinalizeRace(room, cur);
                await db.from('race_rooms').update({ game_state: finalized, updated_at: new Date().toISOString() }).eq('id', roomId);
                room = { ...claimed, game_state: finalized };
                gs = finalized;
              } else {
                const { data: latestRoom } = await db.from('race_rooms').select('*').eq('id', roomId).maybeSingle();
                if (latestRoom) {
                  room = latestRoom;
                  gs = latestRoom.game_state && typeof latestRoom.game_state === 'object' ? latestRoom.game_state : cur;
                }
              }
            } else {
              const { data: upd } = await db.from('race_rooms').update({ status: 'racing', game_state: cur, updated_at: new Date().toISOString() }).eq('id', roomId).eq('status', 'racing').select('*').maybeSingle();
              if (upd) { room = upd; gs = cur; }
            }
          }
        }
        const { data: msgRows } = await db.from('race_messages').select('id, user_id, sender_name, avatar, text, created_at').eq('room_id', roomId).order('id', { ascending: false }).limit(40);
        const racers = Array.isArray(gs.racers) ? gs.racers : [];
        const me = racers.find((r: any) => !r.isBot && Number(r.userId) === viewerUid) || null;
        const endMs = room.phase_ends_at ? new Date(room.phase_ends_at).getTime() : 0;
        const secLeft = room.phase_ends_at && Number.isFinite(endMs) ? Math.max(0, Math.ceil((endMs - Date.now()) / 1000)) : 0;
        return {
          id: Number(room.id), code: room.code, title: room.title, hostUserId: Number(room.host_user_id),
          isPublic: Boolean(room.is_public), hasPassword: Boolean(room.password_hash),
          status: room.status, mode: efNormMode(room.mode), trackId: efNormTrack(room.track_id),
          carClass: efNormClass(room.car_class), fillBots: Boolean(room.fill_bots),
          entryFeeUsd: Number(room.entry_fee_usd) || 0, maxPlayers: Number(room.max_players) || 4,
          phaseEndsAt: room.phase_ends_at, secLeft, tick: Number(gs.tick) || 0,
          tickMs: RACE_TICK_MS, lastTickAtMs: Number(gs.lastTickAtMs) || Date.now(), serverNowMs: Date.now(),
          weather: gs.weather || 'dry', weatherPreset: efNormWeatherPreset(gs.weatherPreset), rainLevel: Number(gs.rainLevel) || 0,
          forecast: Array.isArray(gs.forecast) ? gs.forecast : [],
          racers, feed: Array.isArray(gs.feed) ? gs.feed : [],
          fastestLapSlot: gs.fastestLapSlot ?? null, fastestLapMs: gs.fastestLapMs ?? null,
          safetyCarTicks: Number(gs.safetyCarTicks) || 0, safetyCarReason: gs.safetyCarReason || null,
          rematchTrackId: gs.rematchTrackId ? efNormTrack(gs.rematchTrackId) : undefined,
          rematchWeatherPreset: gs.rematchWeatherPreset ? efNormWeatherPreset(gs.rematchWeatherPreset) : undefined,
          me: me ? {
            userId: viewerUid, slot: me.slot, isHost: Number(room.host_user_id) === viewerUid,
            ready: Boolean(me.ready), carId: me.carId, startTire: me.startTire, perk: me.perk,
            pace: me.pace, ers: me.ers, ersBoostTicks: me.ersBoostTicks,
            ersDefendTicks: me.ersDefendTicks || 0, punctured: Boolean(me.punctured), bestLapMs: me.bestLapMs ?? null,
            pitQueuedCompound: me.pitQueuedCompound, pitRemainingTicks: me.pitRemainingTicks,
            rematchVoted: Array.isArray(gs.rematchVotes) && gs.rematchVotes.includes(viewerUid),
          } : null,
          messages: [...(msgRows || [])].reverse().map((m: any) => ({
            id: Number(m.id), userId: m.user_id !== null ? Number(m.user_id) : null,
            senderName: m.sender_name, avatar: m.avatar, text: m.text, createdAt: m.created_at,
            isSelf: m.user_id !== null && Number(m.user_id) === viewerUid, isSystem: m.user_id === null,
          })),
        };
      };

      if (action === 'race/profile' && request.method === 'GET') {
        const profile = await efLoadRaceEconomy(userId);
        return json({ ok: true, profile }, 200, origin);
      }

      if (action === 'race/upgrades/buy' && request.method === 'POST') {
        const body = await readBody(request, 1_500);
        const spec = RACE_UPGRADES_CATALOG.find((u) => u.id === body?.upgradeId);
        if (!spec) return json({ ok: false, error: 'invalid_upgrade' }, 400, origin);
        const { data: pr } = await db.from('players').select('race_upgrades').eq('user_id', userId).maybeSingle();
        const upgrades = efNormUpgrades(pr?.race_upgrades);
        const curLvl = upgrades[spec.id] || 0;
        if (curLvl >= spec.maxLevel) return json({ ok: false, error: 'max_level_reached' }, 400, origin);
        const cost = spec.prices[curLvl];
        const debit = await efApplyRaceCashMutation(userId, -cost, true);
        if (!debit.ok) return json({ ok: false, error: debit.error || 'insufficient_balance' }, 400, origin);
        upgrades[spec.id] = curLvl + 1;
        const { error: updErr } = await db.from('players').update({ race_upgrades: upgrades, updated_at: new Date().toISOString() }).eq('user_id', userId);
        if (updErr) {
          await efApplyRaceCashMutation(userId, cost, false);
          return json({ ok: false, error: 'upgrade_save_failed' }, 500, origin);
        }
        return json({ ok: true, upgrades, balance: debit.balance, adminRevision: debit.adminRevision, spentUsd: cost }, 200, origin);
      }

      if (action === 'race/leaderboard' && request.method === 'GET') {
        const [{ data: rows }, myEconomy] = await Promise.all([
          db.from('players')
            .select('user_id, display_name, avatar, syndicate_tag, race_favorite_car, race_mmr, race_wins, race_podiums, race_games')
            .eq('is_banned', false)
            .or(`race_games.gt.0,user_id.eq.${userId}`)
            .order('race_mmr', { ascending: false })
            .order('race_wins', { ascending: false })
            .limit(50),
          efLoadRaceEconomy(userId),
        ]);
        const entries = (rows || []).map((r: any, idx: number) => {
          const mmr = Math.max(600, Number(r.race_mmr) || 1000);
          const games = Math.max(0, Number(r.race_games) || 0);
          const wins = Math.max(0, Number(r.race_wins) || 0);
          const title = efRankTitle(mmr);
          return {
            rank: idx + 1, userId: Number(r.user_id), displayName: r.display_name || 'Гонщик',
            avatar: r.avatar || '🏎️', syndicateTag: r.syndicate_tag || '',
            favoriteCarId: r.race_favorite_car || 'car_none', mmr, wins,
            podiums: Math.max(0, Number(r.race_podiums) || 0), games,
            winRatePct: games > 0 ? Math.round((wins / games) * 100) : 0,
            rankTitleRu: title.ru, rankTitleEn: title.en,
          };
        });
        return json({ ok: true, entries, myEconomy }, 200, origin);
      }

      if (action === 'race/lap-records' && request.method === 'GET') {
        const trackId = efNormTrack(url.searchParams.get('trackId'));
        const rawClass = url.searchParams.get('carClass') || 'all';
        const carClass = rawClass === 'D' || rawClass === 'B' || rawClass === 'S' ? rawClass : 'all';
        let q = db
          .from('race_lap_records')
          .select('user_id, track_id, car_class, car_id, best_lap_ms, mode, updated_at')
          .eq('track_id', trackId)
          .order('best_lap_ms', { ascending: true })
          .order('updated_at', { ascending: true })
          .limit(80);
        if (carClass !== 'all') q = q.eq('car_class', carClass);
        const { data: lapRows } = await q;
        const uids = Array.from(new Set((lapRows || []).map((r: any) => Number(r.user_id)).filter((n) => n > 0)));
        const playerMap = new Map<number, any>();
        if (uids.length > 0) {
          const { data: pRows } = await db
            .from('players')
            .select('user_id, display_name, avatar, syndicate_tag, is_banned')
            .in('user_id', uids);
          for (const pr of pRows || []) {
            if (!pr.is_banned) playerMap.set(Number(pr.user_id), pr);
          }
        }
        const entries: any[] = [];
        for (const r of lapRows || []) {
          const pl = playerMap.get(Number(r.user_id));
          if (!pl) continue;
          entries.push({
            rank: entries.length + 1,
            userId: Number(r.user_id),
            displayName: pl.display_name || 'Гонщик',
            avatar: pl.avatar || '🏎️',
            syndicateTag: pl.syndicate_tag || '',
            trackId: efNormTrack(r.track_id),
            carId: r.car_id || 'car_none',
            carClass: r.car_class === 'B' || r.car_class === 'S' ? r.car_class : 'D',
            bestLapMs: Math.max(3500, Number(r.best_lap_ms) || 10000),
            mode: efNormMode(r.mode),
            updatedAt: r.updated_at,
          });
          if (entries.length >= 50) break;
        }
        return json({ ok: true, trackId, carClass, entries }, 200, origin);
      }

      if (action === 'race/rooms' && request.method === 'GET') {
        const [{ data: myRooms }, { data: pubRooms }] = await Promise.all([
          db.from('race_rooms').select('code').contains('participant_ids', [userId]).order('updated_at', { ascending: false }).limit(1),
          db.from('race_rooms').select('*').eq('is_public', true).in('status', ['waiting', 'setup', 'racing']).order('updated_at', { ascending: false }).limit(24),
        ]);
        const rooms = (pubRooms || []).map((r: any) => {
          const gs = r.game_state || {};
          const racers = Array.isArray(gs.racers) ? gs.racers : [];
          const pIds = Array.isArray(r.participant_ids) ? r.participant_ids.map(Number) : [];
          return {
            id: Number(r.id), code: r.code, title: r.title, hostUserId: Number(r.host_user_id),
            hostNick: r.host_nick, hostAvatar: r.host_avatar,
            trackId: efNormTrack(r.track_id), carClass: efNormClass(r.car_class),
            mode: efNormMode(r.mode), weatherPreset: efNormWeatherPreset(gs.weatherPreset), fillBots: Boolean(r.fill_bots),
            entryFeeUsd: Number(r.entry_fee_usd) || 0, maxPlayers: Number(r.max_players) || 4,
            humanCount: racers.filter((x: any) => !x.isBot).length,
            isPublic: Boolean(r.is_public), hasPassword: Boolean(r.password_hash),
            status: r.status, isJoined: pIds.includes(userId),
          };
        });
        return json({ ok: true, rooms, activeRoomCode: myRooms?.[0]?.code || null }, 200, origin);
      }

      if (action === 'race/room' && request.method === 'GET') {
        const code = efRaceSanCode(url.searchParams.get('code') || '');
        const { data: found } = code
          ? await db.from('race_rooms').select('id').eq('code', code).contains('participant_ids', [userId]).maybeSingle()
          : await db.from('race_rooms').select('id').contains('participant_ids', [userId]).order('updated_at', { ascending: false }).limit(1).maybeSingle();
        if (!found?.id) return json({ ok: false, error: 'not_found' }, 404, origin);
        const view = await efBuildRaceView(Number(found.id), userId);
        if (!view) return json({ ok: false, error: 'not_found' }, 404, origin);
        const myEconomy = view.status === 'racing' ? undefined : await efLoadRaceEconomy(userId);
        return json(myEconomy ? { ok: true, room: view, myEconomy } : { ok: true, room: view }, 200, origin);
      }

      if (action === 'race/rooms/create' && request.method === 'POST') {
        const body = await readBody(request, 3_000);
        const { data: existing } = await db.from('race_rooms').select('id, status').contains('participant_ids', [userId]).neq('status', 'finished').limit(1).maybeSingle();
        if (existing) return json({ ok: false, error: 'already_in_room' }, 409, origin);
        const eco = await efLoadRaceEconomy(userId);
        const trackId = efNormTrack(body?.trackId);
        const carClass = efNormClass(body?.carClass);
        const mode = efNormMode(body?.mode);
        const weatherPreset = efNormWeatherPreset(body?.weatherPreset);
        const quickStart = mode === 'practice' && body?.quickStart === true;
        const fillBots = quickStart ? true : body?.fillBots !== false;
        const isPublic = quickStart ? false : body?.isPublic !== false;
        const pwHash = typeof body?.password === 'string' && body.password.trim() ? await efRaceHashPw(body.password) : '';
        const entryFee = mode === 'ranked' ? RACE_ENTRY_FEE_USD : 0;
        if (entryFee > 0) {
          const deb = await efApplyRaceCashMutation(userId, -entryFee, true);
          if (!deb.ok) return json({ ok: false, error: deb.error || 'insufficient_balance' }, 400, origin);
        }
        const forecast = efBuildForecast(trackId, Math.floor(Math.random() * 1_000_000) + Date.now(), weatherPreset);
        const startCar = efPickCar(eco.highestCarId, eco.highestCarId, carClass);
        const stW = forecast[0]?.weather || 'dry';
        const now = Date.now();
        const gs = {
          trackId, carClass, mode, weatherPreset, fillBots, entryFeeUsd: entryFee, tick: 0, lastTickAtMs: now,
          weather: stW, rainLevel: weatherPreset === 'wet' ? 0.65 : stW === 'rain' ? 0.55 : stW === 'cloudy' ? 0.16 : 0, forecast,
          racers: [{
            slot: 0, userId, isBot: false, nick: eco.displayName, avatar: eco.avatar,
            carId: startCar, carClass: RACE_CAR_SPECS[startCar]?.carClass || 'D',
            upgrades: eco.upgrades, perk: 'fast_pit', startTire: stW === 'rain' ? 'wet' : 'medium',
            ready: false, joinedAtMs: now, lastSeenMs: now, position: 1, lap: 0, lapDistanceM: 0, totalDistanceM: 0,
            lastSpeedMs: 0, tireCompound: stW === 'rain' ? 'wet' : 'medium', tireWear: 100, tireTemp: 62,
            pace: 'balanced', ers: 30, ersBoostTicks: 0, ersDefendTicks: 0, punctured: false, inSlipstream: false,
            pitQueuedCompound: null, pitRemainingTicks: 0,
            pitStopsCount: 0, finished: false, finishTimeMs: null, gapToLeaderSec: 0,
            bestLapTicks: null, bestLapMs: null, lapStartMs: 0, currentLapTicks: 0,
          }],
          feed: [], fastestLapSlot: null, fastestLapMs: null, safetyCarTicks: 0, safetyCarReason: null, safetyCarCount: 0, rewardsDistributed: false, rematchVotes: [],
        };
        const title = efRaceSanTitle(body?.title) || (quickStart ? `Боты: ${eco.displayName.slice(0, 18)}` : `Гран-При: ${eco.displayName.slice(0, 18)}`);
        const code = efRaceGenCode();
        const initialStatus = quickStart ? 'setup' : 'waiting';
        const initialEnds = quickStart ? new Date(Date.now() + RACE_SETUP_SEC * 1000).toISOString() : null;
        const { data: ins, error: insErr } = await db.from('race_rooms').insert({
          code, title, host_user_id: userId, host_nick: eco.displayName, host_avatar: eco.avatar,
          is_public: isPublic, password_hash: pwHash, status: initialStatus, track_id: trackId, car_class: carClass,
          mode, fill_bots: fillBots, entry_fee_usd: entryFee, max_players: 4, participant_ids: [userId], phase_ends_at: initialEnds, game_state: gs,
        }).select('id').single();
        if (insErr || !ins?.id) {
          if (entryFee > 0) await efApplyRaceCashMutation(userId, entryFee, false);
          return json({ ok: false, error: 'create_room_failed' }, 500, origin);
        }
        await db.from('race_messages').insert({
          room_id: Number(ins.id), user_id: null, sender_name: 'Пит-Уолл', avatar: '🏁',
          text: quickStart
            ? '🤖 Соло-заезд с ботами ($0, без MMR · лучший круг идёт в рейтинг трассы). Выберите машину и шины!'
            : entryFee > 0 ? `🏎️ Заезд создан (взнос $${entryFee}). Ждём соперников!` : '🏁 Тренировочный заезд создан ($0, лучший круг идёт в рейтинг трассы).',
        });
        const [view, myEconomy] = await Promise.all([efBuildRaceView(Number(ins.id), userId), efLoadRaceEconomy(userId)]);
        return json({ ok: true, room: view, myEconomy }, 200, origin);
      }

      if (action === 'race/rooms/join' && request.method === 'POST') {
        const body = await readBody(request, 2_000);
        const code = efRaceSanCode(body?.code);
        const { data: room } = await db.from('race_rooms').select('*').eq('code', code).maybeSingle();
        if (!room) return json({ ok: false, error: 'room_not_found' }, 404, origin);
        const pIds: number[] = Array.isArray(room.participant_ids) ? room.participant_ids.map(Number) : [];
        if (pIds.includes(userId)) {
          const [view, myEconomy] = await Promise.all([efBuildRaceView(Number(room.id), userId), efLoadRaceEconomy(userId)]);
          return json({ ok: true, room: view, myEconomy }, 200, origin);
        }
        const { data: otherActive } = await db
          .from('race_rooms')
          .select('id')
          .contains('participant_ids', [userId])
          .neq('status', 'finished')
          .neq('id', Number(room.id))
          .limit(1)
          .maybeSingle();
        if (otherActive) return json({ ok: false, error: 'already_in_room' }, 409, origin);
        if (room.status !== 'waiting') return json({ ok: false, error: 'already_started' }, 409, origin);
        if (pIds.length >= (Number(room.max_players) || 4)) return json({ ok: false, error: 'room_full' }, 409, origin);
        if (room.password_hash && !(await efRaceVerifyPw(String(body?.password || ''), String(room.password_hash)))) {
          return json({ ok: false, error: 'wrong_password' }, 403, origin);
        }
        const entryFee = Number(room.entry_fee_usd) || 0;
        if (entryFee > 0) {
          const deb = await efApplyRaceCashMutation(userId, -entryFee, true);
          if (!deb.ok) return json({ ok: false, error: deb.error || 'insufficient_balance' }, 400, origin);
        }
        const eco = await efLoadRaceEconomy(userId);
        const gs = room.game_state && typeof room.game_state === 'object' ? room.game_state : { racers: [] };
        const used = new Set((gs.racers || []).map((r: any) => r.slot));
        let slot = 0; while (used.has(slot) && slot < 4) slot++;
        const pickedCar = efPickCar(eco.highestCarId, eco.highestCarId, efNormClass(room.car_class));
        const now = Date.now();
        gs.racers.push({
          slot, userId, isBot: false, nick: eco.displayName, avatar: eco.avatar,
          carId: pickedCar, carClass: RACE_CAR_SPECS[pickedCar]?.carClass || 'D',
          upgrades: eco.upgrades, perk: 'fast_pit', startTire: gs.weather === 'rain' ? 'wet' : 'medium',
          ready: false, joinedAtMs: now, lastSeenMs: now, position: gs.racers.length + 1, lap: 0, lapDistanceM: 0, totalDistanceM: 0,
          lastSpeedMs: 0, tireCompound: gs.weather === 'rain' ? 'wet' : 'medium', tireWear: 100, tireTemp: 62,
          pace: 'balanced', ers: 30, ersBoostTicks: 0, ersDefendTicks: 0, punctured: false, inSlipstream: false,
          pitQueuedCompound: null, pitRemainingTicks: 0,
          pitStopsCount: 0, finished: false, finishTimeMs: null, gapToLeaderSec: 0,
          bestLapTicks: null, bestLapMs: null, lapStartMs: 0, currentLapTicks: 0,
        });
        await db.from('race_rooms').update({ participant_ids: [...pIds, userId], game_state: gs, updated_at: new Date().toISOString() }).eq('id', Number(room.id));
        await db.from('race_messages').insert({ room_id: Number(room.id), user_id: null, sender_name: 'Пит-Уолл', avatar: '🏁', text: `👋 ${eco.displayName} выходит на стартовую решётку.` });
        if (Number(room.host_user_id) > 0 && Number(room.host_user_id) !== userId) {
          void notifyPlayerViaTelegramBot(
            Number(room.host_user_id),
            `🏎️ ${eco.displayName} зашёл в твою гоночную комнату #${room.code}! Заходи в игру, чтобы начать заезд.`,
            '🏎️ Открыть гонку',
            { category: 'race', title: '🏎️ Новый гонщик в комнате' }
          );
        }
        const [view, myEconomy] = await Promise.all([efBuildRaceView(Number(room.id), userId), efLoadRaceEconomy(userId)]);
        return json({ ok: true, room: view, myEconomy }, 200, origin);
      }

      if (action === 'race/rooms/leave' && request.method === 'POST') {
        const body = await readBody(request, 1_500);
        const code = efRaceSanCode(body?.code);
        const { data: room } = await db.from('race_rooms').select('*').eq('code', code).contains('participant_ids', [userId]).maybeSingle();
        if (room) {
          const roomId = Number(room.id);
          const pIds = (Array.isArray(room.participant_ids) ? room.participant_ids.map(Number) : []).filter((x) => x !== userId);
          let removedOk = false;
          if (pIds.length === 0) {
            // Atomically delete room first so concurrent leave requests cannot double-refund entry_fee_usd
            const { data: deleted } = await db
              .from('race_rooms')
              .delete()
              .eq('id', roomId)
              .contains('participant_ids', [userId])
              .eq('status', room.status)
              .select('id')
              .maybeSingle();
            removedOk = Boolean(deleted?.id);
          } else {
            const gs = room.game_state || { racers: [] };
            const leaving = (gs.racers || []).find((r: any) => !r.isBot && Number(r.userId) === userId);
            if (room.status === 'racing' && leaving) {
              leaving.isBot = true; leaving.userId = null; leaving.nick = `${leaving.nick} (Бот)`; leaving.botStyle = 'balanced';
            } else {
              gs.racers = (gs.racers || []).filter((r: any) => r.isBot || Number(r.userId) !== userId);
            }
            const remainingHumans = (gs.racers || []).filter((r: any) => !r.isBot);
            const revertRankedSetup =
              room.status === 'setup' && efNormMode(room.mode) === 'ranked' && remainingHumans.length < 2;
            if (revertRankedSetup) {
              for (const h of remainingHumans) h.ready = false;
            }
            const nextHost = Number(room.host_user_id) === userId ? pIds[0] : Number(room.host_user_id);
            const nextHr = (gs.racers || []).find((r: any) => !r.isBot && Number(r.userId) === nextHost);
            const { data: updated } = await db
              .from('race_rooms')
              .update({
                host_user_id: nextHost,
                host_nick: nextHr?.nick || room.host_nick,
                host_avatar: nextHr?.avatar || room.host_avatar,
                participant_ids: pIds,
                status: revertRankedSetup ? 'waiting' : room.status,
                phase_ends_at: revertRankedSetup ? null : room.phase_ends_at,
                game_state: gs,
                updated_at: new Date().toISOString(),
              })
              .eq('id', roomId)
              .contains('participant_ids', [userId])
              .eq('status', room.status)
              .select('id')
              .maybeSingle();
            removedOk = Boolean(updated?.id);
            if (removedOk && leaving) {
              await db.from('race_messages').insert({
                room_id: roomId,
                user_id: null,
                sender_name: 'Пит-Уолл',
                avatar: '🏁',
                text: revertRankedSetup
                  ? `🚪 ${leaving.nick} покинул боксы. Возвращаемся в лобби (для рейтинга нужно 2+ игрока).`
                  : `🚪 ${leaving.nick} покинул боксы.`,
              });
            }
          }
          if (removedOk && (room.status === 'waiting' || room.status === 'setup') && Number(room.entry_fee_usd) > 0) {
            await efApplyRaceCashMutation(userId, Number(room.entry_fee_usd), false);
          }
        }
        const myEconomy = await efLoadRaceEconomy(userId);
        return json({ ok: true, myEconomy }, 200, origin);
      }

      if (action === 'race/rooms/setup' && request.method === 'POST') {
        const body = await readBody(request, 2_000);
        const code = efRaceSanCode(body?.code);
        const { data: room } = await db.from('race_rooms').select('*').eq('code', code).contains('participant_ids', [userId]).maybeSingle();
        if (!room) return json({ ok: false, error: 'not_in_room' }, 404, origin);
        if (room.status !== 'waiting' && room.status !== 'setup') return json({ ok: false, error: 'wrong_phase' }, 400, origin);
        const eco = await efLoadRaceEconomy(userId);
        let gs = room.game_state || { racers: [] };
        const me = (gs.racers || []).find((r: any) => !r.isBot && Number(r.userId) === userId);
        if (!me) return json({ ok: false, error: 'not_in_room' }, 404, origin);
        if (body?.carId !== undefined) {
          me.carId = efPickCar(body.carId, eco.highestCarId, efNormClass(room.car_class));
          me.carClass = RACE_CAR_SPECS[me.carId]?.carClass || 'D';
        }
        if (body?.startTire !== undefined) { me.startTire = efNormTire(body.startTire); me.tireCompound = me.startTire; }
        if (body?.perk !== undefined) me.perk = efNormPerk(body.perk);
        if (typeof body?.ready === 'boolean') me.ready = body.ready;
        let nextStatus = room.status; let nextEnds = room.phase_ends_at;
        const humans = (gs.racers || []).filter((r: any) => !r.isBot);
        if (room.status === 'setup' && humans.every((r: any) => r.ready) && (efNormMode(room.mode) === 'practice' || humans.length >= 2)) {
          gs = efPopulateBotsAndStart(gs, Date.now()); nextStatus = 'racing'; nextEnds = null;
        }
        await db.from('race_rooms').update({ status: nextStatus, phase_ends_at: nextEnds, game_state: gs, updated_at: new Date().toISOString() }).eq('id', Number(room.id));
        const view = await efBuildRaceView(Number(room.id), userId);
        return json({ ok: true, room: view }, 200, origin);
      }

      if (action === 'race/rooms/start' && request.method === 'POST') {
        const body = await readBody(request, 1_500);
        const code = efRaceSanCode(body?.code);
        const { data: room } = await db.from('race_rooms').select('*').eq('code', code).eq('host_user_id', userId).maybeSingle();
        if (!room) return json({ ok: false, error: 'only_host_can_start' }, 403, origin);
        const gs = room.game_state || { racers: [] };
        const humans = (gs.racers || []).filter((r: any) => !r.isBot).length;
        if (efNormMode(room.mode) === 'ranked' && humans < 2) return json({ ok: false, error: 'need_2_humans_for_ranked' }, 400, origin);
        if (room.status === 'waiting') {
          await db.from('race_rooms').update({ status: 'setup', phase_ends_at: new Date(Date.now() + RACE_SETUP_SEC * 1000).toISOString(), updated_at: new Date().toISOString() }).eq('id', Number(room.id));
        } else if (room.status === 'setup') {
          await db.from('race_rooms').update({ status: 'racing', phase_ends_at: null, game_state: efPopulateBotsAndStart(gs, Date.now()), updated_at: new Date().toISOString() }).eq('id', Number(room.id));
        }
        const view = await efBuildRaceView(Number(room.id), userId);
        return json({ ok: true, room: view }, 200, origin);
      }

      if (action === 'race/rooms/control' && request.method === 'POST') {
        const body = await readBody(request, 1_500);
        const code = efRaceSanCode(body?.code);
        const { data: room } = await db.from('race_rooms').select('*').eq('code', code).contains('participant_ids', [userId]).maybeSingle();
        if (!room) return json({ ok: false, error: 'not_in_room' }, 404, origin);
        if (room.status !== 'racing') return json({ ok: false, error: 'wrong_phase' }, 400, origin);
        const now = Date.now();
        let gs = room.game_state; let ended = false;
        const steps = Math.min(34, Math.floor(Math.max(0, now - (Number(gs.lastTickAtMs) || now)) / RACE_TICK_MS));
        for (let i = 0; i < steps; i++) {
          const res = efStepTick(gs, (Number(gs.lastTickAtMs) || now) + (i + 1) * RACE_TICK_MS);
          gs = res.state;
          if (res.raceEnded) { ended = true; break; }
        }
        const me = (gs.racers || []).find((r: any) => !r.isBot && Number(r.userId) === userId);
        if (me && !me.finished && !ended) {
          if (body?.pace !== undefined) me.pace = efNormPace(body.pace);
          if (body?.pitCompound !== undefined) me.pitQueuedCompound = body.pitCompound === null ? null : efNormTire(body.pitCompound);
          const durTicks = Math.max(3, Math.round(4.5 / (RACE_TICK_MS / 1000)));
          const scActive = (Number(gs.safetyCarTicks) || 0) > 0;
          if (!scActive && body?.activateErs === true && me.ersBoostTicks === 0 && (me.ersDefendTicks || 0) === 0 && me.ers >= RACE_ERS_BOOST_COST && me.pitRemainingTicks === 0 && !me.punctured) {
            me.ers = Number(Math.max(0, me.ers - RACE_ERS_BOOST_COST).toFixed(1));
            me.ersBoostTicks = durTicks;
          } else if (!scActive && body?.activateDefend === true && (me.ersDefendTicks || 0) === 0 && me.ersBoostTicks === 0 && me.ers >= RACE_ERS_DEFEND_COST && me.pitRemainingTicks === 0 && !me.punctured) {
            me.ers = Number(Math.max(0, me.ers - RACE_ERS_DEFEND_COST).toFixed(1));
            me.ersDefendTicks = durTicks;
          }
        }
        if (ended) {
          // Atomically claim racing -> finished BEFORE distributing payouts so concurrent requests cannot double-pay
          const claimedGs = { ...gs, rewardsDistributed: true };
          const { data: claimed } = await db
            .from('race_rooms')
            .update({ status: 'finished', game_state: claimedGs, updated_at: new Date().toISOString() })
            .eq('id', Number(room.id))
            .eq('status', 'racing')
            .select('id')
            .maybeSingle();
          if (claimed) {
            const finalized = await efFinalizeRace(room, gs);
            await db.from('race_rooms').update({ game_state: finalized, updated_at: new Date().toISOString() }).eq('id', Number(room.id));
          }
        } else {
          await db.from('race_rooms').update({ status: 'racing', game_state: gs, updated_at: new Date().toISOString() }).eq('id', Number(room.id)).eq('status', 'racing');
        }
        const [view, myEconomy] = await Promise.all([efBuildRaceView(Number(room.id), userId), efLoadRaceEconomy(userId)]);
        return json({ ok: true, room: view, myEconomy }, 200, origin);
      }

      if (action === 'race/rooms/rematch' && request.method === 'POST') {
        const body = await readBody(request, 1_500);
        const code = efRaceSanCode(body?.code);
        const { data: room } = await db.from('race_rooms').select('*').eq('code', code).contains('participant_ids', [userId]).maybeSingle();
        if (!room || room.status !== 'finished') return json({ ok: false, error: 'wrong_phase' }, 400, origin);
        const gs = room.game_state || { racers: [], rematchVotes: [] };
        const isHost = Number(room.host_user_id) === userId;
        if (isHost && typeof body?.trackId === 'string') {
          gs.rematchTrackId = efNormTrack(body.trackId);
        }
        if (isHost && typeof body?.weatherPreset === 'string') {
          gs.rematchWeatherPreset = efNormWeatherPreset(body.weatherPreset);
        }
        const nextTrackId = gs.rematchTrackId ? efNormTrack(gs.rematchTrackId) : efNormTrack(room.track_id);
        const rematchPreset = gs.rematchWeatherPreset
          ? efNormWeatherPreset(gs.rematchWeatherPreset)
          : efNormWeatherPreset(gs.weatherPreset);
        const votes = new Set(Array.isArray(gs.rematchVotes) ? gs.rematchVotes : []);
        votes.add(userId);
        const humans = (gs.racers || []).filter((r: any) => !r.isBot && r.userId > 0);
        if (efNormMode(room.mode) === 'ranked' && humans.length < 2) {
          return json({ ok: false, error: 'need_2_humans_for_ranked' }, 400, origin);
        }
        if (humans.every((h: any) => votes.has(Number(h.userId)))) {
          const fee = Number(room.entry_fee_usd) || 0;
          if (fee > 0) {
            const charged: number[] = [];
            for (const h of humans) {
              const d = await efApplyRaceCashMutation(Number(h.userId), -fee, true);
              if (!d.ok) {
                for (const ru of charged) await efApplyRaceCashMutation(ru, fee, false);
                return json({ ok: false, error: 'insufficient_balance_for_rematch' }, 400, origin);
              }
              charged.push(Number(h.userId));
            }
          }
          const forecast = efBuildForecast(nextTrackId, Math.floor(Math.random() * 1_000_000) + Date.now(), rematchPreset);
          const stW = forecast[0]?.weather || 'dry';
          const fresh = {
            ...gs, trackId: nextTrackId, weatherPreset: rematchPreset, rematchTrackId: undefined, rematchWeatherPreset: undefined,
            tick: 0, lastTickAtMs: Date.now(), weather: stW,
            rainLevel: rematchPreset === 'wet' ? 0.65 : stW === 'rain' ? 0.55 : stW === 'cloudy' ? 0.16 : 0, forecast,
            fastestLapSlot: null, fastestLapMs: null, safetyCarTicks: 0, safetyCarReason: null, safetyCarCount: 0, rewardsDistributed: false, rematchVotes: [], feed: [],
            racers: humans.map((h: any, i: number) => ({
              ...h, slot: i, ready: false, position: i + 1, lap: 0, lapDistanceM: 0, totalDistanceM: 0,
              tireWear: 100, tireTemp: 62, ers: 30, ersBoostTicks: 0, ersDefendTicks: 0, punctured: false, inSlipstream: false,
              pitQueuedCompound: null, pitRemainingTicks: 0, pitStopsCount: 0, finished: false, finishTimeMs: null,
              gapToLeaderSec: 0, bestLapTicks: null, bestLapMs: null, lapStartMs: 0, currentLapTicks: 0,
            })),
          };
          await db.from('race_rooms').update({
            status: 'setup', track_id: nextTrackId, phase_ends_at: new Date(Date.now() + RACE_SETUP_SEC * 1000).toISOString(),
            game_state: fresh, updated_at: new Date().toISOString(),
          }).eq('id', Number(room.id));
          await db.from('race_messages').insert({
            room_id: Number(room.id), user_id: null, sender_name: 'Пит-Уолл', avatar: '🏁',
            text: `🔄 Реванш на трассе «${RACE_TRACKS[nextTrackId]?.ruName || nextTrackId}»! Подготовка машин (${RACE_SETUP_SEC} сек).`,
          });
        } else {
          gs.rematchVotes = Array.from(votes);
          await db.from('race_rooms').update({ game_state: gs, updated_at: new Date().toISOString() }).eq('id', Number(room.id));
        }
        const [view, myEconomy] = await Promise.all([efBuildRaceView(Number(room.id), userId), efLoadRaceEconomy(userId)]);
        return json({ ok: true, room: view, myEconomy }, 200, origin);
      }

      if (action === 'race/rooms/chat' && request.method === 'POST') {
        const body = await readBody(request, 1_500);
        const code = efRaceSanCode(body?.code);
        const text = efRaceSanText(body?.text);
        if (!text) return json({ ok: false, error: 'empty_message' }, 400, origin);
        const { data: room } = await db.from('race_rooms').select('*').eq('code', code).contains('participant_ids', [userId]).maybeSingle();
        if (!room) return json({ ok: false, error: 'not_in_room' }, 404, origin);
        const { data: recentMsg } = await db
          .from('race_messages')
          .select('created_at')
          .eq('room_id', Number(room.id))
          .eq('user_id', userId)
          .order('id', { ascending: false })
          .limit(1)
          .maybeSingle();
        const lastSentMs = recentMsg?.created_at ? Date.parse(String(recentMsg.created_at)) : 0;
        if (Number.isFinite(lastSentMs) && Date.now() - lastSentMs < 1500) {
          return json({ ok: false, error: 'chat_rate_limited' }, 429, origin);
        }
        const me = (room.game_state?.racers || []).find((r: any) => !r.isBot && Number(r.userId) === userId);
        await db.from('race_messages').insert({
          room_id: Number(room.id), user_id: userId, sender_name: me?.nick || 'Гонщик', avatar: me?.avatar || '🏎️', text,
        });
        const view = await efBuildRaceView(Number(room.id), userId);
        return json({ ok: true, room: view }, 200, origin);
      }
    }

    return json({ error: 'not_found' }, 404, origin);
  } catch (error) {
    if (isClientAbortError(error, request)) {
      return json({ error: 'client_aborted' }, 499, origin);
    }
    console.error('[game-api]', error);
    void notifyAdminsServerError(`${request.method} ${action}`, error);
    return json({ error: 'internal_error' }, 500, origin);
  }
});
