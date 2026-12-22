import {
  apiFetch,
  buildApiEndpoint,
  clearSession,
  EU_SERVER_URLS,
  fetchWithFailoverTimeout,
  getActiveServerBaseUrl,
  getSessionStorageKey,
  normalizeRemoteSave,
  readPersistedSession,
  RU_SERVER_URL,
  sessionState,
  setActiveEuUrlIndex,
  withDefaultSignal,
  writePersistedSession,
  type OfflineFuturesCloseNotice,
  type OfflineLimitFillNotice,
  type PersistedSessionData,
  type RemoteSave,
  type ServerRegion,
} from './transport';

function parseOfflineLimitFills(raw: unknown): OfflineLimitFillNotice[] {
  if (!Array.isArray(raw)) return [];
  const out: OfflineLimitFillNotice[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const o = item as Record<string, unknown>;
    const side = o.side === 'buy' || o.side === 'sell' ? o.side : null;
    if (!side || typeof o.coinId !== 'string') continue;
    out.push({
      orderId: typeof o.orderId === 'string' ? o.orderId : '',
      coinId: o.coinId as OfflineLimitFillNotice['coinId'],
      side,
      qty: Number(o.qty) || 0,
      effectivePrice: Number(o.effectivePrice ?? o.fillPrice) || 0,
      pnlUsd: typeof o.pnlUsd === 'number' && Number.isFinite(o.pnlUsd) ? o.pnlUsd : null,
      ...(typeof o.targetPrice === 'number' && Number.isFinite(o.targetPrice) && o.targetPrice > 0
        ? { targetPrice: o.targetPrice }
        : {}),
      ...(typeof o.fillPrice === 'number' && Number.isFinite(o.fillPrice) && o.fillPrice > 0
        ? { fillPrice: o.fillPrice }
        : {}),
      ...(typeof o.feeRate === 'number' && Number.isFinite(o.feeRate) && o.feeRate >= 0
        ? { feeRate: o.feeRate }
        : {}),
      ...(typeof o.feeUsd === 'number' && Number.isFinite(o.feeUsd) && o.feeUsd >= 0
        ? { feeUsd: o.feeUsd }
        : {}),
      ...(typeof o.isMarketable === 'boolean' ? { isMarketable: o.isMarketable } : {}),
      ...(typeof o.totalUsd === 'number' && Number.isFinite(o.totalUsd) && o.totalUsd >= 0
        ? { totalUsd: o.totalUsd }
        : {}),
    });
  }
  return out;
}

function parseOfflineFuturesClose(raw: unknown): OfflineFuturesCloseNotice | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  const side = o.side === 'long' || o.side === 'short' ? o.side : null;
  const reasonCode =
    o.reasonCode === 'liq' || o.reasonCode === 'tp' || o.reasonCode === 'sl'
      ? o.reasonCode
      : null;
  if (!side || !reasonCode || typeof o.coinId !== 'string') return null;
  return {
    coinId: o.coinId as OfflineFuturesCloseNotice['coinId'],
    side,
    leverage: Number(o.leverage) || 2,
    closePrice: Number(o.closePrice) || 0,
    reasonCode,
    closeReason: typeof o.closeReason === 'string' ? o.closeReason : reasonCode.toUpperCase(),
    pnlUsd: Number(o.pnlUsd) || 0,
  };
}

