import { db, withTransaction, type DbAdapter } from '../db';
import { INITIAL_COINS, SEASON_DAYS, SEASON_EPOCH_MS } from '../../src/data/gameData';
import { VALID_COIN_IDS } from '../../src/core/antiCheat';
import { sharedServerMarket } from '../../src/core/marketFeed';
import type { CoinId } from '../../src/types/game';
import {
  calculateSeasonalP2PTrust,
  getP2PTrustProfile,
  isP2PMakerSleeping,
  isP2PRateWithinCorridor,
  P2P_RULES,
  sanitizeP2PAutoSleepMin,
} from '../../src/core/p2pTrust';

const VALID_COIN_SET = new Set<string>(VALID_COIN_IDS);
const COIN_BASES: Record<string, number> = Object.fromEntries(
  INITIAL_COINS.map((c) => [c.id, c.price])
);

const REF_CODE_PATTERN = /^CB[A-Z0-9]{6,10}$/;
const P2P_DEAL_WINDOW_MS = P2P_RULES.dealWindowSec * 1000;
const P2P_MAX_OPEN_ORDERS = P2P_RULES.maxOpenOrdersPerPlayer;
const P2P_SCAM_FINE_RATE = P2P_RULES.scamFineRate;
const P2P_MIN_SCAM_FINE_USD = P2P_RULES.minScamFineUsd;
const P2P_ALLOWED_METHODS = new Set([
  'СБП / Карта',
  'Тинькофф / Сбер',
  'USDT TRC-20',
  'Наличные / Курьер',
  'TON Wallet',
  'SBP / Card',
  'TON / Crypto',
  'Telegram Pay',
  'Наличные / Cash',
]);

function getCurrentP2PSeasonWindow(nowMs = Date.now()): { seasonNumber: number; seasonStartIso: string } {
  const seasonLengthMs = SEASON_DAYS * 86_400_000;
  const elapsed = Math.max(0, nowMs - SEASON_EPOCH_MS);
  const seasonNumber = Math.floor(elapsed / seasonLengthMs) + 1;
  const seasonStartMs = SEASON_EPOCH_MS + (seasonNumber - 1) * seasonLengthMs;
  return {
    seasonNumber,
    seasonStartIso: new Date(seasonStartMs).toISOString(),
  };
}

function getServerP2PTrustProfile(trust: {
  ratingPct: number | null;
  ratedDeals: number;
  scamStrikes: number;
  prevSeasonRatingPct?: number | null;
}): {
  tier: 'newbie' | 'elite' | 'trusted' | 'standard' | 'shaky' | 'scammer';
  maxDealUsd: number;
  maxDealsPerDay: number;
  p2pFeeRate: number;
} {
  const p = getP2PTrustProfile({
    ratingPct: trust.ratingPct,
    ratedDeals: trust.ratedDeals,
    scamStrikes: trust.scamStrikes,
    prevSeasonRatingPct: trust.prevSeasonRatingPct ?? null,
    dealsToday: 0,
  });
  return {
    tier: p.tier,
    maxDealUsd: p.maxDealUsd,
    maxDealsPerDay: p.maxDealsPerDay,
    p2pFeeRate: p.p2pFeeRate,
  };
}

function getP2PUtcDateKey(nowMs = Date.now()): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

function getPlayerDealsToday(
  row: { p2p_deals_today?: unknown; p2p_deals_date?: unknown } | null | undefined,
  todayKey: string
): number {
  if (!row || String(row.p2p_deals_date || '') !== todayKey) return 0;
  return Math.max(0, Math.floor(Number(row.p2p_deals_today) || 0));
}

async function bumpPlayerP2PDealsToday(
  targetUserId: number,
  todayKey: string,
  executor: DbAdapter = db
): Promise<number> {
  const res = await executor.query<{ p2p_deals_today: number | null; p2p_deals_date: string | null }>(
    `select p2p_deals_today, p2p_deals_date from players where user_id = $1`,
    [targetUserId]
  );
  const nextCount = getPlayerDealsToday(res.rows[0], todayKey) + 1;
  await executor.query(
    `update players set p2p_deals_today = $2, p2p_deals_date = $3 where user_id = $1`,
    [targetUserId, nextCount, todayKey]
  );
  return nextCount;
}

async function recomputePlayerP2PTrust(
  targetUserId: number,
  executor: DbAdapter = db
): Promise<{
  ratingPct: number | null;
  ratedDeals: number;
  scamStrikes: number;
  completionPct: number | null;
  avgResponseSec: number | null;
  speedPct: number | null;
  seasonNumber: number;
  prevSeasonRatingPct: number | null;
  likesCount: number;
  dislikesCount: number;
}> {
  const { seasonNumber, seasonStartIso } = getCurrentP2PSeasonWindow();

  const [playerRes, dealsRes, reviewCountsRes] = await Promise.all([
    executor.query<{
      p2p_trust_score: number | null;
      p2p_trust_season: number | null;
      p2p_prev_season_rating: number | null;
    }>(
      `select p2p_trust_score, p2p_trust_season, p2p_prev_season_rating from players where user_id = $1`,
      [targetUserId]
    ),
    executor.query<{
      maker_user_id: string | number;
      taker_user_id: string | number;
      status: string;
      created_at: string | Date;
      payer_marked_paid_at: string | Date | null;
      settled_at: string | Date | null;
      expired_fault: string | null;
    }>(
      `select maker_user_id, taker_user_id, status, created_at, payer_marked_paid_at, settled_at, expired_fault
       from p2p_deals
       where (maker_user_id = $1 or taker_user_id = $1)
         and created_at >= $2::timestamptz
         and status in ('completed', 'expired', 'disputed_scam_caught', 'completed_scam')
       order by created_at asc
       limit 500`,
      [targetUserId, seasonStartIso]
    ),
    executor.query<{ likes: string | number; dislikes: string | number }>(
      `select
         count(*) filter (where rating >= 4) as likes,
         count(*) filter (where rating <= 2) as dislikes
       from p2p_reviews
       where target_user_id = $1`,
      [targetUserId]
    ),
  ]);

  const pRow = playerRes.rows[0];
  const prevStoredSeason = Math.max(0, Math.floor(Number(pRow?.p2p_trust_season) || 0));
  let prevSeasonRatingPct =
    pRow?.p2p_prev_season_rating === null || pRow?.p2p_prev_season_rating === undefined
      ? null
      : Number(pRow.p2p_prev_season_rating);

  if (prevStoredSeason > 0 && prevStoredSeason < seasonNumber) {
    prevSeasonRatingPct =
      pRow?.p2p_trust_score === null || pRow?.p2p_trust_score === undefined
        ? prevSeasonRatingPct
        : Number(pRow.p2p_trust_score);
  }

  const telemetryDeals = dealsRes.rows.map((d) => ({
    makerUserId: Number(d.maker_user_id),
    takerUserId: Number(d.taker_user_id),
    status: String(d.status),
    createdAtMs: Date.parse(String(d.created_at || '')) || 0,
    payerMarkedPaidAtMs: d.payer_marked_paid_at ? Date.parse(String(d.payer_marked_paid_at)) || null : null,
    settledAtMs: d.settled_at ? Date.parse(String(d.settled_at)) || null : null,
    expiredFault:
      d.expired_fault === 'maker' || d.expired_fault === 'taker'
        ? (d.expired_fault as 'maker' | 'taker')
        : null,
  }));

  const calc = calculateSeasonalP2PTrust(telemetryDeals, targetUserId, 0);
  const likesCount = Math.max(0, Math.floor(Number(reviewCountsRes.rows[0]?.likes) || 0));
  const dislikesCount = Math.max(0, Math.floor(Number(reviewCountsRes.rows[0]?.dislikes) || 0));

  await executor.query(
    `update players
     set p2p_trust_score = $2,
         p2p_rated_deals = $3,
         p2p_scam_strikes = $4,
         p2p_completion_pct = $5,
         p2p_avg_response_sec = $6,
         p2p_speed_pct = $7,
         p2p_trust_season = $8,
         p2p_prev_season_rating = $9,
         p2p_likes = $10,
         p2p_dislikes = $11
     where user_id = $1`,
    [
      targetUserId,
      calc.ratingPct,
      calc.ratedDeals,
      calc.scamStrikes,
      calc.completionPct,
      calc.avgResponseSec,
      calc.speedPct,
      seasonNumber,
      prevSeasonRatingPct,
      likesCount,
      dislikesCount,
    ]
  );

  return {
    ratingPct: calc.ratingPct,
    ratedDeals: calc.ratedDeals,
    scamStrikes: calc.scamStrikes,
    completionPct: calc.completionPct,
    avgResponseSec: calc.avgResponseSec,
    speedPct: calc.speedPct,
    seasonNumber,
    prevSeasonRatingPct,
    likesCount,
    dislikesCount,
  };
}

async function applyP2PSaveMutation(
  targetUserId: number,
  opts: {
    balanceDelta?: number;
    coinDeltas?: Record<string, number>;
    dealsCountDelta?: number;
    requireSufficient?: boolean;
  },
  executor: DbAdapter = db
): Promise<
  | {
      ok: true;
      adminRevision: number;
      balance: number;
      holdings: Record<string, number>;
      appliedBalanceDelta: number;
      appliedCoinDeltas: Record<string, number>;
      seasonP2pProfit: number;
    }
  | { ok: false; error: string }
