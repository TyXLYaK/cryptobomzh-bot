import React from 'react';
import type { StoryMood } from '../data/storyData';

export type StoryCharacterKey =
  | 'alex'
  | 'satoshi'
  | 'katya'
  | 'nick'
  | 'max'
  | 'victor'
  | 'artem';

export type AlexOutfitTier =
  | 'alley'
  | 'hoodie'
  | 'windbreaker'
  | 'casual'
  | 'founder'
  | 'suit'
  | 'italian'
  | 'tux';

interface StoryCharacterSpriteProps {
  character: StoryCharacterKey;
  mood: StoryMood;
  alexOutfit?: AlexOutfitTier;
  flipHorizontal?: boolean;
  className?: string;
}

interface OutfitColors {
  jacket: string;
  jacketDark: string;
  inner: string;
  pants?: string;
  style:
    | 'puffer'
    | 'hoodie'
    | 'windbreaker'
    | 'cardigan'
    | 'turtleneck'
    | 'blazer'
    | 'suit'
    | 'tux';
  headgear: 'beanie' | 'cap' | 'tophat' | 'none';
  glasses: 'none' | 'thin' | 'shades';
  tie?: string;
  bowtie?: boolean;
  goldAccent?: boolean;
  neatHair?: boolean;
}

const ALEX_OUTFIT_MAP: Record<AlexOutfitTier, OutfitColors> = {
  alley: {
    jacket: '#1e3a5f',
    jacketDark: '#142642',
    inner: '#f97316',
    style: 'puffer',
    headgear: 'beanie',
    glasses: 'none',
  },
  hoodie: {
    jacket: '#059669',
    jacketDark: '#047857',
    inner: '#d1fae5',
    style: 'hoodie',
    headgear: 'none',
    glasses: 'none',
  },
  windbreaker: {
    jacket: '#0284c7',
    jacketDark: '#0369a1',
    inner: '#0f172a',
    style: 'windbreaker',
    headgear: 'cap',
    glasses: 'none',
  },
  casual: {
    jacket: '#334155',
    jacketDark: '#1e293b',
    inner: '#f1f5f9',
    style: 'cardigan',
    headgear: 'none',
    glasses: 'none',
    neatHair: true,
  },
  founder: {
    jacket: '#18181b',
    jacketDark: '#09090b',
    inner: '#27272a',
    style: 'turtleneck',
    headgear: 'none',
    glasses: 'thin',
    neatHair: true,
  },
  suit: {
    jacket: '#1e3a8a',
    jacketDark: '#172554',
    inner: '#ffffff',
    style: 'blazer',
    headgear: 'none',
    glasses: 'none',
    tie: '#dc2626',
    neatHair: true,
  },
  italian: {
    jacket: '#1f2937',
    jacketDark: '#111827',
    inner: '#f8fafc',
    style: 'suit',
    headgear: 'none',
    glasses: 'shades',
    tie: '#f59e0b',
    goldAccent: true,
    neatHair: true,
  },
  tux: {
    jacket: '#09090b',
    jacketDark: '#020617',
    inner: '#ffffff',
    style: 'tux',
    headgear: 'tophat',
    glasses: 'none',
    bowtie: true,
    goldAccent: true,
    neatHair: true,
  },
};

const Eyebrows: React.FC<{ mood: StoryMood; color?: string }> = ({
  mood,
  color = '#0f172a',
}) => {
  if (mood === 'sad') {
    return (
      <>
        <path
          d="M68 65 Q76 59 83 63"
          fill="none"
          stroke={color}
          strokeWidth="2.8"
          strokeLinecap="round"
        />
        <path
          d="M97 63 Q104 59 112 65"
          fill="none"
          stroke={color}
          strokeWidth="2.8"
          strokeLinecap="round"
        />
      </>
    );
  }
  if (mood === 'determined') {
    return (
      <>
        <line
          x1="68"
          y1="60"
          x2="83"
          y2="65"
          stroke={color}
          strokeWidth="3"
          strokeLinecap="round"
        />
        <line
          x1="112"
          y1="60"
          x2="97"
          y2="65"
          stroke={color}
          strokeWidth="3"
          strokeLinecap="round"
        />
      </>
    );
  }
  return (
    <>
      <path
        d="M68 62 Q76 57.5 83.5 62"
        fill="none"
        stroke={color}
        strokeWidth="2.8"
        strokeLinecap="round"
      />
      <path
        d="M96.5 62 Q104 57.5 112 62"
        fill="none"
        stroke={color}
        strokeWidth="2.8"
        strokeLinecap="round"
      />
    </>
  );
};

