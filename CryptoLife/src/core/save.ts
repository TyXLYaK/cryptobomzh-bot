import { CARS, HOUSING, STORAGE_KEY } from '../data/gameData';
import type { Coin, CoinId, GameState } from '../types/game';
import { createInitialCoins, createInitialState } from '../utils/gameEngine';
import { normalizeCopyStyle, normalizeFavCoins } from './copytrade';
import { randomSeed } from './rng';
import { FEATURE_UNLOCK_ORDER, getUnlockedFeatures, isFeatureUnlocked } from './unlocks';
import { getCoinPriceBounds, PRICE_HISTORY_LIMIT } from './world';

/**
 * Версия формата сохранения. Увеличивай на 1 каждый раз, когда меняется
 * структура GameState так, что простого «слияния с дефолтами» недостаточно
 * (переименование поля, смена единиц, перенос данных), и добавляй миграцию
 * в MIGRATIONS ниже.
 */
export const SAVE_VERSION = 3;

export interface SavedCoin {
  id: CoinId;
  price: number;
  prevPrice: number;
  history: number[];
}

export interface SavedBundle {
  version?: number;
  state: Partial<GameState>;
  coins?: SavedCoin[];
  savedAtMs?: number;
}

const VALID_TABS = new Set(['market', 'p2p', 'casino', 'city', 'social', 'clans', 'donate', 'referral']);

