import { request, sessionState } from './transport';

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
