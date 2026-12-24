import { useCallback, useEffect, useState, type MutableRefObject } from 'react';
import type { Coin, CoinId, GameState } from '../types/game';
import {
  createPriceAlertRemote,
  deletePriceAlertRemote,
  fetchPriceAlertsRemote,
} from '../utils/api/socialApi';
import { hasSession } from '../utils/api/transport';
import { formatUsdUnit } from '../utils/gameEngine';
import {
  createPriceAlert,
  evaluateTriggeredPriceAlerts,
  loadPriceAlerts,
  MAX_PRICE_ALERTS,
  savePriceAlerts,
  type PriceAlert,
} from '../utils/priceAlerts';
import type { SoundKind } from '../utils/soundFx';

interface UsePriceAlertsArgs {
  coins: Coin[];
  coinsRef: MutableRefObject<Coin[]>;
  stateRef: MutableRefObject<GameState>;
  sessionReady: boolean;
  notify: (msg: string) => void;
  playSfx: (kind: SoundKind) => void;
}

export function usePriceAlerts({
  coins,
  coinsRef,
  stateRef,
  sessionReady,
  notify,
  playSfx,
}: UsePriceAlertsArgs) {
  const [priceAlerts, setPriceAlerts] = useState<PriceAlert[]>(() => loadPriceAlerts());

  const handleAddPriceAlert = useCallback(
    (coinId: CoinId, targetPrice: number) => {
      const curCoin = coinsRef.current.find((c) => c.id === coinId);
      if (!curCoin) return;
      setPriceAlerts((prev) => {
        if (prev.length >= MAX_PRICE_ALERTS) {
          notify(
            stateRef.current.lang === 'en'
              ? `Maximum ${MAX_PRICE_ALERTS} active price alerts`
              : `Максимум ${MAX_PRICE_ALERTS} активных алерта`
          );
          return prev;
        }
        const created = createPriceAlert(coinId, curCoin.price, targetPrice);
        if (!created) return prev;
        const next = [...prev, created];
        savePriceAlerts(next);
        if (hasSession()) {
          void createPriceAlertRemote(created);
        }
        notify(
          stateRef.current.lang === 'en'
            ? `Alert set: ${curCoin.name} ${created.direction === 'above' ? '≥' : '≤'} ${formatUsdUnit(created.targetPrice)}`
            : `Алерт создан: ${curCoin.name} ${created.direction === 'above' ? '≥' : '≤'} ${formatUsdUnit(created.targetPrice)}`
        );
        return next;
      });
    },
    [coinsRef, notify, stateRef]
  );

  const handleRemovePriceAlert = useCallback((alertId: string) => {
    setPriceAlerts((prev) => {
      const next = prev.filter((a) => a.id !== alertId);
      savePriceAlerts(next);
      return next;
    });
    if (hasSession()) {
      void deletePriceAlertRemote(alertId);
    }
  }, []);

  useEffect(() => {
    if (priceAlerts.length === 0) return;
    const { triggered, remaining } = evaluateTriggeredPriceAlerts(priceAlerts, coins);
    if (triggered.length === 0) return;
    setPriceAlerts(remaining);
    savePriceAlerts(remaining);
    playSfx('price_alert');
    for (const { alert, coin } of triggered) {
      if (hasSession()) {
        void deletePriceAlertRemote(alert.id);
      }
      notify(
        stateRef.current.lang === 'en'
          ? `🔔 ${coin.name} reached ${formatUsdUnit(coin.price)} (target ${alert.direction === 'above' ? '≥' : '≤'} ${formatUsdUnit(alert.targetPrice)})`
          : `🔔 ${coin.name} достиг ${formatUsdUnit(coin.price)} (цель ${alert.direction === 'above' ? '≥' : '≤'} ${formatUsdUnit(alert.targetPrice)})`
      );
    }
  }, [coins, priceAlerts, notify, playSfx, stateRef]);

  // Sync price alerts with server when authenticated so closed-app pushes match client state
  useEffect(() => {
    if (!sessionReady) return;
    let alive = true;
    void fetchPriceAlertsRemote().then((remote) => {
      if (!alive || !remote) return;
      const validRemote: PriceAlert[] = remote.map((r) => ({
        id: String(r.id),
        coinId: r.coinId as CoinId,
        direction: r.direction === 'below' ? 'below' : 'above',
        targetPrice: Number(r.targetPrice),
        createdAtMs: Number(r.createdAtMs) || Date.now(),
      }));
      setPriceAlerts((prevLocal) => {
        const seen = new Set(validRemote.map((a) => a.id));
        const merged = [...validRemote];
        const localOnlyToPush: PriceAlert[] = [];
        for (const loc of prevLocal) {
          if (merged.length >= MAX_PRICE_ALERTS) break;
          if (!seen.has(loc.id)) {
            seen.add(loc.id);
            merged.push(loc);
            localOnlyToPush.push(loc);
          }
        }
        savePriceAlerts(merged);
        for (const loc of localOnlyToPush) {
          void createPriceAlertRemote(loc);
        }
        return merged;
      });
    });
    return () => {
      alive = false;
    };
  }, [sessionReady]);

  return {
    priceAlerts,
    setPriceAlerts,
    handleAddPriceAlert,
    handleRemovePriceAlert,
  };
}
