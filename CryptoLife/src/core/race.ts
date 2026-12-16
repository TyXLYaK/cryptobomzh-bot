// Pure deterministic engine for "Крипто Гран-При" (Motorsport-Manager-style 2–4 player racing).
// Shared between frontend UI, local Bun server, and mirrored into Supabase Edge Function.

export type RacePhase = 'waiting' | 'setup' | 'racing' | 'finished';
export type RaceMode = 'ranked' | 'practice';
export type RaceCarClassFilter = 'all' | 'D' | 'B' | 'S';
export type RaceTireCompound = 'soft' | 'medium' | 'hard' | 'wet';
export type RacePaceMode = 'conserve' | 'balanced' | 'push';
export type RacePerkId = 'fast_pit' | 'cold_rubber' | 'launch_control' | 'regen_pro';
export type RaceUpgradeId = 'aero' | 'cooling' | 'ers' | 'pitcrew';
export type RaceTrackId =
  | 'industrial'
  | 'avenue'
  | 'mountain'
  | 'port'
  | 'highway'
  | 'canyon'
  | 'monaco'
  | 'desert'
  | 'tokyo'
  | 'nordic';
export type RaceWeatherKind = 'dry' | 'cloudy' | 'rain';
export type RaceWeatherPreset = 'auto' | 'dry' | 'mixed' | 'wet';
export type RaceSafetyCarReason = 'debris' | 'storm' | null;

export interface RaceCarSpec {
  carId: string;
  carClass: 'D' | 'B' | 'S';
  ruName: string;
  enName: string;
  icon: string;
  topSpeed: number; // 78..104
  cornering: number; // 82..98
  tireSave: number; // 76..98
  wetGrip: number; // 80..98
  defense: number; // 78..96 — blocks slipstream & holds inside line
  ruTrait: string;
  enTrait: string;
}

export interface RaceTrackSpec {
  id: RaceTrackId;
  ruName: string;
  enName: string;
  ruDesc: string;
  enDesc: string;
  totalLaps: number;
  lapLengthM: number;
  straightWeight: number;
  cornerWeight: number;
  wearMul: number;
  baseRainChance: number;
  /** Normalized SVG polyline points (0..320 x 0..150) for circuit map & car dot interpolation */
  svgPoints: Array<[number, number]>;
}

export interface RaceUpgradeSpec {
  id: RaceUpgradeId;
  icon: string;
  ruName: string;
  enName: string;
  ruDesc: string;
  enDesc: string;
  maxLevel: number;
  prices: number[];
}

export type RaceUpgradesMap = Record<RaceUpgradeId, number>;

export interface RacePerkSpec {
  id: RacePerkId;
  icon: string;
  ruName: string;
  enName: string;
  ruDesc: string;
  enDesc: string;
}

export interface RaceWeatherWindow {
  fromLap: number;
  toLap: number;
  weather: RaceWeatherKind;
  rainChancePct: number;
}

export interface RaceRacerState {
  slot: number; // 0..3
  userId: number | null; // null for AI bot
  isBot: boolean;
  nick: string;
  avatar: string;
  carId: string;
  carClass: 'D' | 'B' | 'S';
  upgrades: RaceUpgradesMap;
  perk: RacePerkId;
  startTire: RaceTireCompound;
  ready: boolean;
  joinedAtMs: number;
  lastSeenMs: number;

  // Live telemetry
  position: number; // 1..4
  lap: number; // 0..totalLaps (0 = lap 1 in progress)
  lapDistanceM: number; // 0..lapLengthM
  totalDistanceM: number;
  lastSpeedMs: number;
  tireCompound: RaceTireCompound;
  tireWear: number; // 0..100 (100 = brand new)
  tireTemp: number; // 20..115 C (optimal 52..88)
  pace: RacePaceMode;
  ers: number; // 0..100
  ersBoostTicks: number; // >0 = currently deploying ERS attack boost
  ersDefendTicks: number; // >0 = currently holding defensive line against slipstream/ERS
  punctured: boolean; // true = tyre puncture (<15% wear), severe pace loss until pit
  inSlipstream?: boolean; // true = currently drafting a car ahead
  pitQueuedCompound: RaceTireCompound | null;
  pitRemainingTicks: number; // >0 = currently in pit box
  pitStopsCount: number;
  finished: boolean;
  finishTimeMs: number | null;
  gapToLeaderSec: number;
  bestLapTicks: number | null;
  bestLapMs: number | null;
  lapStartMs?: number;
  currentLapTicks: number;
  /** Bot internal strategy tag */
  botStyle?: 'aggressive' | 'balanced' | 'saver';
}

export interface RaceServerState {
  trackId: RaceTrackId;
  carClass: RaceCarClassFilter;
  mode: RaceMode;
  fillBots: boolean;
  entryFeeUsd: number;
  tick: number;
  lastTickAtMs: number;
  weather: RaceWeatherKind;
  weatherPreset?: RaceWeatherPreset;
  rainLevel: number; // 0..1
  forecast: RaceWeatherWindow[];
  racers: RaceRacerState[];
  feed: Array<{
    id: number;
    lap: number;
    ru: string;
    en: string;
  }>;
  fastestLapSlot?: number | null;
  fastestLapMs?: number | null;
  safetyCarTicks?: number;
  safetyCarReason?: RaceSafetyCarReason;
  safetyCarCount?: number;
  rewardsDistributed: boolean;
  rematchVotes: number[];
  rematchTrackId?: RaceTrackId;
  rematchWeatherPreset?: RaceWeatherPreset;
}

export interface RaceRoomSummary {
  id: number;
  code: string;
  title: string;
  hostUserId: number;
  hostNick: string;
  hostAvatar: string;
  trackId: RaceTrackId;
  carClass: RaceCarClassFilter;
  mode: RaceMode;
  weatherPreset?: RaceWeatherPreset;
  fillBots: boolean;
  entryFeeUsd: number;
  maxPlayers: number;
  humanCount: number;
  isPublic: boolean;
  hasPassword: boolean;
  status: RacePhase;
  isJoined: boolean;
}

export interface RaceRoomView {
  id: number;
  code: string;
  title: string;
  hostUserId: number;
  isPublic: boolean;
  hasPassword: boolean;
  status: RacePhase;
  mode: RaceMode;
  trackId: RaceTrackId;
  carClass: RaceCarClassFilter;
  fillBots: boolean;
  entryFeeUsd: number;
  maxPlayers: number;
  phaseEndsAt: string | null;
  secLeft: number;
  tick: number;
  tickMs?: number;
  lastTickAtMs?: number;
  serverNowMs?: number;
  weather: RaceWeatherKind;
  weatherPreset?: RaceWeatherPreset;
  rainLevel: number;
  forecast: RaceWeatherWindow[];
  racers: RaceRacerState[];
  feed: Array<{ id: number; lap: number; ru: string; en: string }>;
  fastestLapSlot?: number | null;
  fastestLapMs?: number | null;
  safetyCarTicks?: number;
  safetyCarReason?: RaceSafetyCarReason;
  rematchTrackId?: RaceTrackId;
  rematchWeatherPreset?: RaceWeatherPreset;
  me: {
    userId: number;
    slot: number;
    isHost: boolean;
    ready: boolean;
    carId: string;
    startTire: RaceTireCompound;
    perk: RacePerkId;
    pace: RacePaceMode;
    ers: number;
    ersBoostTicks: number;
    ersDefendTicks: number;
    punctured: boolean;
    bestLapMs: number | null;
    pitQueuedCompound: RaceTireCompound | null;
    pitRemainingTicks: number;
    rematchVoted: boolean;
  } | null;
  messages: Array<{
    id: number;
    userId: number | null;
    senderName: string;
    avatar: string;
    text: string;
    createdAt: string;
    isSelf: boolean;
    isSystem: boolean;
  }>;
}

export interface RaceLeaderboardEntry {
  rank: number;
  userId: number;
  displayName: string;
  avatar: string;
  syndicateTag: string;
  favoriteCarId: string;
  mmr: number;
  wins: number;
  podiums: number;
  games: number;
  winRatePct: number;
  rankTitleRu: string;
  rankTitleEn: string;
}

export interface RaceLapRecordEntry {
  rank: number;
  userId: number;
  displayName: string;
  avatar: string;
  syndicateTag: string;
  trackId: RaceTrackId;
  carId: string;
  carClass: 'D' | 'B' | 'S';
  bestLapMs: number;
  mode: RaceMode;
  updatedAt: string;
}

export const RACE_TICK_MS = 750;
export const RACE_SETUP_SEC = 22;
export const RACE_ENTRY_FEE_USD = 25;
export const RACE_DAILY_REWARD_CAP = 5;
export const RACE_PRIZES_USD = [75, 40, 15, 0] as const;
export const RACE_ERS_BOOST_COST = 25;
export const RACE_ERS_DEFEND_COST = 20;
export const RACE_FASTEST_LAP_MMR_BONUS = 5;
export const RACE_SAFETY_CAR_TICKS = 15; // ~11.25s yellow-flag period (~1.1 laps)
export const RACE_FINISH_GRACE_TICKS = 36; // ~27s max wait after 1st finisher
export const RACE_MAX_TICKS = 510;

// Matches CARS order in src/data/gameData.ts
export const RACE_CAR_ORDER = [
  'car_none',
  'car_moped',
  'car_beater',
  'car_sedan_old',
  'car_sedan',
  'car_crossover',
  'car_coupe',
  'car_hyper',
] as const;

