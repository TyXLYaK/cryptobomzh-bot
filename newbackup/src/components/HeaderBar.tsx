import React, { useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  Compass,
  GraduationCap,
  Moon,
  Settings,
} from 'lucide-react';
import { BANKRUPTCY_DEBT_LIMIT, I18N } from '../data/gameData';
import type { Coin, GameState } from '../types/game';
import {
  formatUsd,
  getCareerProgress,
  getCosmeticDef,
  getNetWorth,
  getPlayerSyndicateInfo,
  getStatusModifiers,
  getWeeklyUpkeep,
} from '../utils/gameEngine';

interface HeaderBarProps {
  state: GameState;
  coins: Coin[];
  playerName: string;
  tgActive: boolean;
  onOpenProfile: () => void;
  onOpenTour: () => void;
  onSleep: () => void;
  onOpenRoadmap: () => void;
}

export const HeaderBar: React.FC<HeaderBarProps> = ({
  state,
  coins,
  playerName,
  tgActive,
  onOpenProfile,
  onOpenTour,
  onSleep,
  onOpenRoadmap,
}) => {
  const t = I18N[state.lang];
  const [showDetails, setShowDetails] = useState(false);
  const m = getStatusModifiers(state);
  const mins = String(Math.floor(Math.max(0, state.daySecLeft) / 60)).padStart(2, '0');
  const secs = String(Math.max(0, state.daySecLeft) % 60).padStart(2, '0');
  const cosmetic = getCosmeticDef(state.equippedCosmeticId);
  const syndicate = getPlayerSyndicateInfo(state);
  const career = getCareerProgress(getNetWorth(state, coins));
  const weeklyUpkeep = getWeeklyUpkeep(state);
  const careerLabel = state.lang === 'en' ? career.current.enTitle : career.current.ruTitle;
  const careerNextLabel = career.next
    ? state.lang === 'en'
      ? career.next.enTitle
      : career.next.ruTitle
    : null;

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
    <header className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-2 sm:p-2.5 space-y-1.5">
      {/* Row 1: profile + day/clock + Sleep button */}
      <div className="flex items-center gap-2 min-w-0">
        <button
          type="button"
          onClick={onOpenProfile}
          title={t.settingsTitle}
          aria-label={t.settingsTitle}
          className={`relative w-9 h-9 rounded-xl bg-slate-900 border flex items-center justify-center text-lg shrink-0 hover:border-amber-400/60 active:scale-95 transition ${cosmetic.ringClass}`}
        >
          {state.avatar}
          <span className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-slate-800 border border-slate-600 flex items-center justify-center text-slate-300">
            <Settings className="w-2 h-2" />
          </span>
        </button>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="font-bold text-xs sm:text-sm tracking-tight text-white truncate">
              {playerName}
            </span>
            <span className={`text-[10px] sm:text-[11px] font-bold font-mono-num shrink-0 ${cosmetic.accentTextClass}`}>
              [{syndicate.tag}]
            </span>
            {tgActive && <span className="hidden sm:inline text-[11px] font-medium text-sky-400 shrink-0">· TMA</span>}
          </div>
          <div className="flex items-center gap-1.5 text-[11px] text-slate-400 font-mono-num truncate">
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
          data-tour="header-tour"
          onClick={onOpenTour}
          title={t.tourBtn}
          aria-label={t.tourBtn}
          className="h-8 w-8 sm:w-auto sm:px-2.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/35 text-xs font-bold text-emerald-200 flex items-center justify-center gap-1.5 shrink-0 transition whitespace-nowrap"
        >
          <GraduationCap className="w-3.5 h-3.5 shrink-0" />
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
          aria-label={t.sleepAction}
          className="h-8 px-2.5 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/35 text-xs font-bold text-sky-200 flex items-center justify-center gap-1.5 shrink-0 transition disabled:opacity-45 whitespace-nowrap"
        >
          <Moon className="w-3.5 h-3.5" />
          <span className="font-mono-num">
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

      {/* Row 2: Clean 3-stat strip */}
      <div
        data-tour="header-stats"
        className="grid grid-cols-3 divide-x divide-slate-800/70 rounded-xl bg-[#070a12] border border-slate-800/80 overflow-hidden"
      >
        <div className="px-2.5 py-1 min-w-0">
          <div className="text-[10px] leading-tight text-slate-400 truncate">{t.statBalance}</div>
          <div className="text-xs sm:text-sm font-bold leading-tight text-emerald-400 truncate font-mono-num">
            {formatUsd(state.balance)}
          </div>
        </div>
        <div className="px-2.5 py-1 min-w-0">
          <div className="text-[10px] leading-tight text-slate-400 truncate">⚡ {t.statFocus}</div>
          <div className="text-xs sm:text-sm font-bold leading-tight text-amber-300 truncate font-mono-num">
            {Math.round(state.focus)}%
          </div>
        </div>
        <div className="px-2.5 py-1 min-w-0">
          <div className="text-[10px] leading-tight text-slate-400 truncate">🧠 {t.statStress}</div>
          <div className="text-xs sm:text-sm font-bold leading-tight text-fuchsia-300 truncate font-mono-num">
            {Math.round(state.stress)}%
          </div>
        </div>
      </div>

      {state.debt >= BANKRUPTCY_DEBT_LIMIT * 0.65 ? (
        <div className="rounded-xl bg-rose-950/35 border border-rose-500/40 px-2.5 py-1 flex items-center gap-1.5 text-[11px] text-rose-200">
          <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
          <span className="truncate">
            {state.lang === 'en'
              ? `Default risk: bankruptcy at $${BANKRUPTCY_DEBT_LIMIT}`
              : `Опасный долг: банкротство при $${BANKRUPTCY_DEBT_LIMIT}`}
          </span>
        </div>
      ) : (
        state.debt > 0 && (
          <div className="rounded-lg bg-rose-950/20 border border-rose-500/25 px-2.5 py-1 flex items-center gap-1.5 text-[11px] text-rose-200">
            <AlertTriangle className="w-3 h-3 text-rose-400 shrink-0" />
            <span className="truncate">
              {state.lang === 'en'
                ? `Debt ${formatUsd(state.debt, 0)} · grows 5%/day`
                : `Долг ${formatUsd(state.debt, 0)} · растёт 5%/день`}
            </span>
          </div>
        )
      )}

      {/* Row 3: Slim Goal (opens Roadmap) + Details Toggle */}
      <div className="flex items-center justify-between gap-2 pt-0.5">
        <button
          type="button"
          onClick={onOpenRoadmap}
          title={t.roadmapTab}
          className="flex items-center gap-1.5 min-w-0 flex-1 text-left group hover:opacity-90 transition"
        >
          <span
            className={`w-1.5 h-1.5 rounded-full shrink-0 ${statusDotClass}`}
            title={`${statusText}${m.jobMult !== 1 ? ` · x${m.jobMult.toFixed(2)}` : ''}`}
          />
          <span className="text-[11px] font-bold text-slate-200 truncate">
            {career.current.icon} {careerLabel}
          </span>
          {careerNextLabel ? (
            <span className="text-[11px] text-slate-400 truncate">
              → {career.next?.icon}{' '}
              <span className="font-mono-num font-bold text-emerald-300">{career.progressPct}%</span>
            </span>
          ) : (
            <span className="text-[11px] font-bold text-emerald-300 shrink-0">{t.goalMax}</span>
          )}
          <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-emerald-400/90 group-hover:text-emerald-300 shrink-0 ml-0.5">
            <Compass className="w-3 h-3" />
          </span>
        </button>
        <button
          type="button"
          onClick={() => setShowDetails((v) => !v)}
          aria-expanded={showDetails}
          className="flex items-center gap-1 text-[11px] font-bold text-slate-500 hover:text-slate-300 shrink-0 transition"
        >
          <span>{t.detailsToggle}</span>
          <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showDetails ? 'rotate-180' : ''}`} />
        </button>
      </div>

      {showDetails && (
        <div className="rounded-xl bg-[#070a12] border border-slate-800/80 px-3 py-2 grid grid-cols-3 gap-2 text-[11px] font-mono-num">
          <div className="min-w-0">
            <div className="text-slate-400 truncate">{t.rentShort}</div>
            <div className="font-bold text-sky-300 truncate">
              {state.rentDaysLeft}
              {state.lang === 'en' ? 'd' : 'д'}
            </div>
          </div>
          <div className="min-w-0">
            <div className="text-slate-400 truncate">{t.weeklyUpkeepLabel}</div>
            <div className="font-bold text-amber-300 truncate">-{formatUsd(weeklyUpkeep, 0)}</div>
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

      {careerNextLabel && (
        <div className="h-0.5 rounded-full bg-slate-800/80 overflow-hidden">
          <div
            className="h-full rounded-full bg-emerald-400/80 transition-all"
            style={{ width: `${career.progressPct}%` }}
          />
        </div>
      )}
    </header>
  );
};
