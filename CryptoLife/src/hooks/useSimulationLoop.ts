import type React from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { applyCommand } from '../core/commands';
import {
  applyOfflinePassiveRecovery,
  BALANCE,
  stepPassiveFocusStress,
  type PassiveTimers,
} from '../core/balance';
import { createCounterRng } from '../core/rng';
import { PRICE_TICK_MS, rollStreetEvent, stepPrices } from '../core/world';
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
  getFuturesPnl,
  getMaxFocus,
  getMaxStress,
  getNetWorth,
  getPassiveRecoveryConfig,
  getShopBonuses,
  getSpotFeeRate,
  getStatusModifiers,
  getTournamentBonusMult,
  getUpdatedAvgEntry,
  getWeeklyUpkeep,
  getWhaleWaveState,
  hasClan,
  isUserOrderFillable,
  rollWhaleDirection,
} from '../utils/gameEngine';
import type { SoundKind } from '../utils/soundFx';
import { telegram } from '../utils/telegram';

interface UseSimulationLoopParams {
  stateRef: React.MutableRefObject<GameState>;
  coinsRef: React.MutableRefObject<Coin[]>;
  setState: React.Dispatch<React.SetStateAction<GameState>>;
  setCoins: React.Dispatch<React.SetStateAction<Coin[]>>;
  setNowMs: React.Dispatch<React.SetStateAction<number>>;
  persist: (nextState: GameState, nextCoins: Coin[]) => void;
  notify: (msg: string) => void;
  playSfx: (kind: SoundKind, extra?: { mult?: number }) => void;
  spawnFloater: (text: string, tone: 'emerald' | 'rose' | 'amber' | 'sky') => void;
  paused?: boolean;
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
  paused = false,
}: UseSimulationLoopParams) {
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const simSubTickRef = useRef(0);
  const pendingNewsShockRef = useRef(false);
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
    pulseIndex: number;
    coinId: CoinId;
    direction: 'pump' | 'dump';
  } | null>(null);
  const energyWarningSecLeftRef = useRef(0);
  const [energyWarningSecLeft, setEnergyWarningSecLeft] = useState(0);

  const resetEnergyWarning = useCallback(() => {
    energyWarningSecLeftRef.current = 0;
    setEnergyWarningSecLeft(0);
  }, []);

  // Market Price Tick (every 800ms):
  // Steps coin prices, checks Spot Limit Orders, Futures TP/SL/Liquidation,
  // Turbo Option expiry, and peak net worth with zero impact on the 1s game clock.
  useEffect(() => {
    const id = window.setInterval(() => {
      if (pausedRef.current) return;
      const tickNowMs = Date.now();
      const prevS = stateRef.current;
      if (prevS.gameOverReason) return;

      simSubTickRef.current += 1;

      const tickRng = createCounterRng(prevS.rngSeed, prevS.rngCounter);
      const newsChanged = pendingNewsShockRef.current;
      pendingNewsShockRef.current = false;

      const activeNews = NEWS_ITEMS[prevS.newsIndex % NEWS_ITEMS.length];
      const whale = getWhaleWaveState(tickNowMs);
      let activeWhaleDirection: 'pump' | 'dump' = whale.direction;
      if (whale.isActive) {
        const prevPulse = whalePulseRef.current;
        if (
          !prevPulse ||
          prevPulse.hourIndex !== whale.hourIndex ||
          prevPulse.pulseIndex !== whale.pulseIndex ||
          prevPulse.coinId !== whale.coinId
        ) {
          const liveTarget = coinsRef.current.find((c) => c.id === whale.coinId);
          const rolledDir = rollWhaleDirection(
            whale.coinId,
            liveTarget ? liveTarget.price : 0,
            tickRng.next()
          );
          whalePulseRef.current = {
            hourIndex: whale.hourIndex,
            pulseIndex: whale.pulseIndex,
            coinId: whale.coinId,
            direction: rolledDir,
          };
          activeWhaleDirection = rolledDir;
        } else {
          activeWhaleDirection = prevPulse.direction;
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
          whale: { isActive: whale.isActive, coinId: whale.coinId, direction: activeWhaleDirection },
        },
        tickRng
      );
      coinsRef.current = nextCoins;
      setCoins(nextCoins);

      let s: GameState = prevS;
      let shouldPersistNow = false;
      const curMaxStress = getMaxStress(s, tickNowMs);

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

        for (const ord of s.spotLimitOrders) {
          const coin = nextCoins.find((c) => c.id === ord.coinId) || nextCoins[0];
          const triggered =
            ord.side === 'buy' ? coin.price <= ord.targetPrice : coin.price >= ord.targetPrice;
          if (triggered) {
            limitFilled += 1;
            const fillPrice = coin.price;
            if (ord.side === 'buy') {
              const effectiveBuyPrice = fillPrice * (1 + feeRate);
              const maxAffordableQty = effectiveBuyPrice > 0 ? ord.lockedUsd / effectiveBuyPrice : 0;
              const filledQty = Number(Math.min(ord.qty, maxAffordableQty).toFixed(6));
              const actualSpend = Number(Math.min(ord.lockedUsd, filledQty * effectiveBuyPrice).toFixed(2));
              const refund = Math.max(0, Number((ord.lockedUsd - actualSpend).toFixed(2)));
              limitCashDelta += refund;
              if (actualSpend >= 1) countedLimitTrades += 1;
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
              const effectiveSellPrice = fillPrice * (1 - feeRate);
              const proceeds = Number((ord.qty * effectiveSellPrice).toFixed(2));
              limitCashDelta += proceeds;
              if (proceeds >= 1) countedLimitTrades += 1;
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
                extraSeasonPts += Math.round(entry.pnlUsd * 0.25);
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
            stats: { ...s.stats, tradesCount: s.stats.tradesCount + countedLimitTrades },
          };
          shouldPersistNow = true;
          playSfx('win');
          notify(s.lang === 'en' ? 'Limit order filled!' : 'Лимитный ордер исполнен!');
        }
      }

      // Futures TP / SL / Liquidation check (responds live to 800ms price ticks)
      if (s.futuresPos) {
        const pnl = getFuturesPnl(s.futuresPos, nextCoins);
        const roePct = (pnl / s.futuresPos.margin) * 100;
        let closeReason: string | null = null;
        if (roePct <= -95) {
          closeReason = s.lang === 'en' ? 'Position liquidated!' : 'Позиция ликвидирована!';
        } else if (s.futuresPos.tpPct && roePct >= s.futuresPos.tpPct) {
          closeReason = `TP (+${s.futuresPos.tpPct}%)`;
        } else if (s.futuresPos.slPct && roePct <= -s.futuresPos.slPct) {
          closeReason = `SL (-${s.futuresPos.slPct}%)`;
        }
        if (closeReason) {
          const closedPos = s.futuresPos;
          const coin = nextCoins.find((c) => c.id === closedPos.coinId) || nextCoins[0];
          const returned = Math.max(0, closedPos.margin + pnl);
          const meaningfulMove = Math.abs(pnl) >= 0.5;
          const stressDelta = pnl > 0 ? -3 : pnl < 0 ? 3 : 0;
          const tInfo = getTournamentBonusMult(s, 'futures', closedPos.coinId, tickNowMs);
          const nextUnlocked = [...s.unlockedCosmetics];
          if (meaningfulMove && tInfo.whaleHit && !nextUnlocked.includes('cos_whale')) nextUnlocked.push('cos_whale');
          s = {
            ...s,
            balance: Number((s.balance + returned).toFixed(2)),
            futuresPos: null,
            stress: Math.max(0, Math.min(curMaxStress, Math.round(s.stress + stressDelta))),
            unlockedCosmetics: nextUnlocked,
            dailyTournamentPnl: Number((s.dailyTournamentPnl + pnl * tInfo.mult).toFixed(2)),
            seasonBonusPoints: Math.max(0, s.seasonBonusPoints + Math.round(pnl * 0.25)),
            clanXp:
              hasClan(s) && meaningfulMove
                ? s.clanXp + (pnl > 0 ? Math.max(5, Math.min(35, Math.round(pnl * 0.45))) : 3)
                : s.clanXp,
            dailyStats: {
              ...s.dailyStats,
              tradesToday: s.dailyStats.tradesToday + (meaningfulMove ? 1 : 0),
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
                pnlUsd: pnl,
                day: s.day,
                time: formatShortTime(),
              },
              ...s.tradeHistory,
            ].slice(0, 30),
          };
          shouldPersistNow = true;
          passiveTimersRef.current.futuresDrainSec = 0;
          passiveSecLeftRef.current.futuresDrainSecLeft = 0;
          playSfx(pnl >= 0 ? 'win' : 'loss');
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
      const peakUpdated = nw > s.peakNetWorth;
      const visibleStateChanged = s !== prevS || peakUpdated || shouldPersistNow;
      s = peakUpdated
        ? { ...s, rngCounter: tickRng.cursor(), peakNetWorth: nw }
        : { ...s, rngCounter: tickRng.cursor() };

      if (shouldPersistNow) {
        const pName =
          telegram.getUserInfo()?.displayName || (s.lang === 'en' ? 'CryptoBum' : 'КриптоБомж');
        const prevSeasonNum = s.activeSeasonNumber;
        s = evaluateAchievements(s, nextCoins, pName, tickNowMs);
        if (s.activeSeasonNumber > prevSeasonNum) {
          notify(I18N[s.lang].seasonRolloverMsg);
        }
      }

      stateRef.current = s;
      if (visibleStateChanged) {
        setState(s);
      }
      if (shouldPersistNow) {
        persist(s, nextCoins);
      }
    }, PRICE_TICK_MS);

    return () => window.clearInterval(id);
  }, [notify, persist, playSfx, setCoins, setState, spawnFloater, stateRef, coinsRef]);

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
      setNowMs(tickNowMs);
      const prevS = stateRef.current;
      if (prevS.gameOverReason) return;

      const nextCoins = coinsRef.current;
      const tickRng = createCounterRng(prevS.rngSeed, prevS.rngCounter);
      let nextNewsSec = prevS.newsSecLeft - 1;
      let nextNewsIdx = prevS.newsIndex;
      let nextNewsHistory = prevS.newsHistory;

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

      // Passive Focus, Stress relief & Open Futures drain (-5⚡, +3🧠 / 20s)
      const passiveStep = stepPassiveFocusStress(
        s.focus,
        s.stress,
        Boolean(s.futuresPos),
        passiveTimersRef.current,
        curMaxFocus,
        curMaxStress,
        passiveRates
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
          stress: Math.min(curMaxStress, Math.round(s.stress + doneJob.stressGain)),
          activeSideJob: null,
          dailyStats: { ...s.dailyStats, jobsToday: s.dailyStats.jobsToday + 1 },
        };
        shouldPersistNow = true;
        playSfx('win');
        telegram.haptic('success');
        spawnFloater(`+${formatUsd(doneJob.payout, 0)}`, 'emerald');
        notify(
          s.lang === 'en'
            ? `${I18N.en.jobDone}: +$${doneJob.payout}`
            : `${I18N.ru.jobDone}: +$${doneJob.payout}`
        );
      }

      // Open futures zero-energy 10s warning & automatic market close
      if (s.futuresPos && s.focus <= 0) {
        if (energyWarningSecLeftRef.current <= 0) {
          energyWarningSecLeftRef.current = BALANCE.passive.futuresZeroWarningSec;
          playSfx('loss');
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
          const focusGain = Math.max(10, Math.round((45 + sb.sleepFocusBonus) * m.recoveryMult));
          const stressRelief = Math.max(5, Math.round((25 + sb.sleepStressRelief) * m.recoveryMult));
          s = {
            ...s,
            sleepSecLeft: 0,
            focus: Math.min(curMaxFocus, Math.round(s.focus + focusGain)),
            stress: Math.max(0, Math.round(s.stress - stressRelief)),
          };
          shouldPersistNow = true;
          playSfx('win');
          notify(
            s.lang === 'en'
              ? `Awake! ⚡ +${focusGain} · 🧠 -${stressRelief}`
              : `Проснулся! ⚡ +${focusGain} · 🧠 -${stressRelief}`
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
            stats: { ...s.stats, p2pDealsCount: s.stats.p2pDealsCount + filledCount },
          };
          shouldPersistNow = true;
          playSfx('win');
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
          playSfx('chat');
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
          stress: Math.max(0, Math.round(s.stress - (5 + sb.dayStressRelief))),
          dailyStats: { tradesToday: 0, jobsToday: 0, p2pDealsToday: 0, p2pUserOrdersToday: 0 },
          claimedDailyTaskIds: [],
          p2pSellerUsedToday: {},
        };
        shouldPersistNow = true;
        playSfx('win');
      } else {
        s = { ...s, daySecLeft: nextDaySec };
      }

      s = { ...s, rngCounter: tickRng.cursor() };

      // Track peak net worth & bankruptcy trigger
      const nw = getNetWorth(s, nextCoins);
      if (nw > s.peakNetWorth) s = { ...s, peakNetWorth: nw };
      if (s.debt >= BANKRUPTCY_DEBT_LIMIT) {
        s = { ...s, gameOverReason: 'bankruptcy' };
        playSfx('loss');
      }

      const pName =
        telegram.getUserInfo()?.displayName || (s.lang === 'en' ? 'CryptoBum' : 'КриптоБомж');
      const prevSeasonNum = s.activeSeasonNumber;
      s = evaluateAchievements(s, nextCoins, pName, tickNowMs);
      if (s.activeSeasonNumber > prevSeasonNum) {
        notify(I18N[s.lang].seasonRolloverMsg);
      }

      stateRef.current = s;
      setState(s);
      if (shouldPersistNow || s.daySecLeft % 5 === 0 || s.gameOverReason) {
        persist(s, nextCoins);
      }
    }, 1000);

    return () => window.clearInterval(id);
  }, [notify, persist, playSfx, setNowMs, setState, spawnFloater, stateRef, coinsRef]);

  return {
    priceTickSeq: simSubTickRef.current,
    focusRegenSecLeft: passiveSecLeftRef.current.focusRegenSecLeft,
    stressReliefSecLeft: passiveSecLeftRef.current.stressReliefSecLeft,
    futuresDrainSecLeft: passiveSecLeftRef.current.futuresDrainSecLeft,
    energyWarningSecLeft,
    resetEnergyWarning,
  };
}
