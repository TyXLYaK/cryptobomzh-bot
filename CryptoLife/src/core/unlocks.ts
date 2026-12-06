import type { TourContextId } from '../data/gameData';
import type {
  CitySubtab,
  Coin,
  FeatureUnlockId,
  GameState,
  MarketTradeTab,
  TabId,
} from '../types/game';
import { getNetWorth } from '../utils/gameEngine';

export interface FeatureUnlockDef {
  id: FeatureUnlockId;
  icon: string;
  accentClass: string;
  ruName: string;
  enName: string;
  ruBadge: string;
  enBadge: string;
  ruSummary: string;
  enSummary: string;
  ruSteps: string[];
  enSteps: string[];
  ruTip: string;
  enTip: string;
  ruCta: string;
  enCta: string;
  targetTab: TabId;
  targetCitySubtab?: CitySubtab;
  targetMarketTab?: MarketTradeTab;
  tourContextId: TourContextId;
  requiresFeature?: FeatureUnlockId;
  checkOwnCondition: (state: GameState, netWorth: number) => boolean;
  progressText: (state: GameState, netWorth: number) => { ru: string; en: string };
}

export const FEATURE_UNLOCK_ORDER: FeatureUnlockId[] = [
  'bank',
  'limit_orders',
  'options',
  'p2p',
  'social',
  'listing',
  'futures',
  'copy',
  'clans',
];

