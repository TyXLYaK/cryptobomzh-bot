import type {
  ClanRoleId,
  ClanRoleLabels,
  ClanWeeklyContractsProgress,
} from '../../types/game';
import type { AdminGrantPayload, AdminPlayerRow } from '../../core/admin';
import type { AdminTrafficSourcesResponse } from '../../core/attribution';
import type {
  AdminSupportResponse,
  SupportCategory,
  SupportSubmitResult,
  SupportTicketRow,
  SupportTicketStatus,
} from '../../core/support';
import {
  apiFetch,
  request,
  sessionState,
  type LeaderboardScope,
  type LeaderboardSnapshot,
  type LeaderRow,
} from './transport';

/** Топ игроков сезона или за всё время с сервера (со списком, общим числом игроков и позицией игрока). */
export async function fetchLeaderboardSnapshot(
  season: number,
  limit = 200,
  scope: LeaderboardScope = 'season'
): Promise<LeaderboardSnapshot | null> {
  const res = await request(`/leaderboard?season=${season}&limit=${limit}&scope=${scope}`);
  if (!res || !Array.isArray(res.rows)) return null;
  const rows = res.rows as LeaderRow[];
  const totalPlayers = Math.max(rows.length, Number(res.totalPlayers) || rows.length);
  const myRank =
    typeof res.myRank === 'number' && Number.isFinite(res.myRank) && res.myRank > 0
      ? Math.trunc(res.myRank)
      : null;
  const myEntry =
    res.myEntry && typeof res.myEntry === 'object' ? (res.myEntry as LeaderRow) : null;
  return { rows, totalPlayers, myRank, myEntry };
}

/** Топ игроков сезона с сервера. null — если сервер недоступен. */
export async function fetchLeaderboard(
  season: number,
  limit = 200,
  scope: LeaderboardScope = 'season'
): Promise<LeaderRow[] | null> {
  const snap = await fetchLeaderboardSnapshot(season, limit, scope);
  return snap ? snap.rows : null;
}

export interface RemoteInvitee {
  id: string;
  nick: string;
  avatar: string;
  joinedAtMs: number;
  qualified: boolean;
  rewardClaimed: boolean;
  isOnline?: boolean;
  lastSeenAt?: string | null;
  hidden?: boolean;
  day?: number;
  netWorth?: number;
  tradesCount?: number;
}

/** Binds an inviter's referral code on the backend when online. */
export async function bindReferralRemote(code: string): Promise<{ ok: boolean; error?: string }> {
  if (!sessionState.token) return { ok: false, error: 'offline' };
  const res = await request('/referral/bind', {
    method: 'POST',
    body: JSON.stringify({ code }),
  });
  if (res?.ok) return { ok: true };
  return { ok: false, error: typeof res?.error === 'string' ? res.error : 'bind_failed' };
}

/** Loads real invited friends from Supabase when authenticated. */
export async function fetchReferralStatus(): Promise<RemoteInvitee[] | null> {
  if (!sessionState.token) return null;
  const res = await request('/referral/status');
  return res && Array.isArray(res.invitees) ? (res.invitees as RemoteInvitee[]) : null;
}


export interface RemoteChatMessage {
  id: string;
  userId?: string;
  sender: string;
  avatar: string;
  role?: string;
  tag?: string;
  text: string;
  createdAt: string;
  isSelf?: boolean;
  isOnline?: boolean;
  messageFrameId?: string;
  nameStyleId?: string;
}

export interface SendChatResponse {
  ok: boolean;
  message?: RemoteChatMessage;
  error?: string;
}

/** Fetches latest real multiplayer chat messages for global or clan channel. */
export async function fetchChatMessages(
  channel: 'global' | 'clan',
  limit = 40
): Promise<RemoteChatMessage[] | null> {
  if (!sessionState.token) return null;
  const res = await request(`/chat?channel=${channel}&limit=${limit}`);
  return res && Array.isArray(res.messages) ? (res.messages as RemoteChatMessage[]) : null;
}

