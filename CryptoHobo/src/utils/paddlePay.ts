import { Browser } from '@capacitor/browser';
import { isNativeApp, openExternalUrl } from './appUpdate';

interface PaddleWindow extends Window {
  Paddle?: {
    Environment?: { set?: (env: 'sandbox' | 'production') => void };
    Initialize?: (opts: {
      token: string;
      eventCallback?: (event: { name?: string; data?: Record<string, unknown> }) => void;
    }) => void;
    Checkout?: {
      open: (opts: { transactionId: string }) => void;
    };
  };
}

let paddleLoadPromise: Promise<boolean> | null = null;
let paddleInitToken: string | null = null;
let activeEventResolver: ((outcome: 'completed' | 'closed') => void) | null = null;

function loadPaddleJsScript(): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  const w = window as PaddleWindow;
  if (w.Paddle?.Checkout) return Promise.resolve(true);
  if (paddleLoadPromise) return paddleLoadPromise;

  paddleLoadPromise = new Promise<boolean>((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>('script[data-paddle-js="v2"]');
    if (existing) {
      existing.addEventListener('load', () => resolve(Boolean((window as PaddleWindow).Paddle?.Checkout)));
      existing.addEventListener('error', () => resolve(false));
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://cdn.paddle.com/paddle/v2/paddle.js';
    script.async = true;
    script.dataset.paddleJs = 'v2';
    script.onload = () => resolve(Boolean((window as PaddleWindow).Paddle?.Checkout));
    script.onerror = () => resolve(false);
    document.head.appendChild(script);
  });

  return paddleLoadPromise;
}

export async function initPaddleOverlay(env: 'sandbox' | 'production'): Promise<boolean> {
  const clientToken = (import.meta.env.VITE_PADDLE_CLIENT_TOKEN || '').trim();
  if (!clientToken) return false;
  const loaded = await loadPaddleJsScript();
  const w = window as PaddleWindow;
  if (!loaded || !w.Paddle?.Initialize || !w.Paddle?.Checkout) return false;

  if (paddleInitToken !== `${env}:${clientToken}`) {
    try {
      if (env === 'sandbox') {
        w.Paddle.Environment?.set?.('sandbox');
      }
      w.Paddle.Initialize({
        token: clientToken,
        eventCallback: (event) => {
          if (event?.name === 'checkout.completed') {
            activeEventResolver?.('completed');
            activeEventResolver = null;
          } else if (event?.name === 'checkout.closed') {
            activeEventResolver?.('closed');
            activeEventResolver = null;
          }
        },
      });
      paddleInitToken = `${env}:${clientToken}`;
    } catch {
      return false;
    }
  }
  return true;
}

export async function openPaddleCheckout(params: {
  transactionId: string;
  checkoutUrl?: string;
  env: 'sandbox' | 'production';
}): Promise<'completed' | 'closed' | 'external' | 'unavailable'> {
  const nativeApk = isNativeApp();

  // In Capacitor Android APK, Chrome Custom Tabs handles Apple Pay / Google Pay / 3DS cleanly.
  if (nativeApk && params.checkoutUrl) {
    try {
      let handle: { remove: () => Promise<void> } | null = null;
      const finishedPromise = new Promise<'external'>((resolve) => {
        void Browser.addListener('browserFinished', () => {
          void handle?.remove();
          resolve('external');
        }).then((h) => {
          handle = h;
        });
      });
      await Browser.open({ url: params.checkoutUrl });
      const timeoutPromise = new Promise<'external'>((resolve) => {
        window.setTimeout(() => {
          void handle?.remove();
          resolve('external');
        }, 180_000);
      });
      return await Promise.race([finishedPromise, timeoutPromise]);
    } catch {
      await openExternalUrl(params.checkoutUrl);
      return 'external';
    }
  }

  // On Web (or APK without custom checkoutUrl), use Paddle.js overlay when client token is configured.
  const canOverlay = await initPaddleOverlay(params.env);
  if (canOverlay) {
    const w = window as PaddleWindow;
    return await new Promise<'completed' | 'closed'>((resolve) => {
      activeEventResolver = resolve;
      try {
        w.Paddle?.Checkout?.open({ transactionId: params.transactionId });
      } catch {
        activeEventResolver = null;
        resolve('closed');
      }
    });
  }

  if (params.checkoutUrl) {
    await openExternalUrl(params.checkoutUrl);
    return 'external';
  }

  return 'unavailable';
}
