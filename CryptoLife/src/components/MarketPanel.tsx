import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import {
  Zap,
  Briefcase,
  Lock,
  Timer,
  BookOpen,
} from 'lucide-react';
import type { PriceAlert } from '../utils/priceAlerts';
import { I18N, NEWS_ITEMS } from '../data/gameData';
import { getGlossaryBody } from '../data/glossaryData';
import { ConfirmDialog } from './ConfirmDialog';
import { EnergyIcon, MentalIcon } from './HudIcons';
import { MarketTradeJournal } from './market/MarketTradeJournal';
import type { WeeklyPnlSummaryPayload } from './market/TradingPnlCalendar';
import { TradingChallengeBar } from './market/TradingChallengeBar';
import { MarketSpotPanel } from './market/MarketSpotPanel';
import { MarketNewsBar } from './market/MarketNewsBar';
import { RookieMissionStrip } from './market/RookieMissionStrip';
import { MarketChartSection } from './market/MarketChartSection';
import { MarketMobileStickyDock } from './market/MarketMobileStickyDock';
import { BALANCE, getNewsAnalysisCost } from '../core/balance';
import type { CoinMarketStats } from '../core/marketFeed';
import { getOptionMaxStake } from '../core/options';
import { useClockMs } from '../utils/clockStore';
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
import {
  formatUsd,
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
  onShareWeek?: (summary: WeeklyPnlSummaryPayload) => void;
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
  onShareWeek,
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
  const [marketGuideOpen, setMarketGuideOpen] = useState(false);
  const tradeSwipeRef = useRef<{ x: number; y: number } | null>(null);
  const [coinPickerOpen, setCoinPickerOpen] = useState(false);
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
  const heldSellSlipRate =
    heldQty > 0 && activeCoin.price > 0
      ? m.spotSlipRate + getSpotOrderImpactSlip(state, heldQty * activeCoin.price)
      : m.spotSlipRate;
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

  const showMobileStickyDock =
    !tourSandboxActive && !(effectiveMarketTab === 'options' && Boolean(state.activeOption));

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

      {/* Compact First-60-Seconds Rookie Guide on the Exchange (auto-hides after 3 starter hits) */}
      {isRookieMarket && !tourSandboxActive && (
        <RookieMissionStrip
          state={state}
          coins={coins}
          activeCoin={activeCoin}
          onQuickPreset50={() => {
            playSfx?.('click');
            setSpotPresetFrac(0.5);
            setSpotQtyDraft(null);
            if (spotInputUnit === 'usd') {
              const targetUsd = Math.max(10, Number((state.balance * 0.5).toFixed(2)));
              setSpotQty(effectiveBuyPrice > 0 ? Number((targetUsd / effectiveBuyPrice).toFixed(6)) : 0);
            } else {
              const qty =
                heldQty > 0
                  ? Number((heldQty * 0.5).toFixed(6))
                  : effectiveBuyPrice > 0
                    ? Number(((state.balance * 0.5) / effectiveBuyPrice).toFixed(6))
                    : 0;
              setSpotQty(qty);
            }
          }}
          onOpenShopUpgrades={onOpenShopUpgrades}
        />
      )}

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
        <MarketChartSection
          state={state}
          coins={coins}
          activeCoin={activeCoin}
          nowMs={nowMs}
          priceTickSeq={priceTickSeq}
          marketStats={marketStats}
          whale={whale}
          isRookieMarket={isRookieMarket}
          tourSandboxActive={tourSandboxActive}
          pctChange={pctChange}
          heldQty={heldQty}
          avgEntry={avgEntry}
          unrealizedUsd={unrealizedUsd}
          unrealizedPct={unrealizedPct}
          activeCoinLimits={activeCoinLimits}
          effectiveMarketTab={effectiveMarketTab}
          effectiveSpotMode={effectiveSpotMode}
          buySpotQty={buySpotQty}
          spotImpactSlip={spotImpactSlip}
          spotFeeRate={spotFeeRate}
          heldSellSlipRate={heldSellSlipRate}
          netWorth={netWorth}
          spotPresetFrac={spotPresetFrac}
          priceAlerts={priceAlerts}
          onSelectCoin={onSelectCoin}
          onSetChartStyle={onSetChartStyle}
          onOpenCoinPicker={() => setCoinPickerOpen(true)}
          onAddPriceAlert={onAddPriceAlert}
          onRemovePriceAlert={onRemovePriceAlert}
          onQuickSellAll={() => {
            setSpotPresetFrac(1);
            setSpotQtyDraft(null);
          }}
          playSfx={playSfx}
        />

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
            <span className="font-semibold text-amber-200 truncate inline-flex items-center gap-1.5 min-w-0">
              {m.lowFocus && (
                <span className="inline-flex items-center gap-1 whitespace-nowrap">
                  <EnergyIcon className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {m.highStress
                      ? state.lang === 'en' ? 'Low energy' : 'Мало энергии'
                      : state.lang === 'en' ? 'Low energy — wider spread' : 'Мало энергии — шире спред'}
                  </span>
                </span>
              )}
              {m.lowFocus && m.highStress && <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>}
              {m.highStress && (
                <span className="inline-flex items-center gap-1 whitespace-nowrap">
                  <MentalIcon className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {m.lowFocus
                      ? state.lang === 'en' ? 'High stress' : 'Стресс'
                      : state.lang === 'en' ? 'High stress — extra fee' : 'Высокий стресс — доп. комиссия'}
                  </span>
                </span>
              )}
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
          <MarketSpotPanel
            state={state}
            activeCoin={activeCoin}
            isRookieMarket={isRookieMarket}
            limitOrdersUnlocked={limitOrdersUnlocked}
            effectiveSpotMode={effectiveSpotMode}
            maxLimitOrders={maxLimitOrders}
            spotLiquidDepthUsd={spotLiquidDepthUsd}
            spotFeeRate={spotFeeRate}
            spotInputUnit={spotInputUnit}
            spotQty={spotQty}
            spotQtyDraft={spotQtyDraft}
            spotPresetFrac={spotPresetFrac}
            limitPriceInput={limitPriceInput}
            buySpotQty={buySpotQty}
            sellSpotQty={sellSpotQty}
            effectiveBuyPrice={effectiveBuyPrice}
            spotBuyFocusCost={spotBuyFocusCost}
            spotSellFocusCost={spotSellFocusCost}
            totalMarketSlip={totalMarketSlip}
            heldSellSlipRate={heldSellSlipRate}
            fatigueSlipRate={m.spotSlipRate}
            spotCooldownLeftSec={spotCooldownLeftSec}
            spotBuyEstUsd={spotBuyEstUsd}
            spotSellEstUsd={spotSellEstUsd}
            spotSellEstPnl={spotSellEstPnl}
            tourSandboxActive={tourSandboxActive}
            heldQty={heldQty}
            avgEntry={avgEntry}
            onChangeSpotOrderMode={(mode) => {
              setSpotOrderMode(mode);
              onSpotOrderModeChange?.(mode);
            }}
            onChangeSpotInputUnit={setSpotInputUnit}
            onChangeSpotQty={setSpotQty}
            onChangeSpotQtyDraft={setSpotQtyDraft}
            onChangeSpotPresetFrac={setSpotPresetFrac}
            onChangeLimitPriceInput={setLimitPriceInput}
            onSubmitSpotOrder={submitSpotOrder}
            onCancelLimitOrder={onCancelLimitOrder}
            onSetSpotProtection={onSetSpotProtection}
            onOpenShopUpgrades={onOpenShopUpgrades}
            playSfx={playSfx}
          />
        )}
      </div>

      {/* Collapsible News + Whale Strip (positioned below chart & order terminal so trading controls fit without scrolling) */}
      <MarketNewsBar
        state={state}
        activeCoinId={activeCoin.id}
        newsUnlocked={newsUnlocked}
        newsCost={newsCost}
        whale={whale}
        propNowMs={propNowMs}
        onSelectCoin={onSelectCoin}
        onAnalyzeNews={onAnalyzeNews}
        playSfx={playSfx}
      />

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
        dailyPnlHistory={state.dailyPnlHistory}
        hasClan={hasClan}
        onShareTrade={onShareTrade}
        onShareWeek={onShareWeek}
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
        <MarketMobileStickyDock
          state={state}
          coins={coins}
          activeCoin={activeCoin}
          propNowMs={propNowMs}
          effectiveMarketTab={effectiveMarketTab}
          effectiveSpotMode={effectiveSpotMode}
          spotCooldownLeftSec={spotCooldownLeftSec}
          buySpotQty={buySpotQty}
          sellSpotQty={sellSpotQty}
          spotBuyEstUsd={spotBuyEstUsd}
          spotSellEstUsd={spotSellEstUsd}
          spotSellEstPnl={spotSellEstPnl}
          activePos={activePos}
          activePosPnl={activePosPnl}
          activePosRoe={activePosRoe}
          effectiveFutMargin={effectiveFutMargin}
          tpInput={tpInput}
          slInput={slInput}
          optMaxAllowed={optMaxAllowed}
          optDur={optDur}
          effectiveOptStake={effectiveOptStake}
          onSubmitSpotOrder={submitSpotOrder}
          onOpenFutures={onOpenFutures}
          onCloseFutures={onCloseFutures}
          onOpenOption={onOpenOption}
        />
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
    a.dailyPnlHistory === b.dailyPnlHistory &&
    a.tradingChallenge === b.tradingChallenge &&
    a.tutorialDone === b.tutorialDone &&
    a.stats === b.stats
  );
});
