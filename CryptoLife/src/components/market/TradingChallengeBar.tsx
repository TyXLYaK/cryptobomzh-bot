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

    // Ultra-slim single-line always-visible sprint ribbon (expands full rules & rewards on tap)
    return (
      <div
        className={`rounded-xl border px-2.5 py-1 transition ${
          progress.canClaim
            ? 'bg-emerald-950/35 border-emerald-400/55 shadow-[0_0_16px_rgba(16,185,129,0.16)]'
            : progress.claimed
              ? 'bg-[#0b101d]/80 border-slate-800/80'
              : 'bg-[#0c101b] border-slate-800/90'
        }`}
      >
        <div className="flex items-center justify-between gap-2 min-h-[24px]">
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="flex items-center gap-1.5 min-w-0 flex-1 text-left"
          >
            {progress.canClaim ? (
              <Award className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
            ) : (
              <Flame className="w-3.5 h-3.5 text-amber-300 shrink-0" />
            )}

            <div className="flex items-center gap-1.5 min-w-0 flex-1 overflow-hidden text-[11px]">
              <span className="font-bold text-slate-200 shrink-0 whitespace-nowrap">
                {en ? 'Sprint' : 'Спринт'}
              </span>
              <span className="text-slate-500 font-semibold shrink-0" aria-hidden="true">|</span>
              <span className="inline-flex items-center gap-1 font-bold font-mono-num text-amber-200 shrink-0">
                <CoinIcon coinId={targetCoin} className="w-3 h-3 shrink-0" />
                <span>{targetCoin}</span>
              </span>

              {progress.claimed ? (
                <span className="text-[10.5px] text-emerald-300 font-bold truncate">
                  {en ? 'Cleared' : 'Пройден'}
                </span>
              ) : progress.isJoined ? (
                <span
                  className={`text-[10.5px] font-mono-num font-extrabold truncate ${
                    progress.effectiveRoiPct >= targetRoi
                      ? 'text-emerald-300'
                      : progress.liveRoiPct < 0
                        ? 'text-rose-400'
                        : 'text-amber-200'
                  }`}
                >
                  {progress.effectiveRoiPct >= 0 ? '+' : ''}
                  {progress.effectiveRoiPct.toFixed(1)}%/{targetRoi}%
                </span>
              ) : (
                <span className="text-[10.5px] font-mono-num text-slate-300 truncate">
                  +{targetRoi}%
                  <span className="hidden min-[360px]:inline">
                    {' '}
                    →{' '}
                    <span className="text-emerald-300 font-bold">
                      $
                      {reward.cash >= 1000
                        ? `${(reward.cash / 1000).toFixed(reward.cash % 1000 === 0 ? 0 : 1)}k`
                        : reward.cash}
                    </span>
                  </span>
                </span>
              )}

              <span className="text-slate-500 font-semibold shrink-0" aria-hidden="true">|</span>
              <span className="inline-flex items-center gap-0.5 text-[10px] font-mono-num text-slate-400 shrink-0">
                <Timer className="w-3 h-3 shrink-0" />
                <span>{formatMmSs(progress.window.secLeft)}</span>
              </span>
            </div>

            <span className="text-slate-500 shrink-0">
              {expanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
            </span>
          </button>

          <div className="shrink-0 flex items-center gap-1">
            {progress.claimed ? (
              <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-400/35 text-[10px] font-extrabold text-emerald-300 whitespace-nowrap">
                ✓ {en ? 'Done' : 'Готово'}
              </span>
            ) : progress.canClaim ? (
              <button
                type="button"
                onClick={onClaimChallenge}
                className="h-6 px-2 rounded-md bg-emerald-500 hover:bg-emerald-400 active:scale-[0.97] text-slate-950 text-[10.5px] font-extrabold whitespace-nowrap transition"
              >
                {en ? 'Claim' : 'Забрать'}
              </button>
            ) : !progress.isJoined ? (
              <button
                type="button"
                onClick={onStartChallenge}
                className="h-6 px-2 rounded-md bg-amber-400/90 hover:bg-amber-300 active:scale-[0.97] text-slate-950 text-[10.5px] font-extrabold whitespace-nowrap transition"
              >
                {en ? 'Start' : 'Старт'}
              </button>
            ) : !isSelectedTarget ? (
              <button
                type="button"
                onClick={() => onSelectCoin(targetCoin)}
                className="h-6 px-2 rounded-md bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/45 text-amber-100 text-[10px] font-extrabold whitespace-nowrap transition"
              >
                {en ? `Go ${targetCoin}` : `К ${targetCoin}`}
              </button>
            ) : (
              <span
                className={`px-1.5 py-0.5 rounded-md border text-[10px] font-mono-num font-bold whitespace-nowrap ${
                  tradesDone >= 1
                    ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300'
                    : 'bg-slate-900 border-slate-700 text-slate-300'
                }`}
              >
                {tradesDone}/1
              </span>
            )}
          </div>
        </div>

        {expanded && (
          <div className="mt-1.5 pt-1.5 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-slate-300">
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