> {
  const saveRes = await executor.query<{ state: unknown; coins: unknown }>(
    `select state, coins from saves where user_id = $1 for update`,
    [targetUserId]
  );
  const saveRow = saveRes.rows[0];
  const stateObj: Record<string, unknown> =
    saveRow?.state && typeof saveRow.state === 'object' && !Array.isArray(saveRow.state)
      ? { ...(saveRow.state as Record<string, unknown>) }
      : { balance: 100, holdings: {}, stats: { p2pDealsCount: 0 }, dailyStats: { p2pDealsToday: 0 } };

  const prevBal = Math.max(0, Number(stateObj.balance) || 0);
  const balDelta = Number(opts.balanceDelta) || 0;
  if (opts.requireSufficient && balDelta < 0 && prevBal + balDelta < -0.005) {
    return { ok: false, error: 'insufficient_balance' };
  }
  const nextBal = Math.max(0, Number((prevBal + balDelta).toFixed(2)));
  const appliedBalanceDelta = Number((nextBal - prevBal).toFixed(2));

  const prevHoldings: Record<string, number> =
    stateObj.holdings && typeof stateObj.holdings === 'object' && !Array.isArray(stateObj.holdings)
      ? { ...(stateObj.holdings as Record<string, number>) }
      : {};
  const appliedCoinDeltas: Record<string, number> = {};
  for (const [cid, rawDelta] of Object.entries(opts.coinDeltas || {})) {
    if (!VALID_COIN_SET.has(cid)) continue;
    const d = Number(rawDelta) || 0;
    if (d === 0) continue;
    const cur = Math.max(0, Number(prevHoldings[cid]) || 0);
    if (opts.requireSufficient && d < 0 && cur + d < -0.000001) {
      return { ok: false, error: 'insufficient_coins' };
    }
    const nextQty = Math.max(0, Number((cur + d).toFixed(6)));
    prevHoldings[cid] = nextQty;
    appliedCoinDeltas[cid] = Number((nextQty - cur).toFixed(6));
  }

  const prevStats =
    stateObj.stats && typeof stateObj.stats === 'object' && !Array.isArray(stateObj.stats)
      ? { ...(stateObj.stats as Record<string, unknown>) }
      : {};
  const prevDaily =
    stateObj.dailyStats && typeof stateObj.dailyStats === 'object' && !Array.isArray(stateObj.dailyStats)
      ? { ...(stateObj.dailyStats as Record<string, unknown>) }
      : {};
  const dealsDelta = Math.max(0, Math.floor(Number(opts.dealsCountDelta) || 0));
  if (dealsDelta > 0) {
    prevStats.p2pDealsCount = Math.max(0, Math.floor(Number(prevStats.p2pDealsCount) || 0)) + dealsDelta;
    prevDaily.p2pDealsToday = Math.max(0, Math.floor(Number(prevDaily.p2pDealsToday) || 0)) + dealsDelta;
  }

  const coinPriceMap = new Map<string, number>();
  if (Array.isArray(saveRow?.coins)) {
    for (const rawC of saveRow.coins) {
      if (rawC && typeof rawC === 'object') {
        const c = rawC as Record<string, unknown>;
        const cid = String(c.id || '');
        const p = Number(c.price);
        if (VALID_COIN_SET.has(cid) && Number.isFinite(p) && p > 0) {
          coinPriceMap.set(cid, p);
        }
      }
    }
  }
  let p2pNetWorthDelta = appliedBalanceDelta;
  for (const [cid, qtyDelta] of Object.entries(appliedCoinDeltas)) {
    const px = coinPriceMap.get(cid) ?? COIN_BASES[cid] ?? 0;
    p2pNetWorthDelta += qtyDelta * px;
  }
  const prevSeasonP2p = Number.isFinite(Number(stateObj.seasonP2pProfit))
    ? Number(stateObj.seasonP2pProfit)
    : 0;
  const nextSeasonP2p = Number((prevSeasonP2p + p2pNetWorthDelta).toFixed(2));

  const nextAdminRev = Math.max(0, Math.floor(Number(stateObj.adminRevision) || 0)) + 1;
  const nextSaveSeq = Math.max(0, Math.floor(Number(stateObj.saveSeq) || 0)) + 1;
  const nextState: Record<string, unknown> = {
    ...stateObj,
    balance: nextBal,
    holdings: prevHoldings,
    stats: prevStats,
    dailyStats: prevDaily,
    seasonP2pProfit: nextSeasonP2p,
    adminRevision: nextAdminRev,
    saveSeq: nextSaveSeq,
  };

  const coinsSnapshot = Array.isArray(saveRow?.coins) ? saveRow.coins : [];
  await executor.query(
    `insert into saves (user_id, state, coins, updated_at)
     values ($1, $2::jsonb, $3::jsonb, now())
     on conflict (user_id) do update set
       state = excluded.state,
       coins = excluded.coins,
       updated_at = now()`,
    [targetUserId, JSON.stringify(nextState), JSON.stringify(coinsSnapshot)]
  );

  await executor.query(`update players set balance = $2, updated_at = now() where user_id = $1`, [
    targetUserId,
    nextBal,
  ]);

  return {
    ok: true,
    adminRevision: nextAdminRev,
    balance: nextBal,
    holdings: prevHoldings,
    appliedBalanceDelta,
    appliedCoinDeltas,
    seasonP2pProfit: nextSeasonP2p,
  };
}

async function expireStaleP2PDealsForUser(uid: number): Promise<void> {
  const res = await db.query<{
    id: string | number;
    order_id: string | number;
    maker_user_id: string | number;
    taker_user_id: string | number;
    buyer_user_id: string | number;
    coin_id: string;
    qty: number;
    usd_total: number;
    status: string;
    taker_escrow_locked: boolean;
    is_scam_attempt: boolean;
    scam_collateral_usd: number | null;
  }>(
    `select id, order_id, maker_user_id, taker_user_id, buyer_user_id, coin_id, qty, usd_total,
            status, taker_escrow_locked, is_scam_attempt, scam_collateral_usd
     from p2p_deals
     where status in ('active', 'paid')
       and expires_at < now()
       and (maker_user_id = $1 or taker_user_id = $1)
     limit 20`,
    [uid]
  );

  for (const deal of res.rows) {
    const dealId = Number(deal.id);
    const prevStatus = String(deal.status);
    const expiredFault: 'taker' | 'maker' = prevStatus === 'paid' ? 'maker' : 'taker';

    const upd = await db.query<{ id: number }>(
      `update p2p_deals
       set status = 'expired',
           expired_fault = $3,
           settled_at = now(),
           updated_at = now()
       where id = $1 and status = $2
       returning id`,
      [dealId, prevStatus, expiredFault]
    );
    if (upd.rows.length === 0) continue;

    await db.query(
      `update p2p_orders set status = 'cancelled', updated_at = now() where id = $1`,
      [Number(deal.order_id)]
    );

    const makerId = Number(deal.maker_user_id);
    const takerId = Number(deal.taker_user_id);
    const buyerId = Number(deal.buyer_user_id);
    const makerIsBuyer = makerId === buyerId;
    const takerIsBuyer = takerId === buyerId;

    // Always refund maker's locked escrow
    await db.query(
      `insert into p2p_settlements
         (user_id, deal_id, order_id, balance_delta, coin_id, coin_delta, deals_count_delta, reason)
       values ($1, $2, $3, $4, $5, $6, 0, $7)`,
      [
        makerId,
        dealId,
        Number(deal.order_id),
        makerIsBuyer ? Number(deal.usd_total) : 0,
        makerIsBuyer ? null : String(deal.coin_id),
        makerIsBuyer ? 0 : Number(deal.qty),
        `Возврат эскроу по истёкшей сделке #${dealId}`,
      ]
    );

    // If deal expired at 'paid' stage and taker honestly locked escrow, refund taker too
    if (prevStatus === 'paid' && Boolean(deal.taker_escrow_locked) && !Boolean(deal.is_scam_attempt)) {
      await db.query(
        `insert into p2p_settlements
           (user_id, deal_id, order_id, balance_delta, coin_id, coin_delta, deals_count_delta, reason)
         values ($1, $2, $3, $4, $5, $6, 0, $7)`,
        [
          takerId,
          dealId,
          Number(deal.order_id),
          takerIsBuyer ? Number(deal.usd_total) : 0,
          takerIsBuyer ? null : String(deal.coin_id),
          takerIsBuyer ? 0 : Number(deal.qty),
          `Возврат эскроу по истёкшей сделке #${dealId} (создатель не подтвердил за 2ч)`,
        ]
      );
    } else if (
      prevStatus === 'paid' &&
      Boolean(deal.is_scam_attempt) &&
      Number(deal.scam_collateral_usd) > 0
    ) {
      // Maker timed out without confirming or disputing: return locked scam collateral to taker
      await db.query(
        `insert into p2p_settlements
           (user_id, deal_id, order_id, balance_delta, coin_id, coin_delta, deals_count_delta, reason)
         values ($1, $2, $3, $4, null, 0, 0, $5)`,
        [
          takerId,
          dealId,
          Number(deal.order_id),
          Number(deal.scam_collateral_usd),
          `Возврат залога по истёкшей сделке #${dealId}`,
        ]
      );
    }

    await db.query(
      `insert into p2p_deal_messages (deal_id, sender_user_id, is_system, text)
       values ($1, $2, true, $3)`,
      [
        dealId,
        makerId,
        prevStatus === 'paid'
          ? '⏰ Создатель ордера не подтвердил сделку за 2ч. Сделка отменена, замороженные активы возвращены владельцам.'
          : '⏰ Время на перевод (2ч) вышло. Сделка отменена, эскроу возвращён создателю ордера.',
      ]
    );

    // Recompute trust for the party responsible for the timeout
    await recomputePlayerP2PTrust(expiredFault === 'maker' ? makerId : takerId);
  }
}

function toIsoStr(val: unknown): string {
  if (!val) return '';
  if (val instanceof Date) return val.toISOString();
  return String(val);
}

export interface P2PRoutesContext {
  req: Request;
  path: string;
  url: URL;
  userId: number;
  sendJson: (data: unknown, status?: number) => Response;
  readJson: (req: Request, maxBytes: number) => Promise<Record<string, unknown> | null>;
  botToken: string;
  notifyPlayer: (botToken: string, targetUserId: number, text: string) => Promise<void>;
  marketSecret?: string;
}

