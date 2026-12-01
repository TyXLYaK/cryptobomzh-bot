import { afterEach, describe, expect, test } from 'bun:test';
import {
  ANTI_CHEAT_BAN_THRESHOLD,
  sanitizeAndVerifySync,
} from '../src/core/antiCheat';
import { applyCommand } from '../src/core/commands';
import { SAVE_VERSION, hydrateState, loadGame, parseSave, serializeSave } from '../src/core/save';
import { STORAGE_KEY } from '../src/data/gameData';
import { createInitialCoins, createInitialState } from '../src/utils/gameEngine';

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
    expect(parsed.bundle?.state.seenFeatureTutorials).toContain('copy');

    const hydrated = hydrateState(parsed.bundle);
    expect(hydrated.state.balance).toBe(540);
  });
});

describe('casino bet-swap exploit blocking', () => {
  test('blocks swapping bet between start and settle on slots, dice, and wheel', () => {
    const coins = createInitialCoins();
    const base = { ...createInitialState(), balance: 500 };

    // Slots: start with $10, attempt settle with $100 -> rejected
    const slotStarted = applyCommand(base, { type: 'slotsStart', bet: 10 }, { coins });
    expect(slotStarted.ok).toBe(true);
    expect(slotStarted.state.bet).toBe(10);
    const slotSwap = applyCommand(slotStarted.state, { type: 'slotsSettle', bet: 100, mult: 5 }, { coins });
    expect(slotSwap.ok).toBe(false);

    // Dice: start with $10, attempt settle with $100 -> rejected
    const diceStarted = applyCommand(
      base,
      { type: 'diceStart', bet: 10, faces: [1] },
      { coins, rng: { next: () => 0.0, cursor: () => 1 } }
    );
    expect(diceStarted.ok).toBe(true);
    expect(diceStarted.state.bet).toBe(10);
    const diceSwap = applyCommand(
      diceStarted.state,
      { type: 'diceSettle', bet: 100, mult: diceStarted.dice!.mult },
      { coins }
    );
    expect(diceSwap.ok).toBe(false);

    // Wheel: start with $10, attempt settle with $100 -> rejected
    const wheelStarted = applyCommand(
      base,
      { type: 'wheelStart', bet: 10, sector: 'moon' },
      { coins, rng: { next: () => 0.0, cursor: () => 1 } }
    );
    expect(wheelStarted.ok).toBe(true);
    expect(wheelStarted.state.bet).toBe(10);
    const wheelSwap = applyCommand(
      wheelStarted.state,
      { type: 'wheelSettle', bet: 100, mult: wheelStarted.wheel!.mult },
      { coins }
    );
    expect(wheelSwap.ok).toBe(false);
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
});
