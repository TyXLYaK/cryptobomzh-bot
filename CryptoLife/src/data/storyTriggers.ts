import type { GameState } from '../types/game';
import { CARS, CLOTHES, HOUSING } from './gameData';

export interface StoryTriggerMeta {
  id: string;
  order: number;
  triggerKind: 'intro' | 'housing' | 'car' | 'clothing' | 'upgrade';
  triggerId: string;
}

/**
 * Lightweight metadata mirror of STORY_CHAPTERS so initial boot & HomePanel
 * never pull the heavy (~180 KB) dialogue + portrait modules until a chapter opens.
 */
export const STORY_CHAPTER_TRIGGERS: StoryTriggerMeta[] = [
  { id: 'story_intro', order: 1, triggerKind: 'intro', triggerId: 'home_box' },
  { id: 'story_hostel', order: 2, triggerKind: 'housing', triggerId: 'home_hostel' },
  { id: 'story_cloth_hoodie', order: 3, triggerKind: 'clothing', triggerId: 'cloth_hoodie' },
  { id: 'story_car_bike', order: 4, triggerKind: 'car', triggerId: 'car_bike' },
  { id: 'story_upgrade_net', order: 5, triggerKind: 'upgrade', triggerId: 'up_laptop' },
  { id: 'story_room', order: 6, triggerKind: 'housing', triggerId: 'home_room' },
  { id: 'story_car_moto', order: 7, triggerKind: 'car', triggerId: 'car_moto' },
  { id: 'story_cloth_smart', order: 8, triggerKind: 'clothing', triggerId: 'cloth_smart' },
  { id: 'story_flat', order: 9, triggerKind: 'housing', triggerId: 'home_flat' },
  { id: 'story_car_used', order: 10, triggerKind: 'car', triggerId: 'car_used' },
  { id: 'story_upgrade_bot', order: 11, triggerKind: 'upgrade', triggerId: 'up_ai' },
  { id: 'story_loft', order: 12, triggerKind: 'housing', triggerId: 'home_loft' },
  { id: 'story_cloth_suit', order: 13, triggerKind: 'clothing', triggerId: 'cloth_suit' },
  { id: 'story_car_sedan', order: 14, triggerKind: 'car', triggerId: 'car_sedan' },
  { id: 'story_villa', order: 15, triggerKind: 'housing', triggerId: 'home_villa' },
  { id: 'story_car_sport', order: 16, triggerKind: 'car', triggerId: 'car_sport' },
  { id: 'story_upgrade_desk', order: 17, triggerKind: 'upgrade', triggerId: 'up_prop' },
  { id: 'story_penthouse', order: 18, triggerKind: 'housing', triggerId: 'home_penthouse' },
  { id: 'story_cloth_tux', order: 19, triggerKind: 'clothing', triggerId: 'cloth_tux' },
];

export const ALL_STORY_CHAPTER_IDS: string[] = STORY_CHAPTER_TRIGGERS.map((ch) => ch.id);

export function isStoryTriggerUnlocked(state: GameState, ch: StoryTriggerMeta): boolean {
  if (ch.triggerKind === 'intro') return true;
  if (ch.triggerKind === 'housing') {
    const ownedIdx = HOUSING.findIndex((h) => h.id === state.housingId);
    const reqIdx = HOUSING.findIndex((h) => h.id === ch.triggerId);
    return ownedIdx >= reqIdx && reqIdx > 0;
  }
  if (ch.triggerKind === 'car') {
    const ownedIdx = CARS.findIndex((c) => c.id === state.carId);
    const reqIdx = CARS.findIndex((c) => c.id === ch.triggerId);
    return ownedIdx >= reqIdx && reqIdx > 0;
  }
  if (ch.triggerKind === 'clothing') {
    const ownedSet = new Set([...(state.ownedClothingIds || []), state.clothingId]);
    const reqIdx = CLOTHES.findIndex((c) => c.id === ch.triggerId);
    let maxIdx = 0;
    CLOTHES.forEach((c, idx) => {
      if (ownedSet.has(c.id)) maxIdx = Math.max(maxIdx, idx);
    });
    return maxIdx >= reqIdx && reqIdx > 0;
  }
  if (ch.triggerKind === 'upgrade') {
    return Boolean(state.upgrades?.[ch.triggerId]);
  }
  return false;
}

export function getUnlockedStoryChapterIds(state: GameState): string[] {
  return STORY_CHAPTER_TRIGGERS.filter((ch) => isStoryTriggerUnlocked(state, ch))
    .sort((a, b) => a.order - b.order)
    .map((ch) => ch.id);
}

export function getNextUnseenStoryChapterId(state: GameState): string | null {
  const seen = new Set(state.storySeenIds || []);
  const unlocked = getUnlockedStoryChapterIds(state);
  return unlocked.find((id) => !seen.has(id)) || null;
}
