import { INITIAL_COINS } from '../data/gameData';
import type { Coin, CoinId, GameState, StakingPosition, StakingTermId } from '../types/game';

export interface StakingTermDef {
  id: StakingTermId;
  lockHours: number;
  lockMs: number;
  unbondingHours: number;
  unbondingMs: number;
  harvestCapHours: number;
  harvestCapMs: number;
  aprMult: number;
  earlyPenaltyRate: number;
  ruTitle: string;
  enTitle: string;
  ruShort: string;
  enShort: string;
}

export const STAKING_TERMS: readonly StakingTermDef[] = [
  {
    id: 'flex',
    lockHours: 0,
    lockMs: 0,
    unbondingHours: 0,
    unbondingMs: 0,
    harvestCapHours: 24,
    harvestCapMs: 24 * 3_600_000,
    aprMult: 1.0,
    earlyPenaltyRate: 0,
    ruTitle: 'Гибкий пул',
    enTitle: 'Flexible',
    ruShort: 'Без лока',
    enShort: 'No lock',
  },
  {
    id: 'lock_24h',
    lockHours: 24,
    lockMs: 24 * 3_600_000,
    unbondingHours: 1,
    unbondingMs: 3_600_000,
    harvestCapHours: 24,
    harvestCapMs: 24 * 3_600_000,
    aprMult: 1.4,
    earlyPenaltyRate: 0.02,
    ruTitle: 'Срочный 24ч',
    enTitle: '24h Lock',
    ruShort: '24ч',
    enShort: '24h',
  },
  {
    id: 'lock_72h',
    lockHours: 72,
    lockMs: 72 * 3_600_000,
    unbondingHours: 3,
    unbondingMs: 3 * 3_600_000,
    harvestCapHours: 36,
    harvestCapMs: 36 * 3_600_000,
    aprMult: 1.85,
    earlyPenaltyRate: 0.04,
    ruTitle: 'Про-пул 72ч',
    enTitle: '72h Pro Lock',
    ruShort: '72ч',
    enShort: '72h',
  },
] as const;

export const STAKING_TERM_MAP = new Map<StakingTermId, StakingTermDef>(
  STAKING_TERMS.map((t) => [t.id, t])
);

export const VALID_STAKING_TERM_IDS = new Set<string>(STAKING_TERMS.map((t) => t.id));

const BLUE_CHIPS = new Set<CoinId>(['BTC', 'ETH', 'BNB', 'LTC', 'TRX']);
const HIGH_VOL_MEMES = new Set<CoinId>(['PEPE', 'DOGE', 'SHIB', 'WIF']);

/** Hard safety ceilings used by both UI and server anti-cheat verification. */
export const STAKING_LIMITS = {
  openFocusCost: 4,
  minStakeUsd: 5,
  maxActivePositionsCap: 5,
  maxHistoryEntries: 20,
  /** Game-ready maximum daily yield % (with 72h lock + hot pool + max streak + max clan bonus). */
  maxSafeDailyPct: 6.0,
  /** Annualized equivalent stored in `aprPct` for backwards compatibility with older saves. */
  maxSafeAprPct: 2190,
  /** Max allowed annualized rate increase when refreshing/compounding an existing position (~1.5%/day). */
  maxAprRefreshDeltaPct: 550,
  maxStreakBonusDays: 7,
  /** Daily yield bonus per consecutive claim day (+0.05%/day, max +0.35%/day). */
  streakBonusPerDayPct: 0.05,
  /** Max daily yield bonus from clan upgrades (+0.40%/day). */
  maxClanBonusPct: 0.4,
  poolEpochMs: 6 * 3_600_000,
  /** Base hourly cap safety multiplier for anti-cheat clock skew */
  antiCheatClockSkewMs: 10 * 60_000,
  msPerYear: 365 * 24 * 3_600_000,
} as const;

export function aprPctToDailyPct(aprPct: number): number {
  const safe = Number(aprPct);
  if (!Number.isFinite(safe) || safe <= 0) return 0;
  return Number((safe / 365).toFixed(2));
}

/** Base daily yield (% per real day) for each coin risk tier before term/pool/streak modifiers. */
export function getCoinBaseStakingDailyPct(coinId: CoinId): number {
  if (BLUE_CHIPS.has(coinId)) return 0.8;
  if (HIGH_VOL_MEMES.has(coinId)) return 2.4;
  return 1.5;
}

