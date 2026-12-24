import type React from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { applyCommand } from '../core/commands';
import {
  applyOfflinePassiveRecovery,
  BALANCE,
  stepPassiveFocusStress,
  type PassiveTimers,
} from '../core/balance';
import { consumeLiquidationShield } from '../core/boostVault';
import { getTradingChallengeWindow } from '../core/tradingChallenge';
import { createCounterRng } from '../core/rng';
import {
  PRICE_HISTORY_LIMIT,
  PRICE_TICK_MS,
  stepPrices,
  type MarketMicroStateMap,
} from '../core/world';
import type {
  AuthoritativeMarketResponse,
  CoinMarketStats,
  MarketNewsSnapshot,
} from '../core/marketFeed';
import { getListingRoundState } from '../core/listing';
import { stepGridBots } from '../core/gridBot';
import { buildLimitFillNote, formatOrderPrice, matchSpotLimitOrders } from '../core/limitOrders';
import { settleFuturesPositionAtPrice } from '../core/futuresSettlement';
import { evaluateAchievements } from '../core/achievements';
import {
  BANKRUPTCY_DEBT_LIMIT,
  DAY_SECONDS,
  I18N,
  NEWS_INTERVAL_SEC,
  NEWS_ITEMS,
} from '../data/gameData';
import type { Coin, CoinId, GameState } from '../types/game';
import {
  appendDailyPnl,
  formatCoinQty,
  formatShortTime,
  formatUsd,
  getActiveDailyEvent,
  getFuturesPnl,
  getFuturesRawPnl,
  getIsoWeekKey,
  getMaxFocus,
  getMaxStress,
  getNetWorth,
  getPassiveRecoveryConfig,
  getShopBonuses,
  getSpotExecutionPrices,
  getSpotFeeRate,
  getSpotOrderImpactSlip,
  getStatusModifiers,
  getTodayDateKey,
  getTournamentBonusMult,
  getUpdatedAvgEntry,
  getWeekendSprintInfo,
  getWeeklyUpkeep,
  getWhaleWaveState,
  hasClan,
  isUserOrderFillable,
  rollWhaleDirection,
} from '../utils/gameEngine';
import { fetchAuthoritativeMarket, getMarketStreamUrl } from '../utils/api/billingMarketApi';
import { isOfflinePreviewDetected } from '../utils/api/transport';
import { syncClockMs } from '../utils/clockStore';
import type { SoundKind } from '../utils/soundFx';
import { telegram } from '../utils/telegram';
import type { TradeReceiptData } from '../components/TradeReceiptCard';

function appendBoundedPrice(history: number[], nextPrice: number, limit = PRICE_HISTORY_LIMIT): number[] {
  const len = history.length;
  if (len < limit) {
    const out = history.slice();
    out.push(nextPrice);
    return out;
  }
  const out = history.slice(len - limit + 1);
  out.push(nextPrice);
  return out;
}

interface UseSimulationLoopParams {
  stateRef: React.MutableRefObject<GameState>;
  coinsRef: React.MutableRefObject<Coin[]>;
  setState: React.Dispatch<React.SetStateAction<GameState>>;
  setCoins: React.Dispatch<React.SetStateAction<Coin[]>>;
  setNowMs?: React.Dispatch<React.SetStateAction<number>>;
  persist: (nextState: GameState, nextCoins: Coin[], immediateSync?: boolean) => GameState;
  notify: (msg: string) => void;
  playSfx: (kind: SoundKind, extra?: { mult?: number }) => void;
  spawnFloater: (text: string, tone: 'emerald' | 'rose' | 'amber' | 'sky') => void;
  onBotPushEvent?: (payload: {
    eventType: 'limit_filled' | 'futures_closed' | 'side_job_done' | 'weekend_sprint';
    coinId?: string;
    side?: string;
    pnlUsd?: number;
    reason?: 'tp' | 'sl' | 'liq';
    qty?: number;
    targetPrice?: number;
    fillPrice?: number;
    effectivePrice?: number;
    feePct?: number;
    feeUsd?: number;
    isMarketable?: boolean;
    closePrice?: number;
    leverage?: number;
  }) => void;
  onTradeReceipt?: (receipt: TradeReceiptData) => void;
  seasonRanksRef?: React.MutableRefObject<{ personalRank?: number; clanRank?: number }>;
  paused?: boolean;
}

interface QueuedServerTick {
  tickSeq: number;
  prices: Partial<Record<CoinId, number>>;
  news?: MarketNewsSnapshot;
}

