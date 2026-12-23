import { db, withTransaction } from '../db';
import { applyRaceCashMutation } from '../raceRoutes';
import { rtNotifyRoomDirty } from '../realtime';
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
} from '../../src/core/battleship';
import {
  loadPlayerCashSnap,
  loadPlayerIdentity,
  type ServerRouteContext,
} from './shared';

export async function handleBattleshipRoutes(ctx: ServerRouteContext): Promise<Response | null> {
  if (!ctx.path.startsWith('/api/battleship/')) return null;
  const { req, path, url, sendJson, readJson, authUserId } = ctx;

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
          await db.query(
            `update players
             set battleship_games = battleship_games + 1,
                 battleship_wins = battleship_wins + case when user_id = $1 then 1 else 0 end
             where user_id in ($1, $2)`,
            [turnUid, oppUid]
          );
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
    const validated = validateFleet(body?.ships);
    if (!validated.ok) return sendJson({ ok: false, error: validated.error }, 400);

    const placeTx = await withTransaction(async (tx) => {
      const rRes = await tx.query<DbBsRoom>(
        `select * from battleship_rooms where code = $1 and (host_user_id = $2 or guest_user_id = $2) for update`,
        [code, uid]
      );
      const room = rRes.rows[0];
      if (!room) return { ok: false as const, status: 404, error: 'not_in_room' };
      if (room.status !== 'placing') return { ok: false as const, status: 400, error: 'wrong_phase' };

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
        await tx.query(
          `update battleship_rooms
           set status = 'playing', host_ready = true, guest_ready = true,
               turn_user_id = $2, phase_ends_at = $3, game_state = $4::jsonb, updated_at = now()
           where id = $1 and status = 'placing'`,
          [Number(room.id), firstTurn, turnEnds, JSON.stringify(gs)]
        );
        return { ok: true as const, roomId: Number(room.id), sysMsg: gs.lastEventRu };
      }

      const readyNick = isHost ? room.host_nick : room.guest_nick;
      gs.lastEventRu = `✅ ${readyNick} расставил флот и ждёт соперника...`;
      gs.lastEventEn = `✅ ${readyNick} locked in their fleet and is waiting...`;
      await tx.query(
        `update battleship_rooms
         set host_ready = $2, guest_ready = $3, game_state = $4::jsonb, updated_at = now()
         where id = $1 and status = 'placing'`,
        [Number(room.id), hostReady, guestReady, JSON.stringify(gs)]
      );
      return { ok: true as const, roomId: Number(room.id), sysMsg: null as string | null };
    });

    if (!placeTx.ok) return sendJson({ ok: false, error: placeTx.error }, placeTx.status);
    if (placeTx.sysMsg) {
      await addBsSystemMsg(placeTx.roomId, placeTx.sysMsg);
    }

    const view = await buildDevBattleshipView(placeTx.roomId, uid);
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

  return null;
}
