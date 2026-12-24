import { describe, expect, test } from 'bun:test';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import {
  handleAccountLinkRoutes,
  isWebPrimaryUserId,
  renderGoogleLinkResultPage,
} from './routes/accountLinkRoutes';
import { resolveApiRateLimitRule } from './rateLimit';

const sendJson = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const readJson = async (req: Request): Promise<Record<string, unknown> | null> => {
  try {
    const parsed = await req.json();
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
};

function makeCtx(params: {
  path: string;
  method?: string;
  userId: number | null;
  body?: Record<string, unknown>;
}) {
  const url = new URL(`https://ru.cryptohobo.ru${params.path}`);
  const req = new Request(url.toString(), {
    method: params.method ?? 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: params.method === 'GET' ? undefined : JSON.stringify(params.body ?? {}),
  });
  return {
    req,
    path: params.path,
    url,
    sendJson,
    readJson,
    authUserId: () => params.userId,
    botToken: 'test-bot-token',
    resolveTelegramBotUsername: async () => 'cryptohobo_test_bot',
    publicBaseUrl: 'https://ru.cryptohobo.ru',
    googleClientId: 'test-google-client-id',
    googleClientSecret: 'test-google-client-secret',
    resendApiKey: '',
    authEmailFrom: 'CryptoHobo <noreply@cryptohobo.ru>',
    isProduction: true,
  };
}

describe('account linking security & validation', () => {
  const routes: Array<{ path: string; method: 'GET' | 'POST' }> = [
    { path: '/api/account/links', method: 'GET' },
    { path: '/api/account/links/telegram/start', method: 'POST' },
    { path: '/api/account/links/telegram/poll', method: 'POST' },
    { path: '/api/account/links/google/start', method: 'POST' },
    { path: '/api/account/links/google/poll', method: 'POST' },
    { path: '/api/account/links/email/send-code', method: 'POST' },
    { path: '/api/account/links/email/confirm', method: 'POST' },
    { path: '/api/account/links/unlink', method: 'POST' },
  ];

  test('all account linking endpoints reject unauthenticated callers with 401', async () => {
    for (const r of routes) {
      const res = await handleAccountLinkRoutes(
        makeCtx({ path: r.path, method: r.method, userId: null })
      );
      expect(res).not.toBeNull();
      expect(res?.status).toBe(401);
    }
  });

  test('rejects invalid payloads before touching the database', async () => {
    const badEmail = await handleAccountLinkRoutes(
      makeCtx({
        path: '/api/account/links/email/send-code',
        userId: 12345,
        body: { email: 'not-an-email' },
      })
    );
    expect(badEmail?.status).toBe(400);

    const weakPwd = await handleAccountLinkRoutes(
      makeCtx({
        path: '/api/account/links/email/confirm',
        userId: 12345,
        body: { email: 'player@example.com', password: '123', code: '123456' },
      })
    );
    expect(weakPwd?.status).toBe(400);

    const badOtp = await handleAccountLinkRoutes(
      makeCtx({
        path: '/api/account/links/email/confirm',
        userId: 12345,
        body: { email: 'player@example.com', password: 'strongpassword', code: 'abc' },
      })
    );
    expect(badOtp?.status).toBe(400);

    const badProvider = await handleAccountLinkRoutes(
      makeCtx({
        path: '/api/account/links/unlink',
        userId: 12345,
        body: { provider: 'steam' },
      })
    );
    expect(badProvider?.status).toBe(400);

    const badTgCode = await handleAccountLinkRoutes(
      makeCtx({
        path: '/api/account/links/telegram/poll',
        userId: 9000000000001,
        body: { code: 'short' },
      })
    );
    expect(badTgCode?.status).toBe(400);

    const badGoogleCode = await handleAccountLinkRoutes(
      makeCtx({
        path: '/api/account/links/google/poll',
        userId: 12345,
        body: { code: 'short' },
      })
    );
    expect(badGoogleCode?.status).toBe(400);
  });

  test('renderGoogleLinkResultPage emits safe static HTML with strict CSP', async () => {
    const okRes = renderGoogleLinkResultPage(true);
    expect(okRes.status).toBe(200);
    expect(okRes.headers.get('Content-Security-Policy')).toContain("default-src 'none'");
    expect(await okRes.text()).toContain('Google привязан');

    const conflictRes = renderGoogleLinkResultPage(false, '<script>alert(1)</script>');
    expect(conflictRes.status).toBe(409);
    const body = await conflictRes.text();
    expect(body).not.toContain('<script>');
  });

  test('isWebPrimaryUserId separates Telegram IDs from web sequence IDs', () => {
    expect(isWebPrimaryUserId(123456789)).toBe(false);
    expect(isWebPrimaryUserId(8999999999999)).toBe(false);
    expect(isWebPrimaryUserId(9000000000001)).toBe(true);
  });

  test('account linking endpoints are rate-limited under auth bucket', () => {
    const rule = resolveApiRateLimitRule('POST', '/api/account/links/email/send-code');
    expect(rule).not.toBeNull();
    expect(rule?.bucket).toBe('auth');
    expect(rule?.limit).toBeLessThanOrEqual(20);
  });

  test('migration SQL enforces RLS, uniqueness constraints, and runs cleanly on Postgres/PGlite', async () => {
    const sql = await readFile(
      new URL('./migrations/202612240032_account_links.sql', import.meta.url),
      'utf8'
    );
    expect(sql).toContain('enable row level security');
    expect(sql).toContain('revoke all on public.account_links from public, anon, authenticated');
    expect(sql).toContain('revoke all on public.account_link_requests from public, anon, authenticated');
    expect(sql).toContain('primary key (provider, external_id)');
    expect(sql).toContain('unique (user_id, provider)');

    const memDb = new PGlite();
    try {
      await memDb.exec(`
        create table public.players (user_id bigint primary key);
        create table public.telegram_auth_links (code_hash text primary key);
        create role anon;
        create role authenticated;
        create role service_role;
      `);
      await memDb.exec(sql);
      await memDb.exec(`insert into public.players (user_id) values (100), (200);`);
      await memDb.exec(
        `insert into public.account_links (user_id, provider, external_id, label) values (100, 'google', 'sub-1', 'a@b.com');`
      );
      // Duplicate external_id across another user must fail
      let dupFailed = false;
      try {
        await memDb.exec(
          `insert into public.account_links (user_id, provider, external_id, label) values (200, 'google', 'sub-1', 'a@b.com');`
        );
      } catch {
        dupFailed = true;
      }
      expect(dupFailed).toBe(true);
    } finally {
      await memDb.close();
    }
  });

  test('auth flows and Settings UI wire bidirectional account linking completely', async () => {
    const [authRoutesSrc, oauthSrc, settingsPanelSrc, cardSrc] = await Promise.all([
      readFile(new URL('./routes/authRoutes.ts', import.meta.url), 'utf8'),
      readFile(new URL('./routes/authOAuthRoutes.ts', import.meta.url), 'utf8'),
      readFile(new URL('../src/components/modals/SettingsRegionAccountPanel.tsx', import.meta.url), 'utf8'),
      readFile(new URL('../src/components/modals/AccountLinksCard.tsx', import.meta.url), 'utf8'),
    ]);

    expect(authRoutesSrc).toContain('resolveUserIdForTelegram');
    expect(oauthSrc).toContain('resolveUserIdForTelegram');
    expect(oauthSrc).toContain('resolveUserIdForGoogle');
    expect(oauthSrc).toContain('completeGoogleLinkFromCallback');
    expect(oauthSrc).toContain('link_to_user_id is null');
    expect(settingsPanelSrc).toContain('AccountLinksCard');
    expect(cardSrc).toContain('startTelegramAccountLink');
    expect(cardSrc).toContain('startGoogleAccountLink');
    expect(cardSrc).toContain('confirmEmailAccountLink');
    expect(cardSrc).toContain('unlinkAccountProvider');
  });
});
