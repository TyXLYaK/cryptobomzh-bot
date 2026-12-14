import React, { useId } from 'react';
import type { AvatarRarity } from '../types/game';

/**
 * High-detail luxury vector portraits for all 9 Stars collector avatars.
 * Intentionally crafted with radiant energy backdrops, metallic rarity inner bevels,
 * multi-layer depth lighting, and starlight glints so paid avatars stand out sharply
 * from the simpler flat-shaded free starter avatars.
 */
export const PremiumAvatarArt: React.FC<{
  avatarId: string;
  rarity: AvatarRarity;
  className?: string;
}> = ({ avatarId, rarity, className = 'w-full h-full' }) => {
  const uid = useId().replace(/:/g, '');

  const rimColor =
    rarity === 'mythic'
      ? '#fda4af'
      : rarity === 'legend'
        ? '#fde047'
        : rarity === 'epic'
          ? '#e879f9'
          : '#38bdf8';

  const rimGlow =
    rarity === 'mythic'
      ? '#f43f5e'
      : rarity === 'legend'
        ? '#f59e0b'
        : rarity === 'epic'
          ? '#a855f7'
          : '#0ea5e9';

  const frameOverlay = (
    <>
      {/* Subtle holographic diagonal sheen */}
      <path d="M-8 14L24 -8L34 -8L-8 24Z" fill="#fff" opacity="0.12" />
      <path d="M36 72L72 36L72 46L46 72Z" fill={rimColor} opacity="0.14" />
      {/* Inner metallic rarity bevel */}
      <rect
        x="1.5"
        y="1.5"
        width="61"
        height="61"
        rx="10"
        fill="none"
        stroke={rimColor}
        strokeOpacity="0.65"
        strokeWidth="1.6"
      />
      {(rarity === 'epic' || rarity === 'legend' || rarity === 'mythic') && (
        <>
          {/* Corner prestige sparkles */}
          <path d="M54 8l1.2 3.2L58.4 12.4l-3.2 1.2L54 16.8l-1.2-3.2-3.2-1.2 3.2-1.2L54 8Z" fill="#fff" opacity="0.9" />
          <circle cx="10" cy="54" r="1.4" fill={rimColor} opacity="0.85" />
        </>
      )}
    </>
  );

  const renderCanvas = (c1: string, c2: string, aura: string, body: React.ReactNode) => (
    <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
      <defs>
        <radialGradient id={`${uid}-bg`} cx="50%" cy="38%" r="68%">
          <stop offset="0%" stopColor={aura} />
          <stop offset="48%" stopColor={c1} />
          <stop offset="100%" stopColor={c2} />
        </radialGradient>
        <radialGradient id={`${uid}-glow`} cx="50%" cy="46%" r="48%">
          <stop offset="0%" stopColor={rimGlow} stopOpacity="0.48" />
          <stop offset="100%" stopColor={rimGlow} stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="64" height="64" fill={`url(#${uid}-bg)`} />
      <circle cx="32" cy="30" r="28" fill={`url(#${uid}-glow)`} />
      {/* Prestige sunburst rays */}
      <g stroke={rimColor} strokeOpacity="0.16" strokeWidth="1.4">
        <line x1="32" y1="30" x2="32" y2="2" />
        <line x1="32" y1="30" x2="58" y2="8" />
        <line x1="32" y1="30" x2="62" y2="30" />
        <line x1="32" y1="30" x2="6" y2="8" />
        <line x1="32" y1="30" x2="2" y2="30" />
      </g>
      {body}
      {frameOverlay}
    </svg>
  );

  switch (avatarId) {
    case 'av_star_diamond_hands':
      return renderCanvas(
        '#0c4a6e',
        '#040914',
        '#0284c7',
        <g>
          {/* Energy arcs */}
          <path d="M10 38l7-5-3-5M54 38l-7-5 3-5" stroke="#7dd3fc" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          {/* Crystalline faceted diamond */}
          <polygon points="32,10 50,24 32,54 14,24" fill="#38bdf8" stroke="#e0f2fe" strokeWidth="1.8" strokeLinejoin="round" />
          <polygon points="32,10 42,24 32,54 22,24" fill="#7dd3fc" opacity="0.85" />
          <polygon points="32,10 22,24 14,24" fill="#bae6fd" />
          <polygon points="32,10 50,24 42,24" fill="#0ea5e9" />
          <polygon points="22,24 42,24 32,54" fill="#e0f2fe" opacity="0.45" />
          <line x1="14" y1="24" x2="50" y2="24" stroke="#fff" strokeWidth="1.4" opacity="0.85" />
          {/* Gleaming crest highlight */}
          <path d="M22 15l1.5 3.5 3.5 1.5-3.5 1.5L22 25l-1.5-3.5L17 20l3.5-1.5L22 15Z" fill="#fff" />
        </g>
      );

    case 'av_star_street_wolf':
      return renderCanvas(
        '#1e293b',
        '#060a14',
        '#1d4ed8',
        <g>
          {/* Neon cyber collar */}
          <path d="M14 58c4-9 32-9 36 0" fill="#0f172a" stroke="#38bdf8" strokeWidth="2.2" />
          {/* Sharp wolf ears */}
          <path d="M14 28L17 10l12 11M50 28L47 10L35 21" fill="#475569" stroke="#e2e8f0" strokeWidth="1.8" strokeLinejoin="round" />
          <path d="M18 24l1.5-8 6 5.5M46 24l-1.5-8-6 5.5" fill="#38bdf8" opacity="0.65" />
          {/* Wolf angular muzzle & mane */}
          <path d="M12 31l4-10 16-4 16 4 4 10-7 16-13 8-13-8-7-16Z" fill="#334155" stroke="#94a3b8" strokeWidth="1.8" strokeLinejoin="round" />
          <path d="M20 38l12 16 12-16-6-4H26l-6 4Z" fill="#cbd5e1" />
          {/* Glowing electric eyes */}
          <path d="M19 30l9 3-7 2.5L19 30Z" fill="#38bdf8" />
          <path d="M45 30l-9 3 7 2.5L45 30Z" fill="#38bdf8" />
          <circle cx="24" cy="32.5" r="1.3" fill="#fff" />
          <circle cx="40" cy="32.5" r="1.3" fill="#fff" />
          {/* Nose & fangs */}
          <path d="M28 42h8l-4 4.5-4-4.5Z" fill="#0f172a" />
          <path d="M26 48l2 3 2-2.5M38 48l-2 3-2-2.5" stroke="#fff" strokeWidth="1.5" strokeLinecap="round" />
        </g>
      );

    case 'av_star_bull_fire':
      return renderCanvas(
        '#7c2d12',
        '#140507',
        '#dc2626',
        <g>
          {/* Blazing flame mane */}
          <path d="M12 44c-3-12 4-24 12-28 0 6 4 7 8 1 4 6 8 5 8-1 8 4 15 16 12 28-4 8-11 13-20 13s-16-5-20-13Z" fill="#f97316" opacity="0.85" />
          <path d="M18 46c-2-9 3-17 9-20 2 5 5 5 5-2 4 5 7 4 9 1 5 4 8 12 5 21-3 6-8 9-14 9s-11-3-14-9Z" fill="#fde047" opacity="0.7" />
          {/* Armored liquidator visor helmet */}
          <path d="M19 29c0-8 6-13 13-13s13 5 13 13v13l-13 10-13-10V29Z" fill="#18181b" stroke="#fb923c" strokeWidth="2" />
          {/* Fiery horns */}
          <path d="M19 25c-7-2-10-8-8-14 3 5 7 6 12 7" fill="#fde047" stroke="#b45309" strokeWidth="1.5" />
          <path d="M45 25c7-2 10-8 8-14-3 5-7 6-12 7" fill="#fde047" stroke="#b45309" strokeWidth="1.5" />
          {/* Glowing magma visor */}
          <path d="M21 31h22l-3 6H24l-3-6Z" fill="#ef4444" stroke="#fef08a" strokeWidth="1.4" />
          <path d="M25 34h14" stroke="#fef08a" strokeWidth="2" strokeLinecap="round" />
        </g>
      );

    case 'av_star_degen_ape':
      return renderCanvas(
        '#581c87',
        '#0c0518',
        '#c026d3',
        <g>
          {/* Gold chain collar */}
          <path d="M14 58c4-8 32-8 36 0" fill="#1e1b4b" stroke="#fbbf24" strokeWidth="2.8" strokeDasharray="3 2" />
          {/* Ears */}
          <circle cx="13" cy="34" r="6" fill="#4c1d95" stroke="#e879f9" strokeWidth="1.6" />
          <circle cx="51" cy="34" r="6" fill="#4c1d95" stroke="#e879f9" strokeWidth="1.6" />
          {/* Ape head */}
          <ellipse cx="32" cy="35" rx="18" ry="18" fill="#3b0764" stroke="#f0abfc" strokeWidth="1.8" />
          {/* Muzzle */}
          <ellipse cx="32" cy="43" rx="13" ry="9" fill="#d8b4fe" stroke="#581c87" strokeWidth="1.5" />
          {/* Crown cap */}
          <path d="M20 20l4-9 8 5 8-5 4 9H20Z" fill="#facc15" stroke="#090d16" strokeWidth="1.6" strokeLinejoin="round" />
          {/* Neon laser shades */}
          <rect x="16" y="27" width="32" height="9" rx="3" fill="#090d16" stroke="#38bdf8" strokeWidth="1.8" />
          <path d="M19 31.5h11M34 31.5h11" stroke="#e879f9" strokeWidth="2.8" strokeLinecap="round" />
          {/* Smirk */}
          <path d="M25 45c4 3 10 3 14 0" stroke="#3b0764" strokeWidth="2.4" strokeLinecap="round" />
        </g>
      );

    case 'av_star_quantum_owl':
      return renderCanvas(
        '#1e1b4b',
        '#040914',
        '#0e7490',
        <g>
          {/* Astral orbital rings */}
          <ellipse cx="32" cy="32" rx="26" ry="11" transform="rotate(-24 32 32)" stroke="#22d3ee" strokeOpacity="0.45" strokeWidth="1.4" />
          <ellipse cx="32" cy="32" rx="26" ry="11" transform="rotate(24 32 32)" stroke="#818cf8" strokeOpacity="0.45" strokeWidth="1.4" />
          {/* Owl ear tufts */}
          <path d="M16 24l-2-12 12 7M48 24l2-12-12 7" fill="#4f46e5" stroke="#a5b4fc" strokeWidth="1.6" strokeLinejoin="round" />
          {/* Owl head */}
          <ellipse cx="32" cy="35" rx="17" ry="17" fill="#312e81" stroke="#67e8f9" strokeWidth="1.8" />
          {/* Luminous eyes */}
          <circle cx="24" cy="32" r="6.5" fill="#0f172a" stroke="#22d3ee" strokeWidth="2" />
          <circle cx="40" cy="32" r="6.5" fill="#0f172a" stroke="#22d3ee" strokeWidth="2" />
          <circle cx="24" cy="32" r="3.2" fill="#67e8f9" />
          <circle cx="40" cy="32" r="3.2" fill="#67e8f9" />
          <circle cx="25" cy="31" r="1.2" fill="#fff" />
          <circle cx="41" cy="31" r="1.2" fill="#fff" />
          {/* Golden beak */}
          <path d="M29 38h6l-3 6-3-6Z" fill="#fbbf24" stroke="#090d16" strokeWidth="1.3" />
          {/* Forehead quantum diamond */}
          <path d="M32 18l3 4-3 4-3-4 3-4Z" fill="#fde047" />
        </g>
      );

    case 'av_star_vip_cat':
      return renderCanvas(
        '#78350f',
        '#0c0a09',
        '#d97706',
        <g>
          {/* Tuxedo shoulders + bow tie */}
          <path d="M12 63c3-10 10-14 20-14s17 4 20 14H12Z" fill="#090d16" stroke="#fbbf24" strokeWidth="1.6" />
          <path d="M26 51l6 3 6-3v5l-6-3-6 3v-5Z" fill="#f59e0b" />
          {/* Cat ears */}
          <path d="M15 28l3-15 11 9M49 28l-3-15-11 9" fill="#f59e0b" stroke="#090d16" strokeWidth="1.8" strokeLinejoin="round" />
          <path d="M19 24l1.5-7 5.5 4.5M45 24l-1.5-7-5.5 4.5" fill="#fef3c7" />
          {/* Cat head */}
          <ellipse cx="32" cy="34" rx="18" ry="15" fill="#fbbf24" stroke="#090d16" strokeWidth="2" />
          <ellipse cx="32" cy="40" rx="11" ry="7" fill="#fef3c7" />
          {/* Top hat */}
          <rect x="21" y="9" width="22" height="10" rx="2" fill="#0f172a" stroke="#fde047" strokeWidth="1.5" />
          <rect x="16" y="17" width="32" height="3.5" rx="1.5" fill="#fbbf24" />
          {/* Smug emerald eyes + golden monocle */}
          <ellipse cx="25" cy="33" rx="2.8" ry="2.2" fill="#059669" />
          <ellipse cx="39" cy="33" rx="2.8" ry="2.2" fill="#059669" />
          <circle cx="39" cy="33" r="6" fill="#38bdf8" fillOpacity="0.18" stroke="#fde047" strokeWidth="1.8" />
          <path d="M45 35c2 5 2 10 0 15" stroke="#fde047" strokeWidth="1.2" strokeDasharray="2 1.5" />
          {/* Smirk */}
          <path d="M29 39h6l-3 2.8-3-2.8Z" fill="#be185d" />
          <path d="M27 43c3 2.5 7 2.5 10 0" stroke="#0f172a" strokeWidth="1.8" strokeLinecap="round" />
        </g>
      );

    case 'av_star_cyber_samurai':
      return renderCanvas(
        '#881337',
        '#090512',
        '#e11d48',
        <g>
          {/* Glowing crossed neon katana behind */}
          <path d="M9 54L54 10" stroke="#38bdf8" strokeWidth="3" strokeLinecap="round" />
          <path d="M55 54L10 10" stroke="#f43f5e" strokeWidth="3" strokeLinecap="round" />
          {/* Kabuto samurai helmet crest */}
          <path d="M32 10l-12 6 12-1 12 1-12-6Z" fill="#fde047" stroke="#090d16" strokeWidth="1.3" />
          <path d="M18 16c6-7 22-7 28 0l5 17H13l5-17Z" fill="#1e1b4b" stroke="#fb7185" strokeWidth="1.8" strokeLinejoin="round" />
          {/* Oni cyber mask */}
          <path d="M18 32h28l-3 18-11 6-11-6-3-18Z" fill="#0f172a" stroke="#f43f5e" strokeWidth="1.8" strokeLinejoin="round" />
          {/* Glowing crimson visor eyes */}
          <path d="M21 35l9 3-8 2-1-5Z" fill="#fb7185" />
          <path d="M43 35l-9 3 8 2 1-5Z" fill="#fb7185" />
          {/* Metallic jaw guard */}
          <path d="M23 45h18M25 49h14" stroke="#fda4af" strokeWidth="2" strokeLinecap="round" />
        </g>
      );

    case 'av_star_cyber_dragon':
      return renderCanvas(
        '#7f1d1d',
        '#0c050a',
        '#f59e0b',
        <g>
          {/* Sweeping dragon horns */}
          <path d="M22 21c-7-6-10-12-7-16 4 4 8 6 12 9" fill="#fde047" stroke="#090d16" strokeWidth="1.5" />
          <path d="M42 21c7-6 10-12 7-16-4 4-8 6-12 9" fill="#fde047" stroke="#090d16" strokeWidth="1.5" />
          {/* Spiked crimson crest */}
          <path d="M14 29l6-12 12-4 12 4 6 12-5 17-13 10-13-10-5-17Z" fill="#be123c" stroke="#fda4af" strokeWidth="1.8" strokeLinejoin="round" />
          {/* Scales / golden brow */}
          <path d="M17 30l15 5 15-5" stroke="#fbbf24" strokeWidth="2.4" strokeLinecap="round" />
          {/* Fierce glowing amber eyes */}
          <path d="M20 33l8 3.5-7 2-1-5.5Z" fill="#fef08a" />
          <path d="M44 33l-8 3.5 7 2 1-5.5Z" fill="#fef08a" />
          {/* Snout & glowing emerald/gold fire breath */}
          <path d="M26 44h12l-6 7-6-7Z" fill="#f97316" stroke="#fef08a" strokeWidth="1.4" />
          <circle cx="28" cy="43" r="1.4" fill="#fef08a" />
          <circle cx="36" cy="43" r="1.4" fill="#fef08a" />
        </g>
      );

    case 'av_star_void_king':
    default:
      return renderCanvas(
        '#4c1d95',
        '#050712',
        '#10b981',
        <g>
          {/* Floating holographic candle wings */}
          <rect x="8" y="25" width="4" height="16" rx="1.5" fill="#10b981" />
          <rect x="13" y="20" width="3.5" height="22" rx="1.5" fill="#34d399" />
          <rect x="52" y="25" width="4" height="16" rx="1.5" fill="#f43f5e" />
          <rect x="47.5" y="20" width="3.5" height="22" rx="1.5" fill="#fb7185" />
          {/* Levitating golden sovereign crown */}
          <path d="M21 17l3-9 8 5 8-5 3 9H21Z" fill="#fde047" stroke="#090d16" strokeWidth="1.6" strokeLinejoin="round" />
          <circle cx="32" cy="14" r="2.2" fill="#10b981" />
          {/* Cosmic hooded sovereign face */}
          <path d="M18 30c0-8 6-13 14-13s14 5 14 13v13c0 7-6 12-14 12s-14-5-14-12V30Z" fill="#0f172a" stroke="#c084fc" strokeWidth="2" />
          {/* Piercing dual-colored market eyes (Bull emerald & Bear crimson) */}
          <path d="M22 33l7 2.5-6 2.5-1-5Z" fill="#34d399" />
          <path d="M42 33l-7 2.5 6 2.5 1-5Z" fill="#fb7185" />
          {/* Energy rune on chin */}
          <path d="M27 45l5 4 5-4" stroke="#fde047" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </g>
      );
  }
};
