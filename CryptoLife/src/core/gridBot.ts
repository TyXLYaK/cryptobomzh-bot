import { INITIAL_COINS, WHALE_DURATION_SEC } from '../data/gameData';
import type {
  Coin,
  CoinId,
  GameState,
  GridBotFill,
  GridBotHistoryEntry,
  GridBotPosition,
  GridBotPresetId,
  GridBotStatus,
} from '../types/game';

export interface GridBotPresetDef {
  id: GridBotPresetId;
  halfRangePct: number;
  ruTitle: string;
  enTitle: string;
  ruHint: string;
  enHint: string;
}

export const GRID_BOT_PRESETS: readonly GridBotPresetDef[] = [
  {
    id: 'narrow',
    halfRangePct: 0.02,
    ruTitle: 'Узкий ±2%',
    enTitle: 'Narrow ±2%',
    ruHint: 'Частые сделки в боковике',
    enHint: 'Fast fills in tight range',
  },
  {
    id: 'balanced',
    halfRangePct: 0.04,
    ruTitle: 'Средний ±4%',
    enTitle: 'Balanced ±4%',
    ruHint: 'Оптимум под обычный рынок',
    enHint: 'Optimal for normal swings',
  },
  {
    id: 'wide',
    halfRangePct: 0.08,
    ruTitle: 'Широкий ±8%',
    enTitle: 'Wide ±8%',
    ruHint: 'Под волатильные альты',
    enHint: 'Best for volatile alts',
  },
] as const;

export const GRID_BOT_LEVEL_OPTIONS = [4, 6, 8] as const;

export const GRID_BOT_LIMITS = {
  openFocusCost: 4,
  minBudgetUsd: 25,
  feeRate: 0.0004, // 0.04% maker fee for resting grid limit orders
  whaleSellBonusRate: 0.1, // +10% extra spread profit when selling active Whale Wave coin
  maxActiveBotsCap: 3,
  maxHistoryEntries: 20,
  maxRecentFills: 8,
  minRangePct: 0.015, // min 1.5% total corridor width
  maxRangePct: 0.5, // max 50% total corridor width
  defaultStopLossBelowPct: 8,
  maxStopLossBelowPct: 25,
  maxOfflineReplayMs: 12 * 60 * 60 * 1000, // up to 12h deterministic offline replay
  antiCheatClockSkewMs: 10 * 60_000,
  harvestBadgeUsd: 5,
} as const;

const GRID_COIN_IDS: CoinId[] = INITIAL_COINS.map((c) => c.id);

/**
 * Deterministic UTC `:50–:59` Whale Wave target coin (matches `marketFeed.ts` & `gameEngine.ts`).
 * Returns `null` outside the active 10-minute Whale Wave window.
 */
export function getActiveWhaleCoinAtMs(nowMs: number): CoinId | null {
  if (!Number.isFinite(nowMs) || nowMs <= 0) return null;
  const secTotal = Math.floor(nowMs / 1000);
  const secIntoHour = ((secTotal % 3600) + 3600) % 3600;
  if (secIntoHour < 3600 - WHALE_DURATION_SEC) return null;
  const hourIndex = Math.floor(secTotal / 3600);
  const x = Math.sin((hourIndex * 313 + 17) * 9301 + 49297) * 233280;
  const r = x - Math.floor(x);
  return GRID_COIN_IDS[Math.floor(r * GRID_COIN_IDS.length)] || 'BTC';
}

export function getGridBotMaxSlots(housingId?: string): number {
  switch (housingId) {
    case 'home_penthouse':
    case 'home_villa':
      return 3;
    case 'home_loft':
    case 'home_studio':
    case 'home_pod':
      return 2;
    default:
      return 1;
  }
}

export function getGridBotMaxTotalUsd(housingId?: string): number {
  switch (housingId) {
    case 'home_penthouse':
      return 1_500_000;
    case 'home_villa':
      return 500_000;
    case 'home_loft':
      return 180_000;
    case 'home_studio':
      return 60_000;
    case 'home_pod':
      return 20_000;
    case 'home_dorm':
      return 8_000;
    case 'home_basement':
      return 3_500;
    default:
      return 1_500;
  }
}

export function getGridLevelPrices(lowerPrice: number, upperPrice: number, levels: number): number[] {
  const safeLevels = Math.max(2, Math.min(12, Math.floor(levels)));
  const step = (upperPrice - lowerPrice) / safeLevels;
  const out: number[] = [];
  for (let i = 0; i <= safeLevels; i++) {
    out.push(Number((lowerPrice + step * i).toFixed(8)));
  }
  return out;
}

