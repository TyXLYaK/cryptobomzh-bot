import {
  BANK_LOAN_LIMIT,
  SIDE_JOB_MAX_GROSS_ASSETS,
  SLEEP_DURATION_SEC,
  STARTING_BALANCE,
} from '../data/gameData';

import type { SideJobId } from '../types/game';

export interface SideJobBalance {
  timeCostSec: number;
  focusCost: number;
  stressGain: number;
  payout: number;
}

export interface SideJobMeta {
  id: SideJobId;
  icon: string;
  ruTitle: string;
  enTitle: string;
  ruShiftLabel: string;
  enShiftLabel: string;
}

export const SIDE_JOB_IDS: readonly SideJobId[] = [
  'dogwalk',
  'courier',
  'barista',
  'promo',
  'loader',
  'qa_test',
] as const;

export const SIDE_JOB_META: Record<SideJobId, SideJobMeta> = {
  dogwalk: {
    id: 'dogwalk',
    icon: '🐕',
    ruTitle: 'Выгул собак',
    enTitle: 'Dog Walker',
    ruShiftLabel: 'Прогулка с псом',
    enShiftLabel: 'Dog walk shift',
  },
  courier: {
    id: 'courier',
    icon: '🚴‍♂️',
    ruTitle: 'Велокурьер',
    enTitle: 'Bike Courier',
    ruShiftLabel: 'Смена курьера',
    enShiftLabel: 'Courier shift',
  },
  barista: {
    id: 'barista',
    icon: '☕',
    ruTitle: 'Ночной бариста',
    enTitle: 'Night Barista',
    ruShiftLabel: 'Смена бариста',
    enShiftLabel: 'Barista shift',
  },
  promo: {
    id: 'promo',
    icon: '📢',
    ruTitle: 'Промоутер у метро',
    enTitle: 'Subway Promo',
    ruShiftLabel: 'Смена промоутера',
    enShiftLabel: 'Promo shift',
  },
  loader: {
    id: 'loader',
    icon: '📦',
    ruTitle: 'Ночной грузчик',
    enTitle: 'Warehouse Shift',
    ruShiftLabel: 'Смена на складе',
    enShiftLabel: 'Warehouse shift',
  },
  qa_test: {
    id: 'qa_test',
    icon: '💻',
    ruTitle: 'Фриланс-тест',
    enTitle: 'Freelance QA',
    ruShiftLabel: 'Фриланс-заказ',
    enShiftLabel: 'QA freelance shift',
  },
};

/**
 * Single source of truth for economy numbers. Tweak here, the game and the
 * dev economy simulator both read from this object.
 */
