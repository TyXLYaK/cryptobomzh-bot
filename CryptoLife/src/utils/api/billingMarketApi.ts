import type { CoinId } from '../../types/game';
import type {
  AuthoritativeMarketCandlesResponse,
  AuthoritativeMarketResponse,
  ChartTimeframe,
} from '../../core/marketFeed';
import {
  apiFetch,
  buildApiEndpoint,
  flushPendingSync,
  getActiveServerBaseUrl,
  isOfflinePreviewDetected,
  sessionState,
} from './transport';

export interface StarsInvoiceResponse {
  ok: boolean;
  invoiceUrl?: string;
  error?: string;
}

/** Requests a server-signed Telegram Stars (XTR) invoice link for a catalog SKU. */
export async function createStarsInvoice(skuId: string): Promise<StarsInvoiceResponse> {
  if (sessionState.token) await flushPendingSync();
  try {
    const res = await apiFetch('/stars/create-invoice', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(sessionState.token ? { Authorization: `Bearer ${sessionState.token}` } : {}),
      },
      body: JSON.stringify({ skuId }),
    });
    const data = (await res.json().catch(() => null)) as StarsInvoiceResponse | null;
    if (res.ok && data?.ok && data.invoiceUrl) {
      return { ok: true, invoiceUrl: String(data.invoiceUrl) };
    }
    return { ok: false, error: data?.error || 'stars_not_configured' };
  } catch {
    return { ok: false, error: 'stars_not_configured' };
  }
}

export interface StarsWalletResponse {
  ok: boolean;
  starsBalance: number;
  dailyAdsUsed: number;
  dailyAdsLimit: number;
  adRewardStars: number;
  adRewardFocus: number;
  adRewardStress: number;
  cooldownRemainingSec: number;
  rubPaymentsEnabled: boolean;
  rubProvider?: 'robokassa' | null;
  error?: string;
}

export async function fetchStarsWallet(): Promise<StarsWalletResponse | null> {
  if (!sessionState.token) return null;
  try {
    const res = await apiFetch('/stars/wallet', {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${sessionState.token}`,
      },
    });
    const data = (await res.json().catch(() => null)) as Partial<StarsWalletResponse> | null;
    if (res.ok && data?.ok) {
      return {
        ok: true,
        starsBalance: Math.max(0, Number(data.starsBalance) || 0),
        dailyAdsUsed: Math.max(0, Number(data.dailyAdsUsed) || 0),
        dailyAdsLimit: Math.max(1, Number(data.dailyAdsLimit) || 5),
        adRewardStars: Math.max(1, Number(data.adRewardStars) || 3),
        adRewardFocus: Math.max(0, Number(data.adRewardFocus) || 10),
        adRewardStress: Math.max(0, Number(data.adRewardStress) || 10),
        cooldownRemainingSec: Math.max(0, Number(data.cooldownRemainingSec) || 0),
        rubPaymentsEnabled: Boolean(data.rubPaymentsEnabled),
        rubProvider: data.rubProvider === 'robokassa' ? 'robokassa' : null,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export interface StarsSpendResponse {
  ok: boolean;
  skuId?: string;
  starsBalance?: number;
  state?: Record<string, unknown>;
  error?: string;
}

export async function spendInGameStars(skuId: string): Promise<StarsSpendResponse> {
  if (!sessionState.token) return { ok: false, error: 'unauthorized' };
  await flushPendingSync();
  try {
    const res = await apiFetch('/stars/spend', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${sessionState.token}`,
      },
      body: JSON.stringify({ skuId }),
    });
    const data = (await res.json().catch(() => null)) as StarsSpendResponse | null;
    if (res.ok && data?.ok) return data;
    return { ok: false, error: data?.error || 'spend_failed', starsBalance: data?.starsBalance };
  } catch {
    return { ok: false, error: 'network_error' };
  }
}

export interface AdRewardResponse {
  ok: boolean;
  starsGranted?: number;
  focusGranted?: number;
  stressGranted?: number;
  starsBalance?: number;
  dailyAdsUsed?: number;
  dailyAdsLimit?: number;
  cooldownRemainingSec?: number;
  state?: Record<string, unknown>;
  error?: string;
}

