import { describe, expect, test } from 'bun:test';
import {
  CRASH_CONFIG,
  createInitialCoins,
  createInitialState,
  getCrashPointForRound,
  getSlotBetAmount,
  getSpotExecutionPrices,
  getSpotFeeRate,
  getStatusModifiers,
} from '../src/utils/gameEngine';
import {
  BALANCE,
  calcDiceMultiplier,
  calcMinesMultiplier,
  wheelExpectedReturn,
  WHEEL_SEGMENTS,
} from '../src/core/balance';
import { applyCommand } from '../src/core/commands';
import { COPY_STYLE_PARAMS, computeCopySessionState } from '../src/core/copytrade';
import { getListingRoundOutcome } from '../src/core/listing';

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
});


