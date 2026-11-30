import type { CitySubtab, Coin, FeatureUnlockId, GameState, TabId } from '../types/game';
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
  targetMarketTab?: 'spot' | 'futures';
  check: (state: GameState, netWorth: number) => boolean;
  progressText: (state: GameState, netWorth: number) => { ru: string; en: string };
}

export const FEATURE_UNLOCK_ORDER: FeatureUnlockId[] = [
  'p2p',
  'limit_orders',
  'casino',
  'futures',
  'clans',
];

export const FEATURE_UNLOCKS: Record<FeatureUnlockId, FeatureUnlockDef> = {
  p2p: {
    id: 'p2p',
    icon: '🤝',
    accentClass: 'indigo',
    ruName: 'P2P-обменник',
    enName: 'P2P Exchange',
    ruBadge: 'Новый раздел',
    enBadge: 'New section',
    ruSummary:
      'Теперь можно покупать монеты напрямую у людей дешевле рынка и перепродавать их на Бирже в плюс.',
    enSummary:
      'You can now buy coins directly from traders below market price and resell them on the Market for profit.',
    ruSteps: [
      'В разделе «Сделки» проверенные продавцы (Эскроу) отдают монеты со скидкой, но у каждого есть дневной лимит.',
      'Купил дешевле в P2P → зашёл на Биржу (Спот) → продал по рыночной цене и забрал чистую разницу.',
      'В «Ордерах» можно выставить свою заявку (±1.5% от рынка) — она сама исполнится, когда цена коснётся курса.',
    ],
    enSteps: [
      'In Deals, verified Escrow sellers offer discounted coins with a daily volume cap.',
      'Buy cheaper on P2P, then sell at market price on Spot to pocket the spread.',
      'In Orders, post your own listing (±1.5% from market) — it auto-fills when price reaches your rate.',
    ],
    ruTip:
      '«Рисковые P2P» дают огромную скидку, но там реальный шанс кидка (растёт при высоком стрессе 🧠). Не рискуй последним кэшем!',
    enTip:
      'Risky P2P offers steep discounts with real scam risk (higher when stress 🧠 is high). Never bet your last cash!',
    ruCta: 'Открыть P2P',
    enCta: 'Open P2P',
    targetTab: 'p2p',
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
      nw >= 180 ||
      s.spotLimitOrders.length > 0,
    progressText: (s, nw) => ({
      ru: `Сделай 2 сделки на споте (${s.stats.tradesCount}/2), доживи до 2 дня или набери $180 (сейчас $${Math.floor(nw)})`,
      en: `Complete 2 Spot trades (${s.stats.tradesCount}/2), reach Day 2, or hit $180 ($${Math.floor(nw)})`,
    }),
  },

  casino: {
    id: 'casino',
    icon: '🎰',
    accentClass: 'amber',
    ruName: 'Казино: Слоты и Краш',
    enName: 'Casino: Slots & Crash',
    ruBadge: 'В меню «Ещё»',
    enBadge: 'In More menu',
    ruSummary:
      'Подпольный игровой зал с быстрыми раундами: классические слоты до x10 и живой Краш с общим таймером.',
    enSummary:
      'Underground arcade with fast rounds: classic slots up to x10 and live Crash rounds on a shared timer.',
    ruSteps: [
      'Слоты: выбирай ставку ($5–$100) и крути барабаны. Выигрыш не только приносит кэш, но и снимает стресс 🧠.',
      'Краш: успей поставить в 5-секундное окно, следи за ростом множителя и нажми «Забрать» до обвала!',
      'Заходи через кнопку «Ещё» в нижней панели — там же лежат Портфель, Чат и Задачи дня.',
    ],
    enSteps: [
      'Slots: pick your stake ($5–$100) and spin. Wins award cash and relieve stress 🧠.',
      'Crash: bet during the 5s window, watch the multiplier climb, and Cash Out before it bursts!',
      'Open it anytime from the More menu at the bottom — alongside Portfolio, Chat, and Daily Tasks.',
    ],
    ruTip:
      'Честный возврат (RTP) — 87%: на длинной дистанции казино всегда в плюсе. Играй только на свободные деньги, а не на аренду.',
    enTip:
      'RTP is 87%: the house always wins long-term. Only gamble spare cash — never your rent money.',
    ruCta: 'Зайти в Казино',
    enCta: 'Open Casino',
    targetTab: 'casino',
    check: (s, nw) =>
      s.stats.tradesCount >= 2 ||
      s.day >= 2 ||
      nw >= 200,
    progressText: (s, nw) => ({
      ru: `Сделай 2 сделки (${s.stats.tradesCount}/2), доживи до 2 дня или набери $200 (сейчас $${Math.floor(nw)})`,
      en: `Make 2 trades (${s.stats.tradesCount}/2), reach Day 2, or hit $200 ($${Math.floor(nw)})`,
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
      s.stats.tradesCount >= 3 ||
      s.day >= 3 ||
      nw >= 260 ||
      s.stats.futuresOpened >= 1 ||
      s.futuresPos !== null,
    progressText: (s, nw) => ({
      ru: `Сделай 3 сделки (${s.stats.tradesCount}/3), доживи до 3 дня или набери $260 (сейчас $${Math.floor(nw)})`,
      en: `Make 3 trades (${s.stats.tradesCount}/3), reach Day 3, or hit $260 ($${Math.floor(nw)})`,
    }),
  },

  clans: {
    id: 'clans',
    icon: '🛡️',
    accentClass: 'sky',
    ruName: 'Кланы и Турнир дня',
    enName: 'Clans & Daily Tournament',
    ruBadge: 'В меню «Ещё»',
    enBadge: 'In More menu',
    ruSummary:
      'Объединяйся с трейдерами в клан ради постоянных скидок на комиссии, снижения стресса и ежедневных призов.',
    enSummary:
      'Team up in a clan for permanent fee discounts, lower stress, clan chat, and daily tournament prizes.',
    ruSteps: [
      'Выбери готовый клан под свой стиль (спот, лимитки, фьючерсы или волны китов) либо создай свой клан за $50.',
      'Скидывайся в казну клана и открывай общие апгрейды: -12% комиссии спота, -12% стресса и +1.5% монет в P2P.',
      'Торгуй во время часовой «Волны китов» (последние 15 минут часа), чтобы получать +20% к очкам турнира дня!',
    ],
    enSteps: [
      'Join a clan matching your style (Spot, Limits, Futures, or Whale Waves) or found your own for $50.',
      'Contribute to clan treasury to unlock permanent buffs: -12% spot fees, -12% stress, and +1.5% P2P bonus.',
      'Trade during hourly Whale Waves (last 15 mins of every hour) for +20% daily tournament PnL!',
    ],
    ruTip:
      'Клан живёт в меню «Ещё» → «Кланы», а его рейтинг и призовые места видны во вкладке «Топ».',
    enTip:
      'Find Clans inside the More menu, and track clan rankings and daily prizes in the Top tab.',
    ruCta: 'Открыть Кланы',
    enCta: 'Open Clans',
    targetTab: 'clans',
    check: (s, nw) =>
      s.day >= 3 ||
      nw >= 320 ||
      s.housingId !== 'home_box' ||
      Boolean(s.customSyndicate),
    progressText: (s, nw) => ({
      ru: `Доживи до 3 дня (сейчас день ${s.day}), набери $320 (сейчас $${Math.floor(nw)}) или улучши жильё`,
      en: `Reach Day 3 (Day ${s.day}), hit $320 ($${Math.floor(nw)}), or upgrade housing`,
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
    p2p: FEATURE_UNLOCKS.p2p.check(state, nw),
    limit_orders: FEATURE_UNLOCKS.limit_orders.check(state, nw),
    casino: FEATURE_UNLOCKS.casino.check(state, nw),
    futures: FEATURE_UNLOCKS.futures.check(state, nw),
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
