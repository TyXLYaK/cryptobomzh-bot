import React from 'react';
import { BellRing, Trash2, X } from 'lucide-react';
import type { Coin, CoinId, Lang } from '../../types/game';
import { formatUsdUnit } from '../../utils/gameEngine';
import { MAX_PRICE_ALERTS, type PriceAlert } from '../../utils/priceAlerts';
import type { SoundKind } from '../../utils/soundFx';
import { CoinIcon } from '../CoinIcon';

interface PriceAlertPopoverProps {
  open: boolean;
  lang: Lang;
  activeCoin: Coin;
  coins: Coin[];
  priceAlerts: PriceAlert[];
  alertTargetInput: string;
  onChangeTargetInput: (val: string) => void;
  onAddPriceAlert?: (coinId: CoinId, targetPrice: number) => void;
  onRemovePriceAlert?: (alertId: string) => void;
  onSelectCoin: (coinId: CoinId) => void;
  onClose: () => void;
  playSfx?: (kind: SoundKind) => void;
}

export const PriceAlertPopover: React.FC<PriceAlertPopoverProps> = ({
  open,
  lang,
  activeCoin,
  coins,
  priceAlerts,
  alertTargetInput,
  onChangeTargetInput,
  onAddPriceAlert,
  onRemovePriceAlert,
  onSelectCoin,
  onClose,
  playSfx,
}) => {
  if (!open || !onAddPriceAlert) return null;
  const en = lang === 'en';

  return (
    <div className="rounded-xl bg-[#070a12] border border-amber-400/35 p-2.5 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-extrabold text-amber-200 min-w-0">
          <BellRing className="w-3.5 h-3.5 text-amber-300 shrink-0" />
          <span className="truncate">
            {en
              ? `Price Alert | ${activeCoin.name} (${priceAlerts.length}/${MAX_PRICE_ALERTS})`
              : `Алерт цены | ${activeCoin.name} (${priceAlerts.length}/${MAX_PRICE_ALERTS})`}
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="w-6 h-6 rounded-md bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-white flex items-center justify-center shrink-0"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {([-10, -5, 5, 10] as const).map((pct) => {
          const preset = Number((activeCoin.price * (1 + pct / 100)).toPrecision(5));
          return (
            <button
              key={pct}
              type="button"
              onClick={() => {
                playSfx?.('click');
                onChangeTargetInput(String(preset));
              }}
              className={`px-2 py-1 rounded-lg border text-[11px] font-extrabold font-mono-num transition ${
                pct > 0
                  ? 'bg-emerald-500/10 border-emerald-400/30 text-emerald-300 hover:bg-emerald-500/20'
                  : 'bg-rose-500/10 border-rose-400/30 text-rose-300 hover:bg-rose-500/20'
              }`}
            >
              {pct > 0 ? `+${pct}%` : `${pct}%`}
            </button>
          );
        })}
        <div className="flex-1 min-w-[140px] flex items-center gap-1.5">
          <input
            type="number"
            step="any"
            min="0"
            value={alertTargetInput}
            onChange={(e) => onChangeTargetInput(e.target.value)}
            placeholder={formatUsdUnit(activeCoin.price)}
            className="w-full min-h-[30px] px-2 rounded-lg bg-[#0c101b] border border-slate-700 text-xs font-mono-num text-white focus:outline-none focus:border-amber-400"
          />
          <button
            type="button"
            disabled={priceAlerts.length >= MAX_PRICE_ALERTS}
            onClick={() => {
              const num = Number(alertTargetInput.replace(',', '.'));
              if (!Number.isFinite(num) || num <= 0) return;
              onAddPriceAlert(activeCoin.id, num);
              playSfx?.('price_alert');
            }}
            className="min-h-[30px] px-2.5 rounded-lg bg-amber-400 hover:bg-amber-300 disabled:opacity-45 text-slate-950 font-extrabold text-[11px] whitespace-nowrap shrink-0 transition"
          >
            {en ? 'Set' : 'Создать'}
          </button>
        </div>
      </div>

      {priceAlerts.length > 0 && (
        <div className="space-y-1 pt-1 border-t border-slate-800/80">
          {priceAlerts.map((al) => {
            const coinMeta = coins.find((c) => c.id === al.coinId);
            return (
              <div
                key={al.id}
                className="flex items-center justify-between gap-2 text-[11px] px-2 py-1 rounded-lg bg-[#0c101b] border border-slate-800/80"
              >
                <button
                  type="button"
                  onClick={() => {
                    if (al.coinId !== activeCoin.id) onSelectCoin(al.coinId);
                  }}
                  className="flex items-center gap-1.5 min-w-0 text-left"
                >
                  <CoinIcon coinId={al.coinId} className="w-3.5 h-3.5 shrink-0" />
                  <span className="font-bold text-white">{coinMeta?.name || al.coinId}</span>
                  <span
                    className={`font-mono-num font-bold ${
                      al.direction === 'above' ? 'text-emerald-300' : 'text-rose-300'
                    }`}
                  >
                    {al.direction === 'above' ? '≥' : '≤'} {formatUsdUnit(al.targetPrice)}
                  </span>
                </button>
                {onRemovePriceAlert && (
                  <button
                    type="button"
                    onClick={() => {
                      playSfx?.('cancel');
                      onRemovePriceAlert(al.id);
                    }}
                    aria-label={en ? 'Delete alert' : 'Удалить алерт'}
                    className="w-6 h-6 rounded-md hover:bg-rose-500/20 text-slate-400 hover:text-rose-300 flex items-center justify-center shrink-0 transition"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
