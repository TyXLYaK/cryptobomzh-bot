import React, { useState } from 'react';
import { CheckCircle2, Landmark } from 'lucide-react';
import { I18N } from '../data/gameData';
import type { GameState } from '../types/game';
import {
  formatUsd,
  getAvailableBankLoan,
  getBankLoanLimit,
  getMaxBankRepay,
} from '../utils/gameEngine';

interface MoneyPanelProps {
  state: GameState;
  tourSandboxActive?: boolean;
  onBorrow: (amount: number) => void;
  onRepay: (amount: number) => void;
}

export const MoneyPanel: React.FC<MoneyPanelProps> = ({
  state,
  tourSandboxActive = false,
  onBorrow,
  onRepay,
}) => {
  const t = I18N[state.lang];
  const loanCap = getBankLoanLimit(state.housingId, state.p2pTrust);
  const realAvailLoan = getAvailableBankLoan(state.debt, state.housingId, state.p2pTrust);
  const availLoan = tourSandboxActive ? Math.max(realAvailLoan, 200) : realAvailLoan;
  const maxRepay = getMaxBankRepay(state.debt, state.balance);
  const [borrowAmt, setBorrowAmt] = useState<number>(() => Math.min(100, availLoan));
  const [repayAmt, setRepayAmt] = useState<number>(() => Math.min(100, maxRepay));

  const clampedBorrow = Math.min(availLoan, Math.max(tourSandboxActive ? 50 : 0, borrowAmt));
  const clampedRepay = Math.min(maxRepay, Math.max(0, repayAmt));
  const creditUsagePct = loanCap > 0 ? Math.min(100, Math.round((state.debt / loanCap) * 100)) : 0;
  const bankruptcyPct = Math.min(100, Math.round((state.debt / 1800) * 100));
  const isDangerDebt = state.debt >= 1200;

  return (
    <div className="screen-enter space-y-3">
      {/* Bank Loan */}
      <div className="rounded-2xl bg-[#0c101b] border border-amber-500/30 p-3.5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="font-bold text-sm text-amber-200 flex items-center gap-2">
            <Landmark className="w-4 h-4 text-amber-300 shrink-0" />
            <span>{t.loanTitle}</span>
          </div>
          <span className="text-[11px] font-mono-num text-slate-400 shrink-0">
            {state.lang === 'en' ? '+5% / day' : '+5% / день'}
          </span>
        </div>

        {/* Visual Credit Status Strip */}
        <div className="rounded-xl bg-[#070a12] border border-slate-800/90 p-2.5 space-y-2">
          <div className="grid grid-cols-3 gap-2 font-mono-num text-center">
            <div className="min-w-0">
              <div className="text-[10px] text-slate-400">
                {state.lang === 'en' ? 'Current debt' : 'Текущий долг'}
              </div>
              <div
                className={`text-sm font-extrabold tabular-nums mt-0.5 ${
                  state.debt > 0 ? (isDangerDebt ? 'text-rose-400' : 'text-amber-300') : 'text-emerald-400'
                }`}
              >
                {formatUsd(state.debt, 0)}
              </div>
            </div>
            <div className="min-w-0">
              <div className="text-[10px] text-slate-400">
                {state.lang === 'en' ? 'Credit limit' : 'Лимит'}
              </div>
              <div className="text-sm font-extrabold text-slate-100 tabular-nums mt-0.5">
                ${loanCap.toLocaleString('en-US')}
              </div>
            </div>
            <div className="min-w-0">
              <div className="text-[10px] text-slate-400">
                {state.lang === 'en' ? 'Bankruptcy' : 'Банкротство'}
              </div>
              <div className="text-sm font-extrabold text-rose-300 tabular-nums mt-0.5">
                $1,800
              </div>
            </div>
          </div>
          <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                isDangerDebt ? 'bg-rose-500' : state.debt > 0 ? 'bg-amber-400' : 'bg-emerald-500/40'
              }`}
              style={{ width: `${Math.max(state.debt > 0 ? 4 : 0, Math.max(creditUsagePct, bankruptcyPct))}%` }}
            />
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
              className="w-[72px] sm:w-20 h-11 shrink-0 rounded-xl bg-slate-900 border border-slate-700 px-2 text-xs font-bold text-white focus:outline-none focus:border-amber-400 font-mono-num"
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
              className="h-11 w-[92px] px-3 rounded-xl bg-amber-500/25 hover:bg-amber-500/35 border border-amber-400/50 text-amber-100 text-xs font-bold shrink-0 whitespace-nowrap flex items-center justify-center transition active:scale-95"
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
                className="min-h-[38px] rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-bold text-slate-300 disabled:opacity-45"
              >
                +${amt}
              </button>
            ))}
            <button
              type="button"
              disabled={availLoan <= 0}
              onClick={() => setBorrowAmt(Math.floor(availLoan))}
              className="min-h-[38px] rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/35 text-xs font-bold text-amber-200 disabled:opacity-45"
            >
              MAX
            </button>
          </div>
        </div>

        {state.debt <= 0 && !tourSandboxActive ? (
          <div
            data-tour="bank-repay"
            className="rounded-xl bg-emerald-500/8 border border-emerald-500/25 px-3 py-2.5 flex items-center justify-between gap-2 text-xs"
          >
            <span className="inline-flex items-center gap-2 text-emerald-300 font-bold min-w-0">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span className="truncate">
                {state.lang === 'en' ? 'Debt-free — nothing to repay' : 'Долгов нет — погашать нечего'}
              </span>
            </span>
            <span className="text-[11px] font-mono-num text-emerald-300/80 font-bold shrink-0">
              $0
            </span>
          </div>
        ) : (
          <div
            data-tour="bank-repay"
            className="rounded-xl bg-[#070a12] border border-slate-800/90 p-3 space-y-2.5"
          >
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
                className="w-[72px] sm:w-20 h-11 shrink-0 rounded-xl bg-slate-900 border border-slate-700 px-2 text-xs font-bold text-white focus:outline-none focus:border-emerald-400 font-mono-num"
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
                className="h-11 w-[92px] px-3 rounded-xl bg-emerald-600/25 hover:bg-emerald-600/35 border border-emerald-400/50 text-emerald-100 text-xs font-bold shrink-0 whitespace-nowrap flex items-center justify-center transition active:scale-95"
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
                  className="min-h-[38px] rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-bold text-slate-300 disabled:opacity-45"
                >
                  ${amt}
                </button>
              ))}
              <button
                type="button"
                disabled={maxRepay <= 0}
                onClick={() => setRepayAmt(Number(maxRepay.toFixed(2)))}
                className="min-h-[38px] rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/35 text-xs font-bold text-emerald-200 disabled:opacity-45 truncate px-1"
              >
                {state.debt > 0 && state.balance >= state.debt
                  ? state.lang === 'en'
                    ? 'Pay All'
                    : 'Погасить всё'
                  : 'MAX'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
