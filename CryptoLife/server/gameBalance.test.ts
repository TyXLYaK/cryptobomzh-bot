import { describe, expect, test } from 'bun:test';
import {
  createInitialCoins,
  createInitialState,
  getActiveDailyEvent,
  getBankLoanLimit,
  getClanResearchTotalSummary,
  getEffectiveP2pSellerDailyLimit,
  getMaxFocus,
  getMaxStress,
  getPassiveRecoveryConfig,
  getSeasonPoints,
  getSeasonRoiPct,
  getShopBonuses,
  getSpotExecutionPrices,
  getSpotFeeRate,
  getSpotLiquidDepthUsd,
  getSpotOrderImpactSlip,
  getStatusModifiers,
  getStoryPurchaseGate,
  getTournamentBonusMult,
  getWeekendSprintInfo,
  getWhaleUpProbability,
  getWhaleWaveState,
  rollWhaleDirection,
} from '../src/utils/gameEngine';
import { sanitizeAndVerifySync } from '../src/core/antiCheat';
import {
  CARS,
  CLOTHES,
  CONSUMABLES,
  DAILY_ALL_COMPLETE_BONUS,
  DAILY_TASKS,
  HOUSING,
  INITIAL_COINS,
  SEASON_PASS_TIERS,
  STREAK_REWARDS,
  UPGRADES,
  WEEKLY_ALL_COMPLETE_BONUS,
  WEEKLY_TASKS,
  WHALE_FAIR_PRICES,
} from '../src/data/gameData';
import { computeTraderStats } from '../src/utils/traderStats';
import { getReadyAffordableMilestone } from '../src/components/NextStepCard';
import {
  applyOfflinePassiveRecovery,
  BALANCE,
  SIDE_JOB_IDS,
  stepPassiveFocusStress,
} from '../src/core/balance';
import { evaluateAchievements } from '../src/core/achievements';
import { applyCommand } from '../src/core/commands';
import { DONATE_CATALOG, getDonateSku } from '../src/core/donate';
import { hydrateState } from '../src/core/save';
import { COPY_STYLE_PARAMS, computeCopySessionState } from '../src/core/copytrade';
import { getListingRoundOutcome } from '../src/core/listing';
import {
  calculateSeasonalP2PTrust,
  getP2PSpeedScorePct,
  getP2PTrustProfile,
  isP2PMakerSleeping,
  P2P_RULES,
} from '../src/core/p2pTrust';
import { hydrateState } from '../src/core/save';
import { stepPrices } from '../src/core/world';

describe('game economy balance', () => {
  test('spot execution prices cannot create a flat-market buy/sell profit', () => {
    const price = 100;
    const { buyPrice, sellPrice } = getSpotExecutionPrices(price, 0.015);

    expect(buyPrice).toBeGreaterThan(price);
    expect(sellPrice).toBeLessThan(price);
    expect(sellPrice).toBeLessThan(buyPrice);
  });

  test('trade upgrades reduce stressed slippage rather than marking up sale prices', () => {
    const state = { ...createInitialState(), stress: 20 };
    const upgradedState = {
      ...state,
      upgrades: { ...state.upgrades, upg_news_feed: true },
    };

    expect(getStatusModifiers(upgradedState).spotSlipRate).toBeLessThan(
      getStatusModifiers(state).spotSlipRate
    );
  });

  test('launchpad listing blind-hold return stays below 1.0x after 2% fee across 500 rounds', () => {
    const rounds = 500;
    let totalHoldReturn = 0;
    let totalPeak = 0;

    for (let r = 1; r <= rounds; r++) {
      const { closeMult, athMult } = getListingRoundOutcome(r);
      totalHoldReturn += (1 - BALANCE.listing.feeRate) * closeMult;
      totalPeak += (1 - BALANCE.listing.feeRate) * athMult;
    }

    const avgHoldReturn = totalHoldReturn / rounds;
    const avgPeakReturn = totalPeak / rounds;
    expect(avgHoldReturn).toBeGreaterThan(0.65);
    expect(avgHoldReturn).toBeLessThan(0.98);
    expect(avgPeakReturn).toBeGreaterThan(1.3);
  });

  test('copy trading blind-session EV stays balanced below 1.03x across all trader styles', () => {
    const sessionsPerStyle = 300;
    const baseHourMs = 3600_000 * 1000;

    for (const styleDef of Object.values(COPY_STYLE_PARAMS)) {
      let totalReturnMult = 0;
      for (let i = 0; i < sessionsPerStyle; i++) {
        const startMs = baseHourMs + i * 3600_000;
        const pos = {
          id: `bal_${styleDef.style}_${i}`,
          traderId: `top_player_${i}`,
          traderNick: `TopPlayer${i}`,
          traderAvatar: '👤',
          traderTag: 'TOP',
          traderRank: 1,
          traderStyle: styleDef.style,
          favCoins: ['BTC', 'ETH', 'SOL', 'TON'] as const,
          investedUsd: 100,
          netStakeUsd: Number((100 * (1 - BALANCE.copy.entryFeeRate)).toFixed(2)),
          stopLossPct: 35,
          profitShareRate: styleDef.profitShareRate,
          startSlotId: Math.floor(startMs / BALANCE.copy.tradeIntervalMs),
          maxTrades: BALANCE.copy.maxTradesPerSession,
          startedAtMs: startMs,
        };
        const endMs = startMs + BALANCE.copy.maxTradesPerSession * BALANCE.copy.tradeIntervalMs;
        const computed = computeCopySessionState(pos as any, endMs);
        totalReturnMult += computed.payoutUsd / 100;
      }

      const avgReturn = totalReturnMult / sessionsPerStyle;
      expect(avgReturn).toBeGreaterThan(0.9);
      expect(avgReturn).toBeLessThan(1.03);
    }
  });
});

