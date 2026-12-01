import React, { useMemo, useState } from 'react';
import {
  Banknote,
  Check,
  Clock,
  Crown,
  Eye,
  MessageSquare,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Star,
  UserCircle2,
  Zap,
} from 'lucide-react';
import { MESSAGE_FRAMES } from '../data/gameData';
import type { AvatarRarity, DonateTab, GameState } from '../types/game';
import {
  DONATE_CATALOG,
  DONATE_CONFIG,
  getBoostRemainingMs,
  getDailyCashPacksUsed,
  getPremiumAvatar,
  hasVipActive,
  PREMIUM_AVATARS,
  type DonateSkuDef,
} from '../core/donate';
import {
  formatDurationHhMmSs,
  formatUsd,
  getCosmeticDef,
  getMessageFrameDef,
  getPlayerSyndicateInfo,
  hasClan,
} from '../utils/gameEngine';
import { AvatarDisplay } from './AvatarDisplay';

interface DonatePanelProps {
  state: GameState;
  playerName: string;
  nowMs: number;
  busySkuId: string | null;
  onBuySku: (sku: DonateSkuDef) => void;
  onEquipCosmetic: (cosmeticId: string) => void;
  onEquipMessageFrame: (frameId: string) => void;
  onEquipAvatar: (avatarId: string) => void;
}

type AvatarFilter = 'all' | 'portraits' | 'emblems' | 'legendary';

