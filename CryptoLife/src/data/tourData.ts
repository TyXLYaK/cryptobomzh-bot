import type { CitySubtab, TabId } from '../types/game';

export interface TutorialContentItem {
  ruTitle: string;
  enTitle: string;
  ruBody: string;
  enBody: string;
  /** Optional scannable beginner bullet points. */
  ruBullets?: string[];
  enBullets?: string[];
  /** Concrete 1-sentence tactical hint shown in a highlighted strip. */
  ruAction: string;
  enAction: string;
  /** Short "What to tap" instruction for SmartTourOverlay. */
  ruWhat?: string;
  enWhat?: string;
  /** Short "Why & How it works" explanation for beginners. */
  ruWhy?: string;
  enWhy?: string;
  /** Tab the walkthrough should show while this step is on screen. */
  tab?: TabId;
  /** Optional city subtab to open automatically for this step. */
  citySubtab?: CitySubtab;
  /** Optional data-tour attribute to highlight and auto-scroll to. */
  tour?: string;
  /** Optional fallback data-tour attribute if primary element is hidden in current sub-state. */
  fallbackTour?: string;
  /** True when the player must tap the highlighted control itself to advance; false for informational panels. */
  requiresAction?: boolean;
  /** Optional interactive local mini-chart practice lesson (never touches real balance or server feed). */
  practiceScenario?: 'spot' | 'limit' | 'futures' | 'options' | 'listing';
  /** Optional compact legend explaining key symbols/abbreviations on this screen. */
  ruTerms?: Array<{ sym: string; label: string }>;
  enTerms?: Array<{ sym: string; label: string }>;
}

export const TUTORIAL_CONTENT: TutorialContentItem[] = [
  {
    ruTitle: '1/5 | Как ловить спад и пик на графике',
    enTitle: '1/5 | Catch the Dip & Sell the Peak',
    ruBody:
      'Потренируйся на мини-графике: купи монету на спаде (25% баланса), дождись роста и продай на пике.',
    enBody:
      'Practice on a mini-chart: buy the dip (25% of balance), ride the wave up, and sell at the peak.',
    ruAction: 'Пройди учебную сделку ниже — твой баланс не тратится.',
    enAction: 'Complete the quick demo trade below — local simulator only.',
    ruTerms: [
      { sym: '25%/50%', label: 'доля баланса на сделку' },
      { sym: 'PnL', label: 'прибыль или убыток' },
    ],
    enTerms: [
      { sym: '25%/50%', label: 'portion of balance per trade' },
      { sym: 'PnL', label: 'profit or loss' },
    ],
    tab: 'market',
    tour: 'market-chart',
    requiresAction: false,
    practiceScenario: 'spot',
  },
  {
    ruTitle: '2/5 | Живая панель Биржи (пробный вход)',
    enTitle: '2/5 | Live Exchange Panel (Sandbox)',
    ruBody:
      '25%/50%/ALL-IN задают сумму, а после покупки на графике появится пунктир «ВХОД». Продажа всегда 0⚡ и сразу подставляет 100% монет.',
    enBody:
      '25%/50%/ALL-IN set order size, and a dashed AVG entry line appears on the chart once you hold. Selling always costs 0⚡ and pre-fills 100%.',
    ruWhat: 'Нажми 25% в полосе (или «Тестовый старт» ниже)',
    enWhat: 'Tap 25% in the bar (or Test Buy below)',
    ruWhy: 'Заходи частями — так есть кэш на докупку и меньше проскальзывание на крупных ордерах.',
    enWhy: 'Enter in portions to keep spare cash and avoid extra large-order slippage.',
    ruAction: 'Нажми 25% или «Тестовый старт» — баланс не пострадает.',
    enAction: 'Tap 25% or Test Buy — your real balance stays untouched.',
    ruTerms: [
      { sym: 'ВХОД', label: 'пунктир твоей средней цены на графике' },
      { sym: '0⚡', label: 'продажа не тратит энергию' },
    ],
    enTerms: [
      { sym: 'AVG', label: 'dashed average entry line on chart' },
      { sym: '0⚡', label: 'selling spends no energy' },
    ],
    tab: 'market',
    tour: 'market-pct',
    fallbackTour: 'market-confirm',
    requiresAction: true,
  },
  {
    ruTitle: '3/5 | Шпаргалка по графику, новостям и китам',
    enTitle: '3/5 | Chart, News & Whale Waves Guide',
    ruBody:
      'Веди пальцем по графику для прицела, читай строку-подсказку под ним, а в кнопке «Как анализировать рынок» собраны 6 ориентиров: EMA, RSI, новости ($3–$15) и Волна китов 🐋.',
    enBody:
      'Drag your finger across the chart for a live crosshair, read the 1-line verdict below, and tap "How to analyze the market" for 6 visual clues: EMA, RSI, news ($3–$15), and Whale Waves 🐋.',
    ruWhat: 'Кнопка «Гайд по рынку» над терминалом',
    enWhat: '"Guide" button above the terminal',
    ruWhy: 'Помогает входить по тренду и отскокам и не попадаться в ложные шипы китов.',
    enWhy: 'Helps you ride trends/bounces and dodge whale stop-hunt spikes.',
    ruAction: 'Шпаргалка всегда под рукой — жми «Далее».',
    enAction: 'Open the guide anytime — tap Next to continue.',
    ruTerms: [
      { sym: 'EMA / RSI', label: 'линия тренда и термометр перегрева' },
      { sym: '🐋 :50–:59', label: 'Волна китов: +10% PnL, но свечи ×1.8' },
    ],
    enTerms: [
      { sym: 'EMA / RSI', label: 'trend curve & overbought/bounce gauge' },
      { sym: '🐋 :50–:59', label: 'Whale Wave: +10% PnL, 1.8x swings' },
    ],
    tab: 'market',
    tour: 'market-guide-btn',
    fallbackTour: 'market-chart',
    requiresAction: false,
  },
  {
    ruTitle: '4/5 | Энергия ⚡, Спокойствие 🧠 и Подработки',
    enTitle: '4/5 | Energy ⚡, Calm 🧠 & Side Jobs',
    ruBody:
      'Покупки тратят Энергию, продажа — 0⚡. Раз в день спи бесплатно (10с), а стартовый кэш без риска бери в «Город → Подработки».',
    enBody:
      'Buys use Energy, sells cost 0⚡. Sleep free once a day (10s), or earn risk-free cash in City → Side Jobs.',
    ruWhat: 'Шкалы ⚡, 🧠 и кнопка сна 🌙',
    enWhat: 'Energy ⚡, Calm 🧠 bars & Sleep 🌙 button',
    ruWhy: 'Лимитки, Опционы, Фьючерсы и Кланы открываются по мере сделок.',
    enWhy: 'Limits, Options, Futures, and Clans unlock step by step as you trade.',
    ruAction: 'Дальше — как хранить награды и VIP на Складе бустов.',
    enAction: 'Next — how to save & activate rewards in Boost Vault.',
    ruTerms: [
      { sym: '⚡', label: 'энергия на сделки и подработки' },
      { sym: '🧠', label: 'спокойствие — на 0 риски закрыты' },
      { sym: '🌙', label: 'сон — восстанавливает ⚡ и 🧠' },
    ],
    enTerms: [
      { sym: '⚡', label: 'energy for trades & side jobs' },
      { sym: '🧠', label: 'calm reserve — at 0 risky trades lock' },
      { sym: '🌙', label: 'sleep — restores ⚡ & 🧠' },
    ],
    tab: 'market',
    tour: 'header-stats',
    requiresAction: false,
  },
  {
    ruTitle: '5/5 | Склад бустов: ⚡, 🧠 и билеты VIP',
    enTitle: '5/5 | Boost Vault: ⚡, 🧠 & VIP Tickets',
    ruBody:
      '⚡ и 🧠 из заданий/пропуска не сгорают при полной шкале, а копятся на Складе (трата до +100⚡ и +80🧠 в день). Суточные VIP и бусты лежат на паузе до нажатия «Включить».',
    enBody:
      '⚡ & 🧠 from Quests and Season Pass never waste at full bars — they store in Boost Vault (100⚡ / -80🧠 daily cap). 24h VIP & boost tickets stay paused until you tap Activate.',
    ruWhat: 'Вход: тапни ⚡/🧠 сверху ИЛИ Портфель → Склад',
    enWhat: 'Access: tap ⚡/🧠 up top OR Portfolio → Boosts',
    ruWhy: 'С телефона полный склад открывается через «Ещё → Портфель → Склад бустов» (или кнопкой «Склад» в шторке ⚡/🧠).',
    enWhy: 'On mobile, open More → Portfolio → Boost Vault (or hit Vault inside the top ⚡/🧠 bar).',
    ruAction: 'Жми «Начать!» — теперь Биржа и Склад твои.',
    enAction: 'Tap Start! — Exchange and Boost Vault are yours.',
    ruTerms: [
      { sym: '⚡/🧠 сверху', label: 'быстрый склад с любого экрана' },
      { sym: 'Портфель → Склад', label: 'полный склад (на телефоне: Ещё)' },
      { sym: '24ч билеты', label: 'таймер стартует только по клику' },
    ],
    enTerms: [
      { sym: 'Top ⚡/🧠', label: 'quick vault from any screen' },
      { sym: 'Portfolio → Boosts', label: 'full vault (mobile: More tab)' },
      { sym: '24h tickets', label: 'timer starts only on Activate' },
    ],
    tab: 'market',
    tour: 'header-stats',
    requiresAction: false,
  },
];

