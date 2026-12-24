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
  const en = lang === 'en';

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
                {en ? 'Market Guide' : 'Как читать рынок'}
              </div>
              <div className="text-[11px] text-slate-400 truncate">
                {en ? 'Short & plain — no formulas' : 'Коротко, по делу и простыми словами'}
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
          <div className="rounded-xl bg-sky-950/30 border border-sky-500/30 px-3 py-2 flex items-start gap-2 text-[11px] text-sky-100 leading-snug">
            <Compass className="w-4 h-4 text-sky-300 shrink-0 mt-0.5" />
            <span>
              {en
                ? 'Drag across the chart to inspect any price. Watch your dashed AVG entry line and check these 6 quick clues before trading.'
                : 'Проведи пальцем по графику, чтобы увидеть цену любой свечи. Следи за пунктиром «ВХОД» и проверяй 6 простых сигналов.'}
            </span>
          </div>

          {/* 1. Timeframes */}
          <div className="rounded-xl bg-[#070a12] border border-slate-800/90 p-3 space-y-1.5">
            <div className="flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-emerald-500/15 border border-emerald-400/40 text-emerald-300 flex items-center justify-center shrink-0">
                <CandlestickChart className="w-3.5 h-3.5" />
              </span>
              <span className="font-bold text-white flex-1">
                {en ? '1. Timeframes & AVG line' : '1. Масштаб графика'}
              </span>
              <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-400/40 text-[11px] font-mono-num font-bold text-emerald-300 shrink-0">
                2м | 15м | 1ч | 4ч
              </span>
            </div>
            <div className="grid grid-cols-3 gap-1.5 text-[11px]">
              <div className="rounded-lg bg-slate-900/90 border border-slate-800 px-2 py-1 text-slate-300">
                🔭 <span className="font-bold text-white">1ч / 4ч:</span>{' '}
                {en ? 'big direction' : 'куда идёт цена'}
              </div>
              <div className="rounded-lg bg-slate-900/90 border border-slate-800 px-2 py-1 text-slate-300">
                ⚖️ <span className="font-bold text-white">15м:</span>{' '}
                {en ? 'main view' : 'рабочий вид'}
              </div>
              <div className="rounded-lg bg-slate-900/90 border border-slate-800 px-2 py-1 text-slate-300">
                🎯 <span className="font-bold text-white">2м:</span>{' '}
                {en ? 'exact entry' : 'точный вход'}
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
                {en ? '2. Yellow trend line (EMA)' : '2. Жёлтая линия (EMA)'}
              </span>
              <span className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-400/45 text-[11px] font-mono-num font-bold text-amber-300 shrink-0">
                EMA
              </span>
            </div>
            <p className="text-[11px] text-slate-300 leading-snug">
              {en
                ? 'Shows the average recent price. Above a rising line — buyers are stronger. Below a falling line — wait for a bounce first.'
                : 'Показывает среднюю цену. Свечи над растущей линией — покупатели сильнее. Под падающей — лучше подождать разворота.'}
            </p>
            <div className="grid grid-cols-2 gap-1.5 text-[11px]">
              <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/25 px-2 py-1 text-emerald-200 leading-snug">
                ▲ {en ? 'Above rising → uptrend' : 'Выше линии → рост'}
              </div>
              <div className="rounded-lg bg-rose-500/10 border border-rose-500/25 px-2 py-1 text-rose-200 leading-snug">
                ▼ {en ? 'Below falling → wait' : 'Ниже линии → жди'}
              </div>
            </div>
          </div>

          {/* 3. RSI & 24h Range */}
          <div className="rounded-xl bg-[#070a12] border border-slate-800/90 p-3 space-y-1.5">
            <div className="flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-sky-500/15 border border-sky-400/40 text-sky-300 flex items-center justify-center shrink-0 text-xs">
                🌡️
              </span>
              <span className="font-bold text-white flex-1">
                {en ? '3. Overheated or cheap (RSI & 24h L—H)' : '3. Дёшево или дорого (RSI и 24ч)'}
              </span>
              <span className="px-1.5 py-0.5 rounded bg-sky-500/15 border border-sky-400/40 text-[11px] font-mono-num font-bold text-sky-300 shrink-0">
                0–100
              </span>
            </div>
            <div className="space-y-1 text-[11px]">
              <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/25 px-2 py-1 text-emerald-200 leading-snug">
                🟢 <span className="font-bold">RSI &le; 33 / {en ? 'Near L' : 'у L'}:</span>{' '}
                {en ? 'Cheap — good chance of a bounce up.' : 'Сильно упала — часто бывает отскок вверх.'}
              </div>
              <div className="rounded-lg bg-slate-900/90 border border-slate-800 px-2 py-1 text-slate-300 leading-snug">
                🟡 <span className="font-bold">RSI 34–66:</span>{' '}
                {en ? 'Normal zone — follow the trend and news.' : 'Обычная зона — смотри на линию EMA и новости.'}
              </div>
              <div className="rounded-lg bg-rose-500/10 border border-rose-500/25 px-2 py-1 text-rose-200 leading-snug">
                🔴 <span className="font-bold">RSI &ge; 67 / {en ? 'Near H' : 'у H'}:</span>{' '}
                {en ? 'Overheated — risky to buy, better take profit.' : 'Перегрета — покупать поздно, лучше забирать плюс.'}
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
                {en ? '4. Wicks, News & BTC' : '4. Хвосты свечей, Новости и BTC'}
              </span>
              <span className="px-1.5 py-0.5 rounded bg-indigo-500/15 border border-indigo-400/40 text-[11px] font-mono-num font-bold text-indigo-200 shrink-0">
                ${newsCost}
              </span>
            </div>
            <ul className="space-y-1 text-[11px] text-slate-300 leading-snug list-disc pl-4">
              <li>
                {en
                  ? 'Long lower wick = buyers stepped in fast. Long upper wick = sellers pushed price back.'
                  : 'Длинный хвост снизу — падение выкупают. Длинный хвост сверху — рост продают.'}
              </li>
              <li>
                {en
                  ? `Tap Analyze ($${newsCost}) on a "Signal" headline to see which coins move next. Lock profits early — ~25% reverse.`
                  : `На «Сигнал» жми «Анализ» ($${newsCost}), чтобы узнать монеты до волны. Фиксируй плюс вовремя — в ~25% случаев идёт откат.`}
              </li>
              <li>
                {en
                  ? 'Watch BTC 1h: if Bitcoin drops hard, altcoins usually drop harder.'
                  : 'Смотри на BTC 1ч: если Биткоин резко падает, остальные монеты обычно падают сильнее.'}
              </li>
            </ul>
          </div>

          {/* 5. Whale Waves */}
          <div className="rounded-xl bg-sky-950/25 border border-sky-400/40 p-3 space-y-1.5">
            <div className="flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-sky-500/20 border border-sky-400/45 text-sky-200 flex items-center justify-center shrink-0 text-sm">
                🐋
              </span>
              <span className="font-bold text-white flex-1">
                {en ? '5. Whale Wave' : '5. Волна китов'}
              </span>
              <span className="px-1.5 py-0.5 rounded bg-sky-500/20 border border-sky-400/45 text-[11px] font-mono-num font-bold text-sky-200 shrink-0">
                :50–:59 · +10%
              </span>
            </div>
            <ul className="space-y-1 text-[11px] text-sky-100 leading-snug list-disc pl-4">
              <li>
                {en
                  ? 'Every hour :50–:59 one coin (🐋) pays +10% bonus profit on winning trades and Grid Bot sells.'
                  : 'Каждый час с :50 по :59 одна монета (🐋) даёт +10% к прибыли на сделках и в Грид-боте.'}
              </li>
              <li>
                {en
                  ? 'Price swings 1.8x harder and makes fake spikes (~30%) to wipe high leverage — wait 1–2 ticks before entering.'
                  : 'Цена скачет в 1.8 раза сильнее и часто делает ложные шипы (~30%) — не влетай в первую секунду и не бери большое плечо.'}
              </li>
            </ul>
          </div>

          {/* 6. Simple Rules */}
          <div className="rounded-xl bg-emerald-950/30 border border-emerald-500/35 p-3 flex items-start gap-2.5">
            <ShieldCheck className="w-4 h-4 text-emerald-300 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="font-bold text-emerald-200">
                {en ? '6. Three golden rules' : '6. Три простых правила'}
              </div>
              <ul className="text-[11px] text-emerald-100/90 space-y-1 leading-snug list-disc pl-4">
                <li>
                  {en
                    ? 'Buy in 25–50% chunks — less slippage and spare cash if price dips.'
                    : 'Покупай частями по 25–50% — меньше потеря на входе и остаётся запас на докупку.'}
                </li>
                <li>
                  {en
                    ? 'Don’t chase a huge green candle — wait for a small pullback.'
                    : 'Не покупай на самом пике свечи — дождись небольшого отката.'}
                </li>
                <li>
                  {en
                    ? 'Spot sells cost 0⚡ — take profit once price is cleanly above your dashed AVG line.'
                    : 'Продажа на Споте бесплатная (0⚡) — фиксируй плюс, когда цена выше пунктира «ВХОД».'}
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
            {en ? 'Got it' : 'Понятно'}
          </button>
        </div>
      </SwipeSheet>
    </div>
  );
};