export function getGridLevelIndex(price: number, lowerPrice: number, upperPrice: number, levels: number): number {
  const safeLevels = Math.max(2, Math.min(12, Math.floor(levels)));
  if (upperPrice <= lowerPrice) return 0;
  if (price <= lowerPrice) return 0;
  if (price >= upperPrice) return safeLevels;
  const ratio = (price - lowerPrice) / (upperPrice - lowerPrice);
  return Math.max(0, Math.min(safeLevels, Math.round(ratio * safeLevels)));
}

export function getGridStepMetrics(
  lowerPrice: number,
  upperPrice: number,
  levels: number,
  budgetUsd: number
): {
  stepPct: number;
  orderUsd: number;
  estProfitPerRoundTripUsd: number;
  isFeeProfitable: boolean;
} {
  const safeLevels = Math.max(2, Math.min(12, Math.floor(levels)));
  const midPrice = Math.max(0.000001, (lowerPrice + upperPrice) / 2);
  const stepPrice = Math.max(0, (upperPrice - lowerPrice) / safeLevels);
  const stepPct = Number(((stepPrice / midPrice) * 100).toFixed(2));
  const orderUsd = budgetUsd > 0 ? budgetUsd / safeLevels : 0;
  const netSpreadPct = stepPct / 100 - GRID_BOT_LIMITS.feeRate * 2;
  const estProfitPerRoundTripUsd = Number(Math.max(0, orderUsd * netSpreadPct).toFixed(3));
  return {
    stepPct,
    orderUsd: Number(orderUsd.toFixed(2)),
    estProfitPerRoundTripUsd,
    isFeeProfitable: netSpreadPct >= 0.0015,
  };
}

export interface GridBotMetrics {
  currentPrice: number;
  coinValueUsd: number;
  totalEquityUsd: number;
  harvestableProfitUsd: number;
  totalPnlUsd: number;
  unrealizedPnlUsd: number;
  status: GridBotStatus;
  stopLossPrice: number | null;
  progressPct: number;
  stepPct: number;
}

export function getGridBotMetrics(bot: GridBotPosition, currentPrice: number): GridBotMetrics {
  const safePrice = Number.isFinite(currentPrice) && currentPrice > 0 ? currentPrice : bot.entryPrice;
  const coinValueUsd = Math.max(0, Number((bot.coinQty * safePrice).toFixed(2)));
  const totalEquityUsd = Number((Math.max(0, bot.cashReserveUsd) + coinValueUsd).toFixed(2));
  const harvestableProfitUsd = Number(
    Math.max(0, Math.min(bot.realizedProfitUsd, bot.cashReserveUsd)).toFixed(2)
  );
  const totalPnlUsd = Number(
    (totalEquityUsd + Math.max(0, bot.totalProfitHarvestedUsd) - bot.initialBudgetUsd).toFixed(2)
  );
  const unrealizedPnlUsd = Number((totalPnlUsd - Math.max(0, bot.realizedProfitUsd)).toFixed(2));
  const status: GridBotStatus =
    safePrice < bot.lowerPrice
      ? 'out_below'
      : safePrice > bot.upperPrice
        ? 'out_above'
        : 'active';
  const stopLossPrice =
    typeof bot.stopLossBelowPct === 'number' && bot.stopLossBelowPct > 0
      ? Number((bot.lowerPrice * (1 - bot.stopLossBelowPct / 100)).toFixed(8))
      : null;
  const span = Math.max(0.000001, bot.upperPrice - bot.lowerPrice);
  const progressPct = Math.max(0, Math.min(100, Math.round(((safePrice - bot.lowerPrice) / span) * 100)));
  const midPrice = Math.max(0.000001, (bot.lowerPrice + bot.upperPrice) / 2);
  const stepPct = Number((((bot.upperPrice - bot.lowerPrice) / Math.max(1, bot.levels) / midPrice) * 100).toFixed(2));

  return {
    currentPrice: safePrice,
    coinValueUsd,
    totalEquityUsd,
    harvestableProfitUsd,
    totalPnlUsd,
    unrealizedPnlUsd,
    status,
    stopLossPrice,
    progressPct,
    stepPct,
  };
}

