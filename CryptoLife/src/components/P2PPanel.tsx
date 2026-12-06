import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Clock,
  Filter,
  Handshake,
  Lock,
  MessageSquare,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Skull,
  Star,
  X,
} from 'lucide-react';
import {
  getP2PTrustProfile,
  P2P_RULES,
  P2P_TRUST_TIERS,
  type P2PTrustSummary,
} from '../core/p2pTrust';
import { buildSyncPayload } from '../core/achievements';
import type { Coin, CoinId, GameState } from '../types/game';
import {
  cancelP2POrderRemote,
  claimP2PSettlementsRemote,
  createP2POrderRemote,
  disputeP2PDealRemote,
  fetchP2PBoard,
  fetchP2PDealMessages,
  markP2PDealPaidRemote,
  releaseP2PDealRemote,
  sendP2PDealMessageRemote,
  submitP2PReviewRemote,
  syncNow,
  takeP2POrderRemote,
  type P2PMutationResponse,
  type RemoteP2PBoardResponse,
  type RemoteP2PDeal,
  type RemoteP2PDealMessage,
  type RemoteP2POrder,
} from '../utils/api';
import { formatCoinQty, formatUsd, formatUsdUnit } from '../utils/gameEngine';
import type { SoundKind } from '../utils/soundFx';

export type P2PSubtab = 'deals' | 'active' | 'trust';

const PAYMENT_METHODS = [
  'СБП / Карта',
  'Тинькофф / Сбер',
  'USDT TRC-20',
  'Наличные / Курьер',
  'TON Wallet',
] as const;

interface P2PPanelProps {
  state: GameState;
  coins: Coin[];
  nowMs: number;
  sessionReady: boolean;
  subtab: P2PSubtab;
  onSetSubtab: (sub: P2PSubtab) => void;
  onApplyServerDelta: (res: P2PMutationResponse, logText?: string) => void;
  onUpdateTrust: (trust: P2PTrustSummary) => void;
  notify: (msg: string) => void;
  playSfx: (kind: SoundKind) => void;
}

function formatTrustBadge(
  ratingPct: number | null,
  ratedDeals: number,
  scamStrikes: number,
  lang: 'ru' | 'en'
): { text: string; cls: string } {
  const profile = getP2PTrustProfile({ ratingPct, ratedDeals, scamStrikes, dealsToday: 0 });
  if (profile.tier === 'scammer') {
    return {
      text:
        lang === 'en'
          ? `🚨 Scammer ${ratingPct !== null ? `${ratingPct.toFixed(0)}%` : ''} (${scamStrikes})`
          : `🚨 Кидала ${ratingPct !== null ? `${ratingPct.toFixed(0)}%` : ''} (${scamStrikes})`,
      cls: 'bg-rose-500/15 border-rose-500/45 text-rose-300',
    };
  }
  if (profile.isProbation) {
    return {
      text:
        lang === 'en'
          ? `🌱 Newbie (${ratedDeals}/10)`
          : `🌱 Новичок (${ratedDeals}/10)`,
      cls: 'bg-slate-800/80 border-slate-700 text-slate-300',
    };
  }
  if (profile.tier === 'elite') {
    return {
      text: `👑 ${ratingPct?.toFixed(1)}% (${ratedDeals})`,
      cls: 'bg-emerald-500/15 border-emerald-400/45 text-emerald-300',
    };
  }
  if (profile.tier === 'trusted') {
    return {
      text: `🛡️ ${ratingPct?.toFixed(1)}% (${ratedDeals})`,
      cls: 'bg-sky-500/15 border-sky-400/45 text-sky-300',
    };
  }
  if (profile.tier === 'shaky') {
    return {
      text: `⚠️ ${ratingPct?.toFixed(1)}% (${ratedDeals})`,
      cls: 'bg-amber-500/15 border-amber-400/45 text-amber-300',
    };
  }
  return {
    text: `⚖️ ${ratingPct?.toFixed(1)}% (${ratedDeals})`,
    cls: 'bg-slate-800/80 border-slate-600 text-slate-200',
  };
}

function mapP2PError(error: string | undefined, lang: 'ru' | 'en', extra?: P2PMutationResponse): string {
  const en = lang === 'en';
  switch (error) {
    case 'offline':
      return en ? 'Online session required for player P2P' : 'Для P2P с игроками нужна онлайн-сессия';
    case 'insufficient_balance':
      return en ? 'Not enough USD balance for server escrow' : 'Не хватает USD для заморозки в эскроу';
    case 'insufficient_coins':
      return en ? 'Not enough coins for server escrow' : 'Не хватает монет для заморозки в эскроу';
    case 'min_order_10_usd':
      return en ? 'Minimum order is $10' : 'Минимальная сумма ордера — $10';
    case 'deal_limit_exceeded':
      return en
        ? `Exceeds your trust deal limit ($${extra?.maxDealUsd ?? 150})`
        : `Превышен ваш лимит за сделку ($${extra?.maxDealUsd ?? 150})`;
    case 'daily_p2p_limit_reached':
      return en
        ? `Daily P2P limit reached (${extra?.limit ?? 4}/day)`
        : `Дневной лимит P2P-обменов исчерпан (${extra?.limit ?? 4}/день)`;
    case 'max_open_orders_reached':
      return en ? 'Max 3 open orders at once' : 'Максимум 3 активных ордера одновременно';
    case 'cannot_take_own_order':
      return en ? 'You cannot take your own order' : 'Нельзя взять свой собственный ордер';
    case 'order_already_taken':
    case 'order_unavailable':
      return en ? 'Order was already taken by another player' : 'Ордер уже забрал другой игрок';
    case 'deal_expired':
      return en ? 'Deal timer expired' : 'Время сделки истекло';
    case 'scammer_cannot_review_victim':
      return en ? 'Verified scammer cannot rate the victim' : 'Кидала не может оставить отзыв жертве';
    case 'already_reviewed':
      return en ? 'You already reviewed this deal' : 'Отзыв по этой сделке уже оставлен';
    default:
      return en ? 'P2P operation failed' : 'Не удалось выполнить P2P-операцию';
  }
}

