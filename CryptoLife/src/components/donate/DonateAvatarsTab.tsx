import React from 'react';
import { Check, Eye, UserCircle2 } from 'lucide-react';
import { getPremiumAvatar, PREMIUM_AVATARS, type DonateSkuDef } from '../../core/donate';
import type { AvatarRarity, GameState } from '../../types/game';
import { AvatarDisplay } from '../AvatarDisplay';

export type AvatarFilter = 'all' | 'portraits' | 'emblems' | 'legendary';

export const RARITY_COLOR: Record<AvatarRarity, string> = {
  rare: 'text-sky-300',
  epic: 'text-fuchsia-300',
  legend: 'text-amber-300',
  mythic: 'text-rose-300',
};

const RARITY_BORDER: Record<AvatarRarity, string> = {
  rare: 'border-sky-500/35',
  epic: 'border-fuchsia-500/35',
  legend: 'border-amber-400/45',
  mythic: 'border-rose-400/55',
};

interface DonateAvatarsTabProps {
  state: GameState;
  isEn: boolean;
  ownedAvatarCount: number;
  avatarFilter: AvatarFilter;
  filterOptions: Array<{ id: AvatarFilter; label: string }>;
  filteredAvatarSkus: DonateSkuDef[];
  previewAvatarId: string | null;
  busySkuId: string | null;
  tryOnPanel: React.ReactNode;
  formatBuyButtonLabel: (sku: DonateSkuDef, extend?: boolean) => string;
  onSetAvatarFilter: (filter: AvatarFilter) => void;
  onTogglePreviewAvatar: (avatarId: string) => void;
  onEquipAvatar: (avatarId: string) => void;
  onBuySku: (sku: DonateSkuDef) => void;
}

export const DonateAvatarsTab: React.FC<DonateAvatarsTabProps> = ({
  state,
  isEn,
  ownedAvatarCount,
  avatarFilter,
  filterOptions,
  filteredAvatarSkus,
  previewAvatarId,
  busySkuId,
  tryOnPanel,
  formatBuyButtonLabel,
  onSetAvatarFilter,
  onTogglePreviewAvatar,
  onEquipAvatar,
  onBuySku,
}) => (
  <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3 sm:p-3.5 space-y-2.5">
    <div className="-mx-3 sm:-mx-3.5 -mt-3 sm:-mt-3.5 px-3 sm:px-3.5 py-2.5 bg-[linear-gradient(135deg,rgba(245,158,11,0.12)_0%,rgba(12,16,27,0.98)_68%)] border-b border-slate-800/90 rounded-t-2xl flex items-center justify-between gap-2">
      <div className="flex items-center gap-2 min-w-0">
        <span className="w-7 h-7 rounded-lg bg-[#070a12] border border-amber-400/35 text-amber-300 flex items-center justify-center shrink-0">
          <UserCircle2 className="w-3.5 h-3.5" />
        </span>
        <span className="font-bold text-[13px] text-amber-200 tracking-tight truncate">
          {isEn ? 'Exclusive Avatars' : 'Эксклюзивные аватарки'}
        </span>
      </div>
      <span className="text-[11px] text-amber-300 font-mono-num font-bold shrink-0">
        {ownedAvatarCount}/{PREMIUM_AVATARS.length}
      </span>
    </div>

    {tryOnPanel}

    <div className="flex items-center justify-between gap-2">
      <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-[#070a12] ring-1 ring-slate-800/80 overflow-x-auto no-scrollbar">
        {filterOptions.map((opt) => {
          const active = avatarFilter === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => onSetAvatarFilter(opt.id)}
              className={`min-h-[30px] px-2.5 rounded-md text-[11px] shrink-0 transition whitespace-nowrap ${
                active
                  ? 'bg-amber-500/20 text-amber-50 font-bold ring-1 ring-amber-400/60 shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]'
                  : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/50 font-semibold'
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
      <span className="text-[11px] text-slate-400 font-mono-num shrink-0 whitespace-nowrap">
        {ownedAvatarCount}/{PREMIUM_AVATARS.length}
      </span>
    </div>

    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
      {filteredAvatarSkus.map((sku) => {
        const avatarId = sku.avatarId!;
        const def = getPremiumAvatar(avatarId)!;
        const owned = state.unlockedAvatars.includes(avatarId);
        const equipped = state.avatar === avatarId;
        const previewing = previewAvatarId === avatarId;
        const busy = busySkuId === sku.id;
        const rarityColor = RARITY_COLOR[def.rarity];
        const rarityBorder = RARITY_BORDER[def.rarity];

        return (
          <div
            key={sku.id}
            className={`card-hover-lift rounded-2xl bg-[#070a12] border p-2 flex flex-col justify-between gap-1.5 transition ${
              equipped
                ? 'border-emerald-400/60'
                : previewing
                  ? 'border-amber-400/70'
                  : owned
                    ? 'border-slate-700'
                    : 'border-slate-800/90 hover:border-slate-700/90'
            }`}
          >
            <div className="space-y-1.5">
              <button
                type="button"
                onClick={() => onTogglePreviewAvatar(avatarId)}
                aria-label={isEn ? `Preview ${def.enTitle}` : `Примерить ${def.ruTitle}`}
                className={`group relative w-full aspect-square rounded-xl border overflow-hidden flex items-center justify-center transition active:scale-[0.98] ${rarityBorder}`}
              >
                <AvatarDisplay
                  avatar={avatarId}
                  emojiClassName="text-4xl"
                  alt={isEn ? def.enTitle : def.ruTitle}
                />
                <span
                  className={`absolute bottom-1.5 right-1.5 w-6 h-6 rounded-md bg-slate-950/85 border border-slate-700/80 flex items-center justify-center transition ${
                    previewing ? 'text-amber-300 border-amber-400/60' : 'text-slate-300 opacity-85'
                  }`}
                >
                  <Eye className="w-3 h-3" />
                </span>
              </button>

              <div className="min-w-0 text-center">
                <div className="min-h-[30px] flex items-center justify-center font-extrabold text-xs text-white leading-snug line-clamp-2">
                  {isEn ? def.enTitle : def.ruTitle}
                </div>
                <div className="mt-0.5 pt-1 border-t border-slate-800/70 flex items-center justify-center gap-1 text-[11px] font-mono-num">
                  <span className={`font-semibold leading-tight truncate ${rarityColor}`}>
                    {isEn ? sku.enTag : sku.ruTag}
                  </span>
                </div>
              </div>
            </div>

            {owned ? (
              <button
                type="button"
                disabled={equipped}
                onClick={() => onEquipAvatar(avatarId)}
                className={`w-full min-h-[40px] px-2.5 rounded-xl border text-xs font-bold flex items-center justify-center gap-1 transition whitespace-nowrap ${
                  equipped
                    ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
                    : 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-white'
                }`}
              >
                {equipped && <Check className="w-3.5 h-3.5" />}
                <span>
                  {equipped
                    ? isEn
                      ? 'Equipped'
                      : 'Надето'
                    : isEn
                      ? 'Equip'
                      : 'Надеть'}
                </span>
              </button>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={() => onBuySku(sku)}
                className="w-full min-h-[40px] px-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 active:scale-[0.97] border border-emerald-300/70 text-slate-950 text-xs font-black font-mono-num transition shadow-[0_2px_10px_rgba(16,185,129,0.24)] disabled:opacity-50 whitespace-nowrap"
              >
                {busy ? (isEn ? 'Processing...' : 'Покупка...') : formatBuyButtonLabel(sku)}
              </button>
            )}
          </div>
        );
      })}
    </div>
  </div>
);
