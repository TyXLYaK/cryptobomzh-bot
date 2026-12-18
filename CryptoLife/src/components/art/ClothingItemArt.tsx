import React, { useId } from 'react';

export const ClothingItemArt: React.FC<{ itemId: string; className?: string }> = ({
  itemId,
  className = 'w-12 h-12',
}) => {
  const uid = useId().replace(/:/g, '');

  switch (itemId) {
    case 'cloth_rags':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          {/* Worn quilted puffer jacket */}
          <path d="M20 14l12 4 12-4 10 10-5 28H15L10 24l10-10Z" fill="#475569" stroke="#090d16" strokeWidth="2" strokeLinejoin="round" />
          <path d="M16 26h32M15 35h34M16 44h32" stroke="#334155" strokeWidth="2" />
          <line x1="32" y1="18" x2="32" y2="52" stroke="#94a3b8" strokeWidth="2" />
          {/* Patch */}
          <rect x="37" y="37" width="8" height="6" rx="1" fill="#92400e" stroke="#fbbf24" strokeWidth="1" strokeDasharray="2 1" />
        </svg>
      );

    case 'cloth_beanie':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={`${uid}-bn`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#38bdf8" />
              <stop offset="100%" stopColor="#0369a1" />
            </linearGradient>
          </defs>
          {/* Pom-pom */}
          <circle cx="32" cy="13" r="4.5" fill="#e0f2fe" stroke="#090d16" strokeWidth="1.6" />
          {/* Knit dome */}
          <path d="M14 40c0-14 8-24 18-24s18 10 18 24H14Z" fill={`url(#${uid}-bn)`} stroke="#090d16" strokeWidth="2" />
          <path d="M23 20c-2 6-3 12-3 20M32 16v24M41 20c2 6 3 12 3 20" stroke="#0c4a6e" strokeWidth="1.8" opacity="0.6" />
          {/* Ribbed cuff */}
          <rect x="11" y="38" width="42" height="12" rx="4" fill="#0f172a" stroke="#7dd3fc" strokeWidth="2" />
          <rect x="37" y="41" width="9" height="6" rx="1.5" fill="#fbbf24" />
        </svg>
      );

    case 'cloth_hoodie':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={`${uid}-hd`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#818cf8" />
              <stop offset="100%" stopColor="#3730a3" />
            </linearGradient>
          </defs>
          {/* Hood */}
          <path d="M22 14c0-5 20-5 20 0v6H22v-6Z" fill="#4f46e5" stroke="#090d16" strokeWidth="1.8" />
          {/* Torso & sleeves */}
          <path d="M18 18h28l10 13-6 7-5-5v20H19V33l-5 5-6-7 10-13Z" fill={`url(#${uid}-hd)`} stroke="#090d16" strokeWidth="2" strokeLinejoin="round" />
          {/* Drawstrings */}
          <path d="M28 20v11M36 20v11" stroke="#e0e7ff" strokeWidth="1.8" strokeLinecap="round" />
          {/* Pocket */}
          <path d="M23 39h18l2 9H21l2-9Z" fill="#312e81" stroke="#a5b4fc" strokeOpacity="0.5" strokeWidth="1.4" />
          {/* Emblem */}
          <circle cx="32" cy="31" r="4.5" fill="#10b981" />
        </svg>
      );

    case 'cloth_jacket':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={`${uid}-wb`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#22d3ee" />
              <stop offset="55%" stopColor="#0284c7" />
              <stop offset="100%" stopColor="#0f172a" />
            </linearGradient>
          </defs>
          <path d="M20 14h24l11 14-6 7-5-4v22H20V31l-5 4-6-7 11-14Z" fill={`url(#${uid}-wb)`} stroke="#090d16" strokeWidth="2" strokeLinejoin="round" />
          {/* Storm collar */}
          <rect x="24" y="10" width="16" height="8" rx="3" fill="#0f172a" stroke="#67e8f9" strokeWidth="1.6" />
          {/* Taped neon zipper */}
          <line x1="32" y1="18" x2="32" y2="53" stroke="#fde047" strokeWidth="2.4" />
          <path d="M22 36l6 2M42 36l-6 2" stroke="#67e8f9" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );

    case 'cloth_street':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={`${uid}-st`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#e879f9" />
              <stop offset="55%" stopColor="#9333ea" />
              <stop offset="100%" stopColor="#3b0764" />
            </linearGradient>
          </defs>
          <path d="M18 15h28l11 12-7 8-5-4v22H19V31l-5 4-7-8 11-12Z" fill={`url(#${uid}-st)`} stroke="#090d16" strokeWidth="2" strokeLinejoin="round" />
          {/* Silver chain */}
          <path d="M25 18c4 8 10 8 14 0" stroke="#f8fafc" strokeWidth="2.4" strokeLinecap="round" />
          {/* Graphic neon bolt */}
          <path d="M34 28l-6 9h5l-1 8 6-10h-5l1-7Z" fill="#fde047" />
        </svg>
      );

    case 'cloth_casual':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          {/* Smart cardigan + collared shirt */}
          <path d="M18 15h28l10 13-6 7-5-4v22H19V31l-5 4-6-7 10-13Z" fill="#1e293b" stroke="#38bdf8" strokeWidth="1.8" strokeLinejoin="round" />
          {/* Crisp white shirt V */}
          <path d="M25 15h14l-7 17-7-17Z" fill="#f8fafc" />
          {/* Tie */}
          <path d="M32 18l3 9-3 6-3-6 3-9Z" fill="#10b981" />
        </svg>
      );

    case 'cloth_founder':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          {/* Iconic minimalist black mock-neck turtleneck */}
          <rect x="24" y="10" width="16" height="8" rx="3" fill="#0f172a" stroke="#cbd5e1" strokeWidth="1.6" />
          <path d="M18 17h28l10 12-6 7-5-4v21H19V32l-5 4-6-7 10-12Z" fill="#111827" stroke="#94a3b8" strokeWidth="2" strokeLinejoin="round" />
          {/* Subtle minimal sheen */}
          <path d="M24 23v24" stroke="#fff" strokeOpacity="0.16" strokeWidth="2.5" strokeLinecap="round" />
          {/* Minimalist round glasses icon badge */}
          <circle cx="28" cy="30" r="3.2" stroke="#38bdf8" strokeWidth="1.5" />
          <circle cx="36" cy="30" r="3.2" stroke="#38bdf8" strokeWidth="1.5" />
          <line x1="31.2" y1="30" x2="32.8" y2="30" stroke="#38bdf8" strokeWidth="1.5" />
        </svg>
      );

    case 'cloth_suit':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <path d="M18 14h28l10 13-6 7-5-4v23H19V30l-5 4-6-7 10-13Z" fill="#1e293b" stroke="#94a3b8" strokeWidth="2" strokeLinejoin="round" />
          <path d="M25 14h14l-7 20-7-20Z" fill="#f8fafc" />
          <path d="M23 14l9 20 9-20" stroke="#cbd5e1" strokeWidth="2" />
          {/* Emerald pocket square */}
          <path d="M38 32h6l-1.5-4-4.5 4Z" fill="#34d399" />
          <circle cx="32" cy="40" r="1.6" fill="#cbd5e1" />
          <circle cx="32" cy="46" r="1.6" fill="#cbd5e1" />
        </svg>
      );

    case 'cloth_italian':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={`${uid}-it`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#312e81" />
              <stop offset="100%" stopColor="#0f172a" />
            </linearGradient>
          </defs>
          <path d="M18 14h28l10 13-6 7-5-4v23H19V30l-5 4-6-7 10-13Z" fill={`url(#${uid}-it)`} stroke="#fbbf24" strokeWidth="2" strokeLinejoin="round" />
          <path d="M26 14h12l-6 19-6-19Z" fill="#f8fafc" />
          {/* Crimson silk tie */}
          <path d="M32 16l3.2 10-3.2 7-3.2-7L32 16Z" fill="#f43f5e" />
          {/* Gold double-breasted buttons */}
          <circle cx="28" cy="39" r="1.8" fill="#fbbf24" />
          <circle cx="36" cy="39" r="1.8" fill="#fbbf24" />
          <circle cx="28" cy="46" r="1.8" fill="#fbbf24" />
          <circle cx="36" cy="46" r="1.8" fill="#fbbf24" />
          {/* Gold pocket square */}
          <path d="M38 30h6l-2-4-4 4Z" fill="#fde047" />
        </svg>
      );

    case 'cloth_tux':
    default:
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          {/* Executive Whale Tuxedo */}
          <path d="M18 14h28l10 13-6 7-5-4v23H19V30l-5 4-6-7 10-13Z" fill="#090d16" stroke="#fde047" strokeWidth="2" strokeLinejoin="round" />
          {/* Crisp white shirt front */}
          <path d="M26 14h12l-6 21-6-21Z" fill="#f8fafc" />
          {/* Satin peak lapels */}
          <path d="M22 14l10 22 10-22" stroke="#f59e0b" strokeWidth="2.4" strokeLinejoin="round" />
          {/* Velvet bow tie */}
          <path d="M26 17l6 3 6-3v6l-6-3-6 3v-6Z" fill="#f59e0b" stroke="#090d16" strokeWidth="1" />
          {/* Crown lapel pin */}
          <path d="M38 28l1.5-3 1.5 2 1.5-2 1.5 3h-6Z" fill="#fde047" />
        </svg>
      );
  }
};
