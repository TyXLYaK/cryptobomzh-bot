import React, { useEffect, useState } from 'react';
import {
  Banknote,
  BookOpen,
  Briefcase,
  Building2,
  Car,
  CheckCircle2,
  ChevronRight,
  Compass,
  Crown,
  Gamepad2,
  Handshake,
  Home,
  Info,
  Rocket,
  Shirt,
  SlidersHorizontal,
  Sparkles,
  Timer,
  TrendingUp,
  Trophy,
  Users,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import { InfoNotePopover } from './InfoNotePopover';
import { CARS, CLOTHES, HOUSING, SEASON_PASS_TIERS, UPGRADES } from '../data/gameData';
import { hasSeasonPassPro } from '../core/donate';
import type {
  CitySubtab,
  Coin,
  GameState,
  MarketTradeTab,
  SocialSubtab,
  TabId,
} from '../types/game';
import type { ShopCategory } from './ShopPanel';
import {
  formatUsd,
  getNetWorth,
  getSeasonPoints,
  getStoryPurchaseGate,
  hasClan,
} from '../utils/gameEngine';

export interface RoadmapNavigationTarget {
  tab: TabId;
  citySubtab?: CitySubtab;
  socialSubtab?: SocialSubtab;
  marketTab?: MarketTradeTab;
  shopCategory?: ShopCategory;
}

export type RoadmapNavigateFn = (
  tab: TabId,
  citySubtab?: CitySubtab,
  socialSubtab?: SocialSubtab,
  extra?: { marketTab?: MarketTradeTab; shopCategory?: ShopCategory }
) => void;

interface RoadmapPanelProps {
  state: GameState;
  coins: Coin[];
  onNavigate: RoadmapNavigateFn;
}

type GuideChapterId = 'all' | 'start' | 'base' | 'market' | 'lifestyle' | 'online';

export interface MilestoneStep {
  id: string;
  chapter: Exclude<GuideChapterId, 'all'>;
  done: boolean;
  urgent?: boolean;
  icon: React.ReactNode;
  ruTitle: string;
  enTitle: string;
  ruDesc: string;
  enDesc: string;
  ruTip?: string;
  enTip?: string;
  progressText: string;
  ruCta: string;
  enCta: string;
  target: RoadmapNavigationTarget;
}

const CHAPTER_META: Array<{
  id: Exclude<GuideChapterId, 'all'>;
  emoji: string;
  ruLabel: string;
  enLabel: string;
  ruShort: string;
  enShort: string;
  accent: string;
}> = [
  {
    id: 'start',
    emoji: '📦',
    ruLabel: 'Акт 1 | Улица и первые деньги',
    enLabel: 'Act 1 | Street & First Cash',
    ruShort: 'Старт',
    enShort: 'Start',
    accent: 'text-amber-300',
  },
  {
    id: 'base',
    emoji: '🔑',
    ruLabel: 'Акт 2 | Своя крыша и база',
    enLabel: 'Act 2 | Roof & Foundation',
    ruShort: 'База',
    enShort: 'Base',
    accent: 'text-sky-300',
  },
  {
    id: 'market',
    emoji: '📈',
    ruLabel: 'Акт 3 | Инструменты профи',
    enLabel: 'Act 3 | Pro Trading Tools',
    ruShort: 'Биржа',
    enShort: 'Exchange',
    accent: 'text-emerald-300',
  },
  {
    id: 'lifestyle',
    emoji: '🏢',
    ruLabel: 'Акт 4 | Имущество и стиль',
    enLabel: 'Act 4 | Assets & Style',
    ruShort: 'Рост',
    enShort: 'Assets',
    accent: 'text-fuchsia-300',
  },
  {
    id: 'online',
    emoji: '👑',
    ruLabel: 'Акт 5 | Кит и легенда сезона',
    enLabel: 'Act 5 | Whale & Season Legend',
    ruShort: 'Топ',
    enShort: 'Legend',
    accent: 'text-cyan-300',
  },
];

export function buildRoadmapProgress(state: GameState, coins: Coin[]): {
  steps: MilestoneStep[];
  urgentDebtStep: MilestoneStep | null;
  nextStep: MilestoneStep | null;
  doneCount: number;
  totalCount: number;
  pct: number;
  netWorth: number;
  homeIdx: number;
  carIdx: number;
  maxClothIdx: number;
  upgradesOwned: number;
} {
  const netWorth = getNetWorth(state, coins);
  const peakOrNow = Math.max(netWorth, state.peakNetWorth);
  const hasHoldings = coins.some((c) => Number(state.holdings[c.id] || 0) > 0);
  const upgradesOwned = UPGRADES.filter((u) => Boolean(state.upgrades[u.id])).length;
  const hasJoinedSyndicate = hasClan(state);
  let hasJoinedTournament = false;
  try {
    hasJoinedTournament =
      typeof window !== 'undefined' &&
      window.localStorage.getItem('ch_joined_tournament') === '1';
  } catch {
    hasJoinedTournament = false;
  }
  const hasLimitActivity =
    state.spotLimitOrders.length > 0 ||
    state.tradeHistory.some((entry) => entry.kind === 'limit') ||
    state.stats.tradesCount >= 8;

  const homeIdx = Math.max(0, HOUSING.findIndex((h) => h.id === state.housingId));
  const carIdx = Math.max(0, CARS.findIndex((c) => c.id === state.carId));
  const ownedClothes = new Set([
    'cloth_rags',
    ...(Array.isArray(state.ownedClothingIds) ? state.ownedClothingIds : []),
    state.clothingId,
  ]);
  let maxClothIdx = 0;
  for (let i = 0; i < CLOTHES.length; i++) {
    if (ownedClothes.has(CLOTHES[i].id)) maxClothIdx = i;
  }

  const urgentDebtStep: MilestoneStep | null =
    state.debt > 0
      ? {
          id: 'debt',
          chapter: 'start',
          done: false,
          urgent: true,
          icon: <Banknote className="w-4 h-4 text-rose-300" />,
          ruTitle: `Погасить долг банку ($${Math.round(state.debt)})`,
          enTitle: `Repay bank debt ($${Math.round(state.debt)})`,
          ruDesc: 'Каждый день на долг капает +5%. При долге $1,800 забег обнуляется — закрой его первым делом.',
          enDesc: 'Debt grows +5% daily and triggers bankruptcy at $1,800 — pay it off first.',
          progressText: formatUsd(state.debt, 0),
          ruCta: 'В Банк',
          enCta: 'Bank',
          target: { tab: 'city', citySubtab: 'money' },
        }
      : null;

  const steps: MilestoneStep[] = [
    // ACT 1: START
    {
      id: 'first_coin',
      chapter: 'start',
      done: hasHoldings || state.stats.tradesCount >= 1 || peakOrNow >= 130,
      icon: <TrendingUp className="w-4 h-4 text-emerald-300" />,
      ruTitle: 'Первая сделка на Споте',
      enTitle: 'Make your first Spot trade',
      ruDesc: 'Купи монету на 25–50% баланса — на Споте нет ликвидации, а продажа стоит 0 энергии.',
      enDesc: 'Buy a coin with 25–50% of cash — Spot has zero liquidation and selling costs 0 energy.',
      ruTip: 'Следи за новостями вверху Биржи — они подсказывают, куда пойдёт цена.',
      enTip: 'Check the news strip above the chart — it hints at upcoming moves.',
      progressText: `${Math.min(1, state.stats.tradesCount)}/1`,
      ruCta: 'На Биржу',
      enCta: 'Exchange',
      target: { tab: 'market', marketTab: 'spot' },
    },
    {
      id: 'first_tournament',
      chapter: 'start',
      done: hasJoinedTournament,
      icon: <Trophy className="w-4 h-4 text-amber-300" />,
      ruTitle: 'Войти в Кубок Новичков',
      enTitle: 'Enter the Rookie Cup',
      ruDesc: 'После первой сделки зайди в турнир: в зачёт идёт только прибыль с биржи (ROI %), покупки и пропуск не влияют.',
      enDesc: 'After your first trade, join a cup: only exchange trading ROI % counts — shop & pass do not affect score.',
      progressText: hasJoinedTournament ? '1/1' : '0/1',
      ruCta: 'В турниры',
      enCta: 'Tournaments',
      target: { tab: 'tournaments' },
    },
    {
      id: 'first_job',
      chapter: 'start',
      done: state.dailyStats.jobsToday >= 1 || Boolean(state.activeSideJob) || peakOrNow >= 250,
      icon: <Briefcase className="w-4 h-4 text-amber-300" />,
      ruTitle: 'Первая подработка без риска',
      enTitle: 'Complete a risk-free side job',
      ruDesc: 'Смены в «Городе → Подработки» дают гарантированный кэш на еду, аренду и запас под сделки.',
      enDesc: 'City → Side Jobs give guaranteed cash for rent, food, and dry powder.',
      progressText: `${Math.min(1, state.dailyStats.jobsToday || (peakOrNow >= 250 ? 1 : 0))}/1`,
      ruCta: 'К сменам',
      enCta: 'Jobs',
      target: { tab: 'city', citySubtab: 'jobs' },
    },
    {
      id: 'first_cloth',
      chapter: 'start',
      done: maxClothIdx >= 1,
      icon: <Shirt className="w-4 h-4 text-fuchsia-300" />,
      ruTitle: 'Сменить пуховик («Шапка и флиска», $75)',
      enTitle: 'First outfit upgrade (Beanie & Fleece, $75)',
      ruDesc: 'Новая одежда сразу отображается на герое на Главной и навсегда повышает лимиты энергии и стресса.',
      enDesc: 'Outfits show right on your character on Home and permanently boost focus & stress caps.',
      progressText: `${Math.min(1, maxClothIdx)}/1`,
      ruCta: 'Одежда',
      enCta: 'Outfits',
      target: { tab: 'city', citySubtab: 'shop', shopCategory: 'clothes' },
    },
    {
      id: 'first_moped',
      chapter: 'start',
      done: carIdx >= 1,
      icon: <Car className="w-4 h-4 text-cyan-300" />,
      ruTitle: 'Первые колёса («Старый мопед», $160)',
      enTitle: 'First wheels (Rusty Moped, $160)',
      ruDesc: 'Мопед паркуется рядом с тобой на Главной, ускоряет подработки и открывает новую главу сюжета.',
      enDesc: 'Parks right outside on your Home scene, boosts side-job income, and unlocks a story chapter.',
      progressText: carIdx >= 1 ? '1/1' : `${formatUsd(state.balance, 0)}/$160`,
      ruCta: 'Машины',
      enCta: 'Cars',
      target: { tab: 'city', citySubtab: 'shop', shopCategory: 'cars' },
    },

    // ACT 2: BASE
    {
      id: 'home_basement',
      chapter: 'base',
      done: homeIdx >= 1,
      icon: <Home className="w-4 h-4 text-sky-300" />,
      ruTitle: 'Уйти с теплотрассы («Сырой подвал», $220)',
      enTitle: 'Leave the alley (Damp Basement, $220)',
      ruDesc: 'Первая дверь на замке: больше лимитных ордеров, выше банковский лимит и крепче сон.',
      enDesc: 'Your first locked door: more limit slots, higher credit cap, and better rest.',
      progressText: homeIdx >= 1 ? '1/1' : `${formatUsd(state.balance, 0)}/$220`,
      ruCta: 'Жильё',
      enCta: 'Housing',
      target: { tab: 'city', citySubtab: 'shop', shopCategory: 'housing' },
    },
    {
      id: 'first_upgrade',
      chapter: 'base',
      done: upgradesOwned >= 1,
      icon: <Wrench className="w-4 h-4 text-indigo-300" />,
      ruTitle: 'Первый апгрейд трейдера',
      enTitle: 'Buy your first permanent upgrade',
      ruDesc: 'Гаджеты в Магазине навсегда снижают комиссию, проскальзывание и рост стресса.',
      enDesc: 'Shop gadgets permanently reduce fees, slippage, and stress spikes.',
      progressText: `${Math.min(1, upgradesOwned)}/1`,
      ruCta: 'Апгрейды',
      enCta: 'Upgrades',
      target: { tab: 'city', citySubtab: 'shop', shopCategory: 'upgrades' },
    },
    {
      id: 'spot_limit',
      chapter: 'base',
      done: hasLimitActivity,
      icon: <SlidersHorizontal className="w-4 h-4 text-sky-300" />,
      ruTitle: 'Поставить лимитный ордер на Споте',
      enTitle: 'Place a Spot Limit Order',
      ruDesc: 'Задай цену ниже текущей для покупки на откате или выше для авто-продажи в плюс.',
      enDesc: 'Set a target price below current price to catch dips or above to auto-take profit.',
      progressText: hasLimitActivity ? '1/1' : '0/1',
      ruCta: 'На Спот',
      enCta: 'Spot',
      target: { tab: 'market', marketTab: 'spot' },
    },
    {
      id: 'first_p2p',
      chapter: 'base',
      done: state.stats.p2pDealsCount >= 1 || state.dailyStats.p2pDealsToday >= 1,
      icon: <Handshake className="w-4 h-4 text-indigo-300" />,
      ruTitle: 'Первая сделка в P2P-обменнике',
      enTitle: 'Complete a real-player P2P swap',
      ruDesc: 'Обменяй монеты с живыми игроками через эскроу и получи первый отзыв в рейтинг доверия.',
      enDesc: 'Swap coins directly with real players via escrow and earn your first trust review.',
      progressText: `${Math.min(1, state.stats.p2pDealsCount)}/1`,
      ruCta: 'В P2P',
      enCta: 'P2P',
      target: { tab: 'market', marketTab: 'p2p' },
    },

    // ACT 3: MARKET PRO
    {
      id: 'home_dorm_and_car',
      chapter: 'market',
      done: homeIdx >= 2 && carIdx >= 2,
      icon: <Building2 className="w-4 h-4 text-emerald-300" />,
      ruTitle: 'Общага ($520) и хэтчбек ($380)',
      enTitle: 'Dorm Room ($520) & Hatchback ($380)',
      ruDesc: 'Твоё первое светлое окно и 4 колеса с печкой — заметный буст ко сну, сменам и сюжету.',
      enDesc: 'Your own sunlit window and four wheels — strong boosts to rest, shifts, and story.',
      progressText: `${(homeIdx >= 2 ? 1 : 0) + (carIdx >= 2 ? 1 : 0)}/2`,
      ruCta: 'Магазин',
      enCta: 'Shop',
      target: { tab: 'city', citySubtab: 'shop', shopCategory: homeIdx < 2 ? 'housing' : 'cars' },
    },
    {
      id: 'try_options',
      chapter: 'market',
      done: state.optionHistory.length > 0 || state.activeOption !== null,
      icon: <Timer className="w-4 h-4 text-amber-300" />,
      ruTitle: 'Попробовать быстрые опционы (30с / 60с)',
      enTitle: 'Try Turbo Options (30s / 60s)',
      ruDesc: 'Сделай короткий прогноз «ВЫШЕ» или «НИЖЕ» — идеально ловить свежий импульс по новости.',
      enDesc: 'Predict HIGHER or LOWER over 30s or 60s — ideal right after analyzing market news.',
      progressText: state.optionHistory.length > 0 || state.activeOption ? '1/1' : '0/1',
      ruCta: 'Опционы',
      enCta: 'Options',
      target: { tab: 'market', marketTab: 'options' },
    },
    {
      id: 'try_listing',
      chapter: 'market',
      done: state.listingHistory.length > 0 || state.activeListing !== null,
      icon: <Rocket className="w-4 h-4 text-indigo-300" />,
      ruTitle: 'Зайти в Листинг нового токена',
      enTitle: 'Join a Token Launchpad Listing',
      ruDesc: 'Подпишись на ранний запуск свежего токена и зафиксируй иксы до финала раунда.',
      enDesc: 'Subscribe before launch and lock in multipliers before the round dumps.',
      progressText: state.listingHistory.length > 0 || state.activeListing ? '1/1' : '0/1',
      ruCta: 'Листинг',
      enCta: 'Listing',
      target: { tab: 'market', marketTab: 'listing' },
    },
    {
      id: 'futures_trade',
      chapter: 'market',
      done: state.stats.futuresOpened >= 1,
      icon: <Zap className="w-4 h-4 text-indigo-300" />,
      ruTitle: 'Первая сделка на Фьючерсах',
      enTitle: 'Open your first Futures position',
      ruDesc: 'Зарабатывай и на росте (LONG), и на падении (SHORT). Ставь плечо x2–x5 и защиту TP/SL.',
      enDesc: 'Profit on pumps (LONG) and dumps (SHORT). Start with x2–x5 leverage and TP/SL.',
      progressText: `${Math.min(1, state.stats.futuresOpened)}/1`,
      ruCta: 'Фьючерсы',
      enCta: 'Futures',
      target: { tab: 'market', marketTab: 'futures' },
    },
    {
      id: 'try_minigames',
      chapter: 'market',
      done: peakOrNow >= 1500 || state.stats.tradesCount >= 20,
      icon: <Gamepad2 className="w-4 h-4 text-amber-300" />,
      ruTitle: 'Заглянуть в Клуб мини-игр (Гонки, Мафия, Морской бой)',
      enTitle: 'Try PvP Mini-Games (Race, Mafia, Battleship)',
      ruDesc: 'Жми «Быстрый бой» с живыми игроками, ставь рекорды круга и забирай призовой банк.',
      enDesc: 'Hit Quick Match with real players, set track lap records, and win prize pots.',
      progressText: peakOrNow >= 1500 ? '1/1' : 'PvP',
      ruCta: 'Мини-игры',
      enCta: 'Mini-Games',
      target: { tab: 'minigames' },
    },

    // ACT 4: ASSETS & STYLE
    {
      id: 'networth_1k',
      chapter: 'lifestyle',
      done: peakOrNow >= 1000,
      icon: <TrendingUp className="w-4 h-4 text-emerald-300" />,
      ruTitle: 'Первая $1,000 капитала',
      enTitle: 'Hit $1,000 Net Worth',
      ruDesc: 'Комбинируй спот, новости ($3–$15), лимитки и ежедневные задания — так капитал растёт стабильно.',
      enDesc: 'Combine Spot swings, news intel ($3–$15), limits, and daily quests for steady compounding.',
      progressText: `${formatUsd(peakOrNow, 0)}/$1,000`,
      ruCta: 'Торговать',
      enCta: 'Trade',
      target: { tab: 'market', marketTab: 'spot' },
    },
    {
      id: 'try_copytrade',
      chapter: 'lifestyle',
      done: state.copyHistory.length > 0 || state.activeCopy !== null,
      icon: <Users className="w-4 h-4 text-sky-300" />,
      ruTitle: 'Запустить Копитрейдинг лидера',
      enTitle: 'Mirror a top Copy Trader',
      ruDesc: 'Выдели бюджет на 6 авто-сделок за игроком из Топа со своим Стоп-Лоссом.',
      enDesc: 'Mirror 6 automated trades from a leaderboard leader with custom Stop-Loss.',
      progressText: state.copyHistory.length > 0 || state.activeCopy ? '1/1' : '0/1',
      ruCta: 'Копитрейд',
      enCta: 'Copy',
      target: { tab: 'market', marketTab: 'copy' },
    },
    {
      id: 'studio_and_sedan',
      chapter: 'lifestyle',
      done: homeIdx >= 4 && carIdx >= 4,
      icon: <Home className="w-4 h-4 text-sky-300" />,
      ruTitle: 'Студия у метро ($1,750) и седан ($1,400)',
      enTitle: 'Subway Studio ($1,750) & Sedan ($1,400)',
      ruDesc: 'Уровень уверенного среднего класса: высокий запас энергии, спокойный сон и низкий стресс.',
      enDesc: 'True trading independence: high energy cap, deep rest, and smoother execution.',
      progressText: `${(homeIdx >= 4 ? 1 : 0) + (carIdx >= 4 ? 1 : 0)}/2`,
      ruCta: 'В Магазин',
      enCta: 'Shop',
      target: { tab: 'city', citySubtab: 'shop', shopCategory: homeIdx < 4 ? 'housing' : 'cars' },
    },
    {
      id: 'upgrades_and_founder',
      chapter: 'lifestyle',
      done: upgradesOwned >= 4 && maxClothIdx >= 6,
      icon: <Shirt className="w-4 h-4 text-fuchsia-300" />,
      ruTitle: '4 апгрейда и «Лук фаундера» ($1,250)',
      enTitle: '4 Upgrades & Founder Look ($1,250)',
      ruDesc: 'Собери мощный сетап трейдера и статусный гардероб — комиссии и проскальзывание упадут в разы.',
      enDesc: 'Build a pro trading rig and founder wardrobe to slash fees and slippage.',
      progressText: `${Math.min(4, upgradesOwned)}/4 | ${Math.min(6, maxClothIdx)}/6`,
      ruCta: 'Апгрейды',
      enCta: 'Upgrades',
      target: {
        tab: 'city',
        citySubtab: 'shop',
        shopCategory: upgradesOwned < 4 ? 'upgrades' : 'clothes',
      },
    },

    // ACT 5: ONLINE & LEGEND
    {
      id: 'syndicate_play',
      chapter: 'online',
      done: hasJoinedSyndicate,
      icon: <Users className="w-4 h-4 text-fuchsia-300" />,
      ruTitle: 'Вступить в Клан или создать свой',
      enTitle: 'Join or Found a Clan',
      ruDesc: 'Качай казну до 20 уровня, участвуй в клановых турнирах (от 2 бойцов) и сражайся за Топ-10.',
      enDesc: 'Level the treasury to 20, enter Clan tournaments (2+ members), and chase Clan Top-10.',
      progressText: hasJoinedSyndicate ? '1/1' : '0/1',
      ruCta: 'Кланы',
      enCta: 'Clans',
      target: { tab: 'clans' },
    },
    {
      id: 'loft_and_crossover',
      chapter: 'online',
      done: homeIdx >= 5 && carIdx >= 5 && peakOrNow >= 5000,
      icon: <Car className="w-4 h-4 text-emerald-300" />,
      ruTitle: 'Лофт ($3,200), кроссовер ($2,500) и $5,000',
      enTitle: 'Loft ($3,200), Crossover ($2,500) & $5,000',
      ruDesc: 'Панорамный вид на деловой квартал и мощный кроссовер — вход в лигу крупных игроков.',
      enDesc: 'Skyline loft views and an executive crossover — entry into the high-roller tier.',
      progressText: `${formatUsd(peakOrNow, 0)}/$5,000`,
      ruCta: 'Магазин',
      enCta: 'Shop',
      target: { tab: 'city', citySubtab: 'shop', shopCategory: homeIdx < 5 ? 'housing' : 'cars' },
    },
    {
      id: 'whale_10k',
      chapter: 'online',
      done: peakOrNow >= 10000,
      icon: <Trophy className="w-4 h-4 text-amber-300" />,
      ruTitle: 'Кит района ($10,000) и Сезонный Топ',
      enTitle: 'Block Whale ($10,000) & Season Top',
      ruDesc: 'Закрепись в рейтинге 21-дневного сезона, чтобы забрать эксклюзивные рамки профиля и чата.',
      enDesc: 'Climb the 21-day seasonal rankings to win unbuyable Top-10 profile & chat frames.',
      progressText: `${formatUsd(peakOrNow, 0)}/$10,000`,
      ruCta: 'В Топ',
      enCta: 'Top',
      target: { tab: 'social', socialSubtab: 'top' },
    },
    {
      id: 'moon_50k',
      chapter: 'online',
      done: homeIdx >= 7 && carIdx >= 7 && peakOrNow >= 50000,
      icon: <Crown className="w-4 h-4 text-cyan-300" />,
      ruTitle: 'Финал пути: Пентхаус, «Apex» и $50,000',
      enTitle: 'The Summit: Penthouse, Apex & $50,000',
      ruDesc: 'Открой Пентхаус ($8,600), Суперкар «Apex» ($7,000), Смокинг и легендарную медаль сезона!',
      enDesc: 'Unlock the Sky Penthouse ($8,600), Apex Supercar ($7,000), Tuxedo, and top season medal!',
      progressText: `${formatUsd(peakOrNow, 0)}/$50,000`,
      ruCta: 'Медали',
      enCta: 'Medals',
      target: { tab: 'social', socialSubtab: 'medals' },
    },
    {
      id: 'endgame_prestige_1',
      chapter: 'online',
      done: Boolean(state.upgrades?.prestige_insider),
      icon: <Trophy className="w-4 h-4 text-amber-300" />,
      ruTitle: 'Эндгейм: «Золотой инсайдер» ($25,000)',
      enTitle: 'Endgame: Golden Insider ($25,000)',
      ruDesc: 'Первый ранг Зала престижа в Банке: навсегда снижает комиссию спота на 5%, даёт +1 слот лимиток и +150 очков сезона.',
      enDesc: 'First Hall of Prestige rank in Bank: permanent -5% spot fee, +1 limit order slot, and +150 season pts.',
      progressText: state.upgrades?.prestige_insider ? '1/1' : `${formatUsd(state.balance, 0)}/$25,000`,
      ruCta: 'Зал престижа',
      enCta: 'Prestige Hall',
      target: { tab: 'city', citySubtab: 'money' },
    },
    {
      id: 'endgame_prestige_2',
      chapter: 'online',
      done: Boolean(state.upgrades?.prestige_whale_club),
      icon: <Crown className="w-4 h-4 text-sky-300" />,
      ruTitle: 'Эндгейм: «Клуб китов» ($100,000)',
      enTitle: 'Endgame: Whale Club ($100,000)',
      ruDesc: 'Статус элитного кита: ещё -5% к комиссии, +1 лимит-слот, +5 к макс. энергии и +400 очков сезона.',
      enDesc: 'Elite Whale status: another -5% fee cut, +1 limit slot, +5 max energy, and +400 season pts.',
      progressText: state.upgrades?.prestige_whale_club ? '1/1' : `${formatUsd(state.balance, 0)}/$100,000`,
      ruCta: 'В Банк',
      enCta: 'Bank',
      target: { tab: 'city', citySubtab: 'money' },
    },
    {
      id: 'endgame_prestige_3',
      chapter: 'online',
      done: Boolean(state.upgrades?.prestige_hedge_fund),
      icon: <Crown className="w-4 h-4 text-indigo-300" />,
      ruTitle: 'Эндгейм: «Свой хедж-фонд» ($500,000)',
      enTitle: 'Endgame: Private Hedge Fund ($500,000)',
      ruDesc: 'Собственный фонд: -8% комиссии, +1 лимит-слот, +5 ЭН / +10 спокойствия и +1 000 очков сезона.',
      enDesc: 'Launch your own fund: -8% fee cut, +1 limit slot, +5 EN / +10 calm, and +1,000 season pts.',
      progressText: state.upgrades?.prestige_hedge_fund ? '1/1' : `${formatUsd(state.balance, 0)}/$500,000`,
      ruCta: 'В Банк',
      enCta: 'Bank',
      target: { tab: 'city', citySubtab: 'money' },
    },
  ];

  const doneCount = steps.filter((s) => s.done).length;
  const totalCount = steps.length;
  const pct = Math.round((doneCount / Math.max(1, totalCount)) * 100);
  const nextStep = urgentDebtStep || steps.find((s) => !s.done) || null;

  return {
    steps,
    urgentDebtStep,
    nextStep,
    doneCount,
    totalCount,
    pct,
    netWorth,
    homeIdx,
    carIdx,
    maxClothIdx,
    upgradesOwned,
  };
}

export interface ReadyMilestoneItem {
  id: string;
  shopCategory: ShopCategory;
  icon: string;
  ruName: string;
  enName: string;
  price: number;
  ruHint: string;
  enHint: string;
}

/**
 * Finds the highest-priority next sequential milestone (Housing, Car, Clothing, or Upgrade)
 * that is story-unlocked and immediately affordable with current liquid balance.
 */
export function getReadyAffordableMilestone(state: GameState): ReadyMilestoneItem | null {
  if (!state.tutorialDone || state.gameOverReason || state.debt >= 1200) return null;
  const bal = Number(state.balance) || 0;
  if (bal < 75) return null;

  const homeIdx = Math.max(0, HOUSING.findIndex((h) => h.id === state.housingId));
  const nextHome = HOUSING[homeIdx + 1];
  if (nextHome && bal >= nextHome.price && getStoryPurchaseGate(state, 'housing', nextHome.id).allowed) {
    return {
      id: nextHome.id,
      shopCategory: 'housing',
      icon: nextHome.icon,
      ruName: nextHome.ruName,
      enName: nextHome.enName,
      price: nextHome.price,
      ruHint: 'Новое жильё | лимит ордеров и бонусы',
      enHint: 'Housing upgrade | limits & daily bonuses',
    };
  }

  const carIdx = Math.max(0, CARS.findIndex((c) => c.id === state.carId));
  const nextCar = CARS[carIdx + 1];
  if (nextCar && bal >= nextCar.price && getStoryPurchaseGate(state, 'car', nextCar.id).allowed) {
    return {
      id: nextCar.id,
      shopCategory: 'cars',
      icon: nextCar.icon,
      ruName: nextCar.ruName,
      enName: nextCar.enName,
      price: nextCar.price,
      ruHint: 'Новая тачка | сюжет и бонусы статов',
      enHint: 'New car | story chapter & stat boosts',
    };
  }

  const ownedClothes = new Set([
    'cloth_rags',
    ...(Array.isArray(state.ownedClothingIds) ? state.ownedClothingIds : []),
    state.clothingId,
  ]);
  let maxClothIdx = 0;
  for (let i = 0; i < CLOTHES.length; i++) {
    if (ownedClothes.has(CLOTHES[i].id)) maxClothIdx = i;
  }
  const nextCloth = CLOTHES[maxClothIdx + 1];
  if (nextCloth && bal >= nextCloth.price && getStoryPurchaseGate(state, 'clothing', nextCloth.id).allowed) {
    return {
      id: nextCloth.id,
      shopCategory: 'clothes',
      icon: nextCloth.icon,
      ruName: nextCloth.ruName,
      enName: nextCloth.enName,
      price: nextCloth.price,
      ruHint: 'Новый образ | выше лимиты энергии и спокойствия',
      enHint: 'New outfit | higher focus & calm caps',
    };
  }

  const nextUpg = UPGRADES.find((u) => !state.upgrades[u.id] && bal >= u.price);
  if (nextUpg) {
    return {
      id: nextUpg.id,
      shopCategory: 'upgrades',
      icon: nextUpg.icon,
      ruName: nextUpg.ruName,
      enName: nextUpg.enName,
      price: nextUpg.price,
      ruHint: 'Постоянный апгрейд трейдера',
      enHint: 'Permanent trader upgrade',
    };
  }

  return null;
}

/** Unobtrusive dismissible inline banner shown when balance reaches the next unlocked milestone. */
export const SmartMilestoneBanner: React.FC<{
  state: GameState;
  dismissedIds: string[];
  onDismiss: (id: string) => void;
  onNavigate: RoadmapNavigateFn;
}> = ({ state, dismissedIds, onDismiss, onNavigate }) => {
  const en = state.lang === 'en';
  const item = getReadyAffordableMilestone(state);
  if (!item || dismissedIds.includes(item.id)) return null;

  return (
    <div className="rounded-2xl bg-[#0c101b] border border-emerald-500/35 px-3 py-2.5 flex items-center justify-between gap-2.5 shadow-[0_6px_18px_rgba(16,185,129,0.08)]">
      <div className="flex items-center gap-2.5 min-w-0 flex-1">
        <span className="w-9 h-9 rounded-xl bg-[#070a12] border border-emerald-400/35 flex items-center justify-center text-base shrink-0">
          {item.icon}
        </span>
        <div className="min-w-0">
          <div className="text-xs font-extrabold text-white truncate">
            {en
              ? `Ready: ${item.enName} (${formatUsd(item.price, 0)})`
              : `Хватает на «${item.ruName}» (${formatUsd(item.price, 0)})`}
          </div>
          <div className="text-[10.5px] text-emerald-200/85 truncate">
            {en ? item.enHint : item.ruHint}
          </div>
        </div>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={() =>
            onNavigate('city', 'shop', undefined, { shopCategory: item.shopCategory })
          }
          className="h-8 px-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-[11px] font-black inline-flex items-center gap-0.5 transition active:scale-95 whitespace-nowrap"
        >
          <span>{en ? 'Go' : 'Перейти'}</span>
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => onDismiss(item.id)}
          aria-label={en ? 'Dismiss' : 'Скрыть'}
          className="w-7 h-7 rounded-lg bg-slate-900/80 hover:bg-slate-800 border border-slate-700/70 text-slate-400 hover:text-slate-200 flex items-center justify-center transition"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};

/** Compact inline "What's next?" action card for HomePanel */
export const QuickNextStepStrip: React.FC<{
  state: GameState;
  coins: Coin[];
  onNavigate: RoadmapNavigateFn;
  onOpenRoadmap: () => void;
}> = ({ state, coins, onNavigate, onOpenRoadmap }) => {
  const en = state.lang === 'en';
  const [claimableTournamentCount, setClaimableTournamentCount] = useState<number>(() => {
    try {
      return Math.max(
        0,
        Math.floor(Number(window.localStorage.getItem('ch_claimable_tournaments')) || 0)
      );
    } catch {
      return 0;
    }
  });

  useEffect(() => {
    const onUpdated = (ev: Event) => {
      const detail = (ev as CustomEvent<{ claimableCount?: number }>).detail;
      if (detail && typeof detail.claimableCount === 'number') {
        setClaimableTournamentCount(Math.max(0, Math.floor(detail.claimableCount)));
      }
    };
    window.addEventListener('tournaments-updated', onUpdated);
    return () => window.removeEventListener('tournaments-updated', onUpdated);
  }, []);

  const { nextStep, doneCount, totalCount, pct, netWorth } = buildRoadmapProgress(state, coins);
  const seasonPoints = getSeasonPoints(state, netWorth);
  const passProActive = hasSeasonPassPro(state);
  const claimedFree = state.seasonPassClaimedFree ?? [];
  const claimedPro = state.seasonPassClaimedPro ?? [];
  const claimablePassCount = SEASON_PASS_TIERS.reduce((acc, tr) => {
    if (seasonPoints < tr.points) return acc;
    let add = 0;
    if (!claimedFree.includes(tr.tier)) add += 1;
    if (passProActive && !claimedPro.includes(tr.tier)) add += 1;
    return acc + add;
  }, 0);
  const nextPassTier = SEASON_PASS_TIERS.find((tr) => seasonPoints < tr.points) ?? null;
  const ptsToNextPass = nextPassTier ? Math.max(0, nextPassTier.points - seasonPoints) : 0;

  if (claimableTournamentCount > 0 && !nextStep?.urgent) {
    return (
      <button
        type="button"
        onClick={() => onNavigate('tournaments')}
        className="w-full rounded-2xl bg-[linear-gradient(135deg,rgba(245,158,11,0.18)_0%,rgba(12,16,27,0.98)_65%)] border border-amber-400/50 px-3 py-2.5 flex items-center justify-between gap-2.5 text-left transition hover:border-amber-300/75 active:scale-[0.99]"
      >
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <div className="w-9 h-9 rounded-xl bg-[#070a12] border border-amber-400/45 flex items-center justify-center shrink-0">
            <Trophy className="w-4 h-4 text-amber-300" />
          </div>
          <div className="min-w-0">
            <div className="text-xs sm:text-[13px] font-extrabold text-amber-100 truncate">
              {en
                ? `Tournament Reward Ready (${claimableTournamentCount})`
                : `Готова награда турнира (${claimableTournamentCount})`}
            </div>
            <div className="text-[11px] text-amber-200/80 truncate">
              {en
                ? 'Tap to claim cash, Stars & SP'
                : 'Забери кэш, звёзды и очки сезона'}
            </div>
          </div>
        </div>
        <span className="h-8 px-3 rounded-xl bg-amber-400 text-slate-950 text-[11px] font-black inline-flex items-center gap-0.5 shrink-0 whitespace-nowrap">
          <span>{en ? 'Claim' : 'Забрать'}</span>
          <ChevronRight className="w-3.5 h-3.5" />
        </span>
      </button>
    );
  }

  if (claimablePassCount > 0 && !nextStep?.urgent) {
    return (
      <button
        type="button"
        onClick={() => onNavigate('pass')}
        className="w-full rounded-2xl bg-gradient-to-r from-amber-500/20 via-emerald-500/15 to-[#0c101b] border border-amber-400/55 px-3 py-2.5 flex items-center justify-between gap-2.5 text-left shadow-[0_6px_20px_rgba(245,158,11,0.14)] transition hover:border-amber-300/80 active:scale-[0.99]"
      >
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <div className="w-9 h-9 rounded-xl bg-amber-400/20 border border-amber-300/50 flex items-center justify-center text-base shrink-0">
            🎁
          </div>
          <div className="min-w-0">
            <div className="text-xs sm:text-[13px] font-extrabold text-amber-100 truncate">
              {en
                ? `Season Pass Reward Ready (${claimablePassCount})`
                : `Готова награда пропуска (${claimablePassCount})`}
            </div>
            <div className="text-[11px] text-emerald-200/85 truncate">
              {en
                ? 'Tap to claim cash & boosts in 1 click'
                : 'Нажми, чтобы забрать кэш и бусты в 1 клик'}
            </div>
          </div>
        </div>
        <span className="h-8 px-3 rounded-xl bg-amber-400 text-slate-950 text-[11px] font-black inline-flex items-center gap-0.5 shrink-0 whitespace-nowrap">
          <span>{en ? 'Claim' : 'Забрать'}</span>
          <ChevronRight className="w-3.5 h-3.5" />
        </span>
      </button>
    );
  }

  if (!nextStep) {
    return (
      <button
        type="button"
        onClick={onOpenRoadmap}
        className="w-full rounded-2xl bg-gradient-to-r from-cyan-950/45 via-[#0c101b] to-amber-950/35 border border-cyan-500/35 px-3 py-2.5 flex items-center justify-between gap-2 text-left transition hover:border-cyan-400/60"
      >
        <div className="flex items-center gap-2 min-w-0">
          <Crown className="w-4 h-4 text-amber-300 shrink-0" />
          <div className="min-w-0">
            <div className="text-xs font-extrabold text-white truncate">
              {en ? 'All Rise Milestones Completed!' : 'Все этапы пути пройдены!'}
            </div>
            <div className="text-[10px] text-slate-400 font-mono-num">
              {doneCount}/{totalCount} | 100%
            </div>
          </div>
        </div>
        <span className="text-[11px] font-bold text-cyan-300 shrink-0 flex items-center gap-0.5">
          {en ? 'Path' : 'Путь'}
          <ChevronRight className="w-3.5 h-3.5" />
        </span>
      </button>
    );
  }

  return (
    <div
      className={`rounded-2xl border px-3 py-2.5 space-y-2 ${
        nextStep.urgent
          ? 'bg-gradient-to-r from-rose-950/45 via-[#0c101b] to-[#0c101b] border-rose-500/45'
          : 'bg-[#0c101b] border-slate-800/90'
      }`}
    >
      <div className="flex items-center justify-between gap-2 text-[11px]">
        <span className={`inline-flex items-center gap-1.5 font-bold ${nextStep.urgent ? 'text-rose-300' : 'text-emerald-300'}`}>
          <Sparkles className="w-3.5 h-3.5 shrink-0" />
          <span>
            {nextStep.urgent
              ? en
                ? 'Urgent Priority'
                : 'Срочный шаг'
              : en
                ? `Next step | ${doneCount}/${totalCount}`
                : `Следующий шаг | ${doneCount}/${totalCount}`}
          </span>
        </span>
        <button
          type="button"
          onClick={onOpenRoadmap}
          className="text-[11px] font-semibold text-slate-400 hover:text-slate-200 inline-flex items-center gap-0.5 shrink-0 transition"
        >
          <span>{en ? `Guide (${pct}%)` : `Весь путь (${pct}%)`}</span>
          <ChevronRight className="w-3 h-3" />
        </button>
      </div>

      <div className="flex items-center gap-2.5">
        <div
          className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${
            nextStep.urgent
              ? 'bg-rose-500/20 border-rose-400/50'
              : 'bg-[#070a12] border-slate-800/90'
          }`}
        >
          {nextStep.icon}
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-xs sm:text-[13px] font-extrabold text-white leading-snug">
            {en ? nextStep.enTitle : nextStep.ruTitle}
          </div>
        </div>
        <span className="px-2 py-0.5 rounded-md bg-[#070a12] border border-slate-800/90 text-[10.5px] font-mono-num font-bold text-slate-300 shrink-0 whitespace-nowrap">
          {nextStep.progressText}
        </span>
      </div>

      <button
        type="button"
        onClick={() =>
          onNavigate(nextStep.target.tab, nextStep.target.citySubtab, nextStep.target.socialSubtab, {
            marketTab: nextStep.target.marketTab,
            shopCategory: nextStep.target.shopCategory,
          })
        }
        className={`w-full min-h-[38px] px-3 rounded-xl text-xs font-black flex items-center justify-center gap-1 transition active:scale-[0.98] whitespace-nowrap ${
          nextStep.urgent
            ? 'bg-rose-500 hover:bg-rose-400 text-white'
            : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 shadow-sm shadow-emerald-950/40'
        }`}
      >
        <span>{en ? nextStep.enCta : nextStep.ruCta}</span>
        <ChevronRight className="w-4 h-4 shrink-0" />
      </button>

      {!nextStep.urgent && nextPassTier && ptsToNextPass > 0 && ptsToNextPass <= 150 && (
        <button
          type="button"
          onClick={() => onNavigate('pass')}
          className="w-full pt-1.5 border-t border-slate-800/75 flex items-center justify-between gap-2 text-[11px] text-amber-200/90 hover:text-amber-100 transition"
        >
          <span className="truncate font-semibold">
            {en
              ? `🎖️ ${ptsToNextPass} pts left to Season Pass Tier ${nextPassTier.tier}${nextPassTier.free.cash ? ` (+$${nextPassTier.free.cash})` : ''}`
              : `🎖️ Ещё ${ptsToNextPass} pts до ур. ${nextPassTier.tier} пропуска${nextPassTier.free.cash ? ` (+$${nextPassTier.free.cash})` : ''}`}
          </span>
          <ChevronRight className="w-3.5 h-3.5 text-amber-300 shrink-0" />
        </button>
      )}
    </div>
  );
};

export const RoadmapPanel: React.FC<RoadmapPanelProps> = ({ state, coins, onNavigate }) => {
  const en = state.lang === 'en';
  const [filter, setFilter] = useState<GuideChapterId>('all');
  const [hideDone, setHideDone] = useState(false);
  const [showDetails, setShowDetails] = useState(false);

  const {
    steps,
    nextStep,
    doneCount,
    totalCount,
    pct,
    netWorth,
    homeIdx,
    carIdx,
    maxClothIdx,
    upgradesOwned,
  } = buildRoadmapProgress(state, coins);

  const fireNav = (target: RoadmapNavigationTarget) => {
    onNavigate(target.tab, target.citySubtab, target.socialSubtab, {
      marketTab: target.marketTab,
      shopCategory: target.shopCategory,
    });
  };

  const visibleChapters =
    filter === 'all' ? CHAPTER_META : CHAPTER_META.filter((c) => c.id === filter);

  return (
    <div className="space-y-3">
      {/* Compact Visual Progress Banner + (i) Details Toggle */}
      <div className="rounded-xl bg-[#070a12] border border-slate-800/90 p-3 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-extrabold text-white min-w-0">
            <BookOpen className="w-4 h-4 text-emerald-400 shrink-0" />
            <span className="truncate">{en ? 'Rise Roadmap' : 'Путь до пентхауса'}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="text-xs font-extrabold font-mono-num text-emerald-300">
              {doneCount}/{totalCount}<span className="mx-1 text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>{pct}%
            </span>
            <button
              type="button"
              onClick={() => setShowDetails((v) => !v)}
              aria-pressed={showDetails}
              aria-label={en ? 'Toggle step tips' : 'Показать подсказки'}
              className={`w-7 h-7 rounded-lg border flex items-center justify-center transition ${
                showDetails
                  ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                  : 'bg-[#0c101b] border-slate-800 text-slate-400 hover:text-slate-200'
              }`}
            >
              <Info className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
        <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-emerald-500 via-teal-400 to-cyan-400 transition-[width] duration-300"
            style={{ width: `${pct}%` }}
          />
        </div>
        <div className="flex items-center justify-between gap-2 text-[10.5px] font-mono-num text-slate-300">
          <span className="flex items-center gap-2 flex-wrap">
            <span>🏠 {homeIdx + 1}/{HOUSING.length}</span>
            <span>🚗 {carIdx + 1}/{CARS.length}</span>
            <span>👕 {maxClothIdx + 1}/{CLOTHES.length}</span>
            <span>🔧 {upgradesOwned}/{UPGRADES.length}</span>
          </span>
          <span className="text-emerald-300 font-bold shrink-0">{formatUsd(netWorth, 0)}</span>
        </div>
      </div>

      {/* Pinned Spotlight: Next Step Right Now */}
      {nextStep && (
        <div
          className={`rounded-xl border p-3 space-y-2.5 ${
            nextStep.urgent
              ? 'bg-gradient-to-br from-rose-950/60 to-[#070a12] border-rose-400/60'
              : 'bg-gradient-to-br from-emerald-950/55 via-[#0a1618] to-[#070a12] border-emerald-400/60 shadow-[0_6px_20px_rgba(16,185,129,0.14)]'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span
              className={`inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wider ${
                nextStep.urgent ? 'text-rose-300' : 'text-emerald-300'
              }`}
            >
              <Sparkles className="w-3 h-3" />
              <span>
                {nextStep.urgent
                  ? en
                    ? 'Urgent'
                    : 'Срочно'
                  : en
                    ? 'Next Goal'
                    : 'Следующий шаг'}
              </span>
            </span>
            <span className="flex items-center gap-1.5">
              <span className="px-2 py-0.5 rounded-md bg-slate-900/90 border border-slate-700/70 text-[10.5px] font-mono-num font-bold text-slate-200">
                {nextStep.progressText}
              </span>
              <InfoNotePopover
                title={en ? nextStep.enTitle : nextStep.ruTitle}
                body={en ? nextStep.enDesc : nextStep.ruDesc}
                tip={nextStep.ruTip || nextStep.enTip ? `💡 ${en ? nextStep.enTip : nextStep.ruTip}` : undefined}
                ariaLabel={en ? 'Step details' : 'Подробнее о шаге'}
                tone="emerald"
              />
            </span>
          </div>

          <div className="flex items-start gap-2.5">
            <div
              className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${
                nextStep.urgent
                  ? 'bg-rose-500/20 border-rose-400/50'
                  : 'bg-emerald-500/20 border-emerald-400/50'
              }`}
            >
              {nextStep.icon}
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-xs sm:text-[13px] font-extrabold text-white leading-snug">
                {en ? nextStep.enTitle : nextStep.ruTitle}
              </div>
              {showDetails && (
                <>
                  <p className="text-[11px] text-slate-300 leading-snug mt-0.5">
                    {en ? nextStep.enDesc : nextStep.ruDesc}
                  </p>
                  {(nextStep.ruTip || nextStep.enTip) && (
                    <p className="text-[10px] text-amber-300/90 mt-1">
                      💡 {en ? nextStep.enTip : nextStep.ruTip}
                    </p>
                  )}
                </>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => fireNav(nextStep.target)}
            className={`w-full min-h-[38px] rounded-xl text-xs font-black flex items-center justify-center gap-1 transition active:scale-[0.98] ${
              nextStep.urgent
                ? 'bg-rose-500 hover:bg-rose-400 text-white'
                : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 shadow-md shadow-emerald-950/50'
            }`}
          >
            <span>{en ? nextStep.enCta : nextStep.ruCta}</span>
            <ChevronRight className="w-4 h-4 shrink-0" />
          </button>
        </div>
      )}

      {/* Chapter Filter Strip + Hide Completed Toggle */}
      <div className="space-y-1.5">
        <div className="grid grid-cols-3 sm:grid-cols-6 gap-1 p-1 rounded-xl bg-[#070a12] border border-slate-800/80">
          <button
            type="button"
            onClick={() => setFilter('all')}
            className={`min-h-[34px] rounded-lg text-[11px] font-extrabold transition px-1.5 leading-tight flex items-center justify-center text-center ${
              filter === 'all'
                ? 'bg-emerald-500 text-slate-950'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            {en ? 'All' : 'Все'}
          </button>
          {CHAPTER_META.map((ch) => {
            const active = filter === ch.id;
            return (
              <button
                key={ch.id}
                type="button"
                onClick={() => setFilter(ch.id)}
                className={`min-h-[34px] rounded-lg text-[11px] font-extrabold transition px-1.5 leading-tight flex items-center justify-center gap-1 text-center truncate ${
                  active
                    ? 'bg-emerald-500 text-slate-950'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <span className="truncate">{en ? ch.enShort : ch.ruShort}</span>
              </button>
            );
          })}
        </div>

        {doneCount > 0 && doneCount < totalCount && (
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setHideDone((v) => !v)}
              className="text-[11px] font-bold text-slate-400 hover:text-slate-200 transition"
            >
              {hideDone
                ? en
                  ? `Show completed (${doneCount})`
                  : `Показать пройденные (${doneCount})`
                : en
                  ? `Hide completed (${doneCount})`
                  : `Скрыть пройденные (${doneCount})`}
            </button>
          </div>
        )}
      </div>

      {/* Chaptered Visual Timeline */}
      <div className="space-y-3">
        {visibleChapters.map((ch) => {
          const chSteps = steps.filter((s) => s.chapter === ch.id);
          const chDone = chSteps.filter((s) => s.done).length;
          const chPct = Math.round((chDone / Math.max(1, chSteps.length)) * 100);
          const renderedSteps = hideDone ? chSteps.filter((s) => !s.done) : chSteps;
          if (renderedSteps.length === 0) return null;

          return (
            <div key={ch.id} className="space-y-1.5">
              <div className="px-1 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <div className={`text-[11px] font-black flex items-center gap-1.5 ${ch.accent}`}>
                    <span>{ch.emoji}</span>
                    <span>{en ? ch.enLabel : ch.ruLabel}</span>
                  </div>
                  <span className="text-[10px] font-mono-num font-bold text-slate-400">
                    {chDone}/{chSteps.length}
                  </span>
                </div>
                <div className="h-1 rounded-full bg-slate-800/80 overflow-hidden">
                  <div
                    className="h-full bg-emerald-400/80 transition-[width]"
                    style={{ width: `${chPct}%` }}
                  />
                </div>
              </div>

              <div className="space-y-2">
                {renderedSteps.map((step) => {
                  const globalIdx = steps.findIndex((s) => s.id === step.id) + 1;
                  const isCurrent = nextStep?.id === step.id;
                  return (
                    <div
                      key={step.id}
                      className={`rounded-xl border p-2.5 space-y-2 transition ${
                        isCurrent
                          ? 'bg-gradient-to-r from-emerald-950/40 to-[#070a12] border-emerald-400/55'
                          : step.done
                            ? 'bg-[#070a12]/55 border-emerald-500/20 opacity-70'
                            : 'bg-[#070a12] border-slate-800/85'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2.5">
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          <div
                            className={`w-8 h-8 rounded-xl border flex items-center justify-center shrink-0 ${
                              step.done
                                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                                : isCurrent
                                  ? 'bg-emerald-500/20 border-emerald-400/50'
                                  : 'bg-slate-900 border-slate-700/80'
                            }`}
                          >
                            {step.done ? (
                              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                            ) : (
                              step.icon
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-[10px] font-mono-num text-slate-500 font-bold">
                                #{globalIdx}
                              </span>
                              <span
                                className={`text-xs font-bold leading-snug ${
                                  step.done
                                    ? 'text-emerald-300 line-through decoration-emerald-500/50'
                                    : 'text-white'
                                }`}
                              >
                                {en ? step.enTitle : step.ruTitle}
                              </span>
                            </div>
                            {showDetails && (
                              <div className="mt-1 space-y-0.5">
                                <p className="text-[11px] text-slate-400 leading-snug">
                                  {en ? step.enDesc : step.ruDesc}
                                </p>
                                {(step.ruTip || step.enTip) && (
                                  <p className="text-[10px] text-amber-300/85 leading-snug">
                                    💡 {en ? step.enTip : step.ruTip}
                                  </p>
                                )}
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="px-2 py-0.5 rounded-md bg-slate-900/90 border border-slate-800 text-[10.5px] font-mono-num font-bold text-slate-300 whitespace-nowrap">
                            {step.progressText}
                          </span>
                          <InfoNotePopover
                            title={`#${globalIdx} ${en ? step.enTitle : step.ruTitle}`}
                            body={en ? step.enDesc : step.ruDesc}
                            tip={step.ruTip || step.enTip ? `💡 ${en ? step.enTip : step.ruTip}` : undefined}
                            ariaLabel={en ? 'Step details' : 'Подробнее о шаге'}
                            tone="emerald"
                          />
                        </div>
                      </div>

                      {!step.done && (
                        <button
                          type="button"
                          onClick={() => fireNav(step.target)}
                          className={`w-full min-h-[36px] px-3 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1 transition active:scale-[0.98] whitespace-nowrap ${
                            isCurrent
                              ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                              : 'bg-slate-800/90 hover:bg-slate-700 border border-slate-700/70 text-slate-100'
                          }`}
                        >
                          <span>{en ? step.enCta : step.ruCta}</span>
                          <ChevronRight className="w-3.5 h-3.5 shrink-0" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {showDetails && (
        <div className="rounded-xl bg-[#070a12] border border-slate-800/80 px-3 py-2 flex items-center gap-2 text-[11px] text-slate-400">
          <Compass className="w-3.5 h-3.5 text-amber-300 shrink-0" />
          <span>
            {en
              ? 'Housing, cars, and outfits unlock step-by-step and open new story chapters in your Diary.'
              : 'Жильё, машины и одежда открываются по порядку и открывают новые главы в Дневнике пути.'}
          </span>
        </div>
      )}
    </div>
  );
};
