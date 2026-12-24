import {
  db,
  withTransaction,
} from '../db';
import {
  DEV_MODE,
  signToken,
  validateInitData,
} from '../auth';
import { generateReferralCode } from '../extraRoutes';
import { settleOfflineSpotLimitOrdersForUser } from '../offlineLimits';
import { resolveUserIdForTelegram } from './accountLinkRoutes';
import { touchPlayerPresence } from './shared';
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
  normalizeLoginIdentifier,
  normalizeWebEmail,
  validateAndNormalizeAccountNickname,
  verifyEmailOtpCode,
  verifyWebPassword,
} from '../webAuth';
import { normalizeTrafficSourceTag } from '../../src/core/attribution';
import { sharedServerMarket } from '../../src/core/marketFeed';

export interface AuthRouteContext {
  req: Request;
  path: string;
  sendJson: (data: unknown, status?: number) => Response;
  readJson: (req: Request, maxBytes: number) => Promise<Record<string, unknown> | null>;
  isProduction: boolean;
  marketSecret: string;
  botToken: string;
  resendApiKey: string;
  authEmailFrom: string;
  isAdminUser: (uid: number | null) => boolean;
}

const webLoginFailures = new Map<string, number[]>();
const MAX_WEB_LOGIN_TRACKED_EMAILS = 2000;
export function pruneWebLoginFailures(nowMs = Date.now()): void {
  for (const [k, list] of webLoginFailures.entries()) {
    const recent = list.filter((ts) => nowMs - ts < 300_000);
    if (recent.length === 0) webLoginFailures.delete(k);
    else if (recent.length !== list.length) webLoginFailures.set(k, recent);
  }
  while (webLoginFailures.size > MAX_WEB_LOGIN_TRACKED_EMAILS) {
    const oldestKey = webLoginFailures.keys().next().value;
    if (oldestKey === undefined) break;
    webLoginFailures.delete(oldestKey);
  }
}
function isLocalWebLoginLimited(email: string, nowMs = Date.now()): boolean {
  const prev = webLoginFailures.get(email);
  if (!prev || prev.length === 0) return false;
  const recent = prev.filter((ts) => nowMs - ts < 300_000);
  if (recent.length !== prev.length) {
    if (recent.length === 0) webLoginFailures.delete(email);
    else webLoginFailures.set(email, recent);
  }
  return recent.length >= 8;
}
function recordLocalWebLoginFailure(email: string, nowMs = Date.now()): void {
  if (webLoginFailures.size >= MAX_WEB_LOGIN_TRACKED_EMAILS && !webLoginFailures.has(email)) {
    pruneWebLoginFailures(nowMs);
  }
  const prev = (webLoginFailures.get(email) || []).filter((ts) => nowMs - ts < 300_000);
  prev.push(nowMs);
  webLoginFailures.set(email, prev);
}

