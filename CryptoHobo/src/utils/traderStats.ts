import type { TradeHistoryEntry } from '../types/game';

export interface TraderStatsSummary {
  totalEntries: number;
  closedCount: number;
  wins: number;
  losses: number;
  winRatePct: number;
  totalPnl: number;
  avgPnl: number;
  bestTrade: TradeHistoryEntry | null;
  worstTrade: TradeHistoryEntry | null;
}

export function computeTraderStats(history: TradeHistoryEntry[] | undefined | null): TraderStatsSummary {
  const list = Array.isArray(history) ? history : [];
  const closed = list.filter(
    (entry) => typeof entry.pnlUsd === 'number' && Number.isFinite(entry.pnlUsd)
  );
  let wins = 0;
  let losses = 0;
  let totalPnl = 0;
  let bestTrade: TradeHistoryEntry | null = null;
  let worstTrade: TradeHistoryEntry | null = null;

  for (const entry of closed) {
    const pnl = Number(entry.pnlUsd) || 0;
    totalPnl += pnl;
    if (pnl > 0) wins += 1;
    else if (pnl < 0) losses += 1;
    if (!bestTrade || pnl > (bestTrade.pnlUsd ?? -Infinity)) {
      bestTrade = entry;
    }
    if (!worstTrade || pnl < (worstTrade.pnlUsd ?? Infinity)) {
      worstTrade = entry;
    }
  }

  const closedCount = closed.length;
  const winRatePct = closedCount > 0 ? Math.round((wins / closedCount) * 100) : 0;
  const avgPnl = closedCount > 0 ? Number((totalPnl / closedCount).toFixed(2)) : 0;

  return {
    totalEntries: list.length,
    closedCount,
    wins,
    losses,
    winRatePct,
    totalPnl: Number(totalPnl.toFixed(2)),
    avgPnl,
    bestTrade,
    worstTrade,
  };
}
