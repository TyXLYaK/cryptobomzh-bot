import type { CoinId } from '../../types/game';
import { apiFetch, request, sessionState } from './transport';

export interface RemoteP2POrder {
  id: number;
  makerUserId: number;
  isOwn: boolean;
  makerNick: string;
  makerAvatar: string;
  makerTag: string;
  makerOnline: boolean;
  makerSleeping?: boolean;
  makerRatingPct: number | null;
  makerRatedDeals: number;
  makerScamStrikes: number;
  makerCompletionPct?: number | null;
  makerAvgResponseSec?: number | null;
  makerLikes?: number;
  makerDislikes?: number;
  side: 'buy' | 'sell';
  coinId: CoinId;
  qty: number;
  rate: number;
  usdTotal: number;
  method: string;
  createdAt: string;
}

export interface RemoteP2PDeal {
  id: number;
  orderId: number;
  makerUserId: number;
  takerUserId: number;
  buyerUserId: number;
  sellerUserId: number;
  myRole: 'buyer' | 'seller';
  amIMaker: boolean;
  buyerNick: string;
  buyerAvatar: string;
  sellerNick: string;
  sellerAvatar: string;
  counterpartyUserId: number;
  counterpartyNick: string;
  counterpartyAvatar: string;
  counterpartyOnline: boolean;
  counterpartyRatingPct: number | null;
  counterpartyRatedDeals: number;
  counterpartyScamStrikes: number;
  counterpartyCompletionPct?: number | null;
  counterpartyAvgResponseSec?: number | null;
  counterpartyLikes?: number;
  counterpartyDislikes?: number;
  makerNick: string;
  takerNick: string;
  coinId: CoinId;
  qty: number;
  rate: number;
  usdTotal: number;
  feeRate: number;
  method: string;
  makerEscrowLocked: boolean;
  takerEscrowLocked: boolean;
  payerMarkedPaidAt: string | null;
  status:
    | 'active'
    | 'paid'
    | 'completed'
    | 'disputed_scam_caught'
    | 'completed_scam'
    | 'cancelled'
    | 'expired';
  expiredFault?: 'maker' | 'taker' | null;
  expiresAt: string;
  settledAt: string | null;
  createdAt: string;
  canReview: boolean;
  allowedMinStars: number;
  allowedMaxStars: number;
  allowScamFlag: boolean;
}

export interface RemoteP2PDealMessage {
  id: number;
  senderUserId: number;
  senderNick: string;
  senderAvatar: string;
  isSelf: boolean;
  isSystem: boolean;
  text: string;
  createdAt: string;
}

export interface RemoteP2PReviewItem {
  id: number;
  dealId: number;
  reviewerUserId: number;
  reviewerNick: string;
  reviewerAvatar: string;
  sentiment: 'like' | 'dislike';
  comment: string;
  verifiedOutcome: string;
  createdAt: string;
}

export interface RemoteP2PReviewsResponse {
  ok: boolean;
  targetUserId: number;
  nick: string;
  avatar: string;
  likesCount: number;
  dislikesCount: number;
  reviews: RemoteP2PReviewItem[];
}

export interface RemoteP2PBoardResponse {
  ok: boolean;
  me: {
    userId: number;
    trust: {
      ratingPct: number | null;
      ratedDeals: number;
      scamStrikes: number;
      dealsToday: number;
      completionPct?: number | null;
      avgResponseSec?: number | null;
      speedPct?: number | null;
      seasonNumber?: number;
      prevSeasonRatingPct?: number | null;
      likesCount?: number;
      dislikesCount?: number;
      autoSleepMin?: number;
      manualOffline?: boolean;
    };
    profile: {
      tier: 'newbie' | 'elite' | 'trusted' | 'standard' | 'shaky' | 'scammer';
      maxDealUsd: number;
      maxDealsPerDay: number;
      p2pFeeRate: number;
    };
  };
  orders: RemoteP2POrder[];
  deals: RemoteP2PDeal[];
  unclaimedSettlementsCount: number;
}

