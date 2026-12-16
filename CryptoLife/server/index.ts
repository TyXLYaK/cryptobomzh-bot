import { randomBytes, timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { closeDb, db, healthCheckDb, initSchema, withTransaction } from './db';
import { assertAuthConfig, DEV_MODE, signToken, validateInitData, verifyToken } from './auth';
import {
  approveTelegramAuthLinkFromWebhook,
  generateReferralCode,
  handleExtraRoutes,
  notifyPlayerViaTelegramBot,
} from './extraRoutes';
import { applyRaceCashMutation, handleRaceRoutes } from './raceRoutes';
import {
  attachRealtimeServer,
  realtimeWebsocketHandler,
  rtBroadcastChatMessage,
  rtBroadcastDmMessage,
  rtNotifyFriendsDirty,
  rtNotifyRoomDirty,
  upgradeWsConnection,
  type WsSocketData,
} from './realtime';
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
import { ADMIN_ALL_MESSAGE_FRAME_IDS, applyAdminGrantToSnapshot, parseAdminUserIds } from '../src/core/admin';
import { normalizeTrafficSourceTag } from '../src/core/attribution';
import {
  ANTI_CHEAT_BAN_THRESHOLD,
  computeSnapshotLeaderboardMetrics,
  sanitizeAndVerifySync,
} from '../src/core/antiCheat';
import { sharedServerMarket } from '../src/core/marketFeed';
import { PRICE_TICK_MS } from '../src/core/world';
import { INITIAL_COINS, SEASON_DAYS, SEASON_EPOCH_MS } from '../src/data/gameData';
import { depositRewardToBoostVault } from '../src/core/boostVault';
import {
  areAllNightActionsSubmitted,
  buildMafiaRolePool,
  buildSanitizedMafiaRoomView,
  createEmptyMafiaGameState,
  evaluateMafiaWinner,
  generateMafiaRoomCode,
  hashRoomPassword,
  isMafiaTeamRole,
  MAFIA_MAX_PLAYERS,
  MAFIA_MIN_PLAYERS,
  MAFIA_ROLE_REVEAL_SEC,
  MAFIA_ROLES,
  MAFIA_VOTE_SEC,
  normalizeMafiaConfig,
  normalizeMafiaGameState,
  resolveMafiaDayVote,
  resolveMafiaNight,
  sanitizeMafiaChatText,
  sanitizeMafiaRoomCode,
  sanitizeMafiaRoomTitle,
  shuffleMafiaRoles,
  verifyRoomPassword,
  type MafiaChatChannel,
  type MafiaMessageRow,
  type MafiaPhase,
  type MafiaPlayerRow,
  type MafiaRoleId,
  type MafiaRoomView,
  type MafiaTeam,
} from '../src/core/mafia';
import {
  applyBattleshipSalvo,
  applyBattleshipShot,
  applyBattleshipSonar,
  BS_PLACE_SEC,
  buildSanitizedBattleshipView,
  createEmptyBattleshipState,
  formatBattleshipCoord,
  generateBattleshipRoomCode,
  generateRandomFleet,
  hashBattleshipPassword,
  normalizeBattleshipEntryFee,
  normalizeBattleshipState,
  normalizeBattleshipTurnSec,
  pickRandomUnshotCell,
  sanitizeBattleshipChatText,
  sanitizeBattleshipRoomCode,
  sanitizeBattleshipTitle,
  validateFleet,
  verifyBattleshipPassword,
  type BattleshipMessageRow,
  type BattleshipPhase,
  type BattleshipRoomView,
  type BattleshipSkillId,
} from '../src/core/battleship';
import type { ClanRoleId, ClanRoleLabels } from '../src/types/game';
import {
  CLAN_LEVELS,
  CLAN_MAX_RESEARCH_NODES,
  CLAN_ROLE_LIMITS,
  CLAN_UPGRADES,
  getClanMaxMembers,
} from '../src/data/gameData';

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

const ONLINE_WINDOW_MS = 120_000;

function parseUpdatedAtMs(val: unknown): number {
  if (!val) return 0;
  if (val instanceof Date) {
    const ms = val.getTime();
    return Number.isFinite(ms) ? ms : 0;
  }
  if (typeof val === 'number') {
    return Number.isFinite(val) ? val : 0;
  }
  const ms = Date.parse(String(val));
  return Number.isFinite(ms) ? ms : 0;
}

function isWithinOnlineWindow(updatedAt: unknown, nowMs = Date.now()): boolean {
  const ms = parseUpdatedAtMs(updatedAt);
  return Boolean(ms && nowMs - ms <= ONLINE_WINDOW_MS);
}

async function touchPlayerPresence(uid: number): Promise<void> {
  try {
    await db.query(`update players set updated_at = now() where user_id = $1 and is_banned = false`, [uid]);
  } catch {
    // non-fatal heartbeat update
  }
}

function getServerIsoWeekKey(nowMs = Date.now()): string {
  const d = new Date(Number.isFinite(nowMs) ? nowMs : Date.now());
  const day = d.getUTCDay();
  const diffToMon = (day + 6) % 7;
  const mon = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - diffToMon));
  return `W-${mon.toISOString().slice(0, 10)}`;
}

const CLAN_WEEKLY_CONTRACT_DEFS = [
  { id: 'cw_trades', metric: 'trades' as const, target: 40, clanXp: 120, clanTreasury: 150, energy: 20, stress: 0, pts: 20 },
  { id: 'cw_minigames', metric: 'minigames' as const, target: 12, clanXp: 140, clanTreasury: 180, energy: 0, stress: 15, pts: 30 },
  { id: 'cw_treasury', metric: 'treasuryUsd' as const, target: 500, clanXp: 160, clanTreasury: 250, energy: 15, stress: 10, pts: 35 },
] as const;

