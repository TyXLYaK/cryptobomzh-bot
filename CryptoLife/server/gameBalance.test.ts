import { describe, expect, test } from 'bun:test';
import {
  CRASH_CONFIG,
  createInitialCoins,
  createInitialState,
  getCrashPointForRound,
  getSlotBetAmount,
  getSpotExecutionPrices,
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
      state = settle.state;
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
      state = settle.state;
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

