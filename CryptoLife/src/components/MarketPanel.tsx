import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Newspaper,
  Search,
  Archive,
  Zap,
  Briefcase,
  Lock,
  CandlestickChart,
  TrendingUp,
  TrendingDown,
  Minus,
  History,
  Share2,
  ChevronDown,
  X,
  Timer,
  ArrowUp,
  ArrowDown,
  Maximize2,
  Minimize2,
  BookOpen,
  ChevronRight,
  Compass,
  ShieldCheck,
  Bell,
  BellRing,
  Trash2,
} from 'lucide-react';
import { MAX_PRICE_ALERTS, type PriceAlert } from '../utils/priceAlerts';
import { getGlossaryBody, I18N, NEWS_ITEMS } from '../data/gameData';
import { ConfirmDialog } from './ConfirmDialog';
import { CoinIcon } from './CoinIcon';
import { InfoNotePopover } from './InfoNotePopover';
import { SwipeSheet } from './SwipeSheet';
import { BALANCE, getNewsAnalysisCost } from '../core/balance';
import { buildCandleBuckets, CANDLE_TICKS, type CandlePoint } from '../core/world';
import type { ChartTimeframe, CoinMarketStats } from '../core/marketFeed';
import { getOptionHardCap, getOptionMaxStake, getOptionPayoutMult } from '../core/options';
import { fetchMarketCandles } from '../utils/api';
import {
  buildClientCoinStats,
  buildClientTimeframeCandles,
  computeEma,
  computeRangePositionPct,
  computeRsi,
  computeTrendSignal,
  getRsiZone,
  patchLiveCandle,
  type MarketTrendSignalKind,
  type RsiZone,
} from '../utils/technicalIndicators';
import type { SoundKind } from '../utils/soundFx';
import type {
  ChartStyle,
  Coin,
  CoinId,
  FeatureUnlockId,
  GameState,
  MarketTradeTab,
  OptionDirection,
  OptionDurationSec,
  SpotOrderMode,
  SpotSide,
  TradeHistoryEntry,
} from '../types/game';
import { getNextLockedFeature } from '../core/unlocks';
import {
  formatCoinQty,
  formatMmSs,
  formatUsd,
  formatUsdUnit,
  getActionFocusCost,
  getAvailableLeverages,
  getFuturesPnl,
  getMaxLimitOrders,
  getNetWorth,
  getShopBonuses,
  getSpotExecutionPrices,
  getSpotFeeRate,
  getSpotLiquidDepthUsd,
  getSpotOrderImpactSlip,
  getStatusModifiers,
  getWhaleWaveState,
} from '../utils/gameEngine';
import { computeTraderStats } from '../utils/traderStats';

interface MarketPanelProps {
  state: GameState;
  coins: Coin[];
  nowMs: number;
  priceTickSeq: number;
  marketStats?: Partial<Record<CoinId, CoinMarketStats>>;
  futuresUnlocked: boolean;
  limitOrdersUnlocked: boolean;
  optionsUnlocked: boolean;
  onLockedFeature: (id: FeatureUnlockId) => void;
  onSelectCoin: (id: CoinId) => void;
  onSetMarketTab: (tab: MarketTradeTab) => void;
  onSetChartStyle: (style: ChartStyle) => void;
  onAnalyzeNews: () => void;
  onOpenFutures: (side: 'long' | 'short', margin: number, tpPct: number | null, slPct: number | null) => void;
  onCloseFutures: () => void;
  onSetLeverage: (lev: number) => void;
  onSpotTrade: (side: SpotSide, qty: number) => void;
  onCreateLimitOrder: (side: SpotSide, qty: number, targetPrice: number) => void;
  onCancelLimitOrder: (orderId: string) => void;
  onOpenOption: (coinId: CoinId, direction: OptionDirection, durationSec: OptionDurationSec, stake: number) => void;
  onSetOptionStake: (stake: number) => void;
  onSetOptionDuration: (dur: OptionDurationSec) => void;
  onShareTrade: (entry: TradeHistoryEntry) => void;
  requestedSpotMode?: { mode: SpotOrderMode; seq: number } | null;
  requestedTpSl?: { open: boolean; seq: number } | null;
  requestedMarketGuide?: { open: boolean; seq: number } | null;
  tourSandboxActive?: boolean;
  onSpotOrderModeChange?: (mode: SpotOrderMode) => void;
  priceAlerts?: PriceAlert[];
  onAddPriceAlert?: (coinId: CoinId, targetPrice: number) => void;
  onRemovePriceAlert?: (alertId: string) => void;
  playSfx?: (kind: SoundKind) => void;
}

