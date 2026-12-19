import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { closeDb, db, healthCheckDb, initSchema, withTransaction } from './db';
import { assertAuthConfig, DEV_MODE, signToken, validateInitData, verifyToken } from './auth';
import {
  approveTelegramAuthLinkFromWebhook,
  generateReferralCode,
  handleExtraRoutes,
  notifyPlayerViaTelegramBot,
} from './extraRoutes';
import {
  runOfflineLimitOrderSweep,
  settleOfflineSpotLimitOrdersForUser,
} from './offlineLimits';
import { handleRaceRoutes } from './raceRoutes';
import {
  extractClientIp,
  resolveApiRateLimitRule,
  sharedApiRateLimiter,
} from './rateLimit';
import {
  attachRealtimeServer,
  realtimeWebsocketHandler,
  upgradeWsConnection,
  type WsSocketData,
} from './realtime';
import { handleSocialRoutes } from './routes/socialRoutes';
import { handleClanRoutes } from './routes/clanRoutes';
import { handleFriendsRoutes } from './routes/friendsRoutes';
import { handleAdminSupportRoutes } from './routes/adminSupportRoutes';
import { handleMafiaRoutes } from './routes/mafiaRoutes';
import { handleBattleshipRoutes } from './routes/battleshipRoutes';
import {
  CLAN_WEEKLY_CONTRACT_DEFS,
  getClanLevelFromXp,
  getServerIsoWeekKey,
  isWithinOnlineWindow,
  normalizeClanWeeklyContracts,
  parseUpdatedAtMs,
  ALLOWED_NAME_STYLE_SET,
  resolveVerifiedMessageFrameId,
  resolveVerifiedNameStyleId,
  secretMatches,
  touchPlayerPresence,
  type ServerRouteContext,
} from './routes/shared';
import { DONATE_CATALOG, getDonateSku } from '../src/core/donate';
import { getSkuTgStarsPrice } from '../src/core/promosAndAds';
import {
  EMAIL_OTP_COOLDOWN_MS,
  EMAIL_OTP_MAX_ATTEMPTS,
  EMAIL_OTP_TTL_MS,
  extractPaddleTransactionCredit,
  generateEmailOtpCode,
  hashEmailOtpCode,
  hashWebPassword,
  isValidEmailOtpCode,
  isValidWebEmail,
  isValidWebPassword,
  normalizeEmailOtpCode,
  normalizeLoginIdentifier,
  normalizeWebEmail,
  parsePaddlePriceMap,
  resolvePaddleEnv,
  sanitizeWebDisplayName,
  validateAndNormalizeAccountNickname,
  verifyEmailOtpCode,
  verifyPaddleWebhookSignature,
  verifyWebPassword,
} from './webAuthAndPaddle';
import {
  getCopyStyleParams,
  getTraderPreviewTrades,
  normalizeFavCoins,
} from '../src/core/copytrade';
import { applyCommand } from '../src/core/commands';
import { hydrateState, type SavedCoin } from '../src/core/save';
import { parseAdminUserIds } from '../src/core/admin';
import { normalizeTrafficSourceTag } from '../src/core/attribution';
import {
  ANTI_CHEAT_BAN_THRESHOLD,
  sanitizeAndVerifySync,
} from '../src/core/antiCheat';
import { sharedServerMarket } from '../src/core/marketFeed';
import { PRICE_TICK_MS } from '../src/core/world';
import { INITIAL_COINS, SEASON_DAYS, SEASON_EPOCH_MS } from '../src/data/gameData';
import type { CoinId, CopyTraderRecentTrade, CopyTraderStyle, GameState } from '../src/types/game';

const PORT = Number(process.env.PORT || 8787);
const IS_PRODUCTION = process.env.NODE_ENV === 'production';
const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN || '';
const WEBHOOK_SECRET = process.env.TELEGRAM_WEBHOOK_SECRET || '';
const GOOGLE_CLIENT_ID = (process.env.GOOGLE_CLIENT_ID || '').trim();
const GOOGLE_CLIENT_SECRET = (process.env.GOOGLE_CLIENT_SECRET || '').trim();
const PUBLIC_API_URL = (process.env.PUBLIC_API_URL || '').trim().replace(/\/+$/, '');
const PADDLE_API_KEY = (process.env.PADDLE_API_KEY || '').trim();
const PADDLE_WEBHOOK_SECRET = (process.env.PADDLE_WEBHOOK_SECRET || '').trim();
const PADDLE_ENV = resolvePaddleEnv(PADDLE_API_KEY, process.env.PADDLE_ENV);
const PADDLE_CHECKOUT_URL = (process.env.PADDLE_CHECKOUT_URL || '').trim().replace(/\/+$/, '');
const PADDLE_PRICE_MAP_RAW = (process.env.PADDLE_PRICE_MAP_JSON || '').trim();
const SUPPORT_EMAIL_TO = (process.env.SUPPORT_EMAIL_TO || 'novellvisual@gmail.com').trim();
const SUPPORT_EMAIL_FROM = (
  process.env.SUPPORT_EMAIL_FROM || 'CryptoHobo Support <support@cryptohobo.ru>'
).trim();
const AUTH_EMAIL_FROM = (
  process.env.AUTH_EMAIL_FROM || 'CryptoHobo <noreply@cryptohobo.ru>'
).trim();
const RESEND_API_KEY = (process.env.RESEND_API_KEY || '').trim();
const SUPPORT_WEBHOOK_URL = (process.env.SUPPORT_WEBHOOK_URL || '').trim();
const SUPPORT_WEBHOOK_SECRET = (process.env.SUPPORT_WEBHOOK_SECRET || '').trim();
const MARKET_SECRET =
  (process.env.MARKET_SECRET || process.env.SESSION_SECRET || '').trim() ||
  randomBytes(32).toString('hex');
const ADMIN_USER_IDS = parseAdminUserIds(process.env.ADMIN_USER_IDS);
const CRON_SECRET = (process.env.CRON_SECRET || '').trim();
const notifyEventCooldowns = new Map<string, number>();
const errorAlertCooldowns = new Map<string, number>();
const isAdminUser = (uid: number | null): boolean => {
  if (!uid) return false;
  if (ADMIN_USER_IDS.size > 0) return ADMIN_USER_IDS.has(uid);
  return !IS_PRODUCTION && DEV_MODE && uid === 1;
};

function isClientAbortError(err: unknown, req?: Request): boolean {
  if (req?.signal?.aborted) return true;
  if (!err || typeof err !== 'object') {
    const msg = String(err || '');
    return /connection was closed|client closed|aborted|broken pipe|ECONNRESET|ECONNABORTED|socket hang up/i.test(msg);
  }
  const e = err as { name?: unknown; message?: unknown; code?: unknown };
  const name = typeof e.name === 'string' ? e.name : '';
  const msg = typeof e.message === 'string' ? e.message : '';
  const code = typeof e.code === 'string' ? e.code : '';
  if (name === 'AbortError' || code === 'ECONNRESET' || code === 'ECONNABORTED' || code === 'EPIPE') {
    return true;
  }
  return /connection was closed|client closed|aborted|broken pipe|ECONNRESET|ECONNABORTED|socket hang up/i.test(msg);
}

async function notifyAdminsServerError(routeLabel: string, err: unknown): Promise<void> {
  if (isClientAbortError(err)) return;
  if (!BOT_TOKEN || ADMIN_USER_IDS.size === 0 || DEV_MODE) return;
  const rawMsg = err instanceof Error ? `${err.name}: ${err.message}` : String(err || 'unknown_error');
  const safeMsg = rawMsg.replace(/[\r\n\t]+/g, ' ').trim().slice(0, 240);
  const sig = `${routeLabel}:${safeMsg.slice(0, 60)}`;
  const nowMs = Date.now();
  const prevAt = errorAlertCooldowns.get(sig) || 0;
  if (nowMs - prevAt < 5 * 60_000) return;
  if (errorAlertCooldowns.size > 200) {
    const cutoff = nowMs - 10 * 60_000;
    for (const [k, ts] of errorAlertCooldowns.entries()) {
      if (ts < cutoff) errorAlertCooldowns.delete(k);
    }
  }
  errorAlertCooldowns.set(sig, nowMs);
  const regionTag =
    (process.env.SERVER_REGION || '').trim().toUpperCase() ||
    (/(?:^|\/\/|\.)eu\./i.test(PUBLIC_API_URL) ? 'EU' : 'RU');
  const alertText =
    `🚨 [${regionTag} 500 ALERT]\n` +
    `Route: ${routeLabel.slice(0, 100)}\n` +
    `Error: ${safeMsg}\n` +
    `UTC: ${new Date(nowMs).toISOString().slice(0, 19)}Z`;
  const tgAdmins = Array.from(ADMIN_USER_IDS).filter((aid) => aid > 0 && aid < 9_000_000_000_000);
  if (tgAdmins.length === 0) return;
  await Promise.allSettled(
    tgAdmins.map((aid) =>
      fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
        method: 'POST',
        signal: AbortSignal.timeout(5_000),
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: aid, text: alertText.slice(0, 900) }),
      })
    )
  ).catch(() => null);
}

async function runOfflineRetentionSweep(nowMs = Date.now()): Promise<{
  ok: true;
  streakSent: number;
  energySent: number;
  seasonSent: number;
  totalSent: number;
}> {
  const curSeason = Math.floor(Math.max(0, nowMs - SEASON_EPOCH_MS) / (SEASON_DAYS * 86_400_000)) + 1;
  const nextSeasonStartMs = SEASON_EPOCH_MS + curSeason * SEASON_DAYS * 86_400_000;
  const msLeftInSeason = nextSeasonStartMs - nowMs;
  const isSeasonFinal24h = msLeftInSeason > 0 && msLeftInSeason <= 24 * 3_600_000;

  let streakSent = 0;
  let energySent = 0;
  let seasonSent = 0;

  // 1) Daily streak at risk (offline 16..28h, loginStreak >= 1, not notified in last 22h)
  const streakCandidates = await db.query<{ user_id: string | number; streak: number }>(
    `select p.user_id,
            coalesce((s.state->>'loginStreak')::int, (s.state->>'dailyStreak')::int, 0) as streak
     from players p
     join saves s on s.user_id = p.user_id
     where p.is_banned = false
       and coalesce(p.tg_notifications_enabled, true) = true
       and p.updated_at <= now() - interval '16 hours'
       and p.updated_at >= now() - interval '28 hours'
       and coalesce((s.state->>'loginStreak')::int, (s.state->>'dailyStreak')::int, 0) >= 1
       and not exists (
         select 1 from player_notifications n
         where n.user_id = p.user_id
           and n.category = 'retention_streak'
           and n.created_at >= now() - interval '22 hours'
       )
     order by p.updated_at asc
     limit 60`
  );
  for (const row of streakCandidates.rows) {
    const uid = Number(row.user_id);
    if (!Number.isSafeInteger(uid) || uid <= 0) continue;
    const streakDays = Math.max(1, Math.trunc(Number(row.streak) || 1));
    await notifyPlayerViaTelegramBot(
      BOT_TOKEN,
      uid,
      `🔥 Твой стрик (${streakDays} дн.) скоро сгорит! Зайди в CryptoHobo забрать ежедневную награду и сохранить серию.`,
      { category: 'retention_streak', title: '🔥 Стрик скоро сгорит' }
    );
    streakSent += 1;
  }

  // 2) Full energy/focus recovered while offline (offline 6..20h, saved focus < 70, not notified in last 24h)
  const energyCandidates = await db.query<{ user_id: string | number }>(
    `select p.user_id
     from players p
     join saves s on s.user_id = p.user_id
     where p.is_banned = false
       and coalesce(p.tg_notifications_enabled, true) = true
       and p.updated_at <= now() - interval '6 hours'
       and p.updated_at >= now() - interval '20 hours'
       and coalesce((s.state->>'focus')::double precision, (s.state->>'energy')::double precision, 100) < 70
       and not exists (
         select 1 from player_notifications n
         where n.user_id = p.user_id
           and n.category = 'retention_energy'
           and n.created_at >= now() - interval '24 hours'
       )
     order by p.updated_at asc
     limit 60`
  );
  for (const row of energyCandidates.rows) {
    const uid = Number(row.user_id);
    if (!Number.isSafeInteger(uid) || uid <= 0) continue;
    await notifyPlayerViaTelegramBot(
      BOT_TOKEN,
      uid,
      '⚡ Энергия и фокус полностью восстановились до 100%! Залетай на биржу CryptoHobo, рынок движется.',
      { category: 'retention_energy', title: '⚡ Энергия 100%' }
    );
    energySent += 1;
  }

  // 3) Season ending within 24 hours (once per 48h per active seasonal player)
  if (isSeasonFinal24h) {
    const seasonCandidates = await db.query<{ user_id: string | number }>(
      `select p.user_id
       from players p
       where p.is_banned = false
         and coalesce(p.tg_notifications_enabled, true) = true
         and p.season_number = $1
         and p.season_points > 0
         and not exists (
           select 1 from player_notifications n
           where n.user_id = p.user_id
             and n.category = 'retention_season'
             and n.created_at >= now() - interval '48 hours'
         )
       order by p.season_points desc
       limit 80`,
      [curSeason]
    );
    for (const row of seasonCandidates.rows) {
      const uid = Number(row.user_id);
      if (!Number.isSafeInteger(uid) || uid <= 0) continue;
      await notifyPlayerViaTelegramBot(
        BOT_TOKEN,
        uid,
        `🏆 До конца Сезона #${curSeason} осталось меньше 24 часов! Успей подняться в рейтинге и забрать награды пропуска.`,
        { category: 'retention_season', title: `🏆 Финал Сезона #${curSeason}` }
      );
      seasonSent += 1;
    }
  }

  return {
    ok: true,
    streakSent,
    energySent,
    seasonSent,
    totalSent: streakSent + energySent + seasonSent,
  };
}
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || '')
  .split(',')
  .map((origin) => origin.trim().replace(/\/+$/, ''))
  .filter(Boolean);