const HumanMouth: React.FC<{ mood: StoryMood; showTear?: boolean }> = ({
  mood,
  showTear = true,
}) => {
  if (mood === 'sad') {
    return (
      <>
        <path
          d="M81 101 Q90 94 99 101"
          fill="none"
          stroke="#0f172a"
          strokeWidth="2.8"
          strokeLinecap="round"
        />
        {showTear && (
          <path d="M115 83 Q120 89 115 94 Q110 89 115 83 Z" fill="#38bdf8" />
        )}
      </>
    );
  }
  if (mood === 'determined') {
    return (
      <path
        d="M82 99 L98 96"
        fill="none"
        stroke="#0f172a"
        strokeWidth="2.8"
        strokeLinecap="round"
      />
    );
  }
  if (mood === 'proud' || mood === 'wealthy') {
    return (
      <path
        d="M79 95 Q90 107.5 101 95 Z"
        fill="#ffffff"
        stroke="#0f172a"
        strokeWidth="2.3"
        strokeLinejoin="round"
      />
    );
  }
  return (
    <path
      d="M80 96 Q90 105 100 96"
      fill="none"
      stroke="#0f172a"
      strokeWidth="2.8"
      strokeLinecap="round"
    />
  );
};

const HumanEyes: React.FC<{
  irisColor: string;
  glasses?: 'none' | 'thin' | 'shades';
  mood: StoryMood;
  lashes?: boolean;
}> = ({ irisColor, glasses = 'none', mood, lashes = false }) => {
  if (glasses === 'shades') {
    return (
      <g>
        <rect
          x="63"
          y="67"
          width="24"
          height="14.5"
          rx="4.5"
          fill="#09090b"
          stroke="#0f172a"
          strokeWidth="2.4"
        />
        <rect
          x="93"
          y="67"
          width="24"
          height="14.5"
          rx="4.5"
          fill="#09090b"
          stroke="#0f172a"
          strokeWidth="2.4"
        />
        <line x1="87" y1="73" x2="93" y2="73" stroke="#0f172a" strokeWidth="2.8" />
        <path
          d="M67 69.5 L75 69.5 L70 79 L66 79 Z"
          fill="rgba(148,163,184,0.45)"
        />
        <path
          d="M97 69.5 L105 69.5 L100 79 L96 79 Z"
          fill="rgba(148,163,184,0.45)"
        />
      </g>
    );
  }

  const eyeScaleY = mood === 'happy' ? 0.92 : 1;

  return (
    <g>
      <ellipse
        cx="76"
        cy="75"
        rx="6.2"
        ry={6.8 * eyeScaleY}
        fill="#ffffff"
        stroke="#0f172a"
        strokeWidth="2.2"
      />
      <ellipse
        cx="104"
        cy="75"
        rx="6.2"
        ry={6.8 * eyeScaleY}
        fill="#ffffff"
        stroke="#0f172a"
        strokeWidth="2.2"
      />
      {lashes && (
        <>
          <path
            d="M69 71 L66 68 M111 71 L114 68"
            stroke="#0f172a"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </>
      )}
      <circle cx="77" cy="75.5" r="3.8" fill={irisColor} />
      <circle cx="105" cy="75.5" r="3.8" fill={irisColor} />
      <circle cx="77" cy="75.5" r="2.1" fill="#0f172a" />
      <circle cx="105" cy="75.5" r="2.1" fill="#0f172a" />
      <circle cx="78.6" cy="73.4" r="1.35" fill="#ffffff" />
      <circle cx="106.6" cy="73.4" r="1.35" fill="#ffffff" />
      <circle cx="75.4" cy="77.2" r="0.65" fill="#ffffff" />
      <circle cx="103.4" cy="77.2" r="0.65" fill="#ffffff" />
      {glasses === 'thin' && (
        <>
          <rect
            x="65"
            y="66.5"
            width="22"
            height="16.5"
            rx="4.5"
            fill="rgba(56,189,248,0.1)"
            stroke="#94a3b8"
            strokeWidth="2"
          />
          <rect
            x="93"
            y="66.5"
            width="22"
            height="16.5"
            rx="4.5"
            fill="rgba(56,189,248,0.1)"
            stroke="#94a3b8"
            strokeWidth="2"
          />
          <line x1="87" y1="74" x2="93" y2="74" stroke="#94a3b8" strokeWidth="2" />
        </>
      )}
    </g>
  );
};

