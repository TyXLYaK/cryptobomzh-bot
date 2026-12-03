import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronRight, History, Share2 } from 'lucide-react';
import { I18N } from '../data/gameData';
import { ConfirmDialog } from './ConfirmDialog';
import {
  BALANCE,
  calcDiceMultiplier,
  calcMinesMultiplier,
  WHEEL_SEGMENTS,
} from '../core/balance';
import type { DiceRollData } from '../core/commands';
import type {
  CrashBetHistoryEntry,
  CrashRoundState,
  DiceFace,
  GameState,
  WheelSectorId,
} from '../types/game';
import {
  calcMultiplierAtElapsedMs,
  formatUsd,
  getActionFocusCost,
  getStatusModifiers,
} from '../utils/gameEngine';

const DIE_PIP_SLOTS: Record<DiceFace, readonly number[]> = {
  1: [4],
  2: [2, 6],
  3: [2, 4, 6],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

const DiePipGrid: React.FC<{
  face: DiceFace;
  pipClassName?: string;
  sizeClassName?: string;
}> = ({ face, pipClassName = 'bg-slate-100', sizeClassName = 'w-full h-full p-3 gap-1.5' }) => {
  const active = DIE_PIP_SLOTS[face];
  return (
    <div className={`grid grid-cols-3 grid-rows-3 place-items-center ${sizeClassName}`}>
      {Array.from({ length: 9 }, (_, idx) => {
        const hasPip = active.includes(idx);
        const isCenterAce = face === 1 && idx === 4;
        return (
          <span
            key={idx}
            className={`rounded-full transition-opacity ${
              hasPip
                ? isCenterAce
                  ? 'w-4 h-4 sm:w-[18px] sm:h-[18px] bg-rose-400 shadow-[0_0_10px_rgba(251,113,133,0.6)]'
                  : `w-3 h-3 sm:w-3.5 sm:h-3.5 ${pipClassName} shadow-[0_1px_2px_rgba(0,0,0,0.65)]`
                : 'w-2 h-2 opacity-0'
            }`}
          />
        );
      })}
    </div>
  );
};

const MiniDiePips: React.FC<{ face: DiceFace; selected: boolean }> = ({ face, selected }) => {
  const active = DIE_PIP_SLOTS[face];
  return (
    <div className="w-7 h-7 grid grid-cols-3 grid-rows-3 place-items-center p-1 rounded-md bg-[#050811]/90 border border-slate-800/90">
      {Array.from({ length: 9 }, (_, idx) => (
        <span
          key={idx}
          className={`w-1.5 h-1.5 rounded-full ${
            active.includes(idx)
              ? face === 1
                ? selected
                  ? 'bg-rose-400'
                  : 'bg-rose-400/75'
                : selected
                  ? 'bg-cyan-300'
                  : 'bg-slate-300'
              : 'opacity-0'
          }`}
        />
      ))}
    </div>
  );
};

const BIG_BET = 50;
const SEG_ANGLE = 360 / WHEEL_SEGMENTS.length;

function describeWedge(cx: number, cy: number, r: number, startDeg: number, endDeg: number): string {
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const x1 = cx + r * Math.cos(rad(startDeg));
  const y1 = cy + r * Math.sin(rad(startDeg));
  const x2 = cx + r * Math.cos(rad(endDeg));
  const y2 = cy + r * Math.sin(rad(endDeg));
  return `M ${cx} ${cy} L ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 0 1 ${x2.toFixed(2)} ${y2.toFixed(2)} Z`;
}

interface CasinoPanelProps {
  state: GameState;
  reels: [string, string, string];
  reelWin: boolean;
  crashRound: CrashRoundState;
  lastMinesReveal: { mines: number[]; explodedIdx: number | null; won: boolean } | null;
  lastDiceRoll: DiceRollData | null;
  diceHistory: DiceRollData[];
  diceFace: DiceFace;
  diceRolling: boolean;
  wheelRotationDeg: number;
  wheelSelectedSector: WheelSectorId;
  wheelResult: { landedSector: WheelSectorId; won: boolean; mult: number; payout: number } | null;
  onSetBet: (amt: number) => void;
  onSpinSlots: () => void;
  onSetCrashBetAmount: (amt: number) => void;
  onCrashAction: () => void;
  onShareCrashBet: (entry: CrashBetHistoryEntry) => void;
  onStartMines: (minesCount: number) => void;
  onPickMine: (index: number) => void;
  onCashoutMines: () => void;
  onRollDice: (faces: DiceFace[]) => void;
  onSelectWheelSector: (sector: WheelSectorId) => void;
  onSpinWheel: () => void;
}

export const CasinoPanel: React.FC<CasinoPanelProps> = ({
  state,
  reels,
  reelWin,
  crashRound,
  lastMinesReveal,
  lastDiceRoll,
  diceHistory,
  diceFace,
  diceRolling,
  wheelRotationDeg,
  wheelSelectedSector,
  wheelResult,
  onSetBet,
  onSpinSlots,
  onSetCrashBetAmount,
  onCrashAction,
  onShareCrashBet,
  onStartMines,
  onPickMine,
  onCashoutMines,
  onRollDice,
  onSelectWheelSector,
  onSpinWheel,
}) => {
  const t = I18N[state.lang];
  const crashCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [confirm, setConfirm] = useState<null | { title: string; body: string; action: () => void }>(null);
  const [showCrashHistory, setShowCrashHistory] = useState(false);
  const [minesCountInput, setMinesCountInput] = useState<number>(BALANCE.mines.defaultMinesCount);
  const [selectedFaces, setSelectedFaces] = useState<DiceFace[]>([...BALANCE.dice.defaultFaces]);

  const m = getStatusModifiers(state);
  const mode = state.casinoMode;
  const isCrash = mode === 'crash';
  const lossStress = Math.max(2, m.casinoLossStress);
  const casinoFocusCost = getActionFocusCost(state, BALANCE.focusCosts.casinoSpin);

  useEffect(() => {
    if (!isCrash) return;
    const cvs = crashCanvasRef.current;
    if (!cvs || !cvs.parentElement) return;
    const dpr = window.devicePixelRatio || 1;
    const w = cvs.parentElement.clientWidth;
    const h = cvs.parentElement.clientHeight;
    if (w <= 0 || h <= 0) return;
    cvs.width = Math.floor(w * dpr);
    cvs.height = Math.floor(h * dpr);
    const ctx = cvs.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, w, h);

    const padLeft = 36;
    const padRight = 14;
    const padTop = 14;
    const padBottom = 20;
    const plotW = Math.max(10, w - padLeft - padRight);
    const plotH = Math.max(10, h - padTop - padBottom);
    const isCrashed = crashRound.phase === 'crashed';
    const isFlying = crashRound.phase === 'flying';

    // Strictly decoupled from secret crashPoint/flightMs:
    // Both axes scale ONLY from live elapsed flight time and current multiplier.
    const elapsedSec = isFlying || isCrashed ? Math.max(0, crashRound.flightElapsedMs / 1000) : 0;
    const currentMult = isFlying || isCrashed ? Math.max(1.0, crashRound.multiplier) : 1.0;

    // Fixed starting viewport (0..7s, 1.0x..2.2x) that smoothly zooms out once the tip nears ~78-80%
    const timeWindowSec = Math.max(7.0, elapsedSec / 0.8);
    const maxMult = Math.max(2.2, 1.0 + (currentMult - 1.0) / 0.78);
    const multSpan = Math.max(0.5, maxMult - 1.0);

    const toX = (sec: number) => padLeft + (sec / timeWindowSec) * plotW;
    const toY = (mult: number) => padTop + plotH - ((mult - 1.0) / multSpan) * plotH;

    // Dynamic horizontal multiplier grid lines + labels
    const ySteps = [0.25, 0.5, 1, 2, 5, 10, 20];
    const yStep = ySteps.find((s) => multSpan / s <= 4.5) ?? 25;
    ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (let mTick = 1.0; mTick <= maxMult + 1e-6; mTick += yStep) {
      const y = toY(mTick);
      if (y < padTop - 2 || y > padTop + plotH + 2) continue;
      ctx.strokeStyle =
        mTick === 1.0 ? 'rgba(148, 163, 184, 0.22)' : 'rgba(148, 163, 184, 0.1)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(padLeft, y);
      ctx.lineTo(w - padRight, y);
      ctx.stroke();

      ctx.fillStyle = 'rgba(148, 163, 184, 0.58)';
      const label = mTick >= 10 ? `${Math.round(mTick)}x` : `${mTick.toFixed(1)}x`;
      ctx.fillText(label, padLeft - 6, y);
    }

    // Dynamic vertical time grid lines + labels
    const xSteps = [2, 3, 5, 10];
    const xStep = xSteps.find((s) => timeWindowSec / s <= 4.5) ?? 10;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (let tTick = xStep; tTick <= timeWindowSec - xStep * 0.25; tTick += xStep) {
      const x = toX(tTick);
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.07)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, padTop);
      ctx.lineTo(x, padTop + plotH);
      ctx.stroke();

      ctx.fillStyle = 'rgba(148, 163, 184, 0.45)';
      ctx.fillText(`${Math.round(tTick)}s`, x, padTop + plotH + 5);
    }

    if (isFlying || isCrashed) {
      const stroke = isCrashed ? '#fb7185' : '#34d399';
      const samples = 56;
      const pts: Array<{ x: number; y: number }> = [];
      for (let i = 0; i <= samples; i++) {
        const sampleT = (i / samples) * elapsedSec;
        const sampleMult =
          i === samples
            ? currentMult
            : Math.min(currentMult, calcMultiplierAtElapsedMs(sampleT * 1000));
        pts.push({ x: toX(sampleT), y: toY(sampleMult) });
      }

      const baseY = padTop + plotH;
      const grad = ctx.createLinearGradient(0, padTop, 0, baseY);
      grad.addColorStop(0, isCrashed ? 'rgba(251, 113, 133, 0.26)' : 'rgba(52, 211, 153, 0.26)');
      grad.addColorStop(1, 'rgba(7, 10, 20, 0)');

      ctx.beginPath();
      ctx.moveTo(pts[0].x, baseY);
      pts.forEach((p) => ctx.lineTo(p.x, p.y));
      ctx.lineTo(pts[pts.length - 1].x, baseY);
      ctx.closePath();
      ctx.fillStyle = grad;
      ctx.fill();

      ctx.beginPath();
      pts.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 2.5;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();

      const tip = pts[pts.length - 1];
      ctx.beginPath();
      ctx.arc(tip.x, tip.y, 8.5, 0, Math.PI * 2);
      ctx.fillStyle = isCrashed ? 'rgba(251, 113, 133, 0.25)' : 'rgba(52, 211, 153, 0.25)';
      ctx.fill();

      ctx.beginPath();
      ctx.arc(tip.x, tip.y, 4.2, 0, Math.PI * 2);
      ctx.fillStyle = stroke;
      ctx.fill();
    }

    ctx.restore();
  }, [isCrash, crashRound]);

  const activeBet = state.crashBet && state.crashBet.roundId === crashRound.roundId ? state.crashBet : null;
  const isBettingPhase = crashRound.phase === 'betting';
  const betLocked = !isBettingPhase || Boolean(activeBet);
  const baseStake = activeBet ? activeBet.stake : state.crashBetAmount;
  const estPayout = baseStake * (crashRound.phase === 'flying' ? crashRound.multiplier : 1.0);
  const latestRoundEntry =
    state.crashBetHistory.find((entry) => entry.roundId === crashRound.roundId) ?? null;
  const crashWinsCount = state.crashBetHistory.filter((e) => e.outcome === 'win').length;
  const crashLossesCount = state.crashBetHistory.length - crashWinsCount;

  const activeMines = state.activeMines;
  const effectiveMinesCount = activeMines ? activeMines.minesCount : minesCountInput;
  const safeCount = activeMines ? activeMines.revealedSafe.length : 0;
  const currentMinesMult = activeMines && safeCount > 0 ? calcMinesMultiplier(safeCount, effectiveMinesCount) : 1;
  const nextMinesMult = calcMinesMultiplier(safeCount + 1, effectiveMinesCount);
  const currentMinesCashout = activeMines ? Number((activeMines.stake * currentMinesMult).toFixed(2)) : 0;

  const diceMult = calcDiceMultiplier(selectedFaces.length);
  const diceChancePct = Math.round((selectedFaces.length / BALANCE.dice.faces.length) * 1000) / 10;
  const diceEstPayout = Number((state.bet * diceMult).toFixed(2));
  const toggleDiceFace = (face: DiceFace) => {
    if (state.spinning) return;
    setSelectedFaces((prev) => {
      if (prev.includes(face)) {
        if (prev.length <= BALANCE.dice.minFaces) return prev;
        return prev.filter((f) => f !== face);
      }
      if (prev.length >= BALANCE.dice.maxFaces) return prev;
      return [...prev, face].sort((a, b) => a - b) as DiceFace[];
    });
  };

  const selectedWheelDef =
    BALANCE.wheel.sectors.find((s) => s.id === wheelSelectedSector) ?? BALANCE.wheel.sectors[0];

  const cardBorder =
    mode === 'crash'
      ? 'border-emerald-500/30'
      : mode === 'mines'
        ? 'border-amber-500/30'
        : mode === 'dice'
          ? 'border-cyan-500/30'
          : mode === 'wheel'
            ? 'border-amber-400/35'
            : 'border-fuchsia-500/30';

  const renderStakeButtons = (accent: 'fuchsia' | 'amber' | 'cyan', disabled: boolean) => {
    const activeCls =
      accent === 'amber'
        ? 'bg-amber-500/25 border-amber-400 text-amber-100'
        : accent === 'cyan'
          ? 'bg-cyan-500/25 border-cyan-400 text-cyan-100'
          : 'bg-fuchsia-600/30 border-fuchsia-400 text-fuchsia-100';

    const sliderAccent =
      accent === 'amber'
        ? 'accent-amber-400'
        : accent === 'cyan'
          ? 'accent-cyan-400'
          : 'accent-fuchsia-400';

    return (
      <div className="space-y-1.5">
        <div className="flex items-center gap-2 rounded-lg bg-[#070a12] border border-slate-800/90 px-2.5 py-1.5">
          <span className="text-[11px] font-semibold text-slate-300 shrink-0">
            {t.stakeAmountLabel}: <strong className="text-white font-mono-num">${state.bet}</strong>
          </span>
          <input
            type="range"
            min={10}
            max={100}
            step={1}
            disabled={disabled}
            value={Math.max(10, Math.min(100, Math.round(Number(state.bet) || 25)))}
            onChange={(e) => onSetBet(Number(e.target.value))}
            className={`flex-1 min-w-0 cursor-pointer h-1.5 rounded-lg bg-slate-800 disabled:opacity-50 ${sliderAccent}`}
          />
        </div>
        <div className="grid grid-cols-4 gap-1.5">
          {[10, 25, 50, 100].map((amt) => (
            <button
              key={amt}
              type="button"
              disabled={disabled}
              onClick={() => onSetBet(amt)}
              className={`h-9 rounded-lg text-xs font-bold border font-mono-num transition disabled:opacity-50 ${
                state.bet === amt
                  ? activeCls
                  : 'bg-[#070a12] border-slate-800 text-slate-400 hover:text-slate-200'
              }`}
            >
              ${amt}
            </button>
          ))}
        </div>
      </div>
    );
  };

  return (
    <div className="screen-enter space-y-2">
      <div className={`rounded-2xl bg-[#0c101b] border p-2.5 sm:p-3 space-y-2 ${cardBorder}`}>
        {mode === 'slots' && (
          <div className="space-y-2.5">
            <div className="grid grid-cols-3 gap-2">
              {reels.map((sym, idx) => (
                <div
                  key={idx}
                  className={`h-24 sm:h-32 rounded-xl bg-[#070a12] border border-fuchsia-500/25 flex items-center justify-center text-5xl sm:text-6xl select-none ${
                    state.spinning ? 'reel-spin' : reelWin ? 'reel-win' : ''
                  }`}
                >
                  {sym}
                </div>
              ))}
            </div>

            <button
              type="button"
              data-tour="casino-spin"
              disabled={state.spinning}
              onClick={() => {
                if (state.bet >= BIG_BET) {
                  setConfirm({ title: t.confirmBetTitle, body: t.confirmBetBody, action: onSpinSlots });
                } else {
                  onSpinSlots();
                }
              }}
              className="w-full min-h-[46px] rounded-xl bg-gradient-to-r from-fuchsia-600 to-indigo-600 hover:from-fuchsia-500 hover:to-indigo-500 active:scale-[0.99] text-white font-extrabold text-sm border border-fuchsia-300/25 transition disabled:opacity-50"
            >
              {t.spinBtn} · ${state.bet}
            </button>

            {renderStakeButtons('fuchsia', state.spinning)}

            <div className="rounded-lg bg-[#070a12] border border-slate-800/80 px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px] font-mono-num overflow-x-auto custom-scroll whitespace-nowrap">
              <span>
                💎×3 <strong className="text-emerald-400">x10</strong>
              </span>
              <span className="text-slate-600">·</span>
              <span>
                🚀×3 <strong className="text-emerald-400">x6</strong>
              </span>
              <span className="text-slate-600">·</span>
              <span>
                🍀×3 <strong className="text-emerald-300">x4</strong>
              </span>
              <span className="text-slate-600">·</span>
              <span>
                🍒/🍋/🔔 <strong className="text-amber-300">x2.5</strong>
              </span>
            </div>

            <div className="flex items-center justify-between gap-2 px-0.5 text-[11px] text-slate-400 font-mono-num">
              <span>{t.modeSlots} · RTP 87%</span>
              <span>
                ⚡ -{casinoFocusCost} · 🧠 +{lossStress} / {state.lang === 'en' ? 'loss' : 'проигр.'}
              </span>
            </div>
          </div>
        )}

        {mode === 'crash' && (
          <div className="space-y-2">
            {/* Multiplier, Live Phase & Payout Row */}
            <div className="flex items-baseline justify-between gap-2 font-mono-num px-0.5">
              <div className="flex items-baseline gap-2 min-w-0">
                <div
                  className={`text-2xl sm:text-3xl font-extrabold tracking-tight leading-none shrink-0 ${
                    crashRound.phase === 'flying'
                      ? 'text-emerald-400'
                      : crashRound.phase === 'crashed'
                        ? 'text-rose-400'
                        : 'text-white'
                  }`}
                >
                  {crashRound.multiplier.toFixed(2)}x
                </div>
                <div className="flex items-center gap-1 text-[11px] min-w-0">
                  <span className="font-bold text-slate-500 shrink-0">#{crashRound.roundId}</span>
                  <span aria-hidden="true" className="text-slate-700">
                    ·
                  </span>
                  <span
                    className={`font-bold truncate ${
                      isBettingPhase
                        ? 'text-amber-300'
                        : crashRound.phase === 'flying'
                          ? 'text-emerald-300'
                          : 'text-rose-400'
                    }`}
                  >
                    {isBettingPhase
                      ? state.lang === 'en'
                        ? `Bets ${crashRound.secLeft.toFixed(1)}s`
                        : `Ставки ${crashRound.secLeft.toFixed(1)}с`
                      : crashRound.phase === 'flying'
                        ? state.lang === 'en'
                          ? 'Live'
                          : 'Полёт'
                        : state.lang === 'en'
                          ? `Crash ${crashRound.secLeft.toFixed(1)}s`
                          : `Обвал ${crashRound.secLeft.toFixed(1)}с`}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-300 text-right shrink-0">
                <div>
                  {activeBet && activeBet.cashedOut ? (
                    <>
                      {state.lang === 'en' ? 'Cashed:' : 'Забрано:'}{' '}
                      <strong className="text-emerald-300">+{formatUsd(activeBet.payout)}</strong>
                    </>
                  ) : latestRoundEntry && latestRoundEntry.outcome === 'loss' ? (
                    <>
                      {state.lang === 'en' ? 'Lost:' : 'Потеряно:'}{' '}
                      <strong className="text-rose-400">-{formatUsd(latestRoundEntry.stake)}</strong>
                    </>
                  ) : latestRoundEntry && latestRoundEntry.outcome === 'win' ? (
                    <>
                      {state.lang === 'en' ? 'Won:' : 'Выигрыш:'}{' '}
                      <strong className="text-emerald-300">+{formatUsd(latestRoundEntry.pnlUsd)}</strong>
                    </>
                  ) : (
                    <>
                      {state.lang === 'en' ? 'Payout:' : 'К выплате:'}{' '}
                      <strong className="text-emerald-300">{formatUsd(estPayout)}</strong>
                    </>
                  )}
                </div>
                {latestRoundEntry && (
                  <button
                    type="button"
                    onClick={() => onShareCrashBet(latestRoundEntry)}
                    title={t.shareBtn}
                    className={`w-6 h-6 rounded-md border flex items-center justify-center shrink-0 transition ${
                      latestRoundEntry.outcome === 'win'
                        ? 'bg-emerald-500/20 hover:bg-emerald-500/30 border-emerald-400/45 text-emerald-200'
                        : 'bg-rose-500/15 hover:bg-rose-500/25 border-rose-400/40 text-rose-200'
                    }`}
                  >
                    <Share2 className="w-3 h-3" />
                  </button>
                )}
              </div>
            </div>

            {/* Crash Graph Canvas */}
            <div
              data-tour="casino-crash-graph"
              className="relative w-full h-[156px] sm:h-44 rounded-xl bg-[#050811] border border-slate-800/90 overflow-hidden"
            >
              <canvas ref={crashCanvasRef} className="w-full h-full block" />
              {isBettingPhase && (
                <div className="absolute inset-0 bg-slate-950/75 backdrop-blur-[2px] flex flex-col items-center justify-center p-2 text-center">
                  <div className="text-[11px] font-bold text-amber-300">{t.crashDimTitle}</div>
                  <div className="text-2xl sm:text-3xl font-extrabold text-white font-mono-num my-0.5">
                    {crashRound.secLeft.toFixed(1)}s
                  </div>
                  <div className="text-[11px] text-slate-300">
                    {state.lang === 'en'
                      ? 'Chart dimmed until round launch'
                      : 'График затемнён до старта раунда'}
                  </div>
                </div>
              )}
            </div>

            {/* Recent Crash Multipliers Strip */}
            <div className="flex items-center gap-1.5 overflow-x-auto custom-scroll py-1 px-2 rounded-lg bg-[#070a12] border border-slate-800/80 font-mono-num">
              <span className="text-[11px] font-semibold text-slate-400 shrink-0">
                {t.crashHistoryLabel}
              </span>
              {state.crashHistory.slice(0, 10).map((val, idx) => (
                <span
                  key={idx}
                  className={`text-xs font-extrabold shrink-0 px-1.5 py-0.5 rounded bg-[#0c101b] border border-slate-800/90 ${
                    val >= 2.5
                      ? 'text-emerald-400 border-emerald-500/30'
                      : val < 1.35
                        ? 'text-rose-400 border-rose-500/30'
                        : 'text-slate-200'
                  }`}
                >
                  {val.toFixed(2)}x
                </span>
              ))}
            </div>

            {/* Compact Stake Controls */}
            <div className="rounded-xl bg-[#070a12] border border-slate-800/90 px-2.5 py-2 space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-1.5">
                  <span className="text-slate-300 font-semibold">{t.crashSliderLabel}</span>
                  <strong className="text-emerald-300 font-mono-num">
                    ${activeBet ? activeBet.stake : state.crashBetAmount}
                  </strong>
                </div>
                <div className="flex items-center gap-1 font-mono-num">
                  {[10, 25, 50, 100].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      disabled={betLocked}
                      onClick={() => onSetCrashBetAmount(amt)}
                      className={`h-7 px-2 rounded-md border text-[11px] font-bold transition disabled:opacity-50 ${
                        state.crashBetAmount === amt
                          ? 'bg-emerald-500/25 border-emerald-400/50 text-emerald-200'
                          : 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-300'
                      }`}
                    >
                      ${amt}
                    </button>
                  ))}
                </div>
              </div>

              <input
                type="range"
                min={1}
                max={100}
                step={1}
                disabled={betLocked}
                value={state.crashBetAmount}
                onChange={(e) => onSetCrashBetAmount(Number(e.target.value))}
                className="w-full accent-emerald-400 cursor-pointer h-1.5 rounded-lg bg-slate-800 disabled:opacity-50 block"
              />
            </div>

            {/* Primary Crash Action CTA */}
            <button
              type="button"
              disabled={
                (isBettingPhase && Boolean(activeBet)) ||
                (crashRound.phase === 'flying' && (!activeBet || activeBet.cashedOut)) ||
                crashRound.phase === 'crashed'
              }
              data-tour="casino-crash"
              onClick={() => {
                const placingBet = isBettingPhase && !activeBet;
                if (placingBet && state.crashBetAmount >= BIG_BET) {
                  setConfirm({ title: t.confirmBetTitle, body: t.confirmBetBody, action: onCrashAction });
                } else {
                  onCrashAction();
                }
              }}
              className={`w-full min-h-[46px] rounded-xl font-extrabold text-sm transition font-mono-num ${
                crashRound.phase === 'flying' && activeBet && !activeBet.cashedOut
                  ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                  : isBettingPhase && !activeBet
                    ? 'bg-emerald-600/30 hover:bg-emerald-600/40 border border-emerald-400/50 text-emerald-100'
                    : 'bg-slate-900 border border-slate-800 text-slate-400 disabled:opacity-75'
              }`}
            >
              {isBettingPhase
                ? activeBet
                  ? state.lang === 'en'
                    ? `Bet $${activeBet.stake} Locked (${crashRound.secLeft.toFixed(1)}s)`
                    : `Ставка $${activeBet.stake} принята (${crashRound.secLeft.toFixed(1)}с)`
                  : state.lang === 'en'
                    ? `Place Bet ($${state.crashBetAmount}) · ⚡ -${casinoFocusCost}%`
                    : `Поставить ($${state.crashBetAmount}) · ⚡ -${casinoFocusCost}%`
                : crashRound.phase === 'flying'
                  ? activeBet && !activeBet.cashedOut
                    ? state.lang === 'en'
                      ? `Cash Out ${formatUsd(activeBet.stake * crashRound.multiplier)} (${crashRound.multiplier.toFixed(2)}x)`
                      : `Забрать ${formatUsd(activeBet.stake * crashRound.multiplier)} (${crashRound.multiplier.toFixed(2)}x)`
                    : activeBet?.cashedOut
                      ? state.lang === 'en'
                        ? `Cashed at ${activeBet.cashoutMult.toFixed(2)}x (+${formatUsd(activeBet.payout)})`
                        : `Забрано на ${activeBet.cashoutMult.toFixed(2)}x (+${formatUsd(activeBet.payout)})`
                      : state.lang === 'en'
                        ? 'Round in progress — wait for next bet window'
                        : 'Раунд в полёте — жди окно ставок'
                  : state.lang === 'en'
                    ? `Crashed at ${crashRound.crashPoint.toFixed(2)}x · Next in ${crashRound.secLeft.toFixed(1)}s`
                    : `Дамп ${crashRound.crashPoint.toFixed(2)}x · Новый раунд через ${crashRound.secLeft.toFixed(1)}с`}
            </button>

            {/* Personal Crash Bet History */}
            <div className="rounded-xl bg-[#070a12] border border-slate-800/90 overflow-hidden">
              <button
                type="button"
                onClick={() => setShowCrashHistory((v) => !v)}
                className="w-full px-2.5 py-2 flex items-center justify-between gap-2 text-left hover:bg-slate-800/35 transition"
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <History className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                  <span className="text-[11px] font-bold text-white truncate">
                    {state.lang === 'en' ? 'My Crash Bets' : 'История моих ставок'}
                  </span>
                  <span className="text-[11px] font-mono-num text-slate-400 shrink-0">
                    ({state.crashBetHistory.length})
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0 font-mono-num">
                  {state.crashBetHistory.length > 0 && (
                    <span className="text-[11px] font-bold">
                      <span className="text-emerald-400">{crashWinsCount}W</span>
                      <span className="text-slate-600 mx-1">·</span>
                      <span className="text-rose-400">{crashLossesCount}L</span>
                    </span>
                  )}
                  {showCrashHistory ? (
                    <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                  )}
                </div>
              </button>

              {showCrashHistory && (
                <div className="px-2.5 pb-2.5 pt-1.5 border-t border-slate-800/80 space-y-1.5 max-h-48 overflow-y-auto custom-scroll">
                  {state.crashBetHistory.length === 0 ? (
                    <div className="py-2.5 text-center text-xs text-slate-500">
                      {state.lang === 'en'
                        ? 'No bets yet. Place a Crash bet to record your wins & losses.'
                        : 'Ставок пока нет. Сделай ставку в Краше, чтобы видеть историю и делиться результатами.'}
                    </div>
                  ) : (
                    state.crashBetHistory.slice(0, 20).map((entry) => {
                      const isWin = entry.outcome === 'win';
                      return (
                        <div
                          key={entry.id}
                          className="rounded-lg bg-[#0c101b] border border-slate-800/85 px-2.5 py-1.5 flex items-center justify-between gap-2 text-xs font-mono-num"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-bold text-slate-300">#{entry.roundId}</span>
                              <span className="text-slate-600">·</span>
                              <span className="text-slate-200 font-semibold">${entry.stake}</span>
                              <span className="text-slate-600">·</span>
                              {isWin ? (
                                <span className="font-extrabold text-emerald-400">
                                  {(entry.cashoutMult ?? 1).toFixed(2)}x
                                </span>
                              ) : (
                                <span className="font-extrabold text-rose-400">
                                  💥 {(entry.crashPoint ?? 1).toFixed(2)}x
                                </span>
                              )}
                              {isWin && entry.crashPoint !== null && (
                                <span className="text-[10px] text-slate-500">
                                  (💥 {entry.crashPoint.toFixed(2)}x)
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] text-slate-400 mt-0.5">
                              D{entry.day} · {entry.time}
                              {isWin
                                ? state.lang === 'en'
                                  ? ` · Payout ${formatUsd(entry.payout)}`
                                  : ` · Выплата ${formatUsd(entry.payout)}`
                                : state.lang === 'en'
                                  ? ' · Crashed'
                                  : ' · Обвал'}
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <span className={`font-extrabold ${isWin ? 'text-emerald-400' : 'text-rose-400'}`}>
                              {isWin ? '+' : ''}
                              {formatUsd(entry.pnlUsd)}
                            </span>
                            <button
                              type="button"
                              onClick={() => onShareCrashBet(entry)}
                              title={t.shareBtn}
                              className={`w-7 h-7 rounded-lg border flex items-center justify-center transition ${
                                isWin
                                  ? 'bg-indigo-600/20 hover:bg-indigo-600/35 border-indigo-400/40 text-indigo-200'
                                  : 'bg-rose-500/15 hover:bg-rose-500/25 border-rose-400/35 text-rose-200'
                              }`}
                            >
                              <Share2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {mode === 'mines' && (
          <div className="space-y-2">
            {/* Live Multiplier & Payout Row */}
            <div className="flex items-baseline justify-between gap-2 font-mono-num px-0.5">
              <div className="flex items-baseline gap-2 min-w-0">
                <span className="text-xl sm:text-2xl font-extrabold text-amber-300 leading-none">
                  {activeMines ? `${currentMinesMult.toFixed(2)}x` : `${nextMinesMult.toFixed(2)}x`}
                </span>
                <span className="text-[11px] text-slate-400 truncate">
                  {activeMines
                    ? state.lang === 'en'
                      ? `Next ${nextMinesMult.toFixed(2)}x · ${safeCount}/${25 - effectiveMinesCount}`
                      : `След. ${nextMinesMult.toFixed(2)}x · ${safeCount}/${25 - effectiveMinesCount}`
                    : state.lang === 'en'
                      ? `Step 1 · ${effectiveMinesCount} bombs`
                      : `1 шаг · ${effectiveMinesCount} мин`}
                </span>
              </div>
              <div className="text-xs font-bold text-slate-300 shrink-0">
                {activeMines ? (
                  <>
                    {state.lang === 'en' ? 'Bank:' : 'Забрать:'}{' '}
                    <strong className="text-emerald-300">{formatUsd(currentMinesCashout)}</strong>
                  </>
                ) : (
                  <>
                    {state.lang === 'en' ? 'Bet:' : 'Ставка:'}{' '}
                    <strong className="text-amber-300">${state.bet}</strong>
                  </>
                )}
              </div>
            </div>

            {/* 5x5 Mines Grid */}
            <div
              data-tour="casino-mines-grid"
              className="grid grid-cols-5 gap-1.5 p-1.5 rounded-xl bg-[#050811] border border-slate-800/90"
            >
              {Array.from({ length: BALANCE.mines.gridSize }, (_, idx) => {
                const isSafePicked = Boolean(activeMines?.revealedSafe.includes(idx));
                const isExploded = !activeMines && lastMinesReveal?.explodedIdx === idx;
                const isRevealedMine =
                  !activeMines &&
                  lastMinesReveal !== null &&
                  lastMinesReveal.mines.includes(idx) &&
                  lastMinesReveal.explodedIdx !== idx;
                const isPostRoundSafe =
                  !activeMines &&
                  lastMinesReveal !== null &&
                  !lastMinesReveal.mines.includes(idx);

                return (
                  <button
                    key={idx}
                    type="button"
                    disabled={!activeMines || isSafePicked}
                    onClick={() => onPickMine(idx)}
                    className={`min-h-[46px] sm:min-h-[52px] rounded-xl border flex items-center justify-center text-lg sm:text-xl font-extrabold select-none transition active:scale-95 ${
                      isSafePicked
                        ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200'
                        : isExploded
                          ? 'bg-rose-500/30 border-rose-400 text-rose-200'
                          : isRevealedMine
                            ? 'bg-rose-950/50 border-rose-500/40 text-rose-300 opacity-85'
                            : isPostRoundSafe
                              ? 'bg-emerald-950/25 border-emerald-500/20 text-emerald-300/60'
                              : activeMines
                                ? 'bg-[#0c101b] hover:bg-slate-800/80 border-slate-700/90 text-slate-400 cursor-pointer'
                                : 'bg-[#070a12] border-slate-800/80 text-slate-600'
                    }`}
                  >
                    {isSafePicked ? '💎' : isExploded ? '💥' : isRevealedMine ? '💣' : isPostRoundSafe ? '💎' : ''}
                  </button>
                );
              })}
            </div>

            {/* Mine Count Selector */}
            <div className="grid grid-cols-3 gap-1.5 font-mono-num">
              {BALANCE.mines.validMinesCounts.map((cnt) => {
                const step1 = calcMinesMultiplier(1, cnt);
                const selected = effectiveMinesCount === cnt;
                return (
                  <button
                    key={cnt}
                    type="button"
                    disabled={Boolean(activeMines)}
                    onClick={() => setMinesCountInput(cnt)}
                    className={`min-h-[38px] px-2 rounded-lg border text-xs font-bold flex items-center justify-between gap-1 transition disabled:opacity-50 ${
                      selected
                        ? 'bg-amber-500/20 border-amber-400 text-amber-100'
                        : 'bg-[#070a12] border-slate-800 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <span>💣 {cnt}</span>
                    <span className="text-[11px] text-emerald-300">{step1.toFixed(2)}x</span>
                  </button>
                );
              })}
            </div>

            {renderStakeButtons('amber', Boolean(activeMines))}

            {/* Start / Cashout CTA */}
            {activeMines ? (
              <button
                type="button"
                data-tour="casino-mines-cta"
                disabled={safeCount < 1}
                onClick={onCashoutMines}
                className="w-full min-h-[46px] rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:bg-slate-900 disabled:border disabled:border-slate-800 disabled:text-slate-400 text-slate-950 font-extrabold text-sm font-mono-num transition active:scale-[0.99]"
              >
                {safeCount < 1
                  ? state.lang === 'en'
                    ? 'Tap any tile on the board'
                    : 'Выбери любую клетку на поле'
                  : state.lang === 'en'
                    ? `Cash Out ${formatUsd(currentMinesCashout)} (${currentMinesMult.toFixed(2)}x)`
                    : `Забрать ${formatUsd(currentMinesCashout)} (${currentMinesMult.toFixed(2)}x)`}
              </button>
            ) : (
              <button
                type="button"
                data-tour="casino-mines-cta"
                disabled={state.spinning}
                onClick={() => {
                  if (state.bet >= BIG_BET) {
                    setConfirm({
                      title: t.confirmBetTitle,
                      body: t.confirmBetBody,
                      action: () => onStartMines(minesCountInput),
                    });
                  } else {
                    onStartMines(minesCountInput);
                  }
                }}
                className="w-full min-h-[46px] rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 font-extrabold text-sm transition active:scale-[0.99] disabled:opacity-50"
              >
                {state.lang === 'en' ? `Start Mines · $${state.bet}` : `Начать Мины · $${state.bet}`}
              </button>
            )}

            <div className="flex items-center justify-between gap-2 px-0.5 text-[11px] text-slate-400 font-mono-num">
              <span>{t.modeMines} · RTP 87%</span>
              <span>
                ⚡ -{casinoFocusCost} · 🧠 +{lossStress} / {state.lang === 'en' ? 'mine' : 'мина'}
              </span>
            </div>
          </div>
        )}

        {mode === 'dice' && (
          <div className="space-y-2.5">
            {/* 2D Animated Six-Sided Die Arena */}
            <div className="rounded-xl bg-[#050811] border border-slate-800/90 p-3 space-y-3">
              <div className="flex items-center justify-between gap-3">
                {/* 2D Tumble Die */}
                <div className="relative flex flex-col items-center justify-center pl-2 sm:pl-4 py-1.5 shrink-0">
                  <div
                    aria-hidden="true"
                    className={`absolute w-24 h-24 rounded-full blur-2xl pointer-events-none transition-colors duration-200 ${
                      diceRolling
                        ? 'bg-cyan-500/25'
                        : lastDiceRoll
                          ? lastDiceRoll.won
                            ? 'bg-emerald-500/30'
                            : 'bg-rose-500/25'
                          : 'bg-cyan-500/15'
                    }`}
                  />
                  <div
                    key={diceRolling ? 'rolling' : `settled_${diceHistory.length}`}
                    className={`relative z-10 w-20 h-20 sm:w-24 sm:h-24 rounded-2xl bg-gradient-to-br from-[#1b2742] via-[#11192e] to-[#0a101f] border-2 transition-colors ${
                      diceRolling
                        ? 'dice-tumble-2d border-cyan-400/75 shadow-[0_0_22px_rgba(34,211,238,0.22),inset_0_2px_10px_rgba(255,255,255,0.09)]'
                        : lastDiceRoll
                          ? lastDiceRoll.won
                            ? 'dice-land-pop border-emerald-400/85 shadow-[0_0_22px_rgba(16,185,129,0.28),inset_0_2px_10px_rgba(16,185,129,0.2)]'
                            : 'dice-land-pop border-rose-400/80 shadow-[0_0_20px_rgba(244,63,94,0.24),inset_0_2px_10px_rgba(244,63,94,0.2)]'
                          : 'border-cyan-400/35 shadow-[inset_0_2px_10px_rgba(255,255,255,0.08)]'
                    }`}
                  >
                    <DiePipGrid face={diceRolling ? diceFace : (lastDiceRoll?.roll ?? diceFace)} />
                  </div>
                  <div
                    aria-hidden="true"
                    className={`w-16 h-2.5 mt-2 rounded-full bg-black/75 blur-[3px] ${
                      diceRolling ? 'dice-shadow-hopping' : ''
                    }`}
                  />
                </div>

                {/* Live Roll Readout & Payout */}
                <div className="flex-1 min-w-0 font-mono-num space-y-1.5 text-right">
                  {diceRolling ? (
                    <>
                      <div className="text-lg sm:text-xl font-extrabold text-cyan-300">
                        {state.lang === 'en' ? 'Rolling...' : 'Бросок...'}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {selectedFaces.join(' · ')} ({diceMult.toFixed(2)}x)
                      </div>
                    </>
                  ) : lastDiceRoll ? (
                    <>
                      <div
                        className={`text-xl sm:text-2xl font-extrabold leading-none ${
                          lastDiceRoll.won ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {lastDiceRoll.won
                          ? `+${formatUsd(lastDiceRoll.payout)}`
                          : `-${formatUsd(lastDiceRoll.bet)}`}
                      </div>
                      <div className="text-[11px] text-slate-300">
                        {state.lang === 'en'
                          ? `Rolled ${lastDiceRoll.roll} · ${lastDiceRoll.won ? `Won ${lastDiceRoll.mult.toFixed(2)}x` : 'Missed'}`
                          : `Выпало ${lastDiceRoll.roll} · ${lastDiceRoll.won ? `Победа ${lastDiceRoll.mult.toFixed(2)}x` : 'Мимо'}`}
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="text-xl sm:text-2xl font-extrabold text-cyan-300 leading-none">
                        {diceMult.toFixed(2)}x
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {state.lang === 'en' ? 'Pick 1–5 faces' : 'Выбери 1–5 сторон'}
                      </div>
                    </>
                  )}

                  <div className="pt-1 border-t border-slate-800/80 flex items-center justify-end gap-2 text-xs">
                    <span className="text-slate-400">
                      {selectedFaces.length}/6 ({diceChancePct}%)
                    </span>
                    <span className="text-slate-600">·</span>
                    <strong className="text-emerald-300">{formatUsd(diceEstPayout)}</strong>
                  </div>
                </div>
              </div>

              {/* Recent Rolls Strip */}
              {diceHistory.length > 0 && (
                <div className="flex items-center gap-1.5 overflow-x-auto custom-scroll font-mono-num">
                  {diceHistory.slice(0, 10).map((r, idx) => (
                    <span
                      key={idx}
                      className={`text-[11px] font-extrabold px-2 py-0.5 rounded bg-[#0c101b] border shrink-0 ${
                        r.won
                          ? 'text-emerald-300 border-emerald-500/40'
                          : 'text-rose-400 border-rose-500/30'
                      }`}
                    >
                      🎲 {r.roll}
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* 6-Side Face Picker (1..5 selectable) */}
            <div
              data-tour="casino-dice-faces"
              className="rounded-xl bg-[#070a12] border border-slate-800/90 p-2.5 space-y-2"
            >
              <div className="flex items-center justify-between gap-2 text-[11px] font-mono-num">
                <span className="text-slate-300 font-semibold">
                  {state.lang === 'en'
                    ? `Faces (${selectedFaces.length}/5 max)`
                    : `Стороны (${selectedFaces.length}/5 макс.)`}
                </span>
                <span className="text-cyan-300 font-bold">
                  {diceMult.toFixed(2)}x · {diceChancePct}%
                </span>
              </div>

              <div className="grid grid-cols-6 gap-1.5">
                {BALANCE.dice.faces.map((face) => {
                  const isSelected = selectedFaces.includes(face);
                  const atMaxCap = !isSelected && selectedFaces.length >= BALANCE.dice.maxFaces;
                  return (
                    <button
                      key={face}
                      type="button"
                      disabled={state.spinning || atMaxCap}
                      onClick={() => toggleDiceFace(face)}
                      aria-pressed={isSelected}
                      aria-label={`${state.lang === 'en' ? 'Side' : 'Сторона'} ${face}`}
                      className={`min-h-[58px] py-1.5 px-1 rounded-xl border flex flex-col items-center justify-center gap-1 transition active:scale-95 disabled:opacity-45 ${
                        isSelected
                          ? 'bg-cyan-500/20 border-cyan-400 text-cyan-100 shadow-[0_0_12px_rgba(34,211,238,0.16)]'
                          : 'bg-[#0c101b] border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700'
                      }`}
                    >
                      <MiniDiePips face={face} selected={isSelected} />
                      <span className="text-[11px] font-extrabold font-mono-num leading-none">{face}</span>
                    </button>
                  );
                })}
              </div>

              {/* Quick Face Presets */}
              <div className="grid grid-cols-5 gap-1 font-mono-num">
                {[
                  {
                    id: 'six',
                    label: state.lang === 'en' ? 'Only 6' : 'Только 6',
                    faces: [6] as DiceFace[],
                  },
                  {
                    id: 'even',
                    label: state.lang === 'en' ? 'Even' : 'Чёт',
                    faces: [2, 4, 6] as DiceFace[],
                  },
                  {
                    id: 'odd',
                    label: state.lang === 'en' ? 'Odd' : 'Нечёт',
                    faces: [1, 3, 5] as DiceFace[],
                  },
                  {
                    id: 'low',
                    label: '1–3',
                    faces: [1, 2, 3] as DiceFace[],
                  },
                  {
                    id: 'high',
                    label: '4–6',
                    faces: [4, 5, 6] as DiceFace[],
                  },
                ].map((preset) => {
                  const activePreset =
                    selectedFaces.length === preset.faces.length &&
                    preset.faces.every((f) => selectedFaces.includes(f));
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      disabled={state.spinning}
                      onClick={() => setSelectedFaces([...preset.faces])}
                      className={`h-7 px-1 rounded-md border text-[10px] font-bold whitespace-nowrap transition disabled:opacity-50 ${
                        activePreset
                          ? 'bg-cyan-500/25 border-cyan-400/60 text-cyan-100'
                          : 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-300'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {renderStakeButtons('cyan', state.spinning)}

            <button
              type="button"
              data-tour="casino-dice-cta"
              disabled={state.spinning}
              onClick={() => {
                if (state.bet >= BIG_BET) {
                  setConfirm({
                    title: t.confirmBetTitle,
                    body: t.confirmBetBody,
                    action: () => onRollDice(selectedFaces),
                  });
                } else {
                  onRollDice(selectedFaces);
                }
              }}
              className="w-full min-h-[46px] rounded-xl bg-gradient-to-r from-cyan-500 to-sky-500 hover:from-cyan-400 hover:to-sky-400 text-slate-950 font-extrabold text-sm font-mono-num transition active:scale-[0.99] disabled:opacity-50"
            >
              {diceRolling
                ? state.lang === 'en'
                  ? 'Rolling...'
                  : 'Бросок...'
                : state.lang === 'en'
                  ? `Roll Dice · $${state.bet} (${diceMult.toFixed(2)}x)`
                  : `Бросить кубик · $${state.bet} (${diceMult.toFixed(2)}x)`}
            </button>

            <div className="flex items-center justify-between gap-2 px-0.5 text-[11px] text-slate-400 font-mono-num">
              <span>{t.modeDice} · RTP 87%</span>
              <span>
                ⚡ -{casinoFocusCost} · 🧠 +{lossStress} / {state.lang === 'en' ? 'loss' : 'проигр.'}
              </span>
            </div>
          </div>
        )}

        {mode === 'wheel' && (
          <div className="space-y-2.5">
            {/* SVG 20-Segment Wheel */}
            <div className="relative flex flex-col items-center justify-center rounded-xl bg-[#050811] border border-slate-800/90 py-3 px-2">
              {/* Top Pointer */}
              <div
                aria-hidden="true"
                className="w-0 h-0 border-l-[9px] border-r-[9px] border-t-[14px] border-l-transparent border-r-transparent border-t-amber-300 z-10 -mb-1.5 drop-shadow"
              />
              <div className="relative w-44 h-44 sm:w-52 sm:h-52">
                <svg
                  viewBox="0 0 200 200"
                  className="w-full h-full block"
                  style={{
                    transform: `rotate(${wheelRotationDeg}deg)`,
                    transition: 'transform 2600ms cubic-bezier(0.16, 1, 0.3, 1)',
                  }}
                >
                  {WHEEL_SEGMENTS.map((segId, idx) => {
                    const sec = BALANCE.wheel.sectors.find((s) => s.id === segId)!;
                    const centerDeg = -90 + idx * SEG_ANGLE;
                    const startDeg = centerDeg - SEG_ANGLE / 2;
                    const endDeg = centerDeg + SEG_ANGLE / 2;
                    const isPicked = segId === wheelSelectedSector;
                    return (
                      <path
                        key={idx}
                        d={describeWedge(100, 100, 94, startDeg, endDeg)}
                        fill={sec.color}
                        fillOpacity={isPicked ? 0.92 : 0.42}
                        stroke="#050811"
                        strokeWidth={1.6}
                      />
                    );
                  })}
                  <circle cx={100} cy={100} r={34} fill="#0c101b" stroke="#334155" strokeWidth={2} />
                </svg>
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                  <div className="text-center font-mono-num leading-tight">
                    {state.spinning ? (
                      <span className="text-xs font-extrabold text-amber-300">...</span>
                    ) : wheelResult ? (
                      <>
                        <div
                          className={`text-sm font-extrabold ${
                            wheelResult.won ? 'text-emerald-300' : 'text-rose-400'
                          }`}
                        >
                          {wheelResult.won ? `${wheelResult.mult}x` : '✕'}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {BALANCE.wheel.sectors.find((s) => s.id === wheelResult.landedSector)?.[
                            state.lang === 'en' ? 'enLabel' : 'ruLabel'
                          ]}
                        </div>
                      </>
                    ) : (
                      <div className="text-sm font-extrabold text-amber-300">{selectedWheelDef.mult}x</div>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* 4 Sector Bet Selector */}
            <div className="grid grid-cols-4 gap-1.5 font-mono-num" data-tour="casino-wheel-sectors">
              {BALANCE.wheel.sectors.map((sec) => {
                const selected = wheelSelectedSector === sec.id;
                const pct = Math.round((sec.count / WHEEL_SEGMENTS.length) * 100);
                return (
                  <button
                    key={sec.id}
                    type="button"
                    disabled={state.spinning}
                    onClick={() => onSelectWheelSector(sec.id)}
                    className={`min-h-[48px] px-1.5 py-1 rounded-xl border flex flex-col items-center justify-center gap-0.5 transition disabled:opacity-50 ${
                      selected
                        ? 'bg-slate-800/95 border-amber-300 text-white'
                        : 'bg-[#070a12] border-slate-800 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <div className="flex items-center gap-1 text-[11px] font-bold">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: sec.color }}
                      />
                      <span>{state.lang === 'en' ? sec.enLabel : sec.ruLabel}</span>
                    </div>
                    <div className="text-xs font-extrabold text-emerald-300">{sec.mult}x</div>
                    <div className="text-[10px] text-slate-500 leading-none">{pct}%</div>
                  </button>
                );
              })}
            </div>

            {renderStakeButtons('amber', state.spinning)}

            <button
              type="button"
              data-tour="casino-wheel-cta"
              disabled={state.spinning}
              onClick={() => {
                if (state.bet >= BIG_BET) {
                  setConfirm({
                    title: t.confirmBetTitle,
                    body: t.confirmBetBody,
                    action: onSpinWheel,
                  });
                } else {
                  onSpinWheel();
                }
              }}
              className="w-full min-h-[46px] rounded-xl bg-gradient-to-r from-amber-500 to-rose-500 hover:from-amber-400 hover:to-rose-400 text-white font-extrabold text-sm font-mono-num transition active:scale-[0.99] disabled:opacity-50"
            >
              {state.lang === 'en'
                ? `Spin Wheel · $${state.bet} → ${selectedWheelDef.mult}x`
                : `Крутить колесо · $${state.bet} → ${selectedWheelDef.mult}x`}
            </button>

            <div className="flex items-center justify-between gap-2 px-0.5 text-[11px] text-slate-400 font-mono-num">
              <span>{t.modeWheel} · RTP 87%</span>
              <span>
                ⚡ -{casinoFocusCost} · 🧠 +{lossStress} / {state.lang === 'en' ? 'miss' : 'мимо'}
              </span>
            </div>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(confirm)}
        title={confirm?.title || ''}
        body={confirm?.body}
        confirmLabel={t.confirmYes}
        cancelLabel={t.cancelBtn}
        onConfirm={() => {
          const action = confirm?.action;
          setConfirm(null);
          action?.();
        }}
        onCancel={() => setConfirm(null)}
      />
    </div>
  );
};