describe('3-tier focus & stress mechanics across all markets', () => {
  test('neutral zone keeps clean 1.0x baseline without OP flow buff', () => {
    const base = { ...createInitialState(), focus: 100, stress: 90 };
    const edgeNeutral = { ...createInitialState(), focus: 50, stress: 56 };
    for (const st of [base, edgeNeutral]) {
      const m = getStatusModifiers(st);
      expect(m.stressTier).toBe('normal');
      expect(m.focusTier).toBe('normal');
      expect(m.spotFeeMult).toBe(1);
      expect(getSpotFeeRate(st)).toBeCloseTo(0.004, 6);
      expect(m.spotSlipRate).toBe(0);
      expect(m.p2pEscrowPenalty).toBe(0);
      expect(m.optionPayoutPenalty).toBe(0);
      expect(m.derivateFeeAdd).toBe(0);
      expect(m.maxLeverage).toBe(50);
      expect(m.extraFocusCost).toBe(0);
      expect(m.stressGainMult).toBe(1);
      expect(m.recoveryMult).toBe(1);
    }
  });

  test('3 stress tiers and 3 focus tiers escalate across every market system and cap spot fee safely', () => {
    const base = createInitialState();
    const sTense = getStatusModifiers({ ...base, focus: 80, stress: 45 });
    const sPanic = getStatusModifiers({ ...base, focus: 80, stress: 25 });
    const sTilt = getStatusModifiers({ ...base, focus: 80, stress: 10 });

    expect(sTense.stressTier).toBe('tense');
    expect(sPanic.stressTier).toBe('panicked');
    expect(sTilt.stressTier).toBe('tilt');
    expect(sTense.spotFeeMult).toBeGreaterThan(1);
    expect(sPanic.spotFeeMult).toBeGreaterThan(sTense.spotFeeMult);
    expect(sTilt.spotFeeMult).toBeGreaterThan(sPanic.spotFeeMult);
    expect(sTense.optionPayoutPenalty).toBeGreaterThan(0);
    expect(sTense.p2pEscrowPenalty).toBeGreaterThan(0);
    expect(sTense.derivateFeeAdd).toBeGreaterThan(0);
    expect(sTilt.maxLeverage).toBe(5);
    expect(sPanic.maxLeverage).toBe(20);

    const fTired = getStatusModifiers({ ...base, focus: 40, stress: 90 });
    const fDrained = getStatusModifiers({ ...base, focus: 20, stress: 90 });
    const fBurnout = getStatusModifiers({ ...base, focus: 5, stress: 90 });

    expect(fTired.focusTier).toBe('tired');
    expect(fDrained.focusTier).toBe('drained');
    expect(fBurnout.focusTier).toBe('burnout');
    expect(fTired.spotFeeMult).toBeGreaterThan(1);
    expect(fDrained.spotFeeMult).toBeGreaterThan(fTired.spotFeeMult);
    expect(fBurnout.spotFeeMult).toBeGreaterThan(fDrained.spotFeeMult);
    expect(fTired.maxLeverage).toBe(25);
    expect(fDrained.maxLeverage).toBe(10);
    expect(fBurnout.maxLeverage).toBe(5);
    expect(fDrained.extraFocusCost).toBeGreaterThanOrEqual(1);
    expect(fBurnout.extraFocusCost).toBeGreaterThan(fDrained.extraFocusCost);

    const worstState = { ...base, focus: 0, stress: 0 };
    const worstMod = getStatusModifiers(worstState);
    expect(worstMod.spotFeeMult).toBe(2.3);
    expect(getSpotFeeRate(worstState)).toBeCloseTo(0.0092, 6);
    expect(worstMod.recoveryMult).toBe(0.6);
  });

  test('active market actions consume focus while exits/recovery stay unlocked at 0 focus', () => {
    const coins = createInitialCoins();
    const base = {
      ...createInitialState(),
      day: 7,
      balance: 5000,
      focus: 80,
      stress: 90,
      selectedCoin: 'BTC' as const,
      holdings: { ...createInitialState().holdings, BTC: 0.05 },
    };

    const spotBuy = applyCommand(
      base,
      { type: 'spotTrade', side: 'buy', qty: 0.001, nowMs: 1_700_000_000_000 },
      { coins }
    );
    expect(spotBuy.ok).toBe(true);
    expect(spotBuy.state.focus).toBe(80 - BALANCE.focusCosts.spotBuy);

    const futOpen = applyCommand(
      base,
      { type: 'openFutures', side: 'long', margin: 50, tpPct: null, slPct: null },
      { coins }
    );
    expect(futOpen.ok).toBe(true);
    expect(futOpen.state.focus).toBe(80 - BALANCE.focusCosts.futuresOpen);

    const p2pDeal = applyCommand(
      base,
      { type: 'buyEscrowP2P', sellerId: 's1', amountUsd: 50 },
      { coins }
    );
    expect(p2pDeal.ok).toBe(true);
    expect(p2pDeal.state.focus).toBe(80 - BALANCE.focusCosts.p2pEscrow);

    const optOpen = applyCommand(
      base,
      { type: 'openOption', coinId: 'BTC', direction: 'up', durationSec: 30, stake: 25, nowMs: 1_700_000_000_000 },
      { coins }
    );
    expect(optOpen.ok).toBe(true);
    expect(optOpen.state.focus).toBe(80 - BALANCE.focusCosts.option30s);

    const exhausted = { ...base, focus: 0 };
    expect(
      applyCommand(exhausted, { type: 'spotTrade', side: 'buy', qty: 0.001, nowMs: 1_700_000_000_000 }, { coins })
        .error
    ).toBe('noFocus');
    expect(
      applyCommand(exhausted, { type: 'openFutures', side: 'long', margin: 50, tpPct: null, slPct: null }, { coins })
        .error
    ).toBe('locked');
    expect(
      applyCommand(
        { ...exhausted, leverage: 5 },
        { type: 'openFutures', side: 'long', margin: 50, tpPct: null, slPct: null },
        { coins }
      ).error
    ).toBe('noFocus');

    // Selling spot & closing futures & buying food remain available even at 0 focus
    const spotSellAtZero = applyCommand(
      exhausted,
      { type: 'spotTrade', side: 'sell', qty: 0.01, nowMs: 1_700_000_000_000 },
      { coins }
    );
    expect(spotSellAtZero.ok).toBe(true);

    const closeFutAtZero = applyCommand(
      { ...futOpen.state, focus: 0 },
      { type: 'closeFutures', nowMs: 1_700_000_005_000 },
      { coins }
    );
    expect(closeFutAtZero.ok).toBe(true);

    const foodAtZero = applyCommand(exhausted, { type: 'buyConsumable', id: 'energy' }, { coins });
    expect(foodAtZero.ok).toBe(true);
    expect(foodAtZero.state.focus).toBeGreaterThan(0);

    // Leverage cap enforcement in high stress / burnout
    const stressed = { ...base, leverage: 25, stress: 10 };
    expect(applyCommand(stressed, { type: 'setLeverage', leverage: 25 }, { coins }).error).toBe('locked');
    expect(
      applyCommand(stressed, { type: 'openFutures', side: 'long', margin: 50, tpPct: null, slPct: null }, { coins })
        .error
    ).toBe('locked');
  });

  test('passive focus (+1/150s), calm (+1/180s), and open futures (-7⚡/-5🧠 every 20s) timers work accurately', () => {
    // 1. Open futures drains -7 focus and -5 calm every 20s regardless of leverage
    let focus = 80;
    let stress = 90;
    let timers = { focusRegenSec: 0, stressReliefSec: 0, futuresDrainSec: 0 };

    for (let sec = 1; sec <= 20; sec++) {
      const res = stepPassiveFocusStress(focus, stress, true, timers);
      focus = res.focus;
      stress = res.stress;
      timers = res.timers;
      if (sec < 20) {
        expect(res.futuresDrainSecLeft).toBe(20 - sec);
        expect(focus).toBe(80);
        expect(stress).toBe(90);
      } else {
        expect(res.futuresDrainSecLeft).toBe(20);
        expect(res.changed).toBe(true);
        expect(focus).toBe(80 - BALANCE.passive.futuresDrainFocus);
        expect(stress).toBe(90 - BALANCE.passive.futuresDrainStress);
      }
    }

    // 2. Without futures, starter focus recovers +1 every 150s and calm recovers +1 every 180s
    let res = stepPassiveFocusStress(73, 85, false, { focusRegenSec: 0, stressReliefSec: 0, futuresDrainSec: 5 });
    expect(res.futuresDrainSecLeft).toBe(0);
    expect(res.timers.futuresDrainSec).toBe(0);
    expect(res.focusRegenSecLeft).toBe(149);
    expect(res.stressReliefSecLeft).toBe(179);

    timers = { focusRegenSec: 0, stressReliefSec: 0, futuresDrainSec: 0 };
    focus = 98;
    stress = 98;
    for (let sec = 1; sec <= 180; sec++) {
      res = stepPassiveFocusStress(focus, stress, false, timers);
      focus = res.focus;
      stress = res.stress;
      timers = res.timers;
      if (sec === 150) {
        expect(focus).toBe(99);
        expect(res.changed).toBe(true);
      }
    }
    // At t=180: calm recovered +1 to 99, focus gained +1 again only at t=300
    expect(focus).toBe(99);
    expect(stress).toBe(99);
    expect(res.focusRegenSecLeft).toBe(120);
    expect(res.stressReliefSecLeft).toBe(180);

    // Next 180 ticks hit 100 focus (clamped, timer 0) and 100 calm (clamped, timer 0)
    for (let sec = 181; sec <= 360; sec++) {
      res = stepPassiveFocusStress(focus, stress, false, timers);
      focus = res.focus;
      stress = res.stress;
      timers = res.timers;
    }
    expect(focus).toBe(100);
    expect(stress).toBe(100);
    expect(res.focusRegenSecLeft).toBe(0);
    expect(res.stressReliefSecLeft).toBe(0);
    expect(BALANCE.passive.futuresZeroWarningSec).toBe(10);

    // At 0 focus with an open futures position, shop consumables recover energy and keep position open,
    // while declining closes the futures position cleanly at the current coin price
    const coins = createInitialCoins();
    const opened = applyCommand(
      { ...createInitialState(), day: 7, balance: 1000, focus: 50, stress: 90, leverage: 5 },
      { type: 'openFutures', side: 'long', margin: 100, tpPct: null, slPct: null },
      { coins }
    );
    expect(opened.ok).toBe(true);
    const drained = { ...opened.state, focus: 0 };

    const recovered = applyCommand(drained, { type: 'buyConsumable', id: 'coffee' }, { coins });
    expect(recovered.ok).toBe(true);
    expect(recovered.state.focus).toBeGreaterThan(0);
    expect(recovered.state.futuresPos).not.toBeNull();

    const bumpedCoins = coins.map((c) =>
      c.id === drained.futuresPos!.coinId ? { ...c, price: Number((c.price * 1.02).toFixed(2)) } : c
    );
    const declinedClose = applyCommand(
      drained,
      { type: 'closeFutures', nowMs: 1_700_000_010_000 },
      { coins: bumpedCoins }
    );
    expect(declinedClose.ok).toBe(true);
    expect(declinedClose.state.futuresPos).toBeNull();
    expect(declinedClose.state.balance).toBeGreaterThan(drained.balance + 100);
  });

  test('10-minute whale wave recalculates dynamic fair-price probabilities every 5s and keeps drift smooth', () => {
    // Minute :49:59 is inactive; minute :50:00..:59:59 (10 min = 600s) is active
    const hourBaseMs = 3_600_000 * 1000;
    const beforeMs = hourBaseMs + 2_999_000; // :49:59
    const activeMs = hourBaseMs + 3_000_000; // :50:00
    const nextPulseMs = activeMs + 5_000; // :50:05

    const beforeWhale = getWhaleWaveState(beforeMs);
    expect(beforeWhale.isActive).toBe(false);
    expect(beforeWhale.secLeft).toBe(1);

    const whale = getWhaleWaveState(activeMs);
    expect(whale.isActive).toBe(true);
    expect(whale.secLeft).toBe(600);
    expect(getWhaleWaveState(nextPulseMs).pulseIndex).toBe(whale.pulseIndex + 1);

    // Every coin has a positive hidden fair price, with BTC = 60,000
    expect(WHALE_FAIR_PRICES.BTC).toBe(60000);
    for (const c of INITIAL_COINS) {
      expect(WHALE_FAIR_PRICES[c.id]).toBeGreaterThan(0);
    }

    // Dynamic fair-price probability model:
    // BTC at fair (60,000) -> 50%
    expect(getWhaleUpProbability('BTC', 60000)).toBeCloseTo(0.5, 4);
    // BTC at 55,000 -> ~60% up / 40% down
    const p55000 = getWhaleUpProbability('BTC', 55000);
    expect(p55000).toBeGreaterThanOrEqual(0.595);
    expect(p55000).toBeLessThanOrEqual(0.61);
    // BTC rises to 55,300 -> chance dips slightly (~59% up / 41% down)
    const p55300 = getWhaleUpProbability('BTC', 55300);
    expect(p55300).toBeLessThan(p55000);
    expect(p55300).toBeGreaterThanOrEqual(0.585);
    expect(p55300).toBeLessThanOrEqual(0.6);
    // Above fair (66,000) -> bearish bias (< 42% up)
    expect(getWhaleUpProbability('BTC', 66000)).toBeLessThan(0.42);
    // Clamped safely within [0.15, 0.85] even at extreme prices
    expect(getWhaleUpProbability('BTC', 1)).toBeCloseTo(0.85, 4);
    expect(getWhaleUpProbability('BTC', 1_000_000)).toBeCloseTo(0.15, 4);
    expect(getWhaleUpProbability('BTC', 1)).toBeLessThanOrEqual(0.85);
    expect(getWhaleUpProbability('BTC', 1_000_000)).toBeGreaterThanOrEqual(0.15);

    // Roll helper respects threshold cleanly
    expect(rollWhaleDirection('BTC', 55000, p55000 - 0.001)).toBe('pump');
    expect(rollWhaleDirection('BTC', 55000, p55000 + 0.001)).toBe('dump');

    const coins = createInitialCoins();
    const zeroRand = { next: () => 0.5 };
    const pumped = stepPrices(
      coins,
      {
        walk: true,
        newsChanged: false,
        whale: { isActive: true, coinId: 'BTC', direction: 'pump' },
      },
      zeroRand
    );
    const btcBefore = coins.find((c) => c.id === 'BTC')!.price;
    const btcAfter = pumped.find((c) => c.id === 'BTC')!.price;
    const stepPct = Math.abs((btcAfter - btcBefore) / btcBefore);
    // Single 800ms tick whale drift stays smooth (<0.15% on a neutral tick)
    expect(stepPct).toBeGreaterThan(0.0005);
    expect(stepPct).toBeLessThan(0.0015);

    const soloState = createInitialState();
    const soloBonus = getTournamentBonusMult(soloState, 'futures', whale.coinId, activeMs);
    expect(soloBonus.whaleHit).toBe(true);
    expect(soloBonus.mult).toBeCloseTo(1.1, 4);

    const clanRadarState = {
      ...soloState,
      syndicateId: 'syn_custom',
      customSyndicate: {
        name: 'Whales',
        tag: 'WHL',
        icon: '🐋',
        motto: '',
        role: 'leader' as const,
        isFounder: true,
        roleLabels: {},
        createdAtMs: 1,
      },
      clanUpgrades: { clan_whale_radar: true },
    };
    const radarBonus = getTournamentBonusMult(clanRadarState, 'futures', whale.coinId, activeMs);
    expect(radarBonus.whaleHit).toBe(true);
    // 1 + 0.12 (clan base) + 0.10 (whale) + 0.12 (whale radar) = 1.34
    expect(radarBonus.mult).toBeCloseTo(1.34, 4);
  });

  test('stress === 0 locks calm-draining actions while keeping relief and exits unlocked, and slider margins work cleanly', () => {
    const coins = createInitialCoins();
    const base = {
      ...createInitialState(),
      day: 7,
      balance: 2000,
      focus: 100,
      stress: 0,
      debt: 100,
      leverage: 5,
      selectedCoin: 'BTC' as const,
      holdings: { ...createInitialState().holdings, BTC: 0.05 },
    };
    const nowMs = 1_700_000_000_000;
    const expectedRu = 'У вас трясутся руки, спокойствие на нуле (Восстановите 🧠)';

    const subNowMs = 3_600_000_000;
    const lockedCalls = [
      applyCommand(base, { type: 'openFutures', side: 'long', margin: 37.5, tpPct: null, slPct: null }, { coins }),
      applyCommand(base, { type: 'spotTrade', side: 'buy', qty: 0.001, nowMs }, { coins }),
      applyCommand(base, { type: 'createLimitOrder', side: 'buy', qty: 0.001, targetPrice: 50_000, nowMs }, { coins }),
      applyCommand(base, { type: 'borrow', amount: 50 }, { coins }),
      applyCommand({ ...base, balance: 100, holdings: {} }, { type: 'sideJob', job: 'courier', nowMs }, { coins }),
      applyCommand(base, { type: 'buyEscrowP2P', sellerId: 's1', amountUsd: 50 }, { coins }),
      applyCommand(base, { type: 'buyRiskyP2P', offerId: 'sc1', amountUsd: 50 }, { coins }),
      applyCommand(base, { type: 'openOption', coinId: 'BTC', direction: 'up', durationSec: 30, stake: 25, nowMs }, { coins }),
      applyCommand(base, { type: 'enterListing', stake: 25, nowMs: subNowMs }, { coins }),
      applyCommand(base, { type: 'buyConsumable', id: 'energy' }, { coins }),
    ];

    for (const res of lockedCalls) {
      expect(res.ok).toBe(false);
      expect(res.error).toBe('maxStress');
      expect(res.msg?.ru).toBe(expectedRu);
    }

    // Calm recovery, repaying debt, and selling spot remain unlocked at 0 calm
    expect(applyCommand(base, { type: 'buyConsumable', id: 'coffee' }, { coins }).ok).toBe(true);
    expect(applyCommand(base, { type: 'repay', amount: 50 }, { coins }).ok).toBe(true);
    expect(applyCommand(base, { type: 'spotTrade', side: 'sell', qty: 0.001, nowMs }, { coins }).ok).toBe(true);

    // Exact fractional / non-preset slider futures margins work across leverages
    const calmState = { ...base, stress: 90, leverage: 25, balance: 1000 };
    const sliderOpen = applyCommand(
      calmState,
      { type: 'openFutures', side: 'long', margin: 37.5, tpPct: null, slPct: null },
      { coins }
    );
    expect(sliderOpen.ok).toBe(true);
    expect(sliderOpen.state.futuresPos?.margin).toBe(37.5);
  });

  test('offline passive recovery restores energy (+1/150s starter) and calm (+1/180s) while player is away', () => {
    // 600s (10 minutes) offline -> +4 focus (600/150), +3 calm (600/180 = 3 rem 60)
    const r = applyOfflinePassiveRecovery(40, 50, 600);
    expect(r.focus).toBe(44);
    expect(r.focusGained).toBe(4);
    expect(r.stress).toBe(53);
    expect(r.stressRelieved).toBe(3);
    expect(r.timers.focusRegenSec).toBe(0);
    expect(r.timers.stressReliefSec).toBe(60);

    // Hydrating a legacy v4 bundle from 12.5 minutes ago migrates stress (30 -> 70) and applies offline recovery (+4 -> 74)
    const savedAt = 1_700_000_000_000;
    const nowAt = savedAt + 750 * 1000; // 12.5 min -> +5 focus (750/150), +4 calm (750/180)
    const hydratedLegacy = hydrateState(
      {
        version: 4,
        savedAtMs: savedAt,
        state: { focus: 20, stress: 30, lastPassiveAtMs: savedAt },
      },
      nowAt
    );
    expect(hydratedLegacy.state.focus).toBe(25);
    expect(hydratedLegacy.state.stress).toBe(74);
    expect(hydratedLegacy.state.stressScaleVersion).toBe(2);
    expect(hydratedLegacy.state.lastPassiveAtMs).toBe(nowAt);

    // Hydrating a v5 bundle keeps unified scale without inverting and builds WelcomeBack offlineReport after >=45m
    const hydratedV5 = hydrateState(
      {
        version: 5,
        savedAtMs: savedAt,
        state: { day: 3, focus: 20, stress: 70, stressScaleVersion: 2, lastPassiveAtMs: savedAt },
      },
      savedAt + 3600 * 1000 // 60 min -> +24 focus (3600/150), +20 calm (3600/180)
    );
    expect(hydratedV5.state.focus).toBe(44);
    expect(hydratedV5.state.stress).toBe(90);
    expect(hydratedV5.offlineReport?.stressRelief).toBe(20);
    expect(hydratedV5.offlineReport?.stressAfter).toBe(90);
    expect(hydratedV5.offlineReport?.maxStress).toBe(100);
  });

  test('P2P v2 seasonal trust enforces 5-deal calibration, 65/35 speed+reliability formula, fault isolation, carryover limits, auto-sleep, and game-wide buffs/debuffs', () => {
    const baseMs = Date.UTC(2026, 11, 1, 10, 0, 0);
    const playerId = 1001;

    // 1. Anti-farming: max 2 completed deals per same counterparty per UTC day count
    const farmed = calculateSeasonalP2PTrust(
      Array.from({ length: 8 }, (_, i) => ({
        makerUserId: 9001,
        takerUserId: playerId,
        status: 'completed' as const,
        createdAtMs: baseMs + i * 60_000,
        payerMarkedPaidAtMs: baseMs + i * 60_000 + 120_000,
        settledAtMs: baseMs + i * 60_000 + 240_000,
      })),
      playerId
    );
    expect(farmed.ratedDeals).toBe(2);
    expect(farmed.ratingPct).toBeNull(); // still calibration (<5 deals)

    const newbieProfile = getP2PTrustProfile({
      ratingPct: farmed.ratingPct,
      ratedDeals: farmed.ratedDeals,
      scamStrikes: 0,
      dealsToday: 0,
    });
    expect(newbieProfile.tier).toBe('newbie');
    expect(newbieProfile.maxDealUsd).toBe(P2P_RULES.newbieMaxDealUsd);

    // Returning player with >= 75% last season keeps Standard $1,200 limit during calibration
    const carryoverProfile = getP2PTrustProfile({
      ratingPct: null,
      ratedDeals: 2,
      scamStrikes: 0,
      dealsToday: 0,
      prevSeasonRatingPct: 92,
    });
    expect(carryoverProfile.tier).toBe('newbie');
    expect(carryoverProfile.maxDealUsd).toBe(1_200);
    expect(carryoverProfile.maxDealsPerDay).toBe(7);

    // 2. Speed score brackets
    expect(getP2PSpeedScorePct(180)).toBe(100);
    expect(getP2PSpeedScorePct(600)).toBe(95);
    expect(getP2PSpeedScorePct(1200)).toBe(90);
    expect(getP2PSpeedScorePct(2400)).toBe(80);
    expect(getP2PSpeedScorePct(4500)).toBe(70);
    expect(getP2PSpeedScorePct(6600)).toBe(55);
    expect(getP2PSpeedScorePct(8000)).toBe(40);

    // 3. 5 fast honest deals (<=5 min own turn) unlock 100% Elite
    const eliteScore = calculateSeasonalP2PTrust(
      Array.from({ length: 5 }, (_, i) => ({
        makerUserId: playerId,
        takerUserId: 2000 + i,
        status: 'completed' as const,
        createdAtMs: baseMs + i * 600_000,
        payerMarkedPaidAtMs: baseMs + i * 600_000 + 3_000_000, // taker took 50 min (not maker's fault)
        settledAtMs: baseMs + i * 600_000 + 3_000_000 + 120_000, // maker confirmed in 2 min -> 100% speed!
      })),
      playerId
    );
    expect(eliteScore.ratedDeals).toBe(5);
    expect(eliteScore.completionPct).toBe(100);
    expect(eliteScore.speedPct).toBe(100);
    expect(eliteScore.ratingPct).toBe(100);

    // 4. Fault isolation on 2-stage expiry: taker timeout does NOT hurt maker; maker timeout hurts maker
    const faultCheck = calculateSeasonalP2PTrust(
      [
        ...Array.from({ length: 4 }, (_, i) => ({
          makerUserId: playerId,
          takerUserId: 3000 + i,
          status: 'completed' as const,
          createdAtMs: baseMs + i * 600_000,
          payerMarkedPaidAtMs: baseMs + i * 600_000 + 60_000,
          settledAtMs: baseMs + i * 600_000 + 180_000, // 2m -> 100% speed
        })),
        // Taker timed out in Stage 1 -> maker is innocent (ignored)
        {
          makerUserId: playerId,
          takerUserId: 3999,
          status: 'expired' as const,
          expiredFault: 'taker' as const,
          createdAtMs: baseMs + 4_000_000,
          payerMarkedPaidAtMs: null,
          settledAtMs: null,
        },
        // Maker timed out in Stage 2 -> counts as 1 failed deal (4/5 = 80% completion)
        {
          makerUserId: playerId,
          takerUserId: 4000,
          status: 'expired' as const,
          expiredFault: 'maker' as const,
          createdAtMs: baseMs + 5_000_000,
          payerMarkedPaidAtMs: baseMs + 5_060_000,
          settledAtMs: null,
        },
      ],
      playerId
    );
    expect(faultCheck.ratedDeals).toBe(5);
    expect(faultCheck.completionPct).toBe(80);
    expect(faultCheck.speedPct).toBe(100);
    // 80 * 0.65 + 100 * 0.35 = 52 + 35 = 87.0%
    expect(faultCheck.ratingPct).toBe(87);

    // 5. Configurable auto-sleep & manual pause
    const now = baseMs + 3_600_000;
    expect(isP2PMakerSleeping(baseMs, 120, false, now)).toBe(false); // 60m < 120m
    expect(isP2PMakerSleeping(baseMs, 30, false, now)).toBe(true); // 60m > 30m
    expect(isP2PMakerSleeping(baseMs, 0, false, now)).toBe(false); // auto-sleep Off
    expect(isP2PMakerSleeping(now, 0, true, now)).toBe(true); // manual pause overrides

    // 6. Game-wide buffs for Elite vs debuffs for Scammer
    const neutralState = { ...createInitialState(), focus: 100, stress: 90 };
    const eliteState = {
      ...neutralState,
      p2pTrust: { ratingPct: 99, ratedDeals: 14, scamStrikes: 0, dealsToday: 0 },
    };
    const scammerState = {
      ...neutralState,
      p2pTrust: { ratingPct: 35, ratedDeals: 12, scamStrikes: 3, dealsToday: 0 },
    };

    const neutralMod = getStatusModifiers(neutralState);
    const eliteMod = getStatusModifiers(eliteState);
    const scammerMod = getStatusModifiers(scammerState);

    expect(eliteMod.spotFeeMult).toBeLessThan(neutralMod.spotFeeMult);
    expect(eliteMod.jobMult).toBe(1);
    expect(eliteMod.stressGainMult).toBeLessThan(neutralMod.stressGainMult);
    expect(getBankLoanLimit('home_box', eliteState.p2pTrust)).toBeGreaterThan(
      getBankLoanLimit('home_box', neutralState.p2pTrust)
    );

    expect(scammerMod.spotFeeMult).toBeGreaterThan(neutralMod.spotFeeMult);
    expect(scammerMod.jobMult).toBe(1);
    expect(scammerMod.stressGainMult).toBeGreaterThan(neutralMod.stressGainMult);
    expect(scammerMod.maxLeverage).toBe(10);
    expect(getBankLoanLimit('home_box', scammerState.p2pTrust)).toBeLessThan(
      getBankLoanLimit('home_box', neutralState.p2pTrust)
    );
  });

  test('P2P profit is excluded from seasonal points/ROI and protected against client tampering', () => {
    const base = {
      ...createInitialState(),
      balance: 600,
      seasonStartNetWorth: 100,
      seasonBonusPoints: 0,
      seasonP2pProfit: 350,
    };
    // Net worth = 600, but 350 came from P2P -> only 150 counts for season growth
    expect(getSeasonPoints(base, 600)).toBe(150);
    expect(getSeasonRoiPct(base, 600)).toBe(150);

    // Server sync anti-tamper keeps existing server seasonP2pProfit even if client tries to zero it out
    const coins = createInitialCoins();
    const res = sanitizeAndVerifySync({
      existingState: {
        ...base,
        seasonP2pProfit: 350,
      } as unknown as Record<string, unknown>,
      existingCoins: coins,
      existingUpdatedAtMs: Date.now() - 5_000,
      incomingState: {
        ...base,
        seasonP2pProfit: 0,
      } as unknown as Record<string, unknown>,
      incomingCoins: coins,
      isInClan: false,
      nowMs: Date.now(),
    });
    expect(res.ok).toBe(true);
    expect(res.verifiedState.seasonP2pProfit).toBe(350);
    expect(res.seasonPoints).toBe(150);
  });

  test('rebalanced shop uses integer max energy/stress caps (100..150) with challenging bounds', () => {
    expect(CONSUMABLES.length).toBe(6);
    expect(UPGRADES.length).toBe(18);
    expect(HOUSING.length).toBe(8);
    expect(CARS.length).toBe(8);
    expect(CLOTHES.length).toBe(10);

    // No dead bot-P2P bonus or fractional stressMult left on any shop item; all cap bonuses are clean integers
    for (const u of UPGRADES) {
      expect(u.bonus.p2pEdge ?? 0).toBe(0);
      expect(u.bonus.stressMult).toBeUndefined();
      expect(Number.isInteger(u.bonus.maxFocusBonus ?? 0)).toBe(true);
      expect(Number.isInteger(u.bonus.maxStressBonus ?? 0)).toBe(true);
    }
    for (const h of HOUSING) {
      expect(h.bonus.p2pEdge ?? 0).toBe(0);
      expect(h.bonus.stressMult).toBeUndefined();
      expect(Number.isInteger(h.bonus.maxFocusBonus ?? 0)).toBe(true);
      expect(Number.isInteger(h.bonus.maxStressBonus ?? 0)).toBe(true);
    }
    for (const c of CARS) {
      expect(c.bonus.p2pEdge ?? 0).toBe(0);
      expect(c.bonus.stressMult).toBeUndefined();
      expect(Number.isInteger(c.bonus.maxFocusBonus ?? 0)).toBe(true);
      expect(Number.isInteger(c.bonus.maxStressBonus ?? 0)).toBe(true);
    }
    for (const cl of CLOTHES) {
      expect(cl.bonus.p2pEdge ?? 0).toBe(0);
      expect(cl.bonus.stressMult).toBeUndefined();
      expect(Number.isInteger(cl.bonus.maxFocusBonus ?? 0)).toBe(true);
      expect(Number.isInteger(cl.bonus.maxStressBonus ?? 0)).toBe(true);
    }

    const starter = createInitialState();
    expect(getMaxFocus(starter)).toBe(100);
    expect(getMaxStress(starter)).toBe(100);

    // Full maxed shop (all upgrades + penthouse + hypercar + tuxedo) hits exact 150/150 ceiling, never OP
    const allUpgrades = Object.fromEntries(UPGRADES.map((u) => [u.id, true]));
    const maxedState = {
      ...starter,
      balance: 2000,
      upgrades: allUpgrades,
      housingId: 'home_penthouse',
      carId: 'car_hyper',
      clothingId: 'cloth_tux',
      ownedClothingIds: CLOTHES.map((cl) => cl.id),
    };
    const sb = getShopBonuses(maxedState);
    expect(sb.maxFocusBonus).toBe(50);
    expect(sb.maxStressBonus).toBe(50);
    expect(getMaxFocus(maxedState)).toBe(150);
    expect(getMaxStress(maxedState)).toBe(150);
    expect(sb.tradeEdge).toBeGreaterThanOrEqual(0.08);
    expect(sb.tradeEdge).toBeLessThanOrEqual(0.11);
    expect(getSpotFeeRate(maxedState)).toBeGreaterThanOrEqual(BALANCE.spot.minFeeRate);

    // Higher maxStress scales tense/tilt proportionally (50/150 = 33.3% -> tense) and locks at stress=0
    const coins = createInitialCoins();
    const at50Calm = { ...maxedState, focus: 120, stress: 50 };
    expect(getStatusModifiers(at50Calm).stressTier).toBe('tense'); // 50/150 = 33.3%
    expect(
      applyCommand(at50Calm, { type: 'spotTrade', side: 'buy', qty: 0.001, nowMs: 1_700_000_000_000 }, { coins }).ok
    ).toBe(true);

    const at0Calm = { ...maxedState, focus: 120, stress: 0 };
    expect(
      applyCommand(at0Calm, { type: 'spotTrade', side: 'buy', qty: 0.001, nowMs: 1_700_000_000_000 }, { coins }).error
    ).toBe('maxStress');

    // Passive & offline recovery respect dynamic maxFocus/maxStress up to 150
    const offRec = applyOfflinePassiveRecovery(145, 130, 1200, undefined, 150, 150);
    expect(offRec.focus).toBe(150);
    expect(offRec.stress).toBe(136);
  });

  test('all 6 side jobs use integer energy/stress costs and stay balanced', () => {
    expect(SIDE_JOB_IDS.length).toBe(6);
    const coins = createInitialCoins();
    let prevTime = 0;
    let prevPayout = 0;
    for (const jobId of SIDE_JOB_IDS) {
      const cfg = BALANCE.sideJob[jobId];
      expect(Number.isInteger(cfg.focusCost)).toBe(true);
      expect(Number.isInteger(cfg.stressGain)).toBe(true);
      expect(cfg.focusCost).toBeGreaterThan(0);
      expect(cfg.stressGain).toBeGreaterThan(0);
      expect(cfg.payout).toBeGreaterThan(prevPayout);
      expect(cfg.timeCostSec).toBeGreaterThanOrEqual(25);
      expect(cfg.timeCostSec).toBeGreaterThan(prevTime);
      prevTime = cfg.timeCostSec;
      prevPayout = cfg.payout;

      const st = { ...createInitialState(), focus: 100, stress: 100 };
      const res = applyCommand(st, { type: 'sideJob', job: jobId, nowMs: 1_000_000 }, { coins });
      expect(res.ok).toBe(true);
      expect(res.state.focus).toBe(100 - cfg.focusCost);
      expect(res.state.activeSideJob?.job).toBe(jobId);
      expect(res.state.activeSideJob?.payout).toBe(cfg.payout);
      expect(res.state.activeSideJob?.durationSec).toBe(cfg.timeCostSec);
      expect(res.state.activeSideJob?.stressGain).toBe(cfg.stressGain);
    }

    // Nothing in shop, cars, clothes, clan upgrades, donate boosts, or P2P trust modifies side jobs
    for (const u of UPGRADES) {
      expect(u.bonus.jobMult).toBeUndefined();
      expect(u.bonus.jobFocusMult).toBeUndefined();
    }
    for (const c of CARS) {
      expect(c.bonus.jobMult).toBeUndefined();
      expect(c.bonus.jobFocusMult).toBeUndefined();
    }
    for (const cl of CLOTHES) {
      expect(cl.bonus.jobMult).toBeUndefined();
      expect(cl.bonus.jobFocusMult).toBeUndefined();
    }
    const nowMs = 1_700_000_000_000;
    const boostedState = {
      ...createInitialState(),
      balance: 100,
      focus: 100,
      stress: 45,
      upgrades: { upg_ebike_tune: true },
      carId: 'car_sedan',
      clothingId: 'cloth_jacket',
      syndicateId: 'syn_custom',
      customSyndicate: {
        name: 'Ops',
        tag: 'OPS',
        icon: '⚙️',
        motto: '',
        role: 'leader' as const,
        isFounder: true,
        roleLabels: {},
        createdAtMs: 1,
      },
      clanUpgrades: {
        clan_job_1: true,
        clan_job_2: true,
        clan_job_agency: true,
        clan_job_4: true,
        clan_job_5: true,
      },
      p2pTrust: { ratingPct: 99, ratedDeals: 15, scamStrikes: 0, dealsToday: 0 },
      donate: {
        ...createInitialState().donate,
        activeBoosts: { boost_job_24h: nowMs + 86_400_000, boost_vip_7d: nowMs + 86_400_000 },
      },
    };
    const sbBoosted = getShopBonuses(boostedState, nowMs);
    expect(sbBoosted.jobMult).toBe(1);
    expect(sbBoosted.jobFocusMult).toBe(1);
    expect(sbBoosted.foodFocusBonus).toBeGreaterThan(0);
    expect(sbBoosted.p2pEdge).toBeGreaterThan(0);
    expect(sbBoosted.tradeEdge).toBeGreaterThan(0);
    const sampleJobId = SIDE_JOB_IDS[1];
    const sampleJobCfg = BALANCE.sideJob[sampleJobId];
    const boostedJob = applyCommand(boostedState, { type: 'sideJob', job: sampleJobId, nowMs }, { coins });
    expect(boostedJob.ok).toBe(true);
    expect(boostedJob.state.activeSideJob?.payout).toBe(sampleJobCfg.payout);
    expect(boostedJob.state.activeSideJob?.durationSec).toBe(sampleJobCfg.timeCostSec);
    expect(boostedJob.state.activeSideJob?.stressGain).toBe(sampleJobCfg.stressGain);
    expect(boostedJob.state.focus).toBe(100 - sampleJobCfg.focusCost);
  });

  test('donate boosts add clean integer energy/stress limits without fractional stressMult', () => {
    const nowMs = Date.now();
    const futureExp = nowMs + 86_400_000;
    const base = createInitialState();

    const withFocusBoost = {
      ...base,
      donate: { ...base.donate, activeBoosts: { boost_focus_24h: futureExp } },
    };
    const sbFocus = getShopBonuses(withFocusBoost, nowMs);
    expect(sbFocus.maxStressBonus).toBe(25);
    expect(sbFocus.stressMult).toBe(1);
    expect(getMaxStress(withFocusBoost, nowMs)).toBe(125);

    const withEnergyBoost = {
      ...base,
      donate: { ...base.donate, activeBoosts: { boost_energy_24h: futureExp } },
    };
    const sbEnergy = getShopBonuses(withEnergyBoost, nowMs);
    expect(sbEnergy.maxFocusBonus).toBe(25);
    expect(getMaxFocus(withEnergyBoost, nowMs)).toBe(125);

    // Shop + Max Clan Mind without donate reaches exact 220/220 caps, 120s/+3⚡ and 90s/-2🧠 recovery
    const allUpgrades = Object.fromEntries(UPGRADES.map((u) => [u.id, true]));
    const shopAndClanState = {
      ...base,
      upgrades: allUpgrades,
      housingId: 'home_penthouse',
      carId: 'car_hyper',
      clothingId: 'cloth_tux',
      ownedClothingIds: CLOTHES.map((cl) => cl.id),
      syndicateId: 'syn_custom',
      customSyndicate: {
        name: 'Zen',
        tag: 'ZEN',
        icon: '🧘',
        motto: '',
        role: 'leader' as const,
        isFounder: true,
        roleLabels: {},
        createdAtMs: 1,
      },
      clanUpgrades: {
        clan_stress_lounge: true,
        clan_mind_2: true,
        clan_sleep_suite: true,
        clan_vip_lounge: true,
        clan_mind_5: true,
        clan_p2p_3: true,
      },
    };
    const sbNoDonate = getShopBonuses(shopAndClanState, nowMs);
    expect(sbNoDonate.stressMult).toBe(1);
    expect(getMaxFocus(shopAndClanState, nowMs)).toBe(220);
    expect(getMaxStress(shopAndClanState, nowMs)).toBe(220);
    expect(getPassiveRecoveryConfig(shopAndClanState, nowMs)).toEqual({
      focusRegenSec: 120,
      focusRegenAmount: 3,
      stressReliefSec: 90,
      stressReliefAmount: 2,
    });
    const researchSum = getClanResearchTotalSummary(shopAndClanState);
    expect(researchSum.maxFocusBonus).toBe(70);
    expect(researchSum.maxStressBonus).toBe(70);

    // Shop + Max Clan Mind + ALL Donate boosts reaches exact 300/300 caps, 90s/+4⚡ and 75s/-3🧠 recovery
    const maxedWithDonate = {
      ...shopAndClanState,
      donate: {
        ...base.donate,
        activeBoosts: {
          boost_focus_24h: futureExp,
          boost_energy_24h: futureExp,
          boost_trader_24h: futureExp,
          boost_vip_7d: futureExp,
        },
      },
    };
    const sbAll = getShopBonuses(maxedWithDonate, nowMs);
    expect(sbAll.stressMult).toBe(1);
    expect(Number.isInteger(sbAll.maxFocusBonus)).toBe(true);
    expect(Number.isInteger(sbAll.maxStressBonus)).toBe(true);
    expect(getMaxFocus(maxedWithDonate, nowMs)).toBe(300);
    expect(getMaxStress(maxedWithDonate, nowMs)).toBe(300);
    expect(getPassiveRecoveryConfig(maxedWithDonate, nowMs)).toEqual({
      focusRegenSec: 90,
      focusRegenAmount: 4,
      stressReliefSec: 75,
      stressReliefAmount: 3,
    });
    expect(DONATE_CATALOG.filter((s) => s.category === 'boosts').length).toBe(5);
  });

  test('season rollover awards exclusive Top-10 personal and clan frames, medals, cash, and clan XP', () => {
    const coins = createInitialCoins();
    const base = {
      ...createInitialState(),
      activeSeasonNumber: 1,
      balance: 200,
      seasonStartNetWorth: 100,
      syndicateId: 'custom_MOON',
      customSyndicate: {
        tag: 'MOON',
        name: 'Moon Wolves',
        icon: '⚔️',
        motto: 'To the moon',
        founderUserId: '1',
        founderName: 'Hero',
        createdAt: '2026-01-01T00:00:00Z',
      },
      clanXp: 100,
      unlockedCosmetics: ['cos_default', 'cos_bronze'],
      unlockedMessageFrames: ['msg_default'],
      seasonMedals: [],
    };
    // Far future timestamp guarantees activeSeasonNumber rollover
    const rolloverMs = Date.UTC(2027, 2, 1, 0, 0, 0);
    const next = evaluateAchievements(base, coins, 'Hero', rolloverMs, {
      personalRank: 1,
      clanRank: 1,
    });

    expect(next.activeSeasonNumber).toBeGreaterThan(1);
    expect(next.unlockedCosmetics).toContain('cos_season_champ');
    expect(next.unlockedCosmetics).toContain('cos_clan_champ');
    expect(next.unlockedMessageFrames).toContain('msg_season_champ');
    expect(next.unlockedMessageFrames).toContain('msg_clan_champ');
    expect(next.seasonMedals.some((m) => m.id === 'medal_s1')).toBe(true);
    expect(next.seasonMedals.some((m) => m.id === 'medal_clan_s1')).toBe(true);
    expect(next.clanXp).toBeGreaterThan(100);
    expect(next.balance).toBeGreaterThan(base.balance);
  });

  test('direct spot applies orderbook liquidity impact and P2P trust / housing expand liquid depth', () => {
    const rookie = createInitialState();
    const eliteApartment = {
      ...rookie,
      housingId: 'home_studio',
      p2pTrust: {
        ...rookie.p2pTrust,
        verifiedDeals: 35,
        userOrdersFilled: 20,
        score: 80,
      },
    };

    expect(getSpotLiquidDepthUsd(eliteApartment)).toBeGreaterThan(getSpotLiquidDepthUsd(rookie) * 3);

    const smallSlip = getSpotOrderImpactSlip(rookie, 20);
    const largeSlip = getSpotOrderImpactSlip(rookie, 180);
    const eliteLargeSlip = getSpotOrderImpactSlip(eliteApartment, 180);

    expect(largeSlip).toBeGreaterThan(smallSlip);
    expect(eliteLargeSlip).toBeLessThan(largeSlip);
    expect(BALANCE.p2p.userOrderFeeRate).toBeLessThan(BALANCE.spot.baseFeeRate);
  });

  test('story purchase gate redirects across clothing, cars, and housing in exact story chapter order', () => {
    const s0 = createInitialState();

    // At start (home_box #1 + car_none #1 + cloth_rags #1):
    // Story Ch.2 (cloth_hoodie #3) comes before Ch.3 (car_moped #2) & Ch.4 (home_basement #2),
    // so cloth_beanie (#2) is ready, cloth_hoodie (#3) requires cloth_beanie, and cars/housing redirect to Clothing!
    const gBeanie = getStoryPurchaseGate(s0, 'clothing', 'cloth_beanie');
    expect(gBeanie.allowed).toBe(true);
    expect(gBeanie.status).toBe('ready');

    const gHoodieBlockedByBeanie = getStoryPurchaseGate(s0, 'clothing', 'cloth_hoodie');
    expect(gHoodieBlockedByBeanie.allowed).toBe(false);
    expect(gHoodieBlockedByBeanie.status).toBe('blocked_by_same_category');
    expect(gHoodieBlockedByBeanie.requiredId).toBe('cloth_beanie');

    const gMopedBeforeHoodie = getStoryPurchaseGate(s0, 'car', 'car_moped');
    expect(gMopedBeforeHoodie.allowed).toBe(false);
    expect(gMopedBeforeHoodie.status).toBe('blocked_by_other_category');
    expect(gMopedBeforeHoodie.redirectCategory).toBe('clothing');
    expect(gMopedBeforeHoodie.requiredId).toBe('cloth_beanie');

    const gBasementBeforeHoodie = getStoryPurchaseGate(s0, 'housing', 'home_basement');
    expect(gBasementBeforeHoodie.allowed).toBe(false);
    expect(gBasementBeforeHoodie.status).toBe('blocked_by_other_category');
    expect(gBasementBeforeHoodie.redirectCategory).toBe('clothing');
    expect(gBasementBeforeHoodie.requiredId).toBe('cloth_beanie');

    // After buying cloth_beanie (#2): cloth_hoodie (#3) is ready; car_moped still redirects to cloth_hoodie
    const sWithBeanie = { ...s0, ownedClothingIds: ['cloth_rags', 'cloth_beanie'] };
    const gHoodieReady = getStoryPurchaseGate(sWithBeanie, 'clothing', 'cloth_hoodie');
    expect(gHoodieReady.allowed).toBe(true);
    expect(gHoodieReady.status).toBe('ready');

    const gMopedBlockedByHoodie = getStoryPurchaseGate(sWithBeanie, 'car', 'car_moped');
    expect(gMopedBlockedByHoodie.allowed).toBe(false);
    expect(gMopedBlockedByHoodie.status).toBe('blocked_by_other_category');
    expect(gMopedBlockedByHoodie.redirectCategory).toBe('clothing');
    expect(gMopedBlockedByHoodie.requiredId).toBe('cloth_hoodie');

    // After buying cloth_hoodie (#3): Car #2 (car_moped) is ready, Housing #2 (home_basement) redirects to Cars
    const sWithHoodie = { ...sWithBeanie, ownedClothingIds: ['cloth_rags', 'cloth_beanie', 'cloth_hoodie'] };
    const gMoped = getStoryPurchaseGate(sWithHoodie, 'car', 'car_moped');
    expect(gMoped.allowed).toBe(true);
    expect(gMoped.status).toBe('ready');

    const gBasementBeforeMoped = getStoryPurchaseGate(sWithHoodie, 'housing', 'home_basement');
    expect(gBasementBeforeMoped.allowed).toBe(false);
    expect(gBasementBeforeMoped.status).toBe('blocked_by_other_category');
    expect(gBasementBeforeMoped.redirectCategory).toBe('cars');
    expect(gBasementBeforeMoped.requiredId).toBe('car_moped');

    // After buying Moped (#2): Car #3 (car_beater) redirects to Housing #2 (home_basement)
    const afterMoped = { ...sWithHoodie, carId: 'car_moped' };
    const gBeaterBeforeBasement = getStoryPurchaseGate(afterMoped, 'car', 'car_beater');
    expect(gBeaterBeforeBasement.allowed).toBe(false);
    expect(gBeaterBeforeBasement.status).toBe('blocked_by_other_category');
    expect(gBeaterBeforeBasement.redirectCategory).toBe('housing');
    expect(gBeaterBeforeBasement.requiredId).toBe('home_basement');

    const gBasementAfterMoped = getStoryPurchaseGate(afterMoped, 'housing', 'home_basement');
    expect(gBasementAfterMoped.allowed).toBe(true);
    expect(gBasementAfterMoped.status).toBe('ready');

    // cloth_jacket (#4) requires home_basement (#2)
    const gJacketBlocked = getStoryPurchaseGate(afterMoped, 'clothing', 'cloth_jacket');
    expect(gJacketBlocked.allowed).toBe(false);
    expect(gJacketBlocked.status).toBe('blocked_by_other_category');
    expect(gJacketBlocked.redirectCategory).toBe('housing');
    expect(gJacketBlocked.requiredId).toBe('home_basement');

    // At home_studio (#5) + car_sedan (#5) + cloth_hoodie (#3): Ch.12 (cloth_founder #7) blocks Ch.13 (car_crossover #6) & Ch.14 (home_loft #6)
    const atStudio = { ...sWithHoodie, housingId: 'home_studio', carId: 'car_sedan' };
    const gCrossoverBlocked = getStoryPurchaseGate(atStudio, 'car', 'car_crossover');
    expect(gCrossoverBlocked.allowed).toBe(false);
    expect(gCrossoverBlocked.status).toBe('blocked_by_other_category');
    expect(gCrossoverBlocked.redirectCategory).toBe('clothing');
    expect(gCrossoverBlocked.requiredId).toBe('cloth_jacket');

    const atStudioWithFounder = {
      ...atStudio,
      ownedClothingIds: ['cloth_rags', 'cloth_beanie', 'cloth_hoodie', 'cloth_jacket', 'cloth_street', 'cloth_casual', 'cloth_founder'],
    };
    const gCrossoverReady = getStoryPurchaseGate(atStudioWithFounder, 'car', 'car_crossover');
    expect(gCrossoverReady.allowed).toBe(true);
    expect(gCrossoverReady.status).toBe('ready');

    // Final Ch.19 (cloth_tux #10) requires Ch.18 (home_penthouse #8)
    const beforePenthouse = {
      ...s0,
      housingId: 'home_villa',
      carId: 'car_hyper',
      ownedClothingIds: [
        'cloth_rags', 'cloth_beanie', 'cloth_hoodie', 'cloth_jacket',
        'cloth_street', 'cloth_casual', 'cloth_founder', 'cloth_suit', 'cloth_italian',
      ],
    };
    const gTuxBlocked = getStoryPurchaseGate(beforePenthouse, 'clothing', 'cloth_tux');
    expect(gTuxBlocked.allowed).toBe(false);
    expect(gTuxBlocked.status).toBe('blocked_by_other_category');
    expect(gTuxBlocked.redirectCategory).toBe('housing');
    expect(gTuxBlocked.requiredId).toBe('home_penthouse');

    const atPenthouse = { ...beforePenthouse, housingId: 'home_penthouse' };
    expect(getStoryPurchaseGate(atPenthouse, 'clothing', 'cloth_tux').allowed).toBe(true);
  });

  test('real-calendar-day streak, real-day daily quests all-complete bonus, daily events, and Weekend Sprint', () => {
    const coins = createInitialCoins();
    // 2026-12-12 is Saturday UTC, 2026-12-11 is Friday UTC
    const friMs = Date.UTC(2026, 11, 11, 12, 0, 0);
    const satMs = Date.UTC(2026, 11, 12, 12, 0, 0);
    const monMs = Date.UTC(2026, 11, 14, 12, 0, 0);

    // 1. Weekend Sprint active on Sat/Sun UTC, inactive on Fri/Mon UTC
    const friWk = getWeekendSprintInfo(friMs);
    expect(friWk.active).toBe(false);
    expect(friWk.seasonPtsMult).toBe(1);
    expect(friWk.nextStartsInMs).toBeGreaterThan(0);

    const satWk = getWeekendSprintInfo(satMs);
    expect(satWk.active).toBe(true);
    expect(satWk.seasonPtsMult).toBe(1.25);
    expect(satWk.dailyQuestCashMult).toBe(1.2);
    expect(satWk.p2pLimitMult).toBe(1.25);
    expect(satWk.sleepBonusFocus).toBe(8);
    expect(getEffectiveP2pSellerDailyLimit(100, satMs)).toBeGreaterThanOrEqual(125);

    // 2. Daily Event rotates by real UTC day, NOT by in-game day
    expect(getActiveDailyEvent(1, friMs).id).toBe(getActiveDailyEvent(999, friMs).id);
    expect(getActiveDailyEvent(1, friMs).id).not.toBe(getActiveDailyEvent(1, satMs).id);

    // 3. Real-calendar-day login streak increments on consecutive days & resets on missed day
    let st = createInitialState();
    const r1 = applyCommand(st, { type: 'claimStreak', nowMs: friMs }, { coins });
    expect(r1.ok).toBe(true);
    expect(r1.state.loginStreak).toBe(1);
    expect(r1.state.balance).toBe(st.balance + STREAK_REWARDS[0].cash);

    // Same real day double-claim blocked
    const rDup = applyCommand(r1.state, { type: 'claimStreak', nowMs: friMs + 3600_000 }, { coins });
    expect(rDup.ok).toBe(false);

    // Consecutive next real day -> streak 2
    const r2 = applyCommand(r1.state, { type: 'claimStreak', nowMs: satMs }, { coins });
    expect(r2.ok).toBe(true);
    expect(r2.state.loginStreak).toBe(2);
    expect(r2.state.balance).toBe(r1.state.balance + STREAK_REWARDS[1].cash);

    // Skipped Sunday -> Monday resets streak back to 1
    const rReset = applyCommand(r2.state, { type: 'claimStreak', nowMs: monMs }, { coins });
    expect(rReset.ok).toBe(true);
    expect(rReset.state.loginStreak).toBe(1);

    // 4. Claiming all daily quests grants DAILY_ALL_COMPLETE_BONUS on the final claim
    let qs = {
      ...createInitialState(),
      balance: 100,
      focus: 50,
      stress: 70,
      dailyStats: { tradesToday: 10, jobsToday: 5, p2pDealsToday: 5, minigamesToday: 2 },
    };
    const ev = getActiveDailyEvent(qs.day, satMs);
    const mult = (ev.dailyTaskCashMult ?? 1) * satWk.dailyQuestCashMult;
    let expectedCash = qs.balance;
    for (let i = 0; i < DAILY_TASKS.length; i++) {
      const task = DAILY_TASKS[i];
      const res = applyCommand(qs, { type: 'claimTask', taskId: task.id, nowMs: satMs }, { coins });
      expect(res.ok).toBe(true);
      expectedCash += Math.round(task.rewardCash * mult);
      if (i === DAILY_TASKS.length - 1) {
        expectedCash += Math.round(DAILY_ALL_COMPLETE_BONUS.cash * mult);
      }
      qs = res.state;
    }
    expect(qs.balance).toBe(expectedCash);
    expect(qs.claimedDailyTaskIds.length).toBe(DAILY_TASKS.length);
  });

  test('Weekly contracts, Season Pass Free/PRO, Trader Stats, and Smart Milestone Banner', () => {
    const coins = createInitialCoins();
    const nowMs = Date.UTC(2026, 11, 14, 12, 0, 0);

    // 1. Weekly contracts award cash + Season Points + all-complete bonus on final claim
    let ws = {
      ...createInitialState(),
      balance: 200,
      weeklyStats: { tradesWeek: 30, jobsWeek: 10, minigamesWeek: 6, p2pWeek: 6 },
    };
    let expectedCash = ws.balance;
    let expectedSp = ws.seasonBonusPoints;
    for (let i = 0; i < WEEKLY_TASKS.length; i++) {
      const wt = WEEKLY_TASKS[i];
      const res = applyCommand(ws, { type: 'claimWeeklyTask', taskId: wt.id, nowMs }, { coins });
      expect(res.ok).toBe(true);
      expectedCash += wt.rewardCash;
      expectedSp += wt.rewardSeasonPts;
      if (i === WEEKLY_TASKS.length - 1) {
        expectedCash += WEEKLY_ALL_COMPLETE_BONUS.cash;
        expectedSp += WEEKLY_ALL_COMPLETE_BONUS.seasonPts;
      }
      ws = res.state;
    }
    expect(ws.balance).toBe(expectedCash);
    expect(ws.seasonBonusPoints).toBe(expectedSp);
    expect(ws.claimedWeeklyTaskIds.length).toBe(WEEKLY_TASKS.length);
    // Double claim rejected
    const dupWeekly = applyCommand(ws, { type: 'claimWeeklyTask', taskId: WEEKLY_TASKS[0].id, nowMs }, { coins });
    expect(dupWeekly.ok).toBe(false);

    // 2. Season Pass: 30 tiers, 300 Stars PRO (599 RUB), claimAllSeasonPass & save hydration for tiers 21-30
    expect(SEASON_PASS_TIERS.length).toBe(30);
    expect(getDonateSku('sku_season_pass')?.stars).toBe(300);
    const t1 = SEASON_PASS_TIERS[0];
    // nowMs = 2026-12-14 -> 28 days after SEASON_EPOCH_MS (2026-11-16) => Season #2
    const ps = {
      ...createInitialState(),
      activeSeasonNumber: 2,
      balance: 100,
      seasonBonusPoints: t1.points + 25,
    };
    const freeOk = applyCommand(ps, { type: 'claimSeasonPassTier', tier: t1.tier, track: 'free', nowMs }, { coins });
    expect(freeOk.ok).toBe(true);
    expect(freeOk.state.seasonPassClaimedFree).toContain(t1.tier);
    const freeDup = applyCommand(freeOk.state, { type: 'claimSeasonPassTier', tier: t1.tier, track: 'free', nowMs }, { coins });
    expect(freeDup.ok).toBe(false);

    const proLocked = applyCommand(freeOk.state, { type: 'claimSeasonPassTier', tier: t1.tier, track: 'pro', nowMs }, { coins });
    expect(proLocked.ok).toBe(false);

    const boughtPro = applyCommand(
      freeOk.state,
      { type: 'applyVerifiedStarPurchase', skuId: 'sku_season_pass', chargeId: 'chg_pass_s2', nowMs },
      { coins }
    );
    expect(boughtPro.ok).toBe(true);
    expect(boughtPro.state.donate?.seasonPassProSeason).toBe(2);

    const proOk = applyCommand(boughtPro.state, { type: 'claimSeasonPassTier', tier: t1.tier, track: 'pro', nowMs }, { coins });
    expect(proOk.ok).toBe(true);
    expect(proOk.state.seasonPassClaimedPro).toContain(t1.tier);

    // claimAllSeasonPass collects all remaining unlocked tiers across Free + PRO up to tier 30
    const allUnlockedState = {
      ...proOk.state,
      activeTab: 'pass' as const,
      seasonBonusPoints: 15000,
    };
    const claimAllRes = applyCommand(allUnlockedState, { type: 'claimAllSeasonPass', nowMs }, { coins });
    expect(claimAllRes.ok).toBe(true);
    expect(claimAllRes.state.seasonPassClaimedFree?.length).toBe(30);
    expect(claimAllRes.state.seasonPassClaimedPro?.length).toBe(30);
    expect(claimAllRes.state.seasonPassClaimedPro).toContain(30);
    expect((claimAllRes.state.donate?.activeBoosts?.boost_vip_7d ?? 0)).toBeGreaterThan(nowMs);
    const claimAllAgain = applyCommand(claimAllRes.state, { type: 'claimAllSeasonPass', nowMs }, { coins });
    expect(claimAllAgain.ok).toBe(false);

    // Save hydration preserves pass tab and claimed tiers 21..30
    const hydratedPass = hydrateState({ state: claimAllRes.state, coins }, nowMs);
    expect(hydratedPass.state.activeTab).toBe('pass');
    expect(hydratedPass.state.seasonPassClaimedFree).toContain(30);
    expect(hydratedPass.state.seasonPassClaimedPro).toContain(30);

    // 3. computeTraderStats accurately computes winrate, net PnL, best & worst
    const stats = computeTraderStats([
      { id: '1', ts: 1, day: 1, coinId: 'BTC', kind: 'spot', side: 'buy', price: 100, qty: 1, totalUsd: 100 },
      { id: '2', ts: 2, day: 1, coinId: 'BTC', kind: 'spot', side: 'sell', price: 150, qty: 1, totalUsd: 150, pnlUsd: 50 },
      { id: '3', ts: 3, day: 1, coinId: 'ETH', kind: 'futures', side: 'long', price: 200, qty: 1, totalUsd: 200, pnlUsd: -20 },
      { id: '4', ts: 4, day: 2, coinId: 'SOL', kind: 'limit', side: 'sell', price: 30, qty: 5, totalUsd: 150, pnlUsd: 90 },
    ]);
    expect(stats.totalEntries).toBe(4);
    expect(stats.closedCount).toBe(3);
    expect(stats.wins).toBe(2);
    expect(stats.losses).toBe(1);
    expect(stats.winRatePct).toBe(67);
    expect(stats.totalPnl).toBe(120);
    expect(stats.bestTrade?.id).toBe('4');
    expect(stats.worstTrade?.id).toBe('3');

    // 4. SmartMilestoneBanner hides during tutorial/low cash, surfaces affordable next item once tutorialDone
    const duringTutorial = { ...createInitialState(), tutorialDone: false, balance: 250 };
    expect(getReadyAffordableMilestone(duringTutorial)).toBeNull();
    const poor = { ...createInitialState(), tutorialDone: true, balance: 10 };
    expect(getReadyAffordableMilestone(poor)).toBeNull();
    const readyCloth = { ...createInitialState(), tutorialDone: true, balance: 85 };
    const m = getReadyAffordableMilestone(readyCloth);
    expect(m).not.toBeNull();
    expect(m?.shopCategory).toBe('clothes');
  });
});