/** Sends a real multiplayer chat message through the authenticated backend. */
export async function sendChatMessage(
  channel: 'global' | 'clan',
  text: string,
  role?: string
): Promise<SendChatResponse> {
  if (!sessionState.token) return { ok: false, error: 'offline' };
  try {
    const res = await apiFetch('/chat', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${sessionState.token}`,
      },
      body: JSON.stringify({ channel, text, ...(role ? { role } : {}) }),
    });
    const data = (await res.json().catch(() => null)) as SendChatResponse | null;
    if (res.ok && data?.ok && data.message) {
      return { ok: true, message: data.message };
    }
    return { ok: false, error: data?.error || 'send_failed' };
  } catch {
    return { ok: false, error: 'network_error' };
  }
}

export interface PublicPlayerMedal {
  id: string;
  season: number;
  rank: number;
  icon: string;
  ruTitle: string;
  enTitle: string;
  points: number;
}

export interface PublicPlayerProfile {
  id: string;
  nick: string;
  avatar: string;
  tag: string;
  syndicateId: string;
  customSyndicate: { tag: string; name: string; icon: string } | null;
  cosmeticId: string;
  nameStyleId?: string;
  isSelf: boolean;
  hidden: boolean;
  isOnline: boolean;
  lastSeenAt: string | null;
  seasonPoints: number;
  seasonNumber: number;
  netWorth: number;
  peakNetWorth: number;
  day: number;
  housingId: string;
  carId: string;
  tradesCount: number;
  futuresOpened: number;
  p2pDealsCount: number;
  achievementsCount: number;
  loginStreak: number;
  dailyTournamentWins: number;
  tournamentWins?: number;
  tournamentPodiums?: number;
  mafiaWins?: number;
  mafiaGames?: number;
  battleshipWins?: number;
  battleshipGames?: number;
  raceWins?: number;
  racePodiums?: number;
  raceGames?: number;
  raceMmr?: number;
  seasonMedals: PublicPlayerMedal[];
  joinedAt: string | null;
  friendStatus?: FriendRelation;
  friendshipId?: string | null;
}

/** Fetches another player's public profile and real-time online status from the server. */
export async function fetchPlayerProfile(playerId: string): Promise<PublicPlayerProfile | null> {
  if (!sessionState.token) return null;
  const numericId = Number(playerId);
  if (!Number.isSafeInteger(numericId) || numericId <= 0) return null;
  const res = await request(`/player?id=${numericId}`);
  return res?.profile ? (res.profile as PublicPlayerProfile) : null;
}

export interface RemoteClan {
  tag: string;
  name: string;
  icon: string;
  motto: string;
  founderUserId: string;
  founderName: string;
  roleLabels?: ClanRoleLabels;
  members: number;
  onlineCount: number;
  teamPnl: number;
  totalPoints: number;
  createdAt: string;
  level?: number;
  clanXp?: number;
  clanTreasury?: number;
  maxMembers?: number;
}

export interface RemoteClanMember {
  id: string;
  nick: string;
  avatar: string;
  nameStyleId?: string;
  roleId?: ClanRoleId;
  roleRu: string;
  roleEn: string;
  contrib: number;
  dailyPnl: number;
  isPlayer: boolean;
  isOnline: boolean;
  isFounder: boolean;
  hidden?: boolean;
  joinedAt?: string;
}

export interface ClanRosterDetails {
  members: RemoteClanMember[];
  clanMotto?: string;
  clanIcon?: string;
  founderUserId?: string;
  founderName?: string;
  roleLabels?: ClanRoleLabels;
  myRole?: ClanRoleId;
  myTag?: string;
  isMember?: boolean;
  clanLevel?: number;
  clanXp?: number;
  clanTreasury?: number;
  maxMembers?: number;
  deputyCount?: number;
  officerCount?: number;
  deputyLimit?: number;
  officerLimit?: number;
  weeklyContracts?: ClanWeeklyContractsProgress;
}

export interface ClanInviteRow {
  id: string;
  clanTag: string;
  clanName: string;
  clanIcon: string;
  clanMotto: string;
  members: number;
  inviterId: string;
  inviterNick: string;
  createdAt: string;
}

export async function fetchClans(): Promise<RemoteClan[] | null> {
  if (!sessionState.token) return null;
  const res = await request('/clans');
  return res && Array.isArray(res.clans) ? (res.clans as RemoteClan[]) : null;
}

export async function fetchClanRosterDetails(tag: string): Promise<ClanRosterDetails | null> {
  if (!sessionState.token) return null;
  const cleanTag = tag.trim().toUpperCase().slice(0, 4);
  if (!cleanTag) return null;
  const res = await request(`/clan-roster?tag=${encodeURIComponent(cleanTag)}`);
  if (!res || !Array.isArray(res.members)) return null;
  return {
    members: res.members as RemoteClanMember[],
    clanMotto: typeof res.clanMotto === 'string' ? res.clanMotto : undefined,
    clanIcon: typeof res.clanIcon === 'string' ? res.clanIcon : undefined,
    founderUserId: typeof res.founderUserId === 'string' ? res.founderUserId : undefined,
    founderName: typeof res.founderName === 'string' ? res.founderName : undefined,
    roleLabels:
      res.roleLabels && typeof res.roleLabels === 'object' ? (res.roleLabels as ClanRoleLabels) : undefined,
    myRole: typeof res.myRole === 'string' ? (res.myRole as ClanRoleId) : undefined,
    myTag: typeof res.myTag === 'string' ? res.myTag : undefined,
    isMember: typeof res.isMember === 'boolean' ? res.isMember : undefined,
    clanLevel: typeof res.clanLevel === 'number' ? res.clanLevel : undefined,
    clanXp: typeof res.clanXp === 'number' ? res.clanXp : undefined,
    clanTreasury: typeof res.clanTreasury === 'number' ? res.clanTreasury : undefined,
    maxMembers: typeof res.maxMembers === 'number' ? res.maxMembers : undefined,
    deputyCount: typeof res.deputyCount === 'number' ? res.deputyCount : undefined,
    officerCount: typeof res.officerCount === 'number' ? res.officerCount : undefined,
    deputyLimit: typeof res.deputyLimit === 'number' ? res.deputyLimit : undefined,
    officerLimit: typeof res.officerLimit === 'number' ? res.officerLimit : undefined,
    weeklyContracts:
      res.weeklyContracts && typeof res.weeklyContracts === 'object'
        ? (res.weeklyContracts as ClanWeeklyContractsProgress)
        : undefined,
  };
}

export async function fetchClanRoster(tag: string): Promise<RemoteClanMember[] | null> {
  const details = await fetchClanRosterDetails(tag);
  return details ? details.members : null;
}

export async function createClanRemote(payload: {
  tag: string;
  name: string;
  icon: string;
  motto?: string;
}): Promise<{ ok: boolean; clan?: RemoteClan; error?: string }> {
  if (!sessionState.token) return { ok: false, error: 'offline' };
  try {
    const res = await apiFetch('/clans/create', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${sessionState.token}`,
      },
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => null)) as { ok?: boolean; clan?: RemoteClan; error?: string } | null;
    if (res.ok && data?.ok && data.clan) {
      return { ok: true, clan: data.clan };
    }
    return { ok: false, error: data?.error || 'create_failed' };
  } catch {
    return { ok: false, error: 'network_error' };
  }
}