export const BALANCE = {
  start: {
    cash: STARTING_BALANCE,
  },
  focusCosts: {
    spotBuy: 4,
    spotSell: 0,
    limitOrder: 4,
    futuresOpen: 7,
    futuresLev25Extra: 3,
    futuresLev50Extra: 6,
    option30s: 6,
    option60s: 5,
    listingEnter: 8,
    copyStart: 7,
    p2pEscrow: 4,
    p2pRisky: 6,
    p2pOrder: 4,
  },
  spot: {
    baseFeeRate: 0.004,
    minFeeRate: 0.0012,
    tradeCooldownMs: 5_000,
    minStressReliefUsd: 20,
    sellStressRelief: 2,
    /** Free orderbook depth share before progressive volume impact kicks in */
    freeDepthRatio: 0.35,
    /** Progressive orderbook price impact slope per 1x liquid depth exceeded */
    impactSlopeRate: 0.011,
    /** Maximum extra orderbook volume slippage on large market spot orders (2.4%) */
    maxImpactSlipRate: 0.024,
    /** Minimum order USD before unverified retail spread applies (keeps dust test trades untouched) */
    minRetailSpreadUsd: 15,
    /** Base liquid spot orderbook depth (USD) by housing tier */
    liquidDepthByHousing: {
      home_box: 60,
      home_basement: 120,
      home_dorm: 220,
      home_pod: 380,
      home_studio: 650,
      home_loft: 1100,
      home_villa: 1850,
      home_penthouse: 3200,
    } as Record<string, number>,
    /** P2P Trust tier multiplier for exchange orderbook liquid depth */
    trustDepthMult: {
      scammer: 0.5,
      suspicious: 0.75,
      newbie: 1.0,
      verified: 1.35,
      trusted: 1.75,
      elite: 2.4,
    } as Record<string, number>,
    /** Unverified retail spread on direct market spot (eliminated by building P2P trust) */
    retailSpreadByTrust: {
      scammer: 0.006,
      suspicious: 0.0045,
      newbie: 0.0035,
      verified: 0.0015,
      trusted: 0,
      elite: 0,
    } as Record<string, number>,
  },
  futures: {
    /** Real exchange-style taker fee per side on notional (0.05% open + 0.05% close = 0.10% round-trip). */
    takerFeeRate: 0.0005,
  },
  p2p: {
    /** Low P2P maker escrow fee (0.25%) so P2P cash-in/cash-out beats direct market spot */
    userOrderFeeRate: 0.0025,
    /** Allow P2P orders up to ±2.2% from market price for profitable P2P arbitrage */
    maxPriceDeviation: 0.022,
    maxActiveOrders: 3,
    maxUserOrdersPerDay: 6,
  },
  news: {
    analysisCost: 15,
  },
  bank: {
    loanLimit: BANK_LOAN_LIMIT,
    borrowStress: 7,
    repayStressRelief: 4,
  },
  sleep: {
    durationSec: SLEEP_DURATION_SEC,
  },
  passive: {
    focusRegenSec: 150,
    focusRegenAmount: 1,
    stressReliefSec: 180,
    stressReliefAmount: 1,
    futuresDrainSec: 20,
    futuresDrainFocus: 7,
    futuresDrainStress: 5,
    futuresZeroWarningSec: 10,
  },
  sideJob: {
    maxGrossAssets: SIDE_JOB_MAX_GROSS_ASSETS,
    minFocusCost: 4,
    minPayout: 12,
    dogwalk: { timeCostSec: 25, focusCost: 9, stressGain: 3, payout: 18 } as SideJobBalance,
    courier: { timeCostSec: 40, focusCost: 13, stressGain: 5, payout: 30 } as SideJobBalance,
    barista: { timeCostSec: 60, focusCost: 18, stressGain: 8, payout: 46 } as SideJobBalance,
    promo: { timeCostSec: 85, focusCost: 24, stressGain: 11, payout: 64 } as SideJobBalance,
    loader: { timeCostSec: 115, focusCost: 30, stressGain: 15, payout: 108 } as SideJobBalance,
    qa_test: { timeCostSec: 150, focusCost: 36, stressGain: 19, payout: 152 } as SideJobBalance,
  },
  listing: {
    roundDurationMs: 150_000,
    subDurationMs: 60_000,
    tradeDurationMs: 75_000,
    cooldownDurationMs: 15_000,
    minStake: 15,
    maxStakeCap: 500,
    maxNetWorthShare: 0.35,
    feeRate: 0.02,
    entryStressByTier: { 1: 5, 2: 8, 3: 12 } as Record<1 | 2 | 3, number>,
  },
  options: {
    minStake: 10,
    maxStakeCap: 250,
    maxNetWorthShare: 0.25,
    payout30s: 1.8,
    payout60s: 1.83,
    whaleSpreadPenalty: 0.14,
    entryStress30s: 6,
    entryStress60s: 4,
  },
  copy: {
    tradeIntervalMs: 30_000,
    maxTradesPerSession: 6,
    minStake: 25,
    maxStakeCap: 500,
    maxNetWorthShare: 0.4,
    entryFeeRate: 0.005,
    validStopLosses: [20, 35, 50] as const,
  },
} as const;

export interface PassiveTimers {
  focusRegenSec: number;
  stressReliefSec: number;
  futuresDrainSec: number;
}

export interface PassiveTickResult {
  focus: number;
  stress: number;
  changed: boolean;
  timers: PassiveTimers;
  focusRegenSecLeft: number;
  stressReliefSecLeft: number;
  futuresDrainSecLeft: number;
}

export interface PassiveRecoveryRates {
  focusRegenSec?: number;
  focusRegenAmount?: number;
  stressReliefSec?: number;
  stressReliefAmount?: number;
}

/**
 * Energy & calm drain every 20s while a futures position is open,
 * scaled by chosen leverage so conservative x2/x5 swings drain gently
 * while x25/x50 degen plays demand active attention.
 */
export function getFuturesDrainByLeverage(leverage?: number): { focus: number; stress: number } {
  const lev = Math.max(1, Number(leverage) || 10);
  if (lev <= 2) return { focus: 3, stress: 2 };
  if (lev <= 5) return { focus: 4, stress: 3 };
  if (lev <= 10) return { focus: 5, stress: 4 };
  if (lev <= 25) return { focus: 7, stress: 5 };
  return { focus: 9, stress: 7 };
}

