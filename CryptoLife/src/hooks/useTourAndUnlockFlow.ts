import {
  useCallback,
  useEffect,
  useRef,
  type Dispatch,
  type MutableRefObject,
  type SetStateAction,
} from 'react';
import type { NavMenuKey } from '../components/NavMenus';
import type { CommandResult, GameCommand } from '../core/commands';
import { canBindReferralCode, extractIncomingReferralCode } from '../core/referral';
import type { OfflineRecoveryReport } from '../core/save';
import {
  FEATURE_UNLOCK_ORDER,
  FEATURE_UNLOCKS,
  getFeatureUnlockHint,
  getUnlockedFeatures,
} from '../core/unlocks';
import { TUTORIAL_STEP_TARGETS, TUTORIAL_STEPS } from '../data/gameData';
import type { StoryChapter } from '../data/storyData';
import { getNextUnseenStoryChapterId } from '../data/storyTriggers';
import type { TourContextId } from '../data/tourData';
import type {
  Coin,
  FeatureUnlockId,
  GameState,
  MinigameId,
  SpotOrderMode,
} from '../types/game';
import { getActiveSaveStorageKey } from '../utils/api/transport';
import { getNetWorth } from '../utils/gameEngine';
import type { SoundKind } from '../utils/soundFx';
import { markStoreReviewShown, shouldShowStoreReviewPrompt } from '../utils/storeReview';
import { telegram } from '../utils/telegram';
import { readSeenAutoTours, resolveTourContext, writeSeenAutoTours } from '../utils/tourHelpers';

interface UseTourAndUnlockFlowArgs {
  state: GameState;
  coins: Coin[];
  stateRef: MutableRefObject<GameState>;
  coinsRef: MutableRefObject<Coin[]>;
  activeMinigame: MinigameId;
  minigameMatchActive: boolean;
  tgServerGateActive: boolean;
  showStartupAuthGate: boolean;
  welcomePlaqueOpen: boolean;
  nicknameModalOpen: boolean;
  storyModalOpen: boolean;
  tourContext: TourContextId | null;
  tourHubOpen: boolean;
  welcomeBackReport: OfflineRecoveryReport | null;
  storeReviewOpen: boolean;
  dailyOpen: boolean;
  roadmapOpen: boolean;
  helpOpen: boolean;
  profileOpen: boolean;
  settingsOpen: boolean;
  privacyOpen: boolean;
  chatOpen: boolean;
  moreMenuOpen: boolean;
  starsTopUpOpen: boolean;
  requestedMarketGuide: { open: boolean; seq: number } | null;
  setMinigameMatchActive: Dispatch<SetStateAction<boolean>>;
  setStoreReviewOpen: Dispatch<SetStateAction<boolean>>;
  setManualStoryChapter: Dispatch<SetStateAction<StoryChapter | null>>;
  setStoryModalOpen: Dispatch<SetStateAction<boolean>>;
  setActiveMinigame: Dispatch<SetStateAction<MinigameId>>;
  setPendingMafiaCode: Dispatch<SetStateAction<string | null>>;
  setPendingBattleshipCode: Dispatch<SetStateAction<string | null>>;
  setPendingRaceCode: Dispatch<SetStateAction<string | null>>;
  setRequestedSpotMode: Dispatch<SetStateAction<{ mode: SpotOrderMode; seq: number } | null>>;
  setRequestedTpSl: Dispatch<SetStateAction<{ open: boolean; seq: number } | null>>;
  setTourContext: Dispatch<SetStateAction<TourContextId | null>>;
  setTourHubOpen: Dispatch<SetStateAction<boolean>>;
  setHelpOpen: Dispatch<SetStateAction<boolean>>;
  setMoreMenuOpen: Dispatch<SetStateAction<boolean>>;
  setOpenNavMenu: Dispatch<SetStateAction<NavMenuKey | null>>;
  setRequestedMarketGuide: Dispatch<SetStateAction<{ open: boolean; seq: number } | null>>;
  setExpandedUnlockModalId: Dispatch<SetStateAction<FeatureUnlockId | null>>;
  dispatch: (cmd: GameCommand) => CommandResult;
  updateAndSave: (
    updater: (prev: GameState) => GameState,
    nextCoins?: Coin[],
    immediateSync?: boolean
  ) => void;
  notify: (msg: string) => void;
  playSfx: (kind: SoundKind) => void;
}

