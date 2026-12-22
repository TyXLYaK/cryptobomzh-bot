interface TgWebApp {
  version?: string;
  isVersionAtLeast?: (version: string) => boolean;
  ready?: () => void;
  expand?: () => void;
  disableVerticalSwipes?: () => void;
  setHeaderColor?: (color: string) => void;
  setBackgroundColor?: (color: string) => void;
  viewportStableHeight?: number;
  initData?: string;
  initDataUnsafe?: {
    start_param?: string;
    user?: {
      id: number;
      username?: string;
      first_name?: string;
      last_name?: string;
    };
  };
  onEvent?: (event: string, cb: () => void) => void;
  offEvent?: (event: string, cb: () => void) => void;
  openTelegramLink?: (url: string) => void;
  shareMessage?: (msgId: string, cb?: (sent: boolean) => void) => void;
  openInvoice?: (
    url: string,
    cb?: (status: 'paid' | 'cancelled' | 'failed' | 'pending') => void
  ) => void;
  BackButton?: {
    show: () => void;
    hide: () => void;
  };
  HapticFeedback?: {
    notificationOccurred: (kind: 'success' | 'error' | 'warning') => void;
    impactOccurred: (style: 'light' | 'medium' | 'heavy') => void;
    selectionChanged?: () => void;
  };
  CloudStorage?: {
    setItem: (key: string, val: string, cb?: (err: unknown, ok?: boolean) => void) => void;
    getItem: (key: string, cb: (err: unknown, val?: string) => void) => void;
  };
}

function getTg(): TgWebApp | null {
  const w = window as unknown as { Telegram?: { WebApp?: TgWebApp } };
  return w.Telegram?.WebApp ?? null;
}

function isVersionAtLeast(tg: TgWebApp | null, minVersion: string): boolean {
  if (!tg) return false;
  try {
    if (typeof tg.isVersionAtLeast === 'function') {
      return tg.isVersionAtLeast(minVersion);
    }
    const cur = (tg.version || '6.0').split('.').map((n) => Number(n) || 0);
    const req = minVersion.split('.').map((n) => Number(n) || 0);
    for (let i = 0; i < Math.max(cur.length, req.length); i++) {
      const a = cur[i] || 0;
      const b = req[i] || 0;
      if (a > b) return true;
      if (a < b) return false;
    }
    return true;
  } catch {
    return false;
  }
}

class TelegramMiniAppBridge {
  private active = false;
  private backHandler: (() => void) | null = null;
  private viewportHandler: (() => void) | null = null;

  init(onBack: () => void) {
    const tg = getTg();
    if (!tg) return;
    try {
      tg.ready?.();
      tg.expand?.();
      if (isVersionAtLeast(tg, '7.7')) {
        tg.disableVerticalSwipes?.();
      }
      if (isVersionAtLeast(tg, '6.1')) {
        tg.setHeaderColor?.('#070910');
        tg.setBackgroundColor?.('#070910');
      }
      this.active = Boolean(tg.initData || tg.initDataUnsafe?.user);
      this.applyViewportHeight();
      this.viewportHandler = () => this.applyViewportHeight();
      this.backHandler = onBack;
      tg.onEvent?.('viewportChanged', this.viewportHandler);
      if (isVersionAtLeast(tg, '6.1')) {
        tg.onEvent?.('backButtonClicked', this.backHandler);
      }
    } catch {
      // Ignore outside Telegram
    }
  }

  cleanup() {
    const tg = getTg();
    if (!tg) return;
    try {
      if (this.viewportHandler) tg.offEvent?.('viewportChanged', this.viewportHandler);
      if (this.backHandler && isVersionAtLeast(tg, '6.1')) {
        tg.offEvent?.('backButtonClicked', this.backHandler);
      }
    } catch {
      // Ignore
    }
  }

  applyViewportHeight() {
    const tg = getTg();
    try {
      const h = tg?.viewportStableHeight ?? window.innerHeight;
      if (h && h > 200) {
        document.documentElement.style.setProperty('--tg-viewport-height', `${h}px`);
      }
    } catch {
      // Ignore
    }
  }

  onActivated(handler: () => void): () => void {
    const tg = getTg();
    if (!tg) return () => {};
    try {
      tg.onEvent?.('activated', handler);
      return () => {
        try {
          tg.offEvent?.('activated', handler);
        } catch {
          // Ignore
        }
      };
    } catch {
      return () => {};
    }
  }

