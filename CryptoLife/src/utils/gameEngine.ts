import { getGridBotsValueUsd } from '../core/gridBot';
import {
  BANK_LOAN_LIMIT,
  CAREER_TIERS,
  CARS,
  CLAN_LEVELS,
  CLAN_ROLES,
  CLOTHES,
  COSMETICS,
  DAILY_EVENTS,
  DAY_SECONDS,
  HOUSING,
  INITIAL_COINS,
  LEAGUES,
  MESSAGE_FRAMES,
  NEWS_INTERVAL_SEC,
  SCAM_P2P_TEMPLATES,
  SEASON_DAYS,
  SEASON_EPOCH_MS,
  SEASON_PASS_TIERS,
  SIDE_JOB_MAX_GROSS_ASSETS,
  STARTING_BALANCE,
  UPGRADES,
  WHALE_DURATION_SEC,
  WHALE_FAIR_PRICES,
  WHALE_REROLL_SEC,
} from '../data/gameData';
import type {
  CareerTier,
  ClanRoleDef,
  ClanRoleId,
  ClanRoleLabels,
  Coin,
  CoinId,
  CosmeticDef,
  DailyEvent,
  FuturesPosition,
  GameState,
  Lang,
  LeagueDef,
  MessageFrameDef,
  P2POfferResolved,
  SeasonClockState,
  ShopBonus,
  WhaleWaveState,
} from '../types/game';
import { DEFAULT_UI_THEME_ID, FREE_UI_THEME_IDS } from '../core/uiThemes';
import { getPrestigeGameplayBonuses } from '../core/prestige';

import { BALANCE } from '../core/balance';
import { createInitialBoostVault } from '../core/boostVault';
import { createInitialDonateState, DONATE_CONFIG, isBoostActive } from '../core/donate';
import { DEFAULT_P2P_TRUST, getP2PTrustProfile } from '../core/p2pTrust';
import { createInitialReferralState } from '../core/referral';
import { getStakingPositionsValueUsd } from '../core/staking';
import { defaultRng, pickIndex, randomSeed, type Rng } from '../core/rng';
import {
  getCoinInternalDecimals,
  getConsecutiveDirectionStreak,
  PRICE_STEP_SCALE,
  sampleHeavyTailedStep,
} from '../core/world';

/** 24 hours (1 full day) cooldown before joining/founding a new clan after leaving one. */
export const CLAN_REJOIN_COOLDOWN_MS = 24 * 60 * 60 * 1000;

export function hasClan(state: GameState): boolean {
  return Boolean(state.syndicateId && state.customSyndicate?.tag);
}

