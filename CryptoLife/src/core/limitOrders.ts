import type { CoinId, GameState, SpotLimitOrder, TradeHistoryEntry } from '../types/game';
import {
  appendDailyPnl,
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
  targetPrice?: number;
  feeRate?: number;
  feeUsd?: number;
  isMarketable?: boolean;
  totalUsd?: number;
}

export function formatOrderPrice(price: number): string {
  const p = Number(price || 0);
  if (!Number.isFinite(p) || p <= 0) return '$0';
  if (p >= 100) {
    const hasCents = Math.abs(p - Math.round(p)) >= 0.005;
    return `$${p.toLocaleString('en-US', {
      minimumFractionDigits: hasCents ? 2 : 0,
      maximumFractionDigits: 2,
    })}`;
  }
  if (p >= 1) {
    return `$${p.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 3,
    })}`;
  }
  if (p >= 0.01) {
    return `$${p.toLocaleString('en-US', {
      minimumFractionDigits: 4,
      maximumFractionDigits: 4,
    })}`;
  }
  return `$${p.toLocaleString('en-US', {
    minimumFractionDigits: 6,
    maximumFractionDigits: 7,
  })}`;
}

export function formatLimitFillQty(qty: number, coinId: CoinId): string {
  const num = Number(qty || 0);
  if (coinId === 'PEPE' || coinId === 'SHIB' || num >= 100) {
    return num.toLocaleString('en-US', { maximumFractionDigits: 1 });
  }
  if (num >= 10) return num.toFixed(2);
  if (num >= 1) return num.toFixed(3);
  return num.toFixed(5);
}

