import {
  AVATARS,
  CARS,
  CLOTHES,
  COSMETICS,
  HOUSING,
  INITIAL_COINS,
  LEAGUES,
  MESSAGE_FRAMES,
  SEASON_DAYS,
  SEASON_EPOCH_MS,
  SEASON_PASS_TIERS,
  UPGRADES,
} from '../data/gameData';
import type { CoinId, GridBotPosition, StakingPosition } from '../types/game';
import { PREMIUM_AVATARS } from './donate';
import { getGridBotsValueUsd } from './gridBot';
import type { AuthoritativeMarketCheck } from './marketFeed';
import { FREE_NAME_STYLE_IDS, STARS_NAME_STYLE_IDS } from './nameStyles';
import { getStakingPositionsValueUsd } from './staking';
import { FREE_STICKER_PACK_IDS, STARS_STICKER_PACK_IDS } from './stickers';
import { CASH_UI_THEME_IDS, FREE_UI_THEME_IDS, STARS_UI_THEME_IDS } from './uiThemes';

export const VALID_COIN_IDS = INITIAL_COINS.map((c) => c.id) as CoinId[];
export const VALID_COIN_SET = new Set<string>(VALID_COIN_IDS);

export const VALID_UPGRADE_IDS = UPGRADES.map((u) => u.id);
export const UPGRADE_COST_MAP = new Map<string, number>(UPGRADES.map((u) => [u.id, u.price]));

export const VALID_HOUSING_IDS = HOUSING.map((h) => h.id);
export const HOUSING_COST_MAP = new Map<string, number>(HOUSING.map((h) => [h.id, h.price]));

export const VALID_CAR_IDS = CARS.map((c) => c.id);
export const CAR_COST_MAP = new Map<string, number>(CARS.map((c) => [c.id, c.price]));

export const VALID_CLOTHING_IDS = CLOTHES.map((c) => c.id);
export const CLOTHING_COST_MAP = new Map<string, number>(CLOTHES.map((c) => [c.id, c.price]));

export const FREE_AVATAR_IDS = [...AVATARS];
export const FREE_AVATAR_SET = new Set<string>(FREE_AVATAR_IDS);

export const STARS_AVATAR_IDS = PREMIUM_AVATARS.map((a) => a.id);
export const STARS_AVATAR_SET = new Set<string>(STARS_AVATAR_IDS);

export const EARNABLE_COSMETIC_IDS = COSMETICS.filter((c) => !c.donateOnly).map((c) => c.id);
export const EARNABLE_COSMETIC_SET = new Set<string>(EARNABLE_COSMETIC_IDS);

export const STARS_COSMETIC_IDS = COSMETICS.filter((c) => c.donateOnly).map((c) => c.id);
export const STARS_COSMETIC_SET = new Set<string>(STARS_COSMETIC_IDS);

export const ALL_MESSAGE_FRAME_IDS = MESSAGE_FRAMES.map((m) => m.id);
export const STARS_MESSAGE_FRAME_IDS = MESSAGE_FRAMES.filter((m) => m.donateOnly).map((m) => m.id);
export const STARS_MESSAGE_FRAME_SET = new Set<string>(STARS_MESSAGE_FRAME_IDS);
export const FREE_MESSAGE_FRAME_SET = new Set<string>(
  MESSAGE_FRAMES.filter((m) => !m.donateOnly).map((m) => m.id)
);

export const FREE_STICKER_PACK_SET = new Set<string>(FREE_STICKER_PACK_IDS);
export const STARS_STICKER_PACK_SET = new Set<string>(STARS_STICKER_PACK_IDS);
export const FREE_NAME_STYLE_SET = new Set<string>(FREE_NAME_STYLE_IDS);
export const STARS_NAME_STYLE_SET = new Set<string>(STARS_NAME_STYLE_IDS);
export const FREE_OR_CASH_UI_THEME_SET = new Set<string>([...FREE_UI_THEME_IDS, ...CASH_UI_THEME_IDS]);
export const STARS_UI_THEME_SET = new Set<string>(STARS_UI_THEME_IDS);

