import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CandlestickChart,
  TrendingUp,
  TrendingDown,
  Minus,
  ChevronDown,
  ArrowUp,
  ArrowDown,
  Bell,
  BellRing,
  Check,
  SlidersHorizontal,
} from 'lucide-react';
import type { PriceAlert } from '../../utils/priceAlerts';
import {
  drawMarketChart,
  type ChartTradeMarker,
  type MarketChartScale,
} from './marketChartDraw';
import { I18N } from '../../data/gameData';
import { CoinIcon } from '../CoinIcon';
import { PriceAlertPopover } from './PriceAlertPopover';
import { MarketActionVerdict } from './MarketActionVerdict';
import { buildCandleBuckets, CANDLE_TICKS, type CandlePoint } from '../../core/world';
import type { ChartTimeframe, CoinMarketStats } from '../../core/marketFeed';
import { fetchMarketCandles } from '../../utils/api/billingMarketApi';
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
} from '../../utils/technicalIndicators';
import type { SoundKind } from '../../utils/soundFx';
import type {
  ChartStyle,
  Coin,
  CoinId,
  GameState,
  MarketTradeTab,
  SpotLimitOrder,
  SpotOrderMode,
  WhaleWaveState,
} from '../../types/game';
import {
  formatCoinQty,
  formatUsd,
  formatUsdUnit,
} from '../../utils/gameEngine';

export interface MarketChartSectionProps {
  state: GameState;
  coins: Coin[];
  activeCoin: Coin;
  nowMs: number;
  priceTickSeq: number;
  marketStats?: Partial<Record<CoinId, CoinMarketStats>>;
  whale: WhaleWaveState;
  isRookieMarket: boolean;
  tourSandboxActive: boolean;
  pctChange: number;
  heldQty: number;
  avgEntry?: number;
  unrealizedUsd: number | null;
  unrealizedPct: number | null;
  activeCoinLimits: SpotLimitOrder[];
  effectiveMarketTab: MarketTradeTab;
  effectiveSpotMode: SpotOrderMode;
  buySpotQty: number;
  spotImpactSlip: number;
  spotFeeRate: number;
  heldSellSlipRate: number;
  netWorth: number;
  spotPresetFrac: number | null;
  priceAlerts: PriceAlert[];
  onSelectCoin: (id: CoinId) => void;
  onSetChartStyle: (style: ChartStyle) => void;
  onOpenCoinPicker: () => void;
  onAddPriceAlert?: (coinId: CoinId, targetPrice: number) => void;
  onRemovePriceAlert?: (alertId: string) => void;
  onQuickSellAll: () => void;
  playSfx?: (kind: SoundKind) => void;
}

