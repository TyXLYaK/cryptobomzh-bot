import { timingSafeEqual } from 'node:crypto';
import { db } from '../db';
import { ADMIN_ALL_MESSAGE_FRAME_IDS, ADMIN_ALL_NAME_STYLE_IDS } from '../../src/core/admin';
import { CLAN_LEVELS } from '../../src/data/gameData';
import type { ClanRoleId, ClanRoleLabels } from '../../src/types/game';

export interface ServerRouteContext {
  req: Request;
  path: string;
  url: URL;
  sendJson: (data: unknown, status?: number) => Response;
  readJson: (req: Request, maxBytes: number) => Promise<Record<string, unknown> | null>;
  authUserId: (req: Request) => number | null;
  isAdminUser: (uid: number | null) => boolean;
  adminUserIds: Set<number>;
  marketSecret: string;
  botToken: string;
  cronSecret: string;
  supportEmailTo: string;
  supportEmailFrom: string;
  resendApiKey: string;
  supportWebhookUrl: string;
  supportWebhookSecret: string;
  runOfflineRetentionSweep: (nowMs?: number) => Promise<unknown>;
  notifyAdminsError: (routeLabel: string, err: unknown) => Promise<void>;
}

export const DEV_SUPPORT_COOLDOWN_MS = 180_000;
export const DEV_SUPPORT_CATEGORIES = new Set(['bug', 'idea', 'partner', 'report']);
export const DEV_SUPPORT_STATUSES = new Set(['new', 'in_progress', 'resolved', 'closed']);

export async function loadPlayerCashSnap(targetUid: number): Promise<{ balance: number; adminRevision: number }> {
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
}

export async function loadPlayerIdentity(uid: number): Promise<{ nick: string; avatar: string }> {
  const pRes = await db.query<{ display_name: string | null; avatar: string | null }>(
    `select display_name, avatar from players where user_id = $1`,
    [uid]
  );
  return {
    nick: String(pRes.rows[0]?.display_name || 'CryptoBum').slice(0, 24),
    avatar: String(pRes.rows[0]?.avatar || '👤').slice(0, 32),
  };
}

export function getClanLevelFromXp(xp: number): number {
  const safeXp = Math.max(0, Number(xp) || 0);
  let level = 1;
  for (let i = 0; i < CLAN_LEVELS.length; i++) {
    if (safeXp >= CLAN_LEVELS[i].minXp) {
      level = CLAN_LEVELS[i].level;
    }
  }
  return level;
}

export const ALLOWED_MESSAGE_FRAME_SET = new Set<string>(ADMIN_ALL_MESSAGE_FRAME_IDS);
export function resolveVerifiedMessageFrameId(snap: Record<string, unknown> | null | undefined): string {
  if (!snap || typeof snap !== 'object') return 'msg_default';
  const eq = typeof snap.equippedMessageFrameId === 'string' ? snap.equippedMessageFrameId.trim() : '';
  if (!eq || !ALLOWED_MESSAGE_FRAME_SET.has(eq) || eq === 'msg_default') return 'msg_default';
  const unlocked = Array.isArray(snap.unlockedMessageFrames) ? snap.unlockedMessageFrames : [];
  return unlocked.includes(eq) ? eq : 'msg_default';
}

export const ALLOWED_NAME_STYLE_SET = new Set<string>(ADMIN_ALL_NAME_STYLE_IDS);
export function resolveVerifiedNameStyleId(snap: Record<string, unknown> | null | undefined): string {
  if (!snap || typeof snap !== 'object') return 'name_default';
  const eq = typeof snap.equippedNameStyleId === 'string' ? snap.equippedNameStyleId.trim() : '';
  if (!eq || !ALLOWED_NAME_STYLE_SET.has(eq) || eq === 'name_default') return 'name_default';
  const unlocked = Array.isArray(snap.unlockedNameStyles) ? snap.unlockedNameStyles : [];
  return unlocked.includes(eq) ? eq : 'name_default';
}

export const CLAN_ROLE_RANK: Record<ClanRoleId, number> = {
  leader: 5,
  deputy: 4,
  officer: 3,
  veteran: 2,
  member: 1,
};

export const CLAN_ROLE_DEFAULTS: Record<ClanRoleId, { ru: string; en: string }> = {
  leader: { ru: 'Глава', en: 'Leader' },
  deputy: { ru: 'Заместитель', en: 'Deputy' },
  officer: { ru: 'Вербовщик', en: 'Recruiter' },
  veteran: { ru: 'Ветеран', en: 'Veteran' },
  member: { ru: 'Участник', en: 'Member' },
};

