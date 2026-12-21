import React from 'react';
import {
  BookOpen,
  CandlestickChart,
  Compass,
  Newspaper,
  ShieldCheck,
  TrendingUp,
  X,
} from 'lucide-react';
import { SwipeSheet } from '../SwipeSheet';
import type { SoundKind } from '../../utils/soundFx';

interface MarketGuideModalProps {
  open: boolean;
  lang: 'ru' | 'en';
  newsCost: number;
  onClose: () => void;
  playSfx?: (kind: SoundKind) => void;
}

export const MarketGuideModal: React.FC<MarketGuideModalProps> = ({
  open,
  lang,
  newsCost,
  onClose,
  playSfx,
}) => {
  if (!open) return null;

  return (
    <div
      onClick={(e) => e.target === e.currentTarget && onClose()}
      className="fixed inset-0 z-50 bg-black/75 sm:backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <SwipeSheet
        onClose={onClose}
        className="w-full sm:max-w-md max-h-[85vh] rounded-t-3xl sm:rounded-2xl bg-[#0c101b] border border-slate-700/90 flex flex-col overflow-hidden shadow-2xl"
      >
        <div className="px-4 py-3 bg-[#070a12] border-b border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-7 h-7 rounded-lg bg-sky-500/15 border border-sky-400/40 text-sky-300 flex items-center justify-center shrink-0">
              <BookOpen className="w-3.5 h-3.5" />
            </span>
            <div className="min-w-0">
              <div className="font-extrabold text-sm text-white truncate">
                {lang === 'en' ? 'How to analyze the market' : 'Как анализировать рынок'}
              </div>
              <div className="text-[11px] text-slate-400 truncate">
                {lang === 'en'
                  ? 'Short mentor tips — zero dry math'
                  : 'Советы наставника — просто и без лишних формул'}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3.5 space-y-2.5 overflow-y-auto custom-scroll text-xs leading-relaxed text-slate-200">
          <div className="rounded-xl bg-sky-950/30 border border-sky-500/30 px-3 py-2.5 flex items-start gap-2.5 text-[11px] text-sky-100 leading-snug">
            <Compass className="w-4 h-4 text-sky-300 shrink-0 mt-0.5" />
            <span>
              {lang === 'en'
                ? 'You do not need Wall Street math. Drag a finger across the chart to inspect exact candle prices, watch your dashed AVG entry line, and check these 6 simple signals before trading.'
                : 'Тебе не нужны сложные формулы. Проведи пальцем по графику, чтобы увидеть точную цену свечи, следи за пунктиром «ВХОД» на Споте и проверяй 6 простых ориентиров перед сделкой.'}
            </span>
          </div>

          {/* 1. Timeframes & Touch Crosshair */}
          <div className="rounded-xl bg-[#070a12] border border-slate-800/90 p-3 space-y-1.5">
            <div className="flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-emerald-500/15 border border-emerald-400/40 text-emerald-300 flex items-center justify-center shrink-0">
                <CandlestickChart className="w-3.5 h-3.5" />
              </span>
              <span className="font-bold text-white flex-1">
                {lang === 'en' ? '1. Timeframes, AVG Line & Crosshair' : '1. Таймфреймы, линия ВХОД и прицел'}
              </span>
              <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-400/40 text-[11px] font-mono-num font-bold text-emerald-300 shrink-0">
                2м | 15м | 1ч | 4ч
              </span>
            </div>
            <p className="text-[11px] text-slate-300 leading-snug">
              {lang === 'en'
                ? 'Just like on real crypto exchanges, each timeframe (2m, 15m, 1h, 4h) calculates its own RSI & EMA trend. First check 1h/4h and the 24h L—H bar to see the big trend, use 15m as your balanced work view, and switch to 2m for exact entries and the dashed AVG line.'
                : 'Как и на реальной криптобирже, у каждого таймфрейма (2м, 15м, 1ч, 4ч) свой RSI и тренд: 1ч/4ч показывают глобальное направление, 15м даёт рабочий баланс без лишнего шума, а 2м служит точным прицелом для входа и контроля пунктира «ВХОД».'}
            </p>
            <div className="grid grid-cols-3 gap-1.5 text-[11px]">
              <div className="rounded-lg bg-slate-900/90 border border-slate-800 px-2 py-1 text-slate-300">
                🔭 <span className="font-bold text-white">1ч / 4ч:</span>{' '}
                {lang === 'en' ? 'main trend' : 'общий тренд'}
              </div>
              <div className="rounded-lg bg-slate-900/90 border border-slate-800 px-2 py-1 text-slate-300">
                ⚖️ <span className="font-bold text-white">15м:</span>{' '}
                {lang === 'en' ? 'clean signal' : 'без шума'}
              </div>
              <div className="rounded-lg bg-slate-900/90 border border-slate-800 px-2 py-1 text-slate-300">
                🎯 <span className="font-bold text-white">2м:</span>{' '}
                {lang === 'en' ? 'exact entry' : 'точка входа'}
              </div>
            </div>
          </div>

          {/* 2. Yellow EMA Line */}
          <div className="rounded-xl bg-[#070a12] border border-slate-800/90 p-3 space-y-1.5">
            <div className="flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-amber-500/15 border border-amber-400/45 text-amber-300 flex items-center justify-center shrink-0">
                <TrendingUp className="w-3.5 h-3.5" />
              </span>
              <span className="font-bold text-white flex-1">
                {lang === 'en' ? '2. Yellow trend line (EMA)' : '2. Жёлтая линия тренда (EMA)'}
              </span>
              <span className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-400/45 text-[11px] font-mono-num font-bold text-amber-300 shrink-0">
                EMA
              </span>
            </div>
            <p className="text-[11px] text-slate-300 leading-snug">
              {lang === 'en'
                ? 'The yellow curve tracks average recent price and acts like a wind vane. When candles stay above a rising line, pullbacks down to the line often bounce. When price sits under a falling line, sellers control the tape — wait until candles break back above it.'
                : 'Жёлтая кривая показывает среднюю цену последних свечей — как флюгер для направления ветра. Если свечи держатся над растущей линией, откаты к ней часто выкупают. Если курс под падающей линией, рынок давят вниз — не спеши ловить падение до разворота.'}
            </p>
            <div className="grid grid-cols-2 gap-1.5 text-[11px]">
              <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/25 px-2 py-1 text-emerald-200 leading-snug">
                ▲ {lang === 'en' ? 'Above rising EMA → buyers rule' : 'Над растущей EMA → сильнее покупатели'}
              </div>
              <div className="rounded-lg bg-rose-500/10 border border-rose-500/25 px-2 py-1 text-rose-200 leading-snug">
                ▼ {lang === 'en' ? 'Below falling EMA → wait for reversal' : 'Под падающей EMA → жди пробоя вверх'}
              </div>
            </div>
          </div>

          {/* 3. RSI & 24h Range Thermometer */}
          <div className="rounded-xl bg-[#070a12] border border-slate-800/90 p-3 space-y-1.5">
            <div className="flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-sky-500/15 border border-sky-400/40 text-sky-300 flex items-center justify-center shrink-0 text-xs">
                🌡️
              </span>
              <span className="font-bold text-white flex-1">
                {lang === 'en' ? '3. Market thermometer (RSI & 24h L—H)' : '3. Термометр рынка (RSI и шкала 24ч L—H)'}
              </span>
              <span className="px-1.5 py-0.5 rounded bg-sky-500/15 border border-sky-400/40 text-[11px] font-mono-num font-bold text-sky-300 shrink-0">
                RSI | 0–100
              </span>
            </div>
            <p className="text-[11px] text-slate-300 leading-snug">
              {lang === 'en'
                ? 'RSI measures momentum specifically on the selected timeframe (so 15m can dip while 1h stays bullish), whereas the 24h L—H bar shows where price sits between the 24-hour Low and High. Best setups happen when BOTH align (e.g. near 24h Low + oversold RSI).'
                : 'RSI показывает усталость движения именно на выбранном таймфрейме (поэтому на 15м может быть откат, пока 1ч растёт), а полоса 24ч L—H всегда показывает положение за сутки. Лучшие сделки — когда оба фактора совпадают (например, дно 24ч + низкий RSI).'}
            </p>
            <div className="space-y-1 text-[11px]">
              <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/25 px-2 py-1 text-emerald-200 leading-snug">
                🟢 <span className="font-bold">RSI &le; 33 / {lang === 'en' ? 'Near L' : 'у края L'}:</span>{' '}
                {lang === 'en'
                  ? 'Oversold / 24h Low — sellers are exhausted, bounce odds rise.'
                  : '«Перепродано / Дно 24ч» — монету уже сильно продавили, часто бывает отскок.'}
              </div>
              <div className="rounded-lg bg-slate-900/90 border border-slate-800 px-2 py-1 text-slate-300 leading-snug">
                🟡 <span className="font-bold">RSI 34–66:</span>{' '}
                {lang === 'en'
                  ? 'Calm middle zone — follow the 1h/15m EMA trend and news.'
                  : 'Спокойная середина без перекоса — ориентируйся по EMA, старшему ТФ и новостям.'}
              </div>
              <div className="rounded-lg bg-rose-500/10 border border-rose-500/25 px-2 py-1 text-rose-200 leading-snug">
                🔴 <span className="font-bold">RSI &ge; 67 / {lang === 'en' ? 'Near H' : 'у края H'}:</span>{' '}
                {lang === 'en'
                  ? 'Overbought / 24h High — risky to buy late; better lock profits.'
                  : '«Перегрето / Пик 24ч» — входить поздно и опасно, лучше забирать прибыль.'}
              </div>
            </div>
          </div>

          {/* 4. Candles, News & BTC */}
          <div className="rounded-xl bg-[#070a12] border border-slate-800/90 p-3 space-y-1.5">
            <div className="flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-indigo-500/15 border border-indigo-400/40 text-indigo-300 flex items-center justify-center shrink-0">
                <Newspaper className="w-3.5 h-3.5" />
              </span>
              <span className="font-bold text-white flex-1">
                {lang === 'en' ? '4. Candle tails, News & BTC weather' : '4. Хвосты свечей, Новости и BTC'}
              </span>
              <span className="px-1.5 py-0.5 rounded bg-indigo-500/15 border border-indigo-400/40 text-[11px] font-mono-num font-bold text-indigo-200 shrink-0">
                ${newsCost} ($3–$15)
              </span>
            </div>
            <div className="space-y-1 text-[11px] text-slate-300 leading-snug">
              <p>
                🕯️{' '}
                {lang === 'en'
                  ? 'Long lower wick after a drop means buyers stepped in fast and rejected lower prices. Long upper wick at the top warns sellers are dumping into the rally.'
                  : 'Длинный нижний фитиль (хвост) после падения — просадку быстро выкупили, продавцы слабеют. Длинный верхний фитиль на хаях — рост встречают продажами.'}
              </p>
              <p>
                📰{' '}
                {lang === 'en'
                  ? `When news flashes "Signal", tap Analyze ($${newsCost}, scales $3–$15 by capital) to reveal affected coins before the main "⚡ Wave". Watch out: ~25% of headlines reverse late ("sell the news"), so lock green profits early.`
                  : `Когда в ленте горит «Сигнал», жми «Анализ» ($${newsCost}, цена $3–$15 зависит от капитала) — откроются нужные монеты до основной «⚡ Волны». Но в ~25% случаев волна в конце разворачивается («продай на новости»), так что фиксируй плюс вовремя.`}
              </p>
              <p>
                ₿{' '}
                {lang === 'en'
                  ? 'Always glance at the BTC 1h badge before buying altcoins: when Bitcoin drops sharply, altcoins almost always follow harder.'
                  : 'Торгуя альтами (ETH, SOL, мемы), смотри на плашку BTC 1ч: если Биткоин резко валится вниз, альты обычно летят ещё сильнее.'}
              </p>
            </div>
          </div>

          {/* 5. Whale Waves — What Happens & How to Read Them */}
          <div className="rounded-xl bg-sky-950/25 border border-sky-400/40 p-3 space-y-1.5">
            <div className="flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-sky-500/20 border border-sky-400/45 text-sky-200 flex items-center justify-center shrink-0 text-sm">
                🐋
              </span>
              <span className="font-bold text-white flex-1">
                {lang === 'en' ? '5. Whale Waves: What happens & how to play' : '5. Волна китов: что происходит и как понимать'}
              </span>
              <span className="px-1.5 py-0.5 rounded bg-sky-500/20 border border-sky-400/45 text-[11px] font-mono-num font-bold text-sky-200 shrink-0">
                :50–:59 | +10%
              </span>
            </div>
            <p className="text-[11px] text-slate-200 leading-snug">
              {lang === 'en'
                ? 'Every hour from :50 to :59 (UTC), whales target 1 coin (marked with 🐋). Profitable closed trades on that coin get +10% bonus PnL — but the tape turns wild!'
                : 'Каждый час с :50 по :59 на одной монете (помечена 🐋) активируется Волна китов. Прибыльные сделки по ней дают бонус +10% к PnL — но рынок в эти 10 минут ведёт себя агрессивно:'}
            </p>
            <div className="space-y-1 text-[11px] leading-snug">
              <div className="rounded-lg bg-[#070a12]/90 border border-sky-500/25 px-2.5 py-1.5 text-sky-100">
                🌊 <span className="font-bold">{lang === 'en' ? '1.8x volatility + fair-price magnet:' : 'Волатильность ×1.8 и притяжение к норме:'}</span>{' '}
                {lang === 'en'
                  ? 'Candles grow huge with long wicks. If the coin is deeply dumped, whales lean upward; if overheated, they lean downward.'
                  : 'Свечи становятся резкими с длинными хвостами. Если монета сильно просела, киты чаще толкают её вверх; если перегрета — чаще льют вниз.'}
              </div>
              <div className="rounded-lg bg-amber-950/35 border border-amber-500/35 px-2.5 py-1.5 text-amber-100">
                🪝 <span className="font-bold">{lang === 'en' ? '30% Stop-Hunts (fake spikes!):' : '30% ложных шипов (сбор стопов):'}</span>{' '}
                {lang === 'en'
                  ? 'Whales often smash price in the opposite direction for 1–2 ticks to liquidate x25–x50 traders, then snap back hard. Wait out the first spike before entering!'
                  : 'Киты часто бьют резким шипом в обратную сторону на 1–2 тика, чтобы сбрить плечи x25–x50, а затем резко разворачивают цену. Не влетай в первую секунду рывка!'}
              </div>
              <div className="rounded-lg bg-emerald-950/30 border border-emerald-500/30 px-2.5 py-1.5 text-emerald-100">
                🎯 <span className="font-bold">{lang === 'en' ? 'Best way to trade Whales:' : 'Как правильно играть на китах:'}</span>{' '}
                {lang === 'en'
                  ? 'Buy sharp red wicks in 25–50% Spot slices and take fast +2–5% bounces (+10% whale bonus). On Futures stick to x2–x5 + SL; note that Options payouts narrow slightly during Whale Waves.'
                  : 'На Споте выкупай резкие красные шипы по 25–50% и быстро забирай отскок (+10% бонус китов). На Фьючерсах бери максимум x2–x5 со стопом SL, а в Опционах помни про сниженный коэффициент во время волны.'}
              </div>
            </div>
          </div>

          {/* 6. Golden Rules & Slippage */}
          <div className="rounded-xl bg-emerald-950/30 border border-emerald-500/35 p-3 flex items-start gap-2.5">
            <ShieldCheck className="w-4 h-4 text-emerald-300 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="font-bold text-emerald-200">
                {lang === 'en' ? '6. Golden Rules & Slippage' : '6. Золотые правила и проскальзывание'}
              </div>
              <ul className="text-[11px] text-emerald-100/90 space-y-1 leading-snug list-disc pl-4">
                <li>
                  {lang === 'en'
                    ? 'Enter in 25–50% slices — spare cash lets you average down AND avoids extra large-order slippage (upgrade housing & P2P trust to deepen your orderbook).'
                    : 'Заходи по 25–50%, а не ALL-IN — это оставляет кэш на докупку И убирает лишнее проскальзывание на крупных ордерах (глубину стакана также расширяют жильё и P2P-репутация).'}
                </li>
                <li>
                  {lang === 'en'
                    ? 'Never chase a vertical green rocket candle; wait for a small pullback toward the yellow EMA.'
                    : 'Не догоняй улетевшую вертикальную свечу — дождись спокойного отката к жёлтой EMA.'}
                </li>
                <li>
                  {lang === 'en'
                    ? 'Spot sells always cost 0⚡ — when your position rises above the dashed AVG line, lock in green profits with Market or Limit orders and watch your stress 🧠.'
                    : 'Продажа на Споте всегда стоит 0⚡ — как только цена уверенно выше пунктира «ВХОД», фиксируй плюс по рынку или Лимиткой и береги стресс 🧠.'}
                </li>
              </ul>
            </div>
          </div>
        </div>

        <div className="p-3 bg-[#070a12] border-t border-slate-800">
          <button
            type="button"
            onClick={() => {
              playSfx?.('click');
              onClose();
            }}
            className="w-full h-10 rounded-xl bg-emerald-600 hover:bg-emerald-500 border border-emerald-400/70 text-xs font-extrabold text-white transition active:scale-[0.99]"
          >
            {lang === 'en' ? 'Got it, back to chart' : 'Понятно, к графику'}
          </button>
        </div>
      </SwipeSheet>
    </div>
  );
};
