import type { CandlePoint } from '../core/world';

export type RsiZone = 'oversold' | 'neutral' | 'overbought';

export type MarketTrendSignalKind =
  | 'oversold_bounce'
  | 'overbought_peak'
  | 'uptrend'
  | 'downtrend'
  | 'sideways';

export interface MarketTrendSignal {
  kind: MarketTrendSignalKind;
  ruLabel: string;
  enLabel: string;
  tone: 'emerald' | 'rose' | 'amber' | 'slate';
}

/**
 * Exponential Moving Average (EMA) over a close-price series.
 * Returns an array of the exact same length as `values` so it maps 1-to-1 onto chart points/candles.
 */
export function computeEma(values: readonly number[], period = 7): number[] {
  if (values.length === 0) return [];
  const safePeriod = Math.max(2, Math.floor(period));
  const k = 2 / (safePeriod + 1);
  const out = new Array<number>(values.length);
  out[0] = values[0];
  for (let i = 1; i < values.length; i++) {
    const v = Number.isFinite(values[i]) ? values[i] : out[i - 1];
    out[i] = v * k + out[i - 1] * (1 - k);
  }
  return out;
}

/**
 * Classic Wilder-smoothed Relative Strength Index (RSI) in [0..100].
 * Returns `null` when fewer than `period + 1` points exist.
 */
export function computeRsi(values: readonly number[], period = 14): number | null {
  const safePeriod = Math.max(2, Math.floor(period));
  if (values.length < safePeriod + 1) return null;

  let avgGain = 0;
  let avgLoss = 0;
  for (let i = 1; i <= safePeriod; i++) {
    const diff = values[i] - values[i - 1];
    if (diff > 0) avgGain += diff;
    else avgLoss += -diff;
  }
  avgGain /= safePeriod;
  avgLoss /= safePeriod;

  for (let i = safePeriod + 1; i < values.length; i++) {
    const diff = values[i] - values[i - 1];
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? -diff : 0;
    avgGain = (avgGain * (safePeriod - 1) + gain) / safePeriod;
    avgLoss = (avgLoss * (safePeriod - 1) + loss) / safePeriod;
  }

  if (avgLoss === 0 && avgGain === 0) return 50;
  if (avgLoss === 0) return 100;
  const rs = avgGain / avgLoss;
  return Math.max(0, Math.min(100, Math.round(100 - 100 / (1 + rs))));
}

export function getRsiZone(rsi: number | null, prevZone?: RsiZone): RsiZone {
  if (rsi === null) return 'neutral';
  if (prevZone === 'oversold') return rsi > 38 ? (rsi >= 67 ? 'overbought' : 'neutral') : 'oversold';
  if (prevZone === 'overbought') return rsi < 62 ? (rsi <= 33 ? 'oversold' : 'neutral') : 'overbought';
  if (rsi <= 33) return 'oversold';
  if (rsi >= 67) return 'overbought';
  return 'neutral';
}

/**
 * Returns where `price` sits inside `[low, high]` as an integer percentage [0..100].
 * 0% = sitting at period Low, 100% = sitting at period High.
 */
export function computeRangePositionPct(price: number, low: number, high: number): number {
  if (!Number.isFinite(price) || !Number.isFinite(low) || !Number.isFinite(high)) return 50;
  const span = high - low;
  if (span <= 1e-12) return 50;
  return Math.max(0, Math.min(100, Math.round(((price - low) / span) * 100)));
}

/**
 * Synthesizes a concise, trader-friendly market read combining EMA slope, price-vs-EMA, and RSI,
 * normalized by candle volatility with hysteresis so signals remain stable between candles.
 */
