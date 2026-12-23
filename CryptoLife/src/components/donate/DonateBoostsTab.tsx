import React from 'react';
import { Banknote, Clock, Zap } from 'lucide-react';
import { DONATE_CONFIG, getBoostRemainingMs, type DonateSkuDef } from '../../core/donate';
import type { GameState } from '../../types/game';
import { formatDurationHhMmSs, formatUsd } from '../../utils/gameEngine';
import { getDonateBoostChips } from '../../utils/statChips';

interface DonateBoostsTabProps {
  state: GameState;
  nowMs: number;
  isEn: boolean;
  boostSkus: DonateSkuDef[];
  activeBoostEntries: Array<{ sku: DonateSkuDef; remMs: number }>;
  busySkuId: string | null;
  formatBuyButtonLabel: (sku: DonateSkuDef, extend?: boolean) => string;
  onBuySku: (sku: DonateSkuDef) => void;
}

export const DonateBoostsTab: React.FC<DonateBoostsTabProps> = ({
  state,
  nowMs,
  isEn,
  boostSkus,
  activeBoostEntries,
  busySkuId,
  formatBuyButtonLabel,
  onBuySku,
}) => (
  <div className="space-y-2.5">
    {activeBoostEntries.length > 0 && (
      <div className="rounded-2xl bg-[#0c101b] border border-emerald-500/35 px-3 py-2.5 space-y-1.5">
        {activeBoostEntries.map(({ sku, remMs }) => (
          <div
            key={sku.id}
            className="flex items-center justify-between gap-2 text-xs font-mono-num"
          >
            <span className="text-white font-semibold truncate">
              {sku.icon} {isEn ? sku.enTitle : sku.ruTitle}
            </span>
            <span className="text-emerald-300 flex items-center gap-1 shrink-0">
              <Clock className="w-3 h-3" />
              <span>{formatDurationHhMmSs(remMs, state.lang)}</span>
            </span>
          </div>
        ))}
      </div>
    )}

    <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3 sm:p-3.5 space-y-2.5">
      <div className="-mx-3 sm:-mx-3.5 -mt-3 sm:-mt-3.5 px-3 sm:px-3.5 py-2.5 bg-[linear-gradient(135deg,rgba(245,158,11,0.12)_0%,rgba(12,16,27,0.98)_68%)] border-b border-slate-800/90 rounded-t-2xl flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-7 h-7 rounded-xl bg-gradient-to-br from-amber-400/32 to-amber-600/15 border border-amber-400/45 text-amber-200 shadow-[0_0_12px_rgba(245,158,11,0.24)] flex items-center justify-center shrink-0">
            <Zap className="w-3.5 h-3.5" />
          </span>
          <span className="font-bold text-[13px] text-amber-200 tracking-tight truncate">
            {isEn ? 'Temporary Boosts' : 'Временные бусты'}
          </span>
        </div>
        <span className="text-[11px] text-amber-300 font-mono-num font-bold shrink-0">
          {activeBoostEntries.length}/{boostSkus.length}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-2">
        {boostSkus.map((sku) => {
          const remMs = sku.boostId ? getBoostRemainingMs(state.donate, sku.boostId, nowMs) : 0;
          const active = remMs > 0;
          const busy = busySkuId === sku.id;

          return (
            <div
              key={sku.id}
              className={`card-hover-lift rounded-2xl bg-[#070a12] border p-2 flex flex-col justify-between gap-1.5 ${
                active ? 'border-emerald-500/45' : 'border-slate-800/90 hover:border-slate-700/90'
              }`}
            >
              <div className="space-y-1.5">
                <div
                  className={`relative h-14 rounded-xl overflow-hidden border flex items-center justify-center ${
                    active
                      ? 'bg-gradient-to-br from-emerald-500/24 via-teal-950/42 to-[#070b14] border-emerald-400/40 shadow-[inset_0_1px_12px_rgba(52,211,153,0.18)]'
                      : 'bg-gradient-to-br from-amber-500/24 via-orange-950/38 to-[#070b14] border-amber-400/35 shadow-[inset_0_1px_12px_rgba(245,158,11,0.18)]'
                  }`}
                >
                  <span
                    className="text-3xl leading-none drop-shadow-[0_3px_6px_rgba(0,0,0,0.5)]"
                    aria-hidden="true"
                  >
                    {sku.icon}
                  </span>
                  <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded-md bg-slate-950/80 border border-slate-700/80 text-[10px] font-mono-num font-bold text-amber-200">
                    {isEn ? sku.enTag : sku.ruTag}
                  </span>
                </div>

                <div className="min-h-[30px] flex items-center justify-center text-center font-extrabold text-xs text-white leading-snug line-clamp-2">
                  {isEn ? sku.enTitle : sku.ruTitle}
                </div>

                <div className="pt-1 border-t border-slate-800/70 flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 text-[10.5px] font-mono-num font-bold">
                  {(sku.boostId ? getDonateBoostChips(sku.boostId, state.lang) : []).map((chip) => (
                    <span
                      key={chip.text}
                      className={`whitespace-nowrap ${
                        chip.tone === 'emerald'
                          ? 'text-emerald-300'
                          : chip.tone === 'amber'
                            ? 'text-amber-300'
                            : chip.tone === 'sky'
                              ? 'text-sky-300'
                              : chip.tone === 'indigo'
                                ? 'text-indigo-300'
                                : 'text-slate-300'
                      }`}
                    >
                      {chip.text}
                    </span>
                  ))}
                </div>

                {active && (
                  <div className="text-[10px] font-mono-num text-emerald-300 font-semibold text-center">
                    {isEn ? 'Left:' : 'Осталось:'} {formatDurationHhMmSs(remMs, state.lang)}
                  </div>
                )}
              </div>

              <button
                type="button"
                disabled={busy}
                onClick={() => onBuySku(sku)}
                className="w-full min-h-[40px] px-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 active:scale-[0.97] border border-emerald-300/70 text-slate-950 text-xs font-black font-mono-num transition shadow-[0_2px_10px_rgba(16,185,129,0.24)] disabled:opacity-50 whitespace-nowrap"
              >
                {busy
                  ? isEn
                    ? 'Processing...'
                    : 'Покупка...'
                  : formatBuyButtonLabel(sku, active)}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  </div>
);

interface DonateCashTabProps {
  isEn: boolean;
  cashSkus: DonateSkuDef[];
  dailyCashUsed: number;
  dailyCashLeft: number;
  busySkuId: string | null;
  formatBuyButtonLabel: (sku: DonateSkuDef, extend?: boolean) => string;
  onBuySku: (sku: DonateSkuDef) => void;
}

export const DonateCashTab: React.FC<DonateCashTabProps> = ({
  isEn,
  cashSkus,
  dailyCashUsed,
  dailyCashLeft,
  busySkuId,
  formatBuyButtonLabel,
  onBuySku,
}) => (
  <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3 sm:p-3.5 space-y-2.5">
    <div className="-mx-3 sm:-mx-3.5 -mt-3 sm:-mt-3.5 px-3 sm:px-3.5 py-2.5 bg-[linear-gradient(135deg,rgba(16,185,129,0.12)_0%,rgba(12,16,27,0.98)_68%)] border-b border-slate-800/90 rounded-t-2xl flex items-center justify-between gap-2">
      <div className="flex items-center gap-2 min-w-0">
        <span className="w-7 h-7 rounded-xl bg-gradient-to-br from-emerald-400/32 to-emerald-600/15 border border-emerald-400/45 text-emerald-200 shadow-[0_0_12px_rgba(16,185,129,0.24)] flex items-center justify-center shrink-0">
          <Banknote className="w-3.5 h-3.5" />
        </span>
        <span className="font-bold text-[13px] text-emerald-200 tracking-tight truncate">
          {isEn ? 'Cash Packs' : 'Наборы кэша'}
        </span>
      </div>
      <span className="text-[11px] font-mono-num text-slate-400 whitespace-nowrap shrink-0">
        {isEn ? 'Today:' : 'Сегодня:'}{' '}
        <strong className={dailyCashLeft > 0 ? 'text-emerald-300' : 'text-rose-400'}>
          {dailyCashUsed}/{DONATE_CONFIG.maxCashPacksPerUtcDay}
        </strong>
      </span>
    </div>

    <div className="grid grid-cols-2 gap-2">
      {cashSkus.map((sku) => {
        const busy = busySkuId === sku.id;
        const capReached = dailyCashLeft <= 0;

        return (
          <div
            key={sku.id}
            className="card-hover-lift rounded-2xl bg-[#070a12] border border-slate-800/90 hover:border-slate-700/90 p-2 flex flex-col justify-between gap-1.5"
          >
            <div className="space-y-1.5">
              <div className="relative h-14 rounded-xl overflow-hidden bg-gradient-to-br from-emerald-500/24 via-teal-950/42 to-[#070b14] border border-emerald-400/35 shadow-[inset_0_1px_12px_rgba(52,211,153,0.16)] flex items-center justify-center">
                <span
                  className="text-3xl leading-none drop-shadow-[0_3px_6px_rgba(0,0,0,0.5)]"
                  aria-hidden="true"
                >
                  {sku.icon}
                </span>
                {sku.bonusPct && (
                  <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded-md bg-amber-500/20 border border-amber-400/45 text-[10px] font-mono-num font-black text-amber-200">
                    +{sku.bonusPct}%
                  </span>
                )}
              </div>

              <div className="min-h-[30px] flex items-center justify-center text-center font-extrabold text-xs text-white leading-snug line-clamp-2">
                {isEn ? sku.enTitle : sku.ruTitle}
              </div>

              <div className="pt-1 border-t border-slate-800/70 flex items-center justify-center font-mono-num">
                <span className="text-sm sm:text-base font-black text-emerald-400">
                  +{formatUsd(sku.cashAmount ?? 0, 0)}
                </span>
              </div>
            </div>

            <button
              type="button"
              disabled={busy || capReached}
              onClick={() => onBuySku(sku)}
              className="w-full min-h-[40px] px-2.5 rounded-xl bg-indigo-500 hover:bg-indigo-400 active:scale-[0.97] border border-indigo-300/60 text-white text-xs font-black font-mono-num transition shadow-[0_2px_10px_rgba(99,102,241,0.28)] disabled:bg-slate-800 disabled:border-slate-700 disabled:text-slate-400 disabled:shadow-none disabled:opacity-100 whitespace-nowrap"
            >
              {capReached
                ? isEn
                  ? 'Limit reached'
                  : 'Лимит'
                : busy
                  ? isEn
                    ? 'Processing...'
                    : 'Покупка...'
                  : formatBuyButtonLabel(sku)}
            </button>
          </div>
        );
      })}
    </div>
  </div>
);
