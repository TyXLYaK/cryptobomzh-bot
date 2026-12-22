import { describe, expect, test } from 'bun:test';
import { readFile } from 'node:fs/promises';
import {
  TOURNAMENT_TIER_CONFIGS,
  computeExchangeTournamentRoiPct,
  computeTournamentRoiPct,
  getTournamentCycleWindow,
  getTournamentRewardForRank,
  getTournamentTierConfig,
  isClanEligibleForTournamentTier,
  isPlayerEligibleForTournamentTier,
  resolveEligibleTierForWorth,
} from '../src/core/tournaments';

describe('Tournaments domain rules and security invariants', () => {
  test('defines all 6 Solo and Clan tier brackets with valid caps and durations', () => {
    expect(TOURNAMENT_TIER_CONFIGS.length).toBe(6);
    const keys = new Set<string>();
    const nowMs = Date.UTC(2026, 11, 21, 10, 0, 0);
    for (const cfg of TOURNAMENT_TIER_CONFIGS) {
      expect(cfg.maxParticipants).toBeGreaterThanOrEqual(10);
      expect(cfg.maxParticipants).toBeLessThanOrEqual(500);
      expect(cfg.durationHours).toBeGreaterThanOrEqual(12);
      expect(cfg.rewards.length).toBeGreaterThanOrEqual(3);
      const win = getTournamentCycleWindow(cfg.scope, cfg.tier, nowMs);
      expect(win.endsAtMs).toBeGreaterThan(win.startsAtMs);
      expect(win.endsAtMs).toBeGreaterThan(nowMs);
      expect(win.startsAtMs).toBeLessThanOrEqual(nowMs);
      expect(keys.has(win.cycleKey)).toBe(false);
      keys.add(win.cycleKey);
    }
  });

  test('anti-smurf eligibility gates strictly isolate Rookie, Mid, and Whale brackets', () => {
    // Solo boundaries: < 5000 rookie, 5000..99999 mid, >= 100000 whale
    expect(resolveEligibleTierForWorth('solo', 0)).toBe('rookie');
    expect(resolveEligibleTierForWorth('solo', 4999.99)).toBe('rookie');
    expect(isPlayerEligibleForTournamentTier(4999.99, 'rookie')).toBe(true);
    expect(isPlayerEligibleForTournamentTier(5000, 'rookie')).toBe(false);
    expect(isPlayerEligibleForTournamentTier(5000, 'mid')).toBe(true);
    expect(isPlayerEligibleForTournamentTier(99999.99, 'mid')).toBe(true);
    expect(isPlayerEligibleForTournamentTier(100000, 'mid')).toBe(false);
    expect(isPlayerEligibleForTournamentTier(100000, 'whale')).toBe(true);
    expect(isPlayerEligibleForTournamentTier(1500000, 'rookie')).toBe(false);

    // Clan boundaries: < 50000 rookie, 50000..499999 mid, >= 500000 whale
    expect(resolveEligibleTierForWorth('clan', 0)).toBe('rookie');
    expect(isClanEligibleForTournamentTier(49999, 'rookie')).toBe(true);
    expect(isClanEligibleForTournamentTier(50000, 'rookie')).toBe(false);
    expect(isClanEligibleForTournamentTier(50000, 'mid')).toBe(true);
    expect(isClanEligibleForTournamentTier(499999, 'mid')).toBe(true);
    expect(isClanEligibleForTournamentTier(500000, 'mid')).toBe(false);
    expect(isClanEligibleForTournamentTier(500000, 'whale')).toBe(true);
  });

  test('higher importance tournaments strictly offer higher rewards', () => {
    for (const scope of ['solo', 'clan'] as const) {
      const rookie1 = getTournamentRewardForRank(scope, 'rookie', 1)!;
      const mid1 = getTournamentRewardForRank(scope, 'mid', 1)!;
      const whale1 = getTournamentRewardForRank(scope, 'whale', 1)!;
      expect(mid1.cashUsd).toBeGreaterThan(rookie1.cashUsd);
      expect(whale1.cashUsd).toBeGreaterThan(mid1.cashUsd);
      expect(mid1.stars).toBeGreaterThan(rookie1.stars);
      expect(whale1.stars).toBeGreaterThan(mid1.stars);
      expect(mid1.seasonPoints).toBeGreaterThan(rookie1.seasonPoints);
      expect(whale1.seasonPoints).toBeGreaterThan(mid1.seasonPoints);
      if (scope === 'clan') {
        expect(mid1.clanTreasuryUsd || 0).toBeGreaterThan(rookie1.clanTreasuryUsd || 0);
        expect(whale1.clanTreasuryUsd || 0).toBeGreaterThan(mid1.clanTreasuryUsd || 0);
        expect(mid1.clanXp || 0).toBeGreaterThan(rookie1.clanXp || 0);
        expect(whale1.clanXp || 0).toBeGreaterThan(mid1.clanXp || 0);
      }
      // Out of reward range returns null
      expect(getTournamentRewardForRank(scope, 'whale', 99)).toBeNull();
    }
    // Clan #1 rewards exceed Solo #1 rewards in Whale tier to incentivize team play
    expect(getTournamentTierConfig('clan', 'whale').rewards[0].stars).toBeGreaterThan(
      getTournamentTierConfig('solo', 'whale').rewards[0].stars
    );
  });

  test('ROI calculation guards micro baselines and formats negative returns', () => {
    expect(computeTournamentRoiPct(0, 150, 150)).toBe(100);
    expect(computeTournamentRoiPct(5000, 6000, 5000)).toBe(20);
    expect(computeTournamentRoiPct(10000, 8500, 5000)).toBe(-15);
    expect(computeTournamentRoiPct(1000, 1000, 150)).toBe(0);
    expect(computeTournamentRoiPct(NaN, 500, 150)).toBe(333.33);

    // Pure exchange-only ROI: Season Pass rewards & shop spending do not alter exchangeProfitDelta
    expect(computeExchangeTournamentRoiPct(0, 1000, 250)).toBe(0);
    expect(computeExchangeTournamentRoiPct(250, 100, 250)).toBe(100);
    expect(computeExchangeTournamentRoiPct(1500, 10000, 5000)).toBe(15);
    expect(computeExchangeTournamentRoiPct(-500, 5000, 5000)).toBe(-10);
    expect(computeExchangeTournamentRoiPct(NaN, 5000, 250)).toBe(0);
  });

  test('migration SQL enforces RLS, revokes anon/authenticated access, and adds exchange-profit columns', async () => {
    const [sql, exchangeSql] = await Promise.all([
      readFile(new URL('./migrations/202612210029_tournaments.sql', import.meta.url), 'utf8'),
      readFile(
        new URL('./migrations/202612210030_tournaments_exchange_profit.sql', import.meta.url),
        'utf8'
      ),
    ]);
    for (const tbl of [
      'public.tournaments',
      'public.tournament_entries',
      'public.tournament_clan_entries',
      'public.tournament_clan_reward_claims',
    ]) {
      expect(sql.includes(`alter table ${tbl} enable row level security;`)).toBe(true);
      expect(sql.includes(`revoke all on table ${tbl} from anon, authenticated;`)).toBe(true);
      expect(sql.includes(`grant select, insert, update on table ${tbl} to service_role;`)).toBe(true);
    }
    expect(sql.includes('grant usage, select on sequence public.tournaments_id_seq to service_role;')).toBe(true);
    expect(exchangeSql.includes('start_exchange_profit')).toBe(true);
    expect(exchangeSql.includes('current_exchange_profit')).toBe(true);
    expect(exchangeSql.includes('member_baselines')).toBe(true);
  });

  test('server routes, anti-cheat, and client tab wiring are complete', async () => {
    const [
      routeSrc,
      indexSrc,
      typesSrc,
      saveSrc,
      navSrc,
      routerSrc,
      panelSrc,
      clientApiSrc,
      antiCheatSrc,
      clanWarSrc,
      nextStepSrc,
    ] = await Promise.all([
      readFile(new URL('./routes/tournamentRoutes.ts', import.meta.url), 'utf8'),
      readFile(new URL('./index.ts', import.meta.url), 'utf8'),
      readFile(new URL('../src/types/game.ts', import.meta.url), 'utf8'),
      readFile(new URL('../src/core/save.ts', import.meta.url), 'utf8'),
      readFile(new URL('../src/components/NavMenus.tsx', import.meta.url), 'utf8'),
      readFile(new URL('../src/components/AppTabRouter.tsx', import.meta.url), 'utf8'),
      Promise.all([
        readFile(new URL('../src/components/TournamentsPanel.tsx', import.meta.url), 'utf8'),
        readFile(new URL('../src/components/tournaments/TournamentDetailModal.tsx', import.meta.url), 'utf8'),
        readFile(new URL('../src/components/tournaments/tournamentUiHelpers.tsx', import.meta.url), 'utf8'),
      ]).then((parts) => parts.join('\n')),
      readFile(new URL('../src/utils/api/tournamentsApi.ts', import.meta.url), 'utf8'),
      readFile(new URL('../src/core/antiCheat.ts', import.meta.url), 'utf8'),
      readFile(new URL('../src/components/clan/ClanWarView.tsx', import.meta.url), 'utf8'),
      readFile(new URL('../src/components/NextStepCard.tsx', import.meta.url), 'utf8'),
    ]);
    expect(routeSrc.includes("'/api/tournaments'")).toBe(true);
    expect(routeSrc.includes("'/api/tournaments/standings'")).toBe(true);
    expect(routeSrc.includes("'/api/tournaments/clan-active'")).toBe(true);
    expect(routeSrc.includes("'/api/tournaments/register'")).toBe(true);
    expect(routeSrc.includes("'/api/tournaments/claim'")).toBe(true);
    expect(routeSrc.includes('for update')).toBe(true);
    expect(routeSrc.includes('tournament_full')).toBe(false);
    expect(routeSrc.includes('start_exchange_profit')).toBe(true);
    expect(routeSrc.includes('member_baselines')).toBe(true);
    expect(routeSrc.includes('computePositiveUnrealizedExchangePnl')).toBe(true);
    expect(routeSrc.includes('activeOption')).toBe(true);
    expect(routeSrc.includes('activeListing')).toBe(true);
    expect(routeSrc.includes('activeCopy')).toBe(true);
    expect(routeSrc.includes('no_exchange_profit')).toBe(true);
    expect(routeSrc.includes('clan_min_members')).toBe(true);
    expect(routeSrc.includes('MIN_CLAN_TOURNAMENT_MEMBERS')).toBe(true);
    expect(routeSrc.includes('notifyPlayerViaTelegramBot')).toBe(true);
    expect(routeSrc.includes('creditTournamentRewardToPlayer')).toBe(true);
    expect(routeSrc.includes('reward_claimed_at is null')).toBe(true);
    expect(routeSrc.includes('treasury_paid_at is null')).toBe(true);
    expect(routeSrc.includes('Награда зачислена автоматически')).toBe(true);
    expect(routeSrc.includes('Новый цикл уже стартовал')).toBe(true);
    expect(routeSrc.includes('loadPlayerTournamentStats')).toBe(true);
    expect(indexSrc.includes('handleTournamentRoutes')).toBe(true);
    expect(indexSrc.includes('ensureActiveTournamentsAndFinalize')).toBe(true);
    expect(typesSrc.includes("'tournaments'")).toBe(true);
    expect(typesSrc.includes('exchangeProfitTotal')).toBe(true);
    expect(saveSrc.includes("'tournaments'")).toBe(true);
    expect(navSrc.includes("data-tour=\"nav-tournaments\"")).toBe(true);
    expect(navSrc.includes('claimableTournamentCount')).toBe(true);
    expect(routerSrc.includes("state.activeTab === 'tournaments'")).toBe(true);
    expect(panelSrc.includes('TournamentsPanel')).toBe(true);
    expect(panelSrc.includes('createPortal')).toBe(true);
    expect(panelSrc.includes('AvatarDisplay')).toBe(true);
    expect(panelSrc.includes('clan_min_members')).toBe(true);
    expect(clientApiSrc.includes('authJsonHeaders()')).toBe(true);
    expect(clientApiSrc.includes('fetchClanActiveTournament')).toBe(true);
    expect(antiCheatSrc.includes('exchangeProfitTotal')).toBe(true);
    expect(clanWarSrc.includes('fetchClanActiveTournament')).toBe(true);
    expect(clanWarSrc.includes('AvatarDisplay')).toBe(true);
    expect(clanWarSrc.includes('dailyTournamentTitle')).toBe(false);
    expect(clanWarSrc.includes('whalePanelTitle')).toBe(false);
    expect(nextStepSrc.includes("tab: 'tournaments'")).toBe(true);
    expect(nextStepSrc.includes('dailyTournamentPnl')).toBe(false);
  });
});
