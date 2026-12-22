import type { ServerMarketEngine } from '../src/core/marketFeed';
import { formatOrderPrice } from '../src/core/limitOrders';
import type { DbAdapter } from './db';
import { notifyPlayerViaTelegramBot } from './extraRoutes';

export const MAX_SERVER_PRICE_ALERTS = 5;

export interface ServerPriceAlertRow {
  id: string;
  user_id: string | number;
  coin_id: string;
  direction: 'above' | 'below';
  target_price: number;
  created_at: string;
}

export async function runPriceAlertsSweep(
  db: DbAdapter,
  market: ServerMarketEngine,
  marketSecret: string,
  botToken: string,
  nowMs = Date.now()
): Promise<{ checked: number; triggered: number }> {
  const alertsRes = await db.query<ServerPriceAlertRow & { lang: string | null }>(
    `select a.id, a.user_id, a.coin_id, a.direction, a.target_price, a.created_at,
            coalesce(p.lang, 'ru') as lang
     from player_price_alerts a
     join players p on p.user_id = a.user_id
     where p.is_banned = false
     order by a.created_at asc
     limit 200`
  );
  if (alertsRes.rows.length === 0) {
    return { checked: 0, triggered: 0 };
  }

  const snap = market.getSnapshot(nowMs, marketSecret, null);
  const priceMap = new Map<string, number>();
  if (snap.mode === 'full' && Array.isArray(snap.coins)) {
    for (const coin of snap.coins) {
      priceMap.set(coin.id, Number(coin.price));
    }
  }
  let triggered = 0;

  for (const row of alertsRes.rows) {
    const curPrice = priceMap.get(row.coin_id) ?? NaN;
    const targetPrice = Number(row.target_price);
    if (!Number.isFinite(curPrice) || curPrice <= 0 || !Number.isFinite(targetPrice) || targetPrice <= 0) {
      continue;
    }
    const hit = row.direction === 'above' ? curPrice >= targetPrice : curPrice <= targetPrice;
    if (!hit) continue;

    // Delete atomically first so concurrent sweeps cannot double-notify
    const delRes = await db.query<{ id: string }>(
      `delete from player_price_alerts where id = $1 returning id`,
      [row.id]
    );
    if (!delRes.rows.length) continue;

    triggered += 1;
    const uid = Number(row.user_id);
    if (!Number.isSafeInteger(uid) || uid <= 0) continue;

    const isEn = String(row.lang || '').toLowerCase() === 'en';
    const op = row.direction === 'above' ? '>=' : '<=';
    const curLabel = formatOrderPrice(curPrice);
    const tgtLabel = formatOrderPrice(targetPrice);
    const title = isEn ? `${row.coin_id} price alert` : `Курс ${row.coin_id}`;
    const body = isEn
      ? `${row.coin_id} reached ${curLabel} (target ${op} ${tgtLabel}).`
      : `${row.coin_id} достиг ${curLabel} (цель ${op} ${tgtLabel}).`;

    await notifyPlayerViaTelegramBot(botToken, uid, body, {
      category: 'trade_alert',
      title,
    });
  }

  return { checked: alertsRes.rows.length, triggered };
}