export function buildLimitFillNote(
  fill: {
    coinId: CoinId;
    side: 'buy' | 'sell';
    qty: number;
    effectivePrice: number;
    fillPrice?: number;
    targetPrice?: number;
    feeRate?: number;
    feeUsd?: number;
    isMarketable?: boolean;
    pnlUsd: number | null;
  },
  lang: 'ru' | 'en',
  opts?: { offline?: boolean; extraCount?: number }
): string {
  const en = lang === 'en';
  const sideLabel =
    fill.side === 'buy'
      ? en
        ? 'bought'
        : 'куплено'
      : en
        ? 'sold'
        : 'продано';
  const qtyStr = fill.qty > 0 ? `${formatLimitFillQty(fill.qty, fill.coinId)} ` : '';
  const effStr = formatOrderPrice(fill.effectivePrice);

  const detailParts: string[] = [];
  const hasTarget =
    typeof fill.targetPrice === 'number' &&
    Number.isFinite(fill.targetPrice) &&
    fill.targetPrice > 0;
  const hasMarketFill =
    typeof fill.fillPrice === 'number' &&
    Number.isFinite(fill.fillPrice) &&
    fill.fillPrice > 0;
  if (hasTarget) {
    detailParts.push(en ? `target ${formatOrderPrice(fill.targetPrice!)}` : `цель ${formatOrderPrice(fill.targetPrice!)}`);
    // If market gapped past target significantly, show raw trigger market price too
    if (hasMarketFill && Math.abs(fill.fillPrice! - fill.targetPrice!) / fill.targetPrice! >= 0.0005) {
      detailParts.push(en ? `market ${formatOrderPrice(fill.fillPrice!)}` : `рынок ${formatOrderPrice(fill.fillPrice!)}`);
    }
  }
  const hasFeeRate =
    typeof fill.feeRate === 'number' && Number.isFinite(fill.feeRate) && fill.feeRate > 0;
  const feePctStr = hasFeeRate ? `${(fill.feeRate! * 100).toFixed(2).replace(/\.00$/, '')}%` : '';
  const feeUsdVal =
    typeof fill.feeUsd === 'number' && Number.isFinite(fill.feeUsd) && fill.feeUsd > 0
      ? fill.feeUsd
      : 0;
  if (fill.isMarketable) {
    const feeLabel = feePctStr
      ? en
        ? `fee ${feePctStr} + slip`
        : `ком. ${feePctStr} + проскальз.`
      : en
        ? 'fee + slippage'
        : 'ком. + проскальз.';
    detailParts.push(feeUsdVal >= 0.01 ? `${feeLabel} / $${feeUsdVal.toFixed(2)}` : feeLabel);
  } else if (hasFeeRate) {
    const feeLabel = en ? `fee ${feePctStr}` : `ком. ${feePctStr}`;
    detailParts.push(feeUsdVal >= 0.01 ? `${feeLabel} / $${feeUsdVal.toFixed(2)}` : feeLabel);
  }

  const pnlPart =
    fill.side === 'sell' && typeof fill.pnlUsd === 'number' && Number.isFinite(fill.pnlUsd)
      ? ` · PnL ${fill.pnlUsd >= 0 ? '+' : '-'}$${Math.abs(fill.pnlUsd).toFixed(2)}`
      : '';
  const detailSuffix = detailParts.length > 0 ? ` (${detailParts.join(', ')})` : '';
  const extraCount = Math.max(0, opts?.extraCount ?? 0);
  const extraPart =
    extraCount > 0
      ? en
        ? ` (+${extraCount} more)`
        : ` (и ещё ${extraCount})`
      : '';

  if (opts?.offline) {
    return en
      ? `Offline limit filled: ${sideLabel} ${qtyStr}${fill.coinId} @ ${effStr}${detailSuffix}${pnlPart}${extraPart}`
      : `Лимитка сработала в оффлайне: ${sideLabel} ${qtyStr}${fill.coinId} по ${effStr}${detailSuffix}${pnlPart}${extraPart}`;
  }
  return en
    ? `Limit filled: ${sideLabel} ${qtyStr}${fill.coinId} @ ${effStr}${detailSuffix}${pnlPart}${extraPart}`
    : `Лимитка исполнена: ${sideLabel} ${qtyStr}${fill.coinId} по ${effStr}${detailSuffix}${pnlPart}${extraPart}`;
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
      if (filledQty <= 0) {
        // Never burn locked USD on a zero-quantity dust fill: refund locked funds in full.
        limitCashDelta += Number(lockedUsd.toFixed(2));
        continue;
      }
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
        time: formatShortTime(new Date(triggeredAtMs)),
      });
      const feeUsd = Number(Math.max(0, actualSpend - filledQty * fillPrice).toFixed(2));
      filledOrders.push({
        orderId: ord.id,
        coinId: ord.coinId,
        side: 'buy',
        qty: filledQty,
        fillPrice,
        effectivePrice: roundedPrice,
        pnlUsd: null,
        triggeredAtMs,
        targetPrice: ord.targetPrice,
        feeRate,
        feeUsd,
        isMarketable: isInstantMarketable,
        totalUsd: actualSpend,
      });
    } else {
      const sellQty = Math.max(0, Number(ord.lockedCoinQty || ord.qty) || 0);
      if (sellQty <= 0) {
        continue;
      }
      const orderUsdEst = sellQty * fillPrice;
      const effectiveSellPrice = isInstantMarketable
        ? getSpotExecutionPrices(
            fillPrice,
            statusMods.spotSlipRate + getSpotOrderImpactSlip(state, orderUsdEst),
            feeRate
          ).sellPrice
        : fillPrice * (1 - feeRate);
      const proceeds = Number((sellQty * effectiveSellPrice).toFixed(2));
      limitCashDelta += proceeds;
      if (proceeds >= 10) countedLimitTrades += 1;
      const storedEntry =
        typeof ord.entryPrice === 'number' && Number.isFinite(ord.entryPrice) && ord.entryPrice > 0
          ? ord.entryPrice
          : undefined;
      const avgCost = storedEntry ?? nextAvg[ord.coinId] ?? fillPrice;
      const realizedPnl = Number((proceeds - sellQty * avgCost).toFixed(2));
      const roundedPrice = Number(effectiveSellPrice.toFixed(fillPrice < 0.01 ? 6 : 4));
      newTradeLogs.unshift({
        id: `tr_${triggeredAtMs}_${limitFilled}`,
        kind: 'limit',
        side: 'sell',
        coinId: ord.coinId,
        qty: sellQty,
        price: roundedPrice,
        pnlUsd: realizedPnl,
        day: state.day,
        time: formatShortTime(new Date(triggeredAtMs)),
      });
      const feeUsd = Number(Math.max(0, sellQty * fillPrice - proceeds).toFixed(2));
      filledOrders.push({
        orderId: ord.id,
        coinId: ord.coinId,
        side: 'sell',
        qty: sellQty,
        fillPrice,
        effectivePrice: roundedPrice,
        pnlUsd: realizedPnl,
        triggeredAtMs,
        targetPrice: ord.targetPrice,
        feeRate,
        feeUsd,
        isMarketable: isInstantMarketable,
        totalUsd: proceeds,
      });
    }
  }

  if (limitFilled === 0) {
    return { state, filledCount: 0, countedTrades: 0, filledOrders: [] };
  }

  (Object.keys(nextAvg) as CoinId[]).forEach((cid) => {
    const held = Number(nextHoldings[cid] || 0);
    const lockedSell = remainingLimits.some((o) => o.side === 'sell' && o.coinId === cid);
    const lockedP2pSell = state.userP2pOrders.some((o) => o.side === 'sell' && o.coinId === cid);
    if (held <= 0 && !lockedSell && !lockedP2pSell) delete nextAvg[cid];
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
      extraTourneyPnl += entry.pnlUsd > 0 ? entry.pnlUsd * tInfo.mult : entry.pnlUsd;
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
    tradeHistory: newTradeLogs.slice(0, 100),
    dailyPnlHistory:
      extraExchangePnl !== 0
        ? appendDailyPnl(state.dailyPnlHistory, extraExchangePnl, nowMs)
        : state.dailyPnlHistory,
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
