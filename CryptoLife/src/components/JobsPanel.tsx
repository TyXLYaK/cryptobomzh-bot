import React, { useEffect, useState } from 'react';
import { ArrowRight, Briefcase, CheckCircle2, ChevronDown, Clock, Lock } from 'lucide-react';
import { BALANCE, SIDE_JOB_IDS, SIDE_JOB_META } from '../core/balance';
import { I18N, SIDE_JOB_MAX_GROSS_ASSETS } from '../data/gameData';
import type { Coin, GameState, SideJobId } from '../types/game';
import { canWorkSideJob, formatUsd, getGrossAssets } from '../utils/gameEngine';
import { useClockMs } from '../utils/clockStore';
import { SideJobArt } from './art/SideJobArt';
import { EnergyIcon, MentalIcon } from './HudIcons';
import { tr } from '../utils/i18n';

interface JobsPanelProps {
  state: GameState;
  coins: Coin[];
  nowMs?: number;
  tourSandboxActive?: boolean;
  onSideJob: (type: SideJobId) => void;
  onGoToExchange?: () => void;
  onOpenConsumablesShop?: () => void;
  onSleep?: () => void;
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

const JobsPanelInner: React.FC<JobsPanelProps> = ({
  state,
  coins,
  nowMs: propNowMs,
  tourSandboxActive = false,
  onSideJob,
  onGoToExchange,
  onOpenConsumablesShop,
  onSleep,
}) => {
  const t = I18N[state.lang];
  const activeJob = state.activeSideJob;
  const clockNowMs = useClockMs(1000, propNowMs === undefined);
  const nowMs = propNowMs ?? clockNowMs;
  const [smoothMs, setSmoothMs] = useState<number>(nowMs);
  const [showLockedShifts, setShowLockedShifts] = useState(false);

  useEffect(() => {
    if (!activeJob) return;
    setSmoothMs(Date.now());
    const id = window.setInterval(() => setSmoothMs(Date.now()), 300);
    return () => window.clearInterval(id);
  }, [activeJob]);

  const liveMs = activeJob ? smoothMs : nowMs;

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
      <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 overflow-hidden">
        {/* Elevated Section Header + Visual Gross-Assets Cap Meter */}
        <div className="px-3.5 py-2.5 bg-emerald-500/[0.06] border-b border-emerald-400/20 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-6 h-6 rounded-lg bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 flex items-center justify-center shrink-0">
              <Briefcase className="w-3.5 h-3.5" />
            </span>
            <span className="font-bold text-[13px] text-emerald-200 tracking-tight truncate">
              {t.sideJobTitle}
            </span>
          </div>
          <div className="flex items-center gap-1.5 text-xs font-mono-num shrink-0">
            {!jobsUnlocked && <Lock className="w-3.5 h-3.5 text-amber-400 shrink-0" />}
            <span className={jobsUnlocked ? 'text-emerald-300 font-extrabold' : 'text-amber-300 font-extrabold'}>
              {formatUsd(grossAssets, 0)}
            </span>
            <span className="text-slate-400">/ ${SIDE_JOB_MAX_GROSS_ASSETS}</span>
          </div>
        </div>
        <div className="p-3.5 space-y-3">

        <div className="space-y-1">
          <div className="h-1.5 w-full rounded-full bg-slate-900 overflow-hidden">
            <div
              className={`h-full rounded-full transition-[width] ${
                jobsUnlocked
                  ? 'bg-gradient-to-r from-emerald-500 to-teal-400'
                  : 'bg-amber-500'
              }`}
              style={{ width: `${capPct}%` }}
            />
          </div>
          {!jobsUnlocked && !activeJob && !tourSandboxActive && (
            <div className="mt-2 rounded-2xl bg-gradient-to-br from-emerald-950/35 via-[#070a12] to-[#070a12] border border-emerald-500/35 p-3.5 space-y-2.5">
              <div className="flex items-start gap-2.5">
                <span className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-400/40 text-emerald-300 flex items-center justify-center shrink-0">
                  <CheckCircle2 className="w-5 h-5" />
                </span>
                <div className="min-w-0">
                  <div className="text-xs sm:text-sm font-extrabold text-white leading-tight">
                    {tr(state.lang, 'Этап подработок пройден!', 'Starter shifts completed!')}
                  </div>
                  <div className="text-[11px] text-slate-300 leading-snug mt-0.5">
                    {tr(
                      state.lang,
                      `Твой капитал уже выше $${SIDE_JOB_MAX_GROSS_ASSETS}. Торговля на Бирже теперь приносит в разы больше, чем смены.`,
                      `Your capital is above $${SIDE_JOB_MAX_GROSS_ASSETS}. Trading on the Exchange now pays much more than side shifts.`
                    )}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {onGoToExchange && (
                  <button
                    type="button"
                    onClick={onGoToExchange}
                    className="flex-1 min-h-[40px] px-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black flex items-center justify-center gap-1.5 transition active:scale-[0.98]"
                  >
                    <span>{tr(state.lang, 'Перейти на Биржу', 'Go to Exchange')}</span>
                    <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowLockedShifts((v) => !v)}
                  className="min-h-[40px] px-3 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-slate-300 text-[11px] font-bold inline-flex items-center gap-1 transition"
                >
                  <span>{showLockedShifts ? tr(state.lang, 'Скрыть', 'Hide') : tr(state.lang, 'Смены', 'Shifts')}</span>
                  <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showLockedShifts ? 'rotate-180' : ''}`} />
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Quick Recovery Bridge when energy or calm blocks/hurts shifts */}
        {jobsUnlocked && !activeJob && !tourSandboxActive && (state.focus < 15 || state.stress >= 85) && (onOpenConsumablesShop || onSleep) && (
          <div className="rounded-xl bg-amber-950/30 border border-amber-400/40 px-3 py-2 flex items-center justify-between gap-2 text-[11px]">
            <span className="font-semibold text-amber-200 inline-flex items-center gap-1 min-w-0 truncate">
              {state.focus < 15 && state.stress >= 85 ? (
                <>
                  <EnergyIcon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{tr(state.lang, 'Мало энергии', 'Low energy')}</span>
                  <span className="text-amber-300/60">|</span>
                  <MentalIcon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{tr(state.lang, 'Стресс', 'Stress')}</span>
                </>
              ) : state.focus < 15 ? (
                <>
                  <EnergyIcon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">
                    {tr(state.lang, 'Не хватает энергии на смену', 'Low energy for a shift')}
                  </span>
                </>
              ) : (
                <>
                  <MentalIcon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">
                    {tr(state.lang, 'Высокий стресс перед сменой', 'High stress before a shift')}
                  </span>
                </>
              )}
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              {onSleep && !state.sleptToday && state.sleepSecLeft <= 0 && (
                <button
                  type="button"
                  onClick={onSleep}
                  className="h-7 px-2.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/45 text-sky-100 font-bold whitespace-nowrap transition active:scale-95"
                >
                  {tr(state.lang, '😴 Сон', '😴 Sleep')}
                </button>
              )}
              {onOpenConsumablesShop && (
                <button
                  type="button"
                  onClick={onOpenConsumablesShop}
                  className="h-7 px-2.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/45 text-emerald-100 font-bold whitespace-nowrap transition active:scale-95"
                >
                  {tr(state.lang, '🍔 Тонус', '🍔 Recover')}
                </button>
              )}
            </div>
          </div>
        )}

        {/* Visual Infographic Shift Grid */}
        {(jobsUnlocked || Boolean(activeJob) || tourSandboxActive || showLockedShifts) && (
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
                className={`card-hover-lift min-h-[82px] p-3 rounded-2xl border text-left flex items-center gap-3 active:scale-[0.99] ${
                  isRunningThis
                    ? 'bg-emerald-950/30 border-emerald-400/60 cursor-default shadow-[0_6px_18px_rgba(16,185,129,0.14)]'
                    : 'bg-[#070a12] hover:bg-slate-900/90 hover:border-slate-700/90 border-slate-800/90 disabled:opacity-45 disabled:cursor-not-allowed'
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
                          <span>{tr(state.lang, 'В работе', 'Working')}</span>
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
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="inline-flex items-center gap-1 text-slate-200 font-semibold whitespace-nowrap">
                          <Clock className="w-3 h-3 text-sky-400 shrink-0" />
                          {formatShiftDuration(card.durationSec, isEn)}
                        </span>
                        <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
                        <span className="inline-flex items-center gap-0.5 text-amber-300 font-bold whitespace-nowrap">
                          <EnergyIcon className="w-3.5 h-3.5 shrink-0" />
                          <span>-{card.focusCost}</span>
                        </span>
                        <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
                        <span className="inline-flex items-center gap-0.5 text-sky-300 font-bold whitespace-nowrap">
                          <MentalIcon className="w-3.5 h-3.5 shrink-0" />
                          <span>-{card.stressGain}</span>
                        </span>
                      </div>
                      {isOtherRunning && (
                        <span className="text-[10px] text-slate-500 shrink-0">
                          {tr(state.lang, 'Занят', 'Busy')}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </button>
            );
          })}
        </div>
        )}
        </div>
      </div>
    </div>
  );
};

export const JobsPanel = React.memo(JobsPanelInner, (prev, next) => {
  if (prev.tourSandboxActive !== next.tourSandboxActive) return false;
  const a = prev.state;
  const b = next.state;
  return (
    a.lang === b.lang &&
    a.balance === b.balance &&
    a.focus === b.focus &&
    a.stress === b.stress &&
    a.housingId === b.housingId &&
    a.carId === b.carId &&
    a.clothingId === b.clothingId &&
    a.activeSideJob === b.activeSideJob &&
    a.sleepSecLeft === b.sleepSecLeft &&
    a.sleptToday === b.sleptToday &&
    a.dailyStats === b.dailyStats &&
    a.upgrades === b.upgrades &&
    a.donate === b.donate
  );
});
