// Клиентский слой синхронизации с backend.
// Игра остаётся local-first: локальное сохранение главное, сервер — фон и лидерборд.
import type {
  ClanRoleId,
  ClanRoleLabels,
  ClanWeeklyContractsProgress,
  CoinId,
  CopyTraderProfile,
} from '../types/game';
import type { AdminGrantPayload, AdminPlayerRow } from '../core/admin';
import type { AdminTrafficSourcesResponse } from '../core/attribution';
import type { MafiaChatChannel, MafiaRoomSummary, MafiaRoomView } from '../core/mafia';
import type {
  BattleshipRoomSummary,
  BattleshipRoomView,
  BattleshipShip,
  BattleshipSkillId,
} from '../core/battleship';
import type {
  RaceCarClassFilter,
  RaceLapRecordEntry,
  RaceLeaderboardEntry,
  RaceMode,
  RacePaceMode,
  RacePerkId,
  RaceRoomSummary,
  RaceRoomView,
  RaceTireCompound,
  RaceTrackId,
  RaceUpgradeId,
  RaceUpgradesMap,
  RaceWeatherPreset,
} from '../core/race';
import type {
  AuthoritativeMarketCandlesResponse,
  AuthoritativeMarketResponse,
  ChartTimeframe,
} from '../core/marketFeed';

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

function withDefaultSignal(init?: RequestInit, timeoutMs = REQUEST_TIMEOUT_MS): RequestInit | undefined {
  if (init?.signal) return init;
  if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
    return { ...(init || {}), signal: AbortSignal.timeout(timeoutMs) };
  }
  return init;
}

let lastApiReachableAt = 0;
const apiReachableListeners = new Set<() => void>();

export function subscribeApiReachable(listener: () => void): () => void {
  apiReachableListeners.add(listener);
  return () => {
    apiReachableListeners.delete(listener);
  };
}

export function getLastApiReachableAt(): number {
  return lastApiReachableAt;
}

