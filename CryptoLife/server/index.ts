import { timingSafeEqual } from 'node:crypto';
import { db, initSchema } from './db';
import { assertAuthConfig, DEV_MODE, signToken, validateInitData, verifyToken } from './auth';
import { DONATE_CATALOG, getDonateSku } from '../src/core/donate';
import {
  getCopyStyleParams,
  getTraderPreviewTrades,
  normalizeFavCoins,
} from '../src/core/copytrade';
import { applyCommand } from '../src/core/commands';
import { hydrateState, type SavedCoin } from '../src/core/save';
import { ADMIN_ALL_MESSAGE_FRAME_IDS, applyAdminGrantToSnapshot, parseAdminUserIds } from '../src/core/admin';
import { normalizeTrafficSourceTag } from '../src/core/attribution';
import { ANTI_CHEAT_BAN_THRESHOLD, sanitizeAndVerifySync } from '../src/core/antiCheat';
import type { ClanRoleId, ClanRoleLabels } from '../src/types/game';
import { CLAN_LEVELS, CLAN_ROLE_LIMITS, getClanMaxMembers } from '../src/data/gameData';

function getClanLevelFromXp(xp: number): number {
  const safeXp = Math.max(0, Number(xp) || 0);
  let level = 1;
  for (let i = 0; i < CLAN_LEVELS.length; i++) {
    if (safeXp >= CLAN_LEVELS[i].minXp) {
      level = CLAN_LEVELS[i].level;
    }
  }
  return level;
}

const ALLOWED_MESSAGE_FRAME_SET = new Set<string>(ADMIN_ALL_MESSAGE_FRAME_IDS);
function resolveVerifiedMessageFrameId(snap: Record<string, unknown> | null | undefined): string {
  if (!snap || typeof snap !== 'object') return 'msg_default';
  const eq = typeof snap.equippedMessageFrameId === 'string' ? snap.equippedMessageFrameId.trim() : '';
  if (!eq || !ALLOWED_MESSAGE_FRAME_SET.has(eq) || eq === 'msg_default') return 'msg_default';
  const unlocked = Array.isArray(snap.unlockedMessageFrames) ? snap.unlockedMessageFrames : [];
  return unlocked.includes(eq) ? eq : 'msg_default';
}

const CLAN_ROLE_RANK: Record<ClanRoleId, number> = {
  leader: 5,
  deputy: 4,
  officer: 3,
  veteran: 2,
  member: 1,
};
const CLAN_ROLE_DEFAULTS: Record<ClanRoleId, { ru: string; en: string }> = {
  leader: { ru: 'Глава', en: 'Leader' },
  deputy: { ru: 'Заместитель', en: 'Deputy' },
  officer: { ru: 'Вербовщик', en: 'Recruiter' },
  veteran: { ru: 'Ветеран', en: 'Veteran' },
  member: { ru: 'Участник', en: 'Member' },
};
const VALID_ASSIGNABLE_ROLES = new Set<ClanRoleId>(['deputy', 'officer', 'veteran', 'member']);
const ALL_CLAN_ROLE_IDS: ClanRoleId[] = ['leader', 'deputy', 'officer', 'veteran', 'member'];

function normalizeClanRole(raw: unknown): ClanRoleId {
  return raw === 'deputy' || raw === 'officer' || raw === 'veteran' || raw === 'member' ? raw : 'member';
}

function sanitizeRoleLabels(raw: unknown): ClanRoleLabels {
  const out: ClanRoleLabels = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  const rec = raw as Record<string, unknown>;
  for (const key of ALL_CLAN_ROLE_IDS) {
    if (typeof rec[key] !== 'string') continue;
    const clean = rec[key]
      .replace(/[\u0000-\u001F\u007F]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 22);
    if (clean) out[key] = clean;
  }
  if (rec.__icons && typeof rec.__icons === 'object' && !Array.isArray(rec.__icons)) {
    const rawIcons = rec.__icons as Record<string, unknown>;
    const cleanIcons: Partial<Record<ClanRoleId, string>> = {};
    for (const key of ALL_CLAN_ROLE_IDS) {
      if (typeof rawIcons[key] !== 'string') continue;
      const ic = rawIcons[key].trim().slice(0, 8);
      if (ic) cleanIcons[key] = ic;
    }
    if (Object.keys(cleanIcons).length > 0) {
      out.__icons = cleanIcons;
    }
  }
  if (typeof rec.__announcement === 'string') {
    const ann = rec.__announcement
      .replace(/[\u0000-\u001F\u007F]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 180);
    if (ann) {
      out.__announcement = ann;
      if (typeof rec.__announcementBy === 'string') {
        out.__announcementBy = rec.__announcementBy.trim().slice(0, 32);
      }
      if (typeof rec.__announcementAt === 'string') {
        out.__announcementAt = rec.__announcementAt.trim().slice(0, 32);
      }
    }
  }
  if (Array.isArray(rec.__research)) {
    const cleanRes = Array.from(
      new Set(
        rec.__research
          .filter((x): x is string => typeof x === 'string' && /^clan_[a-z0-9_]{2,24}$/.test(x))
          .slice(0, 15)
      )
    );
    if (cleanRes.length > 0) {
      out.__research = cleanRes;
    }
  }
  return out;
}

function getMemberRoleFromClan(founderId: string, memberRoles: unknown, targetUid: string): ClanRoleId {
  if (founderId && String(targetUid) === String(founderId)) return 'leader';
  if (memberRoles && typeof memberRoles === 'object' && !Array.isArray(memberRoles)) {
    return normalizeClanRole((memberRoles as Record<string, unknown>)[String(targetUid)]);
  }
  return 'member';
}

function getRoleDisplayTitles(roleId: ClanRoleId, roleLabels: ClanRoleLabels): { roleRu: string; roleEn: string } {
  const custom = roleLabels[roleId];
  const def = CLAN_ROLE_DEFAULTS[roleId] || CLAN_ROLE_DEFAULTS.member;
  return { roleRu: custom || def.ru, roleEn: custom || def.en };
}
import type { CoinId, CopyTraderRecentTrade, CopyTraderStyle, GameState } from '../src/types/game';

const PORT = Number(process.env.PORT || 8787);
const IS_PRODUCTION = process.env.NODE_ENV === 'production';
const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN || '';
const WEBHOOK_SECRET = process.env.TELEGRAM_WEBHOOK_SECRET || '';
const SUPPORT_EMAIL_TO = (process.env.SUPPORT_EMAIL_TO || 'novellvisual@gmail.com').trim();
const SUPPORT_EMAIL_FROM = (
  process.env.SUPPORT_EMAIL_FROM || 'CryptoBomzh Support <onboarding@resend.dev>'
).trim();
const RESEND_API_KEY = (process.env.RESEND_API_KEY || '').trim();
const SUPPORT_WEBHOOK_URL = (process.env.SUPPORT_WEBHOOK_URL || '').trim();
const SUPPORT_WEBHOOK_SECRET = (process.env.SUPPORT_WEBHOOK_SECRET || '').trim();
const ADMIN_USER_IDS = parseAdminUserIds(process.env.ADMIN_USER_IDS);
const isAdminUser = (uid: number | null): boolean => {
  if (!uid) return false;
  if (ADMIN_USER_IDS.size > 0) return ADMIN_USER_IDS.has(uid);
  return !IS_PRODUCTION && DEV_MODE && uid === 1;
};
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || '')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

const DEV_SUPPORT_COOLDOWN_MS = 180_000;
const DEV_SUPPORT_CATEGORIES = new Set(['bug', 'idea', 'partner', 'report']);
const DEV_SUPPORT_STATUSES = new Set(['new', 'in_progress', 'resolved', 'closed']);
const DEV_SUPPORT_META: Record<string, { icon: string; label: string; subjectTag: string; plusTag: string }> = {
  bug: { icon: '🐞', label: 'Баг / Абуз', subjectTag: 'Баг/Абуз', plusTag: 'bug' },
  idea: { icon: '💡', label: 'Предложения по улучшению игры', subjectTag: 'Улучшение', plusTag: 'idea' },
  partner: { icon: '🤝', label: 'Предложения по сотрудничеству', subjectTag: 'Сотрудничество', plusTag: 'partner' },
  report: { icon: '🚨', label: 'Жалоба на игрока', subjectTag: 'Жалоба', plusTag: 'report' },
};

function buildDevSupportEmail(base: string, plusTag: string): string {
  const atIdx = base.lastIndexOf('@');
  if (atIdx <= 0 || atIdx >= base.length - 1) return `novellvisual+${plusTag}@gmail.com`;
  const local = base.slice(0, atIdx).split('+')[0] || 'novellvisual';
  const domain = base.slice(atIdx + 1) || 'gmail.com';
  return `${local}+${plusTag}@${domain}`;
}

function escapeDevHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeDevSupportText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/\r\n/g, '\n')
    .replace(/\n{4,}/g, '\n\n\n')
    .trim()
    .slice(0, maxLen);
}

function isSafeDevHttpsUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      !host ||
      host === 'localhost' ||
      host.endsWith('.localhost') ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host === '[::1]' ||
      /^127\./.test(host) ||
      /^10\./.test(host) ||
      /^0\./.test(host) ||
      /^169\.254\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function mapDevSupportRow(r: Record<string, unknown>) {
  return {
    id: Number(r.id),
    userId: String(r.user_id || ''),
    username: String(r.username || ''),
    displayName: String(r.display_name || 'CryptoBum'),
    category: String(r.category || 'bug'),
    message: String(r.message || ''),
    playerDay: Number(r.player_day || 1),
    playerBalance: Number(r.player_balance || 0),
    playerNetWorth: Number(r.player_net_worth || 0),
    status: String(r.status || 'new'),
    adminNote: String(r.admin_note || ''),
    emailSent: Boolean(r.email_sent),
    emailTarget: String(r.email_target || ''),
    emailError: String(r.email_error || ''),
    createdAt: String(r.created_at || ''),
    updatedAt: String(r.updated_at || ''),
  };
}

function secretMatches(provided: string, expected: string): boolean {
  if (!provided || !expected) return false;
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  return a.length === b.length && timingSafeEqual(a, b);
}

