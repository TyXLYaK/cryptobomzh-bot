import type { CoinId, TradingChallengeState } from '../types/game';
import { getDailyQuestHousingMult } from './balance';

export const TRADING_CHALLENGE_WINDOW_MS = 15 * 60 * 1000;

const CHALLENGE_POOL: ReadonlyArray<{ coinId: CoinId; targetRoiPct: number }> = [
  { coinId: 'SOL', targetRoiPct: 2.0 },
  { coinId: 'TON', targetRoiPct: 1.8 },
  { coinId: 'PEPE', targetRoiPct: 2.8 },
  { coinId: 'ETH', targetRoiPct: 1.5 },
  { coinId: 'DOGE', targetRoiPct: 2.5 },
  { coinId: 'SUI', targetRoiPct: 2.2 },
  { coinId: 'BTC', targetRoiPct: 1.2 },
  { coinId: 'WIF', targetRoiPct: 2.8 },
  { coinId: 'AVAX', targetRoiPct: 2.0 },
  { coinId: 'BNB', targetRoiPct: 1.5 },
];

export interface TradingChallengeWindow {
  slotId: number;
  coinId: CoinId;
  targetRoiPct: number;
  startsAtMs: number;
  endsAtMs: number;
  secLeft: number;
}

export function getTradingChallengeWindow(nowMs = Date.now()): TradingChallengeWindow {
  const safeNow = Number.isFinite(nowMs) ? nowMs : Date.now();
  const slotId = Math.floor(safeNow / TRADING_CHALLENGE_WINDOW_MS);
  const startsAtMs = slotId * TRADING_CHALLENGE_WINDOW_MS;
  const endsAtMs = startsAtMs + TRADING_CHALLENGE_WINDOW_MS;
  const secLeft = Math.max(0, Math.ceil((endsAtMs - safeNow) / 1000));
  const hash = Math.abs(Math.imul(slotId ^ 0x5bd1e995, 2654435761)) >>> 0;
  const pick = CHALLENGE_POOL[hash % CHALLENGE_POOL.length] || CHALLENGE_POOL[0];
  return {
    slotId,
    coinId: pick.coinId,
    targetRoiPct: pick.targetRoiPct,
    startsAtMs,
    endsAtMs,
    secLeft,
  };
}

export function getTradingChallengeReward(housingId?: string): {
  cash: number;
  vaultEnergy: number;
  liquidationShields: number;
  seasonPts: number;
} {
  const mult = getDailyQuestHousingMult(housingId);
  return {
    cash: Math.round(90 * mult),
    vaultEnergy: 10,
    liquidationShields: 1,
    seasonPts: 25,
  };
}

export function getTradingChallengeProgress(
  challenge: TradingChallengeState | null | undefined,
  currentNetWorth: number,
  nowMs = Date.now()
): {
  window: TradingChallengeWindow;
  isJoined: boolean;
  liveRoiPct: number;
  effectiveRoiPct: number;
  canClaim: boolean;
  claimed: boolean;
} {
  const window = getTradingChallengeWindow(nowMs);
  if (!challenge || challenge.slotId !== window.slotId) {
    return {
      window,
      isJoined: false,
      liveRoiPct: 0,
      effectiveRoiPct: 0,
      canClaim: false,
      claimed: false,
    };
  }
  const baseNw = Math.max(50, Number(challenge.startNetWorth) || 100);
  const excludedCash = Math.max(0, Number(challenge.excludedCashDelta) || 0);
  const adjustedNw = currentNetWorth - excludedCash;
  const liveRoiPct = Number((((adjustedNw - baseNw) / baseNw) * 100).toFixed(2));
  const effectiveRoiPct = Math.max(liveRoiPct, Number(challenge.bestRoiPct) || 0);
  const canClaim =
    !challenge.claimed &&
    challenge.tradesOnCoin >= 1 &&
    effectiveRoiPct >= challenge.targetRoiPct;

  return {
    window,
    isJoined: true,
    liveRoiPct,
    effectiveRoiPct,
    canClaim,
    claimed: challenge.claimed,
  };
}
