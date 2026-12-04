import { describe, expect, test } from 'bun:test';
import { evaluateAchievements } from '../src/core/achievements';
import { applyCommand } from '../src/core/commands';
import {
  BALANCE,
  calcDiceMultiplier,
  calcMinesMultiplier,
  WHEEL_SEGMENTS,
} from '../src/core/balance';
import {
  ADMIN_ALL_COSMETIC_IDS,
  ADMIN_ALL_UPGRADE_IDS,
  ADMIN_PREMIUM_AVATAR_IDS,
  applyAdminGrantToSnapshot,
  parseAdminUserIds,
} from '../src/core/admin';
import { DONATE_CONFIG, PREMIUM_AVATARS } from '../src/core/donate';
import {
  buildCopyTraderFromLeaderRow,
  computeCopySessionState,
} from '../src/core/copytrade';
import { getListingRoundOutcome } from '../src/core/listing';
import { REFERRAL_CONFIG } from '../src/core/referral';
import { hydrateState, parseSave, serializeSave } from '../src/core/save';
import { FEATURE_UNLOCK_ORDER, getUnlockedFeatures } from '../src/core/unlocks';
import {
  AVATARS,
  CLAN_ICONS,
  CLAN_LEVELS,
  CLAN_MAX_RESEARCH_NODES,
  CLAN_RESEARCH_BRANCHES,
  CLAN_ROLES,
  CLAN_ROLE_ICON_CHOICES,
  CLAN_ROLE_LIMITS,
  CLAN_UPGRADES,
  CONTEXT_TOURS,
  getClanMaxMembers,
  LEAGUES,
  MESSAGE_FRAMES,
  SYNDICATES,
  TUTORIAL_CONTENT,
  TUTORIAL_STEPS,
} from '../src/data/gameData';
import {
  canWorkSideJob,
  createCrashRound,
  createInitialCoins,
  createInitialState,
  getClanRoleIcon,
  getClanRoleLabel,
  getGrossAssets,
  getNetWorth,
  getShopBonuses,
  getSpotFeeRate,
  hasClan,
  stepCrashRound,
} from '../src/utils/gameEngine';

describe('crash round integrity & zero-leak', () => {
  test('never leaks remaining flight time or progress during flying phase', () => {
    const startMs = 1_700_000_000_000;
    const round = createCrashRound(42, startMs);
    const flyingStart = stepCrashRound(round, startMs + 5_000);
    expect(flyingStart.phase).toBe('flying');
    expect(flyingStart.secLeft).toBe(0);
    expect(flyingStart.progress).toBe(0);

    const midFly = stepCrashRound(flyingStart, flyingStart.phaseStartMs + Math.floor(round.flightMs / 2));
    if (midFly.phase === 'flying') {
      expect(midFly.secLeft).toBe(0);
      expect(midFly.progress).toBe(0);
      expect(midFly.flightElapsedMs).toBeGreaterThan(0);
      expect(midFly.multiplier).toBeGreaterThanOrEqual(1.0);
      expect(midFly.multiplier).toBeLessThanOrEqual(round.crashPoint);
    }

    const crashed = stepCrashRound(flyingStart, flyingStart.phaseStartMs + round.flightMs + 10);
    expect(crashed.phase).toBe('crashed');
    expect(crashed.multiplier).toBe(round.crashPoint);
  });
});

describe('gross assets & anti-hiding invariants', () => {
  test('locking cash in limit orders or P2P orders cannot hide wealth to farm side jobs', () => {
    const coins = createInitialCoins();
    const base = { ...createInitialState(), balance: 1200, selectedCoin: 'SOL' as const };
    const beforeAssets = getGrossAssets(base, coins);
    expect(canWorkSideJob(base, coins)).toBe(false);

    // Park $1,000 in a far-away buy limit order
    const solPrice = coins.find((c) => c.id === 'SOL')!.price;
    const targetPrice = Number((solPrice * 0.5).toFixed(2));
    const qty = Number((900 / targetPrice).toFixed(4));
    const placed = applyCommand(
      base,
      { type: 'createLimitOrder', side: 'buy', qty, targetPrice, nowMs: 1_700_000_000_000 },
      { coins }
    );
    expect(placed.ok).toBe(true);
    expect(placed.state.balance).toBeLessThan(350);
    expect(getGrossAssets(placed.state, coins)).toBeCloseTo(beforeAssets, 1);
    expect(getNetWorth(placed.state, coins)).toBeCloseTo(beforeAssets, 1);
    expect(canWorkSideJob(placed.state, coins)).toBe(false);

    // Cancelling refunds locked cash cleanly
    const orderId = placed.state.spotLimitOrders[0].id;
    const cancelled = applyCommand(placed.state, { type: 'cancelLimitOrder', orderId }, { coins });
    expect(cancelled.ok).toBe(true);
    expect(cancelled.state.balance).toBeCloseTo(base.balance, 2);
  });
});

describe('spot, limit, futures & casino anti-abuse', () => {
  test('dust spot sells cannot farm daily trades or clan XP', () => {
    const coins = createInitialCoins();
    const state = {
      ...createInitialState(),
      syndicateId: 'syn_custom',
      customSyndicate: { tag: 'TEST', name: 'Test Clan', icon: '🚀', isFounder: true },
      selectedCoin: 'TON' as const,
      holdings: { ...createInitialState().holdings, TON: 1 },
      clanXp: 60,
    };

    const dustSell = applyCommand(
      state,
      { type: 'spotTrade', side: 'sell', qty: 0.001, nowMs: 1_700_000_000_000 },
      { coins }
    );
    expect(dustSell.ok).toBe(true);
    expect(dustSell.state.dailyStats.tradesToday).toBe(0);
    expect(dustSell.state.stats.tradesCount).toBe(0);
    expect(dustSell.state.clanXp).toBe(60);

    // Real sell (>= $1) counts properly
    const realSell = applyCommand(
      dustSell.state,
      { type: 'spotTrade', side: 'sell', qty: 0.5, nowMs: 1_700_000_001_000 },
      { coins }
    );
    expect(realSell.ok).toBe(true);
    expect(realSell.state.dailyStats.tradesToday).toBe(1);
    expect(realSell.state.stats.tradesCount).toBe(1);
    expect(realSell.state.clanXp).toBeGreaterThan(60);
  });

  test('buy limit order locks fee-inclusive USD and rejects dust orders', () => {
    const coins = createInitialCoins();
    const state = { ...createInitialState(), balance: 500, selectedCoin: 'TON' as const };
    const feeRate = getSpotFeeRate(state);

    const dust = applyCommand(
      state,
      { type: 'createLimitOrder', side: 'buy', qty: 0.0001, targetPrice: 1, nowMs: 1_700_000_000_000 },
      { coins }
    );
    expect(dust.ok).toBe(false);

    const placed = applyCommand(
      state,
      { type: 'createLimitOrder', side: 'buy', qty: 10, targetPrice: 6, nowMs: 1_700_000_000_000 },
      { coins }
    );
    expect(placed.ok).toBe(true);
    const expectedLock = Number((60 * (1 + feeRate)).toFixed(2));
    expect(placed.state.spotLimitOrders[0].lockedUsd).toBe(expectedLock);
  });

  test('futures rejects invalid TP/SL and blocks zero-PnL XP/task farming', () => {
    const coins = createInitialCoins();
    const state = {
      ...createInitialState(),
      syndicateId: 'syn_custom',
      customSyndicate: { tag: 'TEST', name: 'Test Clan', icon: '🚀', isFounder: true },
      balance: 500,
      selectedCoin: 'BTC' as const,
      leverage: 10,
      clanXp: 50,
    };

    const badTp = applyCommand(
      state,
      { type: 'openFutures', side: 'long', margin: 50, tpPct: -10, slPct: null },
      { coins }
    );
    expect(badTp.ok).toBe(false);

    const badSl = applyCommand(
      state,
      { type: 'openFutures', side: 'long', margin: 50, tpPct: null, slPct: 120 },
      { coins }
    );
    expect(badSl.ok).toBe(false);

    const opened = applyCommand(
      state,
      { type: 'openFutures', side: 'long', margin: 50, tpPct: 50, slPct: 30 },
      { coins }
    );
    expect(opened.ok).toBe(true);
    expect(opened.state.dailyStats.tradesToday).toBe(0);

    // Immediate close at same price -> 0 PnL -> no XP or trade-task farming
    const zeroClose = applyCommand(
      opened.state,
      { type: 'closeFutures', nowMs: 1_700_000_000_000 },
      { coins }
    );
    expect(zeroClose.ok).toBe(true);
    expect(zeroClose.state.clanXp).toBe(state.clanXp);
    expect(zeroClose.state.dailyStats.tradesToday).toBe(0);

    // Real price move -> awards trade & clan XP
    const movedCoins = coins.map((c) => (c.id === 'BTC' ? { ...c, price: c.price * 1.03 } : c));
    const profitClose = applyCommand(
      opened.state,
      { type: 'closeFutures', nowMs: 1_700_000_010_000 },
      { coins: movedCoins }
    );
    expect(profitClose.ok).toBe(true);
    expect(profitClose.state.clanXp).toBeGreaterThan(state.clanXp);
    expect(profitClose.state.dailyStats.tradesToday).toBe(1);
    expect(profitClose.state.stats.tradesCount).toBe(1);
  });

  test('slotsSettle rejects forged multipliers and calls when not spinning', () => {
    const coins = createInitialCoins();
    const idle = createInitialState();

    const notSpinning = applyCommand(idle, { type: 'slotsSettle', bet: 25, mult: 10 }, { coins });
    expect(notSpinning.ok).toBe(false);

    const started = applyCommand(idle, { type: 'slotsStart', bet: 25 }, { coins });
    expect(started.ok).toBe(true);
    expect(started.state.spinning).toBe(true);

    const forgedMult = applyCommand(started.state, { type: 'slotsSettle', bet: 25, mult: 999 }, { coins });
    expect(forgedMult.ok).toBe(false);

    const validSettle = applyCommand(started.state, { type: 'slotsSettle', bet: 25, mult: 4 }, { coins });
    expect(validSettle.ok).toBe(true);
    expect(validSettle.state.spinning).toBe(false);
    expect(validSettle.state.balance).toBe(idle.balance - 25 + 100);
  });

  test('bank borrow/repay reject invalid amounts and enforce credit cap', () => {
    const coins = createInitialCoins();
    const state = createInitialState();

    expect(applyCommand(state, { type: 'borrow', amount: -50 }, { coins }).ok).toBe(false);
    expect(applyCommand(state, { type: 'borrow', amount: Number.NaN }, { coins }).ok).toBe(false);
    expect(applyCommand(state, { type: 'repay', amount: -10 }, { coins }).ok).toBe(false);

    const borrowed = applyCommand(state, { type: 'borrow', amount: 500 }, { coins });
    expect(borrowed.ok).toBe(true);
    expect(borrowed.state.debt).toBe(150); // home_box credit cap
  });
});