export function useTourAndUnlockFlow(args: UseTourAndUnlockFlowArgs) {
  const {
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
    starsTopUpOpen,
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
  } = args;

  const storeReviewCheckedRef = useRef(false);
  const lastAnnouncedUnlockRef = useRef<FeatureUnlockId | null>(null);
  const lastAutoStoryIdRef = useRef<string | null>(null);
  const seenAutoToursRef = useRef<Set<TourContextId>>(readSeenAutoTours(getActiveSaveStorageKey()));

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
  }, [state.activeTab, minigameMatchActive, setMinigameMatchActive]);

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
    setStoreReviewOpen,
  ]);

  useEffect(() => {
    let cancelled = false;
    if (
      pendingStoryId &&
      !storyModalOpen &&
      lastAutoStoryIdRef.current !== pendingStoryId
    ) {
      lastAutoStoryIdRef.current = pendingStoryId;
      void import('../data/storyData')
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
  }, [pendingStoryId, storyModalOpen, setManualStoryChapter, setStoryModalOpen]);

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

  const handleLockedFeature = useCallback(
    (id: FeatureUnlockId) => {
      playSfx('error');
      notify(getFeatureUnlockHint(id, stateRef.current, coinsRef.current));
    },
    [coinsRef, notify, playSfx, stateRef]
  );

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
    [markAutoTourSeen, setRequestedSpotMode, setRequestedTpSl, setTourContext]
  );

  // Clear one-shot Market Mentor Guide open request after player leaves the Market tab
  useEffect(() => {
    if (state.activeTab !== 'market' && requestedMarketGuide) {
      setRequestedMarketGuide(null);
    }
  }, [state.activeTab, requestedMarketGuide, setRequestedMarketGuide]);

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
      } else if (ctx === 'market:p2p') {
        if (unlocks.p2p) {
          updateAndSave((s) => ({ ...s, activeTab: 'market', marketTradeTab: 'p2p' }));
        }
      } else if (ctx === 'market:staking') {
        if (unlocks.staking) {
          updateAndSave((s) => ({ ...s, activeTab: 'market', marketTradeTab: 'staking' }));
        }
      } else if (ctx === 'market:grid') {
        if (unlocks.grid_bot) {
          updateAndSave((s) => ({ ...s, activeTab: 'market', marketTradeTab: 'grid' }));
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
    [
      coinsRef,
      launchSmartTour,
      playSfx,
      setActiveMinigame,
      setHelpOpen,
      setMoreMenuOpen,
      setOpenNavMenu,
      setTourHubOpen,
      stateRef,
      updateAndSave,
    ]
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
  }, [
    playSfx,
    setHelpOpen,
    setMoreMenuOpen,
    setOpenNavMenu,
    setRequestedMarketGuide,
    setTourContext,
    setTourHubOpen,
    updateAndSave,
  ]);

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
      starsTopUpOpen ||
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
    state,
    activeMinigame,
    tgServerGateActive,
    showStartupAuthGate,
    welcomePlaqueOpen,
    nicknameModalOpen,
    storyModalOpen,
    pendingUnlockId,
    helpOpen,
    tourHubOpen,
    starsTopUpOpen,
    dailyOpen,
    roadmapOpen,
    moreMenuOpen,
    tourContext,
    launchSmartTour,
  ]);

  const handleDismissFeatureUnlock = useCallback(
    (mode: 'skip' | 'open' | 'tour') => {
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
    },
    [
      launchSmartTour,
      pendingUnlockId,
      playSfx,
      setExpandedUnlockModalId,
      setMoreMenuOpen,
      updateAndSave,
    ]
  );

  return {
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
    markAutoTourSeen,
    launchSmartTour,
    handleSelectTourSection,
    handleOpenMarketGuideFromHub,
    handleDismissFeatureUnlock,
  };
}
