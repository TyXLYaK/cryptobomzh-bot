import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { db, withTransaction } from './db';
import {
  DEV_MODE,
  signBridgeToken,
  signToken,
  validateInitData,
  verifyBridgeToken,
  type PlayerIdentity,
} from './auth';
import { sanitizeAndVerifySync } from '../src/core/antiCheat';
import { normalizeTrafficSourceTag } from '../src/core/attribution';
import { sanitizeWebDisplayName, normalizeWebEmail, isValidWebEmail } from './webAuthAndPaddle';
import { handleBillingRoutes } from './routes/billingRoutes';
import { handleP2PRoutes } from './routes/p2pRoutes';

const REF_CODE_PATTERN = /^CB[A-Z0-9]{6,10}$/;

const APK_OAUTH_REDIRECT = 'com.cryptobomzh.game://auth-callback';

let cachedBotUsername = (process.env.TELEGRAM_BOT_USERNAME || '').trim().replace(/^@/, '');

const PREPARED_SHARE_MAX_ITEMS = 120;
const preparedShareImages = new Map<string, { data: Buffer; expiresAt: number }>();

function prunePreparedShareImages(nowMs = Date.now()): void {
  for (const [k, v] of preparedShareImages) {
    if (v.expiresAt <= nowMs) {
      preparedShareImages.delete(k);
    }
  }
  while (preparedShareImages.size > PREPARED_SHARE_MAX_ITEMS) {
    const oldest = preparedShareImages.keys().next().value;
    if (!oldest) break;
    preparedShareImages.delete(oldest);
  }
}

export function generateReferralCode(seed: number, attempt = 0): string {
  const mixed = Math.abs((seed * 2654435761 + attempt * 1013904223) >>> 0);
  const tail = mixed.toString(36).toUpperCase().padStart(6, '0').slice(0, 6);
  const checksum = ((seed + attempt * 7) % 36).toString(36).toUpperCase();
  return `CB${tail}${checksum}`;
}

export function normalizeReferralCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function sha256Hex(raw: string): string {
  return createHash('sha256').update(raw, 'utf8').digest('hex');
}

function generateAuthLinkCode(): string {
  return randomBytes(18).toString('base64url');
}

export async function resolveTelegramBotUsername(botToken: string): Promise<string> {
  if (cachedBotUsername) return cachedBotUsername;
  if (!botToken) return '';
  try {
    const res = await fetch(`https://api.telegram.org/bot${botToken}/getMe`, {
      signal: AbortSignal.timeout(5_000),
    });
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      result?: { username?: unknown };
    } | null;
    if (res.ok && data?.ok && typeof data.result?.username === 'string') {
      cachedBotUsername = data.result.username.trim().replace(/^@/, '');
      return cachedBotUsername;
    }
  } catch {
    // ignore transient lookup failures
  }
  return '';
}

export async function approveTelegramAuthLinkFromWebhook(params: {
  rawCode: string;
  tgUserId: number;
  username: string;
  displayName: string;
  startParam?: string;
}): Promise<{ ok: boolean; status: 'approved' | 'expired' | 'invalid' }> {
  const code = params.rawCode.trim();
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(code)) {
    return { ok: false, status: 'invalid' };
  }
  const codeHash = sha256Hex(code);
  const res = await db.query<{ code_hash: string }>(
    `update telegram_auth_links
     set status = 'approved',
         tg_user_id = $2,
         tg_username = $3,
         tg_display_name = $4,
         start_param = coalesce(nullif($5, ''), start_param)
     where code_hash = $1
       and status = 'pending'
       and expires_at > now()
     returning code_hash`,
    [
      codeHash,
      params.tgUserId,
      params.username.slice(0, 64),
      params.displayName.slice(0, 128),
      (params.startParam || '').slice(0, 80),
    ]
  );
  if (res.rows.length === 0) {
    const existingRes = await db.query<{ status: string; tg_user_id: string | number | null }>(
      `select status, tg_user_id from telegram_auth_links
       where code_hash = $1 and expires_at > now()
       limit 1`,
      [codeHash]
    );
    const existing = existingRes.rows[0];
    if (existing && existing.status === 'approved' && Number(existing.tg_user_id) === params.tgUserId) {
      return { ok: true, status: 'approved' };
    }
    return { ok: false, status: 'expired' };
  }
  return { ok: true, status: 'approved' };
}

function getCurrentSeasonNum(): number {
  return Math.floor(Math.max(0, Date.now() - Date.UTC(2026, 10, 16, 0, 0, 0)) / (21 * 86_400_000)) + 1;
}

async function issueTelegramPlayerSession(
  identity: PlayerIdentity,
  isAdminUser: (uid: number | null) => boolean
): Promise<
  | {
      ok: true;
      token: string;
      user: { id: number; username: string; displayName: string };
      referralCode: string;
      nicknameChanges: number;
      nicknameChangesLeft: number;
      isNewAccount: boolean;
      isAdmin: boolean;
      mode: 'dev' | 'prod';
    }
  | { ok: false; reason: string }
> {
  const incomingSource = normalizeTrafficSourceTag(identity.startParam || '');
  const authSeasonNum = getCurrentSeasonNum();

  const prevRes = await db.query<{
    display_name: string | null;
    nickname_changes: number | null;
    referral_code: string | null;
    is_banned: boolean;
    cheat_reason: string | null;
  }>(
    `select display_name, nickname_changes, referral_code, is_banned, cheat_reason
     from players where user_id = $1`,
    [identity.id]
  );
  const prev = prevRes.rows[0] || null;
  if (prev?.is_banned) {
    return { ok: false, reason: prev.cheat_reason || 'integrity_violation' };
  }

  const isNewAccount = !prev;
  const nicknameChanges = Math.max(0, Math.min(1, Math.trunc(Number(prev?.nickname_changes) || 0)));
  const effectiveDisplayName =
    nicknameChanges > 0 && typeof prev?.display_name === 'string' && prev.display_name.trim()
      ? prev.display_name.trim()
      : identity.displayName;
  const referralCode =
    typeof prev?.referral_code === 'string' && prev.referral_code
      ? prev.referral_code
      : generateReferralCode(identity.id, 0);

  const upRes = await db.query<{
    is_banned: boolean;
    cheat_reason: string | null;
    display_name: string;
    nickname_changes: number;
    referral_code: string | null;
  }>(
    `insert into players (user_id, username, display_name, referral_code, traffic_source, season_number)
     values ($1, $2, $3, $4, $5, $6)
     on conflict (user_id) do update set
       username = excluded.username,
       display_name = case
         when players.nickname_changes > 0 then players.display_name
         else excluded.display_name
       end,
       referral_code = coalesce(players.referral_code, excluded.referral_code),
       traffic_source = coalesce(nullif(players.traffic_source, ''), excluded.traffic_source),
       updated_at = now()
     returning is_banned, cheat_reason, display_name, nickname_changes, referral_code`,
    [
      identity.id,
      identity.username,
      effectiveDisplayName,
      referralCode,
      incomingSource,
      authSeasonNum,
    ]
  );
  const row = upRes.rows[0];
  if (row?.is_banned) {
    return { ok: false, reason: row.cheat_reason || 'integrity_violation' };
  }

  const finalChanges = Math.max(0, Math.min(1, Math.trunc(Number(row?.nickname_changes) || 0)));
  const finalName = row?.display_name || effectiveDisplayName;
  const finalRefCode = row?.referral_code || referralCode;

  return {
    ok: true,
    token: signToken(identity.id),
    user: { id: identity.id, username: identity.username, displayName: finalName },
    referralCode: finalRefCode,
    nicknameChanges: finalChanges,
    nicknameChangesLeft: Math.max(0, 1 - finalChanges),
    isNewAccount,
    isAdmin: isAdminUser(identity.id),
    mode: DEV_MODE ? 'dev' : 'prod',
  };
}



interface FcmServiceAccount {
  project_id: string;
  client_email: string;
  private_key: string;
}

let cachedFcmAccount: FcmServiceAccount | null | undefined;
let cachedFcmConfigError = 'missing_fcm_service_account';
let cachedFcmToken: { token: string; expiresAt: number } | null = null;

function getFcmServiceAccount(): FcmServiceAccount | null {
  if (cachedFcmAccount !== undefined) return cachedFcmAccount;
  const rawB64 = (process.env.FCM_SERVICE_ACCOUNT_JSON_BASE64 || '').trim().replace(/\s+/g, '');
  let raw = (process.env.FCM_SERVICE_ACCOUNT_JSON || '').trim();
  if (rawB64) {
    try {
      raw = Buffer.from(rawB64, 'base64').toString('utf8').trim();
    } catch {
      console.warn('[fcm] invalid FCM_SERVICE_ACCOUNT_JSON_BASE64 encoding');
      cachedFcmConfigError = 'bad_fcm_base64';
      cachedFcmAccount = null;
      return null;
    }
  }
  if (!raw) {
    cachedFcmConfigError = 'missing_fcm_service_account';
    cachedFcmAccount = null;
    return null;
  }
  try {
    const parsed = JSON.parse(raw) as Partial<FcmServiceAccount>;
    if (
      typeof parsed.project_id === 'string' &&
      typeof parsed.client_email === 'string' &&
      typeof parsed.private_key === 'string' &&
      parsed.project_id &&
      parsed.client_email &&
      parsed.private_key.includes('PRIVATE KEY')
    ) {
      cachedFcmConfigError = '';
      cachedFcmAccount = {
        project_id: parsed.project_id,
        client_email: parsed.client_email,
        private_key: parsed.private_key.replace(/\\n/g, '\n'),
      };
      return cachedFcmAccount;
    }
    cachedFcmConfigError = 'fcm_json_missing_private_key';
    console.warn('[fcm] service account JSON missing required fields');
  } catch {
    cachedFcmConfigError = 'malformed_fcm_json';
    console.warn('[fcm] malformed FCM service account JSON');
  }
  cachedFcmAccount = null;
  return null;
}