export interface TourStep {
  ruTitle: string;
  enTitle: string;
  ruBody: string;
  enBody: string;
  ruWhat?: string;
  enWhat?: string;
  ruWhy?: string;
  enWhy?: string;
  tour: string;
  fallbackTour?: string;
  /** True when user must click the highlighted button/control; false when explaining an informational panel. */
  requiresAction?: boolean;
  /** Optional interactive local mini-chart practice lesson. */
  practiceScenario?: 'spot' | 'limit' | 'futures' | 'options' | 'listing';
  /** Optional compact legend explaining key symbols/abbreviations on this screen. */
  ruTerms?: Array<{ sym: string; label: string }>;
  enTerms?: Array<{ sym: string; label: string }>;
}

export type TourContextId =
  | 'home'
  | 'market:spot'
  | 'market:limit'
  | 'market:futures'
  | 'market:options'
  | 'market:staking'
  | 'market:grid'
  | 'market:listing'
  | 'market:p2p'
  | 'market:whales'
  | 'city:shop'
  | 'city:bank'
  | 'city:jobs'
  | 'social:top'
  | 'social:season'
  | 'social:medals'
  | 'clans'
  | 'mafia'
  | 'battleship'
  | 'race'
  | 'donate'
  | 'referral';

export const CONTEXT_TOURS: Record<TourContextId, TourStep[]> = {
  home: [
    {
      ruTitle: '1. Сцена и статус героя',
      enTitle: '1. Live Scene & Status',
      ruBody:
        'Здесь показаны твоё жильё, авто и одежда. Каждая покупка в Магазине сразу меняет сцену и открывает главы сюжета.',
      enBody:
        'Shows your current housing, car, and outfit. Shop upgrades update the scene and unlock story chapters.',
      ruWhat: 'Карточка сцены и кнопка «Дневник»',
      enWhat: 'Scene card & Story Diary button',
      ruWhy: 'Жильё выше коробки снимает штрафы и повышает лимит Банка.',
      enWhy: 'Upgrading housing removes penalties and expands your Bank limit.',
      tour: 'home-scene',
      requiresAction: false,
    },
    {
      ruTitle: '2. Три ветки статуса',
      enTitle: '2. Upgrade Pillars',
      ruBody:
        'Жильё, авто и одежда открываются по очереди. Прогресс и активные бонусы видны прямо здесь.',
      enBody:
        'Housing, cars, and gear unlock in order. Track progress and active bonuses here.',
      ruWhat: 'Карточки прогресса под сценой',
      enWhat: 'Progress cards below the scene',
      ruWhy: 'Выше статус — ниже комиссии на бирже и больше слотов ордеров.',
      enWhy: 'Higher tiers cut trading fees and unlock more order slots.',
      tour: 'home-pillars',
      requiresAction: false,
    },
    {
      ruTitle: '3. На Биржу',
      enTitle: '3. Go to Exchange',
      ruBody:
        'Главный капитал делается на торгах. Жми кнопку, чтобы сразу перейти к графикам.',
      enBody:
        'Trading drives your main income. Tap below to jump straight to the charts.',
      ruWhat: 'Зелёная кнопка «На Биржу»',
      enWhat: 'Green Go to Exchange button',
      ruWhy: 'Каждый новый инструмент Биржи открывается по шагам после сделок.',
      enWhy: 'Each new exchange tool unlocks step by step as you trade.',
      tour: 'home-cta',
      requiresAction: true,
    },
    {
      ruTitle: '4. Склад бустов (⚡, 🧠 и VIP)',
      enTitle: '4. Boost Vault (⚡, 🧠 & VIP)',
      ruBody:
        'Запасы ⚡/🧠 и суточные билеты VIP хранятся на Складе и не тратятся впустую. Быстрый вход — тап по ⚡ или 🧠 сверху; полный — Портфель → Склад бустов (на телефоне: Ещё → Портфель).',
      enBody:
        'Saved ⚡/🧠 reserves and 24h VIP tickets stay safe in Boost Vault without wasting at full bars. Tap ⚡ or 🧠 up top for quick access, or open Portfolio → Boost Vault (mobile: More → Portfolio).',
      ruWhat: 'Шкалы ⚡/🧠 сверху или Ещё → Портфель → Склад',
      enWhat: 'Top ⚡/🧠 bars or More → Portfolio → Boost Vault',
      ruWhy: 'Суточные билеты активируются только по нажатию — таймер не сгорает зря.',
      enWhy: '24h tickets stay paused until you tap Activate — zero wasted timer.',
      ruTerms: [
        { sym: '+100⚡ / +80🧠', label: 'дневной лимит со Склада' },
        { sym: 'Портфель', label: 'полный склад билетов VIP/бустов' },
      ],
      enTerms: [
        { sym: '+100⚡ / +80🧠', label: 'daily Vault usage cap' },
        { sym: 'Portfolio', label: 'full VIP & boost ticket storage' },
      ],
      tour: 'header-stats',
      requiresAction: false,
    },
  ],
  'market:spot': [
    {
      ruTitle: '1. Практика на графике: вход и выход',
      enTitle: '1. Chart Practice: Buy Dip & Sell Peak',
      ruBody:
        'На учебном графике попробуй поймать спад и закрыть сделку на пике до отката.',
      enBody:
        'Practice catching a dip and taking profit at the peak on a local mini-chart.',
      tour: 'market-chart',
      requiresAction: false,
      practiceScenario: 'spot',
    },
    {
      ruTitle: '2. Выбор монеты, прицел и новости ($3–$15)',
      enTitle: '2. Pick Coin, Crosshair & News ($3–$15)',
      ruBody:
        'Переключай пары сверху (ищи бейдж «Дно 24ч» или 🐋). Проведи пальцем по графику для точной цены свечи, а анализ новости ($3–$15 по твоему капиталу) раскроет монеты до волны.',
      enBody:
        'Switch pairs up top (spot "24h Low" or 🐋 badges). Drag across the chart for exact candle prices, and tap news analysis ($3–$15 scaled by capital) to reveal affected coins before the wave.',
      ruWhat: 'Кнопка выбора монеты с ▼',
      enWhat: 'Coin ticker selector with ▼',
      ruWhy: 'Новости дают 30с импульс (но 25% разворачиваются — фиксируй плюс вовремя).',
      enWhy: 'News drives a ~30s wave (25% reverse late — lock green profit early).',
      ruTerms: [
        { sym: 'Прицел', label: 'проведи пальцем по графику' },
        { sym: '$3–$15', label: 'анализ новости по капиталу' },
      ],
      enTerms: [
        { sym: 'Crosshair', label: 'drag finger over chart' },
        { sym: '$3–$15', label: 'news hint scaled to capital' },
      ],
      tour: 'market-coin-picker',
      fallbackTour: 'market-chart',
      requiresAction: true,
    },
    {
      ruTitle: '3. Пробная сделка, линия ВХОД и продажа 0⚡',
      enTitle: '3. Sandbox Spot Trade, AVG Line & 0⚡ Sell',
      ruBody:
        'После покупки на графике появляется пунктир «ВХОД» — сразу видно, в плюсе ли ты. Под графиком работает умная подсказка, а кнопка «Продать» сразу подставляет 100% монет (0⚡).',
      enBody:
        'Once bought, a dashed AVG line appears on the chart so you see profit at a glance. Read the 1-line verdict below the chart; tapping Sell pre-fills 100% of your bag (0⚡).',
      ruWhat: 'Кнопка «Купить / Продать»',
      enWhat: 'Buy / Sell confirm button',
      ruWhy: 'Входи по 25–50%, чтобы не ловить проскальзывание на крупных ордерах.',
      enWhy: 'Enter in 25–50% slices to avoid large-order slippage and keep spare cash.',
      ruTerms: [
        { sym: 'ВХОД', label: 'средняя цена покупки на графике' },
        { sym: '0⚡', label: 'продажа всегда бесплатна по энергии' },
      ],
      enTerms: [
        { sym: 'AVG', label: 'average entry line on chart' },
        { sym: '0⚡', label: 'selling always costs zero energy' },
      ],
      tour: 'market-confirm',
      fallbackTour: 'market-side',
      requiresAction: true,
    },
    {
      ruTitle: '4. Шпаргалка «Как анализировать рынок» и Киты 🐋',
      enTitle: '4. "How to analyze the market" & Whales 🐋',
      ruBody:
        'Под терминалом собраны 6 понятных ориентиров: таймфреймы с прицелом, EMA, RSI/L—H, новости, проскальзывание и полный разбор Волны китов (:50–:59).',
      enBody:
        'Below the terminal you have 6 plain-English clues: timeframes & crosshair, EMA, RSI/L—H, news, slippage, and a full Whale Wave (:50–:59) playbook.',
      ruWhat: 'Кнопка «Гайд по рынку» над терминалом',
      enWhat: '"Guide" button above the terminal',
      ruWhy: 'Открывай в любой момент — и выбирай разделы обучения через кнопку «Разделы» сверху.',
      enWhy: 'Open anytime — or jump to any lesson via the Sections button up top.',
      tour: 'market-guide-btn',
      fallbackTour: 'market-chart',
      requiresAction: false,
    },
  ],
  'market:whales': [
    {
      ruTitle: '1. Когда приходит Волна китов (:50–:59)',
      enTitle: '1. When Whale Waves Hit (:50–:59)',
      ruBody:
        'Каждый час в последние 10 минут (:50–:59) крупные игроки заходят в 1 случайную монету — она помечается значком 🐋 в шапке Биржи и списке монет.',
      enBody:
        'Every hour from :50 to :59, whales target 1 coin marked with 🐋 in the Exchange header and coin picker.',
      ruWhat: 'Полоса 🐋 Киты и таймер над графиком',
      enWhat: '🐋 Whale banner & countdown above the chart',
      ruWhy: 'Прибыльные закрытые сделки по этой монете дают бонус +10% к PnL и рейтингу!',
      enWhy: 'Profitable closed trades on the whale coin earn +10% bonus PnL!',
      ruTerms: [
        { sym: ':50–:59', label: '10 минут в конце каждого часа' },
        { sym: '+10% PnL', label: 'бонус за профит по монете китов' },
      ],
      enTerms: [
        { sym: ':50–:59', label: 'last 10 min of every hour' },
        { sym: '+10% PnL', label: 'bonus on profitable whale trades' },
      ],
      tour: 'market-chart',
      requiresAction: false,
    },
    {
      ruTitle: '2. Что происходит внутри: ×1.8 и 30% ложных шипов',
      enTitle: '2. Inside the Wave: 1.8x Swings & Stop-Hunts',
      ruBody:
        'Волатильность вырастает в 1.8 раза, а ~30% рывков — это «сбор стопов»: резкий ложный шип в одну сторону на 1–2 тика, чтобы ликвидировать жадные плечи, и моментальный разворот.',
      enBody:
        'Volatility surges 1.8x and ~30% of phases are stop-hunts: a violent 1–2 tick fakeout spike that liquidates high leverage before snapping back the real way.',
      ruWhat: 'Длинные фитили свечей на графике',
      enWhat: 'Long candlestick wicks on the chart',
      ruWhy: 'Если монета у дна 24ч — киты чаще толкают её вверх; если на пике 24ч — чаще льют вниз.',
      enWhy: 'Near 24h Low whales lean upward toward fair value; near 24h High they lean downward.',
      ruTerms: [
        { sym: '×1.8', label: 'ускорение размаха свечей' },
        { sym: 'Стоп-хант', label: 'ложный шип против толпы (30%)' },
      ],
      enTerms: [
        { sym: '1.8x', label: 'amplified candle swings' },
        { sym: 'Stop-hunt', label: 'fake liquidity spike (30%)' },
      ],
      tour: 'market-chart',
      requiresAction: false,
    },
    {
      ruTitle: '3. Как правильно торговать на китах',
      enTitle: '3. How to Trade Whale Waves Safely',
      ruBody:
        'На Споте выкупай резкие красные шипы частями по 25–50% и быстро забирай +2–5% отскок (0⚡ на продажу). На Фьючерсах держи плечо не выше x2–x5 со стопом SL, а в Опционах помни про сниженную выплату во время волны.',
      enBody:
        'On Spot, buy sharp red wicks in 25–50% slices and take quick +2–5% bounces (0⚡ sell). On Futures keep leverage at x2–x5 with SL, and note Options payouts narrow slightly during Whale Waves.',
      ruWhat: 'Панель ордеров под графиком',
      enWhat: 'Order controls below the chart',
      ruWhy: 'Не влетай ALL-IN в первую секунду свечи — дай ложному шипу отработать.',
      enWhy: 'Never ape ALL-IN on tick 1 — let the fakeout wick finish first.',
      tour: 'market-spot-panel',
      fallbackTour: 'market-chart',
      requiresAction: false,
    },
  ],
  'market:limit': [
    {
      ruTitle: '1. Как работает Лимитка на графике',
      enTitle: '1. How Limit Orders Work on Chart',
      ruBody:
        'Посмотри на симуляторе: задаёшь цену ниже рынка (-8%), и биржа сама покупает, когда курс опускается к линии.',
      enBody:
        'Try it live: set a target below market (-8%) and watch the exchange buy automatically on the dip.',
      ruTerms: [
        { sym: 'Лимитка', label: 'авто-заявка по твоей цене' },
        { sym: '-5% / +5%', label: 'отступ от текущей цены' },
      ],
      enTerms: [
        { sym: 'Limit', label: 'auto-order at your target price' },
        { sym: '-5% / +5%', label: 'offset from current price' },
      ],
      tour: 'market-chart',
      requiresAction: false,
      practiceScenario: 'limit',
    },
    {
      ruTitle: '2. Переход в Лимитки',
      enTitle: '2. Switch to Limit Mode',
      ruBody:
        'В реальной панели переключи «По рынку» на «Лимит» и выбери отступ (-5% / +5%).',
      enBody:
        'Switch Market to Limit in the live panel and tap an offset (-5% / +5%).',
      ruWhat: 'Переключатель «Лимит»',
      enWhat: 'Limit mode toggle',
      ruWhy: 'Не нужно сидеть у экрана — заявка сработает сама.',
      enWhy: 'No screen-watching needed — the order executes automatically.',
      tour: 'market-mode',
      fallbackTour: 'market-side',
      requiresAction: true,
    },
    {
      ruTitle: '3. Выставить заявку',
      enTitle: '3. Place Limit Order',
      ruBody:
        'Нажми «Поставить лимитку» — заявка протестируется на учебном счёте.',
      enBody:
        'Tap Place Limit Order to test placing an auto-order in sandbox mode.',
      ruWhat: 'Кнопка «Поставить лимитку»',
      enWhat: 'Place Limit button',
      ruWhy: 'Первая реальная лимитка откроет Рейтинг, Сезон и Медали.',
      enWhy: 'Your first live limit order unlocks Top, Season & Medals.',
      tour: 'market-confirm',
      requiresAction: true,
    },
  ],
  'market:futures': [
    {
      ruTitle: '1. Практика: LONG x5 и защита TP/SL',
      enTitle: '1. Practice: LONG x5 & TP/SL Safety',
      ruBody:
        'На учебном графике открой LONG x5 со страховкой TP/SL — увидишь, как профит фиксируется сам без риска ликвидации.',
      enBody:
        'Open a demo LONG x5 with TP/SL lines to see how auto-profit protects you from liquidation.',
      ruTerms: [
        { sym: 'LONG / SHORT', label: 'ставка на рост / падение' },
        { sym: 'x2–x50', label: 'плечо (усиливает плюс и минус)' },
        { sym: 'TP / SL', label: 'авто-выход в плюс / стоп-убыток' },
      ],
      enTerms: [
        { sym: 'LONG / SHORT', label: 'bet on price up / down' },
        { sym: 'x2–x50', label: 'leverage (amplifies gain & risk)' },
        { sym: 'TP / SL', label: 'take profit / stop loss' },
      ],
      tour: 'market-chart',
      requiresAction: false,
      practiceScenario: 'futures',
    },
    {
      ruTitle: '2. Залог (Маржа) и TP / SL',
      enTitle: '2. Margin Stake & TP / SL',
      ruBody:
        'Маржа — максимум, которым ты рискуешь. Начинай с x2–x5 и всегда ставь SL%, особенно на Волне китов 🐋 (там 30% резких шипов сбривают высокие плечи).',
      enBody:
        'Margin caps your max loss. Start at x2–x5 and always set SL%, especially during Whale Waves 🐋 (30% fake spikes liquidate high leverage).',
      ruWhat: 'Поля TP% и SL% над кнопками входа',
      enWhat: 'TP% and SL% auto-close fields',
      ruWhy: 'Открытый фьючерс тратит -7⚡ и -5🧠 каждые 20с — не держи его вечно.',
      enWhy: 'Open futures drain -7⚡ and -5🧠 every 20s — close once target hits.',
      ruTerms: [
        { sym: 'Маржа', label: 'залог сделки (макс. риск)' },
        { sym: 'Ликв.', label: 'цена, при которой залог сгорает' },
      ],
      enTerms: [
        { sym: 'Margin', label: 'collateral at risk' },
        { sym: 'Liq.', label: 'price where margin liquidates' },
      ],
      tour: 'market-futures-tpsl',
      fallbackTour: 'market-futures-lev',
      requiresAction: false,
    },
    {
      ruTitle: '3. Вход: LONG или SHORT',
      enTitle: '3. Enter LONG or SHORT',
      ruBody:
        'LONG зарабатывает на росте, SHORT — на падении. Сделай тестовый вход.',
      enBody:
        'LONG profits on upside; SHORT profits on drops. Tap either for a sandbox test.',
      ruWhat: 'Кнопки LONG / SHORT',
      enWhat: 'LONG or SHORT CTA buttons',
      ruWhy: 'Фьючерсы позволяют зарабатывать даже на плохих новостях и обвалах.',
      enWhy: 'Futures let you profit even during bearish dumps.',
      tour: 'market-futures-cta',
      requiresAction: true,
    },
  ],
  'market:options': [
    {
      ruTitle: '1. Практика: Прогноз по линии страйка',
      enTitle: '1. Practice: Strike Line Prediction',
      ruBody:
        'Потренируйся на мини-графике: зафиксируй страйк кнопкой ▲ ВЫШЕ и удержись выше линии до конца таймера.',
      enBody:
        'Practice locking a strike price with ▲ HIGHER and finishing above the line before expiry.',
      ruTerms: [
        { sym: 'Страйк', label: 'линия цены в момент входа' },
        { sym: '▲ / ▼', label: 'прогноз выше или ниже линии' },
      ],
      enTerms: [
        { sym: 'Strike', label: 'entry price reference line' },
        { sym: '▲ / ▼', label: 'predict above or below line' },
      ],
      tour: 'market-chart',
      requiresAction: false,
      practiceScenario: 'options',
    },
    {
      ruTitle: '2. Таймер и прогноз ВЫШЕ / НИЖЕ',
      enTitle: '2. Timer & HIGHER / LOWER',
      ruBody:
        'Выбери 30с или 60с и нажми ▲ ВЫШЕ или ▼ НИЖЕ — выплата известна заранее (на Волне китов 🐋 коэффициент чуть ниже из-за резких свечей).',
      enBody:
        'Pick 30s or 60s and tap ▲ HIGHER or ▼ LOWER — payout is fixed upfront (slightly tighter on Whale Wave 🐋 coins due to 1.8x volatility).',
      ruWhat: 'Кнопки ▲ ВЫШЕ или ▼ НИЖЕ',
      enWhat: '▲ HIGHER or ▼ LOWER buttons',
      ruWhy: '1 завершённый опцион откроет Листинг новых токенов.',
      enWhy: '1 completed option unlocks Token Launchpad.',
      tour: 'market-options-cta',
      fallbackTour: 'market-options-dur',
      requiresAction: true,
    },
  ],
  'market:staking': [
    {
      ruTitle: '1. Пулы и доходность в день',
      enTitle: '1. Pools & Daily Coin Yield',
      ruBody:
        'Выбери монету на балансе и срок: Гибкий пул выводится сразу, а срочные 24ч / 72ч платят в 1.4–1.85 раза больше.',
      enBody:
        'Pick a held coin and pool term: Flexible exits instantly, while 24h / 72h locks pay 1.4x–1.85x higher yield.',
      ruWhat: 'Выбор монеты, срока и буфера начислений',
      enWhat: 'Coin, term & yield buffer',
      ruWhy: 'Проценты капают в самой монете, но курс может падать и расти.',
      enWhy: 'Rewards accrue in the coin itself while live market price still moves.',
      tour: 'staking-panel',
      requiresAction: false,
    },
    {
      ruTitle: '2. Разморозка (анбондинг) и серия',
      enTitle: '2. Unbonding & Claim Streak',
      ruBody:
        'Забирай или реинвестируй проценты до заполнения буфера (24ч/36ч). После окончания лока у срочных пулов есть разморозка 1ч / 3ч без процентов.',
      enBody:
        'Claim or compound before the 24h/36h buffer fills. Fixed pools have a 1h / 3h unbonding wait with 0% yield.',
      ruWhat: 'Активные вклады и таймер разморозки',
      enWhat: 'Active stakes & unbonding timer',
      ruWhy: 'Планируй вывод заранее или используй срочный выход со штрафом 2–4%.',
      enWhy: 'Plan exits ahead of rallies or use instant exit for a 2–4% penalty.',
      tour: 'staking-positions',
      fallbackTour: 'staking-panel',
      requiresAction: false,
    },
  ],
  'market:grid': [
    {
      ruTitle: '1. Коридор и уровни сетки',
      enTitle: '1. Corridor & Grid Levels',
      ruBody:
        'Бот делит бюджет 50/50 между долларами и монетой, торгует внутри коридора даже в офлайне (до 12 ч) с мейкер-комиссией 0.04% и даёт +10% к спреду в Волне китов.',
      enBody:
        'Splits your budget 50/50 between USD and coin, trades inside the range even offline (up to 12h) at 0.04% maker fee, and earns +10% spread during Whale Waves.',
      ruWhat: 'Пресеты коридора ±2% / ±4% / ±8% и число уровней',
      enWhat: 'Range presets ±2% / ±4% / ±8% & grid levels',
      ruWhy: 'Отлично работает в боковике и на волнах, но на сильном обвале держи включённым Стоп-лосс.',
      enWhy: 'Great in sideways swings and waves; keep Stop-Loss enabled against sharp crashes.',
      tour: 'grid-panel',
      requiresAction: false,
    },
    {
      ruTitle: '2. Снятие прибыли и остановка',
      enTitle: '2. Profit Harvest & Stop Options',
      ruBody:
        'Заработанный спред сетки можно снимать на баланс без остановки бота, а при закрытии — вывести всё в $ или оставить монеты.',
      enBody:
        'Harvest realized grid spread to cash without stopping, or close into USD / keep coins anytime.',
      ruWhat: 'Карточка активного бота и полоса коридора',
      enWhat: 'Active bot card & live range bar',
      ruWhy: 'Следи за выходом цены за пределы сетки и обновляй коридор под новый рынок.',
      enWhy: 'Watch for breakouts above or below range and relaunch in fresh corridors.',
      tour: 'grid-positions',
      fallbackTour: 'grid-panel',
      requiresAction: false,
    },
  ],
  'market:listing': [
    {
      ruTitle: '1. Практика: Волна хайпа и слив',
      enTitle: '1. Practice: Hype Surge & Dump',
      ruBody:
        'Подпишись на токен по 1.0x и успей продать на пике до того, как ранние киты сольют курс!',
      enBody:
        'Subscribe at 1.0x and sell into the opening surge before early whales dump!',
      ruTerms: [
        { sym: '1.0x', label: 'цена входа на подписке' },
        { sym: '2.5x', label: 'множитель прибыли от старта' },
      ],
      enTerms: [
        { sym: '1.0x', label: 'subscription entry price' },
        { sym: '2.5x', label: 'profit multiplier from launch' },
      ],
      tour: 'listing-card',
      requiresAction: false,
      practiceScenario: 'listing',
    },
    {
      ruTitle: '2. Живой раунд Листинга',
      enTitle: '2. Live Launchpad Round',
      ruBody:
        'Вноси сумму на этапе «Подписка» (до 35% капитала) и жми «Продать» на зелёном множителе.',
      enBody:
        'Allocate during Subscription (up to 35% net worth) and hit Sell on green multipliers.',
      ruWhat: 'Карточка раунда и кнопка продажи',
      enWhat: 'Round card & Sell control',
      ruWhy: '1 раунд Листинга откроет Фьючерсы с плечом.',
      enWhy: 'Finishing 1 Launchpad round unlocks Futures next.',
      tour: 'listing-action',
      fallbackTour: 'listing-card',
      requiresAction: false,
    },
  ],
  'market:p2p': [
    {
      ruTitle: '1. Вкладки P2P-обменника',
      enTitle: '1. P2P Tabs',
      ruBody:
        'Меняйся монетами напрямую с игроками через эскроу — без рыночного проскальзывания.',
      enBody:
        'Swap coins directly with players via escrow with zero chart slippage.',
      ruWhat: 'Вкладки «Биржа / Мои ордера / Рейтинг»',
      enWhat: 'Board / My Orders / Trust tabs',
      ruWhy: 'Лови выгодный курс у других или выставляй свой ордер.',
      enWhy: 'Take below-market offers or post your own custom rate.',
      ruTerms: [
        { sym: 'Эскроу', label: 'гарант — деньги защищены' },
        { sym: 'Trust', label: 'рейтинг доверия и лимит сделок' },
      ],
      enTerms: [
        { sym: 'Escrow', label: 'protected deal guarantee' },
        { sym: 'Trust', label: 'seasonal rating & volume cap' },
      ],
      tour: 'p2p-tabs',
      requiresAction: true,
    },
    {
      ruTitle: '2. Эскроу и сезонный рейтинг',
      enTitle: '2. Escrow & Seasonal Trust',
      ruBody:
        'Средства блокируются гарантом автоматически. Хорошие отзывы поднимают твои лимиты и рейтинг доверия.',
      enBody:
        'Funds lock automatically in escrow. Positive ratings raise your seasonal trust and trade limits.',
      ruWhat: 'Лента активных заявок игроков',
      enWhat: 'Live player offers feed',
      ruWhy: '1 P2P-сделка откроет Быстрые опционы (30с / 60с).',
      enWhy: '1 P2P deal unlocks Turbo Options (30s / 60s).',
      tour: 'p2p-deals',
      fallbackTour: 'p2p-tabs',
      requiresAction: false,
    },
  ],
  'city:shop': [
    {
      ruTitle: '1. Отделы Магазина',
      enTitle: '1. Shop Categories',
      ruBody:
        '«Тонус» восстанавливает ⚡ и 🧠, «Апгрейды» режут комиссии, а в «Сюжете» собраны Жильё, Авто и Одежда.',
      enBody:
        'Tone restores ⚡ & 🧠, Upgrades cut fees, and Story combines Housing, Cars, and Outfits.',
      ruWhat: 'Вкладки «Тонус / Апгрейды / Сюжет»',
      enWhat: 'Tone / Upgrades / Story tabs',
      ruWhy: 'Покупки в «Сюжете» двигают главы истории, снижают комиссии и поднимают лимит Банка.',
      enWhy: 'Story upgrades unlock chapters, cut fees, and raise your Bank credit limit.',
      ruTerms: [
        { sym: '💳', label: 'лимит кредита в Банке' },
        { sym: '📋 лим.', label: 'слоты лимитных ордеров' },
        { sym: '💸 /нед', label: 'расход на содержание в неделю' },
      ],
      enTerms: [
        { sym: '💳', label: 'Bank credit limit' },
        { sym: '📋 lim.', label: 'active limit order slots' },
        { sym: '💸 /wk', label: 'weekly upkeep cost' },
      ],
      tour: 'shop-tabs',
      requiresAction: true,
    },
    {
      ruTitle: '2. Пробная покупка',
      enTitle: '2. Test Purchase',
      ruBody:
        'Нажми на кнопку цены — пройдёт учебная покупка без списания реальных денег.',
      enBody:
        'Tap a price button to test purchasing with sandbox funds.',
      ruWhat: 'Кнопка цены под товаром',
      enWhat: 'Price button on an item card',
      ruWhy: 'Если вещь пока закрыта по сюжету — кнопка сама подскажет, что купить сначала.',
      enWhy: 'Locked story items show the exact prerequisite right on their button.',
      tour: 'shop-buy',
      fallbackTour: 'shop-tabs',
      requiresAction: true,
    },
  ],
  'city:bank': [
    {
      ruTitle: '1. Кредит под оборот',
      enTitle: '1. Credit Line',
      ruBody:
        'Не хватает на удачный вход? Банк выдаёт займ (+5%/день). Нажми «Взять» для теста.',
      enBody:
        'Short on cash for a dip? Borrow at +5%/day. Tap Borrow for a risk-free test.',
      ruWhat: 'Кнопка «Взять»',
      enWhat: 'Highlighted Borrow button',
      ruWhy: 'Лимит растёт вместе с твоим жильём (до $1,000 в пентхаусе).',
      enWhy: 'Your credit limit scales with housing (up to $1,000 in a penthouse).',
      ruTerms: [
        { sym: '+5%/д', label: 'процент на остаток долга' },
        { sym: '$1,800', label: 'порог банкротства забега' },
      ],
      enTerms: [
        { sym: '+5%/d', label: 'daily interest on debt' },
        { sym: '$1,800', label: 'run bankruptcy threshold' },
      ],
      tour: 'bank-loan',
      requiresAction: true,
    },
    {
      ruTitle: '2. Погашение и порог $1,800',
      enTitle: '2. Repay & $1,800 Cap',
      ruBody:
        'Забрал прибыль — сразу гаси долг. На $1,800 забег сбросится, но медали и покупки Stars останутся.',
      enBody:
        'Repay right after taking profit. Hitting $1,800 resets the run while keeping medals & Stars items.',
      ruWhat: 'Шкала долга и кнопка погашения',
      enWhat: 'Debt gauge & Repay control',
      ruWhy: 'Не копи проценты — 5% в день быстро съедают маржу.',
      enWhy: 'Avoid compounding — 5%/day eats into trading gains fast.',
      tour: 'bank-repay',
      requiresAction: false,
    },
  ],
  'city:jobs': [
    {
      ruTitle: '1. Подработки без риска',
      enTitle: '1. Risk-Free Side Jobs',
      ruBody:
        'Пока активы до $400, смены дают гарантированные доллары. Нажми — сейчас пройдёт тестово.',
      enBody:
        'Guaranteed cash shifts while net assets are ≤ $400. Tap one for a sandbox test.',
      ruWhat: 'Кнопка подработки',
      enWhat: 'Highlighted side-job button',
      ruWhy: 'Быстрая страховка на старте или если не хватает на покупку.',
      enWhy: 'Reliable cash boost early on or whenever you need extra liquidity.',
      tour: 'bank-job',
      requiresAction: true,
    },
  ],
  'social:top': [
    {
      ruTitle: '1. Рейтинг, Сезон и Медали',
      enTitle: '1. Rankings, Season & Medals',
      ruBody:
        'Переключайся между живым топом, 21-дневным сезоном и своей коллекцией рамок.',
      enBody:
        'Switch between live rankings, the 21-day season race, and your frames collection.',
      ruWhat: 'Вкладки «Рейтинг / Сезон / Медали»',
      enWhat: 'Rankings / Season / Medals tabs',
      ruWhy: 'Нажми на любого игрока в списке, чтобы открыть профиль или написать ЛС.',
      enWhy: 'Tap any player to inspect their profile or send a DM.',
      ruTerms: [
        { sym: 'pts', label: 'очки сезона за чистую прибыль' },
        { sym: 'ROI', label: '% прироста капитала за сезон' },
      ],
      enTerms: [
        { sym: 'pts', label: 'season points from net profit' },
        { sym: 'ROI', label: '% seasonal capital growth' },
      ],
      tour: 'social-tabs',
      requiresAction: true,
    },
    {
      ruTitle: '2. Гонка за Топ-10',
      enTitle: '2. Top-10 Season Race',
      ruBody:
        'Очки сезона идут за чистую прибыль с торгов, листингов и волн китов.',
      enBody:
        'Net profit from trades, listings, and whale waves grows your seasonal rank.',
      ruWhat: 'Таблица лидеров',
      enWhat: 'Live ranked leaderboard',
      ruWhy: 'Топ-10 сезона получает вечные рамки и редкие медали.',
      enWhy: 'Season Top-10 earns permanent collector frames and medals.',
      tour: 'social-content',
      requiresAction: false,
    },
  ],
  'social:season': [
    {
      ruTitle: '1. Сезон 21 день и призы',
      enTitle: '1. 21-Day Season & Rewards',
      ruBody:
        'Здесь твоя лига, таймер цикла и эксклюзивные призы за Топ-10 игроков и кланов.',
      enBody:
        'Your current league, cycle timer, and exclusive Top-10 player & clan rewards.',
      ruWhat: 'Карточка сезона и уровни наград',
      enWhat: 'Season summary & reward tiers',
      ruWhy: 'Нажми на любой уровень приза, чтобы примерить рамку профиля и чата.',
      enWhy: 'Tap any reward tier to preview the profile & chat frame live.',
      ruTerms: [
        { sym: 'Лига', label: 'твой ранг по очкам pts' },
        { sym: 'Медаль', label: 'вечная награда в профиль' },
      ],
      enTerms: [
        { sym: 'League', label: 'your tier by season pts' },
        { sym: 'Medal', label: 'permanent profile trophy' },
      ],
      tour: 'social-content',
      requiresAction: false,
    },
    {
      ruTitle: '2. Награды пропуска → Склад бустов',
      enTitle: '2. Pass Rewards → Boost Vault',
      ruBody:
        '⚡, 🧠 и билеты VIP/бустов (24ч) из пропуска падают на Склад и лежат на паузе. Включай в нужный момент: тап ⚡/🧠 сверху или Портфель → Склад бустов.',
      enBody:
        '⚡, 🧠, and 24h VIP/boost tickets from Pass go into Boost Vault paused until use. Activate anytime via top ⚡/🧠 or Portfolio → Boost Vault.',
      ruWhat: 'Тап ⚡/🧠 сверху или Ещё → Портфель → Склад бустов',
      enWhat: 'Top ⚡/🧠 bar or More → Portfolio → Boost Vault',
      ruWhy: 'Склад бережёт награды, когда шкалы уже полные, а лимит трат +100⚡ / +80🧠 в день держит честный баланс.',
      enWhy: 'Saves energy when bars are full; +100⚡ / +80🧠 daily usage caps keep seasons fair.',
      tour: 'social-content',
      requiresAction: false,
    },
  ],
  'social:medals': [
    {
      ruTitle: '1. Вечные медали и рамки',
      enTitle: '1. Eternal Medals & Frames',
      ruBody:
        'Заслуженные награды остаются навсегда. Надевай любую рамку профиля или чата в один тап.',
      enBody:
        'Earned rewards stay permanently. Equip any profile or chat frame with one tap.',
      ruWhat: 'Коллекция медалей и рамок',
      enWhat: 'Medals & frames showcase',
      ruWhy: 'Рамки видны всем в чате, топе и мини-играх.',
      enWhy: 'Frames show across Chat, Leaderboards, and minigames.',
      tour: 'social-content',
      requiresAction: false,
    },
  ],
  clans: [
    {
      ruTitle: '1. Кланы до 20 уровня и состав',
      enTitle: '1. Lv.20 Clans & Squad Roles',
      ruBody:
        'Вступи в клан или создай свой ($50). Уровень казны не сгорает, а при уходе главы роль переходит заму.',
      enBody:
        'Join a clan or found your own ($50). Treasury progress stays permanent, and leadership passes to the senior deputy.',
      ruWhat: 'Штаб клана и вкладки управления',
      enWhat: 'Clan HQ & management tabs',
      ruWhy: 'Ветки казны снижают комиссии и поднимают потолок ⚡ и 🧠 до 220.',
      enWhy: 'Treasury perks cut fees and raise ⚡/🧠 caps up to 220.',
      ruTerms: [
        { sym: 'Казна', label: 'общий фонд для баффов клана' },
        { sym: 'XP', label: 'опыт за взносы и сделки $10+' },
      ],
      enTerms: [
        { sym: 'Treasury', label: 'shared fund for clan perks' },
        { sym: 'XP', label: 'earned via donations & $10+ wins' },
      ],
      tour: 'social-join',
      requiresAction: false,
    },
    {
      ruTitle: '2. Опыт клана и Волна китов',
      enTitle: '2. Clan XP & Whale Waves',
      ruBody:
        'Взносы в казну и прибыльные сделки от $10 качают уровень клана и очки гонки за Топ-10 сезона.',
      enBody:
        'Treasury donations and $10+ winning trades earn Clan XP and score points for the Season Top-10.',
      ruWhat: 'Казна, исследования и клановая гонка',
      enWhat: 'Treasury, perks & seasonal race',
      ruWhy: 'Глава управляет ролями, инвайтами и политикой клана.',
      enWhy: 'Leaders manage roles, invites, and clan settings.',
      tour: 'social-join',
      requiresAction: false,
    },
  ],
  mafia: [
    {
      ruTitle: '1. Столы 5–10 игроков',
      enTitle: '1. 5–10 Player Tables',
      ruBody:
        'Создай комнату с настройкой таймеров (или паролем) либо зайди за открытый стол.',
      enBody:
        'Create a custom room (timers or password) or join an open table.',
      ruWhat: 'Создание стола и список комнат',
      enWhat: 'Create Table & open rooms list',
      ruWhy: 'Живой блеф с игроками — вычисляй Скамеров до ночи.',
      enWhy: 'Live social deduction — uncover the Scammers before night falls.',
      tour: 'mafia-lobby',
      fallbackTour: 'mafia-table',
      requiresAction: false,
    },
    {
      ruTitle: '2. Ночные роли и день',
      enTitle: '2. Night Roles & Day Votes',
      ruBody:
        'Днём — общее голосование. Ночью Хакер проверяет, Админ защищает, ДДоСер блокирует, а Скамеры атакуют.',
      enBody:
        'Vote by day. At night Hacker inspects, Admin protects, DDoSer blocks, Scammers strike.',
      ruWhat: 'Игровой стол и чат партии',
      enWhat: 'Game table & match chat',
      ruWhy: 'Победы идут в достижения и боевую статистику профиля.',
      enWhy: 'Wins count toward achievements and profile stats.',
      tour: 'mafia-table',
      fallbackTour: 'mafia-lobby',
      requiresAction: false,
    },
  ],
  battleship: [
    {
      ruTitle: '1. Дуэль 1×1 или бой с Ботом',
      enTitle: '1. 1v1 Duel or Quick Bot',
      ruBody:
        'Создай комнату для дуэли или нажми «Играть с ботом» для мгновенного боя 10×10.',
      enBody:
        'Create a 1v1 room or tap Play vs Bot for an instant 10×10 match.',
      ruWhat: 'Создание комнаты и кнопка Бота',
      enWhat: 'Create Room & vs Bot controls',
      ruWhy: 'Флот расставляется в 1 тап «Случайно» — корабли не касаются углами.',
      enWhy: 'Place your fleet in 1 tap via Randomize — ships never touch corners.',
      tour: 'battleship-lobby',
      fallbackTour: 'battleship-table',
      requiresAction: false,
    },
    {
      ruTitle: '2. Залпы и серия попаданий',
      enTitle: '2. Hit Streaks & Auto-Clear',
      ruBody:
        'Попал — стреляешь снова подряд. Вокруг потопленного корабля клетки открываются сами.',
      enBody:
        'Hits grant an extra shot right away. Cells around sunk ships clear automatically.',
      ruWhat: 'Поле выстрелов по сопернику',
      enWhat: 'Enemy target grid',
      ruWhy: 'После матча можно сразу запустить «Реванш».',
      enWhy: 'Hit Rematch right after any battle.',
      tour: 'battleship-table',
      fallbackTour: 'battleship-bot',
      requiresAction: false,
    },
  ],
  race: [
    {
      ruTitle: '1. Пит-уолл: резина, темп и боксы',
      enTitle: '1. Pit-Wall: Tyres, Pace & Pit Stops',
      ruBody:
        'Следи за износом (<25% — резкий спад темпа), температурой шин и дождём. Бронируй пит-стоп заранее!',
      enBody:
        'Watch tyre wear (<25% hits the cliff), temps, and rain. Queue pit stops early!',
      ruWhat: 'Лобби заездов, гараж и тюнинг',
      enWhat: 'Race lobby, garage & tuning',
      ruWhy: 'Топ-3 рейтингового заезда (до 5 наград/день) приносят кэш и MMR.',
      enWhy: 'Top-3 ranked finishes (up to 5/day) award cash and Driver MMR.',
      ruTerms: [
        { sym: '<25%', label: 'критический износ резины' },
        { sym: 'MMR', label: 'рейтинг гонщика в лиге' },
      ],
      enTerms: [
        { sym: '<25%', label: 'tyre cliff — sharp pace drop' },
        { sym: 'MMR', label: 'driver matchmaking rating' },
      ],
      tour: 'race-lobby',
      requiresAction: false,
    },
  ],
  donate: [
    {
      ruTitle: '1. Разделы Премиум магазина',
      enTitle: '1. Premium Shop Categories',
      ruBody:
        'Примерь рамки и аватары в реальном времени, глянь бусты восстановления ⚡/🧠 или наборы кэша за Stars.',
      enBody:
        'Preview frames & avatars live, check recovery boosts, or daily Stars cash packs.',
      ruWhat: 'Вкладки «Рамки / Бусты / Кэш / Аватары»',
      enWhat: 'Frames / Boosts / Cash / Avatars tabs',
      ruWhy: 'Купленные рамки и аватары остаются на аккаунте навсегда.',
      enWhy: 'Unlocked frames and avatars stay permanently on your account.',
      tour: 'donate-tabs',
      requiresAction: true,
    },
  ],
  referral: [
    {
      ruTitle: '1. Зови друзей — без общего лимита',
      enTitle: '1. Invite Friends | No Lifetime Cap',
      ruBody:
        'Делись кодом или ссылкой. Когда друг сделает 3 сделки, дойдёт до Дня 2 и $150 — награду получат оба (до 3 выплат в день).',
      enBody:
        'Share your code or link. Once a friend hits 3 trades, Day 2 & $150, both earn rewards (up to 3 payouts/day, unlimited total).',
      ruWhat: 'Твой код и кнопки приглашения',
      enWhat: 'Your code & Share buttons',
      ruWhy: 'Общего лимита нет — зови сколько угодно друзей и забирай вехи ниже.',
      enWhy: 'No lifetime cap — invite as many friends as you like and claim milestones.',
      tour: 'referral-code',
      requiresAction: false,
    },
  ],
};

export const TAB_TOURS: Record<TabId, TourStep[]> = {
  home: CONTEXT_TOURS.home,
  market: CONTEXT_TOURS['market:spot'],
  p2p: CONTEXT_TOURS['market:p2p'],
  city: CONTEXT_TOURS['city:shop'],
  social: CONTEXT_TOURS['social:top'],
  friends: CONTEXT_TOURS['social:top'],
  pass: CONTEXT_TOURS['social:season'],
  clans: CONTEXT_TOURS.clans,
  tournaments: CONTEXT_TOURS['social:season'],
  minigames: CONTEXT_TOURS.mafia,
  donate: CONTEXT_TOURS.donate,
  referral: CONTEXT_TOURS.referral,
};