export const RACE_TRACK_ORDER: readonly RaceTrackId[] = [
  'industrial',
  'avenue',
  'mountain',
  'port',
  'highway',
  'canyon',
  'monaco',
  'desert',
  'tokyo',
  'nordic',
] as const;

export const RACE_CAR_SPECS: Record<string, RaceCarSpec> = {
  car_none: {
    carId: 'car_none',
    carClass: 'D',
    ruName: 'Прокатный карт',
    enName: 'Rental Kart',
    icon: '🏎️',
    topSpeed: 81,
    cornering: 90,
    tireSave: 96,
    wetGrip: 86,
    defense: 82,
    ruTrait: 'Лёгкий и бережёт резину в поворотах',
    enTrait: 'Nimble chassis, ultra-gentle on tyres',
  },
  car_moped: {
    carId: 'car_moped',
    carClass: 'D',
    ruName: 'Старый мопед',
    enName: 'Rusty Moped',
    icon: '🛵',
    topSpeed: 83,
    cornering: 92,
    tireSave: 94,
    wetGrip: 83,
    defense: 84,
    ruTrait: 'Шустрый в узких связках, низкий расход',
    enTrait: 'Sharp cornering & low tyre wear',
  },
  car_beater: {
    carId: 'car_beater',
    carClass: 'D',
    ruName: 'Ржавый хэтчбек',
    enName: 'Beater Hatchback',
    icon: '🚙',
    topSpeed: 87,
    cornering: 86,
    tireSave: 92,
    wetGrip: 95,
    defense: 90,
    ruTrait: 'Король дождя, прочный корпус в обороне',
    enTrait: 'Wet-weather specialist & sturdy defense',
  },
  car_sedan_old: {
    carId: 'car_sedan_old',
    carClass: 'B',
    ruName: 'Праворульный японец',
    enName: 'Old Import Sedan',
    icon: '🚘',
    topSpeed: 91,
    cornering: 95,
    tireSave: 88,
    wetGrip: 87,
    defense: 88,
    ruTrait: 'Держак в поворотах и быстрый слипстрим',
    enTrait: 'Precision cornering & strong slipstream',
  },
  car_sedan: {
    carId: 'car_sedan',
    carClass: 'B',
    ruName: 'Надёжный седан',
    enName: 'Daily Sedan',
    icon: '🚗',
    topSpeed: 93,
    cornering: 89,
    tireSave: 90,
    wetGrip: 90,
    defense: 92,
    ruTrait: 'Сбалансированный болид с уверенной защитой',
    enTrait: 'Balanced pace & reliable defensive blocking',
  },
  car_crossover: {
    carId: 'car_crossover',
    carClass: 'B',
    ruName: 'Городской кроссовер',
    enName: 'City Crossover',
    icon: '🛻',
    topSpeed: 95,
    cornering: 86,
    tireSave: 87,
    wetGrip: 97,
    defense: 96,
    ruTrait: 'Широкий танк в обороне и король луж',
    enTrait: 'Dominant wet grip & wide defensive silhouette',
  },
  car_coupe: {
    carId: 'car_coupe',
    carClass: 'S',
    ruName: 'Заряженное купе',
    enName: 'Sport Coupe',
    icon: '🏎️',
    topSpeed: 98,
    cornering: 93,
    tireSave: 82,
    wetGrip: 84,
    defense: 83,
    ruTrait: 'Взрывные обгоны на прямых, греет софт',
    enTrait: 'Fierce straight speed, hotter soft tyres',
  },
  car_hyper: {
    carId: 'car_hyper',
    carClass: 'S',
    ruName: 'Суперкар «Apex»',
    enName: 'Apex Supercar',
    icon: '🏁',
    topSpeed: 102,
    cornering: 96,
    tireSave: 79,
    wetGrip: 82,
    defense: 80,
    ruTrait: 'Максималка топ, но уязвим в слипстриме',
    enTrait: 'Highest raw pace, demanding tyre strategy',
  },
};

export const RACE_TRACKS: Record<RaceTrackId, RaceTrackSpec> = {
  industrial: {
    id: 'industrial',
    ruName: 'Кольцо Промзоны',
    enName: 'Industrial Ring',
    ruDesc: 'Скоростные прямые, низкий износ шин. Решают ERS и Soft.',
    enDesc: 'Fast straights, low tyre wear. Softs & ERS dominate.',
    totalLaps: 15,
    lapLengthM: 1000,
    straightWeight: 0.65,
    cornerWeight: 0.35,
    wearMul: 0.85,
    baseRainChance: 20,
    svgPoints: [
      [58, 32],
      [252, 32],
      [288, 52],
      [292, 96],
      [258, 122],
      [176, 122],
      [148, 96],
      [96, 122],
      [42, 114],
      [28, 72],
      [38, 42],
    ],
  },
  avenue: {
    id: 'avenue',
    ruName: 'Ночной Проспект',
    enName: 'Neon Avenue',
    ruDesc: 'Баланс прямых и шпилек. Выгоден undercut в боксах.',
    enDesc: 'Balanced straights & hairpins. Pit undercut shines here.',
    totalLaps: 16,
    lapLengthM: 1000,
    straightWeight: 0.5,
    cornerWeight: 0.5,
    wearMul: 1.0,
    baseRainChance: 35,
    svgPoints: [
      [46, 30],
      [196, 26],
      [278, 40],
      [292, 74],
      [246, 98],
      [182, 86],
      [164, 122],
      [78, 126],
      [34, 102],
      [28, 56],
    ],
  },
  mountain: {
    id: 'mountain',
    ruName: 'Горный Серпантин',
    enName: 'Alpine Switchback',
    ruDesc: 'Жёсткий износ резины и частый дождь. Побеждает стратегия.',
    enDesc: 'High tyre wear & sudden rain. Strategy beats raw speed.',
    totalLaps: 17,
    lapLengthM: 1000,
    straightWeight: 0.32,
    cornerWeight: 0.68,
    wearMul: 1.25,
    baseRainChance: 60,
    svgPoints: [
      [54, 28],
      [142, 26],
      [184, 58],
      [246, 34],
      [292, 56],
      [276, 108],
      [212, 124],
      [152, 96],
      [112, 124],
      [44, 112],
      [28, 66],
    ],
  },
  port: {
    id: 'port',
    ruName: 'Дождевой Порт',
    enName: 'Rainy Harbor',
    ruDesc: 'Постоянные шквалы и мокрый асфальт. Решают Wet-шины и зацеп.',
    enDesc: 'Frequent harbor rainstorms & slick tarmac. Wet grip shines.',
    totalLaps: 14,
    lapLengthM: 1050,
    straightWeight: 0.42,
    cornerWeight: 0.58,
    wearMul: 0.9,
    baseRainChance: 80,
    svgPoints: [
      [44, 34],
      [148, 28],
      [218, 42],
      [284, 34],
      [292, 82],
      [244, 122],
      [178, 108],
      [134, 124],
      [62, 118],
      [28, 82],
    ],
  },
  highway: {
    id: 'highway',
    ruName: 'Неоновый Автобан',
    enName: 'Neon Speedway',
    ruDesc: 'Длинные скоростные прямые — жесткие дуэли слипстрима и обороны.',
    enDesc: 'Long high-speed straights — intense slipstream & defense duels.',
    totalLaps: 18,
    lapLengthM: 1100,
    straightWeight: 0.8,
    cornerWeight: 0.2,
    wearMul: 1.12,
    baseRainChance: 10,
    svgPoints: [
      [52, 30],
      [268, 30],
      [294, 54],
      [294, 96],
      [268, 120],
      [52, 120],
      [26, 96],
      [26, 54],
    ],
  },
  canyon: {
    id: 'canyon',
    ruName: 'Каньон Эндуранс',
    enName: 'Red Canyon Endurance',
    ruDesc: 'Длинная гонка на выносливость с абразивным асфальтом и риском прокола.',
    enDesc: 'Long endurance circuit with abrasive tarmac & puncture risk.',
    totalLaps: 20,
    lapLengthM: 1050,
    straightWeight: 0.44,
    cornerWeight: 0.56,
    wearMul: 1.32,
    baseRainChance: 15,
    svgPoints: [
      [48, 30],
      [164, 26],
      [228, 56],
      [286, 40],
      [292, 88],
      [248, 124],
      [186, 94],
      [138, 124],
      [66, 118],
      [30, 86],
      [58, 62],
      [32, 42],
    ],
  },
  monaco: {
    id: 'monaco',
    ruName: 'Лазурный Квартал',
    enName: 'Azure Harbor Street',
    ruDesc: 'Узкие городские шпильки набережной. Управляемость, оборона и ранний пит-стоп решают всё.',
    enDesc: 'Tight harbor street hairpins. Cornering, defense & pit undercut rule.',
    totalLaps: 16,
    lapLengthM: 950,
    straightWeight: 0.24,
    cornerWeight: 0.76,
    wearMul: 0.95,
    baseRainChance: 30,
    svgPoints: [
      [36, 40],
      [126, 26],
      [182, 46],
      [256, 28],
      [292, 56],
      [274, 96],
      [224, 84],
      [204, 124],
      [134, 118],
      [110, 88],
      [62, 122],
      [28, 92],
    ],
  },
  desert: {
    id: 'desert',
    ruName: 'Дюны Заката',
    enName: 'Sunset Dunes',
    ruDesc: 'Раскалённый пустынный автодром с высоким износом. Звёздный час Харда и охлаждения.',
    enDesc: 'Scorching high-wear desert sweepers. Hard tyres & cooling shine here.',
    totalLaps: 17,
    lapLengthM: 1080,
    straightWeight: 0.62,
    cornerWeight: 0.38,
    wearMul: 1.28,
    baseRainChance: 5,
    svgPoints: [
      [44, 34],
      [226, 26],
      [288, 46],
      [282, 92],
      [218, 124],
      [162, 102],
      [112, 126],
      [46, 110],
      [26, 72],
    ],
  },
  tokyo: {
    id: 'tokyo',
    ruName: 'Токио Экспресс',
    enName: 'Tokyo Expressway',
    ruDesc: 'Ночная магистраль с быстрыми шиканами и переменчивой погодой 50/50.',
    enDesc: 'Night expressway with fast chicanes & unpredictable 50/50 showers.',
    totalLaps: 16,
    lapLengthM: 1020,
    straightWeight: 0.58,
    cornerWeight: 0.42,
    wearMul: 1.02,
    baseRainChance: 50,
    svgPoints: [
      [40, 28],
      [188, 28],
      [218, 52],
      [284, 44],
      [294, 86],
      [256, 120],
      [136, 120],
      [108, 92],
      [54, 116],
      [26, 82],
    ],
  },
  nordic: {
    id: 'nordic',
    ruName: 'Северный Лес',
    enName: 'Nordic Forest Ring',
    ruDesc: 'Длинное лесное кольцо с частыми ливнями и связками на выносливость.',
    enDesc: 'Long sweeping forest circuit with frequent rain & endurance pace.',
    totalLaps: 19,
    lapLengthM: 1060,
    straightWeight: 0.48,
    cornerWeight: 0.52,
    wearMul: 1.18,
    baseRainChance: 70,
    svgPoints: [
      [56, 26],
      [164, 24],
      [234, 44],
      [290, 36],
      [294, 78],
      [252, 118],
      [182, 126],
      [140, 96],
      [88, 124],
      [34, 104],
      [26, 56],
    ],
  },
};