/** Обмен initData на сессию. Без initData (обычный браузер) сервер выдаёт dev-сессию. */
export async function auth(initData: string, displayName?: string, startParam?: string): Promise<boolean> {
  const body: Record<string, unknown> = {};
  if (initData) {
    body.initData = initData;
  } else {
    body.devUser = { id: 1, username: 'dev_player', displayName: displayName || 'Тестовый Бомж' };
  }
  if (startParam && startParam.trim()) {
    body.startParam = startParam.trim().slice(0, 80);
  }
  try {
    const rawRes = await apiFetch('/auth', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });
    const res = (await rawRes.json().catch(() => null)) as Record<string, unknown> | null;
    if (rawRes.status === 403 && res?.error === 'account_banned') {
      sessionState.syncViolationHandler?.({
        error: 'account_banned',
        reason: typeof res.reason === 'string' ? res.reason : 'integrity_violation',
        banned: true,
      });
      return false;
    }
    if (!rawRes.ok || !res?.token) return false;
    sessionState.token = String(res.token);
    sessionState.serverMode = (res.mode as 'dev' | 'prod') ?? null;
    const u = res.user as { id?: unknown; displayName?: unknown; email?: unknown } | undefined;
    const uid = Number(u?.id);
    sessionState.authUserId = Number.isSafeInteger(uid) && uid > 0 ? uid : null;
    sessionState.authDisplayName = typeof u?.displayName === 'string' && u.displayName ? u.displayName : null;
    sessionState.authEmail = typeof u?.email === 'string' && u.email ? u.email : null;
    sessionState.authProvider = 'telegram';
    sessionState.authNicknameChangesLeft =
      typeof res.nicknameChangesLeft === 'number'
        ? Math.max(0, Math.min(1, Math.trunc(res.nicknameChangesLeft)))
        : typeof res.nicknameChanges === 'number'
          ? Math.max(0, 1 - Math.trunc(res.nicknameChanges))
          : 1;
    sessionState.authIsNewAccount = Boolean(res.isNewAccount);
    sessionState.authIsAdmin = Boolean(res.isAdmin);
    sessionState.initialAuthSave = normalizeRemoteSave(res.save);
    sessionState.initialOfflineLimitFills = parseOfflineLimitFills(res.offlineLimitFills);
    sessionState.initialOfflineFuturesClose = parseOfflineFuturesClose(res.offlineFuturesClose);
    if (typeof res.referralCode === 'string' && res.referralCode) {
      sessionState.serverReferralCode = res.referralCode;
    }
    writePersistedSession(sessionState.activeServerRegion);
    return true;
  } catch {
    return false;
  }
}

export interface WebAuthResult {
  ok: boolean;
  error?: string;
  reason?: string;
}

function applyWebAuthResponse(
  res: Record<string, unknown>,
  provider: 'telegram' | 'google' | 'email' = 'email'
): boolean {
  if (!res.token) return false;
  sessionState.token = String(res.token);
  sessionState.serverMode = (res.mode as 'dev' | 'prod') ?? null;
  const u = res.user as { id?: unknown; displayName?: unknown; email?: unknown } | undefined;
  const uid = Number(u?.id);
  sessionState.authUserId = Number.isSafeInteger(uid) && uid > 0 ? uid : null;
  sessionState.authDisplayName = typeof u?.displayName === 'string' && u.displayName ? u.displayName : null;
  sessionState.authEmail = typeof u?.email === 'string' && u.email ? u.email : null;
  sessionState.authProvider = provider;
  sessionState.authNicknameChangesLeft =
    typeof res.nicknameChangesLeft === 'number'
      ? Math.max(0, Math.min(1, Math.trunc(res.nicknameChangesLeft)))
      : typeof res.nicknameChanges === 'number'
        ? Math.max(0, 1 - Math.trunc(res.nicknameChanges))
        : 1;
  sessionState.authIsNewAccount = Boolean(res.isNewAccount);
  sessionState.authIsAdmin = Boolean(res.isAdmin);
  sessionState.initialAuthSave = normalizeRemoteSave(res.save);
  sessionState.initialOfflineLimitFills = parseOfflineLimitFills(res.offlineLimitFills);
  sessionState.initialOfflineFuturesClose = parseOfflineFuturesClose(res.offlineFuturesClose);
  if (typeof res.referralCode === 'string' && res.referralCode) {
    sessionState.serverReferralCode = res.referralCode;
  }
  writePersistedSession(sessionState.activeServerRegion);
  return true;
}

export interface SendEmailCodeResult {
  ok: boolean;
  cooldownSec?: number;
  retryAfterSec?: number;
  devCode?: string;
  error?: string;
}

