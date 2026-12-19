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
  ClanWeeklyContractId,
  ClanWeeklyContractsProgress,
  Coin,
  CopyTraderProfile,
  CustomSyndicate,
  GameState,
} from '../types/game';
import { normalizeBoostVault } from '../core/boostVault';
import type { PlayerActionTarget } from '../components/modals/PlayerActionModal';
import {
  clearSession,
  consumeInitialAuthSave,
  consumeInitialOfflineFuturesClose,
  consumeInitialOfflineLimitFills,
  discardPendingSync,
  flushPendingSync,
  getActiveSaveStorageKey,
  getAuthUserId,
  getLocalSaveOwnerUserId,
  getSelectedServerRegion,
  getServerReferralCode,
  hasPendingSync,
  hasSession,
  pingPresence,
  queueSync,
  setLocalSaveOwnerUserId,
  setSyncViolationHandler,
  syncNow,
  type LeaderboardSnapshot,
  type LeaderRow,
  type SyncViolationInfo,
} from '../utils/api/transport';
import { auth, fetchSavedStateWithStatus } from '../utils/api/authApi';
import {
  bindReferralRemote,
  claimClanContractRemote,
  contributeClanRemote,
  createClanRemote,
  disbandClanRemote,
  fetchChatMessages,
  fetchClanInvites,
  fetchClanRosterDetails,
  fetchClans,
  fetchCopyTraders,
  fetchDmMessages,
  fetchDmThreads,
  fetchFriends,
  fetchLeaderboardSnapshot,
  fetchPlayerProfile,
  fetchReferralStatus,
  inviteToClanRemote,
  joinClanRemote,
  kickClanMemberRemote,
  leaveClanRemote,
  removeFriendRemote,
  researchClanRemote,
  respondClanInviteRemote,
  respondFriendRequestRemote,
  sendChatMessage,
  sendDirectMessage,
  sendFriendRequestRemote,
  setClanMemberRoleRemote,
  transferClanLeaderRemote,
  updateClanRemote,
  updateClanRoleNamesRemote,
  type ClanInviteRow,
  type DmPeer,
  type DmThread,
  type FriendEntry,
  type FriendRequestEntry,
  type PublicPlayerProfile,
  type RemoteClan,
  type RemoteClanMember,
  type RemoteDirectMessage,
} from '../utils/api/socialApi';
import {
  createInitialCoins,
  createInitialState,
  getMaxFocus,
  getMaxStress,
  getPlayerClanRole,
  getPlayerSyndicateInfo,
  getSeasonClockState,
  hasClan,
} from '../utils/gameEngine';
import { soundFx, type SoundKind } from '../utils/soundFx';
import { telegram } from '../utils/telegram';
import { readBlockedPlayers } from '../utils/moderation';
import {
  acquireWsTopics,
  isWsConnected,
  onWsEvent,
  onWsStatusChange,
  syncWsSession,
} from '../utils/wsClient';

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
  updateAndSave: (
    updater: (prev: GameState) => GameState,
    nextCoins?: Coin[],
    immediateSync?: boolean
  ) => void;
  dispatch: (cmd: GameCommand) => CommandResult;
  persist: (nextState: GameState, nextCoins: Coin[], immediateSync?: boolean) => GameState;
  onAdoptSaveSeq?: (seq: number) => void;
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
  onAdoptSaveSeq,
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
  const [wsLive, setWsLive] = useState<boolean>(() => isWsConnected());
  const [hydratingAuth, setHydratingAuth] = useState(
    () => !deferAutoAuth && (telegram.isActive() || hasSession())
  );
  const [chatChannel, setChatChannel] = useState<'global' | 'clan' | 'dm'>('global');
  const [dmThreads, setDmThreads] = useState<DmThread[]>([]);
  const [dmUnreadCount, setDmUnreadCount] = useState(0);
  const [activeDmPeer, setActiveDmPeer] = useState<DmPeer | null>(null);
  const [dmMessages, setDmMessages] = useState<RemoteDirectMessage[]>([]);
  const [dmLoading, setDmLoading] = useState(false);
  const [liveTop, setLiveTop] = useState<LeaderRow[] | null>(null);
  const [liveTopMeta, setLiveTopMeta] = useState<Omit<LeaderboardSnapshot, 'rows'> | null>(null);
  const [liveAllTimeTop, setLiveAllTimeTop] = useState<LeaderRow[] | null>(null);
  const [liveAllTimeTopMeta, setLiveAllTimeTopMeta] = useState<Omit<LeaderboardSnapshot, 'rows'> | null>(null);
  const [liveCopyTraders, setLiveCopyTraders] = useState<CopyTraderProfile[] | null>(null);
  const [liveClans, setLiveClans] = useState<RemoteClan[] | null>(null);
  const [liveClanRoster, setLiveClanRoster] = useState<RemoteClanMember[] | null>(null);
  const [clanCapacityInfo, setClanCapacityInfo] = useState<ClanCapacityInfo | null>(null);
  const [clanWeeklyContracts, setClanWeeklyContracts] = useState<ClanWeeklyContractsProgress | null>(null);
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
  const [friends, setFriends] = useState<FriendEntry[]>([]);
  const [incomingFriendRequests, setIncomingFriendRequests] = useState<FriendRequestEntry[]>([]);
  const [outgoingFriendRequests, setOutgoingFriendRequests] = useState<FriendRequestEntry[]>([]);
  const [friendsLoading, setFriendsLoading] = useState(false);

  const onTelegramBackRef = useRef(onTelegramBack);
  onTelegramBackRef.current = onTelegramBack;

  const lastSeenServerChatIdRef = useRef<{ global: string | null; clan: string | null }>({
    global: null,
    clan: null,
  });
  const lastWakeCheckMsRef = useRef<number>(0);
  const handleSyncViolationRef = useRef<(info: SyncViolationInfo) => void>(() => {});
  const lastChatSentAtRef = useRef(0);
  const lastDmSentAtRef = useRef(0);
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
  const loadDmThreadsRef = useRef<(() => void) | null>(null);
  const loadActiveDmRef = useRef<(() => void) | null>(null);

  const hydrateAfterAuth = useCallback(
    async (
      mode: 'login' | 'register' | 'auto' = 'auto',
      cloudPromise: Promise<void> = Promise.resolve(),
      isCancelled: () => boolean = () => false
    ): Promise<{ ok: boolean; loadedRemote: boolean; authExpired?: boolean; day?: number; balance?: number }> => {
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
        void fetchLeaderboardSnapshot(season, 200, 'all').then((allSnap) => {
          if (!isCancelled() && allSnap) {
            setLiveAllTimeTop(allSnap.rows);
            setLiveAllTimeTopMeta({
              totalPlayers: allSnap.totalPlayers,
              myRank: allSnap.myRank,
              myEntry: allSnap.myEntry,
            });
          }
        });

        const preloadedSave = consumeInitialAuthSave();
        const preloadedOfflineFills = consumeInitialOfflineLimitFills();
        const preloadedOfflineFutures = consumeInitialOfflineFuturesClose();
        const remotePromise = preloadedSave
          ? Promise.resolve({
              ok: true as const,
              save: preloadedSave,
              authExpired: false,
              offlineLimitFills: preloadedOfflineFills,
              offlineFuturesClose: preloadedOfflineFutures,
            })
          : fetchSavedStateWithStatus();
        const [remoteRes] = await Promise.all([remotePromise, cloudPromise]);
        if (isCancelled()) return { ok: false, loadedRemote: false };
        if (!hasSession() || remoteRes.authExpired) {
          setSessionReady(false);
          onSessionExpiredRef.current?.();
          return { ok: false, loadedRemote: false, authExpired: true };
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
        let localStoredSeq = 0;
        try {
          const localRaw = localStorage.getItem(getActiveSaveStorageKey());
          if (localRaw) {
            const parsed = parseSave(localRaw);
            localSavedAtMs = Number(parsed.bundle?.savedAtMs) || 0;
            localStoredSeq = Number(parsed.bundle?.state?.saveSeq) || 0;
          }
        } catch {
          localSavedAtMs = 0;
          localStoredSeq = 0;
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
        const localSaveSeq = Math.max(
          0,
          Math.floor(Number(stateRef.current.saveSeq) || 0),
          Math.floor(localStoredSeq)
        );
        const remoteSaveSeq = Math.max(0, Math.floor(Number(remoteStateObj?.saveSeq) || 0));
        const remoteDonateObj =
          remoteStateObj?.donate && typeof remoteStateObj.donate === 'object'
            ? (remoteStateObj.donate as Record<string, unknown>)
            : null;
        const remoteChargeIds = Array.isArray(remoteDonateObj?.claimedChargeIds)
          ? remoteDonateObj.claimedChargeIds.filter((x): x is string => typeof x === 'string')
          : [];
        const localChargeSet = new Set(stateRef.current.donate?.claimedChargeIds || []);
        const serverHasMissingChargeIds = remoteChargeIds.some((cid) => !localChargeSet.has(cid));
        const localPassClaimed =
          (stateRef.current.seasonPassClaimedFree?.length || 0) +
          (stateRef.current.seasonPassClaimedPro?.length || 0) +
          (stateRef.current.claimedDailyTaskIds?.length || 0) +
          (stateRef.current.claimedWeeklyTaskIds?.length || 0) +
          (stateRef.current.claimedCareerTierIds?.length || 0);
        const remotePassClaimed =
          (Array.isArray(remoteStateObj?.seasonPassClaimedFree)
            ? remoteStateObj.seasonPassClaimedFree.length
            : 0) +
          (Array.isArray(remoteStateObj?.seasonPassClaimedPro)
            ? remoteStateObj.seasonPassClaimedPro.length
            : 0) +
          (Array.isArray(remoteStateObj?.claimedDailyTaskIds)
            ? remoteStateObj.claimedDailyTaskIds.length
            : 0) +
          (Array.isArray(remoteStateObj?.claimedWeeklyTaskIds)
            ? remoteStateObj.claimedWeeklyTaskIds.length
            : 0) +
          (Array.isArray(remoteStateObj?.claimedCareerTierIds)
            ? remoteStateObj.claimedCareerTierIds.length
            : 0);
        const localUntouched =
          stateRef.current.day <= 1 &&
          stateRef.current.stats.tradesCount === 0 &&
          stateRef.current.stats.futuresOpened === 0 &&
          stateRef.current.stats.p2pDealsCount === 0 &&
          stateRef.current.dailyStats.jobsToday === 0 &&
          localPassClaimed === 0 &&
          !stateRef.current.tutorialDone;
        const localHasProgress =
          stateRef.current.day > 1 ||
          stateRef.current.stats.tradesCount > 0 ||
          stateRef.current.stats.futuresOpened > 0 ||
          stateRef.current.stats.p2pDealsCount > 0 ||
          stateRef.current.dailyStats.jobsToday > 0 ||
          localPassClaimed > 0 ||
          stateRef.current.tutorialDone ||
          stateRef.current.balance > 150;
        const remoteHasProgress = Boolean(
          remoteStateObj &&
            (Number(remoteStateObj.day || 1) > 1 ||
              Number(remoteStatsObj.tradesCount || 0) > 0 ||
              Number(remoteStatsObj.p2pDealsCount || 0) > 0 ||
              Number(remoteStatsObj.jobsDone || 0) > 0 ||
              remotePassClaimed > 0 ||
              Boolean(remoteStateObj.tutorialDone) ||
              Number(remoteStateObj.balance || 0) > 150)
        );

        // Compare monotonic saveSeq first so device clock skew or an interrupted background sync
        // never overwrites newer local progress on the same account; fall back to a 10s timestamp
        // buffer for legacy saves without saveSeq.
        const bothHaveSeq = localSaveSeq > 0 && remoteSaveSeq > 0;
        const remoteNewerByOrderOrClock = bothHaveSeq
          ? remoteSaveSeq > localSaveSeq
          : remoteSaveSeq > 0 && localSaveSeq === 0
            ? true
            : localSaveSeq > 0 && remoteSaveSeq === 0
              ? false
              : remoteSavedAtMs > localSavedAtMs + 5_000;

        const shouldAdoptRemote =
          Boolean(remote) &&
          (isDifferentOwner ||
            remoteAdminRev > localAdminRev ||
            serverHasMissingChargeIds ||
            (remoteHasProgress && (!isSameOwner || mode === 'login')) ||
            (remoteHasProgress && !localHasProgress) ||
            (mode === 'login' && (localUntouched || !localHasProgress)) ||
            (!isSameOwner && (localUntouched || remoteHasProgress)) ||
            remoteNewerByOrderOrClock);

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
          const nextAdoptedSeq = needsRefPatch
            ? Math.max(remoteSaveSeq, localSaveSeq) + 1
            : Math.max(0, Math.floor(Number(baseRemoteState.saveSeq) || 0));
          const syncedState = needsRefPatch
            ? {
                ...baseRemoteState,
                saveSeq: nextAdoptedSeq,
                referral: { ...baseRemoteState.referral, myCode: serverRefCode! },
              }
            : baseRemoteState;
          onAdoptSaveSeq?.(nextAdoptedSeq);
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
            telegram.saveCloud(regionCloudKey, serialized, true);
          } catch {
            // ignore storage errors
          }
          if (needsRefPatch) {
            queueSync(buildSyncPayload(syncedState, hydrated.coins));
          }
          const offlineFills = remoteRes.offlineLimitFills;
          if (Array.isArray(offlineFills) && offlineFills.length > 0) {
            const isEn = syncedState.lang === 'en';
            if (offlineFills.length === 1) {
              const f = offlineFills[0];
              const action =
                f.side === 'buy'
                  ? isEn
                    ? 'bought'
                    : 'куплена'
                  : isEn
                    ? 'sold'
                    : 'продана';
              const priceLabel =
                f.effectivePrice > 0 && f.effectivePrice < 1
                  ? f.effectivePrice.toPrecision(4)
                  : f.effectivePrice.toLocaleString('en-US', { maximumFractionDigits: 2 });
              const pnlSuffix =
                f.side === 'sell' && f.pnlUsd != null
                  ? ` (${f.pnlUsd >= 0 ? '+' : '-'}$${Math.abs(f.pnlUsd).toFixed(2)})`
                  : '';
              notify(
                isEn
                  ? `Offline limit filled: ${f.coinId} ${action} at $${priceLabel}${pnlSuffix}`
                  : `Лимитка сработала в оффлайне: ${f.coinId} ${action} по $${priceLabel}${pnlSuffix}`
              );
            } else {
              const tickers = Array.from(new Set(offlineFills.map((f) => f.coinId))).slice(0, 3).join(', ');
              notify(
                isEn
                  ? `Offline limit orders filled (${offlineFills.length}): ${tickers}`
                  : `В оффлайне сработали лимитные ордера (${offlineFills.length}): ${tickers}`
              );
            }
          }
          const offlineFut = remoteRes.offlineFuturesClose;
          if (offlineFut) {
            const isEn = syncedState.lang === 'en';
            const sideTag = offlineFut.side === 'long' ? 'LONG' : 'SHORT';
            const pnlSign = offlineFut.pnlUsd >= 0 ? '+' : '-';
            const pnlStr = `${pnlSign}$${Math.abs(offlineFut.pnlUsd).toFixed(2)}`;
            notify(
              isEn
                ? `Offline futures closed (${offlineFut.closeReason}): ${sideTag} ${offlineFut.coinId} x${offlineFut.leverage} (${pnlStr})`
                : `Фьючерс закрылся в оффлайне (${offlineFut.closeReason}): ${sideTag} ${offlineFut.coinId} x${offlineFut.leverage} (${pnlStr})`
            );
          }
        } else {
          let stateToSync = stateRef.current;
          let coinsToSync = coinsRef.current;
          if (!remote && isDifferentOwner) {
            // Brand-new account on this server: never bleed a previous user's local save into it.
            stateToSync = { ...createInitialState(), lang: stateRef.current.lang };
            coinsToSync = createInitialCoins();
          }
          if (currentUid) setLocalSaveOwnerUserId(currentUid);
          if (serverRefCode && stateToSync.referral.myCode !== serverRefCode) {
            stateToSync = {
              ...stateToSync,
              referral: { ...stateToSync.referral, myCode: serverRefCode },
            };
          }
          const bumpedSeq = Math.max(localSaveSeq, remoteSaveSeq, Math.floor(Number(stateToSync.saveSeq) || 0)) + 1;
          stateToSync = { ...stateToSync, saveSeq: bumpedSeq };
          onAdoptSaveSeq?.(bumpedSeq);
          stateRef.current = stateToSync;
          coinsRef.current = coinsToSync;
          setState(stateToSync);
          setCoins(coinsToSync);
          try {
            const serialized = JSON.stringify(buildBundle(stateToSync, coinsToSync));
            localStorage.setItem(getActiveSaveStorageKey(), serialized);
            const regionCloudKey = getSelectedServerRegion() === 'ru' ? `${CLOUD_KEY}_ru` : CLOUD_KEY;
            telegram.saveCloud(regionCloudKey, serialized, true);
          } catch {
            // ignore storage errors
          }
          const ok = await syncNow(buildSyncPayload(stateToSync, coinsToSync));
          if (ok && !isCancelled()) {
            const [freshSnap, freshAllSnap] = await Promise.all([
              fetchLeaderboardSnapshot(season, 200),
              fetchLeaderboardSnapshot(season, 200, 'all'),
            ]);
            if (!isCancelled() && freshSnap) {
              setLiveTop(freshSnap.rows);
              setLiveTopMeta({
                totalPlayers: freshSnap.totalPlayers,
                myRank: freshSnap.myRank,
                myEntry: freshSnap.myEntry,
              });
            }
            if (!isCancelled() && freshAllSnap) {
              setLiveAllTimeTop(freshAllSnap.rows);
              setLiveAllTimeTopMeta({
                totalPlayers: freshAllSnap.totalPlayers,
                myRank: freshAllSnap.myRank,
                myEntry: freshAllSnap.myEntry,
              });
            }
          }
        }

        if (stateRef.current.referral.referredByCode) {
          void bindReferralRemote(stateRef.current.referral.referredByCode);
        }

        void pingPresence(true);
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
    syncWsSession(false, getSelectedServerRegion());
    setSessionReady(false);
    setHydratingAuth(false);
    setLiveTop(null);
    setLiveTopMeta(null);
    setLiveAllTimeTop(null);
    setLiveAllTimeTopMeta(null);
    setLiveClanRoster(null);
    setClanCapacityInfo(null);
    setClanWeeklyContracts(null);
    setClanInvites([]);
    setDmThreads([]);
    setDmUnreadCount(0);
    setActiveDmPeer(null);
    setDmMessages([]);
    setFriends([]);
    setIncomingFriendRequests([]);
    setOutgoingFriendRequests([]);
  }, []);

  const cloudLoadPromiseRef = useRef<Promise<void>>(Promise.resolve());
  const autoAuthSeqRef = useRef(0);

  const loadCloudForActiveRegion = useCallback(async () => {
    const regionCloudKey = getSelectedServerRegion() === 'ru' ? `${CLOUD_KEY}_ru` : CLOUD_KEY;
    const cloudRaw = await telegram.loadCloud(regionCloudKey);
    if (!cloudRaw) return;
    try {
      const localRaw = localStorage.getItem(getActiveSaveStorageKey());
      const cur = stateRef.current;
      const localIsUntouchedDefault =
        !localRaw ||
        (cur.day <= 1 &&
          cur.stats.tradesCount === 0 &&
          cur.stats.futuresOpened === 0 &&
          cur.stats.p2pDealsCount === 0 &&
          cur.dailyStats.jobsToday === 0 &&
          (cur.seasonPassClaimedFree?.length || 0) === 0 &&
          (cur.seasonPassClaimedPro?.length || 0) === 0 &&
          (cur.claimedDailyTaskIds?.length || 0) === 0 &&
          (cur.claimedWeeklyTaskIds?.length || 0) === 0 &&
          (cur.claimedCareerTierIds?.length || 0) === 0 &&
          !cur.tutorialDone &&
          cur.balance <= 150);
      if (localIsUntouchedDefault) {
        const stayedOnStartScreen =
          cur.activeTab === 'market' && cur.marketTradeTab === 'spot';
        const hydrated = hydrateFromRaw(cloudRaw, { resetToStartScreen: stayedOnStartScreen });
        if (hydrated) {
          const hs = hydrated.state;
          const cloudHasProgress =
            hs.day > 1 ||
            hs.stats.tradesCount > 0 ||
            hs.stats.futuresOpened > 0 ||
            hs.stats.p2pDealsCount > 0 ||
            hs.dailyStats.jobsToday > 0 ||
            (hs.seasonPassClaimedFree?.length || 0) > 0 ||
            (hs.seasonPassClaimedPro?.length || 0) > 0 ||
            (hs.claimedDailyTaskIds?.length || 0) > 0 ||
            (hs.claimedWeeklyTaskIds?.length || 0) > 0 ||
            (hs.claimedCareerTierIds?.length || 0) > 0 ||
            hs.tutorialDone ||
            hs.balance > 150;
          if (!localRaw || cloudHasProgress) {
            const cloudSeq = Math.max(0, Math.floor(Number(hydrated.state.saveSeq) || 0));
            const curSeq = Math.max(0, Math.floor(Number(cur.saveSeq) || 0));
            if (curSeq > 0 && cloudSeq < curSeq) {
              return;
            }
            const nextState = stayedOnStartScreen
              ? hydrated.state
              : {
                  ...hydrated.state,
                  activeTab: cur.activeTab,
                  marketTradeTab: cur.marketTradeTab,
                  citySubtab: cur.citySubtab,
                  socialSubtab: cur.socialSubtab,
                };
            stateRef.current = nextState;
            coinsRef.current = hydrated.coins;
            setState(nextState);
            setCoins(hydrated.coins);
            try {
              localStorage.setItem(getActiveSaveStorageKey(), cloudRaw);
            } catch {
              // ignore storage quota
            }
          }
        }
      }
    } catch {
      // Ignore invalid cloud snapshot
    }
  }, [coinsRef, setCoins, setState, stateRef]);

  const authenticateTelegramNow = useCallback(
    async (mode: 'auto' | 'login' = 'login'): Promise<boolean> => {
      const mySeq = ++autoAuthSeqRef.current;
      setHydratingAuth(true);
      try {
        const initData = telegram.getInitData();
        const retryDelays = initData ? [0, 1500, 3000, 5000] : [0];
        const hadCachedSession = hasSession();
        let authenticated = hadCachedSession;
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
        let hydRes = await hydrateAfterAuth(mode, cloudPromise, () => autoAuthSeqRef.current !== mySeq);
        // If a cached token from an old server/secret was rejected with 401/403 inside Telegram,
        // automatically obtain a fresh token via Telegram initData and re-hydrate seamlessly.
        if (hydRes.authExpired && hadCachedSession && initData && autoAuthSeqRef.current === mySeq) {
          let reauthed = false;
          for (let i = 0; i < retryDelays.length && !reauthed; i++) {
            if (autoAuthSeqRef.current !== mySeq) return false;
            if (retryDelays[i] > 0) {
              await new Promise((r) => window.setTimeout(r, retryDelays[i]));
              if (autoAuthSeqRef.current !== mySeq) return false;
            }
            reauthed = await auth(
              initData,
              telegram.getUserInfo()?.displayName,
              extractIncomingTrafficSource(telegram.getStartParam())
            );
          }
          if (reauthed && autoAuthSeqRef.current === mySeq && hasSession()) {
            hydRes = await hydrateAfterAuth(mode, Promise.resolve(), () => autoAuthSeqRef.current !== mySeq);
          }
        }
        if (autoAuthSeqRef.current === mySeq && hasSession() && !hydRes.authExpired) {
          onAutoAuthenticatedRef.current?.();
          return true;
        }
        return false;
      } finally {
        if (autoAuthSeqRef.current === mySeq) {
          setHydratingAuth(false);
        }
      }
    },
    [hydrateAfterAuth, loadCloudForActiveRegion]
  );

  const handleSyncViolation = useCallback(
    (info: SyncViolationInfo) => {
      if (info.serverState && typeof info.serverState === 'object') {
        if (info.error === 'admin_sync') {
          const cur = stateRef.current;
          const srv = info.serverState;
          const curAdminRev = Math.max(0, Math.floor(Number(cur.adminRevision) || 0));
          const srvAdminRev = Math.max(0, Math.floor(Number(srv.adminRevision) || 0));
          const curSeq = Math.max(0, Math.floor(Number(cur.saveSeq) || 0));
          const srvSeq = Math.max(0, Math.floor(Number(srv.saveSeq) || 0));
          const srvDonate =
            srv.donate && typeof srv.donate === 'object'
              ? (srv.donate as Record<string, unknown>)
              : null;
          const srvCharges = Array.isArray(srvDonate?.claimedChargeIds)
            ? srvDonate.claimedChargeIds.filter((x): x is string => typeof x === 'string')
            : [];
          const curChargeSet = new Set(cur.donate?.claimedChargeIds || []);
          const hasMissingCharges = srvCharges.some((cid) => !curChargeSet.has(cid));
          // Ignore outdated in-flight skippedStale responses that are no newer than current local state
          if (
            srvAdminRev <= curAdminRev &&
            !hasMissingCharges &&
            curSeq > 0 &&
            srvSeq <= curSeq
          ) {
            return;
          }
        }
        const incomingCoins =
          Array.isArray(info.serverCoins) && info.serverCoins.length > 0
            ? info.serverCoins
            : coinsRef.current;
        const parsed = parseSave(
          JSON.stringify({
            state: info.serverState,
            coins: incomingCoins,
          })
        );
        if (parsed.bundle) {
          discardPendingSync();
          const hydrated = hydrateState(parsed.bundle);
          const nextState =
            info.error === 'admin_sync'
              ? {
                  ...hydrated.state,
                  activeTab: stateRef.current.activeTab,
                  marketTradeTab: stateRef.current.marketTradeTab,
                  citySubtab: stateRef.current.citySubtab,
                  socialSubtab: stateRef.current.socialSubtab,
                  clanSubtab: stateRef.current.clanSubtab,
                }
              : hydrated.state;
          onAdoptSaveSeq?.(Math.max(0, Math.floor(Number(nextState.saveSeq) || 0)));
          stateRef.current = nextState;
          coinsRef.current = hydrated.coins;
          setState(nextState);
          setCoins(hydrated.coins);
          try {
            const serialized = JSON.stringify(buildBundle(nextState, hydrated.coins));
            localStorage.setItem(getActiveSaveStorageKey(), serialized);
            const regionCloudKey = getSelectedServerRegion() === 'ru' ? `${CLOUD_KEY}_ru` : CLOUD_KEY;
            telegram.saveCloud(regionCloudKey, serialized, true);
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
    },
    [coinsRef, notify, setCoins, setState, stateRef]
  );
  handleSyncViolationRef.current = handleSyncViolation;

  // Telegram Init, Auth & CloudStorage Hydration
  useEffect(() => {
    telegram.init(() => {
      onTelegramBackRef.current();
    });

    if (!deferAutoAuthRef.current) {
      if (telegram.isActive() || hasSession()) {
        void authenticateTelegramNow('auto');
      } else {
        setHydratingAuth(false);
      }
    } else {
      setHydratingAuth(false);
    }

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

  // Sync invited referrals when opening Referral tab (with 15s live online polling)
  useEffect(() => {
    if (state.activeTab !== 'referral' || !sessionReady || !hasSession()) return;
    let cancelled = false;

    const loadReferrals = async (initial = false) => {
      if (!initial && typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      const remoteInvitees = await fetchReferralStatus();
      if (cancelled || !remoteInvitees || remoteInvitees.length === 0) return;

      const prevInvitees = stateRef.current.referral.invitees;
      const localById = new Map(prevInvitees.map((i) => [i.id, i]));
      let durableChanged = false;
      let anyChanged = false;

      const merged = remoteInvitees.map((ri) => {
        const existing = localById.get(ri.id);
        const isQualified = ri.qualified || Boolean(existing?.qualified);
        const tradesCount =
          typeof ri.tradesCount === 'number'
            ? ri.tradesCount
            : isQualified
              ? Math.max(3, existing?.tradesCount ?? 3)
              : (existing?.tradesCount ?? 0);
        const day =
          typeof ri.day === 'number'
            ? ri.day
            : isQualified
              ? Math.max(2, existing?.day ?? 2)
              : (existing?.day ?? 1);
        const netWorth =
          typeof ri.netWorth === 'number'
            ? ri.netWorth
            : isQualified
              ? Math.max(150, existing?.netWorth ?? 150)
              : (existing?.netWorth ?? 100);
        const rewardClaimed = Boolean(existing?.rewardClaimed) || ri.rewardClaimed;

        if (
          !existing ||
          existing.nick !== ri.nick ||
          existing.avatar !== ri.avatar ||
          existing.qualified !== isQualified ||
          existing.rewardClaimed !== rewardClaimed ||
          existing.tradesCount !== tradesCount ||
          existing.day !== day ||
          existing.netWorth !== netWorth
        ) {
          durableChanged = true;
          anyChanged = true;
        }
        if (
          existing?.isOnline !== ri.isOnline ||
          existing?.lastSeenAt !== ri.lastSeenAt ||
          existing?.hidden !== ri.hidden
        ) {
          anyChanged = true;
        }

        return {
          id: ri.id,
          nick: ri.nick,
          avatar: ri.avatar,
          joinedAtMs: ri.joinedAtMs,
          tradesCount,
          day,
          netWorth,
          qualified: isQualified,
          rewardClaimed,
          isOnline: ri.isOnline,
          lastSeenAt: ri.lastSeenAt,
          hidden: ri.hidden,
        };
      });

      if (!anyChanged) return;
      const applyMerge = (prev: GameState): GameState => {
        const curById = new Map(prev.referral.invitees.map((i) => [i.id, i]));
        const nextMerged = merged.map((m) => {
          const cur = curById.get(m.id);
          return cur
            ? {
                ...m,
                qualified: m.qualified || cur.qualified,
                rewardClaimed: m.rewardClaimed || cur.rewardClaimed,
              }
            : m;
        });
        const remoteIds = new Set(nextMerged.map((m) => m.id));
        const localOnly = prev.referral.invitees.filter((i) => !remoteIds.has(i.id));
        return {
          ...prev,
          referral: {
            ...prev.referral,
            invitees: [...nextMerged, ...localOnly],
          },
        };
      };

      if (durableChanged) {
        updateAndSave(applyMerge);
      } else {
        setState((prev) => {
          const updated = applyMerge(prev);
          stateRef.current = updated;
          return updated;
        });
      }
    };

    void loadReferrals(true);
    const id = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      void loadReferrals(false);
    }, wsLive ? 60_000 : 25_000);
    const onResume = () => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        void loadReferrals(true);
      }
    };
    document.addEventListener('visibilitychange', onResume);
    window.addEventListener('focus', onResume);
    return () => {
      cancelled = true;
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onResume);
      window.removeEventListener('focus', onResume);
    };
  }, [state.activeTab, sessionReady, wsLive]); // eslint-disable-line react-hooks/exhaustive-deps

  // Dedicated presence heartbeat + immediate ping & social refresh when returning to the app
  useEffect(() => {
    if (!sessionReady || !hasSession()) return;
    let cancelled = false;
    void pingPresence(true);

    // Periodic presence keep-alive only (full wake check runs strictly on focus/visibility return)
    const heartbeatMs = wsLive ? 60_000 : 25_000;
    const heartbeatId = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      void pingPresence(false);
    }, heartbeatMs);

    const onAppVisible = () => {
      if (cancelled) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      void pingPresence(true);

      // On waking up from background / minimizing, check if remote cloud save advanced on another client
      const now = Date.now();
      if (now - lastWakeCheckMsRef.current >= 4000 && !hydratingAuth) {
        lastWakeCheckMsRef.current = now;
        void fetchSavedStateWithStatus().then((remoteRes) => {
          if (cancelled || !remoteRes.ok || !remoteRes.save) return;
          const remote = remoteRes.save;
          const remoteStateObj =
            remote.state && typeof remote.state === 'object'
              ? (remote.state as Record<string, unknown>)
              : null;
          if (!remoteStateObj) return;

          const remoteSaveSeq = Math.max(0, Math.floor(Number(remoteStateObj.saveSeq) || 0));
          const localSaveSeq = Math.max(0, Math.floor(Number(stateRef.current.saveSeq) || 0));
          const remoteAdminRev = Math.max(0, Math.floor(Number(remoteStateObj.adminRevision) || 0));
          const localAdminRev = Math.max(0, Math.floor(Number(stateRef.current.adminRevision) || 0));

          const remoteDonateObj =
            remoteStateObj.donate && typeof remoteStateObj.donate === 'object'
              ? (remoteStateObj.donate as Record<string, unknown>)
              : null;
          const remoteChargeIds = Array.isArray(remoteDonateObj?.claimedChargeIds)
            ? remoteDonateObj.claimedChargeIds.filter((x): x is string => typeof x === 'string')
            : [];
          const localChargeSet = new Set(stateRef.current.donate?.claimedChargeIds || []);
          const serverHasMissingChargeIds = remoteChargeIds.some((cid) => !localChargeSet.has(cid));

          let localSavedAtMs = 0;
          try {
            const localRaw = localStorage.getItem(getActiveSaveStorageKey());
            if (localRaw) localSavedAtMs = Number(parseSave(localRaw).bundle?.savedAtMs) || 0;
          } catch {
            localSavedAtMs = 0;
          }
          const remoteSavedAtMs = remote.updated_at ? Date.parse(remote.updated_at) || 0 : 0;

          const remoteIsNewer =
            remoteAdminRev > localAdminRev ||
            serverHasMissingChargeIds ||
            (localSaveSeq > 0 && remoteSaveSeq > 0
              ? remoteSaveSeq > localSaveSeq
              : remoteSaveSeq > 0 && localSaveSeq === 0
                ? true
                : localSaveSeq > 0 && remoteSaveSeq === 0
                  ? false
                  : !hasPendingSync() && remoteSavedAtMs > localSavedAtMs + 5_000);

          if (remoteIsNewer) {
            handleSyncViolationRef.current({
              error: 'admin_sync',
              serverState: remoteStateObj,
              serverCoins: Array.isArray(remote.coins) ? remote.coins : [],
            });
          }
        });
      }

      const cur = stateRef.current;
      const season = getSeasonClockState(Date.now()).seasonNumber;
      const viewingTop = cur.activeTab === 'social' && cur.socialSubtab === 'top';
      const viewingCopy = cur.activeTab === 'market' && cur.marketTradeTab === 'copy';
      if (viewingTop || viewingCopy) {
        void fetchLeaderboardSnapshot(season, 200).then((snap) => {
          if (!cancelled && snap) {
            setLiveTop(snap.rows);
            setLiveTopMeta({ totalPlayers: snap.totalPlayers, myRank: snap.myRank, myEntry: snap.myEntry });
          }
        });
        if (viewingTop) {
          void fetchLeaderboardSnapshot(season, 200, 'all').then((allSnap) => {
            if (!cancelled && allSnap) {
              setLiveAllTimeTop(allSnap.rows);
              setLiveAllTimeTopMeta({
                totalPlayers: allSnap.totalPlayers,
                myRank: allSnap.myRank,
                myEntry: allSnap.myEntry,
              });
            }
          });
        }
        if (viewingCopy) {
          void fetchCopyTraders(season, 12).then((traders) => {
            if (!cancelled && traders) setLiveCopyTraders(traders);
          });
        }
      }
      if (cur.activeTab === 'clans' || viewingTop) {
        void fetchClans().then((list) => {
          if (!cancelled && list) setLiveClans(list);
        });
      }
      const tag = cur.customSyndicate?.tag || '';
      if (cur.activeTab === 'clans' && hasClan(cur) && tag) {
        void fetchClanRosterDetails(tag).then((details) => {
          if (!cancelled && details && details.isMember !== false) {
            setLiveClanRoster(details.members);
          }
        });
      }
    };

    const tgActivatedCleanup = telegram.onActivated(onAppVisible);
    document.addEventListener('visibilitychange', onAppVisible);
    window.addEventListener('focus', onAppVisible);
    window.addEventListener('pageshow', onAppVisible);
    return () => {
      cancelled = true;
      window.clearInterval(heartbeatId);
      tgActivatedCleanup();
      document.removeEventListener('visibilitychange', onAppVisible);
      window.removeEventListener('focus', onAppVisible);
      window.removeEventListener('pageshow', onAppVisible);
    };
  }, [hydratingAuth, sessionReady, wsLive, stateRef]);

  // Live leaderboard & copy-trading pool
  useEffect(() => {
    const viewingTop = state.activeTab === 'social' && state.socialSubtab === 'top';
    const viewingCopy = state.activeTab === 'market' && state.marketTradeTab === 'copy';
    if (!sessionReady || (!viewingTop && !viewingCopy)) return;
    let cancelled = false;
    const load = async (initial = false) => {
      if (!initial && typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      if (initial && viewingTop && hasSession()) {
        if (hasPendingSync()) {
          await flushPendingSync();
        } else {
          await syncNow(buildSyncPayload(stateRef.current, coinsRef.current));
        }
        if (cancelled) return;
      }
      const season = getSeasonClockState(Date.now()).seasonNumber;
      const [snap, allSnap, traders] = await Promise.all([
        fetchLeaderboardSnapshot(season, 200),
        viewingTop ? fetchLeaderboardSnapshot(season, 200, 'all') : Promise.resolve(null),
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
      if (!cancelled && allSnap) {
        setLiveAllTimeTop(allSnap.rows);
        setLiveAllTimeTopMeta({
          totalPlayers: allSnap.totalPlayers,
          myRank: allSnap.myRank,
          myEntry: allSnap.myEntry,
        });
      }
      if (!cancelled && traders) setLiveCopyTraders(traders);
    };
    void load(true);
    const id = window.setInterval(() => void load(false), wsLive ? 50_000 : 20_000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [state.activeTab, state.socialSubtab, state.marketTradeTab, sessionReady, wsLive]);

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
    const id = window.setInterval(() => void loadClans(false), wsLive ? 60_000 : 25_000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [state.activeTab, state.socialSubtab, sessionReady, wsLive]);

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
        setClanWeeklyContracts(null);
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
      setClanWeeklyContracts(details.weeklyContracts ?? null);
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
        const nextFounderId = details.founderUserId || curSyn.founderUserId;
        const nextFounderName = details.founderName || curSyn.founderName;
        const hasRemoteLabels = details.roleLabels !== undefined;
        const remoteResearch = hasRemoteLabels
          ? Array.isArray(nextLabels?.__research)
            ? nextLabels.__research
            : []
          : null;
        const prevAnn = (curSyn.roleLabels?.__announcement || '').trim();
        const nextAnn = (nextLabels?.__announcement || '').trim();
        const prevAnnAt = curSyn.roleLabels?.__announcementAt || '';
        const nextAnnAt = nextLabels?.__announcementAt || '';
        const isFreshIncomingAnnouncement =
          Boolean(nextAnn) && (nextAnn !== prevAnn || (nextAnnAt && nextAnnAt !== prevAnnAt));
        const nextClanXp =
          typeof details.clanXp === 'number' && Number.isFinite(details.clanXp)
            ? Math.max(0, Math.round(details.clanXp))
            : stateRef.current.clanXp;
        const nextClanTreasury =
          typeof details.clanTreasury === 'number' && Number.isFinite(details.clanTreasury)
            ? Math.max(0, Math.round(details.clanTreasury * 100) / 100)
            : stateRef.current.clanTreasury;
        const nextResearchKey = remoteResearch ? [...remoteResearch].sort().join(',') : null;
        const curResearchKey = Object.keys(stateRef.current.clanUpgrades || {})
          .filter((k) => Boolean(stateRef.current.clanUpgrades[k]))
          .sort()
          .join(',');
        const changed =
          nextMotto !== curSyn.motto ||
          nextIcon !== curSyn.icon ||
          nextRole !== curSyn.role ||
          nextFounderId !== curSyn.founderUserId ||
          nextFounderName !== curSyn.founderName ||
          (nextRole === 'leader') !== Boolean(curSyn.isFounder) ||
          nextClanXp !== stateRef.current.clanXp ||
          nextClanTreasury !== stateRef.current.clanTreasury ||
          (nextResearchKey !== null && nextResearchKey !== curResearchKey) ||
          JSON.stringify(nextLabels || {}) !== JSON.stringify(curSyn.roleLabels || {});
        if (changed) {
          updateAndSave((prev) => {
            if (!prev.customSyndicate || prev.customSyndicate.tag !== tag) return prev;
            const nextClanUpgrades: Record<string, boolean> =
              remoteResearch !== null
                ? Object.fromEntries(remoteResearch.map((id) => [id, true]))
                : prev.clanUpgrades;
            return {
              ...prev,
              clanXp: nextClanXp,
              clanTreasury: nextClanTreasury,
              clanUpgrades: nextClanUpgrades,
              customSyndicate: {
                ...prev.customSyndicate,
                motto: nextMotto,
                icon: nextIcon,
                role: nextRole,
                founderUserId: nextFounderId,
                founderName: nextFounderName,
                isFounder: nextRole === 'leader',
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
    const id = window.setInterval(() => void run(false), wsLive ? 35_000 : 20_000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [state.activeTab, state.syndicateId, myClanTag, sessionReady, wsLive, syncClanRoster]); // eslint-disable-line react-hooks/exhaustive-deps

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
    const invitesMs = state.activeTab === 'clans' ? (wsLive ? 35_000 : 20_000) : 90_000;
    const id = window.setInterval(loadInvites, invitesMs);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [sessionReady, state.syndicateId, state.activeTab, wsLive]); // eslint-disable-line react-hooks/exhaustive-deps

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

  useEffect(() => onWsStatusChange(setWsLive), []);

  useEffect(() => {
    syncWsSession(sessionReady, getSelectedServerRegion());
  }, [sessionReady]);

  useEffect(() => {
    if (!sessionReady) return;
    const topics = ['chat:global', 'dm', 'friends'];
    if (hasClan(stateRef.current)) topics.push('chat:clan');
    return acquireWsTopics(topics);
  }, [sessionReady, state.syndicateId, stateRef]);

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
    const intervalMs = wsLive ? 45_000 : chatOpen && chatChannel !== 'dm' ? 2500 : 15000;
    const id = window.setInterval(poll, intervalMs);
    return () => window.clearInterval(id);
  }, [sessionReady, wsLive, chatOpen, chatChannel, state.syndicateId, refreshRemoteChat, stateRef]);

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
        const newestIncoming = adjustedThreads.find(
          (th) => th.unreadCount > (prevMap.get(th.peerId) ?? 0)
        );
        if (newestIncoming) {
          playSfx('dm_notify');
          const senderLabel = (newestIncoming.nick || 'Trader').slice(0, 22);
          const snippet = (newestIncoming.lastText || '').trim().slice(0, 48);
          notify(
            stateRef.current.lang === 'en'
              ? `💌 New DM from ${senderLabel}${snippet ? `: ${snippet}` : ''}`
              : `💌 Новое ЛС от ${senderLabel}${snippet ? `: ${snippet}` : ''}`
          );
        }
      }
      prevDmUnreadMapRef.current = new Map(
        adjustedThreads.map((th) => [th.peerId, th.unreadCount])
      );

      setDmThreads((prev) => {
        if (prev.length === adjustedThreads.length) {
          let same = true;
          for (let i = 0; i < prev.length; i += 1) {
            const a = prev[i];
            const b = adjustedThreads[i];
            if (
              a.peerId !== b.peerId ||
              a.unreadCount !== b.unreadCount ||
              a.lastAt !== b.lastAt ||
              a.lastText !== b.lastText ||
              a.isOnline !== b.isOnline ||
              a.nick !== b.nick ||
              a.tag !== b.tag ||
              a.avatar !== b.avatar
            ) {
              same = false;
              break;
            }
          }
          if (same) return prev;
        }
        return adjustedThreads;
      });
      setDmUnreadCount(adjustedUnread);
    };
    loadDmThreadsRef.current = () => {
      void loadThreads();
    };
    void loadThreads();
    const intervalMs = wsLive ? 50_000 : chatOpen && chatChannel === 'dm' && !activeDmPeer ? 3000 : 15000;
    const id = window.setInterval(loadThreads, intervalMs);
    return () => {
      cancelled = true;
      loadDmThreadsRef.current = null;
      window.clearInterval(id);
    };
  }, [sessionReady, wsLive, chatOpen, chatChannel, activeDmPeer, modalOpenRef, playSfx]);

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

    loadActiveDmRef.current = () => {
      void loadConversation(false);
    };
    void loadConversation(true);
    const id = window.setInterval(() => {
      void loadConversation(false);
    }, wsLive ? 20_000 : 2500);
    return () => {
      cancelled = true;
      loadActiveDmRef.current = null;
      window.clearInterval(id);
    };
  }, [sessionReady, wsLive, chatOpen, chatChannel, activeDmPeer?.id, playSfx]); // eslint-disable-line react-hooks/exhaustive-deps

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
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      void loadProfile(false);
    }, 30_000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [inspectedTarget]);

  const prevIncomingFriendIdsRef = useRef<Set<string> | null>(null);
  const refreshFriends = useCallback(async (showSpinner = false) => {
    if (!hasSession()) return;
    if (showSpinner) setFriendsLoading(true);
    const snap = await fetchFriends();
    if (showSpinner) setFriendsLoading(false);
    if (!snap) return;

    const prevSet = prevIncomingFriendIdsRef.current;
    if (prevSet !== null) {
      const newlyArrived = snap.incoming.find((req) => !prevSet.has(req.id));
      if (newlyArrived) {
        playSfx('dm_notify');
        notify(
          stateRef.current.lang === 'en'
            ? `🤝 Friend request from ${newlyArrived.nick}`
            : `🤝 Заявка в друзья от ${newlyArrived.nick}`
        );
      }
    }
    prevIncomingFriendIdsRef.current = new Set(snap.incoming.map((r) => r.id));
    setFriends(snap.friends);
    setIncomingFriendRequests(snap.incoming);
    setOutgoingFriendRequests(snap.outgoing);
  }, [notify, playSfx, stateRef]);

  useEffect(() => {
    if (!sessionReady) return;
    const isViewingFriends = state.activeTab === 'friends' || state.activeTab === 'minigames';
    void refreshFriends(isViewingFriends && friends.length === 0);
    const intervalMs = wsLive ? 60_000 : isViewingFriends ? 12_000 : 25_000;
    const id = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      void refreshFriends(false);
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [sessionReady, wsLive, state.activeTab, refreshFriends]); // eslint-disable-line react-hooks/exhaustive-deps

  // Handle real-time WebSocket social pushes (chat, DM, friends)
  useEffect(() => {
    if (!sessionReady) return;
    return onWsEvent((evt) => {
      if (evt.type === 'chat_message') {
        const raw = evt.message;
        const myUid = getAuthUserId();
        const isSelf = Boolean(myUid && String(myUid) === raw.userId);
        if (!isSelf && readBlockedPlayers().some((b) => b.id === raw.userId)) {
          return;
        }
        if (evt.channel === 'clan' && !hasClan(stateRef.current)) {
          return;
        }
        const confirmed = formatRemoteChatMessage({ ...raw, isSelf });
        if (evt.channel === 'global') {
          if (isSelf) {
            globalSessionSelfIdsRef.current.add(confirmed.id);
          }
          const numMatch = /^srv_(\d+)$/.exec(confirmed.id);
          if (numMatch) {
            const num = Number(numMatch[1]);
            if (num > globalChatBaselineMaxNumRef.current) {
              globalChatBaselineMaxNumRef.current = num;
            }
          }
          lastSeenServerChatIdRef.current.global = confirmed.id;
          const isViewing = modalOpenRef.current.chatOpen && chatChannelRef.current === 'global';
          setState((prev) => {
            const nextList = [
              ...prev.chatMessages.filter(
                (m) =>
                  m.id !== confirmed.id &&
                  !(m.id.startsWith('tmp_') && m.sender === confirmed.sender && m.text === confirmed.text)
              ),
              confirmed,
            ].slice(-40);
            const updated: GameState = {
              ...prev,
              chatMessages: nextList,
              unreadChat: !isSelf && !isViewing ? true : prev.unreadChat,
            };
            stateRef.current = updated;
            return updated;
          });
          return;
        }

        lastSeenServerChatIdRef.current.clan = confirmed.id;
        const isViewing = modalOpenRef.current.chatOpen && chatChannelRef.current === 'clan';
        setState((prev) => {
          const nextList = [
            ...prev.clanChatMessages.filter(
              (m) =>
                m.id !== confirmed.id &&
                !(m.id.startsWith('tmp_') && m.sender === confirmed.sender && m.text === confirmed.text)
            ),
            confirmed,
          ].slice(-40);
          const updated: GameState = {
            ...prev,
            clanChatMessages: nextList,
            unreadClanChat: !isSelf && !isViewing ? true : prev.unreadClanChat,
          };
          stateRef.current = updated;
          return updated;
        });
        return;
      }

      if (evt.type === 'dm_message') {
        const raw = evt.message;
        const myUid = getAuthUserId();
        const isSelf = Boolean(myUid && String(myUid) === raw.senderId);
        const peerId = isSelf ? raw.recipientId : raw.senderId;
        if (!isSelf && readBlockedPlayers().some((b) => b.id === peerId)) {
          return;
        }
        const dmRow: RemoteDirectMessage = { ...raw, isSelf };
        const isViewingPeer =
          modalOpenRef.current.chatOpen &&
          chatChannelRef.current === 'dm' &&
          activeDmPeerIdRef.current === peerId;

        if (isViewingPeer) {
          if (!isSelf && lastSeenDmMsgIdRef.current[peerId] !== dmRow.id) {
            playSfx('dm_notify');
          }
          lastSeenDmMsgIdRef.current[peerId] = dmRow.id;
          setDmMessages((prev) => {
            if (prev.some((m) => m.id === dmRow.id)) return prev;
            const cleaned = prev.filter(
              (m) => !(isSelf && m.id.startsWith('tmp_dm_') && m.text === dmRow.text)
            );
            return [...cleaned, dmRow];
          });
          if (!isSelf) {
            // Sync read_at on server while keeping DM open
            loadActiveDmRef.current?.();
          }
          return;
        }

        loadDmThreadsRef.current?.();
        return;
      }

      if (evt.type === 'friends_dirty') {
        void refreshFriends(false);
      }
    });
  }, [sessionReady, modalOpenRef, playSfx, refreshFriends, setState, stateRef]);

  const handleSendFriendRequest = useCallback(
    async (target: { id: string; nick: string }): Promise<boolean> => {
      if (!hasSession()) return false;
      const isEn = stateRef.current.lang === 'en';
      const res = await sendFriendRequestRemote(target.id);
      if (!res.ok) {
        playSfx('error');
        notify(
          res.error === 'friends_limit_reached'
            ? isEn
              ? 'Friends list limit reached.'
              : 'Достигнут лимит списка друзей.'
            : isEn
              ? 'Could not send friend request.'
              : 'Не удалось отправить заявку в друзья.'
        );
        return false;
      }
      playSfx('friend_add');
      if (res.status === 'accepted') {
        notify(
          isEn
            ? `${target.nick} is now in your friends!`
            : `${target.nick} теперь у тебя в друзьях!`
        );
      } else {
        notify(
          isEn
            ? `Friend request sent to ${target.nick}.`
            : `Заявка в друзья отправлена: ${target.nick}.`
        );
      }
      setInspectedProfile((prev) =>
        prev && prev.id === target.id
          ? {
              ...prev,
              friendStatus: res.status === 'accepted' ? 'friend' : 'outgoing',
              ...(res.friendshipId ? { friendshipId: res.friendshipId } : {}),
            }
          : prev
      );
      void refreshFriends(false);
      return true;
    },
    [notify, playSfx, refreshFriends, stateRef]
  );

  const handleRespondFriendRequest = useCallback(
    async (friendshipId: string, accept: boolean, peerNick?: string): Promise<boolean> => {
      if (!hasSession()) return false;
      const isEn = stateRef.current.lang === 'en';
      const res = await respondFriendRequestRemote(friendshipId, accept);
      if (!res.ok) {
        playSfx('error');
        notify(isEn ? 'Request is no longer active.' : 'Заявка больше не активна.');
        void refreshFriends(false);
        return false;
      }
      playSfx(accept ? 'friend_add' : 'cancel');
      notify(
        accept
          ? isEn
            ? `${peerNick || 'Player'} added to friends!`
            : `${peerNick || 'Игрок'} добавлен в друзья!`
          : isEn
            ? 'Request removed.'
            : 'Заявка убрана.'
      );
      setInspectedProfile((prev) =>
        prev && prev.friendshipId === friendshipId
          ? { ...prev, friendStatus: accept ? 'friend' : 'none', friendshipId: accept ? friendshipId : null }
          : prev
      );
      void refreshFriends(false);
      return true;
    },
    [notify, playSfx, refreshFriends, stateRef]
  );

  const handleRemoveFriend = useCallback(
    async (friendUserId: string, peerNick?: string): Promise<boolean> => {
      if (!hasSession()) return false;
      const isEn = stateRef.current.lang === 'en';
      const ok = await removeFriendRemote(friendUserId);
      if (!ok) {
        playSfx('error');
        return false;
      }
      playSfx('cancel');
      notify(
        isEn
          ? `${peerNick || 'Player'} removed from friends.`
          : `${peerNick || 'Игрок'} удалён из друзей.`
      );
      setInspectedProfile((prev) =>
        prev && prev.id === friendUserId ? { ...prev, friendStatus: 'none', friendshipId: null } : prev
      );
      void refreshFriends(false);
      return true;
    },
    [notify, playSfx, refreshFriends, stateRef]
  );

  const handleInspectPlayer = useCallback(
    (player: {
      id: string;
      nick: string;
      avatar: string;
      isPlayer: boolean;
      isOnline?: boolean;
      tag?: string;
    }) => {
      playSfx('click');
      if (player.isPlayer) {
        setProfileOpen(true);
        return;
      }
      setActionSheetTarget({
        id: player.id,
        nick: player.nick,
        avatar: player.avatar,
        ...(player.tag ? { tag: player.tag } : {}),
        ...(typeof player.isOnline === 'boolean' ? { isOnline: player.isOnline } : {}),
      });
    },
    [playSfx, setProfileOpen]
  );

  const handleOpenDmWithPeer = useCallback(
    (peer: DmPeer) => {
      playSfx('nav');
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
    playSfx('nav');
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
      ...(typeof actionSheetTarget.isOnline === 'boolean' ? { isOnline: actionSheetTarget.isOnline } : {}),
    });
  }, [actionSheetTarget, handleOpenDmWithPeer]);

  const handleOpenDmPeerProfile = useCallback(
    (peer: DmPeer) => {
      playSfx('nav');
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
      const nowMs = Date.now();
      if (nowMs - lastDmSentAtRef.current < 2_000) {
        notify(
          stateRef.current.lang === 'en'
            ? 'Max 1 message every 2 seconds'
            : 'Не чаще 1 сообщения в 2 секунды'
        );
        return;
      }
      lastDmSentAtRef.current = nowMs;
      const tempId = `tmp_dm_${nowMs}_${Math.random().toString(36).slice(2, 6)}`;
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
        nameStyleId: stateRef.current.equippedNameStyleId,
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
              ? 'Max 1 message every 2 seconds'
              : 'Не чаще 1 сообщения в 2 секунды'
          );
        } else if (res.error === 'sticker_cooldown') {
          notify(
            stateRef.current.lang === 'en'
              ? 'Max 1 sticker every 4 seconds'
              : 'Не чаще 1 стикера в 4 секунды'
          );
        } else if (res.error === 'sticker_locked') {
          notify(
            stateRef.current.lang === 'en'
              ? 'Unlock this sticker pack in the Premium Shop first'
              : 'Сначала открой этот стикерпак в Магазине'
          );
        } else if (res.error === 'invalid_sticker') {
          notify(
            stateRef.current.lang === 'en'
              ? 'Invalid sticker format'
              : 'Некорректный стикер'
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
      const nowMs = Date.now();
      if (nowMs - lastChatSentAtRef.current < 2_000) {
        notify(
          stateRef.current.lang === 'en'
            ? 'Max 1 message every 2 seconds'
            : 'Не чаще 1 сообщения в 2 секунды'
        );
        return;
      }
      lastChatSentAtRef.current = nowMs;

      const now = new Date();
      const hh = String(now.getHours()).padStart(2, '0');
      const mm = String(now.getMinutes()).padStart(2, '0');
      const tempId = `tmp_${nowMs}_${Math.random().toString(36).slice(2, 6)}`;
      const role =
        channel === 'clan'
          ? stateRef.current.lang === 'en'
            ? getPlayerClanRole(stateRef.current).en
            : getPlayerClanRole(stateRef.current).ru
          : undefined;
      playSfx('chat');

      const curSynTag = getPlayerSyndicateInfo(stateRef.current)?.tag;
      const optimisticMsg: ChatMessage = {
        id: tempId,
        sender: playerName,
        avatar: stateRef.current.avatar,
        ...(curSynTag ? { tag: curSynTag } : {}),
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

        if (
          res.error === 'rate_limited' ||
          res.error === 'sticker_cooldown' ||
          res.error === 'sticker_locked' ||
          res.error === 'invalid_sticker'
        ) {
          if (res.error === 'rate_limited') {
            notify(
              stateRef.current.lang === 'en'
                ? 'Max 1 message every 2 seconds'
                : 'Не чаще 1 сообщения в 2 секунды'
            );
          } else if (res.error === 'sticker_cooldown') {
            notify(
              stateRef.current.lang === 'en'
                ? 'Max 1 sticker every 4 seconds'
                : 'Не чаще 1 стикера в 4 секунды'
            );
          } else if (res.error === 'sticker_locked') {
            notify(
              stateRef.current.lang === 'en'
                ? 'Unlock this sticker pack in the Premium Shop first'
                : 'Сначала открой этот стикерпак в Магазине'
            );
          } else {
            notify(
              stateRef.current.lang === 'en'
                ? 'Invalid sticker format'
                : 'Некорректный стикер'
            );
          }
          setState((s) => {
            const list = (channel === 'clan' ? s.clanChatMessages : s.chatMessages).filter(
              (m) => m.id !== tempId
            );
            const updated: GameState =
              channel === 'clan' ? { ...s, clanChatMessages: list } : { ...s, chatMessages: list };
            stateRef.current = updated;
            return updated;
          });
        } else if (res.error === 'not_in_clan' && hasPendingSync()) {
          void flushPendingSync({ keepalive: false });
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
    let joinedRemoteClan: RemoteClan | undefined;
    if (hasSession()) {
      setJoiningClanTag(clan.tag);
      const remote = await joinClanRemote(clan.tag);
      setJoiningClanTag(null);
      if (!remote.ok || !remote.clan) {
        playSfx('error');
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
      joinedRemoteClan = remote.clan;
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
      if (joinedRemoteClan) {
        const remoteXp = typeof joinedRemoteClan.clanXp === 'number' ? joinedRemoteClan.clanXp : undefined;
        const remoteTreasury =
          typeof joinedRemoteClan.clanTreasury === 'number' ? joinedRemoteClan.clanTreasury : undefined;
        const remoteResIds = Array.isArray(joinedRemoteClan.roleLabels?.__research)
          ? joinedRemoteClan.roleLabels.__research
          : undefined;
        if (remoteXp !== undefined || remoteTreasury !== undefined || remoteResIds !== undefined) {
          updateAndSave((prev) => ({
            ...prev,
            ...(remoteXp !== undefined ? { clanXp: remoteXp } : {}),
            ...(remoteTreasury !== undefined ? { clanTreasury: remoteTreasury } : {}),
            ...(remoteResIds !== undefined
              ? { clanUpgrades: Object.fromEntries(remoteResIds.map((id) => [id, true])) }
              : {}),
          }));
        }
      }
      setClanInvites([]);
      if (hasPendingSync()) void flushPendingSync({ keepalive: false });
      if (hasSession()) {
        void fetchClans().then((list) => list && setLiveClans(list));
        void syncClanRoster(nextClan.tag);
      }
    }
  };

  const handleLeaveSyndicate = async () => {
    const wasLeader = Boolean(
      stateRef.current.customSyndicate?.isFounder || stateRef.current.customSyndicate?.role === 'leader'
    );
    const lang = stateRef.current.lang;
    const res = dispatch({ type: 'leaveSyndicate', nowMs: Date.now() });
    if (res.ok) {
      setLiveClanRoster(null);
      setClanCapacityInfo(null);
      setClanWeeklyContracts(null);
      if (hasPendingSync()) void flushPendingSync({ keepalive: false });
      if (hasSession()) {
        const remote = await leaveClanRemote();
        if (wasLeader && remote.ok) {
          if (remote.disbanded) {
            notify(
              lang === 'en'
                ? 'You left the clan as its last member — the clan was closed.'
                : 'Ты вышел из клана последним — клан был закрыт.'
            );
          } else if (remote.newLeaderName) {
            notify(
              lang === 'en'
                ? `Leadership automatically transferred to ${remote.newLeaderName}.`
                : `Лидерство автоматически передано игроку ${remote.newLeaderName}.`
            );
          }
        }
        void fetchClans().then((list) => list && setLiveClans(list));
      }
    }
  };

  const handleDisbandClan = async (confirmTag: string): Promise<boolean> => {
    const cur = stateRef.current;
    if (!hasClan(cur) || !cur.customSyndicate) return false;
    const cleanConfirm = confirmTag.replace(/[^A-Z0-9А-ЯЁ]/gi, '').toUpperCase().slice(0, 4);
    if (cleanConfirm !== cur.customSyndicate.tag.toUpperCase()) {
      playSfx('error');
      notify(
        cur.lang === 'en'
          ? `Enter [${cur.customSyndicate.tag}] to confirm disbanding.`
          : `Введи тег [${cur.customSyndicate.tag}] для подтверждения роспуска.`
      );
      return false;
    }

    let disbandAdminRev: number | undefined;
    let disbandSaveSeq: number | undefined;
    if (hasSession()) {
      if (hasPendingSync()) {
        await flushPendingSync({ keepalive: false });
      }
      const remote = await disbandClanRemote(cleanConfirm);
      if (!remote.ok) {
        playSfx('error');
        const msg =
          remote.error === 'leader_only'
            ? cur.lang === 'en'
              ? 'Only the clan leader can disband the clan.'
              : 'Только глава клана может распустить клан.'
            : cur.lang === 'en'
              ? 'Could not disband the clan. Try again.'
              : 'Не удалось распустить клан. Попробуй снова.';
        notify(msg);
        return false;
      }
      disbandAdminRev = remote.adminRevision;
      disbandSaveSeq = remote.saveSeq;
    }

    const clanTag = cur.customSyndicate.tag;
    setLiveClanRoster(null);
    setClanCapacityInfo(null);
    setClanWeeklyContracts(null);
    updateAndSave(
      (prev) => ({
        ...prev,
        syndicateId: '',
        customSyndicate: null,
        clanXp: 0,
        clanTreasury: 0,
        clanContribTotal: 0,
        clanUpgrades: {},
        clanChatMessages: [],
        unreadClanChat: false,
        clanCooldownUntilMs: Date.now() + 24 * 60 * 60 * 1000,
        ...(typeof disbandAdminRev === 'number' && Number.isFinite(disbandAdminRev)
          ? { adminRevision: Math.max(Math.floor(Number(prev.adminRevision) || 0), Math.floor(disbandAdminRev)) }
          : {}),
        ...(typeof disbandSaveSeq === 'number' && Number.isFinite(disbandSaveSeq)
          ? { saveSeq: Math.max(Math.floor(Number(prev.saveSeq) || 0), Math.floor(disbandSaveSeq)) }
          : {}),
      }),
      coinsRef.current,
      true
    );
    playSfx('cancel');
    notify(
      cur.lang === 'en'
        ? `Clan [${clanTag}] has been disbanded.`
        : `Клан [${clanTag}] распущен.`
    );
    if (hasSession()) {
      void fetchClans().then((list) => list && setLiveClans(list));
    }
    return true;
  };

  const handleContributeClan = async (amountUsd: number): Promise<void> => {
    const cur = stateRef.current;
    const amt = Math.round(Number(amountUsd) * 100) / 100;
    if (!hasClan(cur) || !Number.isFinite(amt) || amt < 10) return;
    if (!hasSession()) {
      dispatch({ type: 'contributeClan', amountUsd: amt });
      return;
    }
    if (cur.balance < amt) {
      playSfx('error');
      notify(cur.lang === 'en' ? 'Not enough cash for contribution.' : 'Не хватает наличных для взноса.');
      return;
    }

    // Flush latest pending balance to server first so contribution validates against current cash
    if (hasPendingSync()) {
      await flushPendingSync({ keepalive: false });
    }
    const remote = await contributeClanRemote(amt);
    if (!remote.ok) {
      playSfx('error');
      if (remote.error === 'insufficient_balance') {
        notify(cur.lang === 'en' ? 'Not enough cash on server balance.' : 'Недостаточно средств для взноса.');
      } else {
        notify(
          cur.lang === 'en'
            ? 'Could not process clan contribution. Try again.'
            : 'Не удалось внести средства в казну. Попробуй снова.'
        );
      }
      return;
    }

    playSfx('pay');
    updateAndSave((prev) => ({
      ...prev,
      balance: typeof remote.balance === 'number' ? remote.balance : Math.max(0, Math.round((prev.balance - amt) * 100) / 100),
      clanXp: typeof remote.clanXp === 'number' ? remote.clanXp : prev.clanXp + (remote.gainedXp || 0),
      clanTreasury: typeof remote.clanTreasury === 'number' ? remote.clanTreasury : prev.clanTreasury + amt,
      clanContribTotal:
        typeof remote.clanContribTotal === 'number' ? remote.clanContribTotal : prev.clanContribTotal + amt,
      seasonBonusPoints:
        typeof remote.seasonBonusPoints === 'number'
          ? remote.seasonBonusPoints
          : prev.seasonBonusPoints + (remote.gainedSeasonPts || 0),
      stress:
        typeof remote.stress === 'number'
          ? Math.min(getMaxStress(prev), Math.max(0, Math.round(remote.stress)))
          : Math.min(getMaxStress(prev), prev.stress + 2),
      ...(typeof remote.adminRevision === 'number' && Number.isFinite(remote.adminRevision)
        ? { adminRevision: Math.max(Math.floor(Number(prev.adminRevision) || 0), Math.floor(remote.adminRevision)) }
        : {}),
      ...(typeof remote.saveSeq === 'number' && Number.isFinite(remote.saveSeq)
        ? { saveSeq: Math.max(Math.floor(Number(prev.saveSeq) || 0), Math.floor(remote.saveSeq)) }
        : {}),
    }));
    notify(
      cur.lang === 'en'
        ? `Treasury +$${amt} | Clan XP +${remote.gainedXp || 0}`
        : `Казна +$${amt} | Опыт клана +${remote.gainedXp || 0}`
    );
    if (cur.customSyndicate?.tag) {
      void syncClanRoster(cur.customSyndicate.tag);
    }
    void fetchClans().then((list) => list && setLiveClans(list));
  };

  const handleClaimClanContract = async (contractId: ClanWeeklyContractId): Promise<boolean> => {
    const cur = stateRef.current;
    if (!hasClan(cur) || !hasSession()) return false;
    if (hasPendingSync()) {
      await flushPendingSync({ keepalive: false });
    }
    const remote = await claimClanContractRemote(contractId);
    if (!remote.ok) {
      playSfx('error');
      const errMsg =
        remote.error === 'already_claimed'
          ? cur.lang === 'en'
            ? 'Reward already claimed this week.'
            : 'Награда за этот контракт уже получена на этой неделе.'
          : remote.error === 'contract_not_completed'
            ? cur.lang === 'en'
              ? 'Contract target not reached yet.'
              : 'Цель кланового контракта ещё не выполнена.'
            : cur.lang === 'en'
              ? 'Could not claim contract reward.'
              : 'Не удалось забрать награду контракта.';
      notify(errMsg);
      return false;
    }

    if (remote.weeklyContracts) {
      setClanWeeklyContracts(remote.weeklyContracts);
    }
    const nowMs = Date.now();
    playSfx('reward');
    updateAndSave((prev) => {
      const nextVault = remote.boostVault
        ? normalizeBoostVault(remote.boostVault, nowMs)
        : prev.boostVault;
      const nextFocus =
        typeof remote.focus === 'number' && Number.isFinite(remote.focus)
          ? Math.min(getMaxFocus(prev), Math.max(0, Math.round(remote.focus)))
          : prev.focus;
      const nextStress =
        typeof remote.stress === 'number' && Number.isFinite(remote.stress)
          ? Math.min(getMaxStress(prev), Math.max(0, Math.round(remote.stress)))
          : prev.stress;
      return {
        ...prev,
        boostVault: nextVault,
        focus: nextFocus,
        stress: nextStress,
        clanXp: typeof remote.clanXp === 'number' ? remote.clanXp : prev.clanXp,
        clanTreasury: typeof remote.clanTreasury === 'number' ? remote.clanTreasury : prev.clanTreasury,
        seasonBonusPoints:
          typeof remote.seasonBonusPoints === 'number'
            ? remote.seasonBonusPoints
            : prev.seasonBonusPoints + (remote.gainedSeasonPts || 0),
        ...(typeof remote.adminRevision === 'number' && Number.isFinite(remote.adminRevision)
          ? { adminRevision: Math.max(Math.floor(Number(prev.adminRevision) || 0), Math.floor(remote.adminRevision)) }
          : {}),
        ...(typeof remote.saveSeq === 'number' && Number.isFinite(remote.saveSeq)
          ? { saveSeq: Math.max(Math.floor(Number(prev.saveSeq) || 0), Math.floor(remote.saveSeq)) }
          : {}),
      };
    });

    const parts: string[] = [];
    if ((remote.gainedEnergy || 0) > 0) parts.push(`+${remote.gainedEnergy}⚡`);
    if ((remote.gainedStress || 0) > 0) parts.push(`+${remote.gainedStress}🧠`);
    if ((remote.gainedSeasonPts || 0) > 0) parts.push(`+${remote.gainedSeasonPts} 🏆`);
    if ((remote.clanXpGain || 0) > 0) parts.push(`+${remote.clanXpGain} XP`);
    if ((remote.clanTreasuryGain || 0) > 0) parts.push(`+$${remote.clanTreasuryGain}`);
    notify(
      cur.lang === 'en'
        ? `📜 Clan Contract claimed: ${parts.join(' | ')}`
        : `📜 Контракт клана получен: ${parts.join(' | ')}`
    );
    if (cur.customSyndicate?.tag) {
      void syncClanRoster(cur.customSyndicate.tag);
    }
    void fetchClans().then((list) => list && setLiveClans(list));
    return true;
  };

  const handleBuyClanUpgrade = async (upgradeId: string): Promise<void> => {
    const cur = stateRef.current;
    if (!hasClan(cur) || !cur.customSyndicate) return;
    if (!hasSession()) {
      dispatch({ type: 'buyClanUpgrade', upgradeId });
      return;
    }
    const remote = await researchClanRemote({ action: 'buy', upgradeId });
    if (!remote.ok) {
      playSfx('error');
      const errMap: Record<string, { ru: string; en: string }> = {
        forbidden: { ru: 'Только глава и замы могут запускать исследования.', en: 'Only leader and deputies can research.' },
        insufficient_treasury: { ru: 'Недостаточно средств в казне клана.', en: 'Not enough funds in clan treasury.' },
        level_too_low: { ru: 'Уровень клана пока слишком низкий.', en: 'Clan level is too low.' },
        missing_prerequisite: { ru: 'Сначала изучите предыдущую технологию ветки.', en: 'Research the previous node in this branch first.' },
        research_cap_reached: { ru: 'Достигнут лимит технологий клана (15/15).', en: 'Clan research cap reached (15/15).' },
        already_researched: { ru: 'Эта технология уже изучена.', en: 'Already researched.' },
      };
      const m = errMap[remote.error || ''] || {
        ru: 'Не удалось изучить технологию.',
        en: 'Could not unlock clan research.',
      };
      notify(cur.lang === 'en' ? m.en : m.ru);
      return;
    }
    playSfx('upgrade');
    const resIds = Array.isArray(remote.research) ? remote.research : [];
    updateAndSave((prev) => {
      if (!prev.customSyndicate) return prev;
      return {
        ...prev,
        clanXp: typeof remote.clanXp === 'number' ? remote.clanXp : prev.clanXp,
        clanTreasury: typeof remote.clanTreasury === 'number' ? remote.clanTreasury : prev.clanTreasury,
        clanUpgrades: Object.fromEntries(resIds.map((id) => [id, true])),
        customSyndicate: {
          ...prev.customSyndicate,
          roleLabels: remote.roleLabels ?? { ...(prev.customSyndicate.roleLabels || {}), __research: resIds },
        },
      };
    });
    notify(cur.lang === 'en' ? 'Clan research unlocked!' : 'Клановая технология изучена!');
    void syncClanRoster(cur.customSyndicate.tag);
  };

  const handleResetClanResearch = async (): Promise<void> => {
    const cur = stateRef.current;
    if (!hasClan(cur) || !cur.customSyndicate) return;
    if (!hasSession()) {
      dispatch({ type: 'resetClanResearch' });
      return;
    }
    const remote = await researchClanRemote({ action: 'reset' });
    if (!remote.ok) {
      playSfx('error');
      notify(
        remote.error === 'forbidden'
          ? cur.lang === 'en'
            ? 'Only leader and deputies can reset research.'
            : 'Только глава и замы могут сбрасывать науку.'
          : cur.lang === 'en'
            ? 'Could not reset clan research.'
            : 'Не удалось сбросить исследования.'
      );
      return;
    }
    playSfx('cancel');
    updateAndSave((prev) => {
      if (!prev.customSyndicate) return prev;
      return {
        ...prev,
        clanXp: typeof remote.clanXp === 'number' ? remote.clanXp : prev.clanXp,
        clanTreasury: typeof remote.clanTreasury === 'number' ? remote.clanTreasury : prev.clanTreasury,
        clanUpgrades: {},
        customSyndicate: {
          ...prev.customSyndicate,
          roleLabels: remote.roleLabels ?? prev.customSyndicate.roleLabels,
        },
      };
    });
    notify(
      cur.lang === 'en'
        ? `Research reset! Treasury refunded +$${remote.refund || 0}.`
        : `Наука сброшена! В казну возвращено +$${remote.refund || 0}.`
    );
    void syncClanRoster(cur.customSyndicate.tag);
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
        playSfx('error');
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
      if (hasPendingSync()) void flushPendingSync({ keepalive: false });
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
        playSfx('error');
        notify(
          cur.lang === 'en'
            ? 'Only the leader and deputies can edit the clan description.'
            : 'Только глава и замы могут менять описание клана.'
        );
        return false;
      }
    }
    playSfx('click');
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
        playSfx('error');
        notify(
          cur.lang === 'en'
            ? 'Only the leader and deputies can post announcements.'
            : 'Только глава и замы могут публиковать объявления клана.'
        );
        return false;
      }
      if (res.roleLabels) nextLabels = res.roleLabels;
    }
    playSfx('chat');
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
      playSfx('error');
      notify(
        cur.lang === 'en'
          ? 'Could not kick this member.'
          : 'Не удалось исключить участника.'
      );
      return false;
    }
    playSfx('cancel');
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
      playSfx('error');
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
    playSfx('equip');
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
      playSfx('error');
      notify(
        cur.lang === 'en'
          ? 'Failed to transfer leadership.'
          : 'Не удалось передать лидерство клана.'
      );
      return false;
    }
    playSfx('friend_add');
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
        playSfx('error');
        notify(
          cur.lang === 'en'
            ? 'Only the clan leader can rename roles.'
            : 'Только глава клана может переименовывать роли.'
        );
        return false;
      }
      if (res.roleLabels) nextLabels = res.roleLabels;
    }
    playSfx('click');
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
      playSfx('error');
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
    playSfx('friend_add');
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
      playSfx('error');
      notify(
        cur.lang === 'en'
          ? 'Wait for the 24h clan cooldown before accepting.'
          : 'Дождись окончания 24ч ожидания перед вступлением.'
      );
      return;
    }
    const res = await respondClanInviteRemote(inviteId, accept);
    if (!res.ok) {
      playSfx('error');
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
        const remoteXp = typeof res.clan.clanXp === 'number' ? res.clan.clanXp : undefined;
        const remoteTreasury = typeof res.clan.clanTreasury === 'number' ? res.clan.clanTreasury : undefined;
        const remoteResIds = Array.isArray(res.clan.roleLabels?.__research)
          ? res.clan.roleLabels.__research
          : undefined;
        if (remoteXp !== undefined || remoteTreasury !== undefined || remoteResIds !== undefined) {
          updateAndSave((prev) => ({
            ...prev,
            ...(remoteXp !== undefined ? { clanXp: remoteXp } : {}),
            ...(remoteTreasury !== undefined ? { clanTreasury: remoteTreasury } : {}),
            ...(remoteResIds !== undefined
              ? { clanUpgrades: Object.fromEntries(remoteResIds.map((id) => [id, true])) }
              : {}),
          }));
        }
        setClanInvites([]);
        if (hasPendingSync()) void flushPendingSync({ keepalive: false });
        void fetchClans().then((list) => list && setLiveClans(list));
        void syncClanRoster(nextClan.tag);
      }
    } else {
      playSfx('cancel');
      notify(cur.lang === 'en' ? 'Invitation declined.' : 'Приглашение отклонено.');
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
    playSfx('nav');
    setChatChannel('clan');
    setChatOpen(true);
    updateAndSave((s) => ({ ...s, unreadClanChat: false }));
  };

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
    liveAllTimeTop,
    liveAllTimeTopMeta,
    liveCopyTraders,
    liveClans,
    liveClanRoster,
    clanCapacityInfo,
    clanWeeklyContracts,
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
    friends,
    incomingFriendRequests,
    outgoingFriendRequests,
    friendsLoading,
    refreshFriends,
    handleSendFriendRequest,
    handleRespondFriendRequest,
    handleRemoveFriend,
    handleInspectPlayer,
    handleOpenDmWithPeer,
    handleActionOpenProfile,
    handleActionOpenDm,
    handleOpenDmPeerProfile,
    handleSendDm,
    handleSendChat,
    handleJoinSyndicate,
    handleLeaveSyndicate,
    handleDisbandClan,
    handleContributeClan,
    handleClaimClanContract,
    handleBuyClanUpgrade,
    handleResetClanResearch,
    handleCreateCustomSyndicate,
    handleUpdateClanMotto,
    handleUpdateClanAnnouncement,
    handleSendGlobalClanRecruitment,
    handleJoinClanTagFromChat,
    handleKickClanMember,
    handleSetClanMemberRole,
    handleTransferClanLeader,
    handleUpdateClanRoleNames,
    handleInviteToClan,
    handleRespondClanInvite,
    handleOpenClanChat,
    hydrateAfterAuth,
    resetSessionState,
    authenticateTelegramNow,
  };
}