export function stepPassiveFocusStress(
  focus: number,
  stress: number,
  hasFuturesPos: boolean,
  prevTimers: PassiveTimers,
  maxFocus = 100,
  maxStress = 100,
  rates?: PassiveRecoveryRates,
  futuresLeverage?: number
): PassiveTickResult {
  const cfg = BALANCE.passive;
  const focusRegenIntervalSec = Math.max(60, Math.min(300, Math.round(rates?.focusRegenSec ?? cfg.focusRegenSec)));
  const focusRegenStep = Math.max(1, Math.min(10, Math.round(rates?.focusRegenAmount ?? cfg.focusRegenAmount)));
  const stressReliefIntervalSec = Math.max(60, Math.min(300, Math.round(rates?.stressReliefSec ?? cfg.stressReliefSec)));
  const stressReliefStep = Math.max(1, Math.min(10, Math.round(rates?.stressReliefAmount ?? cfg.stressReliefAmount)));

  const focusCap = Math.max(100, Math.min(300, Math.round(maxFocus)));
  const stressCap = Math.max(100, Math.min(300, Math.round(maxStress)));
  let nextFocus = Math.max(0, Math.min(focusCap, Math.round(focus)));
  let nextStress = Math.max(0, Math.min(stressCap, Math.round(stress)));
  let changed = false;

  // Open futures drain every 20s, scaled by leverage (x2 -> -3/-2 up to x50 -> -9/-7)
  let futuresDrainSec = 0;
  if (hasFuturesPos) {
    futuresDrainSec = prevTimers.futuresDrainSec + 1;
    if (futuresDrainSec >= cfg.futuresDrainSec) {
      futuresDrainSec = 0;
      const drain =
        typeof futuresLeverage === 'number' && Number.isFinite(futuresLeverage)
          ? getFuturesDrainByLeverage(futuresLeverage)
          : { focus: cfg.futuresDrainFocus, stress: cfg.futuresDrainStress };
      const drainedFocus = Math.max(0, Math.round(nextFocus - drain.focus));
      const drainedStress = Math.max(0, Math.round(nextStress - drain.stress));
      if (drainedFocus !== nextFocus || drainedStress !== nextStress) changed = true;
      nextFocus = drainedFocus;
      nextStress = drainedStress;
    }
  }

  // Passive Focus recovery: baseline +1⚡ every 2.5 minutes (150s), accelerated by upgrades/clan/boosts
  let focusRegenSec = 0;
  if (nextFocus < focusCap) {
    focusRegenSec = prevTimers.focusRegenSec + 1;
    if (focusRegenSec >= focusRegenIntervalSec) {
      focusRegenSec = 0;
      const healedFocus = Math.min(focusCap, Math.round(nextFocus + focusRegenStep));
      if (healedFocus !== nextFocus) changed = true;
      nextFocus = healedFocus;
    }
  }

  // Passive Calm/Stress recovery: baseline +1🧠 every 3 minutes (180s), accelerated by upgrades/clan/boosts
  let stressReliefSec = 0;
  if (nextStress < stressCap) {
    stressReliefSec = prevTimers.stressReliefSec + 1;
    if (stressReliefSec >= stressReliefIntervalSec) {
      stressReliefSec = 0;
      const healedStress = Math.min(stressCap, Math.round(nextStress + stressReliefStep));
      if (healedStress !== nextStress) changed = true;
      nextStress = healedStress;
    }
  }

  return {
    focus: nextFocus,
    stress: nextStress,
    changed,
    timers: {
      focusRegenSec,
      stressReliefSec,
      futuresDrainSec,
    },
    focusRegenSecLeft: nextFocus < focusCap ? Math.max(1, focusRegenIntervalSec - focusRegenSec) : 0,
    stressReliefSecLeft: nextStress < stressCap ? Math.max(1, stressReliefIntervalSec - stressReliefSec) : 0,
    futuresDrainSecLeft: hasFuturesPos ? Math.max(1, cfg.futuresDrainSec - futuresDrainSec) : 0,
  };
}

export interface OfflineRecoveryResult {
  focus: number;
  stress: number;
  focusGained: number;
  stressRelieved: number;
  timers: PassiveTimers;
}

/**
 * Applies passive energy and calm/stress recovery (both counting up toward their max caps)
 * for elapsed real-world wall-clock seconds while the player was offline or backgrounded.
 */
