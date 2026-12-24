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
  { id: 'story_cloth_hoodie', order: 2, triggerKind: 'clothing', triggerId: 'cloth_hoodie' },
  { id: 'story_car_moped', order: 3, triggerKind: 'car', triggerId: 'car_moped' },
  { id: 'story_home_basement', order: 4, triggerKind: 'housing', triggerId: 'home_basement' },
  { id: 'story_car_beater', order: 5, triggerKind: 'car', triggerId: 'car_beater' },
  { id: 'story_home_dorm', order: 6, triggerKind: 'housing', triggerId: 'home_dorm' },
  { id: 'story_upg_terminal', order: 7, triggerKind: 'upgrade', triggerId: 'terminal_pro' },
  { id: 'story_car_sedan_old', order: 8, triggerKind: 'car', triggerId: 'car_sedan_old' },
  { id: 'story_home_pod', order: 9, triggerKind: 'housing', triggerId: 'home_pod' },
  { id: 'story_car_sedan', order: 10, triggerKind: 'car', triggerId: 'car_sedan' },
  { id: 'story_home_studio', order: 11, triggerKind: 'housing', triggerId: 'home_studio' },
  { id: 'story_cloth_founder', order: 12, triggerKind: 'clothing', triggerId: 'cloth_founder' },
  { id: 'story_car_crossover', order: 13, triggerKind: 'car', triggerId: 'car_crossover' },
  { id: 'story_home_loft', order: 14, triggerKind: 'housing', triggerId: 'home_loft' },
  { id: 'story_car_coupe', order: 15, triggerKind: 'car', triggerId: 'car_coupe' },
  { id: 'story_home_villa', order: 16, triggerKind: 'housing', triggerId: 'home_villa' },
  { id: 'story_car_hyper', order: 17, triggerKind: 'car', triggerId: 'car_hyper' },
  { id: 'story_home_penthouse', order: 18, triggerKind: 'housing', triggerId: 'home_penthouse' },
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