/** Annualized equivalent of base coin rate (kept for compatibility). */
export function getCoinBaseStakingAprPct(coinId: CoinId): number {
  return Number((getCoinBaseStakingDailyPct(coinId) * 365).toFixed(1));
}

export function getCoinRiskTier(coinId: CoinId): 'low' | 'mid' | 'high' {
  if (BLUE_CHIPS.has(coinId)) return 'low';
  if (HIGH_VOL_MEMES.has(coinId)) return 'high';
  return 'mid';
}

function hashEpoch(epoch: number, key: string): number {
  let h = (epoch ^ 0x811c9dc5) >>> 0;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  return (h ^ (h >>> 13)) >>> 0;
}

/**
 * Deterministic 6-hour pool demand modifier (-0.25% to +0.45% per day).
 * Encourages rotating attention to "hot" under-subscribed pools rather than
 * parking everything once forever.
 */
export function getPoolDynamicDeltaPct(coinId: CoinId, nowMs = Date.now()): {
  deltaPct: number;
  isHot: boolean;
  epochEndsAtMs: number;
  secLeft: number;
} {
  const safeNow = Math.max(0, Number.isFinite(nowMs) ? nowMs : Date.now());
  const epoch = Math.floor(safeNow / STAKING_LIMITS.poolEpochMs);
  const epochEndsAtMs = (epoch + 1) * STAKING_LIMITS.poolEpochMs;
  const secLeft = Math.max(0, Math.ceil((epochEndsAtMs - safeNow) / 1000));
  const roll = (hashEpoch(epoch, coinId) % 1000) / 1000; // 0..0.999
  const rawDelta = -0.25 + roll * 0.7; // -0.25 .. +0.45% / day
  const deltaPct = Number(rawDelta.toFixed(2));
  return {
    deltaPct,
    isHot: deltaPct >= 0.2,
    epochEndsAtMs,
    secLeft,
  };
}

export function getStakingMaxSlots(housingId?: string): number {
  switch (housingId) {
    case 'home_penthouse':
    case 'home_villa':
      return 5;
    case 'home_loft':
    case 'home_studio':
      return 4;
    case 'home_pod':
    case 'home_dorm':
      return 3;
    default:
      return 2;
  }
}

export function getStakingMaxTotalUsd(housingId?: string): number {
  switch (housingId) {
    case 'home_penthouse':
      return 2_500_000;
    case 'home_villa':
      return 750_000;
    case 'home_loft':
      return 250_000;
    case 'home_studio':
      return 85_000;
    case 'home_pod':
      return 30_000;
    case 'home_dorm':
      return 12_000;
    case 'home_basement':
      return 4_500;
    default:
      return 1_800;
  }
}

export function getStakingStreakBonusPct(stakingStreak?: number): number {
  const days = Math.max(0, Math.min(STAKING_LIMITS.maxStreakBonusDays, Math.floor(Number(stakingStreak) || 0)));
  return Number((days * STAKING_LIMITS.streakBonusPerDayPct).toFixed(2));
}

