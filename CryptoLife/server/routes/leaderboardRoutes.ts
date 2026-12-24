import { db } from '../db';
import {
  isWithinOnlineWindow,
  ALLOWED_NAME_STYLE_SET,
} from './shared';

export interface LeaderboardRouteContext {
  req: Request;
  path: string;
  url: URL;
  sendJson: (data: unknown, status?: number) => Response;
  authUserId: (req: Request) => number | null;
}

export const LEADERBOARD_INACTIVE_DAYS = 14;
export const LEADERBOARD_INACTIVE_MS = LEADERBOARD_INACTIVE_DAYS * 24 * 60 * 60 * 1000;

export function getLeaderboardActiveCutoffIso(nowMs = Date.now()): string {
  return new Date(nowMs - LEADERBOARD_INACTIVE_MS).toISOString();
}

export async function handleLeaderboardRoutes(ctx: LeaderboardRouteContext): Promise<Response | null> {
  const { req, path, url, sendJson, authUserId } = ctx;
      // --- leaderboard ------------------------------------------------------
      if (path === '/api/leaderboard' && req.method === 'GET') {
        const rawLimit = Number(url.searchParams.get('limit') || 100);
        const rawSeason = Number(url.searchParams.get('season') || 1);
        const scope = url.searchParams.get('scope') === 'all' ? 'all' : 'season';
        const limit = Math.min(500, Math.max(1, Number.isFinite(rawLimit) ? Math.trunc(rawLimit) : 100));
        const seasonNumber = Math.max(1, Number.isFinite(rawSeason) ? Math.trunc(rawSeason) : 1);
        const uid = authUserId(req);
        const nowMs = Date.now();
        const activeCutoffMs = nowMs - LEADERBOARD_INACTIVE_MS;
        const activeCutoffIso = new Date(activeCutoffMs).toISOString();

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
                 where score_verified = true and is_banned = false and updated_at >= $2
                 order by net_worth desc, season_points desc, updated_at desc
                 limit $1`,
                [limit, activeCutoffIso]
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
                 where season_number = $1 and score_verified = true and is_banned = false and updated_at >= $3
                 order by season_points desc, net_worth desc, updated_at desc
                 limit $2`,
                [seasonNumber, limit, activeCutoffIso]
              ),
          scope === 'all'
            ? db.query<{ cnt: string }>(
                `select count(*)::text as cnt
                 from players
                 where score_verified = true and is_banned = false and updated_at >= $1`,
                [activeCutoffIso]
              )
            : db.query<{ cnt: string }>(
                `select count(*)::text as cnt
                 from players
                 where season_number = $1 and score_verified = true and is_banned = false and updated_at >= $2`,
                [seasonNumber, activeCutoffIso]
              ),
        ]);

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
          const meUpdatedMs = meRow?.updated_at ? Date.parse(meRow.updated_at) : 0;
          const meIsActive = Number.isFinite(meUpdatedMs) && meUpdatedMs >= activeCutoffMs;
          if (
            meRow &&
            !meRow.is_banned &&
            meRow.score_verified &&
            meIsActive &&
            (scope === 'all' || Number(meRow.season_number) === seasonNumber)
          ) {
            const aheadRes =
              scope === 'all'
                ? await db.query<{ cnt: string }>(
                    `select count(*)::text as cnt
                     from players
                     where score_verified = true and is_banned = false and updated_at >= $3
                       and (
                         net_worth > $1
                         or (net_worth = $1 and season_points > $2)
                       )`,
                    [Number(meRow.net_worth) || 0, Number(meRow.season_points) || 0, activeCutoffIso]
                  )
                : await db.query<{ cnt: string }>(
                    `select count(*)::text as cnt
                     from players
                     where season_number = $1 and score_verified = true and is_banned = false and updated_at >= $4
                       and (
                         season_points > $2
                         or (season_points = $2 and net_worth > $3)
                       )`,
                    [seasonNumber, Number(meRow.season_points) || 0, Number(meRow.net_worth) || 0, activeCutoffIso]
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
  return null;
}
