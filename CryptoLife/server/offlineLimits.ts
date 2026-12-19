import {
  settleFuturesPositionAtPrice,
  type OfflineFuturesCloseSummary,
} from '../src/core/futuresSettlement';
import { matchSpotLimitOrders, type FilledLimitOrderSummary } from '../src/core/limitOrders';
import type { ServerMarketEngine } from '../src/core/marketFeed';
import { hydrateState } from '../src/core/save';
import type { Coin, GameState } from '../src/types/game';
import { formatCoinQty, formatUsd, formatUsdUnit, getNetWorth, getSeasonPoints } from '../src/utils/gameEngine';
import type { DbAdapter } from './db';
import { notifyPlayerViaTelegramBot } from './extraRoutes';
import { parseUpdatedAtMs } from './routes/shared';

export interface SettleOfflineLimitOrdersResult {
  settled: boolean;
  filledCount: number;
  filledOrders: FilledLimitOrderSummary[];
  futuresClose: OfflineFuturesCloseSummary | null;
  save: { state: GameState; coins: unknown[]; updated_at: string } | null;
}

/**
 * Atomically checks and settles any spot limit orders AND open futures positions
 * (Take Profit, Stop Loss, Liquidation + Shield) that crossed their target price on the
 * authoritative server market while the player was offline.
 *
 * Uses `FOR UPDATE` on `saves` and bumps both `saveSeq` and `adminRevision` so:
 * - Concurrent background sweep and `/api/state` calls can never double-fill or double-close.
 * - A returning client will cleanly adopt the settled cloud state instead of overwriting it.
 * - Does NOT touch `players.updated_at` so offline presence & retention timers remain accurate.
 */
