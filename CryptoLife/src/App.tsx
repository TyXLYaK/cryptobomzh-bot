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
  canBindReferralCode,
  extractIncomingReferralCode,
  getClaimableReferralCount,
} from './core/referral';
import { useClockMs } from './utils/clockStore';
import { extractIncomingTrafficSource } from './core/attribution';
import { buildSyncPayload, evaluateAchievements } from './core/achievements';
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
import { PRESTIGE_TIERS } from './core/prestige';
import {
  CAREER_TIERS,
  CARS,
  CLOUD_KEY,
  HOUSING,
  I18N,
  TUTORIAL_STEP_TARGETS,
  TUTORIAL_STEPS,
} from './data/gameData';
import {
  LifestyleUpgradeOverlay,
  type LifestyleUpgradeEvent,
} from './components/LifestyleUpgradeOverlay';
import type { TourContextId } from './data/tourData';
import type {
  ChartStyle,
  CitySubtab,
  Coin,
  CoinId,
  DonateTab,
  FeatureUnlockId,
  GameState,
  MinigameId,
  SpotOrderMode,
} from './types/game';
import {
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
  markStoreReviewShown,
  shouldShowStoreReviewPrompt,
} from './utils/storeReview';
import { soundFx, type SoundKind } from './utils/soundFx';
import { telegram } from './utils/telegram';
import { applyAiStudioPreviewSeed, isAiStudioPreviewHost } from './utils/previewSeed';
import {
  discardPendingSync,
  flushPendingSync,
  getActiveSaveStorageKey,
  getAuthDisplayName,
  hasPendingSync,
  getAuthIsNewAccount,
  getAuthUserId,
  getIsAdmin,
  getNicknameChangesLeft,
  getSelectedServerRegion,
  hasExplicitServerRegionChoice,
  hasSession,
  isEuServerConfigured,
  isRuServerConfigured,
  probeServerHealth,
  queueSync,
  SERVER_REGION_KEY,
  setLocalSaveOwnerUserId,
  setSelectedServerRegion,
  type ServerRegion,
} from './utils/api/transport';
import {
  auth as apiAuth,
  loginWithGoogleAccessToken,
  transferProgressFromPeerServer,
} from './utils/api/authApi';
import { notifyGameEvent } from './utils/api/socialApi';
import type { MinigamesSummaryResponse } from './utils/api/minigamesSummaryApi';
import {
  checkForApkUpdate,
  extractOAuthAccessTokenFromUrl,
  isNativeAndroidApk,
  openExternalUrl,
  subscribeNativeOAuthCallback,
  subscribeNativePaymentReturn,
  type ApkUpdateInfo,
} from './utils/appUpdate';
import { syncApkNotificationsLifecycle } from './utils/apkNotifications';
import {
  getSafeTelegramCommunityUrl,
  getStoreChannel,
} from './utils/ads';
import {
  readBlockedPlayers,
  type BlockedPlayerEntry,
} from './utils/moderation';
import { RefreshCw, WifiOff } from 'lucide-react';
import { useBillingActions } from './hooks/useBillingActions';
import { useGameActionHandlers } from './hooks/useGameActionHandlers';
import { useModerationAndAccount } from './hooks/useModerationAndAccount';
import { useNetworkStatus } from './hooks/useNetworkStatus';
import { useSimulationLoop } from './hooks/useSimulationLoop';
import { useSocialSync } from './hooks/useSocialSync';
import { HeaderBar } from './components/HeaderBar';
import { DesktopNavStrip, MobileNavAndPopouts, type NavMenuKey } from './components/NavMenus';
import { ActiveFuturesStrip } from './components/ActiveFuturesStrip';
import { LoadingScreen } from './components/LoadingScreen';
import { AppTabRouter } from './components/AppTabRouter';
import { getNextUnseenStoryChapterId } from './data/storyTriggers';
import type { StoryChapter } from './data/storyData';
import type { ShopCategory } from './components/ShopPanel';
import type { P2PSubtab } from './components/P2PPanel';