export function computeTrendSignal(
  closes: readonly number[],
  ema: readonly number[],
  rsi: number | null,
  prevKind?: MarketTrendSignalKind
): MarketTrendSignal {
  if (closes.length < 3 || ema.length !== closes.length) {
    return { kind: 'sideways', ruLabel: 'Флэт', enLabel: 'Sideways', tone: 'slate' };
  }
  const lastClose = closes[closes.length - 1];
  const lastEma = ema[ema.length - 1];
  const prevEma = ema[Math.max(0, ema.length - 4)];
  const emaSlopePct = prevEma > 0 ? ((lastEma - prevEma) / prevEma) * 100 : 0;
  const distPct = lastEma > 0 ? ((lastClose - lastEma) / lastEma) * 100 : 0;

  let moveSum = 0;
  let moveCount = 0;
  const startIdx = Math.max(1, closes.length - 14);
  for (let i = startIdx; i < closes.length; i++) {
    if (closes[i - 1] > 0) {
      moveSum += (Math.abs(closes[i] - closes[i - 1]) / closes[i - 1]) * 100;
      moveCount++;
    }
  }
  const avgMovePct = moveCount > 0 ? moveSum / moveCount : 0.25;

  const isOversold =
    rsi !== null && (prevKind === 'oversold_bounce' ? rsi <= 38 : rsi <= 33);
  if (isOversold) {
    return {
      kind: 'oversold_bounce',
      ruLabel: 'Перепродано · зона отскока',
      enLabel: 'Oversold · bounce zone',
      tone: 'emerald',
    };
  }

  const isOverbought =
    rsi !== null && (prevKind === 'overbought_peak' ? rsi >= 62 : rsi >= 67);
  if (isOverbought) {
    return {
      kind: 'overbought_peak',
      ruLabel: 'Перегрето · риск отката',
      enLabel: 'Overbought · pullback risk',
      tone: 'rose',
    };
  }

  const enterSlope = Math.max(0.1, avgMovePct * 0.25);
  const exitSlope = Math.max(0.02, avgMovePct * 0.06);
  const isUp =
    prevKind === 'uptrend'
      ? emaSlopePct > exitSlope && distPct >= -avgMovePct * 0.35
      : emaSlopePct > enterSlope && distPct >= -avgMovePct * 0.12;
  if (isUp) {
    return {
      kind: 'uptrend',
      ruLabel: 'Восходящий тренд',
      enLabel: 'Uptrend',
      tone: 'emerald',
    };
  }

  const isDown =
    prevKind === 'downtrend'
      ? emaSlopePct < -exitSlope && distPct <= avgMovePct * 0.35
      : emaSlopePct < -enterSlope && distPct <= avgMovePct * 0.12;
  if (isDown) {
    return {
      kind: 'downtrend',
      ruLabel: 'Нисходящий тренд',
      enLabel: 'Downtrend',
      tone: 'rose',
    };
  }

  return { kind: 'sideways', ruLabel: 'Боковик', enLabel: 'Sideways', tone: 'amber' };
}

/**
 * Updates the rightmost live candle in a multi-timeframe candle array with the latest live price tick
 * so higher-timeframe charts (`15m`, `1h`, `4h`) still breathe smoothly in real time every 800ms.
 */
export function patchLiveCandle(candles: readonly CandlePoint[], livePrice: number): CandlePoint[] {
  if (candles.length === 0 || !Number.isFinite(livePrice) || livePrice <= 0) return [...candles];
  const next = candles.slice();
  const last = next[next.length - 1];
  next[next.length - 1] = {
    ...last,
    close: livePrice,
    high: Math.max(last.high, livePrice),
    low: Math.min(last.low, livePrice),
    isLive: true,
  };
  return next;
}

export type HigherTimeframe = '15m' | '1h' | '4h';

export interface ClientFallbackStats {
  change1hPct: number;
  change24hPct: number;
  high24h: number;
  low24h: number;
}