const AlexPortrait: React.FC<{ mood: StoryMood; outfit: AlexOutfitTier }> = ({
  mood,
  outfit,
}) => {
  const o = ALEX_OUTFIT_MAP[outfit] || ALEX_OUTFIT_MAP.alley;

  return (
    <g>
      {/* Left & Right Shoulders / Arms */}
      <path
        d="M46 142 C32 152 29 180 35 206 L58 206 L58 152 Z"
        fill={o.jacketDark}
        stroke="#0f172a"
        strokeWidth="3"
        strokeLinejoin="round"
      />
      <path
        d="M134 142 C148 152 151 180 145 206 L122 206 L122 152 Z"
        fill={o.jacketDark}
        stroke="#0f172a"
        strokeWidth="3"
        strokeLinejoin="round"
      />

      {/* Torso / Outfit */}
      <path
        d="M47 139 C50 125 68 120 90 120 C112 120 130 125 133 139 L128 208 L52 208 Z"
        fill={o.jacket}
        stroke="#0f172a"
        strokeWidth="3.2"
        strokeLinejoin="round"
      />
      <path
        d="M55 130 Q72 123 90 123 Q108 123 125 130"
        fill="none"
        stroke="rgba(255,255,255,0.22)"
        strokeWidth="2.5"
        strokeLinecap="round"
      />

      {o.style === 'puffer' && (
        <>
          <path d="M51 158 Q90 164 129 158" stroke={o.jacketDark} strokeWidth="3" fill="none" />
          <path d="M51 182 Q90 188 129 182" stroke={o.jacketDark} strokeWidth="3" fill="none" />
          <path d="M74 122 L90 149 L106 122" fill={o.inner} stroke="#0f172a" strokeWidth="2.4" />
          <line x1="90" y1="149" x2="90" y2="207" stroke="#f97316" strokeWidth="3" />
          <rect
            x="103"
            y="153"
            width="15"
            height="17"
            rx="2.5"
            fill={o.jacketDark}
            stroke="#f97316"
            strokeWidth="1.5"
          />
        </>
      )}

      {o.style === 'hoodie' && (
        <>
          <path
            d="M61 127 Q90 148 119 127"
            fill="none"
            stroke={o.jacketDark}
            strokeWidth="7.5"
            strokeLinecap="round"
          />
          <line x1="80" y1="138" x2="79" y2="167" stroke="#ecfdf5" strokeWidth="2.5" strokeLinecap="round" />
          <line x1="100" y1="138" x2="101" y2="167" stroke="#ecfdf5" strokeWidth="2.5" strokeLinecap="round" />
          <circle cx="90" cy="174" r="12" fill="rgba(6,78,59,0.55)" stroke="#34d399" strokeWidth="1.8" />
          <text x="90" y="180" textAnchor="middle" fontSize="16" fontWeight="900" fill="#a7f3d0">
            ₿
          </text>
        </>
      )}

      {o.style === 'windbreaker' && (
        <>
          <path d="M49 160 L131 160" stroke="#e0f2fe" strokeWidth="5.5" />
          <path d="M50 169 L130 169" stroke="#0369a1" strokeWidth="4" />
          <line x1="90" y1="125" x2="90" y2="207" stroke="#0f172a" strokeWidth="2.5" />
          <circle cx="109" cy="145" r="4.8" fill="#38bdf8" stroke="#e0f2fe" strokeWidth="1.4" />
        </>
      )}

      {o.style === 'cardigan' && (
        <>
          <polygon points="71,123 109,123 90,174" fill={o.inner} stroke="#0f172a" strokeWidth="2.2" />
          <circle cx="90" cy="184" r="2.8" fill="#cbd5e1" stroke="#0f172a" strokeWidth="1" />
          <circle cx="90" cy="199" r="2.8" fill="#cbd5e1" stroke="#0f172a" strokeWidth="1" />
        </>
      )}

      {o.style === 'turtleneck' && (
        <>
          <rect x="73" y="109" width="34" height="20" rx="6" fill="#18181b" stroke="#0f172a" strokeWidth="2.6" />
          <line x1="77" y1="117" x2="103" y2="117" stroke="#3f3f46" strokeWidth="1.8" />
          <line x1="77" y1="123" x2="103" y2="123" stroke="#27272a" strokeWidth="1.6" />
        </>
      )}

      {(o.style === 'blazer' || o.style === 'suit' || o.style === 'tux') && (
        <>
          <polygon points="70,122 110,122 90,178" fill={o.inner} stroke="#0f172a" strokeWidth="2.2" />
          <polygon points="70,122 60,141 74,174 90,178" fill={o.jacketDark} stroke="#0f172a" strokeWidth="2.2" />
          <polygon points="110,122 120,141 106,174 90,178" fill={o.jacketDark} stroke="#0f172a" strokeWidth="2.2" />
          {o.tie && (
            <>
              <polygon points="85,131 95,131 98,169 90,180 82,169" fill={o.tie} stroke="#0f172a" strokeWidth="1.8" />
              <polygon points="85,127 95,127 92.5,134 87.5,134" fill={o.tie} stroke="#0f172a" strokeWidth="1.5" />
            </>
          )}
          {o.bowtie && (
            <g>
              <polygon points="78,128 90,135 78,142" fill="#fbbf24" stroke="#0f172a" strokeWidth="1.7" />
              <polygon points="102,128 90,135 102,142" fill="#fbbf24" stroke="#0f172a" strokeWidth="1.7" />
              <circle cx="90" cy="135" r="3.4" fill="#f59e0b" stroke="#0f172a" strokeWidth="1.5" />
            </g>
          )}
          <polygon
            points="106,161 121,161 116,150"
            fill={o.goldAccent ? '#fbbf24' : '#f1f5f9'}
            stroke="#0f172a"
            strokeWidth="1.2"
          />
        </>
      )}

      {/* Holding Trading Phone near chest */}
      <g transform="translate(120, 158) rotate(10)">
        <rect x="0" y="0" width="18" height="30" rx="4" fill="#0f172a" stroke="#020617" strokeWidth="2.2" />
        <rect x="2.5" y="3.5" width="13" height="22" rx="1.8" fill="#064e3b" />
        <rect x="4" y="15" width="2.3" height="6" rx="0.5" fill="#f43f5e" />
        <rect x="8" y="10" width="2.3" height="9" rx="0.5" fill="#34d399" />
        <rect x="12" y="6" width="2.3" height="10" rx="0.5" fill="#4ade80" />
      </g>

      {/* Neck & Chin Shadow */}
      <rect x="80" y="105" width="20" height="22" rx="7" fill="#de9e71" stroke="#0f172a" strokeWidth="2.6" />
      <path d="M81 109 Q90 116 99 109" fill="#b97a52" opacity="0.7" />

      {/* Consistent Alex Ears */}
      <circle cx="56" cy="77" r="7.8" fill="url(#storySkin)" stroke="#0f172a" strokeWidth="2.5" />
      <circle cx="124" cy="77" r="7.8" fill="url(#storySkin)" stroke="#0f172a" strokeWidth="2.5" />

      {/* Consistent Alex Head Shape — NEVER changes across chapters */}
      <path
        d="M57 69 C57 40 73 31 90 31 C107 31 123 40 123 69 C123 96 109 113 90 113 C71 113 57 96 57 69 Z"
        fill="url(#storySkin)"
        stroke="#0f172a"
        strokeWidth="3.2"
      />
      <path
        d="M63 63 C63 47 74 38 85 36"
        fill="none"
        stroke="rgba(255,255,255,0.4)"
        strokeWidth="2.4"
        strokeLinecap="round"
      />

      {/* Blush */}
      <ellipse cx="69" cy="87" rx="6.2" ry="3.2" fill="#fb7185" opacity={mood === 'sad' ? 0.36 : 0.22} />
      <ellipse cx="111" cy="87" rx="6.2" ry="3.2" fill="#fb7185" opacity={mood === 'sad' ? 0.36 : 0.22} />

      {/* Hair / Headwear */}
      {o.headgear === 'beanie' ? (
        <g>
          <path
            d="M54 63 C54 30 70 19 90 19 C110 19 126 30 126 63 Z"
            fill="url(#storyBeanie)"
            stroke="#0f172a"
            strokeWidth="3"
          />
          <rect x="52" y="51" width="76" height="15" rx="7.5" fill="#ea580c" stroke="#0f172a" strokeWidth="2.8" />
          <circle cx="90" cy="15" r="8.5" fill="#fb923c" stroke="#0f172a" strokeWidth="2.6" />
          <circle cx="87" cy="12" r="2.3" fill="#fed7aa" />
        </g>
      ) : o.headgear === 'cap' ? (
        <g>
          <path
            d="M55 61 C56 30 73 22 90 22 C107 22 124 30 125 61 Z"
            fill="#0284c7"
            stroke="#0f172a"
            strokeWidth="3"
          />
          <circle cx="90" cy="41" r="6.2" fill="#e0f2fe" />
          <text x="90" y="44" textAnchor="middle" fontSize="8.5" fontWeight="900" fill="#0369a1">
            ₿
          </text>
          <path d="M56 56 L142 60 C138 68 112 68 56 64 Z" fill="#0369a1" stroke="#0f172a" strokeWidth="2.6" />
        </g>
      ) : o.headgear === 'tophat' ? (
        <g>
          <path d="M57 61 C57 38 73 31 90 31 C107 31 123 38 123 61 C111 49 69 49 57 61 Z" fill="#291d14" stroke="#0f172a" strokeWidth="2.6" />
          <rect x="66" y="4" width="48" height="36" rx="4" fill="#09090b" stroke="#0f172a" strokeWidth="2.8" />
          <rect x="66" y="30" width="48" height="7" fill="#fbbf24" />
          <rect x="51" y="37" width="78" height="9" rx="4.5" fill="#09090b" stroke="#0f172a" strokeWidth="2.8" />
        </g>
      ) : o.neatHair ? (
        <g>
          <path
            d="M55 68 C51 39 69 20 93 21 C114 22 128 37 125 68 C119 54 109 46 96 45 C85 44 73 51 64 53 C59 59 57 63 55 68 Z"
            fill="url(#storyHairBrown)"
            stroke="#0f172a"
            strokeWidth="3"
            strokeLinejoin="round"
          />
          <path d="M68 35 Q88 27 108 35" fill="none" stroke="rgba(255,255,255,0.24)" strokeWidth="2.5" strokeLinecap="round" />
        </g>
      ) : (
        <g>
          <path
            d="M55 68 C50 42 61 26 76 25 L81 17 L90 25 L103 18 L110 27 C124 31 129 47 125 68 C119 52 109 49 98 51 L90 44 L79 53 L69 47 C63 53 59 61 55 68 Z"
            fill="url(#storyHairBrown)"
            stroke="#0f172a"
            strokeWidth="3"
            strokeLinejoin="round"
          />
          <path d="M68 37 Q85 30 101 36" fill="none" stroke="rgba(255,255,255,0.22)" strokeWidth="2.4" strokeLinecap="round" />
        </g>
      )}

      <Eyebrows mood={mood} />
      <HumanEyes irisColor="#1d4ed8" glasses={o.glasses} mood={mood} />

      {/* Consistent Alex Nose */}
      <path
        d="M90 79 L87.5 87 L92.5 87"
        fill="none"
        stroke="#b97a52"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <HumanMouth mood={mood} />
    </g>
  );
};

