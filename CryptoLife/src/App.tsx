import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LazyErrorBoundary, lazyRetry } from './utils/lazyRetry';
import { getClaimableReferralCount } from './core/referral';
import { useClockMs } from './utils/clockStore';
import { buildSyncPayload, evaluateAchievements } from './core/achievements';
import {
  buildBundle,
  isSavingFrozen,
  loadGame,
  type LoadedGame,
  type OfflineRecoveryReport,
} from './core/save';
import {
  CAREER_TIERS,
  CLOUD_KEY,
  I18N,
} from './data/gameData';
import type { LifestyleUpgradeEvent } from './components/LifestyleUpgradeOverlay';
import type { TourContextId } from './data/tourData';
import type {
  ChartStyle,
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
  getCareerProgress,
  getClanRoleDef,
  getNetWorth,
  getPlayerClanRoleId,
  hasClan,
} from './utils/gameEngine';
import type { TradeReceiptData } from './components/TradeReceiptCard';
import type { SharePreviewRequest } from './components/modals/ShareCardPreviewModal';
import { ensureFirstSeenTimestamp } from './utils/storeReview';
import { soundFx, type SoundKind } from './utils/soundFx';
import { persistAndApplyUiTheme } from './utils/uiPrefs';
import { ThemePreviewBar } from './components/ThemePreviewBar';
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
  setLocalSaveOwnerUserId,
  type ServerRegion,
} from './utils/api/transport';
import { notifyGameEvent } from './utils/api/socialApi';
import type { MinigamesSummaryResponse } from './utils/api/minigamesSummaryApi';
import {
  checkForApkUpdate,
  extractOAuthAccessTokenFromUrl,
  isNativeAndroidApk,
  openExternalUrl,
  subscribeNativePaymentReturn,
  type ApkUpdateInfo,
} from './utils/appUpdate';
import {
  syncApkNotificationsLifecycle,
  updateApkNotificationStateSnapshot,
} from './utils/apkNotifications';
import {
  getSafeTelegramCommunityUrl,
  getStoreChannel,
} from './utils/ads';
import {
  readBlockedPlayers,
  type BlockedPlayerEntry,
} from './utils/moderation';
import { RefreshCw, WifiOff } from 'lucide-react';
import { useAppCommandDispatch } from './hooks/useAppCommandDispatch';
import { useBillingActions } from './hooks/useBillingActions';
import { useGameActionHandlers } from './hooks/useGameActionHandlers';
import { useModerationAndAccount } from './hooks/useModerationAndAccount';
import { useNetworkStatus } from './hooks/useNetworkStatus';
import { usePriceAlerts } from './hooks/usePriceAlerts';
import { useServerAuthRouting } from './hooks/useServerAuthRouting';
import { useSimulationLoop } from './hooks/useSimulationLoop';
import { useSocialSync } from './hooks/useSocialSync';
import { useTourAndUnlockFlow } from './hooks/useTourAndUnlockFlow';
import { useMinimizedMinigameRoom } from './hooks/useMinimizedMinigameRoom';
import { MinimizedRoomBar } from './components/minigames/MinimizedRoomBar';
import { AppFeedbackOverlays } from './components/AppFeedbackOverlays';
import { StartupAuthGateView, TelegramServerGateView } from './components/AppGateScreens';
import { HeaderBar } from './components/HeaderBar';
import { DesktopNavStrip, MobileNavAndPopouts, type NavMenuKey } from './components/NavMenus';
import { fetchTournaments } from './utils/api/tournamentsApi';
import { ActiveFuturesStrip } from './components/ActiveFuturesStrip';
import { LoadingScreen } from './components/LoadingScreen';
import { AppTabRouter } from './components/AppTabRouter';
import type { StoryChapter } from './data/storyData';
import type { ShopCategory } from './components/ShopPanel';
import type { P2PSubtab } from './components/P2PPanel';
import { resolveTourContext } from './utils/tourHelpers';

