export type P2PTrustTierId = 'newbie' | 'elite' | 'trusted' | 'standard' | 'shaky' | 'scammer';

export interface P2PTrustSummary {
  /** Public seasonal trust rating 0..100 once ratedDeals >= minDealsForRating (or null while in probation). */
  ratingPct: number | null;
  /** Number of seasonal deals counted toward trust (completed + faulted timeouts/scams). */
  ratedDeals: number;
  /** Server-verified seasonal scam strikes (caught fake payment or confirmed scam). */
  scamStrikes: number;
  /** Completed/opened player P2P deals today (UTC). */
  dealsToday: number;
  /** Seasonal reliability percentage (completed / counted deals, 0..100). */
  completionPct?: number | null;
  /** Average response time on the player's own turn in seconds. */
  avgResponseSec?: number | null;
  /** Speed score mapped from avgResponseSec (0..100). */
  speedPct?: number | null;
  /** Current season number this trust snapshot belongs to. */
  seasonNumber?: number;
  /** Rating at the end of the previous season (if >=75%, preserves $1,200 limit during new-season probation). */
  prevSeasonRatingPct?: number | null;
  /** Cosmetic positive review counter (does not affect rating or buffs). */
  likesCount?: number;
  /** Cosmetic negative review counter (does not affect rating or buffs). */
  dislikesCount?: number;
  /** Inactivity minutes before open orders auto-pause (0 = disabled). */
  autoSleepMin?: number;
  /** Manual pause toggle for open P2P orders. */
  manualOffline?: boolean;
}

export interface P2PTrustProfile {
  tier: P2PTrustTierId;
  ruLabel: string;
  enLabel: string;
  icon: string;
  tone: 'emerald' | 'sky' | 'slate' | 'amber' | 'rose';
  maxDealUsd: number;
  maxDealsPerDay: number;
  p2pFeeRate: number;
  /** Game-wide multipliers & modifiers applied on top of status/upgrades. */
  spotFeeMult: number;
  spotSlipAdd: number;
  jobMult: number;
  stressGainMult: number;
  optionPayoutDelta: number;
  bankLoanMult: number;
  maxLeverageCap: number;
  isProbation: boolean;
  isDebuffed: boolean;
  isBuffed: boolean;
}

export const P2P_AUTO_SLEEP_PRESETS_MIN = [30, 60, 120, 240, 480, 0] as const;

export const P2P_RULES = {
  /** Seasonal deals required to unlock public rating & buffs. */
  minDealsForRating: 5,
  /** Legacy alias kept for compatibility. */
  minReviewsForRating: 5,
  newbieMaxDealUsd: 150,
  newbieMaxDealsPerDay: 4,
  pairCooldownDays: 7,
  /** 2 hours per deal stage (taker payment + maker confirmation). */
  dealWindowSec: 2 * 60 * 60,
  maxOpenOrdersPerPlayer: 3,
  scamStrikePenaltyPct: 15,
  scamFineRate: 0.15,
  minScamFineUsd: 15,
  /** Objective formula weights: 65% reliability + 35% response speed. */
  completionWeight: 0.65,
  speedWeight: 0.35,
  /** Default inactivity auto-sleep for open orders (minutes). */
  defaultAutoSleepMin: 120,
  /** Returning players with >=75% in the prior season keep Standard deal limits during probation. */
  carryoverMinRatingPct: 75,
  /** Maximum allowed P2P order rate deviation from current authoritative market price (±12%). */
  maxRateDeviationPct: 0.12,
} as const;

export function isP2PRateWithinCorridor(
  rate: number,
  marketPrice: number,
  maxDeviationPct: number = P2P_RULES.maxRateDeviationPct
): { ok: boolean; minRate: number; maxRate: number; maxDeviationPct: number } {
  if (!Number.isFinite(rate) || rate <= 0 || !Number.isFinite(marketPrice) || marketPrice <= 0) {
    return { ok: false, minRate: 0, maxRate: 0, maxDeviationPct };
  }
  const precision = marketPrice < 0.01 ? 6 : 4;
  const minRate = Number((marketPrice * (1 - maxDeviationPct)).toFixed(precision));
  const maxRate = Number((marketPrice * (1 + maxDeviationPct)).toFixed(precision));
  // Small epsilon avoids floating-point boundary rejections right on ±12%
  const eps = marketPrice * 0.0005;
  const ok = rate >= minRate - eps && rate <= maxRate + eps;
  return { ok, minRate, maxRate, maxDeviationPct };
}

