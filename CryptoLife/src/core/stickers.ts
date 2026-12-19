import type { AvatarRarity, Lang } from '../types/game';

export interface ChatEmojiGroup {
  id: string;
  ruTitle: string;
  enTitle: string;
  emojis: string[];
}

export const CHAT_EMOJI_GROUPS: ChatEmojiGroup[] = [
  {
    id: 'crypto',
    ruTitle: 'Крипта и биржа',
    enTitle: 'Crypto & Market',
    emojis: ['🚀', '📈', '📉', '💎', '🐋', '🐂', '🐻', '💰', '💵', '🪙', '⚡', '🔥'],
  },
  {
    id: 'moods',
    ruTitle: 'Эмоции',
    enTitle: 'Reactions',
    emojis: ['😂', '😎', '🤯', '😱', '😭', '🤡', '🤑', '🫡', '🙏', '👀', '💀', '🤝'],
  },
  {
    id: 'flex',
    ruTitle: 'Флекс и удача',
    enTitle: 'Flex & Hype',
    emojis: ['👑', '🏆', '🥇', '🎯', '🍾', '🏎️', '🏝️', '🎉', '💯', '☕', '🛡️', '⚔️'],
  },
];

export interface ChatStickerDef {
  id: string;
  packId: string;
  ruLabel: string;
  enLabel: string;
  ruBadge: string;
  enBadge: string;
  accentHex: string;
  bgFrom: string;
  bgTo: string;
  emoji: string;
  /** Render the bottom text ribbon inside the sticker SVG (only when text is part of the meme). */
  showBadge?: boolean;
}

export interface ChatStickerPackDef {
  id: string;
  skuId?: string;
  stars: number;
  donateOnly: boolean;
  rarity: AvatarRarity;
  icon: string;
  ruTitle: string;
  enTitle: string;
  ruDesc: string;
  enDesc: string;
  accentClass: string;
  borderClass: string;
  stickers: ChatStickerDef[];
}

export const FREE_STICKER_PACK_ID = 'pack_crypto_starter';
export const STICKER_COOLDOWN_MS = 4_000;

