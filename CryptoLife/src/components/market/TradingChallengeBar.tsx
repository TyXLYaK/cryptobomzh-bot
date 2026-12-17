import React, { memo, useEffect, useState } from 'react';
import { Award, ChevronDown, ChevronUp, Flame, Shield, Timer, Zap } from 'lucide-react';
import {
  getTradingChallengeProgress,
  getTradingChallengeReward,
} from '../../core/tradingChallenge';
import type { CoinId, GameState } from '../../types/game';
import { CoinIcon } from '../CoinIcon';

interface TradingChallengeBarProps {
  state: GameState;
  netWorth: number;
  selectedCoin: CoinId;
  onSelectCoin: (coinId: CoinId) => void;
  onStartChallenge: () => void;
  onClaimChallenge: () => void;
}

function formatMmSs(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${rem < 10 ? '0' : ''}${rem}`;
}

export const TradingChallengeBar: React.FC<TradingChallengeBarProps> = memo(
  ({ state, netWorth, selectedCoin, onSelectCoin, onStartChallenge, onClaimChallenge }) => {
    const en = state.lang === 'en';
    const [nowMs, setNowMs] = useState(() => Date.now());
    const [expanded, setExpanded] = useState(false);

    useEffect(() => {
      const id = window.setInterval(() => setNowMs(Date.now()), 1000);
      return () => window.clearInterval(id);
    }, []);

    const progress = getTradingChallengeProgress(state.tradingChallenge, netWorth, nowMs);
    const reward = getTradingChallengeReward(state.housingId);
    const targetCoin = progress.window.coinId;
    const targetRoi = progress.window.targetRoiPct;
    const tradesDone =
      progress.isJoined && state.tradingChallenge ? state.tradingChallenge.tradesOnCoin : 0;
    const isSelectedTarget = selectedCoin === targetCoin;

    // Auto-show compact strip; expand details on tap
    return (
      <div
        className={`rounded-2xl border px-3 py-2 transition ${
          progress.canClaim
            ? 'bg-emerald-950/35 border-emerald-400/55 shadow-[0_0_18px_rgba(16,185,129,0.16)]'
            : progress.claimed
              ? 'bg-[#0b101d]/80 border-slate-800/80'
              : 'bg-[#0c1120] border-amber-500/30'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="flex items-center gap-2 min-w-0 flex-1 text-left"
          >
            <div
              className={`w-7 h-7 rounded-xl flex items-center justify-center shrink-0 border ${
                progress.canClaim
                  ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300'
                  : 'bg-amber-500/15 border-amber-400/40 text-amber-300'
              }`}
            >
              {progress.canClaim ? (
                <Award className="w-4 h-4" />
              ) : (
                <Flame className="w-4 h-4" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 text-[11.5px] font-extrabold text-white leading-tight truncate">
                <span>{en ? '15m Sprint' : 'Спринт 15м'}</span>
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-slate-900 border border-slate-700/80 text-[10px] font-mono-num text-amber-200">
                  <CoinIcon coinId={targetCoin} className="w-3 h-3 shrink-0" />
                  <span>{targetCoin}</span>
                </span>
                <span className="inline-flex items-center gap-0.5 text-[10px] font-mono-num text-slate-400 shrink-0">
                  <Timer className="w-3 h-3" />
                  <span>{formatMmSs(progress.window.secLeft)}</span>
                </span>
              </div>
              <div className="text-[10.5px] text-slate-400 font-mono-num truncate mt-0.5">
                {progress.claimed ? (
                  <span className="text-emerald-300 font-bold">
                    {en ? 'Cleared! Next sprint soon' : 'Пройдено! Скоро новый спринт'}
                  </span>
                ) : progress.isJoined ? (
                  <>
                    <span
                      className={
                        progress.effectiveRoiPct >= targetRoi
                          ? 'text-emerald-300 font-bold'
                          : progress.liveRoiPct < 0
                            ? 'text-rose-400 font-bold'
                            : 'text-amber-200 font-bold'
                      }
                    >
                      ROI {progress.effectiveRoiPct >= 0 ? '+' : ''}
                      {progress.effectiveRoiPct.toFixed(2)}% / +{targetRoi}%
                    </span>
                    <span className="text-slate-500"> · </span>
                    <span className={tradesDone >= 1 ? 'text-emerald-300' : 'text-slate-300'}>
                      {en ? `Trades ${tradesDone}/1` : `Сделки ${tradesDone}/1`}
                    </span>
                  </>
                ) : (
                  <span>
                    {en
                      ? `Goal: +${targetRoi}% ROI on ${targetCoin} → +$${reward.cash} · 🛡️+1`
                      : `Цель: +${targetRoi}% ROI на ${targetCoin} → +$${reward.cash} · 🛡️+1`}
                  </span>
                )}
              </div>
            </div>
            <span className="text-slate-500 shrink-0">
              {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </span>
          </button>

          <div className="shrink-0 flex items-center gap-1.5">
            {progress.claimed ? (
              <span className="px-2 py-1 rounded-lg bg-emerald-500/15 border border-emerald-400/35 text-[10px] font-extrabold text-emerald-300 whitespace-nowrap">
                ✓ {en ? 'Done' : 'Готово'}
              </span>
            ) : progress.canClaim ? (
              <button
                type="button"
                onClick={onClaimChallenge}
                className="min-h-[34px] px-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 active:scale-[0.97] text-slate-950 text-[11px] font-extrabold whitespace-nowrap transition"
              >
                {en ? 'Claim' : 'Забрать'}
              </button>
            ) : !progress.isJoined ? (
              <button
                type="button"
                onClick={onStartChallenge}
                className="min-h-[34px] px-3 rounded-xl bg-amber-400 hover:bg-amber-300 active:scale-[0.97] text-slate-950 text-[11px] font-extrabold whitespace-nowrap transition"
              >
                {en ? 'Start' : 'Старт'}
              </button>
            ) : !isSelectedTarget ? (
              <button
                type="button"
                onClick={() => onSelectCoin(targetCoin)}
                className="min-h-[34px] px-2.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/45 text-amber-100 text-[11px] font-extrabold whitespace-nowrap transition"
              >
                {en ? `Go ${targetCoin}` : `К ${targetCoin}`}
              </button>
            ) : null}
          </div>
        </div>

        {expanded && (
          <div className="mt-2 pt-2 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-slate-300">
            <div className="leading-snug">
              {en
                ? `Start the 15-min sprint, make at least 1 trade on ${targetCoin} (spot or futures) and grow net worth by +${targetRoi}%.`
                : `Запусти 15-минутный спринт, сделай минимум 1 сделку по ${targetCoin} (спот или фьючерс) и увеличь капитал на +${targetRoi}%.`}
            </div>
            <div className="flex items-center gap-1.5 font-mono-num font-bold shrink-0">
              <span className="px-1.5 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-400/30 text-emerald-300">
                +${reward.cash}
              </span>
              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-amber-500/15 border border-amber-400/30 text-amber-200">
                <Zap className="w-3 h-3" />+{reward.vaultEnergy}
              </span>
              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-cyan-500/15 border border-cyan-400/35 text-cyan-200">
                <Shield className="w-3 h-3" />+{reward.liquidationShields}
              </span>
            </div>
          </div>
        )}
      </div>
    );
  }
);
