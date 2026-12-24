import React from 'react';
import { ArrowDown, ArrowUp, Clock } from 'lucide-react';
import { BALANCE } from '../../core/balance';
import { I18N } from '../../data/gameData';
import type {
  Coin,
  CoinId,
  GameState,
  MarketTradeTab,
  OptionDirection,
  OptionDurationSec,
  SpotOrderMode,
  SpotSide,
} from '../../types/game';
import { useClockMs } from '../../utils/clockStore';
import { formatCoinQty, formatUsd } from '../../utils/gameEngine';

const ActiveOptionCountdownBadge: React.FC<{ expiresAtMs: number; propNowMs?: number }> = React.memo(
  ({ expiresAtMs, propNowMs }) => {
    const clockNowMs = useClockMs(1000, propNowMs === undefined);
    const secLeft = Math.max(0, Math.ceil((expiresAtMs - (propNowMs ?? clockNowMs)) / 1000));
    return <span className="text-sm font-extrabold text-amber-300 shrink-0">{secLeft}s</span>;
  }
);

export interface MarketMobileStickyDockProps {
  state: GameState;
  coins: Coin[];
  activeCoin: Coin;
  propNowMs?: number;
  effectiveMarketTab: MarketTradeTab;
  effectiveSpotMode: SpotOrderMode;
  spotCooldownLeftSec: number;
  buySpotQty: number;
  sellSpotQty: number;
  spotBuyEstUsd: number;
  spotSellEstUsd: number;
  spotSellEstPnl: number | null;
  activePos: GameState['futuresPos'];
  activePosPnl: number;
  activePosRoe: number;
  effectiveFutMargin: number;
  tpInput: string;
  slInput: string;
  optMaxAllowed: number;
  optDur: OptionDurationSec;
  effectiveOptStake: number;
  onSubmitSpotOrder: (side: SpotSide) => void;
  onOpenFutures: (side: 'long' | 'short', margin: number, tpPct: number | null, slPct: number | null) => void;
  onCloseFutures: () => void;
  onOpenOption: (coinId: CoinId, direction: OptionDirection, durationSec: OptionDurationSec, stake: number) => void;
}

