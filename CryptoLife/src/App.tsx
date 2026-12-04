import React, { Suspense, useCallback, useEffect, useRef, useState } from 'react';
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
import { buildSyncPayload, evaluateAchievements } from './core/achievements';
import type { DonateSkuDef } from './core/donate';
import {
  buildBundle,
  hydrateState,
  isSavingFrozen,
  loadGame,
  type LoadedGame,
} from './core/save';
import {
  CLOUD_KEY,
  I18N,
  STORAGE_KEY,
  TUTORIAL_CONTENT,
  TUTORIAL_STEPS,
  type TourContextId,
} from './data/gameData';
import type {
  ChartStyle,
  CitySubtab,
  Coin,
  CoinId,
  CopyTraderProfile,
  CrashBetHistoryEntry,
  FeatureUnlockId,
  GameState,
  MarketTradeTab,
  OptionDirection,
  OptionDurationSec,
  SideJobId,
  SocialSubtab,
  SpotSide,
  TabId,
  TradeHistoryEntry,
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
import { soundFx, type SoundKind } from './utils/soundFx';
import { telegram } from './utils/telegram';
import {
  bindReferralRemote,
  createStarsInvoice,
  fetchSavedState,
  getAuthUserId,
  getIsAdmin,
  hasSession,
  queueSync,
  type P2PMutationResponse,
} from './utils/api';
import type { P2PTrustSummary } from './core/p2pTrust';
import { useSimulationLoop } from './hooks/useSimulationLoop';
import { useCasinoActions } from './hooks/useCasinoActions';
import { useSocialSync } from './hooks/useSocialSync';
import { HeaderBar } from './components/HeaderBar';
import { EnergyDepletionModal } from './components/EnergyDepletionModal';
import { MarketPanel } from './components/MarketPanel';
import { PortfolioSidebar } from './components/PortfolioSidebar';
import { StreetEventBadge, StreetEventSheet } from './components/StreetEventBanner';
import { DesktopNavStrip, MobileNavAndPopouts, type NavMenuKey } from './components/NavMenus';
import { HomePanel } from './components/HomePanel';
import { getNextUnseenStoryChapter, type StoryChapter } from './data/storyData';
import type { ShopCategory } from './components/ShopPanel';
import type { P2PSubtab } from './components/P2PPanel';

// Non-initial tab panels — loaded on demand with automatic retry on transient fetch errors
const ListingPanel = lazyRetry(() =>
  import('./components/ListingPanel').then((m) => ({ default: m.ListingPanel }))
);
const CopyTradePanel = lazyRetry(() =>
  import('./components/CopyTradePanel').then((m) => ({ default: m.CopyTradePanel }))
);
const CasinoPanel = lazyRetry(() =>
  import('./components/CasinoPanel').then((m) => ({ default: m.CasinoPanel }))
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
const TutorialModal = lazyRetry(() =>
  import('./components/Modals').then((m) => ({ default: m.TutorialModal }))
);
const FeatureUnlockModal = lazyRetry(() =>
  import('./components/Modals').then((m) => ({ default: m.FeatureUnlockModal }))
);
const TabTour = lazyRetry(() =>
  import('./components/Modals').then((m) => ({ default: m.TabTour }))
);
const ProfileCardModal = lazyRetry(() =>
  import('./components/Modals').then((m) => ({ default: m.ProfileCardModal }))
);
const SettingsModal = lazyRetry(() =>
  import('./components/Modals').then((m) => ({ default: m.SettingsModal }))
);
const HelpModal = lazyRetry(() =>
  import('./components/Modals').then((m) => ({ default: m.HelpModal }))
);
const DailyTasksModal = lazyRetry(() =>
  import('./components/Modals').then((m) => ({ default: m.DailyTasksModal }))
);
const RoadmapModal = lazyRetry(() =>
  import('./components/Modals').then((m) => ({ default: m.RoadmapModal }))
);
const ChatModal = lazyRetry(() =>
  import('./components/Modals').then((m) => ({ default: m.ChatModal }))
);
const PlayerActionModal = lazyRetry(() =>
  import('./components/Modals').then((m) => ({ default: m.PlayerActionModal }))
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

function resolveTourContext(s: GameState): TourContextId {
  if (s.activeTab === 'home') return 'home';
  if (s.activeTab === 'market') {
    if (s.marketTradeTab === 'futures') return 'market:futures';
    if (s.marketTradeTab === 'options') return 'market:options';
    if (s.marketTradeTab === 'listing') return 'market:listing';
    if (s.marketTradeTab === 'copy') return 'market:copy';
    if (s.marketTradeTab === 'p2p') return 'market:p2p';
    return 'market:spot';
  }
  if (s.activeTab === 'casino') {
    if (s.casinoMode === 'crash') return 'casino:crash';
    if (s.casinoMode === 'mines') return 'casino:mines';
    if (s.casinoMode === 'dice') return 'casino:dice';
    if (s.casinoMode === 'wheel') return 'casino:wheel';
    return 'casino:slots';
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
  if (s.activeTab === 'clans') return 'clans';
  if (s.activeTab === 'donate') return 'donate';
  if (s.activeTab === 'referral') return 'referral';
  return 'market:spot';
}

export default function App() {
  const initialData = useRef<LoadedGame | null>(null);
  if (!initialData.current) {
    initialData.current = loadGame();
  }

  const [state, setState] = useState<GameState>(initialData.current.state);
  const [coins, setCoins] = useState<Coin[]>(initialData.current.coins);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [toast, setToast] = useState<string | null>(null);
  const [dailyOpen, setDailyOpen] = useState(false);
  const [roadmapOpen, setRoadmapOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [supportOpen, setSupportOpen] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [portfolioOpen, setPortfolioOpen] = useState(false);
  const [streetEventOpen, setStreetEventOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [openNavMenu, setOpenNavMenu] = useState<NavMenuKey | null>(null);
  const [p2pSubtab, setP2PSubtab] = useState<P2PSubtab>('deals');
  const [shopJumpRequest, setShopJumpRequest] = useState<{
    category: ShopCategory;
    seq: number;
  } | null>(null);
  const [storyModalOpen, setStoryModalOpen] = useState(false);
  const [manualStoryChapter, setManualStoryChapter] = useState<StoryChapter | null>(null);
  const [busyDonateSkuId, setBusyDonateSkuId] = useState<string | null>(null);
  const [tourContext, setTourContext] = useState<TourContextId | null>(null);
  const [floaters, setFloaters] = useState<
    Array<{ id: number; text: string; tone: 'emerald' | 'rose' | 'amber' | 'sky'; xPct: number }>
  >([]);

  const stateRef = useRef(state);
  const coinsRef = useRef(coins);
  const seasonRanksRef = useRef<{ personalRank?: number; clanRank?: number }>({});
  const toastTimerRef = useRef<number | null>(null);
  const floaterSeqRef = useRef(1);
  const lastAnnouncedUnlockRef = useRef<FeatureUnlockId | null>(null);
  const lastAutoStoryIdRef = useRef<string | null>(null);

  stateRef.current = state;
  coinsRef.current = coins;

  const notify = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2600);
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
    soundFx.play(kind, stateRef.current.soundEnabled, extra);
  }, []);

  const persist = useCallback((nextState: GameState, nextCoins: Coin[]) => {
    if (isSavingFrozen()) return;
    try {
      const serialized = JSON.stringify(buildBundle(nextState, nextCoins));
      localStorage.setItem(STORAGE_KEY, serialized);
      telegram.saveCloud(CLOUD_KEY, serialized);
      queueSync(buildSyncPayload(nextState, nextCoins));
    } catch {
      // Ignore storage quota issues
    }
  }, []);

  const playerName =
    telegram.getUserInfo()?.displayName || (state.lang === 'en' ? 'CryptoBum' : 'КриптоБомж');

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
    (updater: (prev: GameState) => GameState, nextCoins = coinsRef.current) => {
      const tickNow = Date.now();
      const prev = stateRef.current;
      const pName =
        telegram.getUserInfo()?.displayName ||
        (prev.lang === 'en' ? 'CryptoBum' : 'КриптоБомж');
      const updated = evaluateAchievements(
        updater(prev),
        nextCoins,
        pName,
        tickNow,
        seasonRanksRef.current
      );
      const nw = getNetWorth(updated, nextCoins);
      const finalState = nw > updated.peakNetWorth ? { ...updated, peakNetWorth: nw } : updated;
      stateRef.current = finalState;
      setState(finalState);
      persist(finalState, nextCoins);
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
        if (res.sfx === 'win') telegram.haptic('success');
        else if (res.sfx === 'loss') telegram.haptic('error');
        else if (res.sfx === 'trade') telegram.haptic('light');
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
      } else if (res.msg) {
        notify(before.lang === 'en' ? res.msg.en : res.msg.ru);
      }
      if (res.ok) {
        let nextState = res.state;
        if (!nextState.tutorialDone && cmd.type === 'spotTrade') {
          if (nextState.tutorialStep === 0 && cmd.side === 'buy') {
            nextState = { ...nextState, tutorialStep: 1 };
            playSfx('win');
          } else if (nextState.tutorialStep === 1 && cmd.side === 'sell') {
            nextState = { ...nextState, tutorialStep: 2 };
            playSfx('win');
          }
        }
        updateAndSave(() => nextState);
      }
      return res;
    },
    [notify, playSfx, spawnFloater, triggerMaxStressEffect, updateAndSave]
  );

  const modalOpenRef = useRef({ chatOpen });
  modalOpenRef.current = { chatOpen };

  const backButtonStateRef = useRef({
    portfolioOpen,
    chatOpen,
    profileOpen,
    settingsOpen,
    supportOpen,
    dailyOpen,
    roadmapOpen,
    helpOpen,
    storyModalOpen,
    tourOpen: Boolean(tourContext),
    streetEventOpen,
    moreMenuOpen,
    navMenuOpen: openNavMenu !== null,
    actionSheetOpen: false,
    inspectedOpen: false,
  });

  const social = useSocialSync({
    state,
    stateRef,
    coinsRef,
    playerName,
    chatOpen,
    setChatOpen,
    setProfileOpen,
    modalOpenRef,
    onTelegramBack: () => {
      const m = backButtonStateRef.current;
      if (m.inspectedOpen) social.setInspectedTarget(null);
      else if (m.actionSheetOpen) social.setActionSheetTarget(null);
      else if (m.storyModalOpen) {
        setStoryModalOpen(false);
        setManualStoryChapter(null);
      } else if (m.navMenuOpen) setOpenNavMenu(null);
      else if (m.moreMenuOpen) setMoreMenuOpen(false);
      else if (m.streetEventOpen) setStreetEventOpen(false);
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
      }
    },
    setState,
    setCoins,
    updateAndSave,
    dispatch,
    persist,
    notify,
    playSfx,
  });

  backButtonStateRef.current = {
    portfolioOpen,
    chatOpen,
    profileOpen,
    settingsOpen,
    supportOpen,
    dailyOpen,
    roadmapOpen,
    helpOpen,
    storyModalOpen,
    tourOpen: Boolean(tourContext),
    streetEventOpen,
    moreMenuOpen,
    navMenuOpen: openNavMenu !== null,
    actionSheetOpen: Boolean(social.actionSheetTarget),
    inspectedOpen: Boolean(social.inspectedTarget),
  };

  // Keep live personal and clan season ranks available for season rollover rewards
  const myPersonalRankIdx = (social.liveTop ?? []).findIndex((entry) => entry.isPlayer);
  const myClanTag = state.customSyndicate?.tag || (state.syndicateId ? state.syndicateId.toUpperCase() : '');
  const sortedSeasonClans = [...(social.liveClans ?? [])].sort(
    (a, b) => (b.totalPoints || 0) - (a.totalPoints || 0) || b.members - a.members
  );
  const myClanRankIdx = myClanTag
    ? sortedSeasonClans.findIndex((c) => c.tag.toUpperCase() === myClanTag.toUpperCase())
    : -1;
  seasonRanksRef.current = {
    personalRank: myPersonalRankIdx >= 0 ? myPersonalRankIdx + 1 : undefined,
    clanRank: myClanRankIdx >= 0 ? myClanRankIdx + 1 : undefined,
  };

  const {
    priceTickSeq,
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
  });

  const casino = useCasinoActions({
    stateRef,
    coinsRef,
    isCrashTabActive: state.activeTab === 'casino' && state.casinoMode === 'crash',
    setState,
    dispatch,
    updateAndSave,
    persist,
    notify,
    playSfx,
    spawnFloater,
    onMaxStress: triggerMaxStressEffect,
  });

  useEffect(() => {
    const anyModal =
      Boolean(tourContext) ||
      storyModalOpen ||
      helpOpen ||
      profileOpen ||
      Boolean(social.actionSheetTarget) ||
      Boolean(social.inspectedTarget) ||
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
    storyModalOpen,
    state.activeTab,
    helpOpen,
    profileOpen,
    social.actionSheetTarget,
    social.inspectedTarget,
    settingsOpen,
    supportOpen,
    dailyOpen,
    roadmapOpen,
    chatOpen,
    portfolioOpen,
    streetEventOpen,
    moreMenuOpen,
  ]);

  useEffect(() => {
    document.documentElement.lang = state.lang;
  }, [state.lang]);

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
    setStoryModalOpen(false);
  }, [state.activeSideJob]);

  const unlockedFeatures = getUnlockedFeatures(state, coins);

  const pendingUnlockId: FeatureUnlockId | null =
    state.tutorialDone && state.sleepSecLeft === 0 && !state.activeSideJob && !state.gameOverReason
      ? FEATURE_UNLOCK_ORDER.find(
          (id) => unlockedFeatures[id] && !state.seenFeatureTutorials.includes(id)
        ) ?? null
      : null;

  const pendingStoryChapter: StoryChapter | null =
    state.sleepSecLeft === 0 && !state.activeSideJob && !state.gameOverReason && !pendingUnlockId
      ? getNextUnseenStoryChapter(state)
      : null;

  useEffect(() => {
    if (
      pendingStoryChapter &&
      !storyModalOpen &&
      lastAutoStoryIdRef.current !== pendingStoryChapter.id
    ) {
      lastAutoStoryIdRef.current = pendingStoryChapter.id;
      setManualStoryChapter(pendingStoryChapter);
      setStoryModalOpen(true);
    } else if (!pendingStoryChapter) {
      lastAutoStoryIdRef.current = null;
    }
  }, [pendingStoryChapter, storyModalOpen]);

  useEffect(() => {
    if (pendingUnlockId && lastAnnouncedUnlockRef.current !== pendingUnlockId) {
      lastAnnouncedUnlockRef.current = pendingUnlockId;
      playSfx('win');
      telegram.haptic('success');
    } else if (!pendingUnlockId) {
      lastAnnouncedUnlockRef.current = null;
    }
  }, [pendingUnlockId, playSfx]);

  // Auto-bind incoming referral code (?ref= or Telegram start_param) for eligible new accounts
  useEffect(() => {
    const incoming = extractIncomingReferralCode(telegram.getStartParam());
    if (!incoming) return;
    const cur = stateRef.current;
    if (incoming === cur.referral.myCode) return;
    if (!canBindReferralCode(cur).allowed) return;
    dispatch({ type: 'bindReferralCode', code: incoming, nowMs: Date.now() });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleLockedFeature = (id: FeatureUnlockId) => {
    playSfx('click');
    notify(getFeatureUnlockHint(id, stateRef.current, coinsRef.current));
  };

  const handleDismissFeatureUnlock = (goToFeature: boolean) => {
    if (!pendingUnlockId) return;
    const def = FEATURE_UNLOCKS[pendingUnlockId];
    playSfx('click');
    setMoreMenuOpen(false);
    updateAndSave((s) => ({
      ...s,
      seenFeatureTutorials: s.seenFeatureTutorials.includes(pendingUnlockId)
        ? s.seenFeatureTutorials
        : [...s.seenFeatureTutorials, pendingUnlockId],
      ...(goToFeature
        ? {
            activeTab: def.targetTab,
            ...(def.targetCitySubtab ? { citySubtab: def.targetCitySubtab } : {}),
            ...(def.targetMarketTab ? { marketTradeTab: def.targetMarketTab } : {}),
          }
        : {}),
    }));
  };

  const handleSwitchTab = (tab: TabId, citySubtab?: CitySubtab, socialSubtab?: SocialSubtab) => {
    if (tab === 'p2p') {
      if (!unlockedFeatures.p2p) {
        handleLockedFeature('p2p');
        return;
      }
      if (state.activeTab !== 'market' || state.marketTradeTab !== 'p2p') playSfx('click');
      setMoreMenuOpen(false);
      setOpenNavMenu(null);
      updateAndSave((s) => ({
        ...s,
        activeTab: 'market',
        marketTradeTab: 'p2p',
      }));
      return;
    }
    if (tab === 'casino' && !unlockedFeatures.casino) {
      handleLockedFeature('casino');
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
    if (state.activeTab !== tab) playSfx('click');
    setMoreMenuOpen(false);
    setOpenNavMenu(null);
    updateAndSave((s) => ({
      ...s,
      activeTab: tab,
      ...(citySubtab ? { citySubtab } : {}),
      ...(socialSubtab ? { socialSubtab } : tab === 'social' ? { socialSubtab: 'top' } : {}),
    }));
  };

  // Market & trading handlers
  const handleSetListingStake = (amount: number) =>
    updateAndSave((s) => ({ ...s, listingStakeAmount: Math.max(0, amount) }));
  const handleEnterListing = (amount: number) =>
    dispatch({ type: 'enterListing', stake: amount, nowMs: Date.now() });
  const handleSellListing = () => dispatch({ type: 'sellListing', nowMs: Date.now() });
  const handleSetCopyStake = (amount: number) =>
    updateAndSave((s) => ({ ...s, copyStakeAmount: Math.max(0, amount) }));
  const handleSetCopyStopLoss = (slPct: number) => {
    playSfx('click');
    updateAndSave((s) => ({ ...s, copyStopLossPct: slPct }));
  };
  const handleStartCopyTrade = (trader: CopyTraderProfile, stake: number, stopLossPct: number) =>
    dispatch({ type: 'startCopyTrade', trader, stake, stopLossPct, nowMs: Date.now() });
  const handleStopCopyTrade = () => dispatch({ type: 'stopCopyTrade', nowMs: Date.now() });
  const handleAnalyzeNews = () => dispatch({ type: 'analyzeNews' });
  const handleSpotTrade = (side: SpotSide, qty: number) =>
    dispatch({ type: 'spotTrade', side, qty, nowMs: Date.now() });
  const handleQuickFirstBuy = () => {
    const curCoin = coins.find((c) => c.id === state.selectedCoin) || coins[0];
    if (!curCoin || curCoin.price <= 0 || state.balance < 5) return;
    const spend = Math.max(5, Math.floor(state.balance * 0.25 * 100) / 100);
    const estBuyUnit = curCoin.price * 1.005;
    const qty = Number((spend / estBuyUnit).toFixed(6));
    if (qty > 0) {
      dispatch({ type: 'spotTrade', side: 'buy', qty, nowMs: Date.now() });
    }
  };
  const handleCreateLimitOrder = (side: SpotSide, qty: number, targetPrice: number) =>
    dispatch({ type: 'createLimitOrder', side, qty, targetPrice, nowMs: Date.now() });
  const handleCancelLimitOrder = (orderId: string) =>
    dispatch({ type: 'cancelLimitOrder', orderId });
  const handleSetLeverage = (lev: number) => dispatch({ type: 'setLeverage', leverage: lev });
  const handleOpenFutures = (
    side: 'long' | 'short',
    margin: number,
    tpPct: number | null,
    slPct: number | null
  ) => dispatch({ type: 'openFutures', side, margin, tpPct, slPct });
  const handleCloseFutures = () => dispatch({ type: 'closeFutures', nowMs: Date.now() });
  const handleOpenOption = (
    coinId: CoinId,
    direction: OptionDirection,
    durationSec: OptionDurationSec,
    stake: number
  ) => dispatch({ type: 'openOption', coinId, direction, durationSec, stake, nowMs: Date.now() });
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
        const nextAdminRev =
          typeof res.adminRevision === 'number' && Number.isFinite(res.adminRevision)
            ? Math.max(s.adminRevision || 0, Math.floor(res.adminRevision))
            : s.adminRevision;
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

  const handleBuyConsumable = (id: string) => dispatch({ type: 'buyConsumable', id });
  const handleBuyUpgrade = (id: string) => dispatch({ type: 'buyUpgrade', id });
  const handleBuyHousing = (id: string) => dispatch({ type: 'buyHousing', id });
  const handleBuyCar = (id: string) => dispatch({ type: 'buyCar', id });
  const handleBuyClothing = (id: string) => dispatch({ type: 'buyClothing', id });
  const handleEquipClothing = (id: string) => dispatch({ type: 'equipClothing', id });
  const handleMarkStorySeen = (storyId: string) => dispatch({ type: 'markStorySeen', storyId });
  const handleBorrow = (amt: number) => dispatch({ type: 'borrow', amount: amt });
  const handleRepay = (amt: number) => dispatch({ type: 'repay', amount: amt });
  const handleSideJob = (type: SideJobId) =>
    dispatch({ type: 'sideJob', job: type, nowMs: Date.now() });
  const handleSleep = () => dispatch({ type: 'sleep' });
  const handleClaimTask = (taskId: string) => dispatch({ type: 'claimTask', taskId });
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
        ? `${career.current.icon} CryptoBum · Rank: ${title}\nDay ${state.day} · Net Worth: ${formatUsd(nw, 0)} (Peak: ${formatUsd(state.peakNetWorth, 0)})`
        : `${career.current.icon} КриптоБомж · Статус: ${title}\nДень ${state.day} · Капитал: ${formatUsd(nw, 0)} (Пик: ${formatUsd(state.peakNetWorth, 0)})`;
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
          ? `🚀 CryptoBum · Closed ${label} at ${formatUsdUnit(entry.price)} for ${pnlText}!`
          : `📉 CryptoBum · Took a hit on ${label} at ${formatUsdUnit(entry.price)}: ${pnlText} — rebounding next trade!`
        : isProfit
          ? `🚀 КриптоБомж · Закрыл ${label} по ${formatUsdUnit(entry.price)} в плюс ${pnlText}!`
          : `📉 КриптоБомж · Закрыл ${label} по ${formatUsdUnit(entry.price)} в минус ${pnlText} — рынок не пощадил!`;
    const res = await telegram.shareResult(text);
    if (res === 'copied') notify(I18N[state.lang].shareCopiedMsg);
  };

  const handleShareCrashBet = async (entry: CrashBetHistoryEntry) => {
    const isWin = entry.outcome === 'win';
    const text =
      state.lang === 'en'
        ? isWin
          ? `🚀 CryptoBum Crash #${entry.roundId} · Bet $${entry.stake} → cashed out at ${(entry.cashoutMult ?? 1).toFixed(2)}x (+${formatUsd(entry.pnlUsd)} net, payout ${formatUsd(entry.payout)})!`
          : `💥 CryptoBum Crash #${entry.roundId} · Bet $${entry.stake} crashed at ${(entry.crashPoint ?? 1).toFixed(2)}x (-${formatUsd(entry.stake)})!`
        : isWin
          ? `🚀 КриптоБомж Краш #${entry.roundId} · Ставка $${entry.stake} → забрал на ${(entry.cashoutMult ?? 1).toFixed(2)}x (чистыми +${formatUsd(entry.pnlUsd)}, выплата ${formatUsd(entry.payout)})!`
          : `💥 КриптоБомж Краш #${entry.roundId} · Ставка $${entry.stake} сгорела на дампе ${(entry.crashPoint ?? 1).toFixed(2)}x (-${formatUsd(entry.stake)})!`;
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
      playSfx('click');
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
        ? `Join me in CryptoBum! Use code ${state.referral.myCode} to get +$${REFERRAL_CONFIG.inviteeRewardCash} & +${REFERRAL_CONFIG.inviteeRewardFocus} energy after activation:\n${link}`
        : `Залетай в КриптоБомж! Вводи мой код ${state.referral.myCode} и забирай +$${REFERRAL_CONFIG.inviteeRewardCash} и +${REFERRAL_CONFIG.inviteeRewardFocus} энергии после активации:\n${link}`;
    const res = await telegram.shareResult(text);
    if (res === 'copied') notify(I18N[state.lang].shareCopiedMsg);
  };

  // Clan & Donate handlers
  const handleContributeClan = (amountUsd: number) =>
    dispatch({ type: 'contributeClan', amountUsd });
  const handleBuyClanUpgrade = (upgradeId: string) => {
    const res = dispatch({ type: 'buyClanUpgrade', upgradeId });
    if (res.ok) {
      social.handleSyncClanResearch(res.state.clanUpgrades);
    }
  };
  const handleResetClanResearch = () => {
    const res = dispatch({ type: 'resetClanResearch' });
    if (res.ok) {
      social.handleSyncClanResearch(res.state.clanUpgrades);
    }
  };
  const handleEquipCosmetic = (cosmeticId: string) =>
    dispatch({ type: 'equipCosmetic', cosmeticId });
  const handleEquipMessageFrame = (frameId: string) =>
    dispatch({ type: 'equipMessageFrame', frameId });
  const handleSelectAvatar = (avatar: string) => dispatch({ type: 'equipAvatar', avatar });

  const handleBuyDonateSku = async (sku: DonateSkuDef) => {
    if (busyDonateSkuId) return;
    playSfx('click');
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
          const prevSpent = stateRef.current.donate.totalStarsSpent;
          for (let attempt = 0; attempt < 5; attempt++) {
            const remote = await fetchSavedState();
            const remoteDonate = (remote?.state as { donate?: { totalStarsSpent?: number } } | undefined)?.donate;
            if (remote?.state && (Number(remoteDonate?.totalStarsSpent || 0) > prevSpent || attempt === 4)) {
              const hydrated = hydrateState({ state: remote.state as Partial<GameState>, coins: remote.coins });
              setState(hydrated.state);
              setCoins(hydrated.coins);
              persist(hydrated.state, hydrated.coins);
              if (Number(remoteDonate?.totalStarsSpent || 0) > prevSpent) {
                playSfx('win');
                notify(
                  state.lang === 'en'
                    ? 'Telegram Stars purchase credited!'
                    : 'Покупка за Telegram Stars успешно начислена!'
                );
                break;
              }
            }
            await new Promise((r) => window.setTimeout(r, 800));
          }
        } else if (payStatus === 'cancelled') {
          notify(state.lang === 'en' ? 'Payment cancelled.' : 'Оплата отменена.');
        } else if (payStatus === 'unsupported') {
          notify(
            state.lang === 'en'
              ? 'Open the game inside Telegram to pay with Telegram Stars.'
              : 'Открой игру внутри Telegram, чтобы оплатить через Stars.'
          );
        } else if (payStatus === 'failed') {
          playSfx('loss');
          notify(state.lang === 'en' ? 'Telegram Stars payment failed.' : 'Ошибка оплаты Telegram Stars.');
        }
        return;
      }

      notify(
        state.lang === 'en'
          ? `Telegram Stars payments (${sku.stars} ⭐) will go live once the bot & backend are connected.`
          : `Оплата за ${sku.stars} ⭐ заработает сразу после подключения Telegram-бота и сервера.`
      );
    } finally {
      setBusyDonateSkuId(null);
    }
  };

  const handleJumpToWhale = (coinId: CoinId) => {
    playSfx('click');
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
      dailyTournamentWins: state.dailyTournamentWins,
      loginStreak: state.loginStreak,
      lastStreakClaimDate: state.lastStreakClaimDate,
      referral: state.referral,
      donate: state.donate,
      adminRevision: state.adminRevision,
    };
    const freshCoins = createInitialCoins();
    setState(freshState);
    setCoins(freshCoins);
    persist(freshState, freshCoins);
    playSfx('win');
  };

  const openChatRouting = () => {
    playSfx('click');
    setMoreMenuOpen(false);
    setOpenNavMenu(null);
    if (social.dmUnreadCount > 0 && !state.unreadChat && !(hasClan(state) && state.unreadClanChat)) {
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
    claimableReferralCount,
    pendingClanInvitesCount: social.clanInvites.length,
    setOpenNavMenu,
    setMoreMenuOpen,
    onOpenPortfolio: () => setPortfolioOpen(true),
    onOpenDaily: () => setDailyOpen(true),
    onOpenRoadmap: () => setRoadmapOpen(true),
    onOpenSettings: () => setSettingsOpen(true),
    onOpenSupport: () => setSupportOpen(true),
    onSwitchTab: handleSwitchTab,
    onLockedFeature: handleLockedFeature,
    updateAndSave,
    playSfx,
  };

  return (
    <div className={`min-h-screen bg-[#070910] text-slate-100 ${stressShaking ? 'screen-shake' : ''}`}>
      {toast && (
        <div className="fixed top-3 left-1/2 -translate-x-1/2 z-[110] pointer-events-none max-w-[92vw]">
          <div className="px-4 py-2 rounded-xl bg-slate-900/95 border border-emerald-400/40 text-xs font-bold text-white shadow-2xl backdrop-blur-md text-center">
            {toast}
          </div>
        </div>
      )}

      {stressBannerVisible && (
        <div className="fixed top-14 left-1/2 -translate-x-1/2 z-[115] pointer-events-none max-w-[92vw] w-max">
          <div
            key={stressShakeSeq}
            className="stress-fade-banner px-4 py-2.5 rounded-xl bg-rose-950/95 border border-rose-400/70 text-xs sm:text-sm font-extrabold text-rose-100 shadow-2xl backdrop-blur-md text-center flex items-center gap-2"
          >
            <span className="shrink-0">🫨</span>
            <span>
              {state.lang === 'en'
                ? 'Your hands are shaking, you need to relieve tension (Lower your stress level)'
                : 'У вас трясутся руки, нужно снять напряжение (Понизьте уровень стресса)'}
            </span>
          </div>
        </div>
      )}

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

      <div className="max-w-6xl mx-auto px-2.5 sm:px-4 pt-1.5 sm:pt-3 safe-pb space-y-1.5 sm:space-y-3">
        <HeaderBar
          state={state}
          coins={coins}
          playerName={playerName}
          tgActive={telegram.isActive()}
          forceExpanded={false}
          unreadDmCount={social.dmUnreadCount}
          focusRegenSecLeft={focusRegenSecLeft}
          stressReliefSecLeft={stressReliefSecLeft}
          futuresDrainSecLeft={futuresDrainSecLeft}
          onOpenProfile={() => {
            playSfx('click');
            setProfileOpen(true);
          }}
          onOpenTour={() => {
            playSfx('click');
            setMoreMenuOpen(false);
            setOpenNavMenu(null);
            setTourContext(resolveTourContext(stateRef.current));
          }}
          onOpenChat={openChatRouting}
          onSleep={handleSleep}
          onOpenRoadmap={() => {
            playSfx('click');
            setRoadmapOpen(true);
          }}
          onOpenHousingShop={() => {
            playSfx('click');
            setShopJumpRequest((prev) => ({
              category: 'housing',
              seq: (prev?.seq ?? 0) + 1,
            }));
            handleSwitchTab('city', 'shop');
          }}
        />

        {/* Desktop 2-column cockpit / Mobile single column */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-2 sm:gap-3 items-start">
          <main className="lg:col-span-8 space-y-1.5 sm:space-y-3">
            <DesktopNavStrip {...navSharedProps} />

            <StreetEventBadge
              state={state}
              onOpen={() => {
                playSfx('click');
                setStreetEventOpen(true);
              }}
            />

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
                    playSfx('click');
                    setShopJumpRequest((prev) => ({
                      category,
                      seq: (prev?.seq ?? 0) + 1,
                    }));
                    handleSwitchTab('city', 'shop');
                  }}
                  onOpenStoryDiary={() => {
                    playSfx('click');
                    setManualStoryChapter(getNextUnseenStoryChapter(state));
                    setStoryModalOpen(true);
                  }}
                  onOpenDaily={() => {
                    playSfx('click');
                    setDailyOpen(true);
                  }}
                  onOpenRoadmap={() => {
                    playSfx('click');
                    setRoadmapOpen(true);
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
                            playSfx('click');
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
                          if (state.marketTradeTab !== 'p2p') playSfx('click');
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
                          if (state.marketTradeTab !== 'listing') playSfx('click');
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
                          if (state.marketTradeTab !== 'copy') playSfx('click');
                          updateAndSave((s) => ({ ...s, marketTradeTab: 'copy' }));
                        },
                      },
                    ]).map((m) => (
                      <button
                        key={m.key}
                        type="button"
                        onClick={m.onClick}
                        className={`flex items-center justify-center gap-1 py-1.5 sm:py-2 px-1.5 sm:px-2 rounded-lg sm:rounded-xl text-[11px] sm:text-xs font-extrabold transition ${
                          !m.unlocked
                            ? 'text-slate-500 bg-slate-900/50 border border-slate-800/70'
                            : m.active
                              ? 'bg-emerald-500 text-slate-950 shadow-md shadow-emerald-500/20'
                              : 'text-slate-300 bg-slate-900/70 hover:bg-slate-800/80 border border-slate-800/80'
                        }`}
                      >
                        <span>{m.icon}</span>
                        <span className="truncate">{m.label}</span>
                        {!m.unlocked && <span className="text-[10px]">🔒</span>}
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
                        playSfx('click');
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
                        playSfx('click');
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
                    />
                  )}
                </div>
              )}

              {state.activeTab === 'casino' && (
                <div className="space-y-1.5 sm:space-y-2.5">
                  {/* 1-tap Casino Game Switcher (5 Games) */}
                  <div className="grid grid-cols-5 gap-1 rounded-xl sm:rounded-2xl bg-[#0c101b]/95 border border-slate-800/80 p-1 sm:p-1.5">
                    {([
                      {
                        key: 'slots' as const,
                        icon: '🎰',
                        label: state.lang === 'en' ? 'Slots' : 'Слоты',
                        dot: null as string | null,
                      },
                      {
                        key: 'crash' as const,
                        icon: '🚀',
                        label: state.lang === 'en' ? 'Crash' : 'Краш',
                        dot: state.crashBet ? 'bg-emerald-400' : null,
                      },
                      {
                        key: 'mines' as const,
                        icon: '💣',
                        label: state.lang === 'en' ? 'Mines' : 'Мины',
                        dot: state.activeMines ? 'bg-amber-400' : null,
                      },
                      {
                        key: 'dice' as const,
                        icon: '🎲',
                        label: state.lang === 'en' ? 'Dice' : 'Кубик',
                        dot: null as string | null,
                      },
                      {
                        key: 'wheel' as const,
                        icon: '🎡',
                        label: state.lang === 'en' ? 'Wheel' : 'Колесо',
                        dot: null as string | null,
                      },
                    ]).map((g) => {
                      const active = state.casinoMode === g.key;
                      return (
                        <button
                          key={g.key}
                          type="button"
                          onClick={() => {
                            if (state.casinoMode !== g.key) {
                              playSfx('click');
                              updateAndSave((s) => ({ ...s, casinoMode: g.key }));
                            }
                          }}
                          className={`relative flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1 py-1.5 sm:py-2 px-1 sm:px-2 rounded-lg sm:rounded-xl text-[10px] sm:text-xs font-extrabold transition ${
                            active
                              ? 'bg-emerald-500 text-slate-950 shadow-md shadow-emerald-500/20'
                              : 'text-slate-300 bg-slate-900/70 hover:bg-slate-800/80 border border-slate-800/80'
                          }`}
                        >
                          <span className="text-sm sm:text-base leading-none">{g.icon}</span>
                          <span className="truncate max-w-full">{g.label}</span>
                          {g.dot && !active && (
                            <span className={`absolute top-1 right-1 w-1.5 h-1.5 rounded-full ${g.dot}`} />
                          )}
                        </button>
                      );
                    })}
                  </div>

                  <CasinoPanel
                    state={state}
                    reels={casino.reels}
                    reelWin={casino.reelWin}
                    crashRound={casino.crashRound}
                    lastMinesReveal={casino.lastMinesReveal}
                    lastDiceRoll={casino.lastDiceRoll}
                    diceHistory={casino.diceHistory}
                    diceFace={casino.diceFace}
                    diceRolling={casino.diceRolling}
                    wheelRotationDeg={casino.wheelRotationDeg}
                    wheelSelectedSector={casino.wheelSelectedSector}
                    wheelResult={casino.wheelResult}
                    onSetBet={(amt) => {
                      playSfx('click');
                      updateAndSave((s) => ({ ...s, bet: amt, crashBetAmount: Math.min(100, amt) }));
                    }}
                    onSpinSlots={casino.handleSpinSlots}
                    onSetCrashBetAmount={(amt) => {
                      if (
                        casino.crashRound.phase !== 'betting' ||
                        state.crashBet?.roundId === casino.crashRound.roundId
                      ) {
                        return;
                      }
                      updateAndSave((s) => ({ ...s, crashBetAmount: Math.max(1, Math.min(100, amt)) }));
                    }}
                    onCrashAction={casino.handleCrashAction}
                    onShareCrashBet={handleShareCrashBet}
                    onStartMines={casino.handleStartMines}
                    onPickMine={casino.handlePickMine}
                    onCashoutMines={casino.handleCashoutMines}
                    onRollDice={casino.handleRollDice}
                    onSelectWheelSector={casino.handleSelectWheelSector}
                    onSpinWheel={casino.handleSpinWheel}
                  />
                </div>
              )}

              {state.activeTab === 'city' && (
                <div className="space-y-2 sm:space-y-2.5">
                  {/* 1-tap City Mode Switcher */}
                  <div className="grid grid-cols-3 gap-1.5 rounded-2xl bg-[#0c101b]/95 border border-slate-800/80 p-1.5">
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
                        className={`flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-xl text-xs font-extrabold transition ${
                          !m.unlocked
                            ? 'text-slate-500 bg-slate-900/50 border border-slate-800/70'
                            : m.active
                              ? 'bg-emerald-500 text-slate-950 shadow-md shadow-emerald-500/20'
                              : 'text-slate-300 bg-slate-900/70 hover:bg-slate-800/80 border border-slate-800/80'
                        }`}
                      >
                        <span>{m.icon}</span>
                        <span className="truncate">{m.label}</span>
                        {!m.unlocked && <span className="text-[10px]">🔒</span>}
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
                    />
                  ) : state.citySubtab === 'jobs' ? (
                    <JobsPanel
                      state={state}
                      coins={coins}
                      nowMs={nowMs}
                      onSideJob={handleSideJob}
                    />
                  ) : (
                    <MoneyPanel
                      state={state}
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

              {state.activeTab === 'social' && (
                <SocialPanel
                  state={state}
                  coins={coins}
                  playerName={playerName}
                  nowMs={nowMs}
                  liveTop={social.liveTop}
                  liveClans={social.liveClans}
                  onSetSubtab={(sub: SocialSubtab) => {
                    playSfx('click');
                    updateAndSave((s) => ({ ...s, socialSubtab: sub }));
                  }}
                  onShare={handleShareProfile}
                  onEquipCosmetic={handleEquipCosmetic}
                  onEquipMessageFrame={handleEquipMessageFrame}
                  onInspectPlayer={social.handleInspectPlayer}
                />
              )}

              {state.activeTab === 'clans' && (
                <ClanPanel
                  state={state}
                  coins={coins}
                  playerName={playerName}
                  nowMs={nowMs}
                  clanView={state.clanSubtab || (hasClan(state) ? 'hq' : 'browse')}
                  onSetClanView={(view) => updateAndSave((s) => ({ ...s, clanSubtab: view }))}
                  liveClans={social.liveClans}
                  liveRoster={social.liveClanRoster}
                  clanCapacityInfo={social.clanCapacityInfo}
                  clanInvites={social.clanInvites}
                  creatingClan={social.creatingClan}
                  joiningTag={social.joiningClanTag}
                  onJoinSyndicate={social.handleJoinSyndicate}
                  onLeaveSyndicate={social.handleLeaveSyndicate}
                  onCreateSyndicate={social.handleCreateCustomSyndicate}
                  onContributeClan={handleContributeClan}
                  onBuyClanUpgrade={handleBuyClanUpgrade}
                  onResetClanResearch={handleResetClanResearch}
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
              </Suspense>
            </LazyErrorBoundary>
          </main>

          <div className="lg:col-span-4">
            <PortfolioSidebar
              state={state}
              coins={coins}
              unreadDmCount={social.dmUnreadCount}
              onOpenChat={() => {
                playSfx('click');
                if (social.dmUnreadCount > 0 && !state.unreadChat) {
                  social.setActiveDmPeer(null);
                  social.setChatChannel('dm');
                } else {
                  social.setChatChannel('global');
                }
                setChatOpen(true);
              }}
            />
          </div>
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
        {!state.tutorialDone && state.activeTab === 'market' && !storyModalOpen && (
          <TutorialModal
            state={state}
            onQuickFirstBuy={handleQuickFirstBuy}
            onAdvance={() => {
              playSfx('click');
              if (state.tutorialStep >= TUTORIAL_STEPS - 1) {
                updateAndSave((s) => ({ ...s, tutorialDone: true, tutorialStep: TUTORIAL_STEPS }));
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
            onBack={() => {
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
            onSkip={() => {
              playSfx('click');
              updateAndSave((s) => ({ ...s, tutorialDone: true, tutorialStep: TUTORIAL_STEPS }));
            }}
          />
        )}

        {storyModalOpen && (
          <StoryModal
            open={storyModalOpen}
            state={state}
            initialChapter={manualStoryChapter}
            onMarkSeen={handleMarkStorySeen}
            onFinishToMarket={(storyId) => {
              handleMarkStorySeen(storyId);
              playSfx('click');
              setStoryModalOpen(false);
              setManualStoryChapter(null);
              updateAndSave((s) => ({
                ...s,
                storySeenIds: s.storySeenIds.includes(storyId)
                  ? s.storySeenIds
                  : [...s.storySeenIds, storyId],
                activeTab: 'market',
                marketTradeTab: 'spot',
              }));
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
          <TabTour
            state={state}
            contextId={tourContext}
            onOpenFullHelp={() => {
              playSfx('click');
              setTourContext(null);
              setHelpOpen(true);
            }}
            onClose={() => {
              playSfx('click');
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
            onClose={() => setProfileOpen(false)}
            onSelectAvatar={handleSelectAvatar}
            onToggleProfileHidden={() => {
              const next = !state.profileHidden;
              playSfx('click');
              updateAndSave((s) => ({ ...s, profileHidden: next }));
              queueSync(buildSyncPayload({ ...stateRef.current, profileHidden: next }, coinsRef.current), true);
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
            isAdmin={social.sessionReady && getIsAdmin()}
            onClose={() => setSettingsOpen(false)}
            onToggleSound={() => {
              const next = !state.soundEnabled;
              updateAndSave((s) => ({ ...s, soundEnabled: next }));
              if (next) soundFx.play('win', true);
              notify(next ? t.soundOnMsg : t.soundOffMsg);
            }}
            onToggleLang={() => {
              playSfx('click');
              updateAndSave((s) => ({ ...s, lang: s.lang === 'ru' ? 'en' : 'ru' }));
            }}
            onOpenHelp={() => {
              playSfx('click');
              setSettingsOpen(false);
              setHelpOpen(true);
            }}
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
            onOpenAdmin={() => {
              playSfx('click');
              setSettingsOpen(false);
              setAdminOpen(true);
            }}
            onResetLocalTest={() => {
              const fresh = { ...createInitialState(), lang: state.lang };
              const freshCoins = createInitialCoins();
              stateRef.current = fresh;
              coinsRef.current = freshCoins;
              setState(fresh);
              setCoins(freshCoins);
              persist(fresh, freshCoins);
              setSettingsOpen(false);
              playSfx('win');
              notify(
                state.lang === 'en'
                  ? 'Local save reset to Day 1'
                  : 'Локальный прогресс сброшен до Дня 1'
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
            onSubmitted={() => playSfx('win')}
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
              setState(hydrated.state);
              if (opts?.resetAccount) {
                setCoins(hydrated.coins);
              }
              persist(hydrated.state, opts?.resetAccount ? hydrated.coins : coinsRef.current);
              playSfx('win');
            }}
          />
        )}

        {helpOpen && (
          <HelpModal
            open={helpOpen}
            lang={state.lang}
            onClose={() => setHelpOpen(false)}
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

        {dailyOpen && (
          <DailyTasksModal
            open={dailyOpen}
            state={state}
            onClose={() => setDailyOpen(false)}
            onClaimTask={handleClaimTask}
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
                playSfx('click');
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
            onInspectPlayer={social.handleInspectPlayer}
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

        {social.actionSheetTarget && (
          <PlayerActionModal
            open={Boolean(social.actionSheetTarget)}
            lang={state.lang}
            target={social.actionSheetTarget}
            canInviteToClan={canInviteToClan && !social.actionSheetTarget.tag}
            onInviteToClan={() => {
              const target = social.actionSheetTarget;
              social.setActionSheetTarget(null);
              if (target) void social.handleInviteToClan({ id: target.id, nick: target.nick });
            }}
            onOpenProfile={social.handleActionOpenProfile}
            onOpenDm={social.handleActionOpenDm}
            onClose={() => social.setActionSheetTarget(null)}
          />
        )}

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
            onInviteToClan={(player) => {
              void social.handleInviteToClan(player);
            }}
            onMessagePlayer={social.handleOpenDmWithPeer}
            onClose={() => social.setInspectedTarget(null)}
          />
        )}

        {portfolioOpen && (
          <MobilePortfolioModal
            open={portfolioOpen}
            state={state}
            coins={coins}
            onClose={() => setPortfolioOpen(false)}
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
        </Suspense>

        {energyWarningSecLeft > 0 && state.futuresPos && state.focus <= 0 && !state.gameOverReason && (
          <EnergyDepletionModal
            state={state}
            coins={coins}
            secLeft={energyWarningSecLeft}
            onBuyConsumable={(id) => {
              const res = dispatch({ type: 'buyConsumable', id });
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
      </LazyErrorBoundary>
    </div>
  );
}
