import React, { useId } from 'react';

export const ConsumableItemArt: React.FC<{ itemId: string; className?: string }> = ({
  itemId,
  className = 'w-11 h-11',
}) => {
  const uid = useId().replace(/:/g, '');

  switch (itemId) {
    case 'coffee':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={`${uid}-cup`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#fde68a" />
              <stop offset="45%" stopColor="#f59e0b" />
              <stop offset="100%" stopColor="#92400e" />
            </linearGradient>
            <linearGradient id={`${uid}-crema`} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#78350f" />
              <stop offset="50%" stopColor="#d97706" />
              <stop offset="100%" stopColor="#451a03" />
            </linearGradient>
          </defs>
          {/* Steam curls */}
          <path d="M23 19c0-4 3-5 3-9" stroke="#fde68a" strokeWidth="2.4" strokeLinecap="round" opacity="0.85" />
          <path d="M31 17c0-4 3-5 3-9" stroke="#fbbf24" strokeWidth="2.4" strokeLinecap="round" opacity="0.95" />
          <path d="M39 19c0-3.5 2.5-4.5 2.5-8" stroke="#fde68a" strokeWidth="2.2" strokeLinecap="round" opacity="0.7" />
          {/* Saucer */}
          <ellipse cx="31" cy="52" rx="22" ry="5" fill="#1e293b" stroke="#fbbf24" strokeOpacity="0.45" strokeWidth="1.5" />
          {/* Cup handle */}
          <path d="M46 28h4a6 6 0 0 1 0 12h-5" stroke="#f59e0b" strokeWidth="4" strokeLinecap="round" />
          {/* Cup body */}
          <path d="M15 24h32l-3 21a7 7 0 0 1-7 6H25a7 7 0 0 1-7-6l-3-21Z" fill={`url(#${uid}-cup)`} stroke="#090d16" strokeWidth="2" />
          {/* Specular stripe */}
          <path d="M20 29l2 16" stroke="#fff" strokeOpacity="0.4" strokeWidth="2.6" strokeLinecap="round" />
          {/* Espresso crema rim */}
          <ellipse cx="31" cy="24" rx="16" ry="4.5" fill={`url(#${uid}-crema)`} stroke="#fde68a" strokeWidth="1.6" />
          <ellipse cx="31" cy="24" rx="10" ry="2.2" fill="#fbbf24" opacity="0.45" />
        </svg>
      );

    case 'tea':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={`${uid}-bowl`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#6ee7b7" />
              <stop offset="50%" stopColor="#10b981" />
              <stop offset="100%" stopColor="#065f46" />
            </linearGradient>
          </defs>
          {/* Gentle steam */}
          <path d="M26 18c-1.5-3.5 2-5.5 1-9" stroke="#a7f3d0" strokeWidth="2.2" strokeLinecap="round" opacity="0.85" />
          <path d="M36 17c-1.5-3.5 2-5.5 1-9" stroke="#6ee7b7" strokeWidth="2.2" strokeLinecap="round" opacity="0.8" />
          {/* Wooden coaster */}
          <ellipse cx="32" cy="52" rx="20" ry="4.5" fill="#1e293b" stroke="#34d399" strokeOpacity="0.4" strokeWidth="1.5" />
          {/* Ceramic tea bowl */}
          <path d="M13 26h38c0 14-6 24-19 24S13 40 13 26Z" fill={`url(#${uid}-bowl)`} stroke="#090d16" strokeWidth="2" />
          {/* Matcha surface */}
          <ellipse cx="32" cy="26" rx="19" ry="5" fill="#064e3b" stroke="#a7f3d0" strokeWidth="1.6" />
          <ellipse cx="32" cy="26" rx="15" ry="3.2" fill="#34d399" opacity="0.7" />
          {/* Herbal leaf */}
          <path d="M32 27c4-7 13-10 17-7-2 6-9 10-17 7Z" fill="#a7f3d0" stroke="#065f46" strokeWidth="1.6" />
          <path d="M33 27l10-4.5" stroke="#065f46" strokeWidth="1.2" strokeLinecap="round" />
          {/* Highlight */}
          <path d="M19 33c1 6 4 10 8 12" stroke="#fff" strokeOpacity="0.35" strokeWidth="2.4" strokeLinecap="round" />
        </svg>
      );

    case 'energy':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={`${uid}-can`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#38bdf8" />
              <stop offset="45%" stopColor="#0f172a" />
              <stop offset="100%" stopColor="#1e1b4b" />
            </linearGradient>
            <linearGradient id={`${uid}-bolt`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#fef08a" />
              <stop offset="55%" stopColor="#facc15" />
              <stop offset="100%" stopColor="#f97316" />
            </linearGradient>
          </defs>
          {/* Glow ring */}
          <circle cx="32" cy="34" r="22" fill="#facc15" opacity="0.1" />
          {/* Can body */}
          <rect x="19" y="13" width="26" height="40" rx="5" fill={`url(#${uid}-can)`} stroke="#38bdf8" strokeWidth="2" />
          {/* Top metallic rim */}
          <ellipse cx="32" cy="13" rx="13" ry="3.5" fill="#cbd5e1" stroke="#0f172a" strokeWidth="1.5" />
          <ellipse cx="32" cy="13" rx="8" ry="1.8" fill="#64748b" />
          {/* Bottom metallic rim */}
          <path d="M20 51c3 3 21 3 24 0" stroke="#94a3b8" strokeWidth="2.5" strokeLinecap="round" />
          {/* Diagonal energy bands */}
          <path d="M20 22l24-4v6l-24 4v-6Z" fill="#22d3ee" opacity="0.28" />
          <path d="M20 44l24-4v5l-24 4v-5Z" fill="#facc15" opacity="0.22" />
          {/* Lightning bolt */}
          <path d="M35 19L24 35h7l-2 13 12-17h-7l1-12Z" fill={`url(#${uid}-bolt)`} stroke="#090d16" strokeWidth="1.6" strokeLinejoin="round" />
          {/* Specular */}
          <path d="M23 19v28" stroke="#fff" strokeOpacity="0.25" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );

    case 'burger':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={`${uid}-bun`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#fde047" />
              <stop offset="55%" stopColor="#f59e0b" />
              <stop offset="100%" stopColor="#b45309" />
            </linearGradient>
          </defs>
          {/* Shadow */}
          <ellipse cx="32" cy="54" rx="22" ry="4" fill="#020617" opacity="0.65" />
          {/* Bottom bun */}
          <path d="M12 43h40v3a6 6 0 0 1-6 6H18a6 6 0 0 1-6-6v-3Z" fill={`url(#${uid}-bun)`} stroke="#090d16" strokeWidth="2" />
          {/* Patty */}
          <rect x="10" y="36" width="44" height="8" rx="4" fill="#7c2d12" stroke="#090d16" strokeWidth="2" />
          {/* Melted cheese */}
          <path d="M13 36h38l-4 6-6-4-7 6-7-5-7 4-7-7Z" fill="#facc15" stroke="#090d16" strokeWidth="1.4" strokeLinejoin="round" />
          {/* Crisp lettuce */}
          <path d="M11 33c3-3 6 2 9-1s6 2 9-1 6 2 9-1 6 2 9-1 4 2 6 0v4H11v-4Z" fill="#22c55e" stroke="#065f46" strokeWidth="1.4" />
          {/* Tomato slice */}
          <rect x="15" y="28" width="34" height="4.5" rx="2" fill="#ef4444" stroke="#7f1d1d" strokeWidth="1.2" />
          {/* Top bun */}
          <path d="M12 29c0-10 9-17 20-17s20 7 20 17H12Z" fill={`url(#${uid}-bun)`} stroke="#090d16" strokeWidth="2" />
          {/* Sesame seeds */}
          <ellipse cx="24" cy="20" rx="2" ry="1.1" transform="rotate(-20 24 20)" fill="#fef9c3" />
          <ellipse cx="32" cy="17" rx="2" ry="1.1" fill="#fef9c3" />
          <ellipse cx="40" cy="20" rx="2" ry="1.1" transform="rotate(20 40 20)" fill="#fef9c3" />
          <ellipse cx="28" cy="24" rx="1.8" ry="1" fill="#fef9c3" />
          <ellipse cx="37" cy="24" rx="1.8" ry="1" fill="#fef9c3" />
        </svg>
      );

    case 'ramen':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={`${uid}-ramen`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#fb7185" />
              <stop offset="45%" stopColor="#e11d48" />
              <stop offset="100%" stopColor="#881337" />
            </linearGradient>
          </defs>
          {/* Chopsticks */}
          <path d="M35 24L55 9" stroke="#fde68a" strokeWidth="2.8" strokeLinecap="round" />
          <path d="M39 27L57 16" stroke="#f59e0b" strokeWidth="2.6" strokeLinecap="round" />
          {/* Steam */}
          <path d="M21 20c0-3 2.5-4.5 2-8" stroke="#fde68a" strokeWidth="2" strokeLinecap="round" opacity="0.8" />
          <path d="M29 18c0-3 2.5-4.5 2-8" stroke="#fca5a5" strokeWidth="2" strokeLinecap="round" opacity="0.85" />
          {/* Bowl base */}
          <rect x="22" y="49" width="20" height="5" rx="2" fill="#4c0519" stroke="#090d16" strokeWidth="1.6" />
          {/* Bowl body */}
          <path d="M10 30h44c0 12-8 21-22 21S10 42 10 30Z" fill={`url(#${uid}-ramen)`} stroke="#090d16" strokeWidth="2" />
          {/* Gold decorative wave band */}
          <path d="M15 38h34" stroke="#fbbf24" strokeWidth="2" strokeDasharray="4 3" opacity="0.85" />
          {/* Broth top */}
          <ellipse cx="32" cy="30" rx="22" ry="6" fill="#f59e0b" stroke="#fde68a" strokeWidth="1.5" />
          {/* Noodles */}
          <path d="M17 30c3-3 7 3 10 0s7 3 10 0 7 2 9 0" stroke="#fef08a" strokeWidth="2.4" strokeLinecap="round" />
          {/* Soft egg + naruto */}
          <ellipse cx="24" cy="27" rx="5.5" ry="4" fill="#fff" stroke="#090d16" strokeWidth="1.4" />
          <circle cx="24" cy="27" r="2.2" fill="#f97316" />
          <circle cx="40" cy="27" r="4.5" fill="#fff1f2" stroke="#f43f5e" strokeWidth="1.4" />
          <path d="M38.5 27a1.8 1.8 0 1 1 3 0" stroke="#f43f5e" strokeWidth="1.4" strokeLinecap="round" />
        </svg>
      );

    case 'spa_pass':
    default:
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={`${uid}-lotus`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#67e8f9" />
              <stop offset="55%" stopColor="#06b6d4" />
              <stop offset="100%" stopColor="#0e7490" />
            </linearGradient>
          </defs>
          {/* Tranquil aura rings */}
          <circle cx="32" cy="32" r="24" stroke="#38bdf8" strokeOpacity="0.22" strokeWidth="1.5" strokeDasharray="4 4" />
          <circle cx="32" cy="32" r="17" fill="#0ea5e9" opacity="0.12" />
          {/* Zen stacked basalt stones */}
          <ellipse cx="32" cy="49" rx="18" ry="6" fill="#334155" stroke="#090d16" strokeWidth="1.8" />
          <ellipse cx="32" cy="41" rx="13" ry="5" fill="#475569" stroke="#090d16" strokeWidth="1.8" />
          <ellipse cx="32" cy="34" rx="8.5" ry="3.8" fill="#64748b" stroke="#090d16" strokeWidth="1.6" />
          {/* Lotus bloom on top */}
          <path d="M32 13c5 6 5 14 0 18-5-4-5-12 0-18Z" fill={`url(#${uid}-lotus)`} stroke="#cffafe" strokeWidth="1.3" />
          <path d="M32 31c-9-1-13-7-13-13 6 1 11 5 13 13Z" fill="#22d3ee" opacity="0.85" stroke="#083344" strokeWidth="1.2" />
          <path d="M32 31c9-1 13-7 13-13-6 1-11 5-13 13Z" fill="#22d3ee" opacity="0.85" stroke="#083344" strokeWidth="1.2" />
          {/* Sparkle */}
          <circle cx="32" cy="21" r="2" fill="#e0f2fe" />
        </svg>
      );
  }
};