export function hydrateState(parsed: SavedBundle | null): { state: GameState; coins: Coin[] } {
  const baseState = createInitialState();
  const baseCoins = createInitialCoins();
  if (!parsed?.state) return { state: baseState, coins: baseCoins };

  const rawTab = parsed.state.activeTab as string | undefined;
  const rawCitySubtab = parsed.state.citySubtab as string | undefined;
  const rawSocialSubtab = parsed.state.socialSubtab as string | undefined;
  const migratedTab: GameState['activeTab'] =
    rawTab === 'city' && rawCitySubtab === 'donate'
      ? 'donate'
      : rawTab === 'social' && rawSocialSubtab === 'friends'
        ? 'referral'
        : rawTab === 'shop' || rawTab === 'loan'
          ? 'city'
          : rawTab && VALID_TABS.has(rawTab)
            ? (rawTab as GameState['activeTab'])
            : baseState.activeTab;

  const migratedCitySubtab: GameState['citySubtab'] =
    rawTab === 'loan'
      ? 'money'
      : rawTab === 'shop'
        ? 'shop'
        : rawCitySubtab === 'money' || rawCitySubtab === 'shop' || rawCitySubtab === 'jobs'
          ? rawCitySubtab
          : baseState.citySubtab;

  const validCoinIds = new Set<CoinId>(baseCoins.map((c) => c.id));
  const rawHoldings = parsed.state.holdings || {};
  const safeHoldings = { ...baseState.holdings };
  for (const cid of validCoinIds) {
    const rawQty = Number((rawHoldings as Record<string, unknown>)[cid]);
    safeHoldings[cid] = Number.isFinite(rawQty) && rawQty > 0 ? Number(rawQty.toFixed(6)) : 0;
  }

  const safeAvgEntryPrices: Partial<Record<CoinId, number>> = {};
  if (parsed.state.avgEntryPrices && typeof parsed.state.avgEntryPrices === 'object') {
    for (const [k, v] of Object.entries(parsed.state.avgEntryPrices)) {
      const num = Number(v);
      if (validCoinIds.has(k as CoinId) && Number.isFinite(num) && num > 0) {
        safeAvgEntryPrices[k as CoinId] = num;
      }
    }
  }

  const validLeverages = new Set([2, 5, 10, 25, 50]);
  const rawFocus = Number(parsed.state.focus);
  const rawStress = Number(parsed.state.stress);
  const rawDay = Number(parsed.state.day);
  const rawDaySec = Number(parsed.state.daySecLeft);
  const rawRentDays = Number(parsed.state.rentDaysLeft);
  const rawLev = Number(parsed.state.leverage);

  const rawFutures = parsed.state.futuresPos;
  const safeFuturesPos =
    rawFutures &&
    typeof rawFutures === 'object' &&
    validCoinIds.has(rawFutures.coinId) &&
    (rawFutures.side === 'long' || rawFutures.side === 'short') &&
    Number.isFinite(rawFutures.entryPrice) &&
    rawFutures.entryPrice > 0 &&
    Number.isFinite(rawFutures.margin) &&
    rawFutures.margin > 0 &&
    validLeverages.has(Number(rawFutures.leverage))
      ? {
          coinId: rawFutures.coinId,
          side: rawFutures.side,
          entryPrice: Number(rawFutures.entryPrice),
          margin: Number(rawFutures.margin),
          leverage: Number(rawFutures.leverage),
          tpPct:
            rawFutures.tpPct !== null &&
            Number.isFinite(Number(rawFutures.tpPct)) &&
            Number(rawFutures.tpPct) >= 5 &&
            Number(rawFutures.tpPct) <= 5000
              ? Number(rawFutures.tpPct)
              : null,
          slPct:
            rawFutures.slPct !== null &&
            Number.isFinite(Number(rawFutures.slPct)) &&
            Number(rawFutures.slPct) >= 5 &&
            Number(rawFutures.slPct) <= 95
              ? Number(rawFutures.slPct)
              : null,
        }
      : null;

  const merged: GameState = {
    ...baseState,
    ...parsed.state,
    activeTab: migratedTab,
    citySubtab: migratedCitySubtab,
    balance: Math.max(0, Number.isFinite(Number(parsed.state.balance)) ? Number(parsed.state.balance) : baseState.balance),
    debt: Math.max(0, Number.isFinite(Number(parsed.state.debt)) ? Number(parsed.state.debt) : baseState.debt),
    focus: Math.max(0, Math.min(100, Number.isFinite(rawFocus) ? rawFocus : baseState.focus)),
    stress: Math.max(0, Math.min(100, Number.isFinite(rawStress) ? rawStress : baseState.stress)),
    day: Math.max(1, Number.isFinite(rawDay) ? Math.floor(rawDay) : baseState.day),
    daySecLeft: Math.max(1, Math.min(baseState.daySecLeft, Number.isFinite(rawDaySec) ? Math.floor(rawDaySec) : baseState.daySecLeft)),
    rentDaysLeft: Math.max(1, Math.min(7, Number.isFinite(rawRentDays) ? Math.floor(rawRentDays) : baseState.rentDaysLeft)),
    leverage: validLeverages.has(rawLev) ? rawLev : baseState.leverage,
    futuresPos: safeFuturesPos,
    holdings: safeHoldings,
    avgEntryPrices: safeAvgEntryPrices,
    spotLimitOrders: Array.isArray(parsed.state.spotLimitOrders) ? parsed.state.spotLimitOrders : [],
    tradeHistory: Array.isArray(parsed.state.tradeHistory) ? parsed.state.tradeHistory : [],
    upgrades: { ...baseState.upgrades, ...(parsed.state.upgrades || {}) },
    stats: { ...baseState.stats, ...(parsed.state.stats || {}) },
    dailyStats: {
      ...baseState.dailyStats,
      ...(parsed.state.dailyStats || {}),
      p2pUserOrdersToday: Number(parsed.state.dailyStats?.p2pUserOrdersToday) || 0,
    },
    p2pSellerUsedToday: { ...(parsed.state.p2pSellerUsedToday || {}) },
    claimedDailyTaskIds: Array.isArray(parsed.state.claimedDailyTaskIds)
      ? parsed.state.claimedDailyTaskIds
      : [],
    claimedCareerTierIds:
      Array.isArray(parsed.state.claimedCareerTierIds) && parsed.state.claimedCareerTierIds.length
        ? parsed.state.claimedCareerTierIds
        : ['tier_1'],
    userP2pOrders: Array.isArray(parsed.state.userP2pOrders) ? parsed.state.userP2pOrders : [],
    p2pActivityLog: Array.isArray(parsed.state.p2pActivityLog) ? parsed.state.p2pActivityLog : [],
    chatMessages: Array.isArray(parsed.state.chatMessages)
      ? parsed.state.chatMessages.filter(
          (m) => m && m.id !== 'm1' && m.id !== 'm2' && !String(m.id || '').startsWith('r_')
        )
      : baseState.chatMessages,
    newsAnalyzedIds: Array.isArray(parsed.state.newsAnalyzedIds) ? parsed.state.newsAnalyzedIds : [],
    newsHistory: Array.isArray(parsed.state.newsHistory) ? parsed.state.newsHistory : [],
    crashHistory:
      Array.isArray(parsed.state.crashHistory) && parsed.state.crashHistory.length
        ? parsed.state.crashHistory
        : baseState.crashHistory,
    crashBetHistory: Array.isArray(parsed.state.crashBetHistory)
      ? parsed.state.crashBetHistory.slice(0, 25)
      : [],
    casinoMode:
      parsed.state.casinoMode === 'crash' ||
      parsed.state.casinoMode === 'mines' ||
      parsed.state.casinoMode === 'dice' ||
      parsed.state.casinoMode === 'wheel'
        ? parsed.state.casinoMode
        : 'slots',
    activeMines: (() => {
      const raw = parsed.state.activeMines;
      if (!raw || typeof raw !== 'object') return null;
      const stake = Number(raw.stake);
      const minesCount = Number(raw.minesCount);
      if (
        !Number.isFinite(stake) ||
        stake < 10 ||
        stake > 100 ||
        ![4, 6, 10].includes(minesCount) ||
        !Array.isArray(raw.mineIndices) ||
        !Array.isArray(raw.revealedSafe)
      ) {
        return null;
      }
      const uniqueMines = Array.from(
        new Set(
          raw.mineIndices
            .map((x) => Math.floor(Number(x)))
            .filter((x) => Number.isInteger(x) && x >= 0 && x < 25)
        )
      );
      if (uniqueMines.length !== minesCount) return null;
      const mineSet = new Set(uniqueMines);
      const uniqueSafe = Array.from(
        new Set(
          raw.revealedSafe
            .map((x) => Math.floor(Number(x)))
            .filter((x) => Number.isInteger(x) && x >= 0 && x < 25 && !mineSet.has(x))
        )
      );
      if (uniqueSafe.length > 25 - minesCount) return null;
      return {
        stake: Number(stake.toFixed(2)),
        minesCount,
        mineIndices: uniqueMines,
        revealedSafe: uniqueSafe,
      };
    })(),
    marketTradeTab:
      parsed.state.marketTradeTab === 'futures' ||
      parsed.state.marketTradeTab === 'options' ||
      parsed.state.marketTradeTab === 'listing' ||
      parsed.state.marketTradeTab === 'copy' ||
      parsed.state.marketTradeTab === 'spot'
        ? parsed.state.marketTradeTab
        : 'spot',
    listingStakeAmount: Math.max(
      15,
      Number.isFinite(Number(parsed.state.listingStakeAmount))
        ? Number(parsed.state.listingStakeAmount)
        : baseState.listingStakeAmount
    ),
    activeListing:
      parsed.state.activeListing &&
      typeof parsed.state.activeListing === 'object' &&
      Number(parsed.state.activeListing.roundId) > 0 &&
      Number(parsed.state.activeListing.investedUsd) > 0 &&
      Number(parsed.state.activeListing.netStakeUsd) > 0 &&
      Number(parsed.state.activeListing.entryPrice) > 0 &&
      Number(parsed.state.activeListing.tokenQty) > 0 &&
      (parsed.state.activeListing.tier === 1 ||
        parsed.state.activeListing.tier === 2 ||
        parsed.state.activeListing.tier === 3)
        ? {
            roundId: Math.floor(Number(parsed.state.activeListing.roundId)),
            tokenId: String(parsed.state.activeListing.tokenId || ''),
            ticker: String(parsed.state.activeListing.ticker || ''),
            tier: parsed.state.activeListing.tier,
            investedUsd: Number(parsed.state.activeListing.investedUsd),
            netStakeUsd: Number(parsed.state.activeListing.netStakeUsd),
            entryPrice: Number(parsed.state.activeListing.entryPrice),
            tokenQty: Number(parsed.state.activeListing.tokenQty),
          }
        : null,
    listingHistory: Array.isArray(parsed.state.listingHistory)
      ? parsed.state.listingHistory.slice(0, 20)
      : [],
    listingLastSettledRoundId: Math.max(0, Number(parsed.state.listingLastSettledRoundId) || 0),
    optionStakeAmount: Math.max(
      10,
      Number.isFinite(Number(parsed.state.optionStakeAmount))
        ? Number(parsed.state.optionStakeAmount)
        : baseState.optionStakeAmount
    ),
    optionDurationSec: parsed.state.optionDurationSec === 60 ? 60 : 30,
    activeOption:
      parsed.state.activeOption &&
      typeof parsed.state.activeOption === 'object' &&
      validCoinIds.has(parsed.state.activeOption.coinId) &&
      (parsed.state.activeOption.direction === 'up' || parsed.state.activeOption.direction === 'down') &&
      (parsed.state.activeOption.durationSec === 30 || parsed.state.activeOption.durationSec === 60) &&
      Number.isFinite(parsed.state.activeOption.strikePrice) &&
      parsed.state.activeOption.strikePrice > 0 &&
      Number.isFinite(parsed.state.activeOption.stake) &&
      parsed.state.activeOption.stake > 0 &&
      Number.isFinite(parsed.state.activeOption.payoutMult) &&
      parsed.state.activeOption.payoutMult > 1 &&
      Number.isFinite(parsed.state.activeOption.expiresAtMs) &&
      parsed.state.activeOption.expiresAtMs > 0
        ? {
            id: String(parsed.state.activeOption.id || `opt_${parsed.state.activeOption.expiresAtMs}`),
            coinId: parsed.state.activeOption.coinId,
            direction: parsed.state.activeOption.direction,
            durationSec: parsed.state.activeOption.durationSec,
            strikePrice: Number(parsed.state.activeOption.strikePrice),
            stake: Number(parsed.state.activeOption.stake),
            payoutMult: Number(parsed.state.activeOption.payoutMult),
            openedAtMs: Number(parsed.state.activeOption.openedAtMs) || Date.now(),
            expiresAtMs: Number(parsed.state.activeOption.expiresAtMs),
          }
        : null,
    optionHistory: Array.isArray(parsed.state.optionHistory)
      ? parsed.state.optionHistory.slice(0, 20)
      : [],
    copyStakeAmount: Math.max(
      25,
      Number.isFinite(Number(parsed.state.copyStakeAmount))
        ? Number(parsed.state.copyStakeAmount)
        : baseState.copyStakeAmount
    ),
    copyStopLossPct:
      parsed.state.copyStopLossPct === 20 ||
      parsed.state.copyStopLossPct === 35 ||
      parsed.state.copyStopLossPct === 50
        ? parsed.state.copyStopLossPct
        : 35,
    activeCopy:
      parsed.state.activeCopy &&
      typeof parsed.state.activeCopy === 'object' &&
      typeof parsed.state.activeCopy.traderId === 'string' &&
      parsed.state.activeCopy.traderId.trim().length > 0 &&
      Number.isFinite(parsed.state.activeCopy.investedUsd) &&
      parsed.state.activeCopy.investedUsd > 0 &&
      Number.isFinite(parsed.state.activeCopy.netStakeUsd) &&
      parsed.state.activeCopy.netStakeUsd > 0 &&
      Number.isFinite(parsed.state.activeCopy.startSlotId) &&
      parsed.state.activeCopy.startSlotId > 0
        ? {
            id: String(parsed.state.activeCopy.id || `cpy_${parsed.state.activeCopy.startSlotId}`),
            traderId: String(parsed.state.activeCopy.traderId).trim().slice(0, 64),
            traderNick: String(parsed.state.activeCopy.traderNick || parsed.state.activeCopy.traderId).slice(0, 32),
            traderAvatar: String(parsed.state.activeCopy.traderAvatar || '👤').slice(0, 64),
            traderTag: String(parsed.state.activeCopy.traderTag || '').trim().toUpperCase().slice(0, 4),
            traderRank: Math.max(1, Math.floor(Number(parsed.state.activeCopy.traderRank) || 1)),
            traderStyle: normalizeCopyStyle(parsed.state.activeCopy.traderStyle),
            favCoins: normalizeFavCoins(
              parsed.state.activeCopy.favCoins,
              String(parsed.state.activeCopy.traderId)
            ),
            investedUsd: Number(parsed.state.activeCopy.investedUsd),
            netStakeUsd: Number(parsed.state.activeCopy.netStakeUsd),
            stopLossPct:
              parsed.state.activeCopy.stopLossPct === 20 ||
              parsed.state.activeCopy.stopLossPct === 35 ||
              parsed.state.activeCopy.stopLossPct === 50
                ? parsed.state.activeCopy.stopLossPct
                : 35,
            profitShareRate: Math.max(0, Math.min(0.3, Number(parsed.state.activeCopy.profitShareRate) || 0.15)),
            startSlotId: Math.floor(Number(parsed.state.activeCopy.startSlotId)),
            maxTrades: Math.max(1, Math.min(12, Math.floor(Number(parsed.state.activeCopy.maxTrades) || 6))),
            startedAtMs: Number(parsed.state.activeCopy.startedAtMs) || Date.now(),
          }
        : null,
    copyHistory: Array.isArray(parsed.state.copyHistory)
      ? parsed.state.copyHistory.slice(0, 20)
      : [],
    socialSubtab:
      rawSocialSubtab === 'season' || rawSocialSubtab === 'medals'
        ? rawSocialSubtab
        : 'top',
    seasonMedals: Array.isArray(parsed.state.seasonMedals) ? parsed.state.seasonMedals : [],
    unlockedCosmetics:
      Array.isArray(parsed.state.unlockedCosmetics) && parsed.state.unlockedCosmetics.length
        ? parsed.state.unlockedCosmetics
        : baseState.unlockedCosmetics,
    equippedCosmeticId: parsed.state.equippedCosmeticId || 'cos_default',
    unlockedMessageFrames: (() => {
      const list = Array.isArray(parsed.state.unlockedMessageFrames)
        ? parsed.state.unlockedMessageFrames.filter((x): x is string => typeof x === 'string')
        : [];
      return Array.from(new Set(['msg_default', ...list]));
    })(),
    equippedMessageFrameId:
      typeof parsed.state.equippedMessageFrameId === 'string' && parsed.state.equippedMessageFrameId.trim()
        ? parsed.state.equippedMessageFrameId.trim()
        : 'msg_default',
    unlockedAvatars: Array.isArray(parsed.state.unlockedAvatars)
      ? parsed.state.unlockedAvatars.filter((x): x is string => typeof x === 'string')
      : [],
    adminRevision: Math.max(0, Math.floor(Number(parsed.state.adminRevision) || 0)),
    syndicateId:
      typeof parsed.state.syndicateId === 'string' &&
      !['syn_moon', 'syn_p2p', 'syn_degen', 'syn_whale'].includes(parsed.state.syndicateId) &&
      parsed.state.customSyndicate?.tag
        ? parsed.state.syndicateId
        : '',
    customSyndicate:
      typeof parsed.state.syndicateId === 'string' &&
      !['syn_moon', 'syn_p2p', 'syn_degen', 'syn_whale'].includes(parsed.state.syndicateId) &&
      parsed.state.customSyndicate?.tag
        ? parsed.state.customSyndicate
        : null,
    clanCooldownUntilMs:
      typeof parsed.state.syndicateId === 'string' &&
      ['syn_moon', 'syn_p2p', 'syn_degen', 'syn_whale'].includes(parsed.state.syndicateId)
        ? 0
        : Math.max(0, Number(parsed.state.clanCooldownUntilMs) || 0),
    clanXp:
      typeof parsed.state.syndicateId === 'string' &&
      !['syn_moon', 'syn_p2p', 'syn_degen', 'syn_whale'].includes(parsed.state.syndicateId) &&
      parsed.state.customSyndicate?.tag
        ? Math.max(0, Number(parsed.state.clanXp ?? baseState.clanXp) || 0)
        : 0,
    clanTreasury:
      typeof parsed.state.syndicateId === 'string' &&
      !['syn_moon', 'syn_p2p', 'syn_degen', 'syn_whale'].includes(parsed.state.syndicateId) &&
      parsed.state.customSyndicate?.tag
        ? Math.max(0, Number(parsed.state.clanTreasury ?? baseState.clanTreasury) || 0)
        : 0,
    clanContribTotal:
      typeof parsed.state.syndicateId === 'string' &&
      !['syn_moon', 'syn_p2p', 'syn_degen', 'syn_whale'].includes(parsed.state.syndicateId) &&
      parsed.state.customSyndicate?.tag
        ? Math.max(0, Number(parsed.state.clanContribTotal) || 0)
        : 0,
    clanUpgrades:
      typeof parsed.state.syndicateId === 'string' &&
      !['syn_moon', 'syn_p2p', 'syn_degen', 'syn_whale'].includes(parsed.state.syndicateId) &&
      parsed.state.customSyndicate?.tag
        ? { ...(parsed.state.clanUpgrades || {}) }
        : {},
    clanChatMessages: Array.isArray(parsed.state.clanChatMessages)
      ? parsed.state.clanChatMessages.filter(
          (m) => m && m.id !== 'cm1' && m.id !== 'cm2' && !String(m.id || '').startsWith('cr_')
        )
      : baseState.clanChatMessages,
    unreadClanChat: Boolean(parsed.state.unreadClanChat),
    profileHidden: Boolean(parsed.state.profileHidden),
    referral: {
      ...baseState.referral,
      ...(parsed.state.referral || {}),
      myCode:
        typeof parsed.state.referral?.myCode === 'string' && parsed.state.referral.myCode.trim()
          ? parsed.state.referral.myCode.trim().toUpperCase()
          : baseState.referral.myCode,
      referredByCode:
        typeof parsed.state.referral?.referredByCode === 'string' &&
        parsed.state.referral.referredByCode.trim()
          ? parsed.state.referral.referredByCode.trim().toUpperCase()
          : null,
      referredAtMs: Number.isFinite(parsed.state.referral?.referredAtMs)
        ? Number(parsed.state.referral?.referredAtMs)
        : null,
      inviteeBonusClaimed: Boolean(parsed.state.referral?.inviteeBonusClaimed),
      invitees: Array.isArray(parsed.state.referral?.invitees) ? parsed.state.referral.invitees : [],
      claimedMilestoneIds: Array.isArray(parsed.state.referral?.claimedMilestoneIds)
        ? parsed.state.referral.claimedMilestoneIds
        : [],
      dailyClaimsDate:
        typeof parsed.state.referral?.dailyClaimsDate === 'string' &&
        parsed.state.referral.dailyClaimsDate
          ? parsed.state.referral.dailyClaimsDate
          : baseState.referral.dailyClaimsDate,
      dailyClaimsCount: Math.max(0, Number(parsed.state.referral?.dailyClaimsCount) || 0),
      totalClaimedInvitees: Math.max(0, Number(parsed.state.referral?.totalClaimedInvitees) || 0),
      lastClaimAtMs: Math.max(0, Number(parsed.state.referral?.lastClaimAtMs) || 0),
      deviceFingerprint:
        typeof parsed.state.referral?.deviceFingerprint === 'string' &&
        parsed.state.referral.deviceFingerprint
          ? parsed.state.referral.deviceFingerprint
          : baseState.referral.deviceFingerprint,
    },
    donate: {
      activeBoosts:
        parsed.state.donate?.activeBoosts && typeof parsed.state.donate.activeBoosts === 'object'
          ? {
              ...(Number.isFinite(parsed.state.donate.activeBoosts.boost_focus_24h)
                ? { boost_focus_24h: Number(parsed.state.donate.activeBoosts.boost_focus_24h) }
                : {}),
              ...(Number.isFinite(parsed.state.donate.activeBoosts.boost_job_24h)
                ? { boost_job_24h: Number(parsed.state.donate.activeBoosts.boost_job_24h) }
                : {}),
              ...(Number.isFinite(parsed.state.donate.activeBoosts.boost_vip_7d)
                ? { boost_vip_7d: Number(parsed.state.donate.activeBoosts.boost_vip_7d) }
                : {}),
            }
          : {},
      dailyCashPacksDate:
        typeof parsed.state.donate?.dailyCashPacksDate === 'string' &&
        parsed.state.donate.dailyCashPacksDate
          ? parsed.state.donate.dailyCashPacksDate
          : baseState.donate.dailyCashPacksDate,
      dailyCashPacksCount: Math.max(0, Number(parsed.state.donate?.dailyCashPacksCount) || 0),
      totalStarsSpent: Math.max(0, Number(parsed.state.donate?.totalStarsSpent) || 0),
      claimedChargeIds: Array.isArray(parsed.state.donate?.claimedChargeIds)
        ? parsed.state.donate.claimedChargeIds.filter((x): x is string => typeof x === 'string').slice(-50)
        : [],
    },
    dailyTournamentDate: parsed.state.dailyTournamentDate || baseState.dailyTournamentDate,
    dailyTournamentPnl: Number(parsed.state.dailyTournamentPnl) || 0,
    dailyTournamentWins: Number(parsed.state.dailyTournamentWins) || 0,
    activeSeasonNumber: Number(parsed.state.activeSeasonNumber) || baseState.activeSeasonNumber,
    seasonStartNetWorth: Number(parsed.state.seasonStartNetWorth) || baseState.seasonStartNetWorth,
    seasonBonusPoints: Number(parsed.state.seasonBonusPoints) || 0,
    seasonPeakPoints: Number(parsed.state.seasonPeakPoints) || 0,
    rngSeed: Number.isInteger(parsed.state.rngSeed) ? (parsed.state.rngSeed as number) : baseState.rngSeed,
    rngCounter: Number.isInteger(parsed.state.rngCounter) ? (parsed.state.rngCounter as number) : 0,
    seenFeatureTutorials: Array.isArray(parsed.state.seenFeatureTutorials)
      ? parsed.state.seenFeatureTutorials
      : [],
    activeSideJob:
      parsed.state.activeSideJob &&
      (parsed.state.activeSideJob.job === 'courier' || parsed.state.activeSideJob.job === 'promo') &&
      Number.isFinite(parsed.state.activeSideJob.endsAtMs) &&
      Number.isFinite(parsed.state.activeSideJob.startedAtMs)
        ? parsed.state.activeSideJob
        : null,
    spinning: false,
  };

  if (!HOUSING.some((h) => h.id === merged.housingId)) merged.housingId = 'home_box';
  if (!CARS.some((c) => c.id === merged.carId)) merged.carId = 'car_none';
  if (!baseCoins.some((c) => c.id === merged.selectedCoin)) merged.selectedCoin = 'BTC';

  const mergedCoins = baseCoins.map((c) => {
    const saved = parsed.coins?.find((sc) => sc.id === c.id);
    if (!saved) return c;
    const { floor, ceiling } = getCoinPriceBounds(c.id);
    const clampBound = (v: number) => Math.max(floor, Math.min(ceiling, v));
    const safePrice = clampBound(Number(saved.price) || c.price);
    const safePrev = clampBound(Number(saved.prevPrice) || safePrice);
    const safeHistory =
      Array.isArray(saved.history) && saved.history.length
        ? saved.history.map((h) => clampBound(Number(h) || safePrice))
        : c.history;
    return {
      ...c,
      price: safePrice,
      prevPrice: safePrev,
      history: safeHistory,
    };
  });

  if (!Array.isArray(parsed.state.seenFeatureTutorials) && merged.tutorialDone) {
    const unlocked = getUnlockedFeatures(merged, mergedCoins);
    merged.seenFeatureTutorials = FEATURE_UNLOCK_ORDER.filter((id) => unlocked[id]);
  }
  if (!isFeatureUnlocked('futures', merged, mergedCoins) && merged.marketTradeTab === 'futures') {
    merged.marketTradeTab = 'spot';
  }

  return { state: merged, coins: mergedCoins };
}

