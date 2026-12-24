import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { closeDb, db, healthCheckDb, initSchema, withTransaction } from './db';
import { assertAuthConfig, DEV_MODE, signToken, validateInitData, verifyToken } from './auth';
import {
  approveTelegramAuthLinkFromWebhook,
  generateReferralCode,
  handleExtraRoutes,
  normalizeNotifPrefs,
  notifyPlayerViaTelegramBot,
} from './extraRoutes';
import { BIG_WIN_TRADE_THRESHOLD_USD, announceBigWinInGlobalChat } from './bigWins';
import { MAX_SERVER_PRICE_ALERTS, runPriceAlertsSweep } from './priceAlerts';
import {
  runOfflineLimitOrderSweep,
  settleOfflineSpotLimitOrdersForUser,
} from './offlineLimits';
import { formatOrderPrice } from '../src/core/limitOrders';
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
import {
  ensureActiveTournamentsAndFinalize,
  handleTournamentRoutes,
} from './routes/tournamentRoutes';
import { handleFriendsRoutes } from './routes/friendsRoutes';
import { handleAdminSupportRoutes } from './routes/adminSupportRoutes';
import { handleMafiaRoutes } from './routes/mafiaRoutes';
import { handleBattleshipRoutes } from './routes/battleshipRoutes';
import { handleAuthRoutes, pruneWebLoginFailures } from './routes/authRoutes';
import { handleLeaderboardRoutes } from './routes/leaderboardRoutes';
import { handlePaymentRoutes } from './routes/paymentRoutes';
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
import type { CoinId, GameState } from '../src/types/game';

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
  recapSent: number;
  totalSent: number;
}> {
  const todayUtc = new Date(nowMs).toISOString().slice(0, 10);
  const curSeason = Math.floor(Math.max(0, nowMs - SEASON_EPOCH_MS) / (SEASON_DAYS * 86_400_000)) + 1;
  const nextSeasonStartMs = SEASON_EPOCH_MS + curSeason * SEASON_DAYS * 86_400_000;
  const msLeftInSeason = nextSeasonStartMs - nowMs;
  const isSeasonFinal24h = msLeftInSeason > 0 && msLeftInSeason <= 24 * 3_600_000;

  let streakSent = 0;
  let energySent = 0;
  let seasonSent = 0;
  let recapSent = 0;

  // 1) Daily streak at risk (offline 20..36h, loginStreak >= 1, daily bonus NOT claimed today UTC, not notified in last 22h)
  const streakCandidates = await db.query<{ user_id: string | number; streak: number; lang: string | null }>(
    `select p.user_id,
            coalesce((s.state->>'loginStreak')::int, (s.state->>'dailyStreak')::int, 0) as streak,
            coalesce(s.state->>'lang', 'ru') as lang
     from players p
     join saves s on s.user_id = p.user_id
     where p.is_banned = false
       and coalesce(p.tg_notifications_enabled, true) = true
       and coalesce(nullif(s.state->>'gameOverReason', ''), '') = ''
       and p.updated_at <= now() - interval '20 hours'
       and p.updated_at >= now() - interval '36 hours'
       and coalesce((s.state->>'loginStreak')::int, (s.state->>'dailyStreak')::int, 0) >= 1
       and coalesce(s.state->>'lastStreakClaimDate', '') < $1
       and not exists (
         select 1 from player_notifications n
         where n.user_id = p.user_id
           and n.category in ('retention_streak', 'retention_daily_recap')
           and n.created_at >= now() - interval '22 hours'
       )
     order by p.updated_at asc
     limit 60`,
    [todayUtc]
  );
  for (const row of streakCandidates.rows) {
    const uid = Number(row.user_id);
    if (!Number.isSafeInteger(uid) || uid <= 0) continue;
    const streakDays = Math.max(1, Math.trunc(Number(row.streak) || 1));
    const isEn = String(row.lang || '').toLowerCase() === 'en';
    await notifyPlayerViaTelegramBot(
      BOT_TOKEN,
      uid,
      isEn
        ? `🔥 Your ${streakDays}d streak is at risk! Open CryptoHobo to claim today's reward and keep it alive.`
        : `🔥 Твой стрик (${streakDays} дн.) скоро сгорит! Зайди в CryptoHobo забрать ежедневную награду и сохранить серию.`,
      { category: 'retention_streak', title: isEn ? '🔥 Streak at risk' : '🔥 Стрик скоро сгорит' }
    );
    streakSent += 1;
  }

  // 2) Full energy/focus recovered while offline (offline 6..20h, saved focus < 70, not notified in last 24h)
  const energyCandidates = await db.query<{ user_id: string | number; lang: string | null }>(
    `select p.user_id,
            coalesce(s.state->>'lang', 'ru') as lang
     from players p
     join saves s on s.user_id = p.user_id
     where p.is_banned = false
       and coalesce(p.tg_notifications_enabled, true) = true
       and coalesce(nullif(s.state->>'gameOverReason', ''), '') = ''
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
    const isEn = String(row.lang || '').toLowerCase() === 'en';
    await notifyPlayerViaTelegramBot(
      BOT_TOKEN,
      uid,
      isEn
        ? '⚡ Energy and focus are back to 100%! Jump back into CryptoHobo — the market is moving.'
        : '⚡ Энергия и фокус полностью восстановились до 100%! Залетай на биржу CryptoHobo, рынок движется.',
      { category: 'retention_energy', title: isEn ? '⚡ Energy 100%' : '⚡ Энергия 100%' }
    );
    energySent += 1;
  }

  // 3) Season ending within 24 hours (once per 48h per active seasonal player)
  if (isSeasonFinal24h) {
    const seasonCandidates = await db.query<{ user_id: string | number; lang: string | null }>(
      `select p.user_id,
              coalesce(s.state->>'lang', 'ru') as lang
       from players p
       left join saves s on s.user_id = p.user_id
       where p.is_banned = false
         and coalesce(p.tg_notifications_enabled, true) = true
         and coalesce(nullif(s.state->>'gameOverReason', ''), '') = ''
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
      const isEn = String(row.lang || '').toLowerCase() === 'en';
      await notifyPlayerViaTelegramBot(
        BOT_TOKEN,
        uid,
        isEn
          ? `🏆 Less than 24 hours left in Season #${curSeason}! Climb the leaderboard and claim pass rewards.`
          : `🏆 До конца Сезона #${curSeason} осталось меньше 24 часов! Успей подняться в рейтинге и забрать награды пропуска.`,
        {
          category: 'retention_season',
          title: isEn ? `🏆 Season #${curSeason} Finale` : `🏆 Финал Сезона #${curSeason}`,
        }
      );
      seasonSent += 1;
    }
  }

  // 4) Daily recap check-in (offline 18h..14d, max 1/day, skips players who already got streak/energy push;
  //    only mentions daily bonus when lastStreakClaimDate < todayUtc)
  const recapCandidates = await db.query<{
    user_id: string | number;
    net_worth: string | number | null;
    streak: number | null;
    limits_count: number | null;
    last_claim_date: string | null;
    lang: string | null;
  }>(
    `select p.user_id,
            p.net_worth,
            coalesce((s.state->>'loginStreak')::int, (s.state->>'dailyStreak')::int, 0) as streak,
            coalesce(
              jsonb_array_length(
                case when jsonb_typeof(s.state->'spotLimitOrders') = 'array'
                     then s.state->'spotLimitOrders'
                     else '[]'::jsonb
                end
              ),
              0
            ) as limits_count,
            coalesce(s.state->>'lastStreakClaimDate', '') as last_claim_date,
            coalesce(s.state->>'lang', 'ru') as lang
     from players p
     join saves s on s.user_id = p.user_id
     where p.is_banned = false
       and coalesce(p.tg_notifications_enabled, true) = true
       and coalesce(nullif(s.state->>'gameOverReason', ''), '') = ''
       and p.updated_at <= now() - interval '18 hours'
       and p.updated_at >= now() - interval '14 days'
       and not exists (
         select 1 from player_notifications n
         where n.user_id = p.user_id
           and (
             (n.category = 'retention_daily_recap' and n.created_at >= now() - interval '22 hours')
             or (n.category in ('retention_streak', 'retention_energy') and n.created_at >= now() - interval '8 hours')
           )
       )
     order by p.updated_at asc
     limit 40`
  );
  for (const row of recapCandidates.rows) {
    const uid = Number(row.user_id);
    if (!Number.isSafeInteger(uid) || uid <= 0) continue;
    const nw = Math.max(0, Math.round(Number(row.net_worth) || 0));
    const nwLabel = nw.toLocaleString('en-US');
    const limitsCount = Math.max(0, Math.trunc(Number(row.limits_count) || 0));
    const streakDays = Math.max(0, Math.trunc(Number(row.streak) || 0));
    const lastClaim = String(row.last_claim_date || '').trim();
    const dailyBonusAvailable = !lastClaim || lastClaim < todayUtc;
    const isEn = String(row.lang || '').toLowerCase() === 'en';
    const parts: string[] = [isEn ? `Net worth $${nwLabel}` : `Капитал $${nwLabel}`];
    if (limitsCount > 0) {
      parts.push(isEn ? `limits: ${limitsCount}` : `лимиток: ${limitsCount}`);
    }
    if (streakDays > 0) {
      parts.push(isEn ? `streak ${streakDays}d` : `серия ${streakDays} дн.`);
    }
    const tail = dailyBonusAvailable
      ? isEn
        ? 'Claim your daily bonus!'
        : 'Зайди забрать бонус дня!'
      : isEn
        ? 'Check prices and your positions!'
        : 'Проверь курсы и позиции!';
    const body = `${parts.join(' · ')}. ${tail}`;
    await notifyPlayerViaTelegramBot(BOT_TOKEN, uid, body, {
      category: 'retention_daily_recap',
      title: isEn ? 'Daily recap' : 'Дневная сводка',
    });
    recapSent += 1;
  }

  return {
    ok: true,
    streakSent,
    energySent,
    seasonSent,
    recapSent,
    totalSent: streakSent + energySent + seasonSent + recapSent,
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
        marketSecret: MARKET_SECRET,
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

      const authRes = await handleAuthRoutes({
        req,
        path,
        sendJson,
        readJson,
        isProduction: IS_PRODUCTION,
        marketSecret: MARKET_SECRET,
        botToken: BOT_TOKEN,
        resendApiKey: RESEND_API_KEY,
        authEmailFrom: AUTH_EMAIL_FROM,
        isAdminUser,
      });
      if (authRes) return authRes;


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
            display_name: string | null;
            mafia_wins: number | null;
            battleship_wins: number | null;
            race_wins: number | null;
          }>(
            `select is_banned, cheat_strikes, cheat_reason, syndicate_tag, referral_code, display_name,
                    mafia_wins, battleship_wins, race_wins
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
        const tgNotifPrefsParam =
          snapshotState.tgNotifPrefs && typeof snapshotState.tgNotifPrefs === 'object'
            ? JSON.stringify(normalizeNotifPrefs(snapshotState.tgNotifPrefs))
            : null;
        const txSyncResult = await withTransaction(async (tx) => {
          const lockedSaveRes = await tx.query<{
            state: Record<string, unknown> | null;
            coins: unknown[] | null;
          }>(`select state, coins from saves where user_id = $1 for update`, [uid]);
          const lockedRow = lockedSaveRes.rows[0] ?? null;
          const lockedState =
            lockedRow?.state && typeof lockedRow.state === 'object' ? lockedRow.state : null;
          if (lockedState) {
            const lockedAdminRev = Math.floor(Number(lockedState.adminRevision) || 0);
            const lockedSaveSeq = Math.max(0, Math.floor(Number(lockedState.saveSeq) || 0));
            const incomingSaveSeq = Math.max(0, Math.floor(Number(snapshotState.saveSeq) || 0));
            const lockedDonate =
              lockedState.donate && typeof lockedState.donate === 'object'
                ? (lockedState.donate as Record<string, unknown>)
                : null;
            const lockedChargeIds = Array.isArray(lockedDonate?.claimedChargeIds)
              ? lockedDonate.claimedChargeIds.filter((x): x is string => typeof x === 'string')
              : [];
            const missingLockedCharge = lockedChargeIds.some((cid) => !clientChargeSet.has(cid));
            if (
              lockedAdminRev > clientAdminRev ||
              missingLockedCharge ||
              (lockedSaveSeq > incomingSaveSeq && lockedSaveSeq > 0)
            ) {
              return {
                stale: true as const,
                serverState: lockedState,
                serverCoins: Array.isArray(lockedRow?.coins) ? lockedRow.coins : [],
              };
            }
          }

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
                 tg_notif_prefs = coalesce($13::jsonb, tg_notif_prefs),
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
              tgNotifPrefsParam,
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
            const serverMiniWins =
              Math.max(0, Math.trunc(Number(playerRow?.mafia_wins) || 0)) +
              Math.max(0, Math.trunc(Number(playerRow?.battleship_wins) || 0)) +
              Math.max(0, Math.trunc(Number(playerRow?.race_wins) || 0));
            const nextMiniWins = Math.min(
              serverMiniWins,
              Math.max(0, Math.trunc(Number(nextStatsRec.mafiaWins) || 0)) +
                Math.max(0, Math.trunc(Number(nextStatsRec.battleshipWins) || 0)) +
                Math.max(0, Math.trunc(Number(nextStatsRec.raceWins) || 0))
            );
            const miniWinsGain = Math.max(0, Math.min(10, nextMiniWins - prevMiniWins));

            const tradeXpDelta =
              tradesGain > 0 && nextContrib <= prevContrib && nextClanXp > prevClanXp
                ? Math.min(80, nextClanXp - prevClanXp)
                : 0;

            if (tradeXpDelta > 0 || tradesGain > 0 || miniWinsGain > 0) {
              const clanWcRes = await tx.query<{ weekly_contracts: unknown }>(
                `select weekly_contracts from clans where tag = $1 for update`,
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
          return { stale: false as const };
        });

        if (txSyncResult.stale) {
          await touchPlayerPresence(uid);
          return sendJson({
            ok: true,
            authoritative: false,
            skippedStale: true,
            serverState: txSyncResult.serverState,
            serverCoins: txSyncResult.serverCoins,
          });
        }

        // Broadcast ONLY very big verified wins & luxury milestones to global chat (strictly cooldown-gated)
        if (existingState && typeof existingState === 'object') {
          const prevRec = existingState as Record<string, unknown>;
          const nextRec = verified.verifiedState as Record<string, unknown>;
          const actorName = String(playerRow?.display_name || 'Трейдер').trim().slice(0, 28) || 'Трейдер';

          const prevHousing = String(prevRec.housingId || '');
          const nextHousing = String(nextRec.housingId || '');
          if (prevHousing !== 'home_penthouse' && nextHousing === 'home_penthouse') {
            void announceBigWinInGlobalChat(
              db,
              uid,
              'luxury_home',
              `${actorName} переехал в Пентхаус!`
            );
          }

          const prevCar = String(prevRec.carId || '');
          const nextCar = String(nextRec.carId || '');
          if (prevCar !== 'car_hyper' && nextCar === 'car_hyper') {
            void announceBigWinInGlobalChat(
              db,
              uid,
              'luxury_car',
              `${actorName} купил Гиперкар!`
            );
          }

          const prevTrades = Array.isArray(prevRec.tradeHistory) ? prevRec.tradeHistory : [];
          const nextTrades = Array.isArray(nextRec.tradeHistory) ? nextRec.tradeHistory : [];
          const prevTradeIds = new Set(
            prevTrades
              .map((t) => (t && typeof t === 'object' ? String((t as Record<string, unknown>).id || '') : ''))
              .filter(Boolean)
          );
          let bestBigTrade: { pnlUsd: number; symbol: string } | null = null;
          for (const entry of nextTrades) {
            if (!entry || typeof entry !== 'object') continue;
            const rec = entry as Record<string, unknown>;
            const tid = String(rec.id || '');
            if (!tid || prevTradeIds.has(tid)) continue;
            const pnl = Number(rec.pnlUsd);
            if (Number.isFinite(pnl) && pnl >= BIG_WIN_TRADE_THRESHOLD_USD) {
              if (!bestBigTrade || pnl > bestBigTrade.pnlUsd) {
                bestBigTrade = {
                  pnlUsd: Math.round(pnl),
                  symbol: String(rec.symbol || 'CRYPTO').slice(0, 12),
                };
              }
            }
          }
          if (bestBigTrade) {
            const formattedPnl = bestBigTrade.pnlUsd.toLocaleString('en-US');
            void announceBigWinInGlobalChat(
              db,
              uid,
              'big_trade',
              `${actorName} закрыл сделку по ${bestBigTrade.symbol} в +$${formattedPnl}!`
            );
          }
        }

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
        const body = await readJson(req, 1_500);
        const enabled = body?.enabled !== false;
        const prefsObj =
          body?.prefs && typeof body.prefs === 'object'
            ? normalizeNotifPrefs(body.prefs)
            : null;
        if (prefsObj) {
          await db.query(
            `update players
             set tg_notifications_enabled = $2,
                 tg_notif_prefs = $3::jsonb,
                 updated_at = now()
             where user_id = $1`,
            [uid, enabled, JSON.stringify(prefsObj)]
          );
          return sendJson({ ok: true, enabled, prefs: prefsObj });
        }
        await db.query(
          `update players set tg_notifications_enabled = $2, updated_at = now() where user_id = $1`,
          [uid, enabled]
        );
        return sendJson({ ok: true, enabled });
      }

      if (path === '/api/alerts' && req.method === 'GET') {
        const uid = authUserId(req);
        if (!uid) return sendJson({ error: 'unauthorized' }, 401);
        const rows = await db.query<{
          id: string;
          coin_id: string;
          direction: 'above' | 'below';
          target_price: number;
          created_at: string;
        }>(
          `select id, coin_id, direction, target_price, created_at
           from player_price_alerts
           where user_id = $1
           order by created_at desc
           limit $2`,
          [uid, MAX_SERVER_PRICE_ALERTS]
        );
        return sendJson({
          ok: true,
          items: rows.rows.map((r) => ({
            id: r.id,
            coinId: r.coin_id,
            direction: r.direction,
            targetPrice: Number(r.target_price),
            createdAtMs: Date.parse(r.created_at) || Date.now(),
          })),
        });
      }

      if (path === '/api/alerts' && req.method === 'POST') {
        const uid = authUserId(req);
        if (!uid) return sendJson({ error: 'unauthorized' }, 401);
        const body = await readJson(req, 1_500);
        const rawId = typeof body?.id === 'string' ? body.id.trim().slice(0, 64) : '';
        const coinId = typeof body?.coinId === 'string' ? body.coinId.trim().toUpperCase().slice(0, 12) : '';
        const direction = body?.direction === 'below' ? 'below' : body?.direction === 'above' ? 'above' : null;
        const targetPrice = Number(body?.targetPrice);
        if (!rawId || !/^[A-Za-z0-9_-]{4,64}$/.test(rawId) || !coinId || !/^[A-Z0-9]{2,12}$/.test(coinId) || !direction || !Number.isFinite(targetPrice) || targetPrice <= 0) {
          return sendJson({ ok: false, error: 'invalid_alert' }, 400);
        }
        const countRes = await db.query<{ cnt: string | number }>(
          `select count(*)::int as cnt from player_price_alerts where user_id = $1`,
          [uid]
        );
        if (Number(countRes.rows[0]?.cnt || 0) >= MAX_SERVER_PRICE_ALERTS) {
          return sendJson({ ok: false, error: 'max_alerts_reached' }, 400);
        }
        await db.query(
          `insert into player_price_alerts (id, user_id, coin_id, direction, target_price)
           values ($1, $2, $3, $4, $5)
           on conflict (id) do nothing`,
          [rawId, uid, coinId, direction, targetPrice]
        );
        return sendJson({ ok: true });
      }

      if (path.startsWith('/api/alerts/') && req.method === 'DELETE') {
        const uid = authUserId(req);
        if (!uid) return sendJson({ error: 'unauthorized' }, 401);
        const alertId = decodeURIComponent(path.slice('/api/alerts/'.length)).trim();
        if (!alertId || !/^[A-Za-z0-9_-]{4,64}$/.test(alertId)) {
          return sendJson({ ok: false, error: 'invalid_alert_id' }, 400);
        }
        await db.query(
          `delete from player_price_alerts where id = $1 and user_id = $2`,
          [alertId, uid]
        );
        return sendJson({ ok: true });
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

        const clampPos = (v: unknown, max: number): number | null =>
          typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.min(max, v) : null;
        const clampNonNeg = (v: unknown, max: number): number | null =>
          typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.min(max, v) : null;
        const rawQty = clampPos(body.qty, 1_000_000_000);
        const rawTarget = clampPos(body.targetPrice, 10_000_000);
        const rawFill = clampPos(body.fillPrice, 10_000_000);
        const rawEff = clampPos(body.effectivePrice, 10_000_000);
        const rawClose = clampPos(body.closePrice, 10_000_000);
        const rawFeePct = clampNonNeg(body.feePct, 10);
        const rawFeeUsd = clampNonNeg(body.feeUsd, 1_000_000);
        const rawLev = clampPos(body.leverage, 200);
        const isMarketable = body.isMarketable === true;

        let text = '';
        let title = 'CryptoHobo';
        let category = 'trade';
        if (rawType === 'limit_filled') {
          const sideLabel = side === 'sell' ? 'продано' : 'куплено';
          const qtyPart =
            rawQty !== null
              ? `${rawQty >= 100 ? rawQty.toLocaleString('en-US', { maximumFractionDigits: 1 }) : rawQty >= 1 ? rawQty.toFixed(3) : rawQty.toFixed(5)} `
              : '';
          const effPart = rawEff !== null ? ` по ${formatOrderPrice(rawEff)}` : '';
          const details: string[] = [];
          if (rawTarget !== null) {
            details.push(`цель ${formatOrderPrice(rawTarget)}`);
            if (rawFill !== null && Math.abs(rawFill - rawTarget) / rawTarget >= 0.0005) {
              details.push(`рынок ${formatOrderPrice(rawFill)}`);
            }
          }
          if (isMarketable) {
            const feeTxt = rawFeePct !== null && rawFeePct > 0
              ? `ком. ${rawFeePct.toFixed(2).replace(/\.00$/, '')}% + проскальз.`
              : 'ком. + проскальз.';
            details.push(rawFeeUsd !== null && rawFeeUsd >= 0.01 ? `${feeTxt} / $${rawFeeUsd.toFixed(2)}` : feeTxt);
          } else if (rawFeePct !== null && rawFeePct > 0) {
            const feeTxt = `ком. ${rawFeePct.toFixed(2).replace(/\.00$/, '')}%`;
            details.push(rawFeeUsd !== null && rawFeeUsd >= 0.01 ? `${feeTxt} / $${rawFeeUsd.toFixed(2)}` : feeTxt);
          }
          const detailStr = details.length > 0 ? ` (${details.join(', ')})` : '';
          const pnlPart = side === 'sell' && pnlStr ? ` · PnL ${pnlStr}` : '';
          title = `📌 Лимит исполнен (${coin})`;
          text = `📌 Лимитка исполнена: ${sideLabel} ${qtyPart}${coin}${effPart}${detailStr}${pnlPart}`;
          category = 'trade';
        } else if (rawType === 'futures_closed') {
          const dirLabel = side === 'short' ? 'SHORT' : 'LONG';
          const levPart = rawLev !== null ? ` x${Math.round(rawLev)}` : '';
          const reasonLabel = reason === 'tp' ? 'Take-Profit 🎯' : reason === 'sl' ? 'Stop-Loss 🛡️' : 'Ликвидация 💀';
          const closePart = rawClose !== null ? ` по ${formatOrderPrice(rawClose)}` : '';
          title = `⚡ Фьючерс закрыт (${coin})`;
          text = `⚡ Фьючерс ${dirLabel} ${coin}${levPart} закрыт (${reasonLabel})${closePart}${pnlStr ? ` · ${pnlStr}` : ''} (с ком. тейкера)`;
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

      const leaderboardRes = await handleLeaderboardRoutes({
        req,
        path,
        url,
        sendJson,
        authUserId,
      });
      if (leaderboardRes) return leaderboardRes;


      const paymentRes = await handlePaymentRoutes({
        req,
        path,
        sendJson,
        readJson,
        authUserId,
        botToken: BOT_TOKEN,
        webhookSecret: WEBHOOK_SECRET,
        paddleApiKey: PADDLE_API_KEY,
        paddleWebhookSecret: PADDLE_WEBHOOK_SECRET,
        paddleEnv: PADDLE_ENV,
        paddleCheckoutUrl: PADDLE_CHECKOUT_URL,
        paddlePriceMapRaw: PADDLE_PRICE_MAP_RAW,
      });
      if (paymentRes) return paymentRes;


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
        handleTournamentRoutes,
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
let tournamentBootTimer: ReturnType<typeof setTimeout> | null = null;
let tournamentSweepTimer: ReturnType<typeof setInterval> | null = null;
let priceAlertsTimer: ReturnType<typeof setInterval> | null = null;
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

  tournamentBootTimer = setTimeout(() => {
    void ensureActiveTournamentsAndFinalize(Date.now(), false, BOT_TOKEN).catch((e) =>
      console.error('[tournaments] boot sweep error', e)
    );
  }, 30_000);
  if (typeof tournamentBootTimer.unref === 'function') {
    tournamentBootTimer.unref();
  }
  tournamentSweepTimer = setInterval(() => {
    void ensureActiveTournamentsAndFinalize(Date.now(), false, BOT_TOKEN).catch((e) =>
      console.error('[tournaments] sweep error', e)
    );
  }, 2 * 60_000);
  if (typeof tournamentSweepTimer.unref === 'function') {
    tournamentSweepTimer.unref();
  }

  priceAlertsTimer = setInterval(() => {
    void runPriceAlertsSweep(db, sharedServerMarket, MARKET_SECRET, BOT_TOKEN, Date.now()).catch((e) =>
      console.error('[price-alerts] sweep error', e)
    );
  }, 60_000);
  if (typeof priceAlertsTimer.unref === 'function') {
    priceAlertsTimer.unref();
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
  if (tournamentBootTimer) clearTimeout(tournamentBootTimer);
  if (tournamentSweepTimer) clearInterval(tournamentSweepTimer);
  if (priceAlertsTimer) clearInterval(priceAlertsTimer);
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
