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
  History,
  Share2,
  ChevronDown,
  X,
  Timer,
  ArrowUp,
  ArrowDown,
  Maximize2,
  Minimize2,
} from 'lucide-react';
import { getGlossaryBody, I18N, NEWS_ITEMS } from '../data/gameData';
import { ConfirmDialog } from './ConfirmDialog';
import { BALANCE } from '../core/balance';
import { buildCandleBuckets, CANDLE_TICKS } from '../core/world';
import { getOptionHardCap, getOptionMaxStake, getOptionPayoutMult } from '../core/options';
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
  tourSandboxActive?: boolean;
  onSpotOrderModeChange?: (mode: SpotOrderMode) => void;
  playSfx?: (kind: SoundKind) => void;
}

export const MarketPanel: React.FC<MarketPanelProps> = ({
  state,
  coins,
  nowMs,
  priceTickSeq,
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
  tourSandboxActive = false,
  onSpotOrderModeChange,
  playSfx,
}) => {
  const t = I18N[state.lang];
  const whale = getWhaleWaveState(nowMs);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const chartScaleRef = useRef<{ key: string; min: number; max: number } | null>(null);
  const [showArchive, setShowArchive] = useState(false);
  const [isNewsExpanded, setIsNewsExpanded] = useState(false);
  const [chartCompact, setChartCompact] = useState(() => {
    try {
      return localStorage.getItem('cryptobomzh_chart_compact') === '1';
    } catch {
      return false;
    }
  });
  const [coinPickerOpen, setCoinPickerOpen] = useState(false);
  const [coinSearch, setCoinSearch] = useState('');
  const [coinFilter, setCoinFilter] = useState<'all' | 'held'>('all');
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
    if (state.stats.tradesCount === 0 && spotSide === 'buy' && maxSpotQty > 0) {
      setSpotQty(Number((maxSpotQty * 0.25).toFixed(6)));
    } else if (state.stats.tradesCount <= 1 && spotSide === 'sell' && heldQty > 0) {
      setSpotQty(Number(heldQty.toFixed(6)));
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

    const series =
      activeCoin.history.length > 1 ? activeCoin.history : [activeCoin.price * 0.98, activeCoin.price];

    const refPrices: number[] = [];
    if (state.futuresPos && state.futuresPos.coinId === activeCoin.id) {
      refPrices.push(state.futuresPos.entryPrice);
    }
    if (state.activeOption && state.activeOption.coinId === activeCoin.id) {
      refPrices.push(state.activeOption.strikePrice);
    }
    activeCoinLimits.forEach((o) => refPrices.push(o.targetPrice));

    // Build fixed 8-tick candles aligned to priceTickSeq so closed candles stay frozen
    // and only the rightmost candle forms live.
    const candles =
      state.chartStyle === 'candles'
        ? buildCandleBuckets(series, priceTickSeq, CANDLE_TICKS)
        : [];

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
    const scaleKey = `${activeCoin.id}:${state.chartStyle}`;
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

      const last = pts[pts.length - 1];
      ctx.beginPath();
      ctx.arc(last.x, last.y, 4, 0, Math.PI * 2);
      ctx.fillStyle = strokeColor;
      ctx.fill();
    }

    // Reference lines: Futures Entry & Limit Orders
    const drawRefLine = (price: number, color: string, label: string) => {
      const y = toY(price);
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(padX, y);
      ctx.lineTo(w - padX, y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.font = '600 10px "JetBrains Mono", monospace';
      ctx.fillStyle = color;
      ctx.fillText(label, padX + 4, Math.max(12, y - 4));
      ctx.restore();
    };

    if (state.futuresPos && state.futuresPos.coinId === activeCoin.id) {
      drawRefLine(
        state.futuresPos.entryPrice,
        '#818cf8',
        `${state.futuresPos.side.toUpperCase()} ${formatUsdUnit(state.futuresPos.entryPrice)}`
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

    // True session High / Low bounds text
    ctx.font = '600 11px "JetBrains Mono", monospace';
    ctx.fillStyle = 'rgba(148, 163, 184, 0.78)';
    ctx.fillText(`H ${formatUsdUnit(rawMax)}`, padX, 13);
    ctx.fillText(`L ${formatUsdUnit(rawMin)}`, padX, h - 6);

    ctx.restore();
  }, [activeCoin, activeCoin.history, activeCoin.price, priceTickSeq, state.chartStyle, state.futuresPos, state.activeOption, activeCoinLimits, chartCompact]);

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
            {!newsUnlocked ? <span className="font-mono-num">$15</span> : <span>{t.analyzeBtn}</span>}
          </button>
        </div>

        {whale.isActive && (
          <div className="pt-1 border-t border-slate-800/70 flex items-center justify-between gap-2 text-[11px]">
            <span className="text-sky-200 font-semibold leading-snug">
              🐋{' '}
              {state.lang === 'en'
                ? `Whales: ${whale.coinId} (+10% PnL)`
                : `Киты: ${whale.coinId} (+10% PnL)`}
            </span>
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
              <div className="rounded-lg bg-amber-950/30 border border-amber-500/35 px-2.5 py-1 text-xs text-amber-100">
                {state.lang === 'en' ? currentNews.impactEn : currentNews.impactRu}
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
      <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-2 sm:p-3 space-y-1.5 sm:space-y-2">
        {/* Compact 2-zone Header: Coin + Live Price on Left, Portfolio + Chart Toggle on Right */}
        <div className="flex items-center justify-between gap-1.5 sm:gap-2">
          <div className="min-w-0 flex flex-col gap-0.5">
            <div className="flex items-center gap-1.5 min-w-0">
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
                <span className="text-sm sm:text-base leading-none shrink-0">{activeCoin.icon}</span>
                <span className="font-extrabold text-xs sm:text-sm text-white">{activeCoin.name}</span>
                {whale.isActive && whale.coinId === activeCoin.id && (
                  <span className="text-[11px] shrink-0" aria-hidden="true">
                    🐋
                  </span>
                )}
                <ChevronDown className="w-3.5 h-3.5 text-emerald-400 group-hover:translate-y-0.5 transition-transform shrink-0" />
              </button>
              <div className="flex items-baseline gap-1 sm:gap-1.5 font-mono-num whitespace-nowrap shrink-0">
                <span className="text-sm sm:text-2xl font-extrabold text-white tracking-tight whitespace-nowrap">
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
          </div>
        </div>

        {/* Chart Canvas — adaptive height supporting both full and compact mode for mobile ergonomic trading */}
        <div
          data-tour="market-chart"
          className={`relative w-full transition-all duration-200 ${chartCompact ? 'h-[105px] sm:h-[130px]' : 'h-[192px] sm:h-64 lg:h-72'} rounded-xl bg-[#070a12] border border-slate-800/90 overflow-hidden`}
        >
          <canvas ref={canvasRef} className="w-full h-full block" />
        </div>

        {/* Full-Width Stable Mode Tabs: Spot / Futures / Options (shown after 1st trade) */}
        {!isRookieMarket && (
        <div
          data-tour="market-trade-tabs"
          className="w-full grid grid-cols-3 gap-1 p-0.5 rounded-xl bg-[#070a12] border border-slate-800/80"
        >
          <button
            type="button"
            onClick={() => onSetMarketTab('spot')}
            className={`min-h-[36px] rounded-lg px-1.5 text-[11px] sm:text-xs font-bold transition flex items-center justify-center gap-1 whitespace-nowrap ${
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
            className={`min-h-[36px] rounded-lg px-1.5 text-[11px] sm:text-xs font-bold transition flex items-center justify-center gap-1 whitespace-nowrap ${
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
            className={`relative min-h-[36px] rounded-lg px-1.5 text-[11px] sm:text-xs font-bold transition flex items-center justify-center gap-1 whitespace-nowrap ${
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
          <div className="space-y-1.5">
            {/* Compact Margin Input + Presets on one row */}
            <div className="flex items-center gap-1.5" data-tour="market-futures-margin">
              <div className="relative w-[108px] sm:w-[126px] shrink-0">
                <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] font-bold text-slate-400 pointer-events-none">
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
                  className="w-full h-9 rounded-lg bg-[#070a12] border border-slate-700/90 pl-5 pr-2 text-xs font-bold text-white focus:outline-none focus:border-indigo-400 font-mono-num"
                />
              </div>
              <div className="grid grid-cols-4 gap-1 flex-1 min-w-0">
                {[50, 100, 250].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    disabled={maxFutMargin < preset}
                    onClick={() => setFutMargin(Math.min(maxFutMargin, preset))}
                    className={`h-9 rounded-lg border text-[11px] font-bold font-mono-num transition disabled:opacity-40 ${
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
                  className="h-9 rounded-lg bg-indigo-500/20 hover:bg-indigo-500/30 border border-indigo-400/50 text-[11px] font-bold text-indigo-200 font-mono-num whitespace-nowrap disabled:opacity-40"
                >
                  ALL
                </button>
              </div>
            </div>

            {/* Margin Meta & Caps */}
            <div className="flex items-center justify-between text-[10px] font-mono-num text-slate-400 px-0.5">
              <span>
                {t.stakeAmountLabel}: <strong className="text-slate-200">{formatUsd(effectiveFutMargin)}</strong>{' '}
                <span className="text-indigo-300">({futPct}%)</span>
              </span>
              <span>
                ⚡ -{futFocusCost} · 🧠 +{m.getFuturesOpenStress(state.leverage)} ·{' '}
                {state.lang === 'en' ? 'Max' : 'Макс'}: {formatUsd(maxFutMargin)}
              </span>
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
                      className={`h-9 rounded-lg text-[11px] font-bold border font-mono-num flex items-center justify-center gap-0.5 transition ${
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
                className={`h-9 px-2.5 rounded-lg border text-[11px] font-bold flex items-center gap-0.5 shrink-0 transition whitespace-nowrap font-mono-num ${
                  showTpSl || tpInput || slInput
                    ? 'bg-indigo-600/20 border-indigo-400/45 text-indigo-200'
                    : 'bg-[#070a12] border-slate-800/90 text-slate-400 hover:text-slate-200'
                }`}
              >
                <span>TP/SL</span>
                <span>{showTpSl ? '▾' : '▸'}</span>
              </button>
            </div>

            {(showTpSl || Boolean(tpInput) || Boolean(slInput)) && (
              <div className="grid grid-cols-2 gap-1.5" data-tour="market-futures-tpsl">
                <div className="flex items-center gap-1.5 rounded-lg bg-[#070a12] border border-slate-700/90 px-2.5 h-9">
                  <span className="text-[11px] font-bold text-emerald-400 shrink-0">TP%</span>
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
                <div className="flex items-center gap-1.5 rounded-lg bg-[#070a12] border border-slate-700/90 px-2.5 h-9">
                  <span className="text-[11px] font-bold text-rose-400 shrink-0">SL%</span>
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
                className="rounded-xl bg-[#070a12] border border-indigo-500/40 px-2.5 py-2 flex items-center justify-between gap-2"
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
                    className="h-9 px-3 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/50 text-amber-200 text-xs font-bold whitespace-nowrap"
                  >
                    {state.lang === 'en' ? 'Close' : 'Закрыть'}
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-1.5" data-tour="market-futures-cta">
                {effectiveFutMargin > 0 && (() => {
                  const notional = effectiveFutMargin * state.leverage;
                  const liqMovePct = 90 / Math.max(1, state.leverage);
                  const tpNum = Number(tpInput) > 0 ? Number(tpInput) : null;
                  const slNum = Number(slInput) > 0 ? Number(slInput) : null;
                  return (
                    <div className="rounded-lg bg-[#070a12]/90 border border-slate-800/80 px-2.5 py-1 flex items-center justify-between gap-2 text-[10px] font-mono-num">
                      <span className="text-slate-300 truncate">
                        {state.lang === 'en' ? 'Size' : 'Объём'}:{' '}
                        <strong className="text-white">{formatUsd(notional, 0)}</strong>
                        {tpNum ? (
                          <span className="text-emerald-300 ml-1.5">
                            TP +{formatUsd((effectiveFutMargin * tpNum) / 100, 0)}
                          </span>
                        ) : null}
                        {slNum ? (
                          <span className="text-rose-300 ml-1.5">
                            SL -{formatUsd((effectiveFutMargin * slNum) / 100, 0)}
                          </span>
                        ) : null}
                      </span>
                      <span className="text-amber-300 font-bold shrink-0">
                        {state.lang === 'en' ? 'Liq' : 'Ликв.'} ±{liqMovePct.toFixed(1)}%
                      </span>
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
                  className="min-h-[44px] rounded-xl bg-emerald-600 hover:bg-emerald-500 border border-emerald-400 text-white shadow-md shadow-emerald-950/40 transition active:scale-95 active:shadow-inner flex items-center justify-center gap-1.5 font-mono-num px-2"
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
                  className="min-h-[44px] rounded-xl bg-rose-600 hover:bg-rose-500 border border-rose-400 text-white shadow-md shadow-rose-950/40 transition active:scale-95 active:shadow-inner flex items-center justify-center gap-1.5 font-mono-num px-2"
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
              <div className="space-y-1.5">
                {activeOpt ? (
                  <div
                    data-tour="market-options-dur"
                    className={`rounded-xl bg-[#070a12] border p-2.5 space-y-2 ${
                      optIsTie
                        ? 'border-amber-400/50'
                        : optWinning
                          ? 'border-emerald-400/50'
                          : 'border-rose-400/50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="text-base leading-none">{optCoin.icon}</span>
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
                        <span className="text-[11px] font-mono-num text-slate-400">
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

                    <div className="grid grid-cols-3 gap-1.5 text-[11px] font-mono-num">
                      <div className="rounded-lg bg-slate-900/70 px-2 py-1">
                        <div className="text-[10px] text-slate-400">
                          {state.lang === 'en' ? 'Strike' : 'Страйк'}
                        </div>
                        <div className="font-bold text-slate-200 truncate">
                          {formatUsdUnit(activeOpt.strikePrice)}
                        </div>
                      </div>
                      <div className="rounded-lg bg-slate-900/70 px-2 py-1">
                        <div className="text-[10px] text-slate-400">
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
                        <div className="text-[10px] text-slate-400">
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
                        className="w-full h-8 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] font-bold text-amber-200 transition"
                      >
                        {state.lang === 'en'
                          ? `View ${activeOpt.coinId} chart →`
                          : `Смотреть график ${activeOpt.coinId} →`}
                      </button>
                    )}
                  </div>
                ) : (
                  <>
                    {/* Duration selector */}
                    <div className="grid grid-cols-2 gap-1.5" data-tour="market-options-dur">
                      <button
                        type="button"
                        onClick={() => onSetOptionDuration(30)}
                        className={`h-9 rounded-lg border text-xs font-bold font-mono-num flex items-center justify-center gap-1.5 transition ${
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
                        className={`h-9 rounded-lg border text-xs font-bold font-mono-num flex items-center justify-center gap-1.5 transition ${
                          dur === 60
                            ? 'bg-amber-500/25 border-amber-400/55 text-amber-100'
                            : 'bg-[#070a12] border-slate-800 text-slate-300 hover:text-white'
                        }`}
                      >
                        <span>⏱️ 60s</span>
                        <span className="text-amber-300">x{p60.mult.toFixed(2)}</span>
                      </button>
                    </div>

                    {activePayout.whaleSpread && (
                      <div className="rounded-lg bg-sky-950/35 border border-sky-500/35 px-2.5 py-1 text-[10px] font-semibold text-sky-200 flex items-center justify-between gap-2">
                        <span>
                          🐋{' '}
                          {state.lang === 'en'
                            ? `Whale wave on ${activeCoin.name}: spread widened`
                            : `Волна китов на ${activeCoin.name}: повышенный спред`}
                        </span>
                        <span className="font-mono-num text-sky-300 shrink-0">
                          x{activePayout.mult.toFixed(2)}
                        </span>
                      </div>
                    )}

                    {/* Stake Input + Presets */}
                    <div className="flex items-center gap-1.5">
                      <div className="relative w-[100px] sm:w-[116px] shrink-0">
                        <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] font-bold text-slate-400 pointer-events-none">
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
                          className="w-full h-9 rounded-lg bg-[#070a12] border border-slate-700/90 pl-5 pr-2 text-xs font-bold text-white focus:outline-none focus:border-amber-400 font-mono-num"
                        />
                      </div>
                      <div className="grid grid-cols-4 gap-1 flex-1 min-w-0">
                        {[10, 25, 100].map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            disabled={optMaxAllowed < preset}
                            onClick={() => onSetOptionStake(Math.min(optMaxAllowed, preset))}
                            className={`h-9 rounded-lg border text-[11px] font-bold font-mono-num transition disabled:opacity-40 ${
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
                          className="h-9 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/50 text-[11px] font-bold text-amber-200 font-mono-num whitespace-nowrap disabled:opacity-40"
                        >
                          MAX
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-[10px] font-mono-num text-slate-400 px-0.5">
                      <span>
                        {state.lang === 'en' ? 'Win:' : 'Выплата:'}{' '}
                        <strong className="text-emerald-300">{formatUsd(estPayout)}</strong>{' '}
                        <span className="text-emerald-400">(+{formatUsd(estProfit)})</span>
                      </span>
                      <span>
                        {state.lang === 'en' ? 'Cap:' : 'Лимит:'} ${optHardCap} · ⚡ -{optFocusCost} · 🧠 +{optStressGain}
                      </span>
                    </div>

                    {/* Dual Higher / Lower CTAs */}
                    <div className="grid grid-cols-2 gap-1.5" data-tour="market-options-cta">
                      <button
                        type="button"
                        disabled={optMaxAllowed < BALANCE.options.minStake}
                        onClick={() => onOpenOption(activeCoin.id, 'up', dur, effectiveOptStake)}
                        className="min-h-[44px] rounded-xl bg-emerald-600 hover:bg-emerald-500 border border-emerald-400 text-white shadow-md shadow-emerald-950/40 transition flex items-center justify-center gap-1.5 font-mono-num px-2 active:scale-95 active:shadow-inner disabled:opacity-45"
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
                        className="min-h-[44px] rounded-xl bg-rose-600 hover:bg-rose-500 border border-rose-400 text-white shadow-md shadow-rose-950/40 transition flex items-center justify-center gap-1.5 font-mono-num px-2 active:scale-95 active:shadow-inner disabled:opacity-45"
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
          <div className="space-y-1.5" data-tour="market-spot-panel">
            {/* Compact Controls Row: Buy/Sell + Market/Limit (cleanly proportioned, no squishing) */}
            <div className="flex items-center gap-1.5">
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
                  className={`h-9 px-2 rounded-lg text-xs font-bold transition whitespace-nowrap active:scale-[0.98] ${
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
                  className={`h-9 px-2 rounded-lg text-xs font-bold transition whitespace-nowrap active:scale-[0.98] ${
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
                    className={`flex-1 h-9 px-1.5 rounded-lg text-xs font-bold transition whitespace-nowrap ${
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
                    className={`flex-1 h-9 px-1.5 rounded-lg text-xs font-bold font-mono-num transition whitespace-nowrap ${
                      effectiveSpotMode === 'limit'
                        ? 'bg-sky-600/30 border border-sky-400/40 text-sky-100'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {state.lang === 'en' ? 'Limit' : 'Лимит'} {state.spotLimitOrders.length}/{maxLimitOrders}
                  </button>
                </div>
              )}
            </div>

            {/* Quantity Input with Coin Ticker & Inline Estimated USD */}
            <div className="flex items-center gap-1.5 h-10 rounded-xl bg-[#070a12] border border-slate-700/90 px-2.5 focus-within:border-emerald-400">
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
                className="flex items-center gap-1 rounded-xl bg-[#070a12] border border-sky-500/30 px-2 py-1.5"
              >
                <span className="text-[11px] font-bold text-sky-300 shrink-0">
                  {state.lang === 'en' ? 'Target' : 'Цена'}
                </span>
                <input
                  type="number"
                  min={0.000001}
                  step="any"
                  value={limitPriceInput}
                  onChange={(e) => setLimitPriceInput(e.target.value)}
                  className="flex-1 min-w-0 h-8 bg-transparent px-1 text-xs font-bold text-sky-100 focus:outline-none font-mono-num"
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
                    className="h-8 px-2 rounded-md bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] font-bold text-slate-300 font-mono-num shrink-0"
                  >
                    {pct > 0 ? `+${pct * 100}%` : `${pct * 100}%`}
                  </button>
                ))}
              </div>
            )}

            {/* Quick 25/50/75/ALL-IN Presets (clean, touch-friendly, without redundant slider bar) */}
            <div className="grid grid-cols-4 gap-1.5" data-tour="market-pct">
              {[0.25, 0.5, 0.75, 1].map((frac) => (
                <button
                  key={frac}
                  type="button"
                  onClick={() => {
                    const next = Number((maxSpotQty * frac).toFixed(6));
                    if (frac === 1 && !tourSandboxActive) {
                      setConfirm({
                        title: t.confirmAllInTitle,
                        body: t.confirmAllInBody,
                        action: () => setSpotQty(next),
                      });
                    } else {
                      setSpotQty(next);
                    }
                  }}
                  className={`h-9 rounded-lg border text-xs font-bold font-mono-num transition active:scale-95 shadow-sm active:shadow-inner ${
                    frac === 1
                      ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300'
                      : 'bg-[#070a12] hover:bg-slate-800 border-slate-700/80 text-slate-200'
                  }`}
                >
                  {frac === 1 ? 'ALL-IN' : `${frac * 100}%`}
                </button>
              ))}
            </div>

            {/* Live 1-Line Pre-Trade Order Preview */}
            {clampedSpotQty > 0 && (() => {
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
                <div className="rounded-lg bg-[#070a12]/90 border border-slate-800/80 px-2.5 py-1 flex items-center justify-between gap-2 text-[10px] font-mono-num">
                  <span className="text-slate-300 truncate">
                    {spotSide === 'buy'
                      ? state.lang === 'en'
                        ? 'Total'
                        : 'Спишется'
                      : state.lang === 'en'
                        ? 'Receive'
                        : 'Получишь'}
                    :{' '}
                    <strong className="text-white">{formatUsd(totalOrNet)}</strong>
                    <span className="text-slate-500">
                      {' '}
                      ({state.lang === 'en' ? 'fee' : 'ком.'} {formatUsd(feeUsd)})
                    </span>
                  </span>
                  {spotSide === 'buy' ? (
                    <span className="text-sky-300 font-bold shrink-0">
                      {state.lang === 'en' ? 'B/E' : 'В плюс'} {formatUsdUnit(breakevenPrice)}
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
                </div>
              );
            })()}

            {/* Compact Summary + Primary Confirm CTA */}
            <div className="flex items-center justify-between gap-2 pt-0.5">
              <div className="text-[11px] font-mono-num min-w-0 leading-tight">
                <div className="font-bold text-slate-200 truncate">
                  {state.lang === 'en' ? 'Max' : 'Макс'}: {formatCoinQty(maxSpotQty, activeCoin.id)} {activeCoin.name}
                  <span className="text-slate-500 font-normal">
                    {' '}
                    · {state.lang === 'en' ? 'Depth' : 'Стакан'}: ${spotLiquidDepthUsd}
                  </span>
                </div>
                <div className="text-[10px] text-slate-400 truncate">
                  {t.spotFeeLabel}: {(spotFeeRate * 100).toFixed(2)}%
                  {effectiveSpotMode === 'market' && totalMarketSlip > 0
                    ? ` · +${(totalMarketSlip * 100).toFixed(2)}% slip`
                    : effectiveSpotMode === 'limit'
                      ? ` · ${state.spotLimitOrders.length}/${maxLimitOrders}`
                      : ''}
                  {spotFocusCost > 0 ? ` · ⚡ -${spotFocusCost}` : ''}
                </div>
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
                className={`min-h-[44px] px-4.5 rounded-xl border text-xs font-extrabold transition active:scale-95 whitespace-nowrap shrink-0 shadow-md active:shadow-inner ${
                  spotCooldownLeftSec > 0
                    ? 'bg-slate-800 border-slate-700 text-slate-300 cursor-not-allowed opacity-80'
                    : effectiveSpotMode === 'limit'
                      ? 'bg-sky-600 hover:bg-sky-500 border-sky-400 text-white shadow-sky-950/40'
                      : spotSide === 'buy'
                        ? 'bg-emerald-600 hover:bg-emerald-500 border-emerald-400 text-white shadow-emerald-950/40'
                        : 'bg-rose-600 hover:bg-rose-500 border-rose-400 text-white shadow-rose-950/40'
                }`}
              >
                {effectiveSpotMode === 'limit'
                  ? t.placeLimitBtn
                  : spotCooldownLeftSec > 0
                    ? `⏳ ${spotSide === 'buy' ? t.spotConfirmBuy : t.spotConfirmSell} (${spotCooldownLeftSec}${state.lang === 'en' ? 's' : 'с'})`
                    : spotSide === 'buy'
                      ? `${t.spotConfirmBuy} ${activeCoin.name}`
                      : `${t.spotConfirmSell} ${activeCoin.name}`}
              </button>
            </div>

            {!isRookieMarket && nextMarketUnlock && (
              <button
                type="button"
                onClick={() => onLockedFeature(nextMarketUnlock.id)}
                className="w-full rounded-lg bg-[#070a12] hover:bg-slate-900/90 border border-slate-800/80 px-2.5 py-1.5 flex items-center justify-between gap-2 text-left text-[11px] transition"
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

            {state.spotLimitOrders.length > 0 && (
              <div className="pt-1.5 border-t border-slate-800/80 space-y-1">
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

      {/* Trade History with Realized PnL, Winrate Summary & Coin/Kind Filters */}
      {(!isRookieMarket || state.tradeHistory.length > 0) && (() => {
        const historyCoins = Array.from(new Set(state.tradeHistory.map((e) => e.coinId)));
        const filteredHistory = state.tradeHistory.filter((entry) => {
          if (historyCoinFilter !== 'ALL' && entry.coinId !== historyCoinFilter) return false;
          if (historyKindFilter !== 'all' && entry.kind !== historyKindFilter) return false;
          return true;
        });
        const histStats = computeTraderStats(filteredHistory);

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
          <div className="w-full sm:max-w-md max-h-[82vh] rounded-t-3xl sm:rounded-2xl bg-[#0c101b] border border-slate-700/90 flex flex-col overflow-hidden shadow-2xl">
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
              <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#070a12] border border-slate-800/80">
                <button
                  type="button"
                  onClick={() => setCoinFilter('all')}
                  className={`h-8 rounded-lg text-xs font-bold transition ${
                    coinFilter === 'all'
                      ? 'bg-emerald-500/20 border border-emerald-400/45 text-emerald-200'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {t.allCoinsFilter} ({coins.length})
                </button>
                <button
                  type="button"
                  onClick={() => setCoinFilter('held')}
                  className={`h-8 rounded-lg text-xs font-bold transition ${
                    coinFilter === 'held'
                      ? 'bg-sky-500/20 border border-sky-400/45 text-sky-200'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {t.heldCoinsFilter} (
                  {coins.filter((c) => Number(state.holdings[c.id] || 0) > 0).length})
                </button>
              </div>
            </div>

            <div className="p-2.5 space-y-1.5 overflow-y-auto custom-scroll">
              {coins
                .filter((c) => {
                  if (coinFilter === 'held' && Number(state.holdings[c.id] || 0) <= 0) return false;
                  const q = coinSearch.trim().toLowerCase();
                  if (!q) return true;
                  return c.name.toLowerCase().includes(q) || c.full.toLowerCase().includes(q);
                })
                .map((c) => {
                  const active = c.id === state.selectedCoin;
                  const isWhale = whale.isActive && whale.coinId === c.id;
                  const pct = c.prevPrice > 0 ? ((c.price - c.prevPrice) / c.prevPrice) * 100 : 0;
                  const qty = Number(state.holdings[c.id] || 0);
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        onSelectCoin(c.id);
                        setCoinPickerOpen(false);
                      }}
                      className={`w-full min-h-[52px] px-3 py-2 rounded-xl border flex items-center justify-between gap-2 text-left transition ${
                        active
                          ? 'bg-emerald-500/15 border-emerald-400/60'
                          : isWhale
                            ? 'bg-sky-950/30 border-sky-400/45 hover:border-sky-300/70'
                            : 'bg-[#070a12] border-slate-800/80 hover:border-slate-600'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-8 h-8 rounded-lg bg-slate-900 border border-slate-700/80 flex items-center justify-center text-lg shrink-0">
                          {c.icon}
                        </span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-extrabold text-white">{c.name}</span>
                            <span className="text-[11px] text-slate-400 truncate">{c.full}</span>
                            {isWhale && <span className="text-xs shrink-0">🐋</span>}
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
                        <div
                          className={`text-[11px] font-bold ${
                            pct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          {pct >= 0 ? '+' : ''}
                          {pct.toFixed(2)}%
                        </div>
                      </div>
                    </button>
                  );
                })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
