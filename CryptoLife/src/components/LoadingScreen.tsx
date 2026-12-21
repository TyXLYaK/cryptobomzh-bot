import React, { useMemo } from 'react';
import heroPortraitImg from '../assets/images/alex_boss_portrait_1796470929186.webp';

export interface LoadingScreenProps {
  lang: 'ru' | 'en';
  progressPct: number;
  statusText?: string;
  exiting?: boolean;
  allowSkip?: boolean;
  onSkip?: () => void;
}

const TIPS_RU = [
  'Совет: не держи весь капитал в одной монете — волатильность любит терпеливых.',
  'Совет: перед сделкой с плечом проверь уровень стресса и запас энергии.',
  'Совет: в Морском бое сонар 3×3 не тратит выстрел — используй его перед залпом.',
  'Совет: ежедневные задания и P2P-сделки быстро поднимают стартовый банк.',
];

const TIPS_EN = [
  'Tip: diversify across coins — high volatility rewards patient traders.',
  'Tip: check your stress and energy before opening leveraged futures.',
  'Tip: in Battleship, Sonar 3×3 is a free action — scan before committing salvos.',
  'Tip: daily tasks and P2P escrow deals accelerate early bankroll growth.',
];

export const LoadingScreen: React.FC<LoadingScreenProps> = ({
  lang,
  progressPct,
  statusText,
  exiting = false,
  allowSkip = false,
  onSkip,
}) => {
  const isEn = lang === 'en';
  const clampedPct = Math.max(8, Math.min(100, Math.round(progressPct)));

  const tip = useMemo(() => {
    const list = isEn ? TIPS_EN : TIPS_RU;
    const idx = Math.floor((Date.now() / 60_000) % list.length);
    return list[idx] ?? list[0];
  }, [isEn]);

  return (
    <div
      role="status"
      aria-live="polite"
      className={`fixed inset-0 z-[220] bg-[#070910] text-slate-100 flex flex-col items-center justify-between px-6 py-8 safe-pt safe-pb-compact transition-opacity duration-300 ease-out ${
        exiting ? 'opacity-0 scale-[1.02] pointer-events-none' : 'opacity-100 scale-100'
      }`}
    >
      {/* Subtle atmospheric glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 overflow-hidden"
      >
        <div className="absolute -top-24 left-1/2 -translate-x-1/2 w-[360px] h-[360px] rounded-full bg-emerald-500/10 blur-3xl" />
        <div className="absolute bottom-[-80px] left-1/2 -translate-x-1/2 w-[320px] h-[260px] rounded-full bg-sky-500/10 blur-3xl" />
      </div>

      <div className="relative z-10 w-full max-w-sm flex items-center justify-between text-[11px] font-bold text-slate-500">
        <span className="tracking-wide uppercase">CryptoHobo</span>
        <span className="font-mono-num text-emerald-400/90">{clampedPct}%</span>
      </div>

      <div className="relative z-10 w-full max-w-sm flex flex-col items-center text-center space-y-5 my-auto">
        <div className="relative">
          <div className="w-24 h-24 rounded-3xl bg-[#0c101b] border border-emerald-400/45 shadow-[0_0_36px_rgba(16,185,129,0.2)] overflow-hidden flex items-center justify-center">
            <img
              src={heroPortraitImg}
              alt="CryptoHobo"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
              onError={(e) => {
                e.currentTarget.style.display = 'none';
              }}
            />
          </div>
          <span
            aria-hidden="true"
            className="absolute -bottom-1.5 -right-1.5 w-8 h-8 rounded-xl bg-[#0c101b] border border-amber-400/55 text-amber-300 text-sm font-black flex items-center justify-center shadow-lg"
          >
            ₿
          </span>
        </div>

        <div className="space-y-1.5">
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
            CryptoHobo
          </h1>
          <p className="text-xs font-semibold text-emerald-300/90">
            {isEn ? 'Road to the Moon | Trading & Street Survival' : 'Путь на Туземун | Крипто-симулятор'}
          </p>
        </div>

        <div className="w-full space-y-2.5 pt-1">
          <div className="relative w-full h-2.5 rounded-full bg-[#0e1424] border border-slate-800/90 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-emerald-500 via-teal-400 to-sky-400 transition-transform duration-300 ease-out origin-left"
              style={{ transform: `scaleX(${clampedPct / 100})` }}
            />
            {clampedPct < 100 && (
              <div
                aria-hidden="true"
                className="loading-bar-glide absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/30 to-transparent"
              />
            )}
          </div>

          <div className="text-xs font-bold text-slate-300 min-h-[18px]">
            {statusText || (isEn ? 'Loading market & profile...' : 'Загружаем рынок и профиль...')}
          </div>
        </div>

        {allowSkip && onSkip && (
          <button
            type="button"
            onClick={onSkip}
            className="min-h-[40px] px-4 rounded-xl bg-[#0c101b] hover:bg-slate-800/90 border border-slate-700/90 text-xs font-bold text-slate-200 transition"
          >
            {isEn ? 'Continue now' : 'Продолжить сейчас'}
          </button>
        )}
      </div>

      <div className="relative z-10 w-full max-w-sm rounded-2xl bg-[#0c101b]/90 border border-slate-800/90 px-4 py-3 text-center">
        <p className="text-[11px] leading-relaxed text-slate-400 font-medium">{tip}</p>
      </div>
    </div>
  );
};
