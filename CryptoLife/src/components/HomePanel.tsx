import React, { useState } from 'react';
import {
  AlertTriangle,
  Award,
  Check,
  ChevronRight,
  Cloud,
  Compass,
  Crown,
  Lock,
  Play,
  Rocket,
  Target,
  TrendingUp,
  X,
} from 'lucide-react';
import { getNextPrestigeTier } from '../core/prestige';
import { BANKRUPTCY_DEBT_LIMIT, CARS, CLOTHES, DAILY_TASKS, HOUSING, WEEKLY_TASKS } from '../data/gameData';
import { getStageArt } from '../data/stageArt';
import { getUnlockedStoryChapterIds } from '../data/storyTriggers';
import type { Coin, GameState } from '../types/game';
import {
  canClaimStreakToday,
  formatCompactDurationRuEn,
  formatUsd,
  getCareerProgress,
  getNetWorth,
  getStoryPurchaseGate,
  getWeeklyUpkeep,
  getWeekendSprintInfo,
} from '../utils/gameEngine';
import { HomeScene, type HomeMarketMood } from './HomeScene';
import { EnergyIcon, MentalIcon, StarHudIcon } from './HudIcons';
import type { RoadmapNavigateFn } from './NextStepCard';
import { ClothingItemArt } from './art/ClothingItemArt';
import type { ShopCategory } from './ShopPanel';
import { VehicleCardIcon } from './VehicleArt';

function computeHomeMarketMood(coins: Coin[]): HomeMarketMood {
  if (!coins.length) return 'neutral';
  let sumPct = 0;
  let counted = 0;
  for (let i = 0; i < coins.length; i++) {
    const c = coins[i];
    const hist = c.history;
    const base =
      hist && hist.length >= 6
        ? hist[Math.max(0, hist.length - 12)]
        : c.prevPrice || c.price;
    if (base > 0) {
      sumPct += ((c.price - base) / base) * 100;
      counted += 1;
    }
  }
  if (counted === 0) return 'neutral';
  const avgPct = sumPct / counted;
  if (avgPct >= 0.45) return 'bull';
  if (avgPct <= -0.45) return 'bear';
  return 'neutral';
}

interface HomePanelProps {
  state: GameState;
  coins: Coin[];
  onGoToExchange: () => void;
  onOpenShopCategory: (category: ShopCategory) => void;
  onOpenDaily: () => void;
  onOpenRoadmap: () => void;
  onNavigateRoadmap: RoadmapNavigateFn;
  onOpenStoryDiary: () => void;
  showRewardedAdCta?: boolean;
  adsRemaining?: number;
  adCooldownSec?: number;
  adBusy?: boolean;
  onWatchRewardedAd?: () => void;
  sessionReady?: boolean;
  isTelegram?: boolean;
  onRequestAuth?: () => void;
}

