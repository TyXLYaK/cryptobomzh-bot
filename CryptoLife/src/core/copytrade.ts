import { INITIAL_COINS } from '../data/gameData';
import type { ActiveCopyPos, CoinId, CopyTraderId } from '../types/game';
import { BALANCE } from './balance';

export interface CopyTraderDef {
  id: CopyTraderId;
  nick: string;
  avatar: string;
  risk: 'low' | 'medium' | 'high';
  ruRole: string;
  enRole: string;
  ruStyle: string;
  enStyle: string;
  profitShareRate: number;
  entryStress: number;
  winProb: number;
  winMin: number;
  winMax: number;
  lossMin: number;
  lossMax: number;
  favCoins: readonly CoinId[];
}

export interface CopyExecutedTrade {
  slotId: number;
  coinId: CoinId;
  side: 'LONG' | 'SHORT' | 'SPOT';
  leverage: number;
  returnPct: number;
  equityAfterUsd: number;
  pnlUsd: number;
  whaleBoosted: boolean;
}

export interface CopySessionComputed {
  tradesDone: number;
  maxTrades: number;
  executedTrades: CopyExecutedTrade[];
  currentEquityUsd: number;
  profitShareUsd: number;
  payoutUsd: number;
  pnlUsd: number;
  roiPct: number;
  slTriggered: boolean;
  isFinished: boolean;
  nextTradeSecLeft: number;
}

export const COPY_TRADERS: readonly CopyTraderDef[] = [
  {
    id: 'steady',
    nick: 'QuietSwinger',
    avatar: '🛡️',
    risk: 'low',
    ruRole: 'Спот-арбитраж и откаты BTC/ETH',
    enRole: 'Spot swing & BTC/ETH dip buyer',
    ruStyle: 'Плавные входы без жёстких плеч. Комиссия 10% только с прибыли.',
    enStyle: 'Steady spot & low-lev entries. 10% profit share on net gains only.',
    profitShareRate: 0.1,
    entryStress: 2,
    winProb: 0.54,
    winMin: 0.018,
    winMax: 0.038,
    lossMin: 0.018,
    lossMax: 0.042,
    favCoins: ['BTC', 'ETH', 'BNB', 'LTC', 'LINK'],
  },
  {
    id: 'momentum',
    nick: 'AltMomentum',
    avatar: '⚡',
    risk: 'medium',
    ruRole: 'Пробой трендов на альтах (x5–x10)',
    enRole: 'Altcoin momentum breakouts (x5–x10)',
    ruStyle: 'Ловит импульсы SOL/SUI/TON. Комиссия 15% с прибыли.',
    enStyle: 'Catches SOL/SUI/TON trends. 15% profit share on net gains.',
    profitShareRate: 0.15,
    entryStress: 4,
    winProb: 0.48,
    winMin: 0.035,
    winMax: 0.085,
    lossMin: 0.03,
    lossMax: 0.075,
    favCoins: ['SOL', 'TON', 'SUI', 'AVAX', 'NEAR', 'ARB'],
  },
  {
    id: 'whale',
    nick: 'WhaleScout',
    avatar: '🐋',
    risk: 'medium',
    ruRole: 'Охотник за китовыми волнами',
    enRole: 'Hourly whale wave tracker',
    ruStyle: 'Усиливает винрейт в волну китов (:45–:59 часа). Комиссия 15%.',
    enStyle: 'Higher win rate during hourly Whale Waves (:45–:59). 15% share.',
    profitShareRate: 0.15,
    entryStress: 4,
    winProb: 0.47,
    winMin: 0.04,
    winMax: 0.1,
    lossMin: 0.035,
    lossMax: 0.085,
    favCoins: ['BTC', 'ETH', 'SOL', 'XRP', 'TON', 'DOGE'],
  },
  {
    id: 'degen',
    nick: 'LeverageGoblin',
    avatar: '🔥',
    risk: 'high',
    ruRole: 'Мем-скальпер с высоким плечом',
    enRole: 'High-leverage meme scalper',
    ruStyle: 'Резкие иксы и глубокие просадки на PEPE/WIF. Комиссия 20%.',
    enStyle: 'Wild swings & big hits on PEPE/WIF. 20% profit share.',
    profitShareRate: 0.2,
    entryStress: 6,
    winProb: 0.38,
    winMin: 0.08,
    winMax: 0.2,
    lossMin: 0.05,
    lossMax: 0.12,
    favCoins: ['PEPE', 'WIF', 'SHIB', 'DOGE', 'APT'],
  },
];

