import { getStoreChannel } from './ads';
import {
  getActiveBackendUrl,
  getSessionToken,
  isOfflinePreviewDetected,
} from './api/transport';

const MAX_REPORTS_PER_SESSION = 3;
const reportedSignatures = new Set<string>();
let installed = false;

function normalizeText(value: unknown, maxLen: number): string {
  return String(value ?? '')
    .replace(/[\r\n\t]+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function shouldIgnoreErrorMessage(msg: string): boolean {
  if (!msg || msg === 'Script error.') return true;
  return /ResizeObserver loop|AbortError|ChunkLoadError|Importing a module script failed|Failed to fetch dynamically imported module|NetworkError when attempting to fetch resource/i.test(
    msg
  );
}

export function reportClientError(err: unknown, context?: { source?: string }): void {
  try {
    if (typeof window === 'undefined' || reportedSignatures.size >= MAX_REPORTS_PER_SESSION) {
      return;
    }
    const rawMsg =
      err instanceof Error
        ? `${err.name}: ${err.message}`
        : typeof err === 'string'
          ? err
          : String(err || '');
    const message = normalizeText(rawMsg, 220);
    if (shouldIgnoreErrorMessage(message)) return;

    const source = normalizeText(context?.source || window.location?.pathname || '', 90);
    const sig = `${message.slice(0, 80)}@${source}`;
    if (reportedSignatures.has(sig)) return;
    reportedSignatures.add(sig);

    const stack =
      err instanceof Error && typeof err.stack === 'string'
        ? normalizeText(err.stack, 180)
        : '';
    const baseUrl = getActiveBackendUrl();
    if (!baseUrl && isOfflinePreviewDetected()) return;
    const targetUrl = baseUrl ? `${baseUrl}/api/client-error` : '/api/client-error';
    const token = getSessionToken();
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;

    void fetch(targetUrl, {
      method: 'POST',
      headers,
      keepalive: true,
      body: JSON.stringify({
        message,
        source,
        stack,
        channel: getStoreChannel(),
        release: String(import.meta.env?.VITE_APP_VERSION || 'web').slice(0, 32),
      }),
    }).catch(() => {});
  } catch {
    // Error reporting must never crash the app
  }
}

export function installClientErrorReporter(): void {
  if (installed || typeof window === 'undefined') return;
  installed = true;

  window.addEventListener('error', (event) => {
    const err = event.error || event.message;
    const src = event.filename
      ? `${event.filename.split('/').pop() || 'script'}:${event.lineno || 0}`
      : undefined;
    reportClientError(err, { source: src });
  });

  window.addEventListener('unhandledrejection', (event) => {
    reportClientError(event.reason, { source: 'unhandledrejection' });
  });
}