export async function claimAdReward(proof?: {
  txId: string;
  ts: number;
  sig: string;
}): Promise<AdRewardResponse> {
  if (!sessionState.token) return { ok: false, error: 'unauthorized' };
  await flushPendingSync();
  try {
    const res = await apiFetch('/ads/reward', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${sessionState.token}`,
      },
      body: JSON.stringify(proof ? { txId: proof.txId, ts: proof.ts, sig: proof.sig } : {}),
    });
    const data = (await res.json().catch(() => null)) as AdRewardResponse | null;
    if (res.ok && data?.ok) return data;
    return {
      ok: false,
      error: data?.error || 'ad_reward_failed',
      cooldownRemainingSec: data?.cooldownRemainingSec,
    };
  } catch {
    return { ok: false, error: 'network_error' };
  }
}

export interface PromoRedeemResponse {
  ok: boolean;
  code?: string;
  rewardStars?: number;
  rewardCash?: number;
  starsBalance?: number;
  state?: Record<string, unknown>;
  error?: string;
}

export async function redeemPromoCode(code: string): Promise<PromoRedeemResponse> {
  if (!sessionState.token) return { ok: false, error: 'unauthorized' };
  await flushPendingSync();
  try {
    const res = await apiFetch('/promo/redeem', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${sessionState.token}`,
      },
      body: JSON.stringify({ code }),
    });
    const data = (await res.json().catch(() => null)) as PromoRedeemResponse | null;
    if (res.ok && data?.ok) return data;
    return { ok: false, error: data?.error || 'promo_redeem_failed' };
  } catch {
    return { ok: false, error: 'network_error' };
  }
}

export interface AdminPromoRecord {
  code: string;
  rewardStars: number;
  rewardCash: number;
  maxUses: number;
  usedCount: number;
  active: boolean;
  note: string;
  expiresAt: string | null;
  createdAt: string;
}

export async function fetchAdminPromos(): Promise<{ ok: boolean; promos: AdminPromoRecord[]; error?: string }> {
  if (!sessionState.token) return { ok: false, promos: [], error: 'unauthorized' };
  try {
    const res = await apiFetch('/admin/promos', {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${sessionState.token}`,
      },
    });
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      promos?: AdminPromoRecord[];
      error?: string;
    } | null;
    if (res.ok && data?.ok) {
      return { ok: true, promos: Array.isArray(data.promos) ? data.promos : [] };
    }
    return { ok: false, promos: [], error: data?.error || 'fetch_failed' };
  } catch {
    return { ok: false, promos: [], error: 'network_error' };
  }
}

export async function createAdminPromo(payload: {
  code: string;
  rewardStars: number;
  rewardCash?: number;
  maxUses: number;
  expiresInDays?: number;
  note?: string;
}): Promise<{ ok: boolean; error?: string }> {
  if (!sessionState.token) return { ok: false, error: 'unauthorized' };
  try {
    const res = await apiFetch('/admin/promos', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${sessionState.token}`,
      },
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
    if (res.ok && data?.ok) return { ok: true };
    return { ok: false, error: data?.error || 'create_failed' };
  } catch {
    return { ok: false, error: 'network_error' };
  }
}

export async function toggleAdminPromo(code: string, active: boolean): Promise<{ ok: boolean; error?: string }> {
  if (!sessionState.token) return { ok: false, error: 'unauthorized' };
  try {
    const res = await apiFetch('/admin/promos/toggle', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${sessionState.token}`,
      },
      body: JSON.stringify({ code, active }),
    });
    const data = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
    if (res.ok && data?.ok) return { ok: true };
    return { ok: false, error: data?.error || 'toggle_failed' };
  } catch {
    return { ok: false, error: 'network_error' };
  }
}

export interface RubPaymentCheckResponse {
  ok: boolean;
  status?: string;
  paid?: boolean;
  credited?: boolean;
  state?: Record<string, unknown>;
  starsBalance?: number;
  error?: string;
}

export interface RobokassaCheckoutResponse {
  ok: boolean;
  provider?: 'robokassa';
  paymentId?: string;
  invId?: number;
  confirmationUrl?: string;
  rubAmount?: number;
  error?: string;
}

/** Creates a Russian RUB checkout (SBP/MIR/cards) via Robokassa on the RU server (RuStore/Web only). */
export async function createRobokassaPayment(
  skuId: string,
  opts?: { lang?: 'ru' | 'en'; returnToApp?: boolean }
): Promise<RobokassaCheckoutResponse> {
  if (!sessionState.token) return { ok: false, error: 'unauthorized' };
  await flushPendingSync();
  try {
    const res = await apiFetch('/robokassa/create-payment', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${sessionState.token}`,
      },
      body: JSON.stringify({
        skuId,
        lang: opts?.lang === 'en' ? 'en' : 'ru',
        returnToApp: Boolean(opts?.returnToApp),
      }),
    });
    const data = (await res.json().catch(() => null)) as RobokassaCheckoutResponse | null;
    if (res.ok && data?.ok && data.confirmationUrl) return data;
    return { ok: false, error: data?.error || 'robokassa_not_configured' };
  } catch {
    return { ok: false, error: 'robokassa_not_configured' };
  }
}

