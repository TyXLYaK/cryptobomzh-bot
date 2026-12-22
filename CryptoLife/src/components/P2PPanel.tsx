import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Award,
  ChevronDown,
  ChevronUp,
  Filter,
  Handshake,
  Lock,
  MessageSquare,
  Moon,
  PauseCircle,
  PlayCircle,
  Plus,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import {
  formatP2PResponseTime,
  getP2PTrustProfile,
  isP2PRateWithinCorridor,
  P2P_AUTO_SLEEP_PRESETS_MIN,
  P2P_RULES,
  sanitizeP2PAutoSleepMin,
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
  fetchP2PReviews,
  markP2PDealPaidRemote,
  releaseP2PDealRemote,
  sendP2PDealMessageRemote,
  submitP2PReviewRemote,
  takeP2POrderRemote,
  updateP2PSettingsRemote,
  type P2PMutationResponse,
  type RemoteP2PBoardResponse,
  type RemoteP2PDeal,
  type RemoteP2PDealMessage,
  type RemoteP2POrder,
  type RemoteP2PReviewsResponse,
} from '../utils/api/p2pApi';
import { syncNow } from '../utils/api/transport';
import { formatCoinQty, formatUsd, formatUsdUnit } from '../utils/gameEngine';
import { useClockMs } from '../utils/clockStore';
import { MentalIcon } from './HudIcons';
import { AvatarDisplay } from './AvatarDisplay';
import type { SoundKind } from '../utils/soundFx';
import { InfoNotePopover } from './InfoNotePopover';
import { P2PModals } from './p2p/P2PModals';
import { formatAutoSleepPreset, formatTrustBadge } from './p2p/p2pHelpers';
import { P2PActiveDealsView } from './p2p/P2PActiveDealsView';
import { P2PTrustView } from './p2p/P2PTrustView';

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
  nowMs?: number;
  sessionReady: boolean;
  subtab: P2PSubtab;
  onSetSubtab: (sub: P2PSubtab) => void;
  onApplyServerDelta: (res: P2PMutationResponse, logText?: string) => void;
  onUpdateTrust: (trust: P2PTrustSummary) => void;
  notify: (msg: string) => void;
  playSfx: (kind: SoundKind) => void;
}

function mapP2PError(error: string | undefined, lang: 'ru' | 'en', extra?: P2PMutationResponse): string {
  const en = lang === 'en';
  switch (error) {
    case 'offline':
      return en ? 'Online session required for player P2P' : 'Для P2P с игроками нужна онлайн-сессия';
    case 'insufficient_balance':
      return en ? 'Not enough USD balance for server escrow' : 'Не хватает USD для заморозки в эскроу';
    case 'insufficient_scam_collateral':
      return en
        ? `Need $${extra?.requiredCollateral ?? P2P_RULES.minScamFineUsd} USD collateral to risk a fake receipt`
        : `Для фейк-чека нужен залог $${extra?.requiredCollateral ?? P2P_RULES.minScamFineUsd} на балансе`;
    case 'insufficient_coins':
      return en ? 'Not enough coins for server escrow' : 'Не хватает монет для заморозки в эскроу';
    case 'min_order_10_usd':
      return en ? 'Minimum order is $10' : 'Минимальная сумма ордера — $10';
    case 'rate_out_of_range': {
      const pct = extra?.maxDeviationPct ?? Math.round(P2P_RULES.maxRateDeviationPct * 100);
      return en
        ? `Rate must stay within ±${pct}% of current market price`
        : `Курс должен быть в пределах ±${pct}% от текущей рыночной цены`;
    }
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
    case 'maker_sleeping':
      return en
        ? 'Order creator is currently paused (auto-sleep)'
        : 'Создатель ордера сейчас на паузе (авто-сон)';
    case 'order_already_taken':
    case 'order_unavailable':
      return en ? 'Order was already taken by another player' : 'Ордер уже забрал другой игрок';
    case 'deal_expired':
      return en ? 'Deal 2h timer expired' : '2-часовой таймер сделки истёк';
    case 'scammer_cannot_review_victim':
      return en ? 'Verified scammer cannot review the victim' : 'Кидала не может оставить отзыв жертве';
    case 'cannot_review_own_timeout':
      return en ? 'Cannot leave a review after your own timeout' : 'Нельзя оставить отзыв за собственный таймаут';
    case 'already_reviewed':
      return en ? 'You already left a review for this deal' : 'Отзыв по этой сделке уже оставлен';
    default:
      return en ? 'P2P operation failed' : 'Не удалось выполнить P2P-операцию';
  }
}

