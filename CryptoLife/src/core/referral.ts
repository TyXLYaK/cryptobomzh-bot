import type { GameState, ReferralMilestoneDef, ReferralState } from '../types/game';

function utcDateKey(nowMs = Date.now()): string {
  const d = new Date(nowMs);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Referral system rules & anti-abuse guards.
 * Pure module designed to run identically on client and in future backend/DB.
 */
export const REFERRAL_CONFIG = {
  codePrefix: 'CB-',
  codeLength: 6,
  /** New-account binding window (anti-abuse: prevents old accounts from swapping codes) */
  bindMaxDay: 2,
  bindMaxTrades: 5,
  /** Qualification gate before ANY referral reward unlocks (anti-bot / anti-alt) */
  qualifyMinTrades: 3,
  qualifyMinDay: 2,
  qualifyMinNetWorth: 150,
  /** Rewards */
  inviteeRewardCash: 35,
  inviteeRewardFocus: 20,
  inviterPerFriendCash: 45,
  inviterPerFriendSeasonPts: 30,
  /** Inviter daily rate limiting (anti-farm, no total lifetime cap) */
  maxClaimsPerUtcDay: 3,
  claimCooldownMs: 10 * 60 * 1000,
} as const;

export const REFERRAL_MILESTONES: ReferralMilestoneDef[] = [
  {
    id: 'ref_m1',
    requiredQualified: 1,
    rewardCash: 50,
    rewardFocus: 15,
    ruTitle: 'Первый реферал',
    enTitle: 'First Recruit',
  },
  {
    id: 'ref_m3',
    requiredQualified: 3,
    rewardCash: 120,
    rewardFocus: 25,
    ruTitle: 'Свой отряд',
    enTitle: 'Street Crew',
  },
  {
    id: 'ref_m5',
    requiredQualified: 5,
    rewardCash: 250,
    rewardFocus: 35,
    cosmeticId: 'cos_whale',
    ruTitle: 'Крипто-амбассадор',
    enTitle: 'Crypto Ambassador',
  },
  {
    id: 'ref_m10',
    requiredQualified: 10,
    rewardCash: 500,
    rewardFocus: 50,
    ruTitle: 'Босс синдиката',
    enTitle: 'Syndicate Boss',
  },
];

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_PATTERN = /^CB-[A-Z0-9]{6}$/;
const DEVICE_FP_KEY = 'cryptobum_device_fp_v1';

export function generateReferralCode(seed?: number, attempt = 0): string {
  const n =
    typeof seed === 'number' && Number.isFinite(seed)
      ? Math.abs(Math.floor(seed)) || 1337
      : Math.floor(Math.random() * 0x7fffffff) || 1337;
  const hi = Math.floor(n / 0x100000000) >>> 0;
  const lo = ((n >>> 0) ^ Math.imul((attempt + 1) >>> 0, 0x9e3779b1)) >>> 0;
  let h1 = (lo ^ Math.imul(hi ^ 0x85ebca6b, 0xc2b2ae35)) >>> 0;
  let h2 = (hi ^ Math.imul(lo ^ 0x27d4eb2f, 0x165667b1)) >>> 0;
  let body = '';
  for (let i = 0; i < REFERRAL_CONFIG.codeLength; i++) {
    h1 = Math.imul(h1 ^ (h1 >>> 16), 0x85ebca6b) >>> 0;
    h1 = Math.imul(h1 ^ (h1 >>> 13), 0xc2b2ae35) >>> 0;
    h1 = ((h1 ^ (h1 >>> 16)) + h2 + 0x9e3779b9) >>> 0;
    h2 = (Math.imul(h2, 1664525) + 1013904223) >>> 0;
    body += CODE_ALPHABET[(h1 >>> 27) & 31];
  }
  return `${REFERRAL_CONFIG.codePrefix}${body}`;
}

export function getOrCreateDeviceFingerprint(): string {
  try {
    if (typeof localStorage !== 'undefined') {
      const existing = localStorage.getItem(DEVICE_FP_KEY);
      if (existing && existing.length >= 10) return existing;
      const bytes = new Uint8Array(8);
      if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
        crypto.getRandomValues(bytes);
      } else {
        for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
      }
      const fp =
        'fp_' +
        Array.from(bytes)
          .map((b) => b.toString(16).padStart(2, '0'))
          .join('');
      localStorage.setItem(DEVICE_FP_KEY, fp);
      return fp;
    }
  } catch {
    // Ignore storage restriction
  }
  return 'fp_' + Math.random().toString(36).slice(2, 12);
}

export function createInitialReferralState(seed?: number, nowMs = Date.now()): ReferralState {
  return {
    myCode: generateReferralCode(seed),
    referredByCode: null,
    referredAtMs: null,
    inviteeBonusClaimed: false,
    invitees: [],
    claimedMilestoneIds: [],
    dailyClaimsDate: utcDateKey(nowMs),
    dailyClaimsCount: 0,
    totalClaimedInvitees: 0,
    lastClaimAtMs: 0,
    deviceFingerprint: getOrCreateDeviceFingerprint(),
  };
}

export function normalizeReferralCode(raw: string): string {
  const cleaned = String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/^REF[_-]?/, '')
    .replace(/[^A-Z0-9-]/g, '');
  if (!cleaned) return '';
  if (cleaned.startsWith('CB-')) return cleaned;
  if (cleaned.startsWith('CB') && cleaned.length === 8) {
    return `CB-${cleaned.slice(2)}`;
  }
  if (cleaned.length === 6 && !cleaned.includes('-')) {
    return `CB-${cleaned}`;
  }
  return cleaned;
}

