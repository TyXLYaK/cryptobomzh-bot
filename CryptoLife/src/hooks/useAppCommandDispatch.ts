import { useCallback, type Dispatch, type MutableRefObject, type SetStateAction } from 'react';
import type { LifestyleUpgradeEvent } from '../components/LifestyleUpgradeOverlay';
import type { TradeReceiptData } from '../components/TradeReceiptCard';
import { BOOST_VAULT_CAPS, normalizeBoostVault } from '../core/boostVault';
import { applyCommand, type CommandResult, type GameCommand } from '../core/commands';
import { logEvent } from '../core/eventLog';
import { PRESTIGE_TIERS } from '../core/prestige';
import { CARS, HOUSING } from '../data/gameData';
import type { Coin, GameState } from '../types/game';
import { formatUsd, getSpotFeeRate } from '../utils/gameEngine';
import type { SoundKind } from '../utils/soundFx';

export interface AdRecoverySnapshot {
  sessionReady: boolean;
  adsRemaining: number;
  adCooldownSec: number;
  adBusy: boolean;
  onWatch: () => void;
}

interface UseAppCommandDispatchArgs {
  stateRef: MutableRefObject<GameState>;
  coinsRef: MutableRefObject<Coin[]>;
  adRecoveryRef: MutableRefObject<AdRecoverySnapshot>;
  lastCelebratedTradeIdRef: MutableRefObject<string | null>;
  openConsumablesShopRef: MutableRefObject<() => void>;
  setState: Dispatch<SetStateAction<GameState>>;
  setLifestyleUpgradeEvent: Dispatch<SetStateAction<LifestyleUpgradeEvent | null>>;
  setTradeReceipt: Dispatch<SetStateAction<TradeReceiptData | null>>;
  persist: (nextState: GameState, nextCoins: Coin[], immediateSync?: boolean) => GameState;
  updateAndSave: (
    updater: (prev: GameState) => GameState,
    nextCoins?: Coin[],
    immediateSync?: boolean
  ) => void;
  notify: (msg: string, action?: { label: string; onAction: () => void }) => void;
  playSfx: (kind: SoundKind, extra?: { mult?: number }) => void;
  spawnFloater: (text: string, tone: 'emerald' | 'rose' | 'amber') => void;
  triggerCelebration: () => void;
  triggerMaxStressEffect: () => void;
}

