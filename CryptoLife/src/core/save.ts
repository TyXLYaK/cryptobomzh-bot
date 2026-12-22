import { CARS, CLOTHES, HOUSING, STORAGE_KEY } from '../data/gameData';
import type { Coin, CoinId, GameState } from '../types/game';
import {
  createInitialCoins,
  createInitialState,
  getIsoWeekKey,
  getMaxFocus,
  getMaxStress,
  getNetWorth,
  getPassiveRecoveryConfig,
  getTodayDateKey,
} from '../utils/gameEngine';
import { applyOfflinePassiveRecovery } from './balance';
import { normalizeBoostVault } from './boostVault';
import { normalizeCopyStyle, normalizeFavCoins } from './copytrade';
import { sanitizeP2PTrust } from './p2pTrust';
import { randomSeed } from './rng';
import { FEATURE_UNLOCK_ORDER, getUnlockedFeatures, isFeatureUnlocked } from './unlocks';
import { getCoinPriceBounds, PRICE_HISTORY_LIMIT } from './world';

/**
 * Версия формата сохранения. Увеличивай на 1 каждый раз, когда меняется
 * структура GameState так, что простого «слияния с дефолтами» недостаточно
 * (переименование поля, смена единиц, перенос данных), и добавляй миграцию
 * в MIGRATIONS ниже.
 */
export const SAVE_VERSION = 5;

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
  sig?: string;
}

export interface OfflineRecoveryReport {
  offlineSec: number;
  focusGain: number;
  stressRelief: number;
  focusAfter: number;
  maxFocus: number;
  stressAfter: number;
  maxStress: number;
  savedNetWorth: number;
  savedCoinPrices?: Partial<Record<CoinId, number>>;
}

function fnv1aHash(input: string, seed: number): string {
  let h = seed >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(36);
}

export function computeBundleIntegritySig(bundle: Omit<SavedBundle, 'sig'>): string {
  const s = (bundle.state || {}) as Record<string, unknown>;
  const holdingsObj =
    s.holdings && typeof s.holdings === 'object' && !Array.isArray(s.holdings)
      ? (s.holdings as Record<string, unknown>)
      : {};
  const holdingsPairs = Object.keys(holdingsObj)
    .sort()
    .map((k) => {
      const q = Number(holdingsObj[k]) || 0;
      return q > 0 ? `${k}:${Math.round(q * 1e6)}` : '';
    })
    .filter(Boolean)
    .join(',');

  const upgradesObj =
    s.upgrades && typeof s.upgrades === 'object' && !Array.isArray(s.upgrades)
      ? (s.upgrades as Record<string, unknown>)
      : {};
  const upgradesList = Object.keys(upgradesObj)
    .filter((k) => Boolean(upgradesObj[k]))
    .sort()
    .join(',');

  const sortStrList = (arr: unknown): string =>
    Array.isArray(arr)
      ? arr
          .filter((x): x is string => typeof x === 'string')
          .sort()
          .join(',')
      : '';

  const donateObj =
    s.donate && typeof s.donate === 'object' && !Array.isArray(s.donate)
      ? (s.donate as Record<string, unknown>)
      : {};
  const statsObj =
    s.stats && typeof s.stats === 'object' && !Array.isArray(s.stats)
      ? (s.stats as Record<string, unknown>)
      : {};
  const coinsList = Array.isArray(bundle.coins)
    ? [...bundle.coins]
        .filter((c) => c && typeof c.id === 'string')
        .sort((a, b) => a.id.localeCompare(b.id))
        .map((c) => `${c.id}:${Number(c.price || 0).toFixed(6)}`)
        .join(',')
    : '';

  const canonical = [
    `v=${SAVE_VERSION}`,
    `t=${Math.floor(Number(bundle.savedAtMs) || 0)}`,
    `b=${Math.round((Number(s.balance) || 0) * 100)}`,
    `d=${Math.round((Number(s.debt) || 0) * 100)}`,
    `day=${Math.floor(Number(s.day) || 1)}`,
    `h=${String(s.housingId || 'home_box')}`,
    `c=${String(s.carId || 'car_none')}`,
    `cl=${String(s.clothingId || 'cloth_rags')}`,
    `ocl=${sortStrList(s.ownedClothingIds)}`,
    `hold=${holdingsPairs}`,
    `upg=${upgradesList}`,
    `av=${sortStrList(s.unlockedAvatars)}`,
    `cos=${sortStrList(s.unlockedCosmetics)}`,
    `mf=${sortStrList(s.unlockedMessageFrames)}`,
    `ns=${sortStrList(s.unlockedNameStyles || ['name_default'])}`,
    `sp=${sortStrList(s.unlockedStickerPacks || ['pack_crypto_starter'])}`,
    `ar=${Math.floor(Number(s.adminRevision) || 0)}`,
    `sb=${Math.floor(Number(s.seasonBonusPoints) || 0)}`,
    `st=${Math.floor(Number(donateObj.totalStarsSpent) || 0)}`,
    `tr=${Math.floor(Number(statsObj.tradesCount) || 0)}`,
    `jb=${Math.floor(Number(statsObj.jobsDone) || 0)}`,
    `p2p=${Math.floor(Number(statsObj.p2pDealsCount) || 0)}`,
    `coins=${coinsList}`,
  ].join('|');

  const h1 = fnv1aHash(canonical, 0x811c9dc5);
  const h2 = fnv1aHash(`cb4#${canonical}#guard`, 0x9e3779b1);
  return `${h1}.${h2}`;
}

