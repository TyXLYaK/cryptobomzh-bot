import { DEFAULT_UI_THEME_ID, isValidUiThemeId } from '../core/uiThemes';

const REDUCE_MOTION_KEY = 'cryptohobo_reduce_motion_v1';
const UI_THEME_CACHE_KEY = 'cryptohobo_ui_theme_v1';
const UI_THEME_PREVIEW_KEY = 'cryptohobo_ui_theme_preview_v1';
const UI_THEME_PREVIEW_EVENT = 'cryptohobo:ui-theme-preview';

export function getReduceMotionPref(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return localStorage.getItem(REDUCE_MOTION_KEY) === '1';
  } catch {
    return false;
  }
}

export function applyReduceMotionPref(enabled: boolean): void {
  if (typeof document === 'undefined') return;
  document.documentElement.dataset.reduceMotion = enabled ? '1' : '0';
}

export function setReduceMotionPref(enabled: boolean): boolean {
  const next = Boolean(enabled);
  try {
    localStorage.setItem(REDUCE_MOTION_KEY, next ? '1' : '0');
  } catch {
    // ignore storage quota/privacy errors
  }
  applyReduceMotionPref(next);
  return next;
}

export function getCachedUiThemeId(): string {
  if (typeof window === 'undefined') return DEFAULT_UI_THEME_ID;
  try {
    const stored = localStorage.getItem(UI_THEME_CACHE_KEY);
    return isValidUiThemeId(stored) ? stored! : DEFAULT_UI_THEME_ID;
  } catch {
    return DEFAULT_UI_THEME_ID;
  }
}

export function getPreviewUiThemeId(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const stored = sessionStorage.getItem(UI_THEME_PREVIEW_KEY);
    return isValidUiThemeId(stored) ? stored! : null;
  } catch {
    return null;
  }
}

export function applyUiThemeToDocument(themeId?: string | null): string {
  const resolved = isValidUiThemeId(themeId) ? themeId! : DEFAULT_UI_THEME_ID;
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.uiTheme = resolved;
  }
  return resolved;
}

export function setPreviewUiThemeId(themeId?: string | null): string | null {
  const resolved = themeId && isValidUiThemeId(themeId) ? themeId : null;
  try {
    if (typeof window !== 'undefined') {
      if (resolved) {
        sessionStorage.setItem(UI_THEME_PREVIEW_KEY, resolved);
      } else {
        sessionStorage.removeItem(UI_THEME_PREVIEW_KEY);
      }
      window.dispatchEvent(
        new CustomEvent(UI_THEME_PREVIEW_EVENT, { detail: { themeId: resolved } })
      );
    }
  } catch {
    // ignore storage quota/privacy errors
  }
  applyUiThemeToDocument(resolved || getCachedUiThemeId());
  return resolved;
}

export function subscribePreviewUiTheme(listener: (themeId: string | null) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = () => {
    listener(getPreviewUiThemeId());
  };
  window.addEventListener(UI_THEME_PREVIEW_EVENT, handler);
  return () => {
    window.removeEventListener(UI_THEME_PREVIEW_EVENT, handler);
  };
}

export function persistAndApplyUiTheme(themeId?: string | null): string {
  const resolved = isValidUiThemeId(themeId) ? themeId! : DEFAULT_UI_THEME_ID;
  try {
    if (typeof window !== 'undefined') {
      localStorage.setItem(UI_THEME_CACHE_KEY, resolved);
    }
  } catch {
    // ignore storage quota/privacy errors
  }
  const activePreview = getPreviewUiThemeId();
  applyUiThemeToDocument(activePreview || resolved);
  return resolved;
}

// Apply persisted preferences immediately on module load (prevents theme flash on boot)
if (typeof document !== 'undefined') {
  applyReduceMotionPref(getReduceMotionPref());
  applyUiThemeToDocument(getPreviewUiThemeId() || getCachedUiThemeId());
}
