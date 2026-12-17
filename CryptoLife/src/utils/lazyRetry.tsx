import React, { lazy, type ComponentType, type LazyExoticComponent } from 'react';
import { reportClientError } from './errorReporter';

const RELOAD_STAMP_KEY = 'cb_chunk_reload_at';
const RELOAD_COOLDOWN_MS = 15_000;

export function isChunkLoadError(err: unknown): boolean {
  const msg =
    err instanceof Error
      ? err.message
      : typeof err === 'string'
        ? err
        : String(err || '');
  return /Failed to fetch dynamically imported module|Importing a module script failed|Failed to load module script|ChunkLoadError|error loading dynamically imported module|Loading chunk \d+ failed|Unable to preload CSS|Cannot destructure property 'default'/i.test(
    msg
  );
}

export function reloadOnceForChunkError(): boolean {
  try {
    const now = Date.now();
    const prev = Number(sessionStorage.getItem(RELOAD_STAMP_KEY) || 0);
    if (now - prev > RELOAD_COOLDOWN_MS) {
      sessionStorage.setItem(RELOAD_STAMP_KEY, String(now));
      window.location.reload();
      return true;
    }
  } catch {
    // sessionStorage unavailable
  }
  return false;
}

/**
 * Wraps React.lazy with automatic retries on transient dynamic-import fetch failures
 * and a guarded one-time reload if a stale build/dev chunk URL can no longer be fetched.
 */
export function lazyRetry<T extends ComponentType<any>>(
  factory: () => Promise<{ default: T }>,
  retries = 3,
  delayMs = 450
): LazyExoticComponent<T> {
  return lazy(async () => {
    let lastErr: unknown;
    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        const mod = await factory();
        if (!mod || !mod.default) {
          throw new Error('Failed to fetch dynamically imported module');
        }
        return mod;
      } catch (err) {
        lastErr = err;
        if (!isChunkLoadError(err) || attempt === retries) {
          break;
        }
        await new Promise((resolve) => setTimeout(resolve, delayMs * (attempt + 1)));
      }
    }
    if (isChunkLoadError(lastErr) && reloadOnceForChunkError()) {
      // Reload is asynchronous; keep Suspense pending while the page unloads to avoid an uncaught crash.
      return await new Promise<{ default: T }>(() => {});
    }
    throw lastErr;
  });
}

interface LazyErrorBoundaryProps {
  children: React.ReactNode;
  lang?: 'ru' | 'en';
  resetKey?: string;
  compact?: boolean;
}

interface LazyErrorBoundaryState {
  hasError: boolean;
}

export class LazyErrorBoundary extends React.Component<
  LazyErrorBoundaryProps,
  LazyErrorBoundaryState
> {
  state: LazyErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): LazyErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error) {
    reportClientError(error, { source: 'LazyErrorBoundary' });
  }

  componentDidUpdate(prevProps: LazyErrorBoundaryProps) {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false });
    }
  }

  private handleRetry = () => {
    this.setState({ hasError: false });
  };

  private handleReload = () => {
    try {
      sessionStorage.removeItem(RELOAD_STAMP_KEY);
    } catch {
      // ignore
    }
    window.location.reload();
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const isEn = this.props.lang === 'en';
    if (this.props.compact) {
      return null;
    }

    return (
      <div className="min-h-[240px] rounded-2xl bg-[#0c101b] border border-slate-800/90 p-5 flex flex-col items-center justify-center text-center gap-3">
        <div className="text-sm font-bold text-white">
          {isEn ? 'Failed to load this section' : 'Не удалось загрузить раздел'}
        </div>
        <p className="text-xs text-slate-400 max-w-xs">
          {isEn
            ? 'Connection was interrupted or the app updated in the background.'
            : 'Связь прервалась или приложение обновилось в фоне.'}
        </p>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={this.handleRetry}
            className="min-h-[38px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition"
          >
            {isEn ? 'Retry' : 'Повторить'}
          </button>
          <button
            type="button"
            onClick={this.handleReload}
            className="min-h-[38px] px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold transition"
          >
            {isEn ? 'Reload' : 'Обновить'}
          </button>
        </div>
      </div>
    );
  }
}