const SatoshiPortrait: React.FC<{ mood: StoryMood }> = ({ mood }) => {
  const isHappy = mood === 'happy' || mood === 'proud';
  const isWealthy = mood === 'wealthy';

  return (
    <g transform="translate(0, 14)">
      {/* Tail */}
      <path
        d={isHappy || isWealthy ? 'M122 174 C152 162 162 120 142 96' : 'M122 176 C146 178 154 156 144 144'}
        fill="none"
        stroke="#0f172a"
        strokeWidth="15"
        strokeLinecap="round"
      />
      <path
        d={isHappy || isWealthy ? 'M122 174 C152 162 162 120 142 96' : 'M122 176 C146 178 154 156 144 144'}
        fill="none"
        stroke="url(#storyCatFur)"
        strokeWidth="9.5"
        strokeLinecap="round"
      />
      <circle cx={isHappy || isWealthy ? 142 : 144} cy={isHappy || isWealthy ? 96 : 144} r="5.5" fill="#ffedd5" />

      {/* Body */}
      <path
        d="M52 194 C44 144 65 118 90 118 C115 118 136 144 128 194 Z"
        fill="url(#storyCatFur)"
        stroke="#0f172a"
        strokeWidth="3.2"
        strokeLinejoin="round"
      />
      <path d="M72 145 C69 166 76 188 90 190 C104 188 111 166 108 145 C101 140 79 140 72 145 Z" fill="#ffedd5" />

      {/* Collar & Gold BTC Tag */}
      <path d="M64 134 Q90 145 116 134" fill="none" stroke="#dc2626" strokeWidth="7" strokeLinecap="round" />
      <circle cx="90" cy="144" r="8" fill="#fbbf24" stroke="#0f172a" strokeWidth="2" />
      <text x="90" y="148" textAnchor="middle" fontSize="10" fontWeight="900" fill="#78350f">
        ₿
      </text>

      {/* Ears */}
      <path d="M56 82 L44 38 L80 62 Z" fill="url(#storyCatFur)" stroke="#0f172a" strokeWidth="3.2" strokeLinejoin="round" />
      <path d="M60 76 L53 50 L74 64 Z" fill="#fda4af" />
      <path d="M124 82 L136 38 L100 62 Z" fill="url(#storyCatFur)" stroke="#0f172a" strokeWidth="3.2" strokeLinejoin="round" />
      <path d="M120 76 L127 50 L106 64 Z" fill="#fda4af" />

      {/* Head */}
      <ellipse cx="90" cy="92" rx="38" ry="31" fill="url(#storyCatFur)" stroke="#0f172a" strokeWidth="3.2" />
      <ellipse cx="90" cy="106" rx="18" ry="11.5" fill="#ffedd5" />
      {/* Tabby Stripes */}
      <path
        d="M80 65 L84 77 M90 62 L90 77 M100 65 L96 77"
        stroke="#9a3412"
        strokeWidth="3.2"
        strokeLinecap="round"
      />

      {/* Eyes */}
      {isWealthy ? (
        <g>
          <rect x="61" y="81" width="24" height="14" rx="4" fill="#09090b" stroke="#0f172a" strokeWidth="2.2" />
          <rect x="95" y="81" width="24" height="14" rx="4" fill="#09090b" stroke="#0f172a" strokeWidth="2.2" />
          <line x1="85" y1="87" x2="95" y2="87" stroke="#0f172a" strokeWidth="2.8" />
          <path d="M65 83 L73 83 L68 92 L64 92 Z" fill="rgba(251,191,36,0.45)" />
          <path d="M99 83 L107 83 L102 92 L98 92 Z" fill="rgba(251,191,36,0.45)" />
        </g>
      ) : isHappy ? (
        <>
          <path d="M67 91 Q75 80 83 91" fill="none" stroke="#0f172a" strokeWidth="3.4" strokeLinecap="round" />
          <path d="M97 91 Q105 80 113 91" fill="none" stroke="#0f172a" strokeWidth="3.4" strokeLinecap="round" />
          <ellipse cx="66" cy="99" rx="5.5" ry="3" fill="#fb7185" opacity="0.5" />
          <ellipse cx="114" cy="99" rx="5.5" ry="3" fill="#fb7185" opacity="0.5" />
        </>
      ) : (
        <>
          <ellipse cx="75" cy="90" rx="8" ry="8.5" fill="#34d399" stroke="#0f172a" strokeWidth="2.2" />
          <ellipse cx="105" cy="90" rx="8" ry="8.5" fill="#34d399" stroke="#0f172a" strokeWidth="2.2" />
          <ellipse cx="75" cy="90" rx="3.3" ry="6.2" fill="#0f172a" />
          <ellipse cx="105" cy="90" rx="3.3" ry="6.2" fill="#0f172a" />
          <circle cx="77.5" cy="87" r="2.2" fill="#ffffff" />
          <circle cx="107.5" cy="87" r="2.2" fill="#ffffff" />
          {mood === 'sad' && (
            <>
              <path d="M65 79 Q75 75 83 80" stroke="#0f172a" strokeWidth="2.6" fill="none" strokeLinecap="round" />
              <path d="M97 80 Q105 75 115 79" stroke="#0f172a" strokeWidth="2.6" fill="none" strokeLinecap="round" />
            </>
          )}
        </>
      )}

      {/* Pink Nose & Whiskers */}
      <polygon points="85,102 95,102 90,108" fill="#fb7185" stroke="#0f172a" strokeWidth="1.2" />
      <path d="M81 110 Q85.5 115 90 110 Q94.5 115 99 110" fill="none" stroke="#0f172a" strokeWidth="2.4" strokeLinecap="round" />
      <path
        d="M64 101 L43 96 M64 106 L43 106 M65 111 L47 115 M116 101 L137 96 M116 106 L137 106 M115 111 L133 115"
        stroke="#0f172a"
        strokeWidth="1.8"
        strokeLinecap="round"
        opacity="0.75"
      />
    </g>
  );
};