function noteApiResponseReachable(res: Response): Response {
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

function sanitizeSupabaseBaseUrl(raw: string | undefined): string {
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

function isSupabaseManagedHost(url: string): boolean {
  if (!url) return false;
  try {
    const host = new URL(url).hostname.toLowerCase();
    return host.endsWith('.supabase.co') || host.endsWith('.supabase.in');
  } catch {
    return false;
  }
}

const PRIMARY_SUPABASE_URL = sanitizeSupabaseBaseUrl(import.meta.env.VITE_SUPABASE_URL);
const RAW_FALLBACK_SUPABASE_URL = sanitizeSupabaseBaseUrl(import.meta.env.VITE_SUPABASE_FALLBACK_URL);

const DEFAULT_PROD_RU_SERVER_URL = 'https://ru.cryptohobo.ru';

function detectRuServerUrl(hasPrimaryEu: boolean): string {
  const explicit = sanitizeSupabaseBaseUrl(import.meta.env.VITE_RU_SERVER_URL);
  if (explicit) return explicit;
  try {
    if (typeof window !== 'undefined' && window.location.hostname === 'ru.cryptohobo.ru' && window.location.origin) {
      return window.location.origin;
    }
  } catch {
    // ignore
  }
  if (hasPrimaryEu || RAW_FALLBACK_SUPABASE_URL) {
    return DEFAULT_PROD_RU_SERVER_URL;
  }
  return '';
}

const RU_SERVER_URL = detectRuServerUrl(Boolean(PRIMARY_SUPABASE_URL));
const FALLBACK_SUPABASE_URL =
  RAW_FALLBACK_SUPABASE_URL && !isMoscowHost(RAW_FALLBACK_SUPABASE_URL, RU_SERVER_URL)
    ? RAW_FALLBACK_SUPABASE_URL
    : '';
const SUPABASE_URLS: string[] = Array.from(
  new Set([PRIMARY_SUPABASE_URL, FALLBACK_SUPABASE_URL].filter(Boolean))
);

export function isRuServerConfigured(): boolean {
  return Boolean(RU_SERVER_URL);
}

export function isEuServerConfigured(): boolean {
  return SUPABASE_URLS.length > 0;
}

export function getAvailableServerRegions(): ServerRegion[] {
  const list: ServerRegion[] = [];
  if (RU_SERVER_URL) list.push('ru');
  if (SUPABASE_URLS.length > 0) list.push('eu');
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
    if (saved === 'eu' && (SUPABASE_URLS.length > 0 || !RU_SERVER_URL)) return 'eu';
  } catch {
    // ignore storage errors
  }
  // Existing Telegram Mini App users continue seamlessly on Supabase (EU) by default.
  if (isRunningInsideTelegramWebApp() && SUPABASE_URLS.length > 0) {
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
    if (SUPABASE_URLS.length === 0) return 'ru';
  }
  return 'eu';
}

let activeServerRegion: ServerRegion = detectDefaultServerRegion();

export function hasExplicitServerRegionChoice(): boolean {
  try {
    const saved = localStorage.getItem(SERVER_REGION_KEY);
    return saved === 'ru' || saved === 'eu';
  } catch {
    return false;
  }
}

export function getSelectedServerRegion(): ServerRegion {
  return activeServerRegion;
}

export function getServerRegionLabel(region: ServerRegion, lang: 'ru' | 'en'): string {
  if (region === 'ru') {
    return lang === 'en' ? 'Russia / CIS (Moscow)' : 'Россия / СНГ (Москва)';
  }
  return lang === 'en' ? 'Europe / USA' : 'Европа / США';
}

export function getActiveSaveStorageKey(region: ServerRegion = activeServerRegion): string {
  return region === 'ru' ? RU_SAVE_STORAGE_KEY : EU_SAVE_STORAGE_KEY;
}

export function getSaveOwnerStorageKey(region: ServerRegion = activeServerRegion): string {
  return region === 'ru' ? RU_SAVE_OWNER_KEY : EU_SAVE_OWNER_KEY;
}

export function getLocalSaveOwnerUserId(region: ServerRegion = activeServerRegion): number | null {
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
  region: ServerRegion = activeServerRegion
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

function loadInitialBackendUrlIndex(): number {
  if (SUPABASE_URLS.length <= 1) return 0;
  try {
    const raw = localStorage.getItem(BACKEND_PREF_KEY);
    if (!raw) return 0;
    const parsed = JSON.parse(raw) as { url?: unknown; ts?: unknown };
    if (
      typeof parsed.url === 'string' &&
      typeof parsed.ts === 'number' &&
      Date.now() - parsed.ts < BACKEND_PREF_TTL_MS
    ) {
      const idx = SUPABASE_URLS.indexOf(parsed.url);
      if (idx >= 0) return idx;
    }
  } catch {
    // ignore storage errors
  }
  return 0;
}

let activeSupabaseUrlIndex = loadInitialBackendUrlIndex();

function setActiveSupabaseUrlIndex(idx: number): void {
  if (idx < 0 || idx >= SUPABASE_URLS.length) return;
  activeSupabaseUrlIndex = idx;
  if (SUPABASE_URLS.length <= 1) return;
  try {
    if (idx === 0) {
      localStorage.removeItem(BACKEND_PREF_KEY);
    } else {
      localStorage.setItem(
        BACKEND_PREF_KEY,
        JSON.stringify({ url: SUPABASE_URLS[idx], ts: Date.now() })
      );
    }
  } catch {
    // ignore storage errors
  }
}

const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY || '';
const LOCAL_API_ROOT = '/api';

export type LeaderboardScope = 'season' | 'all';

export interface LeaderRow {
  id: string;
  nick: string;
  avatar: string;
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

export interface RemoteSave {
  state: Record<string, unknown>;
  coins: Array<{ id: CoinId; price: number; prevPrice: number; history: number[] }>;
  updated_at: string;
}

interface PersistedSessionData {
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

function getSessionStorageKey(region: ServerRegion = activeServerRegion): string {
  return region === 'ru' ? RU_SESSION_KEY : EU_SESSION_KEY;
}

function readPersistedSession(region: ServerRegion): PersistedSessionData | null {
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

let token: string | null = null;
try {
  localStorage.removeItem(LEGACY_TOKEN_KEY);
} catch {
  // ignore storage restrictions
}

let serverMode: 'dev' | 'prod' | null = null;
let serverReferralCode: string | null = null;
let authUserId: number | null = null;
let authEmail: string | null = null;
let authDisplayName: string | null = null;
let authProvider: 'telegram' | 'google' | 'email' | null = null;
let authNicknameChangesLeft = 1;
let authIsNewAccount = false;
let authIsAdmin = false;
let initialAuthSave: RemoteSave | null = null;
let pending: SyncPayload | null = null;
let flushTimer: number | null = null;
let lastFlushAt = 0;
let inFlightSyncPromise: Promise<boolean> | null = null;

function normalizeRemoteSave(raw: unknown): RemoteSave | null {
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
  const s = initialAuthSave;
  initialAuthSave = null;
  return s;
}

function writePersistedSession(region: ServerRegion = activeServerRegion): void {
  if (!token) return;
  try {
    const data: PersistedSessionData = {
      token,
      userId: authUserId,
      email: authEmail,
      displayName: authDisplayName,
      provider: authProvider,
      referralCode: serverReferralCode,
      nicknameChangesLeft: authNicknameChangesLeft,
      isAdmin: authIsAdmin,
      mode: serverMode,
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
  token = saved.token;
  authUserId = saved.userId;
  authEmail = saved.email;
  authDisplayName = saved.displayName;
  authProvider = saved.provider;
  serverReferralCode = saved.referralCode;
  authNicknameChangesLeft = saved.nicknameChangesLeft;
  authIsAdmin = saved.isAdmin;
  serverMode = saved.mode;
  authIsNewAccount = false;
}

hydrateSessionFromStorage(activeServerRegion);

function getActiveSupabaseBaseUrl(): string {
  if (activeServerRegion === 'ru' && RU_SERVER_URL) {
    return RU_SERVER_URL;
  }
  return SUPABASE_URLS[activeSupabaseUrlIndex] || SUPABASE_URLS[0] || '';
}

function buildEndpointForBase(baseUrl: string, path: string): string {
  if (!baseUrl) return `${LOCAL_API_ROOT}${path}`;
  if (!isSupabaseManagedHost(baseUrl)) {
    return buildStandaloneEndpoint(baseUrl, path);
  }
  const [pathname, queryString = ''] = path.split('?');
  const query = new URLSearchParams(queryString);
  query.set('action', pathname.replace(/^\/+/, ''));
  return `${baseUrl}/functions/v1/game-api?${query.toString()}`;
}

function buildStandaloneEndpoint(baseUrl: string, path: string): string {
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  return `${baseUrl}/api${cleanPath}`;
}

function stripApikeyHeader(init: RequestInit | undefined): RequestInit | undefined {
  if (!init?.headers) return init;
  const nextHeaders = new Headers(init.headers);
  nextHeaders.delete('apikey');
  return { ...init, headers: nextHeaders };
}

function buildInitForBase(baseUrl: string, init: RequestInit | undefined): RequestInit | undefined {
  return isSupabaseManagedHost(baseUrl) ? init : stripApikeyHeader(init);
}

function isGatewayFailoverStatus(status: number): boolean {
  return status === 502 || status === 503 || status === 504 || (status >= 520 && status <= 526);
}

async function fetchWithFailoverTimeout(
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

async function apiFetch(path: string, init?: RequestInit): Promise<Response> {
  if (activeServerRegion === 'ru' && RU_SERVER_URL) {
    return noteApiResponseReachable(
      await fetch(
        buildStandaloneEndpoint(RU_SERVER_URL, path),
        withDefaultSignal(stripApikeyHeader(init))
      )
    );
  }
  if (SUPABASE_URLS.length === 0) {
    return noteApiResponseReachable(
      await fetch(`${LOCAL_API_ROOT}${path}`, withDefaultSignal(init))
    );
  }
  const primaryIdx = activeSupabaseUrlIndex;
  const hasFallback = SUPABASE_URLS.length > 1;
  try {
    const res = await fetchWithFailoverTimeout(
      buildEndpointForBase(SUPABASE_URLS[primaryIdx], path),
      buildInitForBase(SUPABASE_URLS[primaryIdx], init),
      hasFallback
    );
    if (!hasFallback || !isGatewayFailoverStatus(res.status)) {
      return noteApiResponseReachable(res);
    }
    const altIdx = (primaryIdx + 1) % SUPABASE_URLS.length;
    try {
      const altRes = await fetchWithFailoverTimeout(
        buildEndpointForBase(SUPABASE_URLS[altIdx], path),
        buildInitForBase(SUPABASE_URLS[altIdx], init),
        true
      );
      if (!isGatewayFailoverStatus(altRes.status)) {
        setActiveSupabaseUrlIndex(altIdx);
      }
      return noteApiResponseReachable(altRes);
    } catch {
      return noteApiResponseReachable(res);
    }
  } catch (primaryErr) {
    if (!hasFallback) throw primaryErr;
    const altIdx = (primaryIdx + 1) % SUPABASE_URLS.length;
    const altRes = await fetchWithFailoverTimeout(
      buildEndpointForBase(SUPABASE_URLS[altIdx], path),
      buildInitForBase(SUPABASE_URLS[altIdx], init),
      true
    );
    if (!isGatewayFailoverStatus(altRes.status)) {
      setActiveSupabaseUrlIndex(altIdx);
    }
    return noteApiResponseReachable(altRes);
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

export function getActiveBackendUrl(): string {
  return getActiveSupabaseBaseUrl();
}

export function getServerMode(): 'dev' | 'prod' | null {
  return serverMode;
}

export function getServerReferralCode(): string | null {
  return serverReferralCode;
}

export function getAuthUserId(): number | null {
  return authUserId;
}

export function getAuthEmail(): string | null {
  return authEmail;
}

export function getAuthDisplayName(): string | null {
  return authDisplayName;
}

export function getAuthProvider(): 'telegram' | 'google' | 'email' | null {
  return authProvider;
}

export function getNicknameChangesLeft(): number {
  return authNicknameChangesLeft;
}

export function getAuthIsNewAccount(): boolean {
  return authIsNewAccount;
}

export function getIsAdmin(): boolean {
  return authIsAdmin;
}

export function hasSession(): boolean {
  return token != null;
}

export interface ActiveWsConfig {
  url: string;
  token: string;
  region: ServerRegion;
}

export function isWsSupportedForActiveServer(): boolean {
  const baseUrl = getActiveSupabaseBaseUrl();
  if (!baseUrl) return typeof window !== 'undefined';
  return !isSupabaseManagedHost(baseUrl);
}

export function getActiveWsConfig(): ActiveWsConfig | null {
  if (!token) return null;
  const baseUrl = getActiveSupabaseBaseUrl();
  if (!baseUrl) {
    if (typeof window === 'undefined' || !window.location?.host) return null;
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return {
      url: `${proto}//${window.location.host}/api/ws`,
      token,
      region: activeServerRegion,
    };
  }
  if (isSupabaseManagedHost(baseUrl)) {
    return null;
  }
  try {
    const parsed = new URL(baseUrl);
    const wsProto = parsed.protocol === 'https:' ? 'wss:' : 'ws:';
    const basePath = parsed.pathname.replace(/\/+$/, '');
    return {
      url: `${wsProto}//${parsed.host}${basePath}/api/ws`,
      token,
      region: activeServerRegion,
    };
  } catch {
    return null;
  }
}

export function clearSession(clearPersisted = true): void {
  token = null;
  authUserId = null;
  authEmail = null;
  authDisplayName = null;
  authProvider = null;
  authNicknameChangesLeft = 1;
  authIsNewAccount = false;
  authIsAdmin = false;
  initialAuthSave = null;
  serverReferralCode = null;
  pending = null;
  if (flushTimer !== null) {
    window.clearTimeout(flushTimer);
    flushTimer = null;
  }
  if (clearPersisted) {
    try {
      localStorage.removeItem(getSessionStorageKey(activeServerRegion));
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
  if (nextRegion !== activeServerRegion) {
    clearSession(false);
    serverMode = null;
  }
  activeServerRegion = nextRegion;
  try {
    localStorage.setItem(SERVER_REGION_KEY, nextRegion);
  } catch {
    // ignore storage errors
  }
  hydrateSessionFromStorage(nextRegion);
  return activeServerRegion;
}

async function request(path: string, init: RequestInit = {}): Promise<any | null> {
  try {
    const res = await apiFetch(path, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(SUPABASE_ANON_KEY ? { apikey: SUPABASE_ANON_KEY } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(init.headers || {}),
      },
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null; // сервер недоступен — игра продолжает работать локально
  }
}

/** Обмен initData на сессию. Без initData (обычный браузер) сервер выдаёт dev-сессию. */
export async function auth(initData: string, displayName?: string, startParam?: string): Promise<boolean> {
  const body: Record<string, unknown> = {};
  if (initData) {
    body.initData = initData;
  } else {
    body.devUser = { id: 1, username: 'dev_player', displayName: displayName || 'Тестовый Бомж' };
  }
  if (startParam && startParam.trim()) {
    body.startParam = startParam.trim().slice(0, 80);
  }
  try {
    const rawRes = await apiFetch('/auth', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(SUPABASE_ANON_KEY ? { apikey: SUPABASE_ANON_KEY } : {}),
      },
      body: JSON.stringify(body),
    });
    const res = (await rawRes.json().catch(() => null)) as Record<string, unknown> | null;
    if (rawRes.status === 403 && res?.error === 'account_banned') {
      syncViolationHandler?.({
        error: 'account_banned',
        reason: typeof res.reason === 'string' ? res.reason : 'integrity_violation',
        banned: true,
      });
      return false;
    }
    if (!rawRes.ok || !res?.token) return false;
    token = String(res.token);
    serverMode = (res.mode as 'dev' | 'prod') ?? null;
    const u = res.user as { id?: unknown; displayName?: unknown; email?: unknown } | undefined;
    const uid = Number(u?.id);
    authUserId = Number.isSafeInteger(uid) && uid > 0 ? uid : null;
    authDisplayName = typeof u?.displayName === 'string' && u.displayName ? u.displayName : null;
    authEmail = typeof u?.email === 'string' && u.email ? u.email : null;
    authProvider = 'telegram';
    authNicknameChangesLeft =
      typeof res.nicknameChangesLeft === 'number'
        ? Math.max(0, Math.min(1, Math.trunc(res.nicknameChangesLeft)))
        : typeof res.nicknameChanges === 'number'
          ? Math.max(0, 1 - Math.trunc(res.nicknameChanges))
          : 1;
    authIsNewAccount = Boolean(res.isNewAccount);
    authIsAdmin = Boolean(res.isAdmin);
    initialAuthSave = normalizeRemoteSave(res.save);
    if (typeof res.referralCode === 'string' && res.referralCode) {
      serverReferralCode = res.referralCode;
    }
    writePersistedSession(activeServerRegion);
    return true;
  } catch {
    return false;
  }
}

export interface WebAuthResult {
  ok: boolean;
  error?: string;
  reason?: string;
}

function applyWebAuthResponse(
  res: Record<string, unknown>,
  provider: 'telegram' | 'google' | 'email' = 'email'
): boolean {
  if (!res.token) return false;
  token = String(res.token);
  serverMode = (res.mode as 'dev' | 'prod') ?? null;
  const u = res.user as { id?: unknown; displayName?: unknown; email?: unknown } | undefined;
  const uid = Number(u?.id);
  authUserId = Number.isSafeInteger(uid) && uid > 0 ? uid : null;
  authDisplayName = typeof u?.displayName === 'string' && u.displayName ? u.displayName : null;
  authEmail = typeof u?.email === 'string' && u.email ? u.email : null;
  authProvider = provider;
  authNicknameChangesLeft =
    typeof res.nicknameChangesLeft === 'number'
      ? Math.max(0, Math.min(1, Math.trunc(res.nicknameChangesLeft)))
      : typeof res.nicknameChanges === 'number'
        ? Math.max(0, 1 - Math.trunc(res.nicknameChanges))
        : 1;
  authIsNewAccount = Boolean(res.isNewAccount);
  authIsAdmin = Boolean(res.isAdmin);
  initialAuthSave = normalizeRemoteSave(res.save);
  if (typeof res.referralCode === 'string' && res.referralCode) {
    serverReferralCode = res.referralCode;
  }
  writePersistedSession(activeServerRegion);
  return true;
}

export interface SendEmailCodeResult {
  ok: boolean;
  cooldownSec?: number;
  retryAfterSec?: number;
  devCode?: string;
  error?: string;
}

export async function sendWebRegisterCode(params: {
  email: string;
  lang: 'ru' | 'en';
}): Promise<SendEmailCodeResult> {
  try {
    const rawRes = await apiFetch('/auth/send-code', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(SUPABASE_ANON_KEY ? { apikey: SUPABASE_ANON_KEY } : {}),
      },
      body: JSON.stringify({
        email: params.email,
        lang: params.lang,
      }),
    });
    const res = (await rawRes.json().catch(() => null)) as Record<string, unknown> | null;
    if (!rawRes.ok || !res?.ok) {
      return {
        ok: false,
        error: typeof res?.error === 'string' ? res.error : 'email_send_failed',
        retryAfterSec: typeof res?.retryAfterSec === 'number' ? res.retryAfterSec : undefined,
      };
    }
    return {
      ok: true,
      cooldownSec: typeof res.cooldownSec === 'number' ? res.cooldownSec : 60,
      devCode: typeof res.devCode === 'string' ? res.devCode : undefined,
    };
  } catch {
    return { ok: false, error: 'network_error' };
  }
}

export async function registerWebAccount(params: {
  email: string;
  password: string;
  code: string;
  displayName?: string;
  startParam?: string;
}): Promise<WebAuthResult> {
  try {
    const rawRes = await apiFetch('/auth/register', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(SUPABASE_ANON_KEY ? { apikey: SUPABASE_ANON_KEY } : {}),
      },
      body: JSON.stringify({
        email: params.email,
        password: params.password,
        code: params.code,
        displayName: params.displayName || '',
        startParam: params.startParam || '',
      }),
    });
    const res = (await rawRes.json().catch(() => null)) as Record<string, unknown> | null;
    if (!rawRes.ok || !res || !applyWebAuthResponse(res, 'email')) {
      return {
        ok: false,
        error: typeof res?.error === 'string' ? res.error : 'register_failed',
      };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'network_error' };
  }
}

export async function loginWebAccount(params: {
  identifier?: string;
  email?: string;
  password: string;
}): Promise<WebAuthResult> {
  try {
    const ident = (params.identifier ?? params.email ?? '').trim();
    const rawRes = await apiFetch('/auth/login', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(SUPABASE_ANON_KEY ? { apikey: SUPABASE_ANON_KEY } : {}),
      },
      body: JSON.stringify({
        identifier: ident,
        email: ident,
        password: params.password,
      }),
    });
    const res = (await rawRes.json().catch(() => null)) as Record<string, unknown> | null;
    if (rawRes.status === 403 && res?.error === 'account_banned') {
      syncViolationHandler?.({
        error: 'account_banned',
        reason: typeof res.reason === 'string' ? res.reason : 'integrity_violation',
        banned: true,
      });
      return {
        ok: false,
        error: 'account_banned',
        reason: typeof res.reason === 'string' ? res.reason : undefined,
      };
    }
    if (!rawRes.ok || !res || !applyWebAuthResponse(res, 'email')) {
      return {
        ok: false,
        error: typeof res?.error === 'string' ? res.error : 'login_failed',
      };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'network_error' };
  }
}

export interface TelegramLinkStartResult {
  ok: boolean;
  code?: string;
  botUrl?: string;
  error?: string;
}

export async function startTelegramLinkAuth(startParam?: string): Promise<TelegramLinkStartResult> {
  const expectedRegion = activeServerRegion;
  const parseLinkPayload = (rawRes: Response, res: Record<string, unknown> | null): TelegramLinkStartResult => {
    if (!rawRes.ok || !res?.ok || typeof res.code !== 'string' || typeof res.botUrl !== 'string') {
      return {
        ok: false,
        error: typeof res?.error === 'string' ? res.error : 'tg_link_failed',
      };
    }
    return { ok: true, code: res.code, botUrl: res.botUrl };
  };

  try {
    const reqInit: RequestInit = {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(SUPABASE_ANON_KEY ? { apikey: SUPABASE_ANON_KEY } : {}),
      },
      body: JSON.stringify({ startParam: startParam || '' }),
    };
    const rawRes = await apiFetch('/auth/telegram-link/start', reqInit);
    const res = (await rawRes.json().catch(() => null)) as Record<string, unknown> | null;
    let parsed = parseLinkPayload(rawRes, res);
    if (!parsed.ok || !parsed.code) return parsed;

    // If EU mode ever received an `ru_` code (e.g. a fallback URL routed to Moscow VPS),
    // clear any pinned fallback preference and retry primary Supabase directly.
    if (expectedRegion === 'eu' && parsed.code.startsWith('ru_')) {
      setActiveSupabaseUrlIndex(0);
      if (PRIMARY_SUPABASE_URL) {
        try {
          const directRes = await fetch(
            buildEndpointForBase(PRIMARY_SUPABASE_URL, '/auth/telegram-link/start'),
            withDefaultSignal(reqInit)
          );
          const directJson = (await directRes.json().catch(() => null)) as Record<string, unknown> | null;
          parsed = parseLinkPayload(directRes, directJson);
          if (!parsed.ok || !parsed.code) return parsed;
        } catch {
          return { ok: false, error: 'eu_server_misrouted' };
        }
      }
      if (parsed.code.startsWith('ru_')) {
        return { ok: false, error: 'eu_server_misrouted' };
      }
    }

    if (expectedRegion === 'ru' && !parsed.code.startsWith('ru_')) {
      return { ok: false, error: 'ru_server_misrouted' };
    }

    return parsed;
  } catch {
    return { ok: false, error: 'network_error' };
  }
}

export interface TelegramLinkPollResult {
  ok: boolean;
  status: 'pending' | 'approved' | 'expired' | 'error';
  error?: string;
  reason?: string;
}

export async function pollTelegramLinkAuth(code: string): Promise<TelegramLinkPollResult> {
  if (activeServerRegion === 'eu' && code.startsWith('ru_')) {
    return { ok: false, status: 'error', error: 'eu_server_misrouted' };
  }
  if (activeServerRegion === 'ru' && !code.startsWith('ru_')) {
    return { ok: false, status: 'error', error: 'ru_server_misrouted' };
  }
  try {
    const rawRes = await apiFetch('/auth/telegram-link/poll', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(SUPABASE_ANON_KEY ? { apikey: SUPABASE_ANON_KEY } : {}),
      },
      body: JSON.stringify({ code }),
    });
    const res = (await rawRes.json().catch(() => null)) as Record<string, unknown> | null;
    if (rawRes.status === 403 && res?.error === 'account_banned') {
      syncViolationHandler?.({
        error: 'account_banned',
        reason: typeof res.reason === 'string' ? res.reason : 'integrity_violation',
        banned: true,
      });
      return {
        ok: false,
        status: 'error',
        error: 'account_banned',
        reason: typeof res.reason === 'string' ? res.reason : undefined,
      };
    }
    const status = res?.status;
    if (status === 'approved' && res && applyWebAuthResponse(res, 'telegram')) {
      return { ok: true, status: 'approved' };
    }
    if (status === 'pending') return { ok: true, status: 'pending' };
    if (status === 'expired') return { ok: false, status: 'expired' };
    return {
      ok: false,
      status: 'error',
      error: typeof res?.error === 'string' ? res.error : 'poll_failed',
    };
  } catch {
    return { ok: false, status: 'error', error: 'network_error' };
  }
}

export type GoogleOAuthStatus = 'enabled' | 'disabled' | 'not_configured' | 'network_error';

export function isBackendConfigured(): boolean {
  if (activeServerRegion === 'ru') return Boolean(RU_SERVER_URL);
  return SUPABASE_URLS.length > 0;
}

export async function checkGoogleOAuthStatus(): Promise<GoogleOAuthStatus> {
  if (activeServerRegion === 'ru') {
    if (!RU_SERVER_URL) return 'not_configured';
    try {
      const res = await fetch(
        buildStandaloneEndpoint(RU_SERVER_URL, '/auth/providers'),
        withDefaultSignal(undefined, 6000)
      );
      if (!res.ok) return 'network_error';
      const data = (await res.json().catch(() => null)) as { google?: unknown } | null;
      return data?.google === true ? 'enabled' : 'disabled';
    } catch {
      return 'network_error';
    }
  }

  if (SUPABASE_URLS.length === 0) return 'not_configured';
  const order =
    SUPABASE_URLS.length > 1
      ? [activeSupabaseUrlIndex, (activeSupabaseUrlIndex + 1) % SUPABASE_URLS.length]
      : [activeSupabaseUrlIndex];
  for (const idx of order) {
    const candidateBase = SUPABASE_URLS[idx];
    try {
      if (!isSupabaseManagedHost(candidateBase)) {
        const res = await fetchWithFailoverTimeout(
          buildStandaloneEndpoint(candidateBase, '/auth/providers'),
          undefined,
          SUPABASE_URLS.length > 1
        );
        if (!res.ok) continue;
        const data = (await res.json().catch(() => null)) as { google?: unknown } | null;
        if (!data || typeof data.google !== 'boolean') continue;
        setActiveSupabaseUrlIndex(idx);
        return data.google === true ? 'enabled' : 'disabled';
      }
      const res = await fetchWithFailoverTimeout(
        `${candidateBase}/auth/v1/settings`,
        {
          headers: {
            ...(SUPABASE_ANON_KEY ? { apikey: SUPABASE_ANON_KEY } : {}),
          },
        },
        SUPABASE_URLS.length > 1
      );
      if (!res.ok) continue;
      const data = (await res.json().catch(() => null)) as { external?: { google?: unknown } } | null;
      if (!data || typeof data.external !== 'object' || data.external === null) {
        continue;
      }
      setActiveSupabaseUrlIndex(idx);
      return data.external.google === true ? 'enabled' : 'disabled';
    } catch {
      // Try fallback base URL if configured
    }
  }
  return 'network_error';
}

export async function isGoogleOAuthEnabled(): Promise<boolean> {
  return (await checkGoogleOAuthStatus()) === 'enabled';
}

export function buildGoogleOAuthUrl(redirectTo: string): string {
  if (activeServerRegion === 'ru') {
    if (!RU_SERVER_URL) return '';
    return `${RU_SERVER_URL}/api/auth/google/start?redirect_to=${encodeURIComponent(redirectTo)}`;
  }
  const baseUrl = getActiveSupabaseBaseUrl();
  if (!baseUrl) return '';
  if (!isSupabaseManagedHost(baseUrl)) {
    return `${baseUrl}/api/auth/google/start?redirect_to=${encodeURIComponent(redirectTo)}`;
  }
  return `${baseUrl}/auth/v1/authorize?provider=google&prompt=select_account&redirect_to=${encodeURIComponent(redirectTo)}`;
}

export interface ChangeNicknameResult {
  ok: boolean;
  displayName?: string;
  nicknameChangesLeft?: number;
  error?: string;
}

export async function changeAccountNickname(nickname: string): Promise<ChangeNicknameResult> {
  if (!token) return { ok: false, error: 'unauthorized' };
  try {
    const rawRes = await apiFetch('/profile/nickname', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(SUPABASE_ANON_KEY ? { apikey: SUPABASE_ANON_KEY } : {}),
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ nickname }),
    });
    const res = (await rawRes.json().catch(() => null)) as Record<string, unknown> | null;
    if (rawRes.status === 409 && res?.error === 'nickname_limit_reached') {
      authNicknameChangesLeft = 0;
      writePersistedSession(activeServerRegion);
      return { ok: false, error: 'nickname_limit_reached', nicknameChangesLeft: 0 };
    }
    if (!rawRes.ok || !res?.ok || typeof res.displayName !== 'string') {
      return {
        ok: false,
        error: typeof res?.error === 'string' ? res.error : 'nickname_change_failed',
      };
    }
    authDisplayName = res.displayName;
    authNicknameChangesLeft = 0;
    writePersistedSession(activeServerRegion);
    return {
      ok: true,
      displayName: res.displayName,
      nicknameChangesLeft: 0,
    };
  } catch {
    return { ok: false, error: 'network_error' };
  }
}