export async function sendWebRegisterCode(params: {
  email: string;
  lang: 'ru' | 'en';
}): Promise<SendEmailCodeResult> {
  try {
    const rawRes = await apiFetch('/auth/send-code', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        email: params.email,
        lang: params.lang,
      }),
    });
    const res = (await rawRes.json().catch(() => null)) as Record<string, unknown> | null;
    if (!rawRes.ok || !res?.ok) {
      return {
        ok: false,
        error: typeof res?.error === 'string' ? res.error : 'email_send_failed',
        retryAfterSec: typeof res?.retryAfterSec === 'number' ? res.retryAfterSec : undefined,
      };
    }
    return {
      ok: true,
      cooldownSec: typeof res.cooldownSec === 'number' ? res.cooldownSec : 60,
      devCode: typeof res.devCode === 'string' ? res.devCode : undefined,
    };
  } catch {
    return { ok: false, error: 'network_error' };
  }
}

export async function registerWebAccount(params: {
  email: string;
  password: string;
  code: string;
  displayName?: string;
  startParam?: string;
}): Promise<WebAuthResult> {
  try {
    const rawRes = await apiFetch('/auth/register', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        email: params.email,
        password: params.password,
        code: params.code,
        displayName: params.displayName || '',
        startParam: params.startParam || '',
      }),
    });
    const res = (await rawRes.json().catch(() => null)) as Record<string, unknown> | null;
    if (!rawRes.ok || !res || !applyWebAuthResponse(res, 'email')) {
      return {
        ok: false,
        error: typeof res?.error === 'string' ? res.error : 'register_failed',
      };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'network_error' };
  }
}

export async function loginWebAccount(params: {
  identifier?: string;
  email?: string;
  password: string;
}): Promise<WebAuthResult> {
  try {
    const ident = (params.identifier ?? params.email ?? '').trim();
    const rawRes = await apiFetch('/auth/login', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        identifier: ident,
        email: ident,
        password: params.password,
      }),
    });
    const res = (await rawRes.json().catch(() => null)) as Record<string, unknown> | null;
    if (rawRes.status === 403 && res?.error === 'account_banned') {
      sessionState.syncViolationHandler?.({
        error: 'account_banned',
        reason: typeof res.reason === 'string' ? res.reason : 'integrity_violation',
        banned: true,
      });
      return {
        ok: false,
        error: 'account_banned',
        reason: typeof res.reason === 'string' ? res.reason : undefined,
      };
    }
    if (!rawRes.ok || !res || !applyWebAuthResponse(res, 'email')) {
      return {
        ok: false,
        error: typeof res?.error === 'string' ? res.error : 'login_failed',
      };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'network_error' };
  }
}

export interface TelegramLinkStartResult {
  ok: boolean;
  code?: string;
  botUrl?: string;
  error?: string;
}

export async function startTelegramLinkAuth(startParam?: string): Promise<TelegramLinkStartResult> {
  const expectedRegion = sessionState.activeServerRegion;
  const parseLinkPayload = (rawRes: Response, res: Record<string, unknown> | null): TelegramLinkStartResult => {
    if (!rawRes.ok || !res?.ok || typeof res.code !== 'string' || typeof res.botUrl !== 'string') {
      return {
        ok: false,
        error: typeof res?.error === 'string' ? res.error : 'tg_link_failed',
      };
    }
    return { ok: true, code: res.code, botUrl: res.botUrl };
  };

  try {
    const reqInit: RequestInit = {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ startParam: startParam || '' }),
    };
    const rawRes = await apiFetch('/auth/telegram-link/start', reqInit);
    const res = (await rawRes.json().catch(() => null)) as Record<string, unknown> | null;
    let parsed = parseLinkPayload(rawRes, res);
    if (!parsed.ok || !parsed.code) return parsed;

    // If EU mode ever received an `ru_` code (e.g. a fallback URL routed to Moscow VPS),
    // clear any pinned fallback preference and retry primary Supabase directly.
    if (expectedRegion === 'eu' && parsed.code.startsWith('ru_')) {
      setActiveEuUrlIndex(0);
      if ((EU_SERVER_URLS[0] || '')) {
        try {
          const directRes = await fetch(
            buildApiEndpoint((EU_SERVER_URLS[0] || ''), '/auth/telegram-link/start'),
            withDefaultSignal(reqInit)
          );
          const directJson = (await directRes.json().catch(() => null)) as Record<string, unknown> | null;
          parsed = parseLinkPayload(directRes, directJson);
          if (!parsed.ok || !parsed.code) return parsed;
        } catch {
          return { ok: false, error: 'eu_server_misrouted' };
        }
      }
      if (parsed.code.startsWith('ru_')) {
        return { ok: false, error: 'eu_server_misrouted' };
      }
    }

    if (expectedRegion === 'ru' && !parsed.code.startsWith('ru_')) {
      return { ok: false, error: 'ru_server_misrouted' };
    }

    return parsed;
  } catch {
    return { ok: false, error: 'network_error' };
  }
}

