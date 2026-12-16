import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { db, withTransaction, type DbAdapter } from './db';
import {
  DEV_MODE,
  signBridgeToken,
  signToken,
  validateInitData,
  verifyBridgeToken,
  type PlayerIdentity,
} from './auth';
import { INITIAL_COINS, SEASON_DAYS, SEASON_EPOCH_MS } from '../src/data/gameData';
import { sanitizeAndVerifySync, VALID_COIN_IDS } from '../src/core/antiCheat';
import { normalizeTrafficSourceTag } from '../src/core/attribution';
import { getDonateSku } from '../src/core/donate';
import { applyCommand } from '../src/core/commands';
import { hydrateState, type SavedCoin } from '../src/core/save';
import {
  AD_REWARD_CONFIG,
  getSkuRubPrice,
  getUtcDateKey,
  isValidPromoCode,
  normalizePromoCode,
} from '../src/core/promosAndAds';
import type { GameState } from '../src/types/game';
import { getMaxFocus } from '../src/utils/gameEngine';
import {
  calculateSeasonalP2PTrust,
  getP2PTrustProfile,
  isP2PMakerSleeping,
  P2P_RULES,
  sanitizeP2PAutoSleepMin,
} from '../src/core/p2pTrust';
import { sanitizeWebDisplayName, normalizeWebEmail, isValidWebEmail } from './webAuthAndPaddle';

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

const APK_OAUTH_REDIRECT = 'com.cryptobomzh.game://auth-callback';

let cachedBotUsername = (process.env.TELEGRAM_BOT_USERNAME || '').trim().replace(/^@/, '');

export function generateReferralCode(seed: number, attempt = 0): string {
  const mixed = Math.abs((seed * 2654435761 + attempt * 1013904223) >>> 0);
  const tail = mixed.toString(36).toUpperCase().padStart(6, '0').slice(0, 6);
  const checksum = ((seed + attempt * 7) % 36).toString(36).toUpperCase();
  return `CB${tail}${checksum}`;
}

export function normalizeReferralCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function sha256Hex(raw: string): string {
  return createHash('sha256').update(raw, 'utf8').digest('hex');
}

function generateAuthLinkCode(): string {
  return randomBytes(18).toString('base64url');
}

export async function resolveTelegramBotUsername(botToken: string): Promise<string> {
  if (cachedBotUsername) return cachedBotUsername;
  if (!botToken) return '';
  try {
    const res = await fetch(`https://api.telegram.org/bot${botToken}/getMe`, {
      signal: AbortSignal.timeout(5_000),
    });
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      result?: { username?: unknown };
    } | null;
    if (res.ok && data?.ok && typeof data.result?.username === 'string') {
      cachedBotUsername = data.result.username.trim().replace(/^@/, '');
      return cachedBotUsername;
    }
  } catch {
    // ignore transient lookup failures
  }
  return '';
}

export async function approveTelegramAuthLinkFromWebhook(params: {
  rawCode: string;
  tgUserId: number;
  username: string;
  displayName: string;
  startParam?: string;
}): Promise<{ ok: boolean; status: 'approved' | 'expired' | 'invalid' }> {
  const code = params.rawCode.trim();
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(code)) {
    return { ok: false, status: 'invalid' };
  }
  const codeHash = sha256Hex(code);
  const res = await db.query<{ code_hash: string }>(
    `update telegram_auth_links
     set status = 'approved',
         tg_user_id = $2,
         tg_username = $3,
         tg_display_name = $4,
         start_param = coalesce(nullif($5, ''), start_param)
     where code_hash = $1
       and status = 'pending'
       and expires_at > now()
     returning code_hash`,
    [
      codeHash,
      params.tgUserId,
      params.username.slice(0, 64),
      params.displayName.slice(0, 128),
      (params.startParam || '').slice(0, 80),
    ]
  );
  if (res.rows.length === 0) {
    const existingRes = await db.query<{ status: string; tg_user_id: string | number | null }>(
      `select status, tg_user_id from telegram_auth_links
       where code_hash = $1 and expires_at > now()
       limit 1`,
      [codeHash]
    );
    const existing = existingRes.rows[0];
    if (existing && existing.status === 'approved' && Number(existing.tg_user_id) === params.tgUserId) {
      return { ok: true, status: 'approved' };
    }
    return { ok: false, status: 'expired' };
  }
  return { ok: true, status: 'approved' };
}

function getCurrentSeasonNum(): number {
  return Math.floor(Math.max(0, Date.now() - Date.UTC(2026, 10, 16, 0, 0, 0)) / (21 * 86_400_000)) + 1;
}

async function issueTelegramPlayerSession(
  identity: PlayerIdentity,
  isAdminUser: (uid: number | null) => boolean
): Promise<
  | {
      ok: true;
      token: string;
      user: { id: number; username: string; displayName: string };
      referralCode: string;
      nicknameChanges: number;
      nicknameChangesLeft: number;
      isNewAccount: boolean;
      isAdmin: boolean;
      mode: 'dev' | 'prod';
    }
  | { ok: false; reason: string }
