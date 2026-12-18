import { Capacitor } from '@capacitor/core';

export const APK_OAUTH_REDIRECT_URL = 'com.cryptobomzh.game://auth-callback';
export const CURRENT_APP_VERSION = (import.meta.env.VITE_APP_VERSION || '1.2.0').trim();

export interface ApkUpdateInfo {
  version: string;
  apkUrl: string;
  notesRu?: string;
  notesEn?: string;
}

export function isNativeApp(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export function isNativeAndroidApk(): boolean {
  try {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  } catch {
    return false;
  }
}

function parseVersionParts(raw: string): number[] {
  return String(raw || '')
    .replace(/^v/i, '')
    .split(/[.-]/)
    .map((p) => {
      const n = Number.parseInt(p, 10);
      return Number.isFinite(n) ? n : 0;
    });
}

export function compareVersions(a: string, b: string): number {
  const pa = parseVersionParts(a);
  const pb = parseVersionParts(b);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const va = pa[i] || 0;
    const vb = pb[i] || 0;
    if (va > vb) return 1;
    if (va < vb) return -1;
  }
  return 0;
}

export async function openExternalUrl(url: string): Promise<void> {
  if (!url) return;
  try {
    if (isNativeApp()) {
      const { Browser } = await import('@capacitor/browser');
      await Browser.open({ url });
      return;
    }
  } catch {
    // fallback below
  }
  try {
    const a = document.createElement('a');
    a.href = url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  } catch {
    window.location.assign(url);
  }
}

export async function openOAuthUrl(url: string): Promise<void> {
  if (!url) return;
  try {
    if (isNativeApp()) {
      const { Browser } = await import('@capacitor/browser');
      await Browser.open({ url });
      return;
    }
  } catch {
    // fallback below
  }
  window.location.assign(url);
}

export function extractOAuthAccessTokenFromUrl(rawUrl: string): string | null {
  if (!rawUrl || (!rawUrl.includes('access_token=') && !rawUrl.includes('error='))) return null;
  try {
    const hashIdx = rawUrl.indexOf('#');
    const queryIdx = rawUrl.indexOf('?');
    const fragment = hashIdx >= 0 ? rawUrl.slice(hashIdx + 1) : '';
    const query =
      queryIdx >= 0 ? rawUrl.slice(queryIdx + 1, hashIdx > queryIdx ? hashIdx : undefined) : '';
    const params = new URLSearchParams(fragment || query);
    const accessToken = params.get('access_token');
    return accessToken && accessToken.length >= 20 ? accessToken : null;
  } catch {
    return null;
  }
}

export function subscribeNativeOAuthCallback(
  onAccessToken: (accessToken: string) => void
): () => void {
  if (!isNativeApp()) return () => {};
  let removed = false;
  let listenerHandle: { remove: () => Promise<void> } | null = null;
  void Promise.all([import('@capacitor/app'), import('@capacitor/browser')])
    .then(([{ App }, { Browser }]) => {
      if (removed) return null;
      return App.addListener('appUrlOpen', ({ url }) => {
        const token = extractOAuthAccessTokenFromUrl(url || '');
        if (!token) return;
        void Browser.close().catch(() => {});
        onAccessToken(token);
      });
    })
    .then((handle) => {
      if (!handle) return;
      if (removed) {
        void handle.remove();
      } else {
        listenerHandle = handle;
      }
    })
    .catch(() => {});
  return () => {
    removed = true;
    if (listenerHandle) {
      void listenerHandle.remove();
    }
  };
}

export function subscribeNativePaymentReturn(onPaymentReturn: () => void): () => void {
  if (!isNativeApp()) return () => {};
  let removed = false;
  let listenerHandle: { remove: () => Promise<void> } | null = null;
  void Promise.all([import('@capacitor/app'), import('@capacitor/browser')])
    .then(([{ App }, { Browser }]) => {
      if (removed) return null;
      return App.addListener('appUrlOpen', ({ url }) => {
        const raw = String(url || '');
        if (!raw.includes('yk_pay=') && !raw.includes('pay-return')) return;
        void Browser.close().catch(() => {});
        onPaymentReturn();
      });
    })
    .then((handle) => {
      if (!handle) return;
      if (removed) {
        void handle.remove();
      } else {
        listenerHandle = handle;
      }
    })
    .catch(() => {});
  return () => {
    removed = true;
    if (listenerHandle) {
      void listenerHandle.remove();
    }
  };
}

export async function checkForApkUpdate(): Promise<ApkUpdateInfo | null> {
  if (!isNativeApp()) return null;
  const storeChannel = String(import.meta.env.VITE_STORE_CHANNEL || '')
    .trim()
    .toLowerCase();
  const allowDirectApkUpdate =
    String(import.meta.env.VITE_ALLOW_DIRECT_APK_UPDATE || '').trim() === '1';
  if ((storeChannel === 'rustore' || storeChannel === 'google_play') && !allowDirectApkUpdate) {
    return null;
  }
  const webBase = (import.meta.env.VITE_WEB_APP_URL || '').trim().replace(/\/+$/, '');
  const versionManifestUrl =
    (import.meta.env.VITE_APK_VERSION_URL || '').trim() ||
    (webBase ? `${webBase}/version.json` : '');
  if (!versionManifestUrl) return null;

  try {
    const res = await fetch(`${versionManifestUrl}${versionManifestUrl.includes('?') ? '&' : '?'}t=${Date.now()}`, {
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const data = (await res.json().catch(() => null)) as Partial<ApkUpdateInfo> | null;
    const remoteVer = typeof data?.version === 'string' ? data.version.trim() : '';
    const apkUrl =
      (typeof data?.apkUrl === 'string' && data.apkUrl.trim()) ||
      (import.meta.env.VITE_APK_DOWNLOAD_URL || '').trim();
    if (!remoteVer || !apkUrl) return null;
    if (compareVersions(remoteVer, CURRENT_APP_VERSION) > 0) {
      return {
        version: remoteVer,
        apkUrl,
        notesRu: typeof data?.notesRu === 'string' ? data.notesRu : undefined,
        notesEn: typeof data?.notesEn === 'string' ? data.notesEn : undefined,
      };
    }
    return null;
  } catch {
    return null;
  }
}