export async function joinClanRemote(tag: string): Promise<{ ok: boolean; clan?: RemoteClan; error?: string }> {
  if (!sessionState.token) return { ok: false, error: 'offline' };
  try {
    const res = await apiFetch('/clans/join', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${sessionState.token}`,
      },
      body: JSON.stringify({ tag }),
    });
    const data = (await res.json().catch(() => null)) as { ok?: boolean; clan?: RemoteClan; error?: string } | null;
    if (res.ok && data?.ok && data.clan) {
      return { ok: true, clan: data.clan };
    }
    return { ok: false, error: data?.error || 'join_failed' };
  } catch {
    return { ok: false, error: 'network_error' };
  }
}

export async function leaveClanRemote(): Promise<{
  ok: boolean;
  disbanded?: boolean;
  newLeaderId?: string;
  newLeaderName?: string;
  error?: string;
}> {
  return postClanAction('/clans/leave', {});
}

export async function disbandClanRemote(confirmTag: string): Promise<{
  ok: boolean;
  disbandedTag?: string;
  adminRevision?: number;
  saveSeq?: number;
  error?: string;
}> {
  return postClanAction('/clans/disband', { confirmTag });
}

export async function contributeClanRemote(amountUsd: number): Promise<{
  ok: boolean;
  amountUsd?: number;
  gainedXp?: number;
  gainedSeasonPts?: number;
  clanXp?: number;
  clanTreasury?: number;
  balance?: number;
  clanContribTotal?: number;
  seasonBonusPoints?: number;
  stress?: number;
  adminRevision?: number;
  saveSeq?: number;
  error?: string;
}> {
  return postClanAction('/clans/contribute', { amountUsd });
}

export async function researchClanRemote(
  payload: { action: 'buy'; upgradeId: string } | { action: 'reset' }
): Promise<{
  ok: boolean;
  clanXp?: number;
  clanTreasury?: number;
  research?: string[];
  roleLabels?: ClanRoleLabels;
  refund?: number;
  error?: string;
}> {
  return postClanAction('/clans/research', payload);
}

export async function claimClanContractRemote(contractId: string): Promise<{
  ok: boolean;
  contractId?: string;
  clanXp?: number;
  clanTreasury?: number;
  clanXpGain?: number;
  clanTreasuryGain?: number;
  gainedEnergy?: number;
  gainedStress?: number;
  gainedSeasonPts?: number;
  boostVault?: Record<string, unknown>;
  focus?: number;
  stress?: number;
  seasonBonusPoints?: number;
  weeklyContracts?: ClanWeeklyContractsProgress;
  adminRevision?: number;
  saveSeq?: number;
  error?: string;
}> {
  return postClanAction('/clans/contracts/claim', { contractId });
}

async function postClanAction<T extends { ok?: boolean; error?: string }>(
  path: string,
  payload: Record<string, unknown>
): Promise<T & { ok: boolean; error?: string }> {
  if (!sessionState.token) return { ok: false, error: 'offline' } as T & { ok: boolean; error?: string };
  try {
    const res = await apiFetch(path, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${sessionState.token}`,
      },
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => null)) as T | null;
    if (res.ok && data?.ok) {
      return { ...data, ok: true };
    }
    return { ...(data || ({} as T)), ok: false, error: data?.error || 'request_failed' };
  } catch {
    return { ok: false, error: 'network_error' } as T & { ok: boolean; error?: string };
  }
}

export async function updateClanRemote(payload: {
  motto?: string;
  icon?: string;
  announcement?: string;
}): Promise<{ ok: boolean; motto?: string; icon?: string; roleLabels?: ClanRoleLabels; error?: string }> {
  return postClanAction('/clans/update', payload);
}

