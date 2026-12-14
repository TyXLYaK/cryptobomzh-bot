export interface BlockedPlayerEntry {
  id: string;
  nick: string;
  blockedAtMs: number;
}

export const BLOCKED_PLAYERS_STORAGE_KEY = 'cryptobomzh_blocked_players_v1';
const MAX_BLOCKED_PLAYERS = 200;

export function readBlockedPlayers(): BlockedPlayerEntry[] {
  try {
    const raw = localStorage.getItem(BLOCKED_PLAYERS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const out: BlockedPlayerEntry[] = [];
    const seen = new Set<string>();
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const id = String(rec.id || '').trim();
      const nick = String(rec.nick || '').trim().slice(0, 40) || 'Player';
      if (!id || seen.has(id)) continue;
      seen.add(id);
      out.push({
        id,
        nick,
        blockedAtMs: Number(rec.blockedAtMs) || Date.now(),
      });
      if (out.length >= MAX_BLOCKED_PLAYERS) break;
    }
    return out;
  } catch {
    return [];
  }
}

export function writeBlockedPlayers(list: BlockedPlayerEntry[]): void {
  try {
    if (list.length === 0) {
      localStorage.removeItem(BLOCKED_PLAYERS_STORAGE_KEY);
    } else {
      localStorage.setItem(
        BLOCKED_PLAYERS_STORAGE_KEY,
        JSON.stringify(list.slice(0, MAX_BLOCKED_PLAYERS))
      );
    }
  } catch {
    // ignore storage errors
  }
}