export const RACE_UPGRADES: RaceUpgradeSpec[] = [
  {
    id: 'aero',
    icon: '🪽',
    ruName: 'Аэродинамика',
    enName: 'Aero Package',
    ruDesc: '+1.1% к темпу на круге за уровень',
    enDesc: '+1.1% lap pace per level',
    maxLevel: 5,
    prices: [120, 280, 580, 1100, 2000],
  },
  {
    id: 'cooling',
    icon: '❄️',
    ruName: 'Охлаждение шин',
    enName: 'Brake & Tyre Cooling',
    ruDesc: '-4.5% к износу и перегреву резины за уровень',
    enDesc: '-4.5% tyre wear & overheat per level',
    maxLevel: 5,
    prices: [110, 260, 540, 1050, 1900],
  },
  {
    id: 'ers',
    icon: '⚡',
    ruName: 'Гибрид ERS',
    enName: 'ERS Battery Pack',
    ruDesc: '+6% к заряду и отдаче буста за уровень',
    enDesc: '+6% ERS recharge & boost output per level',
    maxLevel: 5,
    prices: [130, 300, 620, 1180, 2100],
  },
  {
    id: 'pitcrew',
    icon: '🔧',
    ruName: 'Пит-бригада',
    enName: 'Pit Crew Drills',
    ruDesc: '-0.3 сек времени пит-стопа за уровень',
    enDesc: '-0.3s pit stop duration per level',
    maxLevel: 5,
    prices: [100, 240, 500, 950, 1750],
  },
];

export const RACE_PERKS: Record<RacePerkId, RacePerkSpec> = {
  fast_pit: {
    id: 'fast_pit',
    icon: '🔧',
    ruName: 'Быстрый домкрат',
    enName: 'Quick Jack',
    ruDesc: '-1.2 сек на каждом пит-стопе',
    enDesc: '-1.2s on every pit stop',
  },
  cold_rubber: {
    id: 'cold_rubber',
    icon: '🧊',
    ruName: 'Термо-контроль',
    enName: 'Thermal Control',
    ruDesc: '-20% износа и перегрева шин',
    enDesc: '-20% tyre wear & overheating',
  },
  launch_control: {
    id: 'launch_control',
    icon: '🚀',
    ruName: 'Лаунч-контроль',
    enName: 'Launch Control',
    ruDesc: '+10% темпа на 1-м круге и 55% заряда со старта',
    enDesc: '+10% Lap 1 pace & 55% starting ERS',
  },
  regen_pro: {
    id: 'regen_pro',
    icon: '🔋',
    ruName: 'Турбо-реген',
    enName: 'Turbo Regen',
    ruDesc: '+30% скорости зарядки ERS',
    enDesc: '+30% faster ERS recharge',
  },
};

export function emptyRaceUpgrades(): RaceUpgradesMap {
  return { aero: 0, cooling: 0, ers: 0, pitcrew: 0 };
}

export function normalizeRaceUpgrades(raw: unknown): RaceUpgradesMap {
  const out = emptyRaceUpgrades();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  const obj = raw as Record<string, unknown>;
  for (const spec of RACE_UPGRADES) {
    const val = Math.trunc(Number(obj[spec.id]) || 0);
    out[spec.id] = Math.max(0, Math.min(spec.maxLevel, val));
  }
  return out;
}

export function getUnlockedRaceCarIds(highestOwnedCarId: string | undefined | null): string[] {
  const idx = RACE_CAR_ORDER.indexOf((highestOwnedCarId || 'car_none') as (typeof RACE_CAR_ORDER)[number]);
  const maxIdx = idx >= 0 ? idx : 0;
  return RACE_CAR_ORDER.slice(0, maxIdx + 1);
}

export function isCarAllowedInClass(carId: string, carClass: RaceCarClassFilter): boolean {
  const spec = RACE_CAR_SPECS[carId];
  if (!spec) return false;
  if (carClass === 'all') return true;
  return spec.carClass === carClass;
}

export function pickAllowedCarForPlayer(
  requestedCarId: unknown,
  highestOwnedCarId: string | undefined | null,
  carClass: RaceCarClassFilter
): string {
  const unlocked = getUnlockedRaceCarIds(highestOwnedCarId);
  const req = typeof requestedCarId === 'string' ? requestedCarId : '';
  if (req && unlocked.includes(req) && isCarAllowedInClass(req, carClass)) {
    return req;
  }
  // Try highest unlocked allowed in class
  for (let i = unlocked.length - 1; i >= 0; i--) {
    if (isCarAllowedInClass(unlocked[i], carClass)) {
      return unlocked[i];
    }
  }
  // Fallback: if player doesn't own a B/S car yet, allow spec-rental of the lowest car in that class
  if (carClass === 'B') return 'car_sedan_old';
  if (carClass === 'S') return 'car_coupe';
  return unlocked[unlocked.length - 1] || 'car_none';
}

export function sanitizeRaceRoomCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
}

export function generateRaceRoomCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const buf = new Uint8Array(6);
  crypto.getRandomValues(buf);
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += alphabet[buf[i] % alphabet.length];
  }
  return out;
}

export function sanitizeRaceTitle(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 36);
}

export function sanitizeRaceChatText(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 220);
}

export function normalizeRaceTrackId(raw: unknown): RaceTrackId {
  if (
    raw === 'industrial' ||
    raw === 'avenue' ||
    raw === 'mountain' ||
    raw === 'port' ||
    raw === 'highway' ||
    raw === 'canyon' ||
    raw === 'monaco' ||
    raw === 'desert' ||
    raw === 'tokyo' ||
    raw === 'nordic'
  ) {
    return raw;
  }
  return 'avenue';
}

export function normalizeRaceWeatherPreset(raw: unknown): RaceWeatherPreset {
  if (raw === 'dry' || raw === 'mixed' || raw === 'wet' || raw === 'auto') return raw;
  return 'auto';
}

export function normalizeRaceCarClass(raw: unknown): RaceCarClassFilter {
  if (raw === 'D' || raw === 'B' || raw === 'S' || raw === 'all') return raw;
  return 'all';
}

export function normalizeRaceMode(raw: unknown): RaceMode {
  return raw === 'practice' ? 'practice' : 'ranked';
}

export function normalizeTireCompound(raw: unknown): RaceTireCompound {
  if (raw === 'soft' || raw === 'medium' || raw === 'hard' || raw === 'wet') return raw;
  return 'medium';
}

export function normalizePaceMode(raw: unknown): RacePaceMode {
  if (raw === 'conserve' || raw === 'balanced' || raw === 'push') return raw;
  return 'balanced';
}

export function normalizeRacePerk(raw: unknown): RacePerkId {
  if (raw === 'fast_pit' || raw === 'cold_rubber' || raw === 'launch_control' || raw === 'regen_pro') {
    return raw;
  }
  return 'fast_pit';
}

