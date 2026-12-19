import type { Server, ServerWebSocket, WebSocketHandler } from 'bun';
import { randomBytes } from 'node:crypto';
import { verifyToken } from './auth';
import { db, type DbAdapter } from './db';

export interface WsSocketData {
  connId: string;
  userId: number | null;
  authenticated: boolean;
  topics: Set<string>;
  activeClanTopic: string | null;
  authTimer: ReturnType<typeof setTimeout> | null;
  connectedAt: number;
}

export interface WsServerLike {
  publish(topic: string, data: string): unknown;
}

export interface RealtimeChatPayload {
  id: string;
  userId: string;
  sender: string;
  avatar: string;
  role?: string;
  tag?: string;
  text: string;
  messageFrameId: string;
  nameStyleId?: string;
  createdAt: string;
  isOnline?: boolean;
}

export interface RealtimeDmPayload {
  id: string;
  senderId: string;
  recipientId: string;
  text: string;
  messageFrameId: string;
  createdAt: string;
  readAt: string | null;
}

export type RealtimeGameKind = 'mafia' | 'battleship' | 'race';

const AUTH_TIMEOUT_MS = 5_000;
const MAX_WS_MSG_BYTES = 4_096;
const MAX_WS_TOPICS = 20;
const MAX_WS_PER_USER = 6;
const ROOM_TOPIC_RE = /^(mafia|battleship|race):([A-Z0-9]{4,8})$/;

let activeServer: WsServerLike | null = null;
const userSockets = new Map<number, Set<ServerWebSocket<WsSocketData>>>();

export function attachRealtimeServer(server: WsServerLike | null): void {
  activeServer = server;
  if (!server) {
    for (const set of userSockets.values()) {
      for (const ws of set) {
        if (ws.data?.authTimer) {
          clearTimeout(ws.data.authTimer);
          ws.data.authTimer = null;
        }
      }
    }
    userSockets.clear();
  }
}

export function createInitialWsData(): WsSocketData {
  return {
    connId: randomBytes(8).toString('hex'),
    userId: null,
    authenticated: false,
    topics: new Set<string>(),
    activeClanTopic: null,
    authTimer: null,
    connectedAt: Date.now(),
  };
}

export function upgradeWsConnection(
  req: Request,
  server: Server<WsSocketData>
): Response | undefined {
  const upgraded = server.upgrade(req, { data: createInitialWsData() });
  if (upgraded) return undefined;
  return new Response('WebSocket upgrade failed', { status: 400 });
}

function safeSend(ws: ServerWebSocket<WsSocketData>, payload: unknown): void {
  try {
    ws.send(JSON.stringify(payload));
  } catch {
    // ignore broken pipe on send
  }
}

function subscribeSocketTopic(ws: ServerWebSocket<WsSocketData>, internalTopic: string): boolean {
  if (ws.data.topics.has(internalTopic)) return true;
  if (ws.data.topics.size >= MAX_WS_TOPICS) return false;
  ws.data.topics.add(internalTopic);
  try {
    ws.subscribe(internalTopic);
  } catch {
    ws.data.topics.delete(internalTopic);
    return false;
  }
  return true;
}

function unsubscribeSocketTopic(ws: ServerWebSocket<WsSocketData>, internalTopic: string): void {
  if (!ws.data.topics.delete(internalTopic)) return;
  try {
    ws.unsubscribe(internalTopic);
  } catch {
    // ignore close race
  }
}

async function authorizeAndResolveTopic(
  uid: number,
  rawTopic: string,
  dbAdapter: DbAdapter = db
): Promise<{ ok: true; internalTopic: string; replaceClan?: boolean } | { ok: false }> {
  const topic = rawTopic.trim();
  if (!topic || topic.length > 48) return { ok: false };

  if (topic === 'chat:global') {
    return { ok: true, internalTopic: 'chat:global' };
  }

  if (topic === 'dm' || topic === 'friends') {
    return { ok: true, internalTopic: `user:${uid}` };
  }

  if (topic === 'rooms:mafia' || topic === 'rooms:battleship' || topic === 'rooms:race') {
    return { ok: true, internalTopic: topic };
  }

  if (topic === 'chat:clan') {
    const res = await dbAdapter.query<{ syndicate_tag: string | null }>(
      `select syndicate_tag from players where user_id = $1`,
      [uid]
    );
    const clanTag = String(res.rows[0]?.syndicate_tag || '')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, '')
      .slice(0, 8);
    if (!clanTag) return { ok: false };
    return { ok: true, internalTopic: `clan:${clanTag}`, replaceClan: true };
  }

  const roomMatch = ROOM_TOPIC_RE.exec(topic);
  if (roomMatch) {
    const game = roomMatch[1] as RealtimeGameKind;
    const code = roomMatch[2];
    if (game === 'mafia') {
      const r = await dbAdapter.query<{ id: number }>(
        `select r.id from mafia_rooms r
         join mafia_room_players p on p.room_id = r.id and p.user_id = $2
         where r.code = $1
         limit 1`,
        [code, uid]
      );
      if (r.rows.length === 0) return { ok: false };
      return { ok: true, internalTopic: `mafia:${code}` };
    }
    if (game === 'battleship') {
      const r = await dbAdapter.query<{ id: number }>(
        `select id from battleship_rooms
         where code = $1 and (host_user_id = $2 or guest_user_id = $2)
         limit 1`,
        [code, uid]
      );
      if (r.rows.length === 0) return { ok: false };
      return { ok: true, internalTopic: `battleship:${code}` };
    }
    if (game === 'race') {
      const r = await dbAdapter.query<{ id: number }>(
        `select id from race_rooms
         where code = $1 and participant_ids @> array[$2]::bigint[]
         limit 1`,
        [code, uid]
      );
      if (r.rows.length === 0) return { ok: false };
      return { ok: true, internalTopic: `race:${code}` };
    }
  }

  return { ok: false };
}

