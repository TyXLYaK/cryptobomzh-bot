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
 * ~1.95 ₽ per ⭐ rounded to clean ruble amounts (e.g. 50 ⭐ -> 99 ₽, 100 ⭐ -> 199 ₽).
 */
export function getSkuRubPrice(stars: number): number {
  const safeStars = Math.max(1, Math.floor(Number(stars) || 0));
  const raw = safeStars * 2;
  if (raw <= 80) return Math.max(49, raw - 1);
  return Math.max(49, Math.round(raw / 10) * 10 - 1);
}

export function getUtcDateKey(nowMs = Date.now()): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}
