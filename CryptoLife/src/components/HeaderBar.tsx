import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  Compass,
  GraduationCap,
  MessageSquare,
  Moon,
} from 'lucide-react';
import { BANKRUPTCY_DEBT_LIMIT, HOUSING, I18N } from '../data/gameData';
import type { Coin, GameState } from '../types/game';
import {
  formatUsd,
  getCareerProgress,
  getCosmeticDef,
  getNetWorth,
  getPlayerSyndicateInfo,
  getSpotFeeRate,
  getStatusModifiers,
  getWeeklyUpkeep,
  hasClan,
} from '../utils/gameEngine';
import { hasVipActive } from '../core/donate';
import { AvatarDisplay } from './AvatarDisplay';

interface HeaderBarProps {
  state: GameState;
  coins: Coin[];
  playerName: string;
  tgActive: boolean;
  forceExpanded?: boolean;
  unreadDmCount?: number;
  focusRegenSecLeft?: number;
  stressReliefSecLeft?: number;
  futuresDrainSecLeft?: number;
  onOpenProfile: () => void;
  onOpenTour: () => void;
  onOpenChat: () => void;
  onSleep: () => void;
  onOpenRoadmap: () => void;
}

function formatCompactClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

export const HeaderBar: React.FC<HeaderBarProps> = ({
  state,
  coins,
  playerName,
  tgActive,
  forceExpanded = false,
  unreadDmCount = 0,
  focusRegenSecLeft = 0,
  stressReliefSecLeft = 0,
  futuresDrainSecLeft = 0,
  onOpenProfile,
  onOpenTour,
  onOpenChat,
  onSleep,
  onOpenRoadmap,
}) => {
  const t = I18N[state.lang];
  const [expanded, setExpanded] = useState(false);
  const [showDetails, setShowDetails] = useState(false);
  const [balFlash, setBalFlash] = useState<'up' | 'down' | null>(null);
  const prevBalanceRef = useRef(state.balance);
  const isExpanded = expanded || forceExpanded;

  useEffect(() => {
    const diff = state.balance - prevBalanceRef.current;
    prevBalanceRef.current = state.balance;
    if (Math.abs(diff) < 0.01) return;
    setBalFlash(diff > 0 ? 'up' : 'down');
    const id = window.setTimeout(() => setBalFlash(null), 420);
    return () => window.clearTimeout(id);
  }, [state.balance]);

  const m = getStatusModifiers(state);
  const spotFeePct = (getSpotFeeRate(state) * 100).toFixed(2);
  const mins = String(Math.floor(Math.max(0, state.daySecLeft) / 60)).padStart(2, '0');
  const secs = String(Math.max(0, state.daySecLeft) % 60).padStart(2, '0');
  const cosmetic = getCosmeticDef(state.equippedCosmeticId);
  const syndicate = getPlayerSyndicateInfo(state);
  const netWorth = getNetWorth(state, coins);
  const career = getCareerProgress(netWorth);
  const activeHome = HOUSING.find((h) => h.id === state.housingId) || HOUSING[0];
  const weeklyUpkeep = getWeeklyUpkeep(state);
  const careerLabel = state.lang === 'en' ? career.current.enTitle : career.current.ruTitle;
  const homeLabel = state.lang === 'en' ? activeHome.enName : activeHome.ruName;
  const careerNextLabel = career.next
    ? state.lang === 'en'
      ? career.next.enTitle
      : career.next.ruTitle
    : null;

  const focusVal = Math.max(0, Math.min(m.maxFocus, Math.round(state.focus)));
  const stressVal = Math.max(0, Math.min(m.maxStress, Math.round(state.stress)));
  const focusBarPct = m.maxFocus > 0 ? Math.min(100, Math.round((focusVal / m.maxFocus) * 100)) : 0;
  const stressBarPct = m.maxStress > 0 ? Math.min(100, Math.round((stressVal / m.maxStress) * 100)) : 0;
  const secSuffix = state.lang === 'en' ? 's' : 'с';
  const displayFocusRegenSec = focusVal < m.maxFocus ? (focusRegenSecLeft > 0 ? focusRegenSecLeft : 120) : 0;
  const displayStressReliefSec = stressVal > 0 ? (stressReliefSecLeft > 0 ? stressReliefSecLeft : 180) : 0;
  const displayFuturesDrainSec = state.futuresPos ? (futuresDrainSecLeft > 0 ? futuresDrainSecLeft : 20) : 0;

  const focusBarClass =
    m.focusTier === 'burnout'
      ? 'bg-rose-500'
      : m.focusTier === 'drained'
        ? 'bg-orange-400'
        : m.focusTier === 'tired'
          ? 'bg-amber-400'
          : 'bg-emerald-400';

  const stressBarClass =
    m.stressTier === 'tilt'
      ? 'bg-rose-500'
      : m.stressTier === 'panicked'
        ? 'bg-orange-400'
        : m.stressTier === 'tense'
          ? 'bg-amber-400'
          : 'bg-sky-400';

  const focusTierLabel =
    m.focusTier === 'burnout'
      ? state.lang === 'en'
        ? 'Burnout'
        : 'Выгорание'
      : m.focusTier === 'drained'
        ? state.lang === 'en'
          ? 'Drained'
          : 'Истощение'
        : m.focusTier === 'tired'
          ? state.lang === 'en'
            ? 'Tired'
            : 'Усталость'
          : null;

  const stressTierLabel =
    m.stressTier === 'tilt'
      ? state.lang === 'en'
        ? 'Tilt'
        : 'Тильт'
      : m.stressTier === 'panicked'
        ? state.lang === 'en'
          ? 'Panicked'
          : 'Паника'
        : m.stressTier === 'tense'
          ? state.lang === 'en'
            ? 'Tense'
            : 'Напряжён'
          : null;

  const jobMultTone =
    m.jobMult > 1 ? 'text-emerald-400' : m.jobMult < 1 ? 'text-rose-400' : 'text-slate-200';

  const hasWarningState =
    m.severeStress || m.exhaustedFocus || state.debt >= BANKRUPTCY_DEBT_LIMIT * 0.65;
  const hasCautionState = !hasWarningState && (m.highStress || m.lowFocus || m.isTense || state.debt > 0);
  const toggleLabel = isExpanded
    ? state.lang === 'en'
      ? 'Collapse header stats'
      : 'Свернуть верхнюю панель'
    : state.lang === 'en'
      ? 'Expand header stats'
      : 'Развернуть верхнюю панель';

  return (
    <div className="sticky top-0 z-30 -mx-2.5 px-2.5 sm:-mx-4 sm:px-4 pt-2 sm:pt-3 pb-1 -mt-2 sm:-mt-3 bg-gradient-to-b from-[#070910] via-[#070910]/95 to-transparent">
      <header className="rounded-2xl bg-[#0c101b]/95 backdrop-blur-md border border-slate-800/90 p-2 sm:p-3 space-y-2 shadow-[0_8px_24px_rgba(0,0,0,0.45)]">
      {/* Row 1: Character + day/time + quick actions + expand toggle */}
      <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
        <button
          type="button"
          onClick={onOpenProfile}
          title={state.lang === 'en' ? 'Player profile' : 'Профиль игрока'}
          aria-label={state.lang === 'en' ? 'Player profile' : 'Профиль игрока'}
          className={`relative w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-slate-900 border overflow-hidden flex items-center justify-center shrink-0 hover:border-amber-400/60 active:scale-95 transition ${cosmetic.ringClass}`}
        >
          <AvatarDisplay avatar={state.avatar} emojiClassName="text-xl" alt={playerName} />
        </button>

        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={isExpanded}
          title={toggleLabel}
          className="min-w-0 flex-1 text-left rounded-lg py-0.5 px-1 -mx-1 hover:bg-slate-800/40 active:bg-slate-800/60 transition"
        >
          <div className="flex items-center gap-1 min-w-0">
            <span className="font-bold text-xs sm:text-sm tracking-tight text-white truncate">
              {playerName}
            </span>
            {hasVipActive(state) && (
              <span
                className="text-[11px] font-bold text-amber-300 shrink-0"
                title={state.lang === 'en' ? 'VIP Comfort active' : 'VIP-комфорт активен'}
              >
                ★
              </span>
            )}
            {syndicate.tag && (
              <span className={`text-[10px] sm:text-[11px] font-bold font-mono-num shrink-0 ${cosmetic.accentTextClass}`}>
                [{syndicate.tag}]
              </span>
            )}
            {tgActive && <span className="hidden sm:inline text-[11px] font-medium text-sky-400 shrink-0">· TMA</span>}
          </div>
          <div className="flex items-center gap-1 text-[11px] text-slate-400 whitespace-nowrap">
            <span className="font-mono-num shrink-0">
              {t.dayLabel} <strong className="text-slate-100">{state.day}</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span className="text-amber-300 font-bold font-mono-num shrink-0">
              {mins}:{secs}
            </span>
            <span aria-hidden="true" className="hidden sm:inline">·</span>
            <span className="truncate text-slate-300 hidden sm:inline">
              {activeHome.icon} {homeLabel}
            </span>
          </div>
        </button>

        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          <button
            type="button"
            data-tour="header-tour"
            onClick={onOpenTour}
            title={t.tourBtn}
            aria-label={t.tourBtn}
            className="h-8 w-8 sm:h-9 sm:w-auto sm:px-2.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/35 text-xs font-bold text-emerald-200 flex items-center justify-center gap-1.5 shrink-0 transition active:scale-95 whitespace-nowrap"
          >
            <GraduationCap className="w-4 h-4 shrink-0" />
            <span className="hidden sm:inline">{t.tourBtn}</span>
          </button>

          <button
            type="button"
            onClick={onOpenChat}
            title={t.chatTitle}
            aria-label={t.chatTitle}
            className={`relative h-8 w-8 sm:h-9 sm:w-auto sm:px-2.5 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 shrink-0 transition active:scale-95 whitespace-nowrap ${
              unreadDmCount > 0
                ? 'bg-emerald-500/18 hover:bg-emerald-500/28 border-emerald-400/65 text-emerald-200 shadow-[0_0_12px_rgba(52,211,153,0.28)]'
                : 'bg-indigo-500/15 hover:bg-indigo-500/25 border-indigo-400/35 text-indigo-200'
            }`}
          >
            <MessageSquare className="w-4 h-4 shrink-0" />
            <span className="hidden sm:inline">{state.lang === 'en' ? 'Chat' : 'Чат'}</span>
            {unreadDmCount > 0 ? (
              <span
                className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-emerald-400 text-slate-950 text-[10px] font-extrabold font-mono-num flex items-center justify-center leading-none shadow-[0_0_8px_rgba(52,211,153,0.85)] animate-pulse"
                aria-label={state.lang === 'en' ? 'Unread direct messages' : 'Непрочитанные личные сообщения'}
              >
                {unreadDmCount > 9 ? '9+' : unreadDmCount}
              </span>
            ) : (
              (state.unreadChat || (hasClan(state) && state.unreadClanChat)) && (
                <span
                  className="absolute top-1 right-1 sm:top-1.5 sm:right-1.5 w-2 h-2 rounded-full bg-emerald-400"
                  aria-label={state.lang === 'en' ? 'Unread messages' : 'Новые сообщения'}
                />
              )
            )}
          </button>

          <button
            type="button"
            onClick={onSleep}
            disabled={state.sleepSecLeft > 0 || state.sleptToday || Boolean(state.activeSideJob)}
            title={
              state.activeSideJob
                ? state.lang === 'en'
                  ? 'Finish your shift first'
                  : 'Сначала доработай смену'
                : state.sleepSecLeft > 0
                  ? t.sleepSleepingLabel
                  : state.sleptToday
                    ? t.sleepDoneLabel
                    : t.sleepAction
            }
            aria-label={t.sleepAction}
            className="h-8 px-2 sm:h-9 sm:px-2.5 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/35 text-[11px] sm:text-xs font-bold text-sky-200 flex items-center justify-center gap-1 shrink-0 transition active:scale-95 disabled:opacity-45 whitespace-nowrap"
          >
            <Moon className="w-3.5 h-3.5 shrink-0" />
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

          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            aria-expanded={isExpanded}
            aria-label={toggleLabel}
            title={toggleLabel}
            className={`h-8 w-8 sm:h-9 sm:w-9 rounded-xl border flex items-center justify-center shrink-0 transition active:scale-95 ${
              !isExpanded && hasWarningState
                ? 'bg-rose-500/15 border-rose-400/45 text-rose-300 hover:bg-rose-500/25'
                : !isExpanded && hasCautionState
                  ? 'bg-amber-500/15 border-amber-400/40 text-amber-300 hover:bg-amber-500/25'
                  : 'bg-slate-900/90 border-slate-700/80 text-slate-300 hover:bg-slate-800 hover:text-white'
            }`}
          >
            <ChevronDown
              className={`w-4 h-4 transition-transform duration-200 ${isExpanded ? 'rotate-180' : ''}`}
            />
          </button>
        </div>
      </div>

      {/* Row 2: Always-visible Balance, Energy (Focus) & Stress with recovery/drain timers */}
      <div
        data-tour="header-stats"
        className="grid grid-cols-3 divide-x divide-slate-800/70 rounded-xl bg-[#070a12] border border-slate-800/80 overflow-hidden"
      >
        <div className="px-2 sm:px-2.5 py-1.5 min-w-0 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[10px] leading-tight text-slate-400 truncate">{t.statBalance}</span>
            <span className="text-[9px] font-mono-num text-slate-500 shrink-0">
              {state.rentDaysLeft}
              {state.lang === 'en' ? 'd' : 'д'}
            </span>
          </div>
          <div
            className={`text-xs sm:text-sm font-extrabold leading-tight truncate font-mono-num transition-colors ${
              balFlash === 'up'
                ? 'text-emerald-300 stat-pop'
                : balFlash === 'down'
                  ? 'text-rose-300 stat-pop'
                  : 'text-emerald-400'
            }`}
          >
            {formatUsd(state.balance)}
          </div>
        </div>

        <div className="px-2 sm:px-2.5 py-1.5 min-w-0 space-y-1">
          <div className="flex items-center justify-between gap-1 text-[10px] leading-tight">
            <span className="text-slate-400 truncate">
              ⚡ {focusTierLabel || t.statFocus}
            </span>
            <span
              className={`font-bold font-mono-num shrink-0 ${
                m.focusTier === 'burnout'
                  ? 'text-rose-400'
                  : m.focusTier === 'drained'
                    ? 'text-orange-300'
                    : m.focusTier === 'tired'
                      ? 'text-amber-300'
                      : 'text-emerald-300'
              }`}
            >
              {focusVal}/{m.maxFocus}
            </span>
          </div>
          <div className="h-1.5 rounded-full bg-slate-800/90 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-300 ${focusBarClass}`}
              style={{ width: `${focusBarPct}%` }}
            />
          </div>
          <div className="flex items-center justify-between gap-1 text-[9px] leading-none font-mono-num whitespace-nowrap pt-0.5">
            <span
              className={displayFocusRegenSec > 0 ? 'text-emerald-400/90' : 'text-slate-500'}
              title={state.lang === 'en' ? '+1⚡ every 2 min' : '+1⚡ каждые 2 мин'}
            >
              {displayFocusRegenSec > 0
                ? `+1/${formatCompactClock(displayFocusRegenSec)}`
                : state.lang === 'en'
                  ? 'Full'
                  : 'Макс'}
            </span>
            {displayFuturesDrainSec > 0 && (
              <span
                className="text-rose-400 font-bold"
                title={state.lang === 'en' ? 'Open futures: -5⚡ every 20s' : 'Открытый фьючерс: -5⚡ каждые 20с'}
              >
                -5/{displayFuturesDrainSec}{secSuffix}
              </span>
            )}
          </div>
        </div>

        <div className="px-2 sm:px-2.5 py-1.5 min-w-0 space-y-1">
          <div className="flex items-center justify-between gap-1 text-[10px] leading-tight">
            <span className="text-slate-400 truncate">
              🧠 {stressTierLabel || t.statStress}
            </span>
            <span
              className={`font-bold font-mono-num shrink-0 ${
                m.stressTier === 'tilt'
                  ? 'text-rose-400'
                  : m.stressTier === 'panicked'
                    ? 'text-orange-300'
                    : m.stressTier === 'tense'
                      ? 'text-amber-300'
                      : 'text-sky-300'
              }`}
            >
              {stressVal}/{m.maxStress}
            </span>
          </div>
          <div className="h-1.5 rounded-full bg-slate-800/90 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-300 ${stressBarClass}`}
              style={{ width: `${stressBarPct}%` }}
            />
          </div>
          <div className="flex items-center justify-between gap-1 text-[9px] leading-none font-mono-num whitespace-nowrap pt-0.5">
            <span
              className={displayStressReliefSec > 0 ? 'text-sky-400/90' : 'text-slate-500'}
              title={state.lang === 'en' ? '-1🧠 every 3 min' : '-1🧠 каждые 3 мин'}
            >
              {displayStressReliefSec > 0
                ? `-1/${formatCompactClock(displayStressReliefSec)}`
                : state.lang === 'en'
                  ? 'Calm'
                  : 'Норма'}
            </span>
            {displayFuturesDrainSec > 0 && (
              <span
                className="text-rose-400 font-bold"
                title={state.lang === 'en' ? 'Open futures: +3🧠 every 20s' : 'Открытый фьючерс: +3🧠 каждые 20с'}
              >
                +3/{displayFuturesDrainSec}{secSuffix}
              </span>
            )}
          </div>
        </div>
      </div>

      {isExpanded && (
        <div className="space-y-2 pt-0.5">

      {(focusTierLabel || stressTierLabel) && (
        <div className="rounded-xl bg-amber-950/20 border border-amber-500/25 px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-x-2.5 gap-y-1 text-[10px] text-amber-200 font-mono-num">
          <span className="font-bold text-amber-300">
            {[focusTierLabel && `⚡ ${focusTierLabel}`, stressTierLabel && `🧠 ${stressTierLabel}`]
              .filter(Boolean)
              .join(' · ')}
          </span>
          <span className="text-slate-300">
            {state.lang === 'en'
              ? `Fee ${spotFeePct}% · Slip +${(m.spotSlipRate * 100).toFixed(1)}% · Max x${m.maxLeverage}${m.extraFocusCost > 0 ? ` · +${m.extraFocusCost}⚡` : ''}`
              : `Ком. ${spotFeePct}% · Спред +${(m.spotSlipRate * 100).toFixed(1)}% · Макс x${m.maxLeverage}${m.extraFocusCost > 0 ? ` · +${m.extraFocusCost}⚡` : ''}`}
          </span>
        </div>
      )}

      {state.debt >= BANKRUPTCY_DEBT_LIMIT * 0.65 ? (
        <div className="rounded-xl bg-rose-950/35 border border-rose-500/40 px-2.5 py-1.5 flex items-center gap-1.5 text-[11px] text-rose-200">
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

      {/* Row 3: Character Career Rank & Roadmap Progress */}
      <div className="space-y-1">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onOpenRoadmap}
            title={t.roadmapTab}
            className="flex items-center gap-1.5 min-w-0 flex-1 text-left group hover:opacity-95 transition"
          >
            <span className="text-xs font-bold text-slate-100 truncate">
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
            aria-label={state.lang === 'en' ? 'Details' : 'Подробнее'}
            className="flex items-center justify-center p-1 text-slate-400 hover:text-slate-200 shrink-0 transition"
          >
            <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showDetails ? 'rotate-180' : ''}`} />
          </button>
        </div>

        {careerNextLabel && (
          <div className="h-1.5 rounded-full bg-slate-800/85 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-amber-400 to-emerald-400 transition-all duration-300"
              style={{ width: `${Math.max(4, career.progressPct)}%` }}
            />
          </div>
        )}
      </div>

      {showDetails && (
        <div className="rounded-xl bg-[#070a12] border border-slate-800/80 px-3 py-2 grid grid-cols-3 items-center gap-2 text-[11px] font-mono-num">
          <div className="min-w-0 text-left">
            <div className="text-slate-400 truncate">{t.rentShort}</div>
            <div className="font-bold text-sky-300 truncate">
              {state.rentDaysLeft}
              {state.lang === 'en' ? 'd' : 'д'} · -{formatUsd(weeklyUpkeep, 0)}
            </div>
          </div>
          <div className="min-w-0 text-center">
            <div className="text-slate-400 truncate">{t.housingTitle}</div>
            <div className="font-bold text-slate-200 truncate" title={homeLabel}>
              {activeHome.icon} {homeLabel}
            </div>
          </div>
          <div className="min-w-0 text-right">
            <div className="text-slate-400 truncate">{state.lang === 'en' ? 'Side jobs' : 'Подработки'}</div>
            <div className={`font-bold truncate ${jobMultTone}`}>
              x{m.jobMult.toFixed(2)}
            </div>
          </div>
        </div>
      )}
        </div>
      )}
    </header>
    </div>
  );
};
