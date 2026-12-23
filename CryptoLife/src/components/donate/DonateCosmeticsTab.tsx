import React from 'react';
import { Check, Eye, MessageSquare, Palette, RotateCcw, Smile, Sparkles, Type } from 'lucide-react';
import { MESSAGE_FRAMES } from '../../data/gameData';
import type { DonateSkuDef } from '../../core/donate';
import {
  DEFAULT_NAME_STYLE_ID,
  getNameStyleDef,
  hasCustomNameStyle,
} from '../../core/nameStyles';
import {
  DEFAULT_UI_THEME_ID,
  getUiThemeDef,
  normalizeUnlockedUiThemes,
} from '../../core/uiThemes';
import {
  hasUnlockedStickerPack,
  STICKER_PACK_MAP,
  type ChatStickerPackDef,
} from '../../core/stickers';
import type { GameState, MessageFrameDef } from '../../types/game';
import { getMessageFrameDef } from '../../utils/gameEngine';
import { AvatarDisplay } from '../AvatarDisplay';
import { ChatStickerArt } from '../ChatStickerArt';
import { RARITY_COLOR } from './DonateAvatarsTab';

interface DonateCosmeticsTabProps {
  state: GameState;
  playerName: string;
  isEn: boolean;
  framesSubtab: 'profile' | 'messages' | 'names' | 'stickers' | 'themes';
  shownAvatar: string;
  shownMessageFrame: MessageFrameDef;
  profileFrameSkus: DonateSkuDef[];
  messageFrameSkus: DonateSkuDef[];
  nameStyleSkus: DonateSkuDef[];
  stickerPackSkus: DonateSkuDef[];
  uiThemeSkus: DonateSkuDef[];
  freeStickerPacks: ChatStickerPackDef[];
  unlockedNameStyleList: string[];
  ownedStarFramesCount: number;
  ownedMessageFramesCount: number;
  ownedNameStylesCount: number;
  ownedStickerPacksCount: number;
  ownedUiThemesCount: number;
  previewCosmeticId: string | null;
  previewMessageFrameId: string | null;
  previewNameStyleId: string | null;
  previewUiThemeId: string | null;
  busySkuId: string | null;
  tryOnPanel: React.ReactNode;
  formatBuyButtonLabel: (sku: DonateSkuDef, extend?: boolean) => string;
  onSetFramesSubtab: (tab: 'profile' | 'messages' | 'names' | 'stickers' | 'themes') => void;
  onTogglePreviewCosmetic: (id: string) => void;
  onTogglePreviewMessageFrame: (id: string) => void;
  onTogglePreviewNameStyle: (id: string) => void;
  onTogglePreviewUiTheme: (id: string) => void;
  onEquipCosmetic: (id: string) => void;
  onEquipMessageFrame: (id: string) => void;
  onEquipNameStyle?: (id: string) => void;
  onEquipUiTheme?: (id: string) => void;
  onBuySku: (sku: DonateSkuDef) => void;
}

