import { BALANCE, getHousingStakeCapMult } from './balance';
import type { ListingRoundPhase, ListingTier } from '../types/game';

export interface ListingTokenDef {
  id: string;
  ticker: string;
  ruName: string;
  enName: string;
  icon: string;
  tier: ListingTier;
  basePrice: number;
  ruTagline: string;
  enTagline: string;
}

export interface ListingRoundState {
  roundId: number;
  phase: ListingRoundPhase;
  phaseSecLeft: number;
  phaseTotalSec: number;
  phaseProgressPct: number;
  tradeSecond: number;
  token: ListingTokenDef;
  entryPrice: number;
  currentMult: number;
  currentPrice: number;
  historyMults: number[];
  athMult: number;
  closeMult: number;
}

export const LISTING_TOKENS: readonly ListingTokenDef[] = [
  {
    id: 'tok_bomb',
    ticker: 'BOMB',
    ruName: 'BomzhChain',
    enName: 'BomzhChain',
    icon: '📦',
    tier: 1,
    basePrice: 0.25,
    ruTagline: 'L2-сеть на старом роутере у метро',
    enTagline: 'L2 network hosted on a subway router',
  },
  {
    id: 'tok_heat',
    ticker: 'HEAT',
    ruName: 'TeploTrassaFi',
    enName: 'TeploTrassaFi',
    icon: '🔥',
    tier: 1,
    basePrice: 0.42,
    ruTagline: 'Стейблкоин под залог горячих труб',
    enTagline: 'Yield protocol backed by district steam',
  },
  {
    id: 'tok_sats',
    ticker: 'BUM2',
    ruName: 'BumRollup',
    enName: 'BumRollup',
    icon: '⚙️',
    tier: 1,
    basePrice: 0.80,
    ruTagline: 'Нулевые комиссии за переводы на районе',
    enTagline: 'Zero-fee neighborhood settlement layer',
  },
  {
    id: 'tok_tonc',
    ticker: 'TONC',
    ruName: 'TonCola',
    enName: 'TonCola',
    icon: '🥤',
    tier: 1,
    basePrice: 0.18,
    ruTagline: 'Народный токен для оплаты шаурмы и кофе',
    enTagline: 'Everyday payment token for street kiosks',
  },
  {
    id: 'tok_grid',
    ticker: 'VOLT',
    ruName: 'VoltNode',
    enName: 'VoltNode',
    icon: '⚡',
    tier: 1,
    basePrice: 0.55,
    ruTagline: 'Децентрализованная зарядка пауэрбанков',
    enTagline: 'Decentralized powerbank sharing grid',
  },
  {
    id: 'tok_shaw',
    ticker: 'SHAW',
    ruName: 'ShaurmaSwap',
    enName: 'ShaurmaSwap',
    icon: '🌯',
    tier: 2,
    basePrice: 0.12,
    ruTagline: 'DEX с двойным чесночным соусом и фармингом',
    enTagline: 'High-APY DEX with extra garlic yield',
  },
  {
    id: 'tok_neura',
    ticker: 'NEUR',
    ruName: 'NeuralBum AI',
    enName: 'NeuralBum AI',
    icon: '🤖',
    tier: 2,
    basePrice: 0.35,
    ruTagline: 'Нейросеть, которая ищет бутылки по фото',
    enTagline: 'AI agent predicting bottle & dip locations',
  },
  {
    id: 'tok_crisp',
    ticker: 'SUH',
    ruName: 'SuharikDAO',
    enName: 'SuharikDAO',
    icon: '🥖',
    tier: 2,
    basePrice: 0.09,
    ruTagline: 'Управление экономикой киоска через DAO',
    enTagline: 'Community treasury governing street snacks',
  },
  {
    id: 'tok_vibe',
    ticker: 'VIBE',
    ruName: 'StreetVibe',
    enName: 'StreetVibe',
    icon: '🎧',
    tier: 2,
    basePrice: 0.28,
    ruTagline: 'SocialFi для ночных трейдеров в капюшонах',
    enTagline: 'SocialFi hub for late-night chart watchers',
  },
  {
    id: 'tok_taxi',
    ticker: 'TAXI',
    ruName: 'MoonTaxi',
    enName: 'MoonTaxi',
    icon: '🚕',
    tier: 2,
    basePrice: 0.64,
    ruTagline: 'Дешёвый довоз до следующей зелёной свечи',
    enTagline: 'Express rides straight to green candles',
  },
  {
    id: 'tok_kot',
    ticker: 'KOT',
    ruName: 'KotelCoin',
    enName: 'KotelCoin',
    icon: '🐈',
    tier: 3,
    basePrice: 0.015,
    ruTagline: 'Мемный кот с подвала — икс или рагпул за минуту',
    enTagline: 'Basement meme cat — 5x rocket or instant rug',
  },
  {
    id: 'tok_dogeai',
    ticker: 'DGAI',
    ruName: 'DogeGPT',
    enName: 'DogeGPT',
    icon: '🐕',
    tier: 3,
    basePrice: 0.022,
    ruTagline: 'Хайп-мем из закрытых телеграм-чатов',
    enTagline: 'Hyper-viral alpha meme from private chats',
  },
  {
    id: 'tok_rug',
    ticker: 'RUG',
    ruName: 'SafeNothing',
    enName: 'SafeNothing',
    icon: '🎭',
    tier: 3,
    basePrice: 0.008,
    ruTagline: 'Аудита нет, белая бумага написана на салфетке',
    enTagline: 'Zero audit, whitepaper written on a napkin',
  },
  {
    id: 'tok_pepe2',
    ticker: 'PEP2',
    ruName: 'PepePro',
    enName: 'PepePro',
    icon: '🐸',
    tier: 3,
    basePrice: 0.031,
    ruTagline: 'Жаба 2.0 с турбо-пампами на открытии торгов',
    enTagline: 'Frog 2.0 famous for wild opening-bell spikes',
  },
  {
    id: 'tok_pump',
    ticker: 'PUMP',
    ruName: 'MegaPump',
    enName: 'MegaPump',
    icon: '🚀',
    tier: 3,
    basePrice: 0.045,
    ruTagline: 'Чистый деген-запуск для охотников за иксами',
    enTagline: 'Pure degen launch built for fast scalp exits',
  },
  {
    id: 'tok_luck',
    ticker: 'LUCK',
    ruName: 'LotoChain',
    enName: 'LotoChain',
    icon: '🎲',
    tier: 3,
    basePrice: 0.019,
    ruTagline: 'Монета удачи с непредсказуемым стаканом',
    enTagline: 'Pure luck coin with razor-thin order books',
  },
];

