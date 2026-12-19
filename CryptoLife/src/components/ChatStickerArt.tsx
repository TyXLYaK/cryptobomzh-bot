import React, { useId } from 'react';
import { STICKER_MAP } from '../core/stickers';
import type { Lang } from '../types/game';

interface ChatStickerArtProps {
  stickerId: string;
  lang?: Lang;
  className?: string;
}

/**
 * Hand-crafted crisp vector crypto stickers (96x96 viewBox).
 * Zero external image fetches, retina-sharp at any DPI, and instant render in chat.
 */
export const ChatStickerArt: React.FC<ChatStickerArtProps> = ({
  stickerId,
  lang = 'ru',
  className = 'w-20 h-20',
}) => {
  const uid = useId().replace(/:/g, '');
  const def = STICKER_MAP[stickerId];
  if (!def) return null;

  const badgeText = lang === 'en' ? def.enBadge : def.ruBadge;

  const renderArtwork = () => {
    switch (stickerId) {
      case 'stk_tothemoon':
        return (
          <g>
            {/* Glowing crescent moon */}
            <circle cx="70" cy="24" r="11" fill="#fde047" />
            <circle cx="74" cy="21" r="9.5" fill={def.bgFrom} />
            {/* Green rocket plume */}
            <path d="M22 66L36 52L43 59L26 70Z" fill="#f97316" />
            <path d="M26 64L37 54L41 58L29 66Z" fill="#fde047" />
            {/* Rocket body */}
            <path d="M36 52L58 24C61 20 65 19 67 21C69 23 68 27 64 30L42 58Z" fill="#e2e8f0" stroke="#0f172a" strokeWidth="2.2" strokeLinejoin="round" />
            <path d="M55 28L64 21C66 20 68 21 67 24L60 33Z" fill="#34d399" />
            <circle cx="52" cy="39" r="4.2" fill="#38bdf8" stroke="#0f172a" strokeWidth="1.8" />
            {/* Fins */}
            <path d="M37 46L28 48L34 55Z" fill="#10b981" stroke="#0f172a" strokeWidth="1.8" strokeLinejoin="round" />
            <path d="M46 55L44 64L37 58Z" fill="#10b981" stroke="#0f172a" strokeWidth="1.8" strokeLinejoin="round" />
          </g>
        );

      case 'stk_rekt':
        return (
          <g>
            {/* Red crash lightning */}
            <path d="M18 22L36 36L28 42L44 58" stroke="#fb7185" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" opacity="0.7" />
            <path d="M78 24L60 38L68 44L52 58" stroke="#f43f5e" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" opacity="0.7" />
            {/* Stylized skull */}
            <path d="M30 40C30 27 38 20 48 20C58 20 66 27 66 40C66 47 62 52 58 55V61H38V55C34 52 30 47 30 40Z" fill="#f8fafc" stroke="#0f172a" strokeWidth="2.4" strokeLinejoin="round" />
            {/* X eyes */}
            <path d="M37 36L43 42M43 36L37 42M53 36L59 42M59 36L53 42" stroke="#e11d48" strokeWidth="3" strokeLinecap="round" />
            <path d="M46 47L48 44L50 47Z" fill="#0f172a" />
            <line x1="43" y1="55" x2="43" y2="61" stroke="#0f172a" strokeWidth="2" />
            <line x1="48" y1="55" x2="48" y2="61" stroke="#0f172a" strokeWidth="2" />
            <line x1="53" y1="55" x2="53" y2="61" stroke="#0f172a" strokeWidth="2" />
          </g>
        );

      case 'stk_diamond':
        return (
          <g>
            {/* Sparkles */}
            <path d="M22 24L24 29L29 31L24 33L22 38L20 33L15 31L20 29Z" fill="#e0f2fe" />
            <path d="M74 20L75.5 24L79.5 25.5L75.5 27L74 31L72.5 27L68.5 25.5L72.5 24Z" fill="#7dd3fc" />
            {/* Big faceted diamond */}
            <polygon points="32,20 64,20 76,36 48,66 20,36" fill="#38bdf8" stroke="#0f172a" strokeWidth="2.4" strokeLinejoin="round" />
            <polygon points="32,20 64,20 56,36 40,36" fill="#bae6fd" />
            <polygon points="40,36 56,36 48,66" fill="#0ea5e9" />
            <polygon points="20,36 40,36 48,66" fill="#7dd3fc" opacity="0.7" />
            <line x1="20" y1="36" x2="76" y2="36" stroke="#f0f9ff" strokeWidth="1.8" />
          </g>
        );

      case 'stk_hamster':
        return (
          <g>
            {/* Ears */}
            <circle cx="29" cy="26" r="8" fill="#f59e0b" stroke="#0f172a" strokeWidth="2.2" />
            <circle cx="67" cy="26" r="8" fill="#f59e0b" stroke="#0f172a" strokeWidth="2.2" />
            <circle cx="29" cy="26" r="4" fill="#fca5a5" />
            <circle cx="67" cy="26" r="4" fill="#fca5a5" />
            {/* Chubby hamster head */}
            <ellipse cx="48" cy="43" rx="24" ry="21" fill="#fbbf24" stroke="#0f172a" strokeWidth="2.4" />
            <ellipse cx="48" cy="49" rx="18" ry="13" fill="#fef3c7" />
            {/* Panicked huge eyes */}
            <circle cx="38" cy="38" r="6.5" fill="#fff" stroke="#0f172a" strokeWidth="2" />
            <circle cx="58" cy="38" r="6.5" fill="#fff" stroke="#0f172a" strokeWidth="2" />
            <circle cx="38" cy="38" r="2.2" fill="#0f172a" />
            <circle cx="58" cy="38" r="2.2" fill="#0f172a" />
            {/* Sweating drop */}
            <path d="M71 31C71 31 75 37 75 39.5C75 41.7 73.2 43.5 71 43.5C68.8 43.5 67 41.7 67 39.5C67 37 71 31 71 31Z" fill="#38bdf8" stroke="#0f172a" strokeWidth="1.5" />
            {/* Open shock mouth */}
            <ellipse cx="48" cy="52" rx="6" ry="7" fill="#991b1b" stroke="#0f172a" strokeWidth="2" />
            <rect x="45.5" y="45.5" width="5" height="3.5" rx="1" fill="#fff" />
          </g>
        );

      case 'stk_whale':
        return (
          <g>
            {/* Water spout */}
            <path d="M48 25C48 18 43 14 38 15M48 25C48 18 53 14 58 15" stroke="#7dd3fc" strokeWidth="2.6" strokeLinecap="round" />
            {/* Whale body */}
            <path d="M18 47C18 32 32 25 49 25C64 25 74 33 74 45C74 52 69 57 60 58H29C22 58 18 53 18 47Z" fill="#0284c7" stroke="#0f172a" strokeWidth="2.4" />
            <path d="M22 51C28 47 40 48 56 54C46 58 29 58 22 51Z" fill="#bae6fd" />
            {/* Tail */}
            <path d="M72 44C79 40 83 34 82 29C77 32 74 35 72 39C74 37 78 37 83 41C79 45 75 47 71 47Z" fill="#38bdf8" stroke="#0f172a" strokeWidth="2" strokeLinejoin="round" />
            {/* Cool eye + grin */}
            <circle cx="33" cy="39" r="3" fill="#0f172a" />
            <circle cx="34" cy="38" r="1" fill="#fff" />
            {/* Wave */}
            <path d="M14 60C22 56 30 62 38 59C46 56 54 62 62 59C70 56 76 61 82 59" stroke="#38bdf8" strokeWidth="3" strokeLinecap="round" />
          </g>
        );

      case 'stk_coffee':
        return (
          <g>
            {/* Steam */}
            <path d="M36 24C34 19 38 17 36 13M46 23C44 18 48 16 46 12M56 24C54 19 58 17 56 13" stroke="#fde68a" strokeWidth="2.4" strokeLinecap="round" opacity="0.85" />
            {/* Mug handle */}
            <path d="M64 35H70C74 35 76 38 76 43C76 48 74 51 70 51H64" stroke="#f59e0b" strokeWidth="4" strokeLinecap="round" />
            {/* Mug body */}
            <rect x="26" y="29" width="40" height="34" rx="8" fill="#1e293b" stroke="#f59e0b" strokeWidth="2.4" />
            {/* Mini green chart on mug */}
            <polyline points="32,52 40,45 47,49 58,36" stroke="#34d399" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
            <circle cx="58" cy="36" r="2.5" fill="#4ade80" />
          </g>
        );

      case 'stk_buy_dip':
        return (
          <g>
            {/* Chart dropping then bouncing */}
            <polyline points="16,24 32,36 42,30 56,54 78,26" stroke="#34d399" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
            <polyline points="68,26 78,26 78,36" stroke="#34d399" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
            {/* Dip target circle */}
            <circle cx="56" cy="54" r="7" fill="#10b981" stroke="#fff" strokeWidth="2.2" />
            <text x="56" y="57.5" textAnchor="middle" fill="#052e16" fontSize="10" fontWeight="900">$</text>
          </g>
        );

      case 'stk_rugpull':
        return (
          <g>
            {/* Pulled flying red carpet */}
            <path d="M16 48L54 36L80 50L44 62Z" fill="#e11d48" stroke="#0f172a" strokeWidth="2.2" strokeLinejoin="round" />
            <path d="M24 48L52 40L72 50L44 58Z" fill="#fb7185" opacity="0.5" />
            {/* Falling coin */}
            <circle cx="48" cy="25" r="10" fill="#fbbf24" stroke="#0f172a" strokeWidth="2.2" />
            <text x="48" y="29" textAnchor="middle" fill="#451a03" fontSize="12" fontWeight="900">₿</text>
            {/* Motion lines */}
            <path d="M68 32L80 28M72 38L83 35" stroke="#fda4af" strokeWidth="2.4" strokeLinecap="round" />
          </g>
        );

      case 'stk_fomo':
        return (
          <g>
            {/* Siren rays */}
            <path d="M48 11V17M24 21L29 25M72 21L67 25M17 38H23M73 38H79" stroke="#fb923c" strokeWidth="3" strokeLinecap="round" />
            {/* Glowing red dome */}
            <path d="M30 54V38C30 28 38 21 48 21C58 21 66 28 66 38V54Z" fill="#ef4444" stroke="#0f172a" strokeWidth="2.4" />
            <path d="M37 38C37 32 41 28 46 27" stroke="#fecaca" strokeWidth="3" strokeLinecap="round" />
            {/* Base */}
            <rect x="23" y="53" width="50" height="10" rx="4" fill="#334155" stroke="#0f172a" strokeWidth="2.2" />
          </g>
        );

      case 'stk_green_candle':
        return (
          <g>
            {/* Giant neon green bull candle */}
            <line x1="48" y1="12" x2="48" y2="66" stroke="#86efac" strokeWidth="3.5" strokeLinecap="round" />
            <rect x="35" y="20" width="26" height="38" rx="4" fill="#22c55e" stroke="#0f172a" strokeWidth="2.4" />
            <rect x="39" y="24" width="6" height="30" rx="2" fill="#86efac" opacity="0.65" />
            {/* Side mini red candles dwarfed */}
            <rect x="18" y="48" width="10" height="12" rx="2" fill="#f43f5e" stroke="#0f172a" strokeWidth="1.8" />
            <rect x="68" y="45" width="10" height="15" rx="2" fill="#f43f5e" stroke="#0f172a" strokeWidth="1.8" />
          </g>
        );

      case 'stk_tilt':
        return (
          <g>
            {/* Smoking red monitor */}
            <rect x="20" y="22" width="56" height="36" rx="6" fill="#1e293b" stroke="#f87171" strokeWidth="2.5" />
            <polyline points="26,32 38,38 46,35 66,52" stroke="#f43f5e" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
            {/* Stand */}
            <rect x="42" y="58" width="12" height="6" fill="#475569" />
            <rect x="34" y="63" width="28" height="4" rx="2" fill="#64748b" />
            {/* Smoke puffs */}
            <circle cx="32" cy="16" r="5" fill="#94a3b8" opacity="0.8" />
            <circle cx="42" cy="14" r="6" fill="#cbd5e1" opacity="0.75" />
            <circle cx="53" cy="16" r="4.5" fill="#94a3b8" opacity="0.7" />
          </g>
        );

      case 'stk_hodl':
        return (
          <g>
            {/* Shackle */}
            <path d="M34 36V26C34 18 40 13 48 13C56 13 62 18 62 26V36" stroke="#93c5fd" strokeWidth="6" strokeLinecap="round" />
            <path d="M34 36V26C34 18 40 13 48 13C56 13 62 18 62 26V36" stroke="#0f172a" strokeWidth="1.5" strokeLinecap="round" opacity="0.4" />
            {/* Armored body */}
            <rect x="24" y="34" width="48" height="32" rx="8" fill="#2563eb" stroke="#0f172a" strokeWidth="2.4" />
            <circle cx="48" cy="48" r="5" fill="#fde047" stroke="#0f172a" strokeWidth="1.8" />
            <rect x="46" y="51" width="4" height="7" rx="1.5" fill="#fde047" />
          </g>
        );

      case 'stk_lambo':
        return (
          <g>
            {/* Sleek golden supercar */}
            <path d="M14 52L22 39L38 30H60L75 40L83 45V54H14Z" fill="#facc15" stroke="#0f172a" strokeWidth="2.4" strokeLinejoin="round" />
            <path d="M37 33H56L66 40H28Z" fill="#0f172a" />
            <path d="M39 34.5H54L61 39H33Z" fill="#38bdf8" opacity="0.75" />
            {/* Wheels */}
            <circle cx="29" cy="55" r="8" fill="#0f172a" stroke="#e2e8f0" strokeWidth="2" />
            <circle cx="29" cy="55" r="3" fill="#facc15" />
            <circle cx="67" cy="55" r="8" fill="#0f172a" stroke="#e2e8f0" strokeWidth="2" />
            <circle cx="67" cy="55" r="3" fill="#facc15" />
            {/* Speed lines */}
            <path d="M12 29H24M16 23H29" stroke="#fef08a" strokeWidth="2.4" strokeLinecap="round" />
          </g>
        );

      case 'stk_money_rain':
        return (
          <g>
            {/* Flying emerald bills */}
            <g transform="rotate(-18 32 32)">
              <rect x="16" y="22" width="32" height="18" rx="3" fill="#10b981" stroke="#0f172a" strokeWidth="2" />
              <circle cx="32" cy="31" r="5" fill="#a7f3d0" />
            </g>
            <g transform="rotate(14 62 30)">
              <rect x="46" y="20" width="32" height="18" rx="3" fill="#22c55e" stroke="#0f172a" strokeWidth="2" />
              <circle cx="62" cy="29" r="5" fill="#bbf7d0" />
            </g>
            <g transform="rotate(-6 48 50)">
              <rect x="30" y="42" width="36" height="20" rx="3" fill="#34d399" stroke="#0f172a" strokeWidth="2.2" />
              <text x="48" y="56" textAnchor="middle" fill="#052e16" fontSize="13" fontWeight="900">$$$</text>
            </g>
          </g>
        );

      case 'stk_vip_crown':
        return (
          <g>
            {/* Royal crown */}
            <path d="M18 54L14 26L32 38L48 18L64 38L82 26L78 54H18Z" fill="#fbbf24" stroke="#0f172a" strokeWidth="2.4" strokeLinejoin="round" />
            <rect x="18" y="55" width="60" height="8" rx="3" fill="#f59e0b" stroke="#0f172a" strokeWidth="2.2" />
            <polygon points="48,32 54,42 48,50 42,42" fill="#38bdf8" stroke="#e0f2fe" strokeWidth="1.5" />
            <circle cx="14" cy="24" r="3.5" fill="#fef08a" stroke="#0f172a" strokeWidth="1.5" />
            <circle cx="48" cy="16" r="4" fill="#fef08a" stroke="#0f172a" strokeWidth="1.5" />
            <circle cx="82" cy="24" r="3.5" fill="#fef08a" stroke="#0f172a" strokeWidth="1.5" />
          </g>
        );

      case 'stk_yacht':
        return (
          <g>
            {/* Golden sun */}
            <circle cx="70" cy="24" r="9" fill="#fcd34d" />
            {/* Yacht cabin & hull */}
            <path d="M30 42L40 31H60L66 42Z" fill="#e2e8f0" stroke="#0f172a" strokeWidth="2" strokeLinejoin="round" />
            <rect x="42" y="34" width="14" height="5" rx="1.5" fill="#38bdf8" />
            <path d="M14 44H80L72 56H22L14 44Z" fill="#f8fafc" stroke="#0f172a" strokeWidth="2.2" strokeLinejoin="round" />
            <path d="M17 48H77" stroke="#0ea5e9" strokeWidth="3" />
            {/* Ocean */}
            <path d="M12 60C22 56 32 63 42 59C52 55 62 63 72 59C77 57 81 59 84 60" stroke="#38bdf8" strokeWidth="3" strokeLinecap="round" />
          </g>
        );

      case 'stk_insider':
        return (
          <g>
            {/* Fedora hat */}
            <path d="M28 36L34 19C38 17 58 17 62 19L68 36Z" fill="#312e81" stroke="#c084fc" strokeWidth="2.2" />
            <ellipse cx="48" cy="36" rx="30" ry="6" fill="#1e1b4b" stroke="#c084fc" strokeWidth="2.2" />
            <path d="M31 32H65" stroke="#fbbf24" strokeWidth="3" />
            {/* Glowing sunglasses */}
            <rect x="27" y="42" width="18" height="11" rx="4" fill="#0f172a" stroke="#e879f9" strokeWidth="2.2" />
            <rect x="51" y="42" width="18" height="11" rx="4" fill="#0f172a" stroke="#e879f9" strokeWidth="2.2" />
            <line x1="45" y1="47" x2="51" y2="47" stroke="#e879f9" strokeWidth="2.2" />
            <path d="M30 45L36 50M54 45L60 50" stroke="#38bdf8" strokeWidth="2" strokeLinecap="round" />
          </g>
        );

      case 'stk_champagne':
        return (
          <g>
            {/* Popping bubbles */}
            <circle cx="62" cy="18" r="4" fill="#fef08a" />
            <circle cx="72" cy="24" r="3" fill="#fde047" />
            <circle cx="56" cy="25" r="2.5" fill="#fff" />
            <path d="M53 28L66 15" stroke="#fde047" strokeWidth="2.5" strokeLinecap="round" />
            {/* Bottle tilted */}
            <g transform="rotate(35 44 45)">
              <rect x="34" y="24" width="20" height="36" rx="6" fill="#047857" stroke="#0f172a" strokeWidth="2.2" />
              <rect x="39" y="14" width="10" height="14" rx="2" fill="#fbbf24" stroke="#0f172a" strokeWidth="2" />
              <rect x="36" y="36" width="16" height="12" rx="2" fill="#fde68a" />
            </g>
          </g>
        );

      case 'stk_satoshi':
        return (
          <g>
            {/* Hooded golden mask */}
            <path d="M22 60C22 30 32 16 48 16C64 16 74 30 74 60Z" fill="#1e293b" stroke="#fbbf24" strokeWidth="2.4" />
            <path d="M32 30C32 24 64 24 64 30L60 54L48 61L36 54Z" fill="#0f172a" stroke="#fde047" strokeWidth="2.2" strokeLinejoin="round" />
            {/* Glowing eyes */}
            <path d="M38 38L44 40L38 42Z" fill="#fde047" />
            <path d="M58 38L52 40L58 42Z" fill="#fde047" />
            {/* Subtle B forehead sigil */}
            <text x="48" y="34" textAnchor="middle" fill="#fbbf24" fontSize="10" fontWeight="900">₿</text>
          </g>
        );

      case 'stk_laser_eyes':
        return (
          <g>
            {/* Bull silhouette */}
            <path d="M24 24C20 18 22 14 28 16L36 26H60L68 16C74 14 76 18 72 24L65 36L59 58H37L31 36Z" fill="#1e293b" stroke="#e2e8f0" strokeWidth="2.2" strokeLinejoin="round" />
            {/* Blazing red laser beams */}
            <path d="M39 38L10 48M39 38L10 38" stroke="#f43f5e" strokeWidth="4" strokeLinecap="round" />
            <path d="M57 38L86 48M57 38L86 38" stroke="#f43f5e" strokeWidth="4" strokeLinecap="round" />
            <circle cx="39" cy="38" r="4.5" fill="#fff" stroke="#f43f5e" strokeWidth="2.5" />
            <circle cx="57" cy="38" r="4.5" fill="#fff" stroke="#f43f5e" strokeWidth="2.5" />
          </g>
        );

      case 'stk_moon_base':
        return (
          <g>
            {/* Cratered moon surface */}
            <path d="M12 62C22 47 74 47 84 62Z" fill="#cbd5e1" stroke="#0f172a" strokeWidth="2" />
            <ellipse cx="32" cy="57" rx="6" ry="2.5" fill="#94a3b8" />
            <ellipse cx="64" cy="58" rx="5" ry="2" fill="#94a3b8" />
            {/* Flag pole & crypto flag */}
            <line x1="42" y1="20" x2="42" y2="54" stroke="#f8fafc" strokeWidth="3" strokeLinecap="round" />
            <path d="M43 21H72L66 30L72 39H43Z" fill="#8b5cf6" stroke="#e9d5ff" strokeWidth="2" strokeLinejoin="round" />
            <text x="56" y="34" textAnchor="middle" fill="#fde047" fontSize="13" fontWeight="900">₿</text>
          </g>
        );

      case 'stk_glitch_bull':
        return (
          <g>
            {/* Cyan/magenta cyber horns */}
            <path d="M22 22C16 30 22 40 31 38L34 56L48 63L62 56L65 38C74 40 80 30 74 22C70 28 65 29 60 27H36C31 29 26 28 22 22Z" fill="#0f172a" stroke="#2dd4bf" strokeWidth="2.5" strokeLinejoin="round" />
            {/* Cyber visor */}
            <path d="M34 37H62L59 44H37Z" fill="#2dd4bf" />
            <circle cx="48" cy="54" r="4" fill="none" stroke="#facc15" strokeWidth="2.4" />
          </g>
        );

      case 'stk_matrix_trade':
        return (
          <g>
            {/* Matrix code lines */}
            <text x="20" y="25" fill="#4ade80" fontSize="9" fontFamily="monospace" opacity="0.65">01 10 01</text>
            <text x="22" y="61" fill="#4ade80" fontSize="9" fontFamily="monospace" opacity="0.65">11 01 10</text>
            {/* Bot head */}
            <rect x="26" y="26" width="44" height="32" rx="8" fill="#052e16" stroke="#4ade80" strokeWidth="2.5" />
            <line x1="48" y1="16" x2="48" y2="26" stroke="#4ade80" strokeWidth="2.5" />
            <circle cx="48" cy="14" r="3" fill="#86efac" />
            <rect x="34" y="36" width="10" height="6" rx="2" fill="#4ade80" />
            <rect x="52" y="36" width="10" height="6" rx="2" fill="#4ade80" />
            <path d="M36 49H60" stroke="#86efac" strokeWidth="2.5" strokeLinecap="round" />
          </g>
        );

      case 'stk_emo_rofl':
        return (
          <g>
            {/* Tilted laughing golden face */}
            <g transform="rotate(-10 48 48)">
              <circle cx="48" cy="48" r="28" fill="#facc15" stroke="#0f172a" strokeWidth="2.6" />
              <ellipse cx="38" cy="36" rx="14" ry="8" fill="#fef08a" opacity="0.45" />
              {/* Squinting >< laughing eyes */}
              <path d="M29 37L38 42L29 46" stroke="#0f172a" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M67 37L58 42L67 46" stroke="#0f172a" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
              {/* Giant open laughing mouth + tongue */}
              <path d="M31 50H65C64 62 57 69 48 69C39 69 32 62 31 50Z" fill="#7f1d1d" stroke="#0f172a" strokeWidth="2.4" strokeLinejoin="round" />
              <rect x="34" y="51" width="28" height="4.5" rx="1.5" fill="#ffffff" />
              <ellipse cx="48" cy="64" rx="8" ry="4.5" fill="#fb7185" />
              {/* Flying giant tears */}
              <path d="M25 46C18 46 13 51 14 55C15 58 20 58 24 53Z" fill="#38bdf8" stroke="#0f172a" strokeWidth="1.8" strokeLinejoin="round" />
              <path d="M71 46C78 46 83 51 82 55C81 58 76 58 72 53Z" fill="#38bdf8" stroke="#0f172a" strokeWidth="1.8" strokeLinejoin="round" />
            </g>
          </g>
        );

      case 'stk_emo_clown':
        return (
          <g>
            {/* Fluffy red/cyan clown hair tufts */}
            <circle cx="21" cy="36" r="10" fill="#ef4444" stroke="#0f172a" strokeWidth="2.2" />
            <circle cx="23" cy="26" r="8" fill="#f97316" stroke="#0f172a" strokeWidth="2.2" />
            <circle cx="75" cy="36" r="10" fill="#38bdf8" stroke="#0f172a" strokeWidth="2.2" />
            <circle cx="73" cy="26" r="8" fill="#a855f7" stroke="#0f172a" strokeWidth="2.2" />
            {/* White clown face */}
            <circle cx="48" cy="50" r="26" fill="#f8fafc" stroke="#0f172a" strokeWidth="2.6" />
            {/* Rosy cheeks */}
            <circle cx="31" cy="54" r="5" fill="#fda4af" opacity="0.75" />
            <circle cx="65" cy="54" r="5" fill="#fda4af" opacity="0.75" />
            {/* Blue eye makeup & expressive eyes */}
            <path d="M33 36L37 42L33 48L29 42Z" fill="#38bdf8" opacity="0.55" />
            <path d="M63 36L67 42L63 48L59 42Z" fill="#38bdf8" opacity="0.55" />
            <circle cx="37" cy="43" r="3.2" fill="#0f172a" />
            <circle cx="59" cy="43" r="3.2" fill="#0f172a" />
            <circle cx="38" cy="41.8" r="1.1" fill="#fff" />
            <circle cx="60" cy="41.8" r="1.1" fill="#fff" />
            {/* Red round clown nose */}
            <circle cx="48" cy="51" r="6.5" fill="#ef4444" stroke="#0f172a" strokeWidth="2.2" />
            <circle cx="46" cy="49" r="2" fill="#fecaca" />
            {/* Wide painted grin */}
            <path d="M33 60C38 68 58 68 63 60" stroke="#e11d48" strokeWidth="4.2" strokeLinecap="round" />
            <path d="M35 60C39 66 57 66 61 60" stroke="#0f172a" strokeWidth="1.6" strokeLinecap="round" />
          </g>
        );

      case 'stk_emo_panic':
        return (
          <g>
            {/* Blue-top terrified face gradient effect */}
            <circle cx="48" cy="48" r="27" fill="#fde047" stroke="#0f172a" strokeWidth="2.6" />
            <path d="M21 48C21 33 33 21 48 21C63 21 75 33 75 48C66 41 30 41 21 48Z" fill="#38bdf8" opacity="0.82" />
            {/* Huge wide white eyes */}
            <ellipse cx="37" cy="41" rx="6.5" ry="8" fill="#ffffff" stroke="#0f172a" strokeWidth="2.2" />
            <ellipse cx="59" cy="41" rx="6.5" ry="8" fill="#ffffff" stroke="#0f172a" strokeWidth="2.2" />
            <circle cx="37" cy="42" r="2.2" fill="#0f172a" />
            <circle cx="59" cy="42" r="2.2" fill="#0f172a" />
            {/* Screaming tall oval mouth */}
            <ellipse cx="48" cy="60" rx="8.5" ry="11" fill="#0f172a" stroke="#0f172a" strokeWidth="2" />
            <ellipse cx="48" cy="65" rx="5.5" ry="4" fill="#fb7185" />
            {/* Hands slapping cheeks */}
            <path d="M18 56C17 48 24 46 27 52L29 66C24 68 18 64 18 56Z" fill="#facc15" stroke="#0f172a" strokeWidth="2.2" strokeLinejoin="round" />
            <path d="M78 56C79 48 72 46 69 52L67 66C72 68 78 64 78 56Z" fill="#facc15" stroke="#0f172a" strokeWidth="2.2" strokeLinejoin="round" />
          </g>
        );

      case 'stk_emo_cool':
        return (
          <g>
            {/* Sparkle */}
            <path d="M77 20L79 25L84 27L79 29L77 34L75 29L70 27L75 25Z" fill="#6ee7b7" />
            {/* Golden head */}
            <circle cx="48" cy="50" r="27" fill="#facc15" stroke="#0f172a" strokeWidth="2.6" />
            <ellipse cx="38" cy="36" rx="12" ry="6" fill="#fef08a" opacity="0.45" />
            {/* Sleek dark sunglasses */}
            <path d="M21 40H75V44L72 52C70 55 64 56 58 55C53 54 51 50 50 45H46C45 50 43 54 38 55C32 56 26 55 24 52L21 44V40Z" fill="#0f172a" stroke="#34d399" strokeWidth="2" strokeLinejoin="round" />
            {/* Lens reflections */}
            <path d="M27 43L34 51M55 43L62 51" stroke="#6ee7b7" strokeWidth="2.4" strokeLinecap="round" opacity="0.85" />
            {/* Confident asymmetric smirk */}
            <path d="M36 62C44 67 56 66 63 59" stroke="#0f172a" strokeWidth="3.2" strokeLinecap="round" />
            <path d="M60 57L65 59" stroke="#0f172a" strokeWidth="2.4" strokeLinecap="round" />
          </g>
        );

      case 'stk_emo_sus':
        return (
          <g>
            {/* Golden head */}
            <circle cx="48" cy="50" r="27" fill="#fbbf24" stroke="#0f172a" strokeWidth="2.6" />
            {/* Asymmetric raised & furrowed eyebrows */}
            <path d="M28 38L44 40" stroke="#0f172a" strokeWidth="3.4" strokeLinecap="round" />
            <path d="M53 36C58 30 65 30 69 35" stroke="#0f172a" strokeWidth="3.4" strokeLinecap="round" />
            {/* Side-eye squinting eyes */}
            <ellipse cx="37" cy="46" rx="6.5" ry="4.8" fill="#ffffff" stroke="#0f172a" strokeWidth="2" />
            <ellipse cx="59" cy="45" rx="6.8" ry="6.2" fill="#ffffff" stroke="#0f172a" strokeWidth="2" />
            <circle cx="40.5" cy="46" r="2.7" fill="#0f172a" />
            <circle cx="62.5" cy="45" r="2.9" fill="#0f172a" />
            {/* Flat skeptical mouth */}
            <path d="M37 62C43 60 53 60 60 63" stroke="#0f172a" strokeWidth="3.2" strokeLinecap="round" />
            {/* Tiny question sparkle */}
            <text x="74" y="29" fill="#e9d5ff" fontSize="16" fontWeight="900">?</text>
          </g>
        );

      case 'stk_emo_melt':
        return (
          <g>
            {/* Dripping puddle base */}
            <path d="M16 68C16 61 24 58 29 58C26 51 24 44 26 36C29 25 39 20 50 21C62 22 71 31 70 43C69 50 67 55 71 58C77 60 82 63 81 69C80 75 68 77 56 76C48 75 43 79 34 78C23 77 16 74 16 68Z" fill="#facc15" stroke="#0f172a" strokeWidth="2.6" strokeLinejoin="round" />
            {/* Extra puddle shine */}
            <ellipse cx="26" cy="70" rx="5" ry="2" fill="#fef08a" opacity="0.7" />
            <ellipse cx="70" cy="69" rx="6" ry="2.2" fill="#fef08a" opacity="0.7" />
            {/* Drooping uneven eyes */}
            <circle cx="38" cy="43" r="4.2" fill="#0f172a" />
            <circle cx="57" cy="48" r="4.6" fill="#0f172a" />
            <circle cx="37" cy="41.5" r="1.4" fill="#ffffff" />
            <circle cx="56" cy="46.5" r="1.5" fill="#ffffff" />
            {/* Wavy melting smile */}
            <path d="M33 56C38 63 48 63 53 59C57 56 62 61 65 60" stroke="#0f172a" strokeWidth="3.2" strokeLinecap="round" />
          </g>
        );

      case 'stk_gg':
      default:
        return (
          <g>
            {/* Trophy */}
            <path d="M30 22H66V34C66 44 58 51 48 51C38 51 30 44 30 34V22Z" fill="#38bdf8" stroke="#0f172a" strokeWidth="2.4" />
            <path d="M30 26H20C20 35 24 40 31 40M66 26H76C76 35 72 40 65 40" stroke="#7dd3fc" strokeWidth="3.2" strokeLinecap="round" />
            <rect x="44" y="51" width="8" height="8" fill="#0284c7" />
            <rect x="34" y="58" width="28" height="6" rx="2.5" fill="#38bdf8" stroke="#0f172a" strokeWidth="2" />
            <path d="M48 28L50.5 33L56 33.8L52 37.6L53 43L48 40.3L43 43L44 37.6L40 33.8L45.5 33Z" fill="#fef08a" />
          </g>
        );
    }
  };

  const showBadge = Boolean(def.showBadge && badgeText);
  const isCenteredNative = stickerId.startsWith('stk_emo_');

  return (
    <svg
      viewBox="0 0 96 96"
      fill="none"
      className={className}
      role="img"
      aria-label={lang === 'en' ? def.enLabel : def.ruLabel}
    >
      <defs>
        <linearGradient id={`${uid}-bg`} x1="12" y1="8" x2="84" y2="88" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={def.bgFrom} />
          <stop offset="100%" stopColor={def.bgTo} />
        </linearGradient>
      </defs>
      {/* Die-cut sticker backing */}
      <rect
        x="4"
        y="4"
        width="88"
        height="88"
        rx="22"
        fill={`url(#${uid}-bg)`}
        stroke={def.accentHex}
        strokeWidth="3"
      />
      <rect
        x="8"
        y="8"
        width="80"
        height="80"
        rx="18"
        fill="none"
        stroke="#ffffff"
        strokeOpacity="0.12"
        strokeWidth="1.2"
      />
      {showBadge || isCenteredNative ? (
        renderArtwork()
      ) : (
        <g transform="translate(48 48) scale(1.12) translate(-48 -41)">
          {renderArtwork()}
        </g>
      )}
      {showBadge && (
        <>
          {/* Crisp sticker caption banner (only when text is essential to the meme) */}
          <rect
            x="12"
            y="69"
            width="72"
            height="18"
            rx="7"
            fill="#070a12"
            fillOpacity="0.92"
            stroke={def.accentHex}
            strokeWidth="1.6"
          />
          <text
            x="48"
            y="81.5"
            textAnchor="middle"
            fill="#ffffff"
            fontSize="10.5"
            fontWeight="900"
            fontFamily="system-ui, -apple-system, sans-serif"
            letterSpacing="0.04em"
          >
            {badgeText}
          </text>
        </>
      )}
    </svg>
  );
};
