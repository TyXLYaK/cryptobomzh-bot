import { INITIAL_COINS } from '../data/gameData';
import type {
  ActiveCopyPos,
  CoinId,
  CopyTraderProfile,
  CopyTraderRecentTrade,
  CopyTraderStyle,
} from '../types/game';
import type { LeaderRow } from '../utils/api/transport';
import { BALANCE, getHousingStakeCapMult } from './balance';

export interface CopyStyleParams {
  style: CopyTraderStyle;
  risk: 'low' | 'medium' | 'high';
  ruLabel: string;
  enLabel: string;
  profitShareRate: number;
  entryStress: number;
  winProb: number;
  winMin: number;
  winMax: number;
  lossMin: number;
  lossMax: number;
  defaultLev: number;
}

export const COPY_STYLE_PARAMS: Record<CopyTraderStyle, CopyStyleParams> = {
  steady: {
    style: 'steady',
    risk: 'low',
    ruLabel: 'Спот и плавный свинг',
    enLabel: 'Steady spot & low-lev',
    profitShareRate: 0.1,
    entryStress: 4,
    winProb: 0.54,
    winMin: 0.018,
    winMax: 0.038,
    lossMin: 0.018,
    lossMax: 0.042,
    defaultLev: 2,
  },
  momentum: {
    style: 'momentum',
    risk: 'medium',
    ruLabel: 'Тренды и плечо x5–x10',
    enLabel: 'Momentum & x5–x10 lev',
    profitShareRate: 0.15,
    entryStress: 7,
    winProb: 0.48,
    winMin: 0.035,
    winMax: 0.085,
    lossMin: 0.03,
    lossMax: 0.075,
    defaultLev: 10,
  },
  degen: {
    style: 'degen',
    risk: 'high',
    ruLabel: 'Агрессивный скальпинг',
    enLabel: 'Aggressive high-lev scalp',
    profitShareRate: 0.2,
    entryStress: 10,
    winProb: 0.38,
    winMin: 0.08,
    winMax: 0.2,
    lossMin: 0.05,
    lossMax: 0.12,
    defaultLev: 25,
  },
};

export interface CopyExecutedTrade {
  slotId: number;
  coinId: CoinId;
  side: 'LONG' | 'SHORT' | 'SPOT';
  leverage: number;
  returnPct: number;
  equityAfterUsd: number;
  pnlUsd: number;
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

const ALL_COIN_IDS: CoinId[] = INITIAL_COINS.map((c) => c.id);
const VALID_COIN_SET = new Set<string>(ALL_COIN_IDS);

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function hashUnit(seed: number): number {
  let x = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}

export function normalizeCopyStyle(style: unknown): CopyTraderStyle {
  if (style === 'momentum' || style === 'degen') return style;
  return 'steady';
}

export function normalizeFavCoins(raw: unknown, seedStr = 'BTC'): CoinId[] {
  const out: CoinId[] = [];
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (typeof item === 'string' && VALID_COIN_SET.has(item) && !out.includes(item as CoinId)) {
        out.push(item as CoinId);
      }
      if (out.length >= 6) break;
    }
  }
  if (out.length > 0) return out;

  const salt = hashString(seedStr);
  const picks: CoinId[] = [];
  for (let i = 0; i < 4; i++) {
    const idx = Math.floor(hashUnit(salt + i * 97) * ALL_COIN_IDS.length);
    const c = ALL_COIN_IDS[idx] || 'BTC';
    if (!picks.includes(c)) picks.push(c);
  }
  return picks.length > 0 ? picks : ['BTC', 'ETH', 'SOL', 'TON'];
}

export function getCopyStyleParams(style: CopyTraderStyle): CopyStyleParams {
  return COPY_STYLE_PARAMS[style] || COPY_STYLE_PARAMS.steady;
}

export function getCopyHardCap(netWorth: number, housingId?: string): number {
  const scaledCap = Math.round(BALANCE.copy.maxStakeCap * getHousingStakeCapMult(housingId));
  const byNetWorth = Math.max(
    30,
    Math.floor(Math.max(0, Number(netWorth) || 0) * BALANCE.copy.maxNetWorthShare)
  );
  return Math.min(scaledCap, byNetWorth);
}

export function getCopyMaxStake(balance: number, netWorth: number, housingId?: string): number {
  return Math.max(
    0,
    Number(Math.min(getCopyHardCap(netWorth, housingId), Math.max(0, Number(balance) || 0)).toFixed(2))
  );
}