export const DEFAULT_P2P_TRUST: P2PTrustSummary = {
  ratingPct: null,
  ratedDeals: 0,
  scamStrikes: 0,
  dealsToday: 0,
  completionPct: null,
  avgResponseSec: null,
  speedPct: null,
  seasonNumber: 0,
  prevSeasonRatingPct: null,
  likesCount: 0,
  dislikesCount: 0,
  autoSleepMin: P2P_RULES.defaultAutoSleepMin,
  manualOffline: false,
};

/**
 * Maps average response time (in seconds, on the player's own turn) to a 0..100 speed score.
 * Calibrated for a 2-hour deal window and existing trust tiers (Elite 98-100%, Trusted 90-97%, Standard 75-89%).
 */
export function getP2PSpeedScorePct(avgResponseSec: number): number {
  const sec = Math.max(0, Number(avgResponseSec) || 0);
  if (sec <= 5 * 60) return 100; // <= 5 min
  if (sec <= 15 * 60) return 95; // 5-15 min (100% completion -> 98.3% Elite)
  if (sec <= 30 * 60) return 90; // 15-30 min (100% completion -> 96.5% Trusted)
  if (sec <= 60 * 60) return 80; // 30-60 min (100% completion -> 93.0% Trusted)
  if (sec <= 90 * 60) return 70; // 60-90 min (100% completion -> 89.5% Standard)
  if (sec <= 120 * 60) return 55; // 90-120 min (100% completion -> 84.3% Standard)
  return 40;
}

export function sanitizeP2PAutoSleepMin(raw: unknown): number {
  const n = Math.round(Number(raw));
  if (!Number.isFinite(n) || n < 0) return P2P_RULES.defaultAutoSleepMin;
  if (n === 0) return 0;
  return Math.max(15, Math.min(720, n));
}

export function isP2PMakerSleeping(
  lastActiveMs: number,
  autoSleepMin: number,
  manualOffline: boolean,
  nowMs = Date.now()
): boolean {
  if (manualOffline) return true;
  const mins = sanitizeP2PAutoSleepMin(autoSleepMin);
  if (mins <= 0) return false;
  if (!Number.isFinite(lastActiveMs) || lastActiveMs <= 0) return false;
  return nowMs - lastActiveMs > mins * 60_000;
}

export function formatP2PResponseTime(sec: number | null | undefined, lang: 'ru' | 'en'): string {
  if (sec === null || sec === undefined || !Number.isFinite(sec) || sec < 0) {
    return '—';
  }
  const rounded = Math.round(sec);
  if (rounded < 60) {
    return lang === 'en' ? `${Math.max(1, rounded)}s` : `${Math.max(1, rounded)}с`;
  }
  const mins = Math.round(rounded / 60);
  if (mins < 60) {
    return lang === 'en' ? `${mins}m` : `${mins} мин`;
  }
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  if (lang === 'en') return rem > 0 ? `${hrs}h ${rem}m` : `${hrs}h`;
  return rem > 0 ? `${hrs}ч ${rem}м` : `${hrs}ч`;
}

export interface P2PDealTelemetryRecord {
  makerUserId: number;
  takerUserId: number;
  status: string;
  createdAtMs: number;
  payerMarkedPaidAtMs: number | null;
  settledAtMs: number | null;
  expiredFault?: '' | 'taker' | 'maker' | null;
}

export interface P2PSeasonalTrustCalcResult {
  ratedDeals: number;
  completedDeals: number;
  completionPct: number | null;
  avgResponseSec: number | null;
  speedPct: number | null;
  ratingPct: number | null;
  rawScorePct: number | null;
  scamStrikes: number;
}