export function applyOfflinePassiveRecovery(
  focus: number,
  stress: number,
  elapsedSec: number,
  prevTimers?: Partial<PassiveTimers>,
  maxFocus = 100,
  maxStress = 100,
  rates?: PassiveRecoveryRates
): OfflineRecoveryResult {
  const cfg = BALANCE.passive;
  const focusRegenIntervalSec = Math.max(60, Math.min(300, Math.round(rates?.focusRegenSec ?? cfg.focusRegenSec)));
  const focusRegenStep = Math.max(1, Math.min(10, Math.round(rates?.focusRegenAmount ?? cfg.focusRegenAmount)));
  const stressReliefIntervalSec = Math.max(60, Math.min(300, Math.round(rates?.stressReliefSec ?? cfg.stressReliefSec)));
  const stressReliefStep = Math.max(1, Math.min(10, Math.round(rates?.stressReliefAmount ?? cfg.stressReliefAmount)));

  const focusCap = Math.max(100, Math.min(300, Math.round(maxFocus)));
  const stressCap = Math.max(100, Math.min(300, Math.round(maxStress)));
  const clampedFocus = Math.max(0, Math.min(focusCap, Number.isFinite(focus) ? Math.round(focus) : focusCap));
  const clampedStress = Math.max(0, Math.min(stressCap, Number.isFinite(stress) ? Math.round(stress) : stressCap));
  const safeElapsed = Math.max(0, Math.min(7 * 86_400, Math.floor(Number(elapsedSec) || 0)));

  const prevFocusSec = Math.max(0, Math.floor(Number(prevTimers?.focusRegenSec) || 0));
  const prevStressSec = Math.max(0, Math.floor(Number(prevTimers?.stressReliefSec) || 0));
  const prevFuturesSec = Math.max(0, Math.floor(Number(prevTimers?.futuresDrainSec) || 0));

  let nextFocus = clampedFocus;
  let focusRegenSec = prevFocusSec;
  if (nextFocus < focusCap && safeElapsed > 0) {
    const totalFocusSec = prevFocusSec + safeElapsed;
    const ticks = Math.floor(totalFocusSec / focusRegenIntervalSec);
    if (ticks > 0) {
      nextFocus = Math.min(focusCap, Math.round(nextFocus + ticks * focusRegenStep));
    }
    focusRegenSec = nextFocus < focusCap ? totalFocusSec % focusRegenIntervalSec : 0;
  } else if (nextFocus >= focusCap) {
    focusRegenSec = 0;
  }

  let nextStress = clampedStress;
  let stressReliefSec = prevStressSec;
  if (nextStress < stressCap && safeElapsed > 0) {
    const totalStressSec = prevStressSec + safeElapsed;
    const ticks = Math.floor(totalStressSec / stressReliefIntervalSec);
    if (ticks > 0) {
      nextStress = Math.min(stressCap, Math.round(nextStress + ticks * stressReliefStep));
    }
    stressReliefSec = nextStress < stressCap ? totalStressSec % stressReliefIntervalSec : 0;
  } else if (nextStress >= stressCap) {
    stressReliefSec = 0;
  }

  return {
    focus: nextFocus,
    stress: nextStress,
    focusGained: Math.round(nextFocus - clampedFocus),
    stressRelieved: Math.round(nextStress - clampedStress),
    timers: {
      focusRegenSec,
      stressReliefSec,
      futuresDrainSec: prevFuturesSec,
    },
  };
}

/**
 * Dynamic news analysis fee scaled to player net worth so early-game players
 * can profitably learn & trade news waves ($3 -> $5 -> $10 -> $15 cap).
 */
export function getNewsAnalysisCost(netWorthUsd: number): number {
  const nw = Math.max(0, Number(netWorthUsd) || 0);
  if (nw < 250) return 3;
  if (nw < 600) return 5;
  if (nw < 1500) return 10;
  return BALANCE.news.analysisCost;
}

/**
 * Scales daily quest/contract cash rewards by housing tier to smooth
 * the mid-game progression bridge between early side jobs and high-tier assets.
 */
export const DAILY_QUEST_HOUSING_MULT: Record<string, number> = {
  home_box: 1.0,
  home_basement: 1.2,
  home_dorm: 1.45,
  home_pod: 1.75,
  home_studio: 2.15,
  home_loft: 2.6,
  home_villa: 3.1,
  home_penthouse: 3.6,
};

export function getDailyQuestHousingMult(housingId?: string): number {
  if (!housingId) return 1;
  return DAILY_QUEST_HOUSING_MULT[housingId] ?? 1;
}

/**
 * Scales max stake caps for Options, Launchpad Listings, and Copy Trading
 * by housing tier so late-game players can deploy meaningful capital.
 */
export const HOUSING_STAKE_CAP_MULT: Record<string, number> = {
  home_box: 1.0,
  home_basement: 1.25,
  home_dorm: 1.5,
  home_pod: 2.0,
  home_studio: 2.75,
  home_loft: 4.0,
  home_villa: 5.5,
  home_penthouse: 8.0,
};

export function getHousingStakeCapMult(housingId?: string): number {
  if (!housingId) return 1;
  return HOUSING_STAKE_CAP_MULT[housingId] ?? 1;
}
