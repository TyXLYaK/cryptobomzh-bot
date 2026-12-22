export interface AdminTrafficSourceRow {
  source: string;
  users: number;
  clickedUsers: number;
  retainedUsers: number;
  avgNetWorth: number;
  lastJoinedAt: string;
}

export interface AdminLiveOpsSummary {
  onlineNow: number;
  dau: number;
  wau: number;
  newToday: number;
  new7d: number;
  retentionD1Pct: number;
  retentionD1Base: number;
  retentionD7Pct: number;
  retentionD7Base: number;
  adsTodayCount: number;
  starsSpentTotal: number;
  payingUsersCount: number;
  seasonProCount: number;
  seasonNumber: number;
}

export interface AdminTrafficSourcesResponse {
  ok: boolean;
  totalUsers: number;
  sources: AdminTrafficSourceRow[];
  liveOps?: AdminLiveOpsSummary;
}

/**
 * Normalizes a campaign/channel slug (`src_adsgram_1`, `?src=...`, `?startapp=...`)
 * into a safe lowercase identifier up to 36 chars (`adsgram_1`, `referral`, etc.).
 */
export function normalizeTrafficSourceTag(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  let trimmed = raw.trim();
  if (!trimmed) return '';

  // Referral codes map cleanly to a unified `referral` bucket if not overridden.
  const upper = trimmed.toUpperCase();
  if (/^(REF[_-]?)?CB-[A-Z0-9]{6}$/.test(upper) || /^CB[A-Z0-9]{6}$/.test(upper)) {
    return 'referral';
  }

  trimmed = trimmed.toLowerCase().replace(/^src[_-]?/, '');
  const clean = trimmed
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^[_-]+|[_-]+$/g, '')
    .slice(0, 36);
  return clean;
}

/** Reads incoming attribution tag from Telegram start_param or URL query (?src=, ?utm_source=, ?startapp=). */
export function extractIncomingTrafficSource(startParam?: string): string {
  const fromStart = normalizeTrafficSourceTag(startParam);
  if (fromStart) return fromStart;

  try {
    if (typeof window !== 'undefined' && window.location?.search) {
      const qs = new URLSearchParams(window.location.search);
      const raw =
        qs.get('src') ||
        qs.get('source') ||
        qs.get('utm_source') ||
        qs.get('startapp') ||
        qs.get('ref') ||
        '';
      return normalizeTrafficSourceTag(raw);
    }
  } catch {
    // Ignore URL parsing errors
  }
  return '';
}

/** Builds a clean shareable campaign link (`https://t.me/<bot>?startapp=src_<slug>`). */
export function buildTrafficCampaignLink(rawSlug: string): { slug: string; url: string } {
  const slug = normalizeTrafficSourceTag(rawSlug) || 'promo';
  const param = slug === 'referral' ? 'src_referral' : `src_${slug}`;
  const botUsername = String(import.meta.env?.VITE_TELEGRAM_BOT_USERNAME || '')
    .trim()
    .replace(/^@+/, '');
  const shortName = String(import.meta.env?.VITE_TELEGRAM_APP_SHORT_NAME || '')
    .trim()
    .replace(/^\/+|\/+$/g, '');

  if (botUsername) {
    const base = shortName
      ? `https://t.me/${encodeURIComponent(botUsername)}/${encodeURIComponent(shortName)}`
      : `https://t.me/${encodeURIComponent(botUsername)}`;
    return {
      slug,
      url: `${base}?startapp=${encodeURIComponent(param)}`,
    };
  }
  try {
    if (typeof window !== 'undefined' && window.location?.origin) {
      return {
        slug,
        url: `${window.location.origin}/?src=${encodeURIComponent(slug)}`,
      };
    }
  } catch {
    // Ignore window access issues
  }
  return {
    slug,
    url: `https://t.me/?startapp=${encodeURIComponent(param)}`,
  };
}
