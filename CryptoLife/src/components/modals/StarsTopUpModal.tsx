import React, { useEffect, useState } from 'react';
import { Download, FileText, PlayCircle, RefreshCw, Smartphone, Sparkles, Star, X } from 'lucide-react';
import { EnergyIcon } from '../HudIcons';
import { DONATE_CATALOG, type DonateSkuDef } from '../../core/donate';
import { AD_REWARD_CONFIG, getSkuRubPrice, getSkuTgStarsPrice } from '../../core/promosAndAds';
import type { PendingRubPayment } from '../../hooks/useBillingActions';
import type { Lang } from '../../types/game';
import {
  getSafeApkDownloadUrl,
  hasNativeRewardedAdBridge,
  isRewardedAdsEnabled,
  type StoreChannel,
} from '../../utils/ads';
import { openExternalUrl } from '../../utils/appUpdate';
import { telegram } from '../../utils/telegram';
import { SwipeSheet } from '../SwipeSheet';

interface StarsTopUpModalProps {
  open: boolean;
  lang: Lang;
  storeChannel: StoreChannel;
  starsBalance: number;
  rubPaymentsEnabled: boolean;
  pendingRubPayment?: PendingRubPayment | null;
  checkingPendingPayment?: boolean;
  shortageForSku: DonateSkuDef | null;
  busySkuId: string | null;
  dailyAdsUsed: number;
  dailyAdsLimit: number;
  adCooldownSec: number;
  adCountdownSec: number;
  adBusy: boolean;
  onClose: () => void;
  onBuyPack: (packSku: DonateSkuDef) => void;
  onDirectBuySku?: (sku: DonateSkuDef) => void;
  onRecheckPendingPayment?: () => void;
  onDismissPendingPayment?: () => void;
  onWatchRewardedAd: () => void;
}