export async function settleOfflineSpotLimitOrdersForUser(
  runInTx: <T>(fn: (tx: DbAdapter) => Promise<T>) => Promise<T>,
  uid: number,
  market: ServerMarketEngine,
  marketSecret: string,
  nowMs: number,
  options?: {
    botToken?: string;
    sendPush?: boolean;
  }
): Promise<SettleOfflineLimitOrdersResult> {
  if (!Number.isSafeInteger(uid) || uid <= 0) {
    return { settled: false, filledCount: 0, filledOrders: [], futuresClose: null, save: null };
  }

  const txResult = await runInTx<SettleOfflineLimitOrdersResult>(async (tx) => {
    const saveRes = await tx.query<{ state: unknown; coins: unknown; updated_at: string }>(
      `select state, coins, updated_at from saves where user_id = $1 for update`,
      [uid]
    );
    const row = saveRes.rows[0];
    if (!row || !row.state || typeof row.state !== 'object' || Array.isArray(row.state)) {
      return { settled: false, filledCount: 0, filledOrders: [], futuresClose: null, save: null };
    }

    const rawState = row.state as Record<string, unknown>;
    const rawOrders = Array.isArray(rawState.spotLimitOrders) ? rawState.spotLimitOrders : [];
    const hasRawFutures = Boolean(
      rawState.futuresPos && typeof rawState.futuresPos === 'object' && !Array.isArray(rawState.futuresPos)
    );
    if (rawOrders.length === 0 && !hasRawFutures) {
      return {
        settled: false,
        filledCount: 0,
        filledOrders: [],
        futuresClose: null,
        save: {
          state: row.state as GameState,
          coins: Array.isArray(row.coins) ? row.coins : [],
          updated_at: row.updated_at,
        },
      };
    }

    const savedAtMs = parseUpdatedAtMs(row.updated_at) || nowMs - 60_000;
    const hydrated = hydrateState(
      {
        version: 4,
        savedAtMs,
        state: rawState as unknown as GameState,
        coins: Array.isArray(row.coins) ? (row.coins as Coin[]) : [],
      },
      savedAtMs
    );
    const currentState = hydrated.state;
    if (
      currentState.gameOverReason ||
      (currentState.spotLimitOrders.length === 0 && !currentState.futuresPos)
    ) {
      return {
        settled: false,
        filledCount: 0,
        filledOrders: [],
        futuresClose: null,
        save: {
          state: row.state as GameState,
          coins: Array.isArray(row.coins) ? row.coins : [],
          updated_at: row.updated_at,
        },
      };
    }

    // Small 10s overlap before savedAtMs handles network latency right as the player closed the app
    const scanFloorMs = Math.max(0, savedAtMs - 10_000);
    let workingState = currentState;
    let filledOrders: FilledLimitOrderSummary[] = [];
    let filledCount = 0;

    if (workingState.spotLimitOrders.length > 0) {
      const matched = matchSpotLimitOrders(
        workingState,
        (ord) => {
          const orderFromMs = Math.max(Number(ord.createdAtMs) || 0, scanFloorMs);
          if (orderFromMs > nowMs) return null;
          return market.findLimitOrderTriggerPrice(
            ord.coinId,
            ord.side,
            ord.targetPrice,
            orderFromMs,
            nowMs,
            marketSecret
          );
        },
        nowMs
      );
      if (matched.filledCount > 0) {
        workingState = matched.state;
        filledOrders = matched.filledOrders;
        filledCount = matched.filledCount;
      }
    }

    let futuresClose: OfflineFuturesCloseSummary | null = null;
    if (workingState.futuresPos) {
      const pos = workingState.futuresPos;
      const futFromMs = Math.max(Number(pos.openedAtMs) || 0, scanFloorMs);
      if (futFromMs <= nowMs) {
        const hit = market.findFuturesTriggerPrice(pos, futFromMs, nowMs, marketSecret);
        if (hit) {
          const settledFut = settleFuturesPositionAtPrice(
            workingState,
            hit.fillPrice,
            hit.triggeredAtMs,
            hit.reasonCode
          );
          if (settledFut.closed && settledFut.summary) {
            workingState = settledFut.state;
            futuresClose = settledFut.summary;
          }
        }
      }
    }

    if (filledCount <= 0 && !futuresClose) {
      return {
        settled: false,
        filledCount: 0,
        filledOrders: [],
        futuresClose: null,
        save: {
          state: row.state as GameState,
          coins: Array.isArray(row.coins) ? row.coins : [],
          updated_at: row.updated_at,
        },
      };
    }

    const prevAdminRev = Math.max(0, Math.floor(Number(currentState.adminRevision) || 0));
    const prevSaveSeq = Math.max(0, Math.floor(Number(currentState.saveSeq) || 0));
    const nextState: GameState = {
      ...workingState,
      adminRevision: prevAdminRev + 1,
      saveSeq: prevSaveSeq + 1,
    };

    const liveSnap = market.getSnapshot(nowMs, marketSecret, null);
    const liveCoins: Coin[] =
      liveSnap.mode === 'full'
        ? hydrated.coins.map((c) => {
            const srv = liveSnap.coins.find((sc) => sc.id === c.id);
            return srv ? { ...c, price: srv.price, prevPrice: srv.prevPrice, history: srv.history } : c;
          })
        : hydrated.coins;

    const nextNetWorth = getNetWorth(nextState, liveCoins);
    const nextSeasonPts = getSeasonPoints(nextState, nextNetWorth);
    const updatedAtIso = new Date(nowMs).toISOString();

    await tx.query(
      `update saves
       set state = $2::jsonb,
           coins = $3::jsonb,
           updated_at = $4::timestamptz
       where user_id = $1`,
      [uid, JSON.stringify(nextState), JSON.stringify(liveCoins), updatedAtIso]
    );

    // Update balance/net_worth/season_points without touching players.updated_at (online presence)
    await tx.query(
      `update players
       set balance = $2,
           net_worth = $3,
           season_points = greatest(season_points, $4)
       where user_id = $1`,
      [uid, nextState.balance, nextNetWorth, nextSeasonPts]
    );

    return {
      settled: true,
      filledCount,
      filledOrders,
      futuresClose,
      save: {
        state: nextState,
        coins: liveCoins,
        updated_at: updatedAtIso,
      },
    };
  });

  if (txResult.settled && options?.sendPush && options.botToken) {
    const en = txResult.save?.state.lang === 'en';
    if (txResult.filledOrders.length > 0) {
      const first = txResult.filledOrders[0];
      const extraCount = txResult.filledOrders.length - 1;
      const sideLabel =
        first.side === 'buy' ? (en ? 'Bought' : 'Куплено') : en ? 'Sold' : 'Продано';
      const pnlPart =
        typeof first.pnlUsd === 'number'
          ? ` (${first.pnlUsd >= 0 ? '+' : ''}${formatUsd(first.pnlUsd, 2)})`
          : '';
      const extraPart =
        extraCount > 0
          ? en
            ? ` (+${extraCount} more order${extraCount > 1 ? 's' : ''})`
            : ` (и ещё ${extraCount})`
          : '';
      const msg = en
        ? `Limit order filled offline: ${sideLabel} ${formatCoinQty(first.qty, first.coinId)} ${first.coinId} @ ${formatUsdUnit(first.effectivePrice)}${pnlPart}${extraPart}.`
        : `Лимитный ордер сработал в оффлайне: ${sideLabel} ${formatCoinQty(first.qty, first.coinId)} ${first.coinId} по ${formatUsdUnit(first.effectivePrice)}${pnlPart}${extraPart}.`;
      await notifyPlayerViaTelegramBot(options.botToken, uid, msg, {
        category: 'limit_filled',
        title: en ? 'Limit order filled' : 'Лимитный ордер исполнен',
      });
    }
    if (txResult.futuresClose) {
      const fc = txResult.futuresClose;
      const sideTag = fc.side === 'long' ? 'LONG' : 'SHORT';
      const pnlSign = fc.pnlUsd >= 0 ? '+' : '';
      const msg = en
        ? `Offline futures closed (${fc.closeReason}): ${sideTag} ${fc.coinId} x${fc.leverage} @ ${formatUsdUnit(fc.closePrice)} (${pnlSign}${formatUsd(fc.pnlUsd, 2)}).`
        : `Фьючерс закрылся в оффлайне (${fc.closeReason}): ${sideTag} ${fc.coinId} x${fc.leverage} по ${formatUsdUnit(fc.closePrice)} (${pnlSign}${formatUsd(fc.pnlUsd, 2)}).`;
      await notifyPlayerViaTelegramBot(options.botToken, uid, msg, {
        category: 'futures_closed',
        title: en ? 'Futures position closed' : 'Фьючерсная позиция закрыта',
      });
    }
  }

  return txResult;
}