// Startup-gate & desktop-sidebar lazy panels + single lazy chunk for all 22 modals/overlays
const PortfolioSidebar = lazyRetry(() =>
  import('./components/PortfolioSidebar').then((m) => ({ default: m.PortfolioSidebar }))
);
const WebAuthModal = lazyRetry(() =>
  import('./components/WebAuthModal').then((m) => ({ default: m.WebAuthModal }))
);
const PrivacyPolicyModal = lazyRetry(() =>
  import('./components/modals/PrivacyPolicyModal').then((m) => ({ default: m.PrivacyPolicyModal }))
);
const TelegramServerSelectScreen = lazyRetry(() =>
  import('./components/TelegramServerSelectScreen').then((m) => ({ default: m.TelegramServerSelectScreen }))
);
const AppModalsLayer = lazyRetry(() =>
  import('./components/AppModalsLayer').then((m) => ({ default: m.AppModalsLayer }))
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
    const loaded = loadGame(getActiveSaveStorageKey());
    loaded.state = applyAiStudioPreviewSeed(loaded.state, loaded.coins, {
      isTelegram: telegram.isActive(),
      hasOnlineSession: hasSession(),
    });
    initialData.current = loaded;
  }

  const [state, setState] = useState<GameState>(initialData.current.state);
  const [coins, setCoins] = useState<Coin[]>(initialData.current.coins);
  const coarseNowMs = useClockMs(15_000);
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
  const [minigameMatchActive, setMinigameMatchActive] = useState(false);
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
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [openNavMenu, setOpenNavMenu] = useState<NavMenuKey | null>(null);
  const [p2pSubtab, setP2PSubtab] = useState<P2PSubtab>('deals');
  const [shopJumpRequest, setShopJumpRequest] = useState<{
    category: ShopCategory;
    seq: number;
  } | null>(null);
  const [donateSectionReq, setDonateSectionReq] = useState<{
    tab: DonateTab;
    framesSubtab?: 'profile' | 'messages' | 'names' | 'stickers';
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
  const [expandedUnlockModalId, setExpandedUnlockModalId] = useState<FeatureUnlockId | null>(null);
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
    if (telegram.isActive() || hasSession() || isAiStudioPreviewHost()) return true;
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
  const [profitCelebrationEntry, setProfitCelebrationEntry] = useState<
    import('./types/game').TradeHistoryEntry | null
  >(null);
  const [lifestyleUpgradeEvent, setLifestyleUpgradeEvent] =
    useState<LifestyleUpgradeEvent | null>(null);
  const highestSeenCareerIdxRef = useRef<number>(
    Math.max(
      0,
      CAREER_TIERS.findIndex(
        (c) => c.id === getCareerProgress(getNetWorth(state, coins)).current.id
      )
    )
  );
  const lastCelebratedTradeIdRef = useRef<string | null>(
    state.tradeHistory?.[0]?.id ?? null
  );
  const adRecoveryRef = useRef({
    sessionReady: false,
    adsRemaining: 0,
    adCooldownSec: 0,
    adBusy: false,
    onWatch: () => {},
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
    // Streamlined first 60 seconds: never block first-time players with an extra
    // Welcome modal before they make their first trade (profile/nick remain 1 tap away).
    const uid = getAuthUserId() ?? telegram.getUserInfo()?.id ?? null;
    const key = uid ? `cryptobomzh_welcomed_uid_${uid}` : 'cryptobomzh_welcomed_guest';
    try {
      localStorage.setItem(key, '1');
    } catch {
      // ignore storage issues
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
        const adSnap = adRecoveryRef.current;
        const canRecoverWithAd =
          adSnap.sessionReady && adSnap.adsRemaining > 0 && adSnap.adCooldownSec <= 0 && !adSnap.adBusy;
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
            : canRecoverWithAd
              ? {
                  label: en ? '🎬 +10⚡ +10🧠' : '🎬 +10⚡ +10🧠',
                  onAction: () => {
                    adSnap.onWatch();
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
          cmd.type === 'openFutures' ||
          cmd.type === 'closeFutures' ||
          cmd.type === 'updateFuturesTpSl' ||
          cmd.type === 'openOption' ||
          cmd.type === 'claimSeasonPassTier' ||
          cmd.type === 'claimAllSeasonPass' ||
          cmd.type === 'claimTask' ||
          cmd.type === 'claimWeeklyTask' ||
          cmd.type === 'claimStreak' ||
          cmd.type === 'claimInviteeBonus' ||
          cmd.type === 'claimInviterReward' ||
          cmd.type === 'claimReferralMilestone' ||
          cmd.type === 'buyUpgrade' ||
          cmd.type === 'buyPrestige' ||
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
          cmd.type === 'buyPrestige' ||
          ((cmd.type === 'closeFutures' || cmd.type === 'spotTrade') && balanceDelta >= 50);
        if (shouldCelebrate) {
          triggerCelebration();
        }
        if (cmd.type === 'buyHousing') {
          const h = HOUSING.find((item) => item.id === cmd.id);
          if (h) {
            setLifestyleUpgradeEvent({
              seq: Date.now(),
              kind: 'housing',
              itemId: h.id,
              icon: h.icon,
              titleRu: h.ruName,
              titleEn: h.enName,
              subtitleRu: 'Новое жильё открыто на главном экране',
              subtitleEn: 'New home unlocked on your main scene',
              perkRu: `Аренда: ${formatUsd(h.weeklyUpkeep, 0)}/нед | Лимиток: ${h.maxLimitOrders}`,
              perkEn: `Upkeep: ${formatUsd(h.weeklyUpkeep, 0)}/wk | Limit slots: ${h.maxLimitOrders}`,
            });
          }
        } else if (cmd.type === 'buyCar') {
          const car = CARS.find((item) => item.id === cmd.id);
          if (car) {
            setLifestyleUpgradeEvent({
              seq: Date.now(),
              kind: 'car',
              itemId: car.id,
              icon: car.icon,
              titleRu: car.ruName,
              titleEn: car.enName,
              subtitleRu: 'Новый транспорт припаркован у дома',
              subtitleEn: 'New ride parked at your home scene',
              perkRu: car.ruDesc || `Содержание: ${formatUsd(car.weeklyUpkeep, 0)}/нед`,
              perkEn: car.enDesc || `Upkeep: ${formatUsd(car.weeklyUpkeep, 0)}/wk`,
            });
          }
        } else if (cmd.type === 'buyPrestige') {
          const pt = PRESTIGE_TIERS.find((item) => item.id === cmd.id);
          if (pt) {
            setLifestyleUpgradeEvent({
              seq: Date.now(),
              kind: 'prestige',
              itemId: pt.id,
              icon: pt.icon,
              titleRu: pt.ruTitle,
              titleEn: pt.enTitle,
              subtitleRu: 'Трофей добавлен на витрину и ауру профиля',
              subtitleEn: 'Trophy added to your showcase & profile aura',
              perkRu: pt.ruPerk,
              perkEn: pt.enPerk,
            });
          }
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
    starsTopUpOpen: false,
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

  const storeChannel = getStoreChannel();
  const communityChannelUrl = getSafeTelegramCommunityUrl();

  const billing = useBillingActions({
    state,
    stateRef,
    coinsRef,
    setState,
    setCoins,
    persistLocalOnly,
    sessionReady: social.sessionReady,
    storeChannel,
    setWebAuthMode,
    setWebAuthOpen,
    notify,
    playSfx,
  });
  const {
    starsWalletBalance,
    dailyAdsUsed,
    dailyAdsLimit,
    adCooldownSec,
    adBusy,
    starsTopUpState,
    setStarsTopUpState,
    refreshStarsWallet,
    handleRecheckPendingPayment,
    handleWatchRewardedAd,
    handleBuyDonateSku,
  } = billing;

  adRecoveryRef.current = {
    sessionReady: social.sessionReady,
    adsRemaining: Math.max(0, dailyAdsLimit - dailyAdsUsed),
    adCooldownSec,
    adBusy,
    onWatch: () => {
      void handleWatchRewardedAd();
    },
  };

  useEffect(() => {
    const latest = state.tradeHistory?.[0];
    if (!latest) return;
    if (lastCelebratedTradeIdRef.current === latest.id) return;
    lastCelebratedTradeIdRef.current = latest.id;
    const pnl = typeof latest.pnlUsd === 'number' ? latest.pnlUsd : 0;
    const minThreshold = state.balance < 500 ? 3 : 5;
    if (pnl >= minThreshold) {
      setProfitCelebrationEntry(latest);
    }
  }, [state.tradeHistory, state.balance]);

  useEffect(() => {
    return subscribeNativePaymentReturn(() => {
      handleRecheckPendingPayment();
    });
  }, [handleRecheckPendingPayment]);

  const moderation = useModerationAndAccount({
    stateRef,
    coinsRef,
    saveSeqRef,
    sessionReady: social.sessionReady,
    resetSessionState: social.resetSessionState,
    setBlockedPlayers,
    setState,
    setCoins,
    setAuthProfileTick,
    setSettingsOpen,
    setPrivacyOpen,
    setAuthGatePassed,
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
      const targetRegion: ServerRegion = sourceRegion === 'eu' ? 'ru' : 'eu';
      const initData = telegram.isActive() ? telegram.getInitData() : '';
      // If user triggers transfer while still on the source region inside Telegram, switch to target first & auth there
      if (getSelectedServerRegion() === sourceRegion) {
        if (!initData) {
          return { ok: false, error: 'source_login_required' };
        }
        const applied = setSelectedServerRegion(targetRegion);
        setServerRegionState(applied);
        telegram.setCloudValue(SERVER_REGION_KEY, applied);
        const authedOnTarget = await apiAuth(initData, telegram.getUserInfo()?.displayName);
        if (!authedOnTarget) {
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
      void refreshStarsWallet();
      playSfx('reward');
      const targetLabelRu = targetRegion === 'ru' ? 'СНГ/Россия' : 'Европа / США';
      const targetLabelEn = targetRegion === 'ru' ? 'CIS/Russia' : 'Europe / USA';
      notify(
        stateRef.current.lang === 'en'
          ? `Progress transferred to ${targetLabelEn} server!`
          : `Прогресс перенесён на сервер ${targetLabelRu}!`
      );
      return { ok: true };
    },
    [notify, playSfx, refreshStarsWallet]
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
    if (energyWarningSecLeft > 0 && state.focus > 0) {
      resetEnergyWarning();
    }
  }, [energyWarningSecLeft, state.focus, resetEnergyWarning]);

  // Immediately flush latest throttled prices when entering price-sensitive views or Portfolio
  useEffect(() => {
    if (state.activeTab === 'home' || state.activeTab === 'market' || portfolioOpen) {
      setCoins(coinsRef.current);
    }
  }, [state.activeTab, portfolioOpen]);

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

  // Celebrate genuine Career Rank-Up milestones
  const currentCareerIdx = useMemo(() => {
    const cur = getCareerProgress(getNetWorth(state, coins)).current;
    return Math.max(0, CAREER_TIERS.findIndex((c) => c.id === cur.id));
  }, [state, coins]);

  useEffect(() => {
    if (currentCareerIdx < highestSeenCareerIdxRef.current) {
      // Account switch or game restart — resync baseline silently
      highestSeenCareerIdxRef.current = currentCareerIdx;
      return;
    }
    if (currentCareerIdx <= highestSeenCareerIdxRef.current) return;
    highestSeenCareerIdxRef.current = currentCareerIdx;
    if (
      state.gameOverReason ||
      state.sleepSecLeft > 0 ||
      Boolean(state.activeSideJob) ||
      !state.tutorialDone
    ) {
      return;
    }
    const tier = CAREER_TIERS[currentCareerIdx];
    if (!tier) return;
    triggerCelebration();
    playSfx('reward');
    setLifestyleUpgradeEvent({
      seq: Date.now(),
      kind: 'career',
      itemId: tier.id,
      icon: tier.icon,
      titleRu: tier.ruTitle,
      titleEn: tier.enTitle,
      subtitleRu: 'Твой капитал вывел тебя в новую лигу трейдеров',
      subtitleEn: 'Your net worth unlocked a new trader tier',
      perkRu:
        tier.bonusCash > 0
          ? `Порог: ${formatUsd(tier.minNetWorth, 0)} | Премия +${formatUsd(tier.bonusCash, 0)}`
          : `Порог капитала: ${formatUsd(tier.minNetWorth, 0)}`,
      perkEn:
        tier.bonusCash > 0
          ? `Milestone: ${formatUsd(tier.minNetWorth, 0)} | Bonus +${formatUsd(tier.bonusCash, 0)}`
          : `Net worth milestone: ${formatUsd(tier.minNetWorth, 0)}`,
    });
  }, [
    currentCareerIdx,
    state.gameOverReason,
    state.sleepSecLeft,
    state.activeSideJob,
    state.tutorialDone,
    triggerCelebration,
    playSfx,
  ]);

  // Poll live waiting Mafia & Battleship rooms for More menu & Hub badges (paused when hidden)
  useEffect(() => {
    if (!social.sessionReady) return;
    let alive = true;
    const load = async (force = false) => {
      if (!force && typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      const { fetchMinigamesSummary } = await import('./utils/api/minigamesSummaryApi');
      const res = await fetchMinigamesSummary();
      if (alive && res) setMinigamesSummary(res);
    };
    void load(true);
    const intervalMs = moreMenuOpen || state.activeTab === 'minigames' ? 25_000 : 50_000;
    const id = window.setInterval(() => {
      void load(false);
    }, intervalMs);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, [social.sessionReady, moreMenuOpen, state.activeTab]);

  useEffect(() => {
    if (!state.activeSideJob) return;
    setMoreMenuOpen(false);
    setProfileOpen(false);
    setSettingsOpen(false);
    setSupportOpen(false);
    setDailyOpen(false);
    setRoadmapOpen(false);
    setPortfolioOpen(false);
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

  const rawPendingStoryId: string | null =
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

  // Streamlined first 60 seconds: let brand-new players make their very first trade
  // before popping the opening Story Intro modal (it stays accessible anytime in Diary).
  const pendingStoryId: string | null =
    rawPendingStoryId === 'story_intro' &&
    state.stats.tradesCount === 0 &&
    state.day <= 1
      ? null
      : rawPendingStoryId;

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
    ? TUTORIAL_STEP_TARGETS[Math.max(0, Math.min(TUTORIAL_STEPS - 1, state.tutorialStep))]?.tour || ''
    : '';
  const isMinigameMatchMobile = state.activeTab === 'minigames' && minigameMatchActive;
  const hideMobileHeaderForTour =
    (isTourSandbox && activeTutorialTourAttr !== 'header-stats') || isMinigameMatchMobile;
  const hideMobileNavForTour = isTourSandbox || isMinigameMatchMobile;
  const tourChromeKey = `${hideMobileHeaderForTour ? '1' : '0'}:${hideMobileNavForTour ? '1' : '0'}`;

  useEffect(() => {
    if (state.activeTab !== 'minigames' && minigameMatchActive) {
      setMinigameMatchActive(false);
    }
  }, [state.activeTab, minigameMatchActive]);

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
    setExpandedUnlockModalId(null);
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

  const actions = useGameActionHandlers({
    state,
    coins,
    playerName,
    stateRef,
    coinsRef,
    unlockedFeatures,
    isTourSandbox,
    sessionReady: social.sessionReady,
    dispatch,
    updateAndSave,
    notify,
    playSfx,
    handleLockedFeature,
    handleBuyDonateSku,
    handleSendChat: social.handleSendChat,
    setMoreMenuOpen,
    setOpenNavMenu,
    setSidebarPortfolioTabReq,
    setPortfolioInitialTab,
    setPortfolioOpen,
    setWebAuthMode,
    setWebAuthOpen,
  });
  const {
    handleSwitchTab,
    handleCloseFutures,
    handleUpdateFuturesTpSl,
    handleSleep,
    handleUseVaultEnergy,
    handleUseVaultAntistress,
    handleUseVaultTicket,
    handleOpenBoostVault,
  } = actions;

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
      unlockedNameStyles: state.unlockedNameStyles,
      equippedNameStyleId: state.equippedNameStyleId,
      unlockedStickerPacks: state.unlockedStickerPacks,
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
  const claimableReferralCount = getClaimableReferralCount(state, getNetWorth(state, coins), coarseNowMs);
  const canInviteToClan =
    social.sessionReady && hasClan(state) && getClanRoleDef(getPlayerClanRoleId(state)).canInvite;

  const handleOpenPortfolioModal = useCallback(() => {
    setPortfolioInitialTab('assets');
    setPortfolioOpen(true);
  }, []);
  const handleOpenDailyModal = useCallback(() => setDailyOpen(true), []);
  const handleOpenRoadmapModal = useCallback(() => setRoadmapOpen(true), []);
  const handleOpenSettingsModal = useCallback(() => setSettingsOpen(true), []);
  const handleOpenSupportModal = useCallback(() => setSupportOpen(true), []);
  const handleOpenMarketFromHome = useCallback(() => handleSwitchTab('market'), [handleSwitchTab]);
  const handleOpenShopCategory = useCallback(
    (category: ShopCategory) => {
      playSfx('nav');
      setShopJumpRequest((prev) => ({
        category,
        seq: (prev?.seq ?? 0) + 1,
      }));
      handleSwitchTab('city', 'shop');
    },
    [handleSwitchTab, playSfx]
  );
  const handleOpenShopUpgrades = useCallback(() => {
    playSfx('nav');
    setShopJumpRequest((prev) => ({
      category: 'upgrades',
      seq: (prev?.seq ?? 0) + 1,
    }));
    handleSwitchTab('city', 'shop');
  }, [handleSwitchTab, playSfx]);
  const handleOpenConsumablesShop = useCallback(() => {
    playSfx('nav');
    setShopJumpRequest((prev) => ({
      category: 'consumables',
      seq: (prev?.seq ?? 0) + 1,
    }));
    handleSwitchTab('city', 'shop');
  }, [handleSwitchTab, playSfx]);
  const handleOpenHousingShop = useCallback(() => {
    playSfx('nav');
    setShopJumpRequest((prev) => ({
      category: 'housing',
      seq: (prev?.seq ?? 0) + 1,
    }));
    handleSwitchTab('city', 'shop');
  }, [handleSwitchTab, playSfx]);
  const handleOpenProfile = useCallback(() => {
    playSfx('nav');
    setProfileOpen(true);
  }, [playSfx]);
  const handleOpenHelp = useCallback(() => {
    playSfx('nav');
    setMoreMenuOpen(false);
    setOpenNavMenu(null);
    setHelpOpen(true);
  }, [playSfx]);
  const handleOpenTour = useCallback(() => {
    playSfx('nav');
    setMoreMenuOpen(false);
    setOpenNavMenu(null);
    launchSmartTour(resolveTourContext(stateRef.current, activeMinigame));
  }, [activeMinigame, launchSmartTour, playSfx]);
  const handleOpenDonate = useCallback(() => handleSwitchTab('donate'), [handleSwitchTab]);
  const handleOpenDailyWithSfx = useCallback(() => {
    playSfx('nav');
    setDailyOpen(true);
  }, [playSfx]);
  const handleOpenRoadmapWithSfx = useCallback(() => {
    playSfx('nav');
    setRoadmapOpen(true);
  }, [playSfx]);
  const handleRequestRegisterAuth = useCallback(() => {
    setWebAuthMode('register');
    setWebAuthOpen(true);
  }, []);
  const handleSelectMarketCoin = useCallback(
    (id: CoinId) => {
      playSfx('click');
      updateAndSave((s) => ({ ...s, selectedCoin: id, spotQty: 0 }));
    },
    [playSfx, updateAndSave]
  );
  const handleSetChartStyle = useCallback(
    (style: ChartStyle) => {
      playSfx('click');
      updateAndSave((s) => ({ ...s, chartStyle: style }));
    },
    [playSfx, updateAndSave]
  );

  const navSharedProps = useMemo(
    () => ({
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
      onOpenPortfolio: handleOpenPortfolioModal,
      onOpenDaily: handleOpenDailyModal,
      onOpenRoadmap: handleOpenRoadmapModal,
      onOpenSettings: handleOpenSettingsModal,
      onOpenSupport: handleOpenSupportModal,
      onSwitchTab: handleSwitchTab,
      onLockedFeature: handleLockedFeature,
      updateAndSave,
      playSfx,
    }),
    [
      claimableReferralCount,
      coins,
      handleLockedFeature,
      handleOpenDailyModal,
      handleOpenPortfolioModal,
      handleOpenRoadmapModal,
      handleOpenSettingsModal,
      handleOpenSupportModal,
      handleSwitchTab,
      hideMobileNavForTour,
      minigamesSummary.totalWaiting,
      moreMenuOpen,
      openNavMenu,
      playSfx,
      settingsOpen,
      social.clanInvites.length,
      social.incomingFriendRequests.length,
      starsWalletBalance,
      state,
      supportOpen,
      unlockedFeatures,
      updateAndSave,
    ]
  );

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
                  ? 'Hands shaking | calm reserve at 0'
                  : 'Руки трясутся | спокойствие на нуле'}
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
        onOpenProfile={handleOpenProfile}
        onOpenHelp={handleOpenHelp}
        onOpenTour={handleOpenTour}
        onOpenChat={() => openChatRouting()}
        onOpenDonate={handleOpenDonate}
        onSleep={handleSleep}
        onOpenRoadmap={handleOpenRoadmapWithSfx}
        onOpenHousingShop={handleOpenHousingShop}
        onOpenConsumablesShop={handleOpenConsumablesShop}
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
                liquidationShields={state.boostVault?.liquidationShields ?? 0}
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
                onBreakevenFutures={() =>
                  handleUpdateFuturesTpSl(state.futuresPos?.tpPct ?? null, -0.5, true)
                }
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
                        ? 'Back online | syncing progress…'
                        : 'Сеть восстановлена | синхронизация…'}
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

            <AppTabRouter
              state={state}
              coins={coins}
              playerName={playerName}
              stateRef={stateRef}
              priceTickSeq={priceTickSeq}
              marketStats={marketStats}
              unlockedFeatures={unlockedFeatures}
              isTourSandbox={isTourSandbox}
              storeChannel={storeChannel}
              communityChannelUrl={communityChannelUrl}
              p2pSubtab={p2pSubtab}
              setP2PSubtab={setP2PSubtab}
              shopJumpRequest={shopJumpRequest}
              setShopJumpRequest={setShopJumpRequest}
              donateSectionReq={donateSectionReq}
              requestedSpotMode={requestedSpotMode}
              requestedTpSl={requestedTpSl}
              requestedMarketGuide={requestedMarketGuide}
              priceAlerts={priceAlerts}
              onAddPriceAlert={handleAddPriceAlert}
              onRemovePriceAlert={handleRemovePriceAlert}
              activeMinigame={activeMinigame}
              setActiveMinigame={setActiveMinigame}
              onMinigameMatchActiveChange={setMinigameMatchActive}
              minigamesSummary={minigamesSummary}
              pendingMafiaCode={pendingMafiaCode}
              setPendingMafiaCode={setPendingMafiaCode}
              pendingBattleshipCode={pendingBattleshipCode}
              setPendingBattleshipCode={setPendingBattleshipCode}
              pendingRaceCode={pendingRaceCode}
              setPendingRaceCode={setPendingRaceCode}
              social={social}
              billing={billing}
              actions={actions}
              tourContext={tourContext}
              seenAutoToursRef={seenAutoToursRef}
              launchSmartTour={launchSmartTour}
              setMoreMenuOpen={setMoreMenuOpen}
              setOpenNavMenu={setOpenNavMenu}
              setManualStoryChapter={setManualStoryChapter}
              setStoryModalOpen={setStoryModalOpen}
              handleLockedFeature={handleLockedFeature}
              handleOpenMarketFromHome={handleOpenMarketFromHome}
              handleOpenShopCategory={handleOpenShopCategory}
              handleOpenShopUpgrades={handleOpenShopUpgrades}
              handleOpenDailyWithSfx={handleOpenDailyWithSfx}
              handleOpenRoadmapWithSfx={handleOpenRoadmapWithSfx}
              handleRequestRegisterAuth={handleRequestRegisterAuth}
              handleSelectMarketCoin={handleSelectMarketCoin}
              handleSetChartStyle={handleSetChartStyle}
              updateAndSave={updateAndSave}
              dispatch={dispatch}
              triggerCelebration={triggerCelebration}
              notify={notify}
              playSfx={playSfx}
            />
          </main>

          {isDesktopLg && (
            <div className="lg:col-span-4">
              <LazyErrorBoundary lang={state.lang} compact>
                <Suspense fallback={null}>
                  <PortfolioSidebar
                    state={state}
                    coins={coins}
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

      {/* Lazy on-demand modals & overlays — chunk is only fetched & mounted when a modal/overlay opens */}
      {(isTutorialOverlayOpen ||
        storyModalOpen ||
        Boolean(pendingUnlockId) ||
        Boolean(tourContext) ||
        profileOpen ||
        settingsOpen ||
        webAuthOpen ||
        welcomePlaqueOpen ||
        Boolean(welcomeBackReport && canShowPassiveOverlay) ||
        storeReviewOpen ||
        nicknameModalOpen ||
        supportOpen ||
        (social.sessionReady && getIsAdmin() && adminOpen) ||
        helpOpen ||
        tourHubOpen ||
        (starsTopUpState.open && storeChannel !== 'google_play') ||
        dailyOpen ||
        roadmapOpen ||
        chatOpen ||
        Boolean(social.actionSheetTarget) ||
        Boolean(social.inspectedTarget) ||
        privacyOpen ||
        portfolioOpen ||
        Boolean(state.activeSideJob) ||
        state.sleepSecLeft > 0 ||
        Boolean(state.gameOverReason) ||
        Boolean(profitCelebrationEntry && !state.gameOverReason) ||
        Boolean(energyWarningSecLeft > 0 && state.futuresPos && state.focus <= 0 && !state.gameOverReason)) && (
        <LazyErrorBoundary lang={state.lang} compact>
          <Suspense fallback={null}>
            <AppModalsLayer
              state={state}
              coins={coins}
              playerName={playerName}
              stateRef={stateRef}
              coinsRef={coinsRef}
              saveSeqRef={saveSeqRef}
              authGateBlockedRef={authGateBlockedRef}
              setState={setState}
              setCoins={setCoins}
              social={social}
              billing={billing}
              actions={actions}
              moderation={moderation}
              storeChannel={storeChannel}
              serverRegion={serverRegion}
              nicknameChangesLeft={nicknameChangesLeft}
              canInviteToClan={canInviteToClan}
              unlockedFeatures={unlockedFeatures}
              isTutorialOverlayOpen={isTutorialOverlayOpen}
              isTourSandbox={isTourSandbox}
              tourChromeKey={tourChromeKey}
              tourContext={tourContext}
              setTourContext={setTourContext}
              tourHubOpen={tourHubOpen}
              setTourHubOpen={setTourHubOpen}
              activeMinigame={activeMinigame}
              setActiveMinigame={setActiveMinigame}
              setPendingMafiaCode={setPendingMafiaCode}
              setPendingBattleshipCode={setPendingBattleshipCode}
              setPendingRaceCode={setPendingRaceCode}
              storyModalOpen={storyModalOpen}
              setStoryModalOpen={setStoryModalOpen}
              manualStoryChapter={manualStoryChapter}
              setManualStoryChapter={setManualStoryChapter}
              pendingUnlockId={pendingUnlockId}
              expandedUnlockModalId={expandedUnlockModalId}
              setExpandedUnlockModalId={setExpandedUnlockModalId}
              profileOpen={profileOpen}
              setProfileOpen={setProfileOpen}
              settingsOpen={settingsOpen}
              setSettingsOpen={setSettingsOpen}
              webAuthOpen={webAuthOpen}
              setWebAuthOpen={setWebAuthOpen}
              webAuthMode={webAuthMode}
              setWebAuthMode={setWebAuthMode}
              setAuthProfileTick={setAuthProfileTick}
              setAuthGatePassed={setAuthGatePassed}
              welcomePlaqueOpen={welcomePlaqueOpen}
              welcomeBackReport={welcomeBackReport}
              setWelcomeBackReport={setWelcomeBackReport}
              canShowPassiveOverlay={canShowPassiveOverlay}
              storeReviewOpen={storeReviewOpen}
              setStoreReviewOpen={setStoreReviewOpen}
              nicknameModalOpen={nicknameModalOpen}
              setNicknameModalOpen={setNicknameModalOpen}
              supportOpen={supportOpen}
              setSupportOpen={setSupportOpen}
              adminOpen={adminOpen}
              setAdminOpen={setAdminOpen}
              helpOpen={helpOpen}
              setHelpOpen={setHelpOpen}
              dailyOpen={dailyOpen}
              setDailyOpen={setDailyOpen}
              roadmapOpen={roadmapOpen}
              setRoadmapOpen={setRoadmapOpen}
              chatOpen={chatOpen}
              setChatOpen={setChatOpen}
              privacyOpen={privacyOpen}
              setPrivacyOpen={setPrivacyOpen}
              portfolioOpen={portfolioOpen}
              setPortfolioOpen={setPortfolioOpen}
              portfolioInitialTab={portfolioInitialTab}
              profitCelebrationEntry={profitCelebrationEntry}
              setProfitCelebrationEntry={setProfitCelebrationEntry}
              energyWarningSecLeft={energyWarningSecLeft}
              resetEnergyWarning={resetEnergyWarning}
              blockedPlayers={blockedPlayers}
              blockedUserIds={blockedUserIds}
              setShopJumpRequest={setShopJumpRequest}
              setMoreMenuOpen={setMoreMenuOpen}
              setOpenNavMenu={setOpenNavMenu}
              resolveTourContext={resolveTourContext}
              launchSmartTour={launchSmartTour}
              handleSelectTourSection={handleSelectTourSection}
              handleOpenMarketGuideFromHub={handleOpenMarketGuideFromHub}
              handleDismissFeatureUnlock={handleDismissFeatureUnlock}
              handleLockedFeature={handleLockedFeature}
              handleSwitchServerRegion={handleSwitchServerRegion}
              handleTransferFromPeerServer={handleTransferFromPeerServer}
              maybeShowWelcomePlaque={maybeShowWelcomePlaque}
              dismissWelcomePlaque={dismissWelcomePlaque}
              openChatRouting={openChatRouting}
              onOpenDonateStickers={() => {
                setDonateSectionReq((prev) => ({
                  tab: 'cosmetics',
                  framesSubtab: 'stickers',
                  seq: (prev?.seq ?? 0) + 1,
                }));
                actions.handleSwitchTab('donate');
              }}
              handleRestartGame={handleRestartGame}
              persist={persist}
              persistLocalOnly={persistLocalOnly}
              updateAndSave={updateAndSave}
              dispatch={dispatch}
              notify={notify}
              playSfx={playSfx}
            />
          </Suspense>
        </LazyErrorBoundary>
      )}
      <LifestyleUpgradeOverlay
        event={lifestyleUpgradeEvent}
        lang={state.lang}
        onDismiss={() => setLifestyleUpgradeEvent(null)}
      />
    </div>
  );
}
