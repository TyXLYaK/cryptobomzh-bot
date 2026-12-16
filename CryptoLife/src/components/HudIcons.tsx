import React, { useId } from 'react';

interface HudIconProps {
  className?: string;
}

/**
 * Custom filled cartoon-terminal HUD icons matching ShopItemArt & CoinIcon:
 * - EnergyIcon: golden-amber lightning bolt with dark contour (contrasts sharply with emerald fill bar)
 * - MentalIcon: rose-pink brain emblem with dark contour (contrasts sharply with sky-blue calm bar)
 * - StarHudIcon: golden 5-point star for Stars balance
 * - MedalHudIcon: ribbon + golden medal for season medals
 */
export const EnergyIcon: React.FC<HudIconProps> = ({ className = 'w-3.5 h-3.5' }) => {
  const uid = useId().replace(/:/g, '');
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <defs>
        <linearGradient id={`${uid}-bolt`} x1="4" y1="2" x2="19" y2="22" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#fef08a" />
          <stop offset="50%" stopColor="#facc15" />
          <stop offset="100%" stopColor="#ea580c" />
        </linearGradient>
      </defs>
      <path
        d="M13.6 2.2 4.8 13.1c-.4.5-.1 1.2.6 1.2h5.2l-1.5 7.1c-.15.7.72 1.16 1.18.62L19.2 10.9c.4-.5.1-1.2-.6-1.2h-5.1l1.3-6.9c.14-.68-.74-1.14-1.2-.6Z"
        fill={`url(#${uid}-bolt)`}
        stroke="#090d16"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path
        d="M12.7 5.2 8.2 11.2h3.4"
        stroke="#fffbeb"
        strokeOpacity="0.65"
        strokeWidth="1.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
};

export const MentalIcon: React.FC<HudIconProps> = ({ className = 'w-3.5 h-3.5' }) => {
  const uid = useId().replace(/:/g, '');
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <defs>
        <linearGradient id={`${uid}-brain`} x1="4" y1="3" x2="20" y2="21" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#fbcfe8" />
          <stop offset="52%" stopColor="#f472b6" />
          <stop offset="100%" stopColor="#db2777" />
        </linearGradient>
      </defs>
      {/* Left & right brain hemispheres */}
      <path
        d="M12 5.2C11.4 3.7 9.6 3 8.1 3.7 6.8 4.3 6 5.6 6.1 7 4.4 7.5 3.3 9.1 3.5 10.9c.1 1 .6 1.9 1.4 2.5-.6 1.1-.6 2.5.2 3.6.9 1.2 2.4 1.7 3.8 1.4.6 1 1.8 1.6 3.1 1.6s2.5-.6 3.1-1.6c1.4.3 2.9-.2 3.8-1.4.8-1.1.8-2.5.2-3.6.8-.6 1.3-1.5 1.4-2.5.2-1.8-.9-3.4-2.6-3.9.1-1.4-.7-2.7-2-3.3-1.5-.7-3.3 0-3.9 1.5Z"
        fill={`url(#${uid}-brain)`}
        stroke="#090d16"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      {/* Center seam + subtle gyrus folds */}
      <path d="M12 5.4v14.1" stroke="#831843" strokeWidth="1.25" strokeLinecap="round" />
      <path
        d="M8.8 7.6c-1.1.2-1.8 1-1.7 2 .1.8.8 1.4 1.6 1.4M8.5 13.8c-1.1.1-1.8.9-1.7 1.8.1.7.7 1.3 1.5 1.3"
        stroke="#831843"
        strokeWidth="1.15"
        strokeLinecap="round"
      />
      <path
        d="M15.2 7.6c1.1.2 1.8 1 1.7 2-.1.8-.8 1.4-1.6 1.4M15.5 13.8c1.1.1 1.8.9 1.7 1.8-.1.7-.7 1.3-1.5 1.3"
        stroke="#831843"
        strokeWidth="1.15"
        strokeLinecap="round"
      />
      {/* Highlight */}
      <path d="M7.6 5.6c.6-.5 1.4-.7 2.1-.5" stroke="#fff1f2" strokeOpacity="0.65" strokeWidth="1.1" strokeLinecap="round" />
    </svg>
  );
};

export const StarHudIcon: React.FC<HudIconProps> = ({ className = 'w-3.5 h-3.5' }) => {
  const uid = useId().replace(/:/g, '');
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <defs>
        <linearGradient id={`${uid}-star`} x1="4" y1="2" x2="20" y2="21" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#fef08a" />
          <stop offset="50%" stopColor="#fbbf24" />
          <stop offset="100%" stopColor="#d97706" />
        </linearGradient>
      </defs>
      <path
        d="m12 2.4 2.86 5.8 6.4.93-4.63 4.51 1.09 6.37L12 17l-5.72 3.01 1.09-6.37L2.74 9.13l6.4-.93L12 2.4Z"
        fill={`url(#${uid}-star)`}
        stroke="#090d16"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
    </svg>
  );
};

export const MedalHudIcon: React.FC<HudIconProps> = ({ className = 'w-3.5 h-3.5' }) => {
  const uid = useId().replace(/:/g, '');
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <defs>
        <linearGradient id={`${uid}-medal`} x1="6" y1="9" x2="18" y2="22" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#fef08a" />
          <stop offset="55%" stopColor="#f59e0b" />
          <stop offset="100%" stopColor="#b45309" />
        </linearGradient>
      </defs>
      <path d="M8 2.5h3.4L12 9.5H9.2L8 2.5Z" fill="#ef4444" stroke="#090d16" strokeWidth="1.2" strokeLinejoin="round" />
      <path d="M16 2.5h-3.4L12 9.5h2.8L16 2.5Z" fill="#3b82f6" stroke="#090d16" strokeWidth="1.2" strokeLinejoin="round" />
      <circle cx="12" cy="15" r="6.2" fill={`url(#${uid}-medal)`} stroke="#090d16" strokeWidth="1.5" />
      <circle cx="12" cy="15" r="3.4" fill="#fde68a" fillOpacity="0.45" />
    </svg>
  );
};

export const CashHudIcon: React.FC<HudIconProps> = ({ className = 'w-3.5 h-3.5' }) => {
  const uid = useId().replace(/:/g, '');
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <defs>
        <linearGradient id={`${uid}-bill`} x1="2" y1="5" x2="22" y2="19" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#86efac" />
          <stop offset="50%" stopColor="#22c55e" />
          <stop offset="100%" stopColor="#15803d" />
        </linearGradient>
      </defs>
      <rect
        x="2.2"
        y="5.2"
        width="19.6"
        height="13.6"
        rx="2.8"
        fill={`url(#${uid}-bill)`}
        stroke="#090d16"
        strokeWidth="1.5"
      />
      <rect
        x="4.8"
        y="7.6"
        width="14.4"
        height="8.8"
        rx="1.2"
        stroke="#dcfce7"
        strokeOpacity="0.55"
        strokeWidth="1"
      />
      <circle cx="12" cy="12" r="2.8" fill="#14532d" fillOpacity="0.55" stroke="#ecfdf5" strokeWidth="1.1" />
      <path d="M12 10.3v3.4" stroke="#ecfdf5" strokeWidth="1.2" strokeLinecap="round" />
    </svg>
  );
};

