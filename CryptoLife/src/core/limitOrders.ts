import type { CoinId, GameState, SpotLimitOrder, TradeHistoryEntry } from '../types/game';
import {
  formatShortTime,
  getActiveDailyEvent,
  getSpotExecutionPrices,
  getSpotFeeRate,
  getSpotOrderImpactSlip,
  getStatusModifiers,
  getTournamentBonusMult,
  getUpdatedAvgEntry,
  getWeekendSprintInfo,
} from '../utils/gameEngine';

export interface LimitOrderTriggerMatch {
  fillPrice: number;
  triggeredAtMs?: number;
}

export interface FilledLimitOrderSummary {
  orderId: string;
  coinId: CoinId;
  side: 'buy' | 'sell';
  qty: number;
  fillPrice: number;
  effectivePrice: number;
  pnlUsd: number | null;
  triggeredAtMs: number;
}

export interface MatchSpotLimitOrdersResult {
  state: GameState;
  filledCount: number;
  countedTrades: number;
  filledOrders: FilledLimitOrderSummary[];
}

/**
 * Returns total coin quantity locked in legacy sell limit orders that do not carry their own
 * `entryPrice` snapshot yet. Used to avoid overwriting `avgEntryPrices[coinId]` on new buys
 * before legacy orders fill.
 */
export function getLegacySellLimitQty(
  spotLimitOrders: SpotLimitOrder[] | undefined,
  coinId: CoinId
): number {
  if (!Array.isArray(spotLimitOrders) || spotLimitOrders.length === 0) return 0;
  let sum = 0;
  for (const ord of spotLimitOrders) {
    if (
      ord.side === 'sell' &&
      ord.coinId === coinId &&
      !(typeof ord.entryPrice === 'number' && Number.isFinite(ord.entryPrice) && ord.entryPrice > 0)
    ) {
      sum += Math.max(0, Number(ord.lockedCoinQty || ord.qty) || 0);
    }
  }
  return sum;
}

/**
 * Pure deterministic spot limit-order matcher shared by both the live client loop (800ms tick)
 * and the authoritative server offline catch-up / background sweep.
 *
 * `resolveTrigger` returns the market fill price if `ord` triggered, or `null` if still open.
 */
