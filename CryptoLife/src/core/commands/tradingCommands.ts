import {
  DAY_SECONDS,
  I18N,
  P2P_SELLERS,
} from '../../data/gameData';
import {
  appendDailyPnl,
  formatCoinQty,
  formatShortTime,
  formatUsd,
  generateSystemScamP2POffers,
  getActiveDailyEvent,
  getAvailableLeverages,
  getActionFocusCost,
  getEffectiveP2pSellerDailyLimit,
  getFuturesPnl,
  getFuturesRawPnl,
  getMaxLimitOrders,
  getNetWorth,
  getShopBonuses,
  getSpotExecutionPrices,
  getSpotFeeRate,
  getSpotOrderImpactSlip,
  getStatusModifiers,
  getTournamentBonusMult,
  getUpdatedAvgEntry,
  getWeekendSprintInfo,
  hasClan,
  isUserOrderFillable,
} from '../../utils/gameEngine';
import { type GameState } from '../../types/game';
import { BALANCE } from '../balance';
import { formatOrderPrice, getLegacySellLimitQty } from '../limitOrders';
import { type Rng } from '../rng';
import { rollP2pFillDelayMs } from '../world';
import {
  getListingMaxStake,
  getListingRoundOutcome,
  getListingRoundState,
} from '../listing';
import {
  evaluateOptionOutcome,
  getOptionHardCap,
  getOptionPayoutMult,
} from '../options';
import {
  computeCopySessionState,
  getCopyHardCap,
  getCopyStyleParams,
  normalizeCopyStyle,
  normalizeFavCoins,
} from '../copytrade';
import {
  type CommandContext,
  type CommandResult,
  type GameCommand,
  type LocalizedText,
  round2,
  clampStress,
  isAtMaxStress,
  fail,
  noMoneyMsg,
  maxStressMsg,
  notEnoughFocusMsg,
  usd,
  updateTradingChallengeOnTrade
} from './types';

