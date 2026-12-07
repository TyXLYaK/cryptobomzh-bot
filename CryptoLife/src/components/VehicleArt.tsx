import React, { useId } from 'react';

interface WheelProps {
  cx: number;
  cy: number;
  r: number;
  rimColor: string;
  rimDark: string;
  caliperColor?: string;
  spokes?: number;
  goldLip?: boolean;
  uid: string;
}

const DetailedWheel: React.FC<WheelProps> = ({
  cx,
  cy,
  r,
  rimColor,
  rimDark,
  caliperColor,
  spokes = 5,
  goldLip = false,
  uid,
}) => {
  const rimR = r * 0.62;
  const hubR = r * 0.22;
  const spokeAngles = Array.from({ length: spokes }, (_, i) => (i * 360) / spokes);

  return (
    <g transform={`translate(${cx}, ${cy})`}>
      {/* Wheel well inner darkness */}
      <circle cx="0" cy="0" r={r + 1.5} fill="#05070d" />
      {/* Tire rubber */}
      <circle cx="0" cy="0" r={r} fill={`url(#${uid}-tire)`} stroke="#090d16" strokeWidth="2.2" />
      {/* Tire sidewall subtle ring */}
      <circle cx="0" cy="0" r={r * 0.84} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="1.2" />
      {/* Brake rotor + caliper behind spokes */}
      <circle cx="0" cy="0" r={rimR * 0.82} fill="#1f2937" />
      <circle cx="0" cy="0" r={rimR * 0.7} fill="none" stroke="#475569" strokeWidth="2.4" opacity="0.65" />
      {caliperColor && (
        <path
          d={`M ${-rimR * 0.68} ${-rimR * 0.34} A ${rimR * 0.72} ${rimR * 0.72} 0 0 0 ${-rimR * 0.68} ${rimR * 0.34} L ${-rimR * 0.42} ${rimR * 0.22} L ${-rimR * 0.42} ${-rimR * 0.22} Z`}
          fill={caliperColor}
          stroke="#090d16"
          strokeWidth="0.8"
        />
      )}
      {/* Alloy spokes */}
      {spokeAngles.map((deg) => (
        <g key={deg} transform={`rotate(${deg})`}>
          <path
            d={`M -1.9 ${-hubR} L -1.2 ${-rimR + 1.2} L 1.2 ${-rimR + 1.2} L 1.9 ${-hubR} Z`}
            fill={rimColor}
            stroke={rimDark}
            strokeWidth="0.6"
          />
        </g>
      ))}
      {/* Outer alloy rim lip */}
      <circle
        cx="0"
        cy="0"
        r={rimR}
        fill="none"
        stroke={goldLip ? '#fbbf24' : rimColor}
        strokeWidth={goldLip ? 2.4 : 2.1}
      />
      <circle cx="0" cy="0" r={rimR - 1.5} fill="none" stroke={rimDark} strokeWidth="0.8" opacity="0.7" />
      {/* Center cap */}
      <circle cx="0" cy="0" r={hubR} fill={rimDark} stroke={goldLip ? '#fbbf24' : rimColor} strokeWidth="1.4" />
      <circle cx="0" cy="0" r={hubR * 0.42} fill={goldLip ? '#fde047' : '#f8fafc'} />
      {/* Top specular highlight on tire */}
      <path
        d={`M ${-r * 0.55} ${-r * 0.72} A ${r * 0.9} ${r * 0.9} 0 0 1 ${r * 0.55} ${-r * 0.72}`}
        fill="none"
        stroke="rgba(255,255,255,0.22)"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
    </g>
  );
};

