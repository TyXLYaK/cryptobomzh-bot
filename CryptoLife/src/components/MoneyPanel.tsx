import React, { useState } from 'react';
import { Landmark } from 'lucide-react';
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
    </div>
  );
};
