import {
  BANK_LOAN_LIMIT,
  SIDE_JOB_MAX_GROSS_ASSETS,
  SLEEP_DURATION_SEC,
  STARTING_BALANCE,
} from '../data/gameData';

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

/**
 * Single source of truth for economy numbers. Tweak here, the game and the
 * dev economy simulator both read from this object.
 */
export const BALANCE = {
  start: {
    cash: STARTING_BALANCE,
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
  sideJob: {
    maxGrossAssets: SIDE_JOB_MAX_GROSS_ASSETS,
    minFocusCost: 4,
    minPayout: 8,
    courier: { timeCostSec: 12, focusCost: 8, stressGain: 3, payout: 18 } as SideJobBalance,
    promo: { timeCostSec: 22, focusCost: 16, stressGain: 8, payout: 28 } as SideJobBalance,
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
} as const;

export function slotExpectedReturn(): number {
  let prev = 0;
  let ev = 0;
  for (const tier of BALANCE.slots.tiers) {
    ev += (tier.upTo - prev) * tier.mult;
    prev = tier.upTo;
  }
  return ev;
}
