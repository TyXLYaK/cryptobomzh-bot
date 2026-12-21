import React, { useEffect, useState } from 'react';
import { Award, Crown, Sparkles, X } from 'lucide-react';
import { getStageArt } from '../data/stageArt';
import type { Lang } from '../types/game';
import { VehicleCardIcon } from './VehicleArt';
import { PrestigeTierIcon } from './PrestigeTierIcon';

export interface LifestyleUpgradeEvent {
  seq: number;
  kind: 'housing' | 'car' | 'prestige' | 'career';
  itemId: string;
  icon: string;
  titleRu: string;
  titleEn: string;
  subtitleRu: string;
  subtitleEn: string;
  perkRu: string;
  perkEn: string;
}

interface LifestyleUpgradeOverlayProps {
  event: LifestyleUpgradeEvent | null;
  lang: Lang;
  onDismiss: () => void;
}

const SPARKS = [
  { dx: '-96px', dy: '-70px', color: '#34d399', delay: '0ms' },
  { dx: '-58px', dy: '-102px', color: '#fbbf24', delay: '40ms' },
  { dx: '0px', dy: '-114px', color: '#38bdf8', delay: '20ms' },
  { dx: '60px', dy: '-98px', color: '#fbbf24', delay: '60ms' },
  { dx: '98px', dy: '-66px', color: '#34d399', delay: '30ms' },
  { dx: '-106px', dy: '12px', color: '#f472b6', delay: '70ms' },
  { dx: '108px', dy: '14px', color: '#38bdf8', delay: '50ms' },
  { dx: '-76px', dy: '62px', color: '#fbbf24', delay: '80ms' },
  { dx: '78px', dy: '60px', color: '#34d399', delay: '60ms' },
  { dx: '0px', dy: '78px', color: '#a78bfa', delay: '40ms' },
];

