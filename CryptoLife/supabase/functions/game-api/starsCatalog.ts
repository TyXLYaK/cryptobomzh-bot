// Authoritative server-side Telegram Stars (XTR) catalog & reward application logic.
// Kept self-contained inside supabase/functions/game-api so Deno deploys cleanly,
// and verified against src/core/donate.ts by automated tests in server/schema.test.ts.

export type StarSkuCategory = 'avatars' | 'cosmetics' | 'boosts' | 'cash';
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
}

export const MAX_CASH_PACKS_PER_UTC_DAY = 3;

export const SERVER_STAR_CATALOG: ServerStarSku[] = [
  // Exclusive Collector Avatars
  {
    id: 'sku_av_star_street_hacker',
    category: 'avatars',
    stars: 55,
    ruTitle: 'Кибер-Хакер',
    ruDesc: 'Ночной скальпер.',
    avatarId: 'av_star_street_hacker',
  },
  {
    id: 'sku_av_star_shiba_ronin',
    category: 'avatars',
    stars: 65,
    ruTitle: 'Шиба-Ронин',
    ruDesc: 'Уличный мем-трейдер.',
    avatarId: 'av_star_shiba_ronin',
  },
  {
    id: 'sku_av_star_abyss_whale',
    category: 'avatars',
    stars: 120,
    ruTitle: 'Глубинный Кит',
    ruDesc: 'Кит-маркетмейкер.',
    avatarId: 'av_star_abyss_whale',
  },
  {
    id: 'sku_av_star_golden_bull',
    category: 'avatars',
    stars: 150,
    ruTitle: 'Золотой Бык',
    ruDesc: 'Символ буллрана.',
    avatarId: 'av_star_golden_bull',
  },
  {
    id: 'sku_av_star_moon_cosmonaut',
    category: 'avatars',
    stars: 180,
    ruTitle: 'Туземун-Пилот',
    ruDesc: 'Курс на орбиту.',
    avatarId: 'av_star_moon_cosmonaut',
  },
  {
    id: 'sku_av_star_satoshi_ghost',
    category: 'avatars',
    stars: 250,
    ruTitle: 'Призрак Сатоши',
    ruDesc: 'Мифическая маска сети.',
    avatarId: 'av_star_satoshi_ghost',
  },
  {
    id: 'sku_av_star_diamond_hands',
    category: 'avatars',
    stars: 20,
    ruTitle: 'Алмазные Руки',
    ruDesc: 'Железная выдержка.',
    avatarId: 'av_star_diamond_hands',
  },
  {
    id: 'sku_av_star_street_wolf',
    category: 'avatars',
    stars: 25,
    ruTitle: 'Волк Района',
    ruDesc: 'Охотник за сделками.',
    avatarId: 'av_star_street_wolf',
  },
  {
    id: 'sku_av_star_bull_fire',
    category: 'avatars',
    stars: 30,
    ruTitle: 'Пиро-Ликвидатор',
    ruDesc: 'Мастер фьючерсов.',
    avatarId: 'av_star_bull_fire',
  },
  {
    id: 'sku_av_star_degen_ape',
    category: 'avatars',
    stars: 35,
    ruTitle: 'Альфа-Обезьяна',
    ruDesc: 'Классика мем-коинов.',
    avatarId: 'av_star_degen_ape',
  },
  {
    id: 'sku_av_star_quantum_owl',
    category: 'avatars',
    stars: 45,
    ruTitle: 'Квантовый Филин',
    ruDesc: 'Ночной аналитик.',
    avatarId: 'av_star_quantum_owl',
  },
  {
    id: 'sku_av_star_vip_cat',
    category: 'avatars',
    stars: 75,
    ruTitle: 'Кот-Миллионер',
    ruDesc: 'Резидент пентхауса.',
    avatarId: 'av_star_vip_cat',
  },
  {
    id: 'sku_av_star_cyber_samurai',
    category: 'avatars',
    stars: 85,
    ruTitle: 'Кибер-Самурай',
    ruDesc: 'Холодный скальпинг.',
    avatarId: 'av_star_cyber_samurai',
  },
  {
    id: 'sku_av_star_cyber_dragon',
    category: 'avatars',
    stars: 90,
    ruTitle: 'Дракон Биржи',
    ruDesc: 'Хранитель пампов.',
    avatarId: 'av_star_cyber_dragon',
  },
  {
    id: 'sku_av_star_void_king',
    category: 'avatars',
    stars: 135,
    ruTitle: 'Король Волатильности',
    ruDesc: 'Повелитель свечей.',
    avatarId: 'av_star_void_king',
  },

  // Exclusive Profile Frames
  {
    id: 'sku_cos_cyber',
    category: 'cosmetics',
    stars: 50,
    ruTitle: 'Неоновый контур',
    ruDesc: 'Фиолетово-индиго рамка профиля.',
    cosmeticId: 'cos_star_cyber',
  },
  {
    id: 'sku_cos_emerald',
    category: 'cosmetics',
    stars: 65,
    ruTitle: 'Изумрудный Бык',
    ruDesc: 'Изумрудная оправа зелёных свечей.',
    cosmeticId: 'cos_star_emerald',
  },
  {
    id: 'sku_cos_crimson',
    category: 'cosmetics',
    stars: 80,
    ruTitle: 'Пламя Ликвидатора',
    ruDesc: 'Огненно-рубиновая оправа профиля.',
    cosmeticId: 'cos_star_crimson',
  },
  {
    id: 'sku_cos_oligarch',
    category: 'cosmetics',
    stars: 100,
    ruTitle: 'Аура Олигарха',
    ruDesc: 'Золотая рамка и акцент тега.',
    cosmeticId: 'cos_star_oligarch',
  },
  {
    id: 'sku_cos_solar',
    category: 'cosmetics',
    stars: 125,
    ruTitle: 'Солнечный Импульс',
    ruDesc: 'Янтарно-солнечное свечение аватара.',
    cosmeticId: 'cos_star_solar',
  },
  {
    id: 'sku_cos_obsidian',
    category: 'cosmetics',
    stars: 150,
    ruTitle: 'Обсидиановый Кит',
    ruDesc: 'Обсидиановая оправа с бирюзой.',
    cosmeticId: 'cos_star_obsidian',
  },
  {
    id: 'sku_cos_prism',
    category: 'cosmetics',
    stars: 190,
    ruTitle: 'Квантовый Спектр',
    ruDesc: 'Сапфирово-индиговый ореол.',
    cosmeticId: 'cos_star_prism',
  },
  {
    id: 'sku_cos_satoshi',
    category: 'cosmetics',
    stars: 250,
    ruTitle: 'Печать Сатоши',
    ruDesc: 'Платиново-изумрудная рамка.',
    cosmeticId: 'cos_star_satoshi',
  },

  // Exclusive Chat Message Frames
  {
    id: 'sku_msg_neon',
    category: 'cosmetics',
    stars: 40,
    ruTitle: 'Неоновый импульс',
    ruDesc: 'Фиолетово-неоновый стиль в чатах.',
    messageFrameId: 'msg_star_neon',
  },
  {
    id: 'sku_msg_plasma',
    category: 'cosmetics',
    stars: 50,
    ruTitle: 'Плазма-Тренд',
    ruDesc: 'Электрический синий стиль в чатах.',
    messageFrameId: 'msg_star_plasma',
  },
  {
    id: 'sku_msg_emerald',
    category: 'cosmetics',
    stars: 60,
    ruTitle: 'Зелёная свеча',
    ruDesc: 'Изумрудный терминальный стиль.',
    messageFrameId: 'msg_star_emerald',
  },
  {
    id: 'sku_msg_crimson',
    category: 'cosmetics',
    stars: 85,
    ruTitle: 'Огонь ликвидации',
    ruDesc: 'Рубиново-огненный стиль чата.',
    messageFrameId: 'msg_star_crimson',
  },
  {
    id: 'sku_msg_gold',
    category: 'cosmetics',
    stars: 110,
    ruTitle: 'Золотой тикер',
    ruDesc: 'Золотой стиль с короной в чате.',
    messageFrameId: 'msg_star_gold',
  },
  {
    id: 'sku_msg_aurora',
    category: 'cosmetics',
    stars: 130,
    ruTitle: 'Полярный Памп',
    ruDesc: 'Сияние изумруда и фиолета.',
    messageFrameId: 'msg_star_aurora',
  },
  {
    id: 'sku_msg_obsidian',
    category: 'cosmetics',
    stars: 150,
    ruTitle: 'Обсидиан VIP',
    ruDesc: 'Чёрно-бирюзовый VIP-стиль.',
    messageFrameId: 'msg_star_obsidian',
  },
  {
    id: 'sku_msg_satoshi',
    category: 'cosmetics',
    stars: 220,
    ruTitle: 'Генезис Сатоши',
    ruDesc: 'Платиново-бирюзовая легенда.',
    messageFrameId: 'msg_star_satoshi',
  },

  // Soft Integer Boosts
  {
    id: 'sku_boost_focus_24h',
    category: 'boosts',
    stars: 35,
    ruTitle: 'Антистресс-пропуск',
    ruDesc: '+10 лимит стресса · +8⚡ сон · +4⚡ еда',
    boostId: 'boost_focus_24h',
    durationHours: 24,
  },
  {
    id: 'sku_boost_energy_24h',
    category: 'boosts',
    stars: 40,
    ruTitle: 'Энерго-резерв',
    ruDesc: '+10 лимит энергии · +6⚡ и -4🧠 каждое утро',
    boostId: 'boost_energy_24h',
    durationHours: 24,
  },
  {
    id: 'sku_boost_job_24h',
    category: 'boosts',
    stars: 50,
    ruTitle: 'Турбо-смены',
    ruDesc: 'Смены на 20% быстрее · оплата +12%',
    boostId: 'boost_job_24h',
    durationHours: 24,
  },
  {
    id: 'sku_boost_trader_24h',
    category: 'boosts',
    stars: 65,
    ruTitle: 'Терминал PRO-пасс',
    ruDesc: '+6 лимит ⚡ · +6 лимит 🧠 · защита от паники',
    boostId: 'boost_trader_24h',
    durationHours: 24,
  },
  {
    id: 'sku_boost_vip_7d',
    category: 'boosts',
    stars: 140,
    ruTitle: 'VIP-комфорт',
    ruDesc: '+10 лимит ⚡ и 🧠 · +8⚡/-5🧠 утром · +10% смены · ★ VIP',
    boostId: 'boost_vip_7d',
    durationHours: 168,
  },

  // Cash Packs
  {
    id: 'sku_cash_small',
    category: 'cash',
    stars: 25,
    ruTitle: 'Карманный старт',
    ruDesc: 'На первые сделки и еду.',
    cashAmount: 150,
  },
  {
    id: 'sku_cash_pro',
    category: 'cash',
    stars: 45,
    ruTitle: 'Портфель скальпера',
    ruDesc: 'Бонус +5% к базовому курсу.',
    cashAmount: 280,
  },
  {
    id: 'sku_cash_medium',
    category: 'cash',
    stars: 75,
    ruTitle: 'Рабочий депозит',
    ruDesc: 'Бонус +10% к базовому курсу.',
    cashAmount: 500,
  },
  {
    id: 'sku_cash_large',
    category: 'cash',
    stars: 150,
    ruTitle: 'Кейс трейдера',
    ruDesc: 'Бонус +15% к базовому курсу.',
    cashAmount: 1150,
  },
  {
    id: 'sku_cash_whale',
    category: 'cash',
    stars: 300,
    ruTitle: 'Чемодан кита',
    ruDesc: 'Бонус +20% максимальной выгоды.',
    cashAmount: 2600,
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
  } else {
    return { ok: false, error: 'Некорректный товар.', state: base };
  }

  const prevStars =
    typeof donateRaw.totalStarsSpent === 'number' && Number.isFinite(donateRaw.totalStarsSpent)
      ? donateRaw.totalStarsSpent
      : 0;

  base.donate = {
    activeBoosts: activeBoostsRaw,
    dailyCashPacksDate: todayUtc,
    dailyCashPacksCount: dailyCount,
    totalStarsSpent: prevStars + sku.stars,
    claimedChargeIds: [...claimedChargeIds, chargeId].slice(-50),
  };

  return { ok: true, state: base };
}