export function getRaceRankTitle(mmr: number): { ru: string; en: string; icon: string } {
  if (mmr >= 1650) return { ru: 'Легенда Гран-При', en: 'Grand Prix Legend', icon: '👑' };
  if (mmr >= 1400) return { ru: 'Мастер Пит-Уолла', en: 'Pit-Wall Strategist', icon: '🏆' };
  if (mmr >= 1200) return { ru: 'Стрит-Профи', en: 'Street Pro', icon: '🏎️' };
  if (mmr >= 1050) return { ru: 'Уличный пилот', en: 'Street Racer', icon: '🏁' };
  return { ru: 'Картингист', en: 'Kart Rookie', icon: '🛞' };
}

export function formatLapTimeMs(ms: number | null | undefined): string {
  if (typeof ms !== 'number' || !Number.isFinite(ms) || ms <= 0) return '—';
  const totalSec = ms / 1000;
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec - mins * 60;
  if (mins > 0) {
    return `${mins}:${secs.toFixed(2).padStart(5, '0')}`;
  }
  return `${secs.toFixed(2)}s`;
}

export function buildTrackForecast(
  trackId: RaceTrackId,
  seed: number,
  weatherPreset: RaceWeatherPreset = 'auto'
): RaceWeatherWindow[] {
  const track = RACE_TRACKS[trackId] || RACE_TRACKS.avenue;
  const preset = normalizeRaceWeatherPreset(weatherPreset);
  const w1End = Math.max(4, Math.floor(track.totalLaps / 3));
  const w2End = Math.max(w1End + 3, Math.floor((track.totalLaps * 2) / 3));

  if (preset === 'dry') {
    return [
      { fromLap: 1, toLap: w1End, weather: 'dry', rainChancePct: 5 },
      { fromLap: w1End + 1, toLap: w2End, weather: 'dry', rainChancePct: 5 },
      { fromLap: w2End + 1, toLap: track.totalLaps, weather: 'dry', rainChancePct: 5 },
    ];
  }

  if (preset === 'wet') {
    return [
      { fromLap: 1, toLap: w1End, weather: 'rain', rainChancePct: 88 },
      { fromLap: w1End + 1, toLap: w2End, weather: 'rain', rainChancePct: 92 },
      { fromLap: w2End + 1, toLap: track.totalLaps, weather: 'rain', rainChancePct: 90 },
    ];
  }

  const h = (n: number) => Math.abs((Math.imul(seed + n * 2654435761, 1597334677) >>> 0) % 100);
  const w1 = h(1);
  const w2 = h(2);
  const w3 = h(3);

  if (preset === 'mixed') {
    // Guaranteed dynamic weather transition: dry/cloudy opening -> mid or late rainstorm
    const rainInMid = w2 % 2 === 0;
    const startW: RaceWeatherKind = w1 < 45 ? 'cloudy' : 'dry';
    const midW: RaceWeatherKind = rainInMid ? 'rain' : 'cloudy';
    const lateW: RaceWeatherKind = rainInMid ? (w3 < 55 ? 'dry' : 'cloudy') : 'rain';
    return [
      { fromLap: 1, toLap: w1End, weather: startW, rainChancePct: startW === 'cloudy' ? 32 : 18 },
      { fromLap: w1End + 1, toLap: w2End, weather: midW, rainChancePct: midW === 'rain' ? 82 : 42 },
      {
        fromLap: w2End + 1,
        toLap: track.totalLaps,
        weather: lateW,
        rainChancePct: lateW === 'rain' ? 86 : lateW === 'cloudy' ? 36 : 16,
      },
    ];
  }

  const midRainChance = Math.min(92, Math.max(8, Math.round(track.baseRainChance + (w2 % 35) - 12)));
  const lateRainChance = Math.min(90, Math.max(8, Math.round(track.baseRainChance + (w3 % 30) - 10)));

  const startWeather: RaceWeatherKind =
    track.baseRainChance >= 72
      ? w1 < 50
        ? 'rain'
        : 'cloudy'
      : w1 < Math.round(track.baseRainChance * 0.4)
        ? 'cloudy'
        : 'dry';
  const midWeather: RaceWeatherKind = midRainChance >= 52 ? 'rain' : midRainChance >= 32 ? 'cloudy' : 'dry';
  const lateWeather: RaceWeatherKind = lateRainChance >= 56 ? 'rain' : lateRainChance >= 35 ? 'cloudy' : 'dry';

  return [
    {
      fromLap: 1,
      toLap: w1End,
      weather: startWeather,
      rainChancePct: startWeather === 'rain' ? Math.max(60, track.baseRainChance - 10) : startWeather === 'cloudy' ? 28 : 10,
    },
    { fromLap: w1End + 1, toLap: w2End, weather: midWeather, rainChancePct: midRainChance },
    { fromLap: w2End + 1, toLap: track.totalLaps, weather: lateWeather, rainChancePct: lateRainChance },
  ];
}

export function createInitialRaceState(opts: {
  trackId: RaceTrackId;
  carClass: RaceCarClassFilter;
  mode: RaceMode;
  weatherPreset?: RaceWeatherPreset;
  fillBots: boolean;
  hostUserId: number;
  hostNick: string;
  hostAvatar: string;
  hostHighestCarId: string;
  hostUpgrades: RaceUpgradesMap;
}): RaceServerState {
  const trackId = normalizeRaceTrackId(opts.trackId);
  const carClass = normalizeRaceCarClass(opts.carClass);
  const mode = normalizeRaceMode(opts.mode);
  const weatherPreset = normalizeRaceWeatherPreset(opts.weatherPreset);
  const carId = pickAllowedCarForPlayer(opts.hostHighestCarId, opts.hostHighestCarId, carClass);
  const seed = Math.floor(Math.random() * 1_000_000) + Date.now();
  const forecast = buildTrackForecast(trackId, seed, weatherPreset);
  const startWeather = forecast[0]?.weather || 'dry';

  const now = Date.now();
  return {
    trackId,
    carClass,
    mode,
    weatherPreset,
    fillBots: Boolean(opts.fillBots),
    entryFeeUsd: mode === 'ranked' ? RACE_ENTRY_FEE_USD : 0,
    tick: 0,
    lastTickAtMs: now,
    weather: startWeather,
    rainLevel: weatherPreset === 'wet' ? 0.65 : startWeather === 'rain' ? 0.55 : startWeather === 'cloudy' ? 0.16 : 0,
    forecast,
    racers: [
      {
        slot: 0,
        userId: opts.hostUserId,
        isBot: false,
        nick: opts.hostNick,
        avatar: opts.hostAvatar,
        carId,
        carClass: RACE_CAR_SPECS[carId]?.carClass || 'D',
        upgrades: normalizeRaceUpgrades(opts.hostUpgrades),
        perk: 'fast_pit',
        startTire: startWeather === 'rain' ? 'wet' : 'medium',
        ready: false,
        joinedAtMs: now,
        lastSeenMs: now,
        position: 1,
        lap: 0,
        lapDistanceM: 0,
        totalDistanceM: 0,
        lastSpeedMs: 0,
        tireCompound: startWeather === 'rain' ? 'wet' : 'medium',
        tireWear: 100,
        tireTemp: 62,
        pace: 'balanced',
        ers: 30,
        ersBoostTicks: 0,
        ersDefendTicks: 0,
        punctured: false,
        inSlipstream: false,
        pitQueuedCompound: null,
        pitRemainingTicks: 0,
        pitStopsCount: 0,
        finished: false,
        finishTimeMs: null,
        gapToLeaderSec: 0,
        bestLapTicks: null,
        bestLapMs: null,
        lapStartMs: 0,
        currentLapTicks: 0,
      },
    ],
    feed: [],
    fastestLapSlot: null,
    fastestLapMs: null,
    safetyCarTicks: 0,
    safetyCarReason: null,
    safetyCarCount: 0,
    rewardsDistributed: false,
    rematchVotes: [],
  };
}

const BOT_PROFILES = [
  { nick: 'Витя Турбо', avatar: '🦊', style: 'aggressive' as const, perk: 'launch_control' as RacePerkId },
  { nick: 'Анна Апекс', avatar: '🐱', style: 'balanced' as const, perk: 'fast_pit' as RacePerkId },
  { nick: 'Серега Дрифт', avatar: '🐺', style: 'saver' as const, perk: 'cold_rubber' as RacePerkId },
];

