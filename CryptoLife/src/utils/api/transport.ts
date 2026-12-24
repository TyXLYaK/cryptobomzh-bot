// Клиентский транспортный слой для двух независимых VPS-регионов (EU и Москва).
// Игра остаётся local-first: локальное сохранение главное, сервер — фон, лидерборд и мультиплеер.
import type { CoinId } from '../../types/game';

const LEGACY_TOKEN_KEY = 'cryptobomzh_session_v1';
const RU_SESSION_KEY = 'cryptobomzh_session_ru_v1';
const EU_SESSION_KEY = 'cryptobomzh_session_eu_v1';
const BACKEND_PREF_KEY = 'cryptobomzh_backend_pref_v1';
export const SERVER_REGION_KEY = 'cryptobomzh_server_region_v1';
const EU_SAVE_STORAGE_KEY = 'cryptobomzh_save_v5_react';
const RU_SAVE_STORAGE_KEY = 'cryptobomzh_save_ru_v5_react';
const EU_SAVE_OWNER_KEY = 'cryptobomzh_save_owner_eu_v1';
const RU_SAVE_OWNER_KEY = 'cryptobomzh_save_owner_ru_v1';
const BACKEND_PREF_TTL_MS = 12 * 60 * 60 * 1000;
const SYNC_MIN_INTERVAL_MS = 5000;
const FAILOVER_TIMEOUT_MS = 9000;
const REQUEST_TIMEOUT_MS = 12_000;
const LOCAL_API_ROOT = '/api';

export function withDefaultSignal(init?: RequestInit, timeoutMs = REQUEST_TIMEOUT_MS): RequestInit | undefined {
  if (init?.signal) return init;
  if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
    return { ...(init || {}), signal: AbortSignal.timeout(timeoutMs) };
  }
  return init;
}

let lastApiReachableAt = 0;
let offlinePreviewDetected = false;
const apiReachableListeners = new Set<() => void>();

export function isOfflinePreviewDetected(): boolean {
  return offlinePreviewDetected;
}

export function subscribeApiReachable(listener: () => void): () => void {
  apiReachableListeners.add(listener);
  return () => {
    apiReachableListeners.delete(listener);
  };
}

export function getLastApiReachableAt(): number {
  return lastApiReachableAt;
}

export function noteApiResponseReachable(res: Response): Response {
  if (res && res.headers?.get('x-offline-preview') === '1') {
    offlinePreviewDetected = true;
    return res;
  }
  if (res && res.status < 500) {
    lastApiReachableAt = Date.now();
    for (const listener of apiReachableListeners) {
      try {
        listener();
      } catch {
        // ignore listener errors
      }
    }
  }
  return res;
}

export type ServerRegion = 'ru' | 'eu';

function sanitizeServerBaseUrl(raw: string | undefined): string {
  const trimmed = (raw || '').trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    const isHttps = parsed.protocol === 'https:';
    const isLocalHttp =
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');
    if (!isHttps && !isLocalHttp) return '';
    return `${parsed.origin}${parsed.pathname}`.replace(/\/+$/, '');
  } catch {
    return '';
  }
}

function isSameHostname(urlA: string, urlB: string): boolean {
  if (!urlA || !urlB) return false;
  try {
    return new URL(urlA).hostname.toLowerCase() === new URL(urlB).hostname.toLowerCase();
  } catch {
    return false;
  }
}

function isMoscowHost(url: string, ruServerUrl: string): boolean {
  if (!url) return false;
  if (isSameHostname(url, ruServerUrl)) return true;
  try {
    const host = new URL(url).hostname.toLowerCase();
    return host === 'ru.cryptohobo.ru' || host === 'cryptohobo.ru' || host === 'www.cryptohobo.ru';
  } catch {
    return false;
  }
}

const PRIMARY_EU_SERVER_URL = sanitizeServerBaseUrl(
  import.meta.env.VITE_EU_SERVER_URL || import.meta.env.VITE_SUPABASE_URL
);
const RAW_EU_FALLBACK_URL = sanitizeServerBaseUrl(
  import.meta.env.VITE_EU_FALLBACK_URL || import.meta.env.VITE_SUPABASE_FALLBACK_URL
);

const DEFAULT_PROD_RU_SERVER_URL = 'https://ru.cryptohobo.ru';