describe('telegram stars & referral rules', () => {
  test('enforces idempotency, duplicate ownership protection, and 3/day cash pack cap', () => {
    const coins = createInitialCoins();
    const day1 = Date.UTC(2026, 10, 30, 10, 0, 0);
    const day2 = Date.UTC(2026, 11, 1, 10, 0, 0);
    let state = createInitialState();

    // Buy avatar once -> ok; replay same chargeId -> rejected; buy same avatar with new chargeId -> rejected
    const av1 = applyCommand(
      state,
      { type: 'applyVerifiedStarPurchase', skuId: 'sku_av_star_street_hacker', chargeId: 'chg_1', nowMs: day1 },
      { coins }
    );
    expect(av1.ok).toBe(true);
    expect(av1.state.unlockedAvatars).toContain('av_star_street_hacker');
    expect(av1.state.avatar).toBe('av_star_street_hacker');

    const replay = applyCommand(
      av1.state,
      { type: 'applyVerifiedStarPurchase', skuId: 'sku_av_star_street_hacker', chargeId: 'chg_1', nowMs: day1 },
      { coins }
    );
    expect(replay.ok).toBe(false);

    const duplicateOwned = applyCommand(
      av1.state,
      { type: 'applyVerifiedStarPurchase', skuId: 'sku_av_star_street_hacker', chargeId: 'chg_2', nowMs: day1 },
      { coins }
    );
    expect(duplicateOwned.ok).toBe(false);

    // Daily cash pack cap is 3 per UTC day
    expect(DONATE_CONFIG.maxCashPacksPerUtcDay).toBe(3);
    state = av1.state;
    for (let i = 1; i <= 3; i++) {
      const pack = applyCommand(
        state,
        { type: 'applyVerifiedStarPurchase', skuId: 'sku_cash_small', chargeId: `cash_${i}`, nowMs: day1 },
        { coins }
      );
      expect(pack.ok).toBe(true);
      state = pack.state;
    }

    const fourthSameDay = applyCommand(
      state,
      { type: 'applyVerifiedStarPurchase', skuId: 'sku_cash_small', chargeId: 'cash_4', nowMs: day1 },
      { coins }
    );
    expect(fourthSameDay.ok).toBe(false);
    expect(fourthSameDay.error).toBe('limit');

    const nextDayPack = applyCommand(
      state,
      { type: 'applyVerifiedStarPurchase', skuId: 'sku_cash_small', chargeId: 'cash_5', nowMs: day2 },
      { coins }
    );
    expect(nextDayPack.ok).toBe(true);
  });

  test('referral blocks self-referral, old accounts, and unqualified bonus claims', () => {
    const coins = createInitialCoins();
    const base = createInitialState();
    const nowMs = 1_700_000_000_000;

    // Self-referral rejected
    const selfRef = applyCommand(
      base,
      { type: 'bindReferralCode', code: base.referral.myCode, nowMs },
      { coins }
    );
    expect(selfRef.ok).toBe(false);

    // Old account rejected
    const oldAcc = { ...base, day: REFERRAL_CONFIG.bindMaxDay + 1 };
    const lateBind = applyCommand(
      oldAcc,
      { type: 'bindReferralCode', code: 'CB-7K4M9P', nowMs },
      { coins }
    );
    expect(lateBind.ok).toBe(false);

    // Fresh account binds validly, cannot claim until qualified
    const bound = applyCommand(base, { type: 'bindReferralCode', code: 'CB-7K4M9P', nowMs }, { coins });
    expect(bound.ok).toBe(true);
    const earlyClaim = applyCommand(bound.state, { type: 'claimInviteeBonus', nowMs }, { coins });
    expect(earlyClaim.ok).toBe(false);

    // Once qualified -> claims once, second claim blocked
    const qualifiedState = {
      ...bound.state,
      day: 2,
      balance: 200,
      stats: { ...bound.state.stats, tradesCount: 3 },
    };
    const claimed = applyCommand(qualifiedState, { type: 'claimInviteeBonus', nowMs }, { coins });
    expect(claimed.ok).toBe(true);
    expect(claimed.state.balance).toBe(200 + REFERRAL_CONFIG.inviteeRewardCash);

    const doubleClaim = applyCommand(claimed.state, { type: 'claimInviteeBonus', nowMs }, { coins });
    expect(doubleClaim.ok).toBe(false);
  });
});

