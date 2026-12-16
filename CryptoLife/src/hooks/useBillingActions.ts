import { useCallback, useEffect, useRef, useState } from 'react';
import { hydrateState } from '../core/save';
import type { DonateSkuDef } from '../core/donate';
import { AD_REWARD_CONFIG, getSkuTgStarsPrice } from '../core/promosAndAds';
import type { Coin, GameState } from '../types/game';
import type { SoundKind } from '../utils/soundFx';
import { telegram } from '../utils/telegram';
import {
  claimAdReward,
  createStarsInvoice,
  createYooKassaPayment,
  discardPendingSync,
  fetchSavedState,
  fetchStarsWallet,
  flushPendingSync,
  hasPendingSync,
  redeemPromoCode,
  spendInGameStars,
} from '../utils/api';
import { openExternalUrl } from '../utils/appUpdate';
import { isRewardedAdsEnabled, runRewardedAd, type StoreChannel } from '../utils/ads';

export interface UseBillingActionsParams {
  state: GameState;
  stateRef: React.MutableRefObject<GameState>;
  coinsRef: React.MutableRefObject<Coin[]>;
  setState: React.Dispatch<React.SetStateAction<GameState>>;
  setCoins: React.Dispatch<React.SetStateAction<Coin[]>>;
  persistLocalOnly: (nextState: GameState, nextCoins: Coin[]) => void;
  sessionReady: boolean;
  storeChannel: StoreChannel;
  setWebAuthMode: (mode: 'login' | 'register') => void;
  setWebAuthOpen: (open: boolean) => void;
  notify: (msg: string, action?: { label: string; onAction: () => void }) => void;
  playSfx: (kind: SoundKind, opts?: { mult?: number }) => void;
}

