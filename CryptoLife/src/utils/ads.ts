import { telegram } from './telegram';

export type StoreChannel = 'google_play' | 'rustore' | 'telegram' | 'web';

declare global {
  interface Window {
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

/**
 * Rewarded ads are disabled in Telegram Mini App (purchases & promos only)
 * and remain enabled for Android APK (Yandex Mobile Ads) and Web.
 */
export function isRewardedAdsEnabled(channel: StoreChannel = getStoreChannel()): boolean {
  return channel !== 'telegram';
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

export interface RewardedAdRunResult {
  ok: boolean;
  provider: 'native' | 'sponsor_card';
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
 * Runs a rewarded ad using the active platform SDK:
 * - Telegram Mini App -> disabled (returns unavailable)
 * - Android native Yandex Mobile Ads bridge (CryptoBomzhAndroidAds) -> real Yandex RewardedAd
 * - Custom native bridge (CryptoBomzhAds) -> native rewarded video
 * - Web fallback -> 5s interactive sponsor countdown (still capped 5/day on server)
 */
export async function runRewardedAd(options?: {
  onCountdownTick?: (secondsLeft: number) => void;
}): Promise<RewardedAdRunResult> {
  if (!isRewardedAdsEnabled()) {
    return { ok: false, provider: 'native', error: 'unavailable' };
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
