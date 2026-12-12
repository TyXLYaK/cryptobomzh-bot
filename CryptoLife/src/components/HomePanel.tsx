import React from 'react';
import {
  Check,
  ChevronRight,
  Compass,
  Lock,
  Target,
  TrendingUp,
  Zap,
} from 'lucide-react';
import { CARS, CLOTHES, DAILY_TASKS, HOUSING, WEEKLY_TASKS } from '../data/gameData';
import { getUnlockedStoryChapters } from '../data/storyData';
import type { Coin, GameState } from '../types/game';
import {
  canClaimStreakToday,
  formatCompactDurationRuEn,
  formatUsd,
  getCareerProgress,
  getNetWorth,
  getStoryPurchaseGate,
  getWeekendSprintInfo,
} from '../utils/gameEngine';
import { HomeScene } from './HomeScene';
import { QuickNextStepStrip, type RoadmapNavigateFn } from './NextStepCard';
import type { ShopCategory } from './ShopPanel';

interface HomePanelProps {
  state: GameState;
  coins: Coin[];
  onGoToExchange: () => void;
  onOpenShopCategory: (category: ShopCategory) => void;
  onOpenDaily: () => void;
  onOpenRoadmap: () => void;
  onNavigateRoadmap: RoadmapNavigateFn;
  onOpenStoryDiary: () => void;
}