/**
 * Objective server-verified seasonal P2P trust calculator:
 * - Zero dependency on manual star/like reviews (prevents review-bombing).
 * - Measures only the player's own turn response time (taker: open->paid; maker: paid->release).
 * - Attributes timeouts strictly to the stalling party (stage 1 -> taker, stage 2 -> maker).
 * - Formula: (Completion% * 0.65 + Speed% * 0.35) - (seasonalScamStrikes * 15%).
 * - Anti-farming: at most 2 completed deals per same counterparty per UTC day count toward trust.
 */
export function calculateSeasonalP2PTrust(
  deals: P2PDealTelemetryRecord[],
  targetUserId: number,
  extraVerifiedScamStrikes = 0
): P2PSeasonalTrustCalcResult {
  const sorted = [...deals].sort((a, b) => a.createdAtMs - b.createdAtMs);
  const pairDayCount = new Map<string, number>();

  let totalCounted = 0;
  let completedDeals = 0;
  let dealScamStrikes = 0;
  const responseSecSamples: number[] = [];

  for (const d of sorted) {
    const isMaker = d.makerUserId === targetUserId;
    const isTaker = d.takerUserId === targetUserId;
    if (!isMaker && !isTaker) continue;

    const st = String(d.status || '');
    const counterpartyId = isMaker ? d.takerUserId : d.makerUserId;
    const dayKey = new Date(d.createdAtMs || 0).toISOString().slice(0, 10);
    const pairKey = `${counterpartyId}:${dayKey}`;

    if (st === 'completed') {
      // Anti-farming: cap completed deals counted per same counterparty at 2/day
      const seenToday = pairDayCount.get(pairKey) || 0;
      if (seenToday >= 2) continue;
      pairDayCount.set(pairKey, seenToday + 1);

      totalCounted += 1;
      completedDeals += 1;

      if (isTaker && d.payerMarkedPaidAtMs && d.createdAtMs) {
        const respSec = Math.max(
          0,
          Math.min(P2P_RULES.dealWindowSec, (d.payerMarkedPaidAtMs - d.createdAtMs) / 1000)
        );
        responseSecSamples.push(respSec);
      } else if (isMaker && d.settledAtMs && (d.payerMarkedPaidAtMs || d.createdAtMs)) {
        const startMs = d.payerMarkedPaidAtMs || d.createdAtMs;
        const respSec = Math.max(
          0,
          Math.min(P2P_RULES.dealWindowSec, (d.settledAtMs - startMs) / 1000)
        );
        responseSecSamples.push(respSec);
      }
    } else if (st === 'expired') {
      const fault =
        d.expiredFault === 'maker' || d.expiredFault === 'taker'
          ? d.expiredFault
          : d.payerMarkedPaidAtMs
            ? 'maker'
            : 'taker';
      const isMyFault = (fault === 'taker' && isTaker) || (fault === 'maker' && isMaker);
      if (isMyFault) {
        totalCounted += 1;
      }
    } else if (st === 'disputed_scam_caught' || st === 'completed_scam') {
      if (isTaker) {
        totalCounted += 1;
        dealScamStrikes += 1;
      }
    }
  }

  const scamStrikes = Math.max(Math.floor(Number(extraVerifiedScamStrikes) || 0), dealScamStrikes);

  if (totalCounted === 0) {
    return {
      ratedDeals: 0,
      completedDeals: 0,
      completionPct: null,
      avgResponseSec: null,
      speedPct: null,
      ratingPct: scamStrikes >= 2 ? Math.max(0, 45 - scamStrikes * 10) : null,
      rawScorePct: null,
      scamStrikes,
    };
  }

  const completionPct = Number(((completedDeals / totalCounted) * 100).toFixed(1));
  const avgResponseSec =
    responseSecSamples.length > 0
      ? Math.round(responseSecSamples.reduce((a, b) => a + b, 0) / responseSecSamples.length)
      : null;
  const speedPct = avgResponseSec !== null ? getP2PSpeedScorePct(avgResponseSec) : 0;

  const baseScore =
    completionPct * P2P_RULES.completionWeight + speedPct * P2P_RULES.speedWeight;
  const penalized = Math.max(
    0,
    Math.min(100, baseScore - scamStrikes * P2P_RULES.scamStrikePenaltyPct)
  );
  const rounded = Number(penalized.toFixed(1));

  const unlocked = totalCounted >= P2P_RULES.minDealsForRating || scamStrikes >= 2;
  const finalPct =
    scamStrikes >= 2 ? Math.min(45, rounded) : unlocked ? rounded : null;

  return {
    ratedDeals: totalCounted,
    completedDeals,
    completionPct,
    avgResponseSec,
    speedPct,
    ratingPct: finalPct,
    rawScorePct: rounded,
    scamStrikes,
  };
}

