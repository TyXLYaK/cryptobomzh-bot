import type { CoinId, TradeHistoryEntry } from '../types/game';

export interface TradeCategorySummary {
  count: number;
  closedCount: number;
  wins: number;
  winRatePct: number;
  totalPnl: number;
}

export interface CoinPnlSummary {
  coinId: CoinId;
  totalPnl: number;
  trades: number;
  wins: number;
  winRatePct: number;
}

export interface TraderStatsSummary {
  totalEntries: number;
  closedCount: number;
  wins: number;
  losses: number;
  winRatePct: number;
  totalPnl: number;
  avgPnl: number;
  avgWin: number;
  avgLoss: number;
  profitFactor: number;
  bestTrade: TradeHistoryEntry | null;
  worstTrade: TradeHistoryEntry | null;
  spotStats: TradeCategorySummary;
  futuresStats: TradeCategorySummary;
  bestCoin: CoinPnlSummary | null;
  worstCoin: CoinPnlSummary | null;
  coinsBreakdown: CoinPnlSummary[];
}

function summarizeCategory(entries: TradeHistoryEntry[]): TradeCategorySummary {
  let closedCount = 0;
  let wins = 0;
  let totalPnl = 0;
  for (const entry of entries) {
    if (typeof entry.pnlUsd === 'number' && Number.isFinite(entry.pnlUsd)) {
      closedCount += 1;
      const pnl = Number(entry.pnlUsd) || 0;
      totalPnl += pnl;
      if (pnl > 0) wins += 1;
    }
  }
  return {
    count: entries.length,
    closedCount,
    wins,
    winRatePct: closedCount > 0 ? Math.round((wins / closedCount) * 100) : 0,
    totalPnl: Number(totalPnl.toFixed(2)),
  };
}

export function computeTraderStats(history: TradeHistoryEntry[] | undefined | null): TraderStatsSummary {
  const list = Array.isArray(history) ? history : [];
  const closed = list.filter(
    (entry) => typeof entry.pnlUsd === 'number' && Number.isFinite(entry.pnlUsd)
  );
  let wins = 0;
  let losses = 0;
  let totalPnl = 0;
  let grossWin = 0;
  let grossLossAbs = 0;
  let bestTrade: TradeHistoryEntry | null = null;
  let worstTrade: TradeHistoryEntry | null = null;
  const coinAgg = new Map<CoinId, { totalPnl: number; trades: number; wins: number }>();

  for (const entry of closed) {
    const pnl = Number(entry.pnlUsd) || 0;
    totalPnl += pnl;
    if (pnl > 0) {
      wins += 1;
      grossWin += pnl;
    } else if (pnl < 0) {
      losses += 1;
      grossLossAbs += Math.abs(pnl);
    }
    if (!bestTrade || pnl > (bestTrade.pnlUsd ?? -Infinity)) {
      bestTrade = entry;
    }
    if (!worstTrade || pnl < (worstTrade.pnlUsd ?? Infinity)) {
      worstTrade = entry;
    }
    const prevCoin = coinAgg.get(entry.coinId);
    if (prevCoin) {
      prevCoin.totalPnl += pnl;
      prevCoin.trades += 1;
      if (pnl > 0) prevCoin.wins += 1;
    } else {
      coinAgg.set(entry.coinId, { totalPnl: pnl, trades: 1, wins: pnl > 0 ? 1 : 0 });
    }
  }

  const closedCount = closed.length;
  const winRatePct = closedCount > 0 ? Math.round((wins / closedCount) * 100) : 0;
  const avgPnl = closedCount > 0 ? Number((totalPnl / closedCount).toFixed(2)) : 0;
  const avgWin = wins > 0 ? Number((grossWin / wins).toFixed(2)) : 0;
  const avgLoss = losses > 0 ? Number((-grossLossAbs / losses).toFixed(2)) : 0;
  const profitFactor =
    grossLossAbs > 0
      ? Number((grossWin / grossLossAbs).toFixed(2))
      : grossWin > 0
        ? 99.9
        : 0;

  const spotEntries = list.filter((e) => e.kind === 'spot' || e.kind === 'limit');
  const futuresEntries = list.filter((e) => e.kind === 'futures');

  const sortedCoins: CoinPnlSummary[] = Array.from(coinAgg.entries())
    .map(([coinId, agg]) => ({
      coinId,
      totalPnl: Number(agg.totalPnl.toFixed(2)),
      trades: agg.trades,
      wins: agg.wins,
      winRatePct: agg.trades > 0 ? Math.round((agg.wins / agg.trades) * 100) : 0,
    }))
    .sort((a, b) => b.totalPnl - a.totalPnl);

  const bestCoin = sortedCoins.length > 0 ? sortedCoins[0] : null;
  const lastCoin = sortedCoins.length > 0 ? sortedCoins[sortedCoins.length - 1] : null;
  const worstCoin =
    lastCoin && (sortedCoins.length > 1 || lastCoin.totalPnl < 0) && lastCoin.coinId !== bestCoin?.coinId
      ? lastCoin
      : lastCoin && sortedCoins.length === 1 && lastCoin.totalPnl < 0
        ? lastCoin
        : null;

  return {
    totalEntries: list.length,
    closedCount,
    wins,
    losses,
    winRatePct,
    totalPnl: Number(totalPnl.toFixed(2)),
    avgPnl,
    avgWin,
    avgLoss,
    profitFactor,
    bestTrade,
    worstTrade,
    spotStats: summarizeCategory(spotEntries),
    futuresStats: summarizeCategory(futuresEntries),
    bestCoin: bestCoin && (sortedCoins.length > 1 || bestCoin.totalPnl >= 0) ? bestCoin : null,
    worstCoin,
    coinsBreakdown: sortedCoins,
  };
}