export const MarketMobileStickyDock: React.FC<MarketMobileStickyDockProps> = ({
  state,
  coins,
  activeCoin,
  propNowMs,
  effectiveMarketTab,
  effectiveSpotMode,
  spotCooldownLeftSec,
  buySpotQty,
  sellSpotQty,
  spotBuyEstUsd,
  spotSellEstUsd,
  spotSellEstPnl,
  activePos,
  activePosPnl,
  activePosRoe,
  effectiveFutMargin,
  tpInput,
  slInput,
  optMaxAllowed,
  optDur,
  effectiveOptStake,
  onSubmitSpotOrder,
  onOpenFutures,
  onCloseFutures,
  onOpenOption,
}) => {
  const t = I18N[state.lang];

  return (
    <div className="lg:hidden fixed inset-x-0 z-30 mobile-sticky-above-nav bg-[#0c101b] border-t border-slate-800/90 shadow-[0_-6px_22px_rgba(0,0,0,0.65)]">
      <div className="max-w-3xl mx-auto px-2.5 py-2">
        {effectiveMarketTab === 'spot' ? (
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={spotCooldownLeftSec > 0 || buySpotQty <= 0}
              onClick={() => onSubmitSpotOrder('buy')}
              className={`h-12 px-2 rounded-xl border transition active:scale-[0.98] shadow-md active:shadow-inner flex flex-col items-center justify-center leading-tight font-mono-num disabled:opacity-45 disabled:cursor-not-allowed ${
                spotCooldownLeftSec > 0
                  ? 'bg-slate-800 border-slate-700 text-slate-300'
                  : effectiveSpotMode === 'limit'
                    ? 'bg-sky-600 hover:bg-sky-500 border-sky-400 text-white shadow-sky-950/40'
                    : 'bg-emerald-600 hover:bg-emerald-500 border-emerald-400 text-white shadow-emerald-950/40'
              }`}
            >
              <span className="text-xs font-extrabold whitespace-nowrap inline-flex items-center gap-1">
                {spotCooldownLeftSec > 0 ? (
                  <>
                    <Clock className="w-3.5 h-3.5 shrink-0" />
                    <span>{spotCooldownLeftSec}{state.lang === 'en' ? 's' : 'с'}</span>
                  </>
                ) : (
                  `${
                    effectiveSpotMode === 'limit'
                      ? state.lang === 'en'
                        ? 'Limit Buy'
                        : 'Лимит Купить'
                      : state.lang === 'en'
                        ? 'Buy'
                        : 'Купить'
                  }${
                    buySpotQty > 0
                      ? ` | ${formatUsd(spotBuyEstUsd, spotBuyEstUsd >= 100 ? 0 : 2)}`
                      : ''
                  }`
                )}
              </span>
              {buySpotQty > 0 && spotCooldownLeftSec <= 0 && (
                <span className="text-[11px] text-white/90 font-bold truncate max-w-full">
                  +{formatCoinQty(buySpotQty, activeCoin.id)} {activeCoin.name}
                </span>
              )}
            </button>
            <button
              type="button"
              disabled={spotCooldownLeftSec > 0 || sellSpotQty <= 0}
              onClick={() => onSubmitSpotOrder('sell')}
              className={`h-12 px-2 rounded-xl border transition active:scale-[0.98] shadow-md active:shadow-inner flex flex-col items-center justify-center leading-tight font-mono-num disabled:opacity-40 disabled:cursor-not-allowed ${
                spotCooldownLeftSec > 0
                  ? 'bg-slate-800 border-slate-700 text-slate-300'
                  : 'bg-rose-600 hover:bg-rose-500 border-rose-400 text-white shadow-rose-950/40'
              }`}
            >
              <span className="text-xs font-extrabold whitespace-nowrap inline-flex items-center gap-1">
                {spotCooldownLeftSec > 0 ? (
                  <>
                    <Clock className="w-3.5 h-3.5 shrink-0" />
                    <span>{spotCooldownLeftSec}{state.lang === 'en' ? 's' : 'с'}</span>
                  </>
                ) : (
                  `${
                    effectiveSpotMode === 'limit'
                      ? state.lang === 'en'
                        ? 'Limit Sell'
                        : 'Лимит Продать'
                      : state.lang === 'en'
                        ? 'Sell'
                        : 'Продать'
                  }${
                    sellSpotQty > 0
                      ? ` | +${formatUsd(spotSellEstUsd, spotSellEstUsd >= 100 ? 0 : 2)}`
                      : ''
                  }`
                )}
              </span>
              {sellSpotQty > 0 && spotCooldownLeftSec <= 0 && (
                <span className="text-[11px] text-white/90 font-bold truncate max-w-full">
                  {formatCoinQty(sellSpotQty, activeCoin.id)} {activeCoin.name}
                  {spotSellEstPnl !== null
                    ? ` | ${spotSellEstPnl >= 0 ? '+' : ''}${formatUsd(
                        spotSellEstPnl,
                        Math.abs(spotSellEstPnl) >= 100 ? 0 : 2
                      )}`
                    : ''}
                </span>
              )}
            </button>
          </div>
        ) : effectiveMarketTab === 'futures' ? (
          activePos ? (
            <div className="flex items-center justify-between gap-2 h-11 px-2.5 rounded-xl bg-[#0c101b] border border-indigo-500/45">
              <div className="min-w-0 flex items-center gap-2">
                <span
                  className={`px-1.5 py-0.5 rounded text-[11px] font-extrabold shrink-0 ${
                    activePos.side === 'long'
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
                      : 'bg-rose-500/20 text-rose-300 border border-rose-400/40'
                  }`}
                >
                  {activePos.side === 'long' ? 'LONG' : 'SHORT'} x{activePos.leverage}
                </span>
                <div className="min-w-0 font-mono-num leading-tight">
                  <div className="text-[11px] font-extrabold text-white truncate">{activePos.coinId}</div>
                  <div
                    className={`text-[11px] font-extrabold truncate ${
                      activePosPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {activePosPnl >= 0 ? '+' : ''}
                    {formatUsd(activePosPnl)} ({activePosRoe >= 0 ? '+' : ''}
                    {activePosRoe.toFixed(1)}%)
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={onCloseFutures}
                className="h-9 px-3.5 rounded-lg bg-amber-500/25 hover:bg-amber-500/35 border border-amber-400/60 text-amber-100 text-xs font-extrabold whitespace-nowrap shrink-0 active:scale-95 transition"
              >
                {state.lang === 'en' ? 'Close' : 'Закрыть'}
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() =>
                  onOpenFutures(
                    'long',
                    effectiveFutMargin,
                    Number(tpInput) > 0 ? Number(tpInput) : null,
                    Number(slInput) > 0 ? Number(slInput) : null
                  )
                }
                className="h-11 rounded-xl bg-emerald-600 hover:bg-emerald-500 border border-emerald-400 text-white shadow-md shadow-emerald-950/40 transition active:scale-95 active:shadow-inner flex items-center justify-center gap-1.5 font-mono-num px-2"
              >
                <span className="text-xs font-extrabold">{t.openLong}</span>
                <span className="text-[11px] text-emerald-100 font-bold">
                  {formatUsd(effectiveFutMargin, Number.isInteger(effectiveFutMargin) ? 0 : 2)}
                </span>
              </button>
              <button
                type="button"
                onClick={() =>
                  onOpenFutures(
                    'short',
                    effectiveFutMargin,
                    Number(tpInput) > 0 ? Number(tpInput) : null,
                    Number(slInput) > 0 ? Number(slInput) : null
                  )
                }
                className="h-11 rounded-xl bg-rose-600 hover:bg-rose-500 border border-rose-400 text-white shadow-md shadow-rose-950/40 transition active:scale-95 active:shadow-inner flex items-center justify-center gap-1.5 font-mono-num px-2"
              >
                <span className="text-xs font-extrabold">{t.openShort}</span>
                <span className="text-[11px] text-rose-100 font-bold">
                  {formatUsd(effectiveFutMargin, Number.isInteger(effectiveFutMargin) ? 0 : 2)}
                </span>
              </button>
            </div>
          )
        ) : state.activeOption ? (
          (() => {
            const ao = state.activeOption;
            const oc = coins.find((c) => c.id === ao.coinId) || activeCoin;
            const winning =
              ao.direction === 'up' ? oc.price > ao.strikePrice : oc.price < ao.strikePrice;
            const isTie = oc.price === ao.strikePrice;
            return (
              <div
                className={`flex items-center justify-between gap-2 h-11 px-3 rounded-xl bg-[#0c101b] border font-mono-num ${
                  isTie
                    ? 'border-amber-400/50'
                    : winning
                      ? 'border-emerald-400/50'
                      : 'border-rose-400/50'
                }`}
              >
                <div className="flex items-center gap-1.5 min-w-0 text-xs font-extrabold">
                  <span className={ao.direction === 'up' ? 'text-emerald-300' : 'text-rose-300'}>
                    {ao.direction === 'up' ? '▲' : '▼'} {ao.coinId}
                  </span>
                  <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
                  <span className={isTie ? 'text-amber-300' : winning ? 'text-emerald-400' : 'text-rose-400'}>
                    {isTie
                      ? state.lang === 'en'
                        ? 'PUSH'
                        : 'НИЧЬЯ'
                      : winning
                        ? `+${formatUsd(ao.stake * (ao.payoutMult - 1))}`
                        : `-${formatUsd(ao.stake)}`}
                  </span>
                </div>
                <ActiveOptionCountdownBadge expiresAtMs={ao.expiresAtMs} propNowMs={propNowMs} />
              </div>
            );
          })()
        ) : (
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={optMaxAllowed < BALANCE.options.minStake}
              onClick={() => onOpenOption(activeCoin.id, 'up', optDur, effectiveOptStake)}
              className="h-11 rounded-xl bg-emerald-600 hover:bg-emerald-500 border border-emerald-400 text-white shadow-md shadow-emerald-950/40 transition flex items-center justify-center gap-1.5 font-mono-num px-2 active:scale-95 active:shadow-inner disabled:opacity-45"
            >
              <ArrowUp className="w-4 h-4 text-emerald-200 shrink-0" />
              <span className="text-xs font-extrabold">
                {state.lang === 'en' ? 'HIGHER' : 'ВЫШЕ'}
              </span>
              <span className="text-[11px] text-emerald-100 font-bold">{formatUsd(effectiveOptStake, 0)}</span>
            </button>
            <button
              type="button"
              disabled={optMaxAllowed < BALANCE.options.minStake}
              onClick={() => onOpenOption(activeCoin.id, 'down', optDur, effectiveOptStake)}
              className="h-11 rounded-xl bg-rose-600 hover:bg-rose-500 border border-rose-400 text-white shadow-md shadow-rose-950/40 transition flex items-center justify-center gap-1.5 font-mono-num px-2 active:scale-95 active:shadow-inner disabled:opacity-45"
            >
              <ArrowDown className="w-4 h-4 text-rose-200 shrink-0" />
              <span className="text-xs font-extrabold">
                {state.lang === 'en' ? 'LOWER' : 'НИЖЕ'}
              </span>
              <span className="text-[11px] text-rose-100 font-bold">{formatUsd(effectiveOptStake, 0)}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
