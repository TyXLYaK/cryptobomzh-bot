import { createHash, randomBytes } from 'node:crypto';
import { db, withTransaction } from '../db';
import { DEV_MODE, signBridgeToken } from '../auth';
import {
  EMAIL_OTP_COOLDOWN_MS,
  EMAIL_OTP_MAX_ATTEMPTS,
  EMAIL_OTP_TTL_MS,
  generateEmailOtpCode,
  hashEmailOtpCode,
  hashWebPassword,
  isValidEmailOtpCode,
  isValidWebEmail,
  isValidWebPassword,
  normalizeEmailOtpCode,
  normalizeWebEmail,
  verifyEmailOtpCode,
} from '../webAuth';
import { hasMeaningfulTransferSave, resolveServerRegionTag } from './transferRoutes';

export type AccountLinkProvider = 'telegram' | 'google' | 'email';

export interface AccountLinkMethodStatus {
  linked: boolean;
  isPrimary: boolean;
  label: string;
  canUnlink: boolean;
}

export interface AccountLinksSummary {
  ok: true;
  userId: number;
  primaryKind: 'telegram' | 'web';
  methods: Record<AccountLinkProvider, AccountLinkMethodStatus>;
  providers: { google: boolean; telegram: boolean; email: boolean };
}

const WEB_USER_ID_THRESHOLD = 9_000_000_000_000;
const LINK_REQUEST_TTL_SEC = 600;
const TG_LINK_TTL_SEC = 1800;

function sha256Hex(raw: string): string {
  return createHash('sha256').update(raw, 'utf8').digest('hex');
}

function generateLinkCode(): string {
  return randomBytes(18).toString('base64url');
}

export function isWebPrimaryUserId(uid: number): boolean {
  return uid >= WEB_USER_ID_THRESHOLD;
}

/**
 * Resolves the primary players.user_id for a Telegram login.
 * If this Telegram user was linked to an existing web/email/Google account,
 * returns that primary user_id instead of creating a duplicate Telegram account.
 */
export async function resolveUserIdForTelegram(tgUserId: number): Promise<number> {
  if (!Number.isSafeInteger(tgUserId) || tgUserId <= 0) return tgUserId;
  try {
    const res = await db.query<{ user_id: string | number }>(
      `select user_id from account_links where provider = 'telegram' and external_id = $1 limit 1`,
      [String(tgUserId)]
    );
    const linkedUid = Number(res.rows[0]?.user_id || 0);
    if (Number.isSafeInteger(linkedUid) && linkedUid > 0) return linkedUid;
  } catch {
    // Graceful fallback if migration has not yet run on an external DB
  }
  return tgUserId;
}

/**
 * Resolves the primary players.user_id for a Google OAuth login.
 * Checks account_links (by Google `sub`) first, then falls back to web_accounts (by email).
 */
export async function resolveUserIdForGoogle(
  subId: string,
  email: string
): Promise<{
  userId: number;
  displayName: string | null;
  nicknameChanges: number | null;
  referralCode: string | null;
  isBanned: boolean;
  cheatReason: string | null;
  source: 'link' | 'web_account';
} | null> {
  const cleanSub = String(subId || '').trim().slice(0, 64);
  const cleanEmail = normalizeWebEmail(email);

  if (cleanSub) {
    try {
      const linkRes = await db.query<{
        user_id: string | number;
        display_name: string | null;
        nickname_changes: number | null;
        referral_code: string | null;
        is_banned: boolean;
        cheat_reason: string | null;
      }>(
        `select p.user_id, p.display_name, p.nickname_changes, p.referral_code, p.is_banned, p.cheat_reason
         from account_links l
         join players p on p.user_id = l.user_id
         where l.provider = 'google' and l.external_id = $1
         limit 1`,
        [cleanSub]
      );
      const row = linkRes.rows[0];
      if (row) {
        return {
          userId: Number(row.user_id),
          displayName: row.display_name,
          nicknameChanges: row.nickname_changes,
          referralCode: row.referral_code,
          isBanned: Boolean(row.is_banned),
          cheatReason: row.cheat_reason,
          source: 'link',
        };
      }
    } catch {
      // Fallback below
    }
  }

  if (cleanEmail) {
    const webRes = await db.query<{
      user_id: string | number;
      display_name: string | null;
      nickname_changes: number | null;
      referral_code: string | null;
      is_banned: boolean;
      cheat_reason: string | null;
    }>(
      `select w.user_id, p.display_name, p.nickname_changes, p.referral_code, p.is_banned, p.cheat_reason
       from web_accounts w
       join players p on p.user_id = w.user_id
       where lower(w.email) = lower($1)
       limit 1`,
      [cleanEmail]
    );
    const row = webRes.rows[0];
    if (row) {
      return {
        userId: Number(row.user_id),
        displayName: row.display_name,
        nicknameChanges: row.nickname_changes,
        referralCode: row.referral_code,
        isBanned: Boolean(row.is_banned),
        cheatReason: row.cheat_reason,
        source: 'web_account',
      };
    }
  }

  return null;
}

