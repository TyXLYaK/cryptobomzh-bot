import type {
  ClanActiveTournamentResponseDto,
  TournamentRewardTierDef,
  TournamentScope,
  TournamentStandingRowDto,
  TournamentStatus,
  TournamentTier,
  TournamentsListResponseDto,
} from '../../core/tournaments';
import type { BoostVaultState } from '../../types/game';
import { apiFetch, authJsonHeaders } from './transport';

export interface TournamentStandingsResponse {
  ok: true;
  tournamentId: number;
  scope: TournamentScope;
  tier: TournamentTier;
  status: TournamentStatus;
  rows: TournamentStandingRowDto[];
}

export interface TournamentRegisterResponse {
  ok: boolean;
  error?: string;
  scope?: TournamentScope;
  tier?: TournamentTier;
  startWorth?: number;
  clanTag?: string;
}

export interface TournamentClaimResponse {
  ok: boolean;
  error?: string;
  tournamentId?: number;
  rank?: number | null;
  reward?: TournamentRewardTierDef;
  creditClanTreasury?: boolean;
  balance?: number;
  starsBalance?: number;
  seasonBonusPoints?: number;
  boostVault?: BoostVaultState;
  adminRevision?: number;
  saveSeq?: number;
}

export async function fetchTournaments(): Promise<TournamentsListResponseDto | null> {
  try {
    const res = await apiFetch('/tournaments', {
      method: 'GET',
      headers: authJsonHeaders(),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as TournamentsListResponseDto;
    if (!data?.ok) return null;
    return data;
  } catch {
    return null;
  }
}

export async function fetchTournamentStandings(
  tournamentId: number
): Promise<TournamentStandingsResponse | null> {
  try {
    const res = await apiFetch(
      `/tournaments/standings?tournamentId=${encodeURIComponent(String(tournamentId))}`,
      {
        method: 'GET',
        headers: authJsonHeaders(),
      }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as TournamentStandingsResponse;
    if (!data?.ok || !Array.isArray(data.rows)) return null;
    return data;
  } catch {
    return null;
  }
}

export async function registerForTournament(
  tournamentId: number
): Promise<TournamentRegisterResponse> {
  try {
    const res = await apiFetch('/tournaments/register', {
      method: 'POST',
      headers: authJsonHeaders(),
      body: JSON.stringify({ tournamentId }),
    });
    const data = (await res.json().catch(() => ({}))) as TournamentRegisterResponse;
    if (!res.ok || !data?.ok) {
      return { ok: false, error: data?.error || `http_${res.status}` };
    }
    return { ...data, ok: true };
  } catch {
    return { ok: false, error: 'network_error' };
  }
}

export async function claimTournamentReward(
  tournamentId: number
): Promise<TournamentClaimResponse> {
  try {
    const res = await apiFetch('/tournaments/claim', {
      method: 'POST',
      headers: authJsonHeaders(),
      body: JSON.stringify({ tournamentId }),
    });
    const data = (await res.json().catch(() => ({}))) as TournamentClaimResponse;
    if (!res.ok || !data?.ok) {
      return { ok: false, error: data?.error || `http_${res.status}` };
    }
    return { ...data, ok: true };
  } catch {
    return { ok: false, error: 'network_error' };
  }
}

export async function fetchClanActiveTournament(): Promise<ClanActiveTournamentResponseDto | null> {
  try {
    const res = await apiFetch('/tournaments/clan-active', {
      method: 'GET',
      headers: authJsonHeaders(),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as ClanActiveTournamentResponseDto;
    if (!data?.ok) return null;
    return data;
  } catch {
    return null;
  }
}
