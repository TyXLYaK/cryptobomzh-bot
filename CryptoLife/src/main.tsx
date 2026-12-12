import { createRoot } from 'react-dom/client';
import './index.css';
import { reloadOnceForChunkError } from './utils/lazyRetry';

// Recover cleanly when Vite serves new chunk hashes after an update or dev restart
window.addEventListener('vite:preloadError', (event) => {
  event.preventDefault();
  reloadOnceForChunkError();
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

loadFontsAsync();
void ensureTelegramSdkIfMiniApp().then(async () => {
  const { default: App } = await import('./App.tsx');
  createRoot(document.getElementById('root')!).render(<App />);
});
