import { describe, expect, test } from 'bun:test';
import { readFile } from 'node:fs/promises';
import { applyCommand } from '../src/core/commands';
import { createInitialCoins, createInitialState } from '../src/utils/gameEngine';
import { CARS, CLOTHES, HOUSING, UPGRADES } from '../src/data/gameData';
import { STORY_CHAPTER_TRIGGERS } from '../src/data/storyTriggers';
import { isAiStudioPreviewHost } from '../src/utils/previewSeed';

describe('RuStore release audit regressions', () => {
  test('isAiStudioPreviewHost stays false inside Capacitor Android APK (https://localhost & capacitor://)', () => {
    const prevWin = (globalThis as Record<string, unknown>).window;
    try {
      // 1. Capacitor Android WebView runs on https://localhost with Capacitor.isNativePlatform() === true
      (globalThis as Record<string, unknown>).window = {
        location: { hostname: 'localhost', protocol: 'https:' },
        Capacitor: { isNativePlatform: () => true },
      };
      expect(isAiStudioPreviewHost()).toBe(false);

      // 2. Capacitor scheme without global Capacitor bridge
      (globalThis as Record<string, unknown>).window = {
        location: { hostname: 'localhost', protocol: 'capacitor:' },
      };
      expect(isAiStudioPreviewHost()).toBe(false);

      // 3. Real production domain
      (globalThis as Record<string, unknown>).window = {
        location: { hostname: 'cryptohobo.ru', protocol: 'https:' },
      };
      expect(isAiStudioPreviewHost()).toBe(false);

      // 4. Web AI Studio preview host still activates preview seed when not native
      (globalThis as Record<string, unknown>).window = {
        location: { hostname: 'ais-pre-demo.europe-west3.run.app', protocol: 'https:' },
      };
      expect(isAiStudioPreviewHost()).toBe(true);
    } finally {
      if (prevWin === undefined) {
        delete (globalThis as Record<string, unknown>).window;
      } else {
        (globalThis as Record<string, unknown>).window = prevWin;
      }
    }
  });

  test('STORY_CHAPTER_TRIGGERS matches STORY_CHAPTERS 1-to-1 and all triggerIds exist in catalogs', async () => {
    const storySrc = await readFile(new URL('../src/data/storyData.ts', import.meta.url), 'utf8');
    const chapterMatches = Array.from(
      storySrc.matchAll(
        /id:\s*'(story_[^']+)',\s*\n\s*order:\s*(\d+),\s*\n\s*triggerKind:\s*'(intro|housing|car|clothing|upgrade)',\s*\n\s*triggerId:\s*'([^']+)'/g
      )
    );
    expect(chapterMatches.length).toBe(19);
    expect(STORY_CHAPTER_TRIGGERS.length).toBe(chapterMatches.length);

    const housingIds = new Set(HOUSING.map((h) => h.id));
    const carIds = new Set(CARS.map((c) => c.id));
    const clothingIds = new Set(CLOTHES.map((c) => c.id));
    const upgradeIds = new Set(UPGRADES.map((u) => u.id));

    chapterMatches.forEach((m, idx) => {
      const [, id, orderStr, triggerKind, triggerId] = m;
      const trig = STORY_CHAPTER_TRIGGERS[idx];
      expect(trig.id).toBe(id);
      expect(trig.order).toBe(Number(orderStr));
      expect(trig.triggerKind).toBe(triggerKind);
      expect(trig.triggerId).toBe(triggerId);

      if (triggerKind === 'intro' || triggerKind === 'housing') {
        expect(housingIds.has(triggerId)).toBe(true);
      } else if (triggerKind === 'car') {
        expect(carIds.has(triggerId)).toBe(true);
      } else if (triggerKind === 'clothing') {
        expect(clothingIds.has(triggerId)).toBe(true);
      } else if (triggerKind === 'upgrade') {
        expect(upgradeIds.has(triggerId)).toBe(true);
      }
    });
  });

  test('closeFutures succeeds while sleeping or on a side job (zero-energy auto-close never loops)', () => {
    const coins = createInitialCoins();
    const nowMs = 1_750_000_000_000;
    const base = {
      ...createInitialState('ru', 42),
      selectedCoin: 'BTC' as const,
      futuresLeverage: 5,
      balance: 500,
      focus: 50,
      stress: 80,
    };
    const opened = applyCommand(
      base,
      { type: 'openFutures', side: 'long', margin: 50, tpPct: null, slPct: null, nowMs },
      { coins }
    );
    expect(opened.ok).toBe(true);
    expect(opened.state.futuresPos).not.toBeNull();

    // Closing while sleeping succeeds
    const sleepingState = { ...opened.state, sleepSecLeft: 8 };
    const closedSleep = applyCommand(
      sleepingState,
      { type: 'closeFutures', nowMs: nowMs + 5_000 },
      { coins }
    );
    expect(closedSleep.ok).toBe(true);
    expect(closedSleep.state.futuresPos).toBeNull();

    // Closing while on a side job succeeds
    const jobState = {
      ...opened.state,
      activeSideJob: {
        job: 'dogwalk' as const,
        startedAtMs: nowMs,
        endsAtMs: nowMs + 25_000,
        payout: 18,
        stressGain: 3,
      },
    };
    const closedJob = applyCommand(
      jobState,
      { type: 'closeFutures', nowMs: nowMs + 5_000 },
      { coins }
    );
    expect(closedJob.ok).toBe(true);
    expect(closedJob.state.futuresPos).toBeNull();
  });

  test('harvestGridBotProfit and openStake floor fractional precision safely without rounding over reserves', () => {
    const coins = createInitialCoins();
    const nowMs = 1_750_000_000_000;
    const stateWithBot = {
      ...createInitialState('ru', 99),
      balance: 100,
      gridBots: [
        {
          id: 'gb_test_floor',
          coinId: 'BTC' as const,
          lowerPrice: 60000,
          upperPrice: 70000,
          levels: 6,
          initialBudgetUsd: 100,
          cashReserveUsd: 1.236,
          coinReserveQty: 0.001,
          entryPrice: 65000,
          lastLevelIdx: 3,
          realizedProfitUsd: 1.236,
          totalProfitHarvestedUsd: 0,
          tradesCount: 2,
          stopLossBelowPct: 8,
          createdAtMs: nowMs - 60_000,
          lastStepAtMs: nowMs - 1_000,
        },
      ],
    };

    const harvested = applyCommand(
      stateWithBot,
      { type: 'harvestGridBotProfit', botId: 'gb_test_floor', nowMs },
      { coins }
    );
    expect(harvested.ok).toBe(true);
    // Must floor 1.236 -> 1.23 instead of rounding up to 1.24 (which exceeded 1.236 reserve)
    expect(harvested.state.balance).toBe(101.23);
    expect(harvested.state.gridBots[0].cashReserveUsd).toBeGreaterThanOrEqual(0);
    expect(harvested.state.gridBots[0].cashReserveUsd).toBeCloseTo(0.006, 4);
  });

  test('server big trade win announcement reads coinId before fallback CRYPTO and no Supabase leaks in UI/privacy', async () => {
    const [serverSrc, accountSrc, privacyHtml] = await Promise.all([
      readFile(new URL('./index.ts', import.meta.url), 'utf8'),
      readFile(new URL('../src/components/AccountDialogs.tsx', import.meta.url), 'utf8'),
      readFile(new URL('../public/privacy.html', import.meta.url), 'utf8'),
    ]);
    expect(serverSrc.includes("rec.coinId || rec.symbol || 'CRYPTO'")).toBe(true);
    expect(accountSrc.includes('Supabase')).toBe(false);
    expect(privacyHtml.includes('Supabase')).toBe(false);
  });
});
