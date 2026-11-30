import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronRight, Dices, History, Share2, TrendingUp } from 'lucide-react';
import { I18N } from '../data/gameData';
import { ConfirmDialog } from './ConfirmDialog';
import type { CasinoMode, CrashBetHistoryEntry, CrashRoundState, GameState } from '../types/game';
import { formatUsd, getStatusModifiers } from '../utils/gameEngine';

const BIG_BET = 50;

interface CasinoPanelProps {
  state: GameState;
  reels: [string, string, string];
  reelWin: boolean;
  crashRound: CrashRoundState;
  onSwitchMode: (mode: CasinoMode) => void;
  onSetBet: (amt: number) => void;
  onSpinSlots: () => void;
  onSetCrashBetAmount: (amt: number) => void;
  onCrashAction: () => void;
  onShareCrashBet: (entry: CrashBetHistoryEntry) => void;
}

export const CasinoPanel: React.FC<CasinoPanelProps> = ({
  state,
  reels,
  reelWin,
  crashRound,
  onSwitchMode,
  onSetBet,
  onSpinSlots,
  onSetCrashBetAmount,
  onCrashAction,
  onShareCrashBet,
}) => {
  const t = I18N[state.lang];
  const crashCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [confirm, setConfirm] = useState<null | { title: string; body: string; action: () => void }>(null);
  const [showCrashHistory, setShowCrashHistory] = useState(true);
  const m = getStatusModifiers(state);
  const isCrash = state.casinoMode === 'crash';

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

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.1)';
    ctx.lineWidth = 1;
    for (let i = 1; i <= 3; i++) {
      const y = (h / 4) * i;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    const padX = 10;
    const padY = 12;
    const plotW = Math.max(10, w - padX * 2);
    const plotH = Math.max(10, h - padY * 2);
    const isCrashed = crashRound.phase === 'crashed';
    const isFlying = crashRound.phase === 'flying';
    const maxM = Math.max(2.0, crashRound.multiplier * 1.15);
    const steps = 40;
    const activeSteps = isFlying ? Math.max(2, Math.round(crashRound.progress * steps)) : isCrashed ? steps : 0;

    if (activeSteps >= 2) {
      const stroke = isCrashed ? '#fb7185' : '#34d399';
      const pts: Array<{ x: number; y: number }> = [];
      for (let i = 0; i <= activeSteps; i++) {
        const frac = i / steps;
        const mVal = 1.0 + (Math.max(1.0, crashRound.multiplier) - 1.0) * Math.pow(frac, 1.15);
        const x = padX + frac * plotW;
        const normY = Math.max(0, Math.min(1, (mVal - 1.0) / Math.max(0.4, maxM - 1.0)));
        pts.push({ x, y: h - padY - normY * plotH });
      }
      const grad = ctx.createLinearGradient(0, padY, 0, h);
      grad.addColorStop(0, isCrashed ? 'rgba(251, 113, 133, 0.25)' : 'rgba(52, 211, 153, 0.25)');
      grad.addColorStop(1, 'rgba(7, 10, 20, 0)');

      ctx.beginPath();
      ctx.moveTo(pts[0].x, h);
      pts.forEach((p) => ctx.lineTo(p.x, p.y));
      ctx.lineTo(pts[pts.length - 1].x, h);
      ctx.closePath();
      ctx.fillStyle = grad;
      ctx.fill();

      ctx.beginPath();
      pts.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 2.5;
      ctx.stroke();

      const tip = pts[pts.length - 1];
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

  return (
    <div className="screen-enter space-y-3">
      <div
        className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-1.5 grid grid-cols-2 gap-1.5"
        data-tour="casino-mode"
      >
        <button
          type="button"
          disabled={state.spinning}
          onClick={() => onSwitchMode('slots')}
          className={`min-h-[40px] rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 ${
            !isCrash
              ? 'bg-fuchsia-600/25 border border-fuchsia-400/50 text-fuchsia-100'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Dices className="w-3.5 h-3.5" />
          <span>{t.modeSlots}</span>
        </button>
        <button
          type="button"
          disabled={state.spinning}
          onClick={() => onSwitchMode('crash')}
          className={`min-h-[40px] rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 ${
            isCrash
              ? 'bg-emerald-600/25 border border-emerald-400/50 text-emerald-100'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <TrendingUp className="w-3.5 h-3.5" />
          <span>{t.modeCrash}</span>
        </button>
      </div>

      {!isCrash ? (
        <div className="rounded-2xl bg-[#0c101b] border border-fuchsia-500/30 p-3.5 space-y-3">

          <div className="grid grid-cols-3 gap-2.5 py-1">
            {reels.map((sym, idx) => (
              <div
                key={idx}
                className={`h-28 sm:h-32 rounded-2xl bg-[#070a12] border border-fuchsia-500/25 flex items-center justify-center text-5xl sm:text-6xl select-none ${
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
            className="w-full min-h-[48px] rounded-xl bg-gradient-to-r from-fuchsia-600 to-indigo-600 hover:from-fuchsia-500 hover:to-indigo-500 active:scale-[0.99] text-white font-extrabold text-sm border border-fuchsia-300/25 transition disabled:opacity-50"
          >
            {t.spinBtn} · ${state.bet}
          </button>

          <div className="grid grid-cols-4 gap-1.5">
            {[10, 25, 50, 100].map((amt) => (
              <button
                key={amt}
                type="button"
                disabled={state.spinning}
                onClick={() => onSetBet(amt)}
                className={`h-10 rounded-xl text-xs font-bold border font-mono-num transition ${
                  state.bet === amt
                    ? 'bg-fuchsia-600/30 border-fuchsia-400 text-fuchsia-100'
                    : 'bg-[#070a12] border-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                ${amt}
              </button>
            ))}
          </div>

          <div className="rounded-lg bg-[#070a12] border border-slate-800/80 px-2.5 py-2 flex items-center justify-between gap-2 text-[11px] font-mono-num overflow-x-auto custom-scroll whitespace-nowrap">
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

          <p className="text-[11px] text-slate-400">
            {state.lang === 'en'
              ? `Wins ease stress; loss adds +${Math.max(2, m.casinoLossStress)}% 🧠.`
              : `Победа снижает стресс, проигрыш +${Math.max(2, m.casinoLossStress)}% 🧠.`}
          </p>
        </div>
      ) : (
        <div className="rounded-2xl bg-[#0c101b] border border-emerald-500/30 p-3.5 space-y-3">
          <div className="rounded-xl bg-[#070a12] border border-slate-800/90 p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2 text-xs font-mono-num">
              <div className="flex items-center gap-2 min-w-0">
                <span className="font-bold text-slate-300">#{crashRound.roundId}</span>
                <span aria-hidden="true" className="text-slate-600">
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
                      ? 'Betting window (5s)'
                      : 'Окно ставок (5с)'
                    : crashRound.phase === 'flying'
                      ? state.lang === 'en'
                        ? 'Multiplier rising'
                        : 'Рост множителя'
                      : state.lang === 'en'
                        ? 'Crashed'
                        : 'Обвал графика'}
                </span>
              </div>
              {crashRound.phase !== 'flying' && (
                <span className="text-white font-bold shrink-0">{crashRound.secLeft.toFixed(1)}s</span>
              )}
            </div>

            <div className="flex items-baseline justify-between gap-2 font-mono-num">
              <div
                className={`text-3xl font-extrabold tracking-tight ${
                  crashRound.phase === 'flying'
                    ? 'text-emerald-400'
                    : crashRound.phase === 'crashed'
                      ? 'text-rose-400'
                      : 'text-white'
                }`}
              >
                {crashRound.multiplier.toFixed(2)}x
              </div>
              <div className="flex items-center gap-2 text-xs font-bold text-slate-300 text-right">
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
                      {state.lang === 'en' ? 'Est. payout:' : 'К выплате:'}{' '}
                      <strong className="text-emerald-300">{formatUsd(estPayout)}</strong>
                    </>
                  )}
                </div>
                {latestRoundEntry && (
                  <button
                    type="button"
                    onClick={() => onShareCrashBet(latestRoundEntry)}
                    title={t.shareBtn}
                    className={`w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 transition ${
                      latestRoundEntry.outcome === 'win'
                        ? 'bg-emerald-500/20 hover:bg-emerald-500/30 border-emerald-400/45 text-emerald-200'
                        : 'bg-rose-500/15 hover:bg-rose-500/25 border-rose-400/40 text-rose-200'
                    }`}
                  >
                    <Share2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            <div className="relative w-full h-40 rounded-xl bg-[#050811] border border-slate-800/90 overflow-hidden">
              <canvas ref={crashCanvasRef} className="w-full h-full block" />
              {isBettingPhase && (
                <div className="absolute inset-0 bg-slate-950/75 backdrop-blur-[2px] flex flex-col items-center justify-center p-3 text-center">
                  <div className="text-xs font-bold text-amber-300">{t.crashDimTitle}</div>
                  <div className="text-3xl font-extrabold text-white font-mono-num my-1">
                    {crashRound.secLeft.toFixed(1)}s
                  </div>
                  <div className="text-xs text-slate-300">
                    {state.lang === 'en'
                      ? 'Chart dimmed until round launch'
                      : 'График затемнён до старта раунда'}
                  </div>
                </div>
              )}
            </div>

            <div className="flex items-center gap-2 overflow-x-auto custom-scroll py-1 px-2.5 rounded-lg bg-[#0c101b] border border-slate-800/80 font-mono-num">
              <span className="text-xs font-semibold text-slate-400 shrink-0">
                {t.crashHistoryLabel}
              </span>
              {state.crashHistory.slice(0, 10).map((val, idx) => (
                <span
                  key={idx}
                  className={`text-sm font-extrabold shrink-0 px-1.5 py-0.5 rounded bg-[#070a12] border border-slate-800/90 ${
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
          </div>

          <div className="rounded-xl bg-[#070a12] border border-slate-800/90 p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2">
                <span className="text-slate-300 font-semibold">{t.crashSliderLabel}</span>
                <strong className="text-emerald-300 font-mono-num">
                  ${activeBet ? activeBet.stake : state.crashBetAmount}
                </strong>
              </div>
              <div className="flex items-center gap-1.5 font-mono-num">
                {[25, 50, 100].map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    disabled={betLocked}
                    onClick={() => onSetCrashBetAmount(amt)}
                    className={`h-8 px-2.5 rounded-lg border text-xs font-bold transition disabled:opacity-50 ${
                      state.crashBetAmount === amt
                        ? 'bg-emerald-500/25 border-emerald-400/50 text-emerald-200'
                        : 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-200'
                    }`}
                  >
                    {`$${amt}`}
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
              className="w-full accent-emerald-400 cursor-pointer h-2 rounded-lg bg-slate-800 disabled:opacity-50"
            />
          </div>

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
            className={`w-full min-h-[48px] rounded-xl font-extrabold text-sm transition font-mono-num ${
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
                  ? `Place Bet ($${state.crashBetAmount})`
                  : `Поставить ($${state.crashBetAmount})`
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
              className="w-full px-3 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-slate-800/35 transition"
            >
              <div className="flex items-center gap-2 min-w-0">
                <History className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                <span className="text-xs font-bold text-white truncate">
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
                  <ChevronDown className="w-4 h-4 text-slate-400" />
                ) : (
                  <ChevronRight className="w-4 h-4 text-slate-400" />
                )}
              </div>
            </button>

            {showCrashHistory && (
              <div className="px-2.5 pb-2.5 pt-1.5 border-t border-slate-800/80 space-y-1.5 max-h-56 overflow-y-auto custom-scroll">
                {state.crashBetHistory.length === 0 ? (
                  <div className="py-3 text-center text-xs text-slate-500">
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
                        className="rounded-lg bg-[#0c101b] border border-slate-800/85 px-2.5 py-2 flex items-center justify-between gap-2 text-xs font-mono-num"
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