/**
 * Миграции: ключ N — функция, которая переводит сохранение версии N в N+1.
 * Сохранения без поля version (всё, что было до введения версионирования)
 * считаются версией 0.
 */
const MIGRATIONS: Record<number, (bundle: SavedBundle) => SavedBundle> = {
  // 0 -> 1: версионирование. Структура не менялась, только штампуем версию;
  // недостающие поля добирает hydrateState.
  0: (bundle) => bundle,
  // 1 -> 2: сид и счётчик детерминированного RNG (рулетка, события, скам в P2P).
  1: (bundle) => ({
    ...bundle,
    state: {
      ...bundle.state,
      rngSeed: Number.isInteger(bundle.state.rngSeed) ? bundle.state.rngSeed : randomSeed(),
      rngCounter: Number.isInteger(bundle.state.rngCounter) ? bundle.state.rngCounter : 0,
    },
  }),
  // 2 -> 3: объединение Магазина и Банка во вкладку «Город», лимит P2P-заявок в день.
  2: (bundle) => {
    const prevTab = bundle.state.activeTab as string | undefined;
    return {
      ...bundle,
      state: {
        ...bundle.state,
        activeTab: prevTab === 'shop' || prevTab === 'loan' ? 'city' : bundle.state.activeTab,
        citySubtab: prevTab === 'loan' ? 'money' : bundle.state.citySubtab || 'shop',
        dailyStats: {
          tradesToday: bundle.state.dailyStats?.tradesToday ?? 0,
          jobsToday: bundle.state.dailyStats?.jobsToday ?? 0,
          p2pDealsToday: bundle.state.dailyStats?.p2pDealsToday ?? 0,
          p2pUserOrdersToday: bundle.state.dailyStats?.p2pUserOrdersToday ?? 0,
        },
      },
    };
  },
};