function base64UrlEncodeBytes(bytes: Uint8Array): string {
  return Buffer.from(bytes)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function pemToArrayBuffer(pem: string): ArrayBuffer {
  const b64 = pem
    .replace(/-----BEGIN [^-]+-----/g, '')
    .replace(/-----END [^-]+-----/g, '')
    .replace(/\s+/g, '');
  const buf = Buffer.from(b64, 'base64');
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
}

async function getFcmAccessToken(sa: FcmServiceAccount): Promise<string | null> {
  const now = Date.now();
  if (cachedFcmToken && cachedFcmToken.expiresAt - 60_000 > now) {
    return cachedFcmToken.token;
  }
  try {
    const nowSec = Math.floor(now / 1000);
    const enc = new TextEncoder();
    const header = base64UrlEncodeBytes(enc.encode(JSON.stringify({ alg: 'RS256', typ: 'JWT' })));
    const claim = base64UrlEncodeBytes(
      enc.encode(
        JSON.stringify({
          iss: sa.client_email,
          scope: 'https://www.googleapis.com/auth/firebase.messaging',
          aud: 'https://oauth2.googleapis.com/token',
          iat: nowSec,
          exp: nowSec + 3500,
        })
      )
    );
    const unsigned = `${header}.${claim}`;
    const key = await crypto.subtle.importKey(
      'pkcs8',
      pemToArrayBuffer(sa.private_key),
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['sign']
    );
    const sig = new Uint8Array(
      await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, enc.encode(unsigned))
    );
    const jwt = `${unsigned}.${base64UrlEncodeBytes(sig)}`;
    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      signal: AbortSignal.timeout(6_000),
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion: jwt,
      }),
    });
    if (!res.ok) {
      const errTxt = await res.text().catch(() => '');
      console.warn(`[fcm] oauth failed status=${res.status} body=${errTxt.slice(0, 160)}`);
      return null;
    }
    const data = (await res.json()) as { access_token?: string; expires_in?: number };
    if (!data.access_token) {
      console.warn('[fcm] oauth response missing access_token');
      return null;
    }
    cachedFcmToken = {
      token: data.access_token,
      expiresAt: now + Math.max(300, Number(data.expires_in) || 3500) * 1000,
    };
    return data.access_token;
  } catch (err) {
    console.warn(`[fcm] oauth exception: ${err instanceof Error ? err.message : String(err)}`);
    return null;
  }
}

function inferNotificationMeta(text: string): { category: string; title: string } {
  const lower = text.toLowerCase();
  if (lower.includes('p2p') || lower.includes('сделк') || lower.includes('ордер')) {
    return { category: 'p2p', title: 'CryptoHobo · P2P сделка' };
  }
  if (lower.includes('клан') || lower.includes('приглаш')) {
    return { category: 'clan', title: 'CryptoHobo · Клан' };
  }
  if (lower.includes('мафи') || lower.includes('морск') || lower.includes('гонк')) {
    return { category: 'minigame', title: 'CryptoHobo · Мини-игры' };
  }
  if (lower.includes('турнир') || lower.includes('tournament')) {
    return { category: 'tournament', title: 'CryptoHobo · Турнир' };
  }
  if (lower.includes('личн') || lower.includes('сообщен')) {
    return { category: 'dm', title: 'CryptoHobo · Сообщение' };
  }
  return { category: 'general', title: 'CryptoHobo' };
}

function stripPushDecorations(raw: string): string {
  return String(raw || '')
    .replace(/\p{Extended_Pictographic}/gu, '')
    .replace(/[\uFE0F\u200D\u20E3]/g, '')
    .replace(/━+/g, ' ')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s*\|\s*/g, ' · ')
    .replace(/\s*·\s*(?:·\s*)+/g, ' · ')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s·:;,\-–—]+|[\s·:;,\-–—]+$/g, '')
    .trim();
}

function clampAtWordBoundary(text: string, maxLen: number): string {
  if (text.length <= maxLen) return text;
  const sliced = text.slice(0, Math.max(1, maxLen - 1));
  const lastSpace = sliced.lastIndexOf(' ');
  const trimmed = lastSpace >= Math.floor(maxLen * 0.55) ? sliced.slice(0, lastSpace) : sliced;
  return `${trimmed.replace(/[\s·:;,\-–—]+$/g, '').trim()}…`;
}

export function formatCompactPushTitle(raw: string, maxLen = 42): string {
  const cleaned = stripPushDecorations(raw) || 'CryptoHobo';
  return clampAtWordBoundary(cleaned, maxLen);
}

export function formatCompactPushText(raw: string, maxLen = 115): string {
  const cleaned = stripPushDecorations(raw);
  if (!cleaned) return '';
  return clampAtWordBoundary(cleaned, maxLen);
}

async function sendFcmPushToPlayer(
  targetUserId: number,
  title: string,
  body: string,
  category: string
): Promise<boolean> {
  const sa = getFcmServiceAccount();
  if (!sa) {
    console.warn('[fcm] skipped: FCM service account is not configured');
    return false;
  }
  try {
    const tokensRes = await db.query<{ token: string }>(
      `select token from player_device_tokens where user_id = $1 order by updated_at desc limit 5`,
      [targetUserId]
    );
    if (tokensRes.rows.length === 0) {
      console.warn(`[fcm] skipped: no registered device token for user=${targetUserId}`);
      return false;
    }
    const accessToken = await getFcmAccessToken(sa);
    if (!accessToken) {
      console.warn(`[fcm] skipped: could not obtain OAuth access token for user=${targetUserId}`);
      return false;
    }
    const safeTitle = formatCompactPushTitle(title, 42);
    const safeBody = formatCompactPushText(body, 115);
    let deliveredAny = false;
    for (const row of tokensRes.rows) {
      const fcmRes = await fetch(
        `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(sa.project_id)}/messages:send`,
        {
          method: 'POST',
          signal: AbortSignal.timeout(6_000),
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({
            message: {
              token: row.token,
              notification: { title: safeTitle, body: safeBody },
              android: {
                priority: 'HIGH',
                ttl: '86400s',
                notification: {
                  channel_id: 'gameplay_alerts',
                  sound: 'default',
                  default_sound: true,
                  default_vibrate_timings: true,
                  notification_priority: 'PRIORITY_HIGH',
                  visibility: 'PUBLIC',
                  color: '#10b981',
                },
              },
              data: { category, title: safeTitle, body: safeBody },
            },
          }),
        }
      );
      if (fcmRes.ok) {
        deliveredAny = true;
      } else {
        let shouldDeleteToken = fcmRes.status === 404 || fcmRes.status === 410;
        if (fcmRes.status === 401) {
          cachedFcmToken = null;
        }
        try {
          const errBody = (await fcmRes.json()) as {
            error?: {
              status?: string;
              message?: string;
              details?: Array<{ errorCode?: string }>;
            };
          };
          const errStatus = errBody?.error?.status || '';
          const errCodes = (errBody?.error?.details || [])
            .map((d) => String(d?.errorCode || ''))
            .filter(Boolean);
          const errMsg = String(errBody?.error?.message || '').toLowerCase();
          if (
            errCodes.includes('UNREGISTERED') ||
            (fcmRes.status === 400 &&
              (errCodes.includes('INVALID_ARGUMENT') || errStatus === 'INVALID_ARGUMENT') &&
              errMsg.includes('registration token'))
          ) {
            shouldDeleteToken = true;
          }
          if (!shouldDeleteToken) {
            console.warn(
              `[fcm] send failed status=${fcmRes.status} code=${errCodes.join(',') || errStatus || 'unknown'}`
            );
          }
        } catch {
          if (!shouldDeleteToken) {
            console.warn(`[fcm] send failed status=${fcmRes.status}`);
          }
        }
        if (shouldDeleteToken) {
          await db
            .query(`delete from player_device_tokens where token = $1`, [row.token])
            .catch(() => null);
        }
      }
    }
    return deliveredAny;
  } catch (err) {
    console.warn(`[fcm] send exception: ${err instanceof Error ? err.message : String(err)}`);
    return false;
  }
}

export interface NotificationPrefs {
  trading: boolean;
  social: boolean;
  retention: boolean;
}

export function normalizeNotifPrefs(raw: unknown): NotificationPrefs {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    trading: obj.trading !== false,
    social: obj.social !== false,
    retention: obj.retention !== false,
  };
}

export function resolveNotificationBucket(category: string): keyof NotificationPrefs | null {
  const cat = String(category || '').toLowerCase();
  if (cat === 'trade_alert' || cat === 'limit_filled' || cat === 'futures_closed' || cat === 'trade') {
    return 'trading';
  }
  if (cat === 'dm' || cat === 'clan' || cat === 'p2p' || cat === 'friend' || cat === 'minigame') {
    return 'social';
  }
  if (cat.startsWith('retention_') || cat === 'weekend_sprint') {
    return 'retention';
  }
  return null;
}

export async function notifyPlayerViaTelegramBot(
  botToken: string,
  targetUserId: number,
  text: string,
  options?: { category?: string; title?: string }
): Promise<void> {
  if (!Number.isSafeInteger(targetUserId) || targetUserId <= 0) {
    return;
  }
  const cleanBody = String(text || '').trim().slice(0, 900);
  if (!cleanBody) return;

  try {
    const pref = await db.query<{
      tg_notifications_enabled: boolean | null;
      tg_notif_prefs: unknown;
    }>(
      `select tg_notifications_enabled, tg_notif_prefs from players where user_id = $1`,
      [targetUserId]
    );
    if (pref.rows[0] && pref.rows[0].tg_notifications_enabled === false) return;

    const inferred = inferNotificationMeta(cleanBody);
    const category = options?.category || inferred.category;
    const title = (options?.title || inferred.title).slice(0, 80);

    const bucket = resolveNotificationBucket(category);
    if (bucket && pref.rows[0]) {
      const prefs = normalizeNotifPrefs(pref.rows[0].tg_notif_prefs);
      if (!prefs[bucket]) return;
    }

    // 1. Always enqueue into player_notifications for Android APK / Web delivery
    const fcmDelivered = await sendFcmPushToPlayer(targetUserId, title, cleanBody, category);
    await db
      .query(
        `insert into player_notifications (user_id, category, title, body, delivered_at)
         values ($1, $2, $3, $4, $5)`,
        [targetUserId, category, title, cleanBody, fcmDelivered ? new Date().toISOString() : null]
      )
      .catch(() => null);

    // 2. Telegram Bot delivery for real Telegram user IDs (< 9T web account range)
    if (botToken && targetUserId < 9_000_000_000_000) {
      await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
        method: 'POST',
        signal: AbortSignal.timeout(6_000),
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: targetUserId, text: cleanBody }),
      });
    }
  } catch {
    // ignore notification delivery errors
  }
}

function isAllowedOAuthRedirect(rawUrl: string, allowedOrigins: string[]): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  if (trimmed === APK_OAUTH_REDIRECT) return true;
  try {
    const parsed = new URL(trimmed);
    const origin = parsed.origin;
    const isProd = process.env.NODE_ENV === 'production';
    if (
      origin === 'https://localhost' ||
      origin === 'http://localhost' ||
      origin === 'capacitor://localhost' ||
      (!isProd && (origin === 'http://localhost:3000' || origin === 'http://localhost:5173'))
    ) {
      return true;
    }
    return allowedOrigins.includes(origin);
  } catch {
    return false;
  }
}

function toIsoStr(val: unknown): string {
  if (!val) return '';
  if (val instanceof Date) return val.toISOString();
  return String(val);
}

