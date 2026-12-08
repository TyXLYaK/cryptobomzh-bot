import type React from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { buildSyncPayload, mergeRemoteChatList, formatRemoteChatMessage } from '../core/achievements';
import type { CommandResult, GameCommand } from '../core/commands';
import { extractIncomingTrafficSource } from '../core/attribution';
import { buildBundle, hydrateFromRaw, hydrateState, parseSave } from '../core/save';
import { CLAN_ICONS, CLOUD_KEY } from '../data/gameData';
import type {
  ChatMessage,
  ClanRoleId,
  ClanRoleLabels,
  Coin,
  CopyTraderProfile,
  CustomSyndicate,
  GameState,
} from '../types/game';
import type { PlayerActionTarget } from '../components/Modals';
import {
  auth,
  bindReferralRemote,
  clearSession,
  consumeInitialAuthSave,
  createClanRemote,
  fetchChatMessages,
  fetchClanInvites,
  fetchClanRosterDetails,
  fetchClans,
  fetchCopyTraders,
  fetchDmMessages,
  fetchDmThreads,
  fetchLeaderboardSnapshot,
  fetchPlayerProfile,
  fetchReferralStatus,
  fetchSavedStateWithStatus,
  getActiveSaveStorageKey,
  getAuthUserId,
  getLocalSaveOwnerUserId,
  getSelectedServerRegion,
  getServerReferralCode,
  hasSession,
  inviteToClanRemote,
  joinClanRemote,
  kickClanMemberRemote,
  leaveClanRemote,
  queueSync,
  respondClanInviteRemote,
  sendChatMessage,
  sendDirectMessage,
  setClanMemberRoleRemote,
  setLocalSaveOwnerUserId,
  setSyncViolationHandler,
  syncNow,
  transferClanLeaderRemote,
  updateClanRemote,
  updateClanRoleNamesRemote,
  type ClanInviteRow,
  type SyncViolationInfo,
  type DmPeer,
  type DmThread,
  type LeaderboardSnapshot,
  type LeaderRow,
  type PublicPlayerProfile,
  type RemoteClan,
  type RemoteClanMember,
  type RemoteDirectMessage,
} from '../utils/api';
import {
  createInitialCoins,
  createInitialState,
  getPlayerClanRole,
  getSeasonClockState,
  hasClan,
} from '../utils/gameEngine';
import { soundFx, type SoundKind } from '../utils/soundFx';
import { telegram } from '../utils/telegram';

interface UseSocialSyncParams {
  state: GameState;
  stateRef: React.MutableRefObject<GameState>;
  coinsRef: React.MutableRefObject<Coin[]>;
  playerName: string;
  chatOpen: boolean;
  setChatOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setProfileOpen: React.Dispatch<React.SetStateAction<boolean>>;
  modalOpenRef: React.MutableRefObject<{ chatOpen: boolean }>;
  onTelegramBack: () => void;
  setState: React.Dispatch<React.SetStateAction<GameState>>;
  setCoins: React.Dispatch<React.SetStateAction<Coin[]>>;
  updateAndSave: (updater: (prev: GameState) => GameState, nextCoins?: Coin[]) => void;
  dispatch: (cmd: GameCommand) => CommandResult;
  persist: (nextState: GameState, nextCoins: Coin[]) => void;
  notify: (msg: string) => void;
  playSfx: (kind: SoundKind, extra?: { mult?: number }) => void;
  onAutoAuthenticated?: () => void;
  onSessionExpired?: () => void;
  deferAutoAuth?: boolean;
}

export interface ClanCapacityInfo {
  maxMembers: number;
  clanLevel: number;
  deputyCount: number;
  officerCount: number;
  deputyLimit: number;
  officerLimit: number;
}

