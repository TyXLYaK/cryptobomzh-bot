import React, { useState } from 'react';
import { ArrowDown, ArrowUp, ChevronDown } from 'lucide-react';
import { BALANCE } from '../../core/balance';
import { getOptionHardCap, getOptionPayoutMult } from '../../core/options';
import type { I18N } from '../../data/gameData';
import type { Coin, CoinId, GameState, OptionDirection, OptionDurationSec } from '../../types/game';
import {
  formatUsd,
  formatUsdUnit,
  getActionFocusCost,
  type getShopBonuses,
  type getStatusModifiers,
} from '../../utils/gameEngine';
import { CoinIcon } from '../CoinIcon';
import { useClockMs } from '../../utils/clockStore';
import { EnergyIcon, MentalIcon } from '../HudIcons';
import { InfoNotePopover } from '../InfoNotePopover';

export interface MarketOptionsTabProps {
  state: GameState;
  t: (typeof I18N)['ru'];
  coins: Coin[];
  activeCoin: Coin;
  nowMs?: number;
  netWorth: number;
  optDur: OptionDurationSec;
  optMaxAllowed: number;
  effectiveOptStake: number;
  m: ReturnType<typeof getStatusModifiers>;
  sb: ReturnType<typeof getShopBonuses>;
  tourSandboxActive: boolean;
  onSelectCoin: (id: CoinId) => void;
  onOpenOption: (coinId: CoinId, direction: OptionDirection, durationSec: OptionDurationSec, stake: number) => void;
  onSetOptionStake: (stake: number) => void;
  onSetOptionDuration: (dur: OptionDurationSec) => void;
}