export interface P2PReviewRecordForCalc {
  reviewerUserId: number;
  rating: number; // 1..5 (in v2: 5 = like, 1 = dislike)
  isScamFlag: boolean;
  weight?: number;
  createdAtMs: number;
}

export interface P2PTrustCalcResult {
  ratedDeals: number;
  ratingPct: number | null;
  rawScorePct: number | null;
  scamStrikes: number;
}

/**
 * Legacy review-based trust helper kept for backward compatibility.
 * Live seasonal trust now uses calculateSeasonalP2PTrust().
 */
export function calculateP2PTrustScore(
  reviews: P2PReviewRecordForCalc[],
  verifiedScamStrikes = 0
): P2PTrustCalcResult {
  const sorted = [...reviews].sort((a, b) => a.createdAtMs - b.createdAtMs);
  const pairCooldownMs = P2P_RULES.pairCooldownDays * 86_400_000;
  const lastCountedByReviewer = new Map<number, number>();
  const counted: P2PReviewRecordForCalc[] = [];

  for (const rev of sorted) {
    const rating = Math.max(1, Math.min(5, Math.round(Number(rev.rating) || 0)));
    const prevMs = lastCountedByReviewer.get(rev.reviewerUserId);
    if (!rev.isScamFlag && prevMs !== undefined && rev.createdAtMs - prevMs < pairCooldownMs) {
      continue;
    }
    lastCountedByReviewer.set(rev.reviewerUserId, rev.createdAtMs);
    counted.push({
      ...rev,
      rating,
      weight: Math.max(0.25, Math.min(1.5, Number(rev.weight ?? 1) || 1)),
    });
  }

  const scamStrikes = Math.max(
    Math.floor(Number(verifiedScamStrikes) || 0),
    counted.filter((r) => r.isScamFlag).length
  );
  const ratedDeals = counted.length;

  if (ratedDeals === 0) {
    return {
      ratedDeals: 0,
      ratingPct: scamStrikes >= 2 ? Math.max(0, 45 - scamStrikes * 10) : null,
      rawScorePct: null,
      scamStrikes,
    };
  }

  let weightedSum = 0;
  let totalWeight = 0;
  for (const r of counted) {
    const w = r.weight ?? 1;
    weightedSum += (r.rating / 5) * 100 * w;
    totalWeight += w;
  }

  const basePct = totalWeight > 0 ? weightedSum / totalWeight : 0;
  const penalized = Math.max(0, Math.min(100, basePct - scamStrikes * P2P_RULES.scamStrikePenaltyPct));
  const rounded = Number(penalized.toFixed(1));

  const unlocked = ratedDeals >= P2P_RULES.minDealsForRating || scamStrikes >= 2;
  return {
    ratedDeals,
    ratingPct: unlocked ? rounded : null,
    rawScorePct: rounded,
    scamStrikes,
  };
}

export type VerifiedDealOutcome =
  | 'completed_honest'
  | 'completed_late'
  | 'expired_ghost'
  | 'disputed_scam_caught'
  | 'completed_scam';