async function computeAccountLinksSummary(
  uid: number,
  providers: { google: boolean; telegram: boolean; email: boolean }
): Promise<AccountLinksSummary> {
  const [playerRes, webRes, linksRes] = await Promise.all([
    db.query<{ user_id: string; username: string | null }>(
      `select user_id::text, username from players where user_id = $1`,
      [uid]
    ),
    db.query<{ email: string; password_hash: string }>(
      `select email, password_hash from web_accounts where user_id = $1`,
      [uid]
    ),
    db.query<{ provider: string; external_id: string; label: string }>(
      `select provider, external_id, label from account_links where user_id = $1`,
      [uid]
    ),
  ]);

  const pRow = playerRes.rows[0] || null;
  const wRow = webRes.rows[0] || null;
  const isWebPrimary = isWebPrimaryUserId(uid);

  const byProvider = new Map<string, { externalId: string; label: string }>();
  for (const row of linksRes.rows) {
    byProvider.set(row.provider, { externalId: row.external_id, label: row.label || '' });
  }

  const tgLink = byProvider.get('telegram');
  const tgPrimary = !isWebPrimary;
  const tgLinked = tgPrimary || Boolean(tgLink);
  const tgLabel = tgPrimary
    ? pRow?.username
      ? `@${pRow.username}`
      : `ID ${uid}`
    : tgLink?.label || (tgLink ? `ID ${tgLink.externalId}` : '');

  const googleLink = byProvider.get('google');
  const isLegacyGoogleWeb = Boolean(wRow && wRow.password_hash.startsWith('oauth:google:'));
  const googleLinked = Boolean(googleLink) || isLegacyGoogleWeb;
  const googleLabel = googleLink?.label || (isLegacyGoogleWeb ? wRow?.email || '' : '');

  const emailLink = byProvider.get('email');
  const hasRealPassword = Boolean(wRow && !wRow.password_hash.startsWith('oauth:google:'));
  const emailLinked = Boolean(emailLink) || hasRealPassword;
  const emailLabel = emailLink?.label || (hasRealPassword ? wRow?.email || '' : '');

  const activeCount = (tgLinked ? 1 : 0) + (googleLinked ? 1 : 0) + (emailLinked ? 1 : 0);

  return {
    ok: true,
    userId: uid,
    primaryKind: isWebPrimary ? 'web' : 'telegram',
    methods: {
      telegram: {
        linked: tgLinked,
        isPrimary: tgPrimary,
        label: tgLabel,
        canUnlink: !tgPrimary && tgLinked && activeCount > 1,
      },
      google: {
        linked: googleLinked,
        isPrimary: false,
        label: googleLabel,
        canUnlink: googleLinked && activeCount > 1,
      },
      email: {
        linked: emailLinked,
        isPrimary: false,
        label: emailLabel,
        canUnlink: emailLinked && activeCount > 1,
      },
    },
    providers,
  };
}

/**
 * Called by GET /api/auth/google/callback when the signed OAuth state contains a `linkHash`.
 * Atomically verifies collision rules and attaches the Google identity to the requesting player.
 */
