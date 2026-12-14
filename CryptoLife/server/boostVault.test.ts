import { describe, expect, test } from 'bun:test';
import { sanitizeAndVerifySync } from '../src/core/antiCheat';
import { BOOST_VAULT_CAPS, normalizeBoostVault } from '../src/core/boostVault';
import { applyCommand } from '../src/core/commands';
import { createInitialCoins, createInitialState, getSeasonClockState } from '../src/utils/gameEngine';

describe('Boost Vault (Склад бустов) — routing, balance & anti-cheat', () => {
  const nowMs = Date.UTC(2026, 11, 12, 12, 0, 0);

  test('Daily & Weekly quests deposit energy and anti-stress into Boost Vault instead of wasting at full stats', () => {
    const coins = createInitialCoins();
    let state = createInitialState();
    state.focus = 100;
    state.stress = 100;
    state.dailyStats.tradesToday = 5;
    state.weeklyStats = { tradesWeek: 20, jobsWeek: 0, p2pWeek: 0, minigamesWeek: 0 };

    const dailyRes = applyCommand(state, { type: 'claimTask', taskId: 'dt_trades', nowMs }, { coins });
    expect(dailyRes.ok).toBe(true);
    expect(dailyRes.state.focus).toBe(100);
    expect(dailyRes.state.stress).toBe(100);
    expect(dailyRes.state.boostVault?.energyPool).toBe(12);
    expect(dailyRes.state.boostVault?.antistressPool).toBe(6);

    const weeklyRes = applyCommand(
      dailyRes.state,
      { type: 'claimWeeklyTask', taskId: 'wt_trades', nowMs },
      { coins }
    );
    expect(weeklyRes.ok).toBe(true);
    expect(weeklyRes.state.boostVault?.energyPool).toBe(27);
    expect(weeklyRes.state.boostVault?.antistressPool).toBe(16);
  });

  test('Season Pass stores VIP and 24h boost tickets in Vault without burning timers early', () => {
    const coins = createInitialCoins();
    const seasonNum = getSeasonClockState(nowMs).seasonNumber;
    let state = createInitialState();
    state.activeSeasonNumber = seasonNum;
    state.seasonBonusPoints = 3000;
    state.donate.seasonPassProSeason = seasonNum;

    // Tier 10 PRO grants 48h VIP -> 2 VIP 24h tickets
    const claimPro10 = applyCommand(
      state,
      { type: 'claimSeasonPassTier', tier: 10, track: 'pro', nowMs },
      { coins }
    );
    expect(claimPro10.ok).toBe(true);
    expect(claimPro10.state.boostVault?.tickets.ticket_vip_24h).toBe(2);
    expect(claimPro10.state.donate.activeBoosts.boost_vip_7d ?? 0).toBe(0);

    // Activate 1 VIP ticket on demand
    const useVip = applyCommand(
      claimPro10.state,
      { type: 'useVaultTicket', ticketId: 'ticket_vip_24h', nowMs },
      { coins }
    );
    expect(useVip.ok).toBe(true);
    expect(useVip.state.boostVault?.tickets.ticket_vip_24h).toBe(1);
    expect(useVip.state.donate.activeBoosts.boost_vip_7d).toBe(nowMs + 24 * 3_600_000);
  });

  test('Exact withdrawal, no waste at full/zero, and daily withdrawal limits reset next day', () => {
    const coins = createInitialCoins();
    let state = createInitialState();
    state.focus = 100;
    state.stress = 100;
    state.boostVault = normalizeBoostVault(
      {
        energyPool: 120,
        antistressPool: 100,
        tickets: {},
        dailyUsedDate: '2026-12-12',
        dailyEnergyUsed: 0,
        dailyStressUsed: 0,
      },
      nowMs
    );

    // Blocked when full energy / full calm
    expect(applyCommand(state, { type: 'useVaultEnergy', nowMs }, { coins }).ok).toBe(false);
    expect(applyCommand(state, { type: 'useVaultAntistress', nowMs }, { coins }).ok).toBe(false);

    // Exact partial calm withdrawal: 88/100 only uses 12 calm, keeping 88 in vault
    const partialCalm = applyCommand({ ...state, stress: 88 }, { type: 'useVaultAntistress', nowMs }, { coins });
    expect(partialCalm.ok).toBe(true);
    expect(partialCalm.state.stress).toBe(100);
    expect(partialCalm.state.boostVault?.antistressPool).toBe(88);
    expect(partialCalm.state.boostVault?.dailyStressUsed).toBe(12);

    // Exact partial withdrawal: 88/100 only uses 12 energy, keeping 108 in vault
    state.focus = 88;
    const partial = applyCommand(state, { type: 'useVaultEnergy', nowMs }, { coins });
    expect(partial.ok).toBe(true);
    expect(partial.state.focus).toBe(100);
    expect(partial.state.boostVault?.energyPool).toBe(108);
    expect(partial.state.boostVault?.dailyEnergyUsed).toBe(12);

    // Enforce daily limit of 100⚡
    let cur = { ...partial.state, boostVault: { ...partial.state.boostVault!, dailyEnergyUsed: 95 } };
    cur.focus = 50;
    const capped = applyCommand(cur, { type: 'useVaultEnergy', nowMs }, { coins });
    expect(capped.ok).toBe(true);
    expect(capped.state.focus).toBe(55); // only 5 left in daily allowance
    expect(capped.state.boostVault?.dailyEnergyUsed).toBe(BOOST_VAULT_CAPS.dailyEnergyLimit);

    // Next attempt same day is blocked
    const blocked = applyCommand(capped.state, { type: 'useVaultEnergy', nowMs }, { coins });
    expect(blocked.ok).toBe(false);

    // Next calendar day resets daily allowance
    const nextDayMs = nowMs + 24 * 3_600_000;
    const nextDay = applyCommand(capped.state, { type: 'useVaultEnergy', nowMs: nextDayMs }, { coins });
    expect(nextDay.ok).toBe(true);
    expect(nextDay.state.focus).toBe(75);
    expect(nextDay.state.boostVault?.dailyEnergyUsed).toBe(20);
  });

  test('Anti-cheat allows legitimate Season Pass -> Vault ticket activation and blocks forged tickets', () => {
    const coins = createInitialCoins();
    const seasonNum = getSeasonClockState(nowMs).seasonNumber;
    const existing = createInitialState();
    existing.activeSeasonNumber = seasonNum;
    existing.seasonBonusPoints = 3000;
    existing.donate.seasonPassProSeason = seasonNum;

    // Player legitimately claims tier 10 PRO (+2 VIP tickets) and activates 1 of them
    const claimed = applyCommand(
      existing,
      { type: 'claimSeasonPassTier', tier: 10, track: 'pro', nowMs },
      { coins }
    ).state;
    const activated = applyCommand(
      claimed,
      { type: 'useVaultTicket', ticketId: 'ticket_vip_24h', nowMs },
      { coins }
    ).state;

    const legitCheck = sanitizeAndVerifySync({
      existingState: existing as unknown as Record<string, unknown>,
      existingCoins: coins,
      existingUpdatedAtMs: nowMs - 5_000,
      incomingState: activated as unknown as Record<string, unknown>,
      incomingCoins: coins,
      isInClan: false,
      nowMs,
    });
    expect(legitCheck.ok).toBe(true);
    const verifiedDonate = legitCheck.verifiedState.donate as { activeBoosts: Record<string, number> };
    const verifiedVault = legitCheck.verifiedState.boostVault as { tickets: Record<string, number> };
    expect(verifiedDonate.activeBoosts.boost_vip_7d).toBe(nowMs + 24 * 3_600_000);
    expect(verifiedVault.tickets.ticket_vip_24h).toBe(1);

    // Attacker tries to forge 5 VIP tickets out of thin air
    const forged = {
      ...existing,
      boostVault: normalizeBoostVault({ tickets: { ticket_vip_24h: 5 } }, nowMs),
    };
    const cheatCheck = sanitizeAndVerifySync({
      existingState: existing as unknown as Record<string, unknown>,
      existingCoins: coins,
      existingUpdatedAtMs: nowMs - 5_000,
      incomingState: forged as unknown as Record<string, unknown>,
      incomingCoins: coins,
      isInClan: false,
      nowMs,
    });
    expect(cheatCheck.ok).toBe(false);
    expect(cheatCheck.reason).toBe('unauthorized_stars_tamper');
    const clampedVault = cheatCheck.verifiedState.boostVault as { tickets: Record<string, number> };
    expect(clampedVault.tickets.ticket_vip_24h ?? 0).toBe(0);
  });
});
