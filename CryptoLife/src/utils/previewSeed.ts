import type { Coin, GameState } from '../types/game';
import { normalizeBoostVault } from '../core/boostVault';
import { getUnlockedFeatures } from '../core/unlocks';
import { ALL_UI_THEME_IDS } from '../core/uiThemes';

/**
 * True ONLY inside AI Studio dev/shared preview hosts (*.run.app / localhost)
 * when not running inside Telegram WebApp and without an authenticated prod session.
 * Never activates on real production domains, Telegram, or native APK builds.
 */
export function isAiStudioPreviewHost(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const win = window as unknown as {
      Capacitor?: { isNativePlatform?: () => boolean };
    };
    if (win.Capacitor?.isNativePlatform?.()) return false;
    if ((window.location.protocol || '').toLowerCase() === 'capacitor:') return false;
  } catch {
    // ignore runtime probe errors
  }
  const envChannel = String(
    (import.meta as unknown as { env?: Record<string, unknown> })?.env?.VITE_STORE_CHANNEL || ''
  )
    .trim()
    .toLowerCase();
  if (envChannel === 'rustore' || envChannel === 'google_play') return false;
  const host = (window.location.hostname || '').toLowerCase();
  return (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host.endsWith('.run.app')
  );
}

/**
 * Seeds an unlocked mid-game character ONLY in AI Studio preview so every tab
 * (Spot, Futures, Options, P2P, Listing, Clans, Top, Friends, Shop, Bank, Minigames)
 * can be inspected and tested immediately without grinding 12 trades first.
 */
