import type { MafiaChatChannel, MafiaRoomSummary, MafiaRoomView } from '../../core/mafia';
import type {
  BattleshipRoomSummary,
  BattleshipRoomView,
  BattleshipShip,
  BattleshipSkillId,
} from '../../core/battleship';
import type {
  RaceCarClassFilter,
  RaceLapRecordEntry,
  RaceLeaderboardEntry,
  RaceMode,
  RacePaceMode,
  RacePerkId,
  RaceRoomSummary,
  RaceRoomView,
  RaceTireCompound,
  RaceTrackId,
  RaceUpgradeId,
  RaceUpgradesMap,
  RaceWeatherPreset,
} from '../../core/race';
import { apiFetch, request, sessionState } from './transport';

export interface MafiaRoomsListResponse {
  ok: boolean;
  rooms: MafiaRoomSummary[];
  myRoomCode: string | null;
}

export interface MinigameCashSync {
  balance: number;
  adminRevision: number;
}

export interface MafiaMutationResponse {
  ok: boolean;
  room?: MafiaRoomView;
  myEconomy?: MinigameCashSync;
  error?: string;
}

async function mafiaPost(
  path: string,
  body: Record<string, unknown> = {}
): Promise<MafiaMutationResponse> {
  if (!sessionState.token) return { ok: false, error: 'offline' };
  try {
    const res = await apiFetch(path, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${sessionState.token}`,
      },
      body: JSON.stringify(body),
    });
    const data = (await res.json().catch(() => null)) as MafiaMutationResponse | null;
    if (res.ok && data?.ok) return data;
    return { ok: false, error: data?.error || 'request_failed' };
  } catch {
    return { ok: false, error: 'network_error' };
  }
}

export async function fetchMafiaRooms(): Promise<MafiaRoomsListResponse | null> {
  if (!sessionState.token) return null;
  const res = await request('/mafia/rooms');
  if (!res || !res.ok || !Array.isArray(res.rooms)) return null;
  return {
    ok: true,
    rooms: res.rooms as MafiaRoomSummary[],
    myRoomCode: typeof res.myRoomCode === 'string' && res.myRoomCode ? res.myRoomCode : null,
  };
}

export async function fetchMafiaRoom(code?: string): Promise<MafiaMutationResponse> {
  if (!sessionState.token) return { ok: false, error: 'offline' };
  const qs = code ? `?code=${encodeURIComponent(code.trim().toUpperCase())}` : '';
  try {
    const res = await apiFetch(`/mafia/room${qs}`, {
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${sessionState.token}`,
      },
    });
    const data = (await res.json().catch(() => null)) as MafiaMutationResponse | null;
    if (res.ok && data?.ok && data.room) return { ok: true, room: data.room, myEconomy: data.myEconomy };
    return { ok: false, error: data?.error || 'not_found' };
  } catch {
    return { ok: false, error: 'network_error' };
  }
}

export async function createMafiaRoomRemote(params: {
  title: string;
  isPublic: boolean;
  password?: string;
  maxPlayers: number;
  discussSec: number;
  nightSec: number;
  revealRoleOnDeath: boolean;
  entryFeeUsd?: number;
}): Promise<MafiaMutationResponse> {
  return mafiaPost('/mafia/rooms/create', params);
}

export async function joinMafiaRoomRemote(
  code: string,
  password?: string
): Promise<MafiaMutationResponse> {
  return mafiaPost('/mafia/rooms/join', { code, password: password || '' });
}

export async function leaveMafiaRoomRemote(code: string): Promise<{ ok: boolean; error?: string }> {
  return mafiaPost('/mafia/rooms/leave', { code });
}

export async function toggleMafiaReadyRemote(code: string): Promise<MafiaMutationResponse> {
  return mafiaPost('/mafia/rooms/ready', { code });
}

export async function kickMafiaPlayerRemote(
  code: string,
  targetUserId: number
): Promise<MafiaMutationResponse> {
  return mafiaPost('/mafia/rooms/kick', { code, targetUserId });
}