export async function kickClanMemberRemote(targetUserId: string): Promise<{ ok: boolean; error?: string }> {
  return postClanAction('/clans/kick', { targetUserId: Number(targetUserId) });
}

export async function setClanMemberRoleRemote(
  targetUserId: string,
  role: ClanRoleId
): Promise<{ ok: boolean; role?: ClanRoleId; error?: string }> {
  return postClanAction('/clans/role', { targetUserId: Number(targetUserId), role });
}

export async function updateClanRoleNamesRemote(
  roleLabels: ClanRoleLabels
): Promise<{ ok: boolean; roleLabels?: ClanRoleLabels; error?: string }> {
  return postClanAction('/clans/role-names', { roleLabels });
}

export async function inviteToClanRemote(
  targetUserId: string
): Promise<{ ok: boolean; error?: string }> {
  return postClanAction('/clans/invite', { targetUserId: Number(targetUserId) });
}

export async function fetchClanInvites(): Promise<ClanInviteRow[] | null> {
  if (!sessionState.token) return null;
  const res = await request('/clans/invites');
  return res && Array.isArray(res.invites) ? (res.invites as ClanInviteRow[]) : null;
}

export async function respondClanInviteRemote(
  inviteId: string,
  accept: boolean
): Promise<{ ok: boolean; clan?: RemoteClan; error?: string }> {
  return postClanAction('/clans/invite/respond', { inviteId: Number(inviteId), accept });
}

export async function transferClanLeaderRemote(
  targetUserId: string
): Promise<{ ok: boolean; newLeaderId?: string; newLeaderName?: string; error?: string }> {
  return postClanAction('/clans/transfer-leader', { targetUserId: Number(targetUserId) });
}

export interface DmPeer {
  id: string;
  nick: string;
  avatar: string;
  tag?: string;
  isOnline?: boolean;
}

export interface DmThread {
  peerId: string;
  nick: string;
  avatar: string;
  tag: string;
  isOnline: boolean;
  lastText: string;
  lastAt: string;
  lastFromSelf: boolean;
  unreadCount: number;
}

export interface RemoteDirectMessage {
  id: string;
  senderId: string;
  recipientId: string;
  text: string;
  createdAt: string;
  readAt: string | null;
  isSelf: boolean;
  messageFrameId?: string;
  nameStyleId?: string;
}

export interface DmThreadsResponse {
  threads: DmThread[];
  totalUnread: number;
}

export interface DmConversationResponse {
  peer: DmPeer;
  messages: RemoteDirectMessage[];
}

export interface SendDmResponse {
  ok: boolean;
  message?: RemoteDirectMessage;
  error?: string;
}

/** Fetches the player's DM inbox threads and total unread count. */
export async function fetchDmThreads(): Promise<DmThreadsResponse | null> {
  if (!sessionState.token) return null;
  const res = await request('/dm/threads');
  if (!res || !Array.isArray(res.threads)) return null;
  return {
    threads: res.threads as DmThread[],
    totalUnread: typeof res.totalUnread === 'number' ? res.totalUnread : 0,
  };
}

/** Fetches 1-to-1 DM history with a peer and marks incoming messages as read. */
export async function fetchDmMessages(
  peerId: string,
  limit = 60
): Promise<DmConversationResponse | null> {
  if (!sessionState.token) return null;
  const numericId = Number(peerId);
  if (!Number.isSafeInteger(numericId) || numericId <= 0) return null;
  const res = await request(`/dm?peerId=${numericId}&limit=${limit}`);
  if (!res || !Array.isArray(res.messages) || !res.peer) return null;
  return {
    peer: res.peer as DmPeer,
    messages: res.messages as RemoteDirectMessage[],
  };
}

/** Sends a 1-to-1 direct message to another player. */
export async function sendDirectMessage(
  peerId: string,
  text: string
): Promise<SendDmResponse> {
  if (!sessionState.token) return { ok: false, error: 'offline' };
  const numericId = Number(peerId);
  if (!Number.isSafeInteger(numericId) || numericId <= 0) {
    return { ok: false, error: 'invalid_peer_id' };
  }
  try {
    const res = await apiFetch('/dm', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${sessionState.token}`,
      },
      body: JSON.stringify({ peerId: numericId, text }),
    });
    const data = (await res.json().catch(() => null)) as SendDmResponse | null;
    if (res.ok && data?.ok && data.message) {
      return { ok: true, message: data.message };
    }
    return { ok: false, error: data?.error || 'send_failed' };
  } catch {
    return { ok: false, error: 'network_error' };
  }
}

export async function fetchAdminPlayers(query = ''): Promise<AdminPlayerRow[] | null> {
  if (!sessionState.token || !sessionState.authIsAdmin) return null;
  const q = query.trim();
  const path = q ? `/admin/players?q=${encodeURIComponent(q)}` : '/admin/players';
  const res = await request(path);
  return res && Array.isArray(res.players) ? (res.players as AdminPlayerRow[]) : null;
}

export async function grantAdminRewards(payload: AdminGrantPayload): Promise<{
  ok: boolean;
  targetUserId?: number;
  starsBalance?: number;
  state?: Record<string, unknown>;
  error?: string;
}> {
  if (!sessionState.token || !sessionState.authIsAdmin) return { ok: false, error: 'forbidden' };
  try {
    const res = await apiFetch('/admin/grant', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${sessionState.token}`,
      },
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      targetUserId?: number;
      starsBalance?: number;
      state?: Record<string, unknown>;
      error?: string;
    } | null;
    if (res.ok && data?.ok) {
      return {
        ok: true,
        targetUserId: data.targetUserId,
        starsBalance: typeof data.starsBalance === 'number' ? data.starsBalance : undefined,
        state: data.state,
      };
    }
    return { ok: false, error: data?.error || 'grant_failed' };
  } catch {
    return { ok: false, error: 'network_error' };
  }
}

