import { getActiveWsConfig, type ServerRegion } from './api/transport';

export type WsRealtimeGame = 'mafia' | 'battleship' | 'race';

export interface WsChatPayload {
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

export interface WsDmPayload {
  id: string;
  senderId: string;
  recipientId: string;
  text: string;
  messageFrameId: string;
  createdAt: string;
  readAt: string | null;
}

export type WsServerEvent =
  | {
      type: 'chat_message';
      channel: 'global' | 'clan';
      clanTag?: string;
      message: WsChatPayload;
    }
  | {
      type: 'dm_message';
      message: WsDmPayload;
    }
  | {
      type: 'friends_dirty';
      ts: number;
    }
  | {
      type: 'room_dirty';
      game: WsRealtimeGame;
      code: string;
      ts: number;
    }
  | {
      type: 'rooms_dirty';
      game: WsRealtimeGame;
      ts: number;
    };

type WsEventListener = (event: WsServerEvent) => void;
type WsStatusListener = (connected: boolean) => void;

const topicCounts = new Map<string, number>();
const eventListeners = new Set<WsEventListener>();
const statusListeners = new Set<WsStatusListener>();

let ws: WebSocket | null = null;
let connected = false;
let desiredActive = false;
let currentUrl = '';
let currentToken = '';
let currentRegion: ServerRegion | null = null;
let reconnectAttempt = 0;
let reconnectTimer: number | null = null;
let pingTimer: number | null = null;
let authRejected = false;
let lifecycleListenersBound = false;

function notifyStatus(next: boolean): void {
  if (connected === next) return;
  connected = next;
  for (const listener of statusListeners) {
    try {
      listener(next);
    } catch {
      // ignore listener errors
    }
  }
}

function emitEvent(event: WsServerEvent): void {
  for (const listener of eventListeners) {
    try {
      listener(event);
    } catch {
      // ignore listener errors
    }
  }
}

function clearTimers(): void {
  if (reconnectTimer !== null) {
    window.clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  if (pingTimer !== null) {
    window.clearInterval(pingTimer);
    pingTimer = null;
  }
}

function sendFrame(payload: unknown): boolean {
  if (!ws || ws.readyState !== WebSocket.OPEN) return false;
  try {
    ws.send(JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

function disconnectInternal(): void {
  clearTimers();
  const prev = ws;
  ws = null;
  currentUrl = '';
  currentToken = '';
  notifyStatus(false);
  if (prev) {
    try {
      prev.onopen = null;
      prev.onmessage = null;
      prev.onerror = null;
      prev.onclose = null;
      if (prev.readyState === WebSocket.OPEN || prev.readyState === WebSocket.CONNECTING) {
        prev.close(1000, 'client_disconnect');
      }
    } catch {
      // ignore close errors
    }
  }
}

function scheduleReconnect(): void {
  if (typeof window === 'undefined' || !desiredActive || authRejected) return;
  if (reconnectTimer !== null) return;
  const delay = Math.min(15_000, Math.round(1500 * Math.pow(1.65, Math.min(reconnectAttempt, 6))));
  reconnectAttempt += 1;
  reconnectTimer = window.setTimeout(() => {
    reconnectTimer = null;
    if (desiredActive && !authRejected) {
      ensureConnected();
    }
  }, delay);
}

function bindLifecycleListeners(): void {
  if (lifecycleListenersBound || typeof window === 'undefined') return;
  lifecycleListenersBound = true;
  const wakeUp = () => {
    if (!desiredActive || authRejected) return;
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    if (!ws || (ws.readyState !== WebSocket.OPEN && ws.readyState !== WebSocket.CONNECTING)) {
      reconnectAttempt = 0;
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      ensureConnected();
    }
  };
  window.addEventListener('online', wakeUp);
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', wakeUp);
  }
}

function ensureConnected(): void {
  if (typeof window === 'undefined' || typeof WebSocket === 'undefined') return;
  if (!desiredActive || authRejected) return;

  const cfg = getActiveWsConfig();
  if (!cfg) {
    disconnectInternal();
    return;
  }

  if (
    ws &&
    currentUrl === cfg.url &&
    currentToken === cfg.token &&
    currentRegion === cfg.region &&
    (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)
  ) {
    return;
  }

  disconnectInternal();
  bindLifecycleListeners();

  currentUrl = cfg.url;
  currentToken = cfg.token;
  currentRegion = cfg.region;

  let sock: WebSocket;
  try {
    sock = new WebSocket(cfg.url);
  } catch {
    scheduleReconnect();
    return;
  }
  ws = sock;

  sock.onopen = () => {
    if (ws !== sock) return;
    sendFrame({ type: 'auth', token: cfg.token });
  };

  sock.onmessage = (evt) => {
    if (ws !== sock || typeof evt.data !== 'string') return;
    let data: Record<string, unknown>;
    try {
      const parsed = JSON.parse(evt.data);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return;
      data = parsed as Record<string, unknown>;
    } catch {
      return;
    }

    const type = typeof data.type === 'string' ? data.type : '';
    if (type === 'auth_ok') {
      reconnectAttempt = 0;
      notifyStatus(true);
      const topics = Array.from(topicCounts.keys());
      if (topics.length > 0) {
        sendFrame({ type: 'subscribe', topics });
      }
      if (pingTimer !== null) window.clearInterval(pingTimer);
      pingTimer = window.setInterval(() => {
        sendFrame({ type: 'ping' });
      }, 25_000);
      return;
    }

    if (type === 'auth_error') {
      authRejected = true;
      disconnectInternal();
      return;
    }

    if (
      type === 'chat_message' ||
      type === 'dm_message' ||
      type === 'friends_dirty' ||
      type === 'room_dirty' ||
      type === 'rooms_dirty'
    ) {
      emitEvent(data as unknown as WsServerEvent);
    }
  };

  sock.onerror = () => {
    // onclose handles reconnect cleanly
  };

  sock.onclose = (evt) => {
    if (ws !== sock) return;
    clearTimers();
    ws = null;
    notifyStatus(false);
    if (evt.code === 4001 || evt.code === 4003) {
      authRejected = true;
      return;
    }
    if (desiredActive) {
      scheduleReconnect();
    }
  };
}

export function syncWsSession(active: boolean, region: ServerRegion): void {
  desiredActive = active;
  if (currentRegion !== region) {
    authRejected = false;
  }
  if (!active) {
    authRejected = false;
    reconnectAttempt = 0;
    disconnectInternal();
    currentRegion = region;
    return;
  }
  const cfg = getActiveWsConfig();
  if (!cfg) {
    disconnectInternal();
    currentRegion = region;
    return;
  }
  if (cfg.token !== currentToken || cfg.region !== currentRegion || cfg.url !== currentUrl) {
    authRejected = false;
    reconnectAttempt = 0;
  }
  ensureConnected();
}

export function acquireWsTopics(topics: string[]): () => void {
  const unique = Array.from(new Set(topics.map((t) => t.trim()).filter(Boolean)));
  if (unique.length === 0) return () => {};

  const toSubscribe: string[] = [];
  for (const topic of unique) {
    const prev = topicCounts.get(topic) ?? 0;
    topicCounts.set(topic, prev + 1);
    if (prev === 0) {
      toSubscribe.push(topic);
    }
  }
  if (connected && toSubscribe.length > 0) {
    sendFrame({ type: 'subscribe', topics: toSubscribe });
  }

  let released = false;
  return () => {
    if (released) return;
    released = true;
    const toUnsubscribe: string[] = [];
    for (const topic of unique) {
      const prev = topicCounts.get(topic) ?? 0;
      if (prev <= 1) {
        topicCounts.delete(topic);
        toUnsubscribe.push(topic);
      } else {
        topicCounts.set(topic, prev - 1);
      }
    }
    if (connected && toUnsubscribe.length > 0) {
      sendFrame({ type: 'unsubscribe', topics: toUnsubscribe });
    }
  };
}

export function refreshWsTopic(topic: string): void {
  const clean = topic.trim();
  if (!clean || !connected) return;
  if ((topicCounts.get(clean) ?? 0) > 0) {
    sendFrame({ type: 'subscribe', topics: [clean] });
  }
}

export function isWsConnected(): boolean {
  return connected;
}

export function onWsStatusChange(listener: WsStatusListener): () => void {
  statusListeners.add(listener);
  return () => {
    statusListeners.delete(listener);
  };
}

export function onWsEvent(listener: WsEventListener): () => void {
  eventListeners.add(listener);
  return () => {
    eventListeners.delete(listener);
  };
}
