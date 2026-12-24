/**
 * Lightweight, memory-bounded sliding-window rate limiter for the dual-VPS Bun server.
 * Protects mutating endpoints (/api/sync, /api/p2p/*, /api/chat, /api/race/*, /api/auth/*)
 * against request flooding without affecting normal gameplay bursts.
 */

export interface RateLimitRule {
  bucket: string;
  limit: number;
  windowMs: number;
  keyBy: 'user_or_ip' | 'ip';
}

export interface RateLimitDecision {
  allowed: boolean;
  retryAfterSec: number;
  remaining: number;
}

interface CounterEntry {
  count: number;
  resetAt: number;
}

const MAX_STORE_ENTRIES = 12_000;

export class MemoryRateLimiter {
  private readonly store = new Map<string, CounterEntry>();
  private readonly maxEntries: number;
  private lastPruneMs = 0;

  constructor(maxEntries = MAX_STORE_ENTRIES) {
    this.maxEntries = Math.max(4, Math.floor(maxEntries));
  }

  check(key: string, limit: number, windowMs: number, nowMs = Date.now()): RateLimitDecision {
    if (this.store.size > this.maxEntries || nowMs - this.lastPruneMs > 60_000) {
      this.prune(nowMs);
    }
    const existing = this.store.get(key);
    if (!existing || existing.resetAt <= nowMs) {
      this.store.set(key, { count: 1, resetAt: nowMs + windowMs });
      return { allowed: true, retryAfterSec: 0, remaining: Math.max(0, limit - 1) };
    }
    if (existing.count >= limit) {
      const retryAfterSec = Math.max(1, Math.ceil((existing.resetAt - nowMs) / 1000));
      return { allowed: false, retryAfterSec, remaining: 0 };
    }
    existing.count += 1;
    return { allowed: true, retryAfterSec: 0, remaining: Math.max(0, limit - existing.count) };
  }

  prune(nowMs = Date.now()): void {
    this.lastPruneMs = nowMs;
    for (const [k, entry] of this.store) {
      if (entry.resetAt <= nowMs) {
        this.store.delete(k);
      }
    }
    // Hard cap safety: drop oldest inserted keys if still above ceiling under spoofed-IP flood
    if (this.store.size > this.maxEntries) {
      const dropCount = this.store.size - Math.floor(this.maxEntries * 0.75);
      let dropped = 0;
      for (const k of this.store.keys()) {
        this.store.delete(k);
        dropped += 1;
        if (dropped >= dropCount) break;
      }
    }
  }

  get size(): number {
    return this.store.size;
  }
}

export function extractClientIp(req: Request): string {
  const cfIp = req.headers.get('cf-connecting-ip');
  if (cfIp && cfIp.trim()) return cfIp.trim().slice(0, 64);
  const realIp = req.headers.get('x-real-ip');
  if (realIp && realIp.trim()) return realIp.trim().slice(0, 64);
  const fwd = req.headers.get('x-forwarded-for');
  if (fwd && fwd.trim()) return fwd.split(',')[0].trim().slice(0, 64);
  return 'unknown';
}

export function resolveApiRateLimitRule(method: string, path: string): RateLimitRule | null {
  if (method !== 'POST' && method !== 'PUT' && method !== 'DELETE') return null;

  // Never throttle payment/bot webhooks or health probes
  if (
    path === '/api/health' ||
    path === '/api/telegram/webhook' ||
    path === '/api/robokassa/result' ||
    path.startsWith('/api/market/')
  ) {
    return null;
  }

  if (path === '/api/sync') {
    return { bucket: 'sync', limit: 35, windowMs: 60_000, keyBy: 'user_or_ip' };
  }
  if (
    path === '/api/auth/login' ||
    path === '/api/auth/register' ||
    path === '/api/auth/send-code' ||
    path.startsWith('/api/account/links/')
  ) {
    return { bucket: 'auth', limit: 20, windowMs: 60_000, keyBy: 'ip' };
  }
  if (path === '/api/client-error') {
    return { bucket: 'client_error', limit: 8, windowMs: 60_000, keyBy: 'ip' };
  }
  if (path === '/api/chat' || path === '/api/dm') {
    return { bucket: 'chat', limit: 30, windowMs: 60_000, keyBy: 'user_or_ip' };
  }
  if (path.startsWith('/api/transfer/') || path.startsWith('/api/admin/transfer/')) {
    return { bucket: 'transfer', limit: 15, windowMs: 60_000, keyBy: 'user_or_ip' };
  }
  if (path.startsWith('/api/p2p/')) {
    return { bucket: 'p2p', limit: 45, windowMs: 60_000, keyBy: 'user_or_ip' };
  }
  if (path.startsWith('/api/race/')) {
    return { bucket: 'race', limit: 140, windowMs: 60_000, keyBy: 'user_or_ip' };
  }
  if (path === '/api/share/prepare') {
    return { bucket: 'share_prepare', limit: 20, windowMs: 60_000, keyBy: 'user_or_ip' };
  }
  if (path.startsWith('/api/mafia/') || path.startsWith('/api/battleship/')) {
    return { bucket: 'minigame', limit: 80, windowMs: 60_000, keyBy: 'user_or_ip' };
  }
  return { bucket: 'api_write', limit: 120, windowMs: 60_000, keyBy: 'user_or_ip' };
}

export const sharedApiRateLimiter = new MemoryRateLimiter();
