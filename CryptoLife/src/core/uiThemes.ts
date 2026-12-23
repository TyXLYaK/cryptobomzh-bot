import type { AvatarRarity } from '../types/game';

export type UiThemeTier = 'free' | 'cash' | 'stars';

export interface UiThemeDef {
  id: string;
  tier: UiThemeTier;
  skuId?: string;
  priceUsd?: number;
  stars?: number;
  rarity: AvatarRarity;
  icon: string;
  ruTitle: string;
  enTitle: string;
  ruDesc: string;
  enDesc: string;
  ruTag: string;
  enTag: string;
  /** Preview palette swatches: [canvas, cardSurface, accent, borderTint] */
  swatches: [string, string, string, string];
  /** Optional subtle ambient gradient for preview card */
  previewBg: string;
  /** Whether the theme uses a bright light surface (for preview contrast) */
  isLight?: boolean;
  /** Whether the theme includes premium ambient glow & metallic/neon hairline effects */
  premiumFx?: boolean;
}

export const DEFAULT_UI_THEME_ID = 'theme_midnight';

export const UI_THEMES: UiThemeDef[] = [
  // --- 3 Free Base Themes (Radically distinct visual styles!) ---
  {
    id: DEFAULT_UI_THEME_ID,
    tier: 'free',
    rarity: 'rare',
    icon: '🌃',
    ruTitle: 'Ночной терминал',
    enTitle: 'Midnight Dark',
    ruDesc: 'Классический тёмно-синий стиль биржи с мягкими гранями.',
    enDesc: 'Classic deep-navy exchange palette with soft rounded cards.',
    ruTag: 'Базовая',
    enTag: 'Base',
    swatches: ['#070910', '#0c101b', '#10b981', '#334155'],
    previewBg: 'linear-gradient(135deg, #070910 0%, #0f172a 62%, #112d28 100%)',
  },
  {
    id: 'theme_graphite',
    tier: 'free',
    rarity: 'rare',
    icon: '☀️',
    ruTitle: 'Дневной свет',
    enTitle: 'Daylight Pro',
    ruDesc: 'Мягкая светлая тема в тонах матовой бумаги — без рези в глазах.',
    enDesc: 'Soft matte paper-mist light theme designed for zero glare.',
    ruTag: 'Светлая',
    enTag: 'Light',
    swatches: ['#dce2eb', '#eff2f6', '#047857', '#bcc6d4'],
    previewBg: 'linear-gradient(135deg, #d3dae4 0%, #e5eaf1 60%, #d8eae2 100%)',
    isLight: true,
  },
  {
    id: 'theme_amoled',
    tier: 'free',
    rarity: 'rare',
    icon: '🖤',
    ruTitle: 'Стелс OLED',
    enTitle: 'Stealth OLED',
    ruDesc: 'Абсолютный чёрный фон и приподнятые графитовые карточки со строгими углами.',
    enDesc: 'Pure pitch-black OLED with raised matte charcoal cards and crisp corners.',
    ruTag: 'OLED',
    enTag: 'OLED',
    swatches: ['#000000', '#121215', '#f4f4f5', '#353540'],
    previewBg: 'linear-gradient(135deg, #000000 0%, #121215 65%, #26262e 100%)',
  },

  // --- 5 Cash Themes ($ in-game currency — 5 distinct color families, zero twins) ---
  {
    id: 'theme_forest',
    tier: 'cash',
    priceUsd: 350,
    rarity: 'rare',
    icon: '🌲',
    ruTitle: 'Изумрудный бык',
    enTitle: 'Emerald Bull',
    ruDesc: 'Глубокий бирюзово-нефритовый стиль лагуны с плавными углами и мягким свечением.',
    enDesc: 'Deep lagoon teal-jade workspace with smooth corners and soft glow.',
    ruTag: 'За $',
    enTag: 'Cash',
    swatches: ['#0b2629', '#11373b', '#2dd4bf', '#1f575d'],
    previewBg: 'linear-gradient(135deg, #0b2629 0%, #11373b 58%, #1e5b5c 100%)',
  },
  {
    id: 'theme_ocean',
    tier: 'cash',
    priceUsd: 900,
    rarity: 'rare',
    icon: '🌊',
    ruTitle: 'Глубинный океан',
    enTitle: 'Abyss Ocean',
    ruDesc: 'Светлый арктический стальной стиль в духе Nord с ледяными голубыми акцентами.',
    enDesc: 'Brighter Nord arctic steel-slate workspace with frosty sky highlights.',
    ruTag: 'За $',
    enTag: 'Cash',
    swatches: ['#1d2f45', '#273f5c', '#7dd3fc', '#3a5b82'],
    previewBg: 'linear-gradient(135deg, #1d2f45 0%, #273f5c 58%, #3c5f87 100%)',
  },
  {
    id: 'theme_espresso',
    tier: 'cash',
    priceUsd: 2200,
    rarity: 'epic',
    icon: '☕',
    ruTitle: 'Тёплый эспрессо',
    enTitle: 'Warm Espresso',
    ruDesc: 'Тёплый терракотово-кофейный стиль с кремовым текстом и медным оранжевым акцентом.',
    enDesc: 'Warm roasted cocoa & terracotta palette with cream ink and copper-orange accents.',
    ruTag: 'За $',
    enTag: 'Cash',
    swatches: ['#2c1d15', '#3c281e', '#fb923c', '#5c3f30'],
    previewBg: 'linear-gradient(135deg, #2c1d15 0%, #3c281e 58%, #5b3b29 100%)',
  },
  {
    id: 'theme_crimson',
    tier: 'cash',
    priceUsd: 5000,
    rarity: 'epic',
    icon: '🩸',
    ruTitle: 'Алый скальпер',
    enTitle: 'Crimson Scalper',
    ruDesc: 'Винно-бордовый бархатный кокпит со строгими гранями и рубиновыми акцентами.',
    enDesc: 'Deep velvet wine-burgundy cockpit with crisp edges and ruby accents.',
    ruTag: 'За $',
    enTag: 'Cash',
    swatches: ['#2a111a', '#3b1925', '#fb7185', '#5d2b3d'],
    previewBg: 'linear-gradient(135deg, #2a111a 0%, #3b1925 58%, #592638 100%)',
  },
  {
    id: 'theme_amethyst',
    tier: 'cash',
    priceUsd: 10000,
    rarity: 'epic',
    icon: '🔮',
    ruTitle: 'Ночной аметист',
    enTitle: 'Night Amethyst',
    ruDesc: 'Тёплый сливово-орхидейный стиль с мягкими округлыми карточками и маджентой.',
    enDesc: 'Warm plum-violet workspace with soft rounded cards and orchid-magenta trims.',
    ruTag: 'За $',
    enTag: 'Cash',
    swatches: ['#241232', '#331a46', '#e879f9', '#522d6e'],
    previewBg: 'linear-gradient(135deg, #241232 0%, #331a46 58%, #4d2869 100%)',
  },

  // --- 4 Exclusive Premium Themes (Stars / Donate — 4 completely distinct flagships) ---
  {
    id: 'theme_cyber_neon',
    tier: 'stars',
    skuId: 'sku_theme_cyber_neon',
    stars: 95,
    rarity: 'epic',
    icon: '⚡',
    ruTitle: 'Кибер-Токио',
    enTitle: 'Cyber Tokyo',
    ruDesc: 'Углеродный кибер-HUD: чёткая сетка, острые техно-углы, электроциан и неоновый розовый.',
    enDesc: 'Carbon cyberpunk HUD with blueprint grid, sharp 4px corners, cyan and hot pink.',
    ruTag: 'Эпик',
    enTag: 'Epic',
    swatches: ['#0d1321', '#141d31', '#00e5ff', '#243454'],
    previewBg: 'radial-gradient(circle at 88% 12%, rgba(255,46,151,0.34), transparent 52%), radial-gradient(circle at 12% 88%, rgba(0,229,255,0.3), transparent 52%), linear-gradient(135deg, #0d1321 0%, #16223a 100%)',
    premiumFx: true,
  },
  {
    id: 'theme_matrix',
    tier: 'stars',
    skuId: 'sku_theme_matrix',
    stars: 135,
    rarity: 'epic',
    icon: '📟',
    ruTitle: 'Код Матрицы',
    enTitle: 'Matrix Terminal',
    ruDesc: 'Чёрная CRT-консоль: моноширинный шрифт, острые квадраты, сканлайны и фосфорный лайм.',
    enDesc: 'Pitch-black CRT console with monospace type, square corners, scanlines, and phosphor lime.',
    ruTag: 'Эпик',
    enTag: 'Epic',
    swatches: ['#030804', '#071409', '#22ff66', '#133118'],
    previewBg: 'radial-gradient(circle at 82% 16%, rgba(34,255,102,0.28), transparent 52%), linear-gradient(135deg, #030804 0%, #091d0d 65%, #123318 100%)',
    premiumFx: true,
  },
  {
    id: 'theme_royal_gold',
    tier: 'stars',
    skuId: 'sku_theme_royal_gold',
    stars: 195,
    rarity: 'legend',
    icon: '👑',
    ruTitle: 'Золото Уолл-стрит',
    enTitle: 'Wall St. Gold',
    ruDesc: 'Двойная гравировка 24K, книжный шрифт, скошенные углы арт-деко и золотые свечи.',
    enDesc: 'Double-engraved 24K frames, luxury serif type, Art-Deco corners, and gold candles.',
    ruTag: 'Легенда',
    enTag: 'Legend',
    swatches: ['#0f0c07', '#1d1810', '#facc15', '#fef08a'],
    previewBg: 'repeating-linear-gradient(125deg, rgba(250,204,21,0.16) 0px, rgba(250,204,21,0.16) 1px, transparent 1px, transparent 8px), radial-gradient(circle at 82% 10%, rgba(254,240,138,0.48), transparent 54%), linear-gradient(135deg, #0f0c07 0%, #2d2415 100%)',
    premiumFx: true,
  },
  {
    id: 'theme_satoshi_obsidian',
    tier: 'stars',
    skuId: 'sku_theme_satoshi_obsidian',
    stars: 290,
    rarity: 'mythic',
    icon: '💎',
    ruTitle: 'Трон Сатоши',
    enTitle: 'Satoshi Sovereign',
    ruDesc: 'Живые радужные рамки, ромбовая решётка, биткоин-аврора и сияющий заголовок.',
    enDesc: 'Living iridescent prism frames, diamond vault lattice, BTC aurora, and glowing chrome.',
    ruTag: 'Мифик',
    enTag: 'Mythic',
    swatches: ['#07060d', '#12111d', '#f7931a', '#10b981'],
    previewBg: 'repeating-linear-gradient(45deg, rgba(247,147,26,0.15) 0px, rgba(247,147,26,0.15) 1px, transparent 1px, transparent 10px), radial-gradient(circle at 14% 12%, rgba(247,147,26,0.58), transparent 50%), radial-gradient(circle at 88% 18%, rgba(16,185,129,0.48), transparent 50%), radial-gradient(circle at 50% 95%, rgba(168,85,247,0.36), transparent 56%), linear-gradient(135deg, #07060d 0%, #1c1a2c 100%)',
    premiumFx: true,
  },
];

