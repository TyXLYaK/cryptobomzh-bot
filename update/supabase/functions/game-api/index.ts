import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

type Identity = { id: number; username: string; displayName: string };

const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
const botToken = Deno.env.get('TELEGRAM_BOT_TOKEN') || '';
const sessionSecret = Deno.env.get('SESSION_SECRET') || '';
const allowedOrigins = (Deno.env.get('ALLOWED_ORIGINS') || '')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);
const maxInitDataAgeSec = 60 * 60 * 24;
const maxBodyBytes = 256_000;
const encoder = new TextEncoder();
const decoder = new TextDecoder();
if (!supabaseUrl || !serviceRoleKey || !botToken || sessionSecret.length < 32 || !allowedOrigins.length) {
  throw new Error('Missing required Supabase Edge Function secrets or allowed origin');
}

const db = createClient(supabaseUrl, serviceRoleKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

function corsHeaders(origin: string | null): HeadersInit {
  const permitted = origin && allowedOrigins.includes(origin) ? origin : 'null';
  return {
    'Access-Control-Allow-Origin': permitted,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, apikey',
    Vary: 'Origin',
  };
}

function json(data: unknown, status: number, origin: string | null): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders(origin), 'Content-Type': 'application/json' },
  });
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (value) => value.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(hex: string): Uint8Array | null {
  if (!/^[a-f0-9]+$/i.test(hex) || hex.length % 2 !== 0) return null;
  return new Uint8Array(hex.match(/.{2}/g)!.map((value) => Number.parseInt(value, 16)));
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

async function hmac(keyBytes: Uint8Array, message: string): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', keyBytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(message)));
}

function base64UrlEncode(value: string): string {
  const bytes = encoder.encode(value);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

function base64UrlDecode(value: string): string | null {
  try {
    const padded = value.replaceAll('-', '+').replaceAll('_', '/') + '='.repeat((4 - (value.length % 4)) % 4);
    const binary = atob(padded);
    return decoder.decode(Uint8Array.from(binary, (char) => char.charCodeAt(0)));
  } catch {
    return null;
  }
}

async function validateInitData(initData: string): Promise<Identity | null> {
  if (!initData || initData.length > 16_384) return null;
  const params = new URLSearchParams(initData);
  const hash = params.get('hash') || '';
  const providedHash = hexToBytes(hash);
  if (!providedHash || providedHash.length !== 32) return null;

  const authDate = Number(params.get('auth_date') || 0);
  const nowSec = Date.now() / 1000;
  if (!authDate || authDate > nowSec + 30 || nowSec - authDate > maxInitDataAgeSec) return null;

  const pairs: string[] = [];
  params.forEach((value, key) => {
    if (key !== 'hash') pairs.push(`${key}=${value}`);
  });
  pairs.sort();
  const secret = await hmac(encoder.encode('WebAppData'), botToken);
  const expected = await hmac(secret, pairs.join('\n'));
  if (!constantTimeEqual(expected, providedHash)) return null;

  try {
    const user = JSON.parse(params.get('user') || '') as {
      id?: number;
      username?: string;
      first_name?: string;
      last_name?: string;
    };
    if (!Number.isSafeInteger(user.id) || !user.id || user.id <= 0) return null;
    const name = [user.first_name, user.last_name].filter(Boolean).join(' ').trim();
    return {
      id: user.id,
      username: (user.username || '').slice(0, 64),
      displayName: (name || user.username || 'CryptoBum').slice(0, 128),
    };
  } catch {
    return null;
  }
}

async function issueSession(userId: number): Promise<string> {
  const payload = base64UrlEncode(
    JSON.stringify({ uid: userId, exp: Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 30 })
  );
  const signature = await hmac(encoder.encode(sessionSecret), payload);
  return `${payload}.${bytesToHex(signature)}`;
}

async function readSession(request: Request): Promise<number | null> {
  const header = request.headers.get('authorization') || '';
  if (!header.startsWith('Bearer ')) return null;
  const token = header.slice(7);
  const separator = token.lastIndexOf('.');
  if (separator < 1) return null;
  const payload = token.slice(0, separator);
  const supplied = hexToBytes(token.slice(separator + 1));
  if (!supplied) return null;
  const expected = await hmac(encoder.encode(sessionSecret), payload);
  if (!constantTimeEqual(expected, supplied)) return null;
  const raw = base64UrlDecode(payload);
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as { uid?: number; exp?: number };
    if (!Number.isSafeInteger(value.uid) || !value.uid || !value.exp || value.exp < Date.now() / 1000) return null;
    return value.uid;
  } catch {
    return null;
  }
}

