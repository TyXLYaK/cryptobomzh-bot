import type { GameState } from '../types/game';
import { getStoreChannel } from './ads';

/**
 * Ссылка на страницу игры в RuStore и Google Play.
 * Когда опубликуешь игру в RuStore — просто вставь ссылку ниже
 * (или задай переменную окружения VITE_RUSTORE_APP_URL в GitHub Actions).
 * Пока ссылка пустая, окно оценки НЕ показывается, чтобы не вести на битый адрес.
 */
export const RUSTORE_APP_URL = (
  import.meta.env.VITE_RUSTORE_APP_URL || ''
).trim();

export const GOOGLE_PLAY_APP_URL = (
  import.meta.env.VITE_GOOGLE_PLAY_APP_URL || ''
).trim();

const REVIEW_STORAGE_KEY = 'cryptobomzh_store_review_v1';
const FIRST_SEEN_STORAGE_KEY = 'cryptobomzh_first_seen_at_v1';

const MIN_INSTALL_AGE_MS = 10 * 60 * 1000; // Wait at least 10 minutes after first launch
const LATER_COOLDOWN_MS = 14 * 24 * 60 * 60 * 1000; // 14 full days before asking again after "Later"
const MAX_PROMPT_COUNT = 2; // Never ask more than twice in the app's entire lifetime

interface StoreReviewRecord {
  status: 'none' | 'later' | 'rated' | 'never';
  laterAt?: number;
  shownCount?: number;
}

function readRecord(): StoreReviewRecord {
  try {
    const raw = localStorage.getItem(REVIEW_STORAGE_KEY);
    if (!raw) return { status: 'none', shownCount: 0 };
    const parsed = JSON.parse(raw) as Partial<StoreReviewRecord>;
    if (
      parsed.status === 'rated' ||
      parsed.status === 'never' ||
      parsed.status === 'later' ||
      parsed.status === 'none'
    ) {
      return {
        status: parsed.status,
        laterAt: Number(parsed.laterAt) || 0,
        shownCount: Number(parsed.shownCount) || 0,
      };
    }
  } catch {
    // ignore storage errors
  }
  return { status: 'none', shownCount: 0 };
}

function writeRecord(record: StoreReviewRecord): void {
  try {
    localStorage.setItem(REVIEW_STORAGE_KEY, JSON.stringify(record));
  } catch {
    // ignore storage errors
  }
}

export function ensureFirstSeenTimestamp(nowMs = Date.now()): number {
  try {
    const existing = Number(localStorage.getItem(FIRST_SEEN_STORAGE_KEY) || 0);
    if (Number.isFinite(existing) && existing > 0) return existing;
    localStorage.setItem(FIRST_SEEN_STORAGE_KEY, String(nowMs));
    return nowMs;
  } catch {
    return nowMs;
  }
}

export function getStoreReviewUrl(): string {
  const channel = getStoreChannel();
  if (channel === 'google_play') return GOOGLE_PLAY_APP_URL;
  if (channel === 'rustore') return RUSTORE_APP_URL;
  // On web / Telegram, only expose rating link if explicitly configured
  return RUSTORE_APP_URL || GOOGLE_PLAY_APP_URL;
}

export function getStoreDisplayName(lang: 'ru' | 'en'): string {
  const channel = getStoreChannel();
  if (channel === 'google_play') return 'Google Play';
  if (channel === 'rustore') return 'RuStore';
  if (RUSTORE_APP_URL) return 'RuStore';
  return lang === 'en' ? 'the store' : 'магазине';
}

export function isStoreReviewConfigured(): boolean {
  return Boolean(getStoreReviewUrl());
}

/**
 * Strictly non-intrusive eligibility check.
 * Shows only in a genuine positive moment, never during onboarding, never after "Rated" or "Never",
 * and with a 14-day cooldown (max 2 times lifetime) if the player tapped "Later".
 */
export function shouldShowStoreReviewPrompt(
  state: GameState,
  netWorth: number,
  nowMs = Date.now()
): boolean {
  const url = getStoreReviewUrl();
  if (!url) return false;
  if (!state.tutorialDone) return false;
  if (state.gameOverReason) return false;
  if (state.stress <= 25) return false;

  const firstSeenAt = ensureFirstSeenTimestamp(nowMs);
  if (nowMs - firstSeenAt < MIN_INSTALL_AGE_MS) return false;

  // Happy moment: player has settled into the game and achieved a real milestone
  const hasHappyMilestone =
    state.loginStreak >= 3 ||
    state.stats.tradesCount >= 12 ||
    netWorth >= 2500 ||
    state.housingId !== 'home_box';
  if (!hasHappyMilestone) return false;

  const rec = readRecord();
  if (rec.status === 'rated' || rec.status === 'never') return false;
  if ((rec.shownCount || 0) >= MAX_PROMPT_COUNT) return false;
  if (rec.status === 'later' && rec.laterAt && nowMs - rec.laterAt < LATER_COOLDOWN_MS) {
    return false;
  }

  return true;
}

export function markStoreReviewShown(): void {
  const rec = readRecord();
  writeRecord({
    ...rec,
    shownCount: (rec.shownCount || 0) + 1,
  });
}

export function markStoreReviewRated(): void {
  const rec = readRecord();
  writeRecord({
    ...rec,
    status: 'rated',
    shownCount: Math.max(1, rec.shownCount || 0),
  });
}

export function markStoreReviewLater(nowMs = Date.now()): void {
  const rec = readRecord();
  writeRecord({
    ...rec,
    status: 'later',
    laterAt: nowMs,
    shownCount: Math.max(1, rec.shownCount || 0),
  });
}

export function markStoreReviewNever(): void {
  const rec = readRecord();
  writeRecord({
    ...rec,
    status: 'never',
    shownCount: Math.max(1, rec.shownCount || 0),
  });
}