describe('save hydration & migration hardening', () => {
  test('sanitizes NaN/negative values and migrates legacy donate/friends tabs', () => {
    const corrupted = hydrateState({
      version: 3,
      state: {
        activeTab: 'city',
        citySubtab: 'donate' as unknown as 'shop',
        balance: -999,
        debt: Number.NaN,
        focus: 250,
        stress: -40,
        day: 0,
        leverage: 999,
        holdings: { BTC: -5, ETH: Number.NaN, SOL: 2.5 } as unknown as ReturnType<typeof createInitialState>['holdings'],
        futuresPos: {
          coinId: 'BTC',
          side: 'long',
          entryPrice: -100,
          margin: 50,
          leverage: 10,
          tpPct: null,
          slPct: null,
        },
      },
    });

    expect(corrupted.state.activeTab).toBe('donate');
    expect(corrupted.state.balance).toBe(0);
    expect(corrupted.state.debt).toBe(0);
    expect(corrupted.state.focus).toBe(100);
    expect(corrupted.state.stress).toBe(0);
    expect(corrupted.state.day).toBe(1);
    expect(corrupted.state.leverage).toBe(10);
    expect(corrupted.state.holdings.BTC).toBe(0);
    expect(corrupted.state.holdings.ETH).toBe(0);
    expect(corrupted.state.holdings.SOL).toBe(2.5);
    expect(corrupted.state.futuresPos).toBeNull();

    // Legacy social/friends migrates to referral tab
    const migratedFriends = hydrateState({
      version: 3,
      state: {
        activeTab: 'social',
        socialSubtab: 'friends' as unknown as 'top',
      },
    });
    expect(migratedFriends.state.activeTab).toBe('referral');

    // Legacy activeTab='p2p' migrates into Market panel with marketTradeTab='p2p' when unlocked
    const migratedP2p = hydrateState({
      version: 3,
      state: {
        activeTab: 'p2p',
        stats: { ...createInitialState().stats, tradesCount: 1 },
      },
    });
    expect(migratedP2p.state.activeTab).toBe('market');
    expect(migratedP2p.state.marketTradeTab).toBe('p2p');

    // When p2p is still locked, fallback goes safely to spot
    const lockedP2p = hydrateState({
      version: 3,
      state: {
        activeTab: 'p2p',
      },
    });
    expect(lockedP2p.state.activeTab).toBe('market');
    expect(lockedP2p.state.marketTradeTab).toBe('spot');

    // Roundtrip serialization preserves state cleanly
    const raw = serializeSave(corrupted.state, corrupted.coins);
    const parsed = parseSave(raw);
    expect(parsed.status).toBe('ok');
  });

  test('removes artificial preset clans, starts clanless, migrates legacy presets, and supports player-founded clans', () => {
    expect(SYNDICATES.length).toBe(0);

    const fresh = createInitialState();
    expect(hasClan(fresh)).toBe(false);
    expect(fresh.syndicateId).toBe('');
    expect(fresh.customSyndicate).toBeNull();

    // Legacy preset clan saves are reset cleanly to free agent
    const legacy = hydrateState({
      version: 3,
      state: {
        syndicateId: 'syn_moon',
        clanXp: 180,
        clanTreasury: 500,
      },
    });
    expect(hasClan(legacy.state)).toBe(false);
    expect(legacy.state.syndicateId).toBe('');
    expect(legacy.state.clanXp).toBe(0);

    const coins = createInitialCoins();
    const nowMs = 1_700_000_000_000;
    const richStarter = { ...fresh, balance: 200 };

    const founded = applyCommand(
      richStarter,
      { type: 'createCustomSyndicate', tag: 'alpha', name: 'Alpha Wolves', icon: '🐺', motto: 'Hold strong', nowMs },
      { coins }
    );
    expect(founded.ok).toBe(true);
    expect(hasClan(founded.state)).toBe(true);
    expect(founded.state.customSyndicate?.tag).toBe('ALPH');
    expect(founded.state.customSyndicate?.isFounder).toBe(true);
    expect(founded.state.balance).toBe(150);

    const left = applyCommand(founded.state, { type: 'leaveSyndicate', nowMs }, { coins });
    expect(left.ok).toBe(true);
    expect(hasClan(left.state)).toBe(false);

    // Cooldown prevents instant re-join; once elapsed, joining a player-created clan succeeds
    const blockedJoin = applyCommand(
      left.state,
      {
        type: 'joinSyndicate',
        syndicateId: 'syn_custom',
        clan: { tag: 'BETA', name: 'Beta Guild', icon: '💎', isFounder: false },
        nowMs: nowMs + 1000,
      },
      { coins }
    );
    expect(blockedJoin.ok).toBe(false);

    const joined = applyCommand(
      left.state,
      {
        type: 'joinSyndicate',
        syndicateId: 'syn_custom',
        clan: { tag: 'BETA', name: 'Beta Guild', icon: '💎', isFounder: false },
        nowMs: left.state.clanCooldownUntilMs + 1,
      },
      { coins }
    );
    expect(joined.ok).toBe(true);
    expect(hasClan(joined.state)).toBe(true);
    expect(joined.state.customSyndicate?.tag).toBe('BETA');
  });
});

describe('launchpad listing anti-abuse & settlement', () => {
  test('enforces subscription phase, 35% allocation cap, grossAssets inclusion, and deterministic settle', () => {
    const coins = createInitialCoins();
    const state = { ...createInitialState(), balance: 400 };
    const roundMs = BALANCE.listing.roundDurationMs;
    const subMs = roundMs * 100 + 10_000; // inside subscription
    const tradeMs = roundMs * 100 + BALANCE.listing.subDurationMs + 15_000; // inside trading
    const nextRoundMs = roundMs * 101 + 5_000; // expired

    // Cap on $400 net worth is 35% = $140
    const overCap = applyCommand(state, { type: 'enterListing', stake: 200, nowMs: subMs }, { coins });
    expect(overCap.ok).toBe(false);
    expect(overCap.error).toBe('limit');

    // Cannot enter once trading started
    const lateEnter = applyCommand(state, { type: 'enterListing', stake: 50, nowMs: tradeMs }, { coins });
    expect(lateEnter.ok).toBe(false);

    // Valid entry deducts stake, preserves grossAssets (cannot hide cash), blocks early sell during subscription
    const entered = applyCommand(state, { type: 'enterListing', stake: 100, nowMs: subMs }, { coins });
    expect(entered.ok).toBe(true);
    expect(entered.state.balance).toBe(300);
    expect(entered.state.activeListing?.investedUsd).toBe(100);
    expect(entered.state.activeListing?.netStakeUsd).toBe(98);
    expect(getGrossAssets(entered.state, coins)).toBe(400);

    const earlySell = applyCommand(entered.state, { type: 'sellListing', nowMs: subMs + 5000 }, { coins });
    expect(earlySell.ok).toBe(false);

    // Manual sell during trading or deterministic auto-settle after expiry works
    const settled = applyCommand(entered.state, { type: 'settleExpiredListing', nowMs: nextRoundMs }, { coins });
    expect(settled.ok).toBe(true);
    expect(settled.state.activeListing).toBeNull();
    expect(settled.state.listingHistory.length).toBe(1);
    const outcome = getListingRoundOutcome(100);
    expect(settled.state.balance).toBe(Number((300 + Number((98 * outcome.closeMult).toFixed(2))).toFixed(2)));
  });
});

describe('turbo options mechanics & anti-abuse', () => {
  test('enforces 25% netWorth cap, grossAssets inclusion, early settle lock, and win/loss/tie payouts', () => {
    const coins = createInitialCoins();
    const state = { ...createInitialState(), balance: 400 };
    // Quiet hour (:10 minute) so no whale wave spread
    const quietNowMs = 3600_000 * 500 + 600_000;

    // On $400 netWorth, max option stake is 25% = $100
    const overCap = applyCommand(
      state,
      { type: 'openOption', coinId: 'BTC', direction: 'up', durationSec: 30, stake: 150, nowMs: quietNowMs },
      { coins }
    );
    expect(overCap.ok).toBe(false);
    expect(overCap.error).toBe('limit');

    const tooSmall = applyCommand(
      state,
      { type: 'openOption', coinId: 'BTC', direction: 'up', durationSec: 30, stake: 5, nowMs: quietNowMs },
      { coins }
    );
    expect(tooSmall.ok).toBe(false);

    // Valid 30s option on BTC for $50
    const opened = applyCommand(
      state,
      { type: 'openOption', coinId: 'BTC', direction: 'up', durationSec: 30, stake: 50, nowMs: quietNowMs },
      { coins }
    );
    expect(opened.ok).toBe(true);
    expect(opened.state.balance).toBe(350);
    expect(opened.state.activeOption?.stake).toBe(50);
    expect(getGrossAssets(opened.state, coins)).toBe(400);

    // Cannot open second simultaneous option or settle early
    const second = applyCommand(
      opened.state,
      { type: 'openOption', coinId: 'ETH', direction: 'down', durationSec: 60, stake: 20, nowMs: quietNowMs + 5_000 },
      { coins }
    );
    expect(second.ok).toBe(false);

    const earlySettle = applyCommand(
      opened.state,
      { type: 'settleOption', nowMs: quietNowMs + 20_000 },
      { coins }
    );
    expect(earlySettle.ok).toBe(false);

    // Winning settle when BTC rises above strike
    const upCoins = coins.map((c) => (c.id === 'BTC' ? { ...c, price: c.price * 1.01 } : c));
    const won = applyCommand(
      opened.state,
      { type: 'settleOption', nowMs: quietNowMs + 30_000 },
      { coins: upCoins }
    );
    expect(won.ok).toBe(true);
    expect(won.state.activeOption).toBeNull();
    expect(won.state.optionHistory[0].outcome).toBe('win');
    expect(won.state.balance).toBe(Number((350 + 50 * won.state.optionHistory[0].payoutMult).toFixed(2)));

    // Tie settle refunds stake cleanly
    const tied = applyCommand(
      opened.state,
      { type: 'settleOption', nowMs: quietNowMs + 30_000 },
      { coins }
    );
    expect(tied.ok).toBe(true);
    expect(tied.state.optionHistory[0].outcome).toBe('tie');
    expect(tied.state.balance).toBe(400);

    // Loss settle forfeits stake
    const downCoins = coins.map((c) => (c.id === 'BTC' ? { ...c, price: c.price * 0.99 } : c));
    const lost = applyCommand(
      opened.state,
      { type: 'settleOption', nowMs: quietNowMs + 30_000 },
      { coins: downCoins }
    );
    expect(lost.ok).toBe(true);
    expect(lost.state.optionHistory[0].outcome).toBe('loss');
    expect(lost.state.balance).toBe(350);
  });
});

