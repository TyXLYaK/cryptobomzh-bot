import { describe, expect, test } from 'bun:test';
import { readFile } from 'node:fs/promises';
import { applyAdminGrantToSnapshot } from '../src/core/admin';
import { BOOST_VAULT_CAPS, BOOST_VAULT_TICKETS } from '../src/core/boostVault';
import { SEASON_DAYS, SEASON_EPOCH_MS } from '../src/data/gameData';
import {
  handleTransferRoutes,
  resolveTransferSecret,
  sanitizePeerBaseUrl,
} from './routes/transferRoutes';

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

const ADMIN_ID = 777001;
const PLAYER_ID = 100200;

function makeTransferCtx(params: {
  path: string;
  method?: string;
  userId: number | null;
  headers?: Record<string, string>;
  body?: Record<string, unknown>;
  marketSecret?: string;
}) {
  const req = new Request(`https://ru.cryptohobo.ru${params.path}`, {
    method: params.method ?? 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(params.headers ?? {}),
    },
    body: params.method === 'GET' ? undefined : JSON.stringify(params.body ?? {}),
  });
  return {
    req,
    path: params.path,
    userId: params.userId,
    isAdminUser: (uid: number | null) => uid === ADMIN_ID,
    publicBaseUrl: 'https://ru.cryptohobo.ru',
    marketSecret: params.marketSecret ?? 'test-transfer-secret-xyz',
    sendJson,
    readJson,
  };
}

describe('admin grant enhancements (Season PRO & Boost Vault)', () => {
  test('grantSeasonPro and revokeSeasonPro toggle current season pass PRO cleanly', () => {
    const currentSeason = Math.max(
      1,
      Math.floor((Date.now() - SEASON_EPOCH_MS) / (SEASON_DAYS * 86_400_000)) + 1
    );
    const baseState = {
      day: 10,
      balance: 5000,
      donate: { seasonPassProSeason: 0, seasonPassPoints: 120 },
    };

    const granted = applyAdminGrantToSnapshot(baseState, {
      targetUserId: 123,
      grantSeasonPro: true,
    });
    expect(granted.ok).toBe(true);
    if (granted.ok) {
      const donate = granted.state.donate as Record<string, unknown>;
      expect(donate.seasonPassProSeason).toBe(currentSeason);
    }

    const revoked = applyAdminGrantToSnapshot(granted.ok ? granted.state : baseState, {
      targetUserId: 123,
      revokeSeasonPro: true,
    });
    expect(revoked.ok).toBe(true);
    if (revoked.ok) {
      const donate = revoked.state.donate as Record<string, unknown>;
      expect(donate.seasonPassProSeason).toBe(0);
    }
  });

  test('refillBoostVault tops up energy/antistress pools, shields, and grants a ticket per type', () => {
    const today = new Date().toISOString().slice(0, 10);
    const baseState = {
      day: 5,
      balance: 2000,
      boostVault: {
        energyPool: 10,
        antistressPool: 20,
        liquidationShields: 0,
        tickets: {},
        dailyUsedDate: today,
        dailyEnergyUsed: 80,
        dailyStressUsed: 60,
      },
    };

    const refilled = applyAdminGrantToSnapshot(baseState, {
      targetUserId: 123,
      refillBoostVault: true,
    });
    expect(refilled.ok).toBe(true);
    if (refilled.ok) {
      const bv = refilled.state.boostVault as {
        energyPool: number;
        antistressPool: number;
        liquidationShields: number;
        tickets: Record<string, number>;
      };
      expect(bv.energyPool).toBe(BOOST_VAULT_CAPS.energyPool);
      expect(bv.antistressPool).toBe(BOOST_VAULT_CAPS.antistressPool);
      expect(bv.liquidationShields).toBe(BOOST_VAULT_CAPS.liquidationShields);
      for (const ticket of BOOST_VAULT_TICKETS) {
        expect(bv.tickets[ticket.id] || 0).toBeGreaterThanOrEqual(1);
      }
    }
  });

  test('clearBoostVaultCooldowns resets daily usage and addVaultTicketId validates ticket IDs', () => {
    const today = new Date().toISOString().slice(0, 10);
    const baseState = {
      day: 5,
      balance: 2000,
      boostVault: {
        energyPool: 60,
        antistressPool: 60,
        liquidationShields: 1,
        tickets: {},
        dailyUsedDate: today,
        dailyEnergyUsed: 80,
        dailyStressUsed: 60,
      },
    };

    const cleared = applyAdminGrantToSnapshot(baseState, {
      targetUserId: 123,
      clearBoostVaultCooldowns: true,
    });
    expect(cleared.ok).toBe(true);
    if (cleared.ok) {
      const bv = cleared.state.boostVault as {
        dailyEnergyUsed?: number;
        dailyStressUsed?: number;
      };
      expect(bv.dailyEnergyUsed ?? 0).toBe(0);
      expect(bv.dailyStressUsed ?? 0).toBe(0);
    }

    const firstTicket = BOOST_VAULT_TICKETS[0];
    const added = applyAdminGrantToSnapshot(baseState, {
      targetUserId: 123,
      addVaultTicketId: firstTicket.id,
    });
    expect(added.ok).toBe(true);
    if (added.ok) {
      const bv = added.state.boostVault as { tickets: Record<string, number> };
      expect(bv.tickets[firstTicket.id]).toBe(1);
    }

    const invalid = applyAdminGrantToSnapshot(baseState, {
      targetUserId: 123,
      addVaultTicketId: 'nonexistent_ticket_xyz',
    });
    expect(invalid.ok).toBe(false);
  });
});