export type LoadStatus = 'empty' | 'ok' | 'migrated' | 'corrupt' | 'from_future';

export interface LoadResult {
  status: LoadStatus;
  bundle: SavedBundle | null;
  fromVersion: number;
}

function isBundle(value: unknown): value is SavedBundle {
  if (!value || typeof value !== 'object') return false;
  const s = (value as SavedBundle).state;
  return !!s && typeof s === 'object' && !Array.isArray(s);
}

/** Разбирает сырую строку сохранения и прогоняет её через миграции. Ничего не пишет в storage. */
export function parseSave(raw: string | null): LoadResult {
  if (!raw) return { status: 'empty', bundle: null, fromVersion: SAVE_VERSION };
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { status: 'corrupt', bundle: null, fromVersion: 0 };
  }
  if (!isBundle(parsed)) return { status: 'corrupt', bundle: null, fromVersion: 0 };

  const fromVersion = Number.isInteger(parsed.version) ? (parsed.version as number) : 0;
  if (fromVersion > SAVE_VERSION) {
    return { status: 'from_future', bundle: null, fromVersion };
  }

  let bundle: SavedBundle = parsed;
  for (let v = fromVersion; v < SAVE_VERSION; v++) {
    const migrate = MIGRATIONS[v];
    if (!migrate) return { status: 'corrupt', bundle: null, fromVersion };
    bundle = { ...migrate(bundle), version: v + 1 };
  }
  return {
    status: fromVersion === SAVE_VERSION ? 'ok' : 'migrated',
    bundle,
    fromVersion,
  };
}