export const MarketChartSection: React.FC<MarketChartSectionProps> = ({
  state,
  coins,
  activeCoin,
  nowMs,
  priceTickSeq,
  marketStats,
  whale,
  isRookieMarket,
  tourSandboxActive,
  pctChange,
  heldQty,
  avgEntry,
  unrealizedUsd,
  unrealizedPct,
  activeCoinLimits,
  effectiveMarketTab,
  effectiveSpotMode,
  buySpotQty,
  spotImpactSlip,
  spotFeeRate,
  heldSellSlipRate,
  netWorth,
  spotPresetFrac,
  priceAlerts,
  onSelectCoin,
  onSetChartStyle,
  onOpenCoinPicker,
  onAddPriceAlert,
  onRemovePriceAlert,
  onQuickSellAll,
  playSfx,
}) => {
  const t = I18N[state.lang];
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const chartScaleRef = useRef<MarketChartScale | null>(null);
  const fallbackBucketAnchorsRef = useRef<Record<string, number>>({});
  const prevSignalByTfRef = useRef<
    Record<string, { rsiZone: RsiZone; trendKind: MarketTrendSignalKind }>
  >({});
  const lastTradeHeadIdRef = useRef<string | null>(state.tradeHistory[0]?.id ?? null);
  const tradeSeenAtRef = useRef<Record<string, number>>({});
  const [chartTradePop, setChartTradePop] = useState<{
    id: string;
    label: string;
    tone: 'emerald' | 'rose' | 'sky';
  } | null>(null);
  const [inspectNormX, setInspectNormX] = useState<number | null>(null);
  const [alertPopoverOpen, setAlertPopoverOpen] = useState(false);
  const [alertTargetInput, setAlertTargetInput] = useState('');
  const [analyticsExpanded, setAnalyticsExpanded] = useState(false);
  const [themeRev, setThemeRev] = useState(0);

  useEffect(() => {
    if (typeof MutationObserver === 'undefined' || typeof document === 'undefined') return;
    const obs = new MutationObserver(() => setThemeRev((r) => r + 1));
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-ui-theme'] });
    return () => obs.disconnect();
  }, []);

  const [chartCompact, setChartCompact] = useState(() => {
    try {
      return localStorage.getItem('cryptobomzh_chart_compact_v2') === '1';
    } catch {
      return false;
    }
  });
  const [proChartToolsOpen, setProChartToolsOpen] = useState(false);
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
  const [, setTfLoading] = useState(false);

  const activeProCount =
    (showEma ? 1 : 0) +
    (showRsi ? 1 : 0) +
    (showRange24h ? 1 : 0) +
    (showAlertsBtn ? 1 : 0) +
    (chartCompact ? 1 : 0);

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

  // Detect newly landed trade for activeCoin to spawn a crisp floating pop on the chart
  useEffect(() => {
    const head = state.tradeHistory[0];
    if (!head) return;
    if (head.id === lastTradeHeadIdRef.current) return;
    lastTradeHeadIdRef.current = head.id;
    const nowTs = Date.now();
    if (!tradeSeenAtRef.current[head.id]) {
      tradeSeenAtRef.current[head.id] = nowTs;
    }
    if (head.coinId !== activeCoin.id) return;

    const hasPnl = typeof head.pnlUsd === 'number' && Math.abs(head.pnlUsd) >= 0.01;
    let label: string;
    let tone: 'emerald' | 'rose' | 'sky';
    if (hasPnl) {
      const pnl = head.pnlUsd as number;
      const sign = pnl >= 0 ? '+' : '-';
      label = `${sign}${formatUsd(Math.abs(pnl))}`;
      tone = pnl >= 0 ? 'emerald' : 'rose';
    } else {
      const verb =
        head.side === 'buy'
          ? 'BUY'
          : head.side === 'sell'
            ? 'SELL'
            : head.side.toUpperCase();
      label = `${verb} ${head.coinId}`;
      tone = head.side === 'buy' || head.side === 'long' ? 'emerald' : 'sky';
    }
    setChartTradePop({ id: head.id, label, tone });
    const timer = window.setTimeout(() => {
      setChartTradePop((cur) => (cur?.id === head.id ? null : cur));
    }, 1250);
    return () => window.clearTimeout(timer);
  }, [state.tradeHistory, activeCoin.id]);

  // Recent B/S markers for activeCoin within the visible chart timeframe window
  const recentTradeMarkers = useMemo<ChartTradeMarker[]>(() => {
    const spanMs =
      timeframe === '2m'
        ? 120_000
        : timeframe === '15m'
          ? 900_000
          : timeframe === '1h'
            ? 3_600_000
            : 14_400_000;
    const refNow = Math.max(nowMs, Date.now());
    const out: ChartTradeMarker[] = [];
    for (let i = 0; i < state.tradeHistory.length && out.length < 5; i++) {
      const tr = state.tradeHistory[i];
      if (tr.coinId !== activeCoin.id) continue;
      if (!Number.isFinite(tr.price) || tr.price <= 0) continue;
      let tsMs = tradeSeenAtRef.current[tr.id] ?? 0;
      if (!tsMs) {
        const m = tr.id.match(/(\d{13})/);
        if (m) tsMs = Number(m[1]);
      }
      if (!tsMs) continue;
      const ageMs = Math.max(0, refNow - tsMs);
      if (ageMs > spanMs) continue;
      const normX = Math.max(0.06, Math.min(0.96, 1 - ageMs / spanMs));
      out.push({
        id: tr.id,
        side: tr.side === 'buy' || tr.side === 'long' ? 'buy' : 'sell',
        price: tr.price,
        normX,
      });
    }
    return out;
  }, [state.tradeHistory, activeCoin.id, timeframe, nowMs, priceTickSeq]);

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
      tradeMarkers: recentTradeMarkers,
      heldQty,
      avgEntry,
      spotFeeRate,
      spotSlipRate: heldSellSlipRate,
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
    heldSellSlipRate,
    inspectNormX,
    cachedTfEntry,
    priceAlerts,
    recentTradeMarkers,
    themeRev,
  ]);

  return (
    <>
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
              onOpenCoinPicker();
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
              className={`text-[11px] font-bold whitespace-nowrap ${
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
              className={`text-[11px] sm:text-xs font-bold whitespace-nowrap ${
                heldQty > 0 ? 'text-sky-300' : 'text-slate-500'
              }`}
            >
              {formatCoinQty(heldQty, activeCoin.id)} {activeCoin.name}
            </span>
            <div className="flex items-center gap-1 text-[11px] whitespace-nowrap">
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
              className="h-8 w-8 sm:w-auto px-0 sm:px-2 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 transition active:scale-95 bg-[#070a12] hover:bg-slate-800/90 border border-slate-700/80 text-white shrink-0"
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
              className="h-7 w-7 sm:w-auto px-0 sm:px-2 rounded-md text-[11px] font-bold flex items-center justify-center gap-1 transition active:scale-95 whitespace-nowrap bg-[#070a12] hover:bg-slate-800/90 border border-slate-700/80 text-white"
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
              className={`h-7 px-2 rounded-md text-[11px] font-bold inline-flex items-center gap-1 transition active:scale-95 whitespace-nowrap ${
                proChartToolsOpen || activeProCount > 0
                  ? 'bg-gradient-to-b from-slate-200/20 to-slate-400/10 border border-sky-300/75 text-slate-50 shadow-[inset_0_1px_0_rgba(255,255,255,0.2),0_0_8px_rgba(125,211,252,0.14)]'
                  : 'bg-[#070a12] border border-slate-700/80 text-slate-300 hover:text-white hover:bg-slate-800/60'
              }`}
            >
              <SlidersHorizontal className="w-3 h-3 shrink-0" />
              <span>{state.lang === 'en' ? 'Pro' : 'Про'}</span>
              {activeProCount > 0 && (
                <span className="font-mono-num text-[11px] text-sky-200 font-extrabold">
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
      <div
        className={`rounded-xl bg-[#070a12] border overflow-hidden transition-[border-color,box-shadow] duration-300 ${
          whale.isActive && whale.coinId === activeCoin.id
            ? 'border-sky-400/70 shadow-[0_0_20px_rgba(56,189,248,0.2)]'
            : 'border-slate-800/90'
        }`}
      >
        {/* Customizable Pro Chart Tools Checklist (each user picks exact tools to show) */}
        {!isRookieMarket && proChartToolsOpen && (
          <div className="px-2 py-2 bg-[#090d18]/95 border-b border-slate-800/80 space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400 font-semibold px-0.5">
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
                    <span className="block text-[11px] opacity-75 truncate">{opt.sub}</span>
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
          className={`relative w-full transition-[height] duration-200 select-none ${chartCompact ? 'h-[104px] sm:h-[132px]' : 'h-[152px] sm:h-[208px] lg:h-[236px]'} cursor-crosshair`}
        >
          <canvas ref={canvasRef} className="w-full h-full block" />
          {chartTradePop && (
            <div
              key={chartTradePop.id}
              aria-hidden="true"
              className={`float-delta pointer-events-none absolute right-3 top-7 z-10 px-2.5 py-1 rounded-lg border font-mono-num text-xs font-black shadow-lg ${
                chartTradePop.tone === 'emerald'
                  ? 'bg-emerald-950/92 border-emerald-400/65 text-emerald-200 shadow-emerald-950/60'
                  : chartTradePop.tone === 'rose'
                    ? 'bg-rose-950/92 border-rose-400/65 text-rose-200 shadow-rose-950/60'
                    : 'bg-sky-950/92 border-sky-400/65 text-sky-200 shadow-sky-950/60'
              }`}
            >
              {chartTradePop.label}
            </div>
          )}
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
                <span className="px-1.5 py-0.5 rounded bg-slate-800/70 text-[11px] font-mono-num font-bold text-slate-300 shrink-0 leading-none">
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
                    <span className="text-[11px] text-slate-400 font-semibold shrink-0">
                      {state.lang === 'en' ? '24h' : '24ч'}
                    </span>
                    <span className="text-[11px] text-slate-400 font-bold shrink-0">L</span>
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
                    <span className="text-[11px] text-slate-400 font-bold shrink-0">H</span>
                    <span className="text-[11px] text-slate-200 font-bold shrink-0">{rangePosPct}%</span>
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
            <MarketActionVerdict
              lang={state.lang}
              whale={whale}
              activeCoin={activeCoin}
              effectiveMarketTab={effectiveMarketTab}
              effectiveSpotMode={effectiveSpotMode}
              buySpotQty={buySpotQty}
              spotImpactSlip={spotImpactSlip}
              heldQty={heldQty}
              netWorth={netWorth}
              unrealizedPct={unrealizedPct}
              rsiZone={rsiZone}
              rangePosPct={rangePosPct}
              tfBadgeLabel={tfBadgeLabel}
              timeframe={timeframe}
              activeCoinStats={activeCoinStats}
              btcDriverStats={btcDriverStats}
              trendSignal={trendSignal}
              spotPresetFrac={spotPresetFrac}
              analyticsExpanded={analyticsExpanded}
              playSfx={playSfx}
              onQuickSellAll={onQuickSellAll}
              onSelectCoin={onSelectCoin}
            />
          </div>
        );
      })()}
    </>
  );
};