export interface TelegramLinkPollResult {
  ok: boolean;
  status: 'pending' | 'approved' | 'expired' | 'error';
  error?: string;
  reason?: string;
}

export async function pollTelegramLinkAuth(code: string): Promise<TelegramLinkPollResult> {
  if (sessionState.activeServerRegion === 'eu' && code.startsWith('ru_')) {
    return { ok: false, status: 'error', error: 'eu_server_misrouted' };
  }
  if (sessionState.activeServerRegion === 'ru' && !code.startsWith('ru_')) {
    return { ok: false, status: 'error', error: 'ru_server_misrouted' };
  }
  try {
    const rawRes = await apiFetch('/auth/telegram-link/poll', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ code }),
    });
    const res = (await rawRes.json().catch(() => null)) as Record<string, unknown> | null;
    if (rawRes.status === 403 && res?.error === 'account_banned') {
      sessionState.syncViolationHandler?.({
        error: 'account_banned',
        reason: typeof res.reason === 'string' ? res.reason : 'integrity_violation',
        banned: true,
      });
      return {
        ok: false,
        status: 'error',
        error: 'account_banned',
        reason: typeof res.reason === 'string' ? res.reason : undefined,
      };
    }
    const status = res?.status;
    if (status === 'approved' && res && applyWebAuthResponse(res, 'telegram')) {
      return { ok: true, status: 'approved' };
    }
    if (status === 'pending') return { ok: true, status: 'pending' };
    if (status === 'expired') return { ok: false, status: 'expired' };
    return {
      ok: false,
      status: 'error',
      error: typeof res?.error === 'string' ? res.error : 'poll_failed',
    };
  } catch {
    return { ok: false, status: 'error', error: 'network_error' };
  }
}

export type GoogleOAuthStatus = 'enabled' | 'disabled' | 'not_configured' | 'network_error';


export async function checkGoogleOAuthStatus(): Promise<GoogleOAuthStatus> {
  if (sessionState.activeServerRegion === 'ru') {
    if (!RU_SERVER_URL) return 'not_configured';
    try {
      const res = await fetch(
        buildApiEndpoint(RU_SERVER_URL, '/auth/providers'),
        withDefaultSignal(undefined, 6000)
      );
      if (!res.ok) return 'network_error';
      const data = (await res.json().catch(() => null)) as { google?: unknown } | null;
      return data?.google === true ? 'enabled' : 'disabled';
    } catch {
      return 'network_error';
    }
  }

  if (EU_SERVER_URLS.length === 0) return 'not_configured';
  const order =
    EU_SERVER_URLS.length > 1
      ? [sessionState.activeEuUrlIndex, (sessionState.activeEuUrlIndex + 1) % EU_SERVER_URLS.length]
      : [sessionState.activeEuUrlIndex];
  for (const idx of order) {
    const candidateBase = EU_SERVER_URLS[idx];
    try {
      const res = await fetchWithFailoverTimeout(
        buildApiEndpoint(candidateBase, '/auth/providers'),
        undefined,
        EU_SERVER_URLS.length > 1
      );
      if (!res.ok) continue;
      const data = (await res.json().catch(() => null)) as { google?: unknown } | null;
      if (!data || typeof data.google !== 'boolean') continue;
      setActiveEuUrlIndex(idx);
      return data.google === true ? 'enabled' : 'disabled';
    } catch {
      // Try fallback base URL if configured
    }
  }
  return 'network_error';
}

export async function isGoogleOAuthEnabled(): Promise<boolean> {
  return (await checkGoogleOAuthStatus()) === 'enabled';
}