export const VALID_BOOST_IDS = [
  'boost_focus_24h',
  'boost_energy_24h',
  'boost_job_24h',
  'boost_trader_24h',
  'boost_vip_7d',
] as const;
export const VALID_LEVERAGES = new Set([2, 5, 10, 25, 50]);
export const LEGACY_PRESET_CLAN_IDS = new Set(['syn_moon', 'syn_p2p', 'syn_degen', 'syn_whale']);

export const ANTI_CHEAT_BAN_THRESHOLD = 3;

export type SyncViolationReason =
  | 'invalid_payload_values'
  | 'unauthorized_stars_tamper'
  | 'time_warp_detected'
  | 'zero_activity_wealth_injection'
  | 'impossible_wealth_velocity'
  | 'unearned_asset_injection'
  | 'price_tamper_detected'
  | 'forged_trade_price';

export interface ServerReferralVerificationData {
  inviteeIds: string[];
  qualifiedInviteeIds: string[];
  claimedInviteeIds?: string[];
  boundReferralCode?: string | null;
}

export interface VerifySyncInput {
  existingState: Record<string, unknown> | null;
  existingCoins?: unknown[] | null;
  existingUpdatedAtMs: number;
  incomingState: Record<string, unknown>;
  incomingCoins: unknown[];
  isInClan: boolean;
  serverReferralCode?: string | null;
  serverReferralData?: ServerReferralVerificationData | null;
  nowMs?: number;
  isAdmin?: boolean;
  /** Optional server-authoritative market snapshot & recent price corridors for anti-hack verification. */
  authoritativeMarket?: AuthoritativeMarketCheck | null;
}

export interface VerifySyncResult {
  ok: boolean;
  reason?: SyncViolationReason;
  verifiedState: Record<string, unknown>;
  verifiedCoins: Array<{ id: CoinId; price: number; prevPrice: number; history: number[] }>;
  balance: number;
  netWorth: number;
  seasonPoints: number;
  seasonNumber: number;
  leagueId: string;
  syndicateTag: string;
  avatar: string | null;
  lang: 'ru' | 'en';
  nick: string;
  day: number;
  tradesCount: number;
  grossAssets: number;
  newlyClaimedInviteeUserIds: number[];
}

