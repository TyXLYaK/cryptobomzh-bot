import React, { useEffect, useMemo, useState } from 'react';
import {
  Banknote,
  Check,
  Clock,
  Eye,
  FileText,
  MessageSquare,
  RotateCcw,
  Smile,
  Sparkles,
  Type,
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
import { getSkuRubPrice, getSkuTgStarsPrice } from '../core/promosAndAds';
import {
  hasUnlockedStickerPack,
  STICKER_PACK_MAP,
  STICKER_PACKS,
} from '../core/stickers';
import {
  DEFAULT_NAME_STYLE_ID,
  getNameStyleClass,
  getNameStyleDef,
  hasCustomNameStyle,
} from '../core/nameStyles';
import { isRewardedAdsEnabled, type StoreChannel } from '../utils/ads';
import { openExternalUrl } from '../utils/appUpdate';
import type { PendingRubPayment } from '../hooks/useBillingActions';
import {
  formatDurationHhMmSs,
  formatUsd,
  getCosmeticDef,
  getMessageFrameDef,
  getPlayerSyndicateInfo,
  hasClan,
} from '../utils/gameEngine';
import { AvatarDisplay } from './AvatarDisplay';
import { ChatStickerArt } from './ChatStickerArt';
import { getDonateBoostChips } from '../utils/statChips';
import { StarHudIcon } from './HudIcons';
import { getClockMs, useClockMs } from '../utils/clockStore';
import { StarsPromoBar } from './donate/StarsPromoBar';

interface DonatePanelProps {
  state: GameState;
  playerName: string;
  nowMs?: number;
  busySkuId: string | null;
  storeChannel: StoreChannel;
  starsBalance: number;
  dailyAdsUsed: number;
  dailyAdsLimit: number;
  adCooldownSec: number;
  adCountdownSec: number;
  adBusy: boolean;
  promoBusy: boolean;
  rubPaymentsEnabled: boolean;
  pendingRubPayment?: PendingRubPayment | null;
  checkingPendingPayment?: boolean;
  sessionReady?: boolean;
  communityUrl?: string;
  onRequestAuth?: () => void;
  onOpenCommunity?: () => void;
  onWatchRewardedAd: () => void;
  onOpenTopUp?: (forSku?: DonateSkuDef | null) => void;
  onRecheckPendingPayment?: () => void;
  onDismissPendingPayment?: () => void;
  onRedeemPromo: (code: string) => Promise<boolean>;
  onBuySku: (sku: DonateSkuDef) => void;
  onEquipCosmetic: (cosmeticId: string) => void;
  onEquipMessageFrame: (frameId: string) => void;
  onEquipNameStyle?: (styleId: string) => void;
  onEquipAvatar: (avatarId: string) => void;
  openSectionReq?: { tab: DonateTab; framesSubtab?: 'profile' | 'messages' | 'names' | 'stickers'; seq: number } | null;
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

const DonatePanelInner: React.FC<DonatePanelProps> = ({
  state,
  playerName,
  nowMs: propNowMs,
  busySkuId,
  storeChannel,
  starsBalance,
  dailyAdsUsed,
  dailyAdsLimit,
  adCooldownSec,
  adCountdownSec,
  adBusy,
  promoBusy,
  rubPaymentsEnabled,
  pendingRubPayment = null,
  checkingPendingPayment = false,
  sessionReady = true,
  communityUrl = '',
  onRequestAuth,
  onOpenCommunity,
  onWatchRewardedAd,
  onOpenTopUp,
  onRecheckPendingPayment,
  onDismissPendingPayment,
  onRedeemPromo,
  onBuySku,
  onEquipCosmetic,
  onEquipMessageFrame,
  onEquipNameStyle,
  onEquipAvatar,
  openSectionReq = null,
}) => {
  const hasLiveTimer = hasAnyActiveDonateTimer(state, propNowMs ?? getClockMs());
  const clockNowMs = useClockMs(hasLiveTimer ? 1000 : 30_000, propNowMs === undefined);
  const nowMs = propNowMs ?? clockNowMs;
  const [tab, setTab] = useState<DonateTab>('boosts');
  const [framesSubtab, setFramesSubtab] = useState<'profile' | 'messages' | 'names' | 'stickers'>('profile');
  const [avatarFilter, setAvatarFilter] = useState<AvatarFilter>('all');
  const [previewAvatarId, setPreviewAvatarId] = useState<string | null>(null);
  const [previewCosmeticId, setPreviewCosmeticId] = useState<string | null>(null);
  const [previewMessageFrameId, setPreviewMessageFrameId] = useState<string | null>(null);
  const [previewNameStyleId, setPreviewNameStyleId] = useState<string | null>(null);

  useEffect(() => {
    if (!openSectionReq) return;
    setTab(openSectionReq.tab);
    if (openSectionReq.framesSubtab) {
      setFramesSubtab(openSectionReq.framesSubtab);
    }
  }, [openSectionReq]);

  const isEn = state.lang === 'en';
  const isGooglePlay = storeChannel === 'google_play';
  const isTelegram = storeChannel === 'telegram';
  const canUseRubCheckout = !isGooglePlay && !isTelegram && rubPaymentsEnabled;
  const formatBuyButtonLabel = (sku: DonateSkuDef, extend = false) => {
    const prefix = extend ? (isEn ? 'Extend | ' : 'Продлить | ') : '';
    if (starsBalance >= sku.stars) {
      return `${prefix}${sku.stars} ⭐`;
    }
    if (isTelegram) {
      return `${prefix}${getSkuTgStarsPrice(sku.stars)} ⭐ TG`;
    }
    if (canUseRubCheckout) {
      return `${prefix}${getSkuRubPrice(sku.stars)} ₽`;
    }
    return `${prefix}${sku.stars} ⭐`;
  };
  const showRewardedAds = isRewardedAdsEnabled(storeChannel);
  const adsRemaining = Math.max(0, dailyAdsLimit - dailyAdsUsed);
  const adButtonDisabled = adBusy || adsRemaining <= 0 || adCooldownSec > 0;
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
  const nameStyleSkus = useMemo(
    () => DONATE_CATALOG.filter((item) => item.category === 'cosmetics' && Boolean(item.nameStyleId)),
    []
  );
  const stickerPackSkus = useMemo(
    () => DONATE_CATALOG.filter((item) => item.category === 'cosmetics' && Boolean(item.stickerPackId)),
    []
  );
  const freeStickerPacks = useMemo(
    () => STICKER_PACKS.filter((p) => !p.donateOnly),
    []
  );
  const starterPackSku = useMemo(
    () => DONATE_CATALOG.find((item) => Boolean(item.starterBundle)) || null,
    []
  );
  const boostSkus = useMemo(
    () => DONATE_CATALOG.filter((item) => item.category === 'boosts' && !item.starterBundle),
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
  const shownNameStyle = getNameStyleDef(previewNameStyleId ?? state.equippedNameStyleId);
  const previewAvatarDef = previewAvatarId ? getPremiumAvatar(previewAvatarId) : null;
  const isTryingOn = Boolean(previewAvatarId || previewCosmeticId || previewNameStyleId);

  const ownedAvatarCount = state.unlockedAvatars.length;
  const ownedStarFramesCount = profileFrameSkus.filter(
    (sku) => sku.cosmeticId && state.unlockedCosmetics.includes(sku.cosmeticId)
  ).length;
  const ownedMessageFramesCount = messageFrameSkus.filter(
    (sku) => sku.messageFrameId && state.unlockedMessageFrames.includes(sku.messageFrameId)
  ).length;
  const unlockedNameStyleList = state.unlockedNameStyles || [DEFAULT_NAME_STYLE_ID];
  const ownedNameStylesCount = nameStyleSkus.filter(
    (sku) => sku.nameStyleId && unlockedNameStyleList.includes(sku.nameStyleId)
  ).length;
  const ownedStickerPacksCount = stickerPackSkus.filter(
    (sku) => sku.stickerPackId && hasUnlockedStickerPack(state.unlockedStickerPacks, sku.stickerPackId)
  ).length;
  const shownMessageFrame = getMessageFrameDef(previewMessageFrameId ?? state.equippedMessageFrameId);
  const defaultMsgFrame = MESSAGE_FRAMES[0];

  const tabs: Array<{ id: DonateTab; label: string; icon: React.ReactNode }> = [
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
    {
      id: 'avatars',
      label: isEn ? 'Avatars' : 'Аватарки',
      icon: <UserCircle2 className="w-3.5 h-3.5 shrink-0" />,
    },
    {
      id: 'cosmetics',
      label: isEn ? 'Style' : 'Стиль',
      icon: <Sparkles className="w-3.5 h-3.5 shrink-0" />,
    },
  ];

  const filterOptions: Array<{ id: AvatarFilter; label: string }> = [
    { id: 'all', label: isEn ? `All (${avatarSkus.length})` : `Все (${avatarSkus.length})` },
    { id: 'portraits', label: isEn ? 'Art' : 'Арт' },
    { id: 'emblems', label: isEn ? 'Emblems' : 'Эмблемы' },
    { id: 'legendary', label: isEn ? 'Legend+' : 'Легенда+' },
  ];

  const activeBoostEntries = boostSkus
    .map((sku) => ({
      sku,
      remMs: sku.boostId ? getBoostRemainingMs(state.donate, sku.boostId, nowMs) : 0,
    }))
    .filter((entry) => entry.remMs > 0);

  const renderTryOnPanel = () => (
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
            {inClan && syndicate.tag && (
              <span className={`text-[11px] font-extrabold font-mono-num shrink-0 ${shownCosmetic.accentTextClass}`}>
                [{syndicate.tag}]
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
          onClick={() => {
            setPreviewAvatarId(null);
            setPreviewCosmeticId(null);
            setPreviewNameStyleId(null);
          }}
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

  return (
    <div className="screen-enter space-y-2.5">
      {/* Compact Top Bar: Title + Promo/TG Shortcuts + Rewarded Video & TopUp */}
      <StarsPromoBar
        isEn={isEn}
        isGooglePlay={isGooglePlay}
        sessionReady={sessionReady}
        starsBalance={starsBalance}
        communityUrl={communityUrl}
        showRewardedAds={showRewardedAds}
        dailyAdsUsed={dailyAdsUsed}
        dailyAdsLimit={dailyAdsLimit}
        adCooldownSec={adCooldownSec}
        adCountdownSec={adCountdownSec}
        adBusy={adBusy}
        adButtonDisabled={adButtonDisabled}
        adsRemaining={adsRemaining}
        promoBusy={promoBusy}
        pendingRubPayment={pendingRubPayment}
        checkingPendingPayment={checkingPendingPayment}
        onRequestAuth={onRequestAuth}
        onOpenCommunity={onOpenCommunity}
        onWatchRewardedAd={onWatchRewardedAd}
        onOpenTopUp={onOpenTopUp}
        onRecheckPendingPayment={onRecheckPendingPayment}
        onDismissPendingPayment={onDismissPendingPayment}
        onRedeemPromo={onRedeemPromo}
      />

      {/* One-Time Starter Pack Bundle (Featured until claimed) */}
      {starterPackSku && !state.donate.starterPackClaimed && (
        <div className="rounded-2xl bg-[linear-gradient(135deg,rgba(245,158,11,0.16)_0%,rgba(12,16,27,0.98)_58%,rgba(16,185,129,0.12)_100%)] border border-amber-400/45 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-base leading-none" aria-hidden="true">{starterPackSku.icon}</span>
              <span className="text-xs sm:text-sm font-extrabold text-amber-100">
                {isEn ? starterPackSku.enTitle : starterPackSku.ruTitle}
              </span>
              <span className="text-[10.5px] font-bold text-amber-300/90">
                | {isEn ? starterPackSku.enTag : starterPackSku.ruTag}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-mono-num font-bold">
              <span className="text-emerald-300">+$1,000</span>
              <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
              <span className="text-amber-200">{isEn ? '24h VIP' : '24ч VIP'}</span>
              <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
              <span className="text-sky-200 inline-flex items-center gap-0.5">
                <Zap className="w-3 h-3 shrink-0" />
                <span>{isEn ? '24h' : '24ч'}</span>
              </span>
            </div>
          </div>

          <button
            type="button"
            disabled={busySkuId === starterPackSku.id}
            onClick={() => onBuySku(starterPackSku)}
            className="min-h-[40px] px-4 rounded-xl bg-amber-400 hover:bg-amber-300 active:scale-[0.98] text-slate-950 text-xs font-extrabold font-mono-num shrink-0 transition disabled:opacity-50 whitespace-nowrap"
          >
            {busySkuId === starterPackSku.id
              ? isEn
                ? 'Processing...'
                : 'Покупка...'
              : formatBuyButtonLabel(starterPackSku)}
          </button>
        </div>
      )}

      {/* 4-Tab Underline Switcher */}
      <div
        data-tour="donate-tabs"
        className="grid grid-cols-4 border-b border-slate-800/90 bg-[#0c101b] rounded-t-xl"
      >
        {tabs.map((item) => {
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`relative min-h-[44px] sm:min-h-[40px] px-1.5 py-1 rounded-t-xl text-[11px] sm:text-xs font-extrabold flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 transition leading-tight text-center ${
                active
                  ? 'text-white bg-white/[0.055] after:absolute after:inset-x-2 after:bottom-0 after:h-[2.5px] after:rounded-full after:bg-amber-400'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <span className={active ? 'text-amber-400' : ''}>{item.icon}</span>
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: EXCLUSIVE AVATARS */}
      {tab === 'avatars' && (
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

          {/* Live Try-On right above Avatar items */}
          {renderTryOnPanel()}

          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-[#070a12] ring-1 ring-slate-800/80 overflow-x-auto no-scrollbar">
              {filterOptions.map((opt) => {
                const active = avatarFilter === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setAvatarFilter(opt.id)}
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
                      onClick={() =>
                        setPreviewAvatarId((cur) => (cur === avatarId ? null : avatarId))
                      }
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
                      onClick={() => {
                        setPreviewAvatarId(null);
                        onEquipAvatar(avatarId);
                      }}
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
                      className="w-full min-h-[40px] px-2.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 active:scale-[0.97] border border-amber-400/45 text-amber-100 text-xs font-black font-mono-num transition disabled:opacity-50 whitespace-nowrap"
                    >
                      {busy ? (isEn ? 'Processing...' : 'Покупка...') : formatBuyButtonLabel(sku)}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 2: EXCLUSIVE STYLE (Profile Frames, Chat Bubbles, Nicknames & Sticker Packs) */}
      {tab === 'cosmetics' && (
        <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3 space-y-2.5">
          <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-[#070a12] border border-slate-800/90">
            <button
              type="button"
              onClick={() => setFramesSubtab('profile')}
              className={`min-h-[38px] px-1 rounded-lg text-[10.5px] sm:text-xs font-bold flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1 transition whitespace-nowrap ${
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
              onClick={() => setFramesSubtab('messages')}
              className={`min-h-[38px] px-1 rounded-lg text-[10.5px] sm:text-xs font-bold flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1 transition whitespace-nowrap ${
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
              onClick={() => setFramesSubtab('names')}
              className={`min-h-[38px] px-1 rounded-lg text-[10.5px] sm:text-xs font-bold flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1 transition whitespace-nowrap ${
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
              onClick={() => setFramesSubtab('stickers')}
              className={`min-h-[38px] px-1 rounded-lg text-[10.5px] sm:text-xs font-bold flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1 transition whitespace-nowrap ${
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
                    : `${ownedStickerPacksCount}/${stickerPackSkus.length}`}
            </span>
          </div>

          {framesSubtab === 'profile' ? (
            <>
              {/* Live Try-On right above Profile Frame items */}
              {renderTryOnPanel()}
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
                      onClick={() => {
                        if (!sku.cosmeticId) return;
                        setPreviewCosmeticId((cur) =>
                          cur === sku.cosmeticId ? null : sku.cosmeticId!
                        );
                      }}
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
                        onClick={() => {
                          setPreviewCosmeticId(null);
                          onEquipCosmetic(sku.cosmeticId!);
                        }}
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
                        className="w-full min-h-[40px] px-2.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 active:scale-[0.97] border border-amber-400/45 text-amber-100 text-xs font-black font-mono-num transition disabled:opacity-50 whitespace-nowrap"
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
              {/* Compact Live Chat Bubble Preview */}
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
                      onClick={() => setPreviewMessageFrameId(null)}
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

              {/* Classic Bubble Reset Row */}
              {state.equippedMessageFrameId !== 'msg_default' && (
                <div className="rounded-xl bg-[#070a12] border border-slate-800/90 px-2.5 py-2 flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-300 truncate">
                    {defaultMsgFrame.icon} {isEn ? defaultMsgFrame.enTitle : defaultMsgFrame.ruTitle}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setPreviewMessageFrameId(null);
                      onEquipMessageFrame('msg_default');
                    }}
                    className="min-h-[30px] px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-[11px] font-bold shrink-0"
                  >
                    {isEn ? 'Use Classic' : 'Выбрать'}
                  </button>
                </div>
              )}

              {/* Premium Message Frame Grid */}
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
                        onClick={() =>
                          setPreviewMessageFrameId((cur) => (cur === frameId ? null : frameId))
                        }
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
                          onClick={() => {
                            setPreviewMessageFrameId(null);
                            onEquipMessageFrame(frameId);
                          }}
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
                          className="w-full min-h-[40px] px-2.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 active:scale-[0.97] border border-amber-400/45 text-amber-100 text-xs font-black font-mono-num transition disabled:opacity-50 whitespace-nowrap"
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
              {renderTryOnPanel()}

              {hasCustomNameStyle(state.equippedNameStyleId) && onEquipNameStyle && (
                <div className="flex items-center justify-between gap-2 rounded-xl bg-[#070a12] border border-slate-800/90 px-3 py-2">
                  <span className="text-xs font-bold text-white">
                    ⚪ {isEn ? 'Classic White' : 'Классический белый'}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setPreviewNameStyleId(null);
                      onEquipNameStyle(DEFAULT_NAME_STYLE_ID);
                    }}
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
                        onClick={() =>
                          setPreviewNameStyleId((cur) => (cur === styleId ? null : styleId))
                        }
                        className="w-full flex-1 flex flex-col justify-between text-left gap-1.5 group"
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <span className={`text-[10px] font-bold ${RARITY_COLOR[styleDef.rarity]}`}>
                            {isEn ? styleDef.enTag : styleDef.ruTag}
                          </span>
                          <Eye className="w-3 h-3 text-slate-400 group-hover:text-white shrink-0" />
                        </div>
                        <div className="w-full rounded-lg bg-[#0c1120] border border-slate-800/90 px-2 py-2 text-center transition group-active:scale-[0.98]">
                          <span className={`text-xs sm:text-[13px] font-extrabold truncate max-w-full ${styleDef.textClass}`}>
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
                          onClick={() => {
                            setPreviewNameStyleId(null);
                            onEquipNameStyle?.(styleId);
                          }}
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
                          className="w-full min-h-[40px] px-2.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 active:scale-[0.97] border border-amber-400/45 text-amber-100 text-xs font-black font-mono-num transition disabled:opacity-50 whitespace-nowrap"
                        >
                          {busy ? (isEn ? 'Processing...' : 'Покупка...') : formatBuyButtonLabel(sku)}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          ) : (
            <div className="space-y-2.5">
              {/* Free Sticker Packs (icons only) */}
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

              {/* Premium Sticker Packs (icons only) */}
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
                          className="min-h-[36px] px-3 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 active:scale-[0.98] border border-amber-400/45 text-amber-100 text-xs font-extrabold font-mono-num transition disabled:opacity-50 shrink-0 whitespace-nowrap"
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
      )}

      {/* TAB 3: INTEGER BOOSTS */}
      {tab === 'boosts' && (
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
                <span className="w-7 h-7 rounded-lg bg-[#070a12] border border-amber-400/35 text-amber-300 flex items-center justify-center shrink-0">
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
                const remMs = sku.boostId
                  ? getBoostRemainingMs(state.donate, sku.boostId, nowMs)
                  : 0;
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
                            ? 'bg-gradient-to-br from-emerald-500/14 via-emerald-950/25 to-[#070b14] border-emerald-400/30'
                            : 'bg-gradient-to-br from-amber-500/12 via-amber-950/24 to-[#070b14] border-amber-500/20'
                        }`}
                      >
                        <span className="text-3xl leading-none drop-shadow-[0_3px_6px_rgba(0,0,0,0.5)]" aria-hidden="true">
                          {sku.icon}
                        </span>
                        <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded-md bg-slate-950/80 border border-slate-700/80 text-[10px] font-mono-num font-bold text-amber-200">
                          {isEn ? sku.enTag : sku.ruTag}
                        </span>
                      </div>

                      <div className="min-h-[30px] flex items-center justify-center text-center font-extrabold text-xs text-white leading-snug line-clamp-2">
                        {isEn ? sku.enTitle : sku.ruTitle}
                      </div>

                      <div className="pt-1 border-t border-slate-800/70 flex flex-wrap items-center justify-center gap-x-1.5 gap-y-0.5 text-[10.5px] font-mono-num font-bold">
                        {(sku.boostId ? getDonateBoostChips(sku.boostId, state.lang) : []).map((chip, idx) => (
                          <React.Fragment key={chip.text}>
                            {idx > 0 && <span className="text-slate-600 font-semibold select-none" aria-hidden="true">|</span>}
                            <span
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
                          </React.Fragment>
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
                      className="w-full min-h-[40px] px-2.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 active:scale-[0.97] border border-amber-400/45 text-amber-100 text-xs font-black font-mono-num transition disabled:opacity-50 whitespace-nowrap"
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
      )}

      {/* TAB 4: CASH PACKS */}
      {tab === 'cash' && (
        <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3 sm:p-3.5 space-y-2.5">
          <div className="-mx-3 sm:-mx-3.5 -mt-3 sm:-mt-3.5 px-3 sm:px-3.5 py-2.5 bg-[linear-gradient(135deg,rgba(16,185,129,0.12)_0%,rgba(12,16,27,0.98)_68%)] border-b border-slate-800/90 rounded-t-2xl flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-7 h-7 rounded-lg bg-[#070a12] border border-emerald-400/35 text-emerald-300 flex items-center justify-center shrink-0">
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
                    <div className="relative h-14 rounded-xl overflow-hidden bg-gradient-to-br from-emerald-500/12 via-emerald-950/28 to-[#070b14] border border-emerald-500/20 flex items-center justify-center">
                      <span className="text-3xl leading-none drop-shadow-[0_3px_6px_rgba(0,0,0,0.5)]" aria-hidden="true">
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
                    className="w-full min-h-[40px] px-2.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 active:scale-[0.97] border border-emerald-400/45 text-emerald-100 text-xs font-black font-mono-num transition disabled:opacity-45 whitespace-nowrap"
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
      )}

      {!isGooglePlay && (
        <div className="pt-1 flex items-center justify-center">
          <button
            type="button"
            onClick={() => void openExternalUrl('https://cryptohobo.ru/offer.html')}
            className="text-[11px] text-slate-400 hover:text-emerald-300 underline-offset-2 hover:underline inline-flex items-center gap-1 transition"
          >
            <FileText className="w-3 h-3" />
            <span>{isEn ? 'Public Offer & Digital Goods Terms' : 'Публичная оферта и условия покупок'}</span>
          </button>
        </div>
      )}
    </div>
  );
};

function hasAnyActiveDonateTimer(state: GameState, nowMs: number): boolean {
  if (hasVipActive(state, nowMs)) return true;
  const boosts = state.donate?.activeBoosts;
  if (!boosts) return false;
  for (const exp of Object.values(boosts)) {
    if (Number(exp) > nowMs) return true;
  }
  return false;
}

export const DonatePanel = React.memo(DonatePanelInner, (prev, next) => {
  if (
    prev.playerName !== next.playerName ||
    prev.busySkuId !== next.busySkuId ||
    prev.storeChannel !== next.storeChannel ||
    prev.starsBalance !== next.starsBalance ||
    prev.dailyAdsUsed !== next.dailyAdsUsed ||
    prev.dailyAdsLimit !== next.dailyAdsLimit ||
    prev.adCooldownSec !== next.adCooldownSec ||
    prev.adCountdownSec !== next.adCountdownSec ||
    prev.adBusy !== next.adBusy ||
    prev.promoBusy !== next.promoBusy ||
    prev.rubPaymentsEnabled !== next.rubPaymentsEnabled ||
    prev.pendingRubPayment !== next.pendingRubPayment ||
    prev.checkingPendingPayment !== next.checkingPendingPayment ||
    prev.sessionReady !== next.sessionReady ||
    prev.communityUrl !== next.communityUrl ||
    prev.openSectionReq !== next.openSectionReq
  ) {
    return false;
  }
  const a = prev.state;
  const b = next.state;
  if (
    a.lang !== b.lang ||
    a.donate !== b.donate ||
    a.avatar !== b.avatar ||
    a.equippedCosmeticId !== b.equippedCosmeticId ||
    a.equippedMessageFrameId !== b.equippedMessageFrameId ||
    a.equippedNameStyleId !== b.equippedNameStyleId ||
    a.unlockedAvatars !== b.unlockedAvatars ||
    a.unlockedCosmetics !== b.unlockedCosmetics ||
    a.unlockedMessageFrames !== b.unlockedMessageFrames ||
    a.unlockedNameStyles !== b.unlockedNameStyles ||
    a.unlockedStickerPacks !== b.unlockedStickerPacks ||
    a.customSyndicate !== b.customSyndicate ||
    a.syndicateId !== b.syndicateId
  ) {
    return false;
  }
  if (
    prev.nowMs !== next.nowMs &&
    (hasAnyActiveDonateTimer(a, prev.nowMs ?? getClockMs()) || hasAnyActiveDonateTimer(b, next.nowMs ?? getClockMs()))
  ) {
    return false;
  }
  return true;
});