function hashUnit(seed: number): number {
  let x = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}

function traderSalt(id: CopyTraderId): number {
  if (id === 'steady') return 101;
  if (id === 'momentum') return 211;
  if (id === 'whale') return 307;
  return 409;
}

const ALL_COIN_IDS: CoinId[] = INITIAL_COINS.map((c) => c.id);

function isWhaleHourWindow(slotMs: number): { active: boolean; coinId: CoinId } {
  const hourIndex = Math.floor(slotMs / 3600000);
  const secIntoHour = Math.floor((((slotMs % 3600000) + 3600000) % 3600000) / 1000);
  const coinIdx = Math.floor(hashUnit(hourIndex * 313 + 17) * ALL_COIN_IDS.length);
  return {
    active: secIntoHour >= 2700,
    coinId: ALL_COIN_IDS[coinIdx] || 'BTC',
  };
}

export function getCopyTraderDef(id: CopyTraderId): CopyTraderDef {
  return COPY_TRADERS.find((t) => t.id === id) || COPY_TRADERS[0];
}

export function getCopyHardCap(netWorth: number): number {
  const byNetWorth = Math.max(
    30,
    Math.floor(Math.max(0, Number(netWorth) || 0) * BALANCE.copy.maxNetWorthShare)
  );
  return Math.min(BALANCE.copy.maxStakeCap, byNetWorth);
}

export function getCopyMaxStake(balance: number, netWorth: number): number {
  return Math.max(
    0,
    Number(Math.min(getCopyHardCap(netWorth), Math.max(0, Number(balance) || 0)).toFixed(2))
  );
}

export function evaluateCopySlotTrade(traderId: CopyTraderId, slotId: number): {
  slotId: number;
  coinId: CoinId;
  side: 'LONG' | 'SHORT' | 'SPOT';
  leverage: number;
  returnFrac: number;
  whaleBoosted: boolean;
} {
  const def = getCopyTraderDef(traderId);
  const salt = traderSalt(traderId);
  const slotMs = slotId * BALANCE.copy.tradeIntervalMs;
  const whale = isWhaleHourWindow(slotMs);
  const whaleBoosted = traderId === 'whale' && whale.active;

  const uOutcome = hashUnit(slotId * 7919 + salt * 37 + 11);
  const uMag = hashUnit(slotId * 6133 + salt * 53 + 23);
  const uCoin = hashUnit(slotId * 4999 + salt * 71 + 31);
  const uSide = hashUnit(slotId * 3571 + salt * 97 + 43);

  const effWinProb = whaleBoosted ? Math.min(0.62, def.winProb + 0.09) : def.winProb;
  const isWin = uOutcome < effWinProb;
  const returnFrac = isWin
    ? def.winMin + uMag * (def.winMax - def.winMin)
    : -(def.lossMin + uMag * (def.lossMax - def.lossMin));

  const coinId = whaleBoosted
    ? whale.coinId
    : def.favCoins[Math.floor(uCoin * def.favCoins.length)] || 'BTC';
  const side: 'LONG' | 'SHORT' | 'SPOT' =
    traderId === 'steady'
      ? uSide < 0.75
        ? 'SPOT'
        : 'LONG'
      : uSide < 0.55
        ? 'LONG'
        : 'SHORT';
  const leverage =
    side === 'SPOT' ? 1 : traderId === 'degen' ? 25 : traderId === 'steady' ? 2 : 10;

  return {
    slotId,
    coinId,
    side,
    leverage,
    returnFrac: Number(returnFrac.toFixed(4)),
    whaleBoosted,
  };
}