describe('admin-only cross-server transfer security', () => {
  test('sanitizePeerBaseUrl strictly allows only https *.cryptohobo.ru and local test hosts', () => {
    expect(sanitizePeerBaseUrl('https://eu.cryptohobo.ru/')).toBe('https://eu.cryptohobo.ru');
    expect(sanitizePeerBaseUrl('https://ru.cryptohobo.ru')).toBe('https://ru.cryptohobo.ru');
    expect(sanitizePeerBaseUrl('http://127.0.0.1:3000/api')).toBe('http://127.0.0.1:3000');
    expect(sanitizePeerBaseUrl('http://localhost:8080')).toBe('http://localhost:8080');

    expect(sanitizePeerBaseUrl('http://eu.cryptohobo.ru')).toBe('');
    expect(sanitizePeerBaseUrl('https://evil.example.com')).toBe('');
    expect(sanitizePeerBaseUrl('https://cryptohobo.ru.evil.com')).toBe('');
    expect(sanitizePeerBaseUrl('javascript:alert(1)')).toBe('');
    expect(sanitizePeerBaseUrl('')).toBe('');
  });

  test('resolveTransferSecret prefers explicit TRANSFER_SECRET and falls back to marketSecret', () => {
    const prev = process.env.TRANSFER_SECRET;
    try {
      delete process.env.TRANSFER_SECRET;
      expect(resolveTransferSecret('fallback-secret')).toBe('fallback-secret');
      process.env.TRANSFER_SECRET = 'explicit-secret';
      expect(resolveTransferSecret('fallback-secret')).toBe('explicit-secret');
    } finally {
      if (prev === undefined) delete process.env.TRANSFER_SECRET;
      else process.env.TRANSFER_SECRET = prev;
    }
  });

  const protectedRoutes: Array<{ path: string; method: 'GET' | 'POST' }> = [
    { path: '/api/transfer/status', method: 'GET' },
    { path: '/api/transfer/export-snapshot', method: 'POST' },
    { path: '/api/transfer/import-from-peer', method: 'POST' },
    { path: '/api/admin/transfer/status', method: 'POST' },
    { path: '/api/admin/transfer/execute', method: 'POST' },
    { path: '/api/admin/transfer/reset-flags', method: 'POST' },
  ];

  test('all transfer endpoints reject unauthenticated callers with 401', async () => {
    for (const route of protectedRoutes) {
      const res = await handleTransferRoutes(
        makeTransferCtx({ path: route.path, method: route.method, userId: null })
      );
      expect(res).not.toBeNull();
      expect(res?.status).toBe(401);
    }
  });

  test('all transfer endpoints reject non-admin authenticated players with 403', async () => {
    for (const route of protectedRoutes) {
      const res = await handleTransferRoutes(
        makeTransferCtx({ path: route.path, method: route.method, userId: PLAYER_ID })
      );
      expect(res).not.toBeNull();
      expect(res?.status).toBe(403);
    }
  });

  test('/api/transfer/export-snapshot rejects wrong X-Transfer-Secret and accepts valid secret', async () => {
    const wrongSecretRes = await handleTransferRoutes(
      makeTransferCtx({
        path: '/api/transfer/export-snapshot',
        userId: null,
        headers: { 'X-Transfer-Secret': 'wrong-secret' },
        body: { action: 'inspect' },
      })
    );
    expect(wrongSecretRes?.status).toBe(401);

    const validSecretRes = await handleTransferRoutes(
      makeTransferCtx({
        path: '/api/transfer/export-snapshot',
        userId: null,
        headers: { 'X-Transfer-Secret': 'test-transfer-secret-xyz' },
        body: { action: 'inspect' },
      })
    );
    // Passes auth and hits validation (missing targetUserId/email) without querying DB
    expect(validSecretRes?.status).toBe(400);
    const data = (await validSecretRes?.json()) as { error?: string };
    expect(data.error).toBe('invalid_target_user_id');
  });

  test('admin transfer endpoints pass auth for admin and validate targetUserId', async () => {
    for (const path of [
      '/api/admin/transfer/status',
      '/api/admin/transfer/execute',
      '/api/admin/transfer/reset-flags',
    ]) {
      const res = await handleTransferRoutes(
        makeTransferCtx({ path, userId: ADMIN_ID, body: {} })
      );
      expect(res?.status).toBe(400);
      const data = (await res?.json()) as { error?: string };
      expect(data.error).toBe('invalid_target_user_id');
    }
  });

  test('AdminPanelModal keeps a simplified 5-tab structure and player screens state admin-only transfer', async () => {
    const [panelSrc, playersSrc, tgSelectSrc, settingsRegSrc] = await Promise.all([
      readFile(new URL('../src/components/AdminPanelModal.tsx', import.meta.url), 'utf8'),
      readFile(new URL('../src/components/admin/AdminPlayersTab.tsx', import.meta.url), 'utf8'),
      readFile(new URL('../src/components/TelegramServerSelectScreen.tsx', import.meta.url), 'utf8'),
      readFile(new URL('../src/components/modals/SettingsRegionAccountPanel.tsx', import.meta.url), 'utf8'),
    ]);

    expect(panelSrc.includes('AdminPlayersTab')).toBe(true);
    expect(panelSrc.includes('AdminTransferTab')).toBe(true);
    expect(playersSrc.includes('grantSeasonPro')).toBe(true);
    expect(playersSrc.includes('refillBoostVault')).toBe(true);
    expect(playersSrc.includes('addStars')).toBe(true);
    expect(tgSelectSrc.toLowerCase().includes('поддержк') || tgSelectSrc.toLowerCase().includes('админ')).toBe(true);
    expect(settingsRegSrc.toLowerCase().includes('поддержк') || settingsRegSrc.toLowerCase().includes('админ')).toBe(true);
  });
});
