import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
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
  ChevronDown,
  X,
  Timer,
  ArrowUp,
  ArrowDown,
  Bell,
  BellRing,
  BookOpen,
  Check,
  SlidersHorizontal,
} from 'lucide-react';
import type { PriceAlert } from '../utils/priceAlerts';
import { drawMarketChart, type MarketChartScale } from './market/marketChartDraw';
import { I18N, NEWS_ITEMS } from '../data/gameData';
import { getGlossaryBody } from '../data/glossaryData';
import { ConfirmDialog } from './ConfirmDialog';
import { CoinIcon } from './CoinIcon';
import { EnergyIcon, MentalIcon } from './HudIcons';
import { InfoNotePopover } from './InfoNotePopover';
import { PriceAlertPopover } from './market/PriceAlertPopover';
import { MarketTradeJournal } from './market/MarketTradeJournal';
import { TradingChallengeBar } from './market/TradingChallengeBar';
import { SpotProtectionBox } from './market/SpotProtectionBox';
import { BALANCE, getNewsAnalysisCost } from '../core/balance';
import { buildCandleBuckets, CANDLE_TICKS, type CandlePoint } from '../core/world';
import type { ChartTimeframe, CoinMarketStats } from '../core/marketFeed';
import { getOptionMaxStake } from '../core/options';
import { fetchMarketCandles } from '../utils/api/billingMarketApi';
import { useClockMs, useNewsSecLeft } from '../utils/clockStore';
import { lazyRetry } from '../utils/lazyRetry';

const MarketFuturesTab = lazyRetry(() =>
  import('./market/MarketFuturesTab').then((m) => ({ default: m.MarketFuturesTab }))
);
const MarketOptionsTab = lazyRetry(() =>
  import('./market/MarketOptionsTab').then((m) => ({ default: m.MarketOptionsTab }))
);
const CoinPickerSheet = lazyRetry(() =>
  import('./market/CoinPickerSheet').then((m) => ({ default: m.CoinPickerSheet }))
);
const MarketGuideModal = lazyRetry(() =>
  import('./market/MarketGuideModal').then((m) => ({ default: m.MarketGuideModal }))
);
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
  Lang,
  MarketTradeTab,
  OptionDirection,
  OptionDurationSec,
  SpotOrderMode,
  SpotSide,
  TradeHistoryEntry,
} from '../types/game';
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

interface MarketPanelProps {
  state: GameState;
  coins: Coin[];
  nowMs?: number;
  priceTickSeq: number;
  marketStats?: Partial<Record<CoinId, CoinMarketStats>>;
  futuresUnlocked: boolean;
  limitOrdersUnlocked: boolean;
  optionsUnlocked: boolean;
  hideInnerModeTabs?: boolean;
  sectionSwitcher?: React.ReactNode;
  onLockedFeature: (id: FeatureUnlockId) => void;
  onSelectCoin: (id: CoinId) => void;
  onSetMarketTab: (tab: MarketTradeTab) => void;
  onSetChartStyle: (style: ChartStyle) => void;
  onAnalyzeNews: () => void;
  onOpenFutures: (side: 'long' | 'short', margin: number, tpPct: number | null, slPct: number | null) => void;
  onUpdateFuturesTpSl?: (tpPct: number | null, slPct: number | null, breakeven?: boolean) => void;
  onCloseFutures: () => void;
  onSetLeverage: (lev: number) => void;
  onSpotTrade: (side: SpotSide, qty: number) => void;
  onCreateLimitOrder: (side: SpotSide, qty: number, targetPrice: number) => void;
  onCancelLimitOrder: (orderId: string) => void;
  onOpenOption: (coinId: CoinId, direction: OptionDirection, durationSec: OptionDurationSec, stake: number) => void;
  onSetOptionStake: (stake: number) => void;
  onSetOptionDuration: (dur: OptionDurationSec) => void;
  onShareTrade: (entry: TradeHistoryEntry, target?: 'external' | 'global' | 'clan') => void;
  hasClan?: boolean;
  requestedSpotMode?: { mode: SpotOrderMode; seq: number } | null;
  requestedTpSl?: { open: boolean; seq: number } | null;
  requestedMarketGuide?: { open: boolean; seq: number } | null;
  tourSandboxActive?: boolean;
  onSpotOrderModeChange?: (mode: SpotOrderMode) => void;
  priceAlerts?: PriceAlert[];
  onAddPriceAlert?: (coinId: CoinId, targetPrice: number) => void;
  onRemovePriceAlert?: (alertId: string) => void;
  onSetSpotProtection?: (
    coinId: CoinId,
    tpPct: number | null,
    slPct: number | null,
    trailingPct: number | null
  ) => void;
  onStartTradingChallenge?: () => void;
  onClaimTradingChallenge?: () => void;
  onOpenShopUpgrades?: () => void;
  onOpenConsumablesShop?: () => void;
  onSleep?: () => void;
  playSfx?: (kind: SoundKind) => void;
}

const NewsStatusBadge: React.FC<{ fallbackSecLeft: number; lang: Lang }> = React.memo(
  ({ fallbackSecLeft, lang }) => {
    const secLeft = useNewsSecLeft(fallbackSecLeft);
    return (
      <>
        <span
          className={`text-[10px] font-bold shrink-0 whitespace-nowrap ${
            secLeft >= 29
              ? 'text-sky-300'
              : secLeft >= 6
                ? 'text-emerald-300'
                : 'text-slate-500'
          }`}
        >
          {secLeft >= 29
            ? lang === 'en'
              ? 'Signal'
              : 'Сигнал'
            : secLeft >= 6
              ? lang === 'en'
                ? '⚡ Wave'
                : '⚡ Волна'
              : lang === 'en'
                ? 'Settling'
                : 'Отыграно'}
        </span>
        <span className="text-[10px] text-slate-500 font-mono-num shrink-0">
          {Math.max(0, secLeft)}s
        </span>
      </>
    );
  }
);

const WhaleCountdownBadge: React.FC<{ propNowMs?: number }> = React.memo(({ propNowMs }) => {
  const clockNowMs = useClockMs(1000, propNowMs === undefined);
  const whale = getWhaleWaveState(propNowMs ?? clockNowMs);
  return <span className="font-mono-num font-bold text-sky-300">{formatMmSs(whale.secLeft)}</span>;
});

const ActiveOptionCountdownBadge: React.FC<{ expiresAtMs: number; propNowMs?: number }> = React.memo(
  ({ expiresAtMs, propNowMs }) => {
    const clockNowMs = useClockMs(1000, propNowMs === undefined);
    const secLeft = Math.max(0, Math.ceil((expiresAtMs - (propNowMs ?? clockNowMs)) / 1000));
    return <span className="text-sm font-extrabold text-amber-300 shrink-0">{secLeft}s</span>;
  }
);