export interface AdminTransferAccountSide {
  exists: boolean;
  region: 'eu' | 'ru';
  userId: number | null;
  provider: 'web' | 'telegram' | null;
  email: string | null;
  emails?: string[];
  telegramId?: number | null;
  linkedProviders?: Array<'telegram' | 'google' | 'email'>;
  displayName: string;
  hasSave: boolean;
  day: number;
  netWorth: number;
  starsBalance: number;
  isBanned: boolean;
  migratedFromRegion: string | null;
  exportedToRegion: string | null;
  canImport: boolean;
  canExport: boolean;
  reachable?: boolean;
}

export interface AdminTransferStatusResult {
  ok: boolean;
  currentRegion?: 'eu' | 'ru';
  peerRegion?: 'eu' | 'ru';
  peerConfigured?: boolean;
  peerError?: string | null;
  local?: AdminTransferAccountSide;
  peer?: AdminTransferAccountSide | null;
  accountsMatch?: boolean;
  matchedBy?: 'telegram' | 'google' | 'email' | null;
  canExecuteImport?: boolean;
  error?: string;
}

export async function fetchAdminTransferStatus(
  target: number | string
): Promise<AdminTransferStatusResult> {
  if (!sessionState.token || !sessionState.authIsAdmin) return { ok: false, error: 'forbidden' };
  const payload =
    typeof target === 'number'
      ? { targetUserId: target }
      : /^\d+$/.test(target.trim())
        ? { targetUserId: Number(target.trim()) }
        : { email: target.trim() };
  try {
    const res = await apiFetch('/admin/transfer/status', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${sessionState.token}`,
      },
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => null)) as AdminTransferStatusResult | null;
    if (res.ok && data?.ok) return data;
    return { ok: false, error: data?.error || `http_${res.status}` };
  } catch {
    return { ok: false, error: 'network_error' };
  }
}

export async function executeAdminTransfer(
  targetUserId: number,
  sourceRegion: 'eu' | 'ru'
): Promise<{
  ok: boolean;
  targetUserId?: number;
  migratedFromRegion?: 'eu' | 'ru';
  targetRegion?: 'eu' | 'ru';
  starsTransferred?: number;
  starsBalance?: number;
  day?: number;
  netWorth?: number;
  save?: { state: Record<string, unknown>; coins: unknown[]; updated_at: string };
  error?: string;
}> {
  if (!sessionState.token || !sessionState.authIsAdmin) return { ok: false, error: 'forbidden' };
  try {
    const res = await apiFetch('/admin/transfer/execute', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${sessionState.token}`,
      },
      body: JSON.stringify({ targetUserId, sourceRegion }),
    });
    const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (res.ok && data?.ok) {
      return {
        ok: true,
        targetUserId: Number(data.targetUserId) || targetUserId,
        migratedFromRegion: data.migratedFromRegion === 'ru' ? 'ru' : 'eu',
        targetRegion: data.targetRegion === 'ru' ? 'ru' : 'eu',
        starsTransferred: Number(data.starsTransferred) || 0,
        starsBalance: Number(data.starsBalance) || 0,
        day: Number(data.day) || 1,
        netWorth: Number(data.netWorth) || 0,
        save: data.save as { state: Record<string, unknown>; coins: unknown[]; updated_at: string } | undefined,
      };
    }
    return {
      ok: false,
      error: typeof data?.error === 'string' ? data.error : `http_${res.status}`,
    };
  } catch {
    return { ok: false, error: 'network_error' };
  }
}

