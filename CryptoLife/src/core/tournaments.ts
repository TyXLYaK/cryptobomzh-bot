import type { DonateBoostId } from '../types/game';

export type TournamentScope = 'solo' | 'clan';
export type TournamentTier = 'rookie' | 'mid' | 'whale';
export type TournamentStatus = 'open' | 'active' | 'finished';

export const TOURNAMENT_SCOPES: readonly TournamentScope[] = ['solo', 'clan'] as const;
export const TOURNAMENT_TIERS: readonly TournamentTier[] = ['rookie', 'mid', 'whale'] as const;
export const MIN_CLAN_TOURNAMENT_MEMBERS = 2;

export interface TournamentRewardTierDef {
  minRank: number;
  maxRank: number;
  cashUsd: number;
  stars: number;
  seasonPoints: number;
  boostId?: DonateBoostId;
  boostHours?: number;
  clanTreasuryUsd?: number;
  clanXp?: number;
}

export interface TournamentTierConfig {
  scope: TournamentScope;
  tier: TournamentTier;
  titleRu: string;
  titleEn: string;
  badgeRu: string;
  badgeEn: string;
  descRu: string;
  descEn: string;
  minWorth: number;
  /** Exclusive upper bound (null = no upper limit) */
  maxWorthExclusive: number | null;
  maxParticipants: number;
  durationHours: number;
  /** Minimum baseline worth used in ROI denominator to avoid micro-account spikes */
  roiBaselineFloor: number;
  rewards: readonly TournamentRewardTierDef[];
}

