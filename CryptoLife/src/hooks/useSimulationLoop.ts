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
  rollStreetEvent,
  stepPrices,
  type MarketMicroStateMap,
} from '../core/world';
import type {
  AuthoritativeMarketResponse,
  CoinMarketStats,
  MarketNewsSnapshot,
} from '../core/marketFeed';
import { getListingRoundState } from '../core/listing';
import { computeCopySessionState } from '../core/copytrade';
import { evaluateAchievements } from '../core/achievements';
import {
  BANKRUPTCY_DEBT_LIMIT,
  DAY_SECONDS,
  I18N,
  NEWS_INTERVAL_SEC,
  NEWS_ITEMS,
  STREET_EVENT_DURATION_SEC,
} from '../data/gameData';
import type { Coin, CoinId, GameState } from '../types/game';
import {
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
import { syncClockMs } from '../utils/clockStore';
import type { SoundKind } from '../utils/soundFx';
import { telegram } from '../utils/telegram';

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
  }) => void;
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
  seasonRanksRef,
  paused = false,
}: UseSimulationLoopParams) {
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const onBotPushEventRef = useRef(onBotPushEvent);
  onBotPushEventRef.current = onBotPushEvent;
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

      // Spot Limit Orders matching (responds live to 800ms price ticks)
      if (s.spotLimitOrders.length > 0) {
        const remainingLimits: typeof s.spotLimitOrders = [];
        let limitCashDelta = 0;
        const nextHoldings = { ...s.holdings };
        const nextAvg = { ...s.avgEntryPrices };
        const newTradeLogs = [...s.tradeHistory];
        let limitFilled = 0;
        let countedLimitTrades = 0;
        const feeRate = getSpotFeeRate(s);
        const statusMods = getStatusModifiers(s);

        for (const ord of s.spotLimitOrders) {
          const coin = nextCoins.find((c) => c.id === ord.coinId) || nextCoins[0];
          const triggered =
            ord.side === 'buy' ? coin.price <= ord.targetPrice : coin.price >= ord.targetPrice;
          if (triggered) {
            limitFilled += 1;
            const fillPrice = coin.price;
            // Instant marketable limit orders (< 2.5s old) act as taker fills and incur normal slippage/impact
            const isInstantMarketable = tickNowMs - (Number(ord.createdAtMs) || 0) < 2500;
            if (ord.side === 'buy') {
              const orderUsdEst = ord.lockedUsd > 0 ? ord.lockedUsd : ord.qty * fillPrice;
              const effectiveBuyPrice = isInstantMarketable
                ? getSpotExecutionPrices(
                    fillPrice,
                    statusMods.spotSlipRate + getSpotOrderImpactSlip(s, orderUsdEst),
                    feeRate
                  ).buyPrice
                : fillPrice * (1 + feeRate);
              const maxAffordableQty = effectiveBuyPrice > 0 ? ord.lockedUsd / effectiveBuyPrice : 0;
              const filledQty = Number(Math.min(ord.qty, maxAffordableQty).toFixed(6));
              const actualSpend = Number(Math.min(ord.lockedUsd, filledQty * effectiveBuyPrice).toFixed(2));
              const refund = Math.max(0, Number((ord.lockedUsd - actualSpend).toFixed(2)));
              limitCashDelta += refund;
              if (actualSpend >= 10) countedLimitTrades += 1;
              const prevQty = Number(nextHoldings[ord.coinId] || 0);
              nextAvg[ord.coinId] = getUpdatedAvgEntry(prevQty, nextAvg[ord.coinId], filledQty, effectiveBuyPrice);
              nextHoldings[ord.coinId] = Number((prevQty + filledQty).toFixed(6));
              newTradeLogs.unshift({
                id: `tr_${Date.now()}_${limitFilled}`,
                kind: 'limit',
                side: 'buy',
                coinId: ord.coinId,
                qty: filledQty,
                price: Number(effectiveBuyPrice.toFixed(fillPrice < 0.01 ? 6 : 4)),
                pnlUsd: null,
                day: s.day,
                time: formatShortTime(),
              });
            } else {
              const orderUsdEst = ord.qty * fillPrice;
              const effectiveSellPrice = isInstantMarketable
                ? getSpotExecutionPrices(
                    fillPrice,
                    statusMods.spotSlipRate + getSpotOrderImpactSlip(s, orderUsdEst),
                    feeRate
                  ).sellPrice
                : fillPrice * (1 - feeRate);
              const proceeds = Number((ord.qty * effectiveSellPrice).toFixed(2));
              limitCashDelta += proceeds;
              if (proceeds >= 10) countedLimitTrades += 1;
              const avgCost = nextAvg[ord.coinId] ?? fillPrice;
              const realizedPnl = Number((proceeds - ord.qty * avgCost).toFixed(2));
              newTradeLogs.unshift({
                id: `tr_${Date.now()}_${limitFilled}`,
                kind: 'limit',
                side: 'sell',
                coinId: ord.coinId,
                qty: ord.qty,
                price: Number(effectiveSellPrice.toFixed(fillPrice < 0.01 ? 6 : 4)),
                pnlUsd: realizedPnl,
                day: s.day,
                time: formatShortTime(),
              });
            }
          } else {
            remainingLimits.push(ord);
          }
        }

        if (limitFilled > 0) {
          (Object.keys(nextAvg) as CoinId[]).forEach((cid) => {
            const held = Number(nextHoldings[cid] || 0);
            const lockedSell = remainingLimits.some((o) => o.side === 'sell' && o.coinId === cid);
            if (held <= 0 && !lockedSell) delete nextAvg[cid];
          });
          let extraTourneyPnl = 0;
          let extraSeasonPts = 0;
          const nextUnlocked = [...s.unlockedCosmetics];
          for (let i = 0; i < limitFilled; i++) {
            const entry = newTradeLogs[i];
            if (entry) {
              const tInfo = getTournamentBonusMult(s, 'limit', entry.coinId, tickNowMs);
              if (countedLimitTrades > 0 && tInfo.whaleHit && !nextUnlocked.includes('cos_whale')) {
                nextUnlocked.push('cos_whale');
              }
              if (typeof entry.pnlUsd === 'number') {
                extraTourneyPnl += entry.pnlUsd * tInfo.mult;
                const ev = getActiveDailyEvent(undefined, tickNowMs);
                const weekend = getWeekendSprintInfo(tickNowMs);
                const ptsMult = (ev.seasonPtsMult ?? 1) * weekend.seasonPtsMult;
                extraSeasonPts += Math.round(entry.pnlUsd * 0.25 * (entry.pnlUsd > 0 ? ptsMult : 1));
              }
            }
          }
          s = {
            ...s,
            balance: Number((s.balance + limitCashDelta).toFixed(2)),
            holdings: nextHoldings,
            avgEntryPrices: nextAvg,
            spotLimitOrders: remainingLimits,
            tradeHistory: newTradeLogs.slice(0, 30),
            unlockedCosmetics: nextUnlocked,
            dailyTournamentPnl: Number((s.dailyTournamentPnl + extraTourneyPnl).toFixed(2)),
            seasonBonusPoints: Math.max(0, s.seasonBonusPoints + extraSeasonPts),
            dailyStats: { ...s.dailyStats, tradesToday: s.dailyStats.tradesToday + countedLimitTrades },
            weeklyStats: {
              tradesWeek: (s.weeklyStats?.tradesWeek ?? 0) + countedLimitTrades,
              jobsWeek: s.weeklyStats?.jobsWeek ?? 0,
              p2pWeek: s.weeklyStats?.p2pWeek ?? 0,
              minigamesWeek: s.weeklyStats?.minigamesWeek ?? 0,
            },
            stats: { ...s.stats, tradesCount: s.stats.tradesCount + countedLimitTrades },
          };
          shouldPersistNow = true;
          playSfx('trade');
          notify(s.lang === 'en' ? 'Limit order filled!' : 'Лимитный ордер исполнен!');
          const firstFilled = newTradeLogs[0];
          if (firstFilled) {
            onBotPushEventRef.current?.({
              eventType: 'limit_filled',
              coinId: firstFilled.coinId,
              side: firstFilled.side,
              pnlUsd: firstFilled.pnlUsd ?? undefined,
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
            if (!hasSellLimit) delete nextAvg[cid];
            delete nextProtections[cid];
            protChanged = true;
            protSoldCount += 1;
            protCashDelta += proceeds;
            if (proceeds >= 10) protCountedTrades += 1;
            const tInfo = getTournamentBonusMult(s, 'spot', cid, tickNowMs);
            protTourneyPnl += realizedPnl * tInfo.mult;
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
              time: formatShortTime(),
            });
            lastProtWin = realizedPnl >= 0;
            const pnlSign = realizedPnl >= 0 ? '+' : '-';
            const pnlFormatted = `${pnlSign}${formatUsd(Math.abs(realizedPnl))}`;
            if (trigReason === 'trailing') {
              lastProtNote =
                s.lang === 'en'
                  ? `🛡️ Trailing Stop sold ${coin.name} (${pnlFormatted})`
                  : `🛡️ Трейлинг-стоп продал ${coin.name} (${pnlFormatted})`;
            } else if (trigReason === 'tp') {
              lastProtNote =
                s.lang === 'en'
                  ? `🎯 Spot TP sold ${coin.name} (${pnlFormatted})`
                  : `🎯 Спот TP продал ${coin.name} (${pnlFormatted})`;
            } else {
              lastProtNote =
                s.lang === 'en'
                  ? `🛑 Spot SL sold ${coin.name} (${pnlFormatted})`
                  : `🛑 Спот SL продал ${coin.name} (${pnlFormatted})`;
            }
          }
        }

        if (protSoldCount > 0) {
          s = {
            ...s,
            balance: Number((s.balance + protCashDelta).toFixed(2)),
            holdings: nextHoldings,
            avgEntryPrices: nextAvg,
            spotProtections: nextProtections,
            tradeHistory: nextHistory.slice(0, 30),
            dailyTournamentPnl: Number((s.dailyTournamentPnl + protTourneyPnl).toFixed(2)),
            seasonBonusPoints: Math.max(0, s.seasonBonusPoints + protSeasonPts),
            dailyStats: { ...s.dailyStats, tradesToday: s.dailyStats.tradesToday + protCountedTrades },
            weeklyStats: {
              tradesWeek: (s.weeklyStats?.tradesWeek ?? 0) + protCountedTrades,
              jobsWeek: s.weeklyStats?.jobsWeek ?? 0,
              p2pWeek: s.weeklyStats?.p2pWeek ?? 0,
              minigamesWeek: s.weeklyStats?.minigamesWeek ?? 0,
            },
            stats: { ...s.stats, tradesCount: s.stats.tradesCount + protCountedTrades },
          };
          shouldPersistNow = true;
          playSfx(lastProtWin ? 'win' : 'trade');
          if (lastProtNote) notify(lastProtNote);
        } else if (protChanged) {
          s = {
            ...s,
            spotProtections: nextProtections,
          };
        }
      }

      // Futures TP / SL / Liquidation check (responds live to 800ms price ticks)
      if (s.futuresPos) {
        const pnl = getFuturesPnl(s.futuresPos, nextCoins);
        const rawPricePnl = getFuturesRawPnl(s.futuresPos, nextCoins);
        const roePct = (pnl / s.futuresPos.margin) * 100;
        let closeReason: string | null = null;
        let closeReasonCode: 'tp' | 'sl' | 'liq' | null = null;
        if (roePct <= -95) {
          closeReason = s.lang === 'en' ? 'Position liquidated!' : 'Позиция ликвидирована!';
          closeReasonCode = 'liq';
        } else if (s.futuresPos.tpPct !== null && roePct >= s.futuresPos.tpPct) {
          closeReason = `TP (+${s.futuresPos.tpPct}%)`;
          closeReasonCode = 'tp';
        } else if (s.futuresPos.slPct !== null && roePct <= -s.futuresPos.slPct) {
          closeReason =
            s.futuresPos.slPct <= 0
              ? `SL B/E (+${Math.abs(s.futuresPos.slPct)}%)`
              : `SL (-${s.futuresPos.slPct}%)`;
          closeReasonCode = 'sl';
        }
        if (closeReason) {
          const closedPos = s.futuresPos;
          const coin = nextCoins.find((c) => c.id === closedPos.coinId) || nextCoins[0];
          let returned = Math.max(0, closedPos.margin + pnl);
          let nextBoostVault = s.boostVault;
          let calmDelta = closeReasonCode === 'liq' ? -10 : pnl > 0 ? 2 : pnl < 0 ? -5 : 0;

          if (closeReasonCode === 'liq') {
            const shieldRes = consumeLiquidationShield(s.boostVault, tickNowMs);
            if (shieldRes.used) {
              returned = Math.max(returned, Number((closedPos.margin * 0.5).toFixed(2)));
              calmDelta = -5;
              nextBoostVault = shieldRes.vault;
              closeReason =
                s.lang === 'en'
                  ? `🛡️ Liquidation Shield saved 50% margin (+${formatUsd(returned, 0)})!`
                  : `🛡️ Щит ликвидации спас 50% маржи (+${formatUsd(returned, 0)})!`;
            }
          }

          const effectivePnl = Number((returned - closedPos.margin).toFixed(2));
          const meaningfulMove = Math.abs(rawPricePnl) >= 0.5;
          const tInfo = getTournamentBonusMult(s, 'futures', closedPos.coinId, tickNowMs);
          const nextUnlocked = [...s.unlockedCosmetics];
          if (meaningfulMove && tInfo.whaleHit && !nextUnlocked.includes('cos_whale')) nextUnlocked.push('cos_whale');
          s = {
            ...s,
            balance: Number((s.balance + returned).toFixed(2)),
            futuresPos: null,
            boostVault: nextBoostVault,
            stress: Math.max(0, Math.min(curMaxStress, Math.round(s.stress + calmDelta))),
            unlockedCosmetics: nextUnlocked,
            dailyTournamentPnl: Number((s.dailyTournamentPnl + effectivePnl * tInfo.mult).toFixed(2)),
            seasonBonusPoints: Math.max(0, s.seasonBonusPoints + Math.round(effectivePnl * 0.25)),
            clanXp:
              hasClan(s) && meaningfulMove
                ? s.clanXp + (effectivePnl > 0 ? Math.max(5, Math.min(35, Math.round(effectivePnl * 0.45))) : 3)
                : s.clanXp,
            dailyStats: {
              ...s.dailyStats,
              tradesToday: s.dailyStats.tradesToday + (meaningfulMove ? 1 : 0),
            },
            weeklyStats: {
              tradesWeek: (s.weeklyStats?.tradesWeek ?? 0) + (meaningfulMove ? 1 : 0),
              jobsWeek: s.weeklyStats?.jobsWeek ?? 0,
              p2pWeek: s.weeklyStats?.p2pWeek ?? 0,
              minigamesWeek: s.weeklyStats?.minigamesWeek ?? 0,
            },
            stats: {
              ...s.stats,
              tradesCount: s.stats.tradesCount + (meaningfulMove ? 1 : 0),
            },
            tradeHistory: [
              {
                id: `tf_${Date.now()}`,
                kind: 'futures' as const,
                side: closedPos.side,
                coinId: closedPos.coinId,
                qty: closedPos.margin,
                price: coin.price,
                leverage: closedPos.leverage,
                pnlUsd: effectivePnl,
                day: s.day,
                time: formatShortTime(),
              },
              ...s.tradeHistory,
            ].slice(0, 30),
          };
          shouldPersistNow = true;
          passiveTimersRef.current.futuresDrainSec = 0;
          passiveSecLeftRef.current.futuresDrainSecLeft = 0;
          if (closeReasonCode) {
            onBotPushEventRef.current?.({
              eventType: 'futures_closed',
              coinId: closedPos.coinId,
              side: closedPos.side,
              pnlUsd: effectivePnl,
              reason: closeReasonCode,
            });
          }
          playSfx(effectivePnl >= 0 ? 'win' : 'loss');
          notify(closeReason);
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
    let pollInFlight = false;
    let consecutiveMisses = 0;

    const scheduleNextPoll = () => {
      if (disposed || sseActive) return;
      if (pollTimer !== null) {
        window.clearTimeout(pollTimer);
        pollTimer = null;
      }
      // 1.6s when server is healthy; back off to 15s when offline / preview without backend
      const delayMs = consecutiveMisses >= 3 ? 15_000 : PRICE_TICK_MS * 2;
      pollTimer = window.setTimeout(() => {
        pollTimer = null;
        if (!disposed && !sseActive) {
          void doPoll();
        }
      }, delayMs);
    };

    const doPoll = async () => {
      if (disposed || pausedRef.current || pollInFlight) {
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
        } else {
          consecutiveMisses = Math.min(10, consecutiveMisses + 1);
        }
      } finally {
        pollInFlight = false;
        scheduleNextPoll();
      }
    };

    const stopPolling = () => {
      if (pollTimer !== null) {
        window.clearTimeout(pollTimer);
        pollTimer = null;
      }
    };

    const startPolling = () => {
      if (disposed || pollTimer !== null || pollInFlight) return;
      void doPoll();
    };

    const connectSse = () => {
      if (disposed) return;
      const streamUrl = getMarketStreamUrl();
      if (!streamUrl || typeof EventSource === 'undefined') {
        startPolling();
        return;
      }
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
          startPolling();
          if (!disposed && sseReconnectTimer === null) {
            sseReconnectTimer = window.setTimeout(() => {
              sseReconnectTimer = null;
              if (!disposed) connectSse();
            }, 30_000);
          }
        };
        // Kick off an immediate snapshot fetch so prices sync instantly while SSE handshakes
        void doPoll();
      } catch {
        startPolling();
      }
    };

    connectSse();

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
        s = {
          ...s,
          balance: Number((s.balance + doneJob.payout).toFixed(2)),
          stress: Math.max(0, Math.round(s.stress - doneJob.stressGain)),
          activeSideJob: null,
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
              ? `Awake! ⚡ +${focusGain} · 🧠 +${stressRelief}`
              : `Проснулся! ⚡ +${focusGain} · 🧠 +${stressRelief}`
          );
        } else {
          s = { ...s, sleepSecLeft: nextSleep };
        }
      }

      // Auto-match user P2P orders when timer elapsed AND price is near market
      if (s.userP2pOrders.length > 0) {
        const now = Date.now();
        const remainingOrders = [];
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

      // Urgent Street Events scheduler
      if (s.activeStreetEvent && tickNowMs >= s.activeStreetEvent.expiresAtMs) {
        s = { ...s, activeStreetEvent: null };
      } else if (
        !s.activeStreetEvent &&
        s.tutorialDone &&
        s.sleepSecLeft <= 0 &&
        !s.activeSideJob &&
        !s.gameOverReason
      ) {
        const nextEvSec = s.nextStreetEventInSec - 1;
        if (nextEvSec <= 0) {
          const next = rollStreetEvent(tickRng);
          s = {
            ...s,
            activeStreetEvent: {
              eventId: next.eventId,
              expiresAtMs: tickNowMs + STREET_EVENT_DURATION_SEC * 1000,
            },
            nextStreetEventInSec: next.nextInSec,
          };
          playSfx('price_alert');
          notify(
            s.lang === 'en' ? '⚡ Street event! Tap the badge' : '⚡ Уличное событие! Жми бейдж'
          );
        } else {
          s = { ...s, nextStreetEventInSec: nextEvSec };
        }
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

      // Auto-settle finished Copy Trading session (6 trades done or SL triggered)
      if (s.activeCopy && computeCopySessionState(s.activeCopy, tickNowMs).isFinished) {
        const settledCopy = applyCommand(
          s,
          { type: 'settleFinishedCopyTrade', nowMs: tickNowMs },
          { coins: nextCoins }
        );
        if (settledCopy.ok) {
          s = settledCopy.state;
          shouldPersistNow = true;
          if (settledCopy.sfx) playSfx(settledCopy.sfx);
          if (settledCopy.msg) notify(s.lang === 'en' ? settledCopy.msg.en : settledCopy.msg.ru);
          const copyPnl = settledCopy.state.copyHistory[0]?.pnlUsd ?? 0;
          if (copyPnl > 0) {
            telegram.haptic('success');
            spawnFloater(`+${formatUsd(copyPnl)}`, 'emerald');
          } else if (copyPnl < 0) {
            telegram.haptic('error');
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
        s.activeStreetEvent !== prevS.activeStreetEvent ||
        s.activeListing !== prevS.activeListing ||
        s.activeCopy !== prevS.activeCopy ||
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
