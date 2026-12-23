import { db, withTransaction } from '../db';
import { notifyPlayerViaTelegramBot } from '../extraRoutes';
import { depositRewardToBoostVault } from '../../src/core/boostVault';
import {
  CLAN_MAX_RESEARCH_NODES,
  CLAN_ROLE_LIMITS,
  CLAN_UPGRADES,
  getClanMaxMembers,
} from '../../src/data/gameData';
import type { ClanRoleId, ClanRoleLabels, GameState } from '../../src/types/game';
import {
  ALL_CLAN_ROLE_IDS,
  CLAN_ROLE_RANK,
  CLAN_WEEKLY_CONTRACT_DEFS,
  getClanLevelFromXp,
  getMemberRoleFromClan,
  getRoleDisplayTitles,
  getServerIsoWeekKey,
  isWithinOnlineWindow,
  normalizeClanRole,
  normalizeClanWeeklyContracts,
  resolveVerifiedNameStyleId,
  sanitizeRoleLabels,
  VALID_ASSIGNABLE_ROLES,
  type ServerRouteContext,
} from './shared';

export async function handleClanRoutes(ctx: ServerRouteContext): Promise<Response | null> {
  const { req, path, url, sendJson, readJson, authUserId, botToken: BOT_TOKEN } = ctx;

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
          nameStyleId: hidden ? 'name_default' : resolveVerifiedNameStyleId(m.state),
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
    const body = await readJson(req, 1_024);
    const tag = (typeof body?.tag === 'string' ? body.tag : '')
      .replace(/[^A-Z0-9А-ЯЁ]/gi, '')
      .toUpperCase()
      .slice(0, 4);
    if (tag.length < 2) return sendJson({ ok: false, error: 'invalid_tag' }, 400);

    const joinRes = await withTransaction(async (tx) => {
      // Lock clan row first, then player row, to serialize capacity checks and avoid deadlocks
      const clanRes = await tx.query<{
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
         from clans where tag = $1 for update`,
        [tag]
      );
      const row = clanRes.rows[0];
      if (!row) return { ok: false as const, status: 404, payload: { ok: false, error: 'clan_not_found' } };

      const banRes = await tx.query<{ syndicate_tag: string | null; is_banned: boolean }>(
        `select syndicate_tag, is_banned from players where user_id = $1 for update`,
        [uid]
      );
      if (banRes.rows[0]?.is_banned) {
        return { ok: false as const, status: 403, payload: { ok: false, error: 'account_banned' } };
      }
      if ((banRes.rows[0]?.syndicate_tag || '').trim()) {
        return { ok: false as const, status: 409, payload: { ok: false, error: 'already_in_clan' } };
      }

      const memCountRes = await tx.query<{ count: number }>(
        `select count(*)::int as count from players where syndicate_tag = $1 and is_banned = false`,
        [row.tag]
      );
      const currentMembers = memCountRes.rows[0]?.count || 0;
      const clanXp = Math.max(0, Math.round(Number(row.clan_xp ?? 100)));
      const clanTreasury = Math.max(0, Math.round(Number(row.treasury_usd ?? 50) * 100) / 100);
      const clanLevel = getClanLevelFromXp(clanXp);
      const maxMembers = getClanMaxMembers(clanLevel);
      if (currentMembers >= maxMembers) {
        return {
          ok: false as const,
          status: 409,
          payload: { ok: false, error: 'clan_full', maxMembers, currentMembers },
        };
      }

      await tx.query(`update players set syndicate_tag = $2, clan_joined_at = now() where user_id = $1`, [uid, row.tag]);
      await tx.query(
        `update clan_invites set status = 'accepted' where clan_tag = $1 and invitee_user_id = $2 and status = 'pending'`,
        [row.tag, uid]
      );
      return {
        ok: true as const,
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
      };
    });

    if (!joinRes.ok) return sendJson(joinRes.payload, joinRes.status);
    return sendJson({ ok: true, clan: joinRes.clan });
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
      const lockClan = await tx.query<{ founder_user_id: string }>(
        `select founder_user_id from clans where tag = $1 for update`,
        [clanTag]
      );
      if (!lockClan.rows[0] || String(lockClan.rows[0].founder_user_id || '') !== String(uid)) {
        return;
      }
      const memRows = await tx.query<{ user_id: string }>(
        `select user_id from players where syndicate_tag = $1 order by user_id asc`,
        [clanTag]
      );
      const memberIds = memRows.rows
        .map((r) => Number(r.user_id))
        .filter((n) => Number.isSafeInteger(n) && n > 0)
        .sort((a, b) => a - b);
      await tx.query(`update players set syndicate_tag = null, clan_joined_at = null where syndicate_tag = $1`, [clanTag]);

      for (const mid of memberIds) {
        const mSave = await tx.query<{ state: Record<string, unknown> | null }>(
          `select state from saves where user_id = $1 for update`,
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
      const curWeekKey = getServerIsoWeekKey();
      const curClanRes = await tx.query<{ weekly_contracts: unknown }>(
        `select weekly_contracts from clans where tag = $1 for update`,
        [clanTag]
      );
      if (!curClanRes.rows[0]) {
        return { ok: false as const, error: 'clan_not_found' };
      }

      const saveRes = await tx.query<{ state: Record<string, unknown> | null }>(
        `select state from saves where user_id = $1 for update`,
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
      }>(`select clan_xp, treasury_usd, weekly_contracts from clans where tag = $1 for update`, [clanTag]);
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
        `select state from saves where user_id = $1 for update`,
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
        `select founder_user_id, member_roles, role_labels, clan_xp, treasury_usd from clans where tag = $1 for update`,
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

    await withTransaction(async (tx) => {
      const lockClan = await tx.query<{ member_roles: unknown }>(
        `select member_roles from clans where tag = $1 for update`,
        [clanTag]
      );
      if (!lockClan.rows[0]) return;
      const lockedRoles =
        lockClan.rows[0].member_roles &&
        typeof lockClan.rows[0].member_roles === 'object' &&
        !Array.isArray(lockClan.rows[0].member_roles)
          ? { ...(lockClan.rows[0].member_roles as Record<string, unknown>) }
          : {};
      delete lockedRoles[String(targetUserId)];
      await tx.query(`update clans set member_roles = $2::jsonb where tag = $1`, [clanTag, JSON.stringify(lockedRoles)]);
      await tx.query(`update players set syndicate_tag = null, clan_joined_at = null where user_id = $1`, [targetUserId]);

      const tSave = await tx.query<{ state: Record<string, unknown> | null }>(
        `select state from saves where user_id = $1 for update`,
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

    const txResult = await withTransaction(async (tx) => {
      const cRes = await tx.query<{ founder_user_id: string; role_labels: unknown }>(
        `select founder_user_id, role_labels from clans where tag = $1 for update`,
        [clanTag]
      );
      const clanRow = cRes.rows[0];
      if (!clanRow) return { status: 404 as const, error: 'clan_not_found' };
      if (String(clanRow.founder_user_id || '') !== String(uid)) {
        return { status: 403 as const, error: 'leader_only' };
      }

      const existingLabels = sanitizeRoleLabels(clanRow.role_labels);
      const cleanLabels = sanitizeRoleLabels(body.roleLabels);
      // Server-managed metadata MUST NEVER be writable via /api/clans/role-names
      delete cleanLabels.__announcement;
      delete cleanLabels.__announcementBy;
      delete cleanLabels.__announcementAt;
      delete cleanLabels.__research;
      if (existingLabels.__announcement) {
        cleanLabels.__announcement = existingLabels.__announcement;
        cleanLabels.__announcementBy = existingLabels.__announcementBy;
        cleanLabels.__announcementAt = existingLabels.__announcementAt;
      }
      if (existingLabels.__research) {
        cleanLabels.__research = existingLabels.__research;
      }
      await tx.query(`update clans set role_labels = $2::jsonb where tag = $1`, [
        clanTag,
        JSON.stringify(cleanLabels),
      ]);
      return { status: 200 as const, roleLabels: cleanLabels };
    });
    if (txResult.status !== 200) {
      return sendJson({ ok: false, error: txResult.error }, txResult.status);
    }
    return sendJson({ ok: true, roleLabels: txResult.roleLabels });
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

    if (!accept) {
      const declRes = await db.query<{ id: number }>(
        `update clan_invites set status = 'declined' where id = $1 and invitee_user_id = $2 and status = 'pending' returning id`,
        [inviteId, uid]
      );
      if (!declRes.rows[0]) {
        return sendJson({ ok: false, error: 'invite_not_found' }, 404);
      }
      return sendJson({ ok: true });
    }

    const acceptRes = await withTransaction(async (tx) => {
      const invRes = await tx.query<{ id: number; clan_tag: string; status: string }>(
        `select id, clan_tag, status from clan_invites where id = $1 and invitee_user_id = $2 for update`,
        [inviteId, uid]
      );
      const invRow = invRes.rows[0];
      if (!invRow || invRow.status !== 'pending') {
        return { ok: false as const, status: 404, payload: { ok: false, error: 'invite_not_found' } };
      }

      const cRes = await tx.query<{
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
         from clans where tag = $1 for update`,
        [invRow.clan_tag]
      );
      const clanRow = cRes.rows[0];
      if (!clanRow) {
        await tx.query(`update clan_invites set status = 'declined' where id = $1`, [inviteId]);
        return { ok: false as const, status: 404, payload: { ok: false, error: 'clan_not_found' } };
      }

      const meRes = await tx.query<{ syndicate_tag: string | null; is_banned: boolean }>(
        `select syndicate_tag, is_banned from players where user_id = $1 for update`,
        [uid]
      );
      if (meRes.rows[0]?.is_banned) {
        return { ok: false as const, status: 403, payload: { ok: false, error: 'account_banned' } };
      }
      if ((meRes.rows[0]?.syndicate_tag || '').trim().length > 0) {
        return { ok: false as const, status: 409, payload: { ok: false, error: 'already_in_clan' } };
      }

      const memCountRes = await tx.query<{ count: number }>(
        `select count(*)::int as count from players where syndicate_tag = $1 and is_banned = false`,
        [clanRow.tag]
      );
      const currentMembers = memCountRes.rows[0]?.count || 0;
      const clanXp = Math.max(0, Math.round(Number(clanRow.clan_xp ?? 100)));
      const clanTreasury = Math.max(0, Math.round(Number(clanRow.treasury_usd ?? 50) * 100) / 100);
      const clanLevel = getClanLevelFromXp(clanXp);
      const maxMembers = getClanMaxMembers(clanLevel);
      if (currentMembers >= maxMembers) {
        return {
          ok: false as const,
          status: 409,
          payload: { ok: false, error: 'clan_full', maxMembers, currentMembers },
        };
      }

      await tx.query(`update players set syndicate_tag = $2, clan_joined_at = now() where user_id = $1`, [uid, clanRow.tag]);
      await tx.query(`update clan_invites set status = 'accepted' where id = $1`, [inviteId]);
      await tx.query(
        `update clan_invites set status = 'declined' where invitee_user_id = $1 and status = 'pending'`,
        [uid]
      );

      return {
        ok: true as const,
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
      };
    });

    if (!acceptRes.ok) return sendJson(acceptRes.payload, acceptRes.status);
    return sendJson({ ok: true, clan: acceptRes.clan });
  }

  return null;
}