export const TOURNAMENT_TIER_CONFIGS: readonly TournamentTierConfig[] = [
  {
    scope: 'solo',
    tier: 'rookie',
    titleRu: 'Кубок Новичков',
    titleEn: 'Rookie Cup',
    badgeRu: 'Новички',
    badgeEn: 'Rookie',
    descRu: 'Личный турнир для стартового капитала. Киты не допускаются.',
    descEn: 'Solo bracket for starter capitals. Whales cannot enter.',
    minWorth: 0,
    maxWorthExclusive: 5_000,
    maxParticipants: 50,
    durationHours: 24,
    roiBaselineFloor: 250,
    rewards: [
      { minRank: 1, maxRank: 1, cashUsd: 2_500, stars: 25, seasonPoints: 120, boostId: 'boost_energy_24h', boostHours: 24 },
      { minRank: 2, maxRank: 3, cashUsd: 1_200, stars: 15, seasonPoints: 75, boostId: 'boost_job_24h', boostHours: 24 },
      { minRank: 4, maxRank: 10, cashUsd: 500, stars: 5, seasonPoints: 35 },
    ],
  },
  {
    scope: 'solo',
    tier: 'mid',
    titleRu: 'Лига Трейдеров',
    titleEn: 'Mid-Class League',
    badgeRu: 'Средний класс',
    badgeEn: 'Mid Class',
    descRu: 'Для крепких игроков. Баланс риска, дисциплины и темпа роста.',
    descEn: 'For established traders competing on clean percentage ROI.',
    minWorth: 5_000,
    maxWorthExclusive: 100_000,
    maxParticipants: 40,
    durationHours: 24,
    roiBaselineFloor: 5_000,
    rewards: [
      { minRank: 1, maxRank: 1, cashUsd: 15_000, stars: 75, seasonPoints: 300, boostId: 'boost_trader_24h', boostHours: 24 },
      { minRank: 2, maxRank: 3, cashUsd: 7_500, stars: 40, seasonPoints: 180, boostId: 'boost_focus_24h', boostHours: 24 },
      { minRank: 4, maxRank: 10, cashUsd: 2_500, stars: 15, seasonPoints: 90 },
    ],
  },
  {
    scope: 'solo',
    tier: 'whale',
    titleRu: 'Арена Китов',
    titleEn: 'Whales Arena',
    badgeRu: 'Киты',
    badgeEn: 'Whales',
    descRu: 'Элитный личный турнир с максимальным призовым фондом.',
    descEn: 'Elite solo bracket with the highest payouts and VIP perks.',
    minWorth: 100_000,
    maxWorthExclusive: null,
    maxParticipants: 25,
    durationHours: 24,
    roiBaselineFloor: 100_000,
    rewards: [
      { minRank: 1, maxRank: 1, cashUsd: 75_000, stars: 200, seasonPoints: 600, boostId: 'boost_vip_7d', boostHours: 24 },
      { minRank: 2, maxRank: 3, cashUsd: 35_000, stars: 100, seasonPoints: 350, boostId: 'boost_trader_24h', boostHours: 24 },
      { minRank: 4, maxRank: 10, cashUsd: 12_000, stars: 40, seasonPoints: 160 },
    ],
  },
  {
    scope: 'clan',
    tier: 'rookie',
    titleRu: 'Битва Молодых Кланов',
    titleEn: 'Rookie Clan Clash',
    badgeRu: 'Новички',
    badgeEn: 'Rookie',
    descRu: 'Командный турнир для новых синдикатов. Зачёт по росту капитала клана.',
    descEn: 'Team cup for emerging clans ranked by collective ROI.',
    minWorth: 0,
    maxWorthExclusive: 50_000,
    maxParticipants: 16,
    durationHours: 48,
    roiBaselineFloor: 1_500,
    rewards: [
      {
        minRank: 1,
        maxRank: 1,
        cashUsd: 5_000,
        stars: 40,
        seasonPoints: 180,
        boostId: 'boost_energy_24h',
        boostHours: 24,
        clanTreasuryUsd: 2_500,
        clanXp: 250,
      },
      {
        minRank: 2,
        maxRank: 3,
        cashUsd: 2_500,
        stars: 20,
        seasonPoints: 110,
        clanTreasuryUsd: 1_200,
        clanXp: 150,
      },
      {
        minRank: 4,
        maxRank: 6,
        cashUsd: 1_000,
        stars: 10,
        seasonPoints: 50,
        clanTreasuryUsd: 500,
        clanXp: 80,
      },
    ],
  },
  {
    scope: 'clan',
    tier: 'mid',
    titleRu: 'Синдикат Средней Лиги',
    titleEn: 'Mid-League Syndicate Cup',
    badgeRu: 'Средний класс',
    badgeEn: 'Mid Class',
    descRu: 'Борьба слаженных команд среднего капитала за звёзды и казну.',
    descEn: 'Coordinated mid-tier clans battling for Stars and treasury.',
    minWorth: 50_000,
    maxWorthExclusive: 500_000,
    maxParticipants: 12,
    durationHours: 48,
    roiBaselineFloor: 50_000,
    rewards: [
      {
        minRank: 1,
        maxRank: 1,
        cashUsd: 25_000,
        stars: 110,
        seasonPoints: 420,
        boostId: 'boost_trader_24h',
        boostHours: 24,
        clanTreasuryUsd: 15_000,
        clanXp: 600,
      },
      {
        minRank: 2,
        maxRank: 3,
        cashUsd: 12_000,
        stars: 55,
        seasonPoints: 240,
        boostId: 'boost_focus_24h',
        boostHours: 24,
        clanTreasuryUsd: 7_500,
        clanXp: 350,
      },
      {
        minRank: 4,
        maxRank: 6,
        cashUsd: 5_000,
        stars: 25,
        seasonPoints: 120,
        clanTreasuryUsd: 2_500,
        clanXp: 150,
      },
    ],
  },
  {
    scope: 'clan',
    tier: 'whale',
    titleRu: 'Война Китовых Кланов',
    titleEn: 'Whale Clan War',
    badgeRu: 'Киты',
    badgeEn: 'Whales',
    descRu: 'Главный командный турнир сервера. Награды получает каждый боец клана.',
    descEn: 'Premier team tournament with top Stars, cash, and VIP tickets.',
    minWorth: 500_000,
    maxWorthExclusive: null,
    maxParticipants: 10,
    durationHours: 48,
    roiBaselineFloor: 500_000,
    rewards: [
      {
        minRank: 1,
        maxRank: 1,
        cashUsd: 120_000,
        stars: 300,
        seasonPoints: 900,
        boostId: 'boost_vip_7d',
        boostHours: 24,
        clanTreasuryUsd: 60_000,
        clanXp: 1200,
      },
      {
        minRank: 2,
        maxRank: 3,
        cashUsd: 55_000,
        stars: 150,
        seasonPoints: 500,
        boostId: 'boost_trader_24h',
        boostHours: 24,
        clanTreasuryUsd: 30_000,
        clanXp: 700,
      },
      {
        minRank: 4,
        maxRank: 5,
        cashUsd: 20_000,
        stars: 60,
        seasonPoints: 240,
        clanTreasuryUsd: 10_000,
        clanXp: 300,
      },
    ],
  },
] as const;