const KatyaPortrait: React.FC<{ mood: StoryMood }> = ({ mood }) => (
  <g>
    {/* Warm Chestnut Back Hair */}
    <path
      d="M50 75 C46 102 52 126 60 134 L120 134 C128 126 134 102 130 75 Z"
      fill="#7c2d12"
      stroke="#0f172a"
      strokeWidth="3"
    />

    {/* Shoulders & Cream Sweater */}
    <path
      d="M46 142 C32 152 29 180 35 206 L58 206 L58 152 Z"
      fill="#e2e8f0"
      stroke="#0f172a"
      strokeWidth="3"
    />
    <path
      d="M134 142 C148 152 151 180 145 206 L122 206 L122 152 Z"
      fill="#e2e8f0"
      stroke="#0f172a"
      strokeWidth="3"
    />
    <path
      d="M48 139 C51 125 69 120 90 120 C111 120 129 125 132 139 L128 208 L52 208 Z"
      fill="#f8fafc"
      stroke="#0f172a"
      strokeWidth="3.2"
    />
    {/* Emerald Barista Apron */}
    <path
      d="M64 128 L116 128 L121 208 L59 208 Z"
      fill="#059669"
      stroke="#0f172a"
      strokeWidth="2.8"
    />
    <line x1="72" y1="120" x2="70" y2="132" stroke="#047857" strokeWidth="6" strokeLinecap="round" />
    <line x1="108" y1="120" x2="110" y2="132" stroke="#047857" strokeWidth="6" strokeLinecap="round" />
    <circle cx="90" cy="162" r="10.5" fill="#ecfdf5" stroke="#047857" strokeWidth="1.8" />
    <text x="90" y="166" textAnchor="middle" fontSize="11">
      ☕
    </text>

    {/* Neck */}
    <rect x="81" y="105" width="18" height="22" rx="7" fill="#e5a980" stroke="#0f172a" strokeWidth="2.5" />
    {/* Head */}
    <path
      d="M59 69 C59 41 74 32 90 32 C106 32 121 41 121 69 C121 95 107 112 90 112 C73 112 59 95 59 69 Z"
      fill="url(#storySkinLight)"
      stroke="#0f172a"
      strokeWidth="3"
    />
    {/* Blush */}
    <ellipse cx="69" cy="87" rx="6" ry="3.2" fill="#fb7185" opacity="0.32" />
    <ellipse cx="111" cy="87" rx="6" ry="3.2" fill="#fb7185" opacity="0.32" />

    {/* Chestnut Bangs & Ponytail */}
    <circle cx="122" cy="40" r="13" fill="#9a3412" stroke="#0f172a" strokeWidth="2.8" />
    <path
      d="M55 72 C53 38 71 21 90 21 C111 21 127 38 124 72 C117 55 103 44 90 48 C77 44 63 55 55 72 Z"
      fill="#9a3412"
      stroke="#0f172a"
      strokeWidth="3"
    />

    <Eyebrows mood={mood} color="#431407" />
    <HumanEyes irisColor="#059669" mood={mood} lashes />
    <path d="M90 79 L88 86 L92 86" fill="none" stroke="#b97a52" strokeWidth="2" strokeLinecap="round" />
    <HumanMouth mood={mood} showTear={false} />
  </g>
);

