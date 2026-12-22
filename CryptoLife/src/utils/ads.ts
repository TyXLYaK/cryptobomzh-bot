import { telegram } from './telegram';

export type StoreChannel = 'google_play' | 'rustore' | 'telegram' | 'web';

export interface AdSsvProof {
  txId: string;
  ts: number;
  sig: string;
}

declare global {
  interface Window {
    CryptoBomzhAndroidAds?: {
      requestRewardedAd?: (requestId: string) => void;
    };
    __onCryptoBomzhAdResult?: (
      requestId: string,
      status: string,
      proof?: AdSsvProof | string | null
    ) => void;
    CryptoBomzhAds?: {
      showRewardedAd?: () => Promise<boolean | { ok: boolean; proof?: AdSsvProof }>;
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

const SAFE_HTTPS_URL_RE = /^https:\/\/[^\s<>"]+$/i;

/**
 * True only when a real rewarded ad SDK bridge is attached
 * (Android Yandex Mobile Ads bridge or a future web SDK bridge).
 */
export function hasNativeRewardedAdBridge(): boolean {
  try {
    if (
      window.CryptoBomzhAndroidAds &&
      typeof window.CryptoBomzhAndroidAds.requestRewardedAd === 'function'
    ) {
      return true;
    }
    if (window.CryptoBomzhAds && typeof window.CryptoBomzhAds.showRewardedAd === 'function') {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Returns a validated direct Android APK download URL if configured in env.
 * Ignores placeholder templates such as "<owner>/<repo>".
 */
export function getSafeApkDownloadUrl(): string {
  const raw = String(import.meta.env?.VITE_APK_DOWNLOAD_URL || '').trim();
  if (!raw || raw.includes('<') || raw.includes('>')) return '';
  return SAFE_HTTPS_URL_RE.test(raw) ? raw : '';
}

export interface RewardedAdRunResult {
  ok: boolean;
  provider: 'native' | 'apk_promo';
  proof?: AdSsvProof;
  error?: 'cancelled' | 'no_fill' | 'unavailable' | 'app_only';
}

function parseAdSsvProof(raw: unknown): AdSsvProof | undefined {
  let obj: unknown = raw;
  if (typeof raw === 'string' && raw.trim()) {
    try {
      obj = JSON.parse(raw);
    } catch {
      return undefined;
    }
  }
  if (!obj || typeof obj !== 'object') return undefined;
  const rec = obj as Record<string, unknown>;
  const txId = typeof rec.txId === 'string' ? rec.txId.trim() : '';
  const ts = typeof rec.ts === 'number' ? rec.ts : Number(rec.ts);
  const sig = typeof rec.sig === 'string' ? rec.sig.trim() : '';
  if (!txId || !Number.isFinite(ts) || ts <= 0 || !sig) return undefined;
  return { txId, ts: Math.trunc(ts), sig };
}

function runAndroidYandexRewardedAd(): Promise<{
  status: 'rewarded' | 'cancelled' | 'no_fill';
  proof?: AdSsvProof;
}> {
  return new Promise((resolve) => {
    const bridge = window.CryptoBomzhAndroidAds;
    if (!bridge || typeof bridge.requestRewardedAd !== 'function') {
      resolve({ status: 'no_fill' });
      return;
    }

    const requestId = `ad_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    let settled = false;
    const prevHandler = window.__onCryptoBomzhAdResult;

    const finish = (status: 'rewarded' | 'cancelled' | 'no_fill', proof?: AdSsvProof) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      if (window.__onCryptoBomzhAdResult === handler) {
        window.__onCryptoBomzhAdResult = prevHandler;
      }
      resolve({ status, proof });
    };

    const handler = (cbId: string, status: string, rawProof?: AdSsvProof | string | null) => {
      if (cbId !== requestId) {
        prevHandler?.(cbId, status, rawProof);
        return;
      }
      if (status === 'rewarded') finish('rewarded', parseAdSsvProof(rawProof));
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
 * - Web / custom bridge (CryptoBomzhAds) -> web ad SDK when attached (supports optional SSV proof)
 * - Plain Web without an ad SDK -> returns app_only so UI invites players to the Android APK
 */
export async function runRewardedAd(_options?: {
  onCountdownTick?: (secondsLeft: number) => void;
}): Promise<RewardedAdRunResult> {
  if (!isRewardedAdsEnabled()) {
    return { ok: false, provider: 'native', error: 'unavailable' };
  }

  if (
    window.CryptoBomzhAndroidAds &&
    typeof window.CryptoBomzhAndroidAds.requestRewardedAd === 'function'
  ) {
    const res = await runAndroidYandexRewardedAd();
    if (res.status === 'rewarded') return { ok: true, provider: 'native', proof: res.proof };
    if (res.status === 'cancelled') return { ok: false, provider: 'native', error: 'cancelled' };
    return { ok: false, provider: 'native', error: 'no_fill' };
  }

  if (window.CryptoBomzhAds && typeof window.CryptoBomzhAds.showRewardedAd === 'function') {
    try {
      const result = await window.CryptoBomzhAds.showRewardedAd();
      if (typeof result === 'boolean') {
        return result
          ? { ok: true, provider: 'native' }
          : { ok: false, provider: 'native', error: 'cancelled' };
      }
      return result?.ok
        ? { ok: true, provider: 'native', proof: parseAdSsvProof(result.proof) }
        : { ok: false, provider: 'native', error: 'cancelled' };
    } catch {
      return { ok: false, provider: 'native', error: 'no_fill' };
    }
  }

  return { ok: false, provider: 'apk_promo', error: 'app_only' };
}
