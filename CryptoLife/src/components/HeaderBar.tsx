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
  Pencil,
} from 'lucide-react';
import { BANKRUPTCY_DEBT_LIMIT, HOUSING, I18N } from '../data/gameData';
import { getStageArt } from '../data/stageArt';
import {
  BOOST_VAULT_CAPS,
  getTotalVaultTicketsCount,
  hasAnyVaultItems,
  normalizeBoostVault,
} from '../core/boostVault';
import { getFuturesDrainByLeverage } from '../core/balance';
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
import { useDaySecLeft, usePassiveRegenTimers } from '../utils/clockStore';
import { AvatarDisplay } from './AvatarDisplay';
import { EnergyIcon, MentalIcon, StarHudIcon } from './HudIcons';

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
  onOpenHelp?: () => void;
  onOpenTour: () => void;
  onOpenChat: () => void;
  onOpenDonate: () => void;
  onSleep: () => void;
  onOpenRoadmap: () => void;
  onOpenHousingShop: () => void;
  onOpenConsumablesShop?: () => void;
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

/** Tiny self-subscribed clock span so HeaderBar itself does not re-render every second. */
const HeaderDayClock: React.FC<{ fallbackSecLeft: number }> = React.memo(({ fallbackSecLeft }) => {
  const daySecLeft = useDaySecLeft(fallbackSecLeft);
  const mins = String(Math.floor(Math.max(0, daySecLeft) / 60)).padStart(2, '0');
  const secs = String(Math.max(0, daySecLeft) % 60).padStart(2, '0');
  return (
    <span className="text-amber-300 font-bold font-mono-num shrink-0">
      {mins}:{secs}
    </span>
  );
});

interface HeaderVitalTimerProps {
  kind: 'focus' | 'stress';
  compact?: boolean;
  isFull: boolean;
  hasFutures: boolean;
  futuresDrainAmount: number;
  regenAmount: number;
  regenFallbackSec: number;
  en: boolean;
}

/** Tiny self-subscribed regen/drain timer badge so HeaderBar stays idle between real stat changes. */
const HeaderVitalTimer: React.FC<HeaderVitalTimerProps> = React.memo(
  ({
    kind,
    compact = false,
    isFull,
    hasFutures,
    futuresDrainAmount,
    regenAmount,
    regenFallbackSec,
    en,
  }) => {
    const timers = usePassiveRegenTimers();
    const secSuffix = en ? 's' : 'с';
    const displayFuturesDrainSec = hasFutures
      ? timers.futuresDrainSecLeft > 0
        ? timers.futuresDrainSecLeft
        : 20
      : 0;
    const rawRegen = kind === 'focus' ? timers.focusRegenSecLeft : timers.stressReliefSecLeft;
    const displayRegenSec = !isFull ? (rawRegen > 0 ? rawRegen : regenFallbackSec) : 0;

    if (compact) {
      if (displayFuturesDrainSec > 0) {
        return (
          <span className="text-[9.5px] text-rose-300 font-semibold leading-none tabular-nums">
            -{futuresDrainAmount}·{displayFuturesDrainSec}
            {secSuffix}
          </span>
        );
      }
      if (displayRegenSec > 0) {
        return (
          <span
            className={`text-[9.5px] font-semibold leading-none tabular-nums ${
              kind === 'focus' ? 'text-emerald-400/85' : 'text-sky-400/85'
            }`}
          >
            +{regenAmount}·{formatCompactClock(displayRegenSec)}
          </span>
        );
      }
      return null;
    }

    const renderVitalIcon = () =>
      kind === 'focus' ? (
        <EnergyIcon className="w-3 h-3 shrink-0" />
      ) : (
        <MentalIcon className="w-3 h-3 shrink-0" />
      );
    if (displayFuturesDrainSec > 0) {
      return (
        <>
          <span className="inline-flex items-center gap-0.5 text-rose-300 font-bold shrink-0">
            <span>-{futuresDrainAmount}</span>
            {renderVitalIcon()}
          </span>
          <span className="text-rose-300/90 font-semibold shrink-0">
            {displayFuturesDrainSec}
            {secSuffix}
          </span>
        </>
      );
    }
    if (displayRegenSec > 0) {
      return (
        <>
          <span
            className={`inline-flex items-center gap-0.5 font-bold shrink-0 ${
              kind === 'focus' ? 'text-emerald-300' : 'text-sky-300'
            }`}
          >
            <span>+{regenAmount}</span>
            {renderVitalIcon()}
          </span>
          <span className="text-slate-400 font-semibold shrink-0">
            {formatCompactClock(displayRegenSec)}
          </span>
        </>
      );
    }
    return (
      <span className="text-[9.5px] sm:text-[10px] text-slate-400 font-medium">
        {en ? 'Full' : 'Полная'}
      </span>
    );
  }
);