const AllyPortrait: React.FC<{
  character: 'nick' | 'max' | 'victor' | 'artem';
  mood: StoryMood;
}> = ({ character, mood }) => {
  const isNick = character === 'nick';
  const isMax = character === 'max';
  const isVictor = character === 'victor';

  const jacket = isNick ? '#1d4ed8' : isMax ? '#6d28d9' : isVictor ? '#1e293b' : '#18181b';
  const jacketDark = isNick ? '#1e40af' : isMax ? '#5b21b6' : '#0f172a';
  const inner = isNick ? '#fed7aa' : isMax ? '#ede9fe' : '#f8fafc';
  const tie = isVictor ? '#38bdf8' : character === 'artem' ? '#fbbf24' : undefined;

  return (
    <g>
      <path
        d="M46 142 C32 152 29 180 35 206 L58 206 L58 152 Z"
        fill={jacketDark}
        stroke="#0f172a"
        strokeWidth="3"
      />
      <path
        d="M134 142 C148 152 151 180 145 206 L122 206 L122 152 Z"
        fill={jacketDark}
        stroke="#0f172a"
        strokeWidth="3"
      />
      <path
        d="M47 139 C50 125 68 120 90 120 C112 120 130 125 133 139 L128 208 L52 208 Z"
        fill={jacket}
        stroke="#0f172a"
        strokeWidth="3.2"
      />

      {isNick && (
        <>
          <rect x="65" y="138" width="50" height="70" rx="4" fill="#1e3a8a" stroke="#0f172a" strokeWidth="2.4" />
          <line x1="73" y1="122" x2="73" y2="144" stroke="#1e40af" strokeWidth="8" />
          <line x1="107" y1="122" x2="107" y2="144" stroke="#1e40af" strokeWidth="8" />
          <circle cx="73" cy="142" r="2.5" fill="#fbbf24" />
          <circle cx="107" cy="142" r="2.5" fill="#fbbf24" />
          <rect x="78" y="156" width="24" height="18" rx="3" fill="#1e40af" stroke="#0f172a" strokeWidth="1.6" />
        </>
      )}

      {isMax && (
        <>
          <path d="M64 126 Q90 142 116 126" fill="none" stroke="#4c1d95" strokeWidth="6" strokeLinecap="round" />
          {/* Headphones around neck */}
          <path d="M67 125 Q90 146 113 125" fill="none" stroke="#0f172a" strokeWidth="4.5" strokeLinecap="round" />
          <rect x="61" y="121" width="9" height="15" rx="4" fill="#38bdf8" stroke="#0f172a" strokeWidth="2" />
          <rect x="110" y="121" width="9" height="15" rx="4" fill="#38bdf8" stroke="#0f172a" strokeWidth="2" />
        </>
      )}

      {(isVictor || character === 'artem') && (
        <>
          <polygon points="71,122 109,122 90,175" fill={inner} stroke="#0f172a" strokeWidth="2.2" />
          {tie && (
            <polygon points="86,130 94,130 96.5,168 90,177 83.5,168" fill={tie} stroke="#0f172a" strokeWidth="1.6" />
          )}
          <polygon points="107,158 120,158 116,148" fill="#fbbf24" stroke="#0f172a" strokeWidth="1.2" />
        </>
      )}

      {/* Neck & Ears */}
      <rect x="80" y="105" width="20" height="22" rx="7" fill="#de9e71" stroke="#0f172a" strokeWidth="2.6" />
      <circle cx="56" cy="77" r="7.5" fill="url(#storySkin)" stroke="#0f172a" strokeWidth="2.5" />
      <circle cx="124" cy="77" r="7.5" fill="url(#storySkin)" stroke="#0f172a" strokeWidth="2.5" />

      {/* Head */}
      <path
        d="M57 69 C57 40 73 31 90 31 C107 31 123 40 123 69 C123 96 109 113 90 113 C71 113 57 96 57 69 Z"
        fill="url(#storySkin)"
        stroke="#0f172a"
        strokeWidth="3.2"
      />

      {/* Nick Mustache & Beard / Artem Trimmed Beard */}
      {isNick && (
        <path
          d="M66 93 Q90 88 114 93 C112 108 101 115 90 115 C79 115 68 108 66 93 Z"
          fill="#64748b"
          stroke="#0f172a"
          strokeWidth="2.2"
        />
      )}
      {character === 'artem' && (
        <path
          d="M64 90 C68 106 79 114 90 114 C101 114 112 106 116 90 L110 92 C105 103 97 107 90 107 C83 107 75 103 70 92 Z"
          fill="#27272a"
          opacity="0.85"
        />
      )}

      {/* Hair / Cap */}
      {isNick ? (
        <g>
          <path d="M55 59 C56 30 73 22 90 22 C107 22 124 30 125 59 Z" fill="#dc2626" stroke="#0f172a" strokeWidth="3" />
          <path d="M56 54 L138 58 C135 66 110 66 56 62 Z" fill="#991b1b" stroke="#0f172a" strokeWidth="2.5" />
          <circle cx="90" cy="40" r="6" fill="#fef2f2" />
          <text x="90" y="43.5" textAnchor="middle" fontSize="9">
            🔧
          </text>
        </g>
      ) : isMax ? (
        <path
          d="M54 67 C50 40 62 20 90 20 C118 20 130 40 126 67 C122 50 110 44 98 46 C91 40 81 42 74 47 C64 46 58 55 54 67 Z"
          fill="#18181b"
          stroke="#0f172a"
          strokeWidth="3"
        />
      ) : isVictor ? (
        <path
          d="M55 66 C53 38 71 22 90 22 C109 22 127 38 125 66 C118 50 104 44 90 44 C76 44 62 50 55 66 Z"
          fill="#475569"
          stroke="#0f172a"
          strokeWidth="3"
        />
      ) : (
        <path
          d="M55 66 C53 37 72 21 90 21 C108 21 127 37 125 66 C118 50 105 43 90 44 C75 43 62 50 55 66 Z"
          fill="#18181b"
          stroke="#0f172a"
          strokeWidth="3"
        />
      )}

      <Eyebrows mood={mood} />
      <HumanEyes
        irisColor={isNick ? '#0369a1' : isMax ? '#6d28d9' : '#334155'}
        glasses={isVictor ? 'thin' : character === 'artem' ? 'shades' : 'none'}
        mood={mood}
      />
      <path d="M90 79 L88 86 L92 86" fill="none" stroke="#b97a52" strokeWidth="2.1" strokeLinecap="round" />
      <HumanMouth mood={mood} showTear={false} />
    </g>
  );
};