const CAPACITOR_APP_ORIGINS = new Set([
  'https://localhost',
  'http://localhost',
  'capacitor://localhost',
]);
const DEFAULT_TRUSTED_ORIGINS = new Set([
  'https://cryptohobo.ru',
  'https://www.cryptohobo.ru',
  'https://ru.cryptohobo.ru',
  'https://eu.cryptohobo.ru',
  'https://cryptobomzh-bot.vercel.app',
]);
function isProdOriginAllowed(origin: string | null): boolean {
  if (!origin) return true;
  return (
    ALLOWED_ORIGINS.includes(origin) ||
    CAPACITOR_APP_ORIGINS.has(origin) ||
    DEFAULT_TRUSTED_ORIGINS.has(origin)
  );
}

const DEV_SUPPORT_COOLDOWN_MS = 180_000;
const DEV_SUPPORT_CATEGORIES = new Set(['bug', 'idea', 'partner', 'report']);
const DEV_SUPPORT_STATUSES = new Set(['new', 'in_progress', 'resolved', 'closed']);
function corsHeaders(origin: string | null): Record<string, string> {
  const isLocalDevOrigin = Boolean(origin && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin));
  const allowedOrigin =
    origin && isProdOriginAllowed(origin)
      ? origin
      : !IS_PRODUCTION
        ? isLocalDevOrigin && origin
          ? origin
          : 'http://localhost:3000'
        : 'null';
  return {
    'Access-Control-Allow-Origin': allowedOrigin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, apikey',
    Vary: 'Origin',
  };
}

function json(data: unknown, status = 200, origin: string | null = null): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', ...corsHeaders(origin) },
  });
}

function authUserId(req: Request): number | null {
  const header = req.headers.get('authorization') || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  return verifyToken(token);
}

