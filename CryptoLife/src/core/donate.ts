import type {
  AvatarRarity,
  DonateBoostId,
  DonateState,
  GameState,
  PremiumAvatarDef,
} from '../types/game';

function utcDateKey(nowMs = Date.now()): string {
  const d = new Date(nowMs);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export type DonateCategory = 'avatars' | 'cosmetics' | 'boosts' | 'cash' | 'pass' | 'stars';
export type { DonateBoostId };

export interface DonateSkuDef {
  id: string;
  category: DonateCategory;
  stars: number;
  usdCents: number;
  icon: string;
  ruTitle: string;
  enTitle: string;
  ruDesc: string;
  enDesc: string;
  ruTag?: string;
  enTag?: string;
  rarity?: AvatarRarity;
  /** Exclusive Avatars */
  avatarId?: string;
  /** Cosmetics / Frames */
  cosmeticId?: string;
  messageFrameId?: string;
  previewRingClass?: string;
  previewAccentClass?: string;
  previewBubbleClass?: string;
  /** Soft boosts */
  boostId?: DonateBoostId;
  durationHours?: number;
  extraBoostId?: DonateBoostId;
  extraBoostHours?: number;
  /** Cash packs */
  cashAmount?: number;
  bonusPct?: number;
  /** One-time Starter Pack bundle */
  starterBundle?: boolean;
  /** Season Pass PRO */
  seasonPass?: boolean;
  /** Stars Top-Up Packs */
  starsCredit?: number;
}

export function starsToUsdCents(stars: number): number {
  const s = Math.max(1, Math.round(Number(stars) || 0));
  if (s <= 55) return 99;
  if (s <= 85) return 149;
  if (s <= 115) return 199;
  if (s <= 155) return 299;
  if (s <= 205) return 399;
  if (s <= 265) return 499;
  if (s <= 330) return 599;
  if (s <= 430) return 799;
  if (s <= 550) return 999;
  if (s <= 800) return 1499;
  if (s <= 1200) return 1999;
  if (s <= 1900) return 3499;
  if (s <= 2700) return 4999;
  return 9999;
}

export function formatUsdCents(cents: number): string {
  return `$${(Math.max(0, Math.round(Number(cents) || 0)) / 100).toFixed(2)}`;
}

export const DONATE_CONFIG = {
  /** Daily cap: max cash pack purchases per UTC day */
  maxCashPacksPerUtcDay: 3,
  /** Integer energy & stress cap boosts (+80 max, raising maxed clan cap from 220 to 300) + passive speed/amount boosts */
  focusBoost: {
    maxStressBonus: 25,
    stressReliefSecCut: 10,
    foodFocusBonus: 4,
    sleepFocusBonus: 8,
  },
  energyBoost: {
    maxFocusBonus: 25,
    focusRegenSecCut: 15,
    dayFocusBonus: 6,
    dayStressRelief: 4,
  },
  jobBoost: {
    p2pEdge: 0.01,
    tradeEdge: 0.006,
    foodFocusBonus: 4,
    sleepStressRelief: 4,
  },
  traderBoost: {
    maxFocusBonus: 20,
    maxStressBonus: 20,
    slipCut: 0.15,
    tradeEdge: 0.01,
  },
  vipBoost: {
    maxFocusBonus: 35,
    maxStressBonus: 35,
    dayFocusBonus: 8,
    dayStressRelief: 5,
    tradeEdge: 0.008,
    focusRegenSecCut: 15,
    focusRegenAmountBonus: 1,
    stressReliefSecCut: 5,
    stressReliefAmountBonus: 1,
  },
} as const;

export const PREMIUM_AVATARS: PremiumAvatarDef[] = [
  // --- ILLUSTRATED COLLECTOR PORTRAITS (Optimized WebP 2D art) ---
  {
    id: 'av_star_street_hacker',
    emoji: '🕶️',
    imageUrl: '/src/assets/images/avatar_street_hacker_1796028748646.webp',
    bgClass: 'bg-gradient-to-br from-emerald-950 via-slate-950 to-teal-950',
    accentClass: 'text-emerald-300',
    rarity: 'epic',
    ruTitle: 'Кибер-Хакер',
    enTitle: 'Cyber Hacker',
    ruDesc: 'Ночной скальпер.',
    enDesc: 'Night scalper.',
    stars: 85,
  },
  {
    id: 'av_star_shiba_ronin',
    emoji: '🐕',
    imageUrl: '/src/assets/images/avatar_shiba_ronin_1796028752372.webp',
    bgClass: 'bg-gradient-to-br from-amber-950 via-slate-950 to-orange-950',
    accentClass: 'text-amber-300',
    rarity: 'epic',
    ruTitle: 'Шиба-Ронин',
    enTitle: 'Shiba Ronin',
    ruDesc: 'Уличный мем-трейдер.',
    enDesc: 'Street meme trader.',
    stars: 100,
  },
  {
    id: 'av_star_abyss_whale',
    emoji: '🐋',
    imageUrl: '/src/assets/images/avatar_abyss_whale_1796028750489.webp',
    bgClass: 'bg-gradient-to-br from-cyan-950 via-slate-950 to-blue-950',
    accentClass: 'text-cyan-300',
    rarity: 'legend',
    ruTitle: 'Глубинный Кит',
    enTitle: 'Abyss Whale',
    ruDesc: 'Кит-маркетмейкер.',
    enDesc: 'Market-maker whale.',
    stars: 180,
  },
  {
    id: 'av_star_golden_bull',
    emoji: '🐂',
    imageUrl: '/src/assets/images/avatar_golden_bull_1796028750134.webp',
    bgClass: 'bg-gradient-to-br from-amber-950 via-stone-950 to-yellow-950',
    accentClass: 'text-amber-200',
    rarity: 'legend',
    ruTitle: 'Золотой Бык',
    enTitle: 'Golden Bull',
    ruDesc: 'Символ буллрана.',
    enDesc: 'Bull-run icon.',
    stars: 225,
  },
  {
    id: 'av_star_moon_cosmonaut',
    emoji: '🧑‍🚀',
    imageUrl: '/src/assets/images/avatar_moon_cosmonaut_1796028753748.webp',
    bgClass: 'bg-gradient-to-br from-indigo-950 via-slate-950 to-emerald-950',
    accentClass: 'text-emerald-200',
    rarity: 'legend',
    ruTitle: 'Туземун-Пилот',
    enTitle: 'Moon Pilot',
    ruDesc: 'Курс на орбиту.',
    enDesc: 'Bound for orbit.',
    stars: 270,
  },
  {
    id: 'av_star_satoshi_ghost',
    emoji: '🎭',
    imageUrl: '/src/assets/images/avatar_satoshi_ghost_1796028753453.webp',
    bgClass: 'bg-gradient-to-br from-slate-900 via-emerald-950 to-amber-950',
    accentClass: 'text-amber-200',
    rarity: 'mythic',
    ruTitle: 'Призрак Сатоши',
    enTitle: 'Satoshi Ghost',
    ruDesc: 'Мифическая маска сети.',
    enDesc: 'Mythic genesis mask.',
    stars: 380,
  },

  // --- COLLECTOR EMBLEM AVATARS ---
  {
    id: 'av_star_diamond_hands',
    emoji: '💎',
    bgClass: 'bg-gradient-to-br from-cyan-900/80 via-slate-950 to-sky-900/70',
    accentClass: 'text-cyan-300',
    rarity: 'rare',
    ruTitle: 'Алмазные Руки',
    enTitle: 'Diamond Hands',
    ruDesc: 'Железная выдержка.',
    enDesc: 'Iron hold discipline.',
    stars: 35,
  },
  {
    id: 'av_star_street_wolf',
    emoji: '🐺',
    bgClass: 'bg-gradient-to-br from-slate-800/90 via-slate-950 to-indigo-950',
    accentClass: 'text-sky-300',
    rarity: 'rare',
    ruTitle: 'Волк Района',
    enTitle: 'Street Wolf',
    ruDesc: 'Охотник за сделками.',
    enDesc: 'Sharp deal hunter.',
    stars: 45,
  },
  {
    id: 'av_star_bull_fire',
    emoji: '🔥',
    bgClass: 'bg-gradient-to-br from-orange-950 via-rose-950 to-slate-950',
    accentClass: 'text-orange-300',
    rarity: 'rare',
    ruTitle: 'Пиро-Ликвидатор',
    enTitle: 'Pyro Liquidator',
    ruDesc: 'Мастер фьючерсов.',
    enDesc: 'Futures master.',
    stars: 50,
  },
  {
    id: 'av_star_degen_ape',
    emoji: '🦍',
    bgClass: 'bg-gradient-to-br from-violet-950 via-fuchsia-950/70 to-slate-950',
    accentClass: 'text-fuchsia-300',
    rarity: 'rare',
    ruTitle: 'Альфа-Обезьяна',
    enTitle: 'Alpha Ape',
    ruDesc: 'Классика мем-коинов.',
    enDesc: 'Meme-coin classic.',
    stars: 60,
  },
  {
    id: 'av_star_quantum_owl',
    emoji: '🔮',
    bgClass: 'bg-gradient-to-br from-indigo-950 via-slate-950 to-cyan-950',
    accentClass: 'text-indigo-300',
    rarity: 'rare',
    ruTitle: 'Квантовый Филин',
    enTitle: 'Quantum Owl',
    ruDesc: 'Ночной аналитик.',
    enDesc: 'Night chart analyst.',
    stars: 75,
  },
  {
    id: 'av_star_vip_cat',
    emoji: '😼',
    bgClass: 'bg-gradient-to-br from-amber-900/75 via-slate-950 to-yellow-900/60',
    accentClass: 'text-amber-300',
    rarity: 'epic',
    ruTitle: 'Кот-Миллионер',
    enTitle: 'Millionaire Cat',
    ruDesc: 'Резидент пентхауса.',
    enDesc: 'Penthouse resident.',
    stars: 120,
  },
  {
    id: 'av_star_cyber_samurai',
    emoji: '🗡️',
    bgClass: 'bg-gradient-to-br from-rose-950 via-slate-950 to-fuchsia-950',
    accentClass: 'text-rose-300',
    rarity: 'epic',
    ruTitle: 'Кибер-Самурай',
    enTitle: 'Cyber Samurai',
    ruDesc: 'Холодный скальпинг.',
    enDesc: 'Cold-blooded scalper.',
    stars: 135,
  },
  {
    id: 'av_star_cyber_dragon',
    emoji: '🐉',
    bgClass: 'bg-gradient-to-br from-rose-950 via-red-950/80 to-amber-950/75',
    accentClass: 'text-rose-300',
    rarity: 'epic',
    ruTitle: 'Дракон Биржи',
    enTitle: 'Exchange Dragon',
    ruDesc: 'Хранитель пампов.',
    enDesc: 'Overnight pump guardian.',
    stars: 145,
  },
  {
    id: 'av_star_void_king',
    emoji: '👾',
    bgClass: 'bg-gradient-to-br from-violet-950 via-slate-950 to-emerald-950',
    accentClass: 'text-violet-300',
    rarity: 'legend',
    ruTitle: 'Король Волатильности',
    enTitle: 'Volatility King',
    ruDesc: 'Повелитель свечей.',
    enDesc: 'Ruler of wild candles.',
    stars: 210,
  },
];

export const PREMIUM_AVATAR_MAP: Record<string, PremiumAvatarDef> = Object.fromEntries(
  PREMIUM_AVATARS.map((av) => [av.id, av])
);

export function getPremiumAvatar(avatarValue: string | undefined | null): PremiumAvatarDef | null {
  if (!avatarValue) return null;
  return PREMIUM_AVATAR_MAP[avatarValue] ?? null;
}

export function getAvatarEmoji(avatarValue: string | undefined | null): string {
  if (!avatarValue) return '🥷';
  const prem = PREMIUM_AVATAR_MAP[avatarValue];
  return prem ? prem.emoji : avatarValue;
}

const RARITY_TAG_RU: Record<AvatarRarity, string> = {
  rare: 'Редкий',
  epic: 'Эпик',
  legend: 'Легенда',
  mythic: 'Мифик',
};

const RARITY_TAG_EN: Record<AvatarRarity, string> = {
  rare: 'Rare',
  epic: 'Epic',
  legend: 'Legend',
  mythic: 'Mythic',
};

type RawDonateSkuDef = Omit<DonateSkuDef, 'usdCents'>;

const AVATAR_SKUS: RawDonateSkuDef[] = PREMIUM_AVATARS.map((av) => ({
  id: `sku_${av.id}`,
  category: 'avatars',
  stars: av.stars,
  icon: av.emoji,
  ruTitle: av.ruTitle,
  enTitle: av.enTitle,
  ruDesc: av.ruDesc,
  enDesc: av.enDesc,
  ruTag: RARITY_TAG_RU[av.rarity],
  enTag: RARITY_TAG_EN[av.rarity],
  rarity: av.rarity,
  avatarId: av.id,
  previewAccentClass: av.accentClass,
}));

const RAW_DONATE_CATALOG: RawDonateSkuDef[] = [
  // --- TAB 1: EXCLUSIVE AVATARS (Stars-only) ---
  ...AVATAR_SKUS,

  // --- TAB 2: EXCLUSIVE PROFILE FRAMES (Stars-only) ---
  {
    id: 'sku_cos_cyber',
    category: 'cosmetics',
    stars: 80,
    icon: '⚡',
    ruTitle: 'Неоновый контур',
    enTitle: 'Neon Circuit',
    ruDesc: 'Фиолетово-индиго рамка профиля.',
    enDesc: 'Indigo-violet profile ring.',
    ruTag: 'Редкая',
    enTag: 'Rare',
    cosmeticId: 'cos_star_cyber',
    previewRingClass: 'border-fuchsia-400 ring-2 ring-fuchsia-400/40',
    previewAccentClass: 'text-fuchsia-300',
  },
  {
    id: 'sku_cos_emerald',
    category: 'cosmetics',
    stars: 100,
    icon: '💚',
    ruTitle: 'Изумрудный Бык',
    enTitle: 'Emerald Bull',
    ruDesc: 'Изумрудная оправа зелёных свечей.',
    enDesc: 'Emerald bull-market ring.',
    ruTag: 'Новинка',
    enTag: 'New',
    cosmeticId: 'cos_star_emerald',
    previewRingClass: 'border-emerald-400 ring-2 ring-emerald-400/45',
    previewAccentClass: 'text-emerald-300',
  },
  {
    id: 'sku_cos_crimson',
    category: 'cosmetics',
    stars: 125,
    icon: '🔥',
    ruTitle: 'Пламя Ликвидатора',
    enTitle: 'Liquidator Flame',
    ruDesc: 'Огненно-рубиновая оправа профиля.',
    enDesc: 'Ruby-flame profile ring.',
    ruTag: 'Эпик',
    enTag: 'Epic',
    cosmeticId: 'cos_star_crimson',
    previewRingClass: 'border-rose-400 ring-2 ring-orange-400/45',
    previewAccentClass: 'text-rose-300',
  },
  {
    id: 'sku_cos_oligarch',
    category: 'cosmetics',
    stars: 160,
    icon: '👑',
    ruTitle: 'Аура Олигарха',
    enTitle: 'Oligarch Aura',
    ruDesc: 'Золотая рамка и акцент тега.',
    enDesc: 'Gold frame & tag accent.',
    ruTag: 'Хит',
    enTag: 'Hit',
    cosmeticId: 'cos_star_oligarch',
    previewRingClass: 'border-amber-300 ring-2 ring-amber-400/50',
    previewAccentClass: 'text-amber-300',
  },
  {
    id: 'sku_cos_solar',
    category: 'cosmetics',
    stars: 195,
    icon: '☀️',
    ruTitle: 'Солнечный Импульс',
    enTitle: 'Solar Flare',
    ruDesc: 'Янтарно-солнечное свечение аватара.',
    enDesc: 'Amber-solar avatar ring.',
    ruTag: 'Новинка',
    enTag: 'New',
    cosmeticId: 'cos_star_solar',
    previewRingClass: 'border-orange-300 ring-2 ring-amber-400/50',
    previewAccentClass: 'text-orange-200',
  },
  {
    id: 'sku_cos_obsidian',
    category: 'cosmetics',
    stars: 235,
    icon: '🖤',
    ruTitle: 'Обсидиановый Кит',
    enTitle: 'Obsidian Whale',
    ruDesc: 'Обсидиановая оправа с бирюзой.',
    enDesc: 'Obsidian ring with teal sheen.',
    ruTag: 'Эпик',
    enTag: 'Epic',
    cosmeticId: 'cos_star_obsidian',
    previewRingClass: 'border-teal-300 ring-2 ring-teal-400/45',
    previewAccentClass: 'text-teal-300',
  },
  {
    id: 'sku_cos_prism',
    category: 'cosmetics',
    stars: 295,
    icon: '🌌',
    ruTitle: 'Квантовый Спектр',
    enTitle: 'Quantum Prism',
    ruDesc: 'Сапфирово-индиговый ореол.',
    enDesc: 'Sapphire-indigo halo.',
    ruTag: 'Легенда',
    enTag: 'Legend',
    cosmeticId: 'cos_star_prism',
    previewRingClass: 'border-indigo-300 ring-2 ring-sky-400/50',
    previewAccentClass: 'text-indigo-200',
  },
  {
    id: 'sku_cos_satoshi',
    category: 'cosmetics',
    stars: 390,
    icon: '💠',
    ruTitle: 'Печать Сатоши',
    enTitle: 'Satoshi Crest',
    ruDesc: 'Платиново-изумрудная рамка.',
    enDesc: 'Platinum-emerald crest.',
    ruTag: 'Мифик',
    enTag: 'Mythic',
    cosmeticId: 'cos_star_satoshi',
    previewRingClass: 'border-emerald-300 ring-2 ring-cyan-400/50',
    previewAccentClass: 'text-cyan-200',
  },

  // --- CHAT MESSAGE FRAMES (Stars-only) ---
  {
    id: 'sku_msg_neon',
    category: 'cosmetics',
    stars: 65,
    icon: '💜',
    ruTitle: 'Неоновый импульс',
    enTitle: 'Neon Pulse',
    ruDesc: 'Фиолетово-неоновый стиль в чатах.',
    enDesc: 'Violet-neon chat bubble.',
    ruTag: 'Чат',
    enTag: 'Chat',
    messageFrameId: 'msg_star_neon',
    previewBubbleClass:
      'border-fuchsia-400/70 bg-gradient-to-br from-fuchsia-950/80 via-slate-900/95 to-indigo-950/80 shadow-[0_0_12px_rgba(232,121,249,0.22)]',
    previewAccentClass: 'text-fuchsia-300',
  },
  {
    id: 'sku_msg_plasma',
    category: 'cosmetics',
    stars: 80,
    icon: '⚡',
    ruTitle: 'Плазма-Тренд',
    enTitle: 'Plasma Trend',
    ruDesc: 'Электрический синий стиль в чатах.',
    enDesc: 'Electric sky-blue chat frame.',
    ruTag: 'Чат | Новинка',
    enTag: 'Chat | New',
    messageFrameId: 'msg_star_plasma',
    previewBubbleClass:
      'border-sky-400/80 bg-gradient-to-br from-sky-950/85 via-slate-900/95 to-blue-950/80 shadow-[0_0_12px_rgba(56,189,248,0.24)]',
    previewAccentClass: 'text-sky-300',
  },
  {
    id: 'sku_msg_emerald',
    category: 'cosmetics',
    stars: 95,
    icon: '💹',
    ruTitle: 'Зелёная свеча',
    enTitle: 'Green Candle',
    ruDesc: 'Изумрудный терминальный стиль.',
    enDesc: 'Emerald terminal chat bubble.',
    ruTag: 'Чат',
    enTag: 'Chat',
    messageFrameId: 'msg_star_emerald',
    previewBubbleClass:
      'border-emerald-400/75 bg-gradient-to-br from-emerald-950/85 via-slate-900/95 to-teal-950/80 shadow-[0_0_12px_rgba(52,211,153,0.22)]',
    previewAccentClass: 'text-emerald-300',
  },
  {
    id: 'sku_msg_crimson',
    category: 'cosmetics',
    stars: 135,
    icon: '🔥',
    ruTitle: 'Огонь ликвидации',
    enTitle: 'Liquidation Flame',
    ruDesc: 'Рубиново-огненный стиль чата.',
    enDesc: 'Ruby-ember chat bubble.',
    ruTag: 'Чат',
    enTag: 'Chat',
    messageFrameId: 'msg_star_crimson',
    previewBubbleClass:
      'border-rose-400/80 bg-gradient-to-br from-rose-950/85 via-slate-900/95 to-orange-950/75 shadow-[0_0_12px_rgba(251,113,133,0.25)]',
    previewAccentClass: 'text-rose-300',
  },
  {
    id: 'sku_msg_gold',
    category: 'cosmetics',
    stars: 175,
    icon: '👑',
    ruTitle: 'Золотой тикер',
    enTitle: 'Golden Ticker',
    ruDesc: 'Золотой стиль с короной в чате.',
    enDesc: 'Gold-trimmed chat bubble.',
    ruTag: 'Чат | Хит',
    enTag: 'Chat | Hit',
    messageFrameId: 'msg_star_gold',
    previewBubbleClass:
      'border-amber-300/85 bg-gradient-to-br from-amber-950/80 via-slate-900/95 to-yellow-950/75 shadow-[0_0_14px_rgba(251,191,36,0.25)]',
    previewAccentClass: 'text-amber-300',
  },
  {
    id: 'sku_msg_aurora',
    category: 'cosmetics',
    stars: 205,
    icon: '🌌',
    ruTitle: 'Полярный Памп',
    enTitle: 'Polar Pump',
    ruDesc: 'Сияние изумруда и фиолета.',
    enDesc: 'Emerald-violet aurora bubble.',
    ruTag: 'Чат | Новинка',
    enTag: 'Chat | New',
    messageFrameId: 'msg_star_aurora',
    previewBubbleClass:
      'border-violet-400/85 bg-gradient-to-br from-emerald-950/80 via-slate-900/95 to-violet-950/85 shadow-[0_0_14px_rgba(167,139,250,0.28)]',
    previewAccentClass: 'text-violet-200',
  },
  {
    id: 'sku_msg_obsidian',
    category: 'cosmetics',
    stars: 240,
    icon: '🖤',
    ruTitle: 'Обсидиан VIP',
    enTitle: 'Obsidian VIP',
    ruDesc: 'Чёрно-бирюзовый VIP-стиль.',
    enDesc: 'Dark obsidian VIP bubble.',
    ruTag: 'Чат | Эпик',
    enTag: 'Chat | Epic',
    messageFrameId: 'msg_star_obsidian',
    previewBubbleClass:
      'border-teal-300/80 bg-gradient-to-br from-slate-950 via-slate-900 to-teal-950/85 shadow-[0_0_14px_rgba(45,212,191,0.24)]',
    previewAccentClass: 'text-teal-300',
  },
  {
    id: 'sku_msg_satoshi',
    category: 'cosmetics',
    stars: 350,
    icon: '💠',
    ruTitle: 'Генезис Сатоши',
    enTitle: 'Satoshi Genesis',
    ruDesc: 'Платиново-бирюзовая легенда.',
    enDesc: 'Platinum-cyan legend bubble.',
    ruTag: 'Чат | Легенда',
    enTag: 'Chat | Legend',
    messageFrameId: 'msg_star_satoshi',
    previewBubbleClass:
      'border-cyan-300/90 ring-1 ring-emerald-400/40 bg-gradient-to-br from-cyan-950/85 via-slate-900/95 to-emerald-950/85 shadow-[0_0_16px_rgba(34,211,238,0.28)]',
    previewAccentClass: 'text-cyan-200',
  },

  // --- TAB 3: SOFT INTEGER BOOSTS ---
  {
    id: 'sku_boost_focus_24h',
    category: 'boosts',
    stars: 55,
    icon: '🧠',
    ruTitle: 'Антистресс-пропуск',
    enTitle: 'Calm Stress Pass',
    ruDesc: '+25🧠/max | ⏱️-10с 🧠 | +8⚡/сон | +4⚡/еда',
    enDesc: '+25🧠/max | ⏱️-10s 🧠 | +8⚡/sleep | +4⚡/food',
    ruTag: '24ч',
    enTag: '24h',
    boostId: 'boost_focus_24h',
    durationHours: 24,
  },
  {
    id: 'sku_boost_energy_24h',
    category: 'boosts',
    stars: 65,
    icon: '🔋',
    ruTitle: 'Энерго-резерв',
    enTitle: 'Energy Reserve',
    ruDesc: '+25⚡/max | ⏱️-15с ⚡ | +6⚡/утро | -4🧠/утро',
    enDesc: '+25⚡/max | ⏱️-15s ⚡ | +6⚡/day | -4🧠/day',
    ruTag: '24ч',
    enTag: '24h',
    boostId: 'boost_energy_24h',
    durationHours: 24,
  },
  {
    id: 'sku_boost_job_24h',
    category: 'boosts',
    stars: 80,
    icon: '⚡',
    ruTitle: 'Ритм трейдера',
    enTitle: 'Trader Rhythm',
    ruDesc: '+1% P2P | +0.6% сделка | +4⚡/еда | -4🧠/сон',
    enDesc: '+1% P2P | +0.6% edge | +4⚡/food | -4🧠/sleep',
    ruTag: '24ч',
    enTag: '24h',
    boostId: 'boost_job_24h',
    durationHours: 24,
  },
  {
    id: 'sku_boost_trader_24h',
    category: 'boosts',
    stars: 105,
    icon: '📊',
    ruTitle: 'Терминал PRO-пасс',
    enTitle: 'Terminal PRO Pass',
    ruDesc: '+20⚡/max | +20🧠/max | 🛡️ антипаника | +1% сделка',
    enDesc: '+20⚡/max | +20🧠/max | 🛡️ no panic | +1% edge',
    ruTag: '24ч',
    enTag: '24h',
    boostId: 'boost_trader_24h',
    durationHours: 24,
  },
  {
    id: 'sku_boost_vip_7d',
    category: 'boosts',
    stars: 225,
    icon: '⭐',
    ruTitle: 'VIP-комфорт',
    enTitle: 'VIP Comfort',
    ruDesc: '+35⚡/max | +35🧠/max | +1⚡/пассив | -1🧠/пассив | ⏱️-15с ⚡ | ⏱️-5с 🧠 | +8⚡/утро | -5🧠/утро | +0.8% сделка',
    enDesc: '+35⚡/max | +35🧠/max | +1⚡/regen | -1🧠/regen | ⏱️-15s ⚡ | ⏱️-5s 🧠 | +8⚡/day | -5🧠/day | +0.8% edge',
    ruTag: '7д',
    enTag: '7d',
    boostId: 'boost_vip_7d',
    durationHours: 168,
  },
  {
    id: 'sku_starter_pack',
    category: 'boosts',
    stars: 50,
    icon: '🎒',
    ruTitle: 'Стартовый набор',
    enTitle: 'Starter Bundle',
    ruDesc: '+$1,000 кэша | VIP-комфорт 24ч | Энерго-резерв 24ч (1 раз на аккаунт).',
    enDesc: '+$1,000 cash | 24h VIP Comfort | 24h Energy Reserve (once per account).',
    ruTag: '1 раз',
    enTag: '1-Time',
    starterBundle: true,
    cashAmount: 1000,
    boostId: 'boost_vip_7d',
    durationHours: 24,
    extraBoostId: 'boost_energy_24h',
    extraBoostHours: 24,
  },

  // --- TAB 4: CASH PACKS (Fair-play daily limit) ---
  {
    id: 'sku_cash_micro',
    category: 'cash',
    stars: 25,
    icon: '🪙',
    ruTitle: 'Быстрый кэш',
    enTitle: 'Fast Cash',
    ruDesc: 'Быстрое пополнение на старт.',
    enDesc: 'Quick starter top-up.',
    cashAmount: 90,
  },
  {
    id: 'sku_cash_small',
    category: 'cash',
    stars: 40,
    icon: '💵',
    ruTitle: 'Карманный старт',
    enTitle: 'Pocket Start',
    ruDesc: 'На первые сделки и еду.',
    enDesc: 'For starter trades and food.',
    cashAmount: 150,
  },
  {
    id: 'sku_cash_pro',
    category: 'cash',
    stars: 75,
    icon: '💳',
    ruTitle: 'Портфель скальпера',
    enTitle: 'Scalper Stack',
    ruDesc: 'Бонус +5% к базовому курсу.',
    enDesc: '+5% bonus value.',
    ruTag: '+5%',
    enTag: '+5%',
    cashAmount: 300,
    bonusPct: 5,
  },
  {
    id: 'sku_cash_medium',
    category: 'cash',
    stars: 120,
    icon: '💶',
    ruTitle: 'Рабочий депозит',
    enTitle: 'Trading Deposit',
    ruDesc: 'Бонус +10% к базовому курсу.',
    enDesc: '+10% bonus value.',
    ruTag: '+10%',
    enTag: '+10%',
    cashAmount: 500,
    bonusPct: 10,
  },
  {
    id: 'sku_cash_large',
    category: 'cash',
    stars: 240,
    icon: '💼',
    ruTitle: 'Кейс трейдера',
    enTitle: 'Trader Briefcase',
    ruDesc: 'Бонус +15% к базовому курсу.',
    enDesc: '+15% bonus value.',
    ruTag: '+15%',
    enTag: '+15%',
    cashAmount: 1150,
    bonusPct: 15,
  },
  {
    id: 'sku_cash_whale',
    category: 'cash',
    stars: 480,
    icon: '🏦',
    ruTitle: 'Чемодан кита',
    enTitle: 'Whale Vault',
    ruDesc: 'Бонус +20% к базовому курсу.',
    enDesc: '+20% bonus value.',
    ruTag: '+20%',
    enTag: '+20%',
    cashAmount: 2600,
    bonusPct: 20,
  },
  {
    id: 'sku_cash_fund',
    category: 'cash',
    stars: 750,
    icon: '💎',
    ruTitle: 'Капитал фонда',
    enTitle: 'Fund Capital',
    ruDesc: 'Бонус +25% к базовому курсу.',
    enDesc: '+25% bonus value.',
    ruTag: '+25%',
    enTag: '+25%',
    cashAmount: 4500,
    bonusPct: 25,
  },
  {
    id: 'sku_cash_syndicate',
    category: 'cash',
    stars: 1150,
    icon: '🏛️',
    ruTitle: 'Банк синдиката',
    enTitle: 'Syndicate Bank',
    ruDesc: 'Бонус +30% к базовому курсу.',
    enDesc: '+30% bonus value.',
    ruTag: '+30%',
    enTag: '+30%',
    cashAmount: 7500,
    bonusPct: 30,
  },
  {
    id: 'sku_cash_oligarch',
    category: 'cash',
    stars: 1800,
    icon: '👑',
    ruTitle: 'Сейф олигарха',
    enTitle: 'Oligarch Safe',
    ruDesc: 'Бонус +35% к базовому курсу.',
    enDesc: '+35% bonus value.',
    ruTag: '+35%',
    enTag: '+35%',
    cashAmount: 12600,
    bonusPct: 35,
  },
  {
    id: 'sku_cash_emperor',
    category: 'cash',
    stars: 2500,
    icon: '🚀',
    ruTitle: 'Казна биржи',
    enTitle: 'Exchange Treasury',
    ruDesc: 'Бонус +40% к базовому курсу.',
    enDesc: '+40% bonus value.',
    ruTag: '+40%',
    enTag: '+40%',
    cashAmount: 18750,
    bonusPct: 40,
  },
  {
    id: 'sku_cash_titan',
    category: 'cash',
    stars: 5000,
    icon: '🪐',
    ruTitle: 'Фонд миллиардера',
    enTitle: 'Billionaire Reserve',
    ruDesc: 'Бонус +45% максимальной выгоды для крипто-китов.',
    enDesc: '+45% maximum value for crypto whales.',
    ruTag: '+45%',
    enTag: '+45%',
    cashAmount: 40000,
    bonusPct: 45,
  },

  // --- SEASON PASS PRO (1 per 21-day season) ---
  {
    id: 'sku_season_pass',
    category: 'pass',
    stars: 300,
    icon: '🎖️',
    ruTitle: 'Сезонный пропуск PRO',
    enTitle: 'Season Pass PRO',
    ruDesc: 'Открывает PRO-ветку всех 30 уровней текущего сезона.',
    enDesc: 'Unlocks all 30 PRO reward tiers for the current season.',
    ruTag: 'Сезон',
    enTag: 'Season',
    seasonPass: true,
  },

  // --- STARS TOP-UP PACKS (Direct purchase via YooKassa / Telegram Stars; never shown on Google Play) ---
  {
    id: 'sku_stars_50',
    category: 'stars',
    stars: 50,
    starsCredit: 50,
    icon: '⭐',
    ruTitle: 'Малый пакет звёзд',
    enTitle: 'Starter Stars Pack',
    ruDesc: '+50 ⭐ на баланс Премиум магазина.',
    enDesc: '+50 ⭐ to your Premium Shop balance.',
  },
  {
    id: 'sku_stars_100',
    category: 'stars',
    stars: 100,
    starsCredit: 100,
    icon: '🌟',
    ruTitle: 'Базовый пакет звёзд',
    enTitle: 'Basic Stars Pack',
    ruDesc: '+100 ⭐ на баланс Премиум магазина.',
    enDesc: '+100 ⭐ to your Premium Shop balance.',
    ruTag: 'Хит',
    enTag: 'Popular',
  },
  {
    id: 'sku_stars_250',
    category: 'stars',
    stars: 250,
    starsCredit: 250,
    icon: '✨',
    ruTitle: 'Пакет PRO-трейдера',
    enTitle: 'PRO Stars Pack',
    ruDesc: '+250 ⭐ на баланс Премиум магазина.',
    enDesc: '+250 ⭐ to your Premium Shop balance.',
  },
  {
    id: 'sku_stars_500',
    category: 'stars',
    stars: 500,
    starsCredit: 500,
    icon: '💫',
    ruTitle: 'Кейс звёзд кита',
    enTitle: 'Whale Stars Pack',
    ruDesc: '+500 ⭐ на баланс Премиум магазина.',
    enDesc: '+500 ⭐ to your Premium Shop balance.',
    ruTag: 'Выгода',
    enTag: 'Value',
  },
  {
    id: 'sku_stars_1000',
    category: 'stars',
    stars: 1000,
    starsCredit: 1000,
    icon: '👑',
    ruTitle: 'Сейф звёзд олигарха',
    enTitle: 'Oligarch Stars Vault',
    ruDesc: '+1000 ⭐ на баланс Премиум магазина.',
    enDesc: '+1000 ⭐ to your Premium Shop balance.',
  },
  {
    id: 'sku_stars_2500',
    category: 'stars',
    stars: 2500,
    starsCredit: 2500,
    icon: '🚀',
    ruTitle: 'Казна звёзд биржи',
    enTitle: 'Exchange Stars Treasury',
    ruDesc: '+2500 ⭐ на баланс Премиум магазина одним платежом.',
    enDesc: '+2500 ⭐ to your Premium Shop balance in one payment.',
    ruTag: 'Кит',
    enTag: 'Whale',
  },
  {
    id: 'sku_stars_5000',
    category: 'stars',
    stars: 5000,
    starsCredit: 5000,
    icon: '🪐',
    ruTitle: 'Императорский сейф звёзд',
    enTitle: 'Imperial Stars Vault',
    ruDesc: '+5000 ⭐ на баланс Премиум магазина одним платежом.',
    enDesc: '+5000 ⭐ to your Premium Shop balance in one payment.',
    ruTag: 'Макс',
    enTag: 'Max',
  },
];

export const DONATE_CATALOG: DonateSkuDef[] = RAW_DONATE_CATALOG.map((sku) => ({
  ...sku,
  usdCents: starsToUsdCents(sku.stars),
}));

export const DONATE_SKU_MAP: Record<string, DonateSkuDef> = Object.fromEntries(
  DONATE_CATALOG.map((sku) => [sku.id, sku])
);

export function getDonateSku(skuId: string): DonateSkuDef | null {
  return DONATE_SKU_MAP[skuId] ?? null;
}

export function createInitialDonateState(nowMs = Date.now()): DonateState {
  const today = utcDateKey(nowMs);
  return {
    activeBoosts: {},
    dailyCashPacksDate: today,
    dailyCashPacksCount: 0,
    totalStarsSpent: 0,
    claimedChargeIds: [],
    starsBalance: 0,
    dailyAdsDate: today,
    dailyAdsCount: 0,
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

export function hasSeasonPassPro(state: Pick<GameState, 'donate' | 'activeSeasonNumber'>): boolean {
  return (state.donate?.seasonPassProSeason ?? 0) === state.activeSeasonNumber;
}

export function getSideJobDurationMultiplier(
  _state: Pick<GameState, 'donate'>,
  _nowMs = Date.now()
): number {
  return 1;
}
