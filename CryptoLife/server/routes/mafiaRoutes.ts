import { db, withTransaction } from '../db';
import { applyRaceCashMutation } from '../raceRoutes';
import { rtNotifyRoomDirty } from '../realtime';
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
} from '../../src/core/mafia';
import type { ServerRouteContext } from './shared';

export async function handleMafiaRoutes(ctx: ServerRouteContext): Promise<Response | null> {
  if (!ctx.path.startsWith('/api/mafia/')) return null;
  const { req, path, url, sendJson, readJson, authUserId } = ctx;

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

  const loadMafiaPlayers = async (roomId: number, executor: Pick<typeof db, 'query'> = db): Promise<MafiaPlayerRow[]> => {
    const res = await executor.query<Record<string, unknown>>(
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
    const startTx = await withTransaction(async (tx) => {
      const rRes = await tx.query<DbMafiaRoom>(
        `select * from mafia_rooms where code = $1 for update`,
        [code]
      );
      const room = rRes.rows[0];
      if (!room || Number(room.host_user_id) !== uid) {
        return { ok: false as const, status: 403, error: 'forbidden' };
      }
      if (room.status !== 'lobby') {
        return { ok: false as const, status: 409, error: 'already_started' };
      }

      const players = await loadMafiaPlayers(Number(room.id), tx);
      if (players.length < MAFIA_MIN_PLAYERS) {
        return { ok: false as const, status: 400, error: 'need_more_players' };
      }

      const cfg = normalizeMafiaConfig(room.config);
      const startGs = createEmptyMafiaGameState();
      if (cfg.entryFeeUsd > 0) {
        const charged: number[] = [];
        for (const p of players) {
          const d = await applyRaceCashMutation(p.userId, -cfg.entryFeeUsd, true, tx);
          if (!d.ok) {
            for (const ru of charged) {
              await applyRaceCashMutation(ru, cfg.entryFeeUsd, false, tx);
            }
            return { ok: false as const, status: 400, error: 'insufficient_balance' };
          }
          charged.push(p.userId);
        }
        startGs.potUsd = cfg.entryFeeUsd * players.length;
        startGs.payoutSettled = false;
      }

      const roles = shuffleMafiaRoles(buildMafiaRolePool(players.length));
      for (let i = 0; i < players.length; i++) {
        await tx.query(
          `update mafia_room_players set role = $3, alive = true, voted_for_user_id = null, is_ready = false
           where room_id = $1 and user_id = $2`,
          [Number(room.id), players[i].userId, roles[i]]
        );
      }
      const revealEnds = new Date(Date.now() + MAFIA_ROLE_REVEAL_SEC * 1000).toISOString();
      await tx.query(
        `update mafia_rooms
         set status = 'role_reveal', round_num = 1, phase_ends_at = $2, winner = '',
             game_state = $3::jsonb, updated_at = now()
         where id = $1 and status = 'lobby'`,
        [Number(room.id), revealEnds, JSON.stringify(startGs)]
      );
      return {
        ok: true as const,
        roomId: Number(room.id),
        playersCount: players.length,
        potUsd: startGs.potUsd || 0,
      };
    });

    if (!startTx.ok) {
      return sendJson({ ok: false, error: startTx.error }, startTx.status);
    }

    await pushMafiaSystemMsg(
      startTx.roomId,
      `🎬 Партия началась (${startTx.playersCount} игроков${startTx.potUsd ? ` · банк $${startTx.potUsd}` : ''})! Изучите свою секретную роль — через ${MAFIA_ROLE_REVEAL_SEC}с наступит Ночь 1.`
    );
    const view = await buildDevMafiaView(startTx.roomId, uid);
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

    const actionTx = await withTransaction(async (tx) => {
      const rRes = await tx.query<DbMafiaRoom>(
        `select r.* from mafia_rooms r
         join mafia_room_players p on p.room_id = r.id and p.user_id = $2
         where r.code = $1
         for update of r`,
        [code, uid]
      );
      const room = rRes.rows[0];
      if (!room) return { ok: false as const, status: 404, error: 'not_in_room' };
      if (room.status !== 'night') return { ok: false as const, status: 409, error: 'not_night' };

      const players = await loadMafiaPlayers(Number(room.id), tx);
      const me = players.find((p) => p.userId === uid);
      const target = players.find((p) => p.userId === targetUserId);
      if (!me || !me.alive || !me.role || !MAFIA_ROLES[me.role].hasNightAction) {
        return { ok: false as const, status: 403, error: 'no_night_ability' };
      }
      if (!target || !target.alive) {
        return { ok: false as const, status: 400, error: 'invalid_target' };
      }

      const gs = normalizeMafiaGameState(room.game_state);
      if (isMafiaTeamRole(me.role)) {
        if (isMafiaTeamRole(target.role)) {
          return { ok: false as const, status: 400, error: 'cannot_target_teammate' };
        }
        gs.nightActions.mafiaVotes[String(uid)] = targetUserId;
      } else if (me.role === 'doctor') {
        if (gs.lastDoctorTarget === targetUserId) {
          return { ok: false as const, status: 400, error: 'consecutive_target_blocked' };
        }
        gs.nightActions.doctorTarget = targetUserId;
      } else if (me.role === 'sheriff') {
        if (targetUserId === uid) {
          return { ok: false as const, status: 400, error: 'cannot_target_self' };
        }
        gs.nightActions.sheriffTarget = targetUserId;
      } else if (me.role === 'blocker') {
        if (targetUserId === uid) {
          return { ok: false as const, status: 400, error: 'cannot_target_self' };
        }
        if (gs.lastBlockerTarget === targetUserId) {
          return { ok: false as const, status: 400, error: 'consecutive_target_blocked' };
        }
        gs.nightActions.blockerTarget = targetUserId;
      }

      await tx.query(
        `update mafia_rooms set game_state = $2::jsonb, updated_at = now() where id = $1`,
        [Number(room.id), JSON.stringify(gs)]
      );
      return { ok: true as const, roomId: Number(room.id) };
    });

    if (!actionTx.ok) {
      return sendJson({ ok: false, error: actionTx.error }, actionTx.status);
    }
    const view = await buildDevMafiaView(actionTx.roomId, uid);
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

  return null;
}