function detectRuServerUrl(hasPrimaryEu: boolean): string {
  const explicit = sanitizeServerBaseUrl(import.meta.env.VITE_RU_SERVER_URL);
  if (explicit) return explicit;
  try {
    if (typeof window !== 'undefined' && window.location.hostname === 'ru.cryptohobo.ru' && window.location.origin) {
      return window.location.origin;
    }
  } catch {
    // ignore
  }
  if (hasPrimaryEu || RAW_EU_FALLBACK_URL) {
    return DEFAULT_PROD_RU_SERVER_URL;
  }
  return '';
}

export const RU_SERVER_URL = detectRuServerUrl(Boolean(PRIMARY_EU_SERVER_URL));
const EU_FALLBACK_URL =
  RAW_EU_FALLBACK_URL && !isMoscowHost(RAW_EU_FALLBACK_URL, RU_SERVER_URL)
    ? RAW_EU_FALLBACK_URL
    : '';
export const EU_SERVER_URLS: string[] = Array.from(
  new Set([PRIMARY_EU_SERVER_URL, EU_FALLBACK_URL].filter(Boolean))
);

export function isRuServerConfigured(): boolean {
  return Boolean(RU_SERVER_URL);
}

export function isEuServerConfigured(): boolean {
  return EU_SERVER_URLS.length > 0;
}

export function getAvailableServerRegions(): ServerRegion[] {
  const list: ServerRegion[] = [];
  if (RU_SERVER_URL) list.push('ru');
  if (EU_SERVER_URLS.length > 0) list.push('eu');
  return list;
}

function isRunningInsideTelegramWebApp(): boolean {
  try {
    const w = window as unknown as {
      Telegram?: { WebApp?: { initData?: string; initDataUnsafe?: { user?: unknown } } };
    };
    return Boolean(w?.Telegram?.WebApp?.initData || w?.Telegram?.WebApp?.initDataUnsafe?.user);
  } catch {
    return false;
  }
}

function detectDefaultServerRegion(): ServerRegion {
  try {
    const saved = localStorage.getItem(SERVER_REGION_KEY);
    if (saved === 'ru' && RU_SERVER_URL) return 'ru';
    if (saved === 'eu' && (EU_SERVER_URLS.length > 0 || !RU_SERVER_URL)) return 'eu';
  } catch {
    // ignore storage errors
  }
  // RuStore flagship channel always defaults to RU (CIS/Russia) server so all RuStore players share one live lobby.
  const storeChannelEnv = String(import.meta.env.VITE_STORE_CHANNEL || '')
    .trim()
    .toLowerCase();
  if (storeChannelEnv === 'rustore' && RU_SERVER_URL && !isRunningInsideTelegramWebApp()) {
    return 'ru';
  }
  // Existing Telegram Mini App users continue seamlessly on EU VPS by default.
  if (isRunningInsideTelegramWebApp() && EU_SERVER_URLS.length > 0) {
    return 'eu';
  }
  if (RU_SERVER_URL) {
    try {
      const lang = (navigator.language || '').toLowerCase();
      if (/^(ru|be|uk|kk|uz|ky)\b/.test(lang)) {
        return 'ru';
      }
    } catch {
      // ignore
    }
    if (EU_SERVER_URLS.length === 0) return 'ru';
  }
  return 'eu';
}

export function hasExplicitServerRegionChoice(): boolean {
  try {
    const saved = localStorage.getItem(SERVER_REGION_KEY);
    return saved === 'ru' || saved === 'eu';
  } catch {
    return false;
  }
}

export function getServerRegionLabel(region: ServerRegion, lang: 'ru' | 'en'): string {
  if (region === 'ru') {
    return lang === 'en' ? 'CIS / Russia' : 'СНГ/Россия';
  }
  return lang === 'en' ? 'Europe / USA' : 'Европа / США';
}

export function getActiveSaveStorageKey(region: ServerRegion = sessionState.activeServerRegion): string {
  return region === 'ru' ? RU_SAVE_STORAGE_KEY : EU_SAVE_STORAGE_KEY;
}

export function getSaveOwnerStorageKey(region: ServerRegion = sessionState.activeServerRegion): string {
  return region === 'ru' ? RU_SAVE_OWNER_KEY : EU_SAVE_OWNER_KEY;
}

