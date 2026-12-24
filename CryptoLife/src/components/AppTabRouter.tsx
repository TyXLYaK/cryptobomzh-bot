import React, { Suspense, useCallback } from 'react';
import { MarketModeBar } from './MarketModeBar';
import { LazyErrorBoundary, lazyRetry } from '../utils/lazyRetry';
import { I18N } from '../data/gameData';
import type { StoryChapter } from '../data/storyData';
import type { TourContextId } from '../data/tourData';
import type { CoinMarketStats } from '../core/marketFeed';
import { hasGridBotActionableBadge } from '../core/gridBot';
import { hasStakingActionableBadge } from '../core/staking';
import type { CommandResult, GameCommand } from '../core/commands';
import type {
  ChartStyle,
  Coin,
  CoinId,
  DonateTab,
  FeatureUnlockId,
  GameState,
  MarketTradeTab,
  MinigameId,
  SpotOrderMode,
  StakingTermId,
} from '../types/game';
import { formatUsd, hasClan } from '../utils/gameEngine';
import { hasSession } from '../utils/api/transport';
import type { MinigamesSummaryResponse } from '../utils/api/minigamesSummaryApi';
import { hasNativeRewardedAdBridge, isRewardedAdsEnabled, type StoreChannel } from '../utils/ads';
import { openExternalUrl } from '../utils/appUpdate';
import type { PriceAlert } from '../utils/priceAlerts';
import type { SoundKind } from '../utils/soundFx';
import { buildTelegramMiniAppLink, telegram } from '../utils/telegram';
import type { useBillingActions } from '../hooks/useBillingActions';
import type { useGameActionHandlers } from '../hooks/useGameActionHandlers';
import type { useSocialSync } from '../hooks/useSocialSync';
import type { MinimizedMinigameRoom } from '../hooks/useMinimizedMinigameRoom';
import type { NavMenuKey } from './NavMenus';
import type { P2PSubtab } from './P2PPanel';
import type { ShopCategory } from './ShopPanel';
import type { SharePreviewRequest } from './modals/ShareCardPreviewModal';

// Tab panels — loaded on demand with automatic retry on transient fetch errors
const HomePanel = lazyRetry(() =>
  import('./HomePanel').then((m) => ({ default: m.HomePanel }))
);
const MarketPanel = lazyRetry(() =>
  import('./MarketPanel').then((m) => ({ default: m.MarketPanel }))
);
const ListingPanel = lazyRetry(() =>
  import('./ListingPanel').then((m) => ({ default: m.ListingPanel }))
);
const StakingPanel = lazyRetry(() =>
  import('./StakingPanel').then((m) => ({ default: m.StakingPanel }))
);
const GridBotPanel = lazyRetry(() =>
  import('./GridBotPanel').then((m) => ({ default: m.GridBotPanel }))
);
const P2PPanel = lazyRetry(() =>
  import('./P2PPanel').then((m) => ({ default: m.P2PPanel }))
);
const ShopPanel = lazyRetry(() =>
  import('./ShopPanel').then((m) => ({ default: m.ShopPanel }))
);
const MoneyPanel = lazyRetry(() =>
  import('./MoneyPanel').then((m) => ({ default: m.MoneyPanel }))
);
const JobsPanel = lazyRetry(() =>
  import('./JobsPanel').then((m) => ({ default: m.JobsPanel }))
);
const DonatePanel = lazyRetry(() =>
  import('./DonatePanel').then((m) => ({ default: m.DonatePanel }))
);
const ReferralPanel = lazyRetry(() =>
  import('./ReferralPanel').then((m) => ({ default: m.ReferralPanel }))
);
const SocialPanel = lazyRetry(() =>
  import('./SocialPanel').then((m) => ({ default: m.SocialPanel }))
);
const FriendsTab = lazyRetry(() =>
  import('./FriendsTab').then((m) => ({ default: m.FriendsTab }))
);
const SeasonPassPanel = lazyRetry(() =>
  import('./SeasonPassPanel').then((m) => ({ default: m.SeasonPassPanel }))
);
const ClanPanel = lazyRetry(() =>
  import('./ClanPanel').then((m) => ({ default: m.ClanPanel }))
);
const TournamentsPanel = lazyRetry(() =>
  import('./TournamentsPanel').then((m) => ({ default: m.TournamentsPanel }))
);
const MinigamesHub = lazyRetry(() =>
  import('./MinigamesHub').then((m) => ({ default: m.MinigamesHub }))
);

const TabSkeleton: React.FC = () => (
  <div className="min-h-[320px] rounded-2xl bg-[#0c101b] border border-slate-800/80 p-4 space-y-3 animate-pulse">
    <div className="h-5 w-40 rounded-lg bg-slate-800/80" />
    <div className="h-24 rounded-xl bg-slate-900/80" />
    <div className="grid grid-cols-2 gap-2.5">
      <div className="h-20 rounded-xl bg-slate-900/80" />
      <div className="h-20 rounded-xl bg-slate-900/80" />
    </div>
  </div>
);

