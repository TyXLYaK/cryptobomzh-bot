import React, { memo, useEffect, useState } from 'react';
import { ChevronDown, ChevronUp, Lock, ShieldCheck, Trash2 } from 'lucide-react';
import type { Coin, CoinId, Lang, SpotProtectionOrder } from '../../types/game';
import { formatUsdUnit } from '../../utils/gameEngine';

interface SpotProtectionBoxProps {
  coin: Coin;
  lang: Lang;
  hasTerminalV3: boolean;
  heldQty: number;
  avgEntry?: number;
  protection?: SpotProtectionOrder;
  onSaveProtection: (
    coinId: CoinId,
    tpPct: number | null,
    slPct: number | null,
    trailingPct: number | null
  ) => void;
  onOpenShopUpgrades?: () => void;
}

export const SpotProtectionBox: React.FC<SpotProtectionBoxProps> = memo(
  ({
    coin,
    lang,
    hasTerminalV3,
    heldQty,
    avgEntry,
    protection,
    onSaveProtection,
    onOpenShopUpgrades,
  }) => {
    const en = lang === 'en';
    const [open, setOpen] = useState(false);
    const [tpInput, setTpInput] = useState<string>(
      protection?.tpPct ? String(protection.tpPct) : ''
    );
    const [slInput, setSlInput] = useState<string>(
      protection?.slPct ? String(protection.slPct) : ''
    );
    const [trailInput, setTrailInput] = useState<string>(
      protection?.trailingPct ? String(protection.trailingPct) : ''
    );

    useEffect(() => {
      setTpInput(protection?.tpPct ? String(protection.tpPct) : '');
      setSlInput(protection?.slPct ? String(protection.slPct) : '');
      setTrailInput(protection?.trailingPct ? String(protection.trailingPct) : '');
    }, [coin.id, protection?.tpPct, protection?.slPct, protection?.trailingPct]);

    if (heldQty <= 0) return null;

    if (!hasTerminalV3) {
      return (
        <div className="rounded-xl bg-[#070a12] border border-slate-800/90 px-3 py-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <div className="min-w-0">
              <div className="text-[11px] font-bold text-slate-200 truncate">
                {en ? 'Spot TP/SL & Trailing Stop' : 'Спот TP/SL и Трейлинг-стоп'}
              </div>
              <div className="text-[10px] text-slate-400 truncate">
                {en
                  ? 'Unlocks with Terminal v3 in Shop'
                  : 'Открывается с «Терминал v3» в Магазине'}
              </div>
            </div>
          </div>
          {onOpenShopUpgrades && (
            <button
              type="button"
              onClick={onOpenShopUpgrades}
              className="min-h-[32px] px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-amber-200 text-[10.5px] font-extrabold whitespace-nowrap shrink-0 transition"
            >
              {en ? 'Shop' : 'В магазин'}
            </button>
          )}
        </div>
      );
    }

    const isActive = Boolean(
      protection && (protection.tpPct || protection.slPct || protection.trailingPct)
    );

    const parseOptNum = (raw: string): number | null => {
      const cleaned = raw.replace(',', '.').trim();
      if (!cleaned) return null;
      const v = Number(cleaned);
      return Number.isFinite(v) && v > 0 ? Number(v.toFixed(1)) : null;
    };

    const handleApply = () => {
      onSaveProtection(
        coin.id,
        parseOptNum(tpInput),
        parseOptNum(slInput),
        parseOptNum(trailInput)
      );
      setOpen(false);
    };

    const handleClear = () => {
      setTpInput('');
      setSlInput('');
      setTrailInput('');
      onSaveProtection(coin.id, null, null, null);
      setOpen(false);
    };

    return (
      <div
        className={`rounded-xl border transition ${
          isActive
            ? 'bg-cyan-950/20 border-cyan-500/40'
            : 'bg-[#070a12] border-slate-800/90'
        }`}
      >
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left"
        >
          <div className="flex items-center gap-2 min-w-0">
            <ShieldCheck
              className={`w-4 h-4 shrink-0 ${isActive ? 'text-cyan-300' : 'text-slate-400'}`}
            />
            <div className="min-w-0">
              <div className="text-[11px] font-extrabold text-white truncate">
                {en ? `Auto-Protection (${coin.name})` : `Авто-защита (${coin.name})`}
              </div>
              <div className="text-[10px] font-mono-num text-slate-400 truncate">
                {isActive && protection ? (
                  <span className="text-cyan-200 font-bold">
                    {[
                      protection.tpPct ? `TP +${protection.tpPct}%` : null,
                      protection.slPct ? `SL -${protection.slPct}%` : null,
                      protection.trailingPct
                        ? `${en ? 'Trail' : 'Трейл'} -${protection.trailingPct}% (max ${formatUsdUnit(protection.peakPrice)})`
                        : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                ) : (
                  <span>
                    {en
                      ? 'Set auto-sell TP / SL / Trailing Stop'
                      : 'Настрой авто-продажу TP / SL / Трейлинг'}
                  </span>
                )}
              </div>
            </div>
          </div>
          <span className="text-slate-400 shrink-0">
            {open ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </span>
        </button>

        {open && (
          <div className="px-3 pb-3 pt-1.5 border-t border-slate-800/80 space-y-2.5">
            {avgEntry && avgEntry > 0 ? (
              <div className="text-[10px] font-mono-num text-slate-400">
                {en ? 'Avg entry:' : 'Средняя входа:'}{' '}
                <span className="text-slate-200 font-bold">{formatUsdUnit(avgEntry)}</span>
              </div>
            ) : null}

            <div className="grid grid-cols-3 gap-2">
              <label className="space-y-1">
                <span className="block text-[10px] font-bold text-emerald-300">TP (+%)</span>
                <input
                  type="text"
                  inputMode="decimal"
                  value={tpInput}
                  onChange={(e) => setTpInput(e.target.value)}
                  placeholder="15"
                  className="w-full h-9 rounded-lg bg-[#0c111f] border border-slate-700/80 px-2 text-xs font-mono-num text-white focus:border-emerald-400 outline-none"
                />
              </label>
              <label className="space-y-1">
                <span className="block text-[10px] font-bold text-rose-300">SL (-%)</span>
                <input
                  type="text"
                  inputMode="decimal"
                  value={slInput}
                  onChange={(e) => setSlInput(e.target.value)}
                  placeholder="8"
                  className="w-full h-9 rounded-lg bg-[#0c111f] border border-slate-700/80 px-2 text-xs font-mono-num text-white focus:border-rose-400 outline-none"
                />
              </label>
              <label className="space-y-1">
                <span className="block text-[10px] font-bold text-cyan-300">
                  {en ? 'Trail (-%)' : 'Трейл (-%)'}
                </span>
                <input
                  type="text"
                  inputMode="decimal"
                  value={trailInput}
                  onChange={(e) => setTrailInput(e.target.value)}
                  placeholder="5"
                  className="w-full h-9 rounded-lg bg-[#0c111f] border border-slate-700/80 px-2 text-xs font-mono-num text-white focus:border-cyan-400 outline-none"
                />
              </label>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {[
                { label: en ? 'Safe (TP10/SL5)' : 'Сейф (+10/-5)', tp: '10', sl: '5', tr: '' },
                { label: en ? 'Trail -4%' : 'Трейл -4%', tp: '', sl: '', tr: '4' },
                { label: en ? 'Trail -7% + TP25' : 'Трейл -7% + TP25', tp: '25', sl: '', tr: '7' },
              ].map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    setTpInput(preset.tp);
                    setSlInput(preset.sl);
                    setTrailInput(preset.tr);
                  }}
                  className="px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-[10px] font-bold text-slate-300 transition"
                >
                  {preset.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleApply}
                className="flex-1 min-h-[36px] rounded-xl bg-cyan-400 hover:bg-cyan-300 active:scale-[0.98] text-slate-950 text-xs font-extrabold transition"
              >
                {en ? 'Save Protection' : 'Включить защиту'}
              </button>
              {isActive && (
                <button
                  type="button"
                  onClick={handleClear}
                  aria-label={en ? 'Clear protection' : 'Отключить защиту'}
                  className="min-h-[36px] px-3 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/40 text-rose-200 text-xs font-bold flex items-center gap-1 transition"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    );
  }
);