export function useAppCommandDispatch({
  stateRef,
  coinsRef,
  adRecoveryRef,
  lastCelebratedTradeIdRef,
  openConsumablesShopRef,
  setState,
  setLifestyleUpgradeEvent,
  setTradeReceipt,
  persist,
  updateAndSave,
  notify,
  playSfx,
  spawnFloater,
  triggerCelebration,
  triggerMaxStressEffect,
}: UseAppCommandDispatchArgs) {
  return useCallback(
    (cmd: GameCommand): CommandResult => {
      const before = stateRef.current;
      const res = applyCommand(before, cmd, { coins: coinsRef.current });
      const balanceDelta = res.ok ? Number((res.state.balance - before.balance).toFixed(2)) : 0;
      logEvent({
        type: cmd.type,
        ok: res.ok,
        error: res.error,
        balanceDelta: res.ok ? balanceDelta : undefined,
      });
      if (res.sfx) {
        playSfx(res.sfx);
      }
      if (res.ok && Math.abs(balanceDelta) >= 0.5) {
        spawnFloater(
          `${balanceDelta > 0 ? '+' : '-'}${formatUsd(Math.abs(balanceDelta))}`,
          balanceDelta > 0 ? 'emerald' : 'rose'
        );
      } else if (res.ok && cmd.type === 'buyConsumable') {
        const fDiff = Math.round(res.state.focus - before.focus);
        if (fDiff > 0) spawnFloater(`⚡ +${fDiff}`, 'amber');
      }
      if (!res.ok && res.error === 'maxStress') {
        triggerMaxStressEffect();
      } else if (!res.ok && res.error === 'noFocus' && res.msg) {
        const en = before.lang === 'en';
        const vault = normalizeBoostVault(before.boostVault);
        const vaultCapLeft = Math.max(0, BOOST_VAULT_CAPS.dailyEnergyLimit - vault.dailyEnergyUsed);
        const vaultStep = Math.min(BOOST_VAULT_CAPS.energyUseStep, vault.energyPool, vaultCapLeft);
        const adSnap = adRecoveryRef.current;
        const canRecoverWithAd =
          adSnap.sessionReady && adSnap.adsRemaining > 0 && adSnap.adCooldownSec <= 0 && !adSnap.adBusy;
        const recoveryAction =
          vaultStep > 0
            ? {
                label: en ? `⚡ +${vaultStep} Vault` : `⚡ +${vaultStep} Склад`,
                onAction: () => {
                  const used = applyCommand(
                    stateRef.current,
                    { type: 'useVaultEnergy', nowMs: Date.now() },
                    { coins: coinsRef.current }
                  );
                  if (used.ok) {
                    const nextSaved = persist(used.state, coinsRef.current, false);
                    stateRef.current = nextSaved;
                    setState(nextSaved);
                    if (used.sfx) playSfx(used.sfx);
                    if (used.msg) notify(en ? used.msg.en : used.msg.ru);
                  } else if (used.msg) {
                    notify(en ? used.msg.en : used.msg.ru);
                  }
                },
              }
            : canRecoverWithAd
              ? {
                  label: en ? '🎬 +10⚡ +10🧠' : '🎬 +10⚡ +10🧠',
                  onAction: () => {
                    adSnap.onWatch();
                  },
                }
              : !before.sleptToday && !before.activeSideJob && before.balance < 15
                ? {
                    label: en ? '😴 Sleep' : '😴 Поспать',
                    onAction: () => {
                      const slept = applyCommand(
                        stateRef.current,
                        { type: 'sleep' },
                        { coins: coinsRef.current }
                      );
                      if (slept.ok) {
                        const nextSaved = persist(slept.state, coinsRef.current, false);
                        stateRef.current = nextSaved;
                        setState(nextSaved);
                        if (slept.sfx) playSfx(slept.sfx);
                        if (slept.msg) notify(en ? slept.msg.en : slept.msg.ru);
                      } else if (slept.msg) {
                        notify(en ? slept.msg.en : slept.msg.ru);
                      }
                    },
                  }
                : {
                    label: en ? '🍔 Recover' : '🍔 Восстановиться',
                    onAction: () => {
                      openConsumablesShopRef.current();
                    },
                  };
        notify(en ? res.msg.en : res.msg.ru, recoveryAction);
      } else if (res.msg) {
        notify(before.lang === 'en' ? res.msg.en : res.msg.ru);
      }
      if (res.ok) {
        let nextState = res.state;
        if (!nextState.tutorialDone && cmd.type === 'spotTrade') {
          if (nextState.tutorialStep === 0 && cmd.side === 'buy') {
            nextState = { ...nextState, tutorialStep: 1 };
            playSfx('reward');
          } else if (nextState.tutorialStep === 1 && cmd.side === 'sell') {
            nextState = { ...nextState, tutorialStep: 2 };
            playSfx('reward');
          }
        }
        const immediateSync =
          cmd.type === 'createLimitOrder' ||
          cmd.type === 'cancelLimitOrder' ||
          cmd.type === 'openFutures' ||
          cmd.type === 'closeFutures' ||
          cmd.type === 'updateFuturesTpSl' ||
          cmd.type === 'openOption' ||
          cmd.type === 'openStake' ||
          cmd.type === 'claimStakeReward' ||
          cmd.type === 'compoundStake' ||
          cmd.type === 'unstakePosition' ||
          cmd.type === 'openGridBot' ||
          cmd.type === 'harvestGridBotProfit' ||
          cmd.type === 'stopGridBot' ||
          cmd.type === 'claimSeasonPassTier' ||
          cmd.type === 'claimAllSeasonPass' ||
          cmd.type === 'claimTask' ||
          cmd.type === 'claimWeeklyTask' ||
          cmd.type === 'claimStreak' ||
          cmd.type === 'claimInviteeBonus' ||
          cmd.type === 'claimInviterReward' ||
          cmd.type === 'claimReferralMilestone' ||
          cmd.type === 'buyUpgrade' ||
          cmd.type === 'buyPrestige' ||
          cmd.type === 'buyHousing' ||
          cmd.type === 'buyCar' ||
          cmd.type === 'buyClothing' ||
          cmd.type === 'equipClothing' ||
          cmd.type === 'useVaultEnergy' ||
          cmd.type === 'useVaultAntistress' ||
          cmd.type === 'useVaultTicket' ||
          cmd.type === 'markStorySeen' ||
          cmd.type === 'equipCosmetic' ||
          cmd.type === 'equipMessageFrame' ||
          cmd.type === 'equipAvatar' ||
          cmd.type === 'bindReferralCode';
        const shouldCelebrate =
          cmd.type === 'claimSeasonPassTier' ||
          cmd.type === 'claimAllSeasonPass' ||
          cmd.type === 'claimStreak' ||
          cmd.type === 'claimReferralMilestone' ||
          cmd.type === 'buyHousing' ||
          cmd.type === 'buyCar' ||
          cmd.type === 'buyClothing' ||
          cmd.type === 'buyUpgrade' ||
          cmd.type === 'buyPrestige' ||
          ((cmd.type === 'closeFutures' || cmd.type === 'spotTrade') && balanceDelta >= 50);
        if (shouldCelebrate) {
          triggerCelebration();
        }
        if (cmd.type === 'buyHousing') {
          const h = HOUSING.find((item) => item.id === cmd.id);
          if (h) {
            setLifestyleUpgradeEvent({
              seq: Date.now(),
              kind: 'housing',
              itemId: h.id,
              icon: h.icon,
              titleRu: h.ruName,
              titleEn: h.enName,
              subtitleRu: 'Новое жильё открыто на главном экране',
              subtitleEn: 'New home unlocked on your main scene',
              perkRu: `Аренда: ${formatUsd(h.weeklyUpkeep, 0)}/нед | Лимиток: ${h.maxLimitOrders}`,
              perkEn: `Upkeep: ${formatUsd(h.weeklyUpkeep, 0)}/wk | Limit slots: ${h.maxLimitOrders}`,
            });
          }
        } else if (cmd.type === 'buyCar') {
          const car = CARS.find((item) => item.id === cmd.id);
          if (car) {
            setLifestyleUpgradeEvent({
              seq: Date.now(),
              kind: 'car',
              itemId: car.id,
              icon: car.icon,
              titleRu: car.ruName,
              titleEn: car.enName,
              subtitleRu: 'Новый транспорт припаркован у дома',
              subtitleEn: 'New ride parked at your home scene',
              perkRu: car.ruDesc || `Содержание: ${formatUsd(car.weeklyUpkeep, 0)}/нед`,
              perkEn: car.enDesc || `Upkeep: ${formatUsd(car.weeklyUpkeep, 0)}/wk`,
            });
          }
        } else if (cmd.type === 'buyPrestige') {
          const pt = PRESTIGE_TIERS.find((item) => item.id === cmd.id);
          if (pt) {
            setLifestyleUpgradeEvent({
              seq: Date.now(),
              kind: 'prestige',
              itemId: pt.id,
              icon: pt.icon,
              titleRu: pt.ruTitle,
              titleEn: pt.enTitle,
              subtitleRu: 'Трофей добавлен на витрину и ауру профиля',
              subtitleEn: 'Trophy added to your showcase & profile aura',
              perkRu: pt.ruPerk,
              perkEn: pt.enPerk,
            });
          }
        }
        if (
          (cmd.type === 'spotTrade' && cmd.side === 'sell') ||
          cmd.type === 'closeFutures'
        ) {
          const latestHist = nextState.tradeHistory?.[0];
          if (latestHist && latestHist.id !== lastCelebratedTradeIdRef.current) {
            lastCelebratedTradeIdRef.current = latestHist.id;
            const pnlVal = typeof latestHist.pnlUsd === 'number' ? latestHist.pnlUsd : null;
            if (cmd.type === 'spotTrade') {
              const entryPx = Number(before.avgEntryPrices[before.selectedCoin] || 0) || null;
              const costBasis = entryPx
                ? entryPx * latestHist.qty
                : Math.max(0.01, latestHist.qty * latestHist.price - (pnlVal ?? 0));
              setTradeReceipt({
                id: `rc_man_spot_${latestHist.id}`,
                kind: 'spot',
                coinId: latestHist.coinId,
                side: 'sell',
                qty: latestHist.qty,
                entryPrice: entryPx,
                exitPrice: latestHist.price,
                feePct: Number((getSpotFeeRate(before) * 100).toFixed(3)),
                pnlUsd: pnlVal,
                roiPct:
                  pnlVal !== null && costBasis >= 0.5
                    ? Math.max(-100, Math.min(9999, (pnlVal / costBasis) * 100))
                    : null,
                reasonLabel: before.lang === 'en' ? 'Spot closed' : 'Спот закрыт',
                historyEntry: latestHist,
              });
            } else {
              const prevPos = before.futuresPos;
              const margin = prevPos ? Math.max(0.01, prevPos.margin) : 0;
              setTradeReceipt({
                id: `rc_man_fut_${latestHist.id}`,
                kind: 'futures',
                coinId: latestHist.coinId,
                side: latestHist.side,
                qty: latestHist.qty,
                entryPrice: prevPos ? prevPos.entryPrice : null,
                exitPrice: latestHist.price,
                leverage: prevPos?.leverage ?? latestHist.leverage ?? null,
                feePct: 0.06,
                pnlUsd: pnlVal,
                roiPct:
                  pnlVal !== null && margin >= 0.5
                    ? Math.max(-100, Math.min(9999, (pnlVal / margin) * 100))
                    : null,
                reasonLabel: before.lang === 'en' ? 'Position closed' : 'Позиция закрыта',
                historyEntry: latestHist,
              });
            }
          }
        }
        updateAndSave(() => nextState, coinsRef.current, immediateSync);
      }
      return res;
    },
    [
      adRecoveryRef,
      coinsRef,
      lastCelebratedTradeIdRef,
      notify,
      openConsumablesShopRef,
      persist,
      playSfx,
      setLifestyleUpgradeEvent,
      setState,
      setTradeReceipt,
      spawnFloater,
      stateRef,
      triggerCelebration,
      triggerMaxStressEffect,
      updateAndSave,
    ]
  );
}
