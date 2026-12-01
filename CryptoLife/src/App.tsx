import React, { useCallback, useEffect, useRef, useState } from 'react';
import { applyCommand, type CommandResult, type DiceRollData, type GameCommand } from './core/commands';
import { BALANCE, WHEEL_SEGMENTS } from './core/balance';
import { logEvent } from './core/eventLog';
import { createCounterRng } from './core/rng';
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
import { PRICE_HISTORY_LIMIT, PRICE_TICK_MS, rollStreetEvent, stepPrices } from './core/world';
import { getListingRoundState } from './core/listing';
import { computeCopySessionState } from './core/copytrade';
import {
  TrendingUp,
  Dices,
  Dice5,
  Bomb,
  Disc,
  Handshake,
  ShoppingBag,
  Banknote,
  Building2,
  Trophy,
  LayoutGrid,
  Wallet,
  Target,
  Compass,
  Settings,
  Shield,
  Star,
  Link2,
  Rocket,
  Users,
  ShieldCheck,
  ListOrdered,
  History,
  Lock,
  X,
} from 'lucide-react';
import {
  ACHIEVEMENTS,
  BANKRUPTCY_DEBT_LIMIT,
  CAREER_TIERS,
  CLOUD_KEY,
  DAILY_TASKS,
  DAY_SECONDS,
  I18N,
  LEAGUES,
  NEWS_ITEMS,
  NEWS_INTERVAL_SEC,
  STORAGE_KEY,
  STREET_EVENT_DURATION_SEC,
  TUTORIAL_CONTENT,
  TUTORIAL_STEPS,
} from './data/gameData';
import type {
  CasinoMode,
  ChartStyle,
  ChatMessage,
  CitySubtab,
  Coin,
  CoinId,
  CopyTraderProfile,
  CrashBetHistoryEntry,
  CrashRoundState,
  CustomSyndicate,
  DiceFace,
  FeatureUnlockId,
  GameState,
  MarketTradeTab,
  OptionDirection,
  OptionDurationSec,
  SeasonMedal,
  SocialSubtab,
  SpotSide,
  TabId,
  TradeHistoryEntry,
  WheelSectorId,
} from './types/game';
import {
  canClaimStreakToday,
  createCrashRound,
  createInitialCoins,
  createInitialState,
  formatCoinQty,
  formatDurationHhMmSs,
  formatShortTime,
  formatUsd,
  formatUsdUnit,
  getCareerProgress,
  getClanLevelProgress,
  getFuturesPnl,
  getLeagueProgress,
  getNetWorth,
  getPlayerClanRole,
  getPlayerSyndicateInfo,
  getSeasonClockState,
  getSeasonLeaderboard,
  getSeasonPoints,
  getShopBonuses,
  getSpotFeeRate,
  getStatusModifiers,
  getSyndicateLeaderboard,
  getTodayDateKey,
  getTournamentBonusMult,
  getUpdatedAvgEntry,
  getUtcDateKey,
  getWeeklyUpkeep,
  getWhaleWaveState,
  hasClan,
  isUserOrderFillable,
  SLOT_SYMBOLS,
  stepCrashRound,
} from './utils/gameEngine';
import { soundFx, type SoundKind } from './utils/soundFx';
import { telegram } from './utils/telegram';
import {
  auth,
  bindReferralRemote,
  createClanRemote,
  createStarsInvoice,
  fetchChatMessages,
  fetchClanRoster,
  fetchClans,
  fetchDmMessages,
  fetchDmThreads,
  fetchCopyTraders,
  fetchLeaderboard,
  fetchPlayerProfile,
  fetchReferralStatus,
  fetchSavedState,
  getAuthUserId,
  getIsAdmin,
  getServerReferralCode,
  hasSession,
  joinClanRemote,
  leaveClanRemote,
  queueSync,
  sendChatMessage,
  sendDirectMessage,
  type DmPeer,
  type DmThread,
  type LeaderRow,
  type PublicPlayerProfile,
  type RemoteChatMessage,
  type RemoteClan,
  type RemoteClanMember,
  type RemoteDirectMessage,
  type SyncPayload,
} from './utils/api';
import type { DonateSkuDef } from './core/donate';
import {
  buildBundle,
  hydrateFromRaw,
  hydrateState,
  isSavingFrozen,
  loadGame,
  parseSave,
  type LoadedGame,
} from './core/save';
import { HeaderBar } from './components/HeaderBar';
import { MarketPanel } from './components/MarketPanel';
import { ListingPanel } from './components/ListingPanel';
import { CopyTradePanel } from './components/CopyTradePanel';
import { CasinoPanel } from './components/CasinoPanel';
import { P2PPanel, type P2PSubtab } from './components/P2PPanel';
import { ShopPanel } from './components/ShopPanel';
import { MoneyPanel } from './components/MoneyPanel';
import { DonatePanel } from './components/DonatePanel';
import { ReferralPanel } from './components/ReferralPanel';
import { SocialPanel } from './components/SocialPanel';
import { PlayerProfileModal } from './components/PlayerProfileModal';
import { ClanPanel } from './components/ClanPanel';
import { PortfolioSidebar } from './components/PortfolioSidebar';
import { AdminPanelModal } from './components/AdminPanelModal';
import { StreetEventBadge, StreetEventSheet } from './components/StreetEventBanner';
import {
  ChatModal,
  DailyTasksModal,
  FeatureUnlockModal,
  GameOverModal,
  HelpModal,
  MobilePortfolioModal,
  PlayerActionModal,
  ProfileCardModal,
  RoadmapModal,
  SettingsModal,
  SleepOverlay,
  TabTour,
  TutorialModal,
  WorkShiftOverlay,
  type PlayerActionTarget,
} from './components/Modals';

// The cloud snapshot is for recovery only; client values never create leaderboard scores.
function buildSyncPayload(s: GameState, c: Coin[]): SyncPayload {
  return {
    state: s,
    coins: c.map((x) => ({
      id: x.id,
      price: x.price,
      prevPrice: x.prevPrice,
      history: x.history.slice(-PRICE_HISTORY_LIMIT),
    })),
  };
}

function formatRemoteChatMessage(m: RemoteChatMessage): ChatMessage {
  const d = new Date(m.createdAt);
  const hh = Number.isNaN(d.getTime()) ? '00' : String(d.getHours()).padStart(2, '0');
  const mm = Number.isNaN(d.getTime()) ? '00' : String(d.getMinutes()).padStart(2, '0');
  return {
    id: m.id,
    userId: m.userId,
    sender: m.sender,
    avatar: m.avatar,
    role: m.role,
    text: m.text,
    time: `${hh}:${mm}`,
    isSelf: m.isSelf,
  };
}

function mergeRemoteChatList(prev: ChatMessage[], remote: RemoteChatMessage[]): ChatMessage[] {
  const mapped = remote.map(formatRemoteChatMessage);
  const seen = new Set(mapped.map((m) => m.id));
  const pendingOptimistic = prev.filter((m) => {
    if (!m.id.startsWith('tmp_')) return false;
    // Drop optimistic placeholder once a matching server message has arrived
    return !mapped.some((rm) => rm.sender === m.sender && rm.text === m.text);
  });
  const combined = [...mapped];
  for (const opt of pendingOptimistic) {
    if (!seen.has(opt.id)) {
      seen.add(opt.id);
      combined.push(opt);
    }
  }
  return combined.slice(-40);
}

function evaluateAchievements(
  s: GameState,
  coins: Coin[],
  playerName = 'CryptoBum',
  nowMs = Date.now()
): GameState {
  let changed = false;
  const nextUpgrades = { ...s.upgrades };
  ACHIEVEMENTS.forEach((ach) => {
    const key = `ach_${ach.id}`;
    if (!nextUpgrades[key] && ach.check(s, coins)) {
      nextUpgrades[key] = true;
      changed = true;
    }
  });
  let nextState = changed ? { ...s, upgrades: nextUpgrades } : s;

  const nw = getNetWorth(nextState, coins);
  const newlyReached = CAREER_TIERS.filter(
    (tier) => nw >= tier.minNetWorth && !nextState.claimedCareerTierIds.includes(tier.id)
  );
  if (newlyReached.length > 0) {
    const bonusSum = newlyReached.reduce((sum, tr) => sum + tr.bonusCash, 0);
    nextState = {
      ...nextState,
      balance: Number((nextState.balance + bonusSum).toFixed(2)),
      claimedCareerTierIds: [
        ...nextState.claimedCareerTierIds,
        ...newlyReached.map((tr) => tr.id),
      ],
    };
  }

  // Unlock League Cosmetics & track peak season points
  const seasonPts = getSeasonPoints(nextState, nw);
  const nextCosmetics = [...nextState.unlockedCosmetics];
  let cosChanged = false;
  LEAGUES.forEach((lg) => {
    if (seasonPts >= lg.minSeasonPoints && lg.cosmeticId && !nextCosmetics.includes(lg.cosmeticId)) {
      nextCosmetics.push(lg.cosmeticId);
      cosChanged = true;
    }
  });
  if (cosChanged || seasonPts > nextState.seasonPeakPoints) {
    nextState = {
      ...nextState,
      unlockedCosmetics: nextCosmetics,
      seasonPeakPoints: Math.max(nextState.seasonPeakPoints, seasonPts),
    };
  }

  // Automatic Season Rollover (21-day cycle)
  const seasonClock = getSeasonClockState(nowMs);
  if (seasonClock.seasonNumber > nextState.activeSeasonNumber) {
    const finalBoard = getSeasonLeaderboard(nextState, nw, playerName, nowMs - 1000);
    const rank = Math.max(1, finalBoard.findIndex((r) => r.isPlayer) + 1);
    const league = getLeagueProgress(seasonPts).current;
    const endedNum = nextState.activeSeasonNumber;
    const medalIcon = rank === 1 ? '🥇' : rank <= 3 ? '🥈' : league.icon;
    const newMedal: SeasonMedal = {
      id: `medal_s${endedNum}`,
      season: endedNum,
      rank,
      leagueId: league.id,
      icon: medalIcon,
      ruTitle:
        rank === 1
          ? `Чемпион Сезона #${endedNum}`
          : rank <= 3
            ? `Призёр Сезона #${endedNum}`
            : `Участник Сезона #${endedNum}`,
      enTitle:
        rank === 1
          ? `Season #${endedNum} Champion`
          : rank <= 3
            ? `Season #${endedNum} Top 3`
            : `Season #${endedNum} Finisher`,
      points: seasonPts,
      earnedAt: getTodayDateKey(new Date(nowMs)),
    };
    const updatedCosmetics = [...nextState.unlockedCosmetics];
    if (rank === 1 && !updatedCosmetics.includes('cos_legend')) updatedCosmetics.push('cos_legend');
    else if (rank <= 3 && !updatedCosmetics.includes('cos_gold')) updatedCosmetics.push('cos_gold');

    nextState = {
      ...nextState,
      balance: Number((nextState.balance + league.endCashReward).toFixed(2)),
      seasonMedals: [newMedal, ...nextState.seasonMedals].slice(0, 20),
      unlockedCosmetics: updatedCosmetics,
      activeSeasonNumber: seasonClock.seasonNumber,
      seasonStartNetWorth: nw,
      seasonBonusPoints: 0,
      seasonPeakPoints: 0,
    };
  }

  // Daily UTC Syndicate Tournament Rollover
  const utcToday = getUtcDateKey(nowMs);
  if (utcToday !== nextState.dailyTournamentDate) {
    if (hasClan(nextState)) {
      const synBoard = getSyndicateLeaderboard(nextState, nowMs - 1000);
      const synRank = Math.max(1, synBoard.findIndex((r) => r.isPlayerSyndicate) + 1);
      const participated = Math.abs(nextState.dailyTournamentPnl) > 0;
      const dailyPrize = participated ? (synRank === 1 ? 120 : synRank === 2 ? 75 : synRank === 3 ? 40 : 0) : 0;
      nextState = {
        ...nextState,
        balance: Number((nextState.balance + dailyPrize).toFixed(2)),
        dailyTournamentDate: utcToday,
        dailyTournamentPnl: 0,
        dailyTournamentWins: nextState.dailyTournamentWins + (participated && synRank === 1 ? 1 : 0),
      };
    } else {
      nextState = {
        ...nextState,
        dailyTournamentDate: utcToday,
        dailyTournamentPnl: 0,
      };
    }
  }

  return nextState;
}

