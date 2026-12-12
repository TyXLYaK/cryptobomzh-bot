import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  Compass,
  HelpCircle,
  Home,
  MessageSquare,
  Moon,
  Package,
} from 'lucide-react';
import { BANKRUPTCY_DEBT_LIMIT, HOUSING, I18N } from '../data/gameData';
import { getStageArt } from '../data/stageArt';
import {
  BOOST_VAULT_CAPS,
  getTotalVaultTicketsCount,
  hasAnyVaultItems,
  normalizeBoostVault,
} from '../core/boostVault';
import type { Coin, GameState } from '../types/game';
import {
  formatUsd,
  getCareerProgress,
  getCosmeticDef,
  getNetWorth,
  getPassiveRecoveryConfig,
  getPlayerSyndicateInfo,
  getSpotFeeRate,
  getStatusModifiers,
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
  hiddenOnMobile?: boolean;
  unreadDmCount?: number;
  starsBalance: number;
  focusRegenSecLeft?: number;
  stressReliefSecLeft?: number;
  futuresDrainSecLeft?: number;
  onOpenProfile: () => void;
  onOpenTour: () => void;
  onOpenChat: () => void;
  onOpenDonate: () => void;
  onSleep: () => void;
  onOpenRoadmap: () => void;
  onOpenHousingShop: () => void;
  onUseVaultEnergy?: () => void;
  onUseVaultAntistress?: () => void;
  onOpenBoostVault?: () => void;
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
  hiddenOnMobile = false,
  unreadDmCount = 0,
  starsBalance,
  focusRegenSecLeft = 0,
  stressReliefSecLeft = 0,
  futuresDrainSecLeft = 0,
  onOpenProfile,
  onOpenTour,
  onOpenChat,
  onOpenDonate,
  onSleep,
  onOpenRoadmap,
  onOpenHousingShop,
  onUseVaultEnergy,
  onUseVaultAntistress,
  onOpenBoostVault,
}) => {
  const t = I18N[state.lang];
  const en = state.lang === 'en';
  const [expanded, setExpanded] = useState(false);
  const [quickVaultOpen, setQuickVaultOpen] = useState(false);
  const [stageImgFailed, setStageImgFailed] = useState(false);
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

  const currentHomeIdx = Math.max(
    0,
    HOUSING.findIndex((h) => h.id === state.housingId)
  );
  const activeHome = HOUSING[currentHomeIdx] || HOUSING[0];
  const nextHome = currentHomeIdx < HOUSING.length - 1 ? HOUSING[currentHomeIdx + 1] : null;
  const stageArt = getStageArt(activeHome.id);

  const careerLabel = en ? career.current.enTitle : career.current.ruTitle;
  const homeLabel = en ? activeHome.enName : activeHome.ruName;
  const nextHomeLabel = nextHome ? (en ? nextHome.enName : nextHome.ruName) : null;
  const canMoveToNextHome = Boolean(nextHome && state.balance >= nextHome.price);
  const stagePct = nextHome
    ? Math.min(100, Math.max(4, Math.round((netWorth / nextHome.price) * 100)))
    : 100;

  const focusVal = Math.max(0, Math.min(m.maxFocus, Math.round(state.focus)));
  const stressVal = Math.max(0, Math.min(m.maxStress, Math.round(state.stress)));
  const vault = normalizeBoostVault(state.boostVault);
  const vaultTicketsCount = getTotalVaultTicketsCount(vault);
  const vaultHasItems = hasAnyVaultItems(vault);
  const quickEnergyStep = Math.min(
    BOOST_VAULT_CAPS.energyUseStep,
    Math.max(0, m.maxFocus - focusVal),
    vault.energyPool,
    Math.max(0, BOOST_VAULT_CAPS.dailyEnergyLimit - vault.dailyEnergyUsed)
  );
  const quickStressStep = Math.min(
    BOOST_VAULT_CAPS.antistressUseStep,
    stressVal,
    vault.antistressPool,
    Math.max(0, BOOST_VAULT_CAPS.dailyStressLimit - vault.dailyStressUsed)
  );
  const focusBarPct = m.maxFocus > 0 ? Math.min(100, Math.round((focusVal / m.maxFocus) * 100)) : 0;
  const stressBarPct = m.maxStress > 0 ? Math.min(100, Math.round((stressVal / m.maxStress) * 100)) : 0;
  const passiveRates = getPassiveRecoveryConfig(state);
  const secSuffix = en ? 's' : 'с';
  const displayFocusRegenSec =
    focusVal < m.maxFocus ? (focusRegenSecLeft > 0 ? focusRegenSecLeft : passiveRates.focusRegenSec) : 0;
  const displayStressReliefSec =
    stressVal > 0 ? (stressReliefSecLeft > 0 ? stressReliefSecLeft : passiveRates.stressReliefSec) : 0;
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
      ? en
        ? 'Burnout'
        : 'Выгорание'
      : m.focusTier === 'drained'
        ? en
          ? 'Drained'
          : 'Истощение'
        : m.focusTier === 'tired'
          ? en
            ? 'Tired'
            : 'Усталость'
          : null;

  const stressTierLabel =
    m.stressTier === 'tilt'
      ? en
        ? 'Tilt'
        : 'Тильт'
      : m.stressTier === 'panicked'
        ? en
          ? 'Panicked'
          : 'Паника'
        : m.stressTier === 'tense'
          ? en
            ? 'Tense'
            : 'Напряжён'
          : null;

  const hasWarningState =
    m.severeStress || m.exhaustedFocus || state.debt >= BANKRUPTCY_DEBT_LIMIT * 0.65;
  const hasCautionState = !hasWarningState && (m.highStress || m.lowFocus || m.isTense || state.debt > 0);
  const toggleLabel = isExpanded
    ? en
      ? 'Collapse header stats'
      : 'Свернуть верхнюю панель'
    : en
      ? 'Expand header stats'
      : 'Развернуть верхнюю панель';

  return (
    <div
      className={`${
        hiddenOnMobile ? 'hidden lg:block ' : ''
      }sticky top-0 z-30 -mx-2.5 px-2.5 sm:-mx-4 sm:px-4 pt-1 sm:pt-2 pb-2.5 -mt-1 sm:-mt-2 bg-gradient-to-b from-[#070910] via-[#070910]/95 to-transparent`}
    >
      <header className="relative rounded-2xl bg-gradient-to-b from-[#182544] via-[#121c33] to-[#0c1424] backdrop-blur-xl border border-sky-400/40 px-2.5 py-1.5 sm:p-2.5 space-y-1.5 shadow-[0_14px_38px_rgba(0,0,0,0.85),_0_0_24px_rgba(56,189,248,0.18)] ring-1 ring-sky-300/30 before:pointer-events-none before:absolute before:inset-x-3 before:top-0 before:h-[2px] before:rounded-t-2xl before:bg-gradient-to-r before:from-transparent before:via-sky-300/80 before:to-transparent">
        {/* Row 1: Character + day/time + quick actions + expand toggle */}
        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
          <button
            type="button"
            onClick={onOpenProfile}
            title={en ? 'Player profile' : 'Профиль игрока'}
            aria-label={en ? 'Player profile' : 'Профиль игрока'}
            className={`relative w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-slate-900 border border-slate-600/80 overflow-hidden flex items-center justify-center shrink-0 hover:border-amber-400/70 active:scale-95 transition shadow-sm ${cosmetic.ringClass}`}
          >
            <AvatarDisplay avatar={state.avatar} emojiClassName="text-lg" alt={playerName} />
          </button>

          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            aria-expanded={isExpanded}
            title={toggleLabel}
            className="min-w-0 flex-1 overflow-hidden text-left rounded-lg py-0.5 px-1 -mx-0.5 hover:bg-slate-800/40 active:bg-slate-800/60 transition"
          >
            <div className="flex items-center gap-1 min-w-0">
              <span className="font-bold text-xs sm:text-sm tracking-tight text-white truncate">
                {playerName}
              </span>
              {hasVipActive(state) && (
                <span
                  className="text-[11px] font-bold text-amber-300 shrink-0"
                  title={en ? 'VIP Comfort active' : 'VIP-комфорт активен'}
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
            <div className="flex items-center gap-1 min-w-0 overflow-hidden text-[10px] sm:text-[11px] text-slate-400 whitespace-nowrap leading-tight tabular-nums">
              <span className="font-mono-num shrink-0">
                {state.day >= 100 ? (
                  <>
                    <span className="sm:hidden">{en ? 'D' : 'Д'}</span>
                    <span className="hidden sm:inline">{t.dayLabel} </span>
                  </>
                ) : (
                  <span>{t.dayLabel} </span>
                )}
                <strong className="text-slate-100">{state.day}</strong>
              </span>
              <span aria-hidden="true" className="shrink-0">·</span>
              <span className="text-amber-300 font-bold font-mono-num shrink-0">
                {mins}:{secs}
              </span>
              <span aria-hidden="true" className="hidden sm:inline shrink-0">·</span>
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
              className="h-8 w-7 sm:w-auto sm:px-2.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/35 text-xs font-bold text-sky-200 flex items-center justify-center gap-1.5 shrink-0 transition active:scale-95 whitespace-nowrap"
            >
              <HelpCircle className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">{t.tourBtn}</span>
            </button>

            <button
              type="button"
              onClick={onOpenChat}
              title={t.chatTitle}
              aria-label={t.chatTitle}
              className={`relative h-8 px-2 sm:px-3 rounded-lg border text-xs font-bold flex items-center justify-center gap-1 sm:gap-1.5 shrink-0 transition active:scale-95 whitespace-nowrap ${
                unreadDmCount > 0
                  ? 'bg-emerald-500/18 hover:bg-emerald-500/28 border-emerald-400/65 text-emerald-200 shadow-[0_0_12px_rgba(52,211,153,0.28)]'
                  : 'bg-indigo-500/15 hover:bg-indigo-500/25 border-indigo-400/35 text-indigo-200'
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5 shrink-0" />
              <span className="text-[11px] sm:text-xs font-bold">{en ? 'Chat' : 'Чат'}</span>
              {unreadDmCount > 0 ? (
                <span
                  className="absolute -top-1 -right-1 min-w-[15px] h-3.5 px-1 rounded-full bg-emerald-400 text-slate-950 text-[9px] font-extrabold font-mono-num flex items-center justify-center leading-none shadow-[0_0_8px_rgba(52,211,153,0.85)] animate-pulse"
                  aria-label={en ? 'Unread direct messages' : 'Непрочитанные личные сообщения'}
                >
                  {unreadDmCount > 9 ? '9+' : unreadDmCount}
                </span>
              ) : (
                (state.unreadChat || (hasClan(state) && state.unreadClanChat)) && (
                  <span
                    className="absolute top-1 right-1 sm:top-1.5 sm:right-1.5 w-1.5 h-1.5 rounded-full bg-emerald-400"
                    aria-label={en ? 'Unread messages' : 'Новые сообщения'}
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
                  ? en
                    ? 'Finish your shift first'
                    : 'Сначала доработай смену'
                  : state.sleepSecLeft > 0
                    ? t.sleepSleepingLabel
                    : state.sleptToday
                      ? t.sleepDoneLabel
                      : t.sleepAction
              }
              aria-label={t.sleepAction}
              className={`h-8 px-1.5 sm:px-2.5 rounded-lg border text-[11px] font-bold flex items-center justify-center gap-1 shrink-0 transition active:scale-95 disabled:opacity-45 whitespace-nowrap ${
                state.sleepSecLeft > 0
                  ? 'bg-purple-600/30 border-purple-400/60 text-purple-200 shadow-[0_0_10px_rgba(168,85,247,0.35)] animate-pulse'
                  : state.sleptToday
                    ? 'bg-slate-800/40 border-slate-700/40 text-slate-400'
                    : 'bg-purple-500/20 hover:bg-purple-500/30 border-purple-400/45 text-purple-200 shadow-[0_0_8px_rgba(168,85,247,0.18)]'
              }`}
            >
              <Moon className={`w-3.5 h-3.5 shrink-0 ${state.sleptToday ? 'text-slate-400' : 'text-amber-300'}`} />
              <span className="font-mono-num">
                {state.sleepSecLeft > 0
                  ? `${state.sleepSecLeft}${secSuffix}`
                  : state.sleptToday
                    ? en
                      ? 'Done'
                      : 'Был'
                    : `10${secSuffix}`}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              aria-expanded={isExpanded}
              aria-label={toggleLabel}
              title={toggleLabel}
              className={`h-8 w-7 sm:w-8 rounded-lg border flex items-center justify-center shrink-0 transition active:scale-95 ${
                !isExpanded && hasWarningState
                  ? 'bg-rose-500/15 border-rose-400/45 text-rose-300 hover:bg-rose-500/25'
                  : !isExpanded && hasCautionState
                    ? 'bg-amber-500/15 border-amber-400/40 text-amber-300 hover:bg-amber-500/25'
                    : 'bg-slate-900/90 border-slate-700/80 text-slate-300 hover:bg-slate-800 hover:text-white'
              }`}
            >
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform duration-200 ${isExpanded ? 'rotate-180' : ''}`}
              />
            </button>
          </div>
        </div>

        {/* Row 2: Crisp 3-column Balance, Focus & Stress HUD strip */}
        <div
          data-tour="header-stats"
          className="grid grid-cols-3 divide-x divide-slate-800/90 rounded-xl bg-[#060a14]/95 border border-slate-700/60 shadow-[inset_0_1px_4px_rgba(0,0,0,0.6)] overflow-hidden"
        >
          {/* Column 1: Balance, Stars & Rent */}
          <div className="px-2 sm:px-2.5 py-1.5 min-w-0 flex flex-col justify-center gap-1">
            <div
              className={`text-xs sm:text-sm font-extrabold leading-none truncate font-mono-num transition-colors ${
                balFlash === 'up'
                  ? 'text-emerald-300 stat-pop'
                  : balFlash === 'down'
                    ? 'text-rose-300 stat-pop'
                    : 'text-emerald-400'
              }`}
              title={t.statBalance}
            >
              {formatUsd(state.balance)}
            </div>
            <div className="flex items-center justify-between gap-1 min-w-0">
              <button
                type="button"
                onClick={onOpenDonate}
                title={en ? 'Stars balance — open Shop & Ads' : 'Баланс звёзд — в Донат-магазин и рекламу'}
                aria-label={en ? `Stars balance ${starsBalance}, open Donate Shop` : `Баланс звёзд ${starsBalance}, открыть Донат-магазин`}
                className="inline-flex items-center gap-0.5 px-1.5 py-[3px] rounded-md bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/45 text-[10px] font-extrabold leading-none font-mono-num text-amber-200 whitespace-nowrap shrink-0 transition active:scale-95"
              >
                <span aria-hidden="true">⭐</span>
                <span>{starsBalance}</span>
              </button>
              <span
                className="text-[9.5px] sm:text-[10px] leading-none font-mono-num text-slate-400 whitespace-nowrap shrink-0"
                title={en ? 'Days until rent' : 'Дней до аренды'}
              >
                <span className="sm:hidden" aria-hidden="true">🏠</span>
                <span className="hidden sm:inline">{en ? 'Rent ' : 'Аренда '}</span>
                <strong className="font-bold text-slate-300">
                  {state.rentDaysLeft}
                  {en ? 'd' : 'д'}
                </strong>
              </span>
            </div>
          </div>

          {/* Column 2: Energy / Focus with aligned fraction & Quick Vault trigger */}
          <button
            type="button"
            onClick={() => setQuickVaultOpen((v) => !v)}
            aria-expanded={quickVaultOpen}
            title={
              vault.energyPool > 0
                ? en
                  ? `Energy · ${vault.energyPool}⚡ in Boost Vault (tap for quick use)`
                  : `Энергия · ${vault.energyPool}⚡ на складе бустов (нажми для быстрого доступа)`
                : focusTierLabel || t.statFocus
            }
            className={`px-2 sm:px-2.5 py-1.5 min-w-0 flex flex-col justify-center gap-1 text-left transition ${
              quickVaultOpen ? 'bg-emerald-500/10' : 'hover:bg-slate-800/35 active:bg-slate-800/55'
            }`}
          >
            <div className="flex items-center justify-between gap-1 leading-none w-full">
              <span className="inline-flex items-center gap-1 min-w-0">
                <span className="text-[11px] leading-none shrink-0" aria-hidden="true">
                  ⚡
                </span>
                <span
                  className={`inline-flex items-center font-mono-num text-[11px] sm:text-xs font-extrabold leading-none tabular-nums ${
                    m.focusTier === 'burnout'
                      ? 'text-rose-400'
                      : m.focusTier === 'drained'
                        ? 'text-orange-300'
                        : m.focusTier === 'tired'
                          ? 'text-amber-300'
                          : 'text-emerald-300'
                  }`}
                >
                  <span>{focusVal}</span>
                  <span className="px-[1px] text-slate-400/80 font-semibold">/</span>
                  <span className="text-slate-300/90 font-bold">{m.maxFocus}</span>
                </span>
              </span>
              {vault.energyPool > 0 ? (
                <span className="px-1 py-[1px] rounded bg-amber-400/20 border border-amber-400/40 text-[9px] font-mono-num font-extrabold text-amber-200 shrink-0 leading-none">
                  +{vault.energyPool}
                </span>
              ) : (
                displayFocusRegenSec === 0 &&
                displayFuturesDrainSec === 0 && (
                  <span className="text-[9px] font-mono-num font-bold text-emerald-400/80 shrink-0">
                    {en ? 'MAX' : 'МАКС'}
                  </span>
                )
              )}
            </div>

            <div className="h-1 w-full rounded-full bg-slate-800/90 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-300 ${focusBarClass}`}
                style={{ width: `${focusBarPct}%` }}
              />
            </div>

            <div className="flex items-center justify-between gap-1 text-[10px] leading-none font-mono-num min-h-[13px] w-full">
              {displayFuturesDrainSec > 0 ? (
                <>
                  <span className="px-1 py-[1px] rounded bg-rose-500/20 text-rose-200 font-extrabold shrink-0">
                    -5⚡
                  </span>
                  <span className="text-rose-300 font-bold shrink-0">
                    {displayFuturesDrainSec}{secSuffix}
                  </span>
                </>
              ) : displayFocusRegenSec > 0 ? (
                <>
                  <span className="px-1 py-[1px] rounded bg-emerald-500/20 text-emerald-200 font-extrabold shrink-0">
                    +{passiveRates.focusRegenAmount}⚡
                  </span>
                  <span className="text-emerald-300 font-bold shrink-0">
                    {formatCompactClock(displayFocusRegenSec)}
                  </span>
                </>
              ) : (
                <span className="text-[9px] text-slate-400 font-semibold">
                  {en ? 'Full' : 'Полная'}
                </span>
              )}
            </div>
          </button>

          {/* Column 3: Stress with aligned fraction & Quick Vault trigger */}
          <button
            type="button"
            onClick={() => setQuickVaultOpen((v) => !v)}
            aria-expanded={quickVaultOpen}
            title={
              vault.antistressPool > 0
                ? en
                  ? `Stress · -${vault.antistressPool}🧠 in Boost Vault (tap for quick use)`
                  : `Стресс · -${vault.antistressPool}🧠 на складе бустов (нажми для быстрого доступа)`
                : stressTierLabel || t.statStress
            }
            className={`px-2 sm:px-2.5 py-1.5 min-w-0 flex flex-col justify-center gap-1 text-left transition ${
              quickVaultOpen ? 'bg-sky-500/10' : 'hover:bg-slate-800/35 active:bg-slate-800/55'
            }`}
          >
            <div className="flex items-center justify-between gap-1 leading-none w-full">
              <span className="inline-flex items-center gap-1 min-w-0">
                <span className="text-[11px] leading-none shrink-0" aria-hidden="true">
                  🧠
                </span>
                <span
                  className={`inline-flex items-center font-mono-num text-[11px] sm:text-xs font-extrabold leading-none tabular-nums ${
                    m.stressTier === 'tilt'
                      ? 'text-rose-400'
                      : m.stressTier === 'panicked'
                        ? 'text-orange-300'
                        : m.stressTier === 'tense'
                          ? 'text-amber-300'
                          : 'text-sky-300'
                  }`}
                >
                  <span>{stressVal}</span>
                  <span className="px-[1px] text-slate-400/80 font-semibold">/</span>
                  <span className="text-slate-300/90 font-bold">{m.maxStress}</span>
                </span>
              </span>
              {vault.antistressPool > 0 ? (
                <span className="px-1 py-[1px] rounded bg-sky-400/20 border border-sky-400/40 text-[9px] font-mono-num font-extrabold text-sky-200 shrink-0 leading-none">
                  -{vault.antistressPool}
                </span>
              ) : (
                displayStressReliefSec === 0 &&
                displayFuturesDrainSec === 0 && (
                  <span className="text-[9px] font-mono-num font-bold text-sky-400/80 shrink-0">
                    {en ? 'OK' : 'ОК'}
                  </span>
                )
              )}
            </div>

            <div className="h-1 w-full rounded-full bg-slate-800/90 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-300 ${stressBarClass}`}
                style={{ width: `${stressBarPct}%` }}
              />
            </div>

            <div className="flex items-center justify-between gap-1 text-[10px] leading-none font-mono-num min-h-[13px] w-full">
              {displayFuturesDrainSec > 0 ? (
                <>
                  <span className="px-1 py-[1px] rounded bg-rose-500/20 text-rose-200 font-extrabold shrink-0">
                    +3🧠
                  </span>
                  <span className="text-rose-300 font-bold shrink-0">
                    {displayFuturesDrainSec}{secSuffix}
                  </span>
                </>
              ) : displayStressReliefSec > 0 ? (
                <>
                  <span className="px-1 py-[1px] rounded bg-sky-500/20 text-sky-200 font-extrabold shrink-0">
                    -{passiveRates.stressReliefAmount}🧠
                  </span>
                  <span className="text-sky-300 font-bold shrink-0">
                    {formatCompactClock(displayStressReliefSec)}
                  </span>
                </>
              ) : (
                <span className="text-[9px] text-slate-400 font-semibold">
                  {en ? 'Calm' : 'Норма'}
                </span>
              )}
            </div>
          </button>
        </div>

        {/* Compact Quick Boost Vault Strip (opens on ⚡ or 🧠 tap without leaving chart) */}
        {quickVaultOpen && (
          <div className="rounded-xl bg-[#070b16] border border-amber-400/35 px-2 py-1.5 flex items-center justify-between gap-1.5 text-[11px]">
            <div className="flex items-center gap-1.5 min-w-0 flex-1 overflow-x-auto no-scrollbar">
              <button
                type="button"
                onClick={() => onUseVaultEnergy?.()}
                disabled={quickEnergyStep <= 0}
                className="min-h-[32px] px-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:bg-slate-800/90 disabled:text-slate-400 text-slate-950 font-extrabold font-mono-num transition active:scale-95 shrink-0 whitespace-nowrap"
              >
                {quickEnergyStep > 0
                  ? `+${quickEnergyStep}⚡ (${vault.energyPool})`
                  : `⚡ ${vault.energyPool}/${BOOST_VAULT_CAPS.energyPool}`}
              </button>
              <button
                type="button"
                onClick={() => onUseVaultAntistress?.()}
                disabled={quickStressStep <= 0}
                className="min-h-[32px] px-2.5 rounded-lg bg-sky-400 hover:bg-sky-300 disabled:bg-slate-800/90 disabled:text-slate-400 text-slate-950 font-extrabold font-mono-num transition active:scale-95 shrink-0 whitespace-nowrap"
              >
                {quickStressStep > 0
                  ? `-${quickStressStep}🧠 (${vault.antistressPool})`
                  : `🧠 ${vault.antistressPool}/${BOOST_VAULT_CAPS.antistressPool}`}
              </button>
            </div>
            <button
              type="button"
              onClick={() => {
                setQuickVaultOpen(false);
                onOpenBoostVault?.();
              }}
              className="min-h-[32px] px-2.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/45 text-amber-200 font-bold flex items-center gap-1 transition active:scale-95 shrink-0 whitespace-nowrap"
            >
              <Package className="w-3.5 h-3.5 shrink-0" />
              <span>{en ? 'Vault' : 'Склад'}</span>
              {(vaultTicketsCount > 0 || !vaultHasItems) && vaultTicketsCount > 0 && (
                <span className="px-1 rounded bg-amber-400 text-slate-950 text-[9px] font-extrabold font-mono-num leading-tight">
                  {vaultTicketsCount}
                </span>
              )}
            </button>
          </div>
        )}

        {/* Expanded drawer: Active alerts + Life Stage Progress Card (moved from Market) */}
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
                  {en
                    ? `Fee ${spotFeePct}% · Slip +${(m.spotSlipRate * 100).toFixed(1)}% · Max x${m.maxLeverage}${m.extraFocusCost > 0 ? ` · +${m.extraFocusCost}⚡` : ''}`
                    : `Ком. ${spotFeePct}% · Спред +${(m.spotSlipRate * 100).toFixed(1)}% · Макс x${m.maxLeverage}${m.extraFocusCost > 0 ? ` · +${m.extraFocusCost}⚡` : ''}`}
                </span>
              </div>
            )}

            {state.debt >= BANKRUPTCY_DEBT_LIMIT * 0.65 ? (
              <div className="rounded-xl bg-rose-950/35 border border-rose-500/40 px-2.5 py-1.5 flex items-center gap-1.5 text-[11px] text-rose-200">
                <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                <span className="leading-snug">
                  {en
                    ? `Default risk: bankruptcy at $${BANKRUPTCY_DEBT_LIMIT}`
                    : `Опасный долг: банкротство при $${BANKRUPTCY_DEBT_LIMIT}`}
                </span>
              </div>
            ) : (
              state.debt > 0 && (
                <div className="rounded-lg bg-rose-950/20 border border-rose-500/25 px-2.5 py-1 flex items-center gap-1.5 text-[11px] text-rose-200">
                  <AlertTriangle className="w-3 h-3 text-rose-400 shrink-0" />
                  <span className="leading-snug">
                    {en
                      ? `Debt ${formatUsd(state.debt, 0)} · grows 5%/day`
                      : `Долг ${formatUsd(state.debt, 0)} · растёт 5%/день`}
                  </span>
                </div>
              )
            )}

            {/* Atmospheric Life Stage & Roadmap Card inside expandable header */}
            <div className="relative rounded-xl overflow-hidden border border-slate-800/90 bg-[#070a12]">
              <div className={`absolute inset-0 bg-gradient-to-r ${stageArt.fallbackBg}`} aria-hidden="true" />
              {!stageImgFailed && (
                <img
                  key={stageArt.src}
                  src={stageArt.src}
                  alt={homeLabel}
                  referrerPolicy="no-referrer"
                  onError={() => setStageImgFailed(true)}
                  className="absolute inset-0 w-full h-full object-cover object-center opacity-55 select-none"
                />
              )}
              <div
                className="absolute inset-0 bg-gradient-to-r from-[#070910]/95 via-[#070910]/82 to-[#070910]/55"
                aria-hidden="true"
              />

              <div className="relative z-10 px-3 py-2.5 flex items-center justify-between gap-2.5">
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-300 truncate">
                    <span className={`font-bold truncate ${stageArt.accentText}`}>{homeLabel}</span>
                    <span aria-hidden="true" className="text-slate-500">·</span>
                    <span className="truncate text-slate-300">{careerLabel}</span>
                  </div>
                  {nextHome ? (
                    <div className="space-y-1 max-w-[260px]">
                      <div className="flex items-center justify-between gap-2 text-[10px] font-mono-num text-slate-300">
                        <span className="truncate">
                          {en ? `To "${nextHomeLabel}"` : `До «${nextHomeLabel}»`}
                        </span>
                        <span className="font-bold text-emerald-300 shrink-0 tabular-nums">
                          {formatUsd(netWorth, 0)}/{formatUsd(nextHome.price, 0)}
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-slate-800/90 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-amber-400 to-emerald-400 transition-all duration-300"
                          style={{ width: `${stagePct}%` }}
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="text-[11px] font-mono-num text-amber-200 font-semibold">
                      {en ? 'Peak estate unlocked · Net Worth ' : 'Топ-жильё открыто · Капитал '}
                      <span className="text-emerald-300 font-bold">{formatUsd(netWorth, 0)}</span>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={canMoveToNextHome ? onOpenHousingShop : onOpenRoadmap}
                  className={`min-h-[38px] px-3 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 shrink-0 transition active:scale-[0.97] whitespace-nowrap ${
                    canMoveToNextHome
                      ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 shadow-md shadow-emerald-950/50'
                      : 'bg-[#070a12]/85 hover:bg-slate-800/90 border border-slate-700/80 text-slate-200'
                  }`}
                >
                  {canMoveToNextHome ? (
                    <>
                      <Home className="w-3.5 h-3.5 shrink-0" />
                      <span>{en ? 'Upgrade home' : 'Переехать'}</span>
                    </>
                  ) : (
                    <>
                      <Compass className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                      <span>{en ? 'Roadmap' : 'Путь'}</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}
      </header>
    </div>
  );
};