export function formatDurationHhMmSs(ms: number, lang: 'ru' | 'en' = 'ru'): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (lang === 'en') {
    if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}s`;
    return `${m}m ${String(s).padStart(2, '0')}s`;
  }
  if (h > 0) return `${h}ч ${String(m).padStart(2, '0')}м ${String(s).padStart(2, '0')}с`;
  return `${m}м ${String(s).padStart(2, '0')}с`;
}

export function createInitialCoins(rng: Rng = defaultRng): Coin[] {
  return INITIAL_COINS.map((c) => {
    const raw: number[] = [c.price];
    let p = c.price;
    let volCluster = 0.85 + rng.next() * 0.4;
    let regimeDrift = 0;
    let regimeLeft = 10 + Math.floor(rng.next() * 20);
    for (let i = 0; i < 143; i++) {
      if (--regimeLeft <= 0) {
        const u = rng.next();
        regimeDrift = u < 0.45 ? 0 : u < 0.72 ? 0.095 * c.vol * PRICE_STEP_SCALE : -0.105 * c.vol * PRICE_STEP_SCALE;
        regimeLeft = 14 + Math.floor(rng.next() * 24);
      }
      const { dir, streak } = getConsecutiveDirectionStreak(raw);
      const stepFactor = sampleHeavyTailedStep(rng.next(), dir, streak);
      const pull = Math.log(Math.max(0.000001, p) / c.price) * -0.004;
      const rawStep = stepFactor * c.vol * volCluster * PRICE_STEP_SCALE + regimeDrift + pull;
      const clampedStep = Math.max(-0.026 * PRICE_STEP_SCALE, Math.min(0.026 * PRICE_STEP_SCALE, rawStep));
      const normShock = Math.abs(clampedStep) / Math.max(1e-7, c.vol * PRICE_STEP_SCALE);
      volCluster = Math.max(0.65, Math.min(2.15, 0.87 * volCluster + 0.13 * (0.72 + 1.55 * normShock)));
      p = Math.max(c.price * 0.6, Math.min(c.price * 1.5, p * Math.exp(clampedStep)));
      raw.push(p);
    }
    // Smoothly rescale so the final point lands cleanly on c.price while keeping natural wicks & swings
    const scaleFactor = raw[raw.length - 1] > 0 ? c.price / raw[raw.length - 1] : 1;
    const arr = raw.map((val, idx) => {
      if (idx === raw.length - 1) return c.price;
      const scaled = val * scaleFactor;
      return Number(scaled.toFixed(getCoinInternalDecimals(scaled)));
    });
    return {
      ...c,
      prevPrice: arr[arr.length - 2] ?? c.price,
      history: arr,
    };
  });
}

export function createInitialState(): GameState {
  return {
    lang: 'ru',
    soundEnabled: true,
    musicEnabled: true,
    tgNotificationsEnabled: true,
    tgNotifPrefs: { trading: true, social: true, retention: true },
    dailyPnlHistory: {},
    avatar: '🥷',
    activeTab: 'home',
    citySubtab: 'shop',
    socialSubtab: 'top',
    marketTradeTab: 'spot',
    chartStyle: 'line',
    p2pDealAmounts: {},
    p2pSellerUsedToday: {},
    shopConsumablesOpen: true,
    shopUpgradesOpen: true,
    shopHousingOpen: true,
    shopCarsOpen: true,
    housingId: 'home_box',
    carId: 'car_none',
    clothingId: 'cloth_rags',
    ownedClothingIds: ['cloth_rags'],
    listingStakeAmount: 25,
    activeListing: null,
    listingHistory: [],
    listingLastSettledRoundId: 0,
    optionStakeAmount: 25,
    optionDurationSec: 30,
    activeOption: null,
    optionHistory: [],
    selectedCoin: 'BTC',
    spotSide: 'buy',
    spotQty: 0,
    leverage: 10,
    sleptToday: false,
    sleepSecLeft: 0,
    activeSideJob: null,
    balance: STARTING_BALANCE,
    debt: 0,
    loanBorrowAmount: 50,
    loanRepayAmount: 0,
    focus: 100,
    stress: 90,
    stressScaleVersion: 2,
    day: 1,
    daySecLeft: DAY_SECONDS,
    rentDaysLeft: 7,
    holdings: Object.fromEntries(INITIAL_COINS.map((c) => [c.id, 0])) as Record<CoinId, number>,
    avgEntryPrices: {},
    spotLimitOrders: [],
    tradeHistory: [],
    stakingPositions: [],
    stakingHistory: [],
    stakingStreak: 0,
    lastStakingClaimDate: null,
    gridBots: [],
    gridBotHistory: [],
    futuresPos: null,
    upgrades: {},
    userP2pOrders: [],
    p2pActivityLog: [],
    newsIndex: 0,
    newsSecLeft: NEWS_INTERVAL_SEC,
    newsAnalyzedIds: [],
    newsHistory: [],
    dailyStats: { tradesToday: 0, jobsToday: 0, p2pDealsToday: 0, p2pUserOrdersToday: 0, minigamesToday: 0 },
    dailyQuestDate: getTodayDateKey(),
    claimedDailyTaskIds: [],
    weeklyQuestKey: getIsoWeekKey(),
    weeklyStats: { tradesWeek: 0, jobsWeek: 0, p2pWeek: 0, minigamesWeek: 0 },
    claimedWeeklyTaskIds: [],
    seasonPassClaimedFree: [],
    seasonPassClaimedPro: [],
    loginStreak: 0,
    lastStreakClaimDate: null,
    claimedCareerTierIds: ['tier_1'],
    activeStreetEvent: null,
    nextStreetEventInSec: 240,
    rngSeed: randomSeed(),
    rngCounter: 0,
    stats: {
      tradesCount: 0,
      futuresOpened: 0,
      p2pDealsCount: 0,
      streetEventsResolved: 0,
      exchangeProfitTotal: 0,
      mafiaWins: 0,
      mafiaGames: 0,
      battleshipWins: 0,
      battleshipGames: 0,
      battleshipBotWins: 0,
    },
    peakNetWorth: STARTING_BALANCE,
    activeSeasonNumber: getSeasonClockState().seasonNumber,
    seasonStartNetWorth: STARTING_BALANCE,
    seasonBonusPoints: 0,
    seasonP2pProfit: 0,
    seasonPeakPoints: 0,
    clanSubtab: 'hq',
    seasonMedals: [],
    unlockedCosmetics: ['cos_default', 'cos_bronze'],
    equippedCosmeticId: 'cos_default',
    unlockedMessageFrames: ['msg_default'],
    equippedMessageFrameId: 'msg_default',
    unlockedNameStyles: ['name_default'],
    equippedNameStyleId: 'name_default',
    unlockedUiThemes: [...FREE_UI_THEME_IDS],
    equippedUiThemeId: DEFAULT_UI_THEME_ID,
    unlockedAvatars: [],
    unlockedStickerPacks: ['pack_crypto_starter', 'pack_funny_emotions'],
    syndicateId: '',
    customSyndicate: null,
    clanCooldownUntilMs: 0,
    clanXp: 0,
    clanTreasury: 0,
    clanContribTotal: 0,
    clanUpgrades: {},
    dailyTournamentDate: getUtcDateKey(),
    dailyTournamentPnl: 0,
    dailyTournamentWins: 0,
    gameOverReason: null,
    chatMessages: [],
    clanChatMessages: [],
    unreadChat: false,
    unreadClanChat: false,
    profileHidden: false,
    referral: createInitialReferralState(),
    donate: createInitialDonateState(),
    boostVault: createInitialBoostVault(),
    tutorialDone: false,
    tutorialStep: 0,
    seenFeatureTutorials: [],
    storySeenIds: [],
    lastPassiveAtMs: Date.now(),
    p2pTrust: { ...DEFAULT_P2P_TRUST },
  };
}

export function seededRandom(seed: number): number {
  let x = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}

export function getShopBonuses(state: GameState, nowMs = Date.now()): Required<ShopBonus> {
  const b: Required<ShopBonus> = {
    maxFocusBonus: 0,
    maxStressBonus: 0,
    focusRegenSecCut: 0,
    focusRegenAmountBonus: 0,
    stressReliefSecCut: 0,
    stressReliefAmountBonus: 0,
    foodFocusBonus: 0,
    foodStressRelief: 0,
    sleepFocusBonus: 0,
    sleepStressRelief: 0,
    dayFocusBonus: 0,
    dayStressRelief: 0,
    jobMult: 1,
    jobFocusMult: 1,
    slipCut: 0,
    tradeEdge: 0,
    p2pEdge: 0,
    stressMult: 1,
  };

  const addSlipCut = (v: number) => {
    if (v <= 0) return;
    b.slipCut = Math.min(0.65, Number((1 - (1 - b.slipCut) * (1 - v)).toFixed(4)));
  };

  const apply = (obj?: ShopBonus) => {
    if (!obj) return;
    if (obj.maxFocusBonus) b.maxFocusBonus += obj.maxFocusBonus;
    if (obj.maxStressBonus) b.maxStressBonus += obj.maxStressBonus;
    if (obj.focusRegenSecCut) b.focusRegenSecCut += obj.focusRegenSecCut;
    if (obj.focusRegenAmountBonus) b.focusRegenAmountBonus += obj.focusRegenAmountBonus;
    if (obj.stressReliefSecCut) b.stressReliefSecCut += obj.stressReliefSecCut;
    if (obj.stressReliefAmountBonus) b.stressReliefAmountBonus += obj.stressReliefAmountBonus;
    if (obj.foodFocusBonus) b.foodFocusBonus += obj.foodFocusBonus;
    if (obj.foodStressRelief) b.foodStressRelief += obj.foodStressRelief;
    if (obj.sleepFocusBonus) b.sleepFocusBonus += obj.sleepFocusBonus;
    if (obj.sleepStressRelief) b.sleepStressRelief += obj.sleepStressRelief;
    if (obj.dayFocusBonus) b.dayFocusBonus += obj.dayFocusBonus;
    if (obj.dayStressRelief) b.dayStressRelief += obj.dayStressRelief;
    if (obj.jobMult) b.jobMult *= obj.jobMult;
    if (obj.jobFocusMult) b.jobFocusMult *= obj.jobFocusMult;
    if (obj.slipCut) addSlipCut(obj.slipCut);
    if (obj.tradeEdge) b.tradeEdge += obj.tradeEdge;
    if (obj.p2pEdge) b.p2pEdge += obj.p2pEdge;
  };

  UPGRADES.forEach((u) => {
    if (state.upgrades[u.id]) apply(u.bonus);
  });
  apply(HOUSING.find((h) => h.id === state.housingId)?.bonus);
  apply(CARS.find((c) => c.id === state.carId)?.bonus);
  const ownedClothesSet = new Set<string>([
    'cloth_rags',
    ...(Array.isArray(state.ownedClothingIds) ? state.ownedClothingIds : []),
    ...(state.clothingId ? [state.clothingId] : []),
  ]);
  let bestClothBonus: ShopBonus | undefined;
  for (const cl of CLOTHES) {
    if (ownedClothesSet.has(cl.id)) bestClothBonus = cl.bonus;
  }
  apply(bestClothBonus);

  if (hasClan(state)) {
    const cu = state.clanUpgrades || {};
    // Branch 1: Trading (Терминал)
    if (cu.clan_trade_2) {
      addSlipCut(0.1);
      b.tradeEdge += 0.005;
    }
    if (cu.clan_slip_desk) {
      addSlipCut(0.2);
      b.tradeEdge += 0.01;
    }
    if (cu.clan_trade_4) {
      b.tradeEdge += 0.005;
    }
    if (cu.clan_citadel) {
      b.p2pEdge += 0.01;
    }

    // Branch 2: Mind & Lounge (Психология) — integer caps & passive recovery acceleration (+70/+70 caps -> 220/220 max)
    if (cu.clan_stress_lounge) {
      b.maxFocusBonus += 10;
      b.maxStressBonus += 10;
      b.dayFocusBonus += 3;
      b.focusRegenSecCut += 10;
    }
    if (cu.clan_mind_2) {
      b.maxFocusBonus += 12;
      b.maxStressBonus += 12;
      b.foodFocusBonus += 3;
      b.dayStressRelief += 3;
      b.stressReliefSecCut += 15;
    }
    if (cu.clan_sleep_suite) {
      b.maxFocusBonus += 14;
      b.maxStressBonus += 14;
      b.sleepFocusBonus += 6;
      b.sleepStressRelief += 5;
      b.focusRegenAmountBonus += 1;
    }
    if (cu.clan_vip_lounge) {
      b.maxFocusBonus += 16;
      b.maxStressBonus += 16;
      b.dayFocusBonus += 5;
      b.stressReliefSecCut += 15;
    }
    if (cu.clan_mind_5) {
      b.maxFocusBonus += 18;
      b.maxStressBonus += 18;
      b.sleepFocusBonus += 6;
      b.sleepStressRelief += 5;
      b.focusRegenSecCut += 10;
      b.stressReliefSecCut += 15;
      b.stressReliefAmountBonus += 1;
    }

    // Branch 3: P2P Network (P2P-Сеть)
    if (cu.clan_p2p_1) {
      b.p2pEdge += 0.006;
    }
    if (cu.clan_p2p_desk) {
      b.p2pEdge += 0.01;
    }
    if (cu.clan_p2p_3) {
      b.p2pEdge += 0.01;
      b.sleepStressRelief += 3;
    }
    if (cu.clan_p2p_4) {
      b.p2pEdge += 0.012;
    }
    if (cu.clan_p2p_5) {
      b.p2pEdge += 0.015;
    }

    // Branch 5: Ops & Comfort (Операции и комфорт)
    if (cu.clan_job_1) {
      b.foodFocusBonus += 2;
      b.foodStressRelief += 2;
    }
    if (cu.clan_job_2) {
      b.dayFocusBonus += 3;
      b.dayStressRelief += 3;
    }
    if (cu.clan_job_agency) {
      addSlipCut(0.12);
      b.tradeEdge += 0.005;
    }
    if (cu.clan_job_4) {
      b.dayFocusBonus += 4;
      b.sleepStressRelief += 4;
    }
    if (cu.clan_job_5) {
      b.sleepFocusBonus += 5;
    }
  }

  // Clamp non-donate caps (100 starter + 50 shop + 70 clan = 220 max without donate)
  const nonDonateFocusCapBonus = Math.max(0, Math.min(120, Math.round(b.maxFocusBonus)));
  const nonDonateStressCapBonus = Math.max(0, Math.min(120, Math.round(b.maxStressBonus)));
  const nonDonateFocusSecCut = Math.max(0, Math.min(30, Math.round(b.focusRegenSecCut)));
  const nonDonateFocusAmtBonus = Math.max(0, Math.min(2, Math.round(b.focusRegenAmountBonus)));
  const nonDonateStressSecCut = Math.max(0, Math.min(90, Math.round(b.stressReliefSecCut)));
  const nonDonateStressAmtBonus = Math.max(0, Math.min(1, Math.round(b.stressReliefAmountBonus)));

  // Soft Telegram Stars boosts (+80/+80 caps -> 300/300 max, passive 90s/+4⚡ & 75s/-3🧠)
  let donateFocusCapBonus = 0;
  let donateStressCapBonus = 0;
  let donateFocusSecCut = 0;
  let donateFocusAmtBonus = 0;
  let donateStressSecCut = 0;
  let donateStressAmtBonus = 0;

  if (isBoostActive(state.donate, 'boost_focus_24h', nowMs)) {
    donateStressCapBonus += DONATE_CONFIG.focusBoost.maxStressBonus;
    donateStressSecCut += DONATE_CONFIG.focusBoost.stressReliefSecCut;
    b.foodFocusBonus += DONATE_CONFIG.focusBoost.foodFocusBonus;
    b.sleepFocusBonus += DONATE_CONFIG.focusBoost.sleepFocusBonus;
  }
  if (isBoostActive(state.donate, 'boost_energy_24h', nowMs)) {
    donateFocusCapBonus += DONATE_CONFIG.energyBoost.maxFocusBonus;
    donateFocusSecCut += DONATE_CONFIG.energyBoost.focusRegenSecCut;
    b.dayFocusBonus += DONATE_CONFIG.energyBoost.dayFocusBonus;
    b.dayStressRelief += DONATE_CONFIG.energyBoost.dayStressRelief;
  }
  if (isBoostActive(state.donate, 'boost_job_24h', nowMs)) {
    b.p2pEdge += DONATE_CONFIG.jobBoost.p2pEdge;
    b.tradeEdge += DONATE_CONFIG.jobBoost.tradeEdge;
    b.foodFocusBonus += DONATE_CONFIG.jobBoost.foodFocusBonus;
    b.sleepStressRelief += DONATE_CONFIG.jobBoost.sleepStressRelief;
  }
  if (isBoostActive(state.donate, 'boost_trader_24h', nowMs)) {
    donateFocusCapBonus += DONATE_CONFIG.traderBoost.maxFocusBonus;
    donateStressCapBonus += DONATE_CONFIG.traderBoost.maxStressBonus;
    addSlipCut(DONATE_CONFIG.traderBoost.slipCut);
    b.tradeEdge += DONATE_CONFIG.traderBoost.tradeEdge;
  }
  if (isBoostActive(state.donate, 'boost_vip_7d', nowMs)) {
    donateFocusCapBonus += DONATE_CONFIG.vipBoost.maxFocusBonus;
    donateStressCapBonus += DONATE_CONFIG.vipBoost.maxStressBonus;
    b.dayFocusBonus += DONATE_CONFIG.vipBoost.dayFocusBonus;
    b.dayStressRelief += DONATE_CONFIG.vipBoost.dayStressRelief;
    b.tradeEdge += DONATE_CONFIG.vipBoost.tradeEdge;
    donateFocusSecCut += DONATE_CONFIG.vipBoost.focusRegenSecCut;
    donateFocusAmtBonus += DONATE_CONFIG.vipBoost.focusRegenAmountBonus;
    donateStressSecCut += DONATE_CONFIG.vipBoost.stressReliefSecCut;
    donateStressAmtBonus += DONATE_CONFIG.vipBoost.stressReliefAmountBonus;
  }

  b.maxFocusBonus = nonDonateFocusCapBonus + Math.max(0, Math.min(80, Math.round(donateFocusCapBonus)));
  b.maxStressBonus = nonDonateStressCapBonus + Math.max(0, Math.min(80, Math.round(donateStressCapBonus)));
  b.focusRegenSecCut = nonDonateFocusSecCut + Math.max(0, Math.min(30, Math.round(donateFocusSecCut)));
  b.focusRegenAmountBonus = nonDonateFocusAmtBonus + Math.max(0, Math.min(1, Math.round(donateFocusAmtBonus)));
  b.stressReliefSecCut = nonDonateStressSecCut + Math.max(0, Math.min(15, Math.round(donateStressSecCut)));
  b.stressReliefAmountBonus = nonDonateStressAmtBonus + Math.max(0, Math.min(1, Math.round(donateStressAmtBonus)));
  b.jobMult = 1;
  b.jobFocusMult = 1;
  b.tradeEdge = Math.min(0.1, Number(b.tradeEdge.toFixed(4)));
  b.p2pEdge = Math.min(0.04, Number(b.p2pEdge.toFixed(4)));
  b.stressMult = 1;
  return b;
}

export function getMaxFocus(state: GameState, nowMs = Date.now()): number {
  return 100 + getShopBonuses(state, nowMs).maxFocusBonus + getPrestigeGameplayBonuses(state).maxFocusBonus;
}

export function getMaxStress(state: GameState, nowMs = Date.now()): number {
  return 100 + getShopBonuses(state, nowMs).maxStressBonus + getPrestigeGameplayBonuses(state).maxStressBonus;
}

export interface PassiveRecoveryConfig {
  focusRegenSec: number;
  focusRegenAmount: number;
  stressReliefSec: number;
  stressReliefAmount: number;
}

export function getPassiveRecoveryConfig(state: GameState, nowMs = Date.now()): PassiveRecoveryConfig {
  const sb = getShopBonuses(state, nowMs);
  return {
    focusRegenSec: Math.max(90, BALANCE.passive.focusRegenSec - sb.focusRegenSecCut),
    focusRegenAmount: BALANCE.passive.focusRegenAmount + sb.focusRegenAmountBonus,
    stressReliefSec: Math.max(75, BALANCE.passive.stressReliefSec - sb.stressReliefSecCut),
    stressReliefAmount: BALANCE.passive.stressReliefAmount + sb.stressReliefAmountBonus,
  };
}

export interface WeekendSprintInfo {
  active: boolean;
  remainingMs: number;
  nextStartsInMs: number;
  seasonPtsMult: number;
  p2pLimitMult: number;
  dailyQuestCashMult: number;
  sleepBonusFocus: number;
}

/**
 * Deterministic Weekend Sprint ("Рывок выходного дня"):
 * Active every Saturday 00:00 UTC through Sunday 23:59:59 UTC.
 */
export function getWeekendSprintInfo(nowMs = Date.now()): WeekendSprintInfo {
  const safeNow = Number.isFinite(nowMs) ? nowMs : Date.now();
  const d = new Date(safeNow);
  const utcDay = d.getUTCDay(); // 0 = Sun, 6 = Sat
  const active = utcDay === 6 || utcDay === 0;

  if (active) {
    // End is Monday 00:00:00 UTC
    const daysToMonday = utcDay === 6 ? 2 : 1;
    const endMs = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + daysToMonday, 0, 0, 0, 0);
    return {
      active: true,
      remainingMs: Math.max(0, endMs - safeNow),
      nextStartsInMs: 0,
      seasonPtsMult: 1.25,
      p2pLimitMult: 1.25,
      dailyQuestCashMult: 1.2,
      sleepBonusFocus: 8,
    };
  }

  // Next Saturday 00:00:00 UTC
  const daysToSat = 6 - utcDay;
  const nextStartMs = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + daysToSat, 0, 0, 0, 0);
  return {
    active: false,
    remainingMs: 0,
    nextStartsInMs: Math.max(0, nextStartMs - safeNow),
    seasonPtsMult: 1,
    p2pLimitMult: 1,
    dailyQuestCashMult: 1,
    sleepBonusFocus: 0,
  };
}

export function getMsUntilRealMidnight(nowMs = Date.now()): number {
  const d = new Date(Number.isFinite(nowMs) ? nowMs : Date.now());
  const nextMidnight = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, 0, 0, 0, 0).getTime();
  return Math.max(0, nextMidnight - d.getTime());
}

export function formatCompactDurationRuEn(ms: number, en: boolean): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  if (days > 0) {
    return en ? `${days}d ${hours}h` : `${days}д ${hours}ч`;
  }
  if (hours > 0) {
    return en ? `${hours}h ${mins}m` : `${hours}ч ${mins}м`;
  }
  return en ? `${Math.max(1, mins)}m` : `${Math.max(1, mins)}м`;
}

/**
 * Rotates Daily Event once per real calendar day (independent of 5-minute in-game day ticks).
 */
export function getActiveDailyEvent(_day?: number, nowMs = Date.now()): DailyEvent {
  const ref = new Date(Number.isFinite(nowMs) ? nowMs : Date.now());
  const localDayEpoch = Math.floor(
    Date.UTC(ref.getFullYear(), ref.getMonth(), ref.getDate()) / 86_400_000
  );
  const idx = ((localDayEpoch % DAILY_EVENTS.length) + DAILY_EVENTS.length) % DAILY_EVENTS.length;
  return DAILY_EVENTS[idx] || DAILY_EVENTS[0];
}

export function getEffectiveP2pSellerDailyLimit(baseLimit: number, nowMs = Date.now()): number {
  const ev = getActiveDailyEvent(undefined, nowMs);
  const weekend = getWeekendSprintInfo(nowMs);
  const mult = (ev.p2pLimitMult ?? 1) * weekend.p2pLimitMult;
  return Math.round(Math.max(10, baseLimit * mult));
}

export type StressTier = 'normal' | 'tense' | 'panicked' | 'tilt';
export type FocusTier = 'normal' | 'tired' | 'drained' | 'burnout';

export function getStatusModifiers(state: GameState) {
  const sb = getShopBonuses(state);
  const maxFocus = 100 + sb.maxFocusBonus;
  const maxStress = 100 + sb.maxStressBonus;
  const focus = Math.max(0, Math.min(maxFocus, Math.round(Number(state.focus) || 0)));
  const stress = Math.max(0, Math.min(maxStress, Math.round(Number(state.stress) || 0)));
  const calmPct = maxStress > 0 ? (stress / maxStress) * 100 : 0;
  const dailyEv = getActiveDailyEvent(state.day);

  // Calm/mental reserve tiers scale proportionally with maxStress (normal >55%, Tense 31-55%, Panicked 16-30%, Tilt <=15%)
  const isTense = calmPct > 30 && calmPct <= 55;
  const isPanicked = calmPct > 15 && calmPct <= 30;
  const isTilt = calmPct <= 15;
  const stressTier: StressTier = isTilt ? 'tilt' : isPanicked ? 'panicked' : isTense ? 'tense' : 'normal';

  // Focus tiers stay at fixed low-energy thresholds so raising maxFocus adds pure safe working energy
  const isTired = focus >= 35 && focus < 50;
  const isDrained = focus >= 15 && focus < 35;
  const isBurnout = focus < 15;
  const focusTier: FocusTier = isBurnout ? 'burnout' : isDrained ? 'drained' : isTired ? 'tired' : 'normal';

  const trustProfile = getP2PTrustProfile(state.p2pTrust);

  // Multiplicative spot fee surcharge (0.40% baseline -> up to 0.92% worst case), modified by P2P trust tier
  let spotFeeMult = 1;
  if (isTilt) spotFeeMult += 0.80;
  else if (isPanicked) spotFeeMult += 0.40;
  else if (isTense) spotFeeMult += 0.15;

  if (isBurnout) spotFeeMult += 0.50;
  else if (isDrained) spotFeeMult += 0.25;
  else if (isTired) spotFeeMult += 0.10;
  spotFeeMult = Number((spotFeeMult * trustProfile.spotFeeMult).toFixed(2));

  // Spot slippage surcharge
  let slipAdd = trustProfile.spotSlipAdd;
  if (isTilt) slipAdd += 0.030;
  else if (isPanicked) slipAdd += 0.014;
  else if (isTense) slipAdd += 0.005;

  if (isBurnout) slipAdd += 0.025;
  else if (isDrained) slipAdd += 0.012;
  else if (isTired) slipAdd += 0.004;

  // Side jobs use fixed base payouts — no upgrades, events, status, or trust modify them
  const jobMult = 1;

  // Risky P2P scam chance bonus
  let p2pScamBonus = dailyEv.scamBonus;
  if (isTilt) p2pScamBonus += 0.15;
  else if (isPanicked) p2pScamBonus += 0.08;
  else if (isTense) p2pScamBonus += 0.03;

  if (isBurnout) p2pScamBonus += 0.12;
  else if (isDrained) p2pScamBonus += 0.06;
  else if (isTired) p2pScamBonus += 0.02;
  p2pScamBonus = Number(p2pScamBonus.toFixed(4));

  // Escrow & User P2P execution/fee penalty
  let p2pEscrowPenalty = 0;
  if (isTilt) p2pEscrowPenalty += 0.030;
  else if (isPanicked) p2pEscrowPenalty += 0.015;
  else if (isTense) p2pEscrowPenalty += 0.005;

  if (isBurnout) p2pEscrowPenalty += 0.030;
  else if (isDrained) p2pEscrowPenalty += 0.015;
  else if (isTired) p2pEscrowPenalty += 0.005;
  p2pEscrowPenalty = Number(p2pEscrowPenalty.toFixed(4));

  // Options payout multiplier reduction (positive trust optionPayoutDelta improves payout)
  let optionPayoutPenalty = -trustProfile.optionPayoutDelta;
  if (isTilt) optionPayoutPenalty += 0.15;
  else if (isPanicked) optionPayoutPenalty += 0.08;
  else if (isTense) optionPayoutPenalty += 0.03;

  if (isBurnout) optionPayoutPenalty += 0.14;
  else if (isDrained) optionPayoutPenalty += 0.07;
  else if (isTired) optionPayoutPenalty += 0.02;
  optionPayoutPenalty = Number(optionPayoutPenalty.toFixed(2));

  // Listings fee add-on
  let derivateFeeAdd = 0;
  if (isTilt) derivateFeeAdd += 0.025;
  else if (isPanicked) derivateFeeAdd += 0.012;
  else if (isTense) derivateFeeAdd += 0.004;

  if (isBurnout) derivateFeeAdd += 0.025;
  else if (isDrained) derivateFeeAdd += 0.012;
  else if (isTired) derivateFeeAdd += 0.004;
  derivateFeeAdd = Number(derivateFeeAdd.toFixed(4));

  // Futures max leverage cap (also capped if player has low P2P trust rating)
  const stressLevCap = isTilt ? 5 : isPanicked ? 20 : 50;
  const focusLevCap = isBurnout ? 5 : isDrained ? 10 : isTired ? 25 : 50;
  const maxLeverage = Math.min(stressLevCap, focusLevCap, trustProfile.maxLeverageCap);

  // Extra focus cost per active action
  let extraFocusCost = 0;
  if (isTilt) extraFocusCost += 2;
  else if (isPanicked) extraFocusCost += 1;

  if (isBurnout) extraFocusCost += 2;
  else if (isDrained) extraFocusCost += 1;

  // Stress accumulation multiplier
  let stressGainMult = 1;
  if (isTilt) stressGainMult += 0.45;
  else if (isPanicked) stressGainMult += 0.25;
  else if (isTense) stressGainMult += 0.10;

  if (isBurnout) stressGainMult += 0.50;
  else if (isDrained) stressGainMult += 0.25;
  else if (isTired) stressGainMult += 0.10;
  stressGainMult = Math.max(0.75, Number((stressGainMult * trustProfile.stressGainMult).toFixed(2)));

  // Sleep & food recovery effectiveness multiplier
  let recoveryMult = 1;
  if (isTilt) recoveryMult -= 0.25;
  else if (isPanicked) recoveryMult -= 0.15;
  else if (isTense) recoveryMult -= 0.05;

  if (isBurnout) recoveryMult -= 0.15;
  else if (isDrained) recoveryMult -= 0.10;
  else if (isTired) recoveryMult -= 0.05;
  recoveryMult = Math.max(0.55, Number(recoveryMult.toFixed(2)));

  let spotSlipRate = slipAdd;
  const totalSlipCut = 1 - (1 - sb.slipCut) * (1 - sb.tradeEdge);
  if (totalSlipCut > 0) spotSlipRate = Number((spotSlipRate * (1 - totalSlipCut)).toFixed(4));

  const hasStressShield = Boolean(state.upgrades.stress_shield);
  const getFuturesOpenStress = (lev: number) => {
    let add = lev >= 50 ? 10 : lev >= 25 ? 7 : 4;
    if (isTilt) add += 4;
    else if (isPanicked) add += 2;
    else if (isTense) add += 1;

    if (isBurnout) add += 3;
    else if (isDrained) add += 2;
    else if (isTired) add += 1;

    if (hasStressShield) add = Math.max(1, add - 1);
    return Math.round(add * sb.stressMult * stressGainMult);
  };

  return {
    focus,
    stress,
    maxFocus,
    maxStress,
    stressTier,
    focusTier,
    isTense,
    isPanicked,
    isTilt,
    isTired,
    isDrained,
    isBurnout,
    spotFeeMult,
    jobMult,
    p2pScamBonus,
    p2pEscrowPenalty,
    optionPayoutPenalty,
    derivateFeeAdd,
    spotSlipRate,
    maxLeverage,
    extraFocusCost,
    stressGainMult,
    recoveryMult,
    getFuturesOpenStress,
    lowFocus: isTired || isDrained || isBurnout,
    exhaustedFocus: isBurnout,
    highStress: isPanicked || isTilt,
    severeStress: isTilt,
    calmStress: calmPct > 70,
  };
}

export function getActionFocusCost(state: GameState, baseCost: number): number {
  if (baseCost <= 0) return 0;
  return baseCost + getStatusModifiers(state).extraFocusCost;
}

export function getFuturesRawPnl(pos: FuturesPosition | null, coins: Coin[]): number {
  if (!pos) return 0;
  const coin = coins.find((c) => c.id === pos.coinId) || coins[0];
  const pctMove = (coin.price - pos.entryPrice) / pos.entryPrice;
  return Number((pos.margin * (pos.side === 'long' ? pctMove : -pctMove) * pos.leverage).toFixed(2));
}

export function getFuturesPnl(pos: FuturesPosition | null, coins: Coin[]): number {
  if (!pos) return 0;
  const rawPnl = getFuturesRawPnl(pos, coins);
  const roundTripFee = pos.margin * pos.leverage * BALANCE.futures.takerFeeRate * 2;
  return Number((rawPnl - roundTripFee).toFixed(2));
}

export function getWeeklyUpkeep(state: GameState): number {
  const home = HOUSING.find((h) => h.id === state.housingId) || HOUSING[0];
  const car = CARS.find((c) => c.id === state.carId) || CARS[0];
  return (home?.weeklyUpkeep ?? 25) + (car?.weeklyUpkeep ?? 0);
}

export function getMaxLimitOrders(state: GameState): number {
  const home = HOUSING.find((h) => h.id === state.housingId) || HOUSING[0];
  return (home?.maxLimitOrders ?? 1) + getPrestigeGameplayBonuses(state).extraLimitSlots;
}

export function getSpotFeeRate(state: GameState): number {
  const sb = getShopBonuses(state);
  const m = getStatusModifiers(state);
  const pb = getPrestigeGameplayBonuses(state);
  let discounted = BALANCE.spot.baseFeeRate * m.spotFeeMult * (1 - sb.tradeEdge * 5) * pb.spotFeeMult;
  if (hasClan(state)) {
    const cu = state.clanUpgrades || {};
    if (cu.clan_fee_cut) discounted *= 0.94;
    if (cu.clan_trade_4) discounted *= 0.94;
    if (cu.clan_citadel) discounted *= 0.9;
    if (cu.clan_p2p_5) discounted *= 0.95;
    if (cu.clan_job_5) discounted *= 0.94;
  }
  return Math.max(BALANCE.spot.minFeeRate, Number(discounted.toFixed(4)));
}

export function getSpotExecutionPrices(
  marketPrice: number,
  slipRate: number,
  feeRate = 0
): { buyPrice: number; sellPrice: number } {
  const price = Number.isFinite(marketPrice) ? Math.max(0, marketPrice) : 0;
  const slip = Number.isFinite(slipRate) ? Math.max(0, Math.min(0.5, slipRate)) : 0;
  const fee = Number.isFinite(feeRate) ? Math.max(0, Math.min(0.1, feeRate)) : 0;
  return {
    buyPrice: (price * (1 + fee)) / Math.max(0.5, 1 - slip),
    sellPrice: price * Math.max(0.5, 1 - slip) * (1 - fee),
  };
}

export function getSpotBreakevenPrice(
  avgEntry: number,
  slipRate: number,
  feeRate = 0
): number {
  const entry = Number.isFinite(avgEntry) ? Math.max(0, avgEntry) : 0;
  if (entry <= 0) return 0;
  const slip = Number.isFinite(slipRate) ? Math.max(0, Math.min(0.5, slipRate)) : 0;
  const fee = Number.isFinite(feeRate) ? Math.max(0, Math.min(0.1, feeRate)) : 0;
  return entry / (Math.max(0.5, 1 - slip) * Math.max(0.5, 1 - fee));
}

export function appendDailyPnl(
  prev: Record<string, number> | undefined,
  pnlUsd: number,
  nowMs = Date.now()
): Record<string, number> {
  const base: Record<string, number> = prev && typeof prev === 'object' ? { ...prev } : {};
  const delta = Number(pnlUsd);
  if (!Number.isFinite(delta) || delta === 0) return base;
  const key = getUtcDateKey(nowMs);
  base[key] = Number(((Number(base[key]) || 0) + delta).toFixed(2));
  const keys = Object.keys(base).sort();
  if (keys.length > 35) {
    const dropCount = keys.length - 35;
    for (let i = 0; i < dropCount; i++) {
      delete base[keys[i]];
    }
  }
  return base;
}

/**
 * Returns the player's current liquid orderbook depth (in USD) for direct Market Spot trades.
 * Scales with Housing tier, P2P Trust tier, and terminal upgrades.
 */
export function getSpotLiquidDepthUsd(state: GameState): number {
  const baseDepth = BALANCE.spot.liquidDepthByHousing[state.housingId] ?? 60;
  const trustProfile = getP2PTrustProfile(state.p2pTrust);
  const trustMult = BALANCE.spot.trustDepthMult[trustProfile.tier] ?? 1.0;
  let upgradeMult = 1;
  if (state.upgrades?.terminal_pro) upgradeMult += 0.15;
  if (state.upgrades?.terminal_v3) upgradeMult += 0.2;
  if (state.upgrades?.upg_low_latency) upgradeMult += 0.3;
  if (state.upgrades?.upg_pro_desk) upgradeMult += 0.35;
  const ev = getActiveDailyEvent();
  const evDepthMult = ev.liquidDepthMult ?? 1;
  return Math.max(30, Math.round(baseDepth * trustMult * upgradeMult * evDepthMult));
}

/**
 * Computes additional direct-exchange Market Spot slippage from:
 * 1) Unverified retail spread (reduced to 0% by building P2P Trust via P2P deals), and
 * 2) Orderbook liquidity impact when a market order exceeds 35% of liquid depth.
 * Makes P2P indispensable for profitable entry/cash-out and building exchange trust.
 */
export function getSpotOrderImpactSlip(state: GameState, orderUsd: number): number {
  const safeUsd = Number.isFinite(orderUsd) ? Math.max(0, orderUsd) : 0;
  if (safeUsd <= 0) return 0;

  const trustProfile = getP2PTrustProfile(state.p2pTrust);
  const retailSpread =
    safeUsd >= BALANCE.spot.minRetailSpreadUsd
      ? (BALANCE.spot.retailSpreadByTrust[trustProfile.tier] ?? 0.0035)
      : 0;

  const liquidDepth = getSpotLiquidDepthUsd(state);
  const freeThreshold = liquidDepth * BALANCE.spot.freeDepthRatio;
  let volumeImpact = 0;
  if (safeUsd > freeThreshold) {
    const excessRatio = (safeUsd - freeThreshold) / Math.max(1, liquidDepth);
    volumeImpact = Math.min(
      BALANCE.spot.maxImpactSlipRate,
      excessRatio * BALANCE.spot.impactSlopeRate
    );
  }

  const sb = getShopBonuses(state);
  const totalSlipCut = 1 - (1 - sb.slipCut) * (1 - sb.tradeEdge);
  const discountedImpact = volumeImpact * Math.max(0.35, 1 - totalSlipCut * 0.65);

  return Number(Math.min(0.035, retailSpread + discountedImpact).toFixed(4));
}

export interface StoryPurchaseGate {
  allowed: boolean;
  status: 'owned' | 'ready' | 'blocked_by_other_category' | 'blocked_by_same_category';
  redirectCategory?: 'housing' | 'cars' | 'clothing';
  requiredId?: string;
  requiredStepNum?: number;
  requiredNameRu?: string;
  requiredNameEn?: string;
  requiredPrice?: number;
  requiredIcon?: string;
}

/**
 * Enforces strict Story Chapter interleaving between Clothing, Cars, and Housing:
 * Start: home_box (#1) + car_none (#1) + cloth_rags (#1)
 * -> Clothing #2 (cloth_beanie) -> Clothing #3 (cloth_hoodie, Ch.2)
 * -> Car #2 (car_moped, Ch.3) -> Housing #2 (home_basement, Ch.4)
 * -> Car #3 (car_beater, Ch.5) -> Housing #3 (home_dorm, Ch.6)
 * -> Car #4 (car_sedan_old, Ch.8) -> Housing #4 (home_pod, Ch.9)
 * -> Car #5 (car_sedan, Ch.10) -> Housing #5 (home_studio, Ch.11)
 * -> Clothing #4..#7 (cloth_jacket -> cloth_street -> cloth_casual -> cloth_founder, Ch.12)
 * -> Car #6 (car_crossover, Ch.13) -> Housing #6 (home_loft, Ch.14)
 * -> Car #7 (car_coupe, Ch.15) -> Housing #7 (home_villa, Ch.16)
 * -> Car #8 (car_hyper, Ch.17) -> Housing #8 (home_penthouse, Ch.18)
 * -> Clothing #8..#10 (cloth_suit -> cloth_italian -> cloth_tux, Ch.19)
 */
export function getStoryPurchaseGate(
  state: GameState,
  kind: 'housing' | 'car' | 'clothing',
  targetId: string
): StoryPurchaseGate {
  const homeIdx = Math.max(0, HOUSING.findIndex((h) => h.id === state.housingId));
  const carIdx = Math.max(0, CARS.findIndex((c) => c.id === state.carId));
  const ownedClothesSet = new Set<string>([
    'cloth_rags',
    ...(Array.isArray(state.ownedClothingIds) ? state.ownedClothingIds : []),
    state.clothingId,
  ]);
  let maxClothIdx = 0;
  for (let i = 0; i < CLOTHES.length; i++) {
    if (ownedClothesSet.has(CLOTHES[i].id)) maxClothIdx = i;
  }

  const targetIdx =
    kind === 'housing'
      ? HOUSING.findIndex((h) => h.id === targetId)
      : kind === 'car'
        ? CARS.findIndex((c) => c.id === targetId)
        : CLOTHES.findIndex((c) => c.id === targetId);

  if (targetIdx < 0) {
    return { allowed: false, status: 'blocked_by_same_category' };
  }

  const nextBuyableCloth = CLOTHES[maxClothIdx + 1] || CLOTHES[CLOTHES.length - 1];
  const clothingBlock = (): StoryPurchaseGate => ({
    allowed: false,
    status: 'blocked_by_other_category',
    redirectCategory: 'clothing',
    requiredId: nextBuyableCloth.id,
    requiredStepNum: maxClothIdx + 2,
    requiredNameRu: nextBuyableCloth.ruName,
    requiredNameEn: nextBuyableCloth.enName,
    requiredPrice: nextBuyableCloth.price,
    requiredIcon: nextBuyableCloth.icon,
  });

  if (kind === 'clothing') {
    if (targetIdx <= maxClothIdx || ownedClothesSet.has(targetId)) {
      return { allowed: false, status: 'owned' };
    }
    // Must unlock previous clothes first
    if (targetIdx > maxClothIdx + 1) {
      const reqCloth = CLOTHES[maxClothIdx + 1] || CLOTHES[CLOTHES.length - 1];
      return {
        allowed: false,
        status: 'blocked_by_same_category',
        redirectCategory: 'clothing',
        requiredId: reqCloth.id,
        requiredStepNum: maxClothIdx + 2,
        requiredNameRu: reqCloth.ruName,
        requiredNameEn: reqCloth.enName,
        requiredPrice: reqCloth.price,
        requiredIcon: reqCloth.icon,
      };
    }
    // Target is maxClothIdx + 1: Check story prerequisites
    // Index 1 (cloth_beanie, $75) & Index 2 (cloth_hoodie, $170 — Story Ch.2): unlocked before Car #2 (car_moped)
    // Index 3 (cloth_jacket, $310): requires Housing #2 (home_basement, homeIdx >= 1)
    if (targetIdx === 3 && homeIdx < 1) {
      const reqHome = HOUSING[1]; // home_basement
      return {
        allowed: false,
        status: 'blocked_by_other_category',
        redirectCategory: 'housing',
        requiredId: reqHome.id,
        requiredStepNum: 2,
        requiredNameRu: reqHome.ruName,
        requiredNameEn: reqHome.enName,
        requiredPrice: reqHome.price,
        requiredIcon: reqHome.icon,
      };
    }
    // Index 4 (cloth_street, $520): requires Car #3 (car_beater, carIdx >= 2)
    if (targetIdx === 4 && carIdx < 2) {
      const reqCar = CARS[2]; // car_beater
      return {
        allowed: false,
        status: 'blocked_by_other_category',
        redirectCategory: 'cars',
        requiredId: reqCar.id,
        requiredStepNum: 3,
        requiredNameRu: reqCar.ruName,
        requiredNameEn: reqCar.enName,
        requiredPrice: reqCar.price,
        requiredIcon: reqCar.icon,
      };
    }
    // Index 5 (cloth_casual, $820): requires Housing #3 (home_dorm, homeIdx >= 2)
    if (targetIdx === 5 && homeIdx < 2) {
      const reqHome = HOUSING[2]; // home_dorm
      return {
        allowed: false,
        status: 'blocked_by_other_category',
        redirectCategory: 'housing',
        requiredId: reqHome.id,
        requiredStepNum: 3,
        requiredNameRu: reqHome.ruName,
        requiredNameEn: reqHome.enName,
        requiredPrice: reqHome.price,
        requiredIcon: reqHome.icon,
      };
    }
    // Index 6 (cloth_founder, $1250): Story Ch.12 -> requires Housing #5 (home_studio, homeIdx >= 4)
    if (targetIdx === 6 && homeIdx < 4) {
      const reqHome = HOUSING[4]; // home_studio
      return {
        allowed: false,
        status: 'blocked_by_other_category',
        redirectCategory: 'housing',
        requiredId: reqHome.id,
        requiredStepNum: 5,
        requiredNameRu: reqHome.ruName,
        requiredNameEn: reqHome.enName,
        requiredPrice: reqHome.price,
        requiredIcon: reqHome.icon,
      };
    }
    // Index 7 (cloth_suit, $1950): requires Housing #6 (home_loft, homeIdx >= 5)
    if (targetIdx === 7 && homeIdx < 5) {
      const reqHome = HOUSING[5]; // home_loft
      return {
        allowed: false,
        status: 'blocked_by_other_category',
        redirectCategory: 'housing',
        requiredId: reqHome.id,
        requiredStepNum: 6,
        requiredNameRu: reqHome.ruName,
        requiredNameEn: reqHome.enName,
        requiredPrice: reqHome.price,
        requiredIcon: reqHome.icon,
      };
    }
    // Index 8 (cloth_italian, $3100): requires Housing #7 (home_villa, homeIdx >= 6)
    if (targetIdx === 8 && homeIdx < 6) {
      const reqHome = HOUSING[6]; // home_villa
      return {
        allowed: false,
        status: 'blocked_by_other_category',
        redirectCategory: 'housing',
        requiredId: reqHome.id,
        requiredStepNum: 7,
        requiredNameRu: reqHome.ruName,
        requiredNameEn: reqHome.enName,
        requiredPrice: reqHome.price,
        requiredIcon: reqHome.icon,
      };
    }
    // Index 9 (cloth_tux, $4800): Story Ch.19 -> requires Housing #8 (home_penthouse, homeIdx >= 7)
    if (targetIdx === 9 && homeIdx < 7) {
      const reqHome = HOUSING[7]; // home_penthouse
      return {
        allowed: false,
        status: 'blocked_by_other_category',
        redirectCategory: 'housing',
        requiredId: reqHome.id,
        requiredStepNum: 8,
        requiredNameRu: reqHome.ruName,
        requiredNameEn: reqHome.enName,
        requiredPrice: reqHome.price,
        requiredIcon: reqHome.icon,
      };
    }
    return { allowed: true, status: 'ready' };
  }

  const currentIdx = kind === 'housing' ? homeIdx : carIdx;
  if (targetIdx <= currentIdx) {
    return { allowed: false, status: 'owned' };
  }

  if (kind === 'car') {
    if (targetIdx > carIdx + 1) {
      const reqCar = CARS[carIdx + 1] || CARS[CARS.length - 1];
      return {
        allowed: false,
        status: 'blocked_by_same_category',
        requiredId: reqCar.id,
        requiredStepNum: carIdx + 2,
        requiredNameRu: reqCar.ruName,
        requiredNameEn: reqCar.enName,
        requiredPrice: reqCar.price,
        requiredIcon: reqCar.icon,
      };
    }
    // Chapter 2 (cloth_hoodie, index 2) must precede Chapter 3 (car_moped, carIdx 1+)
    if (targetIdx >= 1 && maxClothIdx < 2) {
      return clothingBlock();
    }
    // To buy the next car (targetIdx >= 2), player must have completed housing tier (carIdx)
    if (homeIdx < carIdx) {
      const reqHome = HOUSING[homeIdx + 1] || HOUSING[HOUSING.length - 1];
      return {
        allowed: false,
        status: 'blocked_by_other_category',
        redirectCategory: 'housing',
        requiredId: reqHome.id,
        requiredStepNum: homeIdx + 2,
        requiredNameRu: reqHome.ruName,
        requiredNameEn: reqHome.enName,
        requiredPrice: reqHome.price,
        requiredIcon: reqHome.icon,
      };
    }
    // Chapter 12 (cloth_founder, index 6) must precede Chapter 13 (car_crossover, carIdx 5+)
    if (targetIdx >= 5 && maxClothIdx < 6) {
      return clothingBlock();
    }
    return { allowed: true, status: 'ready' };
  }

  // kind === 'housing'
  if (targetIdx > homeIdx + 1) {
    const reqHome = HOUSING[homeIdx + 1] || HOUSING[HOUSING.length - 1];
    return {
      allowed: false,
      status: 'blocked_by_same_category',
      requiredId: reqHome.id,
      requiredStepNum: homeIdx + 2,
      requiredNameRu: reqHome.ruName,
      requiredNameEn: reqHome.enName,
      requiredPrice: reqHome.price,
      requiredIcon: reqHome.icon,
    };
  }
  // Chapter 2 (cloth_hoodie, index 2) must precede Chapter 4 (home_basement, homeIdx 1+)
  if (targetIdx >= 1 && maxClothIdx < 2) {
    return clothingBlock();
  }
  // Chapter 12 (cloth_founder, index 6) must precede Chapter 14 (home_loft, homeIdx 5+)
  if (targetIdx >= 5 && maxClothIdx < 6) {
    return clothingBlock();
  }
  // To buy the next housing (targetIdx >= 1), player must first own car tier (targetIdx)
  if (carIdx <= homeIdx) {
    const reqCar = CARS[carIdx + 1] || CARS[CARS.length - 1];
    return {
      allowed: false,
      status: 'blocked_by_other_category',
      redirectCategory: 'cars',
      requiredId: reqCar.id,
      requiredStepNum: carIdx + 2,
      requiredNameRu: reqCar.ruName,
      requiredNameEn: reqCar.enName,
      requiredPrice: reqCar.price,
      requiredIcon: reqCar.icon,
    };
  }
  return { allowed: true, status: 'ready' };
}

export function getGrossAssets(state: GameState, coins: Coin[], nowMs = Date.now()): number {
  const priceMap = new Map(coins.map((c) => [c.id, c.price]));
  const coinsVal = coins.reduce((sum, c) => sum + Math.max(0, Number(state.holdings[c.id] || 0)) * c.price, 0);
  const stakingVal = getStakingPositionsValueUsd(state.stakingPositions, coins, nowMs);
  const gridBotsVal = getGridBotsValueUsd(state.gridBots, coins);
  const futVal = state.futuresPos ? Math.max(0, state.futuresPos.margin + getFuturesPnl(state.futuresPos, coins)) : 0;
  const limitVal = (state.spotLimitOrders || []).reduce((sum, ord) => {
    const p = priceMap.get(ord.coinId) ?? 0;
    return sum + Math.max(0, Number(ord.lockedUsd) || 0) + Math.max(0, Number(ord.lockedCoinQty) || 0) * p;
  }, 0);
  const p2pVal = (state.userP2pOrders || []).reduce((sum, ord) => {
    const p = priceMap.get(ord.coinId) ?? 0;
    return sum + Math.max(0, Number(ord.lockedUsd) || 0) + Math.max(0, Number(ord.lockedCoinQty) || 0) * p;
  }, 0);
  const listingVal = state.activeListing ? Math.max(0, Number(state.activeListing.investedUsd) || 0) : 0;
  const optionVal = state.activeOption ? Math.max(0, Number(state.activeOption.stake) || 0) : 0;
  return Number(
    (state.balance + coinsVal + stakingVal + gridBotsVal + futVal + limitVal + p2pVal + listingVal + optionVal).toFixed(2)
  );
}

export function getNetWorth(state: GameState, coins: Coin[]): number {
  return Number((getGrossAssets(state, coins) - state.debt).toFixed(2));
}

export function getStreetEventScale(state: GameState, coins: Coin[]): number {
  const nw = getNetWorth(state, coins);
  if (nw >= 5000) return 5;
  if (nw >= 1800) return 3;
  if (nw >= 600) return 1.8;
  return 1;
}

export function canWorkSideJob(state: GameState, coins: Coin[]): boolean {
  return getGrossAssets(state, coins) <= SIDE_JOB_MAX_GROSS_ASSETS;
}

export function getAvailableLeverages(day: number, netWorth: number): number[] {
  const list = [2, 5, 10];
  if (day >= 3 || netWorth >= 800) list.push(25);
  if (day >= 7 || netWorth >= 2500) list.push(50);
  return list;
}

export function getBankLoanLimit(housingId?: string, p2pTrust?: GameState['p2pTrust']): number {
  const home = HOUSING.find((h) => h.id === housingId);
  const base = home?.bankLoanLimit ?? BANK_LOAN_LIMIT;
  const mult = p2pTrust ? getP2PTrustProfile(p2pTrust).bankLoanMult : 1;
  return Math.max(50, Math.round((base * mult) / 10) * 10);
}

export function getAvailableBankLoan(
  debt: number,
  housingId?: string,
  p2pTrust?: GameState['p2pTrust']
): number {
  const cap = getBankLoanLimit(housingId, p2pTrust);
  return Math.max(0, Number((cap - Math.max(0, debt)).toFixed(2)));
}

export function getMaxBankRepay(debt: number, balance: number): number {
  return Math.max(0, Number(Math.min(Math.max(0, debt), Math.max(0, balance)).toFixed(2)));
}

export function generateSystemScamP2POffers(dayNum: number, bucket: number): P2POfferResolved[] {
  const safeDay = Math.max(1, dayNum);
  return SCAM_P2P_TEMPLATES.map((tpl, idx) => {
    const seedVal = seededRandom(safeDay * 9973 + bucket * 131 + (idx + 1) * 37);
    const qtyFactor = Number((0.8 + seedVal * 0.45).toFixed(2));
    const qty =
      tpl.coinId === 'PEPE' || tpl.coinId === 'SHIB'
        ? Math.max(5000, Math.round((tpl.baseQty * qtyFactor) / 500) * 500)
        : Number((tpl.baseQty * qtyFactor).toFixed(4));
    return { ...tpl, qty };
  });
}

export function isUserOrderFillable(side: 'buy' | 'sell', rate: number, marketPrice: number): boolean {
  if (!Number.isFinite(rate) || rate <= 0 || !Number.isFinite(marketPrice) || marketPrice <= 0) return false;
  const dev = BALANCE.p2p.maxPriceDeviation;
  if (side === 'buy') {
    return rate >= marketPrice * (1 - dev);
  }
  return rate <= marketPrice * (1 + dev);
}

export function formatCoinQty(qty: number, coinId: CoinId): string {
  const num = Number(qty || 0);
  if (coinId === 'PEPE' || coinId === 'SHIB' || num >= 100) {
    return num.toLocaleString('en-US', { maximumFractionDigits: 1 });
  }
  if (num >= 10) return num.toFixed(2);
  if (num >= 1) return num.toFixed(3);
  if (num > 0 && num < 0.001) return num.toFixed(6);
  return num.toFixed(5);
}

export function formatUsdUnit(price: number): string {
  const p = Number(price || 0);
  return `$${p.toLocaleString('en-US', {
    minimumFractionDigits: p < 0.001 ? 6 : p < 0.01 ? 5 : 4,
    maximumFractionDigits: p < 0.001 ? 7 : p < 0.01 ? 6 : 4,
  })}`;
}

export function formatUsd(amount: number, digits = 2): string {
  return `$${Number(amount || 0).toLocaleString('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })}`;
}

export function getTodayDateKey(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getYesterdayDateKey(now = new Date()): string {
  const prev = new Date(now.getTime() - 86400000);
  return getTodayDateKey(prev);
}

/** Returns a Monday-anchored real-calendar week key (local time), e.g. "W-2026-12-07". */
export function getIsoWeekKey(now = new Date()): string {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const day = d.getDay(); // 0=Sun..6=Sat
  const diffToMon = (day + 6) % 7;
  d.setDate(d.getDate() - diffToMon);
  return `W-${getTodayDateKey(d)}`;
}

/** Milliseconds remaining until next Monday 00:00 local time. */
export function getMsUntilNextWeek(nowMs = Date.now()): number {
  const now = new Date(nowMs);
  const day = now.getDay(); // 0=Sun..6=Sat
  const daysToNextMon = day === 0 ? 1 : 8 - day;
  const nextMon = new Date(now.getFullYear(), now.getMonth(), now.getDate() + daysToNextMon, 0, 0, 0, 0);
  return Math.max(1000, nextMon.getTime() - nowMs);
}

export function canClaimStreakToday(state: GameState, nowMs?: number): boolean {
  const ref = typeof nowMs === 'number' && Number.isFinite(nowMs) ? new Date(nowMs) : new Date();
  return state.lastStreakClaimDate !== getTodayDateKey(ref);
}

export function getNextStreakDay(state: GameState, nowMs?: number): number {
  const ref = typeof nowMs === 'number' && Number.isFinite(nowMs) ? new Date(nowMs) : new Date();
  const today = getTodayDateKey(ref);
  const yesterday = getYesterdayDateKey(ref);
  if (!state.lastStreakClaimDate) return 1;
  if (state.lastStreakClaimDate === today) return Math.max(1, ((state.loginStreak - 1) % 7) + 1);
  if (state.lastStreakClaimDate === yesterday) return ((state.loginStreak) % 7) + 1;
  return 1;
}

export function getCareerProgress(netWorth: number): {
  current: CareerTier;
  next: CareerTier | null;
  progressPct: number;
} {
  let current = CAREER_TIERS[0];
  let next: CareerTier | null = CAREER_TIERS[1] ?? null;
  for (let i = 0; i < CAREER_TIERS.length; i++) {
    if (netWorth >= CAREER_TIERS[i].minNetWorth) {
      current = CAREER_TIERS[i];
      next = CAREER_TIERS[i + 1] ?? null;
    }
  }
  if (!next) return { current, next: null, progressPct: 100 };
  const span = Math.max(1, next.minNetWorth - current.minNetWorth);
  const progressPct = Math.max(0, Math.min(100, Math.round(((netWorth - current.minNetWorth) / span) * 100)));
  return { current, next, progressPct };
}

export function getUpdatedAvgEntry(
  prevQty: number,
  prevAvg: number | undefined,
  addedQty: number,
  buyPrice: number
): number {
  const safePrevQty = Math.max(0, Number(prevQty) || 0);
  const safeAdded = Math.max(0, Number(addedQty) || 0);
  if (safeAdded <= 0) return prevAvg ?? buyPrice;
  if (safePrevQty <= 0 || !prevAvg || prevAvg <= 0) return buyPrice;
  return Number(((safePrevQty * prevAvg + safeAdded * buyPrice) / (safePrevQty + safeAdded)).toFixed(6));
}

export function formatShortTime(now = new Date()): string {
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

export function formatMmSs(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export function formatHhMmSs(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export function getUtcDateKey(nowMs = Date.now()): string {
  const d = new Date(nowMs);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getUtcDayCountdown(nowMs = Date.now()): {
  dateKey: string;
  secLeft: number;
  hhmmss: string;
  progressRatio: number;
} {
  const dayMs = 86400 * 1000;
  const intoDayMs = ((nowMs % dayMs) + dayMs) % dayMs;
  const secLeft = Math.max(0, Math.floor((dayMs - intoDayMs) / 1000));
  return {
    dateKey: getUtcDateKey(nowMs),
    secLeft,
    hhmmss: formatHhMmSs(secLeft),
    progressRatio: Math.max(0.05, Math.min(1, intoDayMs / dayMs)),
  };
}

export function getSeasonClockState(nowMs = Date.now()): SeasonClockState {
  const seasonLengthMs = SEASON_DAYS * 86400 * 1000;
  const elapsed = Math.max(0, nowMs - SEASON_EPOCH_MS);
  const seasonNumber = Math.floor(elapsed / seasonLengthMs) + 1;
  const intoSeasonMs = elapsed % seasonLengthMs;
  const secLeft = Math.max(0, Math.floor((seasonLengthMs - intoSeasonMs) / 1000));
  const daysLeft = Math.floor(secLeft / 86400);
  const hoursLeft = Math.floor((secLeft % 86400) / 3600);
  const minsLeft = Math.floor((secLeft % 3600) / 60);
  const progressPct = Math.min(100, Math.max(0, Math.round((intoSeasonMs / seasonLengthMs) * 100)));
  return { seasonNumber, secLeft, daysLeft, hoursLeft, minsLeft, progressPct };
}

const WHALE_COINS: CoinId[] = INITIAL_COINS.map((c) => c.id);

/**
 * Computes probability [0.15..0.85] that whales pull `coinId` upward on the next 5s pulse.
 * Uses smooth symmetric log-deviation from hidden standard fair price (`WHALE_FAIR_PRICES`):
 * - current == fair -> 50% up / 50% down
 * - BTC 55,000 vs 60,000 fair -> ~60% up / 40% down
 * - BTC 55,300 vs 60,000 fair -> ~59% up / 41% down
 */
export function getWhaleUpProbability(coinId: CoinId, currentPrice: number): number {
  const fairPrice = WHALE_FAIR_PRICES[coinId] || INITIAL_COINS.find((c) => c.id === coinId)?.price || 1;
  const safePrice =
    Number.isFinite(currentPrice) && currentPrice > 0 ? currentPrice : fairPrice;
  const logDeviation = Math.log(fairPrice / safePrice);
  const prob = 0.5 + 0.35 * Math.tanh(3.4 * logDeviation);
  return Math.max(0.15, Math.min(0.85, prob));
}

export function rollWhaleDirection(
  coinId: CoinId,
  currentPrice: number,
  roll01: number
): 'pump' | 'dump' {
  const upProb = getWhaleUpProbability(coinId, currentPrice);
  return roll01 < upProb ? 'pump' : 'dump';
}

export function getWhaleWaveState(nowMs = Date.now(), currentCoinPrice?: number): WhaleWaveState {
  const hourIndex = Math.floor(nowMs / 3600000);
  const secIntoHour = Math.floor((((nowMs % 3600000) + 3600000) % 3600000) / 1000);
  // Active during the final 10 minutes (:50-:59) of every hour, synchronized globally
  const activeStartSec = 3600 - WHALE_DURATION_SEC;
  const isActive = secIntoHour >= activeStartSec;
  const secLeft = isActive ? Math.max(0, 3600 - secIntoHour) : Math.max(0, activeStartSec - secIntoHour);
  const coinIdx = Math.floor(seededRandom(hourIndex * 313 + 17) * WHALE_COINS.length);
  const coinId = WHALE_COINS[coinIdx] || 'BTC';
  const pulseIndex = Math.floor(nowMs / (WHALE_REROLL_SEC * 1000));
  const nextRerollSec = WHALE_REROLL_SEC - (Math.floor(nowMs / 1000) % WHALE_REROLL_SEC);
  const refPrice =
    typeof currentCoinPrice === 'number' && Number.isFinite(currentCoinPrice) && currentCoinPrice > 0
      ? currentCoinPrice
      : WHALE_FAIR_PRICES[coinId];
  const direction = rollWhaleDirection(
    coinId,
    refPrice,
    seededRandom(hourIndex * 911 + pulseIndex * 37 + 5)
  );
  const magnitudePct = Number((0.6 + seededRandom(hourIndex * 433 + 11) * 0.8).toFixed(1));
  return {
    hourIndex,
    isActive,
    secLeft,
    coinId,
    direction,
    magnitudePct,
    pulseIndex,
    nextRerollSec,
  };
}

export function getClanLevelProgress(xp: number) {
  const safeXp = Math.max(0, Number(xp) || 0);
  let current = CLAN_LEVELS[0];
  let next: (typeof CLAN_LEVELS)[number] | null = CLAN_LEVELS[1] ?? null;
  for (let i = 0; i < CLAN_LEVELS.length; i++) {
    if (safeXp >= CLAN_LEVELS[i].minXp) {
      current = CLAN_LEVELS[i];
      next = CLAN_LEVELS[i + 1] ?? null;
    }
  }
  if (!next) return { current, next: null, progressPct: 100 };
  const span = Math.max(1, next.minXp - current.minXp);
  const progressPct = Math.max(0, Math.min(100, Math.round(((safeXp - current.minXp) / span) * 100)));
  return { current, next, progressPct };
}

export function getClanRoleDef(roleId?: string | null): ClanRoleDef {
  return CLAN_ROLES.find((r) => r.id === roleId) || CLAN_ROLES[CLAN_ROLES.length - 1];
}

export function getClanRoleLabel(
  roleId: ClanRoleId | string | undefined | null,
  roleLabels?: ClanRoleLabels | null,
  lang: Lang = 'ru'
): string {
  const def = getClanRoleDef(roleId);
  const custom = roleLabels?.[def.id]?.trim();
  if (custom) return custom;
  return lang === 'en' ? def.defaultEn : def.defaultRu;
}

export function getClanRoleIcon(
  roleId: ClanRoleId | string | undefined | null,
  roleLabels?: ClanRoleLabels | null
): string {
  const def = getClanRoleDef(roleId);
  const customIcon = roleLabels?.__icons?.[def.id]?.trim();
  return customIcon || def.icon;
}

export function getPlayerClanRoleId(state: GameState): ClanRoleId {
  if (state.customSyndicate?.isFounder) return 'leader';
  const r = state.customSyndicate?.role;
  if (r === 'leader' || r === 'deputy' || r === 'officer' || r === 'veteran' || r === 'member') {
    return r;
  }
  return 'member';
}

export function getPlayerClanRole(state: GameState): { ru: string; en: string } {
  if (!hasClan(state)) {
    return { ru: 'Без клана', en: 'No Clan' };
  }
  const roleId = getPlayerClanRoleId(state);
  const labels = state.customSyndicate?.roleLabels;
  return {
    ru: getClanRoleLabel(roleId, labels, 'ru'),
    en: getClanRoleLabel(roleId, labels, 'en'),
  };
}

export function getClanRoster(state: GameState, playerName: string, _nowMs = Date.now()) {
  if (!hasClan(state)) return [];
  const role = getPlayerClanRole(state);

  return [
    {
      id: 'player',
      nick: playerName,
      avatar: state.avatar,
      roleRu: role.ru,
      roleEn: role.en,
      contrib: Math.round(state.clanContribTotal || 0),
      dailyPnl: Number(state.dailyTournamentPnl || 0),
      isPlayer: true,
      isOnline: true,
    },
  ];
}

const SEEN_CLAN_ANN_STORAGE_KEY = 'cl_seen_clan_ann_v1';

export function getClanAnnouncementKey(state: GameState): string {
  if (!hasClan(state) || !state.customSyndicate) return '';
  const text = (state.customSyndicate.roleLabels?.__announcement || '').trim();
  if (!text) return '';
  const tag = state.customSyndicate.tag || '';
  const at = state.customSyndicate.roleLabels?.__announcementAt || '';
  return `${tag}::${text}::${at}`;
}

export function hasUnreadClanAnnouncement(state: GameState): boolean {
  const key = getClanAnnouncementKey(state);
  if (!key) return false;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage.getItem(SEEN_CLAN_ANN_STORAGE_KEY) !== key;
    }
  } catch {
    // ignore storage access issues
  }
  return false;
}

export function markClanAnnouncementRead(state: GameState): void {
  const key = getClanAnnouncementKey(state);
  if (!key) return;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(SEEN_CLAN_ANN_STORAGE_KEY, key);
      window.dispatchEvent(new CustomEvent('clan-announcement-read', { detail: key }));
    }
  } catch {
    // ignore storage access issues
  }
}

export interface ClanResearchTotalSummary {
  baseWarPnlPct: number;
  levelWarPnlPct: number;
  techWarPnlPct: number;
  totalWarPnlPct: number;
  whaleWaveTechPnlPct: number;
  spotFeeDiscountPct: number;
  slipCutPct: number;
  tradeEdgePct: number;
  maxFocusBonus: number;
  maxStressBonus: number;
  focusRegenSecCut: number;
  focusRegenAmountBonus: number;
  stressReliefSecCut: number;
  stressReliefAmountBonus: number;
  morningFocusBonus: number;
  morningStressRelief: number;
  sleepFocusBonus: number;
  sleepStressRelief: number;
  foodFocusBonus: number;
  foodStressRelief: number;
  p2pEdgePct: number;
  jobPayoutPct: number;
  jobFocusSavePct: number;
}

export function getClanResearchTotalSummary(state: GameState): ClanResearchTotalSummary {
  const inClan = hasClan(state);
  const clanLv = getClanLevelProgress(state.clanXp || 0);
  const cu = inClan ? state.clanUpgrades || {} : {};

  const baseWarPnlPct = inClan ? 12 : 0;
  const levelWarPnlPct = inClan ? Math.round(clanLv.current.pnlMultBonus * 100) : 0;
  const techWarPnlPct =
    (cu.clan_fee_cut ? 2 : 0) +
    (cu.clan_vip_lounge ? 4 : 0) +
    (cu.clan_citadel ? 8 : 0) +
    (cu.clan_p2p_4 ? 3 : 0) +
    (cu.clan_whale_1 ? 3 : 0) +
    (cu.clan_whale_4 ? 5 : 0) +
    (cu.clan_whale_5 ? 6 : 0) +
    (cu.clan_job_5 ? 4 : 0);
  const totalWarPnlPct = baseWarPnlPct + levelWarPnlPct + techWarPnlPct;

  const whaleWaveTechPnlPct =
    (cu.clan_whale_2 ? 6 : 0) +
    (cu.clan_whale_radar ? 12 : 0) +
    (cu.clan_whale_5 ? 12 : 0);

  let feeMult = 1;
  if (cu.clan_fee_cut) feeMult *= 0.94;
  if (cu.clan_trade_4) feeMult *= 0.94;
  if (cu.clan_citadel) feeMult *= 0.9;
  if (cu.clan_p2p_5) feeMult *= 0.95;
  if (cu.clan_job_5) feeMult *= 0.94;
  const spotFeeDiscountPct = Math.round((1 - feeMult) * 100);

  let slipMult = 1;
  if (cu.clan_trade_2) slipMult *= 0.9;
  if (cu.clan_slip_desk) slipMult *= 0.8;
  if (cu.clan_job_agency) slipMult *= 0.88;
  const slipCutPct = Math.round((1 - slipMult) * 100);
  const tradeEdgePct = Number(
    (
      (cu.clan_trade_2 ? 0.5 : 0) +
      (cu.clan_slip_desk ? 1.0 : 0) +
      (cu.clan_trade_4 ? 0.5 : 0) +
      (cu.clan_job_agency ? 0.5 : 0)
    ).toFixed(1)
  );

  const mindCapBonus =
    (cu.clan_stress_lounge ? 10 : 0) +
    (cu.clan_mind_2 ? 12 : 0) +
    (cu.clan_sleep_suite ? 14 : 0) +
    (cu.clan_vip_lounge ? 16 : 0) +
    (cu.clan_mind_5 ? 18 : 0);
  const maxFocusBonus = mindCapBonus;
  const maxStressBonus = mindCapBonus;

  const focusRegenSecCut =
    (cu.clan_stress_lounge ? 10 : 0) +
    (cu.clan_mind_5 ? 10 : 0);
  const focusRegenAmountBonus = cu.clan_sleep_suite ? 1 : 0;
  const stressReliefSecCut =
    (cu.clan_mind_2 ? 15 : 0) +
    (cu.clan_vip_lounge ? 15 : 0) +
    (cu.clan_mind_5 ? 15 : 0);
  const stressReliefAmountBonus = cu.clan_mind_5 ? 1 : 0;

  const morningFocusBonus =
    (cu.clan_stress_lounge ? 3 : 0) +
    (cu.clan_vip_lounge ? 5 : 0) +
    (cu.clan_job_2 ? 3 : 0) +
    (cu.clan_job_4 ? 4 : 0);
  const morningStressRelief =
    (cu.clan_mind_2 ? 3 : 0) +
    (cu.clan_job_2 ? 3 : 0);
  const sleepFocusBonus =
    (cu.clan_sleep_suite ? 6 : 0) +
    (cu.clan_mind_5 ? 6 : 0) +
    (cu.clan_job_5 ? 5 : 0);
  const sleepStressRelief =
    (cu.clan_sleep_suite ? 5 : 0) +
    (cu.clan_mind_5 ? 5 : 0) +
    (cu.clan_p2p_3 ? 3 : 0) +
    (cu.clan_job_4 ? 4 : 0);
  const foodFocusBonus =
    (cu.clan_mind_2 ? 3 : 0) +
    (cu.clan_job_1 ? 2 : 0);
  const foodStressRelief = cu.clan_job_1 ? 2 : 0;

  const p2pEdgePct = Number(
    (
      (cu.clan_p2p_1 ? 0.6 : 0) +
      (cu.clan_p2p_desk ? 1.0 : 0) +
      (cu.clan_p2p_3 ? 1.0 : 0) +
      (cu.clan_p2p_4 ? 1.2 : 0) +
      (cu.clan_p2p_5 ? 1.5 : 0) +
      (cu.clan_citadel ? 1.0 : 0)
    ).toFixed(1)
  );

  return {
    baseWarPnlPct,
    levelWarPnlPct,
    techWarPnlPct,
    totalWarPnlPct,
    whaleWaveTechPnlPct,
    spotFeeDiscountPct,
    slipCutPct,
    tradeEdgePct,
    maxFocusBonus,
    maxStressBonus,
    focusRegenSecCut,
    focusRegenAmountBonus,
    stressReliefSecCut,
    stressReliefAmountBonus,
    morningFocusBonus,
    morningStressRelief,
    sleepFocusBonus,
    sleepStressRelief,
    foodFocusBonus,
    foodStressRelief,
    p2pEdgePct,
    jobPayoutPct: 0,
    jobFocusSavePct: 0,
  };
}

export function getTournamentBonusMult(
  state: GameState,
  _kind: 'spot' | 'limit' | 'futures',
  coinId: CoinId,
  nowMs: number
): { mult: number; whaleHit: boolean } {
  const inClan = hasClan(state);
  let mult = 1 + (inClan ? getClanLevelProgress(state.clanXp || 0).current.pnlMultBonus : 0);
  const cu = state.clanUpgrades || {};
  if (inClan) {
    mult += 0.12;
    if (cu.clan_fee_cut) mult += 0.02;
    if (cu.clan_vip_lounge) mult += 0.04;
    if (cu.clan_citadel) mult += 0.08;
    if (cu.clan_p2p_4) mult += 0.03;
    if (cu.clan_whale_1) mult += 0.03;
    if (cu.clan_whale_4) mult += 0.05;
    if (cu.clan_whale_5) mult += 0.06;
    if (cu.clan_job_5) mult += 0.04;
  }

  const whale = getWhaleWaveState(nowMs);
  const whaleHit = whale.isActive && whale.coinId === coinId;
  if (whaleHit) {
    mult += 0.1;
    if (inClan) {
      if (cu.clan_whale_2) mult += 0.06;
      if (cu.clan_whale_radar) mult += 0.12;
      if (cu.clan_whale_5) mult += 0.12;
    }
  }
  return { mult, whaleHit };
}

export function getClaimedSeasonPassCash(
  state: Pick<GameState, 'seasonPassClaimedFree' | 'seasonPassClaimedPro'>
): number {
  const claimedFree = new Set(Array.isArray(state.seasonPassClaimedFree) ? state.seasonPassClaimedFree : []);
  const claimedPro = new Set(Array.isArray(state.seasonPassClaimedPro) ? state.seasonPassClaimedPro : []);
  let total = 0;
  for (const tier of SEASON_PASS_TIERS) {
    if (claimedFree.has(tier.tier)) total += Math.max(0, Number(tier.free.cash) || 0);
    if (claimedPro.has(tier.tier)) total += Math.max(0, Number(tier.pro.cash) || 0);
  }
  return Number(total.toFixed(2));
}

export function getSeasonEffectiveNetWorth(state: GameState, netWorth: number): number {
  const excludedP2p = Math.max(0, Number(state.seasonP2pProfit) || 0);
  const excludedPassCash = getClaimedSeasonPassCash(state);
  return Number((netWorth - excludedP2p - excludedPassCash).toFixed(2));
}

export function getSeasonPoints(state: GameState, netWorth: number): number {
  const base = state.seasonStartNetWorth || STARTING_BALANCE;
  const effectiveNetWorth = getSeasonEffectiveNetWorth(state, netWorth);
  const growth = Math.max(0, Math.round(effectiveNetWorth - base));
  return Math.max(0, growth + Math.round(state.seasonBonusPoints || 0));
}

export function getSeasonRoiPct(state: GameState, netWorth: number): number {
  const base = Math.max(1, state.seasonStartNetWorth || STARTING_BALANCE);
  const effectiveNetWorth = getSeasonEffectiveNetWorth(state, netWorth);
  return Math.round(((effectiveNetWorth - base) / base) * 100);
}

export function getLeagueProgress(points: number): {
  current: LeagueDef;
  next: LeagueDef | null;
  progressPct: number;
} {
  let current = LEAGUES[0];
  let next: LeagueDef | null = LEAGUES[1] ?? null;
  for (let i = 0; i < LEAGUES.length; i++) {
    if (points >= LEAGUES[i].minSeasonPoints) {
      current = LEAGUES[i];
      next = LEAGUES[i + 1] ?? null;
    }
  }
  if (!next) return { current, next: null, progressPct: 100 };
  const span = Math.max(1, next.minSeasonPoints - current.minSeasonPoints);
  const progressPct = Math.max(0, Math.min(100, Math.round(((points - current.minSeasonPoints) / span) * 100)));
  return { current, next, progressPct };
}

export function getCosmeticDef(cosmeticId?: string): CosmeticDef {
  return COSMETICS.find((c) => c.id === cosmeticId) || COSMETICS[0];
}

export function getMessageFrameDef(frameId?: string | null): MessageFrameDef {
  return MESSAGE_FRAMES.find((f) => f.id === frameId) || MESSAGE_FRAMES[0];
}

export function getPlayerSyndicateInfo(state: GameState): {
  id: string;
  tag: string;
  icon: string;
  ruName: string;
  enName: string;
  ruMotto: string;
  enMotto: string;
  bonusRu: string;
  bonusEn: string;
} {
  if (!hasClan(state) || !state.customSyndicate) {
    return {
      id: '',
      tag: '',
      icon: '🚶',
      ruName: 'Без клана',
      enName: 'No Clan',
      ruMotto: 'Ты свободный трейдер. Вступи в клан игроков или создай первый!',
      enMotto: 'Free agent trader. Join a player clan or found one!',
      bonusRu: 'Нет кланового бонуса',
      bonusEn: 'No clan bonus',
    };
  }
  const motto = state.customSyndicate.motto?.trim();
  return {
    id: state.syndicateId || 'syn_custom',
    tag: state.customSyndicate.tag,
    icon: state.customSyndicate.icon,
    ruName: state.customSyndicate.name,
    enName: state.customSyndicate.name,
    ruMotto: motto || 'Клан игроков: играем по своим правилам.',
    enMotto: motto || 'Player-founded clan: trading by our own rules.',
    bonusRu: '+12% к турнирному PnL по всем сделкам',
    bonusEn: '+12% tournament PnL on all trades',
  };
}

export function getSeasonLeaderboard(
  state: GameState,
  netWorth: number,
  playerName: string,
  _nowMs = Date.now()
) {
  const playerPoints = getSeasonPoints(state, netWorth);
  const playerRoi = getSeasonRoiPct(state, netWorth);
  const playerSyn = getPlayerSyndicateInfo(state);

  return [
    {
      id: 'player',
      nick: playerName,
      avatar: state.avatar,
      cosmeticId: state.equippedCosmeticId,
      tag: playerSyn.tag,
      points: playerPoints,
      roiPct: playerRoi,
      isPlayer: true,
    },
  ];
}

export function getSyndicateLeaderboard(
  state: GameState,
  _nowMs = Date.now(),
  playerSeasonPoints = 0
) {
  if (!hasClan(state) || !state.customSyndicate) {
    return [];
  }

  return [
    {
      id: state.syndicateId || 'syn_custom',
      tag: state.customSyndicate.tag,
      icon: state.customSyndicate.icon,
      ruName: state.customSyndicate.name,
      enName: state.customSyndicate.name,
      members: 1,
      teamPnl: Number(state.dailyTournamentPnl.toFixed(2)),
      totalPoints: Math.max(0, Math.round(playerSeasonPoints)),
      isPlayerSyndicate: true,
    },
  ];
}
