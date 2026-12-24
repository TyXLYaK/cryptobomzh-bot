import { db, withTransaction } from '../db';
import { sanitizeAndVerifySync } from '../../src/core/antiCheat';
import { normalizeWebEmail, sanitizeWebDisplayName } from '../webAuth';
import { generateReferralCode } from './shareAndReferralRoutes';
import { secretMatches } from './shared';

export type ServerRegionTag = 'eu' | 'ru';

export function resolveServerRegionTag(publicBaseUrl: string): ServerRegionTag {
  const explicit = (process.env.SERVER_REGION || process.env.VITE_SERVER_REGION || '')
    .trim()
    .toLowerCase();
  if (explicit === 'ru') return 'ru';
  if (explicit === 'eu') return 'eu';
  const low = (publicBaseUrl || '').toLowerCase();
  if (low.includes('ru.cryptohobo') || low.includes('//ru.')) return 'ru';
  if (low.includes('eu.cryptohobo') || low.includes('//eu.')) return 'eu';
  if (low.includes('cryptohobo.ru')) return 'ru';
  return 'eu';
}

export function resolveTransferSecret(marketSecret?: string): string {
  const explicit = (process.env.TRANSFER_SECRET || '').trim();
  if (explicit) return explicit;
  return (marketSecret || process.env.MARKET_SECRET || '').trim();
}

export function sanitizePeerBaseUrl(rawUrl: string): string {
  const trimmed = (rawUrl || '').trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    const isHttpsPublic =
      parsed.protocol === 'https:' &&
      (host === 'cryptohobo.ru' || host.endsWith('.cryptohobo.ru'));
    const isLocalTest =
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      (host === '127.0.0.1' || host === 'localhost');
    if (!isHttpsPublic && !isLocalTest) return '';
    return parsed.origin;
  } catch {
    return '';
  }
}

export function resolvePeerServerBaseUrl(region: ServerRegionTag): string {
  if (region === 'eu') {
    const candidates = [
      process.env.EU_SERVER_URL || '',
      process.env.VITE_EU_SERVER_URL || '',
      'https://eu.cryptohobo.ru',
    ];
    for (const c of candidates) {
      const ok = sanitizePeerBaseUrl(c);
      if (ok) return ok;
    }
    return 'https://eu.cryptohobo.ru';
  }
  const candidates = [
    process.env.RU_SERVER_URL || '',
    process.env.VITE_RU_SERVER_URL || '',
    'https://ru.cryptohobo.ru',
  ];
  for (const c of candidates) {
    const ok = sanitizePeerBaseUrl(c);
    if (ok) return ok;
  }
  return 'https://ru.cryptohobo.ru';
}

export function hasMeaningfulTransferSave(
  playerRow: { net_worth?: number | null; stars_balance?: number | null } | null,
  saveState: Record<string, unknown> | null
): { hasSave: boolean; day: number; netWorth: number; starsBalance: number } {
  const stats =
    saveState && typeof saveState.stats === 'object' && saveState.stats !== null
      ? (saveState.stats as Record<string, unknown>)
      : {};
  const day = Math.max(1, Math.floor(Number(saveState?.day) || 1));
  const tradesCount = Math.max(0, Math.floor(Number(stats.tradesCount) || 0));
  const netWorth = Math.max(0, Number(playerRow?.net_worth ?? saveState?.balance) || 0);
  const starsBalance = Math.max(0, Math.floor(Number(playerRow?.stars_balance) || 0));
  const cosmetics = Array.isArray(saveState?.ownedCosmetics) ? saveState.ownedCosmetics.length : 0;
  const hasProgress = Boolean(
    saveState &&
      (day > 1 ||
        tradesCount > 0 ||
        netWorth > 105 ||
        Boolean(saveState.tutorialDone) ||
        Boolean(saveState.proOwned) ||
        cosmetics > 0 ||
        starsBalance > 0)
  );
  return { hasSave: hasProgress, day, netWorth, starsBalance };
}