export const HomePanel: React.FC<HomePanelProps> = ({
  state,
  coins,
  onGoToExchange,
  onOpenShopCategory,
  onOpenDaily,
  onOpenRoadmap,
  onNavigateRoadmap,
  onOpenStoryDiary,
}) => {
  const en = state.lang === 'en';
  const netWorth = getNetWorth(state, coins);
  const career = getCareerProgress(netWorth);
  const weekend = getWeekendSprintInfo();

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

  const unlockedChapters = getUnlockedStoryChapters(state);
  const seenSet = new Set(Array.isArray(state.storySeenIds) ? state.storySeenIds : []);
  const unseenStoryCount = unlockedChapters.filter((ch) => !seenSet.has(ch.id)).length;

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
    stepText: string;
    currentName: string;
    currentIcon: string;
    nextItem: { id: string; ruName: string; enName: string; price: number; icon: string } | null;
  }> = [
    {
      id: 'housing',
      gateKind: 'housing',
      title: en ? 'Housing' : 'Жильё',
      stepText: `${homeIdx + 1}/${HOUSING.length}`,
      currentName: en ? currentHome.enName : currentHome.ruName,
      currentIcon: currentHome.icon,
      nextItem: nextHome,
    },
    {
      id: 'cars',
      gateKind: 'car',
      title: en ? 'Transport' : 'Машина',
      stepText: `${carIdx + 1}/${CARS.length}`,
      currentName: en ? currentCar.enName : currentCar.ruName,
      currentIcon: currentCar.icon,
      nextItem: nextCar,
    },
    {
      id: 'clothes',
      gateKind: 'clothing',
      title: en ? 'Outfit' : 'Одежда',
      stepText: `${maxClothIdx + 1}/${CLOTHES.length}`,
      currentName: en ? currentCloth.enName : currentCloth.ruName,
      currentIcon: currentCloth.icon,
      nextItem: nextCloth,
    },
  ];

  return (
    <div className="screen-enter space-y-2.5 sm:space-y-3">
      {/* Interactive Cartoon Life Scene */}
      <HomeScene
        state={state}
        unseenStoryCount={unseenStoryCount}
        onOpenStoryDiary={onOpenStoryDiary}
        onOpenShopCategory={onOpenShopCategory}
      />

      {/* Active Weekend Sprint Compact Banner */}
      {weekend.active && (
        <button
          type="button"
          onClick={onOpenDaily}
          className="w-full rounded-xl bg-gradient-to-r from-amber-500/18 via-emerald-500/14 to-sky-500/15 border border-amber-400/50 px-3 py-2 flex items-center justify-between gap-2 text-left transition hover:border-amber-300/70 active:scale-[0.99]"
        >
          <div className="flex items-center gap-2 min-w-0">
            <Zap className="w-4 h-4 text-amber-300 shrink-0" />
            <div className="min-w-0">
              <div className="text-[11px] sm:text-xs font-extrabold text-amber-200 truncate">
                {en ? 'Weekend Sprint Active!' : 'Рывок выходного дня активен!'}
              </div>
              <div className="text-[10px] text-slate-300 truncate">
                {en
                  ? '+25% season pts · +20% quest cash · +25% P2P · +8⚡ sleep'
                  : '+25% очки сезона · +20% задания · +25% P2P · +8⚡ сон'}
              </div>
            </div>
          </div>
          <span className="text-[10px] font-mono-num font-bold text-amber-200 bg-amber-500/20 border border-amber-400/40 rounded-md px-1.5 py-0.5 shrink-0">
            {formatCompactDurationRuEn(weekend.remainingMs, en)}
          </span>
        </button>
      )}

      {/* Primary Action Strip: Exchange + Daily Quests + What's Next */}
      <div className="grid grid-cols-3 gap-2">
        <button
          type="button"
          data-tour="home-cta"
          onClick={onGoToExchange}
          className="min-h-[54px] px-2 py-2 rounded-xl bg-gradient-to-br from-emerald-500/25 via-emerald-500/15 to-teal-500/20 hover:from-emerald-500/35 hover:to-teal-500/30 border border-emerald-400/60 text-emerald-100 shadow-[0_4px_16px_rgba(16,185,129,0.2)] flex flex-col items-center justify-center gap-1 transition active:scale-[0.97]"
        >
          <TrendingUp className="w-4 h-4 text-emerald-300 shrink-0" />
          <span className="text-[11px] sm:text-xs font-extrabold tracking-tight text-center leading-tight">
            {en ? 'Exchange' : 'На Биржу'}
          </span>
        </button>

        <button
          type="button"
          onClick={onOpenDaily}
          className="relative min-h-[54px] px-2 py-2 rounded-xl bg-[#0c101b] hover:bg-slate-900 border border-slate-800 text-slate-200 flex flex-col items-center justify-center gap-1 transition active:scale-[0.97]"
        >
          <Target className="w-4 h-4 text-sky-300 shrink-0" />
          <span className="text-[11px] sm:text-xs font-bold text-center leading-tight">
            {en ? 'Daily Quests' : 'Задания'}
          </span>
          {readyTasksCount > 0 && (
            <span className="absolute top-1.5 right-1.5 px-1.5 py-0.2 rounded bg-amber-400 text-slate-950 text-[10px] font-black font-mono-num leading-tight">
              !{readyTasksCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={onOpenRoadmap}
          className="min-h-[54px] px-2 py-2 rounded-xl bg-[#0c101b] hover:bg-slate-900 border border-slate-800 text-slate-200 flex flex-col items-center justify-center gap-1 transition active:scale-[0.97]"
        >
          <Compass className="w-4 h-4 text-amber-300 shrink-0" />
          <span className="text-[11px] sm:text-xs font-bold text-center leading-tight">
            {en ? "What's next?" : 'Что дальше?'}
          </span>
        </button>
      </div>

      {/* Inline "What's next?" Actionable Next Step Card */}
      <QuickNextStepStrip
        state={state}
        coins={coins}
        onNavigate={onNavigateRoadmap}
        onOpenRoadmap={onOpenRoadmap}
      />

      {/* Clean Single-Card Social Ladder (Hairline List Rows — Zero Nested Card Clutter) */}
      <div
        data-tour="home-pillars"
        className="rounded-2xl bg-[#0c101b] border border-slate-800/90 overflow-hidden"
      >
        <div className="px-3.5 py-2.5 border-b border-slate-800/80 flex items-center justify-between gap-2">
          <div className="text-xs font-extrabold text-white flex items-center gap-1.5 min-w-0">
            <span className="shrink-0">{career.current.icon}</span>
            <span className="truncate">
              {en ? 'Social Ladder' : 'Социальная лестница'} ·{' '}
              <span className="text-emerald-300">
                {en ? career.current.enTitle : career.current.ruTitle}
              </span>
            </span>
          </div>
          <span className="text-[11px] font-mono-num font-bold text-slate-400 shrink-0">
            {totalLadderUnlocked}/{totalLadderSteps}
          </span>
        </div>

        <div className="divide-y divide-slate-800/75">
          {pillars.map((p) => {
            const gate = p.nextItem
              ? getStoryPurchaseGate(state, p.gateKind, p.nextItem.id)
              : null;
            const storyAllowed = Boolean(gate?.allowed);
            const canBuyNow = Boolean(p.nextItem && storyAllowed && state.balance >= p.nextItem.price);
            const blockedByOther = Boolean(gate && !gate.allowed && gate.requiredNameRu);

            return (
              <button
                key={p.id}
                type="button"
                onClick={() => onOpenShopCategory(p.id)}
                className="w-full min-h-[56px] px-3.5 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-slate-900/55 active:bg-slate-900/80 transition"
              >
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <div className="w-9 h-9 rounded-xl bg-[#070a12] border border-slate-800/90 flex items-center justify-center text-base shrink-0">
                    {p.currentIcon}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 text-xs leading-snug min-w-0">
                      <span className="text-slate-400 font-semibold shrink-0">{p.title}:</span>
                      <span className="font-extrabold text-white truncate">{p.currentName}</span>
                      <span className="text-[10.5px] font-mono-num font-bold text-slate-500 shrink-0">
                        {p.stepText}
                      </span>
                    </div>
                    <div className="text-[11px] leading-snug truncate mt-0.5">
                      {!p.nextItem ? (
                        <span className="text-emerald-400 font-semibold">
                          {en ? 'Max level reached' : 'Максимальный уровень'}
                        </span>
                      ) : blockedByOther && gate ? (
                        <span className="text-slate-500">
                          {en
                            ? `After: ${gate.requiredIcon || ''} ${gate.requiredNameEn}`
                            : `Сначала: ${gate.requiredIcon || ''} ${gate.requiredNameRu}`}
                        </span>
                      ) : (
                        <span className={canBuyNow ? 'text-emerald-300 font-semibold' : 'text-slate-400'}>
                          {en ? 'Next:' : 'След.:'} {p.nextItem.icon}{' '}
                          {en ? p.nextItem.enName : p.nextItem.ruName}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {!p.nextItem ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-400 shrink-0">
                    <Check className="w-3.5 h-3.5" />
                    <span>{en ? 'Max' : 'Макс'}</span>
                  </span>
                ) : canBuyNow ? (
                  <span className="px-2.5 py-1 rounded-lg bg-emerald-500 text-slate-950 text-[11px] font-extrabold font-mono-num shrink-0 whitespace-nowrap shadow-sm shadow-emerald-950/50">
                    {en ? 'Buy' : 'Купить'} {formatUsd(p.nextItem.price, 0)}
                  </span>
                ) : blockedByOther ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-mono-num font-semibold text-slate-500 shrink-0">
                    <Lock className="w-3 h-3" />
                    <span>{formatUsd(p.nextItem.price, 0)}</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-0.5 text-xs font-bold font-mono-num text-slate-300 shrink-0">
                    <span>{formatUsd(p.nextItem.price, 0)}</span>
                    <ChevronRight className="w-3.5 h-3.5 text-slate-500" />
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
