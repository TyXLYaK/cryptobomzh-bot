import React, { useState } from 'react';
import { BookOpen, Car, Home, Shirt, Wrench } from 'lucide-react';
import { CARS, CLOTHES, HOUSING, UPGRADES } from '../data/gameData';
import { getStageArt } from '../data/stageArt';
import type { GameState } from '../types/game';
import { getStatusModifiers } from '../utils/gameEngine';

interface HomeSceneProps {
  state: GameState;
  unseenStoryCount: number;
  onOpenStoryDiary: () => void;
  onOpenShopCategory: (category: 'housing' | 'cars' | 'clothes' | 'upgrades') => void;
}

type HeroMood = 'distressed' | 'grinding' | 'hopeful' | 'confident' | 'thriving';

function resolveHeroMood(
  homeIdx: number,
  carIdx: number,
  clothIdx: number,
  highStress: boolean,
  lowFocus: boolean
): HeroMood {
  if (highStress) return 'distressed';
  const progressScore = homeIdx * 2 + carIdx + clothIdx;
  if (homeIdx === 0 && carIdx === 0 && clothIdx <= 1) {
    return 'distressed';
  }
  if (lowFocus && progressScore < 8) {
    return 'grinding';
  }
  if (progressScore >= 18 || homeIdx >= 6) {
    return 'thriving';
  }
  if (progressScore >= 9 || homeIdx >= 4 || carIdx >= 3) {
    return 'confident';
  }
  if (progressScore >= 3 || carIdx >= 1 || homeIdx >= 1) {
    return 'hopeful';
  }
  return 'grinding';
}

const MOOD_LABELS: Record<HeroMood, { ru: string; en: string; emoji: string; textCls: string }> = {
  distressed: {
    ru: 'Холодно, но не сдался',
    en: 'Cold & broke, still standing',
    emoji: '🥶',
    textCls: 'text-slate-200',
  },
  grinding: {
    ru: 'Гриндит первые баксы',
    en: 'Grinding the first bucks',
    emoji: '😤',
    textCls: 'text-amber-200',
  },
  hopeful: {
    ru: 'Пошёл подъём с колен',
    en: 'Getting off the knees',
    emoji: '🙂',
    textCls: 'text-sky-200',
  },
  confident: {
    ru: 'На уверенном ходу',
    en: 'On a confident roll',
    emoji: '😎',
    textCls: 'text-indigo-200',
  },
  thriving: {
    ru: 'Хозяин жизни',
    en: 'Top of the city',
    emoji: '👑',
    textCls: 'text-emerald-200',
  },
};

interface OutfitSpec {
  jacket: string;
  jacketDark: string;
  inner: string;
  accent: string;
  pants: string;
  shoes: string;
  style:
    | 'puffer'
    | 'fleece'
    | 'hoodie'
    | 'windbreaker'
    | 'street'
    | 'cardigan'
    | 'turtleneck'
    | 'blazer'
    | 'suit'
    | 'tux';
  headgear: 'none' | 'beanie' | 'cap' | 'tophat';
  glasses: 'none' | 'shades' | 'thin';
  tie?: string;
  bowtie?: boolean;
  goldAccent?: boolean;
  neatHair?: boolean;
}

const OUTFIT_SPECS: Record<string, OutfitSpec> = {
  cloth_rags: {
    jacket: '#475569',
    jacketDark: '#334155',
    inner: '#94a3b8',
    accent: '#64748b',
    pants: '#334155',
    shoes: '#475569',
    style: 'puffer',
    headgear: 'none',
    glasses: 'none',
  },
  cloth_beanie: {
    jacket: '#1e3a5f',
    jacketDark: '#172554',
    inner: '#f97316',
    accent: '#fb923c',
    pants: '#1e293b',
    shoes: '#64748b',
    style: 'fleece',
    headgear: 'beanie',
    glasses: 'none',
  },
  cloth_hoodie: {
    jacket: '#059669',
    jacketDark: '#047857',
    inner: '#d1fae5',
    accent: '#34d399',
    pants: '#1e293b',
    shoes: '#e2e8f0',
    style: 'hoodie',
    headgear: 'none',
    glasses: 'none',
  },
  cloth_jacket: {
    jacket: '#0284c7',
    jacketDark: '#0369a1',
    inner: '#0f172a',
    accent: '#38bdf8',
    pants: '#1e293b',
    shoes: '#f8fafc',
    style: 'windbreaker',
    headgear: 'cap',
    glasses: 'none',
  },
  cloth_street: {
    jacket: '#4f46e5',
    jacketDark: '#3730a3',
    inner: '#f8fafc',
    accent: '#a78bfa',
    pants: '#18181b',
    shoes: '#a78bfa',
    style: 'street',
    headgear: 'none',
    glasses: 'shades',
    neatHair: true,
  },
  cloth_casual: {
    jacket: '#334155',
    jacketDark: '#1e293b',
    inner: '#f1f5f9',
    accent: '#38bdf8',
    pants: '#475569',
    shoes: '#78350f',
    style: 'cardigan',
    headgear: 'none',
    glasses: 'none',
    neatHair: true,
  },
  cloth_founder: {
    jacket: '#18181b',
    jacketDark: '#09090b',
    inner: '#27272a',
    accent: '#52525b',
    pants: '#1e293b',
    shoes: '#18181b',
    style: 'turtleneck',
    headgear: 'none',
    glasses: 'thin',
    neatHair: true,
  },
  cloth_suit: {
    jacket: '#1e3a8a',
    jacketDark: '#172554',
    inner: '#ffffff',
    accent: '#60a5fa',
    pants: '#172554',
    shoes: '#1c1917',
    style: 'blazer',
    headgear: 'none',
    glasses: 'none',
    tie: '#dc2626',
    neatHair: true,
  },
  cloth_italian: {
    jacket: '#1f2937',
    jacketDark: '#111827',
    inner: '#f8fafc',
    accent: '#f59e0b',
    pants: '#111827',
    shoes: '#09090b',
    style: 'suit',
    headgear: 'none',
    glasses: 'shades',
    tie: '#f59e0b',
    goldAccent: true,
    neatHair: true,
  },
  cloth_tux: {
    jacket: '#09090b',
    jacketDark: '#020617',
    inner: '#ffffff',
    accent: '#fbbf24',
    pants: '#09090b',
    shoes: '#020617',
    style: 'tux',
    headgear: 'tophat',
    glasses: 'none',
    bowtie: true,
    goldAccent: true,
    neatHair: true,
  },
};