export const LifestyleUpgradeOverlay: React.FC<LifestyleUpgradeOverlayProps> = ({
  event,
  lang,
  onDismiss,
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
    if (!event) return;
    const timer = window.setTimeout(() => {
      onDismiss();
    }, 3400);
    return () => window.clearTimeout(timer);
  }, [event, onDismiss]);

  if (!event) return null;

  const en = lang === 'en';
  const title = en ? event.titleEn : event.titleRu;
  const subtitle = en ? event.subtitleEn : event.subtitleRu;
  const perk = en ? event.perkEn : event.perkRu;

  const isPrestige = event.kind === 'prestige';
  const isCareer = event.kind === 'career';
  const isCar = event.kind === 'car';
  const stageArt = event.kind === 'housing' ? getStageArt(event.itemId) : null;

  const accentBorder = isPrestige
    ? 'border-amber-300/70 shadow-[0_18px_60px_rgba(245,158,11,0.34)]'
    : isCareer
      ? 'border-indigo-400/70 shadow-[0_18px_60px_rgba(99,102,241,0.3)]'
      : isCar
        ? 'border-cyan-400/65 shadow-[0_18px_60px_rgba(6,182,212,0.28)]'
        : 'border-emerald-400/65 shadow-[0_18px_60px_rgba(16,185,129,0.28)]';

  const headerGlow = isPrestige
    ? 'from-amber-500/28 via-yellow-500/12 to-transparent'
    : isCareer
      ? 'from-indigo-500/28 via-sky-500/12 to-transparent'
      : isCar
        ? 'from-cyan-500/24 via-sky-500/10 to-transparent'
        : 'from-emerald-500/24 via-teal-500/10 to-transparent';

  const kickerColor = isPrestige
    ? 'text-amber-300'
    : isCareer
      ? 'text-indigo-300'
      : isCar
        ? 'text-cyan-300'
        : 'text-emerald-300';

  const countdownBg = isPrestige
    ? 'bg-amber-400'
    : isCareer
      ? 'bg-indigo-400'
      : isCar
        ? 'bg-cyan-400'
        : 'bg-emerald-400';

  return (
    <div
      key={event.seq}
      onClick={onDismiss}
      role="status"
      aria-live="polite"
      className="fixed inset-0 z-[92] bg-black/55 sm:backdrop-blur-[3px] flex items-center justify-center p-4 animate-[screenEnter_220ms_cubic-bezier(0.22,1,0.36,1)_both]"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`relative w-full max-w-[340px] rounded-2xl bg-[#0a0f1c] border overflow-hidden ${accentBorder}`}
      >
        {/* Confetti sparks burst */}
        <div
          className="pointer-events-none absolute left-1/2 top-[38%] z-20"
          aria-hidden="true"
        >
          {SPARKS.map((sp, i) => (
            <span
              key={i}
              className="celebration-spark block w-2 h-2 rounded-full"
              style={
                {
                  backgroundColor: sp.color,
                  animationDelay: sp.delay,
                  '--spark-x': sp.dx,
                  '--spark-y': sp.dy,
                  '--spark-rot': `${(i % 2 === 0 ? 1 : -1) * (120 + i * 18)}deg`,
                } as React.CSSProperties
              }
            />
          ))}
        </div>

        {/* Dismiss X */}
        <button
          type="button"
          onClick={onDismiss}
          aria-label={en ? 'Close' : 'Закрыть'}
          className="absolute top-2.5 right-2.5 z-30 w-7 h-7 rounded-lg bg-slate-950/75 hover:bg-slate-900 border border-slate-700/70 text-slate-300 hover:text-white flex items-center justify-center transition"
        >
          <X className="w-3.5 h-3.5" />
        </button>

        {/* Top Artwork Hero Stage */}
        <div className={`relative px-4 pt-5 pb-3 bg-gradient-to-b ${headerGlow} text-center`}>
          <div className={`inline-flex items-center gap-1.5 text-[10.5px] font-black uppercase tracking-wider ${kickerColor}`}>
            {isPrestige ? (
              <Crown className="w-3.5 h-3.5 shrink-0" />
            ) : isCareer ? (
              <Award className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>
              {isPrestige
                ? en
                  ? 'Hall of Prestige Unlocked!'
                  : 'Новый титул Престижа!'
                : isCareer
                  ? en
                    ? 'New Career Rank!'
                    : 'Новый карьерный статус!'
                  : en
                    ? 'Lifestyle Upgraded!'
                    : 'Новый уровень жизни!'}
            </span>
          </div>

          <div className="mt-3 flex items-center justify-center">
            {event.kind === 'housing' && stageArt ? (
              <div
                className={`relative w-56 h-28 rounded-xl overflow-hidden border border-emerald-400/50 bg-gradient-to-br ${stageArt.fallbackBg} shadow-xl flex items-center justify-center`}
              >
                {!imgFailed ? (
                  <img
                    src={stageArt.src}
                    alt={title}
                    decoding="async"
                    referrerPolicy="no-referrer"
                    onError={() => setImgFailed(true)}
                    className="w-full h-full object-cover object-center"
                  />
                ) : (
                  <span className="text-4xl">{event.icon}</span>
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-transparent" />
              </div>
            ) : event.kind === 'car' ? (
              <div className="w-56 h-28 rounded-xl border border-cyan-400/45 bg-gradient-to-b from-cyan-500/18 via-slate-900/90 to-[#060a14] shadow-xl flex items-center justify-center px-3 overflow-hidden">
                <VehicleCardIcon carId={event.itemId} className="w-full h-full" />
              </div>
            ) : isCareer ? (
              <div className="w-24 h-24 rounded-2xl border border-indigo-400/60 bg-gradient-to-br from-indigo-500/28 via-sky-500/14 to-[#070a12] shadow-[0_0_28px_rgba(99,102,241,0.28)] flex items-center justify-center">
                <span className="text-5xl leading-none drop-shadow-[0_4px_12px_rgba(99,102,241,0.45)]">
                  {event.icon}
                </span>
              </div>
            ) : (
              <div className="w-24 h-24 rounded-2xl border border-amber-300/60 bg-gradient-to-br from-amber-500/24 via-yellow-500/12 to-[#070a12] shadow-[0_0_28px_rgba(251,191,36,0.28)] flex items-center justify-center p-2">
                <PrestigeTierIcon tierId={event.itemId} className="w-full h-full drop-shadow-[0_4px_12px_rgba(251,191,36,0.45)]" />
              </div>
            )}
          </div>
        </div>

        {/* Milestone Text & Perks */}
        <div className="px-4 pb-4 pt-1 text-center space-y-2">
          <div>
            <div className="text-base font-black text-white tracking-tight leading-snug">
              {title}
            </div>
            <div className="text-[11.5px] text-slate-400 mt-0.5">{subtitle}</div>
          </div>

          <div
            className={`rounded-xl px-3 py-2 border text-[11px] font-mono-num font-bold ${
              isPrestige
                ? 'bg-amber-500/10 border-amber-400/35 text-amber-200'
                : isCareer
                  ? 'bg-indigo-500/12 border-indigo-400/35 text-indigo-200'
                  : isCar
                    ? 'bg-cyan-500/10 border-cyan-400/35 text-cyan-200'
                    : 'bg-emerald-500/10 border-emerald-400/35 text-emerald-200'
            }`}
          >
            {perk}
          </div>

          <button
            type="button"
            onClick={onDismiss}
            className="w-full min-h-[38px] rounded-xl bg-slate-800/90 hover:bg-slate-700/90 active:scale-[0.98] border border-slate-700 text-xs font-extrabold text-white transition"
          >
            {en ? 'Awesome!' : 'Отлично!'}
          </button>
        </div>

        {/* Auto-dismiss countdown hairline */}
        <div className="h-[3px] w-full bg-slate-900 overflow-hidden">
          <div
            className={`h-full w-full toast-countdown ${countdownBg}`}
            style={{ animationDuration: '3400ms' }}
          />
        </div>
      </div>
    </div>
  );
};