export const FEATURE_UNLOCKS: Record<FeatureUnlockId, FeatureUnlockDef> = {
  bank: {
    id: 'bank',
    icon: '🏦',
    accentClass: 'sky',
    ruName: 'Городской Банк и кредиты',
    enName: 'City Bank & Loans',
    ruBadge: 'Этап 1 · Город · Банк',
    enBadge: 'Stage 1 · City · Bank',
    ruSummary:
      'Теперь можно брать кредиты под оборот и гасить долги, чтобы не сгореть на аренде или поймать крупный откат на рынке.',
    enSummary:
      'You can now borrow extra liquidity from the bank to catch market dips and repay debt once you take profit.',
    ruSteps: [
      'Открой «Город» → «Банк»: доступный лимит зависит от твоего жилья (от $150 в коробке до $1,000 в пентхаусе).',
      'Каждый игровой день на непогашенный долг капает +5% процентов — гаси займ сразу после успешной сделки.',
      'Если долг дойдёт до $1,800 — наступит банкротство, и забег начнётся заново (медали и покупки Stars останутся).',
    ],
    enSteps: [
      'Open City → Bank: your credit limit scales with housing (from $150 in the box up to $1,000 in a penthouse).',
      'Unpaid debt grows +5% every game day — repay quickly after a winning trade.',
      'If debt hits $1,800, bankruptcy resets the run (while keeping medals and Stars items).',
    ],
    ruTip:
      'Попробуй взять небольшой тестовый кредит или сразу сделай ещё одну сделку на Споте — так ты откроешь Лимитные ордера!',
    enTip:
      'Try taking a small test loan or make one more Spot trade to unlock Limit Orders next!',
    ruCta: 'Открыть Банк',
    enCta: 'Open Bank',
    targetTab: 'city',
    targetCitySubtab: 'money',
    tourContextId: 'city:bank',
    checkOwnCondition: (s) =>
      s.stats.tradesCount >= 1 || s.debt > 0 || (s.dailyStats?.jobsToday || 0) >= 2,
    progressText: (s) => ({
      ru: `Сделай 1-ю сделку на Споте (${Math.min(1, s.stats.tradesCount)}/1) или 2 подработки (${Math.min(2, s.dailyStats?.jobsToday || 0)}/2)`,
      en: `Complete 1st Spot trade (${Math.min(1, s.stats.tradesCount)}/1) or 2 Side Jobs (${Math.min(2, s.dailyStats?.jobsToday || 0)}/2)`,
    }),
  },

  limit_orders: {
    id: 'limit_orders',
    icon: '🎯',
    accentClass: 'sky',
    ruName: 'Лимитные ордера',
    enName: 'Limit Orders',
    ruBadge: 'Этап 2 · Авто-заявки',
    enBadge: 'Stage 2 · Auto Orders',
    ruSummary:
      'Не нужно постоянно смотреть на график: задай нужную цену заранее, и биржа сама купит на падении или продаст на росте.',
    enSummary:
      'No need to stare at candles: set your target price once and let the exchange auto-buy dips or take profit automatically.',
    ruSteps: [
      'На вкладке «Спот» переключи режим с «По рынку» на «Лимитный».',
      'Укажи цену (удобно кнопками -5% / +5%): например, ниже текущей для дешёвой покупки или выше — для авто-продажи.',
      'Когда цена на графике дойдёт до пунктирной линии — ордер сработает автоматически без траты энергии!',
    ],
    enSteps: [
      'On Spot, switch the order mode from Market to Limit.',
      'Pick a target price (use quick -5% / +5% presets): lower to buy a dip, higher to take profit automatically.',
      'Once live price crosses the dashed chart line, your order executes automatically!',
    ],
    ruTip:
      'Чтобы открыть следующий режим (Быстрые опционы), выставь хотя бы 1 лимитный ордер на Споте или сделай 4 сделки.',
    enTip:
      'To unlock Turbo Options next, place 1 Limit Order on Spot or complete 4 Spot trades.',
    ruCta: 'Попробовать лимитки',
    enCta: 'Try Limit Orders',
    targetTab: 'market',
    targetMarketTab: 'spot',
    tourContextId: 'market:limit',
    requiresFeature: 'bank',
    checkOwnCondition: (s) =>
      s.stats.tradesCount >= 2 || s.spotLimitOrders.length > 0 || s.debt > 0,
    progressText: (s) => ({
      ru: `Сделай 2 сделки на Споте (${Math.min(2, s.stats.tradesCount)}/2) или попробуй Банк`,
      en: `Complete 2 Spot trades (${Math.min(2, s.stats.tradesCount)}/2) or try the Bank`,
    }),
  },

  options: {
    id: 'options',
    icon: '⏱️',
    accentClass: 'amber',
    ruName: 'Быстрые опционы (30с / 60с)',
    enName: 'Turbo Options (30s / 60s)',
    ruBadge: 'Этап 3 · Прогнозы',
    enBadge: 'Stage 3 · Predictions',
    ruSummary:
      'Короткие прогнозы «ВЫШЕ» или «НИЖЕ» цены входа за 30 или 60 секунд с заранее известной выплатой.',
    enSummary:
      'Quick 30s or 60s predictions on whether price ends Higher or Lower than entry for a fixed payout.',
    ruSteps: [
      'На «Рынке» перейди во вкладку «Опционы», выбери время (30с или 60с) и сумму (до 25% капитала).',
      'Нажми «ВЫШЕ» или «НИЖЕ» — текущая цена зафиксируется как линия старта (Страйк).',
      'Если к концу таймера цена сдвинулась в твою сторону хотя бы на цент — сразу получаешь профит!',
    ],
    enSteps: [
      'On Market, open Options, choose 30s or 60s duration, and pick your stake (up to 25% of net worth).',
      'Tap HIGHER or LOWER — your strike price locks immediately.',
      'Finish on the right side of the strike when the timer hits zero to claim the fixed payout!',
    ],
    ruTip:
      'Сыграй 1 быстрый опцион на $10 (30 секунд) или доведи число сделок до 6 — откроется живой P2P-обменник!',
    enTip:
      'Complete 1 quick $10 Turbo Option (30s) or reach 6 trades to unlock P2P Exchange next!',
    ruCta: 'К опционам',
    enCta: 'Try Options',
    targetTab: 'market',
    targetMarketTab: 'options',
    tourContextId: 'market:options',
    requiresFeature: 'limit_orders',
    checkOwnCondition: (s) =>
      s.spotLimitOrders.length > 0 ||
      s.stats.tradesCount >= 4 ||
      s.optionHistory.length > 0 ||
      s.activeOption !== null,
    progressText: (s) => ({
      ru: `Выстави 1 лимитный ордер или сделай 4 сделки (${Math.min(4, s.stats.tradesCount)}/4)`,
      en: `Place 1 Limit Order or reach 4 trades (${Math.min(4, s.stats.tradesCount)}/4)`,
    }),
  },

  p2p: {
    id: 'p2p',
    icon: '🤝',
    accentClass: 'indigo',
    ruName: 'P2P-обменник',
    enName: 'P2P Exchange',
    ruBadge: 'Этап 4 · Живой обмен',
    enBadge: 'Stage 4 · Player Desk',
    ruSummary:
      'Торговля напрямую с реальными игроками через эскроу: забирай чужие предложения или выставляй свой курс обмена.',
    enSummary:
      'Trade directly with real players via safe escrow: take live offers or post your own custom exchange rate.',
    ruSteps: [
      'Открой «Рынок» → «Обмен»: во вкладке «Биржа» видны активные заявки других игроков.',
      'Хочешь свой курс? Перейди в «Мои ордера» и создай заявку на покупку или продажу — монеты резервируются безопасно.',
      'За успешные обмены игроки ставят оценки: высокий рейтинг доверия повышает твои лимиты!',
    ],
    enSteps: [
      'Open Market → P2P Desk: browse live offers posted by other real players.',
      'Want your own rate? Post a buy or sell order in My Orders — funds lock safely in escrow.',
      'Earn positive deal ratings to expand your maximum P2P trade limit!',
    ],
    ruTip:
      'Проведи 1 сделку/ордер в P2P или сделай 8 сделок на рынке, чтобы открыть Рейтинг, Сезон и Медали!',
    enTip:
      'Complete 1 P2P order/swap or reach 8 trades to unlock Leaderboard, Season & Medals!',
    ruCta: 'Открыть P2P',
    enCta: 'Open P2P',
    targetTab: 'market',
    targetMarketTab: 'p2p',
    tourContextId: 'market:p2p',
    requiresFeature: 'options',
    checkOwnCondition: (s) =>
      s.optionHistory.length >= 1 || s.stats.p2pDealsCount >= 1 || s.stats.tradesCount >= 6,
    progressText: (s) => ({
      ru: `Закрой 1 опцион (${Math.min(1, s.optionHistory.length)}/1) или сделай 6 сделок (${Math.min(6, s.stats.tradesCount)}/6)`,
      en: `Finish 1 Option (${Math.min(1, s.optionHistory.length)}/1) or reach 6 trades (${Math.min(6, s.stats.tradesCount)}/6)`,
    }),
  },

  social: {
    id: 'social',
    icon: '🏆',
    accentClass: 'emerald',
    ruName: 'Рейтинг, Сезон и Медали',
    enName: 'Top, Season & Medals',
    ruBadge: 'Этап 5 · Лиги и Топ',
    enBadge: 'Stage 5 · Rankings',
    ruSummary:
      'Живой рейтинг всех игроков и кланов, 21-дневная сезонная гонка и эксклюзивные награды для Топ-10.',
    enSummary:
      'Live player & clan leaderboards, 21-day seasonal leagues, and exclusive Top-10 cosmetics & medals.',
    ruSteps: [
      'В «Топе» можно нажать на любого игрока, чтобы посмотреть его профиль, портфель или написать в личку.',
      'Во вкладке «Сезон» отслеживай свой прогресс лиг и призы для Топ-10 сезона.',
      'В «Медалях» всегда можно бесплатно сменить заработанную рамку профиля и чата.',
    ],
    enSteps: [
      'In Top, tap any player to inspect their profile or send a direct message.',
      'In Season, track your league tier and exclusive Top-10 seasonal rewards.',
      'In Medals, equip earned frames and cosmetics permanently.',
    ],
    ruTip:
      'Улучши жильё в Магазине (выберись из коробки!) или сделай 10 сделок — откроется Листинг новых токенов!',
    enTip:
      'Upgrade housing in the Shop (leave the cardboard box!) or reach 10 trades to unlock Token Launchpad!',
    ruCta: 'Открыть Топ',
    enCta: 'Open Top',
    targetTab: 'social',
    tourContextId: 'social:top',
    requiresFeature: 'p2p',
    checkOwnCondition: (s) =>
      s.stats.p2pDealsCount >= 1 || s.userP2pOrders.length > 0 || s.stats.tradesCount >= 8,
    progressText: (s) => ({
      ru: `Проведи 1 P2P-обмен/ордер или сделай 8 сделок (${Math.min(8, s.stats.tradesCount)}/8)`,
      en: `Make 1 P2P swap/order or reach 8 trades (${Math.min(8, s.stats.tradesCount)}/8)`,
    }),
  },

  listing: {
    id: 'listing',
    icon: '🚀',
    accentClass: 'indigo',
    ruName: 'Листинг новых токенов',
    enName: 'Token Launchpad Listing',
    ruBadge: 'Этап 6 · Ранний запуск',
    enBadge: 'Stage 6 · Launchpad',
    ruSummary:
      'Покупка новых мемкоинов и токенов до старта публичных торгов: заходи на этапе подписки и продавай на волне иксов.',
    enSummary:
      'Subscribe to brand-new token launches before public trading starts, then sell into the opening surge.',
    ruSteps: [
      'Во вкладке «Рынок» → «Листинг» дождись фазы «Подписка» и внеси сумму (до 35% капитала).',
      'Когда таймер запустит «Торги», цена начнёт бурно расти или откатываться каждую секунду.',
      'Жми «Продать» в любой момент на пике волны, чтобы не остаться в откате к концу раунда.',
    ],
    enSteps: [
      'In Market → Listing, enter during Subscription (up to 35% of net worth).',
      'Once Trading opens, watch the live launch curve swing rapidly.',
      'Hit Sell on green hype before the launch wave cools off.',
    ],
    ruTip:
      'Пройди 1 раунд Листинга (или 12 сделок), чтобы открыть главный инструмент профи — Фьючерсы с плечом!',
    enTip:
      'Complete 1 Launchpad round (or 12 trades) to unlock Futures & Leverage next!',
    ruCta: 'К Листингу',
    enCta: 'Open Listing',
    targetTab: 'market',
    targetMarketTab: 'listing',
    tourContextId: 'market:listing',
    requiresFeature: 'social',
    checkOwnCondition: (s) =>
      s.housingId !== 'home_box' ||
      s.stats.tradesCount >= 10 ||
      s.listingHistory.length > 0 ||
      s.activeListing !== null,
    progressText: (s) => ({
      ru: `Улучши жильё в Магазине или сделай 10 сделок (${Math.min(10, s.stats.tradesCount)}/10)`,
      en: `Upgrade housing in Shop or reach 10 trades (${Math.min(10, s.stats.tradesCount)}/10)`,
    }),
  },

  futures: {
    id: 'futures',
    icon: '⚡',
    accentClass: 'indigo',
    ruName: 'Фьючерсы и плечи',
    enName: 'Futures & Leverage',
    ruBadge: 'Этап 7 · Про-режим',
    enBadge: 'Stage 7 · Pro Trading',
    ruSummary:
      'Мощный режим для разгона капитала: можно зарабатывать как на росте (LONG), так и на падении (SHORT) с плечом x2–x50.',
    enSummary:
      'Pro trading: profit on both rising (LONG) and falling (SHORT) markets using x2–x50 leverage.',
    ruSteps: [
      'LONG — ставка на рост. SHORT — ставка на падение (идеально под плохие новости или перегретый курс!).',
      'Плечо (начинай с x2–x5) умножает прибыль, но приближает ликвидацию (потерю залога при движении против тебя).',
      'Всегда ставь защиту TP/SL (авто-прибыль и стоп-лосс), чтобы не слить маржу на резкой свече!',
    ],
    enSteps: [
      'LONG bets price rises; SHORT profits when price falls (great on bearish news!).',
      'Leverage (start with x2–x5) multiplies gains, but brings liquidation closer if price moves against you.',
      'Always expand TP/SL before opening to auto-lock profit and cap downside.',
    ],
    ruTip:
      'Открой свою первую осторожную фьючерсную сделку (с x2 и Stop-Loss!) или сделай 15 сделок — откроется Копитрейдинг!',
    enTip:
      'Open 1 careful Futures position (try x2 with SL!) or reach 15 trades to unlock Copy Trading next!',
    ruCta: 'К фьючерсам',
    enCta: 'Try Futures',
    targetTab: 'market',
    targetMarketTab: 'futures',
    tourContextId: 'market:futures',
    requiresFeature: 'listing',
    checkOwnCondition: (s) =>
      s.listingHistory.length >= 1 ||
      s.stats.futuresOpened >= 1 ||
      s.futuresPos !== null ||
      s.stats.tradesCount >= 12,
    progressText: (s) => ({
      ru: `Сыграй 1 раунд Листинга (${Math.min(1, s.listingHistory.length)}/1) или сделай 12 сделок (${Math.min(12, s.stats.tradesCount)}/12)`,
      en: `Finish 1 Listing round (${Math.min(1, s.listingHistory.length)}/1) or reach 12 trades (${Math.min(12, s.stats.tradesCount)}/12)`,
    }),
  },

  copy: {
    id: 'copy',
    icon: '👥',
    accentClass: 'sky',
    ruName: 'Копитрейдинг лидеров',
    enName: 'Copy Trading',
    ruBadge: 'Этап 8 · Авто-копирование',
    enBadge: 'Stage 8 · Mirror Pros',
    ruSummary:
      'Доверь часть капитала авто-повторению сделок реальных топ-трейдеров рейтинга со встроенной защитой Стоп-Лосс.',
    enSummary:
      'Allocate capital to mirror real Top leaderboard traders across 6 automated trades with Stop-Loss protection.',
    ruSteps: [
      'Во вкладке «Рынок» → «Копитрейд» выбери игрока из Топа по винрейту (WR) и стилю риска.',
      'Укажи Стоп-Лосс (-15%..-50%) и бюджет (от $25): сделка сама остановится, если просадка достигнет лимита.',
      'Копи-бот делает серию до 6 сделок по 30 секунд. Комиссия лидеру платится только с чистой прибыли!',
    ],
    enSteps: [
      'In Market → Copy Trade, pick a top leaderboard trader by Win Rate and risk style.',
      'Set your Stop-Loss cap (-15%..-50%) and budget ($25+): auto-stops if drawdown hits your cap.',
      'The bot runs up to 6 trades (30s each) — profit share only applies if you finish in profit!',
    ],
    ruTip:
      'Запусти и заверши 1 серию Копитрейда (или набери 18 сделок), чтобы открыть Кланы и командные войны!',
    enTip:
      'Finish 1 Copy Trade session (or reach 18 trades) to unlock Clans & Clan Wars!',
    ruCta: 'К Копитрейду',
    enCta: 'Open Copy Trade',
    targetTab: 'market',
    targetMarketTab: 'copy',
    tourContextId: 'market:copy',
    requiresFeature: 'futures',
    checkOwnCondition: (s) =>
      s.stats.futuresOpened >= 1 ||
      s.copyHistory.length > 0 ||
      s.activeCopy !== null ||
      s.stats.tradesCount >= 15,
    progressText: (s) => ({
      ru: `Открой 1 фьючерсную сделку (${Math.min(1, s.stats.futuresOpened)}/1) или сделай 15 сделок (${Math.min(15, s.stats.tradesCount)}/15)`,
      en: `Open 1 Futures trade (${Math.min(1, s.stats.futuresOpened)}/1) or reach 15 trades (${Math.min(15, s.stats.tradesCount)}/15)`,
    }),
  },

  clans: {
    id: 'clans',
    icon: '🛡️',
    accentClass: 'sky',
    ruName: 'Кланы (20 уровней) и Сезон кланов',
    enName: 'Clans (20 Levels) & Clan Season',
    ruBadge: 'Этап 9 · Финал прогрессии',
    enBadge: 'Stage 9 · Endgame Teamplay',
    ruSummary:
      'Объединяйся с живыми игроками: качай клан до 20 уровня, изучай ветки баффов казны и борись за Топ-10 кланов сезона.',
    enSummary:
      'Team up with real players: level clans up to Lv.20, research treasury perks, and battle for Season Top-10 rewards.',
    ruSteps: [
      'Нажми на кнопку «Клан» в панели меню: вступи в активный клан или создай свой за $50 с тегом и девизом.',
      'Пополняй казну и прокачивай ветки исследований — это снижает комиссии и даёт клановые баффы всем участникам.',
      'Участвуй в волнах китов и турнирах дня — сезонный Топ-10 кланов забирает эксклюзивные рамки, кэш и опыт!',
    ],
    enSteps: [
      'Open Clan in the navigation bar to join an active team or create your own for $50.',
      'Contribute to the treasury and unlock research perks to lower fees for the entire squad.',
      'Score PnL during Whale Waves & daily tournaments — Season Top-10 clans win exclusive frames and cash!',
    ],
    ruTip:
      'В сильном клане торговать выгоднее: баффы снижают спред и комиссии, а в клановом чате всегда подскажут по рынку.',
    enTip:
      'Trading in a leveled clan pays off — team perks lower fees and clan chat helps spot market waves faster.',
    ruCta: 'Открыть Кланы',
    enCta: 'Open Clans',
    targetTab: 'clans',
    tourContextId: 'clans',
    requiresFeature: 'copy',
    checkOwnCondition: (s) =>
      s.copyHistory.length >= 1 ||
      Boolean(s.customSyndicate) ||
      s.stats.tradesCount >= 18,
    progressText: (s) => ({
      ru: `Заверши 1 серию Копитрейда (${Math.min(1, s.copyHistory.length)}/1) или сделай 18 сделок (${Math.min(18, s.stats.tradesCount)}/18)`,
      en: `Finish 1 Copy Trade (${Math.min(1, s.copyHistory.length)}/1) or reach 18 trades (${Math.min(18, s.stats.tradesCount)}/18)`,
    }),
  },
};