export function buildGoogleOAuthUrl(redirectTo: string): string {
  const baseUrl = getActiveServerBaseUrl();
  if (!baseUrl) return '';
  return `${baseUrl}/api/auth/google/start?redirect_to=${encodeURIComponent(redirectTo)}`;
}

export interface ChangeNicknameResult {
  ok: boolean;
  displayName?: string;
  nicknameChangesLeft?: number;
  error?: string;
}

export async function changeAccountNickname(nickname: string): Promise<ChangeNicknameResult> {
  if (!sessionState.token) return { ok: false, error: 'unauthorized' };
  try {
    const rawRes = await apiFetch('/profile/nickname', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${sessionState.token}`,
      },
      body: JSON.stringify({ nickname }),
    });
    const res = (await rawRes.json().catch(() => null)) as Record<string, unknown> | null;
    if (rawRes.status === 409 && res?.error === 'nickname_limit_reached') {
      sessionState.authNicknameChangesLeft = 0;
      writePersistedSession(sessionState.activeServerRegion);
      return { ok: false, error: 'nickname_limit_reached', nicknameChangesLeft: 0 };
    }
    if (!rawRes.ok || !res?.ok || typeof res.displayName !== 'string') {
      return {
        ok: false,
        error: typeof res?.error === 'string' ? res.error : 'nickname_change_failed',
      };
    }
    sessionState.authDisplayName = res.displayName;
    sessionState.authNicknameChangesLeft = 0;
    writePersistedSession(sessionState.activeServerRegion);
    return {
      ok: true,
      displayName: res.displayName,
      nicknameChangesLeft: 0,
    };
  } catch {
    return { ok: false, error: 'network_error' };
  }
}

export async function loginWithGoogleAccessToken(
  accessToken: string,
  startParam?: string
): Promise<WebAuthResult> {
  try {
    const rawRes = await apiFetch('/auth/google', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        accessToken,
        startParam: startParam || '',
      }),
    });
    const res = (await rawRes.json().catch(() => null)) as Record<string, unknown> | null;
    if (rawRes.status === 403 && res?.error === 'account_banned') {
      sessionState.syncViolationHandler?.({
        error: 'account_banned',
        reason: typeof res.reason === 'string' ? res.reason : 'integrity_violation',
        banned: true,
      });
      return {
        ok: false,
        error: 'account_banned',
        reason: typeof res.reason === 'string' ? res.reason : undefined,
      };
    }
    if (!rawRes.ok || !res || !applyWebAuthResponse(res, 'google')) {
      return {
        ok: false,
        error: typeof res?.error === 'string' ? res.error : 'google_login_failed',
      };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'network_error' };
  }
}

export interface FetchSavedStateResult {
  ok: boolean;
  save: RemoteSave | null;
  authExpired?: boolean;
  offlineLimitFills?: OfflineLimitFillNotice[];
  offlineFuturesClose?: OfflineFuturesCloseNotice | null;
}

/** Reads the authenticated player's latest cloud save while distinguishing network errors from empty saves. */
export async function fetchSavedStateWithStatus(): Promise<FetchSavedStateResult> {
  if (!sessionState.token) return { ok: false, save: null };
  const retryDelaysMs = [0, 350, 900];
  for (let attempt = 0; attempt < retryDelaysMs.length; attempt++) {
    if (!sessionState.token) return { ok: false, save: null };
    if (retryDelaysMs[attempt] > 0) {
      await new Promise((r) => window.setTimeout(r, retryDelaysMs[attempt]));
      if (!sessionState.token) return { ok: false, save: null };
    }
    try {
      const rawRes = await apiFetch('/state', {
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${sessionState.token}`,
        },
      });
      if (rawRes.status === 401 || rawRes.status === 403) {
        clearSession(true);
        return { ok: false, save: null, authExpired: true };
      }
      if (!rawRes.ok) {
        if (attempt < retryDelaysMs.length - 1 && rawRes.status >= 500) continue;
        return { ok: false, save: null };
      }
      const res = (await rawRes.json().catch(() => null)) as {
        save?: unknown;
        offlineLimitFills?: unknown;
        offlineFuturesClose?: unknown;
      } | null;
      if (!res || typeof res !== 'object') return { ok: false, save: null };
      const parsedFills = parseOfflineLimitFills(res.offlineLimitFills);
      const parsedFutures = parseOfflineFuturesClose(res.offlineFuturesClose);
      return {
        ok: true,
        save: normalizeRemoteSave(res.save),
        ...(parsedFills.length > 0 ? { offlineLimitFills: parsedFills } : {}),
        ...(parsedFutures ? { offlineFuturesClose: parsedFutures } : {}),
      };
    } catch {
      if (attempt < retryDelaysMs.length - 1) continue;
      return { ok: false, save: null };
    }
  }
  return { ok: false, save: null };
}