export function applyAiStudioPreviewSeed(
  state: GameState,
  coins: Coin[],
  opts: { isTelegram: boolean; hasOnlineSession: boolean }
): GameState {
  if (!isAiStudioPreviewHost() || opts.isTelegram || opts.hasOnlineSession) {
    return state;
  }
  const unlocked = getUnlockedFeatures(state, coins);
  const allUnlocked =
    unlocked.bank &&
    unlocked.limit_orders &&
    unlocked.social &&
    unlocked.clans &&
    unlocked.p2p &&
    unlocked.options &&
    unlocked.listing &&
    unlocked.futures;
  const existingThemeSet = new Set(Array.isArray(state.unlockedUiThemes) ? state.unlockedUiThemes : []);
  const allThemesUnlocked = ALL_UI_THEME_IDS.every((id) => existingThemeSet.has(id));
  if (allUnlocked && allThemesUnlocked) return state;
  if (allUnlocked && !allThemesUnlocked) {
    return {
      ...state,
      unlockedUiThemes: [...ALL_UI_THEME_IDS],
    };
  }

  const btcPrice = coins.find((c) => c.id === 'BTC')?.price ?? 68000;
  const ethPrice = coins.find((c) => c.id === 'ETH')?.price ?? 3400;
  const solPrice = coins.find((c) => c.id === 'SOL')?.price ?? 165;

  return {
    ...state,
    unlockedUiThemes: [...ALL_UI_THEME_IDS],
    balance: Math.max(state.balance, 4850),
    peakNetWorth: Math.max(state.peakNetWorth, 7600),
    day: Math.max(state.day, 14),
    loginStreak: Math.max(state.loginStreak, 4),
    focus: Math.max(state.focus, 115),
    stress: Math.max(state.stress, 92),
    tutorialDone: true,
    housingId: state.housingId === 'home_box' ? 'home_studio' : state.housingId,
    carId: state.carId === 'car_none' ? 'car_sedan' : state.carId,
    clothingId: state.clothingId === 'cloth_rags' ? 'cloth_street' : state.clothingId,
    ownedClothingIds: Array.from(
      new Set([
        ...(state.ownedClothingIds || ['cloth_rags']),
        'cloth_beanie',
        'cloth_hoodie',
        'cloth_jacket',
        'cloth_street',
      ])
    ),
    holdings: {
      ...state.holdings,
      BTC: Math.max(Number(state.holdings.BTC || 0), 0.018),
      ETH: Math.max(Number(state.holdings.ETH || 0), 0.35),
      SOL: Math.max(Number(state.holdings.SOL || 0), 4.5),
    },
    avgEntryPrices: {
      ...state.avgEntryPrices,
      BTC: state.avgEntryPrices.BTC ?? Number((btcPrice * 0.96).toFixed(2)),
      ETH: state.avgEntryPrices.ETH ?? Number((ethPrice * 0.97).toFixed(2)),
      SOL: state.avgEntryPrices.SOL ?? Number((solPrice * 0.94).toFixed(2)),
    },
    stats: {
      ...state.stats,
      tradesCount: Math.max(state.stats.tradesCount, 24),
      futuresOpened: Math.max(state.stats.futuresOpened, 5),
      p2pDealsCount: Math.max(state.stats.p2pDealsCount, 4),
      raceWins: Math.max(state.stats.raceWins || 0, 2),
      racePodiums: Math.max(state.stats.racePodiums || 0, 4),
      raceGames: Math.max(state.stats.raceGames || 0, 5),
      mafiaWins: Math.max(state.stats.mafiaWins || 0, 2),
      mafiaGames: Math.max(state.stats.mafiaGames || 0, 4),
      battleshipWins: Math.max(state.stats.battleshipWins || 0, 1),
      battleshipGames: Math.max(state.stats.battleshipGames || 0, 2),
    },
    tradeHistory:
      state.tradeHistory.length >= 4
        ? state.tradeHistory
        : [
            {
              id: 'preview_t6',
              kind: 'futures',
              side: 'long',
              coinId: 'BTC',
              qty: 0.01,
              price: btcPrice,
              pnlUsd: 340,
              leverage: 5,
              day: 14,
              time: '12:40',
            },
            {
              id: 'preview_t5',
              kind: 'spot',
              side: 'sell',
              coinId: 'SOL',
              qty: 3.2,
              price: solPrice,
              pnlUsd: 148,
              day: 13,
              time: '19:15',
            },
            {
              id: 'preview_t4',
              kind: 'futures',
              side: 'short',
              coinId: 'ETH',
              qty: 0.4,
              price: ethPrice,
              pnlUsd: -65,
              leverage: 3,
              day: 12,
              time: '16:05',
            },
            {
              id: 'preview_t3',
              kind: 'spot',
              side: 'sell',
              coinId: 'BTC',
              qty: 0.012,
              price: btcPrice * 0.98,
              pnlUsd: 215,
              day: 11,
              time: '11:20',
            },
            {
              id: 'preview_t2',
              kind: 'spot',
              side: 'sell',
              coinId: 'ETH',
              qty: 0.25,
              price: ethPrice * 0.97,
              pnlUsd: 92,
              day: 10,
              time: '14:50',
            },
            {
              id: 'preview_t1',
              kind: 'spot',
              side: 'sell',
              coinId: 'SOL',
              qty: 2,
              price: solPrice * 0.95,
              pnlUsd: 54,
              day: 9,
              time: '09:30',
            },
          ],
    upgrades: {
      ...state.upgrades,
      ach_first_trade: true,
      ach_first_profit: true,
      ach_net_1000: true,
      ach_net_5000: true,
    },
    boostVault: normalizeBoostVault({
      ...state.boostVault,
      energyPool: Math.max(state.boostVault?.energyPool || 0, 35),
      antistressPool: Math.max(state.boostVault?.antistressPool || 0, 25),
      liquidationShields: Math.max(state.boostVault?.liquidationShields || 0, 1),
    }),
    donate: {
      ...state.donate,
      starsBalance: Math.max(Number(state.donate?.starsBalance || 0), 120),
    },
    seasonMedals:
      state.seasonMedals.length > 0
        ? state.seasonMedals
        : [
            {
              id: 'preview_medal_s1',
              season: 1,
              rank: 7,
              leagueId: 'gold',
              icon: '🥇',
              ruTitle: 'Топ-10 сезона',
              enTitle: 'Season Top-10',
              points: 1850,
              earnedAt: new Date().toISOString(),
            },
          ],
  };
}
