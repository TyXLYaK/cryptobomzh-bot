import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { describe, expect, test } from 'bun:test';
import { DONATE_CATALOG, DONATE_CONFIG, getDonateSku } from '../src/core/donate';
import { applyCommand } from '../src/core/commands';
import { createInitialCoins, createInitialState } from '../src/utils/gameEngine';
import {
  AD_REWARD_CONFIG,
  getSkuRubPrice,
  getSkuTgStarsPrice,
  isValidPromoCode,
  normalizePromoCode,
} from '../src/core/promosAndAds';
import { applyAdminGrantToSnapshot } from '../src/core/admin';
import {
  generateEmailOtpCode,
  hashEmailOtpCode,
  hashWebPassword,
  isValidEmailOtpCode,
  isValidWebEmail,
  isValidWebPassword,
  normalizeEmailOtpCode,
  normalizeLoginIdentifier,
  normalizeWebEmail,
  sanitizeWebDisplayName,
  validateAndNormalizeAccountNickname,
  verifyEmailOtpCode,
  verifyWebPassword,
} from './webAuth';

const coreMigrationUrl = new URL(
  './migrations/202611290001_online_game_core.sql',
  import.meta.url
);
const starsRefMigrationUrl = new URL(
  './migrations/202611300002_telegram_stars_and_referrals.sql',
  import.meta.url
);

const chatMigrationUrl = new URL(
  './migrations/202611300003_online_chat.sql',
  import.meta.url
);
const clansMigrationUrl = new URL(
  './migrations/202611300004_player_clans.sql',
  import.meta.url
);
const dmMigrationUrl = new URL(
  './migrations/202611300005_direct_messages.sql',
  import.meta.url
);
const clanMgmtFramesMigrationUrl = new URL(
  './migrations/202612010006_clan_management_and_chat_frames.sql',
  import.meta.url
);
const anticheatMigrationUrl = new URL(
  './migrations/202612010007_anticheat_hardening.sql',
  import.meta.url
);
const hotIndexesMigrationUrl = new URL(
  './migrations/202612020008_scalability_and_optimization.sql',
  import.meta.url
);
const playerP2pMigrationUrl = new URL(
  './migrations/202612020009_player_p2p_exchange.sql',
  import.meta.url
);
const supportMigrationUrl = new URL(
  './migrations/202612030010_support_tickets.sql',
  import.meta.url
);
const attributionMigrationUrl = new URL(
  './migrations/202612030011_traffic_attribution.sql',
  import.meta.url
);
const mafiaMigrationUrl = new URL(
  './migrations/202612040012_crypto_mafia_rooms.sql',
  import.meta.url
);
const battleshipMigrationUrl = new URL(
  './migrations/202612040013_battleship_rooms.sql',
  import.meta.url
);
const minigamesNotifMigrationUrl = new URL(
  './migrations/202612040014_minigames_stats_and_notifications.sql',
  import.meta.url
);
const apkPaddleMigrationUrl = new URL(
  './migrations/202612050015_apk_auth_and_paddle.sql',
  import.meta.url
);
const tgAuthLinksMigrationUrl = new URL(
  './migrations/202612060016_telegram_auth_links.sql',
  import.meta.url
);
const nicknameLimitMigrationUrl = new URL(
  './migrations/202612070017_nickname_change_limit.sql',
  import.meta.url
);
const p2pV2MigrationUrl = new URL(
  './migrations/202612090018_p2p_v2_seasonal_trust.sql',
  import.meta.url
);
const raceGrandPrixMigrationUrl = new URL(
  './migrations/202612090019_race_grand_prix.sql',
  import.meta.url
);
const clanSuccessionBankMigrationUrl = new URL(
  './migrations/202612090020_clan_succession_and_bank.sql',
  import.meta.url
);
const emailOtpNotifMigrationUrl = new URL(
  './migrations/202612100021_email_otp_and_apk_notifications.sql',
  import.meta.url
);
const starsPromosAdsMigrationUrl = new URL(
  './migrations/202612100022_stars_promos_and_ads.sql',
  import.meta.url
);
const raceLapRecordsMigrationUrl = new URL(
  './migrations/202612110023_race_lap_records.sql',
  import.meta.url
);
const clanContractsMigrationUrl = new URL(
  './migrations/202612140024_clan_contracts.sql',
  import.meta.url
);
const serverTransferMigrationUrl = new URL(
  './migrations/202612180026_server_transfer.sql',
  import.meta.url
);
const adReceiptsMigrationUrl = new URL(
  './migrations/202612210027_ad_reward_receipts.sql',
  import.meta.url
);
const robokassaOrdersMigrationUrl = new URL(
  './migrations/202612210028_robokassa_orders.sql',
  import.meta.url
);
const tournamentsMigrationUrl = new URL(
  './migrations/202612210029_tournaments.sql',
  import.meta.url
);
const tournamentsExchangeProfitMigrationUrl = new URL(
  './migrations/202612210030_tournaments_exchange_profit.sql',
  import.meta.url
);

async function readCombinedFiles(relPaths: string[]): Promise<string> {
  const parts = await Promise.all(
    relPaths.map((rel) => readFile(new URL(rel, import.meta.url), 'utf8'))
  );
  return parts.join('\n\n');
}

const readAllServerSources = () =>
  readCombinedFiles([
    './index.ts',
    './extraRoutes.ts',
    './routes/fcmNotificationRoutes.ts',
    './routes/shareAndReferralRoutes.ts',
    './routes/transferRoutes.ts',
    './routes/authOAuthRoutes.ts',
    './raceRoutes.ts',
    './routes/shared.ts',
    './routes/p2pRoutes.ts',
    './routes/billingRoutes.ts',
    './routes/socialRoutes.ts',
    './routes/clanRoutes.ts',
    './routes/tournamentRoutes.ts',
    './routes/friendsRoutes.ts',
    './routes/adminSupportRoutes.ts',
    './routes/mafiaRoutes.ts',
    './routes/battleshipRoutes.ts',
    './routes/authRoutes.ts',
    './routes/leaderboardRoutes.ts',
    './routes/paymentRoutes.ts',
    './offlineLimits.ts',
  ]);

const readAllExtraSources = () =>
  readCombinedFiles([
    './extraRoutes.ts',
    './routes/fcmNotificationRoutes.ts',
    './routes/shareAndReferralRoutes.ts',
    './routes/transferRoutes.ts',
    './routes/authOAuthRoutes.ts',
    './routes/p2pRoutes.ts',
    './routes/billingRoutes.ts',
  ]);

const readAllMarketSources = () =>
  readCombinedFiles([
    '../src/components/MarketPanel.tsx',
    '../src/components/market/MarketChartSection.tsx',
    '../src/components/market/MarketMobileStickyDock.tsx',
    '../src/components/market/MarketSpotPanel.tsx',
    '../src/components/market/MarketNewsBar.tsx',
    '../src/components/market/MarketTradeJournal.tsx',
    '../src/components/market/MarketGuideModal.tsx',
    '../src/components/market/MarketFuturesTab.tsx',
    '../src/components/market/MarketOptionsTab.tsx',
    '../src/components/market/CoinPickerSheet.tsx',
    '../src/components/market/RookieMissionStrip.tsx',
  ]);

const readAllModalsSources = () =>
  readCombinedFiles([
    '../src/components/modals/TourAndStatusModals.tsx',
    '../src/components/modals/TourHubModal.tsx',
    '../src/components/modals/HelpModal.tsx',
    '../src/components/modals/ProfileCardModal.tsx',
    '../src/components/modals/MobilePortfolioModal.tsx',
    '../src/components/modals/StarsTopUpModal.tsx',
    '../src/components/modals/PrivacyPolicyModal.tsx',
  ]);

const readAllTasksRoadmapSources = () =>
  readCombinedFiles([
    '../src/components/modals/DailyTasksModal.tsx',
    '../src/components/modals/RoadmapModal.tsx',
  ]);

const readAllGameDataSources = () =>
  readCombinedFiles([
    '../src/data/gameData.ts',
    '../src/data/catalogs/marketData.ts',
    '../src/data/catalogs/progressionData.ts',
    '../src/data/catalogs/cosmeticsAndClansData.ts',
    '../src/data/catalogs/i18nData.ts',
    '../src/data/tourData.ts',
    '../src/data/glossaryData.ts',
  ]);

const readAllDonatePanelSources = () =>
  readCombinedFiles([
    '../src/components/DonatePanel.tsx',
    '../src/components/donate/StarsPromoBar.tsx',
  ]);

const readAllApiSources = () =>
  readCombinedFiles([
    '../src/utils/api.ts',
    '../src/utils/api/transport.ts',
    '../src/utils/api/authApi.ts',
    '../src/utils/api/billingMarketApi.ts',
    '../src/utils/api/socialApi.ts',
    '../src/utils/api/p2pApi.ts',
    '../src/utils/api/minigamesApi.ts',
    '../src/utils/api/minigamesSummaryApi.ts',
  ]);

const readAllAppSources = () =>
  readCombinedFiles([
    '../src/App.tsx',
    '../src/components/AppTabRouter.tsx',
    '../src/components/AppModalsLayer.tsx',
    '../src/components/AppGateScreens.tsx',
    '../src/components/AppFeedbackOverlays.tsx',
    '../src/utils/tourHelpers.ts',
    '../src/hooks/useAppCommandDispatch.ts',
    '../src/hooks/usePriceAlerts.ts',
    '../src/hooks/useTourAndUnlockFlow.ts',
    '../src/hooks/useServerAuthRouting.ts',
    '../src/hooks/useBillingActions.ts',
    '../src/hooks/useGameActionHandlers.ts',
    '../src/hooks/useModerationAndAccount.ts',
  ]);

const readAllSocialSyncSources = () =>
  readCombinedFiles([
    '../src/hooks/useSocialSync.ts',
    '../src/hooks/social/useClanActions.ts',
    '../src/hooks/social/useSocialActions.ts',
  ]);

const readWorkflowFile = async (fileName: string): Promise<string | null> => {
  for (const rel of [`../.github/workflows/${fileName}`, `../../.github/workflows/${fileName}`]) {
    try {
      return await readFile(new URL(rel, import.meta.url), 'utf8');
    } catch {
      // Fallback to parent repo root when the app lives inside a subfolder (e.g. CryptoLife/)
    }
  }
  return null;
};

