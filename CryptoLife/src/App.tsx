import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LazyErrorBoundary, lazyRetry } from './utils/lazyRetry';
import { applyCommand, type CommandResult, type GameCommand } from './core/commands';
import { logEvent } from './core/eventLog';
import {
  FEATURE_UNLOCK_ORDER,
  FEATURE_UNLOCKS,
  getFeatureUnlockHint,
  getUnlockedFeatures,
} from './core/unlocks';
import {
  buildReferralLink,
  canBindReferralCode,
  extractIncomingReferralCode,
  getClaimableReferralCount,
  REFERRAL_CONFIG,
} from './core/referral';
import { getListingRoundState } from './core/listing';
import { extractIncomingTrafficSource } from './core/attribution';
import { buildSyncPayload, evaluateAchievements } from './core/achievements';
import { getDonateSku, type DonateSkuDef } from './core/donate';
import { BOOST_VAULT_CAPS, normalizeBoostVault } from './core/boostVault';
import {
  buildBundle,
  hydrateState,
  isSavingFrozen,
  loadGame,
  parseSave,
  type LoadedGame,
  type OfflineRecoveryReport,
} from './core/save';
import {
  CLOUD_KEY,
  DAILY_TASKS,
  I18N,
  NEWS_ITEMS,
  TUTORIAL_CONTENT,
  TUTORIAL_STEPS,
  WEEKLY_TASKS,
  type TourContextId,
} from './data/gameData';
import type {
  BoostVaultTicketId,
  ChartStyle,
  CitySubtab,
  Coin,
  CoinId,
  CopyTraderProfile,
  FeatureUnlockId,
  GameState,
  MarketTradeTab,
  MinigameId,
  OptionDirection,
  OptionDurationSec,
  SideJobId,
  SocialSubtab,
  SpotOrderMode,
  SpotSide,
  TabId,
  TradeHistoryEntry,
} from './types/game';
import {
  canClaimStreakToday,
  createInitialCoins,
  createInitialState,
  formatUsd,
  formatUsdUnit,
  getCareerProgress,
  getClanRoleDef,
  getNetWorth,
  getPlayerClanRoleId,
  hasClan,
} from './utils/gameEngine';
import {
  createPriceAlert,
  evaluateTriggeredPriceAlerts,
  loadPriceAlerts,
  MAX_PRICE_ALERTS,
  savePriceAlerts,
  type PriceAlert,
} from './utils/priceAlerts';
import {
  ensureFirstSeenTimestamp,
  getStoreReviewUrl,
  markStoreReviewLater,
  markStoreReviewNever,
  markStoreReviewRated,
  markStoreReviewShown,
  shouldShowStoreReviewPrompt,
} from './utils/storeReview';
import { soundFx, type SoundKind } from './utils/soundFx';
import { telegram } from './utils/telegram';
import {
  auth as apiAuth,
  bindReferralRemote,
  claimAdReward,
  createStarsInvoice,
  createYooKassaPayment,
  deleteMyAccount,
  discardPendingSync,
  fetchMinigamesSummary,
  fetchSavedState,
  fetchStarsWallet,
  flushPendingSync,
  getActiveSaveStorageKey,
  getAuthDisplayName,
  getAuthEmail,
  getAuthIsNewAccount,
  getAuthProvider,
  getAuthUserId,
  getIsAdmin,
  getNicknameChangesLeft,
  getSelectedServerRegion,
  hasExplicitServerRegionChoice,
  hasPendingSync,
  hasSession,
  isEuServerConfigured,
  isRuServerConfigured,
  loginWithGoogleAccessToken,
  notifyGameEvent,
  probeServerHealth,
  queueSync,
  redeemPromoCode,
  SERVER_REGION_KEY,
  setLocalSaveOwnerUserId,
  setSelectedServerRegion,
  spendInGameStars,
  submitSupportTicket,
  transferProgressFromPeerServer,
  updateTgNotificationsRemote,
  type MinigamesSummaryResponse,
  type P2PMutationResponse,
  type ServerRegion,
} from './utils/api';
import {
  checkForApkUpdate,
  extractOAuthAccessTokenFromUrl,
  isNativeAndroidApk,
  openExternalUrl,
  subscribeNativeOAuthCallback,
  type ApkUpdateInfo,
} from './utils/appUpdate';
import {
  syncApkNotificationsLifecycle,
  unregisterApkPushOnSignOut,
} from './utils/apkNotifications';
import {
  getSafeTelegramCommunityUrl,
  getStoreChannel,
  isRewardedAdsEnabled,
  runRewardedAd,
} from './utils/ads';
import {
  readBlockedPlayers,
  writeBlockedPlayers,
  type BlockedPlayerEntry,
} from './utils/moderation';
import { AD_REWARD_CONFIG, getSkuTgStarsPrice } from './core/promosAndAds';
import type { P2PTrustSummary } from './core/p2pTrust';
import { RefreshCw, WifiOff } from 'lucide-react';
import { useNetworkStatus } from './hooks/useNetworkStatus';
import { useSimulationLoop } from './hooks/useSimulationLoop';
import { useSocialSync } from './hooks/useSocialSync';
import { HeaderBar } from './components/HeaderBar';
import { StreetEventBadge, StreetEventSheet } from './components/StreetEventBanner';
import { SmartMilestoneBanner } from './components/NextStepCard';
import { DesktopNavStrip, MobileNavAndPopouts, type NavMenuKey } from './components/NavMenus';
import { HomePanel } from './components/HomePanel';
import { ActiveFuturesStrip } from './components/ActiveFuturesStrip';
import { LoadingScreen } from './components/LoadingScreen';
import { ALL_STORY_CHAPTER_IDS, getNextUnseenStoryChapterId } from './data/storyTriggers';
import type { StoryChapter } from './data/storyData';
import type { ShopCategory } from './components/ShopPanel';
import type { P2PSubtab } from './components/P2PPanel';

// Heavy panels & conditional auth/dialog screens — loaded on demand with automatic retry
const MarketPanel = lazyRetry(() =>
  import('./components/MarketPanel').then((m) => ({ default: m.MarketPanel }))
);
const PortfolioSidebar = lazyRetry(() =>
  import('./components/PortfolioSidebar').then((m) => ({ default: m.PortfolioSidebar }))
);
const WebAuthModal = lazyRetry(() =>
  import('./components/WebAuthModal').then((m) => ({ default: m.WebAuthModal }))
);
const TelegramServerSelectScreen = lazyRetry(() =>
  import('./components/TelegramServerSelectScreen').then((m) => ({ default: m.TelegramServerSelectScreen }))
);
const EnergyDepletionModal = lazyRetry(() =>
  import('./components/EnergyDepletionModal').then((m) => ({ default: m.EnergyDepletionModal }))
);
const WelcomePlaqueModal = lazyRetry(() =>
  import('./components/AccountDialogs').then((m) => ({ default: m.WelcomePlaqueModal }))
);
const NicknameChangeModal = lazyRetry(() =>
  import('./components/AccountDialogs').then((m) => ({ default: m.NicknameChangeModal }))
);

// Non-initial tab panels — loaded on demand with automatic retry on transient fetch errors
const ListingPanel = lazyRetry(() =>
  import('./components/ListingPanel').then((m) => ({ default: m.ListingPanel }))
);
const CopyTradePanel = lazyRetry(() =>
  import('./components/CopyTradePanel').then((m) => ({ default: m.CopyTradePanel }))
);
const P2PPanel = lazyRetry(() =>
  import('./components/P2PPanel').then((m) => ({ default: m.P2PPanel }))
);
const ShopPanel = lazyRetry(() =>
  import('./components/ShopPanel').then((m) => ({ default: m.ShopPanel }))
);
const MoneyPanel = lazyRetry(() =>
  import('./components/MoneyPanel').then((m) => ({ default: m.MoneyPanel }))
);
const JobsPanel = lazyRetry(() =>
  import('./components/JobsPanel').then((m) => ({ default: m.JobsPanel }))
);
const DonatePanel = lazyRetry(() =>
  import('./components/DonatePanel').then((m) => ({ default: m.DonatePanel }))
);
const ReferralPanel = lazyRetry(() =>
  import('./components/ReferralPanel').then((m) => ({ default: m.ReferralPanel }))
);
const SocialPanel = lazyRetry(() =>
  import('./components/SocialPanel').then((m) => ({ default: m.SocialPanel }))
);
const FriendsTab = lazyRetry(() =>
  import('./components/FriendsTab').then((m) => ({ default: m.FriendsTab }))
);
const SeasonPassPanel = lazyRetry(() =>
  import('./components/SeasonPassPanel').then((m) => ({ default: m.SeasonPassPanel }))
);
const ClanPanel = lazyRetry(() =>
  import('./components/ClanPanel').then((m) => ({ default: m.ClanPanel }))
);

// On-demand modals & overlays — loaded only when opened or triggered
const AdminPanelModal = lazyRetry(() =>
  import('./components/AdminPanelModal').then((m) => ({ default: m.AdminPanelModal }))
);
const SupportModal = lazyRetry(() =>
  import('./components/SupportModal').then((m) => ({ default: m.SupportModal }))
);
const PlayerProfileModal = lazyRetry(() =>
  import('./components/PlayerProfileModal').then((m) => ({ default: m.PlayerProfileModal }))
);
const SmartTourOverlay = lazyRetry(() =>
  import('./components/SmartTourOverlay').then((m) => ({ default: m.SmartTourOverlay }))
);
const FeatureUnlockModal = lazyRetry(() =>
  import('./components/Modals').then((m) => ({ default: m.FeatureUnlockModal }))
);
const ProfileCardModal = lazyRetry(() =>
  import('./components/Modals').then((m) => ({ default: m.ProfileCardModal }))
);
const SettingsModal = lazyRetry(() =>
  import('./components/Modals').then((m) => ({ default: m.SettingsModal }))
);
const PrivacyPolicyModal = lazyRetry(() =>
  import('./components/Modals').then((m) => ({ default: m.PrivacyPolicyModal }))
);
const HelpModal = lazyRetry(() =>
  import('./components/Modals').then((m) => ({ default: m.HelpModal }))
);
const TourHubModal = lazyRetry(() =>
  import('./components/Modals').then((m) => ({ default: m.TourHubModal }))
);
const StarsTopUpModal = lazyRetry(() =>
  import('./components/Modals').then((m) => ({ default: m.StarsTopUpModal }))
);
const DailyTasksModal = lazyRetry(() =>
  import('./components/modals/TasksRoadmapModals').then((m) => ({ default: m.DailyTasksModal }))
);
const RoadmapModal = lazyRetry(() =>
  import('./components/modals/TasksRoadmapModals').then((m) => ({ default: m.RoadmapModal }))
);
const ChatModal = lazyRetry(() =>
  import('./components/modals/ChatModal').then((m) => ({ default: m.ChatModal }))
);
const PlayerActionModal = lazyRetry(() =>
  import('./components/modals/PlayerActionModal').then((m) => ({ default: m.PlayerActionModal }))
);
const MobilePortfolioModal = lazyRetry(() =>
  import('./components/Modals').then((m) => ({ default: m.MobilePortfolioModal }))
);
const WorkShiftOverlay = lazyRetry(() =>
  import('./components/Modals').then((m) => ({ default: m.WorkShiftOverlay }))
);
const SleepOverlay = lazyRetry(() =>
  import('./components/Modals').then((m) => ({ default: m.SleepOverlay }))
);
const GameOverModal = lazyRetry(() =>
  import('./components/Modals').then((m) => ({ default: m.GameOverModal }))
);
const StoryModal = lazyRetry(() =>
  import('./components/StoryModal').then((m) => ({ default: m.StoryModal }))
);
const MinigamesHub = lazyRetry(() =>
  import('./components/MinigamesHub').then((m) => ({ default: m.MinigamesHub }))
);
const WelcomeBackModal = lazyRetry(() =>
  import('./components/WelcomeBackModal').then((m) => ({ default: m.WelcomeBackModal }))
);
const StoreReviewModal = lazyRetry(() =>
  import('./components/StoreReviewModal').then((m) => ({ default: m.StoreReviewModal }))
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

function resolveTourContext(s: GameState, activeMinigame: MinigameId = 'mafia'): TourContextId {
  if (s.activeTab === 'home') return 'home';
  if (s.activeTab === 'market') {
    if (s.marketTradeTab === 'futures') return 'market:futures';
    if (s.marketTradeTab === 'options') return 'market:options';
    if (s.marketTradeTab === 'listing') return 'market:listing';
    if (s.marketTradeTab === 'copy') return 'market:copy';
    if (s.marketTradeTab === 'p2p') return 'market:p2p';
    return 'market:spot';
  }
  if (s.activeTab === 'city') {
    if (s.citySubtab === 'money') return 'city:bank';
    if (s.citySubtab === 'jobs') return 'city:jobs';
    return 'city:shop';
  }
  if (s.activeTab === 'social') {
    if (s.socialSubtab === 'season') return 'social:season';
    if (s.socialSubtab === 'medals') return 'social:medals';
    return 'social:top';
  }
  if (s.activeTab === 'friends') return 'social:top';
  if (s.activeTab === 'pass') return 'social:season';
  if (s.activeTab === 'clans') return 'clans';
  if (s.activeTab === 'minigames') return activeMinigame === 'battleship' ? 'battleship' : activeMinigame === 'race' ? 'race' : 'mafia';
  if (s.activeTab === 'donate') return 'donate';
  if (s.activeTab === 'referral') return 'referral';
  return 'market:spot';
}

const SEEN_AUTO_TOURS_STORAGE_PREFIX = 'cryptobum_seen_tab_tours_v1:';

function readSeenAutoTours(saveKey: string): Set<TourContextId> {
  try {
    const raw = localStorage.getItem(`${SEEN_AUTO_TOURS_STORAGE_PREFIX}${saveKey}`);
    if (!raw) return new Set<TourContextId>();
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return new Set<TourContextId>(parsed.filter((x): x is TourContextId => typeof x === 'string'));
    }
  } catch {
    // Ignore storage errors
  }
  return new Set<TourContextId>();
}

function writeSeenAutoTours(saveKey: string, set: Set<TourContextId>) {
  try {
    localStorage.setItem(
      `${SEEN_AUTO_TOURS_STORAGE_PREFIX}${saveKey}`,
      JSON.stringify(Array.from(set))
    );
  } catch {
    // Ignore storage errors
  }
}

