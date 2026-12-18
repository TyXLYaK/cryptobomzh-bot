import { useCallback, useSyncExternalStore } from 'react';

type Listener = () => void;

interface BucketChannel {
  intervalMs: number;
  bucketId: number;
  snapshotMs: number;
  listeners: Set<Listener>;
  fallbackTimer: number | null;
}

let latestClockMs = Date.now();
let lastExternalSyncAt = 0;

const channels = new Map<number, BucketChannel>();

let latestNewsSecLeft = 35;
const newsListeners = new Set<Listener>();

let latestDaySecLeft = 300;
const dayListeners = new Set<Listener>();

export interface PassiveRegenTimersSnapshot {
  focusRegenSecLeft: number;
  stressReliefSecLeft: number;
  futuresDrainSecLeft: number;
}

let latestPassiveTimers: PassiveRegenTimersSnapshot = {
  focusRegenSecLeft: 0,
  stressReliefSecLeft: 0,
  futuresDrainSecLeft: 0,
};
const passiveTimerListeners = new Set<Listener>();

function normalizeInterval(intervalMs: number): number {
  return Math.max(250, Math.floor(intervalMs));
}

function getBucketId(nowMs: number, intervalMs: number): number {
  return Math.floor(nowMs / intervalMs);
}

function getOrCreateChannel(intervalMs: number): BucketChannel {
  const step = normalizeInterval(intervalMs);
  let ch = channels.get(step);
  if (!ch) {
    const now = latestClockMs || Date.now();
    ch = {
      intervalMs: step,
      bucketId: getBucketId(now, step),
      snapshotMs: now,
      listeners: new Set(),
      fallbackTimer: null,
    };
    channels.set(step, ch);
  }
  return ch;
}

function notifyChannelIfBucketChanged(ch: BucketChannel, nowMs: number) {
  const nextBucket = getBucketId(nowMs, ch.intervalMs);
  if (nextBucket === ch.bucketId && ch.snapshotMs > 0) return;
  ch.bucketId = nextBucket;
  ch.snapshotMs = nowMs;
  for (const listener of ch.listeners) {
    listener();
  }
}

/** Called once per second by useSimulationLoop to drive all clock subscribers without extra intervals or root re-renders. */
export function syncClockMs(
  nowMs: number,
  newsSecLeft?: number,
  daySecLeft?: number,
  passiveTimers?: PassiveRegenTimersSnapshot
): void {
  latestClockMs = nowMs;
  lastExternalSyncAt = nowMs;

  for (const ch of channels.values()) {
    if (ch.listeners.size > 0) {
      notifyChannelIfBucketChanged(ch, nowMs);
    }
  }

  if (typeof newsSecLeft === 'number' && newsSecLeft !== latestNewsSecLeft) {
    latestNewsSecLeft = newsSecLeft;
    for (const listener of newsListeners) {
      listener();
    }
  }

  if (typeof daySecLeft === 'number' && daySecLeft !== latestDaySecLeft) {
    latestDaySecLeft = daySecLeft;
    for (const listener of dayListeners) {
      listener();
    }
  }

  if (
    passiveTimers &&
    (passiveTimers.focusRegenSecLeft !== latestPassiveTimers.focusRegenSecLeft ||
      passiveTimers.stressReliefSecLeft !== latestPassiveTimers.stressReliefSecLeft ||
      passiveTimers.futuresDrainSecLeft !== latestPassiveTimers.futuresDrainSecLeft)
  ) {
    latestPassiveTimers = {
      focusRegenSecLeft: passiveTimers.focusRegenSecLeft,
      stressReliefSecLeft: passiveTimers.stressReliefSecLeft,
      futuresDrainSecLeft: passiveTimers.futuresDrainSecLeft,
    };
    for (const listener of passiveTimerListeners) {
      listener();
    }
  }
}

export function getClockMs(): number {
  return latestClockMs || Date.now();
}

export function getNewsSecLeftSnapshot(): number {
  return latestNewsSecLeft;
}

/**
 * Subscribes only this component to a shared coarse/fine clock bucket.
 * Pass `enabled = false` or larger `intervalMs` (e.g. 15_000 / 60_000) to avoid 1s re-renders.
 */
export function useClockMs(intervalMs = 1000, enabled = true): number {
  const step = normalizeInterval(intervalMs);

  const subscribe = useCallback(
    (listener: Listener) => {
      if (!enabled || typeof window === 'undefined') {
        return () => {};
      }
      const ch = getOrCreateChannel(step);
      const now = Math.max(latestClockMs, Date.now());
      ch.bucketId = getBucketId(now, ch.intervalMs);
      ch.snapshotMs = now;
      ch.listeners.add(listener);

      // Lightweight fallback if this hook is used without an active simulation loop
      if (ch.fallbackTimer === null) {
        ch.fallbackTimer = window.setInterval(() => {
          const curNow = Date.now();
          if (curNow - lastExternalSyncAt < Math.max(2500, ch.intervalMs + 500)) {
            return;
          }
          latestClockMs = curNow;
          notifyChannelIfBucketChanged(ch, curNow);
        }, Math.min(Math.max(1000, ch.intervalMs), 15_000));
      }

      return () => {
        ch.listeners.delete(listener);
        if (ch.listeners.size === 0 && ch.fallbackTimer !== null) {
          window.clearInterval(ch.fallbackTimer);
          ch.fallbackTimer = null;
        }
      };
    },
    [step, enabled]
  );

  const getSnapshot = useCallback(() => {
    if (!enabled) return latestClockMs || Date.now();
    const ch = channels.get(step);
    return ch ? ch.snapshotMs : latestClockMs || Date.now();
  }, [step, enabled]);

  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

/** Subscribes a tiny badge/element to 1s news countdown without re-rendering MarketPanel. */
export function useNewsSecLeft(propFallback?: number): number {
  const subscribe = useCallback((listener: Listener) => {
    newsListeners.add(listener);
    return () => {
      newsListeners.delete(listener);
    };
  }, []);

  const getSnapshot = useCallback(
    () => (lastExternalSyncAt > 0 ? latestNewsSecLeft : (propFallback ?? latestNewsSecLeft)),
    [propFallback]
  );

  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

/** Subscribes a tiny day-timer span in HeaderBar to 1s day countdown without re-rendering HeaderBar or App. */
export function useDaySecLeft(propFallback?: number): number {
  const subscribe = useCallback((listener: Listener) => {
    dayListeners.add(listener);
    return () => {
      dayListeners.delete(listener);
    };
  }, []);

  const getSnapshot = useCallback(
    () => (lastExternalSyncAt > 0 ? latestDaySecLeft : (propFallback ?? latestDaySecLeft)),
    [propFallback]
  );

  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

/** Subscribes tiny vital countdown labels in HeaderBar without forcing HeaderBar or App to re-render every second. */
export function usePassiveRegenTimers(): PassiveRegenTimersSnapshot {
  const subscribe = useCallback((listener: Listener) => {
    passiveTimerListeners.add(listener);
    return () => {
      passiveTimerListeners.delete(listener);
    };
  }, []);

  const getSnapshot = useCallback(() => latestPassiveTimers, []);
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
