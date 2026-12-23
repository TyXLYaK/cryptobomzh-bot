import React, { useEffect, useMemo, useState } from 'react';
import { Banknote, FileText, Sparkles, UserCircle2, Zap } from 'lucide-react';
import type { DonateTab, GameState } from '../types/game';
import {
  DONATE_CATALOG,
  DONATE_CONFIG,
  getBoostRemainingMs,
  getDailyCashPacksUsed,
  getPremiumAvatar,
  hasVipActive,
  type DonateSkuDef,
} from '../core/donate';
import { getSkuRubPrice, getSkuTgStarsPrice } from '../core/promosAndAds';
import { hasUnlockedStickerPack, STICKER_PACKS } from '../core/stickers';
import { DEFAULT_NAME_STYLE_ID, getNameStyleDef } from '../core/nameStyles';
import { DEFAULT_UI_THEME_ID, normalizeUnlockedUiThemes } from '../core/uiThemes';
import {
  getPreviewUiThemeId,
  setPreviewUiThemeId,
  subscribePreviewUiTheme,
} from '../utils/uiPrefs';
import { isRewardedAdsEnabled, type StoreChannel } from '../utils/ads';
import { openExternalUrl } from '../utils/appUpdate';
import type { PendingRubPayment } from '../hooks/useBillingActions';
import {
  getCosmeticDef,
  getMessageFrameDef,
  getPlayerSyndicateInfo,
  hasClan,
} from '../utils/gameEngine';
import { getClockMs, useClockMs } from '../utils/clockStore';
import { DonateAvatarsTab, type AvatarFilter } from './donate/DonateAvatarsTab';
import { DonateBoostsTab, DonateCashTab } from './donate/DonateBoostsTab';
import { DonateCosmeticsTab } from './donate/DonateCosmeticsTab';
import { DonateTryOnPanel } from './donate/DonateTryOnPanel';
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
  onEquipUiTheme?: (themeId: string) => void;
  onEquipAvatar: (avatarId: string) => void;
  openSectionReq?: { tab: DonateTab; framesSubtab?: 'profile' | 'messages' | 'names' | 'stickers' | 'themes'; seq: number } | null;
}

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
  onEquipUiTheme,
  onEquipAvatar,
  openSectionReq = null,
}) => {
  const hasLiveTimer = hasAnyActiveDonateTimer(state, propNowMs ?? getClockMs());
  const clockNowMs = useClockMs(hasLiveTimer ? 1000 : 30_000, propNowMs === undefined);
  const nowMs = propNowMs ?? clockNowMs;
  const [tab, setTab] = useState<DonateTab>('boosts');
  const [framesSubtab, setFramesSubtab] = useState<'profile' | 'messages' | 'names' | 'stickers' | 'themes'>('profile');
  const [avatarFilter, setAvatarFilter] = useState<AvatarFilter>('all');
  const [previewAvatarId, setPreviewAvatarId] = useState<string | null>(null);
  const [previewCosmeticId, setPreviewCosmeticId] = useState<string | null>(null);
  const [previewMessageFrameId, setPreviewMessageFrameId] = useState<string | null>(null);
  const [previewNameStyleId, setPreviewNameStyleId] = useState<string | null>(null);
  const [previewUiThemeId, setPreviewUiThemeIdState] = useState<string | null>(() =>
    getPreviewUiThemeId()
  );

  useEffect(() => {
    return subscribePreviewUiTheme((nextId) => setPreviewUiThemeIdState(nextId));
  }, []);

  const setPreviewUiThemeIdLocal = (nextId: string | null) => {
    setPreviewUiThemeId(nextId);
  };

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
    if (starsBalance >= sku.stars) return `${prefix}${sku.stars} ⭐`;
    if (isTelegram) return `${prefix}${getSkuTgStarsPrice(sku.stars)} ⭐ TG`;
    if (canUseRubCheckout) return `${prefix}${getSkuRubPrice(sku.stars)} ₽`;
    return `${prefix}${sku.stars} ⭐`;
  };

  const showRewardedAds = isRewardedAdsEnabled(storeChannel);
  const adsRemaining = Math.max(0, dailyAdsLimit - dailyAdsUsed);
  const adButtonDisabled = adBusy || adsRemaining <= 0 || adCooldownSec > 0;
  const syndicate = getPlayerSyndicateInfo(state);
  const inClan = hasClan(state);

  const avatarSkus = useMemo(() => DONATE_CATALOG.filter((item) => item.category === 'avatars'), []);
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
  const uiThemeSkus = useMemo(
    () => DONATE_CATALOG.filter((item) => item.category === 'cosmetics' && Boolean(item.uiThemeId)),
    []
  );
  const freeStickerPacks = useMemo(() => STICKER_PACKS.filter((p) => !p.donateOnly), []);
  const starterPackSku = useMemo(
    () => DONATE_CATALOG.find((item) => Boolean(item.starterBundle)) || null,
    []
  );
  const boostSkus = useMemo(
    () => DONATE_CATALOG.filter((item) => item.category === 'boosts' && !item.starterBundle),
    []
  );
  const cashSkus = useMemo(() => DONATE_CATALOG.filter((item) => item.category === 'cash'), []);

  const filteredAvatarSkus = useMemo(
    () =>
      avatarSkus.filter((sku) => {
        const def = sku.avatarId ? getPremiumAvatar(sku.avatarId) : null;
        if (!def) return false;
        if (avatarFilter === 'portraits') return Boolean(def.imageUrl);
        if (avatarFilter === 'emblems') return !def.imageUrl;
        if (avatarFilter === 'legendary') return def.rarity === 'legend' || def.rarity === 'mythic';
        return true;
      }),
    [avatarSkus, avatarFilter]
  );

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
  const unlockedUiThemeList = normalizeUnlockedUiThemes(state.unlockedUiThemes);
  const ownedUiThemesCount = uiThemeSkus.filter(
    (sku) => sku.uiThemeId && unlockedUiThemeList.includes(sku.uiThemeId)
  ).length;
  const shownMessageFrame = getMessageFrameDef(previewMessageFrameId ?? state.equippedMessageFrameId);

  const tabs: Array<{ id: DonateTab; label: string; icon: React.ReactNode }> = [
    { id: 'boosts', label: isEn ? 'Boosts' : 'Бусты', icon: <Zap className="w-3.5 h-3.5 shrink-0" /> },
    { id: 'cash', label: isEn ? 'Cash' : 'Кэш', icon: <Banknote className="w-3.5 h-3.5 shrink-0" /> },
    { id: 'avatars', label: isEn ? 'Avatars' : 'Аватарки', icon: <UserCircle2 className="w-3.5 h-3.5 shrink-0" /> },
    { id: 'cosmetics', label: isEn ? 'Style' : 'Стиль', icon: <Sparkles className="w-3.5 h-3.5 shrink-0" /> },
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

  const tryOnPanel = (
    <DonateTryOnPanel
      state={state}
      playerName={playerName}
      nowMs={nowMs}
      isEn={isEn}
      inClan={inClan}
      syndicateTag={syndicate.tag}
      shownAvatar={shownAvatar}
      shownCosmetic={shownCosmetic}
      shownNameStyle={shownNameStyle}
      previewAvatarDef={previewAvatarDef}
      previewNameStyleId={previewNameStyleId}
      isTryingOn={isTryingOn}
      onReset={() => {
        setPreviewAvatarId(null);
        setPreviewCosmeticId(null);
        setPreviewNameStyleId(null);
      }}
    />
  );

  return (
    <div className="screen-enter space-y-2.5">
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
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] font-mono-num font-bold">
              <span className="text-emerald-300">+$1,000</span>
              <span className="text-amber-200">{isEn ? '24h VIP' : '24ч VIP'}</span>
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
            className="min-h-[40px] px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 active:scale-[0.98] border border-emerald-300/70 text-slate-950 text-xs font-extrabold font-mono-num shrink-0 transition shadow-[0_2px_12px_rgba(16,185,129,0.28)] disabled:opacity-50 whitespace-nowrap"
          >
            {busySkuId === starterPackSku.id
              ? isEn
                ? 'Processing...'
                : 'Покупка...'
              : formatBuyButtonLabel(starterPackSku)}
          </button>
        </div>
      )}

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

      {tab === 'avatars' && (
        <DonateAvatarsTab
          state={state}
          isEn={isEn}
          ownedAvatarCount={ownedAvatarCount}
          avatarFilter={avatarFilter}
          filterOptions={filterOptions}
          filteredAvatarSkus={filteredAvatarSkus}
          previewAvatarId={previewAvatarId}
          busySkuId={busySkuId}
          tryOnPanel={tryOnPanel}
          formatBuyButtonLabel={formatBuyButtonLabel}
          onSetAvatarFilter={setAvatarFilter}
          onTogglePreviewAvatar={(id) => setPreviewAvatarId((cur) => (cur === id ? null : id))}
          onEquipAvatar={(id) => {
            setPreviewAvatarId(null);
            onEquipAvatar(id);
          }}
          onBuySku={onBuySku}
        />
      )}

      {tab === 'cosmetics' && (
        <DonateCosmeticsTab
          state={state}
          playerName={playerName}
          isEn={isEn}
          framesSubtab={framesSubtab}
          shownAvatar={shownAvatar}
          shownMessageFrame={shownMessageFrame}
          profileFrameSkus={profileFrameSkus}
          messageFrameSkus={messageFrameSkus}
          nameStyleSkus={nameStyleSkus}
          stickerPackSkus={stickerPackSkus}
          uiThemeSkus={uiThemeSkus}
          freeStickerPacks={freeStickerPacks}
          unlockedNameStyleList={unlockedNameStyleList}
          ownedStarFramesCount={ownedStarFramesCount}
          ownedMessageFramesCount={ownedMessageFramesCount}
          ownedNameStylesCount={ownedNameStylesCount}
          ownedStickerPacksCount={ownedStickerPacksCount}
          ownedUiThemesCount={ownedUiThemesCount}
          previewCosmeticId={previewCosmeticId}
          previewMessageFrameId={previewMessageFrameId}
          previewNameStyleId={previewNameStyleId}
          previewUiThemeId={previewUiThemeId}
          busySkuId={busySkuId}
          tryOnPanel={tryOnPanel}
          formatBuyButtonLabel={formatBuyButtonLabel}
          onSetFramesSubtab={setFramesSubtab}
          onTogglePreviewCosmetic={(id) => setPreviewCosmeticId((cur) => (cur === id ? null : id))}
          onTogglePreviewMessageFrame={(id) =>
            setPreviewMessageFrameId((cur) => (cur === id ? null : id))
          }
          onTogglePreviewNameStyle={(id) => setPreviewNameStyleId((cur) => (cur === id ? null : id))}
          onTogglePreviewUiTheme={(id) =>
            setPreviewUiThemeIdLocal(previewUiThemeId === id ? null : id)
          }
          onEquipCosmetic={(id) => {
            setPreviewCosmeticId(null);
            onEquipCosmetic(id);
          }}
          onEquipMessageFrame={(id) => {
            setPreviewMessageFrameId(null);
            onEquipMessageFrame(id);
          }}
          onEquipNameStyle={
            onEquipNameStyle
              ? (id) => {
                  setPreviewNameStyleId(null);
                  onEquipNameStyle(id);
                }
              : undefined
          }
          onEquipUiTheme={
            onEquipUiTheme
              ? (id) => {
                  setPreviewUiThemeIdLocal(null);
                  onEquipUiTheme(id);
                }
              : undefined
          }
          onBuySku={onBuySku}
        />
      )}

      {tab === 'boosts' && (
        <DonateBoostsTab
          state={state}
          nowMs={nowMs}
          isEn={isEn}
          boostSkus={boostSkus}
          activeBoostEntries={activeBoostEntries}
          busySkuId={busySkuId}
          formatBuyButtonLabel={formatBuyButtonLabel}
          onBuySku={onBuySku}
        />
      )}

      {tab === 'cash' && (
        <DonateCashTab
          isEn={isEn}
          cashSkus={cashSkus}
          dailyCashUsed={dailyCashUsed}
          dailyCashLeft={dailyCashLeft}
          busySkuId={busySkuId}
          formatBuyButtonLabel={formatBuyButtonLabel}
          onBuySku={onBuySku}
        />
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
    a.equippedUiThemeId !== b.equippedUiThemeId ||
    a.unlockedAvatars !== b.unlockedAvatars ||
    a.unlockedCosmetics !== b.unlockedCosmetics ||
    a.unlockedMessageFrames !== b.unlockedMessageFrames ||
    a.unlockedNameStyles !== b.unlockedNameStyles ||
    a.unlockedUiThemes !== b.unlockedUiThemes ||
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