  isActive() {
    if (this.active) return true;
    const tg = getTg();
    return Boolean(tg?.initData || tg?.initDataUnsafe?.user);
  }

  syncBackButton(shouldShow: boolean) {
    const tg = getTg();
    if (!tg?.BackButton || !isVersionAtLeast(tg, '6.1')) return;
    try {
      if (shouldShow) tg.BackButton.show();
      else tg.BackButton.hide();
    } catch {
      // Ignore
    }
  }

  /** Сырая строка initData — нужна серверу для проверки подписи игрока. */
  getInitData(): string {
    return getTg()?.initData || '';
  }

  /** Параметр startapp из диплинка Telegram Mini App (например ref_CB-XXXXXX, race_ABCD). */
  getStartParam(): string {
    const fromTg = getTg()?.initDataUnsafe?.start_param;
    if (fromTg && fromTg.trim()) return fromTg.trim();
    try {
      if (typeof window !== 'undefined' && window.location?.search) {
        const qs = new URLSearchParams(window.location.search);
        const fromUrl = qs.get('tgWebAppStartParam') || qs.get('startapp') || '';
        if (fromUrl.trim()) return fromUrl.trim();
      }
    } catch {
      // ignore URL parsing errors
    }
    return '';
  }

  getUserInfo(): { id: number; username: string; displayName: string } | null {
    const u = getTg()?.initDataUnsafe?.user;
    if (!u) return null;
    const fullName = [u.first_name, u.last_name].filter(Boolean).join(' ').trim();
    return {
      id: u.id,
      username: u.username || '',
      displayName: fullName || u.username || 'CryptoBum',
    };
  }

  haptic(kind: 'success' | 'error' | 'warning' | 'light' | 'medium' | 'heavy' | 'selection' = 'light') {
    const tg = getTg();
    let triggeredInTg = false;
    if (tg?.HapticFeedback && isVersionAtLeast(tg, '6.1')) {
      try {
        if (kind === 'light' || kind === 'medium' || kind === 'heavy') {
          tg.HapticFeedback.impactOccurred(kind);
          triggeredInTg = true;
        } else if (kind === 'selection') {
          tg.HapticFeedback.selectionChanged?.();
          triggeredInTg = true;
        } else {
          tg.HapticFeedback.notificationOccurred(kind);
          triggeredInTg = true;
        }
      } catch {
        // Fall back to navigator.vibrate
      }
    }
    if (!triggeredInTg && typeof window !== 'undefined' && 'navigator' in window && typeof navigator.vibrate === 'function') {
      try {
        if (kind === 'light' || kind === 'selection') {
          navigator.vibrate(10);
        } else if (kind === 'medium') {
          navigator.vibrate(22);
        } else if (kind === 'heavy') {
          navigator.vibrate(40);
        } else if (kind === 'success') {
          navigator.vibrate([15, 35, 20]);
        } else if (kind === 'error' || kind === 'warning') {
          navigator.vibrate([25, 45, 25]);
        }
      } catch {
        // Ignore unsupported vibration
      }
    }
  }

  private lastCloudSaveAtMs = 0;
  private cloudSaveTimer: number | null = null;
  private pendingCloudSave: { key: string; valueStr: string } | null = null;
  private cloudWriteToken = 0;

  private writeCloudNow(key: string, valueStr: string) {
    const tg = getTg();
    if (!this.isActive() || !isVersionAtLeast(tg, '6.9') || !tg?.CloudStorage?.setItem) return;
    try {
      const chunkSize = 3800;
      const chunks: string[] = [];
      for (let i = 0; i < valueStr.length; i += chunkSize) {
        chunks.push(valueStr.slice(i, i + chunkSize));
      }
      // Telegram CloudStorage supports up to 1024 keys x 4096 bytes; 12 chunks (~45.6 KB) fits full saves safely.
      if (chunks.length === 0 || chunks.length > 12) return;
      const writeTs = Date.now();
      this.lastCloudSaveAtMs = writeTs;
      const token = ++this.cloudWriteToken;
      let remaining = chunks.length;
      let failed = false;
      // Write payload chunks FIRST and commit _meta ONLY AFTER all chunks finish cleanly.
      chunks.forEach((chunk, idx) => {
        tg.CloudStorage?.setItem(`${key}_${idx}`, chunk, (err) => {
          if (failed || token !== this.cloudWriteToken) return;
          if (err) {
            failed = true;
            return;
          }
          remaining -= 1;
          if (remaining === 0) {
            try {
              tg.CloudStorage?.setItem(
                `${key}_meta`,
                JSON.stringify({ n: chunks.length, ts: writeTs })
              );
            } catch {
              // Ignore
            }
          }
        });
      });
    } catch {
      // Ignore
    }
  }

