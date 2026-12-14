// Standalone Deno mirror of src/core/marketFeed.ts + src/core/world.ts market math.
// Produces bit-for-bit identical prices to the RU Bun VPS when MARKET_SECRET matches.

export type CoinId =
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

export const PRICE_TICK_MS = 800;
export const PRICE_STEP_SCALE = 0.06;
export const PRICE_HISTORY_LIMIT = 144;
export const MARKET_WINDOW_TICKS = 1125;
export const NEWS_INTERVAL_SEC = 35;
export const WHALE_DURATION_SEC = 600;

interface CoinSpec {
  id: CoinId;
  price: number;
  vol: number;
}

const INITIAL_COIN_SPECS: CoinSpec[] = [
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

const WHALE_FAIR_PRICES: Record<CoinId, number> = {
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

const NEWS_EFFECTS_LIST: Array<Partial<Record<CoinId, number>>> = [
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

const HIGH_BETA_COINS = new Set<CoinId>(['PEPE', 'SHIB', 'WIF', 'DOGE', 'SUI', 'APT']);

const BTC_BETA_BY_ID: Record<CoinId, number> = {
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

const COIN_IDS: CoinId[] = INITIAL_COIN_SPECS.map((c) => c.id);
const COIN_INDEX_BY_ID = Object.fromEntries(COIN_IDS.map((id, i) => [id, i])) as Record<CoinId, number>;
const BASE_PRICE_BY_ID = Object.fromEntries(INITIAL_COIN_SPECS.map((c) => [c.id, c.price])) as Record<CoinId, number>;

function getCoinInternalDecimals(price: number): number {
  if (price < 0.001) return 8;
  if (price < 0.01) return 7;
  if (price < 1) return 6;
  if (price < 100) return 5;
  return 4;
}

function getCoinPriceBounds(coinId: CoinId): { base: number; floor: number; ceiling: number; isHighBeta: boolean } {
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

function getWhaleUpProbInternal(coinId: CoinId, currentPrice: number): number {
  const fairPrice = WHALE_FAIR_PRICES[coinId] || BASE_PRICE_BY_ID[coinId] || 1;
  const safePrice = Number.isFinite(currentPrice) && currentPrice > 0 ? currentPrice : fairPrice;
  const logDeviation = Math.log(fairPrice / safePrice);
  const prob = 0.5 + 0.35 * Math.tanh(3.4 * logDeviation);
  return Math.max(0.15, Math.min(0.85, prob));
}

function getWhaleCoinForHour(hourIndex: number): CoinId {
  const x = Math.sin((hourIndex * 313 + 17) * 9301 + 49297) * 233280;
  const r = x - Math.floor(x);
  return COIN_IDS[Math.floor(r * COIN_IDS.length)] || 'BTC';
}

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

export function getGlobalMarketNews(nowMs: number, secret: string): MarketNewsSnapshot {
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

function computeWindowAnchorLog(coinId: CoinId, windowId: number, secret: string): number {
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

  const microState: Record<CoinId, CoinMicroState> = {} as Record<CoinId, CoinMicroState>;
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

  public getHistoryForCoin(coinId: CoinId, endTickSeq: number, count: number, secret: string): number[] {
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
      const deltas: Partial<Record<CoinId, number[]>> = {};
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
    const stats: Partial<Record<CoinId, { change1hPct: number; change24hPct: number; high24h: number; low24h: number }>> = {};
    for (let i = 0; i < coins.length; i++) {
      stats[coins[i].id] = this.computeCoinOverviewStats(coins[i].id, tickSeq, coins[i].price, secret);
    }
    return { ok: true as const, mode: 'full' as const, tickSeq, serverTimeMs: nowMs, tickMs: PRICE_TICK_MS, news, coins, stats };
  }

  public computeCoinOverviewStats(coinId: CoinId, tickSeq: number, currentPrice: number, secret: string) {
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

  public getTimeframeCandles(coinId: CoinId, tf: '15m' | '1h' | '4h', nowMs: number, secret: string) {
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
}

export const sharedServerMarket = new DenoMarketEngine();