/** Reads the authenticated player's latest cloud save. */
export async function fetchSavedState(): Promise<RemoteSave | null> {
  const res = await fetchSavedStateWithStatus();
  return res.save;
}

export interface TelegramServerProbeResult {
  reachable: boolean;
  exists: boolean;
  hasSave: boolean;
  day?: number;
  netWorth?: number;
  starsBalance?: number;
  nick?: string;
  legacyTransferEligible?: boolean;
  migratedFromRegion?: string | null;
  exportedToRegion?: string | null;
}

export interface ServerTransferStatus {
  reachable: boolean;
  region: ServerRegion;
  userId?: number;
  provider?: 'telegram' | 'web';
  email?: string | null;
  displayName?: string;
  hasSave: boolean;
  day?: number;
  netWorth?: number;
  starsBalance?: number;
  migratedFromRegion?: string | null;
  exportedToRegion?: string | null;
  canImport: boolean;
  canExport: boolean;
  authExpired?: boolean;
}

function getRegionServerBaseUrl(region: ServerRegion): string {
  return region === 'ru' ? RU_SERVER_URL : EU_SERVER_URLS[0] || '';
}

export async function probeTelegramServerProgress(
  region: ServerRegion,
  initData: string
): Promise<TelegramServerProbeResult> {
  if (!initData) return { reachable: false, exists: false, hasSave: false };
  const targetBase = getRegionServerBaseUrl(region);
  const targetUrl = targetBase ? buildApiEndpoint(targetBase, '/auth/telegram-probe') : '';
  if (!targetUrl) return { reachable: false, exists: false, hasSave: false };

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? window.setTimeout(() => controller.abort(), 3500) : null;
  try {
    const res = await fetch(targetUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ initData }),
      ...(controller ? { signal: controller.signal } : {}),
    });
    if (!res.ok) return { reachable: res.status < 500, exists: false, hasSave: false };
    const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (!data?.ok) return { reachable: true, exists: false, hasSave: false };
    return {
      reachable: true,
      exists: Boolean(data.exists),
      hasSave: Boolean(data.hasSave),
      day: typeof data.day === 'number' ? data.day : undefined,
      netWorth: typeof data.netWorth === 'number' ? data.netWorth : undefined,
      starsBalance: typeof data.starsBalance === 'number' ? data.starsBalance : undefined,
      nick: typeof data.nick === 'string' ? data.nick : undefined,
      legacyTransferEligible: Boolean(data.legacyTransferEligible),
      migratedFromRegion:
        typeof data.migratedFromRegion === 'string' && data.migratedFromRegion
          ? data.migratedFromRegion
          : null,
      exportedToRegion:
        typeof data.exportedToRegion === 'string' && data.exportedToRegion
          ? data.exportedToRegion
          : null,
    };
  } catch {
    return { reachable: false, exists: false, hasSave: false };
  } finally {
    if (timer !== null) window.clearTimeout(timer);
  }
}

