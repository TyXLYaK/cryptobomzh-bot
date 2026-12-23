import type { ChartTimeframe } from '../../core/marketFeed';
import type { CandlePoint } from '../../core/world';
import type {
  ActiveOptionPos,
  ChartStyle,
  Coin,
  FuturesPosition,
  Lang,
  SpotLimitOrder,
} from '../../types/game';
import { formatUsdUnit, getSpotBreakevenPrice } from '../../utils/gameEngine';
import { getFuturesTriggerPrices, resolveChartYBounds } from '../../utils/marketChartHelpers';
import type { PriceAlert } from '../../utils/priceAlerts';
import { computeEma } from '../../utils/technicalIndicators';

export interface MarketChartScale {
  key: string;
  min: number;
  max: number;
}

export interface ChartTradeMarker {
  id: string;
  side: 'buy' | 'sell';
  price: number;
  normX: number;
}

export interface DrawMarketChartParams {
  canvas: HTMLCanvasElement;
  activeCoin: Coin;
  displayCandles: CandlePoint[];
  displayLineSeries: number[];
  indicatorClosesLength: number;
  showEma: boolean;
  timeframe: ChartTimeframe;
  chartStyle: ChartStyle;
  lang: Lang;
  futuresPos: FuturesPosition | null;
  activeOption: ActiveOptionPos | null;
  activeCoinLimits: SpotLimitOrder[];
  priceAlerts: PriceAlert[];
  tradeMarkers?: ChartTradeMarker[];
  heldQty: number;
  avgEntry: number | undefined;
  spotFeeRate: number;
  spotSlipRate?: number;
  inspectNormX: number | null;
  hasCachedServerCandles: boolean;
  prevScale: MarketChartScale | null;
  avgEntryTagPrefix: string;
  tfSpanTag: string;
}