export interface AppTabRouterProps {
  state: GameState;
  coins: Coin[];
  playerName: string;
  stateRef: React.MutableRefObject<GameState>;
  priceTickSeq: number;
  marketStats: Partial<Record<CoinId, CoinMarketStats>>;
  unlockedFeatures: Record<FeatureUnlockId, boolean>;
  isTourSandbox: boolean;
  storeChannel: StoreChannel;
  communityChannelUrl: string | null;
  p2pSubtab: P2PSubtab;
  setP2PSubtab: React.Dispatch<React.SetStateAction<P2PSubtab>>;
  shopJumpRequest: { category: ShopCategory; seq: number } | null;
  setShopJumpRequest: React.Dispatch<
    React.SetStateAction<{ category: ShopCategory; seq: number } | null>
  >;
  donateSectionReq?: { tab: DonateTab; framesSubtab?: 'profile' | 'messages' | 'names' | 'stickers' | 'themes'; seq: number } | null;
  onOpenDonateThemes?: () => void;
  requestedSpotMode: { mode: SpotOrderMode; seq: number } | null;
  requestedTpSl: { open: boolean; seq: number } | null;
  requestedMarketGuide: { open: boolean; seq: number } | null;
  priceAlerts: PriceAlert[];
  onAddPriceAlert: (coinId: CoinId, targetPrice: number) => void;
  onRemovePriceAlert: (alertId: string) => void;
  activeMinigame: MinigameId;
  setActiveMinigame: React.Dispatch<React.SetStateAction<MinigameId>>;
  onMinigameMatchActiveChange?: (active: boolean) => void;
  onMinimizeMinigameRoom?: (info: Omit<MinimizedMinigameRoom, 'started'>) => void;
  onMinigameRoomActiveCode?: (code: string) => void;
  minigamesSummary: MinigamesSummaryResponse;
  pendingMafiaCode: string | null;
  setPendingMafiaCode: React.Dispatch<React.SetStateAction<string | null>>;
  pendingBattleshipCode: string | null;
  setPendingBattleshipCode: React.Dispatch<React.SetStateAction<string | null>>;
  pendingRaceCode: string | null;
  setPendingRaceCode: React.Dispatch<React.SetStateAction<string | null>>;
  social: ReturnType<typeof useSocialSync>;
  billing: ReturnType<typeof useBillingActions>;
  actions: ReturnType<typeof useGameActionHandlers>;
  tourContext: TourContextId | null;
  seenAutoToursRef: React.MutableRefObject<Set<TourContextId>>;
  launchSmartTour: (ctx: TourContextId) => void;
  setMoreMenuOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setOpenNavMenu: React.Dispatch<React.SetStateAction<NavMenuKey | null>>;
  setManualStoryChapter: React.Dispatch<React.SetStateAction<StoryChapter | null>>;
  setStoryModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
  handleLockedFeature: (id: FeatureUnlockId) => void;
  handleOpenMarketFromHome: () => void;
  handleOpenShopCategory: (category: ShopCategory) => void;
  handleOpenShopUpgrades: () => void;
  handleOpenDailyWithSfx: () => void;
  handleOpenRoadmapWithSfx: () => void;
  handleRequestRegisterAuth: () => void;
  handleSelectMarketCoin: (coinId: CoinId) => void;
  handleSetChartStyle: (style: ChartStyle) => void;
  updateAndSave: (updater: (prev: GameState) => GameState, customCoins?: Coin[], immediateSync?: boolean) => void;
  dispatch: (cmd: GameCommand) => CommandResult;
  triggerCelebration: () => void;
  notify: (msg: string) => void;
  playSfx: (kind: SoundKind, extra?: { mult?: number }) => void;
  onOpenSharePreview?: (req: SharePreviewRequest) => void;
}

