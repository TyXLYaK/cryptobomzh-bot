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
  check: (state: GameState, netWorth: number) => boolean;
  progressText: (state: GameState, netWorth: number) => { ru: string; en: string };
}

export const FEATURE_UNLOCK_ORDER: FeatureUnlockId[] = [
  'bank',
  'p2p',
  'limit_orders',
  'options',
  'casino',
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
    ruBadge: 'Город · Банк',
    enBadge: 'City · Bank',
    ruSummary:
      'Теперь можно брать кредиты под оборот и гасить долги, чтобы не сгореть на аренде или поймать крупный откат.',
    enSummary:
      'You can now borrow capital from the bank to catch bigger market dips and repay debt whenever you take profit.',
    ruSteps: [
      'Открой «Город» → «Банк»: доступный лимит зависит от твоего жилья (от $150 в коробке до $1,000 в пентхаусе).',
      'Каждый игровой день на непогашенный долг капает +5% процентов, поэтому держи запас кэша.',
      'Если долг дойдёт до $1,800 — наступит банкротство, и забег начнётся с чистого листа.',
    ],
    enSteps: [
      'Open City → Bank: your credit cap scales with your housing (from $150 in the box up to $1,000 in a penthouse).',
      'Unpaid debt grows +5% every game day, so repay quickly once a trade pays off.',
      'If debt hits $1,800, bankruptcy wipes your run — watch the threshold!',
    ],
    ruTip:
      'Не бери кредит без ясной идеи: сначала разбери новость на Рынке ($15) и бери займ только под уверенный вход.',
    enTip:
      'Never borrow blindly: analyze the market news ($15) first and only use credit for high-conviction setups.',
    ruCta: 'Открыть Банк',
    enCta: 'Open Bank',
    targetTab: 'city',
    targetCitySubtab: 'money',
    check: (s, nw) =>
      s.stats.tradesCount >= 1 ||
      s.day >= 2 ||
      nw >= 115 ||
      s.debt > 0,
    progressText: (s, nw) => ({
      ru: `Сделай 1 сделку на споте (${s.stats.tradesCount}/1), доживи до 2 дня или набери $115 (сейчас $${Math.floor(nw)})`,
      en: `Make 1 Spot trade (${s.stats.tradesCount}/1), reach Day 2, or hit $115 net worth ($${Math.floor(nw)})`,
    }),
  },

  p2p: {
    id: 'p2p',
    icon: '🤝',
    accentClass: 'indigo',
    ruName: 'P2P-обменник',
    enName: 'P2P Exchange',
    ruBadge: 'Меню «Рынок»',
    enBadge: 'Market menu',
    ruSummary:
      'Теперь можно обмениваться монетами напрямую с реальными игроками, выставлять свои ордера и растить рейтинг доверия.',
    enSummary:
      'You can now swap coins directly with real players, post your own orders, and build your P2P trust rating.',
    ruSteps: [
      'Открой «Рынок» → «Обмен»: в «Сделках» выбирай живые предложения других игроков по выгодному курсу.',
      'В «Ордерах» можно выставить свою заявку на покупку или продажу — как только кто-то примет её, сделка закроется автоматически.',
      'После каждой сделки игроки ставят оценку: высокий рейтинг доверия расширяет лимит сделки и открывает бонусы.',
    ],
    enSteps: [
      'Open Market → Trade (P2P): browse live offers from other real players in Deals.',
      'In Orders, post your own buy or sell rate — once another player accepts it, the swap settles automatically.',
      'Earn positive reviews after swaps: higher trust expands your deal cap and unlocks perks.',
    ],
    ruTip:
      'Для честной сезонной гонки прибыль с P2P не засчитывается в сезонные очки — используй обмен для выгодного оборота!',
    enTip:
      'To keep seasonal leaderboards fair, P2P profit is excluded from seasonal points — use it for smart liquidity!',
    ruCta: 'Открыть P2P',
    enCta: 'Open P2P',
    targetTab: 'market',
    targetMarketTab: 'p2p',
    check: (s, nw) =>
      s.stats.tradesCount >= 1 ||
      s.day >= 2 ||
      nw >= 140 ||
      s.stats.p2pDealsCount >= 1,
    progressText: (s, nw) => ({
      ru: `Сделай 1 сделку на споте (${s.stats.tradesCount}/1), доживи до 2 дня или набери $140 (сейчас $${Math.floor(nw)})`,
      en: `Make 1 Spot trade (${s.stats.tradesCount}/1), reach Day 2, or hit $140 net worth ($${Math.floor(nw)})`,
    }),
  },

  limit_orders: {
    id: 'limit_orders',
    icon: '🎯',
    accentClass: 'sky',
    ruName: 'Лимитные ордера',
    enName: 'Limit Orders',
    ruBadge: 'Инструмент биржи',
    enBadge: 'Market tool',
    ruSummary:
      'Больше не нужно дежурить у графика: задай нужную цену, и биржа сама купит на просадке или продаст на пике.',
    enSummary:
      'No need to stare at the chart: set your target price and the exchange will auto-buy dips or take profit on spikes.',
    ruSteps: [
      'На вкладке «Спот» переключи режим с «По рынку» на «Лимитный».',
      'Выбери целевую цену — например, -3% ниже текущей для покупки на откате или +5% выше для авто-продажи.',
      'Средства резервируются, а на графике появляется пунктирная линия. Как только цена её коснётся — сделка закроется сама!',
    ],
    enSteps: [
      'On Spot, switch the order mode from Market to Limit.',
      'Pick a target price — e.g. -3% to buy a dip or +5% to take profit automatically.',
      'Funds are reserved and a dashed target line appears on the chart. Once price touches it, it fills automatically!',
    ],
    ruTip:
      'Стартовый лимит — 1 активный ордер. Переезжай в лучшее жильё в Магазине, чтобы открыть больше слотов под лимитки.',
    enTip:
      'You start with 1 active limit slot. Upgrade your housing in the Shop to unlock more simultaneous limit orders.',
    ruCta: 'Попробовать лимитки',
    enCta: 'Try Limit Orders',
    targetTab: 'market',
    targetMarketTab: 'spot',
    check: (s, nw) =>
      s.stats.tradesCount >= 2 ||
      s.day >= 2 ||
      nw >= 165 ||
      s.spotLimitOrders.length > 0,
    progressText: (s, nw) => ({
      ru: `Сделай 2 сделки на споте (${s.stats.tradesCount}/2), доживи до 2 дня или набери $165 (сейчас $${Math.floor(nw)})`,
      en: `Complete 2 Spot trades (${s.stats.tradesCount}/2), reach Day 2, or hit $165 ($${Math.floor(nw)})`,
    }),
  },

  options: {
    id: 'options',
    icon: '⏱️',
    accentClass: 'amber',
    ruName: 'Быстрые опционы (30с / 60с)',
    enName: 'Turbo Options (30s / 60s)',
    ruBadge: 'Вкладка Рынка',
    enBadge: 'Market mode',
    ruSummary:
      'Короткие прогнозы «Выше» или «Ниже» цены входа за 30 или 60 секунд с фиксированной выплатой.',
    enSummary:
      'Short 30s or 60s predictions on whether price finishes Higher or Lower than strike for a fixed payout.',
    ruSteps: [
      'На «Рынке» перейди на вкладку «Опционы», выбери срок (30с или 60с) и ставку (до 25% капитала).',
      'Нажми «ВЫШЕ» или «НИЖЕ» — цена входа (Strike) зафиксируется на момент сделки.',
      'Когда таймер дойдёт до нуля, контракт закроется сам: угадал направление — забираешь фиксированный профит!',
    ],
    enSteps: [
      'On Market, open the Options tab, pick 30s or 60s expiry, and choose a stake (up to 25% of net worth).',
      'Tap HIGHER or LOWER — your entry strike price is locked immediately.',
      'When the timer hits zero, it settles automatically: beat the strike to win the fixed payout!',
    ],
    ruTip:
      'Во время волны китов опционы двигаются резче — отлично подходит для ловли короткого импульса, если предварительно разобрал новость.',
    enTip:
      'Prices swing faster during Whale Waves — great for catching short bursts after analyzing news.',
    ruCta: 'К опционам',
    enCta: 'Try Options',
    targetTab: 'market',
    targetMarketTab: 'options',
    check: (s, nw) =>
      s.stats.tradesCount >= 2 ||
      s.day >= 2 ||
      nw >= 190 ||
      s.optionHistory.length > 0 ||
      s.activeOption !== null,
    progressText: (s, nw) => ({
      ru: `Сделай 2 сделки (${s.stats.tradesCount}/2), доживи до 2 дня или набери $190 (сейчас $${Math.floor(nw)})`,
      en: `Make 2 trades (${s.stats.tradesCount}/2), reach Day 2, or hit $190 ($${Math.floor(nw)})`,
    }),
  },

  casino: {
    id: 'casino',
    icon: '🎰',
    accentClass: 'amber',
    ruName: 'Казино: 5 игр с RTP 87%',
    enName: 'Casino: 5 Games (87% RTP)',
    ruBadge: 'В нижней панели',
    enBadge: 'In bottom bar',
    ruSummary:
      'Подпольный игровой зал с 5 режимами: Слоты, Краш-ракета, Мины, Кубик (2D) и Колесо фортуны.',
    enSummary:
      'Underground arcade with 5 modes: Slots, live Crash, Mines, 6-sided Dice, and Fortune Wheel.',
    ruSteps: [
      'Нажми на кнопку «Казино» внизу, чтобы выбрать любую из 5 игр.',
      'Выигрыш приносит кэш и снимает стресс 🧠, но при поражении нервы растут.',
      'В Краше ставь за 5с до старта и жми «Забрать» до обвала; в Минах открывай безопасные клетки и вовремя забирай банк.',
    ],
    enSteps: [
      'Tap Casino in the bottom bar to switch between any of the 5 games.',
      'Wins award cash and reduce stress 🧠, while losses push stress up.',
      'In Crash bet before launch and Cash Out early; in Mines cash out before hitting a bomb.',
    ],
    ruTip:
      'Честный возврат (RTP) — 87%: на длинной дистанции казино всегда в плюсе. Играй только на свободные деньги, а не на аренду.',
    enTip:
      'RTP is 87%: the house always wins long-term. Only gamble spare cash — never your rent money.',
    ruCta: 'Зайти в Казино',
    enCta: 'Open Casino',
    targetTab: 'casino',
    check: (s, nw) =>
      s.stats.tradesCount >= 3 ||
      s.day >= 2 ||
      nw >= 220,
    progressText: (s, nw) => ({
      ru: `Сделай 3 сделки (${s.stats.tradesCount}/3), доживи до 2 дня или набери $220 (сейчас $${Math.floor(nw)})`,
      en: `Make 3 trades (${s.stats.tradesCount}/3), reach Day 2, or hit $220 ($${Math.floor(nw)})`,
    }),
  },

  social: {
    id: 'social',
    icon: '🏆',
    accentClass: 'emerald',
    ruName: 'Рейтинг, Сезон и Медали',
    enName: 'Top, Season & Medals',
    ruBadge: 'В меню «Ещё»',
    enBadge: 'In More menu',
    ruSummary:
      'Открылись живой рейтинг игроков и кланов, 21-дневная сезонная лига и эксклюзивные награды за Топ-10.',
    enSummary:
      'You have unlocked live player & clan rankings, the 21-day Season League, and exclusive Top-10 rewards.',
    ruSteps: [
      'В «Рейтинге» переключайся между личным топом игроков и сезонным топом кланов — профили лидеров можно изучать и копировать.',
      'В «Сезоне» следи за лигами и эксклюзивными наградами Топ-10: уникальные рамки профиля и чата, вечные медали, кэш и опыт клана.',
      'В «Медалях» надевай заработанные рамки — они остаются на аккаунте навсегда.',
    ],
    enSteps: [
      'In Rankings, switch between live player and clan seasonal standings — inspect top traders or mirror them in Copy Trade.',
      'In Season, track your league and exclusive Top-10 rewards: unbuyable profile & chat frames, eternal medals, cash, and clan XP.',
      'In Medals, equip earned frames and cosmetics — they stay on your account forever.',
    ],
    ruTip:
      'Каждые 21 день сезон обнуляется — даже новичок может залететь в Топ-10 и забрать эксклюзивную рамку!',
    enTip:
      'Seasons reset every 21 days — even newcomers get a fair shot at exclusive Top-10 frames!',
    ruCta: 'Открыть Топ',
    enCta: 'Open Top',
    targetTab: 'social',
    check: (s, nw) =>
      s.stats.tradesCount >= 3 ||
      s.day >= 2 ||
      nw >= 240,
    progressText: (s, nw) => ({
      ru: `Сделай 3 сделки (${s.stats.tradesCount}/3), доживи до 2 дня или набери $240 (сейчас $${Math.floor(nw)})`,
      en: `Make 3 trades (${s.stats.tradesCount}/3), reach Day 2, or hit $240 ($${Math.floor(nw)})`,
    }),
  },

  listing: {
    id: 'listing',
    icon: '🚀',
    accentClass: 'indigo',
    ruName: 'Листинг новых токенов',
    enName: 'Token Launchpad Listing',
    ruBadge: 'Меню «Рынок»',
    enBadge: 'Market menu',
    ruSummary:
      'Ранний вход в свежие мемкоины и токены до публичного запуска: подпишись за 30 секунд до листинга и забирай х-ы на старте торгов.',
    enSummary:
      'Get early allocations in brand-new tokens before launch and sell the hype spike when trading opens.',
    ruSteps: [
      'Нажми на кнопку «Рынок» → «Листинг», чтобы открыть окно текущего раунда.',
      'В фазу подписки внеси долю (до 35% от капитала). Когда начнутся торги, цена начнёт летать в реальном времени.',
      'Жми «Продать», чтобы зафиксировать иксы до финиша раунда, либо дождись авто-закрытия в конце.',
    ],
    enSteps: [
      'Tap Market → Listing to enter the current launchpad round.',
      'Subscribe during the entry window (up to 35% of net worth), then watch the live post-launch pump.',
      'Tap Sell anytime during trading to lock gains, or let it auto-settle at round end.',
    ],
    ruTip:
      'Каждый токен ведёт себя по-разному: иногда лучше забрать скромные +40% в середине раунда, чем ждать дампа на последних секундах.',
    enTip:
      'Every launch trades differently — locking +40% mid-round often beats waiting for a late-round dump.',
    ruCta: 'К Листингу',
    enCta: 'Open Listing',
    targetTab: 'market',
    targetMarketTab: 'listing',
    check: (s, nw) =>
      s.stats.tradesCount >= 4 ||
      s.day >= 3 ||
      nw >= 260 ||
      s.listingHistory.length > 0 ||
      s.activeListing !== null,
    progressText: (s, nw) => ({
      ru: `Сделай 4 сделки (${s.stats.tradesCount}/4), доживи до 3 дня или набери $260 (сейчас $${Math.floor(nw)})`,
      en: `Make 4 trades (${s.stats.tradesCount}/4), reach Day 3, or hit $260 ($${Math.floor(nw)})`,
    }),
  },

  futures: {
    id: 'futures',
    icon: '⚡',
    accentClass: 'indigo',
    ruName: 'Фьючерсы и плечи',
    enName: 'Futures & Leverage',
    ruBadge: 'Про-режим биржи',
    enBadge: 'Pro market mode',
    ruSummary:
      'Главный инструмент для быстрого разгона: зарабатывай не только на росте, но и на падении цены с плечом до x50.',
    enSummary:
      'High-speed trading: profit from both rising and falling prices using leverage up to x50.',
    ruSteps: [
      'LONG — ставка на рост монеты. SHORT — ставка на падение (если вышла плохая новость, шорт принесёт прибыль!).',
      'Плечо (x2, x5, x10…) умножает результат: с x10 рост цены на +3% даст +30% к марже, но падение на -10% ликвидирует позицию.',
      'Раскрой «TP / SL» перед входом, чтобы биржа сама закрыла сделку при нужном плюсе (TP) или защитила от слива (SL).',
    ],
    enSteps: [
      'LONG bets price goes up. SHORT profits when price drops (great for bearish news!).',
      'Leverage (x2–x50) multiplies moves: at x10, a +3% move yields +30%, while -10% liquidates your margin.',
      'Expand TP / SL before entering so the exchange auto-takes profit (TP) or caps losses (SL).',
    ],
    ruTip:
      'Начинай с плеча x2 или x5 и не ставь больше 20–30% баланса. Высокое плечо сильно поднимает стресс 🧠!',
    enTip:
      'Start with x2 or x5 leverage and risk only 20–30% of your balance. High leverage spikes stress 🧠 fast!',
    ruCta: 'К фьючерсам',
    enCta: 'Try Futures',
    targetTab: 'market',
    targetMarketTab: 'futures',
    check: (s, nw) =>
      s.stats.tradesCount >= 4 ||
      s.day >= 3 ||
      nw >= 300 ||
      s.stats.futuresOpened >= 1 ||
      s.futuresPos !== null,
    progressText: (s, nw) => ({
      ru: `Сделай 4 сделки (${s.stats.tradesCount}/4), доживи до 3 дня или набери $300 (сейчас $${Math.floor(nw)})`,
      en: `Make 4 trades (${s.stats.tradesCount}/4), reach Day 3, or hit $300 ($${Math.floor(nw)})`,
    }),
  },

  copy: {
    id: 'copy',
    icon: '👥',
    accentClass: 'sky',
    ruName: 'Копитрейдинг лидеров',
    enName: 'Copy Trading',
    ruBadge: 'Меню «Рынок»',
    enBadge: 'Market menu',
    ruSummary:
      'Выделяй бюджет под сделки реальных топ-игроков: бот зеркалит серию из 6 сделок с твоим Стоп-Лоссом.',
    enSummary:
      'Allocate capital to automatically mirror top leaderboard traders across 6 trades with Stop-Loss protection.',
    ruSteps: [
      'Открой «Рынок» → «Копитрейд» и выбери лидера рейтинга по очкам и стилю.',
      'Задай сумму (от $25 до 40% капитала) и уровень защиты Стоп-Лосс (-15%..-50%).',
      'Сессия длится 6 автоматических сделок: комиссия с прибыли взимается только если ты вышел в плюс!',
    ],
    enSteps: [
      'Open Market → Copy Trade and pick a top-ranked trader from the leaderboard.',
      'Set your budget ($25 up to 40% of net worth) and Stop-Loss cap (-15%..-50%).',
      'The session executes 6 automated trades — profit sharing applies only if you finish positive!',
    ],
    ruTip:
      'Можно остановить копирование вручную в любой момент, если уже доволен прибылью.',
    enTip:
      'You can stop copying manually at any point once you are happy with the profit.',
    ruCta: 'К Копитрейду',
    enCta: 'Open Copy Trade',
    targetTab: 'market',
    targetMarketTab: 'copy',
    check: (s, nw) =>
      s.stats.tradesCount >= 5 ||
      s.day >= 3 ||
      nw >= 360 ||
      s.copyHistory.length > 0 ||
      s.activeCopy !== null,
    progressText: (s, nw) => ({
      ru: `Сделай 5 сделок (${s.stats.tradesCount}/5), доживи до 3 дня или набери $360 (сейчас $${Math.floor(nw)})`,
      en: `Make 5 trades (${s.stats.tradesCount}/5), reach Day 3, or hit $360 ($${Math.floor(nw)})`,
    }),
  },

  clans: {
    id: 'clans',
    icon: '🛡️',
    accentClass: 'sky',
    ruName: 'Кланы (20 уровней) и Сезон кланов',
    enName: 'Clans (20 Levels) & Clan Season',
    ruBadge: 'В нижней панели',
    enBadge: 'In bottom bar',
    ruSummary:
      'Объединяйся с живыми игроками: 20 уровней клана, кастомные роли, клановый чат и борьба за Топ-10 кланов сезона.',
    enSummary:
      'Team up with real players: 20 clan levels, customizable roles, clan chat, and the race for Season Top-10 Clan rewards.',
    ruSteps: [
      'Через меню «Клан» вступи в готовый клан или создай свой за $50 (выбери уникальную иконку, тег и девиз).',
      'Развивай казну до 20 уровня, чтобы снижать комиссии и усиливать команду, и копи сезонные очки вместе с сокланами.',
      'Глава клана может переименовывать роли, а лидеры и замы — редактировать девиз и приглашать игроков через чат и профили.',
    ],
    enSteps: [
      'Use the Clan menu to join an existing clan or found your own for $50 with a custom icon, tag, and motto.',
      'Level up the treasury to 20 for team-wide perks and stack seasonal points together.',
      'Leaders can rename roles, while leaders & deputies can edit the motto and invite players from chat or profiles.',
    ],
    ruTip:
      'По итогам сезона кланы из Топ-10 получают эксклюзивные клановые рамки профиля и чата, кэш и бонусный опыт!',
    enTip:
      'Clans finishing in the Season Top-10 earn exclusive clan profile & chat frames, bonus cash, and clan XP!',
    ruCta: 'Открыть Кланы',
    enCta: 'Open Clans',
    targetTab: 'clans',
    check: (s, nw) =>
      s.day >= 4 ||
      nw >= 420 ||
      s.housingId !== 'home_box' ||
      Boolean(s.customSyndicate),
    progressText: (s, nw) => ({
      ru: `Доживи до 4 дня (сейчас день ${s.day}), набери $420 (сейчас $${Math.floor(nw)}) или улучши жильё`,
      en: `Reach Day 4 (Day ${s.day}), hit $420 ($${Math.floor(nw)}), or upgrade housing`,
    }),
  },
};

