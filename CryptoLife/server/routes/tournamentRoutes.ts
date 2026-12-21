import { db, withTransaction } from '../db';
import { depositRewardToBoostVault } from '../../src/core/boostVault';
import {
  TOURNAMENT_TIER_CONFIGS,
  computeTournamentRoiPct,
  getTournamentCycleWindow,
  getTournamentRewardForRank,
  getTournamentTierConfig,
  resolveEligibleTierForWorth,
  type TournamentRewardTierDef,
  type TournamentScope,
  type TournamentStandingRowDto,
  type TournamentStatus,
  type TournamentSummaryDto,
  type TournamentTier,
} from '../../src/core/tournaments';
import type { GameState } from '../../src/types/game';
import {
  getMemberRoleFromClan,
  resolveVerifiedNameStyleId,
  type ServerRouteContext,
} from './shared';

let lastSyncMs = 0;

function safeWorth(v: unknown): number {
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.round(n * 100) / 100;
}

function asScope(raw: string): TournamentScope {
  return raw === 'clan' ? 'clan' : 'solo';
}

function asTier(raw: string): TournamentTier {
  if (raw === 'mid' || raw === 'whale') return raw;
  return 'rookie';
}

function asStatus(raw: string): TournamentStatus {
  if (raw === 'open' || raw === 'finished') return raw;
  return 'active';
}

function canRegisterClanRole(role: string): boolean {
  return role === 'leader' || role === 'deputy' || role === 'officer';
}

async function computeClanVerifiedWorth(clanTag: string): Promise<{ totalWorth: number; memberCount: number }> {
  if (!clanTag) return { totalWorth: 0, memberCount: 0 };
  const res = await db.query<{ total_worth: string | number; member_count: string | number }>(
    `select coalesce(sum(greatest(0, p.net_worth)), 0) as total_worth,
            count(*)::int as member_count
     from players p
     where p.syndicate_tag = $1 and p.is_banned = false and p.score_verified = true`,
    [clanTag]
  );
  return {
    totalWorth: safeWorth(res.rows[0]?.total_worth),
    memberCount: Math.max(0, Math.floor(Number(res.rows[0]?.member_count) || 0)),
  };
}

/**
 * Ensures all 6 (scope × tier) active cycles exist and finalizes any expired tournaments
 * with locked final ranks and ROI snapshots.
 */
export async function ensureActiveTournamentsAndFinalize(nowMs = Date.now(), force = false): Promise<void> {
  if (!force && nowMs - lastSyncMs < 15_000) return;
  lastSyncMs = nowMs;

  // 1) Finalize expired tournaments atomically
  const expiredRes = await db.query<{ id: number; scope: string; tier: string }>(
    `select id, scope, tier
     from tournaments
     where status in ('open', 'active') and ends_at <= to_timestamp($1 / 1000.0)
     limit 24`,
    [nowMs]
  );

  for (const row of expiredRes.rows) {
    const tId = Number(row.id);
    const scope = asScope(row.scope);
    const tier = asTier(row.tier);
    const cfg = getTournamentTierConfig(scope, tier);

    await withTransaction(async (tx) => {
      const lockRes = await tx.query<{ status: string }>(
        `select status from tournaments where id = $1 for update`,
        [tId]
      );
      if (!lockRes.rows[0] || lockRes.rows[0].status === 'finished') return;

      if (scope === 'solo') {
        const entries = await tx.query<{
          user_id: string;
          start_net_worth: number;
          joined_at: string;
          live_worth: number;
        }>(
          `select e.user_id, e.start_net_worth, e.joined_at,
                  coalesce(greatest(0, p.net_worth), e.current_net_worth) as live_worth
           from tournament_entries e
           left join players p on p.user_id = e.user_id and p.is_banned = false and p.score_verified = true
           where e.tournament_id = $1`,
          [tId]
        );
        const ranked = entries.rows
          .map((e) => {
            const startWorth = safeWorth(e.start_net_worth);
            const curWorth = safeWorth(e.live_worth);
            const roiPct = computeTournamentRoiPct(startWorth, curWorth, cfg.roiBaselineFloor);
            return {
              userId: String(e.user_id),
              curWorth,
              roiPct,
              joinedAtMs: Date.parse(e.joined_at) || 0,
            };
          })
          .sort((a, b) => b.roiPct - a.roiPct || a.joinedAtMs - b.joinedAtMs);

        for (let i = 0; i < ranked.length; i++) {
          const item = ranked[i];
          await tx.query(
            `update tournament_entries
             set current_net_worth = $3,
                 roi_pct = $4,
                 final_rank = $5
             where tournament_id = $1 and user_id = $2`,
            [tId, item.userId, item.curWorth, item.roiPct, i + 1]
          );
        }
      } else {
        const entries = await tx.query<{
          clan_tag: string;
          start_total_worth: number;
          joined_at: string;
        }>(
          `select clan_tag, start_total_worth, joined_at
           from tournament_clan_entries
           where tournament_id = $1`,
          [tId]
        );
        const ranked: Array<{ clanTag: string; curWorth: number; roiPct: number; joinedAtMs: number }> = [];
        for (const e of entries.rows) {
          const wRes = await tx.query<{ total_worth: string | number }>(
            `select coalesce(sum(greatest(0, p.net_worth)), 0) as total_worth
             from players p
             where p.syndicate_tag = $1 and p.is_banned = false and p.score_verified = true`,
            [e.clan_tag]
          );
          const startWorth = safeWorth(e.start_total_worth);
          const curWorth = safeWorth(wRes.rows[0]?.total_worth);
          const roiPct = computeTournamentRoiPct(startWorth, curWorth, cfg.roiBaselineFloor);
          ranked.push({
            clanTag: e.clan_tag,
            curWorth,
            roiPct,
            joinedAtMs: Date.parse(e.joined_at) || 0,
          });
        }
        ranked.sort((a, b) => b.roiPct - a.roiPct || a.joinedAtMs - b.joinedAtMs);
        for (let i = 0; i < ranked.length; i++) {
          const item = ranked[i];
          await tx.query(
            `update tournament_clan_entries
             set current_total_worth = $3,
                 roi_pct = $4,
                 final_rank = $5
             where tournament_id = $1 and clan_tag = $2`,
            [tId, item.clanTag, item.curWorth, item.roiPct, i + 1]
          );
        }
      }

      await tx.query(`update tournaments set status = 'finished' where id = $1`, [tId]);
    });
  }

  // 2) Ensure current active cycle exists for every (scope, tier)
  for (const cfg of TOURNAMENT_TIER_CONFIGS) {
    const win = getTournamentCycleWindow(cfg.scope, cfg.tier, nowMs);
    await db.query(
      `insert into tournaments (scope, tier, title_ru, title_en, max_participants, starts_at, ends_at, status, cycle_key)
       values ($1, $2, $3, $4, $5, $6::timestamptz, $7::timestamptz, 'active', $8)
       on conflict (cycle_key) do nothing`,
      [
        cfg.scope,
        cfg.tier,
        cfg.titleRu,
        cfg.titleEn,
        cfg.maxParticipants,
        win.startsAtIso,
        win.endsAtIso,
        win.cycleKey,
      ]
    );
  }
}