export function getEffectiveStakingAprPct(
  coinId: CoinId,
  termId: StakingTermId,
  opts?: {
    nowMs?: number;
    stakingStreak?: number;
    hasClan?: boolean;
    clanUpgrades?: Record<string, boolean>;
  }
): {
  /** Annualized percentage stored in StakingPosition.aprPct (`dailyPct * 365`). */
  aprPct: number;
  /** Player-facing daily percentage rate (e.g. `1.45` = `1.45% / day`). */
  dailyPct: number;
  baseDailyPct: number;
  baseAprPct: number;
  termMult: number;
  poolDeltaPct: number;
  streakBonusPct: number;
  clanBonusPct: number;
  isHot: boolean;
  epochSecLeft: number;
} {
  const term = STAKING_TERM_MAP.get(termId) ?? STAKING_TERMS[0];
  const baseDailyPct = getCoinBaseStakingDailyPct(coinId);
  const pool = getPoolDynamicDeltaPct(coinId, opts?.nowMs);
  const streakBonusPct = getStakingStreakBonusPct(opts?.stakingStreak);
  let clanBonusPct = 0;
  if (opts?.hasClan) {
    const cu = opts.clanUpgrades || {};
    if (cu.clan_citadel) clanBonusPct += 0.2;
    if (cu.clan_trade_4) clanBonusPct += 0.1;
    if (cu.clan_job_5) clanBonusPct += 0.1;
    clanBonusPct = Math.min(STAKING_LIMITS.maxClanBonusPct, Number(clanBonusPct.toFixed(2)));
  }

  const rawDaily = (baseDailyPct + pool.deltaPct) * term.aprMult + streakBonusPct + clanBonusPct;
  const dailyPct = Math.max(
    0.3,
    Math.min(STAKING_LIMITS.maxSafeDailyPct, Number(rawDaily.toFixed(2)))
  );
  const aprPct = Math.max(
    1,
    Math.min(STAKING_LIMITS.maxSafeAprPct, Number((dailyPct * 365).toFixed(1)))
  );
  return {
    aprPct,
    dailyPct,
    baseDailyPct,
    baseAprPct: Number((baseDailyPct * 365).toFixed(1)),
    termMult: term.aprMult,
    poolDeltaPct: pool.deltaPct,
    streakBonusPct,
    clanBonusPct,
    isHot: pool.isHot,
    epochSecLeft: pool.secLeft,
  };
}

export interface StakingAccrualInfo {
  elapsedMs: number;
  cappedElapsedMs: number;
  harvestCapMs: number;
  fillPct: number;
  isCapReached: boolean;
  isLocked: boolean;
  lockRemainingMs: number;
  isUnbonding: boolean;
  isUnbondingReady: boolean;
  unbondingRemainingMs: number;
  accruedQty: number;
  accruedUsd: number;
  principalUsd: number;
  entryUsd: number;
  pricePnlUsd: number;
  totalValueUsd: number;
  earlyPenaltyQty: number;
  earlyPenaltyUsd: number;
  netUnstakePrincipalQty: number;
  /** Daily reward coins at current APR (for clear previews) */
  estDailyQty: number;
  estDailyUsd: number;
}

export function getStakingAccrual(
  pos: StakingPosition,
  currentPrice: number,
  nowMs = Date.now()
): StakingAccrualInfo {
  const term = STAKING_TERM_MAP.get(pos.termId) ?? STAKING_TERMS[0];
  const safeNow = Math.max(0, Number.isFinite(nowMs) ? nowMs : Date.now());
  const safePrice = Number.isFinite(currentPrice) && currentPrice > 0 ? currentPrice : Math.max(0, pos.entryPrice);
  const safeQty = Math.max(0, Number(pos.principalQty) || 0);
  const safeApr = Math.max(0, Math.min(STAKING_LIMITS.maxSafeAprPct, Number(pos.aprPct) || 0));

  const unbondEnd = Number(pos.unbondingEndsAtMs);
  const isUnbonding = Number.isFinite(unbondEnd) && unbondEnd > 0;
  const unbondingRemainingMs = isUnbonding ? Math.max(0, unbondEnd - safeNow) : 0;
  const isUnbondingReady = isUnbonding && unbondingRemainingMs <= 0;

  const elapsedMs = isUnbonding ? 0 : Math.max(0, safeNow - Math.max(0, Number(pos.lastClaimAtMs) || 0));
  const cappedElapsedMs = Math.min(elapsedMs, term.harvestCapMs);
  const fillPct = isUnbonding
    ? term.unbondingMs > 0
      ? Math.min(100, Math.max(0, Math.round(((term.unbondingMs - unbondingRemainingMs) / term.unbondingMs) * 100)))
      : 100
    : term.harvestCapMs > 0
      ? Math.min(100, Math.round((cappedElapsedMs / term.harvestCapMs) * 100))
      : 100;
  const isCapReached = !isUnbonding && elapsedMs >= term.harvestCapMs;

  const lockRemainingMs = isUnbonding ? 0 : Math.max(0, (Number(pos.unlockAtMs) || 0) - safeNow);
  const isLocked = !isUnbonding && term.lockMs > 0 && lockRemainingMs > 0;

  // Reward accrues continuously in coin units up to the pool harvest cap; stops at 0% during unbonding
  const rawAccruedQty = isUnbonding
    ? 0
    : safeQty * (safeApr / 100) * (cappedElapsedMs / STAKING_LIMITS.msPerYear);
  const accruedQty = Number(Math.max(0, rawAccruedQty).toFixed(8));
  const accruedUsd = Number((accruedQty * safePrice).toFixed(2));

  const principalUsd = Number((safeQty * safePrice).toFixed(2));
  const entryUsd = Number((safeQty * Math.max(0, Number(pos.entryPrice) || safePrice)).toFixed(2));
  const pricePnlUsd = Number((principalUsd - entryUsd).toFixed(2));
  const totalValueUsd = Number((principalUsd + accruedUsd).toFixed(2));

  const penaltyApplies = isLocked || (isUnbonding && !isUnbondingReady);
  const earlyPenaltyQty = penaltyApplies ? Number((safeQty * term.earlyPenaltyRate).toFixed(8)) : 0;
  const earlyPenaltyUsd = Number((earlyPenaltyQty * safePrice).toFixed(2));
  const netUnstakePrincipalQty = Number(Math.max(0, safeQty - earlyPenaltyQty).toFixed(6));

  const estDailyQty = isUnbonding ? 0 : Number((safeQty * (safeApr / 100) * (1 / 365)).toFixed(8));
  const estDailyUsd = isUnbonding ? 0 : Number((estDailyQty * safePrice).toFixed(2));

  return {
    elapsedMs,
    cappedElapsedMs,
    harvestCapMs: term.harvestCapMs,
    fillPct,
    isCapReached,
    isLocked,
    lockRemainingMs,
    isUnbonding,
    isUnbondingReady,
    unbondingRemainingMs,
    accruedQty,
    accruedUsd,
    principalUsd,
    entryUsd,
    pricePnlUsd,
    totalValueUsd,
    earlyPenaltyQty,
    earlyPenaltyUsd,
    netUnstakePrincipalQty,
    estDailyQty,
    estDailyUsd,
  };
}