export async function handleAuthRoutes(ctx: AuthRouteContext): Promise<Response | null> {
  const {
    req,
    path,
    sendJson,
    readJson,
    isProduction: IS_PRODUCTION,
    marketSecret: MARKET_SECRET,
    botToken: BOT_TOKEN,
    resendApiKey: RESEND_API_KEY,
    authEmailFrom: AUTH_EMAIL_FROM,
    isAdminUser,
  } = ctx;
  void BOT_TOKEN;
      // --- auth -------------------------------------------------------------
      // Валидирует initData (в проде) или выдаёт dev-сессию, затем возвращает токен.
      if (path === '/api/auth' && req.method === 'POST') {
        const body = await readJson(req, 20_000);
        if (!body) return sendJson({ error: 'invalid_request' }, 400);

        const initData = typeof body.initData === 'string' ? body.initData : '';
        let identity = initData ? validateInitData(initData) : null;

        if (!identity && DEV_MODE) {
          const devUser = body.devUser && typeof body.devUser === 'object'
            ? (body.devUser as Record<string, unknown>)
            : {};
          const id = Number(devUser.id || 1);
          if (!Number.isSafeInteger(id) || id <= 0) return sendJson({ error: 'invalid_dev_user' }, 400);
          identity = {
            id,
            username: typeof devUser.username === 'string' ? devUser.username.slice(0, 64) : 'dev_player',
            displayName: typeof devUser.displayName === 'string' ? devUser.displayName.slice(0, 128) : 'Тестовый Бомж',
          };
        }

        if (!identity) return sendJson({ error: 'invalid_init_data' }, 401);

        const incomingSource = normalizeTrafficSourceTag(
          identity.startParam || (typeof body.startParam === 'string' ? body.startParam : '')
        );

        const authSeasonNum =
          Math.floor(Math.max(0, Date.now() - Date.UTC(2026, 10, 16, 0, 0, 0)) / (21 * 86_400_000)) + 1;

        const primaryUserId = await resolveUserIdForTelegram(identity.id);
        const isLinkedWebPrimary = primaryUserId !== identity.id;

        const prevPlayerRes = await db.query<{
          display_name: string | null;
          username: string | null;
          nickname_changes: number | null;
          referral_code: string | null;
          is_banned: boolean;
          cheat_reason: string | null;
        }>(
          `select display_name, username, nickname_changes, referral_code, is_banned, cheat_reason from players where user_id = $1`,
          [primaryUserId]
        );
        const prevPlayer = prevPlayerRes.rows[0] || null;
        if (prevPlayer?.is_banned) {
          return sendJson(
            {
              error: 'account_banned',
              reason: prevPlayer.cheat_reason || 'integrity_violation',
            },
            403
          );
        }
        const isNewAccount = !prevPlayer;
        const nicknameChanges = Math.max(0, Math.min(1, Math.trunc(Number(prevPlayer?.nickname_changes) || 0)));
        const effectiveDisplayName =
          isLinkedWebPrimary && typeof prevPlayer?.display_name === 'string' && prevPlayer.display_name.trim()
            ? prevPlayer.display_name.trim()
            : nicknameChanges > 0 && typeof prevPlayer?.display_name === 'string' && prevPlayer.display_name.trim()
              ? prevPlayer.display_name.trim()
              : identity.displayName;

        const referralCode =
          isLinkedWebPrimary && prevPlayer?.referral_code
            ? prevPlayer.referral_code
            : generateReferralCode(primaryUserId, 0);
        const upsertPlayerRes = isLinkedWebPrimary
          ? await db.query<{
              is_banned: boolean;
              cheat_reason: string | null;
              display_name: string;
              nickname_changes: number;
              referral_code: string | null;
            }>(
              `update players set updated_at = now() where user_id = $1
               returning is_banned, cheat_reason, display_name, nickname_changes, referral_code`,
              [primaryUserId]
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
                 referral_code = coalesce(nullif(players.referral_code, ''), excluded.referral_code),
                 traffic_source = coalesce(nullif(players.traffic_source, ''), excluded.traffic_source),
                 updated_at = now()
               returning is_banned, cheat_reason, display_name, nickname_changes, referral_code`,
              [primaryUserId, identity.username, effectiveDisplayName, referralCode, incomingSource, authSeasonNum]
            );
        const finalRow = upsertPlayerRes.rows[0];
        if (finalRow?.is_banned) {
          return sendJson(
            {
              error: 'account_banned',
              reason: finalRow.cheat_reason || 'integrity_violation',
            },
            403
          );
        }
        const finalNicknameChanges = Math.max(0, Math.min(1, Math.trunc(Number(finalRow?.nickname_changes) || 0)));
        const finalDisplayName = finalRow?.display_name || effectiveDisplayName;

        const settledAuth = await settleOfflineSpotLimitOrdersForUser(
          withTransaction,
          primaryUserId,
          sharedServerMarket,
          MARKET_SECRET,
          Date.now()
        ).catch(() => null);
        const playerSave = settledAuth?.save
          ? settledAuth.save
          : await db
              .query<{ state: unknown; coins: unknown; updated_at: string }>(
                `select state, coins, updated_at from saves where user_id = $1`,
                [primaryUserId]
              )
              .then((saveRes) => {
                const saveRow = saveRes.rows[0] ?? null;
                return saveRow &&
                  saveRow.state &&
                  typeof saveRow.state === 'object' &&
                  !Array.isArray(saveRow.state)
                  ? {
                      state: saveRow.state,
                      coins: Array.isArray(saveRow.coins) ? saveRow.coins : [],
                      updated_at: saveRow.updated_at,
                    }
                  : null;
              });

        return sendJson({
          token: signToken(primaryUserId),
          user: {
            ...identity,
            id: primaryUserId,
            username: isLinkedWebPrimary ? (prevPlayer?.username || '') : identity.username,
            displayName: finalDisplayName,
          },
          referralCode: finalRow?.referral_code || referralCode,
          nicknameChanges: finalNicknameChanges,
          nicknameChangesLeft: Math.max(0, 1 - finalNicknameChanges),
          isNewAccount,
          isAdmin: isAdminUser(primaryUserId),
          mode: DEV_MODE ? 'dev' : 'prod',
          save: playerSave,
          ...(settledAuth && settledAuth.filledCount > 0
            ? { offlineLimitFills: settledAuth.filledOrders }
            : {}),
          ...(settledAuth?.futuresClose ? { offlineFuturesClose: settledAuth.futuresClose } : {}),
        });
      }

      if (path === '/api/auth/send-code' && req.method === 'POST') {
        const body = await readJson(req, 4_000);
        if (!body) return sendJson({ ok: false, error: 'invalid_request' }, 400);

        const email = normalizeWebEmail(body.email);
        if (!isValidWebEmail(email)) return sendJson({ ok: false, error: 'invalid_email' }, 400);
        if (isLocalWebLoginLimited(`otp:${email}`)) {
          return sendJson({ ok: false, error: 'too_many_attempts' }, 429);
        }

        const existingAcc = await db.query<{ user_id: string }>(
          `select user_id from web_accounts where email = $1`,
          [email]
        );
        if (existingAcc.rows.length > 0) {
          return sendJson({ ok: false, error: 'email_taken' }, 409);
        }

        const existingOtp = await db.query<{ last_sent_at: string; sent_count: number }>(
          `select last_sent_at, sent_count from email_verification_codes where email = $1`,
          [email]
        );
        const prevRow = existingOtp.rows[0];
        if (prevRow?.last_sent_at) {
          const elapsedMs = Date.now() - Date.parse(String(prevRow.last_sent_at));
          if (Number.isFinite(elapsedMs) && elapsedMs < EMAIL_OTP_COOLDOWN_MS) {
            const retryAfterSec = Math.max(1, Math.ceil((EMAIL_OTP_COOLDOWN_MS - elapsedMs) / 1000));
            return sendJson({ ok: false, error: 'code_cooldown', retryAfterSec }, 429);
          }
        }

        const otpCode = generateEmailOtpCode();
        const codeHash = await hashEmailOtpCode(email, otpCode);
        const expiresAtIso = new Date(Date.now() + EMAIL_OTP_TTL_MS).toISOString();
        const langEn = body.lang === 'en';

        if (!RESEND_API_KEY) {
          if (DEV_MODE && !IS_PRODUCTION) {
            console.log(`[auth/send-code][DEV] Verification code for ${email}: ${otpCode}`);
          } else {
            return sendJson({ ok: false, error: 'email_service_not_configured' }, 503);
          }
        } else {
          const subject = langEn
            ? `CryptoHobo verification code: ${otpCode}`
            : `Код подтверждения CryptoHobo: ${otpCode}`;
          const textBody = langEn
            ? `Your CryptoHobo registration code is: ${otpCode}\n\nThis code expires in 10 minutes. If you did not request it, ignore this email.`
            : `Ваш код для регистрации в CryptoHobo: ${otpCode}\n\nКод действует 10 минут. Если вы не запрашивали регистрацию, просто проигнорируйте это письмо.`;
          const htmlBody = `<div style="font-family:Arial,sans-serif;max-width:440px;margin:0 auto;padding:24px;background:#0b101b;color:#e2e8f0;border-radius:14px;border:1px solid #1e293b;">
            <h2 style="margin:0 0 8px;color:#34d399;font-size:20px;">CryptoHobo</h2>
            <p style="margin:0 0 18px;color:#cbd5e1;font-size:14px;">${langEn ? 'Enter this 6-digit code in the app to confirm your email:' : 'Введи этот 6-значный код в приложении, чтобы подтвердить почту:'}</p>
            <div style="font-size:32px;font-weight:900;letter-spacing:8px;text-align:center;padding:14px 18px;background:#0f172a;border:1px solid #334155;border-radius:12px;color:#ffffff;">${otpCode}</div>
            <p style="margin:18px 0 0;color:#64748b;font-size:12px;">${langEn ? 'Valid for 10 minutes. Never share this code with anyone.' : 'Код действует 10 минут. Никому его не сообщай.'}</p>
          </div>`;

          try {
            const mailRes = await fetch('https://api.resend.com/emails', {
              method: 'POST',
              signal: AbortSignal.timeout(7_000),
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${RESEND_API_KEY}`,
              },
              body: JSON.stringify({
                from: AUTH_EMAIL_FROM,
                to: [email],
                subject,
                text: textBody,
                html: htmlBody,
              }),
            });
            if (!mailRes.ok) {
              const errBody = await mailRes.text().catch(() => '');
              console.error(`[auth/send-code] Resend HTTP ${mailRes.status}: ${errBody.slice(0, 240)}`);
              return sendJson({ ok: false, error: 'email_send_failed' }, 502);
            }
          } catch (mailErr) {
            console.error('[auth/send-code] Resend request failed:', mailErr);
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
        recordLocalWebLoginFailure(`otp:${email}`);

        return sendJson({
          ok: true,
          cooldownSec: Math.round(EMAIL_OTP_COOLDOWN_MS / 1000),
          ...(DEV_MODE && !IS_PRODUCTION && !RESEND_API_KEY ? { devCode: otpCode } : {}),
        });
      }

      if (path === '/api/auth/register' && req.method === 'POST') {
        const body = await readJson(req, 8_000);
        if (!body) return sendJson({ ok: false, error: 'invalid_request' }, 400);

        const email = normalizeWebEmail(body.email);
        if (!isValidWebEmail(email)) return sendJson({ ok: false, error: 'invalid_email' }, 400);
        if (!isValidWebPassword(body.password)) return sendJson({ ok: false, error: 'weak_password' }, 400);

        const validatedNick = validateAndNormalizeAccountNickname(body.displayName);
        if (!validatedNick.ok) {
          return sendJson({ ok: false, error: validatedNick.error }, 400);
        }
        const displayName = validatedNick.nickname;

        const [existingAcc, existingNick] = await Promise.all([
          db.query<{ user_id: string }>(`select user_id from web_accounts where email = $1`, [email]),
          db.query<{ user_id: string }>(
            `select user_id from players where lower(trim(display_name)) = lower(trim($1)) limit 1`,
            [displayName]
          ),
        ]);
        if (existingAcc.rows.length > 0) return sendJson({ ok: false, error: 'email_taken' }, 409);
        if (existingNick.rows.length > 0) return sendJson({ ok: false, error: 'nickname_taken' }, 409);

        const otpCode = normalizeEmailOtpCode(body.code);
        if (!isValidEmailOtpCode(otpCode)) {
          return sendJson({ ok: false, error: 'invalid_code' }, 400);
        }

        const otpRes = await db.query<{
          code_hash: string;
          attempts: number;
          expires_at: string;
        }>(
          `select code_hash, attempts, expires_at from email_verification_codes where email = $1`,
          [email]
        );
        const otpRow = otpRes.rows[0];
        if (!otpRow) {
          return sendJson({ ok: false, error: 'code_required' }, 400);
        }
        if (Number(otpRow.attempts || 0) >= EMAIL_OTP_MAX_ATTEMPTS) {
          return sendJson({ ok: false, error: 'too_many_code_attempts' }, 429);
        }
        if (Date.parse(String(otpRow.expires_at)) < Date.now()) {
          return sendJson({ ok: false, error: 'code_expired' }, 400);
        }
        const otpOk = await verifyEmailOtpCode(email, otpCode, otpRow.code_hash);
        if (!otpOk) {
          await db.query(
            `update email_verification_codes set attempts = least(20, attempts + 1) where email = $1`,
            [email]
          );
          return sendJson({ ok: false, error: 'invalid_code' }, 400);
        }

        const seqRes = await db.query<{ id: string }>(`select nextval('web_user_id_seq')::text as id`);
        const newUserId = Number(seqRes.rows[0]?.id || 0);
        const incomingSource = normalizeTrafficSourceTag(
          typeof body.startParam === 'string' ? body.startParam : ''
        );
        const authSeasonNum =
          Math.floor(Math.max(0, Date.now() - Date.UTC(2026, 10, 16, 0, 0, 0)) / (21 * 86_400_000)) + 1;
        const passwordHash = await hashWebPassword(body.password);
        const referralCode = generateReferralCode(newUserId, 0);

        await withTransaction(async (tx) => {
          await tx.query(
            `insert into players (user_id, username, display_name, referral_code, traffic_source, season_number)
             values ($1, null, $2, $3, $4, $5)`,
            [newUserId, displayName, referralCode, incomingSource, authSeasonNum]
          );
          await tx.query(
            `insert into web_accounts (user_id, email, password_hash) values ($1, $2, $3)`,
            [newUserId, email, passwordHash]
          );
          await tx.query(`delete from email_verification_codes where email = $1`, [email]);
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

      if (path === '/api/auth/login' && req.method === 'POST') {
        const body = await readJson(req, 8_000);
        if (!body) return sendJson({ ok: false, error: 'invalid_request' }, 400);

        const rawIdent =
          typeof body.identifier === 'string' && body.identifier.trim()
            ? body.identifier
            : body.email;
        const parsedIdent = normalizeLoginIdentifier(rawIdent);
        const password = typeof body.password === 'string' ? body.password : '';
        if (!parsedIdent || !password || password.length > 128) {
          return sendJson({ ok: false, error: 'invalid_credentials' }, 401);
        }
        const rateKey = `${parsedIdent.kind}:${parsedIdent.value.toLowerCase()}`;
        if (isLocalWebLoginLimited(rateKey)) {
          return sendJson({ ok: false, error: 'too_many_attempts' }, 429);
        }

        const accRes =
          parsedIdent.kind === 'email'
            ? await db.query<{
                user_id: string;
                email: string;
                password_hash: string;
                display_name: string;
                nickname_changes: number | null;
                referral_code: string | null;
                is_banned: boolean;
                cheat_reason: string | null;
              }>(
                `select w.user_id::text, w.email, w.password_hash, p.display_name, p.nickname_changes, p.referral_code, p.is_banned, p.cheat_reason
                 from web_accounts w
                 join players p on p.user_id = w.user_id
                 where w.email = $1`,
                [parsedIdent.value]
              )
            : await db.query<{
                user_id: string;
                email: string;
                password_hash: string;
                display_name: string;
                nickname_changes: number | null;
                referral_code: string | null;
                is_banned: boolean;
                cheat_reason: string | null;
              }>(
                `select w.user_id::text, w.email, w.password_hash, p.display_name, p.nickname_changes, p.referral_code, p.is_banned, p.cheat_reason
                 from web_accounts w
                 join players p on p.user_id = w.user_id
                 where lower(trim(p.display_name)) = lower(trim($1))
                 limit 1`,
                [parsedIdent.value]
              );
        const row = accRes.rows[0];
        if (!row || !(await verifyWebPassword(password, row.password_hash))) {
          recordLocalWebLoginFailure(rateKey);
          return sendJson({ ok: false, error: 'invalid_credentials' }, 401);
        }
        if (row.is_banned) {
          return sendJson(
            { error: 'account_banned', reason: row.cheat_reason || 'integrity_violation' },
            403
          );
        }
        const uid = Number(row.user_id);
        await Promise.all([
          db.query(`update web_accounts set last_login_at = now() where user_id = $1`, [uid]),
          touchPlayerPresence(uid),
        ]);
        const nicknameChanges = Math.max(0, Math.min(1, Math.trunc(Number(row.nickname_changes) || 0)));

        const settledLogin = await settleOfflineSpotLimitOrdersForUser(
          withTransaction,
          uid,
          sharedServerMarket,
          MARKET_SECRET,
          Date.now()
        ).catch(() => null);
        const playerSave = settledLogin?.save
          ? settledLogin.save
          : await db
              .query<{ state: unknown; coins: unknown; updated_at: string }>(
                `select state, coins, updated_at from saves where user_id = $1`,
                [uid]
              )
              .then((saveRes) => {
                const saveRow = saveRes.rows[0] ?? null;
                return saveRow &&
                  saveRow.state &&
                  typeof saveRow.state === 'object' &&
                  !Array.isArray(saveRow.state)
                  ? {
                      state: saveRow.state,
                      coins: Array.isArray(saveRow.coins) ? saveRow.coins : [],
                      updated_at: saveRow.updated_at,
                    }
                  : null;
              });

        return sendJson({
          ok: true,
          token: signToken(uid),
          user: { id: uid, username: '', displayName: row.display_name, email: row.email },
          ...(row.referral_code ? { referralCode: row.referral_code } : {}),
          nicknameChanges,
          nicknameChangesLeft: Math.max(0, 1 - nicknameChanges),
          isNewAccount: false,
          isAdmin: isAdminUser(uid),
          mode: DEV_MODE ? 'dev' : 'prod',
          save: playerSave,
          ...(settledLogin && settledLogin.filledCount > 0
            ? { offlineLimitFills: settledLogin.filledOrders }
            : {}),
          ...(settledLogin?.futuresClose ? { offlineFuturesClose: settledLogin.futuresClose } : {}),
        });
      }
  return null;
}
