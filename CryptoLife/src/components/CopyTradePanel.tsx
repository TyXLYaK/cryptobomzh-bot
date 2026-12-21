import React, { useMemo, useState } from 'react';
import {
  Clock,
  History,
  ShieldAlert,
  TrendingDown,
  TrendingUp,
  Trophy,
  User,
  Users,
} from 'lucide-react';
import type { Coin, CopyTraderProfile, GameState } from '../types/game';
import type { LeaderRow } from '../utils/api/transport';
import { useClockMs } from '../utils/clockStore';
import { EnergyIcon, MentalIcon } from './HudIcons';
import { RankBadge, RankPill } from './RankBadge';
import { BALANCE } from '../core/balance';
import {
  buildCopyTraderFromLeaderRow,
  computeCopySessionState,
  getCopyHardCap,
  getCopyMaxStake,
  getCopyStyleParams,
  getTraderPreviewTrades,
  normalizeCopyStyle,
  normalizeFavCoins,
} from '../core/copytrade';
import {
  formatUsd,
  getActionFocusCost,
  getCosmeticDef,
  getNetWorth,
  getShopBonuses,
  getStatusModifiers,
} from '../utils/gameEngine';
import { AvatarDisplay } from './AvatarDisplay';

interface CopyTradePanelProps {
  state: GameState;
  coins: Coin[];
  nowMs?: number;
  liveTop?: LeaderRow[] | null;
  liveCopyTraders?: CopyTraderProfile[] | null;
  onSetStake: (amount: number) => void;
  onSetStopLoss: (slPct: number) => void;
  onStartCopy: (trader: CopyTraderProfile, amount: number, stopLossPct: number) => void;
  onStopCopy: () => void;
  onInspectPlayer?: (player: {
    id: string;
    nick: string;
    avatar: string;
    isPlayer: boolean;
    isOnline?: boolean;
    tag?: string;
  }) => void;
  onOpenTop?: () => void;
}

function getRiskMeta(risk: 'low' | 'medium' | 'high', isEn: boolean) {
  if (risk === 'low') {
    return {
      label: isEn ? 'Low risk' : 'Низкий риск',
      tone: 'text-emerald-400',
    };
  }
  if (risk === 'medium') {
    return {
      label: isEn ? 'Medium risk' : 'Средний риск',
      tone: 'text-amber-300',
    };
  }
  return {
    label: isEn ? 'High risk' : 'Высокий риск',
    tone: 'text-rose-400',
  };
}

