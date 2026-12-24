import { hasSession } from './api/transport';
import {
  ackPendingNotifications,
  fetchPendingNotifications,
  registerPushDeviceToken,
  unregisterPushDeviceToken,
} from './api/socialApi';
import { isNativeApp } from './appUpdate';
import { reportClientError } from './errorReporter';

const CHANNEL_GAMEPLAY = 'gameplay_alerts';
const CHANNEL_REMINDERS = 'game_reminders';
const REMINDER_ID_FIRST = 9101;
const REMINDER_ID_SECOND = 9102;
const DEVICE_TOKEN_STORAGE_KEY = 'cryptobomzh_fcm_token_v1';
// Native @capacitor/push-notifications calls FirebaseMessaging.getInstance() which throws a fatal
// Java IllegalStateException on Android if google-services.json was not bundled into the APK.
// Only enable FCM registration when the APK build actually included google-services.json.
const FCM_PUSH_ENABLED = import.meta.env.VITE_FCM_PUSH_ENABLED === '1';

const REMINDER_DELAY_FIRST_MS = 22 * 3600_000; // 22 hours after leaving (never fires same evening after morning session)
const REMINDER_DELAY_SECOND_MS = 48 * 3600_000; // 48 hours after leaving

function getLocalDateKeyForReminder(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function shiftOutOfQuietHours(targetMs: number): Date {
  const dt = new Date(targetMs);
  const hour = dt.getHours();
  if (hour >= 23) {
    dt.setDate(dt.getDate() + 1);
    dt.setHours(9, 30, 0, 0);
  } else if (hour < 9) {
    dt.setHours(9, 30, 0, 0);
  }
  return dt;
}

export function buildComebackReminderCopy(params: {
  lang: 'ru' | 'en';
  fireAt: Date;
  lastStreakClaimDate?: string | null;
  focus?: number;
  slot: 1 | 2;
}): { title: string; body: string } {
  const en = params.lang === 'en';
  const fireDateKey = getLocalDateKeyForReminder(params.fireAt);
  const dailyBonusAvailable =
    !params.lastStreakClaimDate || params.lastStreakClaimDate < fireDateKey;
  const energyLowWhenLeft = typeof params.focus === 'number' && Number.isFinite(params.focus) && params.focus < 75;

  if (params.slot === 1) {
    if (dailyBonusAvailable) {
      return en
        ? {
            title: 'CryptoHobo market is moving',
            body: 'Check coin prices, P2P offers, and claim your new daily bonus.',
          }
        : {
            title: 'Рынок CryptoHobo движется',
            body: 'Проверь курсы монет, P2P-сделки и забери новый ежедневный бонус.',
          };
    }
    if (energyLowWhenLeft) {
      return en
        ? {
            title: 'Energy restored',
            body: 'Good time for fresh trades or checking in with your clan.',
          }
        : {
            title: 'Энергия восстановлена',
            body: 'Время для новых сделок на бирже или заглянуть в клан.',
          };
    }
    return en
      ? {
          title: 'CryptoHobo market is moving',
          body: 'Check coin prices, open positions, and active P2P offers.',
        }
      : {
          title: 'Рынок CryptoHobo движется',
          body: 'Проверь курсы монет, открытые позиции и активные P2P-сделки.',
        };
  }

  return en
    ? {
        title: 'Portfolio is waiting',
        body: dailyBonusAvailable
          ? 'Check your positions, season rank, and daily reward.'
          : 'Check open positions and the season leaderboard.',
      }
    : {
        title: 'Портфель ждёт тебя',
        body: dailyBonusAvailable
          ? 'Проверь позиции, место в рейтинге сезона и ежедневную награду.'
          : 'Проверь позиции и место в рейтинге сезона.',
      };
}

function compactShadeText(raw: string, maxLen: number): string {
  const cleaned = String(raw || '')
    .replace(/\p{Extended_Pictographic}/gu, '')
    .replace(/[\uFE0F\u200D\u20E3]/g, '')
    .replace(/━+/g, ' ')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s*\|\s*/g, ' · ')
    .replace(/\s*·\s*(?:·\s*)+/g, ' · ')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s·:;,\-–—]+|[\s·:;,\-–—]+$/g, '')
    .trim();
  if (cleaned.length <= maxLen) return cleaned;
  const sliced = cleaned.slice(0, Math.max(1, maxLen - 1));
  const lastSpace = sliced.lastIndexOf(' ');
  const trimmed = lastSpace >= Math.floor(maxLen * 0.55) ? sliced.slice(0, lastSpace) : sliced;
  return `${trimmed.replace(/[\s·:;,\-–—]+$/g, '').trim()}…`;
}

