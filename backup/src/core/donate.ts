import type { DonateState, GameState } from '../types/game';

function utcDateKey(nowMs = Date.now()): string {
  const d = new Date(nowMs);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export type DonateCategory = 'cosmetics' | 'boosts' | 'cash';
export type DonateBoostId = 'boost_focus_24h' | 'boost_job_24h' | 'boost_vip_7d';

export interface DonateSkuDef {
  id: string;
  category: DonateCategory;
  stars: number;
  icon: string;
  ruTitle: string;
  enTitle: string;
  ruDesc: string;
  enDesc: string;
  ruTag?: string;
  enTag?: string;
  /** Cosmetics */
  cosmeticId?: string;
  previewRingClass?: string;
  previewAccentClass?: string;
  /** Soft boosts */
  boostId?: DonateBoostId;
  durationHours?: number;
  /** Cash packs */
  cashAmount?: number;
  bonusPct?: number;
}

export const DONATE_CONFIG = {
  /** Anti-P2W cap: max cash pack purchases per UTC day */
  maxCashPacksPerUtcDay: 2,
  /** Soft boost modifiers (kept gentle to preserve fair gameplay) */
  focusBoost: {
    foodFocusBonus: 4,
    sleepFocusBonus: 8,
    stressMult: 0.85,
  },
  jobBoost: {
    jobMult: 1.12,
    durationMult: 0.8,
  },
  vipBoost: {
    dayFocusBonus: 8,
    jobMult: 1.1,
    stressMult: 0.85,
  },
} as const;

export const DONATE_CATALOG: DonateSkuDef[] = [
  // --- TAB 1: EXCLUSIVE COSMETICS (Stars-only) ---
  {
    id: 'sku_cos_cyber',
    category: 'cosmetics',
    stars: 50,
    icon: '⚡',
    ruTitle: 'Неоновый контур',
    enTitle: 'Neon Circuit Frame',
    ruDesc: 'Эксклюзивная фиолетово-индиго рамка профиля. Доступна только за Stars.',
    enDesc: 'Exclusive indigo-violet profile frame. Available only via Stars.',
    ruTag: 'Эксклюзив',
    enTag: 'Exclusive',
    cosmeticId: 'cos_star_cyber',
    previewRingClass: 'border-fuchsia-400 ring-2 ring-fuchsia-400/40',
    previewAccentClass: 'text-fuchsia-300',
  },
  {
    id: 'sku_cos_oligarch',
    category: 'cosmetics',
    stars: 100,
    icon: '👑',
    ruTitle: 'Аура Олигарха',
    enTitle: 'Oligarch Aura',
    ruDesc: 'Премиальная золотая рамка и акцент тега в топе и чате.',
    enDesc: 'Premium golden frame and tag accent in leaderboards & chat.',
    ruTag: 'Хит',
    enTag: 'Popular',
    cosmeticId: 'cos_star_oligarch',
    previewRingClass: 'border-amber-300 ring-2 ring-amber-400/50',
    previewAccentClass: 'text-amber-300',
  },
  {
    id: 'sku_cos_obsidian',
    category: 'cosmetics',
    stars: 150,
    icon: '🖤',
    ruTitle: 'Обсидиановый Кит',
    enTitle: 'Obsidian Whale',
    ruDesc: 'Глубокая обсидиановая оправа с бирюзовым отливом для серьёзных игроков.',
    enDesc: 'Deep obsidian profile border with subtle teal sheen.',
    ruTag: 'Редкая',
    enTag: 'Rare',
    cosmeticId: 'cos_star_obsidian',
    previewRingClass: 'border-teal-300 ring-2 ring-teal-400/45',
    previewAccentClass: 'text-teal-300',
  },
  {
    id: 'sku_cos_satoshi',
    category: 'cosmetics',
    stars: 250,
    icon: '💠',
    ruTitle: 'Печать Сатоши',
    enTitle: 'Satoshi Crest',
    ruDesc: 'Коллекционная платиново-изумрудная рамка высшей пробы.',
    enDesc: 'Collector platinum-emerald crest for standout profiles.',
    ruTag: 'Легенда',
    enTag: 'Legend',
    cosmeticId: 'cos_star_satoshi',
    previewRingClass: 'border-emerald-300 ring-2 ring-cyan-400/50',
    previewAccentClass: 'text-cyan-200',
  },

  // --- TAB 2: SOFT BOOSTS (Quality-of-life, no pay-to-win) ---
  {
    id: 'sku_boost_focus_24h',
    category: 'boosts',
    stars: 35,
    icon: '🔋',
    ruTitle: 'Антистресс-пропуск (24ч)',
    enTitle: 'Calm Focus Pass (24h)',
    ruDesc: '+8⚡ к сну, +4⚡ от еды и -15% к росту стресса на 24 часа.',
    enDesc: '+8⚡ sleep recovery, +4⚡ food focus & -15% stress gain for 24h.',
    ruTag: '24 часа',
    enTag: '24 hours',
    boostId: 'boost_focus_24h',
    durationHours: 24,
  },
  {
    id: 'sku_boost_job_24h',
    category: 'boosts',
    stars: 50,
    icon: '🛵',
    ruTitle: 'Турбо-смены (24ч)',
    enTitle: 'Fast Shifts (24h)',
    ruDesc: 'Подработки идут на 20% быстрее и платят на +12% больше в течение 24 часов.',
    enDesc: 'Side-job shifts finish 20% faster and pay +12% more for 24 hours.',
    ruTag: '24 часа',
    enTag: '24 hours',
    boostId: 'boost_job_24h',
    durationHours: 24,
  },
  {
    id: 'sku_boost_vip_7d',
    category: 'boosts',
    stars: 140,
    icon: '⭐',
    ruTitle: 'VIP-комфорт (7 дней)',
    enTitle: 'VIP Comfort (7 days)',
    ruDesc: '+8⚡ каждое утро, -15% к стрессу, +10% к подработкам и звёздочка в профиле.',
    enDesc: '+8⚡ each morning, -15% stress, +10% shift pay & profile star mark.',
    ruTag: '7 дней',
    enTag: '7 days',
    boostId: 'boost_vip_7d',
    durationHours: 168,
  },

  // --- TAB 3: CASH PACKS (Fair-play daily limit) ---
  {
    id: 'sku_cash_small',
    category: 'cash',
    stars: 25,
    icon: '💵',
    ruTitle: 'Карманный старт',
    enTitle: 'Pocket Start',
    ruDesc: 'Мгновенно +$150 на баланс для первых сделок и аренды.',
    enDesc: 'Instant +$150 cash for trades and rent.',
    cashAmount: 150,
  },
  {
    id: 'sku_cash_medium',
    category: 'cash',
    stars: 75,
    icon: '💶',
    ruTitle: 'Рабочий депозит',
    enTitle: 'Trading Deposit',
    ruDesc: 'Мгновенно +$500 на баланс (+10% бонуса к базовому курсу).',
    enDesc: 'Instant +$500 cash (+10% bonus value).',
    ruTag: '+10%',
    enTag: '+10%',
    cashAmount: 500,
    bonusPct: 10,
  },
  {
    id: 'sku_cash_large',
    category: 'cash',
    stars: 150,
    icon: '💼',
    ruTitle: 'Кейс трейдера',
    enTitle: 'Trader Briefcase',
    ruDesc: 'Мгновенно +$1,150 на баланс (+15% бонуса к базовому курсу).',
    enDesc: 'Instant +$1,150 cash (+15% bonus value).',
    ruTag: '+15%',
    enTag: '+15%',
    cashAmount: 1150,
    bonusPct: 15,
  },
  {
    id: 'sku_cash_whale',
    category: 'cash',
    stars: 300,
    icon: '🏦',
    ruTitle: 'Чемодан кита',
    enTitle: 'Whale Vault',
    ruDesc: 'Мгновенно +$2,600 на баланс (+20% максимальной выгоды).',
    enDesc: 'Instant +$2,600 cash (+20% best value).',
    ruTag: '+20%',
    enTag: '+20%',
    cashAmount: 2600,
    bonusPct: 20,
  },
];

export const DONATE_SKU_MAP: Record<string, DonateSkuDef> = Object.fromEntries(
  DONATE_CATALOG.map((sku) => [sku.id, sku])
);

export function getDonateSku(skuId: string): DonateSkuDef | null {
  return DONATE_SKU_MAP[skuId] ?? null;
}

export function createInitialDonateState(nowMs = Date.now()): DonateState {
  return {
    activeBoosts: {},
    dailyCashPacksDate: utcDateKey(nowMs),
    dailyCashPacksCount: 0,
    totalStarsSpent: 0,
    claimedChargeIds: [],
  };
}

export function getDailyCashPacksUsed(donate: DonateState, nowMs = Date.now()): number {
  const todayUtc = utcDateKey(nowMs);
  return donate.dailyCashPacksDate === todayUtc ? donate.dailyCashPacksCount : 0;
}

export function isBoostActive(
  donate: DonateState | undefined,
  boostId: DonateBoostId,
  nowMs = Date.now()
): boolean {
  if (!donate?.activeBoosts) return false;
  return (donate.activeBoosts[boostId] ?? 0) > nowMs;
}

export function getBoostRemainingMs(
  donate: DonateState | undefined,
  boostId: DonateBoostId,
  nowMs = Date.now()
): number {
  if (!donate?.activeBoosts) return 0;
  return Math.max(0, (donate.activeBoosts[boostId] ?? 0) - nowMs);
}

export function hasVipActive(state: Pick<GameState, 'donate'>, nowMs = Date.now()): boolean {
  return isBoostActive(state.donate, 'boost_vip_7d', nowMs);
}

export function getSideJobDurationMultiplier(
  state: Pick<GameState, 'donate'>,
  nowMs = Date.now()
): number {
  return isBoostActive(state.donate, 'boost_job_24h', nowMs)
    ? DONATE_CONFIG.jobBoost.durationMult
    : 1;
}
