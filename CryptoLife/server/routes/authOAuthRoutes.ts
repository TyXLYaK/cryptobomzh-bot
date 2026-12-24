import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { db, withTransaction } from '../db';
import {
  DEV_MODE,
  signBridgeToken,
  signToken,
  validateInitData,
  verifyBridgeToken,
  type PlayerIdentity,
} from '../auth';
import { normalizeTrafficSourceTag } from '../../src/core/attribution';
import { isValidWebEmail, normalizeWebEmail, sanitizeWebDisplayName } from '../webAuth';
import { generateReferralCode } from './shareAndReferralRoutes';
import { hasMeaningfulTransferSave, resolveServerRegionTag } from './transferRoutes';
import {
  completeGoogleLinkFromCallback,
  renderGoogleLinkResultPage,
  resolveUserIdForGoogle,
  resolveUserIdForTelegram,
} from './accountLinkRoutes';

const APK_OAUTH_REDIRECT = 'com.cryptobomzh.game://auth-callback';

let cachedBotUsername = (process.env.TELEGRAM_BOT_USERNAME || '').trim().replace(/^@/, '');

function sha256Hex(raw: string): string {
  return createHash('sha256').update(raw, 'utf8').digest('hex');
}

function generateAuthLinkCode(): string {
  return randomBytes(18).toString('base64url');
}

function getCurrentSeasonNum(): number {
  return (
    Math.floor(Math.max(0, Date.now() - Date.UTC(2026, 10, 16, 0, 0, 0)) / (21 * 86_400_000)) + 1
  );
}

export async function resolveTelegramBotUsername(botToken: string): Promise<string> {
  if (cachedBotUsername) return cachedBotUsername;
  if (!botToken) return '';
  try {
    const res = await fetch(`https://api.telegram.org/bot${botToken}/getMe`, {
      signal: AbortSignal.timeout(5_000),
    });
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      result?: { username?: unknown };
    } | null;
    if (res.ok && data?.ok && typeof data.result?.username === 'string') {
      cachedBotUsername = data.result.username.trim().replace(/^@/, '');
      return cachedBotUsername;
    }
  } catch {
    // ignore transient lookup failures
  }
  return '';
}

export async function approveTelegramAuthLinkFromWebhook(params: {
  rawCode: string;
  tgUserId: number;
  username: string;
  displayName: string;
  startParam?: string;
}): Promise<{ ok: boolean; status: 'approved' | 'expired' | 'invalid' }> {
  const code = params.rawCode.trim();
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(code)) {
    return { ok: false, status: 'invalid' };
  }
  const codeHash = sha256Hex(code);
  const res = await db.query<{ code_hash: string }>(
    `update telegram_auth_links
     set status = 'approved',
         tg_user_id = $2,
         tg_username = $3,
         tg_display_name = $4,
         start_param = coalesce(nullif($5, ''), start_param)
     where code_hash = $1
       and status = 'pending'
       and expires_at > now()
     returning code_hash`,
    [
      codeHash,
      params.tgUserId,
      params.username.slice(0, 64),
      params.displayName.slice(0, 128),
      (params.startParam || '').slice(0, 80),
    ]
  );
  if (res.rows.length === 0) {
    const existingRes = await db.query<{ status: string; tg_user_id: string | number | null }>(
      `select status, tg_user_id from telegram_auth_links
       where code_hash = $1 and expires_at > now()
       limit 1`,
      [codeHash]
    );
    const existing = existingRes.rows[0];
    if (
      existing &&
      existing.status === 'approved' &&
      Number(existing.tg_user_id) === params.tgUserId
    ) {
      return { ok: true, status: 'approved' };
    }
    return { ok: false, status: 'expired' };
  }
  return { ok: true, status: 'approved' };
}

async function issueTelegramPlayerSession(
  identity: PlayerIdentity,
  isAdminUser: (uid: number | null) => boolean
): Promise<
  | {
      ok: true;
      token: string;
      user: { id: number; username: string; displayName: string };
      referralCode: string;
      nicknameChanges: number;
      nicknameChangesLeft: number;
      isNewAccount: boolean;
      isAdmin: boolean;
      mode: 'dev' | 'prod';
    }
  | { ok: false; reason: string }
