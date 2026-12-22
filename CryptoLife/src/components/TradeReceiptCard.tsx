import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  MessageSquare,
  Share2,
  Shield,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import { formatOrderPrice } from '../core/limitOrders';
import type { CoinId, Lang, TradeHistoryEntry } from '../types/game';
import { formatUsd } from '../utils/gameEngine';

export interface TradeReceiptData {
  id: string;
  kind: 'spot' | 'futures' | 'limit';
  coinId: CoinId;
  side: 'buy' | 'sell' | 'long' | 'short';
  qty: number;
  entryPrice?: number | null;
  exitPrice: number;
  targetPrice?: number | null;
  feePct?: number | null;
  feeUsd?: number | null;
  leverage?: number | null;
  pnlUsd: number | null;
  roiPct?: number | null;
  reasonLabel?: string | null;
  isMarketable?: boolean;
  historyEntry: TradeHistoryEntry;
}

interface TradeReceiptCardProps {
  receipt: TradeReceiptData;
  lang: Lang;
  hasOnlineSession: boolean;
  hasClan: boolean;
  onShare: (entry: TradeHistoryEntry, target: 'external' | 'global' | 'clan' | 'png') => void;
  onDismiss: () => void;
}

export const TradeReceiptCard: React.FC<TradeReceiptCardProps> = ({
  receipt,
  lang,
  hasOnlineSession,
  hasClan,
  onShare,
  onDismiss,
}) => {
  const en = lang === 'en';
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (paused) return;
    const timer = window.setTimeout(() => {
      onDismiss();
    }, 8000);
    return () => window.clearTimeout(timer);
  }, [receipt.id, paused, onDismiss]);

  const hasPnl = typeof receipt.pnlUsd === 'number' && Number.isFinite(receipt.pnlUsd);
  const pnl = hasPnl ? Number(receipt.pnlUsd) : 0;
  const isProfit = hasPnl && pnl > 0;
  const isLoss = hasPnl && pnl < 0;

  const borderCls = isLoss
    ? 'border-rose-400/55 shadow-[0_14px_38px_rgba(127,29,29,0.42),inset_0_1px_0_rgba(253,164,175,0.16)]'
    : isProfit
      ? 'border-emerald-400/55 shadow-[0_14px_38px_rgba(6,78,59,0.45),inset_0_1px_0_rgba(110,231,183,0.18)]'
      : 'border-amber-400/50 shadow-[0_14px_38px_rgba(120,53,15,0.38),inset_0_1px_0_rgba(253,230,138,0.14)]';

  const iconBoxCls = isLoss
    ? 'bg-rose-500/20 border-rose-400/45 text-rose-300'
    : isProfit
      ? 'bg-emerald-500/20 border-emerald-400/45 text-emerald-300'
      : 'bg-amber-500/20 border-amber-400/45 text-amber-300';

  const barGradient = isLoss
    ? 'from-rose-400 via-orange-400 to-amber-300'
    : isProfit
      ? 'from-emerald-400 via-teal-300 to-amber-300'
      : 'from-amber-400 via-sky-300 to-emerald-400';

  const badgeLabel =
    receipt.kind === 'futures'
      ? `${receipt.side === 'long' ? 'LONG' : 'SHORT'} ${receipt.coinId}${receipt.leverage ? ` ×${receipt.leverage}` : ''}`
      : receipt.kind === 'limit'
        ? `${en ? 'LIMIT' : 'ЛИМИТ'} ${receipt.side.toUpperCase()} ${receipt.coinId}`
        : `SPOT ${receipt.side.toUpperCase()} ${receipt.coinId}`;

  const headline =
    receipt.reasonLabel ||
    (receipt.kind === 'limit'
      ? en
        ? 'Limit filled'
        : 'Лимит исполнен'
      : isProfit
        ? en
          ? 'Trade closed in profit'
          : 'Сделка в плюс'
        : isLoss
          ? en
            ? 'Trade closed'
            : 'Сделка закрыта'
          : en
            ? 'Trade receipt'
            : 'Чек сделки');

  const showTargetVsFill =
    receipt.kind === 'limit' &&
    typeof receipt.targetPrice === 'number' &&
    receipt.targetPrice > 0;
  const showEntryVsExit =
    !showTargetVsFill &&
    typeof receipt.entryPrice === 'number' &&
    receipt.entryPrice > 0;

  const feeText = (() => {
    const parts: string[] = [];
    if (typeof receipt.feePct === 'number' && receipt.feePct > 0) {
      parts.push(`${receipt.feePct.toFixed(2).replace(/\.00$/, '')}%`);
    }
    if (typeof receipt.feeUsd === 'number' && receipt.feeUsd >= 0.01) {
      parts.push(formatUsd(receipt.feeUsd));
    }
    if (parts.length === 0) return null;
    const prefix = en ? 'fee' : 'ком.';
    return `${prefix} ${parts.join(' · ')}${receipt.isMarketable ? (en ? ' (mkt)' : ' (рынок)') : ''}`;
  })();

  return (
    <div
      role="status"
      aria-live="polite"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onTouchStart={() => setPaused(true)}
      onTouchEnd={() => setPaused(false)}
      className="fixed left-1/2 -translate-x-1/2 z-50 w-[min(93vw,390px)] pointer-events-auto animate-in fade-in slide-in-from-top-3 duration-200"
      style={{ top: 'max(68px, calc(env(safe-area-inset-top, 0px) + 64px))' }}
    >
      <div className={`relative overflow-hidden rounded-2xl bg-[#0b131f]/95 sm:backdrop-blur-md border p-3 space-y-2 ${borderCls}`}>
        {/* Top row */}
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${iconBoxCls}`}>
              {isLoss ? (
                <TrendingDown className="w-5 h-5" />
              ) : isProfit ? (
                <TrendingUp className="w-5 h-5" />
              ) : (
                <CheckCircle2 className="w-5 h-5" />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-300 tracking-tight">
                <span className={isLoss ? 'text-rose-300' : isProfit ? 'text-emerald-300' : 'text-amber-300'}>
                  {headline}
                </span>
                <span className="text-slate-500 select-none" aria-hidden="true">|</span>
                <span className="text-slate-100 font-mono-num truncate">{badgeLabel}</span>
              </div>
              {hasPnl ? (
                <div className="flex items-baseline gap-2 font-mono-num">
                  <span
                    className={`text-lg font-black leading-tight tabular-nums ${
                      isLoss ? 'text-rose-400' : isProfit ? 'text-emerald-400' : 'text-slate-200'
                    }`}
                  >
                    {pnl >= 0 ? '+' : '-'}
                    {formatUsd(Math.abs(pnl), Math.abs(pnl) < 100 ? 2 : 0)}
                  </span>
                  {typeof receipt.roiPct === 'number' &&
                    Number.isFinite(receipt.roiPct) &&
                    Math.abs(receipt.roiPct) >= 0.1 &&
                    Math.abs(receipt.roiPct) < 10000 && (
                      <span
                        className={`text-xs font-extrabold tabular-nums ${
                          receipt.roiPct >= 0 ? 'text-emerald-300/90' : 'text-rose-300/90'
                        }`}
                      >
                        {receipt.roiPct >= 0 ? '+' : ''}
                        {Math.abs(receipt.roiPct) >= 100
                          ? Math.round(receipt.roiPct)
                          : receipt.roiPct.toFixed(1)}
                        %
                      </span>
                    )}
                </div>
              ) : (
                <div className="text-sm font-black font-mono-num text-white leading-tight tabular-nums">
                  {formatOrderPrice(receipt.exitPrice)}
                </div>
              )}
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

        {/* Receipt details line: Entry/Target -> Exit + fee */}
        <div className="rounded-xl bg-slate-950/70 border border-slate-800/90 px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-[11px] font-mono-num">
          <div className="flex items-center gap-1.5 text-slate-300 min-w-0">
            {showTargetVsFill ? (
              <>
                <span className="text-slate-400">{en ? 'Target' : 'Цель'}</span>
                <span className="font-bold text-slate-200">{formatOrderPrice(receipt.targetPrice!)}</span>
                <ArrowRight className="w-3 h-3 text-slate-500 shrink-0" />
                <span className="font-extrabold text-white">{formatOrderPrice(receipt.exitPrice)}</span>
              </>
            ) : showEntryVsExit ? (
              <>
                <span className="text-slate-400">{en ? 'In' : 'Вход'}</span>
                <span className="font-bold text-slate-200">{formatOrderPrice(receipt.entryPrice!)}</span>
                <ArrowRight className="w-3 h-3 text-slate-500 shrink-0" />
                <span className="font-extrabold text-white">{formatOrderPrice(receipt.exitPrice)}</span>
              </>
            ) : (
              <>
                <span className="text-slate-400">{en ? 'Fill' : 'Курс'}</span>
                <span className="font-extrabold text-white">{formatOrderPrice(receipt.exitPrice)}</span>
              </>
            )}
          </div>
          {feeText && (
            <span className="text-[10px] text-slate-400 font-semibold whitespace-nowrap">
              {feeText}
            </span>
          )}
        </div>

        {/* Action buttons */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              onShare(receipt.historyEntry, 'external');
              onDismiss();
            }}
            className="cta-sheen flex-1 min-h-[36px] px-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black flex items-center justify-center gap-1.5 transition active:scale-[0.98]"
          >
            <Share2 className="w-3.5 h-3.5 shrink-0" />
            <span>{en ? 'Share PnL' : 'Поделиться PnL'}</span>
          </button>

          {hasOnlineSession && (
            <button
              type="button"
              onClick={() => {
                onShare(receipt.historyEntry, 'global');
                onDismiss();
              }}
              className="px-2.5 min-h-[36px] rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700/90 text-slate-200 text-xs font-bold flex items-center justify-center gap-1 transition active:scale-[0.98] shrink-0"
              title={en ? 'Post to chat' : 'Отправить в чат'}
            >
              <MessageSquare className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">{en ? 'Chat' : 'Чат'}</span>
            </button>
          )}

          {hasOnlineSession && hasClan && (
            <button
              type="button"
              onClick={() => {
                onShare(receipt.historyEntry, 'clan');
                onDismiss();
              }}
              className="px-2.5 min-h-[36px] rounded-xl bg-indigo-500/20 hover:bg-indigo-500/30 border border-indigo-400/45 text-indigo-100 text-xs font-bold flex items-center justify-center gap-1 transition active:scale-[0.98] shrink-0"
              title={en ? 'Post to clan' : 'Отправить в клан'}
            >
              <Shield className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">{en ? 'Clan' : 'Клан'}</span>
            </button>
          )}
        </div>

        <div
          key={`${receipt.id}_${paused ? 'p' : 'r'}`}
          aria-hidden="true"
          className={`absolute bottom-0 inset-x-0 h-[2.5px] bg-gradient-to-r ${barGradient} ${paused ? 'opacity-40' : 'toast-countdown'}`}
          style={!paused ? { animationDuration: '8000ms' } : undefined}
        />
      </div>
    </div>
  );
};