export const P2PPanel: React.FC<P2PPanelProps> = ({
  state,
  coins,
  nowMs,
  sessionReady,
  subtab,
  onSetSubtab,
  onApplyServerDelta,
  onUpdateTrust,
  notify,
  playSfx,
}) => {
  const en = state.lang === 'en';
  const [board, setBoard] = useState<RemoteP2PBoardResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  // Filters for high player volume
  const [filterSide, setFilterSide] = useState<'all' | 'buy' | 'sell'>('all');
  const [filterCoin, setFilterCoin] = useState<string>('ALL');
  const [filterMethod, setFilterMethod] = useState<string>('ALL');
  const [filterMinTrust, setFilterMinTrust] = useState<'all' | 'no_scam' | '75' | '90' | '98'>('all');
  const [filterQuery, setFilterQuery] = useState('');
  const [sortBy, setSortBy] = useState<'newest' | 'best_rate' | 'trust' | 'amount'>('newest');
  const [filtersOpen, setFiltersOpen] = useState(false);

  // Create order form
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [ordSide, setOrdSide] = useState<'buy' | 'sell'>('sell');
  const [ordCoin, setOrdCoin] = useState<CoinId>('BTC');
  const [ordUsdInput, setOrdUsdInput] = useState('50');
  const [ordRateInput, setOrdRateInput] = useState('');
  const [ordMethod, setOrdMethod] = useState<string>(PAYMENT_METHODS[0]);

  // Active Deal Chat Room
  const [activeDealId, setActiveDealId] = useState<number | null>(null);
  const [dealMessages, setDealMessages] = useState<RemoteP2PDealMessage[]>([]);
  const [chatText, setChatText] = useState('');
  const [sendingMsg, setSendingMsg] = useState(false);
  const [confirmScamDealId, setConfirmScamDealId] = useState<number | null>(null);
  const chatBottomRef = useRef<HTMLDivElement | null>(null);

  // Auto-popup Review Modal
  const [reviewDeal, setReviewDeal] = useState<RemoteP2PDeal | null>(null);
  const [reviewStars, setReviewStars] = useState<number>(5);
  const [reviewComment, setReviewComment] = useState('');
  const dismissedReviewIdsRef = useRef<Set<number>>(new Set());

  const currentTrust: P2PTrustSummary = board?.me?.trust ?? state.p2pTrust ?? {
    ratingPct: null,
    ratedDeals: 0,
    scamStrikes: 0,
    dealsToday: 0,
  };
  const myProfile = useMemo(() => getP2PTrustProfile(currentTrust), [currentTrust]);

  const coinPriceMap = useMemo(() => {
    const m = new Map<CoinId, number>();
    for (const c of coins) m.set(c.id, c.price);
    return m;
  }, [coins]);

  const refreshBoard = useCallback(
    async (silent = false) => {
      if (!sessionReady) return;
      if (!silent) setLoading(true);
      try {
        const data = await fetchP2PBoard();
        if (!data) return;
        setBoard(data);
        onUpdateTrust(data.me.trust);

        // Automatically claim pending settlements (e.g., if counterparty released while we were offline)
        if (data.unclaimedSettlementsCount > 0) {
          const claimed = await claimP2PSettlementsRemote();
          if (claimed.ok && (claimed.claimedCount || 0) > 0) {
            onApplyServerDelta(claimed, claimed.reasons?.[0]);
            playSfx('win');
            notify(
              en
                ? `P2P settlement received (${claimed.claimedCount})`
                : `Зачислено по P2P-сделкам (${claimed.claimedCount})`
            );
          }
        }

        // Auto-open review prompt for newly completed unreviewed deals
        const pendingRev = data.deals.find(
          (d) => d.canReview && !dismissedReviewIdsRef.current.has(d.id)
        );
        if (pendingRev) {
          setReviewDeal((cur) => {
            if (cur) return cur;
            setReviewStars(pendingRev.allowScamFlag ? 1 : pendingRev.allowedMaxStars);
            setReviewComment('');
            return pendingRev;
          });
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [en, notify, onApplyServerDelta, onUpdateTrust, playSfx, sessionReady]
  );

  // Initial load & live polling every 7s
  useEffect(() => {
    if (!sessionReady) return;
    void refreshBoard(false);
    const id = window.setInterval(() => {
      void refreshBoard(true);
    }, 7_000);
    return () => window.clearInterval(id);
  }, [refreshBoard, sessionReady]);

  // Poll active deal chat room every 3.5s
  useEffect(() => {
    if (!sessionReady || !activeDealId) return;
    let alive = true;
    const loadMsgs = async () => {
      const res = await fetchP2PDealMessages(activeDealId);
      if (alive && res) {
        setDealMessages(res.messages);
      }
    };
    void loadMsgs();
    const id = window.setInterval(loadMsgs, 3_500);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, [activeDealId, sessionReady]);

  useEffect(() => {
    chatBottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [dealMessages.length]);

  const activeDeal = useMemo(
    () => (board?.deals || []).find((d) => d.id === activeDealId) || null,
    [activeDealId, board?.deals]
  );

  const openDeals = useMemo(
    () => (board?.deals || []).filter((d) => d.status === 'active' || d.status === 'paid'),
    [board?.deals]
  );

  const finishedDeals = useMemo(
    () => (board?.deals || []).filter((d) => d.status !== 'active' && d.status !== 'paid'),
    [board?.deals]
  );

  const filteredOrders = useMemo(() => {
    const list = [...(board?.orders || [])];
    const q = filterQuery.trim().toLowerCase();
    const filtered = list.filter((o) => {
      if (filterSide !== 'all' && o.side !== filterSide) return false;
      if (filterCoin !== 'ALL' && o.coinId !== filterCoin) return false;
      if (filterMethod !== 'ALL' && o.method !== filterMethod) return false;
      if (q && !o.makerNick.toLowerCase().includes(q) && !o.coinId.toLowerCase().includes(q)) {
        return false;
      }
      if (filterMinTrust === 'no_scam') {
        const tp = getP2PTrustProfile({
          ratingPct: o.makerRatingPct,
          ratedDeals: o.makerRatedDeals,
          scamStrikes: o.makerScamStrikes,
          dealsToday: 0,
        });
        if (tp.tier === 'scammer' || o.makerScamStrikes > 0) return false;
      } else if (filterMinTrust === '75' || filterMinTrust === '90' || filterMinTrust === '98') {
        const minPct = Number(filterMinTrust);
        if (o.makerRatingPct === null || o.makerRatedDeals < P2P_RULES.minReviewsForRating || o.makerRatingPct < minPct) {
          return false;
        }
      }
      return true;
    });

    filtered.sort((a, b) => {
      if (sortBy === 'trust') {
        const ra = a.makerRatingPct ?? -1;
        const rb = b.makerRatingPct ?? -1;
        if (rb !== ra) return rb - ra;
        return b.makerRatedDeals - a.makerRatedDeals;
      }
      if (sortBy === 'amount') return b.usdTotal - a.usdTotal;
      if (sortBy === 'best_rate') {
        const pa = coinPriceMap.get(a.coinId) || a.rate;
        const pb = coinPriceMap.get(b.coinId) || b.rate;
        // Relative advantage for the taker
        const advA = a.side === 'sell' ? (pa - a.rate) / pa : (a.rate - pa) / pa;
        const advB = b.side === 'sell' ? (pb - b.rate) / pb : (b.rate - pb) / pb;
        return advB - advA;
      }
      return Date.parse(b.createdAt) - Date.parse(a.createdAt);
    });
    return filtered;
  }, [board?.orders, coinPriceMap, filterCoin, filterMethod, filterMinTrust, filterQuery, filterSide, sortBy]);

  const selectedOrderCoin = coins.find((c) => c.id === ordCoin) || coins[0];
  const parsedRate = Number(ordRateInput) > 0 ? Number(ordRateInput) : selectedOrderCoin.price;
  const parsedUsd = Math.max(0, Number(ordUsdInput) || 0);
  const computedQty = parsedRate > 0 ? Number((parsedUsd / parsedRate).toFixed(6)) : 0;

  const handleCreateOrder = async () => {
    if (busyAction) return;
    if (!sessionReady) {
      notify(mapP2PError('offline', state.lang));
      return;
    }
    if (parsedUsd < 10) {
      notify(mapP2PError('min_order_10_usd', state.lang));
      return;
    }
    if (parsedUsd > myProfile.maxDealUsd) {
      notify(mapP2PError('deal_limit_exceeded', state.lang, { ok: false, maxDealUsd: myProfile.maxDealUsd }));
      return;
    }
    setBusyAction('create');
    try {
      await syncNow(buildSyncPayload(state, coins));
      const res = await createP2POrderRemote({
        side: ordSide,
        coinId: ordCoin,
        qty: computedQty,
        rate: parsedRate,
        method: ordMethod,
      });
      if (!res.ok) {
        playSfx('loss');
        notify(mapP2PError(res.error, state.lang, res));
        return;
      }
      onApplyServerDelta(
        res,
        en
          ? `Posted P2P ${ordSide.toUpperCase()} ${formatCoinQty(computedQty, ordCoin)} ${ordCoin}`
          : `Выставлен P2P-ордер: ${ordSide === 'sell' ? 'продажа' : 'покупка'} ${formatCoinQty(computedQty, ordCoin)} ${ordCoin}`
      );
      playSfx('trade');
      notify(en ? 'Order posted & escrowed!' : 'Ордер выставлен, активы заморожены в эскроу!');
      setShowCreateForm(false);
      await refreshBoard(true);
    } finally {
      setBusyAction(null);
    }
  };

  const handleCancelOrder = async (orderId: number) => {
    if (busyAction) return;
    setBusyAction(`cancel_${orderId}`);
    try {
      const res = await cancelP2POrderRemote(orderId);
      if (!res.ok) {
        notify(mapP2PError(res.error, state.lang, res));
        return;
      }
      onApplyServerDelta(res, en ? `Cancelled P2P order #${orderId}` : `Отменён P2P-ордер #${orderId}`);
      playSfx('click');
      notify(en ? 'Order cancelled, escrow returned' : 'Ордер отменён, эскроу возвращён');
      await refreshBoard(true);
    } finally {
      setBusyAction(null);
    }
  };

  const handleTakeOrder = async (order: RemoteP2POrder) => {
    if (busyAction) return;
    setBusyAction(`take_${order.id}`);
    try {
      await syncNow(buildSyncPayload(state, coins));
      const res = await takeP2POrderRemote(order.id);
      if (!res.ok) {
        playSfx('loss');
        notify(mapP2PError(res.error, state.lang, res));
        return;
      }
      playSfx('trade');
      notify(
        en
          ? 'Order taken! Telegram alert sent to creator'
          : 'Ордер взят! Создателю отправлено уведомление в Telegram'
      );
      await refreshBoard(true);
      if (res.dealId) {
        setActiveDealId(res.dealId);
        onSetSubtab('active');
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleMarkPaid = async (deal: RemoteP2PDeal, attemptScam: boolean) => {
    if (busyAction) return;
    setBusyAction(`paid_${deal.id}`);
    try {
      if (!attemptScam) {
        await syncNow(buildSyncPayload(state, coins));
      }
      const res = await markP2PDealPaidRemote(deal.id, attemptScam);
      if (!res.ok) {
        playSfx('loss');
        notify(mapP2PError(res.error, state.lang, res));
        return;
      }
      setConfirmScamDealId(null);
      if (!attemptScam) {
        onApplyServerDelta(res, en ? `Escrow frozen for deal #${deal.id}` : `Эскроу заморожен по сделке #${deal.id}`);
      }
      playSfx(attemptScam ? 'click' : 'trade');
      notify(
        attemptScam
          ? en
            ? 'Fake receipt sent! Risky move...'
            : 'Фейк-чек отправлен! Если проверят — штраф и страйк'
          : en
            ? 'Transfer frozen on server! Waiting for creator confirmation'
            : 'Перевод заморожен на сервере! Ждём подтверждение создателя'
      );
      await refreshBoard(true);
      const msgs = await fetchP2PDealMessages(deal.id);
      if (msgs) setDealMessages(msgs.messages);
    } finally {
      setBusyAction(null);
    }
  };

  const handleReleaseDeal = async (deal: RemoteP2PDeal) => {
    if (busyAction) return;
    setBusyAction(`release_${deal.id}`);
    try {
      const res = await releaseP2PDealRemote(deal.id);
      if (!res.ok) {
        playSfx('loss');
        notify(mapP2PError(res.error, state.lang, res));
        return;
      }
      if (res.scammed) {
        playSfx('loss');
        notify(
          en
            ? '🚨 SCAM! Fake payment — scammer received a trust strike!'
            : '🚨 КИДОК! Перевод был фейком — кидала получил страйк, оставь 1★ жалобу!'
        );
      } else {
        onApplyServerDelta(res, en ? `Completed P2P deal #${deal.id}` : `Завершена P2P-сделка #${deal.id}`);
        playSfx('win');
        notify(en ? 'Deal completed! Assets settled' : 'Сделка завершена! Активы зачислены');
      }
      await refreshBoard(true);
      const msgs = await fetchP2PDealMessages(deal.id);
      if (msgs) setDealMessages(msgs.messages);
    } finally {
      setBusyAction(null);
    }
  };

  const handleDisputeDeal = async (deal: RemoteP2PDeal) => {
    if (busyAction) return;
    setBusyAction(`dispute_${deal.id}`);
    try {
      const res = await disputeP2PDealRemote(deal.id);
      if (!res.ok) {
        playSfx('loss');
        notify(mapP2PError(res.error, state.lang, res));
        return;
      }
      if (res.verifiedHonest) {
        playSfx('win');
        notify(
          en
            ? '✅ Server verified: counterparty funds ARE safely frozen in escrow!'
            : '✅ Проверка пройдена: активы контрагента реально заморожены на сервере!'
        );
      } else if (res.scamCaught) {
        onApplyServerDelta(
          res,
          en
            ? `Scammer caught on deal #${deal.id} (+$${res.rewardUsd ?? 0})`
            : `Кидала пойман по сделке #${deal.id} (+$${res.rewardUsd ?? 0})`
        );
        playSfx('win');
        notify(
          en
            ? `🛡️ Scammer caught! Escrow returned + $${res.rewardUsd ?? 0} reward`
            : `🛡️ Кидала пойман! Эскроу возвращён + компенсация $${res.rewardUsd ?? 0}`
        );
      } else {
        notify(en ? 'Expired deal closed, escrow returned' : 'Истёкшая сделка закрыта, эскроу возвращён');
      }
      await refreshBoard(true);
      const msgs = await fetchP2PDealMessages(deal.id);
      if (msgs) setDealMessages(msgs.messages);
    } finally {
      setBusyAction(null);
    }
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDealId || !chatText.trim() || sendingMsg) return;
    setSendingMsg(true);
    try {
      const res = await sendP2PDealMessageRemote(activeDealId, chatText.trim());
      if (res.ok) {
        setChatText('');
        const msgs = await fetchP2PDealMessages(activeDealId);
        if (msgs) setDealMessages(msgs.messages);
      }
    } finally {
      setSendingMsg(false);
    }
  };

  const handleSubmitReview = async () => {
    if (!reviewDeal || busyAction) return;
    setBusyAction(`review_${reviewDeal.id}`);
    try {
      const res = await submitP2PReviewRemote({
        dealId: reviewDeal.id,
        rating: reviewStars,
        comment: reviewComment.trim(),
      });
      if (!res.ok) {
        notify(mapP2PError(res.error, state.lang, res));
        return;
      }
      dismissedReviewIdsRef.current.add(reviewDeal.id);
      setReviewDeal(null);
      setReviewComment('');
      playSfx('win');
      notify(en ? 'Trust review submitted!' : 'Оценка доверия сохранена!');
      await refreshBoard(true);
    } finally {
      setBusyAction(null);
    }
  };

  const myBadge = formatTrustBadge(
    currentTrust.ratingPct,
    currentTrust.ratedDeals,
    currentTrust.scamStrikes,
    state.lang
  );

  return (
    <div className="screen-enter space-y-2.5">
      {/* Player Trust & Limits Header Card */}
      <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-emerald-500/15 border border-emerald-400/35 flex items-center justify-center shrink-0">
              <Handshake className="w-4 h-4 text-emerald-300" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-black text-white flex items-center gap-1.5">
                <span>{en ? 'P2P Exchange' : 'P2P-обменник'}</span>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <span className={`px-2 py-0.5 rounded-lg border text-[11px] font-bold ${myBadge.cls}`}>
              {myBadge.text}
            </span>
            <button
              type="button"
              onClick={() => void refreshBoard(false)}
              disabled={loading || !sessionReady}
              className="p-1.5 rounded-lg bg-[#070a12] border border-slate-800 text-slate-300 hover:text-white disabled:opacity-40"
              title={en ? 'Refresh' : 'Обновить'}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Limits + Buffs/Debuffs strip */}
        <div className="grid grid-cols-3 gap-1.5 text-[11px]">
          <div className="rounded-xl bg-[#070a12] border border-slate-800/80 px-2.5 py-1.5">
            <div className="text-[10px] text-slate-400">{en ? 'Max / deal' : 'Лимит / сделка'}</div>
            <div className="font-mono-num font-extrabold text-white">
              ${myProfile.maxDealUsd.toLocaleString('en-US')}
            </div>
          </div>
          <div className="rounded-xl bg-[#070a12] border border-slate-800/80 px-2.5 py-1.5">
            <div className="text-[10px] text-slate-400">{en ? 'Today' : 'Лимит / день'}</div>
            <div className="font-mono-num font-extrabold text-white">
              {currentTrust.dealsToday} / {myProfile.maxDealsPerDay}
            </div>
          </div>
          <div className="rounded-xl bg-[#070a12] border border-slate-800/80 px-2.5 py-1.5">
            <div className="text-[10px] text-slate-400">{en ? 'P2P fee' : 'Комиссия P2P'}</div>
            <div className="font-mono-num font-extrabold text-emerald-300">
              {(myProfile.p2pFeeRate * 100).toFixed(1)}%
            </div>
          </div>
        </div>

        {myProfile.isProbation && (
          <div className="rounded-xl bg-indigo-500/10 border border-indigo-400/25 px-2.5 py-1.5 text-[11px] text-indigo-200 flex items-center justify-between gap-2">
            <span>
              {en
                ? `Probation: complete ${Math.max(0, P2P_RULES.minReviewsForRating - currentTrust.ratedDeals)} more unique rated deals to unlock public trust rating & higher limits.`
                : `Первые 10 сделок: лимит $${P2P_RULES.newbieMaxDealUsd}. Осталось отзывов до рейтинга: ${Math.max(0, P2P_RULES.minReviewsForRating - currentTrust.ratedDeals)}.`}
            </span>
          </div>
        )}

        {(myProfile.isBuffed || myProfile.isDebuffed) && (
          <div
            className={`rounded-xl px-2.5 py-1.5 text-[11px] border ${
              myProfile.isBuffed
                ? 'bg-emerald-500/10 border-emerald-400/30 text-emerald-200'
                : 'bg-rose-500/10 border-rose-500/35 text-rose-200'
            }`}
          >
            {myProfile.isBuffed ? (
              <span>
                {en
                  ? `Trust Buffs: Spot fee ${Math.round((myProfile.spotFeeMult - 1) * 100)}% · Jobs +${Math.round((myProfile.jobMult - 1) * 100)}% · Stress ${Math.round((myProfile.stressGainMult - 1) * 100)}% · Bank +${Math.round((myProfile.bankLoanMult - 1) * 100)}%`
                  : `Бафы доверия: Комиссия спота ${Math.round((myProfile.spotFeeMult - 1) * 100)}% · Подработки +${Math.round((myProfile.jobMult - 1) * 100)}% · Стресс ${Math.round((myProfile.stressGainMult - 1) * 100)}% · Банк +${Math.round((myProfile.bankLoanMult - 1) * 100)}%`}
              </span>
            ) : (
              <span>
                {en
                  ? `Trust Debuffs: Spot fee +${Math.round((myProfile.spotFeeMult - 1) * 100)}% · Jobs ${Math.round((myProfile.jobMult - 1) * 100)}% · Stress +${Math.round((myProfile.stressGainMult - 1) * 100)}% · Max lev ${myProfile.maxLeverageCap}x · Bank ${Math.round((myProfile.bankLoanMult - 1) * 100)}%`
                  : `Дебафы репутации: Спот +${Math.round((myProfile.spotFeeMult - 1) * 100)}% · Подработки ${Math.round((myProfile.jobMult - 1) * 100)}% · Стресс +${Math.round((myProfile.stressGainMult - 1) * 100)}% · Плечо ≤${myProfile.maxLeverageCap}x · Банк ${Math.round((myProfile.bankLoanMult - 1) * 100)}%`}
              </span>
            )}
          </div>
        )}

        {/* Subtabs */}
        <div
          data-tour="p2p-tabs"
          className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#070a12] border border-slate-800/80"
        >
          <button
            type="button"
            onClick={() => onSetSubtab('deals')}
            className={`min-h-[38px] px-1.5 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 transition leading-tight ${
              subtab === 'deals'
                ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/40'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Handshake className="w-3.5 h-3.5 shrink-0" />
            <span>{en ? 'Orders' : 'Биржа'}</span>
            {board && (
              <span className="text-[10px] opacity-75">({board.orders.length})</span>
            )}
          </button>
          <button
            type="button"
            onClick={() => onSetSubtab('active')}
            className={`relative min-h-[38px] px-1.5 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 transition leading-tight ${
              subtab === 'active'
                ? 'bg-indigo-500/20 text-indigo-200 border border-indigo-400/40'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5 shrink-0" />
            <span>{en ? 'Deals & Chat' : 'Сделки'}</span>
            {openDeals.length > 0 && (
              <span className="px-1.5 py-0.2 rounded-full bg-amber-500 text-slate-950 text-[10px] font-black">
                {openDeals.length}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => onSetSubtab('trust')}
            className={`min-h-[38px] px-1.5 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 transition leading-tight ${
              subtab === 'trust'
                ? 'bg-sky-500/20 text-sky-200 border border-sky-400/40'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Award className="w-3.5 h-3.5 shrink-0" />
            <span>{en ? 'Trust' : 'Рейтинг'}</span>
          </button>
        </div>
      </div>

      {!sessionReady && (
        <div className="rounded-2xl bg-amber-500/10 border border-amber-400/35 p-3 text-xs text-amber-200 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>
            {en
              ? 'Offline preview: connect via Telegram Mini App / online backend to trade live with real players.'
              : 'Офлайн-режим: реальный P2P-обмен между игроками доступен после подключения к серверу (Telegram Mini App).'}
          </span>
        </div>
      )}

      {/* SUBTAB 1: MARKET ORDER BOOK + FILTERS */}
      {subtab === 'deals' && (
        <div className="space-y-2.5" data-tour="p2p-deals">
          {/* Quick Action + Search + Filters Toggle */}
          <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-2.5 space-y-2">
            <div className="flex items-center gap-1.5">
              <div className="relative flex-1 min-w-0">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={filterQuery}
                  onChange={(e) => setFilterQuery(e.target.value)}
                  placeholder={en ? 'Search player or coin...' : 'Поиск по нику или монете...'}
                  className="w-full h-10 pl-8 pr-2.5 rounded-xl bg-[#070a12] border border-slate-800 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500/50"
                />
              </div>
              <button
                type="button"
                onClick={() => setFiltersOpen((v) => !v)}
                className={`h-10 px-2.5 rounded-xl border text-xs font-bold flex items-center gap-1 shrink-0 whitespace-nowrap ${
                  filtersOpen ||
                  filterSide !== 'all' ||
                  filterCoin !== 'ALL' ||
                  filterMethod !== 'ALL' ||
                  filterMinTrust !== 'all'
                    ? 'bg-sky-500/20 border-sky-400/45 text-sky-200'
                    : 'bg-[#070a12] border-slate-800 text-slate-300'
                }`}
              >
                <Filter className="w-3.5 h-3.5 shrink-0" />
                <span>{en ? 'Filters' : 'Фильтры'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setOrdRateInput(String(selectedOrderCoin.price));
                  setShowCreateForm((v) => !v);
                }}
                className="h-10 px-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black flex items-center gap-1 shrink-0 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5 shrink-0" />
                <span>{en ? 'Post' : 'Ордер'}</span>
              </button>
            </div>

            {/* Quick Buy / Sell Filter Row */}
            <div className="grid grid-cols-3 gap-1">
              {(
                [
                  { id: 'all', ru: 'Все ордера', en: 'All orders' },
                  { id: 'sell', ru: 'Купить монету', en: 'Buy coin' },
                  { id: 'buy', ru: 'Продать монету', en: 'Sell coin' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setFilterSide(item.id)}
                  className={`py-1.5 rounded-lg text-[11px] font-bold border transition ${
                    filterSide === item.id
                      ? 'bg-emerald-500/15 border-emerald-400/45 text-emerald-200'
                      : 'bg-[#070a12] border-slate-800/80 text-slate-400'
                  }`}
                >
                  {en ? item.en : item.ru}
                </button>
              ))}
            </div>

            {/* Expanded Filter Controls */}
            {filtersOpen && (
              <div className="grid grid-cols-2 gap-2 pt-1 border-t border-slate-800/80">
                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">
                    {en ? 'Coin' : 'Монета'}
                  </label>
                  <select
                    value={filterCoin}
                    onChange={(e) => setFilterCoin(e.target.value)}
                    className="w-full rounded-lg bg-[#070a12] border border-slate-800 px-2 py-1.5 text-xs text-white"
                  >
                    <option value="ALL">{en ? 'All coins' : 'Все монеты'}</option>
                    {coins.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.id} · {formatUsdUnit(c.price)}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">
                    {en ? 'Payment method' : 'Способ оплаты'}
                  </label>
                  <select
                    value={filterMethod}
                    onChange={(e) => setFilterMethod(e.target.value)}
                    className="w-full rounded-lg bg-[#070a12] border border-slate-800 px-2 py-1.5 text-xs text-white"
                  >
                    <option value="ALL">{en ? 'All methods' : 'Все способы'}</option>
                    {PAYMENT_METHODS.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">
                    {en ? 'Trust filter' : 'Фильтр доверия'}
                  </label>
                  <select
                    value={filterMinTrust}
                    onChange={(e) => setFilterMinTrust(e.target.value as typeof filterMinTrust)}
                    className="w-full rounded-lg bg-[#070a12] border border-slate-800 px-2 py-1.5 text-xs text-white"
                  >
                    <option value="all">{en ? 'Any trader' : 'Любой игрок'}</option>
                    <option value="no_scam">{en ? 'No scam strikes' : 'Без страйков кидка'}</option>
                    <option value="75">{en ? 'Rating ≥ 75%' : 'Рейтинг от 75%'}</option>
                    <option value="90">{en ? 'Rating ≥ 90%' : 'Рейтинг от 90%'}</option>
                    <option value="98">{en ? 'Elite 98–100%' : 'Только Элита 98–100%'}</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">
                    {en ? 'Sort by' : 'Сортировка'}
                  </label>
                  <select
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
                    className="w-full rounded-lg bg-[#070a12] border border-slate-800 px-2 py-1.5 text-xs text-white"
                  >
                    <option value="newest">{en ? 'Newest first' : 'Сначала свежие'}</option>
                    <option value="best_rate">{en ? 'Best rate vs market' : 'Выгодный курс'}</option>
                    <option value="trust">{en ? 'Highest trust' : 'Выше рейтинг'}</option>
                    <option value="amount">{en ? 'Largest amount' : 'Крупная сумма'}</option>
                  </select>
                </div>
              </div>
            )}
          </div>

          {/* Inline Create Order Form */}
          {showCreateForm && (
            <div className="rounded-2xl bg-[#0c101b] border border-emerald-500/40 p-3 space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="text-xs font-black text-emerald-300 flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5" />
                  <span>{en ? 'Post Real-Player P2P Order (Escrowed)' : 'Выставить свой P2P-ордер (Эскроу)'}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowCreateForm(false)}
                  className="text-slate-400 hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => setOrdSide('sell')}
                  className={`py-2 rounded-xl text-xs font-bold border ${
                    ordSide === 'sell'
                      ? 'bg-rose-500/20 border-rose-400/50 text-rose-200'
                      : 'bg-[#070a12] border-slate-800 text-slate-400'
                  }`}
                >
                  {en ? 'I SELL coins' : 'Я ПРОДАЮ монету'}
                </button>
                <button
                  type="button"
                  onClick={() => setOrdSide('buy')}
                  className={`py-2 rounded-xl text-xs font-bold border ${
                    ordSide === 'buy'
                      ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                      : 'bg-[#070a12] border-slate-800 text-slate-400'
                  }`}
                >
                  {en ? 'I BUY coins' : 'Я ПОКУПАЮ монету'}
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">{en ? 'Coin' : 'Монета'}</label>
                  <select
                    value={ordCoin}
                    onChange={(e) => {
                      const nextId = e.target.value as CoinId;
                      setOrdCoin(nextId);
                      const c = coins.find((x) => x.id === nextId);
                      if (c) setOrdRateInput(String(c.price));
                    }}
                    className="w-full rounded-xl bg-[#070a12] border border-slate-800 px-2.5 py-2 text-xs text-white"
                  >
                    {coins.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.id} ({en ? 'have' : 'есть'}: {formatCoinQty(state.holdings[c.id] || 0, c.id)})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">
                    {en ? `Amount USD (max $${myProfile.maxDealUsd})` : `Сумма USD (макс. $${myProfile.maxDealUsd})`}
                  </label>
                  <input
                    type="number"
                    min={10}
                    max={myProfile.maxDealUsd}
                    step="5"
                    value={ordUsdInput}
                    onChange={(e) => setOrdUsdInput(e.target.value)}
                    className="w-full rounded-xl bg-[#070a12] border border-slate-800 px-2.5 py-2 text-xs text-white font-mono-num"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">
                    {en ? `Rate (mkt ${formatUsdUnit(selectedOrderCoin.price)})` : `Курс (рынок ${formatUsdUnit(selectedOrderCoin.price)})`}
                  </label>
                  <input
                    type="number"
                    step="any"
                    value={ordRateInput}
                    onChange={(e) => setOrdRateInput(e.target.value)}
                    placeholder={String(selectedOrderCoin.price)}
                    className="w-full rounded-xl bg-[#070a12] border border-slate-800 px-2.5 py-2 text-xs text-white font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">{en ? 'Method' : 'Способ'}</label>
                  <select
                    value={ordMethod}
                    onChange={(e) => setOrdMethod(e.target.value)}
                    className="w-full rounded-xl bg-[#070a12] border border-slate-800 px-2.5 py-2 text-xs text-white"
                  >
                    {PAYMENT_METHODS.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="rounded-xl bg-[#070a12] border border-slate-800/80 px-2.5 py-2 text-[11px] text-slate-300 flex items-center justify-between">
                <span>
                  {ordSide === 'sell'
                    ? en
                      ? `Escrow freezes: ${formatCoinQty(computedQty, ordCoin)} ${ordCoin}`
                      : `Заморозится: ${formatCoinQty(computedQty, ordCoin)} ${ordCoin}`
                    : en
                      ? `Escrow freezes: ${formatUsd(parsedUsd)}`
                      : `Заморозится: ${formatUsd(parsedUsd)}`}
                </span>
                <span className="text-emerald-300 font-bold">
                  {en ? 'TG alert when taken' : 'Придёт алерт в ТГ'}
                </span>
              </div>

              <button
                type="button"
                disabled={busyAction === 'create' || !sessionReady}
                onClick={() => void handleCreateOrder()}
                className="w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-slate-950 font-black text-xs transition"
              >
                {busyAction === 'create'
                  ? en
                    ? 'Freezing escrow...'
                    : 'Замораживаем эскроу...'
                  : en
                    ? 'Post Order to Player Market'
                    : 'Опубликовать ордер на бирже'}
              </button>
            </div>
          )}

          {/* Live Player Orders List */}
          {filteredOrders.length === 0 ? (
            <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-6 text-center space-y-2">
              <Handshake className="w-8 h-8 text-slate-600 mx-auto" />
              <div className="text-sm font-bold text-slate-200">
                {en ? 'No player orders match your filters' : 'Подходящих ордеров игроков пока нет'}
              </div>
              <div className="text-xs text-slate-400">
                {en
                  ? 'Zero bots here — be the first to post a buy or sell order and receive a Telegram notification when someone takes it.'
                  : 'Здесь нет ботов — только живые игроки. Выстави свой ордер, и бот пришлёт тебе сообщение в Telegram, когда его возьмут!'}
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              {filteredOrders.map((order) => {
                const badge = formatTrustBadge(
                  order.makerRatingPct,
                  order.makerRatedDeals,
                  order.makerScamStrikes,
                  state.lang
                );
                const livePrice = coinPriceMap.get(order.coinId) || order.rate;
                const diffPct = livePrice > 0 ? ((order.rate - livePrice) / livePrice) * 100 : 0;
                const exceedsMyLimit = !order.isOwn && order.usdTotal > myProfile.maxDealUsd;

                return (
                  <div
                    key={order.id}
                    className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <div className="relative w-8 h-8 rounded-xl bg-slate-900 border border-slate-700/80 flex items-center justify-center text-base shrink-0">
                          <span>{order.makerAvatar}</span>
                          {order.makerOnline && (
                            <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-400 border-2 border-[#0c101b]" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-extrabold text-white flex items-center gap-1.5 truncate">
                            {order.makerTag && (
                              <span className="text-[10px] px-1 py-0.2 rounded bg-indigo-500/20 text-indigo-300 font-bold">
                                [{order.makerTag}]
                              </span>
                            )}
                            <span className="truncate">{order.makerNick}</span>
                            {order.isOwn && (
                              <span className="text-[10px] text-emerald-300 font-bold">
                                ({en ? 'You' : 'Вы'})
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 mt-0.5">
                            <span className={`px-1.5 py-0.2 rounded border text-[10px] font-bold ${badge.cls}`}>
                              {badge.text}
                            </span>
                            <span className="text-[10px] text-slate-500">{order.method}</span>
                          </div>
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <div
                          className={`text-[10px] font-black uppercase ${
                            order.side === 'sell' ? 'text-emerald-300' : 'text-amber-300'
                          }`}
                        >
                          {order.side === 'sell'
                            ? en
                              ? `SELLS ${order.coinId}`
                              : `ПРОДАЁТ ${order.coinId}`
                            : en
                              ? `BUYS ${order.coinId}`
                              : `КУПИТ ${order.coinId}`}
                        </div>
                        <div className="text-sm font-black font-mono-num text-white">
                          {formatUsd(order.usdTotal)}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 rounded-xl bg-[#070a12] border border-slate-800/80 px-2.5 py-1.5 text-[11px]">
                      <div className="font-mono-num text-slate-200">
                        {formatCoinQty(order.qty, order.coinId)} <span className="font-bold">{order.coinId}</span>
                      </div>
                      <div className="font-mono-num text-slate-400">
                        {formatUsdUnit(order.rate)}{' '}
                        <span className={diffPct <= 0 ? 'text-emerald-400' : 'text-amber-300'}>
                          ({diffPct >= 0 ? '+' : ''}
                          {diffPct.toFixed(1)}%)
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <div className="text-[10px] text-slate-400 flex items-center gap-1">
                        <Lock className="w-3 h-3 text-emerald-400" />
                        <span>
                          {en ? 'Creator asset locked in escrow' : 'Актив создателя заморожен в эскроу'}
                        </span>
                      </div>

                      {order.isOwn ? (
                        <button
                          type="button"
                          disabled={busyAction === `cancel_${order.id}`}
                          onClick={() => void handleCancelOrder(order.id)}
                          className="min-h-[38px] px-3 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-rose-200 text-xs font-bold whitespace-nowrap shrink-0"
                        >
                          {en ? 'Cancel' : 'Отменить'}
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={busyAction === `take_${order.id}` || exceedsMyLimit}
                          onClick={() => void handleTakeOrder(order)}
                          className={`min-h-[38px] px-3 rounded-xl text-xs font-black transition whitespace-nowrap shrink-0 ${
                            exceedsMyLimit
                              ? 'bg-slate-800 text-slate-500 cursor-not-allowed'
                              : order.side === 'sell'
                                ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                                : 'bg-amber-400 hover:bg-amber-300 text-slate-950'
                          }`}
                        >
                          {exceedsMyLimit
                            ? en
                              ? `Limit $${myProfile.maxDealUsd}`
                              : `Лимит $${myProfile.maxDealUsd}`
                            : order.side === 'sell'
                              ? en
                                ? 'Buy via Escrow'
                                : 'Купить через эскроу'
                              : en
                                ? 'Sell via Escrow'
                                : 'Продать через эскроу'}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* SUBTAB 2: ACTIVE DEALS & LIVE DEAL CHAT ROOM */}
      {subtab === 'active' && (
        <div className="space-y-2.5">
          {activeDeal ? (
            <div className="rounded-2xl bg-[#0c101b] border border-indigo-500/40 p-3 space-y-2.5">
              {/* Deal Room Top Bar */}
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-black text-white flex items-center gap-1.5">
                    <span>
                      {en ? `Deal #${activeDeal.id}` : `Сделка #${activeDeal.id}`} ·{' '}
                      {formatCoinQty(activeDeal.qty, activeDeal.coinId)} {activeDeal.coinId}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-400 font-mono-num">
                    {formatUsd(activeDeal.usdTotal)} · {activeDeal.method} ·{' '}
                    {en ? 'Fee' : 'Ком.'} {(activeDeal.feeRate * 100).toFixed(1)}%
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveDealId(null)}
                  className="px-2.5 py-1 rounded-lg bg-[#070a12] border border-slate-800 text-[11px] font-bold text-slate-300"
                >
                  {en ? 'All deals' : 'К списку'}
                </button>
              </div>

              {/* Buyer vs Seller + Escrow Status */}
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-xl bg-[#070a12] border border-emerald-500/30 p-2">
                  <div className="text-[10px] font-bold text-emerald-300 uppercase">
                    {en ? 'Buyer (sends USD)' : 'Покупатель (USD)'}
                  </div>
                  <div className="text-xs font-bold text-white flex items-center gap-1.5 mt-0.5 truncate">
                    <span>{activeDeal.buyerAvatar}</span>
                    <span className="truncate">{activeDeal.buyerNick}</span>
                  </div>
                </div>
                <div className="rounded-xl bg-[#070a12] border border-amber-500/30 p-2">
                  <div className="text-[10px] font-bold text-amber-300 uppercase">
                    {en ? `Seller (sends ${activeDeal.coinId})` : `Продавец (${activeDeal.coinId})`}
                  </div>
                  <div className="text-xs font-bold text-white flex items-center gap-1.5 mt-0.5 truncate">
                    <span>{activeDeal.sellerAvatar}</span>
                    <span className="truncate">{activeDeal.sellerNick}</span>
                  </div>
                </div>
              </div>

              {/* Escrow Lock & Countdown Banner */}
              {(() => {
                const secLeft = Math.max(0, Math.floor((Date.parse(activeDeal.expiresAt) - nowMs) / 1000));
                const mins = Math.floor(secLeft / 60);
                const secs = secLeft % 60;
                return (
                  <div className="rounded-xl bg-indigo-500/10 border border-indigo-400/30 px-2.5 py-2 text-[11px] flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-indigo-200 font-bold">
                      <Lock className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                      <span>
                        {activeDeal.status === 'active'
                          ? en
                            ? 'Creator escrow frozen · waiting for taker transfer'
                            : 'Эскроу создателя заморожен · ждём перевод контрагента'
                          : activeDeal.status === 'paid'
                            ? en
                              ? 'Transfer marked! Creator must verify & release'
                              : 'Перевод отмечен! Создатель должен проверить и отпустить'
                            : activeDeal.status === 'completed'
                              ? en
                                ? 'Deal completed & settled'
                                : 'Сделка успешно завершена'
                              : activeDeal.status === 'disputed_scam_caught'
                                ? en
                                  ? 'Scam caught! Escrow refunded'
                                  : 'Кидок раскрыт! Эскроу возвращён'
                                : activeDeal.status === 'completed_scam'
                                  ? en
                                    ? 'Scam reported · strike issued'
                                    : 'Кидок зафиксирован · страйк выдан'
                                  : en
                                    ? 'Deal expired'
                                    : 'Сделка истекла'}
                      </span>
                    </div>
                    {(activeDeal.status === 'active' || activeDeal.status === 'paid') && (
                      <span className="font-mono-num text-amber-300 font-bold flex items-center gap-1 shrink-0">
                        <Clock className="w-3 h-3" />
                        {mins}:{String(secs).padStart(2, '0')}
                      </span>
                    )}
                  </div>
                );
              })()}

              {/* Live Deal Chat */}
              <div className="rounded-xl bg-[#070a12] border border-slate-800/90 p-2.5 h-52 overflow-y-auto space-y-2">
                {dealMessages.length === 0 ? (
                  <div className="text-center text-[11px] text-slate-500 py-8">
                    {en ? 'Start chatting with your counterparty...' : 'Напишите контрагенту по сделке...'}
                  </div>
                ) : (
                  dealMessages.map((msg) =>
                    msg.isSystem ? (
                      <div
                        key={msg.id}
                        className="rounded-lg bg-slate-900/90 border border-slate-700/70 px-2.5 py-1.5 text-[11px] text-slate-300 text-center"
                      >
                        {msg.text}
                      </div>
                    ) : (
                      <div
                        key={msg.id}
                        className={`flex flex-col ${msg.isSelf ? 'items-end' : 'items-start'}`}
                      >
                        <div className="text-[10px] text-slate-500 mb-0.5 px-1">
                          {msg.senderAvatar} {msg.senderNick}
                        </div>
                        <div
                          className={`max-w-[85%] rounded-xl px-2.5 py-1.5 text-xs break-words ${
                            msg.isSelf
                              ? 'bg-emerald-500/20 border border-emerald-400/35 text-emerald-100'
                              : 'bg-slate-800/90 border border-slate-700 text-slate-100'
                          }`}
                        >
                          {msg.text}
                        </div>
                      </div>
                    )
                  )
                )}
                <div ref={chatBottomRef} />
              </div>

              {(activeDeal.status === 'active' || activeDeal.status === 'paid') && (
                <form onSubmit={(e) => void handleSendChat(e)} className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={chatText}
                    onChange={(e) => setChatText(e.target.value)}
                    maxLength={240}
                    placeholder={en ? 'Message counterparty...' : 'Написать в чат сделки...'}
                    className="flex-1 h-10 rounded-xl bg-[#070a12] border border-slate-800 px-3 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-indigo-400/60"
                  />
                  <button
                    type="submit"
                    disabled={sendingMsg || !chatText.trim()}
                    className="w-10 h-10 rounded-xl bg-indigo-500 hover:bg-indigo-400 disabled:opacity-40 text-white flex items-center justify-center shrink-0"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                </form>
              )}

              {/* Deal Action Controls */}
              {activeDeal.status === 'active' && !activeDeal.amIMaker && (
                <div className="space-y-2 pt-1 border-t border-slate-800/80">
                  <button
                    type="button"
                    disabled={busyAction === `paid_${activeDeal.id}`}
                    onClick={() => void handleMarkPaid(activeDeal, false)}
                    className="w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-slate-950 font-black text-xs flex items-center justify-center gap-1.5"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>
                      {activeDeal.myRole === 'buyer'
                        ? en
                          ? `Pay ${formatUsd(activeDeal.usdTotal)} honestly (freeze escrow)`
                          : `Перевести ${formatUsd(activeDeal.usdTotal)} честно (в эскроу)`
                        : en
                          ? `Send ${formatCoinQty(activeDeal.qty, activeDeal.coinId)} ${activeDeal.coinId} honestly (escrow)`
                          : `Передать ${formatCoinQty(activeDeal.qty, activeDeal.coinId)} ${activeDeal.coinId} честно (в эскроу)`}
                    </span>
                  </button>

                  {confirmScamDealId === activeDeal.id ? (
                    <div className="rounded-xl bg-rose-500/15 border border-rose-500/45 p-2.5 space-y-2">
                      <div className="text-[11px] text-rose-200 font-bold">
                        {en
                          ? 'Warning: if creator verifies the transfer, you lose a 15% fine (min $15) + permanent trust strike & game-wide debuffs!'
                          : 'Осторожно: если создатель проверит перевод, ты получишь штраф 15% (мин. $15), страйк доверия и жёсткие дебафы по всей игре!'}
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => setConfirmScamDealId(null)}
                          className="py-1.5 rounded-lg bg-slate-800 text-slate-200 text-xs font-bold"
                        >
                          {en ? 'Cancel' : 'Отмена'}
                        </button>
                        <button
                          type="button"
                          disabled={busyAction === `paid_${activeDeal.id}`}
                          onClick={() => void handleMarkPaid(activeDeal, true)}
                          className="py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-black"
                        >
                          {en ? 'Send Fake Receipt' : 'Отправить фейк-чек'}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmScamDealId(activeDeal.id)}
                      className="w-full py-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/35 text-rose-300 text-xs font-bold flex items-center justify-center gap-1.5"
                    >
                      <Skull className="w-3.5 h-3.5" />
                      <span>{en ? 'Risky: Send fake receipt (scam)' : 'Рискнуть: отправить фейк-чек (кидок)'}</span>
                    </button>
                  )}
                </div>
              )}

              {activeDeal.status === 'active' && activeDeal.amIMaker && (
                <div className="rounded-xl bg-[#070a12] border border-slate-800 p-2.5 text-[11px] text-slate-300 flex items-center justify-between gap-2">
                  <span>
                    {en
                      ? 'Waiting for counterparty to send & freeze their transfer...'
                      : 'Ждём, пока контрагент переведёт средства и отметит оплату...'}
                  </span>
                  {Date.parse(activeDeal.expiresAt) <= nowMs && (
                    <button
                      type="button"
                      onClick={() => void handleDisputeDeal(activeDeal)}
                      className="px-2.5 py-1 rounded-lg bg-amber-500 text-slate-950 font-black shrink-0"
                    >
                      {en ? 'Expire & Refund' : 'Вернуть эскроу'}
                    </button>
                  )}
                </div>
              )}

              {activeDeal.status === 'paid' && activeDeal.amIMaker && (
                <div className="grid grid-cols-2 gap-2 pt-1 border-t border-slate-800/80">
                  <button
                    type="button"
                    disabled={busyAction === `dispute_${activeDeal.id}`}
                    onClick={() => void handleDisputeDeal(activeDeal)}
                    className="py-2.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/45 text-amber-200 font-black text-xs flex items-center justify-center gap-1.5"
                  >
                    <ShieldAlert className="w-4 h-4" />
                    <span>{en ? 'Verify / Dispute' : 'Проверить / Спор'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={busyAction === `release_${activeDeal.id}`}
                    onClick={() => void handleReleaseDeal(activeDeal)}
                    className="py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs flex items-center justify-center gap-1.5"
                  >
                    <ShieldCheck className="w-4 h-4" />
                    <span>{en ? 'Confirm & Release' : 'Отпустить эскроу'}</span>
                  </button>
                </div>
              )}

              {activeDeal.status === 'paid' && !activeDeal.amIMaker && (
                <div className="rounded-xl bg-[#070a12] border border-slate-800 p-2.5 text-[11px] text-slate-300 text-center">
                  {en
                    ? 'Transfer marked! Waiting for the order creator to verify and release escrow.'
                    : 'Оплата отмечена! Ждём, пока создатель ордера проверит перевод и отпустит эскроу.'}
                </div>
              )}

              {activeDeal.canReview && (
                <button
                  type="button"
                  onClick={() => {
                    setReviewDeal(activeDeal);
                    setReviewStars(activeDeal.allowScamFlag ? 1 : activeDeal.allowedMaxStars);
                    setReviewComment('');
                  }}
                  className="w-full py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs flex items-center justify-center gap-1.5"
                >
                  <Star className="w-4 h-4" />
                  <span>{en ? 'Rate Counterparty' : 'Оценить контрагента'}</span>
                </button>
              )}
            </div>
          ) : openDeals.length === 0 ? (
            <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-6 text-center space-y-2">
              <MessageSquare className="w-8 h-8 text-slate-600 mx-auto" />
              <div className="text-sm font-bold text-slate-200">
                {en ? 'No active P2P deals' : 'Активных сделок сейчас нет'}
              </div>
              <div className="text-xs text-slate-400">
                {en
                  ? 'Take an order from the board or post your own — a private deal chat with server escrow opens automatically.'
                  : 'Возьми ордер на бирже или выстави свой — как только сделка начнётся, здесь откроется диалог и заморозка эскроу.'}
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              {openDeals.map((deal) => {
                const cpBadge = formatTrustBadge(
                  deal.counterpartyRatingPct,
                  deal.counterpartyRatedDeals,
                  deal.counterpartyScamStrikes,
                  state.lang
                );
                return (
                  <button
                    key={deal.id}
                    type="button"
                    onClick={() => setActiveDealId(deal.id)}
                    className="w-full text-left rounded-2xl bg-[#0c101b] hover:bg-slate-900/90 border border-indigo-500/35 p-3 space-y-1.5 transition"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-lg">{deal.counterpartyAvatar}</span>
                        <div className="min-w-0">
                          <div className="text-xs font-extrabold text-white truncate">
                            #{deal.id} · {deal.counterpartyNick}
                          </div>
                          <span className={`inline-block px-1.5 py-0.2 rounded border text-[10px] font-bold ${cpBadge.cls}`}>
                            {cpBadge.text}
                          </span>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-xs font-black font-mono-num text-white">
                          {formatUsd(deal.usdTotal)}
                        </div>
                        <div className="text-[10px] text-slate-400 font-mono-num">
                          {formatCoinQty(deal.qty, deal.coinId)} {deal.coinId}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-indigo-300 font-bold">
                        {deal.status === 'paid'
                          ? deal.amIMaker
                            ? en
                              ? '⚡ Action required: Verify & Release'
                              : '⚡ Твой ход: Проверь и отпусти эскроу'
                            : en
                              ? 'Waiting for creator release'
                              : 'Ждём отпуск от создателя'
                          : !deal.amIMaker
                            ? en
                              ? '⚡ Action required: Transfer assets'
                              : '⚡ Твой ход: Переведи активы'
                            : en
                              ? 'Waiting for taker transfer'
                              : 'Ждём перевод контрагента'}
                      </span>
                      <span className="text-slate-400">{en ? 'Open chat →' : 'Открыть чат →'}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* SUBTAB 3: TRUST TIERS, BUFFS/DEBUFFS, ANTI-BOMBING & HISTORY */}
      {subtab === 'trust' && (
        <div className="space-y-2.5">
          {/* Fair anti-bombing explanation */}
          <div className="rounded-2xl bg-[#0c101b] border border-sky-500/30 p-3 space-y-1.5">
            <div className="text-xs font-black text-sky-300 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4" />
              <span>{en ? 'Fair Anti-Abuse Rating Protection' : 'Защита от накрутки и фейк-жалоб'}</span>
            </div>
            <ul className="text-[11px] text-slate-300 space-y-1 list-disc pl-4">
              <li>
                {en
                  ? 'Honest completed deals are server-verified (4–5★ only) — salty players cannot review-bomb honest traders.'
                  : 'Честно завершённые сделки подтверждены сервером (оценка 4–5★) — никто не сможет просто так занизить тебе рейтинг.'}
              </li>
              <li>
                {en
                  ? '1★ scam flags & strikes ONLY unlock when the server catches a fake transfer or ghosting timeout.'
                  : 'Жалоба 1★ и страйк открываются ТОЛЬКО по факту доказанного сервером кидка или срыва сделки; кидала не может мстить отзывом жертве.'}
              </li>
              <li>
                {en
                  ? 'First 10 deals are capped at $150; max 1 counted review per counterparty every 7 days.'
                  : 'Первые 10 сделок — лимит $150/сделка; в рейтинг идёт не более 1 отзыва от одного игрока за 7 дней.'}
              </li>
            </ul>
          </div>

          {/* Trust Tiers & Game-Wide Buffs/Debuffs Table */}
          <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3 space-y-2">
            <div className="text-xs font-black text-white">
              {en ? 'Trust Tiers → Limits & Game-Wide Effects' : 'Уровни доверия → Лимиты и бафы/дебафы'}
            </div>
            <div className="space-y-1.5">
              {(['elite', 'trusted', 'standard', 'newbie', 'shaky', 'scammer'] as const).map((tid) => {
                const tier = P2P_TRUST_TIERS[tid];
                const isMine = myProfile.tier === tid;
                return (
                  <div
                    key={tid}
                    className={`rounded-xl p-2.5 border text-[11px] ${
                      isMine
                        ? 'bg-emerald-500/10 border-emerald-400/50'
                        : 'bg-[#070a12] border-slate-800/80'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 font-bold">
                      <span className="text-white">
                        {tier.icon} {en ? tier.enLabel : tier.ruLabel}
                        {isMine && (
                          <span className="ml-1.5 text-[10px] text-emerald-300">
                            ({en ? 'Current' : 'Ваш'})
                          </span>
                        )}
                      </span>
                      <span className="font-mono-num text-slate-300">
                        ≤${tier.maxDealUsd.toLocaleString('en-US')} · {tier.maxDealsPerDay}/{en ? 'd' : 'д'} ·{' '}
                        {(tier.p2pFeeRate * 100).toFixed(1)}%
                      </span>
                    </div>
                    <div className="text-[10px] text-slate-400 mt-1">
                      {tier.isBuffed
                        ? en
                          ? `Buffs: Spot fee ${Math.round((tier.spotFeeMult - 1) * 100)}%, Jobs +${Math.round((tier.jobMult - 1) * 100)}%, Stress ${Math.round((tier.stressGainMult - 1) * 100)}%, Options +${tier.optionPayoutDelta}x, Bank +${Math.round((tier.bankLoanMult - 1) * 100)}%`
                          : `Бафы: Спот ${Math.round((tier.spotFeeMult - 1) * 100)}%, Подработки +${Math.round((tier.jobMult - 1) * 100)}%, Стресс ${Math.round((tier.stressGainMult - 1) * 100)}%, Опционы +${tier.optionPayoutDelta}x, Банк +${Math.round((tier.bankLoanMult - 1) * 100)}%`
                        : tier.isDebuffed
                          ? en
                            ? `Debuffs: Spot fee +${Math.round((tier.spotFeeMult - 1) * 100)}%, Slip +${(tier.spotSlipAdd * 100).toFixed(1)}%, Jobs ${Math.round((tier.jobMult - 1) * 100)}%, Stress +${Math.round((tier.stressGainMult - 1) * 100)}%, Lev ≤${tier.maxLeverageCap}x, Bank ${Math.round((tier.bankLoanMult - 1) * 100)}%`
                            : `Дебафы: Спот +${Math.round((tier.spotFeeMult - 1) * 100)}%, Проскальз. +${(tier.spotSlipAdd * 100).toFixed(1)}%, Подработки ${Math.round((tier.jobMult - 1) * 100)}%, Стресс +${Math.round((tier.stressGainMult - 1) * 100)}%, Плечо ≤${tier.maxLeverageCap}x, Банк ${Math.round((tier.bankLoanMult - 1) * 100)}%`
                          : en
                            ? 'Neutral game modifiers (build 10+ reviews to unlock Elite buffs)'
                            : 'Нейтральные модификаторы (набери 10+ отзывов для бафов)'}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Finished Deals History */}
          {finishedDeals.length > 0 && (
            <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3 space-y-2">
              <div className="text-xs font-black text-white">
                {en ? 'Recent Completed Deals' : 'История сделок'}
              </div>
              <div className="space-y-1.5">
                {finishedDeals.slice(0, 12).map((d) => (
                  <div
                    key={d.id}
                    className="rounded-xl bg-[#070a12] border border-slate-800/80 px-2.5 py-2 flex items-center justify-between gap-2 text-[11px]"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-slate-200 truncate">
                        #{d.id} · {d.counterpartyAvatar} {d.counterpartyNick} ·{' '}
                        {formatCoinQty(d.qty, d.coinId)} {d.coinId}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        {formatUsd(d.usdTotal)} ·{' '}
                        {d.status === 'completed'
                          ? en
                            ? '✅ Completed'
                            : '✅ Завершена'
                          : d.status === 'disputed_scam_caught'
                            ? en
                              ? '🛡️ Scam caught'
                              : '🛡️ Кидок раскрыт'
                            : d.status === 'completed_scam'
                              ? en
                                ? '🚨 Scammed'
                                : '🚨 Кидок'
                              : en
                                ? '⏰ Expired'
                                : '⏰ Истекла'}
                      </div>
                    </div>
                    {d.canReview && (
                      <button
                        type="button"
                        onClick={() => {
                          setReviewDeal(d);
                          setReviewStars(d.allowScamFlag ? 1 : d.allowedMaxStars);
                          setReviewComment('');
                        }}
                        className="px-2.5 py-1 rounded-lg bg-amber-400 text-slate-950 font-black text-[11px] shrink-0"
                      >
                        {en ? 'Rate' : 'Оценить'}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* AUTO-POPUP POST-DEAL REVIEW MODAL */}
      {reviewDeal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-2xl bg-[#0d1220] border border-amber-400/45 p-4 space-y-3 shadow-2xl">
            <div className="flex items-center justify-between gap-2">
              <div className="text-sm font-black text-white flex items-center gap-1.5">
                <Star className="w-4 h-4 text-amber-400" />
                <span>{en ? 'Rate P2P Counterparty' : 'Оцените контрагента'}</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  dismissedReviewIdsRef.current.add(reviewDeal.id);
                  setReviewDeal(null);
                }}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-xl bg-[#070a12] border border-slate-800 p-2.5 text-xs">
              <div className="font-bold text-white">
                {reviewDeal.counterpartyAvatar} {reviewDeal.counterpartyNick}
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                {en ? `Deal #${reviewDeal.id}` : `Сделка #${reviewDeal.id}`} ·{' '}
                {formatCoinQty(reviewDeal.qty, reviewDeal.coinId)} {reviewDeal.coinId} ({formatUsd(reviewDeal.usdTotal)})
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="text-[11px] text-slate-300">
                {reviewDeal.allowScamFlag
                  ? en
                    ? 'Server verified a scam attempt — leave a 1–2★ report:'
                    : 'Сервер зафиксировал кидок — оставь жалобу (1–2★):'
                  : en
                    ? 'Deal completed honestly (verified 4–5★):'
                    : 'Сделка прошла честно и вовремя (доступно 4–5★):'}
              </div>
              <div className="flex items-center justify-center gap-2 py-1">
                {[1, 2, 3, 4, 5].map((star) => {
                  const allowed =
                    star >= reviewDeal.allowedMinStars && star <= reviewDeal.allowedMaxStars;
                  const active = star <= reviewStars;
                  return (
                    <button
                      key={star}
                      type="button"
                      disabled={!allowed}
                      onClick={() => setReviewStars(star)}
                      className={`p-1.5 rounded-lg border transition ${
                        !allowed
                          ? 'opacity-25 border-slate-800 cursor-not-allowed'
                          : active
                            ? 'bg-amber-400/20 border-amber-400 text-amber-300'
                            : 'bg-[#070a12] border-slate-800 text-slate-500'
                      }`}
                    >
                      <Star className="w-5 h-5 fill-current" />
                    </button>
                  );
                })}
              </div>
            </div>

            <input
              type="text"
              value={reviewComment}
              onChange={(e) => setReviewComment(e.target.value)}
              maxLength={160}
              placeholder={en ? 'Short review (optional)...' : 'Короткий отзыв (необязательно)...'}
              className="w-full rounded-xl bg-[#070a12] border border-slate-800 px-3 py-2 text-xs text-white placeholder:text-slate-500"
            />

            <button
              type="button"
              disabled={busyAction === `review_${reviewDeal.id}`}
              onClick={() => void handleSubmitReview()}
              className="w-full py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-40 text-slate-950 font-black text-xs"
            >
              {en ? 'Submit Fair Review' : 'Отправить отзыв'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