export async function startMafiaGameRemote(code: string): Promise<MafiaMutationResponse> {
  return mafiaPost('/mafia/rooms/start', { code });
}

export async function restartMafiaRoomRemote(code: string): Promise<MafiaMutationResponse> {
  return mafiaPost('/mafia/rooms/restart', { code });
}

export async function submitMafiaNightActionRemote(
  code: string,
  targetUserId: number
): Promise<MafiaMutationResponse> {
  return mafiaPost('/mafia/rooms/action', { code, targetUserId });
}

export async function submitMafiaVoteRemote(
  code: string,
  targetUserId: number
): Promise<MafiaMutationResponse> {
  return mafiaPost('/mafia/rooms/vote', { code, targetUserId });
}

export async function sendMafiaChatRemote(
  code: string,
  channel: Exclude<MafiaChatChannel, 'system'>,
  text: string
): Promise<MafiaMutationResponse> {
  return mafiaPost('/mafia/rooms/chat', { code, channel, text });
}

export interface BattleshipRoomsListResponse {
  ok: boolean;
  rooms: BattleshipRoomSummary[];
  myRoomCode: string | null;
}

export interface BattleshipMutationResponse {
  ok: boolean;
  room?: BattleshipRoomView;
  myEconomy?: MinigameCashSync;
  outcome?: 'miss' | 'hit' | 'sunk';
  sonarCount?: number;
  error?: string;
}

async function battleshipPost(
  path: string,
  body: Record<string, unknown> = {}
): Promise<BattleshipMutationResponse> {
  if (!sessionState.token) return { ok: false, error: 'offline' };
  try {
    const res = await apiFetch(path, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${sessionState.token}`,
      },
      body: JSON.stringify(body),
    });
    const data = (await res.json().catch(() => null)) as BattleshipMutationResponse | null;
    if (res.ok && data?.ok) return data;
    return { ok: false, error: data?.error || 'request_failed' };
  } catch {
    return { ok: false, error: 'network_error' };
  }
}

export async function fetchBattleshipRooms(): Promise<BattleshipRoomsListResponse | null> {
  if (!sessionState.token) return null;
  const res = await request('/battleship/rooms');
  if (!res || !res.ok || !Array.isArray(res.rooms)) return null;
  return {
    ok: true,
    rooms: res.rooms as BattleshipRoomSummary[],
    myRoomCode: typeof res.myRoomCode === 'string' && res.myRoomCode ? res.myRoomCode : null,
  };
}

export async function fetchBattleshipRoom(code?: string): Promise<BattleshipMutationResponse> {
  if (!sessionState.token) return { ok: false, error: 'offline' };
  const qs = code ? `?code=${encodeURIComponent(code.trim().toUpperCase())}` : '';
  try {
    const res = await apiFetch(`/battleship/room${qs}`, {
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${sessionState.token}`,
      },
    });
    const data = (await res.json().catch(() => null)) as BattleshipMutationResponse | null;
    if (res.ok && data?.ok && data.room) return { ok: true, room: data.room, myEconomy: data.myEconomy };
    return { ok: false, error: data?.error || 'not_found' };
  } catch {
    return { ok: false, error: 'network_error' };
  }
}

export async function createBattleshipRoomRemote(params: {
  title: string;
  isPublic: boolean;
  password?: string;
  turnSec: number;
  entryFeeUsd?: number;
}): Promise<BattleshipMutationResponse> {
  return battleshipPost('/battleship/rooms/create', params);
}

export async function joinBattleshipRoomRemote(
  code: string,
  password?: string
): Promise<BattleshipMutationResponse> {
  return battleshipPost('/battleship/rooms/join', { code, password: password || '' });
}

export async function leaveBattleshipRoomRemote(
  code: string
): Promise<{ ok: boolean; error?: string }> {
  return battleshipPost('/battleship/rooms/leave', { code });
}

export async function placeBattleshipFleetRemote(
  code: string,
  ships: BattleshipShip[]
): Promise<BattleshipMutationResponse> {
  return battleshipPost('/battleship/rooms/place', { code, ships });
}

