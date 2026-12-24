import { db } from '../db';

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

function toIsoStr(val: unknown): string {
  if (!val) return '';
  if (val instanceof Date) return val.toISOString();
  return String(val);
}

export interface NotificationRoutesContext {
  req: Request;
  path: string;
  url: URL;
  sendJson: (data: unknown, status?: number) => Response;
  readJson: (req: Request, maxBytes: number) => Promise<Record<string, unknown> | null>;
  authUserId: (req: Request) => number | null;
  isAdminUser: (uid: number | null) => boolean;
}

export async function handleNotificationRoutes(
  ctx: NotificationRoutesContext
): Promise<Response | null> {
  const { req, path, url, sendJson, readJson, authUserId, isAdminUser } = ctx;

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
    const platformRaw =
      typeof body?.platform === 'string' ? body.platform.trim().toLowerCase() : 'android';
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
      await db.query(`delete from player_device_tokens where user_id = $1 and token = $2`, [
        uid,
        token,
      ]);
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

  return null;
}