export const DonateCosmeticsTab: React.FC<DonateCosmeticsTabProps> = ({
  state,
  playerName,
  isEn,
  framesSubtab,
  shownAvatar,
  shownMessageFrame,
  profileFrameSkus,
  messageFrameSkus,
  nameStyleSkus,
  stickerPackSkus,
  uiThemeSkus,
  freeStickerPacks,
  unlockedNameStyleList,
  ownedStarFramesCount,
  ownedMessageFramesCount,
  ownedNameStylesCount,
  ownedStickerPacksCount,
  ownedUiThemesCount,
  previewCosmeticId,
  previewMessageFrameId,
  previewNameStyleId,
  previewUiThemeId,
  busySkuId,
  tryOnPanel,
  formatBuyButtonLabel,
  onSetFramesSubtab,
  onTogglePreviewCosmetic,
  onTogglePreviewMessageFrame,
  onTogglePreviewNameStyle,
  onTogglePreviewUiTheme,
  onEquipCosmetic,
  onEquipMessageFrame,
  onEquipNameStyle,
  onEquipUiTheme,
  onBuySku,
}) => {
  const defaultMsgFrame = MESSAGE_FRAMES[0];

  const unlockedUiThemeList = normalizeUnlockedUiThemes(state.unlockedUiThemes);
  const previewUiThemeDef = previewUiThemeId ? getUiThemeDef(previewUiThemeId) : null;

  return (
    <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3 space-y-2.5">
      <div className="grid grid-cols-5 gap-1 p-1 rounded-xl bg-[#070a12] border border-slate-800/90">
        <button
          type="button"
          onClick={() => onSetFramesSubtab('profile')}
          className={`min-h-[38px] px-1 rounded-lg text-[10px] sm:text-xs font-bold flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1 transition whitespace-nowrap ${
            framesSubtab === 'profile'
              ? 'bg-amber-500/20 border border-amber-400/45 text-amber-100'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Sparkles className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
          <span>{isEn ? 'Frame' : 'Рамки'}</span>
        </button>
        <button
          type="button"
          onClick={() => onSetFramesSubtab('messages')}
          className={`min-h-[38px] px-1 rounded-lg text-[10px] sm:text-xs font-bold flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1 transition whitespace-nowrap ${
            framesSubtab === 'messages'
              ? 'bg-indigo-500/20 border border-indigo-400/45 text-indigo-100'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <MessageSquare className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
          <span>{isEn ? 'Chat' : 'Чат'}</span>
        </button>
        <button
          type="button"
          onClick={() => onSetFramesSubtab('names')}
          className={`min-h-[38px] px-1 rounded-lg text-[10px] sm:text-xs font-bold flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1 transition whitespace-nowrap ${
            framesSubtab === 'names'
              ? 'bg-fuchsia-500/20 border border-fuchsia-400/45 text-fuchsia-100'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Type className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
          <span>{isEn ? 'Names' : 'Ники'}</span>
        </button>
        <button
          type="button"
          onClick={() => onSetFramesSubtab('themes')}
          className={`min-h-[38px] px-1 rounded-lg text-[10px] sm:text-xs font-bold flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1 transition whitespace-nowrap ${
            framesSubtab === 'themes'
              ? 'bg-cyan-500/20 border border-cyan-400/45 text-cyan-100'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Palette className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
          <span>{isEn ? 'Themes' : 'Темы'}</span>
        </button>
        <button
          type="button"
          onClick={() => onSetFramesSubtab('stickers')}
          className={`min-h-[38px] px-1 rounded-lg text-[10px] sm:text-xs font-bold flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1 transition whitespace-nowrap ${
            framesSubtab === 'stickers'
              ? 'bg-emerald-500/20 border border-emerald-400/45 text-emerald-100'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Smile className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
          <span>{isEn ? 'Stickers' : 'Стикеры'}</span>
        </button>
      </div>

      <div className="flex items-center justify-between text-[11px] text-slate-400 px-0.5">
        <span>
          {framesSubtab === 'profile'
            ? isEn
              ? 'Profile Frames'
              : 'Рамки профиля'
            : framesSubtab === 'messages'
              ? isEn
                ? 'Chat Message Frames'
                : 'Рамки сообщений в чате'
              : framesSubtab === 'names'
                ? isEn
                  ? 'Nickname Colors & Shimmers'
                  : 'Цвета и переливы никнейма'
                : framesSubtab === 'themes'
                  ? isEn
                    ? 'Exclusive App Themes (Tap preview to try live)'
                    : 'Эксклюзивные темы приложения (нажми для примерки)'
                  : isEn
                    ? 'Chat Sticker Packs'
                    : 'Стикерпаки для чата'}
        </span>
        <span className="font-mono-num text-amber-300 font-bold">
          {framesSubtab === 'profile'
            ? `${ownedStarFramesCount}/${profileFrameSkus.length}`
            : framesSubtab === 'messages'
              ? `${ownedMessageFramesCount}/${messageFrameSkus.length}`
              : framesSubtab === 'names'
                ? `${ownedNameStylesCount}/${nameStyleSkus.length}`
                : framesSubtab === 'themes'
                  ? `${ownedUiThemesCount}/${uiThemeSkus.length}`
                  : `${ownedStickerPacksCount}/${stickerPackSkus.length}`}
        </span>
      </div>

      {framesSubtab === 'profile' ? (
        <>
          {tryOnPanel}
          <div className="grid grid-cols-2 gap-2">
            {profileFrameSkus.map((sku) => {
              const owned = Boolean(
                sku.cosmeticId && state.unlockedCosmetics.includes(sku.cosmeticId)
              );
              const equipped = Boolean(
                sku.cosmeticId && state.equippedCosmeticId === sku.cosmeticId
              );
              const previewing = Boolean(
                sku.cosmeticId && previewCosmeticId === sku.cosmeticId
              );
              const busy = busySkuId === sku.id;

              return (
                <div
                  key={sku.id}
                  className={`card-hover-lift rounded-2xl bg-[#070a12] border p-2 flex flex-col justify-between gap-1.5 transition ${
                    equipped
                      ? 'border-emerald-400/50'
                      : previewing
                        ? 'border-amber-400/65'
                        : 'border-slate-800/90 hover:border-slate-700/90'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => sku.cosmeticId && onTogglePreviewCosmetic(sku.cosmeticId)}
                    className="w-full flex flex-col items-center text-center gap-1.5 group"
                  >
                    <div className="w-full h-16 rounded-xl bg-gradient-to-br from-amber-500/12 via-slate-900/60 to-[#070b14] border border-amber-500/20 flex items-center justify-center">
                      <div
                        className={`w-12 h-12 rounded-xl bg-[#0c101b] border overflow-hidden flex items-center justify-center shrink-0 transition group-active:scale-95 ${
                          sku.previewRingClass || 'border-slate-700'
                        }`}
                      >
                        <AvatarDisplay
                          avatar={shownAvatar}
                          emojiClassName="text-2xl"
                          alt={playerName}
                        />
                      </div>
                    </div>
                    <div className="w-full min-w-0">
                      <div className="min-h-[30px] flex items-center justify-center font-extrabold text-xs text-white leading-snug line-clamp-2">
                        {isEn ? sku.enTitle : sku.ruTitle}
                      </div>
                      <div className="mt-0.5 pt-1 border-t border-slate-800/70 flex items-center justify-center text-[11px] font-mono-num">
                        <span className={sku.previewAccentClass || 'text-slate-400'}>
                          {isEn ? sku.enTag : sku.ruTag}
                        </span>
                      </div>
                    </div>
                  </button>

                  {owned && sku.cosmeticId ? (
                    <button
                      type="button"
                      disabled={equipped}
                      onClick={() => onEquipCosmetic(sku.cosmeticId!)}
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
        </>
      ) : framesSubtab === 'messages' ? (
        <>
          <div className={`rounded-xl border px-2.5 py-2 text-xs ${shownMessageFrame.selfBubbleClass}`}>
            <div className="flex items-center justify-between gap-2 text-[11px] mb-0.5">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className={`font-bold truncate ${shownMessageFrame.senderClass}`}>
                  {playerName}
                </span>
                {shownMessageFrame.badge && (
                  <span className="text-[11px] shrink-0">{shownMessageFrame.badge}</span>
                )}
              </div>
              {previewMessageFrameId ? (
                <button
                  type="button"
                  onClick={() => onTogglePreviewMessageFrame(previewMessageFrameId)}
                  className="text-amber-300 text-[11px] font-bold hover:text-amber-200 flex items-center gap-1 shrink-0"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>{isEn ? 'Reset' : 'Сброс'}</span>
                </button>
              ) : (
                <span className="text-[10px] text-slate-400 shrink-0">
                  {isEn ? shownMessageFrame.enTitle : shownMessageFrame.ruTitle}
                </span>
              )}
            </div>
            <div className="text-slate-100 text-[11px] truncate">
              {isEn ? 'BTC to the moon!' : 'BTC летит на туземун!'}
            </div>
          </div>

          {state.equippedMessageFrameId !== 'msg_default' && (
            <div className="rounded-xl bg-[#070a12] border border-slate-800/90 px-2.5 py-2 flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-300 truncate">
                {defaultMsgFrame.icon} {isEn ? defaultMsgFrame.enTitle : defaultMsgFrame.ruTitle}
              </span>
              <button
                type="button"
                onClick={() => onEquipMessageFrame('msg_default')}
                className="min-h-[30px] px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-[11px] font-bold shrink-0"
              >
                {isEn ? 'Use Classic' : 'Выбрать'}
              </button>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2">
            {messageFrameSkus.map((sku) => {
              const frameId = sku.messageFrameId!;
              const frameDef = getMessageFrameDef(frameId);
              const owned = state.unlockedMessageFrames.includes(frameId);
              const equipped = state.equippedMessageFrameId === frameId;
              const previewing = previewMessageFrameId === frameId;
              const busy = busySkuId === sku.id;

              return (
                <div
                  key={sku.id}
                  className={`card-hover-lift h-full rounded-2xl bg-[#070a12] border p-2 flex flex-col justify-between gap-1.5 transition ${
                    equipped
                      ? 'border-emerald-400/50'
                      : previewing
                        ? 'border-amber-400/65'
                        : 'border-slate-800/90 hover:border-slate-700/90'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onTogglePreviewMessageFrame(frameId)}
                    className="w-full flex-1 flex flex-col justify-between text-left gap-1.5 group"
                  >
                    <div className="min-h-[34px] flex items-start justify-between gap-1.5">
                      <span className="text-xs font-bold text-white leading-[1.3] line-clamp-2">
                        {isEn ? sku.enTitle : sku.ruTitle}
                      </span>
                    </div>
                    <div
                      className={`w-full rounded-lg border px-2 py-1.5 text-[11px] transition group-active:scale-[0.99] ${
                        sku.previewBubbleClass || frameDef.selfBubbleClass
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span
                          className={`font-bold truncate ${
                            sku.previewAccentClass || frameDef.senderClass
                          }`}
                        >
                          {frameDef.badge || sku.icon} {playerName}
                        </span>
                        <Eye className="w-3 h-3 text-slate-300/80 shrink-0" />
                      </div>
                    </div>
                  </button>

                  {owned ? (
                    <button
                      type="button"
                      disabled={equipped}
                      onClick={() => onEquipMessageFrame(frameId)}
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
                            ? 'Active'
                            : 'Активно'
                          : isEn
                            ? 'Equip'
                            : 'Выбрать'}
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
        </>
      ) : framesSubtab === 'names' ? (
        <>
          {tryOnPanel}

          {hasCustomNameStyle(state.equippedNameStyleId) && onEquipNameStyle && (
            <div className="flex items-center justify-between gap-2 rounded-xl bg-[#070a12] border border-slate-800/90 px-3 py-2">
              <span className="text-xs font-bold text-white">
                ⚪ {isEn ? 'Classic White' : 'Классический белый'}
              </span>
              <button
                type="button"
                onClick={() => onEquipNameStyle(DEFAULT_NAME_STYLE_ID)}
                className="min-h-[32px] px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold transition whitespace-nowrap"
              >
                {isEn ? 'Reset' : 'Сбросить'}
              </button>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2">
            {nameStyleSkus.map((sku) => {
              const styleId = sku.nameStyleId!;
              const styleDef = getNameStyleDef(styleId);
              const owned = unlockedNameStyleList.includes(styleId);
              const equipped = state.equippedNameStyleId === styleId;
              const previewing = previewNameStyleId === styleId;
              const busy = busySkuId === sku.id;

              return (
                <div
                  key={sku.id}
                  className={`card-hover-lift rounded-2xl bg-[#070a12] border p-2 flex flex-col justify-between gap-1.5 transition ${
                    equipped
                      ? 'border-emerald-400/50'
                      : previewing
                        ? 'border-fuchsia-400/65'
                        : 'border-slate-800/90 hover:border-slate-700/90'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onTogglePreviewNameStyle(styleId)}
                    className="w-full flex-1 flex flex-col justify-between text-left gap-1.5 group"
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span className={`text-[10px] font-bold ${RARITY_COLOR[styleDef.rarity]}`}>
                        {isEn ? styleDef.enTag : styleDef.ruTag}
                      </span>
                      <Eye className="w-3 h-3 text-slate-400 group-hover:text-white shrink-0" />
                    </div>
                    <div className="w-full rounded-lg bg-[#0c1120] border border-slate-800/90 px-2 py-2 text-center transition group-active:scale-[0.98]">
                      <span
                        className={`text-xs sm:text-[13px] font-extrabold truncate max-w-full ${styleDef.textClass}`}
                      >
                        {playerName}
                      </span>
                    </div>
                    <div className="text-[11px] font-bold text-slate-300 truncate">
                      {styleDef.icon} {isEn ? styleDef.enTitle : styleDef.ruTitle}
                    </div>
                  </button>

                  {owned ? (
                    <button
                      type="button"
                      disabled={equipped || !onEquipNameStyle}
                      onClick={() => onEquipNameStyle?.(styleId)}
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
                            ? 'Active'
                            : 'Активно'
                          : isEn
                            ? 'Equip'
                            : 'Выбрать'}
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
        </>
      ) : framesSubtab === 'themes' ? (
        <div className="space-y-2.5">
          {previewUiThemeDef && (
            <div className="rounded-xl bg-amber-500/14 border border-amber-400/50 px-3 py-2 flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold text-amber-100 truncate">
                {previewUiThemeDef.icon}{' '}
                {isEn
                  ? `Live preview: ${previewUiThemeDef.enTitle}`
                  : `Примерка: ${previewUiThemeDef.ruTitle}`}
              </span>
              <button
                type="button"
                onClick={() => onTogglePreviewUiTheme(previewUiThemeDef.id)}
                className="min-h-[30px] px-2.5 rounded-lg bg-amber-500/25 hover:bg-amber-500/35 border border-amber-400/50 text-amber-100 text-[11px] font-bold flex items-center gap-1 shrink-0"
              >
                <RotateCcw className="w-3 h-3" />
                <span>{isEn ? 'Reset' : 'Сброс'}</span>
              </button>
            </div>
          )}

          {state.equippedUiThemeId && state.equippedUiThemeId !== DEFAULT_UI_THEME_ID && onEquipUiTheme && (
            <div className="flex items-center justify-between gap-2 rounded-xl bg-[#070a12] border border-slate-800/90 px-3 py-2">
              <span className="text-xs font-bold text-slate-200 truncate">
                🌃 {isEn ? 'Midnight Terminal (Base)' : 'Ночной терминал (базовая)'}
              </span>
              <button
                type="button"
                onClick={() => onEquipUiTheme(DEFAULT_UI_THEME_ID)}
                className="min-h-[32px] px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold transition whitespace-nowrap"
              >
                {isEn ? 'Reset' : 'Сбросить'}
              </button>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2">
            {uiThemeSkus.map((sku) => {
              const themeId = sku.uiThemeId!;
              const themeDef = getUiThemeDef(themeId);
              const owned = unlockedUiThemeList.includes(themeId);
              const equipped = (state.equippedUiThemeId || DEFAULT_UI_THEME_ID) === themeId;
              const previewing = previewUiThemeId === themeId;
              const busy = busySkuId === sku.id;
              const [canvasHex, cardHex, accentHex, borderHex] = themeDef.swatches;

              return (
                <div
                  key={sku.id}
                  className={`card-hover-lift rounded-2xl bg-[#070a12] border p-2.5 flex flex-col justify-between gap-2 transition ${
                    equipped
                      ? 'border-emerald-400/55'
                      : previewing
                        ? 'border-cyan-400/70'
                        : 'border-slate-800/90 hover:border-slate-700/90'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onTogglePreviewUiTheme(themeId)}
                    className="w-full flex-1 flex flex-col justify-between text-left gap-1.5 group"
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span className={`text-[10px] font-bold ${RARITY_COLOR[themeDef.rarity]}`}>
                        {isEn ? themeDef.enTag : themeDef.ruTag}
                      </span>
                      <span className="inline-flex items-center gap-0.5 text-[10px] text-slate-400 group-hover:text-slate-100 shrink-0">
                        <Eye className="w-3 h-3" />
                        <span>{previewing ? (isEn ? 'Live' : 'Эфир') : (isEn ? 'Try' : 'Вид')}</span>
                      </span>
                    </div>

                    <div
                      data-theme-preview="1"
                      className="w-full h-16 rounded-xl p-2 flex flex-col justify-between border transition group-active:scale-[0.98]"
                      style={{ background: themeDef.previewBg, borderColor: borderHex }}
                    >
                      <div className="flex items-center gap-1">
                        <span className="w-2 h-2 rounded-full" style={{ backgroundColor: accentHex }} />
                        <span className="h-1.5 w-9 rounded-full bg-white/25" />
                      </div>
                      <div className="flex items-end justify-between gap-1.5">
                        <div
                          className="flex-1 h-5 rounded-md border px-1.5 flex items-center gap-1"
                          style={{ backgroundColor: cardHex, borderColor: borderHex }}
                        >
                          <span className="h-1 w-6 rounded-full" style={{ backgroundColor: accentHex }} />
                          <span className="h-1 w-4 rounded-full bg-white/20" />
                        </div>
                        <div
                          className="w-5 h-5 rounded-md border flex items-center justify-center text-[10px]"
                          style={{ backgroundColor: canvasHex, borderColor: borderHex }}
                        >
                          {themeDef.icon}
                        </div>
                      </div>
                    </div>

                    <div className="space-y-0.5">
                      <div className="text-xs font-extrabold text-white truncate">
                        {isEn ? themeDef.enTitle : themeDef.ruTitle}
                      </div>
                      <p className="text-[10px] text-slate-400 leading-snug line-clamp-2">
                        {isEn ? themeDef.enDesc : themeDef.ruDesc}
                      </p>
                    </div>
                  </button>

                  {owned ? (
                    <button
                      type="button"
                      disabled={equipped || !onEquipUiTheme}
                      onClick={() => onEquipUiTheme?.(themeId)}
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
                            ? 'Active'
                            : 'Активна'
                          : isEn
                            ? 'Apply'
                            : 'Применить'}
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
      ) : (
        <div className="space-y-2.5">
          {freeStickerPacks.map((pack) => (
            <div
              key={pack.id}
              className={`rounded-xl bg-[#070a12] border p-2.5 space-y-2 ${pack.borderClass}`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-extrabold text-white flex items-center gap-1.5 min-w-0">
                  <span>{pack.icon}</span>
                  <span className="truncate">{isEn ? pack.enTitle : pack.ruTitle}</span>
                </div>
                <span className="px-2 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-[10px] font-extrabold shrink-0 whitespace-nowrap flex items-center gap-1">
                  <Check className="w-3 h-3" />
                  <span>{isEn ? 'Free' : 'Открыт'}</span>
                </span>
              </div>
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
                {pack.stickers.map((stk) => {
                  const label = isEn ? stk.enLabel : stk.ruLabel;
                  return (
                    <div
                      key={stk.id}
                      title={label}
                      className="rounded-lg bg-[#0c1120] border border-slate-800/90 p-1.5 flex items-center justify-center"
                    >
                      <ChatStickerArt stickerId={stk.id} lang={state.lang} className="w-16 h-16" />
                    </div>
                  );
                })}
              </div>
            </div>
          ))}

          {stickerPackSkus.map((sku) => {
            const packId = sku.stickerPackId!;
            const pack = STICKER_PACK_MAP[packId];
            if (!pack) return null;
            const owned = hasUnlockedStickerPack(state.unlockedStickerPacks, packId);
            const busy = busySkuId === sku.id;

            return (
              <div
                key={sku.id}
                className={`rounded-xl bg-[#070a12] border p-2.5 space-y-2 transition ${
                  owned ? 'border-emerald-400/45' : pack.borderClass
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="text-sm leading-none shrink-0">{pack.icon}</span>
                    <span className="text-xs font-extrabold text-white truncate">
                      {isEn ? pack.enTitle : pack.ruTitle}
                    </span>
                  </div>

                  {owned ? (
                    <span className="min-h-[34px] px-2.5 rounded-lg bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-[11px] font-bold flex items-center gap-1 shrink-0 whitespace-nowrap">
                      <Check className="w-3.5 h-3.5" />
                      <span>{isEn ? 'Owned' : 'Открыт'}</span>
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onBuySku(sku)}
                      className="min-h-[36px] px-3 rounded-lg bg-emerald-500 hover:bg-emerald-400 active:scale-[0.98] border border-emerald-300/70 text-slate-950 text-xs font-extrabold font-mono-num transition shadow-[0_2px_10px_rgba(16,185,129,0.24)] disabled:opacity-50 shrink-0 whitespace-nowrap"
                    >
                      {busy ? (isEn ? 'Processing...' : 'Покупка...') : formatBuyButtonLabel(sku)}
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
                  {pack.stickers.map((stk) => {
                    const label = isEn ? stk.enLabel : stk.ruLabel;
                    return (
                      <div
                        key={stk.id}
                        title={label}
                        className="rounded-lg bg-[#0c1120] border border-slate-800/90 p-1.5 flex items-center justify-center"
                      >
                        <ChatStickerArt stickerId={stk.id} lang={state.lang} className="w-16 h-16" />
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
