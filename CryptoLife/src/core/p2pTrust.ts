export type P2PTrustTierId = 'newbie' | 'elite' | 'trusted' | 'standard' | 'shaky' | 'scammer';

export interface P2PTrustSummary {
  /** Public trust rating 0..100 once ratedDeals >= 10 (or null while in newbie probation). */
  ratingPct: number | null;
  /** Number of unique-pair verified reviews received. */
  ratedDeals: number;
  /** Server-verified scam strikes (caught fake payment or confirmed scam). */
  scamStrikes: number;
  /** Completed/opened player P2P deals today (UTC). */
  dealsToday: number;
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

export const P2P_RULES = {
  minReviewsForRating: 10,
  newbieMaxDealUsd: 150,
  newbieMaxDealsPerDay: 4,
  pairCooldownDays: 7,
  dealWindowSec: 15 * 60,
  maxOpenOrdersPerPlayer: 3,
  scamStrikePenaltyPct: 12,
  scamFineRate: 0.15,
  minScamFineUsd: 15,
} as const;

export const DEFAULT_P2P_TRUST: P2PTrustSummary = {
  ratingPct: null,
  ratedDeals: 0,
  scamStrikes: 0,
  dealsToday: 0,
};

export interface P2PReviewRecordForCalc {
  reviewerUserId: number;
  rating: number; // 1..5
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
 * Fair anti-bombing & anti-farming trust score calculator:
 * - Only 1 review per unique reviewer within a 7-day window counts toward
 *   both the 10-review unlock threshold and the trust percentage.
 * - Server-verified scam strikes apply a direct -12% penalty each.
 * - Rating remains hidden (null) until the player reaches 10 unique verified reviews
 *   (unless they accumulate >= 2 verified scam strikes early, which triggers early scammer status).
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
    // Verified scam flags always count; normal reviews are deduplicated per pair within 7 days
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

  const unlocked = ratedDeals >= P2P_RULES.minReviewsForRating || scamStrikes >= 2;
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

/**
 * Determines the allowed star rating range based on the server-verified deal outcome.
 * Prevents malicious 1-star review bombing on cleanly executed honest trades while
 * preserving full 1-star punishment for verified scammers and ghosters.
 */
export function getAllowedReviewRatingBounds(outcome: VerifiedDealOutcome): {
  minStars: number;
  maxStars: number;
  allowScamFlag: boolean;
} {
  switch (outcome) {
    case 'completed_honest':
      return { minStars: 4, maxStars: 5, allowScamFlag: false };
    case 'completed_late':
      return { minStars: 3, maxStars: 5, allowScamFlag: false };
    case 'expired_ghost':
      return { minStars: 1, maxStars: 3, allowScamFlag: false };
    case 'disputed_scam_caught':
    case 'completed_scam':
      return { minStars: 1, maxStars: 2, allowScamFlag: true };
  }
}

export function sanitizeP2PTrust(raw: unknown): P2PTrustSummary {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...DEFAULT_P2P_TRUST };
  }
  const obj = raw as Record<string, unknown>;
  const rawRating = obj.ratingPct;
  const ratingPct =
    rawRating === null || rawRating === undefined
      ? null
      : Number.isFinite(Number(rawRating))
        ? Math.max(0, Math.min(100, Number(Number(rawRating).toFixed(1))))
        : null;
  return {
    ratingPct,
    ratedDeals: Math.max(0, Math.floor(Number(obj.ratedDeals) || 0)),
    scamStrikes: Math.max(0, Math.floor(Number(obj.scamStrikes) || 0)),
    dealsToday: Math.max(0, Math.floor(Number(obj.dealsToday) || 0)),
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
    jobMult: 1.15,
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
    jobMult: 1.08,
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
    ruLabel: 'Новичок (<10 отзывов)',
    enLabel: 'Newbie (<10 reviews)',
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
    jobMult: 0.88,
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
    jobMult: 0.7,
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
  // Early anti-scam trigger: >=2 verified scam strikes immediately classifies as scammer
  if (safe.scamStrikes >= 2 && (safe.ratingPct === null || safe.ratingPct < 50)) {
    return P2P_TRUST_TIERS.scammer;
  }
  if (safe.ratedDeals < P2P_RULES.minReviewsForRating || safe.ratingPct === null) {
    return P2P_TRUST_TIERS.newbie;
  }
  if (safe.ratingPct >= 98) return P2P_TRUST_TIERS.elite;
  if (safe.ratingPct >= 90) return P2P_TRUST_TIERS.trusted;
  if (safe.ratingPct >= 75) return P2P_TRUST_TIERS.standard;
  if (safe.ratingPct >= 50) return P2P_TRUST_TIERS.shaky;
  return P2P_TRUST_TIERS.scammer;
}
