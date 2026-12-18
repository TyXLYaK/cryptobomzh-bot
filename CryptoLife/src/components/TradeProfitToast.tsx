import React, { useEffect } from 'react';
import { MessageSquare, Share2, Shield, TrendingUp, X } from 'lucide-react';
import type { Lang, TradeHistoryEntry } from '../types/game';
import { formatUsd } from '../utils/gameEngine';

interface TradeProfitToastProps {
  entry: TradeHistoryEntry;
  lang: Lang;
  hasOnlineSession: boolean;
  hasClan: boolean;
  onShare: (entry: TradeHistoryEntry, target: 'external' | 'global' | 'clan') => void;
  onDismiss: () => void;
}

export const TradeProfitToast: React.FC<TradeProfitToastProps> = ({
  entry,
  lang,
  hasOnlineSession,
  hasClan,
  onShare,
  onDismiss,
}) => {
  const en = lang === 'en';
  const pnl = Number(entry.pnlUsd) || 0;

  useEffect(() => {
    const timer = window.setTimeout(() => {
      onDismiss();
    }, 6800);
    return () => window.clearTimeout(timer);
  }, [entry.id, onDismiss]);

  const kindLabel =
    entry.kind === 'futures'
      ? `${entry.side === 'long' ? 'LONG' : 'SHORT'} ${entry.coinId}${entry.leverage ? ` ×${entry.leverage}` : ''}`
      : entry.kind === 'limit'
        ? `${en ? 'LIMIT' : 'ЛИМИТ'} ${entry.coinId}`
        : `SPOT ${entry.coinId}`;

  const tradeValue = entry.qty * entry.price;
  const approxRoiPct =
    entry.kind === 'futures' && entry.leverage && tradeValue > 0
      ? (pnl / Math.max(1, tradeValue / Math.max(1, entry.leverage))) * 100
      : tradeValue > pnl && tradeValue - pnl > 0
        ? (pnl / (tradeValue - pnl)) * 100
        : null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed left-1/2 -translate-x-1/2 z-50 w-[min(92vw,376px)] pointer-events-auto animate-in fade-in slide-in-from-top-3 duration-200"
      style={{ top: 'max(68px, calc(env(safe-area-inset-top, 0px) + 64px))' }}
    >
      <div className="rounded-2xl bg-[#0b131f]/95 backdrop-blur-md border border-emerald-400/50 shadow-[0_14px_38px_rgba(6,78,59,0.45)] p-3 space-y-2.5">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/20 border border-emerald-400/45 flex items-center justify-center text-emerald-300 shrink-0">
              <TrendingUp className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-emerald-300/90 uppercase tracking-wide">
                <span>{en ? 'Profitable Trade' : 'Сделка в плюс!'}</span>
                <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
                <span className="text-slate-200 font-mono-num truncate">{kindLabel}</span>
              </div>
              <div className="flex items-baseline gap-2 font-mono-num">
                <span className="text-xl font-black text-emerald-400 leading-tight">
                  +{formatUsd(pnl, pnl < 100 ? 2 : 0)}
                </span>
                {approxRoiPct !== null && Number.isFinite(approxRoiPct) && approxRoiPct >= 0.5 && approxRoiPct < 10000 && (
                  <span className="text-xs font-extrabold text-emerald-300/90">
                    +{approxRoiPct >= 100 ? Math.round(approxRoiPct) : approxRoiPct.toFixed(1)}%
                  </span>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onDismiss}
            aria-label={en ? 'Close' : 'Закрыть'}
            className="w-7 h-7 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/80 flex items-center justify-center shrink-0 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          {hasOnlineSession && (
            <button
              type="button"
              onClick={() => {
                onShare(entry, 'global');
                onDismiss();
              }}
              className="flex-1 min-h-[34px] px-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black flex items-center justify-center gap-1.5 transition active:scale-[0.98]"
            >
              <MessageSquare className="w-3.5 h-3.5 shrink-0" />
              <span>{en ? 'To Chat' : 'В чат'}</span>
            </button>
          )}
          {hasOnlineSession && hasClan && (
            <button
              type="button"
              onClick={() => {
                onShare(entry, 'clan');
                onDismiss();
              }}
              className="flex-1 min-h-[34px] px-2.5 rounded-xl bg-indigo-500/20 hover:bg-indigo-500/30 border border-indigo-400/45 text-indigo-100 text-xs font-bold flex items-center justify-center gap-1.5 transition active:scale-[0.98]"
            >
              <Shield className="w-3.5 h-3.5 shrink-0" />
              <span>{en ? 'To Clan' : 'В клан'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              onShare(entry, 'external');
              onDismiss();
            }}
            className={`${hasOnlineSession ? 'px-2.5' : 'flex-1 px-3'} min-h-[34px] rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700/90 text-slate-200 text-xs font-bold flex items-center justify-center gap-1.5 transition active:scale-[0.98]`}
            title={en ? 'Share profit card' : 'Поделиться результатом'}
          >
            <Share2 className="w-3.5 h-3.5 shrink-0" />
            <span>{en ? 'Share' : 'Поделиться'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