export const STICKER_PACKS: ChatStickerPackDef[] = [
  {
    id: FREE_STICKER_PACK_ID,
    stars: 0,
    donateOnly: false,
    rarity: 'rare',
    icon: '🚀',
    ruTitle: 'База Криптана',
    enTitle: 'Crypto Basics',
    ruDesc: 'Бесплатный стартовый стикерпак для всех чатов и ЛС.',
    enDesc: 'Free starter crypto sticker pack for all chats & DMs.',
    accentClass: 'text-sky-300',
    borderClass: 'border-sky-400/40',
    stickers: [
      {
        id: 'stk_tothemoon',
        packId: FREE_STICKER_PACK_ID,
        ruLabel: 'Туземун!',
        enLabel: 'To The Moon!',
        ruBadge: 'ТУЗЕМУН',
        enBadge: 'MOON!',
        accentHex: '#34d399',
        bgFrom: '#064e3b',
        bgTo: '#0f172a',
        emoji: '🚀',
      },
      {
        id: 'stk_rekt',
        packId: FREE_STICKER_PACK_ID,
        ruLabel: 'Ликвидация',
        enLabel: 'REKT!',
        ruBadge: 'РЕКТ!',
        enBadge: 'REKT!',
        accentHex: '#fb7185',
        bgFrom: '#4c0519',
        bgTo: '#0f172a',
        emoji: '💀',
        showBadge: true,
      },
      {
        id: 'stk_diamond',
        packId: FREE_STICKER_PACK_ID,
        ruLabel: 'Алмазные руки',
        enLabel: 'Diamond Hands',
        ruBadge: 'АЛМАЗ',
        enBadge: 'DIAMOND',
        accentHex: '#38bdf8',
        bgFrom: '#0c4a6e',
        bgTo: '#0f172a',
        emoji: '💎',
      },
      {
        id: 'stk_hamster',
        packId: FREE_STICKER_PACK_ID,
        ruLabel: 'Хомяк в панике',
        enLabel: 'Panic Hamster',
        ruBadge: 'ПАНИКА',
        enBadge: 'PANIC!',
        accentHex: '#fbbf24',
        bgFrom: '#451a03',
        bgTo: '#0f172a',
        emoji: '🐹',
      },
      {
        id: 'stk_whale',
        packId: FREE_STICKER_PACK_ID,
        ruLabel: 'Кит зашёл',
        enLabel: 'Whale Alert',
        ruBadge: 'КИТ!',
        enBadge: 'WHALE!',
        accentHex: '#22d3ee',
        bgFrom: '#083344',
        bgTo: '#0f172a',
        emoji: '🐋',
      },
      {
        id: 'stk_coffee',
        packId: FREE_STICKER_PACK_ID,
        ruLabel: 'Кофе и свечи',
        enLabel: 'Coffee & Charts',
        ruBadge: 'СКАЛЬП',
        enBadge: 'SCALP',
        accentHex: '#f59e0b',
        bgFrom: '#3b1d0a',
        bgTo: '#0f172a',
        emoji: '☕',
      },
    ],
  },
  {
    id: 'pack_funny_emotions',
    stars: 0,
    donateOnly: false,
    rarity: 'rare',
    icon: '😂',
    ruTitle: 'Эмоции',
    enTitle: 'Emotions',
    ruDesc: '',
    enDesc: '',
    accentClass: 'text-amber-300',
    borderClass: 'border-amber-400/40',
    stickers: [
      {
        id: 'stk_emo_rofl',
        packId: 'pack_funny_emotions',
        ruLabel: 'Смех до слёз',
        enLabel: 'ROFL',
        ruBadge: '',
        enBadge: '',
        accentHex: '#facc15',
        bgFrom: '#422006',
        bgTo: '#0f172a',
        emoji: '😂',
      },
      {
        id: 'stk_emo_clown',
        packId: 'pack_funny_emotions',
        ruLabel: 'Клоун',
        enLabel: 'Clown',
        ruBadge: '',
        enBadge: '',
        accentHex: '#fb7185',
        bgFrom: '#4c0519',
        bgTo: '#0f172a',
        emoji: '🤡',
      },
      {
        id: 'stk_emo_panic',
        packId: 'pack_funny_emotions',
        ruLabel: 'АААА паника',
        enLabel: 'Screaming Panic',
        ruBadge: '',
        enBadge: '',
        accentHex: '#38bdf8',
        bgFrom: '#172554',
        bgTo: '#0f172a',
        emoji: '😱',
      },
      {
        id: 'stk_emo_cool',
        packId: 'pack_funny_emotions',
        ruLabel: 'На чилле',
        enLabel: 'Smooth Cool',
        ruBadge: '',
        enBadge: '',
        accentHex: '#34d399',
        bgFrom: '#064e3b',
        bgTo: '#0f172a',
        emoji: '😎',
      },
      {
        id: 'stk_emo_sus',
        packId: 'pack_funny_emotions',
        ruLabel: 'Подозрительно',
        enLabel: 'Suspicious',
        ruBadge: '',
        enBadge: '',
        accentHex: '#c084fc',
        bgFrom: '#3b0764',
        bgTo: '#0f172a',
        emoji: '🤨',
      },
      {
        id: 'stk_emo_melt',
        packId: 'pack_funny_emotions',
        ruLabel: 'Плавится мозг',
        enLabel: 'Melting',
        ruBadge: '',
        enBadge: '',
        accentHex: '#fb923c',
        bgFrom: '#431407',
        bgTo: '#0f172a',
        emoji: '🫠',
      },
    ],
  },
  {
    id: 'pack_degen_memes',
    skuId: 'sku_stk_degen_memes',
    stars: 75,
    donateOnly: true,
    rarity: 'rare',
    icon: '🔥',
    ruTitle: 'Деген-Мемы',
    enTitle: 'Degen Memes',
    ruDesc: '6 мемных крипто-стикеров про дно, FOMO, 50x и памп.',
    enDesc: '6 meme crypto stickers: dip, FOMO, 50x tilt & green pump.',
    accentClass: 'text-orange-300',
    borderClass: 'border-orange-400/45',
    stickers: [
      {
        id: 'stk_buy_dip',
        packId: 'pack_degen_memes',
        ruLabel: 'Купил дно',
        enLabel: 'Bought The Dip',
        ruBadge: 'ДНО!',
        enBadge: 'BUY DIP',
        accentHex: '#34d399',
        bgFrom: '#065f46',
        bgTo: '#0c1220',
        emoji: '📉',
      },
      {
        id: 'stk_rugpull',
        packId: 'pack_degen_memes',
        ruLabel: 'Рагпул!',
        enLabel: 'Rug Pull!',
        ruBadge: 'СКАМ!',
        enBadge: 'RUG!',
        accentHex: '#f43f5e',
        bgFrom: '#500724',
        bgTo: '#0f172a',
        emoji: '🪄',
        showBadge: true,
      },
      {
        id: 'stk_fomo',
        packId: 'pack_degen_memes',
        ruLabel: 'FOMO сирена',
        enLabel: 'FOMO Alert',
        ruBadge: 'FOMO!',
        enBadge: 'FOMO!',
        accentHex: '#fb923c',
        bgFrom: '#431407',
        bgTo: '#0f172a',
        emoji: '🚨',
        showBadge: true,
      },
      {
        id: 'stk_green_candle',
        packId: 'pack_degen_memes',
        ruLabel: 'Мега-свеча +100%',
        enLabel: 'Mega Pump +100%',
        ruBadge: 'ПАМП!',
        enBadge: 'PUMP!',
        accentHex: '#4ade80',
        bgFrom: '#052e16',
        bgTo: '#0f172a',
        emoji: '💹',
      },
      {
        id: 'stk_tilt',
        packId: 'pack_degen_memes',
        ruLabel: 'Тильт 50x',
        enLabel: '50x Tilt',
        ruBadge: '50x!',
        enBadge: '50x!',
        accentHex: '#f87171',
        bgFrom: '#450a0a',
        bgTo: '#0f172a',
        emoji: '🤯',
        showBadge: true,
      },
      {
        id: 'stk_hodl',
        packId: 'pack_degen_memes',
        ruLabel: 'Железный HODL',
        enLabel: 'Iron HODL',
        ruBadge: 'HODL',
        enBadge: 'HODL',
        accentHex: '#60a5fa',
        bgFrom: '#172554',
        bgTo: '#0f172a',
        emoji: '🔒',
        showBadge: true,
      },
    ],
  },
  {
    id: 'pack_whale_vip',
    skuId: 'sku_stk_whale_vip',
    stars: 135,
    donateOnly: true,
    rarity: 'epic',
    icon: '👑',
    ruTitle: 'Клуб Китов VIP',
    enTitle: 'Whale VIP Club',
    ruDesc: '6 статусных стикеров: Ламбо, яхта, кэш-дождь и профит.',
    enDesc: '6 luxury trader stickers: Lambo, yacht, cash rain & profit.',
    accentClass: 'text-amber-300',
    borderClass: 'border-amber-400/50',
    stickers: [
      {
        id: 'stk_lambo',
        packId: 'pack_whale_vip',
        ruLabel: 'Где Ламбо?',
        enLabel: 'Wen Lambo?',
        ruBadge: 'ЛАМБО',
        enBadge: 'LAMBO',
        accentHex: '#facc15',
        bgFrom: '#422006',
        bgTo: '#0f172a',
        emoji: '🏎️',
      },
      {
        id: 'stk_money_rain',
        packId: 'pack_whale_vip',
        ruLabel: 'Кэш-дождь',
        enLabel: 'Cash Rain',
        ruBadge: 'КЭШ$$',
        enBadge: 'CASH$$',
        accentHex: '#34d399',
        bgFrom: '#064e3b',
        bgTo: '#0f172a',
        emoji: '💵',
      },
      {
        id: 'stk_vip_crown',
        packId: 'pack_whale_vip',
        ruLabel: 'Босс биржи',
        enLabel: 'Market Boss',
        ruBadge: 'БОСС',
        enBadge: 'BOSS',
        accentHex: '#fbbf24',
        bgFrom: '#3b1d06',
        bgTo: '#0f172a',
        emoji: '👑',
      },
      {
        id: 'stk_yacht',
        packId: 'pack_whale_vip',
        ruLabel: 'На яхте',
        enLabel: 'Yacht Life',
        ruBadge: 'ЯХТА',
        enBadge: 'YACHT',
        accentHex: '#38bdf8',
        bgFrom: '#0c4a6e',
        bgTo: '#0f172a',
        emoji: '🛥️',
      },
      {
        id: 'stk_insider',
        packId: 'pack_whale_vip',
        ruLabel: 'Есть инсайд',
        enLabel: 'Insider Tip',
        ruBadge: 'ИНСАЙД',
        enBadge: 'INSIDER',
        accentHex: '#c084fc',
        bgFrom: '#3b0764',
        bgTo: '#0f172a',
        emoji: '🕵️',
      },
      {
        id: 'stk_champagne',
        packId: 'pack_whale_vip',
        ruLabel: 'Профит!',
        enLabel: 'Big Profit!',
        ruBadge: 'ПРОФИТ',
        enBadge: 'PROFIT',
        accentHex: '#fde047',
        bgFrom: '#3f2c06',
        bgTo: '#0f172a',
        emoji: '🍾',
      },
    ],
  },
  {
    id: 'pack_cyber_legends',
    skuId: 'sku_stk_cyber_legends',
    stars: 190,
    donateOnly: true,
    rarity: 'legend',
    icon: '⚡',
    ruTitle: 'Кибер-Легенды',
    enTitle: 'Cyber Legends',
    ruDesc: '6 коллекционных стикеров: Сатоши, Лазер-айз и Кибер-бык.',
    enDesc: '6 legendary stickers: Satoshi, Laser Eyes & Cyber Bull.',
    accentClass: 'text-fuchsia-300',
    borderClass: 'border-fuchsia-400/50',
    stickers: [
      {
        id: 'stk_satoshi',
        packId: 'pack_cyber_legends',
        ruLabel: 'Тень Сатоши',
        enLabel: 'Satoshi Shadow',
        ruBadge: 'САТОШИ',
        enBadge: 'SATOSHI',
        accentHex: '#fbbf24',
        bgFrom: '#29200b',
        bgTo: '#070a14',
        emoji: '🎭',
      },
      {
        id: 'stk_laser_eyes',
        packId: 'pack_cyber_legends',
        ruLabel: 'Лазер-айз',
        enLabel: 'Laser Eyes',
        ruBadge: 'ЛАЗЕР',
        enBadge: 'LASER',
        accentHex: '#f43f5e',
        bgFrom: '#4c0519',
        bgTo: '#070a14',
        emoji: '⚡',
      },
      {
        id: 'stk_moon_base',
        packId: 'pack_cyber_legends',
        ruLabel: 'База на Луне',
        enLabel: 'Moon Base',
        ruBadge: 'ЛУНА',
        enBadge: 'MOON HQ',
        accentHex: '#a78bfa',
        bgFrom: '#2e1065',
        bgTo: '#070a14',
        emoji: '🌙',
      },
      {
        id: 'stk_glitch_bull',
        packId: 'pack_cyber_legends',
        ruLabel: 'Кибер-бык',
        enLabel: 'Cyber Bull',
        ruBadge: 'БЫК!',
        enBadge: 'BULL!',
        accentHex: '#2dd4bf',
        bgFrom: '#042f2e',
        bgTo: '#070a14',
        emoji: '🐂',
      },
      {
        id: 'stk_matrix_trade',
        packId: 'pack_cyber_legends',
        ruLabel: 'Алго-бот',
        enLabel: 'Algo Bot',
        ruBadge: 'АЛГО',
        enBadge: 'ALGO',
        accentHex: '#4ade80',
        bgFrom: '#052e16',
        bgTo: '#070a14',
        emoji: '🤖',
      },
      {
        id: 'stk_gg',
        packId: 'pack_cyber_legends',
        ruLabel: 'GG WP',
        enLabel: 'GG WP',
        ruBadge: 'GG WP',
        enBadge: 'GG WP',
        accentHex: '#38bdf8',
        bgFrom: '#082f49',
        bgTo: '#070a14',
        emoji: '🏆',
        showBadge: true,
      },
    ],
  },
];