interface TransferAccountRow {
  user_id: string | number;
  display_name: string | null;
  nickname_changes: number | null;
  net_worth: number | null;
  balance: number | null;
  stars_balance: number | null;
  is_banned: boolean;
  migrated_from_region: string | null;
  exported_to_region: string | null;
  referral_code?: string | null;
}

async function loadLocalTransferAccount(params: {
  userId?: number;
  email?: string;
}): Promise<{
  player: TransferAccountRow | null;
  state: Record<string, unknown> | null;
  coins: unknown[] | null;
  email: string | null;
}> {
  let resolvedUserId =
    typeof params.userId === 'number' && Number.isSafeInteger(params.userId) && params.userId > 0
      ? params.userId
      : 0;
  let resolvedEmail: string | null = params.email ? normalizeWebEmail(params.email) : null;

  if (!resolvedUserId && resolvedEmail) {
    const byEmail = await db.query<{ user_id: string; email: string }>(
      `select user_id, email from web_accounts where lower(email) = lower($1) limit 1`,
      [resolvedEmail]
    );
    if (byEmail.rows[0]) {
      resolvedUserId = Number(byEmail.rows[0].user_id);
      resolvedEmail = normalizeWebEmail(byEmail.rows[0].email);
    }
  }

  if (!resolvedUserId || !Number.isSafeInteger(resolvedUserId) || resolvedUserId <= 0) {
    return { player: null, state: null, coins: null, email: resolvedEmail };
  }

  const [playerRes, saveRes, webRes] = await Promise.all([
    db.query<TransferAccountRow>(
      `select user_id, display_name, nickname_changes, net_worth, balance, stars_balance,
              is_banned, migrated_from_region, exported_to_region, referral_code
       from players where user_id = $1`,
      [resolvedUserId]
    ),
    db.query<{ state: Record<string, unknown> | null; coins: unknown[] | null }>(
      `select state, coins from saves where user_id = $1`,
      [resolvedUserId]
    ),
    resolvedUserId >= 9_000_000_000_000
      ? db.query<{ email: string }>(`select email from web_accounts where user_id = $1`, [
          resolvedUserId,
        ])
      : Promise.resolve({ rows: [] as Array<{ email: string }> }),
  ]);

  const player = playerRes.rows[0] || null;
  const email = webRes.rows[0]?.email
    ? normalizeWebEmail(webRes.rows[0].email)
    : resolvedEmail;

  return {
    player,
    state: saveRes.rows[0]?.state || null,
    coins: Array.isArray(saveRes.rows[0]?.coins) ? saveRes.rows[0].coins : null,
    email,
  };
}

function summarizeAccount(
  region: ServerRegionTag,
  loaded: Awaited<ReturnType<typeof loadLocalTransferAccount>>
) {
  if (!loaded.player) {
    return {
      exists: false,
      region,
      userId: null,
      provider: null,
      email: loaded.email,
      displayName: '',
      hasSave: false,
      day: 0,
      netWorth: 0,
      starsBalance: 0,
      isBanned: false,
      migratedFromRegion: null,
      exportedToRegion: null,
      canImport: false,
      canExport: false,
    };
  }
  const uid = Number(loaded.player.user_id);
  const s = loaded.state;
  const summary = hasMeaningfulTransferSave(loaded.player, s);
  const stateMigrated =
    typeof s?.migratedFromRegion === 'string' && s.migratedFromRegion
      ? s.migratedFromRegion
      : null;
  const stateExported =
    typeof s?.exportedToRegion === 'string' && s.exportedToRegion ? s.exportedToRegion : null;
  const migratedFromRegion = loaded.player.migrated_from_region || stateMigrated || null;
  const exportedToRegion = loaded.player.exported_to_region || stateExported || null;
  const notUsed = !migratedFromRegion && !exportedToRegion;
  return {
    exists: true,
    region,
    userId: uid,
    provider: uid >= 9_000_000_000_000 ? ('web' as const) : ('telegram' as const),
    email: loaded.email,
    displayName: loaded.player.display_name || 'CryptoHobo',
    hasSave: summary.hasSave,
    day: summary.day,
    netWorth: summary.netWorth,
    starsBalance: summary.starsBalance,
    isBanned: Boolean(loaded.player.is_banned),
    migratedFromRegion,
    exportedToRegion,
    canImport: notUsed && !loaded.player.is_banned,
    canExport: summary.hasSave && notUsed && !loaded.player.is_banned,
  };
}