export async function resetAdminTransferFlags(
  targetUserId: number
): Promise<{ ok: boolean; error?: string }> {
  if (!sessionState.token || !sessionState.authIsAdmin) return { ok: false, error: 'forbidden' };
  try {
    const res = await apiFetch('/admin/transfer/reset-flags', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${sessionState.token}`,
      },
      body: JSON.stringify({ targetUserId }),
    });
    const data = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
    if (res.ok && data?.ok) return { ok: true };
    return { ok: false, error: data?.error || `http_${res.status}` };
  } catch {
    return { ok: false, error: 'network_error' };
  }
}

export async function reconcileLeaderboardAdmin(): Promise<{
  ok: boolean;
  updatedCount?: number;
  seasonNumber?: number;
  error?: string;
}> {
  if (!sessionState.token || !sessionState.authIsAdmin) return { ok: false, error: 'forbidden' };
  try {
    const res = await apiFetch('/admin/reconcile-leaderboard', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${sessionState.token}`,
      },
      body: JSON.stringify({}),
    });
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      updatedCount?: number;
      seasonNumber?: number;
      error?: string;
    } | null;
    if (res.ok && data?.ok) {
      return { ok: true, updatedCount: data.updatedCount ?? 0, seasonNumber: data.seasonNumber };
    }
    return { ok: false, error: data?.error || 'reconcile_failed' };
  } catch {
    return { ok: false, error: 'network_error' };
  }
}

export async function runAdminRetentionPushes(): Promise<{
  ok: boolean;
  streakSent?: number;
  energySent?: number;
  seasonSent?: number;
  totalSent?: number;
  error?: string;
}> {
  if (!sessionState.token || !sessionState.authIsAdmin) return { ok: false, error: 'forbidden' };
  try {
    const res = await apiFetch('/admin/run-retention-pushes', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${sessionState.token}`,
      },
      body: JSON.stringify({}),
    });
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      streakSent?: number;
      energySent?: number;
      seasonSent?: number;
      totalSent?: number;
      error?: string;
    } | null;
    if (res.ok && data?.ok) {
      return {
        ok: true,
        streakSent: data.streakSent ?? 0,
        energySent: data.energySent ?? 0,
        seasonSent: data.seasonSent ?? 0,
        totalSent: data.totalSent ?? 0,
      };
    }
    return { ok: false, error: data?.error || 'retention_push_failed' };
  } catch {
    return { ok: false, error: 'network_error' };
  }
}

export async function runAdminFcmTest(delaySec = 0): Promise<{
  ok: boolean;
  queued?: boolean;
  delaySec?: number;
  fcmConfigured?: boolean;
  projectId?: string | null;
  oauthOk?: boolean;
  deviceTokenCount?: number;
  sent?: boolean;
  httpStatus?: number | null;
  error?: string | null;
}> {
  if (!sessionState.token || !sessionState.authIsAdmin) return { ok: false, error: 'forbidden' };
  try {
    const res = await apiFetch('/admin/fcm-test', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${sessionState.token}`,
      },
      body: JSON.stringify({ delaySec }),
    });
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      queued?: boolean;
      delaySec?: number;
      fcmConfigured?: boolean;
      projectId?: string | null;
      oauthOk?: boolean;
      deviceTokenCount?: number;
      sent?: boolean;
      httpStatus?: number | null;
      error?: string | null;
    } | null;
    if (res.ok && data?.ok) {
      return {
        ok: true,
        queued: Boolean(data.queued),
        delaySec: Number(data.delaySec || 0),
        fcmConfigured: Boolean(data.fcmConfigured),
        projectId: data.projectId ?? null,
        oauthOk: Boolean(data.oauthOk),
        deviceTokenCount: Number(data.deviceTokenCount || 0),
        sent: Boolean(data.sent),
        httpStatus: data.httpStatus ?? null,
        error: data.error ?? null,
      };
    }
    return { ok: false, error: data?.error || `http_${res.status}` };
  } catch {
    return { ok: false, error: 'network_error' };
  }
}



export async function fetchMySupportTickets(): Promise<{
  tickets: SupportTicketRow[];
  cooldownSecLeft: number;
} | null> {
  if (!sessionState.token) return null;
  const res = await request('/support/my');
  if (!res || !res.ok || !Array.isArray(res.tickets)) return null;
  return {
    tickets: res.tickets as SupportTicketRow[],
    cooldownSecLeft: Math.max(0, Math.floor(Number(res.cooldownSecLeft) || 0)),
  };
}

export async function submitSupportTicket(payload: {
  category: SupportCategory;
  message: string;
  day: number;
  balance: number;
  netWorth: number;
}): Promise<SupportSubmitResult> {
  if (!sessionState.token) return { ok: false, error: 'offline' };
  try {
    const res = await apiFetch('/support/submit', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${sessionState.token}`,
      },
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => null)) as SupportSubmitResult | null;
    if (res.ok && data?.ok) return data;
    return {
      ok: false,
      error: data?.error || 'submit_failed',
      retryAfterSec: typeof data?.retryAfterSec === 'number' ? data.retryAfterSec : undefined,
    };
  } catch {
    return { ok: false, error: 'network_error' };
  }
}

export async function fetchAdminSupportTickets(
  category: SupportCategory | 'all' = 'all',
  status: SupportTicketStatus | 'all' = 'all'
): Promise<AdminSupportResponse | null> {
  if (!sessionState.token || !sessionState.authIsAdmin) return null;
  const qs = new URLSearchParams({ category, status }).toString();
  const res = await request(`/admin/support?${qs}`);
  if (!res || !res.ok || !Array.isArray(res.tickets)) return null;
  return res as AdminSupportResponse;
}

export async function updateAdminSupportTicket(payload: {
  ticketId: number;
  status: SupportTicketStatus;
  adminNote: string;
  notifyPlayer?: boolean;
}): Promise<{ ok: boolean; ticket?: SupportTicketRow; error?: string }> {
  if (!sessionState.token || !sessionState.authIsAdmin) return { ok: false, error: 'forbidden' };
  try {
    const res = await apiFetch('/admin/support/update', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${sessionState.token}`,
      },
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      ticket?: SupportTicketRow;
      error?: string;
    } | null;
    if (res.ok && data?.ok && data.ticket) {
      return { ok: true, ticket: data.ticket };
    }
    return { ok: false, error: data?.error || 'update_failed' };
  } catch {
    return { ok: false, error: 'network_error' };
  }
}