export async function loginWithGoogleAccessToken(
  accessToken: string,
  startParam?: string
): Promise<WebAuthResult> {
  try {
    const rawRes = await apiFetch('/auth/google', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(SUPABASE_ANON_KEY ? { apikey: SUPABASE_ANON_KEY } : {}),
      },
      body: JSON.stringify({
        accessToken,
        startParam: startParam || '',
      }),
    });
    const res = (await rawRes.json().catch(() => null)) as Record<string, unknown> | null;
    if (rawRes.status === 403 && res?.error === 'account_banned') {
      syncViolationHandler?.({
        error: 'account_banned',
        reason: typeof res.reason === 'string' ? res.reason : 'integrity_violation',
        banned: true,
      });
      return {
        ok: false,
        error: 'account_banned',
        reason: typeof res.reason === 'string' ? res.reason : undefined,
      };
    }
    if (!rawRes.ok || !res || !applyWebAuthResponse(res, 'google')) {
      return {
        ok: false,
        error: typeof res?.error === 'string' ? res.error : 'google_login_failed',
      };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'network_error' };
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

let syncViolationHandler: ((info: SyncViolationInfo) => void) | null = null;

export function setSyncViolationHandler(handler: ((info: SyncViolationInfo) => void) | null): void {
  syncViolationHandler = handler;
}

async function postSyncPayload(payload: SyncPayload, keepalive = false): Promise<boolean> {
  const activeToken = token;
  const activeRegion = activeServerRegion;
  if (!activeToken) return false;
  let networkFailed = false;
  const run = (async () => {
    const body = JSON.stringify(payload);
    const useKeepalive = keepalive && body.length < 60_000;
    try {
      const res = await apiFetch('/sync', {
        method: 'POST',
        ...(useKeepalive ? { keepalive: true } : {}),
        headers: {
          'Content-Type': 'application/json',
          ...(SUPABASE_ANON_KEY ? { apikey: SUPABASE_ANON_KEY } : {}),
          Authorization: `Bearer ${activeToken}`,
        },
        body,
      });
      // Ignore stale responses if the user signed out or switched server regions mid-flight
      if (token !== activeToken || activeServerRegion !== activeRegion) {
        return false;
      }
      if (res.status === 422 || res.status === 403) {
        const data = (await res.json().catch(() => null)) as SyncViolationInfo | null;
        if (data?.error === 'integrity_violation' || data?.error === 'account_banned') {
          syncViolationHandler?.(data);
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
          syncViolationHandler?.({
            error: 'admin_sync',
            serverState: data.serverState,
            serverCoins: Array.isArray(data.serverCoins) ? data.serverCoins : [],
          });
        }
        return true;
      }
      if (res.status >= 500) {
        networkFailed = true;
        if (!pending && token === activeToken && activeServerRegion === activeRegion) {
          pending = payload;
        }
      }
      return false;
    } catch {
      networkFailed = true;
      if (!pending && token === activeToken && activeServerRegion === activeRegion) {
        pending = payload;
      }
      return false; // preserve latest snapshot for reconnect in local-first background sync
    }
  })();

  if (keepalive) {
    return run;
  }

  const tracked = run.finally(() => {
    if (inFlightSyncPromise === tracked) {
      inFlightSyncPromise = null;
    }
    // Strictly drain any newer pending snapshot after a successful request settles (prevents out-of-order DB overwrites)
    if (
      !networkFailed &&
      pending &&
      token === activeToken &&
      activeServerRegion === activeRegion &&
      flushTimer == null
    ) {
      flush();
    }
  });
  inFlightSyncPromise = tracked;
  return tracked;
}

export function hasPendingSync(): boolean {
  return pending !== null || flushTimer !== null || inFlightSyncPromise !== null;
}

/** Drops any queued (not yet sent) local sync snapshot when adopting an authoritative server-mutated state. */
export function discardPendingSync(): void {
  pending = null;
  if (flushTimer != null) {
    window.clearTimeout(flushTimer);
    flushTimer = null;
  }
}

export async function flushPendingSync(opts?: { keepalive?: boolean; force?: boolean }): Promise<boolean> {
  if (!token) return false;
  if (flushTimer != null) {
    window.clearTimeout(flushTimer);
    flushTimer = null;
  }
  const keepalive = Boolean(opts?.keepalive);
  if (keepalive) {
    if (!pending) return true;
    const payload = pending;
    pending = null;
    lastFlushAt = Date.now();
    return postSyncPayload(payload, true);
  }
  const recentlyReachable = Date.now() - lastApiReachableAt < 30_000;
  if (!opts?.force && !recentlyReachable && typeof navigator !== 'undefined' && navigator.onLine === false) {
    return false;
  }
  let ok = true;
  let guard = 0;
  while (token && (inFlightSyncPromise || pending) && guard < 8) {
    guard += 1;
    if (inFlightSyncPromise) {
      await inFlightSyncPromise.catch(() => false);
      continue;
    }
    if (pending) {
      const payload = pending;
      pending = null;
      lastFlushAt = Date.now();
      ok = await postSyncPayload(payload, false);
      if (!ok) break;
    }
  }
  return ok;
}

function flush(): void {
  if (!pending || !token) return;
  const recentlyReachable = Date.now() - lastApiReachableAt < 30_000;
  if (!recentlyReachable && typeof navigator !== 'undefined' && navigator.onLine === false) return;
  // Never start a concurrent /sync POST while one is already in flight; the .finally() hook drains `pending` in order.
  if (inFlightSyncPromise) return;
  const payload = pending;
  pending = null;
  lastFlushAt = Date.now();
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
  if (!token) return;
  pending = payload;
  if (immediate) {
    if (flushTimer != null) {
      window.clearTimeout(flushTimer);
      flushTimer = null;
    }
    flush();
    return;
  }
  if (flushTimer != null) return;
  const since = Date.now() - lastFlushAt;
  // Всегда отправляем асинхронно, чтобы не выполнять сеть во время рендера.
  const delay = since >= SYNC_MIN_INTERVAL_MS ? 0 : SYNC_MIN_INTERVAL_MS - since;
  flushTimer = window.setTimeout(() => {
    flushTimer = null;
    flush();
  }, delay);
}

/** Топ игроков сезона или за всё время с сервера (со списком, общим числом игроков и позицией игрока). */
export async function fetchLeaderboardSnapshot(
  season: number,
  limit = 200,
  scope: LeaderboardScope = 'season'
): Promise<LeaderboardSnapshot | null> {
  const res = await request(`/leaderboard?season=${season}&limit=${limit}&scope=${scope}`);
  if (!res || !Array.isArray(res.rows)) return null;
  const rows = res.rows as LeaderRow[];
  const totalPlayers = Math.max(rows.length, Number(res.totalPlayers) || rows.length);
  const myRank =
    typeof res.myRank === 'number' && Number.isFinite(res.myRank) && res.myRank > 0
      ? Math.trunc(res.myRank)
      : null;
  const myEntry =
    res.myEntry && typeof res.myEntry === 'object' ? (res.myEntry as LeaderRow) : null;
  return { rows, totalPlayers, myRank, myEntry };
}

/** Топ игроков сезона с сервера. null — если сервер недоступен. */
export async function fetchLeaderboard(
  season: number,
  limit = 200,
  scope: LeaderboardScope = 'season'
): Promise<LeaderRow[] | null> {
  const snap = await fetchLeaderboardSnapshot(season, limit, scope);
  return snap ? snap.rows : null;
}

/** Топ-трейдеры из рейтинга для копитрейдинга (реальные игроки + торговая сводка). */
export async function fetchCopyTraders(
  season: number,
  limit = 12
): Promise<CopyTraderProfile[] | null> {
  const res = await request(`/copy-traders?season=${season}&limit=${limit}`);
  return res && Array.isArray(res.traders) ? (res.traders as CopyTraderProfile[]) : null;
}

export interface FetchSavedStateResult {
  ok: boolean;
  save: RemoteSave | null;
  authExpired?: boolean;
}

/** Reads the authenticated player's latest cloud save while distinguishing network errors from empty saves. */
export async function fetchSavedStateWithStatus(): Promise<FetchSavedStateResult> {
  if (!token) return { ok: false, save: null };
  const retryDelaysMs = [0, 350, 900];
  for (let attempt = 0; attempt < retryDelaysMs.length; attempt++) {
    if (!token) return { ok: false, save: null };
    if (retryDelaysMs[attempt] > 0) {
      await new Promise((r) => window.setTimeout(r, retryDelaysMs[attempt]));
      if (!token) return { ok: false, save: null };
    }
    try {
      const rawRes = await apiFetch('/state', {
        headers: {
          'Content-Type': 'application/json',
          ...(SUPABASE_ANON_KEY ? { apikey: SUPABASE_ANON_KEY } : {}),
          Authorization: `Bearer ${token}`,
        },
      });
      if (rawRes.status === 401 || rawRes.status === 403) {
        clearSession(true);
        return { ok: false, save: null, authExpired: true };
      }
      if (!rawRes.ok) {
        if (attempt < retryDelaysMs.length - 1 && rawRes.status >= 500) continue;
        return { ok: false, save: null };
      }
      const res = (await rawRes.json().catch(() => null)) as { save?: unknown } | null;
      if (!res || typeof res !== 'object') return { ok: false, save: null };
      return { ok: true, save: normalizeRemoteSave(res.save) };
    } catch {
      if (attempt < retryDelaysMs.length - 1) continue;
      return { ok: false, save: null };
    }
  }
  return { ok: false, save: null };
}

/** Reads the authenticated player's latest cloud save. */
export async function fetchSavedState(): Promise<RemoteSave | null> {
  const res = await fetchSavedStateWithStatus();
  return res.save;
}

export interface TelegramServerProbeResult {
  reachable: boolean;
  exists: boolean;
  hasSave: boolean;
  day?: number;
  netWorth?: number;
  nick?: string;
  legacyTransferEligible?: boolean;
  migratedFromRegion?: string | null;
}

