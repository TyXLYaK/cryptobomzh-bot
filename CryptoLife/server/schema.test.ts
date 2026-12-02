import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { describe, expect, test } from 'bun:test';
import { DONATE_CATALOG, DONATE_CONFIG } from '../src/core/donate';
import {
  applyStarPurchaseToSnapshot,
  getServerStarSku,
  MAX_CASH_PACKS_PER_UTC_DAY,
  SERVER_STAR_CATALOG,
} from '../supabase/functions/game-api/starsCatalog';

const coreMigrationUrl = new URL(
  '../supabase/migrations/202611290001_online_game_core.sql',
  import.meta.url
);
const starsRefMigrationUrl = new URL(
  '../supabase/migrations/202611300002_telegram_stars_and_referrals.sql',
  import.meta.url
);

const chatMigrationUrl = new URL(
  '../supabase/migrations/202611300003_online_chat.sql',
  import.meta.url
);
const clansMigrationUrl = new URL(
  '../supabase/migrations/202611300004_player_clans.sql',
  import.meta.url
);
const dmMigrationUrl = new URL(
  '../supabase/migrations/202611300005_direct_messages.sql',
  import.meta.url
);
const clanMgmtFramesMigrationUrl = new URL(
  '../supabase/migrations/202612010006_clan_management_and_chat_frames.sql',
  import.meta.url
);
const anticheatMigrationUrl = new URL(
  '../supabase/migrations/202612010007_anticheat_hardening.sql',
  import.meta.url
);
const scalabilityMigrationUrl = new URL(
  '../supabase/migrations/202612020008_scalability_and_optimization.sql',
  import.meta.url
);