const MarketPanelInner: React.FC<MarketPanelProps> = ({
  state,
  coins,
  nowMs: propNowMs,
  priceTickSeq,
  marketStats,
  futuresUnlocked,
  limitOrdersUnlocked,
  optionsUnlocked,
  hideInnerModeTabs = false,
  sectionSwitcher,
  onLockedFeature,
  onSelectCoin,
  onSetMarketTab,
  onSetChartStyle,
  onAnalyzeNews,
  onOpenFutures,
  onUpdateFuturesTpSl,
  onCloseFutures,
  onSetLeverage,
  onSpotTrade,
  onCreateLimitOrder,
  onCancelLimitOrder,
  onOpenOption,
  onSetOptionStake,
  onSetOptionDuration,
  onShareTrade,
  hasClan = false,
  requestedSpotMode,
  requestedTpSl,
  requestedMarketGuide,
  tourSandboxActive = false,
  onSpotOrderModeChange,
  priceAlerts = [],
  onAddPriceAlert,
  onRemovePriceAlert,
  onSetSpotProtection,
  onStartTradingChallenge,
  onClaimTradingChallenge,
  onOpenShopUpgrades,
  onOpenConsumablesShop,
  onSleep,
  playSfx,
}) => {
  const clockNowMs = useClockMs(15_000, propNowMs === undefined);
  const nowMs = propNowMs ?? clockNowMs;
  const t = I18N[state.lang];
  const whale = getWhaleWaveState(nowMs);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const chartScaleRef = useRef<MarketChartScale | null>(null);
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
      return localStorage.getItem('cryptobomzh_chart_compact_v2') === '1';
    } catch {
      return false;
    }
  });
  const [proChartToolsOpen, setProChartToolsOpen] = useState(false);
  const tradeSwipeRef = useRef<{ x: number; y: number } | null>(null);
  const [coinPickerOpen, setCoinPickerOpen] = useState(false);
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
      return localStorage.getItem('cryptobomzh_chart_ema_v2') === '1';
    } catch {
      return false;
    }
  });
  const [showRsi, setShowRsi] = useState<boolean>(() => {
    try {
      return localStorage.getItem('cryptobomzh_chart_rsi_v2') === '1';
    } catch {
      return false;
    }
  });
  const [showRange24h, setShowRange24h] = useState<boolean>(() => {
    try {
      return localStorage.getItem('cryptobomzh_chart_range24_v2') === '1';
    } catch {
      return false;
    }
  });
  const [showAlertsBtn, setShowAlertsBtn] = useState<boolean>(() => {
    try {
      return localStorage.getItem('cryptobomzh_chart_alerts_v2') === '1';
    } catch {
      return false;
    }
  });
  const [tfCandlesCache, setTfCandlesCache] = useState<
    Record<string, { candles: CandlePoint[]; stats?: CoinMarketStats; fetchedAtMs: number }>
  >({});
  const [tfLoading, setTfLoading] = useState(false);
  const [showTpSl, setShowTpSl] = useState(false);
  const [futMargin, setFutMargin] = useState<number>(() => Math.min(50, Math.max(0, state.balance)));
  const [futMarginDraft, setFutMarginDraft] = useState<string | null>(null);
  const [tpInput, setTpInput] = useState('');
  const [slInput, setSlInput] = useState('');
  const [spotOrderMode, setSpotOrderMode] = useState<SpotOrderMode>('market');
  const [spotPresetFrac, setSpotPresetFrac] = useState<number | null>(0.25);
  const [spotQty, setSpotQty] = useState<number>(0);
  const [spotQtyDraft, setSpotQtyDraft] = useState<string | null>(null);
  const [spotInputUnit, setSpotInputUnit] = useState<'usd' | 'coin'>('usd');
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
  const isRookieMarket = state.stats.tradesCount < 5;
  const activeProCount =
    (showEma ? 1 : 0) +
    (showRsi ? 1 : 0) +
    (showRange24h ? 1 : 0) +
    (showAlertsBtn ? 1 : 0) +
    (chartCompact ? 1 : 0);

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
  const spotBuyFocusCost = getActionFocusCost(
    state,
    effectiveSpotMode === 'limit' ? BALANCE.focusCosts.limitOrder : BALANCE.focusCosts.spotBuy
  );
  const spotSellFocusCost =
    effectiveSpotMode === 'limit' ? getActionFocusCost(state, BALANCE.focusCosts.limitOrder) : 0;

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
  const baseSellPrice =
    effectiveSpotMode === 'limit'
      ? (parsedLimitPrice > 0 ? parsedLimitPrice : activeCoin.price) * (1 - spotFeeRate)
      : baseExecPrices.sellPrice;
  const maxBuyQty =
    baseBuyPrice > 0 ? Math.max(0, Math.floor((availBalance / baseBuyPrice) * 1e6) / 1e6) : 0;
  const maxSellQty = Math.max(0, sandboxHeldQty);
  const buySpotQty =
    spotPresetFrac !== null
      ? Number((maxBuyQty * spotPresetFrac).toFixed(6))
      : spotInputUnit === 'usd'
        ? baseBuyPrice > 0
          ? Math.min(maxBuyQty, Math.max(0, Number((spotQty / baseBuyPrice).toFixed(6))))
          : 0
        : Math.min(maxBuyQty, Math.max(0, spotQty));
  const sellSpotQty =
    spotPresetFrac !== null
      ? Number((maxSellQty * spotPresetFrac).toFixed(6))
      : spotInputUnit === 'usd'
        ? baseSellPrice > 0
          ? Math.min(maxSellQty, Math.max(0, Number((spotQty / baseSellPrice).toFixed(6))))
          : 0
        : Math.min(maxSellQty, Math.max(0, spotQty));
  const rawSpotOrderUsd = Math.max(buySpotQty, sellSpotQty) * activeCoin.price;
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
  const spotBuyEstUsd =
    effectiveSpotMode === 'limit'
      ? buySpotQty * (parsedLimitPrice > 0 ? parsedLimitPrice : activeCoin.price) * (1 + spotFeeRate)
      : Math.min(availBalance, buySpotQty * effectiveBuyPrice);
  const spotSellEstUsd =
    effectiveSpotMode === 'limit'
      ? sellSpotQty * (parsedLimitPrice > 0 ? parsedLimitPrice : activeCoin.price) * (1 - spotFeeRate)
      : sellSpotQty * execPrices.sellPrice;
  const spotSellEstPnl =
    sellSpotQty > 0 && avgEntry && avgEntry > 0
      ? spotSellEstUsd - sellSpotQty * avgEntry
      : null;

  useEffect(() => {
    setSpotPresetFrac(0.25);
    setSpotQty(0);
    setSpotQtyDraft(null);
    const suggested = Number(activeCoin.price.toFixed(activeCoin.price < 0.01 ? 6 : 4));
    setLimitPriceInput(String(suggested));
  }, [state.selectedCoin]); // eslint-disable-line react-hooks/exhaustive-deps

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
      tfBucketIndex *
        (timeframe === '15m'
          ? 15 * 60 * 1000
          : timeframe === '1h'
            ? 60 * 60 * 1000
            : 4 * 60 * 60 * 1000),
      24
    );
  }, [timeframe, cachedTfEntry, activeCoin.id, activeCoin.vol, activeCoin.price, tfBucketIndex]);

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
    if (!canvas) return;
    const tfSpanTag =
      state.lang === 'en'
        ? timeframe === '2m'
          ? '2m | 6s/bar'
          : timeframe === '15m'
            ? '15m | 38s/bar'
            : timeframe === '1h'
              ? '1h | 2.5m/bar'
              : '4h | 10m/bar'
        : timeframe === '2m'
          ? '2м | 6с/св'
          : timeframe === '15m'
            ? '15м | 38с/св'
            : timeframe === '1h'
              ? '1ч | 2.5м/св'
              : '4ч | 10м/св';
    chartScaleRef.current = drawMarketChart({
      canvas,
      activeCoin,
      displayCandles,
      displayLineSeries,
      indicatorClosesLength: indicatorCloses.length,
      showEma,
      timeframe,
      chartStyle: state.chartStyle,
      lang: state.lang,
      futuresPos: state.futuresPos,
      activeOption: state.activeOption,
      activeCoinLimits,
      priceAlerts,
      heldQty,
      avgEntry,
      spotFeeRate,
      inspectNormX,
      hasCachedServerCandles: Boolean(cachedTfEntry),
      prevScale: chartScaleRef.current,
      avgEntryTagPrefix: state.lang === 'en' ? 'AVG' : 'ВХОД',
      tfSpanTag,
    });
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
    cachedTfEntry,
    priceAlerts,
  ]);

  const activePos = state.futuresPos;
  const activePosPnl = getFuturesPnl(activePos, coins);
  const activePosRoe = activePos ? (activePosPnl / activePos.margin) * 100 : 0;

  const submitSpotOrder = (side: SpotSide) => {
    const baseQty = side === 'buy' ? buySpotQty : sellSpotQty;
    const fallbackMax = side === 'buy' ? maxBuyQty : maxSellQty;
    const submitQty =
      tourSandboxActive && baseQty <= 0 && fallbackMax > 0
        ? Number((fallbackMax * 0.25).toFixed(6))
        : baseQty;

    const execute = () => {
      if (effectiveSpotMode === 'limit') {
        onCreateLimitOrder(side, submitQty, parsedLimitPrice);
      } else {
        onSpotTrade(side, submitQty);
      }
      setSpotQtyDraft(null);
      if (spotPresetFrac === null) setSpotQty(0);
    };

    if (
      side === 'buy' &&
      spotPresetFrac === 1 &&
      effectiveSpotMode === 'market' &&
      !tourSandboxActive &&
      submitQty > 0
    ) {
      setConfirm({
        title: t.confirmAllInTitle,
        body:
          state.lang === 'en'
            ? `Buy ${activeCoin.name} with 100% of your free cash (${formatUsd(spotBuyEstUsd)})?`
            : `Купить ${activeCoin.name} на 100% свободного кэша (${formatUsd(spotBuyEstUsd)})?`,
        action: execute,
      });
      return;
    }

    execute();
  };

  const optMaxAllowed = getOptionMaxStake(availBalance, netWorth, state.housingId);
  const optDur: OptionDurationSec = state.optionDurationSec === 60 ? 60 : 30;
  const rawOptStake = Number(state.optionStakeAmount || BALANCE.options.minStake);
  const effectiveOptStake =
    optMaxAllowed >= BALANCE.options.minStake
      ? Math.min(optMaxAllowed, Math.max(BALANCE.options.minStake, rawOptStake))
      : Math.min(optMaxAllowed, Math.max(0, rawOptStake));

  const showMobileStickyDock = !tourSandboxActive;

  return (
    <div className={`screen-enter space-y-1.5 sm:space-y-2 ${showMobileStickyDock ? 'pb-16 lg:pb-0' : ''}`}>
      {/* Slim Top Navigation Bar: Market Guide on left, Exchange Section Switcher (P2P/Listing/Copy) on right */}
      <div className="flex items-center justify-between gap-2 px-0.5">
        <button
          type="button"
          data-tour="market-guide-btn"
          onClick={() => {
            playSfx?.('nav');
            setMarketGuideOpen(true);
          }}
          title={state.lang === 'en' ? 'Market Guide' : 'Гайд по рынку'}
          aria-label={state.lang === 'en' ? 'Market Guide' : 'Гайд по рынку'}
          className="h-7 px-2.5 rounded-lg bg-[#0c101b] hover:bg-slate-800/90 border border-sky-500/35 hover:border-sky-400/60 text-sky-200 text-[11px] font-bold inline-flex items-center gap-1.5 transition active:scale-95 shrink-0 whitespace-nowrap"
        >
          <BookOpen className="w-3.5 h-3.5 text-sky-300 shrink-0" />
          <span>{state.lang === 'en' ? 'Guide' : 'Гайд по рынку'}</span>
        </button>
        {sectionSwitcher}
      </div>

      {/* Active 15-Minute Trading ROI Sprint Ribbon stays on top ONLY while running; idle starter moves below terminal */}
      {!isRookieMarket &&
        Boolean(state.tradingChallenge) &&
        onStartTradingChallenge &&
        onClaimTradingChallenge && (
          <TradingChallengeBar
            state={state}
            netWorth={netWorth}
            selectedCoin={activeCoin.id}
            onSelectCoin={onSelectCoin}
            onStartChallenge={onStartTradingChallenge}
            onClaimChallenge={onClaimTradingChallenge}
          />
        )}

      {/* Price Chart + Clickable Coin Selector + Compact Terminal */}
      <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-2 sm:p-3 space-y-1 sm:space-y-1.5">
        {/* Compact 2-Column Coin Header (34px): Ticker + Price/% on Left, Position in Coins & $ on Right */}
        <div className="flex items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-1.5 min-w-0 shrink-0">
            <button
              type="button"
              data-tour="market-coin-picker"
              onClick={() => {
                if (tourSandboxActive) {
                  const nextCoin = coins.find((c) => c.id !== activeCoin.id) || coins[0];
                  if (nextCoin) onSelectCoin(nextCoin.id);
                  return;
                }
                playSfx?.('nav');
                setCoinPickerOpen(true);
              }}
              aria-label={t.selectCoinTitle}
              className="group inline-flex items-center gap-1 px-1.5 sm:px-2 rounded-lg bg-[#070a12] hover:bg-slate-800/90 border border-slate-700/80 hover:border-emerald-400/50 transition text-left h-8 shrink-0"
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
            <div className="flex flex-col leading-tight font-mono-num whitespace-nowrap">
              <span className="text-[13.5px] sm:text-lg font-extrabold text-white tracking-tight whitespace-nowrap">
                {formatUsdUnit(activeCoin.price)}
              </span>
              <span
                className={`text-[10px] sm:text-[11px] font-bold whitespace-nowrap ${
                  pctChange >= 0 ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {pctChange >= 0 ? '+' : ''}
                {pctChange.toFixed(2)}%
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 min-w-0 justify-end">
            <div className="flex flex-col items-end leading-tight font-mono-num min-w-0 text-right">
              <span
                className={`text-[10.5px] sm:text-xs font-bold whitespace-nowrap ${
                  heldQty > 0 ? 'text-sky-300' : 'text-slate-500'
                }`}
              >
                {formatCoinQty(heldQty, activeCoin.id)} {activeCoin.name}
              </span>
              <div className="flex items-center gap-1 text-[10px] sm:text-[11px] whitespace-nowrap">
                <span className={heldQty > 0 ? 'text-slate-200 font-semibold' : 'text-slate-500'}>
                  {formatUsd(heldQty * activeCoin.price)}
                </span>
                {unrealizedUsd !== null && unrealizedPct !== null && (
                  <>
                    <span className="text-slate-500 select-none" aria-hidden="true">|</span>
                    <span className={unrealizedUsd >= 0 ? 'text-emerald-400 font-bold' : 'text-rose-400 font-bold'}>
                      {unrealizedUsd >= 0 ? '+' : ''}
                      {unrealizedPct.toFixed(1)}%
                    </span>
                  </>
                )}
                {activeCoinLimits.length > 0 && (
                  <>
                    <span className="text-slate-500 select-none" aria-hidden="true">|</span>
                    <span className="text-amber-300 font-bold">
                      {state.lang === 'en' ? `L:${activeCoinLimits.length}` : `Лим:${activeCoinLimits.length}`}
                    </span>
                  </>
                )}
              </div>
            </div>

            {isRookieMarket && (
              <button
                type="button"
                onClick={() => onSetChartStyle(state.chartStyle === 'line' ? 'candles' : 'line')}
                title={
                  state.chartStyle === 'line'
                    ? state.lang === 'en'
                      ? 'Switch to Candles'
                      : 'Переключить на свечи'
                    : state.lang === 'en'
                      ? 'Switch to Line'
                      : 'Переключить на линию'
                }
                aria-label={state.chartStyle === 'line' ? t.chartCandlesLabel : t.chartLineLabel}
                className="h-8 w-8 sm:w-auto px-0 sm:px-2 rounded-lg text-[10.5px] font-bold flex items-center justify-center gap-1 transition active:scale-95 bg-[#070a12] hover:bg-slate-800/90 border border-slate-700/80 text-white shrink-0"
              >
                {state.chartStyle === 'candles' ? (
                  <>
                    <CandlestickChart className="w-3.5 h-3.5 shrink-0 text-emerald-300" />
                    <span className="hidden sm:inline">{t.chartCandlesLabel}</span>
                  </>
                ) : (
                  <>
                    <TrendingUp className="w-3.5 h-3.5 shrink-0 text-sky-300" />
                    <span className="hidden sm:inline">{t.chartLineLabel}</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>

        {/* Single Sleek Chart Controls Row (always 1 row, comfortable 28px tap targets) */}
        {!isRookieMarket && (
          <div className="flex items-center justify-between gap-1.5 min-w-0">
            <div className="inline-flex items-center gap-1 min-w-0">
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
                      playSfx?.('click');
                      setTimeframe(tf.id);
                      try {
                        localStorage.setItem('cryptobomzh_chart_tf', tf.id);
                      } catch {
                        // ignore
                      }
                    }}
                    className={`h-7 min-w-[28px] px-2 rounded-md text-[11px] font-mono-num font-bold transition whitespace-nowrap flex items-center justify-center ${
                      active
                        ? 'bg-gradient-to-b from-slate-200/20 to-slate-400/10 border border-sky-300/75 text-slate-50 shadow-[inset_0_1px_0_rgba(255,255,255,0.2),0_0_8px_rgba(125,211,252,0.14)]'
                        : 'bg-[#070a12] border border-slate-800/80 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {state.lang === 'en' ? tf.en : tf.ru}
                  </button>
                );
              })}
            </div>

            <div className="inline-flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => onSetChartStyle(state.chartStyle === 'line' ? 'candles' : 'line')}
                title={
                  state.chartStyle === 'line'
                    ? state.lang === 'en'
                      ? 'Switch to Candles'
                      : 'Переключить на свечи'
                    : state.lang === 'en'
                      ? 'Switch to Line'
                      : 'Переключить на линию'
                }
                aria-label={state.chartStyle === 'line' ? t.chartCandlesLabel : t.chartLineLabel}
                className="h-7 w-7 sm:w-auto px-0 sm:px-2 rounded-md text-[10.5px] font-bold flex items-center justify-center gap-1 transition active:scale-95 whitespace-nowrap bg-[#070a12] hover:bg-slate-800/90 border border-slate-700/80 text-white"
              >
                {state.chartStyle === 'candles' ? (
                  <>
                    <CandlestickChart className="w-3.5 h-3.5 shrink-0 text-emerald-300" />
                    <span className="hidden sm:inline">{t.chartCandlesLabel}</span>
                  </>
                ) : (
                  <>
                    <TrendingUp className="w-3.5 h-3.5 shrink-0 text-sky-300" />
                    <span className="hidden sm:inline">{t.chartLineLabel}</span>
                  </>
                )}
              </button>

              {onAddPriceAlert && (showAlertsBtn || alertPopoverOpen || priceAlerts.length > 0) && (
                <button
                  type="button"
                  onClick={() => {
                    playSfx?.('click');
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
                  className={`relative flex h-7 w-7 rounded-md border items-center justify-center transition active:scale-95 ${
                    alertPopoverOpen || priceAlerts.some((a) => a.coinId === activeCoin.id)
                      ? 'bg-amber-500/20 border-amber-400/50 text-amber-300'
                      : 'bg-[#070a12] border-slate-700/80 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {priceAlerts.some((a) => a.coinId === activeCoin.id) ? (
                    <BellRing className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <Bell className="w-3.5 h-3.5 shrink-0" />
                  )}
                  {priceAlerts.length > 0 && (
                    <span className="absolute -top-1 -right-1 min-w-[13px] h-[13px] px-0.5 rounded-full bg-amber-400 text-slate-950 text-[8.5px] font-black font-mono-num flex items-center justify-center leading-none">
                      {priceAlerts.length}
                    </span>
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  playSfx?.('toggle');
                  setProChartToolsOpen((v) => !v);
                }}
                aria-expanded={proChartToolsOpen}
                className={`h-7 px-2 rounded-md text-[10.5px] font-bold inline-flex items-center gap-1 transition active:scale-95 whitespace-nowrap ${
                  proChartToolsOpen || activeProCount > 0
                    ? 'bg-gradient-to-b from-slate-200/20 to-slate-400/10 border border-sky-300/75 text-slate-50 shadow-[inset_0_1px_0_rgba(255,255,255,0.2),0_0_8px_rgba(125,211,252,0.14)]'
                    : 'bg-[#070a12] border border-slate-700/80 text-slate-300 hover:text-white hover:bg-slate-800/60'
                }`}
              >
                <SlidersHorizontal className="w-3 h-3 shrink-0" />
                <span>{state.lang === 'en' ? 'Pro' : 'Про'}</span>
                {activeProCount > 0 && (
                  <span className="font-mono-num text-[9.5px] text-sky-200 font-extrabold">
                    {activeProCount}
                  </span>
                )}
                <ChevronDown
                  className={`w-2.5 h-2.5 transition-transform ${proChartToolsOpen ? 'rotate-180' : ''}`}
                />
              </button>
            </div>
          </div>
        )}

        {/* Collapsible Inline Price Alert Creator & Active List */}
        {!isRookieMarket && (
        <PriceAlertPopover
          open={alertPopoverOpen}
          lang={state.lang}
          activeCoin={activeCoin}
          coins={coins}
          priceAlerts={priceAlerts}
          alertTargetInput={alertTargetInput}
          onChangeTargetInput={setAlertTargetInput}
          onAddPriceAlert={onAddPriceAlert}
          onRemovePriceAlert={onRemovePriceAlert}
          onSelectCoin={onSelectCoin}
          onClose={() => setAlertPopoverOpen(false)}
          playSfx={playSfx}
        />
        )}

        {/* Unified Chart Frame: Optional Pro Checklist Drawer + Uninterrupted Chart Canvas */}
        <div className="rounded-xl bg-[#070a12] border border-slate-800/90 overflow-hidden">
          {/* Customizable Pro Chart Tools Checklist (each user picks exact tools to show) */}
          {!isRookieMarket && proChartToolsOpen && (
            <div className="px-2 py-2 bg-[#090d18]/95 border-b border-slate-800/80 space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-[10px] text-slate-400 font-semibold px-0.5">
                <span>
                  {state.lang === 'en'
                    ? 'Choose indicators & tools to display:'
                    : 'Выбери, что показывать на графике:'}
                </span>
                {activeProCount > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      playSfx?.('click');
                      setShowEma(false);
                      setShowRsi(false);
                      setShowRange24h(false);
                      setShowAlertsBtn(false);
                      setChartCompact(false);
                      try {
                        localStorage.setItem('cryptobomzh_chart_ema_v2', '0');
                        localStorage.setItem('cryptobomzh_chart_rsi_v2', '0');
                        localStorage.setItem('cryptobomzh_chart_range24_v2', '0');
                        localStorage.setItem('cryptobomzh_chart_alerts_v2', '0');
                        localStorage.setItem('cryptobomzh_chart_compact_v2', '0');
                      } catch {
                        // ignore
                      }
                    }}
                    className="text-sky-300 hover:text-sky-200 font-bold"
                  >
                    {state.lang === 'en' ? 'Reset' : 'Сбросить'}
                  </button>
                )}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                {[
                  {
                    id: 'ema',
                    checked: showEma,
                    label: 'EMA',
                    sub: state.lang === 'en' ? 'Trend line' : 'Линия тренда',
                    toggle: () => {
                      const next = !showEma;
                      setShowEma(next);
                      try {
                        localStorage.setItem('cryptobomzh_chart_ema_v2', next ? '1' : '0');
                      } catch {
                        // ignore
                      }
                    },
                  },
                  {
                    id: 'rsi',
                    checked: showRsi,
                    label: 'RSI',
                    sub: state.lang === 'en' ? 'Signal & momentum' : 'Перегрев и сигнал',
                    toggle: () => {
                      const next = !showRsi;
                      setShowRsi(next);
                      try {
                        localStorage.setItem('cryptobomzh_chart_rsi_v2', next ? '1' : '0');
                      } catch {
                        // ignore
                      }
                    },
                  },
                  {
                    id: 'range24',
                    checked: showRange24h,
                    label: state.lang === 'en' ? '24h L–H' : '24ч L–H',
                    sub: state.lang === 'en' ? 'Day price range' : 'Диапазон дня',
                    toggle: () => {
                      const next = !showRange24h;
                      setShowRange24h(next);
                      try {
                        localStorage.setItem('cryptobomzh_chart_range24_v2', next ? '1' : '0');
                      } catch {
                        // ignore
                      }
                    },
                  },
                  ...(onAddPriceAlert
                    ? [
                        {
                          id: 'alerts',
                          checked: showAlertsBtn,
                          label: state.lang === 'en' ? 'Alerts 🔔' : 'Алерты 🔔',
                          sub: state.lang === 'en' ? 'Price triggers' : 'Кнопка на панели',
                          toggle: () => {
                            const next = !showAlertsBtn;
                            setShowAlertsBtn(next);
                            try {
                              localStorage.setItem('cryptobomzh_chart_alerts_v2', next ? '1' : '0');
                            } catch {
                              // ignore
                            }
                          },
                        },
                      ]
                    : []),
                  {
                    id: 'compact',
                    checked: chartCompact,
                    label: state.lang === 'en' ? 'Compact' : 'Компакт',
                    sub: state.lang === 'en' ? 'Lower chart height' : 'Меньше высота',
                    toggle: () => {
                      const next = !chartCompact;
                      setChartCompact(next);
                      try {
                        localStorage.setItem('cryptobomzh_chart_compact_v2', next ? '1' : '0');
                      } catch {
                        // ignore
                      }
                    },
                  },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    role="checkbox"
                    aria-checked={opt.checked}
                    onClick={() => {
                      playSfx?.('toggle');
                      opt.toggle();
                    }}
                    className={`px-2 py-1.5 rounded-lg border text-left flex items-center gap-2 transition active:scale-[0.98] ${
                      opt.checked
                        ? 'bg-gradient-to-b from-slate-200/18 to-slate-400/10 border-sky-300/75 text-slate-50 shadow-[inset_0_1px_0_rgba(255,255,255,0.18)]'
                        : 'bg-[#070a12] border-slate-800/90 text-slate-400 hover:text-slate-200 hover:border-slate-700'
                    }`}
                  >
                    <span
                      className={`w-4 h-4 rounded flex items-center justify-center shrink-0 border transition ${
                        opt.checked
                          ? 'bg-sky-400/25 border-sky-300 text-sky-100'
                          : 'bg-slate-900 border-slate-700 text-transparent'
                      }`}
                    >
                      <Check className="w-3 h-3 stroke-[3]" />
                    </span>
                    <span className="min-w-0 leading-tight">
                      <span className="block text-[11px] font-extrabold truncate">{opt.label}</span>
                      <span className="block text-[9.5px] opacity-75 truncate">{opt.sub}</span>
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Chart Canvas — uninterrupted full-bleed area inside the frame */}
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
            className={`relative w-full transition-all duration-200 select-none ${chartCompact ? 'h-[104px] sm:h-[132px]' : 'h-[152px] sm:h-[208px] lg:h-[236px]'} cursor-crosshair`}
          >
            <canvas ref={canvasRef} className="w-full h-full block" />
          </div>
        </div>

        {/* Clean Single-Row Timeframe Signal & 24h Position Strip (shown only for checked Pro items) */}
        {(showRsi || showRange24h) && !isRookieMarket && (() => {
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
          <div className="pt-1 border-t border-slate-800/75 px-0.5 space-y-1.5">
            <button
              type="button"
              onClick={() => {
                playSfx?.('click');
                setAnalyticsExpanded((v) => !v);
              }}
              className="w-full flex items-center justify-between gap-2 text-[11px] text-left"
            >
              <div className="flex items-center gap-1.5 min-w-0 shrink">
                <span className="px-1 py-[1px] rounded bg-slate-800/90 border border-slate-700/80 text-[9.5px] font-mono-num font-bold text-slate-300 shrink-0 leading-none">
                  {tfBadgeLabel}
                </span>
                {showRsi && (
                  <>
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
                    <span className="shrink-0 text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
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
                  </>
                )}
              </div>

              <div className="flex items-center gap-1 sm:gap-1.5 min-w-0 justify-end font-mono-num shrink-0">
                {showRange24h && (
                  <>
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
                  </>
                )}
                {!analyticsExpanded &&
                  ((whale.isActive && whale.coinId === activeCoin.id) ||
                    (effectiveMarketTab === 'spot' &&
                      effectiveSpotMode === 'market' &&
                      buySpotQty > 0 &&
                      spotImpactSlip >= 0.004)) && (
                    <span
                      className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0"
                      aria-hidden="true"
                    />
                  )}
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
                buySpotQty > 0 &&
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
                    ? 'Near peak | Lock profit'
                    : 'У пика | Фиксируй'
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
                showQuickFixSell = spotPresetFrac !== 1;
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
                shortCue = state.lang === 'en' ? 'Risky | Wait dip' : 'Опасно | Жди откат';
                badgeCls = 'bg-rose-500/15 border-rose-400/40 text-rose-200';
                verdictText =
                  state.lang === 'en'
                    ? `24h High + ${tfBadgeLabel} overbought — risky to chase; better wait or take profit`
                    : `Пик 24ч + перегрев (${tfBadgeLabel}) — покупать поздно, лучше ждать откат или фиксировать`;
                verdictTone = 'text-rose-300';
              } else if (rangePosPct >= 78 && rsiZone === 'oversold') {
                shortBadge = state.lang === 'en' ? `⚠️ High (${rangePosPct}%)` : `⚠️ У пика (${rangePosPct}%)`;
                shortCue = state.lang === 'en' ? 'Micro dip | Risky' : 'Мелкий откат | Риск';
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

              const showCompactVerdictRow = analyticsExpanded;

              return (
                <>
                  {showCompactVerdictRow && (
                    <div className="pt-1 border-t border-slate-800/70 flex items-center justify-between gap-2 text-[11px] leading-snug">
                      <div className="flex items-center gap-1.5 min-w-0 flex-1 overflow-hidden">
                        <span
                          className={`inline-flex items-center px-1.5 py-0.5 rounded-md border text-[10.5px] font-extrabold shrink-0 whitespace-nowrap ${badgeCls}`}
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
                            playSfx?.('click');
                            setSpotPresetFrac(1);
                            setSpotQtyDraft(null);
                          }}
                          className="px-2 py-0.5 rounded-md bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/45 text-[10.5px] font-bold text-emerald-200 shrink-0 transition active:scale-95"
                        >
                          {state.lang === 'en' ? '100% →' : '100% →'}
                        </button>
                      )}
                    </div>
                  )}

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
                    </div>
                  )}
                </>
              );
            })()}
          </div>
          );
        })()}

        {/* Full-Width Stable Mode Tabs: Spot / Futures / Options (only when unified outer bar is not shown) */}
        {!hideInnerModeTabs && (futuresUnlocked || optionsUnlocked) && (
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
          className="w-full grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#070a12] border border-slate-700/80 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]"
        >
          <button
            type="button"
            onClick={() => onSetMarketTab('spot')}
            className={`h-8 px-1.5 rounded-lg border text-[11.5px] sm:text-xs font-extrabold transition flex items-center justify-center gap-1.5 whitespace-nowrap active:scale-[0.98] ${
              effectiveMarketTab === 'spot'
                ? 'bg-pink-500/20 border-pink-400/80 text-pink-50 shadow-[0_0_14px_rgba(236,72,153,0.24),inset_0_1px_0_rgba(255,255,255,0.18)]'
                : 'border-transparent text-slate-300 hover:text-white hover:bg-slate-800/55'
            }`}
          >
            <Briefcase className={`w-3.5 h-3.5 shrink-0 ${effectiveMarketTab === 'spot' ? 'text-pink-300' : 'text-slate-400'}`} />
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
            className={`h-8 px-1.5 rounded-lg border text-[11.5px] sm:text-xs font-extrabold transition flex items-center justify-center gap-1.5 whitespace-nowrap active:scale-[0.98] ${
              effectiveMarketTab === 'futures'
                ? 'bg-indigo-500/22 border-indigo-400/80 text-indigo-50 shadow-[0_0_14px_rgba(99,102,241,0.26),inset_0_1px_0_rgba(255,255,255,0.18)]'
                : futuresUnlocked
                  ? 'border-transparent text-slate-300 hover:text-white hover:bg-slate-800/55'
                  : 'border-transparent text-slate-500 hover:text-slate-300'
            }`}
          >
            {futuresUnlocked ? (
              <Zap className={`w-3.5 h-3.5 shrink-0 ${effectiveMarketTab === 'futures' ? 'text-indigo-300' : 'text-slate-400'}`} />
            ) : (
              <Lock className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
            )}
            <span title={getGlossaryBody('futures', state.lang)}>
              {t.marketTabFutures}
            </span>
            {futuresUnlocked && state.futuresPos && (
              <span className="w-1.5 h-1.5 rounded-full bg-indigo-400 shrink-0" />
            )}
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
            className={`h-8 px-1.5 rounded-lg border text-[11.5px] sm:text-xs font-extrabold transition flex items-center justify-center gap-1.5 whitespace-nowrap active:scale-[0.98] ${
              effectiveMarketTab === 'options'
                ? 'bg-amber-500/22 border-amber-400/80 text-amber-50 shadow-[0_0_14px_rgba(245,158,11,0.24),inset_0_1px_0_rgba(255,255,255,0.18)]'
                : optionsUnlocked
                  ? 'border-transparent text-slate-300 hover:text-white hover:bg-slate-800/55'
                  : 'border-transparent text-slate-500 hover:text-slate-300'
            }`}
          >
            {optionsUnlocked ? (
              <Timer className={`w-3.5 h-3.5 shrink-0 ${effectiveMarketTab === 'options' ? 'text-amber-300' : 'text-slate-400'}`} />
            ) : (
              <Lock className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
            )}
            <span title={getGlossaryBody('options', state.lang)}>
              {t.marketTabOptions}
            </span>
            {optionsUnlocked && state.activeOption && (
              <span className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0" />
            )}
          </button>
        </div>
        )}

        {!tourSandboxActive && (m.lowFocus || m.highStress) && (onOpenConsumablesShop || onSleep) && (
          <div className="rounded-xl bg-amber-950/30 border border-amber-400/40 px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px]">
            <span className="font-semibold text-amber-200 truncate">
              {m.lowFocus && m.highStress
                ? state.lang === 'en'
                  ? '⚡ Low energy | 🧠 High stress'
                  : '⚡ Мало энергии | 🧠 Стресс'
                : m.lowFocus
                  ? state.lang === 'en'
                    ? '⚡ Low energy — wider spread'
                    : '⚡ Мало энергии — шире спред'
                  : state.lang === 'en'
                    ? '🧠 High stress — extra fee'
                    : '🧠 Высокий стресс — доп. комиссия'}
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              {onSleep && !state.sleptToday && state.sleepSecLeft <= 0 && !state.activeSideJob && (
                <button
                  type="button"
                  onClick={onSleep}
                  className="h-7 px-2 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/45 text-sky-100 font-bold whitespace-nowrap transition active:scale-95"
                >
                  {state.lang === 'en' ? '😴 Sleep' : '😴 Сон'}
                </button>
              )}
              {onOpenConsumablesShop && (
                <button
                  type="button"
                  onClick={onOpenConsumablesShop}
                  className="h-7 px-2 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/45 text-emerald-100 font-bold whitespace-nowrap transition active:scale-95"
                >
                  {state.lang === 'en' ? '🍔 Recover' : '🍔 Тонус'}
                </button>
              )}
            </div>
          </div>
        )}

        {effectiveMarketTab === 'futures' ? (
          <Suspense fallback={<div className="min-h-[140px] rounded-xl bg-[#070a12] animate-pulse" />}>
            <MarketFuturesTab
              state={state}
              t={t}
              activeCoin={activeCoin}
              m={m}
              allowedLeverages={allowedLeverages}
              effectiveFutMargin={effectiveFutMargin}
              maxFutMargin={maxFutMargin}
              futPct={futPct}
              futFocusCost={futFocusCost}
              futMarginDraft={futMarginDraft}
              setFutMargin={setFutMargin}
              setFutMarginDraft={setFutMarginDraft}
              showTpSl={showTpSl}
              setShowTpSl={setShowTpSl}
              tpInput={tpInput}
              setTpInput={setTpInput}
              slInput={slInput}
              setSlInput={setSlInput}
              activePos={activePos}
              activePosPnl={activePosPnl}
              activePosRoe={activePosRoe}
              tourSandboxActive={tourSandboxActive}
              onSetLeverage={onSetLeverage}
              onOpenFutures={onOpenFutures}
              onUpdateFuturesTpSl={onUpdateFuturesTpSl}
              onCloseFutures={onCloseFutures}
              onConfirmAllIn={(action) =>
                setConfirm({
                  title: t.confirmAllInTitle,
                  body: t.confirmAllInBody,
                  action,
                })
              }
              playSfx={playSfx}
            />
          </Suspense>
        ) : effectiveMarketTab === 'options' ? (
          <Suspense fallback={<div className="min-h-[140px] rounded-xl bg-[#070a12] animate-pulse" />}>
            <MarketOptionsTab
              state={state}
              t={t}
              coins={coins}
              activeCoin={activeCoin}
              nowMs={propNowMs}
              netWorth={netWorth}
              optDur={optDur}
              optMaxAllowed={optMaxAllowed}
              effectiveOptStake={effectiveOptStake}
              m={m}
              sb={sb}
              tourSandboxActive={tourSandboxActive}
              onSelectCoin={onSelectCoin}
              onOpenOption={onOpenOption}
              onSetOptionStake={onSetOptionStake}
              onSetOptionDuration={onSetOptionDuration}
            />
          </Suspense>
        ) : (
          <div className="space-y-1.5 pt-0.5" data-tour="market-spot-panel">
            {/* Market / Limit Mode Row (Buy & Sell live directly on the dual action buttons below) */}
            {limitOrdersUnlocked && (
              <div className="flex items-center gap-1.5">
                <div className="grid grid-cols-2 gap-0.5 p-0.5 rounded-lg bg-[#070a12] ring-1 ring-slate-800/80 flex-1 min-w-0">
                  <button
                    type="button"
                    onClick={() => {
                      playSfx?.('click');
                      setSpotOrderMode('market');
                      onSpotOrderModeChange?.('market');
                    }}
                    className={`h-7 px-2 rounded-md text-[11px] transition whitespace-nowrap ${
                      effectiveSpotMode === 'market'
                        ? 'bg-gradient-to-b from-slate-200/20 to-slate-400/10 text-slate-50 font-bold ring-1 ring-sky-300/75 shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_0_10px_rgba(125,211,252,0.16)]'
                        : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/50 font-semibold'
                    }`}
                  >
                    {t.spotModeMarket}
                  </button>
                  <button
                    type="button"
                    data-tour="market-mode"
                    onClick={() => {
                      playSfx?.('click');
                      setSpotOrderMode('limit');
                      onSpotOrderModeChange?.('limit');
                    }}
                    className={`h-7 px-2 rounded-md text-[11px] font-mono-num transition whitespace-nowrap ${
                      effectiveSpotMode === 'limit'
                        ? 'bg-gradient-to-b from-slate-200/20 to-slate-400/10 text-slate-50 font-bold ring-1 ring-sky-300/75 shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_0_10px_rgba(125,211,252,0.16)]'
                        : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/50 font-semibold'
                    }`}
                  >
                    {state.lang === 'en' ? 'Limit' : 'Лимит'} {state.spotLimitOrders.length}/{maxLimitOrders}
                  </button>
                </div>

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
                  buttonClassName="w-8 h-8 rounded-lg bg-slate-900/60 hover:bg-slate-800 text-slate-400 hover:text-white flex items-center justify-center shrink-0 transition"
                />
              </div>
            )}

            {/* Clean Custom Amount Input with Proportional $ / Coin Unit Switcher */}
            <div className="flex items-center gap-1.5">
              <div className="flex items-center gap-2 h-10 flex-1 min-w-0 rounded-xl bg-[#070a12] border border-slate-700/90 pl-3 pr-1 focus-within:border-sky-300/75 transition-colors">
                {spotInputUnit === 'usd' && (
                  <span className="text-xs font-extrabold text-slate-300 shrink-0 pointer-events-none">$</span>
                )}
                <input
                  type="text"
                  inputMode="decimal"
                  value={
                    spotQtyDraft !== null
                      ? spotQtyDraft
                      : spotPresetFrac !== null
                        ? ''
                        : spotQty > 0
                          ? String(spotQty)
                          : ''
                  }
                  placeholder={
                    spotPresetFrac !== null
                      ? state.lang === 'en'
                        ? `${Math.round(spotPresetFrac * 100)}% preset | or type ${spotInputUnit === 'usd' ? '$' : activeCoin.name}`
                        : `Пресет ${Math.round(spotPresetFrac * 100)}% | или введи ${spotInputUnit === 'usd' ? '$' : activeCoin.name}`
                      : '0'
                  }
                  onFocus={() => {
                    if (spotPresetFrac !== null) {
                      setSpotQtyDraft('');
                    } else {
                      setSpotQtyDraft(spotQty > 0 ? String(spotQty) : '');
                    }
                  }}
                  onChange={(e) => {
                    const raw = e.target.value.replace(',', '.');
                    if (raw === '' || /^\d*\.?\d*$/.test(raw)) {
                      setSpotPresetFrac(null);
                      setSpotQtyDraft(raw);
                      setSpotQty(Math.max(0, Number(raw) || 0));
                    }
                  }}
                  onBlur={() => {
                    if (spotQtyDraft === '' && spotPresetFrac === null && spotQty <= 0) {
                      setSpotPresetFrac(0.25);
                    }
                    setSpotQtyDraft(null);
                  }}
                  aria-label={t.spotBuyTab}
                  className="flex-1 min-w-0 bg-transparent text-xs sm:text-sm font-bold text-white placeholder:text-slate-500 placeholder:font-medium focus:outline-none font-mono-num"
                />
                <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-900/95 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      playSfx?.('click');
                      if (spotInputUnit !== 'usd') {
                        if (spotPresetFrac === null && spotQty > 0 && activeCoin.price > 0) {
                          setSpotQty(Number((spotQty * activeCoin.price).toFixed(2)));
                        }
                        setSpotInputUnit('usd');
                        setSpotQtyDraft(null);
                      }
                    }}
                    className={`h-7 min-w-[34px] px-2.5 rounded-md text-[11px] font-extrabold font-mono-num flex items-center justify-center transition active:scale-95 ${
                      spotInputUnit === 'usd'
                        ? 'bg-gradient-to-b from-slate-200/20 to-slate-400/10 text-slate-50 ring-1 ring-sky-300/75 shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_0_8px_rgba(125,211,252,0.14)]'
                        : 'text-slate-400 hover:text-slate-100'
                    }`}
                  >
                    $
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      playSfx?.('click');
                      if (spotInputUnit !== 'coin') {
                        if (spotPresetFrac === null && spotQty > 0 && activeCoin.price > 0) {
                          setSpotQty(Number((spotQty / activeCoin.price).toFixed(6)));
                        }
                        setSpotInputUnit('coin');
                        setSpotQtyDraft(null);
                      }
                    }}
                    className={`h-7 min-w-[46px] px-2.5 rounded-md text-[11px] font-extrabold font-mono-num flex items-center justify-center transition active:scale-95 ${
                      spotInputUnit === 'coin'
                        ? 'bg-gradient-to-b from-slate-200/20 to-slate-400/10 text-slate-50 ring-1 ring-sky-300/75 shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_0_8px_rgba(125,211,252,0.14)]'
                        : 'text-slate-400 hover:text-slate-100'
                    }`}
                  >
                    {activeCoin.name}
                  </button>
                </div>
              </div>
              {!limitOrdersUnlocked && (
                <InfoNotePopover
                  title={state.lang === 'en' ? '💱 Spot Trading' : '💱 Спот-торговля'}
                  body={
                    state.lang === 'en'
                      ? `Direct coin buy/sell with no liquidation. Current liquid depth is ${formatUsd(spotLiquidDepthUsd, 0)} — bigger orders add slippage.`
                      : `Покупка и продажа монет без риска ликвидации. Глубина стакана сейчас ${formatUsd(spotLiquidDepthUsd, 0)} — ордера крупнее дают проскальзывание.`
                  }
                  tip={
                    state.lang === 'en'
                      ? `Current spot fee: ${(spotFeeRate * 100).toFixed(2)}% (lowered by upgrades, P2P trust, and clan buffs).`
                      : `Комиссия спота сейчас: ${(spotFeeRate * 100).toFixed(2)}% (снижается апгрейдами, доверием P2P и бафами клана).`
                  }
                  ariaLabel={state.lang === 'en' ? 'Spot trading details' : 'Подробнее о споте'}
                  tone="emerald"
                  buttonClassName="w-9 h-10 rounded-lg bg-slate-900/60 hover:bg-slate-800 text-slate-400 hover:text-white flex items-center justify-center shrink-0 transition"
                />
              )}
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

            {/* Quick 25/50/75/100% Presets (single recessed borderless tray) */}
            <div
              className="grid grid-cols-4 gap-0.5 p-0.5 rounded-lg bg-[#070a12] ring-1 ring-slate-800/80"
              data-tour="market-pct"
            >
              {[0.25, 0.5, 0.75, 1].map((frac) => {
                const isSelected = spotPresetFrac === frac;
                return (
                  <button
                    key={frac}
                    type="button"
                    onClick={() => {
                      playSfx?.('click');
                      setSpotPresetFrac(frac);
                      setSpotQtyDraft(null);
                    }}
                    className={`h-7 rounded-md text-[11px] font-mono-num transition active:scale-95 ${
                      isSelected
                        ? 'bg-gradient-to-b from-slate-200/20 to-slate-400/10 text-slate-50 font-bold ring-1 ring-sky-300/75 shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_0_10px_rgba(125,211,252,0.16)]'
                        : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/50 font-semibold'
                    }`}
                  >
                    {frac === 1 ? '100%' : `${frac * 100}%`}
                  </button>
                );
              })}
            </div>

            {/* High-Contrast Execution Summary Bar: Entry, Exchange Fee, Spread & Energy */}
            <div className="space-y-1 pt-0.5">
              <div className="rounded-xl bg-[#070a12] border border-slate-800/90 px-2.5 py-1.5 text-[11px] font-mono-num">
                <div className="flex items-center justify-between gap-2 min-w-0">
                  <div className="flex items-center gap-2 min-w-0 truncate">
                    {effectiveSpotMode === 'market' && buySpotQty > 0 ? (
                      <span className="inline-flex items-center gap-1 whitespace-nowrap">
                        <span className="text-slate-400 font-semibold">
                          {state.lang === 'en' ? 'Entry' : 'Вход'}
                        </span>
                        <strong className="text-white font-extrabold">
                          ~{formatUsdUnit(effectiveBuyPrice)}
                        </strong>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 whitespace-nowrap">
                        <span className="text-slate-400 font-semibold">
                          {state.lang === 'en' ? 'Fee' : 'Комиссия'}
                        </span>
                        <strong className="text-amber-200 font-extrabold">
                          {(spotFeeRate * 100).toFixed(2)}%
                        </strong>
                      </span>
                    )}
                  </div>
                  <div className="shrink-0 inline-flex items-center gap-1.5 whitespace-nowrap">
                    <span className="text-emerald-300 font-extrabold inline-flex items-center gap-0.5">
                      <span>{state.lang === 'en' ? 'Buy' : 'Куп.'}</span>
                      <EnergyIcon className="w-3 h-3 shrink-0" />
                      <span>-{spotBuyFocusCost}</span>
                    </span>
                    <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
                    <span className="text-slate-200 font-bold inline-flex items-center gap-0.5">
                      <span>{state.lang === 'en' ? 'Sell' : 'Прод.'}</span>
                      <span>{spotSellFocusCost > 0 ? `-${spotSellFocusCost}⚡` : '0⚡'}</span>
                    </span>
                  </div>
                </div>
                {effectiveSpotMode === 'market' && (buySpotQty > 0 || totalMarketSlip > 0.0005) && (
                  <div className="flex items-center justify-between gap-2 pt-1 mt-1 border-t border-slate-800/70">
                    {buySpotQty > 0 ? (
                      <span className="inline-flex items-center gap-1 whitespace-nowrap">
                        <span className="text-slate-400 font-semibold">
                          {state.lang === 'en' ? 'Fee' : 'Комиссия'}
                        </span>
                        <strong className="text-amber-200 font-extrabold">
                          {(spotFeeRate * 100).toFixed(2)}%
                        </strong>
                      </span>
                    ) : (
                      <span />
                    )}
                    {totalMarketSlip > 0.0005 && (
                      <span
                        className={`inline-flex items-center gap-1 whitespace-nowrap font-extrabold ${
                          totalMarketSlip >= 0.004 || m.spotSlipRate > 0
                            ? 'text-amber-300'
                            : 'text-slate-300'
                        }`}
                      >
                        <span>
                          {state.lang === 'en' ? 'Spread' : 'Спред'} +{(totalMarketSlip * 100).toFixed(1)}%
                        </span>
                        {m.spotSlipRate > 0 && (
                          <span className="inline-flex items-center gap-1">
                            <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
                            <span>{state.lang === 'en' ? 'Fatigue' : 'Устал.'}</span>
                          </span>
                        )}
                      </span>
                    )}
                  </div>
                )}
              </div>
              {effectiveSpotMode === 'market' && state.stats.tradesCount < 5 && (
                <div className="px-0.5 text-[10px] text-slate-400/90 leading-snug">
                  {state.lang === 'en'
                    ? 'Tip: Entry price is slightly above market due to exchange fee & spread.'
                    : 'Подсказка: цена входа чуть выше курса из-за комиссии биржи и спреда — это норма.'}
                </div>
              )}

              <div
                data-tour="market-confirm"
                className={tourSandboxActive ? 'grid grid-cols-2 gap-2 pt-0.5' : 'hidden lg:grid grid-cols-2 gap-2 pt-0.5'}
              >
                <button
                  type="button"
                  disabled={spotCooldownLeftSec > 0 || (!tourSandboxActive && buySpotQty <= 0)}
                  onClick={() => submitSpotOrder('buy')}
                  className={`h-11 px-2 rounded-xl border transition active:scale-[0.98] shadow-md active:shadow-inner flex flex-col items-center justify-center leading-tight font-mono-num disabled:opacity-45 disabled:cursor-not-allowed ${
                    spotCooldownLeftSec > 0
                      ? 'bg-slate-800 border-slate-700 text-slate-300'
                      : effectiveSpotMode === 'limit'
                        ? 'bg-sky-600 hover:bg-sky-500 border-sky-400 text-white shadow-sky-950/40'
                        : 'bg-emerald-600 hover:bg-emerald-500 border-emerald-400 text-white shadow-emerald-950/40'
                  }`}
                >
                  <span className="text-xs font-extrabold whitespace-nowrap">
                    {spotCooldownLeftSec > 0
                      ? `⏳ ${spotCooldownLeftSec}${state.lang === 'en' ? 's' : 'с'}`
                      : `${
                          effectiveSpotMode === 'limit'
                            ? state.lang === 'en'
                              ? 'Limit Buy'
                              : 'Лимит Купить'
                            : state.lang === 'en'
                              ? 'Buy'
                              : 'Купить'
                        }${
                          buySpotQty > 0
                            ? ` | ${formatUsd(spotBuyEstUsd, spotBuyEstUsd >= 100 ? 0 : 2)}`
                            : ''
                        }`}
                  </span>
                  {buySpotQty > 0 && spotCooldownLeftSec <= 0 && (
                    <span className="text-[10px] text-white/85 font-bold truncate max-w-full">
                      +{formatCoinQty(buySpotQty, activeCoin.id)} {activeCoin.name}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  disabled={spotCooldownLeftSec > 0 || (!tourSandboxActive && sellSpotQty <= 0)}
                  onClick={() => submitSpotOrder('sell')}
                  className={`h-11 px-2 rounded-xl border transition active:scale-[0.98] shadow-md active:shadow-inner flex flex-col items-center justify-center leading-tight font-mono-num disabled:opacity-40 disabled:cursor-not-allowed ${
                    spotCooldownLeftSec > 0
                      ? 'bg-slate-800 border-slate-700 text-slate-300'
                      : 'bg-rose-600 hover:bg-rose-500 border-rose-400 text-white shadow-rose-950/40'
                  }`}
                >
                  <span className="text-xs font-extrabold whitespace-nowrap">
                    {spotCooldownLeftSec > 0
                      ? `⏳ ${spotCooldownLeftSec}${state.lang === 'en' ? 's' : 'с'}`
                      : `${
                          effectiveSpotMode === 'limit'
                            ? state.lang === 'en'
                              ? 'Limit Sell'
                              : 'Лимит Продать'
                            : state.lang === 'en'
                              ? 'Sell'
                              : 'Продать'
                        }${
                          sellSpotQty > 0
                            ? ` | +${formatUsd(spotSellEstUsd, spotSellEstUsd >= 100 ? 0 : 2)}`
                            : ''
                        }`}
                  </span>
                  {sellSpotQty > 0 && spotCooldownLeftSec <= 0 && (
                    <span className="text-[10px] text-white/85 font-bold truncate max-w-full">
                      {formatCoinQty(sellSpotQty, activeCoin.id)} {activeCoin.name}
                      {spotSellEstPnl !== null
                        ? ` | ${spotSellEstPnl >= 0 ? '+' : ''}${formatUsd(
                            spotSellEstPnl,
                            Math.abs(spotSellEstPnl) >= 100 ? 0 : 2
                          )}`
                        : ''}
                    </span>
                  )}
                </button>
              </div>
            </div>

            {!isRookieMarket && heldQty > 0 && Boolean(state.upgrades.terminal_v3) && onSetSpotProtection && (
              <SpotProtectionBox
                coin={activeCoin}
                lang={state.lang}
                hasTerminalV3={true}
                heldQty={heldQty}
                avgEntry={avgEntry}
                protection={state.spotProtections?.[activeCoin.id]}
                onSaveProtection={onSetSpotProtection}
                onOpenShopUpgrades={onOpenShopUpgrades}
              />
            )}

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

      {/* Collapsible News + Whale Strip (positioned below chart & order terminal so trading controls fit without scrolling) */}
      {(state.stats.tradesCount > 0 || state.tutorialDone || whale.isActive) && (
      <div className="rounded-xl bg-[#0c101b] border border-slate-800/90 px-2.5 py-1.5 space-y-1">
        <div className="flex items-center justify-between gap-1.5">
          <button
            type="button"
            onClick={() => {
              playSfx?.('click');
              setIsNewsExpanded((v) => !v);
            }}
            className="flex items-center gap-1.5 min-w-0 flex-1 text-left"
          >
            <Newspaper className="w-3.5 h-3.5 text-amber-300 shrink-0" />
            <p className="text-[11px] sm:text-xs font-semibold text-slate-100 leading-tight truncate">
              {state.lang === 'en' ? currentNews.en : currentNews.ru}
            </p>
            <NewsStatusBadge fallbackSecLeft={state.newsSecLeft} lang={state.lang} />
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
                  ? '1.8x swings & stop-hunts | go light on leverage'
                  : 'Волатильность ×1.8 и ложные шипы | осторожнее с плечами'}
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <WhaleCountdownBadge propNowMs={propNowMs} />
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
                    playSfx?.('click');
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

      {/* Idle 15-Minute Trading ROI Sprint Ribbon placed cleanly below main terminal */}
      {!isRookieMarket &&
        !state.tradingChallenge &&
        onStartTradingChallenge &&
        onClaimTradingChallenge && (
          <TradingChallengeBar
            state={state}
            netWorth={netWorth}
            selectedCoin={activeCoin.id}
            onSelectCoin={onSelectCoin}
            onStartChallenge={onStartTradingChallenge}
            onClaimChallenge={onClaimTradingChallenge}
          />
        )}

      {/* Compact bottom Trade History strip */}
      <MarketTradeJournal
        lang={state.lang}
        isRookieMarket={isRookieMarket}
        tradeHistory={state.tradeHistory}
        hasClan={hasClan}
        onShareTrade={onShareTrade}
        playSfx={playSfx}
      />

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

      {/* Overlay Coin Picker Modal (20 Coins) — lazy-loaded on open */}
      {coinPickerOpen && (
        <Suspense fallback={null}>
          <CoinPickerSheet
            open={coinPickerOpen}
            lang={state.lang}
            coins={coins}
            selectedCoin={state.selectedCoin}
            holdings={state.holdings}
            marketStats={marketStats}
            whale={whale}
            nowMs={propNowMs}
            onSelectCoin={onSelectCoin}
            onClose={() => setCoinPickerOpen(false)}
          />
        </Suspense>
      )}

      {/* Beginner-Friendly Mentor Guide Modal — lazy-loaded on open */}
      {marketGuideOpen && (
        <Suspense fallback={null}>
          <MarketGuideModal
            open={marketGuideOpen}
            lang={state.lang}
            newsCost={newsCost}
            onClose={() => setMarketGuideOpen(false)}
            playSfx={playSfx}
          />
        </Suspense>
      )}

      {/* Sticky Mobile Bottom Trade Action Dock (always reachable under the thumb without scrolling) */}
      {showMobileStickyDock && (
        <div className="lg:hidden fixed inset-x-0 z-30 mobile-sticky-above-nav bg-[#070910]/96 backdrop-blur-md border-t border-slate-800/90 shadow-[0_-6px_22px_rgba(0,0,0,0.65)]">
          <div className="max-w-3xl mx-auto px-2.5 py-2">
            {effectiveMarketTab === 'spot' ? (
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={spotCooldownLeftSec > 0 || buySpotQty <= 0}
                  onClick={() => submitSpotOrder('buy')}
                  className={`h-12 px-2 rounded-xl border transition active:scale-[0.98] shadow-md active:shadow-inner flex flex-col items-center justify-center leading-tight font-mono-num disabled:opacity-45 disabled:cursor-not-allowed ${
                    spotCooldownLeftSec > 0
                      ? 'bg-slate-800 border-slate-700 text-slate-300'
                      : effectiveSpotMode === 'limit'
                        ? 'bg-sky-600 hover:bg-sky-500 border-sky-400 text-white shadow-sky-950/40'
                        : 'bg-emerald-600 hover:bg-emerald-500 border-emerald-400 text-white shadow-emerald-950/40'
                  }`}
                >
                  <span className="text-xs font-extrabold whitespace-nowrap">
                    {spotCooldownLeftSec > 0
                      ? `⏳ ${spotCooldownLeftSec}${state.lang === 'en' ? 's' : 'с'}`
                      : `${
                          effectiveSpotMode === 'limit'
                            ? state.lang === 'en'
                              ? 'Limit Buy'
                              : 'Лимит Купить'
                            : state.lang === 'en'
                              ? 'Buy'
                              : 'Купить'
                        }${
                          buySpotQty > 0
                            ? ` | ${formatUsd(spotBuyEstUsd, spotBuyEstUsd >= 100 ? 0 : 2)}`
                            : ''
                        }`}
                  </span>
                  {buySpotQty > 0 && spotCooldownLeftSec <= 0 && (
                    <span className="text-[10px] text-white/85 font-bold truncate max-w-full">
                      +{formatCoinQty(buySpotQty, activeCoin.id)} {activeCoin.name}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  disabled={spotCooldownLeftSec > 0 || sellSpotQty <= 0}
                  onClick={() => submitSpotOrder('sell')}
                  className={`h-12 px-2 rounded-xl border transition active:scale-[0.98] shadow-md active:shadow-inner flex flex-col items-center justify-center leading-tight font-mono-num disabled:opacity-40 disabled:cursor-not-allowed ${
                    spotCooldownLeftSec > 0
                      ? 'bg-slate-800 border-slate-700 text-slate-300'
                      : 'bg-rose-600 hover:bg-rose-500 border-rose-400 text-white shadow-rose-950/40'
                  }`}
                >
                  <span className="text-xs font-extrabold whitespace-nowrap">
                    {spotCooldownLeftSec > 0
                      ? `⏳ ${spotCooldownLeftSec}${state.lang === 'en' ? 's' : 'с'}`
                      : `${
                          effectiveSpotMode === 'limit'
                            ? state.lang === 'en'
                              ? 'Limit Sell'
                              : 'Лимит Продать'
                            : state.lang === 'en'
                              ? 'Sell'
                              : 'Продать'
                        }${
                          sellSpotQty > 0
                            ? ` | +${formatUsd(spotSellEstUsd, spotSellEstUsd >= 100 ? 0 : 2)}`
                            : ''
                        }`}
                  </span>
                  {sellSpotQty > 0 && spotCooldownLeftSec <= 0 && (
                    <span className="text-[10px] text-white/85 font-bold truncate max-w-full">
                      {formatCoinQty(sellSpotQty, activeCoin.id)} {activeCoin.name}
                      {spotSellEstPnl !== null
                        ? ` | ${spotSellEstPnl >= 0 ? '+' : ''}${formatUsd(
                            spotSellEstPnl,
                            Math.abs(spotSellEstPnl) >= 100 ? 0 : 2
                          )}`
                        : ''}
                    </span>
                  )}
                </button>
              </div>
            ) : effectiveMarketTab === 'futures' ? (
              activePos ? (
                <div className="flex items-center justify-between gap-2 h-11 px-2.5 rounded-xl bg-[#0c101b] border border-indigo-500/45">
                  <div className="min-w-0 flex items-center gap-2">
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-extrabold shrink-0 ${
                        activePos.side === 'long'
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
                          : 'bg-rose-500/20 text-rose-300 border border-rose-400/40'
                      }`}
                    >
                      {activePos.side === 'long' ? 'LONG' : 'SHORT'} x{activePos.leverage}
                    </span>
                    <div className="min-w-0 font-mono-num leading-tight">
                      <div className="text-[11px] font-extrabold text-white truncate">{activePos.coinId}</div>
                      <div
                        className={`text-[11px] font-extrabold truncate ${
                          activePosPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {activePosPnl >= 0 ? '+' : ''}
                        {formatUsd(activePosPnl)} ({activePosRoe >= 0 ? '+' : ''}
                        {activePosRoe.toFixed(1)}%)
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onCloseFutures}
                    className="h-9 px-3.5 rounded-lg bg-amber-500/25 hover:bg-amber-500/35 border border-amber-400/60 text-amber-100 text-xs font-extrabold whitespace-nowrap shrink-0 active:scale-95 transition"
                  >
                    {state.lang === 'en' ? 'Close' : 'Закрыть'}
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2">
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
                    className="h-11 rounded-xl bg-emerald-600 hover:bg-emerald-500 border border-emerald-400 text-white shadow-md shadow-emerald-950/40 transition active:scale-95 active:shadow-inner flex items-center justify-center gap-1.5 font-mono-num px-2"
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
                    className="h-11 rounded-xl bg-rose-600 hover:bg-rose-500 border border-rose-400 text-white shadow-md shadow-rose-950/40 transition active:scale-95 active:shadow-inner flex items-center justify-center gap-1.5 font-mono-num px-2"
                  >
                    <span className="text-xs font-extrabold">{t.openShort}</span>
                    <span className="text-[11px] text-rose-100 font-bold">
                      {formatUsd(effectiveFutMargin, Number.isInteger(effectiveFutMargin) ? 0 : 2)}
                    </span>
                  </button>
                </div>
              )
            ) : state.activeOption ? (
              (() => {
                const ao = state.activeOption;
                const oc = coins.find((c) => c.id === ao.coinId) || activeCoin;
                const winning =
                  ao.direction === 'up' ? oc.price > ao.strikePrice : oc.price < ao.strikePrice;
                const isTie = oc.price === ao.strikePrice;
                return (
                  <div
                    className={`flex items-center justify-between gap-2 h-11 px-3 rounded-xl bg-[#0c101b] border font-mono-num ${
                      isTie
                        ? 'border-amber-400/50'
                        : winning
                          ? 'border-emerald-400/50'
                          : 'border-rose-400/50'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 min-w-0 text-xs font-extrabold">
                      <span className={ao.direction === 'up' ? 'text-emerald-300' : 'text-rose-300'}>
                        {ao.direction === 'up' ? '▲' : '▼'} {ao.coinId}
                      </span>
                      <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
                      <span className={isTie ? 'text-amber-300' : winning ? 'text-emerald-400' : 'text-rose-400'}>
                        {isTie
                          ? state.lang === 'en'
                            ? 'PUSH'
                            : 'НИЧЬЯ'
                          : winning
                            ? `+${formatUsd(ao.stake * (ao.payoutMult - 1))}`
                            : `-${formatUsd(ao.stake)}`}
                      </span>
                    </div>
                    <ActiveOptionCountdownBadge expiresAtMs={ao.expiresAtMs} propNowMs={propNowMs} />
                  </div>
                );
              })()
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={optMaxAllowed < BALANCE.options.minStake}
                  onClick={() => onOpenOption(activeCoin.id, 'up', optDur, effectiveOptStake)}
                  className="h-11 rounded-xl bg-emerald-600 hover:bg-emerald-500 border border-emerald-400 text-white shadow-md shadow-emerald-950/40 transition flex items-center justify-center gap-1.5 font-mono-num px-2 active:scale-95 active:shadow-inner disabled:opacity-45"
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
                  onClick={() => onOpenOption(activeCoin.id, 'down', optDur, effectiveOptStake)}
                  className="h-11 rounded-xl bg-rose-600 hover:bg-rose-500 border border-rose-400 text-white shadow-md shadow-rose-950/40 transition flex items-center justify-center gap-1.5 font-mono-num px-2 active:scale-95 active:shadow-inner disabled:opacity-45"
                >
                  <ArrowDown className="w-4 h-4 text-rose-200 shrink-0" />
                  <span className="text-xs font-extrabold">
                    {state.lang === 'en' ? 'LOWER' : 'НИЖЕ'}
                  </span>
                  <span className="text-[11px] text-rose-100 font-bold">{formatUsd(effectiveOptStake, 0)}</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export const MarketPanel = React.memo(MarketPanelInner, (prev, next) => {
  if (
    prev.coins !== next.coins ||
    prev.nowMs !== next.nowMs ||
    prev.priceTickSeq !== next.priceTickSeq ||
    prev.marketStats !== next.marketStats ||
    prev.futuresUnlocked !== next.futuresUnlocked ||
    prev.limitOrdersUnlocked !== next.limitOrdersUnlocked ||
    prev.optionsUnlocked !== next.optionsUnlocked ||
    prev.hideInnerModeTabs !== next.hideInnerModeTabs ||
    prev.hasClan !== next.hasClan ||
    prev.tourSandboxActive !== next.tourSandboxActive ||
    prev.priceAlerts !== next.priceAlerts ||
    prev.requestedSpotMode !== next.requestedSpotMode ||
    prev.requestedTpSl !== next.requestedTpSl ||
    prev.requestedMarketGuide !== next.requestedMarketGuide
  ) {
    return false;
  }
  const a = prev.state;
  const b = next.state;
  if (a === b) return true;
  return (
    a.lang === b.lang &&
    a.selectedCoin === b.selectedCoin &&
    a.marketTradeTab === b.marketTradeTab &&
    a.chartStyle === b.chartStyle &&
    a.balance === b.balance &&
    a.day === b.day &&
    Math.round(a.focus) === Math.round(b.focus) &&
    Math.round(a.stress) === Math.round(b.stress) &&
    a.sleptToday === b.sleptToday &&
    a.sleepSecLeft === b.sleepSecLeft &&
    Boolean(a.activeSideJob) === Boolean(b.activeSideJob) &&
    a.p2pTrust === b.p2pTrust &&
    a.leverage === b.leverage &&
    a.housingId === b.housingId &&
    a.carId === b.carId &&
    a.clothingId === b.clothingId &&
    a.ownedClothingIds === b.ownedClothingIds &&
    a.upgrades === b.upgrades &&
    a.clanUpgrades === b.clanUpgrades &&
    a.customSyndicate === b.customSyndicate &&
    a.syndicateId === b.syndicateId &&
    a.donate === b.donate &&
    a.holdings === b.holdings &&
    a.avgEntryPrices === b.avgEntryPrices &&
    a.spotLimitOrders === b.spotLimitOrders &&
    a.spotProtections === b.spotProtections &&
    a.futuresPos === b.futuresPos &&
    a.activeOption === b.activeOption &&
    a.optionDurationSec === b.optionDurationSec &&
    a.optionStakeAmount === b.optionStakeAmount &&
    a.lastSpotTradeAtMs === b.lastSpotTradeAtMs &&
    a.newsIndex === b.newsIndex &&
    a.newsAnalyzedIds === b.newsAnalyzedIds &&
    a.newsHistory === b.newsHistory &&
    a.tradeHistory === b.tradeHistory &&
    a.tradingChallenge === b.tradingChallenge &&
    a.tutorialDone === b.tutorialDone &&
    a.stats === b.stats
  );
});
