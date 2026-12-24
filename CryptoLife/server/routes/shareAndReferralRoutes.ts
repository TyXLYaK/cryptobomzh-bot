import { randomBytes } from 'node:crypto';
import { db } from '../db';

const REF_CODE_PATTERN = /^CB[A-Z0-9]{6,10}$/;

const PREPARED_SHARE_MAX_ITEMS = 120;
const preparedShareImages = new Map<string, { data: Buffer; expiresAt: number }>();

function prunePreparedShareImages(nowMs = Date.now()): void {
  for (const [k, v] of preparedShareImages) {
    if (v.expiresAt <= nowMs) {
      preparedShareImages.delete(k);
    }
  }
  while (preparedShareImages.size > PREPARED_SHARE_MAX_ITEMS) {
    const oldest = preparedShareImages.keys().next().value;
    if (!oldest) break;
    preparedShareImages.delete(oldest);
  }
}

export function generateReferralCode(seed: number, attempt = 0): string {
  const mixed = Math.abs((seed * 2654435761 + attempt * 1013904223) >>> 0);
  const tail = mixed.toString(36).toUpperCase().padStart(6, '0').slice(0, 6);
  const checksum = ((seed + attempt * 7) % 36).toString(36).toUpperCase();
  return `CB${tail}${checksum}`;
}

export function normalizeReferralCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export interface ShareRoutesContext {
  req: Request;
  path: string;
  url: URL;
  sendJson: (data: unknown, status?: number) => Response;
  readJson: (req: Request, maxBytes: number) => Promise<Record<string, unknown> | null>;
  authUserId: (req: Request) => number | null;
  botToken: string;
  publicBaseUrl: string;
  resolveTelegramBotUsername: (botToken: string) => Promise<string>;
}