export function populateBotsAndStartRace(state: RaceServerState, nowMs = Date.now()): RaceServerState {
  const next: RaceServerState = JSON.parse(JSON.stringify(state));
  const usedSlots = new Set(next.racers.map((r) => r.slot));
  const carsInClass = RACE_CAR_ORDER.filter((id) => isCarAllowedInClass(id, next.carClass));
  const wantFill = next.fillBots || next.racers.length < 2;

  if (wantFill) {
    let botIdx = 0;
    for (let slot = 0; slot < 4; slot++) {
      if (usedSlots.has(slot)) continue;
      const bp = BOT_PROFILES[botIdx % BOT_PROFILES.length];
      botIdx++;
      const botCar =
        carsInClass[(slot + next.tick) % carsInClass.length] ||
        (next.carClass === 'B' ? 'car_sedan' : next.carClass === 'S' ? 'car_coupe' : 'car_beater');
      const startCompound: RaceTireCompound =
        next.weather === 'rain'
          ? 'wet'
          : bp.style === 'aggressive'
            ? 'soft'
            : bp.style === 'saver'
              ? 'hard'
              : 'medium';

      next.racers.push({
        slot,
        userId: null,
        isBot: true,
        nick: `${bp.nick}`,
        avatar: bp.avatar,
        carId: botCar,
        carClass: RACE_CAR_SPECS[botCar]?.carClass || 'D',
        upgrades: { aero: 1, cooling: 1, ers: 1, pitcrew: 1 },
        perk: bp.perk,
        startTire: startCompound,
        ready: true,
        joinedAtMs: nowMs,
        lastSeenMs: nowMs,
        position: slot + 1,
        lap: 0,
        lapDistanceM: 0,
        totalDistanceM: 0,
        lastSpeedMs: 0,
        tireCompound: startCompound,
        tireWear: 100,
        tireTemp: 62,
        pace: bp.style === 'aggressive' ? 'push' : 'balanced',
        ers: bp.perk === 'launch_control' ? 55 : 30,
        ersBoostTicks: 0,
        ersDefendTicks: 0,
        punctured: false,
        inSlipstream: false,
        pitQueuedCompound: null,
        pitRemainingTicks: 0,
        pitStopsCount: 0,
        finished: false,
        finishTimeMs: null,
        gapToLeaderSec: 0,
        bestLapTicks: null,
        bestLapMs: null,
        lapStartMs: 0,
        currentLapTicks: 0,
        botStyle: bp.style,
      });
    }
  }

  // Sort by slot & initialize starting grid spacing (0m, -6m, -12m, -18m)
  next.racers.sort((a, b) => a.slot - b.slot);
  next.racers.forEach((r, idx) => {
    r.position = idx + 1;
    r.lap = 0;
    r.lapDistanceM = Math.max(0, 18 - idx * 6);
    r.totalDistanceM = r.lapDistanceM;
    r.tireCompound = r.startTire;
    r.tireWear = 100;
    r.tireTemp = 62;
    r.pace = r.isBot && r.botStyle === 'aggressive' ? 'push' : 'balanced';
    r.ers = r.perk === 'launch_control' ? 55 : 30;
    r.ersBoostTicks = 0;
    r.ersDefendTicks = 0;
    r.punctured = false;
    r.inSlipstream = false;
    r.pitQueuedCompound = null;
    r.pitRemainingTicks = 0;
    r.pitStopsCount = 0;
    r.finished = false;
    r.finishTimeMs = null;
    r.gapToLeaderSec = idx * 0.15;
    r.bestLapTicks = null;
    r.bestLapMs = null;
    r.lapStartMs = 0;
    r.currentLapTicks = 0;
  });

  next.tick = 0;
  next.lastTickAtMs = nowMs;
  next.fastestLapSlot = null;
  next.fastestLapMs = null;
  next.safetyCarTicks = 0;
  next.safetyCarReason = null;
  next.safetyCarCount = 0;
  next.feed = [
    {
      id: 1,
      lap: 1,
      ru: '🚦 Огни погасли! Гонка началась!',
      en: '🚦 Lights out and away we go!',
    },
  ];
  return next;
}

function appendFeed(state: RaceServerState, lap: number, ru: string, en: string): void {
  const nextId = (state.feed[0]?.id || 0) + 1;
  state.feed = [{ id: nextId, lap, ru, en }, ...state.feed].slice(0, 20);
}

function computePitTicks(racer: RaceRacerState): number {
  const crewLevel = Math.max(0, Math.min(5, racer.upgrades?.pitcrew || 0));
  const baseSec = 4.5 - crewLevel * 0.3 - (racer.perk === 'fast_pit' ? 1.2 : 0);
  return Math.max(1, Math.round(Math.max(1.5, baseSec) / (RACE_TICK_MS / 1000)));
}

function computeDefenseStrength(car: RaceCarSpec, carClass: RaceCarClassFilter): number {
  const raw = typeof car.defense === 'number' ? car.defense : 88;
  const eff = carClass === 'all' ? 88 + (raw - 88) * 0.6 : raw;
  return Math.max(0.25, Math.min(0.95, (eff - 72) / 28));
}

function runBotDecision(
  racer: RaceRacerState,
  state: RaceServerState,
  track: RaceTrackSpec,
  sortedPrev: RaceRacerState[]
): void {
  if (!racer.isBot || racer.finished || racer.pitRemainingTicks > 0) return;

  const lapsLeft = track.totalLaps - racer.lap;
  const isRaining = state.rainLevel >= 0.38;
  const scActive = (state.safetyCarTicks || 0) > 0;

  // Immediate puncture, Safety Car "cheap pit" opportunity, or weather/wear pit call
  if (!racer.pitQueuedCompound) {
    if (racer.punctured && lapsLeft >= 1) {
      racer.pitQueuedCompound = isRaining ? 'wet' : lapsLeft <= 6 ? 'soft' : 'medium';
    } else if (scActive && (state.safetyCarTicks || 0) >= 4 && lapsLeft >= 3 && (racer.tireWear <= 56 || (isRaining && racer.tireCompound !== 'wet') || (!isRaining && racer.tireCompound === 'wet'))) {
      racer.pitQueuedCompound = isRaining ? 'wet' : lapsLeft <= 6 ? 'soft' : 'medium';
    } else if (isRaining && racer.tireCompound !== 'wet' && lapsLeft >= 2) {
      racer.pitQueuedCompound = 'wet';
    } else if (!isRaining && racer.tireCompound === 'wet' && lapsLeft >= 2) {
      racer.pitQueuedCompound = lapsLeft <= 5 ? 'soft' : 'medium';
    } else if (racer.tireWear <= 24 && lapsLeft >= 2) {
      racer.pitQueuedCompound = lapsLeft <= 6 ? 'soft' : 'medium';
    }
  }

  // Pace management (avoid punctures < 16% unless on last lap)
  if (scActive || racer.tireTemp >= 90 || (racer.tireWear < 16 && lapsLeft > 1) || (racer.tireWear < 34 && lapsLeft <= 2)) {
    racer.pace = 'conserve';
  } else if (
    !racer.punctured &&
    racer.tireTemp <= 76 &&
    racer.tireWear >= 38 &&
    (racer.botStyle === 'aggressive' || racer.position > 1)
  ) {
    racer.pace = 'push';
  } else {
    racer.pace = 'balanced';
  }

  // Smart ERS Attack vs Defense decision (disabled under Safety Car)
  const activeBoost = (racer.ersBoostTicks || 0) > 0;
  const activeDefend = (racer.ersDefendTicks || 0) > 0;
  if (!scActive && !activeBoost && !activeDefend && !racer.pitQueuedCompound && !racer.punctured) {
    const myRankIdx = sortedPrev.findIndex((x) => x.slot === racer.slot);
    const carBehind = myRankIdx >= 0 && myRankIdx + 1 < sortedPrev.length ? sortedPrev[myRankIdx + 1] : null;
    const gapBehindM = carBehind ? racer.totalDistanceM - carBehind.totalDistanceM : 999;

    const shouldDefend =
      carBehind &&
      !carBehind.finished &&
      gapBehindM >= 4 &&
      gapBehindM <= 34 &&
      racer.ers >= RACE_ERS_DEFEND_COST + 12 &&
      ((carBehind.ersBoostTicks || 0) > 0 || (state.tick + racer.slot) % 5 === 0);

    if (shouldDefend) {
      racer.ers = Number(Math.max(0, racer.ers - RACE_ERS_DEFEND_COST).toFixed(1));
      racer.ersDefendTicks = Math.max(3, Math.round(4.5 / (RACE_TICK_MS / 1000)));
    } else if (racer.ers >= 45 && (racer.position > 1 || lapsLeft <= 2)) {
      racer.ers = Number(Math.max(0, racer.ers - RACE_ERS_BOOST_COST).toFixed(1));
      racer.ersBoostTicks = Math.max(3, Math.round(4.5 / (RACE_TICK_MS / 1000)));
    }
  }
}

