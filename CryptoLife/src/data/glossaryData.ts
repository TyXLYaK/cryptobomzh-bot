import type { Lang } from '../types/game';

export interface GlossaryEntry {
  id: string;
  ruTerm: string;
  enTerm: string;
  ruBody: string;
  enBody: string;
}

export const GLOSSARY: GlossaryEntry[] = [
  {
    id: 'spot',
    ruTerm: 'Спот',
    enTerm: 'Spot',
    ruBody: 'Обычная покупка монеты по текущей цене. Без ликвидации — прибыль появляется, когда цена растёт выше средней цены входа.',
    enBody: 'Simple coin purchase at market price. No liquidation — you profit when price rises above your entry.',
  },
  {
    id: 'limit_orders',
    ruTerm: 'Лимитный ордер',
    enTerm: 'Limit Order',
    ruBody: 'Отложенная заявка на покупку или продажу: задай целевую цену, и биржа сама исполнит сделку при касании курса.',
    enBody: 'Auto-executing order at your chosen price: set a target dip to buy or target peak to sell automatically.',
  },
  {
    id: 'options',
    ruTerm: 'Быстрые опционы',
    enTerm: 'Turbo Options',
    ruBody: 'Прогноз «Выше» или «Ниже» цены входа за 30 или 60 секунд с фиксированной выплатой.',
    enBody: 'Predict Higher or Lower than strike price in 30s or 60s for a fixed payout.',
  },
  {
    id: 'listing',
    ruTerm: 'Листинг токена',
    enTerm: 'Token Listing',
    ruBody: 'Ранний вход в новый токен на этапе подписки (с комиссией входа и небольшим расходом спокойствия) и фиксация иксов в первые секунды торгов.',
    enBody: 'Early allocation in a fresh token launch during subscription (with an entry fee and small calm cost), then sell the opening wave.',
  },
  {
    id: 'futures',
    ruTerm: 'Фьючерсы',
    enTerm: 'Futures',
    ruBody: 'Ставка на рост (LONG) или падение (SHORT) цены с плечом. Умножает и прибыль, и риск ликвидации.',
    enBody: 'Bet on rising (LONG) or falling (SHORT) prices with leverage. Multiplies both profit and liquidation risk.',
  },
  {
    id: 'leverage',
    ruTerm: 'Плечо',
    enTerm: 'Leverage',
    ruBody: 'Во сколько раз увеличивается ставка и риск. x10 при $100 = позиция на $1000.',
    enBody: 'How many times your stake (and risk) is multiplied. x10 on $100 = a $1000 position.',
  },
  {
    id: 'focus',
    ruTerm: '⚡ Энергия (Фокус)',
    enTerm: '⚡ Energy (Focus)',
    ruBody: 'База 100 (до 150 в магазине, 220 в клане, 300 с бустами). Реген от +1/2.5м; открытый фьючерс тратит от -3 (x2) до -9 (x50) каждые 20с, закрытие сделок всегда 0⚡.',
    enBody: 'Base 100 (up to 150 via shop, 220 clan, 300 boosts). Regen starts at +1/2.5m; open futures drain -3 (x2) to -9 (x50) every 20s, exits always cost 0⚡.',
  },
  {
    id: 'stress',
    ruTerm: '🧠 Спокойствие',
    enTerm: '🧠 Calm Reserve',
    ruBody: 'База 100 (до 150 магазин, 220 клан, 300 бусты). Тратится от риска и фьючерсов (от -2 на x2 до -7 на x50 каждые 20с); на 0 наступает тильт. Восстанавливается само, во сне или со Склада.',
    enBody: 'Base 100 (up to 150 shop, 220 clan, 300 boosts). Drains on risk & futures (-2 at x2 up to -7 at x50 every 20s); hitting 0 locks risky trades. Recovers over time, via sleep, or Boost Vault.',
  },
  {
    id: 'boost_vault',
    ruTerm: '📦 Склад бустов',
    enTerm: '📦 Boost Vault',
    ruBody: 'Хранит ⚡ (до 120), 🧠 (до 100) и 24ч билеты VIP/бустов на паузе. Лимит трат: +100⚡ и +80🧠 в день. Вход: тап ⚡/🧠 сверху или Портфель → Склад (на телефоне: Ещё → Портфель).',
    enBody: 'Stores ⚡ (up to 120), 🧠 (up to 100), and paused 24h VIP/boost tickets. Daily cap: +100⚡ & +80🧠. Open: tap ⚡/🧠 up top or Portfolio → Boosts (mobile: More → Portfolio).',
  },
  {
    id: 'bankruptcy',
    ruTerm: 'Банкротство',
    enTerm: 'Bankruptcy',
    ruBody: 'Наступает, если долг банку достигает $1,800 (+5%/день). Весь прогресс текущего забега обнуляется, медали, рамки и донат остаются.',
    enBody: 'Triggered at $1,800 bank debt (+5%/day). Wipes the current run while keeping eternal medals, frames & Stars purchases.',
  },
  {
    id: 'escrow',
    ruTerm: 'Эскроу',
    enTerm: 'Escrow',
    ruBody: 'Безопасная P2P-сделка: средства и монеты замораживаются до подтверждения, защищая обе стороны.',
    enBody: 'A safe P2P swap: funds and coins are locked until settled, protecting both sides.',
  },
  {
    id: 'pnl',
    ruTerm: 'PnL',
    enTerm: 'PnL',
    ruBody: 'Итоговый результат сделок — прибыль или убыток в долларах.',
    enBody: 'The net result of your trades — profit or loss in dollars.',
  },
  {
    id: 'slip',
    ruTerm: 'Проскальзывание',
    enTerm: 'Slippage',
    ruBody: 'Небольшая потеря цены в момент исполнения сделки (растёт при низком спокойствии).',
    enBody: 'A small price loss at execution (grows when calm is low).',
  },
  {
    id: 'syndicate',
    ruTerm: 'Клан / Синдикат',
    enTerm: 'Clan / Syndicate',
    ruBody: 'Клан игроков до 20 уровня: даёт скидки на комиссии, больше спокойствия, чат клана и награды турнира дня.',
    enBody: 'Player clan up to level 20: grants fee discounts, extra calm reserve, clan chat, and daily tournament rewards.',
  },
  {
    id: 'gross',
    ruTerm: 'Активы',
    enTerm: 'Gross assets',
    ruBody: 'Всё, чем ты владеешь: кэш, монеты, жильё, авто и апгрейды — до вычета долга.',
    enBody: 'Everything you own: cash, coins, housing, cars and upgrades — before debt.',
  },
  {
    id: 'whale',
    ruTerm: 'Волна китов 🐋',
    enTerm: 'Whale wave 🐋',
    ruBody: 'Каждый час с :50 по :59 на 1 монете волатильность ×1.8 и ~30% ложных шипов (стоп-хантов). Профитные сделки дают +10% PnL — бери частями на Спот и не жадничай с плечами.',
    enBody: 'Every hour :50–:59 one coin gets 1.8x volatility & ~30% stop-hunt spikes. Profitable trades earn +10% PnL — scale into Spot dips and keep Futures leverage low.',
  },
  {
    id: 'staking',
    ruTerm: 'Стейкинг',
    enTerm: 'Staking',
    ruBody: 'Вклад в купленных монетах под 0.8–2.4%+/день (копится до 24ч/36ч). Проценты идут в монете, а курс может падать. Вклады 24ч/72ч выводятся 1ч/3ч без процентов или сразу со штрафом 2%/4%.',
    enBody: 'Deposit held coins for 0.8–2.4%+/day (pauses after 24h/36h). Interest pays in coin while price still moves. 24h/72h locks take 1h/3h to withdraw, or 2%/4% instant exit fee.',
  },
  {
    id: 'grid_bot',
    ruTerm: 'Грид-бот',
    enTerm: 'Grid Bot',
    ruBody: 'Бот делит бюджет 50/50 и сам покупает на просадках и продаёт на отскоках (комиссия 0.04%, офлайн до 12ч, +10% в Волну китов). Ниже коридора держит монету (или сработает Стоп-лосс -8%), выше — ждёт в $.',
    enBody: 'Splits your budget 50/50 and auto-buys dips & sells bounces (0.04% fee, up to 12h offline, +10% in Whale Waves). Holds coin below range (unless -8% Stop-Loss fires) and pauses in USD above.',
  },
];

export function getGlossaryBody(id: string, lang: Lang): string {
  const entry = GLOSSARY.find((g) => g.id === id);
  if (!entry) return '';
  return lang === 'en' ? entry.enBody : entry.ruBody;
}