export function getUnlockedFeatures(
  state: GameState,
  coins: Coin[]
): Record<FeatureUnlockId, boolean> {
  const nw = getNetWorth(state, coins);
  const result = {} as Record<FeatureUnlockId, boolean>;
  for (const id of FEATURE_UNLOCK_ORDER) {
    const def = FEATURE_UNLOCKS[id];
    const prevOk = def.requiresFeature ? Boolean(result[def.requiresFeature]) : true;
    result[id] = prevOk && def.checkOwnCondition(state, nw);
  }
  return result;
}

export function isFeatureUnlocked(
  id: FeatureUnlockId,
  state: GameState,
  coins: Coin[]
): boolean {
  return getUnlockedFeatures(state, coins)[id];
}

export function getFeatureUnlockHint(
  id: FeatureUnlockId,
  state: GameState,
  coins: Coin[]
): string {
  const nw = getNetWorth(state, coins);
  const unlocked = getUnlockedFeatures(state, coins);
  const def = FEATURE_UNLOCKS[id];
  const en = state.lang === 'en';

  // Walk back to the earliest locked prerequisite in the chain so the newbie knows the exact next step
  let blockerId: FeatureUnlockId = id;
  while (FEATURE_UNLOCKS[blockerId].requiresFeature) {
    const prevId = FEATURE_UNLOCKS[blockerId].requiresFeature!;
    if (unlocked[prevId]) break;
    blockerId = prevId;
  }

  const blockerDef = FEATURE_UNLOCKS[blockerId];
  const progress = blockerDef.progressText(state, nw);

  if (blockerId !== id) {
    return en
      ? `🔒 ${def.enName}: Unlock "${blockerDef.enName}" first — ${progress.en}`
      : `🔒 ${def.ruName}: Сначала открой «${blockerDef.ruName}» — ${progress.ru}`;
  }
  return en ? `🔒 ${def.enName}: ${progress.en}` : `🔒 ${def.ruName}: ${progress.ru}`;
}

export function getNextLockedFeature(
  state: GameState,
  coins: Coin[],
  subset: FeatureUnlockId[] = FEATURE_UNLOCK_ORDER
): FeatureUnlockDef | null {
  const unlocked = getUnlockedFeatures(state, coins);
  for (const id of subset) {
    if (!unlocked[id]) {
      return FEATURE_UNLOCKS[id];
    }
  }
  return null;
}