const RARITY_COLOR: Record<AvatarRarity, string> = {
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

export const DonatePanel: React.FC<DonatePanelProps> = ({
  state,
  playerName,
  nowMs,
  busySkuId,
  onBuySku,
  onEquipCosmetic,
  onEquipMessageFrame,
  onEquipAvatar,
}) => {
  const [tab, setTab] = useState<DonateTab>('avatars');
  const [framesSubtab, setFramesSubtab] = useState<'profile' | 'messages'>('profile');
  const [avatarFilter, setAvatarFilter] = useState<AvatarFilter>('all');
  const [previewAvatarId, setPreviewAvatarId] = useState<string | null>(null);
  const [previewCosmeticId, setPreviewCosmeticId] = useState<string | null>(null);
  const [previewMessageFrameId, setPreviewMessageFrameId] = useState<string | null>(null);

  const isEn = state.lang === 'en';
  const syndicate = getPlayerSyndicateInfo(state);
  const inClan = hasClan(state);

  const avatarSkus = useMemo(
    () => DONATE_CATALOG.filter((item) => item.category === 'avatars'),
    []
  );
  const profileFrameSkus = useMemo(
    () => DONATE_CATALOG.filter((item) => item.category === 'cosmetics' && Boolean(item.cosmeticId)),
    []
  );
  const messageFrameSkus = useMemo(
    () => DONATE_CATALOG.filter((item) => item.category === 'cosmetics' && Boolean(item.messageFrameId)),
    []
  );
  const boostSkus = useMemo(
    () => DONATE_CATALOG.filter((item) => item.category === 'boosts'),
    []
  );
  const cashSkus = useMemo(
    () => DONATE_CATALOG.filter((item) => item.category === 'cash'),
    []
  );

  const filteredAvatarSkus = useMemo(() => {
    return avatarSkus.filter((sku) => {
      const def = sku.avatarId ? getPremiumAvatar(sku.avatarId) : null;
      if (!def) return false;
      if (avatarFilter === 'portraits') return Boolean(def.imageUrl);
      if (avatarFilter === 'emblems') return !def.imageUrl;
      if (avatarFilter === 'legendary') return def.rarity === 'legend' || def.rarity === 'mythic';
      return true;
    });
  }, [avatarSkus, avatarFilter]);

  const dailyCashUsed = getDailyCashPacksUsed(state.donate, nowMs);
  const dailyCashLeft = Math.max(0, DONATE_CONFIG.maxCashPacksPerUtcDay - dailyCashUsed);

  const shownAvatar = previewAvatarId ?? state.avatar;
  const shownCosmetic = getCosmeticDef(previewCosmeticId ?? state.equippedCosmeticId);
  const previewAvatarDef = previewAvatarId ? getPremiumAvatar(previewAvatarId) : null;
  const isTryingOn = Boolean(previewAvatarId || previewCosmeticId);

  const ownedAvatarCount = state.unlockedAvatars.length;
  const ownedStarFramesCount = profileFrameSkus.filter(
    (sku) => sku.cosmeticId && state.unlockedCosmetics.includes(sku.cosmeticId)
  ).length;
  const ownedMessageFramesCount = messageFrameSkus.filter(
    (sku) => sku.messageFrameId && state.unlockedMessageFrames.includes(sku.messageFrameId)
  ).length;
  const shownMessageFrame = getMessageFrameDef(previewMessageFrameId ?? state.equippedMessageFrameId);
  const defaultMsgFrame = MESSAGE_FRAMES[0];

  const tabs: Array<{ id: DonateTab; label: string; icon: React.ReactNode }> = [
    {
      id: 'avatars',
      label: isEn ? 'Avatars' : 'Аватарки',
      icon: <UserCircle2 className="w-3.5 h-3.5 shrink-0" />,
    },
    {
      id: 'cosmetics',
      label: isEn ? 'Frames' : 'Рамки',
      icon: <Sparkles className="w-3.5 h-3.5 shrink-0" />,
    },
    {
      id: 'boosts',
      label: isEn ? 'Boosts' : 'Бусты',
      icon: <Zap className="w-3.5 h-3.5 shrink-0" />,
    },
    {
      id: 'cash',
      label: isEn ? 'Cash' : 'Кэш',
      icon: <Banknote className="w-3.5 h-3.5 shrink-0" />,
    },
  ];

  const filterOptions: Array<{ id: AvatarFilter; label: string }> = [
    { id: 'all', label: isEn ? `All (${avatarSkus.length})` : `Все (${avatarSkus.length})` },
    { id: 'portraits', label: isEn ? 'Art Portraits' : 'Арт-портреты' },
    { id: 'emblems', label: isEn ? 'Emblems' : 'Эмблемы' },
    { id: 'legendary', label: isEn ? 'Legend+' : 'Легенда+' },
  ];

  const activeBoostEntries = boostSkus
    .map((sku) => ({
      sku,
      remMs: sku.boostId ? getBoostRemainingMs(state.donate, sku.boostId, nowMs) : 0,
    }))
    .filter((entry) => entry.remMs > 0);

  return (
    <div className="screen-enter space-y-3">
      {/* Live Profile Try-On & Telegram Stars Header */}
      <div className="rounded-2xl bg-[#0c101b] border border-amber-400/35 p-4 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-white flex items-center gap-1.5">
              <Star className="w-4 h-4 text-amber-300 shrink-0 fill-amber-300/25" />
              <span>{isEn ? 'Telegram Stars Store' : 'Магазин Telegram Stars'}</span>
            </h2>
            <p className="text-xs text-slate-400 mt-1 leading-relaxed">
              {isEn
                ? 'Collector avatars, exclusive profile frames, comfort boosts, and cash packs.'
                : 'Коллекционные аватарки, эксклюзивные рамки профиля, мягкие бусты и наборы кэша.'}
            </p>
          </div>
          <div className="text-right font-mono-num shrink-0">
            <div className="text-[11px] text-slate-400">{isEn ? 'Currency' : 'Оплата'}</div>
            <div className="text-sm font-extrabold text-amber-300 whitespace-nowrap">⭐ Stars</div>
          </div>
        </div>

        {/* Live Profile Try-On Strip */}
        <div className="rounded-xl bg-[#070a12] border border-slate-800/90 p-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-14 h-14 rounded-2xl bg-slate-900 border overflow-hidden shrink-0 flex items-center justify-center ${shownCosmetic.ringClass}`}
            >
              <AvatarDisplay
                avatar={shownAvatar}
                emojiClassName="text-3xl"
                alt={playerName}
              />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="text-sm font-extrabold text-white truncate">{playerName}</span>
                {hasVipActive(state, nowMs) && (
                  <span className="text-xs font-bold text-amber-300 shrink-0">★</span>
                )}
                {inClan && syndicate.tag && (
                  <span
                    className={`text-xs font-extrabold font-mono-num shrink-0 ${shownCosmetic.accentTextClass}`}
                  >
                    [{syndicate.tag}]
                  </span>
                )}
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5 truncate">
                {isTryingOn ? (
                  <span className="text-amber-300 font-semibold">
                    {isEn ? 'Try-on:' : 'Примерка:'}{' '}
                    {previewAvatarDef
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
                    <span className="mx-1.5 text-slate-600" aria-hidden="true">·</span>
                    <span className="font-mono-num">
                      {isEn ? 'Avatars' : 'Аватарок'} {ownedAvatarCount}/{PREMIUM_AVATARS.length}
                    </span>
                  </span>
                )}
              </div>
              <div className="text-[10px] text-slate-500 mt-0.5">
                {isEn
                  ? 'Tap any avatar or frame below to preview it live'
                  : 'Нажми на аватарку или рамку ниже для живой примерки'}
              </div>
            </div>
          </div>

          {isTryingOn && (
            <button
              type="button"
              onClick={() => {
                setPreviewAvatarId(null);
                setPreviewCosmeticId(null);
              }}
              className="min-h-[36px] px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-bold flex items-center gap-1 shrink-0 transition whitespace-nowrap"
            >
              <RotateCcw className="w-3 h-3" />
              <span>{isEn ? 'Reset' : 'Сброс'}</span>
            </button>
          )}
        </div>

        <div className="pt-2 border-t border-slate-800/80 flex items-center gap-2 text-[11px] text-slate-300">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          <span className="leading-snug">
            {isEn
              ? 'All purchases verify server-side via Telegram Stars and persist across profile resets.'
              : 'Все покупки подтверждаются сервером через Telegram Stars и сохраняются навсегда.'}
          </span>
        </div>
      </div>

      {/* 4-Tab Segmented Switcher: Аватарки · Рамки · Бусты · Кэш */}
      <div
        data-tour="donate-tabs"
        className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-1.5 grid grid-cols-4 gap-1"
      >
        {tabs.map((item) => {
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`min-h-[44px] px-1.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1 transition whitespace-nowrap ${
                active
                  ? 'bg-amber-500/20 border border-amber-400/45 text-amber-200'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {item.icon}
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: EXCLUSIVE AVATARS */}
      {tab === 'avatars' && (
        <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3.5 sm:p-4 space-y-3">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-bold text-sm text-white flex items-center gap-1.5">
              <Crown className="w-4 h-4 text-amber-300 shrink-0" />
              <span>{isEn ? 'Collector Avatars' : 'Коллекционные аватарки'}</span>
            </span>
            <span className="text-slate-400 font-mono-num whitespace-nowrap">
              {ownedAvatarCount}/{PREMIUM_AVATARS.length}
            </span>
          </div>

          {/* Interactive category filter buttons */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
            {filterOptions.map((opt) => {
              const active = avatarFilter === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setAvatarFilter(opt.id)}
                  className={`min-h-[36px] px-3 rounded-xl text-xs font-bold shrink-0 transition whitespace-nowrap border ${
                    active
                      ? 'bg-amber-500/20 border-amber-400/45 text-amber-100'
                      : 'bg-[#070a12] border-slate-800/90 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          {/* Avatars Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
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
                  className={`rounded-xl bg-[#070a12] border p-2.5 flex flex-col justify-between gap-2.5 transition ${
                    equipped
                      ? 'border-emerald-400/60'
                      : previewing
                        ? 'border-amber-400/70'
                        : owned
                          ? 'border-slate-700'
                          : 'border-slate-800/90'
                  }`}
                >
                  <div className="space-y-2">
                    {/* Clickable portrait preview */}
                    <button
                      type="button"
                      onClick={() =>
                        setPreviewAvatarId((cur) => (cur === avatarId ? null : avatarId))
                      }
                      aria-label={
                        isEn
                          ? `Preview ${def.enTitle}`
                          : `Примерить ${def.ruTitle}`
                      }
                      className={`group relative w-full aspect-square rounded-xl border overflow-hidden flex items-center justify-center transition active:scale-[0.98] ${rarityBorder}`}
                    >
                      <AvatarDisplay
                        avatar={avatarId}
                        emojiClassName="text-4xl"
                        alt={isEn ? def.enTitle : def.ruTitle}
                      />
                      <span
                        className={`absolute bottom-1.5 right-1.5 w-7 h-7 rounded-lg bg-slate-950/80 border border-slate-700/80 flex items-center justify-center transition ${
                          previewing
                            ? 'text-amber-300 border-amber-400/60'
                            : 'text-slate-300 opacity-85 group-hover:opacity-100'
                        }`}
                      >
                        <Eye className="w-3.5 h-3.5" />
                      </span>
                    </button>

                    <div className="space-y-0.5 min-w-0">
                      <div className="text-xs font-bold text-white truncate">
                        {isEn ? def.enTitle : def.ruTitle}
                      </div>
                      <div className="flex items-center justify-between gap-1 text-[11px] font-mono-num">
                        <span className={`font-semibold truncate ${rarityColor}`}>
                          {isEn ? sku.enTag : sku.ruTag}
                          {def.imageUrl ? (isEn ? ' · Art' : ' · Арт') : ''}
                        </span>
                        <span className="font-extrabold text-amber-300 shrink-0 whitespace-nowrap">
                          {sku.stars} ⭐
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400 leading-snug line-clamp-2 pt-0.5">
                        {isEn ? def.enDesc : def.ruDesc}
                      </p>
                    </div>
                  </div>

                  {owned ? (
                    <button
                      type="button"
                      disabled={equipped}
                      onClick={() => {
                        setPreviewAvatarId(null);
                        onEquipAvatar(avatarId);
                      }}
                      className={`w-full min-h-[40px] rounded-xl text-xs font-bold flex items-center justify-center gap-1 transition whitespace-nowrap ${
                        equipped
                          ? 'bg-emerald-500/20 border border-emerald-500/40 text-emerald-300'
                          : 'bg-slate-800 hover:bg-slate-700 text-white'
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
                      className="w-full min-h-[40px] rounded-xl bg-amber-500/20 hover:bg-amber-500/30 active:scale-[0.99] border border-amber-400/45 text-amber-100 text-xs font-extrabold font-mono-num transition disabled:opacity-50 whitespace-nowrap"
                    >
                      {busy
                        ? isEn
                          ? 'Opening...'
                          : 'Оплата...'
                        : `${sku.stars} ⭐`}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 2: EXCLUSIVE FRAMES (Profile & Chat Messages) */}
      {tab === 'cosmetics' && (
        <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-4 space-y-3">
          {/* Subtab Switcher */}
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#070a12] border border-slate-800/90">
            <button
              type="button"
              onClick={() => setFramesSubtab('profile')}
              className={`min-h-[38px] px-2.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition ${
                framesSubtab === 'profile'
                  ? 'bg-amber-500/20 border border-amber-400/45 text-amber-100'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">
                {isEn ? 'Profile Frames' : 'Рамки профиля'} ({ownedStarFramesCount}/{profileFrameSkus.length})
              </span>
            </button>
            <button
              type="button"
              onClick={() => setFramesSubtab('messages')}
              className={`min-h-[38px] px-2.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition ${
                framesSubtab === 'messages'
                  ? 'bg-indigo-500/20 border border-indigo-400/45 text-indigo-100'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">
                {isEn ? 'Chat Frames' : 'Рамки чата'} ({ownedMessageFramesCount}/{messageFrameSkus.length})
              </span>
            </button>
          </div>

          {framesSubtab === 'profile' ? (
            <>
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-bold text-sm text-white">
                  {isEn ? 'Exclusive Profile Frames' : 'Эксклюзивные рамки профиля'}
                </span>
                <span className="text-slate-400 font-mono-num whitespace-nowrap">
                  {ownedStarFramesCount}/{profileFrameSkus.length}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
                      className={`rounded-xl bg-[#070a12] border p-3.5 flex flex-col justify-between gap-3 transition ${
                        equipped
                          ? 'border-emerald-400/50'
                          : previewing
                            ? 'border-amber-400/65'
                            : 'border-slate-800/90'
                      }`}
                    >
                      <div className="space-y-2.5">
                        {/* Live Avatar Frame Preview (tap to try on) */}
                        <button
                          type="button"
                          onClick={() => {
                            if (!sku.cosmeticId) return;
                            setPreviewCosmeticId((cur) =>
                              cur === sku.cosmeticId ? null : sku.cosmeticId!
                            );
                          }}
                          className="w-full flex items-center gap-3 text-left group"
                        >
                          <div
                            className={`w-12 h-12 rounded-xl bg-slate-900 border overflow-hidden flex items-center justify-center shrink-0 transition group-active:scale-95 ${
                              sku.previewRingClass || 'border-slate-700'
                            }`}
                          >
                            <AvatarDisplay
                              avatar={shownAvatar}
                              emojiClassName="text-2xl"
                              alt={playerName}
                            />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-bold text-white truncate">
                                {isEn ? sku.enTitle : sku.ruTitle}
                              </span>
                              <span className="text-xs font-extrabold font-mono-num text-amber-300 shrink-0 whitespace-nowrap">
                                {sku.stars} ⭐
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5 text-[11px] text-slate-400 mt-0.5 truncate">
                              <span
                                className={`font-semibold truncate ${sku.previewAccentClass || 'text-slate-300'}`}
                              >
                                {playerName}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="shrink-0">{isEn ? sku.enTag : sku.ruTag}</span>
                            </div>
                          </div>
                        </button>

                        <p className="text-xs text-slate-400 leading-relaxed">
                          {isEn ? sku.enDesc : sku.ruDesc}
                        </p>
                      </div>

                      {owned && sku.cosmeticId ? (
                        <button
                          type="button"
                          disabled={equipped}
                          onClick={() => {
                            setPreviewCosmeticId(null);
                            onEquipCosmetic(sku.cosmeticId!);
                          }}
                          className={`w-full min-h-[44px] rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition whitespace-nowrap ${
                            equipped
                              ? 'bg-emerald-500/20 border border-emerald-500/40 text-emerald-300'
                              : 'bg-slate-800 hover:bg-slate-700 text-white'
                          }`}
                        >
                          {equipped && <Check className="w-3.5 h-3.5" />}
                          <span>
                            {equipped
                              ? isEn
                                ? 'Equipped'
                                : 'Надето'
                              : isEn
                                ? 'Equip Frame'
                                : 'Надеть рамку'}
                          </span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => onBuySku(sku)}
                          className="w-full min-h-[44px] rounded-xl bg-amber-500/20 hover:bg-amber-500/30 active:scale-[0.99] border border-amber-400/45 text-amber-100 text-xs font-extrabold font-mono-num transition disabled:opacity-50 whitespace-nowrap"
                        >
                          {busy
                            ? isEn
                              ? 'Opening Telegram...'
                              : 'Открываем оплату...'
                            : isEn
                              ? `Unlock · ${sku.stars} ⭐`
                              : `Купить · ${sku.stars} ⭐`}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          ) : (
            <>
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-bold text-sm text-white">
                  {isEn ? 'Custom Chat Message Frames' : 'Кастомные рамки сообщений'}
                </span>
                <span className="text-slate-400 font-mono-num whitespace-nowrap">
                  {ownedMessageFramesCount}/{messageFrameSkus.length}
                </span>
              </div>

              {/* Live Chat Bubble Preview */}
              <div className="rounded-xl bg-[#070a12] border border-slate-800/90 p-3 space-y-2">
                <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
                  <span>
                    {previewMessageFrameId
                      ? isEn
                        ? `Preview: ${shownMessageFrame.enTitle}`
                        : `Примерка: ${shownMessageFrame.ruTitle}`
                      : isEn
                        ? `Active in chat: ${shownMessageFrame.enTitle}`
                        : `Активно в чате: ${shownMessageFrame.ruTitle}`}
                  </span>
                  {previewMessageFrameId && (
                    <button
                      type="button"
                      onClick={() => setPreviewMessageFrameId(null)}
                      className="text-amber-300 font-bold hover:text-amber-200 flex items-center gap-1"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>{isEn ? 'Reset' : 'Сброс'}</span>
                    </button>
                  )}
                </div>
                <div className={`rounded-xl border p-2.5 text-xs ${shownMessageFrame.selfBubbleClass}`}>
                  <div className="flex items-center justify-between gap-2 text-[11px] mb-1">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="w-5 h-5 rounded-md bg-slate-900 border border-slate-800 overflow-hidden inline-flex items-center justify-center shrink-0">
                        <AvatarDisplay avatar={shownAvatar} emojiClassName="text-xs" alt={playerName} />
                      </span>
                      <span className={`font-bold truncate ${shownMessageFrame.senderClass}`}>
                        {playerName}
                      </span>
                      {shownMessageFrame.badge && (
                        <span className="text-[11px] shrink-0">{shownMessageFrame.badge}</span>
                      )}
                    </div>
                    <span className="text-[10px] font-mono-num text-slate-400 shrink-0">12:42</span>
                  </div>
                  <div className="text-slate-100">
                    {isEn
                      ? 'BTC breaking out — see you at the top of the leaderboard!'
                      : 'BTC летит на туземун — встречаемся в топе рейтинга!'}
                  </div>
                </div>
              </div>

              {/* Free Default Bubble Option */}
              <div className="rounded-xl bg-[#070a12] border border-slate-800/90 p-3 flex items-center justify-between gap-2.5">
                <div className="min-w-0">
                  <div className="text-xs font-bold text-white truncate">
                    {defaultMsgFrame.icon} {isEn ? defaultMsgFrame.enTitle : defaultMsgFrame.ruTitle}
                  </div>
                  <div className="text-[11px] text-slate-400 truncate">
                    {isEn ? defaultMsgFrame.enDesc : defaultMsgFrame.ruDesc}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={state.equippedMessageFrameId === 'msg_default'}
                  onClick={() => {
                    setPreviewMessageFrameId(null);
                    onEquipMessageFrame('msg_default');
                  }}
                  className={`min-h-[36px] px-3 rounded-xl text-xs font-bold shrink-0 whitespace-nowrap transition ${
                    state.equippedMessageFrameId === 'msg_default'
                      ? 'bg-emerald-500/20 border border-emerald-500/40 text-emerald-300'
                      : 'bg-slate-800 hover:bg-slate-700 text-white'
                  }`}
                >
                  {state.equippedMessageFrameId === 'msg_default'
                    ? isEn
                      ? 'Active'
                      : 'Активно'
                    : isEn
                      ? 'Use Classic'
                      : 'Выбрать'}
                </button>
              </div>

              {/* Premium Message Frame Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
                      className={`rounded-xl bg-[#070a12] border p-3.5 flex flex-col justify-between gap-3 transition ${
                        equipped
                          ? 'border-emerald-400/50'
                          : previewing
                            ? 'border-amber-400/65'
                            : 'border-slate-800/90'
                      }`}
                    >
                      <div className="space-y-2.5">
                        <button
                          type="button"
                          onClick={() =>
                            setPreviewMessageFrameId((cur) => (cur === frameId ? null : frameId))
                          }
                          className="w-full text-left space-y-2 group"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-white truncate">
                              {sku.icon} {isEn ? sku.enTitle : sku.ruTitle}
                            </span>
                            <span className="text-xs font-extrabold font-mono-num text-amber-300 shrink-0 whitespace-nowrap">
                              {sku.stars} ⭐
                            </span>
                          </div>
                          <div
                            className={`rounded-xl border px-2.5 py-2 text-[11px] transition group-active:scale-[0.99] ${
                              sku.previewBubbleClass || frameDef.selfBubbleClass
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1.5 mb-0.5">
                              <span
                                className={`font-bold truncate ${
                                  sku.previewAccentClass || frameDef.senderClass
                                }`}
                              >
                                {playerName} {frameDef.badge || ''}
                              </span>
                              <Eye className="w-3 h-3 text-slate-300/80 shrink-0" />
                            </div>
                            <div className="text-slate-200 truncate">
                              {isEn ? 'Tap to try on in chat' : 'Нажми для примерки стиля'}
                            </div>
                          </div>
                        </button>

                        <p className="text-xs text-slate-400 leading-relaxed">
                          {isEn ? sku.enDesc : sku.ruDesc}
                        </p>
                      </div>

                      {owned ? (
                        <button
                          type="button"
                          disabled={equipped}
                          onClick={() => {
                            setPreviewMessageFrameId(null);
                            onEquipMessageFrame(frameId);
                          }}
                          className={`w-full min-h-[44px] rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition whitespace-nowrap ${
                            equipped
                              ? 'bg-emerald-500/20 border border-emerald-500/40 text-emerald-300'
                              : 'bg-slate-800 hover:bg-slate-700 text-white'
                          }`}
                        >
                          {equipped && <Check className="w-3.5 h-3.5" />}
                          <span>
                            {equipped
                              ? isEn
                                ? 'Equipped'
                                : 'Надето'
                              : isEn
                                ? 'Equip Style'
                                : 'Применить'}
                          </span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => onBuySku(sku)}
                          className="w-full min-h-[44px] rounded-xl bg-amber-500/20 hover:bg-amber-500/30 active:scale-[0.99] border border-amber-400/45 text-amber-100 text-xs font-extrabold font-mono-num transition disabled:opacity-50 whitespace-nowrap"
                        >
                          {busy
                            ? isEn
                              ? 'Opening Telegram...'
                              : 'Открываем оплату...'
                            : isEn
                              ? `Unlock · ${sku.stars} ⭐`
                              : `Купить · ${sku.stars} ⭐`}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}

      {/* TAB 3: SOFT BOOSTS */}
      {tab === 'boosts' && (
        <div className="space-y-3">
          {activeBoostEntries.length > 0 && (
            <div className="rounded-2xl bg-[#0c101b] border border-emerald-500/35 p-3.5 space-y-2">
              <div className="text-xs font-bold text-emerald-300">
                {isEn ? 'Active Boosts' : 'Активные бусты'}
              </div>
              <div className="space-y-1.5">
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
            </div>
          )}

          <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-bold text-sm text-white">
                {isEn ? 'Comfort Boosts' : 'Мягкие бусты'}
              </span>
              <span className="text-slate-400 font-mono-num whitespace-nowrap">
                {isEn ? '24h · 7d' : '24ч · 7д'}
              </span>
            </div>

            <div className="space-y-2.5">
              {boostSkus.map((sku) => {
                const remMs = sku.boostId
                  ? getBoostRemainingMs(state.donate, sku.boostId, nowMs)
                  : 0;
                const active = remMs > 0;
                const busy = busySkuId === sku.id;

                return (
                  <div
                    key={sku.id}
                    className={`rounded-xl bg-[#070a12] border p-3.5 space-y-3 ${
                      active ? 'border-emerald-500/45' : 'border-slate-800/90'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-center text-xl shrink-0">
                          {sku.icon}
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-white truncate">
                            {isEn ? sku.enTitle : sku.ruTitle}
                          </div>
                          <div className="text-[11px] text-slate-400 mt-0.5 flex items-center gap-1.5 font-mono-num">
                            <span>{isEn ? sku.enTag : sku.ruTag}</span>
                            {active && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-emerald-300 font-semibold">
                                  {isEn ? 'Left' : 'Осталось'}{' '}
                                  {formatDurationHhMmSs(remMs, state.lang)}
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                      <span className="text-xs font-extrabold font-mono-num text-amber-300 shrink-0 whitespace-nowrap">
                        {sku.stars} ⭐
                      </span>
                    </div>

                    <p className="text-xs text-slate-400 leading-relaxed">
                      {isEn ? sku.enDesc : sku.ruDesc}
                    </p>

                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onBuySku(sku)}
                      className="w-full min-h-[44px] rounded-xl bg-amber-500/20 hover:bg-amber-500/30 active:scale-[0.99] border border-amber-400/45 text-amber-100 text-xs font-extrabold font-mono-num transition disabled:opacity-50 whitespace-nowrap"
                    >
                      {busy
                        ? isEn
                          ? 'Opening Telegram...'
                          : 'Открываем оплату...'
                        : active
                          ? isEn
                            ? `Extend · ${sku.stars} ⭐`
                            : `Продлить · ${sku.stars} ⭐`
                          : isEn
                            ? `Activate · ${sku.stars} ⭐`
                            : `Активировать · ${sku.stars} ⭐`}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: CASH PACKS */}
      {tab === 'cash' && (
        <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-bold text-sm text-white">
              {isEn ? 'Cash Packs' : 'Наборы кэша'}
            </span>
            <span className="font-mono-num text-slate-300 whitespace-nowrap">
              {isEn ? 'Daily limit:' : 'Лимит/день:'}{' '}
              <strong className={dailyCashLeft > 0 ? 'text-emerald-300' : 'text-rose-400'}>
                {dailyCashUsed}/{DONATE_CONFIG.maxCashPacksPerUtcDay}
              </strong>
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {cashSkus.map((sku) => {
              const busy = busySkuId === sku.id;
              const capReached = dailyCashLeft <= 0;

              return (
                <div
                  key={sku.id}
                  className="rounded-xl bg-[#070a12] border border-slate-800/90 p-3.5 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-white truncate">
                        {sku.icon} {isEn ? sku.enTitle : sku.ruTitle}
                      </span>
                      <span className="text-xs font-extrabold font-mono-num text-amber-300 shrink-0 whitespace-nowrap">
                        {sku.stars} ⭐
                      </span>
                    </div>

                    <div className="flex items-baseline gap-2 font-mono-num">
                      <span className="text-lg font-extrabold text-emerald-400">
                        +{formatUsd(sku.cashAmount ?? 0, 0)}
                      </span>
                      {sku.bonusPct && (
                        <span className="text-[11px] font-bold text-amber-300">
                          · +{sku.bonusPct}% {isEn ? 'bonus' : 'бонус'}
                        </span>
                      )}
                    </div>

                    <p className="text-xs text-slate-400 leading-relaxed">
                      {isEn ? sku.enDesc : sku.ruDesc}
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={busy || capReached}
                    onClick={() => onBuySku(sku)}
                    className="w-full min-h-[44px] rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 active:scale-[0.99] border border-emerald-400/45 text-emerald-100 text-xs font-extrabold font-mono-num transition disabled:opacity-45 whitespace-nowrap"
                  >
                    {capReached
                      ? isEn
                        ? 'Daily limit reached'
                        : 'Лимит на сегодня исчерпан'
                      : busy
                        ? isEn
                          ? 'Opening Telegram...'
                          : 'Открываем оплату...'
                        : isEn
                          ? `Buy · ${sku.stars} ⭐`
                          : `Купить · ${sku.stars} ⭐`}
                  </button>
                </div>
              );
            })}
          </div>

          <p className="text-[11px] text-slate-400 leading-relaxed pt-1">
            {isEn
              ? `Fair-play rule: max ${DONATE_CONFIG.maxCashPacksPerUtcDay} cash packs per UTC day so seasonal rankings stay competitive.`
              : `Честный баланс: не более ${DONATE_CONFIG.maxCashPacksPerUtcDay} наборов кэша в сутки (UTC), чтобы рейтинг сезона оставался честным.`}
          </p>
        </div>
      )}
    </div>
  );
};
