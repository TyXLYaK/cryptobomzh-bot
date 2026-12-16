import { BALANCE } from '../core/balance';
import type { FuturesPosition } from '../types/game';
import type { ChartTimeframe } from '../core/marketFeed';

export interface FuturesTriggerPrices {
  tpPrice: number | null;
  slPrice: number | null;
  liqPrice: number;
}

/**
 * Computes exact price triggers for an open futures position matching
 * useSimulationLoop (including round-trip taker fees and -95% ROE liquidation).
 */
export function getFuturesTriggerPrices(pos: FuturesPosition): FuturesTriggerPrices {
  const lev = Math.max(1, pos.leverage || 1);
  const entry = Math.max(1e-9, pos.entryPrice);
  const feeMove = BALANCE.futures.takerFeeRate * 2;
  const sideSign = pos.side === 'long' ? 1 : -1;

  const priceAtRoe = (roePct: number): number => {
    const move = roePct / 100 / lev + feeMove;
    return Math.max(1e-9, entry * (1 + sideSign * move));
  };

  return {
    tpPrice: pos.tpPct && pos.tpPct > 0 ? priceAtRoe(pos.tpPct) : null,
    slPrice: pos.slPct && pos.slPct > 0 ? priceAtRoe(-pos.slPct) : null,
    liqPrice: priceAtRoe(-95),
  };
}

export interface ChartScaleState {
  key: string;
  min: number;
  max: number;
}

/**
 * Computes Y-axis view bounds cleanly:
 * - On 15m/1h/4h timeframes or whenever coin/style/source changes (e.g. fallback -> server candles),
 *   snaps immediately so switching timeframes never slowly expands over ~10 seconds.
 * - On live 2m ticks, uses responsive damping (0.35) to keep candles steady without vertical jitter.
 */
export function resolveChartYBounds(params: {
  scaleKey: string;
  timeframe: ChartTimeframe;
  rawMin: number;
  rawMax: number;
  targetMin: number;
  targetMax: number;
  prevScale: ChartScaleState | null;
}): ChartScaleState {
  const { scaleKey, timeframe, rawMin, rawMax, targetMin, targetMax, prevScale } = params;

  if (timeframe !== '2m' || !prevScale || prevScale.key !== scaleKey) {
    return { key: scaleKey, min: targetMin, max: targetMax };
  }

  let viewMin =
    rawMin < prevScale.min ? targetMin : prevScale.min + (targetMin - prevScale.min) * 0.35;
  let viewMax =
    rawMax > prevScale.max ? targetMax : prevScale.max + (targetMax - prevScale.max) * 0.35;

  if (rawMin < viewMin) viewMin = targetMin;
  if (rawMax > viewMax) viewMax = targetMax;
  return { key: scaleKey, min: viewMin, max: viewMax };
}