export function drawMarketChart(params: DrawMarketChartParams): MarketChartScale | null {
  const {
    canvas,
    activeCoin,
    displayCandles,
    displayLineSeries,
    indicatorClosesLength,
    showEma,
    timeframe,
    chartStyle,
    lang,
    futuresPos,
    activeOption,
    activeCoinLimits,
    priceAlerts,
    tradeMarkers,
    heldQty,
    avgEntry,
    spotFeeRate,
    spotSlipRate = 0,
    inspectNormX,
    hasCachedServerCandles,
    prevScale,
    avgEntryTagPrefix,
    tfSpanTag,
  } = params;

  if (!canvas.parentElement) return prevScale;
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.parentElement.clientWidth;
  const h = canvas.parentElement.clientHeight;
  if (w <= 0 || h <= 0) return prevScale;

  const targetW = Math.floor(w * dpr);
  const targetH = Math.floor(h * dpr);
  if (canvas.width !== targetW) canvas.width = targetW;
  if (canvas.height !== targetH) canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return prevScale;

  ctx.save();
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, w, h);

  const series = displayLineSeries.length > 1 ? displayLineSeries : [activeCoin.price * 0.98, activeCoin.price];
  const candles = chartStyle === 'candles' ? displayCandles : [];
  const emaPeriod =
    chartStyle !== 'candles' && timeframe === '2m' && displayCandles.length >= 15
      ? Math.max(7, Math.round(7 * (series.length / Math.max(1, indicatorClosesLength))))
      : 7;
  const emaPlot = showEma
    ? computeEma(chartStyle === 'candles' ? candles.map((c) => c.close) : series, emaPeriod)
    : [];

  const refPrices: number[] = [];
  const activeFutTriggers =
    futuresPos && futuresPos.coinId === activeCoin.id ? getFuturesTriggerPrices(futuresPos) : null;
  const isNearPrice = (p: number, maxRatio = 0.22) =>
    p > 0 && Math.abs(p - activeCoin.price) / Math.max(1e-9, activeCoin.price) <= maxRatio;

  if (futuresPos && futuresPos.coinId === activeCoin.id) {
    refPrices.push(futuresPos.entryPrice);
    if (activeFutTriggers?.tpPrice && isNearPrice(activeFutTriggers.tpPrice, 0.25)) {
      refPrices.push(activeFutTriggers.tpPrice);
    }
    if (activeFutTriggers?.slPrice && isNearPrice(activeFutTriggers.slPrice, 0.25)) {
      refPrices.push(activeFutTriggers.slPrice);
    }
    if (activeFutTriggers?.liqPrice && isNearPrice(activeFutTriggers.liqPrice, 0.18)) {
      refPrices.push(activeFutTriggers.liqPrice);
    }
  }
  if (activeOption && activeOption.coinId === activeCoin.id) {
    refPrices.push(activeOption.strikePrice);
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
  const activeCoinAlerts = priceAlerts.filter((a) => a.coinId === activeCoin.id);
  activeCoinAlerts.forEach((al) => {
    if (isNearPrice(al.targetPrice, 0.2)) refPrices.push(al.targetPrice);
  });

  let priceMin = Number.POSITIVE_INFINITY;
  let priceMax = Number.NEGATIVE_INFINITY;
  if (chartStyle === 'candles' && candles.length > 0) {
    for (let i = 0; i < candles.length; i++) {
      if (candles[i].low < priceMin) priceMin = candles[i].low;
      if (candles[i].high > priceMax) priceMax = candles[i].high;
    }
  } else {
    for (let i = 0; i < series.length; i++) {
      if (series[i] < priceMin) priceMin = series[i];
      if (series[i] > priceMax) priceMax = series[i];
    }
  }
  if (!Number.isFinite(priceMin) || !Number.isFinite(priceMax)) {
    priceMin = activeCoin.price * 0.98;
    priceMax = activeCoin.price * 1.02;
  }

  let rawMin = priceMin;
  let rawMax = priceMax;
  for (let i = 0; i < emaPlot.length; i++) {
    if (emaPlot[i] < rawMin) rawMin = emaPlot[i];
    if (emaPlot[i] > rawMax) rawMax = emaPlot[i];
  }

  const priceMid = (priceMax + priceMin) / 2 || activeCoin.price;
  const minFloorSpan = Math.max(
    priceMid *
      (timeframe === '2m'
        ? Math.max(0.00035, activeCoin.vol * 0.022)
        : Math.max(0.0008, activeCoin.vol * 0.09)),
    activeCoin.price < 0.001 ? 0.0000005 : activeCoin.price < 0.01 ? 0.000003 : 0.00003
  );
  // Only include nearby reference lines in Y-axis auto-fit so distant avgEntry / TP / SL / limit orders
  // never blow up the 2m Y-axis and flatten live price action into a horizontal line.
  const basePriceSpan = Math.max(rawMax - rawMin, minFloorSpan);
  const refMargin = basePriceSpan * (timeframe === '2m' ? 0.75 : 1.15);
  for (let i = 0; i < refPrices.length; i++) {
    const rp = refPrices[i];
    if (rp >= priceMin - refMargin && rp <= priceMax + refMargin) {
      if (rp < rawMin) rawMin = rp;
      if (rp > rawMax) rawMax = rp;
    }
  }

  const rawSpan = Math.max(0, rawMax - rawMin);
  const mid = (rawMax + rawMin) / 2 || activeCoin.price;
  const paddedSpan = Math.max(rawSpan, minFloorSpan) * 1.16;
  const targetMin = mid - paddedSpan / 2;
  const targetMax = mid + paddedSpan / 2;

  const dataSourceTag = timeframe === '2m' ? '2m' : hasCachedServerCandles ? 'srv' : 'fb';
  const scaleKey = `${activeCoin.id}:${chartStyle}:${timeframe}:${dataSourceTag}`;
  const nextScale = resolveChartYBounds({
    scaleKey,
    timeframe,
    rawMin,
    rawMax,
    targetMin,
    targetMax,
    prevScale,
  });
  const viewMin = nextScale.min;
  const viewMax = nextScale.max;

  const span = Math.max(viewMax - viewMin, minFloorSpan);

  const padX = 10;
  const padY = h < 175 ? 12 : 16;
  const plotW = Math.max(10, w - padX * 2);
  const plotH = Math.max(10, h - padY * 2);
  const toY = (val: number) => padY + (1 - (val - viewMin) / span) * plotH;

  const cs = typeof document !== 'undefined' ? getComputedStyle(document.documentElement) : null;
  const tv = (name: string, fallback: string) => {
    const val = cs?.getPropertyValue(name)?.trim();
    return val || fallback;
  };
  const chartGrid = tv('--ui-chart-grid', 'rgba(148, 163, 184, 0.09)');
  const chartUp = tv('--ui-chart-up', '#34d399');
  const chartDown = tv('--ui-chart-down', '#fb7185');
  const chartUpSoft = tv('--ui-chart-up-soft', 'rgba(52, 211, 153, 0.14)');
  const chartDownSoft = tv('--ui-chart-down-soft', 'rgba(251, 113, 133, 0.14)');
  const chartEma = tv('--ui-chart-ema', 'rgba(245, 158, 11, 0.9)');
  const chartLabel = tv('--ui-chart-label', 'rgba(148, 163, 184, 0.78)');
  const chartLabelMuted = tv('--ui-chart-label-muted', 'rgba(148, 163, 184, 0.62)');
  const chartCurLine = tv('--ui-chart-cur-line', 'rgba(148, 163, 184, 0.34)');
  const chartCrosshair = tv('--ui-chart-crosshair', 'rgba(56, 189, 248, 0.72)');
  const chartAccent = tv('--ui-chart-accent', '#38bdf8');
  const chartTooltipBg = tv('--ui-chart-tooltip-bg', 'rgba(7, 10, 18, 0.94)');
  const chartTooltipFg = tv('--ui-chart-tooltip-fg', '#f8fafc');
  const chartTooltipSub = tv('--ui-chart-tooltip-sub', '#94a3b8');
  const chartBadgeStroke = tv('--ui-chart-badge-stroke', '#070a12');
  const chartAreaZero = tv('--ui-chart-area-zero', 'rgba(7, 10, 18, 0)');

  // Subtle grid
  ctx.strokeStyle = chartGrid;
  ctx.lineWidth = 1;
  for (let i = 1; i <= 3; i++) {
    const y = (h / 4) * i;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }

  if (chartStyle === 'candles') {
    const slotCount = Math.max(16, candles.length);
    const stepW = plotW / slotCount;
    const bodyW = Math.max(5, Math.min(14, stepW * 0.66));
    const startOffset = (slotCount - candles.length) * stepW;

    candles.forEach((cd, idx) => {
      const cx = Math.round(padX + startOffset + idx * stepW + stepW / 2) + 0.5;
      const up = cd.close >= cd.open;
      const color = up ? chartUp : chartDown;
      const yHigh = toY(cd.high);
      const yLow = toY(cd.low);
      const yOpen = toY(cd.open);
      const yClose = toY(cd.close);
      const top = Math.min(yOpen, yClose);
      const bodyH = Math.max(2.5, Math.abs(yClose - yOpen));

      if (cd.isLive) {
        ctx.fillStyle = up ? chartUpSoft : chartDownSoft;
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
      ctx.strokeStyle = chartEma;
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
    const strokeColor = isUp ? chartUp : chartDown;
    const pts = series.map((val, idx) => ({
      x: padX + (idx / (series.length - 1)) * plotW,
      y: toY(val),
    }));

    const grad = ctx.createLinearGradient(0, padY, 0, h);
    grad.addColorStop(0, isUp ? chartUpSoft : chartDownSoft);
    grad.addColorStop(1, chartAreaZero);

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
      ctx.strokeStyle = chartEma;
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
    const breakeven = getSpotBreakevenPrice(avgEntry, spotSlipRate, spotFeeRate);
    const entryColor =
      activeCoin.price >= breakeven
        ? '#34d399'
        : activeCoin.price >= avgEntry
          ? '#38bdf8'
          : '#fb7185';
    const bePrefix = lang === 'en' ? 'B/E' : 'Б/У';
    const showBeTag = breakeven > avgEntry * 1.0005;
    const entryTag = showBeTag
      ? `${avgEntryTagPrefix} ${formatUsdUnit(avgEntry)} · ${bePrefix} ${formatUsdUnit(breakeven)}`
      : `${avgEntryTagPrefix} ${formatUsdUnit(avgEntry)}`;
    drawRefLine(avgEntry, entryColor, entryTag, false);
  }

  if (futuresPos && futuresPos.coinId === activeCoin.id) {
    drawRefLine(
      futuresPos.entryPrice,
      '#818cf8',
      `${futuresPos.side.toUpperCase()} ${formatUsdUnit(futuresPos.entryPrice)}`,
      Boolean(heldQty > 0 && avgEntry)
    );
    if (activeFutTriggers?.tpPrice) {
      drawRefLine(
        activeFutTriggers.tpPrice,
        '#34d399',
        `TP +${futuresPos.tpPct}% ${formatUsdUnit(activeFutTriggers.tpPrice)}`,
        true
      );
    }
    if (activeFutTriggers?.slPrice) {
      const slTag =
        futuresPos.slPct !== null && futuresPos.slPct <= 0
          ? `SL B/E +${Math.abs(futuresPos.slPct)}%`
          : `SL -${futuresPos.slPct}%`;
      drawRefLine(
        activeFutTriggers.slPrice,
        futuresPos.slPct !== null && futuresPos.slPct <= 0 ? '#34d399' : '#fb923c',
        `${slTag} ${formatUsdUnit(activeFutTriggers.slPrice)}`,
        true
      );
    }
    if (activeFutTriggers?.liqPrice) {
      drawRefLine(
        activeFutTriggers.liqPrice,
        '#f43f5e',
        `LIQ ${formatUsdUnit(activeFutTriggers.liqPrice)}`,
        false
      );
    }
  }
  activeCoinLimits.slice(0, 3).forEach((ord) => {
    drawRefLine(
      ord.targetPrice,
      ord.side === 'buy' ? '#34d399' : '#fbbf24',
      `${ord.side === 'buy' ? 'BUY' : 'SELL'} ${formatUsdUnit(ord.targetPrice)}`
    );
  });
  activeCoinAlerts.slice(0, 3).forEach((al) => {
    drawRefLine(
      al.targetPrice,
      '#facc15',
      `${al.direction === 'above' ? '▲' : '▼'} ALERT ${formatUsdUnit(al.targetPrice)}`,
      true
    );
  });
  if (activeOption && activeOption.coinId === activeCoin.id) {
    const opt = activeOption;
    const winning =
      opt.direction === 'up' ? activeCoin.price > opt.strikePrice : activeCoin.price < opt.strikePrice;
    const color = activeCoin.price === opt.strikePrice ? '#fbbf24' : winning ? '#34d399' : '#fb7185';
    const arrow = opt.direction === 'up' ? '▲' : '▼';
    drawRefLine(opt.strikePrice, color, `${arrow} STRIKE ${formatUsdUnit(opt.strikePrice)}`);
  }

  // Current price dashed line
  const curY = toY(activeCoin.price);
  ctx.save();
  ctx.setLineDash([2, 4]);
  ctx.strokeStyle = chartCurLine;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(padX, curY);
  ctx.lineTo(w - padX, curY);
  ctx.stroke();
  ctx.restore();

  // Recent Buy/Sell trade markers (B / S) on the active coin chart
  if (tradeMarkers && tradeMarkers.length > 0) {
    ctx.save();
    for (let i = 0; i < tradeMarkers.length; i++) {
      const mk = tradeMarkers[i];
      if (!Number.isFinite(mk.price) || mk.price <= 0) continue;
      if (mk.price < viewMin - span * 0.28 || mk.price > viewMax + span * 0.28) continue;
      const mx = Math.max(padX + 9, Math.min(w - padX - 9, padX + mk.normX * plotW));
      const my = Math.max(padY + 9, Math.min(h - padY - 9, toY(mk.price)));
      const isBuy = mk.side === 'buy';
      const fillHex = isBuy ? chartUp : chartDown;
      const glowHex = isBuy ? chartUpSoft : chartDownSoft;

      // Soft outer halo
      ctx.beginPath();
      ctx.arc(mx, my, 10.5, 0, Math.PI * 2);
      ctx.fillStyle = glowHex;
      ctx.fill();

      // Solid circular badge with crisp theme-matched border
      ctx.beginPath();
      ctx.arc(mx, my, 7.2, 0, Math.PI * 2);
      ctx.fillStyle = fillHex;
      ctx.fill();
      ctx.strokeStyle = chartBadgeStroke;
      ctx.lineWidth = 1.6;
      ctx.stroke();

      ctx.font = '800 8.5px "JetBrains Mono", monospace';
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(isBuy ? 'B' : 'S', mx, my + 0.5);
    }
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.restore();
  }

  // True visible High / Low bounds text + optional EMA7 tag + accurate timeframe span label
  ctx.font = '600 11px "JetBrains Mono", monospace';
  ctx.fillStyle = chartLabel;
  ctx.fillText(`H ${formatUsdUnit(priceMax)}`, padX, 13);
  ctx.fillText(`L ${formatUsdUnit(priceMin)}`, padX, h - 6);
  if (showEma && emaPlot.length > 0) {
    ctx.font = '600 10px "JetBrains Mono", monospace';
    ctx.fillStyle = chartEma;
    const emaTag = `EMA7 ${formatUsdUnit(emaPlot[emaPlot.length - 1])}`;
    const tw = ctx.measureText(emaTag).width;
    ctx.fillText(emaTag, Math.max(padX + 95, w - padX - tw), 13);
  }
  ctx.font = '600 10px "JetBrains Mono", monospace';
  ctx.fillStyle = chartLabelMuted;
  const tfTw = ctx.measureText(tfSpanTag).width;
  ctx.fillText(tfSpanTag, Math.max(padX + 95, w - padX - tfTw), h - 6);

  // Interactive touch/mouse crosshair inspection overlay
  if (inspectNormX !== null && Number.isFinite(inspectNormX)) {
    const clampedX = Math.max(padX, Math.min(w - padX, inspectNormX * w));
    let snapX = clampedX;
    let snapPrice = activeCoin.price;
    let badgeLine1 = formatUsdUnit(activeCoin.price);
    let badgeLine2 = '';

    if (chartStyle === 'candles' && candles.length > 0) {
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
      badgeLine2 = `H ${formatUsdUnit(cd.high)} | L ${formatUsdUnit(cd.low)}`;
    } else if (series.length > 1) {
      const rawIdx = Math.round(((clampedX - padX) / plotW) * (series.length - 1));
      const idx = Math.max(0, Math.min(series.length - 1, rawIdx));
      snapX = padX + (idx / (series.length - 1)) * plotW;
      snapPrice = series[idx];
      const diffFromNow = snapPrice > 0 ? ((activeCoin.price - snapPrice) / snapPrice) * 100 : 0;
      badgeLine1 = formatUsdUnit(snapPrice);
      badgeLine2 =
        lang === 'en'
          ? `vs now ${diffFromNow >= 0 ? '+' : ''}${diffFromNow.toFixed(2)}%`
          : `к тек. ${diffFromNow >= 0 ? '+' : ''}${diffFromNow.toFixed(2)}%`;
    }

    const snapY = Math.max(padY, Math.min(h - padY, toY(snapPrice)));
    ctx.save();
    ctx.setLineDash([3, 3]);
    ctx.strokeStyle = chartCrosshair;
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
    ctx.fillStyle = chartAccent;
    ctx.fill();
    ctx.strokeStyle = chartBadgeStroke;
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

    ctx.fillStyle = chartTooltipBg;
    ctx.strokeStyle = chartCrosshair;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(boxX, boxY, boxW, boxH, 6);
    ctx.fill();
    ctx.stroke();

    ctx.font = '700 10px "JetBrains Mono", monospace';
    ctx.fillStyle = chartTooltipFg;
    ctx.fillText(badgeLine1, boxX + 7, boxY + 12);
    if (badgeLine2) {
      ctx.font = '600 9.5px "JetBrains Mono", monospace';
      ctx.fillStyle = chartTooltipSub;
      ctx.fillText(badgeLine2, boxX + 7, boxY + 24);
    }
    ctx.restore();
  }

  ctx.restore();
  return nextScale;
}
