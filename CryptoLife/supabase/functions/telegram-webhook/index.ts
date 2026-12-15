// Dedicated isolated Telegram Bot & Stars (XTR) Webhook Edge Function.
// Lightweight (~19 KB) for guaranteed <10s SLA on pre_checkout_query & successful_payment.
// Deploy with: supabase functions deploy telegram-webhook --no-verify-jwt

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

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

export const SERVER_STAR_CATALOG: ServerStarSku[] = [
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
    ruDesc: 'Премиум-трек 30 уровней на текущий 21-дневный сезон: бонус кэша, энергия, антистресс и VIP-бусты.',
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
    const prevStarsBal = Math.max(0, Math.floor(Number(donateRaw.starsBalance) || 0));
    donateRaw.starsBalance = prevStarsBal + sku.starsCredit;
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

const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
const botToken = Deno.env.get('TELEGRAM_BOT_TOKEN') || '';
const webhookSecret = Deno.env.get('TELEGRAM_WEBHOOK_SECRET') || '';
const miniAppUrl = (Deno.env.get('MINI_APP_URL') || '').trim().replace(/\/+$/, '');
const allowedOrigins = (Deno.env.get('ALLOWED_ORIGINS') || '')
  .split(',')
  .map((o) => o.trim().replace(/\/+$/, ''))
  .filter(Boolean);

const db = createClient(supabaseUrl, serviceRoleKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const REF_CODE_PATTERN = /^CB-[A-Z0-9]{6}$/;

function normalizeReferralCode(raw: string): string {
  return String(raw || '').trim().toUpperCase().replace(/^REF[_-]/i, '');
}

function generateReferralCode(userId: number): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let h = BigInt(Math.max(1, Math.trunc(userId))) ^ 0x9e3779b97f4a7c15n;
  h = ((h ^ (h >> 30n)) * 0xbf58476d1ce4e5b9n) & 0xffffffffffffffffn;
  h = ((h ^ (h >> 27n)) * 0x94d049bb133111ebn) & 0xffffffffffffffffn;
  h = h ^ (h >> 31n);
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += alphabet[Number(h % 32n)];
    h = h / 32n;
  }
  return `CB-${out}`;
}