/**
 * Total live USD value of all active staking positions (principal + accrued rewards).
 * Used in `getGrossAssets` so locking coins never artificially drops net worth
 * and price swings on staked coins remain accurately reflected.
 */
export function getStakingPositionsValueUsd(
  positions: StakingPosition[] | undefined,
  coins: Array<{ id: CoinId; price: number }>,
  nowMs = Date.now()
): number {
  if (!Array.isArray(positions) || positions.length === 0) return 0;
  const priceMap = new Map<CoinId, number>();
  for (const c of coins) priceMap.set(c.id, c.price);
  for (const base of INITIAL_COINS) {
    if (!priceMap.has(base.id)) priceMap.set(base.id, base.price);
  }
  let total = 0;
  for (const pos of positions) {
    if (!pos || pos.principalQty <= 0) continue;
    const price = priceMap.get(pos.coinId) ?? pos.entryPrice ?? 0;
    if (price <= 0) continue;
    const acc = getStakingAccrual(pos, price, nowMs);
    total += acc.totalValueUsd;
  }
  return Number(total.toFixed(2));
}

export function hasStakingActionableBadge(
  positions: StakingPosition[] | undefined,
  nowMs = Date.now()
): boolean {
  if (!Array.isArray(positions) || positions.length === 0) return false;
  return positions.some((pos) => {
    const term = STAKING_TERM_MAP.get(pos.termId) ?? STAKING_TERMS[0];
    const unbondEnd = Number(pos.unbondingEndsAtMs);
    if (Number.isFinite(unbondEnd) && unbondEnd > 0) {
      return nowMs >= unbondEnd;
    }
    const elapsed = Math.max(0, nowMs - pos.lastClaimAtMs);
    const unlocked = term.lockMs > 0 && nowMs >= pos.unlockAtMs;
    return elapsed >= term.harvestCapMs || unlocked;
  });
}

export function formatStakingDuration(ms: number, en: boolean): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  if (totalSec <= 0) return en ? 'Ready' : 'Готово';
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  if (h >= 24) {
    const d = Math.floor(h / 24);
    const remH = h % 24;
    return en ? `${d}d ${remH}h` : `${d}д ${remH}ч`;
  }
  if (h > 0) {
    return en ? `${h}h ${m}m` : `${h}ч ${m}м`;
  }
  if (m > 0) {
    return en ? `${m}m` : `${m}м`;
  }
  return en ? `${totalSec}s` : `${totalSec}с`;
}

