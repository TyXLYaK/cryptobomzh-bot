import React, { useState } from 'react';
import { Clock, History, ShieldAlert, TrendingDown, TrendingUp, Users, Waves } from 'lucide-react';
import type { Coin, CopyTraderId, GameState } from '../types/game';
import { BALANCE } from '../core/balance';
import {
  COPY_TRADERS,
  computeCopySessionState,
  getCopyHardCap,
  getCopyMaxStake,
  getCopyTraderDef,
  getTrader24hSummary,
  getTraderRecentTrades,
} from '../core/copytrade';
import { formatUsd, getNetWorth, getWhaleWaveState } from '../utils/gameEngine';

interface CopyTradePanelProps {
  state: GameState;
  coins: Coin[];
  nowMs: number;
  onSetStake: (amount: number) => void;
  onSetStopLoss: (slPct: number) => void;
  onStartCopy: (traderId: CopyTraderId, amount: number, stopLossPct: number) => void;
  onStopCopy: () => void;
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

export const CopyTradePanel: React.FC<CopyTradePanelProps> = ({
  state,
  coins,
  nowMs,
  onSetStake,
  onSetStopLoss,
  onStartCopy,
  onStopCopy,
}) => {
  const isEn = state.lang === 'en';
  const [selectedTraderId, setSelectedTraderId] = useState<CopyTraderId>('steady');
  const [showHistory, setShowHistory] = useState(false);

  const netWorth = getNetWorth(state, coins);
  const hardCap = getCopyHardCap(netWorth);
  const maxAllowed = getCopyMaxStake(state.balance, netWorth);
  const canAffordMin = maxAllowed >= BALANCE.copy.minStake;

  const effectiveStake = canAffordMin
    ? Math.max(
        BALANCE.copy.minStake,
        Math.min(maxAllowed, Number(state.copyStakeAmount || BALANCE.copy.minStake))
      )
    : Math.max(0, maxAllowed);

  const validSl = BALANCE.copy.validStopLosses as readonly number[];
  const stopLossPct = validSl.includes(state.copyStopLossPct) ? state.copyStopLossPct : 35;

  const selectedTrader = getCopyTraderDef(selectedTraderId);
  const whaleWave = getWhaleWaveState(nowMs);
  const netPreview = Number((effectiveStake * (1 - BALANCE.copy.entryFeeRate)).toFixed(2));
  const presetValues = [25, 50, 100];

  const activePos = state.activeCopy;
  const activeComputed = activePos ? computeCopySessionState(activePos, nowMs) : null;
  const activeTrader = activePos ? getCopyTraderDef(activePos.traderId) : null;

  return (
    <div className="screen-enter space-y-2.5 sm:space-y-3">
      {activePos && activeComputed && activeTrader ? (
        <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3.5 sm:p-4 space-y-3">
          {/* Active Session Header */}
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="text-2xl leading-none shrink-0">{activeTrader.avatar}</span>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="text-base font-extrabold text-white truncate">
                    {activeTrader.nick}
                  </span>
                  <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
                </div>
                <div className="flex items-center gap-1.5 text-[11px] text-slate-400 mt-0.5 font-mono-num flex-wrap">
                  <span className="text-rose-300 font-semibold">SL -{activePos.stopLossPct}%</span>
                  <span aria-hidden="true">·</span>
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
              className="h-full rounded-full bg-emerald-400 transition-all duration-300"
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
              <div className="text-[10px] text-slate-400 truncate">
                {isEn ? 'Invested' : 'Вложено'}
              </div>
              <div className="text-xs sm:text-sm font-bold text-slate-100 mt-0.5 truncate">
                {formatUsd(activePos.investedUsd)}
              </div>
            </div>
            <div className="rounded-xl bg-[#070a12] border border-slate-800/80 px-2.5 py-2 min-w-0">
              <div className="text-[10px] text-slate-400 truncate">
                {isEn ? 'Equity' : 'Позиция'}
              </div>
              <div className="text-xs sm:text-sm font-bold text-white mt-0.5 truncate">
                {formatUsd(activeComputed.currentEquityUsd)}
              </div>
              {activeComputed.profitShareUsd > 0 && (
                <div className="text-[10px] text-amber-300 truncate">
                  -{formatUsd(activeComputed.profitShareUsd)} {isEn ? 'fee' : 'доля'}
                </div>
              )}
            </div>
            <div className="rounded-xl bg-[#070a12] border border-slate-800/80 px-2.5 py-2 min-w-0">
              <div className="text-[10px] text-slate-400 truncate">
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
                    ? `Waiting for ${activeTrader.nick}'s first signal...`
                    : `Ожидаем первый вход ${activeTrader.nick}...`}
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
                          <span className="text-slate-400 mx-1">·</span>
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
                          {tr.whaleBoosted && <span className="ml-1">🐋</span>}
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
                        <span className="text-slate-500 mx-1">·</span>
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
                ? `Close & Collect · ${formatUsd(activeComputed.payoutUsd)}`
                : `Зафиксировать и забрать · ${formatUsd(activeComputed.payoutUsd)}`}
            </span>
          </button>
        </div>
      ) : (
        <>
          {/* Lead Traders Roster */}
          <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3.5 sm:p-4 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <Users className="w-4 h-4 text-sky-300 shrink-0" />
                  <h2 className="text-base font-extrabold text-white truncate">
                    {isEn ? 'Copy Trading' : 'Копитрейдинг'}
                  </h2>
                </div>
                <p className="text-xs text-slate-400 leading-relaxed mt-1">
                  {isEn
                    ? 'Pick a lead trader — up to 6 consecutive trades (every 30s) with Stop-Loss protection. 0.5% entry fee; profit share applies only to net gains.'
                    : 'Выбери лид-трейдера — бот повторит до 6 сделок подряд (шаг 30с) со стоп-лоссом. Вход 0.5%, доля трейдера — только с прибыли.'}
                </p>
              </div>
              <span className="text-[11px] font-mono-num text-slate-400 whitespace-nowrap shrink-0">
                {BALANCE.copy.maxTradesPerSession} × 30s
              </span>
            </div>

            {whaleWave.isActive && (
              <div className="rounded-xl bg-sky-950/35 border border-sky-400/35 px-3 py-2 flex items-center gap-2 text-xs text-sky-200">
                <Waves className="w-4 h-4 text-sky-300 shrink-0" />
                <span>
                  {isEn
                    ? `Whale Wave active on ${whaleWave.coinId} — WhaleScout gets a boosted win rate right now.`
                    : `Активна китовая волна (${whaleWave.coinId}) — у WhaleScout повышенный винрейт!`}
                </span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {COPY_TRADERS.map((trader) => {
                const isSelected = trader.id === selectedTraderId;
                const risk = getRiskMeta(trader.risk, isEn);
                const summary = getTrader24hSummary(trader.id, nowMs);
                const recent = getTraderRecentTrades(trader.id, nowMs, 4);

                return (
                  <button
                    key={trader.id}
                    type="button"
                    onClick={() => setSelectedTraderId(trader.id)}
                    className={`w-full text-left rounded-xl border p-3 transition active:scale-[0.99] space-y-2 ${
                      isSelected
                        ? 'bg-sky-500/12 border-sky-400/60'
                        : 'bg-[#070a12] border-slate-800/80 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-xl leading-none shrink-0">{trader.avatar}</span>
                        <div className="min-w-0">
                          <div className="text-sm font-extrabold text-white truncate">
                            {trader.nick}
                          </div>
                          <div className="text-[11px] text-slate-400 truncate">
                            {isEn ? trader.enRole : trader.ruRole}
                          </div>
                        </div>
                      </div>

                      <div className="text-right shrink-0 font-mono-num">
                        <div
                          className={`text-xs font-extrabold ${
                            summary.roiPct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          {summary.roiPct >= 0 ? '+' : ''}
                          {summary.roiPct.toFixed(1)}%
                        </div>
                        <div className="text-[10px] text-slate-400">WR {summary.winRatePct}%</div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 text-[11px] font-mono-num text-slate-400 flex-wrap">
                      <span className={`font-semibold ${risk.tone}`}>{risk.label}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {Math.round(trader.profitShareRate * 100)}% {isEn ? 'share' : 'доля'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>🧠 +{trader.entryStress}%</span>
                    </div>

                    <div className="flex items-center justify-between gap-1 pt-1 border-t border-slate-800/70 font-mono-num text-[10px]">
                      {recent.map((tr) => (
                        <span
                          key={tr.slotId}
                          className={`truncate ${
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
          </div>

          {/* Allocation & Stop-Loss Setup */}
          <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3.5 sm:p-4 space-y-3">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-bold text-white">
                {isEn
                  ? `Copy ${selectedTrader.nick}`
                  : `Настройка копирования · ${selectedTrader.nick}`}
              </span>
              <span className="font-mono-num text-[11px] text-slate-400">
                {isEn ? 'Avail:' : 'Доступно:'}{' '}
                <strong className="text-slate-200">{formatUsd(maxAllowed)}</strong>
              </span>
            </div>

            <p className="text-[11px] text-slate-400 leading-relaxed">
              {isEn ? selectedTrader.enStyle : selectedTrader.ruStyle}
            </p>

            {/* Stop-Loss Segmented Selector */}
            <div className="space-y-1.5">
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
              <div className="grid grid-cols-4 gap-1 flex-1 min-w-0">
                {presetValues.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    disabled={maxAllowed < preset}
                    onClick={() => onSetStake(preset)}
                    className={`h-11 rounded-xl border text-[11px] font-bold font-mono-num transition disabled:opacity-35 ${
                      effectiveStake === preset
                        ? 'bg-sky-500/20 border-sky-400/50 text-sky-100'
                        : 'bg-[#070a12] hover:bg-slate-800 border-slate-800 text-slate-300'
                    }`}
                  >
                    ${preset}
                  </button>
                ))}
                <button
                  type="button"
                  disabled={!canAffordMin}
                  onClick={() => onSetStake(maxAllowed)}
                  className="h-11 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/50 text-[11px] font-bold text-sky-200 font-mono-num whitespace-nowrap disabled:opacity-35"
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

            <div className="flex items-center justify-between text-[11px] font-mono-num text-slate-400 gap-2">
              <span className="truncate">
                {isEn ? 'Net stake (-0.5%):' : 'В работе (-0.5%):'}{' '}
                <strong className="text-slate-200">{formatUsd(netPreview)}</strong>
              </span>
              <span className="shrink-0">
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
              onClick={() => onStartCopy(selectedTrader.id, effectiveStake, stopLossPct)}
              className="w-full min-h-[46px] px-4 rounded-xl bg-sky-400 hover:bg-sky-300 text-slate-950 text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 transition active:scale-[0.98] disabled:opacity-45"
            >
              <Users className="w-4 h-4 shrink-0" />
              <span>
                {canAffordMin
                  ? isEn
                    ? `Copy ${selectedTrader.nick} · ${formatUsd(effectiveStake)}`
                    : `Копировать ${selectedTrader.nick} · ${formatUsd(effectiveStake)}`
                  : isEn
                    ? `Need at least $${BALANCE.copy.minStake}`
                    : `Нужно минимум $${BALANCE.copy.minStake}`}
              </span>
            </button>
          </div>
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
              {state.copyHistory.slice(0, 10).map((item) => {
                const trader = getCopyTraderDef(item.traderId);
                return (
                  <div
                    key={item.id}
                    className="rounded-xl bg-[#070a12] border border-slate-800/80 px-3 py-2 flex items-center justify-between gap-2 text-[11px] font-mono-num"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-white truncate">
                        {trader.avatar} {trader.nick} · {item.tradesCount}/
                        {BALANCE.copy.maxTradesPerSession}
                        {item.slTriggered && (
                          <span className="text-rose-300 ml-1.5 font-semibold">SL</span>
                        )}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        {isEn ? `D${item.day}` : `Д${item.day}`} · {item.time} ·{' '}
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
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
