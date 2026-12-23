import React, { useState } from 'react';
import { Download, Gift, LogIn, PlayCircle, RefreshCw, Send, Smartphone, Sparkles, Ticket, X } from 'lucide-react';
import type { DonateSkuDef } from '../../core/donate';
import { AD_REWARD_CONFIG } from '../../core/promosAndAds';
import type { PendingRubPayment } from '../../hooks/useBillingActions';
import { getSafeApkDownloadUrl, hasNativeRewardedAdBridge } from '../../utils/ads';
import { EnergyIcon, MentalIcon, StarHudIcon } from '../HudIcons';

interface StarsPromoBarProps {
  isEn: boolean;
  isGooglePlay: boolean;
  sessionReady: boolean;
  starsBalance: number;
  communityUrl?: string;
  showRewardedAds: boolean;
  dailyAdsUsed: number;
  dailyAdsLimit: number;
  adCooldownSec: number;
  adCountdownSec: number;
  adBusy: boolean;
  adButtonDisabled: boolean;
  adsRemaining: number;
  promoBusy: boolean;
  pendingRubPayment?: PendingRubPayment | null;
  checkingPendingPayment?: boolean;
  onRequestAuth?: () => void;
  onOpenCommunity?: () => void;
  onWatchRewardedAd: () => void;
  onOpenTopUp?: (forSku?: DonateSkuDef | null) => void;
  onRecheckPendingPayment?: () => void;
  onDismissPendingPayment?: () => void;
  onRedeemPromo: (code: string) => Promise<boolean>;
}