function normalizeClanWeeklyContracts(raw: unknown, weekKey = getServerIsoWeekKey()): {
  weekKey: string;
  trades: number;
  minigames: number;
  treasuryUsd: number;
  completedIds: string[];
} {
  const rec = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : null;
  if (!rec || rec.weekKey !== weekKey) {
    return { weekKey, trades: 0, minigames: 0, treasuryUsd: 0, completedIds: [] };
  }
  const completedSet = new Set(
    Array.isArray(rec.completedIds)
      ? rec.completedIds.filter((x): x is string => typeof x === 'string' && /^cw_[a-z_]+$/.test(x))
      : []
  );
  return {
    weekKey,
    trades: Math.max(0, Math.floor(Number(rec.trades) || 0)),
    minigames: Math.max(0, Math.floor(Number(rec.minigames) || 0)),
    treasuryUsd: Math.max(0, Math.round((Number(rec.treasuryUsd) || 0) * 100) / 100),
    completedIds: Array.from(completedSet),
  };
}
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
          path === '/delete-account' ||
          path === '/delete-account.html' ||
          path === '/api/delete-account')
      ) {
        const isDeletePage = path.includes('delete-account');
        const assetUrl = isDeletePage
          ? new URL('../public/delete-account.html', import.meta.url)
          : new URL('../public/privacy.html', import.meta.url);
        let html = '';
        try {
          html = readFileSync(assetUrl, 'utf8');
        } catch {
          html = isDeletePage
            ? '<!doctype html><html><body><h1>CryptoHobo Account Deletion</h1><p>Open Settings -> Delete Account in the app or email support@cryptohobo.ru.</p></body></html>'
            : '<!doctype html><html><body><h1>CryptoHobo Privacy Policy</h1><p>CryptoHobo is a virtual simulator. Contact support@cryptohobo.ru.</p></body></html>';
        }
        return new Response(html, {
          status: 200,
          headers: {
            'Content-Type': 'text/html; charset=utf-8',
            'Cache-Control': 'public, max-age=300',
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

        const saveRes = await db.query<{ state: unknown; coins: unknown; updated_at: string }>(
          `select state, coins, updated_at from saves where user_id = $1`,
          [identity.id]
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
          token: signToken(identity.id),
          user: { ...identity, displayName: finalDisplayName },
          referralCode: finalRow?.referral_code || referralCode,
          nicknameChanges: finalNicknameChanges,
          nicknameChangesLeft: Math.max(0, 1 - finalNicknameChanges),
          isNewAccount,
          isAdmin: isAdminUser(identity.id),
          mode: DEV_MODE ? 'dev' : 'prod',
          save: playerSave,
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

        const saveRes = await db.query<{ state: unknown; coins: unknown; updated_at: string }>(
          `select state, coins, updated_at from saves where user_id = $1`,
          [uid]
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
          token: signToken(uid),
          user: { id: uid, username: '', displayName: row.display_name, email: row.email },
          ...(row.referral_code ? { referralCode: row.referral_code } : {}),
          nicknameChanges,
          nicknameChangesLeft: Math.max(0, 1 - nicknameChanges),
          isNewAccount: false,
          isAdmin: isAdminUser(uid),
          mode: DEV_MODE ? 'dev' : 'prod',
          save: playerSave,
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
        const [result] = await Promise.all([
          db.query<{ state: unknown; coins: unknown; updated_at: string }>(
            `select state, coins, updated_at from saves where user_id = $1`,
            [uid]
          ),
          touchPlayerPresence(uid),
        ]);
        const save = result.rows[0] ?? null;
        const market = sharedServerMarket.getSnapshot(Date.now(), MARKET_SECRET, null);
        return sendJson({
          save: save
            ? {
                state: save.state,
                coins: market.mode === 'full' ? market.coins : Array.isArray(save.coins) ? save.coins : [],
                updated_at: save.updated_at,
              }
            : null,
          market,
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
                season_points: number;
                net_worth: number;
                league_id: string | null;
                syndicate_tag: string | null;
                updated_at: string;
              }>(
                `select user_id, display_name, avatar, season_points, net_worth, league_id, syndicate_tag, updated_at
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
                season_points: number;
                net_worth: number;
                league_id: string | null;
                syndicate_tag: string | null;
                updated_at: string;
              }>(
                `select user_id, display_name, avatar, season_points, net_worth, league_id, syndicate_tag, updated_at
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
            season_points: number;
            net_worth: number;
            league_id: string | null;
            syndicate_tag: string | null;
            updated_at: string;
            season_number: number;
            is_banned: boolean;
            score_verified: boolean;
          }>(
            `select user_id, display_name, avatar, season_points, net_worth, league_id, syndicate_tag, updated_at,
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

        const authorIds = Array.from(
          new Set(msgRes.rows.map((r) => Number(r.user_id)).filter((n) => Number.isSafeInteger(n) && n > 0))
        );
        const onlineMap = new Map<string, boolean>();
        const tagMap = new Map<string, string>();
        if (authorIds.length > 0) {
          const pRes = await db.query<{
            user_id: string;
            updated_at: string;
            syndicate_tag: string | null;
            profile_hidden: boolean | null;
          }>(
            `select p.user_id, p.updated_at, p.syndicate_tag, coalesce((s.state->>'profileHidden')::boolean, false) as profile_hidden
             from players p
             left join saves s on s.user_id = p.user_id
             where p.user_id = any($1::bigint[])`,
            [authorIds]
          );
          const nowMs = Date.now();
          for (const p of pRes.rows) {
            const isSelfRow = String(p.user_id) === String(uid);
            const hidden = Boolean(p.profile_hidden) && !isSelfRow;
            onlineMap.set(String(p.user_id), !hidden && isWithinOnlineWindow(p.updated_at, nowMs));
            const cleanTag = typeof p.syndicate_tag === 'string' ? p.syndicate_tag.trim().toUpperCase().slice(0, 6) : '';
            if (cleanTag && !hidden) {
              tagMap.set(String(p.user_id), cleanTag);
            }
          }
        }

        return sendJson({
          channel,
          clanTag,
          messages: msgRes.rows.reverse().map((row) => ({
            id: `srv_${row.id}`,
            userId: String(row.user_id),
            sender: row.sender_name || 'CryptoBum',
            avatar: row.avatar || '👤',
            role: row.role || undefined,
            tag: tagMap.get(String(row.user_id)) || undefined,
            text: row.text,
            messageFrameId:
              row.message_frame_id && ALLOWED_MESSAGE_FRAME_SET.has(row.message_frame_id)
                ? row.message_frame_id
                : 'msg_default',
            createdAt: row.created_at,
            isSelf: String(row.user_id) === String(uid),
            isOnline: Boolean(onlineMap.get(String(row.user_id))),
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
          if (Number.isFinite(lastMs) && Date.now() - lastMs < 2_000) {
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
        await touchPlayerPresence(uid);
        const selfTag =
          typeof me?.syndicate_tag === 'string'
            ? me.syndicate_tag.trim().toUpperCase().slice(0, 6)
            : '';
        const chatPayload = {
          id: `srv_${row.id}`,
          userId: String(uid),
          sender: row.sender_name,
          avatar: row.avatar,
          role: row.role || undefined,
          tag: selfTag || undefined,
          text: row.text,
          messageFrameId: row.message_frame_id || 'msg_default',
          createdAt: row.created_at,
          isOnline: true,
        };
        rtBroadcastChatMessage(channel, clanTag, chatPayload);
        return sendJson({
          ok: true,
          message: {
            ...chatPayload,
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
          mafia_wins: number;
          mafia_games: number;
          battleship_wins: number;
          battleship_games: number;
          race_wins: number;
          race_podiums: number;
          race_games: number;
          race_mmr: number;
          created_at: string;
          updated_at: string;
        }>(
          `select user_id, display_name, avatar, net_worth, season_points, season_number, syndicate_tag,
                  mafia_wins, mafia_games, battleship_wins, battleship_games,
                  race_wins, race_podiums, race_games, race_mmr, created_at, updated_at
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
        let friendStatus: 'none' | 'friend' | 'incoming' | 'outgoing' = 'none';
        let friendshipId: string | null = null;
        if (!isSelf) {
          const frRes = await db.query<{
            id: string;
            requester_user_id: string;
            status: string;
          }>(
            `select id, requester_user_id, status
             from friendships
             where (requester_user_id = $1 and addressee_user_id = $2)
                or (requester_user_id = $2 and addressee_user_id = $1)
             limit 1`,
            [uid, targetId]
          );
          const fr = frRes.rows[0];
          if (fr) {
            friendshipId = String(fr.id);
            friendStatus =
              fr.status === 'accepted'
                ? 'friend'
                : String(fr.requester_user_id) === String(uid)
                  ? 'outgoing'
                  : 'incoming';
          }
        }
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
              friendStatus,
              friendshipId,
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

        const isOnline = isWithinOnlineWindow(player.updated_at);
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
            mafiaWins: Math.max(
              Math.max(0, Math.trunc(Number(player.mafia_wins) || 0)),
              Math.max(0, Math.trunc(Number(statsObj.mafiaWins) || 0))
            ),
            mafiaGames: Math.max(
              Math.max(0, Math.trunc(Number(player.mafia_games) || 0)),
              Math.max(0, Math.trunc(Number(statsObj.mafiaGames) || 0))
            ),
            battleshipWins: Math.max(
              Math.max(0, Math.trunc(Number(player.battleship_wins) || 0)),
              Math.max(0, Math.trunc(Number(statsObj.battleshipWins) || 0))
            ),
            battleshipGames: Math.max(
              Math.max(0, Math.trunc(Number(player.battleship_games) || 0)),
              Math.max(0, Math.trunc(Number(statsObj.battleshipGames) || 0))
            ),
            raceWins: Math.max(
              Math.max(0, Math.trunc(Number(player.race_wins) || 0)),
              Math.max(0, Math.trunc(Number(statsObj.raceWins) || 0))
            ),
            racePodiums: Math.max(
              Math.max(0, Math.trunc(Number(player.race_podiums) || 0)),
              Math.max(0, Math.trunc(Number(statsObj.racePodiums) || 0))
            ),
            raceGames: Math.max(
              Math.max(0, Math.trunc(Number(player.race_games) || 0)),
              Math.max(0, Math.trunc(Number(statsObj.raceGames) || 0))
            ),
            raceMmr: Math.max(600, Math.trunc(Number(player.race_mmr) || Number(statsObj.raceMmr) || 1000)),
            seasonMedals: (Array.isArray(snap?.seasonMedals) ? snap.seasonMedals : [])
              .filter((m): m is Record<string, unknown> => Boolean(m && typeof m === 'object'))
              .slice(0, 6)
              .map((m) => ({
                id: String(m.id || '').slice(0, 48),
                season: Math.max(1, Math.trunc(Number(m.season) || 1)),
                rank: Math.max(0, Math.trunc(Number(m.rank) || 0)),
                icon: typeof m.icon === 'string' ? m.icon.slice(0, 8) : '🏅',
                ruTitle: typeof m.ruTitle === 'string' ? m.ruTitle.slice(0, 48) : '',
                enTitle: typeof m.enTitle === 'string' ? m.enTitle.slice(0, 48) : '',
                points: Math.max(0, Math.round(Number(m.points) || 0)),
              })),
            joinedAt: player.created_at || null,
            friendStatus,
            friendshipId,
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
          clan_xp: number;
          treasury_usd: number;
          created_at: string;
        }>(
          `select tag, name, icon, motto, founder_user_id, founder_name, role_labels, clan_xp, treasury_usd, created_at
           from clans order by created_at desc limit 100`
        );

        const membersRes = await db.query<{
          user_id: string;
          season_points: number;
          season_number: number;
          syndicate_tag: string;
          updated_at: string;
          state: Record<string, unknown> | null;
        }>(
          `select p.user_id, p.season_points, p.season_number, p.syndicate_tag, p.updated_at, s.state
           from players p
           left join saves s on s.user_id = p.user_id
           where p.syndicate_tag is not null and p.is_banned = false`
        );

        const nowMs = Date.now();
        const currentSeasonNum =
          Math.floor(Math.max(0, nowMs - Date.UTC(2026, 10, 16, 0, 0, 0)) / (21 * 86_400_000)) + 1;
        const statsMap = new Map<string, { members: number; onlineCount: number; teamPnl: number; totalPoints: number }>();
        for (const m of membersRes.rows) {
          const tag = (m.syndicate_tag || '').trim().toUpperCase().slice(0, 4);
          if (!tag) continue;
          const prev = statsMap.get(tag) || { members: 0, onlineCount: 0, teamPnl: 0, totalPoints: 0 };
          const isOnline = isWithinOnlineWindow(m.updated_at, nowMs);
          const dailyPnl = Number(m.state?.dailyTournamentPnl || 0);
          const memberSeasonPts =
            Number(m.season_number || 1) === currentSeasonNum
              ? Math.max(0, Math.round(Number(m.season_points || 0)))
              : 0;
          statsMap.set(tag, {
            members: prev.members + 1,
            onlineCount: prev.onlineCount + (isOnline ? 1 : 0),
            teamPnl: Math.round((prev.teamPnl + (Number.isFinite(dailyPnl) ? dailyPnl : 0)) * 100) / 100,
            totalPoints: prev.totalPoints + memberSeasonPts,
          });
        }

        const clans = clanRes.rows
          .map((c) => {
            const st = statsMap.get(c.tag) || { members: 0, onlineCount: 0, teamPnl: 0, totalPoints: 0 };
            const clanXp = Math.max(0, Math.round(Number(c.clan_xp ?? 100)));
            const clanTreasury = Math.max(0, Math.round(Number(c.treasury_usd ?? 50) * 100) / 100);
            const level = getClanLevelFromXp(clanXp);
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
              clanXp,
              clanTreasury,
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
          founder_name: string;
          motto: string;
          icon: string;
          role_labels: unknown;
          member_roles: unknown;
          clan_xp: number;
          treasury_usd: number;
          weekly_contracts: unknown;
        }>(
          `select founder_user_id, founder_name, motto, icon, role_labels, member_roles, clan_xp, treasury_usd, weekly_contracts from clans where tag = $1`,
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
          clan_joined_at: string | null;
          created_at: string;
          state: Record<string, unknown> | null;
        }>(
          `select p.user_id, p.display_name, p.avatar, p.updated_at, p.clan_joined_at, p.created_at, s.state
           from players p
           left join saves s on s.user_id = p.user_id
           where p.syndicate_tag = $1 and p.is_banned = false
           limit 100`,
          [clanTag]
        );

        const nowMs = Date.now();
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
            const isOnline = isWithinOnlineWindow(m.updated_at, nowMs);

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
              joinedAt: m.clan_joined_at || m.created_at || null,
            };
          })
          .sort(
            (a, b) =>
              CLAN_ROLE_RANK[b.roleId] - CLAN_ROLE_RANK[a.roleId] ||
              b.dailyPnl - a.dailyPnl ||
              b.contrib - a.contrib
          );

        const clanXp = Math.max(0, Math.round(Number(clanInfo?.clan_xp ?? 100)));
        const clanTreasury = Math.max(0, Math.round(Number(clanInfo?.treasury_usd ?? 50) * 100) / 100);
        const clanLevel = getClanLevelFromXp(clanXp);
        const maxMembers = getClanMaxMembers(clanLevel);
        const isMember = myTag === clanTag;
        const myRole = isMember ? getMemberRoleFromClan(founderId, memberRoles, String(uid)) : undefined;
        const curWeekKey = getServerIsoWeekKey(nowMs);
        const wc = normalizeClanWeeklyContracts(clanInfo?.weekly_contracts, curWeekKey);
        let claimedContractIds: string[] = [];
        if (isMember) {
          const claimRes = await db.query<{ contract_id: string }>(
            `select contract_id from clan_contract_claims where user_id = $1 and week_key = $2`,
            [uid, curWeekKey]
          );
          claimedContractIds = claimRes.rows.map((r) => String(r.contract_id));
        }

        return sendJson({
          members,
          clanMotto: clanInfo?.motto || '',
          clanIcon: clanInfo?.icon || '⚔️',
          founderUserId: founderId || undefined,
          founderName: clanInfo?.founder_name || undefined,
          roleLabels,
          myRole,
          myTag,
          isMember,
          clanLevel,
          clanXp,
          clanTreasury,
          maxMembers,
          deputyCount,
          officerCount,
          deputyLimit: CLAN_ROLE_LIMITS.deputy,
          officerLimit: CLAN_ROLE_LIMITS.officer,
          weeklyContracts: {
            ...wc,
            claimedContractIds,
          },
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

        const insRes = await withTransaction(async (tx) => {
          const created = await tx.query<{ created_at: string }>(
            `insert into clans (tag, name, icon, motto, founder_user_id, founder_name, role_labels, member_roles, clan_xp, treasury_usd)
             values ($1, $2, $3, $4, $5, $6, '{}'::jsonb, '{}'::jsonb, 100, 50)
             returning created_at`,
            [tag, name, icon, motto, uid, founderName]
          );
          await tx.query(`update players set syndicate_tag = $2, clan_joined_at = now() where user_id = $1`, [uid, tag]);
          return created;
        });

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
            clanXp: 100,
            clanTreasury: 50,
            level: getClanLevelFromXp(100),
            maxMembers: getClanMaxMembers(getClanLevelFromXp(100)),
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
          clan_xp: number;
          treasury_usd: number;
          created_at: string;
        }>(
          `select tag, name, icon, motto, founder_user_id, founder_name, role_labels, clan_xp, treasury_usd, created_at from clans where tag = $1`,
          [tag]
        );
        const row = clanRes.rows[0];
        if (!row) return sendJson({ ok: false, error: 'clan_not_found' }, 404);

        const memCountRes = await db.query<{ count: number }>(
          `select count(*)::int as count from players where syndicate_tag = $1 and is_banned = false`,
          [row.tag]
        );
        const currentMembers = memCountRes.rows[0]?.count || 0;
        const clanXp = Math.max(0, Math.round(Number(row.clan_xp ?? 100)));
        const clanTreasury = Math.max(0, Math.round(Number(row.treasury_usd ?? 50) * 100) / 100);
        const clanLevel = getClanLevelFromXp(clanXp);
        const maxMembers = getClanMaxMembers(clanLevel);
        if (currentMembers >= maxMembers) {
          return sendJson({ ok: false, error: 'clan_full', maxMembers, currentMembers }, 409);
        }

        await db.query(`update players set syndicate_tag = $2, clan_joined_at = now() where user_id = $1`, [uid, row.tag]);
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
            clanXp,
            clanTreasury,
            level: clanLevel,
            maxMembers,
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
        let disbanded = false;
        let newLeaderId: string | undefined;
        let newLeaderName: string | undefined;

        await withTransaction(async (tx) => {
          if (prevTag) {
            const cRes = await tx.query<{ founder_user_id: string; founder_name: string; member_roles: unknown }>(
              `select founder_user_id, founder_name, member_roles from clans where tag = $1`,
              [prevTag]
            );
            const clanRow = cRes.rows[0];
            const isFounder = clanRow && String(clanRow.founder_user_id) === String(uid);

            if (isFounder) {
              const otherRes = await tx.query<{
                user_id: string;
                display_name: string;
                season_points: number;
                balance: number;
                net_worth: number;
                clan_joined_at: string | null;
                created_at: string;
                state: Record<string, unknown> | null;
              }>(
                `select p.user_id, p.display_name, p.season_points, p.balance, p.net_worth, p.clan_joined_at, p.created_at, s.state
                 from players p
                 left join saves s on s.user_id = p.user_id
                 where p.syndicate_tag = $1 and p.user_id != $2 and p.is_banned = false`,
                [prevTag, uid]
              );

              if (otherRes.rows.length === 0) {
                await tx.query(`delete from chat_messages where channel = 'clan' and clan_tag = $1`, [prevTag]);
                await tx.query(`delete from clan_invites where clan_tag = $1`, [prevTag]);
                await tx.query(`delete from clans where tag = $1`, [prevTag]);
                disbanded = true;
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
                  const joinedRaw = cand.clan_joined_at || cand.created_at;
                  const joinedAtMs = joinedRaw ? Date.parse(joinedRaw) : Number.MAX_SAFE_INTEGER;
                  const contrib = Math.max(0, Math.round(Number(cand.state?.clanContribTotal || 0)));
                  const seasonPoints = Math.max(0, Math.round(Number(cand.season_points || 0)));
                  return {
                    ...cand,
                    roleId,
                    rank,
                    joinedAtMs: Number.isFinite(joinedAtMs) ? joinedAtMs : Number.MAX_SAFE_INTEGER,
                    contrib,
                    seasonPoints,
                  };
                });

                // Priority: Deputy (rank 4) first (else highest remaining rank), then longest time in clan (earliest clan_joined_at)
                candidates.sort(
                  (a, b) =>
                    b.rank - a.rank ||
                    a.joinedAtMs - b.joinedAtMs ||
                    b.contrib - a.contrib ||
                    b.seasonPoints - a.seasonPoints ||
                    Number(a.user_id) - Number(b.user_id)
                );

                const successor = candidates[0];
                delete currentRoles[String(successor.user_id)];
                newLeaderId = String(successor.user_id);
                newLeaderName = successor.display_name || 'CryptoBum';

                await tx.query(
                  `update clans set founder_user_id = $2, founder_name = $3, member_roles = $4::jsonb where tag = $1`,
                  [prevTag, successor.user_id, newLeaderName, JSON.stringify(currentRoles)]
                );
              }
            } else if (clanRow?.member_roles && typeof clanRow.member_roles === 'object') {
              const nextRoles = { ...(clanRow.member_roles as Record<string, unknown>) };
              delete nextRoles[String(uid)];
              await tx.query(`update clans set member_roles = $2::jsonb where tag = $1`, [prevTag, JSON.stringify(nextRoles)]);
            }
          }
          await tx.query(`update players set syndicate_tag = null, clan_joined_at = null where user_id = $1`, [uid]);
        });
        return sendJson({ ok: true, disbanded, newLeaderId, newLeaderName });
      }

      if (path === '/api/clans/disband' && req.method === 'POST') {
        const uid = authUserId(req);
        if (!uid) return sendJson({ error: 'unauthorized' }, 401);
        const body = await readJson(req, 1_024);
        const confirmTag = (typeof body?.confirmTag === 'string' ? body.confirmTag : '')
          .replace(/[^A-Z0-9А-ЯЁ]/gi, '')
          .toUpperCase()
          .slice(0, 4);

        const meRes = await db.query<{ syndicate_tag: string | null; is_banned: boolean }>(
          `select syndicate_tag, is_banned from players where user_id = $1`,
          [uid]
        );
        if (meRes.rows[0]?.is_banned) return sendJson({ ok: false, error: 'account_banned' }, 403);
        const clanTag = (meRes.rows[0]?.syndicate_tag || '').trim().toUpperCase().slice(0, 4);
        if (!clanTag) return sendJson({ ok: false, error: 'not_in_clan' }, 403);

        const cRes = await db.query<{ founder_user_id: string }>(
          `select founder_user_id from clans where tag = $1`,
          [clanTag]
        );
        const clanRow = cRes.rows[0];
        if (!clanRow) return sendJson({ ok: false, error: 'clan_not_found' }, 404);
        if (String(clanRow.founder_user_id || '') !== String(uid)) {
          return sendJson({ ok: false, error: 'leader_only' }, 403);
        }
        if (!confirmTag || confirmTag !== clanTag) {
          return sendJson({ ok: false, error: 'confirm_tag_mismatch' }, 400);
        }

        let leaderAdminRev: number | undefined;
        let leaderSaveSeq: number | undefined;
        await withTransaction(async (tx) => {
          const memRows = await tx.query<{ user_id: string }>(
            `select user_id from players where syndicate_tag = $1`,
            [clanTag]
          );
          const memberIds = memRows.rows.map((r) => Number(r.user_id)).filter((n) => Number.isSafeInteger(n) && n > 0);
          await tx.query(`update players set syndicate_tag = null, clan_joined_at = null where syndicate_tag = $1`, [clanTag]);

          for (const mid of memberIds) {
            const mSave = await tx.query<{ state: Record<string, unknown> | null }>(
              `select state from saves where user_id = $1`,
              [mid]
            );
            if (mSave.rows[0]?.state && typeof mSave.rows[0].state === 'object') {
              const prevSt = mSave.rows[0].state as Record<string, unknown>;
              const nextAdminRev = Math.max(0, Math.floor(Number(prevSt.adminRevision) || 0)) + 1;
              const nextSaveSeq = Math.max(0, Math.floor(Number(prevSt.saveSeq) || 0)) + 1;
              if (mid === uid) {
                leaderAdminRev = nextAdminRev;
                leaderSaveSeq = nextSaveSeq;
              }
              const nextState = {
                ...prevSt,
                syndicateId: '',
                customSyndicate: null,
                clanXp: 0,
                clanTreasury: 0,
                clanContribTotal: 0,
                clanUpgrades: {},
                clanChatMessages: [],
                unreadClanChat: false,
                adminRevision: nextAdminRev,
                saveSeq: nextSaveSeq,
              };
              await tx.query(`update saves set state = $2::jsonb, updated_at = now() where user_id = $1`, [
                mid,
                JSON.stringify(nextState),
              ]);
            }
          }

          await tx.query(`delete from chat_messages where channel = 'clan' and clan_tag = $1`, [clanTag]);
          await tx.query(`delete from clan_invites where clan_tag = $1`, [clanTag]);
          await tx.query(`delete from clans where tag = $1`, [clanTag]);
        });

        return sendJson({
          ok: true,
          disbandedTag: clanTag,
          ...(leaderAdminRev !== undefined ? { adminRevision: leaderAdminRev } : {}),
          ...(leaderSaveSeq !== undefined ? { saveSeq: leaderSaveSeq } : {}),
        });
      }

      if (path === '/api/clans/contribute' && req.method === 'POST') {
        const uid = authUserId(req);
        if (!uid) return sendJson({ error: 'unauthorized' }, 401);
        const body = await readJson(req, 1_024);
        const amt = Math.round(Number(body?.amountUsd || 0) * 100) / 100;
        if (!Number.isFinite(amt) || amt < 10 || amt > 5_000) {
          return sendJson({ ok: false, error: 'invalid_amount' }, 400);
        }

        const meRes = await db.query<{ syndicate_tag: string | null; is_banned: boolean }>(
          `select syndicate_tag, is_banned from players where user_id = $1`,
          [uid]
        );
        if (meRes.rows[0]?.is_banned) return sendJson({ ok: false, error: 'account_banned' }, 403);
        const clanTag = (meRes.rows[0]?.syndicate_tag || '').trim().toUpperCase().slice(0, 4);
        if (!clanTag) return sendJson({ ok: false, error: 'not_in_clan' }, 403);

        const gainedXp = Math.max(5, Math.round(amt * 0.6));
        const gainedSeasonPts = Math.max(2, Math.round(amt * 0.2));

        const out = await withTransaction(async (tx) => {
          const saveRes = await tx.query<{ state: Record<string, unknown> | null }>(
            `select state from saves where user_id = $1`,
            [uid]
          );
          const snap = saveRes.rows[0]?.state;
          if (!snap || typeof snap !== 'object') {
            return { ok: false as const, error: 'save_not_found' };
          }
          const curBal = Math.round(Number(snap.balance || 0) * 100) / 100;
          if (!Number.isFinite(curBal) || curBal < amt) {
            return { ok: false as const, error: 'insufficient_balance' };
          }

          const curWeekKey = getServerIsoWeekKey();
          const curClanRes = await tx.query<{ weekly_contracts: unknown }>(
            `select weekly_contracts from clans where tag = $1`,
            [clanTag]
          );
          if (!curClanRes.rows[0]) {
            return { ok: false as const, error: 'clan_not_found' };
          }
          const nextWc = normalizeClanWeeklyContracts(curClanRes.rows[0].weekly_contracts, curWeekKey);
          nextWc.treasuryUsd = Math.round((nextWc.treasuryUsd + amt) * 100) / 100;

          const updClan = await tx.query<{ clan_xp: number; treasury_usd: number }>(
            `update clans
             set clan_xp = clan_xp + $2,
                 treasury_usd = round((treasury_usd + $3)::numeric, 2)::double precision,
                 weekly_contracts = $4::jsonb
             where tag = $1
             returning clan_xp, treasury_usd`,
            [clanTag, gainedXp, amt, JSON.stringify(nextWc)]
          );
          if (!updClan.rows[0]) {
            return { ok: false as const, error: 'clan_not_found' };
          }

          const nextBalance = Math.max(0, Math.round((curBal - amt) * 100) / 100);
          const nextContrib = Math.round((Math.max(0, Number(snap.clanContribTotal || 0)) + amt) * 100) / 100;
          const nextBonusPts = Math.max(0, Math.round(Number(snap.seasonBonusPoints || 0))) + gainedSeasonPts;
          const curStress = Math.round(Number(snap.stress ?? (snap.stressScaleVersion === 2 ? 90 : 0)));
          const nextStress =
            snap.stressScaleVersion === 2
              ? Math.min(300, Math.max(0, curStress + 2))
              : Math.max(0, curStress - 2);
          const nextClanXp = Math.max(0, Math.round(Number(updClan.rows[0].clan_xp || 0)));
          const nextClanTreasury = Math.max(0, Math.round(Number(updClan.rows[0].treasury_usd || 0) * 100) / 100);

          const nextAdminRev = Math.max(0, Math.floor(Number(snap.adminRevision) || 0)) + 1;
          const nextSaveSeq = Math.max(0, Math.floor(Number(snap.saveSeq) || 0)) + 1;
          const nextState = {
            ...snap,
            balance: nextBalance,
            clanXp: nextClanXp,
            clanTreasury: nextClanTreasury,
            clanContribTotal: nextContrib,
            seasonBonusPoints: nextBonusPts,
            stress: nextStress,
            adminRevision: nextAdminRev,
            saveSeq: nextSaveSeq,
          };
          await tx.query(`update saves set state = $2::jsonb, updated_at = now() where user_id = $1`, [
            uid,
            JSON.stringify(nextState),
          ]);
          await tx.query(`update players set balance = $2, updated_at = now() where user_id = $1`, [uid, nextBalance]);

          return {
            ok: true as const,
            amountUsd: amt,
            gainedXp,
            gainedSeasonPts,
            clanXp: nextClanXp,
            clanTreasury: nextClanTreasury,
            balance: nextBalance,
            clanContribTotal: nextContrib,
            seasonBonusPoints: nextBonusPts,
            stress: nextStress,
            adminRevision: nextAdminRev,
            saveSeq: nextSaveSeq,
          };
        });

        if (!out.ok) {
          return sendJson({ ok: false, error: out.error }, out.error === 'clan_not_found' ? 404 : 400);
        }
        return sendJson(out);
      }

      if (path === '/api/clans/contracts/claim' && req.method === 'POST') {
        const uid = authUserId(req);
        if (!uid) return sendJson({ ok: false, error: 'unauthorized' }, 401);
        const body = await readJson(req, 1_024);
        const contractId = typeof body?.contractId === 'string' ? body.contractId.trim() : '';
        const def = CLAN_WEEKLY_CONTRACT_DEFS.find((c) => c.id === contractId);
        if (!def) {
          return sendJson({ ok: false, error: 'invalid_contract' }, 400);
        }

        const meRes = await db.query<{ syndicate_tag: string | null; is_banned: boolean }>(
          `select syndicate_tag, is_banned from players where user_id = $1`,
          [uid]
        );
        if (meRes.rows[0]?.is_banned) return sendJson({ ok: false, error: 'account_banned' }, 403);
        const clanTag = (meRes.rows[0]?.syndicate_tag || '').trim().toUpperCase().slice(0, 4);
        if (!clanTag) return sendJson({ ok: false, error: 'not_in_clan' }, 403);

        const nowMs = Date.now();
        const curWeekKey = getServerIsoWeekKey(nowMs);

        const out = await withTransaction(async (tx) => {
          const cRes = await tx.query<{
            clan_xp: number;
            treasury_usd: number;
            weekly_contracts: unknown;
          }>(`select clan_xp, treasury_usd, weekly_contracts from clans where tag = $1`, [clanTag]);
          const clanRow = cRes.rows[0];
          if (!clanRow) return { ok: false as const, status: 404, error: 'clan_not_found' };

          const wc = normalizeClanWeeklyContracts(clanRow.weekly_contracts, curWeekKey);
          const progressVal = Number(wc[def.metric] || 0);
          if (progressVal < def.target) {
            return { ok: false as const, status: 400, error: 'contract_not_completed' };
          }

          const existingClaim = await tx.query<{ id: number }>(
            `select id from clan_contract_claims where user_id = $1 and week_key = $2 and contract_id = $3`,
            [uid, curWeekKey, def.id]
          );
          if (existingClaim.rows[0]) {
            return { ok: false as const, status: 409, error: 'already_claimed' };
          }

          await tx.query(
            `insert into clan_contract_claims (clan_tag, user_id, week_key, contract_id)
             values ($1, $2, $3, $4)`,
            [clanTag, uid, curWeekKey, def.id]
          );

          const saveRes = await tx.query<{ state: Record<string, unknown> | null }>(
            `select state from saves where user_id = $1`,
            [uid]
          );
          const snap = saveRes.rows[0]?.state;
          if (!snap || typeof snap !== 'object') {
            return { ok: false as const, status: 400, error: 'save_not_found' };
          }

          let nextClanXp = Math.max(0, Math.round(Number(clanRow.clan_xp ?? 100)));
          let nextClanTreasury = Math.max(0, Math.round(Number(clanRow.treasury_usd ?? 50) * 100) / 100);
          let clanXpGain = 0;
          let clanTreasuryGain = 0;
          if (!wc.completedIds.includes(def.id)) {
            wc.completedIds.push(def.id);
            clanXpGain = def.clanXp;
            clanTreasuryGain = def.clanTreasury;
            nextClanXp += clanXpGain;
            nextClanTreasury = Math.round((nextClanTreasury + clanTreasuryGain) * 100) / 100;
          }

          await tx.query(
            `update clans
             set clan_xp = $2,
                 treasury_usd = $3,
                 weekly_contracts = $4::jsonb
             where tag = $1`,
            [clanTag, nextClanXp, nextClanTreasury, JSON.stringify(wc)]
          );

          const dep = depositRewardToBoostVault(
            snap.boostVault as GameState['boostVault'] | undefined,
            { focus: def.energy, stress: def.stress > 0 ? -def.stress : 0 },
            nowMs
          );
          const curFocus = Math.max(0, Math.round(Number(snap.focus ?? 100)));
          const nextFocus =
            dep.overflowEnergy > 0 ? Math.min(300, Math.max(0, curFocus + dep.overflowEnergy)) : curFocus;
          const isV2 = snap.stressScaleVersion === 2;
          const curStress = Math.round(Number(snap.stress ?? (isV2 ? 90 : 0)));
          const nextStress =
            dep.overflowStress > 0
              ? isV2
                ? Math.min(300, Math.max(0, curStress + dep.overflowStress))
                : Math.max(0, curStress - dep.overflowStress)
              : curStress;
          const nextSeasonPts = Math.max(0, Math.round(Number(snap.seasonBonusPoints || 0))) + def.pts;
          const nextAdminRev = Math.max(0, Math.floor(Number(snap.adminRevision) || 0)) + 1;
          const nextSaveSeq = Math.max(0, Math.floor(Number(snap.saveSeq) || 0)) + 1;

          const nextState = {
            ...snap,
            boostVault: dep.vault,
            focus: nextFocus,
            stress: nextStress,
            seasonBonusPoints: nextSeasonPts,
            clanXp: nextClanXp,
            clanTreasury: nextClanTreasury,
            adminRevision: nextAdminRev,
            saveSeq: nextSaveSeq,
          };
          await tx.query(`update saves set state = $2::jsonb, updated_at = now() where user_id = $1`, [
            uid,
            JSON.stringify(nextState),
          ]);

          const claimedRes = await tx.query<{ contract_id: string }>(
            `select contract_id from clan_contract_claims where user_id = $1 and week_key = $2`,
            [uid, curWeekKey]
          );
          const claimedContractIds = claimedRes.rows.map((r) => String(r.contract_id));

          return {
            ok: true as const,
            contractId: def.id,
            clanXp: nextClanXp,
            clanTreasury: nextClanTreasury,
            clanXpGain,
            clanTreasuryGain,
            gainedEnergy: def.energy,
            gainedStress: def.stress,
            gainedSeasonPts: def.pts,
            boostVault: dep.vault,
            focus: nextFocus,
            stress: nextStress,
            seasonBonusPoints: nextSeasonPts,
            weeklyContracts: { ...wc, claimedContractIds },
            adminRevision: nextAdminRev,
            saveSeq: nextSaveSeq,
          };
        });

        if (!out.ok) {
          return sendJson({ ok: false, error: out.error }, out.status);
        }
        return sendJson(out);
      }

      if (path === '/api/clans/research' && req.method === 'POST') {
        const uid = authUserId(req);
        if (!uid) return sendJson({ error: 'unauthorized' }, 401);
        const body = await readJson(req, 1_024);
        const op = body?.action === 'reset' ? 'reset' : body?.action === 'buy' ? 'buy' : '';
        if (!op) return sendJson({ ok: false, error: 'invalid_action' }, 400);

        const meRes = await db.query<{ syndicate_tag: string | null; is_banned: boolean }>(
          `select syndicate_tag, is_banned from players where user_id = $1`,
          [uid]
        );
        if (meRes.rows[0]?.is_banned) return sendJson({ ok: false, error: 'account_banned' }, 403);
        const clanTag = (meRes.rows[0]?.syndicate_tag || '').trim().toUpperCase().slice(0, 4);
        if (!clanTag) return sendJson({ ok: false, error: 'not_in_clan' }, 403);

        const out = await withTransaction(async (tx) => {
          const cRes = await tx.query<{
            founder_user_id: string;
            member_roles: unknown;
            role_labels: unknown;
            clan_xp: number;
            treasury_usd: number;
          }>(
            `select founder_user_id, member_roles, role_labels, clan_xp, treasury_usd from clans where tag = $1`,
            [clanTag]
          );
          const clanRow = cRes.rows[0];
          if (!clanRow) return { ok: false as const, status: 404, error: 'clan_not_found' };

          const myRole = getMemberRoleFromClan(String(clanRow.founder_user_id || ''), clanRow.member_roles, String(uid));
          if (myRole !== 'leader' && myRole !== 'deputy') {
            return { ok: false as const, status: 403, error: 'forbidden' };
          }

          const nextLabels = sanitizeRoleLabels(clanRow.role_labels);
          const currentResearch = new Set<string>(Array.isArray(nextLabels.__research) ? nextLabels.__research : []);
          const clanXp = Math.max(0, Math.round(Number(clanRow.clan_xp ?? 100)));
          const curTreasury = Math.max(0, Math.round(Number(clanRow.treasury_usd ?? 50) * 100) / 100);

          if (op === 'reset') {
            const ownedNodes = CLAN_UPGRADES.filter((u) => currentResearch.has(u.id));
            if (ownedNodes.length === 0) {
              return { ok: false as const, status: 400, error: 'nothing_to_reset' };
            }
            const refund = Math.round(ownedNodes.reduce((sum, u) => sum + u.costTreasury, 0) * 0.5);
            const nextTreasury = Math.round((curTreasury + refund) * 100) / 100;
            delete nextLabels.__research;
            await tx.query(
              `update clans set treasury_usd = $2, role_labels = $3::jsonb where tag = $1`,
              [clanTag, nextTreasury, JSON.stringify(nextLabels)]
            );
            return {
              ok: true as const,
              clanXp,
              clanTreasury: nextTreasury,
              research: [] as string[],
              roleLabels: nextLabels,
              refund,
            };
          }

          const upgradeId = typeof body?.upgradeId === 'string' ? body.upgradeId.trim() : '';
          const upg = CLAN_UPGRADES.find((u) => u.id === upgradeId);
          if (!upg) return { ok: false as const, status: 400, error: 'invalid_upgrade' };
          if (currentResearch.has(upg.id)) return { ok: false as const, status: 409, error: 'already_researched' };
          if (currentResearch.size >= CLAN_MAX_RESEARCH_NODES) {
            return { ok: false as const, status: 409, error: 'research_cap_reached' };
          }
          if (upg.requiresId && !currentResearch.has(upg.requiresId)) {
            return { ok: false as const, status: 400, error: 'missing_prerequisite' };
          }
          const clanLevel = getClanLevelFromXp(clanXp);
          if (clanLevel < upg.minLevel) {
            return { ok: false as const, status: 400, error: 'level_too_low' };
          }
          if (curTreasury < upg.costTreasury) {
            return { ok: false as const, status: 400, error: 'insufficient_treasury' };
          }

          const nextTreasury = Math.round((curTreasury - upg.costTreasury) * 100) / 100;
          currentResearch.add(upg.id);
          const researchList = Array.from(currentResearch);
          nextLabels.__research = researchList;
          await tx.query(
            `update clans set treasury_usd = $2, role_labels = $3::jsonb where tag = $1`,
            [clanTag, nextTreasury, JSON.stringify(nextLabels)]
          );
          return {
            ok: true as const,
            clanXp,
            clanTreasury: nextTreasury,
            research: researchList,
            roleLabels: nextLabels,
          };
        });

        if (!out.ok) {
          return sendJson({ ok: false, error: out.error }, out.status);
        }
        return sendJson(out);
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
        await withTransaction(async (tx) => {
          await tx.query(`update clans set member_roles = $2::jsonb where tag = $1`, [clanTag, JSON.stringify(nextRoles)]);
          await tx.query(`update players set syndicate_tag = null, clan_joined_at = null where user_id = $1`, [targetUserId]);

          const tSave = await tx.query<{ state: Record<string, unknown> | null }>(
            `select state from saves where user_id = $1`,
            [targetUserId]
          );
          if (tSave.rows[0]?.state && typeof tSave.rows[0].state === 'object') {
            const st = tSave.rows[0].state;
            const nextState = {
              ...st,
              syndicateId: '',
              customSyndicate: null,
              clanXp: 0,
              clanTreasury: 0,
              clanContribTotal: 0,
              clanUpgrades: {},
              clanChatMessages: [],
              unreadClanChat: false,
              adminRevision: Math.max(0, Math.floor(Number(st.adminRevision) || 0)) + 1,
              saveSeq: Math.max(0, Math.floor(Number(st.saveSeq) || 0)) + 1,
            };
            await tx.query(`update saves set state = $2::jsonb, updated_at = now() where user_id = $1`, [
              targetUserId,
              JSON.stringify(nextState),
            ]);
          }
        });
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

        const cRes = await db.query<{ founder_user_id: string; member_roles: unknown; clan_xp: number }>(
          `select founder_user_id, member_roles, clan_xp from clans where tag = $1`,
          [clanTag]
        );
        const clanRow = cRes.rows[0];
        if (!clanRow) return sendJson({ ok: false, error: 'clan_not_found' }, 404);

        const callerRole = getMemberRoleFromClan(String(clanRow.founder_user_id || ''), clanRow.member_roles, String(uid));
        if (CLAN_ROLE_RANK[callerRole] < CLAN_ROLE_RANK.officer) {
          return sendJson({ ok: false, error: 'forbidden' }, 403);
        }

        const memCountRes = await db.query<{ count: number }>(
          `select count(*)::int as count from players where syndicate_tag = $1 and is_banned = false`,
          [clanTag]
        );
        const currentMembers = memCountRes.rows[0]?.count || 0;
        const clanXp = Math.max(0, Math.round(Number(clanRow.clan_xp ?? 100)));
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
        void notifyPlayerViaTelegramBot(
          BOT_TOKEN,
          targetUserId,
          `🛡️ Вас пригласили в клан [${clanTag}]! Зайдите в раздел «Клан», чтобы принять приглашение.`,
          { category: 'clan', title: `Приглашение в клан [${clanTag}]` }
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
          clan_xp: number;
          treasury_usd: number;
          created_at: string;
        }>(
          `select tag, name, icon, motto, founder_user_id, founder_name, role_labels, clan_xp, treasury_usd, created_at from clans where tag = $1`,
          [invRow.clan_tag]
        );
        const clanRow = cRes.rows[0];
        if (!clanRow) {
          await db.query(`update clan_invites set status = 'declined' where id = $1`, [inviteId]);
          return sendJson({ ok: false, error: 'clan_not_found' }, 404);
        }

        const memCountRes = await db.query<{ count: number }>(
          `select count(*)::int as count from players where syndicate_tag = $1 and is_banned = false`,
          [clanRow.tag]
        );
        const currentMembers = memCountRes.rows[0]?.count || 0;
        const clanXp = Math.max(0, Math.round(Number(clanRow.clan_xp ?? 100)));
        const clanTreasury = Math.max(0, Math.round(Number(clanRow.treasury_usd ?? 50) * 100) / 100);
        const clanLevel = getClanLevelFromXp(clanXp);
        const maxMembers = getClanMaxMembers(clanLevel);
        if (currentMembers >= maxMembers) {
          return sendJson({ ok: false, error: 'clan_full', maxMembers, currentMembers }, 409);
        }

        await db.query(`update players set syndicate_tag = $2, clan_joined_at = now() where user_id = $1`, [uid, clanRow.tag]);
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
            clanXp,
            clanTreasury,
            level: clanLevel,
            maxMembers,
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
            peerMap.set(String(p.user_id), {
              nick: p.display_name || 'CryptoBum',
              avatar: p.avatar || '👤',
              tag: p.syndicate_tag || '',
              isOnline: isWithinOnlineWindow(p.updated_at, nowMs),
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

        await touchPlayerPresence(uid);
        return sendJson({
          peer: {
            id: String(peerRow.user_id),
            nick: peerRow.display_name || 'CryptoBum',
            avatar: peerRow.avatar || '👤',
            tag: peerRow.syndicate_tag || '',
            isOnline: isWithinOnlineWindow(peerRow.updated_at),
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
        if (recent.rows[0]?.created_at && Date.now() - Date.parse(recent.rows[0].created_at) < 2_000) {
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
        await touchPlayerPresence(uid);
        const dmPayload = {
          id: `dm_${row.id}`,
          senderId: String(row.sender_user_id),
          recipientId: String(row.recipient_user_id),
          text: row.text,
          messageFrameId: row.message_frame_id || 'msg_default',
          createdAt: row.created_at,
          readAt: row.read_at,
        };
        rtBroadcastDmMessage(uid, peerId, dmPayload);
        return sendJson({
          ok: true,
          message: {
            ...dmPayload,
            isSelf: true,
          },
        });
      }

      if (path === '/api/friends' && req.method === 'GET') {
        const uid = authUserId(req);
        if (!uid) return sendJson({ error: 'unauthorized' }, 401);

        const frRes = await db.query<{
          id: string;
          requester_user_id: string;
          addressee_user_id: string;
          status: string;
          created_at: string;
          updated_at: string;
        }>(
          `select id, requester_user_id, addressee_user_id, status, created_at, updated_at
           from friendships
           where requester_user_id = $1 or addressee_user_id = $1
           order by updated_at desc
           limit 200`,
          [uid]
        );

        const otherIds = Array.from(
          new Set(
            frRes.rows
              .map((r) =>
                Number(String(r.requester_user_id) === String(uid) ? r.addressee_user_id : r.requester_user_id)
              )
              .filter((n) => Number.isSafeInteger(n) && n > 0)
          )
        );
        const peerMap = new Map<
          string,
          { nick: string; avatar: string; tag: string; netWorth: number; seasonPoints: number; isOnline: boolean }
        >();
        if (otherIds.length > 0) {
          const pRes = await db.query<{
            user_id: string;
            display_name: string;
            avatar: string | null;
            syndicate_tag: string | null;
            net_worth: number;
            season_points: number;
            updated_at: string;
          }>(
            `select user_id, display_name, avatar, syndicate_tag, net_worth, season_points, updated_at
             from players
             where user_id = any($1::bigint[]) and is_banned = false`,
            [otherIds]
          );
          const nowMs = Date.now();
          for (const p of pRes.rows) {
            peerMap.set(String(p.user_id), {
              nick: p.display_name || 'CryptoBum',
              avatar: p.avatar || '👤',
              tag: p.syndicate_tag || '',
              netWorth: Math.max(0, Number(p.net_worth) || 0),
              seasonPoints: Math.max(0, Math.trunc(Number(p.season_points) || 0)),
              isOnline: isWithinOnlineWindow(p.updated_at, nowMs),
            });
          }
        }

        const friends: Array<{
          friendshipId: string;
          id: string;
          nick: string;
          avatar: string;
          tag: string;
          netWorth: number;
          seasonPoints: number;
          isOnline: boolean;
          sinceAt: string;
        }> = [];
        const incoming: Array<{
          friendshipId: string;
          id: string;
          nick: string;
          avatar: string;
          tag: string;
          seasonPoints: number;
          isOnline: boolean;
          createdAt: string;
        }> = [];
        const outgoing: Array<{
          friendshipId: string;
          id: string;
          nick: string;
          avatar: string;
          tag: string;
          seasonPoints: number;
          isOnline: boolean;
          createdAt: string;
        }> = [];

        for (const r of frRes.rows) {
          const isReq = String(r.requester_user_id) === String(uid);
          const otherId = isReq ? String(r.addressee_user_id) : String(r.requester_user_id);
          const info = peerMap.get(otherId);
          if (!info) continue;
          if (r.status === 'accepted') {
            friends.push({
              friendshipId: String(r.id),
              id: otherId,
              nick: info.nick,
              avatar: info.avatar,
              tag: info.tag,
              netWorth: info.netWorth,
              seasonPoints: info.seasonPoints,
              isOnline: info.isOnline,
              sinceAt: r.updated_at || r.created_at,
            });
          } else if (isReq) {
            outgoing.push({
              friendshipId: String(r.id),
              id: otherId,
              nick: info.nick,
              avatar: info.avatar,
              tag: info.tag,
              seasonPoints: info.seasonPoints,
              isOnline: info.isOnline,
              createdAt: r.created_at,
            });
          } else {
            incoming.push({
              friendshipId: String(r.id),
              id: otherId,
              nick: info.nick,
              avatar: info.avatar,
              tag: info.tag,
              seasonPoints: info.seasonPoints,
              isOnline: info.isOnline,
              createdAt: r.created_at,
            });
          }
        }

        friends.sort((a, b) => Number(b.isOnline) - Number(a.isOnline) || b.seasonPoints - a.seasonPoints);
        return sendJson({ friends, incoming, outgoing });
      }

      if (path === '/api/friends/search' && req.method === 'GET') {
        const uid = authUserId(req);
        if (!uid) return sendJson({ error: 'unauthorized' }, 401);

        const rawQ = (url.searchParams.get('q') || '').trim().slice(0, 32);
        const numericId = /^\d{1,19}$/.test(rawQ) ? Number(rawQ) : 0;
        if (!numericId && rawQ.length < 2) {
          return sendJson({ players: [] });
        }

        const escapedLike = `%${rawQ.replace(/[\\%_]/g, '\\$&')}%`;
        const pRes = Number.isSafeInteger(numericId) && numericId > 0
          ? await db.query<{
              user_id: string;
              display_name: string;
              avatar: string | null;
              syndicate_tag: string | null;
              season_points: number;
              updated_at: string;
            }>(
              `select user_id, display_name, avatar, syndicate_tag, season_points, updated_at
               from players
               where is_banned = false and user_id <> $1 and (user_id = $2 or display_name ilike $3 escape '\\')
               order by updated_at desc
               limit 20`,
              [uid, numericId, escapedLike]
            )
          : await db.query<{
              user_id: string;
              display_name: string;
              avatar: string | null;
              syndicate_tag: string | null;
              season_points: number;
              updated_at: string;
            }>(
              `select user_id, display_name, avatar, syndicate_tag, season_points, updated_at
               from players
               where is_banned = false and user_id <> $1 and display_name ilike $2 escape '\\'
               order by updated_at desc
               limit 20`,
              [uid, escapedLike]
            );

        const foundIds = pRes.rows.map((p) => Number(p.user_id)).filter((n) => Number.isSafeInteger(n) && n > 0);
        const relMap = new Map<string, { relation: 'friend' | 'incoming' | 'outgoing'; friendshipId: string }>();
        if (foundIds.length > 0) {
          const frRes = await db.query<{
            id: string;
            requester_user_id: string;
            addressee_user_id: string;
            status: string;
          }>(
            `select id, requester_user_id, addressee_user_id, status
             from friendships
             where (requester_user_id = $1 and addressee_user_id = any($2::bigint[]))
                or (addressee_user_id = $1 and requester_user_id = any($2::bigint[]))`,
            [uid, foundIds]
          );
          for (const fr of frRes.rows) {
            const isReq = String(fr.requester_user_id) === String(uid);
            const otherId = isReq ? String(fr.addressee_user_id) : String(fr.requester_user_id);
            relMap.set(otherId, {
              relation: fr.status === 'accepted' ? 'friend' : isReq ? 'outgoing' : 'incoming',
              friendshipId: String(fr.id),
            });
          }
        }

        const nowMs = Date.now();
        return sendJson({
          players: pRes.rows.map((p) => {
            const rel = relMap.get(String(p.user_id));
            return {
              id: String(p.user_id),
              nick: p.display_name || 'CryptoBum',
              avatar: p.avatar || '👤',
              tag: p.syndicate_tag || '',
              seasonPoints: Math.max(0, Math.trunc(Number(p.season_points) || 0)),
              isOnline: isWithinOnlineWindow(p.updated_at, nowMs),
              relation: rel?.relation || 'none',
              friendshipId: rel?.friendshipId || null,
            };
          }),
        });
      }

      if (path === '/api/friends/request' && req.method === 'POST') {
        const uid = authUserId(req);
        if (!uid) return sendJson({ ok: false, error: 'unauthorized' }, 401);

        const body = await readJson(req, 1_024);
        const targetId = Number(body?.targetUserId || 0);
        if (!Number.isSafeInteger(targetId) || targetId <= 0 || targetId === uid) {
          return sendJson({ ok: false, error: 'invalid_player_id' }, 400);
        }

        const [senderRes, targetRes] = await Promise.all([
          db.query<{ is_banned: boolean }>(`select is_banned from players where user_id = $1`, [uid]),
          db.query<{ user_id: string; is_banned: boolean }>(
            `select user_id, is_banned from players where user_id = $1`,
            [targetId]
          ),
        ]);
        if (senderRes.rows[0]?.is_banned) return sendJson({ ok: false, error: 'account_banned' }, 403);
        if (!targetRes.rows[0] || targetRes.rows[0].is_banned) {
          return sendJson({ ok: false, error: 'player_not_found' }, 404);
        }

        const existingRes = await db.query<{
          id: string;
          requester_user_id: string;
          status: string;
        }>(
          `select id, requester_user_id, status
           from friendships
           where (requester_user_id = $1 and addressee_user_id = $2)
              or (requester_user_id = $2 and addressee_user_id = $1)
           limit 1`,
          [uid, targetId]
        );
        const existing = existingRes.rows[0];
        if (existing) {
          if (existing.status === 'accepted') {
            return sendJson({ ok: true, status: 'accepted', friendshipId: String(existing.id) });
          }
          if (String(existing.requester_user_id) !== String(uid)) {
            await db.query(
              `update friendships set status = 'accepted', updated_at = now() where id = $1`,
              [existing.id]
            );
            rtNotifyFriendsDirty([uid, targetId]);
            return sendJson({
              ok: true,
              status: 'accepted',
              autoAccepted: true,
              friendshipId: String(existing.id),
            });
          }
          return sendJson({ ok: true, status: 'pending', friendshipId: String(existing.id) });
        }

        const countRes = await db.query<{ cnt: string }>(
          `select count(*)::text as cnt from friendships where requester_user_id = $1 or addressee_user_id = $1`,
          [uid]
        );
        if (Number(countRes.rows[0]?.cnt || 0) >= 120) {
          return sendJson({ ok: false, error: 'friends_limit_reached' }, 400);
        }

        const insRes = await db.query<{ id: string }>(
          `insert into friendships (requester_user_id, addressee_user_id, status)
           values ($1, $2, 'pending')
           returning id`,
          [uid, targetId]
        );
        await touchPlayerPresence(uid);
        rtNotifyFriendsDirty([uid, targetId]);
        return sendJson({ ok: true, status: 'pending', friendshipId: String(insRes.rows[0].id) });
      }

      if (path === '/api/friends/respond' && req.method === 'POST') {
        const uid = authUserId(req);
        if (!uid) return sendJson({ ok: false, error: 'unauthorized' }, 401);

        const body = await readJson(req, 1_024);
        const friendshipId = Number(body?.friendshipId || 0);
        const accept = Boolean(body?.accept);
        if (!Number.isSafeInteger(friendshipId) || friendshipId <= 0) {
          return sendJson({ ok: false, error: 'invalid_friendship_id' }, 400);
        }

        const rowRes = await db.query<{
          id: string;
          requester_user_id: string;
          addressee_user_id: string;
          status: string;
        }>(
          `select id, requester_user_id, addressee_user_id, status
           from friendships
           where id = $1`,
          [friendshipId]
        );
        const row = rowRes.rows[0];
        if (!row) return sendJson({ ok: false, error: 'request_not_found' }, 404);

        const isAddressee = String(row.addressee_user_id) === String(uid);
        const isRequester = String(row.requester_user_id) === String(uid);
        if (!isAddressee && !isRequester) return sendJson({ ok: false, error: 'forbidden' }, 403);

        if (accept) {
          if (!isAddressee) return sendJson({ ok: false, error: 'forbidden' }, 403);
          await db.query(
            `update friendships set status = 'accepted', updated_at = now() where id = $1`,
            [row.id]
          );
          await touchPlayerPresence(uid);
          rtNotifyFriendsDirty([Number(row.requester_user_id), Number(row.addressee_user_id)]);
          return sendJson({ ok: true, status: 'accepted' });
        }

        await db.query(`delete from friendships where id = $1 and status = 'pending'`, [row.id]);
        rtNotifyFriendsDirty([Number(row.requester_user_id), Number(row.addressee_user_id)]);
        return sendJson({ ok: true, status: 'declined' });
      }

      if (path === '/api/friends/remove' && req.method === 'POST') {
        const uid = authUserId(req);
        if (!uid) return sendJson({ ok: false, error: 'unauthorized' }, 401);

        const body = await readJson(req, 1_024);
        const friendUserId = Number(body?.friendUserId || 0);
        if (!Number.isSafeInteger(friendUserId) || friendUserId <= 0 || friendUserId === uid) {
          return sendJson({ ok: false, error: 'invalid_player_id' }, 400);
        }

        await db.query(
          `delete from friendships
           where (requester_user_id = $1 and addressee_user_id = $2)
              or (requester_user_id = $2 and addressee_user_id = $1)`,
          [uid, friendUserId]
        );
        rtNotifyFriendsDirty([uid, friendUserId]);
        return sendJson({ ok: true });
      }

      if (path === '/api/friends/invite-room' && req.method === 'POST') {
        const uid = authUserId(req);
        if (!uid) return sendJson({ ok: false, error: 'unauthorized' }, 401);

        const body = await readJson(req, 4_096);
        if (!body) return sendJson({ ok: false, error: 'invalid_request' }, 400);

        const game = body.game === 'mafia' || body.game === 'battleship' || body.game === 'race' ? body.game : null;
        if (!game) return sendJson({ ok: false, error: 'invalid_game' }, 400);

        const cleanCode = String(body.code || '')
          .trim()
          .toUpperCase()
          .replace(/[^A-Z0-9]/g, '')
          .slice(0, 8);
        if (cleanCode.length < 4) return sendJson({ ok: false, error: 'invalid_code' }, 400);

        const rawRecipients = Array.isArray(body.recipientIds) ? body.recipientIds : [];
        const targetIds = Array.from(
          new Set(
            rawRecipients
              .map((v) => Number(v))
              .filter((n) => Number.isSafeInteger(n) && n > 0 && n !== uid)
          )
        ).slice(0, 20);
        if (targetIds.length === 0) return sendJson({ ok: false, error: 'no_recipients' }, 400);

        const senderRes = await db.query<{ is_banned: boolean }>(
          `select is_banned from players where user_id = $1`,
          [uid]
        );
        if (senderRes.rows[0]?.is_banned) return sendJson({ ok: false, error: 'account_banned' }, 403);

        const recent = await db.query<{ created_at: string }>(
          `select created_at from direct_messages where sender_user_id = $1 order by id desc limit 1`,
          [uid]
        );
        if (recent.rows[0]?.created_at && Date.now() - Date.parse(recent.rows[0].created_at) < 3_000) {
          return sendJson({ ok: false, error: 'rate_limited' }, 429);
        }

        const frRes = await db.query<{ requester_user_id: string; addressee_user_id: string }>(
          `select requester_user_id, addressee_user_id
           from friendships
           where status = 'accepted'
             and (
               (requester_user_id = $1 and addressee_user_id = any($2::bigint[]))
               or (addressee_user_id = $1 and requester_user_id = any($2::bigint[]))
             )`,
          [uid, targetIds]
        );
        const validFriendIds = Array.from(
          new Set(
            frRes.rows.map((r) =>
              Number(String(r.requester_user_id) === String(uid) ? r.addressee_user_id : r.requester_user_id)
            )
          )
        );
        if (validFriendIds.length === 0) {
          return sendJson({ ok: false, error: 'no_valid_friends' }, 400);
        }

        const rawTitle = typeof body.roomTitle === 'string' ? body.roomTitle : '';
        const cleanTitle = rawTitle
          .replace(/[\u0000-\u001F\u007F]/g, ' ')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 36);
        const marker =
          game === 'mafia'
            ? `[MAFIA_INVITE:${cleanCode}] 🎭 Приглашаю в Крипто-Мафию${cleanTitle ? ` «${cleanTitle}»` : ''}!`
            : game === 'battleship'
              ? `[BS_INVITE:${cleanCode}] ⚓ Вызов на Морской бой${cleanTitle ? ` «${cleanTitle}»` : ''}!`
              : `[RACE_INVITE:${cleanCode}] 🏎️ Зову в Крипто Гран-При${cleanTitle ? ` «${cleanTitle}»` : ''}!`;
        const cleanText = marker.slice(0, 280);

        const saveRes = await db.query<{ state: Record<string, unknown> | null }>(
          `select state from saves where user_id = $1`,
          [uid]
        );
        const messageFrameId = resolveVerifiedMessageFrameId(saveRes.rows[0]?.state);

        const insertedInvites = await db.query<{
          id: number;
          sender_user_id: string;
          recipient_user_id: string;
          text: string;
          message_frame_id: string | null;
          read_at: string | null;
          created_at: string;
        }>(
          `insert into direct_messages (sender_user_id, recipient_user_id, text, message_frame_id)
           select $1, unnest($2::bigint[]), $3, $4
           returning id, sender_user_id, recipient_user_id, text, message_frame_id, read_at, created_at`,
          [uid, validFriendIds, cleanText, messageFrameId]
        );
        await touchPlayerPresence(uid);
        for (const row of insertedInvites.rows) {
          rtBroadcastDmMessage(uid, Number(row.recipient_user_id), {
            id: `dm_${row.id}`,
            senderId: String(row.sender_user_id),
            recipientId: String(row.recipient_user_id),
            text: row.text,
            messageFrameId: row.message_frame_id || 'msg_default',
            createdAt: row.created_at,
            readAt: row.read_at,
          });
        }

        return sendJson({
          ok: true,
          sentCount: validFriendIds.length,
          skippedCount: Math.max(0, targetIds.length - validFriendIds.length),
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
            return {
              id: String(r.user_id),
              username: r.username || '',
              nick: r.display_name || 'CryptoBum',
              avatar: r.avatar || '👤',
              tag: r.syndicate_tag || '',
              balance: sum ? sum.balance : Number(r.balance || 0),
              netWorth: Number(r.net_worth || 0),
              seasonPoints: Number(r.season_points || 0),
              isOnline: isWithinOnlineWindow(r.updated_at, nowMs),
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
        if (isResetAccount) {
          const prevTag = (targetCheck.rows[0]?.syndicate_tag || '').trim().toUpperCase().slice(0, 4);
          const resetBal =
            typeof applied.state.balance === 'number' && Number.isFinite(applied.state.balance)
              ? applied.state.balance
              : 100;
          await withTransaction(async (tx) => {
            await tx.query(
              `insert into saves (user_id, state, coins, updated_at)
               values ($1, $2::jsonb, $3::jsonb, now())
               on conflict (user_id) do update set
                 state = excluded.state, coins = excluded.coins, updated_at = now()`,
              [targetUserId, JSON.stringify(applied.state), JSON.stringify(coinsJson)]
            );
            if (prevTag) {
              const cRes = await tx.query<{ founder_user_id: string | null; member_roles: unknown }>(
                `select founder_user_id, member_roles from clans where tag = $1`,
                [prevTag]
              );
              const clanRow = cRes.rows[0];
              if (clanRow) {
                const isFounder = String(clanRow.founder_user_id || '') === String(targetUserId);
                const nextRoles =
                  clanRow.member_roles && typeof clanRow.member_roles === 'object' && !Array.isArray(clanRow.member_roles)
                    ? { ...(clanRow.member_roles as Record<string, unknown>) }
                    : {};
                delete nextRoles[String(targetUserId)];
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
                    [prevTag, targetUserId]
                  );
                  if (others.rows.length === 0) {
                    await tx.query(`delete from chat_messages where channel = 'clan' and clan_tag = $1`, [prevTag]);
                    await tx.query(`delete from clan_invites where clan_tag = $1`, [prevTag]);
                    await tx.query(`delete from clans where tag = $1`, [prevTag]);
                  } else {
                    const candidates = others.rows.map((cand) => {
                      const roleId = normalizeClanRole(nextRoles[String(cand.user_id)]);
                      const rank = CLAN_ROLE_RANK[roleId] || 1;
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
                      [prevTag, successor.user_id, String(successor.display_name || 'CryptoBum'), JSON.stringify(nextRoles)]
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
            await tx.query(
              `delete from clan_invites where invitee_user_id = $1 or inviter_user_id = $1`,
              [targetUserId]
            );
            await tx.query(
              `update players
               set avatar = '👤',
                   balance = $2,
                   net_worth = $2,
                   season_points = 0,
                   league_id = 'league_bronze',
                   syndicate_tag = null,
                   clan_joined_at = null,
                   cheat_strikes = 0,
                   cheat_reason = null,
                   is_banned = false,
                   score_verified = true,
                   updated_at = now()
               where user_id = $1`,
              [targetUserId, resetBal]
            );
          });
          return sendJson({ ok: true, targetUserId, state: applied.state, resetAccount: true });
        }

        await db.query(
          `insert into saves (user_id, state, coins, updated_at)
           values ($1, $2::jsonb, $3::jsonb, now())
           on conflict (user_id) do update set
             state = excluded.state, coins = excluded.coins, updated_at = now()`,
          [targetUserId, JSON.stringify(applied.state), JSON.stringify(coinsJson)]
        );

        const nowGrantMs = Date.now();
        const grantMarketSnap = sharedServerMarket.getSnapshot(nowGrantMs, MARKET_SECRET);
        const liveMarketCoins = grantMarketSnap.mode === 'full' ? grantMarketSnap.coins : [];
        const grantMetrics = computeSnapshotLeaderboardMetrics(
          applied.state,
          liveMarketCoins.length > 0 ? liveMarketCoins : (coinsJson as Array<{ id?: unknown; price?: unknown }>),
          nowGrantMs
        );
        const nextAvatar = grantMetrics.avatar;
        const nextBalance = grantMetrics.balance;
        const clearStrikes =
          Boolean(body.clearStrikes) || body.setBanned === false || isAdminUser(targetUserId);
        const banSet = body.setBanned === true ? true : body.setBanned === false ? false : null;
        await db.query(
          `update players
           set avatar = coalesce($2, avatar),
               balance = $3,
               net_worth = $4,
               season_points = $5,
               season_number = $6,
               league_id = $7,
               cheat_strikes = case when $8 then 0 else cheat_strikes end,
               cheat_reason = case when $8 then null else cheat_reason end,
               is_banned = coalesce($9, is_banned),
               score_verified = case when $9 = true then false when $8 then true else score_verified end,
               updated_at = now()
           where user_id = $1`,
          [
            targetUserId,
            nextAvatar,
            nextBalance,
            grantMetrics.netWorth,
            grantMetrics.seasonPoints,
            grantMetrics.seasonNumber,
            grantMetrics.leagueId,
            clearStrikes,
            banSet,
          ]
        );

        if (body.resetAdsLimit === true) {
          await db.query(
            `update players
             set daily_ads_date = null,
                 daily_ads_count = 0,
                 last_ad_reward_at = null,
                 updated_at = now()
             where user_id = $1`,
            [targetUserId]
          );
        }

        return sendJson({ ok: true, targetUserId, state: applied.state });
      }

      if (path === '/api/admin/reconcile-leaderboard' && req.method === 'POST') {
        const uid = authUserId(req);
        if (!uid) return sendJson({ error: 'unauthorized' }, 401);
        if (!isAdminUser(uid)) return sendJson({ error: 'forbidden' }, 403);

        const nowMs = Date.now();
        const reconcileMarketSnap = sharedServerMarket.getSnapshot(nowMs, MARKET_SECRET);
        const liveMarketCoins = reconcileMarketSnap.mode === 'full' ? reconcileMarketSnap.coins : [];
        const saveRowsRes = await db.query<{
          user_id: string | number;
          state: Record<string, unknown> | null;
          coins: Array<{ id?: unknown; price?: unknown }> | null;
        }>(`select user_id, state, coins from saves`);

        let updatedCount = 0;
        let activeSeasonNumber = 1;
        for (const row of saveRowsRes.rows) {
          const targetId = Number(row.user_id);
          if (!Number.isSafeInteger(targetId) || targetId <= 0 || !row.state) continue;
          const metrics = computeSnapshotLeaderboardMetrics(
            row.state,
            liveMarketCoins.length > 0 ? liveMarketCoins : row.coins,
            nowMs
          );
          activeSeasonNumber = metrics.seasonNumber;
          const isTargetAdmin = isAdminUser(targetId);
          await db.query(
            `update players
             set balance = $2,
                 net_worth = $3,
                 season_points = $4,
                 season_number = $5,
                 league_id = $6,
                 avatar = coalesce($7, avatar),
                 cheat_strikes = case when $8 then 0 else cheat_strikes end,
                 cheat_reason = case when $8 then null else cheat_reason end,
                 is_banned = case when $8 then false else is_banned end,
                 score_verified = case when $8 then true else score_verified end
             where user_id = $1`,
            [
              targetId,
              metrics.balance,
              metrics.netWorth,
              metrics.seasonPoints,
              metrics.seasonNumber,
              metrics.leagueId,
              metrics.avatar,
              isTargetAdmin,
            ]
          );
          updatedCount += 1;
        }

        return sendJson({ ok: true, updatedCount, seasonNumber: activeSeasonNumber });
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
        const subject = `[CryptoHobo · ${meta.subjectTag}] от ${authorLabel} (ID ${uid})`;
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
                signal: AbortSignal.timeout(6_000),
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

        const nowMs = Date.now();
        const todayUtc = new Date(nowMs).toISOString().slice(0, 10);
        const curSeason =
          Math.floor(Math.max(0, nowMs - SEASON_EPOCH_MS) / (SEASON_DAYS * 86_400_000)) + 1;

        const [rowsRes, savesMonRes] = await Promise.all([
          db.query<{
            traffic_source: string | null;
            first_trades_count: number;
            net_worth: number;
            created_at: string;
            updated_at: string;
            daily_ads_date: string | null;
            daily_ads_count: number | null;
          }>(
            `select traffic_source, first_trades_count, net_worth, created_at, updated_at,
                    daily_ads_date, daily_ads_count
             from players order by created_at desc limit 5000`
          ),
          db.query<{
            stars_spent: string | number | null;
            paying_users: string | number | null;
            season_pro_users: string | number | null;
          }>(
            `select
               coalesce(sum(greatest(0, coalesce((state->'donate'->>'totalStarsSpent')::double precision, 0))), 0) as stars_spent,
               count(*) filter (where coalesce((state->'donate'->>'totalStarsSpent')::double precision, 0) > 0) as paying_users,
               count(*) filter (where coalesce((state->'donate'->>'seasonPassProSeason')::int, 0) = $1) as season_pro_users
             from saves`,
            [curSeason]
          ),
        ]);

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
        let onlineNow = 0;
        let dau = 0;
        let wau = 0;
        let newToday = 0;
        let new7d = 0;
        let d1Base = 0;
        let d1Retained = 0;
        let d7Base = 0;
        let d7Retained = 0;
        let adsTodayCount = 0;

        for (const r of rowsRes.rows) {
          totalUsers += 1;
          const src = String(r.traffic_source || '').trim() || 'organic';
          const trades = Math.max(0, Math.trunc(Number(r.first_trades_count) || 0));
          const nw = Math.max(0, Number(r.net_worth) || 0);
          const createdAt = String(r.created_at || '');
          const updatedAt = String(r.updated_at || createdAt);
          const createdMs = Date.parse(createdAt);
          const updatedMs = Date.parse(updatedAt);

          if (Number.isFinite(updatedMs)) {
            const idleMs = nowMs - updatedMs;
            if (idleMs <= 5 * 60_000) onlineNow += 1;
            if (idleMs <= 24 * 3_600_000) dau += 1;
            if (idleMs <= 7 * 86_400_000) wau += 1;
          }
          if (Number.isFinite(createdMs)) {
            const ageMs = nowMs - createdMs;
            if (ageMs <= 24 * 3_600_000) newToday += 1;
            if (ageMs <= 7 * 86_400_000) new7d += 1;
            if (ageMs >= 24 * 3_600_000 && ageMs <= 72 * 3_600_000) {
              d1Base += 1;
              if (Number.isFinite(updatedMs) && updatedMs - createdMs >= 20 * 3_600_000) {
                d1Retained += 1;
              }
            }
            if (ageMs >= 7 * 86_400_000 && ageMs <= 21 * 86_400_000) {
              d7Base += 1;
              if (Number.isFinite(updatedMs) && updatedMs - createdMs >= 6 * 86_400_000) {
                d7Retained += 1;
              }
            }
          }
          if (String(r.daily_ads_date || '') === todayUtc) {
            adsTodayCount += Math.max(0, Math.trunc(Number(r.daily_ads_count) || 0));
          }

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

        const monRow = savesMonRes.rows[0];
        const liveOps = {
          onlineNow,
          dau,
          wau,
          newToday,
          new7d,
          retentionD1Pct: d1Base > 0 ? Math.round((d1Retained / d1Base) * 100) : 0,
          retentionD1Base: d1Base,
          retentionD7Pct: d7Base > 0 ? Math.round((d7Retained / d7Base) * 100) : 0,
          retentionD7Base: d7Base,
          adsTodayCount,
          starsSpentTotal: Math.round(Number(monRow?.stars_spent) || 0),
          payingUsersCount: Math.trunc(Number(monRow?.paying_users) || 0),
          seasonProCount: Math.trunc(Number(monRow?.season_pro_users) || 0),
          seasonNumber: curSeason,
        };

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

        return sendJson({ ok: true, totalUsers, sources, liveOps });
      }

      if (path === '/api/admin/run-retention-pushes' && req.method === 'POST') {
        const providedCron = (req.headers.get('x-cron-secret') || '').trim();
        const cronAuthed = Boolean(CRON_SECRET && providedCron && secretMatches(providedCron, CRON_SECRET));
        if (!cronAuthed) {
          const uid = authUserId(req);
          if (!uid) return sendJson({ error: 'unauthorized' }, 401);
          if (!isAdminUser(uid)) return sendJson({ error: 'forbidden' }, 403);
        }
        const sweep = await runOfflineRetentionSweep(Date.now());
        return sendJson(sweep);
      }

      // ─── Crypto Mafia Multiplayer Rooms ──────────────────────────────────────
      interface DbMafiaRoom {
        id: number;
        code: string;
        title: string;
        host_user_id: string | number;
        is_public: boolean;
        password_hash: string;
        max_players: number;
        status: MafiaPhase;
        round_num: number;
        phase_ends_at: string | null;
        winner: '' | MafiaTeam;
        config: unknown;
        game_state: unknown;
        updated_at: string;
      }

      const loadMafiaPlayers = async (roomId: number): Promise<MafiaPlayerRow[]> => {
        const res = await db.query<Record<string, unknown>>(
          `select user_id, seat, nick, avatar, is_ready, alive, role, voted_for_user_id, last_seen_at
           from mafia_room_players where room_id = $1 order by seat asc`,
          [roomId]
        );
        return res.rows.map((r) => ({
          userId: Number(r.user_id),
          seat: Number(r.seat) || 1,
          nick: String(r.nick || 'CryptoBum'),
          avatar: String(r.avatar || '👤'),
          isReady: Boolean(r.is_ready),
          alive: Boolean(r.alive),
          role: String(r.role || '') as MafiaRoleId | '',
          votedForUserId: r.voted_for_user_id === null || r.voted_for_user_id === undefined ? null : Number(r.voted_for_user_id),
          lastSeenAt: String(r.last_seen_at || new Date().toISOString()),
        }));
      };

      const loadMafiaMessages = async (roomId: number): Promise<MafiaMessageRow[]> => {
        const res = await db.query<Record<string, unknown>>(
          `select id, channel, user_id, sender_name, avatar, text, created_at
           from mafia_messages where room_id = $1 order by id desc limit 120`,
          [roomId]
        );
        return res.rows
          .map((r) => ({
            id: Number(r.id),
            channel: String(r.channel) as MafiaChatChannel,
            userId: r.user_id === null || r.user_id === undefined ? null : Number(r.user_id),
            senderName: String(r.sender_name || 'Система'),
            avatar: String(r.avatar || '🎭'),
            text: String(r.text || ''),
            createdAt: String(r.created_at || new Date().toISOString()),
          }))
          .reverse();
      };

      const pushMafiaSystemMsg = async (roomId: number, text: string) => {
        await db.query(
          `insert into mafia_messages (room_id, channel, user_id, sender_name, avatar, text)
           values ($1, 'system', null, 'Ведущий', '🎭', $2)`,
          [roomId, text.slice(0, 320)]
        );
      };

      const advanceMafiaPhaseIfNeeded = async (roomId: number): Promise<DbMafiaRoom | null> => {
        const roomRes = await db.query<DbMafiaRoom>(
          `select id, code, title, host_user_id, is_public, password_hash, max_players, status,
                  round_num, phase_ends_at, winner, config, game_state, updated_at
           from mafia_rooms where id = $1`,
          [roomId]
        );
        let room = roomRes.rows[0] || null;
        if (!room) return null;
        if (room.status === 'lobby' || room.status === 'finished') return room;

        const nowMs = Date.now();
        const endsMs = room.phase_ends_at ? Date.parse(room.phase_ends_at) : 0;
        const players = await loadMafiaPlayers(roomId);
        const config = normalizeMafiaConfig(room.config);
        const gs = normalizeMafiaGameState(room.game_state);

        if (room.status === 'role_reveal') {
          if (endsMs && nowMs < endsMs) return room;
          const nextEnds = new Date(nowMs + config.nightSec * 1000).toISOString();
          const upd = await db.query<DbMafiaRoom>(
            `update mafia_rooms
             set status = 'night', round_num = 1, phase_ends_at = $2, updated_at = now()
             where id = $1 and status = 'role_reveal'
             returning *`,
            [roomId, nextEnds]
          );
          if (upd.rows[0]) {
            await pushMafiaSystemMsg(
              roomId,
              '🌙 Город засыпает — наступает Ночь 1. Скамеры, Хакер, Админ и ДДоСер делают свой выбор.'
            );
            room = upd.rows[0];
            rtNotifyRoomDirty('mafia', String(room.code || ''), false);
          }
          return room;
        }

        if (room.status === 'night') {
          const allActed = areAllNightActionsSubmitted(players, gs);
          const timedOut = !endsMs || nowMs >= endsMs;
          if (!allActed && !timedOut) return room;

          const resolved = resolveMafiaNight(room.round_num, players, gs, config);
          const nextPlayers = players.map((p) =>
            resolved.killedUserId && p.userId === resolved.killedUserId ? { ...p, alive: false } : p
          );
          const winner = evaluateMafiaWinner(nextPlayers);
          const nextStatus: MafiaPhase = winner ? 'finished' : 'day_discuss';
          const nextEnds = winner ? null : new Date(nowMs + config.discussSec * 1000).toISOString();

          const potBeforeNight = Math.max(0, Math.floor(Number(gs.potUsd) || 0));
          const shouldSettleNight = Boolean(
            (winner === 'town' || winner === 'mafia') && potBeforeNight > 0 && !gs.payoutSettled
          );
          if (shouldSettleNight) {
            resolved.nextState.payoutSettled = true;
          }

          const upd = await db.query<DbMafiaRoom>(
            `update mafia_rooms
             set status = $2, phase_ends_at = $3, winner = $4, game_state = $5::jsonb, updated_at = now()
             where id = $1 and status = 'night' and round_num = $6
             returning *`,
            [roomId, nextStatus, nextEnds, winner, JSON.stringify(resolved.nextState), room.round_num]
          );
          if (upd.rows[0]) {
            if (resolved.killedUserId) {
              await db.query(
                `update mafia_room_players set alive = false where room_id = $1 and user_id = $2`,
                [roomId, resolved.killedUserId]
              );
            }
            await db.query(
              `update mafia_room_players set voted_for_user_id = null where room_id = $1`,
              [roomId]
            );
            await pushMafiaSystemMsg(roomId, resolved.summaryRu);
            if (winner === 'town') {
              await pushMafiaSystemMsg(roomId, '🏆 Победа Мирных! Все скамеры разоблачены и выгнаны с биржи.');
            } else if (winner === 'mafia') {
              await pushMafiaSystemMsg(roomId, '🎭 Победа Скамеров! Мафия захватила контроль над рынком.');
            }
            if (winner === 'town' || winner === 'mafia') {
              for (const p of nextPlayers) {
                const isMaf = isMafiaTeamRole(p.role);
                const won = (winner === 'mafia' && isMaf) || (winner === 'town' && !isMaf);
                await db.query(
                  `update players set mafia_games = mafia_games + 1, mafia_wins = mafia_wins + $2 where user_id = $1`,
                  [p.userId, won ? 1 : 0]
                );
              }
              if (shouldSettleNight) {
                const winners = nextPlayers.filter((p) => {
                  const isMaf = isMafiaTeamRole(p.role);
                  return (winner === 'mafia' && isMaf) || (winner === 'town' && !isMaf);
                });
                const share = winners.length > 0 ? Math.floor(potBeforeNight / winners.length) : 0;
                if (share > 0) {
                  await withTransaction(async (tx) => {
                    for (const w of winners) {
                      await applyRaceCashMutation(w.userId, share, false, tx);
                    }
                  });
                  await pushMafiaSystemMsg(
                    roomId,
                    `💰 Призовой банк $${potBeforeNight} разделён между победителями (+$${share} каждому)!`
                  );
                }
              }
            }
            room = upd.rows[0];
            rtNotifyRoomDirty('mafia', String(room.code || ''), room.status === 'finished');
          }
          return room;
        }

        if (room.status === 'day_discuss') {
          const alivePlayers = players.filter((p) => p.alive);
          const readyAliveCount = gs.readyToVoteIds.filter((id) =>
            alivePlayers.some((p) => p.userId === id)
          ).length;
          const majorityReady = alivePlayers.length > 0 && readyAliveCount > alivePlayers.length / 2;
          const timedOut = !endsMs || nowMs >= endsMs;
          if (!majorityReady && !timedOut) return room;

          const nextEnds = new Date(nowMs + MAFIA_VOTE_SEC * 1000).toISOString();
          const upd = await db.query<DbMafiaRoom>(
            `update mafia_rooms
             set status = 'day_vote', phase_ends_at = $2, updated_at = now()
             where id = $1 and status = 'day_discuss' and round_num = $3
             returning *`,
            [roomId, nextEnds, room.round_num]
          );
          if (upd.rows[0]) {
            await db.query(
              `update mafia_room_players set voted_for_user_id = null where room_id = $1`,
              [roomId]
            );
            await pushMafiaSystemMsg(roomId, `🗳️ День ${room.round_num}: время голосования! Выберите подозреваемого или пропустите.`);
            room = upd.rows[0];
            rtNotifyRoomDirty('mafia', String(room.code || ''), false);
          }
          return room;
        }

        if (room.status === 'day_vote') {
          const alivePlayers = players.filter((p) => p.alive);
          const allVoted = alivePlayers.length > 0 && alivePlayers.every((p) => p.votedForUserId !== null);
          const timedOut = !endsMs || nowMs >= endsMs;
          if (!allVoted && !timedOut) return room;

          const resolved = resolveMafiaDayVote(room.round_num, players, gs, config);
          const nextPlayers = players.map((p) =>
            resolved.eliminatedUserId && p.userId === resolved.eliminatedUserId ? { ...p, alive: false } : p
          );
          const winner = evaluateMafiaWinner(nextPlayers);
          const nextStatus: MafiaPhase = winner ? 'finished' : 'night';
          const nextRound = winner ? room.round_num : room.round_num + 1;
          const nextEnds = winner ? null : new Date(nowMs + config.nightSec * 1000).toISOString();

          const potBeforeVote = Math.max(0, Math.floor(Number(gs.potUsd) || 0));
          const shouldSettleVote = Boolean(
            (winner === 'town' || winner === 'mafia') && potBeforeVote > 0 && !gs.payoutSettled
          );
          if (shouldSettleVote) {
            resolved.nextState.payoutSettled = true;
          }

          const upd = await db.query<DbMafiaRoom>(
            `update mafia_rooms
             set status = $2, round_num = $3, phase_ends_at = $4, winner = $5, game_state = $6::jsonb, updated_at = now()
             where id = $1 and status = 'day_vote' and round_num = $7
             returning *`,
            [roomId, nextStatus, nextRound, nextEnds, winner, JSON.stringify(resolved.nextState), room.round_num]
          );
          if (upd.rows[0]) {
            if (resolved.eliminatedUserId) {
              await db.query(
                `update mafia_room_players set alive = false where room_id = $1 and user_id = $2`,
                [roomId, resolved.eliminatedUserId]
              );
            }
            await db.query(
              `update mafia_room_players set voted_for_user_id = null where room_id = $1`,
              [roomId]
            );
            await pushMafiaSystemMsg(roomId, resolved.summaryRu);
            if (winner === 'town') {
              await pushMafiaSystemMsg(roomId, '🏆 Победа Мирных! Все скамеры разоблачены.');
            } else if (winner === 'mafia') {
              await pushMafiaSystemMsg(roomId, '🎭 Победа Скамеров! Город пал под их контролем.');
            }
            if (winner === 'town' || winner === 'mafia') {
              for (const p of nextPlayers) {
                const isMaf = isMafiaTeamRole(p.role);
                const won = (winner === 'mafia' && isMaf) || (winner === 'town' && !isMaf);
                await db.query(
                  `update players set mafia_games = mafia_games + 1, mafia_wins = mafia_wins + $2 where user_id = $1`,
                  [p.userId, won ? 1 : 0]
                );
              }
              if (shouldSettleVote) {
                const winners = nextPlayers.filter((p) => {
                  const isMaf = isMafiaTeamRole(p.role);
                  return (winner === 'mafia' && isMaf) || (winner === 'town' && !isMaf);
                });
                const share = winners.length > 0 ? Math.floor(potBeforeVote / winners.length) : 0;
                if (share > 0) {
                  await withTransaction(async (tx) => {
                    for (const w of winners) {
                      await applyRaceCashMutation(w.userId, share, false, tx);
                    }
                  });
                  await pushMafiaSystemMsg(
                    roomId,
                    `💰 Призовой банк $${potBeforeVote} разделён между победителями (+$${share} каждому)!`
                  );
                }
              }
            }
            room = upd.rows[0];
            rtNotifyRoomDirty('mafia', String(room.code || ''), room.status === 'finished');
          }
          return room;
        }

        return room;
      };

      const buildDevMafiaView = async (roomId: number, viewerUserId: number): Promise<MafiaRoomView | null> => {
        const room = await advanceMafiaPhaseIfNeeded(roomId);
        if (!room) return null;
        const players = await loadMafiaPlayers(roomId);
        const messages = await loadMafiaMessages(roomId);
        return buildSanitizedMafiaRoomView({
          room: {
            id: Number(room.id),
            code: String(room.code),
            title: String(room.title),
            hostUserId: Number(room.host_user_id),
            isPublic: Boolean(room.is_public),
            hasPassword: Boolean(room.password_hash),
            maxPlayers: Number(room.max_players) || 8,
            status: room.status,
            roundNum: Number(room.round_num) || 0,
            phaseEndsAt: room.phase_ends_at ? String(room.phase_ends_at) : null,
            winner: (room.winner || '') as '' | MafiaTeam,
            config: normalizeMafiaConfig(room.config),
            gameState: normalizeMafiaGameState(room.game_state),
          },
          players,
          messages,
          viewerUserId,
        });
      };

      const loadPlayerCashSnap = async (targetUid: number): Promise<{ balance: number; adminRevision: number }> => {
        const sRes = await db.query<{ state: unknown }>(`select state from saves where user_id = $1`, [targetUid]);
        const st =
          sRes.rows[0]?.state && typeof sRes.rows[0].state === 'object' && !Array.isArray(sRes.rows[0].state)
            ? (sRes.rows[0].state as Record<string, unknown>)
            : null;
        if (st && Number.isFinite(Number(st.balance))) {
          return {
            balance: Math.max(0, Number(st.balance) || 0),
            adminRevision: Math.max(0, Math.floor(Number(st.adminRevision) || 0)),
          };
        }
        const pRes = await db.query<{ balance: number | string }>(
          `select balance from players where user_id = $1`,
          [targetUid]
        );
        return { balance: Math.max(0, Number(pRes.rows[0]?.balance ?? 100) || 0), adminRevision: 0 };
      };

      const loadPlayerIdentity = async (uid: number): Promise<{ nick: string; avatar: string }> => {
        const pRes = await db.query<{ display_name: string | null; avatar: string | null }>(
          `select display_name, avatar from players where user_id = $1`,
          [uid]
        );
        return {
          nick: String(pRes.rows[0]?.display_name || 'CryptoBum').slice(0, 24),
          avatar: String(pRes.rows[0]?.avatar || '👤').slice(0, 32),
        };
      };

      const leaveAllMafiaRoomsForUser = async (uid: number, exceptRoomId?: number) => {
        const joinedRes = await db.query<{ room_id: number }>(
          `select room_id from mafia_room_players where user_id = $1`,
          [uid]
        );
        for (const row of joinedRes.rows) {
          const rid = Number(row.room_id);
          if (exceptRoomId && rid === exceptRoomId) continue;
          const roomRes = await db.query<DbMafiaRoom>(
            `select id, code, host_user_id, status, round_num, game_state from mafia_rooms where id = $1`,
            [rid]
          );
          const rm = roomRes.rows[0];
          if (!rm) continue;
          await db.query(`delete from mafia_room_players where room_id = $1 and user_id = $2`, [rid, uid]);
          const rem = await loadMafiaPlayers(rid);
          if (rem.length === 0) {
            await db.query(`delete from mafia_rooms where id = $1`, [rid]);
          } else {
            if (Number(rm.host_user_id) === uid) {
              await db.query(`update mafia_rooms set host_user_id = $2, updated_at = now() where id = $1`, [
                rid,
                rem[0].userId,
              ]);
            }
            if (rm.status !== 'lobby' && rm.status !== 'finished') {
              const winner = evaluateMafiaWinner(rem);
              if (winner) {
                const gs = normalizeMafiaGameState(rm.game_state);
                const potUsd = Math.max(0, Math.floor(Number(gs.potUsd) || 0));
                const shouldSettle = potUsd > 0 && !gs.payoutSettled;
                const nextGs = shouldSettle ? { ...gs, payoutSettled: true } : gs;
                const claimed = await db.query<{ id: number }>(
                  `update mafia_rooms set status = 'finished', winner = $2, phase_ends_at = null, game_state = $3::jsonb, updated_at = now()
                   where id = $1 and status <> 'finished' returning id`,
                  [rid, winner, JSON.stringify(nextGs)]
                );
                if (claimed.rows[0]) {
                  await pushMafiaSystemMsg(
                    rid,
                    winner === 'town'
                      ? '🏆 Победа Мирных! Последний скамер покинул партию.'
                      : '🎭 Победа Скамеров! Мафия получила численное преимущество.'
                  );
                  if (shouldSettle) {
                    const winners = rem.filter((p) => {
                      const isMaf = isMafiaTeamRole(p.role);
                      return (winner === 'mafia' && isMaf) || (winner === 'town' && !isMaf);
                    });
                    const share = winners.length > 0 ? Math.floor(potUsd / winners.length) : 0;
                    if (share > 0) {
                      await withTransaction(async (tx) => {
                        for (const w of winners) {
                          await applyRaceCashMutation(w.userId, share, false, tx);
                        }
                      });
                      await pushMafiaSystemMsg(
                        rid,
                        `💰 Призовой банк $${potUsd} разделён между победителями (+$${share} каждому)!`
                      );
                    }
                  }
                }
              }
            }
          }
          rtNotifyRoomDirty('mafia', String(rm.code || ''), true);
        }
      };

      if (path === '/api/mafia/rooms' && req.method === 'GET') {
        const uid = authUserId(req);
        if (!uid) return sendJson({ error: 'unauthorized' }, 401);

        // Clean up empty / stale rooms older than 3 hours
        await db.query(
          `delete from mafia_rooms where updated_at < now() - interval '3 hours'`
        );

        const myRes = await db.query<{ code: string }>(
          `select r.code from mafia_room_players p
           join mafia_rooms r on r.id = p.room_id
           where p.user_id = $1 order by p.joined_at desc limit 1`,
          [uid]
        );
        const myRoomCode = myRes.rows[0]?.code || null;

        const roomsRes = await db.query<Record<string, unknown>>(
          `select r.id, r.code, r.title, r.host_user_id, r.is_public,
                  (r.password_hash <> '') as has_password,
                  r.max_players, r.status, r.round_num, r.config,
                  coalesce(h.display_name, 'Host') as host_nick,
                  count(p.user_id)::int as player_count,
                  bool_or(p.user_id = $1) as is_joined
           from mafia_rooms r
           left join players h on h.user_id = r.host_user_id
           left join mafia_room_players p on p.room_id = r.id
           where r.is_public = true or p.user_id = $1
           group by r.id, h.display_name
           having count(p.user_id) > 0
           order by (r.status = 'lobby') desc, r.updated_at desc
           limit 30`,
          [uid]
        );

        const rooms = roomsRes.rows.map((r) => {
          const cfg = normalizeMafiaConfig(r.config);
          return {
            id: Number(r.id),
            code: String(r.code),
            title: String(r.title),
            hostUserId: Number(r.host_user_id),
            hostNick: String(r.host_nick || 'Host'),
            isPublic: Boolean(r.is_public),
            hasPassword: Boolean(r.has_password),
            maxPlayers: Number(r.max_players) || 8,
            playerCount: Number(r.player_count) || 0,
            status: String(r.status) as MafiaPhase,
            roundNum: Number(r.round_num) || 0,
            discussSec: cfg.discussSec,
            nightSec: cfg.nightSec,
            revealRoleOnDeath: cfg.revealRoleOnDeath,
            entryFeeUsd: cfg.entryFeeUsd,
            isJoined: Boolean(r.is_joined),
          };
        });

        return sendJson({ ok: true, rooms, myRoomCode });
      }

      if (path === '/api/mafia/room' && req.method === 'GET') {
        const uid = authUserId(req);
        if (!uid) return sendJson({ error: 'unauthorized' }, 401);

        const reqCode = sanitizeMafiaRoomCode(url.searchParams.get('code') || '');
        let roomId: number | null = null;
        if (reqCode) {
          const rRes = await db.query<{ id: number }>(
            `select r.id from mafia_rooms r
             join mafia_room_players p on p.room_id = r.id and p.user_id = $2
             where r.code = $1`,
            [reqCode, uid]
          );
          roomId = rRes.rows[0]?.id ? Number(rRes.rows[0].id) : null;
        } else {
          const rRes = await db.query<{ room_id: number }>(
            `select room_id from mafia_room_players where user_id = $1 order by joined_at desc limit 1`,
            [uid]
          );
          roomId = rRes.rows[0]?.room_id ? Number(rRes.rows[0].room_id) : null;
        }

        if (!roomId) return sendJson({ ok: false, error: 'not_in_room' }, 404);
        await db.query(
          `update mafia_room_players set last_seen_at = now() where room_id = $1 and user_id = $2`,
          [roomId, uid]
        );
        const view = await buildDevMafiaView(roomId, uid);
        if (!view) return sendJson({ ok: false, error: 'room_not_found' }, 404);
        const myEconomy = await loadPlayerCashSnap(uid);
        return sendJson({ ok: true, room: view, myEconomy });
      }

      if (path === '/api/mafia/rooms/create' && req.method === 'POST') {
        const uid = authUserId(req);
        if (!uid) return sendJson({ error: 'unauthorized' }, 401);
        const body = await readJson(req, 4_000);
        if (!body) return sendJson({ ok: false, error: 'invalid_request' }, 400);

        const title = sanitizeMafiaRoomTitle(body.title);
        if (title.length < 2) return sendJson({ ok: false, error: 'invalid_title' }, 400);
        const isPublic = body.isPublic !== false;
        const maxPlayers = Math.max(
          MAFIA_MIN_PLAYERS,
          Math.min(MAFIA_MAX_PLAYERS, Math.floor(Number(body.maxPlayers) || 8))
        );
        const config = normalizeMafiaConfig({
          discussSec: body.discussSec,
          nightSec: body.nightSec,
          revealRoleOnDeath: body.revealRoleOnDeath,
          entryFeeUsd: body.entryFeeUsd,
        });
        if (config.entryFeeUsd > 0) {
          const snap = await loadPlayerCashSnap(uid);
          if (snap.balance < config.entryFeeUsd) {
            return sendJson({ ok: false, error: 'insufficient_balance' }, 400);
          }
        }
        const passwordRaw = typeof body.password === 'string' ? body.password.trim() : '';
        if (passwordRaw.length > 24) return sendJson({ ok: false, error: 'invalid_password' }, 400);
        const passwordHash = passwordRaw ? await hashRoomPassword(passwordRaw) : '';

        await leaveAllMafiaRoomsForUser(uid);

        let createdRoomId: number | null = null;
        for (let attempt = 0; attempt < 6; attempt++) {
          const code = generateMafiaRoomCode();
          try {
            const ins = await db.query<{ id: number }>(
              `insert into mafia_rooms (code, title, host_user_id, is_public, password_hash, max_players, config, game_state)
               values ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb)
               returning id`,
              [
                code,
                title,
                uid,
                isPublic,
                passwordHash,
                maxPlayers,
                JSON.stringify(config),
                JSON.stringify(createEmptyMafiaGameState()),
              ]
            );
            createdRoomId = Number(ins.rows[0].id);
            break;
          } catch {
            // retry on rare code collision
          }
        }
        if (!createdRoomId) return sendJson({ ok: false, error: 'create_failed' }, 500);

        const ident = await loadPlayerIdentity(uid);
        await db.query(
          `insert into mafia_room_players (room_id, user_id, seat, nick, avatar, is_ready, alive)
           values ($1, $2, 1, $3, $4, true, true)`,
          [createdRoomId, uid, ident.nick, ident.avatar]
        );
        await pushMafiaSystemMsg(
          createdRoomId,
          `🎭 ${ident.nick} создал(а) комнату «${title}»${config.entryFeeUsd > 0 ? ` · ставка $${config.entryFeeUsd}` : ''}. Ждём от 5 игроков!`
        );

        const view = await buildDevMafiaView(createdRoomId, uid);
        if (view?.code) rtNotifyRoomDirty('mafia', view.code, true);
        return sendJson({ ok: true, room: view });
      }

      if (path === '/api/mafia/rooms/join' && req.method === 'POST') {
        const uid = authUserId(req);
        if (!uid) return sendJson({ error: 'unauthorized' }, 401);
        const body = await readJson(req, 4_000);
        const code = sanitizeMafiaRoomCode(body?.code);
        const password = typeof body?.password === 'string' ? body.password : '';
        if (code.length < 4) return sendJson({ ok: false, error: 'invalid_code' }, 400);

        const rRes = await db.query<DbMafiaRoom>(
          `select * from mafia_rooms where code = $1`,
          [code]
        );
        const room = rRes.rows[0];
        if (!room) return sendJson({ ok: false, error: 'room_not_found' }, 404);

        const existingPlayers = await loadMafiaPlayers(Number(room.id));
        const alreadySeated = existingPlayers.some((p) => p.userId === uid);
        if (alreadySeated) {
          const view = await buildDevMafiaView(Number(room.id), uid);
          return sendJson({ ok: true, room: view });
        }

        if (room.status !== 'lobby') {
          return sendJson({ ok: false, error: 'game_already_started' }, 409);
        }
        if (existingPlayers.length >= Number(room.max_players)) {
          return sendJson({ ok: false, error: 'room_full' }, 409);
        }
        if (room.password_hash) {
          const okPw = await verifyRoomPassword(password, room.password_hash);
          if (!okPw) return sendJson({ ok: false, error: 'wrong_password' }, 403);
        }
        const roomCfg = normalizeMafiaConfig(room.config);
        if (roomCfg.entryFeeUsd > 0) {
          const snap = await loadPlayerCashSnap(uid);
          if (snap.balance < roomCfg.entryFeeUsd) {
            return sendJson({ ok: false, error: 'insufficient_balance' }, 400);
          }
        }

        await leaveAllMafiaRoomsForUser(uid, Number(room.id));
        const usedSeats = new Set(existingPlayers.map((p) => p.seat));
        let seat = 1;
        while (usedSeats.has(seat) && seat <= MAFIA_MAX_PLAYERS) seat += 1;

        const ident = await loadPlayerIdentity(uid);
        await db.query(
          `insert into mafia_room_players (room_id, user_id, seat, nick, avatar, is_ready, alive)
           values ($1, $2, $3, $4, $5, false, true)
           on conflict (room_id, user_id) do update set last_seen_at = now()`,
          [Number(room.id), uid, seat, ident.nick, ident.avatar]
        );
        await db.query(`update mafia_rooms set updated_at = now() where id = $1`, [Number(room.id)]);
        await pushMafiaSystemMsg(Number(room.id), `➕ ${ident.nick} зашёл(а) в комнату.`);

        const view = await buildDevMafiaView(Number(room.id), uid);
        rtNotifyRoomDirty('mafia', code, true);
        return sendJson({ ok: true, room: view });
      }

      if (path === '/api/mafia/rooms/leave' && req.method === 'POST') {
        const uid = authUserId(req);
        if (!uid) return sendJson({ error: 'unauthorized' }, 401);
        await leaveAllMafiaRoomsForUser(uid);
        return sendJson({ ok: true });
      }

      if (path === '/api/mafia/rooms/ready' && req.method === 'POST') {
        const uid = authUserId(req);
        if (!uid) return sendJson({ error: 'unauthorized' }, 401);
        const body = await readJson(req, 2_000);
        const code = sanitizeMafiaRoomCode(body?.code);
        const rRes = await db.query<DbMafiaRoom>(
          `select r.* from mafia_rooms r
           join mafia_room_players p on p.room_id = r.id and p.user_id = $2
           where r.code = $1`,
          [code, uid]
        );
        const room = rRes.rows[0];
        if (!room) return sendJson({ ok: false, error: 'not_in_room' }, 404);

        if (room.status === 'lobby') {
          await db.query(
            `update mafia_room_players set is_ready = not is_ready, last_seen_at = now()
             where room_id = $1 and user_id = $2`,
            [Number(room.id), uid]
          );
        } else if (room.status === 'day_discuss') {
          const players = await loadMafiaPlayers(Number(room.id));
          const me = players.find((p) => p.userId === uid);
          if (!me || !me.alive) return sendJson({ ok: false, error: 'not_alive' }, 403);
          const gs = normalizeMafiaGameState(room.game_state);
          const nextReady = gs.readyToVoteIds.includes(uid)
            ? gs.readyToVoteIds.filter((id) => id !== uid)
            : [...gs.readyToVoteIds, uid];
          await db.query(
            `update mafia_rooms set game_state = $2::jsonb, updated_at = now() where id = $1`,
            [Number(room.id), JSON.stringify({ ...gs, readyToVoteIds: nextReady })]
          );
        }

        const view = await buildDevMafiaView(Number(room.id), uid);
        rtNotifyRoomDirty('mafia', code, false);
        return sendJson({ ok: true, room: view });
      }

      if (path === '/api/mafia/rooms/kick' && req.method === 'POST') {
        const uid = authUserId(req);
        if (!uid) return sendJson({ error: 'unauthorized' }, 401);
        const body = await readJson(req, 2_000);
        const code = sanitizeMafiaRoomCode(body?.code);
        const targetUserId = Number(body?.targetUserId);
        if (!Number.isSafeInteger(targetUserId) || targetUserId <= 0 || targetUserId === uid) {
          return sendJson({ ok: false, error: 'invalid_target' }, 400);
        }
        const rRes = await db.query<DbMafiaRoom>(
          `select * from mafia_rooms where code = $1`,
          [code]
        );
        const room = rRes.rows[0];
        if (!room || Number(room.host_user_id) !== uid) return sendJson({ ok: false, error: 'forbidden' }, 403);
        if (room.status !== 'lobby') return sendJson({ ok: false, error: 'only_in_lobby' }, 409);

        await db.query(`delete from mafia_room_players where room_id = $1 and user_id = $2`, [
          Number(room.id),
          targetUserId,
        ]);
        const view = await buildDevMafiaView(Number(room.id), uid);
        rtNotifyRoomDirty('mafia', code, true);
        return sendJson({ ok: true, room: view });
      }

      if (path === '/api/mafia/rooms/start' && req.method === 'POST') {
        const uid = authUserId(req);
        if (!uid) return sendJson({ error: 'unauthorized' }, 401);
        const body = await readJson(req, 2_000);
        const code = sanitizeMafiaRoomCode(body?.code);
        const rRes = await db.query<DbMafiaRoom>(`select * from mafia_rooms where code = $1`, [code]);
        const room = rRes.rows[0];
        if (!room || Number(room.host_user_id) !== uid) return sendJson({ ok: false, error: 'forbidden' }, 403);
        if (room.status !== 'lobby') return sendJson({ ok: false, error: 'already_started' }, 409);

        const players = await loadMafiaPlayers(Number(room.id));
        if (players.length < MAFIA_MIN_PLAYERS) {
          return sendJson({ ok: false, error: 'need_more_players' }, 400);
        }

        const cfg = normalizeMafiaConfig(room.config);
        const startGs = createEmptyMafiaGameState();
        if (cfg.entryFeeUsd > 0) {
          const debitRes = await withTransaction(async (tx) => {
            const charged: number[] = [];
            for (const p of players) {
              const d = await applyRaceCashMutation(p.userId, -cfg.entryFeeUsd, true, tx);
              if (!d.ok) {
                for (const ru of charged) {
                  await applyRaceCashMutation(ru, cfg.entryFeeUsd, false, tx);
                }
                return { ok: false as const };
              }
              charged.push(p.userId);
            }
            return { ok: true as const };
          });
          if (!debitRes.ok) {
            return sendJson({ ok: false, error: 'insufficient_balance' }, 400);
          }
          startGs.potUsd = cfg.entryFeeUsd * players.length;
          startGs.payoutSettled = false;
        }

        const roles = shuffleMafiaRoles(buildMafiaRolePool(players.length));
        for (let i = 0; i < players.length; i++) {
          await db.query(
            `update mafia_room_players set role = $3, alive = true, voted_for_user_id = null, is_ready = false
             where room_id = $1 and user_id = $2`,
            [Number(room.id), players[i].userId, roles[i]]
          );
        }
        const revealEnds = new Date(Date.now() + MAFIA_ROLE_REVEAL_SEC * 1000).toISOString();
        await db.query(
          `update mafia_rooms
           set status = 'role_reveal', round_num = 1, phase_ends_at = $2, winner = '',
               game_state = $3::jsonb, updated_at = now()
           where id = $1`,
          [Number(room.id), revealEnds, JSON.stringify(startGs)]
        );
        await pushMafiaSystemMsg(
          Number(room.id),
          `🎬 Партия началась (${players.length} игроков${startGs.potUsd ? ` · банк $${startGs.potUsd}` : ''})! Изучите свою секретную роль — через ${MAFIA_ROLE_REVEAL_SEC}с наступит Ночь 1.`
        );
        const view = await buildDevMafiaView(Number(room.id), uid);
        rtNotifyRoomDirty('mafia', code, true);
        const myEconomy = await loadPlayerCashSnap(uid);
        return sendJson({ ok: true, room: view, myEconomy });
      }

      if (path === '/api/mafia/rooms/restart' && req.method === 'POST') {
        const uid = authUserId(req);
        if (!uid) return sendJson({ error: 'unauthorized' }, 401);
        const body = await readJson(req, 2_000);
        const code = sanitizeMafiaRoomCode(body?.code);
        const rRes = await db.query<DbMafiaRoom>(`select * from mafia_rooms where code = $1`, [code]);
        const room = rRes.rows[0];
        if (!room || Number(room.host_user_id) !== uid) return sendJson({ ok: false, error: 'forbidden' }, 403);
        if (room.status !== 'finished') return sendJson({ ok: false, error: 'not_finished' }, 409);

        await db.query(
          `update mafia_room_players set role = '', alive = true, voted_for_user_id = null, is_ready = (user_id = $2)
           where room_id = $1`,
          [Number(room.id), uid]
        );
        await db.query(
          `update mafia_rooms
           set status = 'lobby', round_num = 0, phase_ends_at = null, winner = '',
               game_state = $2::jsonb, updated_at = now()
           where id = $1`,
          [Number(room.id), JSON.stringify(createEmptyMafiaGameState())]
        );
        await pushMafiaSystemMsg(Number(room.id), '🔄 Комната открыта для новой партии!');
        const view = await buildDevMafiaView(Number(room.id), uid);
        rtNotifyRoomDirty('mafia', code, true);
        return sendJson({ ok: true, room: view });
      }

      if (path === '/api/mafia/rooms/action' && req.method === 'POST') {
        const uid = authUserId(req);
        if (!uid) return sendJson({ error: 'unauthorized' }, 401);
        const body = await readJson(req, 2_000);
        const code = sanitizeMafiaRoomCode(body?.code);
        const targetUserId = Number(body?.targetUserId);
        if (!Number.isSafeInteger(targetUserId) || targetUserId <= 0) {
          return sendJson({ ok: false, error: 'invalid_target' }, 400);
        }

        const rRes = await db.query<DbMafiaRoom>(
          `select r.* from mafia_rooms r
           join mafia_room_players p on p.room_id = r.id and p.user_id = $2
           where r.code = $1`,
          [code, uid]
        );
        const room = rRes.rows[0];
        if (!room) return sendJson({ ok: false, error: 'not_in_room' }, 404);
        if (room.status !== 'night') return sendJson({ ok: false, error: 'not_night' }, 409);

        const players = await loadMafiaPlayers(Number(room.id));
        const me = players.find((p) => p.userId === uid);
        const target = players.find((p) => p.userId === targetUserId);
        if (!me || !me.alive || !me.role || !MAFIA_ROLES[me.role].hasNightAction) {
          return sendJson({ ok: false, error: 'no_night_ability' }, 403);
        }
        if (!target || !target.alive) return sendJson({ ok: false, error: 'invalid_target' }, 400);

        const gs = normalizeMafiaGameState(room.game_state);
        if (isMafiaTeamRole(me.role)) {
          if (isMafiaTeamRole(target.role)) return sendJson({ ok: false, error: 'cannot_target_teammate' }, 400);
          gs.nightActions.mafiaVotes[String(uid)] = targetUserId;
        } else if (me.role === 'doctor') {
          if (gs.lastDoctorTarget === targetUserId) {
            return sendJson({ ok: false, error: 'consecutive_target_blocked' }, 400);
          }
          gs.nightActions.doctorTarget = targetUserId;
        } else if (me.role === 'sheriff') {
          if (targetUserId === uid) return sendJson({ ok: false, error: 'cannot_target_self' }, 400);
          gs.nightActions.sheriffTarget = targetUserId;
        } else if (me.role === 'blocker') {
          if (targetUserId === uid) return sendJson({ ok: false, error: 'cannot_target_self' }, 400);
          if (gs.lastBlockerTarget === targetUserId) {
            return sendJson({ ok: false, error: 'consecutive_target_blocked' }, 400);
          }
          gs.nightActions.blockerTarget = targetUserId;
        }

        await db.query(
          `update mafia_rooms set game_state = $2::jsonb, updated_at = now() where id = $1`,
          [Number(room.id), JSON.stringify(gs)]
        );
        const view = await buildDevMafiaView(Number(room.id), uid);
        rtNotifyRoomDirty('mafia', code, false);
        return sendJson({ ok: true, room: view });
      }

      if (path === '/api/mafia/rooms/vote' && req.method === 'POST') {
        const uid = authUserId(req);
        if (!uid) return sendJson({ error: 'unauthorized' }, 401);
        const body = await readJson(req, 2_000);
        const code = sanitizeMafiaRoomCode(body?.code);
        const targetUserId = Number(body?.targetUserId);
        if (!Number.isSafeInteger(targetUserId) || targetUserId < 0) {
          return sendJson({ ok: false, error: 'invalid_target' }, 400);
        }

        const rRes = await db.query<DbMafiaRoom>(
          `select r.* from mafia_rooms r
           join mafia_room_players p on p.room_id = r.id and p.user_id = $2
           where r.code = $1`,
          [code, uid]
        );
        const room = rRes.rows[0];
        if (!room) return sendJson({ ok: false, error: 'not_in_room' }, 404);
        if (room.status !== 'day_vote') return sendJson({ ok: false, error: 'not_vote_phase' }, 409);

        const players = await loadMafiaPlayers(Number(room.id));
        const me = players.find((p) => p.userId === uid);
        if (!me || !me.alive) return sendJson({ ok: false, error: 'not_alive' }, 403);
        if (targetUserId > 0) {
          const target = players.find((p) => p.userId === targetUserId && p.alive);
          if (!target || targetUserId === uid) return sendJson({ ok: false, error: 'invalid_target' }, 400);
        }

        await db.query(
          `update mafia_room_players set voted_for_user_id = $3, last_seen_at = now()
           where room_id = $1 and user_id = $2`,
          [Number(room.id), uid, targetUserId]
        );
        const view = await buildDevMafiaView(Number(room.id), uid);
        rtNotifyRoomDirty('mafia', code, false);
        return sendJson({ ok: true, room: view });
      }

      if (path === '/api/mafia/rooms/chat' && req.method === 'POST') {
        const uid = authUserId(req);
        if (!uid) return sendJson({ error: 'unauthorized' }, 401);
        const body = await readJson(req, 2_000);
        const code = sanitizeMafiaRoomCode(body?.code);
        const channel = String(body?.channel || 'public') as MafiaChatChannel;
        const text = sanitizeMafiaChatText(body?.text);
        if (!text) return sendJson({ ok: false, error: 'empty_message' }, 400);
        if (channel !== 'public' && channel !== 'mafia' && channel !== 'ghost') {
          return sendJson({ ok: false, error: 'invalid_channel' }, 400);
        }

        const rRes = await db.query<DbMafiaRoom>(
          `select r.* from mafia_rooms r
           join mafia_room_players p on p.room_id = r.id and p.user_id = $2
           where r.code = $1`,
          [code, uid]
        );
        const room = rRes.rows[0];
        if (!room) return sendJson({ ok: false, error: 'not_in_room' }, 404);

        const players = await loadMafiaPlayers(Number(room.id));
        const me = players.find((p) => p.userId === uid);
        if (!me) return sendJson({ ok: false, error: 'not_in_room' }, 404);

        if (channel === 'public') {
          if (room.status === 'night') return sendJson({ ok: false, error: 'night_silence' }, 403);
          if (room.status !== 'lobby' && room.status !== 'finished' && !me.alive) {
            return sendJson({ ok: false, error: 'ghosts_use_ghost_chat' }, 403);
          }
        } else if (channel === 'mafia') {
          if (!me.alive || !isMafiaTeamRole(me.role) || (room.status !== 'night' && room.status !== 'role_reveal')) {
            return sendJson({ ok: false, error: 'mafia_chat_forbidden' }, 403);
          }
        } else if (channel === 'ghost') {
          if (me.alive || room.status === 'lobby' || room.status === 'finished') {
            return sendJson({ ok: false, error: 'ghost_chat_forbidden' }, 403);
          }
        }

        await db.query(
          `insert into mafia_messages (room_id, channel, user_id, sender_name, avatar, text)
           values ($1, $2, $3, $4, $5, $6)`,
          [Number(room.id), channel, uid, me.nick, me.avatar, text]
        );
        await db.query(
          `update mafia_room_players set last_seen_at = now() where room_id = $1 and user_id = $2`,
          [Number(room.id), uid]
        );
        const view = await buildDevMafiaView(Number(room.id), uid);
        rtNotifyRoomDirty('mafia', code, false);
        return sendJson({ ok: true, room: view });
      }

      // =========================================================================
      // CRYPTO BATTLESHIP ("Морской бой") 1v1 MULTIPLAYER ROOMS
      // =========================================================================
      interface DbBsRoom {
        id: number;
        code: string;
        title: string;
        host_user_id: number;
        host_nick: string;
        host_avatar: string;
        guest_user_id: number | null;
        guest_nick: string;
        guest_avatar: string;
        is_public: boolean;
        password_hash: string;
        status: BattleshipPhase;
        turn_user_id: number | null;
        winner_user_id: number | null;
        phase_ends_at: string | null;
        turn_sec: number;
        host_ready: boolean;
        guest_ready: boolean;
        host_last_seen: string;
        guest_last_seen: string | null;
        game_state: unknown;
      }

      const loadBsMessages = async (roomId: number): Promise<BattleshipMessageRow[]> => {
        const res = await db.query<{
          id: number;
          user_id: number | null;
          sender_name: string;
          avatar: string;
          text: string;
          created_at: string;
        }>(
          `select id, user_id, sender_name, avatar, text, created_at
           from battleship_messages
           where room_id = $1
           order by id desc
           limit 60`,
          [roomId]
        );
        return res.rows.reverse().map((r) => ({
          id: Number(r.id),
          userId: r.user_id !== null ? Number(r.user_id) : null,
          senderName: r.sender_name,
          avatar: r.avatar,
          text: r.text,
          createdAt: typeof r.created_at === 'string' ? r.created_at : new Date(r.created_at).toISOString(),
        }));
      };

      const addBsSystemMsg = async (roomId: number, text: string) => {
        await db.query(
          `insert into battleship_messages (room_id, user_id, sender_name, avatar, text)
           values ($1, null, 'Адмирал', '⚓', $2)`,
          [roomId, text]
        );
      };

      const advanceDevBattleshipIfDue = async (room: DbBsRoom): Promise<DbBsRoom> => {
        if (room.status !== 'placing' && room.status !== 'playing') return room;
        const endsMs = room.phase_ends_at ? Date.parse(String(room.phase_ends_at)) : Number.NaN;
        const nowMs = Date.now();
        if (!Number.isFinite(endsMs) || nowMs < endsMs) return room;

        const gs = normalizeBattleshipState(room.game_state);

        if (room.status === 'placing' && room.guest_user_id) {
          const hostShips = room.host_ready && gs.hostShips.length === 10 ? gs.hostShips : generateRandomFleet();
          const guestShips = room.guest_ready && gs.guestShips.length === 10 ? gs.guestShips : generateRandomFleet();
          const firstTurn = Math.random() < 0.5 ? Number(room.host_user_id) : Number(room.guest_user_id);
          const firstNick = firstTurn === Number(room.host_user_id) ? room.host_nick : room.guest_nick;
          const nextGs = {
            ...gs,
            hostShips,
            guestShips,
            lastEventRu: `⏱ Время расстановки вышло — недостающие флоты расставлены автоматически. Первым стреляет ${firstNick}!`,
            lastEventEn: `⏱ Placement time up — remaining fleets auto-placed. ${firstNick} fires first!`,
          };
          const nextEnds = new Date(nowMs + Number(room.turn_sec) * 1000).toISOString();
          const upd = await db.query<DbBsRoom>(
            `update battleship_rooms
             set status = 'playing', host_ready = true, guest_ready = true,
                 turn_user_id = $2, phase_ends_at = $3, game_state = $4::jsonb, updated_at = now()
             where id = $1 and status = 'placing'
             returning *`,
            [Number(room.id), firstTurn, nextEnds, JSON.stringify(nextGs)]
          );
          if (upd.rows[0]) {
            await addBsSystemMsg(Number(room.id), nextGs.lastEventRu);
            rtNotifyRoomDirty('battleship', room.code, false);
            return upd.rows[0];
          }
          return room;
        }

        if (room.status === 'playing' && room.guest_user_id && room.turn_user_id) {
          const turnUid = Number(room.turn_user_id);
          const isHostTurn = turnUid === Number(room.host_user_id);
          const shooterNick = isHostTurn ? room.host_nick : room.guest_nick;
          const oppUid = isHostTurn ? Number(room.guest_user_id) : Number(room.host_user_id);
          const targetShips = isHostTurn ? gs.guestShips : gs.hostShips;
          const myShots = isHostTurn ? gs.hostShots : gs.guestShots;
          const cell = pickRandomUnshotCell(myShots);
          if (!cell) return room;

          const shotRes = applyBattleshipShot(targetShips, myShots, cell.x, cell.y);
          if (!shotRes.ok) return room;

          const coordRu = formatBattleshipCoord(cell.x, cell.y, 'ru');
          const coordEn = formatBattleshipCoord(cell.x, cell.y, 'en');
          const nextGs = {
            ...gs,
            hostShots: isHostTurn ? shotRes.nextShots : gs.hostShots,
            guestShots: isHostTurn ? gs.guestShots : shotRes.nextShots,
            lastEventRu:
              shotRes.outcome === 'miss'
                ? `⏱ Авто-выстрел ${shooterNick} по ${coordRu} — мимо!`
                : shotRes.outcome === 'sunk'
                  ? `⏱ Авто-выстрел ${shooterNick} по ${coordRu} — потопил корабль!`
                  : `⏱ Авто-выстрел ${shooterNick} по ${coordRu} — попадание!`,
            lastEventEn:
              shotRes.outcome === 'miss'
                ? `⏱ Auto-shot by ${shooterNick} at ${coordEn} — miss!`
                : shotRes.outcome === 'sunk'
                  ? `⏱ Auto-shot by ${shooterNick} at ${coordEn} — ship sunk!`
                  : `⏱ Auto-shot by ${shooterNick} at ${coordEn} — hit!`,
          };
          const nextStatus: BattleshipPhase = shotRes.allSunk ? 'finished' : 'playing';
          const nextTurn = shotRes.allSunk
            ? null
            : shotRes.outcome === 'miss'
              ? oppUid
              : turnUid;
          const nextWinner = shotRes.allSunk ? turnUid : null;
          const nextEnds = shotRes.allSunk ? null : new Date(nowMs + Number(room.turn_sec) * 1000).toISOString();

          const autoPot = Math.max(0, Math.floor(Number(gs.potUsd) || 0));
          const shouldSettleAuto = Boolean(shotRes.allSunk && autoPot > 0 && !gs.payoutSettled);
          if (shouldSettleAuto) {
            nextGs.payoutSettled = true;
          }

          const upd = await db.query<DbBsRoom>(
            `update battleship_rooms
             set status = $2, turn_user_id = $3, winner_user_id = $4, phase_ends_at = $5,
                 game_state = $6::jsonb, updated_at = now()
             where id = $1 and status = 'playing' and turn_user_id = $7
             returning *`,
            [Number(room.id), nextStatus, nextTurn, nextWinner, nextEnds, JSON.stringify(nextGs), turnUid]
          );
          if (upd.rows[0]) {
            if (shotRes.allSunk) {
              await addBsSystemMsg(Number(room.id), `🏆 Победа ${shooterNick}! Все корабли соперника потоплены.`);
              if (shouldSettleAuto) {
                await withTransaction((tx) => applyRaceCashMutation(turnUid, autoPot, false, tx));
                await addBsSystemMsg(Number(room.id), `💰 Банк $${autoPot} зачислен победителю!`);
              }
            }
            rtNotifyRoomDirty('battleship', room.code, shotRes.allSunk);
            return upd.rows[0];
          }
        }

        return room;
      };

      const buildDevBattleshipView = async (roomId: number, viewerUid: number): Promise<BattleshipRoomView | null> => {
        const res = await db.query<DbBsRoom>(`select * from battleship_rooms where id = $1`, [roomId]);
        let room = res.rows[0];
        if (!room) return null;
        room = await advanceDevBattleshipIfDue(room);
        const messages = await loadBsMessages(Number(room.id));
        return buildSanitizedBattleshipView({
          room: {
            id: Number(room.id),
            code: room.code,
            title: room.title,
            isPublic: Boolean(room.is_public),
            hasPassword: Boolean(room.password_hash),
            status: room.status,
            turnSec: Number(room.turn_sec),
            turnUserId: room.turn_user_id !== null ? Number(room.turn_user_id) : null,
            winnerUserId: room.winner_user_id !== null ? Number(room.winner_user_id) : null,
            phaseEndsAt: room.phase_ends_at
              ? typeof room.phase_ends_at === 'string'
                ? room.phase_ends_at
                : new Date(room.phase_ends_at).toISOString()
              : null,
            hostUserId: Number(room.host_user_id),
            hostNick: room.host_nick,
            hostAvatar: room.host_avatar,
            hostReady: Boolean(room.host_ready),
            hostLastSeen:
              typeof room.host_last_seen === 'string'
                ? room.host_last_seen
                : new Date(room.host_last_seen).toISOString(),
            guestUserId: room.guest_user_id !== null ? Number(room.guest_user_id) : null,
            guestNick: room.guest_nick,
            guestAvatar: room.guest_avatar,
            guestReady: Boolean(room.guest_ready),
            guestLastSeen: room.guest_last_seen
              ? typeof room.guest_last_seen === 'string'
                ? room.guest_last_seen
                : new Date(room.guest_last_seen).toISOString()
              : null,
            gameState: normalizeBattleshipState(room.game_state),
          },
          messages,
          viewerUserId: viewerUid,
        });
      };

      if (path === '/api/battleship/rooms' && req.method === 'GET') {
        const uid = authUserId(req);
        if (!uid) return sendJson({ error: 'unauthorized' }, 401);
        await db.query(
          `delete from battleship_rooms where updated_at < now() - interval '3 hours'`
        );
        const myRes = await db.query<{ code: string }>(
          `select code from battleship_rooms
           where host_user_id = $1 or guest_user_id = $1
           order by updated_at desc limit 1`,
          [uid]
        );
        const myRoomCode = myRes.rows[0]?.code || null;

        const listRes = await db.query<DbBsRoom>(
          `select * from battleship_rooms
           where (is_public = true and status in ('waiting', 'placing', 'playing'))
              or host_user_id = $1
              or guest_user_id = $1
           order by (case when status = 'waiting' then 0 else 1 end), updated_at desc
           limit 30`,
          [uid]
        );
        return sendJson({
          ok: true,
          myRoomCode,
          rooms: listRes.rows.map((r) => ({
            id: Number(r.id),
            code: r.code,
            title: r.title,
            hostUserId: Number(r.host_user_id),
            hostNick: r.host_nick,
            hostAvatar: r.host_avatar,
            guestUserId: r.guest_user_id !== null ? Number(r.guest_user_id) : null,
            guestNick: r.guest_nick,
            isPublic: Boolean(r.is_public),
            hasPassword: Boolean(r.password_hash),
            status: r.status,
            turnSec: Number(r.turn_sec),
            entryFeeUsd: normalizeBattleshipEntryFee(normalizeBattleshipState(r.game_state).entryFeeUsd),
            isJoined: Number(r.host_user_id) === uid || Number(r.guest_user_id) === uid,
          })),
        });
      }

      if (path === '/api/battleship/room' && req.method === 'GET') {
        const uid = authUserId(req);
        if (!uid) return sendJson({ error: 'unauthorized' }, 401);
        const code = sanitizeBattleshipRoomCode(url.searchParams.get('code') || '');
        const rRes = code
          ? await db.query<DbBsRoom>(
              `select * from battleship_rooms where code = $1 and (host_user_id = $2 or guest_user_id = $2)`,
              [code, uid]
            )
          : await db.query<DbBsRoom>(
              `select * from battleship_rooms where host_user_id = $1 or guest_user_id = $1 order by updated_at desc limit 1`,
              [uid]
            );
        const room = rRes.rows[0];
        if (!room) return sendJson({ ok: false, error: 'not_in_room' }, 404);
        if (Number(room.host_user_id) === uid) {
          await db.query(`update battleship_rooms set host_last_seen = now() where id = $1`, [Number(room.id)]);
        } else {
          await db.query(`update battleship_rooms set guest_last_seen = now() where id = $1`, [Number(room.id)]);
        }
        const view = await buildDevBattleshipView(Number(room.id), uid);
        const myEconomy = await loadPlayerCashSnap(uid);
        return sendJson({ ok: true, room: view, myEconomy });
      }

      if (path === '/api/battleship/rooms/create' && req.method === 'POST') {
        const uid = authUserId(req);
        if (!uid) return sendJson({ error: 'unauthorized' }, 401);
        const body = await readJson(req, 4_000);
        const me = await loadPlayerIdentity(uid);

        const title = sanitizeBattleshipTitle(body?.title) || 'Морской бой';
        const isPublic = body?.isPublic === false ? false : true;
        const turnSec = normalizeBattleshipTurnSec(body?.turnSec);
        const entryFeeUsd = normalizeBattleshipEntryFee(body?.entryFeeUsd);
        if (entryFeeUsd > 0) {
          const snap = await loadPlayerCashSnap(uid);
          if (snap.balance < entryFeeUsd) {
            return sendJson({ ok: false, error: 'insufficient_balance' }, 400);
          }
        }
        // Leave any previous waiting room hosted by this user
        await db.query(
          `delete from battleship_rooms where host_user_id = $1 and status = 'waiting'`,
          [uid]
        );
        const pwHash = typeof body?.password === 'string' && body.password.trim()
          ? await hashBattleshipPassword(body.password)
          : '';
        const gs = createEmptyBattleshipState();
        gs.entryFeeUsd = entryFeeUsd;

        let roomId: number | null = null;
        for (let attempt = 0; attempt < 6; attempt++) {
          const code = generateBattleshipRoomCode();
          try {
            const ins = await db.query<{ id: number }>(
              `insert into battleship_rooms
               (code, title, host_user_id, host_nick, host_avatar, is_public, password_hash, status, turn_sec, game_state)
               values ($1, $2, $3, $4, $5, $6, $7, 'waiting', $8, $9::jsonb)
               returning id`,
              [code, title, uid, me.nick, me.avatar, isPublic, pwHash, turnSec, JSON.stringify(gs)]
            );
            roomId = Number(ins.rows[0].id);
            break;
          } catch {
            // retry on rare code collision
          }
        }
        if (!roomId) return sendJson({ ok: false, error: 'create_failed' }, 500);
        await addBsSystemMsg(
          roomId,
          `⚓ ${me.nick} создал стол «${title}»${entryFeeUsd > 0 ? ` · ставка $${entryFeeUsd}` : ''}. Ждём соперника!`
        );
        const view = await buildDevBattleshipView(roomId, uid);
        if (view?.code) rtNotifyRoomDirty('battleship', view.code, true);
        return sendJson({ ok: true, room: view });
      }

      if (path === '/api/battleship/rooms/join' && req.method === 'POST') {
        const uid = authUserId(req);
        if (!uid) return sendJson({ error: 'unauthorized' }, 401);
        const body = await readJson(req, 2_000);
        const code = sanitizeBattleshipRoomCode(body?.code);
        const password = typeof body?.password === 'string' ? body.password : '';
        if (!code) return sendJson({ ok: false, error: 'room_not_found' }, 404);

        const rRes = await db.query<DbBsRoom>(`select * from battleship_rooms where code = $1`, [code]);
        const room = rRes.rows[0];
        if (!room) return sendJson({ ok: false, error: 'room_not_found' }, 404);

        // Already seated? Just reconnect
        if (Number(room.host_user_id) === uid || Number(room.guest_user_id) === uid) {
          const view = await buildDevBattleshipView(Number(room.id), uid);
          return sendJson({ ok: true, room: view });
        }

        if (room.status !== 'waiting' || room.guest_user_id !== null) {
          return sendJson({ ok: false, error: 'room_full' }, 400);
        }
        if (room.password_hash) {
          const okPw = await verifyBattleshipPassword(password, room.password_hash);
          if (!okPw) return sendJson({ ok: false, error: 'wrong_password' }, 403);
        }

        const me = await loadPlayerIdentity(uid);

        const placeEnds = new Date(Date.now() + BS_PLACE_SEC * 1000).toISOString();
        const joinTx = await withTransaction(async (tx) => {
          const lockRes = await tx.query<DbBsRoom>(
            `select * from battleship_rooms where id = $1 for update`,
            [Number(room.id)]
          );
          const locked = lockRes.rows[0];
          if (!locked || locked.status !== 'waiting' || locked.guest_user_id !== null) {
            return { ok: false as const, error: 'room_full', status: 400 };
          }
          const gs = normalizeBattleshipState(locked.game_state);
          const fee = normalizeBattleshipEntryFee(gs.entryFeeUsd);
          if (fee > 0) {
            const dGuest = await applyRaceCashMutation(uid, -fee, true, tx);
            if (!dGuest.ok) return { ok: false as const, error: 'insufficient_balance', status: 400 };
            const dHost = await applyRaceCashMutation(Number(locked.host_user_id), -fee, true, tx);
            if (!dHost.ok) {
              await applyRaceCashMutation(uid, fee, false, tx);
              return { ok: false as const, error: 'host_insufficient_balance', status: 400 };
            }
            gs.potUsd = fee * 2;
            gs.payoutSettled = false;
          }
          gs.lastEventRu = `🚢 ${me.nick} присоединился${fee > 0 ? ` (банк $${fee * 2})` : ''}! Расставьте свои 10 кораблей (${BS_PLACE_SEC}с).`;
          gs.lastEventEn = `🚢 ${me.nick} joined${fee > 0 ? ` (pot $${fee * 2})` : ''}! Place your 10 ships (${BS_PLACE_SEC}s).`;
          await tx.query(
            `update battleship_rooms
             set guest_user_id = $2, guest_nick = $3, guest_avatar = $4, guest_last_seen = now(),
                 status = 'placing', host_ready = false, guest_ready = false,
                 phase_ends_at = $5, game_state = $6::jsonb, updated_at = now()
             where id = $1`,
            [Number(locked.id), uid, me.nick, me.avatar, placeEnds, JSON.stringify(gs)]
          );
          return { ok: true as const, eventRu: gs.lastEventRu };
        });
        if (!joinTx.ok) return sendJson({ ok: false, error: joinTx.error }, joinTx.status);

        await addBsSystemMsg(Number(room.id), joinTx.eventRu);
        const view = await buildDevBattleshipView(Number(room.id), uid);
        rtNotifyRoomDirty('battleship', code, true);
        const myEconomy = await loadPlayerCashSnap(uid);
        return sendJson({ ok: true, room: view, myEconomy });
      }

      if (path === '/api/battleship/rooms/leave' && req.method === 'POST') {
        const uid = authUserId(req);
        if (!uid) return sendJson({ error: 'unauthorized' }, 401);
        const body = await readJson(req, 1_000);
        const code = sanitizeBattleshipRoomCode(body?.code);
        const rRes = await db.query<DbBsRoom>(
          `select * from battleship_rooms where code = $1 and (host_user_id = $2 or guest_user_id = $2)`,
          [code, uid]
        );
        const room = rRes.rows[0];
        if (!room) return sendJson({ ok: true });

        const isHost = Number(room.host_user_id) === uid;
        if (!room.guest_user_id) {
          await db.query(`delete from battleship_rooms where id = $1`, [Number(room.id)]);
          rtNotifyRoomDirty('battleship', code, true);
          return sendJson({ ok: true });
        }

        if (room.status === 'playing' || room.status === 'placing') {
          const oppUid = isHost ? Number(room.guest_user_id) : Number(room.host_user_id);
          const leaverNick = isHost ? room.host_nick : room.guest_nick;
          const oppNick = isHost ? room.guest_nick : room.host_nick;
          const gs = normalizeBattleshipState(room.game_state);
          const forfeitPot = Math.max(0, Math.floor(Number(gs.potUsd) || 0));
          const shouldSettle = forfeitPot > 0 && !gs.payoutSettled;
          if (shouldSettle) gs.payoutSettled = true;
          gs.lastEventRu = `🏳️ ${leaverNick} покинул бой — победа присуждена ${oppNick}!`;
          gs.lastEventEn = `🏳️ ${leaverNick} left the battle — ${oppNick} wins!`;
          const claimed = await db.query<{ id: number }>(
            `update battleship_rooms
             set status = 'finished', winner_user_id = $2, turn_user_id = null, phase_ends_at = null,
                 game_state = $3::jsonb, updated_at = now()
             where id = $1 and status in ('playing', 'placing')
             returning id`,
            [Number(room.id), oppUid, JSON.stringify(gs)]
          );
          if (claimed.rows[0]) {
            await addBsSystemMsg(Number(room.id), gs.lastEventRu);
            if (shouldSettle) {
              await withTransaction((tx) => applyRaceCashMutation(oppUid, forfeitPot, false, tx));
              await addBsSystemMsg(Number(room.id), `💰 Банк $${forfeitPot} зачислен победителю!`);
            }
            if (room.status === 'playing') {
              await db.query(
                `update players set battleship_games = battleship_games + 1, battleship_wins = battleship_wins + 1 where user_id = $1`,
                [oppUid]
              );
              await db.query(
                `update players set battleship_games = battleship_games + 1 where user_id = $1`,
                [uid]
              );
            }
          }
        } else {
          // If finished or waiting, remove room if host leaves or clear guest
          if (isHost) {
            await db.query(`delete from battleship_rooms where id = $1`, [Number(room.id)]);
          } else {
            const prevGs = normalizeBattleshipState(room.game_state);
            const gs = createEmptyBattleshipState();
            gs.entryFeeUsd = normalizeBattleshipEntryFee(prevGs.entryFeeUsd);
            await db.query(
              `update battleship_rooms
               set guest_user_id = null, guest_nick = '', guest_avatar = '', guest_ready = false,
                   host_ready = false, status = 'waiting', winner_user_id = null, turn_user_id = null,
                   phase_ends_at = null, game_state = $2::jsonb, updated_at = now()
               where id = $1`,
              [Number(room.id), JSON.stringify(gs)]
            );
          }
        }
        rtNotifyRoomDirty('battleship', code, true);
        return sendJson({ ok: true });
      }

      if (path === '/api/battleship/rooms/place' && req.method === 'POST') {
        const uid = authUserId(req);
        if (!uid) return sendJson({ error: 'unauthorized' }, 401);
        const body = await readJson(req, 6_000);
        const code = sanitizeBattleshipRoomCode(body?.code);
        const rRes = await db.query<DbBsRoom>(
          `select * from battleship_rooms where code = $1 and (host_user_id = $2 or guest_user_id = $2)`,
          [code, uid]
        );
        const room = rRes.rows[0];
        if (!room) return sendJson({ ok: false, error: 'not_in_room' }, 404);
        if (room.status !== 'placing') return sendJson({ ok: false, error: 'wrong_phase' }, 400);

        const validated = validateFleet(body?.ships);
        if (!validated.ok) return sendJson({ ok: false, error: validated.error }, 400);

        const isHost = Number(room.host_user_id) === uid;
        const gs = normalizeBattleshipState(room.game_state);
        if (isHost) gs.hostShips = validated.ships;
        else gs.guestShips = validated.ships;

        const hostReady = isHost ? true : Boolean(room.host_ready);
        const guestReady = !isHost ? true : Boolean(room.guest_ready);

        if (hostReady && guestReady && room.guest_user_id) {
          const firstTurn = Math.random() < 0.5 ? Number(room.host_user_id) : Number(room.guest_user_id);
          const firstNick = firstTurn === Number(room.host_user_id) ? room.host_nick : room.guest_nick;
          gs.lastEventRu = `🔥 Оба флота готовы! Бой начался — первым стреляет ${firstNick}!`;
          gs.lastEventEn = `🔥 Both fleets ready! Battle begins — ${firstNick} fires first!`;
          const turnEnds = new Date(Date.now() + Number(room.turn_sec) * 1000).toISOString();
          await db.query(
            `update battleship_rooms
             set status = 'playing', host_ready = true, guest_ready = true,
                 turn_user_id = $2, phase_ends_at = $3, game_state = $4::jsonb, updated_at = now()
             where id = $1 and status = 'placing'`,
            [Number(room.id), firstTurn, turnEnds, JSON.stringify(gs)]
          );
          await addBsSystemMsg(Number(room.id), gs.lastEventRu);
        } else {
          const readyNick = isHost ? room.host_nick : room.guest_nick;
          gs.lastEventRu = `✅ ${readyNick} расставил флот и ждёт соперника...`;
          gs.lastEventEn = `✅ ${readyNick} locked in their fleet and is waiting...`;
          await db.query(
            `update battleship_rooms
             set host_ready = $2, guest_ready = $3, game_state = $4::jsonb, updated_at = now()
             where id = $1 and status = 'placing'`,
            [Number(room.id), hostReady, guestReady, JSON.stringify(gs)]
          );
        }

        const view = await buildDevBattleshipView(Number(room.id), uid);
        rtNotifyRoomDirty('battleship', code, false);
        return sendJson({ ok: true, room: view });
      }

      if (path === '/api/battleship/rooms/fire' && req.method === 'POST') {
        const uid = authUserId(req);
        if (!uid) return sendJson({ error: 'unauthorized' }, 401);
        const body = await readJson(req, 1_500);
        const code = sanitizeBattleshipRoomCode(body?.code);
        const x = Number(body?.x);
        const y = Number(body?.y);

        const rRes = await db.query<DbBsRoom>(
          `select * from battleship_rooms where code = $1 and (host_user_id = $2 or guest_user_id = $2)`,
          [code, uid]
        );
        let room = rRes.rows[0];
        if (!room) return sendJson({ ok: false, error: 'not_in_room' }, 404);
        room = await advanceDevBattleshipIfDue(room);
        if (room.status !== 'playing') return sendJson({ ok: false, error: 'wrong_phase' }, 400);
        if (Number(room.turn_user_id) !== uid) return sendJson({ ok: false, error: 'not_your_turn' }, 400);

        const isHost = Number(room.host_user_id) === uid;
        const oppUid = isHost ? Number(room.guest_user_id) : Number(room.host_user_id);
        const shooterNick = isHost ? room.host_nick : room.guest_nick;
        const gs = normalizeBattleshipState(room.game_state);
        const targetShips = isHost ? gs.guestShips : gs.hostShips;
        const myShots = isHost ? gs.hostShots : gs.guestShots;

        const shotRes = applyBattleshipShot(targetShips, myShots, x, y);
        if (!shotRes.ok) return sendJson({ ok: false, error: shotRes.error }, 400);

        const coordRu = formatBattleshipCoord(x, y, 'ru');
        const coordEn = formatBattleshipCoord(x, y, 'en');
        const nextGs = {
          ...gs,
          hostShots: isHost ? shotRes.nextShots : gs.hostShots,
          guestShots: isHost ? gs.guestShots : shotRes.nextShots,
          lastEventRu:
            shotRes.outcome === 'miss'
              ? `💧 ${shooterNick} выстрелил по ${coordRu} — мимо! Ход переходит.`
              : shotRes.outcome === 'sunk'
                ? `💥 ${shooterNick} потопил ${shotRes.sunkShip?.len || 1}-палубный корабль (${coordRu})!${shotRes.allSunk ? ' Победа!' : ' Стреляет ещё раз!'}`
                : `🔥 ${shooterNick} попал по ${coordRu}! Стреляет ещё раз!`,
          lastEventEn:
            shotRes.outcome === 'miss'
              ? `💧 ${shooterNick} fired at ${coordEn} — miss! Turn passes.`
              : shotRes.outcome === 'sunk'
                ? `💥 ${shooterNick} sunk a ${shotRes.sunkShip?.len || 1}-deck ship (${coordEn})!${shotRes.allSunk ? ' Victory!' : ' Shoots again!'}`
                : `🔥 ${shooterNick} hit at ${coordEn}! Shoots again!`,
        };

        const nextStatus: BattleshipPhase = shotRes.allSunk ? 'finished' : 'playing';
        const nextTurn = shotRes.allSunk ? null : shotRes.outcome === 'miss' ? oppUid : uid;
        const nextWinner = shotRes.allSunk ? uid : null;
        const nextEnds = shotRes.allSunk
          ? null
          : new Date(Date.now() + Number(room.turn_sec) * 1000).toISOString();

        const firePot = Math.max(0, Math.floor(Number(gs.potUsd) || 0));
        const shouldSettleFire = Boolean(shotRes.allSunk && firePot > 0 && !gs.payoutSettled);
        if (shouldSettleFire) nextGs.payoutSettled = true;

        const fireUpd = await db.query<{ id: number }>(
          `update battleship_rooms
           set status = $2, turn_user_id = $3, winner_user_id = $4, phase_ends_at = $5,
               game_state = $6::jsonb, updated_at = now()
           where id = $1 and status = 'playing' and turn_user_id = $7
           returning id`,
          [Number(room.id), nextStatus, nextTurn, nextWinner, nextEnds, JSON.stringify(nextGs), uid]
        );
        if (fireUpd.rows[0] && shotRes.allSunk) {
          await addBsSystemMsg(Number(room.id), `🏆 Победа ${shooterNick}! Все 10 кораблей соперника уничтожены.`);
          if (shouldSettleFire) {
            await withTransaction((tx) => applyRaceCashMutation(uid, firePot, false, tx));
            await addBsSystemMsg(Number(room.id), `💰 Банк $${firePot} зачислен победителю!`);
          }
          await db.query(
            `update players set battleship_games = battleship_games + 1, battleship_wins = battleship_wins + 1 where user_id = $1`,
            [uid]
          );
          await db.query(
            `update players set battleship_games = battleship_games + 1 where user_id = $1`,
            [oppUid]
          );
        } else if (fireUpd.rows[0] && shotRes.outcome === 'sunk') {
          await addBsSystemMsg(Number(room.id), nextGs.lastEventRu);
        }

        const view = await buildDevBattleshipView(Number(room.id), uid);
        rtNotifyRoomDirty('battleship', code, shotRes.allSunk);
        const myEconomy = shotRes.allSunk ? await loadPlayerCashSnap(uid) : undefined;
        return sendJson({ ok: true, outcome: shotRes.outcome, room: view, ...(myEconomy ? { myEconomy } : {}) });
      }

      if (path === '/api/battleship/rooms/skill' && req.method === 'POST') {
        const uid = authUserId(req);
        if (!uid) return sendJson({ error: 'unauthorized' }, 401);
        const body = await readJson(req, 1_500);
        const code = sanitizeBattleshipRoomCode(body?.code);
        const skillRaw = body?.skill;
        const skill: BattleshipSkillId | null =
          skillRaw === 'sonar' || skillRaw === 'torpedo_h' || skillRaw === 'torpedo_v' || skillRaw === 'cross'
            ? skillRaw
            : null;
        if (!skill) return sendJson({ ok: false, error: 'invalid_skill' }, 400);
        const x = Number(body?.x);
        const y = Number(body?.y);

        const rRes = await db.query<DbBsRoom>(
          `select * from battleship_rooms where code = $1 and (host_user_id = $2 or guest_user_id = $2)`,
          [code, uid]
        );
        let room = rRes.rows[0];
        if (!room) return sendJson({ ok: false, error: 'not_in_room' }, 404);
        room = await advanceDevBattleshipIfDue(room);
        if (room.status !== 'playing') return sendJson({ ok: false, error: 'wrong_phase' }, 400);
        if (Number(room.turn_user_id) !== uid) return sendJson({ ok: false, error: 'not_your_turn' }, 400);

        const isHost = Number(room.host_user_id) === uid;
        const oppUid = isHost ? Number(room.guest_user_id) : Number(room.host_user_id);
        const shooterNick = isHost ? room.host_nick : room.guest_nick;
        const gs = normalizeBattleshipState(room.game_state);
        const targetShips = isHost ? gs.guestShips : gs.hostShips;
        const myShots = isHost ? gs.hostShots : gs.guestShots;
        const mySkills = { ...(isHost ? gs.hostSkills : gs.guestSkills) };
        const myScans = isHost ? gs.hostSonarScans : gs.guestSonarScans;
        const chargeKey = skill === 'sonar' ? 'sonar' : skill === 'cross' ? 'cross' : 'torpedo';
        if ((mySkills[chargeKey] || 0) <= 0) {
          return sendJson({ ok: false, error: 'no_skill_charges' }, 400);
        }

        const coordRu = formatBattleshipCoord(x, y, 'ru');
        const coordEn = formatBattleshipCoord(x, y, 'en');

        if (skill === 'sonar') {
          const sonarRes = applyBattleshipSonar(targetShips, myShots, myScans, x, y);
          if (!sonarRes.ok) return sendJson({ ok: false, error: sonarRes.error }, 400);
          mySkills.sonar = 0;
          const nextGs = {
            ...gs,
            hostSkills: isHost ? mySkills : gs.hostSkills,
            guestSkills: isHost ? gs.guestSkills : mySkills,
            hostSonarScans: isHost ? sonarRes.nextScans : gs.hostSonarScans,
            guestSonarScans: isHost ? gs.guestSonarScans : sonarRes.nextScans,
            lastEventRu: `📡 ${shooterNick} просканировал сектор 3×3 (${coordRu}).`,
            lastEventEn: `📡 ${shooterNick} scanned a 3×3 sector (${coordEn}).`,
          };
          await db.query(
            `update battleship_rooms
             set game_state = $2::jsonb, updated_at = now()
             where id = $1 and status = 'playing' and turn_user_id = $3`,
            [Number(room.id), JSON.stringify(nextGs), uid]
          );
          const view = await buildDevBattleshipView(Number(room.id), uid);
          rtNotifyRoomDirty('battleship', code, false);
          return sendJson({ ok: true, sonarCount: sonarRes.count, room: view });
        }

        const salvoRes = applyBattleshipSalvo(targetShips, myShots, skill, x, y);
        if (!salvoRes.ok) return sendJson({ ok: false, error: salvoRes.error }, 400);
        mySkills[chargeKey] = 0;

        const skillLabelRu = skill === 'cross' ? 'Залп «Крест»' : 'Торпедный залп';
        const skillLabelEn = skill === 'cross' ? 'Cross Salvo' : 'Torpedo Salvo';
        const nextGs = {
          ...gs,
          hostShots: isHost ? salvoRes.nextShots : gs.hostShots,
          guestShots: isHost ? gs.guestShots : salvoRes.nextShots,
          hostSkills: isHost ? mySkills : gs.hostSkills,
          guestSkills: isHost ? gs.guestSkills : mySkills,
          lastEventRu: salvoRes.allSunk
            ? `🏆 ${shooterNick} применил ${skillLabelRu} (${coordRu}) и потопил последний корабль!`
            : salvoRes.sunkShips.length > 0
              ? `💥 ${shooterNick} · ${skillLabelRu} (${coordRu}): потоплено ${salvoRes.sunkShips.length}, попаданий ${salvoRes.hitCount}!${salvoRes.keepTurn ? ' Стреляет ещё!' : ' Ход переходит.'}`
              : salvoRes.hitCount > 0
                ? `🔥 ${shooterNick} · ${skillLabelRu} (${coordRu}): попаданий ${salvoRes.hitCount}!${salvoRes.keepTurn ? ' Стреляет ещё!' : ' Ход переходит.'}`
                : `💧 ${shooterNick} · ${skillLabelRu} (${coordRu}) — мимо! Ход переходит.`,
          lastEventEn: salvoRes.allSunk
            ? `🏆 ${shooterNick} used ${skillLabelEn} (${coordEn}) and sank the final ship!`
            : salvoRes.sunkShips.length > 0
              ? `💥 ${shooterNick} · ${skillLabelEn} (${coordEn}): ${salvoRes.sunkShips.length} sunk, ${salvoRes.hitCount} hits!${salvoRes.keepTurn ? ' Shoots again!' : ' Turn passes.'}`
              : salvoRes.hitCount > 0
                ? `🔥 ${shooterNick} · ${skillLabelEn} (${coordEn}): ${salvoRes.hitCount} hits!${salvoRes.keepTurn ? ' Shoots again!' : ' Turn passes.'}`
                : `💧 ${shooterNick} · ${skillLabelEn} (${coordEn}) — all miss! Turn passes.`,
        };

        const nextStatus: BattleshipPhase = salvoRes.allSunk ? 'finished' : 'playing';
        const nextTurn = salvoRes.allSunk ? null : salvoRes.keepTurn ? uid : oppUid;
        const nextWinner = salvoRes.allSunk ? uid : null;
        const nextEnds = salvoRes.allSunk
          ? null
          : new Date(Date.now() + Number(room.turn_sec) * 1000).toISOString();

        const skillPot = Math.max(0, Math.floor(Number(gs.potUsd) || 0));
        const shouldSettleSkill = Boolean(salvoRes.allSunk && skillPot > 0 && !gs.payoutSettled);
        if (shouldSettleSkill) nextGs.payoutSettled = true;

        const skillUpd = await db.query<{ id: number }>(
          `update battleship_rooms
           set status = $2, turn_user_id = $3, winner_user_id = $4, phase_ends_at = $5,
               game_state = $6::jsonb, updated_at = now()
           where id = $1 and status = 'playing' and turn_user_id = $7
           returning id`,
          [Number(room.id), nextStatus, nextTurn, nextWinner, nextEnds, JSON.stringify(nextGs), uid]
        );
        if (skillUpd.rows[0] && salvoRes.allSunk) {
          await addBsSystemMsg(Number(room.id), `🏆 Победа ${shooterNick}! Все 10 кораблей соперника уничтожены.`);
          if (shouldSettleSkill) {
            await withTransaction((tx) => applyRaceCashMutation(uid, skillPot, false, tx));
            await addBsSystemMsg(Number(room.id), `💰 Банк $${skillPot} зачислен победителю!`);
          }
          await db.query(
            `update players set battleship_games = battleship_games + 1, battleship_wins = battleship_wins + 1 where user_id = $1`,
            [uid]
          );
          await db.query(
            `update players set battleship_games = battleship_games + 1 where user_id = $1`,
            [oppUid]
          );
        } else if (skillUpd.rows[0] && salvoRes.sunkShips.length > 0) {
          await addBsSystemMsg(Number(room.id), nextGs.lastEventRu);
        }

        const view = await buildDevBattleshipView(Number(room.id), uid);
        rtNotifyRoomDirty('battleship', code, salvoRes.allSunk);
        const myEconomy = salvoRes.allSunk ? await loadPlayerCashSnap(uid) : undefined;
        return sendJson({ ok: true, outcome: salvoRes.outcome, room: view, ...(myEconomy ? { myEconomy } : {}) });
      }

      if (path === '/api/battleship/rooms/rematch' && req.method === 'POST') {
        const uid = authUserId(req);
        if (!uid) return sendJson({ error: 'unauthorized' }, 401);
        const body = await readJson(req, 1_000);
        const code = sanitizeBattleshipRoomCode(body?.code);
        const rRes = await db.query<DbBsRoom>(
          `select * from battleship_rooms where code = $1 and (host_user_id = $2 or guest_user_id = $2)`,
          [code, uid]
        );
        const room = rRes.rows[0];
        if (!room) return sendJson({ ok: false, error: 'not_in_room' }, 404);
        if (room.status !== 'finished' || !room.guest_user_id) {
          return sendJson({ ok: false, error: 'wrong_phase' }, 400);
        }

        const gs = normalizeBattleshipState(room.game_state);
        const entryFee = normalizeBattleshipEntryFee(gs.entryFeeUsd);
        const votes = new Set(gs.rematchVotes);
        votes.add(uid);
        const bothVoted =
          votes.has(Number(room.host_user_id)) && votes.has(Number(room.guest_user_id));

        if (bothVoted) {
          const fresh = createEmptyBattleshipState();
          fresh.entryFeeUsd = entryFee;
          const placeEnds = new Date(Date.now() + BS_PLACE_SEC * 1000).toISOString();
          const rematchTx = await withTransaction(async (tx) => {
            const lockRes = await tx.query<DbBsRoom>(
              `select * from battleship_rooms where id = $1 for update`,
              [Number(room.id)]
            );
            const locked = lockRes.rows[0];
            if (!locked || locked.status !== 'finished' || !locked.guest_user_id) {
              return { ok: false as const, error: 'wrong_phase', status: 400 };
            }
            if (entryFee > 0) {
              const d1 = await applyRaceCashMutation(Number(locked.host_user_id), -entryFee, true, tx);
              if (!d1.ok) return { ok: false as const, error: 'insufficient_balance_for_rematch', status: 400 };
              const d2 = await applyRaceCashMutation(Number(locked.guest_user_id), -entryFee, true, tx);
              if (!d2.ok) {
                await applyRaceCashMutation(Number(locked.host_user_id), entryFee, false, tx);
                return { ok: false as const, error: 'insufficient_balance_for_rematch', status: 400 };
              }
              fresh.potUsd = entryFee * 2;
              fresh.payoutSettled = false;
            }
            fresh.lastEventRu = `🔄 Реванш принят${entryFee > 0 ? ` (банк $${entryFee * 2})` : ''}! Расставьте корабли заново (${BS_PLACE_SEC}с).`;
            fresh.lastEventEn = `🔄 Rematch accepted${entryFee > 0 ? ` (pot $${entryFee * 2})` : ''}! Place your fleets again (${BS_PLACE_SEC}s).`;
            await tx.query(
              `update battleship_rooms
               set status = 'placing', host_ready = false, guest_ready = false,
                   turn_user_id = null, winner_user_id = null, phase_ends_at = $2,
                   game_state = $3::jsonb, updated_at = now()
               where id = $1`,
              [Number(locked.id), placeEnds, JSON.stringify(fresh)]
            );
            return { ok: true as const };
          });
          if (!rematchTx.ok) return sendJson({ ok: false, error: rematchTx.error }, rematchTx.status);
          await addBsSystemMsg(Number(room.id), fresh.lastEventRu);
        } else {
          gs.rematchVotes = Array.from(votes);
          await db.query(
            `update battleship_rooms set game_state = $2::jsonb, updated_at = now() where id = $1`,
            [Number(room.id), JSON.stringify(gs)]
          );
        }
        const view = await buildDevBattleshipView(Number(room.id), uid);
        rtNotifyRoomDirty('battleship', code, bothVoted);
        const myEconomy = bothVoted && entryFee > 0 ? await loadPlayerCashSnap(uid) : undefined;
        return sendJson({ ok: true, room: view, ...(myEconomy ? { myEconomy } : {}) });
      }

      if (path === '/api/battleship/rooms/chat' && req.method === 'POST') {
        const uid = authUserId(req);
        if (!uid) return sendJson({ error: 'unauthorized' }, 401);
        const body = await readJson(req, 1_500);
        const code = sanitizeBattleshipRoomCode(body?.code);
        const text = sanitizeBattleshipChatText(body?.text);
        if (!text) return sendJson({ ok: false, error: 'empty_message' }, 400);

        const rRes = await db.query<DbBsRoom>(
          `select * from battleship_rooms where code = $1 and (host_user_id = $2 or guest_user_id = $2)`,
          [code, uid]
        );
        const room = rRes.rows[0];
        if (!room) return sendJson({ ok: false, error: 'not_in_room' }, 404);
        const isHost = Number(room.host_user_id) === uid;
        const senderNick = isHost ? room.host_nick : room.guest_nick;
        const senderAvatar = isHost ? room.host_avatar : room.guest_avatar;

        await db.query(
          `insert into battleship_messages (room_id, user_id, sender_name, avatar, text)
           values ($1, $2, $3, $4, $5)`,
          [Number(room.id), uid, senderNick, senderAvatar, text]
        );
        const view = await buildDevBattleshipView(Number(room.id), uid);
        rtNotifyRoomDirty('battleship', code, false);
        return sendJson({ ok: true, room: view });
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
}

let shuttingDown = false;
async function gracefulShutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[api] ${signal} received, shutting down gracefully...`);
  clearInterval(maintenanceTimer);
  if (retentionBootTimer) clearTimeout(retentionBootTimer);
  if (retentionTimer) clearInterval(retentionTimer);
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