let channelsReady = false;
let permissionChecked = false;
let permissionGranted = false;
let pushListenersBound = false;
let lastRegisteredToken = '';
let pollingTimer: number | null = null;
let appStateListenerHandle: { remove: () => Promise<void> } | null = null;
let pollInFlight = false;

let activeConfig: {
  enabled: boolean;
  lang: 'ru' | 'en';
  authenticated: boolean;
  lastStreakClaimDate: string | null;
  focus: number;
} = {
  enabled: true,
  lang: 'ru',
  authenticated: false,
  lastStreakClaimDate: null,
  focus: 100,
};

export function updateApkNotificationStateSnapshot(snapshot: {
  lastStreakClaimDate?: string | null;
  focus?: number;
}): void {
  if (snapshot.lastStreakClaimDate !== undefined) {
    activeConfig.lastStreakClaimDate = snapshot.lastStreakClaimDate || null;
  }
  if (typeof snapshot.focus === 'number' && Number.isFinite(snapshot.focus)) {
    activeConfig.focus = snapshot.focus;
  }
}

const deliveredLocalIds = new Set<number>();

async function getLocalNotifications() {
  // Never return a Capacitor plugin Proxy directly from an async function:
  // JS Promise resolution probes `.then`, which triggers "LocalNotifications.then() is not implemented on android".
  const { LocalNotifications } = await import('@capacitor/local-notifications');
  return { LocalNotifications };
}

async function ensureChannelsAndPermissions(): Promise<boolean> {
  if (!isNativeApp()) return false;
  const { LocalNotifications } = await getLocalNotifications();
  if (!channelsReady) {
    try {
      await LocalNotifications.createChannel({
        id: CHANNEL_GAMEPLAY,
        name:
          activeConfig.lang === 'en'
            ? 'Tournaments, P2P, Messages & Clan'
            : 'Турниры, P2P, сообщения и клан',
        description:
          activeConfig.lang === 'en'
            ? 'Important account alerts for tournament results, P2P deals, direct messages, and clan invites'
            : 'Важные уведомления об итогах турниров, P2P-сделках, личных сообщениях и приглашениях в клан',
        importance: 4,
        visibility: 1,
        vibration: true,
      });
      await LocalNotifications.createChannel({
        id: CHANNEL_REMINDERS,
        name: activeConfig.lang === 'en' ? 'Game Reminders' : 'Напоминания об игре',
        description:
          activeConfig.lang === 'en'
            ? 'Occasional gentle reminders to check the market'
            : 'Редкие ненавязчивые напоминания о рынке и бонусах',
        importance: 3,
        visibility: 1,
        vibration: false,
      });
      channelsReady = true;
    } catch {
      // ignore on unsupported platforms
    }
  }

  if (!permissionChecked) {
    permissionChecked = true;
    try {
      const current = await LocalNotifications.checkPermissions();
      if (current.display === 'granted') {
        permissionGranted = true;
      } else {
        const req = await LocalNotifications.requestPermissions();
        permissionGranted = req.display === 'granted';
      }
    } catch {
      permissionGranted = false;
    }
  }

  return permissionGranted;
}

async function cancelComebackReminders(): Promise<void> {
  if (!isNativeApp()) return;
  try {
    const { LocalNotifications } = await getLocalNotifications();
    await LocalNotifications.cancel({
      notifications: [{ id: REMINDER_ID_FIRST }, { id: REMINDER_ID_SECOND }],
    });
  } catch {
    // ignore
  }
}