export function stepRaceOneTick(state: RaceServerState, tickAtMs: number): { state: RaceServerState; raceEnded: boolean } {
  const next: RaceServerState = JSON.parse(JSON.stringify(state));
  const track = RACE_TRACKS[next.trackId] || RACE_TRACKS.avenue;
  next.tick += 1;
  next.lastTickAtMs = tickAtMs;

  const leaderLap = Math.min(
    track.totalLaps,
    Math.max(1, ...next.racers.map((r) => r.lap + 1))
  );

  // Weather evolution based on current forecast window
  const dtSec = RACE_TICK_MS / 1000;
  const tickScale = RACE_TICK_MS / 1500;
  const window = next.forecast.find((w) => leaderLap >= w.fromLap && leaderLap <= w.toLap) || next.forecast[next.forecast.length - 1];
  const prevWeather = next.weather;
  if (window) {
    if (window.weather === 'rain') {
      next.rainLevel = Math.min(0.85, Number((next.rainLevel + 0.08 * tickScale).toFixed(3)));
    } else if (window.weather === 'cloudy') {
      const target = 0.2;
      next.rainLevel = Number((next.rainLevel + (target - next.rainLevel) * 0.25 * tickScale).toFixed(3));
    } else {
      next.rainLevel = Math.max(0, Number((next.rainLevel - 0.07 * tickScale).toFixed(3)));
    }
    next.weather = next.rainLevel >= 0.38 ? 'rain' : next.rainLevel >= 0.14 ? 'cloudy' : 'dry';
  }
  if (prevWeather !== 'rain' && next.weather === 'rain') {
    appendFeed(next, leaderLap, '🌧️ Пошёл дождь! Слики теряют сцепление!', '🌧️ Rain has arrived! Slicks are losing grip!');
  } else if (prevWeather === 'rain' && next.weather !== 'rain') {
    appendFeed(next, leaderLap, '☀️ Трасса подсыхает — пора на слики!', '☀️ Track is drying — switch back to slicks!');
  }

  // Deterministic pseudo-noise per tick & racer
  const tickNoise = (slot: number): number => {
    const h = Math.imul(next.tick * 73856093 ^ (slot + 17) * 19349663, 83492791) >>> 0;
    return ((h % 1000) / 1000 - 0.5) * 0.018; // ±0.9% micro variance
  };

  if (typeof next.safetyCarTicks !== 'number') next.safetyCarTicks = 0;
  if (typeof next.safetyCarCount !== 'number') next.safetyCarCount = 0;
  if (next.safetyCarReason === undefined) next.safetyCarReason = null;

  const canDeploySafetyCar =
    next.safetyCarTicks === 0 &&
    next.safetyCarCount < 1 &&
    leaderLap >= 3 &&
    leaderLap <= track.totalLaps - 2;

  // Rare Storm Safety Car: heavy downpour while >=2 active cars are still caught on dry slicks (aquaplaning hazard)
  if (canDeploySafetyCar && next.rainLevel >= 0.62) {
    const slicksInStorm = next.racers.filter(
      (r) => !r.finished && r.pitRemainingTicks === 0 && r.tireCompound !== 'wet'
    ).length;
    if (slicksInStorm >= 2) {
      const raceSeed = Math.trunc((next.lastTickAtMs || 0) / 1000) >>> 0;
      const stormHash = Math.imul(((next.tick + 71) ^ raceSeed) * 1103515245, 2654435761) >>> 0;
      if ((stormHash % 100) < 6) {
        next.safetyCarTicks = RACE_SAFETY_CAR_TICKS;
        next.safetyCarReason = 'storm';
        next.safetyCarCount += 1;
        appendFeed(
          next,
          leaderLap,
          '🟡 Машина безопасности! Ливень и аквапланирование — обгоны запрещены, выгодный пит-стоп!',
          '🟡 Safety Car deployed! Aquaplaning hazard — no overtaking, cheap pit window!'
        );
      }
    }
  }

  const scActiveThisTick = next.safetyCarTicks > 0;

  // Pre-compute pack order snapshot before stepping so gap/defense/SC checks are slot-order independent
  const sortedPrev: RaceRacerState[] = [...next.racers]
    .sort((a, b) => b.totalDistanceM - a.totalDistanceM)
    .map((r) => ({ ...r }));

  // Step racers in race-order (leader first) so SC no-overtaking clamp uses updated ahead position cleanly
  const slotToNewTotal = new Map<number, number>();
  const racersInOrder = [...next.racers].sort((a, b) => b.totalDistanceM - a.totalDistanceM);

  for (const racer of racersInOrder) {
    if (typeof racer.ersDefendTicks !== 'number') racer.ersDefendTicks = 0;
    if (typeof racer.punctured !== 'boolean') racer.punctured = false;
    if (racer.bestLapMs === undefined) racer.bestLapMs = null;
    if (typeof racer.lapStartMs !== 'number') racer.lapStartMs = 0;

    if (racer.finished) {
      racer.inSlipstream = false;
      slotToNewTotal.set(racer.slot, racer.totalDistanceM);
      continue;
    }

    runBotDecision(racer, next, track, sortedPrev);
    racer.currentLapTicks += 1;

    // Pit box wait
    if (racer.pitRemainingTicks > 0) {
      racer.pitRemainingTicks -= 1;
      racer.lastSpeedMs = 0;
      racer.inSlipstream = false;
      racer.ersDefendTicks = 0;
      if (racer.pitRemainingTicks === 0 && racer.pitQueuedCompound) {
        racer.tireCompound = racer.pitQueuedCompound;
        racer.pitQueuedCompound = null;
        racer.tireWear = 100;
        racer.tireTemp = 58;
        racer.punctured = false;
        racer.pitStopsCount += 1;
      }
      slotToNewTotal.set(racer.slot, racer.totalDistanceM);
      continue;
    }

    const car = RACE_CAR_SPECS[racer.carId] || RACE_CAR_SPECS.car_none;
    const upg = normalizeRaceUpgrades(racer.upgrades);

    // Effective car speed factor (BoP compressed in 'all' class so cheaper cars stay competitive)
    const effTopSpeed = next.carClass === 'all' ? 91 + (car.topSpeed - 91) * 0.35 : car.topSpeed;
    const effCorner = next.carClass === 'all' ? 90 + (car.cornering - 90) * 0.55 : car.cornering;
    const carTrackScore = effTopSpeed * track.straightWeight + effCorner * track.cornerWeight;
    const carMul = carTrackScore / 92;
    const aeroMul = 1 + upg.aero * 0.011;

    // Compound & weather multiplier
    let compoundMul = 1.0;
    let baseWearPerTick = 1.58;
    if (racer.tireCompound === 'soft') {
      compoundMul = 1.044;
      baseWearPerTick = 2.13;
    } else if (racer.tireCompound === 'medium') {
      compoundMul = 1.008;
      baseWearPerTick = 1.58;
    } else if (racer.tireCompound === 'hard') {
      compoundMul = 0.986;
      baseWearPerTick = 0.96;
    } else if (racer.tireCompound === 'wet') {
      compoundMul = next.rainLevel >= 0.3 ? 0.995 : 0.905;
      baseWearPerTick = next.rainLevel >= 0.3 ? 1.62 : 3.45;
    }

    // Wet penalty on slicks
    if (next.rainLevel >= 0.32 && racer.tireCompound !== 'wet') {
      const wetSave = ((next.carClass === 'all' ? 90 + (car.wetGrip - 90) * 0.7 : car.wetGrip) - 80) * 0.0022;
      compoundMul -= Math.max(0.06, next.rainLevel * 0.28 - wetSave);
    } else if (next.rainLevel >= 0.32 && racer.tireCompound === 'wet') {
      const wetBonus = (car.wetGrip - 85) * 0.0018;
      compoundMul += Math.max(0, wetBonus);
    }

    // Pace + temp
    let paceMul = 1.0;
    let wearPaceMul = 1.0;
    let tempDelta = 0;
    if (scActiveThisTick) {
      wearPaceMul = 0.42;
      tempDelta = -1.4;
    } else if (racer.pace === 'push') {
      paceMul = 1.042;
      wearPaceMul = 1.42;
      tempDelta = 3.3;
    } else if (racer.pace === 'conserve') {
      paceMul = 0.96;
      wearPaceMul = 0.62;
      tempDelta = -3.1;
    } else {
      tempDelta = racer.tireTemp > 72 ? -0.9 : racer.tireTemp < 62 ? 0.9 : 0;
    }

    if (next.rainLevel >= 0.32) {
      tempDelta -= 1.2;
    }
    const coolingFactor =
      Math.max(0.55, 1 - upg.cooling * 0.045 - (racer.perk === 'cold_rubber' ? 0.2 : 0));
    if (tempDelta > 0) tempDelta *= coolingFactor;

    racer.tireTemp = Math.max(24, Math.min(115, Number((racer.tireTemp + tempDelta * tickScale).toFixed(1))));

    // Thermal penalty
    let tempMul = 1.0;
    let overheatWearMul = 1.0;
    if (racer.tireTemp > 92) {
      tempMul = Math.max(0.88, 1 - (racer.tireTemp - 92) * 0.0055);
      overheatWearMul = 1.35;
    } else if (racer.tireTemp < 42) {
      tempMul = Math.max(0.93, 1 - (42 - racer.tireTemp) * 0.003);
    }

    // Tyre wear & cliff
    const carTireFactor = 100 / Math.max(70, car.tireSave);
    const wearDelta =
      baseWearPerTick * track.wearMul * wearPaceMul * overheatWearMul * coolingFactor * carTireFactor * tickScale;
    racer.tireWear = Math.max(0, Number((racer.tireWear - wearDelta).toFixed(1)));

    // Puncture check below 15% wear (not under slow SC pace)
    if (!scActiveThisTick && racer.tireWear < 15 && !racer.punctured) {
      let riskPct = 0;
      if (racer.tireWear < 6) riskPct = 28;
      else if (racer.pace === 'push' || racer.tireTemp > 92) riskPct = 18;
      else if (racer.tireWear < 11) riskPct = 7;

      if (riskPct > 0) {
        const pHash = Math.imul((next.tick + 13) * 48271 ^ (racer.slot + 31) * 16807, 2654435761) >>> 0;
        if ((pHash % 100) < riskPct) {
          racer.punctured = true;
          racer.ersBoostTicks = 0;
          racer.ersDefendTicks = 0;
          appendFeed(
            next,
            Math.min(track.totalLaps, racer.lap + 1),
            `💥 Прокол шины у ${racer.nick}! Темп резко упал — срочно в боксы!`,
            `💥 Tyre puncture for ${racer.nick}! Pace dropped — box immediately!`
          );
          // Rare logical Safety Car (~35% chance on puncture) due to rubber debris on track (max 1 per race)
          if (
            next.safetyCarTicks === 0 &&
            next.safetyCarCount < 1 &&
            leaderLap >= 3 &&
            leaderLap <= track.totalLaps - 2
          ) {
            const raceSeed = Math.trunc((next.lastTickAtMs || 0) / 1000) >>> 0;
            const scHash = Math.imul(((next.tick + 97) ^ raceSeed) * 2246822519 ^ (racer.slot + 7), 3266489917) >>> 0;
            if ((scHash % 100) < 35) {
              next.safetyCarTicks = RACE_SAFETY_CAR_TICKS;
              next.safetyCarReason = 'debris';
              next.safetyCarCount += 1;
              appendFeed(
                next,
                Math.min(track.totalLaps, racer.lap + 1),
                '🟡 Машина безопасности! Обломки покрышки на трассе — обгоны запрещены, выгодный пит-стоп!',
                '🟡 Safety Car deployed! Tyre debris on track — no overtaking, cheap pit window!'
              );
            }
          }
        }
      }
    }

    let cliffMul = 1.0;
    if (racer.tireWear <= 25) {
      cliffMul = Math.max(0.76, 1 - ((25 - racer.tireWear) / 25) * 0.22);
    }
    const punctureMul = racer.punctured ? 0.66 : 1.0;

    // ERS Attack vs Defense & recharge (ERS actions locked under Safety Car)
    const ersUpgradeMul = 1 + upg.ers * 0.06;
    const regenPerkMul = racer.perk === 'regen_pro' ? 1.3 : 1.0;
    const wasBoostingThisTick = !scActiveThisTick && racer.ersBoostTicks > 0;
    let ersMul = 1.0;
    if (scActiveThisTick) {
      racer.ersBoostTicks = 0;
      racer.ersDefendTicks = 0;
      racer.ers = Math.min(100, Number((racer.ers + 2.2 * ersUpgradeMul * regenPerkMul * tickScale).toFixed(1)));
    } else if (racer.ersBoostTicks > 0) {
      ersMul = 1.085 + upg.ers * 0.007;
      racer.ersBoostTicks -= 1;
      racer.ersDefendTicks = 0;
    } else if (racer.ersDefendTicks > 0) {
      // Holding defensive inside line preserves clean pace (1.00) while shutting down slipstream & ERS lunges
      ersMul = 1.0;
      racer.ersDefendTicks -= 1;
    } else {
      const baseCharge = racer.pace === 'conserve' ? 5.2 : racer.pace === 'balanced' ? 2.6 : 1.2;
      racer.ers = Math.min(100, Number((racer.ers + baseCharge * ersUpgradeMul * regenPerkMul * tickScale).toFixed(1)));
    }

    // Slipstream & Defender Blocking (disabled under Safety Car)
    const myRankIdx = sortedPrev.findIndex((x) => x.slot === racer.slot);
    let slipstreamMul = 1.0;
    racer.inSlipstream = false;
    if (!scActiveThisTick && myRankIdx > 0 && !racer.punctured) {
      const carAhead = sortedPrev[myRankIdx - 1];
      const gapM = carAhead.totalDistanceM - racer.totalDistanceM;
      if (gapM >= 6 && gapM <= 82 && !carAhead.finished && carAhead.pitRemainingTicks === 0) {
        const aheadSpec = RACE_CAR_SPECS[carAhead.carId] || RACE_CAR_SPECS.car_none;
        const defStrength = computeDefenseStrength(aheadSpec, next.carClass);
        const proximity = Math.max(0.15, 1 - Math.max(0, gapM - 10) / 76);
        const rawSlipBonus = 0.036 * (0.65 + track.straightWeight * 0.55) * proximity;
        const isAheadDefending = (carAhead.ersDefendTicks || 0) > 0;
        // Active Defense completely shuts down rival slipstream & draft charge; passive defense scales by car stat
        const slipBlockFrac = isAheadDefending ? 1.0 : defStrength * 0.16;
        const effectiveSlipBonus = rawSlipBonus * (1 - slipBlockFrac);
        slipstreamMul = 1 + effectiveSlipBonus;
        racer.inSlipstream = effectiveSlipBonus >= 0.006;

        // Active Defense within 40m directly suppresses 72%-90% of a rival's ERS Attack boost & refunds ERS on timed block
        if (isAheadDefending && gapM <= 40 && wasBoostingThisTick) {
          const ersBoostBlockFrac = Math.min(0.9, 0.72 + defStrength * 0.18);
          const rawErsBonus = Math.max(0, ersMul - 1);
          ersMul = 1 + rawErsBonus * (1 - ersBoostBlockFrac);
          const liveAhead = next.racers.find((x) => x.slot === carAhead.slot);
          if (liveAhead && !liveAhead.finished) {
            liveAhead.ers = Math.min(100, Number((liveAhead.ers + 2.0 * tickScale).toFixed(1)));
            const curLap = Math.min(track.totalLaps, liveAhead.lap + 1);
            const recentBlock = next.feed
              .slice(-2)
              .some((f) => f.lap === curLap && f.ru.includes(`🛡️ ${liveAhead.nick}`));
            if (!recentBlock) {
              appendFeed(
                next,
                curLap,
                `🛡️ ${liveAhead.nick} перекрыл траекторию — ERS-атака ${racer.nick} отбита!`,
                `🛡️ ${liveAhead.nick} held the inside line — ${racer.nick}'s ERS attack blocked!`
              );
            }
          }
        }

        if (!wasBoostingThisTick && racer.ersDefendTicks === 0 && !isAheadDefending) {
          racer.ers = Math.min(100, Number((racer.ers + 1.35 * regenPerkMul * tickScale).toFixed(1)));
        }
      }
    }

    // Launch control on lap 1
    const launchMul = !scActiveThisTick && racer.perk === 'launch_control' && racer.lap === 0 ? 1.1 : 1.0;

    let speedMs =
      108 *
      carMul *
      aeroMul *
      compoundMul *
      paceMul *
      tempMul *
      cliffMul *
      punctureMul *
      ersMul *
      slipstreamMul *
      launchMul *
      (1 + tickNoise(racer.slot));

    const prevTotal = racer.totalDistanceM;
    let advanceM = speedMs * dtSec;

    if (scActiveThisTick) {
      // Under Safety Car: leader holds ~70 m/s, trailing cars catch up smoothly to bunch the pack without overtaking
      const scBaseSpeed = racer.punctured ? 58 : 70;
      const aheadOnTrack = sortedPrev
        .slice(0, Math.max(0, myRankIdx))
        .reverse()
        .find((x) => !x.finished && x.pitRemainingTicks === 0);
      if (!aheadOnTrack) {
        speedMs = scBaseSpeed;
        advanceM = speedMs * dtSec;
      } else {
        const aheadNewTotal = slotToNewTotal.get(aheadOnTrack.slot) ?? (aheadOnTrack.totalDistanceM + 70 * dtSec);
        const gapPrev = aheadOnTrack.totalDistanceM - prevTotal;
        const catchupSpeed = racer.punctured
          ? 58
          : gapPrev > 24
            ? Math.min(90, 70 + (gapPrev - 24) * 0.28)
            : 70;
        const maxAllowedTotal = Math.max(prevTotal + 20 * dtSec, aheadNewTotal - 12);
        advanceM = Math.min(catchupSpeed * dtSec, Math.max(20 * dtSec, maxAllowedTotal - prevTotal));
        speedMs = advanceM / dtSec;
      }
    }

    racer.lastSpeedMs = Number(speedMs.toFixed(1));
    racer.lapDistanceM += advanceM;
    racer.totalDistanceM = prevTotal + advanceM;
    slotToNewTotal.set(racer.slot, racer.totalDistanceM);

    // Lap completion / Finish / Pit entry
    if (racer.lapDistanceM >= track.lapLengthM) {
      const overshootM = racer.lapDistanceM - track.lapLengthM;
      const fracTick = Math.max(0.02, Math.min(1, 1 - overshootM / Math.max(1, advanceM)));
      const crossMs = Math.round(((next.tick - 1) + fracTick) * RACE_TICK_MS);
      const lapDurationMs = Math.max(3500, crossMs - (racer.lapStartMs || 0));
      racer.lapStartMs = crossMs;

      racer.lap += 1;
      if (!scActiveThisTick) {
        if (racer.bestLapMs === null || lapDurationMs < racer.bestLapMs) {
          racer.bestLapMs = lapDurationMs;
        }
        if (racer.bestLapTicks === null || racer.currentLapTicks < racer.bestLapTicks) {
          racer.bestLapTicks = racer.currentLapTicks;
        }
        if (next.fastestLapMs == null || lapDurationMs < next.fastestLapMs) {
          const prevFastest = next.fastestLapMs;
          next.fastestLapMs = lapDurationMs;
          next.fastestLapSlot = racer.slot;
          if (racer.lap >= 3 && (prevFastest == null || prevFastest - lapDurationMs >= 120)) {
            const lapText = formatLapTimeMs(lapDurationMs);
            appendFeed(
              next,
              Math.min(track.totalLaps, racer.lap),
              `⚡ Лучший круг: ${racer.nick} (${lapText})!`,
              `⚡ Fastest lap: ${racer.nick} (${lapText})!`
            );
          }
        }
      }
      racer.currentLapTicks = 0;

      if (racer.lap >= track.totalLaps) {
        racer.finished = true;
        racer.lap = track.totalLaps;
        racer.lapDistanceM = track.lapLengthM;
        racer.finishTimeMs = crossMs;
        racer.ersBoostTicks = 0;
        racer.ersDefendTicks = 0;
        racer.inSlipstream = false;
        const finishedSoFar = next.racers.filter((x) => x.finished).length;
        if (finishedSoFar === 1) {
          appendFeed(next, track.totalLaps, `🏁 ${racer.nick} пересекает финиш первым!`, `🏁 ${racer.nick} takes the checkered flag!`);
        }
      } else if (racer.pitQueuedCompound) {
        racer.lapDistanceM = 0;
        racer.pitRemainingTicks = computePitTicks(racer);
        racer.ersBoostTicks = 0;
        racer.ersDefendTicks = 0;
        racer.inSlipstream = false;
        const ruTire =
          racer.pitQueuedCompound === 'soft'
            ? 'Софт'
            : racer.pitQueuedCompound === 'hard'
              ? 'Хард'
              : racer.pitQueuedCompound === 'wet'
                ? 'Дождь'
                : 'Медиум';
        appendFeed(
          next,
          racer.lap + 1,
          `🔧 ${racer.nick} в боксах (${ruTire})`,
          `🔧 ${racer.nick} pits for ${racer.pitQueuedCompound.toUpperCase()}`
        );
      } else {
        racer.lapDistanceM = overshootM;
      }
    }
  }

  // Advance Safety Car countdown if it was active on this tick
  if (scActiveThisTick && next.safetyCarTicks && next.safetyCarTicks > 0) {
    next.safetyCarTicks -= 1;
    if (next.safetyCarTicks <= 0) {
      next.safetyCarTicks = 0;
      next.safetyCarReason = null;
      appendFeed(
        next,
        leaderLap,
        '🟢 Машина безопасности уходит в боксы — зелёный флаг, рестарт!',
        '🟢 Safety Car in this lap — green flag racing resumes!'
      );
    }
  }

  // Update positions & gaps
  const ordered = [...next.racers].sort((a, b) => {
    if (a.finished && b.finished) {
      return (a.finishTimeMs || 0) - (b.finishTimeMs || 0);
    }
    if (a.finished !== b.finished) return a.finished ? -1 : 1;
    return b.totalDistanceM - a.totalDistanceM;
  });

  const leader = ordered[0];
  ordered.forEach((r, idx) => {
    const prevPos = r.position;
    r.position = idx + 1;
    if (idx === 0) {
      r.gapToLeaderSec = 0;
    } else if (r.finished && leader.finished) {
      r.gapToLeaderSec = Number((((r.finishTimeMs || 0) - (leader.finishTimeMs || 0)) / 1000).toFixed(2));
    } else {
      const distGap = Math.max(0, leader.totalDistanceM - r.totalDistanceM);
      r.gapToLeaderSec = Number((distGap / Math.max(60, r.lastSpeedMs || 105)).toFixed(2));
    }
    if (prevPos > 1 && r.position === 1 && next.tick > 2 && !r.finished) {
      appendFeed(next, Math.min(track.totalLaps, r.lap + 1), `🔥 ${r.nick} выходит в лидеры!`, `🔥 ${r.nick} takes the lead!`);
    }
  });

  // Check race end condition
  const humans = next.racers.filter((r) => !r.isBot);
  const allHumansFinished = humans.length > 0 && humans.every((r) => r.finished);
  const firstFinisher = next.racers
    .filter((r) => r.finished && r.finishTimeMs !== null)
    .sort((a, b) => (a.finishTimeMs || 0) - (b.finishTimeMs || 0))[0];
  const ticksSinceFirst = firstFinisher?.finishTimeMs
    ? next.tick - Math.round(firstFinisher.finishTimeMs / RACE_TICK_MS)
    : 0;

  const raceEnded =
    allHumansFinished ||
    next.racers.every((r) => r.finished) ||
    ticksSinceFirst >= RACE_FINISH_GRACE_TICKS ||
    next.tick >= RACE_MAX_TICKS;

  if (raceEnded) {
    // Assign provisional finishTimeMs to any still-running cars in order
    const baseEndMs = next.tick * RACE_TICK_MS;
    ordered.forEach((r, idx) => {
      if (!r.finished) {
        r.finished = true;
        r.finishTimeMs = baseEndMs + Math.round(r.gapToLeaderSec * 1000) + idx * 50;
      }
    });
  }

  return { state: next, raceEnded };
}

