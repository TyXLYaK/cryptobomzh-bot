import React, { useEffect, useRef, useState } from 'react';
import { Clock, Flame, History, Rocket, ShieldAlert, TrendingDown, TrendingUp } from 'lucide-react';
import type { Coin, GameState } from '../types/game';
import { BALANCE } from '../core/balance';
import {
  getListingMaxStake,
  getListingNetWorthCap,
  getListingRoundState,
  type ListingRoundState,
} from '../core/listing';
import {
  formatUsd,
  formatUsdUnit,
  getActionFocusCost,
  getNetWorth,
  getShopBonuses,
  getStatusModifiers,
} from '../utils/gameEngine';
import { useClockMs } from '../utils/clockStore';
import { EnergyIcon, MentalIcon } from './HudIcons';

interface ListingPanelProps {
  state: GameState;
  coins: Coin[];
  round?: ListingRoundState;
  onSetStake: (amount: number) => void;
  onEnterListing: (amount: number) => void;
  onSellListing: () => void;
}

function getTierMeta(tier: 1 | 2 | 3, isEn: boolean) {
  if (tier === 1) {
    return {
      label: isEn ? 'Tier 1 | Steady Infra' : 'Тир 1 | Надёжный',
      tone: 'text-emerald-400',
      range: isEn ? '0.65x – 2.2x' : '0.65x – 2.2x',
      stress: `-${BALANCE.listing.entryStressByTier[1]}`,
    };
  }
  if (tier === 2) {
    return {
      label: isEn ? 'Tier 2 | DeFi / AI Hype' : 'Тир 2 | Хайп',
      tone: 'text-amber-300',
      range: isEn ? '0.42x – 3.5x' : '0.42x – 3.5x',
      stress: `-${BALANCE.listing.entryStressByTier[2]}`,
    };
  }
  return {
    label: isEn ? 'Tier 3 | Meme Degen' : 'Тир 3 | Деген-риск',
    tone: 'text-rose-400',
    range: isEn ? '0.16x – 6.0x' : '0.16x – 6.0x',
    stress: `-${BALANCE.listing.entryStressByTier[3]}`,
  };
}