/** Verifies a pending Robokassa order on the server and returns updated state once ResultURL credited it. */
export async function checkRobokassaPayment(paymentIdOrInvId: string | number): Promise<RubPaymentCheckResponse> {
  if (!sessionState.token) return { ok: false, error: 'unauthorized' };
  try {
    const res = await apiFetch('/robokassa/check-payment', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${sessionState.token}`,
      },
      body: JSON.stringify({ paymentId: String(paymentIdOrInvId) }),
    });
    const data = (await res.json().catch(() => null)) as RubPaymentCheckResponse | null;
    if (res.ok && data?.ok) return data;
    return { ok: false, error: data?.error || 'check_failed' };
  } catch {
    return { ok: false, error: 'network_error' };
  }
}

export interface PaddleCheckoutResponse {
  ok: boolean;
  transactionId?: string;
  checkoutUrl?: string;
  env?: 'sandbox' | 'production';
  amountUsdCents?: number;
  error?: string;
}

/** Creates an authenticated Paddle Billing checkout transaction for USD card/Apple Pay/Google Pay. */
export async function createPaddleCheckout(skuId: string): Promise<PaddleCheckoutResponse> {
  if (!sessionState.token) return { ok: false, error: 'unauthorized' };
  await flushPendingSync();
  try {
    const res = await apiFetch('/paddle/create-checkout', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${sessionState.token}`,
      },
      body: JSON.stringify({ skuId }),
    });
    const data = (await res.json().catch(() => null)) as PaddleCheckoutResponse | null;
    if (res.ok && data?.ok && data.transactionId) {
      return {
        ok: true,
        transactionId: String(data.transactionId),
        checkoutUrl: typeof data.checkoutUrl === 'string' ? data.checkoutUrl : '',
        env: data.env === 'production' ? 'production' : 'sandbox',
        amountUsdCents: Number(data.amountUsdCents) || 0,
      };
    }
    return { ok: false, error: data?.error || 'paddle_not_configured' };
  } catch {
    return { ok: false, error: 'paddle_not_configured' };
  }
}



/**
 * Fetches server-authoritative global coin prices & synchronized news.
 * Pass `sinceTick` for a lightweight (~350B) delta update containing only new ticks.
 */
export async function fetchAuthoritativeMarket(
  sinceTick?: number | null
): Promise<AuthoritativeMarketResponse | null> {
  if (isOfflinePreviewDetected()) return null;
  const qs =
    typeof sinceTick === 'number' && Number.isSafeInteger(sinceTick) && sinceTick > 0
      ? `?since=${sinceTick}`
      : '';
  try {
    const res = await apiFetch(`/market${qs}`, {
      method: 'GET',
      headers: {
      },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as AuthoritativeMarketResponse | null;
    if (!data || !data.ok || typeof data.tickSeq !== 'number') return null;
    return data;
  } catch {
    return null;
  }
}

export async function fetchMarketCandles(
  coinId: CoinId,
  tf: Exclude<ChartTimeframe, '2m'>
): Promise<AuthoritativeMarketCandlesResponse | null> {
  if (isOfflinePreviewDetected()) return null;
  try {
    const res = await apiFetch(
      `/market/candles?coin=${encodeURIComponent(coinId)}&tf=${encodeURIComponent(tf)}`,
      {
        method: 'GET',
        headers: {
        },
      }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as AuthoritativeMarketCandlesResponse | null;
    if (!data || !data.ok || !Array.isArray(data.candles)) return null;
    return data;
  } catch {
    return null;
  }
}


/** Returns the live Server-Sent Events URL for the active VPS (EU or Moscow) or local dev API. */
export function getMarketStreamUrl(): string | null {
  if (isOfflinePreviewDetected()) return null;
  return buildApiEndpoint(getActiveServerBaseUrl(), '/market/stream');
}