const CopyTradePanelInner: React.FC<CopyTradePanelProps> = ({
  state,
  coins,
  nowMs: propNowMs,
  liveTop,
  liveCopyTraders,
  onSetStake,
  onSetStopLoss,
  onStartCopy,
  onStopCopy,
  onInspectPlayer,
  onOpenTop,
}) => {
  const isEn = state.lang === 'en';
  const [selectedTraderId, setSelectedTraderId] = useState<string>('');
  const [showHistory, setShowHistory] = useState(false);
  const clockNowMs = useClockMs(state.activeCopy ? 1000 : 15_000, propNowMs === undefined);
  const nowMs = propNowMs ?? clockNowMs;
  const traderRefreshBucket = Math.floor(nowMs / 30_000);

  const topTraders: CopyTraderProfile[] = useMemo(() => {
    if (liveCopyTraders && liveCopyTraders.length > 0) {
      return liveCopyTraders;
    }
    if (liveTop && liveTop.length > 0) {
      const mapped: CopyTraderProfile[] = [];
      liveTop.forEach((row, idx) => {
        if (!row.isPlayer) {
          mapped.push(buildCopyTraderFromLeaderRow(row, idx + 1, nowMs));
        }
      });
      return mapped;
    }
    return [];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveCopyTraders, liveTop, traderRefreshBucket]);

  const selectedTrader = useMemo(() => {
    if (topTraders.length === 0) return null;
    return topTraders.find((t) => t.id === selectedTraderId) || topTraders[0];
  }, [topTraders, selectedTraderId]);

  const netWorth = getNetWorth(state, coins);
  const hardCap = getCopyHardCap(netWorth, state.housingId);
  const maxAllowed = getCopyMaxStake(state.balance, netWorth, state.housingId);
  const canAffordMin = maxAllowed >= BALANCE.copy.minStake;

  const effectiveStake = canAffordMin
    ? Math.max(
        BALANCE.copy.minStake,
        Math.min(maxAllowed, Number(state.copyStakeAmount || BALANCE.copy.minStake))
      )
    : Math.max(0, maxAllowed);

  const validSl = BALANCE.copy.validStopLosses as readonly number[];
  const stopLossPct = validSl.includes(state.copyStopLossPct) ? state.copyStopLossPct : 35;

  const m = getStatusModifiers(state);
  const sb = getShopBonuses(state, nowMs);
  const effFeeRate = Math.min(0.1, BALANCE.copy.entryFeeRate + m.derivateFeeAdd);
  const copyFocusCost = getActionFocusCost(state, BALANCE.focusCosts.copyStart);
  const netPreview = Number((effectiveStake * (1 - effFeeRate)).toFixed(2));
  const presetValues = [25, 50, 100];

  const activePos = state.activeCopy;
  const activeComputed = activePos ? computeCopySessionState(activePos, nowMs) : null;

  return (
    <div className="screen-enter space-y-2.5 sm:space-y-3">
      {activePos && activeComputed ? (
        <div
          data-tour="copy-controls"
          className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3.5 sm:p-4 space-y-3"
        >
          {/* Active Session Header */}
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-slate-900 border border-slate-700/80 overflow-hidden shrink-0">
                <AvatarDisplay avatar={activePos.traderAvatar || '👤'} emojiClassName="text-xl" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="text-xs font-mono-num font-bold text-amber-300 shrink-0">
                    #{activePos.traderRank || 1}
                  </span>
                  <span className="text-base font-extrabold text-white truncate">
                    {activePos.traderNick || activePos.traderId}
                  </span>
                  {activePos.traderTag && (
                    <span className="text-[11px] font-mono-num text-indigo-300 shrink-0">
                      [{activePos.traderTag}]
                    </span>
                  )}
                  <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
                </div>
                <div className="flex items-center gap-1.5 text-[11px] text-slate-400 mt-0.5 font-mono-num flex-wrap">
                  <span className="text-rose-300 font-semibold">SL -{activePos.stopLossPct}%</span>
                  <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
                  <span>
                    {Math.round(activePos.profitShareRate * 100)}%{' '}
                    {isEn ? 'profit share' : 'с прибыли'}
                  </span>
                </div>
              </div>
            </div>

            <div className="text-right shrink-0 font-mono-num">
              <div className="text-[11px] font-bold text-emerald-300 flex items-center justify-end gap-1 whitespace-nowrap">
                <Clock className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {activeComputed.tradesDone}/{activeComputed.maxTrades}{' '}
                  {isEn ? 'trades' : 'сделок'}
                </span>
              </div>
              <div className="text-sm font-extrabold text-white mt-0.5">
                {activeComputed.isFinished
                  ? isEn
                    ? 'Settling...'
                    : 'Закрытие...'
                  : `${activeComputed.nextTradeSecLeft}s`}
              </div>
            </div>
          </div>

          {/* Session Progress Bar */}
          <div className="h-1.5 rounded-full bg-slate-800/90 overflow-hidden">
            <div
              className="h-full rounded-full bg-emerald-400 transition-[width] duration-300"
              style={{
                width: `${Math.max(
                  6,
                  Math.round((activeComputed.tradesDone / activeComputed.maxTrades) * 100)
                )}%`,
              }}
            />
          </div>

          {/* Metrics Grid */}
          <div className="grid grid-cols-3 gap-2 font-mono-num">
            <div className="rounded-xl bg-[#070a12] border border-slate-800/80 px-2.5 py-2 min-w-0">
              <div className="text-[10px] text-slate-400 leading-tight">
                {isEn ? 'Invested' : 'Вложено'}
              </div>
              <div className="text-xs sm:text-sm font-bold text-slate-100 mt-0.5 tabular-nums">
                {formatUsd(activePos.investedUsd)}
              </div>
            </div>
            <div className="rounded-xl bg-[#070a12] border border-slate-800/80 px-2.5 py-2 min-w-0">
              <div className="text-[10px] text-slate-400 leading-tight">
                {isEn ? 'Equity' : 'Позиция'}
              </div>
              <div className="text-xs sm:text-sm font-bold text-white mt-0.5 tabular-nums">
                {formatUsd(activeComputed.currentEquityUsd)}
              </div>
              {activeComputed.profitShareUsd > 0 && (
                <div className="text-[10px] text-amber-300 leading-tight">
                  -{formatUsd(activeComputed.profitShareUsd)} {isEn ? 'fee' : 'доля'}
                </div>
              )}
            </div>
            <div className="rounded-xl bg-[#070a12] border border-slate-800/80 px-2.5 py-2 min-w-0">
              <div className="text-[10px] text-slate-400 leading-tight">
                {isEn ? 'Net PnL' : 'Чистыми'}
              </div>
              <div
                className={`text-xs sm:text-sm font-extrabold mt-0.5 truncate ${
                  activeComputed.pnlUsd >= 0 ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {activeComputed.pnlUsd >= 0 ? '+' : '-'}
                {formatUsd(Math.abs(activeComputed.pnlUsd))}
              </div>
              <div
                className={`text-[10px] truncate ${
                  activeComputed.roiPct >= 0 ? 'text-emerald-300' : 'text-rose-300'
                }`}
              >
                {activeComputed.roiPct >= 0 ? '+' : ''}
                {activeComputed.roiPct.toFixed(1)}%
              </div>
            </div>
          </div>

          {/* Live Copied Trades Feed */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-bold text-slate-300">
              <span>{isEn ? 'Copied Trades Feed' : 'Лента сделок трейдера'}</span>
              <span className="font-mono-num text-slate-400">
                {isEn ? 'Every 30s' : 'Шаг 30с'}
              </span>
            </div>

            {activeComputed.executedTrades.length === 0 ? (
              <div className="rounded-xl bg-[#070a12] border border-slate-800/80 px-3 py-3 text-xs text-slate-400 flex items-center justify-between gap-2">
                <span>
                  {isEn
                    ? `Waiting for ${activePos.traderNick}'s next entry...`
                    : `Ожидаем первый вход ${activePos.traderNick}...`}
                </span>
                <span className="font-mono-num font-bold text-emerald-300 shrink-0">
                  {activeComputed.nextTradeSecLeft}s
                </span>
              </div>
            ) : (
              <div className="space-y-1.5">
                {activeComputed.executedTrades.map((tr) => {
                  const coinMeta = coins.find((c) => c.id === tr.coinId);
                  return (
                    <div
                      key={tr.slotId}
                      className="rounded-xl bg-[#070a12] border border-slate-800/80 px-3 py-2 flex items-center justify-between gap-2 text-xs font-mono-num"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-sm leading-none shrink-0">
                          {coinMeta?.icon || '🪙'}
                        </span>
                        <div className="min-w-0 truncate">
                          <span className="font-bold text-white">{tr.coinId}</span>
                          <span className="mx-1 text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
                          <span
                            className={
                              tr.side === 'SHORT'
                                ? 'text-rose-300 font-semibold'
                                : tr.side === 'LONG'
                                  ? 'text-emerald-300 font-semibold'
                                  : 'text-sky-300 font-semibold'
                            }
                          >
                            {tr.side}
                            {tr.leverage > 1 ? ` x${tr.leverage}` : ''}
                          </span>
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <span
                          className={`font-extrabold ${
                            tr.returnPct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          {tr.returnPct >= 0 ? '+' : ''}
                          {tr.returnPct.toFixed(2)}%
                        </span>
                        <span className="mx-1 text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
                        <span
                          className={
                            tr.pnlUsd >= 0 ? 'text-emerald-300' : 'text-rose-300'
                          }
                        >
                          {tr.pnlUsd >= 0 ? '+' : '-'}
                          {formatUsd(Math.abs(tr.pnlUsd))}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onStopCopy}
            className={`w-full min-h-[48px] px-4 rounded-xl text-sm font-extrabold flex items-center justify-center gap-2 transition active:scale-[0.98] ${
              activeComputed.pnlUsd >= 0
                ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                : 'bg-rose-500/85 hover:bg-rose-500 text-white'
            }`}
          >
            {activeComputed.pnlUsd >= 0 ? (
              <TrendingUp className="w-4 h-4 shrink-0" />
            ) : (
              <TrendingDown className="w-4 h-4 shrink-0" />
            )}
            <span>
              {isEn
                ? `Close & Collect | ${formatUsd(activeComputed.payoutUsd)}`
                : `Зафиксировать и забрать | ${formatUsd(activeComputed.payoutUsd)}`}
            </span>
          </button>
        </div>
      ) : (
        <>
          {/* Top Leaderboard Traders Roster */}
          <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3.5 sm:p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Users className="w-4 h-4 text-sky-300 shrink-0" />
                <h2 className="text-sm sm:text-base font-extrabold text-white truncate">
                  {isEn ? 'Copy Top Traders' : 'Копитрейд из Топа'}
                </h2>
              </div>
              <span className="text-[11px] font-mono-num text-slate-400 whitespace-nowrap shrink-0">
                {BALANCE.copy.maxTradesPerSession} × 30s | SL
              </span>
            </div>

            {topTraders.length === 0 ? (
              <div
                data-tour="copy-empty"
                className="rounded-xl bg-[#070a12] border border-slate-800/80 p-4 text-center space-y-2.5"
              >
                <Trophy className="w-6 h-6 text-amber-300 mx-auto" />
                <div className="text-xs font-bold text-slate-200">
                  {isEn
                    ? 'No other traders in the Top yet'
                    : 'В Топе пока нет других трейдеров'}
                </div>
                {onOpenTop && (
                  <button
                    type="button"
                    onClick={onOpenTop}
                    className="min-h-[40px] px-4 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/45 text-amber-200 text-xs font-bold inline-flex items-center gap-1.5 transition"
                  >
                    <Trophy className="w-3.5 h-3.5" />
                    <span>{isEn ? 'Open Top Leaderboard' : 'Открыть Топ'}</span>
                  </button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {topTraders.slice(0, 8).map((trader, idx) => {
                  const isSelected = selectedTrader?.id === trader.id;
                  const style = normalizeCopyStyle(trader.style);
                  const params = getCopyStyleParams(style);
                  const risk = getRiskMeta(params.risk, isEn);
                  const cos = getCosmeticDef(trader.cosmeticId);
                  const favCoins = normalizeFavCoins(trader.favCoins, trader.id);
                  const previewTrades =
                    trader.recentTrades && trader.recentTrades.length > 0
                      ? trader.recentTrades.slice(0, 4)
                      : getTraderPreviewTrades(trader.id, style, favCoins, nowMs, 4);

                  return (
                    <button
                      key={trader.id}
                      type="button"
                      data-tour={idx === 0 ? 'copy-leaders' : undefined}
                      onClick={() => setSelectedTraderId(trader.id)}
                      className={`w-full text-left rounded-xl border p-3 transition active:scale-[0.99] space-y-2 ${
                        isSelected
                          ? 'bg-sky-500/12 border-sky-400/60'
                          : 'bg-[#070a12] border-slate-800/80 hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <RankBadge rank={trader.rank} size="sm" />
                          <span className="relative w-8 h-8 shrink-0">
                            <span
                              className={`w-8 h-8 rounded-lg bg-slate-900 border overflow-hidden flex items-center justify-center ${cos.ringClass}`}
                            >
                              <AvatarDisplay avatar={trader.avatar} emojiClassName="text-base" />
                            </span>
                            {trader.isOnline && (
                              <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-400 border-2 border-[#070a12]" />
                            )}
                          </span>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1 min-w-0">
                              <span className="text-sm font-extrabold text-white truncate">
                                {trader.nick}
                              </span>
                              {trader.tag && (
                                <span className="text-[10px] font-mono-num text-indigo-300 shrink-0">
                                  [{trader.tag}]
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-400 truncate">
                              {isEn ? params.enLabel : params.ruLabel}
                            </div>
                          </div>
                        </div>

                        <div className="text-right shrink-0 font-mono-num">
                          <div className="text-xs font-extrabold text-white">
                            {trader.points.toLocaleString('en-US')} pts
                          </div>
                          <div className="text-[10px] text-emerald-300">
                            WR {trader.winRatePct}%
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 text-[11px] font-mono-num text-slate-400 flex-wrap">
                        <span className={`font-semibold ${risk.tone}`}>{risk.label}</span>
                        <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
                        <span>
                          {Math.round(trader.profitShareRate * 100)}%{' '}
                          {isEn ? 'share' : 'доля'}
                        </span>
                        <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
                        <span className="text-sky-300 font-bold whitespace-nowrap inline-flex items-center gap-0.5">
                          <MentalIcon className="w-3 h-3 shrink-0" />
                          <span>-{Math.max(1, Math.round(trader.entryStress * sb.stressMult * m.stressGainMult))}</span>
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 pt-1 border-t border-slate-800/70 font-mono-num text-[10px]">
                        {previewTrades.map((tr, idx) => (
                          <span
                            key={`${trader.id}_${idx}_${tr.coinId}`}
                            className={`whitespace-nowrap ${
                              tr.returnPct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                            }`}
                          >
                            {tr.coinId} {tr.returnPct >= 0 ? '+' : ''}
                            {tr.returnPct.toFixed(1)}%
                          </span>
                        ))}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Allocation & Stop-Loss Setup */}
          {selectedTrader && (
            <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3.5 sm:p-4 space-y-3">
              <div className="flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <RankPill rank={selectedTrader.rank} />
                  <span className="font-bold text-white truncate">
                    {isEn ? `Copy ${selectedTrader.nick}` : `Копировать ${selectedTrader.nick}`}
                  </span>
                  {onInspectPlayer && /^\d+$/.test(selectedTrader.id) && (
                    <button
                      type="button"
                      onClick={() =>
                        onInspectPlayer({
                          id: selectedTrader.id,
                          nick: selectedTrader.nick,
                          avatar: selectedTrader.avatar,
                          isPlayer: false,
                          ...(typeof selectedTrader.isOnline === 'boolean'
                            ? { isOnline: selectedTrader.isOnline }
                            : {}),
                        })
                      }
                      className="text-[11px] text-sky-300 hover:text-sky-200 inline-flex items-center gap-1 shrink-0"
                    >
                      <User className="w-3 h-3" />
                      <span>{isEn ? 'Profile' : 'Профиль'}</span>
                    </button>
                  )}
                </div>
                <span className="font-mono-num text-[11px] text-slate-400 shrink-0">
                  {isEn ? 'Avail:' : 'Доступно:'}{' '}
                  <strong className="text-slate-200">{formatUsd(maxAllowed)}</strong>
                </span>
              </div>

              <div className="text-[11px] font-mono-num text-slate-400 flex items-center gap-1.5 flex-wrap">
                <span>
                  {isEn ? 'Pairs:' : 'Монеты:'}{' '}
                  <strong className="text-slate-200">
                    {normalizeFavCoins(selectedTrader.favCoins, selectedTrader.id).join(' | ')}
                  </strong>
                </span>
                {selectedTrader.netWorth > 0 && (
                  <>
                    <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
                    <span>
                      {isEn ? 'Net worth:' : 'Капитал:'}{' '}
                      <strong className="text-slate-200">
                        {formatUsd(selectedTrader.netWorth, 0)}
                      </strong>
                    </span>
                  </>
                )}
              </div>

              {/* Stop-Loss Segmented Selector */}
              <div className="space-y-1.5" data-tour="copy-controls">
                <div className="flex items-center justify-between text-[11px] text-slate-400">
                  <span className="flex items-center gap-1 font-semibold text-slate-300">
                    <ShieldAlert className="w-3.5 h-3.5 text-rose-300 shrink-0" />
                    <span>{isEn ? 'Session Stop-Loss' : 'Стоп-лосс сессии'}</span>
                  </span>
                  <span className="font-mono-num">
                    {isEn ? 'Auto-exit at' : 'Авто-выход при'} -{stopLossPct}%
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {validSl.map((sl) => (
                    <button
                      key={sl}
                      type="button"
                      onClick={() => onSetStopLoss(sl)}
                      className={`min-h-[40px] rounded-xl border text-xs font-bold font-mono-num transition ${
                        stopLossPct === sl
                          ? 'bg-rose-500/20 border-rose-400/55 text-rose-200'
                          : 'bg-[#070a12] hover:bg-slate-800 border-slate-800 text-slate-300'
                      }`}
                    >
                      -{sl}%
                    </button>
                  ))}
                </div>
              </div>

              {/* Stake Amount Controls */}
              <div className="flex items-center gap-1.5">
                <div className="relative w-[108px] sm:w-[126px] shrink-0">
                  <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] font-bold text-slate-400 pointer-events-none">
                    $
                  </span>
                  <input
                    type="number"
                    min={BALANCE.copy.minStake}
                    max={Math.max(BALANCE.copy.minStake, maxAllowed)}
                    step={5}
                    value={effectiveStake || ''}
                    onChange={(e) => onSetStake(Math.max(0, Number(e.target.value) || 0))}
                    aria-label={isEn ? 'Copy allocation amount' : 'Сумма копитрейда'}
                    className="w-full h-11 rounded-xl bg-[#070a12] border border-slate-700/90 pl-5 pr-2 text-xs font-bold text-white focus:outline-none focus:border-sky-400 font-mono-num"
                  />
                </div>
                <div className="grid grid-cols-4 gap-0.5 p-0.5 rounded-xl bg-[#070a12] ring-1 ring-slate-800/80 flex-1 min-w-0">
                  {presetValues.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      disabled={maxAllowed < preset}
                      onClick={() => onSetStake(preset)}
                      className={`h-10 rounded-lg text-[11px] font-mono-num transition disabled:opacity-35 ${
                        effectiveStake === preset
                          ? 'bg-sky-500/20 text-sky-50 font-bold ring-1 ring-sky-400/60 shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_0_12px_rgba(56,189,248,0.16)]'
                          : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/50 font-semibold'
                      }`}
                    >
                      ${preset}
                    </button>
                  ))}
                  <button
                    type="button"
                    disabled={!canAffordMin}
                    onClick={() => onSetStake(maxAllowed)}
                    className={`h-10 rounded-lg text-[11px] font-mono-num whitespace-nowrap transition disabled:opacity-35 ${
                      canAffordMin && effectiveStake === maxAllowed && !presetValues.includes(effectiveStake)
                        ? 'bg-sky-500/20 text-sky-50 font-bold ring-1 ring-sky-400/60 shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_0_12px_rgba(56,189,248,0.16)]'
                        : 'text-slate-300 hover:text-white hover:bg-slate-800/50 font-semibold'
                    }`}
                  >
                    MAX
                  </button>
                </div>
              </div>

              <input
                type="range"
                min={canAffordMin ? BALANCE.copy.minStake : 0}
                max={Math.max(BALANCE.copy.minStake, maxAllowed)}
                step={1}
                disabled={!canAffordMin}
                value={canAffordMin ? effectiveStake : 0}
                onChange={(e) => onSetStake(Number(e.target.value) || 0)}
                className="w-full accent-sky-400 cursor-pointer h-1.5 rounded-lg bg-slate-800 block"
              />

              <div className="rounded-xl bg-[#070a12] border border-slate-800/90 px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-x-2.5 gap-y-1 text-[11px] font-mono-num">
                <div className="flex items-center flex-wrap gap-x-2.5 gap-y-0.5 min-w-0">
                  <span className="inline-flex items-center gap-1 whitespace-nowrap">
                    <span className="text-slate-400 font-semibold">
                      {isEn ? 'Fee' : 'Комиссия'}
                    </span>
                    <strong className="text-amber-300 font-extrabold">
                      {(effFeeRate * 100).toFixed(1)}%
                    </strong>
                    {effectiveStake > 0 && (
                      <span className="text-amber-200/90 font-bold">
                        (-{formatUsd(Math.max(0, effectiveStake - netPreview), 2)})
                      </span>
                    )}
                  </span>
                  <span className="inline-flex items-center gap-1 whitespace-nowrap">
                    <span className="text-slate-400 font-semibold">
                      {isEn ? 'Net' : 'В работе'}
                    </span>
                    <strong className="text-white font-extrabold">{formatUsd(netPreview)}</strong>
                  </span>
                </div>
                <span className="text-slate-300 font-semibold shrink-0">
                  {isEn ? 'Cap:' : 'Лимит:'} ${hardCap} (40%)
                </span>
              </div>

              <button
                type="button"
                disabled={
                  !canAffordMin ||
                  effectiveStake < BALANCE.copy.minStake ||
                  effectiveStake > maxAllowed
                }
                onClick={() => onStartCopy(selectedTrader, effectiveStake, stopLossPct)}
                className="w-full min-h-[46px] px-4 rounded-xl bg-sky-400 hover:bg-sky-300 text-slate-950 text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 transition active:scale-[0.98] disabled:opacity-45"
              >
                <Users className="w-4 h-4 shrink-0" />
                <span className="inline-flex items-center gap-1.5 flex-wrap justify-center">
                  {canAffordMin ? (
                    <>
                      <span>
                        {isEn
                          ? `Copy ${selectedTrader.nick} | ${formatUsd(effectiveStake)}`
                          : `Копировать ${selectedTrader.nick} | ${formatUsd(effectiveStake)}`}
                      </span>
                      <span className="opacity-60">|</span>
                      <span className="inline-flex items-center gap-0.5">
                        <EnergyIcon className="w-3.5 h-3.5 shrink-0" />
                        <span>-{copyFocusCost}</span>
                      </span>
                    </>
                  ) : isEn ? (
                    `Need at least $${BALANCE.copy.minStake}`
                  ) : (
                    `Нужно минимум $${BALANCE.copy.minStake}`
                  )}
                </span>
              </button>
            </div>
          )}
        </>
      )}

      {/* Copy History */}
      {state.copyHistory.length > 0 && (
        <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3.5 space-y-2">
          <button
            type="button"
            onClick={() => setShowHistory((v) => !v)}
            className="w-full min-h-[40px] flex items-center justify-between text-xs font-bold text-slate-300 hover:text-white transition"
          >
            <span className="flex items-center gap-1.5">
              <History className="w-3.5 h-3.5 text-sky-300" />
              <span>{isEn ? 'Copy Trading History' : 'История копитрейдинга'}</span>
            </span>
            <span className="font-mono-num text-[11px] text-slate-400">
              {showHistory ? '▲' : '▼'} {state.copyHistory.length}
            </span>
          </button>

          {showHistory && (
            <div className="space-y-1.5 pt-1">
              {state.copyHistory.slice(0, 10).map((item) => (
                <div
                  key={item.id}
                  className="rounded-xl bg-[#070a12] border border-slate-800/80 px-3 py-2 flex items-center justify-between gap-2 text-[11px] font-mono-num"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-white truncate">
                      #{item.traderRank || 1} {item.traderNick || item.traderId} |{' '}
                      {item.tradesCount}/{BALANCE.copy.maxTradesPerSession}
                      {item.slTriggered && (
                        <span className="text-rose-300 ml-1.5 font-semibold">SL</span>
                      )}
                    </div>
                    <div className="text-[10px] text-slate-400">
                      {isEn ? `D${item.day}` : `Д${item.day}`} | {item.time} |{' '}
                      {formatUsd(item.investedUsd)} → {formatUsd(item.payoutUsd)}
                    </div>
                  </div>
                  <span
                    className={`font-extrabold shrink-0 ${
                      item.pnlUsd >= 0 ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {item.pnlUsd >= 0 ? '+' : '-'}
                    {formatUsd(Math.abs(item.pnlUsd))}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export const CopyTradePanel = React.memo(CopyTradePanelInner, (prev, next) => {
  if (
    prev.nowMs !== next.nowMs ||
    prev.liveTop !== next.liveTop ||
    prev.liveCopyTraders !== next.liveCopyTraders
  ) {
    return false;
  }
  const a = prev.state;
  const b = next.state;
  if (
    a.lang !== b.lang ||
    a.balance !== b.balance ||
    a.day !== b.day ||
    Math.round(a.focus) !== Math.round(b.focus) ||
    Math.round(a.stress) !== Math.round(b.stress) ||
    a.housingId !== b.housingId ||
    a.carId !== b.carId ||
    a.clothingId !== b.clothingId ||
    a.ownedClothingIds !== b.ownedClothingIds ||
    a.upgrades !== b.upgrades ||
    a.clanUpgrades !== b.clanUpgrades ||
    a.customSyndicate !== b.customSyndicate ||
    a.syndicateId !== b.syndicateId ||
    a.donate !== b.donate ||
    a.activeCopy !== b.activeCopy ||
    a.copyHistory !== b.copyHistory ||
    a.copyStakeAmount !== b.copyStakeAmount ||
    a.copyStopLossPct !== b.copyStopLossPct ||
    a.holdings !== b.holdings ||
    a.stats !== b.stats
  ) {
    return false;
  }
  if (prev.coins === next.coins) return true;
  return formatUsd(getNetWorth(a, prev.coins)) === formatUsd(getNetWorth(b, next.coins));
});