export function evaluateCopySlotTrade(
  traderId: string,
  style: CopyTraderStyle,
  favCoins: readonly CoinId[],
  slotId: number
): {
  slotId: number;
  coinId: CoinId;
  side: 'LONG' | 'SHORT' | 'SPOT';
  leverage: number;
  returnFrac: number;
} {
  const def = getCopyStyleParams(style);
  const salt = (hashString(traderId) % 10000) + 17;
  const pool = favCoins.length > 0 ? favCoins : (['BTC', 'ETH', 'SOL', 'TON'] as const);

  const uOutcome = hashUnit(slotId * 7919 + salt * 37 + 11);
  const uMag = hashUnit(slotId * 6133 + salt * 53 + 23);
  const uCoin = hashUnit(slotId * 4999 + salt * 71 + 31);
  const uSide = hashUnit(slotId * 3571 + salt * 97 + 43);

  const isWin = uOutcome < def.winProb;
  const returnFrac = isWin
    ? def.winMin + uMag * (def.winMax - def.winMin)
    : -(def.lossMin + uMag * (def.lossMax - def.lossMin));

  const coinId = pool[Math.floor(uCoin * pool.length)] || 'BTC';
  const side: 'LONG' | 'SHORT' | 'SPOT' =
    style === 'steady'
      ? uSide < 0.72
        ? 'SPOT'
        : 'LONG'
      : uSide < 0.56
        ? 'LONG'
        : 'SHORT';
  const leverage = side === 'SPOT' ? 1 : def.defaultLev;

  return {
    slotId,
    coinId,
    side,
    leverage,
    returnFrac: Number(returnFrac.toFixed(4)),
  };
}

export function getTraderPreviewTrades(
  traderId: string,
  style: CopyTraderStyle,
  favCoins: readonly CoinId[],
  nowMs: number,
  count = 4
): CopyTraderRecentTrade[] {
  const currentSlotId = Math.floor(nowMs / BALANCE.copy.tradeIntervalMs);
  const out: CopyTraderRecentTrade[] = [];
  for (let i = 0; i < count; i++) {
    const tr = evaluateCopySlotTrade(traderId, style, favCoins, currentSlotId - i);
    out.push({
      coinId: tr.coinId,
      side: tr.side,
      leverage: tr.leverage,
      returnPct: Number((tr.returnFrac * 100).toFixed(1)),
    });
  }
  return out;
}

export function buildCopyTraderFromLeaderRow(
  row: LeaderRow,
  rank: number,
  nowMs = Date.now()
): CopyTraderProfile {
  const seed = hashString(row.id);
  const stylePick = seed % 3;
  const style: CopyTraderStyle =
    rank <= 3
      ? stylePick === 0
        ? 'momentum'
        : stylePick === 1
          ? 'degen'
          : 'steady'
      : stylePick === 0
        ? 'steady'
        : stylePick === 1
          ? 'momentum'
          : 'degen';
  const params = getCopyStyleParams(style);
  const favCoins = normalizeFavCoins(null, row.id);
  const recentTrades = getTraderPreviewTrades(row.id, style, favCoins, nowMs, 4);
  const wins = recentTrades.filter((t) => t.returnPct > 0).length;
  const winRatePct = Math.round(44 + (wins / recentTrades.length) * 20);

  return {
    id: row.id,
    rank,
    nick: row.nick,
    avatar: row.avatar || '👤',
    tag: row.tag || '',
    isOnline: Boolean(row.isOnline),
    points: Number(row.points) || 0,
    netWorth: 0,
    tradesCount: 0,
    dailyPnl: 0,
    winRatePct,
    style,
    profitShareRate: params.profitShareRate,
    entryStress: params.entryStress,
    favCoins,
    recentTrades,
  };
}

export function computeCopySessionState(pos: ActiveCopyPos, nowMs: number): CopySessionComputed {
  const intervalMs = BALANCE.copy.tradeIntervalMs;
  const currentSlotId = Math.floor(nowMs / intervalMs);
  const maxTrades = Math.max(1, pos.maxTrades || BALANCE.copy.maxTradesPerSession);
  const endSlotId = pos.startSlotId + maxTrades;
  const stopEquityFloor = Number((pos.investedUsd * (1 - pos.stopLossPct / 100)).toFixed(2));
  const style = normalizeCopyStyle(pos.traderStyle);
  const favCoins = normalizeFavCoins(pos.favCoins, pos.traderId);

  let equity = pos.netStakeUsd;
  const executedTrades: CopyExecutedTrade[] = [];
  let slTriggered = false;

  const lastEvalSlot = Math.min(currentSlotId, endSlotId);
  for (let slot = pos.startSlotId + 1; slot <= lastEvalSlot; slot++) {
    const tr = evaluateCopySlotTrade(pos.traderId, style, favCoins, slot);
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