export function useBillingActions({
  state,
  stateRef,
  coinsRef,
  setState,
  setCoins,
  persistLocalOnly,
  sessionReady,
  storeChannel,
  setWebAuthMode,
  setWebAuthOpen,
  notify,
  playSfx,
}: UseBillingActionsParams) {
  const [busyDonateSkuId, setBusyDonateSkuId] = useState<string | null>(null);
  const [starsWalletBalance, setStarsWalletBalance] = useState<number>(() =>
    Math.max(0, Math.floor(Number(state.donate?.starsBalance) || 0))
  );
  const [dailyAdsUsed, setDailyAdsUsed] = useState<number>(0);
  const [dailyAdsLimit, setDailyAdsLimit] = useState<number>(AD_REWARD_CONFIG.maxPerUtcDay);
  const [adCooldownSec, setAdCooldownSec] = useState<number>(0);
  const adCooldownTargetMsRef = useRef<number>(0);
  const [adCountdownSec, setAdCountdownSec] = useState<number>(0);
  const [adBusy, setAdBusy] = useState<boolean>(false);
  const [promoBusy, setPromoBusy] = useState<boolean>(false);
  const [rubPaymentsEnabled, setRubPaymentsEnabled] = useState<boolean>(false);
  const [starsTopUpState, setStarsTopUpState] = useState<{ open: boolean; forSku: DonateSkuDef | null }>({
    open: false,
    forSku: null,
  });

  const pollRemotePurchaseDelivery = useCallback(
    async (
      prevSpent: number,
      prevWalletBalance: number,
      successEn: string,
      successRu: string
    ): Promise<boolean> => {
      for (let attempt = 0; attempt < 8; attempt++) {
        const remote = await fetchSavedState();
        const remoteDonate = (
          remote?.state as { donate?: { totalStarsSpent?: number; starsBalance?: number } } | undefined
        )?.donate;
        const nextSpent = Number(remoteDonate?.totalStarsSpent || 0);
        const nextStarsBal = Number(remoteDonate?.starsBalance || 0);
        if (remote?.state && (nextSpent > prevSpent || nextStarsBal > prevWalletBalance)) {
          const hydrated = hydrateState({
            state: remote.state as Partial<GameState>,
            coins: remote.coins,
          });
          stateRef.current = hydrated.state;
          coinsRef.current = hydrated.coins;
          setState(hydrated.state);
          setCoins(hydrated.coins);
          if (Number.isFinite(nextStarsBal) && nextStarsBal > prevWalletBalance) {
            setStarsWalletBalance(Math.max(0, Math.floor(nextStarsBal)));
          }
          persistLocalOnly(hydrated.state, hydrated.coins);
          playSfx('reward');
          notify(stateRef.current.lang === 'en' ? successEn : successRu);
          return true;
        }
        await new Promise((r) => window.setTimeout(r, 1200));
      }
      return false;
    },
    [coinsRef, notify, persistLocalOnly, playSfx, setCoins, setState, stateRef]
  );

  const resetAdLimitsUi = useCallback(() => {
    setDailyAdsUsed(0);
    adCooldownTargetMsRef.current = 0;
    setAdCooldownSec(0);
  }, []);

  const refreshStarsWallet = useCallback(async () => {
    if (!sessionReady) return;
    const wallet = await fetchStarsWallet();
    if (!wallet || !wallet.ok) return;
    setStarsWalletBalance(wallet.starsBalance);
    setDailyAdsUsed(wallet.dailyAdsUsed);
    setDailyAdsLimit(wallet.dailyAdsLimit);
    const sec = Math.max(0, Number(wallet.cooldownRemainingSec) || 0);
    adCooldownTargetMsRef.current = sec > 0 ? Date.now() + sec * 1000 : 0;
    setAdCooldownSec(sec);
    setRubPaymentsEnabled(wallet.rubPaymentsEnabled);
  }, [sessionReady]);

  useEffect(() => {
    if (!sessionReady) return;
    void refreshStarsWallet();
  }, [refreshStarsWallet, sessionReady, state.activeTab]);

  useEffect(() => {
    if (adCooldownSec <= 0) return;
    const syncRemaining = () => {
      const rem = Math.max(0, Math.ceil((adCooldownTargetMsRef.current - Date.now()) / 1000));
      setAdCooldownSec(rem);
    };
    syncRemaining();
    const id = window.setInterval(syncRemaining, 1000);
    const onWake = () => syncRemaining();
    document.addEventListener('visibilitychange', onWake);
    window.addEventListener('focus', onWake);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onWake);
      window.removeEventListener('focus', onWake);
    };
  }, [adCooldownSec]);

  const applyServerMutatedState = useCallback(
    (rawState: Record<string, unknown> | undefined, nextStars?: number) => {
      if (typeof nextStars === 'number' && Number.isFinite(nextStars)) {
        setStarsWalletBalance(Math.max(0, Math.floor(nextStars)));
      }
      if (!rawState) return;
      discardPendingSync();
      const hydrated = hydrateState({
        state: rawState as Partial<GameState>,
        coins: coinsRef.current,
      });
      const prevUi = stateRef.current;
      const serverSeq = Math.max(0, Math.floor(Number(hydrated.state.saveSeq) || 0));
      const fallbackSeq = Math.max(0, Math.floor(Number(prevUi.saveSeq) || 0));
      const mergedState: GameState = {
        ...hydrated.state,
        activeTab: prevUi.activeTab,
        marketTradeTab: prevUi.marketTradeTab,
        citySubtab: prevUi.citySubtab,
        socialSubtab: prevUi.socialSubtab,
        clanSubtab: prevUi.clanSubtab,
        saveSeq: serverSeq > 0 ? serverSeq : fallbackSeq,
      };
      stateRef.current = mergedState;
      setState(mergedState);
      persistLocalOnly(mergedState, coinsRef.current);
    },
    [coinsRef, persistLocalOnly, setState, stateRef]
  );

  const handleWatchRewardedAd = useCallback(async () => {
    if (!isRewardedAdsEnabled(storeChannel)) return;
    if (adBusy || adCooldownSec > 0) return;
    playSfx('click');
    if (!sessionReady) {
      setWebAuthMode('register');
      setWebAuthOpen(true);
      notify(
        stateRef.current.lang === 'en'
          ? 'Sign in to claim ⭐ Stars from rewarded ads.'
          : 'Войди в аккаунт, чтобы получать ⭐ звёзды за просмотр рекламы.'
      );
      return;
    }
    if (dailyAdsUsed >= dailyAdsLimit) {
      notify(
        stateRef.current.lang === 'en'
          ? `Daily ad limit reached (${dailyAdsLimit}/${dailyAdsLimit}). Come back tomorrow!`
          : `Дневной лимит рекламы (${dailyAdsLimit}/${dailyAdsLimit}) исчерпан. Возвращайся завтра!`
      );
      return;
    }

    setAdBusy(true);
    try {
      if (hasPendingSync()) {
        await flushPendingSync({ keepalive: false });
      }

      const adRes = await runRewardedAd({
        onCountdownTick: (sec) => setAdCountdownSec(sec),
      });
      setAdCountdownSec(0);
      if (!adRes.ok) {
        notify(
          stateRef.current.lang === 'en'
            ? adRes.error === 'cancelled'
              ? 'Watch the full ad to receive your ⭐ Stars reward.'
              : 'No ads available right now. Please try again shortly.'
            : adRes.error === 'cancelled'
              ? 'Досмотри рекламу до конца, чтобы получить ⭐ звёзды.'
              : 'Сейчас нет доступной рекламы. Попробуй чуть позже.'
        );
        return;
      }

      if (hasPendingSync()) {
        await flushPendingSync({ keepalive: false });
      }
      const claim = await claimAdReward();
      if (!claim.ok) {
        if (claim.error === 'ad_daily_limit_reached') {
          setDailyAdsUsed(dailyAdsLimit);
          notify(
            stateRef.current.lang === 'en'
              ? `Daily ad limit reached (${dailyAdsLimit}/${dailyAdsLimit}).`
              : `Дневной лимит рекламы (${dailyAdsLimit}/${dailyAdsLimit}) исчерпан.`
          );
        } else if (claim.error === 'ad_cooldown') {
          const sec = Math.max(0, Number(claim.cooldownRemainingSec || AD_REWARD_CONFIG.cooldownSec) || 0);
          adCooldownTargetMsRef.current = sec > 0 ? Date.now() + sec * 1000 : 0;
          setAdCooldownSec(sec);
          notify(
            stateRef.current.lang === 'en'
              ? `Please wait ${sec}s before next ad.`
              : `Подожди ${sec} сек. до следующего просмотра.`
          );
        } else {
          notify(
            stateRef.current.lang === 'en'
              ? 'Could not claim ad reward. Try again.'
              : 'Не удалось начислить награду. Попробуй ещё раз.'
          );
        }
        return;
      }

      applyServerMutatedState(claim.state, claim.starsBalance);
      if (typeof claim.dailyAdsUsed === 'number') setDailyAdsUsed(claim.dailyAdsUsed);
      if (typeof claim.dailyAdsLimit === 'number') setDailyAdsLimit(claim.dailyAdsLimit);
      const cdSec = Math.max(0, Number(claim.cooldownRemainingSec ?? AD_REWARD_CONFIG.cooldownSec) || 0);
      adCooldownTargetMsRef.current = cdSec > 0 ? Date.now() + cdSec * 1000 : 0;
      setAdCooldownSec(cdSec);
      playSfx('reward');
      notify(
        stateRef.current.lang === 'en'
          ? `Reward claimed: +${claim.starsGranted ?? AD_REWARD_CONFIG.rewardStars} ⭐ & +${claim.focusGranted ?? AD_REWARD_CONFIG.rewardFocus} ⚡!`
          : `Награда начислена: +${claim.starsGranted ?? AD_REWARD_CONFIG.rewardStars} ⭐ и +${claim.focusGranted ?? AD_REWARD_CONFIG.rewardFocus} ⚡!`
      );
    } finally {
      setAdCountdownSec(0);
      setAdBusy(false);
    }
  }, [
    adBusy,
    adCooldownSec,
    applyServerMutatedState,
    dailyAdsLimit,
    dailyAdsUsed,
    notify,
    playSfx,
    sessionReady,
    setWebAuthMode,
    setWebAuthOpen,
    stateRef,
    storeChannel,
  ]);

  const handleRedeemPromoCode = useCallback(
    async (rawCode: string): Promise<boolean> => {
      if (promoBusy) return false;
      playSfx('click');
      if (!sessionReady) {
        setWebAuthMode('register');
        setWebAuthOpen(true);
        notify(
          stateRef.current.lang === 'en'
            ? 'Sign in to redeem promo codes.'
            : 'Войди в аккаунт, чтобы активировать промокод.'
        );
        return false;
      }
      setPromoBusy(true);
      try {
        if (hasPendingSync()) {
          await flushPendingSync({ keepalive: false });
        }
        const res = await redeemPromoCode(rawCode);
        if (!res.ok) {
          const isEnLang = stateRef.current.lang === 'en';
          const msgMap: Record<string, string> = {
            invalid_promo_code: isEnLang ? 'Invalid promo code format.' : 'Неверный формат промокода.',
            promo_not_found: isEnLang ? 'Promo code not found or inactive.' : 'Промокод не найден или отключён.',
            promo_expired: isEnLang ? 'This promo code has expired.' : 'Срок действия промокода истёк.',
            promo_exhausted: isEnLang ? 'Promo code activation limit reached.' : 'Лимит активаций промокода исчерпан.',
            promo_already_redeemed: isEnLang ? 'You already redeemed this promo code.' : 'Ты уже активировал этот промокод.',
          };
          notify(
            msgMap[res.error || ''] ||
              (isEnLang ? 'Could not redeem promo code.' : 'Не удалось активировать промокод.')
          );
          return false;
        }

        applyServerMutatedState(res.state, res.starsBalance);
        playSfx('reward');
        const parts: string[] = [];
        if ((res.rewardStars || 0) > 0) parts.push(`+${res.rewardStars} ⭐`);
        if ((res.rewardCash || 0) > 0) parts.push(`+$${res.rewardCash}`);
        notify(
          stateRef.current.lang === 'en'
            ? `Promo ${res.code} redeemed! ${parts.join(' ')}`
            : `Промокод ${res.code} активирован! ${parts.join(' ')}`
        );
        return true;
      } finally {
        setPromoBusy(false);
      }
    },
    [applyServerMutatedState, notify, playSfx, promoBusy, sessionReady, setWebAuthMode, setWebAuthOpen, stateRef]
  );

  const startExternalStarsCheckout = useCallback(
    async (sku: DonateSkuDef): Promise<boolean> => {
      if (busyDonateSkuId) return false;
      playSfx('click');

      if (!sessionReady) {
        setWebAuthMode('register');
        setWebAuthOpen(true);
        notify(
          stateRef.current.lang === 'en'
            ? 'Sign in to complete this purchase and save it to your cloud account.'
            : 'Войди в аккаунт, чтобы завершить покупку и сохранить её в облаке.'
        );
        return false;
      }

      if (storeChannel === 'google_play') {
        return false;
      }

      if (telegram.isActive()) {
        setBusyDonateSkuId(sku.id);
        try {
          const res = await createStarsInvoice(sku.id);
          if (res.ok && res.invoiceUrl) {
            const payStatus = await telegram.openInvoice(res.invoiceUrl);
            if (payStatus === 'paid') {
              notify(
                stateRef.current.lang === 'en'
                  ? 'Payment received! Syncing your Telegram Stars reward...'
                  : 'Оплата прошла! Синхронизируем покупку с сервером...'
              );
              const delivered = await pollRemotePurchaseDelivery(
                stateRef.current.donate.totalStarsSpent,
                starsWalletBalance,
                sku.category === 'stars'
                  ? `+${sku.starsCredit ?? sku.stars} ⭐ credited to your balance!`
                  : 'Telegram Stars purchase credited!',
                sku.category === 'stars'
                  ? `Начислено +${sku.starsCredit ?? sku.stars} ⭐ на баланс!`
                  : 'Покупка за Telegram Stars успешно начислена!'
              );
              void refreshStarsWallet();
              if (delivered) setStarsTopUpState({ open: false, forSku: null });
              return delivered;
            } else if (payStatus === 'cancelled') {
              notify(stateRef.current.lang === 'en' ? 'Payment cancelled.' : 'Оплата отменена.');
            } else if (payStatus === 'failed') {
              playSfx('error');
              notify(stateRef.current.lang === 'en' ? 'Telegram Stars payment failed.' : 'Ошибка оплаты Telegram Stars.');
            }
            return false;
          }
          notify(
            stateRef.current.lang === 'en'
              ? `Telegram Stars payments (${getSkuTgStarsPrice(sku.stars)} ⭐ TG) will go live once the bot is connected.`
              : `Оплата за ${getSkuTgStarsPrice(sku.stars)} ⭐ TG заработает сразу после подключения Telegram-бота.`
          );
        } finally {
          setBusyDonateSkuId(null);
        }
        return false;
      }

      if (rubPaymentsEnabled) {
        setBusyDonateSkuId(sku.id);
        try {
          const res = await createYooKassaPayment(sku.id);
          if (!res.ok || !res.confirmationUrl) {
            if (res.error === 'already_owned') {
              notify(stateRef.current.lang === 'en' ? 'You already own this item.' : 'Этот предмет уже куплен.');
            } else if (res.error === 'cash_pack_daily_limit') {
              notify(
                stateRef.current.lang === 'en'
                  ? 'Daily cash pack limit reached.'
                  : 'Дневной лимит наборов кэша исчерпан.'
              );
            } else {
              notify(
                stateRef.current.lang === 'en'
                  ? 'Could not start payment. Try again later.'
                  : 'Не удалось открыть оплату. Попробуй чуть позже.'
              );
            }
            return false;
          }
          const prevSpent = stateRef.current.donate.totalStarsSpent;
          const prevBal = starsWalletBalance;
          await openExternalUrl(res.confirmationUrl);
          notify(
            stateRef.current.lang === 'en'
              ? 'Checking payment status and crediting reward...'
              : 'Проверяем оплату и начисляем покупку...'
          );
          const delivered = await pollRemotePurchaseDelivery(
            prevSpent,
            prevBal,
            sku.category === 'stars'
              ? `Payment confirmed! +${sku.starsCredit ?? sku.stars} ⭐ credited.`
              : 'Payment confirmed! Item credited.',
            sku.category === 'stars'
              ? `Оплата подтверждена! +${sku.starsCredit ?? sku.stars} ⭐ начислено на баланс.`
              : 'Оплата подтверждена! Покупка начислена на аккаунт.'
          );
          void refreshStarsWallet();
          if (delivered) setStarsTopUpState({ open: false, forSku: null });
          return delivered;
        } finally {
          setBusyDonateSkuId(null);
        }
      }

      notify(
        stateRef.current.lang === 'en'
          ? 'YooKassa card/SBP checkout is awaiting final verification and will connect soon. Earn ⭐ via daily ads & promo codes!'
          : 'Оплата через ЮKassa (карта / СБП) на финальном подтверждении и скоро заработает! Пока добирай ⭐ за рекламу и промокоды.'
      );
      return false;
    },
    [
      busyDonateSkuId,
      notify,
      playSfx,
      pollRemotePurchaseDelivery,
      refreshStarsWallet,
      rubPaymentsEnabled,
      sessionReady,
      setWebAuthMode,
      setWebAuthOpen,
      starsWalletBalance,
      stateRef,
      storeChannel,
    ]
  );

  const handleBuyDonateSku = useCallback(
    async (sku: DonateSkuDef) => {
      if (busyDonateSkuId) return;
      playSfx('click');

      if (!sessionReady) {
        setWebAuthMode('register');
        setWebAuthOpen(true);
        notify(
          stateRef.current.lang === 'en'
            ? 'Sign in to unlock items and save them to your cloud account.'
            : 'Войди в аккаунт, чтобы разблокировать предмет и сохранить его в облаке.'
        );
        return;
      }

      if (sku.category === 'stars') {
        await startExternalStarsCheckout(sku);
        return;
      }

      if (starsWalletBalance >= sku.stars) {
        setBusyDonateSkuId(sku.id);
        try {
          if (hasPendingSync()) {
            await flushPendingSync({ keepalive: false });
          }
          const res = await spendInGameStars(sku.id);
          if (res.ok) {
            applyServerMutatedState(res.state, res.starsBalance);
            playSfx('upgrade');
            notify(
              stateRef.current.lang === 'en'
                ? `Unlocked for ${sku.stars} ⭐!`
                : `Куплено за ${sku.stars} ⭐!`
            );
            return;
          }
          if (res.error === 'already_owned') {
            notify(stateRef.current.lang === 'en' ? 'You already own this item.' : 'Этот предмет уже куплен.');
            return;
          }
          if (res.error === 'cash_pack_daily_limit') {
            notify(
              stateRef.current.lang === 'en'
                ? 'Daily cash pack limit reached.'
                : 'Дневной лимит наборов кэша исчерпан.'
            );
            return;
          }
          if (typeof res.starsBalance === 'number') {
            setStarsWalletBalance(res.starsBalance);
          }
          if (res.error === 'insufficient_stars') {
            const serverBal = typeof res.starsBalance === 'number' ? res.starsBalance : starsWalletBalance;
            const missing = Math.max(1, sku.stars - serverBal);
            if (storeChannel === 'google_play') {
              notify(
                stateRef.current.lang === 'en'
                  ? `Need ${missing} more ⭐! Earn free ⭐ from daily ads and promo codes.`
                  : `Не хватает ${missing} ⭐! Получай ⭐ бесплатно за рекламу и промокоды.`
              );
            } else {
              setStarsTopUpState({ open: true, forSku: sku });
            }
            return;
          }
          playSfx('error');
          notify(
            stateRef.current.lang === 'en'
              ? 'Could not complete purchase right now. Check connection and try again.'
              : 'Не удалось завершить покупку. Проверь соединение и попробуй ещё раз.'
          );
        } finally {
          setBusyDonateSkuId(null);
        }
        return;
      }

      if (storeChannel === 'google_play') {
        const missing = Math.max(1, sku.stars - starsWalletBalance);
        notify(
          stateRef.current.lang === 'en'
            ? `Need ${missing} more ⭐! Earn free ⭐ from daily ads and promo codes.`
            : `Не хватает ${missing} ⭐! Получай ⭐ бесплатно за рекламу и промокоды.`
        );
        return;
      }

      setStarsTopUpState({ open: true, forSku: sku });
    },
    [
      applyServerMutatedState,
      busyDonateSkuId,
      notify,
      playSfx,
      sessionReady,
      setWebAuthMode,
      setWebAuthOpen,
      starsWalletBalance,
      startExternalStarsCheckout,
      stateRef,
      storeChannel,
    ]
  );

  return {
    busyDonateSkuId,
    starsWalletBalance,
    dailyAdsUsed,
    dailyAdsLimit,
    adCooldownSec,
    adCountdownSec,
    adBusy,
    promoBusy,
    rubPaymentsEnabled,
    starsTopUpState,
    setStarsTopUpState,
    resetAdLimitsUi,
    refreshStarsWallet,
    handleWatchRewardedAd,
    handleRedeemPromoCode,
    startExternalStarsCheckout,
    handleBuyDonateSku,
  };
}
