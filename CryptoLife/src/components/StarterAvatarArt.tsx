import React, { useId } from 'react';

export const STARTER_AVATAR_KEYS = new Set([
  '🥷',
  '🐸',
  '🦊',
  '🤖',
  '👑',
  '🤡',
  '🐋',
  '👻',
  '🦥',
  '😎',
]);

/**
 * Stylized vector character portraits for all 10 free starter avatars.
 * Keeps underlying saved avatar keys ('🥷', '🐸', etc.) 100% backwards-compatible
 * while upgrading Header, Chat, Leaderboard, Profile, Clans, and Modals to a cohesive art style.
 */
export const StarterAvatarArt: React.FC<{ avatar: string; className?: string }> = ({
  avatar,
  className = 'w-full h-full',
}) => {
  const uid = useId().replace(/:/g, '');

  switch (avatar) {
    case '🥷':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={`${uid}-bg`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#1e293b" />
              <stop offset="100%" stopColor="#090d16" />
            </linearGradient>
          </defs>
          <rect width="64" height="64" fill={`url(#${uid}-bg)`} />
          <circle cx="32" cy="22" r="24" fill="#10b981" opacity="0.12" />
          {/* Shoulders */}
          <path d="M12 64c2-11 10-16 20-16s18 5 20 16H12Z" fill="#0f172a" stroke="#334155" strokeWidth="1.8" />
          {/* Ninja hood */}
          <circle cx="32" cy="31" r="17" fill="#111827" stroke="#475569" strokeWidth="1.8" />
          {/* Headband */}
          <path d="M15 24h34v5H15v-5Z" fill="#059669" />
          <rect x="25" y="24.5" width="14" height="4" rx="1.5" fill="#a7f3d0" />
          {/* Eye slit */}
          <rect x="19" y="29" width="26" height="9" rx="4.5" fill="#fde68a" />
          {/* Sharp glowing eyes */}
          <path d="M23 33.5l5 1.2-5 1.2v-2.4Z" fill="#0f172a" />
          <path d="M41 33.5l-5 1.2 5 1.2v-2.4Z" fill="#0f172a" />
          <circle cx="25.5" cy="34.5" r="1.2" fill="#10b981" />
          <circle cx="38.5" cy="34.5" r="1.2" fill="#10b981" />
        </svg>
      );

    case '🐸':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={`${uid}-bg`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#065f46" />
              <stop offset="100%" stopColor="#052e16" />
            </linearGradient>
          </defs>
          <rect width="64" height="64" fill={`url(#${uid}-bg)`} />
          <path d="M12 64c3-10 10-14 20-14s17 4 20 14H12Z" fill="#1e293b" />
          {/* Frog head */}
          <ellipse cx="32" cy="38" rx="20" ry="15" fill="#22c55e" stroke="#052e16" strokeWidth="2" />
          {/* Bulging eyes */}
          <circle cx="22" cy="23" r="8" fill="#22c55e" stroke="#052e16" strokeWidth="2" />
          <circle cx="42" cy="23" r="8" fill="#22c55e" stroke="#052e16" strokeWidth="2" />
          <circle cx="22" cy="23" r="5" fill="#fff" />
          <circle cx="42" cy="23" r="5" fill="#fff" />
          <circle cx="23.5" cy="23" r="2.4" fill="#052e16" />
          <circle cx="43.5" cy="23" r="2.4" fill="#052e16" />
          {/* Cool smirk */}
          <path d="M18 42c6 4 22 4 28 0" stroke="#ef4444" strokeWidth="3.2" strokeLinecap="round" />
        </svg>
      );

    case '🦊':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={`${uid}-bg`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#7c2d12" />
              <stop offset="100%" stopColor="#1e1b4b" />
            </linearGradient>
          </defs>
          <rect width="64" height="64" fill={`url(#${uid}-bg)`} />
          {/* Fox ears */}
          <path d="M13 30l4-18 14 11M51 30l-4-18-14 11" fill="#f97316" stroke="#090d16" strokeWidth="2" strokeLinejoin="round" />
          <path d="M17 25l2-8 7 6M47 25l-2-8-7 6" fill="#fef3c7" />
          {/* Face */}
          <path d="M12 31c0-6 9-11 20-11s20 5 20 11c0 12-9 22-20 24-11-2-20-12-20-24Z" fill="#fb923c" stroke="#090d16" strokeWidth="2" />
          {/* Cream cheeks */}
          <path d="M13 35c5 2 11 8 19 18-9-1-17-9-19-18Z" fill="#fff7ed" />
          <path d="M51 35c-5 2-11 8-19 18 9-1 17-9 19-18Z" fill="#fff7ed" />
          {/* Eyes & nose */}
          <circle cx="24" cy="34" r="2.6" fill="#0f172a" />
          <circle cx="40" cy="34" r="2.6" fill="#0f172a" />
          <path d="M28 45h8l-4 5-4-5Z" fill="#0f172a" />
        </svg>
      );

    case '🤖':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={`${uid}-bg`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#0c4a6e" />
              <stop offset="100%" stopColor="#0f172a" />
            </linearGradient>
          </defs>
          <rect width="64" height="64" fill={`url(#${uid}-bg)`} />
          {/* Antenna */}
          <line x1="32" y1="11" x2="32" y2="19" stroke="#38bdf8" strokeWidth="2.8" />
          <circle cx="32" cy="10" r="3.5" fill="#22d3ee" />
          {/* Robot helmet */}
          <rect x="13" y="19" width="38" height="31" rx="9" fill="#334155" stroke="#7dd3fc" strokeWidth="2" />
          {/* Ear pods */}
          <rect x="8" y="29" width="5" height="11" rx="2.5" fill="#38bdf8" />
          <rect x="51" y="29" width="5" height="11" rx="2.5" fill="#38bdf8" />
          {/* LED Visor */}
          <rect x="18" y="26" width="28" height="12" rx="5" fill="#090d16" stroke="#38bdf8" strokeWidth="1.4" />
          <circle cx="26" cy="32" r="3" fill="#34d399" />
          <circle cx="38" cy="32" r="3" fill="#34d399" />
          {/* Grille */}
          <path d="M24 44h16" stroke="#94a3b8" strokeWidth="2.6" strokeLinecap="round" strokeDasharray="3 3" />
        </svg>
      );

    case '👑':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={`${uid}-bg`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#4c1d95" />
              <stop offset="100%" stopColor="#1e1b4b" />
            </linearGradient>
            <linearGradient id={`${uid}-gold`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#fef08a" />
              <stop offset="55%" stopColor="#f59e0b" />
              <stop offset="100%" stopColor="#b45309" />
            </linearGradient>
          </defs>
          <rect width="64" height="64" fill={`url(#${uid}-bg)`} />
          <circle cx="32" cy="32" r="22" fill="#fbbf24" opacity="0.14" />
          <path d="M12 46L10 22l13 10 9-16 9 16 13-10-2 24H12Z" fill={`url(#${uid}-gold)`} stroke="#090d16" strokeWidth="2" strokeLinejoin="round" />
          <rect x="12" y="45" width="40" height="7" rx="3" fill="#d97706" stroke="#fde68a" strokeWidth="1.5" />
          <circle cx="32" cy="37" r="3.5" fill="#10b981" stroke="#fef08a" strokeWidth="1.3" />
          <circle cx="20" cy="39" r="2.2" fill="#38bdf8" />
          <circle cx="44" cy="39" r="2.2" fill="#38bdf8" />
        </svg>
      );

    case '🤡':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={`${uid}-bg`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#881337" />
              <stop offset="100%" stopColor="#1e1b4b" />
            </linearGradient>
          </defs>
          <rect width="64" height="64" fill={`url(#${uid}-bg)`} />
          {/* Curly neon hair tufts */}
          <circle cx="14" cy="28" r="8" fill="#f43f5e" />
          <circle cx="50" cy="28" r="8" fill="#a855f7" />
          {/* Jester face */}
          <circle cx="32" cy="34" r="18" fill="#f8fafc" stroke="#090d16" strokeWidth="2" />
          {/* Diamond eye accents */}
          <path d="M24 26l3 4-3 4-3-4 3-4Z" fill="#6366f1" />
          <path d="M40 26l3 4-3 4-3-4 3-4Z" fill="#ec4899" />
          <circle cx="24" cy="30" r="1.4" fill="#fff" />
          <circle cx="40" cy="30" r="1.4" fill="#fff" />
          {/* Red nose & grin */}
          <circle cx="32" cy="36" r="4" fill="#ef4444" stroke="#090d16" strokeWidth="1.4" />
          <path d="M22 43c3 5 17 5 20 0" stroke="#e11d48" strokeWidth="3" strokeLinecap="round" />
        </svg>
      );

    case '🐋':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={`${uid}-bg`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#0369a1" />
              <stop offset="100%" stopColor="#082f49" />
            </linearGradient>
          </defs>
          <rect width="64" height="64" fill={`url(#${uid}-bg)`} />
          {/* Water spout */}
          <path d="M32 23v-9M32 14c-3-4-7-4-9-1M32 14c3-4 7-4 9-1" stroke="#bae6fd" strokeWidth="2.4" strokeLinecap="round" />
          {/* Whale body */}
          <path d="M12 42c0-11 9-18 22-18 11 0 18 6 18 16v6H12v-4Z" fill="#38bdf8" stroke="#082f49" strokeWidth="2" />
          {/* Belly ridges */}
          <path d="M15 41h24v6H15a3 3 0 0 1 0-6Z" fill="#e0f2fe" />
          {/* Tail fin */}
          <path d="M49 38l8-8 1 11-9-3Z" fill="#0284c7" stroke="#082f49" strokeWidth="1.6" strokeLinejoin="round" />
          {/* Eye */}
          <circle cx="22" cy="35" r="2.4" fill="#082f49" />
          <circle cx="21.2" cy="34.2" r="0.8" fill="#fff" />
        </svg>
      );

    case '👻':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={`${uid}-bg`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#312e81" />
              <stop offset="100%" stopColor="#090d16" />
            </linearGradient>
          </defs>
          <rect width="64" height="64" fill={`url(#${uid}-bg)`} />
          <circle cx="32" cy="32" r="22" fill="#38bdf8" opacity="0.14" />
          <path d="M16 32c0-10 7-17 16-17s16 7 16 17v19l-6-4-5 4-5-4-5 4-5-4-6 4V32Z" fill="#f1f5f9" stroke="#38bdf8" strokeWidth="2" strokeLinejoin="round" />
          <ellipse cx="26" cy="31" rx="3" ry="4" fill="#0f172a" />
          <ellipse cx="38" cy="31" rx="3" ry="4" fill="#0f172a" />
          <circle cx="26" cy="29.5" r="1.2" fill="#38bdf8" />
          <circle cx="38" cy="29.5" r="1.2" fill="#38bdf8" />
        </svg>
      );

    case '🦥':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={`${uid}-bg`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#14532d" />
              <stop offset="100%" stopColor="#1c1917" />
            </linearGradient>
          </defs>
          <rect width="64" height="64" fill={`url(#${uid}-bg)`} />
          {/* Head */}
          <circle cx="32" cy="35" r="20" fill="#78716c" stroke="#090d16" strokeWidth="2" />
          <ellipse cx="32" cy="37" rx="15" ry="13" fill="#f5f5f4" />
          {/* Sloth eye patches */}
          <ellipse cx="23" cy="35" rx="6" ry="4.5" transform="rotate(-15 23 35)" fill="#57534e" />
          <ellipse cx="41" cy="35" rx="6" ry="4.5" transform="rotate(15 41 35)" fill="#57534e" />
          {/* Chill eyes & nose */}
          <circle cx="24" cy="35" r="2" fill="#0f172a" />
          <circle cx="40" cy="35" r="2" fill="#0f172a" />
          <ellipse cx="32" cy="40" rx="3.2" ry="2.2" fill="#292524" />
          <path d="M27 45c2 2 8 2 10 0" stroke="#292524" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );

    case '😎':
    default:
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={`${uid}-bg`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#b45309" />
              <stop offset="100%" stopColor="#0f172a" />
            </linearGradient>
            <linearGradient id={`${uid}-face`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#fde047" />
              <stop offset="100%" stopColor="#f59e0b" />
            </linearGradient>
          </defs>
          <rect width="64" height="64" fill={`url(#${uid}-bg)`} />
          <circle cx="32" cy="34" r="19" fill={`url(#${uid}-face)`} stroke="#090d16" strokeWidth="2" />
          {/* Cool aviator shades */}
          <rect x="14" y="25" width="16" height="11" rx="3.5" fill="#0f172a" stroke="#38bdf8" strokeWidth="1.8" />
          <rect x="34" y="25" width="16" height="11" rx="3.5" fill="#0f172a" stroke="#38bdf8" strokeWidth="1.8" />
          <line x1="30" y1="29" x2="34" y2="29" stroke="#38bdf8" strokeWidth="2.2" />
          <path d="M18 33l5-5M38 33l5-5" stroke="#67e8f9" strokeOpacity="0.65" strokeWidth="2" strokeLinecap="round" />
          {/* Confident smirk */}
          <path d="M25 43c4 3 11 2 15-1" stroke="#090d16" strokeWidth="2.5" strokeLinecap="round" />
        </svg>
      );
  }
};