export const MarketPanel: React.FC<MarketPanelProps> = ({
  state,
  coins,
  nowMs,
  priceTickSeq,
  marketStats,
  futuresUnlocked,
  limitOrdersUnlocked,
  optionsUnlocked,
  onLockedFeature,
  onSelectCoin,
  onSetMarketTab,
  onSetChartStyle,
  onAnalyzeNews,
  onOpenFutures,
  onCloseFutures,
  onSetLeverage,
  onSpotTrade,
  onCreateLimitOrder,
  onCancelLimitOrder,
  onOpenOption,
  onSetOptionStake,
  onSetOptionDuration,
  onShareTrade,
  requestedSpotMode,
  requestedTpSl,
  requestedMarketGuide,
  tourSandboxActive = false,
  onSpotOrderModeChange,
  priceAlerts = [],
  onAddPriceAlert,
  onRemovePriceAlert,
  playSfx,
}) => {
  const t = I18N[state.lang];
  const whale = getWhaleWaveState(nowMs);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const chartScaleRef = useRef<{ key: string; min: number; max: number } | null>(null);
  const fallbackBucketAnchorsRef = useRef<Record<string, number>>({});
  const prevSignalByTfRef = useRef<
    Record<string, { rsiZone: RsiZone; trendKind: MarketTrendSignalKind }>
  >({});
  const [inspectNormX, setInspectNormX] = useState<number | null>(null);
  const [showArchive, setShowArchive] = useState(false);
  const [isNewsExpanded, setIsNewsExpanded] = useState(false);
  const [marketGuideOpen, setMarketGuideOpen] = useState(false);
  const [alertPopoverOpen, setAlertPopoverOpen] = useState(false);
  const [alertTargetInput, setAlertTargetInput] = useState('');
  const [analyticsExpanded, setAnalyticsExpanded] = useState(false);
  const [chartCompact, setChartCompact] = useState(() => {
    try {
      return localStorage.getItem('cryptobomzh_chart_compact') === '1';
    } catch {
      return false;
    }
  });
  const [proChartToolsOpen, setProChartToolsOpen] = useState(() => {
    try {
      const saved = localStorage.getItem('cryptobomzh_pro_chart_tools');
      return saved === '1';
    } catch {
      return false;
    }
  });
  const tradeSwipeRef = useRef<{ x: number; y: number } | null>(null);
  const [coinPickerOpen, setCoinPickerOpen] = useState(false);
  const [coinSearch, setCoinSearch] = useState('');
  const [coinFilter, setCoinFilter] = useState<'all' | 'held' | 'gainers' | 'losers'>('all');
  const [timeframe, setTimeframe] = useState<ChartTimeframe>(() => {
    try {
      const saved = localStorage.getItem('cryptobomzh_chart_tf');
      if (saved === '2m' || saved === '15m' || saved === '1h' || saved === '4h') return saved;
    } catch {
      // ignore
    }
    return '2m';
  });
  const [showEma, setShowEma] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('cryptobomzh_chart_ema');
      return saved === null ? true : saved === '1';
    } catch {
      return true;
    }
  });
  const [showAnalytics, setShowAnalytics] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('cryptobomzh_chart_analytics');
      return saved === null ? true : saved === '1';
    } catch {
      return true;
    }
  });
  const [tfCandlesCache, setTfCandlesCache] = useState<
    Record<string, { candles: CandlePoint[]; stats?: CoinMarketStats; fetchedAtMs: number }>
  >({});
  const [tfLoading, setTfLoading] = useState(false);
  const [showTradeHistory, setShowTradeHistory] = useState(false);
  const [showTpSl, setShowTpSl] = useState(false);
  const [futMargin, setFutMargin] = useState<number>(() => Math.min(50, Math.max(0, state.balance)));
  const [tpInput, setTpInput] = useState('');
  const [slInput, setSlInput] = useState('');
  const [spotSide, setSpotSide] = useState<SpotSide>('buy');
  const [spotOrderMode, setSpotOrderMode] = useState<SpotOrderMode>('market');
  const [spotQty, setSpotQty] = useState<number>(0);
  const [spotClockMs, setSpotClockMs] = useState<number>(() => nowMs);
  const [confirm, setConfirm] = useState<null | { title: string; body: string; action: () => void }>(
    null
  );

  const lastSpotAtMs = Math.max(0, Number(state.lastSpotTradeAtMs) || 0);
  useEffect(() => {
    setSpotClockMs(Date.now());
    if (lastSpotAtMs <= 0) return;
    const targetEnd = lastSpotAtMs + BALANCE.spot.tradeCooldownMs;
    if (Date.now() >= targetEnd) return;
    const id = window.setInterval(() => {
      const cur = Date.now();
      setSpotClockMs(cur);
      if (cur >= targetEnd) window.clearInterval(id);
    }, 200);
    return () => window.clearInterval(id);
  }, [lastSpotAtMs]);

  useEffect(() => {
    if (requestedSpotMode) {
      setSpotOrderMode(requestedSpotMode.mode);
    }
  }, [requestedSpotMode]);

  useEffect(() => {
    if (requestedTpSl) {
      setShowTpSl(requestedTpSl.open);
    }
  }, [requestedTpSl]);

  useEffect(() => {
    if (requestedMarketGuide && requestedMarketGuide.open) {
      setMarketGuideOpen(true);
    }
  }, [requestedMarketGuide]);

  const activeCoin = coins.find((c) => c.id === state.selectedCoin) || coins[0];
  const [limitPriceInput, setLimitPriceInput] = useState<string>(() => String(activeCoin.price));
  const [historyCoinFilter, setHistoryCoinFilter] = useState<string>('ALL');
  const [historyKindFilter, setHistoryKindFilter] = useState<'all' | 'spot' | 'futures' | 'limit'>('all');

  const pctChange =
    activeCoin.prevPrice > 0 ? ((activeCoin.price - activeCoin.prevPrice) / activeCoin.prevPrice) * 100 : 0;
  const heldQty = Number(state.holdings[activeCoin.id] || 0);
  const avgEntry = state.avgEntryPrices[activeCoin.id];
  const unrealizedUsd =
    heldQty > 0 && avgEntry && avgEntry > 0 ? (activeCoin.price - avgEntry) * heldQty : null;
  const unrealizedPct =
    heldQty > 0 && avgEntry && avgEntry > 0 ? ((activeCoin.price - avgEntry) / avgEntry) * 100 : null;
  const effectiveMarketTab: MarketTradeTab =
    optionsUnlocked && state.marketTradeTab === 'options'
      ? 'options'
      : futuresUnlocked && state.marketTradeTab === 'futures'
        ? 'futures'
        : 'spot';
  const effectiveSpotMode: SpotOrderMode =
    limitOrdersUnlocked && spotOrderMode === 'limit' ? 'limit' : 'market';
  const isRookieMarket = state.stats.tradesCount === 0 && !state.tutorialDone;
  const nextMarketUnlock = getNextLockedFeature(state, coins, [
    'limit_orders',
    'options',
    'p2p',
    'listing',
    'futures',
    'copy',
  ]);

  const currentNews = NEWS_ITEMS[state.newsIndex % NEWS_ITEMS.length] || NEWS_ITEMS[0];
  const newsUnlocked = state.newsAnalyzedIds.includes(currentNews.id);

  const m = getStatusModifiers(state);
  const sb = getShopBonuses(state, nowMs);
  const realNetWorth = getNetWorth(state, coins);
  const newsCost = getNewsAnalysisCost(realNetWorth);
  const netWorth = tourSandboxActive ? Math.max(realNetWorth, 1000) : realNetWorth;
  const allowedLeverages = getAvailableLeverages(state.day, netWorth);
  const spotFeeRate = getSpotFeeRate(state);
  const maxLimitOrders = getMaxLimitOrders(state);
  const spotLiquidDepthUsd = getSpotLiquidDepthUsd(state);
  const baseExecPrices = getSpotExecutionPrices(activeCoin.price, m.spotSlipRate, spotFeeRate);
  const futFocusCost = getActionFocusCost(
    state,
    BALANCE.focusCosts.futuresOpen +
      (state.leverage >= 50
        ? BALANCE.focusCosts.futuresLev50Extra
        : state.leverage >= 25
          ? BALANCE.focusCosts.futuresLev25Extra
          : 0)
  );
  const spotFocusCost =
    spotSide === 'buy' || effectiveSpotMode === 'limit'
      ? getActionFocusCost(
          state,
          effectiveSpotMode === 'limit' ? BALANCE.focusCosts.limitOrder : BALANCE.focusCosts.spotBuy
        )
      : 0;

  const realAvailBalance = Math.floor(Math.max(0, state.balance) * 100) / 100;
  const availBalance = tourSandboxActive ? Math.max(realAvailBalance, 1000) : realAvailBalance;
  const futLevCapRatio = state.leverage >= 50 ? 0.25 : state.leverage >= 25 ? 0.35 : 1;
  const maxFutMargin = Math.floor(availBalance * futLevCapRatio * 100) / 100;
  const minFutMargin = maxFutMargin >= 10 ? 10 : 0;
  const effectiveFutMargin =
    maxFutMargin >= 10
      ? Math.min(maxFutMargin, Math.max(minFutMargin, Number(futMargin) || minFutMargin))
      : Math.min(maxFutMargin, Math.max(0, Number(futMargin) || 0));
  const futPct = availBalance > 0 ? Math.min(100, Math.round((effectiveFutMargin / availBalance) * 100)) : 0;

  const parsedLimitPrice = Math.max(0, Number(limitPriceInput) || 0);
  const baseBuyPrice =
    effectiveSpotMode === 'limit'
      ? (parsedLimitPrice > 0 ? parsedLimitPrice : activeCoin.price) * (1 + spotFeeRate)
      : baseExecPrices.buyPrice;

  const sandboxHeldQty =
    tourSandboxActive && heldQty <= 0 && activeCoin.price > 0
      ? Math.max(0, Number((250 / activeCoin.price).toFixed(6)))
      : heldQty;
  const maxSpotQty =
    spotSide === 'sell'
      ? Math.max(0, sandboxHeldQty)
      : baseBuyPrice > 0
        ? Math.max(0, Math.floor((availBalance / baseBuyPrice) * 1e6) / 1e6)
        : 0;
  const clampedSpotQty = Math.min(maxSpotQty, Math.max(0, spotQty));
  const rawSpotOrderUsd = clampedSpotQty * activeCoin.price;
  const spotImpactSlip =
    effectiveSpotMode === 'market'
      ? getSpotOrderImpactSlip(
          state,
          rawSpotOrderUsd > 0 ? rawSpotOrderUsd : Math.min(availBalance, spotLiquidDepthUsd)
        )
      : 0;
  const totalMarketSlip = m.spotSlipRate + spotImpactSlip;
  const effectiveNowMs = Math.max(nowMs, spotClockMs);
  const spotCooldownLeftMs =
    effectiveSpotMode === 'market' && !tourSandboxActive && lastSpotAtMs > 0
      ? Math.max(0, lastSpotAtMs + BALANCE.spot.tradeCooldownMs - effectiveNowMs)
      : 0;
  const spotCooldownLeftSec =
    spotCooldownLeftMs > 0 && spotCooldownLeftMs <= BALANCE.spot.tradeCooldownMs
      ? Math.ceil(spotCooldownLeftMs / 1000)
      : 0;
  const execPrices = getSpotExecutionPrices(activeCoin.price, totalMarketSlip, spotFeeRate);
  const effectiveBuyPrice =
    effectiveSpotMode === 'limit' ? baseBuyPrice : execPrices.buyPrice;
  const spotEstUsd =
    effectiveSpotMode === 'limit'
      ? spotSide === 'buy'
        ? clampedSpotQty * parsedLimitPrice * (1 + spotFeeRate)
        : clampedSpotQty * parsedLimitPrice * (1 - spotFeeRate)
      : spotSide === 'buy'
        ? Math.min(availBalance, clampedSpotQty * effectiveBuyPrice)
        : clampedSpotQty * execPrices.sellPrice;

  useEffect(() => {
    if (spotSide === 'sell' && heldQty > 0) {
      setSpotQty(Number(heldQty.toFixed(6)));
    } else if (state.stats.tradesCount === 0 && spotSide === 'buy' && maxSpotQty > 0) {
      setSpotQty(Number((maxSpotQty * 0.25).toFixed(6)));
    } else {
      setSpotQty(0);
    }
    const mult = spotSide === 'buy' ? 0.97 : 1.03;
    const suggested = Number((activeCoin.price * mult).toFixed(activeCoin.price < 0.01 ? 6 : 4));
    setLimitPriceInput(String(suggested));
  }, [state.selectedCoin, spotSide]); // eslint-disable-line react-hooks/exhaustive-deps

  const activeCoinLimits = useMemo(
    () => state.spotLimitOrders.filter((o) => o.coinId === activeCoin.id),
    [state.spotLimitOrders, activeCoin.id]
  );

  // Authoritative multi-timeframe candle fetching (15m / 1h / 4h) with 20s cache refresh
  const tfCacheKey = `${activeCoin.id}:${timeframe}`;
  const tfRefreshBucket = Math.floor(nowMs / 20_000);
  const cachedTfEntry = timeframe !== '2m' ? tfCandlesCache[tfCacheKey] : undefined;

  useEffect(() => {
    if (timeframe === '2m') {
      setTfLoading(false);
      return;
    }
    const existing = tfCandlesCache[tfCacheKey];
    const isFresh = existing && Date.now() - existing.fetchedAtMs < 19_000;
    if (isFresh) {
      setTfLoading(false);
      return;
    }
    let cancelled = false;
    setTfLoading(true);
    void fetchMarketCandles(activeCoin.id, timeframe).then((res) => {
      if (cancelled) return;
      setTfLoading(false);
      if (res && res.candles.length > 0) {
        setTfCandlesCache((prev) => ({
          ...prev,
          [tfCacheKey]: {
            candles: res.candles,
            stats: res.stats,
            fetchedAtMs: Date.now(),
          },
        }));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [activeCoin.id, timeframe, tfCacheKey, tfRefreshBucket]); // eslint-disable-line react-hooks/exhaustive-deps

  const raw2mSeries = useMemo(
    () =>
      activeCoin.history.length > 1
        ? activeCoin.history
        : [activeCoin.price * 0.98, activeCoin.price],
    [activeCoin.history, activeCoin.price]
  );

  const tfBucketIndex = useMemo(() => {
    if (timeframe === '15m') return Math.floor(nowMs / (15 * 60 * 1000));
    if (timeframe === '1h') return Math.floor(nowMs / (60 * 60 * 1000));
    if (timeframe === '4h') return Math.floor(nowMs / (4 * 60 * 60 * 1000));
    return 0;
  }, [timeframe, nowMs]);

  const liveTfCandles = useMemo(() => {
    if (timeframe === '2m') return null;
    if (cachedTfEntry && cachedTfEntry.candles.length > 0) {
      return patchLiveCandle(cachedTfEntry.candles, activeCoin.price);
    }
    // Instant deterministic fallback while server candles load or before backend redeploy
    const anchorKey = `${activeCoin.id}:${timeframe}:${tfBucketIndex}`;
    let anchorPrice = fallbackBucketAnchorsRef.current[anchorKey];
    if (!Number.isFinite(anchorPrice) || anchorPrice <= 0) {
      anchorPrice = activeCoin.price;
      fallbackBucketAnchorsRef.current[anchorKey] = anchorPrice;
    }
    return buildClientTimeframeCandles(
      activeCoin.id,
      activeCoin.vol,
      anchorPrice,
      activeCoin.price,
      timeframe,
      nowMs,
      24
    );
  }, [timeframe, cachedTfEntry, activeCoin.id, activeCoin.vol, activeCoin.price, tfBucketIndex, nowMs]);

  const displayCandles = useMemo(() => {
    if (liveTfCandles && liveTfCandles.length > 0) return liveTfCandles;
    return buildCandleBuckets(raw2mSeries, priceTickSeq, CANDLE_TICKS);
  }, [liveTfCandles, raw2mSeries, priceTickSeq]);

  const displayLineSeries = useMemo(() => {
    if (liveTfCandles && liveTfCandles.length > 0) return liveTfCandles.map((c) => c.close);
    return raw2mSeries;
  }, [liveTfCandles, raw2mSeries]);

  const indicatorCloses = useMemo(() => {
    if (displayCandles.length >= 15) return displayCandles.map((c) => c.close);
    return raw2mSeries;
  }, [displayCandles, raw2mSeries]);

  const indicatorEma = useMemo(() => computeEma(indicatorCloses, 7), [indicatorCloses]);
  const rsiValue = useMemo(() => computeRsi(indicatorCloses, 14), [indicatorCloses]);
  const prevSignal = prevSignalByTfRef.current[tfCacheKey];
  const rsiZone = useMemo(
    () => getRsiZone(rsiValue, prevSignal?.rsiZone),
    [rsiValue, tfCacheKey] // eslint-disable-line react-hooks/exhaustive-deps
  );
  const trendSignal = useMemo(
    () => computeTrendSignal(indicatorCloses, indicatorEma, rsiValue, prevSignal?.trendKind),
    [indicatorCloses, indicatorEma, rsiValue, tfCacheKey] // eslint-disable-line react-hooks/exhaustive-deps
  );
  useEffect(() => {
    prevSignalByTfRef.current[tfCacheKey] = {
      rsiZone,
      trendKind: trendSignal.kind,
    };
  }, [tfCacheKey, rsiZone, trendSignal.kind]);

  const statsHourBucket = Math.floor(nowMs / (60 * 1000));
  const activeCoinStats = useMemo<CoinMarketStats>(() => {
    const serverStats = cachedTfEntry?.stats ?? marketStats?.[activeCoin.id];
    if (serverStats) {
      return {
        change1hPct: serverStats.change1hPct,
        change24hPct: serverStats.change24hPct,
        high24h: Math.max(serverStats.high24h, activeCoin.price),
        low24h: Math.min(serverStats.low24h, activeCoin.price),
      };
    }
    return buildClientCoinStats(activeCoin.id, activeCoin.vol, activeCoin.price, nowMs);
  }, [cachedTfEntry?.stats, marketStats, activeCoin.id, activeCoin.vol, activeCoin.price, statsHourBucket]); // eslint-disable-line react-hooks/exhaustive-deps

  const rangePosPct = useMemo(
    () => computeRangePositionPct(activeCoin.price, activeCoinStats.low24h, activeCoinStats.high24h),
    [activeCoin.price, activeCoinStats.low24h, activeCoinStats.high24h]
  );

  const btcCoin = useMemo(() => coins.find((c) => c.id === 'BTC'), [coins]);
  const btcDriverStats = useMemo<CoinMarketStats | undefined>(() => {
    if (marketStats?.BTC) return marketStats.BTC;
    if (!btcCoin) return undefined;
    return buildClientCoinStats('BTC', btcCoin.vol, btcCoin.price, nowMs);
  }, [marketStats?.BTC, btcCoin?.vol, btcCoin?.price, statsHourBucket]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !canvas.parentElement) return;
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.parentElement.clientWidth;
    const h = canvas.parentElement.clientHeight;
    if (w <= 0 || h <= 0) return;
    const targetW = Math.floor(w * dpr);
    const targetH = Math.floor(h * dpr);
    if (canvas.width !== targetW) canvas.width = targetW;
    if (canvas.height !== targetH) canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, w, h);

    const series = displayLineSeries.length > 1 ? displayLineSeries : [activeCoin.price * 0.98, activeCoin.price];
    const candles = state.chartStyle === 'candles' ? displayCandles : [];
    const emaPeriod =
      state.chartStyle !== 'candles' && timeframe === '2m' && displayCandles.length >= 15
        ? Math.max(7, Math.round(7 * (series.length / Math.max(1, indicatorCloses.length))))
        : 7;
    const emaPlot = showEma
      ? computeEma(
          state.chartStyle === 'candles' ? candles.map((c) => c.close) : series,
          emaPeriod
        )
      : [];

    const refPrices: number[] = [];
    if (state.futuresPos && state.futuresPos.coinId === activeCoin.id) {
      refPrices.push(state.futuresPos.entryPrice);
    }
    if (state.activeOption && state.activeOption.coinId === activeCoin.id) {
      refPrices.push(state.activeOption.strikePrice);
    }
    if (
      heldQty > 0 &&
      avgEntry &&
      avgEntry > 0 &&
      Math.abs(avgEntry - activeCoin.price) / Math.max(1e-9, activeCoin.price) <= 0.28
    ) {
      refPrices.push(avgEntry);
    }
    activeCoinLimits.forEach((o) => refPrices.push(o.targetPrice));

    let rawMin = Number.POSITIVE_INFINITY;
    let rawMax = Number.NEGATIVE_INFINITY;
    if (state.chartStyle === 'candles' && candles.length > 0) {
      for (let i = 0; i < candles.length; i++) {
        if (candles[i].low < rawMin) rawMin = candles[i].low;
        if (candles[i].high > rawMax) rawMax = candles[i].high;
      }
    } else {
      for (let i = 0; i < series.length; i++) {
        if (series[i] < rawMin) rawMin = series[i];
        if (series[i] > rawMax) rawMax = series[i];
      }
    }
    for (let i = 0; i < emaPlot.length; i++) {
      if (emaPlot[i] < rawMin) rawMin = emaPlot[i];
      if (emaPlot[i] > rawMax) rawMax = emaPlot[i];
    }
    for (let i = 0; i < refPrices.length; i++) {
      if (refPrices[i] < rawMin) rawMin = refPrices[i];
      if (refPrices[i] > rawMax) rawMax = refPrices[i];
    }
    if (!Number.isFinite(rawMin) || !Number.isFinite(rawMax)) {
      rawMin = activeCoin.price * 0.98;
      rawMax = activeCoin.price * 1.02;
    }
    const rawSpan = Math.max(0, rawMax - rawMin);
    const mid = (rawMax + rawMin) / 2 || activeCoin.price;

    // Keep a modest floor scaled to PRICE_STEP_SCALE so live candles and line charts
    // fill the plot comfortably with readable bodies and wicks instead of flattening out.
    const minFloorSpan = Math.max(
      mid * Math.max(0.0008, activeCoin.vol * 0.09),
      activeCoin.price < 0.001 ? 0.000001 : activeCoin.price < 0.01 ? 0.000005 : 0.00005
    );
    const paddedSpan = Math.max(rawSpan, minFloorSpan) * 1.16;
    const targetMin = mid - paddedSpan / 2;
    const targetMax = mid + paddedSpan / 2;

    // Smooth Y-axis damping: expand immediately on breakouts, zoom back in promptly on contractions
    const scaleKey = `${activeCoin.id}:${state.chartStyle}:${timeframe}`;
    const prevScale = chartScaleRef.current;
    let viewMin = targetMin;
    let viewMax = targetMax;
    if (prevScale && prevScale.key === scaleKey) {
      viewMin = rawMin < prevScale.min ? targetMin : prevScale.min + (targetMin - prevScale.min) * 0.18;
      viewMax = rawMax > prevScale.max ? targetMax : prevScale.max + (targetMax - prevScale.max) * 0.18;
      if (rawMin < viewMin) viewMin = targetMin;
      if (rawMax > viewMax) viewMax = targetMax;
    }
    chartScaleRef.current = { key: scaleKey, min: viewMin, max: viewMax };

    const span = Math.max(viewMax - viewMin, minFloorSpan);

    const padX = 10;
    const padY = h < 175 ? 12 : 16;
    const plotW = Math.max(10, w - padX * 2);
    const plotH = Math.max(10, h - padY * 2);
    const toY = (val: number) => padY + (1 - (val - viewMin) / span) * plotH;

    // Subtle grid
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.09)';
    ctx.lineWidth = 1;
    for (let i = 1; i <= 3; i++) {
      const y = (h / 4) * i;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    if (state.chartStyle === 'candles') {
      const slotCount = Math.max(16, candles.length);
      const stepW = plotW / slotCount;
      const bodyW = Math.max(5, Math.min(14, stepW * 0.66));
      const startOffset = (slotCount - candles.length) * stepW;

      candles.forEach((cd, idx) => {
        const cx = Math.round(padX + startOffset + idx * stepW + stepW / 2) + 0.5;
        const up = cd.close >= cd.open;
        const color = up ? '#34d399' : '#fb7185';
        const yHigh = toY(cd.high);
        const yLow = toY(cd.low);
        const yOpen = toY(cd.open);
        const yClose = toY(cd.close);
        const top = Math.min(yOpen, yClose);
        const bodyH = Math.max(2.5, Math.abs(yClose - yOpen));

        if (cd.isLive) {
          ctx.fillStyle = up ? 'rgba(52, 211, 153, 0.12)' : 'rgba(251, 113, 133, 0.12)';
          ctx.fillRect(cx - stepW * 0.45, padY - 4, stepW * 0.9, plotH + 8);
        }

        ctx.strokeStyle = color;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(cx, yHigh);
        ctx.lineTo(cx, yLow);
        ctx.stroke();

        ctx.fillStyle = color;
        ctx.fillRect(cx - bodyW / 2, top, bodyW, bodyH);
      });

      if (showEma && emaPlot.length > 1) {
        ctx.save();
        ctx.strokeStyle = 'rgba(245, 158, 11, 0.9)';
        ctx.lineWidth = 1.6;
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        ctx.beginPath();
        emaPlot.forEach((val, idx) => {
          const cx = padX + startOffset + idx * stepW + stepW / 2;
          const cy = toY(val);
          if (idx === 0) ctx.moveTo(cx, cy);
          else ctx.lineTo(cx, cy);
        });
        ctx.stroke();
        ctx.restore();
      }
    } else {
      const isUp = series[series.length - 1] >= series[0];
      const strokeColor = isUp ? '#34d399' : '#fb7185';
      const pts = series.map((val, idx) => ({
        x: padX + (idx / (series.length - 1)) * plotW,
        y: toY(val),
      }));

      const grad = ctx.createLinearGradient(0, padY, 0, h);
      grad.addColorStop(0, isUp ? 'rgba(52, 211, 153, 0.26)' : 'rgba(251, 113, 133, 0.26)');
      grad.addColorStop(1, 'rgba(7, 10, 18, 0)');

      ctx.beginPath();
      ctx.moveTo(pts[0].x, h);
      pts.forEach((p) => ctx.lineTo(p.x, p.y));
      ctx.lineTo(pts[pts.length - 1].x, h);
      ctx.closePath();
      ctx.fillStyle = grad;
      ctx.fill();

      ctx.beginPath();
      pts.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = 2.2;
      ctx.stroke();

      if (showEma && emaPlot.length > 1) {
        ctx.save();
        ctx.strokeStyle = 'rgba(245, 158, 11, 0.88)';
        ctx.lineWidth = 1.6;
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        ctx.beginPath();
        emaPlot.forEach((val, idx) => {
          const x = padX + (idx / (emaPlot.length - 1)) * plotW;
          const y = toY(val);
          if (idx === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.stroke();
        ctx.restore();
      }

      const last = pts[pts.length - 1];
      ctx.beginPath();
      ctx.arc(last.x, last.y, 4, 0, Math.PI * 2);
      ctx.fillStyle = strokeColor;
      ctx.fill();
    }

    // Reference lines: Spot Avg Entry, Futures Entry, Limit Orders & Option Strike
    const drawRefLine = (price: number, color: string, label: string, rightAlign = false) => {
      const y = Math.max(padY + 6, Math.min(h - padY - 6, toY(price)));
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(padX, y);
      ctx.lineTo(w - padX, y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.font = '600 10px "JetBrains Mono", monospace';
      ctx.fillStyle = color;
      const textX = rightAlign
        ? Math.max(padX + 4, w - padX - ctx.measureText(label).width - 4)
        : padX + 4;
      ctx.fillText(label, textX, Math.max(12, y - 4));
      ctx.restore();
    };

    if (heldQty > 0 && avgEntry && avgEntry > 0) {
      const breakeven = (avgEntry * (1 + spotFeeRate)) / Math.max(0.0001, 1 - spotFeeRate);
      const entryColor =
        activeCoin.price >= breakeven
          ? '#34d399'
          : activeCoin.price >= avgEntry
            ? '#38bdf8'
            : '#fb7185';
      const entryTag = `${state.lang === 'en' ? 'AVG' : 'ВХОД'} ${formatUsdUnit(avgEntry)}`;
      drawRefLine(avgEntry, entryColor, entryTag, false);
    }

    if (state.futuresPos && state.futuresPos.coinId === activeCoin.id) {
      drawRefLine(
        state.futuresPos.entryPrice,
        '#818cf8',
        `${state.futuresPos.side.toUpperCase()} ${formatUsdUnit(state.futuresPos.entryPrice)}`,
        Boolean(heldQty > 0 && avgEntry)
      );
    }
    activeCoinLimits.slice(0, 3).forEach((ord) => {
      drawRefLine(
        ord.targetPrice,
        ord.side === 'buy' ? '#34d399' : '#fbbf24',
        `${ord.side === 'buy' ? 'BUY' : 'SELL'} ${formatUsdUnit(ord.targetPrice)}`
      );
    });
    if (state.activeOption && state.activeOption.coinId === activeCoin.id) {
      const opt = state.activeOption;
      const winning =
        opt.direction === 'up'
          ? activeCoin.price > opt.strikePrice
          : activeCoin.price < opt.strikePrice;
      const color =
        activeCoin.price === opt.strikePrice
          ? '#fbbf24'
          : winning
            ? '#34d399'
            : '#fb7185';
      const arrow = opt.direction === 'up' ? '▲' : '▼';
      drawRefLine(opt.strikePrice, color, `${arrow} STRIKE ${formatUsdUnit(opt.strikePrice)}`);
    }

    // Current price dashed line
    const curY = toY(activeCoin.price);
    ctx.save();
    ctx.setLineDash([2, 4]);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.34)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padX, curY);
    ctx.lineTo(w - padX, curY);
    ctx.stroke();
    ctx.restore();

    // True visible High / Low bounds text + optional EMA7 tag + accurate timeframe span label
    ctx.font = '600 11px "JetBrains Mono", monospace';
    ctx.fillStyle = 'rgba(148, 163, 184, 0.78)';
    ctx.fillText(`H ${formatUsdUnit(rawMax)}`, padX, 13);
    ctx.fillText(`L ${formatUsdUnit(rawMin)}`, padX, h - 6);
    if (showEma && emaPlot.length > 0) {
      ctx.font = '600 10px "JetBrains Mono", monospace';
      ctx.fillStyle = 'rgba(245, 158, 11, 0.9)';
      const emaTag = `EMA7 ${formatUsdUnit(emaPlot[emaPlot.length - 1])}`;
      const tw = ctx.measureText(emaTag).width;
      ctx.fillText(emaTag, Math.max(padX + 95, w - padX - tw), 13);
    }
    ctx.font = '600 10px "JetBrains Mono", monospace';
    ctx.fillStyle = 'rgba(148, 163, 184, 0.62)';
    const tfSpanTag =
      state.lang === 'en'
        ? timeframe === '2m'
          ? '2m · 6s/bar'
          : timeframe === '15m'
            ? '15m · 38s/bar'
            : timeframe === '1h'
              ? '1h · 2.5m/bar'
              : '4h · 10m/bar'
        : timeframe === '2m'
          ? '2м · 6с/св'
          : timeframe === '15m'
            ? '15м · 38с/св'
            : timeframe === '1h'
              ? '1ч · 2.5м/св'
              : '4ч · 10м/св';
    const tfTw = ctx.measureText(tfSpanTag).width;
    ctx.fillText(tfSpanTag, Math.max(padX + 95, w - padX - tfTw), h - 6);

    // Interactive touch/mouse crosshair inspection overlay
    if (inspectNormX !== null && Number.isFinite(inspectNormX)) {
      const clampedX = Math.max(padX, Math.min(w - padX, inspectNormX * w));
      let snapX = clampedX;
      let snapPrice = activeCoin.price;
      let badgeLine1 = formatUsdUnit(activeCoin.price);
      let badgeLine2 = '';

      if (state.chartStyle === 'candles' && candles.length > 0) {
        const slotCount = Math.max(16, candles.length);
        const stepW = plotW / slotCount;
        const startOffset = (slotCount - candles.length) * stepW;
        const rawIdx = Math.round((clampedX - padX - startOffset - stepW / 2) / stepW);
        const idx = Math.max(0, Math.min(candles.length - 1, rawIdx));
        const cd = candles[idx];
        snapX = padX + startOffset + idx * stepW + stepW / 2;
        snapPrice = cd.close;
        const cdDelta = cd.open > 0 ? ((cd.close - cd.open) / cd.open) * 100 : 0;
        badgeLine1 = `${formatUsdUnit(cd.close)} (${cdDelta >= 0 ? '+' : ''}${cdDelta.toFixed(2)}%)`;
        badgeLine2 = `H ${formatUsdUnit(cd.high)} · L ${formatUsdUnit(cd.low)}`;
      } else if (series.length > 1) {
        const rawIdx = Math.round(((clampedX - padX) / plotW) * (series.length - 1));
        const idx = Math.max(0, Math.min(series.length - 1, rawIdx));
        snapX = padX + (idx / (series.length - 1)) * plotW;
        snapPrice = series[idx];
        const diffFromNow =
          snapPrice > 0 ? ((activeCoin.price - snapPrice) / snapPrice) * 100 : 0;
        badgeLine1 = formatUsdUnit(snapPrice);
        badgeLine2 =
          state.lang === 'en'
            ? `vs now ${diffFromNow >= 0 ? '+' : ''}${diffFromNow.toFixed(2)}%`
            : `к тек. ${diffFromNow >= 0 ? '+' : ''}${diffFromNow.toFixed(2)}%`;
      }

      const snapY = Math.max(padY, Math.min(h - padY, toY(snapPrice)));
      ctx.save();
      ctx.setLineDash([3, 3]);
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.65)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(snapX, padY - 4);
      ctx.lineTo(snapX, h - padY + 4);
      ctx.moveTo(padX, snapY);
      ctx.lineTo(w - padX, snapY);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.beginPath();
      ctx.arc(snapX, snapY, 4.2, 0, Math.PI * 2);
      ctx.fillStyle = '#38bdf8';
      ctx.fill();
      ctx.strokeStyle = '#070a12';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.font = '700 10px "JetBrains Mono", monospace';
      const w1 = ctx.measureText(badgeLine1).width;
      ctx.font = '600 9.5px "JetBrains Mono", monospace';
      const w2 = badgeLine2 ? ctx.measureText(badgeLine2).width : 0;
      const boxW = Math.max(w1, w2) + 14;
      const boxH = badgeLine2 ? 30 : 18;
      const boxX = snapX + 10 + boxW <= w - 4 ? snapX + 10 : Math.max(4, snapX - 10 - boxW);
      const boxY = Math.max(4, Math.min(h - boxH - 4, snapY - boxH / 2));

      ctx.fillStyle = 'rgba(7, 10, 18, 0.94)';
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.6)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(boxX, boxY, boxW, boxH, 6);
      ctx.fill();
      ctx.stroke();

      ctx.font = '700 10px "JetBrains Mono", monospace';
      ctx.fillStyle = '#f8fafc';
      ctx.fillText(badgeLine1, boxX + 7, boxY + 12);
      if (badgeLine2) {
        ctx.font = '600 9.5px "JetBrains Mono", monospace';
        ctx.fillStyle = '#94a3b8';
        ctx.fillText(badgeLine2, boxX + 7, boxY + 24);
      }
      ctx.restore();
    }

    ctx.restore();
  }, [
    activeCoin,
    displayCandles,
    displayLineSeries,
    showEma,
    timeframe,
    state.lang,
    state.chartStyle,
    state.futuresPos,
    state.activeOption,
    activeCoinLimits,
    chartCompact,
    heldQty,
    avgEntry,
    spotFeeRate,
    inspectNormX,
  ]);

  const activePos = state.futuresPos;
  const activePosPnl = getFuturesPnl(activePos, coins);
  const activePosRoe = activePos ? (activePosPnl / activePos.margin) * 100 : 0;

  return (
    <div className="screen-enter space-y-1.5 sm:space-y-2">
      {/* Ultra-Compact Collapsible News + Whale Strip (shown after 1st trade or during whale waves) */}
      {(state.stats.tradesCount > 0 || state.tutorialDone || whale.isActive) && (
      <div className="mt-0.5 mb-1 rounded-xl bg-[#0c101b] border border-slate-800/90 px-2.5 py-1.5 space-y-1">
        <div className="flex items-center justify-between gap-1.5">
          <button
            type="button"
            onClick={() => {
              playSfx?.('toggle');
              setIsNewsExpanded((v) => !v);
            }}
            className="flex items-center gap-1.5 min-w-0 flex-1 text-left"
          >
            <Newspaper className="w-3.5 h-3.5 text-amber-300 shrink-0" />
            <p className="text-[11px] sm:text-xs font-semibold text-slate-100 leading-tight truncate">
              {state.lang === 'en' ? currentNews.en : currentNews.ru}
            </p>
            <span
              className={`text-[10px] font-bold shrink-0 whitespace-nowrap ${
                state.newsSecLeft >= 29
                  ? 'text-sky-300'
                  : state.newsSecLeft >= 6
                    ? 'text-emerald-300'
                    : 'text-slate-500'
              }`}
            >
              {state.newsSecLeft >= 29
                ? state.lang === 'en'
                  ? 'Signal'
                  : 'Сигнал'
                : state.newsSecLeft >= 6
                  ? state.lang === 'en'
                    ? '⚡ Wave'
                    : '⚡ Волна'
                  : state.lang === 'en'
                    ? 'Settling'
                    : 'Отыграно'}
            </span>
            <span className="text-[10px] text-slate-500 font-mono-num shrink-0">
              {Math.max(0, state.newsSecLeft)}s
            </span>
            <ChevronDown
              className={`w-3 h-3 text-slate-400 shrink-0 transition-transform ${
                isNewsExpanded ? 'rotate-180' : ''
              }`}
            />
          </button>
          <button
            type="button"
            data-tour="market-analyze"
            onClick={() => {
              onAnalyzeNews();
              setIsNewsExpanded(true);
            }}
            title={t.analyzeBtn}
            className="h-6 px-2 rounded-md bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 text-[10px] font-bold text-amber-200 flex items-center gap-1 shrink-0 transition whitespace-nowrap"
          >
            <Search className="w-2.5 h-2.5" />
            {!newsUnlocked ? <span className="font-mono-num">${newsCost}</span> : <span>{t.analyzeBtn}</span>}
          </button>
        </div>

        {whale.isActive && (
          <div className="pt-1 border-t border-slate-800/70 flex items-center justify-between gap-2 text-[11px]">
            <div className="min-w-0">
              <div className="text-sky-200 font-semibold leading-snug truncate">
                🐋{' '}
                {state.lang === 'en'
                  ? `Whales: ${whale.coinId} (+10% PnL)`
                  : `Киты: ${whale.coinId} (+10% PnL)`}
              </div>
              <div className="text-[10px] text-amber-200/85 leading-tight truncate">
                {state.lang === 'en'
                  ? '1.8x swings & stop-hunts · go light on leverage'
                  : 'Волатильность ×1.8 и ложные шипы · осторожнее с плечами'}
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <span className="font-mono-num font-bold text-sky-300">{formatMmSs(whale.secLeft)}</span>
              {state.selectedCoin !== whale.coinId && (
                <button
                  type="button"
                  onClick={() => onSelectCoin(whale.coinId)}
                  className="px-1.5 py-0.5 rounded-md bg-sky-500/25 hover:bg-sky-500/35 border border-sky-400/50 text-sky-100 text-[10px] font-bold transition whitespace-nowrap"
                >
                  {whale.coinId} →
                </button>
              )}
            </div>
          </div>
        )}

        {(isNewsExpanded || newsUnlocked) && (
          <div className="space-y-1.5 pt-1 border-t border-slate-800/70">
            {isNewsExpanded && (
              <div className="flex items-start justify-between gap-2">
                <p className="text-xs text-slate-200 leading-snug flex-1">
                  {state.lang === 'en' ? currentNews.en : currentNews.ru}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    playSfx?.('toggle');
                    setShowArchive((v) => !v);
                  }}
                  className={`h-6 px-2 rounded-md border text-[10px] font-bold flex items-center gap-1 shrink-0 transition ${
                    showArchive
                      ? 'bg-slate-800 border-slate-600 text-white'
                      : 'bg-slate-900 hover:bg-slate-800 border-slate-700/80 text-slate-300'
                  }`}
                >
                  <Archive className="w-2.5 h-2.5" />
                  <span>{t.historyBtn}</span>
                </button>
              </div>
            )}
            {newsUnlocked && (
              <div className="rounded-lg bg-amber-950/30 border border-amber-500/35 px-2.5 py-1.5 space-y-1.5">
                <div className="text-xs text-amber-100 leading-snug">
                  {state.lang === 'en' ? currentNews.impactEn : currentNews.impactRu}
                </div>
                {(() => {
                  const affected = Object.entries(currentNews.effects)
                    .filter(([, mult]) => typeof mult === 'number' && Math.abs(mult) > 0.001)
                    .sort((a, b) => Math.abs(Number(b[1])) - Math.abs(Number(a[1])));
                  if (affected.length === 0) return null;
                  return (
                    <div className="flex flex-wrap items-center gap-1">
                      {affected.map(([cid, mult]) => {
                        const positive = Number(mult) > 0;
                        const isCur = cid === activeCoin.id;
                        return (
                          <button
                            key={cid}
                            type="button"
                            onClick={() => onSelectCoin(cid as CoinId)}
                            className={`h-6 px-2 rounded-md border text-[10px] font-bold font-mono-num inline-flex items-center gap-1 transition active:scale-95 ${
                              positive
                                ? isCur
                                  ? 'bg-emerald-500/30 border-emerald-300 text-emerald-100'
                                  : 'bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-400/45 text-emerald-200'
                                : isCur
                                  ? 'bg-rose-500/30 border-rose-300 text-rose-100'
                                  : 'bg-rose-500/15 hover:bg-rose-500/25 border-rose-400/45 text-rose-200'
                            }`}
                          >
                            <span>{cid}</span>
                            <span>{positive ? '↗' : '↘'}</span>
                          </button>
                        );
                      })}
                    </div>
                  );
                })()}
              </div>
            )}
            {isNewsExpanded && showArchive && (
              <div className="rounded-lg bg-[#070a12] border border-slate-800 p-2 text-xs text-slate-300 space-y-1 max-h-28 overflow-y-auto custom-scroll">
                {state.newsHistory.length === 0 ? (
                  <div className="text-slate-500">
                    {state.lang === 'en' ? 'Archive is empty yet.' : 'Архив пока пуст.'}
                  </div>
                ) : (
                  state.newsHistory.map((item, idx) => (
                    <div key={idx}>
                      <span className="text-slate-500 font-mono-num mr-1.5">[D{item.day}]</span>
                      {item.text}
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        )}
      </div>
      )}

      {/* Price Chart + Clickable Coin Selector + Compact Terminal */}
      <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-2 sm:p-3 space-y-1 sm:space-y-1.5">
        {/* Compact 2-zone Header: Coin + Live Price on Left, Portfolio + Chart Toggle on Right */}
        <div className="flex items-center justify-between gap-1.5 sm:gap-2">
          <div className="min-w-0 flex flex-col gap-0.5">
            <div className="flex items-center gap-1 sm:gap-1.5 min-w-0">
              <button
                type="button"
                data-tour="market-coin-picker"
                onClick={() => {
                  if (tourSandboxActive) {
                    const nextCoin = coins.find((c) => c.id !== activeCoin.id) || coins[0];
                    if (nextCoin) onSelectCoin(nextCoin.id);
                    return;
                  }
                  setCoinSearch('');
                  playSfx?.('toggle');
                  setCoinPickerOpen(true);
                }}
                aria-label={t.selectCoinTitle}
                className="group inline-flex items-center gap-1 px-1.5 sm:px-2 py-0.5 sm:py-1 rounded-lg bg-[#070a12] hover:bg-slate-800/90 border border-slate-700/80 hover:border-emerald-400/50 transition text-left h-7 sm:h-8 shrink-0"
              >
                <CoinIcon coinId={activeCoin.id} className="w-4 h-4 sm:w-5 sm:h-5" />
                <span className="font-extrabold text-xs sm:text-sm text-white">{activeCoin.name}</span>
                {whale.isActive && whale.coinId === activeCoin.id && (
                  <span className="text-[11px] shrink-0" aria-hidden="true">
                    🐋
                  </span>
                )}
                <ChevronDown className="w-3.5 h-3.5 text-emerald-400 group-hover:translate-y-0.5 transition-transform shrink-0" />
              </button>
              <div className="flex items-baseline gap-1 sm:gap-1.5 font-mono-num whitespace-nowrap min-w-0">
                <span className="text-[13px] sm:text-2xl font-extrabold text-white tracking-tight whitespace-nowrap">
                  {formatUsdUnit(activeCoin.price)}
                </span>
                <span
                  className={`text-[10px] sm:text-xs font-bold whitespace-nowrap shrink-0 ${
                    pctChange >= 0 ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {pctChange >= 0 ? '+' : ''}
                  {pctChange.toFixed(2)}%
                </span>
              </div>
            </div>
            <div className="flex items-center gap-1.5 text-[10px] sm:text-[11px] font-mono-num text-slate-400 truncate">
              <span className="text-sky-300 font-semibold">
                {formatCoinQty(heldQty, activeCoin.id)} {activeCoin.name}
              </span>
              <span className="text-slate-600">·</span>
              <span>{formatUsd(heldQty * activeCoin.price)}</span>
              {unrealizedUsd !== null && unrealizedPct !== null && (
                <>
                  <span className="text-slate-600">·</span>
                  <span className={unrealizedUsd >= 0 ? 'text-emerald-400 font-bold' : 'text-rose-400 font-bold'}>
                    {unrealizedUsd >= 0 ? '+' : ''}
                    {unrealizedPct.toFixed(1)}%
                  </span>
                </>
              )}
              {heldQty > 0 && effectiveMarketTab === 'spot' && spotSide === 'buy' && (
                <button
                  type="button"
                  onClick={() => {
                    playSfx?.('toggle');
                    setSpotSide('sell');
                    setSpotQty(Number(heldQty.toFixed(6)));
                  }}
                  className="ml-0.5 px-1.5 py-[1px] rounded bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/40 text-[9.5px] font-sans font-bold text-rose-200 transition active:scale-95 shrink-0"
                >
                  {state.lang === 'en' ? 'Sell' : 'Продать'}
                </button>
              )}
              {activeCoinLimits.length > 0 && (
                <>
                  <span className="text-slate-600">·</span>
                  <span className="text-amber-300">
                    {state.lang === 'en' ? `Lim:${activeCoinLimits.length}` : `Лим:${activeCoinLimits.length}`}
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-[#070a12] border border-slate-800 shrink-0">
            <button
              type="button"
              onClick={() => onSetChartStyle('line')}
              title={t.chartLineLabel}
              aria-label={t.chartLineLabel}
              className={`h-7 w-7 sm:w-auto px-0 sm:px-2 rounded-md text-[11px] font-bold flex items-center justify-center gap-1 transition active:scale-95 whitespace-nowrap ${
                state.chartStyle === 'line'
                  ? 'bg-slate-800 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <TrendingUp className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">{t.chartLineLabel}</span>
            </button>
            <button
              type="button"
              onClick={() => onSetChartStyle('candles')}
              title={t.chartCandlesLabel}
              aria-label={t.chartCandlesLabel}
              className={`h-7 w-7 sm:w-auto px-0 sm:px-2 rounded-md text-[11px] font-bold flex items-center justify-center gap-1 transition active:scale-95 whitespace-nowrap ${
                state.chartStyle === 'candles'
                  ? 'bg-slate-800 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <CandlestickChart className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">{t.chartCandlesLabel}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                playSfx?.('toggle');
                const next = !chartCompact;
                setChartCompact(next);
                try {
                  localStorage.setItem('cryptobomzh_chart_compact', next ? '1' : '0');
                } catch {
                  // ignore
                }
              }}
              title={chartCompact ? (state.lang === 'en' ? 'Normal chart' : 'Обычный график') : (state.lang === 'en' ? 'Compact chart' : 'Компактный график')}
              aria-label={chartCompact ? (state.lang === 'en' ? 'Normal chart' : 'Обычный график') : (state.lang === 'en' ? 'Compact chart' : 'Компактный график')}
              className={`h-7 w-7 sm:w-auto px-0 sm:px-2 rounded-md text-[11px] font-bold flex items-center justify-center gap-1 transition active:scale-95 whitespace-nowrap ${
                chartCompact
                  ? 'bg-sky-500/25 border border-sky-400/50 text-sky-200 shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {chartCompact ? (
                <>
                  <Maximize2 className="w-3.5 h-3.5 text-sky-300 shrink-0" />
                  <span className="hidden sm:inline text-[11px] font-mono-num">{state.lang === 'en' ? 'Full' : 'Полный'}</span>
                </>
              ) : (
                <>
                  <Minimize2 className="w-3.5 h-3.5 shrink-0" />
                  <span className="hidden sm:inline text-[11px] font-mono-num">{state.lang === 'en' ? 'Compact' : 'Компакт'}</span>
                </>
              )}
            </button>
            {onAddPriceAlert && (
              <button
                type="button"
                onClick={() => {
                  playSfx?.('toggle');
                  setAlertPopoverOpen((prev) => {
                    const next = !prev;
                    if (next) {
                      const suggested = Number((activeCoin.price * 1.05).toPrecision(5));
                      setAlertTargetInput(String(suggested));
                    }
                    return next;
                  });
                }}
                title={state.lang === 'en' ? 'Price Alerts' : 'Алерты по цене'}
                aria-label={state.lang === 'en' ? 'Price Alerts' : 'Алерты по цене'}
                className={`relative hidden sm:flex h-7 w-7 rounded-md items-center justify-center transition active:scale-95 ${
                  alertPopoverOpen || priceAlerts.some((a) => a.coinId === activeCoin.id)
                    ? 'bg-amber-500/20 border border-amber-400/50 text-amber-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {priceAlerts.some((a) => a.coinId === activeCoin.id) ? (
                  <BellRing className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <Bell className="w-3.5 h-3.5 shrink-0" />
                )}
                {priceAlerts.length > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[14px] h-[14px] px-0.5 rounded-full bg-amber-400 text-slate-950 text-[9px] font-black font-mono-num flex items-center justify-center leading-none">
                    {priceAlerts.length}
                  </span>
                )}
              </button>
            )}
          </div>
        </div>

        {/* Collapsible Inline Price Alert Creator & Active List */}
        {alertPopoverOpen && onAddPriceAlert && (
          <div className="rounded-xl bg-[#070a12] border border-amber-400/35 p-2.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-extrabold text-amber-200 min-w-0">
                <BellRing className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                <span className="truncate">
                  {state.lang === 'en'
                    ? `Price Alert · ${activeCoin.name} (${priceAlerts.length}/${MAX_PRICE_ALERTS})`
                    : `Алерт цены · ${activeCoin.name} (${priceAlerts.length}/${MAX_PRICE_ALERTS})`}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setAlertPopoverOpen(false)}
                className="w-6 h-6 rounded-md bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-white flex items-center justify-center shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {([-10, -5, 5, 10] as const).map((pct) => {
                const preset = Number((activeCoin.price * (1 + pct / 100)).toPrecision(5));
                return (
                  <button
                    key={pct}
                    type="button"
                    onClick={() => {
                      playSfx?.('toggle');
                      setAlertTargetInput(String(preset));
                    }}
                    className={`px-2 py-1 rounded-lg border text-[10px] font-extrabold font-mono-num transition ${
                      pct > 0
                        ? 'bg-emerald-500/10 border-emerald-400/30 text-emerald-300 hover:bg-emerald-500/20'
                        : 'bg-rose-500/10 border-rose-400/30 text-rose-300 hover:bg-rose-500/20'
                    }`}
                  >
                    {pct > 0 ? `+${pct}%` : `${pct}%`}
                  </button>
                );
              })}
              <div className="flex-1 min-w-[140px] flex items-center gap-1.5">
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={alertTargetInput}
                  onChange={(e) => setAlertTargetInput(e.target.value)}
                  placeholder={formatUsdUnit(activeCoin.price)}
                  className="w-full min-h-[30px] px-2 rounded-lg bg-[#0c101b] border border-slate-700 text-xs font-mono-num text-white focus:outline-none focus:border-amber-400"
                />
                <button
                  type="button"
                  disabled={priceAlerts.length >= MAX_PRICE_ALERTS}
                  onClick={() => {
                    const num = Number(alertTargetInput.replace(',', '.'));
                    if (!Number.isFinite(num) || num <= 0) return;
                    onAddPriceAlert(activeCoin.id, num);
                    playSfx?.('win');
                  }}
                  className="min-h-[30px] px-2.5 rounded-lg bg-amber-400 hover:bg-amber-300 disabled:opacity-45 text-slate-950 font-extrabold text-[11px] whitespace-nowrap shrink-0 transition"
                >
                  {state.lang === 'en' ? 'Set' : 'Создать'}
                </button>
              </div>
            </div>

            {priceAlerts.length > 0 && (
              <div className="space-y-1 pt-1 border-t border-slate-800/80">
                {priceAlerts.map((al) => {
                  const coinMeta = coins.find((c) => c.id === al.coinId);
                  return (
                    <div
                      key={al.id}
                      className="flex items-center justify-between gap-2 text-[11px] px-2 py-1 rounded-lg bg-[#0c101b] border border-slate-800/80"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          if (al.coinId !== activeCoin.id) onSelectCoin(al.coinId);
                        }}
                        className="flex items-center gap-1.5 min-w-0 text-left"
                      >
                        <CoinIcon coinId={al.coinId} className="w-3.5 h-3.5 shrink-0" />
                        <span className="font-bold text-white">{coinMeta?.name || al.coinId}</span>
                        <span
                          className={`font-mono-num font-bold ${
                            al.direction === 'above' ? 'text-emerald-300' : 'text-rose-300'
                          }`}
                        >
                          {al.direction === 'above' ? '≥' : '≤'} {formatUsdUnit(al.targetPrice)}
                        </span>
                      </button>
                      {onRemovePriceAlert && (
                        <button
                          type="button"
                          onClick={() => {
                            playSfx?.('toggle');
                            onRemovePriceAlert(al.id);
                          }}
                          aria-label={state.lang === 'en' ? 'Delete alert' : 'Удалить алерт'}
                          className="w-6 h-6 rounded-md hover:bg-rose-500/20 text-slate-400 hover:text-rose-300 flex items-center justify-center shrink-0 transition"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Compact mobile toggle for Timeframes & Indicators (keeps Spot first-glance clean; always expanded on sm+) */}
        <div className="flex sm:hidden items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              playSfx?.('toggle');
              const next = !proChartToolsOpen;
              setProChartToolsOpen(next);
              try {
                localStorage.setItem('cryptobomzh_pro_chart_tools', next ? '1' : '0');
              } catch {
                // ignore
              }
            }}
            className={`h-6 px-2 rounded-md border text-[10px] font-mono-num font-bold inline-flex items-center gap-1.5 transition ${
              proChartToolsOpen
                ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200'
                : 'bg-[#070a12] border-slate-800 text-slate-300'
            }`}
          >
            <span>
              {timeframe === '2m'
                ? state.lang === 'en'
                  ? '2m'
                  : '2м'
                : timeframe === '15m'
                  ? state.lang === 'en'
                    ? '15m'
                    : '15м'
                  : timeframe === '1h'
                    ? state.lang === 'en'
                      ? '1h'
                      : '1ч'
                    : state.lang === 'en'
                      ? '4h'
                      : '4ч'}
              {showEma ? ' · EMA' : ''}
              {showAnalytics ? ' · RSI' : ''}
            </span>
            <ChevronDown
              className={`w-3 h-3 transition-transform ${proChartToolsOpen ? 'rotate-180' : ''}`}
            />
          </button>
          {onAddPriceAlert ? (
            <button
              type="button"
              onClick={() => {
                playSfx?.('toggle');
                setAlertPopoverOpen((prev) => {
                  const next = !prev;
                  if (next) {
                    const suggested = Number((activeCoin.price * 1.05).toPrecision(5));
                    setAlertTargetInput(String(suggested));
                  }
                  return next;
                });
              }}
              className={`h-6 px-2 rounded-md border text-[10px] font-bold inline-flex items-center gap-1 transition active:scale-95 shrink-0 ${
                alertPopoverOpen || priceAlerts.some((a) => a.coinId === activeCoin.id)
                  ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                  : 'bg-[#070a12] border-slate-800 text-slate-300 hover:text-white'
              }`}
            >
              {priceAlerts.some((a) => a.coinId === activeCoin.id) ? (
                <BellRing className="w-3 h-3 text-amber-300 shrink-0" />
              ) : (
                <Bell className="w-3 h-3 text-amber-300/80 shrink-0" />
              )}
              <span>{state.lang === 'en' ? 'Alert' : 'Алерт'}</span>
              {priceAlerts.length > 0 && (
                <span className="px-1 py-[0.5px] rounded bg-amber-400 text-slate-950 text-[9px] font-black font-mono-num leading-none">
                  {priceAlerts.length}
                </span>
              )}
            </button>
          ) : (
            <span className="text-[10px] text-slate-500 font-medium truncate">
              {proChartToolsOpen
                ? state.lang === 'en'
                  ? 'Hide chart tools'
                  : 'Скрыть панель'
                : state.lang === 'en'
                  ? 'Timeframe & indicators'
                  : 'Таймфрейм и индикаторы'}
            </span>
          )}
        </div>

        {/* Timeframe Selector (2m / 15m / 1h / 4h) + Technical Indicator Toggles (EMA / RSI) */}
        <div className={`${proChartToolsOpen ? 'flex' : 'hidden sm:flex'} items-center justify-between gap-1.5`}>
          <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-[#070a12] border border-slate-800/90">
            {(
              [
                { id: '2m', ru: '2м', en: '2m' },
                { id: '15m', ru: '15м', en: '15m' },
                { id: '1h', ru: '1ч', en: '1h' },
                { id: '4h', ru: '4ч', en: '4h' },
              ] as const
            ).map((tf) => {
              const active = timeframe === tf.id;
              return (
                <button
                  key={tf.id}
                  type="button"
                  onClick={() => {
                    playSfx?.('toggle');
                    setTimeframe(tf.id);
                    try {
                      localStorage.setItem('cryptobomzh_chart_tf', tf.id);
                    } catch {
                      // ignore
                    }
                  }}
                  className={`h-6 px-2 rounded-md text-[10px] sm:text-[11px] font-mono-num font-bold transition whitespace-nowrap flex items-center gap-1 ${
                    active
                      ? 'bg-emerald-500/20 border border-emerald-400/45 text-emerald-200'
                      : 'text-slate-400 hover:text-slate-200 border border-transparent'
                  }`}
                >
                  <span>{state.lang === 'en' ? tf.en : tf.ru}</span>
                  {active && tfLoading && (
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-300 animate-pulse" />
                  )}
                </button>
              );
            })}
          </div>

          <div className="inline-flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                playSfx?.('toggle');
                const next = !showEma;
                setShowEma(next);
                try {
                  localStorage.setItem('cryptobomzh_chart_ema', next ? '1' : '0');
                } catch {
                  // ignore
                }
              }}
              className={`h-6 px-2 rounded-md border text-[10px] font-mono-num font-bold transition ${
                showEma
                  ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              EMA
            </button>
            <button
              type="button"
              onClick={() => {
                playSfx?.('toggle');
                const next = !showAnalytics;
                setShowAnalytics(next);
                try {
                  localStorage.setItem('cryptobomzh_chart_analytics', next ? '1' : '0');
                } catch {
                  // ignore
                }
              }}
              className={`h-6 px-2 rounded-md border text-[10px] font-mono-num font-bold transition ${
                showAnalytics
                  ? 'bg-sky-500/20 border-sky-400/50 text-sky-200'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              RSI
            </button>
          </div>
        </div>

        {/* Chart Canvas — adaptive height + touch/mouse crosshair inspection */}
        <div
          data-tour="market-chart"
          onMouseMove={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            if (rect.width > 0) {
              setInspectNormX(Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)));
            }
          }}
          onMouseLeave={() => setInspectNormX(null)}
          onTouchStart={(e) => {
            if (e.touches.length !== 1) return;
            const rect = e.currentTarget.getBoundingClientRect();
            if (rect.width > 0) {
              setInspectNormX(Math.max(0, Math.min(1, (e.touches[0].clientX - rect.left) / rect.width)));
            }
          }}
          onTouchMove={(e) => {
            if (e.touches.length !== 1) return;
            const rect = e.currentTarget.getBoundingClientRect();
            if (rect.width > 0) {
              setInspectNormX(Math.max(0, Math.min(1, (e.touches[0].clientX - rect.left) / rect.width)));
            }
          }}
          onTouchEnd={() => setInspectNormX(null)}
          onTouchCancel={() => setInspectNormX(null)}
          className={`relative w-full transition-all duration-200 select-none ${chartCompact ? 'h-[96px] sm:h-[124px]' : 'h-[168px] sm:h-60 lg:h-72'} rounded-xl bg-[#070a12] border border-slate-800/90 overflow-hidden cursor-crosshair`}
        >
          <canvas ref={canvasRef} className="w-full h-full block" />
        </div>

        {/* Clean Single-Row Timeframe Signal & 24h Position Strip (tap for details) */}
        {showAnalytics && !isRookieMarket && (() => {
          const tfBadgeLabel =
            timeframe === '2m'
              ? state.lang === 'en'
                ? '2m'
                : '2м'
              : timeframe === '15m'
                ? state.lang === 'en'
                  ? '15m'
                  : '15м'
                : timeframe === '1h'
                  ? state.lang === 'en'
                    ? '1h'
                    : '1ч'
                  : state.lang === 'en'
                    ? '4h'
                    : '4ч';

          return (
          <div className="rounded-xl bg-[#070a12]/90 border border-slate-800/80 px-2.5 py-1.5 space-y-1.5">
            <button
              type="button"
              onClick={() => {
                playSfx?.('toggle');
                setAnalyticsExpanded((v) => !v);
              }}
              className="w-full flex items-center justify-between gap-2 text-[11px] text-left"
            >
              <div className="flex items-center gap-1.5 min-w-0 shrink">
                <span className="px-1 py-[1px] rounded bg-slate-800/90 border border-slate-700/80 text-[9.5px] font-mono-num font-bold text-slate-300 shrink-0 leading-none">
                  {tfBadgeLabel}
                </span>
                <span
                  title={state.lang === 'en' ? trendSignal.enLabel : trendSignal.ruLabel}
                  aria-label={state.lang === 'en' ? trendSignal.enLabel : trendSignal.ruLabel}
                  className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md border shrink-0 ${
                    trendSignal.tone === 'emerald'
                      ? 'bg-emerald-500/12 border-emerald-400/35 text-emerald-300'
                      : trendSignal.tone === 'rose'
                        ? 'bg-rose-500/12 border-rose-400/35 text-rose-300'
                        : trendSignal.tone === 'amber'
                          ? 'bg-amber-500/12 border-amber-400/35 text-amber-200'
                          : 'bg-slate-800/80 border-slate-700/70 text-slate-300'
                  }`}
                >
                  {trendSignal.kind === 'oversold_bounce' ? (
                    <>
                      <TrendingUp className="w-3.5 h-3.5 shrink-0" />
                      <ArrowUp className="w-2.5 h-2.5 shrink-0" />
                    </>
                  ) : trendSignal.kind === 'overbought_peak' ? (
                    <>
                      <TrendingDown className="w-3.5 h-3.5 shrink-0" />
                      <ArrowDown className="w-2.5 h-2.5 shrink-0" />
                    </>
                  ) : trendSignal.kind === 'uptrend' ? (
                    <TrendingUp className="w-3.5 h-3.5 shrink-0" />
                  ) : trendSignal.kind === 'downtrend' ? (
                    <TrendingDown className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <Minus className="w-3.5 h-3.5 shrink-0" />
                  )}
                </span>
                <span className="text-slate-600 shrink-0">·</span>
                <span
                  className={`font-mono-num font-bold shrink-0 inline-flex items-center gap-1 ${
                    rsiZone === 'oversold'
                      ? 'text-emerald-300'
                      : rsiZone === 'overbought'
                        ? 'text-rose-300'
                        : 'text-slate-300'
                  }`}
                >
                  <span>RSI {rsiValue ?? '--'}</span>
                  <span className="inline-block w-7 h-1.5 rounded-full bg-slate-800 overflow-hidden align-middle">
                    <span
                      className={`block h-full rounded-full ${
                        rsiZone === 'oversold'
                          ? 'bg-emerald-400'
                          : rsiZone === 'overbought'
                            ? 'bg-rose-400'
                            : 'bg-sky-400'
                      }`}
                      style={{ width: `${Math.max(4, Math.min(100, rsiValue ?? 50))}%` }}
                    />
                  </span>
                </span>
              </div>

              <div className="flex items-center gap-1 sm:gap-1.5 min-w-0 justify-end font-mono-num shrink-0">
                <span className="text-[9px] sm:text-[9.5px] text-slate-500 font-semibold shrink-0">
                  {state.lang === 'en' ? '24h' : '24ч'}
                </span>
                <span className="text-[10px] text-slate-400 font-bold shrink-0">L</span>
                <div className="relative w-10 sm:w-20 h-1.5 rounded-full bg-slate-800 overflow-visible">
                  <div
                    className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-emerald-500/70 via-amber-400/70 to-rose-500/70"
                    style={{ width: `${rangePosPct}%` }}
                  />
                  <span
                    className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2 h-2 rounded-full border border-[#070a12] shadow ${
                      rangePosPct <= 25
                        ? 'bg-emerald-400'
                        : rangePosPct >= 75
                          ? 'bg-rose-400'
                          : 'bg-amber-300'
                    }`}
                    style={{ left: `${rangePosPct}%` }}
                  />
                </div>
                <span className="text-[10px] text-slate-400 font-bold shrink-0">H</span>
                <span className="text-[10.5px] text-slate-200 font-bold shrink-0">{rangePosPct}%</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 text-slate-400 shrink-0 transition-transform ${
                    analyticsExpanded ? 'rotate-180' : ''
                  }`}
                />
              </div>
            </button>

            {/* Human-Readable Multi-Timeframe Contextual Market Action Verdict */}
            {(() => {
              const isWhaleSelected = whale.isActive && whale.coinId === activeCoin.id;
              const isHeavySpotSlip =
                effectiveMarketTab === 'spot' &&
                effectiveSpotMode === 'market' &&
                spotSide === 'buy' &&
                clampedSpotQty > 0 &&
                spotImpactSlip >= 0.004;
              const spotPositionUsd = heldQty * activeCoin.price;
              const isMeaningfulSpotPos =
                heldQty > 0 && spotPositionUsd >= Math.max(5, netWorth * 0.02);
              const inSpotProfit =
                effectiveMarketTab === 'spot' &&
                isMeaningfulSpotPos &&
                unrealizedPct !== null &&
                unrealizedPct >= 1.5;

              let shortBadge = '';
              let shortCue = '';
              let badgeCls = 'bg-slate-800/80 border-slate-700/70 text-slate-200';
              let verdictText = '';
              let verdictTone = 'text-slate-300';
              let showQuickFixSell = false;

              if (isWhaleSelected) {
                shortBadge = state.lang === 'en' ? '🐋 Whales ×1.8' : '🐋 Киты ×1.8';
                shortCue = state.lang === 'en' ? 'Spot in pieces' : 'Спот частями';
                badgeCls = 'bg-sky-500/15 border-sky-400/40 text-sky-200';
                verdictText =
                  state.lang === 'en'
                    ? 'Whale wave: 1.8x swings + fake spikes — trade dips in portions, go light on leverage'
                    : 'Волна китов: свечи ×1.8 и ложные шипы — бери частями на Спот, осторожнее с плечами';
                verdictTone = 'text-sky-200';
              } else if (isHeavySpotSlip) {
                shortBadge = state.lang === 'en' ? `⚠️ Slip +${(spotImpactSlip * 100).toFixed(1)}%` : `⚠️ Слип +${(spotImpactSlip * 100).toFixed(1)}%`;
                shortCue = state.lang === 'en' ? 'Split / Limit order' : 'Дроби / Лимитка';
                badgeCls = 'bg-amber-500/15 border-amber-400/40 text-amber-200';
                verdictText =
                  state.lang === 'en'
                    ? `Large order slippage +${(spotImpactSlip * 100).toFixed(1)}% — split size, use Limit, or upgrade housing/P2P`
                    : `Крупный ордер (+${(spotImpactSlip * 100).toFixed(1)}% проскальзывание) — бери частями, Лимиткой или качай жильё/P2P`;
                verdictTone = 'text-amber-200';
              } else if (inSpotProfit && unrealizedPct !== null) {
                const nearPeak = rsiZone === 'overbought' || rangePosPct >= 75;
                shortBadge = `💰 +${unrealizedPct.toFixed(1)}% (0⚡)`;
                shortCue = nearPeak
                  ? state.lang === 'en'
                    ? 'Near peak · Lock profit'
                    : 'У пика · Фиксируй'
                  : state.lang === 'en'
                    ? 'In profit'
                    : 'В плюсе';
                badgeCls = 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200';
                verdictText = nearPeak
                  ? state.lang === 'en'
                    ? `In profit +${unrealizedPct.toFixed(1)}% near peak — great time to take profit (0⚡)`
                    : `В плюсе +${unrealizedPct.toFixed(1)}% у пика — отличный момент зафиксировать без ⚡`
                  : state.lang === 'en'
                    ? `In profit +${unrealizedPct.toFixed(1)}% — safe to take profit (0⚡)`
                    : `В плюсе +${unrealizedPct.toFixed(1)}% — можно фиксировать без траты ⚡`;
                verdictTone = 'text-emerald-300';
                showQuickFixSell = spotSide !== 'sell';
              } else if (rangePosPct <= 25 && rsiZone === 'oversold') {
                shortBadge = state.lang === 'en' ? '🟢 24h Low' : '🟢 Дно 24ч';
                shortCue = state.lang === 'en' ? 'Partial buy 25–50%' : 'Добор 25–50%';
                badgeCls = 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200';
                verdictText =
                  state.lang === 'en'
                    ? `24h Low + ${tfBadgeLabel} oversold — strong zone for a partial 25–50% entry`
                    : `Дно 24ч + перепродано (${tfBadgeLabel}) — сильная зона для частичной покупки (25–50%)`;
                verdictTone = 'text-emerald-300';
              } else if (rangePosPct <= 30 && rsiZone === 'overbought') {
                shortBadge = state.lang === 'en' ? `⏳ ${tfBadgeLabel} Hot` : `⏳ Перегрев ${tfBadgeLabel}`;
                shortCue = state.lang === 'en' ? 'Wait EMA dip' : 'Жди откат к EMA';
                badgeCls = 'bg-amber-500/15 border-amber-400/40 text-amber-200';
                verdictText =
                  state.lang === 'en'
                    ? `Still low on 24h (${rangePosPct}%), but ${tfBadgeLabel} is overheated — wait for a pullback to EMA`
                    : `По 24ч недорого (${rangePosPct}%), но ${tfBadgeLabel} перегрет — жди откат к EMA`;
                verdictTone = 'text-amber-200';
              } else if (rangePosPct >= 75 && rsiZone === 'overbought') {
                shortBadge = state.lang === 'en' ? '🔴 24h Peak' : '🔴 Пик 24ч';
                shortCue = state.lang === 'en' ? 'Risky · Wait dip' : 'Опасно · Жди откат';
                badgeCls = 'bg-rose-500/15 border-rose-400/40 text-rose-200';
                verdictText =
                  state.lang === 'en'
                    ? `24h High + ${tfBadgeLabel} overbought — risky to chase; better wait or take profit`
                    : `Пик 24ч + перегрев (${tfBadgeLabel}) — покупать поздно, лучше ждать откат или фиксировать`;
                verdictTone = 'text-rose-300';
              } else if (rangePosPct >= 78 && rsiZone === 'oversold') {
                shortBadge = state.lang === 'en' ? `⚠️ High (${rangePosPct}%)` : `⚠️ У пика (${rangePosPct}%)`;
                shortCue = state.lang === 'en' ? 'Micro dip · Risky' : 'Мелкий откат · Риск';
                badgeCls = 'bg-amber-500/15 border-amber-400/40 text-amber-200';
                verdictText =
                  state.lang === 'en'
                    ? `Near 24h High (${rangePosPct}%) — ${tfBadgeLabel} dip is just a micro pullback, risky entry`
                    : `У пика 24ч (${rangePosPct}%) — на ${tfBadgeLabel} лишь мелкий откат, вход рискованный`;
                verdictTone = 'text-amber-200';
              } else if (
                timeframe !== '1h' &&
                timeframe !== '4h' &&
                activeCoinStats.change1hPct >= 1.2 &&
                (rsiZone === 'oversold' || trendSignal.kind === 'downtrend')
              ) {
                shortBadge = state.lang === 'en' ? `📈 1h +${activeCoinStats.change1hPct.toFixed(1)}%` : `📈 Фон 1ч +${activeCoinStats.change1hPct.toFixed(1)}%`;
                shortCue = state.lang === 'en' ? 'Dip near EMA' : 'Откат к EMA';
                badgeCls = 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200';
                verdictText =
                  state.lang === 'en'
                    ? `1h trend is up (+${activeCoinStats.change1hPct.toFixed(1)}%), ${tfBadgeLabel} dip — look for entry near EMA`
                    : `Фон 1ч вверх (+${activeCoinStats.change1hPct.toFixed(1)}%), на ${tfBadgeLabel} откат — удобно искать вход у EMA`;
                verdictTone = 'text-emerald-200';
              } else if (
                activeCoin.id !== 'BTC' &&
                btcDriverStats &&
                btcDriverStats.change1hPct <= -1.2 &&
                trendSignal.kind !== 'uptrend'
              ) {
                shortBadge = `📉 BTC ${btcDriverStats.change1hPct.toFixed(1)}%`;
                shortCue = state.lang === 'en' ? 'Alts pressured' : 'Альты под давлением';
                badgeCls = 'bg-amber-500/15 border-amber-400/40 text-amber-200';
                verdictText =
                  state.lang === 'en'
                    ? `BTC is dropping (${btcDriverStats.change1hPct.toFixed(1)}% 1h) — altcoins face pressure`
                    : `BTC снижается (${btcDriverStats.change1hPct.toFixed(1)}% за 1ч) — альты под давлением, не спеши`;
                verdictTone = 'text-amber-200';
              } else if (rsiZone === 'oversold' || rangePosPct <= 20) {
                shortBadge = state.lang === 'en' ? '🟢 Oversold' : '🟢 Перепродано';
                shortCue = state.lang === 'en' ? 'Partial 25–50%' : 'Добор 25–50%';
                badgeCls = 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200';
                verdictText =
                  state.lang === 'en'
                    ? `${tfBadgeLabel}: oversold / near 24h Low — good zone for a partial entry`
                    : `${tfBadgeLabel}: перепродано / у дна 24ч — удачно для частичной покупки (25–50%)`;
                verdictTone = 'text-emerald-300';
              } else if (rsiZone === 'overbought' || rangePosPct >= 80) {
                shortBadge = state.lang === 'en' ? '🔴 Overheated' : '🔴 Перегрето';
                shortCue = state.lang === 'en' ? 'Wait pullback' : 'Жди откат';
                badgeCls = 'bg-rose-500/15 border-rose-400/40 text-rose-200';
                verdictText =
                  state.lang === 'en'
                    ? `${tfBadgeLabel}: overheated / near 24h High — risky to buy late, wait for pullback`
                    : `${tfBadgeLabel}: перегрето / у пика 24ч — покупать поздно, лучше ждать откат`;
                verdictTone = 'text-rose-300';
              } else if (trendSignal.kind === 'uptrend') {
                shortBadge = state.lang === 'en' ? '📈 Uptrend' : '📈 Тренд вверх';
                shortCue = state.lang === 'en' ? 'Buy dips to EMA' : 'Откаты к EMA';
                badgeCls = 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200';
                verdictText =
                  state.lang === 'en'
                    ? `${tfBadgeLabel} uptrend — dips toward yellow EMA often bounce`
                    : `${tfBadgeLabel}: тренд вверх — откаты к жёлтой EMA часто выкупают`;
                verdictTone = 'text-emerald-200/90';
              } else if (trendSignal.kind === 'downtrend') {
                shortBadge = state.lang === 'en' ? '📉 Downtrend' : '📉 Тренд вниз';
                shortCue = state.lang === 'en' ? 'Wait EMA break' : 'Жди пробой EMA';
                badgeCls = 'bg-rose-500/15 border-rose-400/35 text-rose-200';
                verdictText =
                  state.lang === 'en'
                    ? `${tfBadgeLabel} downtrend — wait for candles to break back above EMA`
                    : `${tfBadgeLabel}: тренд вниз — не спеши ловить падение до пробоя EMA вверх`;
                verdictTone = 'text-rose-200/90';
              } else {
                shortBadge = state.lang === 'en' ? '⚖️ Range' : '⚖️ Боковик';
                shortCue = state.lang === 'en' ? 'Edges / Limits' : 'Края / Лимитки';
                badgeCls = 'bg-slate-800/80 border-slate-700/70 text-slate-200';
                verdictText =
                  state.lang === 'en'
                    ? `${tfBadgeLabel} range — trade near L—H edges or set Limit orders`
                    : `${tfBadgeLabel}: спокойный боковик — удобно брать у краёв или Лимитками`;
                verdictTone = 'text-slate-300';
              }

              return (
                <>
                  <div className="pt-1 border-t border-slate-800/70 flex items-center justify-between gap-2 text-[10.5px] leading-snug">
                    <div className="flex items-center gap-1.5 min-w-0 flex-1 overflow-hidden">
                      <span
                        className={`inline-flex items-center px-1.5 py-0.5 rounded-md border text-[10px] font-extrabold shrink-0 whitespace-nowrap ${badgeCls}`}
                      >
                        {shortBadge}
                      </span>
                      <span className={`${verdictTone} font-semibold truncate`}>
                        {shortCue}
                      </span>
                    </div>
                    {showQuickFixSell && (
                      <button
                        type="button"
                        onClick={() => {
                          playSfx?.('toggle');
                          setSpotSide('sell');
                          setSpotQty(Number(heldQty.toFixed(6)));
                        }}
                        className="px-2 py-0.5 rounded-md bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/45 text-[10px] font-bold text-emerald-200 shrink-0 transition active:scale-95"
                      >
                        {state.lang === 'en' ? 'Fix →' : 'Продать →'}
                      </button>
                    )}
                  </div>

                  {analyticsExpanded && (
                    <div className="pt-1.5 border-t border-slate-800/70 space-y-1.5">
                      <div
                        className={`text-[10.5px] font-bold flex items-center gap-1.5 ${
                          trendSignal.tone === 'emerald'
                            ? 'text-emerald-300'
                            : trendSignal.tone === 'rose'
                              ? 'text-rose-300'
                              : trendSignal.tone === 'amber'
                                ? 'text-amber-200'
                                : 'text-slate-200'
                        }`}
                      >
                        {trendSignal.kind === 'oversold_bounce' || trendSignal.kind === 'uptrend' ? (
                          <TrendingUp className="w-3.5 h-3.5 shrink-0" />
                        ) : trendSignal.kind === 'overbought_peak' || trendSignal.kind === 'downtrend' ? (
                          <TrendingDown className="w-3.5 h-3.5 shrink-0" />
                        ) : (
                          <Minus className="w-3.5 h-3.5 shrink-0" />
                        )}
                        <span>{state.lang === 'en' ? trendSignal.enLabel : trendSignal.ruLabel}</span>
                      </div>
                      <div className={`text-[10.5px] leading-snug font-medium ${verdictTone}`}>
                        {verdictText}
                      </div>
                      <div className="flex items-center justify-between gap-2 text-[10.5px] font-mono-num flex-wrap">
                        <div className="flex items-center gap-2.5 shrink-0">
                          <span className="text-slate-400">
                            {state.lang === 'en' ? '1h:' : '1ч:'}{' '}
                            <strong
                              className={
                                activeCoinStats.change1hPct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                              }
                            >
                              {activeCoinStats.change1hPct >= 0 ? '+' : ''}
                              {activeCoinStats.change1hPct.toFixed(1)}%
                            </strong>
                          </span>
                          <span className="text-slate-400">
                            {state.lang === 'en' ? '24h:' : '24ч:'}{' '}
                            <strong
                              className={
                                activeCoinStats.change24hPct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                              }
                            >
                              {activeCoinStats.change24hPct >= 0 ? '+' : ''}
                              {activeCoinStats.change24hPct.toFixed(1)}%
                            </strong>
                          </span>
                        </div>

                        {activeCoin.id !== 'BTC' && btcDriverStats ? (
                          <button
                            type="button"
                            onClick={() => onSelectCoin('BTC')}
                            className="font-mono-num text-[10.5px] text-slate-300 hover:text-white inline-flex items-center gap-1 transition shrink-0"
                          >
                            <span className="text-amber-300 font-bold">BTC</span>
                            <span className="text-slate-500">{state.lang === 'en' ? '1h' : '1ч'}</span>
                            <span
                              className={`font-bold ${
                                btcDriverStats.change1hPct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                              }`}
                            >
                              {btcDriverStats.change1hPct >= 0 ? '+' : ''}
                              {btcDriverStats.change1hPct.toFixed(1)}%
                            </span>
                          </button>
                        ) : (
                          <span className="text-slate-400 truncate">
                            {formatUsdUnit(activeCoinStats.low24h)} — {formatUsdUnit(activeCoinStats.high24h)}
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] text-slate-400 leading-snug">
                        {state.lang === 'en'
                          ? 'Pro rule (like real exchanges): 1h/4h show the main trend & 24h zone, 15m balances signal vs noise, and 2m times your exact entry.'
                          : 'Как на реальной бирже: 1ч/4ч задают главный тренд и фон 24ч, 15м — рабочий баланс без шума, а 2м — точный прицел входа.'}
                      </div>
                    </div>
                  )}
                </>
              );
            })()}
          </div>
          );
        })()}

        {/* Full-Width Stable Mode Tabs: Spot / Futures / Options (shown after 1st trade; swipeable on mobile) */}
        {!isRookieMarket && (
        <div
          data-tour="market-trade-tabs"
          onTouchStart={(e) => {
            if (e.touches.length !== 1) return;
            tradeSwipeRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
          }}
          onTouchEnd={(e) => {
            if (!tradeSwipeRef.current || e.changedTouches.length !== 1) return;
            const dx = e.changedTouches[0].clientX - tradeSwipeRef.current.x;
            const dy = Math.abs(e.changedTouches[0].clientY - tradeSwipeRef.current.y);
            tradeSwipeRef.current = null;
            if (Math.abs(dx) < 48 || Math.abs(dx) < dy * 1.4) return;
            const unlockedTabs: MarketTradeTab[] = [
              'spot',
              ...(futuresUnlocked ? (['futures'] as MarketTradeTab[]) : []),
              ...(optionsUnlocked ? (['options'] as MarketTradeTab[]) : []),
            ];
            if (unlockedTabs.length < 2) return;
            const curIdx = unlockedTabs.indexOf(effectiveMarketTab);
            if (curIdx < 0) return;
            const nextIdx = dx < 0 ? curIdx + 1 : curIdx - 1;
            if (nextIdx >= 0 && nextIdx < unlockedTabs.length) {
              onSetMarketTab(unlockedTabs[nextIdx]);
            }
          }}
          className="w-full grid grid-cols-3 gap-1 p-0.5 rounded-xl bg-[#070a12] border border-slate-800/80"
        >
          <button
            type="button"
            onClick={() => onSetMarketTab('spot')}
            className={`h-8 rounded-lg px-1.5 text-[11px] sm:text-xs font-bold transition flex items-center justify-center gap-1 whitespace-nowrap ${
              effectiveMarketTab === 'spot'
                ? 'bg-emerald-600/25 border border-emerald-400/50 text-emerald-100'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Briefcase className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
            <span title={getGlossaryBody('spot', state.lang)}>
              {t.marketTabSpot}
            </span>
          </button>
          <button
            type="button"
            onClick={() => {
              if (!futuresUnlocked) {
                onLockedFeature('futures');
                return;
              }
              onSetMarketTab('futures');
            }}
            className={`h-8 rounded-lg px-1.5 text-[11px] sm:text-xs font-bold transition flex items-center justify-center gap-1 whitespace-nowrap ${
              effectiveMarketTab === 'futures'
                ? 'bg-indigo-600/30 border border-indigo-400/50 text-indigo-100'
                : futuresUnlocked
                  ? 'text-slate-400 hover:text-slate-200'
                  : 'text-slate-500 hover:text-slate-300'
            }`}
          >
            {futuresUnlocked ? <Zap className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" /> : <Lock className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />}
            <span title={getGlossaryBody('futures', state.lang)}>
              {t.marketTabFutures}
            </span>
          </button>
          <button
            type="button"
            onClick={() => {
              if (!optionsUnlocked) {
                onLockedFeature('options');
                return;
              }
              onSetMarketTab('options');
            }}
            className={`relative h-8 rounded-lg px-1.5 text-[11px] sm:text-xs font-bold transition flex items-center justify-center gap-1 whitespace-nowrap ${
              effectiveMarketTab === 'options'
                ? 'bg-amber-500/25 border border-amber-400/50 text-amber-100'
                : optionsUnlocked
                  ? 'text-slate-400 hover:text-slate-200'
                  : 'text-slate-500 hover:text-slate-300'
            }`}
          >
            {optionsUnlocked ? <Timer className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" /> : <Lock className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />}
            <span title={getGlossaryBody('options', state.lang)}>
              {t.marketTabOptions}
            </span>
            {optionsUnlocked && state.activeOption && (
              <span className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0" />
            )}
          </button>
        </div>
        )}

        {effectiveMarketTab === 'futures' ? (
          <div className="space-y-1">
            {/* Compact Margin Input + Presets on one row */}
            <div className="flex items-center gap-1" data-tour="market-futures-margin">
              <div className="relative w-[96px] sm:w-[120px] shrink-0">
                <span className="absolute left-2 top-1/2 -translate-y-1/2 text-[11px] font-bold text-slate-400 pointer-events-none">
                  $
                </span>
                <input
                  type="number"
                  min={minFutMargin}
                  max={maxFutMargin}
                  step={10}
                  value={effectiveFutMargin}
                  onChange={(e) => setFutMargin(Math.max(0, Number(e.target.value) || 0))}
                  aria-label={t.marginLabel}
                  className="w-full h-8 rounded-lg bg-[#070a12] border border-slate-700/90 pl-5 pr-1.5 text-xs font-bold text-white focus:outline-none focus:border-indigo-400 font-mono-num"
                />
              </div>
              <div className="grid grid-cols-4 gap-1 flex-1 min-w-0">
                {[50, 100, 250].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    disabled={maxFutMargin < preset}
                    onClick={() => setFutMargin(Math.min(maxFutMargin, preset))}
                    className={`h-8 rounded-lg border text-[11px] font-bold font-mono-num transition disabled:opacity-40 ${
                      effectiveFutMargin === Math.min(maxFutMargin, preset) && maxFutMargin >= preset
                        ? 'bg-indigo-600/25 border-indigo-400/50 text-indigo-100'
                        : 'bg-[#070a12] hover:bg-slate-800 border-slate-800 text-slate-300'
                    }`}
                  >
                    ${preset}
                  </button>
                ))}
                <button
                  type="button"
                  disabled={maxFutMargin < 10}
                  onClick={() => {
                    if (tourSandboxActive) {
                      setFutMargin(maxFutMargin);
                      return;
                    }
                    setConfirm({
                      title: t.confirmAllInTitle,
                      body: t.confirmAllInBody,
                      action: () => setFutMargin(maxFutMargin),
                    });
                  }}
                  className="h-8 rounded-lg bg-indigo-500/20 hover:bg-indigo-500/30 border border-indigo-400/50 text-[11px] font-bold text-indigo-200 font-mono-num whitespace-nowrap disabled:opacity-40"
                >
                  ALL
                </button>
              </div>
            </div>

            {/* Compact Leverage Strip + Inline TP/SL Toggle */}
            <div className="flex items-center gap-1" data-tour="market-futures-lev">
              <div className="grid grid-cols-5 gap-1 flex-1 min-w-0">
                {[2, 5, 10, 25, 50].map((lv) => {
                  const unlocked = allowedLeverages.includes(lv);
                  const capped = lv > m.maxLeverage;
                  const levAvailable = unlocked && !capped;
                  const active = state.leverage === lv;
                  return (
                    <button
                      key={lv}
                      type="button"
                      onClick={() => onSetLeverage(lv)}
                      title={
                        capped
                          ? state.lang === 'en'
                            ? `Capped at x${m.maxLeverage} by stress/fatigue`
                            : `Ограничено до x${m.maxLeverage} из-за стресса/усталости`
                          : undefined
                      }
                      className={`h-8 rounded-lg text-[11px] font-bold border font-mono-num flex items-center justify-center gap-0.5 transition ${
                        active
                          ? levAvailable
                            ? 'bg-indigo-600/35 border-indigo-400 text-indigo-100'
                            : 'bg-rose-950/40 border-rose-500/60 text-rose-200'
                          : levAvailable
                            ? 'bg-[#070a12] border-slate-800 text-slate-400 hover:text-slate-200'
                            : 'bg-slate-950 border-slate-800/70 text-slate-600'
                      }`}
                    >
                      {!levAvailable && <Lock className="w-2.5 h-2.5" />}
                      <span>x{lv}</span>
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                onClick={() => {
                  playSfx?.('toggle');
                  setShowTpSl((v) => !v);
                }}
                className={`h-8 px-2 rounded-lg border text-[10px] font-bold flex items-center gap-0.5 shrink-0 transition whitespace-nowrap font-mono-num ${
                  showTpSl || tpInput || slInput
                    ? 'bg-indigo-600/20 border-indigo-400/45 text-indigo-200'
                    : 'bg-[#070a12] border-slate-800/90 text-slate-400 hover:text-slate-200'
                }`}
              >
                <span>TP/SL</span>
                <span>{showTpSl ? '▾' : '▸'}</span>
              </button>
              <InfoNotePopover
                title={state.lang === 'en' ? '⚡ Futures & Liquidation' : '⚡ Фьючерсы и ликвидация'}
                body={
                  state.lang === 'en'
                    ? 'Leverage multiplies both profits and losses. Liquidation triggers at -95% margin (after fees). Keep TP/SL set and watch your ⚡ energy drain while a position is open.'
                    : 'Плечо умножает и прибыль, и убыток. Ликвидация срабатывает при -95% маржи (с учётом комиссии). Открытая позиция постепенно тратит ⚡ энергию — ставь TP/SL для автозакрытия.'
                }
                tip={
                  state.lang === 'en'
                    ? `Max leverage now: x${m.maxLeverage} (high stress lowers the cap).`
                    : `Доступное плечо сейчас: до x${m.maxLeverage} (стресс снижает лимит).`
                }
                ariaLabel={state.lang === 'en' ? 'Futures info' : 'Подробнее о фьючерсах'}
                tone="amber"
                buttonClassName="w-8 h-8 rounded-lg border border-slate-800/90 bg-[#070a12] text-slate-400 hover:text-white flex items-center justify-center shrink-0 transition"
              />
            </div>

            {(showTpSl || Boolean(tpInput) || Boolean(slInput)) && (
              <div className="grid grid-cols-2 gap-1" data-tour="market-futures-tpsl">
                <div className="flex items-center gap-1.5 rounded-lg bg-[#070a12] border border-slate-700/90 px-2 h-8">
                  <span className="text-[10px] font-bold text-emerald-400 shrink-0">TP%</span>
                  <input
                    type="number"
                    min={5}
                    max={5000}
                    placeholder="+25"
                    value={tpInput}
                    onChange={(e) => setTpInput(e.target.value)}
                    className="w-full bg-transparent text-xs font-bold text-emerald-300 focus:outline-none font-mono-num"
                  />
                </div>
                <div className="flex items-center gap-1.5 rounded-lg bg-[#070a12] border border-slate-700/90 px-2 h-8">
                  <span className="text-[10px] font-bold text-rose-400 shrink-0">SL%</span>
                  <input
                    type="number"
                    min={5}
                    max={95}
                    placeholder="-35"
                    value={slInput}
                    onChange={(e) => setSlInput(e.target.value)}
                    className="w-full bg-transparent text-xs font-bold text-rose-300 focus:outline-none font-mono-num"
                  />
                </div>
              </div>
            )}

            {activePos ? (
              <div
                data-tour="market-futures-cta"
                className="rounded-xl bg-[#070a12] border border-indigo-500/40 px-2.5 py-1.5 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold text-white truncate">
                    {activePos.side === 'long' ? '🟢 LONG' : '🔴 SHORT'} {activePos.coinId} x{activePos.leverage}
                  </div>
                  <div className="text-[10px] text-slate-400 font-mono-num truncate">
                    ${activePos.margin} · @{formatUsdUnit(activePos.entryPrice)}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <div
                    className={`text-right font-mono-num text-xs font-bold leading-tight ${
                      activePosPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    <div>
                      {activePosPnl >= 0 ? '+' : ''}
                      {formatUsd(activePosPnl)}
                    </div>
                    <div className="text-[10px]">
                      ({activePosRoe >= 0 ? '+' : ''}
                      {activePosRoe.toFixed(1)}%)
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onCloseFutures}
                    className="h-8 px-2.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/50 text-amber-200 text-xs font-bold whitespace-nowrap"
                  >
                    {state.lang === 'en' ? 'Close' : 'Закрыть'}
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-1" data-tour="market-futures-cta">
                {(() => {
                  const notional = effectiveFutMargin * state.leverage;
                  const roundTripFee = notional * BALANCE.futures.takerFeeRate * 2;
                  const liqMoveFrac = Math.max(
                    0.005,
                    (0.95 - 2 * state.leverage * BALANCE.futures.takerFeeRate) / Math.max(1, state.leverage)
                  );
                  const longLiqPrice = activeCoin.price * Math.max(0.000001, 1 - liqMoveFrac);
                  const shortLiqPrice = activeCoin.price * (1 + liqMoveFrac);
                  const tpNum = Number(tpInput) > 0 ? Number(tpInput) : null;
                  const slNum = Number(slInput) > 0 ? Number(slInput) : null;
                  const tpUsd = tpNum ? (effectiveFutMargin * tpNum) / 100 : null;
                  const slUsd = slNum ? (effectiveFutMargin * slNum) / 100 : null;
                  return (
                    <div className="rounded-xl bg-[#070a12] border border-slate-800/90 px-2.5 py-2 space-y-1 text-[10px] font-mono-num">
                      <div className="flex items-center justify-between gap-2 text-slate-400">
                        <span className="truncate">
                          {effectiveFutMargin > 0 ? (
                            <>
                              <strong className="text-slate-200">{formatUsd(notional, 0)}</strong>
                              <span className="text-indigo-300"> ({futPct}%)</span>
                              <span className="text-slate-600"> · </span>
                              <span>
                                {state.lang === 'en' ? 'Fee' : 'Комис.'} -
                                {formatUsd(roundTripFee, roundTripFee >= 10 ? 0 : 2)}
                              </span>
                            </>
                          ) : (
                            <span>
                              {state.lang === 'en' ? 'Max' : 'Макс'}: {formatUsd(maxFutMargin)}
                            </span>
                          )}
                        </span>
                        <span className="shrink-0 flex items-center gap-1 whitespace-nowrap">
                          <span className="text-emerald-300 font-bold">⚡-{futFocusCost}</span>
                          <span className="text-sky-300 font-bold">🧠-{m.getFuturesOpenStress(state.leverage)}</span>
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2 text-[10px]">
                        <span className="truncate text-amber-300/95 font-semibold">
                          {state.lang === 'en' ? 'Liq' : 'Ликв.'} L {formatUsdUnit(longLiqPrice)} · S{' '}
                          {formatUsdUnit(shortLiqPrice)}
                        </span>
                        <span className="shrink-0 flex items-center gap-1.5 whitespace-nowrap">
                          {tpUsd !== null || slUsd !== null ? (
                            <>
                              {tpUsd !== null && (
                                <span className="text-emerald-400 font-bold">
                                  TP +{formatUsd(tpUsd, tpUsd >= 10 ? 0 : 2)}
                                </span>
                              )}
                              {slUsd !== null && (
                                <span className="text-rose-400 font-bold">
                                  SL -{formatUsd(slUsd, slUsd >= 10 ? 0 : 2)}
                                </span>
                              )}
                            </>
                          ) : (
                            <span className="text-slate-500">
                              ±{(liqMoveFrac * 100).toFixed(1)}% {state.lang === 'en' ? 'move' : 'ход'}
                            </span>
                          )}
                        </span>
                      </div>
                    </div>
                  );
                })()}
                <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    onOpenFutures(
                      'long',
                      effectiveFutMargin,
                      Number(tpInput) > 0 ? Number(tpInput) : null,
                      Number(slInput) > 0 ? Number(slInput) : null
                    )
                  }
                  className="h-10 rounded-xl bg-emerald-600 hover:bg-emerald-500 border border-emerald-400 text-white shadow-md shadow-emerald-950/40 transition active:scale-95 active:shadow-inner flex items-center justify-center gap-1.5 font-mono-num px-2"
                >
                  <span className="text-xs font-extrabold">{t.openLong}</span>
                  <span className="text-[11px] text-emerald-100 font-bold">
                    {formatUsd(effectiveFutMargin, Number.isInteger(effectiveFutMargin) ? 0 : 2)}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onOpenFutures(
                      'short',
                      effectiveFutMargin,
                      Number(tpInput) > 0 ? Number(tpInput) : null,
                      Number(slInput) > 0 ? Number(slInput) : null
                    )
                  }
                  className="h-10 rounded-xl bg-rose-600 hover:bg-rose-500 border border-rose-400 text-white shadow-md shadow-rose-950/40 transition active:scale-95 active:shadow-inner flex items-center justify-center gap-1.5 font-mono-num px-2"
                >
                  <span className="text-xs font-extrabold">{t.openShort}</span>
                  <span className="text-[11px] text-rose-100 font-bold">
                    {formatUsd(effectiveFutMargin, Number.isInteger(effectiveFutMargin) ? 0 : 2)}
                  </span>
                </button>
                </div>
              </div>
            )}
          </div>
        ) : effectiveMarketTab === 'options' ? (
          (() => {
            const optHardCap = getOptionHardCap(netWorth);
            const optMaxAllowed = getOptionMaxStake(availBalance, netWorth);
            const dur: OptionDurationSec = state.optionDurationSec === 60 ? 60 : 30;
            const p30 = getOptionPayoutMult(30, activeCoin.id, nowMs, m.optionPayoutPenalty);
            const p60 = getOptionPayoutMult(60, activeCoin.id, nowMs, m.optionPayoutPenalty);
            const activePayout = dur === 30 ? p30 : p60;
            const optFocusCost = getActionFocusCost(
              state,
              dur === 30 ? BALANCE.focusCosts.option30s : BALANCE.focusCosts.option60s
            );
            const optStressGain = Math.max(
              1,
              Math.round(
                (dur === 30 ? BALANCE.options.entryStress30s : BALANCE.options.entryStress60s) *
                  sb.stressMult *
                  m.stressGainMult
              )
            );
            const rawStake = Number(state.optionStakeAmount || BALANCE.options.minStake);
            const effectiveOptStake =
              optMaxAllowed >= BALANCE.options.minStake
                ? Math.min(optMaxAllowed, Math.max(BALANCE.options.minStake, rawStake))
                : Math.min(optMaxAllowed, Math.max(0, rawStake));
            const estPayout = Number((effectiveOptStake * activePayout.mult).toFixed(2));
            const estProfit = Number((estPayout - effectiveOptStake).toFixed(2));
            const activeOpt = state.activeOption;
            const optCoin = activeOpt
              ? coins.find((c) => c.id === activeOpt.coinId) || activeCoin
              : activeCoin;
            const optSecLeft = activeOpt
              ? Math.max(0, Math.ceil((activeOpt.expiresAtMs - nowMs) / 1000))
              : 0;
            const optProgressPct = activeOpt
              ? Math.min(
                  100,
                  Math.max(
                    0,
                    Math.round(
                      ((nowMs - activeOpt.openedAtMs) /
                        Math.max(1000, activeOpt.durationSec * 1000)) *
                        100
                    )
                  )
                )
              : 0;
            const optWinning = activeOpt
              ? activeOpt.direction === 'up'
                ? optCoin.price > activeOpt.strikePrice
                : optCoin.price < activeOpt.strikePrice
              : false;
            const optIsTie = activeOpt ? optCoin.price === activeOpt.strikePrice : false;
            const optDeltaPct =
              activeOpt && activeOpt.strikePrice > 0
                ? ((optCoin.price - activeOpt.strikePrice) / activeOpt.strikePrice) * 100
                : 0;

            return (
              <div className="space-y-1">
                {activeOpt ? (
                  <div
                    data-tour="market-options-dur"
                    className={`rounded-xl bg-[#070a12] border p-2 space-y-1.5 ${
                      optIsTie
                        ? 'border-amber-400/50'
                        : optWinning
                          ? 'border-emerald-400/50'
                          : 'border-rose-400/50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <CoinIcon coinId={optCoin.id} className="w-4 h-4" />
                        <span className="text-xs font-extrabold text-white">{optCoin.name}</span>
                        <span
                          className={`px-1.5 py-0.5 rounded-md text-[10px] font-extrabold border ${
                            activeOpt.direction === 'up'
                              ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                              : 'bg-rose-500/20 border-rose-400/50 text-rose-200'
                          }`}
                        >
                          {activeOpt.direction === 'up'
                            ? state.lang === 'en'
                              ? '▲ HIGHER'
                              : '▲ ВЫШЕ'
                            : state.lang === 'en'
                              ? '▼ LOWER'
                              : '▼ НИЖЕ'}
                        </span>
                        <span className="text-[10px] font-mono-num text-slate-400">
                          {activeOpt.durationSec}s · x{activeOpt.payoutMult.toFixed(2)}
                        </span>
                      </div>
                      <span className="text-sm font-extrabold font-mono-num text-amber-300 shrink-0">
                        {optSecLeft}s
                      </span>
                    </div>

                    <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                      <div
                        className={`h-full transition-all duration-300 ${
                          optIsTie ? 'bg-amber-400' : optWinning ? 'bg-emerald-400' : 'bg-rose-400'
                        }`}
                        style={{ width: `${optProgressPct}%` }}
                      />
                    </div>

                    <div className="grid grid-cols-3 gap-1 text-[10px] font-mono-num">
                      <div className="rounded-lg bg-slate-900/70 px-2 py-1">
                        <div className="text-[9px] text-slate-400">
                          {state.lang === 'en' ? 'Strike' : 'Страйк'}
                        </div>
                        <div className="font-bold text-slate-200 truncate">
                          {formatUsdUnit(activeOpt.strikePrice)}
                        </div>
                      </div>
                      <div className="rounded-lg bg-slate-900/70 px-2 py-1">
                        <div className="text-[9px] text-slate-400">
                          {state.lang === 'en' ? 'Now' : 'Сейчас'}
                        </div>
                        <div
                          className={`font-bold truncate ${
                            optIsTie ? 'text-amber-300' : optWinning ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          {formatUsdUnit(optCoin.price)}
                        </div>
                      </div>
                      <div className="rounded-lg bg-slate-900/70 px-2 py-1 text-right">
                        <div className="text-[9px] text-slate-400">
                          {state.lang === 'en' ? 'Status' : 'Прогноз'}
                        </div>
                        <div
                          className={`font-extrabold ${
                            optIsTie ? 'text-amber-300' : optWinning ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          {optIsTie
                            ? state.lang === 'en'
                              ? 'PUSH'
                              : 'НИЧЬЯ'
                            : optWinning
                              ? `+${formatUsd(activeOpt.stake * (activeOpt.payoutMult - 1))}`
                              : `${optDeltaPct >= 0 ? '+' : ''}${optDeltaPct.toFixed(2)}%`}
                        </div>
                      </div>
                    </div>

                    {state.selectedCoin !== activeOpt.coinId && (
                      <button
                        type="button"
                        onClick={() => onSelectCoin(activeOpt.coinId)}
                        className="w-full h-7 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[10px] font-bold text-amber-200 transition"
                      >
                        {state.lang === 'en'
                          ? `View ${activeOpt.coinId} chart →`
                          : `Смотреть график ${activeOpt.coinId} →`}
                      </button>
                    )}
                  </div>
                ) : (
                  <>
                    {/* Duration selector + floating info */}
                    <div className="flex items-center gap-1" data-tour="market-options-dur">
                      <div className="grid grid-cols-2 gap-1 flex-1 min-w-0">
                        <button
                          type="button"
                          onClick={() => onSetOptionDuration(30)}
                          className={`h-8 rounded-lg border text-xs font-bold font-mono-num flex items-center justify-center gap-1.5 transition ${
                            dur === 30
                              ? 'bg-amber-500/25 border-amber-400/55 text-amber-100'
                              : 'bg-[#070a12] border-slate-800 text-slate-300 hover:text-white'
                          }`}
                        >
                          <span>⚡ 30s</span>
                          <span className="text-amber-300">x{p30.mult.toFixed(2)}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onSetOptionDuration(60)}
                          className={`h-8 rounded-lg border text-xs font-bold font-mono-num flex items-center justify-center gap-1.5 transition ${
                            dur === 60
                              ? 'bg-amber-500/25 border-amber-400/55 text-amber-100'
                              : 'bg-[#070a12] border-slate-800 text-slate-300 hover:text-white'
                          }`}
                        >
                          <span>⏱️ 60s</span>
                          <span className="text-amber-300">x{p60.mult.toFixed(2)}</span>
                        </button>
                      </div>
                      <InfoNotePopover
                        title={state.lang === 'en' ? '⏱️ Binary Options' : '⏱️ Бинарные опционы'}
                        body={
                          state.lang === 'en'
                            ? 'Predict whether the price will finish strictly Higher or Lower than your entry strike after 30s or 60s. Exact tie refunds your stake.'
                            : 'Угадай, будет ли цена строго Выше или Ниже страйка (цены входа) через 30 или 60 сек. При ровной цене ставка возвращается.'
                        }
                        tip={
                          state.lang === 'en'
                            ? `Stake cap $${optHardCap} scales with Net Worth. Whale waves widen spread.`
                            : `Лимит ставки $${optHardCap} растёт с капиталом. «Волна китов» снижает выплату.`
                        }
                        ariaLabel={state.lang === 'en' ? 'Options info' : 'Подробнее об опционах'}
                        tone="amber"
                        buttonClassName="w-8 h-8 rounded-lg border border-slate-800/90 bg-[#070a12] text-slate-400 hover:text-white flex items-center justify-center shrink-0 transition"
                      />
                    </div>

                    {activePayout.whaleSpread && (
                      <div className="rounded-lg bg-sky-950/35 border border-sky-500/35 px-2 py-0.5 text-[10px] font-semibold text-sky-200 flex items-center justify-between gap-2">
                        <span className="truncate">
                          🐋{' '}
                          {state.lang === 'en'
                            ? `Whale wave on ${activeCoin.name}: spread widened`
                            : `Волна китов на ${activeCoin.name}: спред выше`}
                        </span>
                        <span className="font-mono-num text-sky-300 shrink-0">
                          x{activePayout.mult.toFixed(2)}
                        </span>
                      </div>
                    )}

                    {/* Stake Input + Presets */}
                    <div className="flex items-center gap-1">
                      <div className="relative w-[92px] sm:w-[112px] shrink-0">
                        <span className="absolute left-2 top-1/2 -translate-y-1/2 text-[11px] font-bold text-slate-400 pointer-events-none">
                          $
                        </span>
                        <input
                          type="number"
                          min={BALANCE.options.minStake}
                          max={optMaxAllowed}
                          step={5}
                          value={effectiveOptStake}
                          onChange={(e) => onSetOptionStake(Math.max(0, Number(e.target.value) || 0))}
                          aria-label={t.stakeAmountLabel}
                          className="w-full h-8 rounded-lg bg-[#070a12] border border-slate-700/90 pl-5 pr-1.5 text-xs font-bold text-white focus:outline-none focus:border-amber-400 font-mono-num"
                        />
                      </div>
                      <div className="grid grid-cols-4 gap-1 flex-1 min-w-0">
                        {[10, 25, 100].map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            disabled={optMaxAllowed < preset}
                            onClick={() => onSetOptionStake(Math.min(optMaxAllowed, preset))}
                            className={`h-8 rounded-lg border text-[11px] font-bold font-mono-num transition disabled:opacity-40 ${
                              effectiveOptStake === preset
                                ? 'bg-amber-500/25 border-amber-400/50 text-amber-100'
                                : 'bg-[#070a12] hover:bg-slate-800 border-slate-800 text-slate-300'
                            }`}
                          >
                            ${preset}
                          </button>
                        ))}
                        <button
                          type="button"
                          disabled={optMaxAllowed < BALANCE.options.minStake}
                          onClick={() => onSetOptionStake(optMaxAllowed)}
                          className="h-8 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/50 text-[11px] font-bold text-amber-200 font-mono-num whitespace-nowrap disabled:opacity-40"
                        >
                          MAX
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 text-[10px] font-mono-num text-slate-400 px-0.5 min-w-0">
                      <span className="truncate min-w-0">
                        {state.lang === 'en' ? 'Win:' : 'Выплата:'}{' '}
                        <strong className="text-emerald-300">{formatUsd(estPayout)}</strong>{' '}
                        <span className="text-emerald-400">(+{formatUsd(estProfit)})</span>
                      </span>
                      <span className="shrink-0 flex items-center gap-1 font-mono-num whitespace-nowrap">
                        <span>{state.lang === 'en' ? 'Cap' : 'Лим.'} ${optHardCap}</span>
                        <span className="text-slate-600">·</span>
                        <span className="text-emerald-300 font-bold">⚡-{optFocusCost}</span>
                        <span className="text-sky-300 font-bold">🧠-{optStressGain}</span>
                      </span>
                    </div>

                    {/* Dual Higher / Lower CTAs */}
                    <div className="grid grid-cols-2 gap-1.5" data-tour="market-options-cta">
                      <button
                        type="button"
                        disabled={optMaxAllowed < BALANCE.options.minStake}
                        onClick={() => onOpenOption(activeCoin.id, 'up', dur, effectiveOptStake)}
                        className="h-10 rounded-xl bg-emerald-600 hover:bg-emerald-500 border border-emerald-400 text-white shadow-md shadow-emerald-950/40 transition flex items-center justify-center gap-1.5 font-mono-num px-2 active:scale-95 active:shadow-inner disabled:opacity-45"
                      >
                        <ArrowUp className="w-4 h-4 text-emerald-200 shrink-0" />
                        <span className="text-xs font-extrabold">
                          {state.lang === 'en' ? 'HIGHER' : 'ВЫШЕ'}
                        </span>
                        <span className="text-[11px] text-emerald-100 font-bold">{formatUsd(effectiveOptStake, 0)}</span>
                      </button>
                      <button
                        type="button"
                        disabled={optMaxAllowed < BALANCE.options.minStake}
                        onClick={() => onOpenOption(activeCoin.id, 'down', dur, effectiveOptStake)}
                        className="h-10 rounded-xl bg-rose-600 hover:bg-rose-500 border border-rose-400 text-white shadow-md shadow-rose-950/40 transition flex items-center justify-center gap-1.5 font-mono-num px-2 active:scale-95 active:shadow-inner disabled:opacity-45"
                      >
                        <ArrowDown className="w-4 h-4 text-rose-200 shrink-0" />
                        <span className="text-xs font-extrabold">
                          {state.lang === 'en' ? 'LOWER' : 'НИЖЕ'}
                        </span>
                        <span className="text-[11px] text-rose-100 font-bold">{formatUsd(effectiveOptStake, 0)}</span>
                      </button>
                    </div>
                  </>
                )}

                {state.optionHistory.length > 0 && (
                  <div className="pt-1.5 border-t border-slate-800/80 space-y-1">
                    <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                      {state.lang === 'en' ? 'Recent options' : 'Последние опционы'}
                    </div>
                    <div className="space-y-1 max-h-28 overflow-y-auto custom-scroll">
                      {state.optionHistory.slice(0, 5).map((h) => (
                        <div
                          key={h.id}
                          className="rounded-lg bg-[#070a12] border border-slate-800/80 px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px] font-mono-num"
                        >
                          <div className="min-w-0 truncate">
                            <span className={h.direction === 'up' ? 'text-emerald-400 font-bold' : 'text-rose-400 font-bold'}>
                              {h.direction === 'up' ? '▲' : '▼'}
                            </span>{' '}
                            <span className="text-white font-bold">{h.coinId}</span>{' '}
                            <span className="text-slate-400">{h.durationSec}s · ${h.stake}</span>
                          </div>
                          <span
                            className={`font-bold shrink-0 ${
                              h.outcome === 'win'
                                ? 'text-emerald-400'
                                : h.outcome === 'tie'
                                  ? 'text-amber-300'
                                  : 'text-rose-400'
                            }`}
                          >
                            {h.outcome === 'win'
                              ? `+${formatUsd(h.pnlUsd)}`
                              : h.outcome === 'tie'
                                ? state.lang === 'en'
                                  ? 'PUSH'
                                  : 'ВОЗВРАТ'
                                : `-${formatUsd(h.stake)}`}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })()
        ) : (
          <div className="space-y-1" data-tour="market-spot-panel">
            {/* Ultra-Compact Controls Row: Buy/Sell + Market/Limit */}
            <div className="flex items-center gap-1">
              <div
                className={`grid grid-cols-2 gap-0.5 p-0.5 rounded-xl bg-[#070a12] border border-slate-800/80 ${
                  limitOrdersUnlocked ? 'flex-[1_1_46%] min-w-0' : 'w-full'
                }`}
                data-tour="market-side"
              >
                <button
                  type="button"
                  onClick={() => {
                    playSfx?.('toggle');
                    setSpotSide('buy');
                  }}
                  className={`h-7 px-2 rounded-lg text-[11px] font-bold transition whitespace-nowrap active:scale-[0.98] ${
                    spotSide === 'buy'
                      ? 'bg-emerald-600/30 border border-emerald-400/50 text-emerald-100'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {state.lang === 'en' ? 'Buy' : 'Купить'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    playSfx?.('toggle');
                    setSpotSide('sell');
                  }}
                  className={`h-7 px-2 rounded-lg text-[11px] font-bold transition whitespace-nowrap active:scale-[0.98] ${
                    spotSide === 'sell'
                      ? 'bg-rose-600/30 border border-rose-400/50 text-rose-100'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {state.lang === 'en' ? 'Sell' : 'Продать'}
                </button>
              </div>

              {limitOrdersUnlocked && (
                <div className="flex items-center gap-0.5 p-0.5 rounded-xl bg-[#070a12] border border-slate-800/80 flex-[1_1_54%] min-w-0">
                  <button
                    type="button"
                    onClick={() => {
                      playSfx?.('toggle');
                      setSpotOrderMode('market');
                      onSpotOrderModeChange?.('market');
                    }}
                    className={`flex-1 h-7 px-1.5 rounded-lg text-[11px] font-bold transition whitespace-nowrap ${
                      effectiveSpotMode === 'market'
                        ? 'bg-slate-800 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {t.spotModeMarket}
                  </button>
                  <button
                    type="button"
                    data-tour="market-mode"
                    onClick={() => {
                      playSfx?.('toggle');
                      setSpotOrderMode('limit');
                      onSpotOrderModeChange?.('limit');
                    }}
                    className={`flex-1 h-7 px-1.5 rounded-lg text-[11px] font-bold font-mono-num transition whitespace-nowrap ${
                      effectiveSpotMode === 'limit'
                        ? 'bg-sky-600/30 border border-sky-400/40 text-sky-100'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {state.lang === 'en' ? 'Limit' : 'Лимит'} {state.spotLimitOrders.length}/{maxLimitOrders}
                  </button>
                </div>
              )}

              <InfoNotePopover
                title={
                  effectiveSpotMode === 'limit'
                    ? state.lang === 'en'
                      ? '📋 Limit Orders'
                      : '📋 Лимитные ордера'
                    : state.lang === 'en'
                      ? '💱 Spot & Orderbook Depth'
                      : '💱 Спот и глубина стакана'
                }
                body={
                  effectiveSpotMode === 'limit'
                    ? state.lang === 'en'
                      ? 'Auto-executes at your target price with zero slippage. Upgrade housing to hold more simultaneous limit orders.'
                      : 'Срабатывает автоматически, когда курс доходит до вашей цели — без проскальзывания. Новое жильё увеличивает лимит ордеров.'
                    : state.lang === 'en'
                      ? `Direct coin buy/sell with no liquidation. Current liquid depth is ${formatUsd(spotLiquidDepthUsd, 0)} — bigger orders add slippage.`
                      : `Покупка и продажа монет без риска ликвидации. Глубина стакана сейчас ${formatUsd(spotLiquidDepthUsd, 0)} — ордера крупнее дают проскальзывание.`
                }
                tip={
                  state.lang === 'en'
                    ? `Current spot fee: ${(spotFeeRate * 100).toFixed(2)}% (lowered by upgrades, P2P trust, and clan buffs).`
                    : `Комиссия спота сейчас: ${(spotFeeRate * 100).toFixed(2)}% (снижается апгрейдами, доверием P2P и бафами клана).`
                }
                ariaLabel={state.lang === 'en' ? 'Spot trading details' : 'Подробнее о споте и лимитах'}
                tone="emerald"
                buttonClassName="w-8 h-8 rounded-xl border border-slate-800/80 bg-[#070a12] text-slate-400 hover:text-white flex items-center justify-center shrink-0 transition"
              />
            </div>

            {/* Compact Quantity Input with Coin Ticker & Inline Estimated USD */}
            <div className="flex items-center gap-1.5 h-8 rounded-xl bg-[#070a12] border border-slate-700/90 px-2.5 focus-within:border-emerald-400">
              <input
                type="number"
                min={0}
                step="any"
                value={clampedSpotQty}
                onChange={(e) => setSpotQty(Math.max(0, Number(e.target.value) || 0))}
                aria-label={t.spotBuyTab}
                className="flex-1 min-w-0 bg-transparent text-xs font-bold text-white focus:outline-none font-mono-num"
              />
              <span className="text-[11px] font-bold text-sky-300 shrink-0">{activeCoin.name}</span>
              <span className="text-slate-700 shrink-0">·</span>
              <span className="text-[11px] font-mono-num text-slate-400 shrink-0">
                ≈ {formatUsd(spotEstUsd)}
              </span>
            </div>

            {effectiveSpotMode === 'limit' && (
              <div
                data-tour="market-limit-price"
                className="flex items-center gap-1 rounded-xl bg-[#070a12] border border-sky-500/30 px-2 py-1"
              >
                <span className="text-[10px] font-bold text-sky-300 shrink-0">
                  {state.lang === 'en' ? 'Target' : 'Цена'}
                </span>
                <input
                  type="number"
                  min={0.000001}
                  step="any"
                  value={limitPriceInput}
                  onChange={(e) => setLimitPriceInput(e.target.value)}
                  className="flex-1 min-w-0 h-7 bg-transparent px-1 text-xs font-bold text-sky-100 focus:outline-none font-mono-num"
                />
                {[-0.05, -0.02, 0.02, 0.05].map((pct) => (
                  <button
                    key={pct}
                    type="button"
                    onClick={() => {
                      const val = Number(
                        (activeCoin.price * (1 + pct)).toFixed(activeCoin.price < 0.01 ? 6 : 4)
                      );
                      setLimitPriceInput(String(val));
                    }}
                    className="h-7 px-1.5 rounded-md bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10px] font-bold text-slate-300 font-mono-num shrink-0"
                  >
                    {pct > 0 ? `+${pct * 100}%` : `${pct * 100}%`}
                  </button>
                ))}
              </div>
            )}

            {/* Quick 25/50/75/ALL-IN Presets with Active Selection Feedback */}
            <div className="grid grid-cols-4 gap-1" data-tour="market-pct">
              {[0.25, 0.5, 0.75, 1].map((frac) => {
                const targetQty = Number((maxSpotQty * frac).toFixed(6));
                const isSelected =
                  maxSpotQty > 0 &&
                  clampedSpotQty > 0 &&
                  Math.abs(clampedSpotQty - targetQty) <= Math.max(0.00001, maxSpotQty * 0.015);
                return (
                  <button
                    key={frac}
                    type="button"
                    onClick={() => {
                      playSfx?.('toggle');
                      if (frac === 1 && spotSide === 'buy' && !tourSandboxActive) {
                        setConfirm({
                          title: t.confirmAllInTitle,
                          body:
                            state.lang === 'en'
                              ? 'Fill 100% of your cash into the order box? You will still confirm with the Buy button below.'
                              : 'Подставить 100% свободного кэша в поле ордера? После этого нажми кнопку «Купить» ниже.',
                          action: () => setSpotQty(targetQty),
                        });
                      } else {
                        setSpotQty(targetQty);
                      }
                    }}
                    className={`h-8 rounded-lg border text-[11px] font-bold font-mono-num transition active:scale-95 ${
                      isSelected
                        ? spotSide === 'buy'
                          ? 'bg-emerald-500/30 border-emerald-300 text-emerald-100 shadow-sm shadow-emerald-500/20'
                          : 'bg-rose-500/30 border-rose-300 text-rose-100 shadow-sm shadow-rose-500/20'
                        : frac === 1
                          ? 'bg-emerald-500/15 border-emerald-400/45 text-emerald-300'
                          : 'bg-[#070a12] hover:bg-slate-800 border-slate-700/80 text-slate-200'
                    }`}
                  >
                    {frac === 1 ? 'ALL-IN' : `${frac * 100}%`}
                  </button>
                );
              })}
            </div>

            {/* Crisp Single-Line Meta + Full-Width Primary CTA */}
            {(() => {
              const execPrice =
                effectiveSpotMode === 'limit' && parsedLimitPrice > 0
                  ? parsedLimitPrice
                  : spotSide === 'buy'
                    ? activeCoin.price * (1 + totalMarketSlip)
                    : activeCoin.price * Math.max(0.01, 1 - totalMarketSlip);
              const grossUsd = clampedSpotQty * execPrice;
              const feeUsd = grossUsd * spotFeeRate;
              const totalOrNet = spotSide === 'buy' ? grossUsd + feeUsd : Math.max(0, grossUsd - feeUsd);
              const breakevenPrice = (execPrice * (1 + spotFeeRate)) / Math.max(0.0001, 1 - spotFeeRate);
              const avgEntry = state.avgEntryPrices[activeCoin.id] || 0;
              const estPnl = spotSide === 'sell' && avgEntry > 0 ? totalOrNet - clampedSpotQty * avgEntry : null;

              return (
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2 px-0.5 text-[10px] font-mono-num text-slate-400">
                    {clampedSpotQty > 0 ? (
                      <>
                        <span className="truncate">
                          {spotSide === 'buy'
                            ? state.lang === 'en'
                              ? 'Total'
                              : 'Итого'
                            : state.lang === 'en'
                              ? 'Receive'
                              : 'На счёт'}
                          : <strong className="text-white">{formatUsd(totalOrNet)}</strong>
                          <span className="text-slate-500">
                            {' '}({state.lang === 'en' ? 'fee' : 'ком.'} {formatUsd(feeUsd)})
                          </span>
                        </span>
                        {spotSide === 'buy' ? (
                          <span className="text-sky-300 font-bold shrink-0">
                            {state.lang === 'en' ? 'B/E' : 'В плюс'} {formatUsdUnit(breakevenPrice)}
                            {spotFocusCost > 0 ? ` · ⚡-${spotFocusCost}` : ''}
                          </span>
                        ) : estPnl !== null ? (
                          <span
                            className={`font-bold shrink-0 ${
                              estPnl >= 0 ? 'text-emerald-300' : 'text-rose-300'
                            }`}
                          >
                            PnL {estPnl >= 0 ? '+' : ''}
                            {formatUsd(estPnl)}
                          </span>
                        ) : null}
                      </>
                    ) : (
                      <>
                        <span className="truncate">
                          {state.lang === 'en' ? 'Max' : 'Макс'}:{' '}
                          <strong className="text-slate-200">
                            {formatCoinQty(maxSpotQty, activeCoin.id)} {activeCoin.name}
                          </strong>
                        </span>
                        <span className="shrink-0">
                          {(spotFeeRate * 100).toFixed(2)}%
                          {effectiveSpotMode === 'market' && totalMarketSlip > 0
                            ? ` +${(totalMarketSlip * 100).toFixed(2)}%`
                            : ''}
                          {spotFocusCost > 0 ? ` · ⚡-${spotFocusCost}` : ''}
                        </span>
                      </>
                    )}
                  </div>

                  <button
                    type="button"
                    data-tour="market-confirm"
                    disabled={spotCooldownLeftSec > 0}
                    onClick={() => {
                      const submitQty =
                        tourSandboxActive && clampedSpotQty <= 0 && maxSpotQty > 0
                          ? Number((maxSpotQty * 0.25).toFixed(6))
                          : clampedSpotQty;
                      if (effectiveSpotMode === 'limit') {
                        onCreateLimitOrder(spotSide, submitQty, parsedLimitPrice);
                      } else {
                        onSpotTrade(spotSide, submitQty);
                      }
                      setSpotQty(0);
                    }}
                    className={`w-full h-10 px-4 rounded-xl border text-xs font-extrabold transition active:scale-[0.98] whitespace-nowrap shadow-md active:shadow-inner flex items-center justify-center gap-1.5 font-mono-num ${
                      spotCooldownLeftSec > 0
                        ? 'bg-slate-800 border-slate-700 text-slate-300 cursor-not-allowed opacity-80'
                        : effectiveSpotMode === 'limit'
                          ? 'bg-sky-600 hover:bg-sky-500 border-sky-400 text-white shadow-sky-950/40'
                          : spotSide === 'buy'
                            ? 'bg-emerald-600 hover:bg-emerald-500 border-emerald-400 text-white shadow-emerald-950/40'
                            : 'bg-rose-600 hover:bg-rose-500 border-rose-400 text-white shadow-rose-950/40'
                    }`}
                  >
                    <span>
                      {effectiveSpotMode === 'limit'
                        ? t.placeLimitBtn
                        : spotCooldownLeftSec > 0
                          ? `⏳ ${spotSide === 'buy' ? t.spotConfirmBuy : t.spotConfirmSell} (${spotCooldownLeftSec}${state.lang === 'en' ? 's' : 'с'})`
                          : spotSide === 'buy'
                            ? `${t.spotConfirmBuy} ${activeCoin.name}`
                            : `${t.spotConfirmSell} ${activeCoin.name}`}
                    </span>
                    {clampedSpotQty > 0 && spotCooldownLeftSec <= 0 && (
                      <span className="opacity-90 font-bold">· {formatUsd(totalOrNet)}</span>
                    )}
                  </button>
                </div>
              );
            })()}

            {state.spotLimitOrders.length > 0 && (
              <div className="pt-1 border-t border-slate-800/80 space-y-1">
                <div className="flex items-center justify-between text-[11px] font-bold text-sky-200">
                  <span>{t.activeLimitsTitle}</span>
                  <span className="font-mono-num">
                    {state.spotLimitOrders.length}/{maxLimitOrders}
                  </span>
                </div>
                {state.spotLimitOrders.map((ord) => (
                  <div
                    key={ord.id}
                    className="rounded-lg bg-[#070a12] border border-slate-800 px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px] font-mono-num"
                  >
                    <div className="min-w-0 truncate">
                      <span className={ord.side === 'buy' ? 'text-emerald-400 font-bold' : 'text-rose-400 font-bold'}>
                        {ord.side === 'buy' ? t.p2pBuy : t.p2pSell}
                      </span>{' '}
                      <span className="text-white font-bold">
                        {formatCoinQty(ord.qty, ord.coinId)} {ord.coinId}
                      </span>{' '}
                      <span className="text-slate-400">@ {formatUsdUnit(ord.targetPrice)}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => onCancelLimitOrder(ord.id)}
                      aria-label={t.p2pCancel}
                      className="h-6 px-2 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center gap-1 shrink-0 text-[10px]"
                    >
                      <X className="w-3 h-3" />
                      <span>{t.p2pCancel}</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Next Unlock Hint (moved below the exchange card so it never steals hot chart/order height) */}
      {!isRookieMarket && nextMarketUnlock && (
        <button
          type="button"
          onClick={() => onLockedFeature(nextMarketUnlock.id)}
          className="w-full rounded-xl bg-[#0c101b] hover:bg-slate-900/90 border border-slate-800/90 px-3 py-1.5 flex items-center justify-between gap-2 text-left text-[11px] transition"
        >
          <span className="flex items-center gap-1.5 text-slate-300 truncate">
            <Lock className="w-3 h-3 text-amber-300 shrink-0" />
            <span className="truncate">
              {state.lang === 'en' ? 'Next:' : 'Скоро:'}{' '}
              <strong className="text-white">
                {nextMarketUnlock.icon}{' '}
                {state.lang === 'en' ? nextMarketUnlock.enName : nextMarketUnlock.ruName}
              </strong>
            </span>
          </span>
          <span className="text-amber-300 font-semibold shrink-0">
            {state.lang === 'en' ? 'How?' : 'Как?'}
          </span>
        </button>
      )}

      {/* Mentor Guide Entry Button — positioned right below the Exchange terminal and above Trade History */}
      <button
        type="button"
        data-tour="market-guide-btn"
        onClick={() => {
          playSfx?.('toggle');
          setMarketGuideOpen(true);
        }}
        className="w-full rounded-2xl bg-gradient-to-r from-[#0d1526] via-[#0f1a2d] to-[#0c1422] hover:from-[#111c33] hover:to-[#101c2e] border border-sky-500/35 hover:border-sky-400/55 px-3.5 py-2.5 flex items-center justify-between gap-2.5 text-left transition active:scale-[0.99] shadow-sm"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-8 h-8 rounded-xl bg-sky-500/15 border border-sky-400/40 text-sky-300 flex items-center justify-center shrink-0">
            <BookOpen className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <div className="text-xs sm:text-sm font-extrabold text-white leading-tight truncate">
              {state.lang === 'en' ? 'How to analyze the market' : 'Как анализировать рынок'}
            </div>
            <div className="text-[10px] sm:text-[11px] text-slate-400 leading-snug truncate">
              {state.lang === 'en'
                ? 'Simple mentor guide for reading charts & signals'
                : 'Простой гайд от наставника: график, тренд и вход'}
            </div>
          </div>
        </div>
        <span className="inline-flex items-center gap-0.5 text-[11px] font-bold text-sky-300 shrink-0">
          <span>{state.lang === 'en' ? 'Guide' : 'Гайд'}</span>
          <ChevronRight className="w-3.5 h-3.5" />
        </span>
      </button>

      {/* Trade History with Realized PnL, Winrate Summary & Coin/Kind Filters */}
      {(!isRookieMarket || state.tradeHistory.length > 0) && (() => {
        const historyCoins = Array.from(new Set(state.tradeHistory.map((e) => e.coinId)));
        const filteredHistory = state.tradeHistory.filter((entry) => {
          if (historyCoinFilter !== 'ALL' && entry.coinId !== historyCoinFilter) return false;
          if (historyKindFilter !== 'all' && entry.kind !== historyKindFilter) return false;
          return true;
        });
        const histStats = computeTraderStats(filteredHistory);
        const allJournalStats = computeTraderStats(state.tradeHistory);

        return (
          <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3.5 space-y-2.5">
            <button
              type="button"
              onClick={() => setShowTradeHistory((v) => !v)}
              className="w-full flex items-center justify-between gap-2 text-left"
            >
              <div className="flex items-center gap-2 text-sm font-bold text-white min-w-0">
                <History className="w-4 h-4 text-sky-300 shrink-0" />
                <span className="truncate">{t.tradeHistoryTitle}</span>
                <span className="text-xs text-slate-400 font-mono-num">({state.tradeHistory.length})</span>
                {histStats.closedCount > 0 && !showTradeHistory && (
                  <span
                    className={`text-[11px] font-mono-num font-bold shrink-0 ${
                      histStats.totalPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    · WR {histStats.winRatePct}%
                  </span>
                )}
              </div>
              <span className="text-xs text-slate-400 shrink-0">{showTradeHistory ? '▾' : '▸'}</span>
            </button>

            {showTradeHistory && (
              <div className="space-y-2.5">
                {state.tradeHistory.length > 0 && (
                  <>
                    {/* Compact Trader Summary Strip */}
                    {histStats.closedCount > 0 && (
                      <div className="space-y-1.5">
                        <div className="grid grid-cols-4 divide-x divide-slate-800/80 rounded-xl bg-[#070a12] border border-slate-800/80 py-2 text-center font-mono-num">
                          <div className="px-1">
                            <div className="text-[10px] text-slate-400">{state.lang === 'en' ? 'Winrate' : 'Винрейт'}</div>
                            <div className="text-xs font-extrabold text-emerald-300">{histStats.winRatePct}%</div>
                          </div>
                          <div className="px-1">
                            <div className="text-[10px] text-slate-400">{state.lang === 'en' ? 'Net PnL' : 'Итог'}</div>
                            <div
                              className={`text-xs font-extrabold ${
                                histStats.totalPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
                              }`}
                            >
                              {histStats.totalPnl >= 0 ? '+' : ''}
                              {formatUsd(histStats.totalPnl, 0)}
                            </div>
                          </div>
                          <div className="px-1">
                            <div className="text-[10px] text-slate-400">{state.lang === 'en' ? 'Best' : 'Лучшая'}</div>
                            <div className="text-xs font-extrabold text-emerald-400">
                              {histStats.bestTrade && (histStats.bestTrade.pnlUsd ?? 0) >= 0 ? '+' : ''}
                              {formatUsd(histStats.bestTrade?.pnlUsd ?? 0, 0)}
                            </div>
                          </div>
                          <div className="px-1">
                            <div className="text-[10px] text-slate-400">{state.lang === 'en' ? 'Avg' : 'Средн.'}</div>
                            <div
                              className={`text-xs font-extrabold ${
                                histStats.avgPnl >= 0 ? 'text-sky-300' : 'text-rose-400'
                              }`}
                            >
                              {histStats.avgPnl >= 0 ? '+' : ''}
                              {formatUsd(histStats.avgPnl, 0)}
                            </div>
                          </div>
                        </div>

                        {(allJournalStats.spotStats.closedCount > 0 || allJournalStats.futuresStats.closedCount > 0) && (
                          <div className="rounded-xl bg-[#070a12] border border-slate-800/80 px-2.5 py-2 space-y-1.5 text-[11px] font-mono-num">
                            <div className="grid grid-cols-2 divide-x divide-slate-800/80 gap-2">
                              <div className="pr-2 flex items-center justify-between gap-1 min-w-0">
                                <span className="text-slate-400 truncate">
                                  {state.lang === 'en' ? 'Spot' : 'Спот'} ({allJournalStats.spotStats.closedCount})
                                </span>
                                <span
                                  className={`font-bold shrink-0 ${
                                    allJournalStats.spotStats.totalPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
                                  }`}
                                >
                                  {allJournalStats.spotStats.closedCount > 0
                                    ? `${allJournalStats.spotStats.winRatePct}% · ${
                                        allJournalStats.spotStats.totalPnl >= 0 ? '+' : ''
                                      }${formatUsd(allJournalStats.spotStats.totalPnl, 0)}`
                                    : '—'}
                                </span>
                              </div>
                              <div className="pl-2 flex items-center justify-between gap-1 min-w-0">
                                <span className="text-slate-400 truncate">
                                  {state.lang === 'en' ? 'Futures' : 'Фьючи'} ({allJournalStats.futuresStats.closedCount})
                                </span>
                                <span
                                  className={`font-bold shrink-0 ${
                                    allJournalStats.futuresStats.totalPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
                                  }`}
                                >
                                  {allJournalStats.futuresStats.closedCount > 0
                                    ? `${allJournalStats.futuresStats.winRatePct}% · ${
                                        allJournalStats.futuresStats.totalPnl >= 0 ? '+' : ''
                                      }${formatUsd(allJournalStats.futuresStats.totalPnl, 0)}`
                                    : '—'}
                                </span>
                              </div>
                            </div>

                            {(allJournalStats.bestCoin || allJournalStats.worstCoin || allJournalStats.profitFactor > 0) && (
                              <div className="pt-1 border-t border-slate-800/70 flex flex-wrap items-center justify-between gap-x-2.5 gap-y-0.5 text-[10px]">
                                <div className="flex items-center gap-2 min-w-0 truncate">
                                  {allJournalStats.bestCoin && (
                                    <span className="text-emerald-400 font-semibold truncate">
                                      {state.lang === 'en' ? 'Top' : 'Топ'}: {allJournalStats.bestCoin.coinId}{' '}
                                      {allJournalStats.bestCoin.totalPnl >= 0 ? '+' : ''}
                                      {formatUsd(allJournalStats.bestCoin.totalPnl, 0)}
                                    </span>
                                  )}
                                  {allJournalStats.worstCoin && (
                                    <span className="text-rose-400 font-semibold truncate">
                                      {state.lang === 'en' ? 'Worst' : 'Минус'}: {allJournalStats.worstCoin.coinId}{' '}
                                      {allJournalStats.worstCoin.totalPnl >= 0 ? '+' : ''}
                                      {formatUsd(allJournalStats.worstCoin.totalPnl, 0)}
                                    </span>
                                  )}
                                </div>
                                {allJournalStats.profitFactor > 0 && (
                                  <span className="text-slate-400 shrink-0">
                                    PF{' '}
                                    <strong className="text-slate-200">
                                      {allJournalStats.profitFactor >= 99 ? '∞' : allJournalStats.profitFactor.toFixed(2)}
                                    </strong>
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Filter Controls: Kind + Coin */}
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
                        {(
                          [
                            { id: 'all', label: state.lang === 'en' ? 'All' : 'Все' },
                            { id: 'spot', label: state.lang === 'en' ? 'Spot' : 'Спот' },
                            { id: 'futures', label: state.lang === 'en' ? 'Futures' : 'Фьючерсы' },
                            { id: 'limit', label: state.lang === 'en' ? 'Limit' : 'Лимитки' },
                          ] as const
                        ).map((k) => (
                          <button
                            key={k.id}
                            type="button"
                            onClick={() => setHistoryKindFilter(k.id)}
                            className={`min-h-[28px] px-2.5 rounded-lg text-[11px] font-bold shrink-0 transition whitespace-nowrap border ${
                              historyKindFilter === k.id
                                ? 'bg-sky-500/20 border-sky-400/50 text-sky-200'
                                : 'bg-[#070a12] border-slate-800 text-slate-400 hover:text-slate-200'
                            }`}
                          >
                            {k.label}
                          </button>
                        ))}
                      </div>

                      {historyCoins.length > 1 && (
                        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
                          <button
                            type="button"
                            onClick={() => setHistoryCoinFilter('ALL')}
                            className={`min-h-[26px] px-2 rounded-md text-[10px] font-mono-num font-bold shrink-0 transition border ${
                              historyCoinFilter === 'ALL'
                                ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                                : 'bg-[#070a12] border-slate-800 text-slate-400 hover:text-slate-200'
                            }`}
                          >
                            {state.lang === 'en' ? 'All coins' : 'Все монеты'}
                          </button>
                          {historyCoins.map((cid) => (
                            <button
                              key={cid}
                              type="button"
                              onClick={() => setHistoryCoinFilter(cid)}
                              className={`min-h-[26px] px-2 rounded-md text-[10px] font-mono-num font-bold shrink-0 transition border ${
                                historyCoinFilter === cid
                                  ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                                  : 'bg-[#070a12] border-slate-800 text-slate-400 hover:text-slate-200'
                              }`}
                            >
                              {cid}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </>
                )}

                <div className="space-y-1.5 max-h-56 overflow-y-auto custom-scroll">
                  {filteredHistory.length === 0 ? (
                    <div className="rounded-xl bg-[#070a12] border border-dashed border-slate-700/70 px-3 py-3 text-xs text-slate-400 text-center">
                      {state.tradeHistory.length === 0
                        ? t.emptyHistory
                        : state.lang === 'en'
                          ? 'No trades match this filter'
                          : 'Нет сделок по этому фильтру'}
                    </div>
                  ) : (
                    filteredHistory.slice(0, 20).map((entry) => {
                      const hasPnl = typeof entry.pnlUsd === 'number';
                      const isProfit = (entry.pnlUsd ?? 0) >= 0;
                      return (
                        <div
                          key={entry.id}
                          className="rounded-xl bg-[#070a12] border border-slate-800/80 px-3 py-2 flex items-center justify-between gap-2 text-xs font-mono-num"
                        >
                          <div className="min-w-0">
                            <div className="text-white font-bold truncate">
                              {entry.kind === 'futures'
                                ? `${entry.side.toUpperCase()} ${entry.coinId} x${entry.leverage ?? 1}`
                                : `${entry.kind === 'limit' ? 'LIMIT ' : ''}${entry.side.toUpperCase()} ${formatCoinQty(entry.qty, entry.coinId)} ${entry.coinId}`}
                            </div>
                            <div className="text-[11px] text-slate-400">
                              D{entry.day} · {entry.time} · @{formatUsdUnit(entry.price)}
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            {hasPnl ? (
                              <span className={`font-bold ${isProfit ? 'text-emerald-400' : 'text-rose-400'}`}>
                                {isProfit ? '+' : ''}
                                {formatUsd(entry.pnlUsd ?? 0)}
                              </span>
                            ) : (
                              <span className="text-slate-400">{formatUsd(entry.qty * entry.price)}</span>
                            )}
                            {hasPnl && (
                              <button
                                type="button"
                                onClick={() => onShareTrade(entry)}
                                title={t.shareBtn}
                                className={`w-7 h-7 rounded-lg border flex items-center justify-center transition ${
                                  isProfit
                                    ? 'bg-indigo-600/20 hover:bg-indigo-600/35 border-indigo-400/40 text-indigo-200'
                                    : 'bg-rose-500/15 hover:bg-rose-500/25 border-rose-400/35 text-rose-200'
                                }`}
                              >
                                <Share2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>
        );
      })()}

      <ConfirmDialog
        open={Boolean(confirm)}
        title={confirm?.title ?? ''}
        body={confirm?.body}
        confirmLabel={t.confirmYes}
        cancelLabel={t.cancelBtn}
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          confirm?.action();
          setConfirm(null);
        }}
      />

      {/* Overlay Coin Picker Modal (20 Coins) */}
      {coinPickerOpen && (
        <div
          onClick={(e) => e.target === e.currentTarget && setCoinPickerOpen(false)}
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <SwipeSheet
            onClose={() => setCoinPickerOpen(false)}
            className="w-full sm:max-w-md max-h-[82vh] rounded-t-3xl sm:rounded-2xl bg-[#0c101b] border border-slate-700/90 flex flex-col overflow-hidden shadow-2xl"
          >
            <div className="px-4 py-3 bg-[#070a12] border-b border-slate-800 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="font-bold text-sm text-white">{t.selectCoinTitle}</span>
                <span className="text-xs font-mono-num text-slate-400">({coins.length})</span>
              </div>
              <button
                type="button"
                onClick={() => setCoinPickerOpen(false)}
                className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 border-b border-slate-800/80 space-y-2 bg-[#0c101b]">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={coinSearch}
                  onChange={(e) => setCoinSearch(e.target.value)}
                  placeholder={t.coinSearchPh}
                  className="w-full h-9 rounded-xl bg-[#070a12] border border-slate-700 pl-8 pr-3 text-xs text-white focus:outline-none focus:border-emerald-400"
                />
              </div>
              <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-[#070a12] border border-slate-800/80">
                <button
                  type="button"
                  onClick={() => setCoinFilter('all')}
                  className={`h-8 rounded-lg text-[11px] font-bold transition whitespace-nowrap ${
                    coinFilter === 'all'
                      ? 'bg-emerald-500/20 border border-emerald-400/45 text-emerald-200'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {state.lang === 'en' ? 'All' : 'Все'}
                </button>
                <button
                  type="button"
                  onClick={() => setCoinFilter('held')}
                  className={`h-8 rounded-lg text-[11px] font-bold transition whitespace-nowrap ${
                    coinFilter === 'held'
                      ? 'bg-sky-500/20 border border-sky-400/45 text-sky-200'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {state.lang === 'en' ? 'Held' : 'Портф.'} (
                  {coins.filter((c) => Number(state.holdings[c.id] || 0) > 0).length})
                </button>
                <button
                  type="button"
                  onClick={() => setCoinFilter('gainers')}
                  className={`h-8 rounded-lg text-[11px] font-bold transition whitespace-nowrap ${
                    coinFilter === 'gainers'
                      ? 'bg-emerald-500/20 border border-emerald-400/45 text-emerald-200'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {state.lang === 'en' ? 'Up ▲' : 'Рост ▲'}
                </button>
                <button
                  type="button"
                  onClick={() => setCoinFilter('losers')}
                  className={`h-8 rounded-lg text-[11px] font-bold transition whitespace-nowrap ${
                    coinFilter === 'losers'
                      ? 'bg-rose-500/20 border border-rose-400/45 text-rose-200'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {state.lang === 'en' ? 'Down ▼' : 'Пад. ▼'}
                </button>
              </div>
            </div>

            <div className="p-2.5 space-y-1.5 overflow-y-auto custom-scroll">
              {(() => {
                const enriched = coins.map((c) => {
                  const st =
                    marketStats?.[c.id] ??
                    buildClientCoinStats(c.id, c.vol, c.price, nowMs);
                  const change1hPct = st.change1hPct;
                  const change24hPct = st.change24hPct;
                  const rangePct = computeRangePositionPct(
                    c.price,
                    Math.min(st.low24h, c.price),
                    Math.max(st.high24h, c.price)
                  );
                  return { coin: c, change1hPct, change24hPct, rangePct, hasServerStats: true };
                });

                const filtered = enriched
                  .filter(({ coin: c, change1hPct }) => {
                    if (coinFilter === 'held' && Number(state.holdings[c.id] || 0) <= 0) return false;
                    if (coinFilter === 'gainers' && change1hPct <= 0) return false;
                    if (coinFilter === 'losers' && change1hPct >= 0) return false;
                    const q = coinSearch.trim().toLowerCase();
                    if (!q) return true;
                    return c.name.toLowerCase().includes(q) || c.full.toLowerCase().includes(q);
                  })
                  .sort((a, b) => {
                    if (coinFilter === 'gainers') return b.change1hPct - a.change1hPct;
                    if (coinFilter === 'losers') return a.change1hPct - b.change1hPct;
                    return 0;
                  });

                if (filtered.length === 0) {
                  return (
                    <div className="py-6 text-center text-xs text-slate-500">
                      {state.lang === 'en' ? 'No coins match this filter.' : 'Нет монет по выбранному фильтру.'}
                    </div>
                  );
                }

                return filtered.map(({ coin: c, change1hPct, change24hPct, rangePct, hasServerStats }) => {
                  const active = c.id === state.selectedCoin;
                  const isWhale = whale.isActive && whale.coinId === c.id;
                  const qty = Number(state.holdings[c.id] || 0);
                  const isBottomZone = hasServerStats && rangePct !== null && rangePct <= 20;
                  const isTopZone = hasServerStats && rangePct !== null && rangePct >= 80;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        onSelectCoin(c.id);
                        setCoinPickerOpen(false);
                      }}
                      className={`w-full min-h-[54px] px-3 py-2 rounded-xl border flex items-center justify-between gap-2 text-left transition ${
                        active
                          ? 'bg-emerald-500/15 border-emerald-400/60'
                          : isWhale
                            ? 'bg-sky-950/30 border-sky-400/45 hover:border-sky-300/70'
                            : 'bg-[#070a12] border-slate-800/80 hover:border-slate-600'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-8 h-8 rounded-lg bg-slate-900 border border-slate-700/80 flex items-center justify-center shrink-0">
                          <CoinIcon coinId={c.id} className="w-6 h-6" />
                        </span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-xs font-extrabold text-white">{c.name}</span>
                            <span className="text-[11px] text-slate-400 truncate">{c.full}</span>
                            {isWhale && <span className="text-xs shrink-0">🐋</span>}
                            {isBottomZone && (
                              <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-400/40 text-[9px] font-bold text-emerald-300 whitespace-nowrap">
                                {state.lang === 'en' ? '24h Low' : 'Дно 24ч'}
                              </span>
                            )}
                            {isTopZone && (
                              <span className="px-1.5 py-0.5 rounded bg-rose-500/15 border border-rose-400/40 text-[9px] font-bold text-rose-300 whitespace-nowrap">
                                {state.lang === 'en' ? '24h High' : 'Пик 24ч'}
                              </span>
                            )}
                          </div>
                          {qty > 0 && (
                            <div className="text-[10px] text-sky-300 font-mono-num">
                              {formatCoinQty(qty, c.id)} {c.name} · {formatUsd(qty * c.price)}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="text-right font-mono-num shrink-0">
                        <div className="text-xs font-bold text-white">{formatUsdUnit(c.price)}</div>
                        <div className="flex items-center justify-end gap-1.5 text-[10px]">
                          <span
                            className={`font-bold ${
                              change1hPct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                            }`}
                          >
                            {state.lang === 'en' ? '1h' : '1ч'}{' '}
                            {change1hPct >= 0 ? '+' : ''}
                            {change1hPct.toFixed(1)}%
                          </span>
                          <span
                            className={
                              change24hPct >= 0 ? 'text-emerald-400/75' : 'text-rose-400/75'
                            }
                          >
                            {state.lang === 'en' ? '24h' : '24ч'}{' '}
                            {change24hPct >= 0 ? '+' : ''}
                            {change24hPct.toFixed(1)}%
                          </span>
                        </div>
                      </div>
                    </button>
                  );
                });
              })()}
            </div>
          </SwipeSheet>
        </div>
      )}

      {/* Beginner-Friendly Mentor Guide Modal: "Как анализировать рынок" */}
      {marketGuideOpen && (
        <div
          onClick={(e) => e.target === e.currentTarget && setMarketGuideOpen(false)}
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <SwipeSheet
            onClose={() => setMarketGuideOpen(false)}
            className="w-full sm:max-w-md max-h-[85vh] rounded-t-3xl sm:rounded-2xl bg-[#0c101b] border border-slate-700/90 flex flex-col overflow-hidden shadow-2xl"
          >
            <div className="px-4 py-3 bg-[#070a12] border-b border-slate-800 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-7 h-7 rounded-lg bg-sky-500/15 border border-sky-400/40 text-sky-300 flex items-center justify-center shrink-0">
                  <BookOpen className="w-3.5 h-3.5" />
                </span>
                <div className="min-w-0">
                  <div className="font-extrabold text-sm text-white truncate">
                    {state.lang === 'en' ? 'How to analyze the market' : 'Как анализировать рынок'}
                  </div>
                  <div className="text-[10px] text-slate-400 truncate">
                    {state.lang === 'en'
                      ? 'Short mentor tips — zero dry math'
                      : 'Советы наставника — просто и без лишних формул'}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMarketGuideOpen(false)}
                className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3.5 space-y-2.5 overflow-y-auto custom-scroll text-xs leading-relaxed text-slate-200">
              <div className="rounded-xl bg-sky-950/30 border border-sky-500/30 px-3 py-2.5 flex items-start gap-2.5 text-[11px] text-sky-100 leading-snug">
                <Compass className="w-4 h-4 text-sky-300 shrink-0 mt-0.5" />
                <span>
                  {state.lang === 'en'
                    ? 'You do not need Wall Street math. Drag a finger across the chart to inspect exact candle prices, watch your dashed AVG entry line, and check these 6 simple signals before trading.'
                    : 'Тебе не нужны сложные формулы. Проведи пальцем по графику, чтобы увидеть точную цену свечи, следи за пунктиром «ВХОД» на Споте и проверяй 6 простых ориентиров перед сделкой.'}
                </span>
              </div>

              {/* 1. Timeframes & Touch Crosshair */}
              <div className="rounded-xl bg-[#070a12] border border-slate-800/90 p-3 space-y-1.5">
                <div className="flex items-center gap-2">
                  <span className="w-6 h-6 rounded-lg bg-emerald-500/15 border border-emerald-400/40 text-emerald-300 flex items-center justify-center shrink-0">
                    <CandlestickChart className="w-3.5 h-3.5" />
                  </span>
                  <span className="font-bold text-white flex-1">
                    {state.lang === 'en' ? '1. Timeframes, AVG Line & Crosshair' : '1. Таймфреймы, линия ВХОД и прицел'}
                  </span>
                  <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-400/40 text-[10px] font-mono-num font-bold text-emerald-300 shrink-0">
                    2м · 15м · 1ч · 4ч
                  </span>
                </div>
                <p className="text-[11px] text-slate-300 leading-snug">
                  {state.lang === 'en'
                    ? 'Just like on real crypto exchanges, each timeframe (2m, 15m, 1h, 4h) calculates its own RSI & EMA trend. First check 1h/4h and the 24h L—H bar to see the big trend, use 15m as your balanced work view, and switch to 2m for exact entries and the dashed AVG line.'
                    : 'Как и на реальной криптобирже, у каждого таймфрейма (2м, 15м, 1ч, 4ч) свой RSI и тренд: 1ч/4ч показывают глобальное направление, 15м даёт рабочий баланс без лишнего шума, а 2м служит точным прицелом для входа и контроля пунктира «ВХОД».'}
                </p>
                <div className="grid grid-cols-3 gap-1.5 text-[10px]">
                  <div className="rounded-lg bg-slate-900/90 border border-slate-800 px-2 py-1 text-slate-300">
                    🔭 <span className="font-bold text-white">1ч / 4ч:</span>{' '}
                    {state.lang === 'en' ? 'main trend' : 'общий тренд'}
                  </div>
                  <div className="rounded-lg bg-slate-900/90 border border-slate-800 px-2 py-1 text-slate-300">
                    ⚖️ <span className="font-bold text-white">15м:</span>{' '}
                    {state.lang === 'en' ? 'clean signal' : 'без шума'}
                  </div>
                  <div className="rounded-lg bg-slate-900/90 border border-slate-800 px-2 py-1 text-slate-300">
                    🎯 <span className="font-bold text-white">2м:</span>{' '}
                    {state.lang === 'en' ? 'exact entry' : 'точка входа'}
                  </div>
                </div>
              </div>

              {/* 2. Yellow EMA Line */}
              <div className="rounded-xl bg-[#070a12] border border-slate-800/90 p-3 space-y-1.5">
                <div className="flex items-center gap-2">
                  <span className="w-6 h-6 rounded-lg bg-amber-500/15 border border-amber-400/45 text-amber-300 flex items-center justify-center shrink-0">
                    <TrendingUp className="w-3.5 h-3.5" />
                  </span>
                  <span className="font-bold text-white flex-1">
                    {state.lang === 'en' ? '2. Yellow trend line (EMA)' : '2. Жёлтая линия тренда (EMA)'}
                  </span>
                  <span className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-400/45 text-[10px] font-mono-num font-bold text-amber-300 shrink-0">
                    EMA
                  </span>
                </div>
                <p className="text-[11px] text-slate-300 leading-snug">
                  {state.lang === 'en'
                    ? 'The yellow curve tracks average recent price and acts like a wind vane. When candles stay above a rising line, pullbacks down to the line often bounce. When price sits under a falling line, sellers control the tape — wait until candles break back above it.'
                    : 'Жёлтая кривая показывает среднюю цену последних свечей — как флюгер для направления ветра. Если свечи держатся над растущей линией, откаты к ней часто выкупают. Если курс под падающей линией, рынок давят вниз — не спеши ловить падение до разворота.'}
                </p>
                <div className="grid grid-cols-2 gap-1.5 text-[10px]">
                  <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/25 px-2 py-1 text-emerald-200 leading-snug">
                    ▲ {state.lang === 'en' ? 'Above rising EMA → buyers rule' : 'Над растущей EMA → сильнее покупатели'}
                  </div>
                  <div className="rounded-lg bg-rose-500/10 border border-rose-500/25 px-2 py-1 text-rose-200 leading-snug">
                    ▼ {state.lang === 'en' ? 'Below falling EMA → wait for reversal' : 'Под падающей EMA → жди пробоя вверх'}
                  </div>
                </div>
              </div>

              {/* 3. RSI & 24h Range Thermometer */}
              <div className="rounded-xl bg-[#070a12] border border-slate-800/90 p-3 space-y-1.5">
                <div className="flex items-center gap-2">
                  <span className="w-6 h-6 rounded-lg bg-sky-500/15 border border-sky-400/40 text-sky-300 flex items-center justify-center shrink-0 text-xs">
                    🌡️
                  </span>
                  <span className="font-bold text-white flex-1">
                    {state.lang === 'en' ? '3. Market thermometer (RSI & 24h L—H)' : '3. Термометр рынка (RSI и шкала 24ч L—H)'}
                  </span>
                  <span className="px-1.5 py-0.5 rounded bg-sky-500/15 border border-sky-400/40 text-[10px] font-mono-num font-bold text-sky-300 shrink-0">
                    RSI · 0–100
                  </span>
                </div>
                <p className="text-[11px] text-slate-300 leading-snug">
                  {state.lang === 'en'
                    ? 'RSI measures momentum specifically on the selected timeframe (so 15m can dip while 1h stays bullish), whereas the 24h L—H bar shows where price sits between the 24-hour Low and High. Best setups happen when BOTH align (e.g. near 24h Low + oversold RSI).'
                    : 'RSI показывает усталость движения именно на выбранном таймфрейме (поэтому на 15м может быть откат, пока 1ч растёт), а полоса 24ч L—H всегда показывает положение за сутки. Лучшие сделки — когда оба фактора совпадают (например, дно 24ч + низкий RSI).'}
                </p>
                <div className="space-y-1 text-[10px]">
                  <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/25 px-2 py-1 text-emerald-200 leading-snug">
                    🟢 <span className="font-bold">RSI &le; 33 / {state.lang === 'en' ? 'Near L' : 'у края L'}:</span>{' '}
                    {state.lang === 'en'
                      ? 'Oversold / 24h Low — sellers are exhausted, bounce odds rise.'
                      : '«Перепродано / Дно 24ч» — монету уже сильно продавили, часто бывает отскок.'}
                  </div>
                  <div className="rounded-lg bg-slate-900/90 border border-slate-800 px-2 py-1 text-slate-300 leading-snug">
                    🟡 <span className="font-bold">RSI 34–66:</span>{' '}
                    {state.lang === 'en'
                      ? 'Calm middle zone — follow the 1h/15m EMA trend and news.'
                      : 'Спокойная середина без перекоса — ориентируйся по EMA, старшему ТФ и новостям.'}
                  </div>
                  <div className="rounded-lg bg-rose-500/10 border border-rose-500/25 px-2 py-1 text-rose-200 leading-snug">
                    🔴 <span className="font-bold">RSI &ge; 67 / {state.lang === 'en' ? 'Near H' : 'у края H'}:</span>{' '}
                    {state.lang === 'en'
                      ? 'Overbought / 24h High — risky to buy late; better lock profits.'
                      : '«Перегрето / Пик 24ч» — входить поздно и опасно, лучше забирать прибыль.'}
                  </div>
                </div>
              </div>

              {/* 4. Candles, News & BTC */}
              <div className="rounded-xl bg-[#070a12] border border-slate-800/90 p-3 space-y-1.5">
                <div className="flex items-center gap-2">
                  <span className="w-6 h-6 rounded-lg bg-indigo-500/15 border border-indigo-400/40 text-indigo-300 flex items-center justify-center shrink-0">
                    <Newspaper className="w-3.5 h-3.5" />
                  </span>
                  <span className="font-bold text-white flex-1">
                    {state.lang === 'en' ? '4. Candle tails, News & BTC weather' : '4. Хвосты свечей, Новости и BTC'}
                  </span>
                  <span className="px-1.5 py-0.5 rounded bg-indigo-500/15 border border-indigo-400/40 text-[10px] font-mono-num font-bold text-indigo-200 shrink-0">
                    ${newsCost} ($3–$15)
                  </span>
                </div>
                <div className="space-y-1 text-[11px] text-slate-300 leading-snug">
                  <p>
                    🕯️{' '}
                    {state.lang === 'en'
                      ? 'Long lower wick after a drop means buyers stepped in fast and rejected lower prices. Long upper wick at the top warns sellers are dumping into the rally.'
                      : 'Длинный нижний фитиль (хвост) после падения — просадку быстро выкупили, продавцы слабеют. Длинный верхний фитиль на хаях — рост встречают продажами.'}
                  </p>
                  <p>
                    📰{' '}
                    {state.lang === 'en'
                      ? `When news flashes "Signal", tap Analyze ($${newsCost}, scales $3–$15 by capital) to reveal affected coins before the main "⚡ Wave". Watch out: ~25% of headlines reverse late ("sell the news"), so lock green profits early.`
                      : `Когда в ленте горит «Сигнал», жми «Анализ» ($${newsCost}, цена $3–$15 зависит от капитала) — откроются нужные монеты до основной «⚡ Волны». Но в ~25% случаев волна в конце разворачивается («продай на новости»), так что фиксируй плюс вовремя.`}
                  </p>
                  <p>
                    ₿{' '}
                    {state.lang === 'en'
                      ? 'Always glance at the BTC 1h badge before buying altcoins: when Bitcoin drops sharply, altcoins almost always follow harder.'
                      : 'Торгуя альтами (ETH, SOL, мемы), смотри на плашку BTC 1ч: если Биткоин резко валится вниз, альты обычно летят ещё сильнее.'}
                  </p>
                </div>
              </div>

              {/* 5. Whale Waves — What Happens & How to Read Them */}
              <div className="rounded-xl bg-sky-950/25 border border-sky-400/40 p-3 space-y-1.5">
                <div className="flex items-center gap-2">
                  <span className="w-6 h-6 rounded-lg bg-sky-500/20 border border-sky-400/45 text-sky-200 flex items-center justify-center shrink-0 text-sm">
                    🐋
                  </span>
                  <span className="font-bold text-white flex-1">
                    {state.lang === 'en' ? '5. Whale Waves: What happens & how to play' : '5. Волна китов: что происходит и как понимать'}
                  </span>
                  <span className="px-1.5 py-0.5 rounded bg-sky-500/20 border border-sky-400/45 text-[10px] font-mono-num font-bold text-sky-200 shrink-0">
                    :50–:59 · +10%
                  </span>
                </div>
                <p className="text-[11px] text-slate-200 leading-snug">
                  {state.lang === 'en'
                    ? 'Every hour from :50 to :59 (UTC), whales target 1 coin (marked with 🐋). Profitable closed trades on that coin get +10% bonus PnL — but the tape turns wild!'
                    : 'Каждый час с :50 по :59 на одной монете (помечена 🐋) активируется Волна китов. Прибыльные сделки по ней дают бонус +10% к PnL — но рынок в эти 10 минут ведёт себя агрессивно:'}
                </p>
                <div className="space-y-1 text-[10.5px] leading-snug">
                  <div className="rounded-lg bg-[#070a12]/90 border border-sky-500/25 px-2.5 py-1.5 text-sky-100">
                    🌊 <span className="font-bold">{state.lang === 'en' ? '1.8x volatility + fair-price magnet:' : 'Волатильность ×1.8 и притяжение к норме:'}</span>{' '}
                    {state.lang === 'en'
                      ? 'Candles grow huge with long wicks. If the coin is deeply dumped, whales lean upward; if overheated, they lean downward.'
                      : 'Свечи становятся резкими с длинными хвостами. Если монета сильно просела, киты чаще толкают её вверх; если перегрета — чаще льют вниз.'}
                  </div>
                  <div className="rounded-lg bg-amber-950/35 border border-amber-500/35 px-2.5 py-1.5 text-amber-100">
                    🪝 <span className="font-bold">{state.lang === 'en' ? '30% Stop-Hunts (fake spikes!):' : '30% ложных шипов (сбор стопов):'}</span>{' '}
                    {state.lang === 'en'
                      ? 'Whales often smash price in the opposite direction for 1–2 ticks to liquidate x25–x50 traders, then snap back hard. Wait out the first spike before entering!'
                      : 'Киты часто бьют резким шипом в обратную сторону на 1–2 тика, чтобы сбрить плечи x25–x50, а затем резко разворачивают цену. Не влетай в первую секунду рывка!'}
                  </div>
                  <div className="rounded-lg bg-emerald-950/30 border border-emerald-500/30 px-2.5 py-1.5 text-emerald-100">
                    🎯 <span className="font-bold">{state.lang === 'en' ? 'Best way to trade Whales:' : 'Как правильно играть на китах:'}</span>{' '}
                    {state.lang === 'en'
                      ? 'Buy sharp red wicks in 25–50% Spot slices and take fast +2–5% bounces (+10% whale bonus). On Futures stick to x2–x5 + SL; note that Options payouts narrow slightly during Whale Waves.'
                      : 'На Споте выкупай резкие красные шипы по 25–50% и быстро забирай отскок (+10% бонус китов). На Фьючерсах бери максимум x2–x5 со стопом SL, а в Опционах помни про сниженный коэффициент во время волны.'}
                  </div>
                </div>
              </div>

              {/* 6. Golden Rules & Slippage */}
              <div className="rounded-xl bg-emerald-950/30 border border-emerald-500/35 p-3 flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-emerald-300 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <div className="font-bold text-emerald-200">
                    {state.lang === 'en' ? '6. Golden Rules & Slippage' : '6. Золотые правила и проскальзывание'}
                  </div>
                  <ul className="text-[11px] text-emerald-100/90 space-y-1 leading-snug list-disc pl-4">
                    <li>
                      {state.lang === 'en'
                        ? 'Enter in 25–50% slices — spare cash lets you average down AND avoids extra large-order slippage (upgrade housing & P2P trust to deepen your orderbook).'
                        : 'Заходи по 25–50%, а не ALL-IN — это оставляет кэш на докупку И убирает лишнее проскальзывание на крупных ордерах (глубину стакана также расширяют жильё и P2P-репутация).'}
                    </li>
                    <li>
                      {state.lang === 'en'
                        ? 'Never chase a vertical green rocket candle; wait for a small pullback toward the yellow EMA.'
                        : 'Не догоняй улетевшую вертикальную свечу — дождись спокойного отката к жёлтой EMA.'}
                    </li>
                    <li>
                      {state.lang === 'en'
                        ? 'Spot sells always cost 0⚡ — when your position rises above the dashed AVG line, lock in green profits with Market or Limit orders and watch your stress 🧠.'
                        : 'Продажа на Споте всегда стоит 0⚡ — как только цена уверенно выше пунктира «ВХОД», фиксируй плюс по рынку или Лимиткой и береги стресс 🧠.'}
                    </li>
                  </ul>
                </div>
              </div>
            </div>

            <div className="p-3 bg-[#070a12] border-t border-slate-800">
              <button
                type="button"
                onClick={() => {
                  playSfx?.('toggle');
                  setMarketGuideOpen(false);
                }}
                className="w-full h-10 rounded-xl bg-emerald-600 hover:bg-emerald-500 border border-emerald-400/70 text-xs font-extrabold text-white transition active:scale-[0.99]"
              >
                {state.lang === 'en' ? 'Got it, back to chart' : 'Понятно, к графику'}
              </button>
            </div>
          </SwipeSheet>
        </div>
      )}
    </div>
  );
};