export const ALL_UI_THEME_IDS: string[] = UI_THEMES.map((t) => t.id);
export const FREE_UI_THEME_IDS: string[] = UI_THEMES.filter((t) => t.tier === 'free').map((t) => t.id);
export const CASH_UI_THEME_IDS: string[] = UI_THEMES.filter((t) => t.tier === 'cash').map((t) => t.id);
export const STARS_UI_THEME_IDS: string[] = UI_THEMES.filter((t) => t.tier === 'stars').map((t) => t.id);

export const UI_THEME_MAP: Record<string, UiThemeDef> = Object.fromEntries(
  UI_THEMES.map((t) => [t.id, t])
);

export function isValidUiThemeId(themeId?: string | null): boolean {
  return typeof themeId === 'string' && Boolean(UI_THEME_MAP[themeId]);
}

export function getUiThemeDef(themeId?: string | null): UiThemeDef {
  if (typeof themeId === 'string' && UI_THEME_MAP[themeId]) {
    return UI_THEME_MAP[themeId];
  }
  return UI_THEME_MAP[DEFAULT_UI_THEME_ID];
}

export function normalizeUnlockedUiThemes(raw?: unknown): string[] {
  const list = Array.isArray(raw)
    ? raw.filter((x): x is string => typeof x === 'string' && Boolean(UI_THEME_MAP[x]))
    : [];
  return Array.from(new Set([...FREE_UI_THEME_IDS, ...list]));
}