describe('copy trading mechanics & anti-abuse', () => {
  test('copies real Top leaderboard traders, blocks self-copy, enforces 40% cap, and settles cleanly', () => {
    const coins = createInitialCoins();
    const state = { ...createInitialState(), balance: 400 };
    const quietStartMs = 3600_000 * 100 + 60_000;

    const topTrader = buildCopyTraderFromLeaderRow(
      {
        id: '987654321',
        nick: 'SatoshiWolf',
        avatar: '🐺',
        tag: 'WOLF',
        points: 12500,
        isPlayer: false,
        isOnline: true,
      },
      1,
      quietStartMs
    );

    // Blocks copying self/placeholder ID
    const selfCopy = applyCommand(
      state,
      {
        type: 'startCopyTrade',
        trader: { ...topTrader, id: 'player' },
        stake: 50,
        stopLossPct: 35,
        nowMs: quietStartMs,
      },
      { coins }
    );
    expect(selfCopy.ok).toBe(false);

    // Min stake is $25
    const tooSmall = applyCommand(
      state,
      { type: 'startCopyTrade', trader: topTrader, stake: 10, stopLossPct: 35, nowMs: quietStartMs },
      { coins }
    );
    expect(tooSmall.ok).toBe(false);

    // On $400 net worth, 40% cap is $160
    const overCap = applyCommand(
      state,
      { type: 'startCopyTrade', trader: topTrader, stake: 200, stopLossPct: 35, nowMs: quietStartMs },
      { coins }
    );
    expect(overCap.ok).toBe(false);
    expect(overCap.error).toBe('limit');

    // Valid copy entry ($100, netStake $99.50 after 0.5% fee)
    const started = applyCommand(
      state,
      { type: 'startCopyTrade', trader: topTrader, stake: 100, stopLossPct: 35, nowMs: quietStartMs },
      { coins }
    );
    expect(started.ok).toBe(true);
    expect(started.state.balance).toBe(300);
    expect(started.state.activeCopy?.traderNick).toBe('SatoshiWolf');
    expect(started.state.activeCopy?.traderRank).toBe(1);
    expect(started.state.activeCopy?.netStakeUsd).toBe(99.5);
    expect(getGrossAssets(started.state, coins, quietStartMs)).toBe(399.5);

    // Cannot open a second concurrent copy session
    const second = applyCommand(
      started.state,
      { type: 'startCopyTrade', trader: topTrader, stake: 50, stopLossPct: 20, nowMs: quietStartMs + 5000 },
      { coins }
    );
    expect(second.ok).toBe(false);
    expect(second.error).toBe('already');

    // Cannot auto-settle before 6 trades or SL
    const prematureAuto = applyCommand(
      started.state,
      { type: 'settleFinishedCopyTrade', nowMs: quietStartMs + 35_000 },
      { coins }
    );
    expect(prematureAuto.ok).toBe(false);
    expect(prematureAuto.error).toBe('locked');

    // Instant manual close at 0 trades refunds netStake and does NOT farm trade counters
    const instantClose = applyCommand(
      started.state,
      { type: 'stopCopyTrade', nowMs: quietStartMs + 1000 },
      { coins }
    );
    expect(instantClose.ok).toBe(true);
    expect(instantClose.state.balance).toBe(399.5);
    expect(instantClose.state.dailyStats.tradesToday).toBe(0);
    expect(instantClose.state.stats.tradesCount).toBe(0);

    // Full 6-trade progression (6 * 30s = 180s) settles cleanly & increments tradesToday
    const endMs = quietStartMs + BALANCE.copy.maxTradesPerSession * BALANCE.copy.tradeIntervalMs;
    const computedEnd = computeCopySessionState(started.state.activeCopy!, endMs);
    expect(computedEnd.isFinished).toBe(true);
    expect(computedEnd.tradesDone).toBeLessThanOrEqual(BALANCE.copy.maxTradesPerSession);
    if (computedEnd.currentEquityUsd > 100) {
      expect(computedEnd.profitShareUsd).toBeGreaterThan(0);
    } else {
      expect(computedEnd.profitShareUsd).toBe(0);
    }

    const finished = applyCommand(
      started.state,
      { type: 'settleFinishedCopyTrade', nowMs: endMs },
      { coins }
    );
    expect(finished.ok).toBe(true);
    expect(finished.state.activeCopy).toBeNull();
    expect(finished.state.copyHistory.length).toBe(1);
    expect(finished.state.copyHistory[0].traderNick).toBe('SatoshiWolf');
    expect(finished.state.balance).toBe(Number((300 + computedEnd.payoutUsd).toFixed(2)));
    expect(finished.state.dailyStats.tradesToday).toBe(1);
  });
});

