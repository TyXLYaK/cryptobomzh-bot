import { useCallback, useEffect, useRef, useState } from 'react';
import { hydrateState } from '../core/save';
import type { DonateSkuDef } from '../core/donate';
import { AD_REWARD_CONFIG, getSkuTgStarsPrice } from '../core/promosAndAds';
import type { Coin, GameState } from '../types/game';
import { getMaxStress } from '../utils/gameEngine';
import type { SoundKind } from '../utils/soundFx';
import { telegram } from '../utils/telegram';
import {
  discardPendingSync,
  flushPendingSync,
  hasPendingSync,
} from '../utils/api/transport';
import { fetchSavedState } from '../utils/api/authApi';
import {
  checkRobokassaPayment,
  claimAdReward,
  createRobokassaPayment,
  createStarsInvoice,
  fetchStarsWallet,
  redeemPromoCode,
  spendInGameStars,
} from '../utils/api/billingMarketApi';
import { isNativeApp, openExternalUrl } from '../utils/appUpdate';
import {
  getSafeApkDownloadUrl,
  getSafeTelegramCommunityUrl,
  hasNativeRewardedAdBridge,
  isRewardedAdsEnabled,
  runRewardedAd,
  type StoreChannel,
} from '../utils/ads';

const PENDING_ROBOKASSA_KEY = 'cb_pending_robokassa_v1';
const PENDING_ROBOKASSA_TTL_MS = 24 * 60 * 60 * 1000;

export interface PendingRubPayment {
  paymentId: string;
  skuId: string;
  skuTitleRu: string;
  skuTitleEn: string;
  starsCredit: number;
  prevSpent: number;
  prevBal: number;
  createdAtMs: number;
}

