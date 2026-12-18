import React, { useId } from 'react';

export const UpgradeItemArt: React.FC<{ itemId: string; className?: string }> = ({
  itemId,
  className = 'w-11 h-11',
}) => {
  const uid = useId().replace(/:/g, '');

  switch (itemId) {
    case 'upg_coffee_press':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={`${uid}-glass`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#94a3b8" stopOpacity="0.45" />
              <stop offset="100%" stopColor="#1e293b" stopOpacity="0.8" />
            </linearGradient>
          </defs>
          {/* Plunger knob & rod */}
          <circle cx="32" cy="10" r="3.5" fill="#fbbf24" stroke="#090d16" strokeWidth="1.5" />
          <line x1="32" y1="13" x2="32" y2="34" stroke="#cbd5e1" strokeWidth="2.4" />
          {/* Handle */}
          <path d="M44 22h5a5 5 0 0 1 5 5v14a5 5 0 0 1-5 5h-5" stroke="#94a3b8" strokeWidth="3.5" strokeLinecap="round" />
          {/* Carafe */}
          <rect x="20" y="18" width="24" height="35" rx="4" fill={`url(#${uid}-glass)`} stroke="#cbd5e1" strokeWidth="1.8" />
          {/* Dark coffee liquid */}
          <path d="M21 34h22v15a3 3 0 0 1-3 3H24a3 3 0 0 1-3-3V34Z" fill="#78350f" />
          <rect x="21" y="32" width="22" height="3.5" fill="#f59e0b" />
          {/* Lid & metal band */}
          <rect x="18" y="16" width="28" height="4.5" rx="2" fill="#e2e8f0" stroke="#090d16" strokeWidth="1.5" />
          <rect x="19" y="48" width="26" height="5" rx="2" fill="#94a3b8" stroke="#090d16" strokeWidth="1.5" />
          <line x1="25" y1="22" x2="25" y2="46" stroke="#fff" strokeOpacity="0.35" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );

    case 'upg_ergo_chair':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={`${uid}-seat`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#818cf8" />
              <stop offset="100%" stopColor="#312e81" />
            </linearGradient>
          </defs>
          {/* Base & casters */}
          <line x1="32" y1="44" x2="32" y2="54" stroke="#94a3b8" strokeWidth="4" />
          <path d="M18 55l14-4 14 4" stroke="#cbd5e1" strokeWidth="3" strokeLinecap="round" />
          <circle cx="17" cy="56" r="2.5" fill="#38bdf8" />
          <circle cx="32" cy="56" r="2.5" fill="#38bdf8" />
          <circle cx="47" cy="56" r="2.5" fill="#38bdf8" />
          {/* Backrest */}
          <rect x="20" y="10" width="24" height="28" rx="7" fill={`url(#${uid}-seat)`} stroke="#090d16" strokeWidth="2" />
          {/* Lumbar stripe */}
          <rect x="25" y="15" width="14" height="5" rx="2.5" fill="#c7d2fe" opacity="0.85" />
          <rect x="25" y="25" width="14" height="6" rx="3" fill="#4f46e5" stroke="#a5b4fc" strokeWidth="1.2" />
          {/* Armrests */}
          <path d="M14 31v10h6M50 31v10h-6" stroke="#94a3b8" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
          {/* Seat cushion */}
          <rect x="17" y="38" width="30" height="7" rx="3.5" fill="#4338ca" stroke="#090d16" strokeWidth="1.8" />
        </svg>
      );

    case 'upg_thermal_mug':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={`${uid}-mug`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#38bdf8" />
              <stop offset="55%" stopColor="#0284c7" />
              <stop offset="100%" stopColor="#0f172a" />
            </linearGradient>
          </defs>
          {/* Flip lid */}
          <rect x="22" y="10" width="20" height="6" rx="2.5" fill="#e2e8f0" stroke="#090d16" strokeWidth="1.6" />
          <rect x="27" y="8" width="10" height="3" rx="1.5" fill="#38bdf8" />
          {/* Tumbler body */}
          <path d="M20 16h24l-2.5 34a5 5 0 0 1-5 4.5h-9a5 5 0 0 1-5-4.5L20 16Z" fill={`url(#${uid}-mug)`} stroke="#090d16" strokeWidth="2" />
          {/* Grip sleeve */}
          <rect x="20.5" y="27" width="23" height="12" rx="2" fill="#0f172a" stroke="#7dd3fc" strokeOpacity="0.6" strokeWidth="1.4" />
          {/* Heat wave icon */}
          <path d="M28 36c0-2 2-2.5 2-4.5M32 36c0-2 2-2.5 2-4.5M36 36c0-2 2-2.5 2-4.5" stroke="#fbbf24" strokeWidth="1.8" strokeLinecap="round" />
          <path d="M24 20l1 29" stroke="#fff" strokeOpacity="0.3" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );

    case 'upg_ebike_tune':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          {/* Wheels */}
          <circle cx="17" cy="48" r="7" fill="#1e293b" stroke="#38bdf8" strokeWidth="2.5" />
          <circle cx="17" cy="48" r="2.5" fill="#e2e8f0" />
          <circle cx="48" cy="48" r="7" fill="#1e293b" stroke="#38bdf8" strokeWidth="2.5" />
          <circle cx="48" cy="48" r="2.5" fill="#e2e8f0" />
          {/* Deck */}
          <path d="M17 48h25l4-5" stroke="#6366f1" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M22 46h16" stroke="#38bdf8" strokeWidth="2" strokeLinecap="round" />
          {/* Steering stem */}
          <path d="M47 45L41 16h-7" stroke="#e2e8f0" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
          {/* Headlight glow */}
          <circle cx="44" cy="21" r="3" fill="#fef08a" />
          <path d="M47 21l9-3v6l-9-3Z" fill="#fde047" opacity="0.45" />
        </svg>
      );

    case 'upg_blue_light':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={`${uid}-lens`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#67e8f9" stopOpacity="0.85" />
              <stop offset="55%" stopColor="#6366f1" stopOpacity="0.55" />
              <stop offset="100%" stopColor="#1e1b4b" stopOpacity="0.9" />
            </linearGradient>
          </defs>
          {/* Temples */}
          <path d="M8 29l6-8h4M56 29l-6-8h-4" stroke="#94a3b8" strokeWidth="2.5" strokeLinecap="round" />
          {/* Left & Right lenses */}
          <rect x="8" y="26" width="21" height="16" rx="5" fill={`url(#${uid}-lens)`} stroke="#e2e8f0" strokeWidth="2.4" />
          <rect x="35" y="26" width="21" height="16" rx="5" fill={`url(#${uid}-lens)`} stroke="#e2e8f0" strokeWidth="2.4" />
          {/* Bridge */}
          <path d="M29 32c2-2 4-2 6 0" stroke="#e2e8f0" strokeWidth="2.6" strokeLinecap="round" />
          {/* Glare lines */}
          <path d="M13 38l8-9M40 38l8-9" stroke="#fff" strokeOpacity="0.55" strokeWidth="2.4" strokeLinecap="round" />
        </svg>
      );

    case 'upg_sleep_mask':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={`${uid}-mask`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#a78bfa" />
              <stop offset="55%" stopColor="#4f46e5" />
              <stop offset="100%" stopColor="#1e1b4b" />
            </linearGradient>
          </defs>
          {/* Strap */}
          <path d="M8 31h48" stroke="#6366f1" strokeWidth="4" strokeLinecap="round" opacity="0.55" />
          {/* Contoured mask */}
          <path d="M11 26c0-5 7-8 14-8 4 0 5 2 7 2s3-2 7-2c7 0 14 3 14 8v9c0 6-6 10-13 10-4 0-6-3-8-3s-4 3-8 3c-7 0-13-4-13-10v-9Z" fill={`url(#${uid}-mask)`} stroke="#c7d2fe" strokeWidth="2" />
          {/* Closed serene eyes */}
          <path d="M18 33c2 2.5 5 2.5 7 0M39 33c2 2.5 5 2.5 7 0" stroke="#e0e7ff" strokeWidth="2.2" strokeLinecap="round" />
          {/* Crescent moon */}
          <path d="M34 22a4 4 0 1 0 3 6.5A3 3 0 1 1 34 22Z" fill="#fde047" />
        </svg>
      );

    case 'terminal_pro':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          {/* Stand */}
          <path d="M26 52h12M32 45v7" stroke="#94a3b8" strokeWidth="3.2" strokeLinecap="round" />
          {/* Dual monitors */}
          <rect x="6" y="16" width="24" height="28" rx="3.5" fill="#0f172a" stroke="#6366f1" strokeWidth="2" />
          <rect x="34" y="16" width="24" height="28" rx="3.5" fill="#0f172a" stroke="#22d3ee" strokeWidth="2" />
          {/* Candles left */}
          <path d="M12 36v-8M18 38v-14M24 33v-10" stroke="#10b981" strokeWidth="3" strokeLinecap="round" />
          {/* Line chart right */}
          <path d="M38 35l5-6 4 3 7-9" stroke="#38bdf8" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="54" cy="23" r="2.2" fill="#34d399" />
        </svg>
      );

    case 'stress_shield':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={`${uid}-sh`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#38bdf8" />
              <stop offset="55%" stopColor="#0284c7" />
              <stop offset="100%" stopColor="#1e3a8a" />
            </linearGradient>
          </defs>
          <path d="M32 9l19 7v15c0 13-8 21-19 25-11-4-19-12-19-25V16l19-7Z" fill={`url(#${uid}-sh)`} stroke="#bae6fd" strokeWidth="2" />
          {/* Inner pulse / calm wave */}
          <path d="M19 33h7l3-8 5 14 3-6h8" stroke="#e0f2fe" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );

    case 'upg_alert_bot':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={`${uid}-bell`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#fde047" />
              <stop offset="60%" stopColor="#f59e0b" />
              <stop offset="100%" stopColor="#b45309" />
            </linearGradient>
          </defs>
          {/* Signal waves */}
          <path d="M12 24a18 18 0 0 1 6-10M52 24a18 18 0 0 0-6-10" stroke="#38bdf8" strokeWidth="2.4" strokeLinecap="round" />
          {/* Bell dome */}
          <path d="M32 13c-9 0-14 6-14 15v9l-4 5h36l-4-5v-9c0-9-5-15-14-15Z" fill={`url(#${uid}-bell)`} stroke="#090d16" strokeWidth="2" />
          {/* Clapper */}
          <circle cx="32" cy="47" r="4.5" fill="#fbbf24" stroke="#090d16" strokeWidth="1.8" />
          {/* Live ping dot */}
          <circle cx="44" cy="18" r="5" fill="#10b981" stroke="#090d16" strokeWidth="1.6" />
        </svg>
      );

    case 'upg_news_feed':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <rect x="10" y="13" width="44" height="38" rx="5" fill="#0f172a" stroke="#818cf8" strokeWidth="2" />
          <rect x="15" y="18" width="34" height="7" rx="2" fill="#4f46e5" />
          <rect x="15" y="29" width="15" height="16" rx="2" fill="#1e293b" stroke="#38bdf8" strokeWidth="1.4" />
          <path d="M18 41l3-4 3 2 4-5" stroke="#34d399" strokeWidth="2" strokeLinecap="round" />
          <path d="M34 31h14M34 37h14M34 43h10" stroke="#cbd5e1" strokeWidth="2.4" strokeLinecap="round" />
        </svg>
      );

    case 'upg_p2p_trust':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <rect x="24" y="12" width="16" height="7" rx="2.5" stroke="#cbd5e1" strokeWidth="2.4" />
          <rect x="10" y="19" width="44" height="33" rx="6" fill="#0f172a" stroke="#34d399" strokeWidth="2.2" />
          <rect x="28" y="27" width="8" height="18" rx="2" fill="#10b981" />
          <rect x="23" y="32" width="18" height="8" rx="2" fill="#10b981" />
        </svg>
      );

    case 'upg_night_routine':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <circle cx="32" cy="32" r="23" fill="#0f172a" stroke="#6366f1" strokeWidth="2" />
          <path d="M36 16a14 14 0 1 0 11 22A11 11 0 1 1 36 16Z" fill="#fde047" />
          <circle cx="44" cy="21" r="2" fill="#e0e7ff" />
          <circle cx="48" cy="28" r="1.4" fill="#a5b4fc" />
          <circle cx="22" cy="20" r="1.5" fill="#e0e7ff" />
        </svg>
      );

    case 'upg_quant_script':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <rect x="9" y="13" width="46" height="38" rx="6" fill="#0f172a" stroke="#a78bfa" strokeWidth="2" />
          <path d="M24 24l-8 8 8 8M40 24l8 8-8 8M35 22l-6 20" stroke="#34d399" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );

    case 'upg_low_latency':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <rect x="10" y="14" width="44" height="13" rx="3.5" fill="#1e293b" stroke="#38bdf8" strokeWidth="1.8" />
          <rect x="10" y="37" width="44" height="13" rx="3.5" fill="#1e293b" stroke="#6366f1" strokeWidth="1.8" />
          <circle cx="17" cy="20.5" r="2.2" fill="#34d399" />
          <circle cx="17" cy="43.5" r="2.2" fill="#38bdf8" />
          <path d="M35 16L25 33h8l-3 16 13-18h-8l0-15Z" fill="#facc15" stroke="#090d16" strokeWidth="1.6" strokeLinejoin="round" />
        </svg>
      );

    case 'upg_meditation':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <circle cx="32" cy="32" r="21" fill="#0f172a" stroke="#22d3ee" strokeWidth="2.2" />
          <circle cx="32" cy="32" r="14" stroke="#6366f1" strokeWidth="1.8" strokeDasharray="3 3" />
          <path d="M32 20v12l8 5" stroke="#fde047" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="32" cy="32" r="3" fill="#22d3ee" />
        </svg>
      );

    case 'upg_fee_opt':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <rect x="11" y="35" width="9" height="17" rx="2.5" fill="#6366f1" />
          <rect x="24" y="27" width="9" height="25" rx="2.5" fill="#38bdf8" />
          <rect x="37" y="18" width="9" height="34" rx="2.5" fill="#10b981" />
          <circle cx="48" cy="18" r="9" fill="#f59e0b" stroke="#090d16" strokeWidth="1.8" />
          <text x="48" y="22" textAnchor="middle" fill="#090d16" fontSize="11" fontWeight="900">%</text>
        </svg>
      );

    case 'upg_mentor_notes':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <rect x="14" y="10" width="36" height="44" rx="4.5" fill="#1e3a8a" stroke="#60a5fa" strokeWidth="2" />
          <rect x="14" y="10" width="8" height="44" rx="2" fill="#1d4ed8" />
          <path d="M27 36l5-7 4 4 7-9" stroke="#fde047" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M27 44h16" stroke="#93c5fd" strokeWidth="2.2" strokeLinecap="round" />
          <path d="M40 10v11l3-2.5 3 2.5V10" fill="#f59e0b" />
        </svg>
      );

    case 'upg_pro_desk':
    default:
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          {/* Triple panoramic rig */}
          <rect x="5" y="15" width="15" height="24" rx="3" fill="#0f172a" stroke="#818cf8" strokeWidth="1.8" />
          <rect x="22" y="12" width="20" height="28" rx="3.5" fill="#0f172a" stroke="#34d399" strokeWidth="2.2" />
          <rect x="44" y="15" width="15" height="24" rx="3" fill="#0f172a" stroke="#38bdf8" strokeWidth="1.8" />
          {/* Chart inside main screen */}
          <path d="M25 32l4-5 3 3 6-9" stroke="#34d399" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          {/* Console deck */}
          <rect x="10" y="45" width="44" height="8" rx="3" fill="#1e293b" stroke="#fbbf24" strokeWidth="1.6" />
          <circle cx="18" cy="49" r="2" fill="#38bdf8" />
          <circle cx="25" cy="49" r="2" fill="#34d399" />
          <rect x="31" y="47.5" width="17" height="3" rx="1.5" fill="#818cf8" />
        </svg>
      );
  }
};
