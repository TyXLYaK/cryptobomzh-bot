export const AD_REWARD_CONFIG = {
  maxPerUtcDay: 5,
  cooldownSec: 60,
  rewardStars: 3,
  rewardFocus: 10,
  rewardStress: 10,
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
 * ~2 ₽ per ⭐ rounded to clean ruble amounts (e.g. 50 ⭐ -> 99 ₽, 300 ⭐ -> 599 ₽, 2500 ⭐ -> 4999 ₽, 5000 ⭐ -> 9999 ₽).
 */
export function getSkuRubPrice(stars: number): number {
  const safeStars = Math.max(1, Math.floor(Number(stars) || 0));
  const raw = safeStars * 2;
  if (raw <= 80) return Math.max(49, raw - 1);
  return Math.max(49, Math.round(raw / 10) * 10 - 1);
}

/**
 * Compute official Telegram Stars (XTR) invoice price from in-game ⭐ price.
 * 1 Telegram Star ≈ 2 ₽, matching Robokassa RUB 1:1 (~2 ₽ / ⭐).
 * E.g. +50 ⭐ = 99 ₽ = 50 ⭐ TG; Season Pass 300 ⭐ = 599 ₽ = 300 ⭐ TG; +5000 ⭐ = 9999 ₽ = 5000 ⭐ TG.
 */
export function getSkuTgStarsPrice(stars: number): number {
  const safeStars = Math.max(1, Math.floor(Number(stars) || 0));
  return Math.max(1, safeStars);
}

export function getUtcDateKey(nowMs = Date.now()): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}