export function sanitizeStakingPositions(
  raw: unknown,
  validCoinIds: Set<string>,
  nowMs = Date.now()
): StakingPosition[] {
  if (!Array.isArray(raw)) return [];
  const out: StakingPosition[] = [];
  for (const item of raw.slice(0, STAKING_LIMITS.maxActivePositionsCap)) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const rec = item as Partial<StakingPosition>;
    const coinId = String(rec.coinId || '');
    const termId = String(rec.termId || '');
    if (!validCoinIds.has(coinId) || !VALID_STAKING_TERM_IDS.has(termId)) continue;
    const principalQty = Number(rec.principalQty);
    const entryPrice = Number(rec.entryPrice);
    const aprPct = Number(rec.aprPct);
    const startedAtMs = Number(rec.startedAtMs);
    const unlockAtMs = Number(rec.unlockAtMs);
    const lastClaimAtMs = Number(rec.lastClaimAtMs);
    if (
      !Number.isFinite(principalQty) ||
      principalQty <= 0 ||
      principalQty > 1_000_000_000 ||
      !Number.isFinite(entryPrice) ||
      entryPrice <= 0 ||
      !Number.isFinite(aprPct) ||
      aprPct < 1 ||
      aprPct > STAKING_LIMITS.maxSafeAprPct
    ) {
      continue;
    }
    const safeStart =
      Number.isFinite(startedAtMs) && startedAtMs > 0
        ? Math.min(Math.floor(startedAtMs), nowMs + STAKING_LIMITS.antiCheatClockSkewMs)
        : nowMs;
    const term = STAKING_TERM_MAP.get(termId as StakingTermId) ?? STAKING_TERMS[0];
    const minUnlock = safeStart + term.lockMs;
    const safeUnlock =
      Number.isFinite(unlockAtMs) && unlockAtMs >= minUnlock
        ? Math.min(Math.floor(unlockAtMs), safeStart + term.lockMs + STAKING_LIMITS.antiCheatClockSkewMs)
        : minUnlock;
    const safeLastClaim =
      Number.isFinite(lastClaimAtMs) && lastClaimAtMs >= safeStart
        ? Math.min(Math.floor(lastClaimAtMs), nowMs + STAKING_LIMITS.antiCheatClockSkewMs)
        : safeStart;
    const totalClaimed = Number(rec.totalRewardClaimedQty);
    const rawUnbond = Number(rec.unbondingEndsAtMs);
    const hasUnbond =
      term.unbondingMs > 0 &&
      Number.isFinite(rawUnbond) &&
      rawUnbond >= safeUnlock + term.unbondingMs - STAKING_LIMITS.antiCheatClockSkewMs;
    const safeUnbond = hasUnbond
      ? Math.floor(Math.min(rawUnbond, nowMs + term.unbondingMs + STAKING_LIMITS.antiCheatClockSkewMs))
      : undefined;
    out.push({
      id: typeof rec.id === 'string' && rec.id.trim() ? rec.id.trim().slice(0, 64) : `stk_${safeStart}_${out.length}`,
      coinId: coinId as CoinId,
      termId: termId as StakingTermId,
      principalQty: Number(principalQty.toFixed(6)),
      entryPrice: Number(entryPrice.toFixed(8)),
      aprPct: Number(aprPct.toFixed(1)),
      startedAtMs: safeStart,
      unlockAtMs: safeUnlock,
      lastClaimAtMs: safeLastClaim,
      totalRewardClaimedQty: Number.isFinite(totalClaimed) && totalClaimed > 0 ? Number(totalClaimed.toFixed(8)) : 0,
      ...(safeUnbond ? { unbondingEndsAtMs: safeUnbond } : {}),
    });
  }
  return out;
}

export function getTotalStakedUsdForState(
  state: Pick<GameState, 'stakingPositions'>,
  coins: Coin[],
  nowMs = Date.now()
): number {
  return getStakingPositionsValueUsd(state.stakingPositions, coins, nowMs);
}
