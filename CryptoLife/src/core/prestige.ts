import type { GameState } from '../types/game';

export interface PrestigeTierDef {
  id: string;
  tier: number;
  icon: string;
  cost: number;
  seasonPtsReward: number;
  ruTitle: string;
  enTitle: string;
  ruPerk: string;
  enPerk: string;
  accentClass: string;
  borderClass: string;
}

export const PRESTIGE_PREFIX = 'prestige_';

/**
 * Endgame cash-sink milestones ("Whale Club / Hall of Prestige").
 * Persisted cleanly in `state.upgrades[tier.id] = true` so no server schema
 * migration is required and `UPGRADES.length` remains strictly unchanged.
 */
export const PRESTIGE_TIERS: PrestigeTierDef[] = [
  {
    id: 'prestige_insider',
    tier: 1,
    icon: '🥉',
    cost: 25_000,
    seasonPtsReward: 150,
    ruTitle: 'Золотой инсайдер',
    enTitle: 'Golden Insider',
    ruPerk: '+150 очков сезона | Титул Клуба',
    enPerk: '+150 Season Pts | Club Title',
    accentClass: 'text-amber-300',
    borderClass: 'border-amber-400/40',
  },
  {
    id: 'prestige_whale_club',
    tier: 2,
    icon: '🐋',
    cost: 100_000,
    seasonPtsReward: 400,
    ruTitle: 'Клуб китов',
    enTitle: 'Whale Club',
    ruPerk: '+400 очков сезона | Статус кита',
    enPerk: '+400 Season Pts | Whale Status',
    accentClass: 'text-sky-300',
    borderClass: 'border-sky-400/40',
  },
  {
    id: 'prestige_hedge_fund',
    tier: 3,
    icon: '🏛',
    cost: 500_000,
    seasonPtsReward: 1_000,
    ruTitle: 'Свой хедж-фонд',
    enTitle: 'Private Hedge Fund',
    ruPerk: '+1 000 очков сезона | Титул фонда',
    enPerk: '+1,000 Season Pts | Fund Title',
    accentClass: 'text-indigo-300',
    borderClass: 'border-indigo-400/45',
  },
  {
    id: 'prestige_island',
    tier: 4,
    icon: '🏝',
    cost: 2_500_000,
    seasonPtsReward: 2_500,
    ruTitle: 'Крипто-остров',
    enTitle: 'Crypto Island',
    ruPerk: '+2 500 очков сезона | Элитный статус',
    enPerk: '+2,500 Season Pts | Elite Status',
    accentClass: 'text-emerald-300',
    borderClass: 'border-emerald-400/45',
  },
  {
    id: 'prestige_satoshi',
    tier: 5,
    icon: '👑',
    cost: 10_000_000,
    seasonPtsReward: 6_000,
    ruTitle: 'Наследие Сатоши',
    enTitle: 'Satoshi Legacy',
    ruPerk: '+6 000 очков сезона | Высший титул',
    enPerk: '+6,000 Season Pts | Ultimate Title',
    accentClass: 'text-amber-200',
    borderClass: 'border-amber-300/60',
  },
];

export function isPrestigeUpgradeKey(key: string): boolean {
  return key.startsWith(PRESTIGE_PREFIX);
}

export function getOwnedPrestigeTiers(state: Pick<GameState, 'upgrades'>): PrestigeTierDef[] {
  const upgrades = state.upgrades || {};
  return PRESTIGE_TIERS.filter((t) => Boolean(upgrades[t.id]));
}

export function getHighestPrestigeTier(state: Pick<GameState, 'upgrades'>): PrestigeTierDef | null {
  const owned = getOwnedPrestigeTiers(state);
  return owned.length > 0 ? owned[owned.length - 1] : null;
}

export function getNextPrestigeTier(state: Pick<GameState, 'upgrades'>): PrestigeTierDef | null {
  const upgrades = state.upgrades || {};
  return PRESTIGE_TIERS.find((t) => !upgrades[t.id]) || null;
}

export function getPrestigeSeasonBonus(state: Pick<GameState, 'upgrades'>): number {
  return getOwnedPrestigeTiers(state).reduce((acc, t) => acc + t.seasonPtsReward, 0);
}