function registerUserSocket(uid: number, ws: ServerWebSocket<WsSocketData>): void {
  let set = userSockets.get(uid);
  if (!set) {
    set = new Set<ServerWebSocket<WsSocketData>>();
    userSockets.set(uid, set);
  }
  while (set.size >= MAX_WS_PER_USER) {
    const oldest = set.values().next().value;
    if (!oldest) break;
    set.delete(oldest);
    try {
      oldest.close(4008, 'connection_limit');
    } catch {
      // ignore close errors
    }
  }
  set.add(ws);
}

function unregisterUserSocket(ws: ServerWebSocket<WsSocketData>): void {
  if (ws.data?.authTimer) {
    clearTimeout(ws.data.authTimer);
    ws.data.authTimer = null;
  }
  const uid = ws.data?.userId;
  if (!uid) return;
  const set = userSockets.get(uid);
  if (!set) return;
  set.delete(ws);
  if (set.size === 0) {
    userSockets.delete(uid);
  }
}

export async function handleWsIncomingMessage(
  ws: ServerWebSocket<WsSocketData>,
  raw: string | Buffer | ArrayBuffer,
  dbAdapter: DbAdapter = db
): Promise<void> {
  const text =
    typeof raw === 'string'
      ? raw
      : raw instanceof ArrayBuffer
        ? new TextDecoder().decode(raw)
        : raw.toString('utf8');

  if (!text || Buffer.byteLength(text, 'utf8') > MAX_WS_MSG_BYTES) {
    ws.close(1009, 'message_too_large');
    return;
  }

  let msg: Record<string, unknown>;
  try {
    const parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return;
    msg = parsed as Record<string, unknown>;
  } catch {
    return;
  }

  const type = typeof msg.type === 'string' ? msg.type : '';

  if (type === 'ping') {
    safeSend(ws, { type: 'pong', ts: Date.now() });
    return;
  }

  if (type === 'auth') {
    if (ws.data.authenticated) {
      safeSend(ws, { type: 'auth_ok', userId: String(ws.data.userId) });
      return;
    }
    const token = typeof msg.token === 'string' ? msg.token.trim() : '';
    const uid = token ? verifyToken(token) : null;
    if (!uid) {
      safeSend(ws, { type: 'auth_error', error: 'unauthorized' });
      ws.close(4001, 'unauthorized');
      return;
    }

    const playerRes = await dbAdapter.query<{ is_banned: boolean }>(
      `select is_banned from players where user_id = $1`,
      [uid]
    );
    if (playerRes.rows[0]?.is_banned) {
      safeSend(ws, { type: 'auth_error', error: 'account_banned' });
      ws.close(4003, 'account_banned');
      return;
    }

    if (ws.data.authTimer) {
      clearTimeout(ws.data.authTimer);
      ws.data.authTimer = null;
    }
    ws.data.userId = uid;
    ws.data.authenticated = true;
    registerUserSocket(uid, ws);
    subscribeSocketTopic(ws, `user:${uid}`);
    safeSend(ws, { type: 'auth_ok', userId: String(uid) });
    return;
  }

  if (!ws.data.authenticated || !ws.data.userId) {
    safeSend(ws, { type: 'auth_error', error: 'not_authenticated' });
    ws.close(4001, 'not_authenticated');
    return;
  }

  const uid = ws.data.userId;

  if (type === 'subscribe') {
    const rawTopics = Array.isArray(msg.topics) ? msg.topics : [];
    const requested = rawTopics
      .filter((t): t is string => typeof t === 'string')
      .slice(0, 16);
    const granted: string[] = [];
    const denied: string[] = [];

    for (const reqTopic of requested) {
      const verdict = await authorizeAndResolveTopic(uid, reqTopic, dbAdapter);
      if (!verdict.ok) {
        denied.push(reqTopic);
        continue;
      }
      if (verdict.replaceClan && ws.data.activeClanTopic && ws.data.activeClanTopic !== verdict.internalTopic) {
        unsubscribeSocketTopic(ws, ws.data.activeClanTopic);
        ws.data.activeClanTopic = null;
      }
      if (subscribeSocketTopic(ws, verdict.internalTopic)) {
        if (verdict.replaceClan) {
          ws.data.activeClanTopic = verdict.internalTopic;
        }
        granted.push(reqTopic);
      } else {
        denied.push(reqTopic);
      }
    }

    safeSend(ws, { type: 'subscribed', granted, ...(denied.length > 0 ? { denied } : {}) });
    return;
  }

  if (type === 'unsubscribe') {
    const rawTopics = Array.isArray(msg.topics) ? msg.topics : [];
    const targets = rawTopics.filter((t): t is string => typeof t === 'string').slice(0, 16);
    for (const rawTopic of targets) {
      const t = rawTopic.trim();
      if (t === 'chat:clan') {
        if (ws.data.activeClanTopic) {
          unsubscribeSocketTopic(ws, ws.data.activeClanTopic);
          ws.data.activeClanTopic = null;
        }
      } else if (t === 'dm' || t === 'friends') {
        // Keep user personal channel active while socket is authenticated
      } else if (t === 'chat:global' || t.startsWith('rooms:') || ROOM_TOPIC_RE.test(t)) {
        unsubscribeSocketTopic(ws, t);
      }
    }
  }
}