export function getGridBotsValueUsd(
  bots: GridBotPosition[] | undefined,
  coins: Array<{ id: CoinId; price: number }>
): number {
  if (!Array.isArray(bots) || bots.length === 0) return 0;
  const priceMap = new Map<CoinId, number>();
  for (const c of coins) priceMap.set(c.id, c.price);
  for (const base of INITIAL_COINS) {
    if (!priceMap.has(base.id)) priceMap.set(base.id, base.price);
  }
  let total = 0;
  for (const bot of bots) {
    if (!bot) continue;
    const price = priceMap.get(bot.coinId) ?? bot.entryPrice ?? 0;
    const coinUsd = Math.max(0, Number(bot.coinQty) || 0) * Math.max(0, price);
    total += Math.max(0, Number(bot.cashReserveUsd) || 0) + coinUsd;
  }
  return Number(total.toFixed(2));
}

export function hasGridBotActionableBadge(
  bots: GridBotPosition[] | undefined,
  coins: Coin[]
): boolean {
  if (!Array.isArray(bots) || bots.length === 0) return false;
  const priceMap = new Map(coins.map((c) => [c.id, c.price]));
  return bots.some((bot) => {
    const price = priceMap.get(bot.coinId) ?? bot.entryPrice;
    const m = getGridBotMetrics(bot, price);
    return m.status !== 'active' || m.harvestableProfitUsd >= GRID_BOT_LIMITS.harvestBadgeUsd;
  });
}