export const ALL_STICKER_PACK_IDS: string[] = STICKER_PACKS.map((p) => p.id);
export const FREE_STICKER_PACK_IDS: string[] = STICKER_PACKS.filter((p) => !p.donateOnly).map((p) => p.id);
export const STARS_STICKER_PACK_IDS: string[] = STICKER_PACKS.filter((p) => p.donateOnly).map((p) => p.id);

export const STICKER_PACK_MAP: Record<string, ChatStickerPackDef> = Object.fromEntries(
  STICKER_PACKS.map((p) => [p.id, p])
);

export const ALL_STICKERS: ChatStickerDef[] = STICKER_PACKS.flatMap((p) => p.stickers);

export const STICKER_MAP: Record<string, ChatStickerDef> = Object.fromEntries(
  ALL_STICKERS.map((s) => [s.id, s])
);

const STICKER_TOKEN_RE = /^\[sticker:([a-z0-9_]{3,32})\]$/;
const ANY_STICKER_SYNTAX_RE = /\[sticker:[^\]]*\]/i;

export function formatStickerChatText(stickerId: string): string {
  return `[sticker:${stickerId}]`;
}

export function isStickerTokenSyntax(text: string): boolean {
  return ANY_STICKER_SYNTAX_RE.test(text);
}

export function parseStickerChatText(
  text: string | undefined | null
): { stickerId: string; sticker: ChatStickerDef } | null {
  if (typeof text !== 'string') return null;
  const trimmed = text.trim();
  const m = STICKER_TOKEN_RE.exec(trimmed);
  if (!m) return null;
  const sticker = STICKER_MAP[m[1]];
  if (!sticker) return null;
  return { stickerId: sticker.id, sticker };
}

export function hasUnlockedStickerPack(
  unlockedPacks: readonly string[] | undefined | null,
  packId: string
): boolean {
  const pack = STICKER_PACK_MAP[packId];
  if (!pack) return false;
  if (!pack.donateOnly) return true;
  if (!Array.isArray(unlockedPacks)) return false;
  return unlockedPacks.includes(packId);
}

export function canUseSticker(
  unlockedPacks: readonly string[] | undefined | null,
  stickerId: string,
  isAdmin = false
): boolean {
  const sticker = STICKER_MAP[stickerId];
  if (!sticker) return false;
  if (isAdmin) return true;
  return hasUnlockedStickerPack(unlockedPacks, sticker.packId);
}

export function formatChatPreviewText(text: string, lang: Lang): string {
  const parsed = parseStickerChatText(text);
  if (!parsed) return text;
  const label = lang === 'en' ? parsed.sticker.enLabel : parsed.sticker.ruLabel;
  return `${parsed.sticker.emoji} ${lang === 'en' ? 'Sticker' : 'Стикер'}: ${label}`;
}