export const realtimeWebsocketHandler: WebSocketHandler<WsSocketData> = {
  open(ws) {
    if (!ws.data) {
      ws.data = createInitialWsData();
    }
    ws.data.authTimer = setTimeout(() => {
      if (!ws.data?.authenticated) {
        try {
          ws.close(4001, 'auth_timeout');
        } catch {
          // ignore close errors
        }
      }
    }, AUTH_TIMEOUT_MS);
    if (typeof ws.data.authTimer.unref === 'function') {
      ws.data.authTimer.unref();
    }
  },
  message(ws, message) {
    void handleWsIncomingMessage(ws, message).catch(() => {
      // ignore malformed frame errors
    });
  },
  close(ws) {
    unregisterUserSocket(ws);
  },
};

function publishToTopic(topic: string, payload: unknown): void {
  if (!activeServer) return;
  try {
    activeServer.publish(topic, JSON.stringify(payload));
  } catch {
    // ignore closed server errors
  }
}

export function rtBroadcastChatMessage(
  channel: 'global' | 'clan',
  clanTag: string,
  message: RealtimeChatPayload
): void {
  if (!activeServer) return;
  if (channel === 'global') {
    publishToTopic('chat:global', {
      type: 'chat_message',
      channel: 'global',
      message,
    });
    return;
  }
  const cleanTag = clanTag.trim().toUpperCase().slice(0, 8);
  if (!cleanTag) return;
  publishToTopic(`clan:${cleanTag}`, {
    type: 'chat_message',
    channel: 'clan',
    clanTag: cleanTag,
    message,
  });
}

export function rtBroadcastDmMessage(
  senderId: number,
  recipientId: number,
  message: RealtimeDmPayload
): void {
  if (!activeServer) return;
  const serialized = JSON.stringify({
    type: 'dm_message',
    message,
  });
  try {
    activeServer.publish(`user:${senderId}`, serialized);
    if (recipientId !== senderId) {
      activeServer.publish(`user:${recipientId}`, serialized);
    }
  } catch {
    // ignore publish errors
  }
}

export function rtNotifyFriendsDirty(userIds: number[]): void {
  if (!activeServer || userIds.length === 0) return;
  const serialized = JSON.stringify({
    type: 'friends_dirty',
    ts: Date.now(),
  });
  const uniqueIds = Array.from(new Set(userIds.filter((id) => Number.isSafeInteger(id) && id > 0)));
  for (const uid of uniqueIds) {
    try {
      activeServer.publish(`user:${uid}`, serialized);
    } catch {
      // ignore publish errors
    }
  }
}

export function rtNotifyRoomDirty(
  game: RealtimeGameKind,
  code: string,
  lobbyChanged = false
): void {
  if (!activeServer) return;
  const cleanCode = code.trim().toUpperCase();
  if (cleanCode) {
    publishToTopic(`${game}:${cleanCode}`, {
      type: 'room_dirty',
      game,
      code: cleanCode,
      ts: Date.now(),
    });
  }
  if (lobbyChanged) {
    publishToTopic(`rooms:${game}`, {
      type: 'rooms_dirty',
      game,
      ts: Date.now(),
    });
  }
}

export function rtGetConnectedUserCount(): number {
  return userSockets.size;
}