export interface ExtraRoutesContext {
  req: Request;
  path: string;
  url: URL;
  origin: string | null;
  sendJson: (data: unknown, status?: number) => Response;
  readJson: (req: Request, maxBytes: number) => Promise<Record<string, unknown> | null>;
  authUserId: (req: Request) => number | null;
  isAdminUser: (uid: number | null) => boolean;
  botToken: string;
  webhookSecret?: string;
  allowedOrigins: string[];
  publicBaseUrl: string;
  googleClientId: string;
  googleClientSecret: string;
  marketSecret?: string;
}

type ServerRegionTag = 'eu' | 'ru';

export function resolveServerRegionTag(publicBaseUrl: string): ServerRegionTag {
  const explicit = (process.env.SERVER_REGION || process.env.VITE_SERVER_REGION || '').trim().toLowerCase();
  if (explicit === 'ru') return 'ru';
  if (explicit === 'eu') return 'eu';
  const low = (publicBaseUrl || '').toLowerCase();
  if (low.includes('ru.cryptohobo') || low.includes('//ru.')) return 'ru';
  if (low.includes('eu.cryptohobo') || low.includes('//eu.')) return 'eu';
  if (low.includes('cryptohobo.ru')) return 'ru';
  return 'eu';
}

function sanitizePeerBaseUrl(rawUrl: string): string {
  const trimmed = (rawUrl || '').trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    const isHttpsPublic = parsed.protocol === 'https:' && (host === 'cryptohobo.ru' || host.endsWith('.cryptohobo.ru'));
    const isLocalTest =
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      (host === '127.0.0.1' || host === 'localhost');
    if (!isHttpsPublic && !isLocalTest) return '';
    return parsed.origin;
  } catch {
    return '';
  }
}

export function resolvePeerServerBaseUrl(region: ServerRegionTag): string {
  if (region === 'eu') {
    const candidates = [
      process.env.EU_SERVER_URL || '',
      process.env.VITE_EU_SERVER_URL || '',
      'https://eu.cryptohobo.ru',
    ];
    for (const c of candidates) {
      const ok = sanitizePeerBaseUrl(c);
      if (ok) return ok;
    }
    return 'https://eu.cryptohobo.ru';
  }
  const candidates = [
    process.env.RU_SERVER_URL || '',
    process.env.VITE_RU_SERVER_URL || '',
    'https://ru.cryptohobo.ru',
  ];
  for (const c of candidates) {
    const ok = sanitizePeerBaseUrl(c);
    if (ok) return ok;
  }
  return 'https://ru.cryptohobo.ru';
}

function hasMeaningfulTransferSave(
  playerRow: { net_worth?: number | null; stars_balance?: number | null } | null,
  saveState: Record<string, unknown> | null
): { hasSave: boolean; day: number; netWorth: number; starsBalance: number } {
  const stats =
    saveState && typeof saveState.stats === 'object' && saveState.stats !== null
      ? (saveState.stats as Record<string, unknown>)
      : {};
  const day = Math.max(1, Math.floor(Number(saveState?.day) || 1));
  const tradesCount = Math.max(0, Math.floor(Number(stats.tradesCount) || 0));
  const netWorth = Math.max(0, Number(playerRow?.net_worth ?? saveState?.balance) || 0);
  const starsBalance = Math.max(0, Math.floor(Number(playerRow?.stars_balance) || 0));
  const cosmetics = Array.isArray(saveState?.ownedCosmetics) ? saveState.ownedCosmetics.length : 0;
  const hasProgress = Boolean(
    saveState &&
      (day > 1 ||
        tradesCount > 0 ||
        netWorth > 105 ||
        Boolean(saveState.tutorialDone) ||
        Boolean(saveState.proOwned) ||
        cosmetics > 0 ||
        starsBalance > 0)
  );
  return { hasSave: hasProgress, day, netWorth, starsBalance };
}