const MarketOptionsTabInner: React.FC<MarketOptionsTabProps> = ({
  state,
  t,
  coins,
  activeCoin,
  nowMs: propNowMs,
  netWorth,
  optDur,
  optMaxAllowed,
  effectiveOptStake,
  m,
  sb,
  tourSandboxActive,
  onSelectCoin,
  onOpenOption,
  onSetOptionStake,
  onSetOptionDuration,
}) => {
  const [showHistory, setShowHistory] = useState(false);
  const clockNowMs = useClockMs(state.activeOption ? 1000 : 15_000, propNowMs === undefined);
  const nowMs = propNowMs ?? clockNowMs;
  const optHardCap = getOptionHardCap(netWorth, state.housingId);
  const dur = optDur;
  const p30 = getOptionPayoutMult(30, activeCoin.id, nowMs, m.optionPayoutPenalty);
  const p60 = getOptionPayoutMult(60, activeCoin.id, nowMs, m.optionPayoutPenalty);
  const activePayout = dur === 30 ? p30 : p60;
  const optFocusCost = getActionFocusCost(
    state,
    dur === 30 ? BALANCE.focusCosts.option30s : BALANCE.focusCosts.option60s
  );
  const optStressGain = Math.max(
    1,
    Math.round(
      (dur === 30 ? BALANCE.options.entryStress30s : BALANCE.options.entryStress60s) *
        sb.stressMult *
        m.stressGainMult
    )
  );
  const estPayout = Number((effectiveOptStake * activePayout.mult).toFixed(2));
  const estProfit = Number((estPayout - effectiveOptStake).toFixed(2));
  const activeOpt = state.activeOption;
  const optCoin = activeOpt
    ? coins.find((c) => c.id === activeOpt.coinId) || activeCoin
    : activeCoin;
  const optSecLeft = activeOpt
    ? Math.max(0, Math.ceil((activeOpt.expiresAtMs - nowMs) / 1000))
    : 0;
  const optProgressPct = activeOpt
    ? Math.min(
        100,
        Math.max(
          0,
          Math.round(
            ((nowMs - activeOpt.openedAtMs) /
              Math.max(1000, activeOpt.durationSec * 1000)) *
              100
          )
        )
      )
    : 0;
  const optWinning = activeOpt
    ? activeOpt.direction === 'up'
      ? optCoin.price > activeOpt.strikePrice
      : optCoin.price < activeOpt.strikePrice
    : false;
  const optIsTie = activeOpt ? optCoin.price === activeOpt.strikePrice : false;
  const optDeltaPct =
    activeOpt && activeOpt.strikePrice > 0
      ? ((optCoin.price - activeOpt.strikePrice) / activeOpt.strikePrice) * 100
      : 0;

  return (
    <div className="space-y-1">
      {activeOpt ? (
        <div
          data-tour="market-options-dur"
          className={`rounded-xl bg-[#070a12] border p-2 space-y-1.5 ${
            optIsTie
              ? 'border-amber-400/50'
              : optWinning
                ? 'border-emerald-400/50'
                : 'border-rose-400/50'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <CoinIcon coinId={optCoin.id} className="w-4 h-4" />
              <span className="text-xs font-extrabold text-white">{optCoin.name}</span>
              <span
                className={`px-1.5 py-0.5 rounded-md text-[11px] font-extrabold border shrink-0 whitespace-nowrap ${
                  activeOpt.direction === 'up'
                    ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                    : 'bg-rose-500/20 border-rose-400/50 text-rose-200'
                }`}
              >
                {activeOpt.direction === 'up'
                  ? state.lang === 'en'
                    ? '▲ HIGHER'
                    : '▲ ВЫШЕ'
                  : state.lang === 'en'
                    ? '▼ LOWER'
                    : '▼ НИЖЕ'}
              </span>
              <span className="text-[11px] font-mono-num text-slate-400 whitespace-nowrap">
                {activeOpt.durationSec}s | x{activeOpt.payoutMult.toFixed(2)}
              </span>
            </div>
            <span className="text-sm font-extrabold font-mono-num text-amber-300 shrink-0">
              {optSecLeft}s
            </span>
          </div>

          <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
            <div
              className={`h-full transition-[width] duration-300 ${
                optIsTie ? 'bg-amber-400' : optWinning ? 'bg-emerald-400' : 'bg-rose-400'
              }`}
              style={{ width: `${optProgressPct}%` }}
            />
          </div>

          <div className="grid grid-cols-3 gap-1.5 text-[11px] font-mono-num pt-0.5">
            <div className="rounded-lg bg-slate-900/50 px-2 py-1">
              <div className="text-[11px] text-slate-400 leading-tight">
                {state.lang === 'en' ? 'Strike' : 'Страйк'}
              </div>
              <div className="font-bold text-slate-100 truncate">
                {formatUsdUnit(activeOpt.strikePrice)}
              </div>
            </div>
            <div className="rounded-lg bg-slate-900/50 px-2 py-1">
              <div className="text-[11px] text-slate-400 leading-tight">
                {state.lang === 'en' ? 'Now' : 'Сейчас'}
              </div>
              <div
                className={`font-bold truncate ${
                  optIsTie ? 'text-amber-300' : optWinning ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {formatUsdUnit(optCoin.price)}
              </div>
            </div>
            <div className="rounded-lg bg-slate-900/50 px-2 py-1 text-right">
              <div className="text-[11px] text-slate-400 leading-tight">
                {state.lang === 'en' ? 'Status' : 'Прогноз'}
              </div>
              <div
                className={`font-extrabold truncate ${
                  optIsTie ? 'text-amber-300' : optWinning ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {optIsTie
                  ? state.lang === 'en'
                    ? 'PUSH'
                    : 'НИЧЬЯ'
                  : optWinning
                    ? `+${formatUsd(activeOpt.stake * (activeOpt.payoutMult - 1))}`
                    : `${optDeltaPct >= 0 ? '+' : ''}${optDeltaPct.toFixed(2)}%`}
              </div>
            </div>
          </div>

          {state.selectedCoin !== activeOpt.coinId && (
            <button
              type="button"
              onClick={() => onSelectCoin(activeOpt.coinId)}
              className="w-full h-8 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] font-bold text-amber-200 transition"
            >
              {state.lang === 'en'
                ? `View ${activeOpt.coinId} chart →`
                : `Смотреть график ${activeOpt.coinId} →`}
            </button>
          )}
        </div>
      ) : (
        <>
          {/* Duration selector + subtle info */}
          <div className="flex items-center gap-1.5 pt-0.5" data-tour="market-options-dur">
            <div className="grid grid-cols-2 gap-0.5 p-0.5 rounded-lg bg-[#070a12] ring-1 ring-slate-800/80 flex-1 min-w-0">
              <button
                type="button"
                onClick={() => onSetOptionDuration(30)}
                className={`h-7 rounded-md text-xs font-mono-num flex items-center justify-center gap-1.5 transition ${
                  dur === 30
                    ? 'bg-gradient-to-b from-slate-200/20 to-slate-400/10 text-slate-50 font-bold ring-1 ring-sky-300/75 shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_0_10px_rgba(125,211,252,0.16)]'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/50 font-semibold'
                }`}
              >
                <span className="inline-flex items-center gap-0.5">
                  <EnergyIcon className="w-3 h-3 shrink-0" />
                  <span>30s</span>
                </span>
                <span className={dur === 30 ? 'text-amber-200 font-extrabold' : 'text-amber-400/75'}>x{p30.mult.toFixed(2)}</span>
              </button>
              <button
                type="button"
                onClick={() => onSetOptionDuration(60)}
                className={`h-7 rounded-md text-xs font-mono-num flex items-center justify-center gap-1.5 transition ${
                  dur === 60
                    ? 'bg-gradient-to-b from-slate-200/20 to-slate-400/10 text-slate-50 font-bold ring-1 ring-sky-300/75 shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_0_10px_rgba(125,211,252,0.16)]'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/50 font-semibold'
                }`}
              >
                <span>⏱️ 60s</span>
                <span className={dur === 60 ? 'text-amber-200 font-extrabold' : 'text-amber-400/75'}>x{p60.mult.toFixed(2)}</span>
              </button>
            </div>
            <InfoNotePopover
              title={state.lang === 'en' ? '⏱️ Binary Options' : '⏱️ Бинарные опционы'}
              body={
                state.lang === 'en'
                  ? 'Predict whether the price will finish strictly Higher or Lower than your entry strike after 30s or 60s. Exact tie refunds your stake.'
                  : 'Угадай, будет ли цена строго Выше или Ниже страйка (цены входа) через 30 или 60 сек. При ровной цене ставка возвращается.'
              }
              tip={
                state.lang === 'en'
                  ? `Stake cap $${optHardCap} scales with Net Worth. Whale waves widen spread.`
                  : `Лимит ставки $${optHardCap} растёт с капиталом. «Волна китов» снижает выплату.`
              }
              ariaLabel={state.lang === 'en' ? 'Options info' : 'Подробнее об опционах'}
              tone="amber"
              buttonClassName="w-8 h-8 rounded-lg bg-slate-900/70 hover:bg-slate-800 text-slate-300 hover:text-white flex items-center justify-center shrink-0 transition"
            />
          </div>

          {activePayout.whaleSpread && (
            <div className="rounded-lg bg-sky-950/35 border border-sky-500/35 px-2.5 py-1 text-[11px] font-semibold text-sky-200 flex items-center justify-between gap-2">
              <span className="truncate">
                🐋{' '}
                {state.lang === 'en'
                  ? `Whale wave on ${activeCoin.name}: spread widened`
                  : `Волна китов на ${activeCoin.name}: спред выше`}
              </span>
              <span className="font-mono-num text-amber-300 font-extrabold shrink-0">
                x{activePayout.mult.toFixed(2)}
              </span>
            </div>
          )}

          {/* Stake Input + Recessed Preset Tray */}
          <div className="flex items-center gap-1.5">
            <div className="relative w-[92px] sm:w-[112px] shrink-0">
              <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] font-bold text-slate-400 pointer-events-none">
                $
              </span>
              <input
                type="number"
                min={BALANCE.options.minStake}
                max={optMaxAllowed}
                step={5}
                value={effectiveOptStake}
                onChange={(e) => onSetOptionStake(Math.max(0, Number(e.target.value) || 0))}
                aria-label={t.stakeAmountLabel}
                className="w-full h-8 rounded-lg bg-[#060911] border border-slate-700/90 pl-5 pr-2 text-xs font-bold text-white focus:outline-none focus:border-slate-400 font-mono-num transition-colors"
              />
            </div>
            <div className="grid grid-cols-4 gap-0.5 p-0.5 rounded-lg bg-[#070a12] ring-1 ring-slate-800/80 flex-1 min-w-0">
              {[10, 25, 100].map((preset) => {
                const isSelected = effectiveOptStake === preset && optMaxAllowed >= preset;
                return (
                  <button
                    key={preset}
                    type="button"
                    disabled={optMaxAllowed < preset}
                    onClick={() => onSetOptionStake(Math.min(optMaxAllowed, preset))}
                    className={`h-7 rounded-md text-[11px] font-mono-num transition disabled:opacity-35 ${
                      isSelected
                        ? 'bg-gradient-to-b from-slate-200/20 to-slate-400/10 text-slate-50 font-bold ring-1 ring-sky-300/75 shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_0_10px_rgba(125,211,252,0.16)]'
                        : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/50 font-semibold'
                    }`}
                  >
                    ${preset}
                  </button>
                );
              })}
              <button
                type="button"
                disabled={optMaxAllowed < BALANCE.options.minStake}
                onClick={() => onSetOptionStake(optMaxAllowed)}
                className={`h-7 rounded-md text-[11px] font-mono-num whitespace-nowrap transition disabled:opacity-35 ${
                  optMaxAllowed >= BALANCE.options.minStake &&
                  effectiveOptStake === optMaxAllowed &&
                  ![10, 25, 100].includes(effectiveOptStake)
                    ? 'bg-gradient-to-b from-slate-200/20 to-slate-400/10 text-slate-50 font-bold ring-1 ring-sky-300/75 shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_0_10px_rgba(125,211,252,0.16)]'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800/50 font-semibold'
                }`}
              >
                {state.lang === 'en' ? 'MAX' : 'МАКС'}
              </button>
            </div>
          </div>

          {/* High-Contrast Payout & Cost Summary Bar */}
          <div className="rounded-xl bg-[#070a12] border border-slate-800/90 px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-x-2.5 gap-y-1 text-[11px] font-mono-num">
            <div className="flex items-center flex-wrap gap-x-2.5 gap-y-0.5 min-w-0">
              <span className="inline-flex items-center gap-1 whitespace-nowrap">
                <span className="text-slate-400 font-semibold">
                  {state.lang === 'en' ? 'Payout' : 'Выплата'}
                </span>
                <strong className="text-emerald-300 font-extrabold">{formatUsd(estPayout)}</strong>
                <span className="text-emerald-400 font-bold">(+{formatUsd(estProfit)})</span>
              </span>
              <span className="inline-flex items-center gap-1 whitespace-nowrap">
                <span className="text-slate-400 font-semibold">
                  {state.lang === 'en' ? 'Cap' : 'Лимит'}
                </span>
                <strong className="text-amber-200 font-extrabold">${optHardCap}</strong>
              </span>
            </div>
            <span className="shrink-0 flex items-center gap-1.5 whitespace-nowrap">
              <span className="text-emerald-300 font-extrabold inline-flex items-center gap-0.5">
                <EnergyIcon className="w-3 h-3 shrink-0" />
                <span>-{optFocusCost}</span>
              </span>
              <span className="text-sky-300 font-extrabold inline-flex items-center gap-0.5">
                <MentalIcon className="w-3 h-3 shrink-0" />
                <span>-{optStressGain}</span>
              </span>
            </span>
          </div>

          {/* Dual Higher / Lower CTAs (inline on desktop/tour, sticky dock on mobile) */}
          <div
            className={tourSandboxActive ? 'grid grid-cols-2 gap-2 pt-1.5' : 'hidden lg:grid grid-cols-2 gap-2 pt-1.5'}
            data-tour="market-options-cta"
          >
            <button
              type="button"
              disabled={optMaxAllowed < BALANCE.options.minStake}
              onClick={() => onOpenOption(activeCoin.id, 'up', dur, effectiveOptStake)}
              className="h-10 rounded-xl bg-emerald-600 hover:bg-emerald-500 border border-emerald-400 text-white shadow-md shadow-emerald-950/40 transition flex items-center justify-center gap-1.5 font-mono-num px-2 active:scale-95 active:shadow-inner disabled:opacity-45"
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
              onClick={() => onOpenOption(activeCoin.id, 'down', dur, effectiveOptStake)}
              className="h-10 rounded-xl bg-rose-600 hover:bg-rose-500 border border-rose-400 text-white shadow-md shadow-rose-950/40 transition flex items-center justify-center gap-1.5 font-mono-num px-2 active:scale-95 active:shadow-inner disabled:opacity-45"
            >
              <ArrowDown className="w-4 h-4 text-rose-200 shrink-0" />
              <span className="text-xs font-extrabold">
                {state.lang === 'en' ? 'LOWER' : 'НИЖЕ'}
              </span>
              <span className="text-[11px] text-rose-100 font-bold">{formatUsd(effectiveOptStake, 0)}</span>
            </button>
          </div>
        </>
      )}

      {state.optionHistory.length > 0 && (() => {
        const last = state.optionHistory[0];
        const count = Math.min(5, state.optionHistory.length);
        return (
          <div className="pt-1.5 border-t border-slate-800/70 space-y-1">
            <button
              type="button"
              aria-expanded={showHistory}
              onClick={() => setShowHistory((v) => !v)}
              className="w-full flex items-center justify-between gap-2 py-1 text-[11px] font-bold text-slate-400 hover:text-slate-200 transition"
            >
              <span className="truncate">
                {state.lang === 'en' ? 'Recent options' : 'Последние опционы'}{' '}
                <span className="font-mono-num text-slate-500">({count})</span>
              </span>
              <span className="flex items-center gap-1.5 shrink-0 font-mono-num">
                {!showHistory && last && (
                  <span
                    className={
                      last.outcome === 'win'
                        ? 'text-emerald-400 font-bold'
                        : last.outcome === 'tie'
                          ? 'text-amber-300 font-bold'
                          : 'text-rose-400 font-bold'
                    }
                  >
                    {last.coinId}{' '}
                    {last.outcome === 'win'
                      ? `+${formatUsd(last.pnlUsd)}`
                      : last.outcome === 'tie'
                        ? state.lang === 'en'
                          ? 'PUSH'
                          : 'ВОЗВРАТ'
                        : `-${formatUsd(last.stake)}`}
                  </span>
                )}
                <ChevronDown
                  className={`w-3.5 h-3.5 text-slate-400 transition-transform ${showHistory ? 'rotate-180' : ''}`}
                />
              </span>
            </button>
            {showHistory && (
              <div className="space-y-1 max-h-32 overflow-y-auto custom-scroll">
                {state.optionHistory.slice(0, 5).map((h) => (
                  <div
                    key={h.id}
                    className="rounded-lg bg-[#070a12] px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px] font-mono-num"
                  >
                    <div className="min-w-0 truncate">
                      <span className={h.direction === 'up' ? 'text-emerald-400 font-bold' : 'text-rose-400 font-bold'}>
                        {h.direction === 'up' ? '▲' : '▼'}
                      </span>{' '}
                      <span className="text-white font-bold">{h.coinId}</span>{' '}
                      <span className="text-slate-400">{h.durationSec}s | ${h.stake}</span>
                    </div>
                    <span
                      className={`font-bold shrink-0 ${
                        h.outcome === 'win'
                          ? 'text-emerald-400'
                          : h.outcome === 'tie'
                            ? 'text-amber-300'
                            : 'text-rose-400'
                      }`}
                    >
                      {h.outcome === 'win'
                        ? `+${formatUsd(h.pnlUsd)}`
                        : h.outcome === 'tie'
                          ? state.lang === 'en'
                            ? 'PUSH'
                            : 'ВОЗВРАТ'
                          : `-${formatUsd(h.stake)}`}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      })()}
    </div>
  );
};

export const MarketOptionsTab = React.memo(MarketOptionsTabInner);
