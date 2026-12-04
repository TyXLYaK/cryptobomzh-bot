import { describe, expect, test } from 'bun:test';
import {
  CRASH_CONFIG,
  createInitialCoins,
  createInitialState,
  getBankLoanLimit,
  getClanResearchTotalSummary,
  getCrashPointForRound,
  getMaxFocus,
  getMaxStress,
  getPassiveRecoveryConfig,
  getSeasonPoints,
  getSeasonRoiPct,
  getShopBonuses,
  getSlotBetAmount,
  getSpotExecutionPrices,
  getSpotFeeRate,
  getStatusModifiers,
  getTournamentBonusMult,
  getWhaleWaveState,
} from '../src/utils/gameEngine';
import { sanitizeAndVerifySync } from '../src/core/antiCheat';
import { CARS, CLOTHES, CONSUMABLES, HOUSING, UPGRADES } from '../src/data/gameData';
import {
  applyOfflinePassiveRecovery,
  BALANCE,
  calcDiceMultiplier,
  calcMinesMultiplier,
  SIDE_JOB_IDS,
  stepPassiveFocusStress,
  wheelExpectedReturn,
  WHEEL_SEGMENTS,
} from '../src/core/balance';
import { evaluateAchievements } from '../src/core/achievements';
import { applyCommand } from '../src/core/commands';
import { DONATE_CATALOG } from '../src/core/donate';
import { COPY_STYLE_PARAMS, computeCopySessionState } from '../src/core/copytrade';
import { getListingRoundOutcome } from '../src/core/listing';
import {
  calculateP2PTrustScore,
  getAllowedReviewRatingBounds,
  getP2PTrustProfile,
  P2P_RULES,
} from '../src/core/p2pTrust';
import { hydrateState } from '../src/core/save';
import { stepPrices } from '../src/core/world';