export async function fetchServerTransferStatus(
  region: ServerRegion = sessionState.activeServerRegion
): Promise<ServerTransferStatus> {
  const token =
    region === sessionState.activeServerRegion
      ? sessionState.token || ''
      : readPersistedSession(region)?.token || '';
  if (!token) {
    return { reachable: false, region, hasSave: false, canImport: false, canExport: false };
  }
  const baseUrl =
    region === sessionState.activeServerRegion ? '' : getRegionServerBaseUrl(region);
  const url = baseUrl ? buildApiEndpoint(baseUrl, '/transfer/status') : '';
  if (region !== sessionState.activeServerRegion && !url) {
    return { reachable: false, region, hasSave: false, canImport: false, canExport: false };
  }

  try {
    const res =
      region === sessionState.activeServerRegion
        ? await apiFetch('/transfer/status', {
            method: 'GET',
            headers: { Authorization: `Bearer ${token}` },
          })
        : await fetch(
            url,
            withDefaultSignal(
              {
                method: 'GET',
                headers: { Authorization: `Bearer ${token}` },
              },
              4500
            )
          );
    if (res.status === 401 || res.status === 403) {
      return {
        reachable: true,
        region,
        hasSave: false,
        canImport: false,
        canExport: false,
        authExpired: true,
      };
    }
    if (!res.ok) {
      return { reachable: res.status < 500, region, hasSave: false, canImport: false, canExport: false };
    }
    const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (!data?.ok) {
      return { reachable: true, region, hasSave: false, canImport: false, canExport: false };
    }
    return {
      reachable: true,
      region,
      userId: typeof data.userId === 'number' ? data.userId : undefined,
      provider: data.provider === 'web' || data.provider === 'telegram' ? data.provider : undefined,
      email: typeof data.email === 'string' ? data.email : null,
      displayName: typeof data.displayName === 'string' ? data.displayName : undefined,
      hasSave: Boolean(data.hasSave),
      day: typeof data.day === 'number' ? data.day : undefined,
      netWorth: typeof data.netWorth === 'number' ? data.netWorth : undefined,
      starsBalance: typeof data.starsBalance === 'number' ? data.starsBalance : undefined,
      migratedFromRegion:
        typeof data.migratedFromRegion === 'string' && data.migratedFromRegion
          ? data.migratedFromRegion
          : null,
      exportedToRegion:
        typeof data.exportedToRegion === 'string' && data.exportedToRegion
          ? data.exportedToRegion
          : null,
      canImport: Boolean(data.canImport),
      canExport: Boolean(data.canExport),
    };
  } catch {
    return { reachable: false, region, hasSave: false, canImport: false, canExport: false };
  }
}

export async function loginPeerServerAccount(
  region: ServerRegion,
  identifier: string,
  password: string
): Promise<WebAuthResult> {
  const targetBase = getRegionServerBaseUrl(region);
  const url = targetBase ? buildApiEndpoint(targetBase, '/auth/login') : '';
  if (!url) return { ok: false, error: 'server_unavailable' };
  const ident = identifier.trim();
  if (!ident || !password) return { ok: false, error: 'invalid_credentials' };

  try {
    const rawRes = await fetch(
      url,
      withDefaultSignal(
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            identifier: ident,
            email: ident,
            password,
          }),
        },
        10_000
      )
    );
    const res = (await rawRes.json().catch(() => null)) as Record<string, unknown> | null;
    if (!rawRes.ok || !res || typeof res.token !== 'string' || !res.token) {
      return {
        ok: false,
        error: typeof res?.error === 'string' ? res.error : 'login_failed',
        reason: typeof res?.reason === 'string' ? res.reason : undefined,
      };
    }
    const u = res.user as { id?: unknown; displayName?: unknown; email?: unknown } | undefined;
    const uid = Number(u?.id);
    try {
      localStorage.setItem(
        getSessionStorageKey(region),
        JSON.stringify({
          token: res.token,
          userId: Number.isSafeInteger(uid) && uid > 0 ? uid : null,
          email: typeof u?.email === 'string' && u.email ? u.email : null,
          displayName: typeof u?.displayName === 'string' && u.displayName ? u.displayName : null,
          provider: 'email',
          referralCode: typeof res.referralCode === 'string' ? res.referralCode : null,
          nicknameChangesLeft:
            typeof res.nicknameChangesLeft === 'number'
              ? Math.max(0, Math.min(1, Math.trunc(res.nicknameChangesLeft)))
              : 1,
          isAdmin: Boolean(res.isAdmin),
          mode: res.mode === 'dev' ? 'dev' : 'prod',
          savedAtMs: Date.now(),
        } satisfies PersistedSessionData)
      );
    } catch {
      // ignore storage errors
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'network_error' };
  }
}