> {
  const incomingSource = normalizeTrafficSourceTag(identity.startParam || '');
  const authSeasonNum = getCurrentSeasonNum();

  const primaryUid = await resolveUserIdForTelegram(identity.id);
  const isLinkedWebPrimary = primaryUid !== identity.id;

  const prevRes = await db.query<{
    display_name: string | null;
    username: string | null;
    nickname_changes: number | null;
    referral_code: string | null;
    is_banned: boolean;
    cheat_reason: string | null;
  }>(
    `select display_name, username, nickname_changes, referral_code, is_banned, cheat_reason
     from players where user_id = $1`,
    [primaryUid]
  );
  const prev = prevRes.rows[0] || null;
  if (prev?.is_banned) {
    return { ok: false, reason: prev.cheat_reason || 'integrity_violation' };
  }

  const isNewAccount = !prev;
  const nicknameChanges = Math.max(0, Math.min(1, Math.trunc(Number(prev?.nickname_changes) || 0)));
  const effectiveDisplayName =
    isLinkedWebPrimary && typeof prev?.display_name === 'string' && prev.display_name.trim()
      ? prev.display_name.trim()
      : nicknameChanges > 0 && typeof prev?.display_name === 'string' && prev.display_name.trim()
        ? prev.display_name.trim()
        : identity.displayName;
  const referralCode =
    typeof prev?.referral_code === 'string' && prev.referral_code
      ? prev.referral_code
      : generateReferralCode(primaryUid, 0);

  const upRes = isLinkedWebPrimary
    ? await db.query<{
        is_banned: boolean;
        cheat_reason: string | null;
        display_name: string;
        nickname_changes: number;
        referral_code: string | null;
      }>(
        `update players set updated_at = now() where user_id = $1
         returning is_banned, cheat_reason, display_name, nickname_changes, referral_code`,
        [primaryUid]
      )
    : await db.query<{
        is_banned: boolean;
        cheat_reason: string | null;
        display_name: string;
        nickname_changes: number;
        referral_code: string | null;
      }>(
        `insert into players (user_id, username, display_name, referral_code, traffic_source, season_number)
         values ($1, $2, $3, $4, $5, $6)
         on conflict (user_id) do update set
           username = excluded.username,
           display_name = case
             when players.nickname_changes > 0 then players.display_name
             else excluded.display_name
           end,
           referral_code = coalesce(players.referral_code, excluded.referral_code),
           traffic_source = coalesce(nullif(players.traffic_source, ''), excluded.traffic_source),
           updated_at = now()
         returning is_banned, cheat_reason, display_name, nickname_changes, referral_code`,
        [
          primaryUid,
          identity.username,
          effectiveDisplayName,
          referralCode,
          incomingSource,
          authSeasonNum,
        ]
      );
  const row = upRes.rows[0];
  if (row?.is_banned) {
    return { ok: false, reason: row.cheat_reason || 'integrity_violation' };
  }

  const finalChanges = Math.max(0, Math.min(1, Math.trunc(Number(row?.nickname_changes) || 0)));
  const finalName = row?.display_name || effectiveDisplayName;
  const finalRefCode = row?.referral_code || referralCode;

  return {
    ok: true,
    token: signToken(primaryUid),
    user: {
      id: primaryUid,
      username: isLinkedWebPrimary ? (prev?.username || '') : identity.username,
      displayName: finalName,
    },
    referralCode: finalRefCode,
    nicknameChanges: finalChanges,
    nicknameChangesLeft: Math.max(0, 1 - finalChanges),
    isNewAccount,
    isAdmin: isAdminUser(primaryUid),
    mode: DEV_MODE ? 'dev' : 'prod',
  };
}

