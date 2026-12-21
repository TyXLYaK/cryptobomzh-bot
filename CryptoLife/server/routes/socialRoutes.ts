import { db } from '../db';
import { rtBroadcastChatMessage, rtBroadcastDmMessage } from '../realtime';
import {
  canUseSticker,
  isStickerTokenSyntax,
  parseStickerChatText,
  STICKER_COOLDOWN_MS,
} from '../../src/core/stickers';
import {
  ALLOWED_MESSAGE_FRAME_SET,
  ALLOWED_NAME_STYLE_SET,
  getClanLevelFromXp,
  getMemberRoleFromClan,
  getRoleDisplayTitles,
  isWithinOnlineWindow,
  resolveVerifiedMessageFrameId,
  resolveVerifiedNameStyleId,
  sanitizeRoleLabels,
  touchPlayerPresence,
  type ServerRouteContext,
} from './shared';
import { loadPlayerTournamentStats } from './tournamentRoutes';

export async function handleSocialRoutes(ctx: ServerRouteContext): Promise<Response | null> {
  const { req, path, url, sendJson, readJson, authUserId, isAdminUser } = ctx;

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
      name_style_id: string | null;
      created_at: string;
    }>(
      `select id, user_id, sender_name, avatar, role, text, message_frame_id, name_style_id, created_at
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
        nameStyleId:
          row.name_style_id && ALLOWED_NAME_STYLE_SET.has(row.name_style_id)
            ? row.name_style_id
            : 'name_default',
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
    const savedState = saveRes.rows[0]?.state;
    const messageFrameId = resolveVerifiedMessageFrameId(savedState);
    const nameStyleId = resolveVerifiedNameStyleId(savedState);

    if (isStickerTokenSyntax(cleanText)) {
      const parsedSticker = parseStickerChatText(cleanText);
      if (!parsedSticker) {
        return sendJson({ ok: false, error: 'invalid_sticker' }, 400);
      }
      const ownedPacks = Array.isArray(savedState?.unlockedStickerPacks)
        ? savedState.unlockedStickerPacks.filter((x): x is string => typeof x === 'string')
        : undefined;
      if (!canUseSticker(ownedPacks, parsedSticker.stickerId, isAdminUser(uid))) {
        return sendJson({ ok: false, error: 'sticker_locked' }, 403);
      }
      const recentSticker = await db.query<{ created_at: string }>(
        `select created_at from chat_messages where user_id = $1 and text like '[sticker:%' order by id desc limit 1`,
        [uid]
      );
      if (recentSticker.rows[0]?.created_at) {
        const lastStickerMs = Date.parse(recentSticker.rows[0].created_at);
        if (Number.isFinite(lastStickerMs) && Date.now() - lastStickerMs < STICKER_COOLDOWN_MS) {
          return sendJson({ ok: false, error: 'sticker_cooldown' }, 429);
        }
      }
    }

    const inserted = await db.query<{
      id: number;
      sender_name: string;
      avatar: string;
      role: string | null;
      text: string;
      message_frame_id: string | null;
      name_style_id: string | null;
      created_at: string;
    }>(
      `insert into chat_messages (channel, clan_tag, user_id, sender_name, avatar, role, text, message_frame_id, name_style_id)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       returning id, sender_name, avatar, role, text, message_frame_id, name_style_id, created_at`,
      [
        channel,
        clanTag,
        uid,
        (me?.display_name || 'CryptoBum').slice(0, 48),
        (me?.avatar || '👤').slice(0, 64),
        cleanRole,
        cleanText,
        messageFrameId,
        nameStyleId,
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
      nameStyleId: row.name_style_id || 'name_default',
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
          tournamentWins: 0,
          tournamentPodiums: 0,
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
    const tStats = await loadPlayerTournamentStats(Number(player.user_id));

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
        nameStyleId: resolveVerifiedNameStyleId(snap),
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
        tournamentWins: tStats.tournamentWins,
        tournamentPodiums: tStats.tournamentPodiums,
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
    const savedState = saveRes.rows[0]?.state;
    const messageFrameId = resolveVerifiedMessageFrameId(savedState);

    if (isStickerTokenSyntax(cleanText)) {
      const parsedSticker = parseStickerChatText(cleanText);
      if (!parsedSticker) {
        return sendJson({ ok: false, error: 'invalid_sticker' }, 400);
      }
      const ownedPacks = Array.isArray(savedState?.unlockedStickerPacks)
        ? savedState.unlockedStickerPacks.filter((x): x is string => typeof x === 'string')
        : undefined;
      if (!canUseSticker(ownedPacks, parsedSticker.stickerId, isAdminUser(uid))) {
        return sendJson({ ok: false, error: 'sticker_locked' }, 403);
      }
      const recentStickerDm = await db.query<{ created_at: string }>(
        `select created_at from direct_messages where sender_user_id = $1 and text like '[sticker:%' order by id desc limit 1`,
        [uid]
      );
      if (recentStickerDm.rows[0]?.created_at) {
        const lastStickerMs = Date.parse(recentStickerDm.rows[0].created_at);
        if (Number.isFinite(lastStickerMs) && Date.now() - lastStickerMs < STICKER_COOLDOWN_MS) {
          return sendJson({ ok: false, error: 'sticker_cooldown' }, 429);
        }
      }
    }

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

  return null;
}
