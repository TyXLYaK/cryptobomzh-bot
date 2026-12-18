import React, { useMemo } from 'react';
import { TrendingDown, TrendingUp } from 'lucide-react';
import type { Lang, TradeHistoryEntry } from '../types/game';
import { formatUsd } from '../utils/gameEngine';

interface EquityCurveCardProps {
  tradeHistory: TradeHistoryEntry[];
  netWorth: number;
  peakNetWorth: number;
  lang: Lang;
}

/**
 * Compact trading equity curve rendered from the player's chronological trade journal.
 * Displays realized PnL progression with zero-line reference and key session metrics.
 */
export const EquityCurveCard: React.FC<EquityCurveCardProps> = ({
  tradeHistory,
  netWorth,
  peakNetWorth,
  lang,
}) => {
  const en = lang === 'en';

  const { points, totalPnl, bestTrade, winCount, closedCount } = useMemo(() => {
    const closed = [...tradeHistory]
      .filter((e) => typeof e.pnlUsd === 'number' && Number.isFinite(e.pnlUsd))
      .reverse(); // tradeHistory is newest-first; reverse to chronological

    let running = 0;
    let best = 0;
    let wins = 0;
    const pts: number[] = [0];
    for (const entry of closed) {
      const pnl = Number(entry.pnlUsd || 0);
      running = Number((running + pnl).toFixed(2));
      pts.push(running);
      if (pnl > best) best = pnl;
      if (pnl > 0) wins += 1;
    }

    return {
      points: pts,
      totalPnl: running,
      bestTrade: best,
      winCount: wins,
      closedCount: closed.length,
    };
  }, [tradeHistory]);

  const width = 280;
  const height = 64;
  const padX = 4;
  const padY = 6;

  const { linePath, areaPath, zeroY, positive } = useMemo(() => {
    const minVal = Math.min(0, ...points);
    const maxVal = Math.max(0, ...points);
    const span = Math.max(1, maxVal - minVal);
    const plotW = width - padX * 2;
    const plotH = height - padY * 2;

    const toX = (idx: number) =>
      points.length <= 1 ? padX + plotW : padX + (idx / (points.length - 1)) * plotW;
    const toY = (v: number) => padY + plotH - ((v - minVal) / span) * plotH;

    const coords = points.map((v, i) => `${toX(i).toFixed(1)},${toY(v).toFixed(1)}`);
    const path = `M ${coords.join(' L ')}`;
    const zY = toY(0);
    const area = `${path} L ${toX(points.length - 1).toFixed(1)},${(height - padY).toFixed(1)} L ${padX},${(height - padY).toFixed(1)} Z`;

    return {
      linePath: path,
      areaPath: area,
      zeroY: zY,
      positive: totalPnl >= 0,
    };
  }, [points, totalPnl]);

  const strokeColor = positive ? '#34d399' : '#fb7185';
  const fillStart = positive ? 'rgba(52, 211, 153, 0.28)' : 'rgba(251, 113, 133, 0.26)';
  const winRate = closedCount > 0 ? Math.round((winCount / closedCount) * 100) : 0;

  return (
    <div className="rounded-xl bg-[#070a12] border border-slate-800/90 overflow-hidden">
      <div className="px-3 py-2 bg-sky-500/[0.06] border-b border-sky-400/20 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[12.5px] font-bold text-sky-200">
          {positive ? (
            <TrendingUp className="w-3.5 h-3.5 text-sky-300 shrink-0" />
          ) : (
            <TrendingDown className="w-3.5 h-3.5 text-rose-400 shrink-0" />
          )}
          <span>{en ? 'Trading Equity Curve' : 'Кривая доходности'}</span>
        </div>
        <span
          className={`font-mono-num text-xs font-extrabold ${
            positive ? 'text-emerald-400' : 'text-rose-400'
          }`}
        >
          {totalPnl >= 0 ? '+' : ''}
          {formatUsd(totalPnl, 0)}
        </span>
      </div>

      <div className="p-3 space-y-2">

      {closedCount >= 2 ? (
        <div className="w-full h-16">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            preserveAspectRatio="none"
            className="w-full h-full overflow-visible"
            aria-label={en ? 'Trading equity sparkline' : 'График торговой доходности'}
          >
            <defs>
              <linearGradient id="equityGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={fillStart} />
                <stop offset="100%" stopColor="rgba(7, 10, 18, 0)" />
              </linearGradient>
            </defs>
            <line
              x1={padX}
              x2={width - padX}
              y1={zeroY}
              y2={zeroY}
              stroke="rgba(148, 163, 184, 0.25)"
              strokeWidth="1"
              strokeDasharray="3 3"
            />
            <path d={areaPath} fill="url(#equityGrad)" />
            <path
              d={linePath}
              fill="none"
              stroke={strokeColor}
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </div>
      ) : (
        <div className="py-2 text-center text-[11px] text-slate-500">
          {en
            ? 'Close at least 2 trades to build your equity curve.'
            : 'Закрой минимум 2 сделки, чтобы увидеть график доходности.'}
        </div>
      )}

      <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-800/70 text-[10.5px] font-mono-num text-slate-400">
        <span>
          {en ? 'Best:' : 'Рекорд:'}{' '}
          <span className="text-emerald-300 font-bold">+{formatUsd(bestTrade, 0)}</span>
        </span>
        <span>
          WR <span className="text-slate-200 font-bold">{winRate}%</span>
        </span>
        <span>
          {en ? 'Peak:' : 'Пик:'}{' '}
          <span className="text-amber-300 font-bold">{formatUsd(Math.max(netWorth, peakNetWorth), 0)}</span>
        </span>
      </div>
      </div>
    </div>
  );
};
