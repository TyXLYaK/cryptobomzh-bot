import type { GameState } from '../types/game';

export interface PrestigeTierDef {
  id: string;
  tier: number;
  icon: string;
  cost: number;
  seasonPtsReward: number;
  /** Multiplicative spot fee reduction (e.g. 0.05 = -5% fee) */
  spotFeeDiscount: number;
  /** Extra concurrent spot limit order slots */
  extraLimitSlots: number;
  /** Permanent bonus to max energy cap */
  maxFocusBonus: number;
  /** Permanent bonus to max calm/stress cap */
  maxStressBonus: number;
  ruTitle: string;
  enTitle: string;
  ruPerk: string;
  enPerk: string;
  accentClass: string;
  borderClass: string;
}

export interface PrestigeGameplayBonuses {
  spotFeeMult: number;
  spotFeeDiscountPct: number;
  extraLimitSlots: number;
  maxFocusBonus: number;
  maxStressBonus: number;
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
    spotFeeDiscount: 0.05,
    extraLimitSlots: 1,
    maxFocusBonus: 0,
    maxStressBonus: 0,
    ruTitle: 'Золотой инсайдер',
    enTitle: 'Golden Insider',
    ruPerk: '+150 очк. | -5% ком. спота | +1 лимит-слот',
    enPerk: '+150 pts | -5% spot fee | +1 limit slot',
    accentClass: 'text-amber-300',
    borderClass: 'border-amber-400/40',
  },
  {
    id: 'prestige_whale_club',
    tier: 2,
    icon: '🐋',
    cost: 100_000,
    seasonPtsReward: 400,
    spotFeeDiscount: 0.05,
    extraLimitSlots: 1,
    maxFocusBonus: 5,
    maxStressBonus: 0,
    ruTitle: 'Клуб китов',
    enTitle: 'Whale Club',
    ruPerk: '+400 очк. | -5% ком. | +1 лимит | +5 макс. ЭН',
    enPerk: '+400 pts | -5% fee | +1 limit | +5 max EN',
    accentClass: 'text-sky-300',
    borderClass: 'border-sky-400/40',
  },
  {
    id: 'prestige_hedge_fund',
    tier: 3,
    icon: '🏛',
    cost: 500_000,
    seasonPtsReward: 1_000,
    spotFeeDiscount: 0.08,
    extraLimitSlots: 1,
    maxFocusBonus: 5,
    maxStressBonus: 10,
    ruTitle: 'Свой хедж-фонд',
    enTitle: 'Private Hedge Fund',
    ruPerk: '+1 000 очк. | -8% ком. | +1 лимит | +5 ЭН / +10 сп.',
    enPerk: '+1,000 pts | -8% fee | +1 limit | +5 EN / +10 calm',
    accentClass: 'text-indigo-300',
    borderClass: 'border-indigo-400/45',
  },
  {
    id: 'prestige_island',
    tier: 4,
    icon: '🏝',
    cost: 2_500_000,
    seasonPtsReward: 2_500,
    spotFeeDiscount: 0.08,
    extraLimitSlots: 1,
    maxFocusBonus: 10,
    maxStressBonus: 10,
    ruTitle: 'Крипто-остров',
    enTitle: 'Crypto Island',
    ruPerk: '+2 500 очк. | -8% ком. | +1 лимит | +10 ЭН / +10 сп.',
    enPerk: '+2,500 pts | -8% fee | +1 limit | +10 EN / +10 calm',
    accentClass: 'text-emerald-300',
    borderClass: 'border-emerald-400/45',
  },
  {
    id: 'prestige_satoshi',
    tier: 5,
    icon: '👑',
    cost: 10_000_000,
    seasonPtsReward: 6_000,
    spotFeeDiscount: 0.12,
    extraLimitSlots: 2,
    maxFocusBonus: 15,
    maxStressBonus: 15,
    ruTitle: 'Наследие Сатоши',
    enTitle: 'Satoshi Legacy',
    ruPerk: '+6 000 очк. | -12% ком. | +2 лимита | +15 ЭН / +15 сп.',
    enPerk: '+6,000 pts | -12% fee | +2 limits | +15 EN / +15 calm',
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

export function getPrestigeGameplayBonuses(
  state: Pick<GameState, 'upgrades'>
): PrestigeGameplayBonuses {
  const owned = getOwnedPrestigeTiers(state);
  if (owned.length === 0) {
    return {
      spotFeeMult: 1,
      spotFeeDiscountPct: 0,
      extraLimitSlots: 0,
      maxFocusBonus: 0,
      maxStressBonus: 0,
    };
  }
  let spotFeeMult = 1;
  let extraLimitSlots = 0;
  let maxFocusBonus = 0;
  let maxStressBonus = 0;
  for (const t of owned) {
    spotFeeMult *= 1 - t.spotFeeDiscount;
    extraLimitSlots += t.extraLimitSlots;
    maxFocusBonus += t.maxFocusBonus;
    maxStressBonus += t.maxStressBonus;
  }
  return {
    spotFeeMult,
    spotFeeDiscountPct: Math.round((1 - spotFeeMult) * 100),
    extraLimitSlots,
    maxFocusBonus,
    maxStressBonus,
  };
}