describe('Supabase SQL migrations & Edge Function parity', () => {
  test('applies all migrations cleanly with RLS and constraints enforced', async () => {
    const db = new PGlite();
    try {
      await db.exec('create role anon; create role authenticated; create role service_role;');
      await db.exec(await readFile(coreMigrationUrl, 'utf8'));
      await db.exec(await readFile(starsRefMigrationUrl, 'utf8'));
      await db.exec(await readFile(chatMigrationUrl, 'utf8'));
      await db.exec(await readFile(clansMigrationUrl, 'utf8'));
      await db.exec(await readFile(dmMigrationUrl, 'utf8'));
      await db.exec(await readFile(clanMgmtFramesMigrationUrl, 'utf8'));
      await db.exec(await readFile(anticheatMigrationUrl, 'utf8'));
      await db.exec(await readFile(scalabilityMigrationUrl, 'utf8'));

      const columns = await db.query<{ table_name: string; column_name: string }>(
        `select table_name, column_name from information_schema.columns
         where table_schema = 'public' and table_name in ('players', 'saves', 'star_purchases', 'referrals', 'chat_messages', 'clans', 'clan_invites', 'direct_messages')`
      );
      const names = new Set(columns.rows.map((row) => `${row.table_name}.${row.column_name}`));
      expect(names.has('players.score_verified')).toBe(true);
      expect(names.has('players.cheat_strikes')).toBe(true);
      expect(names.has('players.cheat_reason')).toBe(true);
      expect(names.has('players.is_banned')).toBe(true);
      expect(names.has('players.last_verified_at')).toBe(true);
      expect(names.has('players.referral_code')).toBe(true);
      expect(names.has('players.message_frame_id')).toBe(true);
      expect(names.has('players.cosmetic_id')).toBe(true);
      expect(names.has('players.daily_tournament_pnl')).toBe(true);
      expect(names.has('players.clan_contrib_total')).toBe(true);
      expect(names.has('players.profile_hidden')).toBe(true);
      expect(names.has('players.trades_count')).toBe(true);
      expect(names.has('players.copy_profile')).toBe(true);

      // Verify fixed partial leaderboard index + missing syndicate & DM indexes exist
      const idxRows = await db.query<{ indexname: string; indexdef: string }>(
        `select indexname, indexdef from pg_indexes where schemaname = 'public'`
      );
      const idxMap = new Map(idxRows.rows.map((r) => [r.indexname, r.indexdef]));
      expect(idxMap.get('players_verified_season_idx') || '').toContain('is_banned = false');
      expect(idxMap.get('players_verified_season_idx') || '').toContain('net_worth');
      expect(idxMap.has('players_syndicate_active_idx')).toBe(true);
      expect(idxMap.has('dm_sender_id_idx')).toBe(true);
      expect(idxMap.has('dm_recipient_id_idx')).toBe(true);
      expect(idxMap.has('chat_messages_global_id_idx')).toBe(true);
      expect(names.has('saves.state')).toBe(true);
      expect(names.has('saves.coins')).toBe(true);
      expect(names.has('star_purchases.charge_id')).toBe(true);
      expect(names.has('star_purchases.stars_amount')).toBe(true);
      expect(names.has('referrals.invitee_user_id')).toBe(true);
      expect(names.has('referrals.inviter_user_id')).toBe(true);
      expect(names.has('chat_messages.channel')).toBe(true);
      expect(names.has('chat_messages.message_frame_id')).toBe(true);
      expect(names.has('clans.tag')).toBe(true);
      expect(names.has('clans.founder_user_id')).toBe(true);
      expect(names.has('clans.role_labels')).toBe(true);
      expect(names.has('clans.member_roles')).toBe(true);
      expect(names.has('clan_invites.clan_tag')).toBe(true);
      expect(names.has('clan_invites.inviter_user_id')).toBe(true);
      expect(names.has('clan_invites.invitee_user_id')).toBe(true);
      expect(names.has('clan_invites.status')).toBe(true);
      expect(names.has('direct_messages.sender_user_id')).toBe(true);
      expect(names.has('direct_messages.recipient_user_id')).toBe(true);
      expect(names.has('direct_messages.text')).toBe(true);
      expect(names.has('direct_messages.read_at')).toBe(true);
      expect(names.has('direct_messages.message_frame_id')).toBe(true);

      const grants = await db.query<{
        anon_saves: boolean;
        anon_stars: boolean;
        anon_refs: boolean;
        anon_clans: boolean;
        anon_invites: boolean;
        anon_dm: boolean;
        service_saves: boolean;
        service_stars: boolean;
        service_refs: boolean;
        service_clans: boolean;
        service_invites: boolean;
        service_dm: boolean;
      }>(
        `select has_table_privilege('anon', 'public.saves', 'SELECT') as anon_saves,
                has_table_privilege('anon', 'public.star_purchases', 'SELECT') as anon_stars,
                has_table_privilege('anon', 'public.referrals', 'SELECT') as anon_refs,
                has_table_privilege('anon', 'public.clans', 'SELECT') as anon_clans,
                has_table_privilege('anon', 'public.clan_invites', 'SELECT') as anon_invites,
                has_table_privilege('anon', 'public.direct_messages', 'SELECT') as anon_dm,
                has_table_privilege('service_role', 'public.saves', 'SELECT') as service_saves,
                has_table_privilege('service_role', 'public.star_purchases', 'INSERT') as service_stars,
                has_table_privilege('service_role', 'public.referrals', 'INSERT') as service_refs,
                has_table_privilege('service_role', 'public.clans', 'INSERT') as service_clans,
                has_table_privilege('service_role', 'public.clan_invites', 'INSERT') as service_invites,
                has_table_privilege('service_role', 'public.direct_messages', 'INSERT') as service_dm`
      );
      expect(grants.rows[0]?.anon_saves).toBe(false);
      expect(grants.rows[0]?.anon_stars).toBe(false);
      expect(grants.rows[0]?.anon_refs).toBe(false);
      expect(grants.rows[0]?.anon_clans).toBe(false);
      expect(grants.rows[0]?.anon_invites).toBe(false);
      expect(grants.rows[0]?.anon_dm).toBe(false);
      expect(grants.rows[0]?.service_saves).toBe(true);
      expect(grants.rows[0]?.service_stars).toBe(true);
      expect(grants.rows[0]?.service_refs).toBe(true);
      expect(grants.rows[0]?.service_clans).toBe(true);
      expect(grants.rows[0]?.service_invites).toBe(true);
      expect(grants.rows[0]?.service_dm).toBe(true);

      // Constraint check: self-referral must be rejected by Postgres
      await db.query(`insert into public.players (user_id, referral_code) values (1001, 'CB-AAA111')`);
      let selfRefBlocked = false;
      try {
        await db.query(
          `insert into public.referrals (invitee_user_id, inviter_user_id, referral_code)
           values (1001, 1001, 'CB-AAA111')`
        );
      } catch {
        selfRefBlocked = true;
      }
      expect(selfRefBlocked).toBe(true);

      // Constraint check: self-DM must be rejected by Postgres
      let selfDmBlocked = false;
      try {
        await db.query(
          `insert into public.direct_messages (sender_user_id, recipient_user_id, text)
           values (1001, 1001, 'hi myself')`
        );
      } catch {
        selfDmBlocked = true;
      }
      expect(selfDmBlocked).toBe(true);

      // Constraint check: self-clan-invite must be rejected by Postgres
      await db.query(
        `insert into public.clans (tag, name, icon, founder_user_id, founder_name)
         values ('TEST', 'Test Clan', '⚔️', 1001, 'Founder')`
      );
      let selfInviteBlocked = false;
      try {
        await db.query(
          `insert into public.clan_invites (clan_tag, inviter_user_id, inviter_name, invitee_user_id)
           values ('TEST', 1001, 'Founder', 1001)`
        );
      } catch {
        selfInviteBlocked = true;
      }
      expect(selfInviteBlocked).toBe(true);

      // Verify new atomic RPCs work and enforce idempotency + service_role-only execution
      const rpcGrants = await db.query<{ anon_exec: boolean; service_exec: boolean }>(
        `select
          has_function_privilege('anon', 'public.atomic_apply_star_save(bigint, text, text, integer, jsonb, jsonb)', 'EXECUTE') as anon_exec,
          has_function_privilege('service_role', 'public.atomic_apply_star_save(bigint, text, text, integer, jsonb, jsonb)', 'EXECUTE') as service_exec`
      );
      expect(rpcGrants.rows[0]?.anon_exec).toBe(false);
      expect(rpcGrants.rows[0]?.service_exec).toBe(true);

      const firstStar = await db.query<{ ok: boolean }>(
        `select public.atomic_apply_star_save(1001, 'chg_rpc_1', 'sku_cash_small', 50, '{"balance":250}'::jsonb, '[]'::jsonb) as ok`
      );
      const dupStar = await db.query<{ ok: boolean }>(
        `select public.atomic_apply_star_save(1001, 'chg_rpc_1', 'sku_cash_small', 50, '{"balance":400}'::jsonb, '[]'::jsonb) as ok`
      );
      expect(firstStar.rows[0]?.ok).toBe(true);
      expect(dupStar.rows[0]?.ok).toBe(false);

      const updatedRoles = await db.query<{ roles: Record<string, string> }>(
        `select public.atomic_update_clan_member_role('TEST', '2002', 'deputy') as roles`
      );
      expect(updatedRoles.rows[0]?.roles['2002']).toBe('deputy');
      const clearedRoles = await db.query<{ roles: Record<string, string> }>(
        `select public.atomic_update_clan_member_role('TEST', '2002', null) as roles`
      );
      expect(clearedRoles.rows[0]?.roles['2002']).toBeUndefined();

      const pulse = await db.query<{ unread_dm_count: string; pending_invites_count: string }>(
        `select unread_dm_count, pending_invites_count from public.get_pulse_badges(1001, 'TEST')`
      );
      expect(Number(pulse.rows[0]?.unread_dm_count)).toBe(0);
      expect(Number(pulse.rows[0]?.pending_invites_count)).toBe(0);
    } finally {
      await db.close();
    }
  }, 15_000);

  test('Edge Function Stars catalog stays in 100% parity with client DONATE_CATALOG and index.ts is single-file self-contained', async () => {
    const indexSource = await readFile(
      new URL('../supabase/functions/game-api/index.ts', import.meta.url),
      'utf8'
    );
    expect(indexSource.includes('./starsCatalog.ts')).toBe(false);
    expect(indexSource.includes("from './")).toBe(false);
    expect(indexSource.includes('sanitizeAndVerifySync')).toBe(true);
    expect(indexSource.includes('ANTI_CHEAT_BAN_THRESHOLD')).toBe(true);
    expect(indexSource.includes('integrity_violation')).toBe(true);
    expect(MAX_CASH_PACKS_PER_UTC_DAY).toBe(DONATE_CONFIG.maxCashPacksPerUtcDay);
    expect(SERVER_STAR_CATALOG.length).toBe(DONATE_CATALOG.length);

    for (const clientSku of DONATE_CATALOG) {
      expect(indexSource.includes(`'${clientSku.id}'`)).toBe(true);
      const serverSku = getServerStarSku(clientSku.id);
      expect(serverSku).not.toBeNull();
      expect(serverSku?.category).toBe(clientSku.category);
      expect(serverSku?.stars).toBe(clientSku.stars);
      expect(serverSku?.avatarId).toBe(clientSku.avatarId);
      expect(serverSku?.cosmeticId).toBe(clientSku.cosmeticId);
      expect(serverSku?.messageFrameId).toBe(clientSku.messageFrameId);
      expect(serverSku?.boostId).toBe(clientSku.boostId);
      expect(serverSku?.durationHours).toBe(clientSku.durationHours);
      expect(serverSku?.cashAmount).toBe(clientSku.cashAmount);
    }
  });

  test('Edge Function Stars applier enforces idempotency, ownership, and 3/day cash pack cap', () => {
    const now = Date.UTC(2026, 10, 30, 12, 0, 0);
    const avatarSku = getServerStarSku('sku_av_star_golden_bull')!;
    const cashSku = getServerStarSku('sku_cash_small')!;

    // 1. Avatar & cosmetic frame purchases write canonical client keys (unlockedAvatars / unlockedCosmetics / equippedCosmeticId)
    const r1 = applyStarPurchaseToSnapshot({ balance: 100 }, avatarSku, 'chg_1', now);
    expect(r1.ok).toBe(true);
    expect((r1.state.unlockedAvatars as string[]).includes('av_star_golden_bull')).toBe(true);
    expect((r1.state.ownedAvatars as string[]).includes('av_star_golden_bull')).toBe(true);

    const cosSku = getServerStarSku('sku_cos_cyber')!;
    const rCos = applyStarPurchaseToSnapshot(r1.state, cosSku, 'chg_cos_1', now);
    expect(rCos.ok).toBe(true);
    expect((rCos.state.unlockedCosmetics as string[]).includes('cos_star_cyber')).toBe(true);
    expect(rCos.state.equippedCosmeticId).toBe('cos_star_cyber');

    const dupCharge = applyStarPurchaseToSnapshot(r1.state, avatarSku, 'chg_1', now);
    expect(dupCharge.ok).toBe(false);

    const dupAvatar = applyStarPurchaseToSnapshot(r1.state, avatarSku, 'chg_2', now);
    expect(dupAvatar.ok).toBe(false);

    // 2. Cash packs allowed 3 times per UTC day, 4th rejected
    let snap = rCos.state;
    for (let i = 1; i <= 3; i++) {
      const res = applyStarPurchaseToSnapshot(snap, cashSku, `chg_cash_${i}`, now);
      expect(res.ok).toBe(true);
      snap = res.state;
    }
    expect(snap.balance).toBe(100 + 150 * 3);

    const fourth = applyStarPurchaseToSnapshot(snap, cashSku, 'chg_cash_4', now);
    expect(fourth.ok).toBe(false);
  });

  test('generateReferralCode has no mod-32 LCG degeneracy across large Telegram IDs', async () => {
    const { generateReferralCode } = await import('../src/core/referral');
    const seen = new Set<string>();
    for (let i = 0; i < 500; i++) {
      // Test both small IDs spaced by 32 and >2^32 Telegram IDs spaced by 32
      seen.add(generateReferralCode(100000 + i * 32));
      seen.add(generateReferralCode(5_000_000_000 + i * 32));
    }
    expect(seen.size).toBe(1000);
  });

  test('Edge Function admin allowlists stay in sync with client admin definitions', async () => {
    const indexSource = await readFile(
      new URL('../supabase/functions/game-api/index.ts', import.meta.url),
      'utf8'
    );
    const {
      ADMIN_ALL_CAR_IDS,
      ADMIN_ALL_COSMETIC_IDS,
      ADMIN_ALL_HOUSING_IDS,
      ADMIN_ALL_MESSAGE_FRAME_IDS,
      ADMIN_ALL_UPGRADE_IDS,
      ADMIN_PREMIUM_AVATAR_IDS,
    } = await import('../src/core/admin');

    for (const id of [
      ...ADMIN_PREMIUM_AVATAR_IDS,
      ...ADMIN_ALL_COSMETIC_IDS,
      ...ADMIN_ALL_MESSAGE_FRAME_IDS,
      ...ADMIN_ALL_UPGRADE_IDS,
      ...ADMIN_ALL_HOUSING_IDS,
      ...ADMIN_ALL_CAR_IDS,
    ]) {
      expect(indexSource.includes(`'${id}'`)).toBe(true);
    }
  });
});

