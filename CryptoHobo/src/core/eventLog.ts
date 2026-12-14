import type { CommandError, GameCommand } from './commands';

export interface LoggedEvent {
  /** Unique id: later reused as an idempotency key (command_id) on the server. */
  id: string;
  atMs: number;
  type: GameCommand['type'] | 'screen';
  ok: boolean;
  error?: CommandError;
  balanceDelta?: number;
  detail?: string;
}

const LOG_KEY = 'cryptobomzh.eventlog.v1';
const MAX_EVENTS = 300;

let cache: LoggedEvent[] | null = null;
let writeTimer: number | null = null;
const listeners = new Set<() => void>();

function load(): LoggedEvent[] {
  if (cache) return cache;
  try {
    const parsed = JSON.parse(localStorage.getItem(LOG_KEY) || '[]');
    cache = Array.isArray(parsed) ? (parsed as LoggedEvent[]).slice(-MAX_EVENTS) : [];
  } catch {
    cache = [];
  }
  return cache;
}

function scheduleWrite() {
  if (writeTimer !== null) return;
  writeTimer = window.setTimeout(() => {
    writeTimer = null;
    try {
      localStorage.setItem(LOG_KEY, JSON.stringify(load()));
    } catch {
      // Analytics must never break the game
    }
  }, 1000);
}

let seq = 0;

export function logEvent(event: Omit<LoggedEvent, 'id' | 'atMs'>) {
  const list = load();
  list.push({ ...event, id: `${Date.now().toString(36)}-${(seq++).toString(36)}`, atMs: Date.now() });
  if (list.length > MAX_EVENTS) list.splice(0, list.length - MAX_EVENTS);
  scheduleWrite();
  listeners.forEach((fn) => fn());
}

export function getEvents(): readonly LoggedEvent[] {
  return load();
}

export function clearEvents() {
  cache = [];
  try {
    localStorage.removeItem(LOG_KEY);
  } catch {
    // ignore
  }
  listeners.forEach((fn) => fn());
}

export function subscribeEvents(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function summarizeEvents(events: readonly LoggedEvent[]) {
  const byType: Record<string, { total: number; ok: number; failed: number; delta: number }> = {};
  for (const e of events) {
    const row = (byType[e.type] ||= { total: 0, ok: 0, failed: 0, delta: 0 });
    row.total += 1;
    if (e.ok) row.ok += 1;
    else row.failed += 1;
    row.delta += e.balanceDelta ?? 0;
  }
  return byType;
}
