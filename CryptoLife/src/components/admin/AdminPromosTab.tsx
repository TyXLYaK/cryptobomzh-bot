import React from 'react';
import { Copy, Loader2, RefreshCw, Ticket } from 'lucide-react';
import {
  createAdminPromo,
  toggleAdminPromo,
  type AdminPromoRecord,
} from '../../utils/api/billingMarketApi';

interface AdminPromosTabProps {
  isEn: boolean;
  promos: AdminPromoRecord[];
  loadingPromos: boolean;
  busy: boolean;
  promoCodeDraft: string;
  promoStarsDraft: string;
  promoCashDraft: string;
  promoMaxUsesDraft: string;
  promoDaysDraft: string;
  promoNoteDraft: string;
  copiedPromoCode: string | null;
  onSetPromoCodeDraft: (v: string) => void;
  onSetPromoStarsDraft: (v: string) => void;
  onSetPromoCashDraft: (v: string) => void;
  onSetPromoMaxUsesDraft: (v: string) => void;
  onSetPromoDaysDraft: (v: string) => void;
  onSetPromoNoteDraft: (v: string) => void;
  onSetCopiedPromoCode: (v: string | null) => void;
  onSetBusy: (v: boolean) => void;
  onSetFeedback: (fb: { ok: boolean; text: string } | null) => void;
  onLoadPromos: () => Promise<void>;
}

