import { describe, expect, test } from 'bun:test';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import type { ServerWebSocket } from 'bun';
import { signToken } from './auth';
import type { DbAdapter, DbQueryResult } from './db';
import {
  attachRealtimeServer,
  createInitialWsData,
  handleWsIncomingMessage,
  realtimeWebsocketHandler,
  rtBroadcastChatMessage,
  rtBroadcastDmMessage,
  rtGetConnectedUserCount,
  rtNotifyFriendsDirty,
  rtNotifyRoomDirty,
  type WsSocketData,
} from './realtime';

async function createTestDb(): Promise<{ adapter: DbAdapter; close: () => Promise<void> }> {
  const pg = new PGlite();
  await pg.exec(`
    create table players (
      user_id bigint primary key,
      username text not null default '',
      display_name text not null default '',
      syndicate_tag text not null default '',
      is_banned boolean not null default false
    );
    create table mafia_rooms (
      id serial primary key,
      code text unique not null
    );
    create table mafia_room_players (
      room_id integer not null,
      user_id bigint not null
    );
    create table battleship_rooms (
      id serial primary key,
      code text unique not null,
      host_user_id bigint not null,
      guest_user_id bigint
    );
    create table race_rooms (
      id serial primary key,
      code text unique not null,
      participant_ids bigint[] not null default array[]::bigint[]
    );
  `);
  const adapter: DbAdapter = {
    async query<T = Record<string, any>>(text: string, params?: unknown[]): Promise<DbQueryResult<T>> {
      const res = await pg.query<T>(text, params);
      return { rows: res.rows, rowCount: res.affectedRows ?? res.rows.length };
    },
    async exec(sql: string): Promise<void> {
      await pg.exec(sql);
    },
  };
  return {
    adapter,
    close: () => pg.close(),
  };
}

function makeMockSocket() {
  const sent: Array<Record<string, unknown>> = [];
  const subscribed = new Set<string>();
  let closed: { code?: number; reason?: string } | null = null;
  const data: WsSocketData = createInitialWsData();

  const ws = {
    data,
    send(payload: string) {
      sent.push(JSON.parse(payload));
    },
    subscribe(topic: string) {
      subscribed.add(topic);
    },
    unsubscribe(topic: string) {
      subscribed.delete(topic);
    },
    close(code?: number, reason?: string) {
      closed = { code, reason };
    },
  } as unknown as ServerWebSocket<WsSocketData>;

  return {
    ws,
    sent,
    subscribed,
    getClosed: () => closed,
  };
}