const HeaderBarInner: React.FC<HeaderBarProps> = ({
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
  onOpenHelp,
  onOpenTour,
  onOpenChat,
  onOpenDonate,
  onSleep,
  onOpenRoadmap,
  onOpenHousingShop,
  onOpenConsumablesShop,
  onUseVaultEnergy,
  onUseVaultAntistress,
  onOpenBoostVault,
}) => {
  const t = I18N[state.lang];
  const en = state.lang === 'en';
  const [expanded, setExpanded] = useState(false);
  const [quickVaultOpen, setQuickVaultOpen] = useState(false);
  const [vaultInfoOpen, setVaultInfoOpen] = useState(false);
  const [scrolledCompact, setScrolledCompact] = useState(false);
  const [stageImgFailed, setStageImgFailed] = useState(false);
  const [balFlash, setBalFlash] = useState<'up' | 'down' | null>(null);
  const [balDelta, setBalDelta] = useState<number | null>(null);
  const prevBalanceRef = useRef(state.balance);
  const headerRef = useRef<HTMLElement | null>(null);
  const scrolledCompactRef = useRef(false);
  const isExpanded = expanded || forceExpanded;
  const isCompactHud = scrolledCompact && !hiddenOnMobile;

  scrolledCompactRef.current = scrolledCompact;

  useEffect(() => {
    if (typeof window === 'undefined') return;
    let rafId: number | null = null;
    const syncCompactFromScroll = () => {
      if (window.innerWidth >= 1024) {
        if (scrolledCompactRef.current) {
          scrolledCompactRef.current = false;
          setScrolledCompact(false);
        }
        return;
      }

      const y = Math.max(
        0,
        window.scrollY || document.documentElement.scrollTop || 0
      );
      const headerHeight = headerRef.current?.offsetHeight || 84;
      const showAt = Math.max(76, headerHeight - 8);
      const hideAt = Math.max(40, Math.round(showAt * 0.62));

      // Because the compact bar is a fixed GPU overlay and the main header stays
      // static in document flow on mobile, document height NEVER changes on scroll.
      if (!scrolledCompactRef.current) {
        if (y > showAt) {
          scrolledCompactRef.current = true;
          setScrolledCompact(true);
        }
      } else if (y < hideAt) {
        scrolledCompactRef.current = false;
        setScrolledCompact(false);
      }
    };
    const onScroll = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        syncCompactFromScroll();
      });
    };
    syncCompactFromScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const id = window.requestAnimationFrame(() => {
      const y = Math.max(
        0,
        window.scrollY || document.documentElement.scrollTop || 0
      );
      if (y < 48 && scrolledCompactRef.current) {
        scrolledCompactRef.current = false;
        setScrolledCompact(false);
      }
    });
    return () => window.cancelAnimationFrame(id);
  }, [state.activeTab, state.marketTradeTab, state.citySubtab, state.socialSubtab]);

  useEffect(() => {
    const diff = state.balance - prevBalanceRef.current;
    prevBalanceRef.current = state.balance;
    if (Math.abs(diff) < 0.01) return;
    setBalFlash(diff > 0 ? 'up' : 'down');
    const showDelta = Math.abs(diff) >= 1;
    if (showDelta) setBalDelta(diff);
    const id = window.setTimeout(() => setBalFlash(null), 520);
    const deltaId = showDelta
      ? window.setTimeout(() => setBalDelta(null), 950)
      : null;
    return () => {
      window.clearTimeout(id);
      if (deltaId !== null) window.clearTimeout(deltaId);
    };
  }, [state.balance]);

  const m = getStatusModifiers(state);
  const spotFeePct = (getSpotFeeRate(state) * 100).toFixed(2);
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
    Math.max(0, m.maxStress - stressVal),
    vault.antistressPool,
    Math.max(0, BOOST_VAULT_CAPS.dailyStressLimit - vault.dailyStressUsed)
  );
  const focusBarPct = m.maxFocus > 0 ? Math.min(100, Math.round((focusVal / m.maxFocus) * 100)) : 0;
  const stressBarPct = m.maxStress > 0 ? Math.min(100, Math.round((stressVal / m.maxStress) * 100)) : 0;
  const passiveRates = getPassiveRecoveryConfig(state);
  const activeFutDrain = getFuturesDrainByLeverage(state.futuresPos?.leverage);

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

  const showVitalsRow =
    state.activeTab === 'home' ||
    state.activeTab === 'market' ||
    state.activeTab === 'city';

  const renderQuickVaultStrip = () => (
    <div className="rounded-xl bg-[#070b16] border border-amber-400/35 px-2 py-1.5 space-y-1.5 text-[11px]">
      <div className="flex items-center justify-between gap-1.5">
        <div className="flex items-center gap-1.5 min-w-0 flex-1 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => onUseVaultEnergy?.()}
            disabled={quickEnergyStep <= 0}
            className="min-h-[34px] px-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:bg-slate-800/90 disabled:text-slate-400 text-slate-950 font-extrabold font-mono-num inline-flex items-center gap-1 transition active:scale-95 shrink-0 whitespace-nowrap"
          >
            <EnergyIcon className="w-3.5 h-3.5 shrink-0" />
            <span>
              {quickEnergyStep > 0
                ? `+${quickEnergyStep} (${vault.energyPool})`
                : `${vault.energyPool}/${BOOST_VAULT_CAPS.energyPool}`}
            </span>
          </button>
          <button
            type="button"
            onClick={() => onUseVaultAntistress?.()}
            disabled={quickStressStep <= 0}
            className="min-h-[34px] px-2.5 rounded-lg bg-sky-400 hover:bg-sky-300 disabled:bg-slate-800/90 disabled:text-slate-400 text-slate-950 font-extrabold font-mono-num inline-flex items-center gap-1 transition active:scale-95 shrink-0 whitespace-nowrap"
          >
            <MentalIcon className="w-3.5 h-3.5 shrink-0" />
            <span>
              {quickStressStep > 0
                ? `+${quickStressStep} (${vault.antistressPool})`
                : `${vault.antistressPool}/${BOOST_VAULT_CAPS.antistressPool}`}
            </span>
          </button>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setVaultInfoOpen((v) => !v)}
            aria-label={en ? 'About energy and calm' : 'Об энергии и спокойствии'}
            className={`min-h-[34px] w-8 rounded-lg border flex items-center justify-center transition active:scale-95 ${
              vaultInfoOpen
                ? 'bg-sky-500/20 border-sky-400/50 text-sky-200'
                : 'bg-slate-900 border-slate-700/80 text-slate-400 hover:text-slate-200'
            }`}
          >
            <HelpCircle className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              setQuickVaultOpen(false);
              onOpenBoostVault?.();
            }}
            className="min-h-[34px] px-2.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/45 text-amber-200 font-bold flex items-center gap-1 transition active:scale-95 shrink-0 whitespace-nowrap"
          >
            <Package className="w-3.5 h-3.5 shrink-0" />
            <span>{en ? 'Vault' : 'Склад'}</span>
            {(vaultTicketsCount > 0 || !vaultHasItems) && vaultTicketsCount > 0 && (
              <span className="px-1 rounded bg-amber-400 text-slate-950 text-[10px] font-extrabold font-mono-num leading-tight">
                {vaultTicketsCount}
              </span>
            )}
          </button>
        </div>
      </div>
      <div className={`pt-1.5 border-t border-slate-800/80 grid gap-1.5 ${onOpenConsumablesShop ? 'grid-cols-2' : 'grid-cols-1'}`}>
        {onOpenConsumablesShop && (
          <button
            type="button"
            onClick={() => {
              setQuickVaultOpen(false);
              onOpenConsumablesShop();
            }}
            className="min-h-[32px] px-2 rounded-lg bg-emerald-500/12 hover:bg-emerald-500/20 border border-emerald-400/35 text-emerald-200 font-bold flex items-center justify-center gap-1 transition active:scale-95 whitespace-nowrap"
          >
            <span>🍔</span>
            <span>{en ? 'Shop Recovery' : 'Магазин | Тонус'}</span>
          </button>
        )}
        <button
          type="button"
          disabled={state.sleptToday || state.sleepSecLeft > 0 || Boolean(state.activeSideJob)}
          onClick={() => {
            setQuickVaultOpen(false);
            onSleep();
          }}
          className="min-h-[32px] px-2 rounded-lg bg-sky-500/12 hover:bg-sky-500/20 disabled:bg-slate-900 disabled:text-slate-500 disabled:border-slate-800 border border-sky-400/35 text-sky-200 font-bold flex items-center justify-center gap-1 transition active:scale-95 whitespace-nowrap"
        >
          <Moon className="w-3.5 h-3.5 shrink-0" />
          <span className="inline-flex items-center gap-1">
            {state.sleepSecLeft > 0 ? (
              `${state.sleepSecLeft}${en ? 's' : 'с'}`
            ) : state.sleptToday ? (
              en ? 'Slept today' : 'Сон уже был'
            ) : (
              <>
                <span>{en ? 'Sleep' : 'Сон'}</span>
                <span className="inline-flex items-center gap-0.5 opacity-90">
                  (+<EnergyIcon className="w-3 h-3 shrink-0" />
                  +<MentalIcon className="w-3 h-3 shrink-0" />)
                </span>
              </>
            )}
          </span>
        </button>
      </div>
      {vaultInfoOpen && (
        <div className="pt-1.5 border-t border-slate-800/80 text-[11px] leading-snug text-slate-300 space-y-1">
          <div className="flex items-center gap-1 flex-wrap">
            <strong className="text-emerald-300 inline-flex items-center gap-1">
              <EnergyIcon className="w-3 h-3 shrink-0" />
              <span>{en ? 'Energy' : 'Энергия'}</span>
            </strong>
            <span>{en ? '— spent on trades (low = wider spread).' : '— тратится на сделки (низкая = выше спред).'}</span>
          </div>
          <div className="flex items-center gap-1 flex-wrap">
            <strong className="text-sky-300 inline-flex items-center gap-1">
              <MentalIcon className="w-3 h-3 shrink-0" />
              <span>{en ? 'Calm' : 'Спокойствие'}</span>
            </strong>
            <span>{en ? '— shields from tilt & extra fees.' : '— защита от тильта и доп. комиссий.'}</span>
          </div>
          <div className="text-slate-400">
            {vault.energyPool > 0 || vault.antistressPool > 0
              ? en
                ? 'Tap the buttons above to refill from your Boost Vault.'
                : 'Нажми кнопки выше, чтобы перелить запас со Склада бустов.'
              : en
                ? 'Recovers over time, via Sleep (10s), or with food in Shop.'
                : 'Восстанавливается со временем, сном (10с) или едой в Магазине.'}
          </div>
        </div>
      )}
    </div>
  );

  return (
    <>
      {/* Zero-layout-shift fixed compact mobile HUD overlay (GPU transform slide-in) */}
      {!hiddenOnMobile && (
        <div
          aria-hidden={!isCompactHud}
          className={`lg:hidden fixed top-0 inset-x-0 z-30 theme-header-bar bg-[#090d18] border-b border-sky-400/50 shadow-[0_8px_24px_rgba(0,0,0,0.86),_0_2px_12px_rgba(56,189,248,0.2)] safe-pt transition-[transform,opacity] duration-200 ease-out will-change-transform ${
            isCompactHud
              ? 'translate-y-0 opacity-100 pointer-events-auto'
              : '-translate-y-full opacity-0 pointer-events-none'
          }`}
        >
          <div className="max-w-6xl mx-auto px-2.5 py-1.5 space-y-1.5">
            <div className="flex items-center justify-between gap-2 min-h-[38px]">
              <button
                type="button"
                tabIndex={isCompactHud ? 0 : -1}
                onClick={onOpenProfile}
                aria-label={en ? 'Player profile' : 'Профиль игрока'}
                className={`relative w-9 h-9 rounded-xl bg-slate-900 border border-sky-400/55 flex items-center justify-center shrink-0 active:scale-95 transition ${cosmetic.ringClass}`}
              >
                <span className="w-full h-full rounded-[10px] overflow-hidden flex items-center justify-center">
                  <AvatarDisplay avatar={state.avatar} emojiClassName="text-lg" alt={playerName} />
                </span>
                <span
                  aria-hidden="true"
                  className="absolute -bottom-1 -right-1 w-3.5 h-3.5 rounded-full bg-sky-400 text-slate-950 border border-[#090d18] flex items-center justify-center shadow-sm"
                >
                  <Pencil className="w-2 h-2 stroke-[3]" />
                </span>
              </button>

              <div className="min-w-0 flex-1 flex flex-col justify-center gap-1">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span
                    className={`text-[13.5px] font-extrabold font-mono-num leading-none tabular-nums whitespace-nowrap transition-colors ${
                      balFlash === 'up'
                        ? 'text-emerald-200 stat-pop drop-shadow-[0_0_8px_rgba(52,211,153,0.55)]'
                        : balFlash === 'down'
                          ? 'text-rose-300 stat-pop drop-shadow-[0_0_8px_rgba(251,113,133,0.55)]'
                          : 'text-emerald-400'
                    }`}
                  >
                    {formatUsd(state.balance)}
                  </span>
                  {balDelta !== null && (
                    <span
                      className={`text-[9.5px] font-mono-num font-black leading-none px-1 py-[1.5px] rounded shrink-0 stat-pop ${
                        balDelta > 0
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-rose-500/20 text-rose-300'
                      }`}
                    >
                      {balDelta > 0 ? '+' : '-'}
                      {formatUsd(Math.abs(balDelta), Math.abs(balDelta) >= 100 ? 0 : 1)}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2 min-w-0 overflow-x-auto no-scrollbar leading-none">
                  <button
                    type="button"
                    tabIndex={isCompactHud ? 0 : -1}
                    onClick={() => setQuickVaultOpen((v) => !v)}
                    className="inline-flex items-center gap-1 text-[10px] font-mono-num font-bold text-emerald-300 active:scale-95 shrink-0 whitespace-nowrap tabular-nums"
                    title={en ? 'Tap for Quick Boost Vault' : 'Нажми для быстрого склада бустов'}
                  >
                    <EnergyIcon className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {focusVal}
                      <span className="text-slate-400 font-semibold">/{m.maxFocus}</span>
                    </span>
                    <HeaderVitalTimer
                      kind="focus"
                      compact
                      isFull={focusVal >= m.maxFocus}
                      hasFutures={Boolean(state.futuresPos)}
                      futuresDrainAmount={activeFutDrain.focus}
                      regenAmount={passiveRates.focusRegenAmount}
                      regenFallbackSec={passiveRates.focusRegenSec}
                      en={en}
                    />
                  </button>

                  <span className="text-slate-700 text-[9px] select-none shrink-0" aria-hidden="true">
                    •
                  </span>

                  <button
                    type="button"
                    tabIndex={isCompactHud ? 0 : -1}
                    onClick={() => setQuickVaultOpen((v) => !v)}
                    className={`inline-flex items-center gap-1 text-[10px] font-mono-num font-bold active:scale-95 shrink-0 whitespace-nowrap tabular-nums ${
                      m.stressTier === 'tilt'
                        ? 'text-rose-400'
                        : m.stressTier === 'panicked'
                          ? 'text-orange-300'
                          : m.stressTier === 'tense'
                            ? 'text-amber-300'
                            : 'text-sky-300'
                    }`}
                    title={en ? 'Tap for Quick Boost Vault' : 'Нажми для быстрого склада бустов'}
                  >
                    <MentalIcon className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {stressVal}
                      <span className="text-slate-400 font-semibold">/{m.maxStress}</span>
                    </span>
                    <HeaderVitalTimer
                      kind="stress"
                      compact
                      isFull={stressVal >= m.maxStress}
                      hasFutures={Boolean(state.futuresPos)}
                      futuresDrainAmount={activeFutDrain.stress}
                      regenAmount={passiveRates.stressReliefAmount}
                      regenFallbackSec={passiveRates.stressReliefSec}
                      en={en}
                    />
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  tabIndex={isCompactHud ? 0 : -1}
                  onClick={onOpenChat}
                  aria-label={t.chatTitle}
                  className={`relative h-8 px-2 rounded-lg border text-[11px] font-bold flex items-center justify-center gap-1 transition active:scale-95 ${
                    unreadDmCount > 0
                      ? 'bg-gradient-to-r from-amber-500/25 via-rose-500/25 to-fuchsia-500/25 border-amber-400/80 text-amber-100 shadow-[0_0_12px_rgba(251,191,36,0.4)]'
                      : 'bg-indigo-500/15 border-indigo-400/35 text-indigo-200'
                  }`}
                >
                  <MessageSquare className={`w-3.5 h-3.5 shrink-0 ${unreadDmCount > 0 ? 'text-amber-300' : ''}`} />
                  {unreadDmCount > 0 && (
                    <span className="font-mono-num text-[10px] font-extrabold text-amber-200">
                      {unreadDmCount > 9 ? '9+' : unreadDmCount}
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  tabIndex={isCompactHud ? 0 : -1}
                  onClick={() => {
                    setQuickVaultOpen(false);
                    if (typeof window !== 'undefined') {
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }
                  }}
                  title={en ? 'Scroll to full header' : 'К полной шапке'}
                  aria-label={en ? 'Scroll to full header' : 'К полной шапке'}
                  className="h-8 w-8 rounded-lg bg-slate-900/90 border border-slate-700/80 text-slate-300 hover:text-white flex items-center justify-center active:scale-95 transition"
                >
                  <ChevronDown className="w-3.5 h-3.5 rotate-180" />
                </button>
              </div>
            </div>
            {quickVaultOpen && isCompactHud && renderQuickVaultStrip()}
          </div>
        </div>
      )}

      <header
        ref={headerRef}
        className={`${
          hiddenOnMobile ? 'hidden lg:block ' : ''
        }relative lg:sticky lg:top-0 inset-x-0 z-20 lg:z-30 w-full theme-header-bar bg-[#090d18]/98 border-b border-sky-400/55 shadow-[0_6px_22px_rgba(0,0,0,0.72),_0_2px_14px_rgba(56,189,248,0.24)] safe-pt after:pointer-events-none after:absolute after:inset-x-0 after:bottom-0 after:h-[2px] after:bg-gradient-to-r after:from-sky-400/25 after:via-sky-300/85 after:to-emerald-400/35`}
      >
        <div className="max-w-6xl mx-auto px-2 sm:px-3 pt-1 pb-1.5 space-y-1">
          {/* Row 1: Character + day/time + quick actions + expand toggle */}
          <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onOpenProfile}
            title={en ? 'Open & edit profile' : 'Открыть и изменить профиль'}
            aria-label={en ? 'Open & edit profile' : 'Открыть и изменить профиль'}
            className={`group relative w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-slate-900 border border-sky-400/55 ring-1 ring-sky-400/20 flex items-center justify-center shrink-0 hover:border-emerald-400/80 hover:ring-emerald-400/30 active:scale-95 transition shadow-[0_0_10px_rgba(56,189,248,0.16)] ${cosmetic.ringClass}`}
          >
            <span className="w-full h-full rounded-[10px] overflow-hidden flex items-center justify-center">
              <AvatarDisplay avatar={state.avatar} emojiClassName="text-xl sm:text-2xl" alt={playerName} />
            </span>
            <span
              aria-hidden="true"
              className="absolute -bottom-1 -right-1 w-4 h-4 rounded-full bg-sky-400 group-hover:bg-emerald-400 text-slate-950 border border-[#090d18] flex items-center justify-center shadow-sm transition-colors"
            >
              <Pencil className="w-2.5 h-2.5 stroke-[2.75]" />
            </span>
          </button>

          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            aria-expanded={isExpanded}
            title={toggleLabel}
            className="min-w-0 flex-1 overflow-hidden text-left rounded-md px-1 -mx-0.5 hover:bg-slate-800/40 active:bg-slate-800/60 transition"
          >
            <div className="flex items-center gap-1 min-w-0 leading-tight">
              <span className="font-bold text-xs sm:text-[13px] tracking-tight text-white truncate leading-tight">
                {playerName}
              </span>
              {hasVipActive(state) && (
                <span
                  className="text-[10.5px] font-bold text-amber-300 shrink-0 leading-none"
                  title={en ? 'VIP Comfort active' : 'VIP-комфорт активен'}
                >
                  ★
                </span>
              )}
              {syndicate.tag && (
                <span className={`text-[10px] sm:text-[11px] font-bold font-mono-num shrink-0 leading-none ${cosmetic.accentTextClass}`}>
                  [{syndicate.tag}]
                </span>
              )}
              {tgActive && <span className="hidden sm:inline text-[10.5px] font-medium text-sky-400 shrink-0 leading-none">| TMA</span>}
            </div>
            <div className="flex items-center gap-1 min-w-0 overflow-hidden text-[10px] sm:text-[10.5px] text-slate-400 whitespace-nowrap leading-tight tabular-nums">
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
              <span className="shrink-0 text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
              <HeaderDayClock fallbackSecLeft={state.daySecLeft} />
              <span className="hidden sm:inline shrink-0 text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
              <span className="truncate text-slate-300 hidden sm:inline">
                {activeHome.icon} {homeLabel}
              </span>
            </div>
          </button>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              data-tour="header-tour"
              onClick={onOpenHelp ?? onOpenTour}
              title={en ? 'Help & Glossary' : 'Помощь и справочник'}
              aria-label={en ? 'Help & Glossary' : 'Помощь и справочник'}
              className="hidden sm:flex h-8 w-8 sm:w-auto sm:px-2.5 rounded-lg border text-[11px] font-bold items-center justify-center gap-1 shrink-0 transition active:scale-95 whitespace-nowrap bg-sky-500/15 hover:bg-sky-500/25 border-sky-400/35 text-sky-200"
            >
              <HelpCircle className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">{en ? 'Help' : 'Помощь'}</span>
            </button>

            <button
              type="button"
              onClick={onOpenChat}
              title={unreadDmCount > 0 ? (en ? `Direct messages (${unreadDmCount})` : `Личные сообщения (${unreadDmCount})`) : t.chatTitle}
              aria-label={t.chatTitle}
              className={`relative h-8 px-2 sm:px-2.5 rounded-lg border text-[11px] font-bold flex items-center justify-center gap-1 shrink-0 transition active:scale-95 whitespace-nowrap ${
                unreadDmCount > 0
                  ? 'bg-gradient-to-r from-amber-500/25 via-rose-500/25 to-fuchsia-500/25 hover:from-amber-500/35 hover:to-fuchsia-500/35 border-amber-400/80 text-amber-100 shadow-[0_0_14px_rgba(251,191,36,0.45)]'
                  : 'bg-indigo-500/15 hover:bg-indigo-500/25 border-indigo-400/35 text-indigo-200'
              }`}
            >
              {unreadDmCount > 0 && (
                <span className="pointer-events-none absolute -inset-0.5 rounded-lg border border-amber-300/60" />
              )}
              <MessageSquare className={`w-3.5 h-3.5 shrink-0 ${unreadDmCount > 0 ? 'text-amber-300' : ''}`} />
              <span className="text-[11px] font-bold">
                {unreadDmCount > 0 ? (en ? 'DM' : 'ЛС') : en ? 'Chat' : 'Чат'}
              </span>
              {unreadDmCount > 0 ? (
                <span
                  className="absolute -top-1.5 -right-1.5 min-w-[16px] h-[16px] px-1 rounded-full bg-rose-500 text-white ring-2 ring-amber-300/90 text-[9.5px] font-extrabold font-mono-num flex items-center justify-center leading-none shadow-[0_0_8px_rgba(244,63,94,0.85)]"
                  aria-label={en ? 'Unread direct messages' : 'Непрочитанные личные сообщения'}
                >
                  {unreadDmCount > 9 ? '9+' : unreadDmCount}
                </span>
              ) : (
                (state.unreadChat || (hasClan(state) && state.unreadClanChat)) && (
                  <span
                    className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-emerald-400"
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
              className={`h-8 px-2 sm:px-2.5 rounded-lg border text-[11px] font-bold flex items-center justify-center gap-0.5 sm:gap-1 shrink-0 transition active:scale-95 disabled:opacity-45 whitespace-nowrap ${
                state.sleepSecLeft > 0
                  ? 'bg-purple-600/30 border-purple-400/60 text-purple-200 shadow-[0_0_10px_rgba(168,85,247,0.35)]'
                  : state.sleptToday
                    ? 'bg-slate-800/40 border-slate-700/40 text-slate-400'
                    : 'bg-purple-500/20 hover:bg-purple-500/30 border-purple-400/45 text-purple-200 shadow-[0_0_8px_rgba(168,85,247,0.18)]'
              }`}
            >
              <Moon className={`w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0 ${state.sleptToday ? 'text-slate-400' : 'text-amber-300'}`} />
              <span className="font-mono-num">
                {state.sleepSecLeft > 0
                  ? `${state.sleepSecLeft}${en ? 's' : 'с'}`
                  : state.sleptToday
                    ? en
                      ? 'Done'
                      : 'Был'
                    : `10${en ? 's' : 'с'}`}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              aria-expanded={isExpanded}
              aria-label={toggleLabel}
              title={toggleLabel}
              className={`h-8 w-8 rounded-lg border flex items-center justify-center shrink-0 transition active:scale-95 ${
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

        {/* Row 2: Contextual slim balance strip on social/minigame/pass tabs (mobile), full 3-col HUD on active trading/city tabs */}
        {!showVitalsRow && (
          <div className="sm:hidden flex items-center justify-between gap-2 rounded-lg bg-[#060912]/90 border border-slate-800/80 px-2.5 py-1">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className={`text-xs font-extrabold leading-none truncate font-mono-num tabular-nums transition-colors ${
                  balFlash === 'up'
                    ? 'text-emerald-300 stat-pop'
                    : balFlash === 'down'
                      ? 'text-rose-300 stat-pop'
                      : 'text-emerald-400'
                }`}
              >
                {formatUsd(state.balance)}
              </span>
              <button
                type="button"
                onClick={onOpenDonate}
                className="inline-flex items-center gap-0.5 text-[11px] font-extrabold font-mono-num text-amber-200 whitespace-nowrap shrink-0 active:scale-95"
              >
                <StarHudIcon className="w-3 h-3 shrink-0" />
                <span>{starsBalance}</span>
              </button>
              {state.rentDaysLeft <= 1 && (
                <span className="inline-flex items-center gap-0.5 text-[11px] font-mono-num text-amber-300 whitespace-nowrap shrink-0">
                  <Home className="w-3 h-3 shrink-0" aria-hidden="true" />
                  <span>{state.rentDaysLeft}{en ? 'd' : 'д'}</span>
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => setQuickVaultOpen((v) => !v)}
              className="inline-flex items-center gap-2 text-[10.5px] font-mono-num font-bold text-slate-300 shrink-0 active:scale-95 whitespace-nowrap"
              title={en ? 'Quick Boost Vault' : 'Склад бустов'}
            >
              <span className="inline-flex items-center gap-1 text-emerald-300">
                <EnergyIcon className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {focusVal}
                  <span className="text-slate-400 font-semibold">/{m.maxFocus}</span>
                </span>
              </span>
              <span className="inline-flex items-center gap-1 text-sky-300">
                <MentalIcon className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {stressVal}
                  <span className="text-slate-400 font-semibold">/{m.maxStress}</span>
                </span>
              </span>
            </button>
          </div>
        )}

        <div
          data-tour="header-stats"
          className={`${showVitalsRow ? 'grid' : 'hidden sm:grid'} grid-cols-3 divide-x divide-slate-800/80 rounded-lg bg-[#060912]/90 border border-slate-800/80 overflow-hidden`}
        >
          {/* Column 1: Balance, Stars & Rent */}
          <div className="px-1.5 sm:px-2 py-1 min-w-0 flex flex-col justify-center gap-0.5">
            <div className="flex items-center gap-1 min-w-0">
              <div
                className={`text-xs sm:text-sm font-extrabold leading-none truncate font-mono-num transition-colors ${
                  balFlash === 'up'
                    ? 'text-emerald-200 stat-pop drop-shadow-[0_0_8px_rgba(52,211,153,0.55)]'
                    : balFlash === 'down'
                      ? 'text-rose-300 stat-pop drop-shadow-[0_0_8px_rgba(251,113,133,0.55)]'
                      : 'text-emerald-400'
                }`}
                title={t.statBalance}
              >
                {formatUsd(state.balance)}
              </div>
              {balDelta !== null && (
                <span
                  className={`hidden min-[380px]:inline-block text-[9.5px] font-mono-num font-black leading-none px-1 py-[1px] rounded shrink-0 stat-pop ${
                    balDelta > 0
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'bg-rose-500/20 text-rose-300'
                  }`}
                >
                  {balDelta > 0 ? '+' : '-'}
                  {formatUsd(Math.abs(balDelta), Math.abs(balDelta) >= 100 ? 0 : 1)}
                </span>
              )}
            </div>
            <div className="flex items-center justify-between gap-1 min-w-0">
              <button
                type="button"
                onClick={onOpenDonate}
                title={en ? 'Stars balance — open Premium Shop' : 'Баланс звёзд — в Премиум-магазин'}
                aria-label={en ? `Stars balance ${starsBalance}, open Donate Shop` : `Баланс звёзд ${starsBalance}, открыть Донат-магазин`}
                className="inline-flex items-center gap-1 min-h-[24px] px-2 rounded bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/35 text-[11px] font-extrabold leading-tight font-mono-num text-amber-200 whitespace-nowrap shrink-0 transition active:scale-95"
              >
                <StarHudIcon className="w-3 h-3 shrink-0" />
                <span>{starsBalance}</span>
              </button>
              {state.rentDaysLeft <= 1 && (
                <span
                  className="inline-flex items-center gap-0.5 px-1 py-[1px] rounded bg-amber-500/15 border border-amber-400/40 text-[9.5px] leading-tight font-mono-num text-amber-200 whitespace-nowrap shrink-0"
                  title={en ? 'Rent due soon' : 'Скоро оплата аренды'}
                >
                  <Home className="w-2.5 h-2.5 text-amber-300 shrink-0" aria-hidden="true" />
                  <strong className="font-extrabold">
                    {state.rentDaysLeft}
                    {en ? 'd' : 'д'}
                  </strong>
                </span>
              )}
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
                  ? `Energy | ${vault.energyPool}⚡ in Boost Vault (tap for quick use)`
                  : `Энергия | ${vault.energyPool}⚡ на складе бустов (нажми для быстрого доступа)`
                : focusTierLabel || t.statFocus
            }
            className={`px-1.5 sm:px-2 py-1 min-w-0 flex flex-col justify-center gap-0.5 text-left transition overflow-hidden ${
              quickVaultOpen
                ? 'bg-emerald-500/10'
                : m.focusTier === 'burnout' || m.focusTier === 'drained'
                  ? 'bg-rose-500/[0.08] hover:bg-rose-500/[0.14]'
                  : 'hover:bg-slate-800/35 active:bg-slate-800/55'
            }`}
          >
            <div className="flex items-center justify-between gap-0.5 leading-none w-full min-w-0">
              <span className="inline-flex items-center gap-1 min-w-0 whitespace-nowrap">
                <EnergyIcon className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                <span
                  className={`inline-flex items-center font-mono-num text-[10.5px] sm:text-xs font-extrabold leading-none tabular-nums tracking-tighter sm:tracking-normal whitespace-nowrap ${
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
                  <span className="text-slate-400 font-semibold">/</span>
                  <span className="text-slate-200 font-bold">{m.maxFocus}</span>
                </span>
              </span>
              {vault.energyPool > 0 && (
                <span className="text-[9.5px] sm:text-[10px] font-mono-num font-extrabold tracking-tighter sm:tracking-normal text-amber-300 shrink-0 leading-none whitespace-nowrap">
                  +{vault.energyPool}
                </span>
              )}
            </div>

            <div className="h-1 w-full rounded-full bg-slate-800/95 ring-1 ring-inset ring-white/5 overflow-hidden">
              <div
                className={`h-full rounded-full transition-[width] duration-300 ${focusBarClass}`}
                style={{ width: `${focusBarPct}%` }}
              />
            </div>

            <div className="flex items-center justify-between gap-1 text-[9.5px] sm:text-[10px] leading-none font-mono-num min-h-[11px] w-full whitespace-nowrap">
              <HeaderVitalTimer
                kind="focus"
                isFull={focusVal >= m.maxFocus}
                hasFutures={Boolean(state.futuresPos)}
                futuresDrainAmount={activeFutDrain.focus}
                regenAmount={passiveRates.focusRegenAmount}
                regenFallbackSec={passiveRates.focusRegenSec}
                en={en}
              />
            </div>
          </button>

          {/* Column 3: Mental Reserve (counts down from maxStress to 0) with Quick Vault trigger */}
          <button
            type="button"
            onClick={() => setQuickVaultOpen((v) => !v)}
            aria-expanded={quickVaultOpen}
            title={
              vault.antistressPool > 0
                ? en
                  ? `Mental Reserve | +${vault.antistressPool} in Boost Vault (tap for quick use)`
                  : `Спокойствие | +${vault.antistressPool} на складе бустов (нажми для быстрого доступа)`
                : stressTierLabel || t.statStress
            }
            className={`px-1.5 sm:px-2 py-1 min-w-0 flex flex-col justify-center gap-0.5 text-left transition overflow-hidden ${
              quickVaultOpen
                ? 'bg-sky-500/10'
                : m.stressTier === 'tilt' || m.stressTier === 'panicked'
                  ? 'bg-rose-500/[0.08] hover:bg-rose-500/[0.14]'
                  : 'hover:bg-slate-800/35 active:bg-slate-800/55'
            }`}
          >
            <div className="flex items-center justify-between gap-0.5 leading-none w-full min-w-0">
              <span className="inline-flex items-center gap-1 min-w-0 whitespace-nowrap">
                <MentalIcon className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                <span
                  className={`inline-flex items-center font-mono-num text-[10.5px] sm:text-xs font-extrabold leading-none tabular-nums tracking-tighter sm:tracking-normal whitespace-nowrap ${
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
                  <span className="text-slate-400 font-semibold">/</span>
                  <span className="text-slate-200 font-bold">{m.maxStress}</span>
                </span>
              </span>
              {vault.antistressPool > 0 && (
                <span className="text-[9.5px] sm:text-[10px] font-mono-num font-extrabold tracking-tighter sm:tracking-normal text-sky-300 shrink-0 leading-none whitespace-nowrap">
                  +{vault.antistressPool}
                </span>
              )}
            </div>

            <div className="h-1 w-full rounded-full bg-slate-800/95 ring-1 ring-inset ring-white/5 overflow-hidden">
              <div
                className={`h-full rounded-full transition-[width] duration-300 ${stressBarClass}`}
                style={{ width: `${stressBarPct}%` }}
              />
            </div>

            <div className="flex items-center justify-between gap-1 text-[9.5px] sm:text-[10px] leading-none font-mono-num min-h-[11px] w-full whitespace-nowrap">
              <HeaderVitalTimer
                kind="stress"
                isFull={stressVal >= m.maxStress}
                hasFutures={Boolean(state.futuresPos)}
                futuresDrainAmount={activeFutDrain.stress}
                regenAmount={passiveRates.stressReliefAmount}
                regenFallbackSec={passiveRates.stressReliefSec}
                en={en}
              />
            </div>
          </button>
        </div>

        {/* Compact Quick Boost Vault Strip (opens on Focus or Stress tap without leaving chart) */}
        {quickVaultOpen && !isCompactHud && renderQuickVaultStrip()}

        {/* Expanded drawer: Active alerts + Life Stage Progress Card (moved from Market) */}
        {isExpanded && (
          <div className="space-y-2 pt-0.5">
            {(focusTierLabel || stressTierLabel) && (
              <div className="rounded-xl bg-amber-950/20 border border-amber-500/25 px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-x-2.5 gap-y-1 text-[10px] text-amber-200 font-mono-num">
                <span className="font-bold flex items-center gap-1.5 flex-wrap">
                  {focusTierLabel && (
                    <span className="inline-flex items-center gap-1 text-emerald-300 whitespace-nowrap">
                      <EnergyIcon className="w-3.5 h-3.5 shrink-0" />
                      <span>{focusTierLabel}</span>
                    </span>
                  )}
                  {focusTierLabel && stressTierLabel && <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>}
                  {stressTierLabel && (
                    <span className="inline-flex items-center gap-1 text-sky-300 whitespace-nowrap">
                      <MentalIcon className="w-3.5 h-3.5 shrink-0" />
                      <span>{stressTierLabel}</span>
                    </span>
                  )}
                </span>
                <div className="flex items-center gap-2 ml-auto shrink-0">
                  <span className="text-slate-300">
                    {en
                      ? `Fee ${spotFeePct}% | Slip +${(m.spotSlipRate * 100).toFixed(1)}% | Max x${m.maxLeverage}${m.extraFocusCost > 0 ? ` | +${m.extraFocusCost} EN` : ''}`
                      : `Ком. ${spotFeePct}% | Спред +${(m.spotSlipRate * 100).toFixed(1)}% | Макс x${m.maxLeverage}${m.extraFocusCost > 0 ? ` | +${m.extraFocusCost} ЭН` : ''}`}
                  </span>
                  {onOpenConsumablesShop && (
                    <button
                      type="button"
                      onClick={() => onOpenConsumablesShop()}
                      className="px-2 py-0.5 rounded-md bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/45 text-amber-100 font-bold whitespace-nowrap transition active:scale-95"
                    >
                      {en ? '🍔 Recover →' : '🍔 Тонус →'}
                    </button>
                  )}
                </div>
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
                      ? `Debt ${formatUsd(state.debt, 0)} | grows 5%/day`
                      : `Долг ${formatUsd(state.debt, 0)} | растёт 5%/день`}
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
                    <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
                    <span className="truncate text-slate-300">{careerLabel}</span>
                    <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
                    <span className="font-mono-num text-[10.5px] text-slate-400 shrink-0">
                      {en ? `Rent in ${state.rentDaysLeft}d` : `Аренда через ${state.rentDaysLeft}д`}
                    </span>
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
                          className="h-full rounded-full bg-gradient-to-r from-amber-400 to-emerald-400 transition-[width] duration-300"
                          style={{ width: `${stagePct}%` }}
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="text-[11px] font-mono-num text-amber-200 font-semibold">
                      {en ? 'Peak estate unlocked | Net Worth ' : 'Топ-жильё открыто | Капитал '}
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
        </div>
      </header>
    </>
  );
};

export const HeaderBar = React.memo(HeaderBarInner, (prev, next) => {
  if (
    prev.playerName !== next.playerName ||
    prev.tgActive !== next.tgActive ||
    prev.forceExpanded !== next.forceExpanded ||
    prev.hiddenOnMobile !== next.hiddenOnMobile ||
    prev.unreadDmCount !== next.unreadDmCount ||
    prev.starsBalance !== next.starsBalance
  ) {
    return false;
  }
  const a = prev.state;
  const b = next.state;
  if (
    a.lang !== b.lang ||
    a.activeTab !== b.activeTab ||
    a.marketTradeTab !== b.marketTradeTab ||
    a.citySubtab !== b.citySubtab ||
    a.socialSubtab !== b.socialSubtab ||
    a.day !== b.day ||
    a.sleepSecLeft !== b.sleepSecLeft ||
    a.sleptToday !== b.sleptToday ||
    Boolean(a.activeSideJob) !== Boolean(b.activeSideJob) ||
    Boolean(a.futuresPos) !== Boolean(b.futuresPos) ||
    a.futuresPos?.leverage !== b.futuresPos?.leverage ||
    Math.round(a.focus) !== Math.round(b.focus) ||
    Math.round(a.stress) !== Math.round(b.stress) ||
    a.balance !== b.balance ||
    a.debt !== b.debt ||
    a.rentDaysLeft !== b.rentDaysLeft ||
    a.housingId !== b.housingId ||
    a.avatar !== b.avatar ||
    a.equippedCosmeticId !== b.equippedCosmeticId ||
    a.tutorialDone !== b.tutorialDone ||
    a.unreadChat !== b.unreadChat ||
    a.unreadClanChat !== b.unreadClanChat ||
    a.boostVault !== b.boostVault ||
    a.donate !== b.donate ||
    a.customSyndicate !== b.customSyndicate ||
    a.syndicateId !== b.syndicateId ||
    a.upgrades !== b.upgrades
  ) {
    return false;
  }
  return (
    formatUsd(getNetWorth(a, prev.coins)) === formatUsd(getNetWorth(b, next.coins))
  );
});
