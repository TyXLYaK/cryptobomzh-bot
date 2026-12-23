import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { db, withTransaction } from '../db';
import { getDonateSku } from '../../src/core/donate';
import { applyCommand } from '../../src/core/commands';
import { hydrateState, type SavedCoin } from '../../src/core/save';
import {
  AD_REWARD_CONFIG,
  getSkuRubPrice,
  getUtcDateKey,
  isValidPromoCode,
  normalizePromoCode,
} from '../../src/core/promosAndAds';
import type { GameState } from '../../src/types/game';
import { getMaxFocus, getMaxStress } from '../../src/utils/gameEngine';
import {
  buildRobokassaPaymentUrl,
  parseRobokassaInvId,
  verifyRobokassaResultSignature,
  type RobokassaReceipt,
} from '../robokassa';

export interface BillingRoutesContext {
  req: Request;
  path: string;
  sendJson: (data: unknown, status?: number) => Response;
  readJson: (req: Request, maxBytes: number) => Promise<Record<string, unknown> | null>;
  authUserId: (req: Request) => number | null;
  isAdminUser: (uid: number | null) => boolean;
  allowedOrigins: string[];
  publicBaseUrl: string;
}

const AD_SSV_TX_ID_RE = /^[A-Za-z0-9_.:-]{6,128}$/;
const AD_SSV_HEX_SHA256_RE = /^[0-9a-f]{64}$/i;
const AD_SSV_MAX_SKEW_MS = 10 * 60 * 1000;

export type AdSsvVerifyResult =
  | { ok: true; txId: string }
  | { ok: false; error: 'invalid_ad_tx_id' | 'ad_ssv_expired' | 'invalid_ad_ssv_signature' };

export function verifyAdSsvSignature(params: {
  secret: string;
  userId: number;
  txId: unknown;
  ts: unknown;
  sig: unknown;
  nowMs?: number;
}): AdSsvVerifyResult {
  const cleanTxId = typeof params.txId === 'string' ? params.txId.trim() : '';
  if (!AD_SSV_TX_ID_RE.test(cleanTxId)) {
    return { ok: false, error: 'invalid_ad_tx_id' };
  }

  const tsNum = typeof params.ts === 'number'
    ? params.ts
    : (typeof params.ts === 'string' && params.ts.trim() !== '' ? Number(params.ts.trim()) : NaN);
  if (!Number.isFinite(tsNum) || tsNum <= 0) {
    return { ok: false, error: 'ad_ssv_expired' };
  }
  const tsInt = Math.trunc(tsNum);
  const tsMs = tsInt < 1e12 ? tsInt * 1000 : tsInt;
  const nowMs = params.nowMs ?? Date.now();
  if (Math.abs(nowMs - tsMs) > AD_SSV_MAX_SKEW_MS) {
    return { ok: false, error: 'ad_ssv_expired' };
  }

  const cleanSig = typeof params.sig === 'string' ? params.sig.trim() : '';
  if (!AD_SSV_HEX_SHA256_RE.test(cleanSig)) {
    return { ok: false, error: 'invalid_ad_ssv_signature' };
  }

  const expectedHex = createHmac('sha256', params.secret)
    .update(`${params.userId}:${cleanTxId}:${tsInt}`)
    .digest('hex');

  const expectedBuf = Buffer.from(expectedHex, 'hex');
  const actualBuf = Buffer.from(cleanSig.toLowerCase(), 'hex');
  if (expectedBuf.length !== actualBuf.length || !timingSafeEqual(expectedBuf, actualBuf)) {
    return { ok: false, error: 'invalid_ad_ssv_signature' };
  }

  return { ok: true, txId: cleanTxId };
}

