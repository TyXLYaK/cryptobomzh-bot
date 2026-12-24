import { describe, expect, test } from 'bun:test';
import { sanitizeAndVerifySync } from '../src/core/antiCheat';
import { applyCommand } from '../src/core/commands';
import {
  getActiveWhaleCoinAtMs,
  getGridBotMetrics,
  getGridLevelPrices,
  GRID_BOT_LIMITS,
  stepGridBots,
} from '../src/core/gridBot';
import { ServerMarketEngine } from '../src/core/marketFeed';
import { hydrateState } from '../src/core/save';
import { createInitialCoins, createInitialState, getGrossAssets } from '../src/utils/gameEngine';

describe('Spot Grid Bot — corridor fills, Stop-Loss, harvest, equity & anti-cheat', () => {
  const baseMs = Date.UTC(2026, 11, 16, 12, 0, 0);

  test('openGridBot splits budget 50/50, deducts cash & focus, enforces min budget, bounds & slots', () => {
    const coins = createInitialCoins();
    const eth = coins.find((c) => c.id === 'ETH')!;
    let state = createInitialState();
    state.balance = 1000;
    state.focus = 100;
    state.housingId = 'home_box'; // 1 slot

    const lower = Number((eth.price * 0.94).toFixed(4));
    const upper = Number((eth.price * 1.06).toFixed(4));

    // Locked on a brand-new account before Stage 8 (grid_bot unlock)
    const locked = applyCommand(
      state,
      { type: 'openGridBot', coinId: 'ETH', lowerPrice: lower, upperPrice: upper, levels: 6, budgetUsd: 200, nowMs: baseMs },
      { coins }
    );
    expect(locked.ok).toBe(false);
    expect(locked.error).toBe('locked');

    // Unlock progression
    state.stats = { ...state.stats, tradesCount: 12 };

    // Below $25 min rejected
    const tiny = applyCommand(
      state,
      { type: 'openGridBot', coinId: 'ETH', lowerPrice: lower, upperPrice: upper, levels: 6, budgetUsd: 10, nowMs: baseMs },
      { coins }
    );
    expect(tiny.ok).toBe(false);

    // Price outside corridor rejected
    const outside = applyCommand(
      state,
      { type: 'openGridBot', coinId: 'ETH', lowerPrice: eth.price * 1.02, upperPrice: eth.price * 1.1, levels: 6, budgetUsd: 200, nowMs: baseMs },
      { coins }
    );
    expect(outside.ok).toBe(false);

    // Grid step too narrow to beat round-trip maker fees rejected (1.6% total width / 8 grids = 0.20% step)
    const tooTight = applyCommand(
      state,
      {
        type: 'openGridBot',
        coinId: 'ETH',
        lowerPrice: Number((eth.price * 0.992).toFixed(4)),
        upperPrice: Number((eth.price * 1.008).toFixed(4)),
        levels: 8,
        budgetUsd: 200,
        nowMs: baseMs,
      },
      { coins }
    );
    expect(tooTight.ok).toBe(false);

    // Launch legit $400 bot
    const opened = applyCommand(
      state,
      {
        type: 'openGridBot',
        coinId: 'ETH',
        lowerPrice: lower,
        upperPrice: upper,
        levels: 6,
        budgetUsd: 400,
        stopLossBelowPct: 4,
        nowMs: baseMs,
      },
      { coins }
    );
    expect(opened.ok).toBe(true);
    expect(opened.state.balance).toBe(600);
    expect(opened.state.focus).toBe(100 - GRID_BOT_LIMITS.openFocusCost);
    expect(opened.state.gridBots?.length).toBe(1);
    const bot = opened.state.gridBots![0];
    expect(bot.cashReserveUsd).toBeCloseTo(200, 2);
    expect(bot.coinQty).toBeGreaterThan(0);

    // Net worth stays ~1000 (minus tiny 0.1% fee on half budget = ~$0.20)
    expect(getGrossAssets(opened.state, coins)).toBeCloseTo(999.8, 0);

    // Slot 2 rejected on starter housing
    const second = applyCommand(
      opened.state,
      { type: 'openGridBot', coinId: 'ETH', lowerPrice: lower, upperPrice: upper, levels: 6, budgetUsd: 200, nowMs: baseMs + 1000 },
      { coins }
    );
    expect(second.ok).toBe(false);
  });

  test('stepGridBots executes buy-on-dip and sell-on-bounce fills and books realized profit', () => {
    const coins = createInitialCoins();
    const eth = coins.find((c) => c.id === 'ETH')!;
    let state = createInitialState();
    state.balance = 1000;
    state.focus = 100;
    state.stats = { ...state.stats, tradesCount: 12 };
    const lower = Number((eth.price * 0.94).toFixed(4));
    const upper = Number((eth.price * 1.06).toFixed(4));

    const opened = applyCommand(
      state,
      { type: 'openGridBot', coinId: 'ETH', lowerPrice: lower, upperPrice: upper, levels: 6, budgetUsd: 600, nowMs: baseMs },
      { coins }
    );
    expect(opened.ok).toBe(true);
    const startBot = opened.state.gridBots![0];
    const gridLevels = getGridLevelPrices(lower, upper, 6);

    // Drop 2 grid levels -> triggers BUY fills
    const dipPrice = gridLevels[Math.max(0, startBot.lastLevelIdx - 2)];
    const dipCoins = coins.map((c) => (c.id === 'ETH' ? { ...c, price: dipPrice } : c));
    const afterDip = stepGridBots(opened.state, dipCoins, baseMs + 2000);
    expect(afterDip.changed).toBe(true);
    expect(afterDip.state.gridBots![0].coinQty).toBeGreaterThan(startBot.coinQty);
    expect(afterDip.state.gridBots![0].cashReserveUsd).toBeLessThan(startBot.cashReserveUsd);

    // Bounce 3 grid levels up -> triggers SELL fills and books spread profit
    const bouncePrice = gridLevels[Math.min(6, afterDip.state.gridBots![0].lastLevelIdx + 3)];
    const bounceCoins = coins.map((c) => (c.id === 'ETH' ? { ...c, price: bouncePrice } : c));
    const afterBounce = stepGridBots(afterDip.state, bounceCoins, baseMs + 5000);
    const bouncedBot = afterBounce.state.gridBots![0];
    expect(bouncedBot.realizedProfitUsd).toBeGreaterThan(0);
    expect(bouncedBot.tradesCount).toBeGreaterThan(afterDip.state.gridBots![0].tradesCount);

    // Harvest realized profit into cash wallet without closing the bot
    const harvested = applyCommand(
      afterBounce.state,
      { type: 'harvestGridBotProfit', botId: bouncedBot.id, nowMs: baseMs + 6000 },
      { coins: bounceCoins }
    );
    expect(harvested.ok).toBe(true);
    expect(harvested.state.balance).toBeGreaterThan(opened.state.balance);
    expect(harvested.state.gridBots?.length).toBe(1);
    expect(harvested.state.gridBots![0].totalProfitHarvestedUsd).toBeGreaterThan(0);

    // Anti-exploit: tiny boundary jitter (+/-0.1%) around anchor price produces ZERO fills and ZERO phantom profit
    let jitterState = opened.state;
    const anchorPrice = gridLevels[startBot.lastLevelIdx];
    for (let i = 0; i < 6; i++) {
      const p = i % 2 === 0 ? anchorPrice * 0.999 : anchorPrice * 1.001;
      const jitterCoins = coins.map((c) => (c.id === 'ETH' ? { ...c, price: p } : c));
      const stepped = stepGridBots(jitterState, jitterCoins, baseMs + 10_000 + i * 1000);
      jitterState = stepped.state;
    }
    expect(jitterState.gridBots![0].tradesCount).toBe(0);
    expect(jitterState.gridBots![0].realizedProfitUsd).toBe(0);
  });

  test('Stop-Loss closes bot into cash on crash and stopGridBot supports keepCoins vs cash', () => {
    const coins = createInitialCoins();
    const doge = coins.find((c) => c.id === 'DOGE')!;
    let state = createInitialState();
    state.balance = 500;
    state.focus = 100;
    state.stats = { ...state.stats, tradesCount: 12 };
    const lower = Number((doge.price * 0.94).toFixed(6));
    const upper = Number((doge.price * 1.06).toFixed(6));

    const opened = applyCommand(
      state,
      {
        type: 'openGridBot',
        coinId: 'DOGE',
        lowerPrice: lower,
        upperPrice: upper,
        levels: 6,
        budgetUsd: 300,
        stopLossBelowPct: 4,
        nowMs: baseMs,
      },
      { coins }
    );
    const bot = opened.state.gridBots![0];

    // Crash -10% below lower bound -> Stop-Loss fires automatically
    const crashCoins = coins.map((c) => (c.id === 'DOGE' ? { ...c, price: lower * 0.9 } : c));
    const afterCrash = stepGridBots(opened.state, crashCoins, baseMs + 5000);
    expect(afterCrash.stopLosses.length).toBe(1);
    expect(afterCrash.state.gridBots?.length).toBe(0);
    expect(afterCrash.state.balance).toBeGreaterThan(opened.state.balance);
    expect(afterCrash.state.gridBotHistory?.[0].reason).toBe('stop_loss');

    // Manual stop keeping coins moves held coins into wallet
    const stoppedKeep = applyCommand(
      opened.state,
      { type: 'stopGridBot', botId: bot.id, keepCoins: true, nowMs: baseMs + 3000 },
      { coins }
    );
    expect(stoppedKeep.ok).toBe(true);
    expect(stoppedKeep.state.holdings.DOGE).toBeCloseTo(bot.coinQty, 5);
    expect(stoppedKeep.state.avgEntryPrices.DOGE).toBeGreaterThan(0);
    expect(stoppedKeep.state.gridBots?.length).toBe(0);
    expect(getGridBotMetrics(bot, lower * 0.9).status).toBe('out_below');
  });

  test('hydrateState and sanitizeAndVerifySync reject tampered budget, bounds & forged reserves', () => {
    const coins = createInitialCoins();
    const eth = coins.find((c) => c.id === 'ETH')!;
    const lower = Number((eth.price * 0.94).toFixed(4));
    const upper = Number((eth.price * 1.06).toFixed(4));

    const validBot = {
      id: 'gb_legit',
      coinId: 'ETH' as const,
      lowerPrice: lower,
      upperPrice: upper,
      levels: 6,
      initialBudgetUsd: 400,
      entryPrice: eth.price,
      cashReserveUsd: 200,
      coinQty: Number(((200 * 0.999) / eth.price).toFixed(6)),
      lastLevelIdx: 3,
      realizedProfitUsd: 0,
      totalProfitHarvestedUsd: 0,
      tradesCount: 0,
      stopLossBelowPct: 4,
      startedAtMs: baseMs,
      lastFillAtMs: baseMs,
      recentFills: [],
    };

    const existingState = createInitialState();
    existingState.balance = 600;
    existingState.housingId = 'home_studio';
    existingState.stats = { ...existingState.stats, tradesCount: 12 };
    existingState.gridBots = [validBot];

    // Hydrate drops inverted corridor
    const hydrated = hydrateState(
      {
        version: 4,
        savedAtMs: baseMs,
        state: {
          ...existingState,
          marketTradeTab: 'grid',
          gridBots: [{ ...validBot, lowerPrice: upper, upperPrice: lower }],
        },
        coins,
      },
      baseMs + 1000
    );
    expect(hydrated.state.marketTradeTab).toBe('grid');
    expect(hydrated.state.gridBots?.length).toBe(0);

    // Anti-cheat flags tampered budget/cashReserve and restores trusted server bot
    const tampered = {
      ...existingState,
      gridBots: [{ ...validBot, initialBudgetUsd: 4000, cashReserveUsd: 99_999 }],
    };
    const verified = sanitizeAndVerifySync({
      existingState: existingState as unknown as Record<string, unknown>,
      incomingState: tampered as unknown as Record<string, unknown>,
      incomingCoins: coins,
      existingCoins: coins,
      existingUpdatedAtMs: baseMs,
      isInClan: false,
      nowMs: baseMs + 60_000,
    });
    expect(verified.ok).toBe(false);
    const fixed = (verified.verifiedState.gridBots as Array<typeof validBot> | undefined)?.[0];
    expect(fixed?.initialBudgetUsd).toBe(400);
    expect(fixed?.cashReserveUsd).toBe(200);

    // Anti-cheat catches subtle reserve/profit inflation (+$160 in 1 min on unchanged price)
    const subtleTamper = sanitizeAndVerifySync({
      existingState: existingState as unknown as Record<string, unknown>,
      incomingState: {
        ...existingState,
        gridBots: [{ ...validBot, cashReserveUsd: 360, realizedProfitUsd: 160, tradesCount: 25 }],
      } as unknown as Record<string, unknown>,
      incomingCoins: coins,
      existingCoins: coins,
      existingUpdatedAtMs: baseMs,
      isInClan: false,
      nowMs: baseMs + 60_000,
    });
    expect(subtleTamper.ok).toBe(false);
    const subtleFixed = (subtleTamper.verifiedState.gridBots as Array<typeof validBot> | undefined)?.[0];
    expect(subtleFixed?.cashReserveUsd).toBe(200);

    // Anti-cheat rejects backdated brand-new bot
    const backdatedNew = sanitizeAndVerifySync({
      existingState: existingState as unknown as Record<string, unknown>,
      incomingState: {
        ...existingState,
        gridBots: [
          validBot,
          { ...validBot, id: 'gb_backdated', startedAtMs: baseMs - 24 * 3_600_000 },
        ],
      } as unknown as Record<string, unknown>,
      incomingCoins: coins,
      existingCoins: coins,
      existingUpdatedAtMs: baseMs,
      isInClan: false,
      nowMs: baseMs + 60_000,
    });
    expect(backdatedNew.ok).toBe(false);
    expect(
      (backdatedNew.verifiedState.gridBots as Array<typeof validBot> | undefined)?.some(
        (b) => b.id === 'gb_backdated'
      )
    ).toBe(false);
  });

  test('Whale Wave +10% maker bonus and ServerMarketEngine offline replay work deterministically and idempotently', () => {
    // 1. Verify Whale Wave :50-:59 gives +10% higher realized spread profit on active whale coin
    const whaleMs = Date.UTC(2026, 11, 16, 12, 55, 0); // :55 UTC -> active Whale Wave
    const normalMs = Date.UTC(2026, 11, 16, 12, 20, 0); // :20 UTC -> no Whale Wave
    const whaleCoinId = getActiveWhaleCoinAtMs(whaleMs);
    expect(whaleCoinId).not.toBeNull();
    expect(getActiveWhaleCoinAtMs(normalMs)).toBeNull();

    const coins = createInitialCoins();
    const targetCoin = coins.find((c) => c.id === whaleCoinId)!;
    const lower = Number((targetCoin.price * 0.96).toFixed(6));
    const upper = Number((targetCoin.price * 1.04).toFixed(6));
    const levels = getGridLevelPrices(lower, upper, 6);

    const baseState = createInitialState();
    baseState.balance = 2000;
    baseState.focus = 100;
    baseState.stats = { ...baseState.stats, tradesCount: 12 };

    const opened = applyCommand(
      baseState,
      {
        type: 'openGridBot',
        coinId: whaleCoinId!,
        lowerPrice: lower,
        upperPrice: upper,
        levels: 6,
        budgetUsd: 1000,
        nowMs: normalMs,
      },
      { coins }
    );
    expect(opened.ok).toBe(true);
    const bot0 = opened.state.gridBots![0];
    const bouncePrice = levels[Math.min(6, bot0.lastLevelIdx + 2)];
    const bounceCoins = coins.map((c) => (c.id === whaleCoinId ? { ...c, price: bouncePrice } : c));

    const normalSell = stepGridBots(opened.state, bounceCoins, normalMs + 5000);
    const whaleSell = stepGridBots(opened.state, bounceCoins, whaleMs);
    const normalProfit = normalSell.state.gridBots![0].realizedProfitUsd;
    const whaleProfit = whaleSell.state.gridBots![0].realizedProfitUsd;
    expect(normalProfit).toBeGreaterThan(0);
    expect(whaleProfit).toBeCloseTo(normalProfit * (1 + GRID_BOT_LIMITS.whaleSellBonusRate), 2);

    // 2. Verify ServerMarketEngine 2h deterministic offline replay executes fills and is strictly idempotent
    const engine = new ServerMarketEngine();
    const secret = 'test-grid-offline-secret';
    const t0 = Date.UTC(2026, 11, 16, 14, 0, 0);
    const t2h = t0 + 2 * 60 * 60 * 1000;
    const snap0 = engine.getSnapshot(t0, secret, null);
    expect(snap0.mode).toBe('full');
    if (snap0.mode !== 'full') return;

    const btc0 = snap0.coins.find((c) => c.id === 'BTC')!;
    const eth0 = snap0.coins.find((c) => c.id === 'ETH')!;
    const liveCoins0 = coins.map((c) => {
      const s = snap0.coins.find((x) => x.id === c.id);
      return s ? { ...c, price: s.price, prevPrice: s.prevPrice, history: s.history } : c;
    });

    const st2 = createInitialState();
    st2.balance = 5000;
    st2.focus = 100;
    st2.housingId = 'home_studio'; // 2 slots
    st2.stats = { ...st2.stats, tradesCount: 12 };

    const openBtc = applyCommand(
      st2,
      {
        type: 'openGridBot',
        coinId: 'BTC',
        lowerPrice: Number((btc0.price * 0.98).toFixed(4)),
        upperPrice: Number((btc0.price * 1.02).toFixed(4)),
        levels: 6,
        budgetUsd: 1000,
        stopLossBelowPct: null,
        nowMs: t0,
      },
      { coins: liveCoins0 }
    );
    const openBoth = applyCommand(
      openBtc.state,
      {
        type: 'openGridBot',
        coinId: 'ETH',
        lowerPrice: Number((eth0.price * 0.96).toFixed(4)),
        upperPrice: Number((eth0.price * 1.04).toFixed(4)),
        levels: 6,
        budgetUsd: 1000,
        stopLossBelowPct: null,
        nowMs: t0,
      },
      { coins: liveCoins0 }
    );
    expect(openBoth.ok).toBe(true);

    const replay1 = engine.replayGridBotsOffline(openBoth.state.gridBots!, t0, t2h, 1, secret);
    expect(replay1.changed).toBe(true);
    expect(replay1.fillsCount).toBeGreaterThan(0);
    expect(replay1.bots.every((b) => (b.lastEvalAtMs ?? 0) === t2h)).toBe(true);

    // Immediate re-run at the same timestamp must execute ZERO duplicate fills
    const replayAgain = engine.replayGridBotsOffline(replay1.bots, t0, t2h, 1, secret);
    expect(replayAgain.changed).toBe(false);
    expect(replayAgain.fillsCount).toBe(0);
  });
});