export function getTraderRecentTrades(
  traderId: CopyTraderId,
  nowMs: number,
  count = 5
): Array<{
  slotId: number;
  coinId: CoinId;
  side: 'LONG' | 'SHORT' | 'SPOT';
  leverage: number;
  returnPct: number;
  whaleBoosted: boolean;
}> {
  const currentSlotId = Math.floor(nowMs / BALANCE.copy.tradeIntervalMs);
  const out = [];
  for (let i = 0; i < count; i++) {
    const slotId = currentSlotId - i;
    const tr = evaluateCopySlotTrade(traderId, slotId);
    out.push({
      slotId,
      coinId: tr.coinId,
      side: tr.side,
      leverage: tr.leverage,
      returnPct: Number((tr.returnFrac * 100).toFixed(2)),
      whaleBoosted: tr.whaleBoosted,
    });
  }
  return out;
}

export function getTrader24hSummary(traderId: CopyTraderId, nowMs: number): {
  winRatePct: number;
  roiPct: number;
} {
  const currentSlotId = Math.floor(nowMs / BALANCE.copy.tradeIntervalMs);
  let wins = 0;
  let equity = 1.0;
  const sampleCount = 24;
  for (let i = sampleCount - 1; i >= 0; i--) {
    const tr = evaluateCopySlotTrade(traderId, currentSlotId - i);
    if (tr.returnFrac > 0) wins += 1;
    equity = Math.max(0.1, equity * (1 + tr.returnFrac * 0.5));
  }
  return {
    winRatePct: Math.round((wins / sampleCount) * 100),
    roiPct: Number(((equity - 1) * 100).toFixed(1)),
  };
}

export function computeCopySessionState(pos: ActiveCopyPos, nowMs: number): CopySessionComputed {
  const intervalMs = BALANCE.copy.tradeIntervalMs;
  const currentSlotId = Math.floor(nowMs / intervalMs);
  const maxTrades = Math.max(1, pos.maxTrades || BALANCE.copy.maxTradesPerSession);
  const endSlotId = pos.startSlotId + maxTrades;
  const stopEquityFloor = Number((pos.investedUsd * (1 - pos.stopLossPct / 100)).toFixed(2));

  let equity = pos.netStakeUsd;
  const executedTrades: CopyExecutedTrade[] = [];
  let slTriggered = false;

  const lastEvalSlot = Math.min(currentSlotId, endSlotId);
  for (let slot = pos.startSlotId + 1; slot <= lastEvalSlot; slot++) {
    const tr = evaluateCopySlotTrade(pos.traderId, slot);
    const prevEq = equity;
    equity = Math.max(0, Number((prevEq * (1 + tr.returnFrac)).toFixed(2)));
    const pnlUsd = Number((equity - prevEq).toFixed(2));
    executedTrades.unshift({
      slotId: slot,
      coinId: tr.coinId,
      side: tr.side,
      leverage: tr.leverage,
      returnPct: Number((tr.returnFrac * 100).toFixed(2)),
      equityAfterUsd: equity,
      pnlUsd,
      whaleBoosted: tr.whaleBoosted,
    });
    if (equity <= stopEquityFloor) {
      slTriggered = true;
      break;
    }
  }

  const tradesDone = executedTrades.length;
  const isFinished = slTriggered || currentSlotId >= endSlotId;
  const grossProfit = Math.max(0, equity - pos.investedUsd);
  const profitShareUsd = Number((grossProfit * pos.profitShareRate).toFixed(2));
  const payoutUsd = Math.max(0, Number((equity - profitShareUsd).toFixed(2)));
  const pnlUsd = Number((payoutUsd - pos.investedUsd).toFixed(2));
  const roiPct =
    pos.investedUsd > 0 ? Number(((pnlUsd / pos.investedUsd) * 100).toFixed(1)) : 0;

  const nextSlotMs = (currentSlotId + 1) * intervalMs;
  const nextTradeSecLeft = isFinished ? 0 : Math.max(1, Math.ceil((nextSlotMs - nowMs) / 1000));

  return {
    tradesDone,
    maxTrades,
    executedTrades,
    currentEquityUsd: equity,
    profitShareUsd,
    payoutUsd,
    pnlUsd,
    roiPct,
    slTriggered,
    isFinished,
    nextTradeSecLeft,
  };
}