export function getTournamentTierConfig(
  scope: TournamentScope,
  tier: TournamentTier
): TournamentTierConfig {
  const found = TOURNAMENT_TIER_CONFIGS.find((c) => c.scope === scope && c.tier === tier);
  if (!found) {
    throw new Error(`Unknown tournament config: ${scope}/${tier}`);
  }
  return found;
}

export function resolveEligibleTierForWorth(
  scope: TournamentScope,
  netWorth: number
): TournamentTier {
  const safe = Number.isFinite(netWorth) ? Math.max(0, netWorth) : 0;
  const configs = TOURNAMENT_TIER_CONFIGS.filter((c) => c.scope === scope);
  for (const cfg of configs) {
    const aboveMin = safe >= cfg.minWorth;
    const belowMax = cfg.maxWorthExclusive === null || safe < cfg.maxWorthExclusive;
    if (aboveMin && belowMax) return cfg.tier;
  }
  return 'whale';
}

export function isPlayerEligibleForTournamentTier(
  netWorth: number,
  tier: TournamentTier
): boolean {
  return resolveEligibleTierForWorth('solo', netWorth) === tier;
}

export function isClanEligibleForTournamentTier(
  clanTotalWorth: number,
  tier: TournamentTier
): boolean {
  return resolveEligibleTierForWorth('clan', clanTotalWorth) === tier;
}

export function computeTournamentRoiPct(
  startWorth: number,
  currentWorth: number,
  roiBaselineFloor: number
): number {
  const safeStart = Number.isFinite(startWorth) ? Math.max(0, startWorth) : 0;
  const safeCurrent = Number.isFinite(currentWorth) ? Math.max(0, currentWorth) : 0;
  return computeExchangeTournamentRoiPct(safeCurrent - safeStart, safeStart, roiBaselineFloor);
}

/**
 * Pure exchange-profit ROI %:
 * Only realized profit/loss earned on the exchange since tournament entry counts.
 * Spending cash on shop/housing/cars or claiming Season Pass/promos has zero effect.
 */
export function computeExchangeTournamentRoiPct(
  exchangeProfitDelta: number,
  startCapital: number,
  roiBaselineFloor: number
): number {
  const safeProfit = Number.isFinite(exchangeProfitDelta) ? exchangeProfitDelta : 0;
  const safeStart = Number.isFinite(startCapital) ? Math.max(0, startCapital) : 0;
  const floor = Number.isFinite(roiBaselineFloor) && roiBaselineFloor > 0 ? roiBaselineFloor : 250;
  const baseline = Math.max(floor, safeStart);
  const raw = (safeProfit / baseline) * 100;
  if (!Number.isFinite(raw)) return 0;
  const clamped = Math.max(-999.99, Math.min(99999, raw));
  return Math.round(clamped * 100) / 100;
}

export function getTournamentRewardForRank(
  scope: TournamentScope,
  tier: TournamentTier,
  rank: number | null | undefined
): TournamentRewardTierDef | null {
  if (!rank || !Number.isFinite(rank) || rank < 1) return null;
  const r = Math.floor(rank);
  const cfg = getTournamentTierConfig(scope, tier);
  return cfg.rewards.find((tierDef) => r >= tierDef.minRank && r <= tierDef.maxRank) ?? null;
}