const ListingPanelInner: React.FC<ListingPanelProps> = ({
  state,
  coins,
  round: propRound,
  onSetStake,
  onEnterListing,
  onSellListing,
}) => {
  const clockNowMs = useClockMs(1000, propRound === undefined);
  const round = propRound ?? getListingRoundState(clockNowMs);
  const isEn = state.lang === 'en';
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [showHistory, setShowHistory] = useState(false);

  const netWorth = getNetWorth(state, coins);
  const netWorthCap = getListingNetWorthCap(netWorth, state.housingId);
  const maxAllowed = getListingMaxStake(state.balance, netWorth, state.housingId);
  const effectiveStake = Math.max(
    0,
    Math.min(maxAllowed, Number(state.listingStakeAmount || BALANCE.listing.minStake))
  );
  const canAffordMin = maxAllowed >= BALANCE.listing.minStake;

  const activePos = state.activeListing;
  const isEnteredCurrent = Boolean(activePos && activePos.roundId === round.roundId);
  const livePosValue = isEnteredCurrent && activePos
    ? Number((activePos.netStakeUsd * round.currentMult).toFixed(2))
    : 0;
  const livePnl = isEnteredCurrent && activePos
    ? Number((livePosValue - activePos.investedUsd).toFixed(2))
    : 0;
  const liveRoiPct = isEnteredCurrent && activePos && activePos.investedUsd > 0
    ? ((livePnl / activePos.investedUsd) * 100)
    : 0;

  const tierMeta = getTierMeta(round.token.tier, isEn);

  const phaseLabel =
    round.phase === 'subscription'
      ? isEn
        ? 'Subscription Open'
        : 'Сбор заявок'
      : round.phase === 'trading'
        ? isEn
          ? 'Trading LIVE'
          : 'Торги LIVE'
        : isEn
          ? 'Round Closed'
          : 'Итоги раунда';

  const phaseTone =
    round.phase === 'subscription'
      ? 'text-indigo-300'
      : round.phase === 'trading'
        ? 'text-emerald-400'
        : 'text-amber-300';

  // Draw live launch curve on canvas during trading & cooldown
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.max(1, window.devicePixelRatio || 1);
    const cssW = canvas.clientWidth || 320;
    const cssH = canvas.clientHeight || 168;
    if (canvas.width !== Math.floor(cssW * dpr) || canvas.height !== Math.floor(cssH * dpr)) {
      canvas.width = Math.floor(cssW * dpr);
      canvas.height = Math.floor(cssH * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);

    const pts = round.historyMults.length > 1 ? round.historyMults : [1.0, 1.0];
    const minVal = Math.min(0.85, ...pts) * 0.94;
    const maxVal = Math.max(1.15, ...pts) * 1.06;
    const padL = 8;
    const padR = 52;
    const padT = 14;
    const padB = 18;
    const plotW = Math.max(40, cssW - padL - padR);
    const plotH = Math.max(40, cssH - padT - padB);
    const totalSteps = Math.max(pts.length - 1, Math.floor(BALANCE.listing.tradeDurationMs / 1000));

    const toX = (idx: number) => padL + (idx / Math.max(1, totalSteps)) * plotW;
    const toY = (val: number) => {
      const ratio = (val - minVal) / Math.max(0.05, maxVal - minVal);
      return padT + plotH * (1 - ratio);
    };

    // Grid horizontal guides
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.1)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 3; i++) {
      const y = padT + (plotH * i) / 3;
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(cssW - padR, y);
      ctx.stroke();
    }

    // 1.00x Entry Baseline
    const baseY = toY(1.0);
    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padL, baseY);
    ctx.lineTo(cssW - padR, baseY);
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = 'rgba(148, 163, 184, 0.75)';
    ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'left';
    ctx.fillText('1.00x', cssW - padR + 6, baseY + 3);

    const isUp = round.currentMult >= 1.0;
    const strokeColor = isUp ? '#34d399' : '#fb7185';
    const fillTop = isUp ? 'rgba(52, 211, 153, 0.25)' : 'rgba(251, 113, 133, 0.22)';

    // Area fill
    ctx.beginPath();
    pts.forEach((v, idx) => {
      const x = toX(idx);
      const y = toY(v);
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    const lastX = toX(pts.length - 1);
    const lastY = toY(pts[pts.length - 1]);
    ctx.lineTo(lastX, padT + plotH);
    ctx.lineTo(toX(0), padT + plotH);
    ctx.closePath();
    const grad = ctx.createLinearGradient(0, padT, 0, padT + plotH);
    grad.addColorStop(0, fillTop);
    grad.addColorStop(1, 'rgba(7, 10, 18, 0)');
    ctx.fillStyle = grad;
    ctx.fill();

    // Curve stroke
    ctx.beginPath();
    pts.forEach((v, idx) => {
      const x = toX(idx);
      const y = toY(v);
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = 2.2;
    ctx.lineJoin = 'round';
    ctx.stroke();

    // Current dot + label
    ctx.beginPath();
    ctx.arc(lastX, lastY, 4, 0, Math.PI * 2);
    ctx.fillStyle = strokeColor;
    ctx.fill();

    ctx.fillStyle = strokeColor;
    ctx.font = '700 11px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText(`x${round.currentMult.toFixed(2)}`, cssW - padR + 6, Math.max(12, Math.min(cssH - 6, lastY + 4)));
  }, [round]);

  const m = getStatusModifiers(state);
  const sb = getShopBonuses(state);
  const effFeeRate = Math.min(0.12, BALANCE.listing.feeRate + m.derivateFeeAdd);
  const baseStress = BALANCE.listing.entryStressByTier[round.token.tier];
  const effStress = Math.max(1, Math.round(baseStress * sb.stressMult * m.stressGainMult));
  const focusCost = getActionFocusCost(state, BALANCE.focusCosts.listingEnter);
  const netAllocationPreview = Number((effectiveStake * (1 - effFeeRate)).toFixed(2));
  const presetValues = [15, 50, 150];

  return (
    <div className="screen-enter space-y-2.5 sm:space-y-3">
      {/* Header & Project Card */}
      <div data-tour="listing-card" className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3.5 sm:p-4 space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-2xl leading-none shrink-0">{round.token.icon}</span>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="text-base font-extrabold text-white truncate">
                    ${round.token.ticker}
                  </span>
                  <span className="text-xs text-slate-400 truncate">
                    {isEn ? round.token.enName : round.token.ruName}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 text-[11px] text-slate-400 mt-0.5 flex-wrap">
                  <span className={`font-semibold ${tierMeta.tone}`}>{tierMeta.label}</span>
                  <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
                  <span className="font-mono-num">{tierMeta.range}</span>
                </div>
              </div>
            </div>
          </div>

          <div className="text-right shrink-0">
            <div className={`text-[11px] font-bold flex items-center justify-end gap-1 whitespace-nowrap ${phaseTone}`}>
              <Clock className="w-3.5 h-3.5 shrink-0" />
              <span>{phaseLabel}</span>
            </div>
            <div className="text-base font-extrabold font-mono-num text-white mt-0.5">
              {round.phaseSecLeft}s
            </div>
          </div>
        </div>

        {/* Phase progress bar */}
        <div className="h-1.5 rounded-full bg-slate-800/90 overflow-hidden">
          <div
            className={`h-full rounded-full transition-[width] duration-300 ${
              round.phase === 'subscription'
                ? 'bg-indigo-400'
                : round.phase === 'trading'
                  ? 'bg-emerald-400'
                  : 'bg-amber-400'
            }`}
            style={{ width: `${Math.max(3, round.phaseProgressPct)}%` }}
          />
        </div>

        {/* Live Price / Launch Metrics */}
        {round.phase === 'subscription' ? (
          <div className="grid grid-cols-2 gap-2 font-mono-num">
            <div className="rounded-xl bg-[#070a12] border border-slate-800/80 px-3 py-2 min-w-0">
              <div className="text-[11px] text-slate-400">
                {isEn ? 'Launch price' : 'Стартовая цена'}
              </div>
              <div className="text-sm font-bold text-slate-100 mt-0.5 truncate">
                {formatUsdUnit(round.entryPrice)}
              </div>
            </div>
            <div className="rounded-xl bg-[#070a12] border border-slate-800/80 px-3 py-2 min-w-0">
              <div className="text-[11px] text-slate-400">
                {isEn ? 'Max allocation' : 'Лимит входа'}
              </div>
              <div className="text-sm font-bold text-sky-300 mt-0.5 truncate">
                ${netWorthCap}
              </div>
            </div>
            <div className="rounded-xl bg-[#070a12] border border-slate-800/80 px-3 py-2 min-w-0">
              <div className="text-[11px] text-slate-400">
                {isEn ? 'Entry fee' : 'Комиссия входа'}
              </div>
              <div className="text-sm font-bold text-indigo-300 mt-0.5">
                {(effFeeRate * 100).toFixed(1)}%
              </div>
            </div>
            <div className="rounded-xl bg-[#070a12] border border-slate-800/80 px-3 py-2 min-w-0">
              <div className="text-[11px] text-slate-400 truncate">
                {isEn ? 'Calm cost' : 'Расход спокойствия'}
              </div>
              <div className="text-sm font-bold text-sky-300 mt-0.5 whitespace-nowrap inline-flex items-center gap-1">
                <MentalIcon className="w-3.5 h-3.5 shrink-0" />
                <span>-{effStress}</span>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            <div className="grid grid-cols-3 gap-2 font-mono-num">
              <div className="rounded-xl bg-[#070a12] border border-slate-800/80 px-2.5 py-2 min-w-0">
                <div className="text-[10px] text-slate-400 leading-tight">
                  {isEn ? 'Live Price' : 'Текущая'}
                </div>
                <div className="text-xs sm:text-sm font-bold text-slate-100 mt-0.5 tabular-nums">
                  {formatUsdUnit(round.currentPrice)}
                </div>
              </div>
              <div className="rounded-xl bg-[#070a12] border border-slate-800/80 px-2.5 py-2 min-w-0">
                <div className="text-[10px] text-slate-400 leading-tight">
                  {isEn ? 'Multiplier' : 'Множитель'}
                </div>
                <div
                  className={`text-xs sm:text-sm font-extrabold mt-0.5 tabular-nums ${
                    round.currentMult >= 1 ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  x{round.currentMult.toFixed(2)}
                </div>
              </div>
              <div className="rounded-xl bg-[#070a12] border border-slate-800/80 px-2.5 py-2 min-w-0">
                <div className="text-[10px] text-slate-400 leading-tight">
                  {isEn ? 'Peak ATH' : 'Пик ATH'}
                </div>
                <div className="text-xs sm:text-sm font-bold text-amber-300 mt-0.5 tabular-nums">
                  x{round.athMult.toFixed(2)}
                </div>
              </div>
            </div>

            <div className="rounded-xl bg-[#070a12] border border-slate-800/80 p-2">
              <canvas ref={canvasRef} className="w-full h-[160px] block" />
            </div>
          </div>
        )}
      </div>

      {/* Action / Allocation Panel */}
      <div data-tour="listing-action" className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3.5 sm:p-4 space-y-3">
        {round.phase === 'subscription' ? (
          isEnteredCurrent && activePos ? (
            <div className="space-y-2.5">
              <div className="rounded-xl bg-indigo-950/30 border border-indigo-400/40 p-3 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-bold text-indigo-200 flex items-center gap-1.5">
                    <Rocket className="w-4 h-4 shrink-0" />
                    <span>{isEn ? 'Allocation Locked' : 'Заявка на листинг принята'}</span>
                  </div>
                  <div className="text-[11px] font-mono-num text-slate-300 mt-1">
                    {formatUsd(activePos.investedUsd)} → {activePos.tokenQty.toLocaleString('en-US')} ${activePos.ticker}
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-[10px] text-slate-400">
                    {isEn ? 'Opens in' : 'Старт через'}
                  </div>
                  <div className="text-sm font-extrabold font-mono-num text-indigo-300">
                    {round.phaseSecLeft}s
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-bold text-white">
                  {isEn ? 'Join Launch Allocation' : 'Вход в листинг'}
                </span>
                <span className="font-mono-num text-[11px] text-slate-400">
                  {isEn ? 'Avail:' : 'Доступно:'}{' '}
                  <strong className="text-slate-200">{formatUsd(maxAllowed)}</strong>
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                <div className="relative w-[108px] sm:w-[126px] shrink-0">
                  <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] font-bold text-slate-400 pointer-events-none">
                    $
                  </span>
                  <input
                    type="number"
                    min={BALANCE.listing.minStake}
                    max={Math.max(BALANCE.listing.minStake, maxAllowed)}
                    step={5}
                    value={effectiveStake || ''}
                    onChange={(e) => onSetStake(Math.max(0, Number(e.target.value) || 0))}
                    aria-label={isEn ? 'Allocation amount' : 'Сумма входа'}
                    className="w-full h-10 rounded-xl bg-[#070a12] border border-slate-700/90 pl-5 pr-2 text-xs font-bold text-white focus:outline-none focus:border-indigo-400 font-mono-num"
                  />
                </div>
                <div className="grid grid-cols-4 gap-0.5 p-0.5 rounded-xl bg-[#070a12] ring-1 ring-slate-800/80 flex-1 min-w-0">
                  {presetValues.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      disabled={maxAllowed < preset}
                      onClick={() => onSetStake(preset)}
                      className={`h-9 rounded-lg text-[11px] font-mono-num transition disabled:opacity-35 ${
                        effectiveStake === preset
                          ? 'bg-indigo-500/25 text-indigo-50 font-bold ring-1 ring-indigo-400/65 shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_0_12px_rgba(99,102,241,0.18)]'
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
                    className={`h-9 rounded-lg text-[11px] font-mono-num whitespace-nowrap transition disabled:opacity-35 ${
                      canAffordMin && effectiveStake === maxAllowed && !presetValues.includes(effectiveStake)
                        ? 'bg-indigo-500/25 text-indigo-50 font-bold ring-1 ring-indigo-400/65 shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_0_12px_rgba(99,102,241,0.18)]'
                        : 'text-slate-300 hover:text-white hover:bg-slate-800/50 font-semibold'
                    }`}
                  >
                    {isEn ? 'MAX' : 'МАКС'}
                  </button>
                </div>
              </div>

              <input
                type="range"
                min={canAffordMin ? BALANCE.listing.minStake : 0}
                max={Math.max(BALANCE.listing.minStake, maxAllowed)}
                step={1}
                disabled={!canAffordMin}
                value={canAffordMin ? effectiveStake : 0}
                onChange={(e) => onSetStake(Number(e.target.value) || 0)}
                className="w-full accent-indigo-400 cursor-pointer h-1.5 rounded-lg bg-slate-800 block"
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
                        (-{formatUsd(Math.max(0, effectiveStake - netAllocationPreview), 2)})
                      </span>
                    )}
                  </span>
                  <span className="inline-flex items-center gap-1 whitespace-nowrap">
                    <span className="text-slate-400 font-semibold">
                      {isEn ? 'Net' : 'В работе'}
                    </span>
                    <strong className="text-white font-extrabold">{formatUsd(netAllocationPreview)}</strong>
                  </span>
                </div>
                <span className="text-slate-300 font-semibold shrink-0">
                  {isEn ? 'Min' : 'Мин.'} ${BALANCE.listing.minStake}
                </span>
              </div>

              <button
                type="button"
                disabled={!canAffordMin || effectiveStake < BALANCE.listing.minStake || effectiveStake > maxAllowed}
                onClick={() => onEnterListing(effectiveStake)}
                className="w-full min-h-[46px] px-4 rounded-xl bg-indigo-500 hover:bg-indigo-400 text-slate-950 text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 transition active:scale-[0.98] disabled:opacity-45"
              >
                <Rocket className="w-4 h-4 shrink-0" />
                <span className="inline-flex items-center gap-1.5 flex-wrap justify-center">
                  {canAffordMin ? (
                    <>
                      <span>
                        {isEn
                          ? `Subscribe ${formatUsd(effectiveStake)}`
                          : `Войти в листинг | ${formatUsd(effectiveStake)}`}
                      </span>
                      <span className="opacity-60">|</span>
                      <span className="inline-flex items-center gap-0.5">
                        <EnergyIcon className="w-3.5 h-3.5 shrink-0" />
                        <span>-{focusCost}</span>
                      </span>
                    </>
                  ) : isEn ? (
                    `Need at least $${BALANCE.listing.minStake}`
                  ) : (
                    `Нужно минимум $${BALANCE.listing.minStake}`
                  )}
                </span>
              </button>
            </div>
          )
        ) : round.phase === 'trading' ? (
          isEnteredCurrent && activePos ? (
            <div className="space-y-3">
              <div className="grid grid-cols-3 gap-2 font-mono-num text-center">
                <div className="rounded-xl bg-[#070a12] border border-slate-800/80 p-2 min-w-0">
                  <div className="text-[10px] text-slate-400 leading-tight">
                    {isEn ? 'Invested' : 'Вложено'}
                  </div>
                  <div className="text-xs font-bold text-slate-200 mt-0.5 tabular-nums">
                    {formatUsd(activePos.investedUsd)}
                  </div>
                </div>
                <div className="rounded-xl bg-[#070a12] border border-slate-800/80 p-2 min-w-0">
                  <div className="text-[10px] text-slate-400 leading-tight">
                    {isEn ? 'Position' : 'Оценка'}
                  </div>
                  <div className="text-xs font-bold text-white mt-0.5 tabular-nums">
                    {formatUsd(livePosValue)}
                  </div>
                </div>
                <div className="rounded-xl bg-[#070a12] border border-slate-800/80 p-2 min-w-0">
                  <div className="text-[10px] text-slate-400 leading-tight">PnL</div>
                  <div
                    className={`text-xs font-extrabold mt-0.5 tabular-nums ${
                      livePnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {livePnl >= 0 ? '+' : ''}
                    {liveRoiPct.toFixed(0)}%
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={onSellListing}
                className={`w-full min-h-[48px] px-4 rounded-xl text-sm font-extrabold flex items-center justify-center gap-2 transition active:scale-[0.98] ${
                  livePnl >= 0
                    ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                    : 'bg-rose-500/85 hover:bg-rose-500 text-white'
                }`}
              >
                {livePnl >= 0 ? (
                  <TrendingUp className="w-4 h-4 shrink-0" />
                ) : (
                  <TrendingDown className="w-4 h-4 shrink-0" />
                )}
                <span>
                  {isEn
                    ? `Sell $${activePos.ticker} | ${formatUsd(livePosValue)}`
                    : `Продать $${activePos.ticker} | ${formatUsd(livePosValue)}`}
                </span>
              </button>
            </div>
          ) : (
            <div className="rounded-xl bg-[#070a12] border border-slate-800/80 px-3 py-2.5 flex items-center justify-between gap-2 text-xs text-slate-300">
              <span className="flex items-center gap-2 min-w-0 truncate">
                <Flame className="w-4 h-4 text-amber-300 shrink-0" />
                <span className="truncate">
                  {isEn
                    ? `$${round.token.ticker} trading live | next entry soon`
                    : `Торги $${round.token.ticker} идут | ждём новый раунд`}
                </span>
              </span>
              <span className="font-mono-num font-bold text-amber-300 shrink-0">
                {round.phaseSecLeft}s
              </span>
            </div>
          )
        ) : (
          <div className="rounded-xl bg-[#070a12] border border-slate-800/80 px-3 py-2.5 flex items-center justify-between gap-2 text-xs text-slate-300">
            <span className="flex items-center gap-2 min-w-0 truncate">
              <ShieldAlert className="w-4 h-4 text-amber-300 shrink-0" />
              <span className="truncate font-mono-num">
                {isEn
                  ? `Closed x${round.closeMult.toFixed(2)} | ATH x${round.athMult.toFixed(2)}`
                  : `Итог x${round.closeMult.toFixed(2)} | пик x${round.athMult.toFixed(2)}`}
              </span>
            </span>
            <span className="font-mono-num font-bold text-indigo-300 shrink-0">
              {round.phaseSecLeft}s
            </span>
          </div>
        )}
      </div>

      {/* Launch History */}
      {state.listingHistory.length > 0 && (
        <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3.5 space-y-2">
          <button
            type="button"
            onClick={() => setShowHistory((v) => !v)}
            className="w-full flex items-center justify-between text-xs font-bold text-slate-300 hover:text-white transition"
          >
            <span className="flex items-center gap-1.5">
              <History className="w-3.5 h-3.5 text-indigo-300" />
              <span>{isEn ? 'Your Launch History' : 'История твоих листингов'}</span>
            </span>
            <span className="font-mono-num text-[11px] text-slate-400">
              {showHistory ? '▲' : '▼'} {state.listingHistory.length}
            </span>
          </button>

          {showHistory && (
            <div className="space-y-1.5 pt-1">
              {state.listingHistory.slice(0, 8).map((item) => (
                <div
                  key={item.id}
                  className="rounded-xl bg-[#070a12] border border-slate-800/80 px-3 py-2 flex items-center justify-between gap-2 text-[11px] font-mono-num"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-white">
                      ${item.ticker} | x{item.sellMult.toFixed(2)}{' '}
                      <span className="text-slate-500 font-normal">(ATH x{item.athMult.toFixed(2)})</span>
                    </div>
                    <div className="text-[10px] text-slate-400">
                      {isEn ? `D${item.day}` : `Д${item.day}`} | {item.time} |{' '}
                      {item.autoSettled
                        ? isEn
                          ? 'Auto-close'
                          : 'Авто-закрытие'
                        : isEn
                          ? 'Manual sell'
                          : 'Ручная продажа'}
                    </div>
                  </div>
                  <span
                    className={`font-extrabold shrink-0 ${
                      item.pnlUsd >= 0 ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {item.pnlUsd >= 0 ? '+' : ''}
                    {formatUsd(item.pnlUsd)}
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

export const ListingPanel = React.memo(ListingPanelInner);