// Startup-gate & desktop-sidebar lazy panels + single lazy chunk for all 22 modals/overlays
const PortfolioSidebar = lazyRetry(() =>
  import('./components/PortfolioSidebar').then((m) => ({ default: m.PortfolioSidebar }))
);
const AppModalsLayer = lazyRetry(() =>
  import('./components/AppModalsLayer').then((m) => ({ default: m.AppModalsLayer }))
);
const LifestyleUpgradeOverlay = lazyRetry(() =>
  import('./components/LifestyleUpgradeOverlay').then((m) => ({ default: m.LifestyleUpgradeOverlay }))
);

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
  const [welcomeBackReport, setWelcomeBackReport] = useState<OfflineRecoveryReport | null>(
    () => initialData.current?.offlineReport ?? null
  );
  const [storeReviewOpen, setStoreReviewOpen] = useState(false);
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
    framesSubtab?: 'profile' | 'messages' | 'names' | 'stickers' | 'themes';
    seq: number;
  } | null>(null);

  useEffect(() => {
    persistAndApplyUiTheme(state.equippedUiThemeId);
  }, [state.equippedUiThemeId]);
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
  const [tradeReceipt, setTradeReceipt] = useState<TradeReceiptData | null>(null);
  const [sharePreview, setSharePreview] = useState<SharePreviewRequest | null>(null);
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
  const activeWelcomeKeyRef = useRef<string | null>(null);
  const openConsumablesShopRef = useRef<() => void>(() => {});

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

  useEffect(() => {
    updateApkNotificationStateSnapshot({
      lastStreakClaimDate: state.lastStreakClaimDate,
      focus: state.focus,
    });
  }, [state.lastStreakClaimDate, state.focus]);

  useEffect(() => {
    void syncApkNotificationsLifecycle({
      enabled: state.tgNotificationsEnabled !== false,
      lang: state.lang,
      authenticated: hasSession(),
      lastStreakClaimDate: state.lastStreakClaimDate,
      focus: stateRef.current.focus,
    });
  }, [state.tgNotificationsEnabled, state.lang, state.lastStreakClaimDate, authProfileTick, serverRegion]);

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

  const dispatch = useAppCommandDispatch({
    stateRef,
    coinsRef,
    adRecoveryRef,
    lastCelebratedTradeIdRef,
    openConsumablesShopRef,
    setState,
    setLifestyleUpgradeEvent,
    setTradeReceipt,
    persist,
    updateAndSave,
    notify,
    playSfx,
    spawnFloater,
    triggerCelebration,
    triggerMaxStressEffect,
  });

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
    sharePreviewOpen: Boolean(sharePreview),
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

  // Trade receipt cards now emit directly from dispatch (manual closes) and useSimulationLoop (auto TP/SL/limits).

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

  const {
    handleSelectTelegramInitialServer,
    handleSwitchServerRegion,
    handleTransferFromPeerServer,
  } = useServerAuthRouting({
    stateRef,
    coinsRef,
    saveSeqRef,
    authGateBlockedRef,
    needsTgServerPickerRef,
    setState,
    setCoins,
    setServerRegionState,
    setTgServerPromptState,
    setAuthProfileTick,
    setAuthGatePassed,
    setGoogleAuthBusy,
    setWebAuthOpen,
    social,
    refreshStarsWallet,
    maybeShowWelcomePlaque,
    notify,
    playSfx,
  });

  const tgServerGateActive = telegram.isActive() && tgServerPromptState !== 'done';
  const showStartupAuthGate =
    !telegram.isActive() && !authGatePassed && (!social.sessionReady || social.hydratingAuth);
  authGateBlockedRef.current = showStartupAuthGate || tgServerGateActive || social.hydratingAuth;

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
    sharePreviewOpen: Boolean(sharePreview),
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
      if (!social.sessionReady || stateRef.current.tgNotificationsEnabled === false) return;
      const prefs = stateRef.current.tgNotifPrefs;
      const isRetention = payload.eventType === 'weekend_sprint';
      const allowed = isRetention ? prefs?.retention !== false : prefs?.trading !== false;
      if (allowed) {
        void notifyGameEvent(payload);
      }
    },
    onTradeReceipt: (rc) => {
      lastCelebratedTradeIdRef.current = rc.historyEntry.id;
      setTradeReceipt(rc);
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
      Boolean(sharePreview) ||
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
    if (m.sharePreviewOpen) setSharePreview(null);
    else if (m.privacyOpen) setPrivacyOpen(false);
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

  const { priceAlerts, handleAddPriceAlert, handleRemovePriceAlert } = usePriceAlerts({
    coins,
    coinsRef,
    stateRef,
    sessionReady: social.sessionReady,
    notify,
    playSfx,
  });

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

  const {
    unlockedFeatures,
    pendingUnlockId,
    pendingStoryId,
    isTutorialOverlayOpen,
    isTourSandbox,
    isMinigameMatchMobile,
    hideMobileHeaderForTour,
    hideMobileNavForTour,
    tourChromeKey,
    canShowPassiveOverlay,
    seenAutoToursRef,
    handleLockedFeature,
    launchSmartTour,
    handleSelectTourSection,
    handleOpenMarketGuideFromHub,
    handleDismissFeatureUnlock,
  } = useTourAndUnlockFlow({
    state,
    coins,
    stateRef,
    coinsRef,
    activeMinigame,
    minigameMatchActive,
    tgServerGateActive,
    showStartupAuthGate,
    welcomePlaqueOpen,
    nicknameModalOpen,
    storyModalOpen,
    tourContext,
    tourHubOpen,
    welcomeBackReport,
    storeReviewOpen,
    dailyOpen,
    roadmapOpen,
    helpOpen,
    profileOpen,
    settingsOpen,
    privacyOpen,
    chatOpen,
    moreMenuOpen,
    starsTopUpOpen: starsTopUpState.open,
    requestedMarketGuide,
    setMinigameMatchActive,
    setStoreReviewOpen,
    setManualStoryChapter,
    setStoryModalOpen,
    setActiveMinigame,
    setPendingMafiaCode,
    setPendingBattleshipCode,
    setPendingRaceCode,
    setRequestedSpotMode,
    setRequestedTpSl,
    setTourContext,
    setTourHubOpen,
    setHelpOpen,
    setMoreMenuOpen,
    setOpenNavMenu,
    setRequestedMarketGuide,
    setExpandedUnlockModalId,
    dispatch,
    updateAndSave,
    notify,
    playSfx,
  });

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
    onOpenSharePreview: setSharePreview,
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
      unlockedUiThemes: state.unlockedUiThemes,
      equippedUiThemeId: state.equippedUiThemeId,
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
  const [tournamentBadge, setTournamentBadge] = useState<{
    claimableCount: number;
    wins: number;
    podiums: number;
  }>({ claimableCount: 0, wins: 0, podiums: 0 });

  useEffect(() => {
    const onUpdated = (ev: Event) => {
      const detail = (ev as CustomEvent<{ claimableCount?: number; tournamentWins?: number; tournamentPodiums?: number }>).detail;
      if (!detail) return;
      setTournamentBadge((prev) => ({
        claimableCount: Math.max(0, Math.floor(Number(detail.claimableCount ?? prev.claimableCount) || 0)),
        wins: Math.max(0, Math.floor(Number(detail.tournamentWins ?? prev.wins) || 0)),
        podiums: Math.max(0, Math.floor(Number(detail.tournamentPodiums ?? prev.podiums) || 0)),
      }));
    };
    window.addEventListener('tournaments-updated', onUpdated);
    return () => window.removeEventListener('tournaments-updated', onUpdated);
  }, []);

  useEffect(() => {
    if (!social.sessionReady) {
      setTournamentBadge({ claimableCount: 0, wins: 0, podiums: 0 });
      return;
    }
    let alive = true;
    const syncBadge = async () => {
      if (document.visibilityState === 'hidden') return;
      const res = await fetchTournaments();
      if (!alive || !res) return;
      const claimable = Math.max(0, Math.floor(Number(res.claimableCount) || 0));
      const wins = Math.max(0, Math.floor(Number(res.playerTournamentWins) || 0));
      const podiums = Math.max(0, Math.floor(Number(res.playerTournamentPodiums) || 0));
      const hasJoined =
        res.tournaments.some((t) => t.registered) ||
        res.finished.some((t) => t.registered) ||
        wins > 0 ||
        podiums > 0;
      try {
        window.localStorage.setItem('ch_claimable_tournaments', String(claimable));
        if (hasJoined) window.localStorage.setItem('ch_joined_tournament', '1');
      } catch {
        // ignore storage errors
      }
      setTournamentBadge({ claimableCount: claimable, wins, podiums });
      window.dispatchEvent(
        new CustomEvent('tournaments-updated', {
          detail: { claimableCount: claimable, tournamentWins: wins, tournamentPodiums: podiums },
        })
      );
    };
    void syncBadge();
    const timer = window.setInterval(() => void syncBadge(), 90_000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [social.sessionReady]);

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
  openConsumablesShopRef.current = handleOpenConsumablesShop;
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
  const {
    minimizedRoom,
    leavingMinimizedRoom,
    minimizeRoom,
    clearMinimizedRoom,
    restoreRoom,
    leaveMinimizedRoom,
  } = useMinimizedMinigameRoom({
    lang: state.lang,
    hasOnlineSession: social.sessionReady,
    onSwitchTab: handleSwitchTab,
    setActiveMinigame,
    setPendingMafiaCode,
    setPendingBattleshipCode,
    setPendingRaceCode,
    notify,
    playSfx,
  });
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
      claimableTournamentCount: tournamentBadge.claimableCount,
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
      tournamentBadge.claimableCount,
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
    return (
      <TelegramServerGateView
        tgServerPromptState={tgServerPromptState}
        bootProgressPct={bootProgressPct}
        loadingSplashNode={loadingSplashNode}
        toasts={toasts}
        state={state}
        onDismissToast={dismissToast}
        onToggleLang={() => {
          playSfx('toggle');
          updateAndSave((s) => ({ ...s, lang: s.lang === 'ru' ? 'en' : 'ru' }));
        }}
        onSelectRegion={handleSelectTelegramInitialServer}
      />
    );
  }

  if (showStartupAuthGate) {
    return (
      <StartupAuthGateView
        loadingSplashNode={loadingSplashNode}
        toasts={toasts}
        state={state}
        stateRef={stateRef}
        webAuthMode={webAuthMode}
        serverRegion={serverRegion}
        googleAuthBusy={googleAuthBusy}
        hydratingAuth={social.hydratingAuth}
        privacyOpen={privacyOpen}
        storeChannel={storeChannel}
        onDismissToast={dismissToast}
        onChangeServerRegion={handleSwitchServerRegion}
        onToggleLang={() => {
          playSfx('toggle');
          updateAndSave((s) => ({ ...s, lang: s.lang === 'ru' ? 'en' : 'ru' }));
        }}
        onOpenPrivacy={() => {
          playSfx('nav');
          setPrivacyOpen(true);
        }}
        onClosePrivacy={() => setPrivacyOpen(false)}
        hydrateAfterAuth={social.hydrateAfterAuth}
        setAuthProfileTick={setAuthProfileTick}
        setAuthGatePassed={setAuthGatePassed}
        maybeShowWelcomePlaque={maybeShowWelcomePlaque}
        notify={notify}
        playSfx={playSfx}
      />
    );
  }

  return (
    <div className={`min-h-screen bg-[#070910] text-slate-100 ${stressShaking ? 'screen-shake' : ''}`}>
      {loadingSplashNode}
      <AppFeedbackOverlays
        state={state}
        toasts={toasts}
        celebrationBursts={celebrationBursts}
        stressBannerVisible={stressBannerVisible}
        stressShakeSeq={stressShakeSeq}
        floaters={floaters}
        onDismissToast={dismissToast}
        onDismissStressBanner={() => setStressBannerVisible(false)}
        onUseVaultAntistress={handleUseVaultAntistress}
        onSleep={handleSleep}
        onOpenConsumablesShop={handleOpenConsumablesShop}
      />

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
              onOpenDonateThemes={() => {
                setDonateSectionReq((prev) => ({
                  tab: 'cosmetics',
                  framesSubtab: 'themes',
                  seq: (prev?.seq ?? 0) + 1,
                }));
                actions.handleSwitchTab('donate');
              }}
              requestedSpotMode={requestedSpotMode}
              requestedTpSl={requestedTpSl}
              requestedMarketGuide={requestedMarketGuide}
              priceAlerts={priceAlerts}
              onAddPriceAlert={handleAddPriceAlert}
              onRemovePriceAlert={handleRemovePriceAlert}
              activeMinigame={activeMinigame}
              setActiveMinigame={setActiveMinigame}
              onMinigameMatchActiveChange={setMinigameMatchActive}
              onMinimizeMinigameRoom={minimizeRoom}
              onMinigameRoomActiveCode={clearMinimizedRoom}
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
              onOpenSharePreview={setSharePreview}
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

      {minimizedRoom && !isTourSandbox && !isMinigameMatchMobile && (
        <MinimizedRoomBar
          room={minimizedRoom}
          lang={state.lang}
          leaving={leavingMinimizedRoom}
          onRestore={restoreRoom}
          onLeave={() => void leaveMinimizedRoom()}
        />
      )}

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
        Boolean(tradeReceipt && !state.gameOverReason) ||
        Boolean(sharePreview) ||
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
              tournamentWins={tournamentBadge.wins}
              tournamentPodiums={tournamentBadge.podiums}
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
              tradeReceipt={tradeReceipt}
              setTradeReceipt={setTradeReceipt}
              sharePreview={sharePreview}
              setSharePreview={setSharePreview}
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
              onOpenDonateThemes={() => {
                setDonateSectionReq((prev) => ({
                  tab: 'cosmetics',
                  framesSubtab: 'themes',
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
      {lifestyleUpgradeEvent && (
        <LazyErrorBoundary lang={state.lang} compact>
          <Suspense fallback={null}>
            <LifestyleUpgradeOverlay
              event={lifestyleUpgradeEvent}
              lang={state.lang}
              onDismiss={() => setLifestyleUpgradeEvent(null)}
            />
          </Suspense>
        </LazyErrorBoundary>
      )}
      <ThemePreviewBar
        lang={state.lang}
        equippedThemeId={state.equippedUiThemeId}
        showLauncher={isAiStudioPreviewHost()}
      />
    </div>
  );
}