export async function handleBillingRoutes(ctx: BillingRoutesContext): Promise<Response | null> {
  const { req, path, sendJson, readJson, authUserId, isAdminUser } = ctx;

  const robokassaMerchantLogin = (process.env.ROBOKASSA_MERCHANT_LOGIN || '').trim();
  const robokassaPassword1 = (process.env.ROBOKASSA_PASSWORD_1 || '').trim();
  const robokassaPassword2 = (process.env.ROBOKASSA_PASSWORD_2 || '').trim();
  const robokassaEnabled = Boolean(robokassaMerchantLogin && robokassaPassword1 && robokassaPassword2);
  const rubProvider: 'robokassa' | null = robokassaEnabled ? 'robokassa' : null;

  const creditRubPurchaseTx = async (
    tx: { query: typeof db.query },
    params: {
      targetUid: number;
      sku: NonNullable<ReturnType<typeof getDonateSku>>;
      chargeId: string;
      provider: 'robokassa';
      paidCents: number;
    }
  ) => {
    const { targetUid, sku, chargeId, provider, paidCents } = params;
    await tx.query(
      `insert into players (user_id) values ($1) on conflict (user_id) do nothing`,
      [targetUid]
    );
    const inserted = await tx.query<{ charge_id: string }>(
      `insert into star_purchases (charge_id, user_id, sku_id, stars_amount, provider, currency, amount_cents)
       values ($1, $2, $3, $4, $5, 'RUB', $6)
       on conflict (charge_id) do nothing
       returning charge_id`,
      [chargeId, targetUid, sku.id, sku.stars, provider, paidCents]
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
    } else {
      const pCur = await tx.query<{ stars_balance: number }>(
        `select stars_balance from players where user_id = $1`,
        [targetUid]
      );
      if (pCur.rows[0]) {
        syncedStarsBalance = Math.max(0, Math.floor(Number(pCur.rows[0].stars_balance) || 0));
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
  };

  // --- Premium Stars Wallet, Rewarded Ads, Promo Codes & Robokassa RUB ----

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
      adRewardStress: AD_REWARD_CONFIG.rewardStress,
      cooldownRemainingSec,
      rubPaymentsEnabled: robokassaEnabled,
      rubProvider,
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
    const adSsvSecret = (process.env.AD_SSV_SECRET || '').trim();
    let verifiedTxId: string | null = null;
    if (adSsvSecret) {
      const body = await readJson(req, 4_096);
      const ssvCheck = verifyAdSsvSignature({
        secret: adSsvSecret,
        userId: uid,
        txId: body?.txId,
        ts: body?.ts,
        sig: body?.sig,
        nowMs,
      });
      if (!ssvCheck.ok) {
        return sendJson({ ok: false, error: ssvCheck.error }, 403);
      }
      verifiedTxId = ssvCheck.txId;
    }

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

      if (verifiedTxId) {
        const receiptRes = await tx.query<{ tx_id: string }>(
          `insert into ad_reward_receipts (tx_id, user_id)
           values ($1, $2)
           on conflict (tx_id) do nothing
           returning tx_id`,
          [verifiedTxId, uid]
        );
        if (receiptRes.rows.length === 0) {
          return { ok: false as const, status: 409, error: 'ad_reward_already_claimed' };
        }
      }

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
      const curStress = Math.max(0, Math.round(Number(hydrated.state.stress) || 0));
      const maxStress = getMaxStress(hydrated.state);
      const nextStress = Math.max(curStress, Math.min(maxStress, curStress + AD_REWARD_CONFIG.rewardStress));
      const nextAdminRev = Math.max(0, Math.floor(Number(hydrated.state.adminRevision) || 0)) + 1;
      const nextSaveSeq = Math.max(0, Math.floor(Number(hydrated.state.saveSeq) || 0)) + 1;
      const nextState: GameState = {
        ...hydrated.state,
        focus: nextFocus,
        stress: nextStress,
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
      stressGranted: AD_REWARD_CONFIG.rewardStress,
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

  // --- Robokassa RUB checkout (RuStore / Web only; never exposed in Google Play builds) ---
  if (path === '/api/robokassa/create-payment' && req.method === 'POST') {
    if (!robokassaEnabled) {
      return sendJson({ ok: false, error: 'robokassa_not_configured' }, 503);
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
      { type: 'applyVerifiedStarPurchase', skuId: sku.id, chargeId: `rk_check_${Date.now()}`, nowMs: Date.now() },
      { coins: hydrated.coins }
    );
    if (!dryRun.ok) {
      const msgRu = dryRun.msg?.ru || '';
      return sendJson({ ok: false, error: msgRu.includes('лимит') ? 'cash_pack_daily_limit' : 'already_owned' }, 400);
    }

    const rubAmount = getSkuRubPrice(sku.stars);
    const testModeRaw = (process.env.ROBOKASSA_TEST_MODE || '').trim().toLowerCase();
    const isTest = testModeRaw === '1' || testModeRaw === 'true';

    const orderRes = await db.query<{ inv_id: number }>(
      `insert into robokassa_orders (user_id, sku_id, amount_rub, status, is_test)
       values ($1, $2, $3, 'pending', $4)
       returning inv_id`,
      [uid, sku.id, rubAmount, isTest]
    );
    const invId = Number(orderRes.rows[0]?.inv_id);
    if (!Number.isSafeInteger(invId) || invId <= 0) {
      return sendJson({ ok: false, error: 'robokassa_order_failed' }, 500);
    }

    const accEmailRes = await db.query<{ email: string | null }>(
      `select email from web_accounts where user_id = $1 limit 1`,
      [uid]
    );
    const customerEmail = accEmailRes.rows[0]?.email?.trim() || undefined;

    const receiptEnabledRaw = (process.env.ROBOKASSA_RECEIPT_ENABLED || '').trim().toLowerCase();
    const receiptEnabled = receiptEnabledRaw === '1' || receiptEnabledRaw === 'true';
    let receipt: RobokassaReceipt | undefined;
    if (receiptEnabled) {
      const allowedTaxes = new Set(['none', 'vat0', 'vat10', 'vat20', 'vat110', 'vat120']);
      const rawTax = (process.env.ROBOKASSA_TAX || 'none').trim().toLowerCase();
      const tax = (allowedTaxes.has(rawTax) ? rawTax : 'none') as RobokassaReceipt['items'][number]['tax'];
      const allowedSno = new Set(['osn', 'usn_income', 'usn_income_outcome', 'envd', 'esn', 'patent']);
      const rawSno = (process.env.ROBOKASSA_SNO || '').trim().toLowerCase();
      receipt = {
        ...(allowedSno.has(rawSno) ? { sno: rawSno as RobokassaReceipt['sno'] } : {}),
        items: [
          {
            name: `CryptoHobo: ${sku.ruTitle}`.slice(0, 128),
            quantity: 1,
            sum: Number(rubAmount.toFixed(2)),
            payment_method: 'full_payment',
            payment_object: 'service',
            tax,
          },
        ],
      };
    }

    const confirmationUrl = buildRobokassaPaymentUrl({
      merchantLogin: robokassaMerchantLogin,
      password1: robokassaPassword1,
      invId,
      outSumRub: rubAmount,
      description: `CryptoHobo: ${sku.ruTitle}`,
      userId: uid,
      skuId: sku.id,
      returnToApp: body?.returnToApp === true,
      isTest,
      email: customerEmail,
      receipt,
      culture: body?.lang === 'en' ? 'en' : 'ru',
    });

    return sendJson({
      ok: true,
      provider: 'robokassa',
      paymentId: `rk_${invId}`,
      invId,
      confirmationUrl,
      rubAmount,
    });
  }

  if (path === '/api/robokassa/result' && (req.method === 'POST' || req.method === 'GET')) {
    const plain = (text: string, status: number) =>
      new Response(text, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });

    if (!robokassaEnabled) return plain('robokassa not configured', 503);

    const params: Record<string, string> = {};
    if (req.method === 'POST') {
      const rawBody = await req.text().catch(() => '');
      if (rawBody.length > 16_000) return plain('payload too large', 413);
      const form = new URLSearchParams(rawBody);
      for (const [k, v] of form.entries()) {
        params[k] = v;
      }
    } else {
      const u = new URL(req.url);
      for (const [k, v] of u.searchParams.entries()) {
        params[k] = v;
      }
    }

    const outSum = params.OutSum ?? params.outSum ?? '';
    const invIdRaw = params.InvId ?? params.invId ?? '';
    const signatureValue = params.SignatureValue ?? params.signatureValue ?? '';

    const sigValid = verifyRobokassaResultSignature({
      password2: robokassaPassword2,
      outSum,
      invId: invIdRaw,
      signatureValue,
      params,
    });
    if (!sigValid) return plain('bad sign', 403);

    const invId = parseRobokassaInvId(invIdRaw);
    if (!invId) return plain('bad invId', 400);

    const paidValue = Number(outSum);
    if (!Number.isFinite(paidValue) || paidValue <= 0) return plain('bad sum', 400);

    const result = await withTransaction(async (tx) => {
      const ordRes = await tx.query<{
        inv_id: number;
        user_id: number;
        sku_id: string;
        amount_rub: string | number;
        status: string;
      }>(
        `select inv_id, user_id, sku_id, amount_rub, status
         from robokassa_orders
         where inv_id = $1
         for update`,
        [invId]
      );
      const order = ordRes.rows[0];
      if (!order) return { ok: false as const, status: 404, msg: 'order not found' };

      if (order.status === 'paid') {
        return { ok: true as const };
      }

      const expectedRub = Number(order.amount_rub);
      if (!Number.isFinite(expectedRub) || paidValue + 0.01 < expectedRub) {
        return { ok: false as const, status: 400, msg: 'amount mismatch' };
      }

      if (params.Shp_user && String(order.user_id) !== params.Shp_user) {
        return { ok: false as const, status: 403, msg: 'user mismatch' };
      }
      if (params.Shp_sku && order.sku_id !== params.Shp_sku) {
        return { ok: false as const, status: 403, msg: 'sku mismatch' };
      }

      const sku = getDonateSku(order.sku_id);
      if (!sku) return { ok: false as const, status: 400, msg: 'invalid sku' };

      await creditRubPurchaseTx(tx, {
        targetUid: Number(order.user_id),
        sku,
        chargeId: `rk_${invId}`,
        provider: 'robokassa',
        paidCents: Math.round(paidValue * 100),
      });

      await tx.query(
        `update robokassa_orders
         set status = 'paid', paid_at = now()
         where inv_id = $1`,
        [invId]
      );

      return { ok: true as const };
    });

    if (!result.ok) {
      return plain(result.msg, result.status);
    }
    return plain(`OK${invId}`, 200);
  }

  if (path === '/api/robokassa/check-payment' && req.method === 'POST') {
    const uid = authUserId(req);
    if (!uid) return sendJson({ error: 'unauthorized' }, 401);
    const body = await readJson(req, 4_000);
    const invId = parseRobokassaInvId(body?.invId ?? body?.paymentId);
    if (!invId) return sendJson({ ok: false, error: 'invalid_payment_id' }, 400);

    const ordRes = await db.query<{
      inv_id: number;
      status: string;
    }>(
      `select inv_id, status from robokassa_orders where inv_id = $1 and user_id = $2`,
      [invId, uid]
    );
    const order = ordRes.rows[0];
    if (!order) return sendJson({ ok: false, error: 'order_not_found' }, 404);

    if (order.status === 'paid') {
      const [saveRes, playerRes] = await Promise.all([
        db.query<{ state: Partial<GameState>; coins: SavedCoin[] }>(
          `select state, coins from saves where user_id = $1`,
          [uid]
        ),
        db.query<{ stars_balance: number }>(
          `select stars_balance from players where user_id = $1`,
          [uid]
        ),
      ]);
      const existing = saveRes.rows[0];
      const hydrated = hydrateState(existing ? { state: existing.state, coins: existing.coins } : null);
      const starsBalance = Math.max(
        0,
        Math.floor(Number(playerRes.rows[0]?.stars_balance ?? hydrated.state.donate?.starsBalance) || 0)
      );
      return sendJson({
        ok: true,
        status: 'succeeded',
        paid: true,
        credited: true,
        state: {
          ...hydrated.state,
          donate: { ...hydrated.state.donate, starsBalance },
        },
        starsBalance,
      });
    }

    if (order.status === 'failed') {
      return sendJson({ ok: true, status: 'canceled', paid: false, credited: false });
    }

    return sendJson({ ok: true, status: 'pending', paid: false, credited: false });
  }

  return null;
}