async function computeLiveSoloStandings(
  tId: number,
  tier: TournamentTier,
  status: TournamentStatus,
  viewerUid: number | null
): Promise<TournamentStandingRowDto[]> {
  const cfg = getTournamentTierConfig('solo', tier);
  const res = await db.query<{
    user_id: string;
    display_name: string | null;
    avatar: string | null;
    syndicate_tag: string | null;
    start_net_worth: number;
    current_net_worth: number;
    roi_pct: number;
    final_rank: number | null;
    joined_at: string;
    live_worth: number;
    state: Record<string, unknown> | null;
  }>(
    `select e.user_id, p.display_name, p.avatar, p.syndicate_tag,
            e.start_net_worth, e.current_net_worth, e.roi_pct, e.final_rank, e.joined_at,
            coalesce(greatest(0, p.net_worth), e.current_net_worth) as live_worth,
            s.state
     from tournament_entries e
     left join players p on p.user_id = e.user_id
     left join saves s on s.user_id = e.user_id
     where e.tournament_id = $1
     limit 500`,
    [tId]
  );

  const mapped = res.rows.map((r) => {
    const isMe = viewerUid !== null && String(r.user_id) === String(viewerUid);
    const hidden = Boolean(r.state?.profileHidden) && !isMe;
    const startWorth = safeWorth(r.start_net_worth);
    const currentWorth = status === 'finished' ? safeWorth(r.current_net_worth) : safeWorth(r.live_worth);
    const roiPct =
      status === 'finished'
        ? Number.isFinite(Number(r.roi_pct))
          ? Math.round(Number(r.roi_pct) * 100) / 100
          : computeTournamentRoiPct(startWorth, currentWorth, cfg.roiBaselineFloor)
        : computeTournamentRoiPct(startWorth, currentWorth, cfg.roiBaselineFloor);
    return {
      subjectId: String(r.user_id),
      name: hidden ? 'Скрытый трейдер' : String(r.display_name || 'CryptoBum'),
      avatar: hidden ? '🕵️' : String(r.avatar || '👤'),
      nameStyleId: hidden ? 'name_default' : resolveVerifiedNameStyleId(r.state),
      clanTag: hidden ? '' : String(r.syndicate_tag || '').trim().toUpperCase(),
      startWorth,
      currentWorth,
      roiPct,
      isMe,
      finalRank: r.final_rank ? Math.max(1, Math.floor(Number(r.final_rank))) : null,
      joinedAtMs: Date.parse(r.joined_at) || 0,
    };
  });

  mapped.sort((a, b) => {
    if (status === 'finished' && a.finalRank && b.finalRank) return a.finalRank - b.finalRank;
    return b.roiPct - a.roiPct || a.joinedAtMs - b.joinedAtMs;
  });

  return mapped.map((item, idx) => {
    const rank = status === 'finished' && item.finalRank ? item.finalRank : idx + 1;
    return {
      rank,
      subjectId: item.subjectId,
      name: item.name,
      avatar: item.avatar,
      nameStyleId: item.nameStyleId,
      clanTag: item.clanTag || undefined,
      startWorth: item.startWorth,
      currentWorth: item.currentWorth,
      roiPct: item.roiPct,
      isMe: item.isMe,
      reward: getTournamentRewardForRank('solo', tier, rank),
    };
  });
}