const SatoshiCatGroup: React.FC<{ happy: boolean; x: number; y: number }> = ({ happy, x, y }) => (
  <g transform={`translate(${x}, ${y})`}>
    {/* Ground contact shadow */}
    <ellipse cx="0" cy="4" rx="28" ry="6" fill="rgba(0,0,0,0.52)" />
    {/* Animated-feel expressive tail */}
    <path
      d={happy ? 'M16 -10 C32 -16 36 -40 24 -52' : 'M16 -8 C30 -6 34 -18 28 -24'}
      fill="none"
      stroke="#111827"
      strokeWidth="9.5"
      strokeLinecap="round"
    />
    <path
      d={happy ? 'M16 -10 C32 -16 36 -40 24 -52' : 'M16 -8 C30 -6 34 -18 28 -24'}
      fill="none"
      stroke="#f97316"
      strokeWidth="5.5"
      strokeLinecap="round"
    />
    {/* Seated body */}
    <path
      d="M-19 2 C-22 -24 -12 -38 0 -38 C12 -38 22 -24 19 2 Z"
      fill="url(#catFur)"
      stroke="#111827"
      strokeWidth="2.8"
      strokeLinejoin="round"
    />
    {/* Cream belly bib */}
    <ellipse cx="0" cy="-12" rx="10.5" ry="13" fill="#ffedd5" />
    {/* Front paws */}
    <ellipse cx="-7" cy="1" rx="5.5" ry="4" fill="#ffedd5" stroke="#111827" strokeWidth="2.2" />
    <ellipse cx="7" cy="1" rx="5.5" ry="4" fill="#ffedd5" stroke="#111827" strokeWidth="2.2" />
    {/* Ears */}
    <path d="M-16 -46 L-20 -66 L-4 -54 Z" fill="#f97316" stroke="#111827" strokeWidth="2.6" strokeLinejoin="round" />
    <path d="M-14 -49 L-16 -60 L-7 -53 Z" fill="#fda4af" />
    <path d="M16 -46 L20 -66 L4 -54 Z" fill="#f97316" stroke="#111827" strokeWidth="2.6" strokeLinejoin="round" />
    <path d="M14 -49 L16 -60 L7 -53 Z" fill="#fda4af" />
    {/* Head */}
    <ellipse cx="0" cy="-42" rx="19" ry="16" fill="url(#catFur)" stroke="#111827" strokeWidth="2.8" />
    {/* Tabby forehead stripes */}
    <path d="M-5 -56 L-3 -50 M0 -57 L0 -50 M5 -56 L3 -50" stroke="#c2410c" strokeWidth="2.2" strokeLinecap="round" />
    {/* Eyes */}
    {happy ? (
      <>
        <path d="M-11 -42 Q-7 -47 -3 -42" fill="none" stroke="#111827" strokeWidth="2.4" strokeLinecap="round" />
        <path d="M3 -42 Q7 -47 11 -42" fill="none" stroke="#111827" strokeWidth="2.4" strokeLinecap="round" />
      </>
    ) : (
      <>
        <circle cx="-7.5" cy="-42" r="3.4" fill="#111827" />
        <circle cx="7.5" cy="-42" r="3.4" fill="#111827" />
        <circle cx="-6.3" cy="-43.2" r="1.2" fill="#ffffff" />
        <circle cx="8.7" cy="-43.2" r="1.2" fill="#ffffff" />
      </>
    )}
    {/* Nose & mouth */}
    <polygon points="-2.5,-36 2.5,-36 0,-33.2" fill="#fb7185" />
    <path d="M-4 -31.5 Q0 -28.5 4 -31.5" fill="none" stroke="#111827" strokeWidth="1.8" strokeLinecap="round" />
    {/* Whiskers */}
    <path
      d="M-15 -37 L-24 -39 M-15 -34 L-24 -34 M15 -37 L24 -39 M15 -34 L24 -34"
      stroke="#111827"
      strokeWidth="1.4"
      strokeLinecap="round"
      opacity="0.7"
    />
    {/* Happy floating heart */}
    {happy && (
      <path
        d="M22 -64 C22 -68 27 -68 27 -64 C27 -60 22 -56 22 -56 C22 -56 17 -60 17 -64 C17 -68 22 -68 22 -64 Z"
        fill="#fb7185"
        stroke="#111827"
        strokeWidth="1.4"
      />
    )}
  </g>
);