export function useSocialSync({
  state,
  stateRef,
  coinsRef,
  playerName,
  chatOpen,
  setChatOpen,
  setProfileOpen,
  modalOpenRef,
  onTelegramBack,
  setState,
  setCoins,
  updateAndSave,
  dispatch,
  persist,
  notify,
  playSfx,
  onAutoAuthenticated,
  onSessionExpired,
  deferAutoAuth = false,
}: UseSocialSyncParams) {
  const onAutoAuthenticatedRef = useRef(onAutoAuthenticated);
  onAutoAuthenticatedRef.current = onAutoAuthenticated;
  const onSessionExpiredRef = useRef(onSessionExpired);
  onSessionExpiredRef.current = onSessionExpired;
  const deferAutoAuthRef = useRef(deferAutoAuth);
  deferAutoAuthRef.current = deferAutoAuth;
  const [sessionReady, setSessionReady] = useState(() => hasSession());
  const [hydratingAuth, setHydratingAuth] = useState(false);
  const [chatChannel, setChatChannel] = useState<'global' | 'clan' | 'dm'>('global');
  const [dmThreads, setDmThreads] = useState<DmThread[]>([]);
  const [dmUnreadCount, setDmUnreadCount] = useState(0);
  const [activeDmPeer, setActiveDmPeer] = useState<DmPeer | null>(null);
  const [dmMessages, setDmMessages] = useState<RemoteDirectMessage[]>([]);
  const [dmLoading, setDmLoading] = useState(false);
  const [liveTop, setLiveTop] = useState<LeaderRow[] | null>(null);
  const [liveTopMeta, setLiveTopMeta] = useState<Omit<LeaderboardSnapshot, 'rows'> | null>(null);
  const [liveCopyTraders, setLiveCopyTraders] = useState<CopyTraderProfile[] | null>(null);
  const [liveClans, setLiveClans] = useState<RemoteClan[] | null>(null);
  const [liveClanRoster, setLiveClanRoster] = useState<RemoteClanMember[] | null>(null);
  const [clanCapacityInfo, setClanCapacityInfo] = useState<ClanCapacityInfo | null>(null);
  const [clanInvites, setClanInvites] = useState<ClanInviteRow[]>([]);
  const [creatingClan, setCreatingClan] = useState(false);
  const [joiningClanTag, setJoiningClanTag] = useState<string | null>(null);
  const [actionSheetTarget, setActionSheetTarget] = useState<PlayerActionTarget | null>(null);
  const [inspectedTarget, setInspectedTarget] = useState<{
    id: string;
    nick: string;
    avatar: string;
  } | null>(null);
  const [inspectedProfile, setInspectedProfile] = useState<PublicPlayerProfile | null>(null);
  const [inspectedLoading, setInspectedLoading] = useState(false);
  const [inspectedError, setInspectedError] = useState(false);

  const onTelegramBackRef = useRef(onTelegramBack);
  onTelegramBackRef.current = onTelegramBack;

  const lastSeenServerChatIdRef = useRef<{ global: string | null; clan: string | null }>({
    global: null,
    clan: null,
  });
  const globalChatBaselineDoneRef = useRef(false);
  const globalChatBaselineMaxNumRef = useRef<number>(0);
  const globalChatBaselineIdsRef = useRef<Set<string>>(new Set());
  const globalSessionSelfIdsRef = useRef<Set<string>>(new Set());
  const prevDmUnreadMapRef = useRef<Map<string, number> | null>(null);
  const lastSeenDmMsgIdRef = useRef<Record<string, string>>({});
  const activeDmPeerIdRef = useRef<string | null>(null);
  activeDmPeerIdRef.current = activeDmPeer?.id ?? null;
  const chatChannelRef = useRef(chatChannel);
  chatChannelRef.current = chatChannel;

  const hydrateAfterAuth = useCallback(
    async (
      mode: 'login' | 'register' | 'auto' = 'auto',
      cloudPromise: Promise<void> = Promise.resolve(),
      isCancelled: () => boolean = () => false
    ): Promise<{ ok: boolean; loadedRemote: boolean; day?: number; balance?: number }> => {
      if (isCancelled() || !hasSession()) return { ok: false, loadedRemote: false };
      setHydratingAuth(true);
      try {
        const season = getSeasonClockState(Date.now()).seasonNumber;
        const serverRefCode = getServerReferralCode();
        void fetchLeaderboardSnapshot(season, 200).then((snap) => {
          if (!isCancelled() && snap) {
            setLiveTop(snap.rows);
            setLiveTopMeta({
              totalPlayers: snap.totalPlayers,
              myRank: snap.myRank,
              myEntry: snap.myEntry,
            });
          }
        });

        const preloadedSave = consumeInitialAuthSave();
        const remotePromise = preloadedSave
          ? Promise.resolve({ ok: true as const, save: preloadedSave, authExpired: false })
          : fetchSavedStateWithStatus();
        const [remoteRes] = await Promise.all([remotePromise, cloudPromise]);
        if (isCancelled()) return { ok: false, loadedRemote: false };
        if (!hasSession() || remoteRes.authExpired) {
          setSessionReady(false);
          onSessionExpiredRef.current?.();
          return { ok: false, loadedRemote: false };
        }
        // If fetching cloud state failed due to transient network/VPN issues, never push local Day-1 state over cloud.
        if (!remoteRes.ok) {
          setSessionReady(true);
          if (mode === 'login') {
            notify(
              stateRef.current.lang === 'en'
                ? 'Could not load cloud save — check connection/VPN and reopen.'
                : 'Не удалось загрузить облачный сейв — проверь сеть/VPN и перезайди.'
            );
          }
          return { ok: false, loadedRemote: false };
        }

        const remote = remoteRes.save;
        const currentUid = getAuthUserId();
        const localOwnerUid = getLocalSaveOwnerUserId();
        const isSameOwner = Boolean(currentUid && localOwnerUid && localOwnerUid === currentUid);
        const isDifferentOwner = Boolean(currentUid && localOwnerUid && localOwnerUid !== currentUid);

        let localSavedAtMs = 0;
        try {
          const localRaw = localStorage.getItem(getActiveSaveStorageKey());
          if (localRaw) localSavedAtMs = Number(parseSave(localRaw).bundle?.savedAtMs) || 0;
        } catch {
          localSavedAtMs = 0;
        }

        const remoteSavedAtMs = remote ? Date.parse(remote.updated_at) || 0 : 0;
        const remoteStateObj =
          remote?.state && typeof remote.state === 'object'
            ? (remote.state as Record<string, unknown>)
            : null;
        const remoteStatsObj =
          remoteStateObj?.stats && typeof remoteStateObj.stats === 'object'
            ? (remoteStateObj.stats as Record<string, unknown>)
            : {};
        const remoteAdminRev = Math.floor(Number(remoteStateObj?.adminRevision) || 0);
        const localAdminRev = Math.floor(Number(stateRef.current.adminRevision) || 0);
        const localUntouched =
          stateRef.current.day <= 1 &&
          stateRef.current.stats.tradesCount === 0 &&
          stateRef.current.stats.futuresOpened === 0 &&
          stateRef.current.stats.p2pDealsCount === 0 &&
          stateRef.current.dailyStats.jobsToday === 0 &&
          !stateRef.current.tutorialDone;
        const localHasProgress =
          stateRef.current.day > 1 ||
          stateRef.current.stats.tradesCount > 0 ||
          stateRef.current.stats.futuresOpened > 0 ||
          stateRef.current.stats.p2pDealsCount > 0 ||
          stateRef.current.dailyStats.jobsToday > 0 ||
          stateRef.current.tutorialDone ||
          stateRef.current.balance > 150;
        const remoteHasProgress = Boolean(
          remoteStateObj &&
            (Number(remoteStateObj.day || 1) > 1 ||
              Number(remoteStatsObj.tradesCount || 0) > 0 ||
              Number(remoteStatsObj.jobsDone || 0) > 0 ||
              Boolean(remoteStateObj.tutorialDone) ||
              Number(remoteStateObj.balance || 0) > 150)
        );

        const isRemoteNewer = remoteSavedAtMs >= localSavedAtMs;
        // Never overwrite a local save that has real progress with an empty/untouched remote Day 1 save!
        const shouldAdoptRemote =
          Boolean(remote) &&
          !(localHasProgress && !remoteHasProgress) &&
          (!isSameOwner ||
            (remoteHasProgress && !localHasProgress) ||
            remoteAdminRev > localAdminRev ||
            (isRemoteNewer && (!localHasProgress || remoteHasProgress)) ||
            (mode === 'login' && (localUntouched || !localHasProgress)));

        let loadedRemote = false;

        if (remote && shouldAdoptRemote) {
          const remoteParsed = parseSave(
            JSON.stringify({
              version: (remote as { version?: number }).version,
              savedAtMs: remoteSavedAtMs || undefined,
              state: remote.state,
              coins: remote.coins,
            })
          );
          if (!remoteParsed.bundle) {
            setSessionReady(true);
            return { ok: false, loadedRemote: false };
          }
          const stayedOnStartScreen =
            stateRef.current.activeTab === 'market' && stateRef.current.marketTradeTab === 'spot';
          const hydrated = hydrateState(remoteParsed.bundle, undefined, {
            resetToStartScreen: stayedOnStartScreen,
          });
          const baseRemoteState = stayedOnStartScreen
            ? hydrated.state
            : {
                ...hydrated.state,
                activeTab: stateRef.current.activeTab,
                marketTradeTab: stateRef.current.marketTradeTab,
                citySubtab: stateRef.current.citySubtab,
                socialSubtab: stateRef.current.socialSubtab,
              };
          const needsRefPatch = Boolean(serverRefCode && baseRemoteState.referral.myCode !== serverRefCode);
          const syncedState = needsRefPatch
            ? { ...baseRemoteState, referral: { ...baseRemoteState.referral, myCode: serverRefCode! } }
            : baseRemoteState;
          stateRef.current = syncedState;
          coinsRef.current = hydrated.coins;
          setState(syncedState);
          setCoins(hydrated.coins);
          loadedRemote = true;
          if (currentUid) setLocalSaveOwnerUserId(currentUid);
          try {
            const serialized = JSON.stringify(buildBundle(syncedState, hydrated.coins));
            localStorage.setItem(getActiveSaveStorageKey(), serialized);
            const regionCloudKey = getSelectedServerRegion() === 'ru' ? `${CLOUD_KEY}_ru` : CLOUD_KEY;
            telegram.saveCloud(regionCloudKey, serialized);
          } catch {
            // ignore storage errors
          }
          if (needsRefPatch) {
            queueSync(buildSyncPayload(syncedState, hydrated.coins));
          }
        } else {
          let stateToSync = stateRef.current;
          let coinsToSync = coinsRef.current;
          if (!remote && isDifferentOwner) {
            // Brand-new account on this server: never bleed a previous user's local save into it.
            stateToSync = { ...createInitialState(), lang: stateRef.current.lang };
            coinsToSync = createInitialCoins();
            stateRef.current = stateToSync;
            coinsRef.current = coinsToSync;
            setState(stateToSync);
            setCoins(coinsToSync);
          }
          if (currentUid) setLocalSaveOwnerUserId(currentUid);
          if (serverRefCode && stateToSync.referral.myCode !== serverRefCode) {
            stateToSync = {
              ...stateToSync,
              referral: { ...stateToSync.referral, myCode: serverRefCode },
            };
            stateRef.current = stateToSync;
            setState(stateToSync);
          }
          try {
            const serialized = JSON.stringify(buildBundle(stateToSync, coinsToSync));
            localStorage.setItem(getActiveSaveStorageKey(), serialized);
            const regionCloudKey = getSelectedServerRegion() === 'ru' ? `${CLOUD_KEY}_ru` : CLOUD_KEY;
            telegram.saveCloud(regionCloudKey, serialized);
          } catch {
            // ignore storage errors
          }
          const ok = await syncNow(buildSyncPayload(stateToSync, coinsToSync));
          if (ok && !isCancelled()) {
            const freshSnap = await fetchLeaderboardSnapshot(season, 200);
            if (!isCancelled() && freshSnap) {
              setLiveTop(freshSnap.rows);
              setLiveTopMeta({
                totalPlayers: freshSnap.totalPlayers,
                myRank: freshSnap.myRank,
                myEntry: freshSnap.myEntry,
              });
            }
          }
        }

        if (stateRef.current.referral.referredByCode) {
          void bindReferralRemote(stateRef.current.referral.referredByCode);
        }

        setSessionReady(true);
        return {
          ok: true,
          loadedRemote,
          day: stateRef.current.day,
          balance: stateRef.current.balance,
        };
      } finally {
        setHydratingAuth(false);
      }
    },
    [coinsRef, notify, persist, setCoins, setState, stateRef]
  );

  const resetSessionState = useCallback((clearPersisted = true) => {
    clearSession(clearPersisted);
    setSessionReady(false);
    setHydratingAuth(false);
    setLiveClanRoster(null);
    setClanCapacityInfo(null);
    setClanInvites([]);
    setDmThreads([]);
    setDmUnreadCount(0);
    setActiveDmPeer(null);
    setDmMessages([]);
  }, []);

  const cloudLoadPromiseRef = useRef<Promise<void>>(Promise.resolve());
  const autoAuthSeqRef = useRef(0);

  const loadCloudForActiveRegion = useCallback(async () => {
    const regionCloudKey = getSelectedServerRegion() === 'ru' ? `${CLOUD_KEY}_ru` : CLOUD_KEY;
    const cloudRaw = await telegram.loadCloud(regionCloudKey);
    if (!cloudRaw) return;
    try {
      const localRaw = localStorage.getItem(getActiveSaveStorageKey());
      let stateToUse: GameState | null = null;
      let coinsToUse: Coin[] | null = null;
      if (!localRaw) {
        const stayedOnStartScreen =
          stateRef.current.activeTab === 'market' && stateRef.current.marketTradeTab === 'spot';
        const hydrated = hydrateFromRaw(cloudRaw, { resetToStartScreen: stayedOnStartScreen });
        if (hydrated) {
          stateToUse = stayedOnStartScreen
            ? hydrated.state
            : {
                ...hydrated.state,
                activeTab: stateRef.current.activeTab,
                marketTradeTab: stateRef.current.marketTradeTab,
                citySubtab: stateRef.current.citySubtab,
                socialSubtab: stateRef.current.socialSubtab,
              };
          coinsToUse = hydrated.coins;
          setState(stateToUse);
          setCoins(coinsToUse);
          stateRef.current = stateToUse;
          coinsRef.current = coinsToUse;
        }
      }
      const cur = stateToUse || stateRef.current;
      const curCoins = coinsToUse || coinsRef.current;
      if (cur.day > 1 || cur.balance > 150 || cur.stats.tradesCount > 0) {
        queueSync(buildSyncPayload(cur, curCoins));
      }
    } catch {
      // Ignore invalid cloud snapshot
    }
  }, [setCoins, setState, stateRef]);

  const authenticateTelegramNow = useCallback(
    async (mode: 'auto' | 'login' = 'login'): Promise<boolean> => {
      const mySeq = ++autoAuthSeqRef.current;
      const initData = telegram.getInitData();
      const retryDelays = initData ? [0, 1500, 3000, 5000] : [0];
      let authenticated = hasSession();
      for (let i = 0; i < retryDelays.length && !authenticated; i++) {
        if (autoAuthSeqRef.current !== mySeq) return false;
        if (retryDelays[i] > 0) {
          await new Promise((r) => window.setTimeout(r, retryDelays[i]));
          if (autoAuthSeqRef.current !== mySeq) return false;
        }
        authenticated = await auth(
          initData,
          telegram.getUserInfo()?.displayName,
          extractIncomingTrafficSource(telegram.getStartParam())
        );
      }
      if (autoAuthSeqRef.current !== mySeq || (!authenticated && !hasSession())) {
        return false;
      }
      const cloudPromise = loadCloudForActiveRegion();
      cloudLoadPromiseRef.current = cloudPromise;
      await hydrateAfterAuth(mode, cloudPromise, () => autoAuthSeqRef.current !== mySeq);
      if (autoAuthSeqRef.current === mySeq && hasSession()) {
        onAutoAuthenticatedRef.current?.();
        return true;
      }
      return false;
    },
    [hydrateAfterAuth, loadCloudForActiveRegion]
  );

  // Telegram Init, Auth & CloudStorage Hydration
  useEffect(() => {
    telegram.init(() => {
      onTelegramBackRef.current();
    });

    if (!deferAutoAuthRef.current) {
      if (telegram.isActive() || hasSession()) {
        void authenticateTelegramNow('auto');
      }
    }

    const handleSyncViolation = (info: SyncViolationInfo) => {
      if (info.serverState && typeof info.serverState === 'object') {
        const parsed = parseSave(
          JSON.stringify({
            state: info.serverState,
            coins: Array.isArray(info.serverCoins) ? info.serverCoins : [],
          })
        );
        if (parsed.bundle) {
          const hydrated = hydrateState(parsed.bundle);
          stateRef.current = hydrated.state;
          coinsRef.current = hydrated.coins;
          setState(hydrated.state);
          setCoins(hydrated.coins);
          try {
            const serialized = JSON.stringify(buildBundle(hydrated.state, hydrated.coins));
            localStorage.setItem(getActiveSaveStorageKey(), serialized);
            const regionCloudKey = getSelectedServerRegion() === 'ru' ? `${CLOUD_KEY}_ru` : CLOUD_KEY;
            telegram.saveCloud(regionCloudKey, serialized);
          } catch {
            // ignore storage errors
          }
        }
      }
      const isEn = stateRef.current.lang === 'en';
      if (info.banned || info.error === 'account_banned') {
        notify(
          isEn
            ? '⛔ Account blocked for data tampering'
            : '⛔ Аккаунт заблокирован за вмешательство в данные'
        );
      } else if (info.error === 'admin_sync') {
        notify(
          isEn
            ? '🔄 Account updated from server'
            : '🔄 Аккаунт обновлён сервером'
        );
      } else {
        notify(
          isEn
            ? '🛡️ Progress synchronized with verified server state'
            : '🛡️ Прогресс синхронизирован с сервером'
        );
      }
    };
    setSyncViolationHandler(handleSyncViolation);

    const unlockAudio = () => soundFx.ensureContext();
    document.addEventListener('pointerdown', unlockAudio, { once: true });
    return () => {
      autoAuthSeqRef.current += 1;
      document.removeEventListener('pointerdown', unlockAudio);
      setSyncViolationHandler(null);
      telegram.cleanup();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Sync invited referrals when opening Referral tab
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

  // Live leaderboard & copy-trading pool
  useEffect(() => {
    const viewingTop = state.activeTab === 'social' && state.socialSubtab === 'top';
    const viewingCopy = state.activeTab === 'market' && state.marketTradeTab === 'copy';
    if (!sessionReady || (!viewingTop && !viewingCopy)) return;
    let cancelled = false;
    const load = async (initial = false) => {
      if (!initial && typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      const season = getSeasonClockState(Date.now()).seasonNumber;
      const [snap, traders] = await Promise.all([
        fetchLeaderboardSnapshot(season, 200),
        viewingCopy ? fetchCopyTraders(season, 12) : Promise.resolve(null),
      ]);
      if (!cancelled && snap) {
        setLiveTop(snap.rows);
        setLiveTopMeta({
          totalPlayers: snap.totalPlayers,
          myRank: snap.myRank,
          myEntry: snap.myEntry,
        });
      }
      if (!cancelled && traders) setLiveCopyTraders(traders);
    };
    void load(true);
    const id = window.setInterval(() => void load(false), 15000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [state.activeTab, state.socialSubtab, state.marketTradeTab, sessionReady]);

  // Live clans list
  useEffect(() => {
    const viewingClans =
      state.activeTab === 'clans' || (state.activeTab === 'social' && state.socialSubtab === 'top');
    if (!sessionReady || !viewingClans) return;
    let cancelled = false;
    const loadClans = async (initial = false) => {
      if (!initial && typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      const list = await fetchClans();
      if (!cancelled && list) setLiveClans(list);
    };
    void loadClans(true);
    const id = window.setInterval(() => void loadClans(false), 15000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [state.activeTab, state.socialSubtab, sessionReady]);

  // Live clan roster, live metadata sync (motto, role, roleLabels) & kick detection
  const myClanTag = state.customSyndicate?.tag || '';
  const syncClanRoster = useCallback(
    async (tag: string) => {
      if (!tag || !hasSession()) return;
      const details = await fetchClanRosterDetails(tag);
      if (!details) return;

      if (details.isMember === false && details.myTag === '') {
        setLiveClanRoster(null);
        setClanCapacityInfo(null);
        updateAndSave((prev) => {
          if (!hasClan(prev)) return prev;
          return {
            ...prev,
            syndicateId: '',
            customSyndicate: null,
            clanXp: 0,
            clanTreasury: 0,
            clanContribTotal: 0,
            clanUpgrades: {},
            clanChatMessages: [],
            unreadClanChat: false,
          };
        });
        notify(
          stateRef.current.lang === 'en'
            ? 'You were removed from your clan.'
            : 'Тебя исключили из клана.'
        );
        void fetchClans().then((list) => list && setLiveClans(list));
        return;
      }

      setLiveClanRoster(details.members);
      if (details.maxMembers) {
        setClanCapacityInfo({
          maxMembers: details.maxMembers,
          clanLevel: details.clanLevel || 1,
          deputyCount: details.deputyCount || 0,
          officerCount: details.officerCount || 0,
          deputyLimit: details.deputyLimit || 2,
          officerLimit: details.officerLimit || 5,
        });
      }

      const curSyn = stateRef.current.customSyndicate;
      if (curSyn && curSyn.tag === tag) {
        const nextMotto = typeof details.clanMotto === 'string' ? details.clanMotto : curSyn.motto;
        const nextIcon = details.clanIcon || curSyn.icon;
        const nextRole = details.myRole || curSyn.role;
        const nextLabels = details.roleLabels ?? curSyn.roleLabels;
        const remoteResearch = Array.isArray(nextLabels?.__research) ? nextLabels.__research : null;
        const prevAnn = (curSyn.roleLabels?.__announcement || '').trim();
        const nextAnn = (nextLabels?.__announcement || '').trim();
        const prevAnnAt = curSyn.roleLabels?.__announcementAt || '';
        const nextAnnAt = nextLabels?.__announcementAt || '';
        const isFreshIncomingAnnouncement =
          Boolean(nextAnn) && (nextAnn !== prevAnn || (nextAnnAt && nextAnnAt !== prevAnnAt));
        const changed =
          nextMotto !== curSyn.motto ||
          nextIcon !== curSyn.icon ||
          nextRole !== curSyn.role ||
          JSON.stringify(nextLabels || {}) !== JSON.stringify(curSyn.roleLabels || {});
        if (changed || remoteResearch) {
          updateAndSave((prev) => {
            if (!prev.customSyndicate || prev.customSyndicate.tag !== tag) return prev;
            const nextClanUpgrades: Record<string, boolean> =
              remoteResearch && remoteResearch.length > 0
                ? Object.fromEntries(remoteResearch.map((id) => [id, true]))
                : prev.clanUpgrades;
            return {
              ...prev,
              clanUpgrades: nextClanUpgrades,
              customSyndicate: {
                ...prev.customSyndicate,
                motto: nextMotto,
                icon: nextIcon,
                role: nextRole,
                isFounder: nextRole === 'leader' ? true : prev.customSyndicate.isFounder,
                roleLabels: nextLabels,
              },
            };
          });
          if (isFreshIncomingAnnouncement) {
            playSfx('dm_notify');
            const by = nextLabels?.__announcementBy ? ` (${nextLabels.__announcementBy})` : '';
            notify(
              stateRef.current.lang === 'en'
                ? `📢 New clan announcement${by}: "${nextAnn.slice(0, 70)}"`
                : `📢 Новое объявление клана${by}: «${nextAnn.slice(0, 70)}»`
            );
          }
        }
      }
    },
    [notify, playSfx, stateRef, updateAndSave]
  );

  // Sync clan roster on boot (detect kicks/role updates) and poll every 15s on Clans tab
  useEffect(() => {
    if (!sessionReady || !hasClan(state) || !myClanTag) {
      if (!hasClan(state)) setLiveClanRoster(null);
      return;
    }
    let cancelled = false;
    const run = async (initial = false) => {
      if (cancelled) return;
      if (!initial && typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      await syncClanRoster(myClanTag);
    };
    void run(true);
    if (state.activeTab !== 'clans') {
      return () => {
        cancelled = true;
      };
    }
    const id = window.setInterval(() => void run(false), 15000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [state.activeTab, state.syndicateId, myClanTag, sessionReady, syncClanRoster]); // eslint-disable-line react-hooks/exhaustive-deps

  // Pending clan invites polling when player is not in a clan
  useEffect(() => {
    if (!sessionReady || hasClan(state)) {
      setClanInvites([]);
      return;
    }
    let cancelled = false;
    const loadInvites = async () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      const list = await fetchClanInvites();
      if (!cancelled && list) setClanInvites(list);
    };
    void loadInvites();
    const id = window.setInterval(loadInvites, 20000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [sessionReady, state.syndicateId, state.activeTab]); // eslint-disable-line react-hooks/exhaustive-deps

  // Live chat polling (global + clan)
  const refreshRemoteChat = useCallback(async (channels: Array<'global' | 'clan'>) => {
    if (!hasSession()) return;
    const parseServerMsgNum = (id: string): number | null => {
      const m = /^srv_(\d+)$/.exec(id);
      return m ? Number(m[1]) : null;
    };

    for (const ch of channels) {
      if (ch === 'clan' && !hasClan(stateRef.current)) continue;
      const remote = await fetchChatMessages(ch, 40);
      if (!remote) continue;

      if (ch === 'global') {
        if (!globalChatBaselineDoneRef.current) {
          globalChatBaselineDoneRef.current = true;
          for (const msg of remote) {
            if (globalSessionSelfIdsRef.current.has(msg.id)) continue;
            globalChatBaselineIdsRef.current.add(msg.id);
            const num = parseServerMsgNum(msg.id);
            if (num !== null && num > globalChatBaselineMaxNumRef.current) {
              globalChatBaselineMaxNumRef.current = num;
            }
          }
          const initialLatest = remote[remote.length - 1] ?? null;
          if (initialLatest) {
            lastSeenServerChatIdRef.current.global = initialLatest.id;
          }
          const selfOnlyRemote = remote.filter((msg) => globalSessionSelfIdsRef.current.has(msg.id));
          setState((prev) => {
            const nextMsgs = mergeRemoteChatList(prev.chatMessages, selfOnlyRemote);
            const updated: GameState = {
              ...prev,
              chatMessages: nextMsgs,
              unreadChat: false,
            };
            stateRef.current = updated;
            return updated;
          });
          continue;
        }

        const sessionRemote = remote.filter((msg) => {
          if (globalSessionSelfIdsRef.current.has(msg.id)) return true;
          const num = parseServerMsgNum(msg.id);
          if (num !== null && globalChatBaselineMaxNumRef.current > 0) {
            return num > globalChatBaselineMaxNumRef.current;
          }
          return !globalChatBaselineIdsRef.current.has(msg.id);
        });

        const latest = sessionRemote[sessionRemote.length - 1] ?? null;
        const prevSeenId = lastSeenServerChatIdRef.current.global;
        const isViewingChannel = modalOpenRef.current.chatOpen && chatChannelRef.current === 'global';
        const hasNewFromOther =
          Boolean(latest) &&
          latest!.id !== prevSeenId &&
          !latest!.isSelf &&
          !isViewingChannel;

        if (latest) {
          lastSeenServerChatIdRef.current.global = latest.id;
        }

        setState((prev) => {
          const nextMsgs = mergeRemoteChatList(prev.chatMessages, sessionRemote);
          const updated: GameState = {
            ...prev,
            chatMessages: nextMsgs,
            unreadChat: hasNewFromOther ? true : prev.unreadChat,
          };
          stateRef.current = updated;
          return updated;
        });
        continue;
      }

      const latest = remote[remote.length - 1] ?? null;
      const prevSeenId = lastSeenServerChatIdRef.current.clan;
      const isViewingChannel = modalOpenRef.current.chatOpen && chatChannelRef.current === 'clan';
      const hasNewFromOther =
        Boolean(latest) &&
        prevSeenId !== null &&
        latest!.id !== prevSeenId &&
        !latest!.isSelf &&
        !isViewingChannel;

      if (latest) {
        lastSeenServerChatIdRef.current.clan = latest.id;
      }

      setState((prev) => {
        const nextMsgs = mergeRemoteChatList(prev.clanChatMessages, remote);
        const updated: GameState = {
          ...prev,
          clanChatMessages: nextMsgs,
          unreadClanChat: hasNewFromOther ? true : prev.unreadClanChat,
        };
        stateRef.current = updated;
        return updated;
      });
    }
  }, [modalOpenRef, setState, stateRef]);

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
  }, [sessionReady, chatOpen, chatChannel, state.syndicateId, refreshRemoteChat, stateRef]);

  // DM threads polling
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
  }, [sessionReady, chatOpen, chatChannel, activeDmPeer, modalOpenRef, playSfx]);

  // Active 1-on-1 DM conversation polling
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

  // Inspected player profile loader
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
    [playSfx, setProfileOpen]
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
    [playSfx, setChatOpen, setProfileOpen]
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
        messageFrameId: stateRef.current.equippedMessageFrameId,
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
    [notify, playSfx, stateRef]
  );

  const handleSendChat = useCallback(
    (text: string, channel: 'global' | 'clan' = 'global') => {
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
        messageFrameId: stateRef.current.equippedMessageFrameId,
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
          if (channel === 'global') {
            globalSessionSelfIdsRef.current.add(confirmed.id);
          }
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
    },
    [coinsRef, notify, persist, playSfx, playerName, setState, stateRef]
  );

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
        if (remote.error === 'clan_full') {
          notify(
            cur.lang === 'en'
              ? 'This clan is full! No open slots.'
              : 'В клане нет свободных мест! Клан заполнен.'
          );
        } else {
          notify(
            cur.lang === 'en'
              ? 'Could not join clan. Refresh the list and try again.'
              : 'Не удалось вступить в клан. Обнови список и попробуй снова.'
          );
        }
        return;
      }
      nextClan = {
        tag: remote.clan.tag,
        name: remote.clan.name,
        icon: remote.clan.icon,
        ...(remote.clan.motto ? { motto: remote.clan.motto } : {}),
        ...(remote.clan.founderUserId ? { founderUserId: remote.clan.founderUserId } : {}),
        ...(remote.clan.founderName ? { founderName: remote.clan.founderName } : {}),
        ...(remote.clan.roleLabels ? { roleLabels: remote.clan.roleLabels } : {}),
        role: 'member',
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
      setClanInvites([]);
      queueSync(buildSyncPayload(stateRef.current, coinsRef.current), true);
      if (hasSession()) {
        void fetchClans().then((list) => list && setLiveClans(list));
        void syncClanRoster(nextClan.tag);
      }
    }
  };

  const handleLeaveSyndicate = () => {
    const res = dispatch({ type: 'leaveSyndicate', nowMs: Date.now() });
    if (res.ok) {
      setLiveClanRoster(null);
      setClanCapacityInfo(null);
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
    const cleanMotto = (mottoRaw || '').trim().slice(0, 120);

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
    let finalIcon = icon || CLAN_ICONS[0];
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
      setClanInvites([]);
      queueSync(buildSyncPayload(stateRef.current, coinsRef.current), true);
      if (hasSession()) {
        void fetchClans().then((list) => list && setLiveClans(list));
        void syncClanRoster(finalTag);
      }
    }
    return res.ok;
  };

  const handleUpdateClanMotto = async (mottoRaw: string): Promise<boolean> => {
    const cur = stateRef.current;
    if (!hasClan(cur) || !cur.customSyndicate) return false;
    const cleanMotto = mottoRaw.trim().slice(0, 120);
    if (hasSession()) {
      const res = await updateClanRemote({ motto: cleanMotto });
      if (!res.ok) {
        playSfx('loss');
        notify(
          cur.lang === 'en'
            ? 'Only the leader and deputies can edit the clan description.'
            : 'Только глава и замы могут менять описание клана.'
        );
        return false;
      }
    }
    playSfx('win');
    updateAndSave((prev) =>
      prev.customSyndicate
        ? { ...prev, customSyndicate: { ...prev.customSyndicate, motto: cleanMotto } }
        : prev
    );
    notify(cur.lang === 'en' ? 'Clan description updated!' : 'Описание клана обновлено!');
    if (hasSession()) {
      void fetchClans().then((list) => list && setLiveClans(list));
    }
    return true;
  };

  const handleUpdateClanAnnouncement = async (announcementRaw: string): Promise<boolean> => {
    const cur = stateRef.current;
    if (!hasClan(cur) || !cur.customSyndicate) return false;
    const cleanAnn = announcementRaw.trim().slice(0, 180);
    let nextLabels: ClanRoleLabels = { ...(cur.customSyndicate.roleLabels || {}) };
    if (cleanAnn) {
      nextLabels.__announcement = cleanAnn;
      nextLabels.__announcementBy = playerName;
      nextLabels.__announcementAt = new Date().toISOString();
    } else {
      delete nextLabels.__announcement;
      delete nextLabels.__announcementBy;
      delete nextLabels.__announcementAt;
    }
    if (hasSession()) {
      const res = await updateClanRemote({ announcement: cleanAnn });
      if (!res.ok) {
        playSfx('loss');
        notify(
          cur.lang === 'en'
            ? 'Only the leader and deputies can post announcements.'
            : 'Только глава и замы могут публиковать объявления клана.'
        );
        return false;
      }
      if (res.roleLabels) nextLabels = res.roleLabels;
    }
    playSfx('win');
    updateAndSave((prev) =>
      prev.customSyndicate
        ? { ...prev, customSyndicate: { ...prev.customSyndicate, roleLabels: nextLabels } }
        : prev
    );
    notify(
      cleanAnn
        ? cur.lang === 'en'
          ? 'Clan announcement published!'
          : 'Объявление для клана опубликовано!'
        : cur.lang === 'en'
          ? 'Clan announcement removed.'
          : 'Объявление клана удалено.'
    );
    return true;
  };

  const handleKickClanMember = async (targetUserId: string, nick: string): Promise<boolean> => {
    const cur = stateRef.current;
    if (!hasClan(cur) || !cur.customSyndicate || !hasSession()) return false;
    const res = await kickClanMemberRemote(targetUserId);
    if (!res.ok) {
      playSfx('loss');
      notify(
        cur.lang === 'en'
          ? 'Could not kick this member.'
          : 'Не удалось исключить участника.'
      );
      return false;
    }
    playSfx('click');
    notify(
      cur.lang === 'en'
        ? `${nick} was removed from the clan.`
        : `${nick} исключён из клана.`
    );
    await syncClanRoster(cur.customSyndicate.tag);
    void fetchClans().then((list) => list && setLiveClans(list));
    return true;
  };

  const handleSetClanMemberRole = async (
    targetUserId: string,
    role: ClanRoleId
  ): Promise<boolean> => {
    const cur = stateRef.current;
    if (!hasClan(cur) || !cur.customSyndicate || !hasSession()) return false;
    const res = await setClanMemberRoleRemote(targetUserId, role);
    if (!res.ok) {
      playSfx('loss');
      if (res.error === 'deputy_limit_reached') {
        notify(
          cur.lang === 'en'
            ? 'Deputy quota reached (max 2)!'
            : 'Лимит заместителей исчерпан (максимум 2)!'
        );
      } else if (res.error === 'officer_limit_reached') {
        notify(
          cur.lang === 'en'
            ? 'Officer quota reached (max 5)!'
            : 'Лимит вербовщиков/офицеров исчерпан (максимум 5)!'
        );
      } else {
        notify(
          cur.lang === 'en'
            ? 'Could not change member role.'
            : 'Не удалось изменить роль участника.'
        );
      }
      return false;
    }
    playSfx('win');
    notify(cur.lang === 'en' ? 'Member role updated!' : 'Роль участника обновлена!');
    await syncClanRoster(cur.customSyndicate.tag);
    return true;
  };

  const handleTransferClanLeader = async (
    targetUserId: string,
    targetNick: string
  ): Promise<boolean> => {
    const cur = stateRef.current;
    if (!hasClan(cur) || !cur.customSyndicate || !hasSession()) return false;
    const res = await transferClanLeaderRemote(targetUserId);
    if (!res.ok) {
      playSfx('loss');
      notify(
        cur.lang === 'en'
          ? 'Failed to transfer leadership.'
          : 'Не удалось передать лидерство клана.'
      );
      return false;
    }
    playSfx('win');
    notify(
      cur.lang === 'en'
        ? `Leadership transferred to ${targetNick}!`
        : `Лидерство клана передано игроку ${targetNick}!`
    );
    updateAndSave((prev) => {
      if (!prev.customSyndicate) return prev;
      return {
        ...prev,
        customSyndicate: {
          ...prev.customSyndicate,
          founderUserId: targetUserId,
          founderName: targetNick,
          isFounder: false,
          role: 'deputy',
        },
      };
    });
    await syncClanRoster(cur.customSyndicate.tag);
    void fetchClans().then((list) => list && setLiveClans(list));
    return true;
  };

  const handleUpdateClanRoleNames = async (labels: ClanRoleLabels): Promise<boolean> => {
    const cur = stateRef.current;
    if (!hasClan(cur) || !cur.customSyndicate) return false;
    let nextLabels: ClanRoleLabels = labels;
    if (hasSession()) {
      const res = await updateClanRoleNamesRemote(labels);
      if (!res.ok) {
        playSfx('loss');
        notify(
          cur.lang === 'en'
            ? 'Only the clan leader can rename roles.'
            : 'Только глава клана может переименовывать роли.'
        );
        return false;
      }
      if (res.roleLabels) nextLabels = res.roleLabels;
    }
    playSfx('win');
    updateAndSave((prev) =>
      prev.customSyndicate
        ? { ...prev, customSyndicate: { ...prev.customSyndicate, roleLabels: nextLabels } }
        : prev
    );
    notify(cur.lang === 'en' ? 'Clan role titles updated!' : 'Названия ролей клана обновлены!');
    if (hasSession() && cur.customSyndicate.tag) {
      await syncClanRoster(cur.customSyndicate.tag);
    }
    return true;
  };

  const handleInviteToClan = async (target: { id: string; nick: string }): Promise<boolean> => {
    const cur = stateRef.current;
    if (!hasClan(cur) || !hasSession()) return false;
    const res = await inviteToClanRemote(target.id);
    if (!res.ok) {
      playSfx('loss');
      const errMap: Record<string, { ru: string; en: string }> = {
        target_in_clan: {
          ru: `${target.nick} уже состоит в клане.`,
          en: `${target.nick} is already in a clan.`,
        },
        already_invited: {
          ru: `Приглашение для ${target.nick} уже отправлено.`,
          en: `${target.nick} already has a pending invite.`,
        },
        clan_full: {
          ru: 'В клане нет свободных мест! Прокачайте уровень клана.',
          en: 'Clan is full! Level up the clan to increase capacity.',
        },
        forbidden: {
          ru: 'У твоей роли нет прав приглашать в клан.',
          en: 'Your role cannot send clan invitations.',
        },
      };
      const msg = errMap[res.error || ''] || {
        ru: 'Не удалось отправить приглашение в клан.',
        en: 'Could not send clan invitation.',
      };
      notify(cur.lang === 'en' ? msg.en : msg.ru);
      return false;
    }
    playSfx('win');
    notify(
      cur.lang === 'en'
        ? `Clan invite sent to ${target.nick}!`
        : `Приглашение в клан отправлено игроку ${target.nick}!`
    );
    return true;
  };

  const handleRespondClanInvite = async (inviteId: string, accept: boolean): Promise<void> => {
    const cur = stateRef.current;
    if (!hasSession()) return;
    if (accept && (cur.clanCooldownUntilMs || 0) > Date.now()) {
      playSfx('loss');
      notify(
        cur.lang === 'en'
          ? 'Wait for the 24h clan cooldown before accepting.'
          : 'Дождись окончания 24ч ожидания перед вступлением.'
      );
      return;
    }
    const res = await respondClanInviteRemote(inviteId, accept);
    if (!res.ok) {
      playSfx('loss');
      if (res.error === 'clan_full') {
        notify(
          cur.lang === 'en'
            ? 'This clan is already full.'
            : 'В этом клане закончились свободные места.'
        );
      } else {
        notify(
          cur.lang === 'en'
            ? 'Invitation is no longer available.'
            : 'Приглашение больше не актуально.'
        );
      }
      const refreshed = await fetchClanInvites();
      if (refreshed) setClanInvites(refreshed);
      return;
    }
    setClanInvites((prev) => prev.filter((i) => i.id !== inviteId));
    if (accept && res.clan) {
      const nextClan: CustomSyndicate = {
        tag: res.clan.tag,
        name: res.clan.name,
        icon: res.clan.icon,
        ...(res.clan.motto ? { motto: res.clan.motto } : {}),
        ...(res.clan.founderUserId ? { founderUserId: res.clan.founderUserId } : {}),
        ...(res.clan.founderName ? { founderName: res.clan.founderName } : {}),
        ...(res.clan.roleLabels ? { roleLabels: res.clan.roleLabels } : {}),
        role: 'member',
        isFounder: false,
      };
      const joinRes = dispatch({
        type: 'joinSyndicate',
        syndicateId: 'syn_custom',
        clan: nextClan,
        nowMs: Date.now(),
      });
      if (joinRes.ok) {
        setClanInvites([]);
        queueSync(buildSyncPayload(stateRef.current, coinsRef.current), true);
        void fetchClans().then((list) => list && setLiveClans(list));
        void syncClanRoster(nextClan.tag);
      }
    } else {
      playSfx('click');
      notify(cur.lang === 'en' ? 'Invitation declined.' : 'Приглашение отклонено.');
    }
  };

  const handleSyncClanResearch = (nextUpgrades: Record<string, boolean>) => {
    const cur = stateRef.current;
    if (!hasClan(cur) || !cur.customSyndicate) return;
    const researchIds = Object.keys(nextUpgrades).filter((k) => Boolean(nextUpgrades[k]));
    updateAndSave((prev) => {
      if (!prev.customSyndicate) return prev;
      const nextLabels: ClanRoleLabels = { ...(prev.customSyndicate.roleLabels || {}) };
      if (researchIds.length > 0) {
        nextLabels.__research = researchIds;
      } else {
        delete nextLabels.__research;
      }
      return {
        ...prev,
        customSyndicate: {
          ...prev.customSyndicate,
          roleLabels: nextLabels,
        },
      };
    });
    if (hasSession()) {
      void updateClanRemote({ research: researchIds });
    }
  };

  const handleSendGlobalClanRecruitment = (customTextRaw: string): boolean => {
    const cur = stateRef.current;
    if (!hasClan(cur) || !cur.customSyndicate) return false;
    const tag = cur.customSyndicate.tag;
    const name = cur.customSyndicate.name;
    const cleanBody =
      customTextRaw.replace(/\s+/g, ' ').trim().slice(0, 115) ||
      (cur.lang === 'en'
        ? `Join clan [${tag}] ${name}! Active research & daily tournaments!`
        : `Набираем активных игроков в клан [${tag}] ${name}! Качаем науку и берём топ турнира!`);
    const formatted = `📣 [${tag}] ${cleanBody}`;
    handleSendChat(formatted, 'global');
    notify(
      cur.lang === 'en'
        ? `📣 Clan recruitment posted to Global Chat!`
        : `📣 Приглашение в клан [${tag}] отправлено в общий чат!`
    );
    return true;
  };

  const handleJoinClanTagFromChat = async (rawTag: string) => {
    const cleanTag = rawTag.trim().toUpperCase().slice(0, 4);
    if (!cleanTag) return;
    const cur = stateRef.current;
    updateAndSave((s) => ({ ...s, activeTab: 'clans', clanSubtab: 'browse' }));
    if (hasClan(cur)) {
      notify(
        cur.lang === 'en'
          ? 'You are already in a clan.'
          : 'Ты уже состоишь в клане.'
      );
      return;
    }
    const existing = (liveClans || []).find((c) => c.tag.toUpperCase() === cleanTag);
    await handleJoinSyndicate({
      tag: cleanTag,
      name: existing?.name || cleanTag,
      icon: existing?.icon || '🚀',
      motto: existing?.motto,
      founderUserId: existing?.founderUserId,
      founderName: existing?.founderName,
      isFounder: false,
    });
  };

  const handleOpenClanChat = () => {
    playSfx('click');
    setChatChannel('clan');
    setChatOpen(true);
    updateAndSave((s) => ({ ...s, unreadClanChat: false }));
  };

  const handleForceCloudSync = useCallback(async (): Promise<{ ok: boolean; message: string }> => {
    if (!hasSession()) {
      return {
        ok: false,
        message: stateRef.current.lang === 'en' ? 'Sign in first to sync.' : 'Сначала войдите в аккаунт.',
      };
    }
    const payload = buildSyncPayload(stateRef.current, coinsRef.current);
    const ok = await syncNow(payload);
    if (ok) {
      void fetchSavedStateWithStatus();
      return {
        ok: true,
        message:
          stateRef.current.lang === 'en'
            ? `Cloud save updated! (Day ${stateRef.current.day}, $${stateRef.current.balance.toFixed(2)})`
            : `Сейв сохранён в облако! (День ${stateRef.current.day}, $${stateRef.current.balance.toFixed(2)})`,
      };
    }
    return {
      ok: false,
      message:
        stateRef.current.lang === 'en'
          ? 'Cloud sync failed — check connection.'
          : 'Ошибка синхронизации — проверьте сеть.',
    };
  }, [coinsRef, stateRef]);

  const handlePullCloudSave = useCallback(async (): Promise<{ ok: boolean; message: string }> => {
    if (!hasSession()) {
      return {
        ok: false,
        message: stateRef.current.lang === 'en' ? 'Sign in first to pull save.' : 'Сначала войдите в аккаунт.',
      };
    }
    const res = await fetchSavedStateWithStatus();
    if (!res.ok || !res.save) {
      return {
        ok: false,
        message:
          stateRef.current.lang === 'en'
            ? 'No remote save found on server.'
            : 'Сохранение на сервере не найдено.',
      };
    }
    const parsed = parseSave(
      JSON.stringify({
        version: (res.save as { version?: number }).version,
        savedAtMs: Date.parse(res.save.updated_at) || undefined,
        state: res.save.state,
        coins: res.save.coins,
      })
    );
    if (!parsed.bundle) {
      return {
        ok: false,
        message: stateRef.current.lang === 'en' ? 'Invalid remote save data.' : 'Повреждённые данные сейва.',
      };
    }
    const stayedOnStartScreen =
      stateRef.current.activeTab === 'market' && stateRef.current.marketTradeTab === 'spot';
    const hydrated = hydrateState(parsed.bundle, undefined, { resetToStartScreen: stayedOnStartScreen });
    stateRef.current = hydrated.state;
    coinsRef.current = hydrated.coins;
    setState(hydrated.state);
    setCoins(hydrated.coins);
    const curUid = getAuthUserId();
    if (curUid) setLocalSaveOwnerUserId(curUid);
    try {
      const serialized = JSON.stringify(buildBundle(hydrated.state, hydrated.coins));
      localStorage.setItem(getActiveSaveStorageKey(), serialized);
      const regionCloudKey = getSelectedServerRegion() === 'ru' ? `${CLOUD_KEY}_ru` : CLOUD_KEY;
      telegram.saveCloud(regionCloudKey, serialized);
    } catch {
      // ignore
    }
    return {
      ok: true,
      message:
        stateRef.current.lang === 'en'
          ? `Restored from cloud: Day ${hydrated.state.day}, $${hydrated.state.balance.toFixed(2)}`
          : `Загружено из облака: День ${hydrated.state.day}, $${hydrated.state.balance.toFixed(2)}`,
    };
  }, [coinsRef, setCoins, setState, stateRef]);

  return {
    sessionReady,
    hydratingAuth,
    chatChannel,
    setChatChannel,
    dmThreads,
    dmUnreadCount,
    activeDmPeer,
    setActiveDmPeer,
    dmMessages,
    setDmMessages,
    dmLoading,
    liveTop,
    liveTopMeta,
    liveCopyTraders,
    liveClans,
    liveClanRoster,
    clanCapacityInfo,
    clanInvites,
    creatingClan,
    joiningClanTag,
    actionSheetTarget,
    setActionSheetTarget,
    inspectedTarget,
    setInspectedTarget,
    inspectedProfile,
    inspectedLoading,
    inspectedError,
    handleInspectPlayer,
    handleOpenDmWithPeer,
    handleActionOpenProfile,
    handleActionOpenDm,
    handleOpenDmPeerProfile,
    handleSendDm,
    handleSendChat,
    handleJoinSyndicate,
    handleLeaveSyndicate,
    handleCreateCustomSyndicate,
    handleUpdateClanMotto,
    handleUpdateClanAnnouncement,
    handleSyncClanResearch,
    handleSendGlobalClanRecruitment,
    handleJoinClanTagFromChat,
    handleKickClanMember,
    handleSetClanMemberRole,
    handleTransferClanLeader,
    handleUpdateClanRoleNames,
    handleInviteToClan,
    handleRespondClanInvite,
    handleOpenClanChat,
    handleForceCloudSync,
    handlePullCloudSave,
    hydrateAfterAuth,
    resetSessionState,
    authenticateTelegramNow,
  };
}
