export const AD_REWARD_CONFIG = {
  maxPerUtcDay: 5,
  cooldownSec: 60,
  rewardStars: 5,
  rewardFocus: 10,
} as const;

export const PROMO_CODE_PATTERN = /^[A-Z0-9_-]{3,24}$/;

export function normalizePromoCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().toUpperCase().replace(/\s+/g, '');
}

export function isValidPromoCode(code: string): boolean {
  return PROMO_CODE_PATTERN.test(code);
}

/**
 * Compute official RUB price for RuStore / Web checkout from server star price.
 * ~4 ₽ per ⭐ rounded to clean ruble amounts (e.g. 50 ⭐ -> 199 ₽, 100 ⭐ -> 399 ₽, 2500 ⭐ -> 9999 ₽).
 */
export function getSkuRubPrice(stars: number): number {
  const safeStars = Math.max(1, Math.floor(Number(stars) || 0));
  const raw = safeStars * 4;
  if (raw <= 160) return Math.max(99, raw - 1);
  return Math.max(99, Math.round(raw / 10) * 10 - 1);
}

export function getUtcDateKey(nowMs = Date.now()): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}
