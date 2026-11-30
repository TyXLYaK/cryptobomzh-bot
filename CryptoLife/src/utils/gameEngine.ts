import {
  BANK_LOAN_LIMIT,
  CAREER_TIERS,
  CARS,
  CLAN_LEVELS,
  COSMETICS,
  DAILY_EVENTS,
  DAY_SECONDS,
  HOUSING,
  INITIAL_COINS,
  LEAGUES,
  NEWS_INTERVAL_SEC,
  SCAM_P2P_TEMPLATES,
  SEASON_BOT_RIVALS,
  SEASON_DAYS,
  SEASON_EPOCH_MS,
  SIDE_JOB_MAX_GROSS_ASSETS,
  STARTING_BALANCE,
  SYNDICATES,
  UPGRADES,
} from '../data/gameData';
import type {
  CareerTier,
  Coin,
  CoinId,
  CosmeticDef,
  CrashRoundState,
  DailyEvent,
  FuturesPosition,
  GameState,
  LeagueDef,
  P2POfferResolved,
  SeasonClockState,
  ShopBonus,
  WhaleWaveState,
} from '../types/game';

import { BALANCE } from '../core/balance';
import { createInitialDonateState, DONATE_CONFIG, isBoostActive } from '../core/donate';
import { createInitialReferralState } from '../core/referral';
import { defaultRng, pickIndex, randomSeed, type Rng } from '../core/rng';
import { PRICE_STEP_SCALE } from '../core/world';

export const CRASH_CONFIG = {
  rtp: 0.87,
  minCrash: 1.0,
  cap: 25.0,
  betWindowSec: 5,
  crashPauseSec: 2,
};

/** 24 hours (1 full day) cooldown before joining/founding a new clan after leaving one. */
export const CLAN_REJOIN_COOLDOWN_MS = 24 * 60 * 60 * 1000;

