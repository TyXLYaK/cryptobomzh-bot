import {
  BANK_LOAN_LIMIT,
  SIDE_JOB_MAX_GROSS_ASSETS,
  SLEEP_DURATION_SEC,
  STARTING_BALANCE,
} from '../data/gameData';

import type { SideJobId } from '../types/game';

export interface SlotTier {
  /** Cumulative probability: the tier hits when roll < upTo. */
  upTo: number;
  symbols: readonly string[];
  mult: number;
}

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
    spotBuy: 2,
    spotSell: 0,
    limitOrder: 2,
    futuresOpen: 4,
    futuresLev25Extra: 2,
    futuresLev50Extra: 4,
    option30s: 3,
    option60s: 2,
    listingEnter: 5,
    copyStart: 4,
    p2pEscrow: 2,
    p2pRisky: 3,
    p2pOrder: 2,
    casinoSpin: 2,
  },
  spot: {
    baseFeeRate: 0.004,
    minFeeRate: 0.0012,
    minStressReliefUsd: 20,
    sellStressRelief: 2,
  },
  p2p: {
    userOrderFeeRate: 0.015,
    maxPriceDeviation: 0.015,
    maxActiveOrders: 3,
    maxUserOrdersPerDay: 6,
  },
  news: {
    analysisCost: 15,
  },
  bank: {
    loanLimit: BANK_LOAN_LIMIT,
    borrowStress: 4,
    repayStressRelief: 3,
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
    futuresDrainFocus: 5,
    futuresDrainStress: 3,
    futuresZeroWarningSec: 10,
  },
  sideJob: {
    maxGrossAssets: SIDE_JOB_MAX_GROSS_ASSETS,
    minFocusCost: 4,
    minPayout: 8,
    dogwalk: { timeCostSec: 8, focusCost: 5, stressGain: 1, payout: 11 } as SideJobBalance,
    courier: { timeCostSec: 12, focusCost: 8, stressGain: 3, payout: 18 } as SideJobBalance,
    barista: { timeCostSec: 16, focusCost: 11, stressGain: 5, payout: 23 } as SideJobBalance,
    promo: { timeCostSec: 22, focusCost: 16, stressGain: 8, payout: 29 } as SideJobBalance,
    loader: { timeCostSec: 28, focusCost: 21, stressGain: 11, payout: 39 } as SideJobBalance,
    qa_test: { timeCostSec: 35, focusCost: 25, stressGain: 14, payout: 49 } as SideJobBalance,
  },
  slots: {
    minBet: 10,
    maxBet: 100,
    defaultBet: 25,
    spinDurationMs: 1450,
    reelTickMs: 110,
    minLossStress: 2,
    winStressRelief: 3,
    bigWinStressRelief: 5,
    bigWinMult: 6,
    /**
     * Expected return per bet, summing to ~0.87 (see tiers):
     * 1.5% * 10 + 3.5% * 6 + 6% * 4 + 10.8% * 2.5 = 0.87
     */
    tiers: [
      { upTo: 0.015, symbols: ['💎'], mult: 10 },
      { upTo: 0.05, symbols: ['🚀'], mult: 6 },
      { upTo: 0.11, symbols: ['🍀'], mult: 4 },
      { upTo: 0.218, symbols: ['🔔', '🍋', '🍒'], mult: 2.5 },
    ] as SlotTier[],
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
  },
  options: {
    minStake: 10,
    maxStakeCap: 250,
    maxNetWorthShare: 0.25,
    payout30s: 1.85,
    payout60s: 1.88,
    whaleSpreadPenalty: 0.13,
    entryStress30s: 3,
    entryStress60s: 2,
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
  mines: {
    gridSize: 25,
    minBet: 10,
    maxBet: 100,
    defaultBet: 25,
    validMinesCounts: [4, 6, 10] as const,
    defaultMinesCount: 4,
    rtp: 0.87,
    minLossStress: 2,
    winStressRelief: 3,
    bigWinStressRelief: 5,
    bigWinMult: 4,
  },
  dice: {
    minBet: 10,
    maxBet: 100,
    defaultBet: 25,
    faces: [1, 2, 3, 4, 5, 6] as const,
    minFaces: 1,
    maxFaces: 5,
    defaultFaces: [4, 5, 6] as const,
    rollDurationMs: 900,
    rtp: 0.87,
    minLossStress: 2,
    winStressRelief: 2,
    bigWinStressRelief: 4,
    bigWinMult: 4,
  },
  wheel: {
    minBet: 10,
    maxBet: 100,
    defaultBet: 25,
    spinDurationMs: 2600,
    rtp: 0.87,
    minLossStress: 2,
    winStressRelief: 3,
    bigWinStressRelief: 5,
    bigWinMult: 5.8,
    sectors: [
      { id: 'bull' as const, count: 10, mult: 1.74, color: '#10b981', ruLabel: 'Бык', enLabel: 'Bull' },
      { id: 'pump' as const, count: 6, mult: 2.9, color: '#38bdf8', ruLabel: 'Памп', enLabel: 'Pump' },
      { id: 'whale' as const, count: 3, mult: 5.8, color: '#a855f7', ruLabel: 'Кит', enLabel: 'Whale' },
      { id: 'moon' as const, count: 1, mult: 17.4, color: '#f59e0b', ruLabel: 'Луна', enLabel: 'Moon' },
    ],
  },
} as const;

