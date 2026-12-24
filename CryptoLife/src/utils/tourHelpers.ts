import type { TourContextId } from '../data/tourData';
import type { GameState, MinigameId } from '../types/game';

export function resolveTourContext(s: GameState, activeMinigame: MinigameId = 'mafia'): TourContextId {
  if (s.activeTab === 'home') return 'home';
  if (s.activeTab === 'market') {
    if (s.marketTradeTab === 'futures') return 'market:futures';
    if (s.marketTradeTab === 'options') return 'market:options';
    if (s.marketTradeTab === 'listing') return 'market:listing';
    if (s.marketTradeTab === 'p2p') return 'market:p2p';
    if (s.marketTradeTab === 'staking') return 'market:staking';
    if (s.marketTradeTab === 'grid') return 'market:grid';
    return 'market:spot';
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
  if (s.activeTab === 'friends') return 'social:top';
  if (s.activeTab === 'pass') return 'social:season';
  if (s.activeTab === 'clans') return 'clans';
  if (s.activeTab === 'minigames') {
    return activeMinigame === 'battleship' ? 'battleship' : activeMinigame === 'race' ? 'race' : 'mafia';
  }
  if (s.activeTab === 'donate') return 'donate';
  if (s.activeTab === 'referral') return 'referral';
  return 'market:spot';
}

const SEEN_AUTO_TOURS_STORAGE_PREFIX = 'cryptobum_seen_tab_tours_v1:';

export function readSeenAutoTours(saveKey: string): Set<TourContextId> {
  try {
    const raw = localStorage.getItem(`${SEEN_AUTO_TOURS_STORAGE_PREFIX}${saveKey}`);
    if (!raw) return new Set<TourContextId>();
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return new Set<TourContextId>(parsed.filter((x): x is TourContextId => typeof x === 'string'));
    }
  } catch {
    // Ignore storage errors
  }
  return new Set<TourContextId>();
}

export function writeSeenAutoTours(saveKey: string, set: Set<TourContextId>) {
  try {
    localStorage.setItem(
      `${SEEN_AUTO_TOURS_STORAGE_PREFIX}${saveKey}`,
      JSON.stringify(Array.from(set))
    );
  } catch {
    // Ignore storage errors
  }
}