  saveCloud(key: string, valueStr: string, immediate = false) {
    const tg = getTg();
    if (!this.isActive() || !isVersionAtLeast(tg, '6.9') || !tg?.CloudStorage?.setItem) return;
    const now = Date.now();
    const minIntervalMs = 8000;
    if (immediate || now - this.lastCloudSaveAtMs >= minIntervalMs) {
      if (this.cloudSaveTimer != null) {
        window.clearTimeout(this.cloudSaveTimer);
        this.cloudSaveTimer = null;
      }
      this.pendingCloudSave = null;
      this.writeCloudNow(key, valueStr);
      return;
    }
    this.pendingCloudSave = { key, valueStr };
    if (this.cloudSaveTimer != null) return;
    const delay = Math.max(250, minIntervalMs - (now - this.lastCloudSaveAtMs));
    this.cloudSaveTimer = window.setTimeout(() => {
      this.cloudSaveTimer = null;
      const next = this.pendingCloudSave;
      this.pendingCloudSave = null;
      if (next) this.writeCloudNow(next.key, next.valueStr);
    }, delay);
  }

  loadCloud(key: string, timeoutMs = 3500): Promise<string | null> {
    return new Promise((resolve) => {
      const tg = getTg();
      if (!this.isActive() || !isVersionAtLeast(tg, '6.9') || !tg?.CloudStorage?.getItem) {
        resolve(null);
        return;
      }
      let settled = false;
      const done = (val: string | null) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        resolve(val);
      };
      const timer = window.setTimeout(() => done(null), timeoutMs);
      try {
        tg.CloudStorage.getItem(`${key}_meta`, (err, metaRaw) => {
          if (err || !metaRaw) {
            done(null);
            return;
          }
          try {
            const meta = JSON.parse(metaRaw) as { n?: number };
            const total = Math.min(12, Math.max(0, Number(meta.n || 0)));
            if (!total) {
              done(null);
              return;
            }
            const parts: string[] = new Array(total).fill('');
            let loaded = 0;
            for (let i = 0; i < total; i++) {
              tg.CloudStorage?.getItem(`${key}_${i}`, (partErr, partVal) => {
                if (!partErr && typeof partVal === 'string') {
                  parts[i] = partVal;
                }
                loaded += 1;
                if (loaded === total) {
                  const joined = parts.join('');
                  done(joined.length > 0 ? joined : null);
                }
              });
            }
          } catch {
            done(null);
          }
        });
      } catch {
        done(null);
      }
    });
  }

  setCloudValue(key: string, value: string): void {
    const tg = getTg();
    if (!this.isActive() || !isVersionAtLeast(tg, '6.9') || !tg?.CloudStorage?.setItem) return;
    try {
      tg.CloudStorage.setItem(key, value);
    } catch {
      // Ignore
    }
  }

  getCloudValue(key: string, timeoutMs = 700): Promise<string | null> {
    return new Promise((resolve) => {
      const tg = getTg();
      if (!this.isActive() || !isVersionAtLeast(tg, '6.9') || !tg?.CloudStorage?.getItem) {
        resolve(null);
        return;
      }
      let settled = false;
      const done = (val: string | null) => {
        if (settled) return;
        settled = true;
        resolve(val);
      };
      const timer = window.setTimeout(() => done(null), timeoutMs);
      try {
        tg.CloudStorage.getItem(key, (err, val) => {
          window.clearTimeout(timer);
          if (err || typeof val !== 'string' || !val) {
            done(null);
            return;
          }
          done(val);
        });
      } catch {
        window.clearTimeout(timer);
        done(null);
      }
    });
  }

  async shareResult(text: string, customUrl?: string): Promise<'telegram' | 'copied'> {
    const tg = getTg();
    const embeddedUrlMatch = text.match(/https:\/\/(?:t\.me|cryptohobo\.ru)\/[^\s]+/i);
    const extractedUrl = embeddedUrlMatch ? embeddedUrlMatch[0].replace(/[),.;!?]+$/, '') : '';
    const shareTargetUrl =
      (customUrl || '').trim() ||
      extractedUrl ||
      buildTelegramMiniAppLink();

    // Remove duplicated URL from caption when passing it separately in `url=` for Telegram share sheet
    const cleanTextForTg = extractedUrl
      ? text
          .replace(extractedUrl, '')
          .replace(/\n{3,}/g, '\n\n')
          .trim()
      : text.trim();

    if (this.isActive() && tg?.openTelegramLink) {
      try {
        const shareUrl = `https://t.me/share/url?url=${encodeURIComponent(shareTargetUrl)}&text=${encodeURIComponent(cleanTextForTg)}`;
        tg.openTelegramLink(shareUrl);
        this.haptic('success');
        return 'telegram';
      } catch {
        // Fallback below
      }
    }
    const fullText = extractedUrl || !shareTargetUrl ? text : `${text}\n${shareTargetUrl}`;
    try {
      if (navigator.share) {
        await navigator.share({ text: fullText });
        return 'telegram';
      }
    } catch {
      // User cancelled or unsupported — try clipboard
    }
    try {
      await navigator.clipboard?.writeText(fullText);
    } catch {
      // Ignore clipboard failure
    }
    return 'copied';
  }

  /**
   * Sends a native Telegram Mini App prepared photo card (Bot API 8.0 `shareMessage`)
   * with a clean JPEG image and clickable inline button — no duplicate URL or stub preview!
   */
  async sharePreparedCard(params: {
    imageBlob: Blob | null;
    caption: string;
    buttonText: string;
    startParam: string;
  }): Promise<'shared' | 'aborted' | 'unsupported'> {
    const tg = getTg();
    if (
      !this.isActive() ||
      !tg?.shareMessage ||
      !isVersionAtLeast(tg, '8.0') ||
      !params.imageBlob
    ) {
      return 'unsupported';
    }
    try {
      const { prepareTelegramShareCard } = await import('./api/socialApi');
      const dataUrl = await new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
        reader.onerror = () => resolve('');
        reader.readAsDataURL(params.imageBlob!);
      });
      if (!dataUrl) return 'unsupported';
      const prep = await prepareTelegramShareCard({
        imageBase64: dataUrl,
        caption: params.caption,
        buttonText: params.buttonText,
        startParam: params.startParam,
      });
      if (!prep?.ok || !prep.preparedMessageId) {
        return 'unsupported';
      }
      return await new Promise<'shared' | 'aborted' | 'unsupported'>((resolve) => {
        let settled = false;
        const finish = (status: 'shared' | 'aborted' | 'unsupported') => {
          if (settled) return;
          settled = true;
          resolve(status);
        };
        const timer = window.setTimeout(() => finish('aborted'), 90_000);
        try {
          tg.shareMessage!(prep.preparedMessageId!, (sent) => {
            window.clearTimeout(timer);
            if (sent) this.haptic('success');
            finish(sent ? 'shared' : 'aborted');
          });
        } catch {
          window.clearTimeout(timer);
          finish('unsupported');
        }
      });
    } catch {
      return 'unsupported';
    }
  }

  /** Открывает нативный платёжный экран Telegram Stars (XTR). */
  openInvoice(url: string): Promise<'paid' | 'cancelled' | 'failed' | 'pending' | 'unsupported'> {
    return new Promise((resolve) => {
      const tg = getTg();
      if (!this.isActive() || !tg?.openInvoice || !isVersionAtLeast(tg, '6.1')) {
        resolve('unsupported');
        return;
      }
      try {
        tg.openInvoice(url, (status) => {
          if (status === 'paid') this.haptic('success');
          else if (status === 'failed') this.haptic('error');
          resolve(status);
        });
      } catch {
        resolve('failed');
      }
    });
  }
}

export function buildTelegramMiniAppLink(startParam?: string): string {
  const botUsername =
    String(import.meta.env?.VITE_TELEGRAM_BOT_USERNAME || 'CryptoGameLifebot')
      .trim()
      .replace(/^@+/, '') || 'CryptoGameLifebot';
  const shortName = String(import.meta.env?.VITE_TELEGRAM_APP_SHORT_NAME || '')
    .trim()
    .replace(/^\/+|\/+$/g, '');
  const base = shortName
    ? `https://t.me/${encodeURIComponent(botUsername)}/${encodeURIComponent(shortName)}`
    : `https://t.me/${encodeURIComponent(botUsername)}`;
  const cleanParam = String(startParam || '').trim();
  return cleanParam ? `${base}?startapp=${encodeURIComponent(cleanParam)}` : base;
}

export const telegram = new TelegramMiniAppBridge();
