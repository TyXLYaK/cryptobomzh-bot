// Authoritative server-side Telegram Stars (XTR) catalog & reward application logic.
// Kept self-contained inside supabase/functions/game-api so Deno deploys cleanly,
// and verified against src/core/donate.ts by automated tests in server/schema.test.ts.

export type StarSkuCategory = 'avatars' | 'cosmetics' | 'boosts' | 'cash' | 'pass' | 'stars';
export type StarBoostId =
  | 'boost_focus_24h'
  | 'boost_energy_24h'
  | 'boost_job_24h'
  | 'boost_trader_24h'
  | 'boost_vip_7d';

export interface ServerStarSku {
  id: string;
  category: StarSkuCategory;
  stars: number;
  usdCents: number;
  ruTitle: string;
  ruDesc: string;
  avatarId?: string;
  cosmeticId?: string;
  messageFrameId?: string;
  boostId?: StarBoostId;
  durationHours?: number;
  cashAmount?: number;
  seasonPass?: boolean;
  starsCredit?: number;
}

export const MAX_CASH_PACKS_PER_UTC_DAY = 3;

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

const RAW_SERVER_STAR_CATALOG: Omit<ServerStarSku, 'usdCents'>[] = [
  // Exclusive Collector Avatars
  {
    id: 'sku_av_star_street_hacker',
    category: 'avatars',
    stars: 85,
    ruTitle: 'Кибер-Хакер',
    ruDesc: 'Ночной скальпер.',
    avatarId: 'av_star_street_hacker',
  },
  {
    id: 'sku_av_star_shiba_ronin',
    category: 'avatars',
    stars: 100,
    ruTitle: 'Шиба-Ронин',
    ruDesc: 'Уличный мем-трейдер.',
    avatarId: 'av_star_shiba_ronin',
  },
  {
    id: 'sku_av_star_abyss_whale',
    category: 'avatars',
    stars: 180,
    ruTitle: 'Глубинный Кит',
    ruDesc: 'Кит-маркетмейкер.',
    avatarId: 'av_star_abyss_whale',
  },
  {
    id: 'sku_av_star_golden_bull',
    category: 'avatars',
    stars: 225,
    ruTitle: 'Золотой Бык',
    ruDesc: 'Символ буллрана.',
    avatarId: 'av_star_golden_bull',
  },
  {
    id: 'sku_av_star_moon_cosmonaut',
    category: 'avatars',
    stars: 270,
    ruTitle: 'Туземун-Пилот',
    ruDesc: 'Курс на орбиту.',
    avatarId: 'av_star_moon_cosmonaut',
  },
  {
    id: 'sku_av_star_satoshi_ghost',
    category: 'avatars',
    stars: 380,
    ruTitle: 'Призрак Сатоши',
    ruDesc: 'Мифическая маска сети.',
    avatarId: 'av_star_satoshi_ghost',
  },
  {
    id: 'sku_av_star_diamond_hands',
    category: 'avatars',
    stars: 35,
    ruTitle: 'Алмазные Руки',
    ruDesc: 'Железная выдержка.',
    avatarId: 'av_star_diamond_hands',
  },
  {
    id: 'sku_av_star_street_wolf',
    category: 'avatars',
    stars: 45,
    ruTitle: 'Волк Района',
    ruDesc: 'Охотник за сделками.',
    avatarId: 'av_star_street_wolf',
  },
  {
    id: 'sku_av_star_bull_fire',
    category: 'avatars',
    stars: 50,
    ruTitle: 'Пиро-Ликвидатор',
    ruDesc: 'Мастер фьючерсов.',
    avatarId: 'av_star_bull_fire',
  },
  {
    id: 'sku_av_star_degen_ape',
    category: 'avatars',
    stars: 60,
    ruTitle: 'Альфа-Обезьяна',
    ruDesc: 'Классика мем-коинов.',
    avatarId: 'av_star_degen_ape',
  },
  {
    id: 'sku_av_star_quantum_owl',
    category: 'avatars',
    stars: 75,
    ruTitle: 'Квантовый Филин',
    ruDesc: 'Ночной аналитик.',
    avatarId: 'av_star_quantum_owl',
  },
  {
    id: 'sku_av_star_vip_cat',
    category: 'avatars',
    stars: 120,
    ruTitle: 'Кот-Миллионер',
    ruDesc: 'Резидент пентхауса.',
    avatarId: 'av_star_vip_cat',
  },
  {
    id: 'sku_av_star_cyber_samurai',
    category: 'avatars',
    stars: 135,
    ruTitle: 'Кибер-Самурай',
    ruDesc: 'Холодный скальпинг.',
    avatarId: 'av_star_cyber_samurai',
  },
  {
    id: 'sku_av_star_cyber_dragon',
    category: 'avatars',
    stars: 145,
    ruTitle: 'Дракон Биржи',
    ruDesc: 'Хранитель пампов.',
    avatarId: 'av_star_cyber_dragon',
  },
  {
    id: 'sku_av_star_void_king',
    category: 'avatars',
    stars: 210,
    ruTitle: 'Король Волатильности',
    ruDesc: 'Повелитель свечей.',
    avatarId: 'av_star_void_king',
  },

  // Exclusive Profile Frames
  {
    id: 'sku_cos_cyber',
    category: 'cosmetics',
    stars: 80,
    ruTitle: 'Неоновый контур',
    ruDesc: 'Фиолетово-индиго рамка профиля.',
    cosmeticId: 'cos_star_cyber',
  },
  {
    id: 'sku_cos_emerald',
    category: 'cosmetics',
    stars: 100,
    ruTitle: 'Изумрудный Бык',
    ruDesc: 'Изумрудная оправа зелёных свечей.',
    cosmeticId: 'cos_star_emerald',
  },
  {
    id: 'sku_cos_crimson',
    category: 'cosmetics',
    stars: 125,
    ruTitle: 'Пламя Ликвидатора',
    ruDesc: 'Огненно-рубиновая оправа профиля.',
    cosmeticId: 'cos_star_crimson',
  },
  {
    id: 'sku_cos_oligarch',
    category: 'cosmetics',
    stars: 160,
    ruTitle: 'Аура Олигарха',
    ruDesc: 'Золотая рамка и акцент тега.',
    cosmeticId: 'cos_star_oligarch',
  },
  {
    id: 'sku_cos_solar',
    category: 'cosmetics',
    stars: 195,
    ruTitle: 'Солнечный Импульс',
    ruDesc: 'Янтарно-солнечное свечение аватара.',
    cosmeticId: 'cos_star_solar',
  },
  {
    id: 'sku_cos_obsidian',
    category: 'cosmetics',
    stars: 235,
    ruTitle: 'Обсидиановый Кит',
    ruDesc: 'Обсидиановая оправа с бирюзой.',
    cosmeticId: 'cos_star_obsidian',
  },
  {
    id: 'sku_cos_prism',
    category: 'cosmetics',
    stars: 295,
    ruTitle: 'Квантовый Спектр',
    ruDesc: 'Сапфирово-индиговый ореол.',
    cosmeticId: 'cos_star_prism',
  },
  {
    id: 'sku_cos_satoshi',
    category: 'cosmetics',
    stars: 390,
    ruTitle: 'Печать Сатоши',
    ruDesc: 'Платиново-изумрудная рамка.',
    cosmeticId: 'cos_star_satoshi',
  },

  // Exclusive Chat Message Frames
  {
    id: 'sku_msg_neon',
    category: 'cosmetics',
    stars: 65,
    ruTitle: 'Неоновый импульс',
    ruDesc: 'Фиолетово-неоновый стиль в чатах.',
    messageFrameId: 'msg_star_neon',
  },
  {
    id: 'sku_msg_plasma',
    category: 'cosmetics',
    stars: 80,
    ruTitle: 'Плазма-Тренд',
    ruDesc: 'Электрический синий стиль в чатах.',
    messageFrameId: 'msg_star_plasma',
  },
  {
    id: 'sku_msg_emerald',
    category: 'cosmetics',
    stars: 95,
    ruTitle: 'Зелёная свеча',
    ruDesc: 'Изумрудный терминальный стиль.',
    messageFrameId: 'msg_star_emerald',
  },
  {
    id: 'sku_msg_crimson',
    category: 'cosmetics',
    stars: 135,
    ruTitle: 'Огонь ликвидации',
    ruDesc: 'Рубиново-огненный стиль чата.',
    messageFrameId: 'msg_star_crimson',
  },
  {
    id: 'sku_msg_gold',
    category: 'cosmetics',
    stars: 175,
    ruTitle: 'Золотой тикер',
    ruDesc: 'Золотой стиль с короной в чате.',
    messageFrameId: 'msg_star_gold',
  },
  {
    id: 'sku_msg_aurora',
    category: 'cosmetics',
    stars: 205,
    ruTitle: 'Полярный Памп',
    ruDesc: 'Сияние изумруда и фиолета.',
    messageFrameId: 'msg_star_aurora',
  },
  {
    id: 'sku_msg_obsidian',
    category: 'cosmetics',
    stars: 240,
    ruTitle: 'Обсидиан VIP',
    ruDesc: 'Чёрно-бирюзовый VIP-стиль.',
    messageFrameId: 'msg_star_obsidian',
  },
  {
    id: 'sku_msg_satoshi',
    category: 'cosmetics',
    stars: 350,
    ruTitle: 'Генезис Сатоши',
    ruDesc: 'Платиново-бирюзовая легенда.',
    messageFrameId: 'msg_star_satoshi',
  },

  // Soft Integer Boosts
  {
    id: 'sku_boost_focus_24h',
    category: 'boosts',
    stars: 55,
    ruTitle: 'Антистресс-пропуск',
    ruDesc: '+25🧠/max · ⏱️-10с 🧠 · +8⚡/сон · +4⚡/еда',
    boostId: 'boost_focus_24h',
    durationHours: 24,
  },
  {
    id: 'sku_boost_energy_24h',
    category: 'boosts',
    stars: 65,
    ruTitle: 'Энерго-резерв',
    ruDesc: '+25⚡/max · ⏱️-15с ⚡ · +6⚡/утро · -4🧠/утро',
    boostId: 'boost_energy_24h',
    durationHours: 24,
  },
  {
    id: 'sku_boost_job_24h',
    category: 'boosts',
    stars: 80,
    ruTitle: 'Ритм трейдера',
    ruDesc: '+1% P2P · +0.6% сделка · +4⚡/еда · -4🧠/сон',
    boostId: 'boost_job_24h',
    durationHours: 24,
  },
  {
    id: 'sku_boost_trader_24h',
    category: 'boosts',
    stars: 105,
    ruTitle: 'Терминал PRO-пасс',
    ruDesc: '+20⚡/max · +20🧠/max · 🛡️ антипаника · +1% сделка',
    boostId: 'boost_trader_24h',
    durationHours: 24,
  },
  {
    id: 'sku_boost_vip_7d',
    category: 'boosts',
    stars: 225,
    ruTitle: 'VIP-комфорт',
    ruDesc: '+35⚡/max · +35🧠/max · +1⚡/пассив · -1🧠/пассив · ⏱️-15с ⚡ · ⏱️-5с 🧠 · +8⚡/утро · -5🧠/утро · +0.8% сделка',
    boostId: 'boost_vip_7d',
    durationHours: 168,
  },

  // Cash Packs
  {
    id: 'sku_cash_micro',
    category: 'cash',
    stars: 25,
    ruTitle: 'Быстрый кэш',
    ruDesc: 'Быстрое пополнение на старт.',
    cashAmount: 90,
  },
  {
    id: 'sku_cash_small',
    category: 'cash',
    stars: 40,
    ruTitle: 'Карманный старт',
    ruDesc: 'На первые сделки и еду.',
    cashAmount: 150,
  },
  {
    id: 'sku_cash_pro',
    category: 'cash',
    stars: 75,
    ruTitle: 'Портфель скальпера',
    ruDesc: 'Бонус +5% к базовому курсу.',
    cashAmount: 300,
  },
  {
    id: 'sku_cash_medium',
    category: 'cash',
    stars: 120,
    ruTitle: 'Рабочий депозит',
    ruDesc: 'Бонус +10% к базовому курсу.',
    cashAmount: 500,
  },
  {
    id: 'sku_cash_large',
    category: 'cash',
    stars: 240,
    ruTitle: 'Кейс трейдера',
    ruDesc: 'Бонус +15% к базовому курсу.',
    cashAmount: 1150,
  },
  {
    id: 'sku_cash_whale',
    category: 'cash',
    stars: 480,
    ruTitle: 'Чемодан кита',
    ruDesc: 'Бонус +20% к базовому курсу.',
    cashAmount: 2600,
  },
  {
    id: 'sku_cash_fund',
    category: 'cash',
    stars: 750,
    ruTitle: 'Капитал фонда',
    ruDesc: 'Бонус +25% к базовому курсу.',
    cashAmount: 4500,
  },
  {
    id: 'sku_cash_syndicate',
    category: 'cash',
    stars: 1150,
    ruTitle: 'Банк синдиката',
    ruDesc: 'Бонус +30% к базовому курсу.',
    cashAmount: 7500,
  },
  {
    id: 'sku_cash_oligarch',
    category: 'cash',
    stars: 1800,
    ruTitle: 'Сейф олигарха',
    ruDesc: 'Бонус +35% к базовому курсу.',
    cashAmount: 12600,
  },
  {
    id: 'sku_cash_emperor',
    category: 'cash',
    stars: 2500,
    ruTitle: 'Казна биржи',
    ruDesc: 'Бонус +40% к базовому курсу.',
    cashAmount: 18750,
  },
  {
    id: 'sku_cash_titan',
    category: 'cash',
    stars: 5000,
    ruTitle: 'Фонд миллиардера',
    ruDesc: 'Бонус +45% максимальной выгоды для крипто-китов.',
    cashAmount: 40000,
  },
  // Season Pass PRO
  {
    id: 'sku_season_pass',
    category: 'pass',
    stars: 300,
    ruTitle: 'Сезонный пропуск PRO',
    ruDesc: 'Открывает PRO-ветку всех 30 уровней текущего сезона.',
    seasonPass: true,
  },
  // Stars Top-Up Packs
  {
    id: 'sku_stars_50',
    category: 'stars',
    stars: 50,
    starsCredit: 50,
    ruTitle: 'Малый пакет звёзд',
    ruDesc: '+50 ⭐ на баланс Премиум магазина.',
  },
  {
    id: 'sku_stars_100',
    category: 'stars',
    stars: 100,
    starsCredit: 100,
    ruTitle: 'Базовый пакет звёзд',
    ruDesc: '+100 ⭐ на баланс Премиум магазина.',
  },
  {
    id: 'sku_stars_250',
    category: 'stars',
    stars: 250,
    starsCredit: 250,
    ruTitle: 'Пакет PRO-трейдера',
    ruDesc: '+250 ⭐ на баланс Премиум магазина.',
  },
  {
    id: 'sku_stars_500',
    category: 'stars',
    stars: 500,
    starsCredit: 500,
    ruTitle: 'Кейс звёзд кита',
    ruDesc: '+500 ⭐ на баланс Премиум магазина.',
  },
  {
    id: 'sku_stars_1000',
    category: 'stars',
    stars: 1000,
    starsCredit: 1000,
    ruTitle: 'Сейф звёзд олигарха',
    ruDesc: '+1000 ⭐ на баланс Премиум магазина.',
  },
  {
    id: 'sku_stars_2500',
    category: 'stars',
    stars: 2500,
    starsCredit: 2500,
    ruTitle: 'Казна звёзд биржи',
    ruDesc: '+2500 ⭐ на баланс Премиум магазина одним платежом.',
  },
  {
    id: 'sku_stars_5000',
    category: 'stars',
    stars: 5000,
    starsCredit: 5000,
    ruTitle: 'Императорский сейф звёзд',
    ruDesc: '+5000 ⭐ на баланс Премиум магазина одним платежом.',
  },
];

