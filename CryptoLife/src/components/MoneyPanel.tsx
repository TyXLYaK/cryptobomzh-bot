import React, { useEffect, useState } from 'react';
import { Landmark, Briefcase, Clock } from 'lucide-react';
import { BALANCE } from '../core/balance';
import { I18N, SIDE_JOB_MAX_GROSS_ASSETS } from '../data/gameData';
import type { Coin, GameState } from '../types/game';
import {
  canWorkSideJob,
  formatUsd,
  getAvailableBankLoan,
  getBankLoanLimit,
  getGrossAssets,
  getMaxBankRepay,
  getShopBonuses,
  getStatusModifiers,
} from '../utils/gameEngine';

interface MoneyPanelProps {
  state: GameState;
  coins: Coin[];
  nowMs: number;
  onBorrow: (amount: number) => void;
  onRepay: (amount: number) => void;
  onSideJob: (type: 'courier' | 'promo') => void;
}

export const MoneyPanel: React.FC<MoneyPanelProps> = ({
  state,
  coins,
  nowMs,
  onBorrow,
  onRepay,
  onSideJob,
}) => {
  const t = I18N[state.lang];
  const loanCap = getBankLoanLimit(state.housingId);
  const availLoan = getAvailableBankLoan(state.debt, state.housingId);
  const maxRepay = getMaxBankRepay(state.debt, state.balance);
  const [borrowAmt, setBorrowAmt] = useState<number>(() => Math.min(100, availLoan));
  const [repayAmt, setRepayAmt] = useState<number>(() => Math.min(100, maxRepay));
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

  const clampedBorrow = Math.min(availLoan, Math.max(0, borrowAmt));
  const clampedRepay = Math.min(maxRepay, Math.max(0, repayAmt));

  const m = getStatusModifiers(state);
  const sb = getShopBonuses(state);
  const grossAssets = getGrossAssets(state, coins);
  const jobsUnlocked = canWorkSideJob(state, coins);
  const courierCfg = BALANCE.sideJob.courier;
  const promoCfg = BALANCE.sideJob.promo;
  const courierPay = Math.max(BALANCE.sideJob.minPayout, Math.round(courierCfg.payout * m.jobMult));
  const promoPay = Math.max(BALANCE.sideJob.minPayout, Math.round(promoCfg.payout * m.jobMult));
  const courierFocus = Math.max(
    BALANCE.sideJob.minFocusCost,
    Math.round(courierCfg.focusCost * sb.jobFocusMult)
  );
  const promoFocus = Math.max(
    BALANCE.sideJob.minFocusCost,
    Math.round(promoCfg.focusCost * sb.jobFocusMult)
  );

  const jobCards = [
    {
      id: 'courier' as const,
      icon: '🚴‍♂️',
      title: t.jobCourier,
      pay: courierPay,
      durationSec: courierCfg.timeCostSec,
      focusCost: courierFocus,
      stressGain: Number((courierCfg.stressGain * sb.stressMult).toFixed(1)),
    },
    {
      id: 'promo' as const,
      icon: '📢',
      title: t.jobPromo,
      pay: promoPay,
      durationSec: promoCfg.timeCostSec,
      focusCost: promoFocus,
      stressGain: Number((promoCfg.stressGain * sb.stressMult).toFixed(1)),
    },
  ];

  const activeTotalMs = activeJob ? Math.max(1000, activeJob.endsAtMs - activeJob.startedAtMs) : 1000;
  const activeLeftMs = activeJob ? Math.max(0, activeJob.endsAtMs - liveMs) : 0;
  const activeLeftSec = Math.ceil(activeLeftMs / 1000);
  const activeProgress = activeJob ? Math.min(1, Math.max(0, 1 - activeLeftMs / activeTotalMs)) : 0;

  return (
    <div className="screen-enter space-y-3">
      {/* Bank Loan */}
      <div className="rounded-2xl bg-[#0c101b] border border-amber-500/30 p-3.5 space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="font-bold text-sm text-amber-200 flex items-center gap-2">
            <Landmark className="w-4 h-4 text-amber-300" />
            <span>{t.loanTitle}</span>
          </div>
          <div className="text-xs text-slate-400 font-mono-num">
            {state.lang === 'en'
              ? `Debt: ${formatUsd(state.debt, 0)} / $${loanCap.toLocaleString('en-US')} (+5%/day)`
              : `Долг: ${formatUsd(state.debt, 0)} / $${loanCap.toLocaleString('en-US')} (+5%/день)`}
          </div>
        </div>

        <div className="rounded-xl bg-[#070a12] border border-slate-800/90 p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="text-slate-300 font-semibold">{t.loanBorrowLabel}</span>
            <span className="text-amber-300 font-bold font-mono-num">
              {state.lang === 'en' ? 'Available:' : 'Доступно:'} {formatUsd(availLoan, 0)}
            </span>
          </div>
          <div className="flex items-center gap-2 min-w-0">
            <input
              type="number"
              min={0}
              max={Math.floor(availLoan)}
              step={10}
              value={Math.floor(clampedBorrow)}
              onChange={(e) => setBorrowAmt(Math.max(0, Number(e.target.value) || 0))}
              className="w-[72px] sm:w-20 h-10 shrink-0 rounded-xl bg-slate-900 border border-slate-700 px-2 text-xs font-bold text-white focus:outline-none focus:border-amber-400 font-mono-num"
            />
            <input
              type="range"
              min={0}
              max={Math.max(10, Math.floor(availLoan))}
              step={10}
              value={Math.floor(clampedBorrow)}
              onChange={(e) => setBorrowAmt(Number(e.target.value))}
              className="flex-1 min-w-0 w-full accent-amber-400 cursor-pointer h-2 rounded-lg bg-slate-800"
            />
            <button
              type="button"
              data-tour="bank-loan"
              onClick={() => onBorrow(clampedBorrow)}
              className="h-10 w-[92px] px-3 rounded-xl bg-amber-500/25 hover:bg-amber-500/35 border border-amber-400/50 text-amber-100 text-xs font-bold shrink-0 whitespace-nowrap flex items-center justify-center transition active:scale-95"
            >
              {t.loanTakeBtn}
            </button>
          </div>
          <div className="grid grid-cols-3 gap-1.5 font-mono-num">
            {[50, 100].map((amt) => (
              <button
                key={amt}
                type="button"
                disabled={availLoan <= 0}
                onClick={() => setBorrowAmt(Math.min(availLoan, amt))}
                className="h-8 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-[11px] font-bold text-slate-300 disabled:opacity-45"
              >
                +${amt}
              </button>
            ))}
            <button
              type="button"
              disabled={availLoan <= 0}
              onClick={() => setBorrowAmt(Math.floor(availLoan))}
              className="h-8 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/35 text-[11px] font-bold text-amber-200 disabled:opacity-45"
            >
              MAX
            </button>
          </div>
        </div>

        <div className="rounded-xl bg-[#070a12] border border-slate-800/90 p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="text-slate-300 font-semibold">{t.loanRepayLabel}</span>
            <span className="text-emerald-300 font-bold font-mono-num">
              {state.lang === 'en' ? 'Max:' : 'Макс:'} {formatUsd(maxRepay, maxRepay > 0 && maxRepay < 10 ? 2 : 0)}
            </span>
          </div>
          <div className="flex items-center gap-2 min-w-0">
            <input
              type="number"
              min={0}
              max={Number(maxRepay.toFixed(2))}
              step="any"
              value={Number(clampedRepay.toFixed(2))}
              onChange={(e) => setRepayAmt(Math.max(0, Number(e.target.value) || 0))}
              className="w-[72px] sm:w-20 h-10 shrink-0 rounded-xl bg-slate-900 border border-slate-700 px-2 text-xs font-bold text-white focus:outline-none focus:border-emerald-400 font-mono-num"
            />
            <input
              type="range"
              min={0}
              max={Math.max(1, Number(maxRepay.toFixed(2)))}
              step={maxRepay < 10 ? 0.01 : 1}
              value={Number(clampedRepay.toFixed(2))}
              onChange={(e) => setRepayAmt(Number(e.target.value))}
              className="flex-1 min-w-0 w-full accent-emerald-400 cursor-pointer h-2 rounded-lg bg-slate-800"
            />
            <button
              type="button"
              onClick={() => onRepay(Number(clampedRepay.toFixed(2)))}
              className="h-10 w-[92px] px-3 rounded-xl bg-emerald-600/25 hover:bg-emerald-600/35 border border-emerald-400/50 text-emerald-100 text-xs font-bold shrink-0 whitespace-nowrap flex items-center justify-center transition active:scale-95"
            >
              {t.repayBtn}
            </button>
          </div>
          <div className="grid grid-cols-3 gap-1.5 font-mono-num">
            {[50, 100].map((amt) => (
              <button
                key={amt}
                type="button"
                disabled={maxRepay <= 0}
                onClick={() => setRepayAmt(Number(Math.min(maxRepay, amt).toFixed(2)))}
                className="h-8 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-[11px] font-bold text-slate-300 disabled:opacity-45"
              >
                ${amt}
              </button>
            ))}
            <button
              type="button"
              disabled={maxRepay <= 0}
              onClick={() => setRepayAmt(Number(maxRepay.toFixed(2)))}
              className="h-8 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/35 text-[11px] font-bold text-emerald-200 disabled:opacity-45"
            >
              MAX
            </button>
          </div>
        </div>
      </div>

      {/* Side Jobs (Gated by Gross Assets <= $400) */}
      <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3.5 space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="font-bold text-sm text-white flex items-center gap-2">
            <Briefcase className="w-4 h-4 text-emerald-400" />
            <span>{t.sideJobTitle}</span>
          </div>
          <div className="text-xs text-slate-400 font-mono-num">
            {state.lang === 'en' ? 'Payout' : 'Ставка'}: {Math.round(m.jobMult * 100)}%
          </div>
        </div>

        <div
          className={`text-xs rounded-xl border px-3 py-2 font-mono-num ${
            jobsUnlocked
              ? 'bg-emerald-950/25 border-emerald-500/30 text-emerald-200'
              : 'bg-[#070a12] border-slate-800 text-slate-400'
          }`}
        >
          {state.lang === 'en'
            ? jobsUnlocked
              ? `Open at assets ≤ $${SIDE_JOB_MAX_GROSS_ASSETS} · now ${formatUsd(grossAssets, 0)}`
              : `Locked above $${SIDE_JOB_MAX_GROSS_ASSETS} assets · now ${formatUsd(grossAssets, 0)}`
            : jobsUnlocked
              ? `Открыто при активах ≤ $${SIDE_JOB_MAX_GROSS_ASSETS} · сейчас ${formatUsd(grossAssets, 0)}`
              : `Закрыто выше $${SIDE_JOB_MAX_GROSS_ASSETS} · сейчас ${formatUsd(grossAssets, 0)}`}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5" data-tour="bank-job">
          {jobCards.map((card) => {
            const isRunningThis = activeJob?.job === card.id;
            const isOtherRunning = Boolean(activeJob && activeJob.job !== card.id);
            const disabled = !jobsUnlocked || Boolean(activeJob) || state.sleepSecLeft > 0;
            const payoutShown = isRunningThis && activeJob ? activeJob.payout : card.pay;

            return (
              <button
                key={card.id}
                type="button"
                disabled={disabled}
                onClick={() => onSideJob(card.id)}
                className={`min-h-[76px] p-3.5 rounded-xl border text-left space-y-2 transition active:scale-[0.99] ${
                  isRunningThis
                    ? 'bg-emerald-950/25 border-emerald-400/60 cursor-default'
                    : 'bg-[#070a12] hover:bg-slate-900 border-slate-800 disabled:opacity-45 disabled:cursor-not-allowed'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-xs text-white truncate">
                    {card.icon} {card.title}
                  </span>
                  <span className="text-xs font-bold text-emerald-400 font-mono-num shrink-0">
                    {isRunningThis ? `+$${payoutShown}` : `~$${payoutShown}`}
                  </span>
                </div>

                {isRunningThis ? (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-[11px] font-mono-num">
                      <span className="text-emerald-200 font-semibold flex items-center gap-1">
                        <Clock className="w-3 h-3 text-emerald-400" />
                        <span>
                          {state.lang === 'en' ? 'Shift in progress' : 'Смена идёт'}
                        </span>
                      </span>
                      <span className="text-emerald-300 font-bold">
                        {state.lang === 'en' ? `${activeLeftSec}s left` : `осталось ${activeLeftSec}с`}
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
                  <div className="text-[11px] text-slate-400 font-mono-num flex items-center justify-between gap-2">
                    <span>
                      {state.lang === 'en'
                        ? `⏱ ${card.durationSec}s · ⚡ -${card.focusCost}% · 🧠 +${card.stressGain.toFixed(1)}%`
                        : `⏱ ${card.durationSec}с · ⚡ -${card.focusCost}% · 🧠 +${card.stressGain.toFixed(1)}%`}
                    </span>
                    {isOtherRunning && (
                      <span className="text-[10px] text-slate-500 shrink-0">
                        {state.lang === 'en' ? 'Busy' : 'Занят'}
                      </span>
                    )}
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