export function getAllowedReviewRatingBounds(outcome: VerifiedDealOutcome): {
  minStars: number;
  maxStars: number;
  allowScamFlag: boolean;
} {
  switch (outcome) {
    case 'completed_honest':
    case 'completed_late':
      return { minStars: 1, maxStars: 5, allowScamFlag: false };
    case 'expired_ghost':
      return { minStars: 1, maxStars: 5, allowScamFlag: false };
    case 'disputed_scam_caught':
    case 'completed_scam':
      return { minStars: 1, maxStars: 5, allowScamFlag: true };
  }
}

export function sanitizeP2PTrust(raw: unknown): P2PTrustSummary {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...DEFAULT_P2P_TRUST };
  }
  const obj = raw as Record<string, unknown>;
  const parseNullablePct = (v: unknown): number | null =>
    v === null || v === undefined
      ? null
      : Number.isFinite(Number(v))
        ? Math.max(0, Math.min(100, Number(Number(v).toFixed(1))))
        : null;
  const parseNullableSec = (v: unknown): number | null =>
    v === null || v === undefined
      ? null
      : Number.isFinite(Number(v))
        ? Math.max(0, Math.round(Number(v)))
        : null;

  return {
    ratingPct: parseNullablePct(obj.ratingPct),
    ratedDeals: Math.max(0, Math.floor(Number(obj.ratedDeals) || 0)),
    scamStrikes: Math.max(0, Math.floor(Number(obj.scamStrikes) || 0)),
    dealsToday: Math.max(0, Math.floor(Number(obj.dealsToday) || 0)),
    completionPct: parseNullablePct(obj.completionPct),
    avgResponseSec: parseNullableSec(obj.avgResponseSec),
    speedPct: parseNullablePct(obj.speedPct),
    seasonNumber: Math.max(0, Math.floor(Number(obj.seasonNumber) || 0)),
    prevSeasonRatingPct: parseNullablePct(obj.prevSeasonRatingPct),
    likesCount: Math.max(0, Math.floor(Number(obj.likesCount) || 0)),
    dislikesCount: Math.max(0, Math.floor(Number(obj.dislikesCount) || 0)),
    autoSleepMin: sanitizeP2PAutoSleepMin(obj.autoSleepMin ?? P2P_RULES.defaultAutoSleepMin),
    manualOffline: Boolean(obj.manualOffline),
  };
}