export async function fireBattleshipShotRemote(
  code: string,
  x: number,
  y: number
): Promise<BattleshipMutationResponse> {
  return battleshipPost('/battleship/rooms/fire', { code, x, y });
}

export async function useBattleshipSkillRemote(
  code: string,
  skill: BattleshipSkillId,
  x: number,
  y: number
): Promise<BattleshipMutationResponse> {
  return battleshipPost('/battleship/rooms/skill', { code, skill, x, y });
}

export async function rematchBattleshipRemote(code: string): Promise<BattleshipMutationResponse> {
  return battleshipPost('/battleship/rooms/rematch', { code });
}

export async function sendBattleshipChatRemote(
  code: string,
  text: string
): Promise<BattleshipMutationResponse> {
  return battleshipPost('/battleship/rooms/chat', { code, text });
}

export interface RaceEconomySnapshot {
  balance: number;
  adminRevision: number;
  mmr: number;
  wins: number;
  podiums: number;
  games: number;
  upgrades: RaceUpgradesMap;
  rewardsToday: number;
  dailyRewardCap: number;
  highestCarId: string;
}

export interface RaceMutationResponse {
  ok: boolean;
  room?: RaceRoomView;
  myEconomy?: RaceEconomySnapshot;
  error?: string;
}

export interface RaceRoomsListResponse {
  ok: boolean;
  rooms: RaceRoomSummary[];
  activeRoomCode: string | null;
}

export interface RaceLeaderboardResponse {
  ok: boolean;
  entries: RaceLeaderboardEntry[];
  myEconomy?: RaceEconomySnapshot;
}

export interface RaceUpgradeBuyResponse {
  ok: boolean;
  upgrades?: RaceUpgradesMap;
  balance?: number;
  adminRevision?: number;
  spentUsd?: number;
  error?: string;
}

async function racePost<T = RaceMutationResponse>(
  path: string,
  body: Record<string, unknown> = {}
): Promise<T> {
  if (!sessionState.token) return { ok: false, error: 'offline' } as T;
  try {
    const res = await apiFetch(path, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${sessionState.token}`,
      },
      body: JSON.stringify(body),
    });
    const data = (await res.json().catch(() => null)) as (T & { ok?: boolean; error?: string }) | null;
    if (res.ok && data?.ok) return data;
    return { ok: false, error: data?.error || 'request_failed' } as T;
  } catch {
    return { ok: false, error: 'network_error' } as T;
  }
}

export async function fetchRaceProfile(): Promise<{ ok: boolean; profile?: RaceEconomySnapshot }> {
  if (!sessionState.token) return { ok: false };
  const res = await request('/race/profile');
  if (!res || !res.ok || !res.profile) return { ok: false };
  return { ok: true, profile: res.profile as RaceEconomySnapshot };
}

export async function buyRaceUpgradeRemote(upgradeId: RaceUpgradeId): Promise<RaceUpgradeBuyResponse> {
  return racePost<RaceUpgradeBuyResponse>('/race/upgrades/buy', { upgradeId });
}

export async function fetchRaceLeaderboard(): Promise<RaceLeaderboardResponse | null> {
  if (!sessionState.token) return null;
  const res = await request('/race/leaderboard');
  if (!res || !res.ok || !Array.isArray(res.entries)) return null;
  return {
    ok: true,
    entries: res.entries as RaceLeaderboardEntry[],
    myEconomy: res.myEconomy as RaceEconomySnapshot | undefined,
  };
}

export async function fetchRaceLapRecords(
  trackId: RaceTrackId,
  carClass: RaceCarClassFilter
): Promise<RaceLapRecordEntry[] | null> {
  if (!sessionState.token) return null;
  const qs = `?trackId=${encodeURIComponent(trackId)}&carClass=${encodeURIComponent(carClass)}`;
  const res = await request(`/race/lap-records${qs}`);
  const rows = Array.isArray(res?.entries) ? res.entries : Array.isArray(res?.records) ? res.records : null;
  if (!res || !res.ok || !rows) return null;
  return rows as RaceLapRecordEntry[];
}

export async function fetchRaceRooms(): Promise<RaceRoomsListResponse | null> {
  if (!sessionState.token) return null;
  const res = await request('/race/rooms');
  if (!res || !res.ok || !Array.isArray(res.rooms)) return null;
  return {
    ok: true,
    rooms: res.rooms as RaceRoomSummary[],
    activeRoomCode: typeof res.activeRoomCode === 'string' && res.activeRoomCode ? res.activeRoomCode : null,
  };
}

export async function fetchRaceRoom(code?: string): Promise<RaceMutationResponse> {
  if (!sessionState.token) return { ok: false, error: 'offline' };
  const qs = code ? `?code=${encodeURIComponent(code.trim().toUpperCase())}` : '';
  try {
    const res = await apiFetch(`/race/room${qs}`, {
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${sessionState.token}`,
      },
    });
    const data = (await res.json().catch(() => null)) as RaceMutationResponse | null;
    if (res.ok && data?.ok && data.room) {
      return { ok: true, room: data.room, myEconomy: data.myEconomy };
    }
    return { ok: false, error: data?.error || 'not_found' };
  } catch {
    return { ok: false, error: 'network_error' };
  }
}

