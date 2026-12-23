import React, { useEffect, useState } from 'react';
import { BookOpen, Home } from 'lucide-react';
import { getHighestPrestigeTier } from '../core/prestige';
import { PrestigeTierIcon } from './PrestigeTierIcon';
import { CARS, CLOTHES, HOUSING } from '../data/gameData';
import { getStageArt } from '../data/stageArt';
import type { GameState } from '../types/game';
import { getStatusModifiers } from '../utils/gameEngine';
import { VehicleArtwork } from './VehicleArt';

export type HomeMarketMood = 'bull' | 'bear' | 'neutral';

type DaylightPhase = 'morning' | 'day' | 'sunset' | 'night';

interface HomeSceneProps {
  state: GameState;
  unseenStoryCount: number;
  marketMood?: HomeMarketMood;
  onOpenStoryDiary: () => void;
  onOpenShopCategory: (category: 'housing' | 'cars' | 'clothes' | 'upgrades') => void;
}

function getDaylightPhase(): DaylightPhase {
  const hour = new Date().getHours();
  if (hour >= 6 && hour < 11) return 'morning';
  if (hour >= 11 && hour < 18) return 'day';
  if (hour >= 18 && hour < 21) return 'sunset';
  return 'night';
}

const DAYLIGHT_META: Record<
  DaylightPhase,
  { emoji: string; ru: string; en: string; badgeCls: string; tint: string }
> = {
  morning: {
    emoji: '🌅',
    ru: 'Утро',
    en: 'Morning',
    badgeCls: 'text-amber-200 border-amber-300/25',
    tint: 'bg-[radial-gradient(ellipse_at_20%_18%,rgba(253,224,71,0.20),rgba(56,189,248,0.10)_48%,transparent_76%)]',
  },
  day: {
    emoji: '☀️',
    ru: 'День',
    en: 'Day',
    badgeCls: 'text-sky-200 border-sky-300/20',
    tint: 'bg-[radial-gradient(ellipse_at_55%_10%,rgba(254,249,195,0.10),rgba(56,189,248,0.06)_48%,transparent_75%)]',
  },
  sunset: {
    emoji: '🌇',
    ru: 'Закат',
    en: 'Sunset',
    badgeCls: 'text-orange-200 border-orange-300/30',
    tint: 'bg-[radial-gradient(ellipse_at_78%_16%,rgba(251,146,60,0.28),rgba(192,132,252,0.14)_46%,transparent_78%)]',
  },
  night: {
    emoji: '🌙',
    ru: 'Ночь',
    en: 'Night',
    badgeCls: 'text-indigo-200 border-indigo-300/30',
    tint: 'bg-[linear-gradient(180deg,rgba(15,23,42,0.52)_0%,rgba(30,27,75,0.24)_50%,rgba(2,6,23,0.38)_100%)]',
  },
};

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
    <ellipse cx="0" cy="4" rx="31" ry="6.5" fill="rgba(0,0,0,0.56)" />
    {/* Expressive striped tail with cream tip */}
    <path
      d={happy ? 'M16 -10 C34 -16 38 -42 25 -56' : 'M16 -8 C31 -6 36 -18 29 -25'}
      fill="none"
      stroke="#0f172a"
      strokeWidth="10.5"
      strokeLinecap="round"
    />
    <path
      d={happy ? 'M16 -10 C34 -16 38 -42 25 -56' : 'M16 -8 C31 -6 36 -18 29 -25'}
      fill="none"
      stroke="url(#catFur)"
      strokeWidth="6.4"
      strokeLinecap="round"
    />
    <circle cx={happy ? 25 : 29} cy={happy ? -56 : -25} r="3.4" fill="#ffedd5" />
    {/* Seated body */}
    <path
      d="M-20 2 C-24 -25 -13 -40 0 -40 C13 -40 24 -25 20 2 Z"
      fill="url(#catFur)"
      stroke="#0f172a"
      strokeWidth="2.8"
      strokeLinejoin="round"
    />
    {/* Soft fur side highlight & tabby back stripes */}
    <path d="M-15 -14 Q-16 -26 -8 -34" fill="none" stroke="rgba(255,237,213,0.4)" strokeWidth="2.2" strokeLinecap="round" />
    <path d="M12 -22 L18 -20 M13 -14 L19 -13" stroke="#c2410c" strokeWidth="2" strokeLinecap="round" opacity="0.7" />
    {/* Fluffy cream chest & belly bib */}
    <path
      d="M-10 -22 C-12 -10 -8 0 0 1 C8 0 12 -10 10 -22 C6 -25 -6 -25 -10 -22 Z"
      fill="#ffedd5"
    />
    {/* Front paws with toe lines */}
    <ellipse cx="-7.5" cy="1" rx="6" ry="4.2" fill="#ffedd5" stroke="#0f172a" strokeWidth="2.2" />
    <ellipse cx="7.5" cy="1" rx="6" ry="4.2" fill="#ffedd5" stroke="#0f172a" strokeWidth="2.2" />
    <line x1="-9" y1="0" x2="-9" y2="3.5" stroke="#cbd5e1" strokeWidth="1.2" />
    <line x1="-6" y1="0" x2="-6" y2="3.5" stroke="#cbd5e1" strokeWidth="1.2" />
    <line x1="6" y1="0" x2="6" y2="3.5" stroke="#cbd5e1" strokeWidth="1.2" />
    <line x1="9" y1="0" x2="9" y2="3.5" stroke="#cbd5e1" strokeWidth="1.2" />
    {/* Leather collar with golden BTC charm */}
    <path d="M-13 -27 Q0 -22 13 -27" fill="none" stroke="#dc2626" strokeWidth="4.2" strokeLinecap="round" />
    <path d="M-13 -27 Q0 -22 13 -27" fill="none" stroke="#0f172a" strokeWidth="1.1" strokeLinecap="round" opacity="0.5" />
    <circle cx="0" cy="-21.5" r="4.4" fill="#fbbf24" stroke="#0f172a" strokeWidth="1.5" />
    <text x="0" y="-19.2" textAnchor="middle" fontSize="6" fontWeight="900" fill="#78350f">
      ₿
    </text>
    {/* Pointed tufted ears */}
    <path d="M-17 -46 L-22 -68 L-4 -55 Z" fill="url(#catFur)" stroke="#0f172a" strokeWidth="2.6" strokeLinejoin="round" />
    <path d="M-15 -49 L-17.5 -61 L-7 -54 Z" fill="#fda4af" />
    <path d="M17 -46 L22 -68 L4 -55 Z" fill="url(#catFur)" stroke="#0f172a" strokeWidth="2.6" strokeLinejoin="round" />
    <path d="M15 -49 L17.5 -61 L7 -54 Z" fill="#fda4af" />
    {/* Head */}
    <ellipse cx="0" cy="-43" rx="20" ry="16.5" fill="url(#catFur)" stroke="#0f172a" strokeWidth="2.8" />
    {/* Cheek tufts & snout cream patch */}
    <ellipse cx="0" cy="-35.5" rx="9.5" ry="6.2" fill="#ffedd5" opacity="0.92" />
    {/* Forehead & cheek tabby stripes */}
    <path d="M-5.5 -57 L-3.5 -50.5 M0 -58.5 L0 -50.5 M5.5 -57 L3.5 -50.5" stroke="#9a3412" strokeWidth="2.2" strokeLinecap="round" />
    <path d="M-17 -43 L-12 -42 M17 -43 L12 -42" stroke="#9a3412" strokeWidth="1.8" strokeLinecap="round" />
    {/* Eyes */}
    {happy ? (
      <>
        <path d="M-12 -43 Q-7.5 -49 -3 -43" fill="none" stroke="#0f172a" strokeWidth="2.6" strokeLinecap="round" />
        <path d="M3 -43 Q7.5 -49 12 -43" fill="none" stroke="#0f172a" strokeWidth="2.6" strokeLinecap="round" />
        <ellipse cx="-12.5" cy="-38" rx="3.2" ry="1.8" fill="#fb7185" opacity="0.45" />
        <ellipse cx="12.5" cy="-38" rx="3.2" ry="1.8" fill="#fb7185" opacity="0.45" />
      </>
    ) : (
      <>
        <ellipse cx="-7.8" cy="-43" rx="4.4" ry="4.8" fill="#34d399" stroke="#0f172a" strokeWidth="1.8" />
        <ellipse cx="7.8" cy="-43" rx="4.4" ry="4.8" fill="#34d399" stroke="#0f172a" strokeWidth="1.8" />
        <ellipse cx="-7.8" cy="-43" rx="1.8" ry="3.5" fill="#0f172a" />
        <ellipse cx="7.8" cy="-43" rx="1.8" ry="3.5" fill="#0f172a" />
        <circle cx="-6.3" cy="-44.8" r="1.3" fill="#ffffff" />
        <circle cx="9.3" cy="-44.8" r="1.3" fill="#ffffff" />
        <circle cx="-9" cy="-41.5" r="0.6" fill="#ffffff" />
        <circle cx="6.6" cy="-41.5" r="0.6" fill="#ffffff" />
      </>
    )}
    {/* Cute pink nose & w-mouth */}
    <polygon points="-2.8,-36.5 2.8,-36.5 0,-33.5" fill="#fb7185" stroke="#0f172a" strokeWidth="0.9" />
    <path d="M-4.5 -32 Q-2.2 -29.5 0 -32 Q2.2 -29.5 4.5 -32" fill="none" stroke="#0f172a" strokeWidth="1.7" strokeLinecap="round" />
    {/* Whiskers */}
    <path
      d="M-14 -37.5 L-25 -40 M-14 -34.5 L-25 -34.5 M-14 -32 L-23 -30 M14 -37.5 L25 -40 M14 -34.5 L25 -34.5 M14 -32 L23 -30"
      stroke="#0f172a"
      strokeWidth="1.3"
      strokeLinecap="round"
      opacity="0.72"
    />
    {/* Happy floating heart */}
    {happy && (
      <path
        d="M23 -66 C23 -70.5 28.5 -70.5 28.5 -66 C28.5 -61.5 23 -57 23 -57 C23 -57 17.5 -61.5 17.5 -66 C17.5 -70.5 23 -70.5 23 -66 Z"
        fill="#fb7185"
        stroke="#0f172a"
        strokeWidth="1.4"
      />
    )}
  </g>
);