export const WHEEL_SEGMENTS = [
  'moon',
  'bull',
  'pump',
  'bull',
  'whale',
  'bull',
  'pump',
  'bull',
  'pump',
  'bull',
  'whale',
  'bull',
  'pump',
  'bull',
  'pump',
  'bull',
  'whale',
  'bull',
  'pump',
  'bull',
] as const;

export function slotExpectedReturn(): number {
  let prev = 0;
  let ev = 0;
  for (const tier of BALANCE.slots.tiers) {
    ev += (tier.upTo - prev) * tier.mult;
    prev = tier.upTo;
  }
  return ev;
}

export function calcMinesMultiplier(revealedCount: number, minesCount: number): number {
  const safeRevealed = Math.max(0, Math.floor(revealedCount));
  if (safeRevealed <= 0) return 1;
  const total = BALANCE.mines.gridSize;
  const mines = Math.max(1, Math.min(total - 1, Math.floor(minesCount)));
  if (safeRevealed > total - mines) return 1;
  let survivalProb = 1;
  for (let i = 0; i < safeRevealed; i++) {
    survivalProb *= (total - mines - i) / (total - i);
  }
  return Number((BALANCE.mines.rtp / survivalProb).toFixed(2));
}

export function calcDiceMultiplier(selectedCount: number): number {
  const clamped = Math.max(
    BALANCE.dice.minFaces,
    Math.min(BALANCE.dice.maxFaces, Math.round(selectedCount))
  );
  return Number(((BALANCE.dice.rtp * BALANCE.dice.faces.length) / clamped).toFixed(2));
}

export function wheelExpectedReturn(sectorId: (typeof WHEEL_SEGMENTS)[number]): number {
  const sec = BALANCE.wheel.sectors.find((s) => s.id === sectorId);
  if (!sec) return 0;
  return (sec.count / WHEEL_SEGMENTS.length) * sec.mult;
}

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

export function stepPassiveFocusStress(
  focus: number,
  stress: number,
  hasFuturesPos: boolean,
  prevTimers: PassiveTimers,
  maxFocus = 100,
  maxStress = 100,
  rates?: PassiveRecoveryRates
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

  // Open futures drain: -5⚡ focus & +3🧠 stress every 20s
  let futuresDrainSec = 0;
  if (hasFuturesPos) {
    futuresDrainSec = prevTimers.futuresDrainSec + 1;
    if (futuresDrainSec >= cfg.futuresDrainSec) {
      futuresDrainSec = 0;
      const drainedFocus = Math.max(0, Math.round(nextFocus - cfg.futuresDrainFocus));
      const gainedStress = Math.min(stressCap, Math.round(nextStress + cfg.futuresDrainStress));
      if (drainedFocus !== nextFocus || gainedStress !== nextStress) changed = true;
      nextFocus = drainedFocus;
      nextStress = gainedStress;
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

  // Passive Stress relief: baseline -1🧠 every 3 minutes (180s), accelerated by upgrades/clan/boosts
  let stressReliefSec = 0;
  if (nextStress > 0) {
    stressReliefSec = prevTimers.stressReliefSec + 1;
    if (stressReliefSec >= stressReliefIntervalSec) {
      stressReliefSec = 0;
      const relievedStress = Math.max(0, Math.round(nextStress - stressReliefStep));
      if (relievedStress !== nextStress) changed = true;
      nextStress = relievedStress;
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
    stressReliefSecLeft: nextStress > 0 ? Math.max(1, stressReliefIntervalSec - stressReliefSec) : 0,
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
 * Applies passive energy and stress recovery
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
  const clampedStress = Math.max(0, Math.min(stressCap, Number.isFinite(stress) ? Math.round(stress) : 0));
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
  if (nextStress > 0 && safeElapsed > 0) {
    const totalStressSec = prevStressSec + safeElapsed;
    const ticks = Math.floor(totalStressSec / stressReliefIntervalSec);
    if (ticks > 0) {
      nextStress = Math.max(0, Math.round(nextStress - ticks * stressReliefStep));
    }
    stressReliefSec = nextStress > 0 ? totalStressSec % stressReliefIntervalSec : 0;
  } else if (nextStress <= 0) {
    stressReliefSec = 0;
  }

  return {
    focus: nextFocus,
    stress: nextStress,
    focusGained: Math.round(nextFocus - clampedFocus),
    stressRelieved: Math.round(clampedStress - nextStress),
    timers: {
      focusRegenSec,
      stressReliefSec,
      futuresDrainSec: prevFuturesSec,
    },
  };
}