export async function probeTelegramServerProgress(
  region: ServerRegion,
  initData: string
): Promise<TelegramServerProbeResult> {
  if (!initData) return { reachable: false, exists: false, hasSave: false };
  const euBase = SUPABASE_URLS[0] || '';
  const targetUrl =
    region === 'ru'
      ? RU_SERVER_URL
        ? buildStandaloneEndpoint(RU_SERVER_URL, '/auth/telegram-probe')
        : ''
      : euBase
        ? buildEndpointForBase(euBase, '/auth/telegram-probe')
        : '';
  if (!targetUrl) return { reachable: false, exists: false, hasSave: false };

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? window.setTimeout(() => controller.abort(), 3500) : null;
  try {
    const res = await fetch(targetUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(region === 'eu' && isSupabaseManagedHost(euBase) && SUPABASE_ANON_KEY
          ? { apikey: SUPABASE_ANON_KEY }
          : {}),
      },
      body: JSON.stringify({ initData }),
      ...(controller ? { signal: controller.signal } : {}),
    });
    if (!res.ok) return { reachable: res.status < 500, exists: false, hasSave: false };
    const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (!data?.ok) return { reachable: true, exists: false, hasSave: false };
    return {
      reachable: true,
      exists: Boolean(data.exists),
      hasSave: Boolean(data.hasSave),
      day: typeof data.day === 'number' ? data.day : undefined,
      netWorth: typeof data.netWorth === 'number' ? data.netWorth : undefined,
      nick: typeof data.nick === 'string' ? data.nick : undefined,
      legacyTransferEligible: Boolean(data.legacyTransferEligible),
      migratedFromRegion:
        typeof data.migratedFromRegion === 'string' && data.migratedFromRegion
          ? data.migratedFromRegion
          : null,
    };
  } catch {
    return { reachable: false, exists: false, hasSave: false };
  } finally {
    if (timer !== null) window.clearTimeout(timer);
  }
}

export interface TransferServerProgressResult {
  ok: boolean;
  error?: string;
  save?: RemoteSave;
}

export async function transferProgressFromPeerServer(
  sourceRegion: ServerRegion,
  tgInitData?: string
): Promise<TransferServerProgressResult> {
  if (!token) return { ok: false, error: 'unauthorized' };
  if (sourceRegion === activeServerRegion) return { ok: false, error: 'same_region' };

  let sourceToken = readPersistedSession(sourceRegion)?.token || '';
  if (!sourceToken && tgInitData) {
    const euBase = SUPABASE_URLS[0] || '';
    const sourceUrl =
      sourceRegion === 'ru'
        ? RU_SERVER_URL
          ? buildStandaloneEndpoint(RU_SERVER_URL, '/auth')
          : ''
        : euBase
          ? buildEndpointForBase(euBase, '/auth')
          : '';
    if (sourceUrl) {
      try {
        const authRes = await fetch(
          sourceUrl,
          withDefaultSignal(
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                ...(sourceRegion === 'eu' && isSupabaseManagedHost(euBase) && SUPABASE_ANON_KEY
                  ? { apikey: SUPABASE_ANON_KEY }
                  : {}),
              },
              body: JSON.stringify({ initData: tgInitData }),
            },
            10_000
          )
        );
        const authJson = (await authRes.json().catch(() => null)) as Record<string, unknown> | null;
        if (authRes.ok && typeof authJson?.token === 'string' && authJson.token) {
          sourceToken = authJson.token;
          try {
            const u = authJson.user as { id?: unknown; displayName?: unknown; email?: unknown } | undefined;
            const uid = Number(u?.id);
            localStorage.setItem(
              getSessionStorageKey(sourceRegion),
              JSON.stringify({
                token: sourceToken,
                userId: Number.isSafeInteger(uid) && uid > 0 ? uid : null,
                email: typeof u?.email === 'string' ? u.email : null,
                displayName: typeof u?.displayName === 'string' ? u.displayName : null,
                provider: 'telegram',
                referralCode: typeof authJson.referralCode === 'string' ? authJson.referralCode : null,
                nicknameChangesLeft: 1,
                isAdmin: Boolean(authJson.isAdmin),
                mode: authJson.mode === 'dev' ? 'dev' : 'prod',
                savedAtMs: Date.now(),
              } satisfies PersistedSessionData)
            );
          } catch {
            // ignore storage errors
          }
        }
      } catch {
        // handled below
      }
    }
  }

  if (!sourceToken) {
    return { ok: false, error: 'source_login_required' };
  }

  try {
    const rawRes = await apiFetch('/transfer/import-from-peer', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(SUPABASE_ANON_KEY ? { apikey: SUPABASE_ANON_KEY } : {}),
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        sourceRegion,
        sourceToken,
        ...(SUPABASE_ANON_KEY ? { supabaseAnonKey: SUPABASE_ANON_KEY } : {}),
      }),
    });
    const data = (await rawRes.json().catch(() => null)) as {
      ok?: boolean;
      error?: string;
      save?: RemoteSave;
    } | null;
    if (!rawRes.ok || !data?.ok || !data.save) {
      return {
        ok: false,
        error: typeof data?.error === 'string' ? data.error : 'transfer_failed',
      };
    }
    return { ok: true, save: data.save };
  } catch {
    return { ok: false, error: 'network_error' };
  }
}

export interface RemoteInvitee {
  id: string;
  nick: string;
  avatar: string;
  joinedAtMs: number;
  qualified: boolean;
  rewardClaimed: boolean;
  isOnline?: boolean;
  lastSeenAt?: string | null;
  hidden?: boolean;
  day?: number;
  netWorth?: number;
  tradesCount?: number;
}

/** Binds an inviter's referral code on the backend when online. */
export async function bindReferralRemote(code: string): Promise<{ ok: boolean; error?: string }> {
  if (!token) return { ok: false, error: 'offline' };
  const res = await request('/referral/bind', {
    method: 'POST',
    body: JSON.stringify({ code }),
  });
  if (res?.ok) return { ok: true };
  return { ok: false, error: typeof res?.error === 'string' ? res.error : 'bind_failed' };
}

/** Loads real invited friends from Supabase when authenticated. */
export async function fetchReferralStatus(): Promise<RemoteInvitee[] | null> {
  if (!token) return null;
  const res = await request('/referral/status');
  return res && Array.isArray(res.invitees) ? (res.invitees as RemoteInvitee[]) : null;
}

export interface StarsInvoiceResponse {
  ok: boolean;
  invoiceUrl?: string;
  error?: string;
}

/** Requests a server-signed Telegram Stars (XTR) invoice link for a catalog SKU. */
export async function createStarsInvoice(skuId: string): Promise<StarsInvoiceResponse> {
  if (token) await flushPendingSync();
  try {
    const res = await apiFetch('/stars/create-invoice', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(SUPABASE_ANON_KEY ? { apikey: SUPABASE_ANON_KEY } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ skuId }),
    });
    const data = (await res.json().catch(() => null)) as StarsInvoiceResponse | null;
    if (res.ok && data?.ok && data.invoiceUrl) {
      return { ok: true, invoiceUrl: String(data.invoiceUrl) };
    }
    return { ok: false, error: data?.error || 'stars_not_configured' };
  } catch {
    return { ok: false, error: 'stars_not_configured' };
  }
}

export interface StarsWalletResponse {
  ok: boolean;
  starsBalance: number;
  dailyAdsUsed: number;
  dailyAdsLimit: number;
  adRewardStars: number;
  adRewardFocus: number;
  cooldownRemainingSec: number;
  rubPaymentsEnabled: boolean;
  error?: string;
}

export async function fetchStarsWallet(): Promise<StarsWalletResponse | null> {
  if (!token) return null;
  try {
    const res = await apiFetch('/stars/wallet', {
      method: 'GET',
      headers: {
        ...(SUPABASE_ANON_KEY ? { apikey: SUPABASE_ANON_KEY } : {}),
        Authorization: `Bearer ${token}`,
      },
    });
    const data = (await res.json().catch(() => null)) as Partial<StarsWalletResponse> | null;
    if (res.ok && data?.ok) {
      return {
        ok: true,
        starsBalance: Math.max(0, Number(data.starsBalance) || 0),
        dailyAdsUsed: Math.max(0, Number(data.dailyAdsUsed) || 0),
        dailyAdsLimit: Math.max(1, Number(data.dailyAdsLimit) || 5),
        adRewardStars: Math.max(1, Number(data.adRewardStars) || 5),
        adRewardFocus: Math.max(0, Number(data.adRewardFocus) || 10),
        cooldownRemainingSec: Math.max(0, Number(data.cooldownRemainingSec) || 0),
        rubPaymentsEnabled: Boolean(data.rubPaymentsEnabled),
      };
    }
    return null;
  } catch {
    return null;
  }
}

export interface StarsSpendResponse {
  ok: boolean;
  skuId?: string;
  starsBalance?: number;
  state?: Record<string, unknown>;
  error?: string;
}

export async function spendInGameStars(skuId: string): Promise<StarsSpendResponse> {
  if (!token) return { ok: false, error: 'unauthorized' };
  await flushPendingSync();
  try {
    const res = await apiFetch('/stars/spend', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(SUPABASE_ANON_KEY ? { apikey: SUPABASE_ANON_KEY } : {}),
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ skuId }),
    });
    const data = (await res.json().catch(() => null)) as StarsSpendResponse | null;
    if (res.ok && data?.ok) return data;
    return { ok: false, error: data?.error || 'spend_failed', starsBalance: data?.starsBalance };
  } catch {
    return { ok: false, error: 'network_error' };
  }
}

export interface AdRewardResponse {
  ok: boolean;
  starsGranted?: number;
  focusGranted?: number;
  starsBalance?: number;
  dailyAdsUsed?: number;
  dailyAdsLimit?: number;
  cooldownRemainingSec?: number;
  state?: Record<string, unknown>;
  error?: string;
}

export async function claimAdReward(): Promise<AdRewardResponse> {
  if (!token) return { ok: false, error: 'unauthorized' };
  await flushPendingSync();
  try {
    const res = await apiFetch('/ads/reward', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(SUPABASE_ANON_KEY ? { apikey: SUPABASE_ANON_KEY } : {}),
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({}),
    });
    const data = (await res.json().catch(() => null)) as AdRewardResponse | null;
    if (res.ok && data?.ok) return data;
    return {
      ok: false,
      error: data?.error || 'ad_reward_failed',
      cooldownRemainingSec: data?.cooldownRemainingSec,
    };
  } catch {
    return { ok: false, error: 'network_error' };
  }
}

export interface PromoRedeemResponse {
  ok: boolean;
  code?: string;
  rewardStars?: number;
  rewardCash?: number;
  starsBalance?: number;
  state?: Record<string, unknown>;
  error?: string;
}

export async function redeemPromoCode(code: string): Promise<PromoRedeemResponse> {
  if (!token) return { ok: false, error: 'unauthorized' };
  await flushPendingSync();
  try {
    const res = await apiFetch('/promo/redeem', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(SUPABASE_ANON_KEY ? { apikey: SUPABASE_ANON_KEY } : {}),
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ code }),
    });
    const data = (await res.json().catch(() => null)) as PromoRedeemResponse | null;
    if (res.ok && data?.ok) return data;
    return { ok: false, error: data?.error || 'promo_redeem_failed' };
  } catch {
    return { ok: false, error: 'network_error' };
  }
}

export interface AdminPromoRecord {
  code: string;
  rewardStars: number;
  rewardCash: number;
  maxUses: number;
  usedCount: number;
  active: boolean;
  note: string;
  expiresAt: string | null;
  createdAt: string;
}

export async function fetchAdminPromos(): Promise<{ ok: boolean; promos: AdminPromoRecord[]; error?: string }> {
  if (!token) return { ok: false, promos: [], error: 'unauthorized' };
  try {
    const res = await apiFetch('/admin/promos', {
      method: 'GET',
      headers: {
        ...(SUPABASE_ANON_KEY ? { apikey: SUPABASE_ANON_KEY } : {}),
        Authorization: `Bearer ${token}`,
      },
    });
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      promos?: AdminPromoRecord[];
      error?: string;
    } | null;
    if (res.ok && data?.ok) {
      return { ok: true, promos: Array.isArray(data.promos) ? data.promos : [] };
    }
    return { ok: false, promos: [], error: data?.error || 'fetch_failed' };
  } catch {
    return { ok: false, promos: [], error: 'network_error' };
  }
}

export async function createAdminPromo(payload: {
  code: string;
  rewardStars: number;
  rewardCash?: number;
  maxUses: number;
  expiresInDays?: number;
  note?: string;
}): Promise<{ ok: boolean; error?: string }> {
  if (!token) return { ok: false, error: 'unauthorized' };
  try {
    const res = await apiFetch('/admin/promos', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(SUPABASE_ANON_KEY ? { apikey: SUPABASE_ANON_KEY } : {}),
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
    if (res.ok && data?.ok) return { ok: true };
    return { ok: false, error: data?.error || 'create_failed' };
  } catch {
    return { ok: false, error: 'network_error' };
  }
}

export async function toggleAdminPromo(code: string, active: boolean): Promise<{ ok: boolean; error?: string }> {
  if (!token) return { ok: false, error: 'unauthorized' };
  try {
    const res = await apiFetch('/admin/promos/toggle', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(SUPABASE_ANON_KEY ? { apikey: SUPABASE_ANON_KEY } : {}),
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ code, active }),
    });
    const data = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
    if (res.ok && data?.ok) return { ok: true };
    return { ok: false, error: data?.error || 'toggle_failed' };
  } catch {
    return { ok: false, error: 'network_error' };
  }
}

export interface YooKassaCheckoutResponse {
  ok: boolean;
  paymentId?: string;
  confirmationUrl?: string;
  rubAmount?: number;
  error?: string;
}

/** Creates a Russian RUB checkout (SBP/MIR/cards) via YooKassa on the RU server (RuStore/Web only). */
export async function createYooKassaPayment(skuId: string): Promise<YooKassaCheckoutResponse> {
  if (!token) return { ok: false, error: 'unauthorized' };
  await flushPendingSync();
  try {
    const res = await apiFetch('/yookassa/create-payment', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(SUPABASE_ANON_KEY ? { apikey: SUPABASE_ANON_KEY } : {}),
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ skuId }),
    });
    const data = (await res.json().catch(() => null)) as YooKassaCheckoutResponse | null;
    if (res.ok && data?.ok && data.confirmationUrl) return data;
    return { ok: false, error: data?.error || 'yookassa_not_configured' };
  } catch {
    return { ok: false, error: 'yookassa_not_configured' };
  }
}

export interface PaddleCheckoutResponse {
  ok: boolean;
  transactionId?: string;
  checkoutUrl?: string;
  env?: 'sandbox' | 'production';
  amountUsdCents?: number;
  error?: string;
}

