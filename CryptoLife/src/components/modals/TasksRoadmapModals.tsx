import React, { useEffect, useState } from 'react';
import {
  Briefcase,
  Clock,
  Compass,
  DollarSign,
  Flame,
  Gamepad2,
  Handshake,
  Info,
  Package,
  Sparkles,
  Target,
  TrendingUp,
  Trophy,
  X,
  Zap,
} from 'lucide-react';
import {
  DAILY_ALL_COMPLETE_BONUS,
  DAILY_TASKS,
  I18N,
  STREAK_REWARDS,
  WEEKLY_ALL_COMPLETE_BONUS,
  WEEKLY_TASKS,
} from '../../data/gameData';
import type { CitySubtab, Coin, GameState, MarketTradeTab, SocialSubtab, TabId } from '../../types/game';
import {
  canClaimStreakToday,
  formatCompactDurationRuEn,
  getActiveDailyEvent,
  getMsUntilNextWeek,
  getMsUntilRealMidnight,
  getNextStreakDay,
  getWeekendSprintInfo,
} from '../../utils/gameEngine';
import { getDailyQuestHousingMult } from '../../core/balance';
import { InfoNotePopover } from '../InfoNotePopover';
import { RoadmapPanel } from '../NextStepCard';
import type { ShopCategory } from '../ShopPanel';
import { SwipeSheet } from '../SwipeSheet';
import { EnergyIcon, MentalIcon, StarHudIcon } from '../HudIcons';

interface DailyTasksModalProps {
  open: boolean;
  state: GameState;
  onClose: () => void;
  onClaimTask: (taskId: string) => void;
  onClaimWeeklyTask: (taskId: string) => void;
  onClaimStreak: () => void;
}

function getTaskCategoryVisual(statKey: string): {
  Icon: React.ComponentType<{ className?: string }>;
  iconCls: string;
  boxCls: string;
} {
  if (statKey.includes('trade')) {
    return { Icon: TrendingUp, iconCls: 'text-emerald-300', boxCls: 'bg-emerald-500/15 border-emerald-400/35' };
  }
  if (statKey.includes('job')) {
    return { Icon: Briefcase, iconCls: 'text-amber-300', boxCls: 'bg-amber-500/15 border-amber-400/35' };
  }
  if (statKey.includes('p2p')) {
    return { Icon: Handshake, iconCls: 'text-sky-300', boxCls: 'bg-sky-500/15 border-sky-400/35' };
  }
  if (statKey.includes('minigame')) {
    return { Icon: Gamepad2, iconCls: 'text-fuchsia-300', boxCls: 'bg-fuchsia-500/15 border-fuchsia-400/35' };
  }
  return { Icon: Target, iconCls: 'text-indigo-300', boxCls: 'bg-indigo-500/15 border-indigo-400/35' };
}

function getDailyEventStatChips(
  ev: ReturnType<typeof getActiveDailyEvent>,
  en: boolean
): Array<{ text: string; cls: string }> {
  const chips: Array<{ text: string; cls: string }> = [];
  if (ev.liquidDepthMult && ev.liquidDepthMult > 1) {
    chips.push({
      text: `+${Math.round((ev.liquidDepthMult - 1) * 100)}% 💧 ${en ? 'spot' : 'стакан'}`,
      cls: 'bg-sky-500/15 border-sky-400/35 text-sky-200',
    });
  }
  if (ev.dailyTaskCashMult && ev.dailyTaskCashMult > 1) {
    chips.push({
      text: `+${Math.round((ev.dailyTaskCashMult - 1) * 100)}% 💵 ${en ? 'quests' : 'задания'}`,
      cls: 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200',
    });
  }
  if (ev.p2pLimitMult && ev.p2pLimitMult > 1) {
    chips.push({
      text: `+${Math.round((ev.p2pLimitMult - 1) * 100)}% 🤝 P2P`,
      cls: 'bg-indigo-500/15 border-indigo-400/35 text-indigo-200',
    });
  }
  if (ev.seasonPtsMult && ev.seasonPtsMult > 1) {
    chips.push({
      text: `+${Math.round((ev.seasonPtsMult - 1) * 100)}% ⭐ pts`,
      cls: 'bg-amber-500/15 border-amber-400/35 text-amber-200',
    });
  }
  if (ev.sleepFocusBonus && ev.sleepFocusBonus > 0) {
    chips.push({
      text: `+${ev.sleepFocusBonus}⚡ 🌙`,
      cls: 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200',
    });
  }
  if (ev.sleepStressRelief && ev.sleepStressRelief > 0) {
    chips.push({
      text: `+${ev.sleepStressRelief}🧠 🌙`,
      cls: 'bg-sky-500/15 border-sky-400/35 text-sky-200',
    });
  }
  if (typeof ev.scamBonus === 'number' && ev.scamBonus !== 0) {
    const pct = Math.round(ev.scamBonus * 100);
    chips.push({
      text: `${pct > 0 ? '+' : ''}${pct}% ⚠️ P2P`,
      cls:
        pct < 0
          ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200'
          : 'bg-rose-500/15 border-rose-400/35 text-rose-200',
    });
  }
  return chips;
}

