import React, { useState } from 'react';
import { AlertTriangle, ChevronDown, ChevronUp, ArrowUpRight, ShieldCheck } from 'lucide-react';
import { BALANCE } from '../core/balance';
import type { Coin, FuturesPosition, Lang } from '../types/game';
import { formatUsd, formatUsdUnit, getFuturesPnl } from '../utils/gameEngine';
import { CoinIcon } from './CoinIcon';

interface ActiveFuturesStripProps {
  pos: FuturesPosition;
  coins: Coin[];
  lang: Lang;
  liquidationShields?: number;
  onOpenFutures: () => void;
  onCloseFutures: () => void;
  onBreakevenFutures?: () => void;
}

const ActiveFuturesStripInner: React.FC<ActiveFuturesStripProps> = ({
  pos,
  coins,
  lang,
  liquidationShields = 0,
  onOpenFutures,
  onCloseFutures,
  onBreakevenFutures,
}) => {
  const [minimized, setMinimized] = useState(false);
  const en = lang === 'en';
  const coin = coins.find((c) => c.id === pos.coinId) || coins[0];
  const pnl = getFuturesPnl(pos, coins);
  const roe = pos.margin > 0 ? (pnl / pos.margin) * 100 : 0;

  const liqMoveFrac = Math.max(
    0.005,
    (0.95 - 2 * pos.leverage * BALANCE.futures.takerFeeRate) / Math.max(1, pos.leverage)
  );
  const liqPrice =
    pos.side === 'long'
      ? pos.entryPrice * Math.max(0.000001, 1 - liqMoveFrac)
      : pos.entryPrice * (1 + liqMoveFrac);
  const isDanger = roe <= -65;
  const isProfit = pnl >= 0;
  const isBreakevenArmed = pos.slPct !== null && pos.slPct !== undefined && pos.slPct <= 0;
  const canArmBreakeven = Boolean(onBreakevenFutures && roe >= 2 && !isBreakevenArmed);

  const slLabel =
    pos.slPct !== null && pos.slPct !== undefined
      ? pos.slPct <= 0
        ? ` | SL B/E +${Math.abs(pos.slPct)}%`
        : ` | SL -${pos.slPct}%`
      : '';

  if (minimized) {
    return (
      <div className="fixed right-2.5 bottom-[calc(62px+env(safe-area-inset-bottom))] lg:static z-[25] flex justify-end pointer-events-none">
        <div
          className={`pointer-events-auto inline-flex items-center gap-1.5 rounded-full bg-[#0b101d]/96 sm:backdrop-blur-md border px-2.5 py-1.5 shadow-[0_8px_24px_rgba(0,0,0,0.65)] ${
            isDanger
              ? 'border-rose-400/70 shadow-[0_0_18px_rgba(244,63,94,0.3)]'
              : isProfit
                ? 'border-emerald-400/50'
                : 'border-indigo-400/50'
          }`}
        >
          <button
            type="button"
            onClick={onOpenFutures}
            className="flex items-center gap-1.5 text-left"
          >
            <CoinIcon coinId={pos.coinId} className="w-4 h-4 shrink-0" />
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                pos.side === 'long' ? 'bg-emerald-400' : 'bg-rose-400'
              }`}
            />
            <span className="text-[11px] font-extrabold text-white font-mono-num whitespace-nowrap">
              {pos.coinId} x{pos.leverage}
            </span>
            <span
              className={`text-[11px] font-black font-mono-num whitespace-nowrap ${
                isProfit ? 'text-emerald-300' : 'text-rose-300'
              }`}
            >
              {isProfit ? '+' : ''}
              {formatUsd(pnl)}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setMinimized(false)}
            aria-label={en ? 'Expand position bar' : 'Развернуть панель позиции'}
            className="w-5 h-5 rounded-full bg-slate-800/90 text-slate-300 hover:text-white flex items-center justify-center shrink-0"
          >
            <ChevronUp className="w-3 h-3" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-x-2.5 bottom-[calc(60px+env(safe-area-inset-bottom))] lg:static lg:inset-x-auto lg:bottom-auto z-[25] pointer-events-none">
      <div
        className={`pointer-events-auto rounded-2xl bg-[#0b101d]/96 sm:backdrop-blur-md border px-2.5 py-1.5 shadow-[0_10px_28px_rgba(0,0,0,0.68)] flex items-center justify-between gap-2 ${
          isDanger
            ? 'border-rose-400/75 shadow-[0_0_20px_rgba(244,63,94,0.28)]'
            : isProfit
              ? 'border-emerald-400/45'
              : 'border-indigo-400/45'
        }`}
      >
        <button
          type="button"
          onClick={onOpenFutures}
          className="flex items-center gap-2 min-w-0 flex-1 text-left group"
          title={en ? 'Open Futures terminal' : 'Перейти ко фьючерсам'}
        >
          <div className="relative shrink-0">
            <CoinIcon coinId={pos.coinId} className="w-7 h-7" />
            <span
              className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border border-[#0b101d] ${
                pos.side === 'long' ? 'bg-emerald-400' : 'bg-rose-400'
              }`}
            />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 text-[11.5px] font-extrabold text-white leading-tight truncate">
              <span>
                {pos.side === 'long' ? 'LONG' : 'SHORT'} {coin?.name || pos.coinId}
              </span>
              <span className="px-1 py-0.2 rounded bg-indigo-500/20 border border-indigo-400/40 text-[10px] font-mono-num text-indigo-200 shrink-0">
                x{pos.leverage}
              </span>
              {liquidationShields > 0 && (
                <span
                  title={en ? 'Liquidation Shield armed (saves 50% margin)' : 'Щит ликвидации активен (спасёт 50% маржи)'}
                  className="px-1 py-0.2 rounded bg-cyan-500/20 border border-cyan-400/40 text-[10px] font-mono-num text-cyan-200 shrink-0"
                >
                  🛡️×{liquidationShields}
                </span>
              )}
              {isDanger && (
                <span className="inline-flex items-center gap-0.5 text-[10px] font-black text-rose-300 animate-pulse shrink-0">
                  <AlertTriangle className="w-3 h-3" />
                  <span>{en ? 'Near Liq' : 'Риск'}</span>
                </span>
              )}
              <ArrowUpRight className="w-3 h-3 text-slate-400 group-hover:text-white shrink-0" />
            </div>
            <div className="text-[10px] font-mono-num text-slate-400 truncate mt-0.5">
              ${pos.margin}<span className="mx-1 text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>{en ? 'Liq' : 'Ликв.'} {formatUsdUnit(liqPrice)}
              {pos.tpPct ? ` | TP +${pos.tpPct}%` : ''}
              {slLabel}
            </div>
          </div>
        </button>

        <div className="flex items-center gap-1.5 shrink-0">
          <div
            className={`text-right font-mono-num leading-tight ${
              isProfit ? 'text-emerald-300' : 'text-rose-400'
            }`}
          >
            <div className="text-xs font-black whitespace-nowrap">
              {isProfit ? '+' : ''}
              {formatUsd(pnl)}
            </div>
            <div className="text-[10px] font-bold whitespace-nowrap">
              {roe >= 0 ? '+' : ''}
              {roe.toFixed(1)}%
            </div>
          </div>

          {canArmBreakeven && (
            <button
              type="button"
              onClick={onBreakevenFutures}
              title={en ? 'Lock stop-loss at +0.5% net breakeven' : 'Передвинуть SL в безубыток (+0.5% ROE)'}
              className="h-8 px-2 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/55 text-emerald-100 text-[11px] font-extrabold whitespace-nowrap flex items-center gap-1 transition active:scale-95"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
              <span>B/E</span>
            </button>
          )}

          <button
            type="button"
            onClick={onCloseFutures}
            className="h-8 px-2.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/55 text-amber-100 text-[11px] font-extrabold whitespace-nowrap transition active:scale-95"
          >
            {en ? 'Close' : 'Закрыть'}
          </button>

          <button
            type="button"
            onClick={() => setMinimized(true)}
            aria-label={en ? 'Minimize position bar' : 'Свернуть панель позиции'}
            className="w-7 h-8 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-700/80 text-slate-400 hover:text-white flex items-center justify-center shrink-0 transition"
          >
            <ChevronDown className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};

export const ActiveFuturesStrip = React.memo(ActiveFuturesStripInner, (prev, next) => {
  if (
    prev.pos !== next.pos ||
    prev.lang !== next.lang ||
    prev.liquidationShields !== next.liquidationShields
  ) {
    return false;
  }
  const prevCoin = prev.coins.find((c) => c.id === prev.pos.coinId) || prev.coins[0];
  const nextCoin = next.coins.find((c) => c.id === next.pos.coinId) || next.coins[0];
  return prevCoin?.price === nextCoin?.price;
});

