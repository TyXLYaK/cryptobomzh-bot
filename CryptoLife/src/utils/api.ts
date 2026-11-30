// Клиентский слой синхронизации с backend.
// Игра остаётся local-first: локальное сохранение главное, сервер — фон и лидерборд.
import type { CoinId } from '../types/game';

const LEGACY_TOKEN_KEY = 'cryptobomzh_session_v1';
const SYNC_MIN_INTERVAL_MS = 5000;
const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL?.replace(/\/+$/, '') || '';
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY || '';
const API_ROOT = SUPABASE_URL ? `${SUPABASE_URL}/functions/v1/game-api` : '/api';

export interface LeaderRow {
  id: string;
  nick: string;
  avatar: string;
  tag: string;
  points: number;
  isPlayer: boolean;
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

// Keep session bearer token in memory only (never persist credentials in localStorage).
let token: string | null = null;
try {
  localStorage.removeItem(LEGACY_TOKEN_KEY);
} catch {
  // ignore storage restrictions
}

let serverMode: 'dev' | 'prod' | null = null;
let serverReferralCode: string | null = null;
let pending: SyncPayload | null = null;
let flushTimer: number | null = null;
let lastFlushAt = 0;

function endpoint(path: string): string {
  if (!SUPABASE_URL) return `${API_ROOT}${path}`;
  const [pathname, queryString = ''] = path.split('?');
  const query = new URLSearchParams(queryString);
  query.set('action', pathname.replace(/^\/+/, ''));
  return `${API_ROOT}?${query.toString()}`;
}

export function getServerMode(): 'dev' | 'prod' | null {
  return serverMode;
}

export function getServerReferralCode(): string | null {
  return serverReferralCode;
}

export function hasSession(): boolean {
  return token != null;
}

async function request(path: string, init: RequestInit = {}): Promise<any | null> {
  try {
    const res = await fetch(endpoint(path), {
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
export async function auth(initData: string, displayName?: string): Promise<boolean> {
  const body: Record<string, unknown> = {};
  if (initData) {
    body.initData = initData;
  } else {
    body.devUser = { id: 1, username: 'dev_player', displayName: displayName || 'Тестовый Бомж' };
  }
  const res = await request('/auth', { method: 'POST', body: JSON.stringify(body) });
  if (res?.token) {
    token = String(res.token);
    serverMode = (res.mode as 'dev' | 'prod') ?? null;
    if (typeof res.referralCode === 'string' && res.referralCode) {
      serverReferralCode = res.referralCode;
    }
    return true;
  }
  return false;
}

function flush(): void {
  if (!pending) return;
  const payload = pending;
  pending = null;
  lastFlushAt = Date.now();
  void request('/sync', { method: 'POST', body: JSON.stringify(payload) });
}

/** Ставит свежий снимок в очередь; отправка не чаще раз в 5 секунд, всегда последний. */
export function queueSync(payload: SyncPayload): void {
  if (!token) return;
  pending = payload;
  if (flushTimer != null) return;
  const since = Date.now() - lastFlushAt;
  // Всегда отправляем асинхронно, чтобы не выполнять сеть во время рендера.
  const delay = since >= SYNC_MIN_INTERVAL_MS ? 0 : SYNC_MIN_INTERVAL_MS - since;
  flushTimer = window.setTimeout(() => {
    flushTimer = null;
    flush();
  }, delay);
}

/** Топ игроков сезона с сервера. null — если сервер недоступен. */
export async function fetchLeaderboard(season: number, limit = 50): Promise<LeaderRow[] | null> {
  const res = await request(`/leaderboard?season=${season}&limit=${limit}`);
  return res && Array.isArray(res.rows) ? (res.rows as LeaderRow[]) : null;
}

/** Reads the authenticated player's latest cloud save. */
export async function fetchSavedState(): Promise<RemoteSave | null> {
  const res = await request('/state');
  const save = res?.save;
  if (!save || typeof save.state !== 'object' || !Array.isArray(save.coins)) return null;
  return save as RemoteSave;
}

export interface RemoteInvitee {
  id: string;
  nick: string;
  avatar: string;
  joinedAtMs: number;
  qualified: boolean;
  rewardClaimed: boolean;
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
  try {
    const res = await fetch(endpoint('/stars/create-invoice'), {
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
