import { telegram } from './telegram';

export type StoreChannel = 'google_play' | 'rustore' | 'telegram' | 'web';

declare global {
  interface Window {
    Adsgram?: {
      init: (config: { blockId: string; debug?: boolean }) => {
        show: () => Promise<{ done: boolean; description?: string; state?: string; error?: boolean }>;
      };
    };
    CryptoBomzhAndroidAds?: {
      requestRewardedAd?: (requestId: string) => void;
    };
    __onCryptoBomzhAdResult?: (requestId: string, status: string) => void;
    CryptoBomzhAds?: {
      showRewardedAd?: () => Promise<boolean>;
    };
    Capacitor?: {
      isNativePlatform?: () => boolean;
      getPlatform?: () => string;
    };
  }
}

function isCapacitorNative(): boolean {
  try {
    return Boolean(window.Capacitor?.isNativePlatform?.());
  } catch {
    return false;
  }
}

/**
 * Resolves the active distribution channel.
 * Google Play builds set VITE_STORE_CHANNEL=google_play and NEVER show external payment buttons.
 */
export function getStoreChannel(): StoreChannel {
  if (telegram.isActive()) return 'telegram';
  const envChannel = String(import.meta.env?.VITE_STORE_CHANNEL || '')
    .trim()
    .toLowerCase();
  if (envChannel === 'google_play') return 'google_play';
  if (envChannel === 'rustore') return 'rustore';
  if (isCapacitorNative()) return 'rustore';
  return 'web';
}

export function isGooglePlayBuild(): boolean {
  return getStoreChannel() === 'google_play';
}

const SAFE_TG_URL_RE = /^https:\/\/t\.me\/[A-Za-z0-9_/+?-]{2,120}$/;

/**
 * Returns a validated https://t.me/... community/news channel URL for promo codes & updates.
 * Safe for Google Play (community link only, zero checkout references).
 */
export function getSafeTelegramCommunityUrl(): string {
  const custom = String(import.meta.env?.VITE_TELEGRAM_CHANNEL_URL || '').trim();
  if (custom && SAFE_TG_URL_RE.test(custom)) {
    return custom;
  }
  const botUser = String(import.meta.env?.VITE_TELEGRAM_BOT_USERNAME || '')
    .trim()
    .replace(/^@/, '');
  if (botUser && /^[A-Za-z0-9_]{3,64}$/.test(botUser)) {
    return `https://t.me/${botUser}`;
  }
  return '';
}

type AdsgramController = {
  show: () => Promise<{ done: boolean; description?: string; state?: string; error?: boolean }>;
};

let adsgramScriptPromise: Promise<boolean> | null = null;
const adsgramControllers = new Map<string, AdsgramController>();

function isTelegramAdContext(): boolean {
  if (telegram.isActive()) return true;
  try {
    const w = window as unknown as {
      Telegram?: { WebApp?: { initData?: string; initDataUnsafe?: { user?: unknown } } };
    };
    return Boolean(w?.Telegram?.WebApp?.initData || w?.Telegram?.WebApp?.initDataUnsafe?.user);
  } catch {
    return false;
  }
}

function getConfiguredAdsgramBlockId(): string {
  return String(import.meta.env?.VITE_ADSGRAM_BLOCK_ID || '').trim();
}

function ensureAdsgramScriptLoaded(): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if (window.Adsgram && typeof window.Adsgram.init === 'function') {
    return Promise.resolve(true);
  }
  if (adsgramScriptPromise) return adsgramScriptPromise;

  adsgramScriptPromise = new Promise<boolean>((resolve) => {
    let settled = false;
    const existing = document.querySelector<HTMLScriptElement>('script[data-adsgram-sdk="1"]');
    const script = existing || document.createElement('script');

    const cleanupFailure = (removeElement: boolean) => {
      adsgramScriptPromise = null;
      if (removeElement) {
        try {
          script.remove();
        } catch {
          // ignore DOM removal issues
        }
      }
    };

    const finish = (ok: boolean, removeOnFail = true) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      if (!ok) cleanupFailure(removeOnFail);
      resolve(ok);
    };

    const timer = window.setTimeout(() => {
      const ok = Boolean(window.Adsgram && typeof window.Adsgram.init === 'function');
      finish(ok, !ok);
    }, 8000);

    script.addEventListener(
      'load',
      () => {
        const ok = Boolean(window.Adsgram && typeof window.Adsgram.init === 'function');
        finish(ok, !ok);
      },
      { once: true }
    );
    script.addEventListener(
      'error',
      () => {
        finish(false, true);
      },
      { once: true }
    );

    if (!existing) {
      script.src = 'https://sad.adsgram.ai/js/sad.min.js';
      script.async = true;
      script.dataset.adsgramSdk = '1';
      document.head.appendChild(script);
    }
  });

  return adsgramScriptPromise;
}

function getOrCreateAdsgramController(blockId: string): AdsgramController | null {
  if (!blockId || typeof window === 'undefined' || !window.Adsgram?.init) return null;
  const cached = adsgramControllers.get(blockId);
  if (cached) return cached;
  try {
    const controller = window.Adsgram.init({ blockId });
    adsgramControllers.set(blockId, controller);
    return controller;
  } catch {
    return null;
  }
}

