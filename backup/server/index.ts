import { db, initSchema } from './db';
import { assertAuthConfig, DEV_MODE, signToken, validateInitData, verifyToken } from './auth';

const PORT = Number(process.env.PORT || 8787);
const IS_PRODUCTION = process.env.NODE_ENV === 'production';
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || '')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

function corsHeaders(origin: string | null): Record<string, string> {
  const isLocalDevOrigin = Boolean(origin && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin));
  const allowedOrigin = !IS_PRODUCTION
    ? isLocalDevOrigin && origin
      ? origin
      : 'http://localhost:3000'
    : origin && ALLOWED_ORIGINS.includes(origin)
      ? origin
      : 'null';
  return {
    'Access-Control-Allow-Origin': allowedOrigin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    Vary: 'Origin',
  };
}

function json(data: unknown, status = 200, origin: string | null = null): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', ...corsHeaders(origin) },
  });
}

function authUserId(req: Request): number | null {
  const header = req.headers.get('authorization') || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  return verifyToken(token);
}

async function readJson(req: Request, maxBytes: number): Promise<Record<string, unknown> | null> {
  const declaredSize = Number(req.headers.get('content-length') || 0);
  if (declaredSize > maxBytes) return null;
  const text = await req.text();
  if (new TextEncoder().encode(text).byteLength > maxBytes) return null;
  try {
    const value = JSON.parse(text);
    return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
}

assertAuthConfig();
await initSchema();

const server = Bun.serve({
  port: PORT,
  hostname: '0.0.0.0',
  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    const path = url.pathname;
    const origin = req.headers.get('origin');
    const sendJson = (data: unknown, status = 200) => json(data, status, origin);

    if (IS_PRODUCTION && origin && !ALLOWED_ORIGINS.includes(origin)) {
      return sendJson({ error: 'origin_not_allowed' }, 403);
    }
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(origin) });

    try {
      // --- health -----------------------------------------------------------
      if (path === '/api/health') {
        return sendJson({ ok: true, mode: DEV_MODE ? 'dev' : 'prod' });
      }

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

        await db.query(
          `insert into players (user_id, username, display_name)
           values ($1, $2, $3)
           on conflict (user_id) do update set
             username = excluded.username,
             display_name = excluded.display_name,
             updated_at = now()`,
          [identity.id, identity.username, identity.displayName]
        );

        return sendJson({ token: signToken(identity.id), user: identity, mode: DEV_MODE ? 'dev' : 'prod' });
      }

      // --- sync -------------------------------------------------------------
      // Сохраняет агрегаты (для лидерборда) и полный снимок состояния игрока.
      if (path === '/api/sync' && req.method === 'POST') {
        const uid = authUserId(req);
        if (!uid) return sendJson({ error: 'unauthorized' }, 401);

        const body = await readJson(req, 256_000);
        if (!body || !body.state || typeof body.state !== 'object' || Array.isArray(body.state)) {
          return sendJson({ error: 'invalid_snapshot' }, 400);
        }

        const coins = Array.isArray(body.coins) ? body.coins.slice(0, 20) : [];
        await db.query(
          `insert into saves (user_id, state, coins, updated_at)
           values ($1, $2::jsonb, $3::jsonb, now())
           on conflict (user_id) do update set
             state = excluded.state, coins = excluded.coins, updated_at = now()`,
          [uid, JSON.stringify(body.state), JSON.stringify(coins)]
        );

        // Snapshot fields are client-controlled until economic actions move server-side.
        // Never use them to calculate or publish leaderboard scores.
        return sendJson({ ok: true, authoritative: false });
      }

      if (path === '/api/state' && req.method === 'GET') {
        const uid = authUserId(req);
        if (!uid) return sendJson({ error: 'unauthorized' }, 401);
        const result = await db.query<{ state: unknown; coins: unknown; updated_at: string }>(
          `select state, coins, updated_at from saves where user_id = $1`,
          [uid]
        );
        const save = result.rows[0] ?? null;
        return sendJson({
          save: save
            ? {
                state: save.state,
                coins: Array.isArray(save.coins) ? save.coins : [],
                updated_at: save.updated_at,
              }
            : null,
        });
      }

      // --- leaderboard ------------------------------------------------------
      if (path === '/api/leaderboard' && req.method === 'GET') {
        const rawLimit = Number(url.searchParams.get('limit') || 50);
        const rawSeason = Number(url.searchParams.get('season') || 1);
        const limit = Math.min(100, Math.max(1, Number.isFinite(rawLimit) ? Math.trunc(rawLimit) : 50));
        const seasonNumber = Math.max(1, Number.isFinite(rawSeason) ? Math.trunc(rawSeason) : 1);
        const uid = authUserId(req);

        const rows = await db.query<{
          user_id: string;
          display_name: string;
          avatar: string | null;
          season_points: number;
          league_id: string | null;
          syndicate_tag: string | null;
        }>(
          `select user_id, display_name, avatar, season_points, league_id, syndicate_tag
           from players
           where season_number = $1 and score_verified = true
           order by season_points desc, updated_at asc
           limit $2`,
          [seasonNumber, limit]
        );

        return sendJson({
          season: seasonNumber,
          rows: rows.rows.map((r) => ({
            id: String(r.user_id),
            nick: r.display_name,
            avatar: r.avatar || '👤',
            tag: r.syndicate_tag || '—',
            points: Number(r.season_points) || 0,
            leagueId: r.league_id,
            isPlayer: uid != null && String(r.user_id) === String(uid),
          })),
        });
      }

      return sendJson({ error: 'not_found' }, 404);
    } catch (err) {
      console.error('[api] error', err);
      return sendJson({ error: 'internal_error' }, 500);
    }
  },
});

console.log(`[api] CryptoBomzh backend on http://localhost:${server.port} (${DEV_MODE ? 'dev' : 'prod'} mode)`);
