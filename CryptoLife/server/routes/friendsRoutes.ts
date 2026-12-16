import { db } from '../db';
import { rtBroadcastDmMessage, rtNotifyFriendsDirty } from '../realtime';
import {
  isWithinOnlineWindow,
  resolveVerifiedMessageFrameId,
  touchPlayerPresence,
  type ServerRouteContext,
} from './shared';

export async function handleFriendsRoutes(ctx: ServerRouteContext): Promise<Response | null> {
  const { req, path, url, sendJson, readJson, authUserId } = ctx;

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

  return null;
}