export default function App() {
  const initialData = useRef<LoadedGame | null>(null);
  if (!initialData.current) {
    initialData.current = loadGame();
  }

  const [state, setState] = useState<GameState>(initialData.current.state);
  const [coins, setCoins] = useState<Coin[]>(initialData.current.coins);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [crashRound, setCrashRound] = useState<CrashRoundState>(() =>
    createCrashRound(Math.floor(Date.now() / 15000), Date.now())
  );
  const [reels, setReels] = useState<[string, string, string]>(['🍒', '🍋', '💎']);
  const [reelWin, setReelWin] = useState(false);
  const [lastMinesReveal, setLastMinesReveal] = useState<{
    mines: number[];
    explodedIdx: number | null;
    won: boolean;
  } | null>(null);
  const [lastDiceRoll, setLastDiceRoll] = useState<DiceRollData | null>(null);
  const [diceHistory, setDiceHistory] = useState<DiceRollData[]>([]);
  const [diceRotation, setDiceRotation] = useState<{ x: number; y: number }>({ x: -18, y: 26 });
  const [diceRolling, setDiceRolling] = useState(false);
  const [wheelRotationDeg, setWheelRotationDeg] = useState(0);
  const [wheelSelectedSector, setWheelSelectedSector] = useState<WheelSectorId>('bull');
  const [wheelResult, setWheelResult] = useState<{
    landedSector: WheelSectorId;
    won: boolean;
    mult: number;
    payout: number;
  } | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [dailyOpen, setDailyOpen] = useState(false);
  const [roadmapOpen, setRoadmapOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatChannel, setChatChannel] = useState<'global' | 'clan' | 'dm'>('global');
  const [dmThreads, setDmThreads] = useState<DmThread[]>([]);
  const [dmUnreadCount, setDmUnreadCount] = useState(0);
  const [activeDmPeer, setActiveDmPeer] = useState<DmPeer | null>(null);
  const [dmMessages, setDmMessages] = useState<RemoteDirectMessage[]>([]);
  const [dmLoading, setDmLoading] = useState(false);
  const [portfolioOpen, setPortfolioOpen] = useState(false);
  const [streetEventOpen, setStreetEventOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [openNavMenu, setOpenNavMenu] = useState<'market' | 'p2p' | 'city' | 'casino' | null>(null);
  const [p2pSubtab, setP2PSubtab] = useState<P2PSubtab>('deals');
  const [busyDonateSkuId, setBusyDonateSkuId] = useState<string | null>(null);
  const [liveTop, setLiveTop] = useState<LeaderRow[] | null>(null);
  const [liveCopyTraders, setLiveCopyTraders] = useState<CopyTraderProfile[] | null>(null);
  const [liveClans, setLiveClans] = useState<RemoteClan[] | null>(null);
  const [liveClanRoster, setLiveClanRoster] = useState<RemoteClanMember[] | null>(null);
  const [creatingClan, setCreatingClan] = useState(false);
  const [joiningClanTag, setJoiningClanTag] = useState<string | null>(null);
  const [sessionReady, setSessionReady] = useState(false);
  const [actionSheetTarget, setActionSheetTarget] = useState<PlayerActionTarget | null>(null);
  const [inspectedTarget, setInspectedTarget] = useState<{
    id: string;
    nick: string;
    avatar: string;
  } | null>(null);
  const [inspectedProfile, setInspectedProfile] = useState<PublicPlayerProfile | null>(null);
  const [inspectedLoading, setInspectedLoading] = useState(false);
  const [inspectedError, setInspectedError] = useState(false);
  const [floaters, setFloaters] = useState<
    Array<{ id: number; text: string; tone: 'emerald' | 'rose' | 'amber' | 'sky'; xPct: number }>
  >([]);

  const stateRef = useRef(state);
  const coinsRef = useRef(coins);
  const crashRef = useRef(crashRound);
  const modalOpenRef = useRef({
    portfolioOpen,
    chatOpen,
    profileOpen,
    actionSheetOpen: Boolean(actionSheetTarget),
    inspectedOpen: Boolean(inspectedTarget),
    settingsOpen,
    dailyOpen,
    roadmapOpen,
    helpOpen,
    streetEventOpen,
    moreMenuOpen,
    navMenuOpen: openNavMenu !== null,
  });
  const toastTimerRef = useRef<number | null>(null);
  const floaterSeqRef = useRef(1);
  const lastAnnouncedUnlockRef = useRef<FeatureUnlockId | null>(null);
  const slotIntervalRef = useRef<number | null>(null);
  const slotTimeoutRef = useRef<number | null>(null);
  const diceTimeoutRef = useRef<number | null>(null);
  const wheelTimeoutRef = useRef<number | null>(null);
  const lastCrashTickStepRef = useRef(0);
  const lastCrashPhaseRef = useRef(crashRound.phase);
  const simSubTickRef = useRef(0);
  const lastSeenServerChatIdRef = useRef<{ global: string | null; clan: string | null }>({
    global: null,
    clan: null,
  });
  const prevDmUnreadMapRef = useRef<Map<string, number> | null>(null);
  const lastSeenDmMsgIdRef = useRef<Record<string, string>>({});
  const activeDmPeerIdRef = useRef<string | null>(null);
  activeDmPeerIdRef.current = activeDmPeer?.id ?? null;
  const chatChannelRef = useRef(chatChannel);
  chatChannelRef.current = chatChannel;

  stateRef.current = state;
  coinsRef.current = coins;
  crashRef.current = crashRound;
  modalOpenRef.current = {
    portfolioOpen,
    chatOpen,
    profileOpen,
    actionSheetOpen: Boolean(actionSheetTarget),
    inspectedOpen: Boolean(inspectedTarget),
    settingsOpen,
    dailyOpen,
    roadmapOpen,
    helpOpen,
    streetEventOpen,
    moreMenuOpen,
    navMenuOpen: openNavMenu !== null,
  };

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

  // Telegram Init & CloudStorage Hydration
  useEffect(() => {
    telegram.init(() => {
      const mOpen = modalOpenRef.current;
      if (mOpen.inspectedOpen) setInspectedTarget(null);
      else if (mOpen.actionSheetOpen) setActionSheetTarget(null);
      else if (mOpen.navMenuOpen) setOpenNavMenu(null);
      else if (mOpen.moreMenuOpen) setMoreMenuOpen(false);
      else if (mOpen.streetEventOpen) setStreetEventOpen(false);
      else if (mOpen.dailyOpen) setDailyOpen(false);
      else if (mOpen.roadmapOpen) setRoadmapOpen(false);
      else if (mOpen.settingsOpen) setSettingsOpen(false);
      else if (mOpen.profileOpen) setProfileOpen(false);
      else if (mOpen.portfolioOpen) setPortfolioOpen(false);
      else if (mOpen.chatOpen) setChatOpen(false);
      else if (mOpen.helpOpen) setHelpOpen(false);
      else if (stateRef.current.activeTab !== 'market') {
        setState((prev) => ({ ...prev, activeTab: 'market' }));
      }
    });

    const cloudPromise = telegram.loadCloud(CLOUD_KEY).then((cloudRaw) => {
      if (cloudRaw) {
        try {
          const localRaw = localStorage.getItem(STORAGE_KEY);
          if (!localRaw) {
            const hydrated = hydrateFromRaw(cloudRaw);
            if (hydrated) {
              setState(hydrated.state);
              setCoins(hydrated.coins);
            }
          }
        } catch {
          // Ignore invalid cloud snapshot
        }
      }
    });

    let authCancelled = false;
    void (async () => {
      // Authenticate immediately in parallel with Telegram CloudStorage lookup, retrying on transient cold-start/network errors.
      const retryDelays = [0, 1500, 3000, 5000, 8000];
      let authenticated = hasSession();
      for (let i = 0; i < retryDelays.length && !authenticated && !authCancelled; i++) {
        if (retryDelays[i] > 0) {
          await new Promise((r) => window.setTimeout(r, retryDelays[i]));
          if (authCancelled) return;
        }
        authenticated = await auth(telegram.getInitData(), telegram.getUserInfo()?.displayName);
      }
      if (authCancelled || (!authenticated && !hasSession())) return;
      setSessionReady(true);

      const season = getSeasonClockState(Date.now()).seasonNumber;
      const serverRefCode = getServerReferralCode();
      void fetchLeaderboard(season, 25).then((initialTop) => {
        if (!authCancelled && initialTop) setLiveTop(initialTop);
      });
      const [remote] = await Promise.all([fetchSavedState(), cloudPromise]);
      if (authCancelled) return;

      let localSavedAtMs = 0;
      try {
        const localRaw = localStorage.getItem(STORAGE_KEY);
        if (localRaw) localSavedAtMs = Number(parseSave(localRaw).bundle?.savedAtMs) || 0;
      } catch {
        localSavedAtMs = 0;
      }

      const remoteSavedAtMs = remote ? Date.parse(remote.updated_at) || 0 : 0;
      const remoteAdminRev = Math.floor(
        Number((remote?.state as Record<string, unknown> | undefined)?.adminRevision) || 0
      );
      const localAdminRev = Math.floor(Number(stateRef.current.adminRevision) || 0);
      if (remote && (remoteSavedAtMs > localSavedAtMs || remoteAdminRev > localAdminRev)) {
        const remoteParsed = parseSave(
          JSON.stringify({
            version: (remote as { version?: number }).version,
            state: remote.state,
            coins: remote.coins,
          })
        );
        if (!remoteParsed.bundle) return;
        const hydrated = hydrateState(remoteParsed.bundle);
        const syncedState =
          serverRefCode && hydrated.state.referral.myCode !== serverRefCode
            ? { ...hydrated.state, referral: { ...hydrated.state.referral, myCode: serverRefCode } }
            : hydrated.state;
        setState(syncedState);
        setCoins(hydrated.coins);
        persist(syncedState, hydrated.coins);
      } else {
        if (serverRefCode && stateRef.current.referral.myCode !== serverRefCode) {
          updateAndSave((s) => ({
            ...s,
            referral: { ...s.referral, myCode: serverRefCode },
          }));
        } else {
          queueSync(buildSyncPayload(stateRef.current, coinsRef.current));
        }
      }

      if (stateRef.current.referral.referredByCode) {
        void bindReferralRemote(stateRef.current.referral.referredByCode);
      }
    })();

    const unlockAudio = () => soundFx.ensureContext();
    document.addEventListener('pointerdown', unlockAudio, { once: true });
    return () => {
      authCancelled = true;
      telegram.cleanup();
      if (slotIntervalRef.current) window.clearInterval(slotIntervalRef.current);
      if (slotTimeoutRef.current) window.clearTimeout(slotTimeoutRef.current);
      if (diceTimeoutRef.current) window.clearTimeout(diceTimeoutRef.current);
      if (wheelTimeoutRef.current) window.clearTimeout(wheelTimeoutRef.current);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Синхронизация реальных приглашённых друзей из Supabase при открытии вкладки «Рефералы».
  useEffect(() => {
    if (state.activeTab !== 'referral' || !sessionReady || !hasSession()) return;
    let cancelled = false;
    void fetchReferralStatus().then((remoteInvitees) => {
      if (cancelled || !remoteInvitees || remoteInvitees.length === 0) return;
      updateAndSave((prev) => {
        const localById = new Map(prev.referral.invitees.map((i) => [i.id, i]));
        const merged = remoteInvitees.map((ri) => {
          const existing = localById.get(ri.id);
          const isQualified = ri.qualified || Boolean(existing?.qualified);
          return {
            id: ri.id,
            nick: ri.nick,
            avatar: ri.avatar,
            joinedAtMs: ri.joinedAtMs,
            tradesCount: isQualified ? Math.max(3, existing?.tradesCount ?? 3) : (existing?.tradesCount ?? 0),
            day: isQualified ? Math.max(2, existing?.day ?? 2) : (existing?.day ?? 1),
            netWorth: isQualified ? Math.max(150, existing?.netWorth ?? 150) : (existing?.netWorth ?? 100),
            qualified: isQualified,
            rewardClaimed: Boolean(existing?.rewardClaimed) || ri.rewardClaimed,
          };
        });
        const remoteIds = new Set(merged.map((m) => m.id));
        const localOnly = prev.referral.invitees.filter((i) => !remoteIds.has(i.id));
        return {
          ...prev,
          referral: {
            ...prev.referral,
            invitees: [...merged, ...localOnly],
          },
        };
      });
    });
    return () => {
      cancelled = true;
    };
  }, [state.activeTab, sessionReady]); // eslint-disable-line react-hooks/exhaustive-deps

  // Реальный лидерборд и пул трейдеров для копитрейдинга.
  useEffect(() => {
    const viewingTop = state.activeTab === 'social' && state.socialSubtab === 'top';
    const viewingCopy = state.activeTab === 'market' && state.marketTradeTab === 'copy';
    if (!sessionReady || (!viewingTop && !viewingCopy)) return;
    let cancelled = false;
    const load = async () => {
      const season = getSeasonClockState(Date.now()).seasonNumber;
      const [rows, traders] = await Promise.all([
        fetchLeaderboard(season, 25),
        viewingCopy ? fetchCopyTraders(season, 12) : Promise.resolve(null),
      ]);
      if (!cancelled && rows) setLiveTop(rows);
      if (!cancelled && traders) setLiveCopyTraders(traders);
    };
    void load();
    const id = window.setInterval(load, 15000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [state.activeTab, state.socialSubtab, state.marketTradeTab, sessionReady]);

  // Живой список кланов, созданных реальными игроками.
  useEffect(() => {
    const viewingClans =
      state.activeTab === 'clans' || (state.activeTab === 'social' && state.socialSubtab === 'top');
    if (!sessionReady || !viewingClans) return;
    let cancelled = false;
    const loadClans = async () => {
      const list = await fetchClans();
      if (!cancelled && list) setLiveClans(list);
    };
    void loadClans();
    const id = window.setInterval(loadClans, 15000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [state.activeTab, state.socialSubtab, sessionReady]);

  // Живой состав клана с реальными статусами онлайн/офлайн.
  const myClanTag = state.customSyndicate?.tag || '';
  useEffect(() => {
    if (!sessionReady || state.activeTab !== 'clans' || !hasClan(state) || !myClanTag) {
      if (!hasClan(state)) setLiveClanRoster(null);
      return;
    }
    let cancelled = false;
    const loadRoster = async () => {
      const members = await fetchClanRoster(myClanTag);
      if (!cancelled && members) setLiveClanRoster(members);
    };
    void loadRoster();
    const id = window.setInterval(loadRoster, 15000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [state.activeTab, state.syndicateId, myClanTag, sessionReady]);

  // Живой онлайн-чат (общий + клановый): быстрый опрос при открытом окне и редкий в фоне для индикатора непрочитанных.
  const refreshRemoteChat = useCallback(async (channels: Array<'global' | 'clan'>) => {
    if (!hasSession()) return;
    for (const ch of channels) {
      if (ch === 'clan' && !hasClan(stateRef.current)) continue;
      const remote = await fetchChatMessages(ch, 40);
      if (!remote) continue;

      const latest = remote[remote.length - 1] ?? null;
      const prevSeenId = lastSeenServerChatIdRef.current[ch];
      const isViewingChannel = modalOpenRef.current.chatOpen && chatChannelRef.current === ch;
      const hasNewFromOther =
        Boolean(latest) &&
        prevSeenId !== null &&
        latest!.id !== prevSeenId &&
        !latest!.isSelf &&
        !isViewingChannel;

      if (latest) {
        lastSeenServerChatIdRef.current[ch] = latest.id;
      }

      setState((prev) => {
        if (ch === 'clan') {
          const nextMsgs = mergeRemoteChatList(prev.clanChatMessages, remote);
          const updated: GameState = {
            ...prev,
            clanChatMessages: nextMsgs,
            unreadClanChat: hasNewFromOther ? true : prev.unreadClanChat,
          };
          stateRef.current = updated;
          return updated;
        }
        const nextMsgs = mergeRemoteChatList(prev.chatMessages, remote);
        const updated: GameState = {
          ...prev,
          chatMessages: nextMsgs,
          unreadChat: hasNewFromOther ? true : prev.unreadChat,
        };
        stateRef.current = updated;
        return updated;
      });
    }
  }, []);

  useEffect(() => {
    if (!sessionReady) return;
    const poll = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      const channels: Array<'global' | 'clan'> =
        chatOpen && chatChannel !== 'dm'
          ? [chatChannel]
          : hasClan(stateRef.current)
            ? ['global', 'clan']
            : ['global'];
      void refreshRemoteChat(channels);
    };

    poll();
    const intervalMs = chatOpen && chatChannel !== 'dm' ? 2500 : 15000;
    const id = window.setInterval(poll, intervalMs);
    return () => window.clearInterval(id);
  }, [sessionReady, chatOpen, chatChannel, state.syndicateId, refreshRemoteChat]);

  // Личные сообщения: опрос списка диалогов (входящие, звук уведомления и счётчик непрочитанных).
  useEffect(() => {
    if (!sessionReady) return;
    let cancelled = false;
    const loadThreads = async () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      const res = await fetchDmThreads();
      if (cancelled || !res) return;

      const viewingPeerId =
        modalOpenRef.current.chatOpen && chatChannelRef.current === 'dm'
          ? activeDmPeerIdRef.current
          : null;

      const adjustedThreads = viewingPeerId
        ? res.threads.map((th) =>
            th.peerId === viewingPeerId ? { ...th, unreadCount: 0 } : th
          )
        : res.threads;
      const adjustedUnread = adjustedThreads.reduce((sum, th) => sum + th.unreadCount, 0);

      const prevMap = prevDmUnreadMapRef.current;
      if (prevMap !== null) {
        const hasNewIncoming = adjustedThreads.some(
          (th) => th.unreadCount > (prevMap.get(th.peerId) ?? 0)
        );
        if (hasNewIncoming) {
          playSfx('dm_notify');
        }
      }
      prevDmUnreadMapRef.current = new Map(
        adjustedThreads.map((th) => [th.peerId, th.unreadCount])
      );

      setDmThreads(adjustedThreads);
      setDmUnreadCount(adjustedUnread);
    };
    void loadThreads();
    const intervalMs = chatOpen && chatChannel === 'dm' && !activeDmPeer ? 3000 : 15000;
    const id = window.setInterval(loadThreads, intervalMs);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [sessionReady, chatOpen, chatChannel, activeDmPeer, playSfx]);

  // Личные сообщения: живая загрузка активного 1-на-1 диалога.
  useEffect(() => {
    if (!sessionReady || !chatOpen || chatChannel !== 'dm' || !activeDmPeer) return;
    let cancelled = false;
    const peerId = activeDmPeer.id;

    const loadConversation = async (initial: boolean) => {
      if (initial) setDmLoading(true);
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden' && !initial) return;
      const res = await fetchDmMessages(peerId, 60);
      if (cancelled) return;
      if (initial) setDmLoading(false);
      if (!res) return;

      const latestIncoming = [...res.messages].reverse().find((m) => !m.isSelf);
      if (latestIncoming) {
        const prevSeen = lastSeenDmMsgIdRef.current[peerId];
        if (!initial && prevSeen && prevSeen !== latestIncoming.id) {
          playSfx('dm_notify');
        }
        lastSeenDmMsgIdRef.current[peerId] = latestIncoming.id;
      }

      setActiveDmPeer((prev) => (prev && prev.id === res.peer.id ? res.peer : prev));
      setDmMessages((prev) => {
        const remote = res.messages;
        const pendingOptimistic = prev.filter(
          (m) => m.id.startsWith('tmp_dm_') && !remote.some((rm) => rm.isSelf && rm.text === m.text)
        );
        return [...remote, ...pendingOptimistic];
      });
      setDmThreads((prev) => {
        let removedUnread = 0;
        const next = prev.map((th) => {
          if (th.peerId === peerId && th.unreadCount > 0) {
            removedUnread += th.unreadCount;
            return { ...th, unreadCount: 0 };
          }
          return th;
        });
        if (removedUnread > 0) {
          setDmUnreadCount((c) => Math.max(0, c - removedUnread));
        }
        return next;
      });
      if (prevDmUnreadMapRef.current) {
        prevDmUnreadMapRef.current.set(peerId, 0);
      }
    };

    void loadConversation(true);
    const id = window.setInterval(() => {
      void loadConversation(false);
    }, 2500);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [sessionReady, chatOpen, chatChannel, activeDmPeer?.id, playSfx]); // eslint-disable-line react-hooks/exhaustive-deps

  // Живая загрузка и обновление профиля просматриваемого игрока (включая статус онлайн/офлайн).
  useEffect(() => {
    if (!inspectedTarget) {
      setInspectedProfile(null);
      setInspectedLoading(false);
      setInspectedError(false);
      return;
    }
    let cancelled = false;
    const loadProfile = async (initial: boolean) => {
      if (initial) {
        setInspectedLoading(true);
        setInspectedError(false);
      }
      const data = await fetchPlayerProfile(inspectedTarget.id);
      if (cancelled) return;
      setInspectedLoading(false);
      if (data) {
        setInspectedProfile(data);
        setInspectedError(false);
      } else if (initial) {
        setInspectedError(true);
      }
    };
    void loadProfile(true);
    const id = window.setInterval(() => {
      void loadProfile(false);
    }, 15000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [inspectedTarget]);

  const handleInspectPlayer = useCallback(
    (player: { id: string; nick: string; avatar: string; isPlayer: boolean }) => {
      playSfx('click');
      if (player.isPlayer) {
        setProfileOpen(true);
        return;
      }
      setActionSheetTarget({ id: player.id, nick: player.nick, avatar: player.avatar });
    },
    [playSfx]
  );

  const handleOpenDmWithPeer = useCallback(
    (peer: DmPeer) => {
      playSfx('click');
      setActionSheetTarget(null);
      setInspectedTarget(null);
      setProfileOpen(false);
      setActiveDmPeer(peer);
      setDmMessages([]);
      setChatChannel('dm');
      setChatOpen(true);
      setDmThreads((prev) => {
        let cleared = 0;
        const next = prev.map((th) => {
          if (th.peerId === peer.id && th.unreadCount > 0) {
            cleared += th.unreadCount;
            return { ...th, unreadCount: 0 };
          }
          return th;
        });
        if (cleared > 0) {
          setDmUnreadCount((c) => Math.max(0, c - cleared));
        }
        return next;
      });
    },
    [playSfx]
  );

  const handleActionOpenProfile = useCallback(() => {
    if (!actionSheetTarget) return;
    playSfx('click');
    const target = actionSheetTarget;
    setActionSheetTarget(null);
    setInspectedProfile(null);
    setInspectedError(false);
    setInspectedTarget({ id: target.id, nick: target.nick, avatar: target.avatar });
  }, [actionSheetTarget, playSfx]);

  const handleActionOpenDm = useCallback(() => {
    if (!actionSheetTarget) return;
    handleOpenDmWithPeer({
      id: actionSheetTarget.id,
      nick: actionSheetTarget.nick,
      avatar: actionSheetTarget.avatar,
      tag: actionSheetTarget.tag,
    });
  }, [actionSheetTarget, handleOpenDmWithPeer]);

  const handleOpenDmPeerProfile = useCallback(
    (peer: DmPeer) => {
      playSfx('click');
      setInspectedProfile(null);
      setInspectedError(false);
      setInspectedTarget({ id: peer.id, nick: peer.nick, avatar: peer.avatar });
    },
    [playSfx]
  );

  const handleSendDm = useCallback(
    (peerId: string, rawText: string) => {
      const trimmed = rawText.trim();
      if (!trimmed || !hasSession()) return;
      const tempId = `tmp_dm_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const nowIso = new Date().toISOString();
      playSfx('chat');

      const optimistic: RemoteDirectMessage = {
        id: tempId,
        senderId: 'self',
        recipientId: peerId,
        text: trimmed,
        createdAt: nowIso,
        readAt: null,
        isSelf: true,
      };
      setDmMessages((prev) => [...prev, optimistic]);

      void sendDirectMessage(peerId, trimmed).then((res) => {
        if (res.ok && res.message) {
          const confirmed = res.message;
          setDmMessages((prev) =>
            prev.filter((m) => m.id !== tempId && m.id !== confirmed.id).concat(confirmed)
          );
          void fetchDmThreads().then((threadsRes) => {
            if (!threadsRes) return;
            setDmThreads(threadsRes.threads);
            setDmUnreadCount(threadsRes.totalUnread);
          });
          return;
        }

        setDmMessages((prev) => prev.filter((m) => m.id !== tempId));
        if (res.error === 'rate_limited') {
          notify(
            stateRef.current.lang === 'en'
              ? 'Wait a second before sending another message'
              : 'Подожди секунду перед следующим сообщением'
          );
        } else {
          notify(
            stateRef.current.lang === 'en'
              ? 'Could not send direct message.'
              : 'Не удалось отправить личное сообщение.'
          );
        }
      });
    },
    [notify, playSfx]
  );

  useEffect(() => {
    const anyModal =
      !state.tutorialDone ||
      helpOpen ||
      profileOpen ||
      Boolean(actionSheetTarget) ||
      Boolean(inspectedTarget) ||
      settingsOpen ||
      dailyOpen ||
      roadmapOpen ||
      chatOpen ||
      portfolioOpen ||
      streetEventOpen ||
      moreMenuOpen;
    telegram.syncBackButton(anyModal || state.activeTab !== 'market');
  }, [
    state.tutorialDone,
    state.activeTab,
    helpOpen,
    profileOpen,
    actionSheetTarget,
    inspectedTarget,
    settingsOpen,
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

  // Close the street-event sheet automatically once the event expires/is resolved
  useEffect(() => {
    if (!state.activeStreetEvent && streetEventOpen) setStreetEventOpen(false);
  }, [state.activeStreetEvent, streetEventOpen]);

  // While on a work shift, only chat is allowed — close any other open menus/modals
  useEffect(() => {
    if (!state.activeSideJob) return;
    setMoreMenuOpen(false);
    setProfileOpen(false);
    setSettingsOpen(false);
    setDailyOpen(false);
    setRoadmapOpen(false);
    setPortfolioOpen(false);
    setStreetEventOpen(false);
    setHelpOpen(false);
  }, [state.activeSideJob]);

  // Unified 1s simulation tick:
  // Live coin prices (2x faster vs 2s baseline, 2x gentler step), active side job payout,
  // limit orders & futures TP/SL, day cycle, news timer, sleep, P2P matching, street events & periodic persist.
  useEffect(() => {
    const id = window.setInterval(() => {
      const tickNowMs = Date.now();
      setNowMs(tickNowMs);
      const prevS = stateRef.current;
      if (prevS.gameOverReason) return;

      simSubTickRef.current += 1;

      let nextCoins = coinsRef.current;
      const tickRng = createCounterRng(prevS.rngSeed, prevS.rngCounter);
      const nextNewsSec = prevS.newsSecLeft - 1;
      let nextNewsIdx = prevS.newsIndex;
      let nextNewsHistory = prevS.newsHistory;
      let newsChanged = false;

      if (nextNewsSec <= 0) {
        newsChanged = true;
        const prevItem = NEWS_ITEMS[prevS.newsIndex % NEWS_ITEMS.length] || NEWS_ITEMS[0];
        nextNewsIdx = (prevS.newsIndex + 1) % NEWS_ITEMS.length;
        nextNewsHistory = [
          {
            day: prevS.day,
            text: prevS.lang === 'en' ? prevItem.en : prevItem.ru,
          },
          ...prevS.newsHistory,
        ].slice(0, 10);
      }

      const activeNews = NEWS_ITEMS[nextNewsIdx % NEWS_ITEMS.length];
      const whale = getWhaleWaveState(tickNowMs);
      nextCoins = stepPrices(
        nextCoins,
        {
          walk: true,
          newsEffects: activeNews?.effects,
          newsChanged,
          whale: { isActive: whale.isActive, coinId: whale.coinId, direction: whale.direction },
        },
        tickRng
      );
      coinsRef.current = nextCoins;
      setCoins(nextCoins);

      let s: GameState = {
        ...prevS,
        newsSecLeft: nextNewsSec <= 0 ? NEWS_INTERVAL_SEC : nextNewsSec,
        newsIndex: nextNewsIdx,
        newsHistory: nextNewsHistory,
      };

      let shouldPersistNow = false;

      // Active Side Job completion check
      if (s.activeSideJob && tickNowMs >= s.activeSideJob.endsAtMs) {
        const doneJob = s.activeSideJob;
        s = {
          ...s,
          balance: Number((s.balance + doneJob.payout).toFixed(2)),
          stress: Math.min(100, Number((s.stress + doneJob.stressGain).toFixed(1))),
          activeSideJob: null,
          dailyStats: { ...s.dailyStats, jobsToday: s.dailyStats.jobsToday + 1 },
        };
        shouldPersistNow = true;
        playSfx('win');
        telegram.haptic('success');
        spawnFloater(`+${formatUsd(doneJob.payout, 0)}`, 'emerald');
        notify(
          s.lang === 'en'
            ? `${I18N.en.jobDone}: +$${doneJob.payout}`
            : `${I18N.ru.jobDone}: +$${doneJob.payout}`
        );
      }

      // Spot Limit Orders matching (responds live to 1s price ticks)
      if (s.spotLimitOrders.length > 0) {
        const remainingLimits: typeof s.spotLimitOrders = [];
        let limitCashDelta = 0;
        const nextHoldings = { ...s.holdings };
        const nextAvg = { ...s.avgEntryPrices };
        const newTradeLogs = [...s.tradeHistory];
        let limitFilled = 0;
        let countedLimitTrades = 0;
        const feeRate = getSpotFeeRate(s);

        for (const ord of s.spotLimitOrders) {
          const coin = nextCoins.find((c) => c.id === ord.coinId) || nextCoins[0];
          const triggered =
            ord.side === 'buy' ? coin.price <= ord.targetPrice : coin.price >= ord.targetPrice;
          if (triggered) {
            limitFilled += 1;
            const fillPrice = coin.price;
            if (ord.side === 'buy') {
              const effectiveBuyPrice = fillPrice * (1 + feeRate);
              const maxAffordableQty = effectiveBuyPrice > 0 ? ord.lockedUsd / effectiveBuyPrice : 0;
              const filledQty = Number(Math.min(ord.qty, maxAffordableQty).toFixed(6));
              const actualSpend = Number(Math.min(ord.lockedUsd, filledQty * effectiveBuyPrice).toFixed(2));
              const refund = Math.max(0, Number((ord.lockedUsd - actualSpend).toFixed(2)));
              limitCashDelta += refund;
              if (actualSpend >= 1) countedLimitTrades += 1;
              const prevQty = Number(nextHoldings[ord.coinId] || 0);
              nextAvg[ord.coinId] = getUpdatedAvgEntry(prevQty, nextAvg[ord.coinId], filledQty, effectiveBuyPrice);
              nextHoldings[ord.coinId] = Number((prevQty + filledQty).toFixed(6));
              newTradeLogs.unshift({
                id: `tr_${Date.now()}_${limitFilled}`,
                kind: 'limit',
                side: 'buy',
                coinId: ord.coinId,
                qty: filledQty,
                price: Number(effectiveBuyPrice.toFixed(fillPrice < 1 ? 6 : 2)),
                pnlUsd: null,
                day: s.day,
                time: formatShortTime(),
              });
            } else {
              const effectiveSellPrice = fillPrice * (1 - feeRate);
              const proceeds = Number((ord.qty * effectiveSellPrice).toFixed(2));
              limitCashDelta += proceeds;
              if (proceeds >= 1) countedLimitTrades += 1;
              const avgCost = nextAvg[ord.coinId] ?? fillPrice;
              const realizedPnl = Number((proceeds - ord.qty * avgCost).toFixed(2));
              newTradeLogs.unshift({
                id: `tr_${Date.now()}_${limitFilled}`,
                kind: 'limit',
                side: 'sell',
                coinId: ord.coinId,
                qty: ord.qty,
                price: Number(effectiveSellPrice.toFixed(fillPrice < 1 ? 6 : 2)),
                pnlUsd: realizedPnl,
                day: s.day,
                time: formatShortTime(),
              });
            }
          } else {
            remainingLimits.push(ord);
          }
        }

        if (limitFilled > 0) {
          // Clean up avgEntryPrices for coins that now have 0 holdings and no remaining locked sell orders
          (Object.keys(nextAvg) as CoinId[]).forEach((cid) => {
            const held = Number(nextHoldings[cid] || 0);
            const lockedSell = remainingLimits.some((o) => o.side === 'sell' && o.coinId === cid);
            if (held <= 0 && !lockedSell) delete nextAvg[cid];
          });
          let extraTourneyPnl = 0;
          let extraSeasonPts = 0;
          const nextUnlocked = [...s.unlockedCosmetics];
          for (let i = 0; i < limitFilled; i++) {
            const entry = newTradeLogs[i];
            if (entry) {
              const tInfo = getTournamentBonusMult(s, 'limit', entry.coinId, tickNowMs);
              if (countedLimitTrades > 0 && tInfo.whaleHit && !nextUnlocked.includes('cos_whale')) {
                nextUnlocked.push('cos_whale');
              }
              if (typeof entry.pnlUsd === 'number') {
                extraTourneyPnl += entry.pnlUsd * tInfo.mult;
                extraSeasonPts += Math.round(entry.pnlUsd * 0.25);
              }
            }
          }
          s = {
            ...s,
            balance: Number((s.balance + limitCashDelta).toFixed(2)),
            holdings: nextHoldings,
            avgEntryPrices: nextAvg,
            spotLimitOrders: remainingLimits,
            tradeHistory: newTradeLogs.slice(0, 30),
            unlockedCosmetics: nextUnlocked,
            dailyTournamentPnl: Number((s.dailyTournamentPnl + extraTourneyPnl).toFixed(2)),
            seasonBonusPoints: Math.max(0, s.seasonBonusPoints + extraSeasonPts),
            dailyStats: { ...s.dailyStats, tradesToday: s.dailyStats.tradesToday + countedLimitTrades },
            stats: { ...s.stats, tradesCount: s.stats.tradesCount + countedLimitTrades },
          };
          shouldPersistNow = true;
          playSfx('win');
          notify(s.lang === 'en' ? 'Limit order filled!' : 'Лимитный ордер исполнен!');
        }
      }

      // Futures TP / SL / Liquidation check (responds live to 1s price ticks)
      if (s.futuresPos) {
        const pnl = getFuturesPnl(s.futuresPos, nextCoins);
        const roePct = (pnl / s.futuresPos.margin) * 100;
        let closeReason: string | null = null;
        if (roePct <= -95) {
          closeReason = s.lang === 'en' ? 'Position liquidated!' : 'Позиция ликвидирована!';
        } else if (s.futuresPos.tpPct && roePct >= s.futuresPos.tpPct) {
          closeReason = `TP (+${s.futuresPos.tpPct}%)`;
        } else if (s.futuresPos.slPct && roePct <= -s.futuresPos.slPct) {
          closeReason = `SL (-${s.futuresPos.slPct}%)`;
        }
        if (closeReason) {
          const closedPos = s.futuresPos;
          const coin = nextCoins.find((c) => c.id === closedPos.coinId) || nextCoins[0];
          const returned = Math.max(0, closedPos.margin + pnl);
          const meaningfulMove = Math.abs(pnl) >= 0.5;
          const stressDelta = pnl > 0 ? -3 : pnl < 0 ? 3 : 0;
          const tInfo = getTournamentBonusMult(s, 'futures', closedPos.coinId, tickNowMs);
          const nextUnlocked = [...s.unlockedCosmetics];
          if (meaningfulMove && tInfo.whaleHit && !nextUnlocked.includes('cos_whale')) nextUnlocked.push('cos_whale');
          s = {
            ...s,
            balance: Number((s.balance + returned).toFixed(2)),
            futuresPos: null,
            stress: Math.max(0, Math.min(100, s.stress + stressDelta)),
            unlockedCosmetics: nextUnlocked,
            dailyTournamentPnl: Number((s.dailyTournamentPnl + pnl * tInfo.mult).toFixed(2)),
            seasonBonusPoints: Math.max(0, s.seasonBonusPoints + Math.round(pnl * 0.25)),
            clanXp:
              hasClan(s) && meaningfulMove
                ? s.clanXp + (pnl > 0 ? Math.max(5, Math.min(35, Math.round(pnl * 0.45))) : 3)
                : s.clanXp,
            dailyStats: {
              ...s.dailyStats,
              tradesToday: s.dailyStats.tradesToday + (meaningfulMove ? 1 : 0),
            },
            stats: {
              ...s.stats,
              tradesCount: s.stats.tradesCount + (meaningfulMove ? 1 : 0),
            },
            tradeHistory: [
              {
                id: `tf_${Date.now()}`,
                kind: 'futures' as const,
                side: closedPos.side,
                coinId: closedPos.coinId,
                qty: closedPos.margin,
                price: coin.price,
                leverage: closedPos.leverage,
                pnlUsd: pnl,
                day: s.day,
                time: formatShortTime(),
              },
              ...s.tradeHistory,
            ].slice(0, 30),
          };
          shouldPersistNow = true;
          playSfx(pnl >= 0 ? 'win' : 'loss');
          notify(closeReason);
        }
      }

      // Sleep countdown
      if (s.sleepSecLeft > 0) {
          const nextSleep = s.sleepSecLeft - 1;
          if (nextSleep <= 0) {
            const sb = getShopBonuses(s);
            const focusGain = 45 + sb.sleepFocusBonus;
            const stressRelief = 25 + sb.sleepStressRelief;
            s = {
              ...s,
              sleepSecLeft: 0,
              focus: Math.min(100, s.focus + focusGain),
              stress: Math.max(0, s.stress - stressRelief),
            };
            shouldPersistNow = true;
            playSfx('win');
            notify(
              s.lang === 'en'
                ? `Awake! ⚡ +${focusGain}% · 🧠 -${stressRelief}%`
                : `Проснулся! ⚡ +${focusGain}% · 🧠 -${stressRelief}%`
            );
          } else {
            s = { ...s, sleepSecLeft: nextSleep };
          }
        }

        // Auto-match user P2P orders when timer elapsed AND price is near market
        if (s.userP2pOrders.length > 0) {
          const now = Date.now();
          const remainingOrders = [];
          let balanceDelta = 0;
          const holdingDeltas: Partial<Record<CoinId, number>> = {};
          const nextAvg = { ...s.avgEntryPrices };
          let filledCount = 0;
          const newLogs = [...s.p2pActivityLog];

          for (const ord of s.userP2pOrders) {
            const coin = nextCoins.find((c) => c.id === ord.coinId) || nextCoins[0];
            if (now >= ord.fillAtMs && isUserOrderFillable(ord.side, ord.rate, coin.price)) {
              filledCount += 1;
              if (ord.side === 'buy') {
                const netQty = Number((ord.qty * (1 - BALANCE.p2p.userOrderFeeRate)).toFixed(6));
                const effectivePrice = netQty > 0 ? (ord.qty * ord.rate) / netQty : ord.rate;
                const prevQty = Number(s.holdings[ord.coinId] || 0) + (holdingDeltas[ord.coinId] || 0);
                nextAvg[ord.coinId] = getUpdatedAvgEntry(prevQty, nextAvg[ord.coinId], netQty, effectivePrice);
                holdingDeltas[ord.coinId] = (holdingDeltas[ord.coinId] || 0) + netQty;
                newLogs.unshift({
                  day: s.day,
                  text: `✅ P2P: +${formatCoinQty(netQty, coin.id)} ${coin.name} (${ord.method})`,
                });
              } else {
                const payout = Number((ord.qty * ord.rate * (1 - BALANCE.p2p.userOrderFeeRate)).toFixed(2));
                balanceDelta += payout;
                newLogs.unshift({
                  day: s.day,
                  text: `✅ P2P: ${formatCoinQty(ord.qty, coin.id)} ${coin.name} → +${formatUsd(payout)}`,
                });
              }
            } else {
              remainingOrders.push(ord);
            }
          }

          if (filledCount > 0) {
            const nextHoldings = { ...s.holdings };
            (Object.keys(holdingDeltas) as CoinId[]).forEach((cid) => {
              nextHoldings[cid] = Number((nextHoldings[cid] + (holdingDeltas[cid] || 0)).toFixed(6));
            });
            s = {
              ...s,
              balance: Number((s.balance + balanceDelta).toFixed(2)),
              holdings: nextHoldings,
              avgEntryPrices: nextAvg,
              userP2pOrders: remainingOrders,
              p2pActivityLog: newLogs.slice(0, 20),
              dailyStats: { ...s.dailyStats, p2pDealsToday: s.dailyStats.p2pDealsToday + filledCount },
              stats: { ...s.stats, p2pDealsCount: s.stats.p2pDealsCount + filledCount },
            };
            shouldPersistNow = true;
            playSfx('win');
            notify(s.lang === 'en' ? 'P2P order matched!' : 'P2P-ордер исполнен по рынку!');
          }
        }

        // Urgent Street Events scheduler
        if (s.activeStreetEvent && tickNowMs >= s.activeStreetEvent.expiresAtMs) {
          s = { ...s, activeStreetEvent: null };
        } else if (
          !s.activeStreetEvent &&
          s.tutorialDone &&
          s.sleepSecLeft <= 0 &&
          !s.activeSideJob &&
          !s.gameOverReason
        ) {
          const nextEvSec = s.nextStreetEventInSec - 1;
          if (nextEvSec <= 0) {
            const next = rollStreetEvent(tickRng);
            s = {
              ...s,
              activeStreetEvent: {
                eventId: next.eventId,
                expiresAtMs: tickNowMs + STREET_EVENT_DURATION_SEC * 1000,
              },
              nextStreetEventInSec: next.nextInSec,
            };
            playSfx('chat');
            notify(
              s.lang === 'en' ? '⚡ Street event! Tap the badge' : '⚡ Уличное событие! Жми бейдж'
            );
          } else {
            s = { ...s, nextStreetEventInSec: nextEvSec };
          }
        }

        // Auto-settle expired Launchpad Listing deterministically
        if (s.activeListing) {
          const curListing = getListingRoundState(tickNowMs);
          const listingFinished =
            curListing.roundId > s.activeListing.roundId ||
            (curListing.roundId === s.activeListing.roundId && curListing.phase === 'cooldown');
          if (listingFinished) {
            const settled = applyCommand(
              s,
              { type: 'settleExpiredListing', nowMs: tickNowMs },
              { coins: nextCoins }
            );
            if (settled.ok) {
              s = settled.state;
              shouldPersistNow = true;
              if (settled.sfx) playSfx(settled.sfx);
              if (settled.msg) notify(s.lang === 'en' ? settled.msg.en : settled.msg.ru);
            }
          }
        }

        // Auto-settle expired Turbo Option on live coin price
        if (s.activeOption && tickNowMs >= s.activeOption.expiresAtMs) {
          const settledOpt = applyCommand(
            s,
            { type: 'settleOption', nowMs: tickNowMs },
            { coins: nextCoins }
          );
          if (settledOpt.ok) {
            s = settledOpt.state;
            shouldPersistNow = true;
            if (settledOpt.sfx) playSfx(settledOpt.sfx);
            if (settledOpt.msg) notify(s.lang === 'en' ? settledOpt.msg.en : settledOpt.msg.ru);
            const optPnl = settledOpt.state.optionHistory[0]?.pnlUsd ?? 0;
            if (optPnl > 0) {
              telegram.haptic('success');
              spawnFloater(`+${formatUsd(optPnl)}`, 'emerald');
            } else if (optPnl < 0) {
              telegram.haptic('error');
            }
          }
        }

        // Auto-settle finished Copy Trading session (6 trades done or SL triggered)
        if (s.activeCopy && computeCopySessionState(s.activeCopy, tickNowMs).isFinished) {
          const settledCopy = applyCommand(
            s,
            { type: 'settleFinishedCopyTrade', nowMs: tickNowMs },
            { coins: nextCoins }
          );
          if (settledCopy.ok) {
            s = settledCopy.state;
            shouldPersistNow = true;
            if (settledCopy.sfx) playSfx(settledCopy.sfx);
            if (settledCopy.msg) notify(s.lang === 'en' ? settledCopy.msg.en : settledCopy.msg.ru);
            const copyPnl = settledCopy.state.copyHistory[0]?.pnlUsd ?? 0;
            if (copyPnl > 0) {
              telegram.haptic('success');
              spawnFloater(`+${formatUsd(copyPnl)}`, 'emerald');
            } else if (copyPnl < 0) {
              telegram.haptic('error');
            }
          }
        }

        // Advance Day
        const nextDaySec = s.daySecLeft - 1;
        if (nextDaySec <= 0) {
          const sb = getShopBonuses(s);
          let nextDebt = s.debt > 0 ? Number((s.debt * 1.05).toFixed(2)) : 0;
          let nextBalance = s.balance;
          let nextRent = s.rentDaysLeft - 1;

          if (nextRent <= 0) {
            nextRent = 7;
            const rentCost = getWeeklyUpkeep(s);
            if (nextBalance >= rentCost) {
              nextBalance = Number((nextBalance - rentCost).toFixed(2));
              notify(
                s.lang === 'en'
                  ? `Weekly upkeep paid: -$${rentCost}`
                  : `Списаны недельные расходы: -$${rentCost}`
              );
            } else {
              nextDebt = Number((nextDebt + rentCost).toFixed(2));
              notify(
                s.lang === 'en'
                  ? `Upkeep added to debt: +$${rentCost}`
                  : `Расходы ушли в долг: +$${rentCost}`
              );
            }
          }

          s = {
            ...s,
            day: s.day + 1,
            daySecLeft: DAY_SECONDS,
            sleptToday: false,
            sleepSecLeft: 0,
            rentDaysLeft: nextRent,
            balance: nextBalance,
            debt: nextDebt,
            focus: Math.min(100, s.focus + 15 + sb.dayFocusBonus),
            stress: Math.max(0, s.stress - (5 + sb.dayStressRelief)),
            dailyStats: { tradesToday: 0, jobsToday: 0, p2pDealsToday: 0, p2pUserOrdersToday: 0 },
            claimedDailyTaskIds: [],
            p2pSellerUsedToday: {},
          };
          shouldPersistNow = true;
          playSfx('win');
      } else {
        s = { ...s, daySecLeft: nextDaySec };
      }

      s = { ...s, rngCounter: tickRng.cursor() };

      // Track peak net worth & bankruptcy trigger
      const nw = getNetWorth(s, nextCoins);
      if (nw > s.peakNetWorth) s = { ...s, peakNetWorth: nw };
      if (s.debt >= BANKRUPTCY_DEBT_LIMIT) {
        s = { ...s, gameOverReason: 'bankruptcy' };
        playSfx('loss');
      }

      const pName =
        telegram.getUserInfo()?.displayName || (s.lang === 'en' ? 'CryptoBum' : 'КриптоБомж');
      const prevSeasonNum = s.activeSeasonNumber;
      s = evaluateAchievements(s, nextCoins, pName, tickNowMs);
      if (s.activeSeasonNumber > prevSeasonNum) {
        notify(I18N[s.lang].seasonRolloverMsg);
      }

      stateRef.current = s;
      setState(s);
      if (shouldPersistNow || s.daySecLeft % 5 === 0 || s.gameOverReason) {
        persist(s, nextCoins);
      }
    }, PRICE_TICK_MS);

    return () => window.clearInterval(id);
  }, [notify, persist, playSfx, spawnFloater]);

  // 50ms Crash Loop (smooth sequential round progression without 26s truncation)
  useEffect(() => {
    const id = window.setInterval(() => {
      const now = Date.now();
      const prevRound = crashRef.current;
      const nextRound = stepCrashRound(prevRound, now);
      setCrashRound(nextRound);

      const s = stateRef.current;
      if (s.gameOverReason) return;
      const inCrashTab = s.activeTab === 'casino' && s.casinoMode === 'crash';

      if (nextRound.phase !== lastCrashPhaseRef.current) {
        lastCrashPhaseRef.current = nextRound.phase;

        if (nextRound.phase === 'flying') {
          lastCrashTickStepRef.current = 0;
          if (inCrashTab) playSfx('crash_launch');
        } else if (nextRound.phase === 'crashed') {
          const hasLostBet =
            s.crashBet && s.crashBet.roundId === nextRound.roundId && !s.crashBet.cashedOut;
          if (hasLostBet && s.crashBet) {
            const lostStake = s.crashBet.stake;
            const stressGain = Math.max(2, getStatusModifiers(s).casinoLossStress || 2);
            setState((prev) => {
              const lossEntry: CrashBetHistoryEntry = {
                id: `cb_${nextRound.roundId}_${Date.now()}`,
                roundId: nextRound.roundId,
                stake: lostStake,
                outcome: 'loss',
                cashoutMult: null,
                crashPoint: nextRound.crashPoint,
                payout: 0,
                pnlUsd: Number((-lostStake).toFixed(2)),
                day: prev.day,
                time: formatShortTime(),
              };
              const updated: GameState = {
                ...prev,
                stress: Math.min(100, Number((prev.stress + stressGain).toFixed(1))),
                crashBet: null,
                crashLastSettledRoundId: nextRound.roundId,
                crashHistory: [nextRound.crashPoint, ...prev.crashHistory].slice(0, 10),
                crashBetHistory: [lossEntry, ...prev.crashBetHistory].slice(0, 25),
              };
              stateRef.current = updated;
              persist(updated, coinsRef.current);
              return updated;
            });
            playSfx('crash_dump');
            telegram.haptic('error');
            notify(
              s.lang === 'en'
                ? `Crashed at ${nextRound.crashPoint.toFixed(2)}x (-${formatUsd(lostStake)})`
                : `Обвал на ${nextRound.crashPoint.toFixed(2)}x (-${formatUsd(lostStake)})`
            );
          } else {
            if (inCrashTab) playSfx('crash_dump');
            setState((prev) => {
              const hasBackfill = prev.crashBetHistory.some(
                (entry) => entry.roundId === nextRound.roundId && entry.crashPoint === null
              );
              const nextBetHistory = hasBackfill
                ? prev.crashBetHistory.map((entry) =>
                    entry.roundId === nextRound.roundId && entry.crashPoint === null
                      ? { ...entry, crashPoint: nextRound.crashPoint }
                      : entry
                  )
                : prev.crashBetHistory;
              const updated: GameState = {
                ...prev,
                crashBet: prev.crashBet && prev.crashBet.cashedOut ? null : prev.crashBet,
                crashLastSettledRoundId: nextRound.roundId,
                crashHistory: [nextRound.crashPoint, ...prev.crashHistory].slice(0, 10),
                crashBetHistory: nextBetHistory,
              };
              stateRef.current = updated;
              if (hasBackfill) persist(updated, coinsRef.current);
              return updated;
            });
          }
        }
      } else if (nextRound.phase === 'flying' && inCrashTab) {
        const tickStep = Math.floor(Math.max(1.0, nextRound.multiplier) * 4);
        if (tickStep > lastCrashTickStepRef.current) {
          lastCrashTickStepRef.current = tickStep;
          playSfx('crash_tick', { mult: nextRound.multiplier });
        }
      }
    }, 50);

    return () => window.clearInterval(id);
  }, [notify, persist, playSfx]);

  const playerName =
    telegram.getUserInfo()?.displayName || (state.lang === 'en' ? 'CryptoBum' : 'КриптоБомж');

  const updateAndSave = (updater: (prev: GameState) => GameState, nextCoins = coinsRef.current) => {
    const tickNow = Date.now();
    setState((prev) => {
      const updated = evaluateAchievements(updater(prev), nextCoins, playerName, tickNow);
      const nw = getNetWorth(updated, nextCoins);
      const finalState = nw > updated.peakNetWorth ? { ...updated, peakNetWorth: nw } : updated;
      stateRef.current = finalState;
      persist(finalState, nextCoins);
      return finalState;
    });
  };

  const dispatch = (cmd: GameCommand): CommandResult => {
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
      if (fDiff > 0) spawnFloater(`⚡ +${fDiff}%`, 'amber');
    }
    if (res.msg) notify(before.lang === 'en' ? res.msg.en : res.msg.ru);
    if (res.ok) updateAndSave(() => res.state);
    return res;
  };

  const unlockedFeatures = getUnlockedFeatures(state, coins);

  const pendingUnlockId: FeatureUnlockId | null =
    state.tutorialDone && state.sleepSecLeft === 0 && !state.activeSideJob && !state.gameOverReason
      ? FEATURE_UNLOCK_ORDER.find(
          (id) => unlockedFeatures[id] && !state.seenFeatureTutorials.includes(id)
        ) ?? null
      : null;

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

  // Handlers
  const handleSwitchTab = (tab: TabId, citySubtab?: CitySubtab, socialSubtab?: SocialSubtab) => {
    if (tab === 'p2p' && !unlockedFeatures.p2p) {
      handleLockedFeature('p2p');
      return;
    }
    if (tab === 'casino' && !unlockedFeatures.casino) {
      handleLockedFeature('casino');
      return;
    }
    if (tab === 'clans' && !unlockedFeatures.clans) {
      handleLockedFeature('clans');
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

  const handleSetListingStake = (amount: number) => {
    updateAndSave((s) => ({ ...s, listingStakeAmount: Math.max(0, amount) }));
  };

  const handleEnterListing = (amount: number) => {
    dispatch({ type: 'enterListing', stake: amount, nowMs: Date.now() });
  };

  const handleSellListing = () => {
    dispatch({ type: 'sellListing', nowMs: Date.now() });
  };

  const handleSetCopyStake = (amount: number) => {
    updateAndSave((s) => ({ ...s, copyStakeAmount: Math.max(0, amount) }));
  };

  const handleSetCopyStopLoss = (slPct: number) => {
    playSfx('click');
    updateAndSave((s) => ({ ...s, copyStopLossPct: slPct }));
  };

  const handleStartCopyTrade = (
    trader: CopyTraderProfile,
    stake: number,
    stopLossPct: number
  ) => {
    dispatch({ type: 'startCopyTrade', trader, stake, stopLossPct, nowMs: Date.now() });
  };

  const handleStopCopyTrade = () => {
    dispatch({ type: 'stopCopyTrade', nowMs: Date.now() });
  };

  const handleAnalyzeNews = () => {
    dispatch({ type: 'analyzeNews' });
  };

  const handleSpotTrade = (side: SpotSide, qty: number) => {
    dispatch({ type: 'spotTrade', side, qty, nowMs: Date.now() });
  };

  const handleCreateLimitOrder = (side: SpotSide, qty: number, targetPrice: number) => {
    dispatch({ type: 'createLimitOrder', side, qty, targetPrice, nowMs: Date.now() });
  };

  const handleCancelLimitOrder = (orderId: string) => {
    dispatch({ type: 'cancelLimitOrder', orderId });
  };

  const handleSetLeverage = (lev: number) => {
    dispatch({ type: 'setLeverage', leverage: lev });
  };

  const handleOpenFutures = (
    side: 'long' | 'short',
    margin: number,
    tpPct: number | null,
    slPct: number | null
  ) => {
    dispatch({ type: 'openFutures', side, margin, tpPct, slPct });
  };

  const handleCloseFutures = () => {
    dispatch({ type: 'closeFutures', nowMs: Date.now() });
  };

  const handleOpenOption = (
    coinId: CoinId,
    direction: OptionDirection,
    durationSec: OptionDurationSec,
    stake: number
  ) => {
    dispatch({ type: 'openOption', coinId, direction, durationSec, stake, nowMs: Date.now() });
  };

  const handleSetOptionStake = (amount: number) => {
    updateAndSave((s) => ({ ...s, optionStakeAmount: Math.max(0, amount) }));
  };

  const handleSetOptionDuration = (dur: OptionDurationSec) => {
    playSfx('click');
    updateAndSave((s) => ({ ...s, optionDurationSec: dur }));
  };

  const handleSpinSlots = () => {
    const started = dispatch({ type: 'slotsStart', bet: state.bet });
    if (!started.ok || !started.slots) return;
    const { reels: finalReels, mult, bet } = started.slots;
    setReelWin(false);
    slotIntervalRef.current = window.setInterval(() => {
      playSfx('spin');
      setReels([
        SLOT_SYMBOLS[Math.floor(Math.random() * SLOT_SYMBOLS.length)],
        SLOT_SYMBOLS[Math.floor(Math.random() * SLOT_SYMBOLS.length)],
        SLOT_SYMBOLS[Math.floor(Math.random() * SLOT_SYMBOLS.length)],
      ]);
    }, BALANCE.slots.reelTickMs);

    slotTimeoutRef.current = window.setTimeout(() => {
      if (slotIntervalRef.current) window.clearInterval(slotIntervalRef.current);
      setReels(finalReels);
      setReelWin(mult > 0);
      dispatch({ type: 'slotsSettle', bet, mult });
    }, BALANCE.slots.spinDurationMs);
  };

  const handleStartMines = (minesCount: number) => {
    setLastMinesReveal(null);
    dispatch({ type: 'minesStart', bet: state.bet, minesCount });
  };

  const handlePickMine = (index: number) => {
    const res = dispatch({ type: 'minesPick', index });
    if (res.ok && res.mines?.mineIndices) {
      setLastMinesReveal({
        mines: res.mines.mineIndices,
        explodedIdx: res.mines.hitMine ? res.mines.index : null,
        won: !res.mines.hitMine,
      });
    }
  };

  const handleCashoutMines = () => {
    const res = dispatch({ type: 'minesCashout' });
    if (res.ok && res.mines?.mineIndices) {
      setLastMinesReveal({
        mines: res.mines.mineIndices,
        explodedIdx: null,
        won: true,
      });
    }
  };

  const handleRollDice = (faces: DiceFace[]) => {
    const started = dispatch({ type: 'diceStart', bet: state.bet, faces });
    if (!started.ok || !started.dice) return;
    const rollData = started.dice;
    const targetOrientation: Record<DiceFace, { x: number; y: number }> = {
      1: { x: 0, y: 0 },
      2: { x: 90, y: 0 },
      3: { x: 0, y: 270 },
      4: { x: 0, y: 90 },
      5: { x: 270, y: 0 },
      6: { x: 0, y: 180 },
    };
    const target = targetOrientation[rollData.roll];
    setDiceRolling(true);
    setDiceRotation((prev) => {
      const curX = ((prev.x % 360) + 360) % 360;
      const curY = ((prev.y % 360) + 360) % 360;
      const dx = (target.x - curX + 360) % 360;
      const dy = (target.y - curY + 360) % 360;
      return {
        x: prev.x + 360 * 2 + dx,
        y: prev.y + 360 * 3 + dy,
      };
    });

    if (diceTimeoutRef.current) window.clearTimeout(diceTimeoutRef.current);
    diceTimeoutRef.current = window.setTimeout(() => {
      setDiceRolling(false);
      setLastDiceRoll(rollData);
      setDiceHistory((prev) => [rollData, ...prev].slice(0, 10));
      dispatch({ type: 'diceSettle', bet: rollData.bet, mult: rollData.mult });
    }, BALANCE.dice.rollDurationMs);
  };

  const handleSelectWheelSector = (sector: WheelSectorId) => {
    if (state.spinning) return;
    playSfx('click');
    setWheelResult(null);
    setWheelSelectedSector(sector);
  };

  const handleSpinWheel = () => {
    const started = dispatch({ type: 'wheelStart', bet: state.bet, sector: wheelSelectedSector });
    if (!started.ok || !started.wheel) return;
    const { segmentIndex, landedSector, mult, bet } = started.wheel;
    setWheelResult(null);

    const segAngle = 360 / WHEEL_SEGMENTS.length;
    setWheelRotationDeg((prev) => {
      const currentMod = ((prev % 360) + 360) % 360;
      const targetMod = (360 - ((segmentIndex * segAngle) % 360)) % 360;
      const delta = (targetMod - currentMod + 360) % 360;
      return prev + 360 * 5 + delta;
    });

    if (wheelTimeoutRef.current) window.clearTimeout(wheelTimeoutRef.current);
    wheelTimeoutRef.current = window.setTimeout(() => {
      dispatch({ type: 'wheelSettle', bet, mult });
      setWheelResult({
        landedSector,
        won: mult > 0,
        mult,
        payout: Number((bet * mult).toFixed(2)),
      });
    }, BALANCE.wheel.spinDurationMs);
  };

  const handleCrashAction = () => {
    if (state.gameOverReason) return;
    if (state.activeSideJob) {
      playSfx('loss');
      notify(
        state.lang === 'en'
          ? 'On shift! Only chat is available while working.'
          : 'Ты на смене! Пока работаешь, доступен только чат.'
      );
      return;
    }
    if (state.sleepSecLeft > 0) {
      playSfx('loss');
      notify(state.lang === 'en' ? 'Finish resting first!' : 'Сначала выспись!');
      return;
    }
    if (state.spinning) return;
    if (crashRound.phase === 'betting') {
      const stake = Math.max(1, Math.min(100, Math.round(Number(state.crashBetAmount) || 25)));
      const betResult: { status: 'placed' | 'noMoney' | 'ignored' } = { status: 'ignored' };
      updateAndSave((s) => {
        if (s.gameOverReason || s.activeSideJob || s.sleepSecLeft > 0 || s.spinning) return s;
        if (s.crashBet && s.crashBet.roundId === crashRound.roundId) return s;
        if (s.balance < stake) {
          betResult.status = 'noMoney';
          return s;
        }
        betResult.status = 'placed';
        return {
          ...s,
          balance: Number((s.balance - stake).toFixed(2)),
          crashBet: {
            roundId: crashRound.roundId,
            stake,
            cashedOut: false,
            cashoutMult: 0,
            payout: 0,
          },
        };
      });
      if (betResult.status === 'noMoney') {
        playSfx('loss');
        notify(I18N[state.lang].noMoney);
      } else if (betResult.status === 'placed') {
        playSfx('crash_bet');
        telegram.haptic('light');
        notify(
          state.lang === 'en'
            ? `Bet $${stake} locked for #${crashRound.roundId}`
            : `Ставка $${stake} принята на #${crashRound.roundId}`
        );
      }
      return;
    }

    if (crashRound.phase === 'flying') {
      const mult = Math.max(1.0, Math.min(crashRound.multiplier, crashRound.crashPoint));
      const cashoutResult: { payout: number | null } = { payout: null };
      updateAndSave((s) => {
        if (
          s.gameOverReason ||
          s.activeSideJob ||
          s.sleepSecLeft > 0 ||
          s.spinning ||
          !s.crashBet ||
          s.crashBet.roundId !== crashRound.roundId ||
          s.crashBet.cashedOut
        ) {
          return s;
        }
        const stake = s.crashBet.stake;
        const payout = Number((stake * mult).toFixed(2));
        const pnlUsd = Number((payout - stake).toFixed(2));
        const stressDrop = mult >= 3.0 ? 4 : mult >= 1.8 ? 3 : 2;
        cashoutResult.payout = payout;
        const winEntry: CrashBetHistoryEntry = {
          id: `cb_${crashRound.roundId}_${Date.now()}`,
          roundId: crashRound.roundId,
          stake,
          outcome: 'win',
          cashoutMult: Number(mult.toFixed(2)),
          crashPoint: null,
          payout,
          pnlUsd,
          day: s.day,
          time: formatShortTime(),
        };
        return {
          ...s,
          balance: Number((s.balance + payout).toFixed(2)),
          stress: Math.max(0, Number((s.stress - stressDrop).toFixed(1))),
          crashBet: { ...s.crashBet, cashedOut: true, cashoutMult: mult, payout },
          crashBetHistory: [winEntry, ...s.crashBetHistory].slice(0, 25),
        };
      });
      if (cashoutResult.payout !== null) {
        playSfx('crash_cashout');
        telegram.haptic('success');
        spawnFloater(`+${formatUsd(cashoutResult.payout)}`, 'emerald');
        notify(`${mult.toFixed(2)}x → +${formatUsd(cashoutResult.payout)}`);
      }
    }
  };

  const handleBuyEscrowP2P = (sellerId: string, amountUsd: number) => {
    dispatch({ type: 'buyEscrowP2P', sellerId, amountUsd });
  };

  const handleBuyRiskyP2P = (offerId: string, amountUsd: number) => {
    dispatch({ type: 'buyRiskyP2P', offerId, amountUsd });
  };

  const handleCreateUserOrder = (
    side: 'buy' | 'sell',
    coinId: CoinId,
    qty: number,
    rate: number,
    method: string
  ) => {
    dispatch({ type: 'createUserP2pOrder', side, coinId, qty, rate, method, nowMs: Date.now() });
  };

  const handleCancelUserOrder = (orderId: string) => {
    dispatch({ type: 'cancelUserP2pOrder', orderId });
  };

  const handleBuyConsumable = (id: string) => {
    dispatch({ type: 'buyConsumable', id });
  };

  const handleBuyUpgrade = (id: string) => {
    dispatch({ type: 'buyUpgrade', id });
  };

  const handleBuyHousing = (id: string) => {
    dispatch({ type: 'buyHousing', id });
  };

  const handleBuyCar = (id: string) => {
    dispatch({ type: 'buyCar', id });
  };

  const handleBorrow = (amt: number) => {
    dispatch({ type: 'borrow', amount: amt });
  };

  const handleRepay = (amt: number) => {
    dispatch({ type: 'repay', amount: amt });
  };

  const handleSideJob = (type: 'courier' | 'promo') => {
    dispatch({ type: 'sideJob', job: type, nowMs: Date.now() });
  };

  const handleSleep = () => {
    dispatch({ type: 'sleep' });
  };

  const handleClaimTask = (taskId: string) => {
    dispatch({ type: 'claimTask', taskId });
  };

  const handleSendChat = (text: string, channel: 'global' | 'clan' = 'global') => {
    if (channel === 'clan' && !hasClan(stateRef.current)) return;
    const trimmed = text.trim();
    if (!trimmed) return;

    const now = new Date();
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    const tempId = `tmp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const role =
      channel === 'clan'
        ? stateRef.current.lang === 'en'
          ? getPlayerClanRole(stateRef.current).en
          : getPlayerClanRole(stateRef.current).ru
        : undefined;
    playSfx('chat');

    const optimisticMsg: ChatMessage = {
      id: tempId,
      sender: playerName,
      avatar: stateRef.current.avatar,
      ...(role ? { role } : {}),
      text: trimmed,
      time: `${hh}:${mm}`,
      isSelf: true,
    };

    setState((s) => {
      const updated: GameState =
        channel === 'clan'
          ? { ...s, clanChatMessages: [...s.clanChatMessages, optimisticMsg].slice(-40) }
          : { ...s, chatMessages: [...s.chatMessages, optimisticMsg].slice(-40) };
      stateRef.current = updated;
      return updated;
    });

    if (!hasSession()) {
      persist(stateRef.current, coinsRef.current);
      return;
    }

    void sendChatMessage(channel, trimmed, role).then((res) => {
      if (res.ok && res.message) {
        const confirmed = formatRemoteChatMessage(res.message);
        lastSeenServerChatIdRef.current[channel] = confirmed.id;
        setState((s) => {
          const list = channel === 'clan' ? s.clanChatMessages : s.chatMessages;
          const withoutTempAndDup = list.filter((m) => m.id !== tempId && m.id !== confirmed.id);
          const nextList = [...withoutTempAndDup, confirmed].slice(-40);
          const updated: GameState =
            channel === 'clan'
              ? { ...s, clanChatMessages: nextList }
              : { ...s, chatMessages: nextList };
          stateRef.current = updated;
          return updated;
        });
        return;
      }

      if (res.error === 'rate_limited') {
        notify(
          stateRef.current.lang === 'en'
            ? 'Wait a second before sending another message'
            : 'Подожди секунду перед следующим сообщением'
        );
        setState((s) => {
          const list = (channel === 'clan' ? s.clanChatMessages : s.chatMessages).filter(
            (m) => m.id !== tempId
          );
          const updated: GameState =
            channel === 'clan' ? { ...s, clanChatMessages: list } : { ...s, chatMessages: list };
          stateRef.current = updated;
          return updated;
        });
      } else if (res.error === 'not_in_clan') {
        queueSync(buildSyncPayload(stateRef.current, coinsRef.current), true);
      }
    });
  };

  const handleClaimStreak = () => {
    dispatch({ type: 'claimStreak', nowMs: Date.now() });
  };

  const handleResolveStreetEvent = (choiceId: 'a' | 'b') => {
    dispatch({ type: 'resolveStreetEvent', choice: choiceId });
  };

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

  const handleBindReferralCode = (code: string) => {
    const res = dispatch({ type: 'bindReferralCode', code, nowMs: Date.now() });
    if (res.ok && hasSession()) {
      void bindReferralRemote(code);
    }
  };

  const handleClaimInviteeBonus = () => {
    dispatch({ type: 'claimInviteeBonus', nowMs: Date.now() });
  };

  const handleClaimInviterReward = (inviteeId: string) => {
    dispatch({ type: 'claimInviterReward', inviteeId, nowMs: Date.now() });
  };

  const handleClaimReferralMilestone = (milestoneId: string) => {
    dispatch({ type: 'claimReferralMilestone', milestoneId });
  };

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
        ? `💸 Join me in CryptoBum! Use code ${state.referral.myCode} to get +$${REFERRAL_CONFIG.inviteeRewardCash} & ⚡+${REFERRAL_CONFIG.inviteeRewardFocus}% after activation:\n${link}`
        : `💸 Залетай в КриптоБомж! Вводи мой код ${state.referral.myCode} и забирай +$${REFERRAL_CONFIG.inviteeRewardCash} и ⚡+${REFERRAL_CONFIG.inviteeRewardFocus}% после активации:\n${link}`;
    const res = await telegram.shareResult(text);
    if (res === 'copied') notify(I18N[state.lang].shareCopiedMsg);
  };

  const handleJoinSyndicate = async (clan: CustomSyndicate) => {
    if (joiningClanTag) return;
    const now = Date.now();
    const cur = stateRef.current;

    if (hasClan(cur) || (cur.clanCooldownUntilMs || 0) > now) {
      dispatch({ type: 'joinSyndicate', syndicateId: 'syn_custom', clan, nowMs: now });
      return;
    }

    let nextClan: CustomSyndicate = clan;
    if (hasSession()) {
      setJoiningClanTag(clan.tag);
      const remote = await joinClanRemote(clan.tag);
      setJoiningClanTag(null);
      if (!remote.ok || !remote.clan) {
        playSfx('loss');
        notify(
          cur.lang === 'en'
            ? 'Could not join clan. Refresh the list and try again.'
            : 'Не удалось вступить в клан. Обнови список и попробуй снова.'
        );
        return;
      }
      nextClan = {
        tag: remote.clan.tag,
        name: remote.clan.name,
        icon: remote.clan.icon,
        ...(remote.clan.motto ? { motto: remote.clan.motto } : {}),
        ...(remote.clan.founderUserId ? { founderUserId: remote.clan.founderUserId } : {}),
        ...(remote.clan.founderName ? { founderName: remote.clan.founderName } : {}),
        isFounder: false,
      };
    }

    const res = dispatch({
      type: 'joinSyndicate',
      syndicateId: 'syn_custom',
      clan: nextClan,
      nowMs: Date.now(),
    });
    if (res.ok) {
      queueSync(buildSyncPayload(stateRef.current, coinsRef.current), true);
      if (hasSession()) {
        void fetchClans().then((list) => list && setLiveClans(list));
        void fetchClanRoster(nextClan.tag).then((members) => members && setLiveClanRoster(members));
      }
    }
  };

  const handleLeaveSyndicate = () => {
    const res = dispatch({ type: 'leaveSyndicate', nowMs: Date.now() });
    if (res.ok) {
      setLiveClanRoster(null);
      queueSync(buildSyncPayload(stateRef.current, coinsRef.current), true);
      if (hasSession()) {
        void leaveClanRemote().then(() => {
          void fetchClans().then((list) => list && setLiveClans(list));
        });
      }
    }
  };

  const handleCreateCustomSyndicate = async (
    tagRaw: string,
    nameRaw: string,
    icon: string,
    mottoRaw?: string
  ): Promise<boolean> => {
    if (creatingClan) return false;
    const now = Date.now();
    const cur = stateRef.current;
    const cleanTag = tagRaw.trim().toUpperCase().slice(0, 4);
    const cleanName = nameRaw.trim().slice(0, 20);
    const cleanMotto = (mottoRaw || '').trim().slice(0, 80);

    if (
      hasClan(cur) ||
      (cur.clanCooldownUntilMs || 0) > now ||
      cleanTag.length < 2 ||
      cleanName.length < 2 ||
      cur.balance < 50
    ) {
      dispatch({
        type: 'createCustomSyndicate',
        tag: cleanTag,
        name: cleanName,
        icon,
        motto: cleanMotto,
        nowMs: now,
      });
      return false;
    }

    let finalTag = cleanTag;
    let finalName = cleanName;
    let finalIcon = icon || '🐺';
    let finalMotto = cleanMotto;

    if (hasSession()) {
      setCreatingClan(true);
      const remote = await createClanRemote({
        tag: cleanTag,
        name: cleanName,
        icon: finalIcon,
        ...(cleanMotto ? { motto: cleanMotto } : {}),
      });
      setCreatingClan(false);
      if (!remote.ok || !remote.clan) {
        playSfx('loss');
        if (remote.error === 'tag_taken') {
          notify(
            cur.lang === 'en'
              ? `Tag [${cleanTag}] is already taken`
              : `Тег [${cleanTag}] уже занят другим кланом`
          );
        } else {
          notify(
            cur.lang === 'en'
              ? 'Could not create clan. Try again.'
              : 'Не удалось создать клан. Попробуй снова.'
          );
        }
        return false;
      }
      finalTag = remote.clan.tag;
      finalName = remote.clan.name;
      finalIcon = remote.clan.icon;
      finalMotto = remote.clan.motto || cleanMotto;
    }

    const res = dispatch({
      type: 'createCustomSyndicate',
      tag: finalTag,
      name: finalName,
      icon: finalIcon,
      motto: finalMotto,
      nowMs: Date.now(),
    });
    if (res.ok) {
      queueSync(buildSyncPayload(stateRef.current, coinsRef.current), true);
      if (hasSession()) {
        void fetchClans().then((list) => list && setLiveClans(list));
        void fetchClanRoster(finalTag).then((members) => members && setLiveClanRoster(members));
      }
    }
    return res.ok;
  };

  const handleContributeClan = (amountUsd: number) => {
    dispatch({ type: 'contributeClan', amountUsd });
  };

  const handleBuyClanUpgrade = (upgradeId: string) => {
    dispatch({ type: 'buyClanUpgrade', upgradeId });
  };

  const handleOpenClanChat = () => {
    playSfx('click');
    setChatChannel('clan');
    setChatOpen(true);
    updateAndSave((s) => ({ ...s, unreadClanChat: false }));
  };

  const handleEquipCosmetic = (cosmeticId: string) => {
    dispatch({ type: 'equipCosmetic', cosmeticId });
  };

  const handleSelectAvatar = (avatar: string) => {
    dispatch({ type: 'equipAvatar', avatar });
  };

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

  // When a tour step targets a sub-screen, make sure it is the one currently shown.
  const handleTourPrepare = (tab: TabId, tour: string) => {
    if (tab === 'market') {
      if (state.marketTradeTab !== 'spot') {
        updateAndSave((s) => ({ ...s, marketTradeTab: 'spot' }));
      }
    } else if (tab === 'p2p') {
      if (tour === 'p2p-deals' || tour === 'p2p-risky') {
        setP2PSubtab('deals');
      }
    } else if (tab === 'casino') {
      const want: CasinoMode = tour === 'casino-crash' ? 'crash' : 'slots';
      if (state.casinoMode !== want) {
        updateAndSave((s) => ({ ...s, casinoMode: want }));
      }
    } else if (tab === 'city') {
      const want: CitySubtab = tour === 'bank-loan' || tour === 'bank-job' ? 'money' : 'shop';
      if (state.citySubtab !== want) {
        updateAndSave((s) => ({ ...s, citySubtab: want }));
      }
    } else if (tab === 'social') {
      const want: SocialSubtab = 'top';
      if (state.socialSubtab !== want) {
        updateAndSave((s) => ({ ...s, socialSubtab: want }));
      }
    }
  };

  const startFreshGame = (replayTutorial: boolean) => {
    const freshState: GameState = {
      ...createInitialState(),
      tutorialDone: !replayTutorial,
      tutorialStep: 0,
      seenFeatureTutorials: replayTutorial ? [] : state.seenFeatureTutorials,
      lang: state.lang,
      avatar: state.avatar,
      unlockedAvatars: state.unlockedAvatars,
      seasonMedals: state.seasonMedals,
      unlockedCosmetics: state.unlockedCosmetics,
      equippedCosmeticId: state.equippedCosmeticId,
      syndicateId: state.syndicateId,
      customSyndicate: state.customSyndicate,
      clanCooldownUntilMs: state.clanCooldownUntilMs,
      profileHidden: state.profileHidden,
      dailyTournamentWins: state.dailyTournamentWins,
      loginStreak: state.loginStreak,
      lastStreakClaimDate: state.lastStreakClaimDate,
      referral: state.referral,
      donate: state.donate,
    };
    const freshCoins = createInitialCoins();
    setState(freshState);
    setCoins(freshCoins);
    persist(freshState, freshCoins);
    playSfx('win');
  };

  const handleRestartGame = () => startFreshGame(false);

  const t = I18N[state.lang];
  const mainNavItems: Array<{ id: TabId; label: string; icon: React.ReactNode }> = [
    { id: 'market', label: t.navMarket, icon: <TrendingUp className="w-4 h-4" /> },
    { id: 'p2p', label: t.navP2P, icon: <Handshake className="w-4 h-4" /> },
    { id: 'city', label: t.navCity, icon: <Building2 className="w-4 h-4" /> },
    { id: 'casino', label: t.navCasino, icon: <Dices className="w-4 h-4" /> },
  ];

  const readyTasksCount = DAILY_TASKS.filter(
    (task) => !state.claimedDailyTaskIds.includes(task.id) && state.dailyStats[task.statKey] >= task.target
  ).length;
  const readyTotalCount = readyTasksCount + (canClaimStreakToday(state) ? 1 : 0);
  const claimableReferralCount = getClaimableReferralCount(state, getNetWorth(state, coins), nowMs);
  const mySyn = getPlayerSyndicateInfo(state);
  const clanLv = getClanLevelProgress(state.clanXp || 0);
  const hasMoreAlert =
    readyTotalCount > 0 || claimableReferralCount > 0 || (hasClan(state) && state.unreadClanChat);
  const isMoreActive =
    moreMenuOpen ||
    settingsOpen ||
    state.activeTab === 'social' ||
    state.activeTab === 'clans' ||
    state.activeTab === 'referral' ||
    state.activeTab === 'donate';

  const moreMenuGrid = (
    <div className="grid grid-cols-2 gap-2">
      {/* Row 1: Social & Competition */}
      <button
        type="button"
        data-tour="nav-social"
        onClick={() => handleSwitchTab('social')}
        className={`relative min-h-[64px] p-2.5 rounded-xl border flex flex-col items-center justify-center gap-1 transition active:scale-95 ${
          state.activeTab === 'social'
            ? 'bg-emerald-500/15 border-emerald-400/50 text-emerald-200'
            : 'bg-[#070a12] hover:bg-slate-800/80 border-slate-800/90 text-slate-200'
        }`}
      >
        <Trophy className="w-5 h-5 text-amber-300" />
        <span className="text-[11px] font-bold truncate max-w-full">{t.navTop}</span>
        <span className="text-[10px] text-slate-400 leading-none truncate max-w-full">
          {state.lang === 'en' ? 'Season · Medals' : 'Сезон · Медали'}
        </span>
      </button>

      <button
        type="button"
        onClick={() => handleSwitchTab('clans')}
        className={`relative min-h-[64px] p-2.5 rounded-xl border flex flex-col items-center justify-center gap-1 transition active:scale-95 ${
          state.activeTab === 'clans'
            ? 'bg-sky-500/15 border-sky-400/50 text-sky-200'
            : unlockedFeatures.clans
              ? 'bg-[#070a12] hover:bg-slate-800/80 border-slate-800/90 text-slate-200'
              : 'bg-[#070a12]/70 border-slate-800/70 text-slate-500'
        }`}
      >
        {unlockedFeatures.clans ? (
          <Shield className="w-5 h-5 text-sky-400" />
        ) : (
          <Lock className="w-4 h-4 text-slate-500" />
        )}
        <span className="text-[11px] font-bold truncate max-w-full">{t.navClan}</span>
        <span className="text-[10px] text-sky-300/80 font-mono-num leading-none truncate max-w-full">
          {unlockedFeatures.clans
            ? hasClan(state)
              ? `[${mySyn.tag}] · Lv.${clanLv.current.level}`
              : state.clanCooldownUntilMs > nowMs
                ? `⏳ ${formatDurationHhMmSs(state.clanCooldownUntilMs - nowMs, state.lang)}`
                : state.lang === 'en'
                  ? 'No clan'
                  : 'Без клана'
            : state.lang === 'en'
              ? 'Day 3 or $320'
              : 'День 3 или $320'}
        </span>
        {unlockedFeatures.clans && hasClan(state) && state.unreadClanChat && (
          <span className="absolute top-2 right-2 w-2.5 h-2.5 rounded-full bg-emerald-400" />
        )}
      </button>

      {/* Row 2: Player Assets & Daily Tasks */}
      <button
        type="button"
        onClick={() => {
          playSfx('click');
          setMoreMenuOpen(false);
          setPortfolioOpen(true);
        }}
        className="min-h-[64px] p-2.5 rounded-xl bg-[#070a12] hover:bg-slate-800/80 border border-slate-800/90 text-slate-200 flex flex-col items-center justify-center gap-1 transition active:scale-95"
      >
        <Wallet className="w-5 h-5 text-emerald-400" />
        <span className="text-[11px] font-bold truncate max-w-full">{t.portfolioBtn}</span>
        <span className="text-[10px] text-emerald-300 font-mono-num leading-none">
          {formatUsd(getNetWorth(state, coins), 0)}
        </span>
      </button>

      <button
        type="button"
        onClick={() => {
          playSfx('click');
          setMoreMenuOpen(false);
          setDailyOpen(true);
        }}
        className="relative min-h-[64px] p-2.5 rounded-xl bg-[#070a12] hover:bg-slate-800/80 border border-slate-800/90 text-slate-200 flex flex-col items-center justify-center gap-1 transition active:scale-95"
      >
        <Target className="w-5 h-5 text-amber-300" />
        <span className="text-[11px] font-bold truncate max-w-full">{t.tasksTab}</span>
        {readyTotalCount > 0 && (
          <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded-md bg-amber-500/25 border border-amber-400/50 text-[10px] font-extrabold font-mono-num text-amber-200 leading-none">
            !{readyTotalCount}
          </span>
        )}
      </button>

      {/* Row 3: Growth & Stars */}
      <button
        type="button"
        data-tour="nav-referral"
        onClick={() => handleSwitchTab('referral')}
        className={`relative min-h-[64px] p-2.5 rounded-xl border flex flex-col items-center justify-center gap-1 transition active:scale-95 ${
          state.activeTab === 'referral'
            ? 'bg-indigo-500/20 border-indigo-400/55 text-indigo-200'
            : 'bg-[#070a12] hover:bg-slate-800/80 border-indigo-500/30 text-slate-200'
        }`}
      >
        <Link2 className="w-5 h-5 text-indigo-300" />
        <span className="text-[11px] font-bold truncate max-w-full">{t.navReferral}</span>
        <span className="text-[10px] text-indigo-300/85 font-mono-num leading-none truncate max-w-full">
          {state.lang === 'en'
            ? `+$${REFERRAL_CONFIG.inviterPerFriendCash} / friend`
            : `+$${REFERRAL_CONFIG.inviterPerFriendCash} / друг`}
        </span>
        {claimableReferralCount > 0 && (
          <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded-md bg-amber-500/25 border border-amber-400/50 text-[10px] font-extrabold font-mono-num text-amber-200 leading-none">
            !{claimableReferralCount}
          </span>
        )}
      </button>

      <button
        type="button"
        data-tour="nav-donate"
        onClick={() => handleSwitchTab('donate')}
        className={`relative min-h-[64px] p-2.5 rounded-xl border flex flex-col items-center justify-center gap-1 transition active:scale-95 ${
          state.activeTab === 'donate'
            ? 'bg-amber-500/18 border-amber-400/55 text-amber-200'
            : 'bg-[#070a12] hover:bg-slate-800/80 border-amber-500/30 text-slate-200'
        }`}
      >
        <Star className="w-5 h-5 text-amber-300 fill-amber-300/25" />
        <span className="text-[11px] font-bold truncate max-w-full">{t.navDonate}</span>
        <span className="text-[10px] text-amber-300/85 leading-none truncate max-w-full">
          {state.lang === 'en' ? 'Avatars · Stars' : 'Аватарки · Stars'}
        </span>
      </button>

      {/* Row 4: Career & Settings */}
      <button
        type="button"
        onClick={() => {
          playSfx('click');
          setMoreMenuOpen(false);
          setRoadmapOpen(true);
        }}
        className="min-h-[64px] p-2.5 rounded-xl bg-[#070a12] hover:bg-slate-800/80 border border-slate-800/90 text-slate-200 flex flex-col items-center justify-center gap-1 transition active:scale-95"
      >
        <Compass className="w-5 h-5 text-emerald-400" />
        <span className="text-[11px] font-bold truncate max-w-full">{t.roadmapTab}</span>
      </button>

      <button
        type="button"
        onClick={() => {
          playSfx('click');
          setMoreMenuOpen(false);
          setSettingsOpen(true);
        }}
        className="relative min-h-[64px] p-2.5 rounded-xl bg-[#070a12] hover:bg-slate-800/80 border border-slate-800/90 text-slate-200 flex flex-col items-center justify-center gap-1 transition active:scale-95"
      >
        <Settings className="w-5 h-5 text-slate-300" />
        <span className="text-[11px] font-bold truncate max-w-full">{t.settingsTitle}</span>
        <span className="text-[10px] text-slate-400 leading-none truncate max-w-full">
          {state.lang.toUpperCase()} · {state.soundEnabled ? '🔊' : '🔇'}
        </span>
      </button>
    </div>
  );

  const marketMenuColumn = (
    <div className="rounded-2xl bg-[#0c101b] border border-slate-700/90 p-1 shadow-2xl flex flex-col gap-1 screen-enter">
      <button
        type="button"
        onClick={() => {
          playSfx('click');
          setOpenNavMenu(null);
          updateAndSave((s) => ({
            ...s,
            activeTab: 'market',
            marketTradeTab:
              s.marketTradeTab === 'listing' || s.marketTradeTab === 'copy'
                ? 'spot'
                : s.marketTradeTab,
          }));
        }}
        className={`relative min-h-[52px] px-1 py-1.5 rounded-xl flex flex-col items-center justify-center gap-0.5 transition active:scale-95 ${
          state.activeTab === 'market' &&
          state.marketTradeTab !== 'listing' &&
          state.marketTradeTab !== 'copy'
            ? 'bg-emerald-500/15 border border-emerald-400/50 text-emerald-300'
            : 'bg-[#070a12] hover:bg-slate-800/80 border border-slate-800/90 text-slate-300'
        }`}
      >
        <TrendingUp className="w-4 h-4 shrink-0" />
        <span className="text-[10px] font-bold truncate max-w-full leading-tight">
          {state.lang === 'en' ? 'Trade' : 'Торги'}
        </span>
        {state.activeOption && (
          <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-amber-400" />
        )}
      </button>

      <button
        type="button"
        onClick={() => {
          playSfx('click');
          setOpenNavMenu(null);
          updateAndSave((s) => ({
            ...s,
            activeTab: 'market',
            marketTradeTab: 'listing',
          }));
        }}
        className={`relative min-h-[52px] px-1 py-1.5 rounded-xl flex flex-col items-center justify-center gap-0.5 transition active:scale-95 ${
          state.activeTab === 'market' && state.marketTradeTab === 'listing'
            ? 'bg-indigo-500/20 border border-indigo-400/55 text-indigo-200'
            : 'bg-[#070a12] hover:bg-slate-800/80 border border-slate-800/90 text-slate-300'
        }`}
      >
        <Rocket className="w-4 h-4 text-indigo-300 shrink-0" />
        <span className="text-[10px] font-bold truncate max-w-full leading-tight">
          {state.lang === 'en' ? 'Listing' : 'Листинг'}
        </span>
        {state.activeListing && (
          <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-indigo-400" />
        )}
      </button>

      <button
        type="button"
        onClick={() => {
          playSfx('click');
          setOpenNavMenu(null);
          updateAndSave((s) => ({
            ...s,
            activeTab: 'market',
            marketTradeTab: 'copy',
          }));
        }}
        className={`relative min-h-[52px] px-1 py-1.5 rounded-xl flex flex-col items-center justify-center gap-0.5 transition active:scale-95 ${
          state.activeTab === 'market' && state.marketTradeTab === 'copy'
            ? 'bg-sky-500/20 border border-sky-400/55 text-sky-200'
            : 'bg-[#070a12] hover:bg-slate-800/80 border border-slate-800/90 text-slate-300'
        }`}
      >
        <Users className="w-4 h-4 text-sky-300 shrink-0" />
        <span className="text-[10px] font-bold truncate max-w-full leading-tight">
          {t.marketTabCopy}
        </span>
        {state.activeCopy && (
          <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-sky-400" />
        )}
      </button>
    </div>
  );

  const p2pMenuColumn = (
    <div className="rounded-2xl bg-[#0c101b] border border-slate-700/90 p-1 shadow-2xl flex flex-col gap-1 screen-enter">
      <button
        type="button"
        onClick={() => {
          playSfx('click');
          setOpenNavMenu(null);
          setP2PSubtab('deals');
          updateAndSave((s) => ({ ...s, activeTab: 'p2p' }));
        }}
        className={`relative min-h-[52px] px-1 py-1.5 rounded-xl flex flex-col items-center justify-center gap-0.5 transition active:scale-95 ${
          state.activeTab === 'p2p' && p2pSubtab === 'deals'
            ? 'bg-emerald-500/15 border border-emerald-400/50 text-emerald-300'
            : 'bg-[#070a12] hover:bg-slate-800/80 border border-slate-800/90 text-slate-300'
        }`}
      >
        <ShieldCheck className="w-4 h-4 shrink-0" />
        <span className="text-[10px] font-bold truncate max-w-full leading-tight">
          {t.p2pTabDeals}
        </span>
      </button>

      <button
        type="button"
        onClick={() => {
          playSfx('click');
          setOpenNavMenu(null);
          setP2PSubtab('orders');
          updateAndSave((s) => ({ ...s, activeTab: 'p2p' }));
        }}
        className={`relative min-h-[52px] px-1 py-1.5 rounded-xl flex flex-col items-center justify-center gap-0.5 transition active:scale-95 ${
          state.activeTab === 'p2p' && p2pSubtab === 'orders'
            ? 'bg-indigo-500/20 border border-indigo-400/55 text-indigo-200'
            : 'bg-[#070a12] hover:bg-slate-800/80 border border-slate-800/90 text-slate-300'
        }`}
      >
        <ListOrdered className="w-4 h-4 text-indigo-300 shrink-0" />
        <span className="text-[10px] font-bold truncate max-w-full leading-tight">
          {t.p2pTabOrders}
        </span>
        {state.userP2pOrders.length > 0 && (
          <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-indigo-400" />
        )}
      </button>

      <button
        type="button"
        onClick={() => {
          playSfx('click');
          setOpenNavMenu(null);
          setP2PSubtab('log');
          updateAndSave((s) => ({ ...s, activeTab: 'p2p' }));
        }}
        className={`relative min-h-[52px] px-1 py-1.5 rounded-xl flex flex-col items-center justify-center gap-0.5 transition active:scale-95 ${
          state.activeTab === 'p2p' && p2pSubtab === 'log'
            ? 'bg-sky-500/20 border border-sky-400/55 text-sky-200'
            : 'bg-[#070a12] hover:bg-slate-800/80 border border-slate-800/90 text-slate-300'
        }`}
      >
        <History className="w-4 h-4 text-slate-300 shrink-0" />
        <span className="text-[10px] font-bold truncate max-w-full leading-tight">
          {t.p2pTabLog}
        </span>
      </button>
    </div>
  );

  const cityMenuColumn = (
    <div className="rounded-2xl bg-[#0c101b] border border-slate-700/90 p-1 shadow-2xl flex flex-col gap-1 screen-enter">
      <button
        type="button"
        onClick={() => {
          playSfx('click');
          setOpenNavMenu(null);
          updateAndSave((s) => ({ ...s, activeTab: 'city', citySubtab: 'shop' }));
        }}
        className={`relative min-h-[52px] px-1 py-1.5 rounded-xl flex flex-col items-center justify-center gap-0.5 transition active:scale-95 ${
          state.activeTab === 'city' && state.citySubtab === 'shop'
            ? 'bg-emerald-500/15 border border-emerald-400/50 text-emerald-300'
            : 'bg-[#070a12] hover:bg-slate-800/80 border border-slate-800/90 text-slate-300'
        }`}
      >
        <ShoppingBag className="w-4 h-4 text-amber-300 shrink-0" />
        <span className="text-[10px] font-bold truncate max-w-full leading-tight">
          {t.cityShopTab}
        </span>
      </button>

      <button
        type="button"
        onClick={() => {
          playSfx('click');
          setOpenNavMenu(null);
          updateAndSave((s) => ({ ...s, activeTab: 'city', citySubtab: 'money' }));
        }}
        className={`relative min-h-[52px] px-1 py-1.5 rounded-xl flex flex-col items-center justify-center gap-0.5 transition active:scale-95 ${
          state.activeTab === 'city' && state.citySubtab === 'money'
            ? 'bg-sky-500/20 border border-sky-400/55 text-sky-200'
            : 'bg-[#070a12] hover:bg-slate-800/80 border border-slate-800/90 text-slate-300'
        }`}
      >
        <Banknote className="w-4 h-4 text-sky-300 shrink-0" />
        <span className="text-[10px] font-bold truncate max-w-full leading-tight">
          {state.lang === 'en' ? 'Bank' : 'Банк'}
        </span>
        {state.activeSideJob && (
          <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-sky-400" />
        )}
      </button>
    </div>
  );

  const casinoMenuColumn = (
    <div className="rounded-2xl bg-[#0c101b] border border-slate-700/90 p-1 shadow-2xl flex flex-col gap-1 screen-enter">
      <button
        type="button"
        disabled={state.spinning}
        onClick={() => {
          playSfx('click');
          setOpenNavMenu(null);
          updateAndSave((s) => ({ ...s, activeTab: 'casino', casinoMode: 'slots' }));
        }}
        className={`relative min-h-[44px] px-1 py-1 rounded-xl flex flex-col items-center justify-center gap-0.5 transition active:scale-95 disabled:opacity-50 ${
          state.activeTab === 'casino' && state.casinoMode === 'slots'
            ? 'bg-fuchsia-500/20 border border-fuchsia-400/55 text-fuchsia-200'
            : 'bg-[#070a12] hover:bg-slate-800/80 border border-slate-800/90 text-slate-300'
        }`}
      >
        <Dices className="w-4 h-4 text-fuchsia-300 shrink-0" />
        <span className="text-[10px] font-bold truncate max-w-full leading-tight">
          {t.modeSlots}
        </span>
      </button>

      <button
        type="button"
        disabled={state.spinning}
        onClick={() => {
          playSfx('click');
          setOpenNavMenu(null);
          updateAndSave((s) => ({ ...s, activeTab: 'casino', casinoMode: 'crash' }));
        }}
        className={`relative min-h-[44px] px-1 py-1 rounded-xl flex flex-col items-center justify-center gap-0.5 transition active:scale-95 disabled:opacity-50 ${
          state.activeTab === 'casino' && state.casinoMode === 'crash'
            ? 'bg-emerald-500/15 border border-emerald-400/50 text-emerald-300'
            : 'bg-[#070a12] hover:bg-slate-800/80 border border-slate-800/90 text-slate-300'
        }`}
      >
        <TrendingUp className="w-4 h-4 text-emerald-300 shrink-0" />
        <span className="text-[10px] font-bold truncate max-w-full leading-tight">
          {t.modeCrash}
        </span>
        {state.crashBet && (
          <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-emerald-400" />
        )}
      </button>

      <button
        type="button"
        disabled={state.spinning}
        onClick={() => {
          playSfx('click');
          setOpenNavMenu(null);
          updateAndSave((s) => ({ ...s, activeTab: 'casino', casinoMode: 'mines' }));
        }}
        className={`relative min-h-[44px] px-1 py-1 rounded-xl flex flex-col items-center justify-center gap-0.5 transition active:scale-95 disabled:opacity-50 ${
          state.activeTab === 'casino' && state.casinoMode === 'mines'
            ? 'bg-amber-500/20 border border-amber-400/55 text-amber-200'
            : 'bg-[#070a12] hover:bg-slate-800/80 border border-slate-800/90 text-slate-300'
        }`}
      >
        <Bomb className="w-4 h-4 text-amber-300 shrink-0" />
        <span className="text-[10px] font-bold truncate max-w-full leading-tight">
          {t.modeMines}
        </span>
        {state.activeMines && (
          <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-amber-400" />
        )}
      </button>

      <button
        type="button"
        disabled={state.spinning}
        onClick={() => {
          playSfx('click');
          setOpenNavMenu(null);
          updateAndSave((s) => ({ ...s, activeTab: 'casino', casinoMode: 'dice' }));
        }}
        className={`relative min-h-[44px] px-1 py-1 rounded-xl flex flex-col items-center justify-center gap-0.5 transition active:scale-95 disabled:opacity-50 ${
          state.activeTab === 'casino' && state.casinoMode === 'dice'
            ? 'bg-cyan-500/20 border border-cyan-400/55 text-cyan-200'
            : 'bg-[#070a12] hover:bg-slate-800/80 border border-slate-800/90 text-slate-300'
        }`}
      >
        <Dice5 className="w-4 h-4 text-cyan-300 shrink-0" />
        <span className="text-[10px] font-bold truncate max-w-full leading-tight">
          {t.modeDice}
        </span>
      </button>

      <button
        type="button"
        disabled={state.spinning}
        onClick={() => {
          playSfx('click');
          setOpenNavMenu(null);
          updateAndSave((s) => ({ ...s, activeTab: 'casino', casinoMode: 'wheel' }));
        }}
        className={`relative min-h-[44px] px-1 py-1 rounded-xl flex flex-col items-center justify-center gap-0.5 transition active:scale-95 disabled:opacity-50 ${
          state.activeTab === 'casino' && state.casinoMode === 'wheel'
            ? 'bg-amber-500/20 border border-amber-400/55 text-amber-200'
            : 'bg-[#070a12] hover:bg-slate-800/80 border border-slate-800/90 text-slate-300'
        }`}
      >
        <Disc className="w-4 h-4 text-amber-300 shrink-0" />
        <span className="text-[10px] font-bold truncate max-w-full leading-tight">
          {t.modeWheel}
        </span>
      </button>
    </div>
  );

  const navMenuColumns: Record<'market' | 'p2p' | 'city' | 'casino', React.ReactNode> = {
    market: marketMenuColumn,
    p2p: p2pMenuColumn,
    city: cityMenuColumn,
    casino: casinoMenuColumn,
  };

  const [tourTab, setTourTab] = useState<TabId | null>(null);
  const listingRound = getListingRoundState(nowMs);

  return (
    <div className="min-h-screen bg-[#070910] text-slate-100">
      {toast && (
        <div className="fixed top-3 left-1/2 -translate-x-1/2 z-[110] pointer-events-none max-w-[92vw]">
          <div className="px-4 py-2 rounded-xl bg-slate-900/95 border border-emerald-400/40 text-xs font-bold text-white shadow-2xl backdrop-blur-md text-center">
            {toast}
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

      <div className="max-w-6xl mx-auto px-2.5 sm:px-4 pt-2 sm:pt-3 safe-pb space-y-2 sm:space-y-3">
        <HeaderBar
          state={state}
          coins={coins}
          playerName={playerName}
          tgActive={telegram.isActive()}
          forceExpanded={Boolean(tourTab)}
          unreadDmCount={dmUnreadCount}
          onOpenProfile={() => {
            playSfx('click');
            setProfileOpen(true);
          }}
          onOpenTour={() => {
            playSfx('click');
            setMoreMenuOpen(false);
            setOpenNavMenu(null);
            setTourTab(state.activeTab);
          }}
          onOpenChat={() => {
            playSfx('click');
            setMoreMenuOpen(false);
            setOpenNavMenu(null);
            if (dmUnreadCount > 0 && !state.unreadChat && !(hasClan(state) && state.unreadClanChat)) {
              setActiveDmPeer(null);
              setChatChannel('dm');
            } else if (hasClan(state) && state.unreadClanChat && !state.unreadChat) {
              setChatChannel('clan');
            } else {
              setChatChannel('global');
            }
            setChatOpen(true);
          }}
          onSleep={handleSleep}
          onOpenRoadmap={() => {
            playSfx('click');
            setRoadmapOpen(true);
          }}
        />

        {/* Desktop 2-column cockpit / Mobile single column */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 sm:gap-3 items-start">
          <main className="lg:col-span-8 space-y-2 sm:space-y-3">
            {/* Desktop Tab Strip: 4 primary tabs (with popout menus) + 5th More Popover */}
            <nav className="relative z-40 hidden lg:grid grid-cols-5 gap-1.5 p-1.5 rounded-2xl bg-[#0c101b] border border-slate-800/90">
              {mainNavItems.map((item) => {
                const navKey = item.id as 'market' | 'p2p' | 'city' | 'casino';
                const active = state.activeTab === item.id;
                const menuOpen = openNavMenu === navKey;
                const locked =
                  (item.id === 'p2p' && !unlockedFeatures.p2p) ||
                  (item.id === 'casino' && !unlockedFeatures.casino);
                const dotColor =
                  item.id === 'market'
                    ? state.activeListing
                      ? 'bg-indigo-400'
                      : state.activeCopy
                        ? 'bg-sky-400'
                        : state.activeOption
                          ? 'bg-amber-400'
                          : null
                    : item.id === 'p2p' && state.userP2pOrders.length > 0
                      ? 'bg-indigo-400'
                      : item.id === 'city' && state.activeSideJob
                        ? 'bg-sky-400'
                        : item.id === 'casino' && (state.crashBet || state.activeMines)
                          ? state.crashBet
                            ? 'bg-emerald-400'
                            : 'bg-amber-400'
                          : null;

                return (
                  <div key={item.id} className="relative">
                    <button
                      type="button"
                      data-tour={`nav-${item.id}`}
                      onClick={() => {
                        if (item.id === 'p2p' && !unlockedFeatures.p2p) {
                          handleLockedFeature('p2p');
                          return;
                        }
                        if (item.id === 'casino' && !unlockedFeatures.casino) {
                          handleLockedFeature('casino');
                          return;
                        }
                        playSfx('click');
                        setMoreMenuOpen(false);
                        setOpenNavMenu((prev) => (prev === navKey ? null : navKey));
                      }}
                      aria-expanded={locked ? undefined : menuOpen}
                      className={`w-full relative min-h-[42px] px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition whitespace-nowrap ${
                        active || menuOpen
                          ? 'bg-emerald-500/15 border border-emerald-400/45 text-emerald-300'
                          : locked
                            ? 'text-slate-600 hover:text-slate-400'
                            : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {locked ? <Lock className="w-3.5 h-3.5" /> : item.icon}
                      <span>{item.label}</span>
                      {dotColor && <span className={`w-2 h-2 rounded-full shrink-0 ${dotColor}`} />}
                    </button>
                    {menuOpen && (
                      <div className="absolute left-0 right-0 top-[calc(100%+10px)] z-50">
                        {navMenuColumns[navKey]}
                      </div>
                    )}
                  </div>
                );
              })}

              <button
                type="button"
                onClick={() => {
                  playSfx('click');
                  setOpenNavMenu(null);
                  setMoreMenuOpen((v) => !v);
                }}
                aria-expanded={moreMenuOpen}
                className={`relative min-h-[42px] px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition whitespace-nowrap ${
                  isMoreActive
                    ? 'bg-emerald-500/15 border border-emerald-400/45 text-emerald-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <LayoutGrid className="w-4 h-4" />
                <span>{t.navMore}</span>
                {hasMoreAlert && (
                  <span className="w-2 h-2 rounded-full bg-amber-400 shrink-0" />
                )}
              </button>

              {moreMenuOpen && (
                <div className="hidden lg:block absolute right-0 top-[calc(100%+8px)] w-80 z-50 rounded-2xl bg-[#0c101b] border border-slate-700/90 p-3 shadow-2xl space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-white">{t.moreMenuTitle}</span>
                    <button
                      type="button"
                      onClick={() => setMoreMenuOpen(false)}
                      className="w-7 h-7 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  {moreMenuGrid}
                </div>
              )}
            </nav>

            <StreetEventBadge
              state={state}
              onOpen={() => {
                playSfx('click');
                setStreetEventOpen(true);
              }}
            />

            {state.activeTab === 'market' &&
              (state.marketTradeTab === 'listing' ? (
                <ListingPanel
                  state={state}
                  coins={coins}
                  round={listingRound}
                  onSetStake={handleSetListingStake}
                  onEnterListing={handleEnterListing}
                  onSellListing={handleSellListing}
                />
              ) : state.marketTradeTab === 'copy' ? (
                <CopyTradePanel
                  state={state}
                  coins={coins}
                  nowMs={nowMs}
                  liveTop={liveTop}
                  liveCopyTraders={liveCopyTraders}
                  onSetStake={handleSetCopyStake}
                  onSetStopLoss={handleSetCopyStopLoss}
                  onStartCopy={handleStartCopyTrade}
                  onStopCopy={handleStopCopyTrade}
                  onInspectPlayer={handleInspectPlayer}
                  onOpenTop={() => handleSwitchTab('social', undefined, 'top')}
                />
              ) : (
                <MarketPanel
                  state={state}
                  coins={coins}
                  nowMs={nowMs}
                  priceTickSeq={simSubTickRef.current}
                  futuresUnlocked={unlockedFeatures.futures}
                  limitOrdersUnlocked={unlockedFeatures.limit_orders}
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
              ))}

            {state.activeTab === 'casino' && (
              <CasinoPanel
                state={state}
                reels={reels}
                reelWin={reelWin}
                crashRound={crashRound}
                lastMinesReveal={lastMinesReveal}
                lastDiceRoll={lastDiceRoll}
                diceHistory={diceHistory}
                diceRotation={diceRotation}
                diceRolling={diceRolling}
                wheelRotationDeg={wheelRotationDeg}
                wheelSelectedSector={wheelSelectedSector}
                wheelResult={wheelResult}
                onSetBet={(amt) => {
                  playSfx('click');
                  updateAndSave((s) => ({ ...s, bet: amt, crashBetAmount: Math.min(100, amt) }));
                }}
                onSpinSlots={handleSpinSlots}
                onSetCrashBetAmount={(amt) => {
                  if (crashRound.phase !== 'betting' || state.crashBet?.roundId === crashRound.roundId) return;
                  updateAndSave((s) => ({ ...s, crashBetAmount: Math.max(1, Math.min(100, amt)) }));
                }}
                onCrashAction={handleCrashAction}
                onShareCrashBet={handleShareCrashBet}
                onStartMines={handleStartMines}
                onPickMine={handlePickMine}
                onCashoutMines={handleCashoutMines}
                onRollDice={handleRollDice}
                onSelectWheelSector={handleSelectWheelSector}
                onSpinWheel={handleSpinWheel}
              />
            )}

            {state.activeTab === 'p2p' && (
              <P2PPanel
                state={state}
                coins={coins}
                subtab={p2pSubtab}
                onBuyEscrow={handleBuyEscrowP2P}
                onBuyRisky={handleBuyRiskyP2P}
                onCreateOrder={handleCreateUserOrder}
                onCancelOrder={handleCancelUserOrder}
              />
            )}

            {state.activeTab === 'city' &&
              (state.citySubtab === 'shop' ? (
                <ShopPanel
                  state={state}
                  onBuyConsumable={handleBuyConsumable}
                  onBuyUpgrade={handleBuyUpgrade}
                  onBuyHousing={handleBuyHousing}
                  onBuyCar={handleBuyCar}
                />
              ) : (
                <MoneyPanel
                  state={state}
                  coins={coins}
                  nowMs={nowMs}
                  onBorrow={handleBorrow}
                  onRepay={handleRepay}
                  onSideJob={handleSideJob}
                />
              ))}

            {state.activeTab === 'donate' && (
              <DonatePanel
                state={state}
                playerName={playerName}
                nowMs={nowMs}
                busySkuId={busyDonateSkuId}
                onBuySku={handleBuyDonateSku}
                onEquipCosmetic={handleEquipCosmetic}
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
                onInspectPlayer={handleInspectPlayer}
              />
            )}

            {state.activeTab === 'social' && (
              <SocialPanel
                state={state}
                coins={coins}
                playerName={playerName}
                nowMs={nowMs}
                liveTop={liveTop}
                liveClans={liveClans}
                onSetSubtab={(sub: SocialSubtab) => {
                  playSfx('click');
                  updateAndSave((s) => ({ ...s, socialSubtab: sub }));
                }}
                onShare={handleShareProfile}
                onEquipCosmetic={handleEquipCosmetic}
                onInspectPlayer={handleInspectPlayer}
              />
            )}

            {state.activeTab === 'clans' && (
              <ClanPanel
                state={state}
                coins={coins}
                playerName={playerName}
                nowMs={nowMs}
                liveClans={liveClans}
                liveRoster={liveClanRoster}
                creatingClan={creatingClan}
                joiningTag={joiningClanTag}
                onJoinSyndicate={handleJoinSyndicate}
                onLeaveSyndicate={handleLeaveSyndicate}
                onCreateSyndicate={handleCreateCustomSyndicate}
                onContributeClan={handleContributeClan}
                onBuyClanUpgrade={handleBuyClanUpgrade}
                onOpenClanChat={handleOpenClanChat}
                onJumpToWhale={handleJumpToWhale}
                onInspectPlayer={handleInspectPlayer}
              />
            )}
          </main>

          <div className="lg:col-span-4">
            <PortfolioSidebar
              state={state}
              coins={coins}
              unreadDmCount={dmUnreadCount}
              onOpenChat={() => {
                playSfx('click');
                if (dmUnreadCount > 0 && !state.unreadChat) {
                  setActiveDmPeer(null);
                  setChatChannel('dm');
                } else {
                  setChatChannel('global');
                }
                setChatOpen(true);
              }}
            />
          </div>
        </div>
      </div>

      {/* Mobile Upward Popout Menu Backdrop + Drawer */}
      {moreMenuOpen && (
        <>
          <div
            onClick={() => setMoreMenuOpen(false)}
            className="lg:hidden fixed inset-0 z-30 bg-black/60 backdrop-blur-[2px]"
          />
          <div className="lg:hidden fixed inset-x-2.5 bottom-[calc(64px+env(safe-area-inset-bottom)+8px)] z-50 rounded-2xl bg-[#0c101b] border border-slate-700/90 p-3 shadow-2xl space-y-2.5 screen-enter">
            <div className="flex items-center justify-between gap-2 px-0.5">
              <span className="text-xs font-bold text-white">{t.moreMenuTitle}</span>
              <button
                type="button"
                onClick={() => setMoreMenuOpen(false)}
                className="w-7 h-7 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            {moreMenuGrid}
          </div>
        </>
      )}

      {/* Backdrop when a bottom/top nav column popout is open */}
      {openNavMenu && (
        <div
          onClick={() => setOpenNavMenu(null)}
          className="fixed inset-0 z-30 bg-black/45 backdrop-blur-[1px]"
        />
      )}

      {/* Mobile Fixed Bottom Nav — 4 main tabs (with popout menus) + 5th upward More popout */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-[#070910]/95 border-t border-slate-800/90 backdrop-blur-md safe-bottom-nav">
        <div className="max-w-3xl mx-auto grid grid-cols-5 gap-0.5 px-1 pt-1.5">
          {mainNavItems.map((item) => {
            const navKey = item.id as 'market' | 'p2p' | 'city' | 'casino';
            const active = state.activeTab === item.id;
            const menuOpen = openNavMenu === navKey;
            const primary = item.id === 'market';
            const locked =
              (item.id === 'p2p' && !unlockedFeatures.p2p) ||
              (item.id === 'casino' && !unlockedFeatures.casino);
            const dotColor =
              item.id === 'market'
                ? state.activeListing
                  ? 'bg-indigo-400'
                  : state.activeCopy
                    ? 'bg-sky-400'
                    : state.activeOption
                      ? 'bg-amber-400'
                      : null
                : item.id === 'p2p' && state.userP2pOrders.length > 0
                  ? 'bg-indigo-400'
                  : item.id === 'city' && state.activeSideJob
                    ? 'bg-sky-400'
                    : item.id === 'casino' && (state.crashBet || state.activeMines)
                      ? state.crashBet
                        ? 'bg-emerald-400'
                        : 'bg-amber-400'
                      : null;

            return (
              <div key={item.id} className="relative">
                {menuOpen && (
                  <div className="absolute left-0 right-0 bottom-[calc(100%+12px)] z-50">
                    {navMenuColumns[navKey]}
                  </div>
                )}
                <button
                  type="button"
                  data-tour={`nav-${item.id}`}
                  onClick={() => {
                    if (item.id === 'p2p' && !unlockedFeatures.p2p) {
                      handleLockedFeature('p2p');
                      return;
                    }
                    if (item.id === 'casino' && !unlockedFeatures.casino) {
                      handleLockedFeature('casino');
                      return;
                    }
                    playSfx('click');
                    setMoreMenuOpen(false);
                    setOpenNavMenu((prev) => (prev === navKey ? null : navKey));
                  }}
                  aria-expanded={locked ? undefined : menuOpen}
                  aria-current={active ? 'page' : undefined}
                  className={`w-full relative min-h-[52px] flex flex-col items-center justify-center gap-0.5 rounded-xl transition active:scale-95 ${
                    active || menuOpen
                      ? 'text-emerald-300 bg-emerald-500/12'
                      : locked
                        ? 'text-slate-600'
                        : primary
                          ? 'text-emerald-500/80 active:text-emerald-300'
                          : 'text-slate-400 active:text-slate-200'
                  }`}
                >
                  {active && <span className="absolute top-0 h-0.5 w-6 rounded-full bg-emerald-400" />}
                  {locked ? <Lock className="w-3.5 h-3.5" /> : item.icon}
                  <span className="text-[11px] font-bold truncate max-w-full px-0.5">{item.label}</span>
                  {dotColor && <span className={`absolute top-2 right-3 w-2 h-2 rounded-full ${dotColor}`} />}
                </button>
              </div>
            );
          })}

          <button
            type="button"
            onClick={() => {
              playSfx('click');
              setOpenNavMenu(null);
              setMoreMenuOpen((v) => !v);
            }}
            aria-expanded={moreMenuOpen}
            className={`relative min-h-[52px] flex flex-col items-center justify-center gap-0.5 rounded-xl transition active:scale-95 ${
              isMoreActive
                ? 'text-emerald-300 bg-emerald-500/12'
                : 'text-slate-400 active:text-slate-200'
            }`}
          >
            {isMoreActive && <span className="absolute top-0 h-0.5 w-6 rounded-full bg-emerald-400" />}
            <LayoutGrid className="w-4 h-4" />
            <span className="text-[11px] font-bold truncate max-w-full px-0.5">
              {t.navMore}
            </span>
            {hasMoreAlert && (
              <span className="absolute top-2 right-3 w-2 h-2 rounded-full bg-amber-400" />
            )}
          </button>
        </div>
      </nav>

      {/* Modals */}
      <TutorialModal
        state={state}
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
              ...(nextCfg?.tab ? { activeTab: nextCfg.tab } : {}),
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
            ...(prevCfg?.tab ? { activeTab: prevCfg.tab } : {}),
            ...(prevCfg?.citySubtab ? { citySubtab: prevCfg.citySubtab } : {}),
          }));
        }}
        onSkip={() => {
          playSfx('click');
          updateAndSave((s) => ({ ...s, tutorialDone: true, tutorialStep: TUTORIAL_STEPS }));
        }}
      />

      <FeatureUnlockModal
        featureId={pendingUnlockId}
        lang={state.lang}
        onDismiss={handleDismissFeatureUnlock}
      />

      <TabTour
        state={state}
        tab={tourTab}
        onPrepare={handleTourPrepare}
        onClose={() => {
          playSfx('click');
          setTourTab(null);
        }}
      />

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

      <SettingsModal
        open={settingsOpen}
        state={state}
        tgActive={telegram.isActive()}
        authUserId={getAuthUserId() ?? telegram.getUserInfo()?.id ?? null}
        isAdmin={sessionReady && getIsAdmin()}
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
        onOpenAdmin={() => {
          playSfx('click');
          setSettingsOpen(false);
          setAdminOpen(true);
        }}
      />

      {sessionReady && getIsAdmin() && (
        <AdminPanelModal
          open={adminOpen}
          lang={state.lang}
          selfUserId={getAuthUserId()}
          onClose={() => setAdminOpen(false)}
          onSelfGranted={(nextState) => {
            const hydrated = hydrateState({
              state: nextState as Partial<GameState>,
              coins: coinsRef.current,
            });
            setState(hydrated.state);
            persist(hydrated.state, coinsRef.current);
            playSfx('win');
          }}
        />
      )}

      <HelpModal open={helpOpen} lang={state.lang} onClose={() => setHelpOpen(false)} />

      <DailyTasksModal
        open={dailyOpen}
        state={state}
        onClose={() => setDailyOpen(false)}
        onClaimTask={handleClaimTask}
        onClaimStreak={handleClaimStreak}
      />

      <RoadmapModal
        open={roadmapOpen}
        state={state}
        coins={coins}
        onClose={() => setRoadmapOpen(false)}
        onNavigate={handleSwitchTab}
      />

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

      <ChatModal
        open={chatOpen}
        state={state}
        nowMs={nowMs}
        initialChannel={chatChannel}
        dmThreads={dmThreads}
        dmUnreadCount={dmUnreadCount}
        activeDmPeer={activeDmPeer}
        dmMessages={dmMessages}
        dmLoading={dmLoading}
        hasOnlineSession={sessionReady}
        onChannelChange={(ch) => {
          setChatChannel(ch);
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
        onInspectPlayer={handleInspectPlayer}
        onSelectDmPeer={(peer) => {
          setActiveDmPeer(peer);
          if (!peer) setDmMessages([]);
        }}
        onOpenDmPeerProfile={handleOpenDmPeerProfile}
        onSendDm={handleSendDm}
        onSend={handleSendChat}
        onClose={() => setChatOpen(false)}
      />

      <PlayerActionModal
        open={Boolean(actionSheetTarget)}
        lang={state.lang}
        target={actionSheetTarget}
        onOpenProfile={handleActionOpenProfile}
        onOpenDm={handleActionOpenDm}
        onClose={() => setActionSheetTarget(null)}
      />

      <PlayerProfileModal
        open={Boolean(inspectedTarget)}
        lang={state.lang}
        profile={inspectedProfile}
        loading={inspectedLoading}
        error={inspectedError}
        fallbackNick={inspectedTarget?.nick}
        fallbackAvatar={inspectedTarget?.avatar}
        onMessagePlayer={handleOpenDmWithPeer}
        onClose={() => setInspectedTarget(null)}
      />

      <MobilePortfolioModal
        open={portfolioOpen}
        state={state}
        coins={coins}
        onClose={() => setPortfolioOpen(false)}
      />

      <WorkShiftOverlay
        state={state}
        nowMs={nowMs}
        unreadDmCount={dmUnreadCount}
        onOpenChat={() => {
          playSfx('click');
          if (dmUnreadCount > 0 && !state.unreadChat && !(hasClan(state) && state.unreadClanChat)) {
            setActiveDmPeer(null);
            setChatChannel('dm');
          } else if (hasClan(state) && state.unreadClanChat && !state.unreadChat) {
            setChatChannel('clan');
          } else {
            setChatChannel('global');
          }
          setChatOpen(true);
        }}
      />

      <SleepOverlay state={state} />

      <GameOverModal
        state={state}
        coins={coins}
        onRestart={handleRestartGame}
        onShare={handleShareProfile}
      />
    </div>
  );
}