describe('PostgreSQL SQL migrations & unified dual-VPS backend parity', () => {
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
      await db.exec(await readFile(hotIndexesMigrationUrl, 'utf8'));
      await db.exec(await readFile(playerP2pMigrationUrl, 'utf8'));
      await db.exec(await readFile(supportMigrationUrl, 'utf8'));
      await db.exec(await readFile(attributionMigrationUrl, 'utf8'));
      await db.exec(await readFile(mafiaMigrationUrl, 'utf8'));
      await db.exec(await readFile(battleshipMigrationUrl, 'utf8'));
      await db.exec(await readFile(minigamesNotifMigrationUrl, 'utf8'));
      await db.exec(await readFile(apkPaddleMigrationUrl, 'utf8'));
      await db.exec(await readFile(tgAuthLinksMigrationUrl, 'utf8'));
      await db.exec(await readFile(nicknameLimitMigrationUrl, 'utf8'));
      await db.exec(await readFile(p2pV2MigrationUrl, 'utf8'));
      await db.exec(await readFile(raceGrandPrixMigrationUrl, 'utf8'));
      await db.exec(await readFile(clanSuccessionBankMigrationUrl, 'utf8'));
      await db.exec(await readFile(emailOtpNotifMigrationUrl, 'utf8'));
      await db.exec(await readFile(starsPromosAdsMigrationUrl, 'utf8'));
      await db.exec(await readFile(raceLapRecordsMigrationUrl, 'utf8'));
      await db.exec(await readFile(clanContractsMigrationUrl, 'utf8'));
      await db.exec(await readFile(serverTransferMigrationUrl, 'utf8'));
      await db.exec(await readFile(adReceiptsMigrationUrl, 'utf8'));
      await db.exec(await readFile(robokassaOrdersMigrationUrl, 'utf8'));
      await db.exec(await readFile(tournamentsMigrationUrl, 'utf8'));
      await db.exec(await readFile(tournamentsExchangeProfitMigrationUrl, 'utf8'));

      const columns = await db.query<{ table_name: string; column_name: string }>(
        `select table_name, column_name from information_schema.columns
         where table_schema = 'public' and table_name in ('players', 'saves', 'star_purchases', 'referrals', 'chat_messages', 'clans', 'clan_invites', 'clan_contract_claims', 'direct_messages', 'p2p_orders', 'p2p_deals', 'p2p_deal_messages', 'p2p_reviews', 'p2p_settlements', 'support_tickets', 'mafia_rooms', 'mafia_room_players', 'mafia_messages', 'battleship_rooms', 'battleship_messages', 'race_rooms', 'race_messages', 'race_lap_records', 'web_accounts', 'telegram_auth_links', 'email_verification_codes', 'player_device_tokens', 'player_notifications', 'ad_reward_receipts', 'robokassa_orders', 'tournament_entries', 'tournament_clan_entries')`
      );
      const names = new Set(columns.rows.map((row) => `${row.table_name}.${row.column_name}`));
      expect(names.has('tournament_entries.start_exchange_profit')).toBe(true);
      expect(names.has('tournament_entries.current_exchange_profit')).toBe(true);
      expect(names.has('tournament_clan_entries.member_baselines')).toBe(true);
      expect(names.has('tournament_clan_entries.current_exchange_profit')).toBe(true);
      expect(names.has('ad_reward_receipts.tx_id')).toBe(true);
      expect(names.has('ad_reward_receipts.user_id')).toBe(true);
      expect(names.has('robokassa_orders.inv_id')).toBe(true);
      expect(names.has('robokassa_orders.user_id')).toBe(true);
      expect(names.has('robokassa_orders.sku_id')).toBe(true);
      expect(names.has('robokassa_orders.amount_rub')).toBe(true);
      expect(names.has('robokassa_orders.status')).toBe(true);
      expect(names.has('clans.weekly_contracts')).toBe(true);
      expect(names.has('players.migrated_from_region')).toBe(true);
      expect(names.has('players.exported_to_region')).toBe(true);
      expect(names.has('players.migrated_at')).toBe(true);
      expect(names.has('clan_contract_claims.clan_tag')).toBe(true);
      expect(names.has('clan_contract_claims.user_id')).toBe(true);
      expect(names.has('clan_contract_claims.week_key')).toBe(true);
      expect(names.has('clan_contract_claims.contract_id')).toBe(true);
      expect(names.has('players.nickname_changes')).toBe(true);
      expect(names.has('players.nickname_changed_at')).toBe(true);
      expect(names.has('telegram_auth_links.code_hash')).toBe(true);
      expect(names.has('telegram_auth_links.status')).toBe(true);
      expect(names.has('telegram_auth_links.tg_user_id')).toBe(true);
      expect(names.has('telegram_auth_links.expires_at')).toBe(true);
      expect(names.has('web_accounts.user_id')).toBe(true);
      expect(names.has('web_accounts.email')).toBe(true);
      expect(names.has('web_accounts.password_hash')).toBe(true);
      expect(names.has('star_purchases.provider')).toBe(true);
      expect(names.has('star_purchases.currency')).toBe(true);
      expect(names.has('star_purchases.amount_cents')).toBe(true);
      expect(names.has('battleship_rooms.code')).toBe(true);
      expect(names.has('battleship_rooms.password_hash')).toBe(true);
      expect(names.has('battleship_rooms.host_user_id')).toBe(true);
      expect(names.has('battleship_rooms.guest_user_id')).toBe(true);
      expect(names.has('battleship_rooms.game_state')).toBe(true);
      expect(names.has('battleship_messages.room_id')).toBe(true);
      expect(names.has('mafia_rooms.code')).toBe(true);
      expect(names.has('mafia_rooms.password_hash')).toBe(true);
      expect(names.has('mafia_rooms.game_state')).toBe(true);
      expect(names.has('mafia_room_players.role')).toBe(true);
      expect(names.has('mafia_room_players.alive')).toBe(true);
      expect(names.has('mafia_messages.channel')).toBe(true);
      expect(names.has('support_tickets.category')).toBe(true);
      expect(names.has('support_tickets.status')).toBe(true);
      expect(names.has('support_tickets.email_target')).toBe(true);
      expect(names.has('support_tickets.email_sent')).toBe(true);
      expect(names.has('players.score_verified')).toBe(true);
      expect(names.has('players.cheat_strikes')).toBe(true);
      expect(names.has('players.cheat_reason')).toBe(true);
      expect(names.has('players.is_banned')).toBe(true);
      expect(names.has('players.last_verified_at')).toBe(true);
      expect(names.has('players.referral_code')).toBe(true);
      expect(names.has('players.traffic_source')).toBe(true);
      expect(names.has('players.first_trades_count')).toBe(true);
      expect(names.has('players.tg_notifications_enabled')).toBe(true);
      expect(names.has('players.mafia_wins')).toBe(true);
      expect(names.has('players.mafia_games')).toBe(true);
      expect(names.has('players.battleship_wins')).toBe(true);
      expect(names.has('players.battleship_games')).toBe(true);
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
      expect(names.has('clans.clan_xp')).toBe(true);
      expect(names.has('clans.treasury_usd')).toBe(true);
      expect(names.has('players.clan_joined_at')).toBe(true);
      expect(names.has('clan_invites.clan_tag')).toBe(true);
      expect(names.has('clan_invites.inviter_user_id')).toBe(true);
      expect(names.has('clan_invites.invitee_user_id')).toBe(true);
      expect(names.has('clan_invites.status')).toBe(true);
      expect(names.has('direct_messages.sender_user_id')).toBe(true);
      expect(names.has('direct_messages.recipient_user_id')).toBe(true);
      expect(names.has('direct_messages.text')).toBe(true);
      expect(names.has('direct_messages.read_at')).toBe(true);
      expect(names.has('direct_messages.message_frame_id')).toBe(true);
      expect(names.has('players.p2p_trust_score')).toBe(true);
      expect(names.has('players.p2p_rated_deals')).toBe(true);
      expect(names.has('players.p2p_scam_strikes')).toBe(true);
      expect(names.has('players.p2p_completion_pct')).toBe(true);
      expect(names.has('players.p2p_avg_response_sec')).toBe(true);
      expect(names.has('players.p2p_speed_pct')).toBe(true);
      expect(names.has('players.p2p_trust_season')).toBe(true);
      expect(names.has('players.p2p_prev_season_rating')).toBe(true);
      expect(names.has('players.p2p_auto_sleep_min')).toBe(true);
      expect(names.has('players.p2p_manual_offline')).toBe(true);
      expect(names.has('players.p2p_likes')).toBe(true);
      expect(names.has('players.p2p_dislikes')).toBe(true);
      expect(names.has('p2p_orders.maker_user_id')).toBe(true);
      expect(names.has('p2p_orders.locked_usd')).toBe(true);
      expect(names.has('p2p_deals.maker_escrow_locked')).toBe(true);
      expect(names.has('p2p_deals.is_scam_attempt')).toBe(true);
      expect(names.has('p2p_deals.expired_fault')).toBe(true);
      expect(names.has('p2p_deal_messages.deal_id')).toBe(true);
      expect(names.has('p2p_reviews.verified_outcome')).toBe(true);
      expect(names.has('p2p_settlements.claimed_at')).toBe(true);
      expect(names.has('players.race_mmr')).toBe(true);
      expect(names.has('players.race_wins')).toBe(true);
      expect(names.has('players.race_podiums')).toBe(true);
      expect(names.has('players.race_games')).toBe(true);
      expect(names.has('players.race_upgrades')).toBe(true);
      expect(names.has('players.race_rewards_today')).toBe(true);
      expect(names.has('race_rooms.code')).toBe(true);
      expect(names.has('race_rooms.game_state')).toBe(true);
      expect(names.has('race_messages.room_id')).toBe(true);

      const grants = await db.query<{
        anon_saves: boolean;
        anon_stars: boolean;
        anon_refs: boolean;
        anon_clans: boolean;
        anon_invites: boolean;
        anon_dm: boolean;
        anon_support: boolean;
        anon_tg_links: boolean;
        service_saves: boolean;
        service_stars: boolean;
        service_refs: boolean;
        service_clans: boolean;
        service_invites: boolean;
        service_dm: boolean;
        service_support: boolean;
        service_tg_links: boolean;
      }>(
        `select has_table_privilege('anon', 'public.saves', 'SELECT') as anon_saves,
                has_table_privilege('anon', 'public.star_purchases', 'SELECT') as anon_stars,
                has_table_privilege('anon', 'public.referrals', 'SELECT') as anon_refs,
                has_table_privilege('anon', 'public.clans', 'SELECT') as anon_clans,
                has_table_privilege('anon', 'public.clan_invites', 'SELECT') as anon_invites,
                has_table_privilege('anon', 'public.direct_messages', 'SELECT') as anon_dm,
                has_table_privilege('anon', 'public.support_tickets', 'SELECT') as anon_support,
                has_table_privilege('anon', 'public.telegram_auth_links', 'SELECT') as anon_tg_links,
                has_table_privilege('service_role', 'public.saves', 'SELECT') as service_saves,
                has_table_privilege('service_role', 'public.star_purchases', 'INSERT') as service_stars,
                has_table_privilege('service_role', 'public.referrals', 'INSERT') as service_refs,
                has_table_privilege('service_role', 'public.clans', 'INSERT') as service_clans,
                has_table_privilege('service_role', 'public.clan_invites', 'INSERT') as service_invites,
                has_table_privilege('service_role', 'public.direct_messages', 'INSERT') as service_dm,
                has_table_privilege('service_role', 'public.support_tickets', 'INSERT') as service_support,
                has_table_privilege('service_role', 'public.telegram_auth_links', 'INSERT') as service_tg_links`
      );
      expect(grants.rows[0]?.anon_saves).toBe(false);
      expect(grants.rows[0]?.anon_stars).toBe(false);
      expect(grants.rows[0]?.anon_refs).toBe(false);
      expect(grants.rows[0]?.anon_clans).toBe(false);
      expect(grants.rows[0]?.anon_invites).toBe(false);
      expect(grants.rows[0]?.anon_dm).toBe(false);
      expect(grants.rows[0]?.anon_support).toBe(false);
      expect(grants.rows[0]?.anon_tg_links).toBe(false);
      expect(grants.rows[0]?.service_saves).toBe(true);
      expect(grants.rows[0]?.service_stars).toBe(true);
      expect(grants.rows[0]?.service_refs).toBe(true);
      expect(grants.rows[0]?.service_clans).toBe(true);
      expect(grants.rows[0]?.service_invites).toBe(true);
      expect(grants.rows[0]?.service_dm).toBe(true);
      expect(grants.rows[0]?.service_support).toBe(true);
      expect(grants.rows[0]?.service_tg_links).toBe(true);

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

      // Constraint check: self P2P deal and self P2P review must be rejected by Postgres
      const p2pGrants = await db.query<{
        anon_orders: boolean;
        anon_deals: boolean;
        service_orders: boolean;
        service_deals: boolean;
        service_reviews: boolean;
      }>(
        `select has_table_privilege('anon', 'public.p2p_orders', 'SELECT') as anon_orders,
                has_table_privilege('anon', 'public.p2p_deals', 'SELECT') as anon_deals,
                has_table_privilege('service_role', 'public.p2p_orders', 'INSERT') as service_orders,
                has_table_privilege('service_role', 'public.p2p_deals', 'INSERT') as service_deals,
                has_table_privilege('service_role', 'public.p2p_reviews', 'INSERT') as service_reviews`
      );
      expect(p2pGrants.rows[0]?.anon_orders).toBe(false);
      expect(p2pGrants.rows[0]?.anon_deals).toBe(false);
      expect(p2pGrants.rows[0]?.service_orders).toBe(true);
      expect(p2pGrants.rows[0]?.service_deals).toBe(true);
      expect(p2pGrants.rows[0]?.service_reviews).toBe(true);

      const ordRes = await db.query<{ id: number }>(
        `insert into public.p2p_orders (maker_user_id, side, coin_id, qty, rate, usd_total, method, locked_coin_qty)
         values (1001, 'sell', 'BTC', 0.001, 60000, 60, 'СБП / Карта', 0.001) returning id`
      );
      const ordId = ordRes.rows[0]?.id;
      let selfDealBlocked = false;
      try {
        await db.query(
          `insert into public.p2p_deals (order_id, maker_user_id, taker_user_id, buyer_user_id, seller_user_id, coin_id, qty, rate, usd_total, method, expires_at)
           values ($1, 1001, 1001, 1001, 1001, 'BTC', 0.001, 60000, 60, 'СБП / Карта', now() + interval '15 minutes')`,
          [ordId]
        );
      } catch {
        selfDealBlocked = true;
      }
      expect(selfDealBlocked).toBe(true);

      // Verify Crypto Mafia tables block anon and allow service_role
      const mafiaGrants = await db.query<{
        anon_rooms: boolean;
        anon_players: boolean;
        anon_messages: boolean;
        service_rooms: boolean;
        service_players: boolean;
        service_messages: boolean;
      }>(
        `select has_table_privilege('anon', 'public.mafia_rooms', 'SELECT') as anon_rooms,
                has_table_privilege('anon', 'public.mafia_room_players', 'SELECT') as anon_players,
                has_table_privilege('anon', 'public.mafia_messages', 'SELECT') as anon_messages,
                has_table_privilege('service_role', 'public.mafia_rooms', 'INSERT') as service_rooms,
                has_table_privilege('service_role', 'public.mafia_room_players', 'INSERT') as service_players,
                has_table_privilege('service_role', 'public.mafia_messages', 'INSERT') as service_messages`
      );
      expect(mafiaGrants.rows[0]?.anon_rooms).toBe(false);
      expect(mafiaGrants.rows[0]?.anon_players).toBe(false);
      expect(mafiaGrants.rows[0]?.anon_messages).toBe(false);
      expect(mafiaGrants.rows[0]?.service_rooms).toBe(true);
      expect(mafiaGrants.rows[0]?.service_players).toBe(true);
      expect(mafiaGrants.rows[0]?.service_messages).toBe(true);

      // Verify Battleship tables block anon, allow service_role, and reject self-duel
      const bsGrants = await db.query<{
        anon_rooms: boolean;
        anon_messages: boolean;
        service_rooms: boolean;
        service_messages: boolean;
      }>(
        `select has_table_privilege('anon', 'public.battleship_rooms', 'SELECT') as anon_rooms,
                has_table_privilege('anon', 'public.battleship_messages', 'SELECT') as anon_messages,
                has_table_privilege('service_role', 'public.battleship_rooms', 'INSERT') as service_rooms,
                has_table_privilege('service_role', 'public.battleship_messages', 'INSERT') as service_messages`
      );
      expect(bsGrants.rows[0]?.anon_rooms).toBe(false);
      expect(bsGrants.rows[0]?.anon_messages).toBe(false);
      expect(bsGrants.rows[0]?.service_rooms).toBe(true);
      expect(bsGrants.rows[0]?.service_messages).toBe(true);

      let selfDuelBlocked = false;
      try {
        await db.query(
          `insert into public.battleship_rooms (code, title, host_user_id, host_nick, guest_user_id, guest_nick)
           values ('BS1111', 'Self Duel', 1001, 'Host', 1001, 'Host')`
        );
      } catch {
        selfDuelBlocked = true;
      }
      expect(selfDuelBlocked).toBe(true);

      // Verify Crypto Grand Prix race tables block anon and allow service_role
      const raceGrants = await db.query<{
        anon_rooms: boolean;
        anon_messages: boolean;
        service_rooms: boolean;
        service_messages: boolean;
      }>(
        `select has_table_privilege('anon', 'public.race_rooms', 'SELECT') as anon_rooms,
                has_table_privilege('anon', 'public.race_messages', 'SELECT') as anon_messages,
                has_table_privilege('service_role', 'public.race_rooms', 'INSERT') as service_rooms,
                has_table_privilege('service_role', 'public.race_messages', 'INSERT') as service_messages`
      );
      expect(raceGrants.rows[0]?.anon_rooms).toBe(false);
      expect(raceGrants.rows[0]?.anon_messages).toBe(false);
      expect(raceGrants.rows[0]?.service_rooms).toBe(true);
      expect(raceGrants.rows[0]?.service_messages).toBe(true);

      // Verify web_accounts locks anon/authenticated out, allows service_role, and allocates >= 9T IDs
      const webGrants = await db.query<{
        anon_web: boolean;
        auth_web: boolean;
        service_web: boolean;
        next_web_id: string;
      }>(
        `select has_table_privilege('anon', 'public.web_accounts', 'SELECT') as anon_web,
                has_table_privilege('authenticated', 'public.web_accounts', 'SELECT') as auth_web,
                has_table_privilege('service_role', 'public.web_accounts', 'INSERT') as service_web,
                public.allocate_web_user_id()::text as next_web_id`
      );
      expect(webGrants.rows[0]?.anon_web).toBe(false);
      expect(webGrants.rows[0]?.auth_web).toBe(false);
      expect(webGrants.rows[0]?.service_web).toBe(true);
      expect(Number(webGrants.rows[0]?.next_web_id)).toBeGreaterThanOrEqual(9000000000001);

      // Constraint check: players.nickname_changes allows 0 -> 1, blocks 2 or negative
      await db.query(
        `update public.players set display_name = 'WhaleOne', nickname_changes = 1, nickname_changed_at = now()
         where user_id = 1001 and nickname_changes = 0`
      );
      let secondNickChangeBlocked = false;
      try {
        await db.query(`update public.players set nickname_changes = 2 where user_id = 1001`);
      } catch {
        secondNickChangeBlocked = true;
      }
      expect(secondNickChangeBlocked).toBe(true);

      // Verify migration 0021 tables (email OTP + APK notifications + device tokens) lock out anon/authenticated
      expect(names.has('email_verification_codes.email')).toBe(true);
      expect(names.has('email_verification_codes.code_hash')).toBe(true);
      expect(names.has('player_device_tokens.token')).toBe(true);
      expect(names.has('player_notifications.delivered_at')).toBe(true);

      const otpNotifGrants = await db.query<{
        anon_otp: boolean;
        auth_otp: boolean;
        service_otp: boolean;
        anon_tokens: boolean;
        service_tokens: boolean;
        anon_notif: boolean;
        service_notif: boolean;
      }>(
        `select has_table_privilege('anon', 'public.email_verification_codes', 'SELECT') as anon_otp,
                has_table_privilege('authenticated', 'public.email_verification_codes', 'SELECT') as auth_otp,
                has_table_privilege('service_role', 'public.email_verification_codes', 'INSERT') as service_otp,
                has_table_privilege('anon', 'public.player_device_tokens', 'SELECT') as anon_tokens,
                has_table_privilege('service_role', 'public.player_device_tokens', 'INSERT') as service_tokens,
                has_table_privilege('anon', 'public.player_notifications', 'SELECT') as anon_notif,
                has_table_privilege('service_role', 'public.player_notifications', 'INSERT') as service_notif`
      );
      expect(otpNotifGrants.rows[0]?.anon_otp).toBe(false);
      expect(otpNotifGrants.rows[0]?.auth_otp).toBe(false);
      expect(otpNotifGrants.rows[0]?.service_otp).toBe(true);
      expect(otpNotifGrants.rows[0]?.anon_tokens).toBe(false);
      expect(otpNotifGrants.rows[0]?.service_tokens).toBe(true);
      expect(otpNotifGrants.rows[0]?.anon_notif).toBe(false);
      expect(otpNotifGrants.rows[0]?.service_notif).toBe(true);

      const adReceiptGrants = await db.query<{
        anon_receipts: boolean;
        auth_receipts: boolean;
        service_receipts: boolean;
      }>(
        `select has_table_privilege('anon', 'public.ad_reward_receipts', 'SELECT') as anon_receipts,
                has_table_privilege('authenticated', 'public.ad_reward_receipts', 'SELECT') as auth_receipts,
                has_table_privilege('service_role', 'public.ad_reward_receipts', 'INSERT') as service_receipts`
      );
      expect(adReceiptGrants.rows[0]?.anon_receipts).toBe(false);
      expect(adReceiptGrants.rows[0]?.auth_receipts).toBe(false);
      expect(adReceiptGrants.rows[0]?.service_receipts).toBe(true);

      const robokassaGrants = await db.query<{
        anon_rk: boolean;
        auth_rk: boolean;
        service_rk: boolean;
      }>(
        `select has_table_privilege('anon', 'public.robokassa_orders', 'SELECT') as anon_rk,
                has_table_privilege('authenticated', 'public.robokassa_orders', 'SELECT') as auth_rk,
                has_table_privilege('service_role', 'public.robokassa_orders', 'INSERT') as service_rk`
      );
      expect(robokassaGrants.rows[0]?.anon_rk).toBe(false);
      expect(robokassaGrants.rows[0]?.auth_rk).toBe(false);
      expect(robokassaGrants.rows[0]?.service_rk).toBe(true);
    } finally {
      await db.close();
    }
  }, 15_000);

  test('Unified dual-VPS backend exposes all domain routes, anti-cheat, and shared DONATE_CATALOG', async () => {
    const [allServerSrc, extraSrc] = await Promise.all([
      readAllServerSources(),
      readAllExtraSources(),
    ]);

    expect(allServerSrc.includes('sanitizeAndVerifySync')).toBe(true);
    expect(allServerSrc.includes('ANTI_CHEAT_BAN_THRESHOLD')).toBe(true);
    expect(allServerSrc.includes('integrity_violation')).toBe(true);
    expect(extraSrc.includes('/api/p2p/board')).toBe(true);
    expect(extraSrc.includes('/api/p2p/settings')).toBe(true);
    expect(extraSrc.includes('/api/p2p/reviews')).toBe(true);
    expect(extraSrc.includes('/api/p2p/orders/take')).toBe(true);
    expect(extraSrc.includes('/api/p2p/deals/dispute')).toBe(true);
    expect(extraSrc.includes('/api/p2p/reviews/submit')).toBe(true);
    expect(allServerSrc.includes('/api/support/submit')).toBe(true);
    expect(allServerSrc.includes('/api/support/my')).toBe(true);
    expect(allServerSrc.includes('/api/admin/support')).toBe(true);
    expect(allServerSrc.includes('/api/admin/support/update')).toBe(true);
    expect(allServerSrc.includes('/api/admin/sources')).toBe(true);
    expect(allServerSrc.includes('/api/mafia/rooms/create')).toBe(true);
    expect(allServerSrc.includes('/api/mafia/rooms/action')).toBe(true);
    expect(allServerSrc.includes('/api/mafia/rooms/vote')).toBe(true);
    expect(allServerSrc.includes('/api/mafia/rooms/chat')).toBe(true);
    expect(allServerSrc.includes('/api/battleship/rooms/create')).toBe(true);
    expect(allServerSrc.includes('/api/battleship/rooms/place')).toBe(true);
    expect(allServerSrc.includes('/api/battleship/rooms/fire')).toBe(true);
    expect(allServerSrc.includes('/api/battleship/rooms/rematch')).toBe(true);
    expect(allServerSrc.includes('/api/race/rooms/create')).toBe(true);
    expect(allServerSrc.includes('/api/race/rooms/control')).toBe(true);
    expect(allServerSrc.includes('/api/race/upgrades/buy')).toBe(true);
    expect(allServerSrc.includes('/api/race/leaderboard')).toBe(true);
    expect(allServerSrc.includes('notifyPlayerViaTelegramBot')).toBe(true);
    expect(allServerSrc.includes('tg_notifications_enabled')).toBe(true);
    expect(allServerSrc.includes('/api/minigames/summary')).toBe(true);
    expect(allServerSrc.includes('/api/settings/notifications')).toBe(true);
    expect(allServerSrc.includes('/api/notifications/inbox')).toBe(true);
    expect(allServerSrc.includes('/api/notifications/ack')).toBe(true);
    expect(allServerSrc.includes('/api/notifications/device-token')).toBe(true);
    expect(allServerSrc.includes('/api/notify/event')).toBe(true);
    expect(allServerSrc.includes('/api/auth/send-code')).toBe(true);
    expect(allServerSrc.includes('/api/auth/register')).toBe(true);
    expect(allServerSrc.includes('/api/auth/login')).toBe(true);
    expect(allServerSrc.includes('/api/clans/disband')).toBe(true);
    expect(allServerSrc.includes('/api/clans/contribute')).toBe(true);
    expect(allServerSrc.includes('/api/clans/research')).toBe(true);
    expect(allServerSrc.includes('DEFAULT_TRUSTED_ORIGINS')).toBe(true);

    // Server uses the single source-of-truth DONATE_CATALOG directly
    expect(allServerSrc.includes("/src/core/donate'")).toBe(true);
    expect(DONATE_CONFIG.maxCashPacksPerUtcDay).toBe(3);
    for (const clientSku of DONATE_CATALOG) {
      expect(getDonateSku(clientSku.id)).toEqual(clientSku);
      expect(clientSku.usdCents).toBeGreaterThanOrEqual(99);
    }
  });

  test('Shared Stars purchase command enforces idempotency, ownership, Season Pass PRO, and 3/day cash pack cap', () => {
    const now = Date.UTC(2026, 10, 30, 12, 0, 0);
    const coins = createInitialCoins();
    const initial = { ...createInitialState(), balance: 100 };

    const r1 = applyCommand(
      initial,
      { type: 'applyVerifiedStarPurchase', skuId: 'sku_av_star_golden_bull', chargeId: 'chg_1', nowMs: now },
      { coins }
    );
    expect(r1.ok).toBe(true);
    expect(r1.state.unlockedAvatars.includes('av_star_golden_bull')).toBe(true);

    const rCos = applyCommand(
      r1.state,
      { type: 'applyVerifiedStarPurchase', skuId: 'sku_cos_cyber', chargeId: 'chg_cos_1', nowMs: now },
      { coins }
    );
    expect(rCos.ok).toBe(true);
    expect(rCos.state.unlockedCosmetics.includes('cos_star_cyber')).toBe(true);
    expect(rCos.state.equippedCosmeticId).toBe('cos_star_cyber');

    const dupCharge = applyCommand(
      r1.state,
      { type: 'applyVerifiedStarPurchase', skuId: 'sku_av_star_golden_bull', chargeId: 'chg_1', nowMs: now },
      { coins }
    );
    expect(dupCharge.ok).toBe(false);

    const dupAvatar = applyCommand(
      r1.state,
      { type: 'applyVerifiedStarPurchase', skuId: 'sku_av_star_golden_bull', chargeId: 'chg_2', nowMs: now },
      { coins }
    );
    expect(dupAvatar.ok).toBe(false);

    // Season Pass PRO
    const rPass = applyCommand(
      rCos.state,
      { type: 'applyVerifiedStarPurchase', skuId: 'sku_season_pass', chargeId: 'chg_pass_1', nowMs: now },
      { coins }
    );
    expect(rPass.ok).toBe(true);
    expect(rPass.state.donate?.seasonPassProSeason).toBeGreaterThanOrEqual(1);
    const dupPass = applyCommand(
      rPass.state,
      { type: 'applyVerifiedStarPurchase', skuId: 'sku_season_pass', chargeId: 'chg_pass_2', nowMs: now },
      { coins }
    );
    expect(dupPass.ok).toBe(false);

    // Cash packs allowed 3 times per UTC day, 4th rejected
    let cur = rCos.state;
    for (let i = 1; i <= 3; i++) {
      const res = applyCommand(
        cur,
        { type: 'applyVerifiedStarPurchase', skuId: 'sku_cash_small', chargeId: `chg_cash_${i}`, nowMs: now },
        { coins }
      );
      expect(res.ok).toBe(true);
      cur = res.state;
    }
    expect(cur.balance).toBe(100 + 150 * 3);

    const fourth = applyCommand(
      cur,
      { type: 'applyVerifiedStarPurchase', skuId: 'sku_cash_small', chargeId: 'chg_cash_4', nowMs: now },
      { coins }
    );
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

  test('Admin route module uses shared client admin allowlists cleanly', async () => {
    const adminRouteSrc = await readFile(new URL('./routes/adminSupportRoutes.ts', import.meta.url), 'utf8');
    const adminCore = await import('../src/core/admin');

    expect(adminRouteSrc.includes('applyAdminGrantToSnapshot')).toBe(true);
    expect(adminCore.ADMIN_PREMIUM_AVATAR_IDS.length).toBeGreaterThan(0);
    expect(adminCore.ADMIN_ALL_COSMETIC_IDS.length).toBeGreaterThan(0);
    expect(adminCore.ADMIN_ALL_MESSAGE_FRAME_IDS.length).toBeGreaterThan(0);
    expect(adminCore.ADMIN_ALL_UPGRADE_IDS.length).toBeGreaterThan(0);
    expect(adminCore.ADMIN_ALL_HOUSING_IDS.length).toBeGreaterThan(0);
    expect(adminCore.ADMIN_ALL_CAR_IDS.length).toBeGreaterThan(0);
    expect(adminCore.ADMIN_ALL_CLOTHING_IDS.length).toBeGreaterThan(0);
  });

  test('leaderboard supports >25 players, all-seasons scope, and totalPlayers/myRank cleanly', async () => {
    const [syncHookSource, serverSource, apiSource] = await Promise.all([
      readAllSocialSyncSources(),
      readAllServerSources(),
      readAllApiSources(),
    ]);

    expect(syncHookSource.includes('fetchLeaderboard(season, 25)')).toBe(false);
    expect(syncHookSource.includes('fetchLeaderboardSnapshot(season, 200)')).toBe(true);
    expect(syncHookSource.includes("fetchLeaderboardSnapshot(season, 200, 'all')")).toBe(true);
    expect(apiSource.includes('scope=${scope}')).toBe(true);
    expect(serverSource.includes("scope === 'all'")).toBe(true);
    expect(serverSource.includes('Math.min(500')).toBe(true);
    expect(serverSource.includes('totalPlayers')).toBe(true);
    expect(serverSource.includes('myRank')).toBe(true);
    expect(serverSource.includes('myEntry')).toBe(true);
    expect(serverSource.includes('LEADERBOARD_INACTIVE_DAYS = 14')).toBe(true);
    expect(serverSource.includes('updated_at >= $')).toBe(true);

    const [passSrc, socialSrc, seasonViewSrc, previewSrc, shareSrc] = await Promise.all([
      readFile(new URL('../src/components/SeasonPassPanel.tsx', import.meta.url), 'utf8'),
      readFile(new URL('../src/components/SocialPanel.tsx', import.meta.url), 'utf8'),
      readFile(new URL('../src/components/social/SocialSeasonView.tsx', import.meta.url), 'utf8'),
      readFile(new URL('../src/components/social/SocialRewardPreviewModal.tsx', import.meta.url), 'utf8'),
      readFile(new URL('../src/utils/shareCard.ts', import.meta.url), 'utf8'),
    ]);

    expect(passSrc.includes('Сезонный пропуск ${seasonClock.seasonNumber}')).toBe(false);
    expect(passSrc.includes('Season Pass ${seasonClock.seasonNumber}')).toBe(false);
    expect(socialSrc.includes('Сезон ${seasonClock.seasonNumber}')).toBe(false);
    expect(seasonViewSrc.includes('Сезон #${seasonClock.seasonNumber}')).toBe(false);
    expect(seasonViewSrc.includes('Сезонный пропуск #${seasonClock.seasonNumber}')).toBe(false);
    expect(previewSrc.includes('Сезон #${seasonClock.seasonNumber}')).toBe(false);
    expect(previewSrc.includes('S${seasonClock.seasonNumber}')).toBe(false);
    expect(shareSrc.includes('СЕЗОН #${params.seasonNumber}')).toBe(false);
  });

  test('Web password hashing and complete removal of legacy Paddle billing routes', async () => {
    expect(normalizeWebEmail(' Player@Example.COM ')).toBe('player@example.com');
    expect(isValidWebEmail('player@example.com')).toBe(true);
    expect(isValidWebEmail('invalid-email')).toBe(false);
    expect(isValidWebPassword('short')).toBe(false);
    expect(isValidWebPassword('strongpass123')).toBe(true);
    expect(sanitizeWebDisplayName('  Alice\u0007Crypto  ', 'bob@example.com')).toBe('Alice Crypto');
    expect(sanitizeWebDisplayName('', 'alex@example.com')).toBe('alex');

    const stored = await hashWebPassword('my-secret-password');
    expect(stored.startsWith('pbkdf2_sha256$')).toBe(true);
    expect(await verifyWebPassword('my-secret-password', stored)).toBe(true);
    expect(await verifyWebPassword('wrong-password', stored)).toBe(false);
    expect(await verifyWebPassword('my-secret-password', 'bad-format')).toBe(false);

    const [serverSrc, rateLimitSrc, billingApiSrc] = await Promise.all([
      readAllServerSources(),
      readFile(new URL('./rateLimit.ts', import.meta.url), 'utf8'),
      readFile(new URL('../src/utils/api/billingMarketApi.ts', import.meta.url), 'utf8'),
    ]);
    expect(serverSrc.includes('/api/paddle/')).toBe(false);
    expect(rateLimitSrc.includes('/api/paddle/')).toBe(false);
    expect(billingApiSrc.includes('createPaddleCheckout')).toBe(false);
  });

  test('Dual-VPS backend implements Telegram deep-link auth and Google OAuth token verification', async () => {
    const combined = await readAllServerSources();
    expect(combined.includes('/api/auth/telegram-link/start')).toBe(true);
    expect(combined.includes('/api/auth/telegram-link/poll')).toBe(true);
    expect(combined.includes('/api/auth/google')).toBe(true);
    expect(combined.includes("msgText.startsWith('/start auth_')")).toBe(true);
    expect(combined.includes('telegram_auth_links')).toBe(true);
  });

  test('Account nickname validator and server 1-time nickname enforcement', async () => {
    expect(validateAndNormalizeAccountNickname('  Крипто_Кит 77  ')).toEqual({
      ok: true,
      nickname: 'Крипто_Кит 77',
    });
    expect(validateAndNormalizeAccountNickname('AB')).toEqual({
      ok: false,
      error: 'nickname_too_short',
    });
    expect(validateAndNormalizeAccountNickname('A'.repeat(25))).toEqual({
      ok: false,
      error: 'nickname_too_long',
    });
    expect(validateAndNormalizeAccountNickname('<script>x</script>')).toEqual({
      ok: false,
      error: 'nickname_invalid_chars',
    });
    expect(validateAndNormalizeAccountNickname('Admin')).toEqual({
      ok: false,
      error: 'nickname_reserved',
    });
    expect(validateAndNormalizeAccountNickname('Скрытый трейдер')).toEqual({
      ok: false,
      error: 'nickname_reserved',
    });

    const serverSrc = await readFile(new URL('./index.ts', import.meta.url), 'utf8');
    expect(serverSrc.includes("path === '/api/profile/nickname'")).toBe(true);
    expect(serverSrc.includes('where user_id = $1 and nickname_changes = 0')).toBe(true);
  });

  test('Client API and dual-VPS / APK workflows wire clean EU + RU routing without Edge Functions', async () => {
    const [apiSrc, apkWorkflowSrc, euWorkflowSrc, ruWorkflowSrc] = await Promise.all([
      readAllApiSources(),
      readWorkflowFile('build-android-apk.yml'),
      readWorkflowFile('deploy-eu-vps.yml'),
      readWorkflowFile('deploy-moscow-vps.yml'),
    ]);
    expect(apiSrc.includes('VITE_EU_SERVER_URL')).toBe(true);
    expect(apiSrc.includes('VITE_EU_FALLBACK_URL')).toBe(true);
    expect(apiSrc.includes('VITE_RU_SERVER_URL')).toBe(true);
    expect(apiSrc.includes('BACKEND_PREF_KEY')).toBe(true);
    expect(apiSrc.includes('apiFetch(')).toBe(true);
    expect(apiSrc.includes('isSupabaseManagedHost')).toBe(false);
    expect(apiSrc.includes('/functions/v1/game-api')).toBe(false);
    if (apkWorkflowSrc) {
      expect(apkWorkflowSrc.includes('VITE_EU_SERVER_URL')).toBe(true);
      expect(apkWorkflowSrc.includes('VITE_EU_FALLBACK_URL')).toBe(true);
    }
    if (euWorkflowSrc) {
      expect(euWorkflowSrc.includes('eu.cryptohobo.ru')).toBe(true);
    }
    if (ruWorkflowSrc) {
      expect(ruWorkflowSrc.includes('ru.cryptohobo.ru')).toBe(true);
    }
  });

  test('Email OTP hashing/verification and email-or-nickname login identifier parsing', async () => {
    const code = generateEmailOtpCode();
    expect(isValidEmailOtpCode(code)).toBe(true);
    expect(normalizeEmailOtpCode(' 12-34 56 ')).toBe('123456');
    expect(isValidEmailOtpCode('12345')).toBe(false);

    const hash = await hashEmailOtpCode('Trader@Example.COM', code);
    expect(hash.startsWith('otp_sha256$')).toBe(true);
    expect(await verifyEmailOtpCode('trader@example.com', code, hash)).toBe(true);
    expect(await verifyEmailOtpCode('other@example.com', code, hash)).toBe(false);
    expect(await verifyEmailOtpCode('trader@example.com', '000000', hash)).toBe(false);
    expect(await verifyEmailOtpCode('trader@example.com', code, 'bad-hash')).toBe(false);

    expect(normalizeLoginIdentifier('  Player@Example.COM ')).toEqual({
      kind: 'email',
      value: 'player@example.com',
    });
    expect(normalizeLoginIdentifier('  Крипто_Кит  ')).toEqual({
      kind: 'nickname',
      value: 'Крипто_Кит',
    });
    expect(normalizeLoginIdentifier('ab')).toBeNull();
    expect(normalizeLoginIdentifier('bad@email')).toBeNull();
  });

  test('Dual-VPS server CORS respects ALLOWED_ORIGINS even without NODE_ENV=production and resetAccount handles clan succession', async () => {
    const [serverSrc, allServerSrc] = await Promise.all([
      readFile(new URL('./index.ts', import.meta.url), 'utf8'),
      readAllServerSources(),
    ]);
    const corsIdx = serverSrc.indexOf('function corsHeaders(');
    expect(corsIdx).toBeGreaterThan(-1);
    const corsSnippet = serverSrc.slice(corsIdx, corsIdx + 450);
    expect(corsSnippet.indexOf('isProdOriginAllowed(origin)')).toBeGreaterThan(-1);
    expect(corsSnippet.indexOf('isProdOriginAllowed(origin)')).toBeLessThan(
      corsSnippet.indexOf('!IS_PRODUCTION')
    );
    expect(serverSrc.includes('DEFAULT_TRUSTED_ORIGINS')).toBe(true);
    expect(allServerSrc.includes('clan_joined_at = null')).toBe(true);
    const apkNotifSrc = await readFile(new URL('../src/utils/apkNotifications.ts', import.meta.url), 'utf8');
    expect(apkNotifSrc.includes("VITE_FCM_PUSH_ENABLED === '1'")).toBe(true);
    expect(apkNotifSrc.includes('if (!FCM_PUSH_ENABLED) return;')).toBe(true);
    expect(/return\s+LocalNotifications\s*;/.test(apkNotifSrc)).toBe(false);
  });

  test('Migration 0022, Stars wallet, rewarded ads, promo codes, Google Play AAB & RuStore APK parity', async () => {
    expect(AD_REWARD_CONFIG.maxPerUtcDay).toBe(5);
    expect(AD_REWARD_CONFIG.cooldownSec).toBe(60);
    expect(AD_REWARD_CONFIG.rewardStars).toBe(3);
    expect(AD_REWARD_CONFIG.rewardStress).toBe(10);
    expect(normalizePromoCode('  bomzh_2026 ')).toBe('BOMZH_2026');
    expect(isValidPromoCode('BOMZH_2026')).toBe(true);
    expect(isValidPromoCode('AB')).toBe(false);
    expect(isValidPromoCode('BAD CODE!')).toBe(false);
    expect(getSkuRubPrice(50)).toBe(99);
    expect(getSkuRubPrice(100)).toBe(199);
    expect(getSkuRubPrice(300)).toBe(599);
    expect(getSkuRubPrice(2500)).toBe(4999);
    expect(getSkuRubPrice(5000)).toBe(9999);
    expect(getSkuTgStarsPrice(50)).toBe(50);
    expect(getSkuTgStarsPrice(300)).toBe(300);
    expect(getSkuTgStarsPrice(2500)).toBe(2500);
    expect(getSkuTgStarsPrice(5000)).toBe(5000);

    const [mig0022, extraSrc, donatePanelSrc, appSrc, workflowSrc] = await Promise.all([
      readFile(new URL('./migrations/202612100022_stars_promos_and_ads.sql', import.meta.url), 'utf8'),
      readAllExtraSources(),
      readAllDonatePanelSources(),
      readAllAppSources(),
      readWorkflowFile('build-android-apk.yml'),
    ]);

    expect(mig0022.includes('stars_balance integer not null default 0')).toBe(true);
    expect(mig0022.includes('create table if not exists public.promo_codes')).toBe(true);
    expect(mig0022.includes('create table if not exists public.promo_redemptions')).toBe(true);
    expect(mig0022.includes('enable row level security')).toBe(true);

    for (const route of [
      '/api/stars/wallet',
      '/api/stars/spend',
      '/api/ads/reward',
      '/api/promo/redeem',
      '/api/admin/promos',
      '/api/admin/promos/toggle',
      '/api/robokassa/create-payment',
      '/api/robokassa/result',
      '/api/robokassa/check-payment',
    ]) {
      expect(extraSrc.includes(route)).toBe(true);
    }

    // Paddle UI completely removed from client components
    expect(donatePanelSrc.includes('Paddle')).toBe(false);
    expect(appSrc.includes('openPaddleCheckout')).toBe(false);
    expect(appSrc.includes('createPaddleCheckout')).toBe(false);
    expect(appSrc.includes("storeChannel === 'google_play'")).toBe(true);

    // Dual build workflow creates both RuStore APK and Google Play policy-clean AAB
    if (workflowSrc) {
      expect(workflowSrc.includes('VITE_STORE_CHANNEL: rustore')).toBe(true);
      expect(workflowSrc.includes('VITE_STORE_CHANNEL: google_play')).toBe(true);
      expect(workflowSrc.includes('bundleRelease')).toBe(true);
      expect(workflowSrc.includes('CryptoHobo-GooglePlay.aab')).toBe(true);
      expect(workflowSrc.includes('default_notification_channel_id')).toBe(true);
      expect(workflowSrc.includes('ic_stat_cryptohobo')).toBe(true);
      expect(workflowSrc.includes('com.google.gms.google-services')).toBe(true);
    }
    expect(extraSrc.includes('FCM_SERVICE_ACCOUNT_JSON_BASE64')).toBe(true);
    expect(extraSrc.includes('PRIORITY_HIGH')).toBe(true);
  });

  test('Online presence heartbeat, 120s window, and Referral/Chat online status stay synchronized across Server and Client', async () => {
    const [serverSrc, extraSrc, apiSrc, socialSyncSrc, refPanelSrc] = await Promise.all([
      readAllServerSources(),
      readAllExtraSources(),
      readAllApiSources(),
      readAllSocialSyncSources(),
      readFile(new URL('../src/components/ReferralPanel.tsx', import.meta.url), 'utf8'),
    ]);

    expect(serverSrc.includes('ONLINE_WINDOW_MS = 120_000')).toBe(true);
    expect(serverSrc.includes("path === '/api/presence/ping'")).toBe(true);
    expect(serverSrc.includes('touchPlayerPresence')).toBe(true);
    expect(extraSrc.includes('isOnline')).toBe(true);
    expect(extraSrc.includes('profileHidden')).toBe(true);
    expect(apiSrc.includes("apiFetch('/presence/ping'")).toBe(true);
    expect(socialSyncSrc.includes('pingPresence(true)')).toBe(true);
    expect(socialSyncSrc.includes("document.addEventListener('visibilitychange', onAppVisible)")).toBe(true);
    expect(refPanelSrc.includes('inv.isOnline')).toBe(true);
  });

  test('Season Pass PRO, adminRevision bump, and keepalive save flushing stay synchronized', async () => {
    const [extraSrc, passPanelSrc, apiSrc, appSrc] = await Promise.all([
      readAllExtraSources(),
      readFile(new URL('../src/components/SeasonPassPanel.tsx', import.meta.url), 'utf8'),
      readAllApiSources(),
      readAllAppSources(),
    ]);

    // Server stars/spend bumps adminRevision
    expect(extraSrc.includes('adminRevision: prevRev + 1')).toBe(true);

    // SeasonPassPanel prevents scroll-fighting and per-tick matrix re-renders
    expect(passPanelSrc.includes('SeasonPassTierMatrix')).toBe(true);
    expect(passPanelSrc.includes('initialScrolledRef')).toBe(true);
    expect(passPanelSrc.includes('scroll-smooth')).toBe(false);

    // Client flushes pending saves on unload/visibilitychange and before server mutations
    expect(apiSrc.includes('export async function flushPendingSync')).toBe(true);
    expect(apiSrc.includes('keepalive: true')).toBe(true);
    expect(apiSrc.includes("addEventListener('visibilitychange'")).toBe(true);
    expect(apiSrc.includes('if (sessionState.inFlightSyncPromise) return;')).toBe(true);
    expect(appSrc.includes('persistLocalOnly')).toBe(true);
    expect(appSrc.includes('onSignOutWeb={async () =>')).toBe(true);

    const tgSrc = await readFile(new URL('../src/utils/telegram.ts', import.meta.url), 'utf8');
    expect(tgSrc.includes('chunks.length > 12')).toBe(true);
    expect(tgSrc.includes('Math.min(12, Math.max(0, Number(meta.n || 0)))')).toBe(true);
  });

  test('Telegram dynamic App boot, Adsgram removal, Telegram ad disablement, and saveSeq monotonic sync stay intact', async () => {
    const [mainSrc, adsSrc, socialSyncSrc, appSrc, serverSrc] = await Promise.all([
      readFile(new URL('../src/main.tsx', import.meta.url), 'utf8'),
      readFile(new URL('../src/utils/ads.ts', import.meta.url), 'utf8'),
      readAllSocialSyncSources(),
      readAllAppSources(),
      readAllServerSources(),
    ]);

    // main.tsx must dynamically import App.tsx AFTER ensureTelegramSdkIfMiniApp() settles
    expect(mainSrc.includes("await import('./App.tsx')")).toBe(true);
    expect(/^import\s+App\s+from\s+['"]\.\/App/m.test(mainSrc)).toBe(false);

    // ads.ts removes Adsgram SDK, disables rewarded ads in Telegram, and preserves Yandex Android bridge
    expect(adsSrc.includes('adsgram')).toBe(false);
    expect(adsSrc.includes('Adsgram')).toBe(false);
    expect(adsSrc.includes('export function isRewardedAdsEnabled')).toBe(true);
    expect(adsSrc.includes("return channel !== 'telegram';")).toBe(true);
    expect(adsSrc.includes('CryptoBomzhAndroidAds')).toBe(true);

    // useSocialSync no longer preloads Adsgram and compares monotonic saveSeq with clock-skew grace
    expect(socialSyncSrc.includes('preloadAdsgramSdk')).toBe(false);
    expect(socialSyncSrc.includes('remoteSaveSeq')).toBe(true);
    expect(socialSyncSrc.includes('localSaveSeq')).toBe(true);

    // App.tsx blocks saves during social.hydratingAuth and increments monotonic saveSeq
    expect(appSrc.includes('authGateBlockedRef.current = showStartupAuthGate || tgServerGateActive || social.hydratingAuth')).toBe(true);
    expect(appSrc.includes('saveSeq: nextSeq')).toBe(true);

    // Server /sync Day-1 overwrite guard remains intact
    expect(serverSrc.includes('Number(existingStats.p2pDealsCount || 0) >= 1')).toBe(true);

    // Admin reset rewarded ads limit parity
    const adminPlayersSrc = await readFile(new URL('../src/components/admin/AdminPlayersTab.tsx', import.meta.url), 'utf8');
    expect(adminPlayersSrc.includes('resetAdsLimit: true')).toBe(true);
    expect(serverSrc.includes('body.resetAdsLimit === true')).toBe(true);

    const snapshotWithMaxAds = {
      day: 3,
      balance: 1000,
      donate: {
        dailyAdsDate: '2026-12-12',
        dailyAdsCount: 5,
      },
    };
    const grantRes = applyAdminGrantToSnapshot(snapshotWithMaxAds, {
      targetUserId: 12345,
      resetAdsLimit: true,
    });
    expect(grantRes.ok).toBe(true);
    if (grantRes.ok) {
      const don = grantRes.state.donate as Record<string, unknown>;
      expect(don.dailyAdsCount).toBe(0);
      expect(don.dailyAdsDate).toBe('');
    }

    // Cross-platform sync parity: Server enforces strict monotonic saveSeq rejection on /sync
    expect(serverSrc.includes('existingSaveSeq > incomingSaveSeq && existingSaveSeq > 0')).toBe(true);

    // useSocialSync wake reconciliation on app resume and login/guest progress adoption
    expect(socialSyncSrc.includes('lastWakeCheckMsRef')).toBe(true);
    expect(socialSyncSrc.includes('(remoteHasProgress && (!isSameOwner || mode === \'login\'))')).toBe(true);
    expect(socialSyncSrc.includes('telegram.onActivated(onAppVisible)')).toBe(true);
  });

  test('Rewarded ads, server mutations saveSeq parity, stale-sync discard, anti-cheat, and season rollover stay hardened', async () => {
    const [apiSrc, appSrc, socialSyncSrc, extraSrc, serverSrc, racePanelSrc, simLoopSrc, achSrc] =
      await Promise.all([
        readAllApiSources(),
        readAllAppSources(),
        readAllSocialSyncSources(),
        readAllExtraSources(),
        readAllServerSources(),
        readFile(new URL('../src/components/RacePanel.tsx', import.meta.url), 'utf8'),
        readFile(new URL('../src/hooks/useSimulationLoop.ts', import.meta.url), 'utf8'),
        readFile(new URL('../src/core/achievements.ts', import.meta.url), 'utf8'),
      ]);

    // 1. Client discards queued pre-mutation /sync packets, keeps saveSeqRef render-proof, and persists before setState
    expect(apiSrc.includes('export function discardPendingSync')).toBe(true);
    expect(appSrc.includes('discardPendingSync()')).toBe(true);
    expect(socialSyncSrc.includes('discardPendingSync()')).toBe(true);
    expect(appSrc.includes('const exactSeq = Math.max(0, Math.floor(Number(nextState.saveSeq) || 0))')).toBe(true);
    expect(appSrc.includes('saveSeqRef.current = nextSeq;')).toBe(true);
    expect(appSrc.includes('const savedState = persist(finalState, nextCoins, immediateSync);')).toBe(true);
    expect(simLoopSrc.includes('s = persist(s, nextCoins, shouldPersistNow || Boolean(s.gameOverReason));')).toBe(true);
    expect(socialSyncSrc.includes('onAdoptSaveSeq?.(')).toBe(true);

    // 2. Rewarded ad flow pauses simulation loop and flushes pending sync right before claimAdReward without duplicate saveSeq
    expect(appSrc.includes('adBusy')).toBe(true);
    expect(appSrc.includes('await flushPendingSync({ keepalive: false })')).toBe(true);

    // 3. No false-positive same-saveSeq 1s rollback in useSocialSync
    expect(socialSyncSrc.includes('remoteSaveSeq === localSaveSeq && remoteSavedAtMs > localSavedAtMs + 1_000')).toBe(
      false
    );

    // 4. Server mutations bump saveSeq alongside adminRevision
    expect(extraSrc.includes('saveSeq: nextSaveSeq')).toBe(true);

    // 5. Admin snapshot grant bumps saveSeq alongside adminRevision
    const grantRes = applyAdminGrantToSnapshot(
      { day: 3, balance: 500, adminRevision: 2, saveSeq: 14 },
      { targetUserId: 99, addBalance: 100 }
    );
    expect(grantRes.ok).toBe(true);
    if (grantRes.ok) {
      expect(grantRes.state.adminRevision).toBe(3);
      expect(grantRes.state.saveSeq).toBe(15);
    }

    // 6. RacePanel never fabricates adminRevision + 1 on client
    expect(racePanelSrc.includes('(state.adminRevision || 0) + 1')).toBe(false);

    // 7. Season rollover helper + server player seasonMedals + simulation loop seasonRanksRef
    expect(achSrc.includes('export function checkAndApplySeasonRollover')).toBe(true);
    expect(simLoopSrc.includes('seasonRanksRef')).toBe(true);
    expect(serverSrc.includes('Array.isArray(snap?.seasonMedals)')).toBe(true);
  });

  test('500-error Telegram alerts, offline retention pushes, LiveOps analytics, DM in-game highlighting, and lazy splits stay in sync', async () => {
    const [serverSrc, adminModalMain, adminTrafficTab, headerSrc, appSrc, socialSyncSrc] = await Promise.all([
      readAllServerSources(),
      readFile(new URL('../src/components/AdminPanelModal.tsx', import.meta.url), 'utf8'),
      readFile(new URL('../src/components/admin/AdminTrafficTab.tsx', import.meta.url), 'utf8'),
      readFile(new URL('../src/components/HeaderBar.tsx', import.meta.url), 'utf8'),
      readAllAppSources(),
      readAllSocialSyncSources(),
    ]);
    const adminModalSrc = `${adminModalMain}\n${adminTrafficTab}`;

    // 1. 500-error Telegram alerts wired on dual-VPS server + INITIAL_COINS imported for /api/market/candles
    expect(serverSrc.includes('[${regionTag} 500 ALERT]')).toBe(true);
    expect(serverSrc.includes('import { INITIAL_COINS,')).toBe(true);
    expect(serverSrc.includes('void notifyAdminsServerError(`${req.method} ${path}`, err);')).toBe(true);

    // 2. Offline retention sweeps (streak / energy / season) on server cron + admin endpoint
    expect(serverSrc.includes('runOfflineRetentionSweep')).toBe(true);
    expect(serverSrc.includes("path === '/api/admin/run-retention-pushes'")).toBe(true);

    // 3. Expanded LiveOps analytics (DAU/WAU, D1/D7 retention, ads, Stars, PRO) on server and AdminPanel
    expect(serverSrc.includes('retentionD1Pct')).toBe(true);
    expect(serverSrc.includes('starsSpentTotal')).toBe(true);
    expect(adminModalSrc.includes('liveOps.dau')).toBe(true);
    expect(adminModalSrc.includes('liveOps.retentionD1Pct')).toBe(true);
    expect(adminModalSrc.includes('handleRunRetentionPushes')).toBe(true);

    // 4. Intrusive Telegram bot DM pushes removed; prominent in-game DM highlighting active
    expect(serverSrc.includes('💬 Новое сообщение от')).toBe(false);
    expect(headerSrc.includes("unreadDmCount > 0 ? (en ? 'DM' : 'ЛС')")).toBe(true);
    expect(appSrc.includes('dmBannerDismissedCount')).toBe(true);
    expect(socialSyncSrc.includes('💌 Новое ЛС от')).toBe(true);

    // 5. Heavy secondary screens lazy-loaded to shrink initial bundle
    expect(appSrc.includes("const MarketPanel = lazyRetry(")).toBe(true);
    expect(appSrc.includes("const WebAuthModal = lazyRetry(")).toBe(true);
    expect(appSrc.includes("const PortfolioSidebar = lazyRetry(")).toBe(true);
  });

  test('UX polish: scroll-compact mobile header, swipeable More bottom sheet, toast stack, celebration burst, Android Back button, Season Pass sticky claim, and skeletons', async () => {
    const [headerSrc, navSrc, appSrc, passSrc, nextStepSrc, socialSrc, cssSrc] = await Promise.all([
      readFile(new URL('../src/components/HeaderBar.tsx', import.meta.url), 'utf8'),
      readFile(new URL('../src/components/NavMenus.tsx', import.meta.url), 'utf8'),
      readAllAppSources(),
      readFile(new URL('../src/components/SeasonPassPanel.tsx', import.meta.url), 'utf8'),
      readFile(new URL('../src/components/NextStepCard.tsx', import.meta.url), 'utf8'),
      readFile(new URL('../src/components/SocialPanel.tsx', import.meta.url), 'utf8'),
      readCombinedFiles(['../src/index.css', '../src/styles/base.css']),
    ]);

    // 1. Mobile scroll-compact HUD
    expect(headerSrc.includes('scrolledCompact')).toBe(true);
    expect(headerSrc.includes('isCompactHud')).toBe(true);

    // 2. Swipeable More bottom sheet + numeric reward count badge
    expect(navSrc.includes('moreAlertCount')).toBe(true);
    expect(navSrc.includes('sheetDragStartYRef')).toBe(true);
    expect(navSrc.includes('rounded-t-3xl')).toBe(true);

    // 3. Multi-toast semantic stack + celebration spark bursts + Android Back / Escape handling
    expect(appSrc.includes('const [toasts, setToasts]')).toBe(true);
    expect(appSrc.includes('triggerCelebration')).toBe(true);
    expect(appSrc.includes('celebration-spark')).toBe(true);
    expect(appSrc.includes("import('@capacitor/app')")).toBe(true);
    expect(appSrc.includes("e.key !== 'Escape'")).toBe(true);

    // 4. Season Pass non-truncated heading + sticky mobile Claim All bar
    expect(passSrc.includes('Забрать все награды')).toBe(true);
    expect(passSrc.includes('sticky bottom-[calc(64px+env(safe-area-inset-bottom))]')).toBe(true);

    // 5. Home goal compass Season Pass reward shortcut
    expect(nextStepSrc.includes('claimablePassCount')).toBe(true);
    expect(nextStepSrc.includes('ptsToNextPass')).toBe(true);

    // 6. Leaderboard shimmer skeletons & reduced-motion CSS compliance
    expect(socialSrc.includes('loadingLiveTop')).toBe(true);
    expect(socialSrc.includes('skeleton-shimmer')).toBe(true);
    expect(cssSrc.includes('.sheet-enter')).toBe(true);
    expect(cssSrc.includes('.toast-enter')).toBe(true);
    expect(cssSrc.includes('.celebration-spark')).toBe(true);
    expect(cssSrc.includes('.skeleton-shimmer')).toBe(true);

    // 7. Universal SwipeSheet bottom-sheet gesture across mobile modals + Market mobile decluttering
    const [
      swipeSheetSrc,
      modalsSrc,
      settingsModalSrc,
      chatModalSrc,
      playerActionModalSrc,
      tasksRoadmapModalsSrc,
      playerProfileSrc,
      supportSrc,
      marketSrc,
    ] = await Promise.all([
      readFile(new URL('../src/components/SwipeSheet.tsx', import.meta.url), 'utf8'),
      readAllModalsSources(),
      readFile(new URL('../src/components/modals/SettingsModal.tsx', import.meta.url), 'utf8'),
      readFile(new URL('../src/components/modals/ChatModal.tsx', import.meta.url), 'utf8'),
      readFile(new URL('../src/components/modals/PlayerActionModal.tsx', import.meta.url), 'utf8'),
      readAllTasksRoadmapSources(),
      readFile(new URL('../src/components/PlayerProfileModal.tsx', import.meta.url), 'utf8'),
      readFile(new URL('../src/components/SupportModal.tsx', import.meta.url), 'utf8'),
      readAllMarketSources(),
    ]);

    const allModalsSrc = `${modalsSrc}\n${settingsModalSrc}\n${chatModalSrc}\n${playerActionModalSrc}\n${tasksRoadmapModalsSrc}`;
    expect(swipeSheetSrc.includes('export const SwipeSheet')).toBe(true);
    expect(swipeSheetSrc.includes('canStartDragFromTarget')).toBe(true);
    expect(modalsSrc.includes('SwipeSheet')).toBe(true);
    expect(allModalsSrc.split('<SwipeSheet').length - 1).toBeGreaterThanOrEqual(11);
    expect(playerProfileSrc.includes('<SwipeSheet')).toBe(true);
    expect(supportSrc.includes('<SwipeSheet')).toBe(true);
    expect(marketSrc.includes('<SwipeSheet')).toBe(true);
    expect(marketSrc.includes('proChartToolsOpen')).toBe(true);
    expect(marketSrc.includes('tradeSwipeRef')).toBe(true);

    // 8. Exchange comprehension upgrades + Whale Waves guide + universal TourHubModal section menu
    const [tourOverlaySrc, gameDataSrc] = await Promise.all([
      readFile(new URL('../src/components/SmartTourOverlay.tsx', import.meta.url), 'utf8'),
      readAllGameDataSources(),
    ]);
    expect(marketSrc.includes('inspectNormX')).toBe(true);
    expect(marketSrc.includes('getNewsAnalysisCost')).toBe(true);
    expect(marketSrc.includes('ВХОД')).toBe(true);
    expect(marketSrc.includes('5. Волна китов')).toBe(true);
    expect(marketSrc.includes('2м | 6с/св')).toBe(true);
    expect(gameDataSrc.includes("'market:whales'")).toBe(true);
    expect(tourOverlaySrc.includes('onOpenTourHub')).toBe(true);
    expect(modalsSrc.includes('export const TourHubModal')).toBe(true);
    expect(appSrc.includes('const TourHubModal = lazyRetry(')).toBe(true);
    expect(appSrc.includes('handleSelectTourSection')).toBe(true);
    expect(appSrc.includes('requestedMarketGuide')).toBe(true);

    // 9. Premium Shop non-truncated button, Buy Stars + shortage modal (hidden on Google Play), slim compact HUD timers
    const [donatePanelSrc, extraSrc] = await Promise.all([
      readAllDonatePanelSources(),
      readAllExtraSources(),
    ]);

    expect(navSrc.includes('whitespace-nowrap')).toBe(true);
    expect(navSrc.includes('t.navDonate')).toBe(true);
    expect(navSrc.includes('starsBalance')).toBe(true);

    expect(headerSrc.includes('min-h-[38px]')).toBe(true);
    expect(headerSrc.includes('bg-[#090d18] border-b')).toBe(true);
    expect(headerSrc.includes('displayFuturesDrainSec')).toBe(true);
    expect(headerSrc.includes('timers.focusRegenSecLeft')).toBe(true);
    expect(headerSrc.includes('timers.stressReliefSecLeft')).toBe(true);
    expect(headerSrc.includes('lg:hidden fixed top-0 inset-x-0')).toBe(true);
    expect(headerSrc.includes('will-change-transform')).toBe(true);
    expect(swipeSheetSrc.includes('translate3d(0,')).toBe(true);
    expect(cssSrc.includes('overflow-anchor: none')).toBe(true);

    expect(donatePanelSrc.includes('!isGooglePlay && onOpenTopUp')).toBe(true);
    expect(donatePanelSrc.includes('Купить звёзды')).toBe(true);
    expect(modalsSrc.includes('export const StarsTopUpModal')).toBe(true);
    expect(modalsSrc.includes("storeChannel === 'google_play'")).toBe(true);
    expect(modalsSrc.includes('Не хватает ещё')).toBe(true);
    expect(appSrc.includes('const StarsTopUpModal = lazyRetry(')).toBe(true);
    expect(appSrc.includes('starsTopUpState')).toBe(true);

    expect(extraSrc.includes("sku.category === 'stars'")).toBe(true);
    expect(extraSrc.includes('sku.starsCredit')).toBe(true);
  });

  test('Google Play compliance: privacy & deletion pages, /account/delete APIs, UGC block/report moderation, and neutral cosmetic wording', async () => {
    const [
      privacyHtml,
      deleteHtml,
      indexSrc,
      extraSrc,
      apiSrc,
      moderationSrc,
      gameDataSrc,
      socialSrc,
      playerProfileSrc,
      webAuthSrc,
      modalsSrc,
      settingsModalSrc,
      chatModalSrc,
      appSrc,
    ] = await Promise.all([
      readFile(new URL('../public/privacy.html', import.meta.url), 'utf8'),
      readFile(new URL('../public/delete-account.html', import.meta.url), 'utf8'),
      readFile(new URL('./index.ts', import.meta.url), 'utf8'),
      readAllExtraSources(),
      readAllApiSources(),
      readFile(new URL('../src/utils/moderation.ts', import.meta.url), 'utf8'),
      readAllGameDataSources(),
      readFile(new URL('../src/components/SocialPanel.tsx', import.meta.url), 'utf8'),
      readFile(new URL('../src/components/PlayerProfileModal.tsx', import.meta.url), 'utf8'),
      readFile(new URL('../src/components/WebAuthModal.tsx', import.meta.url), 'utf8'),
      readAllModalsSources(),
      readFile(new URL('../src/components/modals/SettingsModal.tsx', import.meta.url), 'utf8'),
      readFile(new URL('../src/components/modals/ChatModal.tsx', import.meta.url), 'utf8'),
      readAllAppSources(),
    ]);

    // 1. Public Privacy Policy & Account Deletion web pages + HTTP routes
    expect(privacyHtml.includes('CryptoHobo')).toBe(true);
    expect(privacyHtml.toLowerCase().includes('virtual')).toBe(true);
    expect(deleteHtml.includes('CryptoHobo')).toBe(true);
    expect(deleteHtml.toLowerCase().includes('delete account')).toBe(true);
    expect(deleteHtml.includes('Удаление аккаунта')).toBe(true);
    expect(indexSrc.includes("'/privacy'")).toBe(true);
    expect(indexSrc.includes("'/delete-account'")).toBe(true);

    // 2. Dual-VPS account/delete endpoint requires DELETE confirmation, handles clan ownership, and deletes player row
    expect(extraSrc.includes("'/api/account/delete'")).toBe(true);
    expect(extraSrc.includes("confirm !== 'DELETE'")).toBe(true);
    expect(extraSrc.includes('delete from players where user_id = $1')).toBe(true);
    expect(apiSrc.includes('export async function deleteMyAccount')).toBe(true);

    // 3. UGC Moderation: blocklist utility, PlayerProfileModal, PlayerActionModal, ChatModal, SettingsModal
    expect(moderationSrc.includes('readBlockedPlayers')).toBe(true);
    expect(moderationSrc.includes('writeBlockedPlayers')).toBe(true);
    expect(playerProfileSrc.includes('onToggleBlock')).toBe(true);
    expect(playerProfileSrc.includes('onReportPlayer')).toBe(true);
    expect(chatModalSrc.includes('onToggleBlockUser')).toBe(true);
    expect(chatModalSrc.includes('onReportUser')).toBe(true);
    expect(settingsModalSrc.includes('onDeleteAccount')).toBe(true);
    expect(modalsSrc.includes('export const PrivacyPolicyModal')).toBe(true);
    expect(webAuthSrc.includes('onOpenPrivacy')).toBe(true);
    expect(appSrc.includes('handleToggleBlockUser')).toBe(true);
    expect(appSrc.includes('handleReportPlayer')).toBe(true);
    expect(appSrc.includes('handleDeleteAccount')).toBe(true);
    expect(appSrc.includes('const PrivacyPolicyModal = lazyRetry(')).toBe(true);

    // 4. External-billing wording neutralized in cosmetics & frames
    expect(gameDataSrc.includes('за Telegram Stars')).toBe(false);
    expect(gameDataSrc.includes('via Telegram Stars')).toBe(false);
    expect(socialSrc.includes('Telegram Stars Frame')).toBe(false);
    expect(socialSrc.includes('Рамка за Telegram Stars')).toBe(false);
  });

  test('Top countdown, Futures simulator & analytics, Energy rescue, Hot Hand streaks, and Weekly Clan Contracts parity', async () => {
    const [
      { getSeasonClockState },
      { checkAndApplySeasonRollover },
      { computeTraderStats },
      serverSrc,
      dbSrc,
      apiSrc,
      socialSyncSrc,
      clanPanelSrc,
      socialPanelSrc,
      marketPanelSrc,
      energyModalSrc,
      minigamesHubSrc,
      antiCheatSrc,
    ] = await Promise.all([
      import('../src/utils/gameEngine'),
      import('../src/core/achievements'),
      import('../src/utils/traderStats'),
      readAllServerSources(),
      readFile(new URL('./db.ts', import.meta.url), 'utf8'),
      readAllApiSources(),
      readAllSocialSyncSources(),
      readFile(new URL('../src/components/ClanPanel.tsx', import.meta.url), 'utf8'),
      readFile(new URL('../src/components/SocialPanel.tsx', import.meta.url), 'utf8'),
      readAllMarketSources(),
      readFile(new URL('../src/components/EnergyDepletionModal.tsx', import.meta.url), 'utf8'),
      readFile(new URL('../src/components/MinigamesHub.tsx', import.meta.url), 'utf8'),
      readFile(new URL('../src/core/antiCheat.ts', import.meta.url), 'utf8'),
    ]);

    // 1. Season clock exposes minsLeft & Top UI displays countdown without career/share strip
    const clock = getSeasonClockState(Date.now());
    expect(typeof clock.minsLeft).toBe('number');
    expect(clock.minsLeft).toBeGreaterThanOrEqual(0);
    expect(clock.minsLeft).toBeLessThan(60);
    expect(socialPanelSrc.includes('seasonCountdownLabel')).toBe(true);
    expect(socialPanelSrc.includes('getCareerProgress')).toBe(false);

    // 2. Trade journal analytics (spot/futures split, profitFactor, bestCoin, worstCoin)
    const stats = computeTraderStats([
      { id: '1', day: 1, time: '10:00', kind: 'spot', side: 'sell', coinId: 'btc', qty: 0.1, price: 50000, pnlUsd: 120 },
      { id: '2', day: 1, time: '10:05', kind: 'futures', side: 'long', coinId: 'eth', qty: 1, price: 3000, pnlUsd: -40, leverage: 5 },
      { id: '3', day: 1, time: '10:10', kind: 'futures', side: 'short', coinId: 'sol', qty: 5, price: 150, pnlUsd: 80, leverage: 3 },
    ]);
    expect(stats.spotStats.count).toBe(1);
    expect(stats.spotStats.totalPnl).toBe(120);
    expect(stats.futuresStats.count).toBe(2);
    expect(stats.futuresStats.totalPnl).toBe(40);
    expect(stats.profitFactor).toBe(5);
    expect(stats.bestCoin?.coinId).toBe('btc');
    expect(stats.worstCoin?.coinId).toBe('eth');
    expect(marketPanelSrc.includes('longLiqPrice')).toBe(true);
    expect(marketPanelSrc.includes('roundTripFee')).toBe(true);
    expect(marketPanelSrc.includes('allJournalStats')).toBe(true);

    // 3. Energy depletion Boost Vault rescue
    expect(energyModalSrc.includes('onUseVaultEnergy')).toBe(true);

    // 4. Hot Hand 3-win streak awards +15 energy / +10 stress relief to Boost Vault & +25 season pts, resets on season rollover
    const coins = createInitialCoins();
    let s = createInitialState();
    for (let i = 0; i < 3; i++) {
      const r = applyCommand(s, { type: 'recordMinigameResult', game: 'race', won: true, nowMs: 1_700_000_000_000 + i * 1000 }, { coins });
      expect(r.ok).toBe(true);
      s = r.state;
    }
    expect(s.stats.minigameWinStreak).toBe(3);
    expect(s.stats.minigameBestStreak).toBe(3);
    expect(s.stats.minigameStreakRewards).toBe(1);
    expect(s.stats.seasonMinigameWins).toBe(3);
    expect(s.stats.seasonMinigameGames).toBe(3);
    expect(s.boostVault?.energyPool).toBe(15);
    expect(s.boostVault?.antistressPool).toBe(10);
    expect(s.seasonBonusPoints).toBe(25);

    const { state: nextSeasonState, rolledOver } = checkAndApplySeasonRollover(
      { ...s, activeSeasonNumber: Math.max(0, s.activeSeasonNumber - 1) },
      coins
    );
    expect(rolledOver).toBe(true);
    expect(nextSeasonState.stats.minigameWinStreak).toBe(0);
    expect(nextSeasonState.stats.minigameStreakRewards).toBe(0);
    expect(nextSeasonState.stats.seasonMinigameWins).toBe(0);
    expect(nextSeasonState.stats.seasonMinigameGames).toBe(0);
    expect(nextSeasonState.stats.minigameBestStreak).toBe(3);
    expect(minigamesHubSrc.includes('seasonMinigameWins')).toBe(true);
    expect(antiCheatSrc.includes('verifiedNewStreakRewards')).toBe(true);

    // 5. Shared Weekly Clan Contracts Server / Client parity
    expect(dbSrc.includes('clan_contract_claims')).toBe(true);
    expect(serverSrc.includes("path === '/api/clans/contracts/claim'")).toBe(true);
    expect(serverSrc.includes('weekly_contracts')).toBe(true);
    expect(apiSrc.includes('export async function claimClanContractRemote')).toBe(true);
    expect(socialSyncSrc.includes('handleClaimClanContract')).toBe(true);
    expect(clanPanelSrc.includes('CLAN_WEEKLY_CONTRACTS')).toBe(true);
  });

  test('friends system, multi-friend room invites, and clickable chat/DM room arrows maintain Server/Client parity', async () => {
    const [
      migrationSql,
      dbSrc,
      serverSrc,
      apiSrc,
      appSrc,
      navMenusSrc,
      chatModalSrc,
      playerActionModalSrc,
      profileModalSrc,
      socialPanelSrc,
      friendsTabSrc,
      inviteModalSrc,
      mafiaSrc,
      bsSrc,
      raceSrc,
    ] = await Promise.all([
      readFile(new URL('./migrations/202612150025_friends.sql', import.meta.url), 'utf8'),
      readFile(new URL('./db.ts', import.meta.url), 'utf8'),
      readAllServerSources(),
      readAllApiSources(),
      readAllAppSources(),
      readFile(new URL('../src/components/NavMenus.tsx', import.meta.url), 'utf8'),
      readFile(new URL('../src/components/modals/ChatModal.tsx', import.meta.url), 'utf8'),
      readFile(new URL('../src/components/modals/PlayerActionModal.tsx', import.meta.url), 'utf8'),
      readFile(new URL('../src/components/PlayerProfileModal.tsx', import.meta.url), 'utf8'),
      readFile(new URL('../src/components/SocialPanel.tsx', import.meta.url), 'utf8'),
      readFile(new URL('../src/components/FriendsTab.tsx', import.meta.url), 'utf8'),
      readFile(new URL('../src/components/InviteFriendsModal.tsx', import.meta.url), 'utf8'),
      readFile(new URL('../src/components/MafiaPanel.tsx', import.meta.url), 'utf8'),
      readFile(new URL('../src/components/BattleshipPanel.tsx', import.meta.url), 'utf8'),
      readFile(new URL('../src/components/RacePanel.tsx', import.meta.url), 'utf8'),
    ]);

    // 1. SQL schema parity (SQL migrations + Postgres bootstrap)
    expect(migrationSql.toLowerCase().includes('create table if not exists public.friendships')).toBe(true);
    expect(migrationSql.includes('friendships_pair_uidx')).toBe(true);
    expect(dbSrc.toLowerCase().includes('create table if not exists friendships')).toBe(true);
    expect(dbSrc.includes('friendships_pair_uidx')).toBe(true);

    // 2. Server API endpoints & client wrappers
    for (const path of ['/api/friends', '/api/friends/search', '/api/friends/request', '/api/friends/respond', '/api/friends/remove', '/api/friends/invite-room']) {
      expect(serverSrc.includes(path)).toBe(true);
    }
    expect(serverSrc.includes('tagMap')).toBe(true);
    expect(apiSrc.includes('export async function fetchFriends')).toBe(true);
    expect(apiSrc.includes('export async function inviteFriendsToRoomRemote')).toBe(true);

    // 3. UI Friends tab in More menu (not SocialPanel), All/Online subtabs, chat friend action, disabled clan invite
    expect(appSrc.includes('FriendsTab')).toBe(true);
    expect(navMenusSrc.includes("onSwitchTab('friends')")).toBe(true);
    expect(socialPanelSrc.includes('FriendsTab')).toBe(false);
    expect(socialPanelSrc.includes('friends_list')).toBe(false);
    expect(friendsTabSrc.includes('searchFriends')).toBe(true);
    expect(friendsTabSrc.includes('listFilter')).toBe(true);
    expect(inviteModalSrc.includes('inviteFriendsToRoomRemote')).toBe(true);
    expect(chatModalSrc.includes('parseRaceInviteChatText')).toBe(true);
    expect(chatModalSrc.includes('parseAnyRoomInvite')).toBe(true);
    expect(chatModalSrc.includes('onJoinRaceCodeFromChat')).toBe(true);
    expect(chatModalSrc.includes('ArrowRight')).toBe(true);
    expect(playerActionModalSrc.includes('targetInClan')).toBe(true);
    expect(profileModalSrc.includes('targetInClan')).toBe(true);
    expect(mafiaSrc.includes('InviteFriendsModal')).toBe(true);
    expect(bsSrc.includes('InviteFriendsModal')).toBe(true);
    expect(raceSrc.includes('InviteFriendsModal')).toBe(true);
    expect(raceSrc.includes('[RACE_INVITE:')).toBe(true);
  });

  test('Robokassa public offer, receipt gate, check-payment recovery, APK pay-return, beginner Market gating, and modular splits stay in parity', async () => {
    const [
      offerHtml,
      payReturnHtml,
      serverIdxSrc,
      extraSrc,
      billingRoutesSrc,
      apiSrc,
      billingHookSrc,
      appUpdateSrc,
      activeStripSrc,
      marketSrc,
      marketRawSrc,
      settingsRegSrc,
      appSrc,
      adminSupportSrc,
      rateLimitSrc,
      errorReporterSrc,
      mainTsxSrc,
      lazyRetrySrc,
      soundFxSrc,
      indexHtml,
      p2pPanelSrc,
      donateCore,
    ] = await Promise.all([
      readFile(new URL('../public/offer.html', import.meta.url), 'utf8'),
      readFile(new URL('../public/pay-return.html', import.meta.url), 'utf8'),
      readFile(new URL('./index.ts', import.meta.url), 'utf8'),
      readAllExtraSources(),
      readFile(new URL('./routes/billingRoutes.ts', import.meta.url), 'utf8'),
      readAllApiSources(),
      readFile(new URL('../src/hooks/useBillingActions.ts', import.meta.url), 'utf8'),
      readFile(new URL('../src/utils/appUpdate.ts', import.meta.url), 'utf8'),
      readFile(new URL('../src/components/ActiveFuturesStrip.tsx', import.meta.url), 'utf8'),
      readAllMarketSources(),
      readFile(new URL('../src/components/MarketPanel.tsx', import.meta.url), 'utf8'),
      readFile(new URL('../src/components/modals/SettingsRegionAccountPanel.tsx', import.meta.url), 'utf8'),
      readAllAppSources(),
      readFile(new URL('./routes/adminSupportRoutes.ts', import.meta.url), 'utf8'),
      readFile(new URL('./rateLimit.ts', import.meta.url), 'utf8'),
      readFile(new URL('../src/utils/errorReporter.ts', import.meta.url), 'utf8'),
      readFile(new URL('../src/main.tsx', import.meta.url), 'utf8'),
      readFile(new URL('../src/utils/lazyRetry.tsx', import.meta.url), 'utf8'),
      readFile(new URL('../src/utils/soundFx.ts', import.meta.url), 'utf8'),
      readFile(new URL('../index.html', import.meta.url), 'utf8'),
      readFile(new URL('../src/components/P2PPanel.tsx', import.meta.url), 'utf8'),
      import('../src/core/donate'),
    ]);

    // 1. Public offer & NPD / 54-FZ receipt env gate
    expect(offerHtml.includes('CryptoHobo')).toBe(true);
    expect(offerHtml.includes('самозанятый')).toBe(true);
    expect(serverIdxSrc.includes("path === '/offer'")).toBe(true);
    expect(serverIdxSrc.includes("path === '/offer.html'")).toBe(true);
    expect(serverIdxSrc.includes("path === '/api/offer'")).toBe(true);

    // 2. Robokassa sole RUB provider (YooKassa completely removed)
    expect(extraSrc.includes('/api/yookassa/')).toBe(false);
    expect(extraSrc.includes('YOOKASSA_')).toBe(false);
    expect(apiSrc.includes('YooKassa')).toBe(false);
    expect(extraSrc.includes("path === '/api/robokassa/create-payment'")).toBe(true);
    expect(extraSrc.includes("path === '/api/robokassa/result'")).toBe(true);
    expect(extraSrc.includes("path === '/api/robokassa/check-payment'")).toBe(true);
    expect(extraSrc.includes('ROBOKASSA_RECEIPT_ENABLED')).toBe(true);
    expect(rateLimitSrc.includes("path === '/api/robokassa/result'")).toBe(true);
    expect(rateLimitSrc.includes('/api/yookassa/webhook')).toBe(false);
    expect(offerHtml.includes('Robokassa')).toBe(true);
    expect(offerHtml.includes('id="pricing"')).toBe(true);
    expect(offerHtml.includes('id="delivery"')).toBe(true);
    expect(offerHtml.includes('id="refund"')).toBe(true);
    expect(offerHtml.includes('id="requisites"')).toBe(true);
    expect(offerHtml.includes('99 ₽')).toBe(true);
    expect(offerHtml.includes('599 ₽')).toBe(true);
    expect(offerHtml.includes('9 999 ₽')).toBe(true);
    expect(offerHtml.includes('668510480628')).toBe(true);
    expect(offerHtml.includes('support@cryptohobo.ru')).toBe(true);
    expect(apiSrc.includes('export async function createRobokassaPayment')).toBe(true);
    expect(apiSrc.includes('export async function checkRobokassaPayment')).toBe(true);
    expect(billingHookSrc.includes('cb_pending_robokassa_v1')).toBe(true);

    // 3. Seamless Robokassa return into APK & Web (/pay-return -> Shp_src routing)
    expect(payReturnHtml.includes('com.cryptobomzh.game://auth-callback?yk_pay=1')).toBe(true);
    expect(serverIdxSrc.includes("path === '/pay-return'")).toBe(true);
    expect(billingRoutesSrc.includes('returnToApp')).toBe(true);
    expect(appUpdateSrc.includes('export function subscribeNativePaymentReturn')).toBe(true);
    expect(appSrc.includes('subscribeNativePaymentReturn')).toBe(true);

    // 4. Cleaner beginner Market screen, progression-gated Staking & Grid Bot in Exchange & modular component extraction
    expect(appSrc.includes('unlockedFeatures.staking')).toBe(true);
    expect(appSrc.includes('unlockedFeatures.grid_bot')).toBe(true);
    expect(appSrc.includes("key: 'staking'")).toBe(true);
    expect(appSrc.includes("key: 'grid'")).toBe(true);
    expect(appSrc.includes('unlockedFeatures.copy')).toBe(false);
    expect(marketRawSrc.includes('!isRookieMarket')).toBe(true);
    expect(marketRawSrc.includes('futuresUnlocked || optionsUnlocked')).toBe(true);
    expect(marketRawSrc.includes('MarketTradeJournal')).toBe(true);
    expect(marketRawSrc.includes('MarketGuideModal')).toBe(true);
    expect(settingsRegSrc.includes('SettingsRegionAccountPanel')).toBe(true);
    expect(p2pPanelSrc.includes('P2PModals')).toBe(true);

    // 5. Live futures TP/SL + Breakeven + Trade sharing + Starter Pack SKU
    expect(activeStripSrc.includes('onBreakevenFutures')).toBe(true);
    expect(marketSrc.includes('onUpdateFuturesTpSl')).toBe(true);
    expect(marketSrc.includes("onShareTrade(entry, 'global')")).toBe(true);
    expect(marketSrc.includes("onShareTrade(entry, 'clan')")).toBe(true);
    expect(appSrc.includes("type: 'updateFuturesTpSl'")).toBe(true);
    expect(donateCore.getDonateSku('sku_starter_pack')?.id).toBe('sku_starter_pack');

    // 6. Client fatal error reporting, Moscow TZ ad stats, lazy audio & accessibility zoom
    expect(adminSupportSrc.includes("path === '/api/client-error'")).toBe(true);
    expect(rateLimitSrc.includes("path === '/api/client-error'")).toBe(true);
    expect(errorReporterSrc.includes('/api/client-error')).toBe(true);
    expect(mainTsxSrc.includes('installClientErrorReporter')).toBe(true);
    expect(lazyRetrySrc.includes('reportClientError')).toBe(true);
    expect(adminSupportSrc.includes('todayMsk')).toBe(true);
    expect(adminSupportSrc.includes('todayUtc')).toBe(true);
    expect(soundFxSrc.includes('./soundFxEngine')).toBe(true);
    expect(indexHtml.includes('user-scalable=no')).toBe(false);
  });

  test('cross-server 1-time transfer (EU <-> RU) is strictly admin-only with SQL + API + Admin UI parity', async () => {
    const [
      migrationSql,
      dbSrc,
      extraSrc,
      rateLimitSrc,
      authApiSrc,
      socialApiSrc,
      adminModalSrc,
      adminTransferSrc,
      settingsModalSrc,
      settingsRegSrc,
      appSrc,
    ] = await Promise.all([
      readFile(serverTransferMigrationUrl, 'utf8'),
      readFile(new URL('./db.ts', import.meta.url), 'utf8'),
      readAllExtraSources(),
      readFile(new URL('./rateLimit.ts', import.meta.url), 'utf8'),
      readFile(new URL('../src/utils/api/authApi.ts', import.meta.url), 'utf8'),
      readFile(new URL('../src/utils/api/socialApi.ts', import.meta.url), 'utf8'),
      readFile(new URL('../src/components/AdminPanelModal.tsx', import.meta.url), 'utf8'),
      readFile(new URL('../src/components/admin/AdminTransferTab.tsx', import.meta.url), 'utf8'),
      readFile(new URL('../src/components/modals/SettingsModal.tsx', import.meta.url), 'utf8'),
      readFile(new URL('../src/components/modals/SettingsRegionAccountPanel.tsx', import.meta.url), 'utf8'),
      readFile(new URL('../src/App.tsx', import.meta.url), 'utf8'),
    ]);

    expect(migrationSql.includes('migrated_from_region')).toBe(true);
    expect(migrationSql.includes('exported_to_region')).toBe(true);
    expect(migrationSql.includes('migrated_at')).toBe(true);
    expect(dbSrc.includes('migrated_from_region')).toBe(true);
    expect(dbSrc.includes('exported_to_region')).toBe(true);
    expect(extraSrc.includes('/api/admin/transfer/status')).toBe(true);
    expect(extraSrc.includes('/api/admin/transfer/execute')).toBe(true);
    expect(extraSrc.includes('/api/admin/transfer/reset-flags')).toBe(true);
    expect(extraSrc.includes('/api/transfer/export-snapshot')).toBe(true);
    expect(extraSrc.includes('X-Transfer-Secret')).toBe(true);
    expect(extraSrc.includes('isAdminUser')).toBe(true);
    expect(rateLimitSrc.includes("path.startsWith('/api/transfer/')")).toBe(true);
    expect(rateLimitSrc.includes("path.startsWith('/api/admin/transfer/')")).toBe(true);
    expect(socialApiSrc.includes('export async function fetchAdminTransferStatus')).toBe(true);
    expect(socialApiSrc.includes('export async function executeAdminTransfer')).toBe(true);
    expect(socialApiSrc.includes('export async function resetAdminTransferFlags')).toBe(true);
    expect(adminModalSrc.includes('AdminTransferTab')).toBe(true);
    expect(adminTransferSrc.includes('executeAdminTransfer')).toBe(true);
    expect(authApiSrc.includes('fetchServerTransferStatus')).toBe(false);
    expect(authApiSrc.includes('loginPeerServerAccount')).toBe(false);
    expect(authApiSrc.includes('transferProgressFromPeerServer')).toBe(false);
    expect(settingsModalSrc.includes('fetchServerTransferStatus')).toBe(false);
    expect(settingsModalSrc.includes('loginPeerServerAccount')).toBe(false);
    expect(settingsRegSrc.includes('CrossServerTransferInfo')).toBe(false);
    expect(appSrc.includes('handleTransferFromPeerServer')).toBe(false);
  });

  test('Tech Debt #3: App decomposition, lazy AppModalsLayer, clockStore 1s timer isolation, memoized panels, storySceneArt split, and RuStore default RU routing', async () => {
    const [
      appSrc,
      tabRouterSrc,
      modalsLayerSrc,
      clockSrc,
      headerSrc,
      simLoopSrc,
      stageArtSrc,
      storySceneArtSrc,
      transportSrc,
      viteSrc,
      clanSrc,
      p2pSrc,
      socialSrc,
      jobsSrc,
      moneySrc,
      friendsSrc,
      refSrc,
      passSrc,
      raceSrc,
      mafiaSrc,
      bsSrc,
    ] = await Promise.all([
      readFile(new URL('../src/App.tsx', import.meta.url), 'utf8'),
      readFile(new URL('../src/components/AppTabRouter.tsx', import.meta.url), 'utf8'),
      readFile(new URL('../src/components/AppModalsLayer.tsx', import.meta.url), 'utf8'),
      readFile(new URL('../src/utils/clockStore.ts', import.meta.url), 'utf8'),
      readFile(new URL('../src/components/HeaderBar.tsx', import.meta.url), 'utf8'),
      readFile(new URL('../src/hooks/useSimulationLoop.ts', import.meta.url), 'utf8'),
      readFile(new URL('../src/data/stageArt.ts', import.meta.url), 'utf8'),
      readFile(new URL('../src/data/storySceneArt.ts', import.meta.url), 'utf8'),
      readFile(new URL('../src/utils/api/transport.ts', import.meta.url), 'utf8'),
      readFile(new URL('../vite.config.ts', import.meta.url), 'utf8'),
      readFile(new URL('../src/components/ClanPanel.tsx', import.meta.url), 'utf8'),
      readFile(new URL('../src/components/P2PPanel.tsx', import.meta.url), 'utf8'),
      readFile(new URL('../src/components/SocialPanel.tsx', import.meta.url), 'utf8'),
      readFile(new URL('../src/components/JobsPanel.tsx', import.meta.url), 'utf8'),
      readFile(new URL('../src/components/MoneyPanel.tsx', import.meta.url), 'utf8'),
      readFile(new URL('../src/components/FriendsTab.tsx', import.meta.url), 'utf8'),
      readFile(new URL('../src/components/ReferralPanel.tsx', import.meta.url), 'utf8'),
      readFile(new URL('../src/components/SeasonPassPanel.tsx', import.meta.url), 'utf8'),
      readFile(new URL('../src/components/RacePanel.tsx', import.meta.url), 'utf8'),
      readFile(new URL('../src/components/MafiaPanel.tsx', import.meta.url), 'utf8'),
      readFile(new URL('../src/components/BattleshipPanel.tsx', import.meta.url), 'utf8'),
    ]);

    // 1. App.tsx decomposed into AppTabRouter + lazy-mounted AppModalsLayer
    expect(appSrc.split('\n').length).toBeLessThan(3200);
    expect(appSrc.includes("import { AppTabRouter } from './components/AppTabRouter'")).toBe(true);
    expect(appSrc.includes("import('./components/AppModalsLayer')")).toBe(true);
    expect(tabRouterSrc.includes('export const AppTabRouter')).toBe(true);
    expect(modalsLayerSrc.includes('export const AppModalsLayer')).toBe(true);

    // 2. 1s clock & passive timers isolated via clockStore + conditional setState/setCoins throttling
    expect(clockSrc.includes('export function useDaySecLeft')).toBe(true);
    expect(clockSrc.includes('export function usePassiveRegenTimers')).toBe(true);
    expect(headerSrc.includes('useDaySecLeft')).toBe(true);
    expect(headerSrc.includes('usePassiveRegenTimers')).toBe(true);
    expect(simLoopSrc.includes('clockVisibleChange')).toBe(true);
    expect(simLoopSrc.includes('visibleStateChanged')).toBe(true);

    // 3. Story-only artwork split out of stageArt.ts into storySceneArt.ts
    expect(stageArtSrc.includes('STORY_CHAPTER_ART')).toBe(false);
    expect(storySceneArtSrc.includes('export const STORY_CHAPTER_ART')).toBe(true);
    expect(storySceneArtSrc.includes('export function getStorySceneArt')).toBe(true);

    // 4. RuStore default RU routing
    expect(transportSrc.includes("storeChannelEnv === 'rustore'")).toBe(true);

    // 5. Vite code splitting isolates game-data, story-data, tour-data, game-core, api-client
    expect(viteSrc.includes("name: 'game-data'")).toBe(true);
    expect(viteSrc.includes("name: 'story-data'")).toBe(true);
    expect(viteSrc.includes("name: 'tour-data'")).toBe(true);
    expect(viteSrc.includes("name: 'game-core'")).toBe(true);
    expect(viteSrc.includes("name: 'api-client'")).toBe(true);

    // 6. All 11 heavy panels memoized with React.memo
    for (const src of [clanSrc, p2pSrc, socialSrc, jobsSrc, moneySrc, friendsSrc, refSrc, passSrc, raceSrc, mafiaSrc, bsSrc]) {
      expect(src.includes('React.memo(')).toBe(true);
    }
  });
});