export default function App() {
  const initialData = useRef<LoadedGame | null>(null);
  if (!initialData.current) {
    initialData.current = loadGame(getActiveSaveStorageKey());
  }

  const [state, setState] = useState<GameState>(initialData.current.state);
  const [coins, setCoins] = useState<Coin[]>(initialData.current.coins);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [toasts, setToasts] = useState<
    Array<{
      id: number;
      text: string;
      tone: 'emerald' | 'rose' | 'amber' | 'sky';
      actionLabel?: string;
      onAction?: () => void;
    }>
  >([]);
  const [celebrationBursts, setCelebrationBursts] = useState<number[]>([]);
  const [dailyOpen, setDailyOpen] = useState(false);
  const [roadmapOpen, setRoadmapOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [priceAlerts, setPriceAlerts] = useState<PriceAlert[]>(() => loadPriceAlerts());
  const [welcomeBackReport, setWelcomeBackReport] = useState<OfflineRecoveryReport | null>(
    () => initialData.current?.offlineReport ?? null
  );
  const [storeReviewOpen, setStoreReviewOpen] = useState(false);
  const storeReviewCheckedRef = useRef(false);
  const [blockedPlayers, setBlockedPlayers] = useState<BlockedPlayerEntry[]>(() =>
    readBlockedPlayers()
  );
  const blockedUserIds = useMemo(() => blockedPlayers.map((p) => p.id), [blockedPlayers]);
  const [supportOpen, setSupportOpen] = useState(false);
  const [activeMinigame, setActiveMinigame] = useState<MinigameId>('mafia');
  const [pendingMafiaCode, setPendingMafiaCode] = useState<string | null>(null);
  const [pendingBattleshipCode, setPendingBattleshipCode] = useState<string | null>(null);
  const [pendingRaceCode, setPendingRaceCode] = useState<string | null>(null);
  const [minigamesSummary, setMinigamesSummary] = useState<MinigamesSummaryResponse>({
    waitingMafia: 0,
    waitingBattleship: 0,
    waitingRace: 0,
    totalWaiting: 0,
  });
  const [adminOpen, setAdminOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [portfolioOpen, setPortfolioOpen] = useState(false);
  const [portfolioInitialTab, setPortfolioInitialTab] = useState<'assets' | 'vault'>('assets');
  const [sidebarPortfolioTabReq, setSidebarPortfolioTabReq] = useState<{
    tab: 'assets' | 'vault';
    seq: number;
  } | null>(null);
  const [streetEventOpen, setStreetEventOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [openNavMenu, setOpenNavMenu] = useState<NavMenuKey | null>(null);
  const [p2pSubtab, setP2PSubtab] = useState<P2PSubtab>('deals');
  const [shopJumpRequest, setShopJumpRequest] = useState<{
    category: ShopCategory;
    seq: number;
  } | null>(null);
  const [requestedSpotMode, setRequestedSpotMode] = useState<{
    mode: SpotOrderMode;
    seq: number;
  } | null>(null);
  const [requestedTpSl, setRequestedTpSl] = useState<{
    open: boolean;
    seq: number;
  } | null>(null);
  const [storyModalOpen, setStoryModalOpen] = useState(false);
  const [manualStoryChapter, setManualStoryChapter] = useState<StoryChapter | null>(null);
  const [busyDonateSkuId, setBusyDonateSkuId] = useState<string | null>(null);
  const [webAuthOpen, setWebAuthOpen] = useState(false);
  const [webAuthMode, setWebAuthMode] = useState<'login' | 'register'>('login');
  const [serverRegion, setServerRegionState] = useState<ServerRegion>(() =>
    getSelectedServerRegion()
  );
  const needsTgServerPickerRef = useRef<boolean>(
    telegram.isActive() &&
      isRuServerConfigured() &&
      isEuServerConfigured() &&
      !hasExplicitServerRegionChoice()
  );
  const [tgServerPromptState, setTgServerPromptState] = useState<'checking' | 'choose' | 'done'>(
    () => (needsTgServerPickerRef.current ? 'checking' : 'done')
  );
  const [authProfileTick, setAuthProfileTick] = useState(0);
  const [authGatePassed, setAuthGatePassed] = useState<boolean>(() => {
    if (telegram.isActive() || hasSession()) return true;
    try {
      return sessionStorage.getItem('cryptobomzh_skip_auth_prompt') === '1';
    } catch {
      return false;
    }
  });
  const [googleAuthBusy, setGoogleAuthBusy] = useState<boolean>(
    () => !telegram.isActive() && Boolean(extractOAuthAccessTokenFromUrl(window.location.href))
  );
  const [welcomePlaqueOpen, setWelcomePlaqueOpen] = useState(false);
  const [nicknameModalOpen, setNicknameModalOpen] = useState(false);
  const [starsWalletBalance, setStarsWalletBalance] = useState<number>(() =>
    Math.max(0, Math.floor(Number(state.donate?.starsBalance) || 0))
  );
  const [dailyAdsUsed, setDailyAdsUsed] = useState<number>(0);
  const [dailyAdsLimit, setDailyAdsLimit] = useState<number>(AD_REWARD_CONFIG.maxPerUtcDay);
  const [adCooldownSec, setAdCooldownSec] = useState<number>(0);
  const adCooldownTargetMsRef = useRef<number>(0);
  const [adCountdownSec, setAdCountdownSec] = useState<number>(0);
  const [adBusy, setAdBusy] = useState<boolean>(false);
  const [promoBusy, setPromoBusy] = useState<boolean>(false);
  const [rubPaymentsEnabled, setRubPaymentsEnabled] = useState<boolean>(false);
  const [starsTopUpState, setStarsTopUpState] = useState<{ open: boolean; forSku: DonateSkuDef | null }>({
    open: false,
    forSku: null,
  });
  const [apkUpdate, setApkUpdate] = useState<ApkUpdateInfo | null>(null);
  const [apkUpdateDismissed, setApkUpdateDismissed] = useState(false);
  const [tourContext, setTourContext] = useState<TourContextId | null>(null);
  const [tourHubOpen, setTourHubOpen] = useState(false);
  const [requestedMarketGuide, setRequestedMarketGuide] = useState<{ open: boolean; seq: number } | null>(null);
  const [bootSplashPhase, setBootSplashPhase] = useState<'visible' | 'exiting' | 'done'>('visible');
  const [bootProgressPct, setBootProgressPct] = useState<number>(36);
  const [bootMinElapsed, setBootMinElapsed] = useState<boolean>(false);
  const [bootAllowSkip, setBootAllowSkip] = useState<boolean>(false);
  const [bootSkipped, setBootSkipped] = useState<boolean>(false);
  const [floaters, setFloaters] = useState<
    Array<{ id: number; text: string; tone: 'emerald' | 'rose' | 'amber' | 'sky'; xPct: number }>
  >([]);
  const [dismissedMilestoneIds, setDismissedMilestoneIds] = useState<string[]>([]);

  const stateRef = useRef(state);
  const coinsRef = useRef(coins);
  const saveSeqRef = useRef<number>(Math.max(0, Math.floor(Number(state.saveSeq) || 0)));
  const seasonRanksRef = useRef<{ personalRank?: number; clanRank?: number }>({});
  const toastSeqRef = useRef(1);
  const celebrationSeqRef = useRef(1);
  const lastBackExitPressMsRef = useRef(0);
  const floaterSeqRef = useRef(1);
  const lastAnnouncedUnlockRef = useRef<FeatureUnlockId | null>(null);
  const lastAutoStoryIdRef = useRef<string | null>(null);
  const activeWelcomeKeyRef = useRef<string | null>(null);

  stateRef.current = state;
  coinsRef.current = coins;

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const notify = useCallback(
    (msg: string, action?: { label: string; onAction: () => void }) => {
      const text = String(msg || '').trim();
      if (!text) return;
      const lower = text.toLowerCase();
      const tone: 'emerald' | 'rose' | 'amber' | 'sky' =
        /ошиб|не хватает|недостат|отклон|убыт|ликвид|банкрот|запрещ|error|failed|insufficient|liquidat|not enough|blocked|limit reached/i.test(
          lower
        )
          ? 'rose'
          : /💌|личн|сезон|стрик|⭐|pro|vip|dm|streak|season/i.test(lower)
            ? 'amber'
            : /\+\$|прибыл|наград|куплено|открыто|получен|забра|переехал|побед|claimed|profit|bought|unlocked|reward|won/i.test(
                  lower
                )
              ? 'emerald'
              : 'sky';
      const id = toastSeqRef.current++;
      setToasts((prev) => {
        const deduped = prev.filter((item) => item.text !== text);
        return [
          ...deduped.slice(-2),
          { id, text, tone, actionLabel: action?.label, onAction: action?.onAction },
        ];
      });
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((item) => item.id !== id));
      }, action ? 4200 : 3000);
    },
    []
  );

  const triggerCelebration = useCallback(() => {
    const id = celebrationSeqRef.current++;
    setCelebrationBursts((prev) => [...prev.slice(-1), id]);
    if (stateRef.current.hapticsEnabled !== false) {
      telegram.haptic('success');
    }
    window.setTimeout(() => {
      setCelebrationBursts((prev) => prev.filter((x) => x !== id));
    }, 950);
  }, []);

  const spawnFloater = useCallback(
    (text: string, tone: 'emerald' | 'rose' | 'amber' | 'sky') => {
      const id = floaterSeqRef.current++;
      const xPct = 44 + ((id * 7) % 13);
      setFloaters((prev) => [...prev.slice(-4), { id, text, tone, xPct }]);
      window.setTimeout(() => {
        setFloaters((prev) => prev.filter((f) => f.id !== id));
      }, 1200);
    },
    []
  );

  const playSfx = useCallback((kind: SoundKind, extra?: { mult?: number }) => {
    soundFx.play(kind, stateRef.current.soundEnabled, extra, stateRef.current.hapticsEnabled !== false);
  }, []);

  useEffect(() => {
    soundFx.syncMusic(state.musicEnabled !== false);
  }, [state.musicEnabled]);

  const authGateBlockedRef = useRef(false);

  const adoptSaveSeq = useCallback((seq: number) => {
    saveSeqRef.current = Math.max(0, Math.floor(Number(seq) || 0));
  }, []);

  const persistLocalOnly = useCallback((nextState: GameState, nextCoins: Coin[]) => {
    if (isSavingFrozen()) return;
    try {
      if (authGateBlockedRef.current) {
        // While on the login gate or hydrating cloud save, never overwrite local save owner or push Day-1 to server.
        return;
      }
      // Preserve the authoritative server saveSeq verbatim — NEVER bump saveSeq locally without syncing to server,
      // otherwise this device drifts ahead of DB saveSeq and rejects/overwrites progress from other devices.
      const exactSeq = Math.max(0, Math.floor(Number(nextState.saveSeq) || 0));
      saveSeqRef.current = exactSeq;
      const stampedState: GameState =
        nextState.saveSeq === exactSeq ? nextState : { ...nextState, saveSeq: exactSeq };
      stateRef.current = stampedState;
      const serialized = JSON.stringify(buildBundle(stampedState, nextCoins));
      localStorage.setItem(getActiveSaveStorageKey(), serialized);
      const uid = getAuthUserId();
      if (uid) setLocalSaveOwnerUserId(uid);
      const regionCloudKey = getSelectedServerRegion() === 'ru' ? `${CLOUD_KEY}_ru` : CLOUD_KEY;
      telegram.saveCloud(regionCloudKey, serialized, true);
    } catch {
      // Ignore storage quota issues
    }
  }, []);

  const persist = useCallback(
    (nextState: GameState, nextCoins: Coin[], immediateSync = false): GameState => {
      if (isSavingFrozen()) return nextState;
      try {
        if (authGateBlockedRef.current) {
          // While on the login gate or hydrating cloud save, never overwrite local save owner or push Day-1 to server.
          return nextState;
        }
        const nextSeq =
          Math.max(
            saveSeqRef.current,
            Math.floor(Number(stateRef.current.saveSeq) || 0),
            Math.floor(Number(nextState.saveSeq) || 0)
          ) + 1;
        saveSeqRef.current = nextSeq;
        const stampedState: GameState = { ...nextState, saveSeq: nextSeq };
        stateRef.current = stampedState;
        const serialized = JSON.stringify(buildBundle(stampedState, nextCoins));
        localStorage.setItem(getActiveSaveStorageKey(), serialized);
        const uid = getAuthUserId();
        if (uid) setLocalSaveOwnerUserId(uid);
        const regionCloudKey = getSelectedServerRegion() === 'ru' ? `${CLOUD_KEY}_ru` : CLOUD_KEY;
        telegram.saveCloud(regionCloudKey, serialized, immediateSync);
        queueSync(buildSyncPayload(stampedState, nextCoins), immediateSync);
        return stampedState;
      } catch {
        // Ignore storage quota issues
        return nextState;
      }
    },
    []
  );

  void authProfileTick;
  const playerName =
    getAuthDisplayName() ||
    telegram.getUserInfo()?.displayName ||
    'CryptoHobo';

  const nicknameChangesLeft = getNicknameChangesLeft();

  const maybeShowWelcomePlaque = useCallback(() => {
    const uid = getAuthUserId() ?? telegram.getUserInfo()?.id ?? null;
    const key = uid ? `cryptobomzh_welcomed_uid_${uid}` : 'cryptobomzh_welcomed_guest';
    // Skip redundant Welcome modal for guests (they go straight to Story Intro with no modal pile-up)
    if (!hasSession()) {
      try {
        localStorage.setItem(key, '1');
      } catch {
        // ignore storage issues
      }
      return;
    }
    const cur = stateRef.current;
    const hasExistingProgress =
      cur.day > 1 ||
      cur.stats.tradesCount > 0 ||
      cur.stats.futuresOpened > 0 ||
      cur.stats.p2pDealsCount > 0 ||
      cur.dailyStats.jobsToday > 0 ||
      cur.tutorialDone ||
      cur.balance > 150;
    if (hasExistingProgress) {
      try {
        localStorage.setItem(key, '1');
      } catch {
        // ignore storage issues
      }
      return;
    }
    let alreadyWelcomed = false;
    try {
      alreadyWelcomed = localStorage.getItem(key) === '1';
    } catch {
      alreadyWelcomed = false;
    }
    if (getAuthIsNewAccount() || !alreadyWelcomed) {
      activeWelcomeKeyRef.current = key;
      setWelcomePlaqueOpen(true);
    }
  }, []);

  const dismissWelcomePlaque = useCallback(() => {
    const key = activeWelcomeKeyRef.current;
    if (key) {
      try {
        localStorage.setItem(key, '1');
      } catch {
        // ignore storage issues
      }
    }
    setWelcomePlaqueOpen(false);
  }, []);

  const [stressShakeSeq, setStressShakeSeq] = useState(0);
  const [stressShaking, setStressShaking] = useState(false);
  const [stressBannerVisible, setStressBannerVisible] = useState(false);
  const stressShakeTimerRef = useRef<number | null>(null);
  const stressBannerTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (stressShakeTimerRef.current) window.clearTimeout(stressShakeTimerRef.current);
      if (stressBannerTimerRef.current) window.clearTimeout(stressBannerTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!isNativeAndroidApk()) return;
    let cancelled = false;
    void checkForApkUpdate().then((info) => {
      if (!cancelled && info) setApkUpdate(info);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleNetworkReconnected = useCallback(async () => {
    const reachable = await probeServerHealth(5000);
    if (!reachable) return false;
    if (hasSession() && hasPendingSync()) {
      await flushPendingSync({ keepalive: false, force: true });
    }
    return true;
  }, []);

  const {
    status: networkStatus,
    checking: networkChecking,
    checkNow: checkNetworkNow,
  } = useNetworkStatus(handleNetworkReconnected);

  const [isDesktopLg, setIsDesktopLg] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return window.matchMedia('(min-width: 1024px)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(min-width: 1024px)');
    const onChange = (e: MediaQueryListEvent) => setIsDesktopLg(e.matches);
    setIsDesktopLg(mq.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  useEffect(() => {
    ensureFirstSeenTimestamp();
  }, []);

  const handleAddPriceAlert = useCallback((coinId: CoinId, targetPrice: number) => {
    const curCoin = coinsRef.current.find((c) => c.id === coinId);
    if (!curCoin) return;
    setPriceAlerts((prev) => {
      if (prev.length >= MAX_PRICE_ALERTS) {
        notify(
          stateRef.current.lang === 'en'
            ? `Maximum ${MAX_PRICE_ALERTS} active price alerts`
            : `Максимум ${MAX_PRICE_ALERTS} активных алерта`
        );
        return prev;
      }
      const created = createPriceAlert(coinId, curCoin.price, targetPrice);
      if (!created) return prev;
      const next = [...prev, created];
      savePriceAlerts(next);
      notify(
        stateRef.current.lang === 'en'
          ? `Alert set: ${curCoin.name} ${created.direction === 'above' ? '≥' : '≤'} ${formatUsdUnit(created.targetPrice)}`
          : `Алерт создан: ${curCoin.name} ${created.direction === 'above' ? '≥' : '≤'} ${formatUsdUnit(created.targetPrice)}`
      );
      return next;
    });
  }, [notify]);

  const handleRemovePriceAlert = useCallback((alertId: string) => {
    setPriceAlerts((prev) => {
      const next = prev.filter((a) => a.id !== alertId);
      savePriceAlerts(next);
      return next;
    });
  }, []);

  useEffect(() => {
    if (priceAlerts.length === 0) return;
    const { triggered, remaining } = evaluateTriggeredPriceAlerts(priceAlerts, coins);
    if (triggered.length === 0) return;
    setPriceAlerts(remaining);
    savePriceAlerts(remaining);
    playSfx('price_alert');
    for (const { alert, coin } of triggered) {
      notify(
        stateRef.current.lang === 'en'
          ? `🔔 ${coin.name} reached ${formatUsdUnit(coin.price)} (target ${alert.direction === 'above' ? '≥' : '≤'} ${formatUsdUnit(alert.targetPrice)})`
          : `🔔 ${coin.name} достиг ${formatUsdUnit(coin.price)} (цель ${alert.direction === 'above' ? '≥' : '≤'} ${formatUsdUnit(alert.targetPrice)})`
      );
    }
  }, [coins, priceAlerts, notify, playSfx]);

  useEffect(() => {
    void syncApkNotificationsLifecycle({
      enabled: state.tgNotificationsEnabled !== false,
      lang: state.lang,
      authenticated: hasSession(),
    });
  }, [state.tgNotificationsEnabled, state.lang, authProfileTick, serverRegion]);

  const triggerMaxStressEffect = useCallback(() => {
    setStressShakeSeq((prev) => prev + 1);
    setStressShaking(true);
    setStressBannerVisible(true);
    if (stressShakeTimerRef.current) window.clearTimeout(stressShakeTimerRef.current);
    if (stressBannerTimerRef.current) window.clearTimeout(stressBannerTimerRef.current);
    stressShakeTimerRef.current = window.setTimeout(() => {
      setStressShaking(false);
    }, 450);
    stressBannerTimerRef.current = window.setTimeout(() => {
      setStressBannerVisible(false);
    }, 3000);
  }, []);

  const updateAndSave = useCallback(
    (
      updater: (prev: GameState) => GameState,
      nextCoins = coinsRef.current,
      immediateSync = false
    ) => {
      const tickNow = Date.now();
      const prev = stateRef.current;
      const pName =
        getAuthDisplayName() ||
        telegram.getUserInfo()?.displayName ||
        'CryptoHobo';
      const updated = evaluateAchievements(
        updater(prev),
        nextCoins,
        pName,
        tickNow,
        seasonRanksRef.current
      );
      const nw = getNetWorth(updated, nextCoins);
      const finalState = nw > updated.peakNetWorth ? { ...updated, peakNetWorth: nw } : updated;
      const savedState = persist(finalState, nextCoins, immediateSync);
      stateRef.current = savedState;
      setState(savedState);
    },
    [persist]
  );

  const dispatch = useCallback(
    (cmd: GameCommand): CommandResult => {
      const before = stateRef.current;
      const res = applyCommand(before, cmd, { coins: coinsRef.current });
      const balanceDelta = res.ok ? Number((res.state.balance - before.balance).toFixed(2)) : 0;
      logEvent({
        type: cmd.type,
        ok: res.ok,
        error: res.error,
        balanceDelta: res.ok ? balanceDelta : undefined,
      });
      if (res.sfx) {
        playSfx(res.sfx);
      }
      if (res.ok && Math.abs(balanceDelta) >= 0.5) {
        spawnFloater(
          `${balanceDelta > 0 ? '+' : '-'}${formatUsd(Math.abs(balanceDelta))}`,
          balanceDelta > 0 ? 'emerald' : 'rose'
        );
      } else if (res.ok && cmd.type === 'buyConsumable') {
        const fDiff = Math.round(res.state.focus - before.focus);
        if (fDiff > 0) spawnFloater(`⚡ +${fDiff}`, 'amber');
      }
      if (!res.ok && res.error === 'maxStress') {
        triggerMaxStressEffect();
      } else if (!res.ok && res.error === 'noFocus' && res.msg) {
        const en = before.lang === 'en';
        const vault = normalizeBoostVault(before.boostVault);
        const vaultCapLeft = Math.max(0, BOOST_VAULT_CAPS.dailyEnergyLimit - vault.dailyEnergyUsed);
        const vaultStep = Math.min(BOOST_VAULT_CAPS.energyUseStep, vault.energyPool, vaultCapLeft);
        const recoveryAction =
          vaultStep > 0
            ? {
                label: en ? `⚡ +${vaultStep} Vault` : `⚡ +${vaultStep} Склад`,
                onAction: () => {
                  const used = applyCommand(stateRef.current, { type: 'useVaultEnergy', nowMs: Date.now() }, { coins: coinsRef.current });
                  if (used.ok) {
                    const nextSaved = persist(used.state, coinsRef.current, false);
                    stateRef.current = nextSaved;
                    setState(nextSaved);
                    if (used.sfx) playSfx(used.sfx);
                    if (used.msg) notify(en ? used.msg.en : used.msg.ru);
                  } else if (used.msg) {
                    notify(en ? used.msg.en : used.msg.ru);
                  }
                },
              }
            : !before.sleptToday && !before.activeSideJob && before.balance < 15
              ? {
                  label: en ? '😴 Sleep' : '😴 Поспать',
                  onAction: () => {
                    const slept = applyCommand(stateRef.current, { type: 'sleep' }, { coins: coinsRef.current });
                    if (slept.ok) {
                      const nextSaved = persist(slept.state, coinsRef.current, false);
                      stateRef.current = nextSaved;
                      setState(nextSaved);
                      if (slept.sfx) playSfx(slept.sfx);
                      if (slept.msg) notify(en ? slept.msg.en : slept.msg.ru);
                    } else if (slept.msg) {
                      notify(en ? slept.msg.en : slept.msg.ru);
                    }
                  },
                }
              : {
                  label: en ? '🍔 Recover' : '🍔 Восстановиться',
                  onAction: () => {
                    setShopJumpRequest((prev) => ({
                      category: 'consumables',
                      seq: (prev?.seq ?? 0) + 1,
                    }));
                    handleSwitchTab('city', 'shop');
                  },
                };
        notify(en ? res.msg.en : res.msg.ru, recoveryAction);
      } else if (res.msg) {
        notify(before.lang === 'en' ? res.msg.en : res.msg.ru);
      }
      if (res.ok) {
        let nextState = res.state;
        if (!nextState.tutorialDone && cmd.type === 'spotTrade') {
          if (nextState.tutorialStep === 0 && cmd.side === 'buy') {
            nextState = { ...nextState, tutorialStep: 1 };
            playSfx('reward');
          } else if (nextState.tutorialStep === 1 && cmd.side === 'sell') {
            nextState = { ...nextState, tutorialStep: 2 };
            playSfx('reward');
          }
        }
        const immediateSync =
          cmd.type === 'claimSeasonPassTier' ||
          cmd.type === 'claimAllSeasonPass' ||
          cmd.type === 'claimTask' ||
          cmd.type === 'claimWeeklyTask' ||
          cmd.type === 'claimStreak' ||
          cmd.type === 'claimInviteeBonus' ||
          cmd.type === 'claimInviterReward' ||
          cmd.type === 'claimReferralMilestone' ||
          cmd.type === 'buyUpgrade' ||
          cmd.type === 'buyHousing' ||
          cmd.type === 'buyCar' ||
          cmd.type === 'buyClothing' ||
          cmd.type === 'equipClothing' ||
          cmd.type === 'useVaultEnergy' ||
          cmd.type === 'useVaultAntistress' ||
          cmd.type === 'useVaultTicket' ||
          cmd.type === 'markStorySeen' ||
          cmd.type === 'equipCosmetic' ||
          cmd.type === 'equipMessageFrame' ||
          cmd.type === 'equipAvatar' ||
          cmd.type === 'bindReferralCode';
        const shouldCelebrate =
          cmd.type === 'claimSeasonPassTier' ||
          cmd.type === 'claimAllSeasonPass' ||
          cmd.type === 'claimStreak' ||
          cmd.type === 'claimReferralMilestone' ||
          cmd.type === 'buyHousing' ||
          cmd.type === 'buyCar' ||
          cmd.type === 'buyClothing' ||
          cmd.type === 'buyUpgrade' ||
          ((cmd.type === 'closeFutures' || cmd.type === 'spotTrade') && balanceDelta >= 50);
        if (shouldCelebrate) {
          triggerCelebration();
        }
        updateAndSave(() => nextState, coinsRef.current, immediateSync);
      }
      return res;
    },
    [notify, playSfx, spawnFloater, triggerCelebration, triggerMaxStressEffect, updateAndSave]
  );

  const modalOpenRef = useRef({ chatOpen });
  modalOpenRef.current = { chatOpen };

  const backButtonStateRef = useRef({
    portfolioOpen,
    chatOpen,
    profileOpen,
    settingsOpen,
    privacyOpen,
    supportOpen,
    dailyOpen,
    roadmapOpen,
    helpOpen,
    storyModalOpen,
    tourOpen: Boolean(tourContext),
    tourHubOpen,
    starsTopUpOpen: starsTopUpState.open,
    streetEventOpen,
    moreMenuOpen,
    navMenuOpen: openNavMenu !== null,
    webAuthOpen,
    welcomePlaqueOpen,
    nicknameModalOpen,
    actionSheetOpen: false,
    inspectedOpen: false,
  });

  const handleBackActionRef = useRef<() => boolean>(() => false);

  const social = useSocialSync({
    state,
    stateRef,
    coinsRef,
    playerName,
    chatOpen,
    setChatOpen,
    setProfileOpen,
    modalOpenRef,
    deferAutoAuth: needsTgServerPickerRef.current,
    onAutoAuthenticated: () => {
      setAuthProfileTick((v) => v + 1);
      setAuthGatePassed(true);
      maybeShowWelcomePlaque();
    },
    onSessionExpired: () => {
      setAuthProfileTick((v) => v + 1);
      try {
        sessionStorage.removeItem('cryptobomzh_skip_auth_prompt');
      } catch {
        // ignore
      }
      if (!telegram.isActive()) {
        setAuthGatePassed(false);
      }
    },
    onTelegramBack: () => {
      handleBackActionRef.current();
    },
    setState,
    setCoins,
    updateAndSave,
    dispatch,
    persist,
    onAdoptSaveSeq: adoptSaveSeq,
    notify,
    playSfx,
  });

  useEffect(() => {
    if (!needsTgServerPickerRef.current) return;
    let cancelled = false;
    void telegram.getCloudValue(SERVER_REGION_KEY).then((saved) => {
      if (cancelled) return;
      if (
        (saved === 'ru' && isRuServerConfigured()) ||
        (saved === 'eu' && isEuServerConfigured())
      ) {
        const applied = setSelectedServerRegion(saved);
        setServerRegionState(applied);
        const reloaded = loadGame(getActiveSaveStorageKey(applied));
        stateRef.current = reloaded.state;
        coinsRef.current = reloaded.coins;
        setState(reloaded.state);
        setCoins(reloaded.coins);
        setTgServerPromptState('done');
        void social.authenticateTelegramNow('auto');
      } else {
        setTgServerPromptState('choose');
      }
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSelectTelegramInitialServer = useCallback(
    async (nextRegion: ServerRegion) => {
      playSfx('nav');
      social.resetSessionState(false);
      const applied = setSelectedServerRegion(nextRegion);
      setServerRegionState(applied);
      const reloaded = loadGame(getActiveSaveStorageKey(applied));
      saveSeqRef.current = Math.max(0, Math.floor(Number(reloaded.state.saveSeq) || 0));
      stateRef.current = reloaded.state;
      coinsRef.current = reloaded.coins;
      setState(reloaded.state);
      setCoins(reloaded.coins);
      const ok = await social.authenticateTelegramNow('login');
      if (!ok) {
        throw new Error('tg_server_auth_failed');
      }
      telegram.setCloudValue(SERVER_REGION_KEY, applied);
      setTgServerPromptState('done');
      setAuthProfileTick((v) => v + 1);
      playSfx('reward');
    },
    [playSfx, social]
  );

  const handleSwitchServerRegion = useCallback(
    (nextRegion: ServerRegion) => {
      if (nextRegion === getSelectedServerRegion()) return;
      if (hasSession() && !authGateBlockedRef.current && !isSavingFrozen() && hasPendingSync()) {
        void flushPendingSync({ keepalive: true });
      }
      social.resetSessionState(false);
      const applied = setSelectedServerRegion(nextRegion);
      setServerRegionState(applied);
      if (telegram.isActive()) {
        telegram.setCloudValue(SERVER_REGION_KEY, applied);
      }
      const reloaded = loadGame(getActiveSaveStorageKey(applied));
      saveSeqRef.current = Math.max(0, Math.floor(Number(reloaded.state.saveSeq) || 0));
      stateRef.current = reloaded.state;
      coinsRef.current = reloaded.coins;
      setState(reloaded.state);
      setCoins(reloaded.coins);
      setAuthProfileTick((v) => v + 1);
      if (telegram.isActive()) {
        void social.authenticateTelegramNow('login').then((ok) => {
          if (ok) {
            setAuthProfileTick((v) => v + 1);
            notify(
              stateRef.current.lang === 'en'
                ? 'Server switched & profile synced!'
                : 'Сервер переключён, профиль загружен!'
            );
          }
        });
      } else if (hasSession()) {
        setAuthGatePassed(true);
        void social.hydrateAfterAuth('login');
      }
    },
    [notify, social]
  );

  const handleTransferFromPeerServer = useCallback(
    async (sourceRegion: ServerRegion): Promise<{ ok: boolean; error?: string }> => {
      const initData = telegram.isActive() ? telegram.getInitData() : '';
      // If user clicks legacy transfer while still on EU inside Telegram, switch to Moscow first & auth there
      if (sourceRegion === 'eu' && getSelectedServerRegion() !== 'ru') {
        if (!initData) {
          return { ok: false, error: 'source_login_required' };
        }
        const applied = setSelectedServerRegion('ru');
        setServerRegionState(applied);
        telegram.setCloudValue(SERVER_REGION_KEY, applied);
        const authedOnRu = await apiAuth(initData, telegram.getUserInfo()?.displayName);
        if (!authedOnRu) {
          return { ok: false, error: 'transfer_failed' };
        }
      }
      const res = await transferProgressFromPeerServer(
        sourceRegion,
        initData || undefined
      );
      if (!res.ok || !res.save) {
        return { ok: false, error: res.error || 'transfer_failed' };
      }
      const parsed = parseSave(
        JSON.stringify({
          savedAtMs: Date.parse(res.save.updated_at) || Date.now(),
          state: res.save.state,
          coins: res.save.coins,
        })
      );
      if (!parsed.bundle) {
        return { ok: false, error: 'transfer_failed' };
      }
      const hydrated = hydrateState(parsed.bundle, undefined, { resetToStartScreen: false });
      const nextState: GameState = {
        ...hydrated.state,
        lang: stateRef.current.lang,
        activeTab: stateRef.current.activeTab,
        marketTradeTab: stateRef.current.marketTradeTab,
        citySubtab: stateRef.current.citySubtab,
        socialSubtab: stateRef.current.socialSubtab,
      };
      saveSeqRef.current = Math.max(0, Math.floor(Number(nextState.saveSeq) || 0));
      stateRef.current = nextState;
      coinsRef.current = hydrated.coins;
      setState(nextState);
      setCoins(hydrated.coins);
      try {
        const serialized = JSON.stringify(buildBundle(nextState, hydrated.coins));
        localStorage.setItem(getActiveSaveStorageKey(), serialized);
        const uid = getAuthUserId();
        if (uid) setLocalSaveOwnerUserId(uid);
        const regionCloudKey = getSelectedServerRegion() === 'ru' ? `${CLOUD_KEY}_ru` : CLOUD_KEY;
        telegram.saveCloud(regionCloudKey, serialized, true);
      } catch {
        // ignore storage errors
      }
      setAuthProfileTick((v) => v + 1);
      playSfx('reward');
      notify(
        stateRef.current.lang === 'en'
          ? 'Progress transferred to Moscow server!'
          : 'Прогресс перенесён на сервер Москва!'
      );
      return { ok: true };
    },
    [notify, playSfx]
  );

  const tgServerGateActive = telegram.isActive() && tgServerPromptState !== 'done';
  const showStartupAuthGate =
    !telegram.isActive() && !authGatePassed && (!social.sessionReady || social.hydratingAuth);
  authGateBlockedRef.current = showStartupAuthGate || tgServerGateActive || social.hydratingAuth;

  useEffect(() => {
    if (telegram.isActive()) return;
    let cancelled = false;

    const handleGoogleAccessToken = async (accessToken: string) => {
      setGoogleAuthBusy(true);
      try {
        const startParam =
          extractIncomingTrafficSource(telegram.getStartParam()) ||
          stateRef.current.referral.referredByCode ||
          undefined;
        const res = await loginWithGoogleAccessToken(accessToken, startParam);
        if (cancelled) return;
        if (res.ok) {
          try {
            sessionStorage.removeItem('cryptobomzh_skip_auth_prompt');
          } catch {
            // ignore
          }
          await social.hydrateAfterAuth('login');
          if (cancelled) return;
          setAuthProfileTick((v) => v + 1);
          setAuthGatePassed(true);
          setWebAuthOpen(false);
          playSfx('reward');
          notify(
            stateRef.current.lang === 'en'
              ? 'Signed in with Google!'
              : 'Вход через Google выполнен!'
          );
          maybeShowWelcomePlaque();
        } else {
          notify(
            stateRef.current.lang === 'en'
              ? 'Google sign in failed. Try again.'
              : 'Не удалось войти через Google. Попробуй снова.'
          );
        }
      } finally {
        if (!cancelled) setGoogleAuthBusy(false);
      }
    };

    const urlToken = extractOAuthAccessTokenFromUrl(window.location.href);
    if (urlToken) {
      try {
        window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
      } catch {
        // ignore
      }
      void handleGoogleAccessToken(urlToken);
    }

    const unsubscribeNativeOAuth = subscribeNativeOAuthCallback((tokenFromAppUrl) => {
      void handleGoogleAccessToken(tokenFromAppUrl);
    });

    return () => {
      cancelled = true;
      unsubscribeNativeOAuth();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  backButtonStateRef.current = {
    portfolioOpen,
    chatOpen,
    profileOpen,
    settingsOpen,
    privacyOpen,
    supportOpen,
    dailyOpen,
    roadmapOpen,
    helpOpen,
    storyModalOpen,
    tourOpen: Boolean(tourContext),
    tourHubOpen,
    starsTopUpOpen: starsTopUpState.open,
    streetEventOpen,
    moreMenuOpen,
    navMenuOpen: openNavMenu !== null,
    webAuthOpen,
    welcomePlaqueOpen,
    nicknameModalOpen,
    actionSheetOpen: Boolean(social.actionSheetTarget),
    inspectedOpen: Boolean(social.inspectedTarget),
  };

  // Keep live personal and clan season ranks available for season rollover rewards
  const myPersonalRankIdx = (social.liveTop ?? []).findIndex((entry) => entry.isPlayer);
  const myClanTag = state.customSyndicate?.tag || (state.syndicateId ? state.syndicateId.toUpperCase() : '');
  const sortedSeasonClans = useMemo(
    () =>
      [...(social.liveClans ?? [])].sort(
        (a, b) => (b.totalPoints || 0) - (a.totalPoints || 0) || b.members - a.members
      ),
    [social.liveClans]
  );
  const myClanRankIdx = myClanTag
    ? sortedSeasonClans.findIndex((c) => c.tag.toUpperCase() === myClanTag.toUpperCase())
    : -1;
  seasonRanksRef.current = {
    personalRank:
      myPersonalRankIdx >= 0
        ? myPersonalRankIdx + 1
        : social.liveTopMeta?.myRank ?? undefined,
    clanRank: myClanRankIdx >= 0 ? myClanRankIdx + 1 : undefined,
  };

  useEffect(() => {
    const t1 = window.setTimeout(() => setBootProgressPct((p) => Math.max(p, 66)), 180);
    const t2 = window.setTimeout(() => setBootProgressPct((p) => Math.max(p, 84)), 460);
    const tMin = window.setTimeout(() => setBootMinElapsed(true), 780);
    const tSkip = window.setTimeout(() => setBootAllowSkip(true), 2200);
    const tMax = window.setTimeout(() => setBootSkipped(true), 4200);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(tMin);
      window.clearTimeout(tSkip);
      window.clearTimeout(tMax);
    };
  }, []);

  const startupSyncStillBusy =
    tgServerPromptState === 'checking' || googleAuthBusy || social.hydratingAuth;

  useEffect(() => {
    if (bootSplashPhase !== 'visible') return;
    if (!bootMinElapsed) return;
    if (startupSyncStillBusy && !bootSkipped) return;
    setBootProgressPct(100);
    setBootSplashPhase('exiting');
    const doneTimer = window.setTimeout(() => {
      setBootSplashPhase('done');
    }, 280);
    return () => window.clearTimeout(doneTimer);
  }, [bootSplashPhase, bootMinElapsed, startupSyncStillBusy, bootSkipped]);

  const bootStatusText =
    tgServerPromptState === 'checking'
      ? state.lang === 'en'
        ? 'Connecting to Telegram...'
        : 'Подключаем Telegram...'
      : googleAuthBusy
        ? state.lang === 'en'
          ? 'Completing Google sign-in...'
          : 'Завершаем вход через Google...'
        : social.hydratingAuth
          ? state.lang === 'en'
            ? 'Syncing cloud profile...'
            : 'Синхронизируем профиль...'
          : bootProgressPct >= 98
            ? state.lang === 'en'
              ? 'Market ready'
              : 'Готово к торгам'
            : state.lang === 'en'
              ? 'Loading market & portfolio...'
              : 'Загружаем рынок и портфель...';

  const loadingSplashNode =
    bootSplashPhase !== 'done' ? (
      <LoadingScreen
        lang={state.lang}
        progressPct={bootProgressPct}
        statusText={bootStatusText}
        exiting={bootSplashPhase === 'exiting'}
        allowSkip={bootAllowSkip}
        onSkip={() => setBootSkipped(true)}
      />
    ) : null;

  const {
    priceTickSeq,
    marketStats,
    focusRegenSecLeft,
    stressReliefSecLeft,
    futuresDrainSecLeft,
    energyWarningSecLeft,
    resetEnergyWarning,
  } = useSimulationLoop({
    stateRef,
    coinsRef,
    setState,
    setCoins,
    setNowMs,
    persist,
    notify,
    playSfx,
    spawnFloater,
    onBotPushEvent: (payload) => {
      if (social.sessionReady && stateRef.current.tgNotificationsEnabled !== false) {
        void notifyGameEvent(payload);
      }
    },
    seasonRanksRef,
    paused:
      adBusy ||
      showStartupAuthGate ||
      tgServerGateActive ||
      social.hydratingAuth ||
      bootSplashPhase === 'visible',
  });

  useEffect(() => {
    const anyModal =
      Boolean(tourContext) ||
      tourHubOpen ||
      starsTopUpState.open ||
      storyModalOpen ||
      welcomePlaqueOpen ||
      nicknameModalOpen ||
      helpOpen ||
      profileOpen ||
      Boolean(social.actionSheetTarget) ||
      Boolean(social.inspectedTarget) ||
      privacyOpen ||
      settingsOpen ||
      supportOpen ||
      dailyOpen ||
      roadmapOpen ||
      chatOpen ||
      portfolioOpen ||
      streetEventOpen ||
      moreMenuOpen;
    telegram.syncBackButton(anyModal || state.activeTab !== 'home');
  }, [
    tourContext,
    tourHubOpen,
    starsTopUpState.open,
    storyModalOpen,
    welcomePlaqueOpen,
    nicknameModalOpen,
    state.activeTab,
    helpOpen,
    profileOpen,
    social.actionSheetTarget,
    social.inspectedTarget,
    privacyOpen,
    settingsOpen,
    supportOpen,
    dailyOpen,
    roadmapOpen,
    chatOpen,
    portfolioOpen,
    streetEventOpen,
    moreMenuOpen,
  ]);

  handleBackActionRef.current = (): boolean => {
    const m = backButtonStateRef.current;
    if (m.privacyOpen) setPrivacyOpen(false);
    else if (m.inspectedOpen) social.setInspectedTarget(null);
    else if (m.actionSheetOpen) social.setActionSheetTarget(null);
    else if (m.nicknameModalOpen) setNicknameModalOpen(false);
    else if (m.welcomePlaqueOpen) dismissWelcomePlaque();
    else if (m.webAuthOpen) setWebAuthOpen(false);
    else if (m.storyModalOpen) {
      setStoryModalOpen(false);
      setManualStoryChapter(null);
    } else if (m.navMenuOpen) setOpenNavMenu(null);
    else if (m.moreMenuOpen) setMoreMenuOpen(false);
    else if (m.streetEventOpen) setStreetEventOpen(false);
    else if (m.starsTopUpOpen) setStarsTopUpState({ open: false, forSku: null });
    else if (m.tourHubOpen) setTourHubOpen(false);
    else if (m.tourOpen) setTourContext(null);
    else if (m.dailyOpen) setDailyOpen(false);
    else if (m.roadmapOpen) setRoadmapOpen(false);
    else if (m.supportOpen) setSupportOpen(false);
    else if (m.settingsOpen) setSettingsOpen(false);
    else if (m.profileOpen) setProfileOpen(false);
    else if (m.portfolioOpen) setPortfolioOpen(false);
    else if (m.chatOpen) setChatOpen(false);
    else if (m.helpOpen) setHelpOpen(false);
    else if (stateRef.current.activeTab !== 'home') {
      setState((prev) => ({ ...prev, activeTab: 'home' }));
    } else {
      return false;
    }
    return true;
  };

  // Desktop Escape key + Native Android hardware Back button (Capacitor)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return;
      }
      if (handleBackActionRef.current()) {
        e.preventDefault();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    let disposed = false;
    let removeNativeListener: (() => void) | null = null;
    if (isNativeAndroidApk()) {
      void import('@capacitor/app')
        .then(async ({ App: CapApp }) => {
          if (disposed) return;
          const handle = await CapApp.addListener('backButton', () => {
            if (handleBackActionRef.current()) return;
            const now = Date.now();
            if (now - lastBackExitPressMsRef.current < 2200) {
              void CapApp.exitApp();
              return;
            }
            lastBackExitPressMsRef.current = now;
            notify(
              stateRef.current.lang === 'en'
                ? 'Press Back again to exit'
                : 'Нажми «Назад» ещё раз для выхода'
            );
          });
          if (disposed) {
            void handle.remove();
          } else {
            removeNativeListener = () => {
              void handle.remove();
            };
          }
        })
        .catch(() => {
          // Non-native fallback
        });
    }

    return () => {
      disposed = true;
      window.removeEventListener('keydown', onKeyDown);
      removeNativeListener?.();
    };
  }, [notify]);

  useEffect(() => {
    document.documentElement.lang = state.lang;
  }, [state.lang]);

  // Poll live waiting Mafia & Battleship rooms for More menu & Hub badges
  useEffect(() => {
    if (!social.sessionReady) return;
    let alive = true;
    const load = async () => {
      const res = await fetchMinigamesSummary();
      if (alive && res) setMinigamesSummary(res);
    };
    void load();
    const id = window.setInterval(() => {
      void load();
    }, 30_000);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, [social.sessionReady, moreMenuOpen, state.activeTab]);

  useEffect(() => {
    if (!state.activeStreetEvent && streetEventOpen) setStreetEventOpen(false);
  }, [state.activeStreetEvent, streetEventOpen]);

  useEffect(() => {
    if (!state.activeSideJob) return;
    setMoreMenuOpen(false);
    setProfileOpen(false);
    setSettingsOpen(false);
    setSupportOpen(false);
    setDailyOpen(false);
    setRoadmapOpen(false);
    setPortfolioOpen(false);
    setStreetEventOpen(false);
    setHelpOpen(false);
    setTourHubOpen(false);
    setStarsTopUpState({ open: false, forSku: null });
    setStoryModalOpen(false);
  }, [state.activeSideJob]);

  const unlockedFeatures = getUnlockedFeatures(state, coins);

  const pendingUnlockId: FeatureUnlockId | null =
    !tgServerGateActive &&
    !showStartupAuthGate &&
    !welcomePlaqueOpen &&
    !nicknameModalOpen &&
    state.tutorialDone &&
    state.sleepSecLeft === 0 &&
    !state.activeSideJob &&
    !state.gameOverReason
      ? FEATURE_UNLOCK_ORDER.find(
          (id) => unlockedFeatures[id] && !state.seenFeatureTutorials.includes(id)
        ) ?? null
      : null;

  const pendingStoryId: string | null =
    !tgServerGateActive &&
    !showStartupAuthGate &&
    !welcomePlaqueOpen &&
    !nicknameModalOpen &&
    state.sleepSecLeft === 0 &&
    !state.activeSideJob &&
    !state.gameOverReason &&
    !pendingUnlockId
      ? getNextUnseenStoryChapterId(state)
      : null;

  const isTutorialOverlayOpen =
    !tgServerGateActive &&
    !showStartupAuthGate &&
    !welcomePlaqueOpen &&
    !nicknameModalOpen &&
    !state.tutorialDone &&
    state.activeTab === 'market' &&
    !storyModalOpen &&
    !pendingUnlockId &&
    !tourContext &&
    !tourHubOpen;

  const isTourSandbox = isTutorialOverlayOpen || Boolean(tourContext);

  const activeTutorialTourAttr = isTutorialOverlayOpen
    ? TUTORIAL_CONTENT[Math.max(0, Math.min(TUTORIAL_STEPS - 1, state.tutorialStep))]?.tour || ''
    : '';
  const hideMobileHeaderForTour =
    isTourSandbox && activeTutorialTourAttr !== 'header-stats';
  const hideMobileNavForTour = isTourSandbox;
  const tourChromeKey = `${hideMobileHeaderForTour ? '1' : '0'}:${hideMobileNavForTour ? '1' : '0'}`;

  const canShowPassiveOverlay =
    !tgServerGateActive &&
    !showStartupAuthGate &&
    !welcomePlaqueOpen &&
    !nicknameModalOpen &&
    !storyModalOpen &&
    !pendingStoryId &&
    !pendingUnlockId &&
    !isTutorialOverlayOpen &&
    !tourContext &&
    !tourHubOpen &&
    !state.gameOverReason &&
    state.sleepSecLeft === 0 &&
    !state.activeSideJob;

  useEffect(() => {
    if (storeReviewCheckedRef.current || storeReviewOpen) return;
    if (!canShowPassiveOverlay || welcomeBackReport) return;
    if (
      dailyOpen ||
      roadmapOpen ||
      helpOpen ||
      profileOpen ||
      settingsOpen ||
      privacyOpen ||
      chatOpen ||
      state.activeTab === 'minigames'
    ) {
      return;
    }
    const netWorth = getNetWorth(state, coins);
    if (!shouldShowStoreReviewPrompt(state, netWorth)) return;
    const timer = window.setTimeout(() => {
      if (storeReviewCheckedRef.current) return;
      storeReviewCheckedRef.current = true;
      markStoreReviewShown();
      setStoreReviewOpen(true);
    }, 6000);
    return () => window.clearTimeout(timer);
  }, [
    canShowPassiveOverlay,
    welcomeBackReport,
    storeReviewOpen,
    dailyOpen,
    roadmapOpen,
    helpOpen,
    profileOpen,
    settingsOpen,
    privacyOpen,
    chatOpen,
    state,
    coins,
  ]);

  useEffect(() => {
    let cancelled = false;
    if (
      pendingStoryId &&
      !storyModalOpen &&
      lastAutoStoryIdRef.current !== pendingStoryId
    ) {
      lastAutoStoryIdRef.current = pendingStoryId;
      void import('./data/storyData')
        .then(({ STORY_CHAPTERS }) => {
          if (cancelled) return;
          const chapter = STORY_CHAPTERS.find((ch) => ch.id === pendingStoryId) || null;
          if (!chapter) return;
          setManualStoryChapter(chapter);
          setStoryModalOpen(true);
        })
        .catch(() => {
          if (!cancelled && lastAutoStoryIdRef.current === pendingStoryId) {
            lastAutoStoryIdRef.current = null;
          }
        });
    } else if (!pendingStoryId) {
      lastAutoStoryIdRef.current = null;
    }
    return () => {
      cancelled = true;
    };
  }, [pendingStoryId, storyModalOpen]);

  useEffect(() => {
    if (pendingUnlockId && lastAnnouncedUnlockRef.current !== pendingUnlockId) {
      lastAnnouncedUnlockRef.current = pendingUnlockId;
      playSfx('reward');
      telegram.haptic('success');
    } else if (!pendingUnlockId) {
      lastAnnouncedUnlockRef.current = null;
    }
  }, [pendingUnlockId, playSfx]);

  // Auto-bind incoming referral code (?ref= or Telegram start_param) and handle mafia_CODE / bs_CODE deep links
  useEffect(() => {
    const rawStart = telegram.getStartParam();
    const trimmedStart = rawStart.trim();
    const mafiaMatch = /^mafia[_-]([A-Za-z0-9]{4,8})$/i.exec(trimmedStart);
    const bsMatch = /^bs[_-]([A-Za-z0-9]{4,8})$/i.exec(trimmedStart);
    const raceMatch = /^race[_-]([A-Za-z0-9]{4,8})$/i.exec(trimmedStart);
    if (mafiaMatch) {
      setActiveMinigame('mafia');
      setPendingMafiaCode(mafiaMatch[1].toUpperCase());
      updateAndSave((s) => ({ ...s, activeTab: 'minigames' }));
    } else if (bsMatch) {
      setActiveMinigame('battleship');
      setPendingBattleshipCode(bsMatch[1].toUpperCase());
      updateAndSave((s) => ({ ...s, activeTab: 'minigames' }));
    } else if (raceMatch) {
      setActiveMinigame('race');
      setPendingRaceCode(raceMatch[1].toUpperCase());
      updateAndSave((s) => ({ ...s, activeTab: 'minigames' }));
    }
    const incoming = extractIncomingReferralCode(rawStart);
    if (!incoming) return;
    const cur = stateRef.current;
    if (incoming === cur.referral.myCode) return;
    if (!canBindReferralCode(cur).allowed) return;
    dispatch({ type: 'bindReferralCode', code: incoming, nowMs: Date.now() });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleLockedFeature = (id: FeatureUnlockId) => {
    playSfx('error');
    notify(getFeatureUnlockHint(id, stateRef.current, coinsRef.current));
  };

  const seenAutoToursRef = useRef<Set<TourContextId>>(readSeenAutoTours(getActiveSaveStorageKey()));

  const markAutoTourSeen = useCallback((ctx: TourContextId) => {
    const set = seenAutoToursRef.current;
    if (!set.has(ctx)) {
      set.add(ctx);
      writeSeenAutoTours(getActiveSaveStorageKey(), set);
    }
  }, []);

  const launchSmartTour = useCallback(
    (ctx: TourContextId) => {
      markAutoTourSeen(ctx);
      if (ctx === 'market:limit') {
        setRequestedSpotMode((prev) => ({ mode: 'limit', seq: (prev?.seq ?? 0) + 1 }));
      } else if (ctx === 'market:spot' || ctx === 'market:whales') {
        setRequestedSpotMode((prev) => ({ mode: 'market', seq: (prev?.seq ?? 0) + 1 }));
      } else if (ctx === 'market:futures') {
        setRequestedTpSl((prev) => ({ open: true, seq: (prev?.seq ?? 0) + 1 }));
      }
      setTourContext(ctx);
    },
    [markAutoTourSeen]
  );

  // Clear one-shot Market Mentor Guide open request after player leaves the Market tab
  useEffect(() => {
    if (state.activeTab !== 'market' && requestedMarketGuide) {
      setRequestedMarketGuide(null);
    }
  }, [state.activeTab, requestedMarketGuide]);

  const handleSelectTourSection = useCallback(
    (ctx: TourContextId) => {
      playSfx('nav');
      setTourHubOpen(false);
      setHelpOpen(false);
      setMoreMenuOpen(false);
      setOpenNavMenu(null);

      const cur = stateRef.current;
      const unlocks = getUnlockedFeatures(cur, coinsRef.current);

      if (ctx === 'home') {
        updateAndSave((s) => ({ ...s, activeTab: 'home' }));
      } else if (ctx === 'market:spot' || ctx === 'market:whales') {
        updateAndSave((s) => ({ ...s, activeTab: 'market', marketTradeTab: 'spot' }));
      } else if (ctx === 'market:limit') {
        if (unlocks.limit_orders) {
          updateAndSave((s) => ({ ...s, activeTab: 'market', marketTradeTab: 'spot' }));
        }
      } else if (ctx === 'market:futures') {
        if (unlocks.futures) {
          updateAndSave((s) => ({ ...s, activeTab: 'market', marketTradeTab: 'futures' }));
        }
      } else if (ctx === 'market:options') {
        if (unlocks.options) {
          updateAndSave((s) => ({ ...s, activeTab: 'market', marketTradeTab: 'options' }));
        }
      } else if (ctx === 'market:listing') {
        if (unlocks.listing) {
          updateAndSave((s) => ({ ...s, activeTab: 'market', marketTradeTab: 'listing' }));
        }
      } else if (ctx === 'market:copy') {
        if (unlocks.copy) {
          updateAndSave((s) => ({ ...s, activeTab: 'market', marketTradeTab: 'copy' }));
        }
      } else if (ctx === 'market:p2p') {
        if (unlocks.p2p) {
          updateAndSave((s) => ({ ...s, activeTab: 'market', marketTradeTab: 'p2p' }));
        }
      } else if (ctx === 'city:shop') {
        updateAndSave((s) => ({ ...s, activeTab: 'city', citySubtab: 'shop' }));
      } else if (ctx === 'city:bank') {
        if (unlocks.bank) {
          updateAndSave((s) => ({ ...s, activeTab: 'city', citySubtab: 'money' }));
        }
      } else if (ctx === 'city:jobs') {
        updateAndSave((s) => ({ ...s, activeTab: 'city', citySubtab: 'jobs' }));
      } else if (ctx === 'social:top') {
        if (unlocks.social) {
          updateAndSave((s) => ({ ...s, activeTab: 'social', socialSubtab: 'top' }));
        }
      } else if (ctx === 'social:season') {
        if (unlocks.social) {
          updateAndSave((s) => ({ ...s, activeTab: 'social', socialSubtab: 'season' }));
        }
      } else if (ctx === 'social:medals') {
        if (unlocks.social) {
          updateAndSave((s) => ({ ...s, activeTab: 'social', socialSubtab: 'medals' }));
        }
      } else if (ctx === 'clans') {
        if (unlocks.clans) {
          updateAndSave((s) => ({ ...s, activeTab: 'clans' }));
        }
      } else if (ctx === 'mafia' || ctx === 'battleship' || ctx === 'race') {
        setActiveMinigame(ctx);
        updateAndSave((s) => ({ ...s, activeTab: 'minigames' }));
      } else if (ctx === 'donate') {
        updateAndSave((s) => ({ ...s, activeTab: 'donate' }));
      } else if (ctx === 'referral') {
        updateAndSave((s) => ({ ...s, activeTab: 'referral' }));
      }

      window.setTimeout(() => {
        launchSmartTour(ctx);
      }, 90);
    },
    [playSfx, updateAndSave, launchSmartTour]
  );

  const handleOpenMarketGuideFromHub = useCallback(() => {
    playSfx('nav');
    setTourHubOpen(false);
    setHelpOpen(false);
    setTourContext(null);
    setMoreMenuOpen(false);
    setOpenNavMenu(null);
    updateAndSave((s) => ({ ...s, activeTab: 'market', marketTradeTab: 'spot' }));
    setRequestedMarketGuide((prev) => ({ open: true, seq: (prev?.seq ?? 0) + 1 }));
  }, [playSfx, updateAndSave]);

  // Sync seen auto-tours when switching account save slot & avoid re-running Spot tour right after initial onboarding
  useEffect(() => {
    seenAutoToursRef.current = readSeenAutoTours(getActiveSaveStorageKey());
    if (state.tutorialDone) {
      markAutoTourSeen('market:spot');
    }
  }, [state.tutorialDone, markAutoTourSeen]);

  // Automatically launch interactive tour the very first time player opens any new tab or subtab
  useEffect(() => {
    if (
      !state.tutorialDone ||
      tgServerGateActive ||
      showStartupAuthGate ||
      welcomePlaqueOpen ||
      nicknameModalOpen ||
      storyModalOpen ||
      Boolean(pendingUnlockId) ||
      helpOpen ||
      tourHubOpen ||
      starsTopUpState.open ||
      dailyOpen ||
      roadmapOpen ||
      moreMenuOpen ||
      Boolean(tourContext)
    ) {
      return;
    }
    const ctx = resolveTourContext(state, activeMinigame);
    if (seenAutoToursRef.current.has(ctx)) return;
    const timer = window.setTimeout(() => {
      if (seenAutoToursRef.current.has(ctx)) return;
      launchSmartTour(ctx);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [
    state.tutorialDone,
    state.activeTab,
    state.marketTradeTab,
    state.citySubtab,
    state.socialSubtab,
    activeMinigame,
    tgServerGateActive,
    showStartupAuthGate,
    welcomePlaqueOpen,
    nicknameModalOpen,
    storyModalOpen,
    pendingUnlockId,
    helpOpen,
    tourHubOpen,
    starsTopUpState.open,
    dailyOpen,
    roadmapOpen,
    moreMenuOpen,
    tourContext,
    launchSmartTour,
  ]);

  const handleDismissFeatureUnlock = (mode: 'skip' | 'open' | 'tour') => {
    if (!pendingUnlockId) return;
    const def = FEATURE_UNLOCKS[pendingUnlockId];
    playSfx(mode === 'skip' ? 'cancel' : 'nav');
    setMoreMenuOpen(false);
    const shouldNavigate = mode === 'open' || mode === 'tour';
    updateAndSave((s) => ({
      ...s,
      seenFeatureTutorials: s.seenFeatureTutorials.includes(pendingUnlockId)
        ? s.seenFeatureTutorials
        : [...s.seenFeatureTutorials, pendingUnlockId],
      ...(shouldNavigate
        ? {
            activeTab: def.targetTab,
            ...(def.targetCitySubtab ? { citySubtab: def.targetCitySubtab } : {}),
            ...(def.targetMarketTab ? { marketTradeTab: def.targetMarketTab } : {}),
          }
        : {}),
    }));
    if (mode === 'tour') {
      window.setTimeout(() => launchSmartTour(def.tourContextId), 90);
    }
  };

  const handleSwitchTab = (tab: TabId, citySubtab?: CitySubtab, socialSubtab?: SocialSubtab) => {
    if (tab === 'p2p') {
      if (!unlockedFeatures.p2p) {
        handleLockedFeature('p2p');
        return;
      }
      if (state.activeTab !== 'market' || state.marketTradeTab !== 'p2p') playSfx('nav');
      setMoreMenuOpen(false);
      setOpenNavMenu(null);
      updateAndSave((s) => ({
        ...s,
        activeTab: 'market',
        marketTradeTab: 'p2p',
      }));
      return;
    }
    if (tab === 'social' && !unlockedFeatures.social) {
      handleLockedFeature('social');
      return;
    }
    if (tab === 'clans' && !unlockedFeatures.clans) {
      handleLockedFeature('clans');
      return;
    }
    if (tab === 'city' && citySubtab === 'money' && !unlockedFeatures.bank) {
      handleLockedFeature('bank');
      return;
    }
    if (state.activeTab !== tab || (citySubtab && state.citySubtab !== citySubtab)) {
      playSfx('nav');
    }
    setMoreMenuOpen(false);
    setOpenNavMenu(null);
    updateAndSave((s) => ({
      ...s,
      activeTab: tab,
      ...(citySubtab ? { citySubtab } : {}),
      ...(socialSubtab ? { socialSubtab } : tab === 'social' ? { socialSubtab: 'top' } : {}),
    }));
  };

  const notifySandbox = (ruText: string, enText: string) => {
    playSfx('reward');
    telegram.haptic('light');
    notify(stateRef.current.lang === 'en' ? enText : ruText);
  };

  // Market & trading handlers (when isTourSandbox is active, financial actions use virtual test funds only)
  const handleSetListingStake = (amount: number) =>
    updateAndSave((s) => ({ ...s, listingStakeAmount: Math.max(0, amount) }));
  const handleEnterListing = (amount: number) => {
    if (isTourSandbox) {
      notifySandbox(
        `🎓 Тестовая заявка на листинг ($${Math.round(amount)} учебного счёта) — баланс не тронут`,
        `🎓 Sandbox launchpad entry ($${Math.round(amount)} test funds) — balance untouched`
      );
      return { ok: true, state: stateRef.current };
    }
    return dispatch({ type: 'enterListing', stake: amount, nowMs: Date.now() });
  };
  const handleSellListing = () => {
    if (isTourSandbox) {
      notifySandbox(
        '🎓 Тестовая фиксация листинга выполнена (баланс не тронут)',
        '🎓 Sandbox launchpad sell complete (balance untouched)'
      );
      return { ok: true, state: stateRef.current };
    }
    return dispatch({ type: 'sellListing', nowMs: Date.now() });
  };
  const handleSetCopyStake = (amount: number) =>
    updateAndSave((s) => ({ ...s, copyStakeAmount: Math.max(0, amount) }));
  const handleSetCopyStopLoss = (slPct: number) => {
    playSfx('click');
    updateAndSave((s) => ({ ...s, copyStopLossPct: slPct }));
  };
  const handleStartCopyTrade = (trader: CopyTraderProfile, stake: number, stopLossPct: number) => {
    if (isTourSandbox) {
      notifySandbox(
        `🎓 Тестовый запуск копитрейда за ${trader.nick} ($${Math.round(stake)} учебных) — баланс не тронут`,
        `🎓 Sandbox copy-trade launch on ${trader.nick} ($${Math.round(stake)} test cash) — balance untouched`
      );
      return { ok: true, state: stateRef.current };
    }
    return dispatch({ type: 'startCopyTrade', trader, stake, stopLossPct, nowMs: Date.now() });
  };
  const handleStopCopyTrade = () => {
    if (isTourSandbox) {
      notifySandbox(
        '🎓 Тестовая остановка копитрейда (реальные средства не затронуты)',
        '🎓 Sandbox copy-trade stopped (real funds untouched)'
      );
      return { ok: true, state: stateRef.current };
    }
    return dispatch({ type: 'stopCopyTrade', nowMs: Date.now() });
  };
  const handleAnalyzeNews = () => {
    if (isTourSandbox) {
      const nextNews = NEWS_ITEMS[stateRef.current.newsIndex % NEWS_ITEMS.length];
      notifySandbox(
        `🎓 Учебный разбор ($15 тестовых): ${nextNews?.impactRu || 'реальный баланс сохранён'}`,
        `🎓 Sandbox news intel ($15 test cash): ${nextNews?.impactEn || 'real balance untouched'}`
      );
      return { ok: true, state: stateRef.current };
    }
    return dispatch({ type: 'analyzeNews' });
  };
  const handleSpotTrade = (side: SpotSide, qty: number) => {
    if (isTourSandbox) {
      notifySandbox(
        `🎓 Учебная сделка: ${side === 'buy' ? 'покупка' : 'продажа'} ${qty} ${stateRef.current.selectedCoin} (на тестовые деньги)`,
        `🎓 Sandbox trade: ${side === 'buy' ? 'bought' : 'sold'} ${qty} ${stateRef.current.selectedCoin} (test funds only)`
      );
      return { ok: true, state: stateRef.current };
    }
    return dispatch({ type: 'spotTrade', side, qty, nowMs: Date.now() });
  };
  const handleQuickFirstBuy = () => {
    const curCoin = coins.find((c) => c.id === state.selectedCoin) || coins[0];
    if (!curCoin || curCoin.price <= 0) return;
    if (isTourSandbox) {
      notifySandbox(
        `🎓 Тестовая покупка ${curCoin.name} на учебные $25 выполнена! Реальный баланс не тронут.`,
        `🎓 Sandbox test buy: $25 of ${curCoin.name} executed with test funds!`
      );
      return;
    }
    if (state.balance < 5) return;
    const spend = Math.max(5, Math.floor(state.balance * 0.25 * 100) / 100);
    const estBuyUnit = curCoin.price * 1.005;
    const qty = Number((spend / estBuyUnit).toFixed(6));
    if (qty > 0) {
      dispatch({ type: 'spotTrade', side: 'buy', qty, nowMs: Date.now() });
    }
  };
  const handleCreateLimitOrder = (side: SpotSide, qty: number, targetPrice: number) => {
    if (isTourSandbox) {
      notifySandbox(
        `🎓 Тестовая лимитка ${side === 'buy' ? 'BUY' : 'SELL'} @ $${targetPrice} создана на учебный счёт!`,
        `🎓 Sandbox limit order ${side === 'buy' ? 'BUY' : 'SELL'} @ $${targetPrice} placed (test funds)!`
      );
      return { ok: true, state: stateRef.current };
    }
    return dispatch({ type: 'createLimitOrder', side, qty, targetPrice, nowMs: Date.now() });
  };
  const handleCancelLimitOrder = (orderId: string) => {
    if (isTourSandbox) {
      notifySandbox(
        '🎓 Тестовая отмена лимитки (учебный режим)',
        '🎓 Sandbox limit cancel (training mode)'
      );
      return { ok: true, state: stateRef.current };
    }
    return dispatch({ type: 'cancelLimitOrder', orderId });
  };
  const handleSetLeverage = (lev: number) => dispatch({ type: 'setLeverage', leverage: lev });
  const handleOpenFutures = (
    side: 'long' | 'short',
    margin: number,
    tpPct: number | null,
    slPct: number | null
  ) => {
    if (isTourSandbox) {
      notifySandbox(
        `🎓 Тестовый фьючерс ${side.toUpperCase()} x${stateRef.current.leverage} ($${Math.round(margin)} учебного залога) — баланс не тронут!`,
        `🎓 Sandbox ${side.toUpperCase()} x${stateRef.current.leverage} ($${Math.round(margin)} test margin) — real cash untouched!`
      );
      return { ok: true, state: stateRef.current };
    }
    return dispatch({ type: 'openFutures', side, margin, tpPct, slPct });
  };
  const handleCloseFutures = () => {
    if (isTourSandbox) {
      notifySandbox(
        '🎓 Тестовое закрытие фьючерса (реальные средства не тронуты)',
        '🎓 Sandbox futures close (real funds untouched)'
      );
      return { ok: true, state: stateRef.current };
    }
    return dispatch({ type: 'closeFutures', nowMs: Date.now() });
  };
  const handleOpenOption = (
    coinId: CoinId,
    direction: OptionDirection,
    durationSec: OptionDurationSec,
    stake: number
  ) => {
    if (isTourSandbox) {
      notifySandbox(
        `🎓 Тестовый опцион ${direction === 'up' ? '▲ ВЫШЕ' : '▼ НИЖЕ'} (${durationSec}s · $${Math.round(stake)} учебных) — баланс не тронут!`,
        `🎓 Sandbox option ${direction === 'up' ? '▲ HIGHER' : '▼ LOWER'} (${durationSec}s · $${Math.round(stake)} test cash) — balance untouched!`
      );
      return { ok: true, state: stateRef.current };
    }
    return dispatch({ type: 'openOption', coinId, direction, durationSec, stake, nowMs: Date.now() });
  };
  const handleSetOptionStake = (amount: number) =>
    updateAndSave((s) => ({ ...s, optionStakeAmount: Math.max(0, amount) }));
  const handleSetOptionDuration = (dur: OptionDurationSec) => {
    playSfx('click');
    updateAndSave((s) => ({ ...s, optionDurationSec: dur }));
  };

  // Real-player P2P server delta & trust sync handlers
  const handleApplyP2PServerDelta = useCallback(
    (res: P2PMutationResponse, logText?: string) => {
      updateAndSave((s) => {
        const nextHoldings = { ...s.holdings };
        let computedP2pDeltaUsd = Number(res.balanceDelta) || 0;
        for (const [cid, delta] of Object.entries(res.coinDeltas || {})) {
          if (cid in nextHoldings) {
            const key = cid as CoinId;
            const dNum = Number(delta) || 0;
            nextHoldings[key] = Math.max(0, Number(((nextHoldings[key] || 0) + dNum).toFixed(6)));
            const coinPx = coinsRef.current.find((c) => c.id === key)?.price || 0;
            computedP2pDeltaUsd += dNum * coinPx;
          }
        }
        const balDelta = Number(res.balanceDelta) || 0;
        const dealsDelta = Math.max(0, Math.floor(Number(res.dealsCountDelta) || 0));
        const curAdminRev = Math.max(0, Math.floor(Number(s.adminRevision) || 0));
        const nextAdminRev =
          typeof res.adminRevision === 'number' && Number.isFinite(res.adminRevision)
            ? Math.max(curAdminRev, Math.floor(res.adminRevision))
            : curAdminRev;
        const revDelta = Math.max(0, nextAdminRev - curAdminRev);
        const alignedSaveSeq = Math.max(0, Math.floor(Number(s.saveSeq) || 0)) + revDelta;
        const nextSeasonP2pProfit =
          typeof res.seasonP2pProfit === 'number' && Number.isFinite(res.seasonP2pProfit)
            ? Number(res.seasonP2pProfit.toFixed(2))
            : Number(((Number(s.seasonP2pProfit) || 0) + computedP2pDeltaUsd).toFixed(2));
        return {
          ...s,
          balance: Math.max(0, Number((s.balance + balDelta).toFixed(2))),
          holdings: nextHoldings,
          seasonP2pProfit: nextSeasonP2pProfit,
          adminRevision: nextAdminRev,
          saveSeq: alignedSaveSeq,
          stats: dealsDelta > 0 ? { ...s.stats, p2pDealsCount: s.stats.p2pDealsCount + dealsDelta } : s.stats,
          dailyStats:
            dealsDelta > 0
              ? { ...s.dailyStats, p2pDealsToday: s.dailyStats.p2pDealsToday + dealsDelta }
              : s.dailyStats,
          p2pActivityLog: logText
            ? [{ day: s.day, text: logText }, ...s.p2pActivityLog].slice(0, 20)
            : s.p2pActivityLog,
        };
      });
    },
    [updateAndSave]
  );

  const handleUpdateP2PTrust = useCallback(
    (trust: P2PTrustSummary) => {
      updateAndSave((s) => {
        const prev = s.p2pTrust;
        if (
          prev &&
          prev.ratingPct === trust.ratingPct &&
          prev.ratedDeals === trust.ratedDeals &&
          prev.scamStrikes === trust.scamStrikes &&
          prev.dealsToday === trust.dealsToday
        ) {
          return s;
        }
        return { ...s, p2pTrust: trust };
      });
    },
    [updateAndSave]
  );

  const sandboxShopNotify = () =>
    notifySandbox(
      '🎓 Тестовая покупка в Магазине выполнена на учебные деньги — реальный баланс не тронут!',
      '🎓 Sandbox Shop purchase complete with test funds — real balance untouched!'
    );

  const handleBuyConsumable = (id: string) =>
    isTourSandbox ? sandboxShopNotify() : dispatch({ type: 'buyConsumable', id });
  const handleBuyUpgrade = (id: string) =>
    isTourSandbox ? sandboxShopNotify() : dispatch({ type: 'buyUpgrade', id });
  const handleBuyHousing = (id: string) =>
    isTourSandbox ? sandboxShopNotify() : dispatch({ type: 'buyHousing', id });
  const handleBuyCar = (id: string) =>
    isTourSandbox ? sandboxShopNotify() : dispatch({ type: 'buyCar', id });
  const handleBuyClothing = (id: string) =>
    isTourSandbox ? sandboxShopNotify() : dispatch({ type: 'buyClothing', id });
  const handleEquipClothing = (id: string) =>
    isTourSandbox ? sandboxShopNotify() : dispatch({ type: 'equipClothing', id });
  const handleMarkStorySeen = (storyId: string) => dispatch({ type: 'markStorySeen', storyId });
  const handleBorrow = (amt: number) => {
    if (isTourSandbox) {
      notifySandbox(
        `🎓 Тестовый кредит $${Math.round(amt)} оформлен в учебном режиме — реальный долг не начислен!`,
        `🎓 Sandbox loan $${Math.round(amt)} previewed — no real debt added!`
      );
      return;
    }
    dispatch({ type: 'borrow', amount: amt });
  };
  const handleRepay = (amt: number) => {
    if (isTourSandbox) {
      notifySandbox(
        '🎓 Тестовое погашение кредита проверено (реальный баланс не тронут)',
        '🎓 Sandbox debt repayment previewed (real balance untouched)'
      );
      return;
    }
    dispatch({ type: 'repay', amount: amt });
  };
  const handleSideJob = (type: SideJobId) => {
    if (isTourSandbox) {
      notifySandbox(
        '🎓 Тестовая смена подработки проверена — энергия и время не потрачены!',
        '🎓 Sandbox side-job shift checked — zero energy or time spent!'
      );
      return;
    }
    dispatch({ type: 'sideJob', job: type, nowMs: Date.now() });
  };
  const handleSleep = () => dispatch({ type: 'sleep' });
  const handleClaimTask = (taskId: string) => dispatch({ type: 'claimTask', taskId });
  const handleClaimWeeklyTask = (taskId: string) => dispatch({ type: 'claimWeeklyTask', taskId });
  const handleClaimSeasonPassTier = (tier: number, track: 'free' | 'pro') =>
    dispatch({ type: 'claimSeasonPassTier', tier, track, nowMs: Date.now() });
  const handleClaimAllSeasonPass = () =>
    dispatch({ type: 'claimAllSeasonPass', nowMs: Date.now() });
  const handleUseVaultEnergy = () =>
    dispatch({ type: 'useVaultEnergy', nowMs: Date.now() });
  const handleUseVaultAntistress = () =>
    dispatch({ type: 'useVaultAntistress', nowMs: Date.now() });
  const handleUseVaultTicket = (ticketId: BoostVaultTicketId) =>
    dispatch({ type: 'useVaultTicket', ticketId, nowMs: Date.now() });
  const handleOpenBoostVault = () => {
    playSfx('nav');
    if (typeof window !== 'undefined' && window.innerWidth >= 1024) {
      setSidebarPortfolioTabReq((prev) => ({ tab: 'vault', seq: (prev?.seq ?? 0) + 1 }));
    } else {
      setPortfolioInitialTab('vault');
      setPortfolioOpen(true);
    }
  };
  const handleBuySeasonPassPro = () => {
    const sku = getDonateSku('sku_season_pass');
    if (sku) void handleBuyDonateSku(sku);
  };
  const handleClaimStreak = () => dispatch({ type: 'claimStreak', nowMs: Date.now() });
  const handleResolveStreetEvent = (choiceId: 'a' | 'b') =>
    dispatch({ type: 'resolveStreetEvent', choice: choiceId });

  // Sharing handlers
  const handleShareProfile = async () => {
    const nw = getNetWorth(state, coins);
    const career = getCareerProgress(nw);
    const title = state.lang === 'en' ? career.current.enTitle : career.current.ruTitle;
    const text =
      state.lang === 'en'
        ? `${career.current.icon} CryptoHobo · Rank: ${title}\nDay ${state.day} · Net Worth: ${formatUsd(nw, 0)} (Peak: ${formatUsd(state.peakNetWorth, 0)})`
        : `${career.current.icon} CryptoHobo · Статус: ${title}\nДень ${state.day} · Капитал: ${formatUsd(nw, 0)} (Пик: ${formatUsd(state.peakNetWorth, 0)})`;
    const res = await telegram.shareResult(text);
    if (res === 'copied') notify(I18N[state.lang].shareCopiedMsg);
  };

  const handleShareTrade = async (entry: TradeHistoryEntry) => {
    const pnl = typeof entry.pnlUsd === 'number' ? entry.pnlUsd : 0;
    const isProfit = pnl >= 0;
    const pnlText = `${isProfit ? '+' : '-'}${formatUsd(Math.abs(pnl))}`;
    const label =
      entry.kind === 'futures'
        ? `${entry.side.toUpperCase()} ${entry.coinId} x${entry.leverage ?? 1}`
        : `${entry.kind === 'limit' ? 'LIMIT ' : ''}${entry.side.toUpperCase()} ${entry.coinId}`;
    const text =
      state.lang === 'en'
        ? isProfit
          ? `🚀 CryptoHobo · Closed ${label} at ${formatUsdUnit(entry.price)} for ${pnlText}!`
          : `📉 CryptoHobo · Took a hit on ${label} at ${formatUsdUnit(entry.price)}: ${pnlText} — rebounding next trade!`
        : isProfit
          ? `🚀 CryptoHobo · Закрыл ${label} по ${formatUsdUnit(entry.price)} в плюс ${pnlText}!`
          : `📉 CryptoHobo · Закрыл ${label} по ${formatUsdUnit(entry.price)} в минус ${pnlText} — рынок не пощадил!`;
    const res = await telegram.shareResult(text);
    if (res === 'copied') notify(I18N[state.lang].shareCopiedMsg);
  };

  // Referral handlers
  const handleBindReferralCode = (code: string) => {
    const res = dispatch({ type: 'bindReferralCode', code, nowMs: Date.now() });
    if (res.ok && hasSession()) {
      void bindReferralRemote(code);
    }
  };
  const handleClaimInviteeBonus = () =>
    dispatch({ type: 'claimInviteeBonus', nowMs: Date.now() });
  const handleClaimInviterReward = (inviteeId: string) =>
    dispatch({ type: 'claimInviterReward', inviteeId, nowMs: Date.now() });
  const handleClaimReferralMilestone = (milestoneId: string) =>
    dispatch({ type: 'claimReferralMilestone', milestoneId });

  const handleCopyReferralLink = async () => {
    const link = buildReferralLink(state.referral.myCode);
    try {
      await navigator.clipboard?.writeText(link);
      playSfx('copy');
      notify(
        state.lang === 'en'
          ? `Referral link copied (${state.referral.myCode})`
          : `Реферальная ссылка скопирована (${state.referral.myCode})`
      );
    } catch {
      notify(link);
    }
  };

  const handleShareReferralLink = async () => {
    const link = buildReferralLink(state.referral.myCode);
    const text =
      state.lang === 'en'
        ? `Join me in CryptoHobo! Use code ${state.referral.myCode} to get +$${REFERRAL_CONFIG.inviteeRewardCash} & +${REFERRAL_CONFIG.inviteeRewardFocus} energy after activation:\n${link}`
        : `Залетай в CryptoHobo! Вводи мой код ${state.referral.myCode} и забирай +$${REFERRAL_CONFIG.inviteeRewardCash} и +${REFERRAL_CONFIG.inviteeRewardFocus} энергии после активации:\n${link}`;
    const res = await telegram.shareResult(text);
    if (res === 'copied') notify(I18N[state.lang].shareCopiedMsg);
  };

  // Donate cosmetic handlers
  const handleEquipCosmetic = (cosmeticId: string) =>
    dispatch({ type: 'equipCosmetic', cosmeticId });
  const handleEquipMessageFrame = (frameId: string) =>
    dispatch({ type: 'equipMessageFrame', frameId });
  const handleSelectAvatar = (avatar: string) => dispatch({ type: 'equipAvatar', avatar });

  const pollRemotePurchaseDelivery = useCallback(
    async (
      prevSpent: number,
      prevWalletBalance: number,
      successEn: string,
      successRu: string
    ): Promise<boolean> => {
      for (let attempt = 0; attempt < 8; attempt++) {
        const remote = await fetchSavedState();
        const remoteDonate = (
          remote?.state as { donate?: { totalStarsSpent?: number; starsBalance?: number } } | undefined
        )?.donate;
        const nextSpent = Number(remoteDonate?.totalStarsSpent || 0);
        const nextStarsBal = Number(remoteDonate?.starsBalance || 0);
        if (remote?.state && (nextSpent > prevSpent || nextStarsBal > prevWalletBalance)) {
          const hydrated = hydrateState({
            state: remote.state as Partial<GameState>,
            coins: remote.coins,
          });
          stateRef.current = hydrated.state;
          coinsRef.current = hydrated.coins;
          setState(hydrated.state);
          setCoins(hydrated.coins);
          if (Number.isFinite(nextStarsBal) && nextStarsBal > prevWalletBalance) {
            setStarsWalletBalance(Math.max(0, Math.floor(nextStarsBal)));
          }
          persistLocalOnly(hydrated.state, hydrated.coins);
          playSfx('reward');
          notify(stateRef.current.lang === 'en' ? successEn : successRu);
          return true;
        }
        await new Promise((r) => window.setTimeout(r, 1200));
      }
      return false;
    },
    [notify, persistLocalOnly, playSfx]
  );

  const storeChannel = getStoreChannel();
  const communityChannelUrl = getSafeTelegramCommunityUrl();

  const refreshStarsWallet = useCallback(async () => {
    if (!social.sessionReady) return;
    const wallet = await fetchStarsWallet();
    if (!wallet || !wallet.ok) return;
    setStarsWalletBalance(wallet.starsBalance);
    setDailyAdsUsed(wallet.dailyAdsUsed);
    setDailyAdsLimit(wallet.dailyAdsLimit);
    const sec = Math.max(0, Number(wallet.cooldownRemainingSec) || 0);
    adCooldownTargetMsRef.current = sec > 0 ? Date.now() + sec * 1000 : 0;
    setAdCooldownSec(sec);
    setRubPaymentsEnabled(wallet.rubPaymentsEnabled);
  }, [social.sessionReady]);

  useEffect(() => {
    if (!social.sessionReady) return;
    void refreshStarsWallet();
  }, [refreshStarsWallet, social.sessionReady, state.activeTab]);

  useEffect(() => {
    if (adCooldownSec <= 0) return;
    const syncRemaining = () => {
      const rem = Math.max(0, Math.ceil((adCooldownTargetMsRef.current - Date.now()) / 1000));
      setAdCooldownSec(rem);
    };
    syncRemaining();
    const id = window.setInterval(syncRemaining, 1000);
    const onWake = () => syncRemaining();
    document.addEventListener('visibilitychange', onWake);
    window.addEventListener('focus', onWake);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onWake);
      window.removeEventListener('focus', onWake);
    };
  }, [adCooldownSec]);

  const applyServerMutatedState = useCallback(
    (rawState: Record<string, unknown> | undefined, nextStars?: number) => {
      if (typeof nextStars === 'number' && Number.isFinite(nextStars)) {
        setStarsWalletBalance(Math.max(0, Math.floor(nextStars)));
      }
      if (!rawState) return;
      // Drop any pre-mutation queued sync so an older adminRevision cannot fire right after and roll back state.
      discardPendingSync();
      const hydrated = hydrateState({
        state: rawState as Partial<GameState>,
        coins: coinsRef.current,
      });
      const prevUi = stateRef.current;
      const serverSeq = Math.max(0, Math.floor(Number(hydrated.state.saveSeq) || 0));
      const fallbackSeq = Math.max(0, Math.floor(Number(prevUi.saveSeq) || 0));
      const mergedState: GameState = {
        ...hydrated.state,
        activeTab: prevUi.activeTab,
        marketTradeTab: prevUi.marketTradeTab,
        citySubtab: prevUi.citySubtab,
        socialSubtab: prevUi.socialSubtab,
        clanSubtab: prevUi.clanSubtab,
        saveSeq: serverSeq > 0 ? serverSeq : fallbackSeq,
      };
      stateRef.current = mergedState;
      setState(mergedState);
      persistLocalOnly(mergedState, coinsRef.current);
    },
    [persistLocalOnly]
  );

  const handleWatchRewardedAd = useCallback(async () => {
    if (!isRewardedAdsEnabled(storeChannel)) return;
    if (adBusy || adCooldownSec > 0) return;
    playSfx('click');
    if (!social.sessionReady) {
      setWebAuthMode('register');
      setWebAuthOpen(true);
      notify(
        stateRef.current.lang === 'en'
          ? 'Sign in to claim ⭐ Stars from rewarded ads.'
          : 'Войди в аккаунт, чтобы получать ⭐ звёзды за просмотр рекламы.'
      );
      return;
    }
    if (dailyAdsUsed >= dailyAdsLimit) {
      notify(
        stateRef.current.lang === 'en'
          ? `Daily ad limit reached (${dailyAdsLimit}/${dailyAdsLimit}). Come back tomorrow!`
          : `Дневной лимит рекламы (${dailyAdsLimit}/${dailyAdsLimit}) исчерпан. Возвращайся завтра!`
      );
      return;
    }

    setAdBusy(true);
    try {
      // Flush pending state so native/web rewarded ad opens cleanly inside the user tap gesture
      if (hasPendingSync()) {
        await flushPendingSync({ keepalive: false });
      }

      const adRes = await runRewardedAd({
        onCountdownTick: (sec) => setAdCountdownSec(sec),
      });
      setAdCountdownSec(0);
      if (!adRes.ok) {
        notify(
          stateRef.current.lang === 'en'
            ? adRes.error === 'cancelled'
              ? 'Watch the full ad to receive your ⭐ Stars reward.'
              : 'No ads available right now. Please try again shortly.'
            : adRes.error === 'cancelled'
              ? 'Досмотри рекламу до конца, чтобы получить ⭐ звёзды.'
              : 'Сейчас нет доступной рекламы. Попробуй чуть позже.'
        );
        return;
      }

      // Guarantee server holds our latest pending state before /ads/reward mutates saves directly
      if (hasPendingSync()) {
        await flushPendingSync({ keepalive: false });
      }
      const claim = await claimAdReward();
      if (!claim.ok) {
        if (claim.error === 'ad_daily_limit_reached') {
          setDailyAdsUsed(dailyAdsLimit);
          notify(
            stateRef.current.lang === 'en'
              ? `Daily ad limit reached (${dailyAdsLimit}/${dailyAdsLimit}).`
              : `Дневной лимит рекламы (${dailyAdsLimit}/${dailyAdsLimit}) исчерпан.`
          );
        } else if (claim.error === 'ad_cooldown') {
          const sec = Math.max(0, Number(claim.cooldownRemainingSec || AD_REWARD_CONFIG.cooldownSec) || 0);
          adCooldownTargetMsRef.current = sec > 0 ? Date.now() + sec * 1000 : 0;
          setAdCooldownSec(sec);
          notify(
            stateRef.current.lang === 'en'
              ? `Please wait ${sec}s before next ad.`
              : `Подожди ${sec} сек. до следующего просмотра.`
          );
        } else {
          notify(
            stateRef.current.lang === 'en'
              ? 'Could not claim ad reward. Try again.'
              : 'Не удалось начислить награду. Попробуй ещё раз.'
          );
        }
        return;
      }

      applyServerMutatedState(claim.state, claim.starsBalance);
      if (typeof claim.dailyAdsUsed === 'number') setDailyAdsUsed(claim.dailyAdsUsed);
      if (typeof claim.dailyAdsLimit === 'number') setDailyAdsLimit(claim.dailyAdsLimit);
      const cdSec = Math.max(0, Number(claim.cooldownRemainingSec ?? AD_REWARD_CONFIG.cooldownSec) || 0);
      adCooldownTargetMsRef.current = cdSec > 0 ? Date.now() + cdSec * 1000 : 0;
      setAdCooldownSec(cdSec);
      playSfx('reward');
      notify(
        stateRef.current.lang === 'en'
          ? `Reward claimed: +${claim.starsGranted ?? AD_REWARD_CONFIG.rewardStars} ⭐ & +${claim.focusGranted ?? AD_REWARD_CONFIG.rewardFocus} ⚡!`
          : `Награда начислена: +${claim.starsGranted ?? AD_REWARD_CONFIG.rewardStars} ⭐ и +${claim.focusGranted ?? AD_REWARD_CONFIG.rewardFocus} ⚡!`
      );
    } finally {
      setAdCountdownSec(0);
      setAdBusy(false);
    }
  }, [adBusy, adCooldownSec, applyServerMutatedState, dailyAdsLimit, dailyAdsUsed, notify, playSfx, social.sessionReady, storeChannel]);

  const handleRedeemPromoCode = useCallback(
    async (rawCode: string): Promise<boolean> => {
      if (promoBusy) return false;
      playSfx('click');
      if (!social.sessionReady) {
        setWebAuthMode('register');
        setWebAuthOpen(true);
        notify(
          stateRef.current.lang === 'en'
            ? 'Sign in to redeem promo codes.'
            : 'Войди в аккаунт, чтобы активировать промокод.'
        );
        return false;
      }
      setPromoBusy(true);
      try {
        // Flush latest pending progress before server mutates saves directly
        if (hasPendingSync()) {
          await flushPendingSync({ keepalive: false });
        }
        const res = await redeemPromoCode(rawCode);
        if (!res.ok) {
          const isEnLang = stateRef.current.lang === 'en';
          const msgMap: Record<string, string> = {
            invalid_promo_code: isEnLang ? 'Invalid promo code format.' : 'Неверный формат промокода.',
            promo_not_found: isEnLang ? 'Promo code not found or inactive.' : 'Промокод не найден или отключён.',
            promo_expired: isEnLang ? 'This promo code has expired.' : 'Срок действия промокода истёк.',
            promo_exhausted: isEnLang ? 'Promo code activation limit reached.' : 'Лимит активаций промокода исчерпан.',
            promo_already_redeemed: isEnLang ? 'You already redeemed this promo code.' : 'Ты уже активировал этот промокод.',
          };
          notify(
            msgMap[res.error || ''] ||
              (isEnLang ? 'Could not redeem promo code.' : 'Не удалось активировать промокод.')
          );
          return false;
        }

        applyServerMutatedState(res.state, res.starsBalance);
        playSfx('reward');
        const parts: string[] = [];
        if ((res.rewardStars || 0) > 0) parts.push(`+${res.rewardStars} ⭐`);
        if ((res.rewardCash || 0) > 0) parts.push(`+$${res.rewardCash}`);
        notify(
          stateRef.current.lang === 'en'
            ? `Promo ${res.code} redeemed! ${parts.join(' ')}`
            : `Промокод ${res.code} активирован! ${parts.join(' ')}`
        );
        return true;
      } finally {
        setPromoBusy(false);
      }
    },
    [applyServerMutatedState, notify, playSfx, promoBusy, social.sessionReady]
  );

  const startExternalStarsCheckout = async (sku: DonateSkuDef): Promise<boolean> => {
    if (busyDonateSkuId) return false;
    playSfx('click');

    if (!social.sessionReady) {
      setWebAuthMode('register');
      setWebAuthOpen(true);
      notify(
        state.lang === 'en'
          ? 'Sign in to complete this purchase and save it to your cloud account.'
          : 'Войди в аккаунт, чтобы завершить покупку и сохранить её в облаке.'
      );
      return false;
    }

    if (storeChannel === 'google_play') {
      return false;
    }

    if (telegram.isActive()) {
      setBusyDonateSkuId(sku.id);
      try {
        const res = await createStarsInvoice(sku.id);
        if (res.ok && res.invoiceUrl) {
          const payStatus = await telegram.openInvoice(res.invoiceUrl);
          if (payStatus === 'paid') {
            notify(
              state.lang === 'en'
                ? 'Payment received! Syncing your Telegram Stars reward...'
                : 'Оплата прошла! Синхронизируем покупку с сервером...'
            );
            const delivered = await pollRemotePurchaseDelivery(
              stateRef.current.donate.totalStarsSpent,
              starsWalletBalance,
              sku.category === 'stars'
                ? `+${sku.starsCredit ?? sku.stars} ⭐ credited to your balance!`
                : 'Telegram Stars purchase credited!',
              sku.category === 'stars'
                ? `Начислено +${sku.starsCredit ?? sku.stars} ⭐ на баланс!`
                : 'Покупка за Telegram Stars успешно начислена!'
            );
            void refreshStarsWallet();
            if (delivered) setStarsTopUpState({ open: false, forSku: null });
            return delivered;
          } else if (payStatus === 'cancelled') {
            notify(state.lang === 'en' ? 'Payment cancelled.' : 'Оплата отменена.');
          } else if (payStatus === 'failed') {
            playSfx('error');
            notify(state.lang === 'en' ? 'Telegram Stars payment failed.' : 'Ошибка оплаты Telegram Stars.');
          }
          return false;
        }
        notify(
          state.lang === 'en'
            ? `Telegram Stars payments (${getSkuTgStarsPrice(sku.stars)} ⭐ TG) will go live once the bot is connected.`
            : `Оплата за ${getSkuTgStarsPrice(sku.stars)} ⭐ TG заработает сразу после подключения Telegram-бота.`
        );
      } finally {
        setBusyDonateSkuId(null);
      }
      return false;
    }

    if (rubPaymentsEnabled) {
      setBusyDonateSkuId(sku.id);
      try {
        const res = await createYooKassaPayment(sku.id);
        if (!res.ok || !res.confirmationUrl) {
          if (res.error === 'already_owned') {
            notify(state.lang === 'en' ? 'You already own this item.' : 'Этот предмет уже куплен.');
          } else if (res.error === 'cash_pack_daily_limit') {
            notify(
              state.lang === 'en'
                ? 'Daily cash pack limit reached.'
                : 'Дневной лимит наборов кэша исчерпан.'
            );
          } else {
            notify(
              state.lang === 'en'
                ? 'Could not start payment. Try again later.'
                : 'Не удалось открыть оплату. Попробуй чуть позже.'
            );
          }
          return false;
        }
        const prevSpent = stateRef.current.donate.totalStarsSpent;
        const prevBal = starsWalletBalance;
        await openExternalUrl(res.confirmationUrl);
        notify(
          state.lang === 'en'
            ? 'Checking payment status and crediting reward...'
            : 'Проверяем оплату и начисляем покупку...'
        );
        const delivered = await pollRemotePurchaseDelivery(
          prevSpent,
          prevBal,
          sku.category === 'stars'
            ? `Payment confirmed! +${sku.starsCredit ?? sku.stars} ⭐ credited.`
            : 'Payment confirmed! Item credited.',
          sku.category === 'stars'
            ? `Оплата подтверждена! +${sku.starsCredit ?? sku.stars} ⭐ начислено на баланс.`
            : 'Оплата подтверждена! Покупка начислена на аккаунт.'
        );
        void refreshStarsWallet();
        if (delivered) setStarsTopUpState({ open: false, forSku: null });
        return delivered;
      } finally {
        setBusyDonateSkuId(null);
      }
    }

    notify(
      state.lang === 'en'
        ? 'YooKassa card/SBP checkout is awaiting final verification and will connect soon. Earn ⭐ via daily ads & promo codes!'
        : 'Оплата через ЮKassa (карта / СБП) на финальном подтверждении и скоро заработает! Пока добирай ⭐ за рекламу и промокоды.'
    );
    return false;
  };

  const handleBuyDonateSku = async (sku: DonateSkuDef) => {
    if (busyDonateSkuId) return;
    playSfx('click');

    if (!social.sessionReady) {
      setWebAuthMode('register');
      setWebAuthOpen(true);
      notify(
        state.lang === 'en'
          ? 'Sign in to unlock items and save them to your cloud account.'
          : 'Войди в аккаунт, чтобы разблокировать предмет и сохранить его в облаке.'
      );
      return;
    }

    // Top-up packs are always purchased via external checkout (never spent with Stars)
    if (sku.category === 'stars') {
      await startExternalStarsCheckout(sku);
      return;
    }

    // 1. Spend earned / promo in-game ⭐ balance directly (works identically across ALL platforms including Google Play!)
    if (starsWalletBalance >= sku.stars) {
      setBusyDonateSkuId(sku.id);
      try {
        // Flush latest pending progress before server mutates saves directly
        if (hasPendingSync()) {
          await flushPendingSync({ keepalive: false });
        }
        const res = await spendInGameStars(sku.id);
        if (res.ok) {
          applyServerMutatedState(res.state, res.starsBalance);
          playSfx('upgrade');
          notify(
            state.lang === 'en'
              ? `Unlocked for ${sku.stars} ⭐!`
              : `Куплено за ${sku.stars} ⭐!`
          );
          return;
        }
        if (res.error === 'already_owned') {
          notify(state.lang === 'en' ? 'You already own this item.' : 'Этот предмет уже куплен.');
          return;
        }
        if (res.error === 'cash_pack_daily_limit') {
          notify(
            state.lang === 'en'
              ? 'Daily cash pack limit reached.'
              : 'Дневной лимит наборов кэша исчерпан.'
          );
          return;
        }
        if (typeof res.starsBalance === 'number') {
          setStarsWalletBalance(res.starsBalance);
        }
        if (res.error === 'insufficient_stars') {
          const serverBal = typeof res.starsBalance === 'number' ? res.starsBalance : starsWalletBalance;
          const missing = Math.max(1, sku.stars - serverBal);
          if (storeChannel === 'google_play') {
            notify(
              state.lang === 'en'
                ? `Need ${missing} more ⭐! Earn free ⭐ from daily ads and promo codes.`
                : `Не хватает ${missing} ⭐! Получай ⭐ бесплатно за рекламу и промокоды.`
            );
          } else {
            setStarsTopUpState({ open: true, forSku: sku });
          }
          return;
        }
        playSfx('error');
        notify(
          state.lang === 'en'
            ? 'Could not complete purchase right now. Check connection and try again.'
            : 'Не удалось завершить покупку. Проверь соединение и попробуй ещё раз.'
        );
      } finally {
        setBusyDonateSkuId(null);
      }
      return;
    }

    // 2. Google Play build: 100% policy-clean — NEVER open external payment checkouts
    if (storeChannel === 'google_play') {
      const missing = Math.max(1, sku.stars - starsWalletBalance);
      notify(
        state.lang === 'en'
          ? `Need ${missing} more ⭐! Earn free ⭐ from daily ads and promo codes.`
          : `Не хватает ${missing} ⭐! Получай ⭐ бесплатно за рекламу и промокоды.`
      );
      return;
    }

    // 3. Not enough Stars on Web / RuStore / Telegram: open shortage & Buy Stars modal
    setStarsTopUpState({ open: true, forSku: sku });
  };

  const handleJumpToWhale = (coinId: CoinId) => {
    playSfx('nav');
    updateAndSave((s) => ({
      ...s,
      activeTab: 'market',
      selectedCoin: coinId,
      spotQty: 0,
    }));
  };

  const handleRestartGame = () => {
    const freshState: GameState = {
      ...createInitialState(),
      tutorialDone: true,
      tutorialStep: 0,
      seenFeatureTutorials: state.seenFeatureTutorials,
      lang: state.lang,
      soundEnabled: state.soundEnabled,
      musicEnabled: state.musicEnabled,
      hapticsEnabled: state.hapticsEnabled,
      avatar: state.avatar,
      unlockedAvatars: state.unlockedAvatars,
      seasonMedals: state.seasonMedals,
      unlockedCosmetics: state.unlockedCosmetics,
      equippedCosmeticId: state.equippedCosmeticId,
      unlockedMessageFrames: state.unlockedMessageFrames,
      equippedMessageFrameId: state.equippedMessageFrameId,
      syndicateId: state.syndicateId,
      customSyndicate: state.customSyndicate,
      clanCooldownUntilMs: state.clanCooldownUntilMs,
      profileHidden: state.profileHidden,
      tgNotificationsEnabled: state.tgNotificationsEnabled,
      dailyTournamentWins: state.dailyTournamentWins,
      loginStreak: state.loginStreak,
      lastStreakClaimDate: state.lastStreakClaimDate,
      referral: state.referral,
      donate: state.donate,
      adminRevision: state.adminRevision,
      saveSeq: state.saveSeq,
    };
    const freshCoins = createInitialCoins();
    const savedFresh = persist(freshState, freshCoins, true);
    stateRef.current = savedFresh;
    coinsRef.current = freshCoins;
    setState(savedFresh);
    setCoins(freshCoins);
    playSfx('reward');
  };

  const handleToggleBlockUser = useCallback(
    (player: { id: string; nick: string }) => {
      const targetId = String(player.id || '').trim();
      if (!targetId) return;
      const selfId = String(getAuthUserId() ?? telegram.getUserInfo()?.id ?? '');
      if (selfId && targetId === selfId) return;
      const cleanNick = String(player.nick || 'Player').trim().slice(0, 40) || 'Player';
      let nowBlocked = false;
      setBlockedPlayers((prev) => {
        const exists = prev.some((p) => p.id === targetId);
        const next = exists
          ? prev.filter((p) => p.id !== targetId)
          : [{ id: targetId, nick: cleanNick, blockedAtMs: Date.now() }, ...prev].slice(0, 200);
        nowBlocked = !exists;
        writeBlockedPlayers(next);
        return next;
      });
      playSfx('toggle');
      notify(
        stateRef.current.lang === 'en'
          ? nowBlocked
            ? `${cleanNick} blocked. Their messages are now hidden.`
            : `${cleanNick} unblocked.`
          : nowBlocked
            ? `${cleanNick} заблокирован — его сообщения скрыты.`
            : `${cleanNick} разблокирован.`
      );
    },
    [notify, playSfx]
  );

  const handleReportPlayer = useCallback(
    async (player: {
      id: string;
      nick: string;
      messageText?: string;
      channel?: 'global' | 'clan' | 'dm';
    }) => {
      playSfx('click');
      if (!social.sessionReady) {
        notify(
          stateRef.current.lang === 'en'
            ? 'Sign in to an online account to send a moderation report.'
            : 'Войди в онлайн-аккаунт, чтобы отправить жалобу.'
        );
        return;
      }
      const cleanNick = String(player.nick || 'Player').trim().slice(0, 40) || 'Player';
      const cleanId = String(player.id || '').trim() || 'unknown';
      const ctxPart = player.channel ? ` · Channel: ${player.channel}` : '';
      const msgPart = player.messageText
        ? ` · Msg: "${String(player.messageText).trim().slice(0, 140)}"`
        : '';
      const message = `[UGC Report] Player: ${cleanNick} (ID ${cleanId})${ctxPart}${msgPart}`;
      const res = await submitSupportTicket({
        category: 'report',
        message,
        day: stateRef.current.day,
        balance: stateRef.current.balance,
        netWorth: getNetWorth(stateRef.current, coinsRef.current),
      });
      if (res.ok) {
        notify(
          stateRef.current.lang === 'en'
            ? 'Report sent to moderation.'
            : 'Жалоба отправлена модераторам.'
        );
      } else if (res.error === 'cooldown') {
        const wait = res.retryAfterSec ?? 60;
        notify(
          stateRef.current.lang === 'en'
            ? `Please wait ${wait}s before sending another report.`
            : `Подожди ${wait} сек. перед следующей жалобой.`
        );
      } else {
        notify(
          stateRef.current.lang === 'en'
            ? 'Could not send report. Try again later.'
            : 'Не удалось отправить жалобу. Попробуй позже.'
        );
      }
    },
    [notify, playSfx, social.sessionReady]
  );

  const handleDeleteAccount = useCallback(async (): Promise<{
    ok: boolean;
    error?: string;
  }> => {
    discardPendingSync();
    if (hasSession()) {
      await Promise.allSettled([unregisterApkPushOnSignOut()]);
    }
    const res = await deleteMyAccount();
    if (!res.ok) return res;
    social.resetSessionState(true);
    try {
      localStorage.removeItem(getActiveSaveStorageKey());
      setLocalSaveOwnerUserId(null);
      sessionStorage.removeItem('cryptobomzh_skip_auth_prompt');
    } catch {
      // ignore
    }
    writeBlockedPlayers([]);
    setBlockedPlayers([]);
    const fresh = {
      ...createInitialState(),
      lang: stateRef.current.lang,
      soundEnabled: stateRef.current.soundEnabled,
      musicEnabled: stateRef.current.musicEnabled,
      hapticsEnabled: stateRef.current.hapticsEnabled,
    };
    const freshCoins = createInitialCoins();
    saveSeqRef.current = 0;
    stateRef.current = fresh;
    coinsRef.current = freshCoins;
    setState(fresh);
    setCoins(freshCoins);
    setAuthProfileTick((v) => v + 1);
    setSettingsOpen(false);
    setPrivacyOpen(false);
    if (!telegram.isActive()) {
      setAuthGatePassed(false);
    }
    playSfx('cancel');
    notify(
      stateRef.current.lang === 'en'
        ? 'Account and game data permanently deleted.'
        : 'Аккаунт и все данные игры удалены.'
    );
    return { ok: true };
  }, [notify, playSfx, social]);

  const [dmBannerDismissedCount, setDmBannerDismissedCount] = useState(0);
  useEffect(() => {
    if (social.dmUnreadCount === 0 && dmBannerDismissedCount !== 0) {
      setDmBannerDismissedCount(0);
    }
  }, [social.dmUnreadCount, dmBannerDismissedCount]);

  const topUnreadDmThread = useMemo(
    () =>
      social.dmThreads.find(
        (th) => th.unreadCount > 0 && !blockedUserIds.includes(String(th.peerId))
      ) || null,
    [blockedUserIds, social.dmThreads]
  );

  const openChatRouting = (preferDmPeer?: { id: string; nick: string; avatar: string; tag?: string } | null) => {
    playSfx('nav');
    setMoreMenuOpen(false);
    setOpenNavMenu(null);
    if (preferDmPeer) {
      social.setActiveDmPeer({
        id: preferDmPeer.id,
        nick: preferDmPeer.nick,
        avatar: preferDmPeer.avatar,
        tag: preferDmPeer.tag || '',
        isOnline: true,
      });
      social.setChatChannel('dm');
    } else if (social.dmUnreadCount > 0) {
      social.setActiveDmPeer(null);
      social.setChatChannel('dm');
    } else if (hasClan(state) && state.unreadClanChat && !state.unreadChat) {
      social.setChatChannel('clan');
    } else {
      social.setChatChannel('global');
    }
    setChatOpen(true);
  };

  const t = I18N[state.lang];
  const listingRound = getListingRoundState(nowMs);
  const claimableReferralCount = getClaimableReferralCount(state, getNetWorth(state, coins), nowMs);
  const canInviteToClan =
    social.sessionReady && hasClan(state) && getClanRoleDef(getPlayerClanRoleId(state)).canInvite;

  const navSharedProps = {
    state,
    coins,
    unlockedFeatures,
    openNavMenu,
    moreMenuOpen,
    settingsOpen,
    supportOpen,
    hideMobileNav: hideMobileNavForTour,
    claimableReferralCount,
    pendingClanInvitesCount: social.clanInvites.length,
    waitingMinigamesCount: minigamesSummary.totalWaiting,
    incomingFriendsCount: social.incomingFriendRequests.length,
    starsBalance: starsWalletBalance,
    setOpenNavMenu,
    setMoreMenuOpen,
    onOpenPortfolio: () => {
      setPortfolioInitialTab('assets');
      setPortfolioOpen(true);
    },
    onOpenDaily: () => setDailyOpen(true),
    onOpenRoadmap: () => setRoadmapOpen(true),
    onOpenSettings: () => setSettingsOpen(true),
    onOpenSupport: () => setSupportOpen(true),
    onSwitchTab: handleSwitchTab,
    onLockedFeature: handleLockedFeature,
    updateAndSave,
    playSfx,
  };

  if (tgServerGateActive) {
    if (tgServerPromptState === 'checking') {
      return (
        <LoadingScreen
          lang={state.lang}
          progressPct={bootProgressPct}
          statusText={state.lang === 'en' ? 'Connecting to Telegram...' : 'Подключаем Telegram...'}
        />
      );
    }
    return (
      <>
        {loadingSplashNode}
        {toasts.length > 0 && (
          <div className="fixed top-3 left-1/2 -translate-x-1/2 z-[150] flex flex-col items-center gap-1.5 max-w-[92vw] pointer-events-none">
            {toasts.map((item) => (
              <div
                key={item.id}
                onClick={() => dismissToast(item.id)}
                className={`pointer-events-auto toast-enter cursor-pointer px-3.5 py-2 rounded-xl text-xs font-bold text-white shadow-2xl backdrop-blur-md text-center border flex items-center gap-2 ${
                  item.tone === 'rose'
                    ? 'bg-rose-950/95 border-rose-400/55 text-rose-100'
                    : item.tone === 'amber'
                      ? 'bg-amber-950/95 border-amber-400/55 text-amber-100'
                      : item.tone === 'emerald'
                        ? 'bg-emerald-950/95 border-emerald-400/55 text-emerald-50'
                        : 'bg-slate-900/95 border-sky-400/45 text-white'
                }`}
              >
                <span>{item.text}</span>
                {item.actionLabel && item.onAction && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      item.onAction?.();
                      dismissToast(item.id);
                    }}
                    className="shrink-0 px-2.5 py-1 rounded-lg bg-white/15 hover:bg-white/25 border border-white/25 text-white text-[11px] font-extrabold whitespace-nowrap transition active:scale-95"
                  >
                    {item.actionLabel}
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
        <LazyErrorBoundary lang={state.lang}>
          <Suspense fallback={null}>
            <TelegramServerSelectScreen
              lang={state.lang}
              initData={telegram.getInitData()}
              onToggleLang={() => {
                playSfx('toggle');
                updateAndSave((s) => ({ ...s, lang: s.lang === 'ru' ? 'en' : 'ru' }));
              }}
              onSelectRegion={handleSelectTelegramInitialServer}
            />
          </Suspense>
        </LazyErrorBoundary>
      </>
    );
  }

  if (showStartupAuthGate) {
    return (
      <>
        {loadingSplashNode}
        {toasts.length > 0 && (
          <div className="fixed top-3 left-1/2 -translate-x-1/2 z-[150] flex flex-col items-center gap-1.5 max-w-[92vw] pointer-events-none">
            {toasts.map((item) => (
              <div
                key={item.id}
                onClick={() => dismissToast(item.id)}
                className={`pointer-events-auto toast-enter cursor-pointer px-3.5 py-2 rounded-xl text-xs font-bold text-white shadow-2xl backdrop-blur-md text-center border flex items-center gap-2 ${
                  item.tone === 'rose'
                    ? 'bg-rose-950/95 border-rose-400/55 text-rose-100'
                    : item.tone === 'amber'
                      ? 'bg-amber-950/95 border-amber-400/55 text-amber-100'
                      : item.tone === 'emerald'
                        ? 'bg-emerald-950/95 border-emerald-400/55 text-emerald-50'
                        : 'bg-slate-900/95 border-sky-400/45 text-white'
                }`}
              >
                <span>{item.text}</span>
                {item.actionLabel && item.onAction && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      item.onAction?.();
                      dismissToast(item.id);
                    }}
                    className="shrink-0 px-2.5 py-1 rounded-lg bg-white/15 hover:bg-white/25 border border-white/25 text-white text-[11px] font-extrabold whitespace-nowrap transition active:scale-95"
                  >
                    {item.actionLabel}
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
        <LazyErrorBoundary lang={state.lang}>
          <Suspense fallback={null}>
            <WebAuthModal
            open
            variant="screen"
            lang={state.lang}
            defaultMode={webAuthMode}
            serverRegion={serverRegion}
            onChangeServerRegion={handleSwitchServerRegion}
            externalBusyMessage={
              googleAuthBusy
                ? state.lang === 'en'
                  ? 'Completing Google sign-in...'
                  : 'Завершаем вход через Google...'
                : social.hydratingAuth
                  ? state.lang === 'en'
                    ? 'Loading your cloud profile...'
                    : 'Загружаем твой профиль из облака...'
                  : null
            }
            startParam={
              extractIncomingTrafficSource(telegram.getStartParam()) ||
              state.referral.referredByCode ||
              undefined
            }
            onToggleLang={() => {
              playSfx('toggle');
              updateAndSave((s) => ({ ...s, lang: s.lang === 'ru' ? 'en' : 'ru' }));
            }}
            onOpenPrivacy={() => {
              playSfx('nav');
              setPrivacyOpen(true);
            }}
          onSuccess={async (mode) => {
            try {
              sessionStorage.removeItem('cryptobomzh_skip_auth_prompt');
            } catch {
              // ignore
            }
            const hydrated = await social.hydrateAfterAuth(mode);
            setAuthProfileTick((v) => v + 1);
            setAuthGatePassed(true);
            playSfx('reward');
            if (hydrated.loadedRemote && hydrated.day && hydrated.day > 1) {
              notify(
                stateRef.current.lang === 'en'
                  ? `Cloud profile loaded (Day ${hydrated.day})`
                  : `Профиль загружен из облака (День ${hydrated.day})`
              );
            }
            maybeShowWelcomePlaque();
          }}
          onClose={() => {
            try {
              sessionStorage.setItem('cryptobomzh_skip_auth_prompt', '1');
            } catch {
              // ignore
            }
            setAuthGatePassed(true);
            maybeShowWelcomePlaque();
          }}
        />
          {privacyOpen && (
            <PrivacyPolicyModal
              open={privacyOpen}
              lang={state.lang}
              storeChannel={storeChannel}
              onClose={() => setPrivacyOpen(false)}
            />
          )}
          </Suspense>
        </LazyErrorBoundary>
      </>
    );
  }

  const CELEBRATION_SPARKS: Array<{ x: string; y: string; rot: string; color: string }> = [
    { x: '-78px', y: '-54px', rot: '-140deg', color: 'bg-amber-300' },
    { x: '-46px', y: '-74px', rot: '110deg', color: 'bg-emerald-400' },
    { x: '-16px', y: '-84px', rot: '-90deg', color: 'bg-yellow-200' },
    { x: '18px', y: '-82px', rot: '130deg', color: 'bg-sky-300' },
    { x: '50px', y: '-70px', rot: '-120deg', color: 'bg-emerald-300' },
    { x: '82px', y: '-50px', rot: '150deg', color: 'bg-amber-400' },
    { x: '-62px', y: '-18px', rot: '95deg', color: 'bg-fuchsia-300' },
    { x: '66px', y: '-20px', rot: '-115deg', color: 'bg-cyan-300' },
    { x: '-28px', y: '-34px', rot: '165deg', color: 'bg-amber-200' },
    { x: '30px', y: '-32px', rot: '-155deg', color: 'bg-emerald-400' },
  ];

  return (
    <div className={`min-h-screen bg-[#070910] text-slate-100 ${stressShaking ? 'screen-shake' : ''}`}>
      {loadingSplashNode}
      {toasts.length > 0 && (
        <div
          style={{ top: 'calc(env(safe-area-inset-top, 0px) + 0.75rem)' }}
          className="fixed left-1/2 -translate-x-1/2 z-[110] flex flex-col items-center gap-1.5 max-w-[92vw] pointer-events-none"
        >
          {toasts.map((item) => (
            <div
              key={item.id}
              onClick={() => dismissToast(item.id)}
              className={`pointer-events-auto toast-enter cursor-pointer px-3.5 py-2 rounded-xl text-xs font-bold shadow-2xl backdrop-blur-md text-center border transition flex items-center gap-2 ${
                item.tone === 'rose'
                  ? 'bg-rose-950/95 border-rose-400/55 text-rose-100'
                  : item.tone === 'amber'
                    ? 'bg-amber-950/95 border-amber-400/55 text-amber-100'
                    : item.tone === 'emerald'
                      ? 'bg-emerald-950/95 border-emerald-400/55 text-emerald-50'
                      : 'bg-slate-900/95 border-sky-400/45 text-white'
              }`}
            >
              <span>{item.text}</span>
              {item.actionLabel && item.onAction && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    item.onAction?.();
                    dismissToast(item.id);
                  }}
                  className="shrink-0 px-2.5 py-1 rounded-lg bg-white/15 hover:bg-white/25 border border-white/25 text-white text-[11px] font-extrabold whitespace-nowrap transition active:scale-95"
                >
                  {item.actionLabel}
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Lightweight CSS celebration spark burst for joyful milestones */}
      {celebrationBursts.length > 0 && (
        <div className="fixed top-24 left-1/2 -translate-x-1/2 z-[112] pointer-events-none">
          {celebrationBursts.map((burstId) => (
            <div key={burstId} className="relative">
              {CELEBRATION_SPARKS.map((sp, idx) => (
                <span
                  key={idx}
                  style={
                    {
                      '--spark-x': sp.x,
                      '--spark-y': sp.y,
                      '--spark-rot': sp.rot,
                    } as React.CSSProperties
                  }
                  className={`celebration-spark absolute left-0 top-0 w-2 h-2 rounded-[3px] shadow-sm ${sp.color}`}
                />
              ))}
            </div>
          ))}
        </div>
      )}

      {stressBannerVisible && (() => {
        const vault = normalizeBoostVault(state.boostVault);
        const vaultStressCapLeft = Math.max(0, BOOST_VAULT_CAPS.dailyStressLimit - vault.dailyStressUsed);
        const vaultStressStep = Math.min(
          BOOST_VAULT_CAPS.antistressUseStep,
          vault.antistressPool,
          vaultStressCapLeft
        );
        const canSleepCheap = !state.sleptToday && !state.activeSideJob && state.balance < 15;
        const btnLabel =
          vaultStressStep > 0
            ? state.lang === 'en'
              ? `🧠 +${vaultStressStep} Vault`
              : `🧠 +${vaultStressStep} Склад`
            : canSleepCheap
              ? state.lang === 'en'
                ? '😴 Sleep'
                : '😴 Поспать'
              : state.lang === 'en'
                ? '🍵 Recover'
                : '🍵 Восстановиться';
        return (
          <div className="fixed top-14 left-1/2 -translate-x-1/2 z-[115] pointer-events-auto max-w-[94vw] w-max">
            <div
              key={stressShakeSeq}
              className="stress-fade-banner px-3.5 py-2 rounded-xl bg-rose-950/95 border border-rose-400/70 text-xs sm:text-sm font-extrabold text-rose-100 shadow-2xl backdrop-blur-md flex items-center gap-2.5"
            >
              <span className="shrink-0">🫨</span>
              <span className="truncate">
                {state.lang === 'en'
                  ? 'Hands shaking · calm reserve at 0'
                  : 'Руки трясутся · спокойствие на нуле'}
              </span>
              <button
                type="button"
                onClick={() => {
                  setStressBannerVisible(false);
                  if (vaultStressStep > 0) {
                    handleUseVaultAntistress();
                  } else if (canSleepCheap) {
                    handleSleep();
                  } else {
                    setShopJumpRequest((prev) => ({
                      category: 'consumables',
                      seq: (prev?.seq ?? 0) + 1,
                    }));
                    handleSwitchTab('city', 'shop');
                  }
                }}
                className="shrink-0 px-2.5 py-1 rounded-lg bg-white/15 hover:bg-white/25 border border-white/25 text-white text-[11px] font-extrabold whitespace-nowrap transition active:scale-95"
              >
                {btnLabel}
              </button>
            </div>
          </div>
        );
      })()}

      {/* Floating numeric feedback popups */}
      <div className="fixed top-20 inset-x-0 z-[105] pointer-events-none">
        {floaters.map((f) => (
          <div
            key={f.id}
            style={{ left: `${f.xPct}%` }}
            className={`absolute top-0 float-delta font-mono-num text-sm font-extrabold drop-shadow-[0_2px_8px_rgba(0,0,0,0.85)] whitespace-nowrap ${
              f.tone === 'emerald'
                ? 'text-emerald-300'
                : f.tone === 'rose'
                  ? 'text-rose-400'
                  : f.tone === 'amber'
                    ? 'text-amber-300'
                    : 'text-sky-300'
            }`}
          >
            {f.text}
          </div>
        ))}
      </div>

      <HeaderBar
        state={state}
        coins={coins}
        playerName={playerName}
        tgActive={telegram.isActive()}
        forceExpanded={false}
        hiddenOnMobile={hideMobileHeaderForTour}
        unreadDmCount={social.dmUnreadCount}
        starsBalance={starsWalletBalance}
        focusRegenSecLeft={focusRegenSecLeft}
        stressReliefSecLeft={stressReliefSecLeft}
        futuresDrainSecLeft={futuresDrainSecLeft}
        onOpenProfile={() => {
          playSfx('nav');
          setProfileOpen(true);
        }}
        onOpenTour={() => {
          playSfx('nav');
          setMoreMenuOpen(false);
          setOpenNavMenu(null);
          launchSmartTour(resolveTourContext(stateRef.current, activeMinigame));
        }}
        onOpenChat={() => openChatRouting()}
        onOpenDonate={() => handleSwitchTab('donate')}
        onSleep={handleSleep}
        onOpenRoadmap={() => {
          playSfx('nav');
          setRoadmapOpen(true);
        }}
        onOpenHousingShop={() => {
          playSfx('nav');
          setShopJumpRequest((prev) => ({
            category: 'housing',
            seq: (prev?.seq ?? 0) + 1,
          }));
          handleSwitchTab('city', 'shop');
        }}
        onUseVaultEnergy={handleUseVaultEnergy}
        onUseVaultAntistress={handleUseVaultAntistress}
        onOpenBoostVault={handleOpenBoostVault}
      />

      <div
        className={`max-w-6xl mx-auto px-2.5 sm:px-4 pt-2 sm:pt-3 space-y-2 sm:space-y-3 ${
          hideMobileHeaderForTour ? 'safe-pt lg:pt-3 ' : ''
        }${
          hideMobileNavForTour
            ? 'pb-3 lg:pb-6'
            : state.futuresPos && !(state.activeTab === 'market' && state.marketTradeTab === 'futures')
              ? 'pb-[120px] lg:pb-6'
              : 'safe-pb'
        }`}
      >

        {/* Desktop 2-column cockpit / Mobile single column */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-2 sm:gap-3 items-start">
          <main className="lg:col-span-8 space-y-1.5 sm:space-y-3">
            <DesktopNavStrip {...navSharedProps} />

            {state.futuresPos && !(state.activeTab === 'market' && state.marketTradeTab === 'futures') && (
              <ActiveFuturesStrip
                pos={state.futuresPos}
                coins={coins}
                lang={state.lang}
                onOpenFutures={() => {
                  playSfx('nav');
                  setMoreMenuOpen(false);
                  setOpenNavMenu(null);
                  updateAndSave((s) => ({
                    ...s,
                    activeTab: 'market',
                    marketTradeTab: 'futures',
                    selectedCoin: s.futuresPos?.coinId ?? s.selectedCoin,
                  }));
                }}
                onCloseFutures={handleCloseFutures}
              />
            )}

            {social.dmUnreadCount > 0 && !chatOpen && social.dmUnreadCount > dmBannerDismissedCount && (
              <div className="rounded-2xl bg-gradient-to-r from-amber-950/75 via-rose-950/65 to-fuchsia-950/65 border border-amber-400/60 shadow-[0_0_20px_rgba(251,191,36,0.2)] px-3 py-2 flex items-center justify-between gap-2 text-xs">
                <button
                  type="button"
                  onClick={() =>
                    openChatRouting(
                      topUnreadDmThread
                        ? {
                            id: topUnreadDmThread.peerId,
                            nick: topUnreadDmThread.nick,
                            avatar: topUnreadDmThread.avatar,
                            tag: topUnreadDmThread.tag,
                          }
                        : null
                    )
                  }
                  className="flex-1 min-w-0 flex items-center gap-2 text-left"
                >
                  <span className="w-7 h-7 rounded-xl bg-rose-500/25 border border-amber-300/60 flex items-center justify-center text-sm shrink-0">
                    💌
                  </span>
                  <div className="min-w-0">
                    <div className="font-extrabold text-amber-100 truncate flex items-center gap-1.5">
                      <span>
                        {topUnreadDmThread
                          ? state.lang === 'en'
                            ? `New DM from ${topUnreadDmThread.nick}`
                            : `Новое ЛС от ${topUnreadDmThread.nick}`
                          : state.lang === 'en'
                            ? `Unread direct messages (${social.dmUnreadCount})`
                            : `Непрочитанные ЛС (${social.dmUnreadCount})`}
                      </span>
                      <span className="px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[9px] font-mono-num leading-none shrink-0">
                        {social.dmUnreadCount > 9 ? '9+' : social.dmUnreadCount}
                      </span>
                    </div>
                    {topUnreadDmThread?.lastText && (
                      <div className="text-[11px] text-amber-200/80 truncate">
                        {topUnreadDmThread.lastText}
                      </div>
                    )}
                  </div>
                </button>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      openChatRouting(
                        topUnreadDmThread
                          ? {
                              id: topUnreadDmThread.peerId,
                              nick: topUnreadDmThread.nick,
                              avatar: topUnreadDmThread.avatar,
                              tag: topUnreadDmThread.tag,
                            }
                          : null
                      )
                    }
                    className="min-h-[30px] px-2.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-[11px] whitespace-nowrap"
                  >
                    {state.lang === 'en' ? 'Open DM' : 'Открыть ЛС'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setDmBannerDismissedCount(social.dmUnreadCount)}
                    className="w-7 h-7 rounded-lg bg-slate-900/70 text-amber-200/80 hover:text-white text-xs font-bold"
                    aria-label={state.lang === 'en' ? 'Dismiss' : 'Скрыть'}
                  >
                    ✕
                  </button>
                </div>
              </div>
            )}

            {networkStatus !== 'online' && (
              <div
                role="status"
                aria-live="polite"
                className={
                  networkStatus === 'offline'
                    ? 'rounded-2xl bg-amber-950/75 border border-amber-400/45 px-3 py-2 flex items-center justify-between gap-2 text-xs'
                    : 'rounded-2xl bg-sky-950/75 border border-sky-400/45 px-3 py-2 flex items-center justify-between gap-2 text-xs'
                }
              >
                <div className="flex items-center gap-2 min-w-0">
                  {networkStatus === 'offline' ? (
                    <WifiOff className="w-4 h-4 text-amber-300 shrink-0" />
                  ) : (
                    <RefreshCw className="w-4 h-4 text-sky-300 shrink-0 animate-spin" />
                  )}
                  <div className="min-w-0">
                    <div
                      className={
                        networkStatus === 'offline'
                          ? 'font-extrabold text-amber-100 truncate'
                          : 'font-extrabold text-sky-100 truncate'
                      }
                    >
                      {networkStatus === 'offline'
                        ? state.lang === 'en'
                          ? 'No internet connection'
                          : 'Нет подключения к сети'
                        : state.lang === 'en'
                        ? 'Back online · syncing progress…'
                        : 'Сеть восстановлена · синхронизация…'}
                    </div>
                    {networkStatus === 'offline' && (
                      <div className="text-[11px] text-amber-200/80 truncate">
                        {state.lang === 'en'
                          ? 'Progress saves locally and will sync automatically.'
                          : 'Прогресс сохраняется локально и синхронизируется сам.'}
                      </div>
                    )}
                  </div>
                </div>
                {networkStatus === 'offline' && (
                  <button
                    type="button"
                    disabled={networkChecking}
                    onClick={() => void checkNetworkNow()}
                    className="min-h-[30px] px-2.5 rounded-lg bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-slate-950 font-extrabold text-[11px] whitespace-nowrap inline-flex items-center gap-1 shrink-0"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${networkChecking ? 'animate-spin' : ''}`} />
                    {state.lang === 'en' ? 'Retry' : 'Проверить'}
                  </button>
                )}
              </div>
            )}

            {apkUpdate && !apkUpdateDismissed && (
              <div className="rounded-2xl bg-emerald-950/60 border border-emerald-400/45 px-3 py-2 flex items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <div className="font-extrabold text-emerald-200 truncate">
                    {state.lang === 'en'
                      ? `Update available: v${apkUpdate.version}`
                      : `Доступно обновление: v${apkUpdate.version}`}
                  </div>
                  {(apkUpdate.notesRu || apkUpdate.notesEn) && (
                    <div className="text-[11px] text-slate-300 truncate">
                      {state.lang === 'en' ? apkUpdate.notesEn || apkUpdate.notesRu : apkUpdate.notesRu || apkUpdate.notesEn}
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => void openExternalUrl(apkUpdate.apkUrl)}
                    className="min-h-[32px] px-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-[11px]"
                  >
                    {state.lang === 'en' ? 'Download APK' : 'Скачать APK'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setApkUpdateDismissed(true)}
                    className="w-7 h-7 rounded-lg bg-slate-800/80 text-slate-300 hover:text-white text-xs font-bold"
                    aria-label="Close"
                  >
                    ✕
                  </button>
                </div>
              </div>
            )}

            <StreetEventBadge
              state={state}
              onOpen={() => {
                playSfx('nav');
                setStreetEventOpen(true);
              }}
            />

            {(state.activeTab === 'market' ||
              (state.activeTab === 'city' && state.citySubtab !== 'shop')) && (
              <SmartMilestoneBanner
                state={state}
                dismissedIds={dismissedMilestoneIds}
                onDismiss={(id) =>
                  setDismissedMilestoneIds((prev) => (prev.includes(id) ? prev : [...prev, id]))
                }
                onNavigate={(tab, citySubtab, socialSubtab, extra) => {
                  if (extra?.shopCategory) {
                    setShopJumpRequest((prev) => ({
                      category: extra.shopCategory!,
                      seq: (prev?.seq ?? 0) + 1,
                    }));
                  }
                  handleSwitchTab(tab, citySubtab, socialSubtab);
                }}
              />
            )}

            <LazyErrorBoundary
              lang={state.lang}
              resetKey={`${state.activeTab}:${state.marketTradeTab}:${state.citySubtab}`}
            >
              <Suspense fallback={<TabSkeleton />}>
              {state.activeTab === 'home' && (
                <HomePanel
                  state={state}
                  coins={coins}
                  onGoToExchange={() => handleSwitchTab('market')}
                  onOpenShopCategory={(category: ShopCategory) => {
                    playSfx('nav');
                    setShopJumpRequest((prev) => ({
                      category,
                      seq: (prev?.seq ?? 0) + 1,
                    }));
                    handleSwitchTab('city', 'shop');
                  }}
                  onOpenStoryDiary={() => {
                    playSfx('nav');
                    void import('./data/storyData').then(({ getNextUnseenStoryChapter }) => {
                      setManualStoryChapter(getNextUnseenStoryChapter(state));
                      setStoryModalOpen(true);
                    });
                  }}
                  onOpenDaily={() => {
                    playSfx('nav');
                    setDailyOpen(true);
                  }}
                  onOpenRoadmap={() => {
                    playSfx('nav');
                    setRoadmapOpen(true);
                  }}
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
                      if (sub === 'copy' && !unlockedFeatures.copy) {
                        handleLockedFeature('copy');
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
                    handleSwitchTab(tab, citySubtab, socialSubtab);
                    if (tab === 'market' && extra?.marketTab === 'spot') {
                      updateAndSave((s) => ({ ...s, marketTradeTab: 'spot' }));
                    }
                  }}
                />
              )}

              {state.activeTab === 'market' && (
                <div className="space-y-1.5 sm:space-y-2.5">
                  {/* 1-tap Market Mode Switcher */}
                  <div className="grid grid-cols-4 gap-1 rounded-xl sm:rounded-2xl bg-[#0c101b]/95 border border-slate-800/80 p-1 sm:p-1.5">
                    {([
                      {
                        key: 'trading' as const,
                        active: !['p2p', 'listing', 'copy'].includes(state.marketTradeTab),
                        unlocked: true,
                        icon: '📈',
                        label: state.lang === 'en' ? 'Trading' : 'Торги',
                        onClick: () => {
                          if (['p2p', 'listing', 'copy'].includes(state.marketTradeTab)) {
                            playSfx('nav');
                            updateAndSave((s) => ({ ...s, marketTradeTab: 'spot' }));
                          }
                        },
                      },
                      {
                        key: 'p2p' as const,
                        active: state.marketTradeTab === 'p2p',
                        unlocked: unlockedFeatures.p2p,
                        icon: '🤝',
                        label: state.lang === 'en' ? 'P2P Desk' : 'Обмен',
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
                        key: 'listing' as const,
                        active: state.marketTradeTab === 'listing',
                        unlocked: unlockedFeatures.listing,
                        icon: '🚀',
                        label: state.lang === 'en' ? 'Listing' : 'Листинг',
                        onClick: () => {
                          if (!unlockedFeatures.listing) {
                            handleLockedFeature('listing');
                            return;
                          }
                          if (state.marketTradeTab !== 'listing') playSfx('nav');
                          updateAndSave((s) => ({ ...s, marketTradeTab: 'listing' }));
                        },
                      },
                      {
                        key: 'copy' as const,
                        active: state.marketTradeTab === 'copy',
                        unlocked: unlockedFeatures.copy,
                        icon: '🤖',
                        label: state.lang === 'en' ? 'CopyTrade' : 'Копитрейд',
                        onClick: () => {
                          if (!unlockedFeatures.copy) {
                            handleLockedFeature('copy');
                            return;
                          }
                          if (state.marketTradeTab !== 'copy') playSfx('nav');
                          updateAndSave((s) => ({ ...s, marketTradeTab: 'copy' }));
                        },
                      },
                    ]).map((m) => (
                      <button
                        key={m.key}
                        type="button"
                        onClick={m.onClick}
                        className={`relative min-h-[42px] sm:min-h-[38px] flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 py-1 px-1 sm:px-2 rounded-lg sm:rounded-xl text-[10.5px] sm:text-xs font-extrabold leading-tight transition ${
                          !m.unlocked
                            ? 'text-slate-500 hover:text-slate-300'
                            : m.active
                              ? 'bg-emerald-500 text-slate-950 shadow-sm shadow-emerald-500/20'
                              : 'text-slate-300 hover:bg-slate-900/70'
                        }`}
                      >
                        <span className="text-sm sm:text-xs leading-none shrink-0">{m.icon}</span>
                        <span className="text-center whitespace-nowrap">{m.label}</span>
                        {!m.unlocked && (
                          <span className="absolute top-1 right-1 sm:static text-[9px] sm:text-[10px] leading-none">
                            🔒
                          </span>
                        )}
                      </button>
                    ))}
                  </div>

                  {state.marketTradeTab === 'p2p' && unlockedFeatures.p2p ? (
                    <P2PPanel
                      state={state}
                      coins={coins}
                      nowMs={nowMs}
                      sessionReady={social.sessionReady}
                      subtab={p2pSubtab}
                      onSetSubtab={(sub) => {
                        playSfx('nav');
                        setP2PSubtab(sub);
                      }}
                      onApplyServerDelta={handleApplyP2PServerDelta}
                      onUpdateTrust={handleUpdateP2PTrust}
                      notify={notify}
                      playSfx={playSfx}
                    />
                  ) : state.marketTradeTab === 'listing' && unlockedFeatures.listing ? (
                    <ListingPanel
                      state={state}
                      coins={coins}
                      round={listingRound}
                      onSetStake={handleSetListingStake}
                      onEnterListing={handleEnterListing}
                      onSellListing={handleSellListing}
                    />
                  ) : state.marketTradeTab === 'copy' && unlockedFeatures.copy ? (
                    <CopyTradePanel
                      state={state}
                      coins={coins}
                      nowMs={nowMs}
                      liveTop={social.liveTop}
                      liveCopyTraders={social.liveCopyTraders}
                      onSetStake={handleSetCopyStake}
                      onSetStopLoss={handleSetCopyStopLoss}
                      onStartCopy={handleStartCopyTrade}
                      onStopCopy={handleStopCopyTrade}
                      onInspectPlayer={social.handleInspectPlayer}
                      onOpenTop={() => handleSwitchTab('social', undefined, 'top')}
                    />
                  ) : (
                    <MarketPanel
                      state={state}
                      coins={coins}
                      nowMs={nowMs}
                      priceTickSeq={priceTickSeq}
                      marketStats={marketStats}
                      futuresUnlocked={unlockedFeatures.futures}
                      limitOrdersUnlocked={unlockedFeatures.limit_orders}
                      optionsUnlocked={unlockedFeatures.options}
                      onLockedFeature={handleLockedFeature}
                      onSelectCoin={(id) => {
                        playSfx('click');
                        updateAndSave((s) => ({ ...s, selectedCoin: id, spotQty: 0 }));
                      }}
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
                        if (tab === 'copy' && !unlockedFeatures.copy) {
                          handleLockedFeature('copy');
                          return;
                        }
                        if (tab === 'p2p' && !unlockedFeatures.p2p) {
                          handleLockedFeature('p2p');
                          return;
                        }
                        playSfx('nav');
                        updateAndSave((s) => ({ ...s, marketTradeTab: tab }));
                      }}
                      onSetChartStyle={(style: ChartStyle) => {
                        playSfx('click');
                        updateAndSave((s) => ({ ...s, chartStyle: style }));
                      }}
                      onAnalyzeNews={handleAnalyzeNews}
                      onOpenFutures={handleOpenFutures}
                      onCloseFutures={handleCloseFutures}
                      onSetLeverage={handleSetLeverage}
                      onSpotTrade={handleSpotTrade}
                      onCreateLimitOrder={handleCreateLimitOrder}
                      onCancelLimitOrder={handleCancelLimitOrder}
                      onOpenOption={handleOpenOption}
                      onSetOptionStake={handleSetOptionStake}
                      onSetOptionDuration={handleSetOptionDuration}
                      onShareTrade={handleShareTrade}
                      requestedSpotMode={requestedSpotMode}
                      requestedTpSl={requestedTpSl}
                      requestedMarketGuide={requestedMarketGuide}
                      tourSandboxActive={isTourSandbox}
                      priceAlerts={priceAlerts}
                      onAddPriceAlert={handleAddPriceAlert}
                      onRemovePriceAlert={handleRemovePriceAlert}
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
              )}

              {state.activeTab === 'city' && (
                <div className="space-y-2 sm:space-y-2.5">
                  {/* 1-tap City Mode Switcher */}
                  <div className="grid grid-cols-3 gap-1 rounded-xl sm:rounded-2xl bg-[#0c101b]/95 border border-slate-800/80 p-1 sm:p-1.5">
                    {([
                      {
                        key: 'shop' as const,
                        active: state.citySubtab === 'shop',
                        unlocked: true,
                        icon: '🛒',
                        label: state.lang === 'en' ? 'Shop' : 'Магазин',
                        onClick: () => handleSwitchTab('city', 'shop'),
                      },
                      {
                        key: 'money' as const,
                        active: state.citySubtab === 'money',
                        unlocked: unlockedFeatures.bank,
                        icon: '🏦',
                        label: state.lang === 'en' ? 'Bank' : 'Банк',
                        onClick: () => handleSwitchTab('city', 'money'),
                      },
                      {
                        key: 'jobs' as const,
                        active: state.citySubtab === 'jobs',
                        unlocked: true,
                        icon: '🧹',
                        label: state.lang === 'en' ? 'Side Jobs' : 'Подработки',
                        onClick: () => handleSwitchTab('city', 'jobs'),
                      },
                    ]).map((m) => (
                      <button
                        key={m.key}
                        type="button"
                        onClick={m.onClick}
                        className={`relative min-h-[42px] sm:min-h-[38px] flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 py-1 px-1.5 sm:px-2.5 rounded-lg sm:rounded-xl text-[11px] sm:text-xs font-extrabold leading-tight transition ${
                          !m.unlocked
                            ? 'text-slate-500 hover:text-slate-300'
                            : m.active
                              ? 'bg-emerald-500 text-slate-950 shadow-sm shadow-emerald-500/20'
                              : 'text-slate-300 hover:bg-slate-900/70'
                        }`}
                      >
                        <span className="text-sm sm:text-xs leading-none shrink-0">{m.icon}</span>
                        <span className="text-center whitespace-nowrap">{m.label}</span>
                        {!m.unlocked && (
                          <span className="absolute top-1 right-1.5 sm:static text-[9px] sm:text-[10px] leading-none">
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
                      onBuyConsumable={handleBuyConsumable}
                      onBuyUpgrade={handleBuyUpgrade}
                      onBuyHousing={handleBuyHousing}
                      onBuyCar={handleBuyCar}
                      onBuyClothing={handleBuyClothing}
                      onEquipClothing={handleEquipClothing}
                      playSfx={playSfx}
                    />
                  ) : state.citySubtab === 'jobs' ? (
                    <JobsPanel
                      state={state}
                      coins={coins}
                      nowMs={nowMs}
                      tourSandboxActive={isTourSandbox}
                      onSideJob={handleSideJob}
                    />
                  ) : (
                    <MoneyPanel
                      state={state}
                      tourSandboxActive={isTourSandbox}
                      onBorrow={handleBorrow}
                      onRepay={handleRepay}
                    />
                  )}
                </div>
              )}

              {state.activeTab === 'donate' && (
                <DonatePanel
                  state={state}
                  playerName={playerName}
                  nowMs={nowMs}
                  busySkuId={busyDonateSkuId}
                  storeChannel={storeChannel}
                  starsBalance={starsWalletBalance}
                  dailyAdsUsed={dailyAdsUsed}
                  dailyAdsLimit={dailyAdsLimit}
                  adCooldownSec={adCooldownSec}
                  adCountdownSec={adCountdownSec}
                  adBusy={adBusy}
                  promoBusy={promoBusy}
                  rubPaymentsEnabled={rubPaymentsEnabled}
                  sessionReady={social.sessionReady}
                  communityUrl={communityChannelUrl}
                  onRequestAuth={() => {
                    setWebAuthMode('register');
                    setWebAuthOpen(true);
                  }}
                  onOpenCommunity={
                    communityChannelUrl
                      ? () => void openExternalUrl(communityChannelUrl)
                      : undefined
                  }
                  onWatchRewardedAd={handleWatchRewardedAd}
                  onOpenTopUp={
                    storeChannel === 'google_play'
                      ? undefined
                      : (forSku) => setStarsTopUpState({ open: true, forSku: forSku ?? null })
                  }
                  onRedeemPromo={handleRedeemPromoCode}
                  onBuySku={handleBuyDonateSku}
                  onEquipCosmetic={handleEquipCosmetic}
                  onEquipMessageFrame={handleEquipMessageFrame}
                  onEquipAvatar={handleSelectAvatar}
                />
              )}

              {state.activeTab === 'referral' && (
                <ReferralPanel
                  state={state}
                  coins={coins}
                  nowMs={nowMs}
                  onBindReferralCode={handleBindReferralCode}
                  onClaimInviteeBonus={handleClaimInviteeBonus}
                  onClaimInviterReward={handleClaimInviterReward}
                  onClaimReferralMilestone={handleClaimReferralMilestone}
                  onCopyReferralLink={handleCopyReferralLink}
                  onShareReferralLink={handleShareReferralLink}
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
                  nowMs={nowMs}
                  liveTop={social.liveTop}
                  liveTopMeta={social.liveTopMeta}
                  liveAllTimeTop={social.liveAllTimeTop}
                  liveAllTimeTopMeta={social.liveAllTimeTopMeta}
                  liveClans={social.liveClans}
                  loadingLiveTop={hasSession() && social.liveTop === null}
                  onSetSubtab={(sub: SocialSubtab) => {
                    playSfx('nav');
                    updateAndSave((s) => ({ ...s, socialSubtab: sub }));
                  }}
                  onEquipCosmetic={handleEquipCosmetic}
                  onEquipMessageFrame={handleEquipMessageFrame}
                  onInspectPlayer={social.handleInspectPlayer}
                  onOpenSeasonPass={() => handleSwitchTab('pass')}
                />
              )}

              {state.activeTab === 'pass' && (
                <SeasonPassPanel
                  state={state}
                  coins={coins}
                  nowMs={nowMs}
                  onClaimTier={handleClaimSeasonPassTier}
                  onClaimAll={handleClaimAllSeasonPass}
                  onBuyPro={handleBuySeasonPassPro}
                  onOpenSeasonTab={() => handleSwitchTab('social', undefined, 'season')}
                  busy={busyDonateSkuId === 'sku_season_pass'}
                />
              )}

              {state.activeTab === 'clans' && (
                <ClanPanel
                  state={state}
                  coins={coins}
                  playerName={playerName}
                  nowMs={nowMs}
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
                  onJumpToWhale={handleJumpToWhale}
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
                  onPostChatInvite={(channel, text) => {
                    social.handleSendChat(text, channel);
                  }}
                  onShareInvite={async (text) => {
                    const res = await telegram.shareResult(text);
                    if (res === 'copied') notify(I18N[state.lang].shareCopiedMsg);
                  }}
                  notify={notify}
                  playSfx={playSfx}
                />
              )}
              </Suspense>
            </LazyErrorBoundary>
          </main>

          {isDesktopLg && (
            <div className="lg:col-span-4">
              <LazyErrorBoundary lang={state.lang} compact>
                <Suspense fallback={null}>
                  <PortfolioSidebar
                    state={state}
                    coins={coins}
                    nowMs={nowMs}
                    unreadDmCount={social.dmUnreadCount}
                    tabRequest={sidebarPortfolioTabReq}
                    onOpenChat={() => openChatRouting()}
                    onUseVaultEnergy={handleUseVaultEnergy}
                    onUseVaultAntistress={handleUseVaultAntistress}
                    onUseVaultTicket={handleUseVaultTicket}
                  />
                </Suspense>
              </LazyErrorBoundary>
            </div>
          )}
        </div>
      </div>

      <MobileNavAndPopouts {...navSharedProps} />

      <StreetEventSheet
        state={state}
        coins={coins}
        open={streetEventOpen}
        onResolve={(choiceId) => {
          handleResolveStreetEvent(choiceId);
          setStreetEventOpen(false);
        }}
        onDismiss={() => {
          updateAndSave((s) => ({ ...s, activeStreetEvent: null }));
          setStreetEventOpen(false);
        }}
      />

      {/* Lazy on-demand modals & overlays */}
      <LazyErrorBoundary lang={state.lang} compact>
        <Suspense fallback={null}>
        {isTutorialOverlayOpen && (
          <SmartTourOverlay
            mode="tutorial"
            state={state}
            sandboxMode={isTourSandbox}
            chromeHiddenKey={tourChromeKey}
            onQuickFirstBuy={handleQuickFirstBuy}
            onAdvanceTutorial={() => {
              playSfx('click');
              if (state.tutorialStep >= TUTORIAL_STEPS - 1) {
                updateAndSave(
                  (s) => ({ ...s, tutorialDone: true, tutorialStep: TUTORIAL_STEPS }),
                  coinsRef.current,
                  true
                );
              } else {
                const nextStep = state.tutorialStep + 1;
                const nextCfg = TUTORIAL_CONTENT[nextStep];
                updateAndSave((s) => ({
                  ...s,
                  tutorialStep: nextStep,
                  ...(nextCfg?.tab
                    ? {
                        activeTab: nextCfg.tab,
                        ...(nextCfg.tab === 'market' ? { marketTradeTab: 'spot' as const } : {}),
                      }
                    : {}),
                  ...(nextCfg?.citySubtab ? { citySubtab: nextCfg.citySubtab } : {}),
                }));
              }
            }}
            onBackTutorial={() => {
              playSfx('click');
              const prevStep = Math.max(0, state.tutorialStep - 1);
              const prevCfg = TUTORIAL_CONTENT[prevStep];
              updateAndSave((s) => ({
                ...s,
                tutorialStep: prevStep,
                ...(prevCfg?.tab
                  ? {
                      activeTab: prevCfg.tab,
                      ...(prevCfg.tab === 'market' ? { marketTradeTab: 'spot' as const } : {}),
                    }
                  : {}),
                ...(prevCfg?.citySubtab ? { citySubtab: prevCfg.citySubtab } : {}),
              }));
            }}
            onOpenTourHub={() => {
              playSfx('nav');
              setTourHubOpen(true);
            }}
            onSkipTutorial={() => {
              playSfx('cancel');
              updateAndSave(
                (s) => ({ ...s, tutorialDone: true, tutorialStep: TUTORIAL_STEPS }),
                coinsRef.current,
                true
              );
            }}
          />
        )}

        {storyModalOpen && (
          <StoryModal
            open={storyModalOpen}
            state={state}
            initialChapter={manualStoryChapter}
            onMarkSeen={handleMarkStorySeen}
            onSkipAllStory={() => {
              playSfx('cancel');
              const allIds = ALL_STORY_CHAPTER_IDS;
              setStoryModalOpen(false);
              setManualStoryChapter(null);
              updateAndSave(
                (s) => ({
                  ...s,
                  storySeenIds: Array.from(new Set([...(s.storySeenIds || []), ...allIds])),
                  activeTab: s.tutorialDone ? s.activeTab : 'market',
                  ...(s.tutorialDone ? {} : { marketTradeTab: 'spot' as const }),
                }),
                coinsRef.current,
                true
              );
              notify(
                state.lang === 'en'
                  ? 'Story cutscenes skipped (unlocked chapters remain in the Diary)'
                  : 'Сюжет пропущен (открытые главы всегда доступны в Дневнике)'
              );
            }}
            onFinishToMarket={(storyId) => {
              handleMarkStorySeen(storyId);
              playSfx('nav');
              setStoryModalOpen(false);
              setManualStoryChapter(null);
              updateAndSave(
                (s) => ({
                  ...s,
                  storySeenIds: s.storySeenIds.includes(storyId)
                    ? s.storySeenIds
                    : [...s.storySeenIds, storyId],
                  activeTab: 'market',
                  marketTradeTab: 'spot',
                }),
                coinsRef.current,
                true
              );
            }}
            onClose={() => {
              setStoryModalOpen(false);
              setManualStoryChapter(null);
            }}
          />
        )}

        {pendingUnlockId && (
          <FeatureUnlockModal
            featureId={pendingUnlockId}
            lang={state.lang}
            onDismiss={handleDismissFeatureUnlock}
          />
        )}

        {tourContext && (
          <SmartTourOverlay
            mode="tour"
            state={state}
            contextId={tourContext}
            sandboxMode={isTourSandbox}
            chromeHiddenKey={tourChromeKey}
            onOpenTourHub={() => {
              playSfx('nav');
              setTourContext(null);
              setTourHubOpen(true);
            }}
            onOpenFullHelp={() => {
              playSfx('nav');
              setTourContext(null);
              setHelpOpen(true);
            }}
            onCloseTour={() => {
              playSfx('cancel');
              setTourContext(null);
            }}
          />
        )}

        {profileOpen && (
          <ProfileCardModal
            open={profileOpen}
            state={state}
            coins={coins}
            playerName={playerName}
            nowMs={nowMs}
            tgActive={telegram.isActive()}
            hasOnlineSession={social.sessionReady}
            nicknameChangesLeft={nicknameChangesLeft}
            onOpenChangeNickname={() => {
              playSfx('nav');
              setNicknameModalOpen(true);
            }}
            onClose={() => setProfileOpen(false)}
            onSelectAvatar={handleSelectAvatar}
            onEquipCosmetic={handleEquipCosmetic}
            onEquipMessageFrame={handleEquipMessageFrame}
            onToggleProfileHidden={() => {
              const next = !state.profileHidden;
              playSfx('toggle');
              updateAndSave((s) => ({ ...s, profileHidden: next }), coinsRef.current, true);
              notify(
                next
                  ? state.lang === 'en'
                    ? 'Profile hidden from other players'
                    : 'Профиль скрыт от других игроков'
                  : state.lang === 'en'
                    ? 'Profile visible to other players'
                    : 'Профиль открыт для других игроков'
              );
            }}
            onShare={handleShareProfile}
            onShareCardResult={(status) => {
              if (status === 'downloaded') {
                playSfx('copy');
                notify(
                  state.lang === 'en'
                    ? 'Profile PNG card saved!'
                    : 'PNG-карточка профиля сохранена!'
                );
              } else if (status === 'shared') {
                playSfx('reward');
              } else {
                notify(
                  state.lang === 'en'
                    ? 'Could not generate PNG card'
                    : 'Не удалось создать PNG-карточку'
                );
              }
            }}
            onOpenDonate={() => {
              setProfileOpen(false);
              setChatOpen(false);
              handleSwitchTab('donate');
            }}
          />
        )}

        {settingsOpen && (
          <SettingsModal
            open={settingsOpen}
            state={state}
            tgActive={telegram.isActive()}
            authUserId={getAuthUserId() ?? telegram.getUserInfo()?.id ?? null}
            authEmail={getAuthEmail()}
            authProvider={getAuthProvider()}
            playerName={playerName}
            hasOnlineSession={social.sessionReady}
            nicknameChangesLeft={nicknameChangesLeft}
            serverRegion={serverRegion}
            isAdmin={social.sessionReady && getIsAdmin()}
            onClose={() => setSettingsOpen(false)}
            onOpenChangeNickname={() => {
              playSfx('nav');
              setSettingsOpen(false);
              setNicknameModalOpen(true);
            }}
            onToggleSound={() => {
              const next = !state.soundEnabled;
              updateAndSave((s) => ({ ...s, soundEnabled: next }));
              if (next) soundFx.play('toggle', true, {}, state.hapticsEnabled !== false);
              notify(next ? t.soundOnMsg : t.soundOffMsg);
            }}
            onToggleMusic={() => {
              const next = state.musicEnabled === false;
              if (next) playSfx('toggle');
              updateAndSave((s) => ({ ...s, musicEnabled: next }));
              soundFx.syncMusic(next);
              notify(next ? t.musicOnMsg : t.musicOffMsg);
            }}
            onToggleHaptics={() => {
              const next = state.hapticsEnabled === false;
              updateAndSave((s) => ({ ...s, hapticsEnabled: next }));
              if (next) telegram.haptic('success');
              if (state.soundEnabled) {
                soundFx.play('toggle', true, {}, false);
              }
              notify(
                next
                  ? state.lang === 'en'
                    ? 'Haptic feedback enabled'
                    : 'Виброотклик включён'
                  : state.lang === 'en'
                    ? 'Haptic feedback disabled'
                    : 'Виброотклик выключен'
              );
            }}
            onToggleLang={() => {
              playSfx('toggle');
              updateAndSave((s) => ({ ...s, lang: s.lang === 'ru' ? 'en' : 'ru' }));
            }}
            onToggleTgNotifications={() => {
              const next = state.tgNotificationsEnabled === false;
              playSfx('toggle');
              updateAndSave((s) => ({ ...s, tgNotificationsEnabled: next }));
              if (hasSession()) {
                void updateTgNotificationsRemote(next);
              }
              const native = isNativeAndroidApk();
              notify(
                next
                  ? state.lang === 'en'
                    ? native
                      ? 'Phone notifications enabled'
                      : 'Telegram bot alerts enabled'
                    : native
                      ? 'Уведомления на телефон включены'
                      : 'Уведомления в Telegram включены'
                  : state.lang === 'en'
                    ? native
                      ? 'Phone notifications muted'
                      : 'Telegram bot alerts muted'
                    : native
                      ? 'Уведомления на телефон отключены'
                      : 'Уведомления в Telegram отключены'
              );
            }}
            onOpenWebAuth={() => {
              playSfx('nav');
              setSettingsOpen(false);
              setWebAuthMode('login');
              setWebAuthOpen(true);
            }}
            onSwitchServerRegion={handleSwitchServerRegion}
            onTransferFromPeerServer={handleTransferFromPeerServer}
            onSignOutWeb={async () => {
              playSfx('cancel');
              if (hasSession()) {
                await Promise.allSettled([
                  unregisterApkPushOnSignOut(),
                  !authGateBlockedRef.current && !isSavingFrozen() && hasPendingSync()
                    ? flushPendingSync({ keepalive: false })
                    : Promise.resolve(true),
                ]);
              }
              social.resetSessionState(true);
              try {
                localStorage.removeItem(getActiveSaveStorageKey());
                setLocalSaveOwnerUserId(null);
                sessionStorage.removeItem('cryptobomzh_skip_auth_prompt');
              } catch {
                // ignore
              }
              const fresh = { ...createInitialState(), lang: stateRef.current.lang };
              const freshCoins = createInitialCoins();
              saveSeqRef.current = 0;
              stateRef.current = fresh;
              coinsRef.current = freshCoins;
              setState(fresh);
              setCoins(freshCoins);
              setAuthProfileTick((v) => v + 1);
              setSettingsOpen(false);
              if (!telegram.isActive()) {
                setAuthGatePassed(false);
              }
              notify(
                state.lang === 'en'
                  ? 'Signed out. Choose an account to continue.'
                  : 'Вы вышли из аккаунта. Выберите аккаунт для входа.'
              );
            }}
            onOpenHelp={() => {
              playSfx('nav');
              setSettingsOpen(false);
              setHelpOpen(true);
            }}
            blockedPlayers={blockedPlayers}
            onUnblockPlayer={(id) => {
              const found = blockedPlayers.find((p) => p.id === id);
              handleToggleBlockUser({ id, nick: found?.nick || 'Player' });
            }}
            onOpenPrivacy={() => {
              playSfx('nav');
              setPrivacyOpen(true);
            }}
            onDeleteAccount={handleDeleteAccount}
            onReplayTutorial={() => {
              playSfx('click');
              setSettingsOpen(false);
              updateAndSave((s) => ({
                ...s,
                tutorialDone: false,
                tutorialStep: 0,
                activeTab: 'market',
                marketTradeTab: 'spot',
              }));
            }}
            onRateApp={() => {
              const url = getStoreReviewUrl();
              if (!url) return;
              playSfx('reward');
              markStoreReviewRated();
              setSettingsOpen(false);
              void openExternalUrl(url);
            }}
            onOpenAdmin={() => {
              playSfx('nav');
              setSettingsOpen(false);
              setAdminOpen(true);
            }}
            onResetLocalTest={() => {
              const fresh = {
                ...createInitialState(),
                lang: state.lang,
                soundEnabled: state.soundEnabled,
                musicEnabled: state.musicEnabled,
                hapticsEnabled: state.hapticsEnabled,
              };
              const freshCoins = createInitialCoins();
              saveSeqRef.current = 0;
              const savedFresh = persist(fresh, freshCoins, true);
              stateRef.current = savedFresh;
              coinsRef.current = freshCoins;
              setState(savedFresh);
              setCoins(freshCoins);
              setSettingsOpen(false);
              playSfx('cancel');
              notify(
                state.lang === 'en'
                  ? 'Local save reset to Day 1'
                  : 'Локальный прогресс сброшен до Дня 1'
              );
            }}
          />
        )}

        {webAuthOpen && (
          <WebAuthModal
            open={webAuthOpen}
            lang={state.lang}
            defaultMode={webAuthMode}
            serverRegion={serverRegion}
            onChangeServerRegion={handleSwitchServerRegion}
            onOpenPrivacy={() => {
              playSfx('nav');
              setPrivacyOpen(true);
            }}
            startParam={
              extractIncomingTrafficSource(telegram.getStartParam()) ||
              state.referral.referredByCode ||
              undefined
            }
            onSuccess={async (mode) => {
              try {
                sessionStorage.removeItem('cryptobomzh_skip_auth_prompt');
              } catch {
                // ignore
              }
              const hydrated = await social.hydrateAfterAuth(mode);
              setAuthProfileTick((v) => v + 1);
              setAuthGatePassed(true);
              setWebAuthOpen(false);
              playSfx('reward');
              notify(
                mode === 'register'
                  ? stateRef.current.lang === 'en'
                    ? 'Online account created!'
                    : 'Онлайн-аккаунт создан!'
                  : hydrated.loadedRemote && hydrated.day && hydrated.day > 1
                    ? stateRef.current.lang === 'en'
                      ? `Cloud profile loaded (Day ${hydrated.day})`
                      : `Профиль загружен из облака (День ${hydrated.day})`
                    : stateRef.current.lang === 'en'
                      ? 'Signed in and cloud save synced!'
                      : 'Вход выполнен, облачный сейв синхронизирован!'
              );
              maybeShowWelcomePlaque();
            }}
            onClose={() => {
              try {
                sessionStorage.setItem('cryptobomzh_skip_auth_prompt', '1');
              } catch {
                // ignore
              }
              setWebAuthOpen(false);
            }}
          />
        )}

        {welcomePlaqueOpen && (
          <WelcomePlaqueModal
            open={welcomePlaqueOpen}
            lang={state.lang}
            nickname={playerName}
            canChangeNickname={social.sessionReady && nicknameChangesLeft > 0}
            onContinue={() => {
              playSfx('click');
              dismissWelcomePlaque();
            }}
            onOpenNicknameChange={() => {
              playSfx('nav');
              dismissWelcomePlaque();
              setNicknameModalOpen(true);
            }}
          />
        )}

        {welcomeBackReport && canShowPassiveOverlay && (
          <WelcomeBackModal
            open
            lang={state.lang}
            report={welcomeBackReport}
            currentNetWorth={getNetWorth(state, coins)}
            streakReady={canClaimStreakToday(state)}
            readyRewardsCount={
              DAILY_TASKS.filter(
                (task) =>
                  !state.claimedDailyTaskIds.includes(task.id) &&
                  (state.dailyStats[task.statKey] ?? 0) >= task.target
              ).length +
              WEEKLY_TASKS.filter(
                (task) =>
                  !(state.claimedWeeklyTaskIds ?? []).includes(task.id) &&
                  (state.weeklyStats?.[task.statKey] ?? 0) >= task.target
              ).length
            }
            onClaimRewards={() => {
              playSfx('nav');
              setWelcomeBackReport(null);
              setDailyOpen(true);
            }}
            onContinue={() => {
              playSfx('click');
              setWelcomeBackReport(null);
            }}
          />
        )}

        {storeReviewOpen && (
          <StoreReviewModal
            open={storeReviewOpen}
            lang={state.lang}
            onRate={() => {
              playSfx('reward');
              markStoreReviewRated();
              setStoreReviewOpen(false);
              const url = getStoreReviewUrl();
              if (url) void openExternalUrl(url);
            }}
            onLater={() => {
              playSfx('cancel');
              markStoreReviewLater();
              setStoreReviewOpen(false);
            }}
            onNever={() => {
              playSfx('cancel');
              markStoreReviewNever();
              setStoreReviewOpen(false);
            }}
          />
        )}

        {nicknameModalOpen && (
          <NicknameChangeModal
            open={nicknameModalOpen}
            lang={state.lang}
            currentNickname={playerName}
            hasOnlineSession={social.sessionReady}
            nicknameChangesLeft={nicknameChangesLeft}
            onClose={() => setNicknameModalOpen(false)}
            onOpenAuth={() => {
              setWebAuthMode('login');
              setWebAuthOpen(true);
            }}
            onSuccess={(nextNick) => {
              setAuthProfileTick((v) => v + 1);
              playSfx('equip');
              notify(
                state.lang === 'en'
                  ? `Nickname changed to "${nextNick}"`
                  : `Никнейм изменён на «${nextNick}»`
              );
            }}
          />
        )}

        {supportOpen && (
          <SupportModal
            open={supportOpen}
            state={state}
            coins={coins}
            sessionReady={social.sessionReady}
            onClose={() => setSupportOpen(false)}
            onSubmitted={() => playSfx('chat')}
          />
        )}

        {social.sessionReady && getIsAdmin() && adminOpen && (
          <AdminPanelModal
            open={adminOpen}
            lang={state.lang}
            selfUserId={getAuthUserId()}
            onClose={() => setAdminOpen(false)}
            onSelfGranted={(nextState, opts) => {
              const hydrated = hydrateState({
                state: nextState as Partial<GameState>,
                coins: opts?.resetAccount ? [] : coinsRef.current,
              });
              stateRef.current = hydrated.state;
              if (opts?.resetAccount) {
                coinsRef.current = hydrated.coins;
              }
              setState(hydrated.state);
              if (opts?.resetAccount) {
                setCoins(hydrated.coins);
              }
              persistLocalOnly(
                hydrated.state,
                opts?.resetAccount ? hydrated.coins : coinsRef.current
              );
              if (nextState?.donate && typeof nextState.donate === 'object') {
                const don = nextState.donate as Record<string, unknown>;
                if (don.dailyAdsCount === 0 || !don.dailyAdsDate) {
                  setDailyAdsUsed(0);
                  adCooldownTargetMsRef.current = 0;
                  setAdCooldownSec(0);
                }
              }
              void refreshStarsWallet();
              playSfx('reward');
            }}
          />
        )}

        {helpOpen && (
          <HelpModal
            open={helpOpen}
            lang={state.lang}
            onClose={() => setHelpOpen(false)}
            onOpenTourHub={() => {
              playSfx('nav');
              setHelpOpen(false);
              setTourHubOpen(true);
            }}
            onReplayTutorial={() => {
              playSfx('click');
              setHelpOpen(false);
              updateAndSave((s) => ({
                ...s,
                tutorialDone: false,
                tutorialStep: 0,
                activeTab: 'market',
                marketTradeTab: 'spot',
              }));
            }}
          />
        )}

        {tourHubOpen && (
          <TourHubModal
            open={tourHubOpen}
            lang={state.lang}
            currentContextId={resolveTourContext(state, activeMinigame)}
            unlockedFeatures={unlockedFeatures}
            onClose={() => setTourHubOpen(false)}
            onExplainCurrentPage={() => {
              playSfx('nav');
              setTourHubOpen(false);
              launchSmartTour(resolveTourContext(stateRef.current, activeMinigame));
            }}
            onSelectSection={handleSelectTourSection}
            onReplayTutorial={() => {
              playSfx('click');
              setTourHubOpen(false);
              setTourContext(null);
              updateAndSave((s) => ({
                ...s,
                tutorialDone: false,
                tutorialStep: 0,
                activeTab: 'market',
                marketTradeTab: 'spot',
              }));
            }}
            onOpenMarketGuide={handleOpenMarketGuideFromHub}
            onOpenFullHelp={() => {
              playSfx('nav');
              setTourHubOpen(false);
              setHelpOpen(true);
            }}
          />
        )}

        {starsTopUpState.open && storeChannel !== 'google_play' && (
          <StarsTopUpModal
            open={starsTopUpState.open}
            lang={state.lang}
            storeChannel={storeChannel}
            starsBalance={starsWalletBalance}
            rubPaymentsEnabled={rubPaymentsEnabled}
            shortageForSku={starsTopUpState.forSku}
            busySkuId={busyDonateSkuId}
            dailyAdsUsed={dailyAdsUsed}
            dailyAdsLimit={dailyAdsLimit}
            adCooldownSec={adCooldownSec}
            adCountdownSec={adCountdownSec}
            adBusy={adBusy}
            onClose={() => setStarsTopUpState({ open: false, forSku: null })}
            onBuyPack={(packSku) => void startExternalStarsCheckout(packSku)}
            onDirectBuySku={(sku) => void startExternalStarsCheckout(sku)}
            onWatchRewardedAd={handleWatchRewardedAd}
          />
        )}

        {dailyOpen && (
          <DailyTasksModal
            open={dailyOpen}
            state={state}
            onClose={() => setDailyOpen(false)}
            onClaimTask={handleClaimTask}
            onClaimWeeklyTask={handleClaimWeeklyTask}
            onClaimStreak={handleClaimStreak}
          />
        )}

        {roadmapOpen && (
          <RoadmapModal
            open={roadmapOpen}
            state={state}
            coins={coins}
            onClose={() => setRoadmapOpen(false)}
            onNavigate={(tab, citySubtab, socialSubtab, extra) => {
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
                if (sub === 'copy' && !unlockedFeatures.copy) {
                  handleLockedFeature('copy');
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
              handleSwitchTab(tab, citySubtab, socialSubtab);
              if (tab === 'market' && extra?.marketTab === 'spot') {
                updateAndSave((s) => ({ ...s, marketTradeTab: 'spot' }));
              }
            }}
          />
        )}

        {chatOpen && (
          <ChatModal
            open={chatOpen}
            state={state}
            nowMs={nowMs}
            initialChannel={social.chatChannel}
            dmThreads={social.dmThreads}
            dmUnreadCount={social.dmUnreadCount}
            activeDmPeer={social.activeDmPeer}
            dmMessages={social.dmMessages}
            dmLoading={social.dmLoading}
            hasOnlineSession={social.sessionReady}
            onChannelChange={(ch) => {
              social.setChatChannel(ch);
            }}
            onClearUnread={(ch) => {
              if (ch === 'dm') return;
              updateAndSave((s) =>
                ch === 'clan' ? { ...s, unreadClanChat: false } : { ...s, unreadChat: false }
              );
            }}
            onOpenClan={() => {
              if (state.activeSideJob) return;
              handleSwitchTab('clans');
            }}
            onJoinClanTagFromChat={(tag) => {
              if (state.activeSideJob) return;
              void social.handleJoinClanTagFromChat(tag);
            }}
            onJoinMafiaCodeFromChat={(code) => {
              if (state.activeSideJob) return;
              setActiveMinigame('mafia');
              setPendingMafiaCode(code);
              handleSwitchTab('minigames');
            }}
            onJoinBattleshipCodeFromChat={(code) => {
              if (state.activeSideJob) return;
              setActiveMinigame('battleship');
              setPendingBattleshipCode(code);
              handleSwitchTab('minigames');
            }}
            onJoinRaceCodeFromChat={(code) => {
              if (state.activeSideJob) return;
              setActiveMinigame('race');
              setPendingRaceCode(code);
              handleSwitchTab('minigames');
            }}
            onInspectPlayer={social.handleInspectPlayer}
            dmFriendStatus={(() => {
              const peerId = social.activeDmPeer?.id;
              if (!peerId) return 'none';
              if (social.friends.some((f) => f.id === peerId)) return 'friend';
              if (social.incomingFriendRequests.some((r) => r.id === peerId)) return 'incoming';
              if (social.outgoingFriendRequests.some((r) => r.id === peerId)) return 'outgoing';
              return 'none';
            })()}
            onAddDmFriend={(peer) => {
              void social.handleSendFriendRequest({ id: peer.id, nick: peer.nick });
            }}
            onRespondDmFriend={(peer, accept) => {
              const req = social.incomingFriendRequests.find((r) => r.id === peer.id);
              if (!req) return;
              void social.handleRespondFriendRequest(req.friendshipId, accept, peer.nick);
            }}
            blockedUserIds={blockedUserIds}
            onToggleBlockUser={handleToggleBlockUser}
            onReportUser={(player) => void handleReportPlayer(player)}
            onSelectDmPeer={(peer) => {
              social.setActiveDmPeer(peer);
              if (!peer) social.setDmMessages([]);
            }}
            onOpenDmPeerProfile={social.handleOpenDmPeerProfile}
            onSendDm={social.handleSendDm}
            onEquipMessageFrame={handleEquipMessageFrame}
            onSend={social.handleSendChat}
            onClose={() => setChatOpen(false)}
          />
        )}

        {social.actionSheetTarget && (() => {
          const actionTarget = social.actionSheetTarget;
          const resolvedTag =
            actionTarget.tag ||
            social.friends.find((f) => f.id === actionTarget.id)?.tag ||
            social.liveTop?.find((r) => r.id === actionTarget.id)?.tag ||
            social.liveAllTimeTop?.find((r) => r.id === actionTarget.id)?.tag ||
            social.dmThreads.find((d) => d.peerId === actionTarget.id)?.tag;
          const resolvedTarget =
            resolvedTag && !actionTarget.tag ? { ...actionTarget, tag: resolvedTag } : actionTarget;
          const incomingReq = social.incomingFriendRequests.find((r) => r.id === actionTarget.id);
          const actionFriendStatus: 'none' | 'friend' | 'incoming' | 'outgoing' =
            social.friends.some((f) => f.id === actionTarget.id)
              ? 'friend'
              : incomingReq
                ? 'incoming'
                : social.outgoingFriendRequests.some((r) => r.id === actionTarget.id)
                  ? 'outgoing'
                  : 'none';
          return (
            <PlayerActionModal
              open={Boolean(actionTarget)}
              lang={state.lang}
              target={resolvedTarget}
              canInviteToClan={canInviteToClan}
              isBlocked={blockedUserIds.includes(actionTarget.id)}
              friendStatus={actionFriendStatus}
              onAddFriend={() => {
                social.setActionSheetTarget(null);
                void social.handleSendFriendRequest({ id: actionTarget.id, nick: actionTarget.nick });
              }}
              onRespondFriend={(accept) => {
                if (!incomingReq) return;
                social.setActionSheetTarget(null);
                void social.handleRespondFriendRequest(incomingReq.friendshipId, accept, actionTarget.nick);
              }}
              onInviteToClan={() => {
                social.setActionSheetTarget(null);
                void social.handleInviteToClan({ id: actionTarget.id, nick: actionTarget.nick });
              }}
              onOpenProfile={social.handleActionOpenProfile}
              onOpenDm={social.handleActionOpenDm}
              onToggleBlock={() => {
                handleToggleBlockUser({ id: actionTarget.id, nick: actionTarget.nick });
              }}
              onReportPlayer={() => {
                social.setActionSheetTarget(null);
                void handleReportPlayer({ id: actionTarget.id, nick: actionTarget.nick });
              }}
              onClose={() => social.setActionSheetTarget(null)}
            />
          );
        })()}

        {social.inspectedTarget && (
          <PlayerProfileModal
            open={Boolean(social.inspectedTarget)}
            lang={state.lang}
            profile={social.inspectedProfile}
            loading={social.inspectedLoading}
            error={social.inspectedError}
            fallbackNick={social.inspectedTarget?.nick}
            fallbackAvatar={social.inspectedTarget?.avatar}
            canInviteToClan={canInviteToClan}
            isBlocked={Boolean(
              social.inspectedTarget && blockedUserIds.includes(social.inspectedTarget.id)
            )}
            onInviteToClan={(player) => {
              void social.handleInviteToClan(player);
            }}
            onAddFriend={(player) => {
              void social.handleSendFriendRequest(player);
            }}
            onRespondFriend={(friendshipId, accept, nick) => {
              void social.handleRespondFriendRequest(friendshipId, accept, nick);
            }}
            onRemoveFriend={(friendUserId, nick) => {
              void social.handleRemoveFriend(friendUserId, nick);
            }}
            onMessagePlayer={social.handleOpenDmWithPeer}
            onToggleBlock={handleToggleBlockUser}
            onReportPlayer={(player) => void handleReportPlayer(player)}
            onClose={() => social.setInspectedTarget(null)}
          />
        )}

        {privacyOpen && (
          <PrivacyPolicyModal
            open={privacyOpen}
            lang={state.lang}
            storeChannel={storeChannel}
            onClose={() => setPrivacyOpen(false)}
          />
        )}

        {portfolioOpen && (
          <MobilePortfolioModal
            open={portfolioOpen}
            initialTab={portfolioInitialTab}
            nowMs={nowMs}
            state={state}
            coins={coins}
            onClose={() => setPortfolioOpen(false)}
            onUseVaultEnergy={handleUseVaultEnergy}
            onUseVaultAntistress={handleUseVaultAntistress}
            onUseVaultTicket={handleUseVaultTicket}
          />
        )}

        {state.activeSideJob && (
          <WorkShiftOverlay
            state={state}
            nowMs={nowMs}
            unreadDmCount={social.dmUnreadCount}
            onOpenChat={openChatRouting}
          />
        )}

        {state.sleepSecLeft > 0 && <SleepOverlay state={state} />}

        {state.gameOverReason && (
          <GameOverModal
            state={state}
            coins={coins}
            onRestart={handleRestartGame}
            onShare={handleShareProfile}
          />
        )}
        {energyWarningSecLeft > 0 && state.futuresPos && state.focus <= 0 && !state.gameOverReason && (
          <EnergyDepletionModal
            state={state}
            coins={coins}
            secLeft={energyWarningSecLeft}
            onBuyConsumable={(id) => {
              const res = dispatch({ type: 'buyConsumable', id });
              if (res.ok && res.state.focus > 0) resetEnergyWarning();
            }}
            onUseVaultEnergy={() => {
              const res = handleUseVaultEnergy();
              if (res.ok && res.state.focus > 0) resetEnergyWarning();
            }}
            onDeclineClose={() => {
              resetEnergyWarning();
              const res = dispatch({ type: 'closeFutures', nowMs: Date.now() });
              if (res.ok) {
                notify(
                  state.lang === 'en'
                    ? '⚡ Energy declined — futures closed at current price'
                    : '⚡ Отказ от энергии — фьючерс закрыт по текущему курсу'
                );
              }
            }}
          />
        )}
        </Suspense>
      </LazyErrorBoundary>
    </div>
  );
}
