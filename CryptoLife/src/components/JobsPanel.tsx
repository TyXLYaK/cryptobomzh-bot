import React, { useEffect, useState } from 'react';
import { Briefcase, Clock, Lock } from 'lucide-react';
import { BALANCE, SIDE_JOB_IDS, SIDE_JOB_META } from '../core/balance';
import { I18N, SIDE_JOB_MAX_GROSS_ASSETS } from '../data/gameData';
import type { Coin, GameState, SideJobId } from '../types/game';
import { canWorkSideJob, formatUsd, getGrossAssets } from '../utils/gameEngine';
import { SideJobArt } from './ShopItemArt';

interface JobsPanelProps {
  state: GameState;
  coins: Coin[];
  nowMs: number;
  tourSandboxActive?: boolean;
  onSideJob: (type: SideJobId) => void;
}

function formatShiftDuration(sec: number, isEn: boolean): string {
  if (sec < 60) return `${sec}${isEn ? 's' : 'с'}`;
  const m = Math.floor(sec / 60);
  const rem = sec % 60;
  if (rem === 0) return `${m}${isEn ? 'm' : 'м'}`;
  return isEn ? `${m}m ${rem}s` : `${m}м ${rem}с`;
}

function formatLiveClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

const JOB_ACCENTS: Record<SideJobId, string> = {
  dogwalk: 'from-amber-500/20 via-orange-500/10 to-slate-900 border-amber-400/35',
  courier: 'from-sky-500/20 via-cyan-500/10 to-slate-900 border-sky-400/35',
  barista: 'from-orange-500/20 via-amber-500/10 to-slate-900 border-orange-400/35',
  promo: 'from-fuchsia-500/20 via-purple-500/10 to-slate-900 border-fuchsia-400/35',
  loader: 'from-indigo-500/20 via-slate-800/40 to-slate-900 border-indigo-400/35',
  qa_test: 'from-emerald-500/20 via-teal-500/10 to-slate-900 border-emerald-400/35',
};