export function hasClan(state: GameState): boolean {
  if (!state.syndicateId) return false;
  if (state.syndicateId === 'syn_custom') return Boolean(state.customSyndicate);
  return SYNDICATES.some((s) => s.id === state.syndicateId);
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
    const arr: number[] = [];
    let p = c.price * 0.96;
    const decimals = c.price < 0.001 ? 7 : c.price < 0.01 ? 6 : c.price < 1 ? 4 : 2;
    for (let i = 0; i < 60; i++) {
      const delta = (rng.next() - 0.48) * c.vol * 0.7 * PRICE_STEP_SCALE;
      p = Math.max(c.price * 0.4, Number((p * (1 + delta)).toFixed(decimals)));
      arr.push(p);
    }
    arr.push(c.price);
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
    avatar: '🥷',
    activeTab: 'market',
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
    casinoMode: 'slots',
    crashBetAmount: 25,
    crashBet: null,
    crashLastSettledRoundId: 0,
    crashHistory: [1.42, 2.85, 1.19, 4.12, 1.64],
    crashBetHistory: [],
    selectedCoin: 'BTC',
    spotSide: 'buy',
    spotQty: 0,
    leverage: 10,
    bet: 25,
    spinning: false,
    sleptToday: false,
    sleepSecLeft: 0,
    activeSideJob: null,
    balance: STARTING_BALANCE,
    debt: 0,
    loanBorrowAmount: 50,
    loanRepayAmount: 0,
    focus: 100,
    stress: 10,
    day: 1,
    daySecLeft: DAY_SECONDS,
    rentDaysLeft: 7,
    holdings: Object.fromEntries(INITIAL_COINS.map((c) => [c.id, 0])) as Record<CoinId, number>,
    avgEntryPrices: {},
    spotLimitOrders: [],
    tradeHistory: [],
    futuresPos: null,
    upgrades: {},
    userP2pOrders: [],
    p2pActivityLog: [],
    newsIndex: 0,
    newsSecLeft: NEWS_INTERVAL_SEC,
    newsAnalyzedIds: [],
    newsHistory: [],
    dailyStats: { tradesToday: 0, jobsToday: 0, p2pDealsToday: 0, p2pUserOrdersToday: 0 },
    claimedDailyTaskIds: [],
    loginStreak: 1,
    lastStreakClaimDate: null,
    claimedCareerTierIds: ['tier_1'],
    activeStreetEvent: null,
    nextStreetEventInSec: 240,
    rngSeed: randomSeed(),
    rngCounter: 0,
    stats: { tradesCount: 0, futuresOpened: 0, p2pDealsCount: 0, streetEventsResolved: 0 },
    peakNetWorth: STARTING_BALANCE,
    activeSeasonNumber: getSeasonClockState().seasonNumber,
    seasonStartNetWorth: STARTING_BALANCE,
    seasonBonusPoints: 0,
    seasonPeakPoints: 0,
    seasonMedals: [],
    unlockedCosmetics: ['cos_default', 'cos_bronze'],
    equippedCosmeticId: 'cos_default',
    unlockedAvatars: [],
    syndicateId: 'syn_moon',
    customSyndicate: null,
    clanCooldownUntilMs: 0,
    clanXp: 60,
    clanTreasury: 80,
    clanContribTotal: 0,
    clanUpgrades: {},
    dailyTournamentDate: getUtcDateKey(),
    dailyTournamentPnl: 0,
    dailyTournamentWins: 0,
    gameOverReason: null,
    chatMessages: [
      {
        id: 'm1',
        sender: 'Ашот',
        avatar: '🧔‍♂️',
        text: 'Монеты завезли в P2P! Только смотри, где эскроу, а где кидалы.',
        time: '09:12',
      },
      {
        id: 'm2',
        sender: 'VovaKripto',
        avatar: '🦊',
        text: 'Взял немного SOL и TON в P2P — курс приятный.',
        time: '09:15',
      },
    ],
    clanChatMessages: [
      {
        id: 'cm1',
        sender: 'MoonCaptain',
        avatar: '🚀',
        role: 'Лидер',
        text: 'Добро пожаловать в Туземун-Картель! Сдаём в казну и забираем турнир дня.',
        time: '09:10',
      },
      {
        id: 'cm2',
        sender: 'LenaMoon',
        avatar: '👑',
        role: 'Офицер',
        text: 'На споте сегодня хорошие откаты — ловим зелёные свечи.',
        time: '09:18',
      },
    ],
    unreadChat: false,
    unreadClanChat: false,
    profileHidden: false,
    referral: createInitialReferralState(),
    donate: createInitialDonateState(),
    tutorialDone: false,
    tutorialStep: 0,
    seenFeatureTutorials: [],
  };
}

export function seededRandom(seed: number): number {
  let x = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}

export function getCrashPointForRound(roundId: number): number {
  const u = Math.max(seededRandom(roundId * 7919 + 104729), 1e-9);
  const raw = CRASH_CONFIG.rtp / u;
  const bounded = Math.max(CRASH_CONFIG.minCrash, Math.min(raw, CRASH_CONFIG.cap));
  return Number((Math.floor(bounded * 100) / 100).toFixed(2));
}

export function calcMultiplierAtElapsedMs(elapsedMs: number): number {
  if (elapsedMs <= 0) return 1.0;
  const t = elapsedMs / 1000;
  return Number(Math.max(1.0, 1.0 + 0.16 * t + 0.065 * Math.pow(t, 1.65)).toFixed(2));
}

export function getFlightDurationMs(crashPoint: number): number {
  const target = Math.max(CRASH_CONFIG.minCrash, Number(crashPoint) || CRASH_CONFIG.minCrash);
  let low = 0.06;
  let high = 32.0;
  for (let i = 0; i < 28; i++) {
    const mid = (low + high) / 2;
    if (1.0 + 0.16 * mid + 0.065 * Math.pow(mid, 1.65) < target) low = mid;
    else high = mid;
  }
  return Math.round(((low + high) / 2) * 1000);
}

export function createCrashRound(roundId: number, nowMs: number): CrashRoundState {
  const crashPoint = getCrashPointForRound(roundId);
  return {
    roundId,
    phase: 'betting',
    phaseStartMs: nowMs,
    crashPoint,
    flightMs: getFlightDurationMs(crashPoint),
    flightElapsedMs: 0,
    multiplier: 1.0,
    secLeft: CRASH_CONFIG.betWindowSec,
    progress: 0,
  };
}

