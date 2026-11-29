import React from 'react';
import { Banknote, ChevronRight, Handshake, Target, TrendingUp } from 'lucide-react';
import { DAILY_TASKS, I18N } from '../data/gameData';
import type { Coin, GameState, TabId } from '../types/game';
import { canClaimStreakToday } from '../utils/gameEngine';

interface NextStepCardProps {
  state: GameState;
  coins: Coin[];
  onNavigate: (tab: TabId) => void;
  onOpenDaily: () => void;
}

export const NextStepCard: React.FC<NextStepCardProps> = ({
  state,
  coins,
  onNavigate,
  onOpenDaily,
}) => {
  const t = I18N[state.lang];
  const en = state.lang === 'en';
  const hasHoldings = coins.some((c) => Number(state.holdings[c.id] || 0) > 0);
  const readyTasks = DAILY_TASKS.filter(
    (task) => !state.claimedDailyTaskIds.includes(task.id) && state.dailyStats[task.statKey] >= task.target
  ).length;
  const readyCount = readyTasks + (canClaimStreakToday(state) ? 1 : 0);

  let icon: React.ReactNode = <TrendingUp className="w-4 h-4 text-emerald-300" />;
  let hint: string;
  let cta: string;
  let onClick: () => void = () => onNavigate('market');

  if (state.debt > 0) {
    icon = <Banknote className="w-4 h-4 text-rose-300" />;
    hint = en
      ? `You owe ${'$'}${Math.round(state.debt)} and it grows 5% per day.`
      : `Ты должен ${'$'}${Math.round(state.debt)}, долг растёт 5% в день.`;
    cta = en ? 'Repay' : 'Погасить';
    onClick = () => onNavigate('loan');
  } else if (!hasHoldings && state.balance < 10) {
    icon = <Banknote className="w-4 h-4 text-sky-300" />;
    hint = en
      ? 'Low on cash — earn your first dollars with a side job.'
      : 'Мало денег — заработай первые доллары на подработке.';
    cta = en ? 'Earn' : 'Заработать';
    onClick = () => onNavigate('loan');
  } else if (!hasHoldings) {
    hint = en
      ? 'Buy your first coin to start building a portfolio.'
      : 'Купи первую монету, чтобы начать собирать портфель.';
    cta = en ? 'To Market' : 'На рынок';
    onClick = () => onNavigate('market');
  } else if (readyCount > 0) {
    icon = <Target className="w-4 h-4 text-amber-300" />;
    hint = en
      ? `${readyCount} reward${readyCount > 1 ? 's' : ''} ready to claim in daily tasks.`
      : `Готово к получению наград: ${readyCount}.`;
    cta = en ? 'Claim' : 'Забрать';
    onClick = onOpenDaily;
  } else {
    icon = <Handshake className="w-4 h-4 text-indigo-300" />;
    hint = en
      ? 'Looking for cheaper coins? Head to the P2P exchange and buy below market.'
      : 'Хочешь монеты дешевле? Загляни в Обмен (P2P) и купи ниже рынка.';
    cta = en ? 'To P2P' : 'В Обмен';
    onClick = () => onNavigate('p2p');
  }

  return (
    <div className="rounded-2xl bg-gradient-to-r from-emerald-950/45 to-[#0c101b] border border-emerald-500/30 p-2.5 flex items-center gap-2.5">
      <div className="w-9 h-9 rounded-xl bg-emerald-500/12 border border-emerald-400/30 flex items-center justify-center shrink-0">
        {icon}
      </div>
      <div className="min-w-0 flex-1">
        <div className="text-[10px] uppercase tracking-wide text-emerald-400/80 font-bold">
          {t.nbaTitle}
        </div>
        <div className="text-xs text-slate-200 leading-snug">{hint}</div>
      </div>
      <button
        type="button"
        onClick={onClick}
        className="shrink-0 h-9 px-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 active:scale-95 text-slate-950 text-xs font-extrabold flex items-center gap-1 transition"
      >
        <span className="whitespace-nowrap">{cta}</span>
        <ChevronRight className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};
