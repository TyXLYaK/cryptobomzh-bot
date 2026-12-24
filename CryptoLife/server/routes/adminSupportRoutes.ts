import { db, withTransaction } from '../db';
import { applyAdminGrantToSnapshot } from '../../src/core/admin';
import { computeSnapshotLeaderboardMetrics } from '../../src/core/antiCheat';
import { sharedServerMarket } from '../../src/core/marketFeed';
import { SEASON_DAYS, SEASON_EPOCH_MS } from '../../src/data/gameData';
import {
  buildDevSupportEmail,
  CLAN_ROLE_RANK,
  DEV_SUPPORT_CATEGORIES,
  DEV_SUPPORT_COOLDOWN_MS,
  DEV_SUPPORT_META,
  DEV_SUPPORT_STATUSES,
  escapeDevHtml,
  isSafeDevHttpsUrl,
  isWithinOnlineWindow,
  mapDevSupportRow,
  normalizeClanRole,
  parseUpdatedAtMs,
  sanitizeDevSupportText,
  secretMatches,
  type ServerRouteContext,
} from './shared';

export async function handleAdminSupportRoutes(ctx: ServerRouteContext): Promise<Response | null> {
  const {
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
    notifyAdminsError,
  } = ctx;

  if (path === '/api/admin/players' && req.method === 'GET') {
    const uid = authUserId(req);
    if (!uid) return sendJson({ error: 'unauthorized' }, 401);
    if (!isAdminUser(uid)) return sendJson({ error: 'forbidden' }, 403);

    const rawQ = (url.searchParams.get('q') || '').trim();
    const numericQ = /^\d+$/.test(rawQ) ? Number(rawQ) : 0;
    const needle = rawQ.replace(/^@/, '').toLowerCase();

    type PlayerQueryRow = {
      user_id: string;
      username: string | null;
      display_name: string;
      avatar: string | null;
      balance: number;
      net_worth: number;
      season_points: number;
      syndicate_tag: string | null;
      stars_balance: number | null;
      migrated_from_region: string | null;
      exported_to_region: string | null;
      cheat_strikes: number;
      cheat_reason: string | null;
      is_banned: boolean;
      score_verified: boolean;
      updated_at: string;
      email: string | null;
    };

    const playersRes = Number.isSafeInteger(numericQ) && numericQ > 0
      ? await db.query<PlayerQueryRow>(
          `select p.user_id, p.username, p.display_name, p.avatar, p.balance, p.net_worth, p.season_points, p.syndicate_tag,
                  p.stars_balance, p.migrated_from_region, p.exported_to_region,
                  p.cheat_strikes, p.cheat_reason, p.is_banned, p.score_verified, p.updated_at,
                  w.email
           from players p
           left join web_accounts w on w.user_id = p.user_id
           where p.user_id = $1
           limit 5`,
          [numericQ]
        )
      : needle
        ? await db.query<PlayerQueryRow>(
            `select p.user_id, p.username, p.display_name, p.avatar, p.balance, p.net_worth, p.season_points, p.syndicate_tag,
                    p.stars_balance, p.migrated_from_region, p.exported_to_region,
                    p.cheat_strikes, p.cheat_reason, p.is_banned, p.score_verified, p.updated_at,
                    w.email
             from players p
             left join web_accounts w on w.user_id = p.user_id
             where lower(coalesce(p.username, '')) like $1
                or lower(coalesce(p.display_name, '')) like $1
                or lower(coalesce(w.email, '')) like $1
                or cast(p.user_id as text) like $1
             order by p.updated_at desc
             limit 30`,
            [`%${needle}%`]
          )
        : await db.query<PlayerQueryRow>(
            `select p.user_id, p.username, p.display_name, p.avatar, p.balance, p.net_worth, p.season_points, p.syndicate_tag,
                    p.stars_balance, p.migrated_from_region, p.exported_to_region,
                    p.cheat_strikes, p.cheat_reason, p.is_banned, p.score_verified, p.updated_at,
                    w.email
             from players p
             left join web_accounts w on w.user_id = p.user_id
             order by p.updated_at desc
             limit 30`
          );

    const filtered = playersRes.rows.slice(0, 30);
    const ids = filtered.map((r) => Number(r.user_id)).filter((n) => Number.isSafeInteger(n) && n > 0);
    const saveSummaryMap = new Map<
      number,
      {
        day: number;
        avatarsCount: number;
        cosmeticsCount: number;
        messageFramesCount: number;
        nameStylesCount: number;
        stickerPacksCount: number;
        uiThemesCount: number;
        stakingCount: number;
        gridBotsCount: number;
        proSeason: number;
        energyPool: number;
        antistressPool: number;
        liquidationShields: number;
        housingId: string;
        carId: string;
        vipActive: boolean;
        balance: number;
        migratedFromRegion: string | null;
        exportedToRegion: string | null;
      }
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
        const vault =
          st.boostVault && typeof st.boostVault === 'object'
            ? (st.boostVault as Record<string, unknown>)
            : {};
        saveSummaryMap.set(Number(sr.user_id), {
          day: Math.max(1, Math.floor(Number(st.day) || 1)),
          avatarsCount: Array.isArray(st.unlockedAvatars) ? st.unlockedAvatars.length : 0,
          cosmeticsCount: Array.isArray(st.unlockedCosmetics) ? st.unlockedCosmetics.length : 0,
          messageFramesCount: Array.isArray(st.unlockedMessageFrames) ? st.unlockedMessageFrames.length : 0,
          nameStylesCount: Array.isArray(st.unlockedNameStyles) ? st.unlockedNameStyles.length : 0,
          stickerPacksCount: Array.isArray(st.unlockedStickerPacks) ? st.unlockedStickerPacks.length : 0,
          uiThemesCount: Array.isArray(st.unlockedUiThemes) ? st.unlockedUiThemes.length : 0,
          stakingCount: Array.isArray(st.stakingPositions) ? st.stakingPositions.length : 0,
          gridBotsCount: Array.isArray(st.gridBots) ? st.gridBots.length : 0,
          proSeason: Math.max(0, Math.floor(Number(don.seasonPassProSeason) || 0)),
          energyPool: Math.max(0, Math.floor(Number(vault.energyPool) || 0)),
          antistressPool: Math.max(0, Math.floor(Number(vault.antistressPool) || 0)),
          liquidationShields: Math.max(0, Math.floor(Number(vault.liquidationShields) || 0)),
          housingId: typeof st.housingId === 'string' ? st.housingId : 'home_box',
          carId: typeof st.carId === 'string' ? st.carId : 'car_none',
          vipActive: Number(boosts.boost_vip_7d || 0) > nowMs,
          balance: Number.isFinite(Number(st.balance)) ? Number(st.balance) : 0,
          migratedFromRegion:
            typeof st.migratedFromRegion === 'string' && st.migratedFromRegion
              ? st.migratedFromRegion
              : null,
          exportedToRegion:
            typeof st.exportedToRegion === 'string' && st.exportedToRegion
              ? st.exportedToRegion
              : null,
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
          email: r.email || null,
          nick: r.display_name || 'CryptoBum',
          avatar: r.avatar || '👤',
          tag: r.syndicate_tag || '',
          day: sum?.day ?? 1,
          balance: sum ? sum.balance : Number(r.balance || 0),
          netWorth: Number(r.net_worth || 0),
          starsBalance: Math.max(0, Math.floor(Number(r.stars_balance) || 0)),
          seasonPoints: Number(r.season_points || 0),
          isOnline: isWithinOnlineWindow(r.updated_at, nowMs),
          updatedAt: r.updated_at || null,
          avatarsCount: sum?.avatarsCount ?? 0,
          cosmeticsCount: sum?.cosmeticsCount ?? 0,
          messageFramesCount: sum?.messageFramesCount ?? 0,
          nameStylesCount: sum?.nameStylesCount ?? 0,
          stickerPacksCount: sum?.stickerPacksCount ?? 0,
          uiThemesCount: sum?.uiThemesCount ?? 0,
          stakingCount: sum?.stakingCount ?? 0,
          gridBotsCount: sum?.gridBotsCount ?? 0,
          proSeason: sum?.proSeason ?? 0,
          energyPool: sum?.energyPool ?? 0,
          antistressPool: sum?.antistressPool ?? 0,
          liquidationShields: sum?.liquidationShields ?? 0,
          housingId: sum?.housingId ?? 'home_box',
          carId: sum?.carId ?? 'car_none',
          vipActive: Boolean(sum?.vipActive),
          migratedFromRegion: r.migrated_from_region || sum?.migratedFromRegion || null,
          exportedToRegion: r.exported_to_region || sum?.exportedToRegion || null,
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

    const targetCheck = await db.query<{
      user_id: string;
      syndicate_tag: string | null;
      stars_balance: number | null;
    }>(
      `select user_id, syndicate_tag, stars_balance from players where user_id = $1`,
      [targetUserId]
    );
    if (targetCheck.rows.length === 0) {
      return sendJson({ ok: false, error: 'player_not_found' }, 404);
    }

    // Validate optional server-side Stars balance adjustment
    const hasSetStars = body.setStars !== undefined;
    const hasAddStars = body.addStars !== undefined;
    let nextStarsBalance: number | null = null;
    if (hasSetStars) {
      const val = Number(body.setStars);
      if (!Number.isFinite(val) || val < 0 || val > 1_000_000) {
        return sendJson({ ok: false, error: 'invalid_stars' }, 400);
      }
      nextStarsBalance = Math.trunc(val);
    } else if (hasAddStars) {
      const delta = Number(body.addStars);
      if (!Number.isFinite(delta) || Math.abs(delta) > 1_000_000) {
        return sendJson({ ok: false, error: 'invalid_stars' }, 400);
      }
      const curStars = Math.max(0, Math.floor(Number(targetCheck.rows[0]?.stars_balance) || 0));
      nextStarsBalance = Math.max(0, Math.min(1_000_000, Math.trunc(curStars + delta)));
    }

    const existingSave = await db.query<{ state: Record<string, unknown> | null; coins: unknown }>(
      `select state, coins from saves where user_id = $1`,
      [targetUserId]
    );
    const isResetAccount = body.resetAccount === true;
    const hasOnlyStarsChange =
      (hasSetStars || hasAddStars) &&
      !isResetAccount &&
      Object.keys(body).every((k) => k === 'targetUserId' || k === 'addStars' || k === 'setStars');

    if (hasOnlyStarsChange && nextStarsBalance !== null) {
      await db.query(
        `update players set stars_balance = $2, updated_at = now() where user_id = $1`,
        [targetUserId, nextStarsBalance]
      );
      return sendJson({
        ok: true,
        targetUserId,
        starsBalance: nextStarsBalance,
      });
    }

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
           stars_balance = coalesce($10, stars_balance),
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
        nextStarsBalance,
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

    return sendJson({
      ok: true,
      targetUserId,
      state: applied.state,
      ...(nextStarsBalance !== null ? { starsBalance: nextStarsBalance } : {}),
    });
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
    const todayMsk = new Date(nowMs + 3 * 3600 * 1000).toISOString().slice(0, 10);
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
      const adDate = String(r.daily_ads_date || '');
      if (adDate === todayMsk || adDate === todayUtc) {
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

  if (path === '/api/client-error' && req.method === 'POST') {
    const uid = authUserId(req);
    const body = await readJson(req, 4_000);
    if (!body) return sendJson({ ok: false, error: 'invalid_request' }, 400);

    const clean = (v: unknown, max: number) =>
      String(v ?? '')
        .replace(/[\r\n\t]+/g, ' ')
        .trim()
        .slice(0, max);
    const message = clean(body.message, 220);
    if (!message) return sendJson({ ok: false, error: 'empty_message' }, 400);

    const source = clean(body.source, 90) || 'window';
    const stack = clean(body.stack, 180);
    const channel = clean(body.channel, 24) || 'web';
    const release = clean(body.release, 32) || 'web';
    const label = `CLIENT:${channel}:${release}${uid ? `:u${uid}` : ''}`;
    const detail = `${message}${source ? ` @ ${source}` : ''}${stack ? ` | ${stack}` : ''}`;

    void notifyAdminsError(label, detail);
    return sendJson({ ok: true });
  }

  return null;
}
