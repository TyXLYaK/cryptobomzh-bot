import React, { useId } from 'react';
import type { MinigameId, SideJobId } from '../types/game';

interface ArtProps {
  className?: string;
}

/**
 * Custom layered vector illustrations for Shop (Consumables, Upgrades, Clothes),
 * Side Jobs, and Minigames — matching VehicleArt's dark-terminal cartoon style.
 * Zero bitmap weight, razor-sharp at any DPI, and unique gradient IDs via useId().
 */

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

export const SideJobArt: React.FC<{ jobId: SideJobId; className?: string }> = ({
  jobId,
  className = 'w-9 h-9',
}) => {
  const uid = useId().replace(/:/g, '');

  switch (jobId) {
    case 'dogwalk':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={`${uid}-dog`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#fde047" />
              <stop offset="100%" stopColor="#d97706" />
            </linearGradient>
          </defs>
          {/* Ears */}
          <path d="M16 26l4-13 10 9M48 26l-4-13-10 9" fill="#d97706" stroke="#090d16" strokeWidth="2" strokeLinejoin="round" />
          {/* Shiba head */}
          <ellipse cx="32" cy="35" rx="18" ry="15" fill={`url(#${uid}-dog)`} stroke="#090d16" strokeWidth="2" />
          {/* Cream cheeks */}
          <ellipse cx="32" cy="40" rx="13" ry="8" fill="#fef3c7" />
          {/* Eyes & nose */}
          <circle cx="25" cy="32" r="2.4" fill="#0f172a" />
          <circle cx="39" cy="32" r="2.4" fill="#0f172a" />
          <ellipse cx="32" cy="38" rx="3.2" ry="2.2" fill="#0f172a" />
          {/* Red collar + tag */}
          <path d="M20 48c4 3 20 3 24 0" stroke="#ef4444" strokeWidth="4" strokeLinecap="round" />
          <circle cx="32" cy="52" r="3" fill="#fde047" stroke="#090d16" strokeWidth="1.2" />
        </svg>
      );

    case 'courier':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          {/* Speed lines */}
          <path d="M6 25h10M8 33h8" stroke="#38bdf8" strokeWidth="2.4" strokeLinecap="round" />
          {/* Delivery thermal box */}
          <rect x="18" y="13" width="28" height="28" rx="5" fill="#0284c7" stroke="#7dd3fc" strokeWidth="2" />
          <path d="M18 22h28" stroke="#38bdf8" strokeWidth="2.5" />
          {/* Lightning delivery mark */}
          <path d="M34 25l-6 8h5l-1 6 6-8h-5l1-6Z" fill="#fde047" />
          {/* Wheels */}
          <circle cx="22" cy="49" r="6" fill="#0f172a" stroke="#38bdf8" strokeWidth="2.5" />
          <circle cx="44" cy="49" r="6" fill="#0f172a" stroke="#38bdf8" strokeWidth="2.5" />
        </svg>
      );

    case 'barista':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          {/* Espresso portafilter pouring */}
          <rect x="24" y="10" width="16" height="8" rx="2.5" fill="#cbd5e1" stroke="#090d16" strokeWidth="1.8" />
          <line x1="40" y1="14" x2="54" y2="14" stroke="#f59e0b" strokeWidth="4.5" strokeLinecap="round" />
          {/* Golden stream */}
          <path d="M32 18v12" stroke="#fbbf24" strokeWidth="3.5" strokeLinecap="round" />
          {/* Cup */}
          <path d="M18 30h28l-3 18a5 5 0 0 1-5 4H26a5 5 0 0 1-5-4l-3-18Z" fill="#f97316" stroke="#090d16" strokeWidth="2" />
          <path d="M45 34h4a4.5 4.5 0 0 1 0 9h-4.5" stroke="#fb923c" strokeWidth="3.2" strokeLinecap="round" />
          <ellipse cx="32" cy="30" rx="14" ry="3.5" fill="#78350f" stroke="#fde68a" strokeWidth="1.5" />
        </svg>
      );

    case 'promo':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          {/* Megaphone */}
          <path d="M14 27h10l20-12v32L24 35H14a4 4 0 0 1-4-4v0a4 4 0 0 1 4-4Z" fill="#c026d3" stroke="#f0abfc" strokeWidth="2" strokeLinejoin="round" />
          <path d="M19 35l4 13h6l-3-13" fill="#4c1d95" stroke="#c084fc" strokeWidth="1.8" strokeLinejoin="round" />
          {/* Sound waves */}
          <path d="M49 23c3 3 3 13 0 16M54 18c5 5 5 21 0 26" stroke="#fde047" strokeWidth="2.6" strokeLinecap="round" />
        </svg>
      );

    case 'loader':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          {/* Heavy reinforced cargo crate */}
          <rect x="12" y="14" width="40" height="36" rx="4" fill="#312e81" stroke="#818cf8" strokeWidth="2.2" />
          <path d="M12 24h40M12 40h40" stroke="#6366f1" strokeWidth="2" />
          <path d="M22 24v16M42 24v16" stroke="#818cf8" strokeWidth="2" />
          {/* Caution tape */}
          <rect x="24" y="28" width="16" height="8" rx="1.5" fill="#f59e0b" />
          <path d="M27 36l3-8M33 36l3-8" stroke="#090d16" strokeWidth="2" />
        </svg>
      );

    case 'qa_test':
    default:
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          {/* Terminal laptop + bug check */}
          <rect x="10" y="13" width="44" height="30" rx="4" fill="#0f172a" stroke="#34d399" strokeWidth="2" />
          <path d="M6 47h52" stroke="#94a3b8" strokeWidth="4" strokeLinecap="round" />
          {/* Code lines */}
          <path d="M17 22h12M17 28h18M17 34h10" stroke="#38bdf8" strokeWidth="2.4" strokeLinecap="round" />
          {/* Verified green check badge */}
          <circle cx="43" cy="31" r="8" fill="#10b981" stroke="#090d16" strokeWidth="1.8" />
          <path d="M39 31l3 3 5-6" stroke="#090d16" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
  }
};