export function isFeatureUnlocked(id: FeatureUnlockId, state: GameState, coins: Coin[]): boolean {
  const nw = getNetWorth(state, coins);
  return FEATURE_UNLOCKS[id].check(state, nw);
}

export function getUnlockedFeatures(state: GameState, coins: Coin[]): Record<FeatureUnlockId, boolean> {
  const nw = getNetWorth(state, coins);
  return {
    bank: FEATURE_UNLOCKS.bank.check(state, nw),
    p2p: FEATURE_UNLOCKS.p2p.check(state, nw),
    limit_orders: FEATURE_UNLOCKS.limit_orders.check(state, nw),
    options: FEATURE_UNLOCKS.options.check(state, nw),
    casino: FEATURE_UNLOCKS.casino.check(state, nw),
    social: FEATURE_UNLOCKS.social.check(state, nw),
    listing: FEATURE_UNLOCKS.listing.check(state, nw),
    futures: FEATURE_UNLOCKS.futures.check(state, nw),
    copy: FEATURE_UNLOCKS.copy.check(state, nw),
    clans: FEATURE_UNLOCKS.clans.check(state, nw),
  };
}

export function getFeatureUnlockHint(
  id: FeatureUnlockId,
  state: GameState,
  coins: Coin[]
): string {
  const nw = getNetWorth(state, coins);
  const def = FEATURE_UNLOCKS[id];
  const progress = def.progressText(state, nw);
  return state.lang === 'en'
    ? `🔒 ${def.enName}: ${progress.en}`
    : `🔒 ${def.ruName}: ${progress.ru}`;
}

export function getNextLockedFeature(
  state: GameState,
  coins: Coin[],
  subset: FeatureUnlockId[] = FEATURE_UNLOCK_ORDER
): FeatureUnlockDef | null {
  const nw = getNetWorth(state, coins);
  for (const id of subset) {
    if (!FEATURE_UNLOCKS[id].check(state, nw)) {
      return FEATURE_UNLOCKS[id];
    }
  }
  return null;
}