function constantTimeEquals(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function callTelegramApi(method: string, payload: Record<string, unknown>): Promise<void> {
  if (!botToken) return;
  await fetch(`https://api.telegram.org/bot${botToken}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  }).catch(() => {});
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

async function sha256HexWebhook(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

Deno.serve(async (request) => {
  if (request.method === 'GET') {
    return json({ ok: true, service: 'telegram-webhook' });
  }
  if (request.method !== 'POST') {
    return json({ error: 'method_not_allowed' }, 405);
  }
  const providedSecret = request.headers.get('x-telegram-bot-api-secret-token') || '';
  if (!botToken || !webhookSecret || !constantTimeEquals(providedSecret, webhookSecret)) {
    return json({ error: 'forbidden' }, 403);
  }

  let update: Record<string, unknown>;
  try {
    update = (await request.json()) as Record<string, unknown>;
  } catch {
    return json({ error: 'invalid_json' }, 400);
  }

  // 1) pre_checkout_query (must answer within 10s!)
  const preCheckout = update.pre_checkout_query as Record<string, unknown> | undefined;
  if (preCheckout && typeof preCheckout.id === 'string') {
    let valid = false;
    let errorMessage = 'Invalid order item or amount.';
    try {
      const meta = JSON.parse(String(preCheckout.invoice_payload || '{}')) as {
        skuId?: string;
        userId?: number;
      };
      const payerId = Number((preCheckout.from as Record<string, unknown> | undefined)?.id);
      const sku = typeof meta.skuId === 'string' ? getServerStarSku(meta.skuId) : null;
      const userId = Number(meta.userId);
      const expectedXtr = sku ? Math.max(1, Math.floor(Number(sku.stars) || 0)) : -1;
      const baseValid =
        Boolean(sku) &&
        preCheckout.currency === 'XTR' &&
        Number(preCheckout.total_amount) === expectedXtr &&
        Number.isSafeInteger(userId) &&
        userId > 0 &&
        payerId === userId;

      if (baseValid && sku) {
        const { data: saveRow } = await db
          .from('saves')
          .select('state')
          .eq('user_id', userId)
          .maybeSingle();
        const check = applyStarPurchaseToSnapshot(
          (saveRow?.state as Record<string, unknown> | null) ?? null,
          sku,
          `pre_${preCheckout.id}`,
          Date.now()
        );
        valid = check.ok;
        if (!check.ok) {
          errorMessage =
            check.error === 'already_owned'
              ? 'You already own this collectible.'
              : check.error === 'daily_cap_reached'
                ? 'Daily cash pack limit (3/day) reached.'
                : 'Item is currently unavailable.';
        }
      }
    } catch {
      valid = false;
    }

    await callTelegramApi('answerPreCheckoutQuery', {
      pre_checkout_query_id: preCheckout.id,
      ok: valid,
      ...(valid ? {} : { error_message: errorMessage }),
    });
    return json({ ok: true });
  }

  // 2) successful_payment -> atomic RPC crediting
  const message = update.message as Record<string, unknown> | undefined;
  const payment = message?.successful_payment as Record<string, unknown> | undefined;
  if (payment && payment.currency === 'XTR') {
    const chargeId = String(payment.telegram_payment_charge_id || '');
    let meta: { skuId?: string; userId?: number } = {};
    try {
      meta = JSON.parse(String(payment.invoice_payload || '{}')) as { skuId?: string; userId?: number };
    } catch {
      return json({ error: 'invalid_payload' }, 400);
    }

    const payerId = Number((message?.from as Record<string, unknown> | undefined)?.id);
    const sku = typeof meta.skuId === 'string' ? getServerStarSku(meta.skuId) : null;
    const userId = Number(meta.userId);

    const expectedPayXtr = sku ? Math.max(1, Math.floor(Number(sku.stars) || 0)) : -1;
    if (
      chargeId &&
      sku &&
      Number.isSafeInteger(userId) &&
      userId > 0 &&
      payerId === userId &&
      Number(payment.total_amount) === expectedPayXtr
    ) {
      await db.from('players').upsert(
        {
          user_id: userId,
          referral_code: generateReferralCode(userId),
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id', ignoreDuplicates: true }
      );

      const { data: saveRow } = await db
        .from('saves')
        .select('state, coins')
        .eq('user_id', userId)
        .maybeSingle();

      const applied = applyStarPurchaseToSnapshot(
        (saveRow?.state as Record<string, unknown> | null) ?? null,
        sku,
        chargeId,
        Date.now()
      );

      if (applied.ok) {
        let syncedStarsBalance = Number((applied.state.donate as Record<string, unknown> | undefined)?.starsBalance) || 0;
        if (sku.starsCredit && sku.starsCredit > 0) {
          const { data: curP } = await db
            .from('players')
            .select('stars_balance')
            .eq('user_id', userId)
            .maybeSingle();
          const nextPStars = Math.max(0, Number(curP?.stars_balance) || 0) + sku.starsCredit;
          await db
            .from('players')
            .update({ stars_balance: nextPStars, updated_at: new Date().toISOString() })
            .eq('user_id', userId);
          syncedStarsBalance = nextPStars;
        }
        const prevDonateObj =
          applied.state.donate && typeof applied.state.donate === 'object'
            ? (applied.state.donate as Record<string, unknown>)
            : {};
        const nextAdminRev = Math.max(0, Math.floor(Number(applied.state.adminRevision) || 0)) + 1;
        const nextSaveSeq = Math.max(0, Math.floor(Number(applied.state.saveSeq) || 0)) + 1;
        const stampedState = {
          ...applied.state,
          adminRevision: nextAdminRev,
          saveSeq: nextSaveSeq,
          donate: {
            ...prevDonateObj,
            starsBalance: syncedStarsBalance,
          },
        };
        const nextCoins = Array.isArray(saveRow?.coins) ? saveRow.coins : [];
        const { error: rpcErr } = await db.rpc('atomic_apply_star_save', {
          p_user_id: userId,
          p_charge_id: chargeId,
          p_sku_id: sku.id,
          p_stars_amount: sku.stars,
          p_next_state: stampedState,
          p_next_coins: nextCoins,
        });
        if (rpcErr) {
          const { data: insertedCharge, error: chargeErr } = await db
            .from('star_purchases')
            .upsert(
              { charge_id: chargeId, user_id: userId, sku_id: sku.id, stars_amount: sku.stars },
              { onConflict: 'charge_id', ignoreDuplicates: true }
            )
            .select('charge_id');
          if (!chargeErr && Array.isArray(insertedCharge) && insertedCharge.length > 0) {
            await db.from('saves').upsert(
              { user_id: userId, state: stampedState, coins: nextCoins, updated_at: new Date().toISOString() },
              { onConflict: 'user_id' }
            );
          }
        }
      }
    }
    return json({ ok: true });
  }

  // 3) Bot /start command
  const text = typeof message?.text === 'string' ? message.text.trim() : '';
  const chatId = Number((message?.chat as Record<string, unknown> | undefined)?.id);
  if (text.startsWith('/start') && Number.isSafeInteger(chatId) && chatId > 0) {
    const startArg = text.slice('/start'.length).trim();

    if (startArg.startsWith('auth_')) {
      const rawCode = startArg.slice('auth_'.length).trim();
      const from = message?.from as Record<string, unknown> | undefined;
      const tgUserId = Number(from?.id);
      if (/^[A-Za-z0-9_-]{16,64}$/.test(rawCode) && Number.isSafeInteger(tgUserId) && tgUserId > 0) {
        const tgUsername = typeof from?.username === 'string' ? from.username.trim().slice(0, 64) : '';
        const tgDisplayName =
          [from?.first_name, from?.last_name]
            .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
            .join(' ')
            .trim()
            .slice(0, 64) ||
          tgUsername ||
          'Player';

        if (rawCode.startsWith('ru_')) {
          const ruBaseUrl = (Deno.env.get('RU_SERVER_URL') || 'https://ru.cryptohobo.ru')
            .trim()
            .replace(/\/+$/, '');
          let bridgeOk = false;
          try {
            const bridgeRes = await fetch(`${ruBaseUrl}/api/auth/telegram-link/bridge-approve`, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'x-telegram-bot-api-secret-token': webhookSecret,
              },
              body: JSON.stringify({
                rawCode,
                tgUserId,
                username: tgUsername,
                displayName: tgDisplayName,
              }),
              signal: AbortSignal.timeout(10_000),
            });
            const bridgeJson = (await bridgeRes.json().catch(() => null)) as { ok?: boolean } | null;
            bridgeOk = Boolean(bridgeRes.ok && bridgeJson?.ok);
          } catch {
            bridgeOk = false;
          }
          await callTelegramApi('sendMessage', {
            chat_id: chatId,
            text: bridgeOk
              ? '✅ Вход в «CryptoHobo» (сервер Москва) подтверждён!\n\nВернись в приложение — твой аккаунт подключится автоматически.'
              : '⚠️ Ссылка для входа на сервер Москва устарела или сервер временно недоступен. Запроси новую в приложении.',
          });
          return json({ ok: true });
        }

        const codeHash = await sha256HexWebhook(rawCode);
        const nowIso = new Date().toISOString();
        const { data: approvedRows, error: approveErr } = await db
          .from('telegram_auth_links')
          .update({
            status: 'approved',
            tg_user_id: tgUserId,
            tg_username: tgUsername || null,
            tg_display_name: tgDisplayName,
          })
          .eq('code_hash', codeHash)
          .eq('status', 'pending')
          .gt('expires_at', nowIso)
          .select('code_hash');

        if (!approveErr && Array.isArray(approvedRows) && approvedRows.length > 0) {
          await callTelegramApi('sendMessage', {
            chat_id: chatId,
            text:
              '✅ Вход в «CryptoHobo» подтверждён!\n\n' +
              'Вернись в приложение — твой аккаунт подключится автоматически.',
          });
        } else {
          const { data: existingRow } = await db
            .from('telegram_auth_links')
            .select('status, tg_user_id, expires_at')
            .eq('code_hash', codeHash)
            .maybeSingle();
          const alreadySameUserApproved =
            existingRow &&
            existingRow.status === 'approved' &&
            Number(existingRow.tg_user_id) === tgUserId &&
            Date.parse(String(existingRow.expires_at || '')) > Date.now();
          await callTelegramApi('sendMessage', {
            chat_id: chatId,
            text: alreadySameUserApproved
              ? '✅ Вход уже подтверждён!\n\nВернись в приложение — твой аккаунт подключится автоматически.'
              : '⚠️ Ссылка для входа устарела или уже использована. Запроси новую в приложении.',
          });
        }
      }
      return json({ ok: true });
    }

    const refCode = normalizeReferralCode(startArg);
    const targetBase = miniAppUrl || allowedOrigins[0] || '';
    const isDeepStartArg = /^(?:race|mafia|bs|src|ref)[_-][A-Za-z0-9_-]{2,48}$/i.test(startArg);
    const launchUrl =
      targetBase && REF_CODE_PATTERN.test(refCode)
        ? `${targetBase}/?ref=${encodeURIComponent(refCode)}`
        : targetBase && isDeepStartArg
          ? `${targetBase}/?startapp=${encodeURIComponent(startArg)}`
          : targetBase;
    if (launchUrl) {
      await callTelegramApi('sendMessage', {
        chat_id: chatId,
        text:
          '📉 Добро пожаловать в «CryptoHobo»!\n\n' +
          'Поднимись с $100 на споте, фьючерсах, P2P и городских подработках до собственного крипто-олимпа.\n\n' +
          'Жми кнопку ниже, чтобы запустить игру 👇',
        reply_markup: {
          inline_keyboard: [[{ text: '🚀 Играть в CryptoHobo', web_app: { url: launchUrl } }]],
        },
      });
    }
  }

  return json({ ok: true });
});