export function matchSpotLimitOrders(
  state: GameState,
  resolveTrigger: (ord: SpotLimitOrder) => LimitOrderTriggerMatch | null,
  nowMs: number
): MatchSpotLimitOrdersResult {
  if (!Array.isArray(state.spotLimitOrders) || state.spotLimitOrders.length === 0) {
    return { state, filledCount: 0, countedTrades: 0, filledOrders: [] };
  }

  const remainingLimits: SpotLimitOrder[] = [];
  let limitCashDelta = 0;
  const nextHoldings = { ...state.holdings };
  const nextAvg = { ...state.avgEntryPrices };
  const newTradeLogs: TradeHistoryEntry[] = [...state.tradeHistory];
  const filledOrders: FilledLimitOrderSummary[] = [];
  let limitFilled = 0;
  let countedLimitTrades = 0;
  const feeRate = getSpotFeeRate(state);
  const statusMods = getStatusModifiers(state);

  for (const ord of state.spotLimitOrders) {
    const match = resolveTrigger(ord);
    if (!match || !Number.isFinite(match.fillPrice) || match.fillPrice <= 0) {
      remainingLimits.push(ord);
      continue;
    }

    limitFilled += 1;
    const fillPrice = match.fillPrice;
    const triggeredAtMs =
      typeof match.triggeredAtMs === 'number' && Number.isFinite(match.triggeredAtMs)
        ? match.triggeredAtMs
        : nowMs;
    // Instant marketable limit orders (< 2.5s old) act as taker fills and incur normal slippage/impact
    const isInstantMarketable = triggeredAtMs - (Number(ord.createdAtMs) || 0) < 2500;

    if (ord.side === 'buy') {
      const lockedUsd = Math.max(0, Number(ord.lockedUsd) || 0);
      const orderUsdEst = lockedUsd > 0 ? lockedUsd : ord.qty * fillPrice;
      const effectiveBuyPrice = isInstantMarketable
        ? getSpotExecutionPrices(
            fillPrice,
            statusMods.spotSlipRate + getSpotOrderImpactSlip(state, orderUsdEst),
            feeRate
          ).buyPrice
        : fillPrice * (1 + feeRate);
      const maxAffordableQty = effectiveBuyPrice > 0 ? lockedUsd / effectiveBuyPrice : 0;
      const filledQty = Number(Math.min(ord.qty, maxAffordableQty).toFixed(6));
      const actualSpend = Number(Math.min(lockedUsd, filledQty * effectiveBuyPrice).toFixed(2));
      const refund = Math.max(0, Number((lockedUsd - actualSpend).toFixed(2)));
      limitCashDelta += refund;
      if (actualSpend >= 10) countedLimitTrades += 1;
      const prevQty = Number(nextHoldings[ord.coinId] || 0);
      const legacyLockedQty = getLegacySellLimitQty(state.spotLimitOrders, ord.coinId);
      nextAvg[ord.coinId] = getUpdatedAvgEntry(
        prevQty + legacyLockedQty,
        nextAvg[ord.coinId],
        filledQty,
        effectiveBuyPrice
      );
      nextHoldings[ord.coinId] = Number((prevQty + filledQty).toFixed(6));
      const roundedPrice = Number(effectiveBuyPrice.toFixed(fillPrice < 0.01 ? 6 : 4));
      newTradeLogs.unshift({
        id: `tr_${triggeredAtMs}_${limitFilled}`,
        kind: 'limit',
        side: 'buy',
        coinId: ord.coinId,
        qty: filledQty,
        price: roundedPrice,
        pnlUsd: null,
        day: state.day,
        time: formatShortTime(),
      });
      filledOrders.push({
        orderId: ord.id,
        coinId: ord.coinId,
        side: 'buy',
        qty: filledQty,
        fillPrice,
        effectivePrice: roundedPrice,
        pnlUsd: null,
        triggeredAtMs,
      });
    } else {
      const orderUsdEst = ord.qty * fillPrice;
      const effectiveSellPrice = isInstantMarketable
        ? getSpotExecutionPrices(
            fillPrice,
            statusMods.spotSlipRate + getSpotOrderImpactSlip(state, orderUsdEst),
            feeRate
          ).sellPrice
        : fillPrice * (1 - feeRate);
      const proceeds = Number((ord.qty * effectiveSellPrice).toFixed(2));
      limitCashDelta += proceeds;
      if (proceeds >= 10) countedLimitTrades += 1;
      const storedEntry =
        typeof ord.entryPrice === 'number' && Number.isFinite(ord.entryPrice) && ord.entryPrice > 0
          ? ord.entryPrice
          : undefined;
      const avgCost = storedEntry ?? nextAvg[ord.coinId] ?? fillPrice;
      const realizedPnl = Number((proceeds - ord.qty * avgCost).toFixed(2));
      const roundedPrice = Number(effectiveSellPrice.toFixed(fillPrice < 0.01 ? 6 : 4));
      newTradeLogs.unshift({
        id: `tr_${triggeredAtMs}_${limitFilled}`,
        kind: 'limit',
        side: 'sell',
        coinId: ord.coinId,
        qty: ord.qty,
        price: roundedPrice,
        pnlUsd: realizedPnl,
        day: state.day,
        time: formatShortTime(),
      });
      filledOrders.push({
        orderId: ord.id,
        coinId: ord.coinId,
        side: 'sell',
        qty: ord.qty,
        fillPrice,
        effectivePrice: roundedPrice,
        pnlUsd: realizedPnl,
        triggeredAtMs,
      });
    }
  }

  if (limitFilled === 0) {
    return { state, filledCount: 0, countedTrades: 0, filledOrders: [] };
  }

  (Object.keys(nextAvg) as CoinId[]).forEach((cid) => {
    const held = Number(nextHoldings[cid] || 0);
    const lockedSell = remainingLimits.some((o) => o.side === 'sell' && o.coinId === cid);
    if (held <= 0 && !lockedSell) delete nextAvg[cid];
  });

  let extraTourneyPnl = 0;
  let extraSeasonPts = 0;
  const nextUnlocked = [...state.unlockedCosmetics];
  let extraExchangePnl = 0;
  for (let i = 0; i < limitFilled; i++) {
    const entry = newTradeLogs[i];
    if (!entry) continue;
    const tInfo = getTournamentBonusMult(state, 'limit', entry.coinId, nowMs);
    if (countedLimitTrades > 0 && tInfo.whaleHit && !nextUnlocked.includes('cos_whale')) {
      nextUnlocked.push('cos_whale');
    }
    if (typeof entry.pnlUsd === 'number') {
      extraExchangePnl += entry.pnlUsd;
      extraTourneyPnl += entry.pnlUsd * tInfo.mult;
      const ev = getActiveDailyEvent(undefined, nowMs);
      const weekend = getWeekendSprintInfo(nowMs);
      const ptsMult = (ev.seasonPtsMult ?? 1) * weekend.seasonPtsMult;
      extraSeasonPts += Math.round(entry.pnlUsd * 0.25 * (entry.pnlUsd > 0 ? ptsMult : 1));
    }
  }

  const nextState: GameState = {
    ...state,
    balance: Number((state.balance + limitCashDelta).toFixed(2)),
    holdings: nextHoldings,
    avgEntryPrices: nextAvg,
    spotLimitOrders: remainingLimits,
    tradeHistory: newTradeLogs.slice(0, 30),
    unlockedCosmetics: nextUnlocked,
    dailyTournamentPnl: Number((state.dailyTournamentPnl + extraTourneyPnl).toFixed(2)),
    seasonBonusPoints: Math.max(0, state.seasonBonusPoints + extraSeasonPts),
    dailyStats: { ...state.dailyStats, tradesToday: state.dailyStats.tradesToday + countedLimitTrades },
    weeklyStats: {
      tradesWeek: (state.weeklyStats?.tradesWeek ?? 0) + countedLimitTrades,
      jobsWeek: state.weeklyStats?.jobsWeek ?? 0,
      p2pWeek: state.weeklyStats?.p2pWeek ?? 0,
      minigamesWeek: state.weeklyStats?.minigamesWeek ?? 0,
    },
    stats: {
      ...state.stats,
      tradesCount: state.stats.tradesCount + countedLimitTrades,
      exchangeProfitTotal: Number(((state.stats.exchangeProfitTotal ?? 0) + extraExchangePnl).toFixed(2)),
    },
  };

  return {
    state: nextState,
    filledCount: limitFilled,
    countedTrades: countedLimitTrades,
    filledOrders,
  };
}
