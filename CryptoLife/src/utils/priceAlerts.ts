import type { Coin, CoinId } from '../types/game';

export type PriceAlertDirection = 'above' | 'below';

export interface PriceAlert {
  id: string;
  coinId: CoinId;
  direction: PriceAlertDirection;
  targetPrice: number;
  createdAtMs: number;
}

const STORAGE_KEY = 'cryptobomzh_price_alerts_v1';
export const MAX_PRICE_ALERTS = 3;

export function loadPriceAlerts(): PriceAlert[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is PriceAlert =>
          Boolean(item) &&
          typeof item.id === 'string' &&
          typeof item.coinId === 'string' &&
          (item.direction === 'above' || item.direction === 'below') &&
          Number.isFinite(Number(item.targetPrice)) &&
          Number(item.targetPrice) > 0
      )
      .slice(0, MAX_PRICE_ALERTS);
  } catch {
    return [];
  }
}

export function savePriceAlerts(alerts: PriceAlert[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(alerts.slice(0, MAX_PRICE_ALERTS)));
  } catch {
    // ignore storage errors
  }
}

export function createPriceAlert(
  coinId: CoinId,
  currentPrice: number,
  targetPrice: number
): PriceAlert | null {
  if (!Number.isFinite(targetPrice) || targetPrice <= 0) return null;
  if (!Number.isFinite(currentPrice) || currentPrice <= 0) return null;
  const direction: PriceAlertDirection = targetPrice >= currentPrice ? 'above' : 'below';
  return {
    id: `${coinId}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    coinId,
    direction,
    targetPrice,
    createdAtMs: Date.now(),
  };
}

export function evaluateTriggeredPriceAlerts(
  alerts: PriceAlert[],
  coins: Coin[]
): { triggered: Array<{ alert: PriceAlert; coin: Coin }>; remaining: PriceAlert[] } {
  if (!alerts.length) return { triggered: [], remaining: alerts };
  const coinMap = new Map<CoinId, Coin>();
  for (const c of coins) coinMap.set(c.id, c);

  const triggered: Array<{ alert: PriceAlert; coin: Coin }> = [];
  const remaining: PriceAlert[] = [];

  for (const alert of alerts) {
    const coin = coinMap.get(alert.coinId);
    if (!coin) {
      remaining.push(alert);
      continue;
    }
    const hit =
      alert.direction === 'above'
        ? coin.price >= alert.targetPrice
        : coin.price <= alert.targetPrice;
    if (hit) {
      triggered.push({ alert, coin });
    } else {
      remaining.push(alert);
    }
  }

  return { triggered, remaining };
}
