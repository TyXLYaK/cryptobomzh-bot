import React, { useMemo, useState } from 'react';
import { CalendarDays, Share2 } from 'lucide-react';
import type { TradeHistoryEntry } from '../../types/game';
import { formatUsd, getUtcDateKey } from '../../utils/gameEngine';

export interface WeeklyPnlSummaryPayload {
  totalPnlUsd: number;
  greenDays: number;
  redDays: number;
  bestDayUsd: number;
  dateRangeLabel: string;
  days: Array<{ dateKey: string; label: string; pnlUsd: number }>;
}

interface TradingPnlCalendarProps {
  lang: 'ru' | 'en';
  dailyPnlHistory?: Record<string, number>;
  tradeHistory: TradeHistoryEntry[];
  onShareWeek?: (summary: WeeklyPnlSummaryPayload) => void;
}

const SHORT_DAY_RU = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
const SHORT_DAY_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function formatDateShort(dateKey: string, en: boolean): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  if (!y || !m || !d) return dateKey;
  return en ? `${m}/${d}` : `${String(d).padStart(2, '0')}.${String(m).padStart(2, '0')}`;
}

export const TradingPnlCalendar: React.FC<TradingPnlCalendarProps> = ({
  lang,
  dailyPnlHistory,
  tradeHistory,
  onShareWeek,
}) => {
  const en = lang === 'en';
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  const cells = useMemo(() => {
    const todayMs = Date.now();
    const map: Record<string, number> = { ...(dailyPnlHistory || {}) };
    const todayKey = getUtcDateKey(todayMs);

    // Fallback: if today has no recorded entry in dailyPnlHistory yet (legacy save),
    // approximate from tradeHistory entries with numeric PnL so the calendar isn't blank.
    if (Object.keys(map).length === 0 && tradeHistory.length > 0) {
      let sum = 0;
      for (const tr of tradeHistory) {
        if (typeof tr.pnlUsd === 'number' && Number.isFinite(tr.pnlUsd)) {
          sum += tr.pnlUsd;
        }
      }
      if (sum !== 0) {
        map[todayKey] = Number(sum.toFixed(2));
      }
    }

    const out: Array<{
      dateKey: string;
      dayNum: number;
      weekdayLabel: string;
      pnlUsd: number;
      hasActivity: boolean;
      isToday: boolean;
    }> = [];

    for (let offset = 27; offset >= 0; offset--) {
      const d = new Date(todayMs - offset * 86_400_000);
      const dateKey = getUtcDateKey(d.getTime());
      const hasActivity = Object.prototype.hasOwnProperty.call(map, dateKey);
      const pnlUsd = hasActivity ? Number(map[dateKey]) || 0 : 0;
      out.push({
        dateKey,
        dayNum: d.getUTCDate(),
        weekdayLabel: (en ? SHORT_DAY_EN : SHORT_DAY_RU)[d.getUTCDay()] || '',
        pnlUsd,
        hasActivity,
        isToday: offset === 0,
      });
    }
    return out;
  }, [dailyPnlHistory, tradeHistory, en]);

  const maxAbs = useMemo(() => {
    let m = 0;
    for (const c of cells) {
      const a = Math.abs(c.pnlUsd);
      if (a > m) m = a;
    }
    return Math.max(10, m);
  }, [cells]);

  const last7 = useMemo(() => cells.slice(-7), [cells]);
  const weekSummary = useMemo<WeeklyPnlSummaryPayload>(() => {
    let totalPnlUsd = 0;
    let greenDays = 0;
    let redDays = 0;
    let bestDayUsd = 0;
    for (const c of last7) {
      totalPnlUsd += c.pnlUsd;
      if (c.pnlUsd > 0) greenDays += 1;
      else if (c.pnlUsd < 0) redDays += 1;
      if (c.pnlUsd > bestDayUsd) bestDayUsd = c.pnlUsd;
    }
    const first = last7[0]?.dateKey || '';
    const last = last7[last7.length - 1]?.dateKey || '';
    return {
      totalPnlUsd: Number(totalPnlUsd.toFixed(2)),
      greenDays,
      redDays,
      bestDayUsd: Number(bestDayUsd.toFixed(2)),
      dateRangeLabel:
        first && last
          ? `${formatDateShort(first, en)} – ${formatDateShort(last, en)}`
          : en
            ? 'Last 7 days'
            : 'Последние 7 дней',
      days: last7.map((c) => ({
        dateKey: c.dateKey,
        label: c.weekdayLabel,
        pnlUsd: c.pnlUsd,
      })),
    };
  }, [last7, en]);

  const activeCell = selectedKey ? cells.find((c) => c.dateKey === selectedKey) || null : null;
  const hasAnyData = cells.some((c) => c.hasActivity && c.pnlUsd !== 0);

  return (
    <div className="rounded-xl bg-[#070a12] border border-slate-800/80 p-2.5 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <CalendarDays className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          <span className="text-[11px] font-extrabold text-slate-200 truncate">
            {en ? '28-Day PnL Calendar' : 'Календарь PnL · 28 дней'}
          </span>
        </div>
        {onShareWeek && hasAnyData && (
          <button
            type="button"
            onClick={() => onShareWeek(weekSummary)}
            className="px-2 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/40 text-emerald-200 text-[10px] font-extrabold inline-flex items-center gap-1 shrink-0 transition active:scale-95"
          >
            <Share2 className="w-3 h-3 shrink-0" />
            <span>{en ? 'Share week' : 'Поделиться неделей'}</span>
          </button>
        )}
      </div>

      <div className="grid grid-cols-7 gap-1">
        {cells.map((cell) => {
          const intensity = cell.pnlUsd !== 0 ? Math.min(1, Math.abs(cell.pnlUsd) / maxAbs) : 0;
          let toneClass = 'bg-slate-900/90 border-slate-800/80 text-slate-500';
          if (cell.pnlUsd > 0) {
            toneClass =
              intensity >= 0.65
                ? 'bg-emerald-500/45 border-emerald-400/70 text-emerald-100'
                : intensity >= 0.3
                  ? 'bg-emerald-500/25 border-emerald-400/45 text-emerald-200'
                  : 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300';
          } else if (cell.pnlUsd < 0) {
            toneClass =
              intensity >= 0.65
                ? 'bg-rose-500/45 border-rose-400/70 text-rose-100'
                : intensity >= 0.3
                  ? 'bg-rose-500/25 border-rose-400/45 text-rose-200'
                  : 'bg-rose-500/15 border-rose-500/30 text-rose-300';
          }
          const isSelected = selectedKey === cell.dateKey;
          return (
            <button
              key={cell.dateKey}
              type="button"
              onClick={() => setSelectedKey((prev) => (prev === cell.dateKey ? null : cell.dateKey))}
              className={`h-8 rounded-md border flex flex-col items-center justify-center leading-none font-mono-num transition active:scale-95 ${toneClass} ${
                isSelected
                  ? 'ring-2 ring-sky-300/85'
                  : cell.isToday
                    ? 'ring-1 ring-amber-300/70'
                    : ''
              }`}
              title={`${cell.dateKey}: ${cell.pnlUsd >= 0 ? '+' : ''}${formatUsd(cell.pnlUsd)}`}
            >
              <span className="text-[10px] font-bold">{cell.dayNum}</span>
              {cell.pnlUsd !== 0 && (
                <span className="text-[8px] font-extrabold opacity-90 mt-0.5">
                  {cell.pnlUsd > 0 ? '+' : '-'}
                  {Math.abs(cell.pnlUsd) >= 1000
                    ? `${(Math.abs(cell.pnlUsd) / 1000).toFixed(1)}k`
                    : Math.round(Math.abs(cell.pnlUsd))}
                </span>
              )}
            </button>
          );
        })}
      </div>

      <div className="flex items-center justify-between gap-2 text-[10px] font-mono-num text-slate-400 pt-0.5">
        {activeCell ? (
          <span className="truncate">
            <strong className="text-slate-200">{formatDateShort(activeCell.dateKey, en)}</strong>:{' '}
            {activeCell.hasActivity ? (
              <strong className={activeCell.pnlUsd >= 0 ? 'text-emerald-300' : 'text-rose-300'}>
                {activeCell.pnlUsd >= 0 ? '+' : ''}
                {formatUsd(activeCell.pnlUsd)}
              </strong>
            ) : (
              <span>{en ? 'no closed trades' : 'нет закрытых сделок'}</span>
            )}
          </span>
        ) : (
          <span className="truncate">
            {en ? '7d' : '7 дн.'}:{' '}
            <strong className={weekSummary.totalPnlUsd >= 0 ? 'text-emerald-300' : 'text-rose-300'}>
              {weekSummary.totalPnlUsd >= 0 ? '+' : ''}
              {formatUsd(weekSummary.totalPnlUsd)}
            </strong>{' '}
            ({weekSummary.greenDays}+ / {weekSummary.redDays}-)
          </span>
        )}
        <span className="shrink-0 text-slate-500">
          {en ? 'Tap a day' : 'Тапни день'}
        </span>
      </div>
    </div>
  );
};
