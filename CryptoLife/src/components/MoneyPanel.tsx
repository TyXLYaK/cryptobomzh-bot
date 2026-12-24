import React, { useState } from 'react';
import { Check, CheckCircle2, Crown, Landmark, Lock } from 'lucide-react';
import { I18N } from '../data/gameData';
import {
  getHighestPrestigeTier,
  getOwnedPrestigeTiers,
  getPrestigeGameplayBonuses,
  PRESTIGE_TIERS,
} from '../core/prestige';
import type { GameState } from '../types/game';
import { tr, COMMON_I18N } from '../utils/i18n';
import {
  formatUsd,
  getAvailableBankLoan,
  getBankLoanLimit,
  getMaxBankRepay,
} from '../utils/gameEngine';
import { PrestigeTierIcon } from './PrestigeTierIcon';
import { STAT_TEXT_CLASS, type StatChipTone } from '../utils/statChips';

type BankSectionTab = 'loans' | 'prestige';

interface MoneyPanelProps {
  state: GameState;
  tourSandboxActive?: boolean;
  onBorrow: (amount: number) => void;
  onRepay: (amount: number) => void;
  onBuyPrestige?: (id: string) => void;
}

const MoneyPanelInner: React.FC<MoneyPanelProps> = ({
  state,
  tourSandboxActive = false,
  onBorrow,
  onRepay,
  onBuyPrestige,
}) => {
  const t = I18N[state.lang];
  const en = state.lang === 'en';
  const [bankTab, setBankTab] = useState<BankSectionTab>('loans');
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
      {/* Bank sub-navigation: Loans | Prestige */}
      <div className="grid grid-cols-2 border-b border-slate-800/90">
        {(
          [
            {
              id: 'loans' as const,
              label: en ? 'Loans' : 'Кредиты',
              icon: Landmark,
              activeColor: 'text-sky-300',
              barColor: 'after:bg-sky-400',
            },
            {
              id: 'prestige' as const,
              label: en ? 'Prestige' : 'Престиж',
              icon: Crown,
              activeColor: 'text-amber-300',
              barColor: 'after:bg-amber-400',
            },
          ] as Array<{
            id: BankSectionTab;
            label: string;
            icon: React.ComponentType<{ className?: string }>;
            activeColor: string;
            barColor: string;
          }>
        ).map((tab) => {
          const Icon = tab.icon;
          const active = bankTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setBankTab(tab.id)}
              className={`relative min-h-[42px] px-2 rounded-t-lg text-xs font-extrabold flex items-center justify-center gap-1.5 transition ${
                active
                  ? `text-white bg-white/[0.055] after:absolute after:inset-x-2.5 after:bottom-0 after:h-[2.5px] after:rounded-full ${tab.barColor}`
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Icon className={`w-3.5 h-3.5 shrink-0 ${active ? tab.activeColor : ''}`} />
              <span className="whitespace-nowrap truncate">{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Bank Loan */}
      {bankTab === 'loans' && (
      <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 overflow-hidden">
        <div className="px-3.5 py-2.5 bg-sky-500/[0.06] border-b border-sky-400/20 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-6 h-6 rounded-lg bg-sky-500/15 border border-sky-400/30 text-sky-300 flex items-center justify-center shrink-0">
              <Landmark className="w-3.5 h-3.5" />
            </span>
            <span className="font-bold text-[13px] text-sky-200 tracking-tight truncate">
              {t.loanTitle}
            </span>
          </div>
          <span className="text-xs font-mono-num font-extrabold text-amber-300 shrink-0 tabular-nums">
            {tr(state.lang, '+5% / день', '+5% / day')}
          </span>
        </div>
        <div className="p-3.5 space-y-3">

        {/* Visual Credit Status Strip */}
        <div className="rounded-xl bg-[#070a12] border border-slate-800/90 p-2.5 space-y-2">
          <div className="grid grid-cols-3 divide-x divide-slate-800/75 font-mono-num text-center">
            <div className="min-w-0 px-1">
              <div className="text-[10px] text-slate-400">
                {tr(state.lang, 'Текущий долг', 'Current debt')}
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
                {tr(state.lang, 'Лимит', 'Credit limit')}
              </div>
              <div className="text-sm font-extrabold text-slate-100 tabular-nums mt-0.5">
                ${loanCap.toLocaleString('en-US')}
              </div>
            </div>
            <div className="min-w-0">
              <div className="text-[10px] text-slate-400">
                {tr(state.lang, 'Банкротство', 'Bankruptcy')}
              </div>
              <div className="text-sm font-extrabold text-rose-300 tabular-nums mt-0.5">
                $1,800
              </div>
            </div>
          </div>
          <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
            <div
              className={`h-full rounded-full transition-[width] duration-300 ${
                isDangerDebt ? 'bg-rose-500' : state.debt > 0 ? 'bg-amber-400' : 'bg-emerald-500/40'
              }`}
              style={{ width: `${Math.max(state.debt > 0 ? 4 : 0, Math.max(creditUsagePct, bankruptcyPct))}%` }}
            />
          </div>
          <p className="text-[11px] text-slate-300 leading-snug">
            {state.lang === 'en' ? (
              <>
                Debt grows <strong className="text-amber-300 font-extrabold">+5% every game day</strong> (unpaid rent adds to debt too). Reaching{' '}
                <strong className="text-rose-300 font-extrabold">$1,800</strong> triggers bankruptcy.
              </>
            ) : (
              <>
                Долг растёт на <strong className="text-amber-300 font-extrabold">+5% каждый день</strong> (сюда же попадает неоплаченная аренда). При{' '}
                <strong className="text-rose-300 font-extrabold">$1,800</strong> наступает банкротство.
              </>
            )}
          </p>
        </div>

        <div className="rounded-xl bg-[#070a12] border border-slate-800/90 p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="text-slate-300 font-semibold">{t.loanBorrowLabel}</span>
            <span className="text-amber-300 font-bold font-mono-num">
              {tr(state.lang, 'Доступно:', 'Available:')} {formatUsd(availLoan, 0)}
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
              {state.lang === 'en' ? 'MAX' : 'МАКС'}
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
                {tr(state.lang, 'Долгов нет — погашать нечего', 'Debt-free — nothing to repay')}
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
                {COMMON_I18N[state.lang].maxLabel}: {formatUsd(maxRepay, maxRepay > 0 && maxRepay < 10 ? 2 : 0)}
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
                  ? tr(state.lang, 'Погасить всё', 'Pay All')
                  : state.lang === 'en'
                    ? 'MAX'
                    : 'МАКС'}
              </button>
            </div>
          </div>
        )}
        </div>
      </div>
      )}

      {/* Endgame Cash Sink: Whale Club / Hall of Prestige */}
      {bankTab === 'prestige' && (() => {
        const ownedList = getOwnedPrestigeTiers(state);
        const highest = getHighestPrestigeTier(state);
        const perks = getPrestigeGameplayBonuses(state);
        const en = state.lang === 'en';
        return (
          <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 overflow-hidden">
            <div className="px-3.5 py-2.5 bg-amber-500/[0.06] border-b border-amber-400/20 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-6 h-6 rounded-lg bg-amber-500/15 border border-amber-400/30 text-amber-300 flex items-center justify-center shrink-0">
                  <Crown className="w-3.5 h-3.5" />
                </span>
                <span className="font-bold text-[13px] text-amber-200 tracking-tight truncate">
                  {en ? 'Whale Club | Hall of Prestige' : 'Клуб китов | Зал престижа'}
                </span>
              </div>
              <span className="text-[11px] font-mono-num font-semibold text-amber-300 shrink-0 tabular-nums">
                {ownedList.length}/{PRESTIGE_TIERS.length}
              </span>
            </div>
            <div className="h-[2px] w-full bg-slate-900">
              <div
                className="h-full bg-gradient-to-r from-amber-500 to-yellow-300 transition-[width] duration-300"
                style={{ width: `${Math.round((ownedList.length / PRESTIGE_TIERS.length) * 100)}%` }}
              />
            </div>
            <div className="p-3.5 space-y-2.5">
              <p className="text-[11px] text-slate-400">
                {en
                  ? 'Invest excess capital into permanent trading perks, higher stat caps & Season Points.'
                  : 'Инвестируй лишний капитал в постоянные перки биржи, лимиты статов и очки сезона.'}
              </p>

              {highest && (
                <div className="rounded-xl bg-[#070a12] border border-amber-400/35 px-3 py-2.5 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-400 shrink-0">{en ? 'Active status' : 'Текущий статус'}</span>
                    <span className={`inline-flex items-center gap-1.5 font-extrabold min-w-0 ${highest.accentClass}`}>
                      <PrestigeTierIcon tierId={highest.id} className="w-5 h-5 shrink-0" />
                      <span className="truncate">{en ? highest.enTitle : highest.ruTitle}</span>
                    </span>
                  </div>
                  <div className="pt-1.5 border-t border-slate-800/75 text-[11px] font-mono-num font-bold flex flex-wrap items-center gap-x-1.5 gap-y-1">
                    <span className={`${STAT_TEXT_CLASS.indigo} whitespace-nowrap`}>
                      {en ? `-${perks.spotFeeDiscountPct}% fee` : `-${perks.spotFeeDiscountPct}% ком.`}
                    </span>
                    <span className="text-slate-600 select-none" aria-hidden="true">|</span>
                    <span className={`${STAT_TEXT_CLASS.sky} whitespace-nowrap`}>
                      {en ? `+${perks.extraLimitSlots} limit` : `+${perks.extraLimitSlots} лимит`}
                    </span>
                    {perks.maxFocusBonus > 0 && (
                      <>
                        <span className="text-slate-600 select-none" aria-hidden="true">|</span>
                        <span className={`${STAT_TEXT_CLASS.emerald} whitespace-nowrap`}>
                          +{perks.maxFocusBonus}⚡/{en ? 'max' : 'макс'}
                        </span>
                      </>
                    )}
                    {perks.maxStressBonus > 0 && (
                      <>
                        <span className="text-slate-600 select-none" aria-hidden="true">|</span>
                        <span className={`${STAT_TEXT_CLASS.sky} whitespace-nowrap`}>
                          +{perks.maxStressBonus}🧠/{en ? 'max' : 'макс'}
                        </span>
                      </>
                    )}
                  </div>
                </div>
              )}

              <div className="space-y-2">
                {PRESTIGE_TIERS.map((tier, idx) => {
                  const owned = Boolean(state.upgrades?.[tier.id]);
                  const prevOwned = idx === 0 || Boolean(state.upgrades?.[PRESTIGE_TIERS[idx - 1].id]);
                  const canAfford = state.balance >= tier.cost;
                  const locked = !owned && !prevOwned;
                  const feePct = Math.round(tier.spotFeeDiscount * 100);
                  const bonusParts: Array<{ text: string; tone: StatChipTone }> = [
                    {
                      text: `+${tier.seasonPtsReward.toLocaleString(en ? 'en-US' : 'ru-RU')} 🏆`,
                      tone: 'amber',
                    },
                    {
                      text: en ? `-${feePct}% fee` : `-${feePct}% ком.`,
                      tone: 'indigo',
                    },
                    {
                      text: en ? `+${tier.extraLimitSlots} limit` : `+${tier.extraLimitSlots} лимит`,
                      tone: 'sky',
                    },
                  ];
                  if (tier.maxFocusBonus > 0) {
                    bonusParts.push({
                      text: `+${tier.maxFocusBonus}⚡/${en ? 'max' : 'макс'}`,
                      tone: 'emerald',
                    });
                  }
                  if (tier.maxStressBonus > 0) {
                    bonusParts.push({
                      text: `+${tier.maxStressBonus}🧠/${en ? 'max' : 'макс'}`,
                      tone: 'sky',
                    });
                  }
                  return (
                    <div
                      key={tier.id}
                      className={`card-hover-lift rounded-xl bg-[#070a12] border px-3 py-2.5 space-y-2 ${
                        owned
                          ? 'border-emerald-500/40'
                          : prevOwned
                            ? tier.borderClass
                            : 'border-slate-800/80 opacity-70'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2.5">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <PrestigeTierIcon tierId={tier.id} className="w-10 h-10 shrink-0" />
                          <div className="min-w-0">
                            <div className={`text-xs sm:text-[13px] font-extrabold leading-tight ${owned ? 'text-emerald-200' : 'text-white'}`}>
                              {en ? tier.enTitle : tier.ruTitle}
                            </div>
                            <div className={`text-[10.5px] font-semibold mt-0.5 ${tier.accentClass} opacity-85`}>
                              {en ? `Prestige Tier ${tier.tier}` : `Уровень престижа ${tier.tier}`}
                            </div>
                          </div>
                        </div>

                        {owned ? (
                          <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-300 shrink-0 whitespace-nowrap">
                            <Check className="w-3.5 h-3.5" />
                            <span>{en ? 'Owned' : 'Открыт'}</span>
                          </span>
                        ) : locked ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-mono-num text-slate-400 shrink-0 whitespace-nowrap">
                            <Lock className="w-3 h-3 shrink-0" />
                            <span>${tier.cost.toLocaleString('en-US')}</span>
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={!canAfford || !onBuyPrestige}
                            onClick={() => onBuyPrestige?.(tier.id)}
                            className={`min-h-[38px] px-3 rounded-xl text-xs font-black font-mono-num shrink-0 whitespace-nowrap transition active:scale-95 ${
                              canAfford
                                ? 'cta-sheen bg-amber-400 hover:bg-amber-300 text-slate-950 shadow-[0_3px_12px_rgba(245,158,11,0.28)]'
                                : 'bg-slate-900 border border-slate-700/80 text-slate-400'
                            }`}
                          >
                            ${tier.cost.toLocaleString('en-US')}
                          </button>
                        )}
                      </div>

                      <div className="pt-2 border-t border-slate-800/75 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[11px] font-mono-num font-bold leading-snug">
                        {bonusParts.map((bp, bIdx) => (
                          <React.Fragment key={bp.text}>
                            {bIdx > 0 && (
                              <span className="text-slate-600 select-none" aria-hidden="true">|</span>
                            )}
                            <span className={`${STAT_TEXT_CLASS[bp.tone]} whitespace-nowrap`}>{bp.text}</span>
                          </React.Fragment>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};

export const MoneyPanel = React.memo(MoneyPanelInner, (prev, next) => {
  if (prev.tourSandboxActive !== next.tourSandboxActive) return false;
  const a = prev.state;
  const b = next.state;
  return (
    a.lang === b.lang &&
    a.balance === b.balance &&
    a.debt === b.debt &&
    a.p2pTrust === b.p2pTrust &&
    a.rentDaysLeft === b.rentDaysLeft &&
    a.housingId === b.housingId &&
    a.carId === b.carId &&
    a.clothingId === b.clothingId &&
    a.seasonBonusPoints === b.seasonBonusPoints &&
    a.upgrades === b.upgrades
  );
});