function hashU32(n: number, salt: number): number {
  let x = (Math.imul(n ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(salt ^ 0xc2b2ae35, 0x27d4eb2f)) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b) >>> 0;
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35) >>> 0;
  return (x ^ (x >>> 16)) >>> 0;
}

function makeRoundRng(roundId: number, salt = 1) {
  let s = hashU32(roundId, salt) || 1337;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function getListingRoundId(nowMs = Date.now()): number {
  return Math.max(1, Math.floor(Math.max(0, nowMs) / BALANCE.listing.roundDurationMs));
}

export function getListingTokenForRound(roundId: number): ListingTokenDef {
  const idx = hashU32(roundId, 71) % LISTING_TOKENS.length;
  const prevIdx = hashU32(Math.max(0, roundId - 1), 71) % LISTING_TOKENS.length;
  const finalIdx = idx === prevIdx ? (idx + 3) % LISTING_TOKENS.length : idx;
  return LISTING_TOKENS[finalIdx];
}

/**
 * Generates the deterministic 76-point curve (t = 0..75 seconds) of multipliers
 * for a given roundId. Curves are shaped per tier so blind holding until close
 * has a realistic negative EV (~0.88x-0.95x before fee), while active profit-taking
 * during launch waves rewards good timing and risk management.
 */
export function buildListingCurve(roundId: number): number[] {
  const token = getListingTokenForRound(roundId);
  const rand = makeRoundRng(roundId, 901);
  const tradeSec = Math.floor(BALANCE.listing.tradeDurationMs / 1000); // 75s
  const scenarioRoll = rand();

  let scenario: 'pump_fade' | 'chop' | 'dump' | 'moon_rug';
  let peakTarget = 1.0;
  let peakSec = 18;
  let closeTarget = 0.92;
  let noiseAmp = 0.04;

  if (token.tier === 1) {
    noiseAmp = 0.028;
    if (scenarioRoll < 0.14) {
      scenario = 'dump';
      peakTarget = 1.04 + rand() * 0.12;
      peakSec = 4 + Math.floor(rand() * 8);
      closeTarget = 0.64 + rand() * 0.2;
    } else if (scenarioRoll < 0.44) {
      scenario = 'chop';
      peakTarget = 1.18 + rand() * 0.28;
      peakSec = 14 + Math.floor(rand() * 24);
      closeTarget = 0.88 + rand() * 0.22;
    } else {
      scenario = 'pump_fade';
      peakTarget = 1.42 + rand() * 0.85; // 1.42x - 2.27x
      peakSec = 16 + Math.floor(rand() * 26);
      closeTarget = 0.92 + rand() * 0.28;
    }
  } else if (token.tier === 2) {
    noiseAmp = 0.048;
    if (scenarioRoll < 0.24) {
      scenario = 'dump';
      peakTarget = 1.05 + rand() * 0.22;
      peakSec = 3 + Math.floor(rand() * 7);
      closeTarget = 0.42 + rand() * 0.24;
    } else if (scenarioRoll < 0.56) {
      scenario = 'chop';
      peakTarget = 1.32 + rand() * 0.55;
      peakSec = 12 + Math.floor(rand() * 26);
      closeTarget = 0.78 + rand() * 0.34;
    } else {
      scenario = 'pump_fade';
      peakTarget = 1.95 + rand() * 1.55; // 1.95x - 3.50x
      peakSec = 12 + Math.floor(rand() * 28);
      closeTarget = 0.72 + rand() * 0.42;
    }
  } else {
    noiseAmp = 0.075;
    if (scenarioRoll < 0.32) {
      scenario = 'dump';
      peakTarget = 1.02 + rand() * 0.3;
      peakSec = 2 + Math.floor(rand() * 5);
      closeTarget = 0.16 + rand() * 0.24;
    } else if (scenarioRoll < 0.72) {
      scenario = 'chop';
      peakTarget = 1.45 + rand() * 0.95;
      peakSec = 9 + Math.floor(rand() * 25);
      closeTarget = 0.52 + rand() * 0.48;
    } else {
      scenario = 'moon_rug';
      peakTarget = 2.9 + rand() * 3.1; // 2.90x - 6.00x
      peakSec = 9 + Math.floor(rand() * 22);
      closeTarget = 0.32 + rand() * 0.46;
    }
  }

  const curve: number[] = [1.0];
  let cur = 1.0;

  for (let t = 1; t <= tradeSec; t++) {
    let target: number;
    if (scenario === 'dump') {
      if (t <= peakSec) {
        const p = t / Math.max(1, peakSec);
        target = 1.0 + (peakTarget - 1.0) * p;
      } else {
        const p = Math.min(1, (t - peakSec) / Math.max(1, tradeSec * 0.48));
        target = peakTarget + (closeTarget - peakTarget) * (1 - Math.pow(1 - p, 2));
      }
    } else if (scenario === 'moon_rug') {
      if (t <= peakSec) {
        const p = t / Math.max(1, peakSec);
        target = 1.0 + (peakTarget - 1.0) * Math.pow(p, 1.35);
      } else {
        const p = Math.min(1, (t - peakSec) / Math.max(1, (tradeSec - peakSec) * 0.75));
        target = peakTarget + (closeTarget - peakTarget) * (1 - Math.pow(1 - p, 1.8));
      }
    } else {
      if (t <= peakSec) {
        const p = t / Math.max(1, peakSec);
        target = 1.0 + (peakTarget - 1.0) * Math.sin((p * Math.PI) / 2);
      } else {
        const p = (t - peakSec) / Math.max(1, tradeSec - peakSec);
        target = peakTarget + (closeTarget - peakTarget) * Math.pow(p, 0.85);
      }
    }

    const stepNoise = (rand() - 0.5) * 2 * noiseAmp;
    const pull = (target - cur) * 0.32;
    cur = Math.max(0.1, cur * (1 + stepNoise) + pull);
    curve.push(Number(cur.toFixed(4)));
  }

  return curve;
}

export function getListingRoundState(nowMs = Date.now()): ListingRoundState {
  const safeNow = Math.max(0, nowMs);
  const { roundDurationMs, subDurationMs, tradeDurationMs, cooldownDurationMs } = BALANCE.listing;
  const roundId = getListingRoundId(safeNow);
  const elapsedMs = safeNow % roundDurationMs;
  const token = getListingTokenForRound(roundId);
  const fullCurve = buildListingCurve(roundId);
  const entryPrice = token.basePrice;

  let phase: ListingRoundPhase;
  let phaseSecLeft: number;
  let phaseTotalSec: number;
  let phaseProgressPct: number;
  let tradeSecond = 0;

  if (elapsedMs < subDurationMs) {
    phase = 'subscription';
    phaseTotalSec = Math.ceil(subDurationMs / 1000);
    phaseSecLeft = Math.max(1, Math.ceil((subDurationMs - elapsedMs) / 1000));
    phaseProgressPct = Math.min(100, Math.round((elapsedMs / subDurationMs) * 100));
  } else if (elapsedMs < subDurationMs + tradeDurationMs) {
    phase = 'trading';
    const tradeElapsedMs = elapsedMs - subDurationMs;
    phaseTotalSec = Math.ceil(tradeDurationMs / 1000);
    phaseSecLeft = Math.max(1, Math.ceil((tradeDurationMs - tradeElapsedMs) / 1000));
    phaseProgressPct = Math.min(100, Math.round((tradeElapsedMs / tradeDurationMs) * 100));
    tradeSecond = Math.min(fullCurve.length - 1, Math.max(1, Math.floor(tradeElapsedMs / 1000) + 1));
  } else {
    phase = 'cooldown';
    const coolElapsedMs = elapsedMs - subDurationMs - tradeDurationMs;
    phaseTotalSec = Math.ceil(cooldownDurationMs / 1000);
    phaseSecLeft = Math.max(1, Math.ceil((cooldownDurationMs - coolElapsedMs) / 1000));
    phaseProgressPct = Math.min(100, Math.round((coolElapsedMs / cooldownDurationMs) * 100));
    tradeSecond = fullCurve.length - 1;
  }

  const historyMults = phase === 'subscription' ? [1.0] : fullCurve.slice(0, tradeSecond + 1);
  const currentMult = historyMults[historyMults.length - 1] ?? 1.0;
  const athMult = historyMults.reduce((mx, v) => (v > mx ? v : mx), 1.0);
  const closeMult = fullCurve[fullCurve.length - 1] ?? 1.0;

  return {
    roundId,
    phase,
    phaseSecLeft,
    phaseTotalSec,
    phaseProgressPct,
    tradeSecond,
    token,
    entryPrice,
    currentMult,
    currentPrice: Number((entryPrice * currentMult).toFixed(6)),
    historyMults,
    athMult,
    closeMult,
  };
}

export function getListingRoundOutcome(roundId: number): {
  closeMult: number;
  athMult: number;
  token: ListingTokenDef;
} {
  const token = getListingTokenForRound(roundId);
  const curve = buildListingCurve(roundId);
  const closeMult = curve[curve.length - 1] ?? 1.0;
  const athMult = curve.reduce((mx, v) => (v > mx ? v : mx), 1.0);
  return { closeMult, athMult, token };
}

export function getListingNetWorthCap(netWorth: number, housingId?: string): number {
  const scaledCap = Math.round(BALANCE.listing.maxStakeCap * getHousingStakeCapMult(housingId));
  const scaled = Math.floor(Math.max(0, netWorth) * BALANCE.listing.maxNetWorthShare);
  return Math.min(scaledCap, Math.max(BALANCE.listing.minStake, scaled));
}

export function getListingMaxStake(balance: number, netWorth: number, housingId?: string): number {
  const nwCap = getListingNetWorthCap(netWorth, housingId);
  return Math.max(0, Math.floor(Math.min(balance, nwCap) * 100) / 100);
}