export const StarsTopUpModal: React.FC<StarsTopUpModalProps> = ({
  open,
  lang,
  storeChannel,
  starsBalance,
  rubPaymentsEnabled,
  pendingRubPayment = null,
  checkingPendingPayment = false,
  shortageForSku,
  busySkuId,
  dailyAdsUsed,
  dailyAdsLimit,
  adCooldownSec,
  adCountdownSec,
  adBusy,
  onClose,
  onBuyPack,
  onDirectBuySku,
  onRecheckPendingPayment,
  onDismissPendingPayment,
  onWatchRewardedAd,
}) => {
  if (!open || storeChannel === 'google_play') return null;

  const isEn = lang === 'en';
  const isTelegram = storeChannel === 'telegram';
  const starPacks = DONATE_CATALOG.filter((sku) => sku.category === 'stars');
  const missing = shortageForSku ? Math.max(1, shortageForSku.stars - starsBalance) : 0;
  const recommendedPack =
    missing > 0
      ? starPacks.find((p) => (p.starsCredit ?? p.stars) >= missing) ??
        starPacks[starPacks.length - 1]
      : starPacks.find((p) => p.id === 'sku_stars_100') ?? starPacks[0];

  const adsRemaining = Math.max(0, dailyAdsLimit - dailyAdsUsed);
  const adButtonDisabled = adBusy || adsRemaining <= 0 || adCooldownSec > 0;
  const hasNativeAd = hasNativeRewardedAdBridge();
  const hasApkUrl = Boolean(getSafeApkDownloadUrl());
  const canDirectCheckout = isTelegram || rubPaymentsEnabled;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 sm:backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <SwipeSheet
        onClose={onClose}
        className="bg-[#0c101b] border border-amber-400/35 rounded-t-3xl sm:rounded-2xl max-w-md w-full p-4 space-y-3 shadow-2xl max-h-[88vh] overflow-y-auto sheet-enter safe-pb-compact"
      >
        <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-800/80">
          <div className="flex items-center gap-2 min-w-0">
            <Star className="w-4 h-4 text-amber-300 fill-amber-300/30 shrink-0" />
            <h3 className="text-sm font-extrabold text-white truncate">
              {isEn ? 'Top Up Stars' : 'Пополнить звёзды'}
            </h3>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-400/35 text-xs font-mono-num font-extrabold text-amber-200 whitespace-nowrap">
              ⭐ {starsBalance}
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label={isEn ? 'Close' : 'Закрыть'}
              className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {shortageForSku && missing > 0 && (
          <div className="rounded-xl bg-amber-500/12 border border-amber-400/45 p-3 space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-extrabold text-amber-200 leading-snug">
                  {isEn ? `Need ${missing} more ⭐` : `Не хватает ещё ${missing} ⭐`}
                </div>
                <div className="text-[11px] text-slate-200 mt-0.5 leading-snug">
                  {isEn ? shortageForSku.enTitle : shortageForSku.ruTitle} |{' '}
                  <span className="font-mono-num font-bold text-amber-300">
                    {shortageForSku.stars} ⭐
                  </span>{' '}
                  <span className="text-slate-400">
                    ({isEn ? `balance: ${starsBalance} ⭐` : `на балансе: ${starsBalance} ⭐`})
                  </span>
                </div>
              </div>
              <span className="px-2 py-0.5 rounded-md bg-rose-500/20 border border-rose-400/45 text-[11px] font-mono-num font-extrabold text-rose-200 shrink-0 whitespace-nowrap">
                -{missing} ⭐
              </span>
            </div>

            {canDirectCheckout && onDirectBuySku && (
              <button
                type="button"
                disabled={busySkuId === shortageForSku.id}
                onClick={() => onDirectBuySku(shortageForSku)}
                className="w-full min-h-[38px] px-3 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-extrabold flex items-center justify-center gap-1.5 transition disabled:opacity-50 whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {busySkuId === shortageForSku.id
                    ? isEn
                      ? 'Processing...'
                      : 'Оформляем...'
                    : isTelegram
                      ? isEn
                        ? `Pay directly | ${getSkuTgStarsPrice(shortageForSku.stars)} ⭐ TG`
                        : `Оплатить напрямую | ${getSkuTgStarsPrice(shortageForSku.stars)} ⭐ TG`
                      : isEn
                        ? `Buy item directly | ${getSkuRubPrice(shortageForSku.stars)} ₽`
                        : `Купить товар напрямую | ${getSkuRubPrice(shortageForSku.stars)} ₽`}
                </span>
              </button>
            )}
          </div>
        )}

        <div
          className={`rounded-xl border px-2.5 py-2 text-[11px] leading-snug ${
            canDirectCheckout
              ? 'bg-emerald-500/10 border-emerald-400/35 text-emerald-100'
              : 'bg-sky-500/10 border-sky-400/35 text-sky-100'
          }`}
        >
          {isTelegram
            ? isEn
              ? 'Instant ⭐ balance top-up via Telegram Stars.'
              : 'Мгновенное пополнение баланса ⭐ через Telegram Stars.'
            : rubPaymentsEnabled
              ? isEn
                ? 'Instant ⭐ top-up via SBP or bank card (Robokassa).'
                : 'Мгновенное пополнение ⭐ через СБП или карту РФ (Robokassa).'
              : isEn
                ? 'Card / SBP payments (Robokassa) are completing final verification and will be connected soon. Meanwhile, you can earn ⭐ via ads & promo codes.'
                : 'Оплата картой / СБП (Robokassa) на финальном подтверждении и скоро заработает! Пока ⭐ можно добирать за рекламу и промокоды.'}
        </div>

        {pendingRubPayment && onRecheckPendingPayment && (
          <div className="rounded-xl bg-emerald-500/10 border border-emerald-400/40 px-2.5 py-2 flex items-center justify-between gap-2 text-xs">
            <div className="min-w-0">
              <div className="font-extrabold text-emerald-200 truncate">
                {isEn
                  ? `Pending: ${pendingRubPayment.skuTitleEn}`
                  : `Ожидает: ${pendingRubPayment.skuTitleRu}`}
              </div>
              <div className="text-[10.5px] text-emerald-100/80 truncate">
                {isEn ? 'Already paid? Check now.' : 'Оплатили? Проверьте статус.'}
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                disabled={checkingPendingPayment}
                onClick={onRecheckPendingPayment}
                className="min-h-[30px] px-2.5 rounded-lg bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-extrabold text-[11px] flex items-center gap-1 transition disabled:opacity-60 whitespace-nowrap"
              >
                <RefreshCw className={`w-3 h-3 ${checkingPendingPayment ? 'animate-spin' : ''}`} />
                <span>{isEn ? 'Check' : 'Проверить'}</span>
              </button>
              {onDismissPendingPayment && (
                <button
                  type="button"
                  onClick={onDismissPendingPayment}
                  aria-label={isEn ? 'Dismiss' : 'Скрыть'}
                  className="w-7 h-7 rounded-lg bg-slate-900/80 text-slate-400 hover:text-white flex items-center justify-center"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        )}

        <div className="space-y-1.5">
          {starPacks.map((pack) => {
            const credit = pack.starsCredit ?? pack.stars;
            const rubPrice = getSkuRubPrice(pack.stars);
            const isRecommended = recommendedPack?.id === pack.id;
            const busy = busySkuId === pack.id;

            return (
              <div
                key={pack.id}
                className={`rounded-xl bg-[#070a12] border px-3 py-2.5 flex items-center justify-between gap-2.5 ${
                  isRecommended ? 'border-emerald-400/60' : 'border-slate-800/90'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="text-xl leading-none shrink-0" aria-hidden="true">
                    {pack.icon}
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-xs font-extrabold font-mono-num text-amber-300 whitespace-nowrap">
                        +{credit} ⭐
                      </span>
                      {isRecommended && (
                        <span className="px-1.5 py-[1px] rounded bg-emerald-500/20 border border-emerald-400/45 text-[10px] font-bold text-emerald-200 whitespace-nowrap">
                          {isEn ? 'Best fit' : 'Подходит'}
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-300 font-semibold truncate">
                      {isEn ? pack.enTitle : pack.ruTitle}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={Boolean(busySkuId)}
                  onClick={() => onBuyPack(pack)}
                  className={`min-h-[38px] px-3 rounded-lg border text-xs font-extrabold font-mono-num shrink-0 transition whitespace-nowrap active:scale-95 disabled:opacity-50 ${
                    isRecommended
                      ? 'bg-emerald-500/25 hover:bg-emerald-500/35 border-emerald-400/60 text-emerald-100'
                      : 'bg-amber-500/20 hover:bg-amber-500/30 border-amber-400/45 text-amber-100'
                  }`}
                >
                  {busy
                    ? isEn
                      ? '...'
                      : '...'
                    : isTelegram
                      ? `${getSkuTgStarsPrice(pack.stars)} ⭐ TG`
                      : rubPaymentsEnabled
                        ? `${rubPrice} ₽`
                        : isEn
                          ? `${rubPrice} ₽ | Soon`
                          : `${rubPrice} ₽ | Скоро`}
                </button>
              </div>
            );
          })}
        </div>

        {isRewardedAdsEnabled(storeChannel) && (
          <div className="rounded-xl bg-[#070a12] border border-slate-800/90 px-3 py-2 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[11px] font-bold text-white truncate">
                {hasNativeAd
                  ? isEn
                    ? 'Free Stars for video'
                    : 'Бесплатные ⭐ за видео'
                  : isEn
                    ? 'Free Stars in Android APK'
                    : 'Бесплатные ⭐ за видео — в APK'}
              </div>
              <div className="text-[10px] font-mono-num text-slate-400 inline-flex items-center gap-1 flex-wrap">
                <span>+{AD_REWARD_CONFIG.rewardStars} ⭐ | +{AD_REWARD_CONFIG.rewardFocus}</span>
                <EnergyIcon className="w-3 h-3 shrink-0" />
                {hasNativeAd ? (
                  <span>({dailyAdsUsed}/{dailyAdsLimit})</span>
                ) : (
                  <span className="font-sans">
                    {isEn ? '· available in app' : '· в Android-приложении'}
                  </span>
                )}
              </div>
            </div>

            {hasNativeAd ? (
              <button
                type="button"
                disabled={adButtonDisabled}
                onClick={onWatchRewardedAd}
                className="min-h-[36px] px-3 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/45 text-amber-100 text-[11px] font-extrabold flex items-center gap-1.5 shrink-0 transition disabled:opacity-45 whitespace-nowrap"
              >
                <PlayCircle className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                <span>
                  {adCountdownSec > 0
                    ? `${adCountdownSec}s...`
                    : adBusy
                      ? isEn
                        ? 'Loading...'
                        : 'Загрузка...'
                      : adsRemaining <= 0
                        ? `${dailyAdsLimit}/${dailyAdsLimit}`
                        : adCooldownSec > 0
                          ? `${adCooldownSec}s`
                          : isEn
                            ? 'Watch Ad'
                            : 'Смотреть'}
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onWatchRewardedAd}
                className="min-h-[36px] px-3 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/45 text-amber-100 text-[11px] font-extrabold flex items-center gap-1.5 shrink-0 transition whitespace-nowrap"
              >
                {hasApkUrl ? (
                  <>
                    <Download className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                    <span>{isEn ? 'Get APK' : 'Скачать APK'}</span>
                  </>
                ) : (
                  <>
                    <Smartphone className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                    <span>{isEn ? 'In APK' : 'В APK'}</span>
                  </>
                )}
              </button>
            )}
          </div>
        )}
        <div className="pt-0.5 flex items-center justify-center">
          <button
            type="button"
            onClick={() => void openExternalUrl('https://cryptohobo.ru/offer.html')}
            className="text-[11px] text-slate-400 hover:text-emerald-300 underline-offset-2 hover:underline inline-flex items-center gap-1 transition"
          >
            <FileText className="w-3 h-3" />
            <span>{isEn ? 'Public Offer & Purchase Terms' : 'Публичная оферта и условия'}</span>
          </button>
        </div>
      </SwipeSheet>
    </div>
  );
};