export async function completeGoogleLinkFromCallback(params: {
  linkCodeHash: string;
  subId: string;
  email: string;
}): Promise<{ ok: boolean; error?: string; label?: string }> {
  const cleanSub = String(params.subId || '').trim().slice(0, 64);
  const cleanEmail = normalizeWebEmail(params.email);
  if (!params.linkCodeHash || !cleanSub || !isValidWebEmail(cleanEmail)) {
    return { ok: false, error: 'invalid_google_profile' };
  }

  return withTransaction(async (tx) => {
    const reqRes = await tx.query<{
      user_id: string | number;
      status: string;
      expires_at: string | Date;
    }>(
      `select user_id, status, expires_at from account_link_requests
       where code_hash = $1 and provider = 'google'
       for update`,
      [params.linkCodeHash]
    );
    const reqRow = reqRes.rows[0];
    const expMs = reqRow?.expires_at ? Date.parse(String(reqRow.expires_at)) || 0 : 0;
    if (!reqRow || reqRow.status !== 'pending' || expMs <= Date.now()) {
      return { ok: false, error: 'link_expired' };
    }

    const uid = Number(reqRow.user_id);

    const markConflict = async (errorCode: string) => {
      await tx.query(
        `update account_link_requests set status = 'conflict', error_code = $2 where code_hash = $1`,
        [params.linkCodeHash, errorCode]
      );
      return { ok: false as const, error: errorCode };
    };

    const existingSubRes = await tx.query<{ user_id: string | number }>(
      `select user_id from account_links where provider = 'google' and external_id = $1 limit 1`,
      [cleanSub]
    );
    if (existingSubRes.rows.length > 0 && Number(existingSubRes.rows[0].user_id) !== uid) {
      return markConflict('google_already_linked');
    }

    const existingEmailOwnerRes = await tx.query<{ user_id: string | number; password_hash: string }>(
      `select user_id, password_hash from web_accounts where lower(email) = lower($1) limit 1`,
      [cleanEmail]
    );
    if (
      existingEmailOwnerRes.rows.length > 0 &&
      Number(existingEmailOwnerRes.rows[0].user_id) !== uid
    ) {
      return markConflict('email_already_used');
    }

    const existingForUserRes = await tx.query<{ external_id: string }>(
      `select external_id from account_links where user_id = $1 and provider = 'google' limit 1`,
      [uid]
    );
    if (
      existingForUserRes.rows.length > 0 &&
      existingForUserRes.rows[0].external_id !== cleanSub
    ) {
      return markConflict('provider_already_linked');
    }

    const playerRes = await tx.query<{ is_banned: boolean }>(
      `select is_banned from players where user_id = $1`,
      [uid]
    );
    if (!playerRes.rows[0] || playerRes.rows[0].is_banned) {
      return markConflict('account_unavailable');
    }

    await tx.query(
      `insert into account_links (user_id, provider, external_id, label)
       values ($1, 'google', $2, $3)
       on conflict (user_id, provider) do update set external_id = excluded.external_id, label = excluded.label`,
      [uid, cleanSub, cleanEmail]
    );

    await tx.query(
      `update account_link_requests
       set status = 'linked', error_code = '', linked_label = $2
       where code_hash = $1`,
      [params.linkCodeHash, cleanEmail]
    );

    return { ok: true, label: cleanEmail };
  });
}

export function renderGoogleLinkResultPage(ok: boolean, errorCode?: string): Response {
  const title = ok ? 'Google привязан' : 'Не удалось привязать';
  const bodyText = ok
    ? 'Готово! Аккаунт Google успешно привязан. Теперь можно закрыть эту вкладку и вернуться в игру.'
    : errorCode === 'google_already_linked' || errorCode === 'email_already_used'
      ? 'Этот аккаунт Google или email уже привязан к другому профилю. Вернитесь в игру и обратитесь в поддержку, если нужно перенести прогресс.'
      : errorCode === 'link_expired'
        ? 'Срок ссылки истёк. Вернитесь в игру и попробуйте привязать Google ещё раз.'
        : 'Не удалось завершить привязку Google. Вернитесь в игру и попробуйте ещё раз.';
  const accent = ok ? '#34d399' : '#fb7185';
  const html = `<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#070a12;color:#e2e8f0;font-family:system-ui,-apple-system,sans-serif;padding:20px;box-sizing:border-box}.card{max-width:380px;width:100%;background:#0f1626;border:1px solid #1e293b;border-radius:16px;padding:24px;text-align:center}h1{margin:0 0 10px;font-size:20px;color:${accent}}p{margin:0;font-size:14px;line-height:1.5;color:#cbd5e1}</style></head><body><div class="card"><h1>${title}</h1><p>${bodyText}</p></div></body></html>`;
  return new Response(html, {
    status: ok ? 200 : 409,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'",
      'Cache-Control': 'no-store',
    },
  });
}