/** Creates an authenticated Paddle Billing checkout transaction for USD card/Apple Pay/Google Pay. */
export async function createPaddleCheckout(skuId: string): Promise<PaddleCheckoutResponse> {
  if (!token) return { ok: false, error: 'unauthorized' };
  await flushPendingSync();
  try {
    const res = await apiFetch('/paddle/create-checkout', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(SUPABASE_ANON_KEY ? { apikey: SUPABASE_ANON_KEY } : {}),
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ skuId }),
    });
    const data = (await res.json().catch(() => null)) as PaddleCheckoutResponse | null;
    if (res.ok && data?.ok && data.transactionId) {
      return {
        ok: true,
        transactionId: String(data.transactionId),
        checkoutUrl: typeof data.checkoutUrl === 'string' ? data.checkoutUrl : '',
        env: data.env === 'production' ? 'production' : 'sandbox',
        amountUsdCents: Number(data.amountUsdCents) || 0,
      };
    }
    return { ok: false, error: data?.error || 'paddle_not_configured' };
  } catch {
    return { ok: false, error: 'paddle_not_configured' };
  }
}

export interface RemoteChatMessage {
  id: string;
  userId?: string;
  sender: string;
  avatar: string;
  role?: string;
  tag?: string;
  text: string;
  createdAt: string;
  isSelf?: boolean;
  isOnline?: boolean;
  messageFrameId?: string;
}

export interface SendChatResponse {
  ok: boolean;
  message?: RemoteChatMessage;
  error?: string;
}

/** Fetches latest real multiplayer chat messages for global or clan channel. */
export async function fetchChatMessages(
  channel: 'global' | 'clan',
  limit = 40
): Promise<RemoteChatMessage[] | null> {
  if (!token) return null;
  const res = await request(`/chat?channel=${channel}&limit=${limit}`);
  return res && Array.isArray(res.messages) ? (res.messages as RemoteChatMessage[]) : null;
}

/** Sends a real multiplayer chat message through the authenticated backend. */
export async function sendChatMessage(
  channel: 'global' | 'clan',
  text: string,
  role?: string
): Promise<SendChatResponse> {
  if (!token) return { ok: false, error: 'offline' };
  try {
    const res = await apiFetch('/chat', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(SUPABASE_ANON_KEY ? { apikey: SUPABASE_ANON_KEY } : {}),
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ channel, text, ...(role ? { role } : {}) }),
    });
    const data = (await res.json().catch(() => null)) as SendChatResponse | null;
    if (res.ok && data?.ok && data.message) {
      return { ok: true, message: data.message };
    }
    return { ok: false, error: data?.error || 'send_failed' };
  } catch {
    return { ok: false, error: 'network_error' };
  }
}

export interface PublicPlayerMedal {
  id: string;
  season: number;
  rank: number;
  icon: string;
  ruTitle: string;
  enTitle: string;
  points: number;
}

export interface PublicPlayerProfile {
  id: string;
  nick: string;
  avatar: string;
  tag: string;
  syndicateId: string;
  customSyndicate: { tag: string; name: string; icon: string } | null;
  cosmeticId: string;
  isSelf: boolean;
  hidden: boolean;
  isOnline: boolean;
  lastSeenAt: string | null;
  seasonPoints: number;
  seasonNumber: number;
  netWorth: number;
  peakNetWorth: number;
  day: number;
  housingId: string;
  carId: string;
  tradesCount: number;
  futuresOpened: number;
  p2pDealsCount: number;
  achievementsCount: number;
  loginStreak: number;
  dailyTournamentWins: number;
  mafiaWins?: number;
  mafiaGames?: number;
  battleshipWins?: number;
  battleshipGames?: number;
  raceWins?: number;
  racePodiums?: number;
  raceGames?: number;
  raceMmr?: number;
  seasonMedals: PublicPlayerMedal[];
  joinedAt: string | null;
  friendStatus?: FriendRelation;
  friendshipId?: string | null;
}

/** Fetches another player's public profile and real-time online status from the server. */
export async function fetchPlayerProfile(playerId: string): Promise<PublicPlayerProfile | null> {
  if (!token) return null;
  const numericId = Number(playerId);
  if (!Number.isSafeInteger(numericId) || numericId <= 0) return null;
  const res = await request(`/player?id=${numericId}`);
  return res?.profile ? (res.profile as PublicPlayerProfile) : null;
}

export interface RemoteClan {
  tag: string;
  name: string;
  icon: string;
  motto: string;
  founderUserId: string;
  founderName: string;
  roleLabels?: ClanRoleLabels;
  members: number;
  onlineCount: number;
  teamPnl: number;
  totalPoints: number;
  createdAt: string;
  level?: number;
  clanXp?: number;
  clanTreasury?: number;
  maxMembers?: number;
}

export interface RemoteClanMember {
  id: string;
  nick: string;
  avatar: string;
  roleId?: ClanRoleId;
  roleRu: string;
  roleEn: string;
  contrib: number;
  dailyPnl: number;
  isPlayer: boolean;
  isOnline: boolean;
  isFounder: boolean;
  hidden?: boolean;
  joinedAt?: string;
}

export interface ClanRosterDetails {
  members: RemoteClanMember[];
  clanMotto?: string;
  clanIcon?: string;
  founderUserId?: string;
  founderName?: string;
  roleLabels?: ClanRoleLabels;
  myRole?: ClanRoleId;
  myTag?: string;
  isMember?: boolean;
  clanLevel?: number;
  clanXp?: number;
  clanTreasury?: number;
  maxMembers?: number;
  deputyCount?: number;
  officerCount?: number;
  deputyLimit?: number;
  officerLimit?: number;
  weeklyContracts?: ClanWeeklyContractsProgress;
}

export interface ClanInviteRow {
  id: string;
  clanTag: string;
  clanName: string;
  clanIcon: string;
  clanMotto: string;
  members: number;
  inviterId: string;
  inviterNick: string;
  createdAt: string;
}

export async function fetchClans(): Promise<RemoteClan[] | null> {
  if (!token) return null;
  const res = await request('/clans');
  return res && Array.isArray(res.clans) ? (res.clans as RemoteClan[]) : null;
}

export async function fetchClanRosterDetails(tag: string): Promise<ClanRosterDetails | null> {
  if (!token) return null;
  const cleanTag = tag.trim().toUpperCase().slice(0, 4);
  if (!cleanTag) return null;
  const res = await request(`/clan-roster?tag=${encodeURIComponent(cleanTag)}`);
  if (!res || !Array.isArray(res.members)) return null;
  return {
    members: res.members as RemoteClanMember[],
    clanMotto: typeof res.clanMotto === 'string' ? res.clanMotto : undefined,
    clanIcon: typeof res.clanIcon === 'string' ? res.clanIcon : undefined,
    founderUserId: typeof res.founderUserId === 'string' ? res.founderUserId : undefined,
    founderName: typeof res.founderName === 'string' ? res.founderName : undefined,
    roleLabels:
      res.roleLabels && typeof res.roleLabels === 'object' ? (res.roleLabels as ClanRoleLabels) : undefined,
    myRole: typeof res.myRole === 'string' ? (res.myRole as ClanRoleId) : undefined,
    myTag: typeof res.myTag === 'string' ? res.myTag : undefined,
    isMember: typeof res.isMember === 'boolean' ? res.isMember : undefined,
    clanLevel: typeof res.clanLevel === 'number' ? res.clanLevel : undefined,
    clanXp: typeof res.clanXp === 'number' ? res.clanXp : undefined,
    clanTreasury: typeof res.clanTreasury === 'number' ? res.clanTreasury : undefined,
    maxMembers: typeof res.maxMembers === 'number' ? res.maxMembers : undefined,
    deputyCount: typeof res.deputyCount === 'number' ? res.deputyCount : undefined,
    officerCount: typeof res.officerCount === 'number' ? res.officerCount : undefined,
    deputyLimit: typeof res.deputyLimit === 'number' ? res.deputyLimit : undefined,
    officerLimit: typeof res.officerLimit === 'number' ? res.officerLimit : undefined,
    weeklyContracts:
      res.weeklyContracts && typeof res.weeklyContracts === 'object'
        ? (res.weeklyContracts as ClanWeeklyContractsProgress)
        : undefined,
  };
}

export async function fetchClanRoster(tag: string): Promise<RemoteClanMember[] | null> {
  const details = await fetchClanRosterDetails(tag);
  return details ? details.members : null;
}

export async function createClanRemote(payload: {
  tag: string;
  name: string;
  icon: string;
  motto?: string;
}): Promise<{ ok: boolean; clan?: RemoteClan; error?: string }> {
  if (!token) return { ok: false, error: 'offline' };
  try {
    const res = await apiFetch('/clans/create', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(SUPABASE_ANON_KEY ? { apikey: SUPABASE_ANON_KEY } : {}),
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => null)) as { ok?: boolean; clan?: RemoteClan; error?: string } | null;
    if (res.ok && data?.ok && data.clan) {
      return { ok: true, clan: data.clan };
    }
    return { ok: false, error: data?.error || 'create_failed' };
  } catch {
    return { ok: false, error: 'network_error' };
  }
}

export async function joinClanRemote(tag: string): Promise<{ ok: boolean; clan?: RemoteClan; error?: string }> {
  if (!token) return { ok: false, error: 'offline' };
  try {
    const res = await apiFetch('/clans/join', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(SUPABASE_ANON_KEY ? { apikey: SUPABASE_ANON_KEY } : {}),
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ tag }),
    });
    const data = (await res.json().catch(() => null)) as { ok?: boolean; clan?: RemoteClan; error?: string } | null;
    if (res.ok && data?.ok && data.clan) {
      return { ok: true, clan: data.clan };
    }
    return { ok: false, error: data?.error || 'join_failed' };
  } catch {
    return { ok: false, error: 'network_error' };
  }
}

export async function leaveClanRemote(): Promise<{
  ok: boolean;
  disbanded?: boolean;
  newLeaderId?: string;
  newLeaderName?: string;
  error?: string;
}> {
  return postClanAction('/clans/leave', {});
}

export async function disbandClanRemote(confirmTag: string): Promise<{
  ok: boolean;
  disbandedTag?: string;
  adminRevision?: number;
  saveSeq?: number;
  error?: string;
}> {
  return postClanAction('/clans/disband', { confirmTag });
}

export async function contributeClanRemote(amountUsd: number): Promise<{
  ok: boolean;
  amountUsd?: number;
  gainedXp?: number;
  gainedSeasonPts?: number;
  clanXp?: number;
  clanTreasury?: number;
  balance?: number;
  clanContribTotal?: number;
  seasonBonusPoints?: number;
  stress?: number;
  adminRevision?: number;
  saveSeq?: number;
  error?: string;
}> {
  return postClanAction('/clans/contribute', { amountUsd });
}

export async function researchClanRemote(
  payload: { action: 'buy'; upgradeId: string } | { action: 'reset' }
): Promise<{
  ok: boolean;
  clanXp?: number;
  clanTreasury?: number;
  research?: string[];
  roleLabels?: ClanRoleLabels;
  refund?: number;
  error?: string;
}> {
  return postClanAction('/clans/research', payload);
}

export async function claimClanContractRemote(contractId: string): Promise<{
  ok: boolean;
  contractId?: string;
  clanXp?: number;
  clanTreasury?: number;
  clanXpGain?: number;
  clanTreasuryGain?: number;
  gainedEnergy?: number;
  gainedStress?: number;
  gainedSeasonPts?: number;
  boostVault?: Record<string, unknown>;
  focus?: number;
  stress?: number;
  seasonBonusPoints?: number;
  weeklyContracts?: ClanWeeklyContractsProgress;
  adminRevision?: number;
  saveSeq?: number;
  error?: string;
}> {
  return postClanAction('/clans/contracts/claim', { contractId });
}

async function postClanAction<T extends { ok?: boolean; error?: string }>(
  path: string,
  payload: Record<string, unknown>
): Promise<T & { ok: boolean; error?: string }> {
  if (!token) return { ok: false, error: 'offline' } as T & { ok: boolean; error?: string };
  try {
    const res = await apiFetch(path, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(SUPABASE_ANON_KEY ? { apikey: SUPABASE_ANON_KEY } : {}),
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => null)) as T | null;
    if (res.ok && data?.ok) {
      return { ...data, ok: true };
    }
    return { ...(data || ({} as T)), ok: false, error: data?.error || 'request_failed' };
  } catch {
    return { ok: false, error: 'network_error' } as T & { ok: boolean; error?: string };
  }
}

export async function updateClanRemote(payload: {
  motto?: string;
  icon?: string;
  announcement?: string;
}): Promise<{ ok: boolean; motto?: string; icon?: string; roleLabels?: ClanRoleLabels; error?: string }> {
  return postClanAction('/clans/update', payload);
}

export async function kickClanMemberRemote(targetUserId: string): Promise<{ ok: boolean; error?: string }> {
  return postClanAction('/clans/kick', { targetUserId: Number(targetUserId) });
}

export async function setClanMemberRoleRemote(
  targetUserId: string,
  role: ClanRoleId
): Promise<{ ok: boolean; role?: ClanRoleId; error?: string }> {
  return postClanAction('/clans/role', { targetUserId: Number(targetUserId), role });
}

export async function updateClanRoleNamesRemote(
  roleLabels: ClanRoleLabels
): Promise<{ ok: boolean; roleLabels?: ClanRoleLabels; error?: string }> {
  return postClanAction('/clans/role-names', { roleLabels });
}

export async function inviteToClanRemote(
  targetUserId: string
): Promise<{ ok: boolean; error?: string }> {
  return postClanAction('/clans/invite', { targetUserId: Number(targetUserId) });
}

export async function fetchClanInvites(): Promise<ClanInviteRow[] | null> {
  if (!token) return null;
  const res = await request('/clans/invites');
  return res && Array.isArray(res.invites) ? (res.invites as ClanInviteRow[]) : null;
}

export async function respondClanInviteRemote(
  inviteId: string,
  accept: boolean
): Promise<{ ok: boolean; clan?: RemoteClan; error?: string }> {
  return postClanAction('/clans/invite/respond', { inviteId: Number(inviteId), accept });
}

export async function transferClanLeaderRemote(
  targetUserId: string
): Promise<{ ok: boolean; newLeaderId?: string; newLeaderName?: string; error?: string }> {
  return postClanAction('/clans/transfer-leader', { targetUserId: Number(targetUserId) });
}