function isPeerSecretAuthorized(req: Request, transferSecret: string): boolean {
  if (!transferSecret) return false;
  const provided = (req.headers.get('x-transfer-secret') || '').trim();
  if (!provided) return false;
  return secretMatches(provided, transferSecret);
}

export interface TransferRoutesContext {
  req: Request;
  path: string;
  userId: number | null;
  isAdminUser: (uid: number | null) => boolean;
  publicBaseUrl: string;
  marketSecret?: string;
  sendJson: (data: unknown, status?: number) => Response;
  readJson: (req: Request, maxBytes: number) => Promise<Record<string, unknown> | null>;
}

export async function handleTransferRoutes(ctx: TransferRoutesContext): Promise<Response | null> {
  const { req, path, userId, isAdminUser, publicBaseUrl, marketSecret, sendJson, readJson } = ctx;
  const currentServerRegion = resolveServerRegionTag(publicBaseUrl);
  const peerServerRegion: ServerRegionTag = currentServerRegion === 'eu' ? 'ru' : 'eu';
  const transferSecret = resolveTransferSecret(marketSecret);

  const isTransferPath =
    path === '/api/transfer/status' ||
    path === '/api/transfer/export-snapshot' ||
    path === '/api/transfer/import-from-peer' ||
    path === '/api/admin/transfer/status' ||
    path === '/api/admin/transfer/execute' ||
    path === '/api/admin/transfer/reset-flags';
  if (!isTransferPath) return null;

  // --- Server-to-server export endpoint (X-Transfer-Secret OR Admin JWT only) ---
  if (path === '/api/transfer/export-snapshot' && req.method === 'POST') {
    const peerSecretOk = isPeerSecretAuthorized(req, transferSecret);
    const adminOk = Boolean(userId && isAdminUser(userId));
    if (!peerSecretOk && !adminOk) {
      return sendJson({ ok: false, error: userId ? 'forbidden' : 'unauthorized' }, userId ? 403 : 401);
    }

    const body = await readJson(req, 8_000);
    const targetRegion: ServerRegionTag | '' =
      body?.targetRegion === 'ru' ? 'ru' : body?.targetRegion === 'eu' ? 'eu' : '';
    const action =
      body?.action === 'commit' ? 'commit' : body?.action === 'inspect' ? 'inspect' : 'preview';

    const requestedUid = Number(body?.targetUserId || 0);
    const requestedEmail =
      typeof body?.email === 'string' && body.email.trim() ? normalizeWebEmail(body.email) : '';
    const lookupUid =
      Number.isSafeInteger(requestedUid) && requestedUid > 0
        ? requestedUid
        : adminOk && userId
          ? userId
          : 0;

    if (!lookupUid && !requestedEmail) {
      return sendJson({ ok: false, error: 'invalid_target_user_id' }, 400);
    }

    if (action === 'inspect') {
      const loaded = await loadLocalTransferAccount({
        userId: lookupUid || undefined,
        email: requestedEmail || undefined,
      });
      return sendJson({ ok: true, ...summarizeAccount(currentServerRegion, loaded) });
    }

    if (!targetRegion) return sendJson({ ok: false, error: 'invalid_target' }, 400);
    if (targetRegion === currentServerRegion) {
      return sendJson({ ok: false, error: 'same_region' }, 400);
    }

    const loadedForPreview = await loadLocalTransferAccount({
      userId: lookupUid || undefined,
      email: requestedEmail || undefined,
    });
    const resolvedSourceUid = loadedForPreview.player ? Number(loadedForPreview.player.user_id) : 0;

    if (action === 'preview') {
      const p = loadedForPreview.player;
      if (!p) return sendJson({ ok: false, error: 'source_save_empty' }, 404);
      if (p.is_banned) return sendJson({ ok: false, error: 'account_banned' }, 403);
      const s = loadedForPreview.state;
      const c = loadedForPreview.coins;
      const stateMigrated =
        typeof s?.migratedFromRegion === 'string' && s.migratedFromRegion
          ? s.migratedFromRegion
          : null;
      const stateExported =
        typeof s?.exportedToRegion === 'string' && s.exportedToRegion ? s.exportedToRegion : null;
      if (p.migrated_from_region || p.exported_to_region || stateMigrated || stateExported) {
        return sendJson({ ok: false, error: 'already_migrated' }, 409);
      }
      const summary = hasMeaningfulTransferSave(p, s);
      if (!summary.hasSave || !s || !Array.isArray(c)) {
        return sendJson({ ok: false, error: 'source_save_empty' }, 404);
      }
      return sendJson({
        ok: true,
        region: currentServerRegion,
        userId: resolvedSourceUid,
        provider: resolvedSourceUid >= 9_000_000_000_000 ? 'web' : 'telegram',
        email: loadedForPreview.email,
        displayName: p.display_name || 'CryptoHobo',
        nicknameChanges: Math.max(0, Math.floor(Number(p.nickname_changes) || 0)),
        starsBalance: summary.starsBalance,
        day: summary.day,
        netWorth: summary.netWorth,
        state: s,
        coins: c,
      });
    }

    // action === 'commit': atomically lock exported_to_region and move stars_balance
    if (!resolvedSourceUid) {
      return sendJson({ ok: false, error: 'source_save_empty' }, 404);
    }
    const commitOutcome = await withTransaction(async (tx) => {
      const playerRes = await tx.query<{
        net_worth: number | null;
        stars_balance: number | null;
        is_banned: boolean;
        migrated_from_region: string | null;
        exported_to_region: string | null;
      }>(
        `select net_worth, stars_balance, is_banned, migrated_from_region, exported_to_region
         from players where user_id = $1 for update`,
        [resolvedSourceUid]
      );
      const saveRes = await tx.query<{ state: Record<string, unknown> | null }>(
        `select state from saves where user_id = $1 for update`,
        [resolvedSourceUid]
      );
      const p = playerRes.rows[0];
      if (!p) return { status: 404, body: { ok: false, error: 'source_save_empty' } };
      if (p.is_banned) return { status: 403, body: { ok: false, error: 'account_banned' } };
      const s = saveRes.rows[0]?.state || null;
      const stateMigrated =
        typeof s?.migratedFromRegion === 'string' && s.migratedFromRegion
          ? s.migratedFromRegion
          : null;
      const stateExported =
        typeof s?.exportedToRegion === 'string' && s.exportedToRegion ? s.exportedToRegion : null;
      if (p.migrated_from_region || p.exported_to_region || stateMigrated || stateExported) {
        return { status: 409, body: { ok: false, error: 'already_migrated' } };
      }
      const summary = hasMeaningfulTransferSave(p, s);
      if (!summary.hasSave || !s) {
        return { status: 404, body: { ok: false, error: 'source_save_empty' } };
      }
      const nowIso = new Date().toISOString();
      const stampedState: Record<string, unknown> = {
        ...s,
        exportedToRegion: targetRegion,
        exportedAtMs: Date.now(),
      };
      await tx.query(
        `update players
         set exported_to_region = $2,
             migrated_at = coalesce(migrated_at, now()),
             stars_balance = 0,
             updated_at = now()
         where user_id = $1`,
        [resolvedSourceUid, targetRegion]
      );
      await tx.query(`update saves set state = $2::jsonb, updated_at = $3 where user_id = $1`, [
        resolvedSourceUid,
        JSON.stringify(stampedState),
        nowIso,
      ]);
      return {
        status: 200,
        body: {
          ok: true,
          starsTransferred: summary.starsBalance,
          exportedToRegion: targetRegion,
        },
      };
    });
    return sendJson(commitOutcome.body, commitOutcome.status);
  }

  // --- All remaining transfer routes are STRICTLY ADMIN-ONLY ---
  if (!userId) return sendJson({ ok: false, error: 'unauthorized' }, 401);
  if (!isAdminUser(userId)) {
    return sendJson({ ok: false, error: 'forbidden' }, 403);
  }

  const callPeerWithSecret = async (
    peerRegion: ServerRegionTag,
    payload: Record<string, unknown>
  ): Promise<{ ok: true; data: Record<string, unknown>; status: number } | { ok: false; error: string; status: number }> => {
    if (!transferSecret) {
      return { ok: false, error: 'peer_secret_missing', status: 503 };
    }
    const peerBaseUrl = resolvePeerServerBaseUrl(peerRegion);
    if (!peerBaseUrl) {
      return { ok: false, error: 'source_unavailable', status: 502 };
    }
    try {
      const peerRes = await fetch(`${peerBaseUrl}/api/transfer/export-snapshot`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Transfer-Secret': transferSecret,
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(8_000),
      });
      const peerData = (await peerRes.json().catch(() => null)) as Record<string, unknown> | null;
      if (!peerRes.ok || !peerData?.ok) {
        const err = typeof peerData?.error === 'string' ? peerData.error : 'source_unavailable';
        return { ok: false, error: err, status: peerRes.status || 502 };
      }
      return { ok: true, data: peerData, status: peerRes.status };
    } catch {
      return { ok: false, error: 'source_unreachable', status: 502 };
    }
  };

  // Legacy GET /api/transfer/status (now admin-only)
  if (path === '/api/transfer/status' && req.method === 'GET') {
    const loaded = await loadLocalTransferAccount({ userId });
    return sendJson({ ok: true, ...summarizeAccount(currentServerRegion, loaded) });
  }

  // Admin: Inspect target player's transfer status on BOTH local and peer servers
  if (path === '/api/admin/transfer/status' && req.method === 'POST') {
    const body = await readJson(req, 4_000);
    const targetUserId = Number(body?.targetUserId || 0);
    if (!Number.isSafeInteger(targetUserId) || targetUserId <= 0) {
      return sendJson({ ok: false, error: 'invalid_target_user_id' }, 400);
    }

    const localLoaded = await loadLocalTransferAccount({ userId: targetUserId });
    const localSummary = summarizeAccount(currentServerRegion, localLoaded);
    const peerLookupPayload =
      localSummary.provider === 'web' && localSummary.email
        ? { action: 'inspect', email: localSummary.email }
        : { action: 'inspect', targetUserId };

    let peerResult: Record<string, unknown> | null = null;
    let peerError: string | null = null;
    if (!transferSecret) {
      peerError = 'peer_secret_missing';
    } else {
      const peerRes = await callPeerWithSecret(peerServerRegion, peerLookupPayload);
      if (peerRes.ok) {
        peerResult = { ...peerRes.data, reachable: true };
      } else {
        peerError = peerRes.error;
      }
    }

    const peerSummary = peerResult as {
      exists?: boolean;
      hasSave?: boolean;
      canExport?: boolean;
      canImport?: boolean;
      migratedFromRegion?: string | null;
      exportedToRegion?: string | null;
    } | null;

    const canExecuteImport = Boolean(
      localSummary.exists &&
        localSummary.canImport &&
        peerSummary?.exists &&
        peerSummary?.hasSave &&
        peerSummary?.canExport
    );

    return sendJson({
      ok: true,
      currentRegion: currentServerRegion,
      peerRegion: peerServerRegion,
      peerConfigured: Boolean(transferSecret && resolvePeerServerBaseUrl(peerServerRegion)),
      peerError,
      local: localSummary,
      peer: peerResult,
      canExecuteImport,
    });
  }

  // Admin: Reset migration flags on current server (for fixing stuck/test transfers)
  if (path === '/api/admin/transfer/reset-flags' && req.method === 'POST') {
    const body = await readJson(req, 4_000);
    const targetUserId = Number(body?.targetUserId || 0);
    if (!Number.isSafeInteger(targetUserId) || targetUserId <= 0) {
      return sendJson({ ok: false, error: 'invalid_target_user_id' }, 400);
    }

    const outcome = await withTransaction(async (tx) => {
      const pRes = await tx.query<{ user_id: string }>(
        `select user_id from players where user_id = $1 for update`,
        [targetUserId]
      );
      if (pRes.rows.length === 0) return { found: false as const };

      await tx.query(
        `update players
         set migrated_from_region = null,
             exported_to_region = null,
             migrated_at = null,
             updated_at = now()
         where user_id = $1`,
        [targetUserId]
      );

      const sRes = await tx.query<{ state: Record<string, unknown> | null }>(
        `select state from saves where user_id = $1 for update`,
        [targetUserId]
      );
      const st = sRes.rows[0]?.state;
      if (st && typeof st === 'object' && !Array.isArray(st)) {
        const nextSt: Record<string, unknown> = { ...st };
        delete nextSt.migratedFromRegion;
        delete nextSt.migratedAtMs;
        delete nextSt.exportedToRegion;
        delete nextSt.exportedAtMs;
        const prevRev = Math.max(0, Math.floor(Number(nextSt.adminRevision) || 0));
        const prevSeq = Math.max(0, Math.floor(Number(nextSt.saveSeq) || 0));
        nextSt.adminRevision = prevRev + 1;
        nextSt.saveSeq = prevSeq + 1;
        await tx.query(`update saves set state = $2::jsonb, updated_at = now() where user_id = $1`, [
          targetUserId,
          JSON.stringify(nextSt),
        ]);
      }
      return { found: true as const };
    });

    if (!outcome.found) return sendJson({ ok: false, error: 'player_not_found' }, 404);
    return sendJson({ ok: true, targetUserId, region: currentServerRegion });
  }

  // Admin: Execute verified one-time cross-server transfer into the CURRENT server
  if (
    (path === '/api/admin/transfer/execute' || path === '/api/transfer/import-from-peer') &&
    req.method === 'POST'
  ) {
    const body = await readJson(req, 12_000);
    const sourceRegion: ServerRegionTag | '' =
      body?.sourceRegion === 'eu' ? 'eu' : body?.sourceRegion === 'ru' ? 'ru' : '';
    const isAdminExec = path === '/api/admin/transfer/execute';
    const targetUserId = isAdminExec ? Number(body?.targetUserId || 0) : userId;

    if (!Number.isSafeInteger(targetUserId) || targetUserId <= 0) {
      return sendJson({ ok: false, error: 'invalid_target_user_id' }, 400);
    }
    if (!sourceRegion) {
      return sendJson({ ok: false, error: 'invalid_source' }, 400);
    }
    if (sourceRegion === currentServerRegion) {
      return sendJson({ ok: false, error: 'same_region' }, 400);
    }
    if (!transferSecret) {
      return sendJson({ ok: false, error: 'peer_secret_missing' }, 503);
    }

    const targetLoaded = await loadLocalTransferAccount({ userId: targetUserId });
    const targetPlayer = targetLoaded.player;
    if (!targetPlayer) {
      return sendJson({ ok: false, error: 'player_not_found' }, 404);
    }
    if (targetPlayer.is_banned) {
      return sendJson({ ok: false, error: 'account_banned' }, 403);
    }

    const existingTargetState = targetLoaded.state;
    if (
      targetPlayer.migrated_from_region ||
      targetPlayer.exported_to_region ||
      (existingTargetState &&
        ((typeof existingTargetState.migratedFromRegion === 'string' &&
          existingTargetState.migratedFromRegion) ||
          (typeof existingTargetState.exportedToRegion === 'string' &&
            existingTargetState.exportedToRegion)))
    ) {
      return sendJson({ ok: false, error: 'already_migrated' }, 409);
    }

    const isTargetWeb = targetUserId >= 9_000_000_000_000;
    const targetEmail = targetLoaded.email ? normalizeWebEmail(targetLoaded.email) : '';
    const peerBaseLookup =
      isTargetWeb && targetEmail
        ? { email: targetEmail }
        : { targetUserId };

    const previewRes = await callPeerWithSecret(sourceRegion, {
      ...peerBaseLookup,
      targetRegion: currentServerRegion,
      action: 'preview',
    });
    if (!previewRes.ok) {
      return sendJson({ ok: false, error: previewRes.error }, previewRes.status);
    }
    const previewData = previewRes.data;

    const sourceUid = Number(previewData.userId || 0);
    const sourceEmail =
      typeof previewData.email === 'string' ? normalizeWebEmail(previewData.email) : '';
    const isSourceWeb = sourceUid >= 9_000_000_000_000;
    if (isTargetWeb) {
      if (!isSourceWeb || !sourceEmail || !targetEmail || sourceEmail !== targetEmail) {
        return sendJson({ ok: false, error: 'account_mismatch' }, 403);
      }
    } else if (!Number.isSafeInteger(sourceUid) || sourceUid !== targetUserId) {
      return sendJson({ ok: false, error: 'account_mismatch' }, 403);
    }

    const rawSourceState = previewData.state;
    const rawSourceCoins = previewData.coins;
    if (
      !rawSourceState ||
      typeof rawSourceState !== 'object' ||
      Array.isArray(rawSourceState) ||
      !Array.isArray(rawSourceCoins)
    ) {
      return sendJson({ ok: false, error: 'source_save_empty' }, 404);
    }

    const nowMs = Date.now();
    const targetRefCode = targetPlayer.referral_code || generateReferralCode(targetUserId, 0);
    const clonedState = structuredClone(rawSourceState) as Record<string, unknown>;
    clonedState.adminRevision = 0;
    clonedState.syndicateId = '';
    clonedState.customSyndicate = null;
    clonedState.clanXp = 0;
    clonedState.clanTreasury = 0;
    clonedState.clanContribTotal = 0;
    clonedState.clanUpgrades = {};
    clonedState.referral = {
      myCode: targetRefCode,
      invitees: [],
      claimedMilestoneIds: [],
      totalClaimedInvitees: 0,
      dailyClaimsCount: 0,
      dailyClaimsDate: new Date(nowMs).toISOString().slice(0, 10),
      lastClaimAtMs: 0,
    };

    const verified = sanitizeAndVerifySync({
      existingState: clonedState,
      existingCoins: rawSourceCoins,
      existingUpdatedAtMs: nowMs,
      incomingState: clonedState,
      incomingCoins: rawSourceCoins,
      isInClan: false,
      serverReferralCode: targetRefCode,
      nowMs,
      isAdmin: false,
    });
    if (!verified.ok) {
      return sendJson({ ok: false, error: 'invalid_source_save' }, 422);
    }

    const commitRes = await callPeerWithSecret(sourceRegion, {
      ...peerBaseLookup,
      targetRegion: currentServerRegion,
      action: 'commit',
    });
    if (!commitRes.ok) {
      return sendJson({ ok: false, error: commitRes.error }, commitRes.status);
    }
    const starsTransferred = Math.max(0, Math.floor(Number(commitRes.data.starsTransferred) || 0));

    const prevTargetRev = Math.max(0, Math.floor(Number(existingTargetState?.adminRevision) || 0));
    const prevTargetSeq = Math.max(0, Math.floor(Number(existingTargetState?.saveSeq) || 0));
    const peerSeq = Math.max(0, Math.floor(Number(clonedState.saveSeq) || 0));
    const finalState: Record<string, unknown> = {
      ...verified.verifiedState,
      adminRevision: prevTargetRev + 1,
      saveSeq: Math.max(prevTargetSeq, peerSeq) + 1,
      migratedFromRegion: sourceRegion,
      migratedAtMs: nowMs,
    };

    const sourceDisplayName =
      typeof previewData.displayName === 'string' && previewData.displayName.trim()
        ? sanitizeWebDisplayName(
            previewData.displayName,
            sourceEmail || targetEmail || 'CryptoHobo'
          )
        : '';
    const sourceNickChanges = Math.max(0, Math.floor(Number(previewData.nicknameChanges) || 0));

    const importTxRes = await withTransaction(async (tx) => {
      const lockedRes = await tx.query<{
        stars_balance: number | null;
        display_name: string | null;
        nickname_changes: number | null;
        migrated_from_region: string | null;
        exported_to_region: string | null;
      }>(
        `select stars_balance, display_name, nickname_changes, migrated_from_region, exported_to_region
         from players where user_id = $1 for update`,
        [targetUserId]
      );
      const locked = lockedRes.rows[0];
      if (!locked || locked.migrated_from_region || locked.exported_to_region) {
        return { conflict: true as const };
      }

      let nextDisplayName = locked.display_name || 'CryptoHobo';
      let nextNickChanges = Math.max(0, Math.floor(Number(locked.nickname_changes) || 0));
      if (nextNickChanges === 0 && sourceDisplayName && sourceDisplayName !== nextDisplayName) {
        const collision = await tx.query<{ user_id: string }>(
          `select user_id from players where lower(display_name) = lower($1) and user_id <> $2 limit 1`,
          [sourceDisplayName, targetUserId]
        );
        if (collision.rows.length === 0) {
          nextDisplayName = sourceDisplayName;
          nextNickChanges = sourceNickChanges;
        }
      }

      const nextStarsBalance =
        Math.max(0, Math.floor(Number(locked.stars_balance) || 0)) + starsTransferred;

      await tx.query(
        `insert into saves (user_id, state, coins, updated_at)
         values ($1, $2::jsonb, $3::jsonb, now())
         on conflict (user_id) do update set
           state = excluded.state, coins = excluded.coins, updated_at = now()`,
        [targetUserId, JSON.stringify(finalState), JSON.stringify(verified.verifiedCoins)]
      );

      await tx.query(
        `update players
         set lang = $2,
             balance = $3,
             net_worth = $4,
             season_points = $5,
             season_number = $6,
             league_id = $7,
             syndicate_tag = '',
             avatar = coalesce($8, avatar),
             score_verified = true,
             first_trades_count = greatest(first_trades_count, $9),
             stars_balance = $10,
             display_name = $11,
             nickname_changes = $12,
             migrated_from_region = $13,
             migrated_at = now(),
             last_verified_at = now(),
             updated_at = now()
         where user_id = $1`,
        [
          targetUserId,
          verified.lang,
          verified.balance,
          verified.netWorth,
          verified.seasonPoints,
          verified.seasonNumber,
          verified.leagueId,
          verified.avatar,
          verified.tradesCount,
          nextStarsBalance,
          nextDisplayName,
          nextNickChanges,
          sourceRegion,
        ]
      );
      return {
        conflict: false as const,
        starsBalance: nextStarsBalance,
        displayName: nextDisplayName,
      };
    });

    if (importTxRes.conflict) {
      return sendJson({ ok: false, error: 'already_migrated' }, 409);
    }

    return sendJson({
      ok: true,
      targetUserId,
      migratedFromRegion: sourceRegion,
      targetRegion: currentServerRegion,
      starsTransferred,
      starsBalance: importTxRes.starsBalance,
      displayName: importTxRes.displayName,
      day: Math.max(1, Math.floor(Number(finalState.day) || 1)),
      netWorth: verified.netWorth,
      save: {
        state: finalState,
        coins: verified.verifiedCoins,
        updated_at: new Date(nowMs).toISOString(),
      },
    });
  }

  return null;
}