export async function handleShareRoutes(ctx: ShareRoutesContext): Promise<Response | null> {
  const {
    req,
    path,
    url,
    sendJson,
    readJson,
    authUserId,
    botToken,
    publicBaseUrl,
    resolveTelegramBotUsername,
  } = ctx;

  // --- Prepared Telegram Mini App rich share cards (Bot API 8.0) ----------
  const shareCardMatch = path.match(/^\/api\/share\/card\/([a-f0-9]{24,48})\.jpg$/);
  if (shareCardMatch && req.method === 'GET') {
    const token = shareCardMatch[1];
    prunePreparedShareImages();
    const entry = preparedShareImages.get(token);
    if (!entry || entry.expiresAt <= Date.now()) {
      preparedShareImages.delete(token);
      return new Response('Not Found', { status: 404 });
    }
    return new Response(new Uint8Array(entry.data), {
      status: 200,
      headers: {
        'Content-Type': 'image/jpeg',
        'Content-Length': String(entry.data.byteLength),
        'Cache-Control': 'public, max-age=900',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  }

  if (path === '/api/share/prepare' && req.method === 'POST') {
    const uid = authUserId(req);
    if (!uid) return sendJson({ ok: false, error: 'unauthorized' }, 401);
    if (!botToken) return sendJson({ ok: false, error: 'bot_token_missing' }, 503);
    if (uid >= 9_000_000_000_000) {
      return sendJson({ ok: false, error: 'telegram_user_required' }, 400);
    }

    const body = (await readJson(req, 650_000)) || {};
    const rawImage = typeof body.imageBase64 === 'string' ? body.imageBase64.trim() : '';
    const cleanedB64 = rawImage.replace(/^data:image\/jpeg;base64,/i, '').replace(/\s+/g, '');
    if (!cleanedB64 || cleanedB64.length > 620_000) {
      return sendJson({ ok: false, error: 'invalid_image' }, 400);
    }
    let imgBuf: Buffer;
    try {
      imgBuf = Buffer.from(cleanedB64, 'base64');
    } catch {
      return sendJson({ ok: false, error: 'invalid_image' }, 400);
    }
    // Verify JPEG magic bytes (FF D8 FF) and bounded size
    if (
      imgBuf.byteLength < 128 ||
      imgBuf.byteLength > 450_000 ||
      imgBuf[0] !== 0xff ||
      imgBuf[1] !== 0xd8 ||
      imgBuf[2] !== 0xff
    ) {
      return sendJson({ ok: false, error: 'jpeg_required' }, 400);
    }

    const rawStartParam = typeof body.startParam === 'string' ? body.startParam.trim() : '';
    const safeStartParam = /^[a-zA-Z0-9_-]{1,64}$/.test(rawStartParam) ? rawStartParam : '';
    const caption = (typeof body.caption === 'string' ? body.caption.trim() : '').slice(0, 950);
    const buttonText =
      (typeof body.buttonText === 'string' ? body.buttonText.trim() : '').slice(0, 48) ||
      '🎮 Открыть CryptoHobo';

    const botUsername = await resolveTelegramBotUsername(botToken);
    if (!botUsername) {
      return sendJson({ ok: false, error: 'bot_username_unavailable' }, 503);
    }
    const shortName = String(process.env.TELEGRAM_APP_SHORT_NAME || '')
      .trim()
      .replace(/^\/+|\/+$/g, '');
    const baseBotUrl = shortName
      ? `https://t.me/${encodeURIComponent(botUsername)}/${encodeURIComponent(shortName)}`
      : `https://t.me/${encodeURIComponent(botUsername)}`;
    const targetUrl = safeStartParam
      ? `${baseBotUrl}?startapp=${encodeURIComponent(safeStartParam)}`
      : baseBotUrl;

    const originBase = String(publicBaseUrl || url.origin || '').trim().replace(/\/+$/, '');
    if (!/^https:\/\/(?!localhost\b|127\.0\.0\.1\b)/i.test(originBase)) {
      return sendJson({ ok: false, error: 'public_url_unavailable' }, 503);
    }

    const token = randomBytes(16).toString('hex');
    prunePreparedShareImages();
    preparedShareImages.set(token, {
      data: imgBuf,
      expiresAt: Date.now() + 15 * 60_000,
    });

    const photoUrl = `${originBase}/api/share/card/${token}.jpg`;
    try {
      const tgRes = await fetch(`https://api.telegram.org/bot${botToken}/savePreparedInlineMessage`, {
        method: 'POST',
        signal: AbortSignal.timeout(7_000),
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          user_id: uid,
          allow_user_chats: true,
          allow_bot_chats: true,
          allow_group_chats: true,
          allow_channel_chats: true,
          result: {
            type: 'photo',
            id: token,
            photo_url: photoUrl,
            thumbnail_url: photoUrl,
            photo_width: 1080,
            photo_height: 620,
            caption,
            reply_markup: {
              inline_keyboard: [[{ text: buttonText, url: targetUrl }]],
            },
          },
        }),
      });
      const tgData = (await tgRes.json().catch(() => null)) as {
        ok?: boolean;
        result?: { id?: string };
        description?: string;
      } | null;
      if (!tgRes.ok || !tgData?.ok || !tgData?.result?.id) {
        preparedShareImages.delete(token);
        return sendJson(
          {
            ok: false,
            error: tgData?.description || 'telegram_prepare_failed',
          },
          502
        );
      }
      return sendJson({
        ok: true,
        preparedMessageId: String(tgData.result.id),
        url: targetUrl,
      });
    } catch {
      preparedShareImages.delete(token);
      return sendJson({ ok: false, error: 'telegram_prepare_error' }, 502);
    }
  }

  return null;
}

export interface ReferralRoutesContext {
  req: Request;
  path: string;
  userId: number;
  sendJson: (data: unknown, status?: number) => Response;
  readJson: (req: Request, maxBytes: number) => Promise<Record<string, unknown> | null>;
}

export async function handleReferralRoutes(ctx: ReferralRoutesContext): Promise<Response | null> {
  const { req, path, userId, sendJson, readJson } = ctx;

  if (path === '/api/referral/bind' && req.method === 'POST') {
    const banRes = await db.query<{ is_banned: boolean }>(
      `select is_banned from players where user_id = $1`,
      [userId]
    );
    if (banRes.rows[0]?.is_banned) return sendJson({ ok: false, error: 'account_banned' }, 403);

    const body = await readJson(req, 4_000);
    const normalized = normalizeReferralCode(typeof body?.code === 'string' ? body.code : '');
    if (!REF_CODE_PATTERN.test(normalized)) {
      return sendJson({ ok: false, error: 'invalid_code' }, 400);
    }

    const existingRef = await db.query<{ inviter_user_id: string | number }>(
      `select inviter_user_id from referrals where invitee_user_id = $1`,
      [userId]
    );
    if (existingRef.rows.length > 0) {
      return sendJson({ ok: false, error: 'already_bound' }, 409);
    }

    const inviterRes = await db.query<{ user_id: string | number }>(
      `select user_id from players where referral_code = $1`,
      [normalized]
    );
    const inviter = inviterRes.rows[0];
    if (!inviter) {
      return sendJson({ ok: false, error: 'inviter_not_found' }, 404);
    }
    const inviterId = Number(inviter.user_id);
    if (inviterId === userId) {
      return sendJson({ ok: false, error: 'self_referral' }, 400);
    }

    try {
      await db.query(
        `insert into referrals (invitee_user_id, inviter_user_id, referral_code)
         values ($1, $2, $3)`,
        [userId, inviterId, normalized]
      );
    } catch {
      return sendJson({ ok: false, error: 'already_bound' }, 409);
    }

    return sendJson({ ok: true, code: normalized });
  }

  if (path === '/api/referral/status' && req.method === 'GET') {
    const [meRes, bindRes, invitedRes] = await Promise.all([
      db.query<{ referral_code: string | null }>(
        `select referral_code from players where user_id = $1`,
        [userId]
      ),
      db.query<{ referral_code: string; qualified: boolean }>(
        `select referral_code, qualified from referrals where invitee_user_id = $1`,
        [userId]
      ),
      db.query<{
        invitee_user_id: string | number;
        qualified: boolean;
        inviter_reward_claimed: boolean;
        created_at: string | Date;
        display_name: string | null;
        avatar: string | null;
        updated_at: string | Date | null;
        net_worth: number | null;
        first_trades_count: number | null;
        state: Record<string, unknown> | null;
      }>(
        `select r.invitee_user_id, r.qualified, r.inviter_reward_claimed, r.created_at,
                p.display_name, p.avatar, p.updated_at, p.net_worth, p.first_trades_count, s.state
         from referrals r
         left join players p on p.user_id = r.invitee_user_id
         left join saves s on s.user_id = r.invitee_user_id
         where r.inviter_user_id = $1
         order by r.created_at desc
         limit 50`,
        [userId]
      ),
    ]);

    const nowMs = Date.now();
    return sendJson({
      myCode: meRes.rows[0]?.referral_code || generateReferralCode(userId),
      referredByCode: bindRes.rows[0]?.referral_code || null,
      invitees: invitedRes.rows.map((row) => {
        const snap = row.state && typeof row.state === 'object' ? row.state : null;
        const hidden = Boolean(snap?.profileHidden);
        const updMs = row.updated_at
          ? row.updated_at instanceof Date
            ? row.updated_at.getTime()
            : Date.parse(String(row.updated_at))
          : 0;
        const isOnline = !hidden && Boolean(updMs && nowMs - updMs <= 120_000);
        const statsObj =
          snap?.stats && typeof snap.stats === 'object'
            ? (snap.stats as Record<string, unknown>)
            : null;
        const tradesCount = Math.max(
          Math.trunc(Number(row.first_trades_count) || 0),
          Math.trunc(Number(statsObj?.tradesCount) || 0)
        );
        const day = Math.max(1, Math.trunc(Number(snap?.day) || (row.qualified ? 2 : 1)));
        const netWorth = Math.max(
          0,
          Math.round(Number(row.net_worth ?? (row.qualified ? 150 : 100)) * 100) / 100
        );
        return {
          id: `tg_${row.invitee_user_id}`,
          nick: hidden ? 'Скрытый трейдер' : row.display_name || 'CryptoBum',
          avatar: hidden ? '🕵️' : row.avatar || '👤',
          joinedAtMs: Date.parse(String(row.created_at)) || Date.now(),
          qualified: Boolean(row.qualified),
          rewardClaimed: Boolean(row.inviter_reward_claimed),
          isOnline,
          lastSeenAt: hidden ? null : row.updated_at || null,
          hidden,
          day,
          netWorth,
          tradesCount,
        };
      }),
    });
  }

  return null;
}