export interface DmPeer {
  id: string;
  nick: string;
  avatar: string;
  tag?: string;
  isOnline?: boolean;
}

export interface DmThread {
  peerId: string;
  nick: string;
  avatar: string;
  tag: string;
  isOnline: boolean;
  lastText: string;
  lastAt: string;
  lastFromSelf: boolean;
  unreadCount: number;
}

export interface RemoteDirectMessage {
  id: string;
  senderId: string;
  recipientId: string;
  text: string;
  createdAt: string;
  readAt: string | null;
  isSelf: boolean;
  messageFrameId?: string;
}

export interface DmThreadsResponse {
  threads: DmThread[];
  totalUnread: number;
}

export interface DmConversationResponse {
  peer: DmPeer;
  messages: RemoteDirectMessage[];
}

export interface SendDmResponse {
  ok: boolean;
  message?: RemoteDirectMessage;
  error?: string;
}

/** Fetches the player's DM inbox threads and total unread count. */
export async function fetchDmThreads(): Promise<DmThreadsResponse | null> {
  if (!token) return null;
  const res = await request('/dm/threads');
  if (!res || !Array.isArray(res.threads)) return null;
  return {
    threads: res.threads as DmThread[],
    totalUnread: typeof res.totalUnread === 'number' ? res.totalUnread : 0,
  };
}

/** Fetches 1-to-1 DM history with a peer and marks incoming messages as read. */
export async function fetchDmMessages(
  peerId: string,
  limit = 60
): Promise<DmConversationResponse | null> {
  if (!token) return null;
  const numericId = Number(peerId);
  if (!Number.isSafeInteger(numericId) || numericId <= 0) return null;
  const res = await request(`/dm?peerId=${numericId}&limit=${limit}`);
  if (!res || !Array.isArray(res.messages) || !res.peer) return null;
  return {
    peer: res.peer as DmPeer,
    messages: res.messages as RemoteDirectMessage[],
  };
}

/** Sends a 1-to-1 direct message to another player. */
export async function sendDirectMessage(
  peerId: string,
  text: string
): Promise<SendDmResponse> {
  if (!token) return { ok: false, error: 'offline' };
  const numericId = Number(peerId);
  if (!Number.isSafeInteger(numericId) || numericId <= 0) {
    return { ok: false, error: 'invalid_peer_id' };
  }
  try {
    const res = await apiFetch('/dm', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(SUPABASE_ANON_KEY ? { apikey: SUPABASE_ANON_KEY } : {}),
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ peerId: numericId, text }),
    });
    const data = (await res.json().catch(() => null)) as SendDmResponse | null;
    if (res.ok && data?.ok && data.message) {
      return { ok: true, message: data.message };
    }
    return { ok: false, error: data?.error || 'send_failed' };
  } catch {
    return { ok: false, error: 'network_error' };
  }
}

export async function fetchAdminPlayers(query = ''): Promise<AdminPlayerRow[] | null> {
  if (!token || !authIsAdmin) return null;
  const q = query.trim();
  const path = q ? `/admin/players?q=${encodeURIComponent(q)}` : '/admin/players';
  const res = await request(path);
  return res && Array.isArray(res.players) ? (res.players as AdminPlayerRow[]) : null;
}

export async function grantAdminRewards(payload: AdminGrantPayload): Promise<{
  ok: boolean;
  targetUserId?: number;
  state?: Record<string, unknown>;
  error?: string;
}> {
  if (!token || !authIsAdmin) return { ok: false, error: 'forbidden' };
  try {
    const res = await apiFetch('/admin/grant', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(SUPABASE_ANON_KEY ? { apikey: SUPABASE_ANON_KEY } : {}),
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      targetUserId?: number;
      state?: Record<string, unknown>;
      error?: string;
    } | null;
    if (res.ok && data?.ok) {
      return { ok: true, targetUserId: data.targetUserId, state: data.state };
    }
    return { ok: false, error: data?.error || 'grant_failed' };
  } catch {
    return { ok: false, error: 'network_error' };
  }
}

export async function reconcileLeaderboardAdmin(): Promise<{
  ok: boolean;
  updatedCount?: number;
  seasonNumber?: number;
  error?: string;
}> {
  if (!token || !authIsAdmin) return { ok: false, error: 'forbidden' };
  try {
    const res = await apiFetch('/admin/reconcile-leaderboard', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(SUPABASE_ANON_KEY ? { apikey: SUPABASE_ANON_KEY } : {}),
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({}),
    });
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      updatedCount?: number;
      seasonNumber?: number;
      error?: string;
    } | null;
    if (res.ok && data?.ok) {
      return { ok: true, updatedCount: data.updatedCount ?? 0, seasonNumber: data.seasonNumber };
    }
    return { ok: false, error: data?.error || 'reconcile_failed' };
  } catch {
    return { ok: false, error: 'network_error' };
  }
}

export async function runAdminRetentionPushes(): Promise<{
  ok: boolean;
  streakSent?: number;
  energySent?: number;
  seasonSent?: number;
  totalSent?: number;
  error?: string;
}> {
  if (!token || !authIsAdmin) return { ok: false, error: 'forbidden' };
  try {
    const res = await apiFetch('/admin/run-retention-pushes', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(SUPABASE_ANON_KEY ? { apikey: SUPABASE_ANON_KEY } : {}),
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({}),
    });
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      streakSent?: number;
      energySent?: number;
      seasonSent?: number;
      totalSent?: number;
      error?: string;
    } | null;
    if (res.ok && data?.ok) {
      return {
        ok: true,
        streakSent: data.streakSent ?? 0,
        energySent: data.energySent ?? 0,
        seasonSent: data.seasonSent ?? 0,
        totalSent: data.totalSent ?? 0,
      };
    }
    return { ok: false, error: data?.error || 'retention_push_failed' };
  } catch {
    return { ok: false, error: 'network_error' };
  }
}

/** Immediately pushes the current save snapshot in strict FIFO order and waits for server acknowledgement. */
export async function syncNow(payload: SyncPayload): Promise<boolean> {
  if (!token) return false;
  pending = payload;
  if (flushTimer != null) {
    window.clearTimeout(flushTimer);
    flushTimer = null;
  }
  return flushPendingSync({ keepalive: false });
}

let lastPresencePingAt = 0;

/** Lightweight presence heartbeat so players stay online even when simulation is paused or tabs are idle. */
export async function pingPresence(force = false): Promise<boolean> {
  if (!token) return false;
  const now = Date.now();
  if (!force && now - lastPresencePingAt < 15_000) return true;
  lastPresencePingAt = now;
  try {
    const res = await apiFetch('/presence/ping', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(SUPABASE_ANON_KEY ? { apikey: SUPABASE_ANON_KEY } : {}),
        Authorization: `Bearer ${token}`,
      },
      body: '{}',
    });
    return res.ok;
  } catch {
    return false;
  }
}

export interface RemoteP2POrder {
  id: number;
  makerUserId: number;
  isOwn: boolean;
  makerNick: string;
  makerAvatar: string;
  makerTag: string;
  makerOnline: boolean;
  makerSleeping?: boolean;
  makerRatingPct: number | null;
  makerRatedDeals: number;
  makerScamStrikes: number;
  makerCompletionPct?: number | null;
  makerAvgResponseSec?: number | null;
  makerLikes?: number;
  makerDislikes?: number;
  side: 'buy' | 'sell';
  coinId: CoinId;
  qty: number;
  rate: number;
  usdTotal: number;
  method: string;
  createdAt: string;
}

export interface RemoteP2PDeal {
  id: number;
  orderId: number;
  makerUserId: number;
  takerUserId: number;
  buyerUserId: number;
  sellerUserId: number;
  myRole: 'buyer' | 'seller';
  amIMaker: boolean;
  buyerNick: string;
  buyerAvatar: string;
  sellerNick: string;
  sellerAvatar: string;
  counterpartyUserId: number;
  counterpartyNick: string;
  counterpartyAvatar: string;
  counterpartyOnline: boolean;
  counterpartyRatingPct: number | null;
  counterpartyRatedDeals: number;
  counterpartyScamStrikes: number;
  counterpartyCompletionPct?: number | null;
  counterpartyAvgResponseSec?: number | null;
  counterpartyLikes?: number;
  counterpartyDislikes?: number;
  makerNick: string;
  takerNick: string;
  coinId: CoinId;
  qty: number;
  rate: number;
  usdTotal: number;
  feeRate: number;
  method: string;
  makerEscrowLocked: boolean;
  takerEscrowLocked: boolean;
  payerMarkedPaidAt: string | null;
  status:
    | 'active'
    | 'paid'
    | 'completed'
    | 'disputed_scam_caught'
    | 'completed_scam'
    | 'cancelled'
    | 'expired';
  expiredFault?: 'maker' | 'taker' | null;
  expiresAt: string;
  settledAt: string | null;
  createdAt: string;
  canReview: boolean;
  allowedMinStars: number;
  allowedMaxStars: number;
  allowScamFlag: boolean;
}

export interface RemoteP2PDealMessage {
  id: number;
  senderUserId: number;
  senderNick: string;
  senderAvatar: string;
  isSelf: boolean;
  isSystem: boolean;
  text: string;
  createdAt: string;
}

export interface RemoteP2PReviewItem {
  id: number;
  dealId: number;
  reviewerUserId: number;
  reviewerNick: string;
  reviewerAvatar: string;
  sentiment: 'like' | 'dislike';
  comment: string;
  verifiedOutcome: string;
  createdAt: string;
}

export interface RemoteP2PReviewsResponse {
  ok: boolean;
  targetUserId: number;
  nick: string;
  avatar: string;
  likesCount: number;
  dislikesCount: number;
  reviews: RemoteP2PReviewItem[];
}

export interface RemoteP2PBoardResponse {
  ok: boolean;
  me: {
    userId: number;
    trust: {
      ratingPct: number | null;
      ratedDeals: number;
      scamStrikes: number;
      dealsToday: number;
      completionPct?: number | null;
      avgResponseSec?: number | null;
      speedPct?: number | null;
      seasonNumber?: number;
      prevSeasonRatingPct?: number | null;
      likesCount?: number;
      dislikesCount?: number;
      autoSleepMin?: number;
      manualOffline?: boolean;
    };
    profile: {
      tier: 'newbie' | 'elite' | 'trusted' | 'standard' | 'shaky' | 'scammer';
      maxDealUsd: number;
      maxDealsPerDay: number;
      p2pFeeRate: number;
    };
  };
  orders: RemoteP2POrder[];
  deals: RemoteP2PDeal[];
  unclaimedSettlementsCount: number;
}

export interface P2PMutationResponse {
  ok: boolean;
  error?: string;
  maxDealUsd?: number;
  limit?: number;
  adminRevision?: number;
  balanceDelta?: number;
  coinDeltas?: Record<string, number>;
  dealsCountDelta?: number;
  seasonP2pProfit?: number;
  dealId?: number;
  status?: string;
  scammed?: boolean;
  scamCaught?: boolean;
  verifiedHonest?: boolean;
  rewardUsd?: number;
  claimedCount?: number;
  reasons?: string[];
  autoSleepMin?: number;
  manualOffline?: boolean;
}

async function p2pPost(path: string, body: Record<string, unknown> = {}): Promise<P2PMutationResponse> {
  if (!token) return { ok: false, error: 'offline' };
  try {
    const res = await apiFetch(path, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(SUPABASE_ANON_KEY ? { apikey: SUPABASE_ANON_KEY } : {}),
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(body),
    });
    const data = (await res.json().catch(() => null)) as P2PMutationResponse | null;
    if (res.ok && data?.ok) return data;
    return {
      ok: false,
      error: data?.error || 'request_failed',
      maxDealUsd: data?.maxDealUsd,
      limit: data?.limit,
    };
  } catch {
    return { ok: false, error: 'network_error' };
  }
}

export async function fetchP2PBoard(): Promise<RemoteP2PBoardResponse | null> {
  if (!token) return null;
  const res = await request('/p2p/board');
  return res && res.ok ? (res as RemoteP2PBoardResponse) : null;
}

export async function updateP2PSettingsRemote(params: {
  autoSleepMin: number;
  manualOffline: boolean;
}): Promise<P2PMutationResponse> {
  return p2pPost('/p2p/settings', params);
}

export async function fetchP2PReviews(userId?: number): Promise<RemoteP2PReviewsResponse | null> {
  if (!token) return null;
  const qs = userId && Number.isSafeInteger(userId) && userId > 0 ? `?userId=${userId}` : '';
  const res = await request(`/p2p/reviews${qs}`);
  return res && res.ok ? (res as RemoteP2PReviewsResponse) : null;
}

export async function createP2POrderRemote(params: {
  side: 'buy' | 'sell';
  coinId: CoinId;
  qty: number;
  rate: number;
  method: string;
}): Promise<P2PMutationResponse> {
  return p2pPost('/p2p/orders/create', params);
}

export async function cancelP2POrderRemote(orderId: number): Promise<P2PMutationResponse> {
  return p2pPost('/p2p/orders/cancel', { orderId });
}

export async function takeP2POrderRemote(orderId: number): Promise<P2PMutationResponse> {
  return p2pPost('/p2p/orders/take', { orderId });
}

export async function fetchP2PDealMessages(
  dealId: number
): Promise<{ dealStatus: string; messages: RemoteP2PDealMessage[] } | null> {
  if (!token) return null;
  const res = await request(`/p2p/deals/messages?dealId=${dealId}`);
  if (!res || !res.ok || !Array.isArray(res.messages)) return null;
  return { dealStatus: String(res.dealStatus || ''), messages: res.messages as RemoteP2PDealMessage[] };
}

export async function sendP2PDealMessageRemote(
  dealId: number,
  text: string
): Promise<{ ok: boolean; error?: string }> {
  const res = await p2pPost('/p2p/deals/messages', { dealId, text });
  return { ok: res.ok, error: res.error };
}

export async function markP2PDealPaidRemote(
  dealId: number,
  attemptScam = false
): Promise<P2PMutationResponse> {
  return p2pPost('/p2p/deals/mark-paid', { dealId, attemptScam });
}

export async function releaseP2PDealRemote(dealId: number): Promise<P2PMutationResponse> {
  return p2pPost('/p2p/deals/release', { dealId });
}

export async function disputeP2PDealRemote(dealId: number): Promise<P2PMutationResponse> {
  return p2pPost('/p2p/deals/dispute', { dealId });
}

