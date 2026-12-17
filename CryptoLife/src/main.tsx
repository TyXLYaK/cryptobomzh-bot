import { createRoot } from 'react-dom/client';
import './index.css';
import './utils/uiPrefs';
import { isChunkLoadError, reloadOnceForChunkError } from './utils/lazyRetry';
import { installClientErrorReporter, reportClientError } from './utils/errorReporter';

let chunkReloadInitiated = false;

// Recover cleanly when Vite serves new chunk hashes after an update or dev restart.
// Only call preventDefault() when a reload is actually triggered; otherwise let Vite
// reject so loadAppWithRetry can retry or surface a real ChunkLoadError instead of undefined.
window.addEventListener('vite:preloadError', (event) => {
  if (reloadOnceForChunkError()) {
    chunkReloadInitiated = true;
    event.preventDefault();
  }
});

// Load Google Fonts non-blocking so startup never stalls on restricted networks
function loadFontsAsync() {
  try {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href =
      'https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@500;700;800&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap';
    document.head.appendChild(link);
  } catch {
    // fallback to system fonts silently
  }
}

function looksLikeTelegramLaunch(): boolean {
  try {
    const w = window as unknown as {
      Capacitor?: { isNativePlatform?: () => boolean };
      Telegram?: { WebApp?: unknown };
      TelegramWebviewProxy?: unknown;
      TelegramGameProxy?: unknown;
      TelegramGameProxy_receiveEvent?: unknown;
      external?: { notify?: unknown };
    };
    if (w.Capacitor?.isNativePlatform?.()) return false;
    if (w.Telegram?.WebApp) return true;
    const href = window.location.href || '';
    const ref = document.referrer || '';
    const ua = navigator.userAgent || '';
    return (
      Boolean(w.TelegramWebviewProxy) ||
      Boolean(w.TelegramGameProxy) ||
      Boolean(w.TelegramGameProxy_receiveEvent) ||
      Boolean(w.external && 'notify' in w.external) ||
      /[?&#]tgWebApp(?:Data|Version|Platform|StartParam)=/i.test(href) ||
      /telegram\.org|t\.me/i.test(ref) ||
      /Telegram/i.test(ua) ||
      (window.self !== window.top && /tgWebApp/i.test(href))
    );
  } catch {
    return false;
  }
}

// Only load Telegram Mini App SDK when actually launched inside Telegram;
// prevents APK and mobile browsers in restricted networks from hanging on telegram.org
function ensureTelegramSdkIfMiniApp(): Promise<void> {
  const w = window as unknown as {
    Telegram?: { WebApp?: unknown };
  };
  if (w.Telegram?.WebApp) return Promise.resolve();
  if (!looksLikeTelegramLaunch()) return Promise.resolve();

  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      resolve();
    };
    const timer = window.setTimeout(finish, 3500);
    const script = document.createElement('script');
    script.src = 'https://telegram.org/js/telegram-web-app.js';
    script.async = true;
    script.onload = () => {
      window.clearTimeout(timer);
      finish();
    };
    script.onerror = () => {
      window.clearTimeout(timer);
      finish();
    };
    document.head.appendChild(script);
  });
}

async function loadAppWithRetry() {
  let lastErr: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const mod = await import('./App.tsx');
      if (mod && typeof mod.default === 'function') {
        return mod.default;
      }
      if (chunkReloadInitiated) {
        return await new Promise<never>(() => {});
      }
      throw new Error('Failed to fetch dynamically imported module: App');
    } catch (err) {
      if (chunkReloadInitiated) {
        return await new Promise<never>(() => {});
      }
      lastErr = err;
      if (!isChunkLoadError(err) || attempt === 2) {
        break;
      }
      await new Promise((resolve) => window.setTimeout(resolve, 400 * (attempt + 1)));
    }
  }
  throw lastErr;
}

function registerWebServiceWorker() {
  try {
    if (import.meta.env.DEV) return;
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
    const w = window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } };
    if (w.Capacitor?.isNativePlatform?.() || looksLikeTelegramLaunch()) return;
    const isSecureOrigin =
      window.location.protocol === 'https:' ||
      window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1';
    if (!isSecureOrigin) return;

    window.addEventListener(
      'load',
      () => {
        navigator.serviceWorker
          .register('/sw.js', { updateViaCache: 'none' })
          .catch(() => {
            // Non-fatal: app runs normally without SW
          });
      },
      { once: true }
    );
  } catch {
    // Ignore unsupported environments
  }
}

installClientErrorReporter();
loadFontsAsync();
registerWebServiceWorker();
void ensureTelegramSdkIfMiniApp().then(async () => {
  const rootEl = document.getElementById('root');
  if (!rootEl) return;
  try {
    const App = await loadAppWithRetry();
    createRoot(rootEl).render(<App />);
  } catch (err) {
    if (isChunkLoadError(err) && reloadOnceForChunkError()) {
      return;
    }
    reportClientError(err, { source: 'bootstrap' });
    createRoot(rootEl).render(
      <div className="min-h-screen bg-[#070a12] text-slate-100 flex items-center justify-center p-4">
        <div className="max-w-xs w-full rounded-2xl bg-[#0c101b] border border-slate-800 p-5 text-center space-y-3">
          <div className="text-sm font-extrabold text-white">CryptoHobo</div>
          <p className="text-xs text-slate-400">
            Не удалось загрузить приложение. Проверь соединение и нажми «Обновить».
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="w-full min-h-[42px] rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-xs transition"
          >
            Обновить
          </button>
        </div>
      </div>
    );
  }
});