function isAllowedOAuthRedirect(rawUrl: string, allowedOrigins: string[]): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  if (trimmed === APK_OAUTH_REDIRECT) return true;
  try {
    const parsed = new URL(trimmed);
    const origin = parsed.origin;
    const isProd = process.env.NODE_ENV === 'production';
    if (
      origin === 'https://localhost' ||
      origin === 'http://localhost' ||
      origin === 'capacitor://localhost' ||
      (!isProd && (origin === 'http://localhost:3000' || origin === 'http://localhost:5173'))
    ) {
      return true;
    }
    return allowedOrigins.includes(origin);
  } catch {
    return false;
  }
}

export interface AuthOAuthRoutesContext {
  req: Request;
  path: string;
  url: URL;
  sendJson: (data: unknown, status?: number) => Response;
  readJson: (req: Request, maxBytes: number) => Promise<Record<string, unknown> | null>;
  authUserId: (req: Request) => number | null;
  isAdminUser: (uid: number | null) => boolean;
  botToken: string;
  webhookSecret?: string;
  allowedOrigins: string[];
  publicBaseUrl: string;
  googleClientId: string;
  googleClientSecret: string;
}

export async function handleAuthOAuthRoutes(
  ctx: AuthOAuthRoutesContext
): Promise<Response | null> {
  const {
    req,
    path,
    url,
    sendJson,
    readJson,
    authUserId,
    isAdminUser,
    botToken,
    webhookSecret = '',
    allowedOrigins,
    publicBaseUrl,
    googleClientId,
    googleClientSecret,
  } = ctx;

  // --- Auth providers discovery -------------------------------------------
  if (path === '/api/auth/providers' && req.method === 'GET') {
    const tgUser = await resolveTelegramBotUsername(botToken);
    return sendJson({
      ok: true,
      email: true,
      google: Boolean(googleClientId && googleClientSecret),
      telegram: Boolean(tgUser || cachedBotUsername),
    });
  }

  // --- In-app Account & Cloud Data Deletion (Google Play compliant) -------
  if (path === '/api/account/delete' && req.method === 'POST') {
    const uid = authUserId(req);
    if (!uid) return sendJson({ ok: false, error: 'unauthorized' }, 401);
    const body = await readJson(req, 2_000);
    if (body?.confirm !== 'DELETE') {
      return sendJson({ ok: false, error: 'confirm_required' }, 400);
    }

    const clanRoleRank: Record<string, number> = {
      leader: 5,
      deputy: 4,
      officer: 3,
      veteran: 2,
      member: 1,
    };
    const normRole = (raw: unknown): string =>
      raw === 'deputy' || raw === 'officer' || raw === 'veteran' || raw === 'member'
        ? raw
        : 'member';

    let deleted = false;
    await withTransaction(async (tx) => {
      const [playerRes, webAccRes] = await Promise.all([
        tx.query<{ syndicate_tag: string | null }>(
          `select syndicate_tag from players where user_id = $1 for update`,
          [uid]
        ),
        tx.query<{ email: string | null }>(`select email from web_accounts where user_id = $1`, [
          uid,
        ]),
      ]);
      const pRow = playerRes.rows[0];
      if (!pRow) return;

      const prevTag = String(pRow.syndicate_tag || '')
        .trim()
        .toUpperCase()
        .slice(0, 4);
      if (prevTag) {
        const cRes = await tx.query<{ founder_user_id: string | null; member_roles: unknown }>(
          `select founder_user_id, member_roles from clans where tag = $1`,
          [prevTag]
        );
        const clanRow = cRes.rows[0];
        if (clanRow) {
          const isFounder = String(clanRow.founder_user_id || '') === String(uid);
          const nextRoles =
            clanRow.member_roles &&
            typeof clanRow.member_roles === 'object' &&
            !Array.isArray(clanRow.member_roles)
              ? { ...(clanRow.member_roles as Record<string, unknown>) }
              : {};
          delete nextRoles[String(uid)];
          if (isFounder) {
            const others = await tx.query<{
              user_id: string;
              display_name: string | null;
              season_points: number;
              net_worth: number;
              clan_joined_at: string | null;
              created_at: string | null;
            }>(
              `select user_id, display_name, season_points, net_worth, clan_joined_at, created_at
               from players
               where syndicate_tag = $1 and user_id <> $2 and is_banned = false`,
              [prevTag, uid]
            );
            if (others.rows.length === 0) {
              await tx.query(
                `delete from chat_messages where channel = 'clan' and clan_tag = $1`,
                [prevTag]
              );
              await tx.query(`delete from clan_invites where clan_tag = $1`, [prevTag]);
              await tx.query(`delete from clans where tag = $1`, [prevTag]);
            } else {
              const candidates = others.rows.map((cand) => {
                const roleId = normRole(nextRoles[String(cand.user_id)]);
                const rank = clanRoleRank[roleId] || 1;
                const joinedIso =
                  cand.clan_joined_at || cand.created_at || '9999-12-31T00:00:00.000Z';
                const joinedMs = Number.isFinite(Date.parse(String(joinedIso)))
                  ? Date.parse(String(joinedIso))
                  : Number.MAX_SAFE_INTEGER;
                return { ...cand, rank, joinedMs };
              });
              candidates.sort(
                (a, b) =>
                  b.rank - a.rank ||
                  a.joinedMs - b.joinedMs ||
                  Number(b.season_points || 0) - Number(a.season_points || 0) ||
                  Number(b.net_worth || 0) - Number(a.net_worth || 0)
              );
              const successor = candidates[0];
              delete nextRoles[String(successor.user_id)];
              await tx.query(
                `update clans set founder_user_id = $2, founder_name = $3, member_roles = $4::jsonb where tag = $1`,
                [
                  prevTag,
                  successor.user_id,
                  String(successor.display_name || 'CryptoBum'),
                  JSON.stringify(nextRoles),
                ]
              );
            }
          } else {
            await tx.query(`update clans set member_roles = $2::jsonb where tag = $1`, [
              prevTag,
              JSON.stringify(nextRoles),
            ]);
          }
        }
      }

      const webEmail = String(webAccRes.rows[0]?.email || '')
        .trim()
        .toLowerCase();
      if (webEmail) {
        await tx.query(`delete from email_verification_codes where email = $1`, [webEmail]);
      }
      await tx.query(
        `delete from clan_invites where invitee_user_id = $1 or inviter_user_id = $1`,
        [uid]
      );
      await tx.query(
        `update p2p_orders set status = 'cancelled', updated_at = now() where maker_user_id = $1 and status = 'open'`,
        [uid]
      );
      await tx.query(
        `update p2p_settlements set claimed_at = now() where user_id = $1 and claimed_at is null`,
        [uid]
      );
      await tx.query(`delete from players where user_id = $1`, [uid]);
      deleted = true;
    });

    if (!deleted) {
      return sendJson({ ok: false, error: 'player_not_found' }, 404);
    }
    return sendJson({ ok: true, deleted: true });
  }

  // --- Telegram bot deep-link login ---------------------------------------
  if (path === '/api/auth/telegram-link/start' && req.method === 'POST') {
    const body = (await readJson(req, 4_000)) || {};
    const botUsername = await resolveTelegramBotUsername(botToken);
    if (!botUsername) {
      return sendJson({ ok: false, error: 'bot_username_unavailable' }, 503);
    }

    const serverRegionTag = resolveServerRegionTag(publicBaseUrl);
    const code = `${serverRegionTag}_${generateAuthLinkCode()}`;
    const codeHash = sha256Hex(code);
    const startParam =
      typeof body.startParam === 'string' ? body.startParam.trim().slice(0, 80) : '';

    await db.query(
      `insert into telegram_auth_links (code_hash, status, start_param, expires_at)
       values ($1, 'pending', $2, now() + interval '30 minutes')`,
      [codeHash, startParam]
    );

    return sendJson({
      ok: true,
      code,
      botUrl: `https://t.me/${botUsername}?start=auth_${code}`,
      expiresInSec: 1800,
    });
  }

  // Bridge approval from main bot webhook (e.g. Supabase telegram-webhook forwarding auth_ru_...)
  if (path === '/api/auth/telegram-link/bridge-approve' && req.method === 'POST') {
    const provided = req.headers.get('x-telegram-bot-api-secret-token') || '';
    const a = Buffer.from(provided, 'utf8');
    const b = Buffer.from(webhookSecret, 'utf8');
    if (!webhookSecret || !provided || a.length !== b.length || !timingSafeEqual(a, b)) {
      return sendJson({ ok: false, error: 'forbidden' }, 403);
    }
    const body = await readJson(req, 8_000);
    if (!body) return sendJson({ ok: false, error: 'invalid_request' }, 400);
    const rawCode = typeof body.rawCode === 'string' ? body.rawCode.trim() : '';
    const tgUserId = Number(body.tgUserId);
    if (!rawCode || !Number.isSafeInteger(tgUserId) || tgUserId <= 0) {
      return sendJson({ ok: false, error: 'invalid_payload' }, 400);
    }
    const username = typeof body.username === 'string' ? body.username : '';
    const displayName = typeof body.displayName === 'string' ? body.displayName : 'CryptoBum';
    const startParam = typeof body.startParam === 'string' ? body.startParam : '';
    const result = await approveTelegramAuthLinkFromWebhook({
      rawCode,
      tgUserId,
      username,
      displayName,
      startParam,
    });
    return sendJson({ ok: result.ok, status: result.status });
  }

  if (path === '/api/auth/telegram-link/poll' && req.method === 'POST') {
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
      start_param: string;
      link_to_user_id: string | number | null;
      expires_at: string | Date;
    }>(
      `select status, tg_user_id, tg_username, tg_display_name, start_param, link_to_user_id, expires_at
       from telegram_auth_links where code_hash = $1`,
      [codeHash]
    );
    const linkRow = linkRes.rows[0];
    const expMs = linkRow?.expires_at ? Date.parse(String(linkRow.expires_at)) || 0 : 0;
    if (
      !linkRow ||
      linkRow.status === 'consumed' ||
      expMs <= Date.now() ||
      linkRow.link_to_user_id !== null
    ) {
      return sendJson({ ok: false, status: 'expired' });
    }
    if (linkRow.status === 'pending') {
      return sendJson({ ok: true, status: 'pending' });
    }

    const consumeRes = await db.query<{
      tg_user_id: string | number;
      tg_username: string | null;
      tg_display_name: string | null;
      start_param: string;
    }>(
      `update telegram_auth_links
       set status = 'consumed'
       where code_hash = $1 and status = 'approved' and link_to_user_id is null
       returning tg_user_id, tg_username, tg_display_name, start_param`,
      [codeHash]
    );
    const consumed = consumeRes.rows[0];
    const tgUid = Number(consumed?.tg_user_id);
    if (!consumed || !Number.isSafeInteger(tgUid) || tgUid <= 0) {
      return sendJson({ ok: false, status: 'expired' });
    }

    const identity: PlayerIdentity = {
      id: tgUid,
      username: typeof consumed.tg_username === 'string' ? consumed.tg_username.slice(0, 64) : '',
      displayName:
        typeof consumed.tg_display_name === 'string' && consumed.tg_display_name.trim()
          ? consumed.tg_display_name.trim().slice(0, 128)
          : typeof consumed.tg_username === 'string' && consumed.tg_username
            ? consumed.tg_username.slice(0, 64)
            : 'CryptoBum',
      ...(consumed.start_param ? { startParam: consumed.start_param.slice(0, 80) } : {}),
    };

    const sessionRes = await issueTelegramPlayerSession(identity, isAdminUser);
    if (!sessionRes.ok) {
      return sendJson({ error: 'account_banned', reason: sessionRes.reason }, 403);
    }

    const saveRes = await db.query<{ state: unknown; coins: unknown; updated_at: string }>(
      `select state, coins, updated_at from saves where user_id = $1`,
      [sessionRes.user.id]
    );
    const saveRow = saveRes.rows[0] ?? null;
    const playerSave =
      saveRow && saveRow.state && typeof saveRow.state === 'object' && !Array.isArray(saveRow.state)
        ? {
            state: saveRow.state,
            coins: Array.isArray(saveRow.coins) ? saveRow.coins : [],
            updated_at: saveRow.updated_at,
          }
        : null;

    return sendJson({
      ok: true,
      status: 'approved',
      token: sessionRes.token,
      user: sessionRes.user,
      referralCode: sessionRes.referralCode,
      nicknameChanges: sessionRes.nicknameChanges,
      nicknameChangesLeft: sessionRes.nicknameChangesLeft,
      isNewAccount: sessionRes.isNewAccount,
      isAdmin: sessionRes.isAdmin,
      mode: sessionRes.mode,
      save: playerSave,
    });
  }

  // --- Direct Google OAuth 2.0 (standalone server, no Supabase required) -
  if (path === '/api/auth/google/start' && req.method === 'GET') {
    if (!googleClientId || !googleClientSecret) {
      return sendJson({ ok: false, error: 'google_not_configured' }, 503);
    }
    const redirectTo = url.searchParams.get('redirect_to') || '';
    if (!isAllowedOAuthRedirect(redirectTo, allowedOrigins)) {
      return sendJson({ ok: false, error: 'invalid_redirect_to' }, 400);
    }

    const callbackOrigin = publicBaseUrl || url.origin;
    const callbackUrl = `${callbackOrigin}/api/auth/google/callback`;
    const state = signBridgeToken({ r: redirectTo }, 600);
    const params = new URLSearchParams({
      client_id: googleClientId,
      redirect_uri: callbackUrl,
      response_type: 'code',
      scope: 'openid email profile',
      prompt: 'select_account',
      state,
    });
    return Response.redirect(
      `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`,
      302
    );
  }

  if (path === '/api/auth/google/callback' && req.method === 'GET') {
    if (!googleClientId || !googleClientSecret) {
      return sendJson({ ok: false, error: 'google_not_configured' }, 503);
    }
    const code = url.searchParams.get('code') || '';
    const stateRaw = url.searchParams.get('state') || '';
    const stateData = verifyBridgeToken<{ r?: string; linkHash?: string }>(stateRaw);
    const linkHash = typeof stateData?.linkHash === 'string' ? stateData.linkHash : '';
    const redirectTo = typeof stateData?.r === 'string' ? stateData.r : '';
    if (!linkHash && (!redirectTo || !isAllowedOAuthRedirect(redirectTo, allowedOrigins))) {
      return sendJson({ ok: false, error: 'invalid_oauth_state' }, 400);
    }
    if (!code) {
      if (linkHash) return renderGoogleLinkResultPage(false, 'access_denied');
      return Response.redirect(`${redirectTo}#error=access_denied`, 302);
    }

    const callbackOrigin = publicBaseUrl || url.origin;
    const callbackUrl = `${callbackOrigin}/api/auth/google/callback`;
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      signal: AbortSignal.timeout(8_000),
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: googleClientId,
        client_secret: googleClientSecret,
        redirect_uri: callbackUrl,
        grant_type: 'authorization_code',
      }).toString(),
    });
    const tokenJson = (await tokenRes.json().catch(() => null)) as {
      access_token?: string;
    } | null;
    if (!tokenRes.ok || !tokenJson?.access_token) {
      if (linkHash) return renderGoogleLinkResultPage(false, 'google_exchange_failed');
      return Response.redirect(`${redirectTo}#error=google_exchange_failed`, 302);
    }

    const userRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      signal: AbortSignal.timeout(8_000),
      headers: { Authorization: `Bearer ${tokenJson.access_token}` },
    });
    const gUser = (await userRes.json().catch(() => null)) as {
      sub?: string;
      email?: string;
      email_verified?: boolean;
      name?: string;
    } | null;
    if (!userRes.ok || !gUser?.sub || !gUser?.email || !gUser.email_verified) {
      if (linkHash) return renderGoogleLinkResultPage(false, 'email_not_verified');
      return Response.redirect(`${redirectTo}#error=email_not_verified`, 302);
    }

    if (linkHash) {
      const linkResult = await completeGoogleLinkFromCallback({
        linkCodeHash: linkHash,
        subId: String(gUser.sub).slice(0, 64),
        email: normalizeWebEmail(gUser.email),
      });
      return renderGoogleLinkResultPage(linkResult.ok, linkResult.error);
    }

    const bridgeToken = signBridgeToken(
      {
        kind: 'google_userinfo',
        sub: String(gUser.sub).slice(0, 64),
        email: normalizeWebEmail(gUser.email),
        name: typeof gUser.name === 'string' ? gUser.name.slice(0, 128) : '',
      },
      180
    );
    return Response.redirect(
      `${redirectTo}#access_token=${encodeURIComponent(bridgeToken)}`,
      302
    );
  }

  if (path === '/api/auth/google' && req.method === 'POST') {
    const body = await readJson(req, 12_000);
    const accessToken = typeof body?.accessToken === 'string' ? body.accessToken.trim() : '';
    if (!accessToken || accessToken.length > 8_000) {
      return sendJson({ ok: false, error: 'google_token_invalid' }, 400);
    }

    let subId = '';
    let email = '';
    let rawMetaName = '';

    const bridge = verifyBridgeToken<{
      kind?: string;
      sub?: string;
      email?: string;
      name?: string;
    }>(accessToken);

    if (bridge && bridge.kind === 'google_userinfo') {
      subId = String(bridge.sub || '').trim().slice(0, 64);
      email = normalizeWebEmail(bridge.email);
      rawMetaName = typeof bridge.name === 'string' ? bridge.name : '';
    } else {
      if (!googleClientId) {
        return sendJson({ ok: false, error: 'google_not_configured' }, 503);
      }
      const tokenInfoRes = await fetch(
        `https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(accessToken)}`,
        { signal: AbortSignal.timeout(8_000) }
      );
      if (!tokenInfoRes.ok) {
        return sendJson({ ok: false, error: 'google_token_invalid' }, 401);
      }
      const tokenInfo = (await tokenInfoRes.json().catch(() => null)) as {
        aud?: string;
        azp?: string;
      } | null;
      if (
        !tokenInfo ||
        (tokenInfo.aud !== googleClientId && tokenInfo.azp !== googleClientId)
      ) {
        return sendJson({ ok: false, error: 'google_token_audience_mismatch' }, 401);
      }

      const userRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
        signal: AbortSignal.timeout(8_000),
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!userRes.ok) {
        return sendJson({ ok: false, error: 'google_token_invalid' }, 401);
      }
      const gUser = (await userRes.json().catch(() => null)) as {
        sub?: string;
        email?: string;
        email_verified?: boolean;
        name?: string;
      } | null;
      if (!gUser?.email_verified) {
        return sendJson({ ok: false, error: 'email_not_verified' }, 403);
      }
      subId = typeof gUser.sub === 'string' ? gUser.sub.trim().slice(0, 64) : '';
      email = normalizeWebEmail(gUser.email);
      rawMetaName = typeof gUser.name === 'string' ? gUser.name : '';
    }

    if (!isValidWebEmail(email) || !subId) {
      return sendJson({ ok: false, error: 'invalid_email' }, 400);
    }

    const existing = await resolveUserIdForGoogle(subId, email);
    if (existing) {
      if (existing.isBanned) {
        return sendJson(
          { error: 'account_banned', reason: existing.cheatReason || 'integrity_violation' },
          403
        );
      }
      const uid = existing.userId;
      const referralCode =
        typeof existing.referralCode === 'string' && existing.referralCode
          ? existing.referralCode
          : generateReferralCode(uid, 0);
      const displayName =
        typeof existing.displayName === 'string' && existing.displayName
          ? existing.displayName
          : sanitizeWebDisplayName(rawMetaName, email);
      const nicknameChanges = Math.max(
        0,
        Math.min(1, Math.trunc(Number(existing.nicknameChanges) || 0))
      );

      await Promise.all([
        existing.source === 'web_account'
          ? db.query(`update web_accounts set last_login_at = now() where user_id = $1`, [uid])
          : Promise.resolve(),
        db.query(`update players set updated_at = now() where user_id = $1`, [uid]),
      ]);

      return sendJson({
        ok: true,
        token: signToken(uid),
        user: { id: uid, username: '', displayName, email },
        referralCode,
        nicknameChanges,
        nicknameChangesLeft: Math.max(0, 1 - nicknameChanges),
        isNewAccount: false,
        isAdmin: isAdminUser(uid),
        mode: DEV_MODE ? 'dev' : 'prod',
      });
    }

    const seqRes = await db.query<{ id: string }>(`select nextval('web_user_id_seq')::text as id`);
    const newUserId = Number(seqRes.rows[0]?.id || 0);
    const displayName = sanitizeWebDisplayName(rawMetaName, email);
    const authSeasonNum = getCurrentSeasonNum();
    const incomingSource = normalizeTrafficSourceTag(
      typeof body?.startParam === 'string' ? body.startParam : ''
    );
    const referralCode = generateReferralCode(newUserId, 0);

    await withTransaction(async (tx) => {
      await tx.query(
        `insert into players (user_id, username, display_name, referral_code, traffic_source, season_number)
         values ($1, null, $2, $3, $4, $5)`,
        [newUserId, displayName, referralCode, incomingSource, authSeasonNum]
      );
      await tx.query(
        `insert into web_accounts (user_id, email, password_hash) values ($1, $2, $3)`,
        [newUserId, email, `oauth:google:${subId}`]
      );
    });

    return sendJson({
      ok: true,
      token: signToken(newUserId),
      user: { id: newUserId, username: '', displayName, email },
      referralCode,
      nicknameChanges: 0,
      nicknameChangesLeft: 1,
      isNewAccount: true,
      isAdmin: isAdminUser(newUserId),
      mode: DEV_MODE ? 'dev' : 'prod',
    });
  }

  // Non-mutating check whether a Telegram Mini App user already has an account/save on this server
  if (path === '/api/auth/telegram-probe' && req.method === 'POST') {
    const body = await readJson(req, 20_000);
    const initData = typeof body?.initData === 'string' ? body.initData : '';
    const identity = initData ? validateInitData(initData, botToken) : null;
    if (!identity) {
      return sendJson({ ok: false, error: 'invalid_init_data' }, 401);
    }
    const probeUid = await resolveUserIdForTelegram(identity.id);
    const [playerRes, saveRes] = await Promise.all([
      db.query<{
        display_name: string | null;
        net_worth: number | null;
        balance: number | null;
        stars_balance: number | null;
        migrated_from_region: string | null;
        exported_to_region: string | null;
      }>(
        `select display_name, net_worth, balance, stars_balance, migrated_from_region, exported_to_region
         from players where user_id = $1`,
        [probeUid]
      ),
      db.query<{ state: Record<string, unknown> | null }>(
        `select state from saves where user_id = $1`,
        [probeUid]
      ),
    ]);
    const p = playerRes.rows[0] || null;
    const s = saveRes.rows[0]?.state || null;
    const summary = hasMeaningfulTransferSave(p, s);
    const stateMigrated =
      typeof s?.migratedFromRegion === 'string' && s.migratedFromRegion
        ? s.migratedFromRegion
        : null;
    const stateExported =
      typeof s?.exportedToRegion === 'string' && s.exportedToRegion ? s.exportedToRegion : null;
    const migratedFromRegion = p?.migrated_from_region || stateMigrated || null;
    const exportedToRegion = p?.exported_to_region || stateExported || null;
    const legacyTransferEligible = Boolean(
      summary.hasSave && !migratedFromRegion && !exportedToRegion
    );
    return sendJson({
      ok: true,
      exists: Boolean(p),
      hasSave: summary.hasSave,
      day: summary.day,
      netWorth: summary.netWorth,
      starsBalance: summary.starsBalance,
      nick: p?.display_name || identity.displayName,
      legacyTransferEligible,
      migratedFromRegion,
      exportedToRegion,
    });
  }

  return null;
}