export function stepCrashRound(prev: CrashRoundState, nowMs: number): CrashRoundState {
  const elapsedMs = Math.max(0, nowMs - prev.phaseStartMs);
  if (prev.phase === 'betting') {
    const betWindowMs = CRASH_CONFIG.betWindowSec * 1000;
    if (elapsedMs < betWindowMs) {
      return {
        ...prev,
        flightElapsedMs: 0,
        multiplier: 1.0,
        secLeft: Math.max(0.1, Number(((betWindowMs - elapsedMs) / 1000).toFixed(1))),
        progress: 0,
      };
    }
    return {
      ...prev,
      phase: 'flying',
      phaseStartMs: prev.phaseStartMs + betWindowMs,
      flightElapsedMs: 0,
      multiplier: 1.0,
      secLeft: 0,
      progress: 0,
    };
  }

  if (prev.phase === 'flying') {
    if (elapsedMs < prev.flightMs) {
      const mult = Math.min(prev.crashPoint, calcMultiplierAtElapsedMs(elapsedMs));
      return {
        ...prev,
        flightElapsedMs: elapsedMs,
        multiplier: Number(mult.toFixed(2)),
        secLeft: 0,
        progress: 0,
      };
    }
    return {
      ...prev,
      phase: 'crashed',
      phaseStartMs: prev.phaseStartMs + prev.flightMs,
      flightElapsedMs: prev.flightMs,
      multiplier: prev.crashPoint,
      secLeft: CRASH_CONFIG.crashPauseSec,
      progress: 0,
    };
  }

  const pauseMs = CRASH_CONFIG.crashPauseSec * 1000;
  if (elapsedMs < pauseMs) {
    return {
      ...prev,
      multiplier: prev.crashPoint,
      secLeft: Math.max(0.1, Number(((pauseMs - elapsedMs) / 1000).toFixed(1))),
      progress: 0,
    };
  }

  return createCrashRound(prev.roundId + 1, nowMs);
}

/**
 * Exact 87.0% RTP Slot Math:
 * 1.5% * 10  = 0.150
 * 3.5% * 6   = 0.210
 * 6.0% * 4   = 0.240
 * 10.8% * 2.5 = 0.270
 * Total EV   = 0.870 (87.0%)
 */
export const SLOT_SYMBOLS = ['💎', '🚀', '🍀', '🔔', '🍋', '🍒'] as const;

export function pickSlotOutcome(rng: Rng = defaultRng): { reels: [string, string, string]; mult: number } {
  const r = rng.next();
  for (const tier of BALANCE.slots.tiers) {
    if (r < tier.upTo) {
      const sym = tier.symbols[pickIndex(rng, tier.symbols.length)];
      return { reels: [sym, sym, sym], mult: tier.mult };
    }
  }
  const a = SLOT_SYMBOLS[pickIndex(rng, SLOT_SYMBOLS.length)];
  let b = SLOT_SYMBOLS[pickIndex(rng, SLOT_SYMBOLS.length)];
  const c = SLOT_SYMBOLS[pickIndex(rng, SLOT_SYMBOLS.length)];
  if (a === b && b === c) b = a === '🍒' ? '🍋' : '🍒';
  return { reels: [a, b, c], mult: 0 };
}

export function getSlotBetAmount(value: number): number {
  const { minBet, maxBet, defaultBet } = BALANCE.slots;
  return Number.isFinite(value) ? Math.round(Math.max(minBet, Math.min(maxBet, value))) : defaultBet;
}