describe('game economy balance', () => {
  test('crash cashout near 1.08x stays close to the configured 87% RTP', () => {
    const rounds = 50_000;
    let returned = 0;
    let sawLowCrash = false;

    for (let roundId = 1; roundId <= rounds; roundId++) {
      const crashPoint = getCrashPointForRound(roundId);
      if (crashPoint < 1.08) sawLowCrash = true;
      if (crashPoint >= 1.08) returned += 1.08;
    }

    const measuredRtp = returned / rounds;
    expect(CRASH_CONFIG.rtp).toBe(0.87);
    expect(sawLowCrash).toBe(true);
    expect(measuredRtp).toBeGreaterThan(0.85);
    expect(measuredRtp).toBeLessThan(0.89);
  });

  test('mines keeps every first-step multiplier > 1.0x and exact ~87% EV at all steps', () => {
    for (const minesCount of BALANCE.mines.validMinesCounts) {
      expect(calcMinesMultiplier(1, minesCount)).toBeGreaterThan(1.0);
      const maxSafe = BALANCE.mines.gridSize - minesCount;
      let survivalProb = 1;
      for (let k = 1; k <= maxSafe; k++) {
        survivalProb *= (BALANCE.mines.gridSize - minesCount - (k - 1)) / (BALANCE.mines.gridSize - (k - 1));
        const mult = calcMinesMultiplier(k, minesCount);
        const ev = survivalProb * mult;
        expect(ev).toBeGreaterThan(0.86);
        expect(ev).toBeLessThan(0.88);
      }
    }
  });

  test('dice keeps 6-sided multipliers decreasing with more faces and 87% RTP across simulation', () => {
    let prevMult = Infinity;
    for (let count = BALANCE.dice.minFaces; count <= BALANCE.dice.maxFaces; count++) {
      const mult = calcDiceMultiplier(count);
      expect(mult).toBeGreaterThan(1.0);
      expect(mult).toBeLessThan(prevMult);
      prevMult = mult;
      const ev = (count / BALANCE.dice.faces.length) * mult;
      expect(ev).toBeGreaterThan(0.86);
      expect(ev).toBeLessThan(0.88);
    }

    const coins = createInitialCoins();
    const rolls = 18_000;
    const bet = 25;
    let state = { ...createInitialState(), balance: 1_000_000 };
    let totalReturned = 0;

    for (let i = 0; i < rolls; i++) {
      const start = applyCommand(
        state,
        { type: 'diceStart', bet, faces: i % 2 === 0 ? [4, 5, 6] : [6] },
        { coins }
      );
      expect(start.ok).toBe(true);
      const settle = applyCommand(
        start.state,
        { type: 'diceSettle', bet, mult: start.dice!.mult },
        { coins }
      );
      expect(settle.ok).toBe(true);
      totalReturned += start.dice?.payout ?? 0;
      state = { ...settle.state, focus: 100, stress: 10 };
    }

    const measuredRtp = totalReturned / (rolls * bet);
    expect(measuredRtp).toBeGreaterThan(0.84);
    expect(measuredRtp).toBeLessThan(0.90);
  });

  test('wheel maintains 87% EV across all sectors and spin simulation', () => {
    expect(WHEEL_SEGMENTS.length).toBe(20);
    for (const sec of BALANCE.wheel.sectors) {
      const countInWheel = WHEEL_SEGMENTS.filter((id) => id === sec.id).length;
      expect(countInWheel).toBe(sec.count);
      expect(wheelExpectedReturn(sec.id)).toBeCloseTo(0.87, 6);
    }

    const coins = createInitialCoins();
    const spins = 10_000;
    const bet = 25;
    let state = { ...createInitialState(), balance: 1_000_000 };
    let totalReturned = 0;

    for (let i = 0; i < spins; i++) {
      const start = applyCommand(state, { type: 'wheelStart', bet, sector: 'bull' }, { coins });
      expect(start.ok).toBe(true);
      const settle = applyCommand(
        start.state,
        { type: 'wheelSettle', bet, mult: start.wheel!.mult },
        { coins }
      );
      expect(settle.ok).toBe(true);
      if (start.wheel!.mult > 0) {
        totalReturned += Number((bet * start.wheel!.mult).toFixed(2));
      }
      state = { ...settle.state, focus: 100, stress: 10 };
    }

    const measuredRtp = totalReturned / (spins * bet);
    expect(measuredRtp).toBeGreaterThan(0.84);
    expect(measuredRtp).toBeLessThan(0.9);
  });

  test('spot execution prices cannot create a flat-market buy/sell profit', () => {
    const price = 100;
    const { buyPrice, sellPrice } = getSpotExecutionPrices(price, 0.015);

    expect(buyPrice).toBeGreaterThan(price);
    expect(sellPrice).toBeLessThan(price);
    expect(sellPrice).toBeLessThan(buyPrice);
  });

  test('trade upgrades reduce stressed slippage rather than marking up sale prices', () => {
    const state = { ...createInitialState(), stress: 80 };
    const upgradedState = {
      ...state,
      upgrades: { ...state.upgrades, upg_news_feed: true },
    };

    expect(getStatusModifiers(upgradedState).spotSlipRate).toBeLessThan(
      getStatusModifiers(state).spotSlipRate
    );
  });

  test('slot bets stay within the supported $10-$100 range', () => {
    expect(getSlotBetAmount(10)).toBe(10);
    expect(getSlotBetAmount(100)).toBe(100);
    expect(getSlotBetAmount(10_000)).toBe(100);
    expect(getSlotBetAmount(Number.NaN)).toBe(25);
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
    const base = { ...createInitialState(), focus: 100, stress: 10 };
    const edgeNeutral = { ...createInitialState(), focus: 50, stress: 44 };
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
    const sTense = getStatusModifiers({ ...base, focus: 80, stress: 55 });
    const sPanic = getStatusModifiers({ ...base, focus: 80, stress: 75 });
    const sTilt = getStatusModifiers({ ...base, focus: 80, stress: 90 });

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

    const fTired = getStatusModifiers({ ...base, focus: 40, stress: 10 });
    const fDrained = getStatusModifiers({ ...base, focus: 20, stress: 10 });
    const fBurnout = getStatusModifiers({ ...base, focus: 5, stress: 10 });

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

    const worstState = { ...base, focus: 0, stress: 100 };
    const worstMod = getStatusModifiers(worstState);
    expect(worstMod.spotFeeMult).toBe(2.3);
    expect(getSpotFeeRate(worstState)).toBeCloseTo(0.0092, 6);
    expect(worstMod.recoveryMult).toBe(0.6);
  });

  test('active market & casino actions consume focus while exits/recovery stay unlocked at 0 focus', () => {
    const coins = createInitialCoins();
    const base = {
      ...createInitialState(),
      day: 7,
      balance: 5000,
      focus: 80,
      stress: 10,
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
    expect(applyCommand(exhausted, { type: 'slotsStart', bet: 25 }, { coins }).error).toBe('noFocus');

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
    const stressed = { ...base, leverage: 25, stress: 90 };
    expect(applyCommand(stressed, { type: 'setLeverage', leverage: 25 }, { coins }).error).toBe('locked');
    expect(
      applyCommand(stressed, { type: 'openFutures', side: 'long', margin: 50, tpPct: null, slPct: null }, { coins })
        .error
    ).toBe('locked');
  });

  test('passive focus (+1/150s), stress (-1/180s), and open futures (-5/+3 every 20s) timers work accurately', () => {
    // 1. Open futures drains -5 focus and +3 stress every 20s regardless of leverage
    let focus = 80;
    let stress = 10;
    let timers = { focusRegenSec: 0, stressReliefSec: 0, futuresDrainSec: 0 };

    for (let sec = 1; sec <= 20; sec++) {
      const res = stepPassiveFocusStress(focus, stress, true, timers);
      focus = res.focus;
      stress = res.stress;
      timers = res.timers;
      if (sec < 20) {
        expect(res.futuresDrainSecLeft).toBe(20 - sec);
        expect(focus).toBe(80);
        expect(stress).toBe(10);
      } else {
        expect(res.futuresDrainSecLeft).toBe(20);
        expect(res.changed).toBe(true);
        expect(focus).toBe(75);
        expect(stress).toBe(13);
      }
    }

    // 2. Without futures, starter focus recovers +1 every 150s and stress recovers -1 every 180s
    let res = stepPassiveFocusStress(75, 13, false, { focusRegenSec: 0, stressReliefSec: 0, futuresDrainSec: 5 });
    expect(res.futuresDrainSecLeft).toBe(0);
    expect(res.timers.futuresDrainSec).toBe(0);
    expect(res.focusRegenSecLeft).toBe(149);
    expect(res.stressReliefSecLeft).toBe(179);

    timers = { focusRegenSec: 0, stressReliefSec: 0, futuresDrainSec: 0 };
    focus = 98;
    stress = 2;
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
    // At t=180: stress dropped -1 to 1, focus gained +1 again only at t=300
    expect(focus).toBe(99);
    expect(stress).toBe(1);
    expect(res.focusRegenSecLeft).toBe(120);
    expect(res.stressReliefSecLeft).toBe(180);

    // Next 180 ticks hit 100 focus (clamped, timer 0) and 0 stress (clamped, timer 0)
    for (let sec = 181; sec <= 360; sec++) {
      res = stepPassiveFocusStress(focus, stress, false, timers);
      focus = res.focus;
      stress = res.stress;
      timers = res.timers;
    }
    expect(focus).toBe(100);
    expect(stress).toBe(0);
    expect(res.focusRegenSecLeft).toBe(0);
    expect(res.stressReliefSecLeft).toBe(0);
    expect(BALANCE.passive.futuresZeroWarningSec).toBe(10);

    // At 0 focus with an open futures position, shop consumables recover energy and keep position open,
    // while declining closes the futures position cleanly at the current coin price
    const coins = createInitialCoins();
    const opened = applyCommand(
      { ...createInitialState(), day: 7, balance: 1000, focus: 50, stress: 10, leverage: 5 },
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

  test('nerfed whale wave keeps drift gentle and PnL bonus modest', () => {
    // Minute :50 inside an hour is guaranteed active (2700s..3599s)
    const activeMs = 3_600_000 * 1000 + 3_000_000;
    const whale = getWhaleWaveState(activeMs);
    expect(whale.isActive).toBe(true);
    expect(whale.magnitudePct).toBeGreaterThanOrEqual(0.6);
    expect(whale.magnitudePct).toBeLessThanOrEqual(1.4);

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
    // Nerfed drift (~0.000408 per 1s tick) stays well under 0.15% on a neutral tick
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

  test('stress === 100 locks stress-adding actions while keeping relief and exits unlocked, and slider margins work cleanly', () => {
    const coins = createInitialCoins();
    const base = {
      ...createInitialState(),
      day: 7,
      balance: 2000,
      focus: 100,
      stress: 100,
      debt: 100,
      leverage: 5,
      selectedCoin: 'BTC' as const,
      holdings: { ...createInitialState().holdings, BTC: 0.05 },
    };
    const nowMs = 1_700_000_000_000;
    const expectedRu = 'У вас трясутся руки, нужно снять напряжение (Понизьте уровень стресса)';

    const subNowMs = 3_600_000_000;
    const lockedCalls = [
      applyCommand(base, { type: 'openFutures', side: 'long', margin: 37.5, tpPct: null, slPct: null }, { coins }),
      applyCommand(base, { type: 'spotTrade', side: 'buy', qty: 0.001, nowMs }, { coins }),
      applyCommand(base, { type: 'createLimitOrder', side: 'buy', qty: 0.001, targetPrice: 50_000, nowMs }, { coins }),
      applyCommand(base, { type: 'borrow', amount: 50 }, { coins }),
      applyCommand({ ...base, balance: 100, holdings: {} }, { type: 'sideJob', job: 'courier', nowMs }, { coins }),
      applyCommand(base, { type: 'slotsStart', bet: 25 }, { coins }),
      applyCommand(base, { type: 'minesStart', bet: 25, minesCount: 3 }, { coins }),
      applyCommand(base, { type: 'diceStart', bet: 25, faces: [6] }, { coins }),
      applyCommand(base, { type: 'wheelStart', bet: 25, sector: 'bull' }, { coins }),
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

    // Stress relief, repaying debt, and selling spot remain unlocked at 100 stress
    expect(applyCommand(base, { type: 'buyConsumable', id: 'coffee' }, { coins }).ok).toBe(true);
    expect(applyCommand(base, { type: 'repay', amount: 50 }, { coins }).ok).toBe(true);
    expect(applyCommand(base, { type: 'spotTrade', side: 'sell', qty: 0.001, nowMs }, { coins }).ok).toBe(true);

    // Exact fractional / non-preset slider futures margins work across leverages
    const calmState = { ...base, stress: 10, leverage: 25, balance: 1000 };
    const sliderOpen = applyCommand(
      calmState,
      { type: 'openFutures', side: 'long', margin: 37.5, tpPct: null, slPct: null },
      { coins }
    );
    expect(sliderOpen.ok).toBe(true);
    expect(sliderOpen.state.futuresPos?.margin).toBe(37.5);
  });

  test('offline passive recovery restores energy (+1/150s starter) and reduces stress (-1/180s) while player is away', () => {
    // 600s (10 minutes) offline -> +4 focus (600/150), -3 stress (600/180 = 3 rem 60)
    const r = applyOfflinePassiveRecovery(40, 50, 600);
    expect(r.focus).toBe(44);
    expect(r.focusGained).toBe(4);
    expect(r.stress).toBe(47);
    expect(r.stressRelieved).toBe(3);
    expect(r.timers.focusRegenSec).toBe(0);
    expect(r.timers.stressReliefSec).toBe(60);

    // Hydrating a saved bundle from 12.5 minutes ago applies offline recovery automatically
    const savedAt = 1_700_000_000_000;
    const nowAt = savedAt + 750 * 1000; // 12.5 min -> +5 focus (750/150), -4 stress (750/180)
    const hydrated = hydrateState(
      {
        version: 4,
        savedAtMs: savedAt,
        state: { focus: 20, stress: 30, lastPassiveAtMs: savedAt },
      },
      nowAt
    );
    expect(hydrated.state.focus).toBe(25);
    expect(hydrated.state.stress).toBe(26);
    expect(hydrated.state.lastPassiveAtMs).toBe(nowAt);
  });

  test('P2P trust enforces newbie $150 cap (<10 reviews), anti-bombing unique-pair dedup, and game-wide buffs/debuffs', () => {
    const baseMs = 1_700_000_000_000;
    // Duplicate reviews from the same reviewer within 7 days only count once
    const farmed = calculateP2PTrustScore(
      Array.from({ length: 12 }, (_, i) => ({
        reviewerUserId: 9001,
        rating: 5,
        isScamFlag: false,
        createdAtMs: baseMs + i * 60_000,
      }))
    );
    expect(farmed.ratedDeals).toBe(1);
    expect(farmed.ratingPct).toBeNull(); // still probation (<10 unique reviews)

    const newbieProfile = getP2PTrustProfile({
      ratingPct: farmed.ratingPct,
      ratedDeals: farmed.ratedDeals,
      scamStrikes: 0,
      dealsToday: 0,
    });
    expect(newbieProfile.tier).toBe('newbie');
    expect(newbieProfile.maxDealUsd).toBe(P2P_RULES.newbieMaxDealUsd);

    // 10 unique 5-star reviews unlock Elite (98-100%)
    const eliteScore = calculateP2PTrustScore(
      Array.from({ length: 10 }, (_, i) => ({
        reviewerUserId: 2000 + i,
        rating: 5,
        isScamFlag: false,
        createdAtMs: baseMs + i * 60_000,
      }))
    );
    expect(eliteScore.ratedDeals).toBe(10);
    expect(eliteScore.ratingPct).toBe(100);

    // Honest completed deals cannot be review-bombed below 4 stars
    expect(getAllowedReviewRatingBounds('completed_honest')).toEqual({
      minStars: 4,
      maxStars: 5,
      allowScamFlag: false,
    });
    expect(getAllowedReviewRatingBounds('disputed_scam_caught').allowScamFlag).toBe(true);

    // Game-wide buffs for Elite vs debuffs for Scammer
    const neutralState = { ...createInitialState(), focus: 100, stress: 10 };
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
    expect(eliteMod.jobMult).toBeGreaterThan(neutralMod.jobMult);
    expect(eliteMod.stressGainMult).toBeLessThan(neutralMod.stressGainMult);
    expect(getBankLoanLimit('home_box', eliteState.p2pTrust)).toBeGreaterThan(
      getBankLoanLimit('home_box', neutralState.p2pTrust)
    );

    expect(scammerMod.spotFeeMult).toBeGreaterThan(neutralMod.spotFeeMult);
    expect(scammerMod.jobMult).toBeLessThan(neutralMod.jobMult);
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

    // Higher maxStress unlocks actions at stress=100 (below 150) and locks at stress=150
    const coins = createInitialCoins();
    const at100Stress = { ...maxedState, focus: 120, stress: 100 };
    expect(getStatusModifiers(at100Stress).stressTier).toBe('tense'); // 100/150 = 66.7%
    expect(applyCommand(at100Stress, { type: 'slotsStart', bet: 25 }, { coins }).ok).toBe(true);

    const at150Stress = { ...maxedState, focus: 120, stress: 150 };
    expect(applyCommand(at150Stress, { type: 'slotsStart', bet: 25 }, { coins }).error).toBe('maxStress');

    // Passive & offline recovery respect dynamic maxFocus up to 150
    const offRec = applyOfflinePassiveRecovery(145, 20, 1200, undefined, 150, 150);
    expect(offRec.focus).toBe(150);
    expect(offRec.stress).toBe(14);
  });

  test('all 6 side jobs use integer energy/stress costs and stay balanced', () => {
    expect(SIDE_JOB_IDS.length).toBe(6);
    const coins = createInitialCoins();
    for (const jobId of SIDE_JOB_IDS) {
      const cfg = BALANCE.sideJob[jobId];
      expect(Number.isInteger(cfg.focusCost)).toBe(true);
      expect(Number.isInteger(cfg.stressGain)).toBe(true);
      expect(cfg.focusCost).toBeGreaterThan(0);
      expect(cfg.stressGain).toBeGreaterThan(0);
      expect(cfg.payout).toBeGreaterThan(0);

      const st = { ...createInitialState(), focus: 100, stress: 0 };
      const res = applyCommand(st, { type: 'sideJob', job: jobId, nowMs: 1_000_000 }, { coins });
      expect(res.ok).toBe(true);
      expect(res.state.focus).toBe(100 - cfg.focusCost);
      expect(res.state.activeSideJob?.job).toBe(jobId);
      expect(res.state.activeSideJob?.stressGain).toBe(cfg.stressGain);
    }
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
});