export function catchUpRaceState(
  state: RaceServerState,
  nowMs = Date.now()
): { state: RaceServerState; changed: boolean; raceEnded: boolean } {
  const elapsedMs = Math.max(0, nowMs - (state.lastTickAtMs || nowMs));
  const stepsDue = Math.min(34, Math.floor(elapsedMs / RACE_TICK_MS));
  if (stepsDue <= 0) {
    return { state, changed: false, raceEnded: false };
  }
  let cur = state;
  let ended = false;
  for (let i = 0; i < stepsDue; i++) {
    const tickTime = (state.lastTickAtMs || nowMs) + (i + 1) * RACE_TICK_MS;
    const res = stepRaceOneTick(cur, tickTime);
    cur = res.state;
    if (res.raceEnded) {
      ended = true;
      break;
    }
  }
  return { state: cur, changed: true, raceEnded: ended };
}

/**
 * Computes pairwise multiplayer MMR deltas for ranked races with >= 2 human racers.
 */
export function computeMultiplayerMmrDeltas(
  participants: Array<{ userId: number; position: number; mmr: number }>
): Record<number, number> {
  const out: Record<number, number> = {};
  if (participants.length < 2) {
    for (const p of participants) out[p.userId] = 0;
    return out;
  }
  const kFactor = participants.length >= 4 ? 22 : participants.length === 3 ? 24 : 28;
  for (const p of participants) {
    let deltaSum = 0;
    for (const opp of participants) {
      if (opp.userId === p.userId) continue;
      const expected = 1 / (1 + Math.pow(10, (opp.mmr - p.mmr) / 400));
      const actual = p.position < opp.position ? 1 : p.position > opp.position ? 0 : 0.5;
      deltaSum += kFactor * (actual - expected);
    }
    const raw = Math.round(deltaSum / (participants.length - 1));
    // Protect beginners below 950 MMR from steep drops
    const nextMmr = Math.max(600, p.mmr + raw);
    out[p.userId] = nextMmr - p.mmr;
  }
  return out;
}