export async function submitP2PReviewRemote(params: {
  dealId: number;
  sentiment: 'like' | 'dislike';
  comment: string;
}): Promise<P2PMutationResponse> {
  return p2pPost('/p2p/reviews/submit', {
    dealId: params.dealId,
    sentiment: params.sentiment,
    rating: params.sentiment === 'like' ? 5 : 1,
    comment: params.comment,
  });
}

export async function claimP2PSettlementsRemote(): Promise<P2PMutationResponse> {
  return p2pPost('/p2p/settlements/claim', {});
}

import type {
  AdminSupportResponse,
  SupportCategory,
  SupportSubmitResult,
  SupportTicketRow,
  SupportTicketStatus,
} from '../core/support';

export async function fetchMySupportTickets(): Promise<{
  tickets: SupportTicketRow[];
  cooldownSecLeft: number;
} | null> {
  if (!token) return null;
  const res = await request('/support/my');
  if (!res || !res.ok || !Array.isArray(res.tickets)) return null;
  return {
    tickets: res.tickets as SupportTicketRow[],
    cooldownSecLeft: Math.max(0, Math.floor(Number(res.cooldownSecLeft) || 0)),
  };
}

export async function submitSupportTicket(payload: {
  category: SupportCategory;
  message: string;
  day: number;
  balance: number;
  netWorth: number;
}): Promise<SupportSubmitResult> {
  if (!token) return { ok: false, error: 'offline' };
  try {
    const res = await apiFetch('/support/submit', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(SUPABASE_ANON_KEY ? { apikey: SUPABASE_ANON_KEY } : {}),
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => null)) as SupportSubmitResult | null;
    if (res.ok && data?.ok) return data;
    return {
      ok: false,
      error: data?.error || 'submit_failed',
      retryAfterSec: typeof data?.retryAfterSec === 'number' ? data.retryAfterSec : undefined,
    };
  } catch {
    return { ok: false, error: 'network_error' };
  }
}

export async function fetchAdminSupportTickets(
  category: SupportCategory | 'all' = 'all',
  status: SupportTicketStatus | 'all' = 'all'
): Promise<AdminSupportResponse | null> {
  if (!token || !authIsAdmin) return null;
  const qs = new URLSearchParams({ category, status }).toString();
  const res = await request(`/admin/support?${qs}`);
  if (!res || !res.ok || !Array.isArray(res.tickets)) return null;
  return res as AdminSupportResponse;
}

export async function updateAdminSupportTicket(payload: {
  ticketId: number;
  status: SupportTicketStatus;
  adminNote: string;
  notifyPlayer?: boolean;
}): Promise<{ ok: boolean; ticket?: SupportTicketRow; error?: string }> {
  if (!token || !authIsAdmin) return { ok: false, error: 'forbidden' };
  try {
    const res = await apiFetch('/admin/support/update', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(SUPABASE_ANON_KEY ? { apikey: SUPABASE_ANON_KEY } : {}),
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      ticket?: SupportTicketRow;
      error?: string;
    } | null;
    if (res.ok && data?.ok && data.ticket) {
      return { ok: true, ticket: data.ticket };
    }
    return { ok: false, error: data?.error || 'update_failed' };
  } catch {
    return { ok: false, error: 'network_error' };
  }
}

export async function fetchAdminTrafficSources(): Promise<AdminTrafficSourcesResponse | null> {
  if (!token || !authIsAdmin) return null;
  const res = await request('/admin/sources');
  if (!res || !res.ok || !Array.isArray(res.sources)) return null;
  return res as AdminTrafficSourcesResponse;
}

export interface MafiaRoomsListResponse {
  ok: boolean;
  rooms: MafiaRoomSummary[];
  myRoomCode: string | null;
}

export interface MinigameCashSync {
  balance: number;
  adminRevision: number;
}

export interface MafiaMutationResponse {
  ok: boolean;
  room?: MafiaRoomView;
  myEconomy?: MinigameCashSync;
  error?: string;
}

async function mafiaPost(
  path: string,
  body: Record<string, unknown> = {}
): Promise<MafiaMutationResponse> {
  if (!token) return { ok: false, error: 'offline' };
  try {
    const res = await apiFetch(path, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(SUPABASE_ANON_KEY ? { apikey: SUPABASE_ANON_KEY } : {}),
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(body),
    });
    const data = (await res.json().catch(() => null)) as MafiaMutationResponse | null;
    if (res.ok && data?.ok) return data;
    return { ok: false, error: data?.error || 'request_failed' };
  } catch {
    return { ok: false, error: 'network_error' };
  }
}

export async function fetchMafiaRooms(): Promise<MafiaRoomsListResponse | null> {
  if (!token) return null;
  const res = await request('/mafia/rooms');
  if (!res || !res.ok || !Array.isArray(res.rooms)) return null;
  return {
    ok: true,
    rooms: res.rooms as MafiaRoomSummary[],
    myRoomCode: typeof res.myRoomCode === 'string' && res.myRoomCode ? res.myRoomCode : null,
  };
}

export async function fetchMafiaRoom(code?: string): Promise<MafiaMutationResponse> {
  if (!token) return { ok: false, error: 'offline' };
  const qs = code ? `?code=${encodeURIComponent(code.trim().toUpperCase())}` : '';
  try {
    const res = await apiFetch(`/mafia/room${qs}`, {
      headers: {
        'Content-Type': 'application/json',
        ...(SUPABASE_ANON_KEY ? { apikey: SUPABASE_ANON_KEY } : {}),
        Authorization: `Bearer ${token}`,
      },
    });
    const data = (await res.json().catch(() => null)) as MafiaMutationResponse | null;
    if (res.ok && data?.ok && data.room) return { ok: true, room: data.room, myEconomy: data.myEconomy };
    return { ok: false, error: data?.error || 'not_found' };
  } catch {
    return { ok: false, error: 'network_error' };
  }
}

export async function createMafiaRoomRemote(params: {
  title: string;
  isPublic: boolean;
  password?: string;
  maxPlayers: number;
  discussSec: number;
  nightSec: number;
  revealRoleOnDeath: boolean;
  entryFeeUsd?: number;
}): Promise<MafiaMutationResponse> {
  return mafiaPost('/mafia/rooms/create', params);
}

export async function joinMafiaRoomRemote(
  code: string,
  password?: string
): Promise<MafiaMutationResponse> {
  return mafiaPost('/mafia/rooms/join', { code, password: password || '' });
}

export async function leaveMafiaRoomRemote(code: string): Promise<{ ok: boolean; error?: string }> {
  return mafiaPost('/mafia/rooms/leave', { code });
}

export async function toggleMafiaReadyRemote(code: string): Promise<MafiaMutationResponse> {
  return mafiaPost('/mafia/rooms/ready', { code });
}

export async function kickMafiaPlayerRemote(
  code: string,
  targetUserId: number
): Promise<MafiaMutationResponse> {
  return mafiaPost('/mafia/rooms/kick', { code, targetUserId });
}

export async function startMafiaGameRemote(code: string): Promise<MafiaMutationResponse> {
  return mafiaPost('/mafia/rooms/start', { code });
}

export async function restartMafiaRoomRemote(code: string): Promise<MafiaMutationResponse> {
  return mafiaPost('/mafia/rooms/restart', { code });
}

export async function submitMafiaNightActionRemote(
  code: string,
  targetUserId: number
): Promise<MafiaMutationResponse> {
  return mafiaPost('/mafia/rooms/action', { code, targetUserId });
}

export async function submitMafiaVoteRemote(
  code: string,
  targetUserId: number
): Promise<MafiaMutationResponse> {
  return mafiaPost('/mafia/rooms/vote', { code, targetUserId });
}

export async function sendMafiaChatRemote(
  code: string,
  channel: Exclude<MafiaChatChannel, 'system'>,
  text: string
): Promise<MafiaMutationResponse> {
  return mafiaPost('/mafia/rooms/chat', { code, channel, text });
}

export interface BattleshipRoomsListResponse {
  ok: boolean;
  rooms: BattleshipRoomSummary[];
  myRoomCode: string | null;
}

export interface BattleshipMutationResponse {
  ok: boolean;
  room?: BattleshipRoomView;
  myEconomy?: MinigameCashSync;
  outcome?: 'miss' | 'hit' | 'sunk';
  sonarCount?: number;
  error?: string;
}

async function battleshipPost(
  path: string,
  body: Record<string, unknown> = {}
): Promise<BattleshipMutationResponse> {
  if (!token) return { ok: false, error: 'offline' };
  try {
    const res = await apiFetch(path, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(SUPABASE_ANON_KEY ? { apikey: SUPABASE_ANON_KEY } : {}),
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(body),
    });
    const data = (await res.json().catch(() => null)) as BattleshipMutationResponse | null;
    if (res.ok && data?.ok) return data;
    return { ok: false, error: data?.error || 'request_failed' };
  } catch {
    return { ok: false, error: 'network_error' };
  }
}

export async function fetchBattleshipRooms(): Promise<BattleshipRoomsListResponse | null> {
  if (!token) return null;
  const res = await request('/battleship/rooms');
  if (!res || !res.ok || !Array.isArray(res.rooms)) return null;
  return {
    ok: true,
    rooms: res.rooms as BattleshipRoomSummary[],
    myRoomCode: typeof res.myRoomCode === 'string' && res.myRoomCode ? res.myRoomCode : null,
  };
}

export async function fetchBattleshipRoom(code?: string): Promise<BattleshipMutationResponse> {
  if (!token) return { ok: false, error: 'offline' };
  const qs = code ? `?code=${encodeURIComponent(code.trim().toUpperCase())}` : '';
  try {
    const res = await apiFetch(`/battleship/room${qs}`, {
      headers: {
        'Content-Type': 'application/json',
        ...(SUPABASE_ANON_KEY ? { apikey: SUPABASE_ANON_KEY } : {}),
        Authorization: `Bearer ${token}`,
      },
    });
    const data = (await res.json().catch(() => null)) as BattleshipMutationResponse | null;
    if (res.ok && data?.ok && data.room) return { ok: true, room: data.room, myEconomy: data.myEconomy };
    return { ok: false, error: data?.error || 'not_found' };
  } catch {
    return { ok: false, error: 'network_error' };
  }
}

export async function createBattleshipRoomRemote(params: {
  title: string;
  isPublic: boolean;
  password?: string;
  turnSec: number;
  entryFeeUsd?: number;
}): Promise<BattleshipMutationResponse> {
  return battleshipPost('/battleship/rooms/create', params);
}

export async function joinBattleshipRoomRemote(
  code: string,
  password?: string
): Promise<BattleshipMutationResponse> {
  return battleshipPost('/battleship/rooms/join', { code, password: password || '' });
}

export async function leaveBattleshipRoomRemote(
  code: string
): Promise<{ ok: boolean; error?: string }> {
  return battleshipPost('/battleship/rooms/leave', { code });
}

export async function placeBattleshipFleetRemote(
  code: string,
  ships: BattleshipShip[]
): Promise<BattleshipMutationResponse> {
  return battleshipPost('/battleship/rooms/place', { code, ships });
}

export async function fireBattleshipShotRemote(
  code: string,
  x: number,
  y: number
): Promise<BattleshipMutationResponse> {
  return battleshipPost('/battleship/rooms/fire', { code, x, y });
}

export async function useBattleshipSkillRemote(
  code: string,
  skill: BattleshipSkillId,
  x: number,
  y: number
): Promise<BattleshipMutationResponse> {
  return battleshipPost('/battleship/rooms/skill', { code, skill, x, y });
}

export async function rematchBattleshipRemote(code: string): Promise<BattleshipMutationResponse> {
  return battleshipPost('/battleship/rooms/rematch', { code });
}

export async function sendBattleshipChatRemote(
  code: string,
  text: string
): Promise<BattleshipMutationResponse> {
  return battleshipPost('/battleship/rooms/chat', { code, text });
}

export interface RaceEconomySnapshot {
  balance: number;
  adminRevision: number;
  mmr: number;
  wins: number;
  podiums: number;
  games: number;
  upgrades: RaceUpgradesMap;
  rewardsToday: number;
  dailyRewardCap: number;
  highestCarId: string;
}

export interface RaceMutationResponse {
  ok: boolean;
  room?: RaceRoomView;
  myEconomy?: RaceEconomySnapshot;
  error?: string;
}

export interface RaceRoomsListResponse {
  ok: boolean;
  rooms: RaceRoomSummary[];
  activeRoomCode: string | null;
}

export interface RaceLeaderboardResponse {
  ok: boolean;
  entries: RaceLeaderboardEntry[];
  myEconomy?: RaceEconomySnapshot;
}

export interface RaceUpgradeBuyResponse {
  ok: boolean;
  upgrades?: RaceUpgradesMap;
  balance?: number;
  adminRevision?: number;
  spentUsd?: number;
  error?: string;
}

async function racePost<T = RaceMutationResponse>(
  path: string,
  body: Record<string, unknown> = {}
): Promise<T> {
  if (!token) return { ok: false, error: 'offline' } as T;
  try {
    const res = await apiFetch(path, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(SUPABASE_ANON_KEY ? { apikey: SUPABASE_ANON_KEY } : {}),
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(body),
    });
    const data = (await res.json().catch(() => null)) as (T & { ok?: boolean; error?: string }) | null;
    if (res.ok && data?.ok) return data;
    return { ok: false, error: data?.error || 'request_failed' } as T;
  } catch {
    return { ok: false, error: 'network_error' } as T;
  }
}

export async function fetchRaceProfile(): Promise<{ ok: boolean; profile?: RaceEconomySnapshot }> {
  if (!token) return { ok: false };
  const res = await request('/race/profile');
  if (!res || !res.ok || !res.profile) return { ok: false };
  return { ok: true, profile: res.profile as RaceEconomySnapshot };
}

export async function buyRaceUpgradeRemote(upgradeId: RaceUpgradeId): Promise<RaceUpgradeBuyResponse> {
  return racePost<RaceUpgradeBuyResponse>('/race/upgrades/buy', { upgradeId });
}

export async function fetchRaceLeaderboard(): Promise<RaceLeaderboardResponse | null> {
  if (!token) return null;
  const res = await request('/race/leaderboard');
  if (!res || !res.ok || !Array.isArray(res.entries)) return null;
  return {
    ok: true,
    entries: res.entries as RaceLeaderboardEntry[],
    myEconomy: res.myEconomy as RaceEconomySnapshot | undefined,
  };
}

