import { describe, expect, test } from 'bun:test';
import {
  CRASH_CONFIG,
  createInitialState,
  getCrashPointForRound,
  getSlotBetAmount,
  getSpotExecutionPrices,
  getStatusModifiers,
} from '../src/utils/gameEngine';
import { BALANCE } from '../src/core/balance';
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
});
