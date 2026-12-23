import { BALANCE } from './balance';
import { consumeLiquidationShield } from './boostVault';
import type { CoinId, FuturesPosition, GameState } from '../types/game';
import {
  appendDailyPnl,
  formatShortTime,
  formatUsd,
  getActiveDailyEvent,
  getMaxStress,
  getTournamentBonusMult,
  getWeekendSprintInfo,
  hasClan,
} from '../utils/gameEngine';

export type FuturesCloseReasonCode = 'liq' | 'tp' | 'sl';

export interface FuturesTriggerEvaluation {
  reasonCode: FuturesCloseReasonCode;
  closeReason: string;
  pnl: number;
  rawPricePnl: number;
  roePct: number;
}

export interface OfflineFuturesCloseSummary {
  coinId: CoinId;
  side: 'long' | 'short';
  leverage: number;
  margin: number;
  entryPrice: number;
  closePrice: number;
  reasonCode: FuturesCloseReasonCode;
  closeReason: string;
  pnlUsd: number;
  shieldSaved: boolean;
  triggeredAtMs: number;
}

export interface SettleFuturesResult {
  closed: boolean;
  state: GameState;
  summary: OfflineFuturesCloseSummary | null;
}

/** Computes raw and net (after 0.10% round-trip taker fee) PnL for a position at a given price. */
export function computeFuturesPnlAtPrice(
  pos: FuturesPosition,
  currentPrice: number
): { rawPricePnl: number; pnl: number; roePct: number } {
  if (!Number.isFinite(currentPrice) || currentPrice <= 0 || pos.entryPrice <= 0 || pos.margin <= 0) {
    return { rawPricePnl: 0, pnl: 0, roePct: 0 };
  }
  const change = (currentPrice - pos.entryPrice) / pos.entryPrice;
  const dir = pos.side === 'long' ? 1 : -1;
  const rawPricePnl = pos.margin * pos.leverage * change * dir;
  const roundTripFee = pos.margin * pos.leverage * BALANCE.futures.takerFeeRate * 2;
  const pnl = Number((rawPricePnl - roundTripFee).toFixed(2));
  const roePct = (pnl / pos.margin) * 100;
  return { rawPricePnl, pnl, roePct };
}

/**
 * Evaluates whether an open futures position triggers Liquidation (-95% ROE),
 * Take Profit (+tpPct% ROE), or Stop Loss (-slPct% ROE) at `currentPrice`.
 */
export function evaluateFuturesTriggerAtPrice(
  pos: FuturesPosition,
  currentPrice: number,
  lang: 'ru' | 'en'
): FuturesTriggerEvaluation | null {
  const { rawPricePnl, pnl, roePct } = computeFuturesPnlAtPrice(pos, currentPrice);
  if (roePct <= -95) {
    return {
      reasonCode: 'liq',
      closeReason: lang === 'en' ? 'Position liquidated!' : 'Позиция ликвидирована!',
      pnl,
      rawPricePnl,
      roePct,
    };
  }
  if (pos.tpPct !== null && roePct >= pos.tpPct) {
    return {
      reasonCode: 'tp',
      closeReason: `TP (+${pos.tpPct}%)`,
      pnl,
      rawPricePnl,
      roePct,
    };
  }
  if (pos.slPct !== null && roePct <= -pos.slPct) {
    return {
      reasonCode: 'sl',
      closeReason:
        pos.slPct <= 0
          ? `SL B/E (+${Math.abs(pos.slPct)}%)`
          : `SL (-${pos.slPct}%)`,
      pnl,
      rawPricePnl,
      roePct,
    };
  }
  return null;
}

/**
 * Pure deterministic futures TP / SL / Liquidation settlement shared between
 * the live 800ms client loop and the 24/7 server offline settlement engine.
 */
