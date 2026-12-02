import type { AvatarRarity, DonateState, GameState, PremiumAvatarDef } from '../types/game';

function utcDateKey(nowMs = Date.now()): string {
  const d = new Date(nowMs);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export type DonateCategory = 'avatars' | 'cosmetics' | 'boosts' | 'cash';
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
  /** Cash packs */
  cashAmount?: number;
  bonusPct?: number;
}

export const DONATE_CONFIG = {
  /** Daily cap: max cash pack purchases per UTC day */
  maxCashPacksPerUtcDay: 3,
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

export const PREMIUM_AVATARS: PremiumAvatarDef[] = [
  // --- ILLUSTRATED COLLECTOR PORTRAITS (High-craft 2D art) ---
  {
    id: 'av_star_street_hacker',
    emoji: '🕶️',
    imageUrl: '/src/assets/images/avatar_street_hacker_1796028748646.webp',
    bgClass: 'bg-gradient-to-br from-emerald-950 via-slate-950 to-teal-950',
    accentClass: 'text-emerald-300',
    rarity: 'epic',
    ruTitle: 'Кибер-Хакер',
    enTitle: 'Cyber Hacker',
    ruDesc: 'Ночной скальпер в очках с отражением зелёных свечей.',
    enDesc: 'Night scalper with emerald candlestick visor reflections.',
    stars: 55,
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
    ruDesc: 'Уверенный мем-трейдер в авиаторах и уличном бомбере.',
    enDesc: 'Confident meme trader in aviators and street bomber.',
    stars: 65,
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
    ruDesc: 'Коронованный кит-маркетмейкер, двигающий стаканы одним ордером.',
    enDesc: 'Crowned whale market-maker moving order books solo.',
    stars: 120,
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
    ruDesc: 'Символ вечного буллрана в костюме с Уолл-стрит.',
    enDesc: 'Wall Street bull-run icon with burnished golden horns.',
    stars: 150,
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
    ruDesc: 'Титановый шлем с золотым визором и зелёной ракетой в полёте.',
    enDesc: 'Titanium helmet with golden visor reflecting an emerald rocket.',
    stars: 180,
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
    ruDesc: 'Коллекционная мифическая маска легендарного создателя сети.',
    enDesc: 'Mythic collector mask of the anonymous genesis legend.',
    stars: 250,
  },

  // --- COLLECTOR EMBLEM AVATARS (Styled exclusive badges) ---
  {
    id: 'av_star_diamond_hands',
    emoji: '💎',
    bgClass: 'bg-gradient-to-br from-cyan-900/80 via-slate-950 to-sky-900/70',
    accentClass: 'text-cyan-300',
    rarity: 'rare',
    ruTitle: 'Алмазные Руки',
    enTitle: 'Diamond Hands',
    ruDesc: 'Для тех, кто не сливает на просадке и держит до победного.',
    enDesc: 'For holders who never panic-sell on red candles.',
    stars: 20,
  },
  {
    id: 'av_star_street_wolf',
    emoji: '🐺',
    bgClass: 'bg-gradient-to-br from-slate-800/90 via-slate-950 to-indigo-950',
    accentClass: 'text-sky-300',
    rarity: 'rare',
    ruTitle: 'Волк Района',
    enTitle: 'Street Wolf',
    ruDesc: 'Холодный расчёт на споте и чутье на арбитраж в P2P.',
    enDesc: 'Cold spot discipline and sharp P2P arbitrage instincts.',
    stars: 25,
  },
  {
    id: 'av_star_bull_fire',
    emoji: '🔥',
    bgClass: 'bg-gradient-to-br from-orange-950 via-rose-950 to-slate-950',
    accentClass: 'text-orange-300',
    rarity: 'rare',
    ruTitle: 'Пиро-Ликвидатор',
    enTitle: 'Pyro Liquidator',
    ruDesc: 'Горячий знак фьючерсных мастеров и охотников за шортами.',
    enDesc: 'Fiery emblem for futures pros and short-squeeze hunters.',
    stars: 30,
  },
  {
    id: 'av_star_degen_ape',
    emoji: '🦍',
    bgClass: 'bg-gradient-to-br from-violet-950 via-fuchsia-950/70 to-slate-950',
    accentClass: 'text-fuchsia-300',
    rarity: 'rare',
    ruTitle: 'Альфа-Обезьяна',
    enTitle: 'Alpha Ape',
    ruDesc: 'Классика мем-коинов и безумных иксов в Краше.',
    enDesc: 'Meme-coin classic built for wild x10 runs.',
    stars: 35,
  },
  {
    id: 'av_star_vip_cat',
    emoji: '😼',
    bgClass: 'bg-gradient-to-br from-amber-900/75 via-slate-950 to-yellow-900/60',
    accentClass: 'text-amber-300',
    rarity: 'epic',
    ruTitle: 'Кот-Миллионер',
    enTitle: 'Millionaire Cat',
    ruDesc: 'Самодовольный резидент пентхауса с пассивным доходом.',
    enDesc: 'Smug penthouse resident living off steady yields.',
    stars: 75,
  },
  {
    id: 'av_star_cyber_dragon',
    emoji: '🐉',
    bgClass: 'bg-gradient-to-br from-rose-950 via-red-950/80 to-amber-950/75',
    accentClass: 'text-rose-300',
    rarity: 'epic',
    ruTitle: 'Дракон Биржи',
    enTitle: 'Exchange Dragon',
    ruDesc: 'Хранитель азиатской сессии и редких ночных пампов.',
    enDesc: 'Guardian of the Asian session and overnight pumps.',
    stars: 90,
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

const AVATAR_SKUS: DonateSkuDef[] = PREMIUM_AVATARS.map((av) => ({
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

export const DONATE_CATALOG: DonateSkuDef[] = [
  // --- TAB 1: EXCLUSIVE AVATARS (Stars-only) ---
  ...AVATAR_SKUS,

  // --- TAB 2: EXCLUSIVE COSMETICS / FRAMES (Stars-only) ---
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
    id: 'sku_cos_crimson',
    category: 'cosmetics',
    stars: 80,
    icon: '🔥',
    ruTitle: 'Пламя Ликвидатора',
    enTitle: 'Liquidator Flame',
    ruDesc: 'Огненно-рубиновая оправа для бесстрашных игроков на плечах.',
    enDesc: 'Ruby-flame profile ring for fearless leveraged traders.',
    ruTag: 'Новинка',
    enTag: 'New',
    cosmeticId: 'cos_star_crimson',
    previewRingClass: 'border-rose-400 ring-2 ring-orange-400/45',
    previewAccentClass: 'text-rose-300',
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
    id: 'sku_cos_prism',
    category: 'cosmetics',
    stars: 190,
    icon: '🌌',
    ruTitle: 'Квантовый Спектр',
    enTitle: 'Quantum Prism',
    ruDesc: 'Глубокий сапфирово-индиговый ореол для резидентов высших лиг.',
    enDesc: 'Deep sapphire-indigo halo crafted for top league residents.',
    ruTag: 'Эпик',
    enTag: 'Epic',
    cosmeticId: 'cos_star_prism',
    previewRingClass: 'border-indigo-300 ring-2 ring-sky-400/50',
    previewAccentClass: 'text-indigo-200',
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
  // --- CHAT MESSAGE FRAMES (Stars-only) ---
  {
    id: 'sku_msg_neon',
    category: 'cosmetics',
    stars: 40,
    icon: '💜',
    ruTitle: 'Неоновый импульс',
    enTitle: 'Neon Pulse Bubble',
    ruDesc: 'Фиолетово-неоновая рамка для твоих сообщений в общем, клановом и личном чатах.',
    enDesc: 'Violet-neon message frame in district, clan & direct chats.',
    ruTag: 'Чат',
    enTag: 'Chat',
    messageFrameId: 'msg_star_neon',
    previewBubbleClass: 'border-fuchsia-400/70 bg-gradient-to-br from-fuchsia-950/80 via-slate-900/95 to-indigo-950/80 shadow-[0_0_12px_rgba(232,121,249,0.22)]',
    previewAccentClass: 'text-fuchsia-300',
  },
  {
    id: 'sku_msg_emerald',
    category: 'cosmetics',
    stars: 60,
    icon: '💹',
    ruTitle: 'Зелёная свеча',
    enTitle: 'Green Candle Frame',
    ruDesc: 'Изумрудная терминальная рамка сообщений с мягким биржевым свечением.',
    enDesc: 'Emerald trading-terminal message frame with soft bullish glow.',
    ruTag: 'Чат',
    enTag: 'Chat',
    messageFrameId: 'msg_star_emerald',
    previewBubbleClass: 'border-emerald-400/75 bg-gradient-to-br from-emerald-950/85 via-slate-900/95 to-teal-950/80 shadow-[0_0_12px_rgba(52,211,153,0.22)]',
    previewAccentClass: 'text-emerald-300',
  },
  {
    id: 'sku_msg_crimson',
    category: 'cosmetics',
    stars: 85,
    icon: '🔥',
    ruTitle: 'Огонь ликвидации',
    enTitle: 'Liquidation Flame',
    ruDesc: 'Рубиново-огненная рамка сообщений для тех, кто качает рынок и чат.',
    enDesc: 'Ruby-ember message frame for bold traders making waves in chat.',
    ruTag: 'Чат · Новинка',
    enTag: 'Chat · New',
    messageFrameId: 'msg_star_crimson',
    previewBubbleClass: 'border-rose-400/80 bg-gradient-to-br from-rose-950/85 via-slate-900/95 to-orange-950/75 shadow-[0_0_12px_rgba(251,113,133,0.25)]',
    previewAccentClass: 'text-rose-300',
  },
  {
    id: 'sku_msg_gold',
    category: 'cosmetics',
    stars: 110,
    icon: '👑',
    ruTitle: 'Золотой тикер',
    enTitle: 'Golden Ticker',
    ruDesc: 'Премиальная золотая рамка сообщений со статусной короной в чате.',
    enDesc: 'Premium gold-trimmed chat bubble with crown accent.',
    ruTag: 'Чат · Хит',
    enTag: 'Chat · Hit',
    messageFrameId: 'msg_star_gold',
    previewBubbleClass: 'border-amber-300/85 bg-gradient-to-br from-amber-950/80 via-slate-900/95 to-yellow-950/75 shadow-[0_0_14px_rgba(251,191,36,0.25)]',
    previewAccentClass: 'text-amber-300',
  },
  {
    id: 'sku_msg_obsidian',
    category: 'cosmetics',
    stars: 150,
    icon: '🖤',
    ruTitle: 'Обсидиан VIP',
    enTitle: 'Obsidian VIP',
    ruDesc: 'Строгая чёрно-бирюзовая VIP-рамка с контрастной окантовкой.',
    enDesc: 'Sleek dark obsidian VIP chat frame with crisp teal trim.',
    ruTag: 'Чат · Эпик',
    enTag: 'Chat · Epic',
    messageFrameId: 'msg_star_obsidian',
    previewBubbleClass: 'border-teal-300/80 bg-gradient-to-br from-slate-950 via-slate-900 to-teal-950/85 shadow-[0_0_14px_rgba(45,212,191,0.24)]',
    previewAccentClass: 'text-teal-300',
  },
  {
    id: 'sku_msg_satoshi',
    category: 'cosmetics',
    stars: 220,
    icon: '💠',
    ruTitle: 'Генезис Сатоши',
    enTitle: 'Satoshi Genesis',
    ruDesc: 'Легендарная платиново-бирюзовая рамка сообщений высшей пробы.',
    enDesc: 'Legendary platinum-cyan genesis bubble frame for top collectors.',
    ruTag: 'Чат · Легенда',
    enTag: 'Chat · Legend',
    messageFrameId: 'msg_star_satoshi',
    previewBubbleClass: 'border-cyan-300/90 ring-1 ring-emerald-400/40 bg-gradient-to-br from-cyan-950/85 via-slate-900/95 to-emerald-950/85 shadow-[0_0_16px_rgba(34,211,238,0.28)]',
    previewAccentClass: 'text-cyan-200',
  },

  // --- TAB 3: SOFT BOOSTS (Quality-of-life, no pay-to-win) ---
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

  // --- TAB 4: CASH PACKS (Fair-play daily limit) ---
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