async function computeLiveClanStandings(
  tId: number,
  tier: TournamentTier,
  status: TournamentStatus,
  viewerClanTag: string
): Promise<TournamentStandingRowDto[]> {
  const cfg = getTournamentTierConfig('clan', tier);
  const res = await db.query<{
    clan_tag: string;
    clan_name: string | null;
    clan_icon: string | null;
    start_total_worth: number;
    start_member_count: number;
    current_total_worth: number;
    roi_pct: number;
    final_rank: number | null;
    joined_at: string;
  }>(
    `select e.clan_tag, c.name as clan_name, c.icon as clan_icon,
            e.start_total_worth, e.start_member_count, e.current_total_worth,
            e.roi_pct, e.final_rank, e.joined_at
     from tournament_clan_entries e
     left join clans c on c.tag = e.clan_tag
     where e.tournament_id = $1
     limit 200`,
    [tId]
  );

  const worthByTag = new Map<string, { totalWorth: number; memberCount: number }>();
  if (status !== 'finished' && res.rows.length > 0) {
    const tags = res.rows.map((r) => r.clan_tag);
    const aggRes = await db.query<{
      syndicate_tag: string;
      total_worth: string | number;
      member_count: string | number;
    }>(
      `select p.syndicate_tag,
              coalesce(sum(greatest(0, p.net_worth)), 0) as total_worth,
              count(*)::int as member_count
       from players p
       where p.syndicate_tag = any($1::text[])
         and p.is_banned = false
         and p.score_verified = true
       group by p.syndicate_tag`,
      [tags]
    );
    for (const row of aggRes.rows) {
      worthByTag.set(row.syndicate_tag, {
        totalWorth: safeWorth(row.total_worth),
        memberCount: Math.max(1, Math.floor(Number(row.member_count) || 1)),
      });
    }
  }

  const mapped = res.rows.map((r) => {
    const startWorth = safeWorth(r.start_total_worth);
    const live = worthByTag.get(r.clan_tag);
    const currentWorth = status === 'finished' ? safeWorth(r.current_total_worth) : live?.totalWorth ?? startWorth;
    const memberCount = live?.memberCount ?? Math.max(1, Math.floor(Number(r.start_member_count) || 1));
    const roiPct =
      status === 'finished'
        ? Number.isFinite(Number(r.roi_pct))
          ? Math.round(Number(r.roi_pct) * 100) / 100
          : computeTournamentRoiPct(startWorth, currentWorth, cfg.roiBaselineFloor)
        : computeTournamentRoiPct(startWorth, currentWorth, cfg.roiBaselineFloor);
    return {
      subjectId: r.clan_tag,
      name: String(r.clan_name || r.clan_tag),
      avatar: String(r.clan_icon || '🛡️'),
      clanTag: r.clan_tag,
      memberCount,
      startWorth,
      currentWorth,
      roiPct,
      isMe: Boolean(viewerClanTag) && r.clan_tag === viewerClanTag,
      finalRank: r.final_rank ? Math.max(1, Math.floor(Number(r.final_rank))) : null,
      joinedAtMs: Date.parse(r.joined_at) || 0,
    };
  });

  mapped.sort((a, b) => {
    if (status === 'finished' && a.finalRank && b.finalRank) return a.finalRank - b.finalRank;
    return b.roiPct - a.roiPct || a.joinedAtMs - b.joinedAtMs;
  });

  return mapped.map((item, idx) => {
    const rank = status === 'finished' && item.finalRank ? item.finalRank : idx + 1;
    return {
      rank,
      subjectId: item.subjectId,
      name: item.name,
      avatar: item.avatar,
      clanTag: item.clanTag,
      memberCount: item.memberCount,
      startWorth: item.startWorth,
      currentWorth: item.currentWorth,
      roiPct: item.roiPct,
      isMe: item.isMe,
      reward: getTournamentRewardForRank('clan', tier, rank),
    };
  });
}

