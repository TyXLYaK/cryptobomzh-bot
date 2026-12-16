import React, { useMemo, useState } from 'react';
import {
  Banknote,
  Check,
  Clock,
  Eye,
  FileText,
  Gift,
  LogIn,
  MessageSquare,
  PlayCircle,
  RefreshCw,
  RotateCcw,
  Send,
  Sparkles,
  Ticket,
  UserCircle2,
  X,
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
import { AD_REWARD_CONFIG, getSkuRubPrice, getSkuTgStarsPrice } from '../core/promosAndAds';
import { isRewardedAdsEnabled, type StoreChannel } from '../utils/ads';
import { openExternalUrl } from '../utils/appUpdate';
import type { PendingYooKassaPayment } from '../hooks/useBillingActions';
import {
  formatDurationHhMmSs,
  formatUsd,
  getCosmeticDef,
  getMessageFrameDef,
  getPlayerSyndicateInfo,
  hasClan,
} from '../utils/gameEngine';
import { AvatarDisplay } from './AvatarDisplay';
import { getDonateBoostChips, STAT_CHIP_CLASS } from '../utils/statChips';
import { EnergyIcon, StarHudIcon } from './HudIcons';

interface DonatePanelProps {
  state: GameState;
  playerName: string;
  nowMs: number;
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
  pendingYookassaPayment?: PendingYooKassaPayment | null;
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
  storeChannel,
  starsBalance,
  dailyAdsUsed,
  dailyAdsLimit,
  adCooldownSec,
  adCountdownSec,
  adBusy,
  promoBusy,
  rubPaymentsEnabled,
  pendingYookassaPayment = null,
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
  onEquipAvatar,
}) => {
  const [tab, setTab] = useState<DonateTab>('avatars');
  const [framesSubtab, setFramesSubtab] = useState<'profile' | 'messages'>('profile');
  const [avatarFilter, setAvatarFilter] = useState<AvatarFilter>('all');
  const [previewAvatarId, setPreviewAvatarId] = useState<string | null>(null);
  const [previewCosmeticId, setPreviewCosmeticId] = useState<string | null>(null);
  const [previewMessageFrameId, setPreviewMessageFrameId] = useState<string | null>(null);
  const [promoInput, setPromoInput] = useState('');
  const [promoOpen, setPromoOpen] = useState(false);

  const isEn = state.lang === 'en';
  const isGooglePlay = storeChannel === 'google_play';
  const isTelegram = storeChannel === 'telegram';
  const canUseRubCheckout = !isGooglePlay && !isTelegram && rubPaymentsEnabled;
  const formatBuyButtonLabel = (sku: DonateSkuDef, extend = false) => {
    const prefix = extend ? (isEn ? 'Extend · ' : 'Продлить · ') : '';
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
      icon: <EnergyIcon className="w-3.5 h-3.5 shrink-0" />,
    },
    {
      id: 'cash',
      label: isEn ? 'Cash' : 'Кэш',
      icon: <Banknote className="w-3.5 h-3.5 shrink-0" />,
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
    <div className="rounded-xl bg-[#070a12] border border-amber-400/35 px-2.5 py-2 flex items-center justify-between gap-2.5">
      <div className="flex items-center gap-2.5 min-w-0">
        <div
          className={`w-11 h-11 rounded-xl bg-slate-900 border overflow-hidden shrink-0 flex items-center justify-center ${shownCosmetic.ringClass}`}
        >
          <AvatarDisplay avatar={shownAvatar} emojiClassName="text-2xl" alt={playerName} />
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-1 min-w-0">
            <span className="text-xs font-extrabold text-white truncate">{playerName}</span>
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
      <div className="rounded-2xl bg-[#0c101b] border border-amber-400/30 p-2.5 sm:p-3 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <StarHudIcon className="w-4 h-4 shrink-0" />
            <h2 className="text-sm font-extrabold text-white tracking-tight truncate">
              {isEn ? 'Premium' : 'Премиум'}
            </h2>
            <span className="px-2 py-0.5 rounded-lg bg-amber-500/15 border border-amber-400/35 text-xs font-extrabold font-mono-num text-amber-300 inline-flex items-center gap-1 shrink-0 whitespace-nowrap">
              <span>{starsBalance}</span>
              <StarHudIcon className="w-3.5 h-3.5 shrink-0" />
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setPromoOpen((v) => !v)}
              aria-expanded={promoOpen}
              className={`h-8 px-2 rounded-lg border text-[11px] font-bold flex items-center gap-1 transition whitespace-nowrap ${
                promoOpen
                  ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                  : 'bg-[#070a12] border-slate-800 text-slate-300 hover:text-white'
              }`}
            >
              <Ticket className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              <span>{isEn ? 'Promo' : 'Промо'}</span>
            </button>

            {communityUrl && onOpenCommunity && (
              <button
                type="button"
                onClick={onOpenCommunity}
                title={isEn ? 'Official Telegram' : 'Telegram-канал'}
                className="h-8 px-2 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/35 text-sky-200 font-bold text-[11px] flex items-center gap-1 shrink-0 transition whitespace-nowrap"
              >
                <Send className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                <span>TG</span>
              </button>
            )}
          </div>
        </div>

        {!sessionReady && onRequestAuth && (
          <div className="rounded-xl bg-amber-500/10 border border-amber-400/30 px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px]">
            <span className="text-amber-100 truncate">
              {isEn ? 'Sign in for ⭐ & promos' : 'Войди для ⭐ и промо'}
            </span>
            <button
              type="button"
              onClick={onRequestAuth}
              className="min-h-[30px] px-2.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-[11px] flex items-center gap-1 shrink-0 transition"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>{isEn ? 'Sign In' : 'Войти'}</span>
            </button>
          </div>
        )}

        {/* Slim Rewarded Video (APK/Web) + Buy Stars Row */}
        {(showRewardedAds || (!isGooglePlay && onOpenTopUp)) && (
          <div className="rounded-xl bg-[#070a12] border border-amber-400/25 px-2.5 py-2 flex items-center justify-between gap-2 flex-wrap">
            {showRewardedAds && (
              <div className="flex items-center gap-2 text-xs font-mono-num font-extrabold min-w-0">
                <span className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-400/30 text-[9.5px] font-sans font-extrabold uppercase tracking-wide text-amber-200 shrink-0">
                  {isEn ? 'Free' : 'Бонус'}
                </span>
                <span className="text-slate-400 font-bold">
                  {dailyAdsUsed}/{dailyAdsLimit}
                </span>
                <span className="inline-flex items-center gap-0.5 text-amber-300 whitespace-nowrap">
                  <span>+{AD_REWARD_CONFIG.rewardStars}</span>
                  <StarHudIcon className="w-3.5 h-3.5 shrink-0" />
                </span>
                <span className="inline-flex items-center gap-0.5 text-emerald-300 whitespace-nowrap">
                  <span>+{AD_REWARD_CONFIG.rewardFocus}</span>
                  <EnergyIcon className="w-3.5 h-3.5 shrink-0" />
                </span>
              </div>
            )}

            <div className={`${showRewardedAds ? 'w-full sm:w-auto' : 'w-full'} flex items-center gap-1.5 shrink-0`}>
              {showRewardedAds && (
                <button
                  type="button"
                  disabled={adButtonDisabled}
                  onClick={onWatchRewardedAd}
                  className="flex-1 sm:flex-none min-h-[36px] px-2.5 rounded-lg bg-amber-500/25 hover:bg-amber-500/35 border border-amber-400/55 text-amber-100 text-xs font-extrabold flex items-center justify-center gap-1 shrink-0 transition disabled:opacity-45 whitespace-nowrap active:scale-95"
                >
                  {adCountdownSec > 0 ? (
                    <span className="font-mono-num">{adCountdownSec}s...</span>
                  ) : adBusy ? (
                    <span>...</span>
                  ) : adsRemaining <= 0 ? (
                    <span className="font-mono-num">
                      {dailyAdsLimit}/{dailyAdsLimit}
                    </span>
                  ) : adCooldownSec > 0 ? (
                    <span className="font-mono-num">{adCooldownSec}s</span>
                  ) : (
                    <>
                      <PlayCircle className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                      <span>{isEn ? 'Video' : 'Видео'}</span>
                    </>
                  )}
                </button>
              )}

              {!isGooglePlay && onOpenTopUp && (
                <button
                  type="button"
                  onClick={() => onOpenTopUp(null)}
                  className="flex-1 sm:flex-none min-h-[36px] px-2.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/55 text-emerald-100 text-xs font-extrabold flex items-center justify-center gap-1 shrink-0 transition whitespace-nowrap active:scale-95"
                >
                  <Sparkles className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                  <span>{isEn ? 'Buy Stars' : 'Купить звёзды'}</span>
                </button>
              )}
            </div>
          </div>
        )}

        {pendingYookassaPayment && onRecheckPendingPayment && (
          <div className="rounded-xl bg-emerald-500/10 border border-emerald-400/40 px-2.5 py-2 flex items-center justify-between gap-2 text-xs">
            <div className="min-w-0">
              <div className="font-extrabold text-emerald-200 truncate">
                {isEn
                  ? `Checking payment: ${pendingYookassaPayment.skuTitleEn}`
                  : `Ожидаем оплату: ${pendingYookassaPayment.skuTitleRu}`}
              </div>
              <div className="text-[10.5px] text-emerald-100/80 truncate">
                {isEn
                  ? 'Paid in YooKassa? Tap Check to credit immediately.'
                  : 'Уже оплатили в ЮKassa? Нажмите «Проверить».'}
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                disabled={checkingPendingPayment}
                onClick={onRecheckPendingPayment}
                className="min-h-[32px] px-2.5 rounded-lg bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-extrabold text-[11px] flex items-center gap-1 transition disabled:opacity-60 whitespace-nowrap"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${checkingPendingPayment ? 'animate-spin' : ''}`} />
                <span>{isEn ? 'Check' : 'Проверить'}</span>
              </button>
              {onDismissPendingPayment && (
                <button
                  type="button"
                  onClick={onDismissPendingPayment}
                  aria-label={isEn ? 'Dismiss' : 'Скрыть'}
                  className="w-7 h-8 rounded-lg bg-slate-900/80 text-slate-400 hover:text-white flex items-center justify-center"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        )}

        {/* Collapsible Promo Code Input */}
        {promoOpen && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const cleaned = promoInput.trim();
              if (!cleaned || promoBusy) return;
              const ok = await onRedeemPromo(cleaned);
              if (ok) {
                setPromoInput('');
                setPromoOpen(false);
              }
            }}
            className="flex items-center gap-1.5"
          >
            <div className="relative flex-1 min-w-0">
              <Ticket className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={promoInput}
                onChange={(e) => setPromoInput(e.target.value.toUpperCase().slice(0, 24))}
                placeholder={isEn ? 'Promo code...' : 'Промокод...'}
                className="w-full min-h-[36px] pl-8 pr-2.5 rounded-lg bg-[#070a12] border border-slate-800 text-xs text-white font-mono-num uppercase placeholder:normal-case placeholder:text-slate-500 focus:outline-none focus:border-amber-400/60"
              />
            </div>
            <button
              type="submit"
              disabled={promoBusy || !promoInput.trim()}
              className="min-h-[36px] px-3 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white text-xs font-bold flex items-center gap-1 shrink-0 transition disabled:opacity-45 whitespace-nowrap"
            >
              <Gift className="w-3.5 h-3.5 text-amber-300" />
              <span>{promoBusy ? '...' : 'OK'}</span>
            </button>
          </form>
        )}
      </div>

      {/* One-Time Starter Pack Bundle (Featured until claimed) */}
      {starterPackSku && !state.donate.starterPackClaimed && (
        <div className="rounded-2xl bg-gradient-to-r from-amber-950/65 via-[#0c101b] to-emerald-950/55 border border-amber-400/50 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shadow-[0_8px_24px_rgba(245,158,11,0.12)]">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-base leading-none" aria-hidden="true">{starterPackSku.icon}</span>
              <span className="text-xs sm:text-sm font-extrabold text-amber-100">
                {isEn ? starterPackSku.enTitle : starterPackSku.ruTitle}
              </span>
              <span className="px-1.5 py-0.5 rounded bg-amber-400/20 border border-amber-400/45 text-[9.5px] font-extrabold uppercase tracking-wide text-amber-200">
                {isEn ? starterPackSku.enTag : starterPackSku.ruTag}
              </span>
            </div>
            <p className="text-[11px] text-slate-300 leading-snug">
              {isEn ? starterPackSku.enDesc : starterPackSku.ruDesc}
            </p>
            <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] font-mono-num font-bold">
              <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-400/40 text-emerald-300">
                +$1,000
              </span>
              <span className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-400/40 text-amber-200">
                24h VIP
              </span>
              <span className="px-1.5 py-0.5 rounded bg-sky-500/15 border border-sky-400/40 text-sky-200 inline-flex items-center gap-1">
                <span>24h</span>
                <EnergyIcon className="w-3 h-3 shrink-0" />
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

      {/* 4-Tab Segmented Switcher */}
      <div
        data-tour="donate-tabs"
        className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-1 grid grid-cols-4 gap-1"
      >
        {tabs.map((item) => {
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`min-h-[44px] sm:min-h-[40px] px-1.5 py-1 rounded-xl text-[11px] sm:text-xs font-bold flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 transition leading-tight text-center ${
                active
                  ? 'bg-amber-500/20 border border-amber-400/45 text-amber-200'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: EXCLUSIVE AVATARS */}
      {tab === 'avatars' && (
        <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3 space-y-2.5">
          {/* Live Try-On right above Avatar items */}
          {renderTryOnPanel()}

          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
              {filterOptions.map((opt) => {
                const active = avatarFilter === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setAvatarFilter(opt.id)}
                    className={`min-h-[32px] px-2.5 rounded-lg text-[11px] font-bold shrink-0 transition whitespace-nowrap border ${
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
                  className={`rounded-xl bg-[#070a12] border p-2 flex flex-col justify-between gap-2 transition ${
                    equipped
                      ? 'border-emerald-400/60'
                      : previewing
                        ? 'border-amber-400/70'
                        : owned
                          ? 'border-slate-700'
                          : 'border-slate-800/90'
                  }`}
                >
                  <div className="space-y-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        setPreviewAvatarId((cur) => (cur === avatarId ? null : avatarId))
                      }
                      aria-label={isEn ? `Preview ${def.enTitle}` : `Примерить ${def.ruTitle}`}
                      className={`group relative w-full aspect-square rounded-lg border overflow-hidden flex items-center justify-center transition active:scale-[0.98] ${rarityBorder}`}
                    >
                      <AvatarDisplay
                        avatar={avatarId}
                        emojiClassName="text-4xl"
                        alt={isEn ? def.enTitle : def.ruTitle}
                      />
                      <span
                        className={`absolute bottom-1 right-1 w-6 h-6 rounded-md bg-slate-950/80 border border-slate-700/80 flex items-center justify-center transition ${
                          previewing ? 'text-amber-300 border-amber-400/60' : 'text-slate-300 opacity-85'
                        }`}
                      >
                        <Eye className="w-3 h-3" />
                      </span>
                    </button>

                    <div className="min-w-0">
                      <div className="text-xs font-bold text-white leading-[1.3] min-h-[32px] line-clamp-2 flex items-start">
                        {isEn ? def.enTitle : def.ruTitle}
                      </div>
                      <div className="flex items-center justify-between gap-1 text-[11px] font-mono-num mt-0.5">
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
                      className={`w-full min-h-[38px] rounded-lg text-xs font-bold flex items-center justify-center gap-1 transition whitespace-nowrap ${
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
                      className="w-full min-h-[38px] rounded-lg bg-amber-500/20 hover:bg-amber-500/30 active:scale-[0.99] border border-amber-400/45 text-amber-100 text-xs font-extrabold font-mono-num transition disabled:opacity-50 whitespace-nowrap"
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

      {/* TAB 2: EXCLUSIVE FRAMES (Profile & Chat Messages) */}
      {tab === 'cosmetics' && (
        <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3 space-y-2.5">
          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#070a12] border border-slate-800/90">
            <button
              type="button"
              onClick={() => setFramesSubtab('profile')}
              className={`min-h-[38px] px-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1 transition whitespace-nowrap ${
                framesSubtab === 'profile'
                  ? 'bg-amber-500/20 border border-amber-400/45 text-amber-100'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span>
                {isEn ? 'Profile' : 'Профиль'} ({ownedStarFramesCount}/{profileFrameSkus.length})
              </span>
            </button>
            <button
              type="button"
              onClick={() => setFramesSubtab('messages')}
              className={`min-h-[38px] px-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1 transition whitespace-nowrap ${
                framesSubtab === 'messages'
                  ? 'bg-indigo-500/20 border border-indigo-400/45 text-indigo-100'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5 shrink-0" />
              <span>
                {isEn ? 'Chat' : 'Чат'} ({ownedMessageFramesCount}/{messageFrameSkus.length})
              </span>
            </button>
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
                    className={`rounded-xl bg-[#070a12] border p-2.5 flex flex-col justify-between gap-2 transition ${
                      equipped
                        ? 'border-emerald-400/50'
                        : previewing
                          ? 'border-amber-400/65'
                          : 'border-slate-800/90'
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
                      <div className="w-full min-w-0">
                        <div className="text-xs font-bold text-white leading-[1.3] min-h-[32px] line-clamp-2 flex items-center justify-center">
                          {isEn ? sku.enTitle : sku.ruTitle}
                        </div>
                        <div className="flex items-center justify-center text-[11px] font-mono-num mt-0.5">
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
                        className={`w-full min-h-[38px] rounded-lg text-xs font-bold flex items-center justify-center gap-1 transition whitespace-nowrap ${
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
                        className="w-full min-h-[38px] rounded-lg bg-amber-500/20 hover:bg-amber-500/30 active:scale-[0.99] border border-amber-400/45 text-amber-100 text-xs font-extrabold font-mono-num transition disabled:opacity-50 whitespace-nowrap"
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
                      className={`h-full rounded-xl bg-[#070a12] border p-2.5 flex flex-col justify-between gap-2 transition ${
                        equipped
                          ? 'border-emerald-400/50'
                          : previewing
                            ? 'border-amber-400/65'
                            : 'border-slate-800/90'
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
                          className={`w-full min-h-[38px] rounded-lg text-xs font-bold flex items-center justify-center gap-1 transition whitespace-nowrap ${
                            equipped
                              ? 'bg-emerald-500/20 border border-emerald-500/40 text-emerald-300'
                              : 'bg-slate-800 hover:bg-slate-700 text-white'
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
                          className="w-full min-h-[38px] rounded-lg bg-amber-500/20 hover:bg-amber-500/30 active:scale-[0.99] border border-amber-400/45 text-amber-100 text-xs font-extrabold font-mono-num transition disabled:opacity-50 whitespace-nowrap"
                        >
                          {busy ? (isEn ? 'Processing...' : 'Покупка...') : formatBuyButtonLabel(sku)}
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

          <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3 grid grid-cols-1 sm:grid-cols-2 gap-2">
            {boostSkus.map((sku) => {
              const remMs = sku.boostId
                ? getBoostRemainingMs(state.donate, sku.boostId, nowMs)
                : 0;
              const active = remMs > 0;
              const busy = busySkuId === sku.id;

              return (
                <div
                  key={sku.id}
                  className={`rounded-xl bg-[#070a12] border p-3 flex flex-col justify-between gap-2.5 ${
                    active ? 'border-emerald-500/45' : 'border-slate-800/90'
                  }`}
                >
                  <div className="space-y-1.5">
                    <div className="flex items-start justify-between gap-2 min-h-[34px]">
                      <span className="text-xs font-bold text-white leading-snug">
                        {sku.icon} {isEn ? sku.enTitle : sku.ruTitle}
                      </span>
                      <span className="text-[11px] font-mono-num text-slate-400 shrink-0">
                        {isEn ? sku.enTag : sku.ruTag}
                      </span>
                    </div>

                    <div className="pt-1.5 border-t border-slate-800/70 flex flex-wrap items-center justify-center gap-1.5 text-[11px] font-mono-num font-bold">
                      {(sku.boostId ? getDonateBoostChips(sku.boostId, state.lang) : []).map((chip) => (
                        <span
                          key={chip.text}
                          className={`px-2 py-0.5 rounded-md border whitespace-nowrap ${STAT_CHIP_CLASS[chip.tone]}`}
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
                    className="w-full min-h-[38px] rounded-lg bg-amber-500/20 hover:bg-amber-500/30 active:scale-[0.99] border border-amber-400/45 text-amber-100 text-xs font-extrabold font-mono-num transition disabled:opacity-50 whitespace-nowrap"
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
      )}

      {/* TAB 4: CASH PACKS */}
      {tab === 'cash' && (
        <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-bold text-white">{isEn ? 'Cash Packs' : 'Наборы кэша'}</span>
            <span className="font-mono-num text-slate-400 whitespace-nowrap">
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
                  className="rounded-xl bg-[#070a12] border border-slate-800/90 p-2.5 flex flex-col justify-between gap-2"
                >
                  <div className="space-y-1 text-center">
                    <div className="text-xs font-bold text-white leading-[1.3] min-h-[32px] line-clamp-2 flex items-center justify-center">
                      {sku.icon} {isEn ? sku.enTitle : sku.ruTitle}
                    </div>
                    <div className="flex items-baseline justify-center gap-1.5 font-mono-num">
                      <span className="text-base font-extrabold text-emerald-400">
                        +{formatUsd(sku.cashAmount ?? 0, 0)}
                      </span>
                      {sku.bonusPct && (
                        <span className="text-[10px] font-bold text-amber-300">
                          +{sku.bonusPct}%
                        </span>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={busy || capReached}
                    onClick={() => onBuySku(sku)}
                    className="w-full min-h-[38px] rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 active:scale-[0.99] border border-emerald-400/45 text-emerald-100 text-xs font-extrabold font-mono-num transition disabled:opacity-45 whitespace-nowrap"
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
