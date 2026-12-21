import React from 'react';
import { ArrowRight, GraduationCap, X } from 'lucide-react';
import { FEATURE_UNLOCKS } from '../core/unlocks';
import type { FeatureUnlockId, Lang } from '../types/game';

interface FeatureUnlockToastProps {
  featureId: FeatureUnlockId;
  lang: Lang;
  onOpenFeature: () => void;
  onOpenDetails: () => void;
  onDismiss: () => void;
}

/**
 * Non-blocking stage-unlock toast so unlocking a new feature (e.g. City Bank
 * right after buying a coin) celebrates the milestone without interrupting
 * active trading or shopping flow.
 */
export const FeatureUnlockToast: React.FC<FeatureUnlockToastProps> = ({
  featureId,
  lang,
  onOpenFeature,
  onOpenDetails,
  onDismiss,
}) => {
  const def = FEATURE_UNLOCKS[featureId];
  if (!def) return null;
  const en = lang === 'en';

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed top-[calc(env(safe-area-inset-top,0px)+10px)] left-1/2 -translate-x-1/2 z-[62] w-[min(94vw,416px)] pointer-events-auto animate-in"
    >
      <div className="rounded-2xl bg-[#0d1322]/95 border border-amber-400/60 sm:backdrop-blur-md shadow-[0_14px_38px_rgba(0,0,0,0.68)] px-3 py-2.5 space-y-2">
        <div className="flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-400/40 flex items-center justify-center text-lg shrink-0">
              {def.icon}
            </span>
            <div className="min-w-0">
              <div className="text-[10px] font-bold text-amber-300 leading-tight truncate">
                {en ? `Unlocked | ${def.enBadge}` : `Открыто | ${def.ruBadge}`}
              </div>
              <div className="text-xs sm:text-[13px] font-extrabold text-white truncate">
                {en ? def.enName : def.ruName}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onDismiss}
            aria-label={en ? 'Dismiss unlock banner' : 'Скрыть уведомление'}
            className="w-7 h-7 rounded-lg bg-slate-800/90 hover:bg-slate-700 text-slate-300 flex items-center justify-center shrink-0 transition"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onOpenFeature}
            className="flex-1 h-8 px-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 hover:to-teal-300 text-slate-950 text-[11px] font-black flex items-center justify-center gap-1 transition active:scale-[0.98]"
          >
            <span>{en ? 'Open' : 'Открыть'}</span>
            <ArrowRight className="w-3.5 h-3.5 shrink-0" />
          </button>
          <button
            type="button"
            onClick={onOpenDetails}
            className="h-8 px-2.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/45 text-amber-200 text-[11px] font-bold flex items-center justify-center gap-1 transition active:scale-[0.98]"
          >
            <GraduationCap className="w-3.5 h-3.5 shrink-0" />
            <span>{en ? 'Guide' : 'Гайд'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