describe('mines, dice & wheel casino mechanics & anti-abuse', () => {
  test('mines enforces valid counts, grossAssets preservation, sideJob/sleep lock, cashout, full clear & bomb loss', () => {
    const coins = createInitialCoins();
    const wealthCap = BALANCE.sideJob.maxGrossAssets;
    const richBase = { ...createInitialState(), balance: wealthCap + 20 };
    const richStart = applyCommand(richBase, { type: 'minesStart', bet: 50, minesCount: 4 }, { coins });
    expect(richStart.ok).toBe(true);
    expect(getGrossAssets(richStart.state, coins)).toBeCloseTo(getGrossAssets(richBase, coins), 2);
    expect(canWorkSideJob(richStart.state, coins)).toBe(false);

    const base = { ...createInitialState(), balance: 150 };
    const beforeGross = getGrossAssets(base, coins);
    expect(canWorkSideJob(base, coins)).toBe(true);

    // Invalid mine counts rejected
    expect(applyCommand(base, { type: 'minesStart', bet: 25, minesCount: 2 }, { coins }).ok).toBe(false);
    expect(applyCommand(base, { type: 'minesStart', bet: 25, minesCount: 12 }, { coins }).ok).toBe(false);

    // Valid start deducts bet, preserves grossAssets, and blocks sideJob/sleep
    const started = applyCommand(base, { type: 'minesStart', bet: 50, minesCount: 4 }, { coins });
    expect(started.ok).toBe(true);
    expect(started.state.balance).toBe(100);
    expect(started.state.activeMines?.stake).toBe(50);
    expect(started.state.activeMines?.mineIndices.length).toBe(4);
    expect(getGrossAssets(started.state, coins)).toBeCloseTo(beforeGross, 2);

    const blockedJob = applyCommand(
      started.state,
      { type: 'sideJob', job: 'courier', nowMs: 1_700_000_000_000 },
      { coins }
    );
    expect(blockedJob.ok).toBe(false);
    expect(blockedJob.error).toBe('busy');

    const blockedSleep = applyCommand(started.state, { type: 'sleep' }, { coins });
    expect(blockedSleep.ok).toBe(false);
    expect(blockedSleep.error).toBe('busy');

    // Cannot cashout with 0 picks
    const zeroCashout = applyCommand(started.state, { type: 'minesCashout' }, { coins });
    expect(zeroCashout.ok).toBe(false);
    expect(zeroCashout.error).toBe('locked');

    // Find a safe index and pick it
    const mineSet = new Set(started.state.activeMines!.mineIndices);
    const safeIdx1 = Array.from({ length: 25 }, (_, i) => i).find((i) => !mineSet.has(i))!;
    const pick1 = applyCommand(started.state, { type: 'minesPick', index: safeIdx1 }, { coins });
    expect(pick1.ok).toBe(true);
    expect(pick1.mines?.hitMine).toBe(false);
    expect(pick1.state.activeMines?.revealedSafe).toEqual([safeIdx1]);

    // Duplicate pick & out-of-range pick rejected
    expect(applyCommand(pick1.state, { type: 'minesPick', index: safeIdx1 }, { coins }).ok).toBe(false);
    expect(applyCommand(pick1.state, { type: 'minesPick', index: 25 }, { coins }).ok).toBe(false);

    // Cashout pays exact multiplier
    const cashed = applyCommand(pick1.state, { type: 'minesCashout' }, { coins });
    expect(cashed.ok).toBe(true);
    expect(cashed.state.activeMines).toBeNull();
    const expectedMult = calcMinesMultiplier(1, 4);
    expect(cashed.mines?.mult).toBe(expectedMult);
    expect(cashed.state.balance).toBe(Number((100 + Number((50 * expectedMult).toFixed(2))).toFixed(2)));

    // Hitting a mine ends round and increases stress
    const mineIdx = started.state.activeMines!.mineIndices[0];
    const boom = applyCommand(started.state, { type: 'minesPick', index: mineIdx }, { coins });
    expect(boom.ok).toBe(true);
    expect(boom.mines?.hitMine).toBe(true);
    expect(boom.mines?.mineIndices?.length).toBe(4);
    expect(boom.state.activeMines).toBeNull();
    expect(boom.state.stress).toBeGreaterThan(started.state.stress);

    // Clearing all safe tiles auto-cashes out (10 mines -> 15 safe tiles)
    let clearState = applyCommand(base, { type: 'minesStart', bet: 20, minesCount: 10 }, { coins }).state;
    const clearMines = new Set(clearState.activeMines!.mineIndices);
    const allSafe = Array.from({ length: 25 }, (_, i) => i).filter((i) => !clearMines.has(i));
    let lastRes = null;
    for (const idx of allSafe) {
      lastRes = applyCommand(clearState, { type: 'minesPick', index: idx }, { coins });
      expect(lastRes.ok).toBe(true);
      clearState = lastRes.state;
    }
    expect(lastRes?.mines?.autoCashout).toBe(true);
    expect(clearState.activeMines).toBeNull();
    const fullMult = calcMinesMultiplier(15, 10);
    expect(clearState.balance).toBe(Number((130 + Number((20 * fullMult).toFixed(2))).toFixed(2)));
  });

  test('dice validates 1..6 faces, rejects forged settles, and settles wins/losses accurately', () => {
    const coins = createInitialCoins();
    const base = { ...createInitialState(), balance: 200 };

    // Reject 0 faces, 6 faces (all sides), duplicates, out-of-range faces, and unstarted settles
    expect(applyCommand(base, { type: 'diceStart', bet: 25, faces: [] }, { coins }).ok).toBe(false);
    expect(
      applyCommand(base, { type: 'diceStart', bet: 25, faces: [1, 2, 3, 4, 5, 6] }, { coins }).ok
    ).toBe(false);
    expect(applyCommand(base, { type: 'diceStart', bet: 25, faces: [2, 2] }, { coins }).ok).toBe(false);
    expect(applyCommand(base, { type: 'diceStart', bet: 25, faces: [7 as any] }, { coins }).ok).toBe(false);
    expect(applyCommand(base, { type: 'diceSettle', bet: 25, mult: 5.22 }, { coins }).ok).toBe(false);

    // Force deterministic face 1 via rng 0.0 -> roll = 1
    const winStart = applyCommand(
      base,
      { type: 'diceStart', bet: 50, faces: [1] },
      { coins, rng: { next: () => 0.0, cursor: () => 1 } }
    );
    expect(winStart.ok).toBe(true);
    expect(winStart.state.spinning).toBe(true);
    expect(winStart.state.balance).toBe(150);
    expect(winStart.dice?.roll).toBe(1);
    expect(winStart.dice?.won).toBe(true);
    expect(winStart.dice?.mult).toBe(calcDiceMultiplier(1));
    expect(winStart.dice?.mult).toBe(5.22);

    // Forged settle multiplier rejected
    expect(applyCommand(winStart.state, { type: 'diceSettle', bet: 50, mult: 99 }, { coins }).ok).toBe(false);

    const winSettled = applyCommand(
      winStart.state,
      { type: 'diceSettle', bet: 50, mult: winStart.dice!.mult },
      { coins }
    );
    expect(winSettled.ok).toBe(true);
    expect(winSettled.state.spinning).toBe(false);
    expect(winSettled.state.balance).toBe(Number((150 + Number((50 * calcDiceMultiplier(1)).toFixed(2))).toFixed(2)));

    // Force deterministic face 6 via rng 0.99 -> roll = 6, picking [1, 2, 3] -> loss
    const lossStart = applyCommand(
      base,
      { type: 'diceStart', bet: 50, faces: [1, 2, 3] },
      { coins, rng: { next: () => 0.99, cursor: () => 1 } }
    );
    expect(lossStart.ok).toBe(true);
    expect(lossStart.dice?.roll).toBe(6);
    expect(lossStart.dice?.won).toBe(false);
    expect(lossStart.dice?.mult).toBe(0);

    const lossSettled = applyCommand(
      lossStart.state,
      { type: 'diceSettle', bet: 50, mult: 0 },
      { coins }
    );
    expect(lossSettled.ok).toBe(true);
    expect(lossSettled.state.spinning).toBe(false);
    expect(lossSettled.state.balance).toBe(150);
    expect(lossSettled.state.stress).toBeGreaterThan(base.stress);
  });

  test('wheel rejects forged settles and settles valid sector wins/losses', () => {
    const coins = createInitialCoins();
    const base = { ...createInitialState(), balance: 200 };

    // Cannot settle when not spinning
    expect(applyCommand(base, { type: 'wheelSettle', bet: 25, mult: 1.74 }, { coins }).ok).toBe(false);
    // Invalid sector rejected
    expect(
      applyCommand(base, { type: 'wheelStart', bet: 25, sector: 'jackpot' as any }, { coins }).ok
    ).toBe(false);

    // Segment 0 is 'moon' (17.4x); choose rng 0.0 -> index 0
    const started = applyCommand(
      base,
      { type: 'wheelStart', bet: 20, sector: 'moon' },
      { coins, rng: { next: () => 0.0, cursor: () => 1 } }
    );
    expect(started.ok).toBe(true);
    expect(started.state.spinning).toBe(true);
    expect(started.state.balance).toBe(180);
    expect(started.wheel?.segmentIndex).toBe(0);
    expect(started.wheel?.landedSector).toBe(WHEEL_SEGMENTS[0]);
    expect(started.wheel?.mult).toBe(17.4);

    // Forged multiplier rejected
    expect(applyCommand(started.state, { type: 'wheelSettle', bet: 20, mult: 999 }, { coins }).ok).toBe(false);

    const settled = applyCommand(
      started.state,
      { type: 'wheelSettle', bet: 20, mult: started.wheel!.mult },
      { coins }
    );
    expect(settled.ok).toBe(true);
    expect(settled.state.spinning).toBe(false);
    expect(settled.state.balance).toBe(Number((180 + 20 * 17.4).toFixed(2)));
  });

  test('hydrateState preserves new casinoMode values and sanitizes activeMines', () => {
    for (const mode of ['mines', 'dice', 'wheel'] as const) {
      const hydrated = hydrateState({
        version: 3,
        state: { casinoMode: mode },
      });
      expect(hydrated.state.casinoMode).toBe(mode);
    }

    const validMines = hydrateState({
      version: 3,
      state: {
        activeMines: {
          stake: 50,
          minesCount: 4,
          mineIndices: [0, 5, 10, 15],
          revealedSafe: [1, 2],
        },
      },
    });
    expect(validMines.state.activeMines).toEqual({
      stake: 50,
      minesCount: 4,
      mineIndices: [0, 5, 10, 15],
      revealedSafe: [1, 2],
    });

    // Overlapping revealedSafe index is stripped so mines and revealedSafe remain disjoint
    const overlappingMines = hydrateState({
      version: 3,
      state: {
        activeMines: {
          stake: 50,
          minesCount: 4,
          mineIndices: [0, 5, 10, 15],
          revealedSafe: [5, 1],
        },
      },
    });
    expect(overlappingMines.state.activeMines?.revealedSafe).toEqual([1]);

    // Duplicate/insufficient mineIndices or invalid minesCount must be dropped cleanly
    const duplicateMines = hydrateState({
      version: 3,
      state: {
        activeMines: {
          stake: 50,
          minesCount: 4,
          mineIndices: [0, 0, 5, 10],
          revealedSafe: [],
        },
      },
    });
    expect(duplicateMines.state.activeMines).toBeNull();

    const badCountMines = hydrateState({
      version: 3,
      state: {
        activeMines: {
          stake: 50,
          minesCount: 2,
          mineIndices: [0, 5],
          revealedSafe: [],
        },
      },
    });
    expect(badCountMines.state.activeMines).toBeNull();
  });
});