export function getLocalSaveOwnerUserId(region: ServerRegion = sessionState.activeServerRegion): number | null {
  try {
    const raw = localStorage.getItem(getSaveOwnerStorageKey(region));
    if (!raw) return null;
    const n = Number(raw);
    return Number.isSafeInteger(n) && n > 0 ? n : null;
  } catch {
    return null;
  }
}

export function setLocalSaveOwnerUserId(
  uid: number | null,
  region: ServerRegion = sessionState.activeServerRegion
): void {
  try {
    const key = getSaveOwnerStorageKey(region);
    if (uid && Number.isSafeInteger(uid) && uid > 0) {
      localStorage.setItem(key, String(uid));
    } else {
      localStorage.removeItem(key);
    }
  } catch {
    // ignore storage errors
  }
}

function loadInitialEuUrlIndex(): number {
  if (EU_SERVER_URLS.length <= 1) return 0;
  try {
    const raw = localStorage.getItem(BACKEND_PREF_KEY);
    if (!raw) return 0;
    const parsed = JSON.parse(raw) as { url?: unknown; ts?: unknown };
    if (
      typeof parsed.url === 'string' &&
      typeof parsed.ts === 'number' &&
      Date.now() - parsed.ts < BACKEND_PREF_TTL_MS
    ) {
      const idx = EU_SERVER_URLS.indexOf(parsed.url);
      if (idx >= 0) return idx;
    }
  } catch {
    // ignore storage errors
  }
  return 0;
}

export function setActiveEuUrlIndex(idx: number): void {
  if (idx < 0 || idx >= EU_SERVER_URLS.length) return;
  sessionState.activeEuUrlIndex = idx;
  if (EU_SERVER_URLS.length <= 1) return;
  try {
    if (idx === 0) {
      localStorage.removeItem(BACKEND_PREF_KEY);
    } else {
      localStorage.setItem(
        BACKEND_PREF_KEY,
        JSON.stringify({ url: EU_SERVER_URLS[idx], ts: Date.now() })
      );
    }
  } catch {
    // ignore storage errors
  }
}

export type LeaderboardScope = 'season' | 'all';

export interface LeaderRow {
  id: string;
  nick: string;
  avatar: string;
  nameStyleId?: string;
  tag: string;
  points: number;
  netWorth?: number;
  isPlayer: boolean;
  isOnline?: boolean;
  lastSeenAt?: string | null;
}

export interface LeaderboardSnapshot {
  rows: LeaderRow[];
  totalPlayers: number;
  myRank: number | null;
  myEntry: LeaderRow | null;
}

export interface SyncPayload {
  state: unknown;
  coins: unknown;
}

export interface OfflineLimitFillNotice {
  orderId: string;
  coinId: CoinId;
  side: 'buy' | 'sell';
  qty: number;
  effectivePrice: number;
  pnlUsd: number | null;
  targetPrice?: number;
  fillPrice?: number;
  feeRate?: number;
  feeUsd?: number;
  isMarketable?: boolean;
  totalUsd?: number;
}

export interface OfflineFuturesCloseNotice {
  coinId: CoinId;
  side: 'long' | 'short';
  leverage: number;
  closePrice: number;
  reasonCode: 'liq' | 'tp' | 'sl';
  closeReason: string;
  pnlUsd: number;
}

export interface RemoteSave {
  state: Record<string, unknown>;
  coins: Array<{ id: CoinId; price: number; prevPrice: number; history: number[] }>;
  updated_at: string;
}

export interface PersistedSessionData {
  token: string;
  userId: number | null;
  email: string | null;
  displayName: string | null;
  provider: 'telegram' | 'google' | 'email' | null;
  referralCode: string | null;
  nicknameChangesLeft: number;
  isAdmin: boolean;
  mode: 'dev' | 'prod' | null;
  savedAtMs: number;
}

export function getSessionStorageKey(region: ServerRegion = sessionState.activeServerRegion): string {
  return region === 'ru' ? RU_SESSION_KEY : EU_SESSION_KEY;
}