export const AdminPromosTab: React.FC<AdminPromosTabProps> = ({
  isEn,
  promos,
  loadingPromos,
  busy,
  promoCodeDraft,
  promoStarsDraft,
  promoCashDraft,
  promoMaxUsesDraft,
  promoDaysDraft,
  promoNoteDraft,
  copiedPromoCode,
  onSetPromoCodeDraft,
  onSetPromoStarsDraft,
  onSetPromoCashDraft,
  onSetPromoMaxUsesDraft,
  onSetPromoDaysDraft,
  onSetPromoNoteDraft,
  onSetCopiedPromoCode,
  onSetBusy,
  onSetFeedback,
  onLoadPromos,
}) => (
  <div className="space-y-3">
    {/* Create Promo Code Form */}
    <div className="rounded-2xl bg-[#070a12] border border-slate-800/90 p-3 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-bold text-white flex items-center gap-1.5">
          <Ticket className="w-3.5 h-3.5 text-fuchsia-400 shrink-0" />
          <span>{isEn ? 'Create Promo Code' : 'Создать промокод'}</span>
        </span>
        <button
          type="button"
          onClick={() => void onLoadPromos()}
          disabled={loadingPromos}
          className="min-h-[28px] px-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] font-bold flex items-center gap-1"
        >
          <RefreshCw className={`w-3 h-3 ${loadingPromos ? 'animate-spin' : ''}`} />
          <span>{isEn ? 'Refresh' : 'Обновить'}</span>
        </button>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <input
          type="text"
          value={promoCodeDraft}
          onChange={(e) =>
            onSetPromoCodeDraft(
              e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 24)
            )
          }
          placeholder={isEn ? 'CODE (e.g. BOMZH2026)' : 'КОД (напр. BOMZH2026)'}
          className="col-span-2 min-h-[38px] px-3 rounded-xl bg-slate-900 border border-slate-800 text-xs font-mono-num text-white placeholder:text-slate-500 focus:outline-none focus:border-fuchsia-400/70"
        />
        <div>
          <label className="text-[10px] text-slate-400 block mb-0.5">
            {isEn ? 'Reward ⭐ Stars' : 'Награда ⭐ Звёзды'}
          </label>
          <input
            type="number"
            min={0}
            max={5000}
            value={promoStarsDraft}
            onChange={(e) => onSetPromoStarsDraft(e.target.value)}
            className="w-full min-h-[36px] px-2.5 rounded-xl bg-slate-900 border border-slate-800 text-xs font-mono-num text-white"
          />
        </div>
        <div>
          <label className="text-[10px] text-slate-400 block mb-0.5">
            {isEn ? 'Bonus Cash $' : 'Бонус кэш $'}
          </label>
          <input
            type="number"
            min={0}
            max={100000}
            value={promoCashDraft}
            onChange={(e) => onSetPromoCashDraft(e.target.value)}
            className="w-full min-h-[36px] px-2.5 rounded-xl bg-slate-900 border border-slate-800 text-xs font-mono-num text-white"
          />
        </div>
        <div>
          <label className="text-[10px] text-slate-400 block mb-0.5">
            {isEn ? 'Max Uses' : 'Макс. активаций'}
          </label>
          <input
            type="number"
            min={1}
            max={1000000}
            value={promoMaxUsesDraft}
            onChange={(e) => onSetPromoMaxUsesDraft(e.target.value)}
            className="w-full min-h-[36px] px-2.5 rounded-xl bg-slate-900 border border-slate-800 text-xs font-mono-num text-white"
          />
        </div>
        <div>
          <label className="text-[10px] text-slate-400 block mb-0.5">
            {isEn ? 'Days valid (0 = ∞)' : 'Дней (0 = бессрочно)'}
          </label>
          <input
            type="number"
            min={0}
            max={3650}
            value={promoDaysDraft}
            onChange={(e) => onSetPromoDaysDraft(e.target.value)}
            className="w-full min-h-[36px] px-2.5 rounded-xl bg-slate-900 border border-slate-800 text-xs font-mono-num text-white"
          />
        </div>
        <input
          type="text"
          value={promoNoteDraft}
          onChange={(e) => onSetPromoNoteDraft(e.target.value.slice(0, 120))}
          placeholder={isEn ? 'Note (e.g. TG Channel post)' : 'Заметка (напр. Пост в ТГ-канале)'}
          className="col-span-2 min-h-[36px] px-3 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white placeholder:text-slate-500"
        />
      </div>

      <button
        type="button"
        disabled={busy || !promoCodeDraft.trim()}
        onClick={async () => {
          onSetBusy(true);
          onSetFeedback(null);
          try {
            const res = await createAdminPromo({
              code: promoCodeDraft.trim(),
              rewardStars: Math.max(0, Math.floor(Number(promoStarsDraft) || 0)),
              rewardCash: Math.max(0, Number(promoCashDraft) || 0),
              maxUses: Math.max(1, Math.floor(Number(promoMaxUsesDraft) || 100)),
              expiresInDays: Math.max(0, Math.floor(Number(promoDaysDraft) || 0)),
              note: promoNoteDraft.trim(),
            });
            if (res.ok) {
              onSetFeedback({
                ok: true,
                text: isEn
                  ? `Promo ${promoCodeDraft.trim()} created!`
                  : `Промокод ${promoCodeDraft.trim()} создан!`,
              });
              onSetPromoCodeDraft('');
              onSetPromoNoteDraft('');
              await onLoadPromos();
            } else {
              onSetFeedback({
                ok: false,
                text: `${isEn ? 'Error' : 'Ошибка'}: ${res.error || 'failed'}`,
              });
            }
          } finally {
            onSetBusy(false);
          }
        }}
        className="w-full min-h-[38px] rounded-xl bg-fuchsia-500/25 hover:bg-fuchsia-500/35 border border-fuchsia-400/50 text-fuchsia-100 text-xs font-extrabold transition disabled:opacity-45"
      >
        {isEn ? 'Create / Update Promo Code' : 'Создать / Обновить промокод'}
      </button>
    </div>

    {/* Existing Promos List */}
    <div className="space-y-2">
      {loadingPromos ? (
        <div className="py-6 flex items-center justify-center text-slate-400 text-xs gap-2">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>{isEn ? 'Loading promos...' : 'Загрузка промокодов...'}</span>
        </div>
      ) : promos.length === 0 ? (
        <div className="rounded-xl bg-[#070a12] border border-slate-800/80 p-4 text-center text-xs text-slate-400">
          {isEn ? 'No promo codes yet.' : 'Промокодов пока нет.'}
        </div>
      ) : (
        promos.map((p) => (
          <div
            key={p.code}
            className={`rounded-xl bg-[#070a12] border p-2.5 flex items-center justify-between gap-2 ${
              p.active ? 'border-slate-800/90' : 'border-rose-500/30 opacity-70'
            }`}
          >
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-extrabold font-mono-num text-white">{p.code}</span>
                <span className="text-[11px] font-bold font-mono-num text-amber-300">
                  {p.rewardStars > 0 ? `+${p.rewardStars} ⭐` : ''}
                  {p.rewardCash > 0 ? ` +$${p.rewardCash}` : ''}
                </span>
              </div>
              <div className="text-[10px] text-slate-400 font-mono-num truncate">
                {p.usedCount}/{p.maxUses} {isEn ? 'used' : 'исп.'}
                {p.note ? ` | ${p.note}` : ''}
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(p.code);
                  } catch {
                    // ignore
                  }
                  onSetCopiedPromoCode(p.code);
                  window.setTimeout(() => onSetCopiedPromoCode(null), 1500);
                }}
                className="min-h-[30px] px-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-bold flex items-center gap-1"
              >
                <Copy className="w-3 h-3" />
                <span>{copiedPromoCode === p.code ? '✓' : isEn ? 'Copy' : 'Коп.'}</span>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  onSetBusy(true);
                  try {
                    await toggleAdminPromo(p.code, !p.active);
                    await onLoadPromos();
                  } finally {
                    onSetBusy(false);
                  }
                }}
                className={`min-h-[30px] px-2.5 rounded-lg text-[11px] font-bold border ${
                  p.active
                    ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                    : 'bg-rose-500/15 border-rose-500/35 text-rose-300'
                }`}
              >
                {p.active ? (isEn ? 'On' : 'Вкл') : isEn ? 'Off' : 'Выкл'}
              </button>
            </div>
          </div>
        ))
      )}
    </div>
  </div>
);