describe('secret admin grant logic & allowlists', () => {
  test('parseAdminUserIds parses valid positive integers only', () => {
    const ids = parseAdminUserIds('123456789, 0, -5, abc, 987654321');
    expect(ids.has(123456789)).toBe(true);
    expect(ids.has(987654321)).toBe(true);
    expect(ids.size).toBe(2);
  });

  test('applyAdminGrantToSnapshot validates allowlists, bumps adminRevision, and grants avatars/items/cash cleanly', () => {
    const nowMs = 1_700_000_000_000;
    const invalidAv = applyAdminGrantToSnapshot(
      { balance: 100 },
      { targetUserId: 1, avatarId: 'av_nonexistent' },
      nowMs
    );
    expect(invalidAv.ok).toBe(false);

    const invalidBal = applyAdminGrantToSnapshot(
      { balance: 100 },
      { targetUserId: 1, setBalance: -50 },
      nowMs
    );
    expect(invalidBal.ok).toBe(false);

    const granted = applyAdminGrantToSnapshot(
      { balance: 100, debt: 80, stress: 55 },
      {
        targetUserId: 1,
        grantAllAvatars: true,
        grantAllCosmetics: true,
        grantAllUpgrades: true,
        grantAllBoostsDays: 30,
        housingId: 'home_penthouse',
        carId: 'car_hyper',
        addBalance: 5000,
        coinId: 'BTC',
        addCoinQty: 2,
        resetDebtAndStress: true,
      },
      nowMs
    );
    expect(granted.ok).toBe(true);
    if (!granted.ok) return;

    expect(granted.state.adminRevision).toBe(1);
    expect(granted.state.balance).toBe(5100);
    expect(granted.state.debt).toBe(0);
    expect(granted.state.stress).toBe(0);
    expect(granted.state.focus).toBe(100);
    expect(granted.state.housingId).toBe('home_penthouse');
    expect(granted.state.carId).toBe('car_hyper');
    expect((granted.state.holdings as Record<string, number>).BTC).toBe(2);
    expect((granted.state.unlockedAvatars as string[]).length).toBe(ADMIN_PREMIUM_AVATAR_IDS.length);
    expect((granted.state.unlockedCosmetics as string[]).length).toBe(ADMIN_ALL_COSMETIC_IDS.length);
    for (const upg of ADMIN_ALL_UPGRADE_IDS) {
      expect((granted.state.upgrades as Record<string, boolean>)[upg]).toBe(true);
    }

    const hydrated = hydrateState({ version: 3, state: granted.state });
    expect(hydrated.state.adminRevision).toBe(1);
    expect(hydrated.state.unlockedAvatars.length).toBe(ADMIN_PREMIUM_AVATAR_IDS.length);
  });

  test('applyAdminGrantToSnapshot resetAccount wipes progress to Day 1 and bumps adminRevision', () => {
    const nowMs = 1_700_000_000_000;
    const wiped = applyAdminGrantToSnapshot(
      {
        lang: 'en',
        balance: 99_999,
        day: 42,
        debt: 500,
        stress: 85,
        housingId: 'home_penthouse',
        carId: 'car_hyper',
        holdings: { BTC: 5 },
        upgrades: { wifi: true, coffee_machine: true },
        unlockedAvatars: ['av_star_whale'],
        unlockedCosmetics: ['cos_default', 'cos_season_champ'],
        equippedCosmeticId: 'cos_season_champ',
        unlockedMessageFrames: ['msg_default', 'msg_season_champ'],
        equippedMessageFrameId: 'msg_season_champ',
        syndicateId: 'syn_custom',
        customSyndicate: { tag: 'WLF', name: 'Wolves', icon: '🐺' },
        seasonBonusPoints: 4000,
        referral: { myCode: 'CB_TEST99', referredByCode: 'OTHER', invitees: [{ id: '1' }] },
        adminRevision: 3,
      },
      { targetUserId: 777, resetAccount: true },
      nowMs
    );
    expect(wiped.ok).toBe(true);
    if (!wiped.ok) return;

    expect(wiped.state.adminRevision).toBe(4);
    expect(wiped.state.balance).toBe(100);
    expect(wiped.state.day).toBe(1);
    expect(wiped.state.debt).toBe(0);
    expect(wiped.state.housingId).toBe('home_box');
    expect(wiped.state.carId).toBe('car_none');
    expect(wiped.state.syndicateId).toBe('');
    expect(wiped.state.customSyndicate).toBeNull();
    expect(wiped.state.lang).toBe('en');
    expect((wiped.state.referral as { myCode: string }).myCode).toBe('CB_TEST99');
    expect((wiped.state.unlockedAvatars as string[]).length).toBe(0);
    expect(wiped.state.equippedCosmeticId).toBe('cos_default');
    expect(wiped.state.equippedMessageFrameId).toBe('msg_default');

    const hydrated = hydrateState({ version: 4, state: wiped.state, coins: [] });
    expect(hydrated.state.balance).toBe(100);
    expect(hydrated.state.adminRevision).toBe(4);
    expect(hydrated.state.holdings.BTC).toBe(0);
    expect(hydrated.state.tutorialDone).toBe(false);
  });

  test('hydrateState clears global chat history on re-entry while keeping clan chat', () => {
    const hydrated = hydrateState({
      version: 4,
      state: {
        chatMessages: [
          { id: 'srv_10', sender: 'Alice', avatar: '😎', text: 'old msg', time: '12:00' },
        ],
        unreadChat: true,
        clanChatMessages: [
          { id: 'srv_11', sender: 'Bob', avatar: '🐺', text: 'clan msg', time: '12:01' },
        ],
      },
    });
    expect(hydrated.state.chatMessages).toEqual([]);
    expect(hydrated.state.unreadChat).toBe(false);
    expect(hydrated.state.clanChatMessages.length).toBe(1);
  });
});

describe('clan 20 levels, zero-overlap icons, 5 roles & custom chat message frames', () => {
  test('defines 20 clan levels with strictly increasing XP and compact milestone upgrades', () => {
    expect(CLAN_LEVELS.length).toBe(20);
    for (let i = 0; i < CLAN_LEVELS.length; i++) {
      expect(CLAN_LEVELS[i].level).toBe(i + 1);
      if (i > 0) {
        expect(CLAN_LEVELS[i].minXp).toBeGreaterThan(CLAN_LEVELS[i - 1].minXp);
        expect(CLAN_LEVELS[i].pnlMultBonus).toBeGreaterThanOrEqual(CLAN_LEVELS[i - 1].pnlMultBonus);
      }
    }
    expect(CLAN_UPGRADES.length).toBe(25);
    expect(CLAN_RESEARCH_BRANCHES.length).toBe(5);
    expect(CLAN_MAX_RESEARCH_NODES).toBe(15);
    for (const upg of CLAN_UPGRADES) {
      expect(upg.minLevel).toBeGreaterThanOrEqual(1);
      expect(upg.minLevel).toBeLessThanOrEqual(20);
      expect(upg.tier).toBeGreaterThanOrEqual(1);
      expect(upg.tier).toBeLessThanOrEqual(5);
    }
  });

  test('provides 24 clan icons with zero overlap against free and premium profile avatars', () => {
    expect(CLAN_ICONS.length).toBe(24);
    expect(new Set(CLAN_ICONS).size).toBe(24);
    const profileAvatarSet = new Set<string>([
      ...AVATARS,
      ...PREMIUM_AVATARS.map((a) => a.emoji),
    ]);
    for (const icon of CLAN_ICONS) {
      expect(profileAvatarSet.has(icon)).toBe(false);
    }
  });

  test('enforces 5 clan roles where only leader can rename role titles', () => {
    expect(CLAN_ROLES.length).toBe(5);
    const leader = CLAN_ROLES.find((r) => r.id === 'leader')!;
    const deputy = CLAN_ROLES.find((r) => r.id === 'deputy')!;
    const officer = CLAN_ROLES.find((r) => r.id === 'officer')!;
    const member = CLAN_ROLES.find((r) => r.id === 'member')!;
    expect(leader.canRenameRoles).toBe(true);
    expect(leader.canEditMotto).toBe(true);
    expect(leader.canKickBelow).toBe(true);
    expect(deputy.canRenameRoles).toBe(false);
    expect(deputy.canEditMotto).toBe(true);
    expect(deputy.canKickBelow).toBe(true);
    expect(officer.canInvite).toBe(true);
    expect(officer.canKickBelow).toBe(false);
    expect(member.canInvite).toBe(false);
  });

  test('supports unlocking and equipping Stars chat message frames and preserves citySubtab=jobs', () => {
    const coins = createInitialCoins();
    const base = createInitialState();
    expect(MESSAGE_FRAMES.length).toBe(13);
    expect(base.equippedMessageFrameId).toBe('msg_default');

    // Cannot equip locked frame
    const lockedRes = applyCommand(
      base,
      { type: 'equipMessageFrame', frameId: 'msg_star_gold' },
      { coins }
    );
    expect(lockedRes.ok).toBe(false);

    // Purchasing Stars SKU unlocks and auto-equips frame
    const bought = applyCommand(
      base,
      {
        type: 'applyVerifiedStarPurchase',
        skuId: 'sku_msg_gold',
        chargeId: 'chg_frame_1',
        nowMs: Date.UTC(2026, 11, 1, 10, 0, 0),
      },
      { coins }
    );
    expect(bought.ok).toBe(true);
    expect(bought.state.unlockedMessageFrames).toContain('msg_star_gold');
    expect(bought.state.equippedMessageFrameId).toBe('msg_star_gold');

    // Switching back to classic works
    const classic = applyCommand(
      bought.state,
      { type: 'equipMessageFrame', frameId: 'msg_default' },
      { coins }
    );
    expect(classic.ok).toBe(true);
    expect(classic.state.equippedMessageFrameId).toBe('msg_default');

    // Hydrating citySubtab='jobs' works cleanly
    const hydrated = hydrateState({
      version: 3,
      state: { activeTab: 'city', citySubtab: 'jobs' },
    });
    expect(hydrated.state.citySubtab).toBe('jobs');
  });
});

