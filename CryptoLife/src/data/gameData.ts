export const STORAGE_KEY = 'cryptobomzh_save_v5_react';
export const CLOUD_KEY = 'cb_v5_state';
export const STARTING_BALANCE = 100;
export const DAY_SECONDS = 300;
export const NEWS_INTERVAL_SEC = 35;
export const SLEEP_DURATION_SEC = 10;
export const STREET_EVENT_DURATION_SEC = 35;
export const SIDE_JOB_MAX_GROSS_ASSETS = 400;
export const BANK_LOAN_LIMIT = 1000;
export const BANKRUPTCY_DEBT_LIMIT = 1800;
export const TUTORIAL_STEPS = 5;
export const SEASON_DAYS = 21;
export const SEASON_EPOCH_MS = Date.UTC(2026, 10, 16, 0, 0, 0);

// Re-export heavy tour & glossary catalogs for backwards-compatibility (server tests, etc.).
// Client components should import directly from './tourData' or './glossaryData' so initial bundles stay lean.
export {
  CONTEXT_TOURS,
  TAB_TOURS,
  TUTORIAL_CONTENT,
  type TourContextId,
  type TourStep,
  type TutorialContentItem,
} from './tourData';
export { GLOSSARY, getGlossaryBody, type GlossaryEntry } from './glossaryData';

export * from './catalogs/marketData';
export * from './catalogs/progressionData';
export * from './catalogs/cosmeticsAndClansData';
export * from './catalogs/i18nData';