/**
 * Warms up the Adsgram SDK & block controller in Telegram Mini App so rewarded
 * video playback starts immediately inside the user's tap gesture.
 */
export function preloadAdsgramSdk(): void {
  const adsgramBlockId = getConfiguredAdsgramBlockId();
  if (!adsgramBlockId || !isTelegramAdContext()) return;
  void ensureAdsgramScriptLoaded().then((loaded) => {
    if (loaded) {
      getOrCreateAdsgramController(adsgramBlockId);
    }
  });
}

export interface RewardedAdRunResult {
  ok: boolean;
  provider: 'adsgram' | 'native' | 'sponsor_card';
  error?: 'cancelled' | 'no_fill' | 'unavailable';
}

function runAndroidYandexRewardedAd(): Promise<'rewarded' | 'cancelled' | 'no_fill'> {
  return new Promise((resolve) => {
    const bridge = window.CryptoBomzhAndroidAds;
    if (!bridge || typeof bridge.requestRewardedAd !== 'function') {
      resolve('no_fill');
      return;
    }

    const requestId = `ad_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    let settled = false;
    const prevHandler = window.__onCryptoBomzhAdResult;

    const finish = (status: 'rewarded' | 'cancelled' | 'no_fill') => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      if (window.__onCryptoBomzhAdResult === handler) {
        window.__onCryptoBomzhAdResult = prevHandler;
      }
      resolve(status);
    };

    const handler = (cbId: string, status: string) => {
      if (cbId !== requestId) {
        prevHandler?.(cbId, status);
        return;
      }
      if (status === 'rewarded') finish('rewarded');
      else if (status === 'cancelled') finish('cancelled');
      else finish('no_fill');
    };

    const timer = window.setTimeout(() => finish('no_fill'), 90_000);
    window.__onCryptoBomzhAdResult = handler;

    try {
      bridge.requestRewardedAd(requestId);
    } catch {
      finish('no_fill');
    }
  });
}

/**
 * Runs a rewarded ad using the best available SDK for the current platform:
 * - Telegram Mini App + VITE_ADSGRAM_BLOCK_ID -> real Adsgram rewarded video
 * - Android native Yandex Mobile Ads bridge (CryptoBomzhAndroidAds) -> real Yandex RewardedAd
 * - Custom native bridge (CryptoBomzhAds) -> native rewarded video
 * - Web fallback -> 5s interactive sponsor countdown (still capped 5/day on server)
 */
export async function runRewardedAd(options?: {
  onCountdownTick?: (secondsLeft: number) => void;
}): Promise<RewardedAdRunResult> {
  const adsgramBlockId = getConfiguredAdsgramBlockId();

  if (isTelegramAdContext() && adsgramBlockId) {
    const loaded =
      Boolean(window.Adsgram?.init) || (await ensureAdsgramScriptLoaded());
    if (loaded && window.Adsgram) {
      try {
        const controller =
          getOrCreateAdsgramController(adsgramBlockId) ||
          window.Adsgram.init({ blockId: adsgramBlockId });
        const result = await controller.show();
        if (result && result.done && !result.error) {
          return { ok: true, provider: 'adsgram' };
        }
        if (result?.error) {
          adsgramControllers.delete(adsgramBlockId);
          return { ok: false, provider: 'adsgram', error: 'no_fill' };
        }
        return { ok: false, provider: 'adsgram', error: 'cancelled' };
      } catch {
        adsgramControllers.delete(adsgramBlockId);
        return { ok: false, provider: 'adsgram', error: 'no_fill' };
      }
    }
    return { ok: false, provider: 'adsgram', error: 'unavailable' };
  }

  if (
    window.CryptoBomzhAndroidAds &&
    typeof window.CryptoBomzhAndroidAds.requestRewardedAd === 'function'
  ) {
    const status = await runAndroidYandexRewardedAd();
    if (status === 'rewarded') return { ok: true, provider: 'native' };
    if (status === 'cancelled') return { ok: false, provider: 'native', error: 'cancelled' };
    return { ok: false, provider: 'native', error: 'no_fill' };
  }

  if (window.CryptoBomzhAds && typeof window.CryptoBomzhAds.showRewardedAd === 'function') {
    try {
      const completed = await window.CryptoBomzhAds.showRewardedAd();
      return completed
        ? { ok: true, provider: 'native' }
        : { ok: false, provider: 'native', error: 'cancelled' };
    } catch {
      return { ok: false, provider: 'native', error: 'no_fill' };
    }
  }

  // Clean 5-second sponsor countdown fallback on Web / before ad network setup
  for (let sec = 5; sec >= 1; sec -= 1) {
    options?.onCountdownTick?.(sec);
    await new Promise((resolve) => window.setTimeout(resolve, 1000));
  }
  options?.onCountdownTick?.(0);
  return { ok: true, provider: 'sponsor_card' };
}