export async function fetchAdminTrafficSources(): Promise<AdminTrafficSourcesResponse | null> {
  if (!sessionState.token || !sessionState.authIsAdmin) return null;
  const res = await request('/admin/sources');
  if (!res || !res.ok || !Array.isArray(res.sources)) return null;
  return res as AdminTrafficSourcesResponse;
}


export interface NotificationPrefsPayload {
  trading: boolean;
  social: boolean;
  retention: boolean;
}

export async function updateTgNotificationsRemote(
  enabled: boolean,
  prefs?: NotificationPrefsPayload
): Promise<boolean> {
  if (!sessionState.token) return false;
  const res = await request('/settings/notifications', {
    method: 'POST',
    body: JSON.stringify({
      enabled: Boolean(enabled),
      ...(prefs ? { prefs } : {}),
    }),
  });
  return Boolean(res?.ok);
}

export interface RemotePriceAlert {
  id: string;
  coinId: string;
  direction: 'above' | 'below';
  targetPrice: number;
  createdAtMs: number;
}

export async function fetchPriceAlertsRemote(): Promise<RemotePriceAlert[] | null> {
  if (!sessionState.token) return null;
  const res = await request('/alerts', { method: 'GET' });
  if (!res?.ok || !Array.isArray(res.items)) return null;
  return res.items as RemotePriceAlert[];
}

export async function createPriceAlertRemote(alert: {
  id: string;
  coinId: string;
  direction: 'above' | 'below';
  targetPrice: number;
}): Promise<boolean> {
  if (!sessionState.token) return false;
  const res = await request('/alerts', {
    method: 'POST',
    body: JSON.stringify(alert),
  });
  return Boolean(res?.ok);
}

export async function deletePriceAlertRemote(id: string): Promise<boolean> {
  if (!sessionState.token) return false;
  const res = await request(`/alerts/${encodeURIComponent(id)}`, { method: 'DELETE' });
  return Boolean(res?.ok);
}

export interface ServerNotificationItem {
  id: number;
  category: string;
  title: string;
  body: string;
  createdAt: string;
}

export async function fetchPendingNotifications(): Promise<ServerNotificationItem[]> {
  if (!sessionState.token) return [];
  const res = await request('/notifications/inbox', { method: 'GET' });
  if (!res?.ok || !Array.isArray(res.items)) return [];
  return (res.items as Array<Record<string, unknown>>)
    .map((r) => ({
      id: Math.trunc(Number(r.id) || 0),
      category: typeof r.category === 'string' ? r.category : 'general',
      title: typeof r.title === 'string' ? r.title : 'CryptoHobo',
      body: typeof r.body === 'string' ? r.body : '',
      createdAt: typeof r.createdAt === 'string' ? r.createdAt : '',
    }))
    .filter((item) => item.id > 0 && item.body.length > 0);
}

export async function ackPendingNotifications(ids: number[]): Promise<boolean> {
  if (!sessionState.token || ids.length === 0) return false;
  const res = await request('/notifications/ack', {
    method: 'POST',
    body: JSON.stringify({ ids }),
  });
  return Boolean(res?.ok);
}

export async function registerPushDeviceToken(
  deviceToken: string,
  platform: 'android' | 'ios' | 'web' = 'android'
): Promise<boolean> {
  if (!sessionState.token || !deviceToken) return false;
  const res = await request('/notifications/device-token', {
    method: 'POST',
    body: JSON.stringify({ token: deviceToken, platform }),
  });
  return Boolean(res?.ok);
}

export async function unregisterPushDeviceToken(deviceToken?: string): Promise<boolean> {
  if (!sessionState.token) return false;
  const res = await request('/notifications/device-token', {
    method: 'DELETE',
    body: JSON.stringify(deviceToken ? { token: deviceToken } : {}),
  });
  return Boolean(res?.ok);
}

export interface GameNotifyEventPayload {
  eventType: 'limit_filled' | 'futures_closed' | 'side_job_done' | 'weekend_sprint';
  coinId?: string;
  side?: string;
  pnlUsd?: number;
  reason?: 'tp' | 'sl' | 'liq';
  qty?: number;
  targetPrice?: number;
  fillPrice?: number;
  effectivePrice?: number;
  feePct?: number;
  feeUsd?: number;
  isMarketable?: boolean;
  closePrice?: number;
  leverage?: number;
}