export function readPersistedSession(region: ServerRegion): PersistedSessionData | null {
  try {
    const raw = localStorage.getItem(getSessionStorageKey(region));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedSessionData>;
    if (!parsed || typeof parsed.token !== 'string' || !parsed.token.trim()) return null;
    const uid = Number(parsed.userId);
    const provider =
      parsed.provider === 'telegram' || parsed.provider === 'google' || parsed.provider === 'email'
        ? parsed.provider
        : null;
    return {
      token: parsed.token,
      userId: Number.isSafeInteger(uid) && uid > 0 ? uid : null,
      email: typeof parsed.email === 'string' && parsed.email ? parsed.email : null,
      displayName: typeof parsed.displayName === 'string' && parsed.displayName ? parsed.displayName : null,
      provider,
      referralCode: typeof parsed.referralCode === 'string' && parsed.referralCode ? parsed.referralCode : null,
      nicknameChangesLeft:
        typeof parsed.nicknameChangesLeft === 'number'
          ? Math.max(0, Math.min(1, Math.trunc(parsed.nicknameChangesLeft)))
          : 1,
      isAdmin: Boolean(parsed.isAdmin),
      mode: parsed.mode === 'dev' || parsed.mode === 'prod' ? parsed.mode : null,
      savedAtMs: typeof parsed.savedAtMs === 'number' ? parsed.savedAtMs : 0,
    };
  } catch {
    return null;
  }
}

export interface SyncViolationInfo {
  error: string;
  reason?: string;
  banned?: boolean;
  strikes?: number;
  serverState?: Record<string, unknown> | null;
  serverCoins?: unknown[] | null;
}

try {
  localStorage.removeItem(LEGACY_TOKEN_KEY);
} catch {
  // ignore storage restrictions
}

export const sessionState = {
  activeServerRegion: detectDefaultServerRegion() as ServerRegion,
  activeEuUrlIndex: loadInitialEuUrlIndex(),
  token: null as string | null,
  serverMode: null as 'dev' | 'prod' | null,
  serverReferralCode: null as string | null,
  authUserId: null as number | null,
  authEmail: null as string | null,
  authDisplayName: null as string | null,
  authProvider: null as 'telegram' | 'google' | 'email' | null,
  authNicknameChangesLeft: 1,
  authIsNewAccount: false,
  authIsAdmin: false,
  initialAuthSave: null as RemoteSave | null,
  initialOfflineLimitFills: [] as OfflineLimitFillNotice[],
  initialOfflineFuturesClose: null as OfflineFuturesCloseNotice | null,
  pending: null as SyncPayload | null,
  flushTimer: null as number | null,
  lastFlushAt: 0,
  inFlightSyncPromise: null as Promise<boolean> | null,
  syncViolationHandler: null as ((info: SyncViolationInfo) => void) | null,
};

export function getSessionToken(): string | null {
  return sessionState.token;
}

export function normalizeRemoteSave(raw: unknown): RemoteSave | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Partial<RemoteSave>;
  if (!obj.state || typeof obj.state !== 'object' || Array.isArray(obj.state)) {
    return null;
  }
  return {
    state: obj.state as Record<string, unknown>,
    coins: Array.isArray(obj.coins) ? obj.coins : [],
    updated_at: typeof obj.updated_at === 'string' && obj.updated_at ? obj.updated_at : new Date().toISOString(),
  };
}

export function consumeInitialAuthSave(): RemoteSave | null {
  const s = sessionState.initialAuthSave;
  sessionState.initialAuthSave = null;
  return s;
}

export function consumeInitialOfflineLimitFills(): OfflineLimitFillNotice[] {
  const list = sessionState.initialOfflineLimitFills;
  sessionState.initialOfflineLimitFills = [];
  return list;
}

export function consumeInitialOfflineFuturesClose(): OfflineFuturesCloseNotice | null {
  const v = sessionState.initialOfflineFuturesClose;
  sessionState.initialOfflineFuturesClose = null;
  return v;
}

export function writePersistedSession(region: ServerRegion = sessionState.activeServerRegion): void {
  if (!sessionState.token) return;
  try {
    const data: PersistedSessionData = {
      token: sessionState.token,
      userId: sessionState.authUserId,
      email: sessionState.authEmail,
      displayName: sessionState.authDisplayName,
      provider: sessionState.authProvider,
      referralCode: sessionState.serverReferralCode,
      nicknameChangesLeft: sessionState.authNicknameChangesLeft,
      isAdmin: sessionState.authIsAdmin,
      mode: sessionState.serverMode,
      savedAtMs: Date.now(),
    };
    localStorage.setItem(getSessionStorageKey(region), JSON.stringify(data));
  } catch {
    // ignore storage quota errors
  }
}

