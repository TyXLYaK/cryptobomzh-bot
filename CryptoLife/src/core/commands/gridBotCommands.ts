import type { GameState, GridBotHistoryEntry, GridBotPosition } from '../../types/game';
import { formatUsd, getActionFocusCost, getUpdatedAvgEntry } from '../../utils/gameEngine';
import {
  getGridBotMaxSlots,
  getGridBotMaxTotalUsd,
  getGridBotsValueUsd,
  getGridLevelIndex,
  getGridStepMetrics,
  GRID_BOT_LIMITS,
} from '../gridBot';
import { isFeatureUnlocked } from '../unlocks';
import {
  type CommandContext,
  type CommandResult,
  type GameCommand,
  clampFocus,
  fail,
  notEnoughFocusMsg,
} from './types';

function formatNowTime(nowMs: number): string {
  const d = new Date(nowMs);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function appendGridHistory(
  prev: GridBotHistoryEntry[] | undefined,
  entry: GridBotHistoryEntry
): GridBotHistoryEntry[] {
  const base = Array.isArray(prev) ? prev : [];
  return [entry, ...base].slice(0, GRID_BOT_LIMITS.maxHistoryEntries);
}

export function handleGridBotCommand(
  state: GameState,
  cmd: GameCommand,
  ctx: CommandContext
): CommandResult | null {
  switch (cmd.type) {
    case 'openGridBot': {
      const nowMs = typeof cmd.nowMs === 'number' && Number.isFinite(cmd.nowMs) ? cmd.nowMs : Date.now();
      if (!isFeatureUnlocked('grid_bot', state, ctx.coins)) {
        return fail(state, 'locked', {
          ru: 'Грид-бот откроется на 8-м этапе прогрессии (1 опцион или 10 сделок)',
          en: 'Grid Bot unlocks at Stage 8 (1 Option or 10 trades)',
        });
      }
      const coin = ctx.coins.find((c) => c.id === cmd.coinId);
      if (!coin || coin.price <= 0) {
        return fail(state, 'invalid', { ru: 'Монета не найдена', en: 'Coin not found' });
      }

      const bots = Array.isArray(state.gridBots) ? state.gridBots : [];
      const maxSlots = getGridBotMaxSlots(state.housingId);
      if (bots.length >= maxSlots) {
        return fail(state, 'limit', {
          ru: `Все слоты грид-ботов заняты (${bots.length}/${maxSlots}) — улучши жильё`,
          en: `All grid bot slots are full (${bots.length}/${maxSlots}) — upgrade housing`,
        });
      }

      const budgetUsd = Number(Number(cmd.budgetUsd).toFixed(2));
      if (!Number.isFinite(budgetUsd) || budgetUsd < GRID_BOT_LIMITS.minBudgetUsd) {
        return fail(state, 'invalid', {
          ru: `Минимальный бюджет бота — $${GRID_BOT_LIMITS.minBudgetUsd}`,
          en: `Minimum bot budget is $${GRID_BOT_LIMITS.minBudgetUsd}`,
        });
      }
      if (budgetUsd > state.balance + 0.001) {
        return fail(state, 'noMoney', {
          ru: 'Недостаточно наличных для запуска бота',
          en: 'Not enough cash to launch bot',
        });
      }

      const maxTotalUsd = getGridBotMaxTotalUsd(state.housingId);
      const currentBotsUsd = getGridBotsValueUsd(bots, ctx.coins);
      if (currentBotsUsd + budgetUsd > maxTotalUsd + 0.01) {
        return fail(state, 'limit', {
          ru: `Лимит грид-ботов для жилья: $${maxTotalUsd.toLocaleString('en-US')}`,
          en: `Housing grid bot cap: $${maxTotalUsd.toLocaleString('en-US')}`,
        });
      }

      const lowerPrice = Number(cmd.lowerPrice);
      const upperPrice = Number(cmd.upperPrice);
      const levels = Math.floor(Number(cmd.levels));
      if (
        !Number.isFinite(lowerPrice) ||
        !Number.isFinite(upperPrice) ||
        lowerPrice <= 0 ||
        upperPrice <= lowerPrice ||
        levels < 4 ||
        levels > 8
      ) {
        return fail(state, 'invalid', {
          ru: 'Проверь границы коридора и число уровней (4–8)',
          en: 'Check corridor bounds and grid levels (4–8)',
        });
      }

      const rangePct = (upperPrice - lowerPrice) / coin.price;
      if (rangePct < GRID_BOT_LIMITS.minRangePct || rangePct > GRID_BOT_LIMITS.maxRangePct) {
        return fail(state, 'invalid', {
          ru: 'Ширина коридора должна быть от 1.5% до 50%',
          en: 'Corridor width must be between 1.5% and 50%',
        });
      }
      if (coin.price <= lowerPrice || coin.price >= upperPrice) {
        return fail(state, 'invalid', {
          ru: 'Текущая цена должна быть внутри коридора',
          en: 'Current price must sit inside the corridor',
        });
      }
      const stepMetrics = getGridStepMetrics(lowerPrice, upperPrice, levels, budgetUsd);
      if (!stepMetrics.isFeeProfitable) {
        return fail(state, 'invalid', {
          ru: 'Шаг сетки слишком узкий для комиссии 0.04% — расширь коридор или уменьши число уровней',
          en: 'Grid step is too tight for 0.04% maker fee — widen range or lower grid count',
        });
      }

      const focusCost = getActionFocusCost(state, GRID_BOT_LIMITS.openFocusCost);
      if (state.focus < focusCost) {
        return fail(state, 'noFocus', notEnoughFocusMsg(focusCost, state.focus));
      }

      const stopLossBelowPct =
        typeof cmd.stopLossBelowPct === 'number' &&
        Number.isFinite(cmd.stopLossBelowPct) &&
        cmd.stopLossBelowPct > 0
          ? Math.min(GRID_BOT_LIMITS.maxStopLossBelowPct, Number(cmd.stopLossBelowPct.toFixed(1)))
          : null;

      // Balanced spot split: 50% USD reserve for Buy grids + 50% coin for Sell grids
      const cashHalfUsd = Number((budgetUsd * 0.5).toFixed(4));
      const coinHalfUsd = budgetUsd - cashHalfUsd;
      const boughtCoinQty = Number(
        ((coinHalfUsd * (1 - GRID_BOT_LIMITS.feeRate)) / coin.price).toFixed(6)
      );
      const startLevelIdx = getGridLevelIndex(coin.price, lowerPrice, upperPrice, levels);

      const newBot: GridBotPosition = {
        id: `gb_${nowMs}_${bots.length}_${coin.id}`,
        coinId: coin.id,
        lowerPrice: Number(lowerPrice.toFixed(8)),
        upperPrice: Number(upperPrice.toFixed(8)),
        levels,
        initialBudgetUsd: budgetUsd,
        entryPrice: Number(coin.price.toFixed(8)),
        cashReserveUsd: cashHalfUsd,
        coinQty: boughtCoinQty,
        lastLevelIdx: startLevelIdx,
        realizedProfitUsd: 0,
        totalProfitHarvestedUsd: 0,
        tradesCount: 0,
        stopLossBelowPct,
        startedAtMs: nowMs,
        lastFillAtMs: nowMs,
        lastEvalAtMs: nowMs,
        recentFills: [],
      };

      return {
        ok: true,
        sfx: 'trade',
        msg: {
          ru: `Грид-бот ${coin.name} запущен · ${levels} уровн. · ${formatUsd(budgetUsd)}`,
          en: `Grid bot ${coin.name} started · ${levels} grids · ${formatUsd(budgetUsd)}`,
        },
        state: {
          ...state,
          balance: Number(Math.max(0, state.balance - budgetUsd).toFixed(2)),
          focus: clampFocus(state, state.focus - focusCost),
          gridBots: [newBot, ...bots],
        },
      };
    }

    case 'harvestGridBotProfit': {
      const nowMs = typeof cmd.nowMs === 'number' && Number.isFinite(cmd.nowMs) ? cmd.nowMs : Date.now();
      const bots = Array.isArray(state.gridBots) ? state.gridBots : [];
      const idx = bots.findIndex((b) => b.id === cmd.botId);
      if (idx < 0) return fail(state, 'invalid', { ru: 'Бот не найден', en: 'Bot not found' });

      const bot = bots[idx];
      const harvestUsd =
        Math.floor(Math.max(0, Math.min(bot.realizedProfitUsd, bot.cashReserveUsd)) * 100) / 100;
      if (harvestUsd < 0.01) {
        return fail(state, 'invalid', {
          ru: 'Свободной прибыли пока недостаточно для снятия',
          en: 'No realized USD profit ready to harvest yet',
        });
      }

      const coin = ctx.coins.find((c) => c.id === bot.coinId);
      const nextBots = bots.map((b, i) =>
        i === idx
          ? {
              ...b,
              cashReserveUsd: Number(Math.max(0, b.cashReserveUsd - harvestUsd).toFixed(4)),
              realizedProfitUsd: Number(Math.max(0, b.realizedProfitUsd - harvestUsd).toFixed(4)),
              totalProfitHarvestedUsd: Number((b.totalProfitHarvestedUsd + harvestUsd).toFixed(2)),
            }
          : b
      );

      const histEntry: GridBotHistoryEntry = {
        id: `gbh_${nowMs}_${idx}_h`,
        coinId: bot.coinId,
        reason: 'harvest',
        initialBudgetUsd: bot.initialBudgetUsd,
        returnedUsd: harvestUsd,
        pnlUsd: harvestUsd,
        tradesCount: bot.tradesCount,
        day: state.day,
        time: formatNowTime(nowMs),
      };

      return {
        ok: true,
        sfx: 'reward',
        msg: {
          ru: `Снята прибыль бота ${coin?.name ?? bot.coinId}: +${formatUsd(harvestUsd)}`,
          en: `Harvested ${coin?.name ?? bot.coinId} bot profit: +${formatUsd(harvestUsd)}`,
        },
        state: {
          ...state,
          balance: Number((state.balance + harvestUsd).toFixed(2)),
          gridBots: nextBots,
          gridBotHistory: appendGridHistory(state.gridBotHistory, histEntry),
        },
      };
    }

    case 'stopGridBot': {
      const nowMs = typeof cmd.nowMs === 'number' && Number.isFinite(cmd.nowMs) ? cmd.nowMs : Date.now();
      const bots = Array.isArray(state.gridBots) ? state.gridBots : [];
      const idx = bots.findIndex((b) => b.id === cmd.botId);
      if (idx < 0) return fail(state, 'invalid', { ru: 'Бот не найден', en: 'Bot not found' });

      const bot = bots[idx];
      const coin = ctx.coins.find((c) => c.id === bot.coinId);
      const price = coin?.price ?? bot.entryPrice;
      const keepCoins = Boolean(cmd.keepCoins);
      const feeRate = GRID_BOT_LIMITS.feeRate;

      let returnedUsd = Number(Math.max(0, bot.cashReserveUsd).toFixed(2));
      let nextHoldings = state.holdings;
      let nextAvgEntryPrices = state.avgEntryPrices;
      let totalValueUsd = returnedUsd;

      if (keepCoins && bot.coinQty > 0) {
        const prevHeld = Math.max(0, Number(state.holdings[bot.coinId] || 0));
        nextHoldings = {
          ...state.holdings,
          [bot.coinId]: Number((prevHeld + bot.coinQty).toFixed(6)),
        };
        nextAvgEntryPrices = {
          ...state.avgEntryPrices,
          [bot.coinId]: getUpdatedAvgEntry(
            prevHeld,
            state.avgEntryPrices[bot.coinId],
            bot.coinQty,
            price > 0 ? price : bot.entryPrice
          ),
        };
        totalValueUsd = Number((returnedUsd + bot.coinQty * price).toFixed(2));
      } else if (bot.coinQty > 0) {
        const soldUsd = bot.coinQty * price * (1 - feeRate);
        returnedUsd = Number(Math.max(0, returnedUsd + soldUsd).toFixed(2));
        totalValueUsd = returnedUsd;
      }

      const pnlUsd = Number(
        (totalValueUsd + bot.totalProfitHarvestedUsd - bot.initialBudgetUsd).toFixed(2)
      );
      const nextBots = bots.filter((_, i) => i !== idx);
      const histEntry: GridBotHistoryEntry = {
        id: `gbh_${nowMs}_${idx}_s`,
        coinId: bot.coinId,
        reason: 'manual',
        initialBudgetUsd: bot.initialBudgetUsd,
        returnedUsd: totalValueUsd,
        pnlUsd,
        tradesCount: bot.tradesCount,
        day: state.day,
        time: formatNowTime(nowMs),
      };

      const label = coin?.name ?? bot.coinId;
      return {
        ok: true,
        sfx: pnlUsd >= 0 ? 'cash' : 'loss',
        msg: {
          ru: `Бот ${label} остановлен (${pnlUsd >= 0 ? '+' : ''}${formatUsd(pnlUsd)})`,
          en: `Bot ${label} stopped (${pnlUsd >= 0 ? '+' : ''}${formatUsd(pnlUsd)})`,
        },
        state: {
          ...state,
          balance: Number((state.balance + returnedUsd).toFixed(2)),
          holdings: nextHoldings,
          avgEntryPrices: nextAvgEntryPrices,
          gridBots: nextBots,
          gridBotHistory: appendGridHistory(state.gridBotHistory, histEntry),
        },
      };
    }

    default:
      return null;
  }
}
