import type { CoinId, StakingTermId } from '../types/game';
import {
  asObj,
  clamp,
  finiteOrNaN,
  type SyncViolationReason,
  VALID_COIN_SET,
  VALID_LEVERAGES,
} from './antiCheatMetrics';
import { getGridBotMaxSlots, GRID_BOT_LIMITS } from './gridBot';
import type { AuthoritativeMarketCheck } from './marketFeed';
import {
  getStakingAccrual,
  getStakingMaxSlots,
  STAKING_LIMITS,
  STAKING_TERM_MAP,
  VALID_STAKING_TERM_IDS,
} from './staking';
import { getCoinPriceBounds } from './world';

export interface SanitizePositionsContext {
  nextState: Record<string, unknown>;
  existing: Record<string, unknown> | null;
  existingUpdatedAtMs: number;
  verifiedCoins: Array<{ id: CoinId; price: number; prevPrice: number; history: number[] }>;
  cleanHoldings: Record<string, number>;
  authMarket: AuthoritativeMarketCheck | null;
  nowMs: number;
  isAdmin: boolean;
  flag: (reason: SyncViolationReason) => void;
}

/**
 * Validates and sanitizes all open positions and pending orders on sync:
 * futures, spot limit orders, P2P orders, binary options, listings, staking positions, and grid bots.
 */
