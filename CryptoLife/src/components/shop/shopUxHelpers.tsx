import React from 'react';
import { X } from 'lucide-react';
import type { ShopBonus } from '../../types/game';
import { STAT_TEXT_CLASS, type StatChip } from '../../utils/statChips';

export const CONFIRM_PURCHASE_THRESHOLD_USD = 250;

export function formatShopBonusDeltaChips(
  target: ShopBonus,
  current: ShopBonus,
  lang: 'ru' | 'en',
  extra?: {
    targetLoan?: number;
    currentLoan?: number;
    targetLimits?: number;
    currentLimits?: number;
    targetUpkeep?: number;
    currentUpkeep?: number;
  }
): StatChip[] {
  const en = lang === 'en';
  const wk = en ? 'wk' : 'нед';
  const chips: StatChip[] = [];

  const pushDiff = (
    nextVal: number | undefined,
    curVal: number | undefined,
    fmt: (d: number) => string,
    tone: StatChip['tone'],
    negTone: StatChip['tone'] = 'rose'
  ) => {
    const d = Math.round(((nextVal ?? 0) - (curVal ?? 0)) * 1000) / 1000;
    if (d === 0) return;
    chips.push({ text: fmt(d), tone: d > 0 ? tone : negTone });
  };

  const maxUnit = en ? 'max' : 'макс';
  pushDiff(target.maxFocusBonus, current.maxFocusBonus, (d) => `${d > 0 ? '+' : ''}${d}⚡/${maxUnit}`, 'emerald');
  pushDiff(target.maxStressBonus, current.maxStressBonus, (d) => `${d > 0 ? '+' : ''}${d}🧠/${maxUnit}`, 'sky');
  pushDiff(
    target.focusRegenSecCut,
    current.focusRegenSecCut,
    (d) => (en ? `⏱️${d > 0 ? '-' : '+'}${Math.abs(d)}s ⚡` : `⏱️${d > 0 ? '-' : '+'}${Math.abs(d)}с ⚡`),
    'emerald'
  );
  pushDiff(
    target.focusRegenAmountBonus,
    current.focusRegenAmountBonus,
    (d) => (en ? `${d > 0 ? '+' : ''}${d}⚡/regen` : `${d > 0 ? '+' : ''}${d}⚡/пассив`),
    'emerald'
  );
  pushDiff(
    target.stressReliefSecCut,
    current.stressReliefSecCut,
    (d) => (en ? `⏱️${d > 0 ? '-' : '+'}${Math.abs(d)}s 🧠` : `⏱️${d > 0 ? '-' : '+'}${Math.abs(d)}с 🧠`),
    'sky'
  );
  pushDiff(
    target.stressReliefAmountBonus,
    current.stressReliefAmountBonus,
    (d) => (en ? `${d > 0 ? '+' : ''}${d}🧠/regen` : `${d > 0 ? '+' : ''}${d}🧠/пассив`),
    'sky'
  );
  pushDiff(
    target.sleepFocusBonus,
    current.sleepFocusBonus,
    (d) => (en ? `${d > 0 ? '+' : ''}${d}⚡/sleep` : `${d > 0 ? '+' : ''}${d}⚡/сон`),
    'emerald'
  );
  pushDiff(
    target.sleepStressRelief,
    current.sleepStressRelief,
    (d) => (en ? `${d > 0 ? '+' : ''}${d}🧠/sleep` : `${d > 0 ? '+' : ''}${d}🧠/сон`),
    'sky'
  );
  pushDiff(
    target.foodFocusBonus,
    current.foodFocusBonus,
    (d) => (en ? `${d > 0 ? '+' : ''}${d}⚡/food` : `${d > 0 ? '+' : ''}${d}⚡/еда`),
    'emerald'
  );
  pushDiff(
    target.foodStressRelief,
    current.foodStressRelief,
    (d) => (en ? `${d > 0 ? '+' : ''}${d}🧠/food` : `${d > 0 ? '+' : ''}${d}🧠/еда`),
    'sky'
  );
  pushDiff(
    target.dayFocusBonus,
    current.dayFocusBonus,
    (d) => (en ? `${d > 0 ? '+' : ''}${d}⚡/day` : `${d > 0 ? '+' : ''}${d}⚡/утро`),
    'emerald'
  );
  pushDiff(
    target.dayStressRelief,
    current.dayStressRelief,
    (d) => (en ? `${d > 0 ? '+' : ''}${d}🧠/day` : `${d > 0 ? '+' : ''}${d}🧠/утро`),
    'sky'
  );

  const feeDiffPct = Math.round(((target.tradeEdge ?? 0) - (current.tradeEdge ?? 0)) * 500);
  if (feeDiffPct !== 0) {
    chips.push({
      text: en
        ? `${feeDiffPct > 0 ? '-' : '+'}${Math.abs(feeDiffPct)}% fee`
        : `${feeDiffPct > 0 ? '-' : '+'}${Math.abs(feeDiffPct)}% ком.`,
      tone: feeDiffPct > 0 ? 'indigo' : 'rose',
    });
  }

  const slipDiffPct = Math.round(((target.slipCut ?? 0) - (current.slipCut ?? 0)) * 100);
  if (slipDiffPct !== 0) {
    chips.push({
      text: en
        ? `${slipDiffPct > 0 ? '-' : '+'}${Math.abs(slipDiffPct)}% slip`
        : `${slipDiffPct > 0 ? '-' : '+'}${Math.abs(slipDiffPct)}% спред`,
      tone: slipDiffPct > 0 ? 'indigo' : 'rose',
    });
  }

  if (extra) {
    const loanDiff = (extra.targetLoan ?? 0) - (extra.currentLoan ?? 0);
    if (loanDiff > 0) {
      const label = loanDiff >= 1000 ? `${(loanDiff / 1000).toFixed(loanDiff % 1000 === 0 ? 0 : 1)}k` : `${loanDiff}`;
      chips.push({ text: `+💳$${label}`, tone: 'amber' });
    }
    const limDiff = (extra.targetLimits ?? 0) - (extra.currentLimits ?? 0);
    if (limDiff > 0) {
      chips.push({ text: en ? `+${limDiff} lim.` : `+${limDiff} лим.`, tone: 'indigo' });
    }
    const upkeepDiff = (extra.targetUpkeep ?? 0) - (extra.currentUpkeep ?? 0);
    if (upkeepDiff !== 0) {
      chips.push({
        text: upkeepDiff > 0 ? `+$${upkeepDiff}/${wk}` : `-$${Math.abs(upkeepDiff)}/${wk}`,
        tone: upkeepDiff > 0 ? 'amber' : 'emerald',
      });
    }
  }

  return chips;
}