export function settleFuturesPositionAtPrice(
  state: GameState,
  closePrice: number,
  nowMs: number,
  forcedReasonCode?: FuturesCloseReasonCode
): SettleFuturesResult {
  const closedPos = state.futuresPos;
  if (!closedPos || !Number.isFinite(closePrice) || closePrice <= 0) {
    return { closed: false, state, summary: null };
  }

  const evalHit = evaluateFuturesTriggerAtPrice(closedPos, closePrice, state.lang);
  if (!evalHit && !forcedReasonCode) {
    return { closed: false, state, summary: null };
  }

  const { rawPricePnl, pnl } = evalHit ?? computeFuturesPnlAtPrice(closedPos, closePrice);
  const closeReasonCode: FuturesCloseReasonCode = evalHit?.reasonCode ?? forcedReasonCode ?? 'sl';
  let closeReason =
    evalHit?.closeReason ??
    (closeReasonCode === 'liq'
      ? state.lang === 'en'
        ? 'Position liquidated!'
        : 'Позиция ликвидирована!'
      : closeReasonCode === 'tp'
        ? `TP (+${closedPos.tpPct ?? 0}%)`
        : `SL (-${closedPos.slPct ?? 0}%)`);

  let returned = Math.max(0, closedPos.margin + pnl);
  let nextBoostVault = state.boostVault;
  let calmDelta = closeReasonCode === 'liq' ? -10 : pnl > 0 ? 2 : pnl < 0 ? -5 : 0;
  let shieldSaved = false;

  if (closeReasonCode === 'liq') {
    const shieldRes = consumeLiquidationShield(state.boostVault, nowMs);
    if (shieldRes.used) {
      returned = Math.max(returned, Number((closedPos.margin * 0.5).toFixed(2)));
      calmDelta = -5;
      nextBoostVault = shieldRes.vault;
      shieldSaved = true;
      closeReason =
        state.lang === 'en'
          ? `Liquidation Shield saved 50% margin (+${formatUsd(returned, 0)})!`
          : `Щит ликвидации спас 50% маржи (+${formatUsd(returned, 0)})!`;
    }
  }

  const curMaxStress = getMaxStress(state, nowMs);
  const effectivePnl = Number((returned - closedPos.margin).toFixed(2));
  const meaningfulMove = Math.abs(rawPricePnl) >= 0.5;
  const tInfo = getTournamentBonusMult(state, 'futures', closedPos.coinId, nowMs);
  const nextUnlocked = [...state.unlockedCosmetics];
  if (meaningfulMove && tInfo.whaleHit && !nextUnlocked.includes('cos_whale')) {
    nextUnlocked.push('cos_whale');
  }

  const nextState: GameState = {
    ...state,
    balance: Number((state.balance + returned).toFixed(2)),
    futuresPos: null,
    boostVault: nextBoostVault,
    stress: Math.max(0, Math.min(curMaxStress, Math.round(state.stress + calmDelta))),
    unlockedCosmetics: nextUnlocked,
    dailyTournamentPnl: Number(
      (state.dailyTournamentPnl + (effectivePnl > 0 ? effectivePnl * tInfo.mult : effectivePnl)).toFixed(2)
    ),
    seasonBonusPoints: Math.max(
      0,
      state.seasonBonusPoints +
        Math.round(
          effectivePnl *
            0.25 *
            (effectivePnl > 0
              ? (getActiveDailyEvent(state.day, nowMs).seasonPtsMult ?? 1) *
                getWeekendSprintInfo(nowMs).seasonPtsMult
              : 1)
        )
    ),
    clanXp:
      hasClan(state) && meaningfulMove && effectivePnl > 0
        ? state.clanXp + Math.max(5, Math.min(35, Math.round(effectivePnl * 0.45)))
        : state.clanXp,
    dailyStats: {
      ...state.dailyStats,
      tradesToday: state.dailyStats.tradesToday + (meaningfulMove ? 1 : 0),
    },
    weeklyStats: {
      tradesWeek: (state.weeklyStats?.tradesWeek ?? 0) + (meaningfulMove ? 1 : 0),
      jobsWeek: state.weeklyStats?.jobsWeek ?? 0,
      p2pWeek: state.weeklyStats?.p2pWeek ?? 0,
      minigamesWeek: state.weeklyStats?.minigamesWeek ?? 0,
    },
    stats: {
      ...state.stats,
      tradesCount: state.stats.tradesCount + (meaningfulMove ? 1 : 0),
      exchangeProfitTotal: Number(((state.stats.exchangeProfitTotal ?? 0) + effectivePnl).toFixed(2)),
    },
    tradeHistory: [
      {
        id: `tf_${nowMs}`,
        kind: 'futures' as const,
        side: closedPos.side,
        coinId: closedPos.coinId,
        qty: closedPos.margin,
        price: closePrice,
        leverage: closedPos.leverage,
        pnlUsd: effectivePnl,
        day: state.day,
        time: formatShortTime(new Date(nowMs)),
      },
      ...state.tradeHistory,
    ].slice(0, 100),
    dailyPnlHistory: appendDailyPnl(state.dailyPnlHistory, effectivePnl, nowMs),
  };

  return {
    closed: true,
    state: nextState,
    summary: {
      coinId: closedPos.coinId,
      side: closedPos.side,
      leverage: closedPos.leverage,
      margin: closedPos.margin,
      entryPrice: closedPos.entryPrice,
      closePrice,
      reasonCode: closeReasonCode,
      closeReason,
      pnlUsd: effectivePnl,
      shieldSaved,
      triggeredAtMs: nowMs,
    },
  };
}