export interface AccountLinkRoutesContext {
  req: Request;
  path: string;
  url: URL;
  sendJson: (data: unknown, status?: number) => Response;
  readJson: (req: Request, maxBytes: number) => Promise<Record<string, unknown> | null>;
  authUserId: (req: Request) => number | null;
  botToken: string;
  resolveTelegramBotUsername: (botToken: string) => Promise<string>;
  publicBaseUrl: string;
  googleClientId: string;
  googleClientSecret: string;
  resendApiKey?: string;
  authEmailFrom?: string;
  isProduction?: boolean;
}

export async function handleAccountLinkRoutes(
  ctx: AccountLinkRoutesContext
): Promise<Response | null> {
  const {
    req,
    path,
    url,
    sendJson,
    readJson,
    authUserId,
    botToken,
    resolveTelegramBotUsername,
    publicBaseUrl,
    googleClientId,
    googleClientSecret,
    resendApiKey = '',
    authEmailFrom = 'CryptoHobo <noreply@cryptohobo.ru>',
    isProduction = false,
  } = ctx;

  if (!path.startsWith('/api/account/links')) return null;

  const uid = authUserId(req);
  if (!uid) return sendJson({ ok: false, error: 'unauthorized' }, 401);

  const providersAvailable = async () => {
    const tgUser = await resolveTelegramBotUsername(botToken);
    return {
      google: Boolean(googleClientId && googleClientSecret),
      telegram: Boolean(tgUser),
      email: true,
    };
  };

  // GET /api/account/links — current player's linked login methods
  if (path === '/api/account/links' && req.method === 'GET') {
    const summary = await computeAccountLinksSummary(uid, await providersAvailable());
    return sendJson(summary);
  }

  // POST /api/account/links/telegram/start — generate deep-link to attach Telegram
  if (path === '/api/account/links/telegram/start' && req.method === 'POST') {
    if (!isWebPrimaryUserId(uid)) {
      return sendJson({ ok: false, error: 'already_linked' }, 409);
    }
    const existing = await db.query<{ external_id: string }>(
      `select external_id from account_links where user_id = $1 and provider = 'telegram' limit 1`,
      [uid]
    );
    if (existing.rows.length > 0) {
      return sendJson({ ok: false, error: 'already_linked' }, 409);
    }
    const botUsername = await resolveTelegramBotUsername(botToken);
    if (!botUsername) {
      return sendJson({ ok: false, error: 'bot_username_unavailable' }, 503);
    }
    const serverRegionTag = resolveServerRegionTag(publicBaseUrl);
    const code = `${serverRegionTag}_${generateLinkCode()}`;
    const codeHash = sha256Hex(code);

    await db.query(
      `insert into telegram_auth_links (code_hash, status, start_param, link_to_user_id, expires_at)
       values ($1, 'pending', '', $2, now() + interval '30 minutes')`,
      [codeHash, uid]
    );

    return sendJson({
      ok: true,
      code,
      botUrl: `https://t.me/${botUsername}?start=auth_${code}`,
      expiresInSec: TG_LINK_TTL_SEC,
    });
  }

  // POST /api/account/links/telegram/poll — finalize attaching Telegram to uid
  if (path === '/api/account/links/telegram/poll' && req.method === 'POST') {
    const body = await readJson(req, 4_000);
    const code = typeof body?.code === 'string' ? body.code.trim() : '';
    if (!/^[A-Za-z0-9_-]{16,64}$/.test(code)) {
      return sendJson({ ok: false, status: 'expired', error: 'invalid_code' }, 400);
    }
    const codeHash = sha256Hex(code);
    const linkRes = await db.query<{
      status: string;
      tg_user_id: string | number | null;
      tg_username: string | null;
      tg_display_name: string | null;
      link_to_user_id: string | number | null;
      expires_at: string | Date;
    }>(
      `select status, tg_user_id, tg_username, tg_display_name, link_to_user_id, expires_at
       from telegram_auth_links where code_hash = $1`,
      [codeHash]
    );
    const row = linkRes.rows[0];
    const expMs = row?.expires_at ? Date.parse(String(row.expires_at)) || 0 : 0;
    if (
      !row ||
      row.status === 'consumed' ||
      expMs <= Date.now() ||
      Number(row.link_to_user_id) !== uid
    ) {
      return sendJson({ ok: false, status: 'expired' });
    }
    if (row.status === 'pending') {
      return sendJson({ ok: true, status: 'pending' });
    }

    const result = await withTransaction(async (tx) => {
      const consumeRes = await tx.query<{
        tg_user_id: string | number;
        tg_username: string | null;
      }>(
        `update telegram_auth_links
         set status = 'consumed'
         where code_hash = $1 and status = 'approved' and link_to_user_id = $2
         returning tg_user_id, tg_username`,
        [codeHash, uid]
      );
      const consumed = consumeRes.rows[0];
      const tgUid = Number(consumed?.tg_user_id || 0);
      if (!consumed || !Number.isSafeInteger(tgUid) || tgUid <= 0) {
        return { ok: false as const, status: 'expired' as const };
      }

      const dupLink = await tx.query<{ user_id: string | number }>(
        `select user_id from account_links where provider = 'telegram' and external_id = $1 limit 1`,
        [String(tgUid)]
      );
      if (dupLink.rows.length > 0 && Number(dupLink.rows[0].user_id) !== uid) {
        return { ok: false as const, status: 'conflict' as const, error: 'telegram_already_linked' };
      }

      // Do not silently shadow an existing Telegram player who already has progress or a ban
      const [existingTgPlayer, existingTgSave] = await Promise.all([
        tx.query<{
          net_worth: number | null;
          stars_balance: number | null;
          is_banned: boolean;
        }>(`select net_worth, stars_balance, is_banned from players where user_id = $1`, [tgUid]),
        tx.query<{ state: Record<string, unknown> | null }>(
          `select state from saves where user_id = $1`,
          [tgUid]
        ),
      ]);
      const tgPlayer = existingTgPlayer.rows[0] || null;
      if (tgPlayer && tgUid !== uid) {
        if (tgPlayer.is_banned) {
          return {
            ok: false as const,
            status: 'conflict' as const,
            error: 'telegram_account_banned',
          };
        }
        const summary = hasMeaningfulTransferSave(tgPlayer, existingTgSave.rows[0]?.state || null);
        if (summary.hasSave) {
          return {
            ok: false as const,
            status: 'conflict' as const,
            error: 'telegram_has_progress',
          };
        }
      }

      const label =
        typeof consumed.tg_username === 'string' && consumed.tg_username.trim()
          ? `@${consumed.tg_username.trim().slice(0, 64)}`
          : `ID ${tgUid}`;
      await tx.query(
        `insert into account_links (user_id, provider, external_id, label)
         values ($1, 'telegram', $2, $3)
         on conflict (user_id, provider) do update set external_id = excluded.external_id, label = excluded.label`,
        [uid, String(tgUid), label]
      );
      return { ok: true as const, status: 'linked' as const, label };
    });

    if (!result.ok) {
      return sendJson(result, result.status === 'conflict' ? 409 : 200);
    }
    const summary = await computeAccountLinksSummary(uid, await providersAvailable());
    return sendJson({ ...summary, status: 'linked', label: result.label });
  }

  // POST /api/account/links/google/start — create server-verified OAuth link URL
  if (path === '/api/account/links/google/start' && req.method === 'POST') {
    if (!googleClientId || !googleClientSecret) {
      return sendJson({ ok: false, error: 'google_not_configured' }, 503);
    }
    const [existingLink, existingLegacyWeb] = await Promise.all([
      db.query<{ external_id: string }>(
        `select external_id from account_links where user_id = $1 and provider = 'google' limit 1`,
        [uid]
      ),
      db.query<{ password_hash: string }>(
        `select password_hash from web_accounts where user_id = $1 limit 1`,
        [uid]
      ),
    ]);
    if (
      existingLink.rows.length > 0 ||
      Boolean(existingLegacyWeb.rows[0]?.password_hash.startsWith('oauth:google:'))
    ) {
      return sendJson({ ok: false, error: 'already_linked' }, 409);
    }

    const code = generateLinkCode();
    const codeHash = sha256Hex(code);
    await db.query(
      `insert into account_link_requests (code_hash, user_id, provider, status, expires_at)
       values ($1, $2, 'google', 'pending', now() + interval '10 minutes')`,
      [codeHash, uid]
    );

    const callbackOrigin = publicBaseUrl || url.origin;
    const callbackUrl = `${callbackOrigin}/api/auth/google/callback`;
    const state = signBridgeToken({ linkHash: codeHash }, LINK_REQUEST_TTL_SEC);
    const params = new URLSearchParams({
      client_id: googleClientId,
      redirect_uri: callbackUrl,
      response_type: 'code',
      scope: 'openid email profile',
      prompt: 'select_account',
      state,
    });
    return sendJson({
      ok: true,
      code,
      authUrl: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`,
      expiresInSec: LINK_REQUEST_TTL_SEC,
    });
  }

  // POST /api/account/links/google/poll — check server-side Google link request
  if (path === '/api/account/links/google/poll' && req.method === 'POST') {
    const body = await readJson(req, 4_000);
    const code = typeof body?.code === 'string' ? body.code.trim() : '';
    if (!/^[A-Za-z0-9_-]{16,64}$/.test(code)) {
      return sendJson({ ok: false, status: 'expired', error: 'invalid_code' }, 400);
    }
    const codeHash = sha256Hex(code);
    const res = await db.query<{
      status: string;
      error_code: string;
      linked_label: string;
      expires_at: string | Date;
    }>(
      `select status, error_code, linked_label, expires_at
       from account_link_requests
       where code_hash = $1 and user_id = $2 and provider = 'google'`,
      [codeHash, uid]
    );
    const row = res.rows[0];
    const expMs = row?.expires_at ? Date.parse(String(row.expires_at)) || 0 : 0;
    if (!row || row.status === 'consumed' || expMs <= Date.now()) {
      return sendJson({ ok: false, status: 'expired' });
    }
    if (row.status === 'pending') {
      return sendJson({ ok: true, status: 'pending' });
    }
    await db.query(`update account_link_requests set status = 'consumed' where code_hash = $1`, [
      codeHash,
    ]);
    if (row.status === 'conflict') {
      return sendJson(
        { ok: false, status: 'conflict', error: row.error_code || 'google_already_linked' },
        409
      );
    }
    const summary = await computeAccountLinksSummary(uid, await providersAvailable());
    return sendJson({ ...summary, status: 'linked', label: row.linked_label });
  }

  // POST /api/account/links/email/send-code — send OTP to attach Email + password login
  if (path === '/api/account/links/email/send-code' && req.method === 'POST') {
    const body = await readJson(req, 4_000);
    const email = normalizeWebEmail(body?.email);
    if (!isValidWebEmail(email)) return sendJson({ ok: false, error: 'invalid_email' }, 400);

    const existingOwner = await db.query<{ user_id: string | number }>(
      `select user_id from web_accounts where lower(email) = lower($1) limit 1`,
      [email]
    );
    if (existingOwner.rows.length > 0 && Number(existingOwner.rows[0].user_id) !== uid) {
      return sendJson({ ok: false, error: 'email_taken' }, 409);
    }

    const existingLinkOwner = await db.query<{ user_id: string | number }>(
      `select user_id from account_links where provider = 'email' and lower(external_id) = lower($1) limit 1`,
      [email]
    );
    if (existingLinkOwner.rows.length > 0 && Number(existingLinkOwner.rows[0].user_id) !== uid) {
      return sendJson({ ok: false, error: 'email_taken' }, 409);
    }

    const existingOtp = await db.query<{ last_sent_at: string }>(
      `select last_sent_at from email_verification_codes where email = $1`,
      [email]
    );
    const lastSent = existingOtp.rows[0]?.last_sent_at;
    if (lastSent) {
      const elapsedMs = Date.now() - Date.parse(String(lastSent));
      if (Number.isFinite(elapsedMs) && elapsedMs < EMAIL_OTP_COOLDOWN_MS) {
        const retryAfterSec = Math.max(1, Math.ceil((EMAIL_OTP_COOLDOWN_MS - elapsedMs) / 1000));
        return sendJson({ ok: false, error: 'code_cooldown', retryAfterSec }, 429);
      }
    }

    const otpCode = generateEmailOtpCode();
    const codeHash = await hashEmailOtpCode(email, otpCode);
    const expiresAtIso = new Date(Date.now() + EMAIL_OTP_TTL_MS).toISOString();
    const langEn = body?.lang === 'en';

    if (!resendApiKey) {
      if (DEV_MODE && !isProduction) {
        console.log(`[account/links/email/send-code][DEV] Code for ${email}: ${otpCode}`);
      } else {
        return sendJson({ ok: false, error: 'email_service_not_configured' }, 503);
      }
    } else {
      const subject = langEn
        ? `CryptoHobo email linking code: ${otpCode}`
        : `Код привязки почты CryptoHobo: ${otpCode}`;
      const textBody = langEn
        ? `Enter this code in Settings to link ${email} to your CryptoHobo account: ${otpCode}\n\nValid for 10 minutes.`
        : `Введи этот код в настройках, чтобы привязать ${email} к твоему аккаунту CryptoHobo: ${otpCode}\n\nКод действует 10 минут.`;
      try {
        const mailRes = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          signal: AbortSignal.timeout(7_000),
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${resendApiKey}`,
          },
          body: JSON.stringify({
            from: authEmailFrom,
            to: [email],
            subject,
            text: textBody,
          }),
        });
        if (!mailRes.ok) {
          return sendJson({ ok: false, error: 'email_send_failed' }, 502);
        }
      } catch {
        return sendJson({ ok: false, error: 'email_send_failed' }, 502);
      }
    }

    await db.query(
      `insert into email_verification_codes (email, code_hash, attempts, sent_count, last_sent_at, expires_at)
       values ($1, $2, 0, 1, now(), $3)
       on conflict (email) do update
         set code_hash = excluded.code_hash,
             attempts = 0,
             sent_count = email_verification_codes.sent_count + 1,
             last_sent_at = now(),
             expires_at = excluded.expires_at`,
      [email, codeHash, expiresAtIso]
    );

    return sendJson({
      ok: true,
      cooldownSec: Math.round(EMAIL_OTP_COOLDOWN_MS / 1000),
      ...(DEV_MODE && !isProduction && !resendApiKey ? { devCode: otpCode } : {}),
    });
  }

  // POST /api/account/links/email/confirm — verify OTP and attach Email + password to uid
  if (path === '/api/account/links/email/confirm' && req.method === 'POST') {
    const body = await readJson(req, 8_000);
    const email = normalizeWebEmail(body?.email);
    const password = typeof body?.password === 'string' ? body.password : '';
    const otpCode = normalizeEmailOtpCode(body?.code);
    if (!isValidWebEmail(email)) return sendJson({ ok: false, error: 'invalid_email' }, 400);
    if (!isValidWebPassword(password)) return sendJson({ ok: false, error: 'weak_password' }, 400);
    if (!isValidEmailOtpCode(otpCode)) return sendJson({ ok: false, error: 'invalid_code' }, 400);

    const otpRes = await db.query<{
      code_hash: string;
      attempts: number;
      expires_at: string | Date;
    }>(`select code_hash, attempts, expires_at from email_verification_codes where email = $1`, [
      email,
    ]);
    const otpRow = otpRes.rows[0];
    const expMs = otpRow?.expires_at ? Date.parse(String(otpRow.expires_at)) || 0 : 0;
    if (!otpRow || expMs <= Date.now()) {
      return sendJson({ ok: false, error: 'code_expired' }, 400);
    }
    if (Number(otpRow.attempts || 0) >= EMAIL_OTP_MAX_ATTEMPTS) {
      return sendJson({ ok: false, error: 'too_many_attempts' }, 429);
    }

    const otpOk = await verifyEmailOtpCode(email, otpCode, otpRow.code_hash);
    if (!otpOk) {
      await db.query(
        `update email_verification_codes set attempts = least(20, attempts + 1) where email = $1`,
        [email]
      );
      return sendJson({ ok: false, error: 'invalid_code' }, 400);
    }

    const passwordHash = await hashWebPassword(password);
    const linkOutcome = await withTransaction(async (tx) => {
      const existingOwner = await tx.query<{ user_id: string | number }>(
        `select user_id from web_accounts where lower(email) = lower($1) limit 1`,
        [email]
      );
      if (existingOwner.rows.length > 0 && Number(existingOwner.rows[0].user_id) !== uid) {
        return { ok: false as const, error: 'email_taken' };
      }
      const existingLinkOwner = await tx.query<{ user_id: string | number }>(
        `select user_id from account_links where provider = 'email' and lower(external_id) = lower($1) limit 1`,
        [email]
      );
      if (existingLinkOwner.rows.length > 0 && Number(existingLinkOwner.rows[0].user_id) !== uid) {
        return { ok: false as const, error: 'email_taken' };
      }

      const curWebRes = await tx.query<{ email: string; password_hash: string }>(
        `select email, password_hash from web_accounts where user_id = $1`,
        [uid]
      );
      const curWeb = curWebRes.rows[0];
      if (curWeb && curWeb.password_hash.startsWith('oauth:google:')) {
        const gSub = curWeb.password_hash.slice('oauth:google:'.length).trim().slice(0, 64);
        if (gSub) {
          await tx.query(
            `insert into account_links (user_id, provider, external_id, label)
             values ($1, 'google', $2, $3)
             on conflict (user_id, provider) do nothing`,
            [uid, gSub, normalizeWebEmail(curWeb.email)]
          );
        }
      }

      await tx.query(
        `insert into web_accounts (user_id, email, password_hash)
         values ($1, $2, $3)
         on conflict (user_id) do update set email = excluded.email, password_hash = excluded.password_hash`,
        [uid, email, passwordHash]
      );
      await tx.query(
        `insert into account_links (user_id, provider, external_id, label)
         values ($1, 'email', $2, $2)
         on conflict (user_id, provider) do update set external_id = excluded.external_id, label = excluded.label`,
        [uid, email]
      );
      await tx.query(`delete from email_verification_codes where email = $1`, [email]);
      return { ok: true as const };
    });

    if (!linkOutcome.ok) {
      return sendJson({ ok: false, error: linkOutcome.error }, 409);
    }
    const summary = await computeAccountLinksSummary(uid, await providersAvailable());
    return sendJson(summary);
  }

  // POST /api/account/links/unlink — remove a secondary login method if >= 1 remains
  if (path === '/api/account/links/unlink' && req.method === 'POST') {
    const body = await readJson(req, 4_000);
    const provider =
      body?.provider === 'telegram' || body?.provider === 'google' || body?.provider === 'email'
        ? body.provider
        : null;
    if (!provider) return sendJson({ ok: false, error: 'invalid_provider' }, 400);

    const before = await computeAccountLinksSummary(uid, await providersAvailable());
    const target = before.methods[provider];
    if (!target.linked) {
      return sendJson({ ok: false, error: 'not_linked' }, 404);
    }
    if (target.isPrimary) {
      return sendJson({ ok: false, error: 'cannot_unlink_primary' }, 409);
    }
    if (!target.canUnlink) {
      return sendJson({ ok: false, error: 'last_login_method' }, 409);
    }

    await withTransaction(async (tx) => {
      if (provider === 'telegram') {
        await tx.query(`delete from account_links where user_id = $1 and provider = 'telegram'`, [
          uid,
        ]);
      } else if (provider === 'google') {
        await tx.query(`delete from account_links where user_id = $1 and provider = 'google'`, [
          uid,
        ]);
        const webRes = await tx.query<{ password_hash: string }>(
          `select password_hash from web_accounts where user_id = $1`,
          [uid]
        );
        if (webRes.rows[0]?.password_hash.startsWith('oauth:google:')) {
          await tx.query(`delete from web_accounts where user_id = $1`, [uid]);
        }
      } else if (provider === 'email') {
        await tx.query(`delete from account_links where user_id = $1 and provider = 'email'`, [
          uid,
        ]);
        const googleLinkRes = await tx.query<{ external_id: string }>(
          `select external_id from account_links where user_id = $1 and provider = 'google' limit 1`,
          [uid]
        );
        const gSub = googleLinkRes.rows[0]?.external_id;
        if (gSub) {
          await tx.query(
            `update web_accounts set password_hash = $2 where user_id = $1`,
            [uid, `oauth:google:${gSub}`]
          );
        } else {
          await tx.query(`delete from web_accounts where user_id = $1`, [uid]);
        }
      }
    });

    const after = await computeAccountLinksSummary(uid, await providersAvailable());
    return sendJson(after);
  }

  return null;
}