const P2PPanelInner: React.FC<P2PPanelProps> = ({
  state,
  coins,
  nowMs: propNowMs,
  sessionReady,
  subtab,
  onSetSubtab,
  onApplyServerDelta,
  onUpdateTrust,
  notify,
  playSfx,
}) => {
  const clockNowMs = useClockMs(1000, propNowMs === undefined);
  const nowMs = propNowMs ?? clockNowMs;
  const en = state.lang === 'en';
  const [board, setBoard] = useState<RemoteP2PBoardResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [headerExpanded, setHeaderExpanded] = useState(false);

  // Filters for high player volume
  const [filterSide, setFilterSide] = useState<'all' | 'buy' | 'sell'>('all');
  const [filterCoin, setFilterCoin] = useState<string>('ALL');
  const [filterMethod, setFilterMethod] = useState<string>('ALL');
  const [filterMinTrust, setFilterMinTrust] = useState<'all' | 'no_scam' | '75' | '90' | '98'>('all');
  const [filterQuery, setFilterQuery] = useState('');
  const [sortBy, setSortBy] = useState<'newest' | 'best_rate' | 'trust' | 'amount'>('newest');
  const [filtersOpen, setFiltersOpen] = useState(false);

  // Configurable Auto-Sleep & Manual Pause
  const [autoSleepMin, setAutoSleepMin] = useState<number>(
    sanitizeP2PAutoSleepMin(state.p2pTrust?.autoSleepMin)
  );
  const [manualOffline, setManualOffline] = useState<boolean>(
    Boolean(state.p2pTrust?.manualOffline)
  );
  const [savingSleep, setSavingSleep] = useState(false);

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

  // Auto-popup Cosmetic Review Modal (👍 / 👎, zero rating impact)
  const [reviewDeal, setReviewDeal] = useState<RemoteP2PDeal | null>(null);
  const [reviewSentiment, setReviewSentiment] = useState<'like' | 'dislike'>('like');
  const [reviewComment, setReviewComment] = useState('');
  const dismissedReviewIdsRef = useRef<Set<number>>(new Set());

  // Player Reviews Viewer Modal
  const [reviewsModal, setReviewsModal] = useState<{
    loading: boolean;
    data: RemoteP2PReviewsResponse | null;
  } | null>(null);

  const currentTrust: P2PTrustSummary = board?.me?.trust ?? state.p2pTrust ?? {
    ratingPct: null,
    ratedDeals: 0,
    scamStrikes: 0,
    dealsToday: 0,
    autoSleepMin: P2P_RULES.defaultAutoSleepMin,
    manualOffline: false,
  };
  const myProfile = useMemo(() => getP2PTrustProfile(currentTrust), [currentTrust]);

  useEffect(() => {
    if (board?.me?.trust) {
      setAutoSleepMin(sanitizeP2PAutoSleepMin(board.me.trust.autoSleepMin));
      setManualOffline(Boolean(board.me.trust.manualOffline));
    }
  }, [board?.me?.trust]);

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

        if (data.unclaimedSettlementsCount > 0) {
          const claimed = await claimP2PSettlementsRemote();
          if (claimed.ok && (claimed.claimedCount || 0) > 0) {
            onApplyServerDelta(claimed, claimed.reasons?.[0]);
            playSfx('cash');
            notify(
              en
                ? `P2P settlement received (${claimed.claimedCount})`
                : `Зачислено по P2P-сделкам (${claimed.claimedCount})`
            );
          }
        }

        const pendingRev = data.deals.find(
          (d) => d.canReview && !dismissedReviewIdsRef.current.has(d.id)
        );
        if (pendingRev) {
          setReviewDeal((cur) => {
            if (cur) return cur;
            setReviewSentiment(
              pendingRev.allowScamFlag || pendingRev.status === 'expired' ? 'dislike' : 'like'
            );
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

  const handleSaveSleepSettings = async (nextAutoMin: number, nextManualOffline: boolean) => {
    if (!sessionReady || savingSleep) return;
    const safeMin = sanitizeP2PAutoSleepMin(nextAutoMin);
    setAutoSleepMin(safeMin);
    setManualOffline(nextManualOffline);
    setSavingSleep(true);
    try {
      const res = await updateP2PSettingsRemote({
        autoSleepMin: safeMin,
        manualOffline: nextManualOffline,
      });
      if (!res.ok) {
        notify(mapP2PError(res.error, state.lang, res));
        return;
      }
      playSfx('toggle');
      notify(
        nextManualOffline
          ? en
            ? 'P2P orders paused — hidden from other players'
            : 'Пауза включена — ваши ордера скрыты от других игроков'
          : en
            ? `P2P active | Auto-sleep: ${formatAutoSleepPreset(safeMin, true)}`
            : `P2P активен | Авто-сон: ${formatAutoSleepPreset(safeMin, false)}`
      );
      await refreshBoard(true);
    } finally {
      setSavingSleep(false);
    }
  };

  const openReviewsForUser = async (targetUserId: number) => {
    if (!sessionReady) return;
    setReviewsModal({ loading: true, data: null });
    const data = await fetchP2PReviews(targetUserId);
    setReviewsModal({ loading: false, data });
  };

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
        if (
          o.makerRatingPct === null ||
          o.makerRatedDeals < P2P_RULES.minDealsForRating ||
          o.makerRatingPct < minPct
        ) {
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
    const corridor = isP2PRateWithinCorridor(parsedRate, selectedOrderCoin.price);
    if (!corridor.ok) {
      playSfx('error');
      notify(
        mapP2PError('rate_out_of_range', state.lang, {
          ok: false,
          maxDeviationPct: Math.round(corridor.maxDeviationPct * 100),
        })
      );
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
        playSfx('error');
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
        playSfx('error');
        notify(mapP2PError(res.error, state.lang, res));
        return;
      }
      onApplyServerDelta(res, en ? `Cancelled P2P order #${orderId}` : `Отменён P2P-ордер #${orderId}`);
      playSfx('cancel');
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
        playSfx('error');
        notify(mapP2PError(res.error, state.lang, res));
        return;
      }
      playSfx('trade');
      notify(
        en
          ? 'Order taken! 2 hours to send transfer'
          : 'Ордер взят! На перевод даётся 2 часа'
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
      await syncNow(buildSyncPayload(state, coins));
      const res = await markP2PDealPaidRemote(deal.id, attemptScam);
      if (!res.ok) {
        playSfx('error');
        notify(mapP2PError(res.error, state.lang, res));
        return;
      }
      setConfirmScamDealId(null);
      onApplyServerDelta(
        res,
        attemptScam
          ? en
            ? `Scam collateral locked for deal #${deal.id}`
            : `Залог заморожен по сделке #${deal.id}`
          : en
            ? `Escrow frozen for deal #${deal.id}`
            : `Эскроу заморожен по сделке #${deal.id}`
      );
      playSfx(attemptScam ? 'click' : 'trade');
      notify(
        attemptScam
          ? en
            ? 'Fake receipt sent! Risky move...'
            : 'Фейк-чек отправлен! Если проверят — штраф и сезонный страйк'
          : en
            ? 'Transfer frozen! Creator has 2 hours to release'
            : 'Перевод заморожен! У создателя 2 часа на подтверждение'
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
        playSfx('error');
        notify(mapP2PError(res.error, state.lang, res));
        return;
      }
      if (res.scammed) {
        playSfx('loss');
        notify(
          en
            ? '🚨 SCAM! Fake payment — scammer received a seasonal trust strike!'
            : '🚨 КИДОК! Перевод был фейком — нарушителю выдан сезонный страйк (-15%)!'
        );
      } else {
        onApplyServerDelta(res, en ? `Completed P2P deal #${deal.id}` : `Завершена P2P-сделка #${deal.id}`);
        playSfx('cash');
        notify(en ? 'Deal completed! Seasonal rating updated' : 'Сделка завершена! Сезонный рейтинг обновлён');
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
        playSfx('error');
        notify(mapP2PError(res.error, state.lang, res));
        return;
      }
      if (res.verifiedHonest) {
        playSfx('reward');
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
        playSfx('cash');
        notify(
          en
            ? `🛡️ Scammer caught! Escrow returned + $${res.rewardUsd ?? 0} reward`
            : `🛡️ Кидала пойман! Эскроу возвращён + компенсация $${res.rewardUsd ?? 0}`
        );
      } else {
        playSfx('cancel');
        notify(en ? 'Expired deal closed, escrow refunded' : 'Истёкшая сделка отменена, эскроу возвращён');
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
        playSfx('chat');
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
        sentiment: reviewSentiment,
        comment: reviewComment.trim(),
      });
      if (!res.ok) {
        playSfx('error');
        notify(mapP2PError(res.error, state.lang, res));
        return;
      }
      dismissedReviewIdsRef.current.add(reviewDeal.id);
      setReviewDeal(null);
      setReviewComment('');
      playSfx('reward');
      notify(en ? 'Written review saved!' : 'Письменный отзыв сохранён!');
      await refreshBoard(true);
    } finally {
      setBusyAction(null);
    }
  };

  const myBadge = formatTrustBadge(
    currentTrust.ratingPct,
    currentTrust.ratedDeals,
    currentTrust.scamStrikes,
    state.lang,
    currentTrust.prevSeasonRatingPct
  );

  const hasCarryoverLimits =
    myProfile.isProbation &&
    currentTrust.prevSeasonRatingPct !== null &&
    currentTrust.prevSeasonRatingPct !== undefined &&
    currentTrust.prevSeasonRatingPct >= P2P_RULES.carryoverMinRatingPct;

  return (
    <div className="screen-enter space-y-2.5">
      {/* Player Trust, Seasonal Telemetry & Auto-Sleep Header Card (Collapsed by default) */}
      <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-2.5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setHeaderExpanded((v) => !v)}
            className="flex items-center gap-2 min-w-0 flex-1 text-left"
          >
            <div className="w-8 h-8 rounded-xl bg-emerald-500/15 border border-emerald-400/35 flex items-center justify-center shrink-0">
              <Handshake className="w-4 h-4 text-emerald-300" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-black text-white flex items-center gap-1.5 flex-wrap">
                <span className="truncate">{en ? 'P2P Exchange' : 'P2P-обменник'}</span>
                {typeof currentTrust.seasonNumber === 'number' && currentTrust.seasonNumber > 0 && (
                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-slate-800/90 text-slate-300">
                    {en ? `S${currentTrust.seasonNumber}` : `С${currentTrust.seasonNumber}`}
                  </span>
                )}
                {manualOffline && (
                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-amber-500/20 border border-amber-400/40 text-amber-200">
                    😴 {en ? 'Paused' : 'Пауза'}
                  </span>
                )}
              </div>
              {!headerExpanded && (
                <div className="text-[10.5px] text-slate-400 flex items-center gap-1.5 truncate mt-0.5">
                  <span className="truncate">{myBadge.text}</span>
                  <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
                  <span className="font-mono-num text-slate-200 font-semibold">
                    ≤${myProfile.maxDealUsd.toLocaleString('en-US')}
                  </span>
                  <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
                  <span className="font-mono-num text-amber-300 font-extrabold">
                    {en ? 'Fee' : 'Ком.'} {(myProfile.p2pFeeRate * 100).toFixed(1)}%
                  </span>
                </div>
              )}
            </div>
          </button>
          <div className="flex items-center gap-1.5 shrink-0">
            {headerExpanded && (
              <span className={`px-2 py-0.5 rounded-lg border text-[11px] font-bold ${myBadge.cls}`}>
                {myBadge.text}
              </span>
            )}
            <InfoNotePopover
              title={en ? '🤝 How P2P Escrow Works' : '🤝 Как работает P2P-эскроу'}
              body={
                en
                  ? 'Crypto is locked in escrow when a deal starts. The buyer marks payment sent, and the seller verifies and releases coins. If anything goes wrong, open a dispute.'
                  : 'При старте сделки монеты блокируются в эскроу. Покупатель отмечает перевод, а продавец проверяет и отпускает крипту. При проблеме можно открыть спор.'
              }
              tip={
                en
                  ? 'Expand this header to adjust Auto-Sleep or pause your active orders.'
                  : 'Разверни шапку, чтобы настроить Авто-сон или поставить ордера на паузу.'
              }
              ariaLabel={en ? 'P2P details' : 'Подробнее о P2P'}
              tone="emerald"
              buttonClassName="w-7 h-7 rounded-lg bg-[#070a12] border border-slate-800 text-slate-300 hover:text-white flex items-center justify-center shrink-0 transition"
            />
            <button
              type="button"
              onClick={() => void refreshBoard(false)}
              disabled={loading || !sessionReady}
              className="p-1.5 rounded-lg bg-[#070a12] border border-slate-800 text-slate-300 hover:text-white disabled:opacity-40"
              title={en ? 'Refresh' : 'Обновить'}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={() => setHeaderExpanded((v) => !v)}
              className={`h-7 px-2 rounded-lg border text-[10.5px] font-bold inline-flex items-center gap-1 transition shrink-0 ${
                headerExpanded || manualOffline
                  ? 'bg-indigo-500/15 border-indigo-400/45 text-indigo-200'
                  : 'bg-[#070a12] border-slate-800 text-slate-300 hover:text-white'
              }`}
              title={headerExpanded ? (en ? 'Collapse limits & Auto-Sleep' : 'Свернуть лимиты и Авто-сон') : en ? 'Limits & Auto-Sleep' : 'Лимиты и Авто-сон'}
              aria-expanded={headerExpanded}
            >
              <Moon className="w-3 h-3 text-indigo-300 shrink-0" />
              <span className="hidden min-[390px]:inline">
                {manualOffline ? (en ? 'Paused' : 'Пауза') : en ? 'Limits' : 'Лимиты'}
              </span>
              {headerExpanded ? (
                <ChevronUp className="w-3 h-3 shrink-0" />
              ) : (
                <ChevronDown className="w-3 h-3 shrink-0" />
              )}
            </button>
          </div>
        </div>

        {headerExpanded && (
          <div className="space-y-2 pt-0.5">
            {/* Limits strip */}
            <div className="grid grid-cols-3 gap-1.5 text-[11px]">
              <div className="rounded-xl bg-[#070a12] border border-slate-800/80 px-2 sm:px-2.5 py-1.5 min-w-0">
                <div className="text-[10px] text-slate-400 truncate">{en ? 'Max / deal' : 'Лимит / сделка'}</div>
                <div className="font-mono-num font-extrabold text-white truncate">
                  ${myProfile.maxDealUsd.toLocaleString('en-US')}
                </div>
              </div>
              <div className="rounded-xl bg-[#070a12] border border-slate-800/80 px-2 sm:px-2.5 py-1.5 min-w-0">
                <div className="text-[10px] text-slate-400 truncate">{en ? 'Today' : 'Лимит / день'}</div>
                <div className="font-mono-num font-extrabold text-white truncate">
                  {currentTrust.dealsToday} / {myProfile.maxDealsPerDay}
                </div>
              </div>
              <div className="rounded-xl bg-[#070a12] border border-slate-800/80 px-2 sm:px-2.5 py-1.5 min-w-0">
                <div className="text-[10px] text-slate-400 truncate">{en ? 'P2P fee' : 'Комиссия P2P'}</div>
                <div className="font-mono-num font-extrabold text-emerald-300 truncate">
                  {(myProfile.p2pFeeRate * 100).toFixed(1)}%
                </div>
              </div>
            </div>

            {/* Seasonal Telemetry & Reviews Summary Strip */}
            <div className="rounded-xl bg-[#070a12] border border-slate-800/80 px-2.5 py-1.5 flex items-center justify-between gap-2 flex-wrap text-[11px]">
              <div className="flex items-center gap-2 text-slate-300 flex-wrap">
                <span>
                  {en ? 'Reliability:' : 'Надёжность:'}{' '}
                  <strong className="text-white font-mono-num">
                    {currentTrust.completionPct !== null && currentTrust.completionPct !== undefined
                      ? `${currentTrust.completionPct.toFixed(0)}%`
                      : '—'}
                  </strong>
                </span>
                <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
                <span>
                  {en ? 'Avg reply:' : 'Отклик:'}{' '}
                  <strong className="text-sky-300 font-mono-num">
                    {formatP2PResponseTime(currentTrust.avgResponseSec, state.lang)}
                  </strong>
                </span>
              </div>
              {board?.me?.userId && (
                <button
                  type="button"
                  onClick={() => void openReviewsForUser(board.me.userId)}
                  className="flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-slate-900 border border-slate-700/80 text-[10px] font-bold text-slate-200 hover:border-sky-400/50 transition"
                >
                  <span className="text-emerald-300">👍 {currentTrust.likesCount ?? 0}</span>
                  <span className="text-slate-600">/</span>
                  <span className="text-rose-300">👎 {currentTrust.dislikesCount ?? 0}</span>
                </button>
              )}
            </div>

            {/* Configurable Auto-Sleep & 1-Tap Pause Bar */}
            <div className="rounded-xl bg-[#070a12] border border-slate-800/80 px-2.5 py-1.5 flex items-center justify-between gap-2 flex-wrap text-[11px]">
              <div className="flex items-center gap-1.5 min-w-0">
                <Moon className="w-3.5 h-3.5 text-indigo-300 shrink-0" />
                <span className="text-slate-400 whitespace-nowrap">
                  {en ? 'Auto-sleep:' : 'Авто-сон:'}
                </span>
                <select
                  value={autoSleepMin}
                  disabled={!sessionReady || savingSleep}
                  onChange={(e) => void handleSaveSleepSettings(Number(e.target.value), manualOffline)}
                  className="rounded-lg bg-[#0c101b] border border-slate-700 px-2 py-0.5 text-[11px] font-bold text-white focus:outline-none focus:border-indigo-400/60"
                >
                  {P2P_AUTO_SLEEP_PRESETS_MIN.map((preset) => (
                    <option key={preset} value={preset}>
                      {formatAutoSleepPreset(preset, en)}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                disabled={!sessionReady || savingSleep}
                onClick={() => void handleSaveSleepSettings(autoSleepMin, !manualOffline)}
                className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold flex items-center gap-1 transition whitespace-nowrap ${
                  manualOffline
                    ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                    : 'bg-emerald-500/10 border-emerald-400/35 text-emerald-200 hover:bg-emerald-500/20'
                }`}
              >
                {manualOffline ? (
                  <>
                    <PlayCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{en ? 'Paused (Resume)' : 'На паузе (Включить)'}</span>
                  </>
                ) : (
                  <>
                    <PauseCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{en ? 'Pause orders' : 'Пауза ордеров'}</span>
                  </>
                )}
              </button>
            </div>

            {myProfile.isProbation && (
              <div
                className={`rounded-xl px-2.5 py-1.5 text-[11px] border flex items-center justify-between gap-2 flex-wrap font-mono-num ${
                  hasCarryoverLimits
                    ? 'bg-emerald-500/10 border-emerald-400/30 text-emerald-200'
                    : 'bg-indigo-500/10 border-indigo-400/25 text-indigo-200'
                }`}
              >
                <span className="font-bold">
                  🌱 {en ? 'Calibration' : 'Калибровка'}:{' '}
                  {currentTrust.ratedDeals}/{P2P_RULES.minDealsForRating}
                </span>
                <span className="text-[10.5px] opacity-90">
                  {hasCarryoverLimits
                    ? `🔒 $${myProfile.maxDealUsd} (${currentTrust.prevSeasonRatingPct?.toFixed(0)}%)`
                    : `🔒 $${P2P_RULES.newbieMaxDealUsd}`}
                </span>
              </div>
            )}

            {(myProfile.isBuffed || myProfile.isDebuffed) && (
              <div
                className={`rounded-xl px-2.5 py-1.5 text-[10.5px] font-mono-num font-bold border flex flex-wrap items-center gap-x-2.5 gap-y-1 ${
                  myProfile.isBuffed
                    ? 'bg-emerald-500/10 border-emerald-400/30 text-emerald-200'
                    : 'bg-rose-500/10 border-rose-500/35 text-rose-200'
                }`}
              >
                <span>{myProfile.isBuffed ? '✨' : '⚠️'}</span>
                <span>
                  📈 {myProfile.spotFeeMult >= 1 ? '+' : ''}
                  {Math.round((myProfile.spotFeeMult - 1) * 100)}%
                </span>
                <span className="inline-flex items-center gap-1">
                  <MentalIcon className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {myProfile.stressGainMult >= 1 ? '+' : ''}
                    {Math.round((myProfile.stressGainMult - 1) * 100)}%
                  </span>
                </span>
                <span>
                  🏦 {myProfile.bankLoanMult >= 1 ? '+' : ''}
                  {Math.round((myProfile.bankLoanMult - 1) * 100)}%
                </span>
                {myProfile.isDebuffed && <span>⚖️ ≤{myProfile.maxLeverageCap}x</span>}
              </div>
            )}
          </div>
        )}

        {/* Subtabs: Underline Tab Bar (Orders | Deals | Trust) */}
        <div
          data-tour="p2p-tabs"
          className="flex items-center border-b border-slate-800/90"
        >
          <button
            type="button"
            onClick={() => onSetSubtab('deals')}
            className={`relative flex-1 min-h-[38px] px-2 rounded-t-lg text-xs font-extrabold flex items-center justify-center gap-1.5 transition leading-tight min-w-0 ${
              subtab === 'deals'
                ? 'text-white bg-white/[0.055] after:absolute after:inset-x-2 after:bottom-0 after:h-[2.5px] after:rounded-full after:bg-emerald-400'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Handshake className={`w-3.5 h-3.5 shrink-0 ${subtab === 'deals' ? 'text-emerald-400' : ''}`} />
            <span className="truncate">{en ? 'Orders' : 'Биржа'}</span>
            {board && (
              <span className="text-[11px] opacity-75 font-mono-num shrink-0">
                {board.orders.length}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => onSetSubtab('active')}
            className={`relative flex-1 min-h-[38px] px-2 rounded-t-lg text-xs font-extrabold flex items-center justify-center gap-1.5 transition leading-tight min-w-0 ${
              subtab === 'active'
                ? 'text-white bg-white/[0.055] after:absolute after:inset-x-2 after:bottom-0 after:h-[2.5px] after:rounded-full after:bg-indigo-400'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <MessageSquare className={`w-3.5 h-3.5 shrink-0 ${subtab === 'active' ? 'text-indigo-400' : ''}`} />
            <span className="truncate">{en ? 'Deals' : 'Сделки'}</span>
            {openDeals.length > 0 && (
              <span className="min-w-[18px] h-[18px] px-1 inline-flex items-center justify-center rounded-full bg-amber-400 text-slate-950 text-[10px] font-black font-mono-num leading-none shrink-0">
                {openDeals.length}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => onSetSubtab('trust')}
            title={en ? 'Trust Rating & Rules' : 'Рейтинг доверия и правила'}
            aria-label={en ? 'Trust Rating & Rules' : 'Рейтинг доверия и правила'}
            className={`relative min-h-[38px] px-3 rounded-t-lg text-xs font-extrabold flex items-center justify-center gap-1.5 transition shrink-0 ${
              subtab === 'trust'
                ? 'text-white bg-white/[0.055] after:absolute after:inset-x-2 after:bottom-0 after:h-[2.5px] after:rounded-full after:bg-sky-400'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Award className={`w-4 h-4 shrink-0 ${subtab === 'trust' ? 'text-sky-400' : ''}`} />
            <span className="hidden sm:inline">{en ? 'Trust' : 'Рейтинг'}</span>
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
              {(() => {
                const activeFiltersCount =
                  (filterSide !== 'all' ? 1 : 0) +
                  (filterCoin !== 'ALL' ? 1 : 0) +
                  (filterMethod !== 'ALL' ? 1 : 0) +
                  (filterMinTrust !== 'all' ? 1 : 0) +
                  (filterQuery.trim() !== '' ? 1 : 0);
                return (
                  <>
                    <button
                      type="button"
                      onClick={() => setFiltersOpen((v) => !v)}
                      className={`h-10 px-2.5 rounded-xl border text-xs font-bold flex items-center gap-1 shrink-0 whitespace-nowrap ${
                        filtersOpen || activeFiltersCount > 0
                          ? 'bg-sky-500/20 border-sky-400/45 text-sky-200'
                          : 'bg-[#070a12] border-slate-800 text-slate-300'
                      }`}
                    >
                      <Filter className="w-3.5 h-3.5 shrink-0" />
                      <span>{en ? 'Filters' : 'Фильтры'}</span>
                      {activeFiltersCount > 0 && (
                        <span className="px-1.5 py-[1px] rounded-full bg-sky-400 text-slate-950 text-[10px] font-black font-mono-num leading-none">
                          {activeFiltersCount}
                        </span>
                      )}
                    </button>
                    {activeFiltersCount > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setFilterSide('all');
                          setFilterCoin('ALL');
                          setFilterMethod('ALL');
                          setFilterMinTrust('all');
                          setFilterQuery('');
                        }}
                        title={en ? 'Reset filters' : 'Сбросить фильтры'}
                        className="h-10 px-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/40 text-rose-200 text-xs font-bold flex items-center justify-center shrink-0"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </>
                );
              })()}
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
            <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#070a12]">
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
                  className={`min-h-[34px] px-1.5 py-1 rounded-lg text-[11px] font-bold transition flex items-center justify-center text-center leading-tight ${
                    filterSide === item.id
                      ? 'bg-emerald-500/20 text-emerald-50 ring-1 ring-emerald-400/60'
                      : 'text-slate-400 hover:text-slate-200'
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
                        {`${c.id} | ${formatUsdUnit(c.price)}`}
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
            <div className="rounded-2xl bg-[#0c101b] border border-emerald-500/35 overflow-hidden">
              <div className="px-3.5 py-2.5 bg-emerald-500/[0.06] border-b border-emerald-400/20 flex items-center justify-between gap-2">
                <div className="text-[13px] font-bold text-emerald-200 flex items-center gap-2 min-w-0">
                  <span className="w-6 h-6 rounded-lg bg-emerald-500/15 text-emerald-300 flex items-center justify-center shrink-0">
                    <Lock className="w-3.5 h-3.5" />
                  </span>
                  <span className="truncate">{en ? 'Post P2P Order (Escrow)' : 'Выставить P2P-ордер (Эскроу)'}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowCreateForm(false)}
                  className="text-slate-400 hover:text-white shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-3 space-y-2.5">
              <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#070a12]">
                <button
                  type="button"
                  onClick={() => setOrdSide('sell')}
                  className={`py-2 rounded-lg text-xs font-bold transition ${
                    ordSide === 'sell'
                      ? 'bg-rose-500/20 text-rose-100 ring-1 ring-rose-400/60'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {en ? 'I SELL coins' : 'Я ПРОДАЮ монету'}
                </button>
                <button
                  type="button"
                  onClick={() => setOrdSide('buy')}
                  className={`py-2 rounded-lg text-xs font-bold transition ${
                    ordSide === 'buy'
                      ? 'bg-emerald-500/20 text-emerald-50 ring-1 ring-emerald-400/60'
                      : 'text-slate-400 hover:text-slate-200'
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
                  {en ? '2h deal window' : 'Окно сделки 2 ч'}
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
            </div>
          )}

          {/* Live Player Orders List */}
          {filteredOrders.length === 0 ? (
            <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-5 text-center space-y-1.5">
              <Handshake className="w-7 h-7 text-slate-600 mx-auto" />
              <div className="text-sm font-bold text-slate-200">
                {en ? 'No orders yet' : 'Ордеров пока нет'}
              </div>
              <div className="text-[11px] text-slate-400">
                {en
                  ? 'Live players only | post an order above'
                  : 'Только живые игроки | создай свой ордер выше'}
              </div>
            </div>
          ) : (
            <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 divide-y divide-slate-800/75 overflow-hidden">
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
                  <div key={order.id} className="p-3 space-y-2.5">
                    <div className="flex items-center justify-between gap-2.5">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="relative w-9 h-9 shrink-0">
                          <div className="w-9 h-9 rounded-xl bg-slate-900 border border-slate-800/90 overflow-hidden flex items-center justify-center">
                            <AvatarDisplay
                              avatar={order.makerAvatar}
                              emojiClassName="text-base"
                              alt={order.makerNick}
                            />
                          </div>
                          {order.makerOnline && !order.makerSleeping && (
                            <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-400 border-2 border-[#0c101b]" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-extrabold text-white flex items-center gap-1.5 truncate">
                            {order.makerTag && (
                              <span className="text-[11px] text-indigo-300 font-bold shrink-0">
                                [{order.makerTag}]
                              </span>
                            )}
                            <span className="truncate">{order.makerNick}</span>
                            {order.isOwn && (
                              <span className="text-[11px] text-emerald-300 font-bold shrink-0">
                                ({en ? 'You' : 'Вы'})
                              </span>
                            )}
                            {order.isOwn && order.makerSleeping && (
                              <span className="text-[11px] text-amber-300 font-bold shrink-0">
                                | 😴
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 mt-0.5 text-[11px] text-slate-400 font-mono-num truncate">
                            <span className="font-bold text-slate-200">{badge.text}</span>
                            {order.makerAvgResponseSec !== null && order.makerAvgResponseSec !== undefined && (
                              <>
                                <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
                                <span className="text-sky-300">
                                  {formatP2PResponseTime(order.makerAvgResponseSec, state.lang)}
                                </span>
                              </>
                            )}
                            <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
                            <button
                              type="button"
                              onClick={() => void openReviewsForUser(order.makerUserId)}
                              className="text-slate-300 hover:text-sky-300 font-bold transition"
                              title={en ? 'View player reviews' : 'Смотреть отзывы'}
                            >
                              👍{order.makerLikes ?? 0} 👎{order.makerDislikes ?? 0}
                            </button>
                          </div>
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <div className="text-sm font-black font-mono-num tabular-nums text-white">
                          {formatUsd(order.usdTotal)}
                        </div>
                        <div className="text-[11px] font-mono-num tabular-nums text-slate-400">
                          {formatUsdUnit(order.rate)}{' '}
                          <span className={diffPct <= 0 ? 'text-emerald-400 font-bold' : 'text-amber-300 font-bold'}>
                            {diffPct >= 0 ? '+' : ''}
                            {diffPct.toFixed(1)}%
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="pt-1.5 border-t border-slate-800/60 flex items-center justify-between gap-2">
                      <div className="min-w-0 text-[11px] text-slate-400 font-mono-num truncate">
                        <span className="text-slate-200 font-bold">
                          {formatCoinQty(order.qty, order.coinId)} {order.coinId}
                        </span>
                        <span className="mx-1.5 text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
                        <span>{order.method}</span>
                      </div>

                      {order.isOwn ? (
                        <button
                          type="button"
                          disabled={busyAction === `cancel_${order.id}`}
                          onClick={() => void handleCancelOrder(order.id)}
                          className="min-h-[36px] px-3.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-rose-200 text-xs font-bold transition whitespace-nowrap shrink-0"
                        >
                          {en ? 'Cancel' : 'Отменить'}
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={busyAction === `take_${order.id}` || exceedsMyLimit}
                          onClick={() => void handleTakeOrder(order)}
                          className={`min-h-[36px] px-4 rounded-xl text-xs font-black transition whitespace-nowrap shrink-0 ${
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
                                ? `Buy ${order.coinId}`
                                : `Купить ${order.coinId}`
                              : en
                                ? `Sell ${order.coinId}`
                                : `Продать ${order.coinId}`}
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
        <P2PActiveDealsView
          lang={state.lang}
          en={en}
          nowMs={nowMs}
          activeDeal={activeDeal}
          openDeals={openDeals}
          dealMessages={dealMessages}
          chatText={chatText}
          setChatText={setChatText}
          sendingMsg={sendingMsg}
          busyAction={busyAction}
          confirmScamDealId={confirmScamDealId}
          setConfirmScamDealId={setConfirmScamDealId}
          chatBottomRef={chatBottomRef}
          onSelectDeal={setActiveDealId}
          onOpenReviews={(uid) => void openReviewsForUser(uid)}
          onSendChat={(e) => void handleSendChat(e)}
          onMarkPaid={(deal, isFake) => void handleMarkPaid(deal, isFake)}
          onDisputeDeal={(deal) => void handleDisputeDeal(deal)}
          onReleaseDeal={(deal) => void handleReleaseDeal(deal)}
          onOpenReviewDeal={(deal) => {
            setReviewDeal(deal);
            setReviewSentiment(deal.allowScamFlag || deal.status === 'expired' ? 'dislike' : 'like');
            setReviewComment('');
          }}
        />
      )}

      {/* SUBTAB 3: SEASONAL TRUST FORMULA, TIERS & HISTORY */}
      {subtab === 'trust' && (
        <P2PTrustView
          en={en}
          myUserId={board?.me?.userId}
          currentTrust={currentTrust}
          myProfile={myProfile}
          finishedDeals={finishedDeals}
          onOpenReviews={(uid) => void openReviewsForUser(uid)}
          onOpenReviewDeal={(deal) => {
            setReviewDeal(deal);
            setReviewSentiment(deal.allowScamFlag || deal.status === 'expired' ? 'dislike' : 'like');
            setReviewComment('');
          }}
        />
      )}

      <P2PModals
        en={en}
        reviewDeal={reviewDeal}
        reviewSentiment={reviewSentiment}
        reviewComment={reviewComment}
        busyAction={busyAction}
        reviewsModal={reviewsModal}
        onDismissReviewDeal={(dealId) => {
          dismissedReviewIdsRef.current.add(dealId);
          setReviewDeal(null);
        }}
        onSetReviewSentiment={setReviewSentiment}
        onSetReviewComment={setReviewComment}
        onSubmitReview={() => void handleSubmitReview()}
        onCloseReviewsModal={() => setReviewsModal(null)}
      />
    </div>
  );
};

export const P2PPanel = React.memo(P2PPanelInner, (prev, next) => {
  if (
    prev.sessionReady !== next.sessionReady ||
    prev.subtab !== next.subtab ||
    prev.coins !== next.coins
  ) {
    return false;
  }
  const a = prev.state;
  const b = next.state;
  return (
    a.lang === b.lang &&
    a.balance === b.balance &&
    a.holdings === b.holdings &&
    a.focus === b.focus &&
    a.stress === b.stress &&
    a.day === b.day &&
    a.housingId === b.housingId &&
    a.p2pTrust === b.p2pTrust &&
    a.userP2pOrders === b.userP2pOrders &&
    a.p2pActivityLog === b.p2pActivityLog &&
    a.dailyStats === b.dailyStats &&
    a.donate === b.donate
  );
});