export function buildBundle(state: GameState, coins: Coin[], nowMs = Date.now()): SavedBundle {
  return {
    version: SAVE_VERSION,
    savedAtMs: nowMs,
    state,
    coins: coins.map((c) => ({
      id: c.id,
      price: c.price,
      prevPrice: c.prevPrice,
      history: c.history.slice(-PRICE_HISTORY_LIMIT),
    })),
  };
}

export function serializeSave(state: GameState, coins: Coin[], nowMs = Date.now()): string {
  return JSON.stringify(buildBundle(state, coins, nowMs));
}

const BACKUP_PREFIX = `${STORAGE_KEY}__backup__`;
const MAX_BACKUPS = 3;

export interface BackupInfo {
  key: string;
  reason: string;
  atMs: number;
  bytes: number;
}

/** Откладывает сырое сохранение в сторону, чтобы миграция/ошибка никогда не стёрла прогресс игрока. */
export function backupRawSave(raw: string, reason: string): void {
  try {
    const key = `${BACKUP_PREFIX}${Date.now()}__${reason}`;
    localStorage.setItem(key, raw);
    const keys = listBackups();
    keys.slice(MAX_BACKUPS).forEach((b) => localStorage.removeItem(b.key));
  } catch {
    // Квота localStorage — бэкап не критичен
  }
}