> {
  const incomingSource = normalizeTrafficSourceTag(identity.startParam || '');
  const authSeasonNum = getCurrentSeasonNum();

  const prevRes = await db.query<{
    display_name: string | null;
    nickname_changes: number | null;
    referral_code: string | null;
    is_banned: boolean;
    cheat_reason: string | null;
  }>(
    `select display_name, nickname_changes, referral_code, is_banned, cheat_reason
     from players where user_id = $1`,
    [identity.id]
  );
  const prev = prevRes.rows[0] || null;
  if (prev?.is_banned) {
    return { ok: false, reason: prev.cheat_reason || 'integrity_violation' };
  }

  const isNewAccount = !prev;
  const nicknameChanges = Math.max(0, Math.min(1, Math.trunc(Number(prev?.nickname_changes) || 0)));
  const effectiveDisplayName =
    nicknameChanges > 0 && typeof prev?.display_name === 'string' && prev.display_name.trim()
      ? prev.display_name.trim()
      : identity.displayName;
  const referralCode =
    typeof prev?.referral_code === 'string' && prev.referral_code
      ? prev.referral_code
      : generateReferralCode(identity.id, 0);

  const upRes = await db.query<{
    is_banned: boolean;
    cheat_reason: string | null;
    display_name: string;
    nickname_changes: number;
    referral_code: string | null;
  }>(
    `insert into players (user_id, username, display_name, referral_code, traffic_source, season_number)
     values ($1, $2, $3, $4, $5, $6)
     on conflict (user_id) do update set
       username = excluded.username,
       display_name = case
         when players.nickname_changes > 0 then players.display_name
         else excluded.display_name
       end,
       referral_code = coalesce(players.referral_code, excluded.referral_code),
       traffic_source = coalesce(nullif(players.traffic_source, ''), excluded.traffic_source),
       updated_at = now()
     returning is_banned, cheat_reason, display_name, nickname_changes, referral_code`,
    [
      identity.id,
      identity.username,
      effectiveDisplayName,
      referralCode,
      incomingSource,
      authSeasonNum,
    ]
  );
  const row = upRes.rows[0];
  if (row?.is_banned) {
    return { ok: false, reason: row.cheat_reason || 'integrity_violation' };
  }

  const finalChanges = Math.max(0, Math.min(1, Math.trunc(Number(row?.nickname_changes) || 0)));
  const finalName = row?.display_name || effectiveDisplayName;
  const finalRefCode = row?.referral_code || referralCode;

  return {
    ok: true,
    token: signToken(identity.id),
    user: { id: identity.id, username: identity.username, displayName: finalName },
    referralCode: finalRefCode,
    nicknameChanges: finalChanges,
    nicknameChangesLeft: Math.max(0, 1 - finalChanges),
    isNewAccount,
    isAdmin: isAdminUser(identity.id),
    mode: DEV_MODE ? 'dev' : 'prod',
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
    `select state, coins from saves where user_id = $1`,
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
  }>(
    `select id, order_id, maker_user_id, taker_user_id, buyer_user_id, coin_id, qty, usd_total,
            status, taker_escrow_locked, is_scam_attempt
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

interface FcmServiceAccount {
  project_id: string;
  client_email: string;
  private_key: string;
}

let cachedFcmAccount: FcmServiceAccount | null | undefined;
let cachedFcmToken: { token: string; expiresAt: number } | null = null;

function getFcmServiceAccount(): FcmServiceAccount | null {
  if (cachedFcmAccount !== undefined) return cachedFcmAccount;
  const raw = (process.env.FCM_SERVICE_ACCOUNT_JSON || '').trim();
  if (!raw) {
    cachedFcmAccount = null;
    return null;
  }
  try {
    const parsed = JSON.parse(raw) as Partial<FcmServiceAccount>;
    if (
      typeof parsed.project_id === 'string' &&
      typeof parsed.client_email === 'string' &&
      typeof parsed.private_key === 'string' &&
      parsed.project_id &&
      parsed.client_email &&
      parsed.private_key.includes('PRIVATE KEY')
    ) {
      cachedFcmAccount = {
        project_id: parsed.project_id,
        client_email: parsed.client_email,
        private_key: parsed.private_key.replace(/\\n/g, '\n'),
      };
      return cachedFcmAccount;
    }
  } catch {
    // ignore malformed FCM JSON
  }
  cachedFcmAccount = null;
  return null;
}

function base64UrlEncodeBytes(bytes: Uint8Array): string {
  return Buffer.from(bytes)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function pemToArrayBuffer(pem: string): ArrayBuffer {
  const b64 = pem
    .replace(/-----BEGIN [^-]+-----/g, '')
    .replace(/-----END [^-]+-----/g, '')
    .replace(/\s+/g, '');
  const buf = Buffer.from(b64, 'base64');
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
}

async function getFcmAccessToken(sa: FcmServiceAccount): Promise<string | null> {
  const now = Date.now();
  if (cachedFcmToken && cachedFcmToken.expiresAt - 60_000 > now) {
    return cachedFcmToken.token;
  }
  try {
    const nowSec = Math.floor(now / 1000);
    const enc = new TextEncoder();
    const header = base64UrlEncodeBytes(enc.encode(JSON.stringify({ alg: 'RS256', typ: 'JWT' })));
    const claim = base64UrlEncodeBytes(
      enc.encode(
        JSON.stringify({
          iss: sa.client_email,
          scope: 'https://www.googleapis.com/auth/firebase.messaging',
          aud: 'https://oauth2.googleapis.com/token',
          iat: nowSec,
          exp: nowSec + 3500,
        })
      )
    );
    const unsigned = `${header}.${claim}`;
    const key = await crypto.subtle.importKey(
      'pkcs8',
      pemToArrayBuffer(sa.private_key),
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['sign']
    );
    const sig = new Uint8Array(
      await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, enc.encode(unsigned))
    );
    const jwt = `${unsigned}.${base64UrlEncodeBytes(sig)}`;
    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      signal: AbortSignal.timeout(6_000),
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion: jwt,
      }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { access_token?: string; expires_in?: number };
    if (!data.access_token) return null;
    cachedFcmToken = {
      token: data.access_token,
      expiresAt: now + Math.max(300, Number(data.expires_in) || 3500) * 1000,
    };
    return data.access_token;
  } catch {
    return null;
  }
}

function inferNotificationMeta(text: string): { category: string; title: string } {
  const lower = text.toLowerCase();
  if (lower.includes('p2p') || lower.includes('сделк') || lower.includes('ордер')) {
    return { category: 'p2p', title: 'CryptoHobo · P2P сделка' };
  }
  if (lower.includes('клан') || lower.includes('приглаш')) {
    return { category: 'clan', title: 'CryptoHobo · Клан' };
  }
  if (lower.includes('мафи') || lower.includes('морск') || lower.includes('гонк')) {
    return { category: 'minigame', title: 'CryptoHobo · Мини-игры' };
  }
  if (lower.includes('личн') || lower.includes('сообщен')) {
    return { category: 'dm', title: 'CryptoHobo · Сообщение' };
  }
  return { category: 'general', title: 'CryptoHobo' };
}

async function sendFcmPushToPlayer(
  targetUserId: number,
  title: string,
  body: string,
  category: string
): Promise<boolean> {
  const sa = getFcmServiceAccount();
  if (!sa) return false;
  try {
    const tokensRes = await db.query<{ token: string }>(
      `select token from player_device_tokens where user_id = $1 order by updated_at desc limit 5`,
      [targetUserId]
    );
    if (tokensRes.rows.length === 0) return false;
    const accessToken = await getFcmAccessToken(sa);
    if (!accessToken) return false;
    let deliveredAny = false;
    for (const row of tokensRes.rows) {
      const fcmRes = await fetch(
        `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(sa.project_id)}/messages:send`,
        {
          method: 'POST',
          signal: AbortSignal.timeout(6_000),
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({
            message: {
              token: row.token,
              notification: { title: title.slice(0, 80), body: body.slice(0, 240) },
              android: {
                priority: 'HIGH',
                notification: { channel_id: 'gameplay_alerts' },
              },
              data: { category },
            },
          }),
        }
      );
      if (fcmRes.ok) {
        deliveredAny = true;
      } else if (fcmRes.status === 404 || fcmRes.status === 410) {
        await db
          .query(`delete from player_device_tokens where token = $1`, [row.token])
          .catch(() => null);
      }
    }
    return deliveredAny;
  } catch {
    return false;
  }
}

export async function notifyPlayerViaTelegramBot(
  botToken: string,
  targetUserId: number,
  text: string,
  options?: { category?: string; title?: string }
): Promise<void> {
  if (!Number.isSafeInteger(targetUserId) || targetUserId <= 0) {
    return;
  }
  const cleanBody = String(text || '').trim().slice(0, 900);
  if (!cleanBody) return;

  try {
    const pref = await db.query<{ tg_notifications_enabled: boolean | null }>(
      `select tg_notifications_enabled from players where user_id = $1`,
      [targetUserId]
    );
    if (pref.rows[0] && pref.rows[0].tg_notifications_enabled === false) return;

    const inferred = inferNotificationMeta(cleanBody);
    const category = options?.category || inferred.category;
    const title = (options?.title || inferred.title).slice(0, 80);

    // 1. Always enqueue into player_notifications for Android APK / Web delivery
    const fcmDelivered = await sendFcmPushToPlayer(targetUserId, title, cleanBody, category);
    await db
      .query(
        `insert into player_notifications (user_id, category, title, body, delivered_at)
         values ($1, $2, $3, $4, $5)`,
        [targetUserId, category, title, cleanBody, fcmDelivered ? new Date().toISOString() : null]
      )
      .catch(() => null);

    // 2. Telegram Bot delivery for real Telegram user IDs (< 9T web account range)
    if (botToken && targetUserId < 9_000_000_000_000) {
      await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
        method: 'POST',
        signal: AbortSignal.timeout(6_000),
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: targetUserId, text: cleanBody }),
      });
    }
  } catch {
    // ignore notification delivery errors
  }
}

function isAllowedOAuthRedirect(rawUrl: string, allowedOrigins: string[]): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  if (trimmed === APK_OAUTH_REDIRECT) return true;
  try {
    const parsed = new URL(trimmed);
    const origin = parsed.origin;
    if (
      origin === 'http://localhost:3000' ||
      origin === 'http://localhost:5173' ||
      origin === 'https://localhost' ||
      origin === 'http://localhost' ||
      origin === 'capacitor://localhost'
    ) {
      return true;
    }
    return allowedOrigins.includes(origin);
  } catch {
    return false;
  }
}

function toIsoStr(val: unknown): string {
  if (!val) return '';
  if (val instanceof Date) return val.toISOString();
  return String(val);
}

export interface ExtraRoutesContext {
  req: Request;
  path: string;
  url: URL;
  origin: string | null;
  sendJson: (data: unknown, status?: number) => Response;
  readJson: (req: Request, maxBytes: number) => Promise<Record<string, unknown> | null>;
  authUserId: (req: Request) => number | null;
  isAdminUser: (uid: number | null) => boolean;
  botToken: string;
  webhookSecret?: string;
  allowedOrigins: string[];
  publicBaseUrl: string;
  googleClientId: string;
  googleClientSecret: string;
}

export async function handleExtraRoutes(ctx: ExtraRoutesContext): Promise<Response | null> {
  const {
    req,
    path,
    url,
    sendJson,
    readJson,
    authUserId,
    isAdminUser,
    botToken,
    webhookSecret = '',
    allowedOrigins,
    publicBaseUrl,
    googleClientId,
    googleClientSecret,
  } = ctx;

  // --- Auth providers discovery -------------------------------------------
  if (path === '/api/auth/providers' && req.method === 'GET') {
    const tgUser = await resolveTelegramBotUsername(botToken);
    return sendJson({
      ok: true,
      email: true,
      google: Boolean(googleClientId && googleClientSecret),
      telegram: Boolean(tgUser || cachedBotUsername),
    });
  }

  // --- APK / Mobile Phone Notifications (Inbox + FCM device token) --------
  if (path === '/api/notifications/inbox' && req.method === 'GET') {
    const uid = authUserId(req);
    if (!uid) return sendJson({ error: 'unauthorized' }, 401);
    const res = await db.query<{
      id: number;
      category: string;
      title: string;
      body: string;
      created_at: string;
    }>(
      `select id, category, title, body, created_at
       from player_notifications
       where user_id = $1 and delivered_at is null
         and created_at >= now() - interval '7 days'
       order by id asc
       limit 20`,
      [uid]
    );
    return sendJson({
      ok: true,
      items: res.rows.map((r) => ({
        id: Number(r.id),
        category: String(r.category || 'general'),
        title: String(r.title || 'CryptoHobo'),
        body: String(r.body || ''),
        createdAt: toIsoStr(r.created_at),
      })),
    });
  }

  if (path === '/api/notifications/ack' && req.method === 'POST') {
    const uid = authUserId(req);
    if (!uid) return sendJson({ error: 'unauthorized' }, 401);
    const body = await readJson(req, 4_000);
    const rawIds = Array.isArray(body?.ids) ? body.ids : [];
    const ids = rawIds
      .map((v) => Math.trunc(Number(v)))
      .filter((n) => Number.isSafeInteger(n) && n > 0)
      .slice(0, 50);
    if (ids.length > 0) {
      await db.query(
        `update player_notifications
         set delivered_at = now()
         where user_id = $1 and delivered_at is null and id = any($2::bigint[])`,
        [uid, ids]
      );
    }
    return sendJson({ ok: true, acked: ids.length });
  }

  if (path === '/api/notifications/device-token' && req.method === 'POST') {
    const uid = authUserId(req);
    if (!uid) return sendJson({ error: 'unauthorized' }, 401);
    const body = await readJson(req, 4_000);
    const token = typeof body?.token === 'string' ? body.token.trim() : '';
    const platformRaw = typeof body?.platform === 'string' ? body.platform.trim().toLowerCase() : 'android';
    const platform = platformRaw === 'ios' || platformRaw === 'web' ? platformRaw : 'android';
    if (!token || token.length < 20 || token.length > 512) {
      return sendJson({ ok: false, error: 'invalid_token' }, 400);
    }
    await db.query(
      `insert into player_device_tokens (user_id, token, platform, updated_at)
       values ($1, $2, $3, now())
       on conflict (token) do update
         set user_id = excluded.user_id,
             platform = excluded.platform,
             updated_at = now()`,
      [uid, token, platform]
    );
    return sendJson({ ok: true });
  }

  if (path === '/api/notifications/device-token' && req.method === 'DELETE') {
    const uid = authUserId(req);
    if (!uid) return sendJson({ error: 'unauthorized' }, 401);
    const body = (await readJson(req, 4_000)) || {};
    const token = typeof body.token === 'string' ? body.token.trim() : '';
    if (token) {
      await db.query(
        `delete from player_device_tokens where user_id = $1 and token = $2`,
        [uid, token]
      );
    } else {
      await db.query(`delete from player_device_tokens where user_id = $1`, [uid]);
    }
    return sendJson({ ok: true });
  }

  // --- In-app Account & Cloud Data Deletion (Google Play compliant) -------
  if (path === '/api/account/delete' && req.method === 'POST') {
    const uid = authUserId(req);
    if (!uid) return sendJson({ ok: false, error: 'unauthorized' }, 401);
    const body = await readJson(req, 2_000);
    if (body?.confirm !== 'DELETE') {
      return sendJson({ ok: false, error: 'confirm_required' }, 400);
    }

    const clanRoleRank: Record<string, number> = {
      leader: 5,
      deputy: 4,
      officer: 3,
      veteran: 2,
      member: 1,
    };
    const normRole = (raw: unknown): string =>
      raw === 'deputy' || raw === 'officer' || raw === 'veteran' || raw === 'member' ? raw : 'member';

    let deleted = false;
    await withTransaction(async (tx) => {
      const [playerRes, webAccRes] = await Promise.all([
        tx.query<{ syndicate_tag: string | null }>(
          `select syndicate_tag from players where user_id = $1 for update`,
          [uid]
        ),
        tx.query<{ email: string | null }>(`select email from web_accounts where user_id = $1`, [uid]),
      ]);
      const pRow = playerRes.rows[0];
      if (!pRow) return;

      const prevTag = String(pRow.syndicate_tag || '')
        .trim()
        .toUpperCase()
        .slice(0, 4);
      if (prevTag) {
        const cRes = await tx.query<{ founder_user_id: string | null; member_roles: unknown }>(
          `select founder_user_id, member_roles from clans where tag = $1`,
          [prevTag]
        );
        const clanRow = cRes.rows[0];
        if (clanRow) {
          const isFounder = String(clanRow.founder_user_id || '') === String(uid);
          const nextRoles =
            clanRow.member_roles &&
            typeof clanRow.member_roles === 'object' &&
            !Array.isArray(clanRow.member_roles)
              ? { ...(clanRow.member_roles as Record<string, unknown>) }
              : {};
          delete nextRoles[String(uid)];
          if (isFounder) {
            const others = await tx.query<{
              user_id: string;
              display_name: string | null;
              season_points: number;
              net_worth: number;
              clan_joined_at: string | null;
              created_at: string | null;
            }>(
              `select user_id, display_name, season_points, net_worth, clan_joined_at, created_at
               from players
               where syndicate_tag = $1 and user_id <> $2 and is_banned = false`,
              [prevTag, uid]
            );
            if (others.rows.length === 0) {
              await tx.query(`delete from chat_messages where channel = 'clan' and clan_tag = $1`, [prevTag]);
              await tx.query(`delete from clan_invites where clan_tag = $1`, [prevTag]);
              await tx.query(`delete from clans where tag = $1`, [prevTag]);
            } else {
              const candidates = others.rows.map((cand) => {
                const roleId = normRole(nextRoles[String(cand.user_id)]);
                const rank = clanRoleRank[roleId] || 1;
                const joinedIso = cand.clan_joined_at || cand.created_at || '9999-12-31T00:00:00.000Z';
                const joinedMs = Number.isFinite(Date.parse(String(joinedIso)))
                  ? Date.parse(String(joinedIso))
                  : Number.MAX_SAFE_INTEGER;
                return { ...cand, rank, joinedMs };
              });
              candidates.sort(
                (a, b) =>
                  b.rank - a.rank ||
                  a.joinedMs - b.joinedMs ||
                  Number(b.season_points || 0) - Number(a.season_points || 0) ||
                  Number(b.net_worth || 0) - Number(a.net_worth || 0)
              );
              const successor = candidates[0];
              delete nextRoles[String(successor.user_id)];
              await tx.query(
                `update clans set founder_user_id = $2, founder_name = $3, member_roles = $4::jsonb where tag = $1`,
                [
                  prevTag,
                  successor.user_id,
                  String(successor.display_name || 'CryptoBum'),
                  JSON.stringify(nextRoles),
                ]
              );
            }
          } else {
            await tx.query(`update clans set member_roles = $2::jsonb where tag = $1`, [
              prevTag,
              JSON.stringify(nextRoles),
            ]);
          }
        }
      }

      const webEmail = String(webAccRes.rows[0]?.email || '').trim().toLowerCase();
      if (webEmail) {
        await tx.query(`delete from email_verification_codes where email = $1`, [webEmail]);
      }
      await tx.query(`delete from clan_invites where invitee_user_id = $1 or inviter_user_id = $1`, [uid]);
      await tx.query(
        `update p2p_orders set status = 'cancelled', updated_at = now() where maker_user_id = $1 and status = 'open'`,
        [uid]
      );
      await tx.query(
        `update p2p_settlements set claimed_at = now() where user_id = $1 and claimed_at is null`,
        [uid]
      );
      await tx.query(`delete from players where user_id = $1`, [uid]);
      deleted = true;
    });

    if (!deleted) {
      return sendJson({ ok: false, error: 'player_not_found' }, 404);
    }
    return sendJson({ ok: true, deleted: true });
  }

  // --- Telegram bot deep-link login ---------------------------------------
  if (path === '/api/auth/telegram-link/start' && req.method === 'POST') {
    const body = (await readJson(req, 4_000)) || {};
    const botUsername = await resolveTelegramBotUsername(botToken);
    if (!botUsername) {
      return sendJson({ ok: false, error: 'bot_username_unavailable' }, 503);
    }

    const code = `ru_${generateAuthLinkCode()}`;
    const codeHash = sha256Hex(code);
    const startParam = typeof body.startParam === 'string' ? body.startParam.trim().slice(0, 80) : '';

    await db.query(
      `insert into telegram_auth_links (code_hash, status, start_param, expires_at)
       values ($1, 'pending', $2, now() + interval '30 minutes')`,
      [codeHash, startParam]
    );

    return sendJson({
      ok: true,
      code,
      botUrl: `https://t.me/${botUsername}?start=auth_${code}`,
      expiresInSec: 1800,
    });
  }

  // Bridge approval from main bot webhook (e.g. Supabase telegram-webhook forwarding auth_ru_...)
  if (path === '/api/auth/telegram-link/bridge-approve' && req.method === 'POST') {
    const provided = req.headers.get('x-telegram-bot-api-secret-token') || '';
    const a = Buffer.from(provided, 'utf8');
    const b = Buffer.from(webhookSecret, 'utf8');
    if (!webhookSecret || !provided || a.length !== b.length || !timingSafeEqual(a, b)) {
      return sendJson({ ok: false, error: 'forbidden' }, 403);
    }
    const body = await readJson(req, 8_000);
    if (!body) return sendJson({ ok: false, error: 'invalid_request' }, 400);
    const rawCode = typeof body.rawCode === 'string' ? body.rawCode.trim() : '';
    const tgUserId = Number(body.tgUserId);
    if (!rawCode || !Number.isSafeInteger(tgUserId) || tgUserId <= 0) {
      return sendJson({ ok: false, error: 'invalid_payload' }, 400);
    }
    const username = typeof body.username === 'string' ? body.username : '';
    const displayName = typeof body.displayName === 'string' ? body.displayName : 'CryptoBum';
    const startParam = typeof body.startParam === 'string' ? body.startParam : '';
    const result = await approveTelegramAuthLinkFromWebhook({
      rawCode,
      tgUserId,
      username,
      displayName,
      startParam,
    });
    return sendJson({ ok: result.ok, status: result.status });
  }

  if (path === '/api/auth/telegram-link/poll' && req.method === 'POST') {
    const body = await readJson(req, 4_000);
    const code = typeof body?.code === 'string' ? body.code.trim() : '';
    if (!/^[A-Za-z0-9_-]{16,64}$/.test(code)) {
      return sendJson({ ok: false, status: 'expired', error: 'invalid_code' }, 400);
    }

    const codeHash = sha256Hex(code);
    const linkRes = await db.query<{
      status: string;
      tg_user_id: string | number | null;
      tg_username: string | null;
      tg_display_name: string | null;
      start_param: string;
      expires_at: string | Date;
    }>(
      `select status, tg_user_id, tg_username, tg_display_name, start_param, expires_at
       from telegram_auth_links where code_hash = $1`,
      [codeHash]
    );
    const linkRow = linkRes.rows[0];
    const expMs = linkRow?.expires_at ? Date.parse(String(linkRow.expires_at)) || 0 : 0;
    if (!linkRow || linkRow.status === 'consumed' || expMs <= Date.now()) {
      return sendJson({ ok: false, status: 'expired' });
    }
    if (linkRow.status === 'pending') {
      return sendJson({ ok: true, status: 'pending' });
    }

    const consumeRes = await db.query<{
      tg_user_id: string | number;
      tg_username: string | null;
      tg_display_name: string | null;
      start_param: string;
    }>(
      `update telegram_auth_links
       set status = 'consumed'
       where code_hash = $1 and status = 'approved'
       returning tg_user_id, tg_username, tg_display_name, start_param`,
      [codeHash]
    );
    const consumed = consumeRes.rows[0];
    const tgUid = Number(consumed?.tg_user_id);
    if (!consumed || !Number.isSafeInteger(tgUid) || tgUid <= 0) {
      return sendJson({ ok: false, status: 'expired' });
    }

    const identity: PlayerIdentity = {
      id: tgUid,
      username: typeof consumed.tg_username === 'string' ? consumed.tg_username.slice(0, 64) : '',
      displayName:
        typeof consumed.tg_display_name === 'string' && consumed.tg_display_name.trim()
          ? consumed.tg_display_name.trim().slice(0, 128)
          : typeof consumed.tg_username === 'string' && consumed.tg_username
            ? consumed.tg_username.slice(0, 64)
            : 'CryptoBum',
      ...(consumed.start_param ? { startParam: consumed.start_param.slice(0, 80) } : {}),
    };

    const sessionRes = await issueTelegramPlayerSession(identity, isAdminUser);
    if (!sessionRes.ok) {
      return sendJson({ error: 'account_banned', reason: sessionRes.reason }, 403);
    }

    const saveRes = await db.query<{ state: unknown; coins: unknown; updated_at: string }>(
      `select state, coins, updated_at from saves where user_id = $1`,
      [tgUid]
    );
    const saveRow = saveRes.rows[0] ?? null;
    const playerSave =
      saveRow && saveRow.state && typeof saveRow.state === 'object' && !Array.isArray(saveRow.state)
        ? {
            state: saveRow.state,
            coins: Array.isArray(saveRow.coins) ? saveRow.coins : [],
            updated_at: saveRow.updated_at,
          }
        : null;

    return sendJson({
      ok: true,
      status: 'approved',
      token: sessionRes.token,
      user: sessionRes.user,
      referralCode: sessionRes.referralCode,
      nicknameChanges: sessionRes.nicknameChanges,
      nicknameChangesLeft: sessionRes.nicknameChangesLeft,
      isNewAccount: sessionRes.isNewAccount,
      isAdmin: sessionRes.isAdmin,
      mode: sessionRes.mode,
      save: playerSave,
    });
  }

  // --- Direct Google OAuth 2.0 (standalone server, no Supabase required) -
  if (path === '/api/auth/google/start' && req.method === 'GET') {
    if (!googleClientId || !googleClientSecret) {
      return sendJson({ ok: false, error: 'google_not_configured' }, 503);
    }
    const redirectTo = url.searchParams.get('redirect_to') || '';
    if (!isAllowedOAuthRedirect(redirectTo, allowedOrigins)) {
      return sendJson({ ok: false, error: 'invalid_redirect_to' }, 400);
    }

    const callbackOrigin = publicBaseUrl || url.origin;
    const callbackUrl = `${callbackOrigin}/api/auth/google/callback`;
    const state = signBridgeToken({ r: redirectTo }, 600);
    const params = new URLSearchParams({
      client_id: googleClientId,
      redirect_uri: callbackUrl,
      response_type: 'code',
      scope: 'openid email profile',
      prompt: 'select_account',
      state,
    });
    return Response.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`, 302);
  }

  if (path === '/api/auth/google/callback' && req.method === 'GET') {
    if (!googleClientId || !googleClientSecret) {
      return sendJson({ ok: false, error: 'google_not_configured' }, 503);
    }
    const code = url.searchParams.get('code') || '';
    const stateRaw = url.searchParams.get('state') || '';
    const stateData = verifyBridgeToken<{ r?: string }>(stateRaw);
    const redirectTo = typeof stateData?.r === 'string' ? stateData.r : '';
    if (!redirectTo || !isAllowedOAuthRedirect(redirectTo, allowedOrigins)) {
      return sendJson({ ok: false, error: 'invalid_oauth_state' }, 400);
    }
    if (!code) {
      return Response.redirect(`${redirectTo}#error=access_denied`, 302);
    }

    const callbackOrigin = publicBaseUrl || url.origin;
    const callbackUrl = `${callbackOrigin}/api/auth/google/callback`;
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      signal: AbortSignal.timeout(8_000),
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: googleClientId,
        client_secret: googleClientSecret,
        redirect_uri: callbackUrl,
        grant_type: 'authorization_code',
      }).toString(),
    });
    const tokenJson = (await tokenRes.json().catch(() => null)) as {
      access_token?: string;
    } | null;
    if (!tokenRes.ok || !tokenJson?.access_token) {
      return Response.redirect(`${redirectTo}#error=google_exchange_failed`, 302);
    }

    const userRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      signal: AbortSignal.timeout(8_000),
      headers: { Authorization: `Bearer ${tokenJson.access_token}` },
    });
    const gUser = (await userRes.json().catch(() => null)) as {
      sub?: string;
      email?: string;
      email_verified?: boolean;
      name?: string;
    } | null;
    if (!userRes.ok || !gUser?.sub || !gUser?.email || !gUser.email_verified) {
      return Response.redirect(`${redirectTo}#error=email_not_verified`, 302);
    }

    const bridgeToken = signBridgeToken(
      {
        kind: 'google_userinfo',
        sub: String(gUser.sub).slice(0, 64),
        email: normalizeWebEmail(gUser.email),
        name: typeof gUser.name === 'string' ? gUser.name.slice(0, 128) : '',
      },
      180
    );
    return Response.redirect(`${redirectTo}#access_token=${encodeURIComponent(bridgeToken)}`, 302);
  }

  if (path === '/api/auth/google' && req.method === 'POST') {
    const body = await readJson(req, 12_000);
    const accessToken = typeof body?.accessToken === 'string' ? body.accessToken.trim() : '';
    if (!accessToken || accessToken.length > 8_000) {
      return sendJson({ ok: false, error: 'google_token_invalid' }, 400);
    }

    let subId = '';
    let email = '';
    let rawMetaName = '';

    const bridge = verifyBridgeToken<{
      kind?: string;
      sub?: string;
      email?: string;
      name?: string;
    }>(accessToken);

    if (bridge && bridge.kind === 'google_userinfo') {
      subId = String(bridge.sub || '').trim().slice(0, 64);
      email = normalizeWebEmail(bridge.email);
      rawMetaName = typeof bridge.name === 'string' ? bridge.name : '';
    } else {
      const userRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
        signal: AbortSignal.timeout(8_000),
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!userRes.ok) {
        return sendJson({ ok: false, error: 'google_token_invalid' }, 401);
      }
      const gUser = (await userRes.json().catch(() => null)) as {
        sub?: string;
        email?: string;
        email_verified?: boolean;
        name?: string;
      } | null;
      if (!gUser?.email_verified) {
        return sendJson({ ok: false, error: 'email_not_verified' }, 403);
      }
      subId = typeof gUser.sub === 'string' ? gUser.sub.trim().slice(0, 64) : '';
      email = normalizeWebEmail(gUser.email);
      rawMetaName = typeof gUser.name === 'string' ? gUser.name : '';
    }

    if (!isValidWebEmail(email) || !subId) {
      return sendJson({ ok: false, error: 'invalid_email' }, 400);
    }

    const existingAcc = await db.query<{
      user_id: string | number;
      email: string;
      display_name: string | null;
      nickname_changes: number | null;
      referral_code: string | null;
      is_banned: boolean;
      cheat_reason: string | null;
    }>(
      `select w.user_id, w.email, p.display_name, p.nickname_changes, p.referral_code, p.is_banned, p.cheat_reason
       from web_accounts w
       join players p on p.user_id = w.user_id
       where w.email = $1`,
      [email]
    );
    const existing = existingAcc.rows[0];
    if (existing) {
      if (existing.is_banned) {
        return sendJson(
          { error: 'account_banned', reason: existing.cheat_reason || 'integrity_violation' },
          403
        );
      }
      const uid = Number(existing.user_id);
      const referralCode =
        typeof existing.referral_code === 'string' && existing.referral_code
          ? existing.referral_code
          : generateReferralCode(uid, 0);
      const displayName =
        typeof existing.display_name === 'string' && existing.display_name
          ? existing.display_name
          : sanitizeWebDisplayName(rawMetaName, email);
      const nicknameChanges = Math.max(
        0,
        Math.min(1, Math.trunc(Number(existing.nickname_changes) || 0))
      );

      await Promise.all([
        db.query(`update web_accounts set last_login_at = now() where user_id = $1`, [uid]),
        db.query(`update players set updated_at = now() where user_id = $1`, [uid]),
      ]);

      return sendJson({
        ok: true,
        token: signToken(uid),
        user: { id: uid, username: '', displayName, email },
        referralCode,
        nicknameChanges,
        nicknameChangesLeft: Math.max(0, 1 - nicknameChanges),
        isNewAccount: false,
        isAdmin: isAdminUser(uid),
        mode: DEV_MODE ? 'dev' : 'prod',
      });
    }

    const seqRes = await db.query<{ id: string }>(`select nextval('web_user_id_seq')::text as id`);
    const newUserId = Number(seqRes.rows[0]?.id || 0);
    const displayName = sanitizeWebDisplayName(rawMetaName, email);
    const authSeasonNum = getCurrentSeasonNum();
    const incomingSource = normalizeTrafficSourceTag(
      typeof body?.startParam === 'string' ? body.startParam : ''
    );
    const referralCode = generateReferralCode(newUserId, 0);

    await withTransaction(async (tx) => {
      await tx.query(
        `insert into players (user_id, username, display_name, referral_code, traffic_source, season_number)
         values ($1, null, $2, $3, $4, $5)`,
        [newUserId, displayName, referralCode, incomingSource, authSeasonNum]
      );
      await tx.query(
        `insert into web_accounts (user_id, email, password_hash) values ($1, $2, $3)`,
        [newUserId, email, `oauth:google:${subId}`]
      );
    });

    return sendJson({
      ok: true,
      token: signToken(newUserId),
      user: { id: newUserId, username: '', displayName, email },
      referralCode,
      nicknameChanges: 0,
      nicknameChangesLeft: 1,
      isNewAccount: true,
      isAdmin: isAdminUser(newUserId),
      mode: DEV_MODE ? 'dev' : 'prod',
    });
  }

  // Non-mutating check whether a Telegram Mini App user already has an account/save on this server
  if (path === '/api/auth/telegram-probe' && req.method === 'POST') {
    const body = await readJson(req, 20_000);
    const initData = typeof body?.initData === 'string' ? body.initData : '';
    const identity = initData ? validateInitData(initData, botToken) : null;
    if (!identity) {
      return sendJson({ ok: false, error: 'invalid_init_data' }, 401);
    }
    const [playerRes, saveRes] = await Promise.all([
      db.query<{
        display_name: string | null;
        net_worth: number | null;
        balance: number | null;
      }>(`select display_name, net_worth, balance from players where user_id = $1`, [identity.id]),
      db.query<{ state: Record<string, unknown> | null }>(
        `select state from saves where user_id = $1`,
        [identity.id]
      ),
    ]);
    const p = playerRes.rows[0] || null;
    const s = saveRes.rows[0]?.state || null;
    const stats =
      s && typeof s.stats === 'object' && s.stats !== null
        ? (s.stats as Record<string, unknown>)
        : {};
    const day = Math.max(1, Math.floor(Number(s?.day) || 1));
    const tradesCount = Math.max(0, Math.floor(Number(stats.tradesCount) || 0));
    const netWorth = Math.max(0, Number(p?.net_worth ?? s?.balance) || 0);
    const hasSave = Boolean(s && (day > 1 || tradesCount > 0 || netWorth > 105 || Boolean(s.tutorialDone)));
    const migratedFromRegion =
      typeof s?.migratedFromRegion === 'string' && s.migratedFromRegion ? s.migratedFromRegion : null;
    return sendJson({
      ok: true,
      exists: Boolean(p),
      hasSave,
      day,
      netWorth,
      nick: p?.display_name || identity.displayName,
      migratedFromRegion,
    });
  }

  // --- YooKassa server-to-server webhook & on-demand verification ---
  const yookassaShopId = (process.env.YOOKASSA_SHOP_ID || '').trim();
  const yookassaSecretKey = (process.env.YOOKASSA_SECRET_KEY || '').trim();
  const yookassaEnabled = Boolean(yookassaShopId && yookassaSecretKey);

  type YooKassaVerifyOutcome =
    | { ok: false; statusCode: number; error: string }
    | {
        ok: true;
        paymentStatus: string;
        paid: boolean;
        credited: boolean;
        alreadyCredited: boolean;
        ignored?: boolean;
        state?: GameState;
        starsBalance?: number;
      };

  const verifyAndCreditYooKassaPayment = async (
    paymentId: string,
    expectedUid?: number
  ): Promise<YooKassaVerifyOutcome> => {
    const authHeader = `Basic ${Buffer.from(`${yookassaShopId}:${yookassaSecretKey}`).toString('base64')}`;
    const verifyRes = await fetch(`https://api.yookassa.ru/v3/payments/${encodeURIComponent(paymentId)}`, {
      method: 'GET',
      signal: AbortSignal.timeout(8_000),
      headers: { Authorization: authHeader },
    });
    const verifiedPay = (await verifyRes.json().catch(() => null)) as {
      id?: string;
      status?: string;
      paid?: boolean;
      amount?: { value?: string; currency?: string };
      metadata?: { userId?: string; skuId?: string };
    } | null;

    if (!verifyRes.ok || !verifiedPay || verifiedPay.id !== paymentId) {
      return { ok: false, statusCode: 403, error: 'payment_verification_failed' };
    }

    const paymentStatus = String(verifiedPay.status || 'pending');
    const isPaid = Boolean(verifiedPay.paid);
    const targetUid = Number(verifiedPay.metadata?.userId);
    if (
      typeof expectedUid === 'number' &&
      Number.isSafeInteger(expectedUid) &&
      targetUid !== expectedUid
    ) {
      return { ok: false, statusCode: 403, error: 'payment_owner_mismatch' };
    }

    if (paymentStatus !== 'succeeded' || !isPaid) {
      return {
        ok: true,
        paymentStatus,
        paid: false,
        credited: false,
        alreadyCredited: false,
        ignored: true,
      };
    }

    const skuId = String(verifiedPay.metadata?.skuId || '').trim();
    const sku = getDonateSku(skuId);
    if (!Number.isSafeInteger(targetUid) || targetUid <= 0 || !sku) {
      return {
        ok: true,
        paymentStatus,
        paid: true,
        credited: false,
        alreadyCredited: false,
        ignored: true,
      };
    }

    const expectedRub = getSkuRubPrice(sku.stars);
    const paidValue = Number(verifiedPay.amount?.value || 0);
    if (verifiedPay.amount?.currency !== 'RUB' || !Number.isFinite(paidValue) || paidValue + 0.01 < expectedRub) {
      return { ok: false, statusCode: 400, error: 'amount_mismatch' };
    }

    const chargeId = `yk_${paymentId}`;
    const txOut = await withTransaction(async (tx) => {
      await tx.query(
        `insert into players (user_id) values ($1) on conflict (user_id) do nothing`,
        [targetUid]
      );
      const inserted = await tx.query<{ charge_id: string }>(
        `insert into star_purchases (charge_id, user_id, sku_id, stars_amount, provider, currency, amount_cents)
         values ($1, $2, $3, $4, 'yookassa', 'RUB', $5)
         on conflict (charge_id) do nothing
         returning charge_id`,
        [chargeId, targetUid, sku.id, sku.stars, Math.round(paidValue * 100)]
      );
      const saveRes = await tx.query<{ state: Partial<GameState>; coins: SavedCoin[] }>(
        `select state, coins from saves where user_id = $1 for update`,
        [targetUid]
      );
      const existing = saveRes.rows[0];
      const hydrated = hydrateState(existing ? { state: existing.state, coins: existing.coins } : null);

      if (inserted.rows.length === 0) {
        const curPlayer = await tx.query<{ stars_balance: number }>(
          `select stars_balance from players where user_id = $1`,
          [targetUid]
        );
        const curStars = Math.max(
          0,
          Math.floor(Number(curPlayer.rows[0]?.stars_balance ?? hydrated.state.donate?.starsBalance) || 0)
        );
        return {
          credited: false,
          alreadyCredited: true,
          state: {
            ...hydrated.state,
            donate: { ...hydrated.state.donate, starsBalance: curStars },
          },
          starsBalance: curStars,
        };
      }

      const applied = applyCommand(
        hydrated.state,
        { type: 'applyVerifiedStarPurchase', skuId: sku.id, chargeId, nowMs: Date.now() },
        { coins: hydrated.coins }
      );
      if (!applied.ok) {
        return {
          credited: false,
          alreadyCredited: false,
          state: hydrated.state,
          starsBalance: Number(hydrated.state.donate?.starsBalance) || 0,
        };
      }
      let syncedStarsBalance = Number(applied.state.donate?.starsBalance) || 0;
      if (sku.starsCredit && sku.starsCredit > 0) {
        const pUpd = await tx.query<{ stars_balance: number }>(
          `update players
           set stars_balance = coalesce(stars_balance, 0) + $2,
               updated_at = now()
           where user_id = $1
           returning stars_balance`,
          [targetUid, sku.starsCredit]
        );
        if (pUpd.rows[0]) {
          syncedStarsBalance = Math.max(0, Math.floor(Number(pUpd.rows[0].stars_balance) || 0));
        }
      }
      const nextAdminRev = Math.max(0, Math.floor(Number(applied.state.adminRevision) || 0)) + 1;
      const nextSaveSeq = Math.max(0, Math.floor(Number(applied.state.saveSeq) || 0)) + 1;
      const nextWebhookState: GameState = {
        ...applied.state,
        adminRevision: nextAdminRev,
        saveSeq: nextSaveSeq,
        donate: {
          ...applied.state.donate,
          starsBalance: syncedStarsBalance,
        },
      };
      await tx.query(
        `insert into saves (user_id, state, coins, updated_at)
         values ($1, $2::jsonb, $3::jsonb, now())
         on conflict (user_id) do update set state = excluded.state, coins = excluded.coins, updated_at = now()`,
        [targetUid, JSON.stringify(nextWebhookState), JSON.stringify(hydrated.coins)]
      );
      return {
        credited: true,
        alreadyCredited: false,
        state: nextWebhookState,
        starsBalance: syncedStarsBalance,
      };
    });

    return {
      ok: true,
      paymentStatus,
      paid: true,
      credited: txOut.credited,
      alreadyCredited: txOut.alreadyCredited,
      state: txOut.state,
      starsBalance: txOut.starsBalance,
    };
  };

  if (path === '/api/yookassa/webhook' && req.method === 'POST') {
    if (!yookassaEnabled) return sendJson({ ok: false, error: 'yookassa_not_configured' }, 503);
    const body = await readJson(req, 32_000);
    const obj = body?.object && typeof body.object === 'object' ? (body.object as Record<string, unknown>) : null;
    const paymentId = typeof obj?.id === 'string' ? obj.id.trim() : '';
    if (!/^[A-Za-z0-9_-]{8,80}$/.test(paymentId)) {
      return sendJson({ ok: false, error: 'invalid_payment_id' }, 400);
    }

    const outcome = await verifyAndCreditYooKassaPayment(paymentId);
    if (!outcome.ok) {
      return sendJson({ ok: false, error: outcome.error }, outcome.statusCode);
    }
    if (outcome.ignored) {
      return sendJson({ ok: true, ignored: true });
    }
    return sendJson({ ok: true });
  }

  // --- Authenticated referral, P2P, server transfer, and Stars/Monetization routes below -------
  const isAuthenticatedExtraRoute =
    path === '/api/referral/bind' ||
    path === '/api/referral/status' ||
    path === '/api/transfer/import-from-peer' ||
    path.startsWith('/api/p2p/') ||
    path === '/api/stars/wallet' ||
    path === '/api/stars/spend' ||
    path === '/api/ads/reward' ||
    path === '/api/promo/redeem' ||
    path === '/api/admin/promos' ||
    path === '/api/admin/promos/toggle' ||
    path === '/api/yookassa/create-payment' ||
    path === '/api/yookassa/check-payment';
  if (!isAuthenticatedExtraRoute) return null;

  const userId = authUserId(req);
  if (!userId) return sendJson({ error: 'unauthorized' }, 401);

  if (path === '/api/referral/bind' && req.method === 'POST') {
    const banRes = await db.query<{ is_banned: boolean }>(
      `select is_banned from players where user_id = $1`,
      [userId]
    );
    if (banRes.rows[0]?.is_banned) return sendJson({ ok: false, error: 'account_banned' }, 403);

    const body = await readJson(req, 4_000);
    const normalized = normalizeReferralCode(typeof body?.code === 'string' ? body.code : '');
    if (!REF_CODE_PATTERN.test(normalized)) {
      return sendJson({ ok: false, error: 'invalid_code' }, 400);
    }

    const existingRef = await db.query<{ inviter_user_id: string | number }>(
      `select inviter_user_id from referrals where invitee_user_id = $1`,
      [userId]
    );
    if (existingRef.rows.length > 0) {
      return sendJson({ ok: false, error: 'already_bound' }, 409);
    }

    const inviterRes = await db.query<{ user_id: string | number }>(
      `select user_id from players where referral_code = $1`,
      [normalized]
    );
    const inviter = inviterRes.rows[0];
    if (!inviter) {
      return sendJson({ ok: false, error: 'inviter_not_found' }, 404);
    }
    const inviterId = Number(inviter.user_id);
    if (inviterId === userId) {
      return sendJson({ ok: false, error: 'self_referral' }, 400);
    }

    try {
      await db.query(
        `insert into referrals (invitee_user_id, inviter_user_id, referral_code)
         values ($1, $2, $3)`,
        [userId, inviterId, normalized]
      );
    } catch {
      return sendJson({ ok: false, error: 'already_bound' }, 409);
    }

    return sendJson({ ok: true, code: normalized });
  }

  if (path === '/api/referral/status' && req.method === 'GET') {
    const [meRes, bindRes, invitedRes] = await Promise.all([
      db.query<{ referral_code: string | null }>(`select referral_code from players where user_id = $1`, [
        userId,
      ]),
      db.query<{ referral_code: string; qualified: boolean }>(
        `select referral_code, qualified from referrals where invitee_user_id = $1`,
        [userId]
      ),
      db.query<{
        invitee_user_id: string | number;
        qualified: boolean;
        inviter_reward_claimed: boolean;
        created_at: string | Date;
        display_name: string | null;
        avatar: string | null;
        updated_at: string | Date | null;
        net_worth: number | null;
        first_trades_count: number | null;
        state: Record<string, unknown> | null;
      }>(
        `select r.invitee_user_id, r.qualified, r.inviter_reward_claimed, r.created_at,
                p.display_name, p.avatar, p.updated_at, p.net_worth, p.first_trades_count, s.state
         from referrals r
         left join players p on p.user_id = r.invitee_user_id
         left join saves s on s.user_id = r.invitee_user_id
         where r.inviter_user_id = $1
         order by r.created_at desc
         limit 50`,
        [userId]
      ),
    ]);

    const nowMs = Date.now();
    return sendJson({
      myCode: meRes.rows[0]?.referral_code || generateReferralCode(userId),
      referredByCode: bindRes.rows[0]?.referral_code || null,
      invitees: invitedRes.rows.map((row) => {
        const snap = row.state && typeof row.state === 'object' ? row.state : null;
        const hidden = Boolean(snap?.profileHidden);
        const updMs = row.updated_at
          ? row.updated_at instanceof Date
            ? row.updated_at.getTime()
            : Date.parse(String(row.updated_at))
          : 0;
        const isOnline = !hidden && Boolean(updMs && nowMs - updMs <= 120_000);
        const statsObj =
          snap?.stats && typeof snap.stats === 'object'
            ? (snap.stats as Record<string, unknown>)
            : null;
        const tradesCount = Math.max(
          Math.trunc(Number(row.first_trades_count) || 0),
          Math.trunc(Number(statsObj?.tradesCount) || 0)
        );
        const day = Math.max(1, Math.trunc(Number(snap?.day) || (row.qualified ? 2 : 1)));
        const netWorth = Math.max(
          0,
          Math.round(Number(row.net_worth ?? (row.qualified ? 150 : 100)) * 100) / 100
        );
        return {
          id: `tg_${row.invitee_user_id}`,
          nick: hidden ? 'Скрытый трейдер' : row.display_name || 'CryptoBum',
          avatar: hidden ? '🕵️' : row.avatar || '👤',
          joinedAtMs: Date.parse(String(row.created_at)) || Date.now(),
          qualified: Boolean(row.qualified),
          rewardClaimed: Boolean(row.inviter_reward_claimed),
          isOnline,
          lastSeenAt: hidden ? null : row.updated_at || null,
          hidden,
          day,
          netWorth,
          tradesCount,
        };
      }),
    });
  }

  // --- P2P Exchange -------------------------------------------------------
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

    const todayKey = getP2PUtcDateKey();
    const [meRes, myOpenRes] = await Promise.all([
      db.query<Record<string, any>>(
        `select is_banned, p2p_trust_score, p2p_rated_deals, p2p_scam_strikes,
                p2p_deals_today, p2p_deals_date, p2p_prev_season_rating
         from players where user_id = $1`,
        [userId]
      ),
      db.query<{ id: number }>(
        `select id from p2p_orders where maker_user_id = $1 and status = 'open'`,
        [userId]
      ),
    ]);
    const mePlayer = meRes.rows[0];
    if (mePlayer?.is_banned) return sendJson({ ok: false, error: 'account_banned' }, 403);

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
      return sendJson({ ok: false, error: 'max_open_orders_reached', limit: P2P_MAX_OPEN_ORDERS }, 400);
    }
    if (dealsToday >= profile.maxDealsPerDay) {
      return sendJson({ ok: false, error: 'daily_p2p_limit_reached', limit: profile.maxDealsPerDay }, 400);
    }
    if (usdTotal > profile.maxDealUsd) {
      return sendJson({ ok: false, error: 'deal_limit_exceeded', maxDealUsd: profile.maxDealUsd }, 400);
    }

    const safeQty = Number(qty.toFixed(6));
    const safeRate = Number(rate.toFixed(rate < 0.01 ? 6 : 4));
    const lockedUsd = side === 'buy' ? usdTotal : 0;
    const lockedCoinQty = side === 'sell' ? safeQty : 0;

    const txRes = await withTransaction(async (tx) => {
      const debit = await applyP2PSaveMutation(
        userId,
        {
          balanceDelta: lockedUsd > 0 ? -lockedUsd : 0,
          coinDeltas: lockedCoinQty > 0 ? { [coinId]: -lockedCoinQty } : {},
          requireSufficient: true,
        },
        tx
      );
      if (!debit.ok) return { ok: false as const, error: debit.error };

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

    if (!txRes.ok) return sendJson({ ok: false, error: txRes.error }, 400);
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
      const lockedRes = await tx.query<Record<string, any>>(
        `update p2p_orders
         set status = 'matched', updated_at = now()
         where id = $1 and status = 'open' and maker_user_id <> $2
         returning id, maker_user_id, side, coin_id, qty, rate, usd_total, method`,
        [orderId, userId]
      );
      const lockedOrder = lockedRes.rows[0];
      if (!lockedOrder) return null;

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

      return { lockedOrder, makerUserId, deal, dealId };
    });

    if (!takeTx) return sendJson({ ok: false, error: 'order_already_taken' }, 409);
    const { lockedOrder, makerUserId, deal, dealId } = takeTx;

    const sideText = lockedOrder.side === 'sell' ? 'продажу' : 'покупку';
    void notifyPlayerViaTelegramBot(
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
        debitRes = { ok: true, adminRevision: 0, appliedBalanceDelta: 0, appliedCoinDeltas: {} };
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
      return sendJson({ ok: false, error: markPaidTx.error }, markPaidTx.status);
    }
    const debitRes = markPaidTx.debitRes;

    void notifyPlayerViaTelegramBot(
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

      await tx.query(
        `insert into p2p_settlements
           (user_id, deal_id, order_id, balance_delta, coin_id, coin_delta, deals_count_delta, reason)
         values ($1, $2, $3, $4, $5, $6, 1, $7)`,
        [
          takerUserId,
          dealId,
          Number(deal.order_id),
          makerIsSeller ? 0 : Number(deal.usd_total),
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
      void notifyPlayerViaTelegramBot(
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
    const fineUsd = Math.max(
      P2P_MIN_SCAM_FINE_USD,
      Number(deal.scam_collateral_usd) || P2P_MIN_SCAM_FINE_USD
    );
    const rewardUsd = Number((fineUsd * 0.5).toFixed(2));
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
                ($8, $2, $3, $9, null, 0, 0, $10, null)`,
        [
          userId,
          dealId,
          Number(deal.order_id),
          (makerIsBuyer ? Number(deal.usd_total) : 0) + rewardUsd,
          makerIsBuyer ? null : coinId,
          makerIsBuyer ? 0 : Number(deal.qty),
          `Кидала пойман по сделке #${dealId} (+$${rewardUsd} компенсация)`,
          takerUserId,
          -fineUsd,
          `Штраф за попытку кидка по сделке #${dealId}`,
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

  // One-time verified import from EU (Supabase) -> Moscow (RU) for the same player user_id
  if (path === '/api/transfer/import-from-peer' && req.method === 'POST') {
    const body = await readJson(req, 12_000);
    const sourceRegion = body?.sourceRegion === 'eu' ? 'eu' : '';
    const sourceToken = typeof body?.sourceToken === 'string' ? body.sourceToken.trim() : '';
    const supabaseAnonKey = typeof body?.supabaseAnonKey === 'string' ? body.supabaseAnonKey.trim() : '';
    if (sourceRegion !== 'eu' || !sourceToken || sourceToken.length > 2_000) {
      return sendJson({ ok: false, error: 'invalid_source' }, 400);
    }

    const dotIdx = sourceToken.lastIndexOf('.');
    if (dotIdx <= 0) {
      return sendJson({ ok: false, error: 'invalid_source_token' }, 400);
    }
    let sourceUid = 0;
    try {
      const payload = JSON.parse(
        Buffer.from(sourceToken.slice(0, dotIdx), 'base64url').toString('utf8')
      ) as { uid?: unknown; exp?: unknown };
      sourceUid = Number(payload?.uid || 0);
    } catch {
      sourceUid = 0;
    }
    if (!Number.isSafeInteger(sourceUid) || sourceUid !== userId) {
      return sendJson({ ok: false, error: 'account_mismatch' }, 403);
    }
    if (userId >= 9_000_000_000_000) {
      return sendJson({ ok: false, error: 'telegram_only' }, 403);
    }

    const [targetPlayerRes, targetSaveRes] = await Promise.all([
      db.query<{ is_banned: boolean; referral_code: string | null }>(
        `select is_banned, referral_code from players where user_id = $1`,
        [userId]
      ),
      db.query<{ state: Record<string, unknown> | null }>(
        `select state from saves where user_id = $1`,
        [userId]
      ),
    ]);
    const targetPlayer = targetPlayerRes.rows[0];
    if (targetPlayer?.is_banned) {
      return sendJson({ ok: false, error: 'account_banned' }, 403);
    }
    const existingTargetState = targetSaveRes.rows[0]?.state || null;
    if (existingTargetState && typeof existingTargetState.migratedFromRegion === 'string' && existingTargetState.migratedFromRegion) {
      return sendJson({ ok: false, error: 'already_migrated' }, 409);
    }

    const euBaseUrl = (
      process.env.EU_SERVER_URL ||
      process.env.VITE_EU_SERVER_URL ||
      process.env.EU_SUPABASE_URL ||
      process.env.VITE_SUPABASE_URL ||
      'https://eu.cryptohobo.ru'
    )
      .trim()
      .replace(/\/+$/, '');

    let peerSave: { state?: unknown; coins?: unknown } | null = null;
    try {
      const peerRes = await fetch(`${euBaseUrl}/api/state`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${sourceToken}`,
        },
        signal: AbortSignal.timeout(8_000),
      });
      if (peerRes.status === 401 || peerRes.status === 403) {
        return sendJson({ ok: false, error: 'source_auth_expired' }, 401);
      }
      if (!peerRes.ok) {
        return sendJson({ ok: false, error: 'source_unavailable' }, 502);
      }
      const peerData = (await peerRes.json().catch(() => null)) as {
        save?: { state?: unknown; coins?: unknown } | null;
      } | null;
      peerSave = peerData?.save || null;
    } catch {
      return sendJson({ ok: false, error: 'source_unreachable' }, 502);
    }

    if (!peerSave || !peerSave.state || typeof peerSave.state !== 'object' || Array.isArray(peerSave.state) || !Array.isArray(peerSave.coins)) {
      return sendJson({ ok: false, error: 'source_save_empty' }, 404);
    }

    const nowMs = Date.now();
    const targetRefCode = targetPlayer?.referral_code || generateReferralCode(userId, 0);
    const clonedState = structuredClone(peerSave.state) as Record<string, unknown>;
    clonedState.adminRevision = 0;
    clonedState.syndicateId = '';
    clonedState.customSyndicate = null;
    clonedState.clanXp = 0;
    clonedState.clanTreasury = 0;
    clonedState.clanContribTotal = 0;
    clonedState.clanUpgrades = {};
    clonedState.referral = {
      myCode: targetRefCode,
      invitees: [],
      claimedMilestoneIds: [],
      totalClaimedInvitees: 0,
      dailyClaimsCount: 0,
      dailyClaimsDate: new Date(nowMs).toISOString().slice(0, 10),
      lastClaimAtMs: 0,
    };

    const verified = sanitizeAndVerifySync({
      existingState: clonedState,
      existingCoins: peerSave.coins,
      existingUpdatedAtMs: nowMs,
      incomingState: clonedState,
      incomingCoins: peerSave.coins,
      isInClan: false,
      serverReferralCode: targetRefCode,
      nowMs,
      isAdmin: false,
    });
    if (!verified.ok) {
      return sendJson({ ok: false, error: 'invalid_source_save' }, 422);
    }

    const prevTargetRev = Math.max(0, Math.floor(Number(existingTargetState?.adminRevision) || 0));
    const prevTargetSeq = Math.max(0, Math.floor(Number(existingTargetState?.saveSeq) || 0));
    const peerSeq = Math.max(0, Math.floor(Number(clonedState.saveSeq) || 0));
    const finalState: Record<string, unknown> = {
      ...verified.verifiedState,
      adminRevision: prevTargetRev + 1,
      saveSeq: Math.max(prevTargetSeq, peerSeq) + 1,
      migratedFromRegion: 'eu',
      migratedAtMs: nowMs,
    };

    await withTransaction(async (tx) => {
      await tx.query(
        `insert into saves (user_id, state, coins, updated_at)
         values ($1, $2::jsonb, $3::jsonb, now())
         on conflict (user_id) do update set
           state = excluded.state, coins = excluded.coins, updated_at = now()`,
        [userId, JSON.stringify(finalState), JSON.stringify(verified.verifiedCoins)]
      );

      await tx.query(
        `update players
         set lang = $2,
             balance = $3,
             net_worth = $4,
             season_points = $5,
             season_number = $6,
             league_id = $7,
             syndicate_tag = '',
             avatar = coalesce($8, avatar),
             score_verified = true,
             first_trades_count = greatest(first_trades_count, $9),
             last_verified_at = now(),
             updated_at = now()
         where user_id = $1`,
        [
          userId,
          verified.lang,
          verified.balance,
          verified.netWorth,
          verified.seasonPoints,
          verified.seasonNumber,
          verified.leagueId,
          verified.avatar,
          verified.tradesCount,
        ]
      );
    });

    return sendJson({
      ok: true,
      migratedFromRegion: 'eu',
      save: {
        state: finalState,
        coins: verified.verifiedCoins,
        updated_at: new Date(nowMs).toISOString(),
      },
    });
  }

  // --- Premium Stars Wallet, Rewarded Ads, Promo Codes & YooKassa RUB -----

  if (path === '/api/stars/wallet' && req.method === 'GET') {
    const uid = authUserId(req);
    if (!uid) return sendJson({ error: 'unauthorized' }, 401);
    const nowMs = Date.now();
    const todayUtc = getUtcDateKey(nowMs);
    const todayMsk = getUtcDateKey(nowMs + 3 * 3600 * 1000);
    const res = await db.query<{
      stars_balance: number;
      daily_ads_date: string;
      daily_ads_count: number;
      last_ad_reward_at: string | null;
      is_banned: boolean;
    }>(
      `select stars_balance, daily_ads_date, daily_ads_count, last_ad_reward_at, is_banned
       from players where user_id = $1`,
      [uid]
    );
    const row = res.rows[0];
    if (!row) return sendJson({ ok: false, error: 'player_not_found' }, 404);
    const isSameDay = row.daily_ads_date === todayUtc || row.daily_ads_date === todayMsk;
    const adsUsed = isSameDay ? Math.max(0, Number(row.daily_ads_count) || 0) : 0;
    const lastMs = row.last_ad_reward_at ? Date.parse(String(row.last_ad_reward_at)) : 0;
    const cooldownRemainingSec =
      !isSameDay
        ? 0
        : Number.isFinite(lastMs) && lastMs > 0
          ? Math.max(0, Math.ceil((lastMs + AD_REWARD_CONFIG.cooldownSec * 1000 - nowMs) / 1000))
          : 0;
    return sendJson({
      ok: true,
      starsBalance: Math.max(0, Number(row.stars_balance) || 0),
      dailyAdsUsed: adsUsed,
      dailyAdsLimit: AD_REWARD_CONFIG.maxPerUtcDay,
      adRewardStars: AD_REWARD_CONFIG.rewardStars,
      adRewardFocus: AD_REWARD_CONFIG.rewardFocus,
      cooldownRemainingSec,
      rubPaymentsEnabled: yookassaEnabled,
    });
  }

  if (path === '/api/stars/spend' && req.method === 'POST') {
    const uid = authUserId(req);
    if (!uid) return sendJson({ error: 'unauthorized' }, 401);
    const body = await readJson(req, 4_000);
    const skuId = typeof body?.skuId === 'string' ? body.skuId.trim() : '';
    const sku = getDonateSku(skuId);
    if (!sku || sku.category === 'stars') return sendJson({ ok: false, error: 'invalid_sku' }, 400);

    const nowMs = Date.now();
    const chargeId = `wallet_${uid}_${sku.id}_${nowMs}_${randomBytes(4).toString('hex')}`;

    const txResult = await withTransaction(async (tx) => {
      const pRes = await tx.query<{ stars_balance: number; is_banned: boolean }>(
        `select stars_balance, is_banned from players where user_id = $1 for update`,
        [uid]
      );
      const pRow = pRes.rows[0];
      if (!pRow) return { ok: false as const, status: 404, error: 'player_not_found' };
      if (pRow.is_banned) return { ok: false as const, status: 403, error: 'account_banned' };

      const currentStars = Math.max(0, Number(pRow.stars_balance) || 0);
      if (currentStars < sku.stars) {
        return {
          ok: false as const,
          status: 400,
          error: 'insufficient_stars',
          starsBalance: currentStars,
          requiredStars: sku.stars,
        };
      }

      const saveRes = await tx.query<{ state: Partial<GameState>; coins: SavedCoin[] }>(
        `select state, coins from saves where user_id = $1 for update`,
        [uid]
      );
      const existing = saveRes.rows[0];
      const hydrated = hydrateState(existing ? { state: existing.state, coins: existing.coins } : null);
      const applied = applyCommand(
        hydrated.state,
        {
          type: 'applyVerifiedStarPurchase',
          skuId: sku.id,
          chargeId,
          nowMs,
        },
        { coins: hydrated.coins }
      );
      if (!applied.ok) {
        const msgRu = applied.msg?.ru || '';
        const errCode = msgRu.includes('лимит') ? 'cash_pack_daily_limit' : 'already_owned';
        return { ok: false as const, status: 400, error: errCode };
      }

      const nextStars = currentStars - sku.stars;
      const prevRev = Number.isFinite(Number(applied.state.adminRevision))
        ? Math.floor(Number(applied.state.adminRevision))
        : 0;
      const nextSaveSeq = Math.max(0, Math.floor(Number(applied.state.saveSeq) || 0)) + 1;
      const nextState: GameState = {
        ...applied.state,
        adminRevision: prevRev + 1,
        saveSeq: nextSaveSeq,
        donate: {
          ...applied.state.donate,
          starsBalance: nextStars,
        },
      };

      await tx.query(
        `update players
         set stars_balance = $2,
             balance = greatest(balance, $3),
             updated_at = now()
         where user_id = $1`,
        [uid, nextStars, Number(nextState.balance) || 0]
      );
      await tx.query(
        `insert into saves (user_id, state, coins, updated_at)
         values ($1, $2::jsonb, $3::jsonb, now())
         on conflict (user_id) do update set state = excluded.state, coins = excluded.coins, updated_at = now()`,
        [uid, JSON.stringify(nextState), JSON.stringify(hydrated.coins)]
      );

      return { ok: true as const, starsBalance: nextStars, state: nextState };
    });

    if (!txResult.ok) {
      return sendJson(
        {
          ok: false,
          error: txResult.error,
          ...('starsBalance' in txResult ? { starsBalance: txResult.starsBalance } : {}),
        },
        txResult.status
      );
    }

    return sendJson({
      ok: true,
      skuId: sku.id,
      starsBalance: txResult.starsBalance,
      state: txResult.state,
    });
  }

  if (path === '/api/ads/reward' && req.method === 'POST') {
    const uid = authUserId(req);
    if (!uid) return sendJson({ error: 'unauthorized' }, 401);
    const nowMs = Date.now();
    const todayUtc = getUtcDateKey(nowMs);
    const todayMsk = getUtcDateKey(nowMs + 3 * 3600 * 1000);

    const txResult = await withTransaction(async (tx) => {
      const pRes = await tx.query<{
        stars_balance: number;
        daily_ads_date: string;
        daily_ads_count: number;
        last_ad_reward_at: string | null;
        is_banned: boolean;
      }>(
        `select stars_balance, daily_ads_date, daily_ads_count, last_ad_reward_at, is_banned
         from players where user_id = $1 for update`,
        [uid]
      );
      const pRow = pRes.rows[0];
      if (!pRow) return { ok: false as const, status: 404, error: 'player_not_found' };
      if (pRow.is_banned) return { ok: false as const, status: 403, error: 'account_banned' };

      const isSameDay = pRow.daily_ads_date === todayUtc || pRow.daily_ads_date === todayMsk;
      const usedToday = isSameDay ? Math.max(0, Number(pRow.daily_ads_count) || 0) : 0;
      if (usedToday >= AD_REWARD_CONFIG.maxPerUtcDay) {
        return { ok: false as const, status: 429, error: 'ad_daily_limit_reached' };
      }
      const lastMs = pRow.last_ad_reward_at ? Date.parse(String(pRow.last_ad_reward_at)) : 0;
      if (isSameDay && Number.isFinite(lastMs) && lastMs > 0) {
        const remSec = Math.ceil((lastMs + AD_REWARD_CONFIG.cooldownSec * 1000 - nowMs) / 1000);
        if (remSec > 0) {
          return { ok: false as const, status: 429, error: 'ad_cooldown', cooldownRemainingSec: remSec };
        }
      }

      const nextStars = Math.max(0, Number(pRow.stars_balance) || 0) + AD_REWARD_CONFIG.rewardStars;
      const nextCount = usedToday + 1;
      const dateToStore = todayMsk;

      const saveRes = await tx.query<{ state: Partial<GameState>; coins: SavedCoin[] }>(
        `select state, coins from saves where user_id = $1 for update`,
        [uid]
      );
      const existing = saveRes.rows[0];
      const hydrated = hydrateState(existing ? { state: existing.state, coins: existing.coins } : null);
      const curFocus = Math.max(0, Math.round(Number(hydrated.state.focus) || 0));
      const maxFocus = getMaxFocus(hydrated.state);
      const nextFocus = Math.max(curFocus, Math.min(maxFocus, curFocus + AD_REWARD_CONFIG.rewardFocus));
      const nextAdminRev = Math.max(0, Math.floor(Number(hydrated.state.adminRevision) || 0)) + 1;
      const nextSaveSeq = Math.max(0, Math.floor(Number(hydrated.state.saveSeq) || 0)) + 1;
      const nextState: GameState = {
        ...hydrated.state,
        focus: nextFocus,
        adminRevision: nextAdminRev,
        saveSeq: nextSaveSeq,
        donate: {
          ...hydrated.state.donate,
          starsBalance: nextStars,
          dailyAdsDate: dateToStore,
          dailyAdsCount: nextCount,
        },
      };

      await tx.query(
        `update players
         set stars_balance = $2,
             daily_ads_date = $3,
             daily_ads_count = $4,
             last_ad_reward_at = now(),
             updated_at = now()
         where user_id = $1`,
        [uid, nextStars, dateToStore, nextCount]
      );
      await tx.query(
        `insert into saves (user_id, state, coins, updated_at)
         values ($1, $2::jsonb, $3::jsonb, now())
         on conflict (user_id) do update set state = excluded.state, coins = excluded.coins, updated_at = now()`,
        [uid, JSON.stringify(nextState), JSON.stringify(hydrated.coins)]
      );

      return {
        ok: true as const,
        starsBalance: nextStars,
        dailyAdsUsed: nextCount,
        state: nextState,
      };
    });

    if (!txResult.ok) {
      return sendJson(
        {
          ok: false,
          error: txResult.error,
          ...('cooldownRemainingSec' in txResult ? { cooldownRemainingSec: txResult.cooldownRemainingSec } : {}),
        },
        txResult.status
      );
    }

    return sendJson({
      ok: true,
      starsGranted: AD_REWARD_CONFIG.rewardStars,
      focusGranted: AD_REWARD_CONFIG.rewardFocus,
      starsBalance: txResult.starsBalance,
      dailyAdsUsed: txResult.dailyAdsUsed,
      dailyAdsLimit: AD_REWARD_CONFIG.maxPerUtcDay,
      cooldownRemainingSec: AD_REWARD_CONFIG.cooldownSec,
      state: txResult.state,
    });
  }

  if (path === '/api/promo/redeem' && req.method === 'POST') {
    const uid = authUserId(req);
    if (!uid) return sendJson({ error: 'unauthorized' }, 401);
    const body = await readJson(req, 2_000);
    const code = normalizePromoCode(body?.code);
    if (!isValidPromoCode(code)) {
      return sendJson({ ok: false, error: 'invalid_promo_code' }, 400);
    }

    const txResult = await withTransaction(async (tx) => {
      const pRes = await tx.query<{ stars_balance: number; is_banned: boolean }>(
        `select stars_balance, is_banned from players where user_id = $1 for update`,
        [uid]
      );
      const pRow = pRes.rows[0];
      if (!pRow) return { ok: false as const, status: 404, error: 'player_not_found' };
      if (pRow.is_banned) return { ok: false as const, status: 403, error: 'account_banned' };

      const promoRes = await tx.query<{
        code: string;
        reward_stars: number;
        reward_cash: number;
        max_uses: number;
        used_count: number;
        active: boolean;
        expires_at: string | null;
      }>(
        `select code, reward_stars, reward_cash, max_uses, used_count, active, expires_at
         from promo_codes where code = $1 for update`,
        [code]
      );
      const promo = promoRes.rows[0];
      if (!promo || !promo.active) {
        return { ok: false as const, status: 404, error: 'promo_not_found' };
      }
      if (promo.expires_at && Date.parse(String(promo.expires_at)) <= Date.now()) {
        return { ok: false as const, status: 400, error: 'promo_expired' };
      }
      if (Number(promo.used_count) >= Number(promo.max_uses)) {
        return { ok: false as const, status: 400, error: 'promo_exhausted' };
      }

      const alreadyRes = await tx.query<{ code: string }>(
        `select code from promo_redemptions where code = $1 and user_id = $2`,
        [code, uid]
      );
      if (alreadyRes.rows.length > 0) {
        return { ok: false as const, status: 400, error: 'promo_already_redeemed' };
      }

      const rewardStars = Math.max(0, Math.floor(Number(promo.reward_stars) || 0));
      const rewardCash = Math.max(0, Number(promo.reward_cash) || 0);

      await tx.query(
        `insert into promo_redemptions (code, user_id, reward_stars, reward_cash)
         values ($1, $2, $3, $4)`,
        [code, uid, rewardStars, rewardCash]
      );
      await tx.query(
        `update promo_codes set used_count = used_count + 1 where code = $1`,
        [code]
      );

      const nextStars = Math.max(0, Number(pRow.stars_balance) || 0) + rewardStars;
      const saveRes = await tx.query<{ state: Partial<GameState>; coins: SavedCoin[] }>(
        `select state, coins from saves where user_id = $1 for update`,
        [uid]
      );
      const existing = saveRes.rows[0];
      const hydrated = hydrateState(existing ? { state: existing.state, coins: existing.coins } : null);
      const nextBalance = Number(((Number(hydrated.state.balance) || 0) + rewardCash).toFixed(2));
      const curAdminRev = Math.max(0, Math.floor(Number(hydrated.state.adminRevision) || 0));
      const nextAdminRev = curAdminRev + 1;
      const nextSaveSeq = Math.max(0, Math.floor(Number(hydrated.state.saveSeq) || 0)) + 1;
      const nextState: GameState = {
        ...hydrated.state,
        balance: nextBalance,
        adminRevision: nextAdminRev,
        saveSeq: nextSaveSeq,
        donate: {
          ...hydrated.state.donate,
          starsBalance: nextStars,
        },
      };

      await tx.query(
        `update players
         set stars_balance = $2,
             balance = greatest(balance, $3),
             updated_at = now()
         where user_id = $1`,
        [uid, nextStars, nextBalance]
      );
      await tx.query(
        `insert into saves (user_id, state, coins, updated_at)
         values ($1, $2::jsonb, $3::jsonb, now())
         on conflict (user_id) do update set state = excluded.state, coins = excluded.coins, updated_at = now()`,
        [uid, JSON.stringify(nextState), JSON.stringify(hydrated.coins)]
      );

      return {
        ok: true as const,
        code,
        rewardStars,
        rewardCash,
        starsBalance: nextStars,
        state: nextState,
      };
    });

    if (!txResult.ok) {
      return sendJson({ ok: false, error: txResult.error }, txResult.status);
    }

    return sendJson(txResult);
  }

  if (path === '/api/admin/promos' && req.method === 'GET') {
    const uid = authUserId(req);
    if (!uid || !isAdminUser(uid)) return sendJson({ error: 'forbidden' }, 403);
    const res = await db.query<{
      code: string;
      reward_stars: number;
      reward_cash: number;
      max_uses: number;
      used_count: number;
      active: boolean;
      note: string;
      expires_at: string | null;
      created_at: string;
    }>(
      `select code, reward_stars, reward_cash, max_uses, used_count, active, note, expires_at, created_at
       from promo_codes
       order by created_at desc
       limit 100`
    );
    return sendJson({
      ok: true,
      promos: res.rows.map((r) => ({
        code: r.code,
        rewardStars: Number(r.reward_stars) || 0,
        rewardCash: Number(r.reward_cash) || 0,
        maxUses: Number(r.max_uses) || 0,
        usedCount: Number(r.used_count) || 0,
        active: Boolean(r.active),
        note: String(r.note || ''),
        expiresAt: r.expires_at ? String(r.expires_at) : null,
        createdAt: String(r.created_at || ''),
      })),
    });
  }

  if (path === '/api/admin/promos' && req.method === 'POST') {
    const uid = authUserId(req);
    if (!uid || !isAdminUser(uid)) return sendJson({ error: 'forbidden' }, 403);
    const body = await readJson(req, 4_000);
    const code = normalizePromoCode(body?.code);
    if (!isValidPromoCode(code)) {
      return sendJson({ ok: false, error: 'invalid_promo_code' }, 400);
    }
    const rewardStars = Math.max(0, Math.min(5000, Math.floor(Number(body?.rewardStars) || 0)));
    const rewardCash = Math.max(0, Math.min(100000, Math.round((Number(body?.rewardCash) || 0) * 100) / 100));
    if (rewardStars <= 0 && rewardCash <= 0) {
      return sendJson({ ok: false, error: 'empty_promo_reward' }, 400);
    }
    const maxUses = Math.max(1, Math.min(1_000_000, Math.floor(Number(body?.maxUses) || 100)));
    const expiresInDays = Math.max(0, Math.min(3650, Math.floor(Number(body?.expiresInDays) || 0)));
    const expiresAt = expiresInDays > 0 ? new Date(Date.now() + expiresInDays * 86_400_000).toISOString() : null;
    const note = typeof body?.note === 'string' ? body.note.trim().slice(0, 120) : '';

    await db.query(
      `insert into promo_codes (code, reward_stars, reward_cash, max_uses, active, note, expires_at)
       values ($1, $2, $3, $4, true, $5, $6)
       on conflict (code) do update set
         reward_stars = excluded.reward_stars,
         reward_cash = excluded.reward_cash,
         max_uses = excluded.max_uses,
         active = true,
         note = excluded.note,
         expires_at = excluded.expires_at`,
      [code, rewardStars, rewardCash, maxUses, note, expiresAt]
    );

    return sendJson({
      ok: true,
      promo: { code, rewardStars, rewardCash, maxUses, active: true, note, expiresAt },
    });
  }

  if (path === '/api/admin/promos/toggle' && req.method === 'POST') {
    const uid = authUserId(req);
    if (!uid || !isAdminUser(uid)) return sendJson({ error: 'forbidden' }, 403);
    const body = await readJson(req, 2_000);
    const code = normalizePromoCode(body?.code);
    if (!isValidPromoCode(code)) {
      return sendJson({ ok: false, error: 'invalid_promo_code' }, 400);
    }
    const active = Boolean(body?.active);
    const upd = await db.query<{ code: string; active: boolean }>(
      `update promo_codes set active = $2 where code = $1 returning code, active`,
      [code, active]
    );
    if (upd.rows.length === 0) return sendJson({ ok: false, error: 'promo_not_found' }, 404);
    return sendJson({ ok: true, code: upd.rows[0].code, active: Boolean(upd.rows[0].active) });
  }

  // --- YooKassa RUB checkout (RuStore / Web only; never exposed in Google Play builds) ---
  if (path === '/api/yookassa/create-payment' && req.method === 'POST') {
    if (!yookassaEnabled) {
      return sendJson({ ok: false, error: 'yookassa_not_configured' }, 503);
    }
    const uid = authUserId(req);
    if (!uid) return sendJson({ error: 'unauthorized' }, 401);
    const banRes = await db.query<{ is_banned: boolean }>(
      `select is_banned from players where user_id = $1`,
      [uid]
    );
    if (banRes.rows[0]?.is_banned) return sendJson({ ok: false, error: 'account_banned' }, 403);

    const body = await readJson(req, 4_000);
    const skuId = typeof body?.skuId === 'string' ? body.skuId.trim() : '';
    const sku = getDonateSku(skuId);
    if (!sku) return sendJson({ ok: false, error: 'invalid_sku' }, 400);

    const saveRes = await db.query<{ state: Partial<GameState>; coins: SavedCoin[] }>(
      `select state, coins from saves where user_id = $1`,
      [uid]
    );
    const existing = saveRes.rows[0];
    const hydrated = hydrateState(existing ? { state: existing.state, coins: existing.coins } : null);
    const dryRun = applyCommand(
      hydrated.state,
      { type: 'applyVerifiedStarPurchase', skuId: sku.id, chargeId: `yk_check_${Date.now()}`, nowMs: Date.now() },
      { coins: hydrated.coins }
    );
    if (!dryRun.ok) {
      const msgRu = dryRun.msg?.ru || '';
      return sendJson({ ok: false, error: msgRu.includes('лимит') ? 'cash_pack_daily_limit' : 'already_owned' }, 400);
    }

    const rubAmount = getSkuRubPrice(sku.stars);
    const returnBase =
      (publicBaseUrl && publicBaseUrl.startsWith('https://') ? publicBaseUrl : '') ||
      (allowedOrigins[0] && allowedOrigins[0].startsWith('https://') ? allowedOrigins[0] : 'https://cryptohobo.ru');
    const returnUrl = `${returnBase.replace(/\/+$/, '')}/?yk_pay=1`;
    const idempotenceKey = `cb_${uid}_${sku.id}_${Date.now()}_${randomBytes(4).toString('hex')}`;
    const authHeader = `Basic ${Buffer.from(`${yookassaShopId}:${yookassaSecretKey}`).toString('base64')}`;

    const receiptEnabledRaw = (process.env.YOOKASSA_RECEIPT_ENABLED || '').trim().toLowerCase();
    const receiptEnabled = receiptEnabledRaw === '1' || receiptEnabledRaw === 'true';
    let receiptBlock: Record<string, unknown> | undefined;
    if (receiptEnabled) {
      const accEmailRes = await db.query<{ email: string | null }>(
        `select email from web_accounts where user_id = $1 limit 1`,
        [uid]
      );
      const rawBodyEmail = typeof body?.receiptEmail === 'string' ? body.receiptEmail.trim() : '';
      const validBodyEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawBodyEmail) ? rawBodyEmail : '';
      const fallbackEmail = (process.env.YOOKASSA_RECEIPT_FALLBACK_EMAIL || 'support@cryptohobo.ru').trim();
      const customerEmail = accEmailRes.rows[0]?.email?.trim() || validBodyEmail || fallbackEmail;
      const vatCode = Math.max(1, Math.min(6, Math.floor(Number(process.env.YOOKASSA_VAT_CODE) || 1)));
      const taxSystemRaw = Number(process.env.YOOKASSA_TAX_SYSTEM_CODE);
      receiptBlock = {
        customer: { email: customerEmail },
        items: [
          {
            description: `CryptoHobo: ${sku.ruTitle}`.slice(0, 128),
            quantity: '1.00',
            amount: { value: rubAmount.toFixed(2), currency: 'RUB' },
            vat_code: vatCode,
            payment_mode: 'full_payment',
            payment_subject: 'service',
          },
        ],
        ...(Number.isSafeInteger(taxSystemRaw) && taxSystemRaw >= 1 && taxSystemRaw <= 6
          ? { tax_system_code: taxSystemRaw }
          : {}),
      };
    }

    const ykRes = await fetch('https://api.yookassa.ru/v3/payments', {
      method: 'POST',
      signal: AbortSignal.timeout(8_000),
      headers: {
        Authorization: authHeader,
        'Idempotence-Key': idempotenceKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: { value: rubAmount.toFixed(2), currency: 'RUB' },
        capture: true,
        confirmation: { type: 'redirect', return_url: returnUrl },
        description: `CryptoHobo: ${sku.ruTitle}`,
        metadata: { userId: String(uid), skuId: sku.id },
        ...(receiptBlock ? { receipt: receiptBlock } : {}),
      }),
    });
    const ykData = (await ykRes.json().catch(() => null)) as {
      id?: string;
      confirmation?: { confirmation_url?: string };
    } | null;
    const confirmationUrl = ykData?.confirmation?.confirmation_url || '';
    if (!ykRes.ok || !ykData?.id || !confirmationUrl.startsWith('https://')) {
      return sendJson({ ok: false, error: 'yookassa_checkout_failed' }, 502);
    }
    return sendJson({
      ok: true,
      paymentId: ykData.id,
      confirmationUrl,
      rubAmount,
    });
  }

  if (path === '/api/yookassa/check-payment' && req.method === 'POST') {
    if (!yookassaEnabled) {
      return sendJson({ ok: false, error: 'yookassa_not_configured' }, 503);
    }
    const uid = authUserId(req);
    if (!uid) return sendJson({ error: 'unauthorized' }, 401);
    const body = await readJson(req, 4_000);
    const paymentId = typeof body?.paymentId === 'string' ? body.paymentId.trim() : '';
    if (!/^[A-Za-z0-9_-]{8,80}$/.test(paymentId)) {
      return sendJson({ ok: false, error: 'invalid_payment_id' }, 400);
    }

    const outcome = await verifyAndCreditYooKassaPayment(paymentId, uid);
    if (!outcome.ok) {
      return sendJson({ ok: false, error: outcome.error }, outcome.statusCode);
    }
    return sendJson({
      ok: true,
      status: outcome.paymentStatus,
      paid: outcome.paid,
      credited: outcome.credited || outcome.alreadyCredited,
      state: outcome.state,
      starsBalance: outcome.starsBalance,
    });
  }

  return null;
}