export async function fetchRaceLapRecords(
  trackId: RaceTrackId,
  carClass: RaceCarClassFilter
): Promise<RaceLapRecordEntry[] | null> {
  if (!token) return null;
  const qs = `?trackId=${encodeURIComponent(trackId)}&carClass=${encodeURIComponent(carClass)}`;
  const res = await request(`/race/lap-records${qs}`);
  const rows = Array.isArray(res?.entries) ? res.entries : Array.isArray(res?.records) ? res.records : null;
  if (!res || !res.ok || !rows) return null;
  return rows as RaceLapRecordEntry[];
}

export async function fetchRaceRooms(): Promise<RaceRoomsListResponse | null> {
  if (!token) return null;
  const res = await request('/race/rooms');
  if (!res || !res.ok || !Array.isArray(res.rooms)) return null;
  return {
    ok: true,
    rooms: res.rooms as RaceRoomSummary[],
    activeRoomCode: typeof res.activeRoomCode === 'string' && res.activeRoomCode ? res.activeRoomCode : null,
  };
}

export async function fetchRaceRoom(code?: string): Promise<RaceMutationResponse> {
  if (!token) return { ok: false, error: 'offline' };
  const qs = code ? `?code=${encodeURIComponent(code.trim().toUpperCase())}` : '';
  try {
    const res = await apiFetch(`/race/room${qs}`, {
      headers: {
        'Content-Type': 'application/json',
        ...(SUPABASE_ANON_KEY ? { apikey: SUPABASE_ANON_KEY } : {}),
        Authorization: `Bearer ${token}`,
      },
    });
    const data = (await res.json().catch(() => null)) as RaceMutationResponse | null;
    if (res.ok && data?.ok && data.room) {
      return { ok: true, room: data.room, myEconomy: data.myEconomy };
    }
    return { ok: false, error: data?.error || 'not_found' };
  } catch {
    return { ok: false, error: 'network_error' };
  }
}

export async function createRaceRoomRemote(params: {
  title: string;
  trackId: RaceTrackId;
  carClass: RaceCarClassFilter;
  mode: RaceMode;
  weatherPreset?: RaceWeatherPreset;
  fillBots: boolean;
  isPublic: boolean;
  password?: string;
  quickStart?: boolean;
}): Promise<RaceMutationResponse> {
  return racePost('/race/rooms/create', params);
}

export async function joinRaceRoomRemote(
  code: string,
  password?: string
): Promise<RaceMutationResponse> {
  return racePost('/race/rooms/join', { code, password: password || '' });
}

export async function leaveRaceRoomRemote(code: string): Promise<RaceMutationResponse> {
  return racePost('/race/rooms/leave', { code });
}

export async function setupRaceRemote(params: {
  code: string;
  carId?: string;
  startTire?: RaceTireCompound;
  perk?: RacePerkId;
  ready?: boolean;
}): Promise<RaceMutationResponse> {
  return racePost('/race/rooms/setup', params);
}

export async function startRaceRemote(code: string): Promise<RaceMutationResponse> {
  return racePost('/race/rooms/start', { code });
}

export async function controlRaceRemote(params: {
  code: string;
  pace?: RacePaceMode;
  pitCompound?: RaceTireCompound | null;
  activateErs?: boolean;
  activateDefend?: boolean;
}): Promise<RaceMutationResponse> {
  return racePost('/race/rooms/control', params);
}

export async function rematchRaceRemote(
  code: string,
  opts?: { trackId?: RaceTrackId; weatherPreset?: RaceWeatherPreset }
): Promise<RaceMutationResponse> {
  return racePost('/race/rooms/rematch', {
    code,
    ...(opts?.trackId ? { trackId: opts.trackId } : {}),
    ...(opts?.weatherPreset ? { weatherPreset: opts.weatherPreset } : {}),
  });
}

export async function sendRaceChatRemote(code: string, text: string): Promise<RaceMutationResponse> {
  return racePost('/race/rooms/chat', { code, text });
}

export interface MinigamesSummaryResponse {
  waitingMafia: number;
  waitingBattleship: number;
  waitingRace: number;
  totalWaiting: number;
}

export async function fetchMinigamesSummary(): Promise<MinigamesSummaryResponse | null> {
  if (!token) return null;
  const res = await request('/minigames/summary');
  if (!res || !res.ok) return null;
  const waitingMafia = Math.max(0, Math.floor(Number(res.waitingMafia) || 0));
  const waitingBattleship = Math.max(0, Math.floor(Number(res.waitingBattleship) || 0));
  const waitingRace = Math.max(0, Math.floor(Number(res.waitingRace) || 0));
  return {
    waitingMafia,
    waitingBattleship,
    waitingRace,
    totalWaiting: waitingMafia + waitingBattleship + waitingRace,
  };
}

export async function updateTgNotificationsRemote(enabled: boolean): Promise<boolean> {
  if (!token) return false;
  const res = await request('/settings/notifications', {
    method: 'POST',
    body: JSON.stringify({ enabled: Boolean(enabled) }),
  });
  return Boolean(res?.ok);
}

export interface ServerNotificationItem {
  id: number;
  category: string;
  title: string;
  body: string;
  createdAt: string;
}

export async function fetchPendingNotifications(): Promise<ServerNotificationItem[]> {
  if (!token) return [];
  const res = await request('/notifications/inbox', { method: 'GET' });
  if (!res?.ok || !Array.isArray(res.items)) return [];
  return (res.items as Array<Record<string, unknown>>)
    .map((r) => ({
      id: Math.trunc(Number(r.id) || 0),
      category: typeof r.category === 'string' ? r.category : 'general',
      title: typeof r.title === 'string' ? r.title : 'CryptoHobo',
      body: typeof r.body === 'string' ? r.body : '',
      createdAt: typeof r.createdAt === 'string' ? r.createdAt : '',
    }))
    .filter((item) => item.id > 0 && item.body.length > 0);
}

export async function ackPendingNotifications(ids: number[]): Promise<boolean> {
  if (!token || ids.length === 0) return false;
  const res = await request('/notifications/ack', {
    method: 'POST',
    body: JSON.stringify({ ids }),
  });
  return Boolean(res?.ok);
}

export async function registerPushDeviceToken(
  deviceToken: string,
  platform: 'android' | 'ios' | 'web' = 'android'
): Promise<boolean> {
  if (!token || !deviceToken) return false;
  const res = await request('/notifications/device-token', {
    method: 'POST',
    body: JSON.stringify({ token: deviceToken, platform }),
  });
  return Boolean(res?.ok);
}

export async function unregisterPushDeviceToken(deviceToken?: string): Promise<boolean> {
  if (!token) return false;
  const res = await request('/notifications/device-token', {
    method: 'DELETE',
    body: JSON.stringify(deviceToken ? { token: deviceToken } : {}),
  });
  return Boolean(res?.ok);
}

/**
 * Fetches server-authoritative global coin prices & synchronized news.
 * Pass `sinceTick` for a lightweight (~350B) delta update containing only new ticks.
 */
export async function fetchAuthoritativeMarket(
  sinceTick?: number | null
): Promise<AuthoritativeMarketResponse | null> {
  const qs =
    typeof sinceTick === 'number' && Number.isSafeInteger(sinceTick) && sinceTick > 0
      ? `?since=${sinceTick}`
      : '';
  try {
    const res = await apiFetch(`/market${qs}`, {
      method: 'GET',
      headers: {
        ...(SUPABASE_ANON_KEY ? { apikey: SUPABASE_ANON_KEY } : {}),
      },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as AuthoritativeMarketResponse | null;
    if (!data || !data.ok || typeof data.tickSeq !== 'number') return null;
    return data;
  } catch {
    return null;
  }
}

export async function fetchMarketCandles(
  coinId: CoinId,
  tf: Exclude<ChartTimeframe, '2m'>
): Promise<AuthoritativeMarketCandlesResponse | null> {
  try {
    const res = await apiFetch(
      `/market/candles?coin=${encodeURIComponent(coinId)}&tf=${encodeURIComponent(tf)}`,
      {
        method: 'GET',
        headers: {
          ...(SUPABASE_ANON_KEY ? { apikey: SUPABASE_ANON_KEY } : {}),
        },
      }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as AuthoritativeMarketCandlesResponse | null;
    if (!data || !data.ok || !Array.isArray(data.candles)) return null;
    return data;
  } catch {
    return null;
  }
}

/**
 * Returns the live Server-Sent Events URL for persistent Bun servers (RU VPS / local Bun).
 * Returns null for stateless Supabase Edge Functions, where lightweight delta polling is used instead.
 */
export function getMarketStreamUrl(): string | null {
  if (activeServerRegion === 'ru' && RU_SERVER_URL) {
    return buildStandaloneEndpoint(RU_SERVER_URL, '/market/stream');
  }
  if (SUPABASE_URLS.length === 0) {
    return `${LOCAL_API_ROOT}/market/stream`;
  }
  const euBase = getActiveSupabaseBaseUrl();
  if (euBase && !isSupabaseManagedHost(euBase)) {
    return buildStandaloneEndpoint(euBase, '/market/stream');
  }
  return null;
}

export interface GameNotifyEventPayload {
  eventType: 'limit_filled' | 'futures_closed' | 'side_job_done' | 'weekend_sprint';
  coinId?: string;
  side?: string;
  pnlUsd?: number;
  reason?: 'tp' | 'sl' | 'liq';
}

export async function notifyGameEvent(payload: GameNotifyEventPayload): Promise<void> {
  if (!token) return;
  try {
    await request('/notify/event', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  } catch {
    // Non-critical background notification
  }
}

/** Permanently deletes the signed-in account and all associated cloud save & social records. */
export async function deleteMyAccount(): Promise<{ ok: boolean; error?: string }> {
  if (!token) return { ok: false, error: 'unauthorized' };
  try {
    const res = await apiFetch('/account/delete', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(SUPABASE_ANON_KEY ? { apikey: SUPABASE_ANON_KEY } : {}),
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ confirm: 'DELETE' }),
    });
    const data = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
    if (res.ok && data?.ok) return { ok: true };
    return { ok: false, error: data?.error || 'delete_failed' };
  } catch {
    return { ok: false, error: 'network_error' };
  }
}

export type FriendRelation = 'none' | 'friend' | 'incoming' | 'outgoing';

export interface FriendEntry {
  friendshipId: string;
  id: string;
  nick: string;
  avatar: string;
  tag: string;
  netWorth: number;
  seasonPoints: number;
  isOnline: boolean;
  sinceAt: string;
}

export interface FriendRequestEntry {
  friendshipId: string;
  id: string;
  nick: string;
  avatar: string;
  tag: string;
  seasonPoints: number;
  isOnline: boolean;
  createdAt: string;
}

export interface FriendSearchPlayer {
  id: string;
  nick: string;
  avatar: string;
  tag: string;
  seasonPoints: number;
  isOnline: boolean;
  relation: FriendRelation;
  friendshipId: string | null;
}

export interface FriendsSnapshot {
  friends: FriendEntry[];
  incoming: FriendRequestEntry[];
  outgoing: FriendRequestEntry[];
}

export async function fetchFriends(): Promise<FriendsSnapshot | null> {
  if (!token) return null;
  const res = await request('/friends', { method: 'GET' });
  if (!res || !Array.isArray(res.friends)) return null;
  return {
    friends: res.friends as FriendEntry[],
    incoming: Array.isArray(res.incoming) ? (res.incoming as FriendRequestEntry[]) : [],
    outgoing: Array.isArray(res.outgoing) ? (res.outgoing as FriendRequestEntry[]) : [],
  };
}

export async function searchFriends(query: string): Promise<FriendSearchPlayer[]> {
  if (!token) return [];
  const q = query.trim().slice(0, 32);
  if (!q) return [];
  const res = await request(`/friends/search?q=${encodeURIComponent(q)}`, { method: 'GET' });
  return Array.isArray(res?.players) ? (res.players as FriendSearchPlayer[]) : [];
}

export async function sendFriendRequestRemote(targetUserId: string): Promise<{
  ok: boolean;
  status?: 'pending' | 'accepted';
  autoAccepted?: boolean;
  friendshipId?: string;
  error?: string;
}> {
  if (!token) return { ok: false, error: 'unauthorized' };
  const res = await request('/friends/request', {
    method: 'POST',
    body: JSON.stringify({ targetUserId }),
  });
  if (res?.ok) {
    return {
      ok: true,
      status: res.status === 'accepted' ? 'accepted' : 'pending',
      autoAccepted: Boolean(res.autoAccepted),
      friendshipId: typeof res.friendshipId === 'string' ? res.friendshipId : undefined,
    };
  }
  return { ok: false, error: typeof res?.error === 'string' ? res.error : 'request_failed' };
}

export async function respondFriendRequestRemote(
  friendshipId: string,
  accept: boolean
): Promise<{ ok: boolean; status?: 'accepted' | 'declined'; error?: string }> {
  if (!token) return { ok: false, error: 'unauthorized' };
  const res = await request('/friends/respond', {
    method: 'POST',
    body: JSON.stringify({ friendshipId, accept }),
  });
  if (res?.ok) {
    return { ok: true, status: res.status === 'accepted' ? 'accepted' : 'declined' };
  }
  return { ok: false, error: typeof res?.error === 'string' ? res.error : 'respond_failed' };
}

export async function removeFriendRemote(friendUserId: string): Promise<boolean> {
  if (!token) return false;
  const res = await request('/friends/remove', {
    method: 'POST',
    body: JSON.stringify({ friendUserId }),
  });
  return Boolean(res?.ok);
}

export async function inviteFriendsToRoomRemote(params: {
  recipientIds: string[];
  game: 'mafia' | 'battleship' | 'race';
  code: string;
  roomTitle?: string;
}): Promise<{ ok: boolean; sentCount?: number; error?: string }> {
  if (!token) return { ok: false, error: 'unauthorized' };
  const res = await request('/friends/invite-room', {
    method: 'POST',
    body: JSON.stringify(params),
  });
  if (res?.ok) {
    return { ok: true, sentCount: Math.max(0, Number(res.sentCount) || 0) };
  }
  return { ok: false, error: typeof res?.error === 'string' ? res.error : 'invite_failed' };
}