function hashSeedStr(input: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function unitRandFromInts(a: number, b: number, c: number): number {
  let x = (a ^ Math.imul(b, 374761393) ^ Math.imul(c, 668265263)) >>> 0;
  x = Math.imul(x ^ (x >>> 13), 1274126177) >>> 0;
  x = (x ^ (x >>> 16)) >>> 0;
  return x / 4294967296;
}

function tfDurationMs(tf: HigherTimeframe): number {
  if (tf === '15m') return 15 * 60 * 1000;
  if (tf === '1h') return 60 * 60 * 1000;
  return 4 * 60 * 60 * 1000;
}

function tfVolMultiplier(tf: HigherTimeframe): number {
  if (tf === '15m') return 0.42;
  if (tf === '1h') return 0.82;
  return 1.48;
}

/**
 * Deterministic client-side multi-timeframe candle synthesizer (24 OHLC candles)
 * used as an instant fallback while server candles are loading or if the backend
 * does not yet expose `/market/candles`.
 *
 * All 23 closed candles are anchored cleanly to `bucketAnchorPrice` so they remain
 * frozen during the active bucket, while candle #24 breathes live with `livePrice`.
 */
export function buildClientTimeframeCandles(
  coinId: string,
  vol: number,
  bucketAnchorPrice: number,
  livePrice: number,
  tf: HigherTimeframe,
  nowMs: number,
  candleCount = 24
): CandlePoint[] {
  const safeAnchor = Number.isFinite(bucketAnchorPrice) && bucketAnchorPrice > 0 ? bucketAnchorPrice : 1;
  const safeLive = Number.isFinite(livePrice) && livePrice > 0 ? livePrice : safeAnchor;
  const bucketMs = tfDurationMs(tf);
  const currentBucket = Math.floor(nowMs / bucketMs);
  const coinHash = hashSeedStr(`${coinId}:${tf}`);
  const safeVol = Math.max(0.015, Math.min(0.16, Number.isFinite(vol) ? vol : 0.04));
  const stepScale = safeVol * tfVolMultiplier(tf);
  const phase = (coinHash % 628) / 100;
  const wavePeriod = 9 + (coinHash % 9);

  // Build deterministic log returns for the 23 closed buckets preceding currentBucket
  const closedCount = Math.max(1, candleCount - 1);
  const returns = new Array<number>(closedCount);
  for (let i = 0; i < closedCount; i++) {
    const bucketIdx = currentBucket - closedCount + i;
    const u1 = unitRandFromInts(coinHash, bucketIdx, 11);
    const u2 = unitRandFromInts(coinHash, bucketIdx, 29);
    const gauss = (u1 + u2 - 1) * 1.15;
    const trendWave = Math.sin((bucketIdx / wavePeriod) * Math.PI * 2 + phase) * 0.42;
    const rawRet = (gauss + trendWave) * stepScale;
    returns[i] = Math.max(-0.18, Math.min(0.18, rawRet));
  }

  // Reconstruct closes backward from safeAnchor so candle[closedCount - 1].close === safeAnchor
  const closes = new Array<number>(closedCount + 1);
  closes[closedCount] = safeAnchor;
  for (let i = closedCount - 1; i >= 0; i--) {
    closes[i] = Math.max(safeAnchor * 0.15, closes[i + 1] / Math.exp(returns[i]));
  }

  const out: CandlePoint[] = [];
  for (let i = 0; i < closedCount; i++) {
    const open = closes[i];
    const close = closes[i + 1];
    const bucketIdx = currentBucket - closedCount + i;
    const wickUp = (0.18 + 0.72 * unitRandFromInts(coinHash, bucketIdx, 47)) * stepScale;
    const wickDown = (0.18 + 0.72 * unitRandFromInts(coinHash, bucketIdx, 71)) * stepScale;
    const hiBase = Math.max(open, close);
    const loBase = Math.min(open, close);
    out.push({
      open,
      close,
      high: hiBase * (1 + wickUp),
      low: Math.max(loBase * 0.5, loBase * (1 - wickDown)),
      isLive: false,
    });
  }

  // Rightmost live candle starts at safeAnchor and tracks livePrice in real time
  const liveWickBase = stepScale * 0.18;
  const liveHiBase = Math.max(safeAnchor, safeLive);
  const liveLoBase = Math.min(safeAnchor, safeLive);
  out.push({
    open: safeAnchor,
    close: safeLive,
    high: Math.max(liveHiBase, safeAnchor * (1 + liveWickBase * 0.5)),
    low: Math.min(liveLoBase, safeAnchor * (1 - liveWickBase * 0.5)),
    isLive: true,
  });

  return out;
}

/**
 * Deterministic fallback 1h/24h stats coherent with `buildClientTimeframeCandles(..., '1h', ...)`,
 * used when server `stats` have not arrived yet.
 */
export function buildClientCoinStats(
  coinId: string,
  vol: number,
  livePrice: number,
  nowMs: number
): ClientFallbackStats {
  const candles = buildClientTimeframeCandles(coinId, vol, livePrice, livePrice, '1h', nowMs, 24);
  const open24h = candles[0]?.open || livePrice;
  const open1h = candles[Math.max(0, candles.length - 2)]?.open || livePrice;
  let high24h = livePrice;
  let low24h = livePrice;
  for (let i = 0; i < candles.length; i++) {
    if (candles[i].high > high24h) high24h = candles[i].high;
    if (candles[i].low < low24h) low24h = candles[i].low;
  }
  const change1hPct = open1h > 0 ? Number((((livePrice - open1h) / open1h) * 100).toFixed(2)) : 0;
  const change24hPct = open24h > 0 ? Number((((livePrice - open24h) / open24h) * 100).toFixed(2)) : 0;
  return { change1hPct, change24hPct, high24h, low24h };
}