export const AppTabRouter: React.FC<AppTabRouterProps> = ({
  state,
  coins,
  playerName,
  stateRef,
  priceTickSeq,
  marketStats,
  unlockedFeatures,
  isTourSandbox,
  storeChannel,
  communityChannelUrl,
  p2pSubtab,
  setP2PSubtab,
  shopJumpRequest,
  setShopJumpRequest,
  donateSectionReq = null,
  onOpenDonateThemes,
  requestedSpotMode,
  requestedTpSl,
  requestedMarketGuide,
  priceAlerts,
  onAddPriceAlert,
  onRemovePriceAlert,
  activeMinigame,
  setActiveMinigame,
  onMinigameMatchActiveChange,
  onMinimizeMinigameRoom,
  onMinigameRoomActiveCode,
  minigamesSummary,
  pendingMafiaCode,
  setPendingMafiaCode,
  pendingBattleshipCode,
  setPendingBattleshipCode,
  pendingRaceCode,
  setPendingRaceCode,
  social,
  billing,
  actions,
  tourContext,
  seenAutoToursRef,
  launchSmartTour,
  setMoreMenuOpen,
  setOpenNavMenu,
  setManualStoryChapter,
  setStoryModalOpen,
  handleLockedFeature,
  handleOpenMarketFromHome,
  handleOpenShopCategory,
  handleOpenShopUpgrades,
  handleOpenDailyWithSfx,
  handleOpenRoadmapWithSfx,
  handleRequestRegisterAuth,
  handleSelectMarketCoin,
  handleSetChartStyle,
  updateAndSave,
  dispatch,
  triggerCelebration,
  notify,
  playSfx,
  onOpenSharePreview,
}) => {
  const handleOpenGridBot = useCallback(
    (params: {
      coinId: CoinId;
      lowerPrice: number;
      upperPrice: number;
      levels: number;
      budgetUsd: number;
      stopLossBelowPct: number | null;
    }) => {
      dispatch({ type: 'openGridBot', ...params, nowMs: Date.now() });
    },
    [dispatch]
  );

  const handleHarvestGridBot = useCallback(
    (botId: string) => {
      dispatch({ type: 'harvestGridBotProfit', botId, nowMs: Date.now() });
    },
    [dispatch]
  );

  const handleStopGridBot = useCallback(
    (botId: string, keepCoins: boolean) => {
      dispatch({ type: 'stopGridBot', botId, keepCoins, nowMs: Date.now() });
    },
    [dispatch]
  );

  const handleOpenStake = useCallback(
    (coinId: CoinId, termId: StakingTermId, qty: number) => {
      dispatch({ type: 'openStake', coinId, termId, qty, nowMs: Date.now() });
    },
    [dispatch]
  );

  const handleClaimStake = useCallback(
    (positionId: string) => {
      dispatch({ type: 'claimStakeReward', positionId, nowMs: Date.now() });
    },
    [dispatch]
  );

  const handleCompoundStake = useCallback(
    (positionId: string) => {
      dispatch({ type: 'compoundStake', positionId, nowMs: Date.now() });
    },
    [dispatch]
  );

  const handleUnstake = useCallback(
    (positionId: string, confirmEarly?: boolean) => {
      dispatch({ type: 'unstakePosition', positionId, confirmEarly, nowMs: Date.now() });
    },
    [dispatch]
  );

  const handleGoToExchange = useCallback(() => {
    playSfx('nav');
    updateAndSave((s) => ({ ...s, marketTradeTab: 'spot' }));
  }, [playSfx, updateAndSave]);

  return (
    <LazyErrorBoundary
      lang={state.lang}
      resetKey={`${state.activeTab}:${state.marketTradeTab}:${state.citySubtab}`}
    >
      <Suspense fallback={<TabSkeleton />}>
        {state.activeTab === 'home' && (
          <HomePanel
            state={state}
            coins={coins}
            onGoToExchange={handleOpenMarketFromHome}
            onOpenShopCategory={handleOpenShopCategory}
            onOpenStoryDiary={() => {
              playSfx('nav');
              void import('../data/storyData').then(({ getNextUnseenStoryChapter }) => {
                setManualStoryChapter(getNextUnseenStoryChapter(state));
                setStoryModalOpen(true);
              });
            }}
            onOpenDaily={handleOpenDailyWithSfx}
            onOpenRoadmap={handleOpenRoadmapWithSfx}
            onNavigateRoadmap={(tab, citySubtab, socialSubtab, extra) => {
              if (extra?.shopCategory) {
                setShopJumpRequest((prev) => ({
                  category: extra.shopCategory!,
                  seq: (prev?.seq ?? 0) + 1,
                }));
              }
              if (tab === 'market' && extra?.marketTab && extra.marketTab !== 'spot') {
                const sub = extra.marketTab;
                if (sub === 'p2p' && !unlockedFeatures.p2p) {
                  handleLockedFeature('p2p');
                  return;
                }
                if (sub === 'staking' && !unlockedFeatures.staking) {
                  handleLockedFeature('staking');
                  return;
                }
                if (sub === 'grid' && !unlockedFeatures.grid_bot) {
                  handleLockedFeature('grid_bot');
                  return;
                }
                if (sub === 'futures' && !unlockedFeatures.futures) {
                  handleLockedFeature('futures');
                  return;
                }
                if (sub === 'options' && !unlockedFeatures.options) {
                  handleLockedFeature('options');
                  return;
                }
                if (sub === 'listing' && !unlockedFeatures.listing) {
                  handleLockedFeature('listing');
                  return;
                }
                playSfx('nav');
                setMoreMenuOpen(false);
                setOpenNavMenu(null);
                updateAndSave((s) => ({
                  ...s,
                  activeTab: 'market',
                  marketTradeTab: sub,
                }));
                return;
              }
              actions.handleSwitchTab(tab, citySubtab, socialSubtab);
              if (tab === 'market' && extra?.marketTab === 'spot') {
                updateAndSave((s) => ({ ...s, marketTradeTab: 'spot' }));
              }
            }}
            showRewardedAdCta={
              social.sessionReady && isRewardedAdsEnabled(storeChannel) && hasNativeRewardedAdBridge()
            }
            adsRemaining={Math.max(0, billing.dailyAdsLimit - billing.dailyAdsUsed)}
            adCooldownSec={billing.adCooldownSec}
            adBusy={billing.adBusy}
            onWatchRewardedAd={billing.handleWatchRewardedAd}
            sessionReady={social.sessionReady}
            isTelegram={telegram.isActive()}
            onRequestAuth={handleRequestRegisterAuth}
          />
        )}

        {state.activeTab === 'market' && (() => {
          const showMarketServicesSwitcher =
            unlockedFeatures.clans ||
            unlockedFeatures.staking ||
            unlockedFeatures.p2p ||
            unlockedFeatures.grid_bot ||
            unlockedFeatures.listing;
          const isTradingTerminalActive =
            state.marketTradeTab === 'spot' ||
            state.marketTradeTab === 'futures' ||
            state.marketTradeTab === 'options' ||
            !['p2p', 'listing', 'staking', 'grid'].includes(state.marketTradeTab) ||
            (state.marketTradeTab === 'staking' && !unlockedFeatures.staking) ||
            (state.marketTradeTab === 'grid' && !unlockedFeatures.grid_bot) ||
            (state.marketTradeTab === 'p2p' && !unlockedFeatures.p2p) ||
            (state.marketTradeTab === 'listing' && !unlockedFeatures.listing);
          const stakingBadge = unlockedFeatures.staking && hasStakingActionableBadge(state.stakingPositions);
          const gridBadge = unlockedFeatures.grid_bot && hasGridBotActionableBadge(state.gridBots, coins);

          const allMarketSections = [
            {
              key: 'exchange',
              active: isTradingTerminalActive,
              unlocked: true,
              icon: '📈',
              label: state.lang === 'en' ? 'Exchange' : 'Биржа',
              subtitle:
                state.lang === 'en'
                  ? 'Spot | Futures | Options'
                  : 'Спот | Фьючерсы | Опционы',
              dot: Boolean(state.futuresPos) || Boolean(state.activeOption),
              activeCls: 'bg-emerald-500 text-slate-950',
              onClick: () => {
                if (!isTradingTerminalActive) {
                  playSfx('nav');
                  updateAndSave((s) => ({ ...s, marketTradeTab: 'spot' }));
                }
              },
            },
            {
              key: 'staking',
              active: state.marketTradeTab === 'staking' && unlockedFeatures.staking,
              unlocked: unlockedFeatures.staking,
              icon: '🪙',
              label: state.lang === 'en' ? 'Staking' : 'Стейкинг',
              subtitle:
                state.lang === 'en' ? 'Daily coin yield %' : 'Доход % в день',
              dot: stakingBadge,
              activeCls: 'bg-teal-500 text-slate-950',
              onClick: () => {
                if (!unlockedFeatures.staking) {
                  handleLockedFeature('staking');
                  return;
                }
                if (state.marketTradeTab !== 'staking') playSfx('nav');
                updateAndSave((s) => ({ ...s, marketTradeTab: 'staking' }));
              },
            },
            {
              key: 'p2p',
              active: state.marketTradeTab === 'p2p' && unlockedFeatures.p2p,
              unlocked: unlockedFeatures.p2p,
              icon: '🤝',
              label: 'P2P',
              subtitle:
                state.lang === 'en' ? 'Player-to-player deals' : 'Обмен с игроками',
              dot: unlockedFeatures.p2p && state.userP2pOrders.length > 0,
              activeCls: 'bg-amber-400 text-slate-950',
              onClick: () => {
                if (!unlockedFeatures.p2p) {
                  handleLockedFeature('p2p');
                  return;
                }
                if (state.marketTradeTab !== 'p2p') playSfx('nav');
                updateAndSave((s) => ({ ...s, marketTradeTab: 'p2p' }));
              },
            },
            {
              key: 'grid',
              active: state.marketTradeTab === 'grid' && unlockedFeatures.grid_bot,
              unlocked: unlockedFeatures.grid_bot,
              icon: '🤖',
              label: state.lang === 'en' ? 'Grid Bot' : 'Грид-бот',
              subtitle:
                state.lang === 'en' ? 'Auto range grid trading' : 'Авто-сетка во флете',
              dot: gridBadge,
              activeCls: 'bg-cyan-400 text-slate-950',
              onClick: () => {
                if (!unlockedFeatures.grid_bot) {
                  handleLockedFeature('grid_bot');
                  return;
                }
                if (state.marketTradeTab !== 'grid') playSfx('nav');
                updateAndSave((s) => ({ ...s, marketTradeTab: 'grid' }));
              },
            },
            {
              key: 'listing',
              active: state.marketTradeTab === 'listing' && unlockedFeatures.listing,
              unlocked: unlockedFeatures.listing,
              icon: '🚀',
              label: state.lang === 'en' ? 'Listing' : 'Листинг',
              subtitle:
                state.lang === 'en' ? 'Early token launches' : 'Запуск новых токенов',
              dot: Boolean(state.activeListing),
              activeCls: 'bg-indigo-500 text-white',
              onClick: () => {
                if (!unlockedFeatures.listing) {
                  handleLockedFeature('listing');
                  return;
                }
                if (state.marketTradeTab !== 'listing') playSfx('nav');
                updateAndSave((s) => ({ ...s, marketTradeTab: 'listing' }));
              },
            },
          ];

          const unlockedSections = allMarketSections.filter((m) => m.unlocked);
          const nextLockedSection = allMarketSections.find((m) => !m.unlocked);
          const visibleMarketSections = nextLockedSection
            ? [...unlockedSections, nextLockedSection]
            : unlockedSections;

          const sectionSwitcherEl = showMarketServicesSwitcher ? (
            <MarketModeBar lang={state.lang} items={visibleMarketSections} align="right" />
          ) : null;

          const isSubServiceView =
            (state.marketTradeTab === 'staking' && unlockedFeatures.staking) ||
            (state.marketTradeTab === 'grid' && unlockedFeatures.grid_bot) ||
            (state.marketTradeTab === 'p2p' && unlockedFeatures.p2p) ||
            (state.marketTradeTab === 'listing' && unlockedFeatures.listing);

          return (
            <div className="space-y-1.5 sm:space-y-2">
              {isSubServiceView && (
                <div className="flex items-center justify-between gap-2 px-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      playSfx('nav');
                      updateAndSave((s) => ({ ...s, marketTradeTab: 'spot' }));
                    }}
                    className="h-8 px-2.5 rounded-lg bg-[#0c101b] hover:bg-slate-800/90 border border-slate-700/80 text-[11px] font-bold text-slate-200 inline-flex items-center gap-1 transition active:scale-95"
                  >
                    <span>←</span>
                    <span>{state.lang === 'en' ? 'Exchange' : 'На биржу'}</span>
                  </button>
                  {sectionSwitcherEl}
                </div>
              )}

              {state.marketTradeTab === 'grid' && unlockedFeatures.grid_bot ? (
                <GridBotPanel
                  state={state}
                  coins={coins}
                  playSfx={playSfx}
                  onOpenBot={handleOpenGridBot}
                  onHarvestProfit={handleHarvestGridBot}
                  onStopBot={handleStopGridBot}
                />
              ) : state.marketTradeTab === 'staking' && unlockedFeatures.staking ? (
                <StakingPanel
                  state={state}
                  coins={coins}
                  playSfx={playSfx}
                  onOpenStake={handleOpenStake}
                  onClaimReward={handleClaimStake}
                  onCompound={handleCompoundStake}
                  onUnstake={handleUnstake}
                  onGoToExchange={handleGoToExchange}
                />
              ) : state.marketTradeTab === 'p2p' && unlockedFeatures.p2p ? (
                <P2PPanel
                  state={state}
                  coins={coins}
                  sessionReady={social.sessionReady}
                  subtab={p2pSubtab}
                  onSetSubtab={(sub) => {
                    playSfx('nav');
                    setP2PSubtab(sub);
                  }}
                  onApplyServerDelta={actions.handleApplyP2PServerDelta}
                  onUpdateTrust={actions.handleUpdateP2PTrust}
                  notify={notify}
                  playSfx={playSfx}
                />
              ) : state.marketTradeTab === 'listing' && unlockedFeatures.listing ? (
                <ListingPanel
                  state={state}
                  coins={coins}
                  onSetStake={actions.handleSetListingStake}
                  onEnterListing={actions.handleEnterListing}
                  onSellListing={actions.handleSellListing}
                />
              ) : (
                <MarketPanel
                  state={state}
                  coins={coins}
                  priceTickSeq={priceTickSeq}
                  marketStats={marketStats}
                  futuresUnlocked={unlockedFeatures.futures}
                  limitOrdersUnlocked={unlockedFeatures.limit_orders}
                  optionsUnlocked={unlockedFeatures.options}
                  hideInnerModeTabs={false}
                  sectionSwitcher={sectionSwitcherEl}
                  onLockedFeature={handleLockedFeature}
                  onSelectCoin={handleSelectMarketCoin}
                  onSetMarketTab={(tab: MarketTradeTab) => {
                    if (tab === 'futures' && !unlockedFeatures.futures) {
                      handleLockedFeature('futures');
                      return;
                    }
                    if (tab === 'options' && !unlockedFeatures.options) {
                      handleLockedFeature('options');
                      return;
                    }
                    if (tab === 'listing' && !unlockedFeatures.listing) {
                      handleLockedFeature('listing');
                      return;
                    }
                    if (tab === 'p2p' && !unlockedFeatures.p2p) {
                      handleLockedFeature('p2p');
                      return;
                    }
                    if (tab === 'staking' && !unlockedFeatures.staking) {
                      handleLockedFeature('staking');
                      return;
                    }
                    if (tab === 'grid' && !unlockedFeatures.grid_bot) {
                      handleLockedFeature('grid_bot');
                      return;
                    }
                    playSfx('nav');
                    updateAndSave((s) => ({ ...s, marketTradeTab: tab }));
                  }}
                  onSetChartStyle={handleSetChartStyle}
                  onAnalyzeNews={actions.handleAnalyzeNews}
                  onOpenFutures={actions.handleOpenFutures}
                  onUpdateFuturesTpSl={actions.handleUpdateFuturesTpSl}
                  onCloseFutures={actions.handleCloseFutures}
                  onSetLeverage={actions.handleSetLeverage}
                  onSpotTrade={actions.handleSpotTrade}
                  onSetSpotProtection={actions.handleSetSpotProtection}
                  onStartTradingChallenge={actions.handleStartTradingChallenge}
                  onClaimTradingChallenge={actions.handleClaimTradingChallenge}
                  onOpenShopUpgrades={handleOpenShopUpgrades}
                  onOpenConsumablesShop={() => handleOpenShopCategory('consumables')}
                  onSleep={actions.handleSleep}
                  onCreateLimitOrder={actions.handleCreateLimitOrder}
                  onCancelLimitOrder={actions.handleCancelLimitOrder}
                  onOpenOption={actions.handleOpenOption}
                  onSetOptionStake={actions.handleSetOptionStake}
                  onSetOptionDuration={actions.handleSetOptionDuration}
                  onShareTrade={actions.handleShareTrade}
                  onShareWeek={
                    onOpenSharePreview
                      ? async (summary) => {
                          const { renderWeeklyPnlCardBlob } = await import('../utils/shareCard');
                          const displayName = (playerName && playerName.trim()) || 'Trader';
                          const clanTag = state.customSyndicate?.tag || null;
                          onOpenSharePreview({
                            kind: 'weekly_pnl',
                            initialLang: state.lang,
                            fileName: 'cryptohobo-weekly-pnl.png',
                            renderBlob: (lang, mimeType) =>
                              renderWeeklyPnlCardBlob(
                                {
                                  lang,
                                  playerName: displayName,
                                  clanTag,
                                  totalPnlUsd: summary.totalPnlUsd,
                                  greenDays: summary.greenDays,
                                  redDays: summary.redDays,
                                  bestDayUsd: summary.bestDayUsd,
                                  dateRangeLabel: summary.dateRangeLabel,
                                  days: summary.days.map((d) => ({
                                    label: d.label,
                                    pnlUsd: d.pnlUsd,
                                  })),
                                },
                                mimeType
                              ),
                            buildMeta: (lang) => {
                              const en = lang === 'en';
                              const sign = summary.totalPnlUsd >= 0 ? '+' : '-';
                              const val = `${sign}${formatUsd(Math.abs(summary.totalPnlUsd))}`;
                              return {
                                title: en ? 'Weekly PnL Recap' : 'Итог недели · PnL',
                                caption: en
                                  ? `Weekly PnL: ${val} (${summary.greenDays}+ / ${summary.redDays}-)`
                                  : `PnL за неделю: ${val} (${summary.greenDays}+ / ${summary.redDays}-)`,
                                fallbackText: en
                                  ? `My weekly CryptoHobo PnL: ${val} (${summary.greenDays} green / ${summary.redDays} red days)`
                                  : `Мой PnL за неделю в CryptoHobo: ${val} (${summary.greenDays} в плюсе / ${summary.redDays} в минусе)`,
                                buttonText: en ? '📈 Open CryptoHobo' : '📈 Открыть CryptoHobo',
                              };
                            },
                          });
                        }
                      : undefined
                  }
                  hasClan={hasClan(state)}
                  requestedSpotMode={requestedSpotMode}
                  requestedTpSl={requestedTpSl}
                  requestedMarketGuide={requestedMarketGuide}
                  tourSandboxActive={isTourSandbox}
                  priceAlerts={priceAlerts}
                  onAddPriceAlert={onAddPriceAlert}
                  onRemovePriceAlert={onRemovePriceAlert}
                  playSfx={playSfx}
                  onSpotOrderModeChange={(mode) => {
                    if (
                      mode === 'limit' &&
                      stateRef.current.tutorialDone &&
                      !seenAutoToursRef.current.has('market:limit') &&
                      !tourContext
                    ) {
                      window.setTimeout(() => launchSmartTour('market:limit'), 140);
                    }
                  }}
                />
              )}
            </div>
          );
        })()}

        {state.activeTab === 'city' && (
          <div className="space-y-2 sm:space-y-2.5">
            <div className="grid grid-cols-3 border-b border-slate-800/90 bg-[#0a0f1c]/70 rounded-t-xl">
              {([
                {
                  key: 'shop' as const,
                  active: state.citySubtab === 'shop',
                  unlocked: true,
                  icon: '🛒',
                  label: state.lang === 'en' ? 'Shop' : 'Магазин',
                  onClick: () => actions.handleSwitchTab('city', 'shop'),
                },
                {
                  key: 'money' as const,
                  active: state.citySubtab === 'money',
                  unlocked: unlockedFeatures.bank,
                  icon: '🏦',
                  label: state.lang === 'en' ? 'Bank' : 'Банк',
                  onClick: () => actions.handleSwitchTab('city', 'money'),
                },
                {
                  key: 'jobs' as const,
                  active: state.citySubtab === 'jobs',
                  unlocked: true,
                  icon: '🧹',
                  label: state.lang === 'en' ? 'Side Jobs' : 'Подработки',
                  onClick: () => actions.handleSwitchTab('city', 'jobs'),
                },
              ]).map((m) => (
                <button
                  key={m.key}
                  type="button"
                  onClick={m.onClick}
                  className={`relative min-h-[42px] sm:min-h-[40px] flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 py-1.5 px-1.5 sm:px-2.5 rounded-t-xl text-[11px] sm:text-xs font-extrabold leading-tight transition ${
                    !m.unlocked
                      ? 'text-slate-500 hover:text-slate-300'
                      : m.active
                        ? 'text-white bg-white/[0.055] after:absolute after:inset-x-2.5 after:bottom-0 after:h-[2.5px] after:rounded-full after:bg-emerald-400'
                        : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <span className="text-sm sm:text-xs leading-none shrink-0">{m.icon}</span>
                  <span className="text-center whitespace-nowrap">{m.label}</span>
                  {!m.unlocked && (
                    <span className="absolute top-1.5 right-1.5 sm:static text-[9px] sm:text-[10px] leading-none">
                      🔒
                    </span>
                  )}
                </button>
              ))}
            </div>

            {state.citySubtab === 'shop' ? (
              <ShopPanel
                state={state}
                requestedCategory={shopJumpRequest}
                onBuyConsumable={actions.handleBuyConsumable}
                onBuyUpgrade={actions.handleBuyUpgrade}
                onBuyHousing={actions.handleBuyHousing}
                onBuyCar={actions.handleBuyCar}
                onBuyClothing={actions.handleBuyClothing}
                onEquipClothing={actions.handleEquipClothing}
                onBuyUiTheme={actions.handleBuyUiTheme}
                onEquipUiTheme={actions.handleEquipUiTheme}
                onOpenPremiumThemes={onOpenDonateThemes}
                playSfx={playSfx}
              />
            ) : state.citySubtab === 'jobs' ? (
              <JobsPanel
                state={state}
                coins={coins}
                tourSandboxActive={isTourSandbox}
                onSideJob={actions.handleSideJob}
                onGoToExchange={handleOpenMarketFromHome}
                onOpenConsumablesShop={() => handleOpenShopCategory('consumables')}
                onSleep={actions.handleSleep}
              />
            ) : (
              <MoneyPanel
                state={state}
                tourSandboxActive={isTourSandbox}
                onBorrow={actions.handleBorrow}
                onRepay={actions.handleRepay}
                onBuyPrestige={(id) => dispatch({ type: 'buyPrestige', id })}
              />
            )}
          </div>
        )}

        {state.activeTab === 'donate' && (
          <DonatePanel
            state={state}
            playerName={playerName}
            busySkuId={billing.busyDonateSkuId}
            storeChannel={storeChannel}
            starsBalance={billing.starsWalletBalance}
            dailyAdsUsed={billing.dailyAdsUsed}
            dailyAdsLimit={billing.dailyAdsLimit}
            adCooldownSec={billing.adCooldownSec}
            adCountdownSec={billing.adCountdownSec}
            adBusy={billing.adBusy}
            promoBusy={billing.promoBusy}
            rubPaymentsEnabled={billing.rubPaymentsEnabled}
            pendingRubPayment={billing.pendingRubPayment}
            checkingPendingPayment={billing.checkingPendingPayment}
            sessionReady={social.sessionReady}
            communityUrl={communityChannelUrl ?? undefined}
            onRequestAuth={handleRequestRegisterAuth}
            onOpenCommunity={
              communityChannelUrl
                ? () => void openExternalUrl(communityChannelUrl)
                : undefined
            }
            onWatchRewardedAd={billing.handleWatchRewardedAd}
            onOpenTopUp={
              storeChannel === 'google_play'
                ? undefined
                : (forSku) => billing.setStarsTopUpState({ open: true, forSku: forSku ?? null })
            }
            onRecheckPendingPayment={billing.handleRecheckPendingPayment}
            onDismissPendingPayment={billing.handleDismissPendingPayment}
            onRedeemPromo={billing.handleRedeemPromoCode}
            onBuySku={billing.handleBuyDonateSku}
            onEquipCosmetic={actions.handleEquipCosmetic}
            onEquipMessageFrame={actions.handleEquipMessageFrame}
            onEquipNameStyle={actions.handleEquipNameStyle}
            onEquipUiTheme={actions.handleEquipUiTheme}
            onEquipAvatar={actions.handleSelectAvatar}
            openSectionReq={donateSectionReq}
          />
        )}

        {state.activeTab === 'referral' && (
          <ReferralPanel
            state={state}
            coins={coins}
            onBindReferralCode={actions.handleBindReferralCode}
            onClaimInviteeBonus={actions.handleClaimInviteeBonus}
            onClaimInviterReward={actions.handleClaimInviterReward}
            onClaimReferralMilestone={actions.handleClaimReferralMilestone}
            onCopyReferralLink={actions.handleCopyReferralLink}
            onShareReferralLink={actions.handleShareReferralLink}
            onInspectPlayer={social.handleInspectPlayer}
          />
        )}

        {state.activeTab === 'friends' && (
          <FriendsTab
            lang={state.lang}
            hasOnlineSession={social.sessionReady}
            friends={social.friends}
            incoming={social.incomingFriendRequests}
            outgoing={social.outgoingFriendRequests}
            loading={social.friendsLoading}
            onRefresh={() => void social.refreshFriends(true)}
            onSendRequest={social.handleSendFriendRequest}
            onRespondRequest={social.handleRespondFriendRequest}
            onRemoveFriend={social.handleRemoveFriend}
            onMessageFriend={social.handleOpenDmWithPeer}
            onInspectPlayer={social.handleInspectPlayer}
          />
        )}

        {state.activeTab === 'social' && (
          <SocialPanel
            state={state}
            coins={coins}
            playerName={playerName}
            liveTop={social.liveTop}
            liveTopMeta={social.liveTopMeta}
            liveAllTimeTop={social.liveAllTimeTop}
            liveAllTimeTopMeta={social.liveAllTimeTopMeta}
            liveClans={social.liveClans}
            loadingLiveTop={hasSession() && social.liveTop === null}
            onSetSubtab={(sub) => {
              playSfx('nav');
              updateAndSave((s) => ({ ...s, socialSubtab: sub }));
            }}
            onEquipCosmetic={actions.handleEquipCosmetic}
            onEquipMessageFrame={actions.handleEquipMessageFrame}
            onInspectPlayer={social.handleInspectPlayer}
            onOpenSeasonPass={() => actions.handleSwitchTab('pass')}
          />
        )}

        {state.activeTab === 'pass' && (
          <SeasonPassPanel
            state={state}
            coins={coins}
            onClaimTier={actions.handleClaimSeasonPassTier}
            onClaimAll={actions.handleClaimAllSeasonPass}
            onBuyPro={actions.handleBuySeasonPassPro}
            onOpenSeasonTab={() => actions.handleSwitchTab('social', undefined, 'season')}
            busy={billing.busyDonateSkuId === 'sku_season_pass'}
          />
        )}

        {state.activeTab === 'clans' && (
          <ClanPanel
            state={state}
            coins={coins}
            playerName={playerName}
            clanView={state.clanSubtab || (hasClan(state) ? 'hq' : 'browse')}
            onSetClanView={(view) => {
              playSfx('nav');
              updateAndSave((s) => ({ ...s, clanSubtab: view }));
            }}
            liveClans={social.liveClans}
            liveRoster={social.liveClanRoster}
            clanCapacityInfo={social.clanCapacityInfo}
            weeklyContracts={social.clanWeeklyContracts}
            clanInvites={social.clanInvites}
            creatingClan={social.creatingClan}
            joiningTag={social.joiningClanTag}
            onJoinSyndicate={social.handleJoinSyndicate}
            onLeaveSyndicate={social.handleLeaveSyndicate}
            onDisbandClan={social.handleDisbandClan}
            onCreateSyndicate={social.handleCreateCustomSyndicate}
            onContributeClan={social.handleContributeClan}
            onClaimWeeklyContract={social.handleClaimClanContract}
            onBuyClanUpgrade={social.handleBuyClanUpgrade}
            onResetClanResearch={social.handleResetClanResearch}
            onOpenClanChat={social.handleOpenClanChat}
            onJumpToWhale={actions.handleJumpToWhale}
            onOpenTournaments={() => actions.handleSwitchTab('tournaments')}
            onInspectPlayer={social.handleInspectPlayer}
            onRespondClanInvite={social.handleRespondClanInvite}
            onUpdateClanMotto={social.handleUpdateClanMotto}
            onUpdateClanAnnouncement={social.handleUpdateClanAnnouncement}
            onSendGlobalClanRecruitment={social.handleSendGlobalClanRecruitment}
            onKickClanMember={social.handleKickClanMember}
            onSetClanMemberRole={social.handleSetClanMemberRole}
            onTransferClanLeader={social.handleTransferClanLeader}
            onUpdateClanRoleNames={social.handleUpdateClanRoleNames}
          />
        )}

        {state.activeTab === 'tournaments' && (
          <TournamentsPanel
            state={state}
            sessionReady={social.sessionReady}
            onRequestAuth={handleRequestRegisterAuth}
            onApplyClaim={(res) => {
              updateAndSave((s) => {
                const curRev = Math.max(0, Math.floor(Number(s.adminRevision) || 0));
                const nextRev =
                  typeof res.adminRevision === 'number' && res.adminRevision > curRev
                    ? Math.floor(res.adminRevision)
                    : curRev;
                const revDelta = Math.max(0, nextRev - curRev);
                const nextSeq =
                  typeof res.saveSeq === 'number' && res.saveSeq > (Number(s.saveSeq) || 0)
                    ? Math.floor(res.saveSeq)
                    : Math.max(0, Math.floor(Number(s.saveSeq) || 0)) + revDelta;
                return {
                  ...s,
                  balance: typeof res.balance === 'number' ? res.balance : s.balance,
                  seasonBonusPoints:
                    typeof res.seasonBonusPoints === 'number'
                      ? res.seasonBonusPoints
                      : s.seasonBonusPoints,
                  boostVault: res.boostVault ?? s.boostVault,
                  adminRevision: nextRev,
                  saveSeq: nextSeq,
                  donate: {
                    ...s.donate,
                    starsBalance:
                      typeof res.starsBalance === 'number'
                        ? res.starsBalance
                        : s.donate?.starsBalance,
                  },
                };
              });
              void billing.refreshStarsWallet();
              triggerCelebration();
            }}
            notify={notify}
            playSfx={playSfx}
          />
        )}

        {state.activeTab === 'minigames' && (
          <MinigamesHub
            state={state}
            activeGame={activeMinigame}
            hasOnlineSession={social.sessionReady}
            hasClan={hasClan(state)}
            waitingMafiaCount={minigamesSummary.waitingMafia}
            waitingBattleshipCount={minigamesSummary.waitingBattleship}
            waitingRaceCount={minigamesSummary.waitingRace}
            pendingMafiaCode={pendingMafiaCode}
            pendingBattleshipCode={pendingBattleshipCode}
            pendingRaceCode={pendingRaceCode}
            friends={social.friends}
            onRefreshFriends={() => void social.refreshFriends(false)}
            onSelectGame={setActiveMinigame}
            onClearPendingMafiaCode={() => setPendingMafiaCode(null)}
            onClearPendingBattleshipCode={() => setPendingBattleshipCode(null)}
            onClearPendingRaceCode={() => setPendingRaceCode(null)}
            onQuickJoinCode={(game, code) => {
              setActiveMinigame(game);
              if (game === 'mafia') {
                setPendingMafiaCode(code);
              } else if (game === 'battleship') {
                setPendingBattleshipCode(code);
              } else {
                setPendingRaceCode(code);
              }
            }}
            onSyncRaceEconomy={(eco) => {
              updateAndSave((s) => {
                const curRev = Math.max(0, Math.floor(Number(s.adminRevision) || 0));
                const revUp = eco.adminRevision > curRev;
                const revDelta = revUp ? Math.max(0, Math.floor(eco.adminRevision) - curRev) : 0;
                const alignedSaveSeq = Math.max(0, Math.floor(Number(s.saveSeq) || 0)) + revDelta;
                const statsChanged =
                  (s.stats.raceMmr ?? 1000) !== eco.mmr ||
                  (s.stats.raceWins ?? 0) !== eco.wins ||
                  (s.stats.racePodiums ?? 0) !== eco.podiums ||
                  (s.stats.raceGames ?? 0) !== eco.games;
                if (!revUp && !statsChanged) return s;
                return {
                  ...s,
                  balance: revUp ? eco.balance : s.balance,
                  adminRevision: revUp ? eco.adminRevision : s.adminRevision,
                  saveSeq: alignedSaveSeq,
                  stats: {
                    ...s.stats,
                    raceMmr: eco.mmr,
                    raceWins: eco.wins,
                    racePodiums: eco.podiums,
                    raceGames: eco.games,
                  },
                };
              });
            }}
            onSyncCashEconomy={(eco) => {
              updateAndSave((s) => {
                const curRev = Math.max(0, Math.floor(Number(s.adminRevision) || 0));
                if (eco.adminRevision <= curRev && eco.balance === s.balance) return s;
                const revUp = eco.adminRevision > curRev;
                const revDelta = revUp ? Math.max(0, Math.floor(eco.adminRevision) - curRev) : 0;
                const alignedSaveSeq = Math.max(0, Math.floor(Number(s.saveSeq) || 0)) + revDelta;
                return {
                  ...s,
                  balance: eco.balance,
                  adminRevision: revUp ? eco.adminRevision : s.adminRevision,
                  saveSeq: alignedSaveSeq,
                };
              });
            }}
              onRecordMinigameResult={(game, won) => {
                const prevRewards = stateRef.current.stats.minigameStreakRewards || 0;
                const res = dispatch({
                  type: 'recordMinigameResult',
                  game,
                  won,
                  nowMs: Date.now(),
                });
                if (
                  res.ok &&
                  (res.state.stats.minigameStreakRewards || 0) > prevRewards
                ) {
                  triggerCelebration();
                }
              }}
              onMatchActiveChange={onMinigameMatchActiveChange}
              onMinimizeRoom={onMinimizeMinigameRoom}
              onRoomActiveCode={onMinigameRoomActiveCode}
              onPostChatInvite={(channel, text) => {
              social.handleSendChat(text, channel);
            }}
            onShareInvite={async (text, card) => {
              if (card && onOpenSharePreview) {
                const { renderInviteShareCardBlob, stripUrlsForCardCaption } = await import(
                  '../utils/shareCard'
                );
                const fallbackUrl = card.startParam
                  ? buildTelegramMiniAppLink(card.startParam)
                  : undefined;
                const getInviteBtnText = (lang: 'ru' | 'en') => {
                  const en = lang === 'en';
                  if (card.kind === 'race') return en ? '🏎️ Join Race' : '🏎️ Зайти в гонку';
                  if (card.kind === 'race_lap') return en ? '🏁 Beat My Lap' : '🏁 Побить мой рекорд';
                  if (card.kind === 'mafia') return en ? '🎭 Join Mafia' : '🎭 Зайти за стол';
                  if (card.kind === 'battleship') return en ? '⚓ Join Duel' : '⚓ Вступить в бой';
                  return en ? '🎁 Claim Bonus & Play' : '🎁 Забрать бонус и играть';
                };
                onOpenSharePreview({
                  kind: card.kind,
                  initialLang: card.lang,
                  fileName: card.fileName || `cryptohobo-${card.kind}.png`,
                  startParam: card.startParam || '',
                  renderBlob: (lang, mimeType) =>
                    renderInviteShareCardBlob({ ...card, lang }, mimeType),
                  buildMeta: (lang) => {
                    const en = lang === 'en';
                    const isRoomCodeOnly = /^[A-Z0-9]{4,8}$/.test(text.trim());
                    return {
                      title: card.title,
                      caption: isRoomCodeOnly ? text.trim() : stripUrlsForCardCaption(text),
                      fallbackText: text,
                      fallbackUrl,
                      buttonText:
                        lang === card.lang && card.buttonText
                          ? card.buttonText
                          : getInviteBtnText(lang) || (en ? '🎮 Open CryptoHobo' : '🎮 Открыть CryptoHobo'),
                    };
                  },
                });
                return;
              }
              if (card) {
                const {
                  renderInviteShareCardBlob,
                  stripUrlsForCardCaption,
                  trySharePngCardFile,
                } = await import('../utils/shareCard');
                if (telegram.isActive() && card.startParam) {
                  const jpgBlob = await renderInviteShareCardBlob(card, 'image/jpeg');
                  const tgRes = await telegram.sharePreparedCard({
                    imageBlob: jpgBlob,
                    caption: stripUrlsForCardCaption(text),
                    buttonText:
                      card.buttonText ||
                      (state.lang === 'en' ? '🎮 Open CryptoHobo' : '🎮 Открыть CryptoHobo'),
                    startParam: card.startParam,
                  });
                  if (tgRes === 'shared' || tgRes === 'aborted') return;
                }
                const blob = await renderInviteShareCardBlob(card, 'image/png');
                const fileName = card.fileName || `cryptohobo-${card.kind}.png`;
                const fileRes = await trySharePngCardFile(blob, fileName, card.title, text);
                if (fileRes === 'shared' || fileRes === 'aborted') return;
              }
              const fallbackUrl = card?.startParam
                ? buildTelegramMiniAppLink(card.startParam)
                : undefined;
              const res = await telegram.shareResult(text, fallbackUrl);
              if (res === 'copied') notify(I18N[state.lang].shareCopiedMsg);
            }}
            notify={notify}
            playSfx={playSfx}
          />
        )}
      </Suspense>
    </LazyErrorBoundary>
  );
};