export function getShopBonuses(state: GameState, nowMs = Date.now()): Required<ShopBonus> {
  const b: Required<ShopBonus> = {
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

  const apply = (obj?: ShopBonus) => {
    if (!obj) return;
    if (obj.foodFocusBonus) b.foodFocusBonus += obj.foodFocusBonus;
    if (obj.foodStressRelief) b.foodStressRelief += obj.foodStressRelief;
    if (obj.sleepFocusBonus) b.sleepFocusBonus += obj.sleepFocusBonus;
    if (obj.sleepStressRelief) b.sleepStressRelief += obj.sleepStressRelief;
    if (obj.dayFocusBonus) b.dayFocusBonus += obj.dayFocusBonus;
    if (obj.dayStressRelief) b.dayStressRelief += obj.dayStressRelief;
    if (obj.jobMult) b.jobMult *= obj.jobMult;
    if (obj.jobFocusMult) b.jobFocusMult *= obj.jobFocusMult;
    if (obj.slipCut) b.slipCut = Math.max(b.slipCut, obj.slipCut);
    if (obj.tradeEdge) b.tradeEdge += obj.tradeEdge;
    if (obj.p2pEdge) b.p2pEdge += obj.p2pEdge;
    if (obj.stressMult) b.stressMult *= obj.stressMult;
  };

  UPGRADES.forEach((u) => {
    if (state.upgrades[u.id]) apply(u.bonus);
  });
  apply(HOUSING.find((h) => h.id === state.housingId)?.bonus);
  apply(CARS.find((c) => c.id === state.carId)?.bonus);

  if (hasClan(state)) {
    if (state.clanUpgrades?.clan_stress_lounge) {
      b.dayFocusBonus += 3;
      b.stressMult *= 0.88;
    }
    if (state.clanUpgrades?.clan_p2p_desk) {
      b.p2pEdge += 0.015;
    }
  }

  // Soft Telegram Stars boosts (bounded by caps below to avoid pay-to-win)
  if (isBoostActive(state.donate, 'boost_focus_24h', nowMs)) {
    b.foodFocusBonus += DONATE_CONFIG.focusBoost.foodFocusBonus;
    b.sleepFocusBonus += DONATE_CONFIG.focusBoost.sleepFocusBonus;
    b.stressMult *= DONATE_CONFIG.focusBoost.stressMult;
  }
  if (isBoostActive(state.donate, 'boost_job_24h', nowMs)) {
    b.jobMult *= DONATE_CONFIG.jobBoost.jobMult;
  }
  if (isBoostActive(state.donate, 'boost_vip_7d', nowMs)) {
    b.dayFocusBonus += DONATE_CONFIG.vipBoost.dayFocusBonus;
    b.jobMult *= DONATE_CONFIG.vipBoost.jobMult;
    b.stressMult *= DONATE_CONFIG.vipBoost.stressMult;
  }

  b.jobMult = Math.min(1.3, Number(b.jobMult.toFixed(4)));
  b.jobFocusMult = Math.max(0.75, Math.min(1, Number(b.jobFocusMult.toFixed(4))));
  b.tradeEdge = Math.min(0.1, Number(b.tradeEdge.toFixed(4)));
  b.p2pEdge = Math.min(0.04, Number(b.p2pEdge.toFixed(4)));
  b.stressMult = Math.max(0.55, Math.min(1.15, Number(b.stressMult.toFixed(4))));
  return b;
}

export function getActiveDailyEvent(day: number): DailyEvent {
  return DAILY_EVENTS[(Math.max(1, day) - 1) % DAILY_EVENTS.length];
}

export function getStatusModifiers(state: GameState) {
  const focus = Math.max(0, Math.min(100, Number(state.focus) || 0));
  const stress = Math.max(0, Math.min(100, Number(state.stress) || 0));
  const dailyEv = getActiveDailyEvent(state.day);
  const lowFocus = focus < 35;
  const exhaustedFocus = focus < 20;
  const highStress = stress >= 70;
  const severeStress = stress >= 75;
  const calmStress = stress < 30;

  let jobMult = dailyEv.jobBonusMult;
  if (exhaustedFocus) jobMult -= 0.3;
  else if (lowFocus) jobMult -= 0.15;
  if (highStress) jobMult -= 0.1;
  jobMult = Math.max(0.6, Number(jobMult.toFixed(2)));

  let p2pScamBonus = dailyEv.scamBonus;
  if (severeStress) p2pScamBonus += 0.08;
  else if (highStress) p2pScamBonus += 0.05;
  else if (calmStress) p2pScamBonus -= 0.02;

  const sb = getShopBonuses(state);
  jobMult = Math.max(0.6, Math.min(1.35, Number((jobMult * sb.jobMult).toFixed(2))));

  const hasStressShield = Boolean(state.upgrades.stress_shield);
  let spotSlipRate = severeStress ? 0.015 : highStress ? 0.006 : 0;
  const totalSlipCut = 1 - (1 - sb.slipCut) * (1 - sb.tradeEdge);
  if (totalSlipCut > 0) spotSlipRate = Number((spotSlipRate * (1 - totalSlipCut)).toFixed(4));

  const getFuturesOpenStress = (lev: number) => {
    let add = lev >= 50 ? 5 : lev >= 25 ? 3 : 1;
    if (severeStress) add += 3;
    else if (highStress) add += 2;
    if (exhaustedFocus) add += 2;
    if (hasStressShield) add = Math.max(1, add - 1);
    return add;
  };

  let casinoLossStress = severeStress ? 4 : highStress ? 2 : 0;
  if (hasStressShield && casinoLossStress > 0) casinoLossStress = Math.max(1, casinoLossStress - 1);

  return {
    focus,
    stress,
    lowFocus,
    exhaustedFocus,
    highStress,
    severeStress,
    calmStress,
    jobMult,
    p2pScamBonus,
    spotSlipRate,
    getFuturesOpenStress,
    casinoLossStress,
  };
}

export function getFuturesPnl(pos: FuturesPosition | null, coins: Coin[]): number {
  if (!pos) return 0;
  const coin = coins.find((c) => c.id === pos.coinId) || coins[0];
  const pctMove = (coin.price - pos.entryPrice) / pos.entryPrice;
  return Number((pos.margin * (pos.side === 'long' ? pctMove : -pctMove) * pos.leverage).toFixed(2));
}

export function getWeeklyUpkeep(state: GameState): number {
  const home = HOUSING.find((h) => h.id === state.housingId) || HOUSING[0];
  const car = CARS.find((c) => c.id === state.carId) || CARS[0];
  return (home?.weeklyUpkeep ?? 25) + (car?.weeklyUpkeep ?? 0);
}

export function getMaxLimitOrders(state: GameState): number {
  const home = HOUSING.find((h) => h.id === state.housingId) || HOUSING[0];
  return home?.maxLimitOrders ?? 1;
}

export function getSpotFeeRate(state: GameState): number {
  const sb = getShopBonuses(state);
  let discounted = BALANCE.spot.baseFeeRate * (1 - sb.tradeEdge * 5);
  if (hasClan(state) && state.clanUpgrades?.clan_fee_cut) {
    discounted *= 0.88;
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

export function getGrossAssets(state: GameState, coins: Coin[]): number {
  const priceMap = new Map(coins.map((c) => [c.id, c.price]));
  const coinsVal = coins.reduce((sum, c) => sum + Math.max(0, Number(state.holdings[c.id] || 0)) * c.price, 0);
  const futVal = state.futuresPos ? Math.max(0, state.futuresPos.margin + getFuturesPnl(state.futuresPos, coins)) : 0;
  const limitVal = (state.spotLimitOrders || []).reduce((sum, ord) => {
    const p = priceMap.get(ord.coinId) ?? 0;
    return sum + Math.max(0, Number(ord.lockedUsd) || 0) + Math.max(0, Number(ord.lockedCoinQty) || 0) * p;
  }, 0);
  const p2pVal = (state.userP2pOrders || []).reduce((sum, ord) => {
    const p = priceMap.get(ord.coinId) ?? 0;
    return sum + Math.max(0, Number(ord.lockedUsd) || 0) + Math.max(0, Number(ord.lockedCoinQty) || 0) * p;
  }, 0);
  const crashVal =
    state.crashBet && !state.crashBet.cashedOut ? Math.max(0, Number(state.crashBet.stake) || 0) : 0;
  return Number((state.balance + coinsVal + futVal + limitVal + p2pVal + crashVal).toFixed(2));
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

export function getBankLoanLimit(housingId?: string): number {
  const home = HOUSING.find((h) => h.id === housingId);
  return home?.bankLoanLimit ?? BANK_LOAN_LIMIT;
}

export function getAvailableBankLoan(debt: number, housingId?: string): number {
  const cap = getBankLoanLimit(housingId);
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
  return num.toFixed(5);
}

export function formatUsdUnit(price: number): string {
  const p = Number(price || 0);
  return `$${p.toLocaleString('en-US', {
    minimumFractionDigits: p < 0.001 ? 6 : p < 0.01 ? 5 : p < 1 ? 4 : 2,
    maximumFractionDigits: p < 0.001 ? 7 : p < 0.01 ? 6 : p < 1 ? 4 : 2,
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
  const progressPct = Math.min(100, Math.max(0, Math.round((intoSeasonMs / seasonLengthMs) * 100)));
  return { seasonNumber, secLeft, daysLeft, hoursLeft, progressPct };
}

const WHALE_COINS: CoinId[] = INITIAL_COINS.map((c) => c.id);

export function getWhaleWaveState(nowMs = Date.now()): WhaleWaveState {
  const hourIndex = Math.floor(nowMs / 3600000);
  const secIntoHour = Math.floor((((nowMs % 3600000) + 3600000) % 3600000) / 1000);
  // Active during the final 15 minutes (:45-:59) of every hour, synchronized globally
  const activeStartSec = 2700;
  const isActive = secIntoHour >= activeStartSec;
  const secLeft = isActive ? Math.max(0, 3600 - secIntoHour) : Math.max(0, activeStartSec - secIntoHour);
  const coinIdx = Math.floor(seededRandom(hourIndex * 313 + 17) * WHALE_COINS.length);
  const coinId = WHALE_COINS[coinIdx] || 'BTC';
  const direction = seededRandom(hourIndex * 911 + 5) >= 0.42 ? 'pump' : 'dump';
  const magnitudePct = Number((1.6 + seededRandom(hourIndex * 433 + 11) * 1.6).toFixed(1));
  return {
    hourIndex,
    isActive,
    secLeft,
    coinId,
    direction,
    magnitudePct,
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

export function getPlayerClanRole(state: GameState): { ru: string; en: string } {
  if (!hasClan(state)) {
    return { ru: 'Без клана', en: 'No Clan' };
  }
  if (state.syndicateId === 'syn_custom') {
    return { ru: 'Основатель', en: 'Founder' };
  }
  const c = Number(state.clanContribTotal || 0);
  if (c >= 500) return { ru: 'Офицер', en: 'Officer' };
  if (c >= 150) return { ru: 'Ветеран', en: 'Veteran' };
  if (c >= 50) return { ru: 'Трейдер', en: 'Trader' };
  return { ru: 'Новобранец', en: 'Recruit' };
}

export function getClanRoster(state: GameState, playerName: string, nowMs = Date.now()) {
  if (!hasClan(state)) return [];
  const syn = getPlayerSyndicateInfo(state);
  const role = getPlayerClanRole(state);
  const utc = getUtcDayCountdown(nowMs);
  const daySeed = Number(utc.dateKey.replace(/-/g, '')) || 20261128;

  const presetsByClan: Record<string, Array<{ id: string; nick: string; avatar: string; roleRu: string; roleEn: string; contrib: number; basePnl: number }>> = {
    syn_moon: [
      { id: 'cm_1', nick: 'MoonCaptain', avatar: '🚀', roleRu: 'Лидер', roleEn: 'Leader', contrib: 920, basePnl: 460 },
      { id: 'cm_2', nick: 'LenaMoon', avatar: '👑', roleRu: 'Офицер', roleEn: 'Officer', contrib: 540, basePnl: 310 },
      { id: 'cm_3', nick: 'SpotRunner', avatar: '🦊', roleRu: 'Ветеран', roleEn: 'Veteran', contrib: 260, basePnl: 195 },
      { id: 'cm_4', nick: 'TonBag', avatar: '💎', roleRu: 'Трейдер', roleEn: 'Trader', contrib: 110, basePnl: 120 },
    ],
    syn_p2p: [
      { id: 'cm_1', nick: 'EscrowBoss', avatar: '🤝', roleRu: 'Лидер', roleEn: 'Leader', contrib: 880, basePnl: 410 },
      { id: 'cm_2', nick: 'SpreadWolf', avatar: '🐺', roleRu: 'Офицер', roleEn: 'Officer', contrib: 490, basePnl: 290 },
      { id: 'cm_3', nick: 'CashDesk', avatar: '🤖', roleRu: 'Ветеран', roleEn: 'Veteran', contrib: 215, basePnl: 170 },
    ],
    syn_degen: [
      { id: 'cm_1', nick: 'x50King', avatar: '⚡', roleRu: 'Лидер', roleEn: 'Leader', contrib: 1120, basePnl: 590 },
      { id: 'cm_2', nick: 'ShortSqueeze', avatar: '🤡', roleRu: 'Офицер', roleEn: 'Officer', contrib: 630, basePnl: 340 },
      { id: 'cm_3', nick: 'MarginCall', avatar: '😎', roleRu: 'Трейдер', roleEn: 'Trader', contrib: 185, basePnl: 145 },
    ],
    syn_whale: [
      { id: 'cm_1', nick: 'MobyDick', avatar: '🐋', roleRu: 'Лидер', roleEn: 'Leader', contrib: 1050, basePnl: 510 },
      { id: 'cm_2', nick: 'DeepOrder', avatar: '🥷', roleRu: 'Офицер', roleEn: 'Officer', contrib: 560, basePnl: 330 },
      { id: 'cm_3', nick: 'WaveCatcher', avatar: '🐸', roleRu: 'Ветеран', roleEn: 'Veteran', contrib: 240, basePnl: 190 },
    ],
  };

  const botPool =
    presetsByClan[syn.id] || [
      { id: 'cm_c1', nick: 'FoundingTrader', avatar: '🦊', roleRu: 'Офицер', roleEn: 'Officer', contrib: 180, basePnl: 220 },
      { id: 'cm_c2', nick: 'BlockScout', avatar: '🤖', roleRu: 'Трейдер', roleEn: 'Trader', contrib: 95, basePnl: 135 },
    ];

  const rows = botPool.map((m, idx) => {
    const mod = 0.78 + seededRandom(daySeed * 13 + idx * 29) * 0.48;
    return {
      id: m.id,
      nick: m.nick,
      avatar: m.avatar,
      roleRu: m.roleRu,
      roleEn: m.roleEn,
      contrib: m.contrib,
      dailyPnl: Math.round(m.basePnl * utc.progressRatio * mod),
      isPlayer: false,
    };
  });

  rows.push({
    id: 'player',
    nick: playerName,
    avatar: state.avatar,
    roleRu: role.ru,
    roleEn: role.en,
    contrib: Math.round(state.clanContribTotal || 0),
    dailyPnl: Number(state.dailyTournamentPnl || 0),
    isPlayer: true,
  });

  return rows.sort((a, b) => b.contrib - a.contrib || b.dailyPnl - a.dailyPnl);
}

export function getTournamentBonusMult(
  state: GameState,
  kind: 'spot' | 'limit' | 'futures',
  coinId: CoinId,
  nowMs: number
): { mult: number; whaleHit: boolean } {
  const inClan = hasClan(state);
  let mult = 1 + (inClan ? getClanLevelProgress(state.clanXp || 0).current.pnlMultBonus : 0);
  if (inClan) {
    if (state.syndicateId === 'syn_moon' && kind === 'spot') mult += 0.1;
    else if (state.syndicateId === 'syn_p2p' && kind === 'limit') mult += 0.12;
    else if (state.syndicateId === 'syn_degen' && kind === 'futures') mult += 0.12;
    else if (state.syndicateId === 'syn_custom') mult += 0.12;
    if (state.clanUpgrades?.clan_fee_cut) mult += 0.02;
  }

  const whale = getWhaleWaveState(nowMs);
  const whaleHit = whale.isActive && whale.coinId === coinId;
  if (whaleHit) {
    mult += 0.2;
    if (inClan && state.syndicateId === 'syn_whale') mult += 0.2;
    if (inClan && state.clanUpgrades?.clan_whale_radar) mult += 0.25;
  }
  return { mult, whaleHit };
}

export function getSeasonPoints(state: GameState, netWorth: number): number {
  const base = state.seasonStartNetWorth || STARTING_BALANCE;
  const growth = Math.max(0, Math.round(netWorth - base));
  return Math.max(0, growth + Math.round(state.seasonBonusPoints || 0));
}

export function getSeasonRoiPct(state: GameState, netWorth: number): number {
  const base = Math.max(1, state.seasonStartNetWorth || STARTING_BALANCE);
  return Math.round(((netWorth - base) / base) * 100);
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
  if (!hasClan(state)) {
    return {
      id: '',
      tag: '',
      icon: '🚶',
      ruName: 'Без клана',
      enName: 'No Clan',
      ruMotto: 'Ты свободный трейдер. Выбери клан или создай свой.',
      enMotto: 'Free agent trader. Join a clan or found your own.',
      bonusRu: 'Нет кланового бонуса',
      bonusEn: 'No clan bonus',
    };
  }
  if (state.syndicateId === 'syn_custom' && state.customSyndicate) {
    return {
      id: 'syn_custom',
      tag: state.customSyndicate.tag,
      icon: state.customSyndicate.icon,
      ruName: state.customSyndicate.name,
      enName: state.customSyndicate.name,
      ruMotto: 'Собственный синдикат: играем по своим правилам.',
      enMotto: 'Custom syndicate: trading by our own rules.',
      bonusRu: '+12% к турнирному PnL по всем сделкам',
      bonusEn: '+12% tournament PnL on all trades',
    };
  }
  const found = SYNDICATES.find((s) => s.id === state.syndicateId) || SYNDICATES[0];
  return found;
}

export function getSeasonLeaderboard(
  state: GameState,
  netWorth: number,
  playerName: string,
  nowMs = Date.now()
) {
  const clock = getSeasonClockState(nowMs);
  const progressFactor = Math.max(0.18, clock.progressPct / 100);
  const playerPoints = getSeasonPoints(state, netWorth);
  const playerRoi = getSeasonRoiPct(state, netWorth);
  const playerSyn = getPlayerSyndicateInfo(state);

  const rivals = SEASON_BOT_RIVALS.map((b, idx) => {
    const jitter = 0.9 + seededRandom(clock.seasonNumber * 701 + idx * 53) * 0.2;
    const pts = Math.round(b.maxEndPoints * progressFactor * jitter);
    const roiPct = Math.round((pts / Math.max(1, STARTING_BALANCE)) * 45);
    return {
      id: b.id,
      nick: b.nick,
      avatar: b.avatar,
      cosmeticId: b.cosmeticId,
      tag: b.tag,
      points: pts,
      roiPct,
      isPlayer: false,
    };
  });

  return [
    ...rivals,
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
  ].sort((a, b) => b.points - a.points);
}

export function getSyndicateLeaderboard(state: GameState, nowMs = Date.now()) {
  const utc = getUtcDayCountdown(nowMs);
  const daySeed = Number(utc.dateKey.replace(/-/g, '')) || 20261128;
  const rows = SYNDICATES.map((syn, idx) => {
    const waveMod = 0.72 + seededRandom(daySeed * 19 + idx * 41) * 0.56;
    const botPnl = Math.round(syn.baseDailyPnl * utc.progressRatio * waveMod);
    const isMine = state.syndicateId === syn.id;
    const totalPnl = Number((botPnl + (isMine ? state.dailyTournamentPnl : 0)).toFixed(2));
    return {
      id: syn.id,
      tag: syn.tag,
      icon: syn.icon,
      ruName: syn.ruName,
      enName: syn.enName,
      members: syn.memberCount + (isMine ? 1 : 0),
      teamPnl: totalPnl,
      isPlayerSyndicate: isMine,
    };
  });

  if (state.syndicateId === 'syn_custom' && state.customSyndicate) {
    const customBase = Math.round(920 * utc.progressRatio);
    rows.push({
      id: 'syn_custom',
      tag: state.customSyndicate.tag,
      icon: state.customSyndicate.icon,
      ruName: state.customSyndicate.name,
      enName: state.customSyndicate.name,
      members: 1,
      teamPnl: Number((customBase + state.dailyTournamentPnl).toFixed(2)),
      isPlayerSyndicate: true,
    });
  }

  return rows.sort((a, b) => b.teamPnl - a.teamPnl);
}