interface ShopPriceButtonProps {
  price: number;
  balance: number;
  en: boolean;
  onClick: () => void;
  dataTour?: string;
  compactPrice?: boolean;
  emphasis?: boolean;
  muted?: boolean;
}

export const ShopPriceButton: React.FC<ShopPriceButtonProps> = ({
  price,
  balance,
  en,
  onClick,
  dataTour,
  emphasis = false,
  muted = false,
}) => {
  const canAfford = price === 0 || balance >= price;
  const formattedPrice = `$${price.toLocaleString('en-US')}`;

  if (canAfford) {
    return (
      <button
        type="button"
        data-tour={dataTour}
        onClick={onClick}
        className={`w-full min-h-[40px] px-2.5 rounded-xl border text-xs font-black font-mono-num transition active:scale-[0.97] ${
          muted
            ? 'bg-slate-900/90 hover:bg-slate-800 border-amber-400/35 text-amber-200'
            : emphasis
              ? 'cta-sheen bg-emerald-500 hover:bg-emerald-400 border-emerald-300/60 text-slate-950 shadow-[0_3px_12px_rgba(16,185,129,0.22)]'
              : 'bg-emerald-500 hover:bg-emerald-400 border-emerald-300/60 text-slate-950 shadow-[0_3px_12px_rgba(16,185,129,0.22)]'
        }`}
      >
        {formattedPrice}
      </button>
    );
  }

  const missing = Math.max(1, Math.ceil(price - balance));
  const pct = Math.max(2, Math.min(99, Math.round((Math.max(0, balance) / Math.max(1, price)) * 100)));

  return (
    <button
      type="button"
      data-tour={dataTour}
      onClick={onClick}
      className="w-full min-h-[40px] px-2 py-1 rounded-xl bg-slate-900/90 border border-slate-700/80 hover:border-slate-600 text-slate-300 flex flex-col justify-center gap-1 transition active:scale-[0.97]"
    >
      <div className="flex items-center justify-between gap-1 text-[10.5px] leading-none font-mono-num">
        <span className="font-black text-slate-200">{formattedPrice}</span>
        <span className="font-bold text-amber-300/90 whitespace-nowrap">
          {en ? `-$${missing.toLocaleString('en-US')}` : `+$${missing.toLocaleString('en-US')}`}
        </span>
      </div>
      <div className="w-full h-1 rounded-full bg-slate-800 overflow-hidden">
        <div
          className="h-full rounded-full bg-gradient-to-r from-amber-500/80 to-emerald-400/90 transition-[width] duration-300"
          style={{ width: `${pct}%` }}
        />
      </div>
    </button>
  );
};