const VehicleDefs: React.FC<{ uid: string }> = ({ uid }) => (
  <defs>
    <radialGradient id={`${uid}-tire`} cx="45%" cy="35%" r="60%">
      <stop offset="0%" stopColor="#334155" />
      <stop offset="55%" stopColor="#18181b" />
      <stop offset="100%" stopColor="#09090b" />
    </radialGradient>
    <linearGradient id={`${uid}-glass`} x1="0" y1="0" x2="0.4" y2="1">
      <stop offset="0%" stopColor="#93c5fd" stopOpacity="0.92" />
      <stop offset="35%" stopColor="#38bdf8" stopOpacity="0.78" />
      <stop offset="100%" stopColor="#0f172a" stopOpacity="0.95" />
    </linearGradient>
    <linearGradient id={`${uid}-glassDark`} x1="0" y1="0" x2="0.3" y2="1">
      <stop offset="0%" stopColor="#475569" />
      <stop offset="32%" stopColor="#1e293b" />
      <stop offset="100%" stopColor="#020617" />
    </linearGradient>
    <linearGradient id={`${uid}-mopedRed`} x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stopColor="#fb7185" />
      <stop offset="38%" stopColor="#ef4444" />
      <stop offset="100%" stopColor="#991b1b" />
    </linearGradient>
    <linearGradient id={`${uid}-mopedBox`} x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stopColor="#fde047" />
      <stop offset="45%" stopColor="#f59e0b" />
      <stop offset="100%" stopColor="#b45309" />
    </linearGradient>
    <linearGradient id={`${uid}-beaterTeal`} x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stopColor="#5eead4" />
      <stop offset="28%" stopColor="#2d8a86" />
      <stop offset="100%" stopColor="#134e4a" />
    </linearGradient>
    <linearGradient id={`${uid}-jdmSilver`} x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stopColor="#f8fafc" />
      <stop offset="34%" stopColor="#cbd5e1" />
      <stop offset="68%" stopColor="#94a3b8" />
      <stop offset="100%" stopColor="#475569" />
    </linearGradient>
    <linearGradient id={`${uid}-sedanBlue`} x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stopColor="#60a5fa" />
      <stop offset="28%" stopColor="#2563eb" />
      <stop offset="68%" stopColor="#1d4ed8" />
      <stop offset="100%" stopColor="#172554" />
    </linearGradient>
    <linearGradient id={`${uid}-suvPearl`} x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stopColor="#ffffff" />
      <stop offset="42%" stopColor="#e2e8f0" />
      <stop offset="82%" stopColor="#cbd5e1" />
      <stop offset="100%" stopColor="#94a3b8" />
    </linearGradient>
    <linearGradient id={`${uid}-coupeRed`} x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stopColor="#fda4af" />
      <stop offset="22%" stopColor="#ef4444" />
      <stop offset="62%" stopColor="#dc2626" />
      <stop offset="100%" stopColor="#7f1d1d" />
    </linearGradient>
    <linearGradient id={`${uid}-hyperObsidian`} x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stopColor="#334155" />
      <stop offset="26%" stopColor="#111827" />
      <stop offset="72%" stopColor="#090d16" />
      <stop offset="100%" stopColor="#020617" />
    </linearGradient>
    <linearGradient id={`${uid}-goldTrim`} x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stopColor="#fef08a" />
      <stop offset="50%" stopColor="#f59e0b" />
      <stop offset="100%" stopColor="#fde047" />
    </linearGradient>
    <linearGradient id={`${uid}-beam`} x1="1" y1="0.5" x2="0" y2="0.5">
      <stop offset="0%" stopColor="#fef08a" stopOpacity="0.34" />
      <stop offset="100%" stopColor="#fef08a" stopOpacity="0" />
    </linearGradient>
    <linearGradient id={`${uid}-beamCyan`} x1="1" y1="0.5" x2="0" y2="0.5">
      <stop offset="0%" stopColor="#7dd3fc" stopOpacity="0.36" />
      <stop offset="100%" stopColor="#7dd3fc" stopOpacity="0" />
    </linearGradient>
    <linearGradient id={`${uid}-packCanvas`} x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stopColor="#64748b" />
      <stop offset="55%" stopColor="#475569" />
      <stop offset="100%" stopColor="#334155" />
    </linearGradient>
    <linearGradient id={`${uid}-sneakerBlue`} x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stopColor="#38bdf8" />
      <stop offset="55%" stopColor="#0284c7" />
      <stop offset="100%" stopColor="#1e3a8a" />
    </linearGradient>
  </defs>
);

export interface VehicleArtworkProps {
  carId: string;
  isOnBox?: boolean;
  mode?: 'scene' | 'card';
  showHeadlightBeam?: boolean;
}

/**
 * Pure SVG <g> artwork centered around origin (0, 0) where y=0 is the ground wheel contact line.
 * Embed inside HomeScene's <svg> or via <VehicleCardIcon /> in the Shop.
 */
