import React from 'react';
import { Crown } from 'lucide-react';

interface RankBadgeProps {
  rank: number;
  size?: 'xs' | 'sm' | 'md';
  className?: string;
}

/**
 * Modern crest/shield rank indicator (replaces plain `#1`, `#2`, `#3` text).
 * - #1: gold crown crest with warm glow
 * - #2: crisp silver-slate crest
 * - #3: warm bronze-copper crest
 * - #4–10: emerald-tinted minimal square badge
 * - #11+: clean slate tabular numeral
 */
export const RankBadge: React.FC<RankBadgeProps> = ({
  rank,
  size = 'md',
  className = '',
}) => {
  const safeRank = Math.max(1, Math.floor(rank || 1));

  const dimCls =
    size === 'xs'
      ? 'min-w-[20px] h-[20px] px-1 text-[10px] rounded-md'
      : size === 'sm'
        ? 'min-w-[24px] h-[24px] px-1 text-[11px] rounded-lg'
        : 'min-w-[28px] h-[28px] px-1.5 text-xs rounded-lg';

  const crownCls =
    size === 'xs' ? 'w-2.5 h-2.5' : size === 'sm' ? 'w-3 h-3' : 'w-3 h-3';

  if (safeRank === 1) {
    return (
      <span
        aria-label={`Rank ${safeRank}`}
        className={`inline-flex items-center justify-center gap-0.5 font-mono-num font-black leading-none shrink-0 border border-amber-300/65 bg-[linear-gradient(145deg,rgba(251,191,36,0.32)_0%,rgba(217,119,6,0.22)_100%)] text-amber-100 shadow-[0_0_12px_rgba(251,191,36,0.22),inset_0_1px_0_rgba(255,255,255,0.2)] ${dimCls} ${className}`}
      >
        <Crown className={`${crownCls} text-amber-300 shrink-0`} />
        <span>1</span>
      </span>
    );
  }

  if (safeRank === 2) {
    return (
      <span
        aria-label={`Rank ${safeRank}`}
        className={`inline-flex items-center justify-center font-mono-num font-black leading-none shrink-0 border border-slate-300/55 bg-[linear-gradient(145deg,rgba(226,232,240,0.24)_0%,rgba(100,116,139,0.2)_100%)] text-slate-100 shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] ${dimCls} ${className}`}
      >
        2
      </span>
    );
  }

  if (safeRank === 3) {
    return (
      <span
        aria-label={`Rank ${safeRank}`}
        className={`inline-flex items-center justify-center font-mono-num font-black leading-none shrink-0 border border-orange-400/55 bg-[linear-gradient(145deg,rgba(251,146,60,0.28)_0%,rgba(154,52,18,0.22)_100%)] text-orange-100 shadow-[inset_0_1px_0_rgba(255,255,255,0.15)] ${dimCls} ${className}`}
      >
        3
      </span>
    );
  }

  if (safeRank <= 10) {
    return (
      <span
        aria-label={`Rank ${safeRank}`}
        className={`inline-flex items-center justify-center font-mono-num font-extrabold leading-none shrink-0 border border-emerald-500/35 bg-emerald-500/12 text-emerald-300 ${dimCls} ${className}`}
      >
        {safeRank}
      </span>
    );
  }

  return (
    <span
      aria-label={`Rank ${safeRank}`}
      className={`inline-flex items-center justify-center font-mono-num font-bold leading-none shrink-0 border border-slate-800 bg-[#070a12] text-slate-400 ${dimCls} ${className}`}
    >
      {safeRank}
    </span>
  );
};

/**
 * Compact inline rank tag used inside segmented tabs, headers, and summary lines.
 */
export const RankPill: React.FC<{
  rank: number;
  label?: string;
  className?: string;
}> = ({ rank, label, className = '' }) => {
  const safeRank = Math.max(1, Math.floor(rank || 1));
  const tone =
    safeRank === 1
      ? 'bg-amber-400/20 border-amber-300/60 text-amber-100'
      : safeRank === 2
        ? 'bg-slate-300/15 border-slate-300/45 text-slate-100'
        : safeRank === 3
          ? 'bg-orange-400/20 border-orange-400/50 text-orange-100'
          : safeRank <= 10
            ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200'
            : 'bg-slate-800/80 border-slate-700/80 text-slate-300';

  return (
    <span
      className={`inline-flex items-center gap-0.5 px-1.5 py-[2px] rounded-md border font-mono-num font-black text-[10.5px] leading-none whitespace-nowrap shrink-0 ${tone} ${className}`}
    >
      {safeRank === 1 && <Crown className="w-2.5 h-2.5 text-amber-300 shrink-0" />}
      <span>{label ? `${label} ` : ''}{safeRank}</span>
    </span>
  );
};

/**
 * Modern Top-3 Podium place crest (replaces emoji medal + `#1`).
 */
export const PodiumCrest: React.FC<{ rank: 1 | 2 | 3 }> = ({ rank }) => {
  if (rank === 1) {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[linear-gradient(145deg,rgba(251,191,36,0.32)_0%,rgba(217,119,6,0.22)_100%)] border border-amber-300/65 text-amber-100 text-[11px] font-black font-mono-num leading-none shadow-[0_0_12px_rgba(251,191,36,0.22)]">
        <Crown className="w-3 h-3 text-amber-300" />
        <span>1</span>
      </span>
    );
  }
  if (rank === 2) {
    return (
      <span className="inline-flex items-center justify-center min-w-[24px] px-1.5 py-0.5 rounded-lg bg-[linear-gradient(145deg,rgba(226,232,240,0.22)_0%,rgba(100,116,139,0.2)_100%)] border border-slate-300/55 text-slate-100 text-[11px] font-black font-mono-num leading-none">
        2
      </span>
    );
  }
  return (
    <span className="inline-flex items-center justify-center min-w-[24px] px-1.5 py-0.5 rounded-lg bg-[linear-gradient(145deg,rgba(251,146,60,0.28)_0%,rgba(154,52,18,0.22)_100%)] border border-orange-400/55 text-orange-100 text-[11px] font-black font-mono-num leading-none">
      3
    </span>
  );
};