async function readBody(request: Request): Promise<Record<string, unknown> | null> {
  const declaredSize = Number(request.headers.get('content-length') || 0);
  if (declaredSize > maxBodyBytes) return null;
  const text = await request.text();
  if (encoder.encode(text).byteLength > maxBodyBytes) return null;
  try {
    const body = JSON.parse(text);
    return body && typeof body === 'object' && !Array.isArray(body) ? body : null;
  } catch {
    return null;
  }
}

Deno.serve(async (request) => {
  const origin = request.headers.get('origin');
  const headers = corsHeaders(origin);
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (origin && !allowedOrigins.includes(origin)) return json({ error: 'origin_not_allowed' }, 403, origin);

  const url = new URL(request.url);
  const action = url.searchParams.get('action') || url.pathname.split('/').filter(Boolean).at(-1) || '';

  try {
    if (action === 'health' && request.method === 'GET') {
      return json({ ok: true, mode: 'prod' }, 200, origin);
    }

    if (action === 'auth' && request.method === 'POST') {
      const body = await readBody(request);
      const identity = body && typeof body.initData === 'string' ? await validateInitData(body.initData) : null;
      if (!identity) return json({ error: 'invalid_init_data' }, 401, origin);

      const { error } = await db.from('players').upsert(
        {
          user_id: identity.id,
          username: identity.username || null,
          display_name: identity.displayName,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id' }
      );
      if (error) throw error;

      return json(
        {
          token: await issueSession(identity.id),
          user: identity,
          mode: 'prod',
        },
        200,
        origin
      );
    }

    const userId = await readSession(request);
    if (!userId) return json({ error: 'unauthorized' }, 401, origin);

    if (action === 'sync' && request.method === 'POST') {
      const body = await readBody(request);
      if (!body || !body.state || typeof body.state !== 'object' || Array.isArray(body.state)) {
        return json({ error: 'invalid_snapshot' }, 400, origin);
      }
      const coins = Array.isArray(body.coins) ? body.coins.slice(0, 20) : [];
      const { error } = await db.from('saves').upsert(
        {
          user_id: userId,
          state: body.state,
          coins,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id' }
      );
      if (error) throw error;
      return json({ ok: true, authoritative: false }, 200, origin);
    }

    if (action === 'state' && request.method === 'GET') {
      const { data, error } = await db
        .from('saves')
        .select('state, coins, updated_at')
        .eq('user_id', userId)
        .maybeSingle();
      if (error) throw error;
      return json({ save: data || null }, 200, origin);
    }

    if (action === 'leaderboard' && request.method === 'GET') {
      const rawSeason = Number(url.searchParams.get('season') || 1);
      const rawLimit = Number(url.searchParams.get('limit') || 50);
      const season = Math.max(1, Math.min(1_000_000, Number.isFinite(rawSeason) ? Math.trunc(rawSeason) : 1));
      const limit = Math.max(1, Math.min(100, Number.isFinite(rawLimit) ? Math.trunc(rawLimit) : 50));
      const { data: scores, error } = await db
        .from('players')
        .select('user_id, season_number, season_points, display_name, avatar, syndicate_tag')
        .eq('season_number', season)
        .eq('score_verified', true)
        .order('season_points', { ascending: false })
        .limit(limit);
      if (error) throw error;

      return json(
        {
          season,
          rows: (scores || []).map((score) => {
            return {
              id: String(score.user_id),
              nick: score.display_name || 'CryptoBum',
              avatar: score.avatar || '👤',
              tag: score.syndicate_tag || '—',
              points: Number(score.season_points),
              isPlayer: String(score.user_id) === String(userId),
            };
          }),
        },
        200,
        origin
      );
    }

    return json({ error: 'not_found' }, 404, origin);
  } catch (error) {
    console.error('[game-api]', error);
    return json({ error: 'internal_error' }, 500, origin);
  }
});