export async function handleP2PRoutes(ctx: P2PRoutesContext): Promise<Response | null> {
  const { req, path, url, userId, sendJson, readJson, botToken, notifyPlayer, marketSecret } = ctx;
  if (!path.startsWith('/api/p2p/')) return null;

  if (path === '/api/p2p/board' && req.method === 'GET') {
    const todayKey = getP2PUtcDateKey();
    const { seasonNumber: currentSeason } = getCurrentP2PSeasonWindow();
    const meRes = await db.query<Record<string, any>>(
      `select user_id, is_banned, p2p_trust_score, p2p_rated_deals, p2p_scam_strikes,
              p2p_deals_today, p2p_deals_date, p2p_completion_pct, p2p_avg_response_sec,
              p2p_speed_pct, p2p_trust_season, p2p_prev_season_rating,
              p2p_auto_sleep_min, p2p_manual_offline, p2p_likes, p2p_dislikes
       from players where user_id = $1`,
      [userId]
    );
    let mePlayer = meRes.rows[0];
    if (mePlayer?.is_banned) return sendJson({ ok: false, error: 'account_banned' }, 403);

    // Keep player's own open orders awake while they actively view the P2P board
    await db.query(`update players set updated_at = now() where user_id = $1`, [userId]);

    await expireStaleP2PDealsForUser(userId);

    // Auto-rollover seasonal P2P rating on first entry in a new season
    if (mePlayer && Number(mePlayer.p2p_trust_season || 0) !== currentSeason) {
      await recomputePlayerP2PTrust(userId);
      const refreshed = await db.query<Record<string, any>>(
        `select user_id, is_banned, p2p_trust_score, p2p_rated_deals, p2p_scam_strikes,
                p2p_deals_today, p2p_deals_date, p2p_completion_pct, p2p_avg_response_sec,
                p2p_speed_pct, p2p_trust_season, p2p_prev_season_rating,
                p2p_auto_sleep_min, p2p_manual_offline, p2p_likes, p2p_dislikes
         from players where user_id = $1`,
        [userId]
      );
      mePlayer = refreshed.rows[0] ?? mePlayer;
    }

    const [openOrdersRes, myDealsRes, myReviewsRes, unclaimedRes] = await Promise.all([
      db.query<Record<string, any>>(
        `select id, maker_user_id, side, coin_id, qty, rate, usd_total, method, status, created_at
         from p2p_orders
         where status = 'open'
         order by created_at desc
         limit 80`
      ),
      db.query<Record<string, any>>(
        `select id, order_id, maker_user_id, taker_user_id, buyer_user_id, seller_user_id,
                coin_id, qty, rate, usd_total, fee_rate, method, maker_escrow_locked,
                taker_escrow_locked, payer_marked_paid_at, status, expired_fault,
                expires_at, settled_at, created_at
         from p2p_deals
         where maker_user_id = $1 or taker_user_id = $1
         order by created_at desc
         limit 30`,
        [userId]
      ),
      db.query<{ deal_id: string | number }>(
        `select deal_id from p2p_reviews where reviewer_user_id = $1 limit 200`,
        [userId]
      ),
      db.query<{ id: string | number }>(
        `select id from p2p_settlements where user_id = $1 and claimed_at is null limit 50`,
        [userId]
      ),
    ]);

    const relatedIds = new Set<number>([userId]);
    for (const o of openOrdersRes.rows) relatedIds.add(Number(o.maker_user_id));
    for (const d of myDealsRes.rows) {
      relatedIds.add(Number(d.maker_user_id));
      relatedIds.add(Number(d.taker_user_id));
    }

    const playersRes = await db.query<Record<string, any>>(
      `select user_id, display_name, username, avatar, syndicate_tag, updated_at,
              p2p_trust_score, p2p_rated_deals, p2p_scam_strikes,
              p2p_completion_pct, p2p_avg_response_sec, p2p_speed_pct,
              p2p_trust_season, p2p_prev_season_rating,
              p2p_auto_sleep_min, p2p_manual_offline, p2p_likes, p2p_dislikes
       from players
       where user_id = any($1::bigint[])`,
      [Array.from(relatedIds)]
    );

    const nowMs = Date.now();
    const playerMap = new Map<
      number,
      {
        userId: number;
        nick: string;
        avatar: string;
        tag: string;
        isOnline: boolean;
        isSleeping: boolean;
        ratingPct: number | null;
        ratedDeals: number;
        scamStrikes: number;
        completionPct: number | null;
        avgResponseSec: number | null;
        speedPct: number | null;
        prevSeasonRatingPct: number | null;
        likesCount: number;
        dislikesCount: number;
      }
    >();
    for (const p of playersRes.rows) {
      const uid = Number(p.user_id);
      const updMs = p.updated_at ? Date.parse(String(p.updated_at)) : 0;
      const storedSeason = Math.max(0, Math.floor(Number(p.p2p_trust_season) || 0));
      const sameSeason = storedSeason === currentSeason;
      const autoSleepMin = sanitizeP2PAutoSleepMin(p.p2p_auto_sleep_min ?? P2P_RULES.defaultAutoSleepMin);
      const manualOffline = Boolean(p.p2p_manual_offline);
      playerMap.set(uid, {
        userId: uid,
        nick: String(p.display_name || p.username || `Trader#${uid}`),
        avatar: String(p.avatar || '🥷'),
        tag: String(p.syndicate_tag || ''),
        isOnline: Boolean(updMs && nowMs - updMs <= 120_000),
        isSleeping: isP2PMakerSleeping(updMs, autoSleepMin, manualOffline, nowMs),
        ratingPct:
          !sameSeason || p.p2p_trust_score === null || p.p2p_trust_score === undefined
            ? null
            : Number(p.p2p_trust_score),
        ratedDeals: sameSeason ? Math.max(0, Math.floor(Number(p.p2p_rated_deals) || 0)) : 0,
        scamStrikes: sameSeason ? Math.max(0, Math.floor(Number(p.p2p_scam_strikes) || 0)) : 0,
        completionPct:
          !sameSeason || p.p2p_completion_pct === null || p.p2p_completion_pct === undefined
            ? null
            : Number(p.p2p_completion_pct),
        avgResponseSec:
          !sameSeason || p.p2p_avg_response_sec === null || p.p2p_avg_response_sec === undefined
            ? null
            : Math.max(0, Math.round(Number(p.p2p_avg_response_sec))),
        speedPct:
          !sameSeason || p.p2p_speed_pct === null || p.p2p_speed_pct === undefined
            ? null
            : Number(p.p2p_speed_pct),
        prevSeasonRatingPct:
          p.p2p_prev_season_rating === null || p.p2p_prev_season_rating === undefined
            ? null
            : Number(p.p2p_prev_season_rating),
        likesCount: Math.max(0, Math.floor(Number(p.p2p_likes) || 0)),
        dislikesCount: Math.max(0, Math.floor(Number(p.p2p_dislikes) || 0)),
      });
    }

    const reviewedDealIds = new Set<number>(myReviewsRes.rows.map((r) => Number(r.deal_id)));

    const formattedOrders = openOrdersRes.rows
      .filter((o) => {
        const isOwn = Number(o.maker_user_id) === userId;
        const maker = playerMap.get(Number(o.maker_user_id));
        if (isOwn) return true;
        return !maker?.isSleeping;
      })
      .map((o) => {
        const maker = playerMap.get(Number(o.maker_user_id));
        return {
          id: Number(o.id),
          makerUserId: Number(o.maker_user_id),
          isOwn: Number(o.maker_user_id) === userId,
          makerNick: maker?.nick || `Trader#${o.maker_user_id}`,
          makerAvatar: maker?.avatar || '🥷',
          makerTag: maker?.tag || '',
          makerOnline: Boolean(maker?.isOnline),
          makerSleeping: Boolean(maker?.isSleeping),
          makerRatingPct: maker?.ratingPct ?? null,
          makerRatedDeals: maker?.ratedDeals ?? 0,
          makerScamStrikes: maker?.scamStrikes ?? 0,
          makerCompletionPct: maker?.completionPct ?? null,
          makerAvgResponseSec: maker?.avgResponseSec ?? null,
          makerLikes: maker?.likesCount ?? 0,
          makerDislikes: maker?.dislikesCount ?? 0,
          side: o.side as 'buy' | 'sell',
          coinId: String(o.coin_id),
          qty: Number(o.qty),
          rate: Number(o.rate),
          usdTotal: Number(o.usd_total),
          method: String(o.method),
          createdAt: toIsoStr(o.created_at),
        };
      });

    const formattedDeals = myDealsRes.rows.map((d) => {
      const dealId = Number(d.id);
      const makerId = Number(d.maker_user_id);
      const takerId = Number(d.taker_user_id);
      const buyerId = Number(d.buyer_user_id);
      const sellerId = Number(d.seller_user_id);
      const maker = playerMap.get(makerId);
      const taker = playerMap.get(takerId);
      const counterpartyId = makerId === userId ? takerId : makerId;
      const counterparty = playerMap.get(counterpartyId);
      const st = String(d.status);

      let canReview = false;
      let allowScamFlag = false;

      if (!reviewedDealIds.has(dealId)) {
        if (st === 'completed' || st === 'expired') {
          canReview = true;
        } else if ((st === 'completed_scam' || st === 'disputed_scam_caught') && userId === makerId) {
          canReview = true;
          allowScamFlag = true;
        }
      }

      return {
        id: dealId,
        orderId: Number(d.order_id),
        makerUserId: makerId,
        takerUserId: takerId,
        buyerUserId: buyerId,
        sellerUserId: sellerId,
        myRole: userId === buyerId ? ('buyer' as const) : ('seller' as const),
        amIMaker: userId === makerId,
        buyerNick: playerMap.get(buyerId)?.nick || `Trader#${buyerId}`,
        buyerAvatar: playerMap.get(buyerId)?.avatar || '🥷',
        sellerNick: playerMap.get(sellerId)?.nick || `Trader#${sellerId}`,
        sellerAvatar: playerMap.get(sellerId)?.avatar || '🥷',
        counterpartyUserId: counterpartyId,
        counterpartyNick: counterparty?.nick || `Trader#${counterpartyId}`,
        counterpartyAvatar: counterparty?.avatar || '🥷',
        counterpartyOnline: Boolean(counterparty?.isOnline),
        counterpartyRatingPct: counterparty?.ratingPct ?? null,
        counterpartyRatedDeals: counterparty?.ratedDeals ?? 0,
        counterpartyScamStrikes: counterparty?.scamStrikes ?? 0,
        counterpartyCompletionPct: counterparty?.completionPct ?? null,
        counterpartyAvgResponseSec: counterparty?.avgResponseSec ?? null,
        counterpartyLikes: counterparty?.likesCount ?? 0,
        counterpartyDislikes: counterparty?.dislikesCount ?? 0,
        makerNick: maker?.nick || `Trader#${makerId}`,
        takerNick: taker?.nick || `Trader#${takerId}`,
        coinId: String(d.coin_id),
        qty: Number(d.qty),
        rate: Number(d.rate),
        usdTotal: Number(d.usd_total),
        feeRate: Number(d.fee_rate),
        method: String(d.method),
        makerEscrowLocked: Boolean(d.maker_escrow_locked),
        takerEscrowLocked: Boolean(d.taker_escrow_locked),
        payerMarkedPaidAt: d.payer_marked_paid_at ? toIsoStr(d.payer_marked_paid_at) : null,
        status: st,
        expiredFault: d.expired_fault === 'maker' || d.expired_fault === 'taker' ? d.expired_fault : null,
        expiresAt: toIsoStr(d.expires_at),
        settledAt: d.settled_at ? toIsoStr(d.settled_at) : null,
        createdAt: toIsoStr(d.created_at),
        canReview,
        allowedMinStars: 1,
        allowedMaxStars: 5,
        allowScamFlag,
      };
    });

    const myTrust = {
      ratingPct:
        mePlayer?.p2p_trust_score === null || mePlayer?.p2p_trust_score === undefined
          ? null
          : Number(mePlayer.p2p_trust_score),
      ratedDeals: Math.max(0, Math.floor(Number(mePlayer?.p2p_rated_deals) || 0)),
      scamStrikes: Math.max(0, Math.floor(Number(mePlayer?.p2p_scam_strikes) || 0)),
      dealsToday: getPlayerDealsToday(mePlayer, todayKey),
      completionPct:
        mePlayer?.p2p_completion_pct === null || mePlayer?.p2p_completion_pct === undefined
          ? null
          : Number(mePlayer.p2p_completion_pct),
      avgResponseSec:
        mePlayer?.p2p_avg_response_sec === null || mePlayer?.p2p_avg_response_sec === undefined
          ? null
          : Math.max(0, Math.round(Number(mePlayer.p2p_avg_response_sec))),
      speedPct:
        mePlayer?.p2p_speed_pct === null || mePlayer?.p2p_speed_pct === undefined
          ? null
          : Number(mePlayer.p2p_speed_pct),
      seasonNumber: currentSeason,
      prevSeasonRatingPct:
        mePlayer?.p2p_prev_season_rating === null || mePlayer?.p2p_prev_season_rating === undefined
          ? null
          : Number(mePlayer.p2p_prev_season_rating),
      likesCount: Math.max(0, Math.floor(Number(mePlayer?.p2p_likes) || 0)),
      dislikesCount: Math.max(0, Math.floor(Number(mePlayer?.p2p_dislikes) || 0)),
      autoSleepMin: sanitizeP2PAutoSleepMin(
        mePlayer?.p2p_auto_sleep_min ?? P2P_RULES.defaultAutoSleepMin
      ),
      manualOffline: Boolean(mePlayer?.p2p_manual_offline),
    };

    return sendJson({
      ok: true,
      me: {
        userId,
        trust: myTrust,
        profile: getServerP2PTrustProfile(myTrust),
      },
      orders: formattedOrders,
      deals: formattedDeals,
      unclaimedSettlementsCount: unclaimedRes.rows.length,
    });
  }

  if (path === '/api/p2p/settings' && req.method === 'POST') {
    const body = await readJson(req, 4_000);
    if (!body) return sendJson({ ok: false, error: 'invalid_request' }, 400);

    const autoSleepMin = sanitizeP2PAutoSleepMin(body.autoSleepMin);
    const manualOffline = Boolean(body.manualOffline);

    await db.query(
      `update players
       set p2p_auto_sleep_min = $2,
           p2p_manual_offline = $3,
           updated_at = now()
       where user_id = $1`,
      [userId, autoSleepMin, manualOffline]
    );

    return sendJson({ ok: true, autoSleepMin, manualOffline });
  }

  if (path === '/api/p2p/reviews' && req.method === 'GET') {
    const rawTarget = Number(url.searchParams.get('userId') || userId);
    const targetUserId = Number.isSafeInteger(rawTarget) && rawTarget > 0 ? rawTarget : userId;

    const [playerRes, listRes] = await Promise.all([
      db.query<Record<string, any>>(
        `select user_id, display_name, username, avatar, p2p_likes, p2p_dislikes,
                p2p_trust_score, p2p_rated_deals, p2p_completion_pct, p2p_avg_response_sec
         from players where user_id = $1`,
        [targetUserId]
      ),
      db.query<Record<string, any>>(
        `select r.id, r.deal_id, r.reviewer_user_id, r.rating, r.comment, r.verified_outcome, r.created_at,
                p.display_name, p.username, p.avatar,
                d.coin_id, d.usd_total
         from p2p_reviews r
         left join players p on p.user_id = r.reviewer_user_id
         left join p2p_deals d on d.id = r.deal_id
         where r.target_user_id = $1
         order by r.created_at desc
         limit 30`,
        [targetUserId]
      ),
    ]);

    const tp = playerRes.rows[0];
    return sendJson({
      ok: true,
      targetUserId,
      targetNick: String(tp?.display_name || tp?.username || `Trader#${targetUserId}`),
      targetAvatar: String(tp?.avatar || '🥷'),
      likesCount: Math.max(0, Math.floor(Number(tp?.p2p_likes) || 0)),
      dislikesCount: Math.max(0, Math.floor(Number(tp?.p2p_dislikes) || 0)),
      reviews: listRes.rows.map((r) => {
        const revUid = Number(r.reviewer_user_id);
        return {
          id: Number(r.id),
          dealId: Number(r.deal_id),
          reviewerUserId: revUid,
          reviewerNick: String(r.display_name || r.username || `Trader#${revUid}`),
          reviewerAvatar: String(r.avatar || '🥷'),
          sentiment: Number(r.rating) >= 4 ? ('like' as const) : ('dislike' as const),
          comment: String(r.comment || ''),
          coinId: r.coin_id ? String(r.coin_id) : null,
          usdTotal: r.usd_total ? Number(r.usd_total) : null,
          createdAt: toIsoStr(r.created_at),
        };
      }),
    });
  }

  if (path === '/api/p2p/orders/create' && req.method === 'POST') {
    const body = await readJson(req, 8_000);
    if (!body) return sendJson({ ok: false, error: 'invalid_request' }, 400);

    const side = body.side === 'buy' || body.side === 'sell' ? body.side : null;
    const coinId = typeof body.coinId === 'string' ? body.coinId.trim().toUpperCase() : '';
    const qty = Number(body.qty);
    const rate = Number(body.rate);
    const methodRaw = typeof body.method === 'string' ? body.method.trim() : '';
    const method = P2P_ALLOWED_METHODS.has(methodRaw) ? methodRaw : 'СБП / Карта';

    if (
      !side ||
      !VALID_COIN_SET.has(coinId) ||
      !Number.isFinite(qty) ||
      qty <= 0 ||
      !Number.isFinite(rate) ||
      rate <= 0
    ) {
      return sendJson({ ok: false, error: 'invalid_order_params' }, 400);
    }

    const usdTotal = Number((qty * rate).toFixed(2));
    if (!Number.isFinite(usdTotal) || usdTotal < 10) {
      return sendJson({ ok: false, error: 'min_order_10_usd' }, 400);
    }

    // Prevent extreme off-market pricing / RMT wealth transfers between accounts
    const marketSnap = sharedServerMarket.getSnapshot(Date.now(), marketSecret || '');
    const liveCoin =
      marketSnap.mode === 'full' ? marketSnap.coins.find((c) => c.id === (coinId as CoinId)) : undefined;
    const marketPrice = Number(liveCoin?.price) || Number(COIN_BASES[coinId]) || 0;
    const corridor = isP2PRateWithinCorridor(rate, marketPrice);
    if (!corridor.ok) {
      return sendJson(
        {
          ok: false,
          error: 'rate_out_of_range',
          minRate: corridor.minRate,
          maxRate: corridor.maxRate,
          marketPrice,
          maxDeviationPct: Math.round(corridor.maxDeviationPct * 100),
        },
        400
      );
    }

    const todayKey = getP2PUtcDateKey();
    const safeQty = Number(qty.toFixed(6));
    const safeRate = Number(rate.toFixed(rate < 0.01 ? 6 : 4));
    const lockedUsd = side === 'buy' ? usdTotal : 0;
    const lockedCoinQty = side === 'sell' ? safeQty : 0;

    const txRes = await withTransaction(async (tx) => {
      const meRes = await tx.query<Record<string, any>>(
        `select is_banned, p2p_trust_score, p2p_rated_deals, p2p_scam_strikes,
                p2p_deals_today, p2p_deals_date, p2p_prev_season_rating
         from players where user_id = $1 for update`,
        [userId]
      );
      const mePlayer = meRes.rows[0];
      if (mePlayer?.is_banned) {
        return { ok: false as const, status: 403, body: { ok: false, error: 'account_banned' } };
      }

      const myOpenRes = await tx.query<{ id: number }>(
        `select id from p2p_orders where maker_user_id = $1 and status = 'open'`,
        [userId]
      );
      const profile = getServerP2PTrustProfile({
        ratingPct:
          mePlayer?.p2p_trust_score === null || mePlayer?.p2p_trust_score === undefined
            ? null
            : Number(mePlayer.p2p_trust_score),
        ratedDeals: Math.max(0, Math.floor(Number(mePlayer?.p2p_rated_deals) || 0)),
        scamStrikes: Math.max(0, Math.floor(Number(mePlayer?.p2p_scam_strikes) || 0)),
        prevSeasonRatingPct:
          mePlayer?.p2p_prev_season_rating === null || mePlayer?.p2p_prev_season_rating === undefined
            ? null
            : Number(mePlayer.p2p_prev_season_rating),
      });
      const dealsToday = getPlayerDealsToday(mePlayer, todayKey);

      if (myOpenRes.rows.length >= P2P_MAX_OPEN_ORDERS) {
        return {
          ok: false as const,
          status: 400,
          body: { ok: false, error: 'max_open_orders_reached', limit: P2P_MAX_OPEN_ORDERS },
        };
      }
      if (dealsToday >= profile.maxDealsPerDay) {
        return {
          ok: false as const,
          status: 400,
          body: { ok: false, error: 'daily_p2p_limit_reached', limit: profile.maxDealsPerDay },
        };
      }
      if (usdTotal > profile.maxDealUsd) {
        return {
          ok: false as const,
          status: 400,
          body: { ok: false, error: 'deal_limit_exceeded', maxDealUsd: profile.maxDealUsd },
        };
      }

      const debit = await applyP2PSaveMutation(
        userId,
        {
          balanceDelta: lockedUsd > 0 ? -lockedUsd : 0,
          coinDeltas: lockedCoinQty > 0 ? { [coinId]: -lockedCoinQty } : {},
          requireSufficient: true,
        },
        tx
      );
      if (!debit.ok) return { ok: false as const, status: 400, body: { ok: false, error: debit.error } };

      const ins = await tx.query<Record<string, any>>(
        `insert into p2p_orders
           (maker_user_id, side, coin_id, qty, rate, usd_total, method, locked_usd, locked_coin_qty, status)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'open')
         returning id, side, coin_id, qty, rate, usd_total, method, status, created_at`,
        [userId, side, coinId, safeQty, safeRate, usdTotal, method, lockedUsd, lockedCoinQty]
      );
      return {
        ok: true as const,
        order: ins.rows[0],
        debit,
      };
    });

    if (!txRes.ok) return sendJson(txRes.body, txRes.status);
    return sendJson({
      ok: true,
      order: txRes.order,
      adminRevision: txRes.debit.adminRevision,
      balanceDelta: txRes.debit.appliedBalanceDelta,
      coinDeltas: txRes.debit.appliedCoinDeltas,
      seasonP2pProfit: txRes.debit.seasonP2pProfit,
    });
  }

  if (path === '/api/p2p/orders/cancel' && req.method === 'POST') {
    const body = await readJson(req, 4_000);
    const orderId = Number(body?.orderId);
    if (!Number.isSafeInteger(orderId) || orderId <= 0) {
      return sendJson({ ok: false, error: 'invalid_order_id' }, 400);
    }

    const cancelTx = await withTransaction(async (tx) => {
      const cancelRes = await tx.query<{
        id: number;
        coin_id: string;
        locked_usd: number;
        locked_coin_qty: number;
      }>(
        `update p2p_orders
         set status = 'cancelled', updated_at = now()
         where id = $1 and maker_user_id = $2 and status = 'open'
         returning id, coin_id, locked_usd, locked_coin_qty`,
        [orderId, userId]
      );
      const cancelled = cancelRes.rows[0];
      if (!cancelled) return null;

      const refundUsd = Number(cancelled.locked_usd) || 0;
      const refundQty = Number(cancelled.locked_coin_qty) || 0;
      const coinId = String(cancelled.coin_id);

      const refund = await applyP2PSaveMutation(
        userId,
        {
          balanceDelta: refundUsd,
          coinDeltas: refundQty > 0 ? { [coinId]: refundQty } : {},
        },
        tx
      );

      await tx.query(
        `insert into p2p_settlements
           (user_id, order_id, balance_delta, coin_id, coin_delta, deals_count_delta, reason, claimed_at)
         values ($1, $2, $3, $4, $5, 0, $6, now())`,
        [userId, orderId, refundUsd, refundQty > 0 ? coinId : null, refundQty, `Отмена ордера #${orderId}`]
      );

      return refund;
    });

    if (!cancelTx) return sendJson({ ok: false, error: 'order_not_open' }, 404);

    return sendJson({
      ok: true,
      orderId,
      adminRevision: cancelTx.ok ? cancelTx.adminRevision : undefined,
      balanceDelta: cancelTx.ok ? cancelTx.appliedBalanceDelta : 0,
      coinDeltas: cancelTx.ok ? cancelTx.appliedCoinDeltas : {},
      seasonP2pProfit: cancelTx.ok ? cancelTx.seasonP2pProfit : undefined,
    });
  }

  if (path === '/api/p2p/orders/take' && req.method === 'POST') {
    const body = await readJson(req, 4_000);
    const orderId = Number(body?.orderId);
    if (!Number.isSafeInteger(orderId) || orderId <= 0) {
      return sendJson({ ok: false, error: 'invalid_order_id' }, 400);
    }

    const todayKey = getP2PUtcDateKey();
    const [takerRes, candRes] = await Promise.all([
      db.query<Record<string, any>>(
        `select user_id, display_name, username, is_banned, p2p_trust_score, p2p_rated_deals,
                p2p_scam_strikes, p2p_deals_today, p2p_deals_date, p2p_prev_season_rating
         from players where user_id = $1`,
        [userId]
      ),
      db.query<Record<string, any>>(
        `select id, maker_user_id, side, coin_id, qty, rate, usd_total, method, status
         from p2p_orders where id = $1`,
        [orderId]
      ),
    ]);
    const takerPlayer = takerRes.rows[0];
    const candidateOrder = candRes.rows[0];

    if (takerPlayer?.is_banned) return sendJson({ ok: false, error: 'account_banned' }, 403);
    if (!candidateOrder || candidateOrder.status !== 'open') {
      return sendJson({ ok: false, error: 'order_unavailable' }, 404);
    }
    if (Number(candidateOrder.maker_user_id) === userId) {
      return sendJson({ ok: false, error: 'cannot_take_own_order' }, 400);
    }

    // Protect sleeping makers from unexpected overnight deals
    const makerCheckRes = await db.query<Record<string, any>>(
      `select updated_at, p2p_auto_sleep_min, p2p_manual_offline from players where user_id = $1`,
      [Number(candidateOrder.maker_user_id)]
    );
    const makerCheck = makerCheckRes.rows[0];
    if (makerCheck) {
      const makerUpdMs = makerCheck.updated_at ? Date.parse(String(makerCheck.updated_at)) : 0;
      const makerAutoSleep = sanitizeP2PAutoSleepMin(
        makerCheck.p2p_auto_sleep_min ?? P2P_RULES.defaultAutoSleepMin
      );
      if (isP2PMakerSleeping(makerUpdMs, makerAutoSleep, Boolean(makerCheck.p2p_manual_offline))) {
        return sendJson({ ok: false, error: 'maker_sleeping' }, 400);
      }
    }

    const takerProfile = getServerP2PTrustProfile({
      ratingPct:
        takerPlayer?.p2p_trust_score === null || takerPlayer?.p2p_trust_score === undefined
          ? null
          : Number(takerPlayer.p2p_trust_score),
      ratedDeals: Math.max(0, Math.floor(Number(takerPlayer?.p2p_rated_deals) || 0)),
      scamStrikes: Math.max(0, Math.floor(Number(takerPlayer?.p2p_scam_strikes) || 0)),
      prevSeasonRatingPct:
        takerPlayer?.p2p_prev_season_rating === null || takerPlayer?.p2p_prev_season_rating === undefined
          ? null
          : Number(takerPlayer.p2p_prev_season_rating),
    });
    const takerDealsToday = getPlayerDealsToday(takerPlayer, todayKey);
    if (takerDealsToday >= takerProfile.maxDealsPerDay) {
      return sendJson({ ok: false, error: 'daily_p2p_limit_reached', limit: takerProfile.maxDealsPerDay }, 400);
    }
    if (Number(candidateOrder.usd_total) > takerProfile.maxDealUsd) {
      return sendJson({ ok: false, error: 'deal_limit_exceeded', maxDealUsd: takerProfile.maxDealUsd }, 400);
    }

    const takerNick = String(takerPlayer?.display_name || takerPlayer?.username || `Trader#${userId}`);
    const takeTx = await withTransaction(async (tx) => {
      const lockedTakerRes = await tx.query<Record<string, any>>(
        `select is_banned, p2p_trust_score, p2p_rated_deals, p2p_scam_strikes,
                p2p_deals_today, p2p_deals_date, p2p_prev_season_rating
         from players where user_id = $1 for update`,
        [userId]
      );
      const lockedTaker = lockedTakerRes.rows[0];
      if (lockedTaker?.is_banned) {
        return { ok: false as const, status: 403, body: { ok: false, error: 'account_banned' } };
      }
      const lockedTakerProfile = getServerP2PTrustProfile({
        ratingPct:
          lockedTaker?.p2p_trust_score === null || lockedTaker?.p2p_trust_score === undefined
            ? null
            : Number(lockedTaker.p2p_trust_score),
        ratedDeals: Math.max(0, Math.floor(Number(lockedTaker?.p2p_rated_deals) || 0)),
        scamStrikes: Math.max(0, Math.floor(Number(lockedTaker?.p2p_scam_strikes) || 0)),
        prevSeasonRatingPct:
          lockedTaker?.p2p_prev_season_rating === null || lockedTaker?.p2p_prev_season_rating === undefined
            ? null
            : Number(lockedTaker.p2p_prev_season_rating),
      });
      if (getPlayerDealsToday(lockedTaker, todayKey) >= lockedTakerProfile.maxDealsPerDay) {
        return {
          ok: false as const,
          status: 400,
          body: { ok: false, error: 'daily_p2p_limit_reached', limit: lockedTakerProfile.maxDealsPerDay },
        };
      }

      const lockedRes = await tx.query<Record<string, any>>(
        `update p2p_orders
         set status = 'matched', updated_at = now()
         where id = $1 and status = 'open' and maker_user_id <> $2
         returning id, maker_user_id, side, coin_id, qty, rate, usd_total, method`,
        [orderId, userId]
      );
      const lockedOrder = lockedRes.rows[0];
      if (!lockedOrder) {
        return { ok: false as const, status: 409, body: { ok: false, error: 'order_already_taken' } };
      }

      const makerUserId = Number(lockedOrder.maker_user_id);
      const makerRes = await tx.query<Record<string, any>>(
        `select p2p_trust_score, p2p_rated_deals, p2p_scam_strikes, p2p_prev_season_rating
         from players where user_id = $1`,
        [makerUserId]
      );
      const makerPlayer = makerRes.rows[0];
      const makerProfile = getServerP2PTrustProfile({
        ratingPct:
          makerPlayer?.p2p_trust_score === null || makerPlayer?.p2p_trust_score === undefined
            ? null
            : Number(makerPlayer.p2p_trust_score),
        ratedDeals: Math.max(0, Math.floor(Number(makerPlayer?.p2p_rated_deals) || 0)),
        scamStrikes: Math.max(0, Math.floor(Number(makerPlayer?.p2p_scam_strikes) || 0)),
        prevSeasonRatingPct:
          makerPlayer?.p2p_prev_season_rating === null || makerPlayer?.p2p_prev_season_rating === undefined
            ? null
            : Number(makerPlayer.p2p_prev_season_rating),
      });

      const buyerUserId = lockedOrder.side === 'sell' ? userId : makerUserId;
      const sellerUserId = lockedOrder.side === 'sell' ? makerUserId : userId;
      const expiresAtIso = new Date(Date.now() + P2P_DEAL_WINDOW_MS).toISOString();

      const dealRes = await tx.query<Record<string, any>>(
        `insert into p2p_deals
           (order_id, maker_user_id, taker_user_id, buyer_user_id, seller_user_id,
            coin_id, qty, rate, usd_total, fee_rate, method, maker_escrow_locked,
            taker_escrow_locked, status, expires_at)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, true, false, 'active', $12)
         returning *`,
        [
          Number(lockedOrder.id),
          makerUserId,
          userId,
          buyerUserId,
          sellerUserId,
          String(lockedOrder.coin_id),
          Number(lockedOrder.qty),
          Number(lockedOrder.rate),
          Number(lockedOrder.usd_total),
          makerProfile.p2pFeeRate,
          String(lockedOrder.method),
          expiresAtIso,
        ]
      );
      const deal = dealRes.rows[0];
      const dealId = Number(deal.id);

      await bumpPlayerP2PDealsToday(userId, todayKey, tx);
      await bumpPlayerP2PDealsToday(makerUserId, todayKey, tx);
      await tx.query(
        `insert into p2p_deal_messages (deal_id, sender_user_id, is_system, text)
         values ($1, $2, true, $3)`,
        [
          dealId,
          userId,
          `🤝 ${takerNick} взял ордер #${lockedOrder.id} в исполнение. Активы создателя заморожены в эскроу сервера.`,
        ]
      );

      return { ok: true as const, lockedOrder, makerUserId, deal, dealId };
    });

    if (!takeTx.ok) return sendJson(takeTx.body, takeTx.status);
    const { lockedOrder, makerUserId, deal, dealId } = takeTx;

    const sideText = lockedOrder.side === 'sell' ? 'продажу' : 'покупку';
    void notifyPlayer(
      botToken,
      makerUserId,
      `🤝 Ваш P2P-ордер #${lockedOrder.id} на ${sideText} ${lockedOrder.qty} ${lockedOrder.coin_id} ($${lockedOrder.usd_total}) взяли в исполнение!\nКонтрагент: ${takerNick}`
    );

    return sendJson({ ok: true, dealId, deal });
  }

  if (path === '/api/p2p/deals/messages' && req.method === 'GET') {
    const dealId = Number(url.searchParams.get('dealId') || 0);
    if (!Number.isSafeInteger(dealId) || dealId <= 0) {
      return sendJson({ ok: false, error: 'invalid_deal_id' }, 400);
    }
    const dealRes = await db.query<{
      id: number;
      maker_user_id: string | number;
      taker_user_id: string | number;
      status: string;
    }>(`select id, maker_user_id, taker_user_id, status from p2p_deals where id = $1`, [dealId]);
    const deal = dealRes.rows[0];
    if (!deal || (Number(deal.maker_user_id) !== userId && Number(deal.taker_user_id) !== userId)) {
      return sendJson({ ok: false, error: 'forbidden' }, 403);
    }

    const msgRes = await db.query<Record<string, any>>(
      `select m.id, m.sender_user_id, m.is_system, m.text, m.created_at,
              p.display_name, p.username, p.avatar
       from p2p_deal_messages m
       left join players p on p.user_id = m.sender_user_id
       where m.deal_id = $1
       order by m.id asc
       limit 80`,
      [dealId]
    );

    return sendJson({
      ok: true,
      dealStatus: deal.status,
      messages: msgRes.rows.map((r) => {
        const uid = Number(r.sender_user_id);
        return {
          id: Number(r.id),
          senderUserId: uid,
          senderNick: String(r.display_name || r.username || `Trader#${uid}`),
          senderAvatar: String(r.avatar || '🥷'),
          isSelf: uid === userId,
          isSystem: Boolean(r.is_system),
          text: String(r.text),
          createdAt: toIsoStr(r.created_at),
        };
      }),
    });
  }

  if (path === '/api/p2p/deals/messages' && req.method === 'POST') {
    const body = await readJson(req, 4_000);
    const dealId = Number(body?.dealId);
    const text = typeof body?.text === 'string' ? body.text.trim().slice(0, 240) : '';
    if (!Number.isSafeInteger(dealId) || dealId <= 0 || !text) {
      return sendJson({ ok: false, error: 'invalid_message' }, 400);
    }
    const dealRes = await db.query<{
      maker_user_id: string | number;
      taker_user_id: string | number;
      status: string;
    }>(`select maker_user_id, taker_user_id, status from p2p_deals where id = $1`, [dealId]);
    const deal = dealRes.rows[0];
    if (!deal || (Number(deal.maker_user_id) !== userId && Number(deal.taker_user_id) !== userId)) {
      return sendJson({ ok: false, error: 'forbidden' }, 403);
    }
    if (!['active', 'paid'].includes(String(deal.status))) {
      return sendJson({ ok: false, error: 'deal_closed' }, 400);
    }

    const ins = await db.query<Record<string, any>>(
      `insert into p2p_deal_messages (deal_id, sender_user_id, is_system, text)
       values ($1, $2, false, $3)
       returning id, sender_user_id, is_system, text, created_at`,
      [dealId, userId, text]
    );
    return sendJson({ ok: true, message: ins.rows[0] });
  }

  if (path === '/api/p2p/deals/mark-paid' && req.method === 'POST') {
    const body = await readJson(req, 4_000);
    const dealId = Number(body?.dealId);
    const attemptScam = Boolean(body?.attemptScam);
    if (!Number.isSafeInteger(dealId) || dealId <= 0) {
      return sendJson({ ok: false, error: 'invalid_deal_id' }, 400);
    }

    const dealRes = await db.query<Record<string, any>>(`select * from p2p_deals where id = $1`, [dealId]);
    const deal = dealRes.rows[0];
    if (!deal || Number(deal.taker_user_id) !== userId) {
      return sendJson({ ok: false, error: 'forbidden' }, 403);
    }
    if (deal.status !== 'active') return sendJson({ ok: false, error: 'deal_not_active' }, 400);
    if (Date.parse(String(deal.expires_at)) <= Date.now()) {
      await expireStaleP2PDealsForUser(userId);
      return sendJson({ ok: false, error: 'deal_expired' }, 400);
    }

    const takerIsBuyer = Number(deal.buyer_user_id) === userId;
    const scamCollateral = attemptScam
      ? Number(Math.max(P2P_MIN_SCAM_FINE_USD, Number(deal.usd_total) * P2P_SCAM_FINE_RATE).toFixed(2))
      : 0;

    const markPaidTx = await withTransaction(async (tx) => {
      let debitRes:
        | {
            ok: true;
            adminRevision: number;
            appliedBalanceDelta: number;
            appliedCoinDeltas: Record<string, number>;
            seasonP2pProfit?: number;
          }
        | { ok: false; error: string };

      if (!attemptScam) {
        debitRes = await applyP2PSaveMutation(
          userId,
          {
            balanceDelta: takerIsBuyer ? -Number(deal.usd_total) : 0,
            coinDeltas: takerIsBuyer ? {} : { [String(deal.coin_id)]: -Number(deal.qty) },
            requireSufficient: true,
          },
          tx
        );
        if (!debitRes.ok) return { ok: false as const, status: 400, error: debitRes.error };
      } else {
        // Lock real USD collateral up front so zero-balance alt accounts cannot collude to print dispute rewards
        debitRes = await applyP2PSaveMutation(
          userId,
          {
            balanceDelta: -scamCollateral,
            requireSufficient: true,
          },
          tx
        );
        if (!debitRes.ok) {
          return {
            ok: false as const,
            status: 400,
            error: debitRes.error === 'insufficient_balance' ? 'insufficient_scam_collateral' : debitRes.error,
            requiredCollateral: scamCollateral,
          };
        }
      }

      const stage2ExpiresAtIso = new Date(Date.now() + P2P_DEAL_WINDOW_MS).toISOString();
      const upd = await tx.query<{ id: number }>(
        `update p2p_deals
         set status = 'paid',
             taker_escrow_locked = $2,
             is_scam_attempt = $3,
             scam_collateral_usd = $4,
             payer_marked_paid_at = now(),
             expires_at = $5::timestamptz,
             updated_at = now()
         where id = $1 and status = 'active'
         returning id`,
        [dealId, !attemptScam, attemptScam, scamCollateral, stage2ExpiresAtIso]
      );
      if (upd.rows.length === 0) {
        throw new Error('P2P_CONFLICT_ALREADY_UPDATED');
      }

      await tx.query(
        `insert into p2p_deal_messages (deal_id, sender_user_id, is_system, text)
         values ($1, $2, true, $3)`,
        [
          dealId,
          userId,
          '💸 Контрагент отметил перевод средств. У создателя ордера есть 2ч, чтобы проверить перевод и отпустить эскроу.',
        ]
      );
      return { ok: true as const, debitRes };
    }).catch((err) => {
      if (err instanceof Error && err.message === 'P2P_CONFLICT_ALREADY_UPDATED') {
        return { ok: false as const, status: 409, error: 'deal_already_updated' };
      }
      throw err;
    });

    if (!markPaidTx.ok) {
      return sendJson(
        {
          ok: false,
          error: markPaidTx.error,
          ...('requiredCollateral' in markPaidTx && markPaidTx.requiredCollateral
            ? { requiredCollateral: markPaidTx.requiredCollateral }
            : {}),
        },
        markPaidTx.status
      );
    }
    const debitRes = markPaidTx.debitRes;

    void notifyPlayer(
      botToken,
      Number(deal.maker_user_id),
      `💸 По сделке #${dealId} (${deal.qty} ${deal.coin_id} / $${deal.usd_total}) контрагент отметил перевод!`
    );

    return sendJson({
      ok: true,
      dealId,
      adminRevision: debitRes.adminRevision || undefined,
      balanceDelta: debitRes.appliedBalanceDelta,
      coinDeltas: debitRes.appliedCoinDeltas,
      seasonP2pProfit: debitRes.seasonP2pProfit,
    });
  }

  if (path === '/api/p2p/deals/release' && req.method === 'POST') {
    const body = await readJson(req, 4_000);
    const dealId = Number(body?.dealId);
    if (!Number.isSafeInteger(dealId) || dealId <= 0) {
      return sendJson({ ok: false, error: 'invalid_deal_id' }, 400);
    }

    const dealRes = await db.query<Record<string, any>>(`select * from p2p_deals where id = $1`, [dealId]);
    const deal = dealRes.rows[0];
    if (!deal || Number(deal.maker_user_id) !== userId) {
      return sendJson({ ok: false, error: 'forbidden' }, 403);
    }
    if (deal.status !== 'paid') return sendJson({ ok: false, error: 'deal_not_paid' }, 400);

    const isScam = Boolean(deal.is_scam_attempt);
    const nextStatus = isScam ? 'completed_scam' : 'completed';
    const makerIsSeller = Number(deal.seller_user_id) === userId;
    const takerUserId = Number(deal.taker_user_id);
    const feeRate = Math.max(0, Math.min(0.1, Number(deal.fee_rate) || 0.015));
    const netUsd = Number((Number(deal.usd_total) * (1 - feeRate)).toFixed(2));
    const netQty = Number((Number(deal.qty) * (1 - feeRate)).toFixed(6));
    const coinId = String(deal.coin_id);

    const releaseTx = await withTransaction(async (tx) => {
      const trans = await tx.query<{ id: number }>(
        `update p2p_deals
         set status = $2, settled_at = now(), updated_at = now()
         where id = $1 and status = 'paid'
         returning id`,
        [dealId, nextStatus]
      );
      if (trans.rows.length === 0) return { ok: false as const };

      await tx.query(`update p2p_orders set status = 'completed', updated_at = now() where id = $1`, [
        Number(deal.order_id),
      ]);

      if (!isScam) {
        const makerMutation = await applyP2PSaveMutation(
          userId,
          {
            balanceDelta: makerIsSeller ? netUsd : 0,
            coinDeltas: makerIsSeller ? {} : { [coinId]: netQty },
            dealsCountDelta: 1,
          },
          tx
        );

        await tx.query(
          `insert into p2p_settlements
             (user_id, deal_id, order_id, balance_delta, coin_id, coin_delta, deals_count_delta, reason, claimed_at)
           values ($1, $2, $3, $4, $5, $6, 1, $7, now()),
                  ($8, $2, $3, $9, $10, $11, 1, $7, null)`,
          [
            userId,
            dealId,
            Number(deal.order_id),
            makerIsSeller ? netUsd : 0,
            makerIsSeller ? null : coinId,
            makerIsSeller ? 0 : netQty,
            `Сделка #${dealId} завершена`,
            takerUserId,
            makerIsSeller ? 0 : netUsd,
            makerIsSeller ? coinId : null,
            makerIsSeller ? netQty : 0,
          ]
        );

        await tx.query(
          `insert into p2p_deal_messages (deal_id, sender_user_id, is_system, text)
           values ($1, $2, true, $3)`,
          [
            dealId,
            userId,
            '✅ Эскроу отпущен! Активы успешно зачислены обеим сторонам. Рейтинг сезона обновлён.',
          ]
        );

        await recomputePlayerP2PTrust(userId, tx);
        await recomputePlayerP2PTrust(takerUserId, tx);

        return { ok: true as const, scammed: false as const, makerMutation };
      }

      const lockedCollateral = Math.max(0, Number(deal.scam_collateral_usd) || 0);
      await tx.query(
        `insert into p2p_settlements
           (user_id, deal_id, order_id, balance_delta, coin_id, coin_delta, deals_count_delta, reason)
         values ($1, $2, $3, $4, $5, $6, 1, $7)`,
        [
          takerUserId,
          dealId,
          Number(deal.order_id),
          Number(((makerIsSeller ? 0 : Number(deal.usd_total)) + lockedCollateral).toFixed(2)),
          makerIsSeller ? coinId : null,
          makerIsSeller ? Number(deal.qty) : 0,
          `Сделка #${dealId} (скам — записан страйк доверия)`,
        ]
      );
      await tx.query(
        `update players set p2p_scam_strikes = coalesce(p2p_scam_strikes, 0) + 1 where user_id = $1`,
        [takerUserId]
      );
      await recomputePlayerP2PTrust(takerUserId, tx);
      await tx.query(
        `insert into p2p_deal_messages (deal_id, sender_user_id, is_system, text)
         values ($1, $2, true, $3)`,
        [
          dealId,
          userId,
          '🚨 КИДОК! Перевод оказался фейком — вы отпустили эскроу без проверки. Нарушителю выдан страйк доверия, вы можете оставить 1★ жалобу!',
        ]
      );
      return { ok: true as const, scammed: true as const };
    });

    if (!releaseTx.ok) return sendJson({ ok: false, error: 'deal_already_settled' }, 409);

    if (!releaseTx.scammed) {
      void notifyPlayer(
        botToken,
        takerUserId,
        `✅ P2P-сделка #${dealId} завершена! Ваша часть (${makerIsSeller ? `${netQty} ${coinId}` : `$${netUsd}`}) зачислена.`
      );
      const mm = releaseTx.makerMutation;
      return sendJson({
        ok: true,
        status: 'completed',
        scammed: false,
        adminRevision: mm.ok ? mm.adminRevision : undefined,
        balanceDelta: mm.ok ? mm.appliedBalanceDelta : 0,
        coinDeltas: mm.ok ? mm.appliedCoinDeltas : {},
        seasonP2pProfit: mm.ok ? mm.seasonP2pProfit : undefined,
        dealsCountDelta: 1,
      });
    }

    return sendJson({
      ok: true,
      status: 'completed_scam',
      scammed: true,
      balanceDelta: 0,
      coinDeltas: {},
    });
  }

  if (path === '/api/p2p/deals/dispute' && req.method === 'POST') {
    const body = await readJson(req, 4_000);
    const dealId = Number(body?.dealId);
    if (!Number.isSafeInteger(dealId) || dealId <= 0) {
      return sendJson({ ok: false, error: 'invalid_deal_id' }, 400);
    }

    const dealRes = await db.query<Record<string, any>>(`select * from p2p_deals where id = $1`, [dealId]);
    const deal = dealRes.rows[0];
    if (!deal || (Number(deal.maker_user_id) !== userId && Number(deal.taker_user_id) !== userId)) {
      return sendJson({ ok: false, error: 'forbidden' }, 403);
    }

    if (deal.status === 'active') {
      if (Date.parse(String(deal.expires_at)) > Date.now()) {
        return sendJson({ ok: false, error: 'deal_not_expired_yet' }, 400);
      }
      await expireStaleP2PDealsForUser(userId);
      return sendJson({ ok: true, status: 'expired' });
    }

    if (deal.status === 'paid' && Date.parse(String(deal.expires_at)) <= Date.now()) {
      await expireStaleP2PDealsForUser(userId);
      return sendJson({ ok: true, status: 'expired' });
    }

    if (deal.status !== 'paid' || Number(deal.maker_user_id) !== userId) {
      return sendJson({ ok: false, error: 'dispute_not_allowed' }, 400);
    }

    if (!deal.is_scam_attempt) {
      await db.query(
        `insert into p2p_deal_messages (deal_id, sender_user_id, is_system, text)
         values ($1, $2, true, $3)`,
        [
          dealId,
          userId,
          '✅ Проверка сервера пройдена: активы контрагента реально заморожены в эскроу! Сделка честная — можно безопасно подтвердить отпуск.',
        ]
      );
      return sendJson({ ok: true, verifiedHonest: true, status: 'paid' });
    }

    const makerIsBuyer = Number(deal.buyer_user_id) === userId;
    const takerUserId = Number(deal.taker_user_id);
    const lockedCollateral = Math.max(0, Number(deal.scam_collateral_usd) || 0);
    const fineUsd = Math.max(P2P_MIN_SCAM_FINE_USD, lockedCollateral);
    // Reward is funded strictly out of the scammer's pre-locked collateral (50% to maker, 50% burned)
    const rewardUsd = Number((lockedCollateral * 0.5).toFixed(2));
    const coinId = String(deal.coin_id);

    const disputeTx = await withTransaction(async (tx) => {
      const trans = await tx.query<{ id: number }>(
        `update p2p_deals
         set status = 'disputed_scam_caught', settled_at = now(), updated_at = now()
         where id = $1 and status = 'paid'
         returning id`,
        [dealId]
      );
      if (trans.rows.length === 0) return { ok: false as const };

      await tx.query(`update p2p_orders set status = 'cancelled', updated_at = now() where id = $1`, [
        Number(deal.order_id),
      ]);

      const makerRefund = await applyP2PSaveMutation(
        userId,
        {
          balanceDelta: (makerIsBuyer ? Number(deal.usd_total) : 0) + rewardUsd,
          coinDeltas: makerIsBuyer ? {} : { [coinId]: Number(deal.qty) },
        },
        tx
      );

      await tx.query(
        `insert into p2p_settlements
           (user_id, deal_id, order_id, balance_delta, coin_id, coin_delta, deals_count_delta, reason, claimed_at)
         values ($1, $2, $3, $4, $5, $6, 0, $7, now()),
                ($8, $2, $3, 0, null, 0, 0, $9, now())`,
        [
          userId,
          dealId,
          Number(deal.order_id),
          (makerIsBuyer ? Number(deal.usd_total) : 0) + rewardUsd,
          makerIsBuyer ? null : coinId,
          makerIsBuyer ? 0 : Number(deal.qty),
          `Кидала пойман по сделке #${dealId} (+$${rewardUsd} компенсация из залога)`,
          takerUserId,
          `Залог $${fineUsd} списан как штраф за попытку кидка по сделке #${dealId}`,
        ]
      );

      await tx.query(
        `update players set p2p_scam_strikes = coalesce(p2p_scam_strikes, 0) + 1 where user_id = $1`,
        [takerUserId]
      );
      await tx.query(
        `insert into p2p_reviews
           (deal_id, reviewer_user_id, target_user_id, rating, is_scam_flag, weight, comment, verified_outcome)
         values ($1, $2, $3, 1, true, 1.5, 'Попытка фейк-перевода (выявлено сервером)', 'disputed_scam_caught')
         on conflict (deal_id, reviewer_user_id) do nothing`,
        [dealId, userId, takerUserId]
      );
      await recomputePlayerP2PTrust(takerUserId, tx);
      await tx.query(
        `insert into p2p_deal_messages (deal_id, sender_user_id, is_system, text)
         values ($1, $2, true, $3)`,
        [
          dealId,
          userId,
          `🛡️ СКАМ ВЫЯВЛЕН! Эскроу возвращён создателю ордера + компенсация $${rewardUsd}. Кидала оштрафован на $${fineUsd} и получил страйк доверия.`,
        ]
      );

      return { ok: true as const, makerRefund };
    });

    if (!disputeTx.ok) return sendJson({ ok: false, error: 'deal_already_settled' }, 409);

    const mr = disputeTx.makerRefund;
    return sendJson({
      ok: true,
      status: 'disputed_scam_caught',
      scamCaught: true,
      rewardUsd,
      adminRevision: mr.ok ? mr.adminRevision : undefined,
      balanceDelta: mr.ok ? mr.appliedBalanceDelta : 0,
      coinDeltas: mr.ok ? mr.appliedCoinDeltas : {},
      seasonP2pProfit: mr.ok ? mr.seasonP2pProfit : undefined,
    });
  }

  if (path === '/api/p2p/reviews/submit' && req.method === 'POST') {
    const body = await readJson(req, 4_000);
    const dealId = Number(body?.dealId);
    const rawSentiment = body?.sentiment === 'dislike' ? 'dislike' : body?.sentiment === 'like' ? 'like' : null;
    const rawRating = Math.round(Number(body?.rating) || 0);
    const comment = typeof body?.comment === 'string' ? body.comment.trim().slice(0, 120) : '';
    const isLike = rawSentiment ? rawSentiment === 'like' : rawRating >= 4;
    const storedRating = isLike ? 5 : 1;

    if (!Number.isSafeInteger(dealId) || dealId <= 0 || (!rawSentiment && (rawRating < 1 || rawRating > 5))) {
      return sendJson({ ok: false, error: 'invalid_review' }, 400);
    }

    const dealRes = await db.query<{
      id: number;
      maker_user_id: string | number;
      taker_user_id: string | number;
      status: string;
    }>(`select id, maker_user_id, taker_user_id, status from p2p_deals where id = $1`, [dealId]);
    const deal = dealRes.rows[0];
    if (!deal || (Number(deal.maker_user_id) !== userId && Number(deal.taker_user_id) !== userId)) {
      return sendJson({ ok: false, error: 'forbidden' }, 403);
    }

    const makerId = Number(deal.maker_user_id);
    const takerId = Number(deal.taker_user_id);
    const targetUserId = userId === makerId ? takerId : makerId;
    const st = String(deal.status);

    let verifiedOutcome = 'completed_honest';
    let isScamFlag = false;

    if (st === 'completed') {
      verifiedOutcome = 'completed_honest';
    } else if (st === 'expired') {
      verifiedOutcome = 'expired_ghost';
    } else if (st === 'completed_scam' || st === 'disputed_scam_caught') {
      if (userId !== makerId) return sendJson({ ok: false, error: 'scammer_cannot_review_victim' }, 400);
      verifiedOutcome = st;
      isScamFlag = true;
    } else {
      return sendJson({ ok: false, error: 'deal_not_finished' }, 400);
    }

    try {
      await db.query(
        `insert into p2p_reviews
           (deal_id, reviewer_user_id, target_user_id, rating, is_scam_flag, weight, comment, verified_outcome)
         values ($1, $2, $3, $4, $5, 1, $6, $7)`,
        [
          dealId,
          userId,
          targetUserId,
          storedRating,
          isScamFlag,
          comment,
          verifiedOutcome,
        ]
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('23505') || msg.toLowerCase().includes('unique')) {
        return sendJson({ ok: false, error: 'already_reviewed' }, 409);
      }
      throw err;
    }

    // Cosmetic review only: refreshes like/dislike counts without altering objective seasonal trust %
    const targetTrust = await recomputePlayerP2PTrust(targetUserId);
    return sendJson({ ok: true, targetUserId, targetTrust });
  }

  if (path === '/api/p2p/settlements/claim' && req.method === 'POST') {
    const claimTx = await withTransaction(async (tx) => {
      const claimedRes = await tx.query<{
        id: string | number;
        balance_delta: number;
        coin_id: string | null;
        coin_delta: number;
        deals_count_delta: number;
        reason: string;
      }>(
        `update p2p_settlements
         set claimed_at = now()
         where id in (
           select id from p2p_settlements
           where user_id = $1 and claimed_at is null
           order by id asc
           limit 50
         )
           and user_id = $1
           and claimed_at is null
         returning id, balance_delta, coin_id, coin_delta, deals_count_delta, reason`,
        [userId]
      );
      const claimed = claimedRes.rows;
      if (claimed.length === 0) return null;

      let totalBal = 0;
      let totalDeals = 0;
      const coinDeltas: Record<string, number> = {};
      const reasons: string[] = [];

      for (const r of claimed) {
        totalBal += Number(r.balance_delta) || 0;
        totalDeals += Math.max(0, Math.floor(Number(r.deals_count_delta) || 0));
        if (typeof r.coin_id === 'string' && VALID_COIN_SET.has(r.coin_id) && Number(r.coin_delta)) {
          coinDeltas[r.coin_id] = Number(((coinDeltas[r.coin_id] || 0) + Number(r.coin_delta)).toFixed(6));
        }
        if (typeof r.reason === 'string' && r.reason) reasons.push(r.reason);
      }

      const mutation = await applyP2PSaveMutation(
        userId,
        {
          balanceDelta: Number(totalBal.toFixed(2)),
          coinDeltas,
          dealsCountDelta: totalDeals,
        },
        tx
      );
      return { claimedCount: claimed.length, totalDeals, reasons, mutation };
    });

    if (!claimTx) {
      return sendJson({ ok: true, claimedCount: 0, balanceDelta: 0, coinDeltas: {}, dealsCountDelta: 0 });
    }

    return sendJson({
      ok: true,
      claimedCount: claimTx.claimedCount,
      adminRevision: claimTx.mutation.ok ? claimTx.mutation.adminRevision : undefined,
      balanceDelta: claimTx.mutation.ok ? claimTx.mutation.appliedBalanceDelta : 0,
      coinDeltas: claimTx.mutation.ok ? claimTx.mutation.appliedCoinDeltas : {},
      seasonP2pProfit: claimTx.mutation.ok ? claimTx.mutation.seasonP2pProfit : undefined,
      dealsCountDelta: claimTx.totalDeals,
      reasons: claimTx.reasons,
    });
  }

  return null;
}