function hydrateSessionFromStorage(region: ServerRegion): void {
  const saved = readPersistedSession(region);
  if (!saved) return;
  sessionState.token = saved.token;
  sessionState.authUserId = saved.userId;
  sessionState.authEmail = saved.email;
  sessionState.authDisplayName = saved.displayName;
  sessionState.authProvider = saved.provider;
  sessionState.serverReferralCode = saved.referralCode;
  sessionState.authNicknameChangesLeft = saved.nicknameChangesLeft;
  sessionState.authIsAdmin = saved.isAdmin;
  sessionState.serverMode = saved.mode;
  sessionState.authIsNewAccount = false;
}

hydrateSessionFromStorage(sessionState.activeServerRegion);

export function getSelectedServerRegion(): ServerRegion {
  return sessionState.activeServerRegion;
}

export function getActiveServerBaseUrl(): string {
  if (sessionState.activeServerRegion === 'ru' && RU_SERVER_URL) {
    return RU_SERVER_URL;
  }
  return EU_SERVER_URLS[sessionState.activeEuUrlIndex] || EU_SERVER_URLS[0] || '';
}

export function buildApiEndpoint(baseUrl: string, path: string): string {
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  if (!baseUrl) return `${LOCAL_API_ROOT}${cleanPath}`;
  return `${baseUrl}/api${cleanPath}`;
}

function isGatewayFailoverStatus(status: number): boolean {
  return status === 502 || status === 503 || status === 504 || (status >= 520 && status <= 526);
}

export async function fetchWithFailoverTimeout(
  url: string,
  init: RequestInit | undefined,
  useTimeout: boolean
): Promise<Response> {
  if (!useTimeout || typeof AbortController === 'undefined' || init?.signal) {
    return fetch(url, withDefaultSignal(init));
  }
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), FAILOVER_TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    window.clearTimeout(timer);
  }
}

export async function apiFetch(path: string, init?: RequestInit): Promise<Response> {
  if (sessionState.activeServerRegion === 'ru' && RU_SERVER_URL) {
    return noteApiResponseReachable(
      await fetch(buildApiEndpoint(RU_SERVER_URL, path), withDefaultSignal(init))
    );
  }
  if (EU_SERVER_URLS.length === 0) {
    if (offlinePreviewDetected) {
      return new Response(JSON.stringify({ ok: false, error: 'offline_preview' }), {
        status: 503,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'X-Offline-Preview': '1',
        },
      });
    }
    return noteApiResponseReachable(
      await fetch(buildApiEndpoint('', path), withDefaultSignal(init))
    );
  }
  const primaryIdx = sessionState.activeEuUrlIndex;
  const hasFallback = EU_SERVER_URLS.length > 1;
  try {
    const res = await fetchWithFailoverTimeout(
      buildApiEndpoint(EU_SERVER_URLS[primaryIdx], path),
      init,
      hasFallback
    );
    if (!hasFallback || !isGatewayFailoverStatus(res.status)) {
      return noteApiResponseReachable(res);
    }
    const altIdx = (primaryIdx + 1) % EU_SERVER_URLS.length;
    try {
      const altRes = await fetchWithFailoverTimeout(
        buildApiEndpoint(EU_SERVER_URLS[altIdx], path),
        init,
        true
      );
      if (!isGatewayFailoverStatus(altRes.status)) {
        setActiveEuUrlIndex(altIdx);
      }
      return noteApiResponseReachable(altRes);
    } catch {
      return noteApiResponseReachable(res);
    }
  } catch (primaryErr) {
    if (!hasFallback) throw primaryErr;
    const altIdx = (primaryIdx + 1) % EU_SERVER_URLS.length;
    const altRes = await fetchWithFailoverTimeout(
      buildApiEndpoint(EU_SERVER_URLS[altIdx], path),
      init,
      true
    );
    if (!isGatewayFailoverStatus(altRes.status)) {
      setActiveEuUrlIndex(altIdx);
    }
    return noteApiResponseReachable(altRes);
  }
}