const HeroCharacterGroup: React.FC<{
  clothingId: string;
  mood: HeroMood;
  isOnBox: boolean;
  onClick: () => void;
}> = ({ clothingId, mood, isOnBox, onClick }) => {
  const o = OUTFIT_SPECS[clothingId] || OUTFIT_SPECS.cloth_rags;
  const isSad = mood === 'distressed';
  const isGrinding = mood === 'grinding';
  const isThriving = mood === 'thriving';
  const isConfident = mood === 'confident';

  // Shift upper body slightly lower when sitting on cardboard box
  const bodyY = isOnBox ? 16 : 0;

  return (
    <g onClick={onClick} className="cursor-pointer">
      {/* Ground contact shadow */}
      <ellipse cx="238" cy="338" rx={isOnBox ? 64 : 44} ry="9" fill="rgba(0,0,0,0.58)" />

      {/* Cardboard Box underneath Hero when housingId === 'home_box' */}
      {isOnBox && (
        <g transform="translate(182, 248)">
          {/* Side dark panel */}
          <polygon points="84,18 112,8 112,78 84,88" fill="#92633c" stroke="#111827" strokeWidth="2.8" strokeLinejoin="round" />
          {/* Front box panel */}
          <rect x="0" y="18" width="84" height="70" rx="3" fill="#c08a58" stroke="#111827" strokeWidth="2.8" />
          {/* Top folded flaps */}
          <polygon points="0,18 28,8 112,8 84,18" fill="#d9a574" stroke="#111827" strokeWidth="2.8" strokeLinejoin="round" />
          {/* Packing tape strip */}
          <rect x="34" y="18" width="16" height="22" fill="#e5c199" opacity="0.85" />
          {/* Stencil label */}
          <text
            x="42"
            y="62"
            textAnchor="middle"
            fontSize="12"
            fontWeight="900"
            fill="#5c3a1e"
            opacity="0.72"
            fontFamily="monospace"
          >
            BTC
          </text>
          {/* Fold crease lines */}
          <line x1="8" y1="74" x2="26" y2="74" stroke="#7c4f2b" strokeWidth="2" strokeLinecap="round" />
          <line x1="8" y1="80" x2="20" y2="80" stroke="#7c4f2b" strokeWidth="2" strokeLinecap="round" />
        </g>
      )}

      {/* Legs & Shoes */}
      {isOnBox ? (
        /* Seated bent legs planted forward on cobblestones */
        <g>
          {/* Left leg */}
          <path
            d="M214 274 L204 316 L220 316 L228 282 Z"
            fill={o.pants}
            stroke="#111827"
            strokeWidth="2.8"
            strokeLinejoin="round"
          />
          {/* Right leg */}
          <path
            d="M242 274 L250 316 L266 316 L256 282 Z"
            fill={o.pants}
            stroke="#111827"
            strokeWidth="2.8"
            strokeLinejoin="round"
          />
          {/* Left shoe */}
          <path
            d="M196 315 C196 311 218 311 222 316 L224 326 L194 326 Z"
            fill={o.shoes}
            stroke="#111827"
            strokeWidth="2.6"
            strokeLinejoin="round"
          />
          <rect x="194" y="324" width="30" height="4" rx="1.5" fill="#e2e8f0" stroke="#111827" strokeWidth="1.6" />
          {/* Right shoe */}
          <path
            d="M246 316 C250 311 272 311 274 316 L276 326 L246 326 Z"
            fill={o.shoes}
            stroke="#111827"
            strokeWidth="2.6"
            strokeLinejoin="round"
          />
          <rect x="246" y="324" width="30" height="4" rx="1.5" fill="#e2e8f0" stroke="#111827" strokeWidth="1.6" />
        </g>
      ) : (
        /* Confident full standing stance */
        <g>
          {/* Left leg */}
          <path
            d="M216 254 L212 318 L231 318 L235 262 Z"
            fill={o.pants}
            stroke="#111827"
            strokeWidth="2.8"
            strokeLinejoin="round"
          />
          {/* Right leg */}
          <path
            d="M240 262 L245 318 L264 318 L260 254 Z"
            fill={o.pants}
            stroke="#111827"
            strokeWidth="2.8"
            strokeLinejoin="round"
          />
          {/* Shoes */}
          <path
            d="M204 318 C206 313 228 313 232 318 L233 329 L201 329 Z"
            fill={o.shoes}
            stroke="#111827"
            strokeWidth="2.6"
            strokeLinejoin="round"
          />
          <path
            d="M244 318 C248 313 270 313 273 318 L275 329 L243 329 Z"
            fill={o.shoes}
            stroke="#111827"
            strokeWidth="2.6"
            strokeLinejoin="round"
          />
          {!o.goldAccent && (
            <>
              <rect x="201" y="326" width="32" height="4" rx="1.5" fill="#f1f5f9" stroke="#111827" strokeWidth="1.5" />
              <rect x="243" y="326" width="32" height="4" rx="1.5" fill="#f1f5f9" stroke="#111827" strokeWidth="1.5" />
            </>
          )}
        </g>
      )}

      {/* Upper Body Group (Torso, Arms, Head) */}
      <g transform={`translate(0, ${bodyY})`}>
        {/* Subtle gold aura behind thriving billionaire */}
        {isThriving && (
          <ellipse cx="238" cy="186" rx="68" ry="88" fill="url(#thrivingGlow)" opacity="0.55" />
        )}

        {/* Back / Left Arm */}
        <path
          d="M204 186 C188 196 184 226 196 244 L212 238 C204 224 207 206 216 198 Z"
          fill={o.jacketDark}
          stroke="#111827"
          strokeWidth="2.8"
          strokeLinejoin="round"
        />
        {/* Left hand */}
        <circle cx="203" cy="242" r="7.5" fill="url(#skinGrad)" stroke="#111827" strokeWidth="2.4" />

        {/* Torso / Jacket silhouette */}
        <path
          d="M204 184 C206 174 220 170 238 170 C256 170 270 174 272 184 L268 258 C258 263 218 263 208 258 Z"
          fill={o.jacket}
          stroke="#111827"
          strokeWidth="3"
          strokeLinejoin="round"
        />

        {/* Outfit-specific chest details */}
        {o.style === 'puffer' && (
          <>
            {/* Puffer horizontal quilted seams + worn patch */}
            <path d="M208 202 Q238 206 268 202" stroke={o.jacketDark} strokeWidth="2.6" fill="none" />
            <path d="M208 222 Q238 226 268 222" stroke={o.jacketDark} strokeWidth="2.6" fill="none" />
            <path d="M209 242 Q238 246 267 242" stroke={o.jacketDark} strokeWidth="2.6" fill="none" />
            <line x1="238" y1="176" x2="238" y2="260" stroke="#111827" strokeWidth="2.4" />
            <rect x="247" y="226" width="13" height="10" rx="2" fill="#64748b" stroke="#111827" strokeWidth="1.6" />
          </>
        )}

        {o.style === 'fleece' && (
          <>
            <path d="M226 172 L238 192 L250 172" fill={o.inner} stroke="#111827" strokeWidth="2.2" />
            <line x1="238" y1="192" x2="238" y2="259" stroke="#f97316" strokeWidth="2.6" />
          </>
        )}

        {o.style === 'hoodie' && (
          <>
            {/* Hoodie cowl collar & drawstrings */}
            <path
              d="M214 176 Q238 192 262 176"
              fill="none"
              stroke={o.jacketDark}
              strokeWidth="6"
              strokeLinecap="round"
            />
            <line x1="230" y1="184" x2="229" y2="206" stroke="#ecfdf5" strokeWidth="2.2" strokeLinecap="round" />
            <line x1="246" y1="184" x2="247" y2="206" stroke="#ecfdf5" strokeWidth="2.2" strokeLinecap="round" />
            {/* Kangaroo pocket */}
            <path d="M220 232 L256 232 L252 252 L224 252 Z" fill={o.jacketDark} stroke="#111827" strokeWidth="2" />
            <text x="238" y="218" textAnchor="middle" fontSize="13" fontWeight="900" fill="#a7f3d0">
              ₿
            </text>
          </>
        )}

        {o.style === 'windbreaker' && (
          <>
            <path d="M206 206 L270 206" stroke="#e0f2fe" strokeWidth="4" />
            <path d="M207 213 L269 213" stroke="#0369a1" strokeWidth="3" />
            <line x1="238" y1="175" x2="238" y2="259" stroke="#111827" strokeWidth="2.2" />
          </>
        )}

        {o.style === 'street' && (
          <>
            {/* Open bomber showing crisp tee & chain */}
            <rect x="225" y="176" width="26" height="82" fill={o.inner} stroke="#111827" strokeWidth="2" />
            <path d="M228 182 Q238 194 248 182" fill="none" stroke="#f59e0b" strokeWidth="2.6" strokeLinecap="round" />
            <circle cx="238" cy="191" r="2.6" fill="#fbbf24" />
          </>
        )}

        {o.style === 'cardigan' && (
          <>
            <polygon points="224,173 252,173 238,214" fill={o.inner} stroke="#111827" strokeWidth="2" />
            <circle cx="238" cy="224" r="2.2" fill="#94a3b8" />
            <circle cx="238" cy="238" r="2.2" fill="#94a3b8" />
            <circle cx="238" cy="251" r="2.2" fill="#94a3b8" />
          </>
        )}

        {o.style === 'turtleneck' && (
          <>
            <rect x="225" y="162" width="26" height="16" rx="5" fill="#18181b" stroke="#111827" strokeWidth="2.4" />
            <line x1="227" y1="169" x2="249" y2="169" stroke="#3f3f46" strokeWidth="1.5" />
          </>
        )}

        {(o.style === 'blazer' || o.style === 'suit' || o.style === 'tux') && (
          <>
            {/* Crisp white dress shirt V */}
            <polygon points="223,172 253,172 238,216" fill={o.inner} stroke="#111827" strokeWidth="2" />
            {/* Suit lapels */}
            <polygon points="223,172 214,186 226,214 238,216" fill={o.jacketDark} stroke="#111827" strokeWidth="2" />
            <polygon points="253,172 262,186 250,214 238,216" fill={o.jacketDark} stroke="#111827" strokeWidth="2" />
            {/* Tie or Bowtie */}
            {o.tie && (
              <polygon points="234,178 242,178 244,210 238,218 232,210" fill={o.tie} stroke="#111827" strokeWidth="1.6" />
            )}
            {o.bowtie && (
              <g>
                <polygon points="229,177 238,182 229,187" fill="#fbbf24" stroke="#111827" strokeWidth="1.5" />
                <polygon points="247,177 238,182 247,187" fill="#fbbf24" stroke="#111827" strokeWidth="1.5" />
                <circle cx="238" cy="182" r="2.5" fill="#f59e0b" stroke="#111827" strokeWidth="1.4" />
              </g>
            )}
            {/* Pocket square */}
            <polygon points="252,202 262,202 259,195" fill={o.goldAccent ? '#fbbf24' : '#e2e8f0'} />
            {/* Suit buttons */}
            <circle cx="238" cy="230" r="2.4" fill={o.goldAccent ? '#fbbf24' : '#cbd5e1'} />
            <circle cx="238" cy="245" r="2.4" fill={o.goldAccent ? '#fbbf24' : '#cbd5e1'} />
          </>
        )}

        {/* Right Arm + Smartphone (or Briefcase when suit/tux) */}
        <path
          d="M272 186 C288 196 292 222 276 238 L262 228 C272 216 270 202 262 196 Z"
          fill={o.jacketDark}
          stroke="#111827"
          strokeWidth="2.8"
          strokeLinejoin="round"
        />
        {o.goldAccent && (
          <rect x="266" y="226" width="11" height="5" rx="2" fill="#fbbf24" stroke="#111827" strokeWidth="1.4" />
        )}
        {/* Hand */}
        <circle cx="272" cy="236" r="7.5" fill="url(#skinGrad)" stroke="#111827" strokeWidth="2.4" />
        {/* Glowing Smartphone in hand */}
        <g transform="translate(274, 214) rotate(12)">
          <rect x="0" y="0" width="14" height="24" rx="3" fill="#0f172a" stroke="#111827" strokeWidth="2" />
          <rect x="2" y="3" width="10" height="17" rx="1.5" fill={isSad ? '#38bdf8' : '#34d399'} />
          {/* Tiny candle bars on phone */}
          <line x1="4" y1="14" x2="7" y2="10" stroke="#064e3b" strokeWidth="1.4" />
          <line x1="7" y1="10" x2="10" y2="7" stroke="#064e3b" strokeWidth="1.4" />
        </g>

        {/* Neck */}
        <rect x="230" y="156" width="16" height="18" rx="6" fill="#e2a67a" stroke="#111827" strokeWidth="2.4" />

        {/* Ears */}
        <circle cx="209" cy="130" r="6.5" fill="url(#skinGrad)" stroke="#111827" strokeWidth="2.4" />
        <circle cx="267" cy="130" r="6.5" fill="url(#skinGrad)" stroke="#111827" strokeWidth="2.4" />

        {/* Head (sculpted cartoon oval, NOT an emoji ball) */}
        <path
          d="M210 124 C210 99 224 91 238 91 C252 91 266 99 266 124 C266 146 254 162 238 162 C222 162 210 146 210 124 Z"
          fill="url(#skinGrad)"
          stroke="#111827"
          strokeWidth="3"
        />

        {/* Subtle cheek blush / cold nose */}
        <ellipse cx="222" cy="139" rx="5" ry="2.8" fill="#fb7185" opacity={isSad ? 0.35 : 0.22} />
        <ellipse cx="254" cy="139" rx="5" ry="2.8" fill="#fb7185" opacity={isSad ? 0.35 : 0.22} />

        {/* Hair / Headwear */}
        {o.headgear === 'beanie' ? (
          <g>
            <path
              d="M208 118 C208 90 222 80 238 80 C254 80 268 90 268 118 Z"
              fill="#f97316"
              stroke="#111827"
              strokeWidth="2.8"
            />
            <rect x="206" y="109" width="64" height="12" rx="6" fill="#ea580c" stroke="#111827" strokeWidth="2.6" />
            <circle cx="238" cy="77" r="7" fill="#fb923c" stroke="#111827" strokeWidth="2.4" />
          </g>
        ) : o.headgear === 'cap' ? (
          <g>
            <path
              d="M209 116 C210 90 224 83 238 83 C252 83 266 90 267 116 Z"
              fill="#0284c7"
              stroke="#111827"
              strokeWidth="2.8"
            />
            <path d="M210 113 L282 115 C280 121 258 122 210 119 Z" fill="#0369a1" stroke="#111827" strokeWidth="2.4" />
          </g>
        ) : o.headgear === 'tophat' ? (
          <g>
            {/* Neat hair underneath */}
            <path d="M210 116 C210 96 224 90 238 90 C252 90 266 96 266 116 C256 105 220 105 210 116 Z" fill="#1f2937" stroke="#111827" strokeWidth="2.4" />
            {/* Luxury Top Hat */}
            <rect x="218" y="64" width="40" height="32" rx="4" fill="#09090b" stroke="#111827" strokeWidth="2.6" />
            <rect x="218" y="88" width="40" height="6" fill="#fbbf24" />
            <rect x="205" y="93" width="66" height="8" rx="4" fill="#09090b" stroke="#111827" strokeWidth="2.6" />
          </g>
        ) : o.neatHair ? (
          /* Sharp styled founder/trader hair */
          <path
            d="M208 122 C205 97 220 82 240 83 C258 84 270 96 268 122 C263 110 255 104 244 103 C234 102 224 108 216 110 C212 114 210 118 208 122 Z"
            fill="#292524"
            stroke="#111827"
            strokeWidth="2.8"
            strokeLinejoin="round"
          />
        ) : (
          /* Messy tousled street hair */
          <path
            d="M208 122 C204 100 214 86 226 85 L230 79 L238 85 L248 80 L254 87 C266 90 271 104 268 122 C263 108 254 106 245 108 L238 102 L228 110 L220 105 C215 110 211 116 208 122 Z"
            fill="#3f2e21"
            stroke="#111827"
            strokeWidth="2.8"
            strokeLinejoin="round"
          />
        )}

        {/* Eyebrows */}
        {isSad ? (
          <>
            <path d="M220 120 Q226 116 232 118" fill="none" stroke="#111827" strokeWidth="2.6" strokeLinecap="round" />
            <path d="M244 118 Q250 116 256 120" fill="none" stroke="#111827" strokeWidth="2.6" strokeLinecap="round" />
          </>
        ) : isGrinding ? (
          <>
            <line x1="220" y1="116" x2="232" y2="120" stroke="#111827" strokeWidth="2.8" strokeLinecap="round" />
            <line x1="256" y1="116" x2="244" y2="120" stroke="#111827" strokeWidth="2.8" strokeLinecap="round" />
          </>
        ) : (
          <>
            <path d="M220 117 Q226 114 232 117" fill="none" stroke="#111827" strokeWidth="2.6" strokeLinecap="round" />
            <path d="M244 117 Q250 114 256 117" fill="none" stroke="#111827" strokeWidth="2.6" strokeLinecap="round" />
          </>
        )}

        {/* Eyes & Glasses */}
        {o.glasses === 'shades' ? (
          <g>
            <rect x="216" y="121" width="19" height="12" rx="4" fill="#09090b" stroke="#111827" strokeWidth="2.2" />
            <rect x="241" y="121" width="19" height="12" rx="4" fill="#09090b" stroke="#111827" strokeWidth="2.2" />
            <line x1="235" y1="126" x2="241" y2="126" stroke="#111827" strokeWidth="2.4" />
            <line x1="219" y1="124" x2="225" y2="124" stroke="#64748b" strokeWidth="1.6" strokeLinecap="round" />
            <line x1="244" y1="124" x2="250" y2="124" stroke="#64748b" strokeWidth="1.6" strokeLinecap="round" />
          </g>
        ) : (
          <g>
            <ellipse cx="226" cy="128" rx="5.2" ry="5.8" fill="#ffffff" stroke="#111827" strokeWidth="2" />
            <ellipse cx="250" cy="128" rx="5.2" ry="5.8" fill="#ffffff" stroke="#111827" strokeWidth="2" />
            <circle cx="227" cy="128.5" r="2.8" fill="#0f172a" />
            <circle cx="251" cy="128.5" r="2.8" fill="#0f172a" />
            <circle cx="228" cy="127" r="1.1" fill="#ffffff" />
            <circle cx="252" cy="127" r="1.1" fill="#ffffff" />
            {o.glasses === 'thin' && (
              <>
                <rect x="217" y="121" width="18" height="14" rx="4" fill="none" stroke="#94a3b8" strokeWidth="2" />
                <rect x="241" y="121" width="18" height="14" rx="4" fill="none" stroke="#94a3b8" strokeWidth="2" />
                <line x1="235" y1="127" x2="241" y2="127" stroke="#94a3b8" strokeWidth="2" />
              </>
            )}
          </g>
        )}

        {/* Nose */}
        <path d="M238 132 L236 138 L240 138" fill="none" stroke="#b97a52" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />

        {/* Mouth */}
        {isSad ? (
          <>
            <path d="M230 149 Q238 143 246 149" fill="none" stroke="#111827" strokeWidth="2.6" strokeLinecap="round" />
            {/* Tiny street raindrop on cheek */}
            <path d="M261 134 Q265 139 261 143 Q257 139 261 134 Z" fill="#38bdf8" />
          </>
        ) : isGrinding ? (
          <path d="M231 147 L245 145" fill="none" stroke="#111827" strokeWidth="2.6" strokeLinecap="round" />
        ) : isThriving || isConfident ? (
          <path d="M229 144 Q238 154 247 144 Z" fill="#ffffff" stroke="#111827" strokeWidth="2.2" strokeLinejoin="round" />
        ) : (
          <path d="M230 145 Q238 152 246 145" fill="none" stroke="#111827" strokeWidth="2.6" strokeLinecap="round" />
        )}
      </g>
    </g>
  );
};