export async function handleExtraRoutes(ctx: ExtraRoutesContext): Promise<Response | null> {
  const {
    req,
    path,
    url,
    sendJson,
    readJson,
    authUserId,
    isAdminUser,
    botToken,
    webhookSecret = '',
    allowedOrigins,
    publicBaseUrl,
    googleClientId,
    googleClientSecret,
    marketSecret,
  } = ctx;

  // --- Auth providers discovery -------------------------------------------
  if (path === '/api/auth/providers' && req.method === 'GET') {
    const tgUser = await resolveTelegramBotUsername(botToken);
    return sendJson({
      ok: true,
      email: true,
      google: Boolean(googleClientId && googleClientSecret),
      telegram: Boolean(tgUser || cachedBotUsername),
    });
  }

  // --- Prepared Telegram Mini App rich share cards (Bot API 8.0) ----------
  const shareCardMatch = path.match(/^\/api\/share\/card\/([a-f0-9]{24,48})\.jpg$/);
  if (shareCardMatch && req.method === 'GET') {
    const token = shareCardMatch[1];
    prunePreparedShareImages();
    const entry = preparedShareImages.get(token);
    if (!entry || entry.expiresAt <= Date.now()) {
      preparedShareImages.delete(token);
      return new Response('Not Found', { status: 404 });
    }
    return new Response(new Uint8Array(entry.data), {
      status: 200,
      headers: {
        'Content-Type': 'image/jpeg',
        'Content-Length': String(entry.data.byteLength),
        'Cache-Control': 'public, max-age=900',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  }

  if (path === '/api/share/prepare' && req.method === 'POST') {
    const uid = authUserId(req);
    if (!uid) return sendJson({ ok: false, error: 'unauthorized' }, 401);
    if (!botToken) return sendJson({ ok: false, error: 'bot_token_missing' }, 503);
    if (uid >= 9_000_000_000_000) {
      return sendJson({ ok: false, error: 'telegram_user_required' }, 400);
    }

    const body = (await readJson(req, 650_000)) || {};
    const rawImage = typeof body.imageBase64 === 'string' ? body.imageBase64.trim() : '';
    const cleanedB64 = rawImage.replace(/^data:image\/jpeg;base64,/i, '').replace(/\s+/g, '');
    if (!cleanedB64 || cleanedB64.length > 620_000) {
      return sendJson({ ok: false, error: 'invalid_image' }, 400);
    }
    let imgBuf: Buffer;
    try {
      imgBuf = Buffer.from(cleanedB64, 'base64');
    } catch {
      return sendJson({ ok: false, error: 'invalid_image' }, 400);
    }
    // Verify JPEG magic bytes (FF D8 FF) and bounded size
    if (
      imgBuf.byteLength < 128 ||
      imgBuf.byteLength > 450_000 ||
      imgBuf[0] !== 0xff ||
      imgBuf[1] !== 0xd8 ||
      imgBuf[2] !== 0xff
    ) {
      return sendJson({ ok: false, error: 'jpeg_required' }, 400);
    }

    const rawStartParam = typeof body.startParam === 'string' ? body.startParam.trim() : '';
    const safeStartParam = /^[a-zA-Z0-9_-]{1,64}$/.test(rawStartParam) ? rawStartParam : '';
    const caption = (typeof body.caption === 'string' ? body.caption.trim() : '').slice(0, 950);
    const buttonText =
      (typeof body.buttonText === 'string' ? body.buttonText.trim() : '').slice(0, 48) ||
      '🎮 Открыть CryptoHobo';

    const botUsername = await resolveTelegramBotUsername(botToken);
    if (!botUsername) {
      return sendJson({ ok: false, error: 'bot_username_unavailable' }, 503);
    }
    const shortName = String(process.env.TELEGRAM_APP_SHORT_NAME || '')
      .trim()
      .replace(/^\/+|\/+$/g, '');
    const baseBotUrl = shortName
      ? `https://t.me/${encodeURIComponent(botUsername)}/${encodeURIComponent(shortName)}`
      : `https://t.me/${encodeURIComponent(botUsername)}`;
    const targetUrl = safeStartParam
      ? `${baseBotUrl}?startapp=${encodeURIComponent(safeStartParam)}`
      : baseBotUrl;

    const originBase = String(publicBaseUrl || url.origin || '').trim().replace(/\/+$/, '');
    if (!/^https:\/\/(?!localhost\b|127\.0\.0\.1\b)/i.test(originBase)) {
      return sendJson({ ok: false, error: 'public_url_unavailable' }, 503);
    }

    const token = randomBytes(16).toString('hex');
    prunePreparedShareImages();
    preparedShareImages.set(token, {
      data: imgBuf,
      expiresAt: Date.now() + 15 * 60_000,
    });

    const photoUrl = `${originBase}/api/share/card/${token}.jpg`;
    try {
      const tgRes = await fetch(`https://api.telegram.org/bot${botToken}/savePreparedInlineMessage`, {
        method: 'POST',
        signal: AbortSignal.timeout(7_000),
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          user_id: uid,
          allow_user_chats: true,
          allow_bot_chats: true,
          allow_group_chats: true,
          allow_channel_chats: true,
          result: {
            type: 'photo',
            id: token,
            photo_url: photoUrl,
            thumbnail_url: photoUrl,
            photo_width: 1080,
            photo_height: 620,
            caption,
            reply_markup: {
              inline_keyboard: [[{ text: buttonText, url: targetUrl }]],
            },
          },
        }),
      });
      const tgData = (await tgRes.json().catch(() => null)) as {
        ok?: boolean;
        result?: { id?: string };
        description?: string;
      } | null;
      if (!tgRes.ok || !tgData?.ok || !tgData?.result?.id) {
        preparedShareImages.delete(token);
        return sendJson(
          {
            ok: false,
            error: tgData?.description || 'telegram_prepare_failed',
          },
          502
        );
      }
      return sendJson({
        ok: true,
        preparedMessageId: String(tgData.result.id),
        url: targetUrl,
      });
    } catch {
      preparedShareImages.delete(token);
      return sendJson({ ok: false, error: 'telegram_prepare_error' }, 502);
    }
  }

  // --- APK / Mobile Phone Notifications (Inbox + FCM device token) --------
  if (path === '/api/notifications/inbox' && req.method === 'GET') {
    const uid = authUserId(req);
    if (!uid) return sendJson({ error: 'unauthorized' }, 401);
    const res = await db.query<{
      id: number;
      category: string;
      title: string;
      body: string;
      created_at: string;
    }>(
      `select id, category, title, body, created_at
       from player_notifications
       where user_id = $1 and delivered_at is null
         and created_at >= now() - interval '7 days'
       order by id asc
       limit 20`,
      [uid]
    );
    return sendJson({
      ok: true,
      items: res.rows.map((r) => ({
        id: Number(r.id),
        category: String(r.category || 'general'),
        title: String(r.title || 'CryptoHobo'),
        body: String(r.body || ''),
        createdAt: toIsoStr(r.created_at),
      })),
    });
  }

  if (path === '/api/notifications/ack' && req.method === 'POST') {
    const uid = authUserId(req);
    if (!uid) return sendJson({ error: 'unauthorized' }, 401);
    const body = await readJson(req, 4_000);
    const rawIds = Array.isArray(body?.ids) ? body.ids : [];
    const ids = rawIds
      .map((v) => Math.trunc(Number(v)))
      .filter((n) => Number.isSafeInteger(n) && n > 0)
      .slice(0, 50);
    if (ids.length > 0) {
      await db.query(
        `update player_notifications
         set delivered_at = now()
         where user_id = $1 and delivered_at is null and id = any($2::bigint[])`,
        [uid, ids]
      );
    }
    return sendJson({ ok: true, acked: ids.length });
  }

  if (path === '/api/notifications/device-token' && req.method === 'POST') {
    const uid = authUserId(req);
    if (!uid) return sendJson({ error: 'unauthorized' }, 401);
    const body = await readJson(req, 4_000);
    const token = typeof body?.token === 'string' ? body.token.trim() : '';
    const platformRaw = typeof body?.platform === 'string' ? body.platform.trim().toLowerCase() : 'android';
    const platform = platformRaw === 'ios' || platformRaw === 'web' ? platformRaw : 'android';
    if (!token || token.length < 20 || token.length > 512) {
      return sendJson({ ok: false, error: 'invalid_token' }, 400);
    }
    await db.query(
      `insert into player_device_tokens (user_id, token, platform, updated_at)
       values ($1, $2, $3, now())
       on conflict (token) do update
         set user_id = excluded.user_id,
             platform = excluded.platform,
             updated_at = now()`,
      [uid, token, platform]
    );
    return sendJson({ ok: true });
  }

  if (path === '/api/notifications/device-token' && req.method === 'DELETE') {
    const uid = authUserId(req);
    if (!uid) return sendJson({ error: 'unauthorized' }, 401);
    const body = (await readJson(req, 4_000)) || {};
    const token = typeof body.token === 'string' ? body.token.trim() : '';
    if (token) {
      await db.query(
        `delete from player_device_tokens where user_id = $1 and token = $2`,
        [uid, token]
      );
    } else {
      await db.query(`delete from player_device_tokens where user_id = $1`, [uid]);
    }
    return sendJson({ ok: true });
  }

  if (path === '/api/admin/fcm-status' && req.method === 'GET') {
    const uid = authUserId(req);
    if (!uid) return sendJson({ error: 'unauthorized' }, 401);
    if (!isAdminUser(uid)) return sendJson({ error: 'forbidden' }, 403);
    const targetParam = Number(url.searchParams.get('userId') || uid);
    const targetUid = Number.isSafeInteger(targetParam) && targetParam > 0 ? targetParam : uid;
    const sa = getFcmServiceAccount();
    const tokRes = await db.query<{ cnt: string; last_updated: string | null }>(
      `select count(*)::text as cnt, max(updated_at)::text as last_updated
       from player_device_tokens where user_id = $1`,
      [targetUid]
    );
    const oauthOk = sa ? Boolean(await getFcmAccessToken(sa)) : false;
    return sendJson({
      ok: true,
      fcmConfigured: Boolean(sa),
      projectId: sa ? sa.project_id : null,
      oauthOk,
      targetUserId: targetUid,
      deviceTokenCount: Number(tokRes.rows[0]?.cnt || 0),
      lastTokenUpdatedAt: tokRes.rows[0]?.last_updated || null,
    });
  }

  if (path === '/api/admin/fcm-test' && req.method === 'POST') {
    const uid = authUserId(req);
    if (!uid) return sendJson({ error: 'unauthorized' }, 401);
    if (!isAdminUser(uid)) return sendJson({ error: 'forbidden' }, 403);
    const body = (await readJson(req, 2_000)) || {};
    const targetParam = Number(body.userId || uid);
    const targetUid = Number.isSafeInteger(targetParam) && targetParam > 0 ? targetParam : uid;
    const delaySec = Math.max(0, Math.min(10, Math.floor(Number(body.delaySec) || 0)));

    const sa = getFcmServiceAccount();
    const tokRes = await db.query<{ token: string }>(
      `select token from player_device_tokens where user_id = $1 order by updated_at desc limit 5`,
      [targetUid]
    );
    const tokens = tokRes.rows.map((r) => r.token);
    if (!sa) {
      return sendJson({
        ok: true,
        fcmConfigured: false,
        projectId: null,
        oauthOk: false,
        deviceTokenCount: tokens.length,
        sent: false,
        httpStatus: null,
        error: cachedFcmConfigError || 'missing_fcm_service_account',
      });
    }
    const accessToken = await getFcmAccessToken(sa);
    if (!accessToken) {
      return sendJson({
        ok: true,
        fcmConfigured: true,
        projectId: sa.project_id,
        oauthOk: false,
        deviceTokenCount: tokens.length,
        sent: false,
        httpStatus: null,
        error: 'oauth_failed',
      });
    }
    if (tokens.length === 0) {
      return sendJson({
        ok: true,
        fcmConfigured: true,
        projectId: sa.project_id,
        oauthOk: true,
        deviceTokenCount: 0,
        sent: false,
        httpStatus: null,
        error: 'no_device_token_in_db',
      });
    }

    const sendNow = async () => {
      let lastStatus: number | null = null;
      let lastErr: string | null = null;
      let deliveredAny = false;
      const safeTitle = 'CryptoHobo · Тест push';
      const safeBody = 'Если ты видишь это при закрытом приложении — FCM работает идеально!';
      for (const tok of tokens) {
        try {
          const fcmRes = await fetch(
            `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(sa.project_id)}/messages:send`,
            {
              method: 'POST',
              signal: AbortSignal.timeout(6_000),
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${accessToken}`,
              },
              body: JSON.stringify({
                message: {
                  token: tok,
                  notification: { title: safeTitle, body: safeBody },
                  android: {
                    priority: 'HIGH',
                    ttl: '86400s',
                    notification: {
                      channel_id: 'gameplay_alerts',
                      sound: 'default',
                      default_sound: true,
                      default_vibrate_timings: true,
                      notification_priority: 'PRIORITY_HIGH',
                      visibility: 'PUBLIC',
                      color: '#10b981',
                    },
                  },
                  data: { category: 'test', title: safeTitle, body: safeBody },
                },
              }),
            }
          );
          lastStatus = fcmRes.status;
          if (fcmRes.ok) {
            deliveredAny = true;
          } else {
            const errTxt = await fcmRes.text().catch(() => '');
            lastErr = errTxt.slice(0, 180) || `http_${fcmRes.status}`;
            console.warn(`[fcm] test send failed status=${fcmRes.status} body=${lastErr}`);
          }
        } catch (err) {
          lastErr = err instanceof Error ? err.message : String(err);
          console.warn(`[fcm] test send exception: ${lastErr}`);
        }
      }
      return { sent: deliveredAny, httpStatus: lastStatus, error: deliveredAny ? null : lastErr };
    };

    if (delaySec > 0) {
      setTimeout(() => {
        void sendNow();
      }, delaySec * 1000);
      return sendJson({
        ok: true,
        queued: true,
        delaySec,
        fcmConfigured: true,
        projectId: sa.project_id,
        oauthOk: true,
        deviceTokenCount: tokens.length,
        sent: true,
        httpStatus: null,
        error: null,
      });
    }

    const res = await sendNow();
    return sendJson({
      ok: true,
      queued: false,
      delaySec: 0,
      fcmConfigured: true,
      projectId: sa.project_id,
      oauthOk: true,
      deviceTokenCount: tokens.length,
      ...res,
    });
  }

  // --- In-app Account & Cloud Data Deletion (Google Play compliant) -------
  if (path === '/api/account/delete' && req.method === 'POST') {
    const uid = authUserId(req);
    if (!uid) return sendJson({ ok: false, error: 'unauthorized' }, 401);
    const body = await readJson(req, 2_000);
    if (body?.confirm !== 'DELETE') {
      return sendJson({ ok: false, error: 'confirm_required' }, 400);
    }

    const clanRoleRank: Record<string, number> = {
      leader: 5,
      deputy: 4,
      officer: 3,
      veteran: 2,
      member: 1,
    };
    const normRole = (raw: unknown): string =>
      raw === 'deputy' || raw === 'officer' || raw === 'veteran' || raw === 'member' ? raw : 'member';

    let deleted = false;
    await withTransaction(async (tx) => {
      const [playerRes, webAccRes] = await Promise.all([
        tx.query<{ syndicate_tag: string | null }>(
          `select syndicate_tag from players where user_id = $1 for update`,
          [uid]
        ),
        tx.query<{ email: string | null }>(`select email from web_accounts where user_id = $1`, [uid]),
      ]);
      const pRow = playerRes.rows[0];
      if (!pRow) return;

      const prevTag = String(pRow.syndicate_tag || '')
        .trim()
        .toUpperCase()
        .slice(0, 4);
      if (prevTag) {
        const cRes = await tx.query<{ founder_user_id: string | null; member_roles: unknown }>(
          `select founder_user_id, member_roles from clans where tag = $1`,
          [prevTag]
        );
        const clanRow = cRes.rows[0];
        if (clanRow) {
          const isFounder = String(clanRow.founder_user_id || '') === String(uid);
          const nextRoles =
            clanRow.member_roles &&
            typeof clanRow.member_roles === 'object' &&
            !Array.isArray(clanRow.member_roles)
              ? { ...(clanRow.member_roles as Record<string, unknown>) }
              : {};
          delete nextRoles[String(uid)];
          if (isFounder) {
            const others = await tx.query<{
              user_id: string;
              display_name: string | null;
              season_points: number;
              net_worth: number;
              clan_joined_at: string | null;
              created_at: string | null;
            }>(
              `select user_id, display_name, season_points, net_worth, clan_joined_at, created_at
               from players
               where syndicate_tag = $1 and user_id <> $2 and is_banned = false`,
              [prevTag, uid]
            );
            if (others.rows.length === 0) {
              await tx.query(`delete from chat_messages where channel = 'clan' and clan_tag = $1`, [prevTag]);
              await tx.query(`delete from clan_invites where clan_tag = $1`, [prevTag]);
              await tx.query(`delete from clans where tag = $1`, [prevTag]);
            } else {
              const candidates = others.rows.map((cand) => {
                const roleId = normRole(nextRoles[String(cand.user_id)]);
                const rank = clanRoleRank[roleId] || 1;
                const joinedIso = cand.clan_joined_at || cand.created_at || '9999-12-31T00:00:00.000Z';
                const joinedMs = Number.isFinite(Date.parse(String(joinedIso)))
                  ? Date.parse(String(joinedIso))
                  : Number.MAX_SAFE_INTEGER;
                return { ...cand, rank, joinedMs };
              });
              candidates.sort(
                (a, b) =>
                  b.rank - a.rank ||
                  a.joinedMs - b.joinedMs ||
                  Number(b.season_points || 0) - Number(a.season_points || 0) ||
                  Number(b.net_worth || 0) - Number(a.net_worth || 0)
              );
              const successor = candidates[0];
              delete nextRoles[String(successor.user_id)];
              await tx.query(
                `update clans set founder_user_id = $2, founder_name = $3, member_roles = $4::jsonb where tag = $1`,
                [
                  prevTag,
                  successor.user_id,
                  String(successor.display_name || 'CryptoBum'),
                  JSON.stringify(nextRoles),
                ]
              );
            }
          } else {
            await tx.query(`update clans set member_roles = $2::jsonb where tag = $1`, [
              prevTag,
              JSON.stringify(nextRoles),
            ]);
          }
        }
      }

      const webEmail = String(webAccRes.rows[0]?.email || '').trim().toLowerCase();
      if (webEmail) {
        await tx.query(`delete from email_verification_codes where email = $1`, [webEmail]);
      }
      await tx.query(`delete from clan_invites where invitee_user_id = $1 or inviter_user_id = $1`, [uid]);
      await tx.query(
        `update p2p_orders set status = 'cancelled', updated_at = now() where maker_user_id = $1 and status = 'open'`,
        [uid]
      );
      await tx.query(
        `update p2p_settlements set claimed_at = now() where user_id = $1 and claimed_at is null`,
        [uid]
      );
      await tx.query(`delete from players where user_id = $1`, [uid]);
      deleted = true;
    });

    if (!deleted) {
      return sendJson({ ok: false, error: 'player_not_found' }, 404);
    }
    return sendJson({ ok: true, deleted: true });
  }

  // --- Telegram bot deep-link login ---------------------------------------
  if (path === '/api/auth/telegram-link/start' && req.method === 'POST') {
    const body = (await readJson(req, 4_000)) || {};
    const botUsername = await resolveTelegramBotUsername(botToken);
    if (!botUsername) {
      return sendJson({ ok: false, error: 'bot_username_unavailable' }, 503);
    }

    const serverRegionTag = resolveServerRegionTag(publicBaseUrl);
    const code = `${serverRegionTag}_${generateAuthLinkCode()}`;
    const codeHash = sha256Hex(code);
    const startParam = typeof body.startParam === 'string' ? body.startParam.trim().slice(0, 80) : '';

    await db.query(
      `insert into telegram_auth_links (code_hash, status, start_param, expires_at)
       values ($1, 'pending', $2, now() + interval '30 minutes')`,
      [codeHash, startParam]
    );

    return sendJson({
      ok: true,
      code,
      botUrl: `https://t.me/${botUsername}?start=auth_${code}`,
      expiresInSec: 1800,
    });
  }

  // Bridge approval from main bot webhook (e.g. Supabase telegram-webhook forwarding auth_ru_...)
  if (path === '/api/auth/telegram-link/bridge-approve' && req.method === 'POST') {
    const provided = req.headers.get('x-telegram-bot-api-secret-token') || '';
    const a = Buffer.from(provided, 'utf8');
    const b = Buffer.from(webhookSecret, 'utf8');
    if (!webhookSecret || !provided || a.length !== b.length || !timingSafeEqual(a, b)) {
      return sendJson({ ok: false, error: 'forbidden' }, 403);
    }
    const body = await readJson(req, 8_000);
    if (!body) return sendJson({ ok: false, error: 'invalid_request' }, 400);
    const rawCode = typeof body.rawCode === 'string' ? body.rawCode.trim() : '';
    const tgUserId = Number(body.tgUserId);
    if (!rawCode || !Number.isSafeInteger(tgUserId) || tgUserId <= 0) {
      return sendJson({ ok: false, error: 'invalid_payload' }, 400);
    }
    const username = typeof body.username === 'string' ? body.username : '';
    const displayName = typeof body.displayName === 'string' ? body.displayName : 'CryptoBum';
    const startParam = typeof body.startParam === 'string' ? body.startParam : '';
    const result = await approveTelegramAuthLinkFromWebhook({
      rawCode,
      tgUserId,
      username,
      displayName,
      startParam,
    });
    return sendJson({ ok: result.ok, status: result.status });
  }

  if (path === '/api/auth/telegram-link/poll' && req.method === 'POST') {
    const body = await readJson(req, 4_000);
    const code = typeof body?.code === 'string' ? body.code.trim() : '';
    if (!/^[A-Za-z0-9_-]{16,64}$/.test(code)) {
      return sendJson({ ok: false, status: 'expired', error: 'invalid_code' }, 400);
    }

    const codeHash = sha256Hex(code);
    const linkRes = await db.query<{
      status: string;
      tg_user_id: string | number | null;
      tg_username: string | null;
      tg_display_name: string | null;
      start_param: string;
      expires_at: string | Date;
    }>(
      `select status, tg_user_id, tg_username, tg_display_name, start_param, expires_at
       from telegram_auth_links where code_hash = $1`,
      [codeHash]
    );
    const linkRow = linkRes.rows[0];
    const expMs = linkRow?.expires_at ? Date.parse(String(linkRow.expires_at)) || 0 : 0;
    if (!linkRow || linkRow.status === 'consumed' || expMs <= Date.now()) {
      return sendJson({ ok: false, status: 'expired' });
    }
    if (linkRow.status === 'pending') {
      return sendJson({ ok: true, status: 'pending' });
    }

    const consumeRes = await db.query<{
      tg_user_id: string | number;
      tg_username: string | null;
      tg_display_name: string | null;
      start_param: string;
    }>(
      `update telegram_auth_links
       set status = 'consumed'
       where code_hash = $1 and status = 'approved'
       returning tg_user_id, tg_username, tg_display_name, start_param`,
      [codeHash]
    );
    const consumed = consumeRes.rows[0];
    const tgUid = Number(consumed?.tg_user_id);
    if (!consumed || !Number.isSafeInteger(tgUid) || tgUid <= 0) {
      return sendJson({ ok: false, status: 'expired' });
    }

    const identity: PlayerIdentity = {
      id: tgUid,
      username: typeof consumed.tg_username === 'string' ? consumed.tg_username.slice(0, 64) : '',
      displayName:
        typeof consumed.tg_display_name === 'string' && consumed.tg_display_name.trim()
          ? consumed.tg_display_name.trim().slice(0, 128)
          : typeof consumed.tg_username === 'string' && consumed.tg_username
            ? consumed.tg_username.slice(0, 64)
            : 'CryptoBum',
      ...(consumed.start_param ? { startParam: consumed.start_param.slice(0, 80) } : {}),
    };

    const sessionRes = await issueTelegramPlayerSession(identity, isAdminUser);
    if (!sessionRes.ok) {
      return sendJson({ error: 'account_banned', reason: sessionRes.reason }, 403);
    }

    const saveRes = await db.query<{ state: unknown; coins: unknown; updated_at: string }>(
      `select state, coins, updated_at from saves where user_id = $1`,
      [tgUid]
    );
    const saveRow = saveRes.rows[0] ?? null;
    const playerSave =
      saveRow && saveRow.state && typeof saveRow.state === 'object' && !Array.isArray(saveRow.state)
        ? {
            state: saveRow.state,
            coins: Array.isArray(saveRow.coins) ? saveRow.coins : [],
            updated_at: saveRow.updated_at,
          }
        : null;

    return sendJson({
      ok: true,
      status: 'approved',
      token: sessionRes.token,
      user: sessionRes.user,
      referralCode: sessionRes.referralCode,
      nicknameChanges: sessionRes.nicknameChanges,
      nicknameChangesLeft: sessionRes.nicknameChangesLeft,
      isNewAccount: sessionRes.isNewAccount,
      isAdmin: sessionRes.isAdmin,
      mode: sessionRes.mode,
      save: playerSave,
    });
  }

  // --- Direct Google OAuth 2.0 (standalone server, no Supabase required) -
  if (path === '/api/auth/google/start' && req.method === 'GET') {
    if (!googleClientId || !googleClientSecret) {
      return sendJson({ ok: false, error: 'google_not_configured' }, 503);
    }
    const redirectTo = url.searchParams.get('redirect_to') || '';
    if (!isAllowedOAuthRedirect(redirectTo, allowedOrigins)) {
      return sendJson({ ok: false, error: 'invalid_redirect_to' }, 400);
    }

    const callbackOrigin = publicBaseUrl || url.origin;
    const callbackUrl = `${callbackOrigin}/api/auth/google/callback`;
    const state = signBridgeToken({ r: redirectTo }, 600);
    const params = new URLSearchParams({
      client_id: googleClientId,
      redirect_uri: callbackUrl,
      response_type: 'code',
      scope: 'openid email profile',
      prompt: 'select_account',
      state,
    });
    return Response.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`, 302);
  }

  if (path === '/api/auth/google/callback' && req.method === 'GET') {
    if (!googleClientId || !googleClientSecret) {
      return sendJson({ ok: false, error: 'google_not_configured' }, 503);
    }
    const code = url.searchParams.get('code') || '';
    const stateRaw = url.searchParams.get('state') || '';
    const stateData = verifyBridgeToken<{ r?: string }>(stateRaw);
    const redirectTo = typeof stateData?.r === 'string' ? stateData.r : '';
    if (!redirectTo || !isAllowedOAuthRedirect(redirectTo, allowedOrigins)) {
      return sendJson({ ok: false, error: 'invalid_oauth_state' }, 400);
    }
    if (!code) {
      return Response.redirect(`${redirectTo}#error=access_denied`, 302);
    }

    const callbackOrigin = publicBaseUrl || url.origin;
    const callbackUrl = `${callbackOrigin}/api/auth/google/callback`;
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      signal: AbortSignal.timeout(8_000),
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: googleClientId,
        client_secret: googleClientSecret,
        redirect_uri: callbackUrl,
        grant_type: 'authorization_code',
      }).toString(),
    });
    const tokenJson = (await tokenRes.json().catch(() => null)) as {
      access_token?: string;
    } | null;
    if (!tokenRes.ok || !tokenJson?.access_token) {
      return Response.redirect(`${redirectTo}#error=google_exchange_failed`, 302);
    }

    const userRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      signal: AbortSignal.timeout(8_000),
      headers: { Authorization: `Bearer ${tokenJson.access_token}` },
    });
    const gUser = (await userRes.json().catch(() => null)) as {
      sub?: string;
      email?: string;
      email_verified?: boolean;
      name?: string;
    } | null;
    if (!userRes.ok || !gUser?.sub || !gUser?.email || !gUser.email_verified) {
      return Response.redirect(`${redirectTo}#error=email_not_verified`, 302);
    }

    const bridgeToken = signBridgeToken(
      {
        kind: 'google_userinfo',
        sub: String(gUser.sub).slice(0, 64),
        email: normalizeWebEmail(gUser.email),
        name: typeof gUser.name === 'string' ? gUser.name.slice(0, 128) : '',
      },
      180
    );
    return Response.redirect(`${redirectTo}#access_token=${encodeURIComponent(bridgeToken)}`, 302);
  }

  if (path === '/api/auth/google' && req.method === 'POST') {
    const body = await readJson(req, 12_000);
    const accessToken = typeof body?.accessToken === 'string' ? body.accessToken.trim() : '';
    if (!accessToken || accessToken.length > 8_000) {
      return sendJson({ ok: false, error: 'google_token_invalid' }, 400);
    }

    let subId = '';
    let email = '';
    let rawMetaName = '';

    const bridge = verifyBridgeToken<{
      kind?: string;
      sub?: string;
      email?: string;
      name?: string;
    }>(accessToken);

    if (bridge && bridge.kind === 'google_userinfo') {
      subId = String(bridge.sub || '').trim().slice(0, 64);
      email = normalizeWebEmail(bridge.email);
      rawMetaName = typeof bridge.name === 'string' ? bridge.name : '';
    } else {
      if (!googleClientId) {
        return sendJson({ ok: false, error: 'google_not_configured' }, 503);
      }
      const tokenInfoRes = await fetch(
        `https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(accessToken)}`,
        { signal: AbortSignal.timeout(8_000) }
      );
      if (!tokenInfoRes.ok) {
        return sendJson({ ok: false, error: 'google_token_invalid' }, 401);
      }
      const tokenInfo = (await tokenInfoRes.json().catch(() => null)) as {
        aud?: string;
        azp?: string;
      } | null;
      if (
        !tokenInfo ||
        (tokenInfo.aud !== googleClientId && tokenInfo.azp !== googleClientId)
      ) {
        return sendJson({ ok: false, error: 'google_token_audience_mismatch' }, 401);
      }

      const userRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
        signal: AbortSignal.timeout(8_000),
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!userRes.ok) {
        return sendJson({ ok: false, error: 'google_token_invalid' }, 401);
      }
      const gUser = (await userRes.json().catch(() => null)) as {
        sub?: string;
        email?: string;
        email_verified?: boolean;
        name?: string;
      } | null;
      if (!gUser?.email_verified) {
        return sendJson({ ok: false, error: 'email_not_verified' }, 403);
      }
      subId = typeof gUser.sub === 'string' ? gUser.sub.trim().slice(0, 64) : '';
      email = normalizeWebEmail(gUser.email);
      rawMetaName = typeof gUser.name === 'string' ? gUser.name : '';
    }

    if (!isValidWebEmail(email) || !subId) {
      return sendJson({ ok: false, error: 'invalid_email' }, 400);
    }

    const existingAcc = await db.query<{
      user_id: string | number;
      email: string;
      display_name: string | null;
      nickname_changes: number | null;
      referral_code: string | null;
      is_banned: boolean;
      cheat_reason: string | null;
    }>(
      `select w.user_id, w.email, p.display_name, p.nickname_changes, p.referral_code, p.is_banned, p.cheat_reason
       from web_accounts w
       join players p on p.user_id = w.user_id
       where w.email = $1`,
      [email]
    );
    const existing = existingAcc.rows[0];
    if (existing) {
      if (existing.is_banned) {
        return sendJson(
          { error: 'account_banned', reason: existing.cheat_reason || 'integrity_violation' },
          403
        );
      }
      const uid = Number(existing.user_id);
      const referralCode =
        typeof existing.referral_code === 'string' && existing.referral_code
          ? existing.referral_code
          : generateReferralCode(uid, 0);
      const displayName =
        typeof existing.display_name === 'string' && existing.display_name
          ? existing.display_name
          : sanitizeWebDisplayName(rawMetaName, email);
      const nicknameChanges = Math.max(
        0,
        Math.min(1, Math.trunc(Number(existing.nickname_changes) || 0))
      );

      await Promise.all([
        db.query(`update web_accounts set last_login_at = now() where user_id = $1`, [uid]),
        db.query(`update players set updated_at = now() where user_id = $1`, [uid]),
      ]);

      return sendJson({
        ok: true,
        token: signToken(uid),
        user: { id: uid, username: '', displayName, email },
        referralCode,
        nicknameChanges,
        nicknameChangesLeft: Math.max(0, 1 - nicknameChanges),
        isNewAccount: false,
        isAdmin: isAdminUser(uid),
        mode: DEV_MODE ? 'dev' : 'prod',
      });
    }

    const seqRes = await db.query<{ id: string }>(`select nextval('web_user_id_seq')::text as id`);
    const newUserId = Number(seqRes.rows[0]?.id || 0);
    const displayName = sanitizeWebDisplayName(rawMetaName, email);
    const authSeasonNum = getCurrentSeasonNum();
    const incomingSource = normalizeTrafficSourceTag(
      typeof body?.startParam === 'string' ? body.startParam : ''
    );
    const referralCode = generateReferralCode(newUserId, 0);

    await withTransaction(async (tx) => {
      await tx.query(
        `insert into players (user_id, username, display_name, referral_code, traffic_source, season_number)
         values ($1, null, $2, $3, $4, $5)`,
        [newUserId, displayName, referralCode, incomingSource, authSeasonNum]
      );
      await tx.query(
        `insert into web_accounts (user_id, email, password_hash) values ($1, $2, $3)`,
        [newUserId, email, `oauth:google:${subId}`]
      );
    });

    return sendJson({
      ok: true,
      token: signToken(newUserId),
      user: { id: newUserId, username: '', displayName, email },
      referralCode,
      nicknameChanges: 0,
      nicknameChangesLeft: 1,
      isNewAccount: true,
      isAdmin: isAdminUser(newUserId),
      mode: DEV_MODE ? 'dev' : 'prod',
    });
  }

  // Non-mutating check whether a Telegram Mini App user already has an account/save on this server
  if (path === '/api/auth/telegram-probe' && req.method === 'POST') {
    const body = await readJson(req, 20_000);
    const initData = typeof body?.initData === 'string' ? body.initData : '';
    const identity = initData ? validateInitData(initData, botToken) : null;
    if (!identity) {
      return sendJson({ ok: false, error: 'invalid_init_data' }, 401);
    }
    const [playerRes, saveRes] = await Promise.all([
      db.query<{
        display_name: string | null;
        net_worth: number | null;
        balance: number | null;
        stars_balance: number | null;
        migrated_from_region: string | null;
        exported_to_region: string | null;
      }>(
        `select display_name, net_worth, balance, stars_balance, migrated_from_region, exported_to_region
         from players where user_id = $1`,
        [identity.id]
      ),
      db.query<{ state: Record<string, unknown> | null }>(
        `select state from saves where user_id = $1`,
        [identity.id]
      ),
    ]);
    const p = playerRes.rows[0] || null;
    const s = saveRes.rows[0]?.state || null;
    const summary = hasMeaningfulTransferSave(p, s);
    const stateMigrated =
      typeof s?.migratedFromRegion === 'string' && s.migratedFromRegion ? s.migratedFromRegion : null;
    const stateExported =
      typeof s?.exportedToRegion === 'string' && s.exportedToRegion ? s.exportedToRegion : null;
    const migratedFromRegion = p?.migrated_from_region || stateMigrated || null;
    const exportedToRegion = p?.exported_to_region || stateExported || null;
    const legacyTransferEligible = Boolean(summary.hasSave && !migratedFromRegion && !exportedToRegion);
    return sendJson({
      ok: true,
      exists: Boolean(p),
      hasSave: summary.hasSave,
      day: summary.day,
      netWorth: summary.netWorth,
      starsBalance: summary.starsBalance,
      nick: p?.display_name || identity.displayName,
      legacyTransferEligible,
      migratedFromRegion,
      exportedToRegion,
    });
  }

  const billingResponse = await handleBillingRoutes({
    req,
    path,
    sendJson,
    readJson,
    authUserId,
    isAdminUser,
    allowedOrigins,
    publicBaseUrl,
  });
  if (billingResponse) return billingResponse;

  // --- Authenticated referral, P2P, and server transfer routes below -------
  const isAuthenticatedExtraRoute =
    path === '/api/referral/bind' ||
    path === '/api/referral/status' ||
    path === '/api/transfer/status' ||
    path === '/api/transfer/export-snapshot' ||
    path === '/api/transfer/import-from-peer' ||
    path.startsWith('/api/p2p/');
  if (!isAuthenticatedExtraRoute) return null;

  const userId = authUserId(req);
  if (!userId) return sendJson({ error: 'unauthorized' }, 401);

  if (path === '/api/referral/bind' && req.method === 'POST') {
    const banRes = await db.query<{ is_banned: boolean }>(
      `select is_banned from players where user_id = $1`,
      [userId]
    );
    if (banRes.rows[0]?.is_banned) return sendJson({ ok: false, error: 'account_banned' }, 403);

    const body = await readJson(req, 4_000);
    const normalized = normalizeReferralCode(typeof body?.code === 'string' ? body.code : '');
    if (!REF_CODE_PATTERN.test(normalized)) {
      return sendJson({ ok: false, error: 'invalid_code' }, 400);
    }

    const existingRef = await db.query<{ inviter_user_id: string | number }>(
      `select inviter_user_id from referrals where invitee_user_id = $1`,
      [userId]
    );
    if (existingRef.rows.length > 0) {
      return sendJson({ ok: false, error: 'already_bound' }, 409);
    }

    const inviterRes = await db.query<{ user_id: string | number }>(
      `select user_id from players where referral_code = $1`,
      [normalized]
    );
    const inviter = inviterRes.rows[0];
    if (!inviter) {
      return sendJson({ ok: false, error: 'inviter_not_found' }, 404);
    }
    const inviterId = Number(inviter.user_id);
    if (inviterId === userId) {
      return sendJson({ ok: false, error: 'self_referral' }, 400);
    }

    try {
      await db.query(
        `insert into referrals (invitee_user_id, inviter_user_id, referral_code)
         values ($1, $2, $3)`,
        [userId, inviterId, normalized]
      );
    } catch {
      return sendJson({ ok: false, error: 'already_bound' }, 409);
    }

    return sendJson({ ok: true, code: normalized });
  }

  if (path === '/api/referral/status' && req.method === 'GET') {
    const [meRes, bindRes, invitedRes] = await Promise.all([
      db.query<{ referral_code: string | null }>(`select referral_code from players where user_id = $1`, [
        userId,
      ]),
      db.query<{ referral_code: string; qualified: boolean }>(
        `select referral_code, qualified from referrals where invitee_user_id = $1`,
        [userId]
      ),
      db.query<{
        invitee_user_id: string | number;
        qualified: boolean;
        inviter_reward_claimed: boolean;
        created_at: string | Date;
        display_name: string | null;
        avatar: string | null;
        updated_at: string | Date | null;
        net_worth: number | null;
        first_trades_count: number | null;
        state: Record<string, unknown> | null;
      }>(
        `select r.invitee_user_id, r.qualified, r.inviter_reward_claimed, r.created_at,
                p.display_name, p.avatar, p.updated_at, p.net_worth, p.first_trades_count, s.state
         from referrals r
         left join players p on p.user_id = r.invitee_user_id
         left join saves s on s.user_id = r.invitee_user_id
         where r.inviter_user_id = $1
         order by r.created_at desc
         limit 50`,
        [userId]
      ),
    ]);

    const nowMs = Date.now();
    return sendJson({
      myCode: meRes.rows[0]?.referral_code || generateReferralCode(userId),
      referredByCode: bindRes.rows[0]?.referral_code || null,
      invitees: invitedRes.rows.map((row) => {
        const snap = row.state && typeof row.state === 'object' ? row.state : null;
        const hidden = Boolean(snap?.profileHidden);
        const updMs = row.updated_at
          ? row.updated_at instanceof Date
            ? row.updated_at.getTime()
            : Date.parse(String(row.updated_at))
          : 0;
        const isOnline = !hidden && Boolean(updMs && nowMs - updMs <= 120_000);
        const statsObj =
          snap?.stats && typeof snap.stats === 'object'
            ? (snap.stats as Record<string, unknown>)
            : null;
        const tradesCount = Math.max(
          Math.trunc(Number(row.first_trades_count) || 0),
          Math.trunc(Number(statsObj?.tradesCount) || 0)
        );
        const day = Math.max(1, Math.trunc(Number(snap?.day) || (row.qualified ? 2 : 1)));
        const netWorth = Math.max(
          0,
          Math.round(Number(row.net_worth ?? (row.qualified ? 150 : 100)) * 100) / 100
        );
        return {
          id: `tg_${row.invitee_user_id}`,
          nick: hidden ? 'Скрытый трейдер' : row.display_name || 'CryptoBum',
          avatar: hidden ? '🕵️' : row.avatar || '👤',
          joinedAtMs: Date.parse(String(row.created_at)) || Date.now(),
          qualified: Boolean(row.qualified),
          rewardClaimed: Boolean(row.inviter_reward_claimed),
          isOnline,
          lastSeenAt: hidden ? null : row.updated_at || null,
          hidden,
          day,
          netWorth,
          tradesCount,
        };
      }),
    });
  }

  // --- P2P Exchange -------------------------------------------------------
  const p2pResponse = await handleP2PRoutes({
    req,
    path,
    url,
    userId,
    sendJson,
    readJson,
    botToken,
    notifyPlayer: notifyPlayerViaTelegramBot,
    marketSecret,
  });
  if (p2pResponse) return p2pResponse;

  const currentServerRegion = resolveServerRegionTag(publicBaseUrl);

  // Inspect whether this signed-in account can import/export on the active server (1-time cross-server transfer)
  if (path === '/api/transfer/status' && req.method === 'GET') {
    const [playerRes, saveRes, webRes] = await Promise.all([
      db.query<{
        display_name: string | null;
        net_worth: number | null;
        balance: number | null;
        stars_balance: number | null;
        is_banned: boolean;
        migrated_from_region: string | null;
        exported_to_region: string | null;
      }>(
        `select display_name, net_worth, balance, stars_balance, is_banned, migrated_from_region, exported_to_region
         from players where user_id = $1`,
        [userId]
      ),
      db.query<{ state: Record<string, unknown> | null }>(
        `select state from saves where user_id = $1`,
        [userId]
      ),
      userId >= 9_000_000_000_000
        ? db.query<{ email: string }>(`select email from web_accounts where user_id = $1`, [userId])
        : Promise.resolve({ rows: [] as Array<{ email: string }> }),
    ]);
    const p = playerRes.rows[0] || null;
    if (p?.is_banned) return sendJson({ ok: false, error: 'account_banned' }, 403);
    const s = saveRes.rows[0]?.state || null;
    const summary = hasMeaningfulTransferSave(p, s);
    const stateMigrated =
      typeof s?.migratedFromRegion === 'string' && s.migratedFromRegion ? s.migratedFromRegion : null;
    const stateExported =
      typeof s?.exportedToRegion === 'string' && s.exportedToRegion ? s.exportedToRegion : null;
    const migratedFromRegion = p?.migrated_from_region || stateMigrated || null;
    const exportedToRegion = p?.exported_to_region || stateExported || null;
    const canImport = Boolean(p && !migratedFromRegion && !exportedToRegion);
    const canExport = Boolean(p && summary.hasSave && !migratedFromRegion && !exportedToRegion);
    return sendJson({
      ok: true,
      region: currentServerRegion,
      userId,
      provider: userId >= 9_000_000_000_000 ? 'web' : 'telegram',
      email: webRes.rows[0]?.email ? normalizeWebEmail(webRes.rows[0].email) : null,
      displayName: p?.display_name || 'CryptoHobo',
      hasSave: summary.hasSave,
      day: summary.day,
      netWorth: summary.netWorth,
      starsBalance: summary.starsBalance,
      migratedFromRegion,
      exportedToRegion,
      canImport,
      canExport,
    });
  }

  // Server-verified source snapshot preview & atomic 1-time export lock (called by peer server during transfer)
  if (path === '/api/transfer/export-snapshot' && req.method === 'POST') {
    const body = await readJson(req, 8_000);
    const targetRegion: ServerRegionTag | '' =
      body?.targetRegion === 'ru' ? 'ru' : body?.targetRegion === 'eu' ? 'eu' : '';
    const action = body?.action === 'commit' ? 'commit' : 'preview';
    if (!targetRegion) return sendJson({ ok: false, error: 'invalid_target' }, 400);
    if (targetRegion === currentServerRegion) return sendJson({ ok: false, error: 'same_region' }, 400);

    if (action === 'preview') {
      const [playerRes, saveRes, webRes] = await Promise.all([
        db.query<{
          display_name: string | null;
          nickname_changes: number | null;
          net_worth: number | null;
          balance: number | null;
          stars_balance: number | null;
          is_banned: boolean;
          migrated_from_region: string | null;
          exported_to_region: string | null;
        }>(
          `select display_name, nickname_changes, net_worth, balance, stars_balance, is_banned, migrated_from_region, exported_to_region
           from players where user_id = $1`,
          [userId]
        ),
        db.query<{ state: Record<string, unknown> | null; coins: unknown[] | null }>(
          `select state, coins from saves where user_id = $1`,
          [userId]
        ),
        userId >= 9_000_000_000_000
          ? db.query<{ email: string }>(`select email from web_accounts where user_id = $1`, [userId])
          : Promise.resolve({ rows: [] as Array<{ email: string }> }),
      ]);
      const p = playerRes.rows[0];
      if (!p) return sendJson({ ok: false, error: 'source_save_empty' }, 404);
      if (p.is_banned) return sendJson({ ok: false, error: 'account_banned' }, 403);
      const s = saveRes.rows[0]?.state || null;
      const c = saveRes.rows[0]?.coins || null;
      const stateMigrated =
        typeof s?.migratedFromRegion === 'string' && s.migratedFromRegion ? s.migratedFromRegion : null;
      const stateExported =
        typeof s?.exportedToRegion === 'string' && s.exportedToRegion ? s.exportedToRegion : null;
      if (p.migrated_from_region || p.exported_to_region || stateMigrated || stateExported) {
        return sendJson({ ok: false, error: 'already_migrated' }, 409);
      }
      const summary = hasMeaningfulTransferSave(p, s);
      if (!summary.hasSave || !s || !Array.isArray(c)) {
        return sendJson({ ok: false, error: 'source_save_empty' }, 404);
      }
      return sendJson({
        ok: true,
        region: currentServerRegion,
        userId,
        provider: userId >= 9_000_000_000_000 ? 'web' : 'telegram',
        email: webRes.rows[0]?.email ? normalizeWebEmail(webRes.rows[0].email) : null,
        displayName: p.display_name || 'CryptoHobo',
        nicknameChanges: Math.max(0, Math.floor(Number(p.nickname_changes) || 0)),
        starsBalance: summary.starsBalance,
        day: summary.day,
        netWorth: summary.netWorth,
        state: s,
        coins: c,
      });
    }

    // action === 'commit': atomically lock exported_to_region and move stars_balance
    const commitOutcome = await withTransaction(async (tx) => {
      const playerRes = await tx.query<{
        net_worth: number | null;
        stars_balance: number | null;
        is_banned: boolean;
        migrated_from_region: string | null;
        exported_to_region: string | null;
      }>(
        `select net_worth, stars_balance, is_banned, migrated_from_region, exported_to_region
         from players where user_id = $1 for update`,
        [userId]
      );
      const saveRes = await tx.query<{ state: Record<string, unknown> | null }>(
        `select state from saves where user_id = $1 for update`,
        [userId]
      );
      const p = playerRes.rows[0];
      if (!p) return { status: 404, body: { ok: false, error: 'source_save_empty' } };
      if (p.is_banned) return { status: 403, body: { ok: false, error: 'account_banned' } };
      const s = saveRes.rows[0]?.state || null;
      const stateMigrated =
        typeof s?.migratedFromRegion === 'string' && s.migratedFromRegion ? s.migratedFromRegion : null;
      const stateExported =
        typeof s?.exportedToRegion === 'string' && s.exportedToRegion ? s.exportedToRegion : null;
      if (p.migrated_from_region || p.exported_to_region || stateMigrated || stateExported) {
        return { status: 409, body: { ok: false, error: 'already_migrated' } };
      }
      const summary = hasMeaningfulTransferSave(p, s);
      if (!summary.hasSave || !s) {
        return { status: 404, body: { ok: false, error: 'source_save_empty' } };
      }
      const nowIso = new Date().toISOString();
      const stampedState: Record<string, unknown> = {
        ...s,
        exportedToRegion: targetRegion,
        exportedAtMs: Date.now(),
      };
      await tx.query(
        `update players
         set exported_to_region = $2,
             migrated_at = coalesce(migrated_at, now()),
             stars_balance = 0,
             updated_at = now()
         where user_id = $1`,
        [userId, targetRegion]
      );
      await tx.query(
        `update saves set state = $2::jsonb, updated_at = $3 where user_id = $1`,
        [userId, JSON.stringify(stampedState), nowIso]
      );
      return {
        status: 200,
        body: {
          ok: true,
          starsTransferred: summary.starsBalance,
          exportedToRegion: targetRegion,
        },
      };
    });
    return sendJson(commitOutcome.body, commitOutcome.status);
  }

  // Bidirectional one-time verified transfer (EU <-> RU) for Telegram, Email/Password, Google & APK accounts
  if (path === '/api/transfer/import-from-peer' && req.method === 'POST') {
    const body = await readJson(req, 12_000);
    const sourceRegion: ServerRegionTag | '' =
      body?.sourceRegion === 'eu' ? 'eu' : body?.sourceRegion === 'ru' ? 'ru' : '';
    const sourceToken = typeof body?.sourceToken === 'string' ? body.sourceToken.trim() : '';
    if (!sourceRegion || !sourceToken || sourceToken.length > 2_000) {
      return sendJson({ ok: false, error: 'invalid_source' }, 400);
    }
    if (sourceRegion === currentServerRegion) {
      return sendJson({ ok: false, error: 'same_region' }, 400);
    }
    if (!sourceToken.includes('.')) {
      return sendJson({ ok: false, error: 'invalid_source_token' }, 400);
    }

    const [targetPlayerRes, targetSaveRes, targetWebAccRes] = await Promise.all([
      db.query<{
        is_banned: boolean;
        referral_code: string | null;
        display_name: string | null;
        nickname_changes: number | null;
        stars_balance: number | null;
        migrated_from_region: string | null;
        exported_to_region: string | null;
      }>(
        `select is_banned, referral_code, display_name, nickname_changes, stars_balance, migrated_from_region, exported_to_region
         from players where user_id = $1`,
        [userId]
      ),
      db.query<{ state: Record<string, unknown> | null }>(
        `select state from saves where user_id = $1`,
        [userId]
      ),
      userId >= 9_000_000_000_000
        ? db.query<{ email: string }>(`select email from web_accounts where user_id = $1`, [userId])
        : Promise.resolve({ rows: [] as Array<{ email: string }> }),
    ]);

    const targetPlayer = targetPlayerRes.rows[0];
    if (!targetPlayer) {
      return sendJson({ ok: false, error: 'player_not_found' }, 404);
    }
    if (targetPlayer.is_banned) {
      return sendJson({ ok: false, error: 'account_banned' }, 403);
    }
    const existingTargetState = targetSaveRes.rows[0]?.state || null;
    if (
      targetPlayer.migrated_from_region ||
      targetPlayer.exported_to_region ||
      (existingTargetState &&
        ((typeof existingTargetState.migratedFromRegion === 'string' && existingTargetState.migratedFromRegion) ||
          (typeof existingTargetState.exportedToRegion === 'string' && existingTargetState.exportedToRegion)))
    ) {
      return sendJson({ ok: false, error: 'already_migrated' }, 409);
    }

    const peerBaseUrl = resolvePeerServerBaseUrl(sourceRegion);
    if (!peerBaseUrl) {
      return sendJson({ ok: false, error: 'source_unavailable' }, 502);
    }

    const callPeerExport = async (action: 'preview' | 'commit') => {
      const peerRes = await fetch(`${peerBaseUrl}/api/transfer/export-snapshot`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${sourceToken}`,
        },
        body: JSON.stringify({ targetRegion: currentServerRegion, action }),
        signal: AbortSignal.timeout(8_000),
      });
      const peerData = (await peerRes.json().catch(() => null)) as Record<string, unknown> | null;
      return { peerRes, peerData };
    };

    let previewData: Record<string, unknown> | null = null;
    try {
      const { peerRes, peerData } = await callPeerExport('preview');
      if (peerRes.status === 401 || peerRes.status === 403) {
        return sendJson({ ok: false, error: 'source_auth_expired' }, 401);
      }
      if (peerRes.status === 409 || peerData?.error === 'already_migrated') {
        return sendJson({ ok: false, error: 'already_migrated' }, 409);
      }
      if (peerRes.status === 404 || peerData?.error === 'source_save_empty') {
        return sendJson({ ok: false, error: 'source_save_empty' }, 404);
      }
      if (!peerRes.ok || !peerData?.ok) {
        return sendJson({ ok: false, error: 'source_unavailable' }, 502);
      }
      previewData = peerData;
    } catch {
      return sendJson({ ok: false, error: 'source_unreachable' }, 502);
    }

    const sourceUid = Number(previewData.userId || 0);
    const sourceEmail = typeof previewData.email === 'string' ? normalizeWebEmail(previewData.email) : '';
    const targetEmail =
      typeof targetWebAccRes.rows[0]?.email === 'string' ? normalizeWebEmail(targetWebAccRes.rows[0].email) : '';
    const isTargetWeb = userId >= 9_000_000_000_000;
    const isSourceWeb = sourceUid >= 9_000_000_000_000;
    if (isTargetWeb) {
      if (!isSourceWeb || !sourceEmail || !targetEmail || sourceEmail !== targetEmail) {
        return sendJson({ ok: false, error: 'account_mismatch' }, 403);
      }
    } else if (!Number.isSafeInteger(sourceUid) || sourceUid !== userId) {
      return sendJson({ ok: false, error: 'account_mismatch' }, 403);
    }

    const rawSourceState = previewData.state;
    const rawSourceCoins = previewData.coins;
    if (!rawSourceState || typeof rawSourceState !== 'object' || Array.isArray(rawSourceState) || !Array.isArray(rawSourceCoins)) {
      return sendJson({ ok: false, error: 'source_save_empty' }, 404);
    }

    const nowMs = Date.now();
    const targetRefCode = targetPlayer.referral_code || generateReferralCode(userId, 0);
    const clonedState = structuredClone(rawSourceState) as Record<string, unknown>;
    clonedState.adminRevision = 0;
    clonedState.syndicateId = '';
    clonedState.customSyndicate = null;
    clonedState.clanXp = 0;
    clonedState.clanTreasury = 0;
    clonedState.clanContribTotal = 0;
    clonedState.clanUpgrades = {};
    clonedState.referral = {
      myCode: targetRefCode,
      invitees: [],
      claimedMilestoneIds: [],
      totalClaimedInvitees: 0,
      dailyClaimsCount: 0,
      dailyClaimsDate: new Date(nowMs).toISOString().slice(0, 10),
      lastClaimAtMs: 0,
    };

    const verified = sanitizeAndVerifySync({
      existingState: clonedState,
      existingCoins: rawSourceCoins,
      existingUpdatedAtMs: nowMs,
      incomingState: clonedState,
      incomingCoins: rawSourceCoins,
      isInClan: false,
      serverReferralCode: targetRefCode,
      nowMs,
      isAdmin: false,
    });
    if (!verified.ok) {
      return sendJson({ ok: false, error: 'invalid_source_save' }, 422);
    }

    let starsTransferred = 0;
    try {
      const { peerRes, peerData } = await callPeerExport('commit');
      if (peerRes.status === 409 || peerData?.error === 'already_migrated') {
        return sendJson({ ok: false, error: 'already_migrated' }, 409);
      }
      if (peerRes.status === 401 || peerRes.status === 403) {
        return sendJson({ ok: false, error: 'source_auth_expired' }, 401);
      }
      if (peerRes.status === 404 || peerData?.error === 'source_save_empty') {
        return sendJson({ ok: false, error: 'source_save_empty' }, 404);
      }
      if (!peerRes.ok || !peerData?.ok) {
        return sendJson({ ok: false, error: 'source_unavailable' }, 502);
      }
      starsTransferred = Math.max(0, Math.floor(Number(peerData.starsTransferred) || 0));
    } catch {
      return sendJson({ ok: false, error: 'source_unreachable' }, 502);
    }

    const prevTargetRev = Math.max(0, Math.floor(Number(existingTargetState?.adminRevision) || 0));
    const prevTargetSeq = Math.max(0, Math.floor(Number(existingTargetState?.saveSeq) || 0));
    const peerSeq = Math.max(0, Math.floor(Number(clonedState.saveSeq) || 0));
    const finalState: Record<string, unknown> = {
      ...verified.verifiedState,
      adminRevision: prevTargetRev + 1,
      saveSeq: Math.max(prevTargetSeq, peerSeq) + 1,
      migratedFromRegion: sourceRegion,
      migratedAtMs: nowMs,
    };

    const sourceDisplayName =
      typeof previewData.displayName === 'string' && previewData.displayName.trim()
        ? sanitizeWebDisplayName(previewData.displayName, sourceEmail || targetEmail || 'CryptoHobo')
        : '';
    const sourceNickChanges = Math.max(0, Math.floor(Number(previewData.nicknameChanges) || 0));

    const importTxRes = await withTransaction(async (tx) => {
      const lockedRes = await tx.query<{
        stars_balance: number | null;
        display_name: string | null;
        nickname_changes: number | null;
        migrated_from_region: string | null;
        exported_to_region: string | null;
      }>(
        `select stars_balance, display_name, nickname_changes, migrated_from_region, exported_to_region
         from players where user_id = $1 for update`,
        [userId]
      );
      const locked = lockedRes.rows[0];
      if (!locked || locked.migrated_from_region || locked.exported_to_region) {
        return { conflict: true as const };
      }

      let nextDisplayName = locked.display_name || 'CryptoHobo';
      let nextNickChanges = Math.max(0, Math.floor(Number(locked.nickname_changes) || 0));
      if (nextNickChanges === 0 && sourceDisplayName && sourceDisplayName !== nextDisplayName) {
        const collision = await tx.query<{ user_id: string }>(
          `select user_id from players where lower(display_name) = lower($1) and user_id <> $2 limit 1`,
          [sourceDisplayName, userId]
        );
        if (collision.rows.length === 0) {
          nextDisplayName = sourceDisplayName;
          nextNickChanges = sourceNickChanges;
        }
      }

      const nextStarsBalance = Math.max(0, Math.floor(Number(locked.stars_balance) || 0)) + starsTransferred;

      await tx.query(
        `insert into saves (user_id, state, coins, updated_at)
         values ($1, $2::jsonb, $3::jsonb, now())
         on conflict (user_id) do update set
           state = excluded.state, coins = excluded.coins, updated_at = now()`,
        [userId, JSON.stringify(finalState), JSON.stringify(verified.verifiedCoins)]
      );

      await tx.query(
        `update players
         set lang = $2,
             balance = $3,
             net_worth = $4,
             season_points = $5,
             season_number = $6,
             league_id = $7,
             syndicate_tag = '',
             avatar = coalesce($8, avatar),
             score_verified = true,
             first_trades_count = greatest(first_trades_count, $9),
             stars_balance = $10,
             display_name = $11,
             nickname_changes = $12,
             migrated_from_region = $13,
             migrated_at = now(),
             last_verified_at = now(),
             updated_at = now()
         where user_id = $1`,
        [
          userId,
          verified.lang,
          verified.balance,
          verified.netWorth,
          verified.seasonPoints,
          verified.seasonNumber,
          verified.leagueId,
          verified.avatar,
          verified.tradesCount,
          nextStarsBalance,
          nextDisplayName,
          nextNickChanges,
          sourceRegion,
        ]
      );
      return {
        conflict: false as const,
        starsBalance: nextStarsBalance,
        displayName: nextDisplayName,
      };
    });

    if (importTxRes.conflict) {
      return sendJson({ ok: false, error: 'already_migrated' }, 409);
    }

    return sendJson({
      ok: true,
      migratedFromRegion: sourceRegion,
      starsBalance: importTxRes.starsBalance,
      displayName: importTxRes.displayName,
      save: {
        state: finalState,
        coins: verified.verifiedCoins,
        updated_at: new Date(nowMs).toISOString(),
      },
    });
  }
  return null;
}