export function authJsonHeaders(extra?: Record<string, string>): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    ...(sessionState.token ? { Authorization: `Bearer ${sessionState.token}` } : {}),
    ...(extra || {}),
  };
}

export async function request(path: string, init: RequestInit = {}): Promise<any | null> {
  try {
    const res = await apiFetch(path, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(sessionState.token ? { Authorization: `Bearer ${sessionState.token}` } : {}),
        ...(init.headers || {}),
      },
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null; // сервер недоступен — игра продолжает работать локально
  }
}

export async function probeServerHealth(timeoutMs = 5000): Promise<boolean> {
  let controller: AbortController | null = null;
  let timer: number | undefined;
  try {
    let signal: AbortSignal | undefined;
    if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
      signal = AbortSignal.timeout(timeoutMs);
    } else if (typeof AbortController !== 'undefined') {
      controller = new AbortController();
      timer = window.setTimeout(() => controller?.abort(), timeoutMs);
      signal = controller.signal;
    }
    const res = await apiFetch('/health', {
      method: 'GET',
      cache: 'no-store',
      ...(signal ? { signal } : {}),
    });
    return res.status < 500;
  } catch {
    return false;
  } finally {
    if (timer !== undefined) window.clearTimeout(timer);
  }
}

export function isBackendConfigured(): boolean {
  if (sessionState.activeServerRegion === 'ru') return Boolean(RU_SERVER_URL);
  return EU_SERVER_URLS.length > 0;
}

export function getActiveBackendUrl(): string {
  return getActiveServerBaseUrl();
}

export function getServerMode(): 'dev' | 'prod' | null {
  return sessionState.serverMode;
}

export function getServerReferralCode(): string | null {
  return sessionState.serverReferralCode;
}

export function getAuthUserId(): number | null {
  return sessionState.authUserId;
}

export function getAuthEmail(): string | null {
  return sessionState.authEmail;
}

export function getAuthDisplayName(): string | null {
  return sessionState.authDisplayName;
}

export function getAuthProvider(): 'telegram' | 'google' | 'email' | null {
  return sessionState.authProvider;
}

export function getNicknameChangesLeft(): number {
  return sessionState.authNicknameChangesLeft;
}

export function getAuthIsNewAccount(): boolean {
  return sessionState.authIsNewAccount;
}

export function getIsAdmin(): boolean {
  return sessionState.authIsAdmin;
}

export function hasSession(): boolean {
  return sessionState.token != null;
}

export interface ActiveWsConfig {
  url: string;
  token: string;
  region: ServerRegion;
}

export function isWsSupportedForActiveServer(): boolean {
  return typeof window !== 'undefined';
}

export function getActiveWsConfig(): ActiveWsConfig | null {
  if (!sessionState.token) return null;
  const baseUrl = getActiveServerBaseUrl();
  if (!baseUrl) {
    if (typeof window === 'undefined' || !window.location?.host) return null;
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return {
      url: `${proto}//${window.location.host}/api/ws`,
      token: sessionState.token,
      region: sessionState.activeServerRegion,
    };
  }
  try {
    const parsed = new URL(baseUrl);
    const wsProto = parsed.protocol === 'https:' ? 'wss:' : 'ws:';
    const basePath = parsed.pathname.replace(/\/+$/, '');
    return {
      url: `${wsProto}//${parsed.host}${basePath}/api/ws`,
      token: sessionState.token,
      region: sessionState.activeServerRegion,
    };
  } catch {
    return null;
  }
}

export function clearSession(clearPersisted = true): void {
  sessionState.token = null;
  sessionState.authUserId = null;
  sessionState.authEmail = null;
  sessionState.authDisplayName = null;
  sessionState.authProvider = null;
  sessionState.authNicknameChangesLeft = 1;
  sessionState.authIsNewAccount = false;
  sessionState.authIsAdmin = false;
  sessionState.initialAuthSave = null;
  sessionState.initialOfflineLimitFills = [];
  sessionState.initialOfflineFuturesClose = null;
  sessionState.serverReferralCode = null;
  sessionState.pending = null;
  if (sessionState.flushTimer !== null) {
    window.clearTimeout(sessionState.flushTimer);
    sessionState.flushTimer = null;
  }
  if (clearPersisted) {
    try {
      localStorage.removeItem(getSessionStorageKey(sessionState.activeServerRegion));
    } catch {
      // ignore storage errors
    }
  }
}