export async function notifyGameEvent(payload: GameNotifyEventPayload): Promise<void> {
  if (!sessionState.token) return;
  try {
    await request('/notify/event', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  } catch {
    // Non-critical background notification
  }
}

export async function prepareTelegramShareCard(payload: {
  imageBase64: string;
  caption: string;
  buttonText: string;
  startParam?: string;
}): Promise<{ ok: boolean; preparedMessageId?: string; url?: string; error?: string } | null> {
  if (!sessionState.token) return null;
  try {
    const res = await request('/share/prepare', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return res as { ok: boolean; preparedMessageId?: string; url?: string; error?: string } | null;
  } catch {
    return null;
  }
}


export type FriendRelation = 'none' | 'friend' | 'incoming' | 'outgoing';

export interface FriendEntry {
  friendshipId: string;
  id: string;
  nick: string;
  avatar: string;
  tag: string;
  netWorth: number;
  seasonPoints: number;
  isOnline: boolean;
  sinceAt: string;
}

export interface FriendRequestEntry {
  friendshipId: string;
  id: string;
  nick: string;
  avatar: string;
  tag: string;
  seasonPoints: number;
  isOnline: boolean;
  createdAt: string;
}

export interface FriendSearchPlayer {
  id: string;
  nick: string;
  avatar: string;
  tag: string;
  seasonPoints: number;
  isOnline: boolean;
  relation: FriendRelation;
  friendshipId: string | null;
}

export interface FriendsSnapshot {
  friends: FriendEntry[];
  incoming: FriendRequestEntry[];
  outgoing: FriendRequestEntry[];
}

export async function fetchFriends(): Promise<FriendsSnapshot | null> {
  if (!sessionState.token) return null;
  const res = await request('/friends', { method: 'GET' });
  if (!res || !Array.isArray(res.friends)) return null;
  return {
    friends: res.friends as FriendEntry[],
    incoming: Array.isArray(res.incoming) ? (res.incoming as FriendRequestEntry[]) : [],
    outgoing: Array.isArray(res.outgoing) ? (res.outgoing as FriendRequestEntry[]) : [],
  };
}

export async function searchFriends(query: string): Promise<FriendSearchPlayer[]> {
  if (!sessionState.token) return [];
  const q = query.trim().slice(0, 32);
  if (!q) return [];
  const res = await request(`/friends/search?q=${encodeURIComponent(q)}`, { method: 'GET' });
  return Array.isArray(res?.players) ? (res.players as FriendSearchPlayer[]) : [];
}

export async function sendFriendRequestRemote(targetUserId: string): Promise<{
  ok: boolean;
  status?: 'pending' | 'accepted';
  autoAccepted?: boolean;
  friendshipId?: string;
  error?: string;
}> {
  if (!sessionState.token) return { ok: false, error: 'unauthorized' };
  const res = await request('/friends/request', {
    method: 'POST',
    body: JSON.stringify({ targetUserId }),
  });
  if (res?.ok) {
    return {
      ok: true,
      status: res.status === 'accepted' ? 'accepted' : 'pending',
      autoAccepted: Boolean(res.autoAccepted),
      friendshipId: typeof res.friendshipId === 'string' ? res.friendshipId : undefined,
    };
  }
  return { ok: false, error: typeof res?.error === 'string' ? res.error : 'request_failed' };
}

export async function respondFriendRequestRemote(
  friendshipId: string,
  accept: boolean
): Promise<{ ok: boolean; status?: 'accepted' | 'declined'; error?: string }> {
  if (!sessionState.token) return { ok: false, error: 'unauthorized' };
  const res = await request('/friends/respond', {
    method: 'POST',
    body: JSON.stringify({ friendshipId, accept }),
  });
  if (res?.ok) {
    return { ok: true, status: res.status === 'accepted' ? 'accepted' : 'declined' };
  }
  return { ok: false, error: typeof res?.error === 'string' ? res.error : 'respond_failed' };
}

export async function removeFriendRemote(friendUserId: string): Promise<boolean> {
  if (!sessionState.token) return false;
  const res = await request('/friends/remove', {
    method: 'POST',
    body: JSON.stringify({ friendUserId }),
  });
  return Boolean(res?.ok);
}

export async function inviteFriendsToRoomRemote(params: {
  recipientIds: string[];
  game: 'mafia' | 'battleship' | 'race';
  code: string;
  roomTitle?: string;
}): Promise<{ ok: boolean; sentCount?: number; error?: string }> {
  if (!sessionState.token) return { ok: false, error: 'unauthorized' };
  const res = await request('/friends/invite-room', {
    method: 'POST',
    body: JSON.stringify(params),
  });
  if (res?.ok) {
    return { ok: true, sentCount: Math.max(0, Number(res.sentCount) || 0) };
  }
  return { ok: false, error: typeof res?.error === 'string' ? res.error : 'invite_failed' };
}