export const MinigameTabIcon: React.FC<{ game: MinigameId; className?: string }> = ({
  game,
  className = 'w-5 h-5 shrink-0',
}) => {
  switch (game) {
    case 'mafia':
      return (
        <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
          {/* Noir fedora + crimson mask */}
          <path d="M5 14h22" stroke="#f43f5e" strokeWidth="2.4" strokeLinecap="round" />
          <path d="M9 14l2-7h10l2 7" fill="#1e1b4b" stroke="#fda4af" strokeWidth="1.6" strokeLinejoin="round" />
          <path d="M7 17c4 2 14 2 18 0l-1 5c-4 3-12 3-16 0l-1-5Z" fill="#e11d48" stroke="#090d16" strokeWidth="1.4" />
          <circle cx="12.5" cy="20" r="1.7" fill="#fff" />
          <circle cx="19.5" cy="20" r="1.7" fill="#fff" />
        </svg>
      );
    case 'battleship':
      return (
        <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
          {/* Tactical naval sonar crosshair */}
          <circle cx="16" cy="16" r="11" fill="#0c4a6e" stroke="#38bdf8" strokeWidth="2" />
          <circle cx="16" cy="16" r="5.5" stroke="#7dd3fc" strokeWidth="1.4" strokeDasharray="2 2" />
          <path d="M16 3v5M16 24v5M3 16h5M24 16h5" stroke="#38bdf8" strokeWidth="2" strokeLinecap="round" />
          <path d="M16 16l6-6" stroke="#34d399" strokeWidth="2" strokeLinecap="round" />
          <circle cx="16" cy="16" r="2" fill="#34d399" />
        </svg>
      );
    case 'race':
    default:
      return (
        <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
          {/* Checkered Grand Prix racing flag + emerald speed arc */}
          <path d="M8 26V7" stroke="#e2e8f0" strokeWidth="2.4" strokeLinecap="round" />
          <path d="M9 8h16l-3 5 3 5H9V8Z" fill="#10b981" stroke="#fde047" strokeWidth="1.5" strokeLinejoin="round" />
          <rect x="11" y="9.5" width="3.5" height="3.5" fill="#090d16" />
          <rect x="18" y="9.5" width="3.5" height="3.5" fill="#090d16" />
          <rect x="14.5" y="13" width="3.5" height="3.5" fill="#090d16" />
        </svg>
      );
  }
};