export function sanitizeOpenPositionsAndOrders(ctx: SanitizePositionsContext): void {
  const {
    nextState,
    existing,
    existingUpdatedAtMs,
    verifiedCoins,
    cleanHoldings,
    authMarket,
    nowMs,
    isAdmin,
    flag,
  } = ctx;

  // Validate open positions & pending orders against negative/NaN/forged bounds
  const coinBoundsById = new Map(verifiedCoins.map((c) => [c.id, getCoinPriceBounds(c.id)]));
  const rawFutures = asObj(nextState.futuresPos);
  if (rawFutures) {
    const fCoin = String(rawFutures.coinId || '');
    const fSide = rawFutures.side;
    const fMargin = finiteOrNaN(rawFutures.margin);
    const fLev = finiteOrNaN(rawFutures.leverage);
    const fEntry = finiteOrNaN(rawFutures.entryPrice);
    const bounds = VALID_COIN_SET.has(fCoin) ? coinBoundsById.get(fCoin as CoinId) : undefined;
    if (
      !bounds ||
      (fSide !== 'long' && fSide !== 'short') ||
      !Number.isFinite(fMargin) ||
      fMargin <= 0 ||
      fMargin > 1_000_000_000 ||
      !VALID_LEVERAGES.has(fLev) ||
      !Number.isFinite(fEntry) ||
      fEntry <= 0 ||
      fEntry < bounds.floor * 0.75 ||
      fEntry > bounds.ceiling * 1.25
    ) {
      flag('invalid_payload_values');
      nextState.futuresPos = null;
    } else if (authMarket && !isAdmin) {
      const prevFut = asObj(existing?.futuresPos);
      const isNewOrChangedFut =
        !prevFut ||
        String(prevFut.coinId || '') !== fCoin ||
        Math.abs((Number(prevFut.entryPrice) || 0) - fEntry) > 1e-8;
      const corridor = authMarket.corridors[fCoin as CoinId];
      if (isNewOrChangedFut && corridor && (fEntry < corridor.min * 0.85 || fEntry > corridor.max * 1.15)) {
        flag('forged_trade_price');
        nextState.futuresPos = null;
      }
    }
  }

  if (Array.isArray(nextState.spotLimitOrders)) {
    if (nextState.spotLimitOrders.length > 20) flag('invalid_payload_values');
    const prevLimitCreatedById = new Map<string, number>();
    if (Array.isArray(existing?.spotLimitOrders)) {
      for (const prevRaw of existing.spotLimitOrders) {
        const prevOrd = asObj(prevRaw);
        if (!prevOrd) continue;
        const pid = typeof prevOrd.id === 'string' ? prevOrd.id : '';
        const pCreated = Number(prevOrd.createdAtMs);
        if (pid && Number.isFinite(pCreated) && pCreated > 0) {
          prevLimitCreatedById.set(pid, Math.floor(pCreated));
        }
      }
    }
    const cleanLimits: Record<string, unknown>[] = [];
    for (const rawOrd of nextState.spotLimitOrders.slice(0, 20)) {
      const ord = asObj(rawOrd);
      if (!ord) {
        flag('invalid_payload_values');
        continue;
      }
      const oCoin = String(ord.coinId || '');
      const oSide = ord.side;
      const oQty = finiteOrNaN(ord.qty);
      const oTarget = finiteOrNaN(ord.targetPrice);
      const oLocked = ord.lockedUsd === undefined ? 0 : finiteOrNaN(ord.lockedUsd);
      const oLockedCoin = ord.lockedCoinQty === undefined ? 0 : finiteOrNaN(ord.lockedCoinQty);
      const oEntry =
        ord.entryPrice === undefined || ord.entryPrice === null
          ? undefined
          : finiteOrNaN(ord.entryPrice);
      const bounds = VALID_COIN_SET.has(oCoin) ? coinBoundsById.get(oCoin as CoinId) : undefined;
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
        (oEntry !== undefined &&
          (!Number.isFinite(oEntry) || oEntry <= 0 || oEntry < bounds.floor * 0.5 || oEntry > bounds.ceiling * 2)) ||
        !Number.isFinite(oLocked) ||
        oLocked < 0 ||
        oLocked > 1_000_000_000 ||
        !Number.isFinite(oLockedCoin) ||
        oLockedCoin < 0 ||
        oLockedCoin > 1_000_000_000
      ) {
        flag('invalid_payload_values');
        // Never silently burn locked funds when sanitizing an admin save (non-admin syncs reject with 422).
        if (isAdmin) {
          if (Number.isFinite(oLocked) && oLocked > 0 && oLocked <= 1_000_000_000) {
            nextState.balance = Number(
              clamp((Number(nextState.balance) || 0) + oLocked, 0, 1_000_000_000).toFixed(2)
            );
          }
          if (
            VALID_COIN_SET.has(oCoin) &&
            Number.isFinite(oLockedCoin) &&
            oLockedCoin > 0 &&
            oLockedCoin <= 1_000_000_000
          ) {
            cleanHoldings[oCoin] = Number(
              clamp((cleanHoldings[oCoin] || 0) + oLockedCoin, 0, 1_000_000_000).toFixed(6)
            );
          }
        }
        continue;
      }
      const ordId = typeof ord.id === 'string' ? ord.id : '';
      const rawCreated = Number(ord.createdAtMs);
      const existingCreated = ordId ? prevLimitCreatedById.get(ordId) : undefined;
      const safeCreatedAtMs =
        existingCreated !== undefined
          ? existingCreated
          : Number.isFinite(rawCreated) && rawCreated > 0
            ? Math.floor(clamp(rawCreated, nowMs - 120_000, nowMs))
            : Math.floor(nowMs);
      cleanLimits.push({
        ...ord,
        ...(oEntry === undefined ? { entryPrice: undefined } : {}),
        createdAtMs: safeCreatedAtMs,
      });
    }
    nextState.spotLimitOrders = cleanLimits;
  }

  if (Array.isArray(nextState.userP2pOrders)) {
    if (nextState.userP2pOrders.length > 20) flag('invalid_payload_values');
    const cleanP2p: Record<string, unknown>[] = [];
    for (const rawOrd of nextState.userP2pOrders.slice(0, 20)) {
      const ord = asObj(rawOrd);
      if (!ord) {
        flag('invalid_payload_values');
        continue;
      }
      const oQty = ord.qty === undefined ? 0 : finiteOrNaN(ord.qty);
      const oUsd = ord.usdAmount === undefined ? 0 : finiteOrNaN(ord.usdAmount);
      const oLocked = ord.lockedUsd === undefined ? 0 : finiteOrNaN(ord.lockedUsd);
      const oLockedCoin = ord.lockedCoinQty === undefined ? 0 : finiteOrNaN(ord.lockedCoinQty);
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

  const rawOptObj = asObj(nextState.activeOption);
  if (rawOptObj) {
    const st = finiteOrNaN(rawOptObj.stake);
    const oCoin = String(rawOptObj.coinId || '');
    const oEntry = finiteOrNaN(rawOptObj.entryPrice);
    if (!Number.isFinite(st) || st <= 0 || st > 1_000_000_000) {
      flag('invalid_payload_values');
      nextState.activeOption = null;
    } else if (authMarket && !isAdmin && VALID_COIN_SET.has(oCoin) && Number.isFinite(oEntry) && oEntry > 0) {
      const corridor = authMarket.corridors[oCoin as CoinId];
      if (corridor && (oEntry < corridor.min * 0.85 || oEntry > corridor.max * 1.15)) {
        flag('forged_trade_price');
        nextState.activeOption = null;
      }
    }
  }
  const rawListObj = asObj(nextState.activeListing);
  if (rawListObj) {
    const st = finiteOrNaN(rawListObj.investedUsd);
    if (!Number.isFinite(st) || st <= 0 || st > 1_000_000_000) {
      flag('invalid_payload_values');
      nextState.activeListing = null;
    }
  }
  // Strip removed Copy Trading legacy fields from incoming snapshots
  delete nextState.activeCopy;
  delete nextState.copyHistory;
  delete nextState.copyStakeAmount;
  delete nextState.copyStopLossPct;

  // Validate active Staking positions & prevent APR / clock / backdate / slot / principal tampering
  const existingStakeMap = new Map<string, Record<string, unknown>>();
  if (existing && Array.isArray(existing.stakingPositions)) {
    for (const raw of existing.stakingPositions) {
      const obj = asObj(raw);
      if (obj && typeof obj.id === 'string' && obj.id) existingStakeMap.set(obj.id, obj);
    }
  }
  const maxSlotsAllowed = Math.min(
    STAKING_LIMITS.maxActivePositionsCap,
    getStakingMaxSlots(String(nextState.housingId || 'home_box'))
  );
  if (Array.isArray(nextState.stakingPositions)) {
    if (nextState.stakingPositions.length > maxSlotsAllowed) {
      flag('invalid_payload_values');
    }
    const cleanStakes: Record<string, unknown>[] = [];
    for (const rawPos of nextState.stakingPositions.slice(0, maxSlotsAllowed)) {
      const pos = asObj(rawPos);
      if (!pos) {
        flag('invalid_payload_values');
        continue;
      }
      const sId = typeof pos.id === 'string' ? pos.id.trim().slice(0, 64) : '';
      const sCoin = String(pos.coinId || '');
      const sTerm = String(pos.termId || '');
      const sQty = finiteOrNaN(pos.principalQty);
      const sEntry = finiteOrNaN(pos.entryPrice);
      const sApr = finiteOrNaN(pos.aprPct);
      const sStart = finiteOrNaN(pos.startedAtMs);
      const sUnlock = finiteOrNaN(pos.unlockAtMs);
      const sLastClaim = finiteOrNaN(pos.lastClaimAtMs);
      const sClaimedTotal = pos.totalRewardClaimedQty === undefined ? 0 : finiteOrNaN(pos.totalRewardClaimedQty);
      const hasRawUnbond = pos.unbondingEndsAtMs !== undefined && pos.unbondingEndsAtMs !== null;
      const sUnbond = hasRawUnbond ? finiteOrNaN(pos.unbondingEndsAtMs) : 0;
      const bounds = VALID_COIN_SET.has(sCoin) ? coinBoundsById.get(sCoin as CoinId) : undefined;
      const term = STAKING_TERM_MAP.get(sTerm as StakingTermId);

      const prevPos = sId ? existingStakeMap.get(sId) : undefined;
      if (
        !sId ||
        !bounds ||
        !term ||
        !VALID_STAKING_TERM_IDS.has(sTerm) ||
        !Number.isFinite(sQty) ||
        sQty <= 0 ||
        sQty > 1_000_000_000 ||
        !Number.isFinite(sEntry) ||
        sEntry <= 0 ||
        sEntry < bounds.floor * 0.5 ||
        sEntry > bounds.ceiling * 2 ||
        !Number.isFinite(sApr) ||
        sApr < 1 ||
        sApr > STAKING_LIMITS.maxSafeAprPct ||
        !Number.isFinite(sStart) ||
        sStart <= 0 ||
        sStart > nowMs + STAKING_LIMITS.antiCheatClockSkewMs ||
        !Number.isFinite(sUnlock) ||
        sUnlock < sStart + term.lockMs - STAKING_LIMITS.antiCheatClockSkewMs ||
        !Number.isFinite(sLastClaim) ||
        sLastClaim < sStart - STAKING_LIMITS.antiCheatClockSkewMs ||
        sLastClaim > nowMs + STAKING_LIMITS.antiCheatClockSkewMs ||
        !Number.isFinite(sClaimedTotal) ||
        sClaimedTotal < 0 ||
        (hasRawUnbond &&
          (term.unbondingMs <= 0 ||
            !Number.isFinite(sUnbond) ||
            sUnbond < sUnlock + term.unbondingMs - STAKING_LIMITS.antiCheatClockSkewMs ||
            sUnbond > nowMs + term.unbondingMs + STAKING_LIMITS.antiCheatClockSkewMs))
      ) {
        flag('invalid_payload_values');
        if (prevPos && !isAdmin) cleanStakes.push(prevPos);
        continue;
      }

      // Brand-new stake cannot be backdated before last server sync to farm instant rewards / skip lock
      const prevSyncAtMs = Number(existingUpdatedAtMs || 0);
      if (!prevPos && existing && prevSyncAtMs > 0 && !isAdmin) {
        if (sStart < prevSyncAtMs - STAKING_LIMITS.antiCheatClockSkewMs) {
          flag('invalid_payload_values');
          continue;
        }
      }

      if (prevPos && !isAdmin) {
        const prevQty = Number(prevPos.principalQty) || 0;
        const prevApr = Number(prevPos.aprPct) || 0;
        const prevLastClaim = Number(prevPos.lastClaimAtMs) || sStart;
        const prevUnlock = Number(prevPos.unlockAtMs) || sUnlock;
        const prevUnbond = Number(prevPos.unbondingEndsAtMs) || 0;
        const prevStart = Number(prevPos.startedAtMs) || sStart;
        const prevAccrual = getStakingAccrual(
          {
            id: sId,
            coinId: sCoin as CoinId,
            termId: sTerm as StakingTermId,
            principalQty: prevQty,
            entryPrice: Number(prevPos.entryPrice) || sEntry,
            aprPct: prevApr,
            startedAtMs: prevStart,
            unlockAtMs: prevUnlock,
            lastClaimAtMs: prevLastClaim,
            totalRewardClaimedQty: Number(prevPos.totalRewardClaimedQty) || 0,
            ...(prevUnbond > 0 ? { unbondingEndsAtMs: prevUnbond } : {}),
          },
          sEntry,
          nowMs + STAKING_LIMITS.antiCheatClockSkewMs
        );
        // Prevent coin/term swaps, backward clock manipulation, shortened lock/unbonding timers, clearing unbonding, or inflated principal
        const unbondTampered =
          prevUnbond > 0 && (!hasRawUnbond || sUnbond < prevUnbond - STAKING_LIMITS.antiCheatClockSkewMs);
        if (
          String(prevPos.coinId || '') !== sCoin ||
          String(prevPos.termId || '') !== sTerm ||
          Math.abs(sStart - prevStart) > STAKING_LIMITS.antiCheatClockSkewMs ||
          sLastClaim < prevLastClaim - STAKING_LIMITS.antiCheatClockSkewMs ||
          sUnlock < prevUnlock - STAKING_LIMITS.antiCheatClockSkewMs ||
          unbondTampered ||
          sQty > prevQty + prevAccrual.accruedQty + 0.0001 ||
          sApr > Math.min(STAKING_LIMITS.maxSafeAprPct, prevApr + STAKING_LIMITS.maxAprRefreshDeltaPct)
        ) {
          flag('invalid_payload_values');
          cleanStakes.push(prevPos);
          continue;
        }
      }

      cleanStakes.push({
        id: sId,
        coinId: sCoin,
        termId: sTerm,
        principalQty: Number(sQty.toFixed(6)),
        entryPrice: Number(sEntry.toFixed(8)),
        aprPct: Number(sApr.toFixed(1)),
        startedAtMs: Math.floor(sStart),
        unlockAtMs: Math.floor(Math.max(sStart + term.lockMs, sUnlock)),
        lastClaimAtMs: Math.floor(Math.max(sStart, Math.min(sLastClaim, nowMs + STAKING_LIMITS.antiCheatClockSkewMs))),
        totalRewardClaimedQty: Number(sClaimedTotal.toFixed(8)),
        ...(hasRawUnbond && sUnbond > 0 ? { unbondingEndsAtMs: Math.floor(sUnbond) } : {}),
      });
    }
    nextState.stakingPositions = cleanStakes;
  } else {
    nextState.stakingPositions = [];
  }
  nextState.stakingHistory = Array.isArray(nextState.stakingHistory)
    ? nextState.stakingHistory.slice(0, STAKING_LIMITS.maxHistoryEntries)
    : [];
  nextState.stakingStreak = clamp(
    Math.floor(Number(nextState.stakingStreak) || 0),
    0,
    STAKING_LIMITS.maxStreakBonusDays
  );

  // Validate active Grid Bots & block slot / backdate / reserve / mark-to-market profit forgery
  const existingGridMap = new Map<string, Record<string, unknown>>();
  if (existing && Array.isArray(existing.gridBots)) {
    for (const raw of existing.gridBots) {
      const obj = asObj(raw);
      if (obj && typeof obj.id === 'string' && obj.id) existingGridMap.set(obj.id, obj);
    }
  }
  const maxGridSlotsAllowed = Math.min(
    GRID_BOT_LIMITS.maxActiveBotsCap,
    getGridBotMaxSlots(String(nextState.housingId || 'home_box'))
  );
  const verifiedPriceMap = new Map<CoinId, number>(verifiedCoins.map((c) => [c.id, c.price]));
  if (Array.isArray(nextState.gridBots)) {
    if (nextState.gridBots.length > maxGridSlotsAllowed) {
      flag('invalid_payload_values');
    }
    const cleanBots: Record<string, unknown>[] = [];
    for (const rawBot of nextState.gridBots.slice(0, maxGridSlotsAllowed)) {
      const bot = asObj(rawBot);
      if (!bot) {
        flag('invalid_payload_values');
        continue;
      }
      const bId = typeof bot.id === 'string' ? bot.id.trim().slice(0, 64) : '';
      const bCoin = String(bot.coinId || '');
      const bLower = finiteOrNaN(bot.lowerPrice);
      const bUpper = finiteOrNaN(bot.upperPrice);
      const bLevels = Math.floor(finiteOrNaN(bot.levels));
      const bBudget = finiteOrNaN(bot.initialBudgetUsd);
      const bEntry = finiteOrNaN(bot.entryPrice);
      const bCash = finiteOrNaN(bot.cashReserveUsd);
      const bQty = finiteOrNaN(bot.coinQty);
      const bRealized = finiteOrNaN(bot.realizedProfitUsd);
      const bHarvested = bot.totalProfitHarvestedUsd === undefined ? 0 : finiteOrNaN(bot.totalProfitHarvestedUsd);
      const bTrades = Math.floor(Number(bot.tradesCount) || 0);
      const bStart = finiteOrNaN(bot.startedAtMs);
      const bLastFill = bot.lastFillAtMs === undefined ? bStart : finiteOrNaN(bot.lastFillAtMs);
      const bounds = VALID_COIN_SET.has(bCoin) ? coinBoundsById.get(bCoin as CoinId) : undefined;
      const curCoinPrice = VALID_COIN_SET.has(bCoin) ? (verifiedPriceMap.get(bCoin as CoinId) ?? bEntry) : bEntry;
      const rangeRatio = bEntry > 0 ? (bUpper - bLower) / bEntry : 0;
      const prevBot = bId ? existingGridMap.get(bId) : undefined;

      if (
        !bId ||
        !bounds ||
        !Number.isFinite(bLower) ||
        !Number.isFinite(bUpper) ||
        bLower <= 0 ||
        bUpper <= bLower ||
        rangeRatio < GRID_BOT_LIMITS.minRangePct * 0.9 ||
        rangeRatio > GRID_BOT_LIMITS.maxRangePct * 1.1 ||
        !Number.isFinite(bBudget) ||
        bBudget < GRID_BOT_LIMITS.minBudgetUsd ||
        bBudget > 10_000_000 ||
        !Number.isFinite(bEntry) ||
        bEntry <= 0 ||
        bEntry < bounds.floor * 0.5 ||
        bEntry > bounds.ceiling * 2 ||
        !Number.isFinite(bLevels) ||
        bLevels < 2 ||
        bLevels > 12 ||
        !Number.isFinite(bCash) ||
        bCash < 0 ||
        bCash > bBudget * 3.5 ||
        !Number.isFinite(bQty) ||
        bQty < 0 ||
        bQty * bEntry > bBudget * 3.5 ||
        !Number.isFinite(bRealized) ||
        bRealized < 0 ||
        bRealized > bBudget * 2 ||
        !Number.isFinite(bHarvested) ||
        bHarvested < 0 ||
        bHarvested > bBudget * 5 ||
        !Number.isFinite(bStart) ||
        bStart <= 0 ||
        bStart > nowMs + GRID_BOT_LIMITS.antiCheatClockSkewMs
      ) {
        flag('invalid_payload_values');
        if (prevBot && !isAdmin) cleanBots.push(prevBot);
        continue;
      }

      const prevGridSyncAtMs = Number(existingUpdatedAtMs || 0);
      if (!prevBot && existing && prevGridSyncAtMs > 0 && !isAdmin) {
        // Brand-new bot cannot be backdated or start with inflated reserves/profits
        const startEquity = bCash + bQty * curCoinPrice + bHarvested;
        if (
          bStart < prevGridSyncAtMs - GRID_BOT_LIMITS.antiCheatClockSkewMs ||
          startEquity > bBudget * 1.35 + 10 ||
          bRealized > bBudget * 0.35 + 5 ||
          bHarvested > bBudget * 0.35 + 5
        ) {
          flag('invalid_payload_values');
          continue;
        }
      }

      if (prevBot && !isAdmin) {
        const prevBudget = Number(prevBot.initialBudgetUsd) || bBudget;
        const prevLower = Number(prevBot.lowerPrice) || bLower;
        const prevUpper = Number(prevBot.upperPrice) || bUpper;
        const prevEntry = Number(prevBot.entryPrice) || bEntry;
        const prevLevels = Math.floor(Number(prevBot.levels) || bLevels);
        const prevStart = Number(prevBot.startedAtMs) || bStart;
        const prevCash = Math.max(0, Number(prevBot.cashReserveUsd) || 0);
        const prevQty = Math.max(0, Number(prevBot.coinQty) || 0);
        const prevRealized = Math.max(0, Number(prevBot.realizedProfitUsd) || 0);
        const prevHarvested = Math.max(0, Number(prevBot.totalProfitHarvestedUsd) || 0);
        const prevTrades = Math.max(0, Math.floor(Number(prevBot.tradesCount) || 0));

        // Bound equity & realized profit gain above mark-to-market price appreciation
        const elapsedSec = Math.max(1, (nowMs - Math.max(prevStart, prevGridSyncAtMs || prevStart)) / 1000);
        const stepRatio = Math.max(0.005, (prevUpper - prevLower) / Math.max(2, prevLevels) / Math.max(0.000001, prevEntry));
        const maxCycleGainUsd =
          (prevBudget / Math.max(2, prevLevels)) * stepRatio * (1 + GRID_BOT_LIMITS.whaleSellBonusRate);
        const maxPlausibleCycles = Math.min(400, Math.ceil(elapsedSec / 2) + 4);
        const maxPlausibleGridGain = maxCycleGainUsd * maxPlausibleCycles + prevBudget * 0.08 + 5;

        const prevMtm = prevCash + prevQty * curCoinPrice + prevHarvested;
        const nextMtm = bCash + bQty * curCoinPrice + bHarvested;
        const mtmExcessGain = nextMtm - prevMtm;
        const realizedDelta = bRealized + bHarvested - (prevRealized + prevHarvested);

        if (
          String(prevBot.coinId || '') !== bCoin ||
          bLevels !== prevLevels ||
          Math.abs(bBudget - prevBudget) > 0.05 ||
          Math.abs(bEntry - prevEntry) > prevEntry * 0.001 ||
          Math.abs(bLower - prevLower) > prevLower * 0.001 ||
          Math.abs(bUpper - prevUpper) > prevUpper * 0.001 ||
          Math.abs(bStart - prevStart) > GRID_BOT_LIMITS.antiCheatClockSkewMs ||
          bHarvested < prevHarvested - 0.05 ||
          bTrades < prevTrades ||
          mtmExcessGain > maxPlausibleGridGain ||
          realizedDelta > maxPlausibleGridGain
        ) {
          flag('invalid_payload_values');
          cleanBots.push(prevBot);
          continue;
        }
      }

      const safeStop =
        typeof bot.stopLossBelowPct === 'number' &&
        Number.isFinite(bot.stopLossBelowPct) &&
        bot.stopLossBelowPct > 0 &&
        bot.stopLossBelowPct <= GRID_BOT_LIMITS.maxStopLossBelowPct
          ? Number(bot.stopLossBelowPct.toFixed(1))
          : null;

      const rawLastEval = Number(bot.lastEvalAtMs);
      const safeLastEval = Math.floor(
        Number.isFinite(rawLastEval) && rawLastEval >= bStart
          ? Math.min(rawLastEval, nowMs + GRID_BOT_LIMITS.antiCheatClockSkewMs)
          : Math.max(
              bStart,
              Number.isFinite(bLastFill)
                ? Math.min(bLastFill, nowMs + GRID_BOT_LIMITS.antiCheatClockSkewMs)
                : bStart
            )
      );

      cleanBots.push({
        id: bId,
        coinId: bCoin,
        lowerPrice: Number(bLower.toFixed(8)),
        upperPrice: Number(bUpper.toFixed(8)),
        levels: bLevels,
        initialBudgetUsd: Number(bBudget.toFixed(2)),
        entryPrice: Number(bEntry.toFixed(8)),
        cashReserveUsd: Number(bCash.toFixed(4)),
        coinQty: Number(bQty.toFixed(6)),
        lastLevelIdx: Math.max(0, Math.min(bLevels, Math.floor(Number(bot.lastLevelIdx) || 0))),
        realizedProfitUsd: Number(bRealized.toFixed(4)),
        totalProfitHarvestedUsd: Number(bHarvested.toFixed(2)),
        tradesCount: Math.max(0, bTrades),
        stopLossBelowPct: safeStop,
        startedAtMs: Math.floor(bStart),
        lastFillAtMs: Math.floor(
          Number.isFinite(bLastFill) && bLastFill >= bStart
            ? Math.min(bLastFill, nowMs + GRID_BOT_LIMITS.antiCheatClockSkewMs)
            : bStart
        ),
        lastEvalAtMs: safeLastEval,
        recentFills: Array.isArray(bot.recentFills)
          ? bot.recentFills.slice(0, GRID_BOT_LIMITS.maxRecentFills)
          : [],
      });
    }
    nextState.gridBots = cleanBots;
  } else {
    nextState.gridBots = [];
  }
  nextState.gridBotHistory = Array.isArray(nextState.gridBotHistory)
    ? nextState.gridBotHistory.slice(0, GRID_BOT_LIMITS.maxHistoryEntries)
    : [];
}