export async function rescheduleComebackReminders(): Promise<void> {
  if (!isNativeApp()) return;
  await cancelComebackReminders();
  if (!activeConfig.enabled) return;
  const ok = await ensureChannelsAndPermissions();
  if (!ok) return;

  const nowMs = Date.now();
  const firstAt = shiftOutOfQuietHours(nowMs + REMINDER_DELAY_FIRST_MS);
  const secondAt = shiftOutOfQuietHours(nowMs + REMINDER_DELAY_SECOND_MS);

  const first = buildComebackReminderCopy({
    lang: activeConfig.lang,
    fireAt: firstAt,
    lastStreakClaimDate: activeConfig.lastStreakClaimDate,
    focus: activeConfig.focus,
    slot: 1,
  });
  const second = buildComebackReminderCopy({
    lang: activeConfig.lang,
    fireAt: secondAt,
    lastStreakClaimDate: activeConfig.lastStreakClaimDate,
    focus: activeConfig.focus,
    slot: 2,
  });

  try {
    const { LocalNotifications } = await getLocalNotifications();
    await LocalNotifications.schedule({
      notifications: [
        {
          id: REMINDER_ID_FIRST,
          title: first.title,
          body: first.body,
          channelId: CHANNEL_REMINDERS,
          schedule: { at: firstAt, allowWhileIdle: true },
          autoCancel: true,
        },
        {
          id: REMINDER_ID_SECOND,
          title: second.title,
          body: second.body,
          channelId: CHANNEL_REMINDERS,
          schedule: { at: secondAt, allowWhileIdle: true },
          autoCancel: true,
        },
      ],
    });
  } catch {
    // ignore reminder scheduling failures
  }
}

async function setupNativeFcmPush(): Promise<void> {
  if (!FCM_PUSH_ENABLED) return;
  if (!isNativeApp() || !activeConfig.authenticated || !activeConfig.enabled) return;

  const [{ PushNotifications }, { LocalNotifications }] = await Promise.all([
    import('@capacitor/push-notifications'),
    getLocalNotifications(),
  ]);

  if (!pushListenersBound) {
    pushListenersBound = true;
    try {
      await PushNotifications.addListener('registration', (tok) => {
        const value = String(tok?.value || '').trim();
        if (!value) return;
        lastRegisteredToken = value;
        try {
          localStorage.setItem(DEVICE_TOKEN_STORAGE_KEY, value);
        } catch {
          // ignore
        }
        if (hasSession()) {
          void registerPushDeviceToken(value, 'android').then((ok) => {
            if (!ok) {
              reportClientError('FCM device-token POST failed', { source: 'fcm_token_sync' });
            }
          });
        }
      });

      await PushNotifications.addListener('pushNotificationReceived', (notification) => {
        if (!activeConfig.enabled) return;
        const data =
          notification.data && typeof notification.data === 'object'
            ? (notification.data as Record<string, unknown>)
            : {};
        const title = compactShadeText(String(notification.title || data.title || 'CryptoHobo'), 42) || 'CryptoHobo';
        const body = compactShadeText(String(notification.body || data.body || ''), 115);
        if (!body) return;
        const notifId = 20_000 + (Math.floor(Date.now() / 100) % 70_000);
        void LocalNotifications.schedule({
          notifications: [
            {
              id: notifId,
              title,
              body,
              channelId: CHANNEL_GAMEPLAY,
              autoCancel: true,
            },
          ],
        }).catch(() => null);
      });

      await PushNotifications.addListener('pushNotificationActionPerformed', () => {
        if (!activeConfig.enabled || !activeConfig.authenticated) return;
        void pollServerNotificationsNow();
      });

      await PushNotifications.addListener('registrationError', (err) => {
        const msg =
          typeof err?.error === 'string' && err.error.trim()
            ? err.error.trim()
            : 'unknown_registration_error';
        reportClientError(`FCM registrationError: ${msg}`, { source: 'fcm_registration' });
      });
    } catch (err) {
      reportClientError(err, { source: 'fcm_listeners' });
    }
  }

  try {
    const perm = await PushNotifications.checkPermissions();
    const granted =
      perm.receive === 'granted' ||
      (perm.receive !== 'denied' &&
        (await PushNotifications.requestPermissions()).receive === 'granted');
    if (granted) {
      await PushNotifications.register();
    } else {
      reportClientError(`FCM permission status: ${perm.receive}`, { source: 'fcm_permission' });
    }
  } catch (err) {
    reportClientError(err, { source: 'fcm_register' });
  }

  // Re-sync cached token if already obtained earlier in this session
  const cached =
    lastRegisteredToken ||
    (() => {
      try {
        return localStorage.getItem(DEVICE_TOKEN_STORAGE_KEY) || '';
      } catch {
        return '';
      }
    })();
  if (cached && hasSession()) {
    lastRegisteredToken = cached;
    void registerPushDeviceToken(cached, 'android');
  }
}

