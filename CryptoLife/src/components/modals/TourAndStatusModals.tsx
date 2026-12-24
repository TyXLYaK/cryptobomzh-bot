import React, { useEffect, useState } from 'react';
import {
  Briefcase,
  Clock,
  GraduationCap,
  HelpCircle,
  MessageSquare,
  Moon,
  RotateCcw,
  Share2,
  Skull,
  Sparkles,
  X,
} from 'lucide-react';
import { SIDE_JOB_META } from '../../core/balance';
import { FEATURE_UNLOCKS } from '../../core/unlocks';
import { ACHIEVEMENTS, I18N, TUTORIAL_STEPS } from '../../data/gameData';
import { CONTEXT_TOURS, TUTORIAL_CONTENT, type TourContextId } from '../../data/tourData';
import type { Coin, FeatureUnlockId, GameState } from '../../types/game';
import { formatUsd, getShopBonuses, hasClan } from '../../utils/gameEngine';
import { tr } from '../../utils/i18n';
import { EnergyIcon, MentalIcon } from '../HudIcons';
import { SwipeSheet } from '../SwipeSheet';

interface TutorialModalProps {
  state: GameState;
  onAdvance: () => void;
  onBack: () => void;
  onSkip: () => void;
  onQuickFirstBuy?: () => void;
}

