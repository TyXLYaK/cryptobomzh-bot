import { afterEach, describe, expect, test } from 'bun:test';
import {
  ANTI_CHEAT_BAN_THRESHOLD,
  computeSnapshotLeaderboardMetrics,
  sanitizeAndVerifySync,
} from '../src/core/antiCheat';
import { applyCommand } from '../src/core/commands';
import { buildSyncPayload } from '../src/core/achievements';
import { SAVE_VERSION, buildBundle, hydrateState, loadGame, parseSave, serializeSave } from '../src/core/save';
import { getTradingChallengeReward, getTradingChallengeWindow } from '../src/core/tradingChallenge';
import { SEASON_PASS_TIERS, STORAGE_KEY } from '../src/data/gameData';
import { createInitialCoins, createInitialState, getSeasonClockState } from '../src/utils/gameEngine';

const originalLocalStorage = globalThis.localStorage;

function createMockStorage(initial: Record<string, string> = {}) {
  const store = new Map<string, string>(Object.entries(initial));
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

afterEach(() => {
  if (originalLocalStorage === undefined) {
    // @ts-expect-error restore missing localStorage in node/bun test env
    delete globalThis.localStorage;
  } else {
    globalThis.localStorage = originalLocalStorage;
  }
});

describe('client save integrity signature & tampering fallback', () => {
  test('flags modified v4 save as tampered and recovers clean backup in loadGame()', () => {
    const coins = createInitialCoins();
    const legitState = {
      ...createInitialState(),
      balance: 275,
      day: 3,
      tutorialDone: true,
    };
    const validRaw = serializeSave(legitState, coins, 1_700_000_000_000);
    const parsedValid = parseSave(validRaw);
    expect(parsedValid.status).toBe('ok');
    expect(parsedValid.fromVersion).toBe(SAVE_VERSION);

    // Edit balance in DevTools without matching signature
    const edited = JSON.parse(validRaw);
    edited.state.balance = 9_999_999;
    const tamperedRaw = JSON.stringify(edited);
    const parsedTampered = parseSave(tamperedRaw);
    expect(parsedTampered.status).toBe('tampered');
    expect(parsedTampered.bundle).toBeNull();

    // Also reject missing signature on v4 bundle
    const stripped = JSON.parse(validRaw);
    delete stripped.sig;
    expect(parseSave(JSON.stringify(stripped)).status).toBe('tampered');

    // loadGame() backs up tampered save and recovers from newest clean non-tampered backup
    const mockLs = createMockStorage({
      [STORAGE_KEY]: tamperedRaw,
      [`${STORAGE_KEY}__backup__1699999999000__pre_v3`]: validRaw,
    });
    // @ts-expect-error assign test localStorage mock
    globalThis.localStorage = mockLs;

    const loaded = loadGame();
    expect(loaded.status).toBe('tampered');
    expect(loaded.state.balance).toBe(275);
    expect(loaded.state.day).toBe(3);
  });

  test('migrates legacy v0..v3 saves cleanly without signature failure and marks veteran v3 unlocks', () => {
    const legacyV3 = JSON.stringify({
      version: 3,
      state: {
        balance: 540,
        day: 4,
        tutorialDone: true,
        stats: { tradesCount: 6, jobsDone: 2, p2pDealsCount: 1, futuresOpened: 1 },
        seenFeatureTutorials: ['p2p', 'limit_orders', 'casino', 'futures', 'clans'],
      },
    });
    const parsed = parseSave(legacyV3);
    expect(parsed.status).toBe('migrated');
    expect(parsed.fromVersion).toBe(3);
    expect(parsed.bundle?.state.balance).toBe(540);
    // Veteran migration marks newly gated stages so existing users are not spammed
    expect(parsed.bundle?.state.seenFeatureTutorials).toContain('bank');
    expect(parsed.bundle?.state.seenFeatureTutorials).toContain('options');
    expect(parsed.bundle?.state.seenFeatureTutorials).toContain('social');
    expect(parsed.bundle?.state.seenFeatureTutorials).toContain('listing');
    expect(parsed.bundle?.state.seenFeatureTutorials).toContain('clans');

    const hydrated = hydrateState(parsed.bundle);
    expect(hydrated.state.balance).toBe(540);
    expect(hydrated.state.seenFeatureTutorials).not.toContain('casino');
    expect(hydrated.state.seenFeatureTutorials).not.toContain('copy' as any);
  });

  test('migrates legacy copy-trading saves by refunding activeCopy stake once and syncing cleanly through anti-cheat', () => {
    const coins = createInitialCoins();
    const nowMs = 1_750_000_000_000;
    const legacyState = {
      ...createInitialState(),
      balance: 250,
      marketTradeTab: 'copy' as any,
      seenFeatureTutorials: ['bank', 'copy'] as any,
      activeCopy: {
        id: 'legacy_cp_1',
        traderId: '42',
        investedUsd: 120,
        netStakeUsd: 119.4,
      },
      copyHistory: [{ id: 'old_1', pnlUsd: 15 }],
      copyStakeAmount: 50,
      copyStopLossPct: 25,
    };

    const hydrated = hydrateState({
      version: 4,
      savedAt: nowMs - 10_000,
      state: legacyState as any,
      coins: [],
    });

    expect(hydrated.state.balance).toBe(370);
    expect(hydrated.state.marketTradeTab).toBe('spot');
    expect(hydrated.state.seenFeatureTutorials).toEqual(['bank']);
    expect((hydrated.state as any).activeCopy).toBeUndefined();
    expect((hydrated.state as any).copyHistory).toBeUndefined();

    // Syncing hydrated state against legacy server save with activeCopy produces zero net-worth delta
    const syncCheck = sanitizeAndVerifySync({
      existingState: legacyState as unknown as Record<string, unknown>,
      existingCoins: coins,
      existingUpdatedAtMs: nowMs - 10_000,
      incomingState: {
        ...hydrated.state,
        activeCopy: { id: 'stale', investedUsd: 50 },
        copyHistory: [{ id: 'stale_h' }],
      } as unknown as Record<string, unknown>,
      incomingCoins: coins,
      isInClan: false,
      nowMs,
    });
    expect(syncCheck.ok).toBe(true);
    expect(syncCheck.balance).toBe(370);
    expect('activeCopy' in syncCheck.verifiedState).toBe(false);
    expect('copyHistory' in syncCheck.verifiedState).toBe(false);
    expect('copyStakeAmount' in syncCheck.verifiedState).toBe(false);
    expect('copyStopLossPct' in syncCheck.verifiedState).toBe(false);
  });
});

describe('legacy casino save migration & anti-cheat compatibility', () => {
  test('migrates legacy casino tab, refunds un-cashed crash/mines stakes once, and strips casino keys cleanly on sync', () => {
    const coins = createInitialCoins();
    const nowMs = 1_750_000_000_000;

    // Legacy save on activeTab='casino' with open un-cashed crash & mines stakes ($40 + $60 = $100)
    const legacySave = {
      version: 4,
      state: {
        activeTab: 'casino',
        balance: 200,
        day: 3,
        stats: { tradesCount: 3, jobsDone: 1, p2pDealsCount: 0, futuresOpened: 0 },
        crashBet: { roundId: 12, stake: 40, targetMult: 2, cashedOut: false },
        activeMines: { stake: 60, minesCount: 4, mineIndices: [0, 1, 2, 3], revealedSafe: [4] },
        bet: 25,
        spinning: true,
        casinoMode: 'mines',
      },
    };

    const hydrated = hydrateState(legacySave);
    expect(hydrated.state.activeTab).toBe('home');
    expect(hydrated.state.balance).toBe(300);
    expect('crashBet' in (hydrated.state as unknown as Record<string, unknown>)).toBe(false);
    expect('activeMines' in (hydrated.state as unknown as Record<string, unknown>)).toBe(false);
    expect('casinoMode' in (hydrated.state as unknown as Record<string, unknown>)).toBe(false);
    expect('bet' in (hydrated.state as unknown as Record<string, unknown>)).toBe(false);
    expect('spinning' in (hydrated.state as unknown as Record<string, unknown>)).toBe(false);

    // Server sync comparing migrated client state against an existing DB snapshot that still holds
    // the legacy un-cashed casino stakes must strip legacy casino keys and pass without false wealth-injection flags
    const synced = sanitizeAndVerifySync({
      existingState: legacySave.state,
      existingCoins: coins,
      existingUpdatedAtMs: nowMs - 10_000,
      incomingState: {
        ...hydrated.state,
        casinoMode: 'slots',
        bet: 15,
      } as unknown as Record<string, unknown>,
      incomingCoins: coins,
      isInClan: false,
      nowMs,
    });
    expect(synced.ok).toBe(true);
    expect(synced.balance).toBe(300);
    expect('crashBet' in synced.verifiedState).toBe(false);
    expect('activeMines' in synced.verifiedState).toBe(false);
    expect('casinoMode' in synced.verifiedState).toBe(false);
    expect('bet' in synced.verifiedState).toBe(false);
    expect('spinning' in synced.verifiedState).toBe(false);
  });
});

describe('server authoritative sync verification', () => {
  test('allows legitimate gameplay, preserves Stars items from both owned* & unlocked* keys, and rejects tampering', () => {
    expect(ANTI_CHEAT_BAN_THRESHOLD).toBe(3);
    const nowMs = 1_750_000_000_000;
    const baseCoins = createInitialCoins();

    // 1. Clean legitimate sync passes and computes server-authoritative net worth & points
    const firstSync = sanitizeAndVerifySync({
      existingState: null,
      existingUpdatedAtMs: nowMs,
      incomingState: {
        ...createInitialState(),
        balance: 320,
        day: 2,
        stats: { tradesCount: 4, jobsDone: 1, p2pDealsCount: 0, futuresOpened: 0 },
      },
      incomingCoins: baseCoins,
      isInClan: false,
      nowMs,
    });
    expect(firstSync.ok).toBe(true);
    expect(firstSync.balance).toBe(320);
    expect(firstSync.seasonPoints).toBe(220);

    // 2. Stars items stored via webhook (ownedAvatars / ownedCosmetics) are preserved and accepted cleanly
    const withWebhookStars = {
      ...firstSync.verifiedState,
      ownedAvatars: ['av_star_golden_bull'],
      ownedCosmetics: ['cos_star_cyber'],
      unlockedMessageFrames: ['msg_default', 'msg_star_gold'],
      donate: {
        ...(firstSync.verifiedState.donate as Record<string, unknown>),
        totalStarsSpent: 150,
      },
    };
    const equipStarsSync = sanitizeAndVerifySync({
      existingState: withWebhookStars,
      existingCoins: firstSync.verifiedCoins,
      existingUpdatedAtMs: nowMs - 10_000,
      incomingState: {
        ...withWebhookStars,
        avatar: 'av_star_golden_bull',
        equippedCosmeticId: 'cos_star_cyber',
        equippedMessageFrameId: 'msg_star_gold',
        unlockedAvatars: ['av_star_golden_bull'],
        unlockedCosmetics: ['cos_default', 'cos_bronze', 'cos_star_cyber'],
      },
      incomingCoins: firstSync.verifiedCoins,
      isInClan: false,
      nowMs,
    });
    expect(equipStarsSync.ok).toBe(true);
    expect(equipStarsSync.verifiedState.avatar).toBe('av_star_golden_bull');
    expect(equipStarsSync.verifiedState.equippedCosmeticId).toBe('cos_star_cyber');

    // 3. Rejects unauthorized Stars avatar injection
    const stealAvatar = sanitizeAndVerifySync({
      existingState: firstSync.verifiedState,
      existingCoins: firstSync.verifiedCoins,
      existingUpdatedAtMs: nowMs - 10_000,
      incomingState: {
        ...firstSync.verifiedState,
        unlockedAvatars: ['av_star_cyber_dragon'],
        avatar: 'av_star_cyber_dragon',
      },
      incomingCoins: firstSync.verifiedCoins,
      isInClan: false,
      nowMs,
    });
    expect(stealAvatar.ok).toBe(false);
    expect(stealAvatar.reason).toBe('unauthorized_stars_tamper');

    // 4. Rejects zero-activity wealth injection
    const injectCash = sanitizeAndVerifySync({
      existingState: firstSync.verifiedState,
      existingCoins: firstSync.verifiedCoins,
      existingUpdatedAtMs: nowMs - 5_000,
      incomingState: {
        ...firstSync.verifiedState,
        balance: 50_000,
      },
      incomingCoins: firstSync.verifiedCoins,
      isInClan: false,
      nowMs,
    });
    expect(injectCash.ok).toBe(false);
    expect(injectCash.reason).toBe('zero_activity_wealth_injection');

    // 5. Rejects time-warp day jump
    const timeWarp = sanitizeAndVerifySync({
      existingState: firstSync.verifiedState,
      existingCoins: firstSync.verifiedCoins,
      existingUpdatedAtMs: nowMs - 5_000,
      incomingState: {
        ...firstSync.verifiedState,
        day: 500,
      },
      incomingCoins: firstSync.verifiedCoins,
      isInClan: false,
      nowMs,
    });
    expect(timeWarp.ok).toBe(false);
    expect(timeWarp.reason).toBe('time_warp_detected');

    // 6. Rejects coin price tampering outside world bounds
    const tamperedCoins = baseCoins.map((c) => (c.id === 'BTC' ? { ...c, price: 999_999_999 } : c));
    const priceHack = sanitizeAndVerifySync({
      existingState: firstSync.verifiedState,
      existingCoins: firstSync.verifiedCoins,
      existingUpdatedAtMs: nowMs - 5_000,
      incomingState: {
        ...firstSync.verifiedState,
        holdings: { BTC: 1 },
        stats: { tradesCount: 5, jobsDone: 1, p2pDealsCount: 0, futuresOpened: 0 },
      },
      incomingCoins: tamperedCoins,
      isInClan: false,
      nowMs,
    });
    expect(priceHack.ok).toBe(false);
    expect(priceHack.reason).toBe('invalid_payload_values');

    // 7. Rejects unearned housing/car injection without spending cash
    const freePenthouse = sanitizeAndVerifySync({
      existingState: firstSync.verifiedState,
      existingCoins: firstSync.verifiedCoins,
      existingUpdatedAtMs: nowMs - 10_000,
      incomingState: {
        ...firstSync.verifiedState,
        housingId: 'home_penthouse',
        carId: 'car_hyper',
        stats: { tradesCount: 5, jobsDone: 1, p2pDealsCount: 0, futuresOpened: 0 },
      },
      incomingCoins: firstSync.verifiedCoins,
      isInClan: false,
      nowMs,
    });
    expect(freePenthouse.ok).toBe(false);
    expect(freePenthouse.reason).toBe('unearned_asset_injection');

    // 8. Admin bypasses restrictions & honest restart resets pass cleanly
    const adminBypass = sanitizeAndVerifySync({
      existingState: firstSync.verifiedState,
      existingCoins: firstSync.verifiedCoins,
      existingUpdatedAtMs: nowMs - 1_000,
      incomingState: {
        ...firstSync.verifiedState,
        balance: 999_999,
        housingId: 'home_penthouse',
        adminRevision: 1,
      },
      incomingCoins: firstSync.verifiedCoins,
      isInClan: false,
      nowMs,
      isAdmin: true,
    });
    expect(adminBypass.ok).toBe(true);

    const honestReset = sanitizeAndVerifySync({
      existingState: firstSync.verifiedState,
      existingCoins: firstSync.verifiedCoins,
      existingUpdatedAtMs: nowMs - 10_000,
      incomingState: createInitialState(),
      incomingCoins: baseCoins,
      isInClan: false,
      nowMs,
    });
    expect(honestReset.ok).toBe(true);
    expect(honestReset.balance).toBe(100);
    expect(honestReset.day).toBe(1);
  });

  test('blocks 2-sync velocity exploit, first-sync fake-activity injection, season baseline tampering, and forged open positions', () => {
    const nowMs = Date.UTC(2026, 11, 1, 12, 0, 0);
    const baseCoins = createInitialCoins();

    // 1. First-sync fake-activity injection ($500k with tradesCount=1) is rejected
    const firstSyncHack = sanitizeAndVerifySync({
      existingState: null,
      existingUpdatedAtMs: nowMs,
      incomingState: {
        ...createInitialState(),
        balance: 500_000,
        stats: { tradesCount: 1, jobsDone: 0, p2pDealsCount: 0, futuresOpened: 0 },
      },
      incomingCoins: baseCoins,
      isInClan: false,
      nowMs,
    });
    expect(firstSyncHack.ok).toBe(false);
    expect(firstSyncHack.reason).toBe('impossible_wealth_velocity');

    // Establish clean baseline ($200)
    const baseline = sanitizeAndVerifySync({
      existingState: null,
      existingUpdatedAtMs: nowMs - 10_000,
      incomingState: {
        ...createInitialState(),
        balance: 200,
        seasonStartNetWorth: 100,
        stats: { tradesCount: 2, jobsDone: 0, p2pDealsCount: 0, futuresOpened: 0 },
      },
      incomingCoins: baseCoins,
      isInClan: false,
      nowMs: nowMs - 10_000,
    });
    expect(baseline.ok).toBe(true);

    // 2. Previously bypassing 2-sync millionaire jump (+$200,000 in 5s with +1 trade) is now blocked
    const twoSyncHack = sanitizeAndVerifySync({
      existingState: baseline.verifiedState,
      existingCoins: baseline.verifiedCoins,
      existingUpdatedAtMs: nowMs - 5_000,
      incomingState: {
        ...baseline.verifiedState,
        balance: 200_200,
        stats: { tradesCount: 3, jobsDone: 0, p2pDealsCount: 0, futuresOpened: 0 },
      },
      incomingCoins: baseline.verifiedCoins,
      isInClan: false,
      nowMs,
    });
    expect(twoSyncHack.ok).toBe(false);
    expect(twoSyncHack.reason).toBe('impossible_wealth_velocity');

    // 3. Lowering seasonStartNetWorth to inflate season points is rejected and clamped
    const richExisting = {
      ...baseline.verifiedState,
      balance: 1_500,
      seasonStartNetWorth: 1_200,
    };
    const seasonTamper = sanitizeAndVerifySync({
      existingState: richExisting,
      existingCoins: baseline.verifiedCoins,
      existingUpdatedAtMs: nowMs - 10_000,
      incomingState: {
        ...richExisting,
        seasonStartNetWorth: 1,
        activeSeasonNumber: 99,
      },
      incomingCoins: baseline.verifiedCoins,
      isInClan: false,
      nowMs,
    });
    expect(seasonTamper.ok).toBe(false);
    expect(seasonTamper.reason).toBe('invalid_payload_values');
    expect(seasonTamper.seasonNumber).toBe(baseline.seasonNumber);
    expect(seasonTamper.seasonPoints).toBe(300);

    // 4. Forged futures position with impossible entryPrice is rejected and stripped
    const forgedFutures = sanitizeAndVerifySync({
      existingState: baseline.verifiedState,
      existingCoins: baseline.verifiedCoins,
      existingUpdatedAtMs: nowMs - 5_000,
      incomingState: {
        ...baseline.verifiedState,
        futuresPos: {
          coinId: 'BTC',
          side: 'long',
          entryPrice: 0.01,
          margin: 50,
          leverage: 50,
          tpPct: null,
          slPct: null,
        },
      },
      incomingCoins: baseline.verifiedCoins,
      isInClan: false,
      nowMs,
    });
    expect(forgedFutures.ok).toBe(false);
    expect(forgedFutures.reason).toBe('invalid_payload_values');
    expect(forgedFutures.verifiedState.futuresPos).toBeNull();
  });

  test('legitimate Season Pass Claim All (Free + PRO 1..30 + boost Vault overflow) passes at activityDelta === 0', () => {
    const nowMs = Date.UTC(2026, 10, 30, 12, 0, 0);
    const curSeason = getSeasonClockState(nowMs).seasonNumber;
    const baseCoins = createInitialCoins();
    const existingState = {
      ...createInitialState(),
      balance: 25_000,
      seasonStartNetWorth: 100,
      activeSeasonNumber: curSeason,
      seasonBonusPoints: 0,
      stats: { tradesCount: 20, jobsDone: 10, p2pDealsCount: 2, futuresOpened: 2 },
      donate: {
        ...createInitialState().donate,
        activeBoosts: {
          boost_vip_7d: nowMs + 85 * 86_400_000,
          boost_trader_24h: nowMs + 28 * 86_400_000,
        },
        seasonPassProSeason: curSeason,
        totalStarsSpent: 500,
      },
    };

    // Player clicks "Claim All" across all 30 tiers (Free + PRO + Career Tiers unlocked by payout) with 0 new trades
    const claimRes = applyCommand(
      existingState as ReturnType<typeof createInitialState>,
      {
        type: 'claimAllSeasonPass',
        nowMs,
      },
      { coins: baseCoins }
    );
    expect(claimRes.ok).toBe(true);
    expect(claimRes.state.seasonPassClaimedFree.length).toBe(SEASON_PASS_TIERS.length);
    expect(claimRes.state.seasonPassClaimedPro.length).toBe(SEASON_PASS_TIERS.length);

    const verified = sanitizeAndVerifySync({
      existingState,
      existingCoins: baseCoins,
      existingUpdatedAtMs: nowMs - 10_000,
      incomingState: claimRes.state,
      incomingCoins: baseCoins,
      isInClan: false,
      nowMs,
    });
    expect(verified.ok).toBe(true);
    expect(verified.verifiedState.seasonPassClaimedFree).toEqual(
      SEASON_PASS_TIERS.map((t) => t.tier)
    );
    expect(verified.verifiedState.seasonPassClaimedPro).toEqual(
      SEASON_PASS_TIERS.map((t) => t.tier)
    );
  });

  test('forged seasonPassClaimedFree without earned points still triggers zero_activity_wealth_injection', () => {
    const nowMs = Date.UTC(2026, 10, 30, 12, 0, 0);
    const curSeason = getSeasonClockState(nowMs).seasonNumber;
    const baseCoins = createInitialCoins();
    const baseState = {
      ...createInitialState(),
      balance: 100,
      seasonStartNetWorth: 100,
      activeSeasonNumber: curSeason,
      seasonBonusPoints: 0,
    };

    const baseline = sanitizeAndVerifySync({
      existingState: null,
      existingCoins: null,
      existingUpdatedAtMs: null,
      incomingState: baseState,
      incomingCoins: baseCoins,
      isInClan: false,
      nowMs: nowMs - 10_000,
    });
    expect(baseline.ok).toBe(true);

    const forged = sanitizeAndVerifySync({
      existingState: baseline.verifiedState,
      existingCoins: baseline.verifiedCoins,
      existingUpdatedAtMs: nowMs - 10_000,
      incomingState: {
        ...baseline.verifiedState,
        balance: 8_000,
        seasonPassClaimedFree: SEASON_PASS_TIERS.map((t) => t.tier),
      },
      incomingCoins: baseCoins,
      isInClan: false,
      nowMs,
    });
    expect(forged.ok).toBe(false);
    expect(forged.reason).toBe('zero_activity_wealth_injection');
  });

  test('legitimate Weekly Contract + All-Complete bonus passes at activityDelta === 0 while forged bonus points fail', () => {
    const nowMs = Date.UTC(2026, 10, 30, 12, 0, 0);
    const curSeason = getSeasonClockState(nowMs).seasonNumber;
    const baseCoins = createInitialCoins();
    const existing = {
      ...createInitialState(),
      balance: 200,
      seasonStartNetWorth: 100,
      activeSeasonNumber: curSeason,
      stats: { tradesCount: 25, jobsDone: 5, p2pDealsCount: 5, futuresOpened: 0 },
      weeklyQuestKey: '2026-W49',
      claimedWeeklyTaskIds: ['wt_trades', 'wt_minigames'],
      weeklyStats: {
        tradesWeek: 25,
        jobsWeek: 5,
        minigamesWeek: 3,
        p2pWeek: 5,
      },
    };
    const baseline = sanitizeAndVerifySync({
      existingState: null,
      existingCoins: null,
      existingUpdatedAtMs: null,
      incomingState: existing,
      incomingCoins: baseCoins,
      isInClan: false,
      nowMs: nowMs - 10_000,
    });
    expect(baseline.ok).toBe(true);

    const claimWeekly = applyCommand(
      baseline.verifiedState as ReturnType<typeof createInitialState>,
      { type: 'claimWeeklyTask', taskId: 'wt_p2p', nowMs },
      { coins: baseCoins }
    );
    expect(claimWeekly.ok).toBe(true);

    const verifiedWeekly = sanitizeAndVerifySync({
      existingState: baseline.verifiedState,
      existingCoins: baseline.verifiedCoins,
      existingUpdatedAtMs: nowMs - 10_000,
      incomingState: claimWeekly.state,
      incomingCoins: baseCoins,
      isInClan: false,
      nowMs,
    });
    expect(verifiedWeekly.ok).toBe(true);
    expect(Number(verifiedWeekly.verifiedState.seasonBonusPoints)).toBe(250);

    // Raw forged seasonBonusPoints without claiming any weekly task is still blocked
    const forgedWeeklyPts = sanitizeAndVerifySync({
      existingState: baseline.verifiedState,
      existingCoins: baseline.verifiedCoins,
      existingUpdatedAtMs: nowMs - 10_000,
      incomingState: {
        ...baseline.verifiedState,
        seasonBonusPoints: 500,
      },
      incomingCoins: baseCoins,
      isInClan: false,
      nowMs,
    });
    expect(forgedWeeklyPts.ok).toBe(false);
    expect(forgedWeeklyPts.reason).toBe('invalid_payload_values');
  });

  test('new season allows claiming Tier 1 even when Tier 1 was claimed in previous season', () => {
    const s1NowMs = Date.UTC(2026, 10, 30, 12, 0, 0);
    const s2NowMs = s1NowMs + 21 * 86_400_000;
    const s1Num = getSeasonClockState(s1NowMs).seasonNumber;
    const s2Num = getSeasonClockState(s2NowMs).seasonNumber;
    expect(s2Num).toBeGreaterThan(s1Num);

    const baseCoins = createInitialCoins();
    const s1Existing = {
      ...createInitialState(),
      balance: 2_000,
      seasonStartNetWorth: 100,
      activeSeasonNumber: s1Num,
      seasonPassClaimedFree: [1, 2, 3],
      stats: { tradesCount: 10, jobsDone: 5, p2pDealsCount: 0, futuresOpened: 0 },
    };

    const rolloverIncoming = {
      ...s1Existing,
      activeSeasonNumber: s2Num,
      seasonStartNetWorth: 1_500,
      seasonBonusPoints: 0,
      seasonPassClaimedFree: [1],
      seasonPassClaimedPro: [],
      balance: 2_050, // $50 from Tier 1 free cash after rollover
    };

    const verifiedRollover = sanitizeAndVerifySync({
      existingState: s1Existing,
      existingCoins: baseCoins,
      existingUpdatedAtMs: s2NowMs - 10_000,
      incomingState: rolloverIncoming,
      incomingCoins: baseCoins,
      isInClan: false,
      nowMs: s2NowMs,
    });
    expect(verifiedRollover.ok).toBe(true);
    expect(verifiedRollover.verifiedState.seasonPassClaimedFree).toEqual([1]);
  });

  test('closing profitable futures (> $4k PnL) at capped tradeHistory & midnight daily reset pass while forged bonus points fail', () => {
    const nowMs = Date.UTC(2026, 11, 1, 0, 5, 0);
    const baseCoins = createInitialCoins();
    const btcPrice = baseCoins.find((c) => c.id === 'BTC')?.price || 50_000;

    // Capped 30-item tradeHistory from earlier trades
    const cappedHistory = Array.from({ length: 30 }, (_, idx) => ({
      id: `tr_old_${30 - idx}`,
      ts: nowMs - (idx + 1) * 60_000,
      coinId: 'BTC',
      type: 'spot_buy',
      summary: 'Bought BTC',
      pnl: 0,
    }));

    // Existing state ALREADY reflects unrealized PnL inside futuresPos before closing & midnight date rolled
    const existingWithOpenFutures = {
      ...createInitialState(),
      balance: 2_000,
      seasonStartNetWorth: 100,
      seasonBonusPoints: 100,
      dailyTournamentDate: '2026-11-30',
      dailyTournamentPnl: 0,
      dailyQuestDate: '2026-11-30',
      claimedDailyTaskIds: ['dt_1', 'dt_2', 'dt_3', 'dt_4'],
      dailyStats: {
        tradesToday: 12,
        jobsToday: 5,
        p2pDealsToday: 1,
        p2pUserOrdersToday: 0,
        minigamesToday: 1,
      },
      stats: { tradesCount: 40, jobsDone: 15, p2pDealsCount: 2, futuresOpened: 8 },
      tradeHistory: cappedHistory,
      futuresPos: {
        coinId: 'BTC',
        side: 'long',
        entryPrice: btcPrice * 0.5,
        margin: 1_500,
        leverage: 3,
        tpPct: null,
        slPct: null,
      },
    };

    // Midnight rolled ('2026-11-30' -> '2026-12-01'), futures closed (+$4,500 PnL, nwDelta ≈ 0),
    // head of capped 30-item tradeHistory shifts, seasonBonusPoints jumps +1200 legitimately
    const nextAfterCloseAndMidnight = {
      ...existingWithOpenFutures,
      balance: 8_000,
      futuresPos: null,
      dailyQuestDate: '2026-12-01',
      claimedDailyTaskIds: [],
      dailyStats: {
        tradesToday: 1,
        jobsToday: 0,
        p2pDealsToday: 0,
        p2pUserOrdersToday: 0,
        minigamesToday: 0,
      },
      dailyTournamentDate: '2026-12-01',
      dailyTournamentPnl: 4_500,
      seasonBonusPoints: 1_300,
      tradeHistory: [
        {
          id: 'tr_fut_close_big',
          ts: nowMs - 1_000,
          coinId: 'BTC',
          type: 'futures_close',
          summary: 'Closed BTC long +$4500',
          pnl: 4_500,
        },
        ...cappedHistory.slice(0, 29),
      ],
    };

    const legitClose = sanitizeAndVerifySync({
      existingState: existingWithOpenFutures,
      existingCoins: baseCoins,
      existingUpdatedAtMs: nowMs - 10_000,
      incomingState: nextAfterCloseAndMidnight,
      incomingCoins: baseCoins,
      isInClan: true,
      nowMs,
    });
    expect(legitClose.ok).toBe(true);
    expect(legitClose.verifiedState.futuresPos).toBeNull();
    expect(Number(legitClose.verifiedState.seasonBonusPoints)).toBe(1_300);

    // Forged raw seasonBonusPoints without any trade/exposure activity must still be blocked
    const idleBaseline = {
      ...createInitialState(),
      balance: 250,
      seasonStartNetWorth: 100,
      seasonBonusPoints: 0,
      stats: { tradesCount: 2, jobsDone: 1, p2pDealsCount: 0, futuresOpened: 0 },
    };
    const forgedBonus = sanitizeAndVerifySync({
      existingState: idleBaseline,
      existingCoins: baseCoins,
      existingUpdatedAtMs: nowMs - 10_000,
      incomingState: {
        ...idleBaseline,
        seasonBonusPoints: 2_000,
      },
      incomingCoins: baseCoins,
      isInClan: false,
      nowMs,
    });
    expect(forgedBonus.ok).toBe(false);
    expect(forgedBonus.reason).toBe('invalid_payload_values');
  });

  test('buying housing/car with cash while holding crypto that pumps between syncs does not trigger unearned_asset_injection', () => {
    const nowMs = Date.UTC(2026, 11, 2, 12, 0, 0);
    const prevCoins = createInitialCoins();
    const btcBase = prevCoins.find((c) => c.id === 'BTC')!.price;
    const pumpedCoins = prevCoins.map((c) =>
      c.id === 'BTC' ? { ...c, price: Number((btcBase * 1.15).toFixed(2)), prevPrice: btcBase } : c
    );

    const existingState = {
      ...createInitialState(),
      balance: 5_000,
      housingId: 'home_box',
      holdings: {
        ...createInitialState().holdings,
        BTC: 0.5, // ~$25k+ spot exposure
      },
    };
    const nextState = {
      ...existingState,
      balance: 1_800, // spent $3,200 cash on loft
      housingId: 'home_loft',
    };

    const res = sanitizeAndVerifySync({
      existingState,
      existingCoins: prevCoins,
      existingUpdatedAtMs: nowMs - 8_000,
      incomingState: nextState,
      incomingCoins: pumpedCoins,
      isInClan: false,
      nowMs,
    });
    expect(res.ok).toBe(true);
    expect(res.verifiedState.housingId).toBe('home_loft');
  });

  test('activating Boost Vault ticket with mild mobile device clock skew passes cleanly without unauthorized_stars_tamper', () => {
    const nowMs = Date.UTC(2026, 11, 2, 12, 0, 0);
    const baseCoins = createInitialCoins();
    const existingState = {
      ...createInitialState(),
      boostVault: {
        energyPool: 0,
        antistressPool: 0,
        tickets: { ticket_focus_24h: 1 },
        dailyUsedDate: '2026-12-02',
        dailyEnergyUsed: 0,
        dailyStressUsed: 0,
      },
      donate: {
        ...createInitialState().donate,
        activeBoosts: {},
      },
    };

    // Device clock is 3 minutes ahead of server UTC when activating 24h ticket
    const skew3Min = sanitizeAndVerifySync({
      existingState,
      existingCoins: baseCoins,
      existingUpdatedAtMs: nowMs - 5_000,
      incomingState: {
        ...existingState,
        boostVault: { ...existingState.boostVault, tickets: {} },
        donate: {
          ...existingState.donate,
          activeBoosts: { boost_focus_24h: nowMs + 24 * 3_600_000 + 3 * 60_000 },
        },
      },
      incomingCoins: baseCoins,
      isInClan: false,
      nowMs,
    });
    expect(skew3Min.ok).toBe(true);

    // Device clock is 10 minutes ahead -> clamped cleanly without striking
    const skew10Min = sanitizeAndVerifySync({
      existingState,
      existingCoins: baseCoins,
      existingUpdatedAtMs: nowMs - 5_000,
      incomingState: {
        ...existingState,
        boostVault: { ...existingState.boostVault, tickets: {} },
        donate: {
          ...existingState.donate,
          activeBoosts: { boost_focus_24h: nowMs + 24 * 3_600_000 + 10 * 60_000 },
        },
      },
      incomingCoins: baseCoins,
      isInClan: false,
      nowMs,
    });
    expect(skew10Min.ok).toBe(true);
    const clampedExp = Number(
      ((skew10Min.verifiedState.donate as Record<string, unknown>).activeBoosts as Record<string, number>)
        .boost_focus_24h
    );
    expect(clampedExp).toBeLessThanOrEqual(nowMs + 24 * 3_600_000 + 5 * 60_000);
  });

  test('server-verified referral invitee claim, milestone claim (with vault energy), and invitee welcome bonus pass and persist while forged invitees are stripped', () => {
    const nowMs = Date.UTC(2026, 11, 2, 12, 0, 0);
    const baseCoins = createInitialCoins();
    const baseState = {
      ...createInitialState(),
      balance: 300,
      seasonBonusPoints: 0,
      referral: {
        ...createInitialState().referral,
        myCode: 'CB-ABCDEF',
        referredByCode: 'CB-INVITE',
        inviteeBonusClaimed: false,
        invitees: [],
        claimedMilestoneIds: [],
      },
    };

    const incomingWithClaims = {
      ...baseState,
      balance: 300 + 45 + 50 + 35, // friend ($45) + ref_m1 ($50) + invitee welcome ($35)
      seasonBonusPoints: 30, // friend (+30 pts)
      boostVault: {
        ...baseState.boostVault,
        energyPool: 15, // ref_m1 deposits +15 energy into Boost Vault
      },
      referral: {
        ...baseState.referral,
        inviteeBonusClaimed: true,
        invitees: [
          { id: 'tg_777001', nick: 'Friend1', avatar: '😎', joinedAtMs: nowMs - 86_400_000, tradesCount: 5, day: 3, netWorth: 400, qualified: true, rewardClaimed: true },
          { id: 'tg_999999', nick: 'FakeBot', avatar: '🤖', joinedAtMs: nowMs, tradesCount: 99, day: 99, netWorth: 9999, qualified: true, rewardClaimed: true },
        ],
        claimedMilestoneIds: ['ref_m1', 'ref_m10'], // ref_m10 should NOT be allowed (only 1 qualified)
      },
    };

    const verified = sanitizeAndVerifySync({
      existingState: baseState,
      existingCoins: baseCoins,
      existingUpdatedAtMs: nowMs - 10_000,
      incomingState: incomingWithClaims,
      incomingCoins: baseCoins,
      isInClan: false,
      serverReferralCode: 'CB-ABCDEF',
      serverReferralData: {
        inviteeIds: ['tg_777001'],
        qualifiedInviteeIds: ['tg_777001'],
        claimedInviteeIds: [],
        boundReferralCode: 'CB-INVITE',
      },
      nowMs,
    });

    expect(verified.ok).toBe(true);
    expect(verified.newlyClaimedInviteeUserIds).toEqual([777001]);
    const refOut = verified.verifiedState.referral as Record<string, unknown>;
    expect(refOut.inviteeBonusClaimed).toBe(true);
    expect(refOut.claimedMilestoneIds).toEqual(['ref_m1']);
    expect(refOut.totalClaimedInvitees).toBe(1);
    const inviteesOut = refOut.invitees as Array<Record<string, unknown>>;
    expect(inviteesOut.length).toBe(1);
    expect(inviteesOut[0].id).toBe('tg_777001');
    expect(inviteesOut[0].rewardClaimed).toBe(true);
    expect((verified.verifiedState.boostVault as Record<string, unknown>).energyPool).toBe(15);
    expect(verified.verifiedState.seasonBonusPoints).toBe(30);
  });

  test('buildBundle and buildSyncPayload strip transient chatMessages and clanChatMessages to stay compact', () => {
    const coins = createInitialCoins();
    const noisyState = {
      ...createInitialState(),
      chatMessages: Array.from({ length: 40 }, (_, i) => ({
        id: `m_${i}`,
        sender: 'User',
        avatar: '😎',
        text: 'A'.repeat(200),
        time: '12:00',
      })),
      clanChatMessages: Array.from({ length: 40 }, (_, i) => ({
        id: `cm_${i}`,
        sender: 'ClanMate',
        avatar: '🔥',
        text: 'B'.repeat(200),
        time: '12:00',
      })),
    };
    const bundle = buildBundle(noisyState, coins);
    expect(bundle.state.chatMessages).toEqual([]);
    expect(bundle.state.clanChatMessages).toEqual([]);
    const parsed = parseSave(JSON.stringify(bundle));
    expect(parsed.status).toBe('ok');

    const syncPayload = buildSyncPayload(noisyState, coins);
    expect(syncPayload.state.chatMessages).toEqual([]);
    expect(syncPayload.state.clanChatMessages).toEqual([]);
  });

  test('admin accounts are completely exempt from anti-cheat rejections and retain admin-unlocked avatars, cosmetics, and frames', () => {
    const nowMs = Date.UTC(2026, 11, 13, 12, 0, 0);
    const coins = createInitialCoins();
    const existing = {
      ...createInitialState(),
      balance: 250,
      seasonStartNetWorth: 100,
      unlockedAvatars: [],
      unlockedCosmetics: ['cos_default', 'cos_bronze'],
      unlockedMessageFrames: ['msg_default'],
    };
    const adminIncoming = {
      ...existing,
      balance: 250_000,
      seasonBonusPoints: 8_500,
      avatar: '👑',
      unlockedAvatars: ['👑'],
      unlockedCosmetics: ['cos_default', 'cos_bronze', 'cos_star_satoshi'],
      equippedCosmeticId: 'cos_star_satoshi',
      unlockedMessageFrames: ['msg_default', 'msg_star_satoshi'],
      equippedMessageFrameId: 'msg_star_satoshi',
    };

    const res = sanitizeAndVerifySync({
      existingState: existing,
      existingCoins: coins,
      existingUpdatedAtMs: nowMs - 5_000,
      incomingState: adminIncoming,
      incomingCoins: coins,
      isInClan: false,
      nowMs,
      isAdmin: true,
    });
    expect(res.ok).toBe(true);
    expect(res.reason).toBeUndefined();
    expect(res.balance).toBe(250_000);
    expect(res.verifiedState.unlockedCosmetics).toContain('cos_star_satoshi');
    expect(res.verifiedState.equippedCosmeticId).toBe('cos_star_satoshi');
    expect(res.verifiedState.unlockedMessageFrames).toContain('msg_star_satoshi');
    expect(res.verifiedState.equippedMessageFrameId).toBe('msg_star_satoshi');
  });

  test('strips forged unpaid sticker packs and flags unauthorized_stars_tamper while preserving server-owned packs', () => {
    const nowMs = Date.UTC(2026, 11, 13, 12, 0, 0);
    const coins = createInitialCoins();
    const existing = {
      ...createInitialState(),
      unlockedStickerPacks: ['pack_crypto_starter', 'pack_degen_memes'],
    };
    const forgedIncoming = {
      ...existing,
      unlockedStickerPacks: ['pack_crypto_starter', 'pack_degen_memes', 'pack_cyber_legends'],
    };

    const res = sanitizeAndVerifySync({
      existingState: existing,
      existingCoins: coins,
      existingUpdatedAtMs: nowMs - 10_000,
      incomingState: forgedIncoming,
      incomingCoins: coins,
      isInClan: false,
      nowMs,
      isAdmin: false,
    });
    expect(res.ok).toBe(false);
    expect(res.reason).toBe('unauthorized_stars_tamper');
    expect(res.verifiedState.unlockedStickerPacks).toContain('pack_crypto_starter');
    expect(res.verifiedState.unlockedStickerPacks).toContain('pack_degen_memes');
    expect(res.verifiedState.unlockedStickerPacks).not.toContain('pack_cyber_legends');
  });

  test('strips forged unpaid nickname styles and flags unauthorized_stars_tamper while preserving server-owned styles', () => {
    const nowMs = Date.UTC(2026, 11, 13, 12, 0, 0);
    const coins = createInitialCoins();
    const existing = {
      ...createInitialState(),
      unlockedNameStyles: ['name_default', 'name_gold_shimmer'],
      equippedNameStyleId: 'name_gold_shimmer',
    };
    const forgedIncoming = {
      ...existing,
      unlockedNameStyles: ['name_default', 'name_gold_shimmer', 'name_satoshi_royal'],
      equippedNameStyleId: 'name_satoshi_royal',
    };

    const res = sanitizeAndVerifySync({
      existingState: existing,
      existingCoins: coins,
      existingUpdatedAtMs: nowMs - 10_000,
      incomingState: forgedIncoming,
      incomingCoins: coins,
      isInClan: false,
      nowMs,
      isAdmin: false,
    });
    expect(res.ok).toBe(false);
    expect(res.reason).toBe('unauthorized_stars_tamper');
    expect(res.verifiedState.unlockedNameStyles).toContain('name_default');
    expect(res.verifiedState.unlockedNameStyles).toContain('name_gold_shimmer');
    expect(res.verifiedState.unlockedNameStyles).not.toContain('name_satoshi_royal');
    expect(res.verifiedState.equippedNameStyleId).toBe('name_default');
  });

  test('computeSnapshotLeaderboardMetrics computes live net worth, season points, and resets stale past-season points to 0', () => {
    const s2NowMs = Date.UTC(2026, 11, 13, 12, 0, 0); // Season #2
    const coins = [
      { id: 'BTC', price: 60_000 },
      { id: 'ETH', price: 3_000 },
    ];
    const currentSeasonState = {
      ...createInitialState(),
      balance: 304.58,
      debt: 0,
      holdings: { BTC: 0.01 }, // $600
      activeSeasonNumber: 2,
      seasonStartNetWorth: 862.58,
      seasonP2pProfit: 0,
      seasonBonusPoints: 0,
      avatar: '👻',
    };
    const m = computeSnapshotLeaderboardMetrics(currentSeasonState, coins, s2NowMs);
    expect(m.balance).toBe(304.58);
    expect(m.netWorth).toBe(904.58);
    expect(m.seasonNumber).toBe(2);
    expect(m.seasonPoints).toBe(42);
    expect(m.leagueId).toBe('league_bronze');
    expect(m.avatar).toBe('👻');

    // Past season save (Season #1 while server is in Season #2) should report 0 season points
    const staleSeasonState = {
      ...currentSeasonState,
      activeSeasonNumber: 1,
      seasonBonusPoints: 500,
    };
    const staleMetrics = computeSnapshotLeaderboardMetrics(staleSeasonState, coins, s2NowMs);
    expect(staleMetrics.seasonNumber).toBe(2);
    expect(staleMetrics.seasonPoints).toBe(0);
    expect(staleMetrics.netWorth).toBe(904.58);
  });

  test('blocks date/week-flip farming of daily/weekly quests, login streaks, and Boost Vault energy', () => {
    const nowMs = Date.UTC(2026, 11, 15, 12, 0, 0);
    const coins = createInitialCoins();
    const existing = {
      ...createInitialState(),
      balance: 500,
      seasonStartNetWorth: 100,
      seasonBonusPoints: 200,
      dailyQuestDate: '2026-12-15',
      claimedDailyTaskIds: ['dt_trades', 'dt_job', 'dt_p2p', 'dt_minigame'],
      weeklyQuestKey: 'W-2026-12-14',
      claimedWeeklyTaskIds: ['wt_trades', 'wt_minigames', 'wt_p2p'],
      lastStreakClaimDate: '2026-12-15',
      loginStreak: 5,
      boostVault: {
        energyPool: 0,
        antistressPool: 0,
        tickets: {},
        dailyUsedDate: '2026-12-15',
        dailyEnergyUsed: 0,
        dailyStressUsed: 0,
      },
    };

    // Attacker attempts backward date/week flip to re-claim weekly cash, season points, and vault energy
    const backwardFlip = sanitizeAndVerifySync({
      existingState: existing,
      existingCoins: coins,
      existingUpdatedAtMs: nowMs - 10_000,
      incomingState: {
        ...existing,
        dailyQuestDate: '2026-12-14',
        weeklyQuestKey: 'W-2026-12-07',
        lastStreakClaimDate: '2026-12-14',
        balance: 500 + 2_000,
        seasonBonusPoints: 200 + 500,
        boostVault: {
          ...existing.boostVault,
          energyPool: 80,
        },
      },
      incomingCoins: coins,
      isInClan: false,
      nowMs,
    });
    expect(backwardFlip.ok).toBe(false);
    expect(backwardFlip.verifiedState.dailyQuestDate).toBe('2026-12-15');
    expect(backwardFlip.verifiedState.weeklyQuestKey).toBe('W-2026-12-14');
    expect(backwardFlip.verifiedState.lastStreakClaimDate).toBe('2026-12-15');
    expect((backwardFlip.verifiedState.boostVault as { energyPool: number }).energyPool).toBeLessThanOrEqual(25);
    expect(Number(backwardFlip.verifiedState.seasonBonusPoints)).toBe(200);

    // Attacker attempts future-date jump (+10 days) to bypass monotonic check
    const futureFlip = sanitizeAndVerifySync({
      existingState: existing,
      existingCoins: coins,
      existingUpdatedAtMs: nowMs - 10_000,
      incomingState: {
        ...existing,
        dailyQuestDate: '2026-12-25',
        weeklyQuestKey: 'W-2026-12-28',
        lastStreakClaimDate: '2026-12-25',
        seasonBonusPoints: 200 + 400,
      },
      incomingCoins: coins,
      isInClan: false,
      nowMs,
    });
    expect(futureFlip.ok).toBe(false);
    expect(futureFlip.verifiedState.dailyQuestDate).toBe('2026-12-15');
    expect(futureFlip.verifiedState.weeklyQuestKey).toBe('W-2026-12-14');
    expect(futureFlip.verifiedState.lastStreakClaimDate).toBe('2026-12-15');
  });

  test('blocks uncapped seasonBonusPoints forgery on first-ever sync', () => {
    const nowMs = Date.UTC(2026, 11, 15, 12, 0, 0);
    const coins = createInitialCoins();
    const forgedFirstSync = sanitizeAndVerifySync({
      existingState: null,
      existingCoins: null,
      existingUpdatedAtMs: null,
      incomingState: {
        ...createInitialState(),
        balance: 200,
        seasonStartNetWorth: 100,
        seasonBonusPoints: 100_000,
      },
      incomingCoins: coins,
      isInClan: false,
      nowMs,
    });
    expect(forgedFirstSync.ok).toBe(false);
    expect(forgedFirstSync.reason).toBe('invalid_payload_values');
    expect(Number(forgedFirstSync.verifiedState.seasonBonusPoints)).toBe(0);
  });

  test('strips and flags spot/P2P orders with invalid lockedCoinQty', () => {
    const nowMs = Date.UTC(2026, 11, 15, 12, 0, 0);
    const coins = createInitialCoins();
    const btcPrice = coins.find((c) => c.id === 'BTC')?.price || 50_000;
    const badOrders = sanitizeAndVerifySync({
      existingState: null,
      existingCoins: null,
      existingUpdatedAtMs: null,
      incomingState: {
        ...createInitialState(),
        spotLimitOrders: [
          {
            id: 'ord_bad_1',
            coinId: 'BTC',
            side: 'sell',
            qty: 0.01,
            targetPrice: btcPrice * 1.1,
            lockedUsd: 0,
            lockedCoinQty: -5,
          },
        ],
        userP2pOrders: [
          {
            id: 'p2p_bad_1',
            qty: 1,
            usdAmount: 100,
            lockedUsd: 0,
            lockedCoinQty: Number.POSITIVE_INFINITY,
          },
        ],
      },
      incomingCoins: coins,
      isInClan: false,
      nowMs,
    });
    expect(badOrders.ok).toBe(false);
    expect(badOrders.reason).toBe('invalid_payload_values');
    expect(badOrders.verifiedState.spotLimitOrders).toEqual([]);
    expect(badOrders.verifiedState.userP2pOrders).toEqual([]);
  });

  test('blocks forged boostVault.liquidationShields while allowing legitimate Trading Challenge shield claims', () => {
    const nowMs = Date.UTC(2026, 11, 20, 12, 0, 0);
    const coins = createInitialCoins();
    const win = getTradingChallengeWindow(nowMs);
    const existing = {
      ...createInitialState(),
      balance: 300,
      stats: { ...createInitialState().stats, tradesCount: 2 },
      boostVault: {
        energyPool: 0,
        antistressPool: 0,
        tickets: {},
        liquidationShields: 0,
        dailyUsedDate: '2026-12-20',
        dailyEnergyUsed: 0,
        dailyStressUsed: 0,
      },
    };

    // 1. Direct forgery of liquidationShields without pass/sprint claim -> flagged & clamped to 0
    const forgedShields = sanitizeAndVerifySync({
      existingState: existing,
      existingCoins: coins,
      existingUpdatedAtMs: nowMs - 10_000,
      incomingState: {
        ...existing,
        boostVault: { ...existing.boostVault, liquidationShields: 5 },
      },
      incomingCoins: coins,
      isInClan: false,
      nowMs,
    });
    expect(forgedShields.ok).toBe(false);
    expect(forgedShields.reason).toBe('invalid_payload_values');
    expect((forgedShields.verifiedState.boostVault as { liquidationShields: number }).liquidationShields).toBe(0);

    // 2. Forged tradingChallenge claim with zero trade increase -> flagged & clamped
    const forgedSprint = sanitizeAndVerifySync({
      existingState: existing,
      existingCoins: coins,
      existingUpdatedAtMs: nowMs - 10_000,
      incomingState: {
        ...existing,
        tradingChallenge: {
          slotId: win.slotId,
          coinId: win.coinId,
          startedAtMs: nowMs - 60_000,
          startNetWorth: 300,
          targetRoiPct: win.targetRoiPct,
          tradesOnCoin: 1,
          bestRoiPct: 5,
          claimed: true,
        },
        boostVault: { ...existing.boostVault, liquidationShields: 1 },
      },
      incomingCoins: coins,
      isInClan: false,
      nowMs,
    });
    expect(forgedSprint.ok).toBe(false);
    expect((forgedSprint.verifiedState.boostVault as { liquidationShields: number }).liquidationShields).toBe(0);

    // 3. Legitimate tradingChallenge claim with trade activity passes cleanly and keeps +1 shield
    const reward = getTradingChallengeReward(existing.housingId);
    const legitSprint = sanitizeAndVerifySync({
      existingState: existing,
      existingCoins: coins,
      existingUpdatedAtMs: nowMs - 10_000,
      incomingState: {
        ...existing,
        balance: 300 + reward.cash,
        seasonBonusPoints: reward.seasonPts,
        stats: { ...existing.stats, tradesCount: 3 },
        tradingChallenge: {
          slotId: win.slotId,
          coinId: win.coinId,
          startedAtMs: nowMs - 60_000,
          startNetWorth: 300,
          targetRoiPct: win.targetRoiPct,
          tradesOnCoin: 1,
          bestRoiPct: win.targetRoiPct + 1,
          claimed: true,
        },
        boostVault: {
          ...existing.boostVault,
          energyPool: reward.vaultEnergy,
          liquidationShields: reward.liquidationShields,
        },
      },
      incomingCoins: coins,
      isInClan: false,
      nowMs,
    });
    expect(legitSprint.ok).toBe(true);
    expect((legitSprint.verifiedState.boostVault as { liquidationShields: number }).liquidationShields).toBe(1);
    expect((legitSprint.verifiedState.boostVault as { energyPool: number }).energyPool).toBe(reward.vaultEnergy);
  });

  test('blocks forged unpaid Premium Stars UI themes while allowing legitimate free, cash, and owned Stars themes', () => {
    const nowMs = Date.UTC(2026, 11, 20, 12, 0, 0);
    const coins = createInitialCoins();
    const existing = {
      ...createInitialState(),
      balance: 2000,
      unlockedUiThemes: ['theme_midnight', 'theme_amoled', 'theme_graphite', 'theme_matrix'],
      equippedUiThemeId: 'theme_midnight',
    };

    // Forged unpaid Stars theme must be stripped and flagged
    const forged = sanitizeAndVerifySync({
      existingState: existing,
      existingCoins: coins,
      existingUpdatedAtMs: nowMs - 5_000,
      incomingState: {
        ...existing,
        unlockedUiThemes: ['theme_midnight', 'theme_amoled', 'theme_graphite', 'theme_matrix', 'theme_satoshi_obsidian'],
        equippedUiThemeId: 'theme_satoshi_obsidian',
      },
      incomingCoins: coins,
      isInClan: false,
      nowMs,
    });
    expect(forged.ok).toBe(false);
    expect(forged.reason).toBe('unauthorized_stars_tamper');
    expect(forged.verifiedState.unlockedUiThemes).not.toContain('theme_satoshi_obsidian');
    expect(forged.verifiedState.unlockedUiThemes).toContain('theme_matrix');
    expect(forged.verifiedState.equippedUiThemeId).toBe('theme_midnight');

    // Legitimate cash theme + already-owned Stars theme pass cleanly
    const legit = sanitizeAndVerifySync({
      existingState: existing,
      existingCoins: coins,
      existingUpdatedAtMs: nowMs - 5_000,
      incomingState: {
        ...existing,
        balance: 1650,
        unlockedUiThemes: ['theme_midnight', 'theme_amoled', 'theme_graphite', 'theme_forest', 'theme_matrix'],
        equippedUiThemeId: 'theme_forest',
      },
      incomingCoins: coins,
      isInClan: false,
      nowMs,
    });
    expect(legit.ok).toBe(true);
    expect(legit.verifiedState.unlockedUiThemes).toContain('theme_forest');
    expect(legit.verifiedState.unlockedUiThemes).toContain('theme_matrix');
    expect(legit.verifiedState.equippedUiThemeId).toBe('theme_forest');
  });

  test('preserves valid limit orders with null entryPrice, clamps skewed createdAtMs, and refunds lockedUsd if admin submits out-of-bounds order', () => {
    const nowMs = Date.UTC(2026, 11, 22, 12, 0, 0);
    const coins = createInitialCoins();
    const btcPrice = coins.find((c) => c.id === 'BTC')!.price;

    const existing = {
      ...createInitialState(),
      balance: 20_000,
      spotLimitOrders: [],
    };

    // 1) Valid BTC buy limit with entryPrice: null (JSON roundtrip) + skewed future createdAtMs
    const lockedUsd = btcPrice * 0.1 * 1.005;
    const validNullEntry = sanitizeAndVerifySync({
      existingState: existing,
      existingCoins: coins,
      existingUpdatedAtMs: nowMs - 5_000,
      incomingState: {
        ...existing,
        balance: existing.balance - lockedUsd,
        spotLimitOrders: [
          {
            id: 'ord_btc_null_entry',
            side: 'buy',
            coinId: 'BTC',
            qty: 0.1,
            targetPrice: btcPrice * 0.9,
            lockedUsd,
            lockedCoinQty: 0,
            entryPrice: null,
            createdAtMs: nowMs + 600_000, // 10 min ahead client clock
          },
        ],
      },
      incomingCoins: coins,
      isInClan: false,
      nowMs,
    });
    expect(validNullEntry.ok).toBe(true);
    const keptOrders = validNullEntry.verifiedState.spotLimitOrders as Array<Record<string, any>>;
    expect(keptOrders.length).toBe(1);
    expect(keptOrders[0].id).toBe('ord_btc_null_entry');
    expect(keptOrders[0].lockedUsd).toBeCloseTo(lockedUsd, 4);
    expect(keptOrders[0].createdAtMs).toBeLessThanOrEqual(nowMs);
    expect(keptOrders[0].createdAtMs).toBeGreaterThanOrEqual(nowMs - 120_000);

    // 2) If an admin submits an out-of-bounds limit order with frozen lockedUsd, anti-cheat drops it AND refunds lockedUsd instead of burning it
    const adminDrop = sanitizeAndVerifySync({
      existingState: existing,
      existingCoins: coins,
      existingUpdatedAtMs: nowMs - 5_000,
      incomingState: {
        ...existing,
        balance: existing.balance - 5_000,
        spotLimitOrders: [
          {
            id: 'ord_btc_oob_admin',
            side: 'buy',
            coinId: 'BTC',
            qty: 0.1,
            targetPrice: 1, // out of [floor*0.1, ceiling*10] bounds for BTC
            lockedUsd: 5_000,
            lockedCoinQty: 0,
            createdAtMs: nowMs - 1_000,
          },
        ],
      },
      incomingCoins: coins,
      isInClan: false,
      isAdmin: true,
      nowMs,
    });
    expect(adminDrop.ok).toBe(true);
    expect((adminDrop.verifiedState.spotLimitOrders as unknown[]).length).toBe(0);
    expect(Number(adminDrop.verifiedState.balance)).toBeCloseTo(existing.balance, 2);
  });
});