const HomePanelInner: React.FC<HomePanelProps> = ({
  state,
  coins,
  onGoToExchange,
  onOpenShopCategory,
  onOpenDaily,
  onOpenRoadmap,
  onNavigateRoadmap,
  onOpenStoryDiary,
  showRewardedAdCta = false,
  adsRemaining = 0,
  adCooldownSec = 0,
  adBusy = false,
  onWatchRewardedAd,
  sessionReady = false,
  isTelegram = false,
  onRequestAuth,
}) => {
  const en = state.lang === 'en';
  const [goalImgFailed, setGoalImgFailed] = useState(false);
  const [homeThumbFailed, setHomeThumbFailed] = useState(false);
  const [starterDismissed, setStarterDismissed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('cryptobomzh_starter_checklist_dismissed_v1') === '1';
    } catch {
      return false;
    }
  });
  const [guestNudgeDismissed, setGuestNudgeDismissed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('cb_guest_cloud_nudge_dismissed_v1') === '1';
    } catch {
      return false;
    }
  });
  const netWorth = getNetWorth(state, coins);
  const marketMood = computeHomeMarketMood(coins);
  const career = getCareerProgress(netWorth);
  const weekend = getWeekendSprintInfo();
  const weeklyUpkeep = getWeeklyUpkeep(state);
  const showRentWarning = state.rentDaysLeft <= 1 || (state.day <= 5 && state.rentDaysLeft <= 2);
  const shortOnRent = state.balance < weeklyUpkeep;

  const homeIdx = Math.max(0, HOUSING.findIndex((h) => h.id === state.housingId));
  const currentHome = HOUSING[homeIdx] || HOUSING[0];
  const nextHome = HOUSING[homeIdx + 1] || null;

  const carIdx = Math.max(0, CARS.findIndex((c) => c.id === state.carId));
  const currentCar = CARS[carIdx] || CARS[0];
  const nextCar = CARS[carIdx + 1] || null;

  const ownedClothes = new Set([
    'cloth_rags',
    ...(Array.isArray(state.ownedClothingIds) ? state.ownedClothingIds : []),
    state.clothingId,
  ]);
  let maxClothIdx = 0;
  for (let i = 0; i < CLOTHES.length; i++) {
    if (ownedClothes.has(CLOTHES[i].id)) maxClothIdx = i;
  }
  const currentCloth = CLOTHES.find((c) => c.id === state.clothingId) || CLOTHES[maxClothIdx] || CLOTHES[0];
  const nextCloth = CLOTHES[maxClothIdx + 1] || null;

  const unlockedChapterIds = getUnlockedStoryChapterIds(state);
  const seenSet = new Set(Array.isArray(state.storySeenIds) ? state.storySeenIds : []);
  const unseenStoryCount = unlockedChapterIds.filter((id) => !seenSet.has(id)).length;

  const readyTasksCount =
    DAILY_TASKS.filter(
      (task) => !state.claimedDailyTaskIds.includes(task.id) && (state.dailyStats[task.statKey] ?? 0) >= task.target
    ).length +
    WEEKLY_TASKS.filter(
      (task) =>
        !(state.claimedWeeklyTaskIds ?? []).includes(task.id) &&
        ((state.weeklyStats?.[task.statKey] ?? 0) >= task.target)
    ).length +
    (canClaimStreakToday(state) ? 1 : 0);

  const totalLadderUnlocked = homeIdx + carIdx + maxClothIdx + 3;
  const totalLadderSteps = HOUSING.length + CARS.length + CLOTHES.length;

  const pillars: Array<{
    id: ShopCategory;
    gateKind: 'housing' | 'car' | 'clothing';
    title: string;
    stepIdx: number;
    stepTotal: number;
    currentId: string;
    currentName: string;
    currentIcon: string;
    nextItem: { id: string; ruName: string; enName: string; price: number; icon: string } | null;
  }> = [
    {
      id: 'housing',
      gateKind: 'housing',
      title: en ? 'Housing' : 'Жильё',
      stepIdx: homeIdx + 1,
      stepTotal: HOUSING.length,
      currentId: currentHome.id,
      currentName: en ? currentHome.enName : currentHome.ruName,
      currentIcon: currentHome.icon,
      nextItem: nextHome,
    },
    {
      id: 'cars',
      gateKind: 'car',
      title: en ? 'Transport' : 'Машина',
      stepIdx: carIdx + 1,
      stepTotal: CARS.length,
      currentId: currentCar.id,
      currentName: en ? currentCar.enName : currentCar.ruName,
      currentIcon: currentCar.icon,
      nextItem: nextCar,
    },
    {
      id: 'clothes',
      gateKind: 'clothing',
      title: en ? 'Outfit' : 'Одежда',
      stepIdx: maxClothIdx + 1,
      stepTotal: CLOTHES.length,
      currentId: currentCloth.id,
      currentName: en ? currentCloth.enName : currentCloth.ruName,
      currentIcon: currentCloth.icon,
      nextItem: nextCloth,
    },
  ];

  // Pick the active visual goal: prioritize any story-unlocked pillar (prefer affordable), else first pending
  const candidateGoals = pillars
    .filter((p) => p.nextItem !== null)
    .map((p) => {
      const item = p.nextItem!;
      const gate = getStoryPurchaseGate(state, p.gateKind, item.id);
      return {
        pillar: p,
        item,
        allowed: gate.allowed,
        canBuy: gate.allowed && state.balance >= item.price,
      };
    });
  const activeGoal =
    candidateGoals.find((g) => g.canBuy) ||
    candidateGoals.find((g) => g.allowed) ||
    candidateGoals[0] ||
    null;

  const goalPct = activeGoal
    ? Math.min(100, Math.max(0, Math.round((state.balance / Math.max(1, activeGoal.item.price)) * 100)))
    : 100;

  const hasAnyShopBuy =
    state.housingId !== 'home_box' ||
    state.carId !== 'car_none' ||
    ownedClothes.size > 1 ||
    Object.entries(state.upgrades || {}).some(
      ([k, v]) => Boolean(v) && !k.startsWith('ach_') && !k.startsWith('prestige_')
    );

  const starterSteps = [
    {
      id: 'first_trade',
      done: state.stats.tradesCount >= 1 || state.stats.futuresOpened >= 1,
      label: en ? 'Make your 1st trade on the Exchange' : 'Сделай 1-ю сделку на бирже',
      cta: en ? 'Trade' : 'На биржу',
      onClick: onGoToExchange,
    },
    {
      id: 'first_bonus',
      done: !canClaimStreakToday(state) || state.claimedDailyTaskIds.length > 0,
      label: en ? 'Claim your daily login bonus' : 'Забери ежедневный бонус',
      cta: en ? 'Claim' : 'Забрать',
      onClick: onOpenDaily,
    },
    {
      id: 'first_upgrade',
      done: hasAnyShopBuy,
      label: en
        ? `Buy your 1st gear (${formatUsd(state.balance, 0)}/$75)`
        : `Купи первую вещь (${formatUsd(state.balance, 0)}/$75)`,
      cta: en ? 'Shop' : 'В магазин',
      onClick: () => onOpenShopCategory('clothes'),
    },
  ];
  const starterDoneCount = starterSteps.filter((s) => s.done).length;
  const showStarterChecklist =
    !starterDismissed &&
    starterDoneCount < starterSteps.length &&
    state.day <= 3 &&
    state.stats.tradesCount < 8;

  return (
    <div className="screen-enter space-y-2.5 sm:space-y-3">
      {/* Compact First-60-Seconds Starter Guide (auto-hides once complete) */}
      {showStarterChecklist && (
        <div className="rounded-2xl bg-[#0c101b] border border-emerald-500/35 p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-7 h-7 rounded-lg bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center shrink-0">
                <Rocket className="w-3.5 h-3.5 text-emerald-300" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-extrabold text-white truncate">
                  {en ? 'Quick Start | 3 First Steps' : 'Быстрый старт | 3 первых шага'}
                </div>
                <div className="text-[10px] text-emerald-200/80 font-mono-num">
                  {en
                    ? `Completed ${starterDoneCount}/${starterSteps.length}`
                    : `Выполнено ${starterDoneCount} из ${starterSteps.length}`}
                </div>
              </div>
            </div>
            <button
              type="button"
              aria-label={en ? 'Hide guide' : 'Скрыть подсказку'}
              onClick={() => {
                setStarterDismissed(true);
                try {
                  localStorage.setItem('cryptobomzh_starter_checklist_dismissed_v1', '1');
                } catch {
                  // ignore
                }
              }}
              className="w-7 h-7 rounded-lg bg-slate-900/80 hover:bg-slate-800 text-slate-400 hover:text-white flex items-center justify-center shrink-0 transition"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="space-y-1.5">
            {starterSteps.map((step, idx) => (
              <div
                key={step.id}
                className={`rounded-xl px-2.5 py-2 border flex items-center justify-between gap-2 ${
                  step.done
                    ? 'bg-emerald-500/10 border-emerald-400/30 opacity-75'
                    : 'bg-[#070a12]/90 border-slate-800'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-black shrink-0 ${
                      step.done
                        ? 'bg-emerald-400 text-slate-950'
                        : 'bg-slate-800 border border-slate-700 text-slate-300'
                    }`}
                  >
                    {step.done ? <Check className="w-3 h-3 stroke-[3]" /> : idx + 1}
                  </span>
                  <span
                    className={`text-[11px] sm:text-xs font-bold truncate ${
                      step.done ? 'line-through text-emerald-200/80' : 'text-slate-100'
                    }`}
                  >
                    {step.label}
                  </span>
                </div>
                {!step.done && (
                  <button
                    type="button"
                    onClick={step.onClick}
                    className="min-h-[28px] px-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 active:scale-95 text-slate-950 font-extrabold text-[11px] whitespace-nowrap shrink-0 transition"
                  >
                    {step.cta}
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Interactive Cartoon Life Scene */}
      <HomeScene
        state={state}
        marketMood={marketMood}
        unseenStoryCount={unseenStoryCount}
        onOpenStoryDiary={onOpenStoryDiary}
        onOpenShopCategory={onOpenShopCategory}
      />

      {/* Primary Action Strip: Exchange (Hero) + Daily Quests */}
      <div className="grid grid-cols-[1.4fr_1fr] gap-2">
        <button
          type="button"
          data-tour="home-cta"
          onClick={onGoToExchange}
          className="min-h-[50px] px-3 py-2 rounded-xl bg-gradient-to-r from-emerald-500/28 via-emerald-500/18 to-teal-500/22 hover:from-emerald-500/38 hover:to-teal-500/32 border border-emerald-400/65 text-emerald-50 shadow-[0_4px_16px_rgba(16,185,129,0.22)] flex items-center justify-center gap-2 transition active:scale-[0.97]"
        >
          <TrendingUp className="w-4 h-4 text-emerald-300 shrink-0" />
          <span className="text-xs sm:text-[13px] font-extrabold tracking-tight leading-tight">
            {en ? 'Go to Exchange' : 'На Биржу'}
          </span>
        </button>

        <button
          type="button"
          onClick={onOpenDaily}
          className="relative min-h-[50px] px-3 py-2 rounded-xl bg-[#0c101b] hover:bg-slate-900 border border-slate-800 text-slate-100 flex items-center justify-center gap-1.5 transition active:scale-[0.97]"
        >
          <Target className="w-4 h-4 text-sky-300 shrink-0" />
          <span className="text-xs sm:text-[13px] font-bold leading-tight">
            {en ? 'Quests' : 'Задания'}
          </span>
          {readyTasksCount > 0 && (
            <span className="px-1.5 py-0.5 rounded-md bg-amber-400 text-slate-950 text-[10px] font-black font-mono-num leading-none shrink-0">
              !{readyTasksCount}
            </span>
          )}
        </button>
      </div>

      {/* Single Prioritized Contextual Slot (Debt/Rent → Weekend Sprint → Rewarded Ad → Cloud Save) */}
      {(() => {
        if (state.debt > 0) {
          return (
            <div
              className={`rounded-xl border px-3 py-2 flex items-start gap-2 text-[11px] leading-snug ${
                state.debt >= BANKRUPTCY_DEBT_LIMIT * 0.65
                  ? 'bg-rose-950/35 border-rose-500/45 text-rose-100'
                  : 'bg-amber-950/25 border-amber-500/35 text-amber-100'
              }`}
            >
              <AlertTriangle
                className={`w-3.5 h-3.5 mt-0.5 shrink-0 ${
                  state.debt >= BANKRUPTCY_DEBT_LIMIT * 0.65 ? 'text-rose-400' : 'text-amber-300'
                }`}
              />
              <div className="min-w-0">
                <span className="font-extrabold font-mono-num">
                  {en ? `Debt ${formatUsd(state.debt, 0)}` : `Долг ${formatUsd(state.debt, 0)}`}
                </span>
                <span className="text-slate-300">
                  {en
                    ? ` | grows +5%/day. Repay in Bank before $${BANKRUPTCY_DEBT_LIMIT.toLocaleString('en-US')}.`
                    : ` | растёт +5%/день. Погаси в Банке до $${BANKRUPTCY_DEBT_LIMIT.toLocaleString('en-US')}.`}
                </span>
              </div>
            </div>
          );
        }

        if (showRentWarning) {
          return (
            <div
              className={`rounded-xl border px-3 py-2 flex items-start gap-2 text-[11px] leading-snug ${
                shortOnRent
                  ? 'bg-rose-950/30 border-rose-500/40 text-rose-100'
                  : 'bg-amber-950/20 border-amber-500/30 text-amber-100'
              }`}
            >
              <AlertTriangle
                className={`w-3.5 h-3.5 mt-0.5 shrink-0 ${shortOnRent ? 'text-rose-400' : 'text-amber-300'}`}
              />
              <div className="min-w-0">
                <span className="font-extrabold font-mono-num">
                  {en
                    ? `Rent ${formatUsd(weeklyUpkeep, 0)} in ${state.rentDaysLeft}d`
                    : `Аренда ${formatUsd(weeklyUpkeep, 0)} через ${state.rentDaysLeft} д.`}
                </span>
                <span className="text-slate-300">
                  {shortOnRent
                    ? en
                      ? ` — short ${formatUsd(weeklyUpkeep - state.balance, 0)}, unpaid rent becomes debt.`
                      : ` — не хватает ${formatUsd(weeklyUpkeep - state.balance, 0)}, остаток уйдёт в долг.`
                    : en
                      ? ' — keep cash free to avoid debt.'
                      : ' — держи кэш на балансе.'}
                </span>
              </div>
            </div>
          );
        }

        if (!showStarterChecklist && weekend.active) {
          return (
            <button
              type="button"
              onClick={onOpenDaily}
              className="w-full rounded-xl bg-gradient-to-r from-amber-500/18 via-emerald-500/14 to-sky-500/15 border border-amber-400/50 px-3 py-2 flex items-center justify-between gap-2 text-left transition hover:border-amber-300/70 active:scale-[0.99]"
            >
              <div className="flex items-center gap-2 min-w-0">
                <EnergyIcon className="w-4 h-4 shrink-0" />
                <div className="min-w-0">
                  <div className="text-xs font-extrabold text-amber-200 truncate">
                    {en ? 'Weekend Sprint Active!' : 'Рывок выходного дня активен!'}
                  </div>
                  <div className="text-[11px] text-slate-300 truncate font-mono-num">
                    {en ? '+25% pts | +20% tasks | +25% P2P' : '+25% очки | +20% задания | +25% P2P'}
                  </div>
                </div>
              </div>
              <span className="text-[11px] font-mono-num font-bold text-amber-200 shrink-0">
                {formatCompactDurationRuEn(weekend.remainingMs, en)}
              </span>
            </button>
          );
        }

        if (showRewardedAdCta && onWatchRewardedAd && adsRemaining > 0 && adCooldownSec <= 0) {
          return (
            <div className="rounded-xl bg-gradient-to-r from-amber-500/15 via-[#0c101b] to-sky-500/15 border border-amber-400/40 px-3 py-2 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-extrabold text-amber-100 truncate">
                  {en ? 'Free Refill Video' : 'Бесплатный бонус за видео'}
                </div>
                <div className="flex items-center gap-2 text-[11px] font-mono-num font-bold mt-0.5 flex-wrap">
                  <span className="inline-flex items-center gap-0.5 text-amber-300">
                    <StarHudIcon className="w-3 h-3 shrink-0" />+3
                  </span>
                  <span className="inline-flex items-center gap-0.5 text-emerald-300">
                    <EnergyIcon className="w-3 h-3 shrink-0" />+10
                  </span>
                  <span className="inline-flex items-center gap-0.5 text-sky-300">
                    <MentalIcon className="w-3 h-3 shrink-0" />+10
                  </span>
                  <span className="text-[11px] text-slate-400 font-normal">
                    ({adsRemaining} {en ? 'left' : 'ост.'})
                  </span>
                </div>
              </div>
              <button
                type="button"
                disabled={adBusy}
                onClick={onWatchRewardedAd}
                className="min-h-[36px] px-3 rounded-lg bg-amber-400 hover:bg-amber-300 disabled:opacity-50 active:scale-[0.97] text-slate-950 text-xs font-extrabold flex items-center gap-1 whitespace-nowrap shrink-0 transition"
              >
                <Play className="w-3 h-3 fill-current shrink-0" />
                <span>{en ? 'Watch' : 'Видео'}</span>
              </button>
            </div>
          );
        }

        const showGuestNudge =
          !showStarterChecklist &&
          !sessionReady &&
          !isTelegram &&
          !guestNudgeDismissed &&
          Boolean(onRequestAuth) &&
          (state.day >= 2 || state.stats.tradesCount >= 2);
        if (showGuestNudge && onRequestAuth) {
          return (
            <div className="rounded-xl bg-[#0c1120] border border-sky-500/35 px-3 py-2 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-7 h-7 rounded-lg bg-sky-500/15 border border-sky-400/35 flex items-center justify-center shrink-0">
                  <Cloud className="w-3.5 h-3.5 text-sky-300" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-extrabold text-white truncate">
                    {en ? 'Save progress in the cloud' : 'Сохрани прогресс в облаке'}
                  </div>
                  <div className="text-[11px] text-slate-400 truncate">
                    {en ? 'Unlock sync, Clans, P2P & Top-50' : 'Откроются Кланы, P2P и Топ-50'}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={onRequestAuth}
                  className="min-h-[34px] px-3 rounded-lg bg-sky-500 hover:bg-sky-400 active:scale-[0.97] text-slate-950 text-xs font-extrabold whitespace-nowrap transition"
                >
                  {en ? 'Sign In' : 'Войти'}
                </button>
                <button
                  type="button"
                  aria-label={en ? 'Dismiss' : 'Скрыть'}
                  onClick={() => {
                    setGuestNudgeDismissed(true);
                    try {
                      localStorage.setItem('cb_guest_cloud_nudge_dismissed_v1', '1');
                    } catch {
                      // ignore
                    }
                  }}
                  className="w-8 h-8 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-white flex items-center justify-center transition"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          );
        }

        return null;
      })()}

      {/* Visual Next Goal + Social Ladder */}
      <div
        data-tour="home-pillars"
        className="rounded-2xl bg-[#0c101b] border border-slate-800/90 overflow-hidden"
      >
        {/* Header Bar */}
        <div className="px-3.5 py-2.5 border-b border-slate-800/80 flex items-center justify-between gap-2">
          <div className="text-xs font-extrabold text-white flex items-center gap-1.5 min-w-0">
            <Award className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span className="truncate">
              {en ? 'Status:' : 'Статус:'}{' '}
              <span className="text-emerald-300">
                {en ? career.current.enTitle : career.current.ruTitle}
              </span>
            </span>
          </div>
          <button
            type="button"
            onClick={onOpenRoadmap}
            className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-300 hover:text-emerald-300 shrink-0 transition"
          >
            <Compass className="w-3.5 h-3.5 text-amber-300 shrink-0" />
            <span className="font-mono-num">{totalLadderUnlocked}/{totalLadderSteps}</span>
            <ChevronRight className="w-3 h-3 text-slate-500 shrink-0" />
          </button>
        </div>

        {/* Visual Next Goal Spotlight (Artwork + Savings Progress Bar) */}
        {activeGoal && (
          <button
            type="button"
            onClick={() => onOpenShopCategory(activeGoal.pillar.id)}
            className="w-full p-3 border-b border-slate-800/80 bg-gradient-to-r from-[#0a131f] via-[#0c101b] to-[#0c101b] hover:brightness-110 transition flex items-center gap-3 text-left"
          >
            {/* Visual Thumbnail: Housing Photo / Vector Car / Outfit Emblem */}
            {activeGoal.pillar.id === 'housing' ? (
              <div
                className={`relative w-24 h-16 rounded-xl overflow-hidden border border-sky-400/40 bg-gradient-to-br ${getStageArt(activeGoal.item.id).fallbackBg} shrink-0 flex items-center justify-center`}
              >
                {!goalImgFailed ? (
                  <img
                    src={getStageArt(activeGoal.item.id).src}
                    alt={en ? activeGoal.item.enName : activeGoal.item.ruName}
                    decoding="async"
                    referrerPolicy="no-referrer"
                    onError={() => setGoalImgFailed(true)}
                    className="w-full h-full object-cover object-center"
                  />
                ) : (
                  <span className="text-2xl">{activeGoal.item.icon}</span>
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-transparent" />
              </div>
            ) : activeGoal.pillar.id === 'cars' ? (
              <div className="relative w-24 h-16 rounded-xl border border-cyan-400/40 bg-gradient-to-b from-cyan-500/15 via-slate-900/80 to-[#050811] shrink-0 flex items-center justify-center px-1.5 overflow-hidden">
                <VehicleCardIcon carId={activeGoal.item.id} className="w-full h-full" />
              </div>
            ) : (
              <div className="relative w-24 h-16 rounded-xl border border-fuchsia-400/40 bg-gradient-to-br from-fuchsia-500/20 via-purple-900/30 to-[#070a12] shrink-0 flex items-center justify-center">
                <ClothingItemArt
                  itemId={activeGoal.item.id}
                  className="w-12 h-12 drop-shadow-[0_3px_6px_rgba(0,0,0,0.5)]"
                />
              </div>
            )}

            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10.5px] font-bold text-slate-400 truncate">
                  {en ? 'Next visual goal' : 'Ближайшая цель'}<span className="mx-1 text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>{activeGoal.pillar.title}
                </span>
                <span className="text-[11px] font-mono-num font-extrabold text-emerald-300 shrink-0 tabular-nums">
                  {goalPct}%
                </span>
              </div>
              <div className="text-xs sm:text-[13px] font-extrabold text-white truncate">
                {en ? activeGoal.item.enName : activeGoal.item.ruName}
              </div>
              <div className="flex items-center gap-2">
                <div className="flex-1 h-2 rounded-full bg-slate-800/90 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-[width] ${
                      activeGoal.canBuy
                        ? 'bg-emerald-400'
                        : 'bg-gradient-to-r from-sky-500 to-emerald-400'
                    }`}
                    style={{ width: `${goalPct}%` }}
                  />
                </div>
                <span
                  className={`px-2 py-0.5 rounded-lg text-[10.5px] font-mono-num font-black shrink-0 whitespace-nowrap ${
                    activeGoal.canBuy
                      ? 'cta-sheen bg-emerald-500 text-slate-950 shadow-[0_2px_10px_rgba(16,185,129,0.28)]'
                      : 'bg-slate-800/90 text-slate-200'
                  }`}
                >
                  {activeGoal.canBuy
                    ? `${en ? 'Buy' : 'Купить'} ${formatUsd(activeGoal.item.price, 0)}`
                    : `${formatUsd(Math.min(state.balance, activeGoal.item.price), 0)} / ${formatUsd(activeGoal.item.price, 0)}`}
                </span>
              </div>
            </div>
          </button>
        )}

        {/* Endgame Visual Goal Card once Housing, Transport & Outfits are maxed out */}
        {!activeGoal && (() => {
          const nextPrestige = getNextPrestigeTier(state);
          if (!nextPrestige) return null;
          const pPct = Math.min(100, Math.max(0, Math.round((state.balance / Math.max(1, nextPrestige.cost)) * 100)));
          const canBuyPrestige = state.balance >= nextPrestige.cost;
          return (
            <button
              type="button"
              onClick={() => onNavigateRoadmap('city', 'money')}
              className="w-full p-3 border-b border-slate-800/80 bg-gradient-to-r from-amber-950/20 via-[#0a101d] to-[#0c101b] hover:brightness-110 transition flex items-center gap-3 text-left"
            >
              <div className="w-16 h-14 rounded-xl border border-amber-400/45 bg-amber-500/12 shrink-0 flex items-center justify-center shadow-[inset_0_1px_12px_rgba(245,158,11,0.14)]">
                <Crown className="w-7 h-7 text-amber-300" />
              </div>
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10.5px] font-bold text-amber-300 truncate">
                    {en ? 'Endgame Goal | Hall of Prestige' : 'Эндгейм-цель | Зал престижа'}
                  </span>
                  <span className="text-[11px] font-mono-num font-extrabold text-amber-200 shrink-0 tabular-nums">
                    {pPct}%
                  </span>
                </div>
                <div className="text-xs sm:text-[13px] font-extrabold text-white truncate">
                  {en ? nextPrestige.enTitle : nextPrestige.ruTitle}
                </div>
                <div className="text-[10px] font-mono-num text-slate-400 truncate">
                  {en ? nextPrestige.enPerk : nextPrestige.ruPerk}
                </div>
                <div className="flex items-center gap-2">
                  <div className="flex-1 h-2 rounded-full bg-slate-800/90 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-[width] ${
                        canBuyPrestige ? 'bg-amber-400' : 'bg-gradient-to-r from-amber-500 to-yellow-300'
                      }`}
                      style={{ width: `${pPct}%` }}
                    />
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-lg text-[10.5px] font-mono-num font-black shrink-0 whitespace-nowrap ${
                      canBuyPrestige
                        ? 'cta-sheen bg-amber-400 text-slate-950 shadow-[0_2px_10px_rgba(245,158,11,0.3)]'
                        : 'bg-slate-800/90 text-slate-200'
                    }`}
                  >
                    {canBuyPrestige
                      ? `${en ? 'Unlock' : 'Открыть'} ${formatUsd(nextPrestige.cost, 0)}`
                      : `${formatUsd(Math.min(state.balance, nextPrestige.cost), 0)} / ${formatUsd(nextPrestige.cost, 0)}`}
                  </span>
                </div>
              </div>
            </button>
          );
        })()}

        {/* Compact 3-Row Progress List */}
        <div className="divide-y divide-slate-800/75">
          {pillars.map((p) => {
            const gate = p.nextItem
              ? getStoryPurchaseGate(state, p.gateKind, p.nextItem.id)
              : null;
            const storyAllowed = Boolean(gate?.allowed);
            const canBuyNow = Boolean(p.nextItem && storyAllowed && state.balance >= p.nextItem.price);
            const blockedByOther = Boolean(gate && !gate.allowed && gate.requiredNameRu);
            const rowPct = Math.round((p.stepIdx / Math.max(1, p.stepTotal)) * 100);

            return (
              <button
                key={p.id}
                type="button"
                onClick={() => onOpenShopCategory(p.id)}
                className="w-full min-h-[54px] px-3.5 py-2 flex items-center justify-between gap-3 text-left hover:bg-slate-900/55 active:bg-slate-900/80 transition"
              >
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  {p.id === 'housing' ? (
                    <div
                      className={`w-10 h-9 rounded-xl overflow-hidden border border-sky-500/35 bg-gradient-to-br ${getStageArt(p.currentId).fallbackBg} flex items-center justify-center shrink-0`}
                    >
                      {!homeThumbFailed ? (
                        <img
                          src={getStageArt(p.currentId).src}
                          alt={p.currentName}
                          decoding="async"
                          referrerPolicy="no-referrer"
                          onError={() => setHomeThumbFailed(true)}
                          className="w-full h-full object-cover object-center"
                        />
                      ) : (
                        <span className="text-sm">{p.currentIcon}</span>
                      )}
                    </div>
                  ) : p.id === 'cars' ? (
                    <div className="w-10 h-9 rounded-xl bg-gradient-to-b from-cyan-500/15 via-slate-900/80 to-[#050811] border border-cyan-500/30 flex items-center justify-center px-0.5 shrink-0 overflow-hidden">
                      <VehicleCardIcon carId={p.currentId} className="w-full h-full" />
                    </div>
                  ) : (
                    <div className="w-10 h-9 rounded-xl bg-gradient-to-br from-fuchsia-500/18 via-purple-900/25 to-[#070a12] border border-fuchsia-500/30 flex items-center justify-center shrink-0">
                      <ClothingItemArt itemId={p.currentId} className="w-7 h-7" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs leading-none">
                      <span className="font-extrabold text-white truncate">
                        {p.title}: <span className="text-slate-300 font-semibold">{p.currentName}</span>
                      </span>
                      <span className="text-[10px] font-mono-num font-bold text-slate-500 shrink-0">
                        {p.stepIdx}/{p.stepTotal}
                      </span>
                    </div>
                    <div className="h-1 w-full rounded-full bg-slate-900 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-emerald-500/75 transition-[width]"
                        style={{ width: `${rowPct}%` }}
                      />
                    </div>
                  </div>
                </div>

                {!p.nextItem ? (
                  <span className="min-w-[74px] inline-flex items-center justify-end gap-1 text-[11px] font-bold text-emerald-400 shrink-0">
                    <Check className="w-3.5 h-3.5 shrink-0" />
                    <span>{en ? 'Max' : 'Макс'}</span>
                  </span>
                ) : canBuyNow ? (
                  <span className="min-w-[74px] inline-flex items-center justify-center px-2.5 py-1 rounded-lg bg-emerald-500 text-slate-950 text-[11px] font-extrabold font-mono-num shrink-0 whitespace-nowrap shadow-sm shadow-emerald-950/50">
                    {formatUsd(p.nextItem.price, 0)}
                  </span>
                ) : blockedByOther ? (
                  <span className="min-w-[74px] inline-flex items-center justify-end gap-1 text-[11px] font-mono-num font-semibold text-slate-500 shrink-0">
                    <Lock className="w-3 h-3 shrink-0" />
                    <span>{formatUsd(p.nextItem.price, 0)}</span>
                  </span>
                ) : (
                  <span className="min-w-[74px] inline-flex items-center justify-end gap-0.5 text-xs font-bold font-mono-num text-slate-300 shrink-0">
                    <span>{formatUsd(p.nextItem.price, 0)}</span>
                    <ChevronRight className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export const HomePanel = React.memo(HomePanelInner, (prev, next) => {
  if (
    prev.showRewardedAdCta !== next.showRewardedAdCta ||
    prev.adsRemaining !== next.adsRemaining ||
    prev.adCooldownSec !== next.adCooldownSec ||
    prev.adBusy !== next.adBusy ||
    prev.sessionReady !== next.sessionReady ||
    prev.isTelegram !== next.isTelegram
  ) {
    return false;
  }
  const a = prev.state;
  const b = next.state;
  if (
    a.lang !== b.lang ||
    a.day !== b.day ||
    a.rentDaysLeft !== b.rentDaysLeft ||
    a.balance !== b.balance ||
    a.debt !== b.debt ||
    a.housingId !== b.housingId ||
    a.carId !== b.carId ||
    a.clothingId !== b.clothingId ||
    a.ownedClothingIds !== b.ownedClothingIds ||
    a.upgrades !== b.upgrades ||
    a.storySeenIds !== b.storySeenIds ||
    a.claimedDailyTaskIds !== b.claimedDailyTaskIds ||
    a.claimedWeeklyTaskIds !== b.claimedWeeklyTaskIds ||
    a.dailyStats !== b.dailyStats ||
    a.weeklyStats !== b.weeklyStats ||
    a.stats !== b.stats ||
    a.holdings !== b.holdings ||
    a.tutorialDone !== b.tutorialDone ||
    a.donate !== b.donate
  ) {
    return false;
  }
  if (prev.coins === next.coins) return true;
  return (
    formatUsd(getNetWorth(a, prev.coins)) === formatUsd(getNetWorth(b, next.coins)) &&
    computeHomeMarketMood(prev.coins) === computeHomeMarketMood(next.coins)
  );
});
