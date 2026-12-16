const REDUCE_MOTION_KEY = 'cryptohobo_reduce_motion_v1';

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

// Apply persisted preference immediately on module load
if (typeof document !== 'undefined') {
  applyReduceMotionPref(getReduceMotionPref());
}
