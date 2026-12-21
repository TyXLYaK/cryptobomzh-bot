import React, { useId } from 'react';

interface HudIconProps {
  className?: string;
}

/**
 * Custom filled cartoon-terminal HUD icons matching ShopItemArt & CoinIcon:
 * - EnergyIcon: golden-amber lightning bolt with dark contour (contrasts sharply with emerald fill bar)
 * - MentalIcon: classic 🧠 emoji matching the profile/HUD bar across all screens
 * - StarHudIcon: golden 5-point star for Stars balance
 * - MedalHudIcon: ribbon + golden medal for season medals
 */
export const EnergyIcon: React.FC<HudIconProps> = ({ className = 'w-4 h-4' }) => {
  const uid = useId().replace(/:/g, '');
  return (
    <svg viewBox="2.5 0.5 19 23" fill="none" className={className} aria-hidden="true">
      <defs>
        <linearGradient id={`${uid}-bolt`} x1="4" y1="1" x2="20" y2="23" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#fef08a" />
          <stop offset="48%" stopColor="#facc15" />
          <stop offset="100%" stopColor="#ea580c" />
        </linearGradient>
      </defs>
      <path
        d="M14.2 1.2 3.1 13.4c-.5.55-.1 1.45.65 1.45h6.1l-2.05 7.45c-.22.78.75 1.32 1.28.72L20.9 10.6c.5-.55.1-1.45-.65-1.45h-5.95l1.85-7.25c.2-.76-.75-1.28-1.25-.7Z"
        fill={`url(#${uid}-bolt)`}
        stroke="#090d16"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      <path
        d="M13.2 4.6 7.1 11.9h4.1"
        stroke="#fffbeb"
        strokeOpacity="0.72"
        strokeWidth="1.3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
};

export const MentalIcon: React.FC<HudIconProps> = ({ className = 'w-3.5 h-3.5' }) => {
  const sizeClass = className.includes('sm:w-4')
    ? 'text-[13px] sm:text-[15px]'
    : className.includes('w-4')
      ? 'text-[15px]'
      : className.includes('sm:w-3.5')
        ? 'text-[11px] sm:text-[13px]'
        : className.includes('w-3.5')
          ? 'text-[13px]'
          : className.includes('w-3')
            ? 'text-[11px]'
            : 'text-[13px]';
  return (
    <span
      className={`inline-flex items-center justify-center leading-none select-none ${sizeClass} ${className}`}
      aria-hidden="true"
    >
      🧠
    </span>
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