export function getTournamentCycleWindow(
  scope: TournamentScope,
  tier: TournamentTier,
  nowMs = Date.now()
): {
  cycleKey: string;
  startsAtIso: string;
  endsAtIso: string;
  startsAtMs: number;
  endsAtMs: number;
} {
  const cfg = getTournamentTierConfig(scope, tier);
  const durationMs = cfg.durationHours * 3_600_000;
  // Deterministic UTC buckets anchored at 2026-01-01T00:00:00Z
  const anchorMs = Date.UTC(2026, 0, 1, 0, 0, 0);
  const safeNow = Number.isFinite(nowMs) ? nowMs : Date.now();
  const elapsed = Math.max(0, safeNow - anchorMs);
  const bucketIdx = Math.floor(elapsed / durationMs);
  const startsAtMs = anchorMs + bucketIdx * durationMs;
  const endsAtMs = startsAtMs + durationMs;
  const dateTag = new Date(startsAtMs).toISOString().slice(0, 13).replace('T', '-');
  return {
    cycleKey: `${scope}_${tier}_${dateTag}`,
    startsAtIso: new Date(startsAtMs).toISOString(),
    endsAtIso: new Date(endsAtMs).toISOString(),
    startsAtMs,
    endsAtMs,
  };
}

export interface TournamentSummaryDto {
  id: number;
  scope: TournamentScope;
  tier: TournamentTier;
  titleRu: string;
  titleEn: string;
  badgeRu: string;
  badgeEn: string;
  descRu: string;
  descEn: string;
  minWorth: number;
  maxWorthExclusive: number | null;
  maxParticipants: number;
  filledCount: number;
  startsAt: string;
  endsAt: string;
  status: TournamentStatus;
  rewards: readonly TournamentRewardTierDef[];
  eligible: boolean;
  ineligibleReason:
    | ''
    | 'worth_too_low'
    | 'worth_too_high'
    | 'no_clan'
    | 'clan_role_required'
    | 'clan_min_members'
    | 'unverified';
  registered: boolean;
  myRank: number | null;
  myRoiPct: number | null;
  myExchangeProfit: number | null;
  myStartWorth: number | null;
  myCurrentWorth: number | null;
  rewardClaimed: boolean;
  claimableReward: TournamentRewardTierDef | null;
}

export interface TournamentStandingRowDto {
  rank: number;
  subjectId: string;
  name: string;
  avatar: string;
  nameStyleId?: string;
  clanTag?: string;
  memberCount?: number;
  startWorth: number;
  currentWorth: number;
  exchangeProfit: number;
  roiPct: number;
  isMe: boolean;
  reward: TournamentRewardTierDef | null;
}

export interface TournamentsListResponseDto {
  ok: true;
  serverNow: string;
  playerNetWorth: number;
  playerScoreVerified: boolean;
  playerSoloTier: TournamentTier;
  clanTag: string;
  clanName: string;
  clanTotalWorth: number;
  clanTier: TournamentTier | null;
  clanRole: string;
  canRegisterClan: boolean;
  tournaments: TournamentSummaryDto[];
  finished: TournamentSummaryDto[];
  claimableCount: number;
  playerTournamentWins?: number;
  playerTournamentPodiums?: number;
}

export interface ClanTournamentMemberContributionDto {
  userId: string;
  nick: string;
  avatar: string;
  role: string;
  isMe: boolean;
  isOnline: boolean;
  inBaseline: boolean;
  exchangeProfit: number;
  sharePct: number;
}

export interface ClanActiveTournamentResponseDto {
  ok: true;
  inClan: boolean;
  clanTag: string;
  registered: boolean;
  tournament: {
    id: number;
    tier: TournamentTier;
    titleRu: string;
    titleEn: string;
    badgeRu: string;
    badgeEn: string;
    minWorth: number;
    maxWorthExclusive: number | null;
    startsAt: string;
    endsAt: string;
    filledCount: number;
    rank: number | null;
    startWorth: number;
    exchangeProfit: number;
    roiPct: number;
    rewards: readonly TournamentRewardTierDef[];
  } | null;
  members: ClanTournamentMemberContributionDto[];
}