export const VALID_ASSIGNABLE_ROLES = new Set<ClanRoleId>(['deputy', 'officer', 'veteran', 'member']);
export const ALL_CLAN_ROLE_IDS: ClanRoleId[] = ['leader', 'deputy', 'officer', 'veteran', 'member'];

export function normalizeClanRole(raw: unknown): ClanRoleId {
  return raw === 'deputy' || raw === 'officer' || raw === 'veteran' || raw === 'member' ? raw : 'member';
}

export function sanitizeRoleLabels(raw: unknown): ClanRoleLabels {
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

export function getMemberRoleFromClan(founderId: string, memberRoles: unknown, targetUid: string): ClanRoleId {
  if (founderId && String(targetUid) === String(founderId)) return 'leader';
  if (memberRoles && typeof memberRoles === 'object' && !Array.isArray(memberRoles)) {
    return normalizeClanRole((memberRoles as Record<string, unknown>)[String(targetUid)]);
  }
  return 'member';
}

export function getRoleDisplayTitles(roleId: ClanRoleId, roleLabels: ClanRoleLabels): { roleRu: string; roleEn: string } {
  const custom = roleLabels[roleId];
  const def = CLAN_ROLE_DEFAULTS[roleId] || CLAN_ROLE_DEFAULTS.member;
  return { roleRu: custom || def.ru, roleEn: custom || def.en };
}

export const ONLINE_WINDOW_MS = 120_000;

export function parseUpdatedAtMs(val: unknown): number {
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

export function isWithinOnlineWindow(updatedAt: unknown, nowMs = Date.now()): boolean {
  const ms = parseUpdatedAtMs(updatedAt);
  return Boolean(ms && nowMs - ms <= ONLINE_WINDOW_MS);
}

export async function touchPlayerPresence(uid: number): Promise<void> {
  try {
    await db.query(`update players set updated_at = now() where user_id = $1 and is_banned = false`, [uid]);
  } catch {
    // non-fatal heartbeat update
  }
}

export function getServerIsoWeekKey(nowMs = Date.now()): string {
  const d = new Date(Number.isFinite(nowMs) ? nowMs : Date.now());
  const day = d.getUTCDay();
  const diffToMon = (day + 6) % 7;
  const mon = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - diffToMon));
  return `W-${mon.toISOString().slice(0, 10)}`;
}

export const CLAN_WEEKLY_CONTRACT_DEFS = [
  { id: 'cw_trades', metric: 'trades' as const, target: 40, clanXp: 120, clanTreasury: 150, energy: 20, stress: 0, pts: 20 },
  { id: 'cw_minigames', metric: 'minigames' as const, target: 12, clanXp: 140, clanTreasury: 180, energy: 0, stress: 15, pts: 30 },
  { id: 'cw_treasury', metric: 'treasuryUsd' as const, target: 500, clanXp: 160, clanTreasury: 250, energy: 15, stress: 10, pts: 35 },
] as const;

export function normalizeClanWeeklyContracts(raw: unknown, weekKey = getServerIsoWeekKey()): {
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

export function secretMatches(provided: string, expected: string): boolean {
  if (!provided || !expected) return false;
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  return a.length === b.length && timingSafeEqual(a, b);
}

export const DEV_SUPPORT_META: Record<string, { icon: string; label: string; subjectTag: string; plusTag: string }> = {
  bug: { icon: '🐞', label: 'Баг / Абуз', subjectTag: 'Баг/Абуз', plusTag: 'bug' },
  idea: { icon: '💡', label: 'Предложения по улучшению игры', subjectTag: 'Улучшение', plusTag: 'idea' },
  partner: { icon: '🤝', label: 'Предложения по сотрудничеству', subjectTag: 'Сотрудничество', plusTag: 'partner' },
  report: { icon: '🚨', label: 'Жалоба на игрока', subjectTag: 'Жалоба', plusTag: 'report' },
};

export function buildDevSupportEmail(base: string, plusTag: string): string {
  const atIdx = base.lastIndexOf('@');
  if (atIdx <= 0 || atIdx >= base.length - 1) return `novellvisual+${plusTag}@gmail.com`;
  const local = base.slice(0, atIdx).split('+')[0] || 'novellvisual';
  const domain = base.slice(atIdx + 1) || 'gmail.com';
  return `${local}+${plusTag}@${domain}`;
}

export function escapeDevHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function sanitizeDevSupportText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/\r\n/g, '\n')
    .replace(/\n{4,}/g, '\n\n\n')
    .trim()
    .slice(0, maxLen);
}

export function isSafeDevHttpsUrl(rawUrl: string): boolean {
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

export function mapDevSupportRow(r: Record<string, unknown>) {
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