/**
 * Lightweight periodic background sweep that checks only offline players (inactive >= 90s)
 * who currently hold active spot limit orders OR an open futures position in their cloud save.
 */
export async function runOfflineLimitOrderSweep(
  db: DbAdapter,
  runInTx: <T>(fn: (tx: DbAdapter) => Promise<T>) => Promise<T>,
  market: ServerMarketEngine,
  marketSecret: string,
  botToken: string,
  nowMs = Date.now()
): Promise<{ checked: number; playersSettled: number; ordersFilled: number; futuresClosed: number }> {
  const candidates = await db.query<{
    user_id: string | number;
    tg_notifications_enabled: boolean | null;
  }>(
    `select p.user_id, p.tg_notifications_enabled
     from players p
     join saves s on s.user_id = p.user_id
     where p.is_banned = false
       and p.updated_at <= now() - interval '90 seconds'
       and (
         (jsonb_typeof(s.state->'spotLimitOrders') = 'array'
          and jsonb_array_length(s.state->'spotLimitOrders') > 0)
         or (s.state ? 'futuresPos' and jsonb_typeof(s.state->'futuresPos') = 'object')
       )
     order by s.updated_at asc
     limit 60`
  );

  let playersSettled = 0;
  let ordersFilled = 0;
  let futuresClosed = 0;
  for (const row of candidates.rows) {
    const uid = Number(row.user_id);
    if (!Number.isSafeInteger(uid) || uid <= 0) continue;
    try {
      const res = await settleOfflineSpotLimitOrdersForUser(
        runInTx,
        uid,
        market,
        marketSecret,
        nowMs,
        {
          botToken,
          sendPush: row.tg_notifications_enabled !== false,
        }
      );
      if (res.settled && (res.filledCount > 0 || res.futuresClose)) {
        playersSettled += 1;
        ordersFilled += res.filledCount;
        if (res.futuresClose) futuresClosed += 1;
      }
    } catch (e) {
      console.error(`[offline-trades] failed for uid=${uid}`, e);
    }
  }

  return {
    checked: candidates.rows.length,
    playersSettled,
    ordersFilled,
    futuresClosed,
  };
}