export function setSelectedServerRegion(region: ServerRegion): ServerRegion {
  const nextRegion: ServerRegion =
    region === 'ru' && RU_SERVER_URL
      ? 'ru'
      : region === 'eu' || !RU_SERVER_URL
        ? 'eu'
        : 'ru';
  if (nextRegion !== sessionState.activeServerRegion) {
    clearSession(false);
    sessionState.serverMode = null;
  }
  sessionState.activeServerRegion = nextRegion;
  try {
    localStorage.setItem(SERVER_REGION_KEY, nextRegion);
  } catch {
    // ignore storage errors
  }
  hydrateSessionFromStorage(nextRegion);
  return sessionState.activeServerRegion;
}

export function setSyncViolationHandler(handler: ((info: SyncViolationInfo) => void) | null): void {
  sessionState.syncViolationHandler = handler;
}

async function postSyncPayload(payload: SyncPayload, keepalive = false): Promise<boolean> {
  const activeToken = sessionState.token;
  const activeRegion = sessionState.activeServerRegion;
  if (!activeToken) return false;
  let networkFailed = false;
  const run = (async () => {
    let body = JSON.stringify(payload);
    if (keepalive && body.length >= 58_000 && Array.isArray(payload.coins)) {
      body = JSON.stringify({
        ...payload,
        coins: payload.coins.map((c) => ({
          ...c,
          history: Array.isArray(c.history) ? c.history.slice(-8) : [],
        })),
      });
    }
    const useKeepalive = keepalive && body.length < 60_000;
    try {
      const res = await apiFetch('/sync', {
        method: 'POST',
        ...(useKeepalive ? { keepalive: true } : {}),
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${activeToken}`,
        },
        body,
      });
      if (sessionState.token !== activeToken || sessionState.activeServerRegion !== activeRegion) {
        return false;
      }
      if (res.status === 422 || res.status === 403) {
        const data = (await res.json().catch(() => null)) as SyncViolationInfo | null;
        if (data?.error === 'integrity_violation' || data?.error === 'account_banned') {
          sessionState.syncViolationHandler?.(data);
        }
        return false;
      }
      if (res.ok) {
        const data = (await res.json().catch(() => null)) as {
          skippedStale?: boolean;
          serverState?: Record<string, unknown> | null;
          serverCoins?: unknown[] | null;
        } | null;
        if (data?.skippedStale && data.serverState && typeof data.serverState === 'object') {
          sessionState.syncViolationHandler?.({
            error: 'admin_sync',
            serverState: data.serverState,
            serverCoins: Array.isArray(data.serverCoins) ? data.serverCoins : [],
          });
        }
        return true;
      }
      if (res.status >= 500) {
        networkFailed = true;
        if (!sessionState.pending && sessionState.token === activeToken && sessionState.activeServerRegion === activeRegion) {
          sessionState.pending = payload;
        }
      }
      return false;
    } catch {
      networkFailed = true;
      if (!sessionState.pending && sessionState.token === activeToken && sessionState.activeServerRegion === activeRegion) {
        sessionState.pending = payload;
      }
      return false;
    }
  })();

  if (keepalive) {
    return run;
  }

  const tracked = run.finally(() => {
    if (sessionState.inFlightSyncPromise === tracked) {
      sessionState.inFlightSyncPromise = null;
    }
    if (
      !networkFailed &&
      sessionState.pending &&
      sessionState.token === activeToken &&
      sessionState.activeServerRegion === activeRegion &&
      sessionState.flushTimer == null
    ) {
      flush();
    }
  });
  sessionState.inFlightSyncPromise = tracked;
  return tracked;
}

export function hasPendingSync(): boolean {
  return sessionState.pending !== null || sessionState.flushTimer !== null || sessionState.inFlightSyncPromise !== null;
}

/** Drops any queued (not yet sent) local sync snapshot when adopting an authoritative server-mutated state. */
export function discardPendingSync(): void {
  sessionState.pending = null;
  if (sessionState.flushTimer != null) {
    window.clearTimeout(sessionState.flushTimer);
    sessionState.flushTimer = null;
  }
}

export async function flushPendingSync(opts?: { keepalive?: boolean; force?: boolean }): Promise<boolean> {
  if (!sessionState.token) return false;
  if (sessionState.flushTimer != null) {
    window.clearTimeout(sessionState.flushTimer);
    sessionState.flushTimer = null;
  }
  const keepalive = Boolean(opts?.keepalive);
  if (keepalive) {
    if (!sessionState.pending) return true;
    const payload = sessionState.pending;
    sessionState.pending = null;
    sessionState.lastFlushAt = Date.now();
    return postSyncPayload(payload, true);
  }
  const recentlyReachable = Date.now() - lastApiReachableAt < 30_000;
  if (!opts?.force && !recentlyReachable && typeof navigator !== 'undefined' && navigator.onLine === false) {
    return false;
  }
  let ok = true;
  let guard = 0;
  while (sessionState.token && (sessionState.inFlightSyncPromise || sessionState.pending) && guard < 8) {
    guard += 1;
    if (sessionState.inFlightSyncPromise) {
      await sessionState.inFlightSyncPromise.catch(() => false);
      continue;
    }
    if (sessionState.pending) {
      const payload = sessionState.pending;
      sessionState.pending = null;
      sessionState.lastFlushAt = Date.now();
      ok = await postSyncPayload(payload, false);
      if (!ok) break;
    }
  }
  return ok;
}

function flush(): void {
  if (!sessionState.pending || !sessionState.token) return;
  const recentlyReachable = Date.now() - lastApiReachableAt < 30_000;
  if (!recentlyReachable && typeof navigator !== 'undefined' && navigator.onLine === false) return;
  if (sessionState.inFlightSyncPromise) return;
  const payload = sessionState.pending;
  sessionState.pending = null;
  sessionState.lastFlushAt = Date.now();
  void postSyncPayload(payload, false);
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  const globalSyncHost = window as unknown as { __cryptobomzhSyncFlushBound?: boolean };
  if (!globalSyncHost.__cryptobomzhSyncFlushBound) {
    globalSyncHost.__cryptobomzhSyncFlushBound = true;
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        void flushPendingSync({ keepalive: true });
      }
    });
    window.addEventListener('pagehide', () => {
      void flushPendingSync({ keepalive: true });
    });
    window.addEventListener('beforeunload', () => {
      void flushPendingSync({ keepalive: true });
    });
  }
}

/** Ставит свежий снимок в очередь; отправка не чаще раз в 5 секунд, строго по порядку, всегда последний. */
export function queueSync(payload: SyncPayload, immediate = false): void {
  if (!sessionState.token) return;
  sessionState.pending = payload;
  if (immediate) {
    if (sessionState.flushTimer != null) {
      window.clearTimeout(sessionState.flushTimer);
      sessionState.flushTimer = null;
    }
    flush();
    return;
  }
  if (sessionState.flushTimer != null) return;
  const since = Date.now() - sessionState.lastFlushAt;
  const delay = since >= SYNC_MIN_INTERVAL_MS ? 0 : SYNC_MIN_INTERVAL_MS - since;
  sessionState.flushTimer = window.setTimeout(() => {
    sessionState.flushTimer = null;
    flush();
  }, delay);
}

/** Immediately pushes the current save snapshot in strict FIFO order and waits for server acknowledgement. */
export async function syncNow(payload: SyncPayload): Promise<boolean> {
  if (!sessionState.token) return false;
  sessionState.pending = payload;
  if (sessionState.flushTimer != null) {
    window.clearTimeout(sessionState.flushTimer);
    sessionState.flushTimer = null;
  }
  return flushPendingSync({ keepalive: false });
}

let lastPresencePingAt = 0;

/** Lightweight presence heartbeat so players stay online even when simulation is paused or tabs are idle. */
export async function pingPresence(force = false): Promise<boolean> {
  if (!sessionState.token) return false;
  const now = Date.now();
  if (!force && now - lastPresencePingAt < 15_000) return true;
  lastPresencePingAt = now;
  try {
    const res = await apiFetch('/presence/ping', {
      method: 'POST',
      headers: authJsonHeaders(),
      body: '{}',
    });
    return res.ok;
  } catch {
    return false;
  }
}