const VehicleGroup: React.FC<{
  carId: string;
  isOnBox: boolean;
  onClick: () => void;
}> = ({ carId, isOnBox, onClick }) => {
  // No giant floating sneakers for car_none — show an authentic street backpack in the alley or clean space indoors
  if (carId === 'car_none') {
    if (!isOnBox) return null;
    return (
      <g transform="translate(462, 332)" onClick={onClick} className="cursor-pointer">
        <ellipse cx="0" cy="4" rx="34" ry="7" fill="rgba(0,0,0,0.48)" />
        {/* Weathered canvas backpack resting on the cobblestones */}
        <path
          d="M-24 2 L-22 -36 C-22 -48 -12 -54 0 -54 C12 -54 22 -48 22 -36 L24 2 Z"
          fill="#4b5563"
          stroke="#111827"
          strokeWidth="2.8"
          strokeLinejoin="round"
        />
        {/* Top flap */}
        <path
          d="M-22 -34 C-16 -24 16 -24 22 -34 L20 -44 C12 -52 -12 -52 -20 -44 Z"
          fill="#6b7280"
          stroke="#111827"
          strokeWidth="2.4"
        />
        {/* Straps & buckles */}
        <rect x="-12" y="-32" width="5" height="16" rx="1.5" fill="#92400e" stroke="#111827" strokeWidth="1.6" />
        <rect x="7" y="-32" width="5" height="16" rx="1.5" fill="#92400e" stroke="#111827" strokeWidth="1.6" />
        {/* Front zip pocket */}
        <rect x="-14" y="-16" width="28" height="15" rx="4" fill="#374151" stroke="#111827" strokeWidth="2" />
        <line x1="-10" y1="-11" x2="10" y2="-11" stroke="#cbd5e1" strokeWidth="1.8" strokeLinecap="round" />
      </g>
    );
  }

  return (
    <g transform="translate(474, 334)" onClick={onClick} className="cursor-pointer">
      {/* Ground shadow */}
      <ellipse cx="0" cy="4" rx={carId === 'car_moped' ? 70 : 118} ry="11" fill="rgba(0,0,0,0.58)" />

      {carId === 'car_moped' && (
        <g>
          {/* Rear delivery rack & box */}
          <rect x="34" y="-74" width="32" height="24" rx="5" fill="#f59e0b" stroke="#111827" strokeWidth="2.6" />
          <line x1="34" y1="-63" x2="66" y2="-63" stroke="#b45309" strokeWidth="2.4" />
          {/* Rear wheel */}
          <circle cx="38" cy="-16" r="21" fill="#18181b" stroke="#111827" strokeWidth="3" />
          <circle cx="38" cy="-16" r="11" fill="#94a3b8" stroke="#111827" strokeWidth="2" />
          <circle cx="38" cy="-16" r="4" fill="#e2e8f0" />
          {/* Front wheel */}
          <circle cx="-46" cy="-16" r="21" fill="#18181b" stroke="#111827" strokeWidth="3" />
          <circle cx="-46" cy="-16" r="11" fill="#94a3b8" stroke="#111827" strokeWidth="2" />
          <circle cx="-46" cy="-16" r="4" fill="#e2e8f0" />
          {/* Curved Vespa scooter body */}
          <path
            d="M-54 -20 C-56 -34 -42 -42 -28 -36 L-18 -20 L10 -20 C16 -46 38 -52 60 -42 C66 -32 62 -16 52 -14 L-32 -14 Z"
            fill="#ef4444"
            stroke="#111827"
            strokeWidth="3"
            strokeLinejoin="round"
          />
          {/* Front leg shield & handlebar stem */}
          <path
            d="M-40 -22 L-30 -72 L-16 -72 L-22 -22 Z"
            fill="#f87171"
            stroke="#111827"
            strokeWidth="2.8"
            strokeLinejoin="round"
          />
          {/* Seat */}
          <path d="M6 -46 L46 -46 C48 -54 34 -56 14 -54 Z" fill="#78350f" stroke="#111827" strokeWidth="2.4" />
          {/* Headlight & beam */}
          <ellipse cx="-38" cy="-68" rx="7" ry="6" fill="#fef08a" stroke="#111827" strokeWidth="2.4" />
          <path d="M-45 -68 L-96 -52 L-96 -84 Z" fill="#fef08a" opacity="0.16" />
        </g>
      )}

      {carId === 'car_beater' && (
        <g>
          {/* Roof rack */}
          <line x1="-42" y1="-84" x2="36" y2="-84" stroke="#94a3b8" strokeWidth="3" strokeLinecap="round" />
          <line x1="-26" y1="-84" x2="-26" y2="-76" stroke="#94a3b8" strokeWidth="2.6" />
          <line x1="20" y1="-84" x2="20" y2="-76" stroke="#94a3b8" strokeWidth="2.6" />
          {/* Boxy vintage hatchback body */}
          <path
            d="M-104 -18 L-100 -48 L-64 -52 L-44 -78 L46 -78 L78 -48 L102 -42 L102 -18 Z"
            fill="#2d8a86"
            stroke="#111827"
            strokeWidth="3.2"
            strokeLinejoin="round"
          />
          {/* Subtle rust patch */}
          <ellipse cx="48" cy="-26" rx="14" ry="6" fill="#9a3412" opacity="0.55" />
          {/* Windows */}
          <polygon points="-52,-52 -38,-72 6,-72 6,-52" fill="#bae6fd" stroke="#111827" strokeWidth="2.4" />
          <polygon points="14,-72 44,-72 64,-52 14,-52" fill="#bae6fd" stroke="#111827" strokeWidth="2.4" />
          {/* Bumpers & Lights */}
          <rect x="-108" y="-27" width="14" height="9" rx="3" fill="#475569" stroke="#111827" strokeWidth="2" />
          <rect x="94" y="-27" width="14" height="9" rx="3" fill="#475569" stroke="#111827" strokeWidth="2" />
          <rect x="-102" y="-44" width="11" height="10" rx="2" fill="#fef08a" stroke="#111827" strokeWidth="2" />
          <rect x="92" y="-42" width="10" height="10" rx="2" fill="#ef4444" stroke="#111827" strokeWidth="2" />
          {/* Wheels */}
          <circle cx="-62" cy="-16" r="22" fill="#18181b" stroke="#111827" strokeWidth="3" />
          <circle cx="-62" cy="-16" r="11" fill="#cbd5e1" stroke="#111827" strokeWidth="2" />
          <circle cx="60" cy="-16" r="22" fill="#18181b" stroke="#111827" strokeWidth="3" />
          <circle cx="60" cy="-16" r="11" fill="#cbd5e1" stroke="#111827" strokeWidth="2" />
        </g>
      )}

      {carId === 'car_sedan_old' && (
        <g>
          {/* Classic 90s JDM silver sedan */}
          <path
            d="M-110 -18 L-106 -44 L-66 -49 L-38 -76 L40 -76 L72 -48 L108 -44 L108 -18 Z"
            fill="#cbd5e1"
            stroke="#111827"
            strokeWidth="3.2"
            strokeLinejoin="round"
          />
          <line x1="-102" y1="-34" x2="104" y2="-34" stroke="#64748b" strokeWidth="2.4" />
          {/* Greenhouse windows */}
          <polygon points="-54,-49 -32,-70 4,-70 4,-49" fill="#38bdf8" stroke="#111827" strokeWidth="2.4" opacity="0.88" />
          <polygon points="12,-70 38,-70 60,-49 12,-49" fill="#38bdf8" stroke="#111827" strokeWidth="2.4" opacity="0.88" />
          {/* Amber JDM corner lights */}
          <rect x="-108" y="-42" width="14" height="8" rx="2" fill="#f59e0b" stroke="#111827" strokeWidth="2" />
          <rect x="96" y="-42" width="12" height="8" rx="2" fill="#dc2626" stroke="#111827" strokeWidth="2" />
          {/* Wheels */}
          <circle cx="-66" cy="-16" r="22" fill="#18181b" stroke="#111827" strokeWidth="3" />
          <circle cx="-66" cy="-16" r="12" fill="#e2e8f0" stroke="#111827" strokeWidth="2" />
          <circle cx="64" cy="-16" r="22" fill="#18181b" stroke="#111827" strokeWidth="3" />
          <circle cx="64" cy="-16" r="12" fill="#e2e8f0" stroke="#111827" strokeWidth="2" />
        </g>
      )}

      {carId === 'car_sedan' && (
        <g>
          {/* Modern deep-blue executive sedan */}
          <path
            d="M-114 -18 C-114 -38 -102 -48 -72 -50 L-36 -78 L42 -78 L78 -50 L110 -44 C114 -38 114 -24 112 -18 Z"
            fill="#1d4ed8"
            stroke="#111827"
            strokeWidth="3.2"
            strokeLinejoin="round"
          />
          <path d="M-64 -48 L78 -48" stroke="#93c5fd" strokeWidth="2" opacity="0.7" />
          {/* Sleek tinted windows */}
          <path d="M-56 -50 L-32 -72 L38 -72 L66 -50 Z" fill="#0f172a" stroke="#93c5fd" strokeWidth="2.2" />
          <line x1="6" y1="-72" x2="6" y2="-50" stroke="#1e293b" strokeWidth="3.5" />
          {/* LED headlights & taillights */}
          <path d="M-112 -40 L-92 -42 L-96 -34 L-112 -34 Z" fill="#e0f2fe" stroke="#111827" strokeWidth="1.8" />
          <path d="M98 -40 L112 -40 L112 -33 L96 -33 Z" fill="#f43f5e" stroke="#111827" strokeWidth="1.8" />
          {/* Multi-spoke alloys */}
          <circle cx="-68" cy="-16" r="23" fill="#09090b" stroke="#111827" strokeWidth="3" />
          <circle cx="-68" cy="-16" r="13" fill="#cbd5e1" stroke="#111827" strokeWidth="2" />
          <circle cx="-68" cy="-16" r="5" fill="#1e293b" />
          <circle cx="68" cy="-16" r="23" fill="#09090b" stroke="#111827" strokeWidth="3" />
          <circle cx="68" cy="-16" r="13" fill="#cbd5e1" stroke="#111827" strokeWidth="2" />
          <circle cx="68" cy="-16" r="5" fill="#1e293b" />
        </g>
      )}

      {carId === 'car_crossover' && (
        <g>
          {/* Pearl-white urban SUV crossover */}
          <line x1="-44" y1="-90" x2="54" y2="-90" stroke="#334155" strokeWidth="3.5" strokeLinecap="round" />
          <path
            d="M-114 -20 L-110 -54 L-70 -58 L-44 -86 L58 -86 L88 -56 L112 -50 L112 -20 Z"
            fill="#f1f5f9"
            stroke="#111827"
            strokeWidth="3.2"
            strokeLinejoin="round"
          />
          {/* Dark SUV lower cladding */}
          <rect x="-112" y="-26" width="224" height="9" rx="3" fill="#1e293b" />
          {/* Windows */}
          <path d="M-56 -58 L-36 -79 L52 -79 L76 -58 Z" fill="#0f172a" stroke="#111827" strokeWidth="2.4" />
          <line x1="8" y1="-79" x2="8" y2="-58" stroke="#334155" strokeWidth="3.5" />
          {/* LED light bar */}
          <rect x="-112" y="-48" width="18" height="7" rx="2.5" fill="#38bdf8" stroke="#111827" strokeWidth="1.8" />
          <rect x="96" y="-47" width="16" height="7" rx="2.5" fill="#ef4444" stroke="#111827" strokeWidth="1.8" />
          {/* Big SUV wheels */}
          <circle cx="-68" cy="-18" r="25" fill="#09090b" stroke="#111827" strokeWidth="3" />
          <circle cx="-68" cy="-18" r="14" fill="#64748b" stroke="#111827" strokeWidth="2" />
          <circle cx="68" cy="-18" r="25" fill="#09090b" stroke="#111827" strokeWidth="3" />
          <circle cx="68" cy="-18" r="14" fill="#64748b" stroke="#111827" strokeWidth="2" />
        </g>
      )}

      {carId === 'car_coupe' && (
        <g>
          {/* Low-slung crimson sport coupe */}
          <path d="M92 -52 L112 -60 L110 -50 Z" fill="#111827" />
          <path
            d="M-118 -16 C-116 -36 -96 -46 -64 -48 L-24 -74 L38 -72 L86 -48 L114 -42 L114 -16 Z"
            fill="#dc2626"
            stroke="#111827"
            strokeWidth="3.2"
            strokeLinejoin="round"
          />
          <path d="M-44 -48 L-18 -67 L32 -66 L68 -48 Z" fill="#09090b" stroke="#111827" strokeWidth="2.2" />
          <path d="M-115 -34 L-90 -38 L-96 -30 L-115 -28 Z" fill="#fef08a" />
          {/* Performance wheels with red calipers */}
          <circle cx="-70" cy="-16" r="23" fill="#09090b" stroke="#111827" strokeWidth="3" />
          <circle cx="-70" cy="-16" r="14" fill="#334155" stroke="#111827" strokeWidth="2" />
          <circle cx="-74" cy="-16" r="4" fill="#ef4444" />
          <circle cx="70" cy="-16" r="23" fill="#09090b" stroke="#111827" strokeWidth="3" />
          <circle cx="70" cy="-16" r="14" fill="#334155" stroke="#111827" strokeWidth="2" />
          <circle cx="66" cy="-16" r="4" fill="#ef4444" />
        </g>
      )}

      {carId === 'car_hyper' && (
        <g>
          {/* Carbon rear GT wing */}
          <path d="M84 -50 L98 -72 L118 -72 L106 -48 Z" fill="#09090b" stroke="#fbbf24" strokeWidth="1.8" />
          {/* Obsidian & Gold Apex Supercar — grounded luxury hypercar */}
          <path
            d="M-122 -14 C-118 -34 -92 -44 -58 -46 L-18 -70 L40 -68 L92 -46 L118 -40 L118 -14 Z"
            fill="#111827"
            stroke="#fbbf24"
            strokeWidth="2.6"
            strokeLinejoin="round"
          />
          {/* Gold aero stripe & side intake */}
          <path d="M-84 -24 L82 -24" stroke="#fbbf24" strokeWidth="2.6" strokeLinecap="round" />
          <polygon points="8,-44 38,-44 26,-28 2,-28" fill="#020617" stroke="#f59e0b" strokeWidth="1.6" />
          {/* Fighter-style canopy glass */}
          <path d="M-40 -46 L-14 -64 L34 -62 L66 -46 Z" fill="#0f172a" stroke="#fbbf24" strokeWidth="1.8" />
          {/* Sharp LED blade headlight */}
          <path d="M-118 -30 L-88 -36 L-94 -28 L-116 -24 Z" fill="#fef08a" />
          {/* Gold-rimmed hypercar wheels */}
          <circle cx="-72" cy="-16" r="24" fill="#020617" stroke="#fbbf24" strokeWidth="2.4" />
          <circle cx="-72" cy="-16" r="14" fill="#1e293b" stroke="#f59e0b" strokeWidth="1.8" />
          <circle cx="-72" cy="-16" r="4.5" fill="#fbbf24" />
          <circle cx="72" cy="-16" r="24" fill="#020617" stroke="#fbbf24" strokeWidth="2.4" />
          <circle cx="72" cy="-16" r="14" fill="#1e293b" stroke="#f59e0b" strokeWidth="1.8" />
          <circle cx="72" cy="-16" r="4.5" fill="#fbbf24" />
        </g>
      )}
    </g>
  );
};