describe('WebSocket realtime hub & authorization', () => {
  test('rejects unauthenticated subscribe and invalid auth token without leaking state', async () => {
    const testDb = await createTestDb();
    try {
      const sock1 = makeMockSocket();
      await handleWsIncomingMessage(
        sock1.ws,
        JSON.stringify({ type: 'subscribe', topics: ['chat:global'] }),
        testDb.adapter
      );
      expect(sock1.getClosed()?.code).toBe(4001);
      expect(sock1.subscribed.size).toBe(0);

      const sock2 = makeMockSocket();
      await handleWsIncomingMessage(
        sock2.ws,
        JSON.stringify({ type: 'auth', token: 'invalid.token.here' }),
        testDb.adapter
      );
      expect(sock2.getClosed()?.code).toBe(4001);
      expect(sock2.sent.some((m) => m.type === 'auth_error')).toBe(true);
    } finally {
      await testDb.close();
    }
  });

  test('authenticates first frame, verifies DB membership before room/clan subscription, and publishes events', async () => {
    const testDb = await createTestDb();
    try {
      const uid = 980011;
      const otherUid = 980012;
      const clanTag = 'WSHUB';
      const mafiaCode = 'WSM1';
      const bsCode = 'WSB1';
      const raceCode = 'WSR1';

      await testDb.adapter.query(
        `insert into players (user_id, username, display_name, syndicate_tag)
         values ($1, 'ws_tester_1', 'WsTester1', $3), ($2, 'ws_tester_2', 'WsTester2', '')`,
        [uid, otherUid, clanTag]
      );

      const published: Array<{ topic: string; payload: Record<string, unknown> }> = [];
      attachRealtimeServer({
        publish(topic: string, data: string) {
          published.push({ topic, payload: JSON.parse(data) });
        },
      });

      const sock = makeMockSocket();
      const token = signToken(uid);
      await handleWsIncomingMessage(sock.ws, JSON.stringify({ type: 'auth', token }), testDb.adapter);

      expect(sock.ws.data.authenticated).toBe(true);
      expect(sock.ws.data.userId).toBe(uid);
      expect(sock.subscribed.has(`user:${uid}`)).toBe(true);
      expect(sock.sent[0]?.type).toBe('auth_ok');
      expect(rtGetConnectedUserCount()).toBeGreaterThanOrEqual(1);

      // Rooms user does NOT belong to must be denied
      await handleWsIncomingMessage(
        sock.ws,
        JSON.stringify({
          type: 'subscribe',
          topics: ['chat:global', 'chat:clan', `mafia:${mafiaCode}`, `battleship:${bsCode}`, `race:${raceCode}`, 'rooms:race'],
        }),
        testDb.adapter
      );
      const subAck1 = sock.sent.find((m) => m.type === 'subscribed') as {
        granted: string[];
        denied?: string[];
      };
      expect(subAck1.granted).toContain('chat:global');
      expect(subAck1.granted).toContain('chat:clan');
      expect(subAck1.granted).toContain('rooms:race');
      expect(subAck1.denied).toContain(`mafia:${mafiaCode}`);
      expect(subAck1.denied).toContain(`battleship:${bsCode}`);
      expect(subAck1.denied).toContain(`race:${raceCode}`);
      expect(sock.subscribed.has(`clan:${clanTag}`)).toBe(true);

      // Seat user into Mafia, Battleship, and Race rooms and verify subscriptions succeed
      const mafIns = await testDb.adapter.query<{ id: number }>(
        `insert into mafia_rooms (code) values ($1) returning id`,
        [mafiaCode]
      );
      await testDb.adapter.query(
        `insert into mafia_room_players (room_id, user_id) values ($1, $2)`,
        [Number(mafIns.rows[0].id), uid]
      );
      await testDb.adapter.query(
        `insert into battleship_rooms (code, host_user_id) values ($1, $2)`,
        [bsCode, uid]
      );
      await testDb.adapter.query(
        `insert into race_rooms (code, participant_ids) values ($1, array[$2]::bigint[])`,
        [raceCode, uid]
      );

      await handleWsIncomingMessage(
        sock.ws,
        JSON.stringify({
          type: 'subscribe',
          topics: [`mafia:${mafiaCode}`, `battleship:${bsCode}`, `race:${raceCode}`],
        }),
        testDb.adapter
      );
      expect(sock.subscribed.has(`mafia:${mafiaCode}`)).toBe(true);
      expect(sock.subscribed.has(`battleship:${bsCode}`)).toBe(true);
      expect(sock.subscribed.has(`race:${raceCode}`)).toBe(true);

      // Broadcasters publish expected envelopes
      rtBroadcastChatMessage('global', '', {
        id: 'srv_1',
        userId: String(uid),
        sender: 'WsTester1',
        avatar: '😎',
        text: 'hi all',
        messageFrameId: 'msg_default',
        createdAt: new Date().toISOString(),
      });
      rtBroadcastChatMessage('clan', clanTag, {
        id: 'srv_2',
        userId: String(uid),
        sender: 'WsTester1',
        avatar: '😎',
        text: 'hi clan',
        messageFrameId: 'msg_default',
        createdAt: new Date().toISOString(),
      });
      rtBroadcastDmMessage(uid, otherUid, {
        id: 'dm_1',
        senderId: String(uid),
        recipientId: String(otherUid),
        text: 'dm hello',
        messageFrameId: 'msg_default',
        createdAt: new Date().toISOString(),
        readAt: null,
      });
      rtNotifyFriendsDirty([uid, otherUid]);
      rtNotifyRoomDirty('mafia', mafiaCode, true);

      expect(published.some((p) => p.topic === 'chat:global' && p.payload.type === 'chat_message')).toBe(true);
      expect(published.some((p) => p.topic === `clan:${clanTag}` && p.payload.type === 'chat_message')).toBe(true);
      expect(published.some((p) => p.topic === `user:${otherUid}` && p.payload.type === 'dm_message')).toBe(true);
      expect(published.some((p) => p.topic === `user:${otherUid}` && p.payload.type === 'friends_dirty')).toBe(true);
      expect(published.some((p) => p.topic === `mafia:${mafiaCode}` && p.payload.type === 'room_dirty')).toBe(true);
      expect(published.some((p) => p.topic === 'rooms:mafia' && p.payload.type === 'rooms_dirty')).toBe(true);

      realtimeWebsocketHandler.close?.(sock.ws, 1000, 'test_done');
      attachRealtimeServer(null);
    } finally {
      await testDb.close();
    }
  });

  test('client wsClient uses first-frame auth (never query token) and routes /api/ws for dual-VPS hosts', async () => {
    const [wsClientSrc, transportSrc, viteSrc, indexSrc] = await Promise.all([
      readFile(new URL('../src/utils/wsClient.ts', import.meta.url), 'utf8'),
      readFile(new URL('../src/utils/api/transport.ts', import.meta.url), 'utf8'),
      readFile(new URL('../vite.config.ts', import.meta.url), 'utf8'),
      readFile(new URL('./index.ts', import.meta.url), 'utf8'),
    ]);

    expect(wsClientSrc.includes("sendFrame({ type: 'auth', token: cfg.token })")).toBe(true);
    expect(wsClientSrc.includes('?token=')).toBe(false);
    expect(transportSrc.includes('export function getActiveWsConfig')).toBe(true);
    expect(transportSrc.includes('/api/ws')).toBe(true);
    expect(indexSrc.includes("path === '/api/ws'")).toBe(true);
    expect(viteSrc.includes("name: 'copy-unbundled-src-assets'")).toBe(true);
    expect(viteSrc.includes('fs.rmSync(distDownloads')).toBe(true);
    expect(viteSrc.includes("name: 'story-data'")).toBe(true);
  });
});