export const TutorialModal: React.FC<TutorialModalProps> = ({
  state,
  onAdvance,
  onBack,
  onSkip,
  onQuickFirstBuy,
}) => {
  const active = !state.tutorialDone;
  if (!active) return null;

  const t = I18N[state.lang];
  const step = Math.max(0, Math.min(TUTORIAL_STEPS - 1, state.tutorialStep));
  const item = TUTORIAL_CONTENT[step] || TUTORIAL_CONTENT[0];
  const titleText = tr(state.lang, item.ruTitle, item.enTitle);
  const bodyText = tr(state.lang, item.ruBody, item.enBody);
  const actionText = tr(state.lang, item.ruAction, item.enAction);

  return (
    <div
      className="fixed inset-0 z-[45] pointer-events-none"
      aria-live="polite"
      aria-label={titleText}
    >
      <div className="absolute inset-x-0 px-2.5 sm:px-4 flex justify-center transition-[bottom,transform] duration-200 bottom-[72px] sm:bottom-5">
        <div className="pointer-events-auto w-full sm:max-w-md rounded-2xl bg-[#0c101b]/95 sm:backdrop-blur-md border border-emerald-500/45 shadow-[0_12px_32px_rgba(0,0,0,0.65)] overflow-hidden unlock-enter">
          <div className="px-3 py-2 bg-emerald-950/40 border-b border-emerald-500/25 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-6 h-6 rounded-lg bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 flex items-center justify-center shrink-0">
                <Sparkles className="w-3.5 h-3.5" />
              </span>
              <div className="font-bold text-xs sm:text-[13px] text-white truncate">{titleText}</div>
            </div>
            <button
              type="button"
              onClick={onSkip}
              className="h-7 px-2 rounded-lg bg-slate-800/90 hover:bg-slate-700 text-slate-300 text-[11px] font-bold shrink-0 transition"
            >
              {t.skipBtn}
            </button>
          </div>

          <div className="px-3 py-2.5 space-y-2.5">
            <p className="text-[11px] sm:text-xs text-slate-200 leading-snug">{bodyText}</p>
            <p className="text-[11px] font-semibold text-emerald-300 leading-snug">{actionText}</p>

            {step === 0 && state.stats.tradesCount === 0 && onQuickFirstBuy && state.balance >= 5 && (
              <button
                type="button"
                onClick={onQuickFirstBuy}
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-xs sm:text-[13px] flex items-center justify-center transition active:scale-[0.98] shadow-lg shadow-emerald-950/40"
              >
                {tr(
                  state.lang,
                  `Быстрый старт: Купить ${state.selectedCoin} на 25%`,
                  `Quick Start: Buy ${state.selectedCoin} (25%)`
                )}
              </button>
            )}

            <div className="flex items-center gap-2 pt-0.5">
              <div className="flex items-center gap-1.5 flex-1">
                {TUTORIAL_CONTENT.map((_, i) => (
                  <span
                    key={i}
                    className={`h-1.5 rounded-full transition-[width,background-color] ${
                      i === step ? 'w-5 bg-emerald-400' : i < step ? 'w-2 bg-emerald-500/50' : 'w-2 bg-slate-700'
                    }`}
                  />
                ))}
              </div>
              {step > 0 && (
                <button
                  type="button"
                  onClick={onBack}
                  className="h-8 px-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-bold transition shrink-0"
                >
                  {t.tourBack}
                </button>
              )}
              <button
                type="button"
                onClick={onAdvance}
                className="h-8 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold transition active:scale-[0.98] shrink-0"
              >
                {step >= TUTORIAL_STEPS - 1 ? t.tutorialFinishBtn : t.nextBtn}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

interface FeatureUnlockModalProps {
  featureId: FeatureUnlockId | null;
  lang: 'ru' | 'en';
  onDismiss: (mode: 'skip' | 'open' | 'tour') => void;
}

export const FeatureUnlockModal: React.FC<FeatureUnlockModalProps> = ({
  featureId,
  lang,
  onDismiss,
}) => {
  if (!featureId) return null;
  const def = FEATURE_UNLOCKS[featureId];
  const en = lang === 'en';
  const steps = en ? def.enSteps : def.ruSteps;
  const hasInteractiveChart = Boolean(
    CONTEXT_TOURS[def.tourContextId]?.some((s) => Boolean(s.practiceScenario))
  );

  return (
    <div
      className="fixed inset-0 z-[65] bg-black/80 sm:backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full sm:max-w-md max-h-[90dvh] rounded-t-3xl sm:rounded-2xl bg-[#0c101b] border border-amber-400/55 flex flex-col overflow-hidden shadow-2xl unlock-enter">
        <div className="px-4 py-3 bg-gradient-to-r from-amber-500/15 via-emerald-500/10 to-transparent border-b border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-400/40 flex items-center justify-center text-xl shrink-0">
              {def.icon}
            </span>
            <div className="min-w-0">
              <div className="text-[11px] font-bold text-amber-300">
                {tr(lang, `Открыто | ${def.ruBadge}`, `Unlocked | ${def.enBadge}`)}
              </div>
              <div className="font-extrabold text-base text-white truncate">
                {tr(lang, def.ruName, def.enName)}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onDismiss('skip')}
            aria-label="Close"
            className="w-9 h-9 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3.5 sm:p-4 space-y-3 overflow-y-auto custom-scroll">
          <p className="text-xs sm:text-[13px] text-slate-100 leading-relaxed font-medium">
            {tr(lang, def.ruSummary, def.enSummary)}
          </p>

          <div className="space-y-1.5">
            {steps.map((line, idx) => (
              <div
                key={idx}
                className="rounded-xl bg-[#070a12] border border-slate-800/90 px-3 py-2 flex items-start gap-2.5"
              >
                <span className="w-5 h-5 rounded-md bg-emerald-500/15 border border-emerald-400/35 text-emerald-300 text-[11px] font-extrabold font-mono-num flex items-center justify-center shrink-0 mt-0.5">
                  {idx + 1}
                </span>
                <p className="text-xs text-slate-200 leading-snug">{line}</p>
              </div>
            ))}
          </div>

          <div className="rounded-xl bg-amber-950/25 border border-amber-500/35 px-3 py-2 text-xs text-amber-100/90 leading-snug">
            <span className="font-bold text-amber-300 mr-1">{tr(lang, 'Дальше:', 'Next:')}</span>
            {tr(lang, def.ruTip, def.enTip)}
          </div>

          <div className="space-y-2 pt-0.5">
            <button
              type="button"
              onClick={() => onDismiss('tour')}
              className="w-full min-h-[44px] px-4 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 hover:to-teal-300 text-slate-950 text-xs font-black flex items-center justify-center gap-1.5 shadow-[0_8px_22px_rgba(16,185,129,0.28)] transition active:scale-[0.98]"
            >
              <GraduationCap className="w-4 h-4 shrink-0" />
              <span>
                {hasInteractiveChart
                  ? tr(lang, 'Пройти практику на графике', 'Practice on Mini-Chart + Guide')
                  : tr(lang, 'Пройти быстрое обучение', 'Start Interactive Guide')}
              </span>
            </button>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onDismiss('skip')}
                className="min-h-[42px] px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-bold transition"
              >
                {tr(lang, 'Позже', 'Later')}
              </button>
              <button
                type="button"
                onClick={() => onDismiss('open')}
                className="min-h-[42px] px-3 rounded-xl bg-sky-600/25 hover:bg-sky-600/35 border border-sky-400/50 text-sky-100 text-xs font-bold transition active:scale-[0.98]"
              >
                {tr(lang, def.ruCta, def.enCta)} →
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export const CHEAT_SHEET_META: Record<
  TourContextId,
  { icon: string; ruTitle: string; enTitle: string }
> = {
  home: { icon: '🏠', ruTitle: 'Дом и социальная лестница', enTitle: 'Home & Social Ladder' },
  'market:spot': { icon: '📈', ruTitle: 'Рынок | Спот', enTitle: 'Market | Spot' },
  'market:limit': { icon: '🎯', ruTitle: 'Рынок | Лимитные ордера', enTitle: 'Market | Limit Orders' },
  'market:futures': { icon: '⚡', ruTitle: 'Рынок | Фьючерсы', enTitle: 'Market | Futures' },
  'market:options': { icon: '⏱️', ruTitle: 'Рынок | Опционы', enTitle: 'Market | Options' },
  'market:staking': { icon: '🪙', ruTitle: 'Биржа | Стейкинг', enTitle: 'Exchange | Staking' },
  'market:grid': { icon: '🤖', ruTitle: 'Биржа | Грид-бот', enTitle: 'Exchange | Grid Bot' },
  'market:listing': { icon: '🚀', ruTitle: 'Рынок | Листинг', enTitle: 'Market | Launchpad' },
  'market:p2p': { icon: '🤝', ruTitle: 'Рынок | P2P-обмен', enTitle: 'Market | P2P Desk' },
  'market:whales': { icon: '🐋', ruTitle: 'Биржа | Волна китов', enTitle: 'Exchange | Whale Waves' },
  'city:shop': { icon: '🛍️', ruTitle: 'Город | Магазин', enTitle: 'City | Shop' },
  'city:bank': { icon: '🏦', ruTitle: 'Город | Банк', enTitle: 'City | Bank' },
  'city:jobs': { icon: '🛵', ruTitle: 'Город | Подработки', enTitle: 'City | Side Jobs' },
  'social:top': { icon: '🏆', ruTitle: 'Топ | Рейтинг', enTitle: 'Top | Rankings' },
  'social:season': { icon: '⏳', ruTitle: 'Топ | Сезон', enTitle: 'Top | Season' },
  'social:medals': { icon: '🎖️', ruTitle: 'Топ | Медали', enTitle: 'Top | Medals' },
  clans: { icon: '🛡️', ruTitle: 'Кланы и турнир', enTitle: 'Clans & Tournament' },
  mafia: { icon: '🎭', ruTitle: 'Крипто-Мафия', enTitle: 'Crypto Mafia' },
  battleship: { icon: '⚓', ruTitle: 'Морской бой 1×1', enTitle: 'Battleship 1v1' },
  race: { icon: '🏎️', ruTitle: 'Крипто Гран-При', enTitle: 'Crypto Grand Prix' },
  donate: { icon: '⭐', ruTitle: 'Премиум магазин', enTitle: 'Premium Shop' },
  referral: { icon: '🎁', ruTitle: 'Рефералы', enTitle: 'Referrals' },
};

interface TabTourProps {
  state: GameState;
  contextId: TourContextId | null;
  onClose: () => void;
  onOpenFullHelp?: () => void;
}

export const TabTour: React.FC<TabTourProps> = ({ state, contextId, onClose, onOpenFullHelp }) => {
  if (!contextId) return null;
  const steps = CONTEXT_TOURS[contextId];
  if (!steps || steps.length === 0) return null;

  const t = I18N[state.lang];
  const meta = CHEAT_SHEET_META[contextId];

  return (
    <div
      onClick={(e) => e.target === e.currentTarget && onClose()}
      className="fixed inset-0 z-[60] bg-black/75 sm:backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <SwipeSheet
        onClose={onClose}
        className="w-full sm:max-w-md max-h-[82vh] rounded-t-3xl sm:rounded-2xl bg-[#0c101b] border border-sky-500/40 flex flex-col overflow-hidden shadow-2xl"
      >
        <div className="px-4 py-3 bg-[#070a12] border-b border-slate-800 flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-sky-500/15 border border-sky-400/35 flex items-center justify-center text-lg shrink-0">
              {meta.icon}
            </span>
            <div className="min-w-0">
              <div className="text-[11px] font-bold text-sky-300 leading-tight">{t.tourTitle}</div>
              <div className="font-extrabold text-sm text-white truncate">
                {tr(state.lang, meta.ruTitle, meta.enTitle)}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.tourDone}
            className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center shrink-0 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3.5 sm:p-4 space-y-2.5 overflow-y-auto custom-scroll">
          {steps.map((item, idx) => {
            const rawTitle = tr(state.lang, item.ruTitle, item.enTitle);
            const cleanTitle = rawTitle.replace(/^\d+\.\s*/, '');
            const body = tr(state.lang, item.ruBody, item.enBody);
            return (
              <div
                key={idx}
                className="rounded-xl bg-[#070a12] border border-slate-800/90 px-3 py-2.5 flex items-start gap-2.5"
              >
                <span className="w-5 h-5 rounded-md bg-sky-500/15 border border-sky-400/35 text-sky-300 text-[11px] font-extrabold font-mono-num flex items-center justify-center shrink-0 mt-0.5">
                  {idx + 1}
                </span>
                <div className="min-w-0 space-y-0.5">
                  <div className="text-xs font-bold text-slate-100 leading-snug">{cleanTitle}</div>
                  <p className="text-[11px] sm:text-xs text-slate-300 leading-relaxed">{body}</p>
                </div>
              </div>
            );
          })}

          <div className={`grid gap-2 pt-1 ${onOpenFullHelp ? 'grid-cols-2' : 'grid-cols-1'}`}>
            {onOpenFullHelp && (
              <button
                type="button"
                onClick={onOpenFullHelp}
                className="min-h-[42px] px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-sky-200 text-xs font-bold transition flex items-center justify-center gap-1.5"
              >
                <HelpCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{tr(state.lang, 'Все правила', 'All Rules')}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="min-h-[42px] px-4 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold transition active:scale-[0.98]"
            >
              {tr(state.lang, 'Понятно', 'Got it')}
            </button>
          </div>
        </div>
      </SwipeSheet>
    </div>
  );
};

interface WorkShiftOverlayProps {
  state: GameState;
  nowMs?: number;
  unreadDmCount?: number;
  onOpenChat: () => void;
}

export const WorkShiftOverlay: React.FC<WorkShiftOverlayProps> = ({
  state,
  nowMs: propNowMs,
  unreadDmCount = 0,
  onOpenChat,
}) => {
  const activeJob = state.activeSideJob;
  const [smoothNowMs, setSmoothNowMs] = useState(() => propNowMs ?? Date.now());

  useEffect(() => {
    if (propNowMs !== undefined) setSmoothNowMs(propNowMs);
  }, [propNowMs]);

  useEffect(() => {
    if (!activeJob) return;
    setSmoothNowMs(Date.now());
    const id = window.setInterval(() => setSmoothNowMs(Date.now()), 300);
    return () => window.clearInterval(id);
  }, [activeJob]);

  if (!activeJob) return null;

  const totalMs = Math.max(1000, activeJob.endsAtMs - activeJob.startedAtMs);
  const remainingMs = Math.max(0, activeJob.endsAtMs - smoothNowMs);
  const leftSec = Math.max(0, Math.ceil(remainingMs / 1000));
  const progress = Math.max(0, Math.min(1, 1 - remainingMs / totalMs));
  const jobMeta = SIDE_JOB_META[activeJob.job];
  const jobLabel = jobMeta
    ? tr(state.lang, jobMeta.ruShiftLabel, jobMeta.enShiftLabel)
    : tr(state.lang, 'Смена', 'Work shift');
  const hasUnread =
    state.unreadChat || (hasClan(state) && state.unreadClanChat) || unreadDmCount > 0;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/85 sm:backdrop-blur-md flex items-center justify-center p-4">
      <div className="w-full max-w-sm rounded-3xl bg-[#0c101b] border border-amber-400/40 p-6 text-center space-y-4 shadow-2xl">
        <div className="w-12 h-12 rounded-2xl bg-amber-500/15 border border-amber-400/35 text-amber-300 flex items-center justify-center mx-auto text-2xl">
          {jobMeta?.icon ?? '💼'}
        </div>

        <div className="space-y-1.5">
          <div className="font-extrabold text-base text-white flex items-center justify-center gap-1.5">
            <Briefcase className="w-4 h-4 text-amber-300 shrink-0" />
            <span>{jobLabel}</span>
          </div>
          <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-lg bg-[#070a12] border border-slate-800 text-[11px] text-slate-300">
            <span>⏸️ {tr(state.lang, 'Биржа на паузе', 'Market paused')}</span>
            <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
            <span>💬 {tr(state.lang, 'Чат открыт', 'Chat open')}</span>
          </div>
        </div>

        <div className="space-y-2">
          <div className="text-3xl font-extrabold text-amber-300 font-mono-num">{leftSec}s</div>
          <div className="h-2 rounded-full bg-slate-800/90 overflow-hidden">
            <div
              className="h-full w-full origin-left bg-gradient-to-r from-amber-400 to-emerald-400 transition-transform duration-100 ease-linear"
              style={{ transform: `scaleX(${Math.max(0.03, progress)})` }}
            />
          </div>
          <div className="text-xs text-emerald-300 font-bold font-mono-num flex items-center justify-center gap-2">
            <span>+{formatUsd(activeJob.payout, 0)}</span>
            <span className="text-rose-300 inline-flex items-center gap-0.5">
              <MentalIcon className="w-3.5 h-3.5 shrink-0" />
              <span>-{activeJob.stressGain}</span>
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenChat}
          className="relative w-full min-h-[44px] px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center justify-center gap-2 transition active:scale-[0.98]"
        >
          <MessageSquare className="w-4 h-4" />
          <span>{tr(state.lang, 'Открыть чат', 'Open Chat')}</span>
          {unreadDmCount > 0 ? (
            <span className="px-1.5 py-0.5 rounded-full bg-emerald-400 text-slate-950 text-[10px] font-extrabold font-mono-num leading-none shadow-[0_0_8px_rgba(52,211,153,0.75)]">
              {unreadDmCount > 9 ? '9+' : unreadDmCount}
            </span>
          ) : (
            hasUnread && <span className="w-2 h-2 rounded-full bg-emerald-300 shrink-0" />
          )}
        </button>
      </div>
    </div>
  );
};

interface SleepOverlayProps {
  state: GameState;
}

export const SleepOverlay: React.FC<SleepOverlayProps> = ({ state }) => {
  if (state.sleepSecLeft <= 0) return null;
  const sb = getShopBonuses(state);
  const focusGain = 45 + sb.sleepFocusBonus;
  const stressRelief = 25 + sb.sleepStressRelief;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/85 sm:backdrop-blur-md flex items-center justify-center p-4">
      <div className="w-full max-w-sm rounded-3xl bg-[#0c101b] border border-sky-400/40 p-6 text-center space-y-3 shadow-2xl">
        <div className="w-12 h-12 rounded-2xl bg-sky-500/15 border border-sky-400/35 text-sky-300 flex items-center justify-center mx-auto">
          <Moon className="w-6 h-6" />
        </div>
        <div className="font-extrabold text-base text-white">
          {tr(state.lang, 'Сон на районе...', 'Napping on the block...')}
        </div>
        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#070a12] border border-slate-800 text-[11px] text-slate-300">
          <Clock className="w-3 h-3 text-sky-300 shrink-0" />
          <span>{tr(state.lang, 'Рынок идёт в реальном времени', 'Market runs live')}</span>
        </div>
        <div className="text-3xl font-extrabold text-sky-300 font-mono-num">{state.sleepSecLeft}s</div>
        <div className="text-xs text-emerald-300 font-bold font-mono-num flex items-center justify-center gap-3">
          <span className="inline-flex items-center gap-1">
            <EnergyIcon className="w-3.5 h-3.5 shrink-0" />
            <span>+{focusGain}</span>
          </span>
          <span className="text-sky-300 inline-flex items-center gap-1">
            <MentalIcon className="w-3.5 h-3.5 shrink-0" />
            <span>+{stressRelief}</span>
          </span>
        </div>
      </div>
    </div>
  );
};

interface GameOverModalProps {
  state: GameState;
  coins: Coin[];
  onRestart: () => void;
  onShare: () => void;
}

export const GameOverModal: React.FC<GameOverModalProps> = ({ state, onRestart, onShare }) => {
  if (!state.gameOverReason) return null;
  const t = I18N[state.lang];
  const achCount = ACHIEVEMENTS.filter((a) => Boolean(state.upgrades[`ach_${a.id}`])).length;

  return (
    <div className="fixed inset-0 z-50 bg-black/85 sm:backdrop-blur-md flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl bg-[#0c101b] border border-rose-500/45 p-5 space-y-4 shadow-2xl text-center">
        <div className="w-12 h-12 rounded-2xl bg-rose-500/20 border border-rose-400/40 text-rose-300 flex items-center justify-center mx-auto">
          <Skull className="w-6 h-6" />
        </div>
        <div className="space-y-1">
          <h2 className="text-lg font-extrabold text-white">{t.bankruptcyTitle}</h2>
          <p className="text-xs text-slate-300 leading-relaxed">{t.bankruptcySub}</p>
        </div>
        <div className="grid grid-cols-2 gap-2 text-left font-mono-num">
          <div className="rounded-xl bg-[#070a12] border border-slate-800 p-2.5">
            <div className="text-[11px] text-slate-400">{t.dayLabel}</div>
            <div className="text-sm font-bold text-white">{state.day}</div>
          </div>
          <div className="rounded-xl bg-[#070a12] border border-slate-800 p-2.5">
            <div className="text-[11px] text-slate-400">
              {tr(state.lang, 'Пик капитала', 'Peak Net Worth')}
            </div>
            <div className="text-sm font-bold text-emerald-400">{formatUsd(state.peakNetWorth, 0)}</div>
          </div>
          <div className="rounded-xl bg-[#070a12] border border-slate-800 p-2.5">
            <div className="text-[11px] text-slate-400">{tr(state.lang, 'Сделок', 'Trades')}</div>
            <div className="text-sm font-bold text-white">{state.stats.tradesCount}</div>
          </div>
          <div className="rounded-xl bg-[#070a12] border border-slate-800 p-2.5">
            <div className="text-[11px] text-slate-400">{t.achTab}</div>
            <div className="text-sm font-bold text-amber-300">
              {achCount}/{ACHIEVEMENTS.length}
            </div>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={onShare}
            className="w-full min-h-[44px] rounded-xl bg-indigo-600/25 hover:bg-indigo-600/35 border border-indigo-400/45 text-indigo-100 text-xs font-bold flex items-center justify-center gap-1.5 transition"
          >
            <Share2 className="w-4 h-4" />
            <span>{t.shareBtn}</span>
          </button>
          <button
            type="button"
            onClick={onRestart}
            className="w-full min-h-[44px] rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition"
          >
            <RotateCcw className="w-4 h-4" />
            <span>{t.newRunBtn}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