const HeroCharacterGroup: React.FC<{
  clothingId: string;
  mood: HeroMood;
  isOnBox: boolean;
  hasCoffeeProp: boolean;
  hasTerminalProp: boolean;
  hasBlueLightGlasses: boolean;
  onClick: () => void;
}> = ({
  clothingId,
  mood,
  isOnBox,
  hasCoffeeProp,
  hasTerminalProp,
  hasBlueLightGlasses,
  onClick,
}) => {
  const o = OUTFIT_SPECS[clothingId] || OUTFIT_SPECS.cloth_rags;
  const isSad = mood === 'distressed';
  const isGrinding = mood === 'grinding';
  const isThriving = mood === 'thriving';
  const isConfident = mood === 'confident';
  const isFormalShoes = o.style === 'suit' || o.style === 'tux' || o.style === 'blazer';

  // Shift upper body slightly lower when sitting on cardboard box
  const bodyY = isOnBox ? 16 : 0;

  return (
    <g onClick={onClick} className="cursor-pointer">
      {/* Ground contact shadow + wet street sheen when on box */}
      {isOnBox && (
        <ellipse cx="238" cy="340" rx="76" ry="11" fill="rgba(56,189,248,0.12)" />
      )}
      <ellipse cx="238" cy="338" rx={isOnBox ? 68 : 48} ry="9.5" fill="rgba(0,0,0,0.62)" />

      {/* Textured Corrugated Cardboard Box underneath Hero when housingId === 'home_box' */}
      {isOnBox && (
        <g transform="translate(180, 246)">
          {/* Right shaded side */}
          <polygon
            points="86,18 115,7 115,80 86,91"
            fill="url(#boxSide)"
            stroke="#0f172a"
            strokeWidth="2.8"
            strokeLinejoin="round"
          />
          {/* Front corrugated face */}
          <rect
            x="0"
            y="18"
            width="86"
            height="73"
            rx="3"
            fill="url(#boxFront)"
            stroke="#0f172a"
            strokeWidth="2.8"
          />
          {/* Top folded flaps */}
          <polygon
            points="0,18 29,7 115,7 86,18"
            fill="url(#boxTop)"
            stroke="#0f172a"
            strokeWidth="2.8"
            strokeLinejoin="round"
          />
          <line x1="15" y1="12.5" x2="100" y2="12.5" stroke="#92633c" strokeWidth="1.6" strokeDasharray="5 3" />
          {/* Glossy packing tape strip */}
          <rect x="35" y="18" width="16" height="24" fill="#f5deb3" opacity="0.72" />
          <line x1="38" y1="20" x2="38" y2="39" stroke="#ffffff" strokeWidth="1.4" opacity="0.45" />
          {/* Stencil label & handling arrows */}
          <rect x="19" y="47" width="48" height="22" rx="2" fill="none" stroke="#5c3a1e" strokeWidth="1.6" opacity="0.58" />
          <text
            x="43"
            y="63"
            textAnchor="middle"
            fontSize="13"
            fontWeight="900"
            fill="#5c3a1e"
            opacity="0.78"
            fontFamily="monospace"
          >
            BTC
          </text>
          <path d="M95 58 L95 48 M92 51 L95 48 L98 51 M104 58 L104 48 M101 51 L104 48 L107 51" stroke="#4a2e16" strokeWidth="1.5" fill="none" opacity="0.7" />
          {/* Worn bottom damp crease */}
          <path d="M2 83 Q42 86 84 82 L84 90 L2 90 Z" fill="#5c3a1e" opacity="0.28" />
        </g>
      )}

      {/* Steaming Coffee Tumbler Prop (when player owns coffee press or thermal mug) */}
      {hasCoffeeProp && (
        <g transform={isOnBox ? 'translate(166, 331)' : 'translate(174, 332)'}>
          <ellipse cx="0" cy="2" rx="11" ry="3.2" fill="rgba(0,0,0,0.45)" />
          {/* Rising steam wisps */}
          <path d="M-3 -28 Q-6 -34 -2 -39" fill="none" stroke="rgba(226,232,240,0.65)" strokeWidth="1.6" strokeLinecap="round" />
          <path d="M3 -29 Q6 -35 2 -41" fill="none" stroke="rgba(226,232,240,0.55)" strokeWidth="1.5" strokeLinecap="round" />
          {/* Tumbler body */}
          <path d="M-8 -21 L-6 0 L6 0 L8 -21 Z" fill="#f8fafc" stroke="#0f172a" strokeWidth="2" strokeLinejoin="round" />
          {/* Thermal grip sleeve */}
          <path d="M-7.2 -15 L7.2 -15 L6.6 -6 L-6.6 -6 Z" fill="#d97706" stroke="#0f172a" strokeWidth="1.4" />
          <circle cx="0" cy="-10.5" r="2.2" fill="#fef3c7" />
          {/* Sip lid */}
          <rect x="-9" y="-25" width="18" height="4.5" rx="2" fill="#1e293b" stroke="#0f172a" strokeWidth="1.8" />
        </g>
      )}

      {/* Legs & Footwear */}
      {isOnBox ? (
        <g>
          {/* Seated bent legs with inner shadow */}
          <path
            d="M214 274 L203 316 L221 316 L229 282 Z"
            fill={o.pants}
            stroke="#0f172a"
            strokeWidth="2.8"
            strokeLinejoin="round"
          />
          <path d="M216 278 L208 314" stroke="rgba(255,255,255,0.14)" strokeWidth="2.5" strokeLinecap="round" />
          <path
            d="M242 274 L250 316 L268 316 L257 282 Z"
            fill={o.pants}
            stroke="#0f172a"
            strokeWidth="2.8"
            strokeLinejoin="round"
          />
          <path d="M254 278 L262 314" stroke="rgba(255,255,255,0.14)" strokeWidth="2.5" strokeLinecap="round" />
          {/* Left shoe */}
          <path
            d="M194 316 C196 310 218 310 223 316 L225 326 L192 326 Z"
            fill={o.shoes}
            stroke="#0f172a"
            strokeWidth="2.5"
            strokeLinejoin="round"
          />
          {!isFormalShoes ? (
            <>
              <rect x="192" y="324" width="33" height="4.5" rx="2" fill="#f1f5f9" stroke="#0f172a" strokeWidth="1.6" />
              <line x1="204" y1="315" x2="210" y2="317" stroke="#f8fafc" strokeWidth="1.6" strokeLinecap="round" />
              <line x1="201" y1="318" x2="207" y2="320" stroke="#f8fafc" strokeWidth="1.6" strokeLinecap="round" />
            </>
          ) : (
            <path d="M198 317 Q204 314 210 316" fill="none" stroke="rgba(255,255,255,0.35)" strokeWidth="1.6" strokeLinecap="round" />
          )}
          {/* Right shoe */}
          <path
            d="M246 316 C251 310 273 310 276 316 L278 326 L246 326 Z"
            fill={o.shoes}
            stroke="#0f172a"
            strokeWidth="2.5"
            strokeLinejoin="round"
          />
          {!isFormalShoes ? (
            <>
              <rect x="246" y="324" width="32" height="4.5" rx="2" fill="#f1f5f9" stroke="#0f172a" strokeWidth="1.6" />
              <line x1="260" y1="315" x2="266" y2="317" stroke="#f8fafc" strokeWidth="1.6" strokeLinecap="round" />
              <line x1="263" y1="318" x2="269" y2="320" stroke="#f8fafc" strokeWidth="1.6" strokeLinecap="round" />
            </>
          ) : (
            <path d="M260 316 Q266 314 272 317" fill="none" stroke="rgba(255,255,255,0.35)" strokeWidth="1.6" strokeLinecap="round" />
          )}
        </g>
      ) : (
        <g>
          {/* Confident full standing legs with fabric sheen */}
          <path
            d="M215 254 L211 318 L231 318 L235 262 Z"
            fill={o.pants}
            stroke="#0f172a"
            strokeWidth="2.8"
            strokeLinejoin="round"
          />
          <path d="M219 262 L216 314" stroke="rgba(255,255,255,0.14)" strokeWidth="2.4" strokeLinecap="round" />
          <path
            d="M240 262 L245 318 L265 318 L261 254 Z"
            fill={o.pants}
            stroke="#0f172a"
            strokeWidth="2.8"
            strokeLinejoin="round"
          />
          <path d="M256 262 L259 314" stroke="rgba(255,255,255,0.14)" strokeWidth="2.4" strokeLinecap="round" />
          {/* Belt */}
          <rect x="212" y="253" width="52" height="6" rx="2" fill="#0f172a" />
          <rect x="234" y="253.5" width="8" height="5" rx="1" fill={o.goldAccent ? '#fbbf24' : '#cbd5e1'} />
          {/* Shoes */}
          <path
            d="M202 318 C205 312 228 312 232 318 L233 329 L199 329 Z"
            fill={o.shoes}
            stroke="#0f172a"
            strokeWidth="2.5"
            strokeLinejoin="round"
          />
          <path
            d="M244 318 C248 312 271 312 274 318 L277 329 L243 329 Z"
            fill={o.shoes}
            stroke="#0f172a"
            strokeWidth="2.5"
            strokeLinejoin="round"
          />
          {!isFormalShoes ? (
            <>
              <rect x="199" y="326" width="34" height="4.5" rx="2" fill="#f8fafc" stroke="#0f172a" strokeWidth="1.5" />
              <rect x="243" y="326" width="34" height="4.5" rx="2" fill="#f8fafc" stroke="#0f172a" strokeWidth="1.5" />
              <line x1="210" y1="316" x2="217" y2="318" stroke="#f8fafc" strokeWidth="1.6" strokeLinecap="round" />
              <line x1="259" y1="316" x2="266" y2="318" stroke="#f8fafc" strokeWidth="1.6" strokeLinecap="round" />
            </>
          ) : (
            <>
              <path d="M205 320 Q212 317 219 320" fill="none" stroke="rgba(255,255,255,0.38)" strokeWidth="1.7" strokeLinecap="round" />
              <path d="M257 320 Q264 317 271 320" fill="none" stroke="rgba(255,255,255,0.38)" strokeWidth="1.7" strokeLinecap="round" />
            </>
          )}
        </g>
      )}

      {/* Upper Body Group (Torso, Arms, Head) */}
      <g transform={`translate(0, ${bodyY})`}>
        {/* Subtle gold aura behind thriving billionaire */}
        {isThriving && (
          <ellipse cx="238" cy="186" rx="72" ry="92" fill="url(#thrivingGlow)" opacity="0.62" />
        )}

        {/* Back / Left Arm with sleeve cuff */}
        <path
          d="M204 185 C186 196 183 227 196 245 L213 238 C204 224 207 206 216 198 Z"
          fill={o.jacketDark}
          stroke="#0f172a"
          strokeWidth="2.8"
          strokeLinejoin="round"
        />
        <path d="M194 202 Q190 218 197 234" fill="none" stroke="rgba(255,255,255,0.16)" strokeWidth="2.2" strokeLinecap="round" />
        {/* Left hand */}
        <circle cx="203" cy="242" r="7.5" fill="url(#skinGrad)" stroke="#0f172a" strokeWidth="2.3" />

        {/* Torso / Jacket silhouette with soft volume highlight */}
        <path
          d="M203 184 C205 173 220 169 238 169 C256 169 271 173 273 184 L268 258 C258 263 218 263 208 258 Z"
          fill={o.jacket}
          stroke="#0f172a"
          strokeWidth="3"
          strokeLinejoin="round"
        />
        {/* Top shoulder specular edge */}
        <path d="M209 178 Q223 172 238 172 Q253 172 267 178" fill="none" stroke="rgba(255,255,255,0.22)" strokeWidth="2.4" strokeLinecap="round" />
        {/* Right-side shadow crease for 3D depth */}
        <path d="M265 186 L262 254" stroke="rgba(0,0,0,0.24)" strokeWidth="5" strokeLinecap="round" />

        {/* Outfit-specific chest details */}
        {o.style === 'puffer' && (
          <>
            <path d="M207 201 Q238 206 269 201" stroke={o.jacketDark} strokeWidth="2.8" fill="none" />
            <path d="M207 221 Q238 226 269 221" stroke={o.jacketDark} strokeWidth="2.8" fill="none" />
            <path d="M208 241 Q238 246 268 241" stroke={o.jacketDark} strokeWidth="2.8" fill="none" />
            <line x1="238" y1="175" x2="238" y2="260" stroke="#0f172a" strokeWidth="2.4" />
            {/* Patched duct-tape repair square */}
            <rect x="246" y="225" width="14" height="11" rx="2" fill="#94a3b8" stroke="#0f172a" strokeWidth="1.6" />
            <line x1="248" y1="227" x2="258" y2="234" stroke="#475569" strokeWidth="1.2" />
            <line x1="258" y1="227" x2="248" y2="234" stroke="#475569" strokeWidth="1.2" />
          </>
        )}

        {o.style === 'fleece' && (
          <>
            <path d="M225 171 L238 194 L251 171" fill={o.inner} stroke="#0f172a" strokeWidth="2.2" />
            <line x1="238" y1="194" x2="238" y2="259" stroke="#f97316" strokeWidth="2.8" />
            <rect x="247" y="198" width="12" height="14" rx="2" fill={o.jacketDark} stroke="#f97316" strokeWidth="1.3" />
          </>
        )}

        {o.style === 'hoodie' && (
          <>
            <path
              d="M213 175 Q238 193 263 175"
              fill="none"
              stroke={o.jacketDark}
              strokeWidth="6.5"
              strokeLinecap="round"
            />
            <line x1="230" y1="184" x2="229" y2="208" stroke="#ecfdf5" strokeWidth="2.2" strokeLinecap="round" />
            <line x1="246" y1="184" x2="247" y2="208" stroke="#ecfdf5" strokeWidth="2.2" strokeLinecap="round" />
            <path d="M219 231 L257 231 L253 253 L223 253 Z" fill={o.jacketDark} stroke="#0f172a" strokeWidth="2" />
            <circle cx="238" cy="213" r="9.5" fill="rgba(6,78,59,0.55)" stroke="#34d399" strokeWidth="1.4" />
            <text x="238" y="218" textAnchor="middle" fontSize="13" fontWeight="900" fill="#a7f3d0">
              ₿
            </text>
          </>
        )}

        {o.style === 'windbreaker' && (
          <>
            <path d="M205 204 L271 204" stroke="#e0f2fe" strokeWidth="4.5" />
            <path d="M206 212 L270 212" stroke="#0369a1" strokeWidth="3.5" />
            <line x1="238" y1="174" x2="238" y2="259" stroke="#0f172a" strokeWidth="2.2" />
            <circle cx="253" cy="192" r="4" fill="#38bdf8" stroke="#e0f2fe" strokeWidth="1.2" />
          </>
        )}

        {o.style === 'street' && (
          <>
            <rect x="225" y="175" width="26" height="83" fill={o.inner} stroke="#0f172a" strokeWidth="2" />
            <path d="M227 181 Q238 197 249 181" fill="none" stroke="#fbbf24" strokeWidth="2.8" strokeLinecap="round" />
            <circle cx="238" cy="192" r="3.4" fill="#fde047" stroke="#92400e" strokeWidth="1.2" />
            <rect x="210" y="220" width="11" height="16" rx="2" fill={o.jacketDark} stroke="#0f172a" strokeWidth="1.5" />
            <rect x="255" y="220" width="11" height="16" rx="2" fill={o.jacketDark} stroke="#0f172a" strokeWidth="1.5" />
          </>
        )}

        {o.style === 'cardigan' && (
          <>
            <polygon points="223,172 253,172 238,215" fill={o.inner} stroke="#0f172a" strokeWidth="2" />
            <path d="M232 174 L238 188 L244 174" fill="none" stroke="#94a3b8" strokeWidth="1.6" />
            <circle cx="238" cy="224" r="2.5" fill="#cbd5e1" stroke="#0f172a" strokeWidth="1" />
            <circle cx="238" cy="238" r="2.5" fill="#cbd5e1" stroke="#0f172a" strokeWidth="1" />
            <circle cx="238" cy="251" r="2.5" fill="#cbd5e1" stroke="#0f172a" strokeWidth="1" />
          </>
        )}

        {o.style === 'turtleneck' && (
          <>
            <rect x="224" y="161" width="28" height="17" rx="5" fill="#18181b" stroke="#0f172a" strokeWidth="2.4" />
            <line x1="227" y1="168" x2="249" y2="168" stroke="#3f3f46" strokeWidth="1.6" />
            <line x1="227" y1="173" x2="249" y2="173" stroke="#27272a" strokeWidth="1.4" />
          </>
        )}

        {(o.style === 'blazer' || o.style === 'suit' || o.style === 'tux') && (
          <>
            <polygon points="222,171 254,171 238,217" fill={o.inner} stroke="#0f172a" strokeWidth="2" />
            <polygon points="222,171 213,186 225,214 238,217" fill={o.jacketDark} stroke="#0f172a" strokeWidth="2" />
            <polygon points="254,171 263,186 251,214 238,217" fill={o.jacketDark} stroke="#0f172a" strokeWidth="2" />
            {o.tie && (
              <>
                <polygon points="234,178 242,178 244.5,210 238,219 231.5,210" fill={o.tie} stroke="#0f172a" strokeWidth="1.6" />
                <polygon points="234,175 242,175 240,181 236,181" fill={o.tie} stroke="#0f172a" strokeWidth="1.4" />
              </>
            )}
            {o.bowtie && (
              <g>
                <polygon points="228,176 238,182 228,188" fill="#fbbf24" stroke="#0f172a" strokeWidth="1.5" />
                <polygon points="248,176 238,182 248,188" fill="#fbbf24" stroke="#0f172a" strokeWidth="1.5" />
                <circle cx="238" cy="182" r="2.8" fill="#f59e0b" stroke="#0f172a" strokeWidth="1.4" />
              </g>
            )}
            {/* Pocket square */}
            <polygon points="251,203 263,203 259,194" fill={o.goldAccent ? '#fbbf24' : '#f1f5f9'} stroke="#0f172a" strokeWidth="1.1" />
            {/* Suit buttons */}
            <circle cx="238" cy="230" r="2.6" fill={o.goldAccent ? '#fbbf24' : '#cbd5e1'} stroke="#0f172a" strokeWidth="0.9" />
            <circle cx="238" cy="245" r="2.6" fill={o.goldAccent ? '#fbbf24' : '#cbd5e1'} stroke="#0f172a" strokeWidth="0.9" />
          </>
        )}

        {/* Right Arm + Cuff + Luxury Watch + Natural Hand Grip on Modern Trading Smartphone */}
        <g>
          {/* Upper arm & bent forearm raised naturally to check live charts */}
          <path
            d="M266 181 C282 188 294 209 292 226 C290 237 278 238 273 229 L272 215 L264 198 Z"
            fill={o.jacketDark}
            stroke="#0f172a"
            strokeWidth="2.6"
            strokeLinejoin="round"
          />
          {/* Forearm angled up toward the phone */}
          <path
            d="M289 225 C287 236 274 236 271 226 L273 207 L287 210 Z"
            fill={o.jacket}
            stroke="#0f172a"
            strokeWidth="2.5"
            strokeLinejoin="round"
          />
          {/* Subtle elbow fold */}
          <path d="M276 225 Q282 222 287 224" fill="none" stroke="#0f172a" strokeWidth="1.5" strokeLinecap="round" opacity="0.55" />
          {/* Sleeve cuff */}
          <path
            d="M272 208 L287.5 211"
            stroke={o.style === 'tux' || o.style === 'suit' ? '#f8fafc' : o.jacketDark}
            strokeWidth="4.2"
            strokeLinecap="round"
          />
          <path d="M272 208 L287.5 211" stroke="#0f172a" strokeWidth="1.2" strokeLinecap="round" opacity="0.7" />
          {/* Luxury gold watch on wrist */}
          {o.goldAccent && (
            <g transform="translate(279.5, 206.5) rotate(11)">
              <rect x="-7.5" y="-2.4" width="15" height="4.8" rx="2" fill="#fbbf24" stroke="#0f172a" strokeWidth="1.4" />
              <circle cx="0" cy="0" r="2.1" fill="#fef3c7" stroke="#0f172a" strokeWidth="1.1" />
              <line x1="0" y1="0" x2="0" y2="-1.1" stroke="#0f172a" strokeWidth="0.9" strokeLinecap="round" />
            </g>
          )}

          {/* Back palm cradling bottom of phone */}
          <path
            d="M274 205 C272 197 277 192 284 193 C291 194 294 201 290 208 C286 212 276 211 274 205 Z"
            fill="url(#skinGrad)"
            stroke="#0f172a"
            strokeWidth="2.1"
            strokeLinejoin="round"
          />

          {/* Modern slim-bezel smartphone angled cleanly toward the hero & viewer */}
          <g transform="translate(273, 174) rotate(-8)">
            {/* Ambient OLED screen glow */}
            <ellipse
              cx="10"
              cy="17"
              rx="18"
              ry="22"
              fill={isSad ? '#38bdf8' : '#34d399'}
              opacity="0.18"
            />
            {/* Side power button */}
            <rect x="20.2" y="9" width="1.6" height="5.5" rx="0.8" fill="#475569" />
            {/* Metallic outer frame */}
            <rect
              x="0"
              y="0"
              width="20.5"
              height="34.5"
              rx="4.4"
              fill="#0f172a"
              stroke="#020617"
              strokeWidth="2.1"
            />
            {/* Inner titanium rim */}
            <rect
              x="1.2"
              y="1.2"
              width="18.1"
              height="32.1"
              rx="3.4"
              fill="none"
              stroke="#475569"
              strokeWidth="0.8"
            />
            {/* Dark OLED terminal display */}
            <rect
              x="2.3"
              y="2.6"
              width="15.9"
              height="29.2"
              rx="2.3"
              fill={isSad ? '#082f49' : '#042f2e'}
            />
            {/* Dynamic island notch */}
            <rect x="7.4" y="3.7" width="5.7" height="1.5" rx="0.75" fill="#020617" />
            {/* Subtle terminal grid lines */}
            <line x1="3.5" y1="12" x2="17" y2="12" stroke="rgba(148,163,184,0.16)" strokeWidth="0.6" />
            <line x1="3.5" y1="19" x2="17" y2="19" stroke="rgba(148,163,184,0.16)" strokeWidth="0.6" />
            {/* Mini ticker status dot & bar */}
            <circle cx="4.8" cy="7.5" r="1.1" fill={isSad ? '#38bdf8' : '#4ade80'} />
            <rect x="7" y="6.8" width="6.5" height="1.4" rx="0.7" fill="rgba(226,232,240,0.45)" />
            {/* Crisp mini candlestick chart */}
            <line x1="5.2" y1="16.5" x2="5.2" y2="25.5" stroke="#fb7185" strokeWidth="0.8" />
            <rect x="4.1" y="18.5" width="2.2" height="4.8" rx="0.5" fill="#f43f5e" />

            <line x1="8.7" y1="14" x2="8.7" y2="23" stroke="#34d399" strokeWidth="0.8" />
            <rect x="7.6" y="16" width="2.2" height="5.2" rx="0.5" fill="#10b981" />

            <line x1="12.2" y1="11.5" x2="12.2" y2="20" stroke="#4ade80" strokeWidth="0.8" />
            <rect x="11.1" y="13.2" width="2.2" height="4.8" rx="0.5" fill="#34d399" />

            <line x1="15.6" y1="8.8" x2="15.6" y2="17.5" stroke="#86efac" strokeWidth="0.9" />
            <rect x="14.5" y="10.4" width="2.2" height="5.4" rx="0.5" fill="#4ade80" />

            {/* Bottom action pill bar on phone screen */}
            <rect x="4.2" y="27.2" width="5.4" height="2.4" rx="1" fill="#10b981" opacity="0.85" />
            <rect x="10.8" y="27.2" width="5.4" height="2.4" rx="1" fill="#f43f5e" opacity="0.75" />
            {/* Diagonal glass specular highlight */}
            <polygon points="3,3 9.5,3 3,13" fill="rgba(255,255,255,0.12)" />
          </g>

          {/* Front layer: curled fingers gripping right edge of phone */}
          <ellipse cx="294.2" cy="188.2" rx="3.4" ry="2.2" transform="rotate(-10 294.2 188.2)" fill="url(#skinGrad)" stroke="#0f172a" strokeWidth="1.7" />
          <ellipse cx="294.8" cy="193.2" rx="3.5" ry="2.2" transform="rotate(-8 294.8 193.2)" fill="url(#skinGrad)" stroke="#0f172a" strokeWidth="1.7" />
          <ellipse cx="294.1" cy="198.1" rx="3.1" ry="2.0" transform="rotate(-6 294.1 198.1)" fill="url(#skinGrad)" stroke="#0f172a" strokeWidth="1.7" />
          {/* Front layer: thumb resting naturally along left-bottom bezel */}
          <path
            d="M274.2 199.2 C271.8 195.8 273.5 191.2 277.2 191.5 C280.2 191.8 281.5 195.2 279.6 198.8 C278.4 201 275.6 201.1 274.2 199.2 Z"
            fill="url(#skinGrad)"
            stroke="#0f172a"
            strokeWidth="1.8"
          />
        </g>

        {/* Floating Holographic Trading HUD when player owns bot/quant/pro-desk */}
        {hasTerminalProp && (
          <g transform="translate(306, 166)">
            <rect
              x="0"
              y="0"
              width="44"
              height="27"
              rx="6"
              fill="rgba(15,23,42,0.82)"
              stroke="#34d399"
              strokeWidth="1.5"
            />
            <polyline
              points="5,20 13,15 20,17 29,9 38,6"
              fill="none"
              stroke="#4ade80"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle cx="38" cy="6" r="2.2" fill="#a7f3d0" />
            <line x1="5" y1="23" x2="39" y2="23" stroke="rgba(52,211,153,0.35)" strokeWidth="1" />
          </g>
        )}

        {/* Neck with chin shadow */}
        <rect x="230" y="155" width="16" height="19" rx="6" fill="#de9e71" stroke="#0f172a" strokeWidth="2.4" />
        <path d="M231 159 Q238 165 245 159" fill="#b97a52" opacity="0.65" />

        {/* Ears with inner curve */}
        <circle cx="209" cy="130" r="6.8" fill="url(#skinGrad)" stroke="#0f172a" strokeWidth="2.3" />
        <path d="M207 128 Q209 130 207 132" fill="none" stroke="#b97a52" strokeWidth="1.4" strokeLinecap="round" />
        <circle cx="267" cy="130" r="6.8" fill="url(#skinGrad)" stroke="#0f172a" strokeWidth="2.3" />
        <path d="M269 128 Q267 130 269 132" fill="none" stroke="#b97a52" strokeWidth="1.4" strokeLinecap="round" />

        {/* Sculpted Cartoon Head */}
        <path
          d="M210 123 C210 98 224 90 238 90 C252 90 266 98 266 123 C266 146 254 162 238 162 C222 162 210 146 210 123 Z"
          fill="url(#skinGrad)"
          stroke="#0f172a"
          strokeWidth="3"
        />
        {/* Soft face rim highlight */}
        <path d="M215 118 C215 104 224 96 234 94" fill="none" stroke="rgba(255,255,255,0.38)" strokeWidth="2.2" strokeLinecap="round" />

        {/* Subtle cheek blush / cold flush */}
        <ellipse cx="221" cy="139" rx="5.5" ry="2.8" fill="#fb7185" opacity={isSad ? 0.36 : 0.22} />
        <ellipse cx="255" cy="139" rx="5.5" ry="2.8" fill="#fb7185" opacity={isSad ? 0.36 : 0.22} />

        {/* Hair / Headwear */}
        {o.headgear === 'beanie' ? (
          <g>
            <path
              d="M208 118 C208 89 222 79 238 79 C254 79 268 89 268 118 Z"
              fill="url(#beanieGrad)"
              stroke="#0f172a"
              strokeWidth="2.8"
            />
            <path d="M223 84 Q221 98 222 108 M238 80 L238 108 M253 84 Q255 98 254 108" stroke="#c2410c" strokeWidth="1.6" fill="none" opacity="0.6" />
            <rect x="206" y="108" width="64" height="13" rx="6.5" fill="#ea580c" stroke="#0f172a" strokeWidth="2.6" />
            <circle cx="238" cy="76" r="7.5" fill="#fb923c" stroke="#0f172a" strokeWidth="2.4" />
            <circle cx="235.5" cy="73.5" r="2" fill="#fed7aa" />
          </g>
        ) : o.headgear === 'cap' ? (
          <g>
            <path
              d="M208 116 C209 89 224 82 238 82 C252 82 267 89 268 116 Z"
              fill="#0284c7"
              stroke="#0f172a"
              strokeWidth="2.8"
            />
            <path d="M218 89 Q238 84 256 91" fill="none" stroke="rgba(255,255,255,0.3)" strokeWidth="2" strokeLinecap="round" />
            <circle cx="238" cy="99" r="5.5" fill="#e0f2fe" />
            <text x="238" y="101.8" textAnchor="middle" fontSize="7.5" fontWeight="900" fill="#0369a1">
              ₿
            </text>
            <path d="M209 112 L284 115 C281 122 258 122 209 119 Z" fill="#0369a1" stroke="#0f172a" strokeWidth="2.4" />
          </g>
        ) : o.headgear === 'tophat' ? (
          <g>
            <path d="M210 116 C210 96 224 90 238 90 C252 90 266 96 266 116 C256 105 220 105 210 116 Z" fill="#1f2937" stroke="#0f172a" strokeWidth="2.4" />
            <rect x="217" y="62" width="42" height="34" rx="4" fill="#09090b" stroke="#0f172a" strokeWidth="2.6" />
            <line x1="224" y1="66" x2="224" y2="88" stroke="rgba(255,255,255,0.22)" strokeWidth="3" strokeLinecap="round" />
            <rect x="217" y="87" width="42" height="7" fill="#fbbf24" />
            <rect x="234" y="86.5" width="8" height="8" rx="1.5" fill="#fef08a" stroke="#92400e" strokeWidth="1.2" />
            <rect x="204" y="93" width="68" height="8.5" rx="4.2" fill="#09090b" stroke="#0f172a" strokeWidth="2.6" />
          </g>
        ) : o.neatHair ? (
          <g>
            <path
              d="M208 122 C204 96 220 80 241 81 C259 82 271 95 268 122 C263 110 255 103 244 102 C234 101 224 107 216 109 C212 114 210 118 208 122 Z"
              fill="url(#hairDark)"
              stroke="#0f172a"
              strokeWidth="2.8"
              strokeLinejoin="round"
            />
            <path d="M220 93 Q236 86 254 93" fill="none" stroke="rgba(255,255,255,0.24)" strokeWidth="2.4" strokeLinecap="round" />
          </g>
        ) : (
          <g>
            <path
              d="M208 122 C203 99 213 85 226 84 L230 77 L238 84 L249 78 L255 86 C267 89 272 103 268 122 C263 108 254 105 245 107 L238 101 L228 109 L220 104 C215 109 211 116 208 122 Z"
              fill="url(#hairBrown)"
              stroke="#0f172a"
              strokeWidth="2.8"
              strokeLinejoin="round"
            />
            <path d="M220 95 Q234 89 248 94" fill="none" stroke="rgba(255,255,255,0.2)" strokeWidth="2.2" strokeLinecap="round" />
          </g>
        )}

        {/* Eyebrows */}
        {isSad ? (
          <>
            <path d="M219 120 Q226 115 232 118" fill="none" stroke="#0f172a" strokeWidth="2.6" strokeLinecap="round" />
            <path d="M244 118 Q250 115 257 120" fill="none" stroke="#0f172a" strokeWidth="2.6" strokeLinecap="round" />
          </>
        ) : isGrinding ? (
          <>
            <line x1="219" y1="115" x2="232" y2="120" stroke="#0f172a" strokeWidth="2.8" strokeLinecap="round" />
            <line x1="257" y1="115" x2="244" y2="120" stroke="#0f172a" strokeWidth="2.8" strokeLinecap="round" />
          </>
        ) : (
          <>
            <path d="M219 116.5 Q226 113 232.5 116.5" fill="none" stroke="#0f172a" strokeWidth="2.6" strokeLinecap="round" />
            <path d="M243.5 116.5 Q250 113 257 116.5" fill="none" stroke="#0f172a" strokeWidth="2.6" strokeLinecap="round" />
          </>
        )}

        {/* Expressive Eyes & Glasses */}
        {o.glasses === 'shades' ? (
          <g>
            <rect x="215" y="121" width="20" height="12.5" rx="4" fill="#09090b" stroke="#0f172a" strokeWidth="2.2" />
            <rect x="241" y="121" width="20" height="12.5" rx="4" fill="#09090b" stroke="#0f172a" strokeWidth="2.2" />
            <line x1="235" y1="126" x2="241" y2="126" stroke="#0f172a" strokeWidth="2.4" />
            <path d="M218 123 L225 123 L220 131 L217 131 Z" fill="rgba(148,163,184,0.45)" />
            <path d="M244 123 L251 123 L246 131 L243 131 Z" fill="rgba(148,163,184,0.45)" />
          </g>
        ) : (
          <g>
            <ellipse cx="226" cy="128" rx="5.5" ry="6" fill="#ffffff" stroke="#0f172a" strokeWidth="2" />
            <ellipse cx="250" cy="128" rx="5.5" ry="6" fill="#ffffff" stroke="#0f172a" strokeWidth="2" />
            {/* Colored iris + pupil + dual catchlight */}
            <circle cx="227" cy="128.5" r="3.4" fill="#1d4ed8" />
            <circle cx="251" cy="128.5" r="3.4" fill="#1d4ed8" />
            <circle cx="227" cy="128.5" r="1.9" fill="#0f172a" />
            <circle cx="251" cy="128.5" r="1.9" fill="#0f172a" />
            <circle cx="228.4" cy="126.7" r="1.2" fill="#ffffff" />
            <circle cx="252.4" cy="126.7" r="1.2" fill="#ffffff" />
            <circle cx="225.5" cy="130" r="0.55" fill="#ffffff" />
            <circle cx="249.5" cy="130" r="0.55" fill="#ffffff" />
            {(o.glasses === 'thin' || hasBlueLightGlasses) && (
              <>
                <rect
                  x="216.5"
                  y="120.5"
                  width="19"
                  height="14.5"
                  rx="4"
                  fill={hasBlueLightGlasses ? 'rgba(56,189,248,0.14)' : 'none'}
                  stroke={hasBlueLightGlasses ? '#38bdf8' : '#94a3b8'}
                  strokeWidth="1.9"
                />
                <rect
                  x="240.5"
                  y="120.5"
                  width="19"
                  height="14.5"
                  rx="4"
                  fill={hasBlueLightGlasses ? 'rgba(56,189,248,0.14)' : 'none'}
                  stroke={hasBlueLightGlasses ? '#38bdf8' : '#94a3b8'}
                  strokeWidth="1.9"
                />
                <line x1="235.5" y1="127" x2="240.5" y2="127" stroke={hasBlueLightGlasses ? '#38bdf8' : '#94a3b8'} strokeWidth="1.9" />
              </>
            )}
          </g>
        )}

        {/* Nose */}
        <path d="M238 131.5 L235.8 138 L240.2 138" fill="none" stroke="#b97a52" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />

        {/* Mouth */}
        {isSad ? (
          <>
            <path d="M230 149 Q238 143 246 149" fill="none" stroke="#0f172a" strokeWidth="2.6" strokeLinecap="round" />
            <path d="M261 134 Q265 139 261 143 Q257 139 261 134 Z" fill="#38bdf8" />
          </>
        ) : isGrinding ? (
          <path d="M231 147 L245 144.5" fill="none" stroke="#0f172a" strokeWidth="2.6" strokeLinecap="round" />
        ) : isThriving || isConfident ? (
          <path d="M228.5 143.5 Q238 154.5 247.5 143.5 Z" fill="#ffffff" stroke="#0f172a" strokeWidth="2.2" strokeLinejoin="round" />
        ) : (
          <path d="M230 145 Q238 152.5 246 145" fill="none" stroke="#0f172a" strokeWidth="2.6" strokeLinecap="round" />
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
  if (carId === 'car_none') return null;

  return (
    <g
      transform="translate(476, 334)"
      onClick={onClick}
      className="cursor-pointer"
    >
      <VehicleArtwork carId={carId} isOnBox={isOnBox} mode="scene" showHeadlightBeam />
    </g>
  );
};

const HomeSceneInner: React.FC<HomeSceneProps> = ({
  state,
  unseenStoryCount,
  marketMood = 'neutral',
  onOpenStoryDiary,
  onOpenShopCategory,
}) => {
  const [imgFailed, setImgFailed] = useState<Record<string, boolean>>({});
  const [daylightPhase, setDaylightPhase] = useState<DaylightPhase>(() => getDaylightPhase());
  const en = state.lang === 'en';

  useEffect(() => {
    const id = window.setInterval(() => {
      const next = getDaylightPhase();
      setDaylightPhase((prev) => (prev === next ? prev : next));
    }, 60_000);
    return () => window.clearInterval(id);
  }, []);

  const daylightDef = DAYLIGHT_META[daylightPhase];

  const homeIdx = Math.max(0, HOUSING.findIndex((h) => h.id === state.housingId));
  const currentHome = HOUSING[homeIdx] || HOUSING[0];

  const carIdx = Math.max(0, CARS.findIndex((c) => c.id === state.carId));
  const currentCar = CARS[carIdx] || CARS[0];

  const clothIdx = Math.max(0, CLOTHES.findIndex((c) => c.id === state.clothingId));
  const currentCloth = CLOTHES[clothIdx] || CLOTHES[0];

  const hasCoffeeProp = Boolean(state.upgrades.upg_coffee_press || state.upgrades.upg_thermal_mug);
  const hasTerminalProp = Boolean(
    state.upgrades.upg_alert_bot || state.upgrades.upg_quant_script || state.upgrades.upg_pro_desk
  );
  const hasBlueLightGlasses = Boolean(state.upgrades.upg_blue_light);
  const statusMods = getStatusModifiers(state);
  const mood = resolveHeroMood(homeIdx, carIdx, clothIdx, statusMods.highStress, statusMods.lowFocus);
  const moodDef = MOOD_LABELS[mood];
  const stageArt = getStageArt(currentHome.id);
  const isOnBox = currentHome.id === 'home_box';
  const prestigeTier = getHighestPrestigeTier(state);

  const marketMoodTint =
    marketMood === 'bull'
      ? 'bg-[radial-gradient(ellipse_at_80%_14%,rgba(52,211,153,0.18),rgba(251,191,36,0.08)_40%,transparent_72%)]'
      : marketMood === 'bear'
        ? 'bg-[radial-gradient(ellipse_at_24%_12%,rgba(56,189,248,0.15),rgba(244,63,94,0.10)_42%,rgba(2,6,23,0.22)_82%)]'
        : '';

  return (
    <div
      data-tour="home-scene"
      className={`rounded-2xl overflow-hidden border bg-[#0b101d] select-none transition-colors ${
        prestigeTier
          ? 'border-amber-400/45 shadow-[0_14px_38px_rgba(245,158,11,0.12)]'
          : mood === 'thriving'
            ? 'border-emerald-400/35 shadow-[0_14px_36px_rgba(16,185,129,0.12)]'
            : 'border-slate-800/90 shadow-[0_14px_34px_rgba(0,0,0,0.55)]'
      }`}
    >
      {/* Top Bar ABOVE the art canvas — guarantees zero overflow/clipping on any phone */}
      <div className="px-3 py-2 bg-[#080c16] border-b border-slate-800/80 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => onOpenShopCategory('housing')}
          className="min-w-0 flex-1 text-left flex items-center gap-1.5 hover:opacity-90 transition"
        >
          <Home className="w-4 h-4 text-sky-400 shrink-0" />
          <span className="text-xs sm:text-sm font-extrabold text-white leading-tight truncate">
            {en ? currentHome.enName : currentHome.ruName}
          </span>
          {prestigeTier && (
            <span
              className={`hidden sm:inline-flex items-center gap-1 text-[11px] font-bold shrink-0 ${prestigeTier.accentClass}`}
            >
              <span className="text-slate-600 select-none" aria-hidden="true">|</span>
              <PrestigeTierIcon tierId={prestigeTier.id} className="w-4 h-4 shrink-0" />
              <span>{en ? prestigeTier.enTitle : prestigeTier.ruTitle}</span>
            </span>
          )}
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
            className="w-full h-full object-cover object-center transition-opacity duration-500"
          />
        )}

        {/* Measured depth scrim so characters pop crisply over the warm backdrop */}
        <div
          className="absolute inset-0 pointer-events-none bg-gradient-to-t from-[#05070e]/78 via-transparent to-[#05070e]/35"
          aria-hidden="true"
        />

        {/* Live time-of-day atmospheric lighting layer (always visible) */}
        <div
          aria-hidden="true"
          className={`absolute inset-0 pointer-events-none transition-all duration-700 ${daylightDef.tint}`}
        />
        {/* Subtle market mood overlay blended on top */}
        {marketMoodTint && (
          <div
            aria-hidden="true"
            className={`absolute inset-0 pointer-events-none transition-opacity duration-700 ${marketMoodTint}`}
          />
        )}

        {/* Night sky subtle starlight or bull market floating golden motes */}
        {(daylightPhase === 'night' || marketMood === 'bull') && (
          <div aria-hidden="true" className="absolute inset-x-0 top-0 h-2/5 pointer-events-none overflow-hidden">
            <span
              className={`tour-pulse absolute top-[18%] left-[18%] w-1 h-1 rounded-full ${
                marketMood === 'bull' ? 'bg-amber-300/75 shadow-[0_0_8px_rgba(251,191,36,0.8)]' : 'bg-sky-100/60'
              }`}
            />
            <span
              className={`tour-pulse absolute top-[12%] left-[54%] w-1.5 h-1.5 rounded-full ${
                marketMood === 'bull' ? 'bg-emerald-300/75 shadow-[0_0_8px_rgba(52,211,153,0.8)]' : 'bg-white/55'
              }`}
              style={{ animationDelay: '0.45s' }}
            />
            <span
              className={`tour-pulse absolute top-[24%] left-[82%] w-1 h-1 rounded-full ${
                marketMood === 'bull' ? 'bg-amber-200/75 shadow-[0_0_8px_rgba(253,224,71,0.8)]' : 'bg-sky-200/60'
              }`}
              style={{ animationDelay: '0.9s' }}
            />
          </div>
        )}

        {/* Animated diagonal rain streaks in alley cardboard box or bear market storm */}
        {(isOnBox || marketMood === 'bear') && (
          <div
            aria-hidden="true"
            className={`rain-drift absolute -inset-8 pointer-events-none ${
              isOnBox ? 'opacity-28' : 'opacity-18'
            } bg-[linear-gradient(112deg,transparent_47%,rgba(147,197,253,0.42)_50%,transparent_53%)] bg-[length:26px_26px]`}
          />
        )}

        {/* Quiet top-left mood caption & time-of-day badge — far from Hero, Cat & Car */}
        <div className="absolute top-2 left-2.5 z-10 pointer-events-none flex items-center gap-1.5 max-w-[calc(100%-20px)] flex-wrap">
          <div className="px-2.5 py-1 rounded-lg bg-[#070a12]/72 border border-white/[0.06] sm:backdrop-blur-sm text-[11px] font-bold flex items-center gap-1.5 truncate">
            <span>{moodDef.emoji}</span>
            <span className={`${moodDef.textCls} truncate`}>{en ? moodDef.en : moodDef.ru}</span>
          </div>
          <div
            className={`px-2 py-1 rounded-lg bg-[#070a12]/70 border sm:backdrop-blur-sm text-[10.5px] font-bold flex items-center gap-1 shrink-0 ${daylightDef.badgeCls}`}
          >
            <span>{daylightDef.emoji}</span>
            <span>{en ? daylightDef.en : daylightDef.ru}</span>
          </div>
          {prestigeTier && (
            <div className="sm:hidden px-2 py-1 rounded-lg bg-[#070a12]/72 border border-amber-400/35 sm:backdrop-blur-sm text-[10.5px] font-extrabold text-amber-300 flex items-center gap-1 shrink-0">
              <PrestigeTierIcon tierId={prestigeTier.id} className="w-3.5 h-3.5 shrink-0" />
              <span>{en ? prestigeTier.enTitle : prestigeTier.ruTitle}</span>
            </div>
          )}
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
              <stop offset="0%" stopColor="#ffe5cc" />
              <stop offset="65%" stopColor="#f4c29a" />
              <stop offset="100%" stopColor="#de9f73" />
            </linearGradient>
            <linearGradient id="catFur" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#fdba74" />
              <stop offset="45%" stopColor="#f97316" />
              <stop offset="100%" stopColor="#c2410c" />
            </linearGradient>
            <linearGradient id="hairBrown" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#574130" />
              <stop offset="100%" stopColor="#291d14" />
            </linearGradient>
            <linearGradient id="hairDark" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#3f3f46" />
              <stop offset="100%" stopColor="#18181b" />
            </linearGradient>
            <linearGradient id="beanieGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#fb923c" />
              <stop offset="100%" stopColor="#ea580c" />
            </linearGradient>
            <linearGradient id="boxFront" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#d19a66" />
              <stop offset="100%" stopColor="#a46e3f" />
            </linearGradient>
            <linearGradient id="boxSide" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#9e6a3e" />
              <stop offset="100%" stopColor="#6f4624" />
            </linearGradient>
            <linearGradient id="boxTop" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#e2b384" />
              <stop offset="100%" stopColor="#c58f5c" />
            </linearGradient>
            <radialGradient id="thrivingGlow" cx="50%" cy="45%" r="50%">
              <stop offset="0%" stopColor="#fde047" stopOpacity="0.48" />
              <stop offset="100%" stopColor="#fde047" stopOpacity="0" />
            </radialGradient>
          </defs>

          {/* Companion Cat Satoshi (Left Ground Plane, living subtle idle) */}
          <g className="cat-breathe">
            <SatoshiCatGroup happy={homeIdx >= 1 || carIdx >= 1} x={108} y={330} />
          </g>

          {/* Main Cartoon Hero wearing equipped outfit (Center-Left Ground Plane, living subtle idle) */}
          <g className="hero-breathe">
            <HeroCharacterGroup
              clothingId={currentCloth.id}
              mood={mood}
              isOnBox={isOnBox}
              hasCoffeeProp={hasCoffeeProp}
              hasTerminalProp={hasTerminalProp}
              hasBlueLightGlasses={hasBlueLightGlasses}
              onClick={() => onOpenShopCategory('clothes')}
            />
          </g>

          {/* Parked Vehicle or Street Prop (Right Ground Plane) */}
          <VehicleGroup
            carId={currentCar.id}
            isOnBox={isOnBox}
            onClick={() => onOpenShopCategory('cars')}
          />
        </svg>
      </div>
    </div>
  );
};

export const HomeScene = React.memo(HomeSceneInner, (prev, next) => {
  if (prev.unseenStoryCount !== next.unseenStoryCount) return false;
  if (prev.marketMood !== next.marketMood) return false;
  const a = prev.state;
  const b = next.state;
  if (a === b) return true;
  if (
    a.lang !== b.lang ||
    a.housingId !== b.housingId ||
    a.carId !== b.carId ||
    a.clothingId !== b.clothingId
  ) {
    return false;
  }
  if (getHighestPrestigeTier(a)?.id !== getHighestPrestigeTier(b)?.id) return false;
  const aCoffee = Boolean(a.upgrades.upg_coffee_press || a.upgrades.upg_thermal_mug);
  const bCoffee = Boolean(b.upgrades.upg_coffee_press || b.upgrades.upg_thermal_mug);
  if (aCoffee !== bCoffee) return false;
  const aTerm = Boolean(a.upgrades.upg_alert_bot || a.upgrades.upg_quant_script || a.upgrades.upg_pro_desk);
  const bTerm = Boolean(b.upgrades.upg_alert_bot || b.upgrades.upg_quant_script || b.upgrades.upg_pro_desk);
  if (aTerm !== bTerm) return false;
  if (Boolean(a.upgrades.upg_blue_light) !== Boolean(b.upgrades.upg_blue_light)) return false;
  const am = getStatusModifiers(a);
  const bm = getStatusModifiers(b);
  return am.highStress === bm.highStress && am.lowFocus === bm.lowFocus;
});