export const JobsPanel: React.FC<JobsPanelProps> = ({
  state,
  coins,
  nowMs,
  tourSandboxActive = false,
  onSideJob,
}) => {
  const t = I18N[state.lang];
  const [liveMs, setLiveMs] = useState<number>(nowMs);
  const activeJob = state.activeSideJob;

  useEffect(() => {
    setLiveMs(nowMs);
  }, [nowMs]);

  useEffect(() => {
    if (!activeJob) return;
    setLiveMs(Date.now());
    const id = window.setInterval(() => setLiveMs(Date.now()), 100);
    return () => window.clearInterval(id);
  }, [activeJob]);

  const grossAssets = getGrossAssets(state, coins);
  const jobsUnlocked = canWorkSideJob(state, coins);
  const isEn = state.lang === 'en';
  const capPct = Math.min(100, Math.round((grossAssets / Math.max(1, SIDE_JOB_MAX_GROSS_ASSETS)) * 100));

  const jobCards = SIDE_JOB_IDS.map((id) => {
    const cfg = BALANCE.sideJob[id];
    const meta = SIDE_JOB_META[id];
    return {
      id,
      icon: meta.icon,
      title: isEn ? meta.enTitle : meta.ruTitle,
      pay: cfg.payout,
      durationSec: cfg.timeCostSec,
      focusCost: cfg.focusCost,
      stressGain: cfg.stressGain,
    };
  });

  const activeTotalMs = activeJob ? Math.max(1000, activeJob.endsAtMs - activeJob.startedAtMs) : 1000;
  const activeLeftMs = activeJob ? Math.max(0, activeJob.endsAtMs - liveMs) : 0;
  const activeLeftSec = Math.ceil(activeLeftMs / 1000);
  const activeProgress = activeJob ? Math.min(1, Math.max(0, 1 - activeLeftMs / activeTotalMs)) : 0;

  return (
    <div className="screen-enter space-y-3">
      <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3.5 space-y-3">
        {/* Header + Visual Gross-Assets Cap Meter */}
        <div className="flex items-center justify-between gap-2">
          <div className="font-bold text-sm text-white flex items-center gap-2">
            <Briefcase className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{t.sideJobTitle}</span>
          </div>
          <div className="flex items-center gap-1.5 text-xs font-mono-num">
            {!jobsUnlocked && <Lock className="w-3.5 h-3.5 text-amber-400 shrink-0" />}
            <span className={jobsUnlocked ? 'text-emerald-300 font-bold' : 'text-amber-300 font-bold'}>
              {formatUsd(grossAssets, 0)}
            </span>
            <span className="text-slate-500">/ ${SIDE_JOB_MAX_GROSS_ASSETS}</span>
          </div>
        </div>

        <div className="space-y-1">
          <div className="h-1.5 w-full rounded-full bg-slate-900 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${
                jobsUnlocked
                  ? 'bg-gradient-to-r from-emerald-500 to-teal-400'
                  : 'bg-amber-500'
              }`}
              style={{ width: `${capPct}%` }}
            />
          </div>
          {!jobsUnlocked && (
            <div className="text-[11px] text-amber-300/90 font-medium">
              {isEn
                ? `Capital > $${SIDE_JOB_MAX_GROSS_ASSETS} — time for the Exchange`
                : `Капитал выше $${SIDE_JOB_MAX_GROSS_ASSETS} — пора на Биржу`}
            </div>
          )}
        </div>

        {/* Visual Infographic Shift Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {jobCards.map((card, idx) => {
            const isRunningThis = activeJob?.job === card.id;
            const isOtherRunning = Boolean(activeJob && activeJob.job !== card.id);
            const disabled =
              !tourSandboxActive && (!jobsUnlocked || Boolean(activeJob) || state.sleepSecLeft > 0);
            const payoutShown = isRunningThis && activeJob ? activeJob.payout : card.pay;

            return (
              <button
                key={card.id}
                type="button"
                data-tour={idx === 0 ? 'bank-job' : undefined}
                disabled={disabled}
                onClick={() => onSideJob(card.id)}
                className={`min-h-[82px] p-3 rounded-2xl border text-left flex items-center gap-3 transition active:scale-[0.99] ${
                  isRunningThis
                    ? 'bg-emerald-950/30 border-emerald-400/60 cursor-default shadow-[0_6px_18px_rgba(16,185,129,0.14)]'
                    : 'bg-[#070a12] hover:bg-slate-900/90 border-slate-800/90 disabled:opacity-45 disabled:cursor-not-allowed'
                }`}
              >
                {/* Illustrated Job Emblem Tile */}
                <div
                  className={`relative w-12 h-12 rounded-xl border bg-gradient-to-br flex items-center justify-center shrink-0 ${
                    JOB_ACCENTS[card.id]
                  }`}
                >
                  <SideJobArt
                    jobId={card.id}
                    className="w-9 h-9 drop-shadow-[0_2px_5px_rgba(0,0,0,0.5)]"
                  />
                  <span className="absolute -top-1.5 -left-1.5 px-1 py-[1px] rounded bg-[#0c101b] border border-slate-700/80 text-[9px] font-mono-num font-bold text-slate-300 leading-none">
                    #{idx + 1}
                  </span>
                </div>

                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-extrabold text-[13px] text-white truncate">
                      {card.title}
                    </span>
                    <span className="text-sm font-black text-emerald-400 font-mono-num tabular-nums shrink-0">
                      +${payoutShown}
                    </span>
                  </div>

                  {isRunningThis ? (
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-[11px] font-mono-num">
                        <span className="text-emerald-300 font-semibold flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          <span>{isEn ? 'Working' : 'В работе'}</span>
                        </span>
                        <span className="text-white font-bold tabular-nums">
                          {formatLiveClock(activeLeftSec)}
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-slate-800/90 overflow-hidden">
                        <div
                          className="h-full w-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-300 origin-left transition-transform duration-100 ease-linear"
                          style={{ transform: `scaleX(${activeProgress})` }}
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between gap-2 text-[11px] font-mono-num tabular-nums text-slate-300">
                      <div className="flex items-center gap-2.5">
                        <span className="inline-flex items-center gap-1 text-slate-200 font-semibold whitespace-nowrap">
                          <Clock className="w-3 h-3 text-sky-400 shrink-0" />
                          {formatShiftDuration(card.durationSec, isEn)}
                        </span>
                        <span className="inline-flex items-center gap-0.5 text-amber-300 font-bold whitespace-nowrap">
                          <span aria-hidden="true">⚡</span>
                          <span>-{card.focusCost}</span>
                        </span>
                        <span className="inline-flex items-center gap-0.5 text-sky-300 font-bold whitespace-nowrap">
                          <span aria-hidden="true">🧠</span>
                          <span>-{card.stressGain}</span>
                        </span>
                      </div>
                      {isOtherRunning && (
                        <span className="text-[10px] text-slate-500 shrink-0">
                          {isEn ? 'Busy' : 'Занят'}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
