import { getP2PTrustProfile, P2P_RULES } from '../../core/p2pTrust';

export function formatAutoSleepPreset(min: number, en: boolean): string {
  if (min <= 0) return en ? 'Off' : 'Выкл';
  if (min < 60) return en ? `${min}m` : `${min} мин`;
  const h = Math.round(min / 60);
  return en ? `${h}h` : `${h} ч`;
}

export function formatDealCountdown(secLeft: number): string {
  const safe = Math.max(0, Math.floor(secLeft));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function formatTrustBadge(
  ratingPct: number | null,
  ratedDeals: number,
  scamStrikes: number,
  lang: 'ru' | 'en',
  prevSeasonRatingPct?: number | null
): { text: string; cls: string } {
  const profile = getP2PTrustProfile({
    ratingPct,
    ratedDeals,
    scamStrikes,
    dealsToday: 0,
    prevSeasonRatingPct,
  });
  if (profile.tier === 'scammer') {
    return {
      text:
        lang === 'en'
          ? `🚨 Scammer ${ratingPct !== null ? `${ratingPct.toFixed(0)}%` : ''} (${scamStrikes})`
          : `🚨 Кидала ${ratingPct !== null ? `${ratingPct.toFixed(0)}%` : ''} (${scamStrikes})`,
      cls: 'bg-rose-500/15 border-rose-500/45 text-rose-300',
    };
  }
  if (profile.isProbation) {
    return {
      text:
        lang === 'en'
          ? `🌱 Calibration (${ratedDeals}/${P2P_RULES.minDealsForRating})`
          : `🌱 Калибровка (${ratedDeals}/${P2P_RULES.minDealsForRating})`,
      cls: 'bg-slate-800/80 border-slate-700 text-slate-300',
    };
  }
  if (profile.tier === 'elite') {
    return {
      text: `👑 ${ratingPct?.toFixed(1)}% (${ratedDeals})`,
      cls: 'bg-emerald-500/15 border-emerald-400/45 text-emerald-300',
    };
  }
  if (profile.tier === 'trusted') {
    return {
      text: `🛡️ ${ratingPct?.toFixed(1)}% (${ratedDeals})`,
      cls: 'bg-sky-500/15 border-sky-400/45 text-sky-300',
    };
  }
  if (profile.tier === 'shaky') {
    return {
      text: `⚠️ ${ratingPct?.toFixed(1)}% (${ratedDeals})`,
      cls: 'bg-amber-500/15 border-amber-400/45 text-amber-300',
    };
  }
  return {
    text: `⚖️ ${ratingPct?.toFixed(1)}% (${ratedDeals})`,
    cls: 'bg-slate-800/80 border-slate-600 text-slate-200',
  };
}
