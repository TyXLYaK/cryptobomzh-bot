import { db, withTransaction } from '../db';
import { sanitizeAndVerifySync } from '../../src/core/antiCheat';
import { normalizeWebEmail, sanitizeWebDisplayName } from '../webAuthAndPaddle';
import { generateReferralCode } from './shareAndReferralRoutes';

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

function sanitizePeerBaseUrl(rawUrl: string): string {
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

export interface TransferRoutesContext {
  req: Request;
  path: string;
  userId: number;
  publicBaseUrl: string;
  sendJson: (data: unknown, status?: number) => Response;
  readJson: (req: Request, maxBytes: number) => Promise<Record<string, unknown> | null>;
}

export async function handleTransferRoutes(ctx: TransferRoutesContext): Promise<Response | null> {
  const { req, path, userId, publicBaseUrl, sendJson, readJson } = ctx;
  const currentServerRegion = resolveServerRegionTag(publicBaseUrl);

  // Inspect whether this signed-in account can import/export on the active server (1-time cross-server transfer)
  if (path === '/api/transfer/status' && req.method === 'GET') {
    const [playerRes, saveRes, webRes] = await Promise.all([
      db.query<{
        display_name: string | null;
        net_worth: number | null;
        balance: number | null;
        stars_balance: number | null;
        is_banned: boolean;
        migrated_from_region: string | null;
        exported_to_region: string | null;
      }>(
        `select display_name, net_worth, balance, stars_balance, is_banned, migrated_from_region, exported_to_region
         from players where user_id = $1`,
        [userId]
      ),
      db.query<{ state: Record<string, unknown> | null }>(
        `select state from saves where user_id = $1`,
        [userId]
      ),
      userId >= 9_000_000_000_000
        ? db.query<{ email: string }>(`select email from web_accounts where user_id = $1`, [userId])
        : Promise.resolve({ rows: [] as Array<{ email: string }> }),
    ]);
    const p = playerRes.rows[0] || null;
    if (p?.is_banned) return sendJson({ ok: false, error: 'account_banned' }, 403);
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
    const canImport = Boolean(p && !migratedFromRegion && !exportedToRegion);
    const canExport = Boolean(p && summary.hasSave && !migratedFromRegion && !exportedToRegion);
    return sendJson({
      ok: true,
      region: currentServerRegion,
      userId,
      provider: userId >= 9_000_000_000_000 ? 'web' : 'telegram',
      email: webRes.rows[0]?.email ? normalizeWebEmail(webRes.rows[0].email) : null,
      displayName: p?.display_name || 'CryptoHobo',
      hasSave: summary.hasSave,
      day: summary.day,
      netWorth: summary.netWorth,
      starsBalance: summary.starsBalance,
      migratedFromRegion,
      exportedToRegion,
      canImport,
      canExport,
    });
  }

  // Server-verified source snapshot preview & atomic 1-time export lock (called by peer server during transfer)
  if (path === '/api/transfer/export-snapshot' && req.method === 'POST') {
    const body = await readJson(req, 8_000);
    const targetRegion: ServerRegionTag | '' =
      body?.targetRegion === 'ru' ? 'ru' : body?.targetRegion === 'eu' ? 'eu' : '';
    const action = body?.action === 'commit' ? 'commit' : 'preview';
    if (!targetRegion) return sendJson({ ok: false, error: 'invalid_target' }, 400);
    if (targetRegion === currentServerRegion)
      return sendJson({ ok: false, error: 'same_region' }, 400);

    if (action === 'preview') {
      const [playerRes, saveRes, webRes] = await Promise.all([
        db.query<{
          display_name: string | null;
          nickname_changes: number | null;
          net_worth: number | null;
          balance: number | null;
          stars_balance: number | null;
          is_banned: boolean;
          migrated_from_region: string | null;
          exported_to_region: string | null;
        }>(
          `select display_name, nickname_changes, net_worth, balance, stars_balance, is_banned, migrated_from_region, exported_to_region
           from players where user_id = $1`,
          [userId]
        ),
        db.query<{ state: Record<string, unknown> | null; coins: unknown[] | null }>(
          `select state, coins from saves where user_id = $1`,
          [userId]
        ),
        userId >= 9_000_000_000_000
          ? db.query<{ email: string }>(`select email from web_accounts where user_id = $1`, [
              userId,
            ])
          : Promise.resolve({ rows: [] as Array<{ email: string }> }),
      ]);
      const p = playerRes.rows[0];
      if (!p) return sendJson({ ok: false, error: 'source_save_empty' }, 404);
      if (p.is_banned) return sendJson({ ok: false, error: 'account_banned' }, 403);
      const s = saveRes.rows[0]?.state || null;
      const c = saveRes.rows[0]?.coins || null;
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
        userId,
        provider: userId >= 9_000_000_000_000 ? 'web' : 'telegram',
        email: webRes.rows[0]?.email ? normalizeWebEmail(webRes.rows[0].email) : null,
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
        [userId]
      );
      const saveRes = await tx.query<{ state: Record<string, unknown> | null }>(
        `select state from saves where user_id = $1 for update`,
        [userId]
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
        [userId, targetRegion]
      );
      await tx.query(
        `update saves set state = $2::jsonb, updated_at = $3 where user_id = $1`,
        [userId, JSON.stringify(stampedState), nowIso]
      );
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

  // Bidirectional one-time verified transfer (EU <-> RU) for Telegram, Email/Password, Google & APK accounts
  if (path === '/api/transfer/import-from-peer' && req.method === 'POST') {
    const body = await readJson(req, 12_000);
    const sourceRegion: ServerRegionTag | '' =
      body?.sourceRegion === 'eu' ? 'eu' : body?.sourceRegion === 'ru' ? 'ru' : '';
    const sourceToken = typeof body?.sourceToken === 'string' ? body.sourceToken.trim() : '';
    if (!sourceRegion || !sourceToken || sourceToken.length > 2_000) {
      return sendJson({ ok: false, error: 'invalid_source' }, 400);
    }
    if (sourceRegion === currentServerRegion) {
      return sendJson({ ok: false, error: 'same_region' }, 400);
    }
    if (!sourceToken.includes('.')) {
      return sendJson({ ok: false, error: 'invalid_source_token' }, 400);
    }

    const [targetPlayerRes, targetSaveRes, targetWebAccRes] = await Promise.all([
      db.query<{
        is_banned: boolean;
        referral_code: string | null;
        display_name: string | null;
        nickname_changes: number | null;
        stars_balance: number | null;
        migrated_from_region: string | null;
        exported_to_region: string | null;
      }>(
        `select is_banned, referral_code, display_name, nickname_changes, stars_balance, migrated_from_region, exported_to_region
         from players where user_id = $1`,
        [userId]
      ),
      db.query<{ state: Record<string, unknown> | null }>(
        `select state from saves where user_id = $1`,
        [userId]
      ),
      userId >= 9_000_000_000_000
        ? db.query<{ email: string }>(`select email from web_accounts where user_id = $1`, [userId])
        : Promise.resolve({ rows: [] as Array<{ email: string }> }),
    ]);

    const targetPlayer = targetPlayerRes.rows[0];
    if (!targetPlayer) {
      return sendJson({ ok: false, error: 'player_not_found' }, 404);
    }
    if (targetPlayer.is_banned) {
      return sendJson({ ok: false, error: 'account_banned' }, 403);
    }
    const existingTargetState = targetSaveRes.rows[0]?.state || null;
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

    const peerBaseUrl = resolvePeerServerBaseUrl(sourceRegion);
    if (!peerBaseUrl) {
      return sendJson({ ok: false, error: 'source_unavailable' }, 502);
    }

    const callPeerExport = async (action: 'preview' | 'commit') => {
      const peerRes = await fetch(`${peerBaseUrl}/api/transfer/export-snapshot`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${sourceToken}`,
        },
        body: JSON.stringify({ targetRegion: currentServerRegion, action }),
        signal: AbortSignal.timeout(8_000),
      });
      const peerData = (await peerRes.json().catch(() => null)) as Record<string, unknown> | null;
      return { peerRes, peerData };
    };

    let previewData: Record<string, unknown> | null = null;
    try {
      const { peerRes, peerData } = await callPeerExport('preview');
      if (peerRes.status === 401 || peerRes.status === 403) {
        return sendJson({ ok: false, error: 'source_auth_expired' }, 401);
      }
      if (peerRes.status === 409 || peerData?.error === 'already_migrated') {
        return sendJson({ ok: false, error: 'already_migrated' }, 409);
      }
      if (peerRes.status === 404 || peerData?.error === 'source_save_empty') {
        return sendJson({ ok: false, error: 'source_save_empty' }, 404);
      }
      if (!peerRes.ok || !peerData?.ok) {
        return sendJson({ ok: false, error: 'source_unavailable' }, 502);
      }
      previewData = peerData;
    } catch {
      return sendJson({ ok: false, error: 'source_unreachable' }, 502);
    }

    const sourceUid = Number(previewData.userId || 0);
    const sourceEmail =
      typeof previewData.email === 'string' ? normalizeWebEmail(previewData.email) : '';
    const targetEmail =
      typeof targetWebAccRes.rows[0]?.email === 'string'
        ? normalizeWebEmail(targetWebAccRes.rows[0].email)
        : '';
    const isTargetWeb = userId >= 9_000_000_000_000;
    const isSourceWeb = sourceUid >= 9_000_000_000_000;
    if (isTargetWeb) {
      if (!isSourceWeb || !sourceEmail || !targetEmail || sourceEmail !== targetEmail) {
        return sendJson({ ok: false, error: 'account_mismatch' }, 403);
      }
    } else if (!Number.isSafeInteger(sourceUid) || sourceUid !== userId) {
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
    const targetRefCode = targetPlayer.referral_code || generateReferralCode(userId, 0);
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

    let starsTransferred = 0;
    try {
      const { peerRes, peerData } = await callPeerExport('commit');
      if (peerRes.status === 409 || peerData?.error === 'already_migrated') {
        return sendJson({ ok: false, error: 'already_migrated' }, 409);
      }
      if (peerRes.status === 401 || peerRes.status === 403) {
        return sendJson({ ok: false, error: 'source_auth_expired' }, 401);
      }
      if (peerRes.status === 404 || peerData?.error === 'source_save_empty') {
        return sendJson({ ok: false, error: 'source_save_empty' }, 404);
      }
      if (!peerRes.ok || !peerData?.ok) {
        return sendJson({ ok: false, error: 'source_unavailable' }, 502);
      }
      starsTransferred = Math.max(0, Math.floor(Number(peerData.starsTransferred) || 0));
    } catch {
      return sendJson({ ok: false, error: 'source_unreachable' }, 502);
    }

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
        [userId]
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
          [sourceDisplayName, userId]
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
        [userId, JSON.stringify(finalState), JSON.stringify(verified.verifiedCoins)]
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
          userId,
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
      migratedFromRegion: sourceRegion,
      starsBalance: importTxRes.starsBalance,
      displayName: importTxRes.displayName,
      save: {
        state: finalState,
        coins: verified.verifiedCoins,
        updated_at: new Date(nowMs).toISOString(),
      },
    });
  }

  return null;
}