export const StoryCharacterSprite: React.FC<StoryCharacterSpriteProps> = ({
  character,
  mood,
  alexOutfit = 'alley',
  flipHorizontal = false,
  className = '',
}) => {
  return (
    <svg
      viewBox="0 0 180 210"
      className={className}
      style={flipHorizontal ? { transform: 'scaleX(-1)' } : undefined}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="storySkin" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#ffe5cc" />
          <stop offset="65%" stopColor="#f4c29a" />
          <stop offset="100%" stopColor="#de9f73" />
        </linearGradient>
        <linearGradient id="storySkinLight" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#ffebd8" />
          <stop offset="70%" stopColor="#f6cab0" />
          <stop offset="100%" stopColor="#e5aa85" />
        </linearGradient>
        <linearGradient id="storyCatFur" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fdba74" />
          <stop offset="45%" stopColor="#f97316" />
          <stop offset="100%" stopColor="#c2410c" />
        </linearGradient>
        <linearGradient id="storyHairBrown" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#574130" />
          <stop offset="100%" stopColor="#291d14" />
        </linearGradient>
        <linearGradient id="storyBeanie" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fb923c" />
          <stop offset="100%" stopColor="#ea580c" />
        </linearGradient>
      </defs>

      {character === 'alex' ? (
        <AlexPortrait mood={mood} outfit={alexOutfit} />
      ) : character === 'satoshi' ? (
        <SatoshiPortrait mood={mood} />
      ) : character === 'katya' ? (
        <KatyaPortrait mood={mood} />
      ) : (
        <AllyPortrait character={character} mood={mood} />
      )}
    </svg>
  );
};