export function listBackups(): BackupInfo[] {
  const out: BackupInfo[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key || !key.startsWith(BACKUP_PREFIX)) continue;
      const [ts, reason = ''] = key.slice(BACKUP_PREFIX.length).split('__');
      out.push({
        key,
        reason,
        atMs: Number(ts) || 0,
        bytes: (localStorage.getItem(key) || '').length,
      });
    }
  } catch {
    // ignore
  }
  return out.sort((a, b) => b.atMs - a.atMs);
}

export function restoreBackup(key: string): boolean {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return false;
    localStorage.setItem(STORAGE_KEY, raw);
    return true;
  } catch {
    return false;
  }
}

export interface LoadedGame {
  state: GameState;
  coins: Coin[];
  status: LoadStatus;
  fromVersion: number;
}

/**
 * Полный путь загрузки: читает localStorage, мигрирует, при необходимости
 * делает бэкап исходной строки, возвращает готовое состояние.
 */
export function loadGame(): LoadedGame {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
  } catch {
    raw = null;
  }
  const result = parseSave(raw);
  if (raw && result.status !== 'ok' && result.status !== 'empty') {
    backupRawSave(raw, result.status === 'migrated' ? `pre_v${result.fromVersion}` : result.status);
  }
  const hydrated = hydrateState(result.bundle);
  return { ...hydrated, status: result.status, fromVersion: result.fromVersion };
}

/** Для облачных/серверных снимков: тот же конвейер миграций, но без работы с localStorage. */
export function hydrateFromRaw(raw: string): { state: GameState; coins: Coin[] } | null {
  const result = parseSave(raw);
  if (!result.bundle) return null;
  return hydrateState(result.bundle);
}

let savingFrozen = false;

/** Dev-инструменты пишут сейв напрямую и перезагружают страницу: автосохранение не должно его затереть. */
export function freezeSaving(): void {
  savingFrozen = true;
}

export function isSavingFrozen(): boolean {
  return savingFrozen;
}