describe('10-stage progressive newbie unlocks & 9-step beginner tutorial', () => {
  test('gates all 10 progressive stages at start and unlocks progressively by trades/day/net worth', () => {
    const coins = createInitialCoins();
    const fresh = createInitialState();
    expect(FEATURE_UNLOCK_ORDER).toEqual([
      'bank',
      'p2p',
      'limit_orders',
      'options',
      'casino',
      'social',
      'listing',
      'futures',
      'copy',
      'clans',
    ]);

    const atStart = getUnlockedFeatures(fresh, coins);
    for (const key of FEATURE_UNLOCK_ORDER) {
      expect(atStart[key]).toBe(false);
    }

    // After 1 spot trade -> bank & p2p unlock; higher features still locked
    const afterOne = getUnlockedFeatures(
      { ...fresh, balance: 105, stats: { ...fresh.stats, tradesCount: 1 } },
      coins
    );
    expect(afterOne.bank).toBe(true);
    expect(afterOne.p2p).toBe(true);
    expect(afterOne.limit_orders).toBe(false);
    expect(afterOne.clans).toBe(false);

    // After 3 trades -> limit_orders, options, casino, social also unlocked; copy/clans still locked
    const afterThree = getUnlockedFeatures(
      { ...fresh, balance: 110, stats: { ...fresh.stats, tradesCount: 3 } },
      coins
    );
    expect(afterThree.limit_orders).toBe(true);
    expect(afterThree.options).toBe(true);
    expect(afterThree.casino).toBe(true);
    expect(afterThree.social).toBe(true);
    expect(afterThree.futures).toBe(false);
    expect(afterThree.copy).toBe(false);
    expect(afterThree.clans).toBe(false);

    // Day 4 -> everything unlocked
    const dayFour = getUnlockedFeatures({ ...fresh, day: 4 }, coins);
    for (const key of FEATURE_UNLOCK_ORDER) {
      expect(dayFour[key]).toBe(true);
    }
  });

  test('provides 3 live beginner tutorial steps and context tours for all screens', () => {
    expect(TUTORIAL_STEPS).toBe(3);
    expect(TUTORIAL_CONTENT.length).toBe(TUTORIAL_STEPS);
    for (const item of TUTORIAL_CONTENT) {
      expect(item.ruTitle.length).toBeGreaterThan(5);
      expect(item.enTitle.length).toBeGreaterThan(5);
      expect(item.ruBody.length).toBeGreaterThan(20);
      expect(item.enBody.length).toBeGreaterThan(20);
    }
    const contexts = Object.values(CONTEXT_TOURS);
    expect(contexts.length).toBe(21);
    for (const steps of contexts) {
      expect(steps.length).toBeGreaterThan(0);
      for (const s of steps) {
        expect(s.ruTitle.length).toBeGreaterThan(2);
        expect(s.enTitle.length).toBeGreaterThan(2);
        expect(s.ruBody.length).toBeGreaterThan(15);
        expect(s.enBody.length).toBeGreaterThan(15);
        expect(s.tour.length).toBeGreaterThan(2);
      }
    }
  });

  test('enforces strict sequential purchases for housing, cars, and clothes while keeping story economy-free', () => {
    const coins = createInitialCoins();
    const s0 = { ...createInitialState(), balance: 1_000_000 };
    expect(s0.activeTab).toBe('home');

    // Cannot skip from home_box directly to home_dorm or home_penthouse
    expect(applyCommand(s0, { type: 'buyHousing', id: 'home_dorm' }, { coins }).ok).toBe(false);
    expect(applyCommand(s0, { type: 'buyHousing', id: 'home_penthouse' }, { coins }).ok).toBe(false);
    const h1 = applyCommand(s0, { type: 'buyHousing', id: 'home_basement' }, { coins });
    expect(h1.ok).toBe(true);
    expect(h1.state.housingId).toBe('home_basement');

    // Cannot skip from car_none directly to car_beater or car_hyper
    expect(applyCommand(h1.state, { type: 'buyCar', id: 'car_beater' }, { coins }).ok).toBe(false);
    const c1 = applyCommand(h1.state, { type: 'buyCar', id: 'car_moped' }, { coins });
    expect(c1.ok).toBe(true);
    expect(c1.state.carId).toBe('car_moped');

    // Cannot skip from cloth_rags directly to cloth_street
    expect(applyCommand(c1.state, { type: 'buyClothing', id: 'cloth_street' }, { coins }).ok).toBe(false);
    const cl1 = applyCommand(c1.state, { type: 'buyClothing', id: 'cloth_beanie' }, { coins });
    expect(cl1.ok).toBe(true);
    expect(cl1.state.clothingId).toBe('cloth_beanie');
    expect(cl1.state.ownedClothingIds).toContain('cloth_beanie');

    // Can re-equip previously owned clothing without losing highest tier bonus
    const eq0 = applyCommand(cl1.state, { type: 'equipClothing', id: 'cloth_rags' }, { coins });
    expect(eq0.ok).toBe(true);
    expect(eq0.state.clothingId).toBe('cloth_rags');
    expect(getShopBonuses(eq0.state).maxFocusBonus).toBe(getShopBonuses(cl1.state).maxFocusBonus);

    // Story chapters have zero economy impact
    const beforeBal = eq0.state.balance;
    const beforeFocus = eq0.state.focus;
    const beforeStress = eq0.state.stress;
    const st1 = applyCommand(eq0.state, { type: 'markStorySeen', storyId: 'story_intro' }, { coins });
    expect(st1.ok).toBe(true);
    expect(st1.state.storySeenIds).toContain('story_intro');
    expect(st1.state.balance).toBe(beforeBal);
    expect(st1.state.focus).toBe(beforeFocus);
    expect(st1.state.stress).toBe(beforeStress);
  });
});

