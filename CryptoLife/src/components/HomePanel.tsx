import React from 'react';
import {
  Car,
  Compass,
  Home,
  Shirt,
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

  const pillars: Array<{
    id: ShopCategory;
    title: string;
    stepText: string;
    currentName: string;
    currentIcon: string;
    nextItem: { ruName: string; enName: string; price: number; icon: string } | null;
    iconNode: React.ReactNode;
    accentBorder: string;
    accentText: string;
    btnCls: string;
  }> = [
    {
      id: 'housing',
      title: en ? 'Housing' : 'Жильё',
      stepText: `${homeIdx + 1}/${HOUSING.length}`,
      currentName: en ? currentHome.enName : currentHome.ruName,
      currentIcon: currentHome.icon,
      nextItem: nextHome,
      iconNode: <Home className="w-4 h-4 text-sky-300" />,
      accentBorder: 'border-sky-500/30',
      accentText: 'text-sky-300',
      btnCls: 'bg-sky-500/18 hover:bg-sky-500/28 border-sky-400/45 text-sky-100',
    },
    {
      id: 'cars',
      title: en ? 'Transport' : 'Машина',
      stepText: `${carIdx + 1}/${CARS.length}`,
      currentName: en ? currentCar.enName : currentCar.ruName,
      currentIcon: currentCar.icon,
      nextItem: nextCar,
      iconNode: <Car className="w-4 h-4 text-emerald-300" />,
      accentBorder: 'border-emerald-500/30',
      accentText: 'text-emerald-300',
      btnCls: 'bg-emerald-500/18 hover:bg-emerald-500/28 border-emerald-400/45 text-emerald-100',
    },
    {
      id: 'clothes',
      title: en ? 'Outfit' : 'Одежда',
      stepText: `${maxClothIdx + 1}/${CLOTHES.length}`,
      currentName: en ? currentCloth.enName : currentCloth.ruName,
      currentIcon: currentCloth.icon,
      nextItem: nextCloth,
      iconNode: <Shirt className="w-4 h-4 text-fuchsia-300" />,
      accentBorder: 'border-fuchsia-500/30',
      accentText: 'text-fuchsia-300',
      btnCls: 'bg-fuchsia-500/18 hover:bg-fuchsia-500/28 border-fuchsia-400/45 text-fuchsia-100',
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

      {/* Primary Action Strip: Highlighted Exchange + Daily Quests + What's Next */}
      <div className="grid grid-cols-3 gap-2">
        <button
          type="button"
          data-tour="home-cta"
          onClick={onGoToExchange}
          className="min-h-[56px] px-2 py-2 rounded-xl bg-gradient-to-br from-emerald-500/25 via-emerald-500/15 to-teal-500/20 hover:from-emerald-500/35 hover:to-teal-500/30 border border-emerald-400/60 text-emerald-100 shadow-[0_4px_16px_rgba(16,185,129,0.2)] flex flex-col items-center justify-center gap-1 transition active:scale-[0.97]"
        >
          <TrendingUp className="w-4 h-4 text-emerald-300 shrink-0" />
          <span className="text-[11px] sm:text-xs font-extrabold tracking-tight text-center leading-tight">
            {en ? 'Exchange' : 'На Биржу'}
          </span>
        </button>

        <button
          type="button"
          onClick={onOpenDaily}
          className="relative min-h-[56px] px-2 py-2 rounded-xl bg-[#0c101b] hover:bg-slate-900 border border-slate-800 text-slate-200 flex flex-col items-center justify-center gap-1 transition active:scale-[0.97]"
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
          className="min-h-[56px] px-2 py-2 rounded-xl bg-[#0c101b] hover:bg-slate-900 border border-slate-800 text-slate-200 flex flex-col items-center justify-center gap-1 transition active:scale-[0.97]"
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

      {/* Sequential Social Ladder Cards: Housing (8) · Car (8) · Outfit (10) */}
      <div
        data-tour="home-pillars"
        className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3 space-y-2.5"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="text-xs font-extrabold text-white flex items-center gap-1.5">
            <span>{career.current.icon}</span>
            <span>
              {en ? 'Social Ladder' : 'Социальная лестница'} ·{' '}
              <span className="text-emerald-300">
                {en ? career.current.enTitle : career.current.ruTitle}
              </span>
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {pillars.map((p) => {
            const canAffordNext = p.nextItem ? state.balance >= p.nextItem.price : false;
            return (
              <div
                key={p.id}
                className={`rounded-xl bg-[#070a12] border ${p.accentBorder} p-2.5 flex flex-col justify-between gap-2`}
              >
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-1.5 text-[11px]">
                    <span className="font-bold text-slate-300 flex items-center gap-1.5">
                      {p.iconNode}
                      <span>{p.title}</span>
                    </span>
                    <span className={`font-mono-num font-bold ${p.accentText}`}>{p.stepText}</span>
                  </div>
                  <div className="text-xs font-extrabold text-white leading-snug break-words">
                    {p.currentIcon} {p.currentName}
                  </div>
                </div>

                {p.nextItem ? (
                  <button
                    type="button"
                    onClick={() => onOpenShopCategory(p.id)}
                    className={`w-full min-h-[40px] px-2.5 py-1.5 rounded-lg border text-[11px] font-extrabold flex items-center justify-between gap-2 transition active:scale-95 ${
                      canAffordNext
                        ? p.btnCls
                        : 'bg-slate-900/90 hover:bg-slate-800 border-slate-800 text-slate-400'
                    }`}
                  >
                    <span className="text-left leading-tight break-words">
                      {en ? 'Next:' : 'След.:'} {p.nextItem.icon}{' '}
                      {en ? p.nextItem.enName : p.nextItem.ruName}
                    </span>
                    <span className="font-mono-num shrink-0 text-white">
                      {formatUsd(p.nextItem.price, 0)}
                    </span>
                  </button>
                ) : (
                  <div className="min-h-[40px] px-2.5 rounded-lg bg-emerald-500/12 border border-emerald-500/30 text-emerald-300 text-[11px] font-bold flex items-center justify-center text-center">
                    {en ? 'Max Tier Reached ✓' : 'Макс. уровень открыт ✓'}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