const VALID_TABS = new Set(['home', 'market', 'p2p', 'city', 'social', 'friends', 'pass', 'clans', 'tournaments', 'minigames', 'donate', 'referral']);

export function hydrateState(
  parsed: SavedBundle | null,
  nowMs = Date.now(),
  opts?: { resetToStartScreen?: boolean }
): { state: GameState; coins: Coin[]; offlineReport?: OfflineRecoveryReport } {
  const baseState = createInitialState();
  const baseCoins = createInitialCoins();
  if (!parsed?.state) return { state: { ...baseState, lastPassiveAtMs: nowMs }, coins: baseCoins };

  const rawTab = parsed.state.activeTab as string | undefined;
  const rawCitySubtab = parsed.state.citySubtab as string | undefined;
  const rawSocialSubtab = parsed.state.socialSubtab as string | undefined;
  const migratedTab: GameState['activeTab'] =
    rawTab === 'city' && rawCitySubtab === 'donate'
      ? 'donate'
      : rawTab === 'social' && rawSocialSubtab === 'friends'
        ? 'referral'
        : rawTab === 'social' && rawSocialSubtab === 'friends_list'
          ? 'friends'
          : rawTab === 'shop' || rawTab === 'loan'
            ? 'city'
            : rawTab === 'p2p'
              ? 'market'
              : rawTab === 'mafia'
                ? 'minigames'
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
            Number(rawFutures.slPct) >= -500 &&
            Number(rawFutures.slPct) <= 95 &&
            (Number(rawFutures.slPct) >= 5 || Number(rawFutures.slPct) <= -0.5)
              ? Number(rawFutures.slPct)
              : null,
          ...(typeof rawFutures.openedAtMs === 'number' &&
          Number.isFinite(rawFutures.openedAtMs) &&
          rawFutures.openedAtMs > 0
            ? { openedAtMs: Math.trunc(rawFutures.openedAtMs) }
            : {}),
        }
      : null;

  const legacyRaw = parsed.state as Record<string, unknown>;
  const rawLegacyCrash = legacyRaw.crashBet as { stake?: unknown; cashedOut?: unknown } | null | undefined;
  const rawLegacyMines = legacyRaw.activeMines as { stake?: unknown } | null | undefined;
  const legacyCrashRefund =
    rawLegacyCrash &&
    typeof rawLegacyCrash === 'object' &&
    !rawLegacyCrash.cashedOut &&
    Number.isFinite(Number(rawLegacyCrash.stake)) &&
    Number(rawLegacyCrash.stake) > 0 &&
    Number(rawLegacyCrash.stake) <= 100
      ? Number(rawLegacyCrash.stake)
      : 0;
  const legacyMinesRefund =
    rawLegacyMines &&
    typeof rawLegacyMines === 'object' &&
    Number.isFinite(Number(rawLegacyMines.stake)) &&
    Number(rawLegacyMines.stake) > 0 &&
    Number(rawLegacyMines.stake) <= 100
      ? Number(rawLegacyMines.stake)
      : 0;
  const legacyCasinoRefund = Number((legacyCrashRefund + legacyMinesRefund).toFixed(2));

  const merged: GameState = {
    ...baseState,
    ...parsed.state,
    activeTab: migratedTab,
    citySubtab: migratedCitySubtab,
    balance: Math.max(
      0,
      Number(
        (
          (Number.isFinite(Number(parsed.state.balance)) ? Number(parsed.state.balance) : baseState.balance) +
          legacyCasinoRefund
        ).toFixed(2)
      )
    ),
    debt: Math.max(0, Number.isFinite(Number(parsed.state.debt)) ? Number(parsed.state.debt) : baseState.debt),
    focus: Math.max(0, Math.min(300, Math.round(Number.isFinite(rawFocus) ? rawFocus : baseState.focus))),
    stress: Math.max(0, Math.min(300, Math.round(Number.isFinite(rawStress) ? rawStress : baseState.stress))),
    day: Math.max(1, Number.isFinite(rawDay) ? Math.floor(rawDay) : baseState.day),
    daySecLeft: Math.max(1, Math.min(baseState.daySecLeft, Number.isFinite(rawDaySec) ? Math.floor(rawDaySec) : baseState.daySecLeft)),
    rentDaysLeft: Math.max(1, Math.min(7, Number.isFinite(rawRentDays) ? Math.floor(rawRentDays) : baseState.rentDaysLeft)),
    leverage: validLeverages.has(rawLev) ? rawLev : baseState.leverage,
    futuresPos: safeFuturesPos,
    holdings: safeHoldings,
    avgEntryPrices: safeAvgEntryPrices,
    spotLimitOrders: Array.isArray(parsed.state.spotLimitOrders) ? parsed.state.spotLimitOrders : [],
    spotProtections: (() => {
      const raw = parsed.state.spotProtections;
      const out: Partial<Record<CoinId, import('../types/game').SpotProtectionOrder>> = {};
      if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
        for (const [k, v] of Object.entries(raw)) {
          if (!validCoinIds.has(k as CoinId) || !v || typeof v !== 'object') continue;
          const ord = v as Partial<import('../types/game').SpotProtectionOrder>;
          const tpPct =
            ord.tpPct !== null && ord.tpPct !== undefined && Number.isFinite(Number(ord.tpPct)) && Number(ord.tpPct) >= 1 && Number(ord.tpPct) <= 500
              ? Number(ord.tpPct)
              : null;
          const slPct =
            ord.slPct !== null && ord.slPct !== undefined && Number.isFinite(Number(ord.slPct)) && Number(ord.slPct) >= 1 && Number(ord.slPct) <= 90
              ? Number(ord.slPct)
              : null;
          const trailingPct =
            ord.trailingPct !== null && ord.trailingPct !== undefined && Number.isFinite(Number(ord.trailingPct)) && Number(ord.trailingPct) >= 1 && Number(ord.trailingPct) <= 50
              ? Number(ord.trailingPct)
              : null;
          if (tpPct === null && slPct === null && trailingPct === null) continue;
          out[k as CoinId] = {
            tpPct,
            slPct,
            trailingPct,
            peakPrice: Number.isFinite(Number(ord.peakPrice)) && Number(ord.peakPrice) > 0 ? Number(ord.peakPrice) : 0,
            createdAtMs: Number.isFinite(Number(ord.createdAtMs)) && Number(ord.createdAtMs) > 0 ? Number(ord.createdAtMs) : nowMs,
          };
        }
      }
      return out;
    })(),
    tradingChallenge: (() => {
      const raw = parsed.state.tradingChallenge;
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
      if (!validCoinIds.has(raw.coinId) || !Number.isFinite(Number(raw.slotId)) || Number(raw.slotId) <= 0) {
        return null;
      }
      return {
        slotId: Math.floor(Number(raw.slotId)),
        coinId: raw.coinId,
        startedAtMs: Number.isFinite(Number(raw.startedAtMs)) ? Number(raw.startedAtMs) : nowMs,
        startNetWorth: Math.max(10, Number(raw.startNetWorth) || 100),
        targetRoiPct: Math.max(0.5, Math.min(25, Number(raw.targetRoiPct) || 2)),
        tradesOnCoin: Math.max(0, Math.floor(Number(raw.tradesOnCoin) || 0)),
        bestRoiPct: Number.isFinite(Number(raw.bestRoiPct)) ? Number(raw.bestRoiPct) : 0,
        claimed: Boolean(raw.claimed),
      };
    })(),
    tradeHistory: Array.isArray(parsed.state.tradeHistory) ? parsed.state.tradeHistory : [],
    upgrades: { ...baseState.upgrades, ...(parsed.state.upgrades || {}) },
    musicEnabled:
      typeof parsed.state.musicEnabled === 'boolean'
        ? parsed.state.musicEnabled
        : parsed.state.soundEnabled !== false,
    tgNotificationsEnabled: parsed.state.tgNotificationsEnabled !== false,
    tgNotifPrefs: (() => {
      const raw = parsed.state.tgNotifPrefs;
      if (!raw || typeof raw !== 'object') {
        return { trading: true, social: true, retention: true };
      }
      return {
        trading: raw.trading !== false,
        social: raw.social !== false,
        retention: raw.retention !== false,
      };
    })(),
    dailyPnlHistory: (() => {
      const raw = parsed.state.dailyPnlHistory;
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
      const out: Record<string, number> = {};
      for (const [k, v] of Object.entries(raw)) {
        if (/^\d{4}-\d{2}-\d{2}$/.test(k) && Number.isFinite(Number(v))) {
          out[k] = Number(Number(v).toFixed(2));
        }
      }
      return out;
    })(),
    stats: {
      ...baseState.stats,
      ...(parsed.state.stats || {}),
      mafiaWins: Math.max(0, Math.floor(Number(parsed.state.stats?.mafiaWins) || 0)),
      mafiaGames: Math.max(0, Math.floor(Number(parsed.state.stats?.mafiaGames) || 0)),
      battleshipWins: Math.max(0, Math.floor(Number(parsed.state.stats?.battleshipWins) || 0)),
      battleshipGames: Math.max(0, Math.floor(Number(parsed.state.stats?.battleshipGames) || 0)),
      battleshipBotWins: Math.max(0, Math.floor(Number(parsed.state.stats?.battleshipBotWins) || 0)),
      raceWins: Math.max(0, Math.floor(Number(parsed.state.stats?.raceWins) || 0)),
      racePodiums: Math.max(0, Math.floor(Number(parsed.state.stats?.racePodiums) || 0)),
      raceGames: Math.max(0, Math.floor(Number(parsed.state.stats?.raceGames) || 0)),
      raceMmr: Math.max(600, Math.floor(Number(parsed.state.stats?.raceMmr) || 1000)),
      minigameWinStreak: Math.max(0, Math.floor(Number(parsed.state.stats?.minigameWinStreak) || 0)),
      minigameBestStreak: Math.max(0, Math.floor(Number(parsed.state.stats?.minigameBestStreak) || 0)),
      minigameStreakRewards: Math.max(0, Math.floor(Number(parsed.state.stats?.minigameStreakRewards) || 0)),
      seasonMinigameWins: Math.max(0, Math.floor(Number(parsed.state.stats?.seasonMinigameWins) || 0)),
      seasonMinigameGames: Math.max(0, Math.floor(Number(parsed.state.stats?.seasonMinigameGames) || 0)),
    },
    ...(() => {
      const todayRealKey = getTodayDateKey(new Date(nowMs));
      const savedQuestDate =
        typeof parsed.state.dailyQuestDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(parsed.state.dailyQuestDate)
          ? parsed.state.dailyQuestDate
          : todayRealKey;
      const isNewRealDay = savedQuestDate !== todayRealKey;
      const curWeekKey = getIsoWeekKey(new Date(nowMs));
      const savedWeekKey =
        typeof parsed.state.weeklyQuestKey === 'string' && /^W-\d{4}-\d{2}-\d{2}$/.test(parsed.state.weeklyQuestKey)
          ? parsed.state.weeklyQuestKey
          : curWeekKey;
      const isNewWeek = savedWeekKey !== curWeekKey;
      return {
        dailyQuestDate: todayRealKey,
        dailyStats: isNewRealDay
          ? {
              tradesToday: 0,
              jobsToday: 0,
              p2pDealsToday: 0,
              p2pUserOrdersToday: Number(parsed.state.dailyStats?.p2pUserOrdersToday) || 0,
              minigamesToday: 0,
            }
          : {
              ...baseState.dailyStats,
              ...(parsed.state.dailyStats || {}),
              p2pUserOrdersToday: Number(parsed.state.dailyStats?.p2pUserOrdersToday) || 0,
              minigamesToday: Math.max(0, Math.floor(Number(parsed.state.dailyStats?.minigamesToday) || 0)),
            },
        claimedDailyTaskIds: isNewRealDay
          ? []
          : Array.isArray(parsed.state.claimedDailyTaskIds)
            ? parsed.state.claimedDailyTaskIds
            : [],
        weeklyQuestKey: curWeekKey,
        weeklyStats: isNewWeek
          ? { tradesWeek: 0, jobsWeek: 0, p2pWeek: 0, minigamesWeek: 0 }
          : {
              tradesWeek: Math.max(0, Math.floor(Number(parsed.state.weeklyStats?.tradesWeek) || 0)),
              jobsWeek: Math.max(0, Math.floor(Number(parsed.state.weeklyStats?.jobsWeek) || 0)),
              p2pWeek: Math.max(0, Math.floor(Number(parsed.state.weeklyStats?.p2pWeek) || 0)),
              minigamesWeek: Math.max(0, Math.floor(Number(parsed.state.weeklyStats?.minigamesWeek) || 0)),
            },
        claimedWeeklyTaskIds: isNewWeek
          ? []
          : Array.isArray(parsed.state.claimedWeeklyTaskIds)
            ? parsed.state.claimedWeeklyTaskIds.filter((x): x is string => typeof x === 'string')
            : [],
        seasonPassClaimedFree: Array.isArray(parsed.state.seasonPassClaimedFree)
          ? Array.from(new Set(parsed.state.seasonPassClaimedFree.map((n) => Math.floor(Number(n))).filter((n) => n >= 1 && n <= 30)))
          : [],
        seasonPassClaimedPro: Array.isArray(parsed.state.seasonPassClaimedPro)
          ? Array.from(new Set(parsed.state.seasonPassClaimedPro.map((n) => Math.floor(Number(n))).filter((n) => n >= 1 && n <= 30)))
          : [],
      };
    })(),
    p2pSellerUsedToday: { ...(parsed.state.p2pSellerUsedToday || {}) },
    claimedCareerTierIds:
      Array.isArray(parsed.state.claimedCareerTierIds) && parsed.state.claimedCareerTierIds.length
        ? parsed.state.claimedCareerTierIds
        : ['tier_1'],
    userP2pOrders: Array.isArray(parsed.state.userP2pOrders) ? parsed.state.userP2pOrders : [],
    p2pActivityLog: Array.isArray(parsed.state.p2pActivityLog) ? parsed.state.p2pActivityLog : [],
    chatMessages: [],
    unreadChat: false,
    newsAnalyzedIds: Array.isArray(parsed.state.newsAnalyzedIds) ? parsed.state.newsAnalyzedIds : [],
    newsHistory: Array.isArray(parsed.state.newsHistory) ? parsed.state.newsHistory : [],
    marketTradeTab:
      rawTab === 'p2p'
        ? 'p2p'
        : parsed.state.marketTradeTab === 'futures' ||
            parsed.state.marketTradeTab === 'options' ||
            parsed.state.marketTradeTab === 'listing' ||
            parsed.state.marketTradeTab === 'copy' ||
            parsed.state.marketTradeTab === 'p2p' ||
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
    unlockedNameStyles: (() => {
      const list = Array.isArray(parsed.state.unlockedNameStyles)
        ? parsed.state.unlockedNameStyles.filter((x): x is string => typeof x === 'string')
        : [];
      return Array.from(new Set(['name_default', ...list]));
    })(),
    equippedNameStyleId:
      typeof parsed.state.equippedNameStyleId === 'string' && parsed.state.equippedNameStyleId.trim()
        ? parsed.state.equippedNameStyleId.trim()
        : 'name_default',
    unlockedAvatars: Array.isArray(parsed.state.unlockedAvatars)
      ? parsed.state.unlockedAvatars.filter((x): x is string => typeof x === 'string')
      : [],
    unlockedStickerPacks: (() => {
      const list = Array.isArray(parsed.state.unlockedStickerPacks)
        ? parsed.state.unlockedStickerPacks.filter((x): x is string => typeof x === 'string')
        : [];
      return Array.from(new Set(['pack_crypto_starter', 'pack_funny_emotions', ...list]));
    })(),
    adminRevision: Math.max(0, Math.floor(Number(parsed.state.adminRevision) || 0)),
    saveSeq: Math.max(0, Math.floor(Number(parsed.state.saveSeq) || 0)),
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
              ...(Number.isFinite(parsed.state.donate.activeBoosts.boost_energy_24h)
                ? { boost_energy_24h: Number(parsed.state.donate.activeBoosts.boost_energy_24h) }
                : {}),
              ...(Number.isFinite(parsed.state.donate.activeBoosts.boost_job_24h)
                ? { boost_job_24h: Number(parsed.state.donate.activeBoosts.boost_job_24h) }
                : {}),
              ...(Number.isFinite(parsed.state.donate.activeBoosts.boost_trader_24h)
                ? { boost_trader_24h: Number(parsed.state.donate.activeBoosts.boost_trader_24h) }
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
      starsBalance: Math.max(0, Math.floor(Number(parsed.state.donate?.starsBalance) || 0)),
      dailyAdsDate:
        typeof parsed.state.donate?.dailyAdsDate === 'string' && parsed.state.donate.dailyAdsDate
          ? parsed.state.donate.dailyAdsDate
          : baseState.donate.dailyAdsDate || baseState.donate.dailyCashPacksDate,
      dailyAdsCount: Math.max(0, Math.floor(Number(parsed.state.donate?.dailyAdsCount) || 0)),
      ...(Number.isFinite(Number(parsed.state.donate?.seasonPassProSeason)) &&
      Number(parsed.state.donate?.seasonPassProSeason) > 0
        ? { seasonPassProSeason: Math.floor(Number(parsed.state.donate?.seasonPassProSeason)) }
        : {}),
      ...(parsed.state.donate?.starterPackClaimed ? { starterPackClaimed: true } : {}),
    },
    boostVault: normalizeBoostVault(parsed.state.boostVault, nowMs),
    dailyTournamentDate: parsed.state.dailyTournamentDate || baseState.dailyTournamentDate,
    dailyTournamentPnl: Number(parsed.state.dailyTournamentPnl) || 0,
    dailyTournamentWins: Number(parsed.state.dailyTournamentWins) || 0,
    activeSeasonNumber: Number(parsed.state.activeSeasonNumber) || baseState.activeSeasonNumber,
    seasonStartNetWorth: Number(parsed.state.seasonStartNetWorth) || baseState.seasonStartNetWorth,
    seasonBonusPoints: Number(parsed.state.seasonBonusPoints) || 0,
    seasonP2pProfit: Number.isFinite(Number(parsed.state.seasonP2pProfit))
      ? Number(Number(parsed.state.seasonP2pProfit).toFixed(2))
      : 0,
    seasonPeakPoints: Number(parsed.state.seasonPeakPoints) || 0,
    clanSubtab:
      parsed.state.clanSubtab === 'hq' ||
      parsed.state.clanSubtab === 'research' ||
      parsed.state.clanSubtab === 'roster' ||
      parsed.state.clanSubtab === 'war' ||
      parsed.state.clanSubtab === 'browse'
        ? parsed.state.clanSubtab
        : 'hq',
    rngSeed: Number.isInteger(parsed.state.rngSeed) ? (parsed.state.rngSeed as number) : baseState.rngSeed,
    rngCounter: Number.isInteger(parsed.state.rngCounter) ? (parsed.state.rngCounter as number) : 0,
    seenFeatureTutorials: Array.isArray(parsed.state.seenFeatureTutorials)
      ? parsed.state.seenFeatureTutorials.filter((id) => (id as string) !== 'casino')
      : [],
    storySeenIds: Array.isArray(parsed.state.storySeenIds)
      ? parsed.state.storySeenIds.filter((x): x is string => typeof x === 'string')
      : [],
    activeSideJob:
      parsed.state.activeSideJob &&
      (['dogwalk', 'courier', 'barista', 'promo', 'loader', 'qa_test'] as const).includes(
        parsed.state.activeSideJob.job
      ) &&
      Number.isFinite(parsed.state.activeSideJob.endsAtMs) &&
      Number.isFinite(parsed.state.activeSideJob.startedAtMs)
        ? parsed.state.activeSideJob
        : null,
    p2pTrust: sanitizeP2PTrust(parsed.state.p2pTrust),
    lastPassiveAtMs: nowMs,
    lastSpotTradeAtMs:
      Number.isFinite(Number(parsed.state.lastSpotTradeAtMs)) &&
      Number(parsed.state.lastSpotTradeAtMs) > 0
        ? Math.floor(Number(parsed.state.lastSpotTradeAtMs))
        : undefined,
  };

  const mergedAny = merged as unknown as Record<string, unknown>;
  delete mergedAny.casinoMode;
  delete mergedAny.activeMines;
  delete mergedAny.crashBetAmount;
  delete mergedAny.crashBet;
  delete mergedAny.crashLastSettledRoundId;
  delete mergedAny.crashHistory;
  delete mergedAny.crashBetHistory;
  delete mergedAny.bet;
  delete mergedAny.spinning;

  if (!HOUSING.some((h) => h.id === merged.housingId)) merged.housingId = 'home_box';
  if (!CARS.some((c) => c.id === merged.carId)) merged.carId = 'car_none';
  if (!CLOTHES.some((c) => c.id === merged.clothingId)) merged.clothingId = 'cloth_rags';
  const validClothingIds = new Set(CLOTHES.map((c) => c.id));
  const rawOwnedClothes = Array.isArray(parsed.state.ownedClothingIds)
    ? parsed.state.ownedClothingIds.filter((x): x is string => typeof x === 'string' && validClothingIds.has(x))
    : [];
  merged.ownedClothingIds = Array.from(new Set(['cloth_rags', ...rawOwnedClothes, merged.clothingId]));
  if (!baseCoins.some((c) => c.id === merged.selectedCoin)) merged.selectedCoin = 'BTC';

  const maxFocus = getMaxFocus(merged, nowMs);
  const maxStress = getMaxStress(merged, nowMs);
  const passiveRates = getPassiveRecoveryConfig(merged, nowMs);
  merged.focus = Math.max(0, Math.min(maxFocus, Math.round(merged.focus)));
  // One-time migration from legacy ascending stress (0=calm..maxStress=tilt) to unified reserve scale (maxStress=calm..0=tilt).
  if (parsed.state.stressScaleVersion !== 2) {
    if (Number.isFinite(rawStress)) {
      const clampedLegacy = Math.max(0, Math.min(maxStress, Math.round(rawStress)));
      merged.stress = Math.max(0, Math.min(maxStress, maxStress - clampedLegacy));
    } else {
      merged.stress = Math.max(0, Math.min(maxStress, Math.round(baseState.stress)));
    }
  } else {
    merged.stress = Math.max(0, Math.min(maxStress, Math.round(merged.stress)));
  }
  merged.stressScaleVersion = 2;

  // Offline passive energy and calm/stress recovery while player was away
  let offlineSecTotal = 0;
  let offlineFocusGain = 0;
  let offlineStressRelief = 0;
  const refPassiveMs =
    Number.isFinite(Number(parsed.state.lastPassiveAtMs)) && Number(parsed.state.lastPassiveAtMs) > 0
      ? Number(parsed.state.lastPassiveAtMs)
      : Number.isFinite(Number(parsed.savedAtMs)) && Number(parsed.savedAtMs) > 0
        ? Number(parsed.savedAtMs)
        : 0;
  if (refPassiveMs > 0 && nowMs > refPassiveMs) {
    const offlineSec = Math.floor((nowMs - refPassiveMs) / 1000);
    if (offlineSec > 0) {
      const beforeFocus = merged.focus;
      const beforeStress = merged.stress;
      const recovered = applyOfflinePassiveRecovery(
        merged.focus,
        merged.stress,
        offlineSec,
        undefined,
        maxFocus,
        maxStress,
        passiveRates
      );
      merged.focus = recovered.focus;
      merged.stress = recovered.stress;
      offlineSecTotal = offlineSec;
      offlineFocusGain = Math.max(0, recovered.focus - beforeFocus);
      offlineStressRelief = Math.max(0, recovered.stress - beforeStress);
    }
  }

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
  if (
    (merged.marketTradeTab === 'futures' && !isFeatureUnlocked('futures', merged, mergedCoins)) ||
    (merged.marketTradeTab === 'options' && !isFeatureUnlocked('options', merged, mergedCoins)) ||
    (merged.marketTradeTab === 'listing' && !isFeatureUnlocked('listing', merged, mergedCoins)) ||
    (merged.marketTradeTab === 'copy' && !isFeatureUnlocked('copy', merged, mergedCoins)) ||
    (merged.marketTradeTab === 'p2p' && !isFeatureUnlocked('p2p', merged, mergedCoins))
  ) {
    merged.marketTradeTab = 'spot';
  }
  if (
    (merged.activeTab === 'social' && !isFeatureUnlocked('social', merged, mergedCoins)) ||
    (merged.activeTab === 'clans' && !isFeatureUnlocked('clans', merged, mergedCoins))
  ) {
    merged.activeTab = 'home';
  }
  if (merged.activeTab === 'city' && merged.citySubtab === 'money' && !isFeatureUnlocked('bank', merged, mergedCoins)) {
    merged.citySubtab = 'shop';
  }

  if (opts?.resetToStartScreen) {
    merged.activeTab = 'home';
    merged.marketTradeTab = 'spot';
  }

  const hasRealProgress =
    merged.day > 1 ||
    merged.stats.tradesCount > 0 ||
    merged.stats.futuresOpened > 0 ||
    merged.balance > 150 ||
    merged.housingId !== 'home_box';

  const savedCoinPrices: Partial<Record<CoinId, number>> = {};
  for (const c of mergedCoins) {
    savedCoinPrices[c.id] = c.price;
  }

  const offlineReport: OfflineRecoveryReport | undefined =
    offlineSecTotal >= 45 * 60 && hasRealProgress
      ? {
          offlineSec: offlineSecTotal,
          focusGain: offlineFocusGain,
          stressRelief: offlineStressRelief,
          focusAfter: merged.focus,
          maxFocus,
          stressAfter: merged.stress,
          maxStress,
          savedNetWorth: getNetWorth(merged, mergedCoins),
          savedCoinPrices,
        }
      : undefined;

  return { state: merged, coins: mergedCoins, offlineReport };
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
  // 3 -> 4: подпись целостности сейва + постепенное 9-этапное открытие функций для новичков
  // (для опытных игроков после обучения уже открытые новые разделы не спамят повторными окнами).
  3: (bundle) => {
    const s = bundle.state || {};
    const stats = (s.stats && typeof s.stats === 'object' ? s.stats : {}) as Partial<GameState['stats']>;
    const tradesCount = Number(stats.tradesCount) || 0;
    const isVeteran =
      Boolean(s.tutorialDone) &&
      ((Number(s.day) || 1) >= 3 ||
        tradesCount >= 3 ||
        (typeof s.housingId === 'string' && s.housingId !== 'home_box') ||
        (Number(s.balance) || 0) >= 250);

    let seen = Array.isArray(s.seenFeatureTutorials) ? [...s.seenFeatureTutorials] : [];
    if (isVeteran) {
      const newlyGated: Array<GameState['seenFeatureTutorials'][number]> = [
        'bank',
        'options',
        'social',
        'listing',
        'copy',
      ];
      seen = Array.from(new Set([...seen, ...newlyGated]));
    }
    return {
      ...bundle,
      state: {
        ...s,
        seenFeatureTutorials: seen,
      },
    };
  },
  // 4 -> 5: единая шкала спокойствия/стресса (maxStress -> 0, как у энергии).
  // Само преобразование значения выполняется в hydrateState с учётом всех бонусов maxStress
  // (жильё, авто, одежда, клан, бусты) и флага stressScaleVersion = 2.
  4: (bundle) => bundle,
};

