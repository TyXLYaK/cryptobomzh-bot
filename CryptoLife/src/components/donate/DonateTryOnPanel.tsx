import React from 'react';
import { Eye, RotateCcw } from 'lucide-react';
import { getPremiumAvatar, hasVipActive } from '../../core/donate';
import { getNameStyleClass, type NameStyleDef } from '../../core/nameStyles';
import type { CosmeticDef, GameState } from '../../types/game';
import { AvatarDisplay } from '../AvatarDisplay';

interface DonateTryOnPanelProps {
  state: GameState;
  playerName: string;
  nowMs: number;
  isEn: boolean;
  inClan: boolean;
  syndicateTag?: string | null;
  shownAvatar: string;
  shownCosmetic: CosmeticDef;
  shownNameStyle: NameStyleDef;
  previewAvatarDef: ReturnType<typeof getPremiumAvatar> | null;
  previewNameStyleId: string | null;
  isTryingOn: boolean;
  onReset: () => void;
}

export const DonateTryOnPanel: React.FC<DonateTryOnPanelProps> = ({
  state,
  playerName,
  nowMs,
  isEn,
  inClan,
  syndicateTag,
  shownAvatar,
  shownCosmetic,
  shownNameStyle,
  previewAvatarDef,
  previewNameStyleId,
  isTryingOn,
  onReset,
}) => (
  <div
    className={`rounded-xl bg-[#070a12] border px-2.5 py-2 flex items-center justify-between gap-2.5 transition-colors ${
      isTryingOn ? 'border-amber-400/50' : 'border-slate-800/90'
    }`}
  >
    <div className="flex items-center gap-2.5 min-w-0">
      <div
        className={`w-11 h-11 rounded-xl bg-[#0c101b] border overflow-hidden shrink-0 flex items-center justify-center ${shownCosmetic.ringClass}`}
      >
        <AvatarDisplay avatar={shownAvatar} emojiClassName="text-2xl" alt={playerName} />
      </div>
      <div className="min-w-0">
        <div className="flex items-center gap-1 min-w-0">
          <span className={`text-xs font-extrabold truncate ${getNameStyleClass(shownNameStyle.id)}`}>
            {playerName}
          </span>
          {hasVipActive(state, nowMs) && (
            <span className="text-[11px] font-bold text-amber-300 shrink-0">★</span>
          )}
          {inClan && syndicateTag && (
            <span
              className={`text-[11px] font-extrabold font-mono-num shrink-0 ${shownCosmetic.accentTextClass}`}
            >
              [{syndicateTag}]
            </span>
          )}
        </div>
        <div className="text-[11px] text-slate-400 truncate mt-0.5">
          {isTryingOn ? (
            <span className="text-amber-300 font-semibold">
              {isEn ? 'Try-on:' : 'Примерка:'}{' '}
              {previewNameStyleId
                ? isEn
                  ? shownNameStyle.enTitle
                  : shownNameStyle.ruTitle
                : previewAvatarDef
                  ? isEn
                    ? previewAvatarDef.enTitle
                    : previewAvatarDef.ruTitle
                  : isEn
                    ? shownCosmetic.enTitle
                    : shownCosmetic.ruTitle}
            </span>
          ) : (
            <span>
              {shownCosmetic.icon} {isEn ? shownCosmetic.enTitle : shownCosmetic.ruTitle}
            </span>
          )}
        </div>
      </div>
    </div>

    {isTryingOn ? (
      <button
        type="button"
        onClick={onReset}
        className="min-h-[32px] px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-bold flex items-center gap-1 shrink-0 transition whitespace-nowrap"
      >
        <RotateCcw className="w-3 h-3" />
        <span>{isEn ? 'Reset' : 'Сброс'}</span>
      </button>
    ) : (
      <span className="text-[10px] text-slate-400 font-semibold shrink-0 flex items-center gap-1">
        <Eye className="w-3 h-3 text-amber-300/80" />
        <span>{isEn ? 'Try-on' : 'Примерка'}</span>
      </span>
    )}
  </div>
);
