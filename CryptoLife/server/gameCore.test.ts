import { describe, expect, test } from 'bun:test';
import { evaluateAchievements } from '../src/core/achievements';
import { sanitizeAndVerifySync } from '../src/core/antiCheat';
import { applyCommand } from '../src/core/commands';
import { BALANCE, getNewsAnalysisCost } from '../src/core/balance';
import {
  ADMIN_ALL_COSMETIC_IDS,
  ADMIN_ALL_UPGRADE_IDS,
  ADMIN_PREMIUM_AVATAR_IDS,
  applyAdminGrantToSnapshot,
  parseAdminUserIds,
} from '../src/core/admin';
import { DONATE_CATALOG, DONATE_CONFIG, PREMIUM_AVATARS } from '../src/core/donate';
import { getSkuRubPrice } from '../src/core/promosAndAds';
import { getListingRoundOutcome } from '../src/core/listing';
import { settleFuturesPositionAtPrice } from '../src/core/futuresSettlement';
import { getTradingChallengeProgress, getTradingChallengeWindow } from '../src/core/tradingChallenge';
import { getClaimableReferralCount, REFERRAL_CONFIG } from '../src/core/referral';
import { hydrateState, parseSave, serializeSave } from '../src/core/save';
import { createCounterRng } from '../src/core/rng';
import {
  canUseSticker,
  formatChatPreviewText,
  formatStickerChatText,
  FREE_STICKER_PACK_ID,
  isStickerTokenSyntax,
  parseStickerChatText,
  STICKER_PACKS,
} from '../src/core/stickers';
import { FEATURE_UNLOCK_ORDER, getUnlockedFeatures } from '../src/core/unlocks';
import {
  buildCandleBuckets,
  CANDLE_TICKS,
  getCoinPriceBounds,
  getCoinPriceDecimals,
  getConsecutiveDirectionStreak,
  getStreakReversalProbability,
  PRICE_HISTORY_LIMIT,
  PRICE_STEP_SCALE,
  sampleStreakBalancedTriangular,
  stepPrices,
} from '../src/core/world';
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
  createInitialCoins,
  createInitialState,
  formatUsdUnit,
  generateSystemScamP2POffers,
  getClanRoleIcon,
  getClanRoleLabel,
  getGrossAssets,
  getNetWorth,
  getShopBonuses,
  getSpotFeeRate,
  getSpotLiquidDepthUsd,
  getTournamentBonusMult,
  hasClan,
} from '../src/utils/gameEngine';
import { closeDb, db, healthCheckDb, withTransaction } from './db';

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