export function useSimulationLoop({
  stateRef,
  coinsRef,
  setState,
  setCoins,
  setNowMs,
  persist,
  notify,
  playSfx,
  spawnFloater,
  onBotPushEvent,
  onTradeReceipt,
  seasonRanksRef,
  paused = false,
}: UseSimulationLoopParams) {
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const onBotPushEventRef = useRef(onBotPushEvent);
  onBotPushEventRef.current = onBotPushEvent;
  const onTradeReceiptRef = useRef(onTradeReceipt);
  onTradeReceiptRef.current = onTradeReceipt;
  const lastWeekendNotifiedWeekRef = useRef<string | null>(null);
  const simSubTickRef = useRef(Math.floor(Date.now() / PRICE_TICK_MS));
  const localRngSeedRef = useRef(stateRef.current.rngSeed);
  const localRngCursorRef = useRef(stateRef.current.rngCounter || 0);
  const pendingNewsShockRef = useRef(false);
  const localNewsAgeRef = useRef(6);
  const localNewsTrapRef = useRef(false);
  const localMicroStateRef = useRef<MarketMicroStateMap>({});
  const passiveTimersRef = useRef<PassiveTimers>({
    focusRegenSec: 0,
    stressReliefSec: 0,
    futuresDrainSec: 0,
  });
  const passiveSecLeftRef = useRef({
    focusRegenSecLeft: 0,
    stressReliefSecLeft: 0,
    futuresDrainSecLeft: 0,
  });
  const lastTickMsRef = useRef<number>(Date.now());
  const whalePulseRef = useRef<{
    hourIndex: number;
    coinId: CoinId;
    direction: 'pump' | 'dump';
    phaseAge: number;
    phaseDur: number;
    stopHunt: boolean;
  } | null>(null);
  const serverMarketRef = useRef<{
    connected: boolean;
    lastTickSeq: number;
    lastContactMs: number;
    lastNewsSlot: number;
    queue: QueuedServerTick[];
  }>({
    connected: false,
    lastTickSeq: 0,
    lastContactMs: 0,
    lastNewsSlot: -1,
    queue: [],
  });
  const energyWarningSecLeftRef = useRef(0);
  const [energyWarningSecLeft, setEnergyWarningSecLeft] = useState(0);
  const [marketStats, setMarketStats] = useState<Partial<Record<CoinId, CoinMarketStats>>>({});

  const resetEnergyWarning = useCallback(() => {
    energyWarningSecLeftRef.current = 0;
    setEnergyWarningSecLeft(0);
  }, []);

  /** Applies an authoritative or fallback coin price tick and settles limits/futures/options live. */
  const applyMarketTick = useCallback(
    (
      nextCoins: Coin[],
      tickSeq: number,
      tickNowMs: number,
      rngCursor: number,
      serverNews?: MarketNewsSnapshot
    ) => {
      simSubTickRef.current = tickSeq;
      coinsRef.current = nextCoins;

      const prevS = stateRef.current;
      // Performance: only push 800ms React coin re-renders when prices are visibly displayed on screen
      // (Home/Market/P2P, or while Futures/Options/Limits/Protections are live). On Shop, Clans, Social,
      // Minigames, Donate, Pass, etc. we keep coinsRef 100% live and throttle React updates dramatically.
      const showsLivePrices =
        prevS.activeTab === 'home' ||
        prevS.activeTab === 'market' ||
        Boolean(prevS.futuresPos) ||
        Boolean(prevS.activeOption) ||
        prevS.spotLimitOrders.length > 0 ||
        Object.keys(prevS.spotProtections || {}).length > 0;
      if (showsLivePrices) {
        setCoins(nextCoins);
      } else {
        const hasHeldCoins = Object.values(prevS.holdings || {}).some((q) => (Number(q) || 0) > 0);
        if (hasHeldCoins && tickSeq % 6 === 0) {
          setCoins(nextCoins);
        }
      }

      if (prevS.gameOverReason) return;

      let s: GameState = prevS;
      let shouldPersistNow = false;
      let visibleChange = false;
      const curMaxStress = getMaxStress(s, tickNowMs);

      // Sync global synchronized news from server when available
      if (serverNews) {
        const safeIdx = ((serverNews.index % NEWS_ITEMS.length) + NEWS_ITEMS.length) % NEWS_ITEMS.length;
        const safeSec = Math.max(1, Math.min(NEWS_INTERVAL_SEC, Math.floor(serverNews.secLeft)));
        const slotChanged =
          serverMarketRef.current.lastNewsSlot >= 0 &&
          serverNews.slot !== serverMarketRef.current.lastNewsSlot;
        serverMarketRef.current.lastNewsSlot = serverNews.slot;
        if (slotChanged || safeIdx !== s.newsIndex || safeSec !== s.newsSecLeft) {
          let nextNewsHistory = s.newsHistory;
          if (slotChanged && safeIdx !== s.newsIndex) {
            const prevItem = NEWS_ITEMS[s.newsIndex % NEWS_ITEMS.length] || NEWS_ITEMS[0];
            nextNewsHistory = [
              {
                day: s.day,
                text: s.lang === 'en' ? prevItem.en : prevItem.ru,
              },
              ...s.newsHistory,
            ].slice(0, 10);
          }
          if (slotChanged || safeIdx !== s.newsIndex) {
            visibleChange = true;
          }
          s = {
            ...s,
            newsIndex: safeIdx,
            newsSecLeft: safeSec,
            newsHistory: nextNewsHistory,
          };
        }
      }

      // Active spot Grid Bots execution (responds live to 800ms price ticks)
      if (Array.isArray(s.gridBots) && s.gridBots.length > 0) {
        const gridRes = stepGridBots(s, nextCoins, tickNowMs);
        if (gridRes.changed) {
          s = gridRes.state;
          shouldPersistNow = true;
          if (gridRes.stopLosses.length > 0) {
            const sl = gridRes.stopLosses[0];
            const coinLabel = nextCoins.find((c) => c.id === sl.coinId)?.name ?? sl.coinId;
            playSfx('loss');
            notify(
              s.lang === 'en'
                ? `Grid bot ${coinLabel} Stop-Loss hit (${sl.pnlUsd >= 0 ? '+' : ''}$${sl.pnlUsd.toFixed(2)})`
                : `Грид-бот ${coinLabel}: сработал стоп-лосс (${sl.pnlUsd >= 0 ? '+' : ''}$${sl.pnlUsd.toFixed(2)})`
            );
          }
        }
      }

      // Spot Limit Orders matching (responds live to 800ms price ticks via shared core matcher)
      if (s.spotLimitOrders.length > 0) {
        const limitMatch = matchSpotLimitOrders(
          s,
          (ord) => {
            const coin = nextCoins.find((c) => c.id === ord.coinId);
            if (!coin || !Number.isFinite(coin.price) || coin.price <= 0) return null;
            const triggered =
              ord.side === 'buy' ? coin.price <= ord.targetPrice : coin.price >= ord.targetPrice;
            return triggered ? { fillPrice: coin.price, triggeredAtMs: tickNowMs } : null;
          },
          tickNowMs
        );
        if (limitMatch.filledCount > 0) {
          s = limitMatch.state;
          shouldPersistNow = true;
          playSfx('trade');
          const firstFilled = limitMatch.filledOrders[0];
          const extraCount = Math.max(0, limitMatch.filledOrders.length - 1);
          notify(
            firstFilled
              ? buildLimitFillNote(firstFilled, s.lang, { extraCount })
              : s.lang === 'en'
                ? 'Limit order filled!'
                : 'Лимитный ордер исполнен!'
          );
          if (firstFilled) {
            const feePct =
              typeof firstFilled.feeRate === 'number'
                ? Number((firstFilled.feeRate * 100).toFixed(3))
                : undefined;
            onBotPushEventRef.current?.({
              eventType: 'limit_filled',
              coinId: firstFilled.coinId,
              side: firstFilled.side,
              pnlUsd: firstFilled.pnlUsd ?? undefined,
              qty: firstFilled.qty,
              targetPrice: firstFilled.targetPrice,
              fillPrice: firstFilled.fillPrice,
              effectivePrice: firstFilled.effectivePrice,
              feePct,
              feeUsd: firstFilled.feeUsd,
              isMarketable: firstFilled.isMarketable,
            });
            const limHistory = s.tradeHistory[0] ?? {
              id: `lim_${tickNowMs}_${firstFilled.coinId}`,
              kind: 'limit' as const,
              side: firstFilled.side,
              coinId: firstFilled.coinId,
              qty: firstFilled.qty,
              price: firstFilled.effectivePrice ?? firstFilled.fillPrice,
              pnlUsd: firstFilled.pnlUsd ?? null,
              day: s.day,
              time: formatShortTime(),
            };
            const limNotional = Math.max(0.01, firstFilled.qty * (firstFilled.effectivePrice ?? firstFilled.fillPrice));
            const limPnl = typeof firstFilled.pnlUsd === 'number' ? firstFilled.pnlUsd : null;
            const limRoi =
              limPnl !== null && limNotional - limPnl >= 0.5
                ? Math.max(-100, Math.min(9999, (limPnl / (limNotional - limPnl)) * 100))
                : null;
            onTradeReceiptRef.current?.({
              id: `rc_lim_${tickNowMs}_${firstFilled.coinId}`,
              kind: 'limit',
              coinId: firstFilled.coinId,
              side: firstFilled.side,
              qty: firstFilled.qty,
              exitPrice: firstFilled.effectivePrice ?? firstFilled.fillPrice,
              targetPrice: firstFilled.targetPrice,
              feePct: feePct ?? null,
              feeUsd: firstFilled.feeUsd ?? null,
              pnlUsd: limPnl,
              roiPct: limRoi,
              reasonLabel: s.lang === 'en' ? 'Limit filled' : 'Лимит исполнен',
              isMarketable: firstFilled.isMarketable,
              historyEntry: limHistory,
            });
          }
        }
      }

      // Spot Auto Protection (TP / SL / Trailing Stop — Terminal v3)
      const activeProtEntries = s.spotProtections ? Object.entries(s.spotProtections) : [];
      if (activeProtEntries.length > 0) {
        const nextProtections = { ...(s.spotProtections || {}) };
        let protChanged = false;
        let protSoldCount = 0;
        let protCashDelta = 0;
        let protTourneyPnl = 0;
        let protSeasonPts = 0;
        let protCountedTrades = 0;
        const nextHoldings = { ...s.holdings };
        const nextAvg = { ...s.avgEntryPrices };
        const nextHistory = [...s.tradeHistory];
        const feeRate = getSpotFeeRate(s);
        const statusMods = getStatusModifiers(s);
        let lastProtNote = '';
        let lastProtWin = false;
        let lastProtReceipt: TradeReceiptData | null = null;
        let protExchangePnl = 0;

        for (const [cidKey, prot] of activeProtEntries) {
          if (!prot) continue;
          const cid = cidKey as CoinId;
          const held = Number(nextHoldings[cid] || 0);
          if (held <= 0) {
            delete nextProtections[cid];
            protChanged = true;
            continue;
          }
          const coin = nextCoins.find((c) => c.id === cid);
          if (!coin || coin.price <= 0) continue;

          const nextPeak = Math.max(Number(prot.peakPrice) || coin.price, coin.price);
          if (nextPeak > (Number(prot.peakPrice) || 0)) {
            nextProtections[cid] = { ...prot, peakPrice: nextPeak };
            protChanged = true;
          }

          const avgEntry = Number(nextAvg[cid] || 0);
          const pnlPct = avgEntry > 0 ? ((coin.price - avgEntry) / avgEntry) * 100 : 0;
          const dropFromPeakPct = nextPeak > 0 ? ((nextPeak - coin.price) / nextPeak) * 100 : 0;

          let trigReason: 'tp' | 'sl' | 'trailing' | null = null;
          if (prot.tpPct !== null && avgEntry > 0 && pnlPct >= prot.tpPct) {
            trigReason = 'tp';
          } else if (prot.slPct !== null && avgEntry > 0 && pnlPct <= -prot.slPct) {
            trigReason = 'sl';
          } else if (prot.trailingPct !== null && dropFromPeakPct >= prot.trailingPct) {
            trigReason = 'trailing';
          }

          if (trigReason) {
            const rawUsd = held * coin.price;
            const exec = getSpotExecutionPrices(
              coin.price,
              statusMods.spotSlipRate + getSpotOrderImpactSlip(s, rawUsd),
              feeRate
            );
            const fillPrice = exec.sellPrice;
            const proceeds = Number((held * fillPrice).toFixed(2));
            const costBasis = avgEntry > 0 ? avgEntry : coin.price;
            const realizedPnl = Number((proceeds - held * costBasis).toFixed(2));
            nextHoldings[cid] = 0;
            const hasSellLimit = s.spotLimitOrders.some((o) => o.side === 'sell' && o.coinId === cid);
            const hasSellP2p = s.userP2pOrders.some((o) => o.side === 'sell' && o.coinId === cid);
            if (!hasSellLimit && !hasSellP2p) delete nextAvg[cid];
            delete nextProtections[cid];
            protChanged = true;
            protSoldCount += 1;
            protCashDelta += proceeds;
            if (proceeds >= 10) protCountedTrades += 1;
            const tInfo = getTournamentBonusMult(s, 'spot', cid, tickNowMs);
            protExchangePnl += realizedPnl;
            protTourneyPnl += realizedPnl > 0 ? realizedPnl * tInfo.mult : realizedPnl;
            const ev = getActiveDailyEvent(undefined, tickNowMs);
            const weekend = getWeekendSprintInfo(tickNowMs);
            const ptsMult = (ev.seasonPtsMult ?? 1) * weekend.seasonPtsMult;
            protSeasonPts += Math.round(realizedPnl * 0.25 * (realizedPnl > 0 ? ptsMult : 1));
            nextHistory.unshift({
              id: `tp_${tickNowMs}_${protSoldCount}`,
              kind: 'spot',
              side: 'sell',
              coinId: cid,
              qty: held,
              price: Number(fillPrice.toFixed(coin.price < 0.01 ? 6 : 4)),
              pnlUsd: realizedPnl,
              day: s.day,
              time: formatShortTime(new Date(tickNowMs)),
            });
            lastProtWin = realizedPnl >= 0;
            const pnlSign = realizedPnl >= 0 ? '+' : '-';
            const pnlFormatted = `${pnlSign}${formatUsd(Math.abs(realizedPnl))}`;
            const feePctStr = `${(feeRate * 100).toFixed(2).replace(/\.00$/, '')}%`;
            const fillLabel = formatOrderPrice(fillPrice);
            const qtyLabel = formatCoinQty(held, cid);
            if (trigReason === 'trailing') {
              lastProtNote =
                s.lang === 'en'
                  ? `🛡️ Trailing Stop: sold ${qtyLabel} ${coin.id} @ ${fillLabel} (${pnlFormatted}, incl. ${feePctStr} fee + slip)`
                  : `🛡️ Трейлинг-стоп: продано ${qtyLabel} ${coin.id} по ${fillLabel} (${pnlFormatted}, ком. ${feePctStr} + проскальз.)`;
            } else if (trigReason === 'tp') {
              lastProtNote =
                s.lang === 'en'
                  ? `🎯 Spot TP: sold ${qtyLabel} ${coin.id} @ ${fillLabel} (${pnlFormatted}, incl. ${feePctStr} fee + slip)`
                  : `🎯 Спот TP: продано ${qtyLabel} ${coin.id} по ${fillLabel} (${pnlFormatted}, ком. ${feePctStr} + проскальз.)`;
            } else {
              lastProtNote =
                s.lang === 'en'
                  ? `🛑 Spot SL: sold ${qtyLabel} ${coin.id} @ ${fillLabel} (${pnlFormatted}, incl. ${feePctStr} fee + slip)`
                  : `🛑 Спот SL: продано ${qtyLabel} ${coin.id} по ${fillLabel} (${pnlFormatted}, ком. ${feePctStr} + проскальз.)`;
            }
            const protCost = held * costBasis;
            lastProtReceipt = {
              id: `rc_prot_${tickNowMs}_${protSoldCount}`,
              kind: 'spot',
              coinId: cid,
              side: 'sell',
              qty: held,
              entryPrice: avgEntry > 0 ? avgEntry : null,
              exitPrice: fillPrice,
              feePct: Number((feeRate * 100).toFixed(3)),
              pnlUsd: realizedPnl,
              roiPct: protCost >= 0.5 ? Math.max(-100, Math.min(9999, (realizedPnl / protCost) * 100)) : null,
              reasonLabel:
                trigReason === 'trailing'
                  ? s.lang === 'en' ? 'Trailing Stop' : 'Трейлинг-стоп'
                  : trigReason === 'tp'
                    ? 'Take Profit'
                    : 'Stop Loss',
              historyEntry: nextHistory[0],
            };
          }
        }

        if (protSoldCount > 0) {
          s = {
            ...s,
            balance: Number((s.balance + protCashDelta).toFixed(2)),
            holdings: nextHoldings,
            avgEntryPrices: nextAvg,
            spotProtections: nextProtections,
            tradeHistory: nextHistory.slice(0, 100),
            dailyPnlHistory:
              protExchangePnl !== 0
                ? appendDailyPnl(s.dailyPnlHistory, protExchangePnl, tickNowMs)
                : s.dailyPnlHistory,
            dailyTournamentPnl: Number((s.dailyTournamentPnl + protTourneyPnl).toFixed(2)),
            seasonBonusPoints: Math.max(0, s.seasonBonusPoints + protSeasonPts),
            dailyStats: { ...s.dailyStats, tradesToday: s.dailyStats.tradesToday + protCountedTrades },
            weeklyStats: {
              tradesWeek: (s.weeklyStats?.tradesWeek ?? 0) + protCountedTrades,
              jobsWeek: s.weeklyStats?.jobsWeek ?? 0,
              p2pWeek: s.weeklyStats?.p2pWeek ?? 0,
              minigamesWeek: s.weeklyStats?.minigamesWeek ?? 0,
            },
            stats: {
              ...s.stats,
              tradesCount: s.stats.tradesCount + protCountedTrades,
              exchangeProfitTotal: Number(((s.stats.exchangeProfitTotal ?? 0) + protExchangePnl).toFixed(2)),
            },
          };
          shouldPersistNow = true;
          playSfx(lastProtWin ? 'win' : 'trade');
          if (lastProtNote) notify(lastProtNote);
          if (lastProtReceipt) onTradeReceiptRef.current?.(lastProtReceipt);
        } else if (protChanged) {
          s = {
            ...s,
            spotProtections: nextProtections,
          };
        }
      }

      // Futures TP / SL / Liquidation check (responds live to 800ms price ticks via shared engine)
      if (s.futuresPos) {
        const coin = nextCoins.find((c) => c.id === s.futuresPos!.coinId) || nextCoins[0];
        const futEntryPrice = s.futuresPos.entryPrice;
        const futMargin = s.futuresPos.margin;
        const settledFut = settleFuturesPositionAtPrice(s, coin.price, tickNowMs);
        if (settledFut.closed && settledFut.summary) {
          const sum = settledFut.summary;
          s = settledFut.state;
          shouldPersistNow = true;
          passiveTimersRef.current.futuresDrainSec = 0;
          passiveSecLeftRef.current.futuresDrainSecLeft = 0;
          onBotPushEventRef.current?.({
            eventType: 'futures_closed',
            coinId: sum.coinId,
            side: sum.side,
            pnlUsd: sum.pnlUsd,
            reason: sum.reasonCode,
            closePrice: sum.closePrice,
            leverage: sum.leverage,
          });
          playSfx(sum.pnlUsd >= 0 ? 'win' : 'loss');
          const futSide = sum.side === 'long' ? 'LONG' : 'SHORT';
          const futPnlStr = `${sum.pnlUsd >= 0 ? '+' : '-'}${formatUsd(Math.abs(sum.pnlUsd))}`;
          const futFeeNote = sum.shieldSaved
            ? ''
            : s.lang === 'en'
              ? ', incl. taker fee'
              : ', с учётом ком. тейкера';
          notify(
            s.lang === 'en'
              ? `${sum.closeReason} · ${futSide} ${sum.coinId} x${sum.leverage} @ ${formatOrderPrice(sum.closePrice)} (${futPnlStr}${futFeeNote})`
              : `${sum.closeReason} · ${futSide} ${sum.coinId} x${sum.leverage} по ${formatOrderPrice(sum.closePrice)} (${futPnlStr}${futFeeNote})`
          );
          const futHistory = s.tradeHistory[0] ?? {
            id: `fut_${tickNowMs}_${sum.coinId}`,
            kind: 'futures' as const,
            side: sum.side,
            coinId: sum.coinId,
            qty: Number(((futMargin * sum.leverage) / Math.max(0.0001, sum.closePrice)).toFixed(4)),
            price: sum.closePrice,
            leverage: sum.leverage,
            pnlUsd: sum.pnlUsd,
            day: s.day,
            time: formatShortTime(),
          };
          onTradeReceiptRef.current?.({
            id: `rc_fut_${tickNowMs}_${sum.coinId}`,
            kind: 'futures',
            coinId: sum.coinId,
            side: sum.side,
            qty: futHistory.qty,
            entryPrice: futEntryPrice,
            exitPrice: sum.closePrice,
            leverage: sum.leverage,
            feePct: sum.shieldSaved ? null : 0.06,
            pnlUsd: sum.pnlUsd,
            roiPct: futMargin >= 0.5 ? Math.max(-100, Math.min(9999, (sum.pnlUsd / futMargin) * 100)) : null,
            reasonLabel: sum.closeReason,
            historyEntry: futHistory,
          });
        }
      }

      // Auto-settle expired Turbo Option on live coin price
      if (s.activeOption && tickNowMs >= s.activeOption.expiresAtMs) {
        const settledOpt = applyCommand(
          s,
          { type: 'settleOption', nowMs: tickNowMs },
          { coins: nextCoins }
        );
        if (settledOpt.ok) {
          s = settledOpt.state;
          shouldPersistNow = true;
          if (settledOpt.sfx) playSfx(settledOpt.sfx);
          if (settledOpt.msg) notify(s.lang === 'en' ? settledOpt.msg.en : settledOpt.msg.ru);
          const optPnl = settledOpt.state.optionHistory[0]?.pnlUsd ?? 0;
          if (optPnl > 0) {
            telegram.haptic('success');
            spawnFloater(`+${formatUsd(optPnl)}`, 'emerald');
          } else if (optPnl < 0) {
            telegram.haptic('error');
          }
        }
      }

      const nw = getNetWorth(s, nextCoins);
      // Track live best ROI for active 15-min Trading Challenge
      if (s.tradingChallenge && !s.tradingChallenge.claimed) {
        const win = getTradingChallengeWindow(tickNowMs);
        if (s.tradingChallenge.slotId === win.slotId) {
          const baseNw = Math.max(50, Number(s.tradingChallenge.startNetWorth) || 100);
          const liveRoi = Number((((nw - baseNw) / baseNw) * 100).toFixed(2));
          if (liveRoi > (Number(s.tradingChallenge.bestRoiPct) || 0)) {
            s = {
              ...s,
              tradingChallenge: {
                ...s.tradingChallenge,
                bestRoiPct: liveRoi,
              },
            };
          }
        }
      }
      const peakUpdated = nw > s.peakNetWorth;
      const effectiveRngCursor = Math.max(rngCursor, localRngCursorRef.current);
      localRngCursorRef.current = effectiveRngCursor;
      const visibleStateChanged =
        visibleChange ||
        peakUpdated ||
        shouldPersistNow ||
        s.spotProtections !== prevS.spotProtections ||
        s.tradingChallenge !== prevS.tradingChallenge;
      s = peakUpdated
        ? { ...s, rngCounter: effectiveRngCursor, peakNetWorth: nw }
        : { ...s, rngCounter: effectiveRngCursor };

      if (shouldPersistNow) {
        const pName =
          telegram.getUserInfo()?.displayName || 'CryptoHobo';
        const prevSeasonNum = s.activeSeasonNumber;
        s = evaluateAchievements(s, nextCoins, pName, tickNowMs, seasonRanksRef?.current);
        if (s.activeSeasonNumber > prevSeasonNum) {
          notify(I18N[s.lang].seasonRolloverMsg);
        }
      }

      if (shouldPersistNow) {
        s = persist(s, nextCoins, true);
      }
      stateRef.current = s;
      syncClockMs(tickNowMs, s.newsSecLeft, s.daySecLeft, passiveSecLeftRef.current);
      if (visibleStateChanged) {
        setState(s);
      }
    },
    [coinsRef, notify, persist, playSfx, setCoins, setState, spawnFloater, stateRef]
  );

  /** Ingests a full or delta authoritative market payload from the server. */
  const ingestServerMarketPayload = useCallback(
    (payload: AuthoritativeMarketResponse) => {
      const nowMs = Date.now();
      const sm = serverMarketRef.current;
      sm.connected = true;
      sm.lastContactMs = nowMs;

      if (payload.mode === 'full') {
        sm.queue = [];
        sm.lastTickSeq = payload.tickSeq;
        const coinMap = new Map(payload.coins.map((c) => [c.id, c]));
        const hydratedCoins = coinsRef.current.map((existing) => {
          const remote = coinMap.get(existing.id);
          if (!remote) return existing;
          return {
            ...existing,
            price: remote.price,
            prevPrice: remote.prevPrice,
            history: remote.history.slice(-PRICE_HISTORY_LIMIT),
          };
        });
        if (payload.stats) {
          setMarketStats(payload.stats);
        }

        // Background tab-sleep catch-up for active Grid Bots across missed intermediate history ticks
        const curState = stateRef.current;
        const activeBots = Array.isArray(curState.gridBots) ? curState.gridBots : [];
        if (activeBots.length > 0 && !curState.gameOverReason) {
          let catchUpState = curState;
          let catchUpChanged = false;
          const serverNowMs = Number.isFinite(payload.serverTimeMs) ? payload.serverTimeMs : nowMs;
          const tickMs = Math.max(100, payload.tickMs || PRICE_TICK_MS);
          const minWatermarkMs = activeBots.reduce(
            (minMs, b) => Math.min(minMs, Math.max(b.startedAtMs, b.lastEvalAtMs ?? 0)),
            serverNowMs
          );
          const missedTicks = Math.min(
            PRICE_HISTORY_LIMIT - 1,
            Math.max(0, Math.floor((serverNowMs - minWatermarkMs) / tickMs))
          );

          if (missedTicks >= 2) {
            for (let stepBack = missedTicks - 1; stepBack >= 1; stepBack--) {
              const stepTimeMs = serverNowMs - stepBack * tickMs;
              if (stepTimeMs <= minWatermarkMs) continue;
              const liveBots = catchUpState.gridBots;
              if (!Array.isArray(liveBots) || liveBots.length === 0) break;
              const stepCoins = hydratedCoins.map((c) => {
                const idx = c.history.length - 1 - stepBack;
                const histPrice = idx >= 0 && idx < c.history.length ? c.history[idx] : c.price;
                return histPrice > 0 ? { ...c, price: histPrice } : c;
              });
              // Only step bots whose watermark is strictly older than this historical tick
              const eligibleIds = new Set(
                liveBots
                  .filter((b) => stepTimeMs > Math.max(b.startedAtMs, b.lastEvalAtMs ?? 0))
                  .map((b) => b.id)
              );
              if (eligibleIds.size === 0) continue;
              const filteredState = {
                ...catchUpState,
                gridBots: liveBots.filter((b) => eligibleIds.has(b.id)),
              };
              const stepRes = stepGridBots(filteredState, stepCoins, stepTimeMs);
              if (stepRes.changed) {
                catchUpChanged = true;
                const untouched = liveBots.filter((b) => !eligibleIds.has(b.id));
                catchUpState = {
                  ...stepRes.state,
                  gridBots: [...(stepRes.state.gridBots ?? []), ...untouched],
                };
              }
            }
            if (catchUpChanged) {
              stateRef.current = catchUpState;
              setState(catchUpState);
            }
          }
        }

        applyMarketTick(hydratedCoins, payload.tickSeq, nowMs, stateRef.current.rngCounter, payload.news);
        return;
      }

      // Delta mode: expand missing ticks into ordered frames so 1.6s polls animate smoothly every 800ms
      if (payload.tickSeq <= sm.lastTickSeq) {
        return;
      }
      const count = payload.tickSeq - payload.fromTick;
      if (count <= 0 || count > 60) return;

      for (let i = 0; i < count; i++) {
        const frameTick = payload.fromTick + 1 + i;
        if (frameTick <= sm.lastTickSeq) continue;
        const prices: Partial<Record<CoinId, number>> = {};
        for (const c of coinsRef.current) {
          const arr = payload.deltas[c.id];
          if (arr && typeof arr[i] === 'number' && Number.isFinite(arr[i]) && arr[i] > 0) {
            prices[c.id] = arr[i];
          }
        }
        sm.queue.push({
          tickSeq: frameTick,
          prices,
          news: i === count - 1 ? payload.news : undefined,
        });
      }
      sm.lastTickSeq = payload.tickSeq;
      // Keep queue bounded if tab was backgrounded
      if (sm.queue.length > 16) {
        sm.queue = sm.queue.slice(-16);
      }

      // If only 1 tick arrived (e.g. live 800ms SSE push), apply immediately for zero latency
      if (sm.queue.length === 1 && !pausedRef.current) {
        const frame = sm.queue.shift()!;
        const nextCoins = coinsRef.current.map((c) => {
          const nextP = frame.prices[c.id];
          if (typeof nextP !== 'number') return c;
          return {
            ...c,
            prevPrice: c.price,
            price: nextP,
            history: appendBoundedPrice(c.history, nextP),
          };
        });
        applyMarketTick(nextCoins, frame.tickSeq, nowMs, stateRef.current.rngCounter, frame.news);
      }
    },
    [applyMarketTick, coinsRef, stateRef]
  );

  // Live Authoritative Server Market Feed (SSE on RU Bun VPS with automatic delta-poll fallback on EU Supabase)
  useEffect(() => {
    let disposed = false;
    let es: EventSource | null = null;
    let pollTimer: number | null = null;
    let sseReconnectTimer: number | null = null;
    let sseActive = false;
    let sseAttempted = false;
    let pollInFlight = false;
    let consecutiveMisses = 0;

    const stopPolling = () => {
      if (pollTimer !== null) {
        window.clearTimeout(pollTimer);
        pollTimer = null;
      }
    };

    const scheduleNextPoll = () => {
      if (disposed || sseActive || isOfflinePreviewDetected()) return;
      stopPolling();
      // 1.6s when server is healthy; back off to 15s when offline / preview without backend
      const delayMs = consecutiveMisses >= 3 ? 15_000 : PRICE_TICK_MS * 2;
      pollTimer = window.setTimeout(() => {
        pollTimer = null;
        if (!disposed && !sseActive && !isOfflinePreviewDetected()) {
          void doPoll();
        }
      }, delayMs);
    };

    const connectSse = () => {
      if (disposed || sseActive || isOfflinePreviewDetected()) return;
      const streamUrl = getMarketStreamUrl();
      if (!streamUrl || typeof EventSource === 'undefined') {
        scheduleNextPoll();
        return;
      }
      sseAttempted = true;
      try {
        es = new EventSource(streamUrl);
        es.addEventListener('market', (ev) => {
          if (disposed) return;
          try {
            const parsed = JSON.parse((ev as MessageEvent).data) as AuthoritativeMarketResponse;
            if (parsed && parsed.ok) {
              sseActive = true;
              stopPolling();
              ingestServerMarketPayload(parsed);
            }
          } catch {
            // ignore malformed frame
          }
        });
        es.onerror = () => {
          sseActive = false;
          if (es) {
            es.close();
            es = null;
          }
          if (isOfflinePreviewDetected()) {
            stopPolling();
            return;
          }
          scheduleNextPoll();
          if (!disposed && sseReconnectTimer === null) {
            sseReconnectTimer = window.setTimeout(() => {
              sseReconnectTimer = null;
              if (!disposed && !isOfflinePreviewDetected()) connectSse();
            }, 30_000);
          }
        };
      } catch {
        scheduleNextPoll();
      }
    };

    const doPoll = async () => {
      if (disposed || isOfflinePreviewDetected()) {
        stopPolling();
        return;
      }
      if (pausedRef.current || pollInFlight) {
        scheduleNextPoll();
        return;
      }
      pollInFlight = true;
      try {
        const sm = serverMarketRef.current;
        const since = sm.connected && sm.lastTickSeq > 0 ? sm.lastTickSeq : null;
        const snap = await fetchAuthoritativeMarket(since);
        if (!disposed && snap) {
          consecutiveMisses = 0;
          ingestServerMarketPayload(snap);
          // Connect SSE only after confirming a live backend actually answered.
          if (!sseAttempted && !sseActive) {
            connectSse();
          }
        } else {
          consecutiveMisses = Math.min(10, consecutiveMisses + 1);
        }
      } finally {
        pollInFlight = false;
        if (!isOfflinePreviewDetected()) {
          scheduleNextPoll();
        }
      }
    };

    // Always probe once via HTTP before opening EventSource so offline previews never spam SSE errors.
    void doPoll();

    return () => {
      disposed = true;
      stopPolling();
      if (sseReconnectTimer !== null) window.clearTimeout(sseReconnectTimer);
      if (es) es.close();
    };
  }, [ingestServerMarketPayload]);

  // Market Price Tick (every 800ms):
  // - Online: plays queued authoritative server ticks smoothly (0 divergence across all players).
  // - Offline fallback: runs the exact same realistic market physics locally so offline mode never freezes.
  useEffect(() => {
    const id = window.setInterval(() => {
      if (pausedRef.current) return;
      const tickNowMs = Date.now();
      const prevS = stateRef.current;
      if (prevS.gameOverReason) return;

      const sm = serverMarketRef.current;
      if (sm.queue.length > 0) {
        const frame = sm.queue.shift()!;
        const nextCoins = coinsRef.current.map((c) => {
          const nextP = frame.prices[c.id];
          if (typeof nextP !== 'number') return c;
          return {
            ...c,
            prevPrice: c.price,
            price: nextP,
            history: appendBoundedPrice(c.history, nextP),
          };
        });
        applyMarketTick(nextCoins, frame.tickSeq, tickNowMs, prevS.rngCounter, frame.news);
        return;
      }

      // If connected to server recently (< 30s), stay synced to server feed without local drift
      if (sm.connected && tickNowMs - sm.lastContactMs < 30_000) {
        return;
      }

      // Pure offline fallback using the same realistic market physics
      sm.connected = false;
      const nextTickSeq = simSubTickRef.current + 1;
      if (localRngSeedRef.current !== prevS.rngSeed) {
        localRngSeedRef.current = prevS.rngSeed;
        localRngCursorRef.current = prevS.rngCounter;
      }
      const baseCursor = Math.max(prevS.rngCounter, localRngCursorRef.current);
      const tickRng = createCounterRng(prevS.rngSeed, baseCursor);
      const newsChanged = pendingNewsShockRef.current;
      pendingNewsShockRef.current = false;
      if (newsChanged) {
        localNewsAgeRef.current = 0;
        localNewsTrapRef.current = tickRng.next() < 0.25;
      } else {
        localNewsAgeRef.current = Math.min(60, localNewsAgeRef.current + 1);
      }

      const activeNews = NEWS_ITEMS[prevS.newsIndex % NEWS_ITEMS.length];
      const whale = getWhaleWaveState(tickNowMs);
      let activeWhaleDirection: 'pump' | 'dump' = whale.direction;
      let activeWhalePhaseAge = 0;
      let activeWhaleStopHunt = false;

      if (whale.isActive) {
        const prevPulse = whalePulseRef.current;
        if (
          !prevPulse ||
          prevPulse.hourIndex !== whale.hourIndex ||
          prevPulse.coinId !== whale.coinId ||
          prevPulse.phaseAge >= prevPulse.phaseDur
        ) {
          const liveTarget = coinsRef.current.find((c) => c.id === whale.coinId);
          const rolledDir = rollWhaleDirection(
            whale.coinId,
            liveTarget ? liveTarget.price : 0,
            tickRng.next()
          );
          const phaseDur = 4 + Math.floor(tickRng.next() * 8);
          const stopHunt = tickRng.next() < 0.3;
          whalePulseRef.current = {
            hourIndex: whale.hourIndex,
            coinId: whale.coinId,
            direction: rolledDir,
            phaseAge: 0,
            phaseDur,
            stopHunt,
          };
          activeWhaleDirection = rolledDir;
          activeWhalePhaseAge = 0;
          activeWhaleStopHunt = stopHunt;
        } else {
          prevPulse.phaseAge += 1;
          activeWhaleDirection = prevPulse.direction;
          activeWhalePhaseAge = prevPulse.phaseAge;
          activeWhaleStopHunt = prevPulse.stopHunt;
        }
      } else if (whalePulseRef.current) {
        whalePulseRef.current = null;
      }

      const nextCoins = stepPrices(
        coinsRef.current,
        {
          walk: true,
          newsEffects: activeNews?.effects,
          newsChanged,
          newsAgeTicks: localNewsAgeRef.current,
          newsSellTheNews: localNewsTrapRef.current,
          whale: {
            isActive: whale.isActive,
            coinId: whale.coinId,
            direction: activeWhaleDirection,
            phaseAge: activeWhalePhaseAge,
            stopHunt: activeWhaleStopHunt,
          },
          microState: localMicroStateRef.current,
        },
        tickRng
      );
      const nextCursor = tickRng.cursor();
      localRngCursorRef.current = nextCursor;
      applyMarketTick(nextCoins, nextTickSeq, tickNowMs, nextCursor);
    }, PRICE_TICK_MS);

    return () => window.clearInterval(id);
  }, [applyMarketTick, coinsRef, stateRef]);

  // Exact 1s Game Clock Tick:
  // News timer, passive focus/stress/futures drain, offline catchup, side job payout,
  // zero-energy futures warning, sleep, P2P matching, street events, launchpad/copy,
  // day cycle, achievements & periodic persist.
  useEffect(() => {
    const id = window.setInterval(() => {
      const tickNowMs = Date.now();
      if (pausedRef.current) {
        lastTickMsRef.current = tickNowMs;
        return;
      }
      syncClockMs(tickNowMs);
      setNowMs?.(tickNowMs);
      const prevS = stateRef.current;
      if (prevS.gameOverReason) return;

      const nextCoins = coinsRef.current;
      if (localRngSeedRef.current !== prevS.rngSeed) {
        localRngSeedRef.current = prevS.rngSeed;
        localRngCursorRef.current = prevS.rngCounter;
      }
      const baseClockCursor = Math.max(prevS.rngCounter, localRngCursorRef.current);
      const tickRng = createCounterRng(prevS.rngSeed, baseClockCursor);
      let nextNewsSec = prevS.newsSecLeft - 1;
      let nextNewsIdx = prevS.newsIndex;
      let nextNewsHistory = prevS.newsHistory;

      const serverNewsActive =
        serverMarketRef.current.connected && tickNowMs - serverMarketRef.current.lastContactMs < 30_000;
      if (!serverNewsActive) {
        if (nextNewsSec <= 0) {
          pendingNewsShockRef.current = true;
          const prevItem = NEWS_ITEMS[prevS.newsIndex % NEWS_ITEMS.length] || NEWS_ITEMS[0];
          nextNewsIdx = (prevS.newsIndex + 1) % NEWS_ITEMS.length;
          nextNewsHistory = [
            {
              day: prevS.day,
              text: prevS.lang === 'en' ? prevItem.en : prevItem.ru,
            },
            ...prevS.newsHistory,
          ].slice(0, 10);
          nextNewsSec = NEWS_INTERVAL_SEC;
        }
      } else {
        // Countdown smoothly between server market frames without rotating prematurely
        nextNewsSec = Math.max(1, prevS.newsSecLeft - 1);
      }

      let s: GameState = {
        ...prevS,
        newsSecLeft: nextNewsSec,
        newsIndex: nextNewsIdx,
        newsHistory: nextNewsHistory,
      };

      let shouldPersistNow = false;
      const curMaxFocus = getMaxFocus(s, tickNowMs);
      const curMaxStress = getMaxStress(s, tickNowMs);

      // Catch up passive energy & stress relief if the tab/app was backgrounded or asleep
      const wallDeltaSec = Math.max(1, Math.floor((tickNowMs - lastTickMsRef.current) / 1000));
      lastTickMsRef.current = tickNowMs;
      const passiveRates = getPassiveRecoveryConfig(s, tickNowMs);
      if (wallDeltaSec > 1) {
        const offlineCatchup = applyOfflinePassiveRecovery(
          s.focus,
          s.stress,
          wallDeltaSec - 1,
          passiveTimersRef.current,
          curMaxFocus,
          curMaxStress,
          passiveRates
        );
        passiveTimersRef.current = offlineCatchup.timers;
        if (offlineCatchup.focusGained > 0 || offlineCatchup.stressRelieved > 0) {
          shouldPersistNow = true;
        }
        s = {
          ...s,
          focus: offlineCatchup.focus,
          stress: offlineCatchup.stress,
        };
      }

      // Passive Focus, Stress relief & Leverage-scaled Open Futures drain
      const passiveStep = stepPassiveFocusStress(
        s.focus,
        s.stress,
        Boolean(s.futuresPos),
        passiveTimersRef.current,
        curMaxFocus,
        curMaxStress,
        passiveRates,
        s.futuresPos?.leverage
      );
      passiveTimersRef.current = passiveStep.timers;
      passiveSecLeftRef.current = {
        focusRegenSecLeft: passiveStep.focusRegenSecLeft,
        stressReliefSecLeft: passiveStep.stressReliefSecLeft,
        futuresDrainSecLeft: passiveStep.futuresDrainSecLeft,
      };
      if (passiveStep.changed) {
        shouldPersistNow = true;
      }

      s = {
        ...s,
        focus: passiveStep.focus,
        stress: passiveStep.stress,
        lastPassiveAtMs: tickNowMs,
      };

      // Active Side Job completion check
      if (s.activeSideJob && tickNowMs >= s.activeSideJob.endsAtMs) {
        const doneJob = s.activeSideJob;
        const nextChallengeAfterJob =
          s.tradingChallenge && !s.tradingChallenge.claimed && doneJob.payout > 0
            ? {
                ...s.tradingChallenge,
                excludedCashDelta: Number(
                  ((Number(s.tradingChallenge.excludedCashDelta) || 0) + doneJob.payout).toFixed(2)
                ),
              }
            : s.tradingChallenge;
        s = {
          ...s,
          balance: Number((s.balance + doneJob.payout).toFixed(2)),
          stress: Math.max(0, Math.round(s.stress - doneJob.stressGain)),
          activeSideJob: null,
          tradingChallenge: nextChallengeAfterJob,
          dailyStats: { ...s.dailyStats, jobsToday: s.dailyStats.jobsToday + 1 },
          weeklyStats: {
            tradesWeek: s.weeklyStats?.tradesWeek ?? 0,
            jobsWeek: (s.weeklyStats?.jobsWeek ?? 0) + 1,
            p2pWeek: s.weeklyStats?.p2pWeek ?? 0,
            minigamesWeek: s.weeklyStats?.minigamesWeek ?? 0,
          },
        };
        shouldPersistNow = true;
        playSfx('cash');
        telegram.haptic('success');
        spawnFloater(`+${formatUsd(doneJob.payout, 0)}`, 'emerald');
        notify(
          s.lang === 'en'
            ? `${I18N.en.jobDone}: +$${doneJob.payout}`
            : `${I18N.ru.jobDone}: +$${doneJob.payout}`
        );
        onBotPushEventRef.current?.({
          eventType: 'side_job_done',
          pnlUsd: doneJob.payout,
        });
      }

      // Open futures zero-energy 10s warning & automatic market close
      if (s.futuresPos && s.focus <= 0) {
        if (energyWarningSecLeftRef.current <= 0) {
          energyWarningSecLeftRef.current = BALANCE.passive.futuresZeroWarningSec;
          playSfx('error');
          telegram.haptic('error');
        } else {
          const nextWarn = energyWarningSecLeftRef.current - 1;
          if (nextWarn <= 0) {
            const forcedClose = applyCommand(
              s,
              { type: 'closeFutures', nowMs: tickNowMs },
              { coins: nextCoins }
            );
            if (forcedClose.ok) {
              s = forcedClose.state;
              shouldPersistNow = true;
              passiveTimersRef.current.futuresDrainSec = 0;
              passiveSecLeftRef.current.futuresDrainSecLeft = 0;
              if (forcedClose.sfx) playSfx(forcedClose.sfx);
              notify(
                s.lang === 'en'
                  ? '⚡ Out of energy — futures closed at current price'
                  : '⚡ Энергия на нуле — фьючерс закрыт по текущему курсу'
              );
            }
            energyWarningSecLeftRef.current = 0;
          } else {
            energyWarningSecLeftRef.current = nextWarn;
          }
        }
      } else {
        energyWarningSecLeftRef.current = 0;
      }
      setEnergyWarningSecLeft(energyWarningSecLeftRef.current);

      // Sleep countdown
      if (s.sleepSecLeft > 0) {
        const nextSleep = s.sleepSecLeft - 1;
        if (nextSleep <= 0) {
          const sb = getShopBonuses(s);
          const m = getStatusModifiers(s);
          const ev = getActiveDailyEvent(undefined, tickNowMs);
          const weekend = getWeekendSprintInfo(tickNowMs);
          const focusGain = Math.max(
            10,
            Math.round((45 + sb.sleepFocusBonus + (ev.sleepFocusBonus ?? 0) + weekend.sleepBonusFocus) * m.recoveryMult)
          );
          const stressRelief = Math.max(
            5,
            Math.round((25 + sb.sleepStressRelief + (ev.sleepStressRelief ?? 0)) * m.recoveryMult)
          );
          s = {
            ...s,
            sleepSecLeft: 0,
            focus: Math.min(curMaxFocus, Math.round(s.focus + focusGain)),
            stress: Math.min(curMaxStress, Math.round(s.stress + stressRelief)),
          };
          shouldPersistNow = true;
          playSfx('reward');
          notify(
            s.lang === 'en'
              ? `Awake! ⚡ +${focusGain} | 🧠 +${stressRelief}`
              : `Проснулся! ⚡ +${focusGain} | 🧠 +${stressRelief}`
          );
        } else {
          s = { ...s, sleepSecLeft: nextSleep };
        }
      }

      // Auto-match user P2P orders when timer elapsed AND price is near market
      if (s.userP2pOrders.length > 0) {
        const now = Date.now();
        const remainingOrders: typeof s.userP2pOrders = [];
        let balanceDelta = 0;
        const holdingDeltas: Partial<Record<CoinId, number>> = {};
        const nextAvg = { ...s.avgEntryPrices };
        let filledCount = 0;
        const newLogs = [...s.p2pActivityLog];

        const userP2pFee = BALANCE.p2p.userOrderFeeRate + getStatusModifiers(s).p2pEscrowPenalty;
        for (const ord of s.userP2pOrders) {
          const coin = nextCoins.find((c) => c.id === ord.coinId) || nextCoins[0];
          if (now >= ord.fillAtMs && isUserOrderFillable(ord.side, ord.rate, coin.price)) {
            filledCount += 1;
            if (ord.side === 'buy') {
              const netQty = Number((ord.qty * (1 - userP2pFee)).toFixed(6));
              const effectivePrice = netQty > 0 ? (ord.qty * ord.rate) / netQty : ord.rate;
              const prevQty = Number(s.holdings[ord.coinId] || 0) + (holdingDeltas[ord.coinId] || 0);
              nextAvg[ord.coinId] = getUpdatedAvgEntry(prevQty, nextAvg[ord.coinId], netQty, effectivePrice);
              holdingDeltas[ord.coinId] = (holdingDeltas[ord.coinId] || 0) + netQty;
              newLogs.unshift({
                day: s.day,
                text: `✅ P2P: +${formatCoinQty(netQty, coin.id)} ${coin.name} (${ord.method})`,
              });
            } else {
              const payout = Number((ord.qty * ord.rate * (1 - userP2pFee)).toFixed(2));
              balanceDelta += payout;
              newLogs.unshift({
                day: s.day,
                text: `✅ P2P: ${formatCoinQty(ord.qty, coin.id)} ${coin.name} → +${formatUsd(payout)}`,
              });
            }
          } else {
            remainingOrders.push(ord);
          }
        }

        if (filledCount > 0) {
          const nextHoldings = { ...s.holdings };
          (Object.keys(holdingDeltas) as CoinId[]).forEach((cid) => {
            nextHoldings[cid] = Number((nextHoldings[cid] + (holdingDeltas[cid] || 0)).toFixed(6));
          });
          (Object.keys(nextAvg) as CoinId[]).forEach((cid) => {
            const held = Number(nextHoldings[cid] || 0);
            const hasSellLimit = s.spotLimitOrders.some((o) => o.side === 'sell' && o.coinId === cid);
            const hasSellP2p = remainingOrders.some((o) => o.side === 'sell' && o.coinId === cid);
            if (held <= 0 && !hasSellLimit && !hasSellP2p) delete nextAvg[cid];
          });
          s = {
            ...s,
            balance: Number((s.balance + balanceDelta).toFixed(2)),
            holdings: nextHoldings,
            avgEntryPrices: nextAvg,
            userP2pOrders: remainingOrders,
            p2pActivityLog: newLogs.slice(0, 20),
            dailyStats: { ...s.dailyStats, p2pDealsToday: s.dailyStats.p2pDealsToday + filledCount },
            weeklyStats: {
              tradesWeek: s.weeklyStats?.tradesWeek ?? 0,
              jobsWeek: s.weeklyStats?.jobsWeek ?? 0,
              p2pWeek: (s.weeklyStats?.p2pWeek ?? 0) + filledCount,
              minigamesWeek: s.weeklyStats?.minigamesWeek ?? 0,
            },
            stats: { ...s.stats, p2pDealsCount: s.stats.p2pDealsCount + filledCount },
          };
          shouldPersistNow = true;
          playSfx('trade');
          notify(s.lang === 'en' ? 'P2P order matched!' : 'P2P-ордер исполнен по рынку!');
        }
      }

      // Clear any legacy street event carried over from older saves
      if (s.activeStreetEvent) {
        s = { ...s, activeStreetEvent: null };
      }

      // Auto-settle expired Launchpad Listing deterministically
      if (s.activeListing) {
        const curListing = getListingRoundState(tickNowMs);
        const listingFinished =
          curListing.roundId > s.activeListing.roundId ||
          (curListing.roundId === s.activeListing.roundId && curListing.phase === 'cooldown');
        if (listingFinished) {
          const settled = applyCommand(
            s,
            { type: 'settleExpiredListing', nowMs: tickNowMs },
            { coins: nextCoins }
          );
          if (settled.ok) {
            s = settled.state;
            shouldPersistNow = true;
            if (settled.sfx) playSfx(settled.sfx);
            if (settled.msg) notify(s.lang === 'en' ? settled.msg.en : settled.msg.ru);
          }
        }
      }

      // Advance Day
      const nextDaySec = s.daySecLeft - 1;
      if (nextDaySec <= 0) {
        const sb = getShopBonuses(s);
        let nextDebt = s.debt > 0 ? Number((s.debt * 1.05).toFixed(2)) : 0;
        let nextBalance = s.balance;
        let nextRent = s.rentDaysLeft - 1;

        if (nextRent <= 0) {
          nextRent = 7;
          const rentCost = getWeeklyUpkeep(s);
          if (nextBalance >= rentCost) {
            nextBalance = Number((nextBalance - rentCost).toFixed(2));
            notify(
              s.lang === 'en'
                ? `Weekly upkeep paid: -$${rentCost}`
                : `Списаны недельные расходы: -$${rentCost}`
            );
          } else {
            nextDebt = Number((nextDebt + rentCost).toFixed(2));
            notify(
              s.lang === 'en'
                ? `Upkeep added to debt: +$${rentCost}`
                : `Расходы ушли в долг: +$${rentCost}`
            );
          }
        }

        s = {
          ...s,
          day: s.day + 1,
          daySecLeft: DAY_SECONDS,
          sleptToday: false,
          sleepSecLeft: 0,
          rentDaysLeft: nextRent,
          balance: nextBalance,
          debt: nextDebt,
          focus: Math.min(curMaxFocus, Math.round(s.focus + 15 + sb.dayFocusBonus)),
          stress: Math.min(curMaxStress, Math.round(s.stress + 5 + sb.dayStressRelief)),
          // Keep real-calendar-day quest stats intact across 5-minute in-game day rollovers; only reset in-game P2P order limits
          dailyStats: { ...s.dailyStats, p2pUserOrdersToday: 0 },
          p2pSellerUsedToday: {},
        };
        shouldPersistNow = true;
        playSfx('reward');
      } else {
        s = { ...s, daySecLeft: nextDaySec };
      }

      // Reset Daily Quests only when the REAL calendar date rolls over (00:00 local time)
      const realTodayKey = getTodayDateKey(new Date(tickNowMs));
      if (s.dailyQuestDate !== realTodayKey) {
        s = {
          ...s,
          dailyQuestDate: realTodayKey,
          dailyStats: {
            ...s.dailyStats,
            tradesToday: 0,
            jobsToday: 0,
            p2pDealsToday: 0,
            minigamesToday: 0,
          },
          claimedDailyTaskIds: [],
        };
        shouldPersistNow = true;
      }

      // Reset Weekly Contracts on Monday 00:00 local time
      const realWeekKey = getIsoWeekKey(new Date(tickNowMs));
      if (s.weeklyQuestKey !== realWeekKey) {
        s = {
          ...s,
          weeklyQuestKey: realWeekKey,
          weeklyStats: { tradesWeek: 0, jobsWeek: 0, p2pWeek: 0, minigamesWeek: 0 },
          claimedWeeklyTaskIds: [],
        };
        shouldPersistNow = true;
      }

      // Notify once per weekend when Weekend Sprint is active
      if (getWeekendSprintInfo(tickNowMs).active && lastWeekendNotifiedWeekRef.current !== realWeekKey) {
        lastWeekendNotifiedWeekRef.current = realWeekKey;
        try {
          const storageKey = 'ch_weekend_push_week';
          if (localStorage.getItem(storageKey) !== realWeekKey) {
            localStorage.setItem(storageKey, realWeekKey);
            onBotPushEventRef.current?.({ eventType: 'weekend_sprint' });
          }
        } catch {
          // ignore storage errors
        }
      }

      const nextClockCursor = Math.max(tickRng.cursor(), localRngCursorRef.current);
      localRngCursorRef.current = nextClockCursor;
      s = { ...s, rngCounter: nextClockCursor };

      // Track peak net worth & bankruptcy trigger
      const nw = getNetWorth(s, nextCoins);
      if (nw > s.peakNetWorth) s = { ...s, peakNetWorth: nw };
      if (s.debt >= BANKRUPTCY_DEBT_LIMIT) {
        s = { ...s, gameOverReason: 'bankruptcy' };
        playSfx('loss');
      }

      const pName =
        telegram.getUserInfo()?.displayName || 'CryptoHobo';
      const prevSeasonNum = s.activeSeasonNumber;
      s = evaluateAchievements(s, nextCoins, pName, tickNowMs, seasonRanksRef?.current);
      if (s.activeSeasonNumber > prevSeasonNum) {
        notify(I18N[s.lang].seasonRolloverMsg);
      }

      const clockVisibleChange =
        shouldPersistNow ||
        s.newsIndex !== prevS.newsIndex ||
        s.day !== prevS.day ||
        s.balance !== prevS.balance ||
        s.debt !== prevS.debt ||
        s.focus !== prevS.focus ||
        s.stress !== prevS.stress ||
        s.sleepSecLeft !== prevS.sleepSecLeft ||
        s.activeSideJob !== prevS.activeSideJob ||
        s.activeListing !== prevS.activeListing ||
        s.userP2pOrders !== prevS.userP2pOrders ||
        s.dailyQuestDate !== prevS.dailyQuestDate ||
        s.weeklyQuestKey !== prevS.weeklyQuestKey ||
        s.peakNetWorth !== prevS.peakNetWorth ||
        s.gameOverReason !== prevS.gameOverReason ||
        s.activeSeasonNumber !== prevS.activeSeasonNumber ||
        s.seasonMedals !== prevS.seasonMedals ||
        s.unlockedAvatars !== prevS.unlockedAvatars ||
        s.unlockedCosmetics !== prevS.unlockedCosmetics ||
        s.seasonBonusPoints !== prevS.seasonBonusPoints;

      if (shouldPersistNow || s.daySecLeft % 5 === 0 || s.gameOverReason) {
        s = persist(s, nextCoins, shouldPersistNow || Boolean(s.gameOverReason));
      }
      stateRef.current = s;
      syncClockMs(tickNowMs, s.newsSecLeft, s.daySecLeft, passiveSecLeftRef.current);
      if (clockVisibleChange) {
        setState(s);
      }
    }, 1000);

    return () => window.clearInterval(id);
  }, [notify, persist, playSfx, setNowMs, setState, spawnFloater, stateRef, coinsRef]);

  return {
    priceTickSeq: simSubTickRef.current,
    marketStats,
    focusRegenSecLeft: passiveSecLeftRef.current.focusRegenSecLeft,
    stressReliefSecLeft: passiveSecLeftRef.current.stressReliefSecLeft,
    futuresDrainSecLeft: passiveSecLeftRef.current.futuresDrainSecLeft,
    energyWarningSecLeft,
    resetEnergyWarning,
  };
}