export interface PendingShopConfirm {
  title: string;
  price: number;
  icon: string;
  chips: StatChip[];
  upkeepDelta?: number;
  onConfirm: () => void;
}

interface ShopConfirmModalProps {
  pending: PendingShopConfirm | null;
  balance: number;
  en: boolean;
  onCancel: () => void;
}

export const ShopConfirmModal: React.FC<ShopConfirmModalProps> = ({
  pending,
  balance,
  en,
  onCancel,
}) => {
  if (!pending) return null;
  const afterBalance = Math.max(0, balance - pending.price);

  return (
    <div
      className="fixed inset-0 z-[120] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      onClick={onCancel}
    >
      <div
        className="w-full sm:max-w-sm rounded-t-3xl sm:rounded-2xl bg-[#0c111e] border-t sm:border border-slate-700/90 shadow-2xl p-4 space-y-3.5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-400/35 flex items-center justify-center text-xl shrink-0">
              {pending.icon}
            </span>
            <div className="min-w-0">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                {en ? 'Confirm Purchase' : 'Подтверди покупку'}
              </div>
              <div className="text-sm font-black text-white truncate">{pending.title}</div>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label={en ? 'Close' : 'Закрыть'}
            className="w-8 h-8 rounded-lg bg-slate-800/80 hover:bg-slate-700 text-slate-400 hover:text-white flex items-center justify-center shrink-0 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {pending.chips.length > 0 && (
          <div className="flex flex-wrap gap-1.5 rounded-xl bg-[#070a12] border border-slate-800/90 px-3 py-2">
            {pending.chips.map((c) => (
              <span
                key={c.text}
                className={`text-[11px] font-mono-num font-bold ${STAT_TEXT_CLASS[c.tone]}`}
              >
                {c.text}
              </span>
            ))}
          </div>
        )}

        <div className="rounded-xl bg-[#070a12] border border-slate-800/90 px-3 py-2.5 space-y-1.5 text-xs font-mono-num">
          <div className="flex items-center justify-between">
            <span className="text-slate-400">{en ? 'Price' : 'Цена'}</span>
            <span className="font-black text-white">${pending.price.toLocaleString('en-US')}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-slate-400">{en ? 'Balance after' : 'Останется'}</span>
            <span className="font-bold text-emerald-300">
              ${Math.round(afterBalance).toLocaleString('en-US')}
            </span>
          </div>
          {typeof pending.upkeepDelta === 'number' && pending.upkeepDelta !== 0 && (
            <div className="flex items-center justify-between pt-1 border-t border-slate-800/80">
              <span className="text-slate-400">{en ? 'Weekly upkeep' : 'Аренда в неделю'}</span>
              <span
                className={`font-bold ${
                  pending.upkeepDelta > 0 ? 'text-amber-300' : 'text-emerald-300'
                }`}
              >
                {pending.upkeepDelta > 0
                  ? `+$${pending.upkeepDelta}/${en ? 'wk' : 'нед'}`
                  : `-$${Math.abs(pending.upkeepDelta)}/${en ? 'wk' : 'нед'}`}
              </span>
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[42px] px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-extrabold transition active:scale-[0.97]"
          >
            {en ? 'Cancel' : 'Отмена'}
          </button>
          <button
            type="button"
            onClick={() => {
              const fn = pending.onConfirm;
              onCancel();
              fn();
            }}
            className="cta-sheen min-h-[42px] px-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 border border-emerald-300/60 text-slate-950 text-xs font-black transition active:scale-[0.97]"
          >
            {en ? `Buy $${pending.price.toLocaleString('en-US')}` : `Купить $${pending.price.toLocaleString('en-US')}`}
          </button>
        </div>
      </div>
    </div>
  );
};