export async function pollServerNotificationsNow(): Promise<void> {
  if (!isNativeApp() || !activeConfig.enabled || !activeConfig.authenticated || !hasSession()) return;
  if (pollInFlight) return;
  pollInFlight = true;
  try {
    const items = await fetchPendingNotifications();
    if (items.length === 0) return;
    const permOk = await ensureChannelsAndPermissions();
    const { LocalNotifications } = await getLocalNotifications();
    const ackIds: number[] = [];

    for (const item of items) {
      ackIds.push(item.id);
      if (!permOk || deliveredLocalIds.has(item.id)) continue;
      deliveredLocalIds.add(item.id);
      if (deliveredLocalIds.size > 200) {
        const first = deliveredLocalIds.values().next().value;
        if (typeof first === 'number') deliveredLocalIds.delete(first);
      }
      const localId = 100_000 + (item.id % 800_000);
      const compactTitle = compactShadeText(item.title || 'CryptoHobo', 42) || 'CryptoHobo';
      const compactBody = compactShadeText(item.body, 115);
      if (!compactBody) continue;
      await LocalNotifications.schedule({
        notifications: [
          {
            id: localId,
            title: compactTitle,
            body: compactBody,
            channelId: CHANNEL_GAMEPLAY,
            autoCancel: true,
          },
        ],
      }).catch(() => null);
    }

    if (ackIds.length > 0) {
      await ackPendingNotifications(ackIds);
    }
  } finally {
    pollInFlight = false;
  }
}

export async function syncApkNotificationsLifecycle(params: {
  enabled: boolean;
  lang: 'ru' | 'en';
  authenticated: boolean;
  lastStreakClaimDate?: string | null;
  focus?: number;
}): Promise<void> {
  activeConfig = {
    ...activeConfig,
    enabled: params.enabled,
    lang: params.lang,
    authenticated: params.authenticated,
    ...(params.lastStreakClaimDate !== undefined
      ? { lastStreakClaimDate: params.lastStreakClaimDate || null }
      : {}),
    ...(typeof params.focus === 'number' && Number.isFinite(params.focus)
      ? { focus: params.focus }
      : {}),
  };
  if (!isNativeApp()) return;

  try {
    if (params.enabled) {
      await ensureChannelsAndPermissions();
    }
    await rescheduleComebackReminders();
  } catch {
    // Never block FCM push registration if local notification setup fails on a device
  }

  if (!appStateListenerHandle) {
    try {
      const { App: CapApp } = await import('@capacitor/app');
      appStateListenerHandle = await CapApp.addListener('appStateChange', ({ isActive }) => {
        if (isActive) {
          void rescheduleComebackReminders();
          void pollServerNotificationsNow();
        } else {
          void rescheduleComebackReminders();
        }
      });
    } catch {
      // ignore
    }
  }

  if (!params.enabled) {
    if (pollingTimer !== null) {
      window.clearInterval(pollingTimer);
      pollingTimer = null;
    }
    return;
  }

  if (params.authenticated && hasSession()) {
    await setupNativeFcmPush();
    void pollServerNotificationsNow();
    if (pollingTimer === null) {
      pollingTimer = window.setInterval(() => {
        void pollServerNotificationsNow();
      }, 25_000);
    }
  } else if (pollingTimer !== null) {
    window.clearInterval(pollingTimer);
    pollingTimer = null;
  }
}

export async function unregisterApkPushOnSignOut(): Promise<void> {
  if (!isNativeApp()) return;
  if (pollingTimer !== null) {
    window.clearInterval(pollingTimer);
    pollingTimer = null;
  }
  const tok =
    lastRegisteredToken ||
    (() => {
      try {
        return localStorage.getItem(DEVICE_TOKEN_STORAGE_KEY) || '';
      } catch {
        return '';
      }
    })();
  if (hasSession()) {
    await unregisterPushDeviceToken(tok || undefined).catch(() => false);
  }
}