export const HomeScene: React.FC<HomeSceneProps> = ({
  state,
  unseenStoryCount,
  onOpenStoryDiary,
  onOpenShopCategory,
}) => {
  const [imgFailed, setImgFailed] = useState<Record<string, boolean>>({});
  const en = state.lang === 'en';

  const homeIdx = Math.max(0, HOUSING.findIndex((h) => h.id === state.housingId));
  const currentHome = HOUSING[homeIdx] || HOUSING[0];

  const carIdx = Math.max(0, CARS.findIndex((c) => c.id === state.carId));
  const currentCar = CARS[carIdx] || CARS[0];

  const clothIdx = Math.max(0, CLOTHES.findIndex((c) => c.id === state.clothingId));
  const currentCloth = CLOTHES[clothIdx] || CLOTHES[0];

  const ownedUpgrades = UPGRADES.filter((u) => Boolean(state.upgrades[u.id]));
  const statusMods = getStatusModifiers(state);
  const mood = resolveHeroMood(homeIdx, carIdx, clothIdx, statusMods.highStress, statusMods.lowFocus);
  const moodDef = MOOD_LABELS[mood];
  const stageArt = getStageArt(currentHome.id);
  const isOnBox = currentHome.id === 'home_box';

  return (
    <div
      data-tour="home-scene"
      className="rounded-2xl overflow-hidden border border-slate-800/90 bg-[#0b101d] shadow-[0_14px_34px_rgba(0,0,0,0.55)] select-none"
    >
      {/* Top Bar ABOVE the art canvas — guarantees zero overflow/clipping on any phone */}
      <div className="px-3 py-2 bg-[#080c16] border-b border-slate-800/80 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => onOpenShopCategory('housing')}
          className="min-w-0 flex-1 text-left flex items-center gap-1.5 hover:opacity-90 transition"
        >
          <Home className="w-4 h-4 text-sky-400 shrink-0" />
          <span className="text-xs sm:text-sm font-extrabold text-white truncate">
            {currentHome.icon} {en ? currentHome.enName : currentHome.ruName}
          </span>
          <span className="text-[11px] font-mono-num font-bold text-sky-300 shrink-0">
            {homeIdx + 1}/{HOUSING.length}
          </span>
        </button>

        <button
          type="button"
          onClick={onOpenStoryDiary}
          className="min-h-[34px] px-2.5 rounded-xl bg-amber-500/18 hover:bg-amber-500/28 border border-amber-400/50 text-amber-100 flex items-center gap-1.5 transition active:scale-95 shrink-0 whitespace-nowrap"
        >
          <BookOpen className="w-3.5 h-3.5 text-amber-300 shrink-0" />
          <span className="text-xs font-extrabold">{en ? 'Diary' : 'Дневник'}</span>
          {unseenStoryCount > 0 && (
            <span className="px-1.5 py-0.5 rounded-md bg-amber-400 text-slate-950 text-[10px] font-black font-mono-num leading-none">
              +{unseenStoryCount}
            </span>
          )}
        </button>
      </div>

      {/* Unobstructed 16:9 Cartoon Stage Viewport */}
      <div className={`relative w-full aspect-[16/10] sm:aspect-[16/9] overflow-hidden bg-gradient-to-br ${stageArt.fallbackBg}`}>
        {!imgFailed[currentHome.id] && (
          <img
            src={stageArt.src}
            alt={en ? currentHome.enName : currentHome.ruName}
            referrerPolicy="no-referrer"
            onError={() => setImgFailed((prev) => ({ ...prev, [currentHome.id]: true }))}
            className="w-full h-full object-cover object-center transition-all duration-500"
          />
        )}

        {/* Measured depth scrim so characters pop crisply over the warm backdrop */}
        <div
          className="absolute inset-0 pointer-events-none bg-gradient-to-t from-[#05070e]/75 via-transparent to-[#05070e]/35"
          aria-hidden="true"
        />

        {/* Soft diagonal rain streaks only in the alley cardboard box */}
        {isOnBox && (
          <div
            aria-hidden="true"
            className="absolute inset-0 pointer-events-none opacity-30 bg-[linear-gradient(112deg,transparent_46%,rgba(147,197,253,0.4)_50%,transparent_54%)] bg-[length:26px_26px]"
          />
        )}

        {/* Quiet top-left mood caption — far away from Hero, Cat & Car */}
        <div className="absolute top-2 left-2.5 z-10 pointer-events-none">
          <div className="px-2.5 py-1 rounded-lg bg-[#070a12]/78 backdrop-blur-sm text-[11px] font-bold flex items-center gap-1.5">
            <span>{moodDef.emoji}</span>
            <span className={moodDef.textCls}>{en ? moodDef.en : moodDef.ru}</span>
          </div>
        </div>

        {/* Unified 640x360 Cartoon Diorama SVG — guaranteed proportional scaling & grounded perspective */}
        <svg
          viewBox="0 0 640 360"
          preserveAspectRatio="xMidYMax meet"
          className="absolute inset-0 w-full h-full z-10"
          role="img"
          aria-label={en ? 'Your character, cat Satoshi, and transport' : 'Ваш персонаж, кот Сатоши и транспорт'}
        >
          <defs>
            <linearGradient id="skinGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#fde0c4" />
              <stop offset="100%" stopColor="#e8b288" />
            </linearGradient>
            <linearGradient id="catFur" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#fb923c" />
              <stop offset="100%" stopColor="#ea580c" />
            </linearGradient>
            <radialGradient id="thrivingGlow" cx="50%" cy="45%" r="50%">
              <stop offset="0%" stopColor="#fde047" stopOpacity="0.45" />
              <stop offset="100%" stopColor="#fde047" stopOpacity="0" />
            </radialGradient>
          </defs>

          {/* Companion Cat Satoshi (Left Ground Plane) */}
          <SatoshiCatGroup happy={homeIdx >= 1 || carIdx >= 1} x={108} y={330} />

          {/* Main Cartoon Hero wearing equipped outfit (Center-Left Ground Plane) */}
          <HeroCharacterGroup
            clothingId={currentCloth.id}
            mood={mood}
            isOnBox={isOnBox}
            onClick={() => onOpenShopCategory('clothes')}
          />

          {/* Parked Vehicle or Street Prop (Right Ground Plane) */}
          <VehicleGroup
            carId={currentCar.id}
            isOnBox={isOnBox}
            onClick={() => onOpenShopCategory('cars')}
          />
        </svg>
      </div>

      {/* Bottom Equipped Loadout Strip BELOW the canvas — clean 3-column interactive bar */}
      <div className="grid grid-cols-3 divide-x divide-slate-800/80 bg-[#080c16] border-t border-slate-800/80">
        <button
          type="button"
          onClick={() => onOpenShopCategory('clothes')}
          className="px-2.5 py-2 text-left hover:bg-slate-900/80 transition min-w-0"
        >
          <div className="flex items-center gap-1 text-[10px] text-slate-400">
            <Shirt className="w-3 h-3 text-fuchsia-300 shrink-0" />
            <span className="truncate">{en ? 'Outfit' : 'Одежда'}</span>
          </div>
          <div className="text-[11px] font-bold text-slate-100 truncate mt-0.5">
            {currentCloth.icon} {en ? currentCloth.enName : currentCloth.ruName}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onOpenShopCategory('cars')}
          className="px-2.5 py-2 text-left hover:bg-slate-900/80 transition min-w-0"
        >
          <div className="flex items-center gap-1 text-[10px] text-slate-400">
            <Car className="w-3 h-3 text-emerald-300 shrink-0" />
            <span className="truncate">{en ? 'Transport' : 'Транспорт'}</span>
          </div>
          <div className="text-[11px] font-bold text-slate-100 truncate mt-0.5">
            {currentCar.icon} {en ? currentCar.enName : currentCar.ruName}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onOpenShopCategory('upgrades')}
          className="px-2.5 py-2 text-left hover:bg-slate-900/80 transition min-w-0"
        >
          <div className="flex items-center gap-1 text-[10px] text-slate-400">
            <Wrench className="w-3 h-3 text-indigo-300 shrink-0" />
            <span className="truncate">{en ? 'Setup' : 'Сетап'}</span>
          </div>
          <div className="text-[11px] font-bold text-indigo-200 font-mono-num truncate mt-0.5">
            {ownedUpgrades.length}/{UPGRADES.length}{' '}
            <span className="font-sans">
              {ownedUpgrades.slice(-2).map((u) => u.icon).join('')}
            </span>
          </div>
        </button>
      </div>
    </div>
  );
};
