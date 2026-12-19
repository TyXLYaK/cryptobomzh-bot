import { db } from '../db';
import {
  isWithinOnlineWindow,
  ALLOWED_NAME_STYLE_SET,
} from './shared';
import {
  getCopyStyleParams,
  getTraderPreviewTrades,
  normalizeFavCoins,
} from '../../src/core/copytrade';
import {
  type CoinId,
  type CopyTraderRecentTrade,
  type CopyTraderStyle,
} from '../../src/types/game';

export interface LeaderboardRouteContext {
  req: Request;
  path: string;
  url: URL;
  sendJson: (data: unknown, status?: number) => Response;
  authUserId: (req: Request) => number | null;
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
  return null;
}