function corsHeaders(origin: string | null): Record<string, string> {
  const isLocalDevOrigin = Boolean(origin && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin));
  const allowedOrigin = !IS_PRODUCTION
    ? isLocalDevOrigin && origin
      ? origin
      : 'http://localhost:3000'
    : origin && ALLOWED_ORIGINS.includes(origin)
      ? origin
      : 'null';
  return {
    'Access-Control-Allow-Origin': allowedOrigin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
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
  const text = await req.text();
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

const server = Bun.serve({
  port: PORT,
  hostname: '0.0.0.0',
  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    const path = url.pathname;
    const origin = req.headers.get('origin');
    const sendJson = (data: unknown, status = 200) => json(data, status, origin);

    if (IS_PRODUCTION && origin && !ALLOWED_ORIGINS.includes(origin)) {
      return sendJson({ error: 'origin_not_allowed' }, 403);
    }
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(origin) });

    try {
      // --- health -----------------------------------------------------------
      if (path === '/api/health') {
        return sendJson({ ok: true, mode: DEV_MODE ? 'dev' : 'prod' });
      }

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

        const upsertPlayerRes = await db.query<{ is_banned: boolean; cheat_reason: string | null }>(
          `insert into players (user_id, username, display_name, traffic_source)
           values ($1, $2, $3, $4)
           on conflict (user_id) do update set
             username = excluded.username,
             display_name = excluded.display_name,
             traffic_source = coalesce(nullif(players.traffic_source, ''), excluded.traffic_source),
             updated_at = now()
           returning is_banned, cheat_reason`,
          [identity.id, identity.username, identity.displayName, incomingSource]
        );
        if (upsertPlayerRes.rows[0]?.is_banned) {
          return sendJson(
            {
              error: 'account_banned',
              reason: upsertPlayerRes.rows[0].cheat_reason || 'integrity_violation',
            },
            403
          );
        }

        return sendJson({
          token: signToken(identity.id),
          user: identity,
          isAdmin: isAdminUser(identity.id),
          mode: DEV_MODE ? 'dev' : 'prod',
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

        const [playerRes, existingSaveRes] = await Promise.all([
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
          return sendJson({ ok: true, authoritative: false, skippedStale: true });
        }

        const nowMs = Date.now();
        const existingUpdatedAtMs = existingSave?.updated_at ? Date.parse(existingSave.updated_at) || nowMs : nowMs;
        const isInClan = Boolean(
          typeof playerRow?.syndicate_tag === 'string' && playerRow.syndicate_tag.trim().length > 0
        );

        const verified = sanitizeAndVerifySync({
          existingState,
          existingCoins: Array.isArray(existingSave?.coins) ? existingSave.coins : null,
          existingUpdatedAtMs,
          incomingState: snapshotState,
          incomingCoins: coins,
          isInClan,
          serverReferralCode: playerRow?.referral_code ?? null,
          nowMs,
          isAdmin: isAdminUser(uid),
        });

        if (!verified.ok) {
          const nextStrikes = (Number(playerRow?.cheat_strikes) || 0) + 1;
          const nowBanned = !isAdminUser(uid) && nextStrikes >= ANTI_CHEAT_BAN_THRESHOLD;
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

        await db.query(
          `insert into saves (user_id, state, coins, updated_at)
           values ($1, $2::jsonb, $3::jsonb, now())
           on conflict (user_id) do update set
             state = excluded.state, coins = excluded.coins, updated_at = now()`,
          [uid, JSON.stringify(verified.verifiedState), JSON.stringify(verified.verifiedCoins)]
        );

        await db.query(
          `update players
           set lang = $2,
               balance = $3,
               net_worth = $4,
               season_points = $5,
               season_number = $6,
               league_id = $7,
               syndicate_tag = $8,
               avatar = coalesce($9, avatar),
               display_name = coalesce(nullif($10, ''), display_name),
               score_verified = true,
               first_trades_count = greatest(first_trades_count, $11),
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
            verified.nick,
            Math.max(0, Math.trunc(Number(verified.tradesCount) || 0)),
          ]
        );

        return sendJson({ ok: true, authoritative: true });
      }

      if (path === '/api/state' && req.method === 'GET') {
        const uid = authUserId(req);
        if (!uid) return sendJson({ error: 'unauthorized' }, 401);
        const result = await db.query<{ state: unknown; coins: unknown; updated_at: string }>(
          `select state, coins, updated_at from saves where user_id = $1`,
          [uid]
        );
        const save = result.rows[0] ?? null;
        return sendJson({
          save: save
            ? {
                state: save.state,
                coins: Array.isArray(save.coins) ? save.coins : [],
                updated_at: save.updated_at,
              }
            : null,
        });
      }

      // --- leaderboard ------------------------------------------------------
      if (path === '/api/leaderboard' && req.method === 'GET') {
        const rawLimit = Number(url.searchParams.get('limit') || 50);
        const rawSeason = Number(url.searchParams.get('season') || 1);
        const limit = Math.min(100, Math.max(1, Number.isFinite(rawLimit) ? Math.trunc(rawLimit) : 50));
        const seasonNumber = Math.max(1, Number.isFinite(rawSeason) ? Math.trunc(rawSeason) : 1);
        const uid = authUserId(req);

        const rows = await db.query<{
          user_id: string;
          display_name: string;
          avatar: string | null;
          season_points: number;
          league_id: string | null;
          syndicate_tag: string | null;
          updated_at: string;
        }>(
          `select user_id, display_name, avatar, season_points, league_id, syndicate_tag, updated_at
           from players
           where season_number = $1 and score_verified = true and is_banned = false
           order by season_points desc, updated_at asc
           limit $2`,
          [seasonNumber, limit]
        );

        const nowMs = Date.now();
        return sendJson({
          season: seasonNumber,
          rows: rows.rows.map((r) => {
            const updatedMs = r.updated_at ? Date.parse(r.updated_at) : 0;
            return {
              id: String(r.user_id),
              nick: r.display_name,
              avatar: r.avatar || '👤',
              tag: r.syndicate_tag || '',
              points: Number(r.season_points) || 0,
              leagueId: r.league_id,
              isPlayer: uid != null && String(r.user_id) === String(uid),
              isOnline: Boolean(updatedMs && nowMs - updatedMs <= 60_000),
              lastSeenAt: r.updated_at || null,
            };
          }),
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
        const traders = [];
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
          const updatedMs = r.updated_at ? Date.parse(r.updated_at) : 0;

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
            isOnline: Boolean(updatedMs && nowMs - updatedMs <= 60_000),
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

      // --- telegram stars catalog -------------------------------------------
      if (path === '/api/stars/catalog' && req.method === 'GET') {
        return sendJson({
          paymentsEnabled: Boolean(BOT_TOKEN && !DEV_MODE),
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
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: sku.ruTitle,
            description: sku.ruDesc,
            payload,
            currency: 'XTR',
            prices: [{ label: sku.ruTitle, amount: sku.stars }],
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
              Number(preCheckout.total_amount) === sku?.stars &&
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
            Number(payment.total_amount) === sku.stars
          ) {
            await db.query(
              `insert into players (user_id) values ($1) on conflict (user_id) do nothing`,
              [userId]
            );
            const inserted = await db.query<{ charge_id: string }>(
              `insert into star_purchases (charge_id, user_id, sku_id, stars_amount)
               values ($1, $2, $3, $4)
               on conflict (charge_id) do nothing
               returning charge_id`,
              [chargeId, userId, sku.id, sku.stars]
            );
            if (inserted.rows.length > 0) {
              const saveRes = await db.query<{ state: Partial<GameState>; coins: SavedCoin[] }>(
                `select state, coins from saves where user_id = $1`,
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
              if (applied.ok) {
                const coinsSnapshot = hydrated.coins.map((c) => ({
                  id: c.id,
                  price: c.price,
                  prevPrice: c.prevPrice,
                  history: c.history,
                }));
                await db.query(
                  `insert into saves (user_id, state, coins, updated_at)
                   values ($1, $2::jsonb, $3::jsonb, now())
                   on conflict (user_id) do update set
                     state = excluded.state, coins = excluded.coins, updated_at = now()`,
                  [userId, JSON.stringify(applied.state), JSON.stringify(coinsSnapshot)]
                );
              }
            }
          }
        }

        return sendJson({ ok: true });
      }

      // --- multiplayer chat (global & clan) ---------------------------------
      if (path === '/api/chat' && req.method === 'GET') {
        const uid = authUserId(req);
        if (!uid) return sendJson({ error: 'unauthorized' }, 401);

        const channel = url.searchParams.get('channel') === 'clan' ? 'clan' : 'global';
        const rawLimit = Number(url.searchParams.get('limit') || 40);
        const limit = Math.max(1, Math.min(50, Number.isFinite(rawLimit) ? Math.trunc(rawLimit) : 40));

        let clanTag = '';
        if (channel === 'clan') {
          const meRes = await db.query<{ syndicate_tag: string | null }>(
            `select syndicate_tag from players where user_id = $1`,
            [uid]
          );
          clanTag = (meRes.rows[0]?.syndicate_tag || '').trim().toUpperCase().slice(0, 6);
          if (!clanTag) return sendJson({ channel, clanTag: '', messages: [] });
        }

        const msgRes = await db.query<{
          id: number;
          user_id: string;
          sender_name: string;
          avatar: string;
          role: string | null;
          text: string;
          message_frame_id: string | null;
          created_at: string;
        }>(
          `select id, user_id, sender_name, avatar, role, text, message_frame_id, created_at
           from chat_messages
           where channel = $1 and clan_tag = $2
           order by id desc
           limit $3`,
          [channel, clanTag, limit]
        );

        return sendJson({
          channel,
          clanTag,
          messages: msgRes.rows.reverse().map((row) => ({
            id: `srv_${row.id}`,
            userId: String(row.user_id),
            sender: row.sender_name || 'CryptoBum',
            avatar: row.avatar || '👤',
            role: row.role || undefined,
            text: row.text,
            messageFrameId:
              row.message_frame_id && ALLOWED_MESSAGE_FRAME_SET.has(row.message_frame_id)
                ? row.message_frame_id
                : 'msg_default',
            createdAt: row.created_at,
            isSelf: String(row.user_id) === String(uid),
          })),
        });
      }

      if (path === '/api/chat' && req.method === 'POST') {
        const uid = authUserId(req);
        if (!uid) return sendJson({ error: 'unauthorized' }, 401);

        const body = await readJson(req, 2_048);
        if (!body) return sendJson({ ok: false, error: 'invalid_request' }, 400);

        const channel = body.channel === 'clan' ? 'clan' : 'global';
        const rawText = typeof body.text === 'string' ? body.text : '';
        const cleanText = rawText
          .replace(/[\u0000-\u001F\u007F]/g, ' ')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 140);
        if (!cleanText) return sendJson({ ok: false, error: 'empty_message' }, 400);

        const rawRole = typeof body.role === 'string' ? body.role : '';
        let cleanRole =
          channel === 'clan'
            ? rawRole
                .replace(/[\u0000-\u001F\u007F]/g, '')
                .trim()
                .slice(0, 24) || null
            : null;

        const meRes = await db.query<{
          display_name: string;
          avatar: string | null;
          syndicate_tag: string | null;
          is_banned: boolean;
        }>(`select display_name, avatar, syndicate_tag, is_banned from players where user_id = $1`, [uid]);
        const me = meRes.rows[0];
        if (me?.is_banned) {
          return sendJson({ ok: false, error: 'account_banned' }, 403);
        }
        const recentChat = await db.query<{ created_at: string }>(
          `select created_at from chat_messages where user_id = $1 order by id desc limit 1`,
          [uid]
        );
        if (recentChat.rows[0]?.created_at) {
          const lastMs = Date.parse(recentChat.rows[0].created_at);
          if (Number.isFinite(lastMs) && Date.now() - lastMs < 1_000) {
            return sendJson({ ok: false, error: 'rate_limited' }, 429);
          }
        }
        const clanTag = channel === 'clan' ? (me?.syndicate_tag || '').trim().toUpperCase().slice(0, 6) : '';
        if (channel === 'clan' && !clanTag) {
          return sendJson({ ok: false, error: 'not_in_clan' }, 403);
        }

        if (channel === 'clan' && clanTag) {
          const cRes = await db.query<{
            founder_user_id: string;
            role_labels: unknown;
            member_roles: unknown;
          }>(`select founder_user_id, role_labels, member_roles from clans where tag = $1`, [clanTag]);
          const ci = cRes.rows[0];
          if (ci) {
            const rId = getMemberRoleFromClan(String(ci.founder_user_id || ''), ci.member_roles, String(uid));
            cleanRole = getRoleDisplayTitles(rId, sanitizeRoleLabels(ci.role_labels)).roleRu;
          }
        }

        const saveRes = await db.query<{ state: Record<string, unknown> | null }>(
          `select state from saves where user_id = $1`,
          [uid]
        );
        const messageFrameId = resolveVerifiedMessageFrameId(saveRes.rows[0]?.state);

        const inserted = await db.query<{
          id: number;
          sender_name: string;
          avatar: string;
          role: string | null;
          text: string;
          message_frame_id: string | null;
          created_at: string;
        }>(
          `insert into chat_messages (channel, clan_tag, user_id, sender_name, avatar, role, text, message_frame_id)
           values ($1, $2, $3, $4, $5, $6, $7, $8)
           returning id, sender_name, avatar, role, text, message_frame_id, created_at`,
          [
            channel,
            clanTag,
            uid,
            (me?.display_name || 'CryptoBum').slice(0, 48),
            (me?.avatar || '👤').slice(0, 64),
            cleanRole,
            cleanText,
            messageFrameId,
          ]
        );
        const row = inserted.rows[0];
        return sendJson({
          ok: true,
          message: {
            id: `srv_${row.id}`,
            userId: String(uid),
            sender: row.sender_name,
            avatar: row.avatar,
            role: row.role || undefined,
            text: row.text,
            messageFrameId: row.message_frame_id || 'msg_default',
            createdAt: row.created_at,
            isSelf: true,
          },
        });
      }

      if (path === '/api/player' && req.method === 'GET') {
        const uid = authUserId(req);
        if (!uid) return sendJson({ error: 'unauthorized' }, 401);

        const targetId = Number(url.searchParams.get('id') || 0);
        if (!Number.isSafeInteger(targetId) || targetId <= 0) {
          return sendJson({ error: 'invalid_player_id' }, 400);
        }

        const pRes = await db.query<{
          user_id: string;
          display_name: string;
          avatar: string | null;
          net_worth: number;
          season_points: number;
          season_number: number;
          syndicate_tag: string | null;
          created_at: string;
          updated_at: string;
        }>(
          `select user_id, display_name, avatar, net_worth, season_points, season_number, syndicate_tag, created_at, updated_at
           from players where user_id = $1`,
          [targetId]
        );
        const player = pRes.rows[0];
        if (!player) return sendJson({ error: 'player_not_found' }, 404);

        const sRes = await db.query<{ state: Record<string, unknown> }>(
          `select state from saves where user_id = $1`,
          [targetId]
        );
        const snap = sRes.rows[0]?.state ?? null;
        const isSelf = String(player.user_id) === String(uid);
        const isHidden = Boolean(snap?.profileHidden) && !isSelf;
        if (isHidden) {
          return sendJson({
            profile: {
              id: String(player.user_id),
              nick: 'Скрытый трейдер',
              avatar: '🕵️',
              tag: '',
              syndicateId: 'none',
              customSyndicate: null,
              cosmeticId: 'cos_none',
              isSelf: false,
              hidden: true,
              isOnline: false,
              lastSeenAt: null,
              seasonPoints: Number(player.season_points || 0),
              seasonNumber: Number(player.season_number || 1),
              netWorth: 0,
              peakNetWorth: 0,
              day: 1,
              housingId: 'h_street',
              carId: 'c_none',
              tradesCount: 0,
              futuresOpened: 0,
              p2pDealsCount: 0,
              achievementsCount: 0,
              loginStreak: 0,
              dailyTournamentWins: 0,
              seasonMedals: [],
              joinedAt: player.created_at || null,
            },
          });
        }

        const updatedMs = player.updated_at ? Date.parse(player.updated_at) : 0;
        const isOnline = Boolean(updatedMs && Date.now() - updatedMs <= 60_000);
        const statsObj =
          snap?.stats && typeof snap.stats === 'object' ? (snap.stats as Record<string, unknown>) : {};
        const upgradesObj =
          snap?.upgrades && typeof snap.upgrades === 'object' ? (snap.upgrades as Record<string, unknown>) : {};
        const achievementsCount = Object.keys(upgradesObj).filter(
          (k) => k.startsWith('ach_') && Boolean(upgradesObj[k])
        ).length;
        const netWorth = Math.max(0, Math.round(Number(player.net_worth || 0) * 100) / 100);
        const peakNetWorth = Math.max(netWorth, Math.round(Number(snap?.peakNetWorth || netWorth) * 100) / 100);

        return sendJson({
          profile: {
            id: String(player.user_id),
            nick: player.display_name || 'CryptoBum',
            avatar: player.avatar || '👤',
            tag: player.syndicate_tag || '',
            syndicateId: typeof snap?.syndicateId === 'string' ? snap.syndicateId.slice(0, 32) : 'none',
            customSyndicate: null,
            cosmeticId:
              typeof snap?.equippedCosmeticId === 'string' ? snap.equippedCosmeticId.slice(0, 32) : 'cos_none',
            isSelf,
            hidden: false,
            isOnline,
            lastSeenAt: player.updated_at || null,
            seasonPoints: Number(player.season_points || 0),
            seasonNumber: Number(player.season_number || 1),
            netWorth,
            peakNetWorth,
            day: Math.max(1, Math.trunc(Number(snap?.day) || 1)),
            housingId: typeof snap?.housingId === 'string' ? snap.housingId.slice(0, 32) : 'h_street',
            carId: typeof snap?.carId === 'string' ? snap.carId.slice(0, 32) : 'c_none',
            tradesCount: Math.max(0, Math.trunc(Number(statsObj.tradesCount) || 0)),
            futuresOpened: Math.max(0, Math.trunc(Number(statsObj.futuresOpened) || 0)),
            p2pDealsCount: Math.max(0, Math.trunc(Number(statsObj.p2pDealsCount) || 0)),
            achievementsCount,
            loginStreak: Math.max(0, Math.trunc(Number(snap?.loginStreak) || 0)),
            dailyTournamentWins: Math.max(0, Math.trunc(Number(snap?.dailyTournamentWins) || 0)),
            seasonMedals: [],
            joinedAt: player.created_at || null,
          },
        });
      }

      if (path === '/api/clans' && req.method === 'GET') {
        const uid = authUserId(req);
        if (!uid) return sendJson({ error: 'unauthorized' }, 401);

        const clanRes = await db.query<{
          tag: string;
          name: string;
          icon: string;
          motto: string;
          founder_user_id: string;
          founder_name: string;
          role_labels: unknown;
          created_at: string;
        }>(
          `select tag, name, icon, motto, founder_user_id, founder_name, role_labels, created_at
           from clans order by created_at desc limit 100`
        );

        const membersRes = await db.query<{
          user_id: string;
          season_points: number;
          syndicate_tag: string;
          updated_at: string;
          state: Record<string, unknown> | null;
        }>(
          `select p.user_id, p.season_points, p.syndicate_tag, p.updated_at, s.state
           from players p
           left join saves s on s.user_id = p.user_id
           where p.syndicate_tag is not null and p.is_banned = false`
        );

        const nowMs = Date.now();
        const statsMap = new Map<string, { members: number; onlineCount: number; teamPnl: number; totalPoints: number; maxXp: number }>();
        for (const m of membersRes.rows) {
          const tag = (m.syndicate_tag || '').trim().toUpperCase().slice(0, 4);
          if (!tag) continue;
          const prev = statsMap.get(tag) || { members: 0, onlineCount: 0, teamPnl: 0, totalPoints: 0, maxXp: 0 };
          const updatedMs = m.updated_at ? Date.parse(m.updated_at) : 0;
          const isOnline = Boolean(updatedMs && nowMs - updatedMs <= 60_000);
          const dailyPnl = Number(m.state?.dailyTournamentPnl || 0);
          const memberXp = Math.max(0, Number(m.state?.clanXp || 0));
          statsMap.set(tag, {
            members: prev.members + 1,
            onlineCount: prev.onlineCount + (isOnline ? 1 : 0),
            teamPnl: Math.round((prev.teamPnl + (Number.isFinite(dailyPnl) ? dailyPnl : 0)) * 100) / 100,
            totalPoints: prev.totalPoints + Math.max(0, Math.round(Number(m.season_points || 0))),
            maxXp: Math.max(prev.maxXp, memberXp),
          });
        }

        const clans = clanRes.rows
          .map((c) => {
            const st = statsMap.get(c.tag) || { members: 0, onlineCount: 0, teamPnl: 0, totalPoints: 0, maxXp: 0 };
            const level = getClanLevelFromXp(st.maxXp);
            const maxMembers = getClanMaxMembers(level);
            return {
              tag: c.tag,
              name: c.name,
              icon: c.icon,
              motto: c.motto,
              founderUserId: String(c.founder_user_id),
              founderName: c.founder_name,
              roleLabels: sanitizeRoleLabels(c.role_labels),
              createdAt: c.created_at,
              level,
              maxMembers,
              ...st,
            };
          })
          .sort((a, b) => b.teamPnl - a.teamPnl || b.members - a.members || b.totalPoints - a.totalPoints);

        return sendJson({ clans });
      }

      if (path === '/api/clan-roster' && req.method === 'GET') {
        const uid = authUserId(req);
        if (!uid) return sendJson({ error: 'unauthorized' }, 401);

        const meRes = await db.query<{ syndicate_tag: string | null }>(
          `select syndicate_tag from players where user_id = $1`,
          [uid]
        );
        const myTag = (meRes.rows[0]?.syndicate_tag || '').trim().toUpperCase().slice(0, 4);
        const requestedTag = (url.searchParams.get('tag') || '').trim().toUpperCase().slice(0, 4);
        const clanTag = requestedTag || myTag;
        if (!clanTag) return sendJson({ members: [], myTag: '', isMember: false });

        const clanInfoRes = await db.query<{
          founder_user_id: string;
          motto: string;
          icon: string;
          role_labels: unknown;
          member_roles: unknown;
        }>(
          `select founder_user_id, motto, icon, role_labels, member_roles from clans where tag = $1`,
          [clanTag]
        );
        const clanInfo = clanInfoRes.rows[0];
        const founderId = clanInfo?.founder_user_id ? String(clanInfo.founder_user_id) : '';
        const roleLabels = sanitizeRoleLabels(clanInfo?.role_labels);
        const memberRoles = clanInfo?.member_roles || {};

        const memRes = await db.query<{
          user_id: string;
          display_name: string;
          avatar: string | null;
          updated_at: string;
          state: Record<string, unknown> | null;
        }>(
          `select p.user_id, p.display_name, p.avatar, p.updated_at, s.state
           from players p
           left join saves s on s.user_id = p.user_id
           where p.syndicate_tag = $1 and p.is_banned = false
           limit 100`,
          [clanTag]
        );

        const nowMs = Date.now();
        let maxXp = 0;
        let deputyCount = 0;
        let officerCount = 0;
        const currentRoles = (clanInfo?.member_roles && typeof clanInfo.member_roles === 'object' && !Array.isArray(clanInfo.member_roles))
          ? (clanInfo.member_roles as Record<string, string>)
          : {};
        for (const r of Object.values(currentRoles)) {
          if (r === 'deputy') deputyCount++;
          if (r === 'officer') officerCount++;
        }

        const members = memRes.rows
          .map((m) => {
            const isPlayer = String(m.user_id) === String(uid);
            const hidden = Boolean(m.state?.profileHidden) && !isPlayer;
            const isFounder = founderId ? String(m.user_id) === founderId : false;
            const roleId: ClanRoleId = isFounder
              ? 'leader'
              : getMemberRoleFromClan(founderId, memberRoles, String(m.user_id));
            const { roleRu, roleEn } = getRoleDisplayTitles(roleId, roleLabels);
            const contrib = Math.max(0, Math.round(Number(m.state?.clanContribTotal || 0)));
            const dailyPnl = Number(m.state?.dailyTournamentPnl || 0);
            const updatedMs = m.updated_at ? Date.parse(m.updated_at) : 0;
            const isOnline = Boolean(updatedMs && nowMs - updatedMs <= 60_000);
            const xp = Math.max(0, Number(m.state?.clanXp || 0));
            if (xp > maxXp) maxXp = xp;

            return {
              id: String(m.user_id),
              nick: hidden ? 'Скрытый трейдер' : m.display_name || 'CryptoBum',
              avatar: hidden ? '🕵️' : m.avatar || '👤',
              roleId,
              roleRu,
              roleEn,
              contrib,
              dailyPnl: Number.isFinite(dailyPnl) ? Math.round(dailyPnl * 100) / 100 : 0,
              isPlayer,
              isOnline: hidden ? false : isOnline,
              isFounder,
              hidden,
            };
          })
          .sort(
            (a, b) =>
              CLAN_ROLE_RANK[b.roleId] - CLAN_ROLE_RANK[a.roleId] ||
              b.dailyPnl - a.dailyPnl ||
              b.contrib - a.contrib
          );

        const clanLevel = getClanLevelFromXp(maxXp);
        const maxMembers = getClanMaxMembers(clanLevel);
        const isMember = myTag === clanTag;
        const myRole = isMember ? getMemberRoleFromClan(founderId, memberRoles, String(uid)) : undefined;

        return sendJson({
          members,
          clanMotto: clanInfo?.motto || '',
          clanIcon: clanInfo?.icon || '⚔️',
          roleLabels,
          myRole,
          myTag,
          isMember,
          clanLevel,
          clanXp: maxXp,
          maxMembers,
          deputyCount,
          officerCount,
          deputyLimit: CLAN_ROLE_LIMITS.deputy,
          officerLimit: CLAN_ROLE_LIMITS.officer,
        });
      }

      if (path === '/api/clans/create' && req.method === 'POST') {
        const uid = authUserId(req);
        if (!uid) return sendJson({ error: 'unauthorized' }, 401);

        const body = await readJson(req, 2_048);
        if (!body) return sendJson({ ok: false, error: 'invalid_request' }, 400);

        const tag = (typeof body.tag === 'string' ? body.tag : '')
          .replace(/[^A-Z0-9А-ЯЁ]/gi, '')
          .toUpperCase()
          .slice(0, 4);
        const name = (typeof body.name === 'string' ? body.name : '').trim().slice(0, 20);
        const icon = (typeof body.icon === 'string' ? body.icon : '⚔️').trim().slice(0, 8) || '⚔️';
        const motto = (typeof body.motto === 'string' ? body.motto : '')
          .replace(/[\u0000-\u001F\u007F]/g, ' ')
          .trim()
          .slice(0, 120);
        if (tag.length < 2 || name.length < 2) return sendJson({ ok: false, error: 'invalid_clan_fields' }, 400);

        const meRes = await db.query<{ display_name: string; syndicate_tag: string | null; is_banned: boolean }>(
          `select display_name, syndicate_tag, is_banned from players where user_id = $1`,
          [uid]
        );
        if (meRes.rows[0]?.is_banned) return sendJson({ ok: false, error: 'account_banned' }, 403);
        if ((meRes.rows[0]?.syndicate_tag || '').trim()) {
          return sendJson({ ok: false, error: 'already_in_clan' }, 409);
        }
        const existing = await db.query<{ tag: string }>(`select tag from clans where tag = $1`, [tag]);
        if (existing.rows.length > 0) return sendJson({ ok: false, error: 'tag_taken' }, 409);

        const founderName = (meRes.rows[0]?.display_name || 'CryptoBum').slice(0, 48);

        const insRes = await db.query<{ created_at: string }>(
          `insert into clans (tag, name, icon, motto, founder_user_id, founder_name, role_labels, member_roles)
           values ($1, $2, $3, $4, $5, $6, '{}'::jsonb, '{}'::jsonb)
           returning created_at`,
          [tag, name, icon, motto, uid, founderName]
        );
        await db.query(`update players set syndicate_tag = $2 where user_id = $1`, [uid, tag]);

        return sendJson({
          ok: true,
          clan: {
            tag,
            name,
            icon,
            motto,
            founderUserId: String(uid),
            founderName,
            roleLabels: {},
            members: 1,
            onlineCount: 1,
            teamPnl: 0,
            totalPoints: 0,
            createdAt: insRes.rows[0]?.created_at || new Date().toISOString(),
          },
        });
      }

      if (path === '/api/clans/join' && req.method === 'POST') {
        const uid = authUserId(req);
        if (!uid) return sendJson({ error: 'unauthorized' }, 401);
        const banRes = await db.query<{ syndicate_tag: string | null; is_banned: boolean }>(
          `select syndicate_tag, is_banned from players where user_id = $1`,
          [uid]
        );
        if (banRes.rows[0]?.is_banned) return sendJson({ ok: false, error: 'account_banned' }, 403);
        if ((banRes.rows[0]?.syndicate_tag || '').trim()) {
          return sendJson({ ok: false, error: 'already_in_clan' }, 409);
        }
        const body = await readJson(req, 1_024);
        const tag = (typeof body?.tag === 'string' ? body.tag : '')
          .replace(/[^A-Z0-9А-ЯЁ]/gi, '')
          .toUpperCase()
          .slice(0, 4);
        if (tag.length < 2) return sendJson({ ok: false, error: 'invalid_tag' }, 400);

        const clanRes = await db.query<{
          tag: string;
          name: string;
          icon: string;
          motto: string;
          founder_user_id: string;
          founder_name: string;
          role_labels: unknown;
          created_at: string;
        }>(
          `select tag, name, icon, motto, founder_user_id, founder_name, role_labels, created_at from clans where tag = $1`,
          [tag]
        );
        const row = clanRes.rows[0];
        if (!row) return sendJson({ ok: false, error: 'clan_not_found' }, 404);

        const memCountRes = await db.query<{ count: number; max_xp: number | null }>(
          `select count(*)::int as count, max(coalesce((s.state->>'clanXp')::int, 0)) as max_xp
           from players p
           left join saves s on s.user_id = p.user_id
           where p.syndicate_tag = $1 and p.is_banned = false`,
          [row.tag]
        );
        const currentMembers = memCountRes.rows[0]?.count || 0;
        const clanXp = memCountRes.rows[0]?.max_xp || 0;
        const clanLevel = getClanLevelFromXp(clanXp);
        const maxMembers = getClanMaxMembers(clanLevel);
        if (currentMembers >= maxMembers) {
          return sendJson({ ok: false, error: 'clan_full', maxMembers, currentMembers }, 409);
        }

        await db.query(`update players set syndicate_tag = $2 where user_id = $1`, [uid, row.tag]);
        await db.query(
          `update clan_invites set status = 'accepted' where clan_tag = $1 and invitee_user_id = $2 and status = 'pending'`,
          [row.tag, uid]
        );
        return sendJson({
          ok: true,
          clan: {
            tag: row.tag,
            name: row.name,
            icon: row.icon,
            motto: row.motto,
            founderUserId: String(row.founder_user_id),
            founderName: row.founder_name,
            roleLabels: sanitizeRoleLabels(row.role_labels),
            members: currentMembers + 1,
            onlineCount: 1,
            teamPnl: 0,
            totalPoints: 0,
            createdAt: row.created_at,
          },
        });
      }

      if (path === '/api/clans/leave' && req.method === 'POST') {
        const uid = authUserId(req);
        if (!uid) return sendJson({ error: 'unauthorized' }, 401);
        const meRes = await db.query<{ syndicate_tag: string | null; is_banned: boolean }>(
          `select syndicate_tag, is_banned from players where user_id = $1`,
          [uid]
        );
        if (meRes.rows[0]?.is_banned) return sendJson({ ok: false, error: 'account_banned' }, 403);
        const prevTag = (meRes.rows[0]?.syndicate_tag || '').trim().toUpperCase().slice(0, 4);
        if (prevTag) {
          const cRes = await db.query<{ founder_user_id: string; founder_name: string; member_roles: unknown }>(
            `select founder_user_id, founder_name, member_roles from clans where tag = $1`,
            [prevTag]
          );
          const clanRow = cRes.rows[0];
          const isFounder = clanRow && String(clanRow.founder_user_id) === String(uid);

          if (isFounder) {
            const otherRes = await db.query<{
              user_id: string;
              display_name: string;
              season_points: number;
              balance: number;
              net_worth: number;
              state: Record<string, unknown> | null;
            }>(
              `select p.user_id, p.display_name, p.season_points, p.balance, p.net_worth, s.state
               from players p
               left join saves s on s.user_id = p.user_id
               where p.syndicate_tag = $1 and p.user_id != $2 and p.is_banned = false`,
              [prevTag, uid]
            );

            if (otherRes.rows.length === 0) {
              await db.query(`delete from clans where tag = $1`, [prevTag]);
              await db.query(`delete from clan_invites where clan_tag = $1`, [prevTag]);
            } else {
              const currentRoles =
                clanRow.member_roles && typeof clanRow.member_roles === 'object' && !Array.isArray(clanRow.member_roles)
                  ? { ...(clanRow.member_roles as Record<string, unknown>) }
                  : {};
              delete currentRoles[String(uid)];

              const candidates = otherRes.rows.map((cand) => {
                const targetUidStr = String(cand.user_id);
                const roleId = normalizeClanRole(currentRoles[targetUidStr]);
                const rank = CLAN_ROLE_RANK[roleId] || 1;
                const contrib = Math.max(0, Math.round(Number(cand.state?.clanContribTotal || 0)));
                const seasonPoints = Math.max(0, Math.round(Number(cand.season_points || 0)));
                const netWorth = Math.max(0, Math.round(Number(cand.net_worth || 0)));
                return {
                  ...cand,
                  roleId,
                  rank,
                  contrib,
                  seasonPoints,
                  netWorth,
                };
              });

              candidates.sort(
                (a, b) =>
                  b.rank - a.rank ||
                  b.contrib - a.contrib ||
                  b.seasonPoints - a.seasonPoints ||
                  b.netWorth - a.netWorth
              );

              const successor = candidates[0];
              delete currentRoles[String(successor.user_id)];

              await db.query(
                `update clans set founder_user_id = $2, founder_name = $3, member_roles = $4::jsonb where tag = $1`,
                [prevTag, successor.user_id, successor.display_name || 'CryptoBum', JSON.stringify(currentRoles)]
              );
            }
          } else if (clanRow?.member_roles && typeof clanRow.member_roles === 'object') {
            const nextRoles = { ...(clanRow.member_roles as Record<string, unknown>) };
            delete nextRoles[String(uid)];
            await db.query(`update clans set member_roles = $2::jsonb where tag = $1`, [prevTag, JSON.stringify(nextRoles)]);
          }
        }
        await db.query(`update players set syndicate_tag = null where user_id = $1`, [uid]);
        return sendJson({ ok: true });
      }

      if (path === '/api/clans/update' && req.method === 'POST') {
        const uid = authUserId(req);
        if (!uid) return sendJson({ error: 'unauthorized' }, 401);
        const body = await readJson(req, 2_048);
        if (!body) return sendJson({ ok: false, error: 'invalid_request' }, 400);

        const meRes = await db.query<{ syndicate_tag: string | null; is_banned: boolean; display_name: string }>(
          `select syndicate_tag, is_banned, display_name from players where user_id = $1`,
          [uid]
        );
        if (meRes.rows[0]?.is_banned) return sendJson({ ok: false, error: 'account_banned' }, 403);
        const clanTag = (meRes.rows[0]?.syndicate_tag || '').trim().toUpperCase().slice(0, 4);
        if (!clanTag) return sendJson({ ok: false, error: 'not_in_clan' }, 403);

        const cRes = await db.query<{
          icon: string;
          motto: string;
          founder_user_id: string;
          member_roles: unknown;
          role_labels: unknown;
        }>(`select icon, motto, founder_user_id, member_roles, role_labels from clans where tag = $1`, [clanTag]);
        const clanRow = cRes.rows[0];
        if (!clanRow) return sendJson({ ok: false, error: 'clan_not_found' }, 404);

        const myRole = getMemberRoleFromClan(String(clanRow.founder_user_id || ''), clanRow.member_roles, String(uid));
        if (myRole !== 'leader' && myRole !== 'deputy') return sendJson({ ok: false, error: 'forbidden' }, 403);

        const nextMotto =
          typeof body.motto === 'string'
            ? body.motto.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120)
            : clanRow.motto;
        const nextIcon =
          typeof body.icon === 'string' && myRole === 'leader' && body.icon.trim()
            ? body.icon.trim().slice(0, 8)
            : clanRow.icon;

        const nextLabels = sanitizeRoleLabels(clanRow.role_labels);
        if (typeof body.announcement === 'string') {
          const cleanAnn = body.announcement.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 180);
          if (cleanAnn) {
            nextLabels.__announcement = cleanAnn;
            nextLabels.__announcementBy = meRes.rows[0]?.display_name || 'Leader';
            nextLabels.__announcementAt = new Date().toISOString();
          } else {
            delete nextLabels.__announcement;
            delete nextLabels.__announcementBy;
            delete nextLabels.__announcementAt;
          }
        }

        if (Array.isArray(body.research)) {
          const cleanRes = Array.from(
            new Set(
              (body.research as unknown[])
                .filter((x): x is string => typeof x === 'string' && /^clan_[a-z0-9_]{2,24}$/.test(x))
                .slice(0, 15)
            )
          );
          if (cleanRes.length > 0) {
            nextLabels.__research = cleanRes;
          } else {
            delete nextLabels.__research;
          }
        }

        await db.query(`update clans set motto = $2, icon = $3, role_labels = $4::jsonb where tag = $1`, [
          clanTag,
          nextMotto,
          nextIcon,
          JSON.stringify(nextLabels),
        ]);
        return sendJson({ ok: true, motto: nextMotto, icon: nextIcon, roleLabels: nextLabels });
      }

      if (path === '/api/clans/kick' && req.method === 'POST') {
        const uid = authUserId(req);
        if (!uid) return sendJson({ error: 'unauthorized' }, 401);
        const body = await readJson(req, 1_024);
        const targetUserId = Number(body?.targetUserId || 0);
        if (!Number.isSafeInteger(targetUserId) || targetUserId <= 0 || targetUserId === uid) {
          return sendJson({ ok: false, error: 'invalid_target' }, 400);
        }

        const meRes = await db.query<{ syndicate_tag: string | null; is_banned: boolean }>(
          `select syndicate_tag, is_banned from players where user_id = $1`,
          [uid]
        );
        if (meRes.rows[0]?.is_banned) return sendJson({ ok: false, error: 'account_banned' }, 403);
        const clanTag = (meRes.rows[0]?.syndicate_tag || '').trim().toUpperCase().slice(0, 4);
        if (!clanTag) return sendJson({ ok: false, error: 'not_in_clan' }, 403);

        const cRes = await db.query<{ founder_user_id: string; member_roles: unknown }>(
          `select founder_user_id, member_roles from clans where tag = $1`,
          [clanTag]
        );
        const clanRow = cRes.rows[0];
        if (!clanRow) return sendJson({ ok: false, error: 'clan_not_found' }, 404);

        const founderId = String(clanRow.founder_user_id || '');
        if (String(targetUserId) === founderId) return sendJson({ ok: false, error: 'cannot_kick_leader' }, 403);

        const callerRole = getMemberRoleFromClan(founderId, clanRow.member_roles, String(uid));
        const targetRole = getMemberRoleFromClan(founderId, clanRow.member_roles, String(targetUserId));
        if (
          (callerRole !== 'leader' && callerRole !== 'deputy') ||
          CLAN_ROLE_RANK[callerRole] <= CLAN_ROLE_RANK[targetRole]
        ) {
          return sendJson({ ok: false, error: 'forbidden' }, 403);
        }

        const tRes = await db.query<{ syndicate_tag: string | null }>(
          `select syndicate_tag from players where user_id = $1`,
          [targetUserId]
        );
        if ((tRes.rows[0]?.syndicate_tag || '').trim().toUpperCase() !== clanTag) {
          return sendJson({ ok: false, error: 'not_in_same_clan' }, 404);
        }

        const nextRoles =
          clanRow.member_roles && typeof clanRow.member_roles === 'object' && !Array.isArray(clanRow.member_roles)
            ? { ...(clanRow.member_roles as Record<string, unknown>) }
            : {};
        delete nextRoles[String(targetUserId)];
        await db.query(`update clans set member_roles = $2::jsonb where tag = $1`, [clanTag, JSON.stringify(nextRoles)]);
        await db.query(`update players set syndicate_tag = null where user_id = $1`, [targetUserId]);

        const tSave = await db.query<{ state: Record<string, unknown> | null }>(
          `select state from saves where user_id = $1`,
          [targetUserId]
        );
        if (tSave.rows[0]?.state && typeof tSave.rows[0].state === 'object') {
          const nextState = {
            ...tSave.rows[0].state,
            syndicateId: '',
            customSyndicate: null,
            clanXp: 0,
            clanTreasury: 0,
            clanContribTotal: 0,
            clanUpgrades: {},
            clanChatMessages: [],
            unreadClanChat: false,
          };
          await db.query(`update saves set state = $2::jsonb, updated_at = now() where user_id = $1`, [
            targetUserId,
            JSON.stringify(nextState),
          ]);
        }
        return sendJson({ ok: true });
      }

      if (path === '/api/clans/role' && req.method === 'POST') {
        const uid = authUserId(req);
        if (!uid) return sendJson({ error: 'unauthorized' }, 401);
        const body = await readJson(req, 1_024);
        const targetUserId = Number(body?.targetUserId || 0);
        const nextRoleRaw = String(body?.role || '').trim() as ClanRoleId;
        if (
          !Number.isSafeInteger(targetUserId) ||
          targetUserId <= 0 ||
          targetUserId === uid ||
          !VALID_ASSIGNABLE_ROLES.has(nextRoleRaw)
        ) {
          return sendJson({ ok: false, error: 'invalid_role_payload' }, 400);
        }

        const meRes = await db.query<{ syndicate_tag: string | null; is_banned: boolean }>(
          `select syndicate_tag, is_banned from players where user_id = $1`,
          [uid]
        );
        if (meRes.rows[0]?.is_banned) return sendJson({ ok: false, error: 'account_banned' }, 403);
        const clanTag = (meRes.rows[0]?.syndicate_tag || '').trim().toUpperCase().slice(0, 4);
        if (!clanTag) return sendJson({ ok: false, error: 'not_in_clan' }, 403);

        const cRes = await db.query<{ founder_user_id: string; member_roles: unknown }>(
          `select founder_user_id, member_roles from clans where tag = $1`,
          [clanTag]
        );
        const clanRow = cRes.rows[0];
        if (!clanRow) return sendJson({ ok: false, error: 'clan_not_found' }, 404);

        const founderId = String(clanRow.founder_user_id || '');
        if (String(targetUserId) === founderId) return sendJson({ ok: false, error: 'cannot_change_leader' }, 403);

        const callerRole = getMemberRoleFromClan(founderId, clanRow.member_roles, String(uid));
        const targetRole = getMemberRoleFromClan(founderId, clanRow.member_roles, String(targetUserId));
        if (
          (callerRole !== 'leader' && callerRole !== 'deputy') ||
          CLAN_ROLE_RANK[callerRole] <= CLAN_ROLE_RANK[targetRole] ||
          CLAN_ROLE_RANK[callerRole] <= CLAN_ROLE_RANK[nextRoleRaw]
        ) {
          return sendJson({ ok: false, error: 'forbidden' }, 403);
        }

        const tRes = await db.query<{ syndicate_tag: string | null }>(
          `select syndicate_tag from players where user_id = $1`,
          [targetUserId]
        );
        if ((tRes.rows[0]?.syndicate_tag || '').trim().toUpperCase() !== clanTag) {
          return sendJson({ ok: false, error: 'not_in_same_clan' }, 404);
        }

        const nextRoles =
          clanRow.member_roles && typeof clanRow.member_roles === 'object' && !Array.isArray(clanRow.member_roles)
            ? { ...(clanRow.member_roles as Record<string, unknown>) }
            : {};

        if (nextRoleRaw === 'deputy') {
          let deputyCount = 0;
          for (const [mId, r] of Object.entries(nextRoles)) {
            if (String(mId) !== String(targetUserId) && r === 'deputy') {
              deputyCount++;
            }
          }
          if (deputyCount >= CLAN_ROLE_LIMITS.deputy) {
            return sendJson({ ok: false, error: 'deputy_limit_reached', max: CLAN_ROLE_LIMITS.deputy }, 409);
          }
        } else if (nextRoleRaw === 'officer') {
          let officerCount = 0;
          for (const [mId, r] of Object.entries(nextRoles)) {
            if (String(mId) !== String(targetUserId) && r === 'officer') {
              officerCount++;
            }
          }
          if (officerCount >= CLAN_ROLE_LIMITS.officer) {
            return sendJson({ ok: false, error: 'officer_limit_reached', max: CLAN_ROLE_LIMITS.officer }, 409);
          }
        }

        if (nextRoleRaw === 'member') delete nextRoles[String(targetUserId)];
        else nextRoles[String(targetUserId)] = nextRoleRaw;

        await db.query(`update clans set member_roles = $2::jsonb where tag = $1`, [clanTag, JSON.stringify(nextRoles)]);
        return sendJson({ ok: true, role: nextRoleRaw });
      }

      if (path === '/api/clans/transfer-leader' && req.method === 'POST') {
        const uid = authUserId(req);
        if (!uid) return sendJson({ error: 'unauthorized' }, 401);
        const body = await readJson(req, 1_024);
        const targetUserId = Number(body?.targetUserId || 0);
        if (!Number.isSafeInteger(targetUserId) || targetUserId <= 0 || targetUserId === uid) {
          return sendJson({ ok: false, error: 'invalid_target' }, 400);
        }

        const meRes = await db.query<{ syndicate_tag: string | null; is_banned: boolean; display_name: string }>(
          `select syndicate_tag, is_banned, display_name from players where user_id = $1`,
          [uid]
        );
        if (meRes.rows[0]?.is_banned) return sendJson({ ok: false, error: 'account_banned' }, 403);
        const clanTag = (meRes.rows[0]?.syndicate_tag || '').trim().toUpperCase().slice(0, 4);
        if (!clanTag) return sendJson({ ok: false, error: 'not_in_clan' }, 403);

        const cRes = await db.query<{ founder_user_id: string; member_roles: unknown }>(
          `select founder_user_id, member_roles from clans where tag = $1`,
          [clanTag]
        );
        const clanRow = cRes.rows[0];
        if (!clanRow) return sendJson({ ok: false, error: 'clan_not_found' }, 404);
        if (String(clanRow.founder_user_id || '') !== String(uid)) {
          return sendJson({ ok: false, error: 'leader_only' }, 403);
        }

        const tRes = await db.query<{ user_id: string; syndicate_tag: string | null; is_banned: boolean; display_name: string }>(
          `select user_id, syndicate_tag, is_banned, display_name from players where user_id = $1`,
          [targetUserId]
        );
        const targetRow = tRes.rows[0];
        if (!targetRow || (targetRow.syndicate_tag || '').trim().toUpperCase() !== clanTag) {
          return sendJson({ ok: false, error: 'not_in_same_clan' }, 404);
        }
        if (targetRow.is_banned) return sendJson({ ok: false, error: 'target_banned' }, 403);

        const nextRoles =
          clanRow.member_roles && typeof clanRow.member_roles === 'object' && !Array.isArray(clanRow.member_roles)
            ? { ...(clanRow.member_roles as Record<string, unknown>) }
            : {};
        delete nextRoles[String(targetUserId)];

        let deputyKeys = Object.entries(nextRoles)
          .filter(([mId, r]) => String(mId) !== String(uid) && r === 'deputy')
          .map(([mId]) => mId);
        if (deputyKeys.length >= CLAN_ROLE_LIMITS.deputy) {
          const demoteKey = deputyKeys[deputyKeys.length - 1];
          nextRoles[demoteKey] = 'officer';
        }
        nextRoles[String(uid)] = 'deputy';

        await db.query(
          `update clans set founder_user_id = $2, founder_name = $3, member_roles = $4::jsonb where tag = $1`,
          [clanTag, targetUserId, targetRow.display_name || 'CryptoBum', JSON.stringify(nextRoles)]
        );

        return sendJson({
          ok: true,
          newLeaderId: String(targetUserId),
          newLeaderName: targetRow.display_name,
        });
      }

      if (path === '/api/clans/role-names' && req.method === 'POST') {
        const uid = authUserId(req);
        if (!uid) return sendJson({ error: 'unauthorized' }, 401);
        const body = await readJson(req, 2_048);
        if (!body || typeof body.roleLabels !== 'object' || Array.isArray(body.roleLabels)) {
          return sendJson({ ok: false, error: 'invalid_request' }, 400);
        }

        const meRes = await db.query<{ syndicate_tag: string | null; is_banned: boolean }>(
          `select syndicate_tag, is_banned from players where user_id = $1`,
          [uid]
        );
        if (meRes.rows[0]?.is_banned) return sendJson({ ok: false, error: 'account_banned' }, 403);
        const clanTag = (meRes.rows[0]?.syndicate_tag || '').trim().toUpperCase().slice(0, 4);
        if (!clanTag) return sendJson({ ok: false, error: 'not_in_clan' }, 403);

        const cRes = await db.query<{ founder_user_id: string; role_labels: unknown }>(
          `select founder_user_id, role_labels from clans where tag = $1`,
          [clanTag]
        );
        const clanRow = cRes.rows[0];
        if (!clanRow) return sendJson({ ok: false, error: 'clan_not_found' }, 404);
        if (String(clanRow.founder_user_id || '') !== String(uid)) {
          return sendJson({ ok: false, error: 'leader_only' }, 403);
        }

        const existingLabels = sanitizeRoleLabels(clanRow.role_labels);
        const cleanLabels = sanitizeRoleLabels(body.roleLabels);
        if (existingLabels.__announcement && cleanLabels.__announcement === undefined) {
          cleanLabels.__announcement = existingLabels.__announcement;
          cleanLabels.__announcementBy = existingLabels.__announcementBy;
          cleanLabels.__announcementAt = existingLabels.__announcementAt;
        }
        if (existingLabels.__research && cleanLabels.__research === undefined) {
          cleanLabels.__research = existingLabels.__research;
        }
        await db.query(`update clans set role_labels = $2::jsonb where tag = $1`, [clanTag, JSON.stringify(cleanLabels)]);
        return sendJson({ ok: true, roleLabels: cleanLabels });
      }

      if (path === '/api/clans/invite' && req.method === 'POST') {
        const uid = authUserId(req);
        if (!uid) return sendJson({ error: 'unauthorized' }, 401);
        const body = await readJson(req, 1_024);
        const targetUserId = Number(body?.targetUserId || 0);
        if (!Number.isSafeInteger(targetUserId) || targetUserId <= 0 || targetUserId === uid) {
          return sendJson({ ok: false, error: 'invalid_target' }, 400);
        }

        const meRes = await db.query<{ syndicate_tag: string | null; is_banned: boolean }>(
          `select syndicate_tag, is_banned from players where user_id = $1`,
          [uid]
        );
        if (meRes.rows[0]?.is_banned) return sendJson({ ok: false, error: 'account_banned' }, 403);
        const clanTag = (meRes.rows[0]?.syndicate_tag || '').trim().toUpperCase().slice(0, 4);
        if (!clanTag) return sendJson({ ok: false, error: 'not_in_clan' }, 403);

        const cRes = await db.query<{ founder_user_id: string; member_roles: unknown }>(
          `select founder_user_id, member_roles from clans where tag = $1`,
          [clanTag]
        );
        const clanRow = cRes.rows[0];
        if (!clanRow) return sendJson({ ok: false, error: 'clan_not_found' }, 404);

        const callerRole = getMemberRoleFromClan(String(clanRow.founder_user_id || ''), clanRow.member_roles, String(uid));
        if (CLAN_ROLE_RANK[callerRole] < CLAN_ROLE_RANK.officer) {
          return sendJson({ ok: false, error: 'forbidden' }, 403);
        }

        const memCountRes = await db.query<{ count: number; max_xp: number | null }>(
          `select count(*)::int as count, max(coalesce((s.state->>'clanXp')::int, 0)) as max_xp
           from players p
           left join saves s on s.user_id = p.user_id
           where p.syndicate_tag = $1 and p.is_banned = false`,
          [clanTag]
        );
        const currentMembers = memCountRes.rows[0]?.count || 0;
        const clanXp = memCountRes.rows[0]?.max_xp || 0;
        const clanLevel = getClanLevelFromXp(clanXp);
        const maxMembers = getClanMaxMembers(clanLevel);
        if (currentMembers >= maxMembers) {
          return sendJson({ ok: false, error: 'clan_full', maxMembers, currentMembers }, 409);
        }

        const tRes = await db.query<{ user_id: string; syndicate_tag: string | null }>(
          `select user_id, syndicate_tag from players where user_id = $1`,
          [targetUserId]
        );
        if (tRes.rows.length === 0) return sendJson({ ok: false, error: 'player_not_found' }, 404);
        if ((tRes.rows[0].syndicate_tag || '').trim().length > 0) {
          return sendJson({ ok: false, error: 'already_in_clan' }, 409);
        }

        const existRes = await db.query<{ id: number }>(
          `select id from clan_invites where clan_tag = $1 and invitee_user_id = $2 and status = 'pending'`,
          [clanTag, targetUserId]
        );
        if (existRes.rows.length > 0) return sendJson({ ok: true, alreadyInvited: true });

        await db.query(
          `insert into clan_invites (clan_tag, inviter_user_id, invitee_user_id, status)
           values ($1, $2, $3, 'pending')`,
          [clanTag, uid, targetUserId]
        );
        return sendJson({ ok: true });
      }

      if (path === '/api/clans/invites' && req.method === 'GET') {
        const uid = authUserId(req);
        if (!uid) return sendJson({ error: 'unauthorized' }, 401);

        const res = await db.query<{
          id: number;
          clan_tag: string;
          clan_name: string;
          clan_icon: string;
          clan_motto: string;
          inviter_user_id: string;
          inviter_nick: string;
          created_at: string;
          members: number;
        }>(
          `select ci.id, ci.clan_tag, c.name as clan_name, c.icon as clan_icon, c.motto as clan_motto,
                  ci.inviter_user_id, coalesce(p.display_name, 'CryptoBum') as inviter_nick, ci.created_at,
                  (select count(*)::int from players pm where pm.syndicate_tag = ci.clan_tag) as members
           from clan_invites ci
           join clans c on c.tag = ci.clan_tag
           left join players p on p.user_id = ci.inviter_user_id
           where ci.invitee_user_id = $1 and ci.status = 'pending'
           order by ci.id desc
           limit 20`,
          [uid]
        );
        return sendJson({
          invites: res.rows.map((r) => ({
            id: String(r.id),
            clanTag: r.clan_tag,
            clanName: r.clan_name,
            clanIcon: r.clan_icon,
            clanMotto: r.clan_motto,
            members: Math.max(1, Number(r.members || 1)),
            inviterId: String(r.inviter_user_id),
            inviterNick: r.inviter_nick,
            createdAt: r.created_at,
          })),
        });
      }

      if (path === '/api/clans/invite/respond' && req.method === 'POST') {
        const uid = authUserId(req);
        if (!uid) return sendJson({ error: 'unauthorized' }, 401);
        const body = await readJson(req, 1_024);
        const inviteId = Number(body?.inviteId || 0);
        const accept = Boolean(body?.accept);
        if (!Number.isSafeInteger(inviteId) || inviteId <= 0) {
          return sendJson({ ok: false, error: 'invalid_invite_id' }, 400);
        }

        const invRes = await db.query<{ id: number; clan_tag: string; status: string }>(
          `select id, clan_tag, status from clan_invites where id = $1 and invitee_user_id = $2`,
          [inviteId, uid]
        );
        const invRow = invRes.rows[0];
        if (!invRow || invRow.status !== 'pending') {
          return sendJson({ ok: false, error: 'invite_not_found' }, 404);
        }

        if (!accept) {
          await db.query(`update clan_invites set status = 'declined' where id = $1`, [inviteId]);
          return sendJson({ ok: true });
        }

        const meRes = await db.query<{ syndicate_tag: string | null; is_banned: boolean }>(
          `select syndicate_tag, is_banned from players where user_id = $1`,
          [uid]
        );
        if (meRes.rows[0]?.is_banned) return sendJson({ ok: false, error: 'account_banned' }, 403);
        if ((meRes.rows[0]?.syndicate_tag || '').trim().length > 0) {
          return sendJson({ ok: false, error: 'already_in_clan' }, 409);
        }

        const cRes = await db.query<{
          tag: string;
          name: string;
          icon: string;
          motto: string;
          founder_user_id: string;
          founder_name: string;
          role_labels: unknown;
          created_at: string;
        }>(
          `select tag, name, icon, motto, founder_user_id, founder_name, role_labels, created_at from clans where tag = $1`,
          [invRow.clan_tag]
        );
        const clanRow = cRes.rows[0];
        if (!clanRow) {
          await db.query(`update clan_invites set status = 'declined' where id = $1`, [inviteId]);
          return sendJson({ ok: false, error: 'clan_not_found' }, 404);
        }

        const memCountRes = await db.query<{ count: number; max_xp: number | null }>(
          `select count(*)::int as count, max(coalesce((s.state->>'clanXp')::int, 0)) as max_xp
           from players p
           left join saves s on s.user_id = p.user_id
           where p.syndicate_tag = $1 and p.is_banned = false`,
          [clanRow.tag]
        );
        const currentMembers = memCountRes.rows[0]?.count || 0;
        const clanXp = memCountRes.rows[0]?.max_xp || 0;
        const clanLevel = getClanLevelFromXp(clanXp);
        const maxMembers = getClanMaxMembers(clanLevel);
        if (currentMembers >= maxMembers) {
          return sendJson({ ok: false, error: 'clan_full', maxMembers, currentMembers }, 409);
        }

        await db.query(`update players set syndicate_tag = $2 where user_id = $1`, [uid, clanRow.tag]);
        await db.query(`update clan_invites set status = 'accepted' where id = $1`, [inviteId]);
        await db.query(
          `update clan_invites set status = 'declined' where invitee_user_id = $1 and status = 'pending'`,
          [uid]
        );

        return sendJson({
          ok: true,
          clan: {
            tag: clanRow.tag,
            name: clanRow.name,
            icon: clanRow.icon,
            motto: clanRow.motto,
            founderUserId: String(clanRow.founder_user_id),
            founderName: clanRow.founder_name,
            roleLabels: sanitizeRoleLabels(clanRow.role_labels),
            members: currentMembers + 1,
            onlineCount: 1,
            teamPnl: 0,
            totalPoints: 0,
            createdAt: clanRow.created_at,
          },
        });
      }

      if (path === '/api/dm/threads' && req.method === 'GET') {
        const uid = authUserId(req);
        if (!uid) return sendJson({ error: 'unauthorized' }, 401);

        const dmRes = await db.query<{
          id: number;
          sender_user_id: string;
          recipient_user_id: string;
          text: string;
          read_at: string | null;
          created_at: string;
        }>(
          `select id, sender_user_id, recipient_user_id, text, read_at, created_at
           from direct_messages
           where sender_user_id = $1 or recipient_user_id = $1
           order by id desc
           limit 300`,
          [uid]
        );

        const threadMap = new Map<
          string,
          { peerId: string; lastText: string; lastAt: string; lastFromSelf: boolean; unreadCount: number }
        >();
        for (const row of dmRes.rows) {
          const isSelf = String(row.sender_user_id) === String(uid);
          const peerId = isSelf ? String(row.recipient_user_id) : String(row.sender_user_id);
          const existing = threadMap.get(peerId);
          if (!existing) {
            threadMap.set(peerId, {
              peerId,
              lastText: row.text,
              lastAt: row.created_at,
              lastFromSelf: isSelf,
              unreadCount: !isSelf && !row.read_at ? 1 : 0,
            });
          } else if (!isSelf && !row.read_at) {
            existing.unreadCount += 1;
          }
        }

        const peerIds = Array.from(threadMap.keys()).map((id) => Number(id));
        const peerMap = new Map<string, { nick: string; avatar: string; tag: string; isOnline: boolean }>();
        if (peerIds.length > 0) {
          const pRes = await db.query<{
            user_id: string;
            display_name: string;
            avatar: string | null;
            syndicate_tag: string | null;
            updated_at: string;
          }>(
            `select user_id, display_name, avatar, syndicate_tag, updated_at
             from players
             where user_id = any($1::bigint[])`,
            [peerIds]
          );
          const nowMs = Date.now();
          for (const p of pRes.rows) {
            const updatedMs = p.updated_at ? Date.parse(p.updated_at) : 0;
            peerMap.set(String(p.user_id), {
              nick: p.display_name || 'CryptoBum',
              avatar: p.avatar || '👤',
              tag: p.syndicate_tag || '',
              isOnline: Boolean(updatedMs && nowMs - updatedMs <= 60_000),
            });
          }
        }

        const threads = Array.from(threadMap.values()).map((t) => {
          const info = peerMap.get(t.peerId);
          return {
            peerId: t.peerId,
            nick: info?.nick || 'CryptoBum',
            avatar: info?.avatar || '👤',
            tag: info?.tag || '',
            isOnline: Boolean(info?.isOnline),
            lastText: t.lastText,
            lastAt: t.lastAt,
            lastFromSelf: t.lastFromSelf,
            unreadCount: t.unreadCount,
          };
        });
        const totalUnread = threads.reduce((sum, t) => sum + t.unreadCount, 0);
        return sendJson({ threads, totalUnread });
      }

      if (path === '/api/dm' && req.method === 'GET') {
        const uid = authUserId(req);
        if (!uid) return sendJson({ error: 'unauthorized' }, 401);

        const peerId = Number(url.searchParams.get('peerId') || 0);
        if (!Number.isSafeInteger(peerId) || peerId <= 0 || peerId === uid) {
          return sendJson({ error: 'invalid_peer_id' }, 400);
        }
        const rawLimit = Number(url.searchParams.get('limit') || 60);
        const limit = Math.max(1, Math.min(80, Number.isFinite(rawLimit) ? Math.trunc(rawLimit) : 60));

        const pRes = await db.query<{
          user_id: string;
          display_name: string;
          avatar: string | null;
          syndicate_tag: string | null;
          updated_at: string;
        }>(
          `select user_id, display_name, avatar, syndicate_tag, updated_at from players where user_id = $1`,
          [peerId]
        );
        const peerRow = pRes.rows[0];
        if (!peerRow) return sendJson({ error: 'player_not_found' }, 404);

        await db.query(
          `update direct_messages
           set read_at = now()
           where sender_user_id = $1 and recipient_user_id = $2 and read_at is null`,
          [peerId, uid]
        );

        const msgRes = await db.query<{
          id: number;
          sender_user_id: string;
          recipient_user_id: string;
          text: string;
          message_frame_id: string | null;
          read_at: string | null;
          created_at: string;
        }>(
          `select id, sender_user_id, recipient_user_id, text, message_frame_id, read_at, created_at
           from direct_messages
           where (sender_user_id = $1 and recipient_user_id = $2)
              or (sender_user_id = $2 and recipient_user_id = $1)
           order by id desc
           limit $3`,
          [uid, peerId, limit]
        );

        const updatedMs = peerRow.updated_at ? Date.parse(peerRow.updated_at) : 0;
        return sendJson({
          peer: {
            id: String(peerRow.user_id),
            nick: peerRow.display_name || 'CryptoBum',
            avatar: peerRow.avatar || '👤',
            tag: peerRow.syndicate_tag || '',
            isOnline: Boolean(updatedMs && Date.now() - updatedMs <= 60_000),
          },
          messages: msgRes.rows.reverse().map((row) => ({
            id: `dm_${row.id}`,
            senderId: String(row.sender_user_id),
            recipientId: String(row.recipient_user_id),
            text: row.text,
            messageFrameId:
              row.message_frame_id && ALLOWED_MESSAGE_FRAME_SET.has(row.message_frame_id)
                ? row.message_frame_id
                : 'msg_default',
            createdAt: row.created_at,
            readAt: row.read_at,
            isSelf: String(row.sender_user_id) === String(uid),
          })),
        });
      }

      if (path === '/api/dm' && req.method === 'POST') {
        const uid = authUserId(req);
        if (!uid) return sendJson({ error: 'unauthorized' }, 401);

        const body = await readJson(req, 2_048);
        if (!body) return sendJson({ ok: false, error: 'invalid_request' }, 400);

        const peerId = Number(body.peerId || 0);
        if (!Number.isSafeInteger(peerId) || peerId <= 0 || peerId === uid) {
          return sendJson({ ok: false, error: 'invalid_peer_id' }, 400);
        }

        const rawText = typeof body.text === 'string' ? body.text : '';
        const cleanText = rawText
          .replace(/[\u0000-\u001F\u007F]/g, ' ')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 280);
        if (!cleanText) return sendJson({ ok: false, error: 'empty_message' }, 400);

        const [senderRes, peerCheck] = await Promise.all([
          db.query<{ is_banned: boolean }>(`select is_banned from players where user_id = $1`, [uid]),
          db.query<{ user_id: string }>(`select user_id from players where user_id = $1`, [peerId]),
        ]);
        if (senderRes.rows[0]?.is_banned) {
          return sendJson({ ok: false, error: 'account_banned' }, 403);
        }
        if (peerCheck.rows.length === 0) {
          return sendJson({ ok: false, error: 'player_not_found' }, 404);
        }

        const recent = await db.query<{ created_at: string }>(
          `select created_at from direct_messages where sender_user_id = $1 order by id desc limit 1`,
          [uid]
        );
        if (recent.rows[0]?.created_at && Date.now() - Date.parse(recent.rows[0].created_at) < 800) {
          return sendJson({ ok: false, error: 'rate_limited' }, 429);
        }

        const saveRes = await db.query<{ state: Record<string, unknown> | null }>(
          `select state from saves where user_id = $1`,
          [uid]
        );
        const messageFrameId = resolveVerifiedMessageFrameId(saveRes.rows[0]?.state);

        const ins = await db.query<{
          id: number;
          sender_user_id: string;
          recipient_user_id: string;
          text: string;
          message_frame_id: string | null;
          read_at: string | null;
          created_at: string;
        }>(
          `insert into direct_messages (sender_user_id, recipient_user_id, text, message_frame_id)
           values ($1, $2, $3, $4)
           returning id, sender_user_id, recipient_user_id, text, message_frame_id, read_at, created_at`,
          [uid, peerId, cleanText, messageFrameId]
        );
        const row = ins.rows[0];
        return sendJson({
          ok: true,
          message: {
            id: `dm_${row.id}`,
            senderId: String(row.sender_user_id),
            recipientId: String(row.recipient_user_id),
            text: row.text,
            messageFrameId: row.message_frame_id || 'msg_default',
            createdAt: row.created_at,
            readAt: row.read_at,
            isSelf: true,
          },
        });
      }

      if (path === '/api/admin/players' && req.method === 'GET') {
        const uid = authUserId(req);
        if (!uid) return sendJson({ error: 'unauthorized' }, 401);
        if (!isAdminUser(uid)) return sendJson({ error: 'forbidden' }, 403);

        const rawQ = (url.searchParams.get('q') || '').trim();
        const numericQ = /^\d+$/.test(rawQ) ? Number(rawQ) : 0;

        const playersRes = Number.isSafeInteger(numericQ) && numericQ > 0
          ? await db.query<{
              user_id: string;
              username: string | null;
              display_name: string;
              avatar: string | null;
              balance: number;
              net_worth: number;
              season_points: number;
              syndicate_tag: string | null;
              cheat_strikes: number;
              cheat_reason: string | null;
              is_banned: boolean;
              score_verified: boolean;
              updated_at: string;
            }>(
              `select user_id, username, display_name, avatar, balance, net_worth, season_points, syndicate_tag,
                      cheat_strikes, cheat_reason, is_banned, score_verified, updated_at
               from players where user_id = $1 limit 5`,
              [numericQ]
            )
          : await db.query<{
              user_id: string;
              username: string | null;
              display_name: string;
              avatar: string | null;
              balance: number;
              net_worth: number;
              season_points: number;
              syndicate_tag: string | null;
              cheat_strikes: number;
              cheat_reason: string | null;
              is_banned: boolean;
              score_verified: boolean;
              updated_at: string;
            }>(
              `select user_id, username, display_name, avatar, balance, net_worth, season_points, syndicate_tag,
                      cheat_strikes, cheat_reason, is_banned, score_verified, updated_at
               from players order by updated_at desc limit 200`
            );

        const needle = rawQ.replace(/^@/, '').toLowerCase();
        const filtered = (Number.isSafeInteger(numericQ) && numericQ > 0
          ? playersRes.rows
          : playersRes.rows.filter((p) => {
              if (!needle) return true;
              return (
                String(p.user_id).includes(needle) ||
                (p.username || '').toLowerCase().includes(needle) ||
                (p.display_name || '').toLowerCase().includes(needle)
              );
            })
        ).slice(0, 30);

        const ids = filtered.map((r) => Number(r.user_id)).filter((n) => Number.isSafeInteger(n) && n > 0);
        const saveSummaryMap = new Map<
          number,
          { avatarsCount: number; cosmeticsCount: number; housingId: string; carId: string; vipActive: boolean; balance: number }
        >();
        if (ids.length > 0) {
          const saveRows = await db.query<{ user_id: string; state: Record<string, unknown> | null }>(
            `select user_id, state from saves where user_id = any($1::bigint[])`,
            [ids]
          );
          const nowMs = Date.now();
          for (const sr of saveRows.rows) {
            const st = sr.state && typeof sr.state === 'object' ? sr.state : {};
            const don = st.donate && typeof st.donate === 'object' ? (st.donate as Record<string, unknown>) : {};
            const boosts =
              don.activeBoosts && typeof don.activeBoosts === 'object'
                ? (don.activeBoosts as Record<string, number>)
                : {};
            saveSummaryMap.set(Number(sr.user_id), {
              avatarsCount: Array.isArray(st.unlockedAvatars) ? st.unlockedAvatars.length : 0,
              cosmeticsCount: Array.isArray(st.unlockedCosmetics) ? st.unlockedCosmetics.length : 0,
              housingId: typeof st.housingId === 'string' ? st.housingId : 'home_box',
              carId: typeof st.carId === 'string' ? st.carId : 'car_none',
              vipActive: Number(boosts.boost_vip_7d || 0) > nowMs,
              balance: Number.isFinite(Number(st.balance)) ? Number(st.balance) : 0,
            });
          }
        }

        const nowMs = Date.now();
        return sendJson({
          players: filtered.map((r) => {
            const sum = saveSummaryMap.get(Number(r.user_id));
            const updatedMs = r.updated_at ? Date.parse(r.updated_at) : 0;
            return {
              id: String(r.user_id),
              username: r.username || '',
              nick: r.display_name || 'CryptoBum',
              avatar: r.avatar || '👤',
              tag: r.syndicate_tag || '',
              balance: sum ? sum.balance : Number(r.balance || 0),
              netWorth: Number(r.net_worth || 0),
              seasonPoints: Number(r.season_points || 0),
              isOnline: Boolean(updatedMs && nowMs - updatedMs <= 60_000),
              updatedAt: r.updated_at || null,
              avatarsCount: sum?.avatarsCount ?? 0,
              cosmeticsCount: sum?.cosmeticsCount ?? 0,
              housingId: sum?.housingId ?? 'home_box',
              carId: sum?.carId ?? 'car_none',
              vipActive: Boolean(sum?.vipActive),
              cheatStrikes: Number(r.cheat_strikes || 0),
              cheatReason: r.cheat_reason || null,
              isBanned: Boolean(r.is_banned),
              scoreVerified: Boolean(r.score_verified),
            };
          }),
        });
      }

      if (path === '/api/admin/grant' && req.method === 'POST') {
        const uid = authUserId(req);
        if (!uid) return sendJson({ error: 'unauthorized' }, 401);
        if (!isAdminUser(uid)) return sendJson({ error: 'forbidden' }, 403);

        const body = await readJson(req, 16_000);
        if (!body) return sendJson({ ok: false, error: 'invalid_request' }, 400);

        const targetUserId = Number(body.targetUserId);
        if (!Number.isSafeInteger(targetUserId) || targetUserId <= 0) {
          return sendJson({ ok: false, error: 'invalid_target_user_id' }, 400);
        }

        const targetCheck = await db.query<{ user_id: string; syndicate_tag: string | null }>(
          `select user_id, syndicate_tag from players where user_id = $1`,
          [targetUserId]
        );
        if (targetCheck.rows.length === 0) {
          return sendJson({ ok: false, error: 'player_not_found' }, 404);
        }

        const existingSave = await db.query<{ state: Record<string, unknown> | null; coins: unknown }>(
          `select state, coins from saves where user_id = $1`,
          [targetUserId]
        );
        const isResetAccount = body.resetAccount === true;
        const applied = applyAdminGrantToSnapshot(
          existingSave.rows[0]?.state ?? null,
          body as any,
          Date.now()
        );
        if (!applied.ok) {
          return sendJson({ ok: false, error: applied.error }, 400);
        }

        const coinsJson = isResetAccount
          ? []
          : Array.isArray(existingSave.rows[0]?.coins)
            ? existingSave.rows[0].coins
            : [];
        await db.query(
          `insert into saves (user_id, state, coins, updated_at)
           values ($1, $2::jsonb, $3::jsonb, now())
           on conflict (user_id) do update set
             state = excluded.state, coins = excluded.coins, updated_at = now()`,
          [targetUserId, JSON.stringify(applied.state), JSON.stringify(coinsJson)]
        );

        if (isResetAccount) {
          const prevTag = (targetCheck.rows[0]?.syndicate_tag || '').trim().toUpperCase().slice(0, 4);
          if (prevTag) {
            const cRes = await db.query<{ member_roles: unknown }>(
              `select member_roles from clans where tag = $1`,
              [prevTag]
            );
            if (cRes.rows[0]?.member_roles && typeof cRes.rows[0].member_roles === 'object') {
              const nextRoles = { ...(cRes.rows[0].member_roles as Record<string, unknown>) };
              delete nextRoles[String(targetUserId)];
              await db.query(`update clans set member_roles = $2::jsonb where tag = $1`, [
                prevTag,
                JSON.stringify(nextRoles),
              ]);
            }
          }
          await db.query(
            `delete from clan_invites where invitee_user_id = $1 or inviter_user_id = $1`,
            [targetUserId]
          );
          const resetBal =
            typeof applied.state.balance === 'number' && Number.isFinite(applied.state.balance)
              ? applied.state.balance
              : 100;
          await db.query(
            `update players
             set avatar = '👤',
                 balance = $2,
                 net_worth = $2,
                 season_points = 0,
                 league_id = 'league_bronze',
                 syndicate_tag = null,
                 cheat_strikes = 0,
                 cheat_reason = null,
                 is_banned = false,
                 score_verified = true,
                 updated_at = now()
             where user_id = $1`,
            [targetUserId, resetBal]
          );
          return sendJson({ ok: true, targetUserId, state: applied.state, resetAccount: true });
        }

        const nextAvatar =
          typeof applied.state.avatar === 'string' && applied.state.avatar
            ? applied.state.avatar.slice(0, 64)
            : null;
        const nextBalance =
          typeof applied.state.balance === 'number' && Number.isFinite(applied.state.balance)
            ? applied.state.balance
            : null;
        const clearStrikes = Boolean(body.clearStrikes) || body.setBanned === false;
        const banSet = body.setBanned === true ? true : body.setBanned === false ? false : null;
        await db.query(
          `update players
           set avatar = coalesce($2, avatar),
               balance = coalesce($3, balance),
               cheat_strikes = case when $4 then 0 else cheat_strikes end,
               cheat_reason = case when $4 then null else cheat_reason end,
               is_banned = coalesce($5, is_banned),
               score_verified = case when $5 = true then false when $4 then true else score_verified end,
               updated_at = now()
           where user_id = $1`,
          [targetUserId, nextAvatar, nextBalance, clearStrikes, banSet]
        );

        return sendJson({ ok: true, targetUserId, state: applied.state });
      }

      if (path === '/api/support/my' && req.method === 'GET') {
        const uid = authUserId(req);
        if (!uid) return sendJson({ error: 'unauthorized' }, 401);

        const res = await db.query<Record<string, unknown>>(
          `select id, user_id, username, display_name, category, message, player_day, player_balance,
                  player_net_worth, status, admin_note, email_sent, email_target, email_error, created_at, updated_at
           from support_tickets where user_id = $1 order by created_at desc limit 12`,
          [uid]
        );
        let cooldownSecLeft = 0;
        const latest = res.rows[0];
        if (latest?.created_at) {
          const elapsed = Date.now() - Date.parse(String(latest.created_at));
          if (elapsed >= 0 && elapsed < DEV_SUPPORT_COOLDOWN_MS) {
            cooldownSecLeft = Math.ceil((DEV_SUPPORT_COOLDOWN_MS - elapsed) / 1000);
          }
        }
        return sendJson({
          ok: true,
          cooldownSecLeft,
          tickets: res.rows.map(mapDevSupportRow),
        });
      }

      if (path === '/api/support/submit' && req.method === 'POST') {
        const uid = authUserId(req);
        if (!uid) return sendJson({ error: 'unauthorized' }, 401);

        const body = await readJson(req, 8_000);
        if (!body) return sendJson({ ok: false, error: 'invalid_request' }, 400);

        const category = typeof body.category === 'string' ? body.category.trim() : '';
        if (!DEV_SUPPORT_CATEGORIES.has(category)) {
          return sendJson({ ok: false, error: 'invalid_category' }, 400);
        }
        const message = sanitizeDevSupportText(body.message, 1500);
        if (message.length < 10) {
          return sendJson({ ok: false, error: 'message_too_short' }, 400);
        }

        const [pRes, sRes, lastRes] = await Promise.all([
          db.query<{
            user_id: string;
            username: string | null;
            display_name: string;
            balance: number;
            net_worth: number;
            is_banned: boolean;
          }>(`select user_id, username, display_name, balance, net_worth, is_banned from players where user_id = $1`, [
            uid,
          ]),
          db.query<{ state: Record<string, unknown> | null }>(`select state from saves where user_id = $1`, [uid]),
          db.query<{ created_at: string }>(
            `select created_at from support_tickets where user_id = $1 order by created_at desc limit 1`,
            [uid]
          ),
        ]);

        const playerRow = pRes.rows[0];
        if (!playerRow) return sendJson({ ok: false, error: 'player_not_found' }, 404);
        if (playerRow.is_banned) return sendJson({ ok: false, error: 'account_banned' }, 403);

        const lastCreated = lastRes.rows[0]?.created_at ? Date.parse(String(lastRes.rows[0].created_at)) : 0;
        if (lastCreated > 0) {
          const elapsed = Date.now() - lastCreated;
          if (elapsed >= 0 && elapsed < DEV_SUPPORT_COOLDOWN_MS) {
            return sendJson(
              { ok: false, error: 'cooldown', retryAfterSec: Math.ceil((DEV_SUPPORT_COOLDOWN_MS - elapsed) / 1000) },
              429
            );
          }
        }

        const saveState = sRes.rows[0]?.state || {};
        const playerDay = Math.max(1, Math.trunc(Number(saveState.day) || Number(body.day) || 1));
        const playerBalance = Number.isFinite(Number(playerRow.balance))
          ? Number(playerRow.balance)
          : Math.max(0, Number(body.balance) || 0);
        const playerNetWorth =
          Number.isFinite(Number(playerRow.net_worth)) && Number(playerRow.net_worth) > 0
            ? Number(playerRow.net_worth)
            : Math.max(playerBalance, Number(body.netWorth) || 0);
        const username = String(playerRow.username || '').trim();
        const displayName = String(playerRow.display_name || 'CryptoBum').trim() || 'CryptoBum';
        const meta = DEV_SUPPORT_META[category];
        const useResendSandbox =
          Boolean(RESEND_API_KEY) && !SUPPORT_WEBHOOK_URL && /@resend\.dev\b/i.test(SUPPORT_EMAIL_FROM);
        const emailTarget = useResendSandbox
          ? SUPPORT_EMAIL_TO
          : buildDevSupportEmail(SUPPORT_EMAIL_TO, meta.plusTag);

        const ins = await db.query<Record<string, unknown>>(
          `insert into support_tickets
             (user_id, username, display_name, category, message, player_day, player_balance, player_net_worth, status, email_target)
           values ($1, $2, $3, $4, $5, $6, $7, $8, 'new', $9)
           returning *`,
          [
            uid,
            username,
            displayName,
            category,
            message,
            playerDay,
            Number(playerBalance.toFixed(2)),
            Number(playerNetWorth.toFixed(2)),
            emailTarget,
          ]
        );
        const inserted = ins.rows[0];
        const ticketId = Number(inserted?.id || 0);

        let emailSent = false;
        let emailError = '';
        const authorLabel = username ? `@${username}` : displayName;
        const subject = `[КриптоБомж · ${meta.subjectTag}] от ${authorLabel} (ID ${uid})`;
        const netWorthFmt = `$${Math.round(playerNetWorth).toLocaleString('en-US')}`;
        const balFmt = `$${Math.round(playerBalance).toLocaleString('en-US')}`;
        const plainBody = `Тикет #${ticketId} · ${meta.icon} ${meta.label}\nИгрок: ${displayName}${username ? ` (@${username})` : ''} (ID ${uid})\nДень ${playerDay} · Капитал ${netWorthFmt} · Баланс ${balFmt}\n\n${message}`;
        const htmlBody = `<div style="font-family:Arial,sans-serif;padding:16px;background:#0b101b;color:#e2e8f0;border-radius:10px;"><h3>${escapeDevHtml(subject)}</h3><p>День ${playerDay} · Капитал ${escapeDevHtml(netWorthFmt)}</p><pre style="white-space:pre-wrap;">${escapeDevHtml(message)}</pre></div>`;

        if (RESEND_API_KEY) {
          try {
            const r = await fetch('https://api.resend.com/emails', {
              method: 'POST',
              signal: AbortSignal.timeout(6500),
              headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${RESEND_API_KEY}` },
              body: JSON.stringify({
                from: SUPPORT_EMAIL_FROM,
                to: [emailTarget],
                subject,
                text: plainBody,
                html: htmlBody,
              }),
            });
            emailSent = r.ok;
            if (!r.ok) emailError = `resend_${r.status}`;
          } catch (e) {
            emailError = `resend_err:${String(e).slice(0, 100)}`;
          }
        } else if (SUPPORT_WEBHOOK_URL && isSafeDevHttpsUrl(SUPPORT_WEBHOOK_URL)) {
          try {
            const r = await fetch(SUPPORT_WEBHOOK_URL, {
              method: 'POST',
              signal: AbortSignal.timeout(6500),
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                secret: SUPPORT_WEBHOOK_SECRET,
                to: emailTarget,
                plusTag: meta.plusTag,
                subjectTag: meta.subjectTag,
                subject,
                text: plainBody,
                html: htmlBody,
                ticketId,
                category,
                userId: uid,
                username,
                displayName,
                playerDay,
                playerNetWorth,
                playerBalance,
              }),
            });
            emailSent = r.ok;
            if (!r.ok) emailError = `webhook_${r.status}`;
          } catch (e) {
            emailError = `webhook_err:${String(e).slice(0, 100)}`;
          }
        } else {
          emailError = 'mail_provider_not_configured';
        }

        if (BOT_TOKEN && ADMIN_USER_IDS.size > 0) {
          const tgText = `${meta.icon} Тикет #${ticketId} [${meta.subjectTag}]\nОт: ${authorLabel} (ID ${uid})\nДень ${playerDay} · Капитал ${netWorthFmt}\n\n${message.slice(0, 500)}`;
          await Promise.all(
            Array.from(ADMIN_USER_IDS).map((aid) =>
              fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ chat_id: aid, text: tgText }),
              }).catch(() => null)
            )
          );
        }

        const upd = await db.query<Record<string, unknown>>(
          `update support_tickets set email_sent = $2, email_error = $3, updated_at = now() where id = $1 returning *`,
          [ticketId, emailSent, emailError.slice(0, 240)]
        );

        return sendJson({
          ok: true,
          emailSent,
          cooldownSec: Math.round(DEV_SUPPORT_COOLDOWN_MS / 1000),
          ticket: mapDevSupportRow(upd.rows[0] || inserted),
        });
      }

      if (path === '/api/admin/support' && req.method === 'GET') {
        const uid = authUserId(req);
        if (!uid) return sendJson({ error: 'unauthorized' }, 401);
        if (!isAdminUser(uid)) return sendJson({ error: 'forbidden' }, 403);

        const categoryFilter = (url.searchParams.get('category') || 'all').trim();
        const statusFilter = (url.searchParams.get('status') || 'all').trim();

        const summaryRes = await db.query<{ category: string; status: string }>(
          `select category, status from support_tickets order by id desc limit 1000`
        );
        const countsByCategory: Record<string, number> = { all: 0, bug: 0, idea: 0, partner: 0, report: 0 };
        const newCountsByCategory: Record<string, number> = { all: 0, bug: 0, idea: 0, partner: 0, report: 0 };
        for (const r of summaryRes.rows) {
          if (!DEV_SUPPORT_CATEGORIES.has(r.category)) continue;
          countsByCategory.all += 1;
          countsByCategory[r.category] += 1;
          if (r.status === 'new') {
            newCountsByCategory.all += 1;
            newCountsByCategory[r.category] += 1;
          }
        }

        const clauses: string[] = [];
        const params: unknown[] = [];
        if (DEV_SUPPORT_CATEGORIES.has(categoryFilter)) {
          params.push(categoryFilter);
          clauses.push(`category = $${params.length}`);
        }
        if (DEV_SUPPORT_STATUSES.has(statusFilter)) {
          params.push(statusFilter);
          clauses.push(`status = $${params.length}`);
        }
        const whereSql = clauses.length ? `where ${clauses.join(' and ')}` : '';
        const rowsRes = await db.query<Record<string, unknown>>(
          `select * from support_tickets ${whereSql} order by created_at desc limit 80`,
          params
        );

        return sendJson({
          ok: true,
          tickets: rowsRes.rows.map(mapDevSupportRow),
          countsByCategory,
          newCountsByCategory,
        });
      }

      if (path === '/api/admin/support/update' && req.method === 'POST') {
        const uid = authUserId(req);
        if (!uid) return sendJson({ error: 'unauthorized' }, 401);
        if (!isAdminUser(uid)) return sendJson({ error: 'forbidden' }, 403);

        const body = await readJson(req, 4_000);
        if (!body) return sendJson({ ok: false, error: 'invalid_request' }, 400);

        const ticketId = Number(body.ticketId);
        const status = typeof body.status === 'string' ? body.status.trim() : '';
        if (!Number.isSafeInteger(ticketId) || ticketId <= 0 || !DEV_SUPPORT_STATUSES.has(status)) {
          return sendJson({ ok: false, error: 'invalid_ticket_update' }, 400);
        }
        const adminNote = sanitizeDevSupportText(body.adminNote, 500);
        const upd = await db.query<Record<string, unknown>>(
          `update support_tickets set status = $2, admin_note = $3, updated_at = now() where id = $1 returning *`,
          [ticketId, status, adminNote]
        );
        if (upd.rows.length === 0) return sendJson({ ok: false, error: 'ticket_not_found' }, 404);

        return sendJson({ ok: true, ticket: mapDevSupportRow(upd.rows[0]) });
      }

      if (path === '/api/admin/sources' && req.method === 'GET') {
        const uid = authUserId(req);
        if (!uid) return sendJson({ error: 'unauthorized' }, 401);
        if (!isAdminUser(uid)) return sendJson({ error: 'forbidden' }, 403);

        const rowsRes = await db.query<{
          traffic_source: string | null;
          first_trades_count: number;
          net_worth: number;
          created_at: string;
        }>(
          `select traffic_source, first_trades_count, net_worth, created_at
           from players order by created_at desc limit 5000`
        );

        const buckets = new Map<
          string,
          {
            source: string;
            users: number;
            clickedUsers: number;
            retainedUsers: number;
            netWorthSum: number;
            lastJoinedAt: string;
          }
        >();

        let totalUsers = 0;
        for (const r of rowsRes.rows) {
          totalUsers += 1;
          const src = String(r.traffic_source || '').trim() || 'organic';
          const trades = Math.max(0, Math.trunc(Number(r.first_trades_count) || 0));
          const nw = Math.max(0, Number(r.net_worth) || 0);
          const createdAt = String(r.created_at || '');
          const existing = buckets.get(src) || {
            source: src,
            users: 0,
            clickedUsers: 0,
            retainedUsers: 0,
            netWorthSum: 0,
            lastJoinedAt: createdAt,
          };
          existing.users += 1;
          if (trades >= 1) existing.clickedUsers += 1;
          if (trades >= 3 || nw >= 150) existing.retainedUsers += 1;
          existing.netWorthSum += nw;
          if (createdAt && (!existing.lastJoinedAt || createdAt > existing.lastJoinedAt)) {
            existing.lastJoinedAt = createdAt;
          }
          buckets.set(src, existing);
        }

        const sources = Array.from(buckets.values())
          .sort((a, b) => b.users - a.users || b.clickedUsers - a.clickedUsers)
          .slice(0, 50)
          .map((b) => ({
            source: b.source,
            users: b.users,
            clickedUsers: b.clickedUsers,
            retainedUsers: b.retainedUsers,
            avgNetWorth: b.users > 0 ? Math.round(b.netWorthSum / b.users) : 0,
            lastJoinedAt: b.lastJoinedAt,
          }));

        return sendJson({ ok: true, totalUsers, sources });
      }

      return sendJson({ error: 'not_found' }, 404);
    } catch (err) {
      console.error('[api] error', err);
      return sendJson({ error: 'internal_error' }, 500);
    }
  },
});

console.log(`[api] CryptoBomzh backend on http://localhost:${server.port} (${DEV_MODE ? 'dev' : 'prod'} mode)`);