describe('spot, limit & futures anti-abuse', () => {
  test('dust and sub-$10 spot sells cannot farm daily trades or clan XP, and unprofitable sells give no clan XP', () => {
    const coins = createInitialCoins();
    const initial = createInitialState();
    const state = {
      ...initial,
      syndicateId: 'syn_custom',
      customSyndicate: { tag: 'TEST', name: 'Test Clan', icon: '🚀', isFounder: true },
      selectedCoin: 'TON' as const,
      holdings: { ...initial.holdings, TON: 10 },
      avgEntryPrices: { ...initial.avgEntryPrices, TON: 4 },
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

    // Sub-$10 micro-sell (~$6.40) also does not count for trade quests or clan XP
    const microSell = applyCommand(
      dustSell.state,
      { type: 'spotTrade', side: 'sell', qty: 1, nowMs: 1_700_000_005_000 },
      { coins }
    );
    expect(microSell.ok).toBe(true);
    expect(microSell.state.dailyStats.tradesToday).toBe(0);
    expect(microSell.state.stats.tradesCount).toBe(0);
    expect(microSell.state.clanXp).toBe(60);

    // Profitable real sell (>= $10, sold above $4 avg cost) counts trade and grants clan XP
    const realSell = applyCommand(
      microSell.state,
      { type: 'spotTrade', side: 'sell', qty: 2, nowMs: 1_700_000_010_000 },
      { coins }
    );
    expect(realSell.ok).toBe(true);
    expect(realSell.state.dailyStats.tradesToday).toBe(1);
    expect(realSell.state.stats.tradesCount).toBe(1);
    expect(realSell.state.clanXp).toBeGreaterThan(60);

    // Unprofitable real sell (>= $10, sold below $20 avg cost) counts trade but does NOT grant clan XP
    const xpAfterProfit = realSell.state.clanXp;
    const losingSell = applyCommand(
      {
        ...realSell.state,
        avgEntryPrices: { ...realSell.state.avgEntryPrices, TON: 20 },
      },
      { type: 'spotTrade', side: 'sell', qty: 2, nowMs: 1_700_000_015_000 },
      { coins }
    );
    expect(losingSell.ok).toBe(true);
    expect(losingSell.state.dailyStats.tradesToday).toBe(2);
    expect(losingSell.state.clanXp).toBe(xpAfterProfit);
  });

  test('spot buy and sell enforce a 5-second cooldown between market spot trades', () => {
    const coins = createInitialCoins();
    const initial = createInitialState();
    const state = {
      ...initial,
      balance: 1000,
      focus: 100,
      selectedCoin: 'TON' as const,
      holdings: { ...initial.holdings, TON: 10 },
    };

    const firstBuy = applyCommand(
      state,
      { type: 'spotTrade', side: 'buy', qty: 2, nowMs: 1_700_000_000_000 },
      { coins }
    );
    expect(firstBuy.ok).toBe(true);
    expect(firstBuy.state.lastSpotTradeAtMs).toBe(1_700_000_000_000);

    const tooFastSell = applyCommand(
      firstBuy.state,
      { type: 'spotTrade', side: 'sell', qty: 1, nowMs: 1_700_000_004_999 },
      { coins }
    );
    expect(tooFastSell.ok).toBe(false);
    expect(tooFastSell.error).toBe('cooldown');

    const readySell = applyCommand(
      firstBuy.state,
      { type: 'spotTrade', side: 'sell', qty: 1, nowMs: 1_700_000_005_000 },
      { coins }
    );
    expect(readySell.ok).toBe(true);
    expect(readySell.state.lastSpotTradeAtMs).toBe(1_700_000_005_000);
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

  test('bank borrow/repay reject invalid or dust amounts, enforce credit cap, and block micro-repay stress wipe', () => {
    const coins = createInitialCoins();
    const state = { ...createInitialState(), balance: 200, stress: 40 };

    expect(applyCommand(state, { type: 'borrow', amount: -50 }, { coins }).ok).toBe(false);
    expect(applyCommand(state, { type: 'borrow', amount: Number.NaN }, { coins }).ok).toBe(false);
    expect(applyCommand(state, { type: 'repay', amount: -10 }, { coins }).ok).toBe(false);

    const borrowed = applyCommand(state, { type: 'borrow', amount: 500 }, { coins });
    expect(borrowed.ok).toBe(true);
    expect(borrowed.state.debt).toBe(150); // home_box credit cap
    expect(borrowed.state.stress).toBeLessThan(state.stress);

    // Dust repayment (< $1 while debt >= $1) rejected
    const dustRepay = applyCommand(borrowed.state, { type: 'repay', amount: 0.01 }, { coins });
    expect(dustRepay.ok).toBe(false);

    // Small partial repayment ($5 on $150 debt) reduces debt but does NOT grant free stress relief
    const smallRepay = applyCommand(borrowed.state, { type: 'repay', amount: 5 }, { coins });
    expect(smallRepay.ok).toBe(true);
    expect(smallRepay.state.stress).toBe(borrowed.state.stress);

    // Partial $25 repayment on $145 debt still does NOT grant stress relief (blocks borrow-$150 / repay-$20x7 stress wipe)
    const partialRepay = applyCommand(smallRepay.state, { type: 'repay', amount: 25 }, { coins });
    expect(partialRepay.ok).toBe(true);
    expect(partialRepay.state.stress).toBe(smallRepay.state.stress);

    // Full debt payoff (>= $20) restores calm reserve, while net calm over borrow+repay stays negative (cannot farm calm)
    const fullRepay = applyCommand(partialRepay.state, { type: 'repay', amount: 120 }, { coins });
    expect(fullRepay.ok).toBe(true);
    expect(fullRepay.state.debt).toBe(0);
    expect(fullRepay.state.stress).toBeGreaterThan(partialRepay.state.stress);
    expect(fullRepay.state.stress).toBeLessThan(state.stress);
  });

  test('P2P commands block risky micro-dust spam and cap risky spend to offer size', () => {
    const coins = createInitialCoins();
    const state = { ...createInitialState(), balance: 10000, focus: 100 };

    // Risky P2P rejects < $10 micro-spam
    const tinyRisky = applyCommand(state, { type: 'buyRiskyP2P', offerId: 'sc1', amountUsd: 0.05 }, { coins });
    expect(tinyRisky.ok).toBe(false);

    // Escrow P2P < $10 while seller cap > $10 does not farm p2pDealsToday
    const microEscrow = applyCommand(state, { type: 'buyEscrowP2P', sellerId: 's1', amountUsd: 1 }, { coins });
    expect(microEscrow.ok).toBe(true);
    expect(microEscrow.state.dailyStats.p2pDealsToday).toBe(0);
    expect(microEscrow.state.stats.p2pDealsCount).toBe(0);

    // Normal >= $10 Escrow P2P counts as a deal
    const realEscrow = applyCommand(state, { type: 'buyEscrowP2P', sellerId: 's1', amountUsd: 25 }, { coins });
    expect(realEscrow.ok).toBe(true);
    expect(realEscrow.state.dailyStats.p2pDealsToday).toBe(1);
  });

  test('anti-cheat blocks zero-activity seasonBonusPoints inflation and dailyTournamentPnl forgery', () => {
    const coins = createInitialCoins();
    const nowMs = Date.UTC(2026, 11, 9, 12, 0, 0);
    const baseState = {
      ...createInitialState(),
      balance: 250,
      seasonBonusPoints: 100,
      dailyTournamentPnl: 0,
      syndicateId: 'syn_custom',
      customSyndicate: { tag: 'TEST', name: 'Test', icon: '⚔️', isFounder: true },
    } as unknown as Record<string, unknown>;

    // Attempting to inject +450 seasonBonusPoints with zero activity is rejected & clamped
    const bonusTamper = sanitizeAndVerifySync({
      existingState: baseState,
      existingCoins: coins,
      existingUpdatedAtMs: nowMs - 15_000,
      incomingState: { ...baseState, seasonBonusPoints: 550 },
      incomingCoins: coins,
      isInClan: true,
      nowMs,
    });
    expect(bonusTamper.ok).toBe(false);
    expect(bonusTamper.reason).toBe('invalid_payload_values');
    expect(Number(bonusTamper.verifiedState.seasonBonusPoints)).toBe(100);

    // Attempting to inject +300 dailyTournamentPnl with zero activity and no market exposure is rejected
    const pnlTamper = sanitizeAndVerifySync({
      existingState: baseState,
      existingCoins: coins,
      existingUpdatedAtMs: nowMs - 15_000,
      incomingState: { ...baseState, dailyTournamentPnl: 300 },
      incomingCoins: coins,
      isInClan: true,
      nowMs,
    });
    expect(pnlTamper.ok).toBe(false);
    expect(pnlTamper.reason).toBe('invalid_payload_values');
    expect(Number(pnlTamper.verifiedState.dailyTournamentPnl)).toBe(0);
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
    // Legacy v3 stress=-40 clamps to 0 legacy stress -> migrates once to 100 calm reserve
    expect(corrupted.state.stress).toBe(100);
    expect(corrupted.state.stressScaleVersion).toBe(2);
    expect(corrupted.state.day).toBe(1);
    expect(corrupted.state.leverage).toBe(10);
    expect(corrupted.state.holdings.BTC).toBe(0);
    expect(corrupted.state.holdings.ETH).toBe(0);
    expect(corrupted.state.holdings.SOL).toBe(2.5);
    expect(corrupted.state.futuresPos).toBeNull();

    // v5 stressScaleVersion=2 sanitizes negative calm reserve to 0 without inverting
    const corruptedV5 = hydrateState({
      version: 5,
      state: { stress: -40, stressScaleVersion: 2 },
    });
    expect(corruptedV5.state.stress).toBe(0);
    expect(corruptedV5.state.stressScaleVersion).toBe(2);

    // Legacy v4 saves invert once using dynamic maxStress (starter 100 and upgraded 150) and never double-invert
    const migratedStarter = hydrateState({ version: 4, state: { stress: 30 } });
    expect(migratedStarter.state.stress).toBe(70);
    expect(migratedStarter.state.stressScaleVersion).toBe(2);
    const rehydratedStarter = hydrateState({ version: 5, state: migratedStarter.state });
    expect(rehydratedStarter.state.stress).toBe(70);

    const migratedMaxed = hydrateState({
      version: 4,
      state: {
        housingId: 'home_penthouse',
        clothingId: 'cloth_gold',
        ownedClothingIds: ['cloth_rags', 'cloth_gold'],
        upgrades: {
          upg_coffee_machine: true,
          upg_chair: true,
          upg_dual_monitor: true,
        },
        stress: 40,
      },
    });
    expect(migratedMaxed.state.stress).toBe(72); // upgraded maxStress=112 -> 112 - 40 = 72
    expect(migratedMaxed.state.stressScaleVersion).toBe(2);
    const rehydratedMaxed = hydrateState({ version: 5, state: migratedMaxed.state });
    expect(rehydratedMaxed.state.stress).toBe(72);

    // Legacy social/friends migrates to referral tab
    const migratedFriends = hydrateState({
      version: 3,
      state: {
        activeTab: 'social',
        socialSubtab: 'friends' as unknown as 'top',
      },
    });
    expect(migratedFriends.state.activeTab).toBe('referral');

    // Legacy activeTab='p2p' migrates into Market panel with marketTradeTab='p2p' when unlocked (Stage 6 -> 7 trades)
    const migratedP2p = hydrateState({
      version: 3,
      state: {
        activeTab: 'p2p',
        stats: { ...createInitialState().stats, tradesCount: 7 },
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
    expect(granted.state.stress).toBe(100);
    expect(granted.state.stressScaleVersion).toBe(2);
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
    expect(MESSAGE_FRAMES.length).toBe(17);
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

  test('supports purchasing paid sticker packs, validates sticker syntax, and gates locked stickers', () => {
    const coins = createInitialCoins();
    const base = createInitialState();
    expect(STICKER_PACKS.length).toBe(5);
    expect(base.unlockedStickerPacks).toContain(FREE_STICKER_PACK_ID);
    expect(base.unlockedStickerPacks).toContain('pack_funny_emotions');

    // Free starter & funny emotion stickers are allowed by default; paid sticker is locked
    expect(canUseSticker(base.unlockedStickerPacks, 'stk_tothemoon', false)).toBe(true);
    expect(canUseSticker(base.unlockedStickerPacks, 'stk_emo_rofl', false)).toBe(true);
    expect(canUseSticker(base.unlockedStickerPacks, 'stk_lambo', false)).toBe(false);
    expect(canUseSticker(base.unlockedStickerPacks, 'stk_lambo', true)).toBe(true);

    // Valid token vs malformed/spoofed token parsing
    const validToken = formatStickerChatText('stk_lambo');
    expect(isStickerTokenSyntax(validToken)).toBe(true);
    expect(parseStickerChatText(validToken)?.stickerId).toBe('stk_lambo');
    expect(isStickerTokenSyntax('hello [sticker:stk_lambo]')).toBe(true);
    expect(parseStickerChatText('hello [sticker:stk_lambo]')).toBeNull();
    expect(parseStickerChatText('[sticker:nonexistent_id]')).toBeNull();
    expect(formatChatPreviewText(validToken, 'ru')).toContain('Стикер:');

    // Buying Whale VIP sticker pack unlocks it and blocks duplicate purchase
    const bought = applyCommand(
      base,
      {
        type: 'applyVerifiedStarPurchase',
        skuId: 'sku_stk_whale_vip',
        chargeId: 'chg_stk_1',
        nowMs: Date.UTC(2026, 11, 2, 10, 0, 0),
      },
      { coins }
    );
    expect(bought.ok).toBe(true);
    expect(bought.state.unlockedStickerPacks).toContain('pack_whale_vip');
    expect(canUseSticker(bought.state.unlockedStickerPacks, 'stk_lambo', false)).toBe(true);

    const dup = applyCommand(
      bought.state,
      {
        type: 'applyVerifiedStarPurchase',
        skuId: 'sku_stk_whale_vip',
        chargeId: 'chg_stk_2',
        nowMs: Date.UTC(2026, 11, 2, 10, 5, 0),
      },
      { coins }
    );
    expect(dup.ok).toBe(false);
  });

  test('supports purchasing and equipping Stars nickname styles and blocks unowned styles', () => {
    const coins = createInitialCoins();
    const base = createInitialState();
    expect(base.equippedNameStyleId).toBe('name_default');
    expect(base.unlockedNameStyles).toContain('name_default');

    // Cannot equip locked nickname style
    const lockedRes = applyCommand(
      base,
      { type: 'equipNameStyle', styleId: 'name_satoshi_royal' },
      { coins }
    );
    expect(lockedRes.ok).toBe(false);

    // Purchasing Stars SKU unlocks and auto-equips style
    const bought = applyCommand(
      base,
      {
        type: 'applyVerifiedStarPurchase',
        skuId: 'sku_name_gold_shimmer',
        chargeId: 'chg_name_1',
        nowMs: Date.UTC(2026, 11, 2, 11, 0, 0),
      },
      { coins }
    );
    expect(bought.ok).toBe(true);
    expect(bought.state.unlockedNameStyles).toContain('name_gold_shimmer');
    expect(bought.state.equippedNameStyleId).toBe('name_gold_shimmer');

    // Switching back to classic works
    const classic = applyCommand(
      bought.state,
      { type: 'equipNameStyle', styleId: 'name_default' },
      { coins }
    );
    expect(classic.ok).toBe(true);
    expect(classic.state.equippedNameStyleId).toBe('name_default');
  });
});

describe('10-stage progressive newbie unlocks & 5-step beginner tutorial', () => {
  test('gates all 10 progressive stages strictly sequentially, unlocks Clans at Stage 4, Staking at Stage 5, Grid Bot at Stage 8, and blocks windfall mass-unlocks', () => {
    const coins = createInitialCoins();
    const fresh = createInitialState();
    expect(FEATURE_UNLOCK_ORDER).toEqual([
      'bank',
      'limit_orders',
      'social',
      'clans',
      'staking',
      'p2p',
      'options',
      'grid_bot',
      'listing',
      'futures',
    ]);

    const atStart = getUnlockedFeatures(fresh, coins);
    for (const key of FEATURE_UNLOCK_ORDER) {
      expect(atStart[key]).toBe(false);
    }

    // Even a lucky $50,000 windfall on 1 single trade only unlocks Stage 1 (bank) — never the whole game
    const windfallOneTrade = getUnlockedFeatures(
      { ...fresh, balance: 50_000, day: 10, stats: { ...fresh.stats, tradesCount: 1 } },
      coins
    );
    expect(windfallOneTrade.bank).toBe(true);
    expect(windfallOneTrade.limit_orders).toBe(false);
    expect(windfallOneTrade.staking).toBe(false);
    expect(windfallOneTrade.grid_bot).toBe(false);
    expect(windfallOneTrade.futures).toBe(false);
    expect(windfallOneTrade.clans).toBe(false);

    // Completing 2 spot trades unlocks limit_orders (Stage 2), while social (Stage 3) remains locked
    const stageTwo = getUnlockedFeatures(
      { ...fresh, balance: 120, stats: { ...fresh.stats, tradesCount: 2 } },
      coins
    );
    expect(stageTwo.bank).toBe(true);
    expect(stageTwo.limit_orders).toBe(true);
    expect(stageTwo.social).toBe(false);

    // Hands-on mastery in limit orders unlocks social (Stage 3), and Clans (Stage 4) stays locked until 5 trades or housing upgrade
    const stageThree = getUnlockedFeatures(
      {
        ...fresh,
        stats: { ...fresh.stats, tradesCount: 2 },
        spotLimitOrders: [
          {
            id: 'l1',
            coinId: 'BTC',
            side: 'buy',
            qty: 0.001,
            targetPrice: 50000,
            lockedUsd: 50,
            createdDay: 1,
            createdAtMs: 1000,
          },
        ],
      },
      coins
    );
    expect(stageThree.social).toBe(true);
    expect(stageThree.clans).toBe(false);

    // Early Clans unlock at Stage 4 via 5 trades; Staking (Stage 5) still locked on starter housing
    const stageFourClans = getUnlockedFeatures(
      { ...fresh, stats: { ...fresh.stats, tradesCount: 5 } },
      coins
    );
    expect(stageFourClans.social).toBe(true);
    expect(stageFourClans.clans).toBe(true);
    expect(stageFourClans.staking).toBe(false);
    expect(stageFourClans.p2p).toBe(false);

    // Stage 5 Staking unlocks at 6 trades (or housing upgrade after Clans); Grid Bot stays locked until Stage 8
    const stageFiveStaking = getUnlockedFeatures(
      { ...fresh, stats: { ...fresh.stats, tradesCount: 6 } },
      coins
    );
    expect(stageFiveStaking.staking).toBe(true);
    expect(stageFiveStaking.p2p).toBe(false);
    expect(stageFiveStaking.grid_bot).toBe(false);

    // Stage 8 Grid Bot unlocks at 10 trades (after Options); Listing stays locked until 11 trades
    const stageEightGrid = getUnlockedFeatures(
      { ...fresh, stats: { ...fresh.stats, tradesCount: 10 } },
      coins
    );
    expect(stageEightGrid.options).toBe(true);
    expect(stageEightGrid.grid_bot).toBe(true);
    expect(stageEightGrid.listing).toBe(false);

    // Full progressive chain via incremental trades opens all 10 stages by 12 trades
    const allUnlocked = getUnlockedFeatures(
      { ...fresh, stats: { ...fresh.stats, tradesCount: 12 } },
      coins
    );
    for (const key of FEATURE_UNLOCK_ORDER) {
      expect(allUnlocked[key]).toBe(true);
    }
  });

  test('provides 5 live beginner tutorial steps (including Boost Vault) and context tours for all 22 screens including Staking & Grid Bot', () => {
    expect(TUTORIAL_STEPS).toBe(5);
    expect(TUTORIAL_CONTENT.length).toBe(TUTORIAL_STEPS);
    for (const item of TUTORIAL_CONTENT) {
      expect(item.ruTitle.length).toBeGreaterThan(5);
      expect(item.enTitle.length).toBeGreaterThan(5);
      expect(item.ruBody.length).toBeGreaterThan(20);
      expect(item.enBody.length).toBeGreaterThan(20);
    }
    expect(TUTORIAL_CONTENT[4].ruTitle).toContain('Склад');
    expect(TUTORIAL_CONTENT[4].enTitle).toContain('Boost Vault');
    const contexts = Object.values(CONTEXT_TOURS);
    expect(contexts.length).toBe(22);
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
    expect(CONTEXT_TOURS.home.some((s) => s.ruTitle.includes('Склад'))).toBe(true);
    expect(CONTEXT_TOURS['social:season'].some((s) => s.ruTitle.includes('Склад'))).toBe(true);
    expect(CONTEXT_TOURS['market:whales'].length).toBeGreaterThanOrEqual(3);
    expect(CONTEXT_TOURS['market:whales'].some((s) => s.ruBody.includes(':50'))).toBe(true);
    expect(CONTEXT_TOURS['market:staking'].length).toBeGreaterThanOrEqual(2);
    expect(CONTEXT_TOURS['market:grid'].length).toBeGreaterThanOrEqual(2);
    expect(TUTORIAL_CONTENT[0].practiceScenario).toBe('spot');
    expect(CONTEXT_TOURS['market:spot'].some((s) => s.practiceScenario === 'spot')).toBe(true);
    expect(CONTEXT_TOURS['market:limit'].some((s) => s.practiceScenario === 'limit')).toBe(true);
    expect(CONTEXT_TOURS['market:futures'].some((s) => s.practiceScenario === 'futures')).toBe(true);
    expect(CONTEXT_TOURS['market:options'].some((s) => s.practiceScenario === 'options')).toBe(true);
    expect(CONTEXT_TOURS['market:listing'].some((s) => s.practiceScenario === 'listing')).toBe(true);
  });

  test('scales news analysis cost dynamically with player net worth ($3 / $5 / $10 / $15)', () => {
    expect(getNewsAnalysisCost(50)).toBe(3);
    expect(getNewsAnalysisCost(249)).toBe(3);
    expect(getNewsAnalysisCost(250)).toBe(5);
    expect(getNewsAnalysisCost(599)).toBe(5);
    expect(getNewsAnalysisCost(600)).toBe(10);
    expect(getNewsAnalysisCost(1499)).toBe(10);
    expect(getNewsAnalysisCost(1500)).toBe(BALANCE.news.analysisCost);

    const coins = createInitialCoins();
    const rookie = {
      ...createInitialState(),
      balance: 80,
      energy: 80,
    };
    const res = applyCommand(rookie, { type: 'analyzeNews' }, { coins, nowMs: 1_700_000_000_000 });
    expect(res.ok).toBe(true);
    expect(res.state.balance).toBe(77);
    expect(res.state.newsAnalyzedIds.length).toBe(1);

    const whale = {
      ...createInitialState(),
      balance: 2000,
      energy: 80,
    };
    const whaleRes = applyCommand(whale, { type: 'analyzeNews' }, { coins, nowMs: 1_700_000_000_000 });
    expect(whaleRes.ok).toBe(true);
    expect(whaleRes.state.balance).toBe(1985);
    expect(whaleRes.state.newsAnalyzedIds.length).toBe(1);
  });

  test('referral rewards allow unlimited lifetime invitees while enforcing daily UTC cap and cooldown', () => {
    const coins = createInitialCoins();
    const day1Start = Date.UTC(2026, 11, 10, 10, 0, 0);
    const day2Start = Date.UTC(2026, 11, 11, 10, 0, 0);

    const invitees = Array.from({ length: 5 }, (_, idx) => ({
      id: `inv_${idx + 1}`,
      nick: `Friend${idx + 1}`,
      joinedAtMs: day1Start - 86_400_000,
      tradesCount: 5,
      day: 3,
      netWorth: 250,
      qualified: true,
      rewardClaimed: false,
    }));

    // Player already claimed 25 lifetime referrals (> old 20 cap) and has 5 new qualified invitees
    let state = {
      ...createInitialState(),
      referral: {
        ...createInitialState().referral,
        invitees,
        claimedMilestoneIds: ['ref_m1', 'ref_m3', 'ref_m5', 'ref_m10'],
        totalClaimedInvitees: 25,
        dailyClaimsCount: 0,
        dailyClaimsDate: '2026-12-10',
        lastClaimAtMs: 0,
      },
    };

    expect(getClaimableReferralCount(state, 500, day1Start)).toBe(1);

    // 3 claims succeed on day 1 (spaced past 10m cooldown) -> reaches 28 lifetime claims
    for (let i = 0; i < REFERRAL_CONFIG.maxClaimsPerUtcDay; i++) {
      const t = day1Start + i * (REFERRAL_CONFIG.claimCooldownMs + 5_000);
      const res = applyCommand(
        state,
        { type: 'claimInviterReward', inviteeId: `inv_${i + 1}`, nowMs: t },
        { coins }
      );
      expect(res.ok).toBe(true);
      state = res.state;
    }
    expect(state.referral.totalClaimedInvitees).toBe(28);
    expect(state.referral.dailyClaimsCount).toBe(3);

    // 4th claim on same UTC day is blocked by daily limit even past cooldown
    const sameDayBlockedTime = day1Start + 4 * (REFERRAL_CONFIG.claimCooldownMs + 5_000);
    const sameDayBlocked = applyCommand(
      state,
      { type: 'claimInviterReward', inviteeId: 'inv_4', nowMs: sameDayBlockedTime },
      { coins }
    );
    expect(sameDayBlocked.ok).toBe(false);
    expect(sameDayBlocked.error).toBe('limit');
    expect(getClaimableReferralCount(state, 500, sameDayBlockedTime)).toBe(0);

    // Next UTC day resets daily quota and lets player claim #29 with no lifetime ceiling
    expect(getClaimableReferralCount(state, 500, day2Start)).toBe(1);
    const nextDayClaim = applyCommand(
      state,
      { type: 'claimInviterReward', inviteeId: 'inv_4', nowMs: day2Start },
      { coins }
    );
    expect(nextDayClaim.ok).toBe(true);
    expect(nextDayClaim.state.referral.totalClaimedInvitees).toBe(29);
    expect(nextDayClaim.state.referral.dailyClaimsCount).toBe(1);

    // Cooldown immediately blocks #30 right after #29
    const cooldownBlocked = applyCommand(
      nextDayClaim.state,
      { type: 'claimInviterReward', inviteeId: 'inv_5', nowMs: day2Start + 60_000 },
      { coins }
    );
    expect(cooldownBlocked.ok).toBe(false);
    expect(cooldownBlocked.error).toBe('busy');
  });

  test('enforces strict story-interleaved purchases across clothing, housing, and cars plus economy-free story', () => {
    const coins = createInitialCoins();
    const s0 = { ...createInitialState(), balance: 1_000_000 };
    expect(s0.activeTab).toBe('home');

    // Cannot buy 2nd car (#2 car_moped) or 2nd housing (#2 home_basement) before Ch.2 clothing (cloth_hoodie)
    const prematureMoped = applyCommand(s0, { type: 'buyCar', id: 'car_moped' }, { coins });
    expect(prematureMoped.ok).toBe(false);
    expect(prematureMoped.error).toBe('locked');

    const prematureHome = applyCommand(s0, { type: 'buyHousing', id: 'home_basement' }, { coins });
    expect(prematureHome.ok).toBe(false);
    expect(prematureHome.error).toBe('locked');

    // Cannot skip from cloth_rags directly to cloth_hoodie or cloth_street
    expect(applyCommand(s0, { type: 'buyClothing', id: 'cloth_hoodie' }, { coins }).ok).toBe(false);
    expect(applyCommand(s0, { type: 'buyClothing', id: 'cloth_street' }, { coins }).ok).toBe(false);

    const cl1 = applyCommand(s0, { type: 'buyClothing', id: 'cloth_beanie' }, { coins });
    expect(cl1.ok).toBe(true);
    expect(cl1.state.clothingId).toBe('cloth_beanie');
    expect(cl1.state.ownedClothingIds).toContain('cloth_beanie');

    // Still blocked until cloth_hoodie (Ch.2) is bought
    expect(applyCommand(cl1.state, { type: 'buyCar', id: 'car_moped' }, { coins }).ok).toBe(false);

    const cl2 = applyCommand(cl1.state, { type: 'buyClothing', id: 'cloth_hoodie' }, { coins });
    expect(cl2.ok).toBe(true);
    expect(cl2.state.clothingId).toBe('cloth_hoodie');

    // Cannot skip from car_none directly to car_beater (#3); car_moped (#2, Ch.3) unlocks now
    expect(applyCommand(cl2.state, { type: 'buyCar', id: 'car_beater' }, { coins }).ok).toBe(false);
    const c1 = applyCommand(cl2.state, { type: 'buyCar', id: 'car_moped' }, { coins });
    expect(c1.ok).toBe(true);
    expect(c1.state.carId).toBe('car_moped');

    // After buying car_moped (#2), trying to buy 3rd car (#3 car_beater) is blocked until 2nd housing (#2 home_basement) is bought
    const prematureCar3 = applyCommand(c1.state, { type: 'buyCar', id: 'car_beater' }, { coins });
    expect(prematureCar3.ok).toBe(false);
    expect(prematureCar3.error).toBe('locked');

    // Cannot skip from home_box directly to home_dorm (#3) or home_penthouse (#8)
    expect(applyCommand(c1.state, { type: 'buyHousing', id: 'home_dorm' }, { coins }).ok).toBe(false);
    expect(applyCommand(c1.state, { type: 'buyHousing', id: 'home_penthouse' }, { coins }).ok).toBe(false);
    const h1 = applyCommand(c1.state, { type: 'buyHousing', id: 'home_basement' }, { coins });
    expect(h1.ok).toBe(true);
    expect(h1.state.housingId).toBe('home_basement');

    // Now 3rd car (#3 car_beater) unlocks in story order
    const c2 = applyCommand(h1.state, { type: 'buyCar', id: 'car_beater' }, { coins });
    expect(c2.ok).toBe(true);
    expect(c2.state.carId).toBe('car_beater');

    // Can re-equip previously owned clothing without losing highest tier bonus
    const eq0 = applyCommand(c2.state, { type: 'equipClothing', id: 'cloth_rags' }, { coins });
    expect(eq0.ok).toBe(true);
    expect(eq0.state.clothingId).toBe('cloth_rags');
    expect(getShopBonuses(eq0.state).maxFocusBonus).toBe(getShopBonuses(c2.state).maxFocusBonus);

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
    // When leader leaves, the Deputy who has been in the clan longest (earliest joinedAtMs) is selected;
    // if no deputies exist, fallback to highest rank then longest tenure.
    interface TestMember {
      userId: string;
      role: 'leader' | 'deputy' | 'officer' | 'veteran' | 'member';
      joinedAtMs: number;
      contrib: number;
    }

    const rankOrder = { deputy: 4, officer: 3, veteran: 2, member: 1 };
    const pickSuccessor = (members: TestMember[]) => {
      const candidates = members.filter((m) => m.role !== 'leader');
      if (candidates.length === 0) return null;
      candidates.sort((a, b) => {
        const rankDiff = (rankOrder[b.role] || 0) - (rankOrder[a.role] || 0);
        if (rankDiff !== 0) return rankDiff;
        if (a.joinedAtMs !== b.joinedAtMs) return a.joinedAtMs - b.joinedAtMs;
        return b.contrib - a.contrib;
      });
      return candidates[0];
    };

    const roster: TestMember[] = [
      { userId: 'lead_1', role: 'leader', joinedAtMs: 1000, contrib: 100 },
      { userId: 'dep_newer_rich', role: 'deputy', joinedAtMs: 5000, contrib: 900 },
      { userId: 'dep_oldest', role: 'deputy', joinedAtMs: 2000, contrib: 50 },
      { userId: 'off_oldest', role: 'officer', joinedAtMs: 1500, contrib: 1000 },
    ];

    // Longest-tenured deputy wins over newer deputy and older officer
    const successor = pickSuccessor(roster);
    expect(successor?.userId).toBe('dep_oldest');

    // If no deputies exist, longest-tenured officer becomes leader
    const noDeputiesRoster: TestMember[] = [
      { userId: 'lead_1', role: 'leader', joinedAtMs: 1000, contrib: 100 },
      { userId: 'off_newer', role: 'officer', joinedAtMs: 4000, contrib: 600 },
      { userId: 'off_oldest', role: 'officer', joinedAtMs: 2000, contrib: 200 },
      { userId: 'mem_oldest', role: 'member', joinedAtMs: 1200, contrib: 900 },
    ];
    const fallbackSuccessor = pickSuccessor(noDeputiesRoster);
    expect(fallbackSuccessor?.userId).toBe('off_oldest');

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

  test('mini-game prestige achievements unlock at exact thresholds and tgNotificationsEnabled hydrates cleanly', () => {
    const coins = createInitialCoins();
    const base = createInitialState();
    expect(base.tgNotificationsEnabled).toBe(true);

    const hydratedOff = hydrateState({
      state: {
        tgNotificationsEnabled: false,
        stats: {
          ...base.stats,
          mafiaWins: 3,
          mafiaGames: 5,
          battleshipWins: 5,
          battleshipGames: 6,
          battleshipBotWins: 2,
        },
      },
      coins,
    });
    expect(hydratedOff.state.tgNotificationsEnabled).toBe(false);
    expect(hydratedOff.state.stats.mafiaWins).toBe(3);
    expect(hydratedOff.state.stats.battleshipWins).toBe(5);
    expect(hydratedOff.state.stats.battleshipBotWins).toBe(2);

    // Evaluate achievements at 5 battleship wins + 3 mafia wins -> unlocks a7, a8, a9 (a10 needs 5 mafia wins)
    const evalRes = evaluateAchievements(hydratedOff.state, coins, 'Tester', Date.now());
    expect(evalRes.upgrades['ach_a7']).toBe(true);
    expect(evalRes.upgrades['ach_a8']).toBe(true);
    expect(evalRes.upgrades['ach_a9']).toBe(true);
    expect(evalRes.upgrades['ach_a10']).toBeUndefined();
    expect(evalRes.balance).toBe(hydratedOff.state.balance);

    // Reaching 5 Mafia wins unlocks a10 with zero cash inflation
    const at5Mafia = evaluateAchievements(
      { ...evalRes, stats: { ...evalRes.stats, mafiaWins: 5 } },
      coins,
      'Tester',
      Date.now()
    );
    expect(at5Mafia.upgrades['ach_a10']).toBe(true);
    expect(at5Mafia.balance).toBe(hydratedOff.state.balance);
  });
});

describe('8-tick candle formation & $0.0001 unit price precision', () => {
  test('CANDLE_TICKS is 8, history limit holds 18 full candles, and buildCandleBuckets freezes closed candles while updating live bucket', () => {
    expect(CANDLE_TICKS).toBe(8);
    expect(PRICE_HISTORY_LIMIT).toBe(144);

    // 3 ticks of bucket 0 (partial leading bucket) + 8 ticks of bucket 1 + 8 ticks of bucket 2 + 2 live ticks of bucket 3
    // tickSeq = 26 -> indices: 6..26 (length 21) -> bucketId = Math.floor(tickIdx / 8)
    // bucket 0: 6,7 (2 pts - dropped!)
    // bucket 1: 8..15 (8 pts)
    // bucket 2: 16..23 (8 pts)
    // bucket 3: 24..26 (3 pts - live)
    const series = [
      90, 91, // bucket 0 (partial left remnant)
      100, 104, 98, 102, 101, 105, 99, 103, // bucket 1 (8 ticks)
      106, 108, 102, 107, 109, 104, 105, 110, // bucket 2 (8 ticks)
      111, 115, 112, // bucket 3 (live)
    ];
    const candles = buildCandleBuckets(series, 26, CANDLE_TICKS);
    expect(candles).toHaveLength(3);
    expect(candles[0]).toEqual({
      open: 100,
      high: 105,
      low: 98,
      close: 103,
      isLive: false,
    });
    expect(candles[1]).toEqual({
      open: 103, // chained from prevClose
      high: 110,
      low: 102,
      close: 110,
      isLive: false,
    });
    expect(candles[2]).toEqual({
      open: 110,
      high: 115,
      low: 110,
      close: 112,
      isLive: true,
    });

    // Adding the 4th tick into the live bucket does not mutate closed candles
    const nextCandles = buildCandleBuckets([...series, 108], 27, CANDLE_TICKS);
    expect(nextCandles).toHaveLength(3);
    expect(nextCandles[0]).toEqual(candles[0]);
    expect(nextCandles[1]).toEqual(candles[1]);
    expect(nextCandles[2].close).toBe(108);
    expect(nextCandles[2].isLive).toBe(true);
  });

  test('unit prices preserve ten-thousandths ($0.0001) for >= $0.01 coins and 6-7 decimals for sub-cent meme coins', () => {
    expect(getCoinPriceDecimals(62000)).toBe(4);
    expect(getCoinPriceDecimals(6.4)).toBe(4);
    expect(getCoinPriceDecimals(0.16)).toBe(4);
    expect(getCoinPriceDecimals(0.0012)).toBe(6);
    expect(getCoinPriceDecimals(0.00024)).toBe(7);

    expect(formatUsdUnit(145.1234)).toBe('$145.1234');
    expect(formatUsdUnit(0.4815)).toBe('$0.4815');
    expect(formatUsdUnit(0.001234)).toBe('$0.001234');

    const bounds = getCoinPriceBounds('TON');
    expect(Math.round(bounds.ceiling * 10000)).toBe(Math.round(bounds.base * 1.6 * 10000));

    // stepPrices retains 4th decimal place on $0.14 TRX and $6.40 TON
    const rng = createCounterRng(42, 0);
    let coins = createInitialCoins(rng);
    expect(coins[0].history.length).toBe(144);
    for (let i = 0; i < 10; i++) {
      coins = stepPrices(
        coins,
        { walk: true, newsChanged: false, whale: { isActive: false, coinId: 'BTC', direction: 'pump' } },
        rng
      );
    }
    const hasSubCentPrecision = coins.some((c) => {
      if (c.price < 0.01) return false;
      const frac = Math.round((c.price * 10000) % 100);
      return frac !== 0;
    });
    expect(hasSubCentPrecision).toBe(true);

    // createLimitOrder preserves $0.0001 precision on >= $0.01 coins
    const base = { ...createInitialState(), balance: 1000, selectedCoin: 'XRP' as const };
    const xrpPrice = coins.find((c) => c.id === 'XRP')!.price;
    const preciseTarget = Number((xrpPrice * 0.98 + 0.0001).toFixed(4));
    const placed = applyCommand(
      base,
      { type: 'createLimitOrder', side: 'buy', qty: 100, targetPrice: preciseTarget, nowMs: 1_700_000_000_000 },
      { coins }
    );
    expect(placed.ok).toBe(true);
    expect(placed.state.spotLimitOrders[0].targetPrice).toBe(preciseTarget);
  });

  test('streak-balanced price steps increase reversal odds after >=2 consecutive ticks and trim step scale', () => {
    expect(PRICE_STEP_SCALE).toBe(0.06);

    expect(getConsecutiveDirectionStreak([100])).toEqual({ dir: 0, streak: 0 });
    expect(getConsecutiveDirectionStreak([100, 100])).toEqual({ dir: 0, streak: 0 });
    expect(getConsecutiveDirectionStreak([100, 101])).toEqual({ dir: 1, streak: 1 });
    expect(getConsecutiveDirectionStreak([100, 101, 102])).toEqual({ dir: 1, streak: 2 });
    expect(getConsecutiveDirectionStreak([105, 103, 102, 100])).toEqual({ dir: -1, streak: 3 });
    expect(getConsecutiveDirectionStreak([100, 101, 102], 103)).toEqual({ dir: 1, streak: 3 });

    const p1 = getStreakReversalProbability(1);
    const p2 = getStreakReversalProbability(2);
    const p3 = getStreakReversalProbability(3);
    const p4 = getStreakReversalProbability(4);
    const p5 = getStreakReversalProbability(5);
    expect(p1).toBe(0.5);
    expect(p2).toBeCloseTo(0.525, 6);
    expect(p3).toBeCloseTo(0.54, 6);
    expect(p4).toBeCloseTo(0.555, 6);
    expect(p5).toBeCloseTo(0.57, 6);
    expect(getStreakReversalProbability(40)).toBeCloseTo(0.9, 6);

    // Uniform sweep across 1000 points verifies exact reversal fraction and bounds [-0.5, +0.5]
    let upStreakDownCount = 0;
    let downStreakUpCount = 0;
    const N = 1000;
    for (let i = 0; i < N; i++) {
      const u = (i + 0.5) / N;
      const triUp = sampleStreakBalancedTriangular(u, 1, 3);
      const triDown = sampleStreakBalancedTriangular(u, -1, 3);
      expect(triUp).toBeGreaterThanOrEqual(-0.5);
      expect(triUp).toBeLessThanOrEqual(0.5);
      expect(triDown).toBeGreaterThanOrEqual(-0.5);
      expect(triDown).toBeLessThanOrEqual(0.5);
      if (triUp < 0) upStreakDownCount++;
      if (triDown > 0) downStreakUpCount++;
    }
    expect(upStreakDownCount / N).toBeCloseTo(p3, 2);
    expect(downStreakUpCount / N).toBeCloseTo(p3, 2);
  });
});

describe('server DB transaction & health reliability', () => {
  test('withTransaction commits on success, rolls back on error, and healthCheckDb succeeds', async () => {
    const prevPgliteDir = process.env.PGLITE_DIR;
    process.env.PGLITE_DIR = 'memory://cryptobomzh-tx-test';
    try {
      await closeDb();
      expect(await healthCheckDb(8000)).toBe(true);
      await db.exec(`create table if not exists tx_probe (id integer primary key, note text not null)`);

      // Rollback case
      let caught = false;
      try {
        await withTransaction(async (tx) => {
          await tx.query(`insert into tx_probe (id, note) values ($1, $2)`, [1, 'should_rollback']);
          throw new Error('forced_failure');
        });
      } catch {
        caught = true;
      }
      expect(caught).toBe(true);
      const afterRollback = await db.query<{ id: number }>(`select id from tx_probe where id = 1`);
      expect(afterRollback.rows).toHaveLength(0);

      // Commit case
      await withTransaction(async (tx) => {
        await tx.query(`insert into tx_probe (id, note) values ($1, $2)`, [2, 'committed']);
      });
      const afterCommit = await db.query<{ note: string }>(`select note from tx_probe where id = 2`);
      expect(afterCommit.rows).toEqual([{ note: 'committed' }]);
    } finally {
      await closeDb();
      if (prevPgliteDir === undefined) delete process.env.PGLITE_DIR;
      else process.env.PGLITE_DIR = prevPgliteDir;
    }
  });
});

describe('Stars top-up SKUs & wallet credit', () => {
  test('applyVerifiedStarPurchase credits starsBalance for stars packs without inflating totalStarsSpent and enforces idempotency', () => {
    const coins = createInitialCoins();
    const base = {
      ...createInitialState(),
      donate: {
        ...createInitialState().donate,
        starsBalance: 25,
        totalStarsSpent: 40,
      },
    };

    const starPacks = DONATE_CATALOG.filter((s) => s.category === 'stars');
    expect(starPacks.map((s) => s.id)).toEqual([
      'sku_stars_50',
      'sku_stars_100',
      'sku_stars_250',
      'sku_stars_500',
      'sku_stars_1000',
      'sku_stars_2500',
      'sku_stars_5000',
    ]);
    expect(starPacks.map((s) => getSkuRubPrice(s.stars))).toEqual([99, 199, 499, 999, 1999, 4999, 9999]);

    const res = applyCommand(
      base,
      {
        type: 'applyVerifiedStarPurchase',
        skuId: 'sku_stars_100',
        chargeId: 'yk_topup_100',
        nowMs: 1_700_000_000_000,
      },
      { coins }
    );
    expect(res.ok).toBe(true);
    expect(res.state.donate.starsBalance).toBe(125);
    expect(res.state.donate.totalStarsSpent).toBe(40);
    expect(res.state.donate.claimedChargeIds).toContain('yk_topup_100');

    // Duplicate chargeId must be rejected idempotently
    const dup = applyCommand(
      res.state,
      {
        type: 'applyVerifiedStarPurchase',
        skuId: 'sku_stars_100',
        chargeId: 'yk_topup_100',
        nowMs: 1_700_000_005_000,
      },
      { coins }
    );
    expect(dup.ok).toBe(false);
    expect(dup.state.donate.starsBalance).toBe(125);
  });

  test('Starter Pack grants cash, 24h VIP + 24h Energy Reserve once per account', () => {
    const coins = createInitialCoins();
    const nowMs = Date.UTC(2026, 11, 15, 12, 0, 0);
    const base = { ...createInitialState(), balance: 100 };

    const first = applyCommand(
      base,
      {
        type: 'applyVerifiedStarPurchase',
        skuId: 'sku_starter_pack',
        chargeId: 'chg_starter_1',
        nowMs,
      },
      { coins }
    );
    expect(first.ok).toBe(true);
    expect(first.state.balance).toBe(1100);
    expect(first.state.donate.starterPackClaimed).toBe(true);
    expect(first.state.donate.activeBoosts['boost_vip_7d']).toBe(nowMs + 24 * 3600 * 1000);
    expect(first.state.donate.activeBoosts['boost_energy_24h']).toBe(nowMs + 24 * 3600 * 1000);

    // Must reject a second claim even with a different chargeId
    const second = applyCommand(
      first.state,
      {
        type: 'applyVerifiedStarPurchase',
        skuId: 'sku_starter_pack',
        chargeId: 'chg_starter_2',
        nowMs: nowMs + 10_000,
      },
      { coins }
    );
    expect(second.ok).toBe(false);
    expect(second.error).toBe('already');
  });
});

describe('live futures TP/SL edit & 1-tap Breakeven lock', () => {
  test('updates TP/SL live, guards Breakeven when ROE < +2%, and preserves negative SL across hydrateState', () => {
    const coins = createInitialCoins();
    const btc = coins.find((c) => c.id === 'BTC')!;
    const base = { ...createInitialState(), balance: 500, focus: 100, selectedCoin: 'BTC' as const };

    const opened = applyCommand(
      base,
      { type: 'openFutures', side: 'long', margin: 100, leverage: 10, tpPct: 25, slPct: 15 },
      { coins }
    );
    expect(opened.ok).toBe(true);
    expect(opened.state.futuresPos?.slPct).toBe(15);

    // Breakeven blocked when position ROE is near 0% (< +2%)
    const earlyBe = applyCommand(
      opened.state,
      { type: 'updateFuturesTpSl', tpPct: 25, slPct: -0.5, breakeven: true },
      { coins }
    );
    expect(earlyBe.ok).toBe(false);
    expect(earlyBe.error).toBe('locked');

    // Manual live edit succeeds without closing position
    const edited = applyCommand(
      opened.state,
      { type: 'updateFuturesTpSl', tpPct: 40, slPct: 8 },
      { coins }
    );
    expect(edited.ok).toBe(true);
    expect(edited.state.futuresPos?.tpPct).toBe(40);
    expect(edited.state.futuresPos?.slPct).toBe(8);

    // Price rises +1% on x10 -> ROE +10% >= +2% -> Breakeven lock (-0.5 SL -> +0.5% ROE) succeeds
    const upCoins = coins.map((c) => (c.id === 'BTC' ? { ...c, price: btc.price * 1.01 } : c));
    const beLocked = applyCommand(
      edited.state,
      { type: 'updateFuturesTpSl', tpPct: 40, slPct: -0.5, breakeven: true },
      { coins: upCoins }
    );
    expect(beLocked.ok).toBe(true);
    expect(beLocked.state.futuresPos?.slPct).toBe(-0.5);

    // hydrateState must preserve negative breakeven slPct instead of clamping to 1
    const hydrated = hydrateState({ version: 4, state: beLocked.state, coins: upCoins });
    expect(hydrated.state.futuresPos?.slPct).toBe(-0.5);

    // Even if ROE temporarily dips below +2%, player can still adjust TP while preserving breakeven SL (-0.5)
    const dipCoins = coins.map((c) => (c.id === 'BTC' ? { ...c, price: btc.price * 1.001 } : c));
    const tpAdjusted = applyCommand(
      beLocked.state,
      { type: 'updateFuturesTpSl', tpPct: 60, slPct: -0.5 },
      { coins: dipCoins }
    );
    expect(tpAdjusted.ok).toBe(true);
    expect(tpAdjusted.state.futuresPos?.tpPct).toBe(60);
    expect(tpAdjusted.state.futuresPos?.slPct).toBe(-0.5);
  });
});

describe('audit regression guards: exploits, accounting, balance', () => {
  test('buyRiskyP2P enforces per-offer USD cap and blocks infinite offer spamming', () => {
    const coins = createInitialCoins();
    const base = { ...createInitialState(), balance: 50_000, focus: 100 };
    const offers = generateSystemScamP2POffers(base.day, 0);
    expect(offers.length).toBeGreaterThan(0);
    const offer = offers[0];
    const coin = coins.find((c) => c.id === offer.coinId)!;
    const maxOfferUsd = Number(Math.max(10, offer.qty * coin.price * offer.priceMult).toFixed(2));

    const first = applyCommand(
      base,
      { type: 'buyRiskyP2P', offerId: offer.id, amountUsd: maxOfferUsd + 500 },
      { coins }
    );
    expect(first.ok).toBe(true);
    expect(first.state.p2pSellerUsedToday[offer.id]).toBe(maxOfferUsd);

    const second = applyCommand(
      { ...first.state, focus: 100, stress: 100 },
      { type: 'buyRiskyP2P', offerId: offer.id, amountUsd: 50 },
      { coins }
    );
    expect(second.ok).toBe(false);
    expect(second.error).toBe('limit');
  });

  test('spotTrade preserves avgEntryPrices when an open P2P sell order holds the same coin', () => {
    const coins = createInitialCoins();
    const sol = coins.find((c) => c.id === 'SOL')!;
    const nowMs = Date.UTC(2026, 11, 20, 12, 0, 0);
    const state = {
      ...createInitialState(),
      selectedCoin: 'SOL' as const,
      holdings: { ...createInitialState().holdings, SOL: 2 },
      avgEntryPrices: { SOL: sol.price * 0.8 },
      userP2pOrders: [
        {
          id: 'p2p_sell_1',
          side: 'sell' as const,
          coinId: 'SOL' as const,
          qty: 3,
          rate: sol.price * 1.05,
          method: 'Card',
          lockedUsd: 0,
          lockedCoinQty: 3,
          createdAtMs: nowMs - 10_000,
          fillAtMs: nowMs + 60_000,
        },
      ],
    };
    const sold = applyCommand(state, { type: 'spotTrade', side: 'sell', qty: 2, nowMs }, { coins });
    expect(sold.ok).toBe(true);
    expect(sold.state.holdings.SOL).toBe(0);
    expect(sold.state.avgEntryPrices.SOL).toBe(sol.price * 0.8);
  });

  test('negative PnL is never amplified by positive tournament multipliers and futures losses award 0 Clan XP', () => {
    const coins = createInitialCoins();
    const nowMs = Date.UTC(2026, 11, 20, 12, 0, 0);
    // Find a coin with a positive tournament multiplier (mult > 1) on futures
    const featuredCoin = coins.find(
      (c) => getTournamentBonusMult(createInitialState(), 'futures', c.id, nowMs).mult > 1
    );
    const targetCoin = featuredCoin || coins[0];
    const tMult = getTournamentBonusMult(createInitialState(), 'futures', targetCoin.id, nowMs).mult;

    const base = {
      ...createInitialState(),
      balance: 500,
      selectedCoin: targetCoin.id,
      syndicateId: 'syn_custom',
      customSyndicate: { tag: 'TEST', name: 'Test Clan', icon: '🐺', isFounder: true },
      clanXp: 50,
      dailyTournamentPnl: 0,
      futuresPos: {
        coinId: targetCoin.id,
        side: 'long' as const,
        entryPrice: targetCoin.price,
        margin: 100,
        leverage: 10,
        tpPct: 50,
        slPct: 20,
        openedAtMs: nowMs - 5_000,
      },
    };

    // -2.5% drop on 10x long => -25% ROE triggers SL
    const dropPrice = Number((targetCoin.price * 0.975).toFixed(6));
    const settled = settleFuturesPositionAtPrice(base, dropPrice, nowMs);
    expect(settled.closed).toBe(true);
    expect(settled.summary?.pnlUsd).toBeLessThan(0);
    // Clan XP must NOT increase on a losing futures close
    expect(settled.state.clanXp).toBe(50);
    // Tournament PnL must equal raw negative pnl (not multiplied by tMult > 1)
    expect(settled.state.dailyTournamentPnl).toBe(settled.summary?.pnlUsd);
    if (tMult > 1) {
      expect(Math.abs(settled.state.dailyTournamentPnl)).toBeLessThan(
        Math.abs((settled.summary?.pnlUsd ?? 0) * tMult)
      );
    }

    // Same invariant for manual closeFutures
    const dropCoins = coins.map((c) => (c.id === targetCoin.id ? { ...c, price: dropPrice } : c));
    const manualClose = applyCommand(base, { type: 'closeFutures', nowMs }, { coins: dropCoins });
    expect(manualClose.ok).toBe(true);
    expect(manualClose.state.dailyTournamentPnl).toBe(settled.summary?.pnlUsd);
  });

  test('getSpotLiquidDepthUsd scales with actual shop upgrades', () => {
    const base = createInitialState();
    const baseDepth = getSpotLiquidDepthUsd(base);
    const upgraded = {
      ...base,
      upgrades: {
        ...base.upgrades,
        terminal_pro: true,
        terminal_v3: true,
        upg_low_latency: true,
        upg_pro_desk: true,
      },
    };
    const upgradedDepth = getSpotLiquidDepthUsd(upgraded);
    expect(upgradedDepth).toBeGreaterThanOrEqual(Math.round(baseDepth * 1.9));
  });

  test('15-min trading sprint excludes non-trade cash windfalls (daily tasks, streaks) from ROI', () => {
    const coins = createInitialCoins();
    const nowMs = Date.UTC(2026, 11, 20, 12, 0, 0);
    const win = getTradingChallengeWindow(nowMs);
    const base = {
      ...createInitialState(),
      balance: 200,
      selectedCoin: win.coinId,
      dailyStats: { ...createInitialState().dailyStats, tradesToday: 10 },
    };

    const started = applyCommand(base, { type: 'startTradingChallenge', nowMs }, { coins });
    expect(started.ok).toBe(true);

    // Claiming a daily task gives cash windfall -> must be excluded from sprint ROI
    const afterTask = applyCommand(
      started.state,
      { type: 'claimTask', taskId: 'dt_trades', nowMs: nowMs + 1_000 },
      { coins }
    );
    expect(afterTask.ok).toBe(true);
    expect(afterTask.state.balance).toBeGreaterThan(started.state.balance);
    expect(afterTask.state.tradingChallenge?.excludedCashDelta).toBeGreaterThan(0);

    const progress = getTradingChallengeProgress(
      afterTask.state.tradingChallenge,
      getNetWorth(afterTask.state, coins),
      nowMs + 2_000
    );
    expect(progress.liveRoiPct).toBe(0);
    expect(progress.canClaim).toBe(false);
  });
});

describe('multi-theme system (free, cash, and Premium Stars themes)', () => {
  test('starts with 3 free base themes unlocked and allows equipping anytime', () => {
    const coins = createInitialCoins();
    const state = { ...createInitialState(), sleepSecLeft: 30 };
    expect(state.unlockedUiThemes).toEqual(['theme_midnight', 'theme_graphite', 'theme_amoled']);
    expect(state.equippedUiThemeId).toBe('theme_midnight');

    const res = applyCommand(state, { type: 'equipUiTheme', themeId: 'theme_amoled' }, { coins });
    expect(res.ok).toBe(true);
    expect(res.state.equippedUiThemeId).toBe('theme_amoled');

    // Locked cash or premium theme cannot be equipped before unlock
    const lockedRes = applyCommand(res.state, { type: 'equipUiTheme', themeId: 'theme_forest' }, { coins });
    expect(lockedRes.ok).toBe(false);
    expect(lockedRes.error).toBe('locked');
  });

  test('buyUiTheme unlocks cash themes for $, blocks insufficient funds, duplicates, and Stars themes', () => {
    const coins = createInitialCoins();
    const poor = { ...createInitialState(), balance: 100 };

    const failFunds = applyCommand(poor, { type: 'buyUiTheme', themeId: 'theme_forest' }, { coins });
    expect(failFunds.ok).toBe(false);
    expect(failFunds.error).toBe('noMoney');

    const failStars = applyCommand(
      { ...poor, balance: 100_000 },
      { type: 'buyUiTheme', themeId: 'theme_cyber_neon' },
      { coins }
    );
    expect(failStars.ok).toBe(false);
    expect(failStars.error).toBe('locked');

    const rich = { ...createInitialState(), balance: 1_000 };
    const bought = applyCommand(rich, { type: 'buyUiTheme', themeId: 'theme_forest' }, { coins });
    expect(bought.ok).toBe(true);
    expect(bought.state.balance).toBe(650);
    expect(bought.state.unlockedUiThemes).toContain('theme_forest');
    expect(bought.state.equippedUiThemeId).toBe('theme_forest');

    const dup = applyCommand(bought.state, { type: 'buyUiTheme', themeId: 'theme_forest' }, { coins });
    expect(dup.ok).toBe(false);
    expect(dup.error).toBe('already');
  });

  test('applyVerifiedStarPurchase unlocks & equips exclusive Premium UI themes and hydrates cleanly', () => {
    const coins = createInitialCoins();
    const nowMs = Date.UTC(2026, 11, 20, 12, 0, 0);
    const base = createInitialState();

    const purchased = applyCommand(
      base,
      {
        type: 'applyVerifiedStarPurchase',
        skuId: 'sku_theme_royal_gold',
        chargeId: 'chg_theme_gold_1',
        nowMs,
      },
      { coins }
    );
    expect(purchased.ok).toBe(true);
    expect(purchased.state.unlockedUiThemes).toContain('theme_royal_gold');
    expect(purchased.state.equippedUiThemeId).toBe('theme_royal_gold');
    expect(purchased.state.donate.totalStarsSpent).toBe(195);

    const dup = applyCommand(
      purchased.state,
      {
        type: 'applyVerifiedStarPurchase',
        skuId: 'sku_theme_royal_gold',
        chargeId: 'chg_theme_gold_2',
        nowMs: nowMs + 5_000,
      },
      { coins }
    );
    expect(dup.ok).toBe(false);
    expect(dup.error).toBe('already');

    const hydrated = hydrateState({ state: purchased.state, coins }, nowMs + 10_000);
    expect(hydrated.state.unlockedUiThemes).toContain('theme_royal_gold');
    expect(hydrated.state.equippedUiThemeId).toBe('theme_royal_gold');

    // Unknown or unowned equipped theme resets safely to default
    const sanitized = hydrateState(
      { state: { ...base, equippedUiThemeId: 'theme_satoshi_obsidian' }, coins },
      nowMs + 10_000
    );
    expect(sanitized.state.equippedUiThemeId).toBe('theme_midnight');
  });
});