export function isValidReferralCode(code: string): boolean {
  return CODE_PATTERN.test(normalizeReferralCode(code));
}

export function extractIncomingReferralCode(startParam?: string): string | null {
  if (startParam) {
    const norm = normalizeReferralCode(startParam);
    if (isValidReferralCode(norm)) return norm;
  }
  try {
    if (typeof window !== 'undefined' && window.location?.search) {
      const params = new URLSearchParams(window.location.search);
      const ref = params.get('ref') || params.get('startapp') || '';
      const norm = normalizeReferralCode(ref);
      if (isValidReferralCode(norm)) return norm;
    }
  } catch {
    // Ignore URL parsing errors
  }
  return null;
}

export function buildReferralLink(code: string): string {
  const safeCode = normalizeReferralCode(code) || code;
  const botUsername = String(import.meta.env?.VITE_TELEGRAM_BOT_USERNAME || '')
    .trim()
    .replace(/^@+/, '');
  const shortName = String(import.meta.env?.VITE_TELEGRAM_APP_SHORT_NAME || '')
    .trim()
    .replace(/^\/+|\/+$/g, '');
  if (botUsername) {
    const base = shortName
      ? `https://t.me/${encodeURIComponent(botUsername)}/${encodeURIComponent(shortName)}`
      : `https://t.me/${encodeURIComponent(botUsername)}`;
    return `${base}?startapp=${encodeURIComponent(`ref_${safeCode}`)}`;
  }
  try {
    if (typeof window !== 'undefined' && window.location?.origin) {
      return `${window.location.origin}/?ref=${encodeURIComponent(safeCode)}`;
    }
  } catch {
    // Fallback
  }
  return `https://t.me/?ref=${encodeURIComponent(safeCode)}`;
}

export function canBindReferralCode(state: GameState): {
  allowed: boolean;
  reason?: 'already_bound' | 'account_too_old';
} {
  if (state.referral.referredByCode) {
    return { allowed: false, reason: 'already_bound' };
  }
  if (
    state.day > REFERRAL_CONFIG.bindMaxDay ||
    state.stats.tradesCount >= REFERRAL_CONFIG.bindMaxTrades
  ) {
    return { allowed: false, reason: 'account_too_old' };
  }
  return { allowed: true };
}

export function getReferralQualification(state: GameState, netWorth: number) {
  const tradesCurrent = Math.max(0, state.stats.tradesCount || 0);
  const dayCurrent = Math.max(1, state.day || 1);
  const netWorthCurrent = Math.max(0, Math.round(netWorth));

  const tradesOk = tradesCurrent >= REFERRAL_CONFIG.qualifyMinTrades;
  const dayOk = dayCurrent >= REFERRAL_CONFIG.qualifyMinDay;
  const netWorthOk = netWorthCurrent >= REFERRAL_CONFIG.qualifyMinNetWorth;
  const completedSteps = (tradesOk ? 1 : 0) + (dayOk ? 1 : 0) + (netWorthOk ? 1 : 0);

  return {
    tradesOk,
    dayOk,
    netWorthOk,
    qualified: tradesOk && dayOk && netWorthOk,
    tradesCurrent,
    tradesTarget: REFERRAL_CONFIG.qualifyMinTrades,
    dayCurrent,
    dayTarget: REFERRAL_CONFIG.qualifyMinDay,
    netWorthCurrent,
    netWorthTarget: REFERRAL_CONFIG.qualifyMinNetWorth,
    completedSteps,
    totalSteps: 3,
  };
}

export function getQualifiedInviteeCount(referral: ReferralState): number {
  return referral.invitees.filter((inv) => inv.qualified).length;
}

export function getDailyReferralClaimsUsed(referral: ReferralState, nowMs = Date.now()): number {
  const todayUtc = utcDateKey(nowMs);
  return referral.dailyClaimsDate === todayUtc ? referral.dailyClaimsCount : 0;
}

export function getClaimableReferralCount(
  state: GameState,
  netWorth: number,
  nowMs = Date.now()
): number {
  const ref = state.referral;
  let count = 0;

  // 1. Invitee welcome bonus ready
  if (ref.referredByCode && !ref.inviteeBonusClaimed) {
    if (getReferralQualification(state, netWorth).qualified) count += 1;
  }

  // 2. Qualified invitees ready to claim (respecting caps & cooldown)
  const usedToday = getDailyReferralClaimsUsed(ref, nowMs);
  const cooldownDone = nowMs - (ref.lastClaimAtMs || 0) >= REFERRAL_CONFIG.claimCooldownMs;
  if (
    cooldownDone &&
    usedToday < REFERRAL_CONFIG.maxClaimsPerUtcDay
  ) {
    const claimableInvitees = ref.invitees.filter((i) => i.qualified && !i.rewardClaimed).length;
    if (claimableInvitees > 0) count += 1;
  }

  // 3. Milestones ready
  const qualifiedCount = getQualifiedInviteeCount(ref);
  for (const m of REFERRAL_MILESTONES) {
    if (qualifiedCount >= m.requiredQualified && !ref.claimedMilestoneIds.includes(m.id)) {
      count += 1;
    }
  }

  return count;
}