function formatShortTime(nowMs: number): string {
  const d = new Date(nowMs);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export interface SingleGridBotStepResult {
  bot: GridBotPosition | null;
  changed: boolean;
  fillsCount: number;
  stopLoss: { coinId: CoinId; pnlUsd: number; returnedUsd: number } | null;
  historyEntry: GridBotHistoryEntry | null;
}

/**
 * Pure single-bot price evaluation shared identically by live client ticks,
 * tab-sleep catch-up, and server-authoritative offline replay (up to 12h).
 * Applies 0.04% maker fee + 10% Whale Wave spread bonus on active whale coin sells.
 */
export function stepSingleGridBotAtPrice(
  bot: GridBotPosition,
  curPrice: number,
  nowMs: number,
  day: number,
  opts?: {
    levelPrices?: number[];
    whaleCoinId?: CoinId | null;
    stampEvalAtMs?: boolean;
  }
): SingleGridBotStepResult {
  if (!Number.isFinite(curPrice) || curPrice <= 0) {
    return { bot, changed: false, fillsCount: 0, stopLoss: null, historyEntry: null };
  }

  const feeRate = GRID_BOT_LIMITS.feeRate;

  // 1. Check optional Stop-Loss below lower bound
  if (
    typeof bot.stopLossBelowPct === 'number' &&
    bot.stopLossBelowPct > 0 &&
    curPrice <= bot.lowerPrice * (1 - bot.stopLossBelowPct / 100)
  ) {
    const coinCash = bot.coinQty * curPrice * (1 - feeRate);
    const returnedUsd = Number(Math.max(0, bot.cashReserveUsd + coinCash).toFixed(2));
    const pnlUsd = Number(
      (returnedUsd + bot.totalProfitHarvestedUsd - bot.initialBudgetUsd).toFixed(2)
    );
    return {
      bot: null,
      changed: true,
      fillsCount: 0,
      stopLoss: { coinId: bot.coinId, pnlUsd, returnedUsd },
      historyEntry: {
        id: `gbh_${Math.floor(nowMs)}_${bot.coinId}_sl`,
        coinId: bot.coinId,
        reason: 'stop_loss',
        initialBudgetUsd: bot.initialBudgetUsd,
        returnedUsd,
        pnlUsd,
        tradesCount: bot.tradesCount,
        day,
        time: formatShortTime(nowMs),
      },
    };
  }

  const safeLevels = Math.max(2, Math.min(12, Math.floor(bot.levels)));
  const levelPrices =
    opts?.levelPrices ?? getGridLevelPrices(bot.lowerPrice, bot.upperPrice, safeLevels);
  let curIdx = Math.max(0, Math.min(safeLevels, Math.floor(bot.lastLevelIdx)));

  // True limit-order stepping: next BUY sits 1 full step below curIdx, next SELL sits 1 full step above curIdx.
  // Small oscillations around a single grid line execute 0 trades (no jitter arbitrage).
  const canBuyStep = curIdx > 0 && curPrice <= levelPrices[curIdx - 1];
  const canSellStep = curIdx < safeLevels && curPrice >= levelPrices[curIdx + 1];
  if (!canBuyStep && !canSellStep) {
    if (opts?.stampEvalAtMs) {
      return {
        bot: { ...bot, lastEvalAtMs: Math.floor(nowMs) },
        changed: false,
        fillsCount: 0,
        stopLoss: null,
        historyEntry: null,
      };
    }
    return { bot, changed: false, fillsCount: 0, stopLoss: null, historyEntry: null };
  }

  const timeStr = formatShortTime(nowMs);
  const whaleCoinId =
    opts && opts.whaleCoinId !== undefined ? opts.whaleCoinId : getActiveWhaleCoinAtMs(nowMs);
  const whaleBonusMult = whaleCoinId === bot.coinId ? GRID_BOT_LIMITS.whaleSellBonusRate : 0;

  const orderUsdBase = bot.initialBudgetUsd / safeLevels;
  const stepPrice = (bot.upperPrice - bot.lowerPrice) / safeLevels;
  let cashReserve = bot.cashReserveUsd;
  let coinQty = bot.coinQty;
  let realizedProfit = bot.realizedProfitUsd;
  let tradesCount = bot.tradesCount;
  let lastFillAtMs = bot.lastFillAtMs;
  let fillsCount = 0;
  const recentFills: GridBotFill[] = Array.isArray(bot.recentFills) ? [...bot.recentFills] : [];
  let botChanged = false;

  if (canBuyStep) {
    while (curIdx > 0 && curPrice <= levelPrices[curIdx - 1]) {
      const targetIdx = curIdx - 1;
      const fillPrice = levelPrices[targetIdx];
      curIdx = targetIdx;
      if (cashReserve < 0.5 || fillPrice <= 0) continue;
      const spendUsd = Math.min(cashReserve, orderUsdBase);
      const boughtQty = (spendUsd * (1 - feeRate)) / fillPrice;
      if (!(boughtQty > 0)) continue;
      cashReserve = Number(Math.max(0, cashReserve - spendUsd).toFixed(4));
      coinQty = Number((coinQty + boughtQty).toFixed(6));
      tradesCount += 1;
      fillsCount += 1;
      lastFillAtMs = Math.floor(nowMs);
      botChanged = true;
      recentFills.unshift({
        side: 'buy',
        levelIdx: targetIdx,
        price: fillPrice,
        qty: Number(boughtQty.toFixed(6)),
        profitUsd: 0,
        time: timeStr,
      });
    }
  } else if (canSellStep) {
    while (curIdx < safeLevels && curPrice >= levelPrices[curIdx + 1]) {
      const targetIdx = curIdx + 1;
      const fillPrice = levelPrices[targetIdx];
      curIdx = targetIdx;
      if (coinQty <= 0 || fillPrice <= 0) continue;
      const targetQty = orderUsdBase / fillPrice;
      const sellQty = Math.min(coinQty, targetQty);
      const grossUsd = sellQty * fillPrice;
      if (grossUsd < 0.5) continue;
      const netUsd = grossUsd * (1 - feeRate);
      const spreadRatio = stepPrice / fillPrice;
      const baseRoundTripProfit = Math.max(0, grossUsd * spreadRatio - grossUsd * feeRate * 2);
      const whaleBonusUsd = whaleBonusMult > 0 ? baseRoundTripProfit * whaleBonusMult : 0;
      const totalRoundTripProfit = baseRoundTripProfit + whaleBonusUsd;

      coinQty = Number(Math.max(0, coinQty - sellQty).toFixed(6));
      cashReserve = Number((cashReserve + netUsd + whaleBonusUsd).toFixed(4));
      realizedProfit = Number((realizedProfit + totalRoundTripProfit).toFixed(4));
      tradesCount += 1;
      fillsCount += 1;
      lastFillAtMs = Math.floor(nowMs);
      botChanged = true;
      recentFills.unshift({
        side: 'sell',
        levelIdx: targetIdx,
        price: fillPrice,
        qty: Number(sellQty.toFixed(6)),
        profitUsd: Number(totalRoundTripProfit.toFixed(2)),
        time: timeStr,
      });
    }
  }

  if (botChanged || curIdx !== bot.lastLevelIdx) {
    return {
      bot: {
        ...bot,
        cashReserveUsd: cashReserve,
        coinQty,
        lastLevelIdx: curIdx,
        realizedProfitUsd: realizedProfit,
        tradesCount,
        lastFillAtMs,
        lastEvalAtMs: Math.floor(nowMs),
        recentFills: recentFills.slice(0, GRID_BOT_LIMITS.maxRecentFills),
      },
      changed: true,
      fillsCount,
      stopLoss: null,
      historyEntry: null,
    };
  }

  return {
    bot: opts?.stampEvalAtMs ? { ...bot, lastEvalAtMs: Math.floor(nowMs) } : bot,
    changed: false,
    fillsCount: 0,
    stopLoss: null,
    historyEntry: null,
  };
}

export interface GridBotTickResult {
  state: GameState;
  changed: boolean;
  fillsCount: number;
  stopLosses: Array<{ coinId: CoinId; pnlUsd: number; returnedUsd: number }>;
  lastFillCoinId: CoinId | null;
}

/**
 * Pure tick processor for active spot Grid Bots.
 * Executes simulated buy/sell fills whenever live market price crosses grid lines,
 * updating cashReserveUsd, coinQty, realizedProfitUsd, and triggering optional Stop-Loss.
 */
export function stepGridBots(
  state: GameState,
  coins: Coin[],
  nowMs = Date.now()
): GridBotTickResult {
  const bots = state.gridBots;
  if (!Array.isArray(bots) || bots.length === 0) {
    return { state, changed: false, fillsCount: 0, stopLosses: [], lastFillCoinId: null };
  }
  const priceMap = new Map<CoinId, number>(coins.map((c) => [c.id, c.price]));
  const whaleCoinId = getActiveWhaleCoinAtMs(nowMs);

  let changed = false;
  let fillsCount = 0;
  let lastFillCoinId: CoinId | null = null;
  let balanceDelta = 0;
  const stopLosses: Array<{ coinId: CoinId; pnlUsd: number; returnedUsd: number }> = [];
  const nextHistory: GridBotHistoryEntry[] = Array.isArray(state.gridBotHistory)
    ? [...state.gridBotHistory]
    : [];
  const nextBots: GridBotPosition[] = [];

  for (const bot of bots) {
    const curPrice = priceMap.get(bot.coinId);
    if (!curPrice || curPrice <= 0) {
      nextBots.push(bot);
      continue;
    }

    const res = stepSingleGridBotAtPrice(bot, curPrice, nowMs, state.day, { whaleCoinId });
    if (res.stopLoss) {
      balanceDelta += res.stopLoss.returnedUsd;
      changed = true;
      stopLosses.push(res.stopLoss);
      if (res.historyEntry) nextHistory.unshift(res.historyEntry);
      continue;
    }
    if (res.changed) {
      changed = true;
      if (res.fillsCount > 0) {
        fillsCount += res.fillsCount;
        lastFillCoinId = bot.coinId;
      }
    }
    if (res.bot) nextBots.push(res.bot);
  }

  if (!changed) {
    return { state, changed: false, fillsCount: 0, stopLosses: [], lastFillCoinId: null };
  }

  return {
    state: {
      ...state,
      balance: Number((state.balance + balanceDelta).toFixed(2)),
      gridBots: nextBots,
      gridBotHistory: nextHistory.slice(0, GRID_BOT_LIMITS.maxHistoryEntries),
    },
    changed: true,
    fillsCount,
    stopLosses,
    lastFillCoinId,
  };
}

export function sanitizeGridBots(
  raw: unknown,
  validCoinIds: Set<string>,
  nowMs = Date.now()
): GridBotPosition[] {
  if (!Array.isArray(raw)) return [];
  const out: GridBotPosition[] = [];
  for (const item of raw.slice(0, GRID_BOT_LIMITS.maxActiveBotsCap)) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const rec = item as Partial<GridBotPosition>;
    const coinId = String(rec.coinId || '');
    const lowerPrice = Number(rec.lowerPrice);
    const upperPrice = Number(rec.upperPrice);
    const levels = Math.floor(Number(rec.levels));
    const initialBudgetUsd = Number(rec.initialBudgetUsd);
    const entryPrice = Number(rec.entryPrice);
    const cashReserveUsd = Number(rec.cashReserveUsd);
    const coinQty = Number(rec.coinQty);
    const realizedProfitUsd = Number(rec.realizedProfitUsd);
    const harvestedUsd = Number(rec.totalProfitHarvestedUsd);
    const tradesCount = Math.floor(Number(rec.tradesCount));
    const startedAtMs = Number(rec.startedAtMs);
    const lastFillAtMs = Number(rec.lastFillAtMs);
    const lastEvalAtMs = Number(rec.lastEvalAtMs);
    const stopLossRaw = rec.stopLossBelowPct;

    const rangeRatio = entryPrice > 0 ? (upperPrice - lowerPrice) / entryPrice : 0;
    if (
      !validCoinIds.has(coinId) ||
      !Number.isFinite(lowerPrice) ||
      !Number.isFinite(upperPrice) ||
      lowerPrice <= 0 ||
      upperPrice <= lowerPrice ||
      rangeRatio < GRID_BOT_LIMITS.minRangePct * 0.9 ||
      rangeRatio > GRID_BOT_LIMITS.maxRangePct * 1.1 ||
      !Number.isFinite(initialBudgetUsd) ||
      initialBudgetUsd < GRID_BOT_LIMITS.minBudgetUsd ||
      initialBudgetUsd > 10_000_000 ||
      !Number.isFinite(entryPrice) ||
      entryPrice <= 0 ||
      !Number.isFinite(cashReserveUsd) ||
      cashReserveUsd < 0 ||
      !Number.isFinite(coinQty) ||
      coinQty < 0 ||
      !Number.isFinite(levels) ||
      levels < 2 ||
      levels > 12
    ) {
      continue;
    }

    const safeStart =
      Number.isFinite(startedAtMs) && startedAtMs > 0
        ? Math.min(Math.floor(startedAtMs), nowMs + GRID_BOT_LIMITS.antiCheatClockSkewMs)
        : nowMs;
    const safeLastFill =
      Number.isFinite(lastFillAtMs) && lastFillAtMs >= safeStart
        ? Math.min(Math.floor(lastFillAtMs), nowMs + GRID_BOT_LIMITS.antiCheatClockSkewMs)
        : safeStart;
    const safeLastEval =
      Number.isFinite(lastEvalAtMs) && lastEvalAtMs >= safeStart
        ? Math.min(Math.floor(lastEvalAtMs), nowMs + GRID_BOT_LIMITS.antiCheatClockSkewMs)
        : safeLastFill;
    const safeStopLoss =
      typeof stopLossRaw === 'number' &&
      Number.isFinite(stopLossRaw) &&
      stopLossRaw > 0 &&
      stopLossRaw <= GRID_BOT_LIMITS.maxStopLossBelowPct
        ? Number(stopLossRaw.toFixed(1))
        : null;
    const safeLastLevelIdx = Math.max(
      0,
      Math.min(
        levels,
        Number.isFinite(Number(rec.lastLevelIdx))
          ? Math.floor(Number(rec.lastLevelIdx))
          : getGridLevelIndex(entryPrice, lowerPrice, upperPrice, levels)
      )
    );
    const safeFills: GridBotFill[] = Array.isArray(rec.recentFills)
      ? rec.recentFills
          .slice(0, GRID_BOT_LIMITS.maxRecentFills)
          .filter(
            (f): f is GridBotFill =>
              Boolean(f) &&
              (f.side === 'buy' || f.side === 'sell') &&
              Number.isFinite(Number(f.price)) &&
              Number(f.price) > 0 &&
              Number.isFinite(Number(f.qty)) &&
              Number(f.qty) >= 0
          )
      : [];

    out.push({
      id: typeof rec.id === 'string' && rec.id.trim() ? rec.id.trim().slice(0, 64) : `gb_${safeStart}_${out.length}`,
      coinId: coinId as CoinId,
      lowerPrice: Number(lowerPrice.toFixed(8)),
      upperPrice: Number(upperPrice.toFixed(8)),
      levels,
      initialBudgetUsd: Number(initialBudgetUsd.toFixed(2)),
      entryPrice: Number(entryPrice.toFixed(8)),
      cashReserveUsd: Number(cashReserveUsd.toFixed(4)),
      coinQty: Number(coinQty.toFixed(6)),
      lastLevelIdx: safeLastLevelIdx,
      realizedProfitUsd: Number.isFinite(realizedProfitUsd) && realizedProfitUsd >= 0 ? Number(realizedProfitUsd.toFixed(4)) : 0,
      totalProfitHarvestedUsd: Number.isFinite(harvestedUsd) && harvestedUsd >= 0 ? Number(harvestedUsd.toFixed(2)) : 0,
      tradesCount: Number.isFinite(tradesCount) && tradesCount >= 0 ? tradesCount : 0,
      stopLossBelowPct: safeStopLoss,
      startedAtMs: safeStart,
      lastFillAtMs: safeLastFill,
      lastEvalAtMs: safeLastEval,
      recentFills: safeFills,
    });
  }
  return out;
}