describe('busy-state settlements & rollover balance invariants', () => {
  test('applyVerifiedStarPurchase and settleOption succeed while sleeping or on a side job', () => {
    const coins = createInitialCoins();
    const nowMs = Date.UTC(2026, 11, 1, 12, 0, 0);
    const busySleeping = {
      ...createInitialState(),
      balance: 200,
      sleepSecLeft: 10,
      activeOption: {
        id: 'opt_1',
        coinId: 'BTC' as const,
        direction: 'up' as const,
        strikePrice: coins.find((c) => c.id === 'BTC')!.price * 0.95,
        stake: 40,
        payoutMult: 1.78,
        durationSec: 30 as const,
        openedAtMs: nowMs - 35_000,
        expiresAtMs: nowMs - 5_000,
      },
    };

    const starRes = applyCommand(
      busySleeping,
      { type: 'applyVerifiedStarPurchase', skuId: 'sku_cash_small', chargeId: 'chg_busy_1', nowMs },
      { coins }
    );
    expect(starRes.ok).toBe(true);
    expect(starRes.state.balance).toBe(350);

    const settleRes = applyCommand(starRes.state, { type: 'settleOption', nowMs }, { coins });
    expect(settleRes.ok).toBe(true);
    expect(settleRes.state.activeOption).toBeNull();
    expect(settleRes.state.balance).toBe(Number((350 + 40 * 1.78).toFixed(2)));
  });

  test('season and daily clan rollovers do not hand out free Legend cosmetics or $120 win payouts on zero/negative PnL', () => {
    const coins = createInitialCoins();
    const rolloverMs = Date.UTC(2026, 11, 15, 0, 1, 0); // Season 2+
    const zeroProgressState = {
      ...createInitialState(),
      activeSeasonNumber: 1,
      seasonStartNetWorth: 100,
      balance: 100,
      syndicateId: 'syn_custom',
      customSyndicate: { tag: 'TEST', name: 'Test Clan', icon: '⚔️', isFounder: true },
      dailyTournamentDate: '2026-12-14',
      dailyTournamentPnl: -25,
      dailyTournamentWins: 0,
    };

    const rolled = evaluateAchievements(zeroProgressState, coins, 'Tester', rolloverMs);
    expect(rolled.unlockedCosmetics).not.toContain('cos_legend');
    expect(rolled.unlockedCosmetics).not.toContain('cos_gold');
    expect(rolled.dailyTournamentWins).toBe(0);
    // Only Bronze league end reward ($60) + $0 daily tournament prize for negative PnL
    expect(rolled.balance).toBe(100 + LEAGUES[0].endCashReward);

    // Positive daily clan PnL >= $500 earns the $120 payout and win counter
    const winningDay = evaluateAchievements(
      {
        ...zeroProgressState,
        activeSeasonNumber: rolled.activeSeasonNumber,
        dailyTournamentPnl: 550,
      },
      coins,
      'Tester',
      rolloverMs
    );
    expect(winningDay.balance).toBe(220);
    expect(winningDay.dailyTournamentWins).toBe(1);
  });

  test('clan capacity scaling and fixed role quotas', () => {
    // Capacity starts at 25 slots for Lv. 1 and scales to 50 slots at Lv. 20
    expect(getClanMaxMembers(1)).toBe(25);
    expect(getClanMaxMembers(2)).toBe(26);
    expect(getClanMaxMembers(5)).toBe(30);
    expect(getClanMaxMembers(10)).toBe(36);
    expect(getClanMaxMembers(20)).toBe(50);
    expect(getClanMaxMembers(99)).toBe(50);

    for (let lvl = 1; lvl < CLAN_LEVELS.length; lvl++) {
      expect(getClanMaxMembers(lvl + 1)).toBeGreaterThanOrEqual(getClanMaxMembers(lvl));
    }

    // Role quotas are fixed: leader=1, deputy=2, officer=5 (never increased by level or perks)
    expect(CLAN_ROLE_LIMITS.leader).toBe(1);
    expect(CLAN_ROLE_LIMITS.deputy).toBe(2);
    expect(CLAN_ROLE_LIMITS.officer).toBe(5);
    expect(CLAN_ROLE_LIMITS.veteran).toBe(Infinity);
    expect(CLAN_ROLE_LIMITS.member).toBe(Infinity);

    // Succession priority simulation:
    // When leader leaves, deputy with max contribution is selected; if no deputies, fallback to officer, veteran, member
    interface TestMember {
      userId: string;
      role: 'leader' | 'deputy' | 'officer' | 'veteran' | 'member';
      contrib: number;
    }

    const rankOrder = { deputy: 4, officer: 3, veteran: 2, member: 1 };
    const pickSuccessor = (members: TestMember[]) => {
      const candidates = members.filter((m) => m.role !== 'leader');
      if (candidates.length === 0) return null;
      candidates.sort((a, b) => {
        const rankDiff = (rankOrder[b.role] || 0) - (rankOrder[a.role] || 0);
        if (rankDiff !== 0) return rankDiff;
        return b.contrib - a.contrib;
      });
      return candidates[0];
    };

    const roster: TestMember[] = [
      { userId: 'lead_1', role: 'leader', contrib: 100 },
      { userId: 'dep_low', role: 'deputy', contrib: 50 },
      { userId: 'dep_high', role: 'deputy', contrib: 350 },
      { userId: 'off_huge', role: 'officer', contrib: 1000 },
    ];

    // Highest contribution deputy wins over high contribution officer
    const successor = pickSuccessor(roster);
    expect(successor?.userId).toBe('dep_high');

    // If no deputies exist, highest contribution officer becomes leader
    const noDeputiesRoster: TestMember[] = [
      { userId: 'lead_1', role: 'leader', contrib: 100 },
      { userId: 'off_1', role: 'officer', contrib: 200 },
      { userId: 'off_2', role: 'officer', contrib: 600 },
      { userId: 'mem_1', role: 'member', contrib: 900 },
    ];
    const fallbackSuccessor = pickSuccessor(noDeputiesRoster);
    expect(fallbackSuccessor?.userId).toBe('off_2');

    // Custom role icons & labels + announcement metadata in roleLabels
    expect(CLAN_ROLE_ICON_CHOICES.length).toBeGreaterThanOrEqual(15);
    expect(getClanRoleIcon('leader', undefined)).toBe('⚜️');
    expect(getClanRoleIcon('deputy', undefined)).toBe('⚔️');
    const customRoleLabels = {
      leader: 'Верховный босс',
      deputy: 'Генерал',
      __icons: {
        leader: '🐉',
        deputy: '🔥',
      },
      __announcement: 'Фармим китов в 20:00 МСК!',
      __announcementBy: 'Boss',
    };
    expect(getClanRoleIcon('leader', customRoleLabels)).toBe('🐉');
    expect(getClanRoleIcon('deputy', customRoleLabels)).toBe('🔥');
    expect(getClanRoleIcon('officer', customRoleLabels)).toBe('📣');
    expect(getClanRoleLabel('leader', customRoleLabels, 'ru')).toBe('Верховный босс');
    expect(getClanRoleLabel('deputy', customRoleLabels, 'ru')).toBe('Генерал');
  });

  test('enforces 5-branch clan research tree rules: sequential tiers, leader/deputy role check, 15-node cap, and 50% reset refund', () => {
    const coins = createInitialCoins();
    const base = {
      ...createInitialState(),
      syndicateId: 'syn_custom' as const,
      customSyndicate: {
        tag: 'TECH',
        name: 'Tech Syndicate',
        icon: '🧬',
        isFounder: false,
        role: 'member' as const,
      },
      clanXp: 50_000, // Level 20
      clanTreasury: 100_000,
    };

    // Regular member cannot buy clan research
    const memberTry = applyCommand(
      base,
      { type: 'buyClanUpgrade', upgradeId: 'clan_fee_cut' },
      { coins }
    );
    expect(memberTry.ok).toBe(false);

    // Deputy or Leader can research Tier 1, but cannot skip directly to Tier 2
    const deputyState = {
      ...base,
      customSyndicate: {
        ...base.customSyndicate,
        role: 'deputy' as const,
      },
    };
    const skipTierTry = applyCommand(
      deputyState,
      { type: 'buyClanUpgrade', upgradeId: 'clan_trade_2' },
      { coins }
    );
    expect(skipTierTry.ok).toBe(false);

    const tier1Res = applyCommand(
      deputyState,
      { type: 'buyClanUpgrade', upgradeId: 'clan_fee_cut' },
      { coins }
    );
    expect(tier1Res.ok).toBe(true);
    expect(tier1Res.state.clanUpgrades['clan_fee_cut']).toBe(true);

    // Now Tier 2 in trading branch is unlocked
    const tier2Res = applyCommand(
      tier1Res.state,
      { type: 'buyClanUpgrade', upgradeId: 'clan_trade_2' },
      { coins }
    );
    expect(tier2Res.ok).toBe(true);
    expect(tier2Res.state.clanUpgrades['clan_trade_2']).toBe(true);

    // Researching 3 full branches (15 nodes) hits CLAN_MAX_RESEARCH_NODES and blocks the 16th node
    let cur = deputyState;
    const branchesToMax = ['trading', 'mind', 'p2p'] as const;
    for (const branchId of branchesToMax) {
      const nodes = CLAN_UPGRADES.filter((u) => u.branch === branchId).sort((a, b) => a.tier - b.tier);
      for (const node of nodes) {
        const res = applyCommand(cur, { type: 'buyClanUpgrade', upgradeId: node.id }, { coins });
        expect(res.ok).toBe(true);
        cur = res.state;
      }
    }
    expect(Object.keys(cur.clanUpgrades).length).toBe(CLAN_MAX_RESEARCH_NODES);

    // 16th node (whale tier 1) must be rejected due to 15-node strategic cap
    const overCapTry = applyCommand(
      cur,
      { type: 'buyClanUpgrade', upgradeId: 'clan_whale_radar' },
      { coins }
    );
    expect(overCapTry.ok).toBe(false);

    // Resetting research refunds 50% of spent treasury and clears upgrades
    const treasuryBeforeReset = cur.clanTreasury;
    const resetRes = applyCommand(cur, { type: 'resetClanResearch' }, { coins });
    expect(resetRes.ok).toBe(true);
    expect(Object.keys(resetRes.state.clanUpgrades).length).toBe(0);
    expect(resetRes.state.clanTreasury).toBeGreaterThan(treasuryBeforeReset);
  });
});