export function asObj(v: unknown): Record<string, unknown> | null {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

export function finiteOrNaN(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : Number.NaN;
}

export function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function resolveLeagueId(seasonPoints: number): string {
  let id = LEAGUES[0]?.id || 'league_bronze';
  for (const lg of LEAGUES) {
    if (seasonPoints >= lg.minSeasonPoints) id = lg.id;
  }
  return id;
}

export function computeGrossAndNetWorth(
  stateObj: Record<string, unknown>,
  coins: Array<{ id: CoinId; price: number }>,
  nowMs = Date.now()
): { grossAssets: number; netWorth: number; balance: number; debt: number; holdingsSum: number } {
  const priceMap = new Map<string, number>(coins.map((c) => [c.id, c.price]));
  for (const baseC of INITIAL_COINS) {
    if (!priceMap.has(baseC.id)) priceMap.set(baseC.id, baseC.price);
  }

  const balance = clamp(Number(stateObj.balance) || 0, 0, 1_000_000_000);
  const debt = clamp(Number(stateObj.debt) || 0, 0, 1_000_000_000);

  const holdings = asObj(stateObj.holdings) || asObj(stateObj.portfolio) || {};
  let holdingsVal = 0;
  let holdingsSum = 0;
  for (const cid of VALID_COIN_IDS) {
    const qty = Math.max(0, Number(holdings[cid]) || 0);
    const p = priceMap.get(cid) || 0;
    if (qty > 0 && p > 0 && Number.isFinite(qty * p)) {
      holdingsSum += qty;
      holdingsVal += qty * p;
    }
  }

  let futuresVal = 0;
  const fut = asObj(stateObj.futuresPos);
  if (fut) {
    const margin = Math.max(0, Number(fut.margin) || 0);
    const entryPrice = Number(fut.entryPrice) || 0;
    const lev = Math.max(1, Number(fut.leverage) || 1);
    const cid = String(fut.coinId || '');
    const curPrice = priceMap.get(cid) || entryPrice;
    if (margin > 0 && entryPrice > 0 && curPrice > 0) {
      const pctMove = (curPrice - entryPrice) / entryPrice;
      const sideMult = fut.side === 'short' ? -1 : 1;
      const pnl = margin * pctMove * sideMult * lev;
      futuresVal = Math.max(0, margin + (Number.isFinite(pnl) ? pnl : 0));
    } else {
      futuresVal = margin;
    }
  }

  const limitOrders = Array.isArray(stateObj.spotLimitOrders) ? stateObj.spotLimitOrders : [];
  let limitVal = 0;
  for (const raw of limitOrders) {
    const ord = asObj(raw);
    if (!ord) continue;
    const p = priceMap.get(String(ord.coinId || '')) || 0;
    limitVal += Math.max(0, Number(ord.lockedUsd) || 0) + Math.max(0, Number(ord.lockedCoinQty) || 0) * p;
  }

  const p2pOrders = Array.isArray(stateObj.userP2pOrders) ? stateObj.userP2pOrders : [];
  let p2pVal = 0;
  for (const raw of p2pOrders) {
    const ord = asObj(raw);
    if (!ord) continue;
    const p = priceMap.get(String(ord.coinId || '')) || 0;
    p2pVal += Math.max(0, Number(ord.lockedUsd) || 0) + Math.max(0, Number(ord.lockedCoinQty) || 0) * p;
  }

  const crashBet = asObj(stateObj.crashBet);
  const crashVal = crashBet && !crashBet.cashedOut ? Math.max(0, Number(crashBet.stake) || 0) : 0;
  const activeMines = asObj(stateObj.activeMines);
  const minesVal = activeMines ? Math.max(0, Number(activeMines.stake) || 0) : 0;
  const activeListing = asObj(stateObj.activeListing);
  const listingVal = activeListing ? Math.max(0, Number(activeListing.investedUsd) || 0) : 0;
  const activeOption = asObj(stateObj.activeOption);
  const optionVal = activeOption ? Math.max(0, Number(activeOption.stake) || 0) : 0;
  const activeCopy = asObj(stateObj.activeCopy);
  const copyVal = activeCopy ? Math.max(0, Number(activeCopy.investedUsd) || 0) : 0;
  const stakingVal = Array.isArray(stateObj.stakingPositions)
    ? getStakingPositionsValueUsd(stateObj.stakingPositions as StakingPosition[], coins, nowMs)
    : 0;
  const gridBotsVal = Array.isArray(stateObj.gridBots)
    ? getGridBotsValueUsd(stateObj.gridBots as GridBotPosition[], coins)
    : 0;

  const grossAssets = clamp(
    Math.round(
      (balance +
        holdingsVal +
        futuresVal +
        limitVal +
        p2pVal +
        crashVal +
        minesVal +
        listingVal +
        optionVal +
        copyVal +
        stakingVal +
        gridBotsVal) *
        100
    ) / 100,
    0,
    1_000_000_000
  );
  const netWorth = clamp(Math.round((grossAssets - debt) * 100) / 100, 0, 1_000_000_000);
  return { grossAssets, netWorth, balance, debt, holdingsSum };
}

export interface SnapshotLeaderboardMetrics {
  balance: number;
  netWorth: number;
  grossAssets: number;
  seasonPoints: number;
  seasonNumber: number;
  leagueId: string;
  avatar: string | null;
}

/**
 * Recomputes authoritative leaderboard columns (`balance`, `net_worth`, `season_points`,
 * `season_number`, `league_id`, `avatar`) directly from a saved game snapshot and live
 * server market coins. Used by `admin/grant` and `admin/reconcile-leaderboard` so `players`
 * never drifts out of sync with `saves`.
 */
export function computeSnapshotLeaderboardMetrics(
  stateObj: Record<string, unknown>,
  coins: Array<{ id?: unknown; price?: unknown }> | null | undefined,
  nowMs = Date.now()
): SnapshotLeaderboardMetrics {
  const normalizedCoins: Array<{ id: CoinId; price: number }> = [];
  if (Array.isArray(coins)) {
    for (const raw of coins) {
      const obj = asObj(raw);
      if (!obj) continue;
      const cid = String(obj.id || '');
      const price = Number(obj.price);
      if (VALID_COIN_SET.has(cid) && Number.isFinite(price) && price > 0) {
        normalizedCoins.push({ id: cid as CoinId, price });
      }
    }
  }
  const metrics = computeGrossAndNetWorth(stateObj, normalizedCoins);
  const authoritativeSeason =
    Math.floor(Math.max(0, nowMs - SEASON_EPOCH_MS) / (SEASON_DAYS * 86_400_000)) + 1;
  const savedSeasonNum = Math.max(
    1,
    Math.trunc(Number(stateObj.activeSeasonNumber || stateObj.seasonNumber) || authoritativeSeason)
  );
  let seasonPoints = 0;
  if (savedSeasonNum >= authoritativeSeason) {
    const seasonStartNetWorth = clamp(Number(stateObj.seasonStartNetWorth) || 0, 0, 1_000_000_000);
    const seasonP2pProfit = clamp(Number(stateObj.seasonP2pProfit) || 0, -1_000_000_000, 1_000_000_000);
    const seasonBonusPoints = clamp(Math.round(Number(stateObj.seasonBonusPoints) || 0), 0, 100_000);
    const claimedFreeSet = new Set(
      Array.isArray(stateObj.seasonPassClaimedFree)
        ? stateObj.seasonPassClaimedFree.map((n) => Math.floor(Number(n)))
        : []
    );
    const claimedProSet = new Set(
      Array.isArray(stateObj.seasonPassClaimedPro)
        ? stateObj.seasonPassClaimedPro.map((n) => Math.floor(Number(n)))
        : []
    );
    let claimedPassCash = 0;
    for (const tierDef of SEASON_PASS_TIERS) {
      if (claimedFreeSet.has(tierDef.tier)) claimedPassCash += Math.max(0, Number(tierDef.free.cash) || 0);
      if (claimedProSet.has(tierDef.tier)) claimedPassCash += Math.max(0, Number(tierDef.pro.cash) || 0);
    }
    const seasonEffectiveNetWorth = metrics.netWorth - Math.max(0, seasonP2pProfit) - claimedPassCash;
    seasonPoints = clamp(
      Math.max(0, Math.round(seasonEffectiveNetWorth - seasonStartNetWorth)) + seasonBonusPoints,
      0,
      10_000_000
    );
  }
  const rawAvatar = typeof stateObj.avatar === 'string' ? stateObj.avatar.trim().slice(0, 64) : '';
  return {
    balance: metrics.balance,
    netWorth: metrics.netWorth,
    grossAssets: metrics.grossAssets,
    seasonPoints,
    seasonNumber: authoritativeSeason,
    leagueId: resolveLeagueId(seasonPoints),
    avatar: rawAvatar || null,
  };
}

export function getActivityScore(stateObj: Record<string, unknown>): number {
  const stats = asObj(stateObj.stats) || {};
  const daily = asObj(stateObj.dailyStats) || {};
  const weekly = asObj(stateObj.weeklyStats) || {};
  const optHist = Array.isArray(stateObj.optionHistory) ? stateObj.optionHistory.length : 0;
  const listHist = Array.isArray(stateObj.listingHistory) ? stateObj.listingHistory.length : 0;
  const tradeHist = Array.isArray(stateObj.tradeHistory) ? stateObj.tradeHistory.length : 0;
  const crashHist = Array.isArray(stateObj.crashBetHistory) ? stateObj.crashBetHistory.length : 0;
  const claimedTasks = Array.isArray(stateObj.claimedDailyTaskIds) ? stateObj.claimedDailyTaskIds.length : 0;
  const rngSteps = Math.max(0, Math.floor(Number(stateObj.rngCounter) || 0));
  return (
    Math.max(0, Number(stats.tradesCount) || 0) +
    Math.max(0, Number(stats.futuresOpened) || 0) +
    Math.max(0, Number(stats.p2pDealsCount) || 0) +
    Math.max(0, Number(stats.streetEventsResolved) || 0) +
    Math.max(0, Number(stats.mafiaGames) || 0) +
    Math.max(0, Number(stats.battleshipGames) || 0) +
    Math.max(0, Number(stats.raceGames) || 0) +
    Math.max(0, Number(daily.jobsToday) || 0) +
    Math.max(0, Number(weekly.jobsWeek) || 0) +
    optHist +
    listHist +
    tradeHist +
    crashHist +
    claimedTasks +
    rngSteps
  );
}

export function getHistoryHeadId(arr: unknown): string {
  if (!Array.isArray(arr) || arr.length === 0) return '';
  const head = asObj(arr[0]);
  return typeof head?.id === 'string' ? head.id : '';
}

export function parseCalendarDateMs(raw: unknown): number | null {
  if (typeof raw !== 'string') return null;
  const s = raw.trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const ms = Date.UTC(y, mo - 1, d);
  const dt = new Date(ms);
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return ms;
}

export function parseWeekKeyMs(raw: unknown): number | null {
  if (typeof raw !== 'string') return null;
  const s = raw.trim();
  if (s.startsWith('W-')) {
    return parseCalendarDateMs(s.slice(2));
  }
  const isoM = /^(\d{4})-W(\d{2})$/.exec(s);
  if (isoM) {
    const y = Number(isoM[1]);
    const w = Number(isoM[2]);
    if (w < 1 || w > 53) return null;
    const jan4 = Date.UTC(y, 0, 4);
    const jan4Day = (new Date(jan4).getUTCDay() + 6) % 7;
    const week1Mon = jan4 - jan4Day * 86_400_000;
    return week1Mon + (w - 1) * 7 * 86_400_000;
  }
  return null;
}

export function isValidForwardDateAdvance(prevRaw: unknown, nextRaw: unknown, nowMs: number): boolean {
  const nextMs = parseCalendarDateMs(nextRaw);
  if (nextMs === null) return false;
  const maxAllowedMs = Math.floor(nowMs / 86_400_000) * 86_400_000 + 86_400_000;
  if (nextMs > maxAllowedMs) return false;
  const prevMs = parseCalendarDateMs(prevRaw);
  if (prevMs === null) return true;
  return nextMs > prevMs;
}

export function isValidForwardWeekAdvance(prevRaw: unknown, nextRaw: unknown, nowMs: number): boolean {
  const nextMs = parseWeekKeyMs(nextRaw);
  if (nextMs === null) return false;
  const maxAllowedMs = Math.floor(nowMs / 86_400_000) * 86_400_000 + 86_400_000;
  if (nextMs > maxAllowedMs) return false;
  const prevMs = parseWeekKeyMs(prevRaw);
  if (prevMs === null) return true;
  return nextMs >= prevMs + 6 * 86_400_000;
}

export function computeActivityDelta(
  prev: Record<string, unknown>,
  next: Record<string, unknown>,
  nowMs: number
): number {
  const prevStats = asObj(prev.stats) || {};
  const nextStats = asObj(next.stats) || {};
  const prevDaily = asObj(prev.dailyStats) || {};
  const nextDaily = asObj(next.dailyStats) || {};
  const prevWeekly = asObj(prev.weeklyStats) || {};
  const nextWeekly = asObj(next.weeklyStats) || {};

  const posDiff = (a: unknown, b: unknown) =>
    Math.max(0, Math.floor(Number(b) || 0) - Math.floor(Number(a) || 0));

  const dailyDateChanged =
    Boolean(prev.dailyQuestDate) && isValidForwardDateAdvance(prev.dailyQuestDate, next.dailyQuestDate, nowMs);
  const weeklyKeyChanged =
    Boolean(prev.weeklyQuestKey) && isValidForwardWeekAdvance(prev.weeklyQuestKey, next.weeklyQuestKey, nowMs);

  const dailyDelta = dailyDateChanged
    ? Math.max(0, Math.floor(Number(nextDaily.jobsToday) || 0)) +
      Math.max(0, Math.floor(Number(nextDaily.tradesToday) || 0)) +
      Math.max(0, Math.floor(Number(nextDaily.p2pDealsToday) || 0)) +
      Math.max(0, Math.floor(Number(nextDaily.minigamesToday) || 0)) +
      (Array.isArray(next.claimedDailyTaskIds) ? next.claimedDailyTaskIds.length : 0)
    : posDiff(prevDaily.jobsToday, nextDaily.jobsToday) +
      posDiff(prevDaily.tradesToday, nextDaily.tradesToday) +
      posDiff(prevDaily.p2pDealsToday, nextDaily.p2pDealsToday) +
      posDiff(prevDaily.minigamesToday, nextDaily.minigamesToday) +
      posDiff(
        Array.isArray(prev.claimedDailyTaskIds) ? prev.claimedDailyTaskIds.length : 0,
        Array.isArray(next.claimedDailyTaskIds) ? next.claimedDailyTaskIds.length : 0
      );

  const weeklyDelta = weeklyKeyChanged
    ? Math.max(0, Math.floor(Number(nextWeekly.tradesWeek) || 0)) +
      Math.max(0, Math.floor(Number(nextWeekly.jobsWeek) || 0)) +
      Math.max(0, Math.floor(Number(nextWeekly.p2pWeek) || 0)) +
      Math.max(0, Math.floor(Number(nextWeekly.minigamesWeek) || 0))
    : posDiff(prevWeekly.tradesWeek, nextWeekly.tradesWeek) +
      posDiff(prevWeekly.jobsWeek, nextWeekly.jobsWeek) +
      posDiff(prevWeekly.p2pWeek, nextWeekly.p2pWeek) +
      posDiff(prevWeekly.minigamesWeek, nextWeekly.minigamesWeek);

  const histDelta = (key: string) => {
    const pArr = Array.isArray(prev[key]) ? prev[key] : [];
    const nArr = Array.isArray(next[key]) ? next[key] : [];
    const lenGain = Math.max(0, nArr.length - pArr.length);
    if (lenGain > 0) return lenGain;
    const pHead = getHistoryHeadId(pArr);
    const nHead = getHistoryHeadId(nArr);
    return nHead && nHead !== pHead ? 1 : 0;
  };

  const prevStakeCount = Array.isArray(prev.stakingPositions) ? prev.stakingPositions.length : 0;
  const nextStakeCount = Array.isArray(next.stakingPositions) ? next.stakingPositions.length : 0;
  const prevGridCount = Array.isArray(prev.gridBots) ? prev.gridBots.length : 0;
  const nextGridCount = Array.isArray(next.gridBots) ? next.gridBots.length : 0;
  const closedPosDelta =
    (asObj(prev.futuresPos) && !asObj(next.futuresPos) ? 1 : 0) +
    (asObj(prev.activeOption) && !asObj(next.activeOption) ? 1 : 0) +
    (asObj(prev.activeListing) && !asObj(next.activeListing) ? 1 : 0) +
    (posDiff(prev.listingLastSettledRoundId, next.listingLastSettledRoundId) > 0 ? 1 : 0) +
    (prevStakeCount > nextStakeCount ? 1 : 0) +
    (prevGridCount > nextGridCount ? 1 : 0);

  return (
    posDiff(prevStats.tradesCount, nextStats.tradesCount) +
    posDiff(prevStats.futuresOpened, nextStats.futuresOpened) +
    posDiff(prevStats.p2pDealsCount, nextStats.p2pDealsCount) +
    posDiff(prevStats.streetEventsResolved, nextStats.streetEventsResolved) +
    posDiff(prevStats.mafiaGames, nextStats.mafiaGames) +
    posDiff(prevStats.battleshipGames, nextStats.battleshipGames) +
    posDiff(prevStats.raceGames, nextStats.raceGames) +
    posDiff(prev.rngCounter, next.rngCounter) +
    dailyDelta +
    weeklyDelta +
    histDelta('tradeHistory') +
    histDelta('optionHistory') +
    histDelta('listingHistory') +
    histDelta('crashBetHistory') +
    histDelta('stakingHistory') +
    histDelta('gridBotHistory') +
    closedPosDelta
  );
}

export function hasAnyOpenExposure(stateObj: Record<string, unknown>, holdingsSum: number): boolean {
  if (holdingsSum > 0) return true;
  if (asObj(stateObj.futuresPos)) return true;
  if (asObj(stateObj.crashBet) || asObj(stateObj.activeMines)) return true;
  if (asObj(stateObj.activeOption) || asObj(stateObj.activeListing)) return true;
  if (Array.isArray(stateObj.spotLimitOrders) && stateObj.spotLimitOrders.length > 0) return true;
  if (Array.isArray(stateObj.userP2pOrders) && stateObj.userP2pOrders.length > 0) return true;
  if (Array.isArray(stateObj.stakingPositions) && stateObj.stakingPositions.length > 0) return true;
  if (Array.isArray(stateObj.gridBots) && stateObj.gridBots.length > 0) return true;
  return false;
}