export const StarsPromoBar: React.FC<StarsPromoBarProps> = ({
  isEn,
  isGooglePlay,
  sessionReady,
  starsBalance,
  communityUrl = '',
  showRewardedAds,
  dailyAdsUsed,
  dailyAdsLimit,
  adCooldownSec,
  adCountdownSec,
  adBusy,
  adButtonDisabled,
  adsRemaining,
  promoBusy,
  pendingRubPayment = null,
  checkingPendingPayment = false,
  onRequestAuth,
  onOpenCommunity,
  onWatchRewardedAd,
  onOpenTopUp,
  onRecheckPendingPayment,
  onDismissPendingPayment,
  onRedeemPromo,
}) => {
  const [promoInput, setPromoInput] = useState('');
  const [promoOpen, setPromoOpen] = useState(false);
  const hasNativeAd = hasNativeRewardedAdBridge();
  const hasApkUrl = Boolean(getSafeApkDownloadUrl());

  return (
    <div className="rounded-2xl bg-[linear-gradient(135deg,rgba(245,158,11,0.10)_0%,rgba(12,16,27,0.98)_65%)] border border-slate-800/90 p-2.5 sm:p-3 space-y-2">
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
        <div className="rounded-xl bg-[#070a12] border border-slate-800/80 px-2.5 py-2 flex items-center justify-between gap-2 flex-wrap">
          {showRewardedAds && (
            <div className="flex items-center gap-2 text-xs font-mono-num font-extrabold min-w-0 flex-wrap">
              {hasNativeAd ? (
                <>
                  <span className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-400/30 text-[9.5px] font-sans font-extrabold uppercase tracking-wide text-amber-200 shrink-0">
                    {isEn ? 'Free' : 'Бонус'}
                  </span>
                  <span className="text-slate-400 font-bold">
                    {dailyAdsUsed}/{dailyAdsLimit}
                  </span>
                </>
              ) : (
                <span className="font-sans text-[11px] font-bold text-slate-200 whitespace-nowrap">
                  {isEn ? 'In app:' : 'В приложении:'}
                </span>
              )}
              <span className="inline-flex items-center gap-0.5 text-amber-300 whitespace-nowrap">
                <span>+{AD_REWARD_CONFIG.rewardStars}</span>
                <StarHudIcon className="w-3.5 h-3.5 shrink-0" />
              </span>
              <span className="inline-flex items-center gap-0.5 text-emerald-300 whitespace-nowrap">
                <span>+{AD_REWARD_CONFIG.rewardFocus}</span>
                <EnergyIcon className="w-3.5 h-3.5 shrink-0" />
              </span>
              <span className="inline-flex items-center gap-0.5 text-sky-300 whitespace-nowrap">
                <span>+{AD_REWARD_CONFIG.rewardStress}</span>
                <MentalIcon className="w-3.5 h-3.5 shrink-0" />
              </span>
            </div>
          )}

          <div className={`${showRewardedAds ? 'w-full sm:w-auto' : 'w-full'} flex items-center gap-1.5 shrink-0`}>
            {showRewardedAds && (
              hasNativeAd ? (
                <button
                  type="button"
                  disabled={adButtonDisabled}
                  onClick={onWatchRewardedAd}
                  className="flex-1 sm:flex-none min-h-[36px] px-3 rounded-lg bg-amber-400 hover:bg-amber-300 border border-amber-200/70 text-slate-950 text-xs font-extrabold flex items-center justify-center gap-1 shrink-0 transition shadow-[0_2px_10px_rgba(245,158,11,0.24)] disabled:bg-slate-800 disabled:border-slate-700 disabled:text-slate-400 disabled:shadow-none disabled:opacity-100 whitespace-nowrap active:scale-95"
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
                      <PlayCircle className="w-3.5 h-3.5 text-slate-950 shrink-0" />
                      <span>{isEn ? 'Video' : 'Видео'}</span>
                    </>
                  )}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onWatchRewardedAd}
                  className="flex-1 sm:flex-none min-h-[36px] px-3 rounded-lg bg-amber-400 hover:bg-amber-300 border border-amber-200/70 text-slate-950 text-xs font-extrabold flex items-center justify-center gap-1 shrink-0 transition shadow-[0_2px_10px_rgba(245,158,11,0.24)] whitespace-nowrap active:scale-95"
                >
                  {hasApkUrl ? (
                    <>
                      <Download className="w-3.5 h-3.5 text-slate-950 shrink-0" />
                      <span>{isEn ? 'Get APK' : 'Скачать APK'}</span>
                    </>
                  ) : (
                    <>
                      <Smartphone className="w-3.5 h-3.5 text-slate-950 shrink-0" />
                      <span>{isEn ? 'Open APK' : 'В APK'}</span>
                    </>
                  )}
                </button>
              )
            )}

            {!isGooglePlay && onOpenTopUp && (
              <button
                type="button"
                onClick={() => onOpenTopUp(null)}
                className="flex-1 sm:flex-none min-h-[36px] px-3 rounded-lg bg-emerald-500 hover:bg-emerald-400 border border-emerald-300/70 text-slate-950 text-xs font-extrabold flex items-center justify-center gap-1 shrink-0 transition shadow-[0_2px_10px_rgba(16,185,129,0.26)] whitespace-nowrap active:scale-95"
              >
                <Sparkles className="w-3.5 h-3.5 text-slate-950 shrink-0" />
                <span>{isEn ? 'Buy Stars' : 'Купить звёзды'}</span>
              </button>
            )}
          </div>
        </div>
      )}

      {pendingRubPayment && onRecheckPendingPayment && (
        <div className="rounded-xl bg-emerald-500/10 border border-emerald-400/40 px-2.5 py-2 flex items-center justify-between gap-2 text-xs">
          <div className="min-w-0">
            <div className="font-extrabold text-emerald-200 truncate">
              {isEn
                ? `Checking payment: ${pendingRubPayment.skuTitleEn}`
                : `Ожидаем оплату: ${pendingRubPayment.skuTitleRu}`}
            </div>
            <div className="text-[10.5px] text-emerald-100/80 truncate">
              {isEn
                ? 'Paid in Robokassa? Tap Check to credit immediately.'
                : 'Уже оплатили в Robokassa? Нажмите «Проверить».'}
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
  );
};