export async function handleTournamentRoutes(ctx: ServerRouteContext): Promise<Response | null> {
  const { req, path, url, sendJson, readJson, authUserId } = ctx;

  if (path === '/api/tournaments' && req.method === 'GET') {
    const nowMs = Date.now();
    await ensureActiveTournamentsAndFinalize(nowMs);
    const uid = authUserId(req);

    let playerNetWorth = 0;
    let playerScoreVerified = false;
    let clanTag = '';
    let clanName = '';
    let clanTotalWorth = 0;
    let clanRole = '';
    let playerClanJoinedAtMs = 0;

    if (uid) {
      const pRes = await db.query<{
        net_worth: number;
        score_verified: boolean;
        syndicate_tag: string | null;
        clan_joined_at: string | null;
      }>(
        `select net_worth, score_verified, syndicate_tag, clan_joined_at from players where user_id = $1`,
        [uid]
      );
      const p = pRes.rows[0];
      if (p) {
        playerNetWorth = safeWorth(p.net_worth);
        playerScoreVerified = Boolean(p.score_verified);
        clanTag = String(p.syndicate_tag || '').trim().toUpperCase().slice(0, 4);
        playerClanJoinedAtMs = p.clan_joined_at ? Date.parse(p.clan_joined_at) || 0 : 0;
      }
      if (clanTag) {
        const cRes = await db.query<{
          name: string;
          founder_user_id: string;
          member_roles: unknown;
        }>(`select name, founder_user_id, member_roles from clans where tag = $1`, [clanTag]);
        const c = cRes.rows[0];
        if (c) {
          clanName = c.name;
          clanRole = getMemberRoleFromClan(String(c.founder_user_id || ''), c.member_roles, String(uid));
          const cw = await computeClanVerifiedWorth(clanTag);
          clanTotalWorth = cw.totalWorth;
        }
      }
    }

    const playerSoloTier = resolveEligibleTierForWorth('solo', playerNetWorth);
    const clanTier = clanTag ? resolveEligibleTierForWorth('clan', clanTotalWorth) : null;
    const canRegisterClan = Boolean(clanTag) && canRegisterClanRole(clanRole);

    const activeRes = await db.query<{
      id: number;
      scope: string;
      tier: string;
      title_ru: string;
      title_en: string;
      max_participants: number;
      starts_at: string;
      ends_at: string;
      status: string;
    }>(
      `select id, scope, tier, title_ru, title_en, max_participants, starts_at, ends_at, status
       from tournaments
       where status in ('open', 'active')
       order by scope desc,
                case tier when 'rookie' then 1 when 'mid' then 2 else 3 end asc`
    );

    const finishedRes = await db.query<{
      id: number;
      scope: string;
      tier: string;
      title_ru: string;
      title_en: string;
      max_participants: number;
      starts_at: string;
      ends_at: string;
      status: string;
    }>(
      `select id, scope, tier, title_ru, title_en, max_participants, starts_at, ends_at, status
       from tournaments
       where status = 'finished'
       order by ends_at desc
       limit 12`
    );

    const allIds = [...activeRes.rows, ...finishedRes.rows].map((r) => Number(r.id));
    const soloCounts = new Map<number, number>();
    const clanCounts = new Map<number, number>();
    const mySoloEntries = new Map<number, { claimed: boolean }>();
    const myClanClaims = new Set<number>();

    if (allIds.length > 0) {
      const scRes = await db.query<{ tournament_id: number; cnt: string | number }>(
        `select tournament_id, count(*)::int as cnt
         from tournament_entries
         where tournament_id = any($1::int[])
         group by tournament_id`,
        [allIds]
      );
      for (const r of scRes.rows) soloCounts.set(Number(r.tournament_id), Number(r.cnt) || 0);

      const ccRes = await db.query<{ tournament_id: number; cnt: string | number }>(
        `select tournament_id, count(*)::int as cnt
         from tournament_clan_entries
         where tournament_id = any($1::int[])
         group by tournament_id`,
        [allIds]
      );
      for (const r of ccRes.rows) clanCounts.set(Number(r.tournament_id), Number(r.cnt) || 0);

      if (uid) {
        const msRes = await db.query<{ tournament_id: number; reward_claimed_at: string | null }>(
          `select tournament_id, reward_claimed_at
           from tournament_entries
           where tournament_id = any($1::int[]) and user_id = $2`,
          [allIds, uid]
        );
        for (const r of msRes.rows) {
          mySoloEntries.set(Number(r.tournament_id), { claimed: Boolean(r.reward_claimed_at) });
        }

        const mcRes = await db.query<{ tournament_id: number }>(
          `select tournament_id
           from tournament_clan_reward_claims
           where tournament_id = any($1::int[]) and user_id = $2`,
          [allIds, uid]
        );
        for (const r of mcRes.rows) myClanClaims.add(Number(r.tournament_id));
      }
    }

    const buildSummary = async (row: {
      id: number;
      scope: string;
      tier: string;
      title_ru: string;
      title_en: string;
      max_participants: number;
      starts_at: string;
      ends_at: string;
      status: string;
    }): Promise<TournamentSummaryDto> => {
      const tId = Number(row.id);
      const scope = asScope(row.scope);
      const tier = asTier(row.tier);
      const status = asStatus(row.status);
      const cfg = getTournamentTierConfig(scope, tier);
      const filledCount = scope === 'solo' ? soloCounts.get(tId) || 0 : clanCounts.get(tId) || 0;

      let eligible = false;
      let ineligibleReason: TournamentSummaryDto['ineligibleReason'] = '';
      if (!uid) {
        eligible = false;
        ineligibleReason = '';
      } else if (!playerScoreVerified) {
        eligible = false;
        ineligibleReason = 'unverified';
      } else if (scope === 'solo') {
        if (playerNetWorth < cfg.minWorth) {
          ineligibleReason = 'worth_too_low';
        } else if (cfg.maxWorthExclusive !== null && playerNetWorth >= cfg.maxWorthExclusive) {
          ineligibleReason = 'worth_too_high';
        } else {
          eligible = true;
        }
      } else {
        if (!clanTag) {
          ineligibleReason = 'no_clan';
        } else if (!canRegisterClan) {
          ineligibleReason = 'clan_role_required';
        } else if (clanTotalWorth < cfg.minWorth) {
          ineligibleReason = 'worth_too_low';
        } else if (cfg.maxWorthExclusive !== null && clanTotalWorth >= cfg.maxWorthExclusive) {
          ineligibleReason = 'worth_too_high';
        } else {
          eligible = true;
        }
      }

      let registered = false;
      let myRank: number | null = null;
      let myRoiPct: number | null = null;
      let myStartWorth: number | null = null;
      let myCurrentWorth: number | null = null;
      let rewardClaimed = false;
      let claimableReward: TournamentSummaryDto['claimableReward'] = null;

      if (scope === 'solo' && uid && mySoloEntries.has(tId)) {
        registered = true;
        rewardClaimed = Boolean(mySoloEntries.get(tId)?.claimed);
        const standings = await computeLiveSoloStandings(tId, tier, status, uid);
        const me = standings.find((s) => s.isMe);
        if (me) {
          myRank = me.rank;
          myRoiPct = me.roiPct;
          myStartWorth = me.startWorth;
          myCurrentWorth = me.currentWorth;
          if (status === 'finished' && !rewardClaimed && me.reward) {
            claimableReward = me.reward;
          }
        }
      } else if (scope === 'clan' && clanTag && filledCount > 0) {
        const standings = await computeLiveClanStandings(tId, tier, status, clanTag);
        const mine = standings.find((s) => s.isMe);
        if (mine) {
          registered = true;
          myRank = mine.rank;
          myRoiPct = mine.roiPct;
          myStartWorth = mine.startWorth;
          myCurrentWorth = mine.currentWorth;
          rewardClaimed = uid ? myClanClaims.has(tId) : false;
          const endsAtMs = Date.parse(row.ends_at) || 0;
          const joinedBeforeEnd = playerClanJoinedAtMs > 0 && playerClanJoinedAtMs <= endsAtMs;
          if (status === 'finished' && uid && !rewardClaimed && mine.reward && joinedBeforeEnd) {
            claimableReward = mine.reward;
          }
        }
      }

      return {
        id: tId,
        scope,
        tier,
        titleRu: row.title_ru,
        titleEn: row.title_en,
        badgeRu: cfg.badgeRu,
        badgeEn: cfg.badgeEn,
        descRu: cfg.descRu,
        descEn: cfg.descEn,
        minWorth: cfg.minWorth,
        maxWorthExclusive: cfg.maxWorthExclusive,
        maxParticipants: Number(row.max_participants) || cfg.maxParticipants,
        filledCount,
        startsAt: row.starts_at,
        endsAt: row.ends_at,
        status,
        rewards: cfg.rewards,
        eligible,
        ineligibleReason,
        registered,
        myRank,
        myRoiPct,
        myStartWorth,
        myCurrentWorth,
        rewardClaimed,
        claimableReward,
      };
    };

    const tournaments: TournamentSummaryDto[] = [];
    for (const row of activeRes.rows) tournaments.push(await buildSummary(row));

    const finished: TournamentSummaryDto[] = [];
    for (const row of finishedRes.rows) {
      const dto = await buildSummary(row);
      if (dto.registered || dto.claimableReward || dto.filledCount > 0) {
        finished.push(dto);
      }
    }

    const claimableCount = finished.filter((t) => Boolean(t.claimableReward)).length;

    return sendJson({
      ok: true,
      serverNow: new Date(nowMs).toISOString(),
      playerNetWorth,
      playerScoreVerified,
      playerSoloTier,
      clanTag,
      clanName,
      clanTotalWorth,
      clanTier,
      clanRole,
      canRegisterClan,
      tournaments,
      finished,
      claimableCount,
    });
  }

  if (path === '/api/tournaments/standings' && req.method === 'GET') {
    const rawId = Number(url.searchParams.get('tournamentId'));
    if (!Number.isSafeInteger(rawId) || rawId <= 0) {
      return sendJson({ ok: false, error: 'invalid_tournament_id' }, 400);
    }
    await ensureActiveTournamentsAndFinalize(Date.now());
    const uid = authUserId(req);
    let viewerClanTag = '';
    if (uid) {
      const mRes = await db.query<{ syndicate_tag: string | null }>(
        `select syndicate_tag from players where user_id = $1`,
        [uid]
      );
      viewerClanTag = String(mRes.rows[0]?.syndicate_tag || '').trim().toUpperCase().slice(0, 4);
    }
    const tRes = await db.query<{ id: number; scope: string; tier: string; status: string }>(
      `select id, scope, tier, status from tournaments where id = $1`,
      [rawId]
    );
    const t = tRes.rows[0];
    if (!t) return sendJson({ ok: false, error: 'tournament_not_found' }, 404);

    const scope = asScope(t.scope);
    const tier = asTier(t.tier);
    const status = asStatus(t.status);
    const rows =
      scope === 'solo'
        ? await computeLiveSoloStandings(t.id, tier, status, uid)
        : await computeLiveClanStandings(t.id, tier, status, viewerClanTag);

    return sendJson({ ok: true, tournamentId: t.id, scope, tier, status, rows });
  }

  if (path === '/api/tournaments/register' && req.method === 'POST') {
    const uid = authUserId(req);
    if (!uid) return sendJson({ ok: false, error: 'unauthorized' }, 401);

    const body = await readJson(req, 4096);
    const tournamentId = Number(body?.tournamentId);
    if (!Number.isSafeInteger(tournamentId) || tournamentId <= 0) {
      return sendJson({ ok: false, error: 'invalid_tournament_id' }, 400);
    }

    await ensureActiveTournamentsAndFinalize(Date.now());

    const result = await withTransaction(async (tx) => {
      const pRes = await tx.query<{
        net_worth: number;
        score_verified: boolean;
        is_banned: boolean;
        syndicate_tag: string | null;
      }>(
        `select net_worth, score_verified, is_banned, syndicate_tag from players where user_id = $1`,
        [uid]
      );
      const p = pRes.rows[0];
      if (!p) return { ok: false as const, status: 404, error: 'player_not_found' };
      if (p.is_banned) return { ok: false as const, status: 403, error: 'account_banned' };
      if (!p.score_verified) return { ok: false as const, status: 403, error: 'score_unverified' };

      const tRes = await tx.query<{
        id: number;
        scope: string;
        tier: string;
        max_participants: number;
        status: string;
        ends_at: string;
      }>(
        `select id, scope, tier, max_participants, status, ends_at
         from tournaments
         where id = $1
         for update`,
        [tournamentId]
      );
      const t = tRes.rows[0];
      if (!t) return { ok: false as const, status: 404, error: 'tournament_not_found' };
      if (t.status === 'finished' || (Date.parse(t.ends_at) || 0) <= Date.now()) {
        return { ok: false as const, status: 400, error: 'tournament_ended' };
      }

      const scope = asScope(t.scope);
      const tier = asTier(t.tier);
      const cfg = getTournamentTierConfig(scope, tier);

      if (scope === 'solo') {
        const playerWorth = safeWorth(p.net_worth);
        if (playerWorth < cfg.minWorth) {
          return { ok: false as const, status: 403, error: 'worth_too_low' };
        }
        if (cfg.maxWorthExclusive !== null && playerWorth >= cfg.maxWorthExclusive) {
          return { ok: false as const, status: 403, error: 'worth_too_high' };
        }

        const dup = await tx.query<{ user_id: string }>(
          `select user_id from tournament_entries where tournament_id = $1 and user_id = $2`,
          [tournamentId, uid]
        );
        if (dup.rows[0]) return { ok: false as const, status: 409, error: 'already_registered' };

        const cntRes = await tx.query<{ cnt: string | number }>(
          `select count(*)::int as cnt from tournament_entries where tournament_id = $1`,
          [tournamentId]
        );
        if ((Number(cntRes.rows[0]?.cnt) || 0) >= t.max_participants) {
          return { ok: false as const, status: 409, error: 'tournament_full' };
        }

        await tx.query(
          `insert into tournament_entries (tournament_id, user_id, start_net_worth, current_net_worth, roi_pct)
           values ($1, $2, $3, $3, 0)`,
          [tournamentId, uid, playerWorth]
        );
        return { ok: true as const, scope, tier, startWorth: playerWorth };
      }

      // Clan registration
      const clanTag = String(p.syndicate_tag || '').trim().toUpperCase().slice(0, 4);
      if (!clanTag) return { ok: false as const, status: 403, error: 'no_clan' };

      const cRes = await tx.query<{ founder_user_id: string; member_roles: unknown }>(
        `select founder_user_id, member_roles from clans where tag = $1`,
        [clanTag]
      );
      const clan = cRes.rows[0];
      if (!clan) return { ok: false as const, status: 404, error: 'clan_not_found' };
      const role = getMemberRoleFromClan(String(clan.founder_user_id || ''), clan.member_roles, String(uid));
      if (!canRegisterClanRole(role)) {
        return { ok: false as const, status: 403, error: 'clan_role_required' };
      }

      const dup = await tx.query<{ clan_tag: string }>(
        `select clan_tag from tournament_clan_entries where tournament_id = $1 and clan_tag = $2`,
        [tournamentId, clanTag]
      );
      if (dup.rows[0]) return { ok: false as const, status: 409, error: 'already_registered' };

      const cntRes = await tx.query<{ cnt: string | number }>(
        `select count(*)::int as cnt from tournament_clan_entries where tournament_id = $1`,
        [tournamentId]
      );
      if ((Number(cntRes.rows[0]?.cnt) || 0) >= t.max_participants) {
        return { ok: false as const, status: 409, error: 'tournament_full' };
      }

      const cwRes = await tx.query<{ total_worth: string | number; member_count: string | number }>(
        `select coalesce(sum(greatest(0, p.net_worth)), 0) as total_worth,
                count(*)::int as member_count
         from players p
         where p.syndicate_tag = $1 and p.is_banned = false and p.score_verified = true`,
        [clanTag]
      );
      const totalWorth = safeWorth(cwRes.rows[0]?.total_worth);
      const memberCount = Math.max(1, Math.floor(Number(cwRes.rows[0]?.member_count) || 1));

      if (totalWorth < cfg.minWorth) {
        return { ok: false as const, status: 403, error: 'worth_too_low' };
      }
      if (cfg.maxWorthExclusive !== null && totalWorth >= cfg.maxWorthExclusive) {
        return { ok: false as const, status: 403, error: 'worth_too_high' };
      }

      await tx.query(
        `insert into tournament_clan_entries
           (tournament_id, clan_tag, registered_by_user, start_total_worth, start_member_count, current_total_worth, roi_pct)
         values ($1, $2, $3, $4, $5, $4, 0)`,
        [tournamentId, clanTag, uid, totalWorth, memberCount]
      );
      return { ok: true as const, scope, tier, startWorth: totalWorth, clanTag };
    });

    if (!result.ok) {
      return sendJson({ ok: false, error: result.error }, result.status);
    }
    return sendJson(result);
  }

  if (path === '/api/tournaments/claim' && req.method === 'POST') {
    const uid = authUserId(req);
    if (!uid) return sendJson({ ok: false, error: 'unauthorized' }, 401);

    const body = await readJson(req, 4096);
    const tournamentId = Number(body?.tournamentId);
    if (!Number.isSafeInteger(tournamentId) || tournamentId <= 0) {
      return sendJson({ ok: false, error: 'invalid_tournament_id' }, 400);
    }

    const nowMs = Date.now();
    await ensureActiveTournamentsAndFinalize(nowMs, true);

    const out = await withTransaction(async (tx) => {
      const pRes = await tx.query<{
        is_banned: boolean;
        stars_balance: number;
        syndicate_tag: string | null;
        clan_joined_at: string | null;
      }>(
        `select is_banned, stars_balance, syndicate_tag, clan_joined_at
         from players where user_id = $1 for update`,
        [uid]
      );
      const p = pRes.rows[0];
      if (!p) return { ok: false as const, status: 404, error: 'player_not_found' };
      if (p.is_banned) return { ok: false as const, status: 403, error: 'account_banned' };

      const tRes = await tx.query<{ id: number; scope: string; tier: string; status: string; ends_at: string }>(
        `select id, scope, tier, status, ends_at from tournaments where id = $1 for update`,
        [tournamentId]
      );
      const t = tRes.rows[0];
      if (!t) return { ok: false as const, status: 404, error: 'tournament_not_found' };
      if (t.status !== 'finished') {
        return { ok: false as const, status: 400, error: 'tournament_not_finished' };
      }

      const scope = asScope(t.scope);
      const tier = asTier(t.tier);
      let rank: number | null = null;
      let reward: TournamentRewardTierDef | null = null;
      let creditClanTreasury = false;
      let clanTag = '';

      if (scope === 'solo') {
        const eRes = await tx.query<{ final_rank: number | null; reward_claimed_at: string | null }>(
          `select final_rank, reward_claimed_at
           from tournament_entries
           where tournament_id = $1 and user_id = $2
           for update`,
          [tournamentId, uid]
        );
        const e = eRes.rows[0];
        if (!e) return { ok: false as const, status: 404, error: 'entry_not_found' };
        if (e.reward_claimed_at) return { ok: false as const, status: 409, error: 'already_claimed' };
        rank = e.final_rank ? Math.max(1, Math.floor(Number(e.final_rank))) : null;
        reward = getTournamentRewardForRank('solo', tier, rank);
        if (!reward) return { ok: false as const, status: 400, error: 'no_reward_for_rank' };
        await tx.query(
          `update tournament_entries set reward_claimed_at = now() where tournament_id = $1 and user_id = $2`,
          [tournamentId, uid]
        );
      } else {
        clanTag = String(p.syndicate_tag || '').trim().toUpperCase().slice(0, 4);
        if (!clanTag) return { ok: false as const, status: 403, error: 'no_clan' };
        const joinedAtMs = p.clan_joined_at ? Date.parse(p.clan_joined_at) || 0 : 0;
        const endsAtMs = Date.parse(t.ends_at) || 0;
        if (!joinedAtMs || joinedAtMs > endsAtMs) {
          return { ok: false as const, status: 403, error: 'joined_after_end' };
        }
        const eRes = await tx.query<{ final_rank: number | null; treasury_paid_at: string | null }>(
          `select final_rank, treasury_paid_at
           from tournament_clan_entries
           where tournament_id = $1 and clan_tag = $2
           for update`,
          [tournamentId, clanTag]
        );
        const e = eRes.rows[0];
        if (!e) return { ok: false as const, status: 404, error: 'entry_not_found' };
        rank = e.final_rank ? Math.max(1, Math.floor(Number(e.final_rank))) : null;
        reward = getTournamentRewardForRank('clan', tier, rank);
        if (!reward) return { ok: false as const, status: 400, error: 'no_reward_for_rank' };

        const insRes = await tx.query<{ user_id: string }>(
          `insert into tournament_clan_reward_claims (tournament_id, clan_tag, user_id)
           values ($1, $2, $3)
           on conflict (tournament_id, user_id) do nothing
           returning user_id`,
          [tournamentId, clanTag, uid]
        );
        if (!insRes.rows[0]) {
          return { ok: false as const, status: 409, error: 'already_claimed' };
        }
        if (!e.treasury_paid_at && ((reward.clanTreasuryUsd || 0) > 0 || (reward.clanXp || 0) > 0)) {
          creditClanTreasury = true;
          await tx.query(
            `update tournament_clan_entries set treasury_paid_at = now() where tournament_id = $1 and clan_tag = $2`,
            [tournamentId, clanTag]
          );
          await tx.query(
            `update clans
             set treasury_usd = coalesce(treasury_usd, 0) + $2,
                 clan_xp = coalesce(clan_xp, 0) + $3
             where tag = $1`,
            [clanTag, reward.clanTreasuryUsd || 0, reward.clanXp || 0]
          );
        }
      }

      const nextStars = Math.max(0, Math.floor(Number(p.stars_balance) || 0)) + reward.stars;
      await tx.query(`update players set stars_balance = $2 where user_id = $1`, [uid, nextStars]);

      const saveRes = await tx.query<{ state: Record<string, unknown> | null }>(
        `select state from saves where user_id = $1 for update`,
        [uid]
      );
      const snap =
        saveRes.rows[0]?.state && typeof saveRes.rows[0].state === 'object'
          ? { ...saveRes.rows[0].state }
          : {};
      const nextBalance = Math.round((Math.max(0, Number(snap.balance) || 0) + reward.cashUsd) * 100) / 100;
      const nextSeasonBonus =
        Math.max(0, Math.round(Number(snap.seasonBonusPoints) || 0)) + reward.seasonPoints;
      const nextAdminRev = Math.max(0, Math.floor(Number(snap.adminRevision) || 0)) + 1;
      const nextSaveSeq = Math.max(0, Math.floor(Number(snap.saveSeq) || 0)) + 1;

      const vaultDep = depositRewardToBoostVault(
        snap.boostVault as GameState['boostVault'] | undefined,
        reward.boostId
          ? { boostId: reward.boostId, boostHours: reward.boostHours ?? 24 }
          : {},
        nowMs
      );

      const nextState = {
        ...snap,
        balance: nextBalance,
        seasonBonusPoints: nextSeasonBonus,
        boostVault: vaultDep.vault,
        adminRevision: nextAdminRev,
        saveSeq: nextSaveSeq,
      };
      await tx.query(`update saves set state = $2::jsonb, updated_at = now() where user_id = $1`, [
        uid,
        JSON.stringify(nextState),
      ]);

      return {
        ok: true as const,
        tournamentId,
        rank,
        reward,
        creditClanTreasury,
        balance: nextBalance,
        starsBalance: nextStars,
        seasonBonusPoints: nextSeasonBonus,
        boostVault: vaultDep.vault,
        adminRevision: nextAdminRev,
        saveSeq: nextSaveSeq,
      };
    });

    if (!out.ok) {
      return sendJson({ ok: false, error: out.error }, out.status);
    }
    return sendJson(out);
  }

  return null;
}