async function readJson(req: Request, maxBytes: number): Promise<Record<string, unknown> | null> {
  const declaredSize = Number(req.headers.get('content-length') || 0);
  if (declaredSize > maxBytes) return null;
  if (req.signal?.aborted) {
    throw new DOMException('The connection was closed.', 'AbortError');
  }
  const text = await req.text();
  if (req.signal?.aborted) {
    throw new DOMException('The connection was closed.', 'AbortError');
  }
  if (new TextEncoder().encode(text).byteLength > maxBytes) return null;
  try {
    const value = JSON.parse(text);
    return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
}

assertAuthConfig();
await initSchema();

const webLoginFailures = new Map<string, number[]>();
const MAX_WEB_LOGIN_TRACKED_EMAILS = 2000;
function pruneWebLoginFailures(nowMs = Date.now()): void {
  for (const [k, list] of webLoginFailures.entries()) {
    const recent = list.filter((ts) => nowMs - ts < 300_000);
    if (recent.length === 0) webLoginFailures.delete(k);
    else if (recent.length !== list.length) webLoginFailures.set(k, recent);
  }
  while (webLoginFailures.size > MAX_WEB_LOGIN_TRACKED_EMAILS) {
    const oldestKey = webLoginFailures.keys().next().value;
    if (oldestKey === undefined) break;
    webLoginFailures.delete(oldestKey);
  }
}
function isLocalWebLoginLimited(email: string, nowMs = Date.now()): boolean {
  const prev = webLoginFailures.get(email);
  if (!prev || prev.length === 0) return false;
  const recent = prev.filter((ts) => nowMs - ts < 300_000);
  if (recent.length !== prev.length) {
    if (recent.length === 0) webLoginFailures.delete(email);
    else webLoginFailures.set(email, recent);
  }
  return recent.length >= 8;
}
function recordLocalWebLoginFailure(email: string, nowMs = Date.now()): void {
  if (webLoginFailures.size >= MAX_WEB_LOGIN_TRACKED_EMAILS && !webLoginFailures.has(email)) {
    pruneWebLoginFailures(nowMs);
  }
  const prev = (webLoginFailures.get(email) || []).filter((ts) => nowMs - ts < 300_000);
  prev.push(nowMs);
  webLoginFailures.set(email, prev);
}

// Shared single-timer SSE broadcaster for live 800ms authoritative market ticks.
// Encodes each tick ONCE for all connected clients (~0.02ms/tick total) and pauses when 0 clients are connected.
const sseEncoder = new TextEncoder();
interface MarketSseClient {
  controller: ReadableStreamDefaultController<Uint8Array>;
  lastTick: number;
}
const marketSseClients = new Set<MarketSseClient>();
const MAX_MARKET_SSE_CLIENTS = 500;
let marketSseTimer: ReturnType<typeof setInterval> | null = null;
let marketSseLastBroadcastTick = 0;
let marketSseHeartbeatCounter = 0;

function stopMarketSseTimerIfIdle(): void {
  if (marketSseClients.size === 0 && marketSseTimer !== null) {
    clearInterval(marketSseTimer);
    marketSseTimer = null;
  }
}

function ensureMarketSseTimer(): void {
  if (marketSseTimer !== null) return;
  marketSseTimer = setInterval(() => {
    if (marketSseClients.size === 0) {
      stopMarketSseTimerIfIdle();
      return;
    }
    const nowMs = Date.now();
    const curTick = Math.floor(nowMs / PRICE_TICK_MS);
    marketSseHeartbeatCounter += 1;

    if (curTick > marketSseLastBroadcastTick) {
      const fromTick =
        marketSseLastBroadcastTick > 0 && curTick - marketSseLastBroadcastTick <= 10
          ? marketSseLastBroadcastTick
          : curTick - 1;
      const snap = sharedServerMarket.getSnapshot(nowMs, MARKET_SECRET, fromTick);
      marketSseLastBroadcastTick = curTick;
      const frame = sseEncoder.encode(`event: market\ndata: ${JSON.stringify(snap)}\n\n`);
      for (const client of marketSseClients) {
        try {
          client.controller.enqueue(frame);
          client.lastTick = curTick;
        } catch {
          marketSseClients.delete(client);
        }
      }
      stopMarketSseTimerIfIdle();
    } else if (marketSseHeartbeatCounter % 25 === 0) {
      const ping = sseEncoder.encode(': ping\n\n');
      for (const client of marketSseClients) {
        try {
          client.controller.enqueue(ping);
        } catch {
          marketSseClients.delete(client);
        }
      }
      stopMarketSseTimerIfIdle();
    }
  }, PRICE_TICK_MS);
}

const server = Bun.serve<WsSocketData>({
  port: PORT,
  hostname: '0.0.0.0',
  async fetch(req: Request, serverInstance): Promise<Response | undefined> {
    const url = new URL(req.url);
    const rawAction = url.pathname === '/functions/v1/game-api' ? url.searchParams.get('action') || '' : '';
    const path = rawAction ? `/api/${rawAction.replace(/^\/+/, '')}` : url.pathname;
    const origin = req.headers.get('origin');
    const sendJson = (data: unknown, status = 200) => json(data, status, origin);

    if (IS_PRODUCTION && origin && !isProdOriginAllowed(origin)) {
      return sendJson({ error: 'origin_not_allowed' }, 403);
    }
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(origin) });
    if (path === '/api/ws' && req.method === 'GET') {
      return upgradeWsConnection(req, serverInstance);
    }

    const rateRule = resolveApiRateLimitRule(req.method, path);
    if (rateRule) {
      const uidForRate = rateRule.keyBy === 'user_or_ip' ? authUserId(req) : null;
      const rateKey = uidForRate
        ? `${rateRule.bucket}:u:${uidForRate}`
        : `${rateRule.bucket}:ip:${extractClientIp(req)}`;
      const decision = sharedApiRateLimiter.check(rateKey, rateRule.limit, rateRule.windowMs);
      if (!decision.allowed) {
        return new Response(
          JSON.stringify({ ok: false, error: 'rate_limited', retryAfterSec: decision.retryAfterSec }),
          {
            status: 429,
            headers: {
              'Content-Type': 'application/json',
              'Retry-After': String(decision.retryAfterSec),
              ...corsHeaders(origin),
            },
          }
        );
      }
    }

    try {
      // --- health -----------------------------------------------------------
      if (path === '/api/health' || path === '/health') {
        const dbOk = await healthCheckDb(2500);
        return sendJson(
          {
            ok: dbOk,
            db: dbOk ? 'ok' : 'down',
            mode: DEV_MODE ? 'dev' : 'prod',
            paymentsEnabled: Boolean(BOT_TOKEN && !DEV_MODE),
            paddleEnabled: Boolean(PADDLE_API_KEY && PADDLE_WEBHOOK_SECRET),
            paddleEnv: PADDLE_ENV,
          },
          dbOk ? 200 : 503
        );
      }

      if (
        req.method === 'GET' &&
        (path === '/privacy' ||
          path === '/privacy.html' ||
          path === '/api/privacy' ||
          path === '/offer' ||
          path === '/offer.html' ||
          path === '/api/offer' ||
          path === '/delete-account' ||
          path === '/delete-account.html' ||
          path === '/api/delete-account' ||
          path === '/pay-return' ||
          path === '/pay-return.html' ||
          path === '/api/pay-return')
      ) {
        const isDeletePage = path.includes('delete-account');
        const isOfferPage = path.includes('offer');
        const isPayReturnPage = path.includes('pay-return');
        const assetUrl = isDeletePage
          ? new URL('../public/delete-account.html', import.meta.url)
          : isOfferPage
            ? new URL('../public/offer.html', import.meta.url)
            : isPayReturnPage
              ? new URL('../public/pay-return.html', import.meta.url)
              : new URL('../public/privacy.html', import.meta.url);
        let html = '';
        try {
          html = readFileSync(assetUrl, 'utf8');
        } catch {
          html = isDeletePage
            ? '<!doctype html><html><body><h1>CryptoHobo Account Deletion</h1><p>Open Settings -> Delete Account in the app or email support@cryptohobo.ru.</p></body></html>'
            : isOfferPage
              ? '<!doctype html><html><body><h1>CryptoHobo Public Offer</h1><p>Digital virtual goods terms. Contact support@cryptohobo.ru.</p></body></html>'
              : isPayReturnPage
                ? '<!doctype html><html><body><h1>CryptoHobo</h1><p><a href="com.cryptobomzh.game://auth-callback?yk_pay=1">Open CryptoHobo / Открыть игру</a></p><script>window.location.replace("com.cryptobomzh.game://auth-callback?yk_pay=1");</script></body></html>'
                : '<!doctype html><html><body><h1>CryptoHobo Privacy Policy</h1><p>CryptoHobo is a virtual simulator. Contact support@cryptohobo.ru.</p></body></html>';
        }
        return new Response(html, {
          status: 200,
          headers: {
            'Content-Type': 'text/html; charset=utf-8',
            'Cache-Control': isPayReturnPage ? 'no-store' : 'public, max-age=300',
          },
        });
      }

      // --- authoritative global market feed (public read, zero DB load) -----
      if (path === '/api/market' && req.method === 'GET') {
        const sinceRaw = url.searchParams.get('since');
        const sinceTick = sinceRaw !== null && sinceRaw !== '' ? Number(sinceRaw) : null;
        const snapshot = sharedServerMarket.getSnapshot(
          Date.now(),
          MARKET_SECRET,
          sinceTick !== null && Number.isSafeInteger(sinceTick) ? sinceTick : null
        );
        return new Response(JSON.stringify(snapshot), {
          status: 200,
          headers: {
            'Content-Type': 'application/json',
            'Cache-Control': 'no-store',
            ...corsHeaders(origin),
          },
        });
      }

      if (path === '/api/market/candles' && req.method === 'GET') {
        const rawCoin = String(url.searchParams.get('coin') || 'BTC').toUpperCase();
        const rawTf = String(url.searchParams.get('tf') || '15m');
        const validCoin = INITIAL_COINS.some((c) => c.id === rawCoin) ? (rawCoin as CoinId) : 'BTC';
        const tf: '15m' | '1h' | '4h' = rawTf === '1h' || rawTf === '4h' ? rawTf : '15m';
        const payload = sharedServerMarket.getTimeframeCandles(validCoin, tf, Date.now(), MARKET_SECRET);
        return new Response(JSON.stringify(payload), {
          status: 200,
          headers: {
            'Content-Type': 'application/json',
            'Cache-Control': 'no-store',
            ...corsHeaders(origin),
          },
        });
      }

      if (path === '/api/market/stream' && req.method === 'GET') {
        if (marketSseClients.size >= MAX_MARKET_SSE_CLIENTS) {
          return sendJson({ ok: false, error: 'stream_busy' }, 503);
        }
        const nowMs = Date.now();
        const initialSnap = sharedServerMarket.getSnapshot(nowMs, MARKET_SECRET, null);
        let clientEntry: MarketSseClient | null = null;
        const stream = new ReadableStream<Uint8Array>({
          start(controller) {
            clientEntry = { controller, lastTick: initialSnap.tickSeq };
            marketSseClients.add(clientEntry);
            marketSseLastBroadcastTick = Math.max(marketSseLastBroadcastTick, initialSnap.tickSeq);
            try {
              controller.enqueue(
                sseEncoder.encode(`event: market\ndata: ${JSON.stringify(initialSnap)}\n\n`)
              );
            } catch {
              marketSseClients.delete(clientEntry);
            }
            ensureMarketSseTimer();
            req.signal.addEventListener('abort', () => {
              if (clientEntry) marketSseClients.delete(clientEntry);
              stopMarketSseTimerIfIdle();
              try {
                controller.close();
              } catch {
                // already closed
              }
            });
          },
          cancel() {
            if (clientEntry) marketSseClients.delete(clientEntry);
            stopMarketSseTimerIfIdle();
          },
        });
        return new Response(stream, {
          status: 200,
          headers: {
            'Content-Type': 'text/event-stream; charset=utf-8',
            'Cache-Control': 'no-cache, no-transform',
            Connection: 'keep-alive',
            'X-Accel-Buffering': 'no',
            ...corsHeaders(origin),
          },
        });
      }

      const extraRes = await handleExtraRoutes({
        req,
        path,
        url,
        origin,
        sendJson,
        readJson,
        authUserId,
        isAdminUser,
        botToken: BOT_TOKEN,
        webhookSecret: WEBHOOK_SECRET,
        allowedOrigins: ALLOWED_ORIGINS,
        publicBaseUrl: PUBLIC_API_URL,
        googleClientId: GOOGLE_CLIENT_ID,
        googleClientSecret: GOOGLE_CLIENT_SECRET,
      });
      if (extraRes) return extraRes;

      const raceRes = await handleRaceRoutes({
        req,
        path,
        url,
        sendJson,
        readJson,
        authUserId,
        botToken: BOT_TOKEN,
      });
      if (raceRes) return raceRes;

      // --- auth -------------------------------------------------------------
      // Валидирует initData (в проде) или выдаёт dev-сессию, затем возвращает токен.
      if (path === '/api/auth' && req.method === 'POST') {
        const body = await readJson(req, 20_000);
        if (!body) return sendJson({ error: 'invalid_request' }, 400);

        const initData = typeof body.initData === 'string' ? body.initData : '';
        let identity = initData ? validateInitData(initData) : null;

        if (!identity && DEV_MODE) {
          const devUser = body.devUser && typeof body.devUser === 'object'
            ? (body.devUser as Record<string, unknown>)
            : {};
          const id = Number(devUser.id || 1);
          if (!Number.isSafeInteger(id) || id <= 0) return sendJson({ error: 'invalid_dev_user' }, 400);
          identity = {
            id,
            username: typeof devUser.username === 'string' ? devUser.username.slice(0, 64) : 'dev_player',
            displayName: typeof devUser.displayName === 'string' ? devUser.displayName.slice(0, 128) : 'Тестовый Бомж',
          };
        }

        if (!identity) return sendJson({ error: 'invalid_init_data' }, 401);

        const incomingSource = normalizeTrafficSourceTag(
          identity.startParam || (typeof body.startParam === 'string' ? body.startParam : '')
        );

        const authSeasonNum =
          Math.floor(Math.max(0, Date.now() - Date.UTC(2026, 10, 16, 0, 0, 0)) / (21 * 86_400_000)) + 1;

        const prevPlayerRes = await db.query<{
          display_name: string | null;
          nickname_changes: number | null;
          is_banned: boolean;
          cheat_reason: string | null;
        }>(
          `select display_name, nickname_changes, is_banned, cheat_reason from players where user_id = $1`,
          [identity.id]
        );
        const prevPlayer = prevPlayerRes.rows[0] || null;
        if (prevPlayer?.is_banned) {
          return sendJson(
            {
              error: 'account_banned',
              reason: prevPlayer.cheat_reason || 'integrity_violation',
            },
            403
          );
        }
        const isNewAccount = !prevPlayer;
        const nicknameChanges = Math.max(0, Math.min(1, Math.trunc(Number(prevPlayer?.nickname_changes) || 0)));
        const effectiveDisplayName =
          nicknameChanges > 0 && typeof prevPlayer?.display_name === 'string' && prevPlayer.display_name.trim()
            ? prevPlayer.display_name.trim()
            : identity.displayName;

        const referralCode = generateReferralCode(identity.id, 0);
        const upsertPlayerRes = await db.query<{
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
             referral_code = coalesce(nullif(players.referral_code, ''), excluded.referral_code),
             traffic_source = coalesce(nullif(players.traffic_source, ''), excluded.traffic_source),
             updated_at = now()
           returning is_banned, cheat_reason, display_name, nickname_changes, referral_code`,
          [identity.id, identity.username, effectiveDisplayName, referralCode, incomingSource, authSeasonNum]
        );
        const finalRow = upsertPlayerRes.rows[0];
        if (finalRow?.is_banned) {
          return sendJson(
            {
              error: 'account_banned',
              reason: finalRow.cheat_reason || 'integrity_violation',
            },
            403
          );
        }
        const finalNicknameChanges = Math.max(0, Math.min(1, Math.trunc(Number(finalRow?.nickname_changes) || 0)));
        const finalDisplayName = finalRow?.display_name || effectiveDisplayName;

        const settledAuth = await settleOfflineSpotLimitOrdersForUser(
          withTransaction,
          identity.id,
          sharedServerMarket,
          MARKET_SECRET,
          Date.now()
        ).catch(() => null);
        const playerSave = settledAuth?.save
          ? settledAuth.save
          : await db
              .query<{ state: unknown; coins: unknown; updated_at: string }>(
                `select state, coins, updated_at from saves where user_id = $1`,
                [identity.id]
              )
              .then((saveRes) => {
                const saveRow = saveRes.rows[0] ?? null;
                return saveRow &&
                  saveRow.state &&
                  typeof saveRow.state === 'object' &&
                  !Array.isArray(saveRow.state)
                  ? {
                      state: saveRow.state,
                      coins: Array.isArray(saveRow.coins) ? saveRow.coins : [],
                      updated_at: saveRow.updated_at,
                    }
                  : null;
              });

        return sendJson({
          token: signToken(identity.id),
          user: { ...identity, displayName: finalDisplayName },
          referralCode: finalRow?.referral_code || referralCode,
          nicknameChanges: finalNicknameChanges,
          nicknameChangesLeft: Math.max(0, 1 - finalNicknameChanges),
          isNewAccount,
          isAdmin: isAdminUser(identity.id),
          mode: DEV_MODE ? 'dev' : 'prod',
          save: playerSave,
          ...(settledAuth && settledAuth.filledCount > 0
            ? { offlineLimitFills: settledAuth.filledOrders }
            : {}),
          ...(settledAuth?.futuresClose ? { offlineFuturesClose: settledAuth.futuresClose } : {}),
        });
      }

      if (path === '/api/auth/send-code' && req.method === 'POST') {
        const body = await readJson(req, 4_000);
        if (!body) return sendJson({ ok: false, error: 'invalid_request' }, 400);

        const email = normalizeWebEmail(body.email);
        if (!isValidWebEmail(email)) return sendJson({ ok: false, error: 'invalid_email' }, 400);
        if (isLocalWebLoginLimited(`otp:${email}`)) {
          return sendJson({ ok: false, error: 'too_many_attempts' }, 429);
        }

        const existingAcc = await db.query<{ user_id: string }>(
          `select user_id from web_accounts where email = $1`,
          [email]
        );
        if (existingAcc.rows.length > 0) {
          return sendJson({ ok: false, error: 'email_taken' }, 409);
        }

        const existingOtp = await db.query<{ last_sent_at: string; sent_count: number }>(
          `select last_sent_at, sent_count from email_verification_codes where email = $1`,
          [email]
        );
        const prevRow = existingOtp.rows[0];
        if (prevRow?.last_sent_at) {
          const elapsedMs = Date.now() - Date.parse(String(prevRow.last_sent_at));
          if (Number.isFinite(elapsedMs) && elapsedMs < EMAIL_OTP_COOLDOWN_MS) {
            const retryAfterSec = Math.max(1, Math.ceil((EMAIL_OTP_COOLDOWN_MS - elapsedMs) / 1000));
            return sendJson({ ok: false, error: 'code_cooldown', retryAfterSec }, 429);
          }
        }

        const otpCode = generateEmailOtpCode();
        const codeHash = await hashEmailOtpCode(email, otpCode);
        const expiresAtIso = new Date(Date.now() + EMAIL_OTP_TTL_MS).toISOString();
        const langEn = body.lang === 'en';

        if (!RESEND_API_KEY) {
          if (DEV_MODE && !IS_PRODUCTION) {
            console.log(`[auth/send-code][DEV] Verification code for ${email}: ${otpCode}`);
          } else {
            return sendJson({ ok: false, error: 'email_service_not_configured' }, 503);
          }
        } else {
          const subject = langEn
            ? `CryptoHobo verification code: ${otpCode}`
            : `Код подтверждения CryptoHobo: ${otpCode}`;
          const textBody = langEn
            ? `Your CryptoHobo registration code is: ${otpCode}\n\nThis code expires in 10 minutes. If you did not request it, ignore this email.`
            : `Ваш код для регистрации в CryptoHobo: ${otpCode}\n\nКод действует 10 минут. Если вы не запрашивали регистрацию, просто проигнорируйте это письмо.`;
          const htmlBody = `<div style="font-family:Arial,sans-serif;max-width:440px;margin:0 auto;padding:24px;background:#0b101b;color:#e2e8f0;border-radius:14px;border:1px solid #1e293b;">
            <h2 style="margin:0 0 8px;color:#34d399;font-size:20px;">CryptoHobo</h2>
            <p style="margin:0 0 18px;color:#cbd5e1;font-size:14px;">${langEn ? 'Enter this 6-digit code in the app to confirm your email:' : 'Введи этот 6-значный код в приложении, чтобы подтвердить почту:'}</p>
            <div style="font-size:32px;font-weight:900;letter-spacing:8px;text-align:center;padding:14px 18px;background:#0f172a;border:1px solid #334155;border-radius:12px;color:#ffffff;">${otpCode}</div>
            <p style="margin:18px 0 0;color:#64748b;font-size:12px;">${langEn ? 'Valid for 10 minutes. Never share this code with anyone.' : 'Код действует 10 минут. Никому его не сообщай.'}</p>
          </div>`;

          try {
            const mailRes = await fetch('https://api.resend.com/emails', {
              method: 'POST',
              signal: AbortSignal.timeout(7_000),
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${RESEND_API_KEY}`,
              },
              body: JSON.stringify({
                from: AUTH_EMAIL_FROM,
                to: [email],
                subject,
                text: textBody,
                html: htmlBody,
              }),
            });
            if (!mailRes.ok) {
              const errBody = await mailRes.text().catch(() => '');
              console.error(`[auth/send-code] Resend HTTP ${mailRes.status}: ${errBody.slice(0, 240)}`);
              return sendJson({ ok: false, error: 'email_send_failed' }, 502);
            }
          } catch (mailErr) {
            console.error('[auth/send-code] Resend request failed:', mailErr);
            return sendJson({ ok: false, error: 'email_send_failed' }, 502);
          }
        }

        await db.query(
          `insert into email_verification_codes (email, code_hash, attempts, sent_count, last_sent_at, expires_at)
           values ($1, $2, 0, 1, now(), $3)
           on conflict (email) do update
             set code_hash = excluded.code_hash,
                 attempts = 0,
                 sent_count = email_verification_codes.sent_count + 1,
                 last_sent_at = now(),
                 expires_at = excluded.expires_at`,
          [email, codeHash, expiresAtIso]
        );
        recordLocalWebLoginFailure(`otp:${email}`);

        return sendJson({
          ok: true,
          cooldownSec: Math.round(EMAIL_OTP_COOLDOWN_MS / 1000),
          ...(DEV_MODE && !IS_PRODUCTION && !RESEND_API_KEY ? { devCode: otpCode } : {}),
        });
      }

      if (path === '/api/auth/register' && req.method === 'POST') {
        const body = await readJson(req, 8_000);
        if (!body) return sendJson({ ok: false, error: 'invalid_request' }, 400);

        const email = normalizeWebEmail(body.email);
        if (!isValidWebEmail(email)) return sendJson({ ok: false, error: 'invalid_email' }, 400);
        if (!isValidWebPassword(body.password)) return sendJson({ ok: false, error: 'weak_password' }, 400);

        const validatedNick = validateAndNormalizeAccountNickname(body.displayName);
        if (!validatedNick.ok) {
          return sendJson({ ok: false, error: validatedNick.error }, 400);
        }
        const displayName = validatedNick.nickname;

        const [existingAcc, existingNick] = await Promise.all([
          db.query<{ user_id: string }>(`select user_id from web_accounts where email = $1`, [email]),
          db.query<{ user_id: string }>(
            `select user_id from players where lower(trim(display_name)) = lower(trim($1)) limit 1`,
            [displayName]
          ),
        ]);
        if (existingAcc.rows.length > 0) return sendJson({ ok: false, error: 'email_taken' }, 409);
        if (existingNick.rows.length > 0) return sendJson({ ok: false, error: 'nickname_taken' }, 409);

        const otpCode = normalizeEmailOtpCode(body.code);
        if (!isValidEmailOtpCode(otpCode)) {
          return sendJson({ ok: false, error: 'invalid_code' }, 400);
        }

        const otpRes = await db.query<{
          code_hash: string;
          attempts: number;
          expires_at: string;
        }>(
          `select code_hash, attempts, expires_at from email_verification_codes where email = $1`,
          [email]
        );
        const otpRow = otpRes.rows[0];
        if (!otpRow) {
          return sendJson({ ok: false, error: 'code_required' }, 400);
        }
        if (Number(otpRow.attempts || 0) >= EMAIL_OTP_MAX_ATTEMPTS) {
          return sendJson({ ok: false, error: 'too_many_code_attempts' }, 429);
        }
        if (Date.parse(String(otpRow.expires_at)) < Date.now()) {
          return sendJson({ ok: false, error: 'code_expired' }, 400);
        }
        const otpOk = await verifyEmailOtpCode(email, otpCode, otpRow.code_hash);
        if (!otpOk) {
          await db.query(
            `update email_verification_codes set attempts = least(20, attempts + 1) where email = $1`,
            [email]
          );
          return sendJson({ ok: false, error: 'invalid_code' }, 400);
        }

        const seqRes = await db.query<{ id: string }>(`select nextval('web_user_id_seq')::text as id`);
        const newUserId = Number(seqRes.rows[0]?.id || 0);
        const incomingSource = normalizeTrafficSourceTag(
          typeof body.startParam === 'string' ? body.startParam : ''
        );
        const authSeasonNum =
          Math.floor(Math.max(0, Date.now() - Date.UTC(2026, 10, 16, 0, 0, 0)) / (21 * 86_400_000)) + 1;
        const passwordHash = await hashWebPassword(body.password);
        const referralCode = generateReferralCode(newUserId, 0);

        await withTransaction(async (tx) => {
          await tx.query(
            `insert into players (user_id, username, display_name, referral_code, traffic_source, season_number)
             values ($1, null, $2, $3, $4, $5)`,
            [newUserId, displayName, referralCode, incomingSource, authSeasonNum]
          );
          await tx.query(
            `insert into web_accounts (user_id, email, password_hash) values ($1, $2, $3)`,
            [newUserId, email, passwordHash]
          );
          await tx.query(`delete from email_verification_codes where email = $1`, [email]);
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

      if (path === '/api/auth/login' && req.method === 'POST') {
        const body = await readJson(req, 8_000);
        if (!body) return sendJson({ ok: false, error: 'invalid_request' }, 400);

        const rawIdent =
          typeof body.identifier === 'string' && body.identifier.trim()
            ? body.identifier
            : body.email;
        const parsedIdent = normalizeLoginIdentifier(rawIdent);
        const password = typeof body.password === 'string' ? body.password : '';
        if (!parsedIdent || !password || password.length > 128) {
          return sendJson({ ok: false, error: 'invalid_credentials' }, 401);
        }
        const rateKey = `${parsedIdent.kind}:${parsedIdent.value.toLowerCase()}`;
        if (isLocalWebLoginLimited(rateKey)) {
          return sendJson({ ok: false, error: 'too_many_attempts' }, 429);
        }

        const accRes =
          parsedIdent.kind === 'email'
            ? await db.query<{
                user_id: string;
                email: string;
                password_hash: string;
                display_name: string;
                nickname_changes: number | null;
                referral_code: string | null;
                is_banned: boolean;
                cheat_reason: string | null;
              }>(
                `select w.user_id::text, w.email, w.password_hash, p.display_name, p.nickname_changes, p.referral_code, p.is_banned, p.cheat_reason
                 from web_accounts w
                 join players p on p.user_id = w.user_id
                 where w.email = $1`,
                [parsedIdent.value]
              )
            : await db.query<{
                user_id: string;
                email: string;
                password_hash: string;
                display_name: string;
                nickname_changes: number | null;
                referral_code: string | null;
                is_banned: boolean;
                cheat_reason: string | null;
              }>(
                `select w.user_id::text, w.email, w.password_hash, p.display_name, p.nickname_changes, p.referral_code, p.is_banned, p.cheat_reason
                 from web_accounts w
                 join players p on p.user_id = w.user_id
                 where lower(trim(p.display_name)) = lower(trim($1))
                 limit 1`,
                [parsedIdent.value]
              );
        const row = accRes.rows[0];
        if (!row || !(await verifyWebPassword(password, row.password_hash))) {
          recordLocalWebLoginFailure(rateKey);
          return sendJson({ ok: false, error: 'invalid_credentials' }, 401);
        }
        if (row.is_banned) {
          return sendJson(
            { error: 'account_banned', reason: row.cheat_reason || 'integrity_violation' },
            403
          );
        }
        const uid = Number(row.user_id);
        await Promise.all([
          db.query(`update web_accounts set last_login_at = now() where user_id = $1`, [uid]),
          touchPlayerPresence(uid),
        ]);
        const nicknameChanges = Math.max(0, Math.min(1, Math.trunc(Number(row.nickname_changes) || 0)));

        const settledLogin = await settleOfflineSpotLimitOrdersForUser(
          withTransaction,
          uid,
          sharedServerMarket,
          MARKET_SECRET,
          Date.now()
        ).catch(() => null);
        const playerSave = settledLogin?.save
          ? settledLogin.save
          : await db
              .query<{ state: unknown; coins: unknown; updated_at: string }>(
                `select state, coins, updated_at from saves where user_id = $1`,
                [uid]
              )
              .then((saveRes) => {
                const saveRow = saveRes.rows[0] ?? null;
                return saveRow &&
                  saveRow.state &&
                  typeof saveRow.state === 'object' &&
                  !Array.isArray(saveRow.state)
                  ? {
                      state: saveRow.state,
                      coins: Array.isArray(saveRow.coins) ? saveRow.coins : [],
                      updated_at: saveRow.updated_at,
                    }
                  : null;
              });

        return sendJson({
          ok: true,
          token: signToken(uid),
          user: { id: uid, username: '', displayName: row.display_name, email: row.email },
          ...(row.referral_code ? { referralCode: row.referral_code } : {}),
          nicknameChanges,
          nicknameChangesLeft: Math.max(0, 1 - nicknameChanges),
          isNewAccount: false,
          isAdmin: isAdminUser(uid),
          mode: DEV_MODE ? 'dev' : 'prod',
          save: playerSave,
          ...(settledLogin && settledLogin.filledCount > 0
            ? { offlineLimitFills: settledLogin.filledOrders }
            : {}),
          ...(settledLogin?.futuresClose ? { offlineFuturesClose: settledLogin.futuresClose } : {}),
        });
      }

      // --- sync -------------------------------------------------------------
      // Сохраняет агрегаты (для лидерборда) и полный снимок состояния игрока.
      if (path === '/api/sync' && req.method === 'POST') {
        const uid = authUserId(req);
        if (!uid) return sendJson({ error: 'unauthorized' }, 401);

        const body = await readJson(req, 256_000);
        if (!body || !body.state || typeof body.state !== 'object' || Array.isArray(body.state)) {
          return sendJson({ error: 'invalid_snapshot' }, 400);
        }

        const coins = Array.isArray(body.coins) ? body.coins.slice(0, 20) : [];
        const snapshotState = body.state as Record<string, unknown>;

        const [playerRes, existingSaveRes, invitedRefsRes, myRefBindRes] = await Promise.all([
          db.query<{
            is_banned: boolean;
            cheat_strikes: number;
            cheat_reason: string | null;
            syndicate_tag: string | null;
            referral_code: string | null;
          }>(
            `select is_banned, cheat_strikes, cheat_reason, syndicate_tag, referral_code
             from players where user_id = $1`,
            [uid]
          ),
          db.query<{
            state: Record<string, unknown> | null;
            coins: unknown[] | null;
            updated_at: string | null;
          }>(`select state, coins, updated_at from saves where user_id = $1`, [uid]),
          db.query<{
            invitee_user_id: string | number;
            qualified: boolean;
            inviter_reward_claimed: boolean;
          }>(
            `select invitee_user_id, qualified, inviter_reward_claimed
             from referrals where inviter_user_id = $1`,
            [uid]
          ),
          db.query<{ referral_code: string | null }>(
            `select referral_code from referrals where invitee_user_id = $1`,
            [uid]
          ),
        ]);

        const playerRow = playerRes.rows[0];
        if (playerRow?.is_banned) {
          return sendJson(
            {
              ok: false,
              error: 'account_banned',
              reason: playerRow.cheat_reason || 'integrity_violation',
            },
            403
          );
        }

        const existingSave = existingSaveRes.rows[0] ?? null;
        const existingState =
          existingSave?.state && typeof existingSave.state === 'object' ? existingSave.state : null;
        const existingAdminRev = Math.floor(Number(existingState?.adminRevision) || 0);
        const clientAdminRev = Math.floor(Number(snapshotState.adminRevision) || 0);
        if (existingAdminRev > clientAdminRev) {
          await touchPlayerPresence(uid);
          return sendJson({
            ok: true,
            authoritative: false,
            skippedStale: true,
            serverState: existingState,
            serverCoins: Array.isArray(existingSave?.coins) ? existingSave.coins : [],
          });
        }

        const existingDonate =
          existingState?.donate && typeof existingState.donate === 'object'
            ? (existingState.donate as Record<string, unknown>)
            : null;
        const serverChargeIds = Array.isArray(existingDonate?.claimedChargeIds)
          ? existingDonate.claimedChargeIds.filter((x): x is string => typeof x === 'string')
          : [];
        const clientDonate =
          snapshotState.donate && typeof snapshotState.donate === 'object'
            ? (snapshotState.donate as Record<string, unknown>)
            : null;
        const clientChargeSet = new Set(
          Array.isArray(clientDonate?.claimedChargeIds)
            ? clientDonate.claimedChargeIds.filter((x): x is string => typeof x === 'string')
            : []
        );
        if (serverChargeIds.some((cid) => !clientChargeSet.has(cid))) {
          await touchPlayerPresence(uid);
          return sendJson({
            ok: true,
            authoritative: false,
            skippedStale: true,
            serverState: existingState,
            serverCoins: Array.isArray(existingSave?.coins) ? existingSave.coins : [],
          });
        }

        // Guard against stale saves from another device or stale background session
        if (existingState) {
          const existingSaveSeq = Math.max(0, Math.floor(Number(existingState.saveSeq) || 0));
          const incomingSaveSeq = Math.max(0, Math.floor(Number(snapshotState.saveSeq) || 0));
          if (existingSaveSeq > incomingSaveSeq && existingSaveSeq > 0) {
            await touchPlayerPresence(uid);
            return sendJson({
              ok: true,
              authoritative: false,
              skippedStale: true,
              serverState: existingState,
              serverCoins: Array.isArray(existingSave?.coins) ? existingSave.coins : [],
            });
          }

          // Guard against an untouched fresh Day-1 client accidentally overwriting a real cloud save
          const existingStats =
            existingState.stats && typeof existingState.stats === 'object'
              ? (existingState.stats as Record<string, unknown>)
              : {};
          const existingHasProgress =
            Number(existingState.day || 1) >= 2 ||
            Number(existingStats.tradesCount || 0) >= 2 ||
            Number(existingStats.p2pDealsCount || 0) >= 1 ||
            Number(existingStats.jobsDone || 0) >= 1 ||
            (Array.isArray(existingState.seasonPassClaimedFree) && existingState.seasonPassClaimedFree.length > 0) ||
            Number(existingState.balance || 0) > 150 ||
            Boolean(existingState.tutorialDone);
          const incomingStats =
            snapshotState.stats && typeof snapshotState.stats === 'object'
              ? (snapshotState.stats as Record<string, unknown>)
              : {};
          const incomingIsUntouchedDay1 =
            Number(snapshotState.day || 1) <= 1 &&
            Number(incomingStats.tradesCount || 0) === 0 &&
            Number(incomingStats.jobsDone || 0) === 0 &&
            !snapshotState.tutorialDone &&
            Number(snapshotState.balance || 0) <= 150;
          if (existingHasProgress && incomingIsUntouchedDay1) {
            await touchPlayerPresence(uid);
            return sendJson({
              ok: true,
              authoritative: false,
              skippedStale: true,
              serverState: existingState,
              serverCoins: Array.isArray(existingSave?.coins) ? existingSave.coins : [],
            });
          }
        }

        const nowMs = Date.now();
        const existingUpdatedAtMs = existingSave?.updated_at ? Date.parse(existingSave.updated_at) || nowMs : nowMs;
        const isInClan = Boolean(
          typeof playerRow?.syndicate_tag === 'string' && playerRow.syndicate_tag.trim().length > 0
        );
        const lookbackSec = existingSave
          ? Math.max(180, Math.min(1800, Math.ceil((nowMs - existingUpdatedAtMs) / 1000) + 120))
          : 180;
        const authoritativeMarket = sharedServerMarket.getVerificationContext(nowMs, MARKET_SECRET, lookbackSec);

        const serverReferralData = {
          inviteeIds: invitedRefsRes.rows.map((r) => `tg_${r.invitee_user_id}`),
          qualifiedInviteeIds: invitedRefsRes.rows
            .filter((r) => Boolean(r.qualified))
            .map((r) => `tg_${r.invitee_user_id}`),
          claimedInviteeIds: invitedRefsRes.rows
            .filter((r) => Boolean(r.inviter_reward_claimed))
            .map((r) => `tg_${r.invitee_user_id}`),
          boundReferralCode: myRefBindRes.rows[0]?.referral_code ?? null,
        };

        const verified = sanitizeAndVerifySync({
          existingState,
          existingCoins: Array.isArray(existingSave?.coins) ? existingSave.coins : null,
          existingUpdatedAtMs,
          incomingState: snapshotState,
          incomingCoins: coins,
          isInClan,
          serverReferralCode: playerRow?.referral_code ?? null,
          serverReferralData,
          nowMs,
          isAdmin: isAdminUser(uid),
          authoritativeMarket,
        });

        if (!verified.ok && !isAdminUser(uid)) {
          const nextStrikes = (Number(playerRow?.cheat_strikes) || 0) + 1;
          const nowBanned = nextStrikes >= ANTI_CHEAT_BAN_THRESHOLD;
          await db.query(
            `update players
             set cheat_strikes = $2,
                 cheat_reason = $3,
                 score_verified = false,
                 is_banned = $4,
                 updated_at = now()
             where user_id = $1`,
            [uid, nextStrikes, verified.reason || 'integrity_violation', nowBanned]
          );
          return sendJson(
            {
              ok: false,
              error: 'integrity_violation',
              reason: verified.reason || 'integrity_violation',
              banned: nowBanned,
              strikes: nextStrikes,
              serverState: existingState,
              serverCoins: Array.isArray(existingSave?.coins) ? existingSave.coins : null,
            },
            422
          );
        }

        const tgNotifParam =
          typeof snapshotState.tgNotificationsEnabled === 'boolean'
            ? snapshotState.tgNotificationsEnabled
            : null;
        await withTransaction(async (tx) => {
          await tx.query(
            `insert into saves (user_id, state, coins, updated_at)
             values ($1, $2::jsonb, $3::jsonb, now())
             on conflict (user_id) do update set
               state = excluded.state, coins = excluded.coins, updated_at = now()`,
            [uid, JSON.stringify(verified.verifiedState), JSON.stringify(verified.verifiedCoins)]
          );

          await tx.query(
            `update players
             set lang = $2,
                 balance = $3,
                 net_worth = $4,
                 season_points = $5,
                 season_number = $6,
                 league_id = $7,
                 syndicate_tag = $8,
                 avatar = coalesce($9, avatar),
                 score_verified = true,
                 first_trades_count = greatest(first_trades_count, $10),
                 tg_notifications_enabled = coalesce($11, tg_notifications_enabled),
                 name_style_id = $12,
                 last_verified_at = now(),
                 updated_at = now()
             where user_id = $1`,
            [
              uid,
              verified.lang,
              verified.balance,
              verified.netWorth,
              verified.seasonPoints,
              verified.seasonNumber,
              verified.leagueId,
              verified.syndicateTag || null,
              verified.avatar,
              Math.max(0, Math.trunc(Number(verified.tradesCount) || 0)),
              tgNotifParam,
              resolveVerifiedNameStyleId(verified.verifiedState as Record<string, unknown>),
            ]
          );

          if (verified.newlyClaimedInviteeUserIds.length > 0) {
            await tx.query(
              `update referrals
               set inviter_reward_claimed = true
               where inviter_user_id = $1
                 and invitee_user_id = any($2::bigint[])
                 and qualified = true`,
              [uid, verified.newlyClaimedInviteeUserIds]
            );
          }

          if (
            verified.day >= 2 &&
            Math.trunc(Number(verified.tradesCount) || 0) >= 3 &&
            verified.grossAssets >= 150
          ) {
            await tx.query(
              `update referrals
               set qualified = true, qualified_at = coalesce(qualified_at, now())
               where invitee_user_id = $1 and qualified = false`,
              [uid]
            );
          }

          // Persist legitimate profitable-trade Clan XP & weekly clan contract progress onto the clan row
          if (verified.syndicateTag && existingState && typeof existingState === 'object') {
            const prevClanXp = Math.max(0, Math.round(Number((existingState as Record<string, unknown>).clanXp) || 0));
            const nextClanXp = Math.max(0, Math.round(Number(verified.verifiedState.clanXp) || 0));
            const prevContrib = Math.max(0, Number((existingState as Record<string, unknown>).clanContribTotal) || 0);
            const nextContrib = Math.max(0, Number(verified.verifiedState.clanContribTotal) || 0);
            const prevStatsRec = ((existingState as Record<string, unknown>).stats || {}) as Record<string, unknown>;
            const nextStatsRec = (verified.verifiedState.stats || {}) as Record<string, unknown>;
            const prevTrades = Math.max(0, Math.trunc(Number(prevStatsRec.tradesCount) || 0));
            const nextTrades = Math.max(0, Math.trunc(Number(verified.tradesCount) || 0));
            const tradesGain = Math.max(0, Math.min(40, nextTrades - prevTrades));
            const prevMiniWins =
              Math.max(0, Math.trunc(Number(prevStatsRec.mafiaWins) || 0)) +
              Math.max(0, Math.trunc(Number(prevStatsRec.battleshipWins) || 0)) +
              Math.max(0, Math.trunc(Number(prevStatsRec.raceWins) || 0));
            const nextMiniWins =
              Math.max(0, Math.trunc(Number(nextStatsRec.mafiaWins) || 0)) +
              Math.max(0, Math.trunc(Number(nextStatsRec.battleshipWins) || 0)) +
              Math.max(0, Math.trunc(Number(nextStatsRec.raceWins) || 0));
            const miniWinsGain = Math.max(0, Math.min(10, nextMiniWins - prevMiniWins));

            const tradeXpDelta =
              tradesGain > 0 && nextContrib <= prevContrib && nextClanXp > prevClanXp
                ? Math.min(80, nextClanXp - prevClanXp)
                : 0;

            if (tradeXpDelta > 0 || tradesGain > 0 || miniWinsGain > 0) {
              const clanWcRes = await tx.query<{ weekly_contracts: unknown }>(
                `select weekly_contracts from clans where tag = $1`,
                [verified.syndicateTag]
              );
              if (clanWcRes.rows[0]) {
                const curWeekKey = getServerIsoWeekKey();
                const wc = normalizeClanWeeklyContracts(clanWcRes.rows[0].weekly_contracts, curWeekKey);
                wc.trades += tradesGain;
                wc.minigames += miniWinsGain;
                await tx.query(
                  `update clans
                   set clan_xp = clan_xp + $2,
                       weekly_contracts = $3::jsonb
                   where tag = $1`,
                  [verified.syndicateTag, tradeXpDelta, JSON.stringify(wc)]
                );
              }
            }
          }
        });

        return sendJson({ ok: true, authoritative: true });
      }

      if (path === '/api/profile/nickname' && req.method === 'POST') {
        const uid = authUserId(req);
        if (!uid) return sendJson({ ok: false, error: 'unauthorized' }, 401);
        const body = await readJson(req, 2_000);
        const validated = validateAndNormalizeAccountNickname(body?.nickname);
        if (!validated.ok) {
          return sendJson({ ok: false, error: validated.error }, 400);
        }

        const curRes = await db.query<{
          display_name: string | null;
          nickname_changes: number | null;
          is_banned: boolean;
          cheat_reason: string | null;
        }>(
          `select display_name, nickname_changes, is_banned, cheat_reason from players where user_id = $1`,
          [uid]
        );
        const cur = curRes.rows[0];
        if (!cur) return sendJson({ ok: false, error: 'player_not_found' }, 404);
        if (cur.is_banned) {
          return sendJson(
            { ok: false, error: 'account_banned', reason: cur.cheat_reason || 'integrity_violation' },
            403
          );
        }
        if (Math.trunc(Number(cur.nickname_changes) || 0) >= 1) {
          return sendJson(
            { ok: false, error: 'nickname_limit_reached', nicknameChanges: 1, nicknameChangesLeft: 0 },
            409
          );
        }
        if (String(cur.display_name || '').trim() === validated.nickname) {
          return sendJson({ ok: false, error: 'same_nickname' }, 400);
        }

        const takenNickRes = await db.query<{ user_id: string }>(
          `select user_id from players where lower(trim(display_name)) = lower(trim($1)) and user_id <> $2 limit 1`,
          [validated.nickname, uid]
        );
        if (takenNickRes.rows.length > 0) {
          return sendJson({ ok: false, error: 'nickname_taken' }, 409);
        }

        const updRes = await db.query<{ display_name: string; nickname_changes: number }>(
          `update players
           set display_name = $2,
               nickname_changes = 1,
               nickname_changed_at = now(),
               updated_at = now()
           where user_id = $1 and nickname_changes = 0
           returning display_name, nickname_changes`,
          [uid, validated.nickname]
        );
        const updated = updRes.rows[0];
        if (!updated) {
          return sendJson(
            { ok: false, error: 'nickname_limit_reached', nicknameChanges: 1, nicknameChangesLeft: 0 },
            409
          );
        }
        await db.query(`update clans set founder_name = $2 where founder_user_id = $1`, [
          uid,
          updated.display_name,
        ]);

        return sendJson({
          ok: true,
          displayName: updated.display_name,
          nicknameChanges: 1,
          nicknameChangesLeft: 0,
        });
      }

      if (path === '/api/settings/notifications' && req.method === 'POST') {
        const uid = authUserId(req);
        if (!uid) return sendJson({ error: 'unauthorized' }, 401);
        const body = await readJson(req, 1_000);
        const enabled = body?.enabled !== false;
        await db.query(
          `update players set tg_notifications_enabled = $2, updated_at = now() where user_id = $1`,
          [uid, enabled]
        );
        return sendJson({ ok: true, enabled });
      }

      if (path === '/api/notify/event' && req.method === 'POST') {
        const uid = authUserId(req);
        if (!uid) return sendJson({ error: 'unauthorized' }, 401);
        const body = await readJson(req, 2_000);
        if (!body || typeof body !== 'object') {
          return sendJson({ ok: false, error: 'invalid_payload' }, 400);
        }
        const rawType = typeof body.eventType === 'string' ? body.eventType.trim() : '';
        const allowedTypes = new Set(['limit_filled', 'futures_closed', 'side_job_done', 'weekend_sprint']);
        if (!allowedTypes.has(rawType)) {
          return sendJson({ ok: false, error: 'unsupported_event' }, 400);
        }

        const nowMs = Date.now();
        const cooldownMs = rawType === 'weekend_sprint' ? 12 * 3_600_000 : 3 * 60_000;
        const rateKey = `${uid}:${rawType}`;
        const lastSentAt = notifyEventCooldowns.get(rateKey) || 0;
        if (nowMs - lastSentAt < cooldownMs) {
          return sendJson({ ok: true, throttled: true });
        }
        if (notifyEventCooldowns.size > 5_000) {
          const cutoff = nowMs - 12 * 3_600_000;
          for (const [k, ts] of notifyEventCooldowns.entries()) {
            if (ts < cutoff) notifyEventCooldowns.delete(k);
          }
        }
        notifyEventCooldowns.set(rateKey, nowMs);

        const rawCoin = typeof body.coinId === 'string' ? body.coinId.trim().toUpperCase() : '';
        const coin = /^[A-Z0-9]{2,6}$/.test(rawCoin) ? rawCoin : 'CRYPTO';
        const rawSide = typeof body.side === 'string' ? body.side.trim().toLowerCase() : '';
        const side = rawSide === 'buy' || rawSide === 'sell' || rawSide === 'long' || rawSide === 'short' ? rawSide : '';
        const rawReason = typeof body.reason === 'string' ? body.reason.trim().toLowerCase() : '';
        const reason = rawReason === 'tp' || rawReason === 'sl' || rawReason === 'liq' ? rawReason : '';
        const rawPnl = typeof body.pnlUsd === 'number' && Number.isFinite(body.pnlUsd)
          ? Math.max(-1_000_000, Math.min(1_000_000, Math.round(body.pnlUsd * 100) / 100))
          : null;
        const pnlStr = rawPnl !== null ? `${rawPnl >= 0 ? '+' : '-'}$${Math.abs(rawPnl).toLocaleString('en-US', { maximumFractionDigits: 2 })}` : '';

        let text = '';
        let title = 'CryptoHobo';
        let category = 'trade';
        if (rawType === 'limit_filled') {
          const sideLabel = side === 'sell' ? 'ПРОДАЖА' : 'ПОКУПКА';
          title = `📌 Лимитник исполнен (${coin})`;
          text = `📌 Лимитный ордер ${sideLabel} по ${coin} сработал в CryptoHobo! Зайди на биржу проверить позицию.`;
          category = 'trade';
        } else if (rawType === 'futures_closed') {
          const dirLabel = side === 'short' ? 'SHORT' : 'LONG';
          const reasonLabel = reason === 'tp' ? 'Take-Profit 🎯' : reason === 'sl' ? 'Stop-Loss 🛡️' : 'Ликвидация 💀';
          title = `⚡ Фьючерс закрыт (${coin})`;
          text = `⚡ Фьючерс ${dirLabel} ${coin} закрыт (${reasonLabel})${pnlStr ? `: ${pnlStr}` : ''}.`;
          category = 'trade';
        } else if (rawType === 'side_job_done') {
          title = '💼 Подработка завершена';
          text = `💼 Твоя подработка в CryptoHobo завершена${pnlStr ? ` (${pnlStr})` : ''}! Зайди забрать награду и запустить новую.`;
          category = 'work';
        } else {
          title = '🏁 Спринт выходных открыт!';
          text = '🏁 Стартовал Спринт выходных в CryptoHobo! Торгуй и играй в мини-игры за x1.35 бонус и награды уик-энда.';
          category = 'season';
        }

        void notifyPlayerViaTelegramBot(BOT_TOKEN, uid, text, { category, title });
        return sendJson({ ok: true, sent: true });
      }

      if (path === '/api/minigames/summary' && req.method === 'GET') {
        const uid = authUserId(req);
        if (!uid) return sendJson({ error: 'unauthorized' }, 401);
        const [mRes, bRes] = await Promise.all([
          db.query<{ cnt: string }>(
            `select count(*)::text as cnt from mafia_rooms
             where is_public = true and status = 'lobby' and updated_at >= now() - interval '3 hours'`
          ),
          db.query<{ cnt: string }>(
            `select count(*)::text as cnt from battleship_rooms
             where is_public = true and status = 'waiting' and updated_at >= now() - interval '3 hours'`
          ),
        ]);
        const waitingMafia = Math.max(0, Number(mRes.rows[0]?.cnt) || 0);
        const waitingBattleship = Math.max(0, Number(bRes.rows[0]?.cnt) || 0);
        return sendJson({
          ok: true,
          waitingMafia,
          waitingBattleship,
          totalWaiting: waitingMafia + waitingBattleship,
        });
      }

      if (path === '/api/presence/ping' && req.method === 'POST') {
        const uid = authUserId(req);
        if (!uid) return sendJson({ error: 'unauthorized' }, 401);
        const res = await db.query<{ is_banned: boolean; cheat_reason: string | null }>(
          `select is_banned, cheat_reason from players where user_id = $1`,
          [uid]
        );
        const row = res.rows[0];
        if (row?.is_banned) {
          return sendJson(
            { ok: false, error: 'account_banned', reason: row.cheat_reason || 'integrity_violation' },
            403
          );
        }
        await db.query(`update players set updated_at = now() where user_id = $1`, [uid]);
        return sendJson({ ok: true, serverNow: new Date().toISOString() });
      }

      if (path === '/api/state' && req.method === 'GET') {
        const uid = authUserId(req);
        if (!uid) return sendJson({ error: 'unauthorized' }, 401);
        const nowMs = Date.now();
        const [settled] = await Promise.all([
          settleOfflineSpotLimitOrdersForUser(
            withTransaction,
            uid,
            sharedServerMarket,
            MARKET_SECRET,
            nowMs
          ).catch(() => null),
          touchPlayerPresence(uid),
        ]);
        const save = settled?.save
          ? settled.save
          : await db
              .query<{ state: unknown; coins: unknown; updated_at: string }>(
                `select state, coins, updated_at from saves where user_id = $1`,
                [uid]
              )
              .then((res) => res.rows[0] ?? null);
        const market = sharedServerMarket.getSnapshot(nowMs, MARKET_SECRET, null);
        return sendJson({
          save: save
            ? {
                state: save.state,
                coins: market.mode === 'full' ? market.coins : Array.isArray(save.coins) ? save.coins : [],
                updated_at: save.updated_at,
              }
            : null,
          market,
          ...(settled && settled.filledCount > 0 ? { offlineLimitFills: settled.filledOrders } : {}),
          ...(settled?.futuresClose ? { offlineFuturesClose: settled.futuresClose } : {}),
        });
      }

      // --- leaderboard ------------------------------------------------------
      if (path === '/api/leaderboard' && req.method === 'GET') {
        const rawLimit = Number(url.searchParams.get('limit') || 100);
        const rawSeason = Number(url.searchParams.get('season') || 1);
        const scope = url.searchParams.get('scope') === 'all' ? 'all' : 'season';
        const limit = Math.min(500, Math.max(1, Number.isFinite(rawLimit) ? Math.trunc(rawLimit) : 100));
        const seasonNumber = Math.max(1, Number.isFinite(rawSeason) ? Math.trunc(rawSeason) : 1);
        const uid = authUserId(req);

        const [rowsRes, countRes] = await Promise.all([
          scope === 'all'
            ? db.query<{
                user_id: string;
                display_name: string;
                avatar: string | null;
                name_style_id: string | null;
                season_points: number;
                net_worth: number;
                league_id: string | null;
                syndicate_tag: string | null;
                updated_at: string;
              }>(
                `select user_id, display_name, avatar, name_style_id, season_points, net_worth, league_id, syndicate_tag, updated_at
                 from players
                 where score_verified = true and is_banned = false
                 order by net_worth desc, season_points desc, updated_at desc
                 limit $1`,
                [limit]
              )
            : db.query<{
                user_id: string;
                display_name: string;
                avatar: string | null;
                name_style_id: string | null;
                season_points: number;
                net_worth: number;
                league_id: string | null;
                syndicate_tag: string | null;
                updated_at: string;
              }>(
                `select user_id, display_name, avatar, name_style_id, season_points, net_worth, league_id, syndicate_tag, updated_at
                 from players
                 where season_number = $1 and score_verified = true and is_banned = false
                 order by season_points desc, net_worth desc, updated_at desc
                 limit $2`,
                [seasonNumber, limit]
              ),
          scope === 'all'
            ? db.query<{ cnt: string }>(
                `select count(*)::text as cnt
                 from players
                 where score_verified = true and is_banned = false`
              )
            : db.query<{ cnt: string }>(
                `select count(*)::text as cnt
                 from players
                 where season_number = $1 and score_verified = true and is_banned = false`,
                [seasonNumber]
              ),
        ]);

        const nowMs = Date.now();
        const mapRow = (r: {
          user_id: string;
          display_name: string;
          avatar: string | null;
          name_style_id?: string | null;
          season_points: number;
          net_worth: number;
          league_id: string | null;
          syndicate_tag: string | null;
          updated_at: string;
        }) => {
          return {
            id: String(r.user_id),
            nick: r.display_name,
            avatar: r.avatar || '👤',
            nameStyleId:
              r.name_style_id && ALLOWED_NAME_STYLE_SET.has(r.name_style_id)
                ? r.name_style_id
                : 'name_default',
            tag: r.syndicate_tag || '',
            points: Number(r.season_points) || 0,
            netWorth: Number(r.net_worth) || 0,
            leagueId: r.league_id,
            isPlayer: uid != null && String(r.user_id) === String(uid),
            isOnline: isWithinOnlineWindow(r.updated_at, nowMs),
            lastSeenAt: r.updated_at || null,
          };
        };

        const mappedRows = rowsRes.rows.map(mapRow);
        const idxInRows = mappedRows.findIndex((r) => r.isPlayer);
        let myRank: number | null = idxInRows >= 0 ? idxInRows + 1 : null;
        let myEntry: ReturnType<typeof mapRow> | null = idxInRows >= 0 ? mappedRows[idxInRows] : null;

        if (myRank === null && uid != null) {
          const meRes = await db.query<{
            user_id: string;
            display_name: string;
            avatar: string | null;
            name_style_id: string | null;
            season_points: number;
            net_worth: number;
            league_id: string | null;
            syndicate_tag: string | null;
            updated_at: string;
            season_number: number;
            is_banned: boolean;
            score_verified: boolean;
          }>(
            `select user_id, display_name, avatar, name_style_id, season_points, net_worth, league_id, syndicate_tag, updated_at,
                    season_number, is_banned, score_verified
             from players where user_id = $1`,
            [uid]
          );
          const meRow = meRes.rows[0];
          if (
            meRow &&
            !meRow.is_banned &&
            meRow.score_verified &&
            (scope === 'all' || Number(meRow.season_number) === seasonNumber)
          ) {
            const aheadRes =
              scope === 'all'
                ? await db.query<{ cnt: string }>(
                    `select count(*)::text as cnt
                     from players
                     where score_verified = true and is_banned = false
                       and (
                         net_worth > $1
                         or (net_worth = $1 and season_points > $2)
                       )`,
                    [Number(meRow.net_worth) || 0, Number(meRow.season_points) || 0]
                  )
                : await db.query<{ cnt: string }>(
                    `select count(*)::text as cnt
                     from players
                     where season_number = $1 and score_verified = true and is_banned = false
                       and (
                         season_points > $2
                         or (season_points = $2 and net_worth > $3)
                       )`,
                    [seasonNumber, Number(meRow.season_points) || 0, Number(meRow.net_worth) || 0]
                  );
            myRank = Math.max(mappedRows.length + 1, (Number(aheadRes.rows[0]?.cnt) || 0) + 1);
            myEntry = mapRow(meRow);
          }
        }

        const totalPlayers = Math.max(mappedRows.length, Number(countRes.rows[0]?.cnt) || mappedRows.length);
        return sendJson({
          season: seasonNumber,
          scope,
          totalPlayers,
          rows: mappedRows,
          myRank,
          myEntry,
        });
      }

      if (path === '/api/copy-traders' && req.method === 'GET') {
        const rawLimit = Number(url.searchParams.get('limit') || 12);
        const rawSeason = Number(url.searchParams.get('season') || 1);
        const limit = Math.min(25, Math.max(1, Number.isFinite(rawLimit) ? Math.trunc(rawLimit) : 12));
        const seasonNumber = Math.max(1, Number.isFinite(rawSeason) ? Math.trunc(rawSeason) : 1);
        const uid = authUserId(req);

        const rows = await db.query<{
          user_id: string;
          display_name: string;
          avatar: string | null;
          net_worth: number;
          season_points: number;
          syndicate_tag: string | null;
          updated_at: string;
          state: Record<string, unknown> | null;
        }>(
          `select p.user_id, p.display_name, p.avatar, p.net_worth, p.season_points, p.syndicate_tag, p.updated_at, s.state
           from players p
           left join saves s on s.user_id = p.user_id
           where p.season_number = $1 and p.score_verified = true and p.is_banned = false
           order by p.season_points desc, p.updated_at asc
           limit $2`,
          [seasonNumber, limit + 5]
        );

        const nowMs = Date.now();
        const traders: Record<string, unknown>[] = [];
        for (let i = 0; i < rows.rows.length; i++) {
          const r = rows.rows[i];
          const rank = i + 1;
          if (uid != null && String(r.user_id) === String(uid)) continue;
          const snap = r.state && typeof r.state === 'object' ? r.state : null;
          if (snap?.profileHidden) continue;

          const statsObj =
            snap?.stats && typeof snap.stats === 'object'
              ? (snap.stats as Record<string, unknown>)
              : {};
          const rawHistory = Array.isArray(snap?.tradeHistory) ? snap.tradeHistory : [];
          const futPos =
            snap?.futuresPos && typeof snap.futuresPos === 'object'
              ? (snap.futuresPos as Record<string, unknown>)
              : null;

          let maxLev = Number(futPos?.leverage) || 1;
          const coinSet: string[] = [];
          const realRecent: CopyTraderRecentTrade[] = [];
          let histWins = 0;
          let histClosed = 0;

          for (const item of rawHistory.slice(0, 16)) {
            if (!item || typeof item !== 'object') continue;
            const rec = item as Record<string, unknown>;
            const cid = typeof rec.coinId === 'string' ? rec.coinId : '';
            if (cid && !coinSet.includes(cid)) coinSet.push(cid);
            const lev = Math.max(1, Number(rec.leverage) || 1);
            if (lev > maxLev) maxLev = lev;
            const pnl = typeof rec.pnlUsd === 'number' && Number.isFinite(rec.pnlUsd) ? rec.pnlUsd : null;
            if (pnl !== null) {
              histClosed += 1;
              if (pnl > 0) histWins += 1;
              if (realRecent.length < 4 && cid) {
                const rawSide = String(rec.side || '').toUpperCase();
                const side: 'LONG' | 'SHORT' | 'SPOT' =
                  rawSide === 'LONG' || rawSide === 'SHORT' ? rawSide : 'SPOT';
                const pct = Math.max(-25, Math.min(35, Number(((pnl / Math.max(25, Number(r.net_worth) || 100)) * 100).toFixed(1))));
                realRecent.push({
                  coinId: cid as CoinId,
                  side,
                  leverage: lev,
                  returnPct: pct === 0 ? (pnl > 0 ? 1.2 : -1.2) : pct,
                });
              }
            }
          }

          const futOpened = Math.max(0, Number(statsObj.futuresOpened) || 0);
          const style: CopyTraderStyle =
            maxLev >= 15 ? 'degen' : maxLev >= 5 || futOpened >= 2 || futPos ? 'momentum' : 'steady';
          const styleParams = getCopyStyleParams(style);
          const favCoins = normalizeFavCoins(coinSet, String(r.user_id));
          const preview = getTraderPreviewTrades(String(r.user_id), style, favCoins, nowMs, 4);
          const recentTrades = realRecent.length >= 2 ? realRecent : preview;
          const winRatePct =
            histClosed >= 3
              ? Math.round((histWins / histClosed) * 100)
              : Math.round(styleParams.winProb * 100);

          traders.push({
            id: String(r.user_id),
            rank,
            nick: r.display_name || 'CryptoBum',
            avatar: r.avatar || '👤',
            tag: r.syndicate_tag || '',
            cosmeticId:
              typeof snap?.equippedCosmeticId === 'string'
                ? snap.equippedCosmeticId.slice(0, 32)
                : 'cos_default',
            isOnline: isWithinOnlineWindow(r.updated_at, nowMs),
            points: Number(r.season_points) || 0,
            netWorth: Math.max(0, Math.round(Number(r.net_worth || 0) * 100) / 100),
            tradesCount: Math.max(0, Math.trunc(Number(statsObj.tradesCount) || 0)),
            dailyPnl: Math.round(Number(snap?.dailyTournamentPnl || 0) * 100) / 100,
            winRatePct,
            style,
            profitShareRate: styleParams.profitShareRate,
            entryStress: styleParams.entryStress,
            favCoins,
            recentTrades,
          });
          if (traders.length >= limit) break;
        }

        return sendJson({ season: seasonNumber, traders });
      }

      // --- telegram stars & paddle usd catalog ------------------------------
      if (path === '/api/stars/catalog' && req.method === 'GET') {
        return sendJson({
          paymentsEnabled: Boolean(BOT_TOKEN && !DEV_MODE),
          paddleEnabled: Boolean(PADDLE_API_KEY && PADDLE_WEBHOOK_SECRET),
          paddleEnv: PADDLE_ENV,
          items: DONATE_CATALOG,
        });
      }

      // --- telegram stars invoice creation ----------------------------------
      if (path === '/api/stars/create-invoice' && req.method === 'POST') {
        const uid = authUserId(req);
        if (!uid) return sendJson({ error: 'unauthorized' }, 401);
        const banRes = await db.query<{ is_banned: boolean }>(
          `select is_banned from players where user_id = $1`,
          [uid]
        );
        if (banRes.rows[0]?.is_banned) return sendJson({ ok: false, error: 'account_banned' }, 403);

        const body = await readJson(req, 4_000);
        const skuId = typeof body?.skuId === 'string' ? body.skuId.trim() : '';
        const sku = getDonateSku(skuId);
        if (!sku) return sendJson({ ok: false, error: 'invalid_sku' }, 400);

        if (!BOT_TOKEN) {
          return sendJson({ ok: false, error: 'stars_not_configured' }, 503);
        }

        const payload = JSON.stringify({ skuId: sku.id, userId: uid });
        const tgRes = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/createInvoiceLink`, {
          method: 'POST',
          signal: AbortSignal.timeout(7_000),
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: sku.ruTitle,
            description: sku.ruDesc,
            payload,
            currency: 'XTR',
            prices: [{ label: sku.ruTitle, amount: getSkuTgStarsPrice(sku.stars) }],
          }),
        });
        const tgData = (await tgRes.json().catch(() => null)) as { ok?: boolean; result?: string } | null;
        if (!tgRes.ok || !tgData?.ok || typeof tgData.result !== 'string') {
          return sendJson({ ok: false, error: 'telegram_invoice_failed' }, 502);
        }

        return sendJson({ ok: true, invoiceUrl: tgData.result });
      }

      // --- telegram bot webhook (pre_checkout_query & successful_payment) ---
      if (path === '/api/telegram/webhook' && req.method === 'POST') {
        const providedSecret = req.headers.get('x-telegram-bot-api-secret-token') || '';
        if (!BOT_TOKEN || !WEBHOOK_SECRET || !secretMatches(providedSecret, WEBHOOK_SECRET)) {
          return sendJson({ error: 'forbidden' }, 403);
        }

        const update = await readJson(req, 64_000);
        if (!update) return sendJson({ error: 'invalid_update' }, 400);

        const preCheckout = update.pre_checkout_query as Record<string, unknown> | undefined;
        if (preCheckout && typeof preCheckout.id === 'string') {
          let valid = false;
          let errorMessage = 'Invalid order item or amount.';
          try {
            const meta = JSON.parse(String(preCheckout.invoice_payload || '{}')) as {
              skuId?: string;
              userId?: number;
            };
            const payerId = Number((preCheckout.from as Record<string, unknown> | undefined)?.id);
            const sku = typeof meta.skuId === 'string' ? getDonateSku(meta.skuId) : null;
            const userId = Number(meta.userId);
            const baseValid =
              Boolean(sku) &&
              preCheckout.currency === 'XTR' &&
              Number(preCheckout.total_amount) === (sku ? getSkuTgStarsPrice(sku.stars) : -1) &&
              Number.isSafeInteger(userId) &&
              userId > 0 &&
              payerId === userId;
            if (baseValid && sku) {
              const saveRes = await db.query<{ state: Partial<GameState>; coins: SavedCoin[] }>(
                `select state, coins from saves where user_id = $1`,
                [userId]
              );
              const existing = saveRes.rows[0];
              const hydrated = hydrateState(
                existing ? { state: existing.state, coins: existing.coins } : null
              );
              const dryRun = applyCommand(
                hydrated.state,
                {
                  type: 'applyVerifiedStarPurchase',
                  skuId: sku.id,
                  chargeId: `precheck_${preCheckout.id}`,
                  nowMs: Date.now(),
                },
                { coins: hydrated.coins }
              );
              if (dryRun.ok) {
                valid = true;
              } else {
                valid = false;
                errorMessage = dryRun.msg?.ru || 'Item already owned or daily limit reached.';
              }
            }
          } catch {
            valid = false;
          }
          await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/answerPreCheckoutQuery`, {
            method: 'POST',
            signal: AbortSignal.timeout(7_000),
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(
              valid
                ? { pre_checkout_query_id: preCheckout.id, ok: true }
                : {
                    pre_checkout_query_id: preCheckout.id,
                    ok: false,
                    error_message: errorMessage,
                  }
            ),
          });
          return sendJson({ ok: true });
        }

        const message = update.message as Record<string, unknown> | undefined;
        const msgText = typeof message?.text === 'string' ? message.text.trim() : '';
        if (msgText.startsWith('/start auth_')) {
          const rawCode = msgText.slice('/start auth_'.length).split(/\s+/)[0] || '';
          const fromUser = message?.from as Record<string, unknown> | undefined;
          const tgUid = Number(fromUser?.id);
          if (Number.isSafeInteger(tgUid) && tgUid > 0) {
            const first = typeof fromUser?.first_name === 'string' ? fromUser.first_name : '';
            const last = typeof fromUser?.last_name === 'string' ? fromUser.last_name : '';
            const uname = typeof fromUser?.username === 'string' ? fromUser.username : '';
            const dName = [first, last].filter(Boolean).join(' ').trim() || uname || 'CryptoBum';
            const approved = await approveTelegramAuthLinkFromWebhook({
              rawCode,
              tgUserId: tgUid,
              username: uname,
              displayName: dName,
            });
            const replyText = approved.ok
              ? '✅ Вход подтверждён! Возвращайся в приложение CryptoHobo — оно уже вошло в аккаунт.'
              : '⏳ Ссылка для входа устарела или уже использована. Запроси новую в приложении.';
            await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
              method: 'POST',
              signal: AbortSignal.timeout(6_000),
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ chat_id: tgUid, text: replyText }),
            }).catch(() => null);
          }
          return sendJson({ ok: true });
        }

        const payment = message?.successful_payment as Record<string, unknown> | undefined;
        if (payment && payment.currency === 'XTR') {
          const chargeId = String(payment.telegram_payment_charge_id || '').trim();
          let meta: { skuId?: string; userId?: number } = {};
          try {
            meta = JSON.parse(String(payment.invoice_payload || '{}')) as {
              skuId?: string;
              userId?: number;
            };
          } catch {
            return sendJson({ error: 'invalid_payload' }, 400);
          }
          const payerId = Number((message?.from as Record<string, unknown> | undefined)?.id);
          const sku = typeof meta.skuId === 'string' ? getDonateSku(meta.skuId) : null;
          const userId = Number(meta.userId);
          if (
            chargeId &&
            sku &&
            Number.isSafeInteger(userId) &&
            userId > 0 &&
            payerId === userId &&
            Number(payment.total_amount) === getSkuTgStarsPrice(sku.stars)
          ) {
            await withTransaction(async (tx) => {
              await tx.query(
                `insert into players (user_id) values ($1) on conflict (user_id) do nothing`,
                [userId]
              );
              const inserted = await tx.query<{ charge_id: string }>(
                `insert into star_purchases (charge_id, user_id, sku_id, stars_amount)
                 values ($1, $2, $3, $4)
                 on conflict (charge_id) do nothing
                 returning charge_id`,
                [chargeId, userId, sku.id, getSkuTgStarsPrice(sku.stars)]
              );
              if (inserted.rows.length === 0) return;
              const saveRes = await tx.query<{ state: Partial<GameState>; coins: SavedCoin[] }>(
                `select state, coins from saves where user_id = $1 for update`,
                [userId]
              );
              const existing = saveRes.rows[0];
              const hydrated = hydrateState(
                existing ? { state: existing.state, coins: existing.coins } : null
              );
              const applied = applyCommand(
                hydrated.state,
                {
                  type: 'applyVerifiedStarPurchase',
                  skuId: sku.id,
                  chargeId,
                  nowMs: Date.now(),
                },
                { coins: hydrated.coins }
              );
              if (!applied.ok) return;
              let syncedStarsBalance = Number(applied.state.donate?.starsBalance) || 0;
              if (sku.starsCredit && sku.starsCredit > 0) {
                const pUpd = await tx.query<{ stars_balance: number }>(
                  `update players
                   set stars_balance = coalesce(stars_balance, 0) + $2,
                       updated_at = now()
                   where user_id = $1
                   returning stars_balance`,
                  [userId, sku.starsCredit]
                );
                if (pUpd.rows[0]) {
                  syncedStarsBalance = Math.max(0, Math.floor(Number(pUpd.rows[0].stars_balance) || 0));
                }
              }
              const nextAdminRev = Math.max(0, Math.floor(Number(applied.state.adminRevision) || 0)) + 1;
              const nextSaveSeq = Math.max(0, Math.floor(Number(applied.state.saveSeq) || 0)) + 1;
              const nextWebhookState = {
                ...applied.state,
                adminRevision: nextAdminRev,
                saveSeq: nextSaveSeq,
                donate: {
                  ...applied.state.donate,
                  starsBalance: syncedStarsBalance,
                },
              };
              const coinsSnapshot = hydrated.coins.map((c) => ({
                id: c.id,
                price: c.price,
                prevPrice: c.prevPrice,
                history: c.history,
              }));
              await tx.query(
                `insert into saves (user_id, state, coins, updated_at)
                 values ($1, $2::jsonb, $3::jsonb, now())
                 on conflict (user_id) do update set
                   state = excluded.state, coins = excluded.coins, updated_at = now()`,
                [userId, JSON.stringify(nextWebhookState), JSON.stringify(coinsSnapshot)]
              );
            });
          }
        }

        return sendJson({ ok: true });
      }

      // --- paddle billing checkout creation ---------------------------------
      if (path === '/api/paddle/create-checkout' && req.method === 'POST') {
        const uid = authUserId(req);
        if (!uid) return sendJson({ error: 'unauthorized' }, 401);
        const banRes = await db.query<{ is_banned: boolean }>(
          `select is_banned from players where user_id = $1`,
          [uid]
        );
        if (banRes.rows[0]?.is_banned) return sendJson({ ok: false, error: 'account_banned' }, 403);
        if (!PADDLE_API_KEY || !PADDLE_WEBHOOK_SECRET) {
          return sendJson({ ok: false, error: 'paddle_not_configured' }, 503);
        }

        const body = await readJson(req, 4_000);
        const skuId = typeof body?.skuId === 'string' ? body.skuId.trim() : '';
        const sku = getDonateSku(skuId);
        if (!sku) return sendJson({ ok: false, error: 'invalid_sku' }, 400);

        const saveRes = await db.query<{ state: Partial<GameState>; coins: SavedCoin[] }>(
          `select state, coins from saves where user_id = $1`,
          [uid]
        );
        const existing = saveRes.rows[0];
        const hydrated = hydrateState(existing ? { state: existing.state, coins: existing.coins } : null);
        const dryRun = applyCommand(
          hydrated.state,
          {
            type: 'applyVerifiedStarPurchase',
            skuId: sku.id,
            chargeId: `paddle_check_${Date.now()}`,
            nowMs: Date.now(),
          },
          { coins: hydrated.coins }
        );
        if (!dryRun.ok) {
          return sendJson({ ok: false, error: dryRun.msg?.ru || 'sku_not_eligible' }, 400);
        }

        const apiBase =
          PADDLE_ENV === 'production' ? 'https://api.paddle.com' : 'https://sandbox-api.paddle.com';
        const priceMap = parsePaddlePriceMap(PADDLE_PRICE_MAP_RAW);
        const mappedPriceId = priceMap[sku.id];
        const itemPayload = mappedPriceId
          ? { quantity: 1, price_id: mappedPriceId }
          : {
              quantity: 1,
              price: {
                description: sku.enDesc || sku.ruDesc,
                name: sku.enTitle || sku.ruTitle,
                unit_price: {
                  amount: String(sku.usdCents),
                  currency_code: 'USD',
                },
                tax_mode: 'account_setting',
                product: {
                  name: `CryptoHobo: ${sku.enTitle || sku.ruTitle}`,
                  tax_category: 'standard',
                  description: sku.enDesc || sku.ruDesc,
                  type: 'custom',
                },
              },
            };

        const txPayload: Record<string, unknown> = {
          items: [itemPayload],
          collection_mode: 'automatic',
          custom_data: {
            userId: String(uid),
            skuId: sku.id,
            source: 'paddle',
          },
          ...(PADDLE_CHECKOUT_URL ? { checkout: { url: PADDLE_CHECKOUT_URL } } : {}),
        };

        const paddleRes = await fetch(`${apiBase}/transactions`, {
          method: 'POST',
          signal: AbortSignal.timeout(10_000),
          headers: {
            Authorization: `Bearer ${PADDLE_API_KEY}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(txPayload),
        });
        const paddleData = (await paddleRes.json().catch(() => null)) as {
          data?: { id?: string; checkout?: { url?: string | null } | null };
        } | null;
        if (!paddleRes.ok || !paddleData?.data?.id) {
          return sendJson({ ok: false, error: 'paddle_checkout_failed' }, 502);
        }

        return sendJson({
          ok: true,
          transactionId: String(paddleData.data.id),
          checkoutUrl:
            typeof paddleData.data.checkout?.url === 'string' ? paddleData.data.checkout.url : '',
          env: PADDLE_ENV,
          amountUsdCents: sku.usdCents,
        });
      }

      // --- paddle billing webhook (HMAC-SHA256 verified) --------------------
      if (path === '/api/paddle/webhook' && req.method === 'POST') {
        if (!PADDLE_WEBHOOK_SECRET) {
          return sendJson({ ok: false, error: 'paddle_not_configured' }, 503);
        }
        const declaredSize = Number(req.headers.get('content-length') || 0);
        if (declaredSize > 128_000) return sendJson({ error: 'payload_too_large' }, 413);
        const rawBody = await req.text();
        if (new TextEncoder().encode(rawBody).byteLength > 128_000) {
          return sendJson({ error: 'payload_too_large' }, 413);
        }
        const sigOk = await verifyPaddleWebhookSignature(
          req.headers.get('paddle-signature'),
          rawBody,
          PADDLE_WEBHOOK_SECRET
        );
        if (!sigOk) {
          return sendJson({ ok: false, error: 'invalid_paddle_signature' }, 403);
        }

        let eventBody: Record<string, unknown> | null = null;
        try {
          const parsed = JSON.parse(rawBody);
          eventBody =
            parsed && typeof parsed === 'object' && !Array.isArray(parsed)
              ? (parsed as Record<string, unknown>)
              : null;
        } catch {
          return sendJson({ ok: false, error: 'invalid_json' }, 400);
        }
        if (!eventBody) return sendJson({ ok: false, error: 'invalid_json' }, 400);

        const extracted = extractPaddleTransactionCredit(eventBody);
        if (extracted.kind === 'ignore') return sendJson({ ok: true, ignored: true });

        const sku = getDonateSku(extracted.skuId);
        if (!sku) return sendJson({ ok: true, ignored: true, reason: 'unknown_sku' });
        if (
          extracted.currency === 'USD' &&
          extracted.paidMinorUnits !== null &&
          extracted.paidMinorUnits < sku.usdCents
        ) {
          return sendJson({ ok: false, error: 'underpaid_transaction' }, 400);
        }

        const chargeId = `paddle_${extracted.transactionId}`;
        await withTransaction(async (tx) => {
          await tx.query(`insert into players (user_id) values ($1) on conflict (user_id) do nothing`, [
            extracted.userId,
          ]);
          const inserted = await tx.query<{ charge_id: string }>(
            `insert into star_purchases (charge_id, user_id, sku_id, stars_amount, provider, currency, amount_cents)
             values ($1, $2, $3, $4, 'paddle', $5, $6)
             on conflict (charge_id) do nothing
             returning charge_id`,
            [chargeId, extracted.userId, sku.id, sku.stars, extracted.currency.slice(0, 8), sku.usdCents]
          );
          if (inserted.rows.length === 0) return;
          const saveRes = await tx.query<{ state: Partial<GameState>; coins: SavedCoin[] }>(
            `select state, coins from saves where user_id = $1 for update`,
            [extracted.userId]
          );
          const existing = saveRes.rows[0];
          const hydrated = hydrateState(existing ? { state: existing.state, coins: existing.coins } : null);
          const applied = applyCommand(
            hydrated.state,
            {
              type: 'applyVerifiedStarPurchase',
              skuId: sku.id,
              chargeId,
              nowMs: Date.now(),
            },
            { coins: hydrated.coins }
          );
          if (!applied.ok) return;
          let syncedStarsBalance = Number(applied.state.donate?.starsBalance) || 0;
          if (sku.starsCredit && sku.starsCredit > 0) {
            const pUpd = await tx.query<{ stars_balance: number }>(
              `update players
               set stars_balance = coalesce(stars_balance, 0) + $2,
                   updated_at = now()
               where user_id = $1
               returning stars_balance`,
              [extracted.userId, sku.starsCredit]
            );
            if (pUpd.rows[0]) {
              syncedStarsBalance = Math.max(0, Math.floor(Number(pUpd.rows[0].stars_balance) || 0));
            }
          }
          const nextAdminRev = Math.max(0, Math.floor(Number(applied.state.adminRevision) || 0)) + 1;
          const nextSaveSeq = Math.max(0, Math.floor(Number(applied.state.saveSeq) || 0)) + 1;
          const nextWebhookState = {
            ...applied.state,
            adminRevision: nextAdminRev,
            saveSeq: nextSaveSeq,
            donate: {
              ...applied.state.donate,
              starsBalance: syncedStarsBalance,
            },
          };
          const coinsSnapshot = hydrated.coins.map((c) => ({
            id: c.id,
            price: c.price,
            prevPrice: c.prevPrice,
            history: c.history,
          }));
          await tx.query(
            `insert into saves (user_id, state, coins, updated_at)
             values ($1, $2::jsonb, $3::jsonb, now())
             on conflict (user_id) do update set
               state = excluded.state, coins = excluded.coins, updated_at = now()`,
            [extracted.userId, JSON.stringify(nextWebhookState), JSON.stringify(coinsSnapshot)]
          );
        });
        return sendJson({ ok: true });
      }

      // --- modular domain route handlers (social, clans, friends, admin/support, mafia, battleship) ---
      const routeCtx: ServerRouteContext = {
        req,
        path,
        url,
        sendJson,
        readJson,
        authUserId,
        isAdminUser,
        adminUserIds: ADMIN_USER_IDS,
        marketSecret: MARKET_SECRET,
        botToken: BOT_TOKEN,
        cronSecret: CRON_SECRET,
        supportEmailTo: SUPPORT_EMAIL_TO,
        supportEmailFrom: SUPPORT_EMAIL_FROM,
        resendApiKey: RESEND_API_KEY,
        supportWebhookUrl: SUPPORT_WEBHOOK_URL,
        supportWebhookSecret: SUPPORT_WEBHOOK_SECRET,
        runOfflineRetentionSweep,
        notifyAdminsError: notifyAdminsServerError,
      };
      for (const handler of [
        handleSocialRoutes,
        handleClanRoutes,
        handleFriendsRoutes,
        handleAdminSupportRoutes,
        handleMafiaRoutes,
        handleBattleshipRoutes,
      ]) {
        const res = await handler(routeCtx);
        if (res) return res;
      }

      return sendJson({ error: 'not_found' }, 404);
    } catch (err) {
      if (isClientAbortError(err, req)) {
        return sendJson({ error: 'client_aborted' }, 499);
      }
      console.error('[api] error', err);
      void notifyAdminsServerError(`${req.method} ${path}`, err);
      return sendJson({ error: 'internal_error' }, 500);
    }
  },
  websocket: realtimeWebsocketHandler,
});

attachRealtimeServer(server);
console.log(`[api] CryptoHobo backend on http://localhost:${server.port} (${DEV_MODE ? 'dev' : 'prod'} mode)`);

const maintenanceTimer = setInterval(() => {
  pruneWebLoginFailures(Date.now());
  void db
    .query(`delete from telegram_auth_links where expires_at < now() - interval '1 hour'`)
    .catch(() => {});
}, 10 * 60_000);
if (typeof maintenanceTimer.unref === 'function') {
  maintenanceTimer.unref();
}

let retentionTimer: ReturnType<typeof setInterval> | null = null;
let retentionBootTimer: ReturnType<typeof setTimeout> | null = null;
let offlineLimitBootTimer: ReturnType<typeof setTimeout> | null = null;
let offlineLimitTimer: ReturnType<typeof setInterval> | null = null;
if (!DEV_MODE) {
  retentionBootTimer = setTimeout(() => {
    void runOfflineRetentionSweep(Date.now()).catch((e) =>
      console.error('[retention] boot sweep error', e)
    );
  }, 2 * 60_000);
  if (typeof retentionBootTimer.unref === 'function') {
    retentionBootTimer.unref();
  }
  retentionTimer = setInterval(() => {
    void runOfflineRetentionSweep(Date.now()).catch((e) =>
      console.error('[retention] sweep error', e)
    );
  }, 30 * 60_000);
  if (typeof retentionTimer.unref === 'function') {
    retentionTimer.unref();
  }

  offlineLimitBootTimer = setTimeout(() => {
    void runOfflineLimitOrderSweep(
      db,
      withTransaction,
      sharedServerMarket,
      MARKET_SECRET,
      BOT_TOKEN,
      Date.now()
    ).catch((e) => console.error('[offline-limits] boot sweep error', e));
  }, 45_000);
  if (typeof offlineLimitBootTimer.unref === 'function') {
    offlineLimitBootTimer.unref();
  }
  offlineLimitTimer = setInterval(() => {
    void runOfflineLimitOrderSweep(
      db,
      withTransaction,
      sharedServerMarket,
      MARKET_SECRET,
      BOT_TOKEN,
      Date.now()
    ).catch((e) => console.error('[offline-limits] sweep error', e));
  }, 3 * 60_000);
  if (typeof offlineLimitTimer.unref === 'function') {
    offlineLimitTimer.unref();
  }
}

let shuttingDown = false;
async function gracefulShutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[api] ${signal} received, shutting down gracefully...`);
  clearInterval(maintenanceTimer);
  if (retentionBootTimer) clearTimeout(retentionBootTimer);
  if (retentionTimer) clearInterval(retentionTimer);
  if (offlineLimitBootTimer) clearTimeout(offlineLimitBootTimer);
  if (offlineLimitTimer) clearInterval(offlineLimitTimer);
  attachRealtimeServer(null);
  try {
    server.stop(false);
  } catch {
    // ignore stop errors
  }
  await closeDb();
  process.exit(0);
}

process.on('SIGINT', () => {
  void gracefulShutdown('SIGINT');
});
process.on('SIGTERM', () => {
  void gracefulShutdown('SIGTERM');
});