export interface P2PMutationResponse {
  ok: boolean;
  error?: string;
  maxDealUsd?: number;
  limit?: number;
  adminRevision?: number;
  balanceDelta?: number;
  coinDeltas?: Record<string, number>;
  dealsCountDelta?: number;
  seasonP2pProfit?: number;
  dealId?: number;
  status?: string;
  scammed?: boolean;
  scamCaught?: boolean;
  verifiedHonest?: boolean;
  rewardUsd?: number;
  claimedCount?: number;
  reasons?: string[];
  autoSleepMin?: number;
  manualOffline?: boolean;
  minRate?: number;
  maxRate?: number;
  maxDeviationPct?: number;
  requiredCollateral?: number;
}

async function p2pPost(path: string, body: Record<string, unknown> = {}): Promise<P2PMutationResponse> {
  if (!sessionState.token) return { ok: false, error: 'offline' };
  try {
    const res = await apiFetch(path, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${sessionState.token}`,
      },
      body: JSON.stringify(body),
    });
    const data = (await res.json().catch(() => null)) as P2PMutationResponse | null;
    if (res.ok && data?.ok) return data;
    return {
      ok: false,
      error: data?.error || 'request_failed',
      maxDealUsd: data?.maxDealUsd,
      limit: data?.limit,
    };
  } catch {
    return { ok: false, error: 'network_error' };
  }
}

export async function fetchP2PBoard(): Promise<RemoteP2PBoardResponse | null> {
  if (!sessionState.token) return null;
  const res = await request('/p2p/board');
  return res && res.ok ? (res as RemoteP2PBoardResponse) : null;
}

export async function updateP2PSettingsRemote(params: {
  autoSleepMin: number;
  manualOffline: boolean;
}): Promise<P2PMutationResponse> {
  return p2pPost('/p2p/settings', params);
}

export async function fetchP2PReviews(userId?: number): Promise<RemoteP2PReviewsResponse | null> {
  if (!sessionState.token) return null;
  const qs = userId && Number.isSafeInteger(userId) && userId > 0 ? `?userId=${userId}` : '';
  const res = await request(`/p2p/reviews${qs}`);
  return res && res.ok ? (res as RemoteP2PReviewsResponse) : null;
}

export async function createP2POrderRemote(params: {
  side: 'buy' | 'sell';
  coinId: CoinId;
  qty: number;
  rate: number;
  method: string;
}): Promise<P2PMutationResponse> {
  return p2pPost('/p2p/orders/create', params);
}

export async function cancelP2POrderRemote(orderId: number): Promise<P2PMutationResponse> {
  return p2pPost('/p2p/orders/cancel', { orderId });
}

export async function takeP2POrderRemote(orderId: number): Promise<P2PMutationResponse> {
  return p2pPost('/p2p/orders/take', { orderId });
}

export async function fetchP2PDealMessages(
  dealId: number
): Promise<{ dealStatus: string; messages: RemoteP2PDealMessage[] } | null> {
  if (!sessionState.token) return null;
  const res = await request(`/p2p/deals/messages?dealId=${dealId}`);
  if (!res || !res.ok || !Array.isArray(res.messages)) return null;
  return { dealStatus: String(res.dealStatus || ''), messages: res.messages as RemoteP2PDealMessage[] };
}

export async function sendP2PDealMessageRemote(
  dealId: number,
  text: string
): Promise<{ ok: boolean; error?: string }> {
  const res = await p2pPost('/p2p/deals/messages', { dealId, text });
  return { ok: res.ok, error: res.error };
}

export async function markP2PDealPaidRemote(
  dealId: number,
  attemptScam = false
): Promise<P2PMutationResponse> {
  return p2pPost('/p2p/deals/mark-paid', { dealId, attemptScam });
}

export async function releaseP2PDealRemote(dealId: number): Promise<P2PMutationResponse> {
  return p2pPost('/p2p/deals/release', { dealId });
}

export async function disputeP2PDealRemote(dealId: number): Promise<P2PMutationResponse> {
  return p2pPost('/p2p/deals/dispute', { dealId });
}

export async function submitP2PReviewRemote(params: {
  dealId: number;
  sentiment: 'like' | 'dislike';
  comment: string;
}): Promise<P2PMutationResponse> {
  return p2pPost('/p2p/reviews/submit', {
    dealId: params.dealId,
    sentiment: params.sentiment,
    rating: params.sentiment === 'like' ? 5 : 1,
    comment: params.comment,
  });
}

export async function claimP2PSettlementsRemote(): Promise<P2PMutationResponse> {
  return p2pPost('/p2p/settlements/claim', {});
}