export const DailyTasksModal: React.FC<DailyTasksModalProps> = ({
  open,
  state,
  onClose,
  onClaimTask,
  onClaimWeeklyTask,
  onClaimStreak,
}) => {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [questTab, setQuestTab] = useState<'daily' | 'weekly'>('daily');
  const [showDetails, setShowDetails] = useState(false);
  useEffect(() => {
    if (!open) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 15_000);
    return () => window.clearInterval(id);
  }, [open]);

  if (!open) return null;
  const en = state.lang === 'en';
  const t = I18N[state.lang];
  const dailyEv = getActiveDailyEvent(state.day, nowMs);
  const dailyEvChips = getDailyEventStatChips(dailyEv, en);
  const weekend = getWeekendSprintInfo(nowMs);
  const resetMs = getMsUntilRealMidnight(nowMs);
  const resetText = formatCompactDurationRuEn(resetMs, en);
  const weekResetText = formatCompactDurationRuEn(getMsUntilNextWeek(nowMs), en);
  const streakAvailable = canClaimStreakToday(state, nowMs);
  const nextStreakDay = getNextStreakDay(state, nowMs);
  const nextReward = STREAK_REWARDS[nextStreakDay - 1] ?? STREAK_REWARDS[0];
  const housingQuestMult = getDailyQuestHousingMult(state.housingId);
  const taskCashMult =
    (dailyEv.dailyTaskCashMult ?? 1) *
    (weekend.active ? weekend.dailyQuestCashMult : 1) *
    housingQuestMult;
  const claimedCount = DAILY_TASKS.filter((task) => state.claimedDailyTaskIds.includes(task.id)).length;
  const allClaimed = claimedCount >= DAILY_TASKS.length;
  const readyDailyCount =
    DAILY_TASKS.filter(
      (task) => !state.claimedDailyTaskIds.includes(task.id) && (state.dailyStats[task.statKey] ?? 0) >= task.target
    ).length + (streakAvailable ? 1 : 0);

  const weeklyClaimedIds = state.claimedWeeklyTaskIds ?? [];
  const weeklyStats = state.weeklyStats ?? { tradesWeek: 0, jobsWeek: 0, p2pWeek: 0, minigamesWeek: 0 };
  const weeklyClaimedCount = WEEKLY_TASKS.filter((wt) => weeklyClaimedIds.includes(wt.id)).length;
  const allWeeklyClaimed = weeklyClaimedCount >= WEEKLY_TASKS.length;
  const readyWeeklyCount = WEEKLY_TASKS.filter(
    (wt) => !weeklyClaimedIds.includes(wt.id) && (weeklyStats[wt.statKey] ?? 0) >= wt.target
  ).length;

  return (
    <div
      onClick={(e) => e.target === e.currentTarget && onClose()}
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <SwipeSheet
        onClose={onClose}
        className="w-full sm:max-w-md max-h-[88vh] rounded-t-3xl sm:rounded-2xl bg-[#0c101b] border border-slate-700/90 flex flex-col overflow-hidden"
      >
        <div className="px-4 py-3 bg-[#070a12] border-b border-slate-800 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <Target className="w-4 h-4 text-amber-300 shrink-0" />
                <span className="font-bold text-sm text-white truncate">{t.tasksTab}</span>
                {questTab === 'daily' && housingQuestMult > 1 && (
                  <span className="px-1.5 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-400/35 text-[10px] font-mono-num font-bold text-emerald-300 shrink-0">
                    {en ? `Tier ×${housingQuestMult}` : `Жильё ×${housingQuestMult}`}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1 text-[10px] text-slate-400 font-mono-num mt-0.5">
                <Clock className="w-3 h-3 text-slate-500 shrink-0" />
                <span>
                  {questTab === 'daily'
                    ? en
                      ? `Daily reset in ${resetText}`
                      : `Сброс дня через ${resetText}`
                    : en
                      ? `Weekly reset in ${weekResetText}`
                      : `Сброс недели через ${weekResetText}`}
                </span>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setShowDetails((v) => !v)}
                aria-pressed={showDetails}
                aria-label={en ? 'Toggle quest details' : 'Показать описания'}
                className={`w-8 h-8 rounded-lg border flex items-center justify-center transition ${
                  showDetails
                    ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                    : 'bg-slate-800/90 border-slate-700/70 text-slate-400 hover:text-slate-200'
                }`}
              >
                <Info className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onClose}
                className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#0c101b] border border-slate-800/90">
            <button
              type="button"
              onClick={() => setQuestTab('daily')}
              className={`min-h-[34px] rounded-lg text-[11px] font-extrabold transition flex items-center justify-center gap-1.5 ${
                questTab === 'daily'
                  ? 'bg-emerald-500 text-slate-950'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <span>{en ? 'Daily' : 'Ежедневные'}</span>
              {readyDailyCount > 0 && (
                <span
                  className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono-num leading-none ${
                    questTab === 'daily'
                      ? 'bg-slate-950/20 text-slate-950'
                      : 'bg-emerald-500/20 text-emerald-300'
                  }`}
                >
                  {readyDailyCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setQuestTab('weekly')}
              className={`min-h-[34px] rounded-lg text-[11px] font-extrabold transition flex items-center justify-center gap-1.5 ${
                questTab === 'weekly'
                  ? 'bg-amber-400 text-slate-950'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <span>{en ? 'Weekly' : 'Недельные'}</span>
              {readyWeeklyCount > 0 && (
                <span
                  className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono-num leading-none ${
                    questTab === 'weekly'
                      ? 'bg-slate-950/20 text-slate-950'
                      : 'bg-amber-400/20 text-amber-300'
                  }`}
                >
                  {readyWeeklyCount}
                </span>
              )}
            </button>
          </div>
        </div>

        <div className="p-3.5 space-y-2.5 overflow-y-auto custom-scroll">
          {questTab === 'daily' && (
            <>
              {/* 7-Day Real Calendar Login Streak */}
              <div className="rounded-xl bg-[#070a12] border border-slate-800/90 p-2.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-white min-w-0">
                    <Flame className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    <span className="truncate">{t.streakTitle}</span>
                    <span className="px-1.5 py-0.5 rounded-md bg-amber-500/15 border border-amber-400/30 text-[10px] text-amber-300 font-mono-num shrink-0">
                      {state.loginStreak}{en ? 'd' : 'д'}
                    </span>
                  </div>
                  <span className="text-[10px] text-slate-400 font-mono-num shrink-0">
                    {streakAvailable ? (
                      <span className="text-emerald-300 font-bold">+${nextReward?.cash ?? 45}</span>
                    ) : (
                      <span className="text-emerald-400/80 font-semibold">{t.streakClaimedToday}</span>
                    )}
                  </span>
                </div>

                <div className="grid grid-cols-7 gap-1 font-mono-num">
                  {STREAK_REWARDS.map((sr) => {
                    const isNext = streakAvailable && sr.day === nextStreakDay;
                    const isClaimed = streakAvailable ? sr.day < nextStreakDay : sr.day <= nextStreakDay;
                    return (
                      <div
                        key={sr.day}
                        className={`rounded-lg py-1.5 px-0.5 text-center border text-[10px] leading-tight ${
                          isNext
                            ? 'bg-amber-500/20 border-amber-400/60 text-amber-100 font-bold'
                            : isClaimed
                              ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                              : 'bg-slate-900/70 border-slate-800 text-slate-500'
                        }`}
                      >
                        <div>{en ? `D${sr.day}` : `Д${sr.day}`}</div>
                        <div className="mt-0.5 font-bold">${sr.cash}</div>
                      </div>
                    );
                  })}
                </div>

                {streakAvailable && (
                  <button
                    type="button"
                    onClick={onClaimStreak}
                    className="w-full min-h-[38px] px-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black transition active:scale-[0.98] flex items-center justify-center gap-1.5 whitespace-nowrap"
                  >
                    <span>{t.streakClaimBtn}</span>
                    <span className="font-mono-num">+${nextReward?.cash ?? 45}</span>
                  </button>
                )}
              </div>

              {/* Daily Quests List */}
              <div className="space-y-2">
                {DAILY_TASKS.map((task) => {
                  const prog = Math.min(task.target, state.dailyStats[task.statKey] || 0);
                  const pct = Math.min(100, Math.round((prog / task.target) * 100));
                  const claimed = state.claimedDailyTaskIds.includes(task.id);
                  const canClaim = !claimed && prog >= task.target;
                  const effectiveCash = Math.round(task.rewardCash * taskCashMult);
                  const cat = getTaskCategoryVisual(task.statKey);

                  return (
                    <div
                      key={task.id}
                      className={`rounded-xl border p-2.5 space-y-2 ${
                        canClaim
                          ? 'bg-emerald-950/20 border-emerald-400/50'
                          : claimed
                            ? 'bg-[#070a12]/65 border-emerald-500/20 opacity-75'
                            : 'bg-[#070a12] border-slate-800/85'
                      }`}
                    >
                      <div className="flex items-start gap-2.5">
                        <div
                          className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${cat.boxCls}`}
                        >
                          <cat.Icon className={`w-4 h-4 ${cat.iconCls}`} />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-extrabold text-white truncate">
                              {en ? task.enTitle : task.ruTitle}
                            </span>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <span className="text-[11px] font-mono-num font-bold text-slate-300">
                                {prog}/{task.target}
                              </span>
                              <InfoNotePopover
                                title={en ? task.enTitle : task.ruTitle}
                                body={en ? task.enDesc : task.ruDesc}
                                ariaLabel={en ? 'Task details' : 'Подробнее о задании'}
                                tone="amber"
                              />
                            </div>
                          </div>
                          {showDetails && (
                            <p className="text-[11px] text-slate-400 leading-snug mt-0.5">
                              {en ? task.enDesc : task.ruDesc}
                            </p>
                          )}
                          <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden mt-1.5">
                            <div
                              className="h-full bg-gradient-to-r from-amber-400 to-emerald-400 transition-all"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] font-mono-num font-bold">
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-emerald-500/12 border border-emerald-500/25 text-emerald-300">
                          <DollarSign className="w-3 h-3 shrink-0" />
                          <span>+{effectiveCash}</span>
                        </span>
                        {taskCashMult > 1.01 && (
                          <span className="px-1.5 py-0.5 rounded-md bg-amber-500/12 border border-amber-400/30 text-amber-300">
                            +{Math.round((taskCashMult - 1) * 100)}%
                          </span>
                        )}
                        {task.rewardFocus > 0 && (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-emerald-500/10 border border-emerald-500/25 text-emerald-200">
                            <EnergyIcon className="w-3.5 h-3.5 shrink-0" />
                            <span>+{task.rewardFocus}</span>
                          </span>
                        )}
                        {task.rewardStress < 0 && (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-sky-500/12 border border-sky-400/25 text-sky-300">
                            <MentalIcon className="w-3.5 h-3.5 shrink-0" />
                            <span>+{Math.abs(task.rewardStress)}</span>
                          </span>
                        )}
                      </div>

                      {claimed ? (
                        <div className="w-full py-1.5 rounded-lg bg-slate-900/80 border border-emerald-500/25 text-[11px] text-emerald-400/90 font-bold text-center">
                          ✓ {t.claimedBadge}
                        </div>
                      ) : canClaim ? (
                        <button
                          type="button"
                          onClick={() => onClaimTask(task.id)}
                          className="w-full min-h-[38px] px-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black transition active:scale-[0.98] flex items-center justify-center gap-1.5 whitespace-nowrap"
                        >
                          <span>{t.claimRewardBtn}</span>
                          <span className="font-mono-num">+${effectiveCash}</span>
                        </button>
                      ) : null}
                    </div>
                  );
                })}
              </div>

              {/* All-Complete Daily Contract Bonus */}
              <div
                className={`rounded-xl border px-3 py-2.5 space-y-1.5 text-[11px] ${
                  allClaimed
                    ? 'bg-emerald-500/15 border-emerald-400/45 text-emerald-200'
                    : 'bg-[#070a12] border-slate-800/90 text-slate-200'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-amber-500/15 border border-amber-400/35 flex items-center justify-center shrink-0">
                      <Trophy className="w-4 h-4 text-amber-300" />
                    </div>
                    <div className="min-w-0">
                      <div className="font-bold truncate">
                        {en
                          ? `Daily Contract (${claimedCount}/${DAILY_TASKS.length})`
                          : `Бонус за все (${claimedCount}/${DAILY_TASKS.length})`}
                      </div>
                      <div className="text-[10.5px] font-mono-num font-bold flex items-center gap-1.5 flex-wrap">
                        <span className="text-emerald-300 whitespace-nowrap">+${Math.round(DAILY_ALL_COMPLETE_BONUS.cash * housingQuestMult)}</span>
                        <span className="text-slate-600">·</span>
                        <span className="inline-flex items-center gap-0.5 text-amber-300 whitespace-nowrap">
                          <span>+{DAILY_ALL_COMPLETE_BONUS.focus}</span>
                          <EnergyIcon className="w-3.5 h-3.5 shrink-0" />
                        </span>
                        <span className="text-slate-600">·</span>
                        <span className="inline-flex items-center gap-0.5 text-sky-300 whitespace-nowrap">
                          <span>+{Math.abs(DAILY_ALL_COMPLETE_BONUS.stress)}</span>
                          <MentalIcon className="w-3.5 h-3.5 shrink-0" />
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-[11px] font-extrabold whitespace-nowrap">
                      {allClaimed
                        ? en
                          ? 'Claimed ✓'
                          : 'Получено ✓'
                        : en
                          ? `Auto ${DAILY_TASKS.length}/${DAILY_TASKS.length}`
                          : `Авто ${DAILY_TASKS.length}/${DAILY_TASKS.length}`}
                    </span>
                    <InfoNotePopover
                      title={en ? 'Daily Contract Bonus' : 'Бонус за все задания'}
                      body={
                        en
                          ? 'Complete and claim all 4 daily quests before the UTC midnight reset to receive this bonus automatically.'
                          : 'Выполни и забери все 4 ежедневных задания до сброса дня, чтобы получить этот бонус автоматически.'
                      }
                      ariaLabel={en ? 'Bonus details' : 'Подробнее о бонусе'}
                      tone="amber"
                    />
                  </div>
                </div>
                {showDetails && (
                  <p className="text-[11px] text-slate-400 leading-snug">
                    {en
                      ? 'Complete and claim all 4 daily quests before the UTC midnight reset to receive this bonus automatically.'
                      : 'Выполни и забери все 4 ежедневных задания до сброса дня, чтобы получить этот бонус автоматически.'}
                  </p>
                )}
              </div>

              {/* Active Events & Special Boosts Section */}
              <div className="pt-1.5 space-y-2 border-t border-slate-800/80">
                <div className="flex items-center justify-between gap-2 px-0.5 text-xs">
                  <span className="font-extrabold text-slate-300 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                    <span>{en ? 'Active Events & Buffs' : 'События и бонусы'}</span>
                  </span>
                  {weekend.active && (
                    <span className="text-[10px] font-mono-num font-bold text-amber-300 bg-amber-500/15 border border-amber-400/30 rounded-md px-1.5 py-0.5 shrink-0">
                      {en ? 'Weekend Active' : 'Выходные'}
                    </span>
                  )}
                </div>

                {weekend.active ? (
                  <div className="rounded-xl bg-gradient-to-r from-amber-500/18 via-emerald-500/14 to-sky-500/15 border border-amber-400/50 p-2.5 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-xs font-extrabold text-amber-200 min-w-0">
                        <Zap className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                        <span className="truncate">{en ? 'Weekend Sprint' : 'Рывок выходного дня'}</span>
                      </div>
                      <span className="text-[10px] font-mono-num font-bold text-amber-200 bg-amber-500/20 border border-amber-400/40 rounded-md px-1.5 py-0.5 shrink-0">
                        {formatCompactDurationRuEn(weekend.remainingMs, en)}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5 text-[10.5px] font-mono-num font-bold">
                      <span className="px-1.5 py-0.5 rounded-md bg-amber-500/15 border border-amber-400/35 text-amber-200">
                        +25% ⭐ pts
                      </span>
                      <span className="px-1.5 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-400/35 text-emerald-200">
                        +20% 💵
                      </span>
                      <span className="px-1.5 py-0.5 rounded-md bg-indigo-500/15 border border-indigo-400/35 text-indigo-200">
                        +25% 🤝 P2P
                      </span>
                      <span className="px-1.5 py-0.5 rounded-md bg-sky-500/15 border border-sky-400/35 text-sky-200">
                        +8⚡ 🌙
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-xl bg-[#070a12] border border-slate-800/80 px-2.5 py-2 flex items-center justify-between gap-2 text-[11px]">
                    <span className="text-slate-300 font-semibold flex items-center gap-1.5 min-w-0">
                      <Zap className="w-3.5 h-3.5 text-amber-400/80 shrink-0" />
                      <span className="truncate">
                        {en ? 'Weekend Sprint (Sat–Sun)' : 'Рывок выходного дня (Сб–Вс)'}
                      </span>
                    </span>
                    <span className="text-[10px] font-mono-num text-amber-300 font-bold shrink-0">
                      {en
                        ? `in ${formatCompactDurationRuEn(weekend.nextStartsInMs, true)}`
                        : `через ${formatCompactDurationRuEn(weekend.nextStartsInMs, false)}`}
                    </span>
                  </div>
                )}

                <div className="rounded-xl bg-indigo-950/25 border border-indigo-500/30 p-2.5 space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-extrabold text-indigo-200 flex items-center gap-1.5 min-w-0">
                      <span className="shrink-0">{dailyEv.icon}</span>
                      <span className="truncate">{en ? dailyEv.enTitle : dailyEv.ruTitle}</span>
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-indigo-500/15 border border-indigo-400/30 text-[10px] font-mono-num text-indigo-200 shrink-0">
                      24h
                    </span>
                  </div>
                  {dailyEvChips.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 text-[10.5px] font-mono-num font-bold">
                      {dailyEvChips.map((chip) => (
                        <span key={chip.text} className={`px-1.5 py-0.5 rounded-md border ${chip.cls}`}>
                          {chip.text}
                        </span>
                      ))}
                    </div>
                  )}
                  {showDetails && (
                    <p className="text-[11px] text-slate-300 leading-snug">
                      {en ? dailyEv.enDesc : dailyEv.ruDesc}
                    </p>
                  )}
                </div>

                <div className="rounded-xl bg-amber-950/20 border border-amber-500/30 px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px] text-amber-100">
                  <span className="flex items-center gap-1.5 min-w-0">
                    <Package className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                    <span className="truncate">
                      {en ? '⚡ & 🧠 go to Boost Vault' : 'Награды ⚡ и 🧠 → Склад бустов'}
                    </span>
                  </span>
                  <span className="text-[10px] font-mono-num text-amber-300 shrink-0">
                    {en ? 'Top bar' : 'Тап сверху'}
                  </span>
                </div>
              </div>
            </>
          )}

          {questTab === 'weekly' && (
            <div className="space-y-2">
              <div className="rounded-xl bg-amber-950/20 border border-amber-500/30 px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px] text-amber-100/90">
                <span className="flex items-center gap-1.5 min-w-0">
                  <Clock className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                  <span className="truncate">
                    {en ? 'Mon 00:00 reset' : 'Сброс Пн 00:00'}
                  </span>
                </span>
                <span className="text-[10px] font-mono-num font-bold text-amber-200 shrink-0">
                  💵 + ⭐ pts + ⚡
                </span>
              </div>

              {WEEKLY_TASKS.map((wt) => {
                const prog = Math.min(wt.target, weeklyStats[wt.statKey] ?? 0);
                const pct = Math.min(100, Math.round((prog / wt.target) * 100));
                const claimed = weeklyClaimedIds.includes(wt.id);
                const canClaim = !claimed && prog >= wt.target;
                const cat = getTaskCategoryVisual(wt.statKey);

                return (
                  <div
                    key={wt.id}
                    className={`rounded-xl border p-2.5 space-y-2 ${
                      canClaim
                        ? 'bg-amber-950/20 border-amber-400/50'
                        : claimed
                          ? 'bg-[#070a12]/65 border-emerald-500/20 opacity-75'
                          : 'bg-[#070a12] border-slate-800/85'
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      <div
                        className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${cat.boxCls}`}
                      >
                        <cat.Icon className={`w-4 h-4 ${cat.iconCls}`} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-extrabold text-white truncate">
                            {en ? wt.enTitle : wt.ruTitle}
                          </span>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="text-[11px] font-mono-num font-bold text-slate-300">
                              {prog}/{wt.target}
                            </span>
                            <InfoNotePopover
                              title={en ? wt.enTitle : wt.ruTitle}
                              body={en ? wt.enDesc : wt.ruDesc}
                              ariaLabel={en ? 'Task details' : 'Подробнее о задании'}
                              tone="amber"
                            />
                          </div>
                        </div>
                        {showDetails && (
                          <p className="text-[11px] text-slate-400 leading-snug mt-0.5">
                            {en ? wt.enDesc : wt.ruDesc}
                          </p>
                        )}
                        <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden mt-1.5">
                          <div
                            className="h-full bg-gradient-to-r from-amber-400 to-emerald-400 transition-all"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] font-mono-num font-bold">
                      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-emerald-500/12 border border-emerald-500/25 text-emerald-300">
                        <DollarSign className="w-3 h-3 shrink-0" />
                        <span>+{wt.rewardCash}</span>
                      </span>
                      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-amber-500/12 border border-amber-400/30 text-amber-200">
                        <StarHudIcon className="w-3.5 h-3.5 shrink-0" />
                        <span>+{wt.rewardSeasonPts} pts</span>
                      </span>
                      {wt.rewardFocus > 0 && (
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-emerald-500/10 border border-emerald-500/25 text-emerald-200">
                          <EnergyIcon className="w-3.5 h-3.5 shrink-0" />
                          <span>+{wt.rewardFocus}</span>
                        </span>
                      )}
                      {wt.rewardStress < 0 && (
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-sky-500/12 border border-sky-400/25 text-sky-300">
                          <MentalIcon className="w-3.5 h-3.5 shrink-0" />
                          <span>+{Math.abs(wt.rewardStress)}</span>
                        </span>
                      )}
                    </div>

                    {claimed ? (
                      <div className="w-full py-1.5 rounded-lg bg-slate-900/80 border border-emerald-500/25 text-[11px] text-emerald-400/90 font-bold text-center">
                        ✓ {t.claimedBadge}
                      </div>
                    ) : canClaim ? (
                      <button
                        type="button"
                        onClick={() => onClaimWeeklyTask(wt.id)}
                        className="w-full min-h-[38px] px-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black transition active:scale-[0.98] flex items-center justify-center gap-1.5 whitespace-nowrap"
                      >
                        <span>{t.claimRewardBtn}</span>
                        <span className="font-mono-num">+${wt.rewardCash}</span>
                      </button>
                    ) : null}
                  </div>
                );
              })}

              <div
                className={`rounded-xl border px-3 py-2.5 space-y-1.5 text-[11px] ${
                  allWeeklyClaimed
                    ? 'bg-emerald-500/15 border-emerald-400/45 text-emerald-200'
                    : 'bg-[#070a12] border-amber-500/30 text-slate-200'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-base shrink-0">🏆</span>
                    <div className="min-w-0">
                      <div className="font-bold truncate">
                        {en
                          ? `Weekly Mega Bonus (${weeklyClaimedCount}/${WEEKLY_TASKS.length})`
                          : `Бонус недели (${weeklyClaimedCount}/${WEEKLY_TASKS.length})`}
                      </div>
                      <div className="text-[10.5px] font-mono-num font-bold flex items-center gap-1.5 flex-wrap">
                        <span className="text-emerald-300 whitespace-nowrap">+${WEEKLY_ALL_COMPLETE_BONUS.cash}</span>
                        <span className="text-slate-600">·</span>
                        <span className="text-amber-200 whitespace-nowrap">+{WEEKLY_ALL_COMPLETE_BONUS.seasonPts} pts</span>
                        <span className="text-slate-600">·</span>
                        <span className="text-amber-300 whitespace-nowrap">+{WEEKLY_ALL_COMPLETE_BONUS.focus}⚡</span>
                        <span className="text-slate-600">·</span>
                        <span className="text-sky-300 whitespace-nowrap">+{Math.abs(WEEKLY_ALL_COMPLETE_BONUS.stress)}🧠</span>
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-[11px] font-extrabold whitespace-nowrap">
                      {allWeeklyClaimed
                        ? en
                          ? 'Claimed ✓'
                          : 'Получено ✓'
                        : en
                          ? `Auto ${WEEKLY_TASKS.length}/${WEEKLY_TASKS.length}`
                          : `Авто ${WEEKLY_TASKS.length}/${WEEKLY_TASKS.length}`}
                    </span>
                    <InfoNotePopover
                      title={en ? '🏆 Weekly Mega Bonus' : '🏆 Бонус недели'}
                      body={
                        en
                          ? 'Complete and claim all 3 weekly quests before Monday 00:00 UTC to get this bonus automatically.'
                          : 'Выполни и забери все 3 недельных задания до понедельника 00:00, чтобы получить этот бонус автоматически.'
                      }
                      ariaLabel={en ? 'Weekly bonus details' : 'Подробнее о бонусе недели'}
                      tone="amber"
                    />
                  </div>
                </div>
                {showDetails && (
                  <p className="text-[11px] text-slate-400 leading-snug">
                    {en
                      ? 'Complete and claim all 3 weekly quests before Monday 00:00 UTC to get this bonus automatically.'
                      : 'Выполни и забери все 3 недельных задания до понедельника 00:00, чтобы получить этот бонус автоматически.'}
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      </SwipeSheet>
    </div>
  );
};

interface RoadmapModalProps {
  open: boolean;
  state: GameState;
  coins: Coin[];
  onClose: () => void;
  onNavigate: (
    tab: TabId,
    citySubtab?: CitySubtab,
    socialSubtab?: SocialSubtab,
    extra?: { marketTab?: MarketTradeTab; shopCategory?: ShopCategory }
  ) => void;
}

export const RoadmapModal: React.FC<RoadmapModalProps> = ({
  open,
  state,
  coins,
  onClose,
  onNavigate,
}) => {
  if (!open) return null;
  const t = I18N[state.lang];

  return (
    <div
      onClick={(e) => e.target === e.currentTarget && onClose()}
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <SwipeSheet
        onClose={onClose}
        className="w-full sm:max-w-lg max-h-[88vh] rounded-t-3xl sm:rounded-2xl bg-[#0c101b] border border-slate-700/90 flex flex-col overflow-hidden"
      >
        <div className="px-4 py-3 bg-[#070a12] border-b border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Compass className="w-4 h-4 text-emerald-400" />
            <span className="font-bold text-sm text-white">{t.roadmapTab}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3.5 overflow-y-auto custom-scroll">
          <RoadmapPanel
            state={state}
            coins={coins}
            onNavigate={(tab, citySubtab, socialSubtab, extra) => {
              onClose();
              onNavigate(tab, citySubtab, socialSubtab, extra);
            }}
          />
        </div>
      </SwipeSheet>
    </div>
  );
};