export interface TransferServerProgressResult {
  ok: boolean;
  error?: string;
  save?: RemoteSave;
  starsBalance?: number;
  displayName?: string;
  migratedFromRegion?: ServerRegion;
}

export async function transferProgressFromPeerServer(
  sourceRegion: ServerRegion,
  tgInitData?: string
): Promise<TransferServerProgressResult> {
  if (!sessionState.token) return { ok: false, error: 'unauthorized' };
  if (sourceRegion === sessionState.activeServerRegion) return { ok: false, error: 'same_region' };

  let sourceToken = readPersistedSession(sourceRegion)?.token || '';
  if (!sourceToken && tgInitData) {
    const sourceBase = getRegionServerBaseUrl(sourceRegion);
    const sourceUrl = sourceBase ? buildApiEndpoint(sourceBase, '/auth') : '';
    if (sourceUrl) {
      try {
        const authRes = await fetch(
          sourceUrl,
          withDefaultSignal(
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ initData: tgInitData }),
            },
            10_000
          )
        );
        const authJson = (await authRes.json().catch(() => null)) as Record<string, unknown> | null;
        if (authRes.ok && typeof authJson?.token === 'string' && authJson.token) {
          sourceToken = authJson.token;
          try {
            const u = authJson.user as { id?: unknown; displayName?: unknown; email?: unknown } | undefined;
            const uid = Number(u?.id);
            localStorage.setItem(
              getSessionStorageKey(sourceRegion),
              JSON.stringify({
                token: sourceToken,
                userId: Number.isSafeInteger(uid) && uid > 0 ? uid : null,
                email: typeof u?.email === 'string' ? u.email : null,
                displayName: typeof u?.displayName === 'string' ? u.displayName : null,
                provider: 'telegram',
                referralCode: typeof authJson.referralCode === 'string' ? authJson.referralCode : null,
                nicknameChangesLeft: 1,
                isAdmin: Boolean(authJson.isAdmin),
                mode: authJson.mode === 'dev' ? 'dev' : 'prod',
                savedAtMs: Date.now(),
              } satisfies PersistedSessionData)
            );
          } catch {
            // ignore storage errors
          }
        }
      } catch {
        // handled below
      }
    }
  }

  if (!sourceToken) {
    return { ok: false, error: 'source_login_required' };
  }

  try {
    const rawRes = await apiFetch('/transfer/import-from-peer', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${sessionState.token}`,
      },
      body: JSON.stringify({
        sourceRegion,
        sourceToken,
      }),
    });
    const data = (await rawRes.json().catch(() => null)) as {
      ok?: boolean;
      error?: string;
      save?: RemoteSave;
      starsBalance?: number;
      displayName?: string;
      migratedFromRegion?: ServerRegion;
    } | null;
    if (!rawRes.ok || !data?.ok || !data.save) {
      return {
        ok: false,
        error: typeof data?.error === 'string' ? data.error : 'transfer_failed',
      };
    }
    if (typeof data.displayName === 'string' && data.displayName.trim()) {
      sessionState.authDisplayName = data.displayName.trim();
      writePersistedSession(sessionState.activeServerRegion);
    }
    return {
      ok: true,
      save: data.save,
      starsBalance: typeof data.starsBalance === 'number' ? data.starsBalance : undefined,
      displayName: typeof data.displayName === 'string' ? data.displayName : undefined,
      migratedFromRegion: data.migratedFromRegion,
    };
  } catch {
    return { ok: false, error: 'network_error' };
  }
}

/** Permanently deletes the signed-in account and all associated cloud save & social records. */
export async function deleteMyAccount(): Promise<{ ok: boolean; error?: string }> {
  if (!sessionState.token) return { ok: false, error: 'unauthorized' };
  try {
    const res = await apiFetch('/account/delete', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${sessionState.token}`,
      },
      body: JSON.stringify({ confirm: 'DELETE' }),
    });
    const data = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
    if (res.ok && data?.ok) return { ok: true };
    return { ok: false, error: data?.error || 'delete_failed' };
  } catch {
    return { ok: false, error: 'network_error' };
  }
}