export const P2P_TRUST_TIERS: Record<P2PTrustTierId, P2PTrustProfile> = {
  elite: {
    tier: 'elite',
    ruLabel: 'Элита P2P (98–100%)',
    enLabel: 'P2P Elite (98–100%)',
    icon: '👑',
    tone: 'emerald',
    maxDealUsd: 10_000,
    maxDealsPerDay: 15,
    p2pFeeRate: 0.004,
    spotFeeMult: 0.82,
    spotSlipAdd: 0,
    jobMult: 1,
    stressGainMult: 0.85,
    optionPayoutDelta: 0.05,
    bankLoanMult: 1.25,
    maxLeverageCap: 50,
    isProbation: false,
    isDebuffed: false,
    isBuffed: true,
  },
  trusted: {
    tier: 'trusted',
    ruLabel: 'Надёжный (90–97%)',
    enLabel: 'Trusted (90–97%)',
    icon: '🛡️',
    tone: 'sky',
    maxDealUsd: 3_500,
    maxDealsPerDay: 10,
    p2pFeeRate: 0.008,
    spotFeeMult: 0.9,
    spotSlipAdd: 0,
    jobMult: 1,
    stressGainMult: 0.92,
    optionPayoutDelta: 0.02,
    bankLoanMult: 1.12,
    maxLeverageCap: 50,
    isProbation: false,
    isDebuffed: false,
    isBuffed: true,
  },
  standard: {
    tier: 'standard',
    ruLabel: 'Обычный (75–89%)',
    enLabel: 'Standard (75–89%)',
    icon: '⚖️',
    tone: 'slate',
    maxDealUsd: 1_200,
    maxDealsPerDay: 7,
    p2pFeeRate: 0.012,
    spotFeeMult: 1,
    spotSlipAdd: 0,
    jobMult: 1,
    stressGainMult: 1,
    optionPayoutDelta: 0,
    bankLoanMult: 1,
    maxLeverageCap: 50,
    isProbation: false,
    isDebuffed: false,
    isBuffed: false,
  },
  newbie: {
    tier: 'newbie',
    ruLabel: 'Калибровка (<5 сделок)',
    enLabel: 'Calibration (<5 deals)',
    icon: '🌱',
    tone: 'slate',
    maxDealUsd: P2P_RULES.newbieMaxDealUsd,
    maxDealsPerDay: P2P_RULES.newbieMaxDealsPerDay,
    p2pFeeRate: 0.015,
    spotFeeMult: 1,
    spotSlipAdd: 0,
    jobMult: 1,
    stressGainMult: 1,
    optionPayoutDelta: 0,
    bankLoanMult: 1,
    maxLeverageCap: 50,
    isProbation: true,
    isDebuffed: false,
    isBuffed: false,
  },
  shaky: {
    tier: 'shaky',
    ruLabel: 'Сомнительный (50–74%)',
    enLabel: 'Shaky (50–74%)',
    icon: '⚠️',
    tone: 'amber',
    maxDealUsd: 350,
    maxDealsPerDay: 4,
    p2pFeeRate: 0.025,
    spotFeeMult: 1.25,
    spotSlipAdd: 0.008,
    jobMult: 1,
    stressGainMult: 1.15,
    optionPayoutDelta: -0.05,
    bankLoanMult: 0.75,
    maxLeverageCap: 25,
    isProbation: false,
    isDebuffed: true,
    isBuffed: false,
  },
  scammer: {
    tier: 'scammer',
    ruLabel: 'Кидала (<50%)',
    enLabel: 'Scammer (<50%)',
    icon: '🚨',
    tone: 'rose',
    maxDealUsd: 75,
    maxDealsPerDay: 2,
    p2pFeeRate: 0.045,
    spotFeeMult: 1.6,
    spotSlipAdd: 0.02,
    jobMult: 1,
    stressGainMult: 1.35,
    optionPayoutDelta: -0.12,
    bankLoanMult: 0.5,
    maxLeverageCap: 10,
    isProbation: false,
    isDebuffed: true,
    isBuffed: false,
  },
};

export function getP2PTrustProfile(trust?: Partial<P2PTrustSummary> | null): P2PTrustProfile {
  const safe = sanitizeP2PTrust(trust);
  // Early anti-scam trigger: >=2 verified scam strikes in the current season -> scammer
  if (safe.scamStrikes >= 2 && (safe.ratingPct === null || safe.ratingPct < 50)) {
    return P2P_TRUST_TIERS.scammer;
  }
  if (safe.ratedDeals < P2P_RULES.minDealsForRating || safe.ratingPct === null) {
    // Carryover protection: returning reliable players (>=75% last season) keep Standard limits during new-season calibration
    if (
      safe.prevSeasonRatingPct !== null &&
      safe.prevSeasonRatingPct !== undefined &&
      safe.prevSeasonRatingPct >= P2P_RULES.carryoverMinRatingPct
    ) {
      return {
        ...P2P_TRUST_TIERS.newbie,
        maxDealUsd: P2P_TRUST_TIERS.standard.maxDealUsd,
        maxDealsPerDay: P2P_TRUST_TIERS.standard.maxDealsPerDay,
        p2pFeeRate: P2P_TRUST_TIERS.standard.p2pFeeRate,
      };
    }
    return P2P_TRUST_TIERS.newbie;
  }
  if (safe.ratingPct >= 98) return P2P_TRUST_TIERS.elite;
  if (safe.ratingPct >= 90) return P2P_TRUST_TIERS.trusted;
  if (safe.ratingPct >= 75) return P2P_TRUST_TIERS.standard;
  if (safe.ratingPct >= 50) return P2P_TRUST_TIERS.shaky;
  return P2P_TRUST_TIERS.scammer;
}
