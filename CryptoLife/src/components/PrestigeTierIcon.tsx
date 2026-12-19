import React, { useId } from 'react';

interface PrestigeTierIconProps {
  tierId: string;
  className?: string;
}

/**
 * Custom luxury vector crest medallions for all 5 Hall of Prestige tiers.
 * Renders crisp metallic emblems at any size (16px inline badges to 80px unlock cards).
 */
export const PrestigeTierIcon: React.FC<PrestigeTierIconProps> = ({
  tierId,
  className = 'w-9 h-9',
}) => {
  const uid = useId().replace(/:/g, '');

  switch (tierId) {
    case 'prestige_insider':
      return (
        <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={`${uid}-bg`} x1="6" y1="4" x2="42" y2="44" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#451a03" />
              <stop offset="55%" stopColor="#1e130c" />
              <stop offset="100%" stopColor="#090d16" />
            </linearGradient>
            <linearGradient id={`${uid}-rim`} x1="8" y1="4" x2="40" y2="44" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#fde68a" />
              <stop offset="50%" stopColor="#f59e0b" />
              <stop offset="100%" stopColor="#b45309" />
            </linearGradient>
          </defs>
          {/* Hexagonal insider crest */}
          <polygon
            points="24,3 42,13.5 42,34.5 24,45 6,34.5 6,13.5"
            fill={`url(#${uid}-bg)`}
            stroke={`url(#${uid}-rim)`}
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          <polygon
            points="24,7.5 38,15.5 38,32.5 24,40.5 10,32.5 10,15.5"
            fill="none"
            stroke="#fbbf24"
            strokeOpacity="0.28"
            strokeWidth="1"
          />
          {/* Insider key / rising bullseye emblem */}
          <circle cx="24" cy="20" r="6.2" stroke={`url(#${uid}-rim)`} strokeWidth="2.4" />
          <circle cx="24" cy="20" r="2.2" fill="#fde68a" />
          <path
            d="M24 26.2V36M24 31.5H28.5M24 35H27.5"
            stroke={`url(#${uid}-rim)`}
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* Subtle top glint */}
          <path d="M24 9.5L25.2 12L27.7 13.2L25.2 14.4L24 16.9L22.8 14.4L20.3 13.2L22.8 12L24 9.5Z" fill="#fef3c7" opacity="0.7" />
        </svg>
      );

    case 'prestige_whale_club':
      return (
        <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={`${uid}-bg`} x1="6" y1="4" x2="42" y2="44" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#082f49" />
              <stop offset="55%" stopColor="#0c1932" />
              <stop offset="100%" stopColor="#060b16" />
            </linearGradient>
            <linearGradient id={`${uid}-rim`} x1="6" y1="4" x2="42" y2="44" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#bae6fd" />
              <stop offset="50%" stopColor="#38bdf8" />
              <stop offset="100%" stopColor="#0284c7" />
            </linearGradient>
          </defs>
          {/* Shield medallion */}
          <path
            d="M24 3.5L41 10.5V23.5C41 34 33.5 41.2 24 44.5C14.5 41.2 7 34 7 23.5V10.5L24 3.5Z"
            fill={`url(#${uid}-bg)`}
            stroke={`url(#${uid}-rim)`}
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          <path
            d="M24 7.5L37.2 13V23.2C37.2 31.6 31.3 37.5 24 40.3C16.7 37.5 10.8 31.6 10.8 23.2V13L24 7.5Z"
            fill="none"
            stroke="#7dd3fc"
            strokeOpacity="0.25"
            strokeWidth="1"
          />
          {/* Stylized whale fluke rising from wave */}
          <path
            d="M24 30.5C24 23.5 20.8 18.5 13.5 16.5C15.5 20.8 18.2 23.5 22 25.5C22.4 27.6 22.8 29.5 24 30.5Z"
            fill={`url(#${uid}-rim)`}
          />
          <path
            d="M24 30.5C24 23.5 27.2 18.5 34.5 16.5C32.5 20.8 29.8 23.5 26 25.5C25.6 27.6 25.2 29.5 24 30.5Z"
            fill="#e0f2fe"
          />
          {/* Ocean wave crest */}
          <path
            d="M14 33.5C17 31.2 20.5 31.2 24 33.5C27.5 35.8 31 35.8 34 33.5"
            stroke="#38bdf8"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          <circle cx="24" cy="12.5" r="1.5" fill="#e0f2fe" opacity="0.85" />
        </svg>
      );

    case 'prestige_hedge_fund':
      return (
        <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={`${uid}-bg`} x1="6" y1="4" x2="42" y2="44" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#1e1b4b" />
              <stop offset="55%" stopColor="#131632" />
              <stop offset="100%" stopColor="#070a15" />
            </linearGradient>
            <linearGradient id={`${uid}-rim`} x1="6" y1="4" x2="42" y2="44" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#e0e7ff" />
              <stop offset="48%" stopColor="#818cf8" />
              <stop offset="100%" stopColor="#4f46e5" />
            </linearGradient>
          </defs>
          {/* Octagonal vault crest */}
          <polygon
            points="15.5,4 32.5,4 44,15.5 44,32.5 32.5,44 15.5,44 4,32.5 4,15.5"
            fill={`url(#${uid}-bg)`}
            stroke={`url(#${uid}-rim)`}
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          {/* Classical Hedge Fund pediment & pillars */}
          <polygon points="24,11 36,18 12,18" fill={`url(#${uid}-rim)`} />
          <rect x="13" y="19.5" width="22" height="2" rx="1" fill="#c7d2fe" />
          <rect x="15" y="23" width="3" height="10" rx="1" fill="#a5b4fc" />
          <rect x="22.5" y="23" width="3" height="10" rx="1" fill="#e0e7ff" />
          <rect x="30" y="23" width="3" height="10" rx="1" fill="#a5b4fc" />
          <rect x="12" y="34.2" width="24" height="2.8" rx="1.2" fill={`url(#${uid}-rim)`} />
          <circle cx="24" cy="15.2" r="1.4" fill="#1e1b4b" />
        </svg>
      );

    case 'prestige_island':
      return (
        <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={`${uid}-bg`} x1="6" y1="4" x2="42" y2="44" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#064e3b" />
              <stop offset="55%" stopColor="#0a2420" />
              <stop offset="100%" stopColor="#060c14" />
            </linearGradient>
            <linearGradient id={`${uid}-rim`} x1="6" y1="4" x2="42" y2="44" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#a7f3d0" />
              <stop offset="50%" stopColor="#34d399" />
              <stop offset="100%" stopColor="#059669" />
            </linearGradient>
          </defs>
          {/* Faceted diamond-circle emblem */}
          <circle
            cx="24"
            cy="24"
            r="20"
            fill={`url(#${uid}-bg)`}
            stroke={`url(#${uid}-rim)`}
            strokeWidth="2.2"
          />
          <circle cx="24" cy="24" r="16.5" fill="none" stroke="#6ee7b7" strokeOpacity="0.28" strokeWidth="1" />
          {/* Rising golden sun */}
          <circle cx="30" cy="17.5" r="4.2" fill="#fcd34d" opacity="0.92" />
          {/* Palm trunk & fronds */}
          <path
            d="M21 33.5C21.2 28.5 22.5 24 25.5 20.5"
            stroke="#a7f3d0"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          <path
            d="M25.5 20.5C22 18.2 17.5 18.8 14.5 21.5M25.5 20.5C23.5 16.5 20 14.8 16.5 15.5M25.5 20.5C28.8 18.6 32.2 19.5 34.5 22.2"
            stroke="#34d399"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          {/* Island arc & water shimmer */}
          <path
            d="M13 34.5C16.5 31.8 21.5 31.2 26 32.5C29.5 33.5 32.5 33.8 35.5 34.5"
            stroke="#fcd34d"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          <path
            d="M16 38H32"
            stroke="#34d399"
            strokeOpacity="0.65"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
        </svg>
      );

    case 'prestige_satoshi':
    default:
      return (
        <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={`${uid}-bg`} x1="4" y1="4" x2="44" y2="44" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#422006" />
              <stop offset="48%" stopColor="#1c1208" />
              <stop offset="100%" stopColor="#070a14" />
            </linearGradient>
            <linearGradient id={`${uid}-gold`} x1="6" y1="6" x2="42" y2="42" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#fef08a" />
              <stop offset="45%" stopColor="#fbbf24" />
              <stop offset="100%" stopColor="#d97706" />
            </linearGradient>
          </defs>
          {/* Mythic royal 8-point sunburst crest */}
          <polygon
            points="24,2.5 30,8.5 39,9 39.5,18 45.5,24 39.5,30 39,39 30,39.5 24,45.5 18,39.5 9,39 8.5,30 2.5,24 8.5,18 9,9 18,8.5"
            fill={`url(#${uid}-bg)`}
            stroke={`url(#${uid}-gold)`}
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <circle cx="24" cy="24" r="15" fill="none" stroke="#fde047" strokeOpacity="0.3" strokeWidth="1" />
          {/* Sovereign Crown */}
          <path
            d="M12.5 30.5L11 18L18.5 23L24 13.5L29.5 23L37 18L35.5 30.5H12.5Z"
            fill={`url(#${uid}-gold)`}
            stroke="#fef9c3"
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <rect x="13" y="32.2" width="22" height="3.2" rx="1.4" fill="#fde68a" />
          {/* Crown diamond jewel */}
          <polygon points="24,22.5 26.8,26 24,29.5 21.2,26" fill="#38bdf8" stroke="#e0f2fe" strokeWidth="0.9" />
          <circle cx="24" cy="11" r="1.6" fill="#fef08a" />
        </svg>
      );
  }
};
