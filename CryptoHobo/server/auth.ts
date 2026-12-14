import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

export interface PlayerIdentity {
  id: number;
  username: string;
  displayName: string;
  startParam?: string;
}

const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN || '';
const IS_PRODUCTION = process.env.NODE_ENV === 'production';
// Dev auth is opt-in and must never be enabled in production.
export const DEV_MODE = !IS_PRODUCTION && process.env.DEV_AUTH === '1';
const SESSION_SECRET =
  process.env.SESSION_SECRET || (IS_PRODUCTION ? '' : randomBytes(32).toString('hex'));
const MAX_AUTH_AGE_SEC = 60 * 60 * 24; // initData валиден сутки

export function assertAuthConfig(): void {
  const origins = (process.env.ALLOWED_ORIGINS || '').split(',').map((origin) => origin.trim()).filter(Boolean);
  if (
    IS_PRODUCTION &&
    (SESSION_SECRET.length < 32 || process.env.DEV_AUTH === '1' || origins.length === 0)
  ) {
    throw new Error(
      'Production requires ALLOWED_ORIGINS and a SESSION_SECRET of at least 32 characters (DEV_AUTH must not be 1)'
    );
  }
  if (IS_PRODUCTION && !BOT_TOKEN) {
    console.warn('[auth] Running in production without TELEGRAM_BOT_TOKEN; Telegram login and Stars disabled.');
  }
}

function hmac(key: string | Buffer, data: string): Buffer {
  return createHmac('sha256', key).update(data).digest();
}

/**
 * Проверка подписи Telegram WebApp initData (HMAC-SHA256).
 * Схема из официальных доков:
 *   secret = HMAC_SHA256(key="WebAppData", msg=botToken)
 *   hash   = HMAC_SHA256(key=secret,       msg=dataCheckString)
 */
export function validateInitData(
  initData: string,
  botToken = BOT_TOKEN,
  nowMs = Date.now()
): PlayerIdentity | null {
  if (!botToken || !initData || initData.length > 16_384) return null;

  let params: URLSearchParams;
  try {
    params = new URLSearchParams(initData);
  } catch {
    return null;
  }

  const providedHash = params.get('hash');
  if (!providedHash) return null;

  // auth_date: не даём использовать старый перехваченный initData
  const authDate = Number(params.get('auth_date') || 0);
  const nowSec = nowMs / 1000;
  if (!authDate || authDate > nowSec + 30 || nowSec - authDate > MAX_AUTH_AGE_SEC) return null;

  const pairs: string[] = [];
  params.forEach((value, key) => {
    if (key === 'hash') return;
    pairs.push(`${key}=${value}`);
  });
  pairs.sort();
  const dataCheckString = pairs.join('\n');

  const secretKey = hmac('WebAppData', botToken);
  const calculated = hmac(secretKey, dataCheckString).toString('hex');

  if (!/^[a-f0-9]{64}$/i.test(providedHash)) return null;
  const a = Buffer.from(calculated, 'hex');
  const b = Buffer.from(providedHash, 'hex');
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;

  const rawUser = params.get('user');
  if (!rawUser) return null;
  try {
    const u = JSON.parse(rawUser) as { id: number; username?: string; first_name?: string; last_name?: string };
    if (!u?.id) return null;
    const full = [u.first_name, u.last_name].filter(Boolean).join(' ').trim();
    const startParam = (params.get('start_param') || '').trim().slice(0, 80);
    return {
      id: u.id,
      username: u.username || '',
      displayName: full || u.username || 'CryptoBum',
      ...(startParam ? { startParam } : {}),
    };
  } catch {
    return null;
  }
}

/** Подписанный сессионный токен вида base64url(payload).hexHmac */
export function signToken(userId: number, ttlSec = 60 * 60 * 24 * 30): string {
  if (SESSION_SECRET.length < 32) throw new Error('SESSION_SECRET is not configured');
  const payload = Buffer.from(JSON.stringify({ uid: userId, exp: Math.floor(Date.now() / 1000) + ttlSec })).toString(
    'base64url'
  );
  const sig = hmac(SESSION_SECRET, payload).toString('hex');
  return `${payload}.${sig}`;
}

export function verifyToken(token: string): number | null {
  if (!token || SESSION_SECRET.length < 32) return null;
  const idx = token.lastIndexOf('.');
  if (idx < 0) return null;
  const payload = token.slice(0, idx);
  const sig = token.slice(idx + 1);
  const expected = hmac(SESSION_SECRET, payload).toString('hex');
  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as { uid?: number; exp?: number };
    if (!data.uid || !data.exp || data.exp < Date.now() / 1000) return null;
    return data.uid;
  } catch {
    return null;
  }
}

export function signBridgeToken<T extends Record<string, unknown>>(data: T, ttlSec = 300): string {
  if (SESSION_SECRET.length < 32) throw new Error('SESSION_SECRET is not configured');
  const payload = Buffer.from(
    JSON.stringify({ ...data, exp: Math.floor(Date.now() / 1000) + ttlSec })
  ).toString('base64url');
  const sig = hmac(SESSION_SECRET, `bridge:${payload}`).toString('hex');
  return `${payload}.${sig}`;
}

export function verifyBridgeToken<T extends Record<string, unknown>>(token: string): (T & { exp: number }) | null {
  if (!token || SESSION_SECRET.length < 32) return null;
  const idx = token.lastIndexOf('.');
  if (idx < 0) return null;
  const payload = token.slice(0, idx);
  const sig = token.slice(idx + 1);
  const expected = hmac(SESSION_SECRET, `bridge:${payload}`).toString('hex');
  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as T & { exp?: number };
    if (!parsed || typeof parsed.exp !== 'number' || parsed.exp < Date.now() / 1000) return null;
    return parsed as T & { exp: number };
  } catch {
    return null;
  }
}
