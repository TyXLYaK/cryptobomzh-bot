import type { AvatarRarity } from '../types/game';

export interface NameStyleDef {
  id: string;
  skuId?: string;
  stars: number;
  donateOnly: boolean;
  rarity: AvatarRarity;
  icon: string;
  ruTitle: string;
  enTitle: string;
  ruTag: string;
  enTag: string;
  /** Tailwind + CSS class applied to nickname text */
  textClass: string;
  /** Whether the style uses an animated gradient shimmer */
  animated?: boolean;
}

export const DEFAULT_NAME_STYLE_ID = 'name_default';

export const NAME_STYLES: NameStyleDef[] = [
  {
    id: DEFAULT_NAME_STYLE_ID,
    stars: 0,
    donateOnly: false,
    rarity: 'rare',
    icon: '⚪',
    ruTitle: 'Классика',
    enTitle: 'Classic',
    ruTag: 'Стандарт',
    enTag: 'Default',
    textClass: 'text-white',
  },
  // --- Solid Neon Colors ---
  {
    id: 'name_emerald',
    skuId: 'sku_name_emerald',
    stars: 65,
    donateOnly: true,
    rarity: 'rare',
    icon: '🟢',
    ruTitle: 'Изумрудный неон',
    enTitle: 'Emerald Neon',
    ruTag: 'Цвет',
    enTag: 'Color',
    textClass: 'text-emerald-300 drop-shadow-[0_0_7px_rgba(52,211,153,0.45)]',
  },
  {
    id: 'name_cyber_cyan',
    skuId: 'sku_name_cyber_cyan',
    stars: 65,
    donateOnly: true,
    rarity: 'rare',
    icon: '🩵',
    ruTitle: 'Кибер-циан',
    enTitle: 'Cyber Cyan',
    ruTag: 'Цвет',
    enTag: 'Color',
    textClass: 'text-cyan-300 drop-shadow-[0_0_7px_rgba(34,211,238,0.45)]',
  },
  {
    id: 'name_crimson',
    skuId: 'sku_name_crimson',
    stars: 75,
    donateOnly: true,
    rarity: 'rare',
    icon: '🔴',
    ruTitle: 'Алый рубин',
    enTitle: 'Crimson Ruby',
    ruTag: 'Цвет',
    enTag: 'Color',
    textClass: 'text-rose-400 drop-shadow-[0_0_7px_rgba(251,113,133,0.5)]',
  },
  {
    id: 'name_violet',
    skuId: 'sku_name_violet',
    stars: 75,
    donateOnly: true,
    rarity: 'rare',
    icon: '🟣',
    ruTitle: 'Неон-аметист',
    enTitle: 'Neon Amethyst',
    ruTag: 'Цвет',
    enTag: 'Color',
    textClass: 'text-fuchsia-300 drop-shadow-[0_0_7px_rgba(232,121,249,0.5)]',
  },
  // --- Animated Shimmering Gradients ---
  {
    id: 'name_gold_shimmer',
    skuId: 'sku_name_gold_shimmer',
    stars: 125,
    donateOnly: true,
    rarity: 'epic',
    icon: '✨',
    ruTitle: 'Жидкое золото',
    enTitle: 'Liquid Gold',
    ruTag: 'Перелив',
    enTag: 'Shimmer',
    textClass: 'name-shimmer name-shimmer-gold',
    animated: true,
  },
  {
    id: 'name_fire_magma',
    skuId: 'sku_name_fire_magma',
    stars: 145,
    donateOnly: true,
    rarity: 'epic',
    icon: '🔥',
    ruTitle: 'Пламя магмы',
    enTitle: 'Molten Magma',
    ruTag: 'Перелив',
    enTag: 'Shimmer',
    textClass: 'name-shimmer name-shimmer-magma',
    animated: true,
  },
  {
    id: 'name_diamond_ice',
    skuId: 'sku_name_diamond_ice',
    stars: 165,
    donateOnly: true,
    rarity: 'epic',
    icon: '💎',
    ruTitle: 'Алмазный лёд',
    enTitle: 'Diamond Frost',
    ruTag: 'Перелив',
    enTag: 'Shimmer',
    textClass: 'name-shimmer name-shimmer-diamond',
    animated: true,
  },
  {
    id: 'name_cyber_pulse',
    skuId: 'sku_name_cyber_pulse',
    stars: 185,
    donateOnly: true,
    rarity: 'legend',
    icon: '⚡',
    ruTitle: 'Киберпанк-волна',
    enTitle: 'Cyber Wave',
    ruTag: 'Легенда',
    enTag: 'Legend',
    textClass: 'name-shimmer name-shimmer-cyber',
    animated: true,
  },
  {
    id: 'name_rainbow_prism',
    skuId: 'sku_name_rainbow_prism',
    stars: 220,
    donateOnly: true,
    rarity: 'legend',
    icon: '🌈',
    ruTitle: 'Призма RGB',
    enTitle: 'RGB Prism',
    ruTag: 'Легенда',
    enTag: 'Legend',
    textClass: 'name-shimmer name-shimmer-prism',
    animated: true,
  },
  {
    id: 'name_satoshi_royal',
    skuId: 'sku_name_satoshi_royal',
    stars: 260,
    donateOnly: true,
    rarity: 'mythic',
    icon: '👑',
    ruTitle: 'Корона Сатоши',
    enTitle: 'Satoshi Royal',
    ruTag: 'Мифик',
    enTag: 'Mythic',
    textClass: 'name-shimmer name-shimmer-satoshi',
    animated: true,
  },
];

export const ALL_NAME_STYLE_IDS: string[] = NAME_STYLES.map((s) => s.id);
export const FREE_NAME_STYLE_IDS: string[] = NAME_STYLES.filter((s) => !s.donateOnly).map((s) => s.id);
export const STARS_NAME_STYLE_IDS: string[] = NAME_STYLES.filter((s) => s.donateOnly).map((s) => s.id);

export const NAME_STYLE_MAP: Record<string, NameStyleDef> = Object.fromEntries(
  NAME_STYLES.map((s) => [s.id, s])
);

export function getNameStyleDef(styleId?: string | null): NameStyleDef {
  if (typeof styleId === 'string' && NAME_STYLE_MAP[styleId]) {
    return NAME_STYLE_MAP[styleId];
  }
  return NAME_STYLE_MAP[DEFAULT_NAME_STYLE_ID];
}

export function hasCustomNameStyle(styleId?: string | null): boolean {
  return Boolean(styleId && styleId !== DEFAULT_NAME_STYLE_ID && NAME_STYLE_MAP[styleId]);
}

/**
 * Returns the CSS class for a nickname. If the player uses the default style,
 * returns `fallbackClass` (defaults to `'text-white'`).
 */
export function getNameStyleClass(styleId?: string | null, fallbackClass = 'text-white'): string {
  if (!hasCustomNameStyle(styleId)) return fallbackClass;
  return NAME_STYLE_MAP[styleId!].textClass;
}