export async function createRaceRoomRemote(params: {
  title: string;
  trackId: RaceTrackId;
  carClass: RaceCarClassFilter;
  mode: RaceMode;
  weatherPreset?: RaceWeatherPreset;
  fillBots: boolean;
  isPublic: boolean;
  password?: string;
  quickStart?: boolean;
}): Promise<RaceMutationResponse> {
  return racePost('/race/rooms/create', params);
}

export async function joinRaceRoomRemote(
  code: string,
  password?: string
): Promise<RaceMutationResponse> {
  return racePost('/race/rooms/join', { code, password: password || '' });
}

export async function leaveRaceRoomRemote(code: string): Promise<RaceMutationResponse> {
  return racePost('/race/rooms/leave', { code });
}

export async function setupRaceRemote(params: {
  code: string;
  carId?: string;
  startTire?: RaceTireCompound;
  perk?: RacePerkId;
  ready?: boolean;
}): Promise<RaceMutationResponse> {
  return racePost('/race/rooms/setup', params);
}

export async function startRaceRemote(code: string): Promise<RaceMutationResponse> {
  return racePost('/race/rooms/start', { code });
}

export async function controlRaceRemote(params: {
  code: string;
  pace?: RacePaceMode;
  pitCompound?: RaceTireCompound | null;
  activateErs?: boolean;
  activateDefend?: boolean;
}): Promise<RaceMutationResponse> {
  return racePost('/race/rooms/control', params);
}

export async function rematchRaceRemote(
  code: string,
  opts?: { trackId?: RaceTrackId; weatherPreset?: RaceWeatherPreset }
): Promise<RaceMutationResponse> {
  return racePost('/race/rooms/rematch', {
    code,
    ...(opts?.trackId ? { trackId: opts.trackId } : {}),
    ...(opts?.weatherPreset ? { weatherPreset: opts.weatherPreset } : {}),
  });
}

export async function sendRaceChatRemote(code: string, text: string): Promise<RaceMutationResponse> {
  return racePost('/race/rooms/chat', { code, text });
}

export interface MinigamesSummaryResponse {
  waitingMafia: number;
  waitingBattleship: number;
  waitingRace: number;
  totalWaiting: number;
}

export async function fetchMinigamesSummary(): Promise<MinigamesSummaryResponse | null> {
  if (!sessionState.token) return null;
  const res = await request('/minigames/summary');
  if (!res || !res.ok) return null;
  const waitingMafia = Math.max(0, Math.floor(Number(res.waitingMafia) || 0));
  const waitingBattleship = Math.max(0, Math.floor(Number(res.waitingBattleship) || 0));
  const waitingRace = Math.max(0, Math.floor(Number(res.waitingRace) || 0));
  return {
    waitingMafia,
    waitingBattleship,
    waitingRace,
    totalWaiting: waitingMafia + waitingBattleship + waitingRace,
  };
}