function readPendingRubPayment(): PendingRubPayment | null {
  try {
    const raw = localStorage.getItem(PENDING_ROBOKASSA_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingRubPayment> | null;
    if (
      !parsed ||
      typeof parsed.paymentId !== 'string' ||
      !/^[A-Za-z0-9_-]{3,80}$/.test(parsed.paymentId) ||
      typeof parsed.skuId !== 'string' ||
      !parsed.skuId
    ) {
      localStorage.removeItem(PENDING_ROBOKASSA_KEY);
      return null;
    }
    const createdAtMs = Number(parsed.createdAtMs) || 0;
    if (createdAtMs <= 0 || Date.now() - createdAtMs > PENDING_ROBOKASSA_TTL_MS) {
      localStorage.removeItem(PENDING_ROBOKASSA_KEY);
      return null;
    }
    return {
      paymentId: parsed.paymentId,
      skuId: parsed.skuId,
      skuTitleRu: String(parsed.skuTitleRu || parsed.skuId),
      skuTitleEn: String(parsed.skuTitleEn || parsed.skuId),
      starsCredit: Math.max(0, Math.floor(Number(parsed.starsCredit) || 0)),
      prevSpent: Math.max(0, Number(parsed.prevSpent) || 0),
      prevBal: Math.max(0, Number(parsed.prevBal) || 0),
      createdAtMs,
    };
  } catch {
    return null;
  }
}

function writePendingRubPayment(pending: PendingRubPayment | null): void {
  try {
    if (!pending) {
      localStorage.removeItem(PENDING_ROBOKASSA_KEY);
    } else {
      localStorage.setItem(PENDING_ROBOKASSA_KEY, JSON.stringify(pending));
    }
  } catch {
    // ignore storage quota errors
  }
}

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
  const [pendingRubPayment, setPendingRubPayment] = useState<PendingRubPayment | null>(
    () => readPendingRubPayment()
  );
  const [checkingPendingPayment, setCheckingPendingPayment] = useState<boolean>(false);
  const checkingPendingRef = useRef<boolean>(false);
  const [starsTopUpState, setStarsTopUpState] = useState<{ open: boolean; forSku: DonateSkuDef | null }>({
    open: false,
    forSku: null,
  });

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
          applyServerMutatedState(remote.state, Number.isFinite(nextStarsBal) ? nextStarsBal : undefined);
          if (Array.isArray(remote.coins) && remote.coins.length > 0) {
            const hydrated = hydrateState({
              state: stateRef.current,
              coins: remote.coins,
            });
            coinsRef.current = hydrated.coins;
            setCoins(hydrated.coins);
            persistLocalOnly(stateRef.current, hydrated.coins);
          }
          playSfx('reward');
          notify(stateRef.current.lang === 'en' ? successEn : successRu);
          return true;
        }
        await new Promise((r) => window.setTimeout(r, 1200));
      }
      return false;
    },
    [applyServerMutatedState, coinsRef, notify, persistLocalOnly, playSfx, setCoins, stateRef]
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

  const setPendingPayment = useCallback((next: PendingRubPayment | null) => {
    writePendingRubPayment(next);
    setPendingRubPayment(next);
  }, []);

  const verifyPendingRubPayment = useCallback(
    async (silent = true): Promise<boolean> => {
      const pending = readPendingRubPayment();
      if (!pending || !sessionReady || checkingPendingRef.current) return false;
      checkingPendingRef.current = true;
      setCheckingPendingPayment(true);
      try {
        const res = await checkRobokassaPayment(pending.paymentId);
        if (res.ok && res.paid && res.credited) {
          if (res.state) {
            applyServerMutatedState(res.state, res.starsBalance);
          } else {
            await pollRemotePurchaseDelivery(
              pending.prevSpent,
              pending.prevBal,
              pending.starsCredit > 0
                ? `Payment confirmed! +${pending.starsCredit} ⭐ credited.`
                : 'Payment confirmed! Item credited.',
              pending.starsCredit > 0
                ? `Оплата подтверждена! +${pending.starsCredit} ⭐ начислено на баланс.`
                : 'Оплата подтверждена! Покупка начислена на аккаунт.'
            );
          }
          setPendingPayment(null);
          setStarsTopUpState({ open: false, forSku: null });
          void refreshStarsWallet();
          if (res.state) {
            playSfx('reward');
            notify(
              stateRef.current.lang === 'en'
                ? pending.starsCredit > 0
                  ? `Payment confirmed! +${pending.starsCredit} ⭐ credited.`
                  : 'Payment confirmed! Item credited.'
                : pending.starsCredit > 0
                  ? `Оплата подтверждена! +${pending.starsCredit} ⭐ начислено на баланс.`
                  : 'Оплата подтверждена! Покупка начислена на аккаунт.'
            );
          }
          return true;
        }

        if (res.ok && res.status === 'canceled') {
          setPendingPayment(null);
          if (!silent) {
            notify(
              stateRef.current.lang === 'en'
                ? 'Payment was canceled or expired.'
                : 'Платёж был отменён или истёк.'
            );
          }
          return false;
        }

        // Fallback check in case webhook already credited state concurrently
        const remote = await fetchSavedState();
        const remoteDonate = (
          remote?.state as { donate?: { totalStarsSpent?: number; starsBalance?: number } } | undefined
        )?.donate;
        const nextSpent = Number(remoteDonate?.totalStarsSpent || 0);
        const nextStarsBal = Number(remoteDonate?.starsBalance || 0);
        if (remote?.state && (nextSpent > pending.prevSpent || nextStarsBal > pending.prevBal)) {
          applyServerMutatedState(remote.state, Number.isFinite(nextStarsBal) ? nextStarsBal : undefined);
          setPendingPayment(null);
          setStarsTopUpState({ open: false, forSku: null });
          void refreshStarsWallet();
          playSfx('reward');
          notify(
            stateRef.current.lang === 'en'
              ? pending.starsCredit > 0
                ? `Payment confirmed! +${pending.starsCredit} ⭐ credited.`
                : 'Payment confirmed! Item credited.'
              : pending.starsCredit > 0
                ? `Оплата подтверждена! +${pending.starsCredit} ⭐ начислено на баланс.`
                : 'Оплата подтверждена! Покупка начислена на аккаунт.'
          );
          return true;
        }

        if (!silent) {
          notify(
            stateRef.current.lang === 'en'
              ? 'Payment is still awaiting confirmation from Robokassa. Try again in a few seconds.'
              : 'Robokassa ещё обрабатывает оплату. Попробуй проверить ещё раз через пару секунд.'
          );
        }
        return false;
      } finally {
        checkingPendingRef.current = false;
        setCheckingPendingPayment(false);
      }
    },
    [
      applyServerMutatedState,
      notify,
      playSfx,
      pollRemotePurchaseDelivery,
      refreshStarsWallet,
      sessionReady,
      setPendingPayment,
      stateRef,
    ]
  );

  const handleRecheckPendingPayment = useCallback(() => {
    void verifyPendingRubPayment(false);
  }, [verifyPendingRubPayment]);

  const handleDismissPendingPayment = useCallback(() => {
    setPendingPayment(null);
  }, [setPendingPayment]);

  // Clean ?yk_pay= / ?pay= return param and verify any pending Robokassa checkout automatically on return/focus
  useEffect(() => {
    if (!sessionReady) return;
    try {
      const url = new URL(window.location.href);
      const hasReturnParam = url.searchParams.has('yk_pay') || url.searchParams.has('pay');
      if (hasReturnParam) {
        url.searchParams.delete('yk_pay');
        url.searchParams.delete('pay');
        window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
        if (readPendingRubPayment()) {
          void verifyPendingRubPayment(false);
        }
      } else if (readPendingRubPayment()) {
        void verifyPendingRubPayment(true);
      }
    } catch {
      if (readPendingRubPayment()) {
        void verifyPendingRubPayment(true);
      }
    }
  }, [sessionReady, verifyPendingRubPayment]);

  useEffect(() => {
    if (!sessionReady || !pendingRubPayment) return;
    const onWake = () => {
      if (document.visibilityState === 'visible') {
        void verifyPendingRubPayment(true);
      }
    };
    document.addEventListener('visibilitychange', onWake);
    window.addEventListener('focus', onWake);
    const pollId = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      if (Date.now() - pendingRubPayment.createdAtMs > 180_000) return;
      void verifyPendingRubPayment(true);
    }, 3000);
    return () => {
      document.removeEventListener('visibilitychange', onWake);
      window.removeEventListener('focus', onWake);
      window.clearInterval(pollId);
    };
  }, [pendingRubPayment, sessionReady, verifyPendingRubPayment]);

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

  const handleWatchRewardedAd = useCallback(async () => {
    if (!isRewardedAdsEnabled(storeChannel)) return;
    if (!hasNativeRewardedAdBridge()) {
      playSfx('nav');
      const apkUrl = getSafeApkDownloadUrl();
      if (apkUrl) {
        void openExternalUrl(apkUrl);
        notify(
          stateRef.current.lang === 'en'
            ? 'Video rewards are available in the Android APK — opening download.'
            : 'Награды за видео доступны в Android APK — открываем загрузку.'
        );
        return;
      }
      const tgUrl = getSafeTelegramCommunityUrl();
      if (tgUrl) {
        void openExternalUrl(tgUrl);
        notify(
          stateRef.current.lang === 'en'
            ? 'Video rewards are in the Android APK — grab the link in our Telegram channel.'
            : 'Награды за видео доступны в Android APK — ссылка есть в нашем Telegram-канале.'
        );
        return;
      }
      notify(
        stateRef.current.lang === 'en'
          ? 'Video rewards are available in the Android APK app.'
          : 'Награды за видео доступны в Android-приложении (APK).'
      );
      return;
    }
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
      const claim = await claimAdReward(adRes.proof);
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
        } else if (claim.error === 'ad_reward_already_claimed') {
          notify(
            stateRef.current.lang === 'en'
              ? 'This ad reward was already claimed.'
              : 'Награда за этот просмотр уже начислена.'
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
      const grantedStars = claim.starsGranted ?? AD_REWARD_CONFIG.rewardStars;
      const grantedFocus = claim.focusGranted ?? AD_REWARD_CONFIG.rewardFocus;
      const grantedStress = claim.stressGranted ?? AD_REWARD_CONFIG.rewardStress;
      // Backwards-compatible fallback: if backend has not yet rolled out stressGranted,
      // apply the +10 calm recovery locally on top of the synced state.
      if (typeof claim.stressGranted !== 'number' && grantedStress > 0) {
        const cur = stateRef.current;
        const nextCalm = Math.min(getMaxStress(cur), Math.round(cur.stress + grantedStress));
        if (nextCalm !== cur.stress) {
          const patched: GameState = { ...cur, stress: nextCalm };
          stateRef.current = patched;
          setState(patched);
          persistLocalOnly(patched, coinsRef.current);
        }
      }
      if (typeof claim.dailyAdsUsed === 'number') setDailyAdsUsed(claim.dailyAdsUsed);
      if (typeof claim.dailyAdsLimit === 'number') setDailyAdsLimit(claim.dailyAdsLimit);
      const cdSec = Math.max(0, Number(claim.cooldownRemainingSec ?? AD_REWARD_CONFIG.cooldownSec) || 0);
      adCooldownTargetMsRef.current = cdSec > 0 ? Date.now() + cdSec * 1000 : 0;
      setAdCooldownSec(cdSec);
      playSfx('reward');
      notify(
        stateRef.current.lang === 'en'
          ? `Reward claimed: +${grantedStars} ⭐, +${grantedFocus} ⚡ & +${grantedStress} 🧠!`
          : `Награда начислена: +${grantedStars} ⭐, +${grantedFocus} ⚡ и +${grantedStress} 🧠!`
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
          const res = await createRobokassaPayment(sku.id, {
            lang: stateRef.current.lang,
            returnToApp: isNativeApp(),
          });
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
          if (res.paymentId) {
            setPendingPayment({
              paymentId: res.paymentId,
              skuId: sku.id,
              skuTitleRu: sku.ruTitle,
              skuTitleEn: sku.enTitle,
              starsCredit: sku.category === 'stars' ? sku.starsCredit ?? sku.stars : 0,
              prevSpent,
              prevBal,
              createdAtMs: Date.now(),
            });
          }
          await openExternalUrl(res.confirmationUrl);
          notify(
            stateRef.current.lang === 'en'
              ? 'Complete payment in the opened window. Reward credits automatically when you return.'
              : 'Заверши оплату в открывшемся окне — награда начислится автоматически после возврата.'
          );
          return true;
        } finally {
          setBusyDonateSkuId(null);
        }
      }

      notify(
        stateRef.current.lang === 'en'
          ? 'Robokassa card/SBP checkout is awaiting final verification and will connect soon. Earn ⭐ via daily ads & promo codes!'
          : 'Оплата через Robokassa (карта / СБП) на финальном подтверждении и скоро заработает! Пока добирай ⭐ за рекламу и промокоды.'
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
      setPendingPayment,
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
    pendingRubPayment,
    checkingPendingPayment,
    starsTopUpState,
    setStarsTopUpState,
    resetAdLimitsUi,
    refreshStarsWallet,
    handleRecheckPendingPayment,
    handleDismissPendingPayment,
    handleWatchRewardedAd,
    handleRedeemPromoCode,
    startExternalStarsCheckout,
    handleBuyDonateSku,
  };
}