export type LoadStatus = 'empty' | 'ok' | 'migrated' | 'corrupt' | 'from_future' | 'tampered';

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

  if (fromVersion === SAVE_VERSION) {
    const expectedSig = computeBundleIntegritySig(parsed);
    if (typeof parsed.sig !== 'string' || parsed.sig !== expectedSig) {
      return { status: 'tampered', bundle: null, fromVersion };
    }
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
  const compactState: GameState = {
    ...state,
    chatMessages: [],
    clanChatMessages: [],
    newsHistory: Array.isArray(state.newsHistory) ? state.newsHistory.slice(0, 10) : [],
    tradeHistory: Array.isArray(state.tradeHistory) ? state.tradeHistory.slice(0, 100) : [],
  };
  const baseBundle: Omit<SavedBundle, 'sig'> = {
    version: SAVE_VERSION,
    savedAtMs: nowMs,
    state: compactState,
    coins: coins.map((c) => ({
      id: c.id,
      price: c.price,
      prevPrice: c.prevPrice,
      history: c.history.slice(-PRICE_HISTORY_LIMIT),
    })),
  };
  return {
    ...baseBundle,
    sig: computeBundleIntegritySig(baseBundle),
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
  offlineReport?: OfflineRecoveryReport;
}

/**
 * Полный путь загрузки: читает localStorage, мигрирует, при необходимости
 * делает бэкап исходной строки, возвращает готовое состояние.
 */
export function loadGame(storageKey: string = STORAGE_KEY): LoadedGame {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(storageKey);
  } catch {
    raw = null;
  }
  const result = parseSave(raw);
  if (raw && result.status !== 'ok' && result.status !== 'empty') {
    backupRawSave(raw, result.status === 'migrated' ? `pre_v${result.fromVersion}` : result.status);
  }
  if (result.status === 'tampered') {
    for (const backup of listBackups()) {
      if (backup.reason === 'tampered') continue;
      try {
        const bRaw = localStorage.getItem(backup.key);
        const bRes = parseSave(bRaw);
        if ((bRes.status === 'ok' || bRes.status === 'migrated') && bRes.bundle) {
          const recovered = hydrateState(bRes.bundle, undefined, { resetToStartScreen: true });
          return { ...recovered, status: 'tampered', fromVersion: result.fromVersion };
        }
      } catch {
        // continue searching clean backup
      }
    }
  }
  const hydrated = hydrateState(result.bundle, undefined, { resetToStartScreen: true });
  return { ...hydrated, status: result.status, fromVersion: result.fromVersion };
}

/** Для облачных/серверных снимков: тот же конвейер миграций, но без работы с localStorage. */
export function hydrateFromRaw(
  raw: string,
  opts?: { resetToStartScreen?: boolean }
): { state: GameState; coins: Coin[] } | null {
  const result = parseSave(raw);
  if (!result.bundle) return null;
  return hydrateState(result.bundle, undefined, opts);
}

let savingFrozen = false;

/** Dev-инструменты пишут сейв напрямую и перезагружают страницу: автосохранение не должно его затереть. */
export function freezeSaving(): void {
  savingFrozen = true;
}

export function isSavingFrozen(): boolean {
  return savingFrozen;
}