export function handleTradingCommand(
  state: GameState,
  cmd: GameCommand,
  ctx: CommandContext,
  rng: Rng
): CommandResult | null {
  switch (cmd.type) {
    case 'spotTrade': {
      const coin = ctx.coins.find((c) => c.id === state.selectedCoin) || ctx.coins[0];
      if (!Number.isFinite(cmd.qty) || cmd.qty <= 0) {
        return fail(state, 'invalid', { ru: 'Задай количество монет', en: 'Set coin amount' });
      }
      const spotCooldownMs = BALANCE.spot.tradeCooldownMs;
      const prevSpotAtMs = Math.max(0, Number(state.lastSpotTradeAtMs) || 0);
      const cooldownLeftMs = prevSpotAtMs + spotCooldownMs - cmd.nowMs;
      if (prevSpotAtMs > 0 && cooldownLeftMs > 0 && cooldownLeftMs <= spotCooldownMs) {
        const secLeft = Math.max(1, Math.ceil(cooldownLeftMs / 1000));
        return fail(state, 'cooldown', {
          ru: `Перезарядка спота: подожди ${secLeft}с`,
          en: `Spot cooldown: wait ${secLeft}s`,
        });
      }
      const m = getStatusModifiers(state);
      const feeRate = getSpotFeeRate(state);
      const rawOrderUsd =
        cmd.side === 'sell'
          ? Math.min(Number(state.holdings[coin.id] || 0), cmd.qty) * coin.price
          : Math.min(state.balance, cmd.qty * coin.price);
      const impactSlip = getSpotOrderImpactSlip(state, rawOrderUsd);
      const executionPrices = getSpotExecutionPrices(coin.price, m.spotSlipRate + impactSlip, feeRate);
      const timeStr = formatShortTime(new Date(cmd.nowMs));

      const MIN_COUNTED_TRADE_USD = 10;

      if (cmd.side === 'buy') {
        if (isAtMaxStress(state)) return fail(state, 'maxStress', maxStressMsg);
        const focusCost = getActionFocusCost(state, BALANCE.focusCosts.spotBuy);
        if (state.focus < focusCost) {
          return fail(state, 'noFocus', notEnoughFocusMsg(focusCost, state.focus));
        }
        const effectivePrice = executionPrices.buyPrice;
        const spend = round2(cmd.qty * effectivePrice);
        if (spend <= 0 || spend > state.balance + 0.01) {
          return fail(state, 'noMoney', noMoneyMsg);
        }
        const cappedSpend = Math.min(state.balance, spend);
        const boughtQty = Number((cappedSpend / effectivePrice).toFixed(6));
        if (boughtQty <= 0) return fail(state, 'invalid');
        const countsAsTrade = cappedSpend >= MIN_COUNTED_TRADE_USD;
        const prevQty = Number(state.holdings[coin.id] || 0);
        const legacyLockedQty = getLegacySellLimitQty(state.spotLimitOrders, coin.id);
        const nextAvg = getUpdatedAvgEntry(
          prevQty + legacyLockedQty,
          state.avgEntryPrices[coin.id],
          boughtQty,
          effectivePrice
        );
        const tInfo = getTournamentBonusMult(state, 'spot', coin.id, cmd.nowMs);
        const nextUnlocked = [...state.unlockedCosmetics];
        if (countsAsTrade && tInfo.whaleHit && !nextUnlocked.includes('cos_whale')) nextUnlocked.push('cos_whale');
        const rawBuyStress =
          2 +
          (m.isTilt ? 3 : m.isPanicked ? 2 : m.isTense ? 1 : 0) +
          (m.isBurnout ? 2 : m.isDrained ? 1 : m.isTired ? 1 : 0);
        const buyStress = Math.max(1, Math.round(rawBuyStress * getShopBonuses(state, cmd.nowMs).stressMult));
        const qtyText = `${formatCoinQty(boughtQty, coin.id)} ${coin.name}`;
        const nextBalanceBuy = round2(state.balance - cappedSpend);
        const nextHoldingsBuy = { ...state.holdings, [coin.id]: Number((prevQty + boughtQty).toFixed(6)) };
        const nextNwBuy = getNetWorth({ ...state, balance: nextBalanceBuy, holdings: nextHoldingsBuy }, ctx.coins);
        return {
          ok: true,
          sfx: 'trade',
          msg: { ru: `${I18N.ru.p2pBuy} ${qtyText}`, en: `${I18N.en.p2pBuy} ${qtyText}` },
          state: {
            ...state,
            balance: nextBalanceBuy,
            focus: Math.max(0, state.focus - focusCost),
            lastSpotTradeAtMs: cmd.nowMs,
            holdings: nextHoldingsBuy,
            avgEntryPrices: { ...state.avgEntryPrices, [coin.id]: nextAvg },
            tradingChallenge: updateTradingChallengeOnTrade(
              state.tradingChallenge,
              coin.id,
              nextNwBuy,
              cmd.nowMs,
              countsAsTrade
            ),
            unlockedCosmetics: nextUnlocked,
            tradeHistory: [
              {
                id: `ts_${cmd.nowMs}_${state.rngCounter}_${state.tradeHistory.length}`,
                kind: 'spot' as const,
                side: 'buy' as const,
                coinId: coin.id,
                qty: boughtQty,
                price: effectivePrice,
                pnlUsd: null,
                day: state.day,
                time: timeStr,
              },
              ...state.tradeHistory,
            ].slice(0, 100),
            stress: clampStress(state, state.stress - buyStress),
            dailyStats: {
              ...state.dailyStats,
              tradesToday: state.dailyStats.tradesToday + (countsAsTrade ? 1 : 0),
            },
            weeklyStats: {
              tradesWeek: (state.weeklyStats?.tradesWeek ?? 0) + (countsAsTrade ? 1 : 0),
              jobsWeek: state.weeklyStats?.jobsWeek ?? 0,
              p2pWeek: state.weeklyStats?.p2pWeek ?? 0,
              minigamesWeek: state.weeklyStats?.minigamesWeek ?? 0,
            },
            stats: {
              ...state.stats,
              tradesCount: state.stats.tradesCount + (countsAsTrade ? 1 : 0),
            },
          },
        };
      }

      const owned = Number(state.holdings[coin.id] || 0);
      const sellQty = Math.min(owned, cmd.qty);
      if (sellQty <= 0) return fail(state, 'noMoney', noMoneyMsg);
      const fillPrice = executionPrices.sellPrice;
      const proceeds = round2(sellQty * fillPrice);
      const countsAsTrade = proceeds >= MIN_COUNTED_TRADE_USD;
      const avgCost = state.avgEntryPrices[coin.id] ?? coin.price;
      const realizedPnl = round2(proceeds - sellQty * avgCost);
      const remQty = Math.max(0, Number((owned - sellQty).toFixed(6)));
      const nextAvg = { ...state.avgEntryPrices };
      const nextProtections = { ...(state.spotProtections || {}) };
      if (remQty <= 0) {
        const hasOpenSellLimit = state.spotLimitOrders.some((o) => o.side === 'sell' && o.coinId === coin.id);
        if (!hasOpenSellLimit) {
          delete nextAvg[coin.id];
        }
        delete nextProtections[coin.id];
      }
      const nextBalanceSell = round2(state.balance + proceeds);
      const nextHoldingsSell = { ...state.holdings, [coin.id]: remQty };
      const nextNwSell = getNetWorth({ ...state, balance: nextBalanceSell, holdings: nextHoldingsSell }, ctx.coins);
      const tInfo = getTournamentBonusMult(state, 'spot', coin.id, cmd.nowMs);
      const nextUnlocked = [...state.unlockedCosmetics];
      if (countsAsTrade && tInfo.whaleHit && !nextUnlocked.includes('cos_whale')) nextUnlocked.push('cos_whale');
      const relief =
        realizedPnl > 0 && proceeds >= BALANCE.spot.minStressReliefUsd ? BALANCE.spot.sellStressRelief : 0;
      const qtyText = `${formatCoinQty(sellQty, coin.id)} ${coin.name} (${realizedPnl >= 0 ? '+' : ''}${formatUsd(realizedPnl)})`;

      return {
        ok: true,
        sfx: realizedPnl > 0 ? 'win' : 'trade',
        msg: { ru: `${I18N.ru.p2pSell} ${qtyText}`, en: `${I18N.en.p2pSell} ${qtyText}` },
        state: {
          ...state,
          holdings: nextHoldingsSell,
          avgEntryPrices: nextAvg,
          spotProtections: nextProtections,
          balance: nextBalanceSell,
          lastSpotTradeAtMs: cmd.nowMs,
          tradingChallenge: updateTradingChallengeOnTrade(
            state.tradingChallenge,
            coin.id,
            nextNwSell,
            cmd.nowMs,
            countsAsTrade
          ),
          unlockedCosmetics: nextUnlocked,
          dailyTournamentPnl: round2(state.dailyTournamentPnl + realizedPnl * tInfo.mult),
          seasonBonusPoints: Math.max(
            0,
            state.seasonBonusPoints +
              Math.round(
                realizedPnl *
                  0.25 *
                  (realizedPnl > 0
                    ? (getActiveDailyEvent(state.day, cmd.nowMs).seasonPtsMult ?? 1) *
                      getWeekendSprintInfo(cmd.nowMs).seasonPtsMult
                    : 1)
              )
          ),
          clanXp:
            hasClan(state) && countsAsTrade && realizedPnl > 0
              ? state.clanXp + Math.max(4, Math.min(28, Math.round(realizedPnl * 0.4)))
              : state.clanXp,
          tradeHistory: [
            {
              id: `ts_${cmd.nowMs}_${state.rngCounter}_${state.tradeHistory.length}`,
              kind: 'spot' as const,
              side: 'sell' as const,
              coinId: coin.id,
              qty: sellQty,
              price: fillPrice,
              pnlUsd: realizedPnl,
              day: state.day,
              time: timeStr,
            },
            ...state.tradeHistory,
          ].slice(0, 100),
          dailyPnlHistory: appendDailyPnl(state.dailyPnlHistory, realizedPnl, cmd.nowMs),
          stress: relief > 0 ? clampStress(state, state.stress + relief) : state.stress,
          dailyStats: {
            ...state.dailyStats,
            tradesToday: state.dailyStats.tradesToday + (countsAsTrade ? 1 : 0),
          },
          weeklyStats: {
            tradesWeek: (state.weeklyStats?.tradesWeek ?? 0) + (countsAsTrade ? 1 : 0),
            jobsWeek: state.weeklyStats?.jobsWeek ?? 0,
            p2pWeek: state.weeklyStats?.p2pWeek ?? 0,
            minigamesWeek: state.weeklyStats?.minigamesWeek ?? 0,
          },
          stats: {
            ...state.stats,
            tradesCount: state.stats.tradesCount + (countsAsTrade ? 1 : 0),
            exchangeProfitTotal: round2((state.stats.exchangeProfitTotal ?? 0) + realizedPnl),
          },
        },
      };
    }

    case 'createLimitOrder': {
      const maxSlots = getMaxLimitOrders(state);
      if (state.spotLimitOrders.length >= maxSlots) {
        return fail(state, 'limit', {
          ru: `Лимит слотов (${maxSlots}): улучши жильё для большего числа ордеров`,
          en: `Limit slots full (${maxSlots}): upgrade housing for more slots`,
        });
      }
      if (cmd.side === 'buy' && isAtMaxStress(state)) {
        return fail(state, 'maxStress', maxStressMsg);
      }
      const coin = ctx.coins.find((c) => c.id === state.selectedCoin) || ctx.coins[0];
      if (!Number.isFinite(cmd.qty) || cmd.qty <= 0 || !Number.isFinite(cmd.targetPrice) || cmd.targetPrice <= 0) {
        return fail(state, 'invalid', {
          ru: 'Укажи количество и целевую цену',
          en: 'Set valid qty and target price',
        });
      }
      const cleanQty = Number(cmd.qty.toFixed(6));
      const cleanPrice = Number(cmd.targetPrice.toFixed(coin.price < 0.01 ? 6 : 4));
      if (cleanQty <= 0 || cleanPrice <= 0 || round2(cleanQty * cleanPrice) < 0.01) {
        return fail(state, 'invalid', {
          ru: 'Укажи количество и целевую цену',
          en: 'Set valid qty and target price',
        });
      }
      const focusCost = getActionFocusCost(state, BALANCE.focusCosts.limitOrder);
      if (state.focus < focusCost) {
        return fail(state, 'noFocus', notEnoughFocusMsg(focusCost, state.focus));
      }
      if (cmd.side === 'buy') {
        const feeRate = getSpotFeeRate(state);
        const lockUsd = round2(cleanQty * cleanPrice * (1 + feeRate));
        if (lockUsd <= 0 || lockUsd > state.balance + 0.01) {
          return fail(state, 'noMoney', noMoneyMsg);
        }
        const cappedLock = Math.min(state.balance, lockUsd);
        const m = getStatusModifiers(state);
        const limitStress = 1 + (m.isTilt || m.isPanicked || m.isTense ? 1 : 0);
        const feePctStr = `${(feeRate * 100).toFixed(2).replace(/\.00$/, '')}%`;
        const targetLabel = formatOrderPrice(cleanPrice);
        return {
          ok: true,
          sfx: 'trade',
          msg: {
            ru: `Лимит BUY ${coin.id} по ${targetLabel} размещён (при исполнении комиссия ${feePctStr} войдёт в курс)`,
            en: `Limit BUY ${coin.id} @ ${targetLabel} placed (${feePctStr} fee included in fill price)`,
          },
          state: {
            ...state,
            balance: round2(state.balance - cappedLock),
            focus: Math.max(0, state.focus - focusCost),
            stress: clampStress(state, state.stress - limitStress),
            spotLimitOrders: [
              {
                id: `lim_${cmd.nowMs}_${state.rngCounter}_${state.spotLimitOrders.length}`,
                side: 'buy' as const,
                coinId: coin.id,
                qty: cleanQty,
                targetPrice: cleanPrice,
                lockedUsd: cappedLock,
                lockedCoinQty: 0,
                createdAtMs: cmd.nowMs,
              },
              ...state.spotLimitOrders,
            ],
          },
        };
      }

      const held = Number(state.holdings[coin.id] || 0);
      const sellQty = Math.min(held, cleanQty);
      if (sellQty <= 0) return fail(state, 'noMoney', noMoneyMsg);
      const rawEntry = Number(state.avgEntryPrices[coin.id]);
      const entryPrice =
        Number.isFinite(rawEntry) && rawEntry > 0
          ? Number(rawEntry.toFixed(coin.price < 0.01 ? 6 : 4))
          : Number(coin.price.toFixed(coin.price < 0.01 ? 6 : 4));
      const sellFeePctStr = `${(getSpotFeeRate(state) * 100).toFixed(2).replace(/\.00$/, '')}%`;
      const sellTargetLabel = formatOrderPrice(cleanPrice);
      return {
        ok: true,
        sfx: 'trade',
        msg: {
          ru: `Лимит SELL ${coin.id} по ${sellTargetLabel} размещён (при исполнении комиссия ${sellFeePctStr} вычтется из курса)`,
          en: `Limit SELL ${coin.id} @ ${sellTargetLabel} placed (${sellFeePctStr} fee deducted from fill price)`,
        },
        state: {
          ...state,
          focus: Math.max(0, state.focus - focusCost),
          holdings: {
            ...state.holdings,
            [coin.id]: Math.max(0, Number((held - sellQty).toFixed(6))),
          },
          spotLimitOrders: [
            {
              id: `lim_${cmd.nowMs}_${state.rngCounter}_${state.spotLimitOrders.length}`,
              side: 'sell' as const,
              coinId: coin.id,
              qty: sellQty,
              targetPrice: cleanPrice,
              lockedUsd: 0,
              lockedCoinQty: sellQty,
              entryPrice,
              createdAtMs: cmd.nowMs,
            },
            ...state.spotLimitOrders,
          ],
        },
      };
    }

    case 'cancelLimitOrder': {
      const ord = state.spotLimitOrders.find((o) => o.id === cmd.orderId);
      if (!ord) return fail(state, 'invalid');
      const curHeld = Number(state.holdings[ord.coinId] || 0);
      const returnedQty = Math.max(0, Number(ord.lockedCoinQty) || 0);
      const nextAvgEntryPrices = { ...state.avgEntryPrices };
      if (
        ord.side === 'sell' &&
        returnedQty > 0 &&
        typeof ord.entryPrice === 'number' &&
        Number.isFinite(ord.entryPrice) &&
        ord.entryPrice > 0
      ) {
        nextAvgEntryPrices[ord.coinId] = getUpdatedAvgEntry(
          curHeld,
          nextAvgEntryPrices[ord.coinId],
          returnedQty,
          ord.entryPrice
        );
      }
      return {
        ok: true,
        sfx: 'cancel',
        msg: { ru: 'Лимитный ордер отменён', en: 'Limit order cancelled' },
        state: {
          ...state,
          balance: round2(state.balance + ord.lockedUsd),
          holdings: {
            ...state.holdings,
            [ord.coinId]: Number((curHeld + returnedQty).toFixed(6)),
          },
          avgEntryPrices: nextAvgEntryPrices,
          spotLimitOrders: state.spotLimitOrders.filter((o) => o.id !== cmd.orderId),
        },
      };
    }

    case 'setLeverage': {
      const allowed = getAvailableLeverages(state.day, getNetWorth(state, ctx.coins));
      if (!allowed.includes(cmd.leverage)) {
        return fail(
          state,
          'locked',
          cmd.leverage >= 50
            ? {
                ru: 'x50 открывается с 7-го дня или капитала $2,500+',
                en: 'x50 unlocks on day 7 or $2,500+ net worth',
              }
            : {
                ru: 'x25 открывается с 3-го дня или капитала $800+',
                en: 'x25 unlocks on day 3 or $800+ net worth',
              }
        );
      }
      const m = getStatusModifiers(state);
      if (cmd.leverage > m.maxLeverage) {
        return fail(state, 'locked', {
          ru: `Из-за стресса/усталости макс. плечо сейчас x${m.maxLeverage}`,
          en: `Max leverage capped at x${m.maxLeverage} due to stress/fatigue`,
        });
      }
      return { ok: true, sfx: 'toggle', state: { ...state, leverage: cmd.leverage } };
    }

    case 'openFutures': {
      if (state.futuresPos) {
        return fail(state, 'already', {
          ru: 'Сначала закрой активную позицию',
          en: 'Close active position first',
        });
      }
      if (isAtMaxStress(state)) return fail(state, 'maxStress', maxStressMsg);
      const allowedLev = getAvailableLeverages(state.day, getNetWorth(state, ctx.coins));
      const lev = allowedLev.includes(state.leverage) ? state.leverage : allowedLev[0];
      const m = getStatusModifiers(state);
      if (lev > m.maxLeverage) {
        return fail(state, 'locked', {
          ru: `Плечо x${lev} недоступно: из-за стресса/усталости лимит x${m.maxLeverage}`,
          en: `x${lev} unavailable: stress/fatigue caps leverage at x${m.maxLeverage}`,
        });
      }
      const baseFocus =
        BALANCE.focusCosts.futuresOpen +
        (lev >= 50 ? BALANCE.focusCosts.futuresLev50Extra : lev >= 25 ? BALANCE.focusCosts.futuresLev25Extra : 0);
      const focusCost = getActionFocusCost(state, baseFocus);
      if (state.focus < focusCost) {
        return fail(state, 'noFocus', notEnoughFocusMsg(focusCost, state.focus));
      }
      const margin = round2(Number(cmd.margin) || 0);
      if (!Number.isFinite(margin) || margin < 10 || margin > state.balance) {
        return fail(state, 'noMoney', noMoneyMsg);
      }
      const maxMarginByLev =
        lev >= 50 ? state.balance * 0.25 : lev >= 25 ? state.balance * 0.35 : state.balance;
      if (margin > maxMarginByLev + 0.01) {
        return fail(state, 'limit', {
          ru: `Лимит высокого плеча: макс. маржа $${maxMarginByLev.toFixed(0)} при x${lev}`,
          en: `High leverage limit: max margin $${maxMarginByLev.toFixed(0)} at x${lev}`,
        });
      }
      if (cmd.tpPct !== null && (!Number.isFinite(cmd.tpPct) || cmd.tpPct < 5 || cmd.tpPct > 5000)) {
        return fail(state, 'invalid', {
          ru: 'Take Profit должен быть от 5% до 5000%',
          en: 'Take Profit must be between 5% and 5000%',
        });
      }
      if (cmd.slPct !== null && (!Number.isFinite(cmd.slPct) || cmd.slPct < 5 || cmd.slPct > 95)) {
        return fail(state, 'invalid', {
          ru: 'Stop Loss должен быть от 5% до 95%',
          en: 'Stop Loss must be between 5% and 95%',
        });
      }
      const coin = ctx.coins.find((c) => c.id === state.selectedCoin) || ctx.coins[0];
      const addedStress = m.getFuturesOpenStress(lev);
      const label = `${cmd.side === 'long' ? 'LONG' : 'SHORT'} ${coin.name} x${lev}`;
      const nextFutBalance = round2(state.balance - margin);
      const nextFutPos = {
        coinId: coin.id,
        side: cmd.side,
        entryPrice: coin.price,
        margin,
        leverage: lev,
        tpPct: cmd.tpPct,
        slPct: cmd.slPct,
        openedAtMs: Date.now(),
      };
      const nextNwFut = getNetWorth({ ...state, balance: nextFutBalance, futuresPos: nextFutPos }, ctx.coins);
      return {
        ok: true,
        sfx: 'trade',
        msg: { ru: label, en: label },
        state: {
          ...state,
          leverage: lev,
          balance: nextFutBalance,
          stress: clampStress(state, state.stress - addedStress),
          focus: Math.max(0, state.focus - focusCost),
          futuresPos: nextFutPos,
          tradingChallenge: updateTradingChallengeOnTrade(
            state.tradingChallenge,
            coin.id,
            nextNwFut,
            Date.now(),
            true
          ),
          stats: {
            ...state.stats,
            futuresOpened: state.stats.futuresOpened + 1,
          },
        },
      };
    }

    case 'updateFuturesTpSl': {
      const pos = state.futuresPos;
      if (!pos) {
        return fail(state, 'invalid', {
          ru: 'Нет открытой фьючерсной позиции',
          en: 'No active futures position',
        });
      }
      const pnl = getFuturesPnl(pos, ctx.coins);
      const roePct = pos.margin > 0 ? (pnl / pos.margin) * 100 : 0;

      if (cmd.breakeven) {
        if (roePct < 2) {
          return fail(state, 'locked', {
            ru: 'Нужно минимум +2% ROE, чтобы переставить SL в безубыток',
            en: 'Need at least +2% ROE to move SL to breakeven',
          });
        }
        const nextTp =
          cmd.tpPct !== undefined
            ? cmd.tpPct
            : pos.tpPct;
        if (nextTp !== null && (!Number.isFinite(nextTp) || nextTp < 5 || nextTp > 5000)) {
          return fail(state, 'invalid', {
            ru: 'Take Profit должен быть от 5% до 5000%',
            en: 'Take Profit must be between 5% and 5000%',
          });
        }
        return {
          ok: true,
          sfx: 'toggle',
          msg: {
            ru: 'Stop Loss перенесён в безубыток (+0.5% ROE)',
            en: 'Stop Loss moved to breakeven (+0.5% ROE)',
          },
          state: {
            ...state,
            futuresPos: {
              ...pos,
              tpPct: nextTp,
              slPct: -0.5,
            },
          },
        };
      }

      if (cmd.tpPct !== null && (!Number.isFinite(cmd.tpPct) || cmd.tpPct < 5 || cmd.tpPct > 5000)) {
        return fail(state, 'invalid', {
          ru: 'Take Profit должен быть от 5% до 5000%',
          en: 'Take Profit must be between 5% and 5000%',
        });
      }
      if (cmd.slPct !== null) {
        const isNormalSl = Number.isFinite(cmd.slPct) && cmd.slPct >= 5 && cmd.slPct <= 95;
        const isBreakevenLock = Number.isFinite(cmd.slPct) && cmd.slPct === -0.5 && roePct >= 2;
        if (!isNormalSl && !isBreakevenLock) {
          return fail(state, 'invalid', {
            ru: 'Stop Loss должен быть от 5% до 95%',
            en: 'Stop Loss must be between 5% and 95%',
          });
        }
      }
      if (cmd.tpPct !== null && cmd.slPct !== null && cmd.slPct < 0 && cmd.tpPct <= Math.abs(cmd.slPct)) {
        return fail(state, 'invalid', {
          ru: 'Take Profit должен быть выше уровня безубытка',
          en: 'Take Profit must be higher than breakeven stop',
        });
      }
      return {
        ok: true,
        sfx: 'toggle',
        msg: {
          ru: 'TP/SL обновлён',
          en: 'TP/SL updated',
        },
        state: {
          ...state,
          futuresPos: {
            ...pos,
            tpPct: cmd.tpPct,
            slPct: cmd.slPct,
          },
        },
      };
    }

    case 'closeFutures': {
      const pos = state.futuresPos;
      if (!pos) return fail(state, 'invalid');
      const coin = ctx.coins.find((c) => c.id === pos.coinId) || ctx.coins[0];
      const pnl = getFuturesPnl(pos, ctx.coins);
      const rawPricePnl = getFuturesRawPnl(pos, ctx.coins);
      const meaningfulMove = Math.abs(rawPricePnl) >= 0.5;
      const calmDelta = pnl > 0 ? 2 : pnl < 0 ? -5 : 0;
      const tInfo = getTournamentBonusMult(state, 'futures', pos.coinId, cmd.nowMs);
      const nextUnlocked = [...state.unlockedCosmetics];
      if (meaningfulMove && tInfo.whaleHit && !nextUnlocked.includes('cos_whale')) nextUnlocked.push('cos_whale');
      const pnlMsg = `PnL: ${pnl >= 0 ? '+' : ''}${formatUsd(pnl)}`;
      const nextCloseBal = round2(state.balance + Math.max(0, pos.margin + pnl));
      const nextCloseNw = getNetWorth({ ...state, balance: nextCloseBal, futuresPos: null }, ctx.coins);
      return {
        ok: true,
        sfx: pnl >= 0 ? 'win' : 'loss',
        msg: { ru: pnlMsg, en: pnlMsg },
        state: {
          ...state,
          balance: nextCloseBal,
          futuresPos: null,
          tradingChallenge: updateTradingChallengeOnTrade(
            state.tradingChallenge,
            pos.coinId,
            nextCloseNw,
            cmd.nowMs,
            meaningfulMove
          ),
          stress: clampStress(state, state.stress + calmDelta),
          unlockedCosmetics: nextUnlocked,
          dailyTournamentPnl: round2(state.dailyTournamentPnl + pnl * tInfo.mult),
          seasonBonusPoints: Math.max(
            0,
            state.seasonBonusPoints +
              Math.round(
                pnl *
                  0.25 *
                  (pnl > 0
                    ? (getActiveDailyEvent(state.day, cmd.nowMs).seasonPtsMult ?? 1) *
                      getWeekendSprintInfo(cmd.nowMs).seasonPtsMult
                    : 1)
              )
          ),
          clanXp:
            hasClan(state) && meaningfulMove && pnl > 0
              ? state.clanXp + Math.max(5, Math.min(35, Math.round(pnl * 0.45)))
              : state.clanXp,
          dailyStats: {
            ...state.dailyStats,
            tradesToday: state.dailyStats.tradesToday + (meaningfulMove ? 1 : 0),
          },
          weeklyStats: {
            tradesWeek: (state.weeklyStats?.tradesWeek ?? 0) + (meaningfulMove ? 1 : 0),
            jobsWeek: state.weeklyStats?.jobsWeek ?? 0,
            p2pWeek: state.weeklyStats?.p2pWeek ?? 0,
            minigamesWeek: state.weeklyStats?.minigamesWeek ?? 0,
          },
          stats: {
            ...state.stats,
            tradesCount: state.stats.tradesCount + (meaningfulMove ? 1 : 0),
            exchangeProfitTotal: round2((state.stats.exchangeProfitTotal ?? 0) + pnl),
          },
          tradeHistory: [
            {
              id: `tf_${cmd.nowMs}_${state.rngCounter}_${state.tradeHistory.length}`,
              kind: 'futures' as const,
              side: pos.side,
              coinId: pos.coinId,
              qty: pos.margin,
              price: coin.price,
              leverage: pos.leverage,
              pnlUsd: pnl,
              day: state.day,
              time: formatShortTime(new Date(cmd.nowMs)),
            },
            ...state.tradeHistory,
          ].slice(0, 100),
          dailyPnlHistory: appendDailyPnl(state.dailyPnlHistory, pnl, cmd.nowMs),
        },
      };
    }

    case 'buyEscrowP2P': {
      if (isAtMaxStress(state)) return fail(state, 'maxStress', maxStressMsg);
      const seller = P2P_SELLERS.find((s) => s.id === cmd.sellerId);
      if (!seller) return fail(state, 'invalid');
      const coin = ctx.coins.find((c) => c.id === seller.coinId) || ctx.coins[0];
      const used = Number(state.p2pSellerUsedToday[seller.id] || 0);
      const effectiveSellerLimit = getEffectiveP2pSellerDailyLimit(seller.dailyUsdLimit);
      const remaining = Math.max(0, effectiveSellerLimit - used);
      const spend = round2(Math.min(remaining, Math.max(0, cmd.amountUsd)));
      if (spend <= 0.5) {
        return fail(state, 'limit', {
          ru: 'Дневной лимит продавца исчерпан',
          en: 'Daily seller limit reached',
        });
      }
      if (state.balance < spend) return fail(state, 'noMoney', noMoneyMsg);
      const focusCost = getActionFocusCost(state, BALANCE.focusCosts.p2pEscrow);
      if (state.focus < focusCost) {
        return fail(state, 'noFocus', notEnoughFocusMsg(focusCost, state.focus));
      }
      const unitPrice = coin.price * seller.priceMult;
      const sb = getShopBonuses(state);
      const m = getStatusModifiers(state);
      const qty = Number(((spend / unitPrice) * Math.max(0.85, 1 + sb.p2pEdge - m.p2pEscrowPenalty)).toFixed(6));
      const prevQty = state.holdings[coin.id] || 0;
      const prevAvg = state.avgEntryPrices[coin.id] || coin.price;
      const effectivePrice = qty > 0 ? spend / qty : unitPrice;
      const stressCost = 2 + (m.highStress || m.isDrained || m.isBurnout ? 1 : 0);
      const countsAsDeal = spend >= 10 || remaining <= 10;
      const text = `${seller.nick}: +${formatCoinQty(qty, coin.id)} ${coin.name}`;
      return {
        ok: true,
        sfx: 'trade',
        msg: { ru: text, en: text },
        state: {
          ...state,
          balance: round2(state.balance - spend),
          focus: Math.max(0, state.focus - focusCost),
          stress: clampStress(state, state.stress - stressCost),
          holdings: { ...state.holdings, [coin.id]: Number((prevQty + qty).toFixed(6)) },
          avgEntryPrices: {
            ...state.avgEntryPrices,
            [coin.id]: getUpdatedAvgEntry(prevQty, prevAvg, qty, effectivePrice),
          },
          p2pSellerUsedToday: { ...state.p2pSellerUsedToday, [seller.id]: round2(used + spend) },
          dailyStats: {
            ...state.dailyStats,
            p2pDealsToday: state.dailyStats.p2pDealsToday + (countsAsDeal ? 1 : 0),
          },
          weeklyStats: {
            tradesWeek: state.weeklyStats?.tradesWeek ?? 0,
            jobsWeek: state.weeklyStats?.jobsWeek ?? 0,
            p2pWeek: (state.weeklyStats?.p2pWeek ?? 0) + (countsAsDeal ? 1 : 0),
            minigamesWeek: state.weeklyStats?.minigamesWeek ?? 0,
          },
          stats: {
            ...state.stats,
            p2pDealsCount: state.stats.p2pDealsCount + (countsAsDeal ? 1 : 0),
          },
          p2pActivityLog: [
            { day: state.day, text: `${text} (${formatUsd(spend)})` },
            ...state.p2pActivityLog,
          ].slice(0, 20),
        },
      };
    }

    case 'createUserP2pOrder': {
      if (state.userP2pOrders.length >= BALANCE.p2p.maxActiveOrders) {
        return fail(state, 'limit', {
          ru: `Макс. активных P2P-заявок: ${BALANCE.p2p.maxActiveOrders}`,
          en: `Max active P2P orders: ${BALANCE.p2p.maxActiveOrders}`,
        });
      }
      if (state.dailyStats.p2pUserOrdersToday >= BALANCE.p2p.maxUserOrdersPerDay) {
        return fail(state, 'limit', {
          ru: `Лимит P2P-ордеров на день: ${BALANCE.p2p.maxUserOrdersPerDay}`,
          en: `Daily P2P order limit reached (${BALANCE.p2p.maxUserOrdersPerDay})`,
        });
      }
      if (cmd.side === 'buy' && isAtMaxStress(state)) {
        return fail(state, 'maxStress', maxStressMsg);
      }
      const coin = ctx.coins.find((c) => c.id === cmd.coinId) || ctx.coins[0];
      if (!Number.isFinite(cmd.qty) || cmd.qty <= 0 || !Number.isFinite(cmd.rate) || cmd.rate <= 0) {
        return fail(state, 'invalid', {
          ru: 'Укажи корректное кол-во и курс',
          en: 'Invalid quantity or rate',
        });
      }
      const cleanQty = Number(cmd.qty.toFixed(6));
      const cleanRate = Number(cmd.rate.toFixed(coin.price < 0.01 ? 6 : 4));
      const totalUsd = round2(cleanQty * cleanRate);
      if (totalUsd <= 0) return fail(state, 'invalid');
      const focusCost = getActionFocusCost(state, BALANCE.focusCosts.p2pOrder);
      if (state.focus < focusCost) {
        return fail(state, 'noFocus', notEnoughFocusMsg(focusCost, state.focus));
      }
      const fillDelayMs = rollP2pFillDelayMs(rng);
      const fillableNow = isUserOrderFillable(cmd.side, cleanRate, coin.price);
      const msg: LocalizedText = fillableNow
        ? { ru: 'Ордер размещён в очередь эскроу', en: 'Order posted to escrow queue' }
        : { ru: 'Размещён (курс вне ±2.2% — ждёт цену)', en: 'Posted (outside ±2.2% band — waiting)' };

      if (cmd.side === 'buy') {
        if (state.balance < totalUsd) return fail(state, 'noMoney', noMoneyMsg);
        return {
          ok: true,
          sfx: 'trade',
          msg,
          state: {
            ...state,
            balance: round2(state.balance - totalUsd),
            focus: Math.max(0, state.focus - focusCost),
            stress: clampStress(state, state.stress - 2),
            dailyStats: {
              ...state.dailyStats,
              p2pUserOrdersToday: state.dailyStats.p2pUserOrdersToday + 1,
            },
            userP2pOrders: [
              {
                id: `ord_${cmd.nowMs}_${state.rngCounter}_${state.userP2pOrders.length}`,
                side: cmd.side,
                coinId: cmd.coinId,
                qty: cleanQty,
                rate: cleanRate,
                method: cmd.method,
                lockedUsd: totalUsd,
                lockedCoinQty: 0,
                createdAtMs: cmd.nowMs,
                fillAtMs: cmd.nowMs + fillDelayMs,
              },
              ...state.userP2pOrders,
            ],
          },
        };
      }

      const held = Number(state.holdings[cmd.coinId] || 0);
      if (held < cleanQty) {
        return fail(state, 'noMoney', {
          ru: `Не хватает ${coin.name} в портфеле`,
          en: `Not enough ${coin.name}`,
        });
      }
      return {
        ok: true,
        sfx: 'trade',
        msg,
        state: {
          ...state,
          focus: Math.max(0, state.focus - focusCost),
          holdings: { ...state.holdings, [cmd.coinId]: Number((held - cleanQty).toFixed(6)) },
          dailyStats: {
            ...state.dailyStats,
            p2pUserOrdersToday: state.dailyStats.p2pUserOrdersToday + 1,
          },
          userP2pOrders: [
            {
              id: `ord_${cmd.nowMs}_${state.rngCounter}_${state.userP2pOrders.length}`,
              side: cmd.side,
              coinId: cmd.coinId,
              qty: cleanQty,
              rate: cleanRate,
              method: cmd.method,
              lockedUsd: 0,
              lockedCoinQty: cleanQty,
              createdAtMs: cmd.nowMs,
              fillAtMs: cmd.nowMs + fillDelayMs,
            },
            ...state.userP2pOrders,
          ],
        },
      };
    }

    case 'cancelUserP2pOrder': {
      const ord = state.userP2pOrders.find((o) => o.id === cmd.orderId);
      if (!ord) return fail(state, 'invalid');
      return {
        ok: true,
        sfx: 'cancel',
        msg: { ru: 'Ордер отменён, средства возвращены', en: 'Order cancelled & refunded' },
        state: {
          ...state,
          balance: round2(state.balance + ord.lockedUsd),
          holdings: {
            ...state.holdings,
            [ord.coinId]: Number(((state.holdings[ord.coinId] || 0) + ord.lockedCoinQty).toFixed(6)),
          },
          userP2pOrders: state.userP2pOrders.filter((o) => o.id !== cmd.orderId),
        },
      };
    }

    case 'buyRiskyP2P': {
      if (isAtMaxStress(state)) return fail(state, 'maxStress', maxStressMsg);
      const bucket = Math.floor(Math.max(0, DAY_SECONDS - state.daySecLeft) / 60);
      const offer = generateSystemScamP2POffers(state.day, bucket).find((o) => o.id === cmd.offerId);
      if (!offer) return { ok: false, state, error: 'invalid' };
      const coin = ctx.coins.find((c) => c.id === offer.coinId) || ctx.coins[0];
      const unitPrice = coin.price * offer.priceMult;
      const maxOfferUsd = round2(Math.max(10, offer.qty * unitPrice));
      const rawAmount = cmd.amountUsd;
      if (!Number.isFinite(rawAmount) || rawAmount < 10) {
        return fail(state, 'invalid', { ru: 'Мин. сумма сделки $10', en: 'Min deal amount $10' });
      }
      const amount = round2(Math.min(rawAmount, maxOfferUsd));
      if (state.balance < amount) return fail(state, 'noMoney', noMoneyMsg);
      const focusCost = getActionFocusCost(state, BALANCE.focusCosts.p2pRisky);
      if (state.focus < focusCost) {
        return fail(state, 'noFocus', notEnoughFocusMsg(focusCost, state.focus));
      }

      const mods = getStatusModifiers(state);
      const sb = getShopBonuses(state);
      const scamChance = Math.max(0.05, Math.min(0.75, offer.scamChance + mods.p2pScamBonus));
      const qty = Number((amount / unitPrice).toFixed(6));
      const common = {
        dailyStats: { ...state.dailyStats, p2pDealsToday: state.dailyStats.p2pDealsToday + 1 },
        weeklyStats: {
          tradesWeek: state.weeklyStats?.tradesWeek ?? 0,
          jobsWeek: state.weeklyStats?.jobsWeek ?? 0,
          p2pWeek: (state.weeklyStats?.p2pWeek ?? 0) + 1,
          minigamesWeek: state.weeklyStats?.minigamesWeek ?? 0,
        },
        stats: { ...state.stats, p2pDealsCount: state.stats.p2pDealsCount + 1 },
      };

      if (rng.next() < scamChance) {
        const baseStressHit = state.upgrades.stress_shield ? 8 : 12;
        const stressHit = Math.max(5, Math.round(baseStressHit * sb.stressMult * mods.stressGainMult));
        return {
          ok: true,
          sfx: 'loss',
          msg: {
            ru: `Кинул ${offer.nick}! -${usd(amount)}`,
            en: `Scammed by ${offer.nick}! -${usd(amount)}`,
          },
          state: {
            ...state,
            ...common,
            balance: round2(state.balance - amount),
            focus: Math.max(0, state.focus - focusCost),
            stress: clampStress(state, state.stress - stressHit),
            p2pActivityLog: [
              { day: state.day, text: `Скам от ${offer.nick}: -${usd(amount)}` },
              ...state.p2pActivityLog,
            ].slice(0, 20),
          },
        };
      }

      const prevQty = state.holdings[coin.id] || 0;
      const prevAvg = state.avgEntryPrices[coin.id] || coin.price;
      const text = `${offer.nick}: +${formatCoinQty(qty, coin.id)} ${coin.name}`;
      return {
        ok: true,
        sfx: 'win',
        msg: { ru: text, en: text },
        state: {
          ...state,
          ...common,
          balance: round2(state.balance - amount),
          focus: Math.max(0, state.focus - focusCost),
          holdings: { ...state.holdings, [coin.id]: Number((prevQty + qty).toFixed(6)) },
          avgEntryPrices: {
            ...state.avgEntryPrices,
            [coin.id]: getUpdatedAvgEntry(prevQty, prevAvg, qty, unitPrice),
          },
          stress: clampStress(state, state.stress - 2),
          p2pActivityLog: [
            { day: state.day, text: `Риск (${offer.nick}): +${formatCoinQty(qty, coin.id)} ${coin.name}` },
            ...state.p2pActivityLog,
          ].slice(0, 20),
        },
      };
    }

    case 'enterListing': {
      const round = getListingRoundState(cmd.nowMs);
      if (round.phase !== 'subscription') {
        return fail(state, 'locked', {
          ru: 'Подписка на этот раунд уже закрыта — дождись следующего листинга',
          en: 'Subscription for this round is closed — wait for the next listing',
        });
      }
      if (state.activeListing || state.listingLastSettledRoundId === round.roundId) {
        return fail(state, 'already', {
          ru: 'Ты уже участвуешь в этом листинге',
          en: 'Already entered this listing round',
        });
      }
      if (isAtMaxStress(state)) return fail(state, 'maxStress', maxStressMsg);
      const rawStake = round2(Number(cmd.stake) || 0);
      if (!Number.isFinite(rawStake) || rawStake < BALANCE.listing.minStake) {
        return fail(state, 'invalid', {
          ru: `Минимальный вход в листинг: $${BALANCE.listing.minStake}`,
          en: `Minimum listing allocation: $${BALANCE.listing.minStake}`,
        });
      }
      if (rawStake > state.balance) {
        return fail(state, 'noMoney', noMoneyMsg);
      }
      const nw = getNetWorth(state, ctx.coins);
      const maxAllowed = getListingMaxStake(state.balance, nw, state.housingId);
      if (rawStake > maxAllowed) {
        return fail(state, 'limit', {
          ru: `Лимит аллокации на раунд: $${maxAllowed.toFixed(0)} (улучши жильё для роста лимита)`,
          en: `Round cap is $${maxAllowed.toFixed(0)} (upgrade housing to raise cap)`,
        });
      }
      const m = getStatusModifiers(state);
      const focusCost = getActionFocusCost(state, BALANCE.focusCosts.listingEnter);
      if (state.focus < focusCost) {
        return fail(state, 'noFocus', notEnoughFocusMsg(focusCost, state.focus));
      }
      const feeRate = Math.min(0.12, BALANCE.listing.feeRate + m.derivateFeeAdd);
      const netStakeUsd = round2(rawStake * (1 - feeRate));
      const tokenQty = Number((netStakeUsd / round.entryPrice).toFixed(4));
      const sb = getShopBonuses(state, cmd.nowMs);
      const baseStress = BALANCE.listing.entryStressByTier[round.token.tier];
      const stressGain = Math.max(1, Math.round(baseStress * sb.stressMult * m.stressGainMult));

      return {
        ok: true,
        sfx: 'trade',
        msg: {
          ru: `Заявка на $${round.token.ticker} принята: ${formatUsd(rawStake)}`,
          en: `Entered $${round.token.ticker} listing: ${formatUsd(rawStake)}`,
        },
        state: {
          ...state,
          balance: round2(state.balance - rawStake),
          focus: Math.max(0, state.focus - focusCost),
          stress: clampStress(state, state.stress - stressGain),
          listingStakeAmount: rawStake,
          activeListing: {
            roundId: round.roundId,
            tokenId: round.token.id,
            ticker: round.token.ticker,
            tier: round.token.tier,
            investedUsd: rawStake,
            netStakeUsd,
            entryPrice: round.entryPrice,
            tokenQty,
          },
        },
      };
    }

    case 'sellListing': {
      const pos = state.activeListing;
      if (!pos) return fail(state, 'invalid');
      const round = getListingRoundState(cmd.nowMs);
      if (round.roundId === pos.roundId && round.phase === 'subscription') {
        return fail(state, 'locked', {
          ru: 'Торги ещё не открылись — дождись старта листинга',
          en: 'Trading has not launched yet — wait for open',
        });
      }
      const expiredOrCooldown =
        round.roundId > pos.roundId || (round.roundId === pos.roundId && round.phase === 'cooldown');
      const outcome = expiredOrCooldown ? getListingRoundOutcome(pos.roundId) : null;
      const sellMult = outcome ? outcome.closeMult : round.currentMult;
      const athMult = outcome ? outcome.athMult : round.athMult;
      const payoutUsd = round2(pos.netStakeUsd * sellMult);
      const pnlUsd = round2(payoutUsd - pos.investedUsd);
      const meaningfulMove = Math.abs(pnlUsd) >= 0.5;
      const calmDelta = pnlUsd > 0 ? 2 : pnlUsd < 0 ? -5 : 0;

      const histEntry = {
        id: `lst_${pos.roundId}_${cmd.nowMs}`,
        roundId: pos.roundId,
        ticker: pos.ticker,
        tier: pos.tier,
        investedUsd: pos.investedUsd,
        sellMult: Number(sellMult.toFixed(2)),
        athMult: Number(athMult.toFixed(2)),
        payoutUsd,
        pnlUsd,
        autoSettled: expiredOrCooldown,
        day: state.day,
        time: formatShortTime(),
      };

      const msgText =
        pnlUsd >= 0
          ? `$${pos.ticker} | x${sellMult.toFixed(2)} (+${formatUsd(pnlUsd)})`
          : `$${pos.ticker} | x${sellMult.toFixed(2)} (-${formatUsd(Math.abs(pnlUsd))})`;

      return {
        ok: true,
        sfx: pnlUsd >= 0 ? 'win' : 'loss',
        msg: { ru: msgText, en: msgText },
        state: {
          ...state,
          balance: round2(state.balance + payoutUsd),
          stress: clampStress(state, state.stress + calmDelta),
          activeListing: null,
          listingLastSettledRoundId: pos.roundId,
          listingHistory: [histEntry, ...state.listingHistory].slice(0, 20),
          dailyTournamentPnl: round2(state.dailyTournamentPnl + pnlUsd),
          seasonBonusPoints: Math.max(0, state.seasonBonusPoints + Math.round(pnlUsd * 0.25)),
          clanXp:
            hasClan(state) && meaningfulMove && pnlUsd > 0
              ? state.clanXp + Math.max(4, Math.min(25, Math.round(pnlUsd * 0.35)))
              : state.clanXp,
          dailyStats: {
            ...state.dailyStats,
            tradesToday: state.dailyStats.tradesToday + (meaningfulMove ? 1 : 0),
          },
          stats: {
            ...state.stats,
            tradesCount: state.stats.tradesCount + (meaningfulMove ? 1 : 0),
            exchangeProfitTotal: round2((state.stats.exchangeProfitTotal ?? 0) + pnlUsd),
          },
        },
      };
    }

    case 'settleExpiredListing': {
      const pos = state.activeListing;
      if (!pos) return fail(state, 'invalid');
      const round = getListingRoundState(cmd.nowMs);
      const isFinished =
        round.roundId > pos.roundId || (round.roundId === pos.roundId && round.phase === 'cooldown');
      if (!isFinished) {
        return fail(state, 'locked');
      }
      const outcome = getListingRoundOutcome(pos.roundId);
      const payoutUsd = round2(pos.netStakeUsd * outcome.closeMult);
      const pnlUsd = round2(payoutUsd - pos.investedUsd);
      const meaningfulMove = Math.abs(pnlUsd) >= 0.5;
      const histEntry = {
        id: `lst_${pos.roundId}_${cmd.nowMs}`,
        roundId: pos.roundId,
        ticker: pos.ticker,
        tier: pos.tier,
        investedUsd: pos.investedUsd,
        sellMult: Number(outcome.closeMult.toFixed(2)),
        athMult: Number(outcome.athMult.toFixed(2)),
        payoutUsd,
        pnlUsd,
        autoSettled: true,
        day: state.day,
        time: formatShortTime(),
      };
      const sign = pnlUsd >= 0 ? '+' : '-';
      return {
        ok: true,
        sfx: pnlUsd >= 0 ? 'win' : 'loss',
        msg: {
          ru: `Итог листинга $${pos.ticker}: x${outcome.closeMult.toFixed(2)} (${sign}${formatUsd(Math.abs(pnlUsd))})`,
          en: `Listing $${pos.ticker} closed: x${outcome.closeMult.toFixed(2)} (${sign}${formatUsd(Math.abs(pnlUsd))})`,
        },
        state: {
          ...state,
          balance: round2(state.balance + payoutUsd),
          activeListing: null,
          listingLastSettledRoundId: pos.roundId,
          listingHistory: [histEntry, ...state.listingHistory].slice(0, 20),
          dailyTournamentPnl: round2(state.dailyTournamentPnl + pnlUsd),
          seasonBonusPoints: Math.max(0, state.seasonBonusPoints + Math.round(pnlUsd * 0.25)),
          dailyStats: {
            ...state.dailyStats,
            tradesToday: state.dailyStats.tradesToday + (meaningfulMove ? 1 : 0),
          },
          stats: {
            ...state.stats,
            tradesCount: state.stats.tradesCount + (meaningfulMove ? 1 : 0),
            exchangeProfitTotal: round2((state.stats.exchangeProfitTotal ?? 0) + pnlUsd),
          },
        },
      };
    }

    case 'openOption': {
      if (state.activeOption) {
        return fail(state, 'already', {
          ru: 'Дождись завершения текущего опциона',
          en: 'Wait for your active option to expire',
        });
      }
      if (isAtMaxStress(state)) return fail(state, 'maxStress', maxStressMsg);
      const coin = ctx.coins.find((c) => c.id === cmd.coinId);
      if (!coin || coin.price <= 0) return fail(state, 'invalid');
      if (cmd.durationSec !== 30 && cmd.durationSec !== 60) return fail(state, 'invalid');

      const rawStake = round2(Number(cmd.stake) || 0);
      if (!Number.isFinite(rawStake) || rawStake < BALANCE.options.minStake) {
        return fail(state, 'invalid', {
          ru: `Минимальная ставка в опционе: $${BALANCE.options.minStake}`,
          en: `Minimum option stake: $${BALANCE.options.minStake}`,
        });
      }
      if (rawStake > state.balance) {
        return fail(state, 'noMoney', noMoneyMsg);
      }

      const nw = getNetWorth(state, ctx.coins);
      const hardCap = getOptionHardCap(nw, state.housingId);
      if (rawStake > hardCap) {
        return fail(state, 'limit', {
          ru: `Лимит опциона: $${hardCap} (до 25% капитала, растёт с жильём)`,
          en: `Option cap: $${hardCap} (up to 25% net worth, scales with housing)`,
        });
      }

      const nowMs = Number.isFinite(cmd.nowMs) ? cmd.nowMs : Date.now();
      const m = getStatusModifiers(state);
      const baseFocus =
        cmd.durationSec === 30 ? BALANCE.focusCosts.option30s : BALANCE.focusCosts.option60s;
      const focusCost = getActionFocusCost(state, baseFocus);
      if (state.focus < focusCost) {
        return fail(state, 'noFocus', notEnoughFocusMsg(focusCost, state.focus));
      }
      const { mult } = getOptionPayoutMult(cmd.durationSec, coin.id, nowMs, m.optionPayoutPenalty);
      const sb = getShopBonuses(state, nowMs);
      const baseStress =
        cmd.durationSec === 30 ? BALANCE.options.entryStress30s : BALANCE.options.entryStress60s;
      const stressGain = Math.max(1, Math.round(baseStress * sb.stressMult * m.stressGainMult));
      const dirArrow = cmd.direction === 'up' ? '▲' : '▼';

      return {
        ok: true,
        sfx: 'trade',
        msg: {
          ru: `Опцион ${dirArrow} ${coin.name} (${cmd.durationSec}с | x${mult.toFixed(2)}): $${rawStake}`,
          en: `Option ${dirArrow} ${coin.name} (${cmd.durationSec}s | x${mult.toFixed(2)}): $${rawStake}`,
        },
        state: {
          ...state,
          balance: round2(state.balance - rawStake),
          focus: Math.max(0, state.focus - focusCost),
          stress: clampStress(state, state.stress - stressGain),
          optionStakeAmount: rawStake,
          optionDurationSec: cmd.durationSec,
          activeOption: {
            id: `opt_${nowMs}_${state.rngCounter}`,
            coinId: coin.id,
            direction: cmd.direction,
            durationSec: cmd.durationSec,
            strikePrice: coin.price,
            stake: rawStake,
            payoutMult: mult,
            openedAtMs: nowMs,
            expiresAtMs: nowMs + cmd.durationSec * 1000,
          },
        },
      };
    }

    case 'settleOption': {
      const pos = state.activeOption;
      if (!pos) return fail(state, 'invalid');
      const nowMs = Number.isFinite(cmd.nowMs) ? cmd.nowMs : Date.now();
      if (nowMs < pos.expiresAtMs) {
        return fail(state, 'locked', {
          ru: 'Опцион ещё не истёк',
          en: 'Option has not expired yet',
        });
      }

      const coin = ctx.coins.find((c) => c.id === pos.coinId) || ctx.coins[0];
      const { outcome, payoutUsd, pnlUsd } = evaluateOptionOutcome(pos, coin.price);
      const calmDelta = outcome === 'win' ? 1 : outcome === 'loss' ? -4 : 0;
      const counted = outcome !== 'tie';
      const dirArrow = pos.direction === 'up' ? '▲' : '▼';

      const histEntry = {
        id: pos.id,
        coinId: pos.coinId,
        direction: pos.direction,
        durationSec: pos.durationSec,
        strikePrice: pos.strikePrice,
        closePrice: coin.price,
        stake: pos.stake,
        payoutMult: pos.payoutMult,
        outcome,
        payoutUsd,
        pnlUsd,
        day: state.day,
        time: formatShortTime(new Date(nowMs)),
      };

      const msg: LocalizedText =
        outcome === 'win'
          ? {
              ru: `Опцион ${dirArrow} ${pos.coinId} в плюс: +${formatUsd(pnlUsd)}`,
              en: `Option ${dirArrow} ${pos.coinId} won: +${formatUsd(pnlUsd)}`,
            }
          : outcome === 'tie'
            ? {
                ru: `Опцион ${dirArrow} ${pos.coinId}: ничья, возврат ${formatUsd(payoutUsd)}`,
                en: `Option ${dirArrow} ${pos.coinId}: push, refunded ${formatUsd(payoutUsd)}`,
              }
            : {
                ru: `Опцион ${dirArrow} ${pos.coinId} не зашёл: -${formatUsd(pos.stake)}`,
                en: `Option ${dirArrow} ${pos.coinId} lost: -${formatUsd(pos.stake)}`,
              };

      return {
        ok: true,
        sfx: outcome === 'win' ? 'win' : outcome === 'tie' ? 'click' : 'loss',
        msg,
        state: {
          ...state,
          balance: round2(state.balance + payoutUsd),
          stress: clampStress(state, state.stress + calmDelta),
          activeOption: null,
          optionHistory: [histEntry, ...state.optionHistory].slice(0, 20),
          dailyTournamentPnl: round2(state.dailyTournamentPnl + pnlUsd),
          seasonBonusPoints: Math.max(0, state.seasonBonusPoints + Math.round(pnlUsd * 0.25)),
          clanXp:
            hasClan(state) && counted && outcome === 'win'
              ? state.clanXp + Math.max(3, Math.min(20, Math.round(pnlUsd * 0.35)))
              : state.clanXp,
          dailyStats: {
            ...state.dailyStats,
            tradesToday: state.dailyStats.tradesToday + (counted ? 1 : 0),
          },
          stats: {
            ...state.stats,
            tradesCount: state.stats.tradesCount + (counted ? 1 : 0),
            exchangeProfitTotal: round2((state.stats.exchangeProfitTotal ?? 0) + pnlUsd),
          },
        },
      };
    }

    case 'startCopyTrade': {
      if (state.activeCopy) {
        return fail(state, 'already', {
          ru: 'У тебя уже запущено копирование трейдера',
          en: 'You already have an active copy session',
        });
      }
      if (isAtMaxStress(state)) return fail(state, 'maxStress', maxStressMsg);
      const rawTrader = cmd.trader;
      const traderId = String(rawTrader?.id || '').trim().slice(0, 64);
      if (!traderId || traderId === 'player' || traderId === 'self') {
        return fail(state, 'invalid');
      }
      const traderNick = String(rawTrader?.nick || '').trim().slice(0, 32);
      if (!traderNick) return fail(state, 'invalid');
      const traderAvatar = String(rawTrader?.avatar || '👤').slice(0, 64);
      const traderTag = String(rawTrader?.tag || '').trim().toUpperCase().slice(0, 4);
      const traderRank = Math.max(1, Math.min(1000, Math.floor(Number(rawTrader?.rank) || 1)));
      const style = normalizeCopyStyle(rawTrader?.style);
      const styleParams = getCopyStyleParams(style);
      const favCoins = normalizeFavCoins(rawTrader?.favCoins, traderId);

      const validSl = BALANCE.copy.validStopLosses as readonly number[];
      const stopLossPct = validSl.includes(cmd.stopLossPct) ? cmd.stopLossPct : 35;

      const rawStake = round2(Number(cmd.stake) || 0);
      if (!Number.isFinite(rawStake) || rawStake < BALANCE.copy.minStake) {
        return fail(state, 'invalid', {
          ru: `Минимальный депозит для копитрейдинга: $${BALANCE.copy.minStake}`,
          en: `Minimum copy allocation: $${BALANCE.copy.minStake}`,
        });
      }
      if (rawStake > state.balance) {
        return fail(state, 'noMoney', noMoneyMsg);
      }

      const nowMs = Number.isFinite(cmd.nowMs) ? cmd.nowMs : Date.now();
      const nw = getNetWorth(state, ctx.coins);
      const hardCap = getCopyHardCap(nw, state.housingId);
      if (rawStake > hardCap) {
        return fail(state, 'limit', {
          ru: `Лимит копитрейда: $${hardCap} (до 40% капитала, растёт с жильём)`,
          en: `Copy cap: $${hardCap} (up to 40% net worth, scales with housing)`,
        });
      }

      const m = getStatusModifiers(state);
      const focusCost = getActionFocusCost(state, BALANCE.focusCosts.copyStart);
      if (state.focus < focusCost) {
        return fail(state, 'noFocus', notEnoughFocusMsg(focusCost, state.focus));
      }
      const feeRate = Math.min(0.10, BALANCE.copy.entryFeeRate + m.derivateFeeAdd);
      const netStakeUsd = round2(rawStake * (1 - feeRate));
      const startSlotId = Math.floor(nowMs / BALANCE.copy.tradeIntervalMs);
      const sb = getShopBonuses(state, nowMs);
      const entryStress = Math.max(1, Math.round(styleParams.entryStress * sb.stressMult * m.stressGainMult));

      return {
        ok: true,
        sfx: 'trade',
        msg: {
          ru: `Копируешь #${traderRank} ${traderNick}: ${formatUsd(rawStake)} (SL -${stopLossPct}%)`,
          en: `Copying #${traderRank} ${traderNick}: ${formatUsd(rawStake)} (SL -${stopLossPct}%)`,
        },
        state: {
          ...state,
          balance: round2(state.balance - rawStake),
          focus: Math.max(0, state.focus - focusCost),
          stress: clampStress(state, state.stress - entryStress),
          copyStakeAmount: rawStake,
          copyStopLossPct: stopLossPct,
          activeCopy: {
            id: `cpy_${nowMs}_${state.rngCounter}`,
            traderId,
            traderNick,
            traderAvatar,
            traderTag,
            traderRank,
            traderStyle: style,
            favCoins,
            investedUsd: rawStake,
            netStakeUsd,
            stopLossPct,
            profitShareRate: styleParams.profitShareRate,
            startSlotId,
            maxTrades: BALANCE.copy.maxTradesPerSession,
            startedAtMs: nowMs,
          },
        },
      };
    }

    case 'stopCopyTrade':
    case 'settleFinishedCopyTrade': {
      const pos = state.activeCopy;
      if (!pos) return fail(state, 'invalid');
      const nowMs = Number.isFinite(cmd.nowMs) ? cmd.nowMs : Date.now();
      const computed = computeCopySessionState(pos, nowMs);

      if (cmd.type === 'settleFinishedCopyTrade' && !computed.isFinished) {
        return fail(state, 'locked');
      }

      const nick = pos.traderNick || pos.traderId;
      const avatar = pos.traderAvatar || '👤';
      const rank = pos.traderRank || 1;
      const counted = computed.tradesDone > 0;
      const calmDelta = computed.pnlUsd > 0 ? 2 : computed.pnlUsd < 0 ? -5 : 0;
      const autoSettled = cmd.type === 'settleFinishedCopyTrade' || computed.isFinished;

      const histEntry = {
        id: pos.id,
        traderId: pos.traderId,
        traderNick: nick,
        traderAvatar: avatar,
        traderRank: rank,
        investedUsd: pos.investedUsd,
        grossEquityUsd: computed.currentEquityUsd,
        profitShareUsd: computed.profitShareUsd,
        payoutUsd: computed.payoutUsd,
        pnlUsd: computed.pnlUsd,
        tradesCount: computed.tradesDone,
        slTriggered: computed.slTriggered,
        autoSettled,
        day: state.day,
        time: formatShortTime(new Date(nowMs)),
      };

      const sign = computed.pnlUsd >= 0 ? '+' : '-';
      const absPnl = formatUsd(Math.abs(computed.pnlUsd));
      const msg: LocalizedText = computed.slTriggered
        ? {
            ru: `Стоп-лосс у ${nick} (-${pos.stopLossPct}%): возврат ${formatUsd(computed.payoutUsd)}`,
            en: `${nick} Stop-Loss (-${pos.stopLossPct}%): returned ${formatUsd(computed.payoutUsd)}`,
          }
        : {
            ru: `Копитрейд ${nick} закрыт: ${sign}${absPnl}`,
            en: `Copy ${nick} closed: ${sign}${absPnl}`,
          };

      return {
        ok: true,
        sfx: computed.pnlUsd >= 0 ? 'win' : 'loss',
        msg,
        state: {
          ...state,
          balance: round2(state.balance + computed.payoutUsd),
          stress: clampStress(state, state.stress + calmDelta),
          activeCopy: null,
          copyHistory: [histEntry, ...state.copyHistory].slice(0, 20),
          dailyTournamentPnl: round2(state.dailyTournamentPnl + computed.pnlUsd),
          seasonBonusPoints: Math.max(0, state.seasonBonusPoints + Math.round(computed.pnlUsd * 0.25)),
          clanXp:
            hasClan(state) && counted && computed.pnlUsd > 0
              ? state.clanXp + Math.max(4, Math.min(25, Math.round(computed.pnlUsd * 0.35)))
              : state.clanXp,
          dailyStats: {
            ...state.dailyStats,
            tradesToday: state.dailyStats.tradesToday + (counted ? 1 : 0),
          },
          stats: {
            ...state.stats,
            tradesCount: state.stats.tradesCount + (counted ? 1 : 0),
            exchangeProfitTotal: round2((state.stats.exchangeProfitTotal ?? 0) + computed.pnlUsd),
          },
        },
      };
    }

    case 'setSpotProtection': {
      const coin = ctx.coins.find((c) => c.id === cmd.coinId);
      if (!coin) return fail(state, 'invalid');
      const hasAny = cmd.tpPct !== null || cmd.slPct !== null || cmd.trailingPct !== null;
      if (!hasAny) {
        const nextProt = { ...(state.spotProtections || {}) };
        delete nextProt[coin.id];
        return {
          ok: true,
          sfx: 'cancel',
          msg: {
            ru: `Авто-защита ${coin.name} отключена`,
            en: `${coin.name} auto-protection cleared`,
          },
          state: {
            ...state,
            spotProtections: nextProt,
          },
        };
      }
      if (!state.upgrades.terminal_v3) {
        return fail(state, 'locked', {
          ru: 'Нужен апгрейд «Терминал v3» в Магазине для спот TP/SL и Трейлинг-стопа',
          en: 'Unlock "Terminal v3" in Shop for Spot TP/SL & Trailing Stop',
        });
      }
      const held = Number(state.holdings[coin.id] || 0);
      if (held <= 0) {
        return fail(state, 'invalid', {
          ru: `Нет ${coin.name} на балансе для установки защиты`,
          en: `No ${coin.name} held to protect`,
        });
      }
      if (cmd.tpPct !== null && (!Number.isFinite(cmd.tpPct) || cmd.tpPct < 2 || cmd.tpPct > 500)) {
        return fail(state, 'invalid', {
          ru: 'Спот TP должен быть от 2% до 500%',
          en: 'Spot TP must be between 2% and 500%',
        });
      }
      if (cmd.slPct !== null && (!Number.isFinite(cmd.slPct) || cmd.slPct < 2 || cmd.slPct > 80)) {
        return fail(state, 'invalid', {
          ru: 'Спот SL должен быть от 2% до 80%',
          en: 'Spot SL must be between 2% and 80%',
        });
      }
      if (
        cmd.trailingPct !== null &&
        (!Number.isFinite(cmd.trailingPct) || cmd.trailingPct < 1.5 || cmd.trailingPct > 50)
      ) {
        return fail(state, 'invalid', {
          ru: 'Трейлинг-стоп должен быть от 1.5% до 50%',
          en: 'Trailing stop must be between 1.5% and 50%',
        });
      }
      const nowMs = typeof cmd.nowMs === 'number' && Number.isFinite(cmd.nowMs) ? cmd.nowMs : Date.now();
      const prevProt = state.spotProtections?.[coin.id];
      const peakPrice = Math.max(coin.price, Number(prevProt?.peakPrice) || coin.price);
      const nextProt = {
        ...(state.spotProtections || {}),
        [coin.id]: {
          coinId: coin.id,
          tpPct: cmd.tpPct,
          slPct: cmd.slPct,
          trailingPct: cmd.trailingPct,
          peakPrice,
          updatedAtMs: nowMs,
        },
      };
      return {
        ok: true,
        sfx: 'toggle',
        msg: {
          ru: `🛡️ Защита ${coin.name} активна${cmd.trailingPct ? ` (Трейлинг -${cmd.trailingPct}%)` : ''}`,
          en: `🛡️ ${coin.name} protection active${cmd.trailingPct ? ` (Trailing -${cmd.trailingPct}%)` : ''}`,
        },
        state: {
          ...state,
          spotProtections: nextProt,
        },
      };
    }

    default:
      return null;
  }
}
