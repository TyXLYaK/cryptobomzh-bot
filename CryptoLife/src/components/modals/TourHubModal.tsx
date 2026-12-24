import React from 'react';
import { BookOpen, ChevronRight, GraduationCap, HelpCircle, LayoutGrid, Lock, X } from 'lucide-react';
import type { TourContextId } from '../../data/tourData';
import type { FeatureUnlockId } from '../../types/game';
import { SwipeSheet } from '../SwipeSheet';
import { CHEAT_SHEET_META } from './TourAndStatusModals';

interface TourHubModalProps {
  open: boolean;
  lang: 'ru' | 'en';
  currentContextId: TourContextId;
  unlockedFeatures?: Partial<Record<FeatureUnlockId, boolean>>;
  onClose: () => void;
  onExplainCurrentPage: () => void;
  onSelectSection: (ctx: TourContextId) => void;
  onReplayTutorial: () => void;
  onOpenMarketGuide: () => void;
  onOpenFullHelp: () => void;
}

export const TourHubModal: React.FC<TourHubModalProps> = ({
  open,
  lang,
  currentContextId,
  unlockedFeatures,
  onClose,
  onExplainCurrentPage,
  onSelectSection,
  onReplayTutorial,
  onOpenMarketGuide,
  onOpenFullHelp,
}) => {
  if (!open) return null;
  const en = lang === 'en';
  const curMeta = CHEAT_SHEET_META[currentContextId] || CHEAT_SHEET_META['market:spot'];

  const isLocked = (ctx: TourContextId): boolean => {
    if (!unlockedFeatures) return false;
    if (ctx === 'market:limit') return !unlockedFeatures.limit_orders;
    if (ctx === 'market:options') return !unlockedFeatures.options;
    if (ctx === 'market:staking') return !unlockedFeatures.staking;
    if (ctx === 'market:grid') return !unlockedFeatures.grid_bot;
    if (ctx === 'market:futures') return !unlockedFeatures.futures;
    if (ctx === 'market:listing') return !unlockedFeatures.listing;
    if (ctx === 'market:p2p') return !unlockedFeatures.p2p;
    if (ctx === 'city:bank') return !unlockedFeatures.bank;
    if (ctx === 'social:top' || ctx === 'social:season' || ctx === 'social:medals') return !unlockedFeatures.social;
    if (ctx === 'clans') return !unlockedFeatures.clans;
    return false;
  };

  const groups: Array<{
    title: string;
    items: Array<{ ctx: TourContextId; badge?: string }>;
  }> = [
    {
      title: en ? 'Exchange' : 'Биржа',
      items: [
        { ctx: 'market:spot' },
        { ctx: 'market:whales', badge: ':50–:59' },
        { ctx: 'market:limit' },
        { ctx: 'market:staking' },
        { ctx: 'market:p2p' },
        { ctx: 'market:options' },
        { ctx: 'market:grid' },
        { ctx: 'market:listing' },
        { ctx: 'market:futures' },
      ],
    },
    {
      title: en ? 'City & Progression' : 'Город и развитие',
      items: [
        { ctx: 'home' },
        { ctx: 'city:shop' },
        { ctx: 'city:bank' },
        { ctx: 'city:jobs' },
      ],
    },
    {
      title: en ? 'Social, Clans & Games' : 'Социум, кланы и игры',
      items: [
        { ctx: 'social:top' },
        { ctx: 'social:season' },
        { ctx: 'social:medals' },
        { ctx: 'clans' },
        { ctx: 'mafia' },
        { ctx: 'battleship' },
        { ctx: 'race' },
        { ctx: 'donate' },
        { ctx: 'referral' },
      ],
    },
  ];

  return (
    <div
      onClick={(e) => e.target === e.currentTarget && onClose()}
      className="fixed inset-0 z-[70] bg-black/75 sm:backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <SwipeSheet
        onClose={onClose}
        className="w-full sm:max-w-md max-h-[86vh] rounded-t-3xl sm:rounded-2xl bg-[#0c101b] border border-emerald-500/40 flex flex-col overflow-hidden shadow-2xl"
      >
        <div className="px-4 py-3 bg-[#070a12] border-b border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-7 h-7 rounded-lg bg-emerald-500/15 border border-emerald-400/40 text-emerald-300 flex items-center justify-center shrink-0">
              <LayoutGrid className="w-3.5 h-3.5" />
            </span>
            <div className="min-w-0">
              <div className="font-extrabold text-sm text-white truncate">
                {en ? 'Learning Center' : 'Меню обучения'}
              </div>
              <div className="text-[10px] text-slate-400 truncate">
                {en ? 'Pick any topic or explain this screen' : 'Выбери любой раздел или разбор этой страницы'}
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

        <div className="p-3.5 space-y-3 overflow-y-auto custom-scroll">
          {/* Primary contextual shortcut: explain the exact screen the user is on right now */}
          <button
            type="button"
            onClick={onExplainCurrentPage}
            className="w-full min-h-[48px] px-3.5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs flex items-center justify-between gap-2 shadow-lg shadow-emerald-950/40 transition active:scale-[0.98]"
          >
            <div className="flex items-center gap-2 min-w-0 text-left">
              <span className="text-base leading-none shrink-0">{curMeta.icon}</span>
              <div className="min-w-0">
                <div className="leading-tight truncate">
                  {en ? 'Explain current page' : 'Объяснить текущую страницу'}
                </div>
                <div className="text-[10px] font-bold text-slate-900/80 truncate">
                  {en ? curMeta.enTitle : curMeta.ruTitle}
                </div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 shrink-0" />
          </button>

          {/* Fast access: Market analysis mentor guide + 5-step beginner onboarding */}
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={onOpenMarketGuide}
              className="min-h-[42px] px-2.5 py-2 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/40 text-sky-100 text-[11px] font-bold flex items-center justify-center gap-1.5 transition active:scale-[0.98]"
            >
              <BookOpen className="w-3.5 h-3.5 text-sky-300 shrink-0" />
              <span className="truncate">{en ? 'Market Guide' : 'Анализ рынка'}</span>
            </button>
            <button
              type="button"
              onClick={onReplayTutorial}
              className="min-h-[42px] px-2.5 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 text-amber-100 text-[11px] font-bold flex items-center justify-center gap-1.5 transition active:scale-[0.98]"
            >
              <GraduationCap className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              <span className="truncate">{en ? 'Start Tour (5)' : 'Старт (5 шагов)'}</span>
            </button>
          </div>

          {/* All interactive topic sections */}
          {groups.map((grp) => (
            <div key={grp.title} className="space-y-1.5">
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 px-0.5">
                {grp.title}
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {grp.items.map(({ ctx, badge }) => {
                  const meta = CHEAT_SHEET_META[ctx];
                  const locked = isLocked(ctx);
                  const isCurrent = ctx === currentContextId;
                  return (
                    <button
                      key={ctx}
                      type="button"
                      onClick={() => onSelectSection(ctx)}
                      className={`min-h-[44px] px-2.5 py-2 rounded-xl border text-left flex items-center justify-between gap-1.5 transition active:scale-[0.98] ${
                        isCurrent
                          ? 'bg-emerald-500/15 border-emerald-400/55 text-emerald-100'
                          : ctx === 'market:whales'
                            ? 'bg-sky-950/35 hover:bg-sky-950/55 border-sky-400/40 text-sky-100'
                            : locked
                              ? 'bg-[#070a12]/70 hover:bg-slate-900 border-slate-800/80 text-slate-400'
                              : 'bg-[#070a12] hover:bg-slate-900 border-slate-800 hover:border-slate-700 text-slate-200'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="text-sm leading-none shrink-0">{meta.icon}</span>
                        <span className="text-[11px] font-bold leading-tight truncate">
                          {en ? meta.enTitle : meta.ruTitle}
                        </span>
                      </div>
                      {locked ? (
                        <Lock className="w-3 h-3 text-slate-500 shrink-0" />
                      ) : badge ? (
                        <span className="px-1 py-[1px] rounded bg-sky-500/20 border border-sky-400/40 text-[9px] font-mono-num font-bold text-sky-200 shrink-0">
                          {badge}
                        </span>
                      ) : (
                        <ChevronRight className="w-3 h-3 text-slate-500 shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}

          <button
            type="button"
            onClick={onOpenFullHelp}
            className="w-full min-h-[40px] px-3 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-sky-300 text-xs font-bold flex items-center justify-center gap-1.5 transition"
          >
            <HelpCircle className="w-3.5 h-3.5 shrink-0" />
            <span>{en ? 'Full Rules & Glossary' : 'Полная справка и глоссарий'}</span>
          </button>
        </div>
      </SwipeSheet>
    </div>
  );
};