/** Interpolate (x, y), heading angleDeg, and unit track normal (nx, ny) on normalized 320x150 SVG track path */
export function interpolateTrackPose(
  points: Array<[number, number]>,
  progress01: number
): { x: number; y: number; angleDeg: number; nx: number; ny: number } {
  if (!points.length) return { x: 160, y: 75, angleDeg: 0, nx: 0, ny: -1 };
  if (points.length === 1) return { x: points[0][0], y: points[0][1], angleDeg: 0, nx: 0, ny: -1 };

  const segLens: number[] = [];
  let totalLen = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    segLens.push(len);
    totalLen += len;
  }
  const p = ((progress01 % 1) + 1) % 1;
  let dist = p * totalLen;
  for (let i = 0; i < points.length; i++) {
    const segLen = segLens[i];
    if (dist <= segLen || i === points.length - 1) {
      const a = points[i];
      const b = points[(i + 1) % points.length];
      const prevA = points[(i - 1 + points.length) % points.length];
      const nextB = points[(i + 2) % points.length];
      const t = segLen > 0 ? Math.max(0, Math.min(1, dist / segLen)) : 0;

      const curAngle = Math.atan2(b[1] - a[1], b[0] - a[0]);
      // Smoothly blend heading across the first/last 18% of each segment to avoid sharp corner snaps
      let angleRad = curAngle;
      if (t < 0.18) {
        const prevAngle = Math.atan2(a[1] - prevA[1], a[0] - prevA[0]);
        let diff = curAngle - prevAngle;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        const w = 0.5 + (t / 0.18) * 0.5;
        angleRad = prevAngle + diff * w;
      } else if (t > 0.82) {
        const nextAngle = Math.atan2(nextB[1] - b[1], nextB[0] - b[0]);
        let diff = nextAngle - curAngle;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        const w = ((t - 0.82) / 0.18) * 0.5;
        angleRad = curAngle + diff * w;
      }

      const tx = Math.cos(angleRad);
      const ty = Math.sin(angleRad);
      return {
        x: a[0] + (b[0] - a[0]) * t,
        y: a[1] + (b[1] - a[1]) * t,
        angleDeg: (angleRad * 180) / Math.PI,
        nx: -ty,
        ny: tx,
      };
    }
    dist -= segLen;
  }
  return { x: points[0][0], y: points[0][1], angleDeg: 0, nx: 0, ny: -1 };
}

/** Interpolate (x, y) on normalized 320x150 SVG track path at progress 0..1 */
export function interpolateTrackPoint(
  points: Array<[number, number]>,
  progress01: number
): { x: number; y: number } {
  const pose = interpolateTrackPose(points, progress01);
  return {
    x: Number(pose.x.toFixed(2)),
    y: Number(pose.y.toFixed(2)),
  };
}

/** Parses "[RACE_INVITE:CODE]" invite marker in global/clan/DM chat messages. */
export function parseRaceInviteChatText(text: string): { code: string; body: string } | null {
  const m = /^\[RACE_INVITE:([A-Z0-9]{4,8})\]\s*(.*)$/s.exec(text.trim());
  if (!m) return null;
  return { code: m[1], body: m[2].trim() };
}
