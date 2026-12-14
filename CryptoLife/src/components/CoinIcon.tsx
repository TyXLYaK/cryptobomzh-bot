import React, { useId } from 'react';
import type { CoinId } from '../types/game';

interface CoinIconProps {
  coinId: CoinId | string;
  className?: string;
}

/**
 * Crisp, unified circular vector crypto token badges for all 20 exchange coins.
 * Replaces mixed Unicode glyphs and system emojis with consistent high-DPI SVG tokens.
 */
export const CoinIcon: React.FC<CoinIconProps> = ({ coinId, className = 'w-5 h-5' }) => {
  const uid = useId().replace(/:/g, '');
  const id = String(coinId).toUpperCase();

  const renderBadge = (
    c1: string,
    c2: string,
    stroke: string,
    inner: React.ReactNode
  ) => (
    <svg viewBox="0 0 32 32" fill="none" className={`shrink-0 ${className}`} aria-hidden="true">
      <defs>
        <linearGradient id={`${uid}-bg`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={c1} />
          <stop offset="100%" stopColor={c2} />
        </linearGradient>
      </defs>
      <circle cx="16" cy="16" r="14.5" fill={`url(#${uid}-bg)`} stroke={stroke} strokeWidth="1.5" />
      <path
        d="M7.5 11.5A11.5 11.5 0 0 1 24.5 11.5"
        stroke="#fff"
        strokeOpacity="0.24"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
      {inner}
    </svg>
  );

  switch (id) {
    case 'BTC':
      return renderBadge(
        '#fbbf24',
        '#d97706',
        '#fde68a',
        <g fill="#fff">
          <path d="M14 7.5h1.8v2.2h1.7V7.5h1.8v2.3c2 .3 3.4 1.4 3.4 3.2 0 1.4-.8 2.4-2 2.8 1.6.4 2.5 1.5 2.5 3.2 0 2.2-1.7 3.5-4.1 3.7v2.3h-1.8v-2.2h-1.7v2.2H14v-2.2h-3.2v-2h1.3V11.8h-1.3v-2H14V7.5Zm.8 4.2v3.4h2.8c1.1 0 1.8-.6 1.8-1.7 0-1.1-.7-1.7-1.8-1.7h-2.8Zm0 5.3v3.8h3.2c1.2 0 2-.7 2-1.9 0-1.2-.8-1.9-2-1.9h-3.2Z" />
        </g>
      );

    case 'ETH':
      return renderBadge(
        '#818cf8',
        '#3730a3',
        '#c7d2fe',
        <g>
          <path d="M16 6.5L10 16.2l6 3.5 6-3.5L16 6.5Z" fill="#e0e7ff" />
          <path d="M16 6.5v13.2l6-3.5L16 6.5Z" fill="#fff" opacity="0.9" />
          <path d="M16 25.5L10 17.8l6 3.5 6-3.5-6 7.7Z" fill="#c7d2fe" />
        </g>
      );

    case 'SOL':
      return renderBadge(
        '#2dd4bf',
        '#6d28d9',
        '#99f6e4',
        <g fill="#fff">
          <path d="M9.5 11.2h12.2l2.2-2.4H11.7l-2.2 2.4Z" />
          <path d="M22.5 17.2H10.3l-2.2-2.4h12.2l2.2 2.4Z" />
          <path d="M9.5 23.2h12.2l2.2-2.4H11.7l-2.2 2.4Z" />
        </g>
      );

    case 'TON':
      return renderBadge(
        '#38bdf8',
        '#0369a1',
        '#bae6fd',
        <path
          d="M11 10.5h10c1.4 0 2.2 1.5 1.5 2.7L16 24.5 9.5 13.2c-.7-1.2.1-2.7 1.5-2.7Zm5 2.2v7.6m0-7.6h4.2M16 12.7h-4.2"
          stroke="#fff"
          strokeWidth="2.1"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      );

    case 'PEPE':
      return renderBadge(
        '#4ade80',
        '#15803d',
        '#bbf7d0',
        <g>
          <ellipse cx="16" cy="18.5" rx="8.5" ry="6.2" fill="#22c55e" stroke="#052e16" strokeWidth="1.2" />
          <circle cx="12.5" cy="13.5" r="3" fill="#fff" stroke="#052e16" strokeWidth="1.1" />
          <circle cx="19.5" cy="13.5" r="3" fill="#fff" stroke="#052e16" strokeWidth="1.1" />
          <circle cx="13.2" cy="13.5" r="1.2" fill="#052e16" />
          <circle cx="20.2" cy="13.5" r="1.2" fill="#052e16" />
          <path d="M10.5 20.2c2.5 1.8 8.5 1.8 11 0" stroke="#dc2626" strokeWidth="2.1" strokeLinecap="round" />
        </g>
      );

    case 'BNB':
      return renderBadge(
        '#facc15',
        '#b45309',
        '#fef08a',
        <g fill="#fff">
          <path d="M16 7.8l4.8 4.8-1.9 1.9L16 11.6l-2.9 2.9-1.9-1.9L16 7.8Z" />
          <path d="M16 24.2l-4.8-4.8 1.9-1.9 2.9 2.9 2.9-2.9 1.9 1.9-4.8 4.8Z" />
          <rect x="13.8" y="13.8" width="4.4" height="4.4" transform="rotate(45 16 16)" />
          <rect x="7.8" y="14.5" width="3" height="3" transform="rotate(45 9.3 16)" />
          <rect x="21.2" y="14.5" width="3" height="3" transform="rotate(45 22.7 16)" />
        </g>
      );

    case 'XRP':
      return renderBadge(
        '#334155',
        '#0f172a',
        '#94a3b8',
        <g stroke="#fff" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
          <path d="M9.5 10.5l5 5a2.1 2.1 0 0 0 3 0l5-5" />
          <path d="M9.5 21.5l5-5a2.1 2.1 0 0 1 3 0l5 5" />
        </g>
      );

    case 'DOGE':
      return renderBadge(
        '#fcd34d',
        '#ca8a04',
        '#fef08a',
        <g fill="#fff">
          <path d="M12 9.5h4.8c4.4 0 7.2 2.5 7.2 6.5s-2.8 6.5-7.2 6.5H12v-13Zm3 2.6v7.8h1.8c2.4 0 4-1.3 4-3.9s-1.6-3.9-4-3.9H15Z" />
          <rect x="9.5" y="14.8" width="9.5" height="2.3" rx="1" />
        </g>
      );

    case 'ADA':
      return renderBadge(
        '#3b82f6',
        '#1d4ed8',
        '#bfdbfe',
        <g fill="#fff">
          <circle cx="16" cy="16" r="2.2" />
          <circle cx="16" cy="10.2" r="1.5" />
          <circle cx="16" cy="21.8" r="1.5" />
          <circle cx="11" cy="13.1" r="1.5" />
          <circle cx="21" cy="13.1" r="1.5" />
          <circle cx="11" cy="18.9" r="1.5" />
          <circle cx="21" cy="18.9" r="1.5" />
          <circle cx="16" cy="6.8" r="1" opacity="0.8" />
          <circle cx="16" cy="25.2" r="1" opacity="0.8" />
          <circle cx="8" cy="16" r="1" opacity="0.8" />
          <circle cx="24" cy="16" r="1" opacity="0.8" />
        </g>
      );

    case 'AVAX':
      return renderBadge(
        '#f43f5e',
        '#9f1239',
        '#fecdd3',
        <g fill="#fff">
          <path d="M16 8.5L8.2 22h4.2l3.6-6.5L19.6 22h-1.8l-1.8 0 0 0 5.8 0L16 8.5Z" />
          <path d="M19.8 17.5L17.2 22h5.2l-2.6-4.5Z" />
        </g>
      );

    case 'LINK':
      return renderBadge(
        '#60a5fa',
        '#1e40af',
        '#bfdbfe',
        <path
          d="M16 8.2l6.8 3.9v7.8L16 23.8l-6.8-3.9v-7.8L16 8.2Z"
          stroke="#fff"
          strokeWidth="2.7"
          strokeLinejoin="round"
        />
      );

    case 'DOT':
      return renderBadge(
        '#f472b6',
        '#9d174d',
        '#fbcfe8',
        <g fill="#fff">
          <ellipse cx="16" cy="9.2" rx="3.4" ry="2.2" />
          <ellipse cx="16" cy="22.8" rx="3.4" ry="2.2" />
          <ellipse cx="10.2" cy="12.6" rx="2.2" ry="3.2" transform="rotate(-60 10.2 12.6)" />
          <ellipse cx="21.8" cy="19.4" rx="2.2" ry="3.2" transform="rotate(-60 21.8 19.4)" />
          <ellipse cx="21.8" cy="12.6" rx="2.2" ry="3.2" transform="rotate(60 21.8 12.6)" />
          <ellipse cx="10.2" cy="19.4" rx="2.2" ry="3.2" transform="rotate(60 10.2 19.4)" />
        </g>
      );

    case 'TRX':
      return renderBadge(
        '#ef4444',
        '#991b1b',
        '#fecaca',
        <path
          d="M9.5 10l13.8 2.4-7.6 11.4L9.5 10Zm1.8 1.9l4.2 8.2 4.6-6.5-8.8-1.7Z"
          fill="#fff"
        />
      );

    case 'LTC':
      return renderBadge(
        '#94a3b8',
        '#334155',
        '#e2e8f0',
        <g fill="#fff">
          <path d="M13.8 9.2h3.1l-2.1 10.4h6.8l-.6 2.8H11.2l2.6-13.2Z" />
          <path d="M10.5 16.4l7.6-2.8-.6 2.3-7.6 2.8.6-2.3Z" />
        </g>
      );

    case 'NEAR':
      return renderBadge(
        '#10b981',
        '#065f46',
        '#a7f3d0',
        <path
          d="M10.5 22V10.5l11 11V10"
          stroke="#fff"
          strokeWidth="2.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      );

    case 'APT':
      return renderBadge(
        '#22d3ee',
        '#0f172a',
        '#a5f3fc',
        <g stroke="#fff" strokeWidth="2.1" strokeLinecap="round">
          <path d="M8.5 11.5h15M8.5 16h15M8.5 20.5h15" />
          <path d="M17.5 11.5l2.5-2.5M12 16l2.5-2.5M17.5 20.5l2.5-2.5" stroke="#22d3ee" />
        </g>
      );

    case 'SUI':
      return renderBadge(
        '#38bdf8',
        '#0284c7',
        '#e0f2fe',
        <g>
          <path
            d="M16 8c0 0-6.5 6.8-6.5 11.2a6.5 6.5 0 0 0 13 0C22.5 14.8 16 8 16 8Z"
            fill="#fff"
            fillOpacity="0.22"
            stroke="#fff"
            strokeWidth="2"
          />
          <path d="M12.5 19.5c1.5-2 5.5-2 7 0" stroke="#fff" strokeWidth="1.9" strokeLinecap="round" />
        </g>
      );

    case 'ARB':
      return renderBadge(
        '#2563eb',
        '#0f172a',
        '#93c5fd',
        <g>
          <path d="M16 7.8l7.2 4.1v8.2L16 24.2l-7.2-4.1v-8.2L16 7.8Z" stroke="#93c5fd" strokeWidth="1.8" />
          <path d="M12.2 21l3.8-9.5 3.8 9.5" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M13.8 18h4.4" stroke="#38bdf8" strokeWidth="2.2" strokeLinecap="round" />
        </g>
      );

    case 'SHIB':
      return renderBadge(
        '#fb923c',
        '#c2410c',
        '#fed7aa',
        <g>
          <path d="M9.5 15l2-5.5 4.2 3.5M22.5 15l-2-5.5-4.2 3.5" fill="#fff7ed" stroke="#7c2d12" strokeWidth="1.1" strokeLinejoin="round" />
          <ellipse cx="16" cy="18.2" rx="6.8" ry="5.5" fill="#fff7ed" stroke="#7c2d12" strokeWidth="1.1" />
          <circle cx="13.5" cy="17.2" r="1.1" fill="#0f172a" />
          <circle cx="18.5" cy="17.2" r="1.1" fill="#0f172a" />
          <ellipse cx="16" cy="19.8" rx="1.5" ry="1" fill="#0f172a" />
        </g>
      );

    case 'WIF':
    default:
      return renderBadge(
        '#d946ef',
        '#701a75',
        '#f5d0fe',
        <g>
          {/* Iconic knitted pink beanie */}
          <path d="M9.5 19.5c0-5 3-8.5 6.5-8.5s6.5 3.5 6.5 8.5H9.5Z" fill="#f472b6" stroke="#fff" strokeWidth="1.5" />
          <circle cx="16" cy="9.5" r="2" fill="#fbcfe8" />
          <rect x="8.5" y="18.5" width="15" height="4.2" rx="2" fill="#fdf2f8" stroke="#be185d" strokeWidth="1.2" />
        </g>
      );
  }
};