export const SERVER_STAR_CATALOG: ServerStarSku[] = RAW_SERVER_STAR_CATALOG.map((item) => ({
  ...item,
  usdCents: starsToUsdCents(item.stars),
}));

export const SERVER_STAR_MAP: Record<string, ServerStarSku> = Object.fromEntries(
  SERVER_STAR_CATALOG.map((item) => [item.id, item])
);

export function getServerStarSku(skuId: string): ServerStarSku | null {
  return SERVER_STAR_MAP[skuId] ?? null;
}

export function utcDateKey(nowMs = Date.now()): string {
  const d = new Date(nowMs);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export interface StarApplyResult {
  ok: boolean;
  error?: string;
  state: Record<string, unknown>;
}

/**
 * Validates and applies a verified Telegram Stars purchase onto a player's saved JSON state.
 * Mirrors `applyVerifiedStarPurchase` in `src/core/commands.ts`.
 */
export function applyStarPurchaseToSnapshot(
  rawState: Record<string, unknown> | null | undefined,
  sku: ServerStarSku,
  chargeId: string,
  nowMs = Date.now()
): StarApplyResult {
  const base: Record<string, unknown> =
    rawState && typeof rawState === 'object' && !Array.isArray(rawState)
      ? structuredClone(rawState)
      : {};

  const donateRaw =
    base.donate && typeof base.donate === 'object' && !Array.isArray(base.donate)
      ? (base.donate as Record<string, unknown>)
      : {};

  const claimedChargeIds = Array.isArray(donateRaw.claimedChargeIds)
    ? donateRaw.claimedChargeIds.filter((x): x is string => typeof x === 'string')
    : [];

  if (claimedChargeIds.includes(chargeId)) {
    return { ok: false, error: 'Покупка уже начислена.', state: base };
  }

  const unlockedAvatars = Array.from(
    new Set([
      ...(Array.isArray(base.unlockedAvatars)
        ? base.unlockedAvatars.filter((x): x is string => typeof x === 'string')
        : []),
      ...(Array.isArray(base.ownedAvatars)
        ? base.ownedAvatars.filter((x): x is string => typeof x === 'string')
        : []),
    ])
  );
  const unlockedCosmetics = Array.from(
    new Set([
      'cos_default',
      ...(Array.isArray(base.unlockedCosmetics)
        ? base.unlockedCosmetics.filter((x): x is string => typeof x === 'string')
        : []),
      ...(Array.isArray(base.ownedCosmetics)
        ? base.ownedCosmetics.filter((x): x is string => typeof x === 'string')
        : []),
    ])
  );
  const unlockedMessageFrames = Array.isArray(base.unlockedMessageFrames)
    ? Array.from(new Set(['msg_default', ...base.unlockedMessageFrames.filter((x): x is string => typeof x === 'string')]))
    : ['msg_default'];

  const activeBoostsRaw =
    donateRaw.activeBoosts &&
    typeof donateRaw.activeBoosts === 'object' &&
    !Array.isArray(donateRaw.activeBoosts)
      ? { ...(donateRaw.activeBoosts as Record<string, number>) }
      : {};

  const todayUtc = utcDateKey(nowMs);
  const dailyDate = typeof donateRaw.dailyCashPacksDate === 'string' ? donateRaw.dailyCashPacksDate : todayUtc;
  let dailyCount =
    dailyDate === todayUtc && typeof donateRaw.dailyCashPacksCount === 'number'
      ? Math.max(0, Math.floor(donateRaw.dailyCashPacksCount))
      : 0;

  if (sku.category === 'avatars' && sku.avatarId) {
    if (unlockedAvatars.includes(sku.avatarId)) {
      return { ok: false, error: 'Этот аватар уже открыт в твоём профиле.', state: base };
    }
    unlockedAvatars.push(sku.avatarId);
    base.unlockedAvatars = unlockedAvatars;
    base.ownedAvatars = unlockedAvatars;
    base.avatar = sku.avatarId;
  } else if (sku.category === 'cosmetics' && sku.messageFrameId) {
    if (unlockedMessageFrames.includes(sku.messageFrameId)) {
      return { ok: false, error: 'Эта рамка сообщений уже открыта в твоём профиле.', state: base };
    }
    unlockedMessageFrames.push(sku.messageFrameId);
    base.unlockedMessageFrames = unlockedMessageFrames;
    base.equippedMessageFrameId = sku.messageFrameId;
  } else if (sku.category === 'cosmetics' && sku.cosmeticId) {
    if (unlockedCosmetics.includes(sku.cosmeticId)) {
      return { ok: false, error: 'Эта рамка уже открыта в твоём профиле.', state: base };
    }
    unlockedCosmetics.push(sku.cosmeticId);
    base.unlockedCosmetics = unlockedCosmetics;
    base.ownedCosmetics = unlockedCosmetics;
    base.equippedCosmeticId = sku.cosmeticId;
    base.equippedCosmetic = sku.cosmeticId;
  } else if (sku.category === 'boosts' && sku.boostId && sku.durationHours) {
    const curExpiry = Number(activeBoostsRaw[sku.boostId] || 0);
    const startFrom = curExpiry > nowMs ? curExpiry : nowMs;
    activeBoostsRaw[sku.boostId] = startFrom + sku.durationHours * 3_600_000;
  } else if (sku.category === 'cash' && sku.cashAmount) {
    if (dailyCount >= MAX_CASH_PACKS_PER_UTC_DAY) {
      return {
        ok: false,
        error: `Достигнут дневной лимит пакетов валюты (${MAX_CASH_PACKS_PER_UTC_DAY}/день).`,
        state: base,
      };
    }
    dailyCount += 1;
    const prevBalance = typeof base.balance === 'number' && Number.isFinite(base.balance) ? base.balance : 100;
    base.balance = Number((prevBalance + sku.cashAmount).toFixed(2));
  } else if (sku.category === 'pass' && sku.seasonPass) {
    const SEASON_EPOCH_MS = Date.UTC(2026, 10, 16, 0, 0, 0);
    const curSeason = Math.floor(Math.max(0, nowMs - SEASON_EPOCH_MS) / (21 * 86_400_000)) + 1;
    const activePassSeason = Math.floor(Number(donateRaw.seasonPassProSeason) || 0);
    if (activePassSeason === curSeason) {
      return { ok: false, error: 'Сезонный пропуск PRO уже активен в этом сезоне.', state: base };
    }
    donateRaw.seasonPassProSeason = curSeason;
    base.activeSeasonNumber = Math.max(Number(base.activeSeasonNumber) || 0, curSeason);
  } else if (sku.category === 'stars' && sku.starsCredit) {
    const prevWallet =
      typeof donateRaw.starsBalance === 'number' && Number.isFinite(donateRaw.starsBalance)
        ? Math.max(0, Math.floor(donateRaw.starsBalance))
        : 0;
    donateRaw.starsBalance = prevWallet + sku.starsCredit;
  } else {
    return { ok: false, error: 'Некорректный товар.', state: base };
  }

  const prevStars =
    typeof donateRaw.totalStarsSpent === 'number' && Number.isFinite(donateRaw.totalStarsSpent)
      ? donateRaw.totalStarsSpent
      : 0;

  base.donate = {
    ...donateRaw,
    activeBoosts: activeBoostsRaw,
    dailyCashPacksDate: todayUtc,
    dailyCashPacksCount: dailyCount,
    totalStarsSpent: prevStars + (sku.category === 'stars' ? 0 : sku.stars),
    claimedChargeIds: [...claimedChargeIds, chargeId].slice(-50),
  };

  return { ok: true, state: base };
}