export const VehicleArtwork: React.FC<VehicleArtworkProps> = ({
  carId,
  isOnBox = false,
  mode = 'scene',
  showHeadlightBeam = true,
}) => {
  const uid = useId().replace(/:/g, '');

  if (carId === 'car_none') {
    if (mode === 'scene') {
      if (!isOnBox) return null;
      return (
        <g>
          <VehicleDefs uid={uid} />
          <ellipse cx="0" cy="4" rx="38" ry="8" fill="rgba(0,0,0,0.52)" />
          {/* Rolled sleeping mat strapped on top */}
          <rect
            x="-23"
            y="-64"
            width="46"
            height="14"
            rx="7"
            fill="#0f766e"
            stroke="#0f172a"
            strokeWidth="2.4"
          />
          <ellipse cx="20" cy="-57" rx="4" ry="6.5" fill="#14b8a6" stroke="#0f172a" strokeWidth="1.8" />
          <circle cx="20" cy="-57" r="2.2" fill="#0f766e" />
          {/* Side insulated water bottle */}
          <rect x="21" y="-28" width="9" height="22" rx="3" fill="#38bdf8" stroke="#0f172a" strokeWidth="2" />
          <rect x="23" y="-32" width="5" height="5" rx="1" fill="#0f172a" />
          {/* Main weathered hiker backpack */}
          <path
            d="M-25 2 L-23 -38 C-23 -50 -12 -55 0 -55 C12 -55 23 -50 23 -38 L25 2 Z"
            fill={`url(#${uid}-packCanvas)`}
            stroke="#0f172a"
            strokeWidth="2.6"
            strokeLinejoin="round"
          />
          {/* Top flap with highlight */}
          <path
            d="M-23 -36 C-16 -24 16 -24 23 -36 L21 -46 C13 -54 -13 -54 -21 -46 Z"
            fill="#64748b"
            stroke="#0f172a"
            strokeWidth="2.3"
          />
          <path d="M-16 -47 Q0 -52 16 -47" fill="none" stroke="rgba(255,255,255,0.28)" strokeWidth="1.8" strokeLinecap="round" />
          {/* Leather straps & brass buckles */}
          <rect x="-13" y="-65" width="5.5" height="47" rx="2" fill="#92400e" stroke="#0f172a" strokeWidth="1.6" />
          <rect x="7.5" y="-65" width="5.5" height="47" rx="2" fill="#92400e" stroke="#0f172a" strokeWidth="1.6" />
          <rect x="-14" y="-30" width="7.5" height="5" rx="1.2" fill="#fbbf24" stroke="#0f172a" strokeWidth="1.2" />
          <rect x="6.5" y="-30" width="7.5" height="5" rx="1.2" fill="#fbbf24" stroke="#0f172a" strokeWidth="1.2" />
          {/* Front zip pocket + crypto patch */}
          <rect x="-15" y="-18" width="30" height="17" rx="4" fill="#334155" stroke="#0f172a" strokeWidth="2" />
          <line x1="-11" y1="-13" x2="11" y2="-13" stroke="#cbd5e1" strokeWidth="1.6" strokeLinecap="round" />
          <circle cx="8" cy="-6" r="5" fill="#f59e0b" stroke="#0f172a" strokeWidth="1.4" />
          <text x="8" y="-3.2" textAnchor="middle" fontSize="6.5" fontWeight="900" fill="#0f172a">
            ₿
          </text>
        </g>
      );
    }

    // Shop card icon for car_none: stylish Metro Pass + Urban Street Sneaker
    return (
      <g>
        <VehicleDefs uid={uid} />
        <ellipse cx="0" cy="4" rx="84" ry="9" fill="rgba(0,0,0,0.45)" />
        {/* Metro Pass Card floating tilted behind */}
        <g transform="translate(46, -42) rotate(10)">
          <rect x="-34" y="-22" width="68" height="44" rx="7" fill="#0f172a" stroke="#38bdf8" strokeWidth="2.2" />
          <rect x="-30" y="-18" width="60" height="12" rx="3" fill="#0284c7" />
          <circle cx="-17" cy="-12" r="4.5" fill="#fef08a" />
          <text x="-17" y="-9.5" textAnchor="middle" fontSize="6.5" fontWeight="900" fill="#0f172a">
            M
          </text>
          <line x1="-7" y1="-12" x2="22" y2="-12" stroke="#e0f2fe" strokeWidth="2.4" strokeLinecap="round" />
          <rect x="-26" y="1" width="14" height="10" rx="2" fill="#fbbf24" opacity="0.9" />
          <line x1="-6" y1="4" x2="24" y2="4" stroke="#64748b" strokeWidth="2" strokeLinecap="round" />
          <line x1="-6" y1="10" x2="16" y2="10" stroke="#475569" strokeWidth="2" strokeLinecap="round" />
        </g>
        {/* Sleek Illustrated Street Sneaker */}
        <g transform="translate(-26, 0)">
          {/* Upper sneaker body */}
          <path
            d="M-56 -12 C-58 -26 -42 -36 -20 -36 L-4 -54 C6 -56 16 -46 22 -42 L34 -50 C44 -48 48 -32 48 -12 Z"
            fill={`url(#${uid}-sneakerBlue)`}
            stroke="#090d16"
            strokeWidth="2.8"
            strokeLinejoin="round"
          />
          {/* White collar & swooping side panel */}
          <path
            d="M-32 -14 C-14 -28 14 -30 42 -22 L44 -14 Z"
            fill="#e0f2fe"
            opacity="0.9"
          />
          {/* Speed stripe */}
          <path d="M-24 -22 Q6 -30 34 -34" fill="none" stroke="#f8fafc" strokeWidth="3.5" strokeLinecap="round" />
          {/* Laces */}
          <line x1="-14" y1="-39" x2="-4" y2="-45" stroke="#ffffff" strokeWidth="2.4" strokeLinecap="round" />
          <line x1="-7" y1="-34" x2="3" y2="-40" stroke="#ffffff" strokeWidth="2.4" strokeLinecap="round" />
          <line x1="0" y1="-29" x2="10" y2="-35" stroke="#ffffff" strokeWidth="2.4" strokeLinecap="round" />
          {/* Thick sculpted cushioned midsole */}
          <path
            d="M-60 -12 L52 -12 C54 -4 50 1 42 1 L-52 1 C-60 1 -62 -5 -60 -12 Z"
            fill="#f8fafc"
            stroke="#090d16"
            strokeWidth="2.5"
          />
          {/* Air-bubble window + rubber outsole */}
          <rect x="18" y="-9" width="18" height="5" rx="2.5" fill="#38bdf8" stroke="#090d16" strokeWidth="1.2" />
          <path d="M-58 -1 L50 -1" stroke="#0284c7" strokeWidth="2.6" strokeLinecap="round" />
        </g>
      </g>
    );
  }

  return (
    <g>
      <VehicleDefs uid={uid} />
      {/* Ground contact shadow */}
      <ellipse
        cx="0"
        cy="4"
        rx={carId === 'car_moped' ? 76 : 122}
        ry={mode === 'card' ? 9 : 11}
        fill="rgba(0,0,0,0.62)"
      />

      {/* 2. OLD MOPED / VESPA COURIER SCOOTER */}
      {carId === 'car_moped' && (
        <g>
          {/* Headlight soft cone */}
          {showHeadlightBeam && (
            <path d="M-46 -71 L-112 -52 L-112 -90 Z" fill={`url(#${uid}-beam)`} />
          )}
          {/* Chrome exhaust muffler */}
          <path d="M18 -14 L62 -17 L64 -10 L18 -8 Z" fill="#94a3b8" stroke="#090d16" strokeWidth="2" />
          <circle cx="64" cy="-13.5" r="2.2" fill="#334155" />
          {/* Rear luggage rack + yellow courier thermal box */}
          <path d="M40 -48 L66 -48 L56 -32" fill="none" stroke="#cbd5e1" strokeWidth="3" strokeLinecap="round" />
          <rect
            x="34"
            y="-82"
            width="36"
            height="32"
            rx="6"
            fill={`url(#${uid}-mopedBox)`}
            stroke="#090d16"
            strokeWidth="2.6"
          />
          <rect x="34" y="-73" width="36" height="5" fill="#fef9c3" opacity="0.7" />
          <circle cx="52" cy="-61" r="7.5" fill="#0f172a" />
          <text x="52" y="-58" textAnchor="middle" fontSize="9.5" fontWeight="900" fill="#fbbf24">
            ₿
          </text>
          {/* Wheels */}
          <DetailedWheel cx={40} cy={-18} r={20} rimColor="#cbd5e1" rimDark="#475569" spokes={5} uid={uid} />
          <DetailedWheel cx={-48} cy={-18} r={20} rimColor="#cbd5e1" rimDark="#475569" spokes={5} uid={uid} />
          {/* Front mudguard fender */}
          <path
            d="M-67 -20 C-66 -38 -46 -44 -30 -36 L-34 -24 C-46 -30 -58 -26 -62 -18 Z"
            fill={`url(#${uid}-mopedRed)`}
            stroke="#090d16"
            strokeWidth="2.4"
          />
          {/* Scooter curved steel body */}
          <path
            d="M-34 -18 L-26 -72 L-12 -72 L-19 -24 L10 -24 C16 -50 40 -55 62 -43 C69 -33 65 -16 54 -14 L-32 -14 Z"
            fill={`url(#${uid}-mopedRed)`}
            stroke="#090d16"
            strokeWidth="2.8"
            strokeLinejoin="round"
          />
          {/* Glossy highlight on rear side panel */}
          <path
            d="M22 -42 C36 -46 50 -42 57 -34"
            fill="none"
            stroke="rgba(255,255,255,0.45)"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          {/* Side vents & floorboard trim */}
          <line x1="28" y1="-28" x2="46" y2="-28" stroke="#7f1d1d" strokeWidth="2" strokeLinecap="round" />
          <line x1="30" y1="-23" x2="44" y2="-23" stroke="#7f1d1d" strokeWidth="2" strokeLinecap="round" />
          <rect x="-18" y="-17" width="32" height="4" rx="1.5" fill="#1e293b" />
          {/* Front chrome trim + headlight housing + mirror */}
          <line x1="-22" y1="-72" x2="-18" y2="-86" stroke="#cbd5e1" strokeWidth="2.4" strokeLinecap="round" />
          <ellipse cx="-16" cy="-88" rx="6" ry="3.5" fill="#e2e8f0" stroke="#090d16" strokeWidth="1.8" />
          <rect x="-34" y="-76" width="24" height="10" rx="5" fill="#ef4444" stroke="#090d16" strokeWidth="2.4" />
          <ellipse cx="-38" cy="-71" rx="7.5" ry="6.5" fill="#fef08a" stroke="#090d16" strokeWidth="2.2" />
          <ellipse cx="-39" cy="-72" rx="3" ry="2.2" fill="#ffffff" />
          {/* Leather stitched saddle */}
          <path
            d="M4 -48 C18 -57 42 -56 48 -46 L4 -44 Z"
            fill="#78350f"
            stroke="#090d16"
            strokeWidth="2.4"
            strokeLinejoin="round"
          />
          <path d="M12 -50 Q28 -52 40 -48" fill="none" stroke="#b45309" strokeWidth="1.4" strokeDasharray="3 2" />
          {/* Taillight */}
          <rect x="59" y="-38" width="6" height="9" rx="2" fill="#fb7185" stroke="#090d16" strokeWidth="1.6" />
        </g>
      )}

      {/* 3. RUSTY HATCHBACK (BEATER) */}
      {carId === 'car_beater' && (
        <g>
          {showHeadlightBeam && (
            <path d="M-104 -39 L-160 -24 L-160 -54 Z" fill={`url(#${uid}-beam)`} />
          )}
          {/* Roof rack + strapped cargo box */}
          <rect x="-32" y="-94" width="40" height="11" rx="2.5" fill="#92400e" stroke="#090d16" strokeWidth="2" />
          <line x1="-20" y1="-94" x2="-20" y2="-83" stroke="#fbbf24" strokeWidth="1.8" />
          <line x1="-4" y1="-94" x2="-4" y2="-83" stroke="#fbbf24" strokeWidth="1.8" />
          <line x1="-46" y1="-84" x2="40" y2="-84" stroke="#cbd5e1" strokeWidth="3" strokeLinecap="round" />
          <line x1="-30" y1="-84" x2="-30" y2="-76" stroke="#94a3b8" strokeWidth="2.6" />
          <line x1="24" y1="-84" x2="24" y2="-76" stroke="#94a3b8" strokeWidth="2.6" />
          {/* Boxy vintage 80s hatchback shell */}
          <path
            d="M-106 -16 L-102 -49 L-64 -53 L-44 -79 L48 -79 L80 -49 L104 -43 L104 -16 Z"
            fill={`url(#${uid}-beaterTeal)`}
            stroke="#090d16"
            strokeWidth="3"
            strokeLinejoin="round"
          />
          {/* Body gloss highlight & character crease */}
          <path d="M-98 -46 L-64 -49 M-40 -76 L45 -76" stroke="rgba(255,255,255,0.35)" strokeWidth="2" strokeLinecap="round" />
          <line x1="-98" y1="-34" x2="98" y2="-34" stroke="#115e59" strokeWidth="2.6" />
          {/* Door seam & handle */}
          <line x1="6" y1="-77" x2="6" y2="-19" stroke="#0f172a" strokeWidth="1.8" opacity="0.65" />
          <rect x="-12" y="-44" width="11" height="3.5" rx="1.5" fill="#0f172a" />
          {/* Side mirror */}
          <rect x="-54" y="-56" width="9" height="6" rx="2" fill="#1e293b" stroke="#090d16" strokeWidth="1.6" />
          {/* Authentic rust patina spots */}
          <ellipse cx="44" cy="-24" rx="15" ry="6.5" fill="#9a3412" opacity="0.65" />
          <ellipse cx="48" cy="-23" rx="8" ry="3.5" fill="#c2410c" opacity="0.55" />
          <ellipse cx="-26" cy="-22" rx="9" ry="4" fill="#7c2d12" opacity="0.5" />
          {/* Windows with reflection streak */}
          <polygon points="-54,-52 -38,-73 4,-73 4,-52" fill={`url(#${uid}-glass)`} stroke="#090d16" strokeWidth="2.2" />
          <polygon points="11,-73 45,-73 68,-52 11,-52" fill={`url(#${uid}-glass)`} stroke="#090d16" strokeWidth="2.2" />
          <path d="M-38 -70 L-24 -70 L-36 -54 L-48 -54 Z" fill="rgba(255,255,255,0.22)" />
          <path d="M22 -70 L32 -70 L20 -54 L14 -54 Z" fill="rgba(255,255,255,0.18)" />
          {/* Bumpers, grille & lights */}
          <rect x="-110" y="-27" width="16" height="10" rx="3" fill="#334155" stroke="#090d16" strokeWidth="2" />
          <rect x="94" y="-27" width="15" height="10" rx="3" fill="#334155" stroke="#090d16" strokeWidth="2" />
          <rect x="-104" y="-45" width="12" height="11" rx="2" fill="#fef08a" stroke="#090d16" strokeWidth="2" />
          <rect x="-92" y="-45" width="6" height="11" rx="1.5" fill="#f59e0b" stroke="#090d16" strokeWidth="1.6" />
          <rect x="93" y="-43" width="11" height="12" rx="2" fill="#ef4444" stroke="#090d16" strokeWidth="2" />
          {/* Exhaust puff pipe */}
          <rect x="103" y="-19" width="7" height="4" rx="1" fill="#64748b" stroke="#090d16" strokeWidth="1.4" />
          {/* Steelie wheels */}
          <DetailedWheel cx={-63} cy={-17} r={22} rimColor="#cbd5e1" rimDark="#475569" spokes={4} uid={uid} />
          <DetailedWheel cx={61} cy={-17} r={22} rimColor="#cbd5e1" rimDark="#475569" spokes={4} uid={uid} />
        </g>
      )}

      {/* 4. 90s JDM RIGHT-HAND-DRIVE SEDAN */}
      {carId === 'car_sedan_old' && (
        <g>
          {showHeadlightBeam && (
            <path d="M-110 -38 L-168 -24 L-168 -52 Z" fill={`url(#${uid}-beam)`} />
          )}
          {/* Subtle JDM trunk lip spoiler */}
          <path d="M90 -49 L110 -53 L108 -46 L90 -45 Z" fill="#94a3b8" stroke="#090d16" strokeWidth="2" />
          {/* Classic 90s JDM metallic silver silhouette */}
          <path
            d="M-112 -16 L-108 -45 L-66 -50 L-38 -77 L42 -77 L74 -49 L110 -45 L110 -16 Z"
            fill={`url(#${uid}-jdmSilver)`}
            stroke="#090d16"
            strokeWidth="3"
            strokeLinejoin="round"
          />
          {/* Two-tone lower body cladding */}
          <path d="M-111 -26 L109 -26 L109 -16 L-111 -16 Z" fill="#475569" opacity="0.88" />
          <line x1="-107" y1="-26" x2="109" y2="-26" stroke="#1e293b" strokeWidth="2.2" />
          {/* Gloss top crease */}
          <path d="M-104 -43 L-64 -47 M-34 -74 L39 -74" stroke="#ffffff" strokeWidth="2.2" opacity="0.7" strokeLinecap="round" />
          {/* Door lines, handles & JDM side mirror */}
          <line x1="6" y1="-75" x2="6" y2="-18" stroke="#334155" strokeWidth="1.6" />
          <rect x="-12" y="-44" width="10" height="3" rx="1.5" fill="#334155" />
          <rect x="28" y="-44" width="10" height="3" rx="1.5" fill="#334155" />
          <path d="M-56 -51 L-48 -58 L-43 -51 Z" fill="#cbd5e1" stroke="#090d16" strokeWidth="1.8" />
          {/* Crisp greenhouse windows + reflection */}
          <polygon points="-56,-50 -32,-71 3,-71 3,-50" fill={`url(#${uid}-glass)`} stroke="#090d16" strokeWidth="2.2" />
          <polygon points="10,-71 39,-71 62,-50 10,-50" fill={`url(#${uid}-glass)`} stroke="#090d16" strokeWidth="2.2" />
          <path d="M-32 -69 L-18 -69 L-32 -52 L-44 -52 Z" fill="rgba(255,255,255,0.28)" />
          {/* Clear headlamp + iconic amber JDM corner */}
          <rect x="-110" y="-43" width="12" height="9" rx="2" fill="#fef9c3" stroke="#090d16" strokeWidth="1.8" />
          <rect x="-98" y="-43" width="8" height="9" rx="1.5" fill="#f59e0b" stroke="#090d16" strokeWidth="1.8" />
          <rect x="96" y="-43" width="14" height="9" rx="2" fill="#dc2626" stroke="#090d16" strokeWidth="1.8" />
          {/* Chrome exhaust tip */}
          <rect x="108" y="-21" width="8" height="5" rx="1.5" fill="#e2e8f0" stroke="#090d16" strokeWidth="1.5" />
          {/* 6-spoke bronze/gold tinted JDM alloys */}
          <DetailedWheel cx={-67} cy={-17} r={22} rimColor="#eab308" rimDark="#713f12" caliperColor="#94a3b8" spokes={6} uid={uid} />
          <DetailedWheel cx={65} cy={-17} r={22} rimColor="#eab308" rimDark="#713f12" caliperColor="#94a3b8" spokes={6} uid={uid} />
        </g>
      )}

      {/* 5. MODERN EXECUTIVE SEDAN */}
      {carId === 'car_sedan' && (
        <g>
          {showHeadlightBeam && (
            <path d="M-114 -37 L-176 -22 L-176 -52 Z" fill={`url(#${uid}-beamCyan)`} />
          )}
          {/* Shark-fin roof antenna */}
          <path d="M24 -78 L36 -78 L33 -85 Z" fill="#1e3a8a" stroke="#090d16" strokeWidth="1.5" />
          {/* Sculpted executive sapphire-blue metallic body */}
          <path
            d="M-116 -16 C-116 -38 -102 -48 -72 -50 L-34 -79 L44 -79 L80 -50 L112 -44 C116 -38 116 -22 114 -16 Z"
            fill={`url(#${uid}-sedanBlue)`}
            stroke="#090d16"
            strokeWidth="3"
            strokeLinejoin="round"
          />
          {/* Sculpted shoulder light catch + lower chrome rocker strip */}
          <path d="M-104 -42 Q-10 -50 96 -43" fill="none" stroke="#93c5fd" strokeWidth="2.2" opacity="0.72" />
          <line x1="-44" y1="-21" x2="44" y2="-21" stroke="#cbd5e1" strokeWidth="2.4" strokeLinecap="round" />
          {/* Door handles & chrome mirror */}
          <line x1="6" y1="-76" x2="6" y2="-19" stroke="#172554" strokeWidth="1.6" />
          <rect x="-12" y="-44" width="11" height="3" rx="1.5" fill="#e2e8f0" />
          <rect x="28" y="-44" width="11" height="3" rx="1.5" fill="#e2e8f0" />
          <ellipse cx="-48" cy="-52" rx="6.5" ry="4" fill="#2563eb" stroke="#090d16" strokeWidth="1.8" />
          {/* Sleek tinted cabin with chrome surround */}
          <path
            d="M-58 -50 L-32 -73 L40 -73 L69 -50 Z"
            fill={`url(#${uid}-glassDark)`}
            stroke="#cbd5e1"
            strokeWidth="2.2"
          />
          <line x1="6" y1="-73" x2="6" y2="-50" stroke="#0f172a" strokeWidth="4" />
          <path d="M-30 -71 L-14 -71 L-32 -52 L-48 -52 Z" fill="rgba(147,197,253,0.22)" />
          {/* Sharp LED DRL headlights & sleek crimson tail blade */}
          <path d="M-114 -40 L-90 -43 L-95 -34 L-114 -33 Z" fill="#e0f2fe" stroke="#090d16" strokeWidth="1.8" />
          <line x1="-112" y1="-36" x2="-94" y2="-38" stroke="#38bdf8" strokeWidth="1.8" />
          <path d="M96 -41 L114 -41 L114 -33 L94 -33 Z" fill="#f43f5e" stroke="#090d16" strokeWidth="1.8" />
          {/* Machined 5-spoke executive alloys */}
          <DetailedWheel cx={-69} cy={-17} r={23} rimColor="#e2e8f0" rimDark="#334155" caliperColor="#38bdf8" spokes={5} uid={uid} />
          <DetailedWheel cx={69} cy={-17} r={23} rimColor="#e2e8f0" rimDark="#334155" caliperColor="#38bdf8" spokes={5} uid={uid} />
        </g>
      )}

      {/* 6. URBAN PEARL-WHITE CROSSOVER SUV */}
      {carId === 'car_crossover' && (
        <g>
          {showHeadlightBeam && (
            <path d="M-114 -44 L-176 -26 L-176 -62 Z" fill={`url(#${uid}-beamCyan)`} />
          )}
          {/* Satin roof rails & shark fin */}
          <line x1="-44" y1="-92" x2="54" y2="-92" stroke="#475569" strokeWidth="3.2" strokeLinecap="round" />
          <line x1="-32" y1="-92" x2="-32" y2="-86" stroke="#334155" strokeWidth="2.4" />
          <line x1="42" y1="-92" x2="42" y2="-86" stroke="#334155" strokeWidth="2.4" />
          {/* Pearl-white muscular SUV body */}
          <path
            d="M-116 -18 L-112 -55 L-70 -59 L-44 -88 L60 -88 L90 -57 L114 -51 L114 -18 Z"
            fill={`url(#${uid}-suvPearl)`}
            stroke="#090d16"
            strokeWidth="3"
            strokeLinejoin="round"
          />
          {/* Floating gloss-black roof accent */}
          <path d="M-44 -88 L60 -88 L68 -81 L-48 -81 Z" fill="#0f172a" />
          {/* Dark protective SUV lower cladding + silver skid accents */}
          <path d="M-115 -26 L113 -26 L113 -17 L-115 -17 Z" fill="#1e293b" />
          <rect x="-42" y="-23" width="84" height="3.5" rx="1.5" fill="#94a3b8" />
          {/* Sculpted side crease + door handles */}
          <path d="M-104 -49 L104 -49" stroke="#cbd5e1" strokeWidth="2" />
          <rect x="-12" y="-50" width="11" height="3.2" rx="1.5" fill="#334155" />
          <rect x="30" y="-50" width="11" height="3.2" rx="1.5" fill="#334155" />
          <ellipse cx="-52" cy="-60" rx="7" ry="4.5" fill="#0f172a" stroke="#cbd5e1" strokeWidth="1.4" />
          {/* Panoramic dark greenhouse */}
          <path
            d="M-58 -59 L-36 -81 L54 -81 L80 -59 Z"
            fill={`url(#${uid}-glassDark)`}
            stroke="#090d16"
            strokeWidth="2.2"
          />
          <line x1="8" y1="-81" x2="8" y2="-59" stroke="#1e293b" strokeWidth="4" />
          <line x1="48" y1="-81" x2="54" y2="-59" stroke="#1e293b" strokeWidth="3" />
          <path d="M-34 -79 L-16 -79 L-36 -61 L-50 -61 Z" fill="rgba(186,230,253,0.22)" />
          {/* Matrix LED light bar + rear LED strip */}
          <rect x="-114" y="-50" width="21" height="7.5" rx="2.5" fill="#e0f2fe" stroke="#090d16" strokeWidth="1.8" />
          <line x1="-112" y1="-46.2" x2="-95" y2="-46.2" stroke="#38bdf8" strokeWidth="2" />
          <rect x="96" y="-49" width="18" height="7.5" rx="2.5" fill="#ef4444" stroke="#090d16" strokeWidth="1.8" />
          {/* Oversized diamond-cut SUV alloys */}
          <DetailedWheel cx={-69} cy={-19} r={25} rimColor="#cbd5e1" rimDark="#1e293b" caliperColor="#e2e8f0" spokes={6} uid={uid} />
          <DetailedWheel cx={69} cy={-19} r={25} rimColor="#cbd5e1" rimDark="#1e293b" caliperColor="#e2e8f0" spokes={6} uid={uid} />
        </g>
      )}

      {/* 7. CHARGED CRIMSON SPORT COUPE */}
      {carId === 'car_coupe' && (
        <g>
          {showHeadlightBeam && (
            <path d="M-118 -33 L-180 -18 L-180 -48 Z" fill={`url(#${uid}-beam)`} />
          )}
          {/* Carbon GT rear spoiler */}
          <path d="M90 -50 L114 -63 L116 -56 L104 -46 Z" fill="#0f172a" stroke="#090d16" strokeWidth="2" />
          {/* Widebody low-slung crimson sport coupe */}
          <path
            d="M-120 -15 C-118 -36 -96 -46 -64 -49 L-22 -75 L40 -73 L88 -49 L116 -42 L116 -15 Z"
            fill={`url(#${uid}-coupeRed)`}
            stroke="#090d16"
            strokeWidth="3"
            strokeLinejoin="round"
          />
          {/* Carbon front splitter & side skirt */}
          <path d="M-124 -17 L-94 -17 L-96 -12 L-122 -12 Z" fill="#0f172a" />
          <rect x="-44" y="-19" width="88" height="5" rx="2" fill="#0f172a" />
          {/* Gloss specular highlight along roofline & fender */}
          <path d="M-108 -36 Q-64 -47 -24 -46 M-18 -72 L36 -70" fill="none" stroke="rgba(255,255,255,0.45)" strokeWidth="2.2" strokeLinecap="round" />
          {/* Sculpted side aero gill vent */}
          <path d="M-36 -40 L-18 -40 L-24 -26 L-40 -26 Z" fill="#0f172a" stroke="#7f1d1d" strokeWidth="1.5" />
          <line x1="-34" y1="-35" x2="-22" y2="-35" stroke="#ef4444" strokeWidth="1.4" />
          <line x1="-36" y1="-30" x2="-24" y2="-30" stroke="#ef4444" strokeWidth="1.4" />
          {/* Smoked coupe glass + mirror */}
          <path
            d="M-46 -49 L-18 -68 L34 -67 L72 -49 Z"
            fill={`url(#${uid}-glassDark)`}
            stroke="#090d16"
            strokeWidth="2.2"
          />
          <path d="M-16 -66 L2 -66 L-18 -51 L-34 -51 Z" fill="rgba(255,255,255,0.22)" />
          <path d="M-44 -50 L-35 -56 L-32 -50 Z" fill="#0f172a" />
          {/* Fierce swept LED headlamp & red tail bar */}
          <path d="M-117 -34 L-88 -39 L-95 -29 L-117 -27 Z" fill="#fef08a" stroke="#090d16" strokeWidth="1.6" />
          <path d="M98 -40 L116 -38 L116 -32 L95 -33 Z" fill="#fb7185" stroke="#090d16" strokeWidth="1.6" />
          {/* Matte-black performance alloys with crimson Brembo calipers */}
          <DetailedWheel cx={-71} cy={-17} r={23} rimColor="#64748b" rimDark="#090d16" caliperColor="#ef4444" spokes={7} uid={uid} />
          <DetailedWheel cx={71} cy={-17} r={23} rimColor="#64748b" rimDark="#090d16" caliperColor="#ef4444" spokes={7} uid={uid} />
        </g>
      )}

      {/* 8. OBSIDIAN & GOLD APEX SUPERCAR */}
      {carId === 'car_hyper' && (
        <g>
          {/* Subtle golden showroom underglow */}
          <ellipse cx="0" cy="1" rx="112" ry="6" fill="#f59e0b" opacity="0.22" />
          {showHeadlightBeam && (
            <path d="M-122 -28 L-186 -14 L-186 -44 Z" fill={`url(#${uid}-beam)`} />
          )}
          {/* Forged carbon swan-neck GT rear wing */}
          <path d="M84 -49 L98 -74 L122 -74 L110 -46 Z" fill="#090d16" stroke={`url(#${uid}-goldTrim)`} strokeWidth="2" />
          <line x1="98" y1="-74" x2="122" y2="-74" stroke="#fde047" strokeWidth="2.4" />
          {/* Aerodynamic wedge obsidian hypercar chassis */}
          <path
            d="M-124 -13 C-120 -33 -92 -44 -56 -47 L-16 -71 L42 -69 L94 -46 L120 -39 L120 -13 Z"
            fill={`url(#${uid}-hyperObsidian)`}
            stroke={`url(#${uid}-goldTrim)`}
            strokeWidth="2.6"
            strokeLinejoin="round"
          />
          {/* Specular obsidian top sheen */}
          <path d="M-104 -34 Q-58 -45 -18 -46 M-12 -68 L38 -66" fill="none" stroke="rgba(255,255,255,0.34)" strokeWidth="2" strokeLinecap="round" />
          {/* Sculpted side carbon air-intake scoop with gold blade */}
          <polygon points="4,-46 44,-46 30,-26 -2,-26" fill="#020617" stroke="#f59e0b" strokeWidth="1.8" />
          <line x1="8" y1="-39" x2="36" y2="-39" stroke="#fbbf24" strokeWidth="1.4" opacity="0.8" />
          <line x1="4" y1="-33" x2="31" y2="-33" stroke="#fbbf24" strokeWidth="1.4" opacity="0.6" />
          {/* Continuous gold lower aero splitter & skirt stripe */}
          <path d="M-122 -16 L-94 -16 M-44 -18 L44 -18 M96 -16 L120 -16" stroke="#fbbf24" strokeWidth="2.6" strokeLinecap="round" />
          {/* Fighter-jet canopy glass */}
          <path
            d="M-42 -47 L-14 -65 L36 -63 L69 -47 Z"
            fill={`url(#${uid}-glassDark)`}
            stroke="#fbbf24"
            strokeWidth="1.8"
          />
          <path d="M-12 -63 L8 -62 L-16 -49 L-34 -49 Z" fill="rgba(254,240,138,0.22)" />
          {/* Razor-sharp laser LED blade headlamp + plasma red rear taillight */}
          <path d="M-120 -29 L-86 -36 L-93 -27 L-118 -23 Z" fill="#fef08a" />
          <line x1="-118" y1="-26" x2="-90" y2="-32" stroke="#ffffff" strokeWidth="1.6" />
          <path d="M102 -38 L120 -36 L120 -30 L98 -32 Z" fill="#f43f5e" />
          {/* Forged gold-lip center-lock hypercar wheels */}
          <DetailedWheel cx={-73} cy={-16} r={24} rimColor="#475569" rimDark="#020617" caliperColor="#fbbf24" spokes={8} goldLip uid={uid} />
          <DetailedWheel cx={73} cy={-16} r={24} rimColor="#475569" rimDark="#020617" caliperColor="#fbbf24" spokes={8} goldLip uid={uid} />
        </g>
      )}
    </g>
  );
};

/**
 * Standalone responsive SVG card emblem for Shop -> Cars tab.
 */
export const VehicleCardIcon: React.FC<{ carId: string; className?: string }> = ({
  carId,
  className = 'w-full h-full',
}) => (
  <svg
    viewBox="-138 -104 276 116"
    preserveAspectRatio="xMidYMid meet"
    className={className}
    aria-hidden="true"
  >
    <VehicleArtwork carId={carId} mode="card" showHeadlightBeam={false} />
  </svg>
);
