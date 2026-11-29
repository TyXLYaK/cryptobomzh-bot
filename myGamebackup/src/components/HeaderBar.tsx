import React, { useState } from 'react';
import { AlertTriangle, ChevronDown, GraduationCap, Moon, Settings, Target, Wallet } from 'lucide-react';
import { BANKRUPTCY_DEBT_LIMIT, DAILY_TASKS, I18N } from '../data/gameData';
import type { Coin, GameState } from '../types/game';
import {
  canClaimStreakToday,
  formatUsd,
  getCareerProgress,
  getCosmeticDef,
  getNetWorth,
  getPlayerSyndicateInfo,
  getStatusModifiers,
} from '../utils/gameEngine';

interface HeaderBarProps {
  state: GameState;
  coins: Coin[];
  playerName: string;
  tgActive: boolean;
  nowMs: number;
  onOpenProfile: () => void;
  onOpenTour: () => void;
  onSleep: () => void;
  onToggleDaily: () => void;
  onOpenPortfolio: () => void;
}

export const HeaderBar: React.FC<HeaderBarProps> = ({
  state,
  coins,
  playerName,
  tgActive,
  nowMs,
  onOpenProfile,
  onOpenTour,
  onSleep,
  onToggleDaily,
  onOpenPortfolio,
}) => {
  const t = I18N[state.lang];
  const [showDetails, setShowDetails] = useState(false);
  const m = getStatusModifiers(state);
  const mins = String(Math.floor(Math.max(0, state.daySecLeft) / 60)).padStart(2, '0');
  const secs = String(Math.max(0, state.daySecLeft) % 60).padStart(2, '0');
  const cosmetic = getCosmeticDef(state.equippedCosmeticId);
  const syndicate = getPlayerSyndicateInfo(state);
  const career = getCareerProgress(getNetWorth(state, coins));
  const careerLabel = state.lang === 'en' ? career.current.enTitle : career.current.ruTitle;
  const careerNextLabel = career.next
    ? state.lang === 'en'
      ? career.next.enTitle
      : career.next.ruTitle
    : null;

  const readyTasksCount = DAILY_TASKS.filter(
    (task) => !state.claimedDailyTaskIds.includes(task.id) && state.dailyStats[task.statKey] >= task.target
  ).length;
  const streakAvailable = canClaimStreakToday(state);
  const readyTotalCount = readyTasksCount + (streakAvailable ? 1 : 0);

  let statusText = state.lang === 'en' ? 'Steady' : 'Норма';
  let statusTone = 'text-emerald-400';
  if (m.severeStress || m.exhaustedFocus) {
    statusText =
      state.lang === 'en'
        ? m.exhaustedFocus && m.severeStress
          ? 'Exhausted & stressed'
          : m.exhaustedFocus
            ? 'Low focus'
            : 'High stress'
        : m.exhaustedFocus && m.severeStress
          ? 'Истощён'
          : m.exhaustedFocus
            ? 'Низкий фокус'
            : 'Сильный стресс';
    statusTone = 'text-rose-400';
  } else if (m.highStress || m.lowFocus || m.jobMult !== 1) {
    statusText =
      state.lang === 'en'
        ? m.highStress
          ? 'Stressed'
          : m.lowFocus
            ? 'Tired'
            : 'Day mod'
        : m.highStress
          ? 'Стресс'
          : m.lowFocus
            ? 'Устал'
            : 'Мод дня';
    statusTone = 'text-amber-300';
  }

  const statusDotClass = statusTone.includes('rose')
    ? 'bg-rose-400'
    : statusTone.includes('amber')
      ? 'bg-amber-300'
      : 'bg-emerald-400';

  return (
    <header className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-2.5 space-y-2">
      {/* Row 1: profile trigger (menu/settings) + name & clock */}
      <div className="flex items-center gap-2.5 min-w-0">
        <button
          type="button"
          onClick={onOpenProfile}
          title={t.settingsTitle}
          aria-label={t.settingsTitle}
          className={`relative w-10 h-10 rounded-xl bg-slate-900 border flex items-center justify-center text-xl shrink-0 hover:border-amber-400/60 active:scale-95 transition ${cosmetic.ringClass}`}
        >
          {state.avatar}
          <span className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-slate-800 border border-slate-600 flex items-center justify-center text-slate-300">
            <Settings className="w-2.5 h-2.5" />
          </span>
        </button>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="font-bold text-sm tracking-tight text-white truncate">{playerName}</span>
            <span className={`text-[11px] font-bold font-mono-num shrink-0 ${cosmetic.accentTextClass}`}>
              [{syndicate.tag}]
            </span>
            {tgActive && <span className="text-[11px] font-medium text-sky-400 shrink-0">· TMA</span>}
          </div>
          <div className="flex items-center gap-1.5 text-[11px] text-slate-400 font-mono-num truncate mt-0.5">
            <span>
              {t.dayLabel} <strong className="text-slate-100">{state.day}</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span className="text-amber-300 font-bold">
              {mins}:{secs}
            </span>
          </div>
        </div>
        <button
          type="button"
          onClick={onOpenTour}
          title={t.tourBtn}
          aria-label={t.tourBtn}
          className="h-9 px-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-slate-200 flex items-center gap-1.5 shrink-0 transition whitespace-nowrap"
        >
          <GraduationCap className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">{t.tourBtn}</span>
        </button>
        <button
          type="button"
          onClick={onSleep}
          disabled={state.sleepSecLeft > 0 || state.sleptToday}
          title={
            state.sleepSecLeft > 0
              ? t.sleepSleepingLabel
              : state.sleptToday
                ? t.sleepDoneLabel
                : t.sleepAction
          }
          className="h-9 px-2.5 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/35 text-xs font-bold text-sky-200 flex items-center gap-1.5 shrink-0 transition disabled:opacity-45 whitespace-nowrap"
        >
          <Moon className="w-3.5 h-3.5" />
          <span className="hidden sm:inline font-mono-num">
            {state.sleepSecLeft > 0
              ? `${state.sleepSecLeft}s`
              : state.sleptToday
                ? state.lang === 'en'
                  ? 'Done'
                  : 'Был'
                : '10s'}
          </span>
        </button>
      </div>

      {/* Key stats: balance / focus / stress (the rest is under "Details") */}
      <div className="grid grid-cols-3 divide-x divide-slate-800/70 rounded-xl bg-[#070a12] border border-slate-800/80 overflow-hidden">
        <div className="px-2.5 py-1.5 min-w-0">
          <div className="text-[10px] leading-tight text-slate-400 truncate">{t.statBalance}</div>
          <div className="text-sm font-bold leading-tight text-emerald-400 truncate font-mono-num">
            {formatUsd(state.balance)}
          </div>
        </div>
        <div className="px-2.5 py-1.5 min-w-0">
          <div className="text-[10px] leading-tight text-slate-400 truncate">⚡ {t.statFocus}</div>
          <div className="text-sm font-bold leading-tight text-amber-300 truncate font-mono-num">
            {Math.round(state.focus)}%
          </div>
        </div>
        <div className="px-2.5 py-1.5 min-w-0">
          <div className="text-[10px] leading-tight text-slate-400 truncate">🧠 {t.statStress}</div>
          <div className="text-sm font-bold leading-tight text-fuchsia-300 truncate font-mono-num">
            {Math.round(state.stress)}%
          </div>
        </div>
      </div>

      {state.debt >= 1000 ? (
        <div className="rounded-xl bg-rose-950/35 border border-rose-500/40 px-3 py-1.5 flex items-center gap-2 text-xs text-rose-200">
          <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
          <span className="truncate">
            {state.lang === 'en'
              ? `Default risk: debt reaches bankruptcy at $${BANKRUPTCY_DEBT_LIMIT}`
              : `Опасный долг: банкротство наступит при $${BANKRUPTCY_DEBT_LIMIT}`}
          </span>
        </div>
      ) : (
        state.debt > 0 && (
          <div className="rounded-lg bg-rose-950/20 border border-rose-500/25 px-3 py-1 flex items-center gap-2 text-[11px] text-rose-200">
            <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
            <span className="truncate">
              {state.lang === 'en'
                ? `Debt ${formatUsd(state.debt, 0)} · grows 5%/day`
                : `Долг ${formatUsd(state.debt, 0)} · растёт 5%/день`}
            </span>
          </div>
        )
      )}

      <button
        type="button"
        onClick={() => setShowDetails((v) => !v)}
        aria-expanded={showDetails}
        className="w-full flex items-center justify-center gap-1 text-[11px] font-bold text-slate-500 hover:text-slate-300 transition"
      >
        <span>{t.detailsToggle}</span>
        <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showDetails ? 'rotate-180' : ''}`} />
      </button>

      {showDetails && (
        <div className="rounded-xl bg-[#070a12] border border-slate-800/80 px-3 py-2 grid grid-cols-2 gap-2 text-[11px] font-mono-num">
          <div className="min-w-0">
            <div className="text-slate-400 truncate">{t.rentShort}</div>
            <div className="font-bold text-sky-300 truncate">
              {state.rentDaysLeft}
              {state.lang === 'en' ? 'd' : 'д'}
            </div>
          </div>
          <div className="min-w-0">
            <div className="text-slate-400 truncate">{state.lang === 'en' ? 'Status' : 'Статус'}</div>
            <div className={`font-bold truncate ${statusTone}`}>
              {statusText}
              {m.jobMult !== 1 ? ` · x${m.jobMult.toFixed(2)}` : ''}
            </div>
          </div>
        </div>
      )}

      <div className="flex items-center justify-between gap-2 pt-0.5 border-t border-slate-800/70">
        <div className="flex items-center gap-1.5 min-w-0 flex-1">
          <span
            className={`w-1.5 h-1.5 rounded-full shrink-0 ${statusDotClass}`}
            title={`${statusText}${m.jobMult !== 1 ? ` · x${m.jobMult.toFixed(2)}` : ''}`}
          />
          <span className="text-[10px] uppercase tracking-wide text-slate-500 shrink-0">
            {t.goalLabel}
          </span>
          <span className="text-xs font-bold text-slate-100 truncate">
            {career.current.icon} {careerLabel}
          </span>
          {careerNextLabel ? (
            <>
              <span aria-hidden="true" className="text-slate-600 shrink-0">
                →
              </span>
              <span className="text-[11px] text-slate-300 truncate">
                {career.next?.icon} {careerNextLabel}
              </span>
              <span className="font-mono-num text-[11px] font-bold text-emerald-300 shrink-0">
                {career.progressPct}%
              </span>
            </>
          ) : (
            <span className="text-[11px] font-bold text-emerald-300 shrink-0">{t.goalMax}</span>
          )}
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onOpenPortfolio}
            className="lg:hidden h-8 px-2.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/35 text-xs font-bold text-emerald-200 flex items-center gap-1 transition whitespace-nowrap"
          >
            <Wallet className="w-3.5 h-3.5" />
            <span>{t.portfolioBtn}</span>
          </button>
          <button
            type="button"
            onClick={onToggleDaily}
            className="h-8 px-2.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/35 text-xs font-bold text-amber-200 flex items-center gap-1.5 transition whitespace-nowrap"
          >
            <Target className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{t.dailyTasksQuick}</span>
            <span className="font-mono-num text-amber-100">
              {readyTotalCount > 0
                ? `!${readyTotalCount}`
                : `${state.claimedDailyTaskIds.length}/${DAILY_TASKS.length}`}
            </span>
          </button>
        </div>
      </div>

      {careerNextLabel && (
        <div className="h-1 rounded-full bg-slate-800/80 overflow-hidden">
          <div
            className="h-full rounded-full bg-emerald-400/80 transition-all"
            style={{ width: `${career.progressPct}%` }}
          />
        </div>
      )}
    </header>
  );
};
