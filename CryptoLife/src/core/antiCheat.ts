import {
  AVATARS,
  CAREER_TIERS,
  CARS,
  CLOTHES,
  COSMETICS,
  DAILY_ALL_COMPLETE_BONUS,
  DAILY_TASKS,
  HOUSING,
  INITIAL_COINS,
  LEAGUES,
  MESSAGE_FRAMES,
  SEASON_DAYS,
  SEASON_EPOCH_MS,
  SEASON_PASS_TIERS,
  STREAK_REWARDS,
  UPGRADES,
  WEEKLY_ALL_COMPLETE_BONUS,
  WEEKLY_TASKS,
} from '../data/gameData';
import type { BoostVaultTicketId, CoinId, DonateBoostId } from '../types/game';
import { getDailyQuestHousingMult } from './balance';
import {
  BOOST_ID_TO_TICKET_ID,
  BOOST_VAULT_CAPS,
  BOOST_VAULT_TICKETS,
  normalizeBoostVault,
} from './boostVault';
import { PREMIUM_AVATARS } from './donate';
import type { AuthoritativeMarketCheck } from './marketFeed';
import { PRESTIGE_TIERS } from './prestige';
import { REFERRAL_CONFIG, REFERRAL_MILESTONES } from './referral';
import { FREE_STICKER_PACK_IDS, STARS_STICKER_PACK_IDS } from './stickers';
import { DEFAULT_NAME_STYLE_ID, FREE_NAME_STYLE_IDS, STARS_NAME_STYLE_IDS } from './nameStyles';
import {
  CASH_UI_THEME_IDS,
  DEFAULT_UI_THEME_ID,
  FREE_UI_THEME_IDS,
  STARS_UI_THEME_IDS,
} from './uiThemes';
import { getTradingChallengeReward, getTradingChallengeWindow } from './tradingChallenge';
import {
  getGridBotMaxSlots,
  getGridBotsValueUsd,
  GRID_BOT_LIMITS,
} from './gridBot';
import {
  getStakingAccrual,
  getStakingMaxSlots,
  getStakingPositionsValueUsd,
  STAKING_LIMITS,
  STAKING_TERM_MAP,
  VALID_STAKING_TERM_IDS,
} from './staking';
import { getCoinPriceBounds, PRICE_HISTORY_LIMIT } from './world';

export const VALID_COIN_IDS = INITIAL_COINS.map((c) => c.id) as CoinId[];
const VALID_COIN_SET = new Set<string>(VALID_COIN_IDS);

export const VALID_UPGRADE_IDS = UPGRADES.map((u) => u.id);
const UPGRADE_COST_MAP = new Map<string, number>(UPGRADES.map((u) => [u.id, u.price]));

export const VALID_HOUSING_IDS = HOUSING.map((h) => h.id);
const HOUSING_COST_MAP = new Map<string, number>(HOUSING.map((h) => [h.id, h.price]));

export const VALID_CAR_IDS = CARS.map((c) => c.id);
const CAR_COST_MAP = new Map<string, number>(CARS.map((c) => [c.id, c.price]));

export const VALID_CLOTHING_IDS = CLOTHES.map((c) => c.id);
const CLOTHING_COST_MAP = new Map<string, number>(CLOTHES.map((c) => [c.id, c.price]));

export const FREE_AVATAR_IDS = [...AVATARS];
const FREE_AVATAR_SET = new Set<string>(FREE_AVATAR_IDS);

export const STARS_AVATAR_IDS = PREMIUM_AVATARS.map((a) => a.id);
const STARS_AVATAR_SET = new Set<string>(STARS_AVATAR_IDS);

export const EARNABLE_COSMETIC_IDS = COSMETICS.filter((c) => !c.donateOnly).map((c) => c.id);
const EARNABLE_COSMETIC_SET = new Set<string>(EARNABLE_COSMETIC_IDS);

export const STARS_COSMETIC_IDS = COSMETICS.filter((c) => c.donateOnly).map((c) => c.id);
const STARS_COSMETIC_SET = new Set<string>(STARS_COSMETIC_IDS);

export const ALL_MESSAGE_FRAME_IDS = MESSAGE_FRAMES.map((m) => m.id);
export const STARS_MESSAGE_FRAME_IDS = MESSAGE_FRAMES.filter((m) => m.donateOnly).map((m) => m.id);
const STARS_MESSAGE_FRAME_SET = new Set<string>(STARS_MESSAGE_FRAME_IDS);
const FREE_MESSAGE_FRAME_SET = new Set<string>(
  MESSAGE_FRAMES.filter((m) => !m.donateOnly).map((m) => m.id)
);

const FREE_STICKER_PACK_SET = new Set<string>(FREE_STICKER_PACK_IDS);
const STARS_STICKER_PACK_SET = new Set<string>(STARS_STICKER_PACK_IDS);
const FREE_NAME_STYLE_SET = new Set<string>(FREE_NAME_STYLE_IDS);
const STARS_NAME_STYLE_SET = new Set<string>(STARS_NAME_STYLE_IDS);
const FREE_OR_CASH_UI_THEME_SET = new Set<string>([...FREE_UI_THEME_IDS, ...CASH_UI_THEME_IDS]);
const STARS_UI_THEME_SET = new Set<string>(STARS_UI_THEME_IDS);

export const VALID_BOOST_IDS = [
  'boost_focus_24h',
  'boost_energy_24h',
  'boost_job_24h',
  'boost_trader_24h',
  'boost_vip_7d',
] as const;
const VALID_LEVERAGES = new Set([2, 5, 10, 25, 50]);
const LEGACY_PRESET_CLAN_IDS = new Set(['syn_moon', 'syn_p2p', 'syn_degen', 'syn_whale']);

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

function asObj(v: unknown): Record<string, unknown> | null {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

function finiteOrNaN(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : Number.NaN;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function resolveLeagueId(seasonPoints: number): string {
  let id = LEAGUES[0]?.id || 'league_bronze';
  for (const lg of LEAGUES) {
    if (seasonPoints >= lg.minSeasonPoints) id = lg.id;
  }
  return id;
}

function computeGrossAndNetWorth(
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
    ? getStakingPositionsValueUsd(stateObj.stakingPositions as import('../types/game').StakingPosition[], coins, nowMs)
    : 0;
  const gridBotsVal = Array.isArray(stateObj.gridBots)
    ? getGridBotsValueUsd(stateObj.gridBots as import('../types/game').GridBotPosition[], coins)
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

function getActivityScore(stateObj: Record<string, unknown>): number {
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

function getHistoryHeadId(arr: unknown): string {
  if (!Array.isArray(arr) || arr.length === 0) return '';
  const head = asObj(arr[0]);
  return typeof head?.id === 'string' ? head.id : '';
}

function parseCalendarDateMs(raw: unknown): number | null {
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

function parseWeekKeyMs(raw: unknown): number | null {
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

function isValidForwardDateAdvance(prevRaw: unknown, nextRaw: unknown, nowMs: number): boolean {
  const nextMs = parseCalendarDateMs(nextRaw);
  if (nextMs === null) return false;
  const maxAllowedMs = Math.floor(nowMs / 86_400_000) * 86_400_000 + 86_400_000;
  if (nextMs > maxAllowedMs) return false;
  const prevMs = parseCalendarDateMs(prevRaw);
  if (prevMs === null) return true;
  return nextMs > prevMs;
}

function isValidForwardWeekAdvance(prevRaw: unknown, nextRaw: unknown, nowMs: number): boolean {
  const nextMs = parseWeekKeyMs(nextRaw);
  if (nextMs === null) return false;
  const maxAllowedMs = Math.floor(nowMs / 86_400_000) * 86_400_000 + 86_400_000;
  if (nextMs > maxAllowedMs) return false;
  const prevMs = parseWeekKeyMs(prevRaw);
  if (prevMs === null) return true;
  return nextMs >= prevMs + 6 * 86_400_000;
}

function computeActivityDelta(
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

function hasAnyOpenExposure(stateObj: Record<string, unknown>, holdingsSum: number): boolean {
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

export function sanitizeAndVerifySync(input: VerifySyncInput): VerifySyncResult {
  const nowMs = input.nowMs ?? Date.now();
  const isAdmin = Boolean(input.isAdmin);
  const existing = asObj(input.existingState);
  const nextState: Record<string, unknown> = structuredClone(input.incomingState);

  let violation: SyncViolationReason | undefined;
  const flag = (reason: SyncViolationReason) => {
    if (isAdmin) return;
    if (!violation) violation = reason;
  };

  // Strip removed casino fields from incoming state so they never persist forward
  // (legacy `existing` snapshots keep read-only accounting in getMetrics / hasAnyOpenExposure).
  delete nextState.bet;
  delete nextState.spinning;
  delete nextState.casinoMode;
  delete nextState.activeMines;
  delete nextState.crashBetAmount;
  delete nextState.crashBet;
  delete nextState.crashLastSettledRoundId;
  delete nextState.crashHistory;
  delete nextState.crashBetHistory;

  // 1. Validate numeric sanity & coin price bounds before clamping
  const rawBalance = finiteOrNaN(nextState.balance);
  const rawDebt = nextState.debt === undefined ? 0 : finiteOrNaN(nextState.debt);
  const rawDay = nextState.day === undefined ? 1 : finiteOrNaN(nextState.day);

  if (
    !Number.isFinite(rawBalance) ||
    rawBalance < 0 ||
    rawBalance > 1_000_000_000 ||
    !Number.isFinite(rawDebt) ||
    rawDebt < 0 ||
    rawDebt > 1_000_000_000 ||
    !Number.isFinite(rawDay) ||
    rawDay < 1
  ) {
    flag('invalid_payload_values');
  }

  if (nextState.leverage !== undefined) {
    const lev = Number(nextState.leverage);
    if (!VALID_LEVERAGES.has(lev)) flag('invalid_payload_values');
  }

  const rawHoldings = asObj(nextState.holdings) || {};
  const cleanHoldings: Record<string, number> = {};
  for (const cid of VALID_COIN_IDS) {
    const rawQty = rawHoldings[cid] === undefined ? 0 : finiteOrNaN(rawHoldings[cid]);
    if (!Number.isFinite(rawQty) || rawQty < 0 || rawQty > 1_000_000_000) {
      flag('invalid_payload_values');
      cleanHoldings[cid] = 0;
    } else {
      cleanHoldings[cid] = Number(rawQty.toFixed(6));
    }
  }
  nextState.holdings = cleanHoldings;

  // Validate & sanitize incoming coins against world bounds (and server-authoritative market when present)
  const rawCoinMap = new Map<string, Record<string, unknown>>();
  for (const item of input.incomingCoins) {
    const c = asObj(item);
    if (!c) continue;
    const cid = String(c.id || '');
    if (VALID_COIN_SET.has(cid)) rawCoinMap.set(cid, c);
  }
  const authMarket = input.authoritativeMarket ?? null;
  const authCoinMap = authMarket
    ? new Map(authMarket.coins.map((c) => [c.id, c]))
    : null;
  const dtSinceExistingSec = existing
    ? Math.max(0, (nowMs - (input.existingUpdatedAtMs || nowMs)) / 1000)
    : Number.POSITIVE_INFINITY;

  const verifiedCoins = INITIAL_COINS.map((baseC) => {
    const rawC = rawCoinMap.get(baseC.id);
    const { floor, ceiling } = getCoinPriceBounds(baseC.id);
    const authCoin = authCoinMap?.get(baseC.id);
    const corridor = authMarket?.corridors?.[baseC.id];

    if (rawC) {
      const rawPrice = finiteOrNaN(rawC.price);
      if (!Number.isFinite(rawPrice) || rawPrice <= 0 || rawPrice < floor * 0.75 || rawPrice > ceiling * 1.25) {
        flag('invalid_payload_values');
      } else if (corridor && !isAdmin && dtSinceExistingSec <= 120) {
        // Active session synced recently: incoming price far outside real server corridor indicates client tampering
        if (rawPrice < corridor.min * 0.78 || rawPrice > corridor.max * 1.25) {
          flag('price_tamper_detected');
        }
      }
    }

    // When server-authoritative market is active, ALWAYS store real server prices so client tampering cannot persist
    if (authCoin) {
      return {
        id: baseC.id,
        price: authCoin.price,
        prevPrice: authCoin.prevPrice,
        history: authCoin.history.slice(-PRICE_HISTORY_LIMIT),
      };
    }

    if (!rawC) {
      return {
        id: baseC.id,
        price: baseC.price,
        prevPrice: baseC.prevPrice,
        history: [...baseC.history].slice(-PRICE_HISTORY_LIMIT),
      };
    }
    const rawPrice = finiteOrNaN(rawC.price);
    const price = Number.isFinite(rawPrice) && rawPrice > 0 ? clamp(rawPrice, floor, ceiling) : baseC.price;
    const rawPrev = finiteOrNaN(rawC.prevPrice);
    const prevPrice = Number.isFinite(rawPrev) && rawPrev > 0 ? clamp(rawPrev, floor, ceiling) : price;
    const rawHist = Array.isArray(rawC.history) ? rawC.history : [];
    const history = rawHist.length
      ? rawHist.slice(-PRICE_HISTORY_LIMIT).map((h) => {
          const n = finiteOrNaN(h);
          return Number.isFinite(n) && n > 0 ? clamp(n, floor, ceiling) : price;
        })
      : [...baseC.history].slice(-PRICE_HISTORY_LIMIT);
    return { id: baseC.id, price, prevPrice, history };
  });

  // Check adminRevision spoofing
  const existingAdminRev = existing ? Math.max(0, Math.floor(Number(existing.adminRevision) || 0)) : 0;
  const incomingAdminRev = Math.max(0, Math.floor(Number(nextState.adminRevision) || 0));
  if (!isAdmin && incomingAdminRev > existingAdminRev) {
    flag('invalid_payload_values');
  }
  nextState.adminRevision = existingAdminRev;

  // 2. Lock Telegram Stars items & detect unauthorized Stars tampering
  const existingDonate = asObj(existing?.donate) || {};
  const incomingDonate = asObj(nextState.donate) || {};

  const existingStarsSpent = Math.max(0, Number(existingDonate.totalStarsSpent) || 0);
  const incomingStarsSpent = Math.max(0, Number(incomingDonate.totalStarsSpent) || 0);
  if (!isAdmin && incomingStarsSpent > existingStarsSpent) {
    flag('unauthorized_stars_tamper');
  }

  const authoritativeSeasonNow =
    Math.floor(Math.max(0, nowMs - SEASON_EPOCH_MS) / (SEASON_DAYS * 86_400_000)) + 1;

  // Validate Season Pass claims & Boost Vault against existing server state
  const validTierSet = new Set<number>(SEASON_PASS_TIERS.map((t) => t.tier));
  const existingPassSeasonNum = existing
    ? Math.max(
        1,
        Math.trunc(Number(existing.activeSeasonNumber || existing.seasonNumber) || authoritativeSeasonNow)
      )
    : authoritativeSeasonNow;
  const seasonChangedForPass = Boolean(existing) && existingPassSeasonNum !== authoritativeSeasonNow;
  const existingFreeTiers = new Set<number>(
    seasonChangedForPass
      ? []
      : (Array.isArray(existing?.seasonPassClaimedFree) ? existing.seasonPassClaimedFree : [])
          .map((x) => Math.floor(Number(x)))
          .filter((n) => validTierSet.has(n))
  );
  const existingProTiers = new Set<number>(
    seasonChangedForPass
      ? []
      : (Array.isArray(existing?.seasonPassClaimedPro) ? existing.seasonPassClaimedPro : [])
          .map((x) => Math.floor(Number(x)))
          .filter((n) => validTierSet.has(n))
  );
  const existingProActive = Number(existingDonate.seasonPassProSeason) === authoritativeSeasonNow;

  const incomingFreeTiers = Array.from(
    new Set<number>(
      (Array.isArray(nextState.seasonPassClaimedFree) ? nextState.seasonPassClaimedFree : [])
        .map((x) => Math.floor(Number(x)))
        .filter((n) => validTierSet.has(n))
    )
  );
  const incomingProTiersRaw = Array.from(
    new Set<number>(
      (Array.isArray(nextState.seasonPassClaimedPro) ? nextState.seasonPassClaimedPro : [])
        .map((x) => Math.floor(Number(x)))
        .filter((n) => validTierSet.has(n))
    )
  );
  const incomingProTiers: number[] = [];
  for (const tNum of incomingProTiersRaw) {
    if (existingProTiers.has(tNum) || existingProActive || isAdmin) {
      incomingProTiers.push(tNum);
    } else {
      flag('unauthorized_stars_tamper');
    }
  }
  nextState.seasonPassClaimedFree = incomingFreeTiers;
  nextState.seasonPassClaimedPro = incomingProTiers;

  let allowedVaultEnergyGain = 0;
  let allowedVaultStressGain = 0;
  let allowedShieldsGain = 0;
  const allowedTicketsGain: Partial<Record<BoostVaultTicketId, number>> = {};

  for (const tierDef of SEASON_PASS_TIERS) {
    if (incomingFreeTiers.includes(tierDef.tier) && !existingFreeTiers.has(tierDef.tier)) {
      allowedVaultEnergyGain += Math.max(0, tierDef.free.focus ?? 0);
      allowedVaultStressGain += Math.max(0, -(tierDef.free.stress ?? 0));
      allowedShieldsGain += Math.max(0, Math.floor(Number(tierDef.free.liquidationShields) || 0));
      if (tierDef.free.boostId && tierDef.free.boostHours) {
        const tid = BOOST_ID_TO_TICKET_ID[tierDef.free.boostId];
        allowedTicketsGain[tid] =
          (allowedTicketsGain[tid] ?? 0) + Math.max(1, Math.round(tierDef.free.boostHours / 24));
      }
    }
    if (incomingProTiers.includes(tierDef.tier) && !existingProTiers.has(tierDef.tier)) {
      allowedVaultEnergyGain += Math.max(0, tierDef.pro.focus ?? 0);
      allowedVaultStressGain += Math.max(0, -(tierDef.pro.stress ?? 0));
      allowedShieldsGain += Math.max(0, Math.floor(Number(tierDef.pro.liquidationShields) || 0));
      if (tierDef.pro.boostId && tierDef.pro.boostHours) {
        const tid = BOOST_ID_TO_TICKET_ID[tierDef.pro.boostId];
        allowedTicketsGain[tid] =
          (allowedTicketsGain[tid] ?? 0) + Math.max(1, Math.round(tierDef.pro.boostHours / 24));
      }
    }
  }

  // Daily & Weekly newly claimed task vault & progression payout allowances
  let allowedDailyCash = 0;
  let allowedWeeklyCash = 0;
  let allowedWeeklySeasonPts = 0;

  const existingDailyClaimed = new Set<string>(
    (Array.isArray(existing?.claimedDailyTaskIds) ? existing.claimedDailyTaskIds : []).filter(
      (x): x is string => typeof x === 'string'
    )
  );
  const incomingDailyClaimed = (
    Array.isArray(nextState.claimedDailyTaskIds) ? nextState.claimedDailyTaskIds : []
  ).filter((x): x is string => typeof x === 'string');
  const maxAllowedCalMs = Math.floor(nowMs / 86_400_000) * 86_400_000 + 86_400_000;
  const prevDailyDateMs = parseCalendarDateMs(existing?.dailyQuestDate);
  const nextDailyDateMs = parseCalendarDateMs(nextState.dailyQuestDate);
  if (!isAdmin && existing && prevDailyDateMs !== null) {
    if (nextDailyDateMs === null || nextDailyDateMs < prevDailyDateMs || nextDailyDateMs > maxAllowedCalMs) {
      nextState.dailyQuestDate = existing.dailyQuestDate;
    }
  } else if (!isAdmin && nextDailyDateMs !== null && nextDailyDateMs > maxAllowedCalMs) {
    nextState.dailyQuestDate = new Date(nowMs).toISOString().slice(0, 10);
  }
  const dailyDateChanged =
    Boolean(existing?.dailyQuestDate) &&
    isValidForwardDateAdvance(existing?.dailyQuestDate, nextState.dailyQuestDate, nowMs);
  const questHousingMult = getDailyQuestHousingMult(
    typeof nextState.housingId === 'string' ? nextState.housingId : undefined
  );
  for (const task of DAILY_TASKS) {
    if (incomingDailyClaimed.includes(task.id) && (dailyDateChanged || !existingDailyClaimed.has(task.id))) {
      allowedVaultEnergyGain += task.rewardFocus;
      allowedVaultStressGain += Math.max(0, -task.rewardStress);
      allowedDailyCash += Math.ceil(task.rewardCash * 2.25 * questHousingMult);
    }
  }
  if (DAILY_TASKS.every((dt) => incomingDailyClaimed.includes(dt.id))) {
    const wasAllDaily = !dailyDateChanged && DAILY_TASKS.every((dt) => existingDailyClaimed.has(dt.id));
    if (!wasAllDaily) {
      allowedVaultEnergyGain += DAILY_ALL_COMPLETE_BONUS.focus;
      allowedVaultStressGain += Math.max(0, -DAILY_ALL_COMPLETE_BONUS.stress);
      allowedDailyCash += Math.ceil(DAILY_ALL_COMPLETE_BONUS.cash * 2.25 * questHousingMult);
    }
  }

  const existingWeeklyClaimed = new Set<string>(
    (Array.isArray(existing?.claimedWeeklyTaskIds) ? existing.claimedWeeklyTaskIds : []).filter(
      (x): x is string => typeof x === 'string'
    )
  );
  const incomingWeeklyClaimed = (
    Array.isArray(nextState.claimedWeeklyTaskIds) ? nextState.claimedWeeklyTaskIds : []
  ).filter((x): x is string => typeof x === 'string');
  const prevWeeklyKeyMs = parseWeekKeyMs(existing?.weeklyQuestKey);
  const nextWeeklyKeyMs = parseWeekKeyMs(nextState.weeklyQuestKey);
  if (!isAdmin && existing && prevWeeklyKeyMs !== null) {
    if (nextWeeklyKeyMs === null || nextWeeklyKeyMs < prevWeeklyKeyMs || nextWeeklyKeyMs > maxAllowedCalMs) {
      nextState.weeklyQuestKey = existing.weeklyQuestKey;
    }
  } else if (!isAdmin && nextWeeklyKeyMs !== null && nextWeeklyKeyMs > maxAllowedCalMs) {
    nextState.weeklyQuestKey = `W-${new Date(nowMs).toISOString().slice(0, 10)}`;
  }
  const weeklyKeyChanged =
    Boolean(existing?.weeklyQuestKey) &&
    isValidForwardWeekAdvance(existing?.weeklyQuestKey, nextState.weeklyQuestKey, nowMs);
  for (const task of WEEKLY_TASKS) {
    if (incomingWeeklyClaimed.includes(task.id) && (weeklyKeyChanged || !existingWeeklyClaimed.has(task.id))) {
      allowedVaultEnergyGain += task.rewardFocus;
      allowedVaultStressGain += Math.max(0, -task.rewardStress);
      allowedWeeklyCash += task.rewardCash;
      allowedWeeklySeasonPts += task.rewardSeasonPts;
    }
  }
  if (WEEKLY_TASKS.every((wt) => incomingWeeklyClaimed.includes(wt.id))) {
    const wasAllWeekly = !weeklyKeyChanged && WEEKLY_TASKS.every((wt) => existingWeeklyClaimed.has(wt.id));
    if (!wasAllWeekly) {
      allowedVaultEnergyGain += WEEKLY_ALL_COMPLETE_BONUS.focus;
      allowedVaultStressGain += Math.max(0, -WEEKLY_ALL_COMPLETE_BONUS.stress);
      allowedWeeklyCash += WEEKLY_ALL_COMPLETE_BONUS.cash;
      allowedWeeklySeasonPts += WEEKLY_ALL_COMPLETE_BONUS.seasonPts;
    }
  }

  // Minigame Hot Hand (every 3rd consecutive PvP win -> +15⚡ +10🧠 to Vault, +25 season pts)
  const existingStatsObj = asObj(existing?.stats) || {};
  const nextStatsObj = asObj(nextState.stats) || {};
  const prevMinigameStreakRewards = Math.max(
    0,
    Math.floor(Number(existingStatsObj.minigameStreakRewards) || 0)
  );
  const nextMinigameStreakRewards = Math.max(
    0,
    Math.floor(Number(nextStatsObj.minigameStreakRewards) || 0)
  );
  const pvpMinigameGain = existing
    ? Math.max(
        Math.max(0, Math.floor(Number(nextStatsObj.mafiaGames) || 0) - Math.floor(Number(existingStatsObj.mafiaGames) || 0)) +
          Math.max(0, Math.floor(Number(nextStatsObj.battleshipGames) || 0) - Math.floor(Number(existingStatsObj.battleshipGames) || 0)) +
          Math.max(0, Math.floor(Number(nextStatsObj.raceGames) || 0) - Math.floor(Number(existingStatsObj.raceGames) || 0)),
        Math.max(0, Math.floor(Number(nextStatsObj.seasonMinigameGames) || 0) - Math.floor(Number(existingStatsObj.seasonMinigameGames) || 0))
      )
    : Math.max(0, Math.floor(Number(nextStatsObj.seasonMinigameGames) || 0));
  const maxNewStreakRewards = existing
    ? pvpMinigameGain >= 1
      ? Math.min(8, Math.floor((pvpMinigameGain + 2) / 3))
      : 0
    : Math.min(8, Math.floor(pvpMinigameGain / 3));
  const verifiedNewStreakRewards = Math.max(
    0,
    Math.min(maxNewStreakRewards, nextMinigameStreakRewards - prevMinigameStreakRewards)
  );
  if (!isAdmin && nextMinigameStreakRewards > prevMinigameStreakRewards + maxNewStreakRewards) {
    nextState.stats = {
      ...nextStatsObj,
      minigameStreakRewards: prevMinigameStreakRewards + verifiedNewStreakRewards,
    };
  }
  allowedVaultEnergyGain += verifiedNewStreakRewards * 15;
  allowedVaultStressGain += verifiedNewStreakRewards * 10;
  const allowedStreakBonusPts = verifiedNewStreakRewards * 25;

  // Reconcile server-backed referral state BEFORE Boost Vault check (milestones deposit energy to Vault)
  const existingRef = asObj(existing?.referral);
  const incomingRef = asObj(nextState.referral) || {};
  const srvRef = input.serverReferralData;
  const serverInviteeSet = new Set<string>(Array.isArray(srvRef?.inviteeIds) ? srvRef.inviteeIds : []);
  const serverQualifiedSet = new Set<string>(
    Array.isArray(srvRef?.qualifiedInviteeIds) ? srvRef.qualifiedInviteeIds : []
  );
  const serverClaimedSet = new Set<string>(
    Array.isArray(srvRef?.claimedInviteeIds) ? srvRef.claimedInviteeIds : []
  );

  const existingInvMap = new Map<string, Record<string, unknown>>();
  if (existingRef && Array.isArray(existingRef.invitees)) {
    for (const rawInv of existingRef.invitees) {
      const inv = asObj(rawInv);
      if (inv && typeof inv.id === 'string' && inv.id) {
        existingInvMap.set(inv.id, inv);
      }
    }
  }

  let verifiedNewInvClaimCount = 0;
  const newlyClaimedInviteeUserIds: number[] = [];
  const mergedInviteesMap = new Map<string, Record<string, unknown>>();
  if (Array.isArray(incomingRef.invitees)) {
    for (const rawInv of incomingRef.invitees) {
      const inv = asObj(rawInv);
      const iid = inv && typeof inv.id === 'string' ? inv.id : '';
      if (!inv || !iid) continue;
      const prevInv = existingInvMap.get(iid);
      const isKnown = Boolean(prevInv) || serverInviteeSet.has(iid);
      if (!isKnown) continue;
      const isQualified = Boolean(prevInv?.qualified) || serverQualifiedSet.has(iid);
      const wasClaimed = Boolean(prevInv?.rewardClaimed) || serverClaimedSet.has(iid);
      let finalClaimed = wasClaimed;
      if (
        !wasClaimed &&
        isQualified &&
        Boolean(inv.rewardClaimed) &&
        verifiedNewInvClaimCount < REFERRAL_CONFIG.maxClaimsPerUtcDay
      ) {
        verifiedNewInvClaimCount += 1;
        finalClaimed = true;
        const m = /^tg_(\d+)$/.exec(iid);
        if (m) {
          const parsedUid = Number(m[1]);
          if (Number.isSafeInteger(parsedUid) && parsedUid > 0) {
            newlyClaimedInviteeUserIds.push(parsedUid);
          }
        }
      }
      mergedInviteesMap.set(iid, {
        ...inv,
        id: iid,
        qualified: isQualified,
        rewardClaimed: finalClaimed,
      });
    }
  }
  for (const [iid, prevInv] of existingInvMap.entries()) {
    if (!mergedInviteesMap.has(iid)) {
      mergedInviteesMap.set(iid, {
        ...prevInv,
        qualified: Boolean(prevInv.qualified) || serverQualifiedSet.has(iid),
        rewardClaimed: Boolean(prevInv.rewardClaimed) || serverClaimedSet.has(iid),
      });
    }
  }
  const verifiedInvitees = Array.from(mergedInviteesMap.values()).slice(0, 60);
  const verifiedQualifiedCount = Math.max(
    serverQualifiedSet.size,
    verifiedInvitees.filter((i) => Boolean(i.qualified)).length
  );

  const existingMilestoneSet = new Set<string>(
    (existingRef && Array.isArray(existingRef.claimedMilestoneIds) ? existingRef.claimedMilestoneIds : []).filter(
      (x): x is string => typeof x === 'string'
    )
  );
  const incomingMilestoneArr = (
    Array.isArray(incomingRef.claimedMilestoneIds) ? incomingRef.claimedMilestoneIds : []
  ).filter((x): x is string => typeof x === 'string');
  const verifiedMilestoneSet = new Set<string>(existingMilestoneSet);
  let allowedReferralMilestoneCash = 0;
  for (const ms of REFERRAL_MILESTONES) {
    if (
      incomingMilestoneArr.includes(ms.id) &&
      !existingMilestoneSet.has(ms.id) &&
      verifiedQualifiedCount >= ms.requiredQualified
    ) {
      verifiedMilestoneSet.add(ms.id);
      allowedReferralMilestoneCash += ms.rewardCash;
      allowedVaultEnergyGain += ms.rewardFocus;
    }
  }

  const resolvedReferredByCode =
    (typeof srvRef?.boundReferralCode === 'string' && srvRef.boundReferralCode ? srvRef.boundReferralCode : null) ||
    (existingRef && typeof existingRef.referredByCode === 'string' && existingRef.referredByCode
      ? existingRef.referredByCode
      : null) ||
    (typeof incomingRef.referredByCode === 'string' && incomingRef.referredByCode
      ? incomingRef.referredByCode
      : null);
  const wasInviteeBonusClaimed = Boolean(existingRef?.inviteeBonusClaimed);
  const allowedInviteeBonusClaim =
    !wasInviteeBonusClaimed && Boolean(incomingRef.inviteeBonusClaimed) && Boolean(resolvedReferredByCode);
  const allowedInviteeBonusCash = allowedInviteeBonusClaim ? REFERRAL_CONFIG.inviteeRewardCash : 0;
  const finalInviteeBonusClaimed = wasInviteeBonusClaimed || allowedInviteeBonusClaim;

  // Verify newly claimed 15-min Trading Challenge sprint before checking Boost Vault liquidationShields
  let allowedTradingChallengeCash = 0;
  let allowedTradingChallengePts = 0;
  const existingChallenge = asObj(existing?.tradingChallenge);
  const nextChallenge = asObj(nextState.tradingChallenge);
  if (nextChallenge && Boolean(nextChallenge.claimed)) {
    const nextSlotId = Math.floor(Number(nextChallenge.slotId) || 0);
    const prevSlotId = Math.floor(Number(existingChallenge?.slotId) || 0);
    const wasAlreadyClaimed = Boolean(existingChallenge?.claimed) && prevSlotId === nextSlotId;
    if (!wasAlreadyClaimed) {
      const currentSlotId = getTradingChallengeWindow(nowMs).slotId;
      const tradesOnCoin = Math.max(0, Math.floor(Number(nextChallenge.tradesOnCoin) || 0));
      const tradesIncreased = existing
        ? Math.floor(Number(nextStatsObj.tradesCount) || 0) > Math.floor(Number(existingStatsObj.tradesCount) || 0) ||
          Math.floor(Number(nextStatsObj.futuresOpened) || 0) > Math.floor(Number(existingStatsObj.futuresOpened) || 0) ||
          (prevSlotId === nextSlotId && Math.floor(Number(existingChallenge?.tradesOnCoin) || 0) >= 1)
        : Math.floor(Number(nextStatsObj.tradesCount) || 0) >= 1 ||
          Math.floor(Number(nextStatsObj.futuresOpened) || 0) >= 1;
      const slotValid = nextSlotId >= currentSlotId - 1 && nextSlotId <= currentSlotId;
      if (isAdmin || (slotValid && tradesOnCoin >= 1 && tradesIncreased)) {
        const reward = getTradingChallengeReward(
          typeof nextState.housingId === 'string' ? nextState.housingId : undefined
        );
        allowedShieldsGain += reward.liquidationShields;
        allowedVaultEnergyGain += reward.vaultEnergy;
        allowedTradingChallengeCash = reward.cash;
        allowedTradingChallengePts = reward.seasonPts;
      } else {
        flag('invalid_payload_values');
        nextState.tradingChallenge = existing ? existing.tradingChallenge ?? null : null;
      }
    }
  }

  const existingVault = normalizeBoostVault(existing?.boostVault, nowMs);
  const incomingVault = normalizeBoostVault(nextState.boostVault, nowMs);
  const sanitizedTickets: Partial<Record<BoostVaultTicketId, number>> = {};
  const allowedBoostExtMs: Partial<Record<DonateBoostId, number>> = {};
  const maxActiveDaysByBoost: Partial<Record<DonateBoostId, number>> = {};

  for (const def of BOOST_VAULT_TICKETS) {
    maxActiveDaysByBoost[def.boostId] = def.maxActiveDays;
    const prevCount = existing ? existingVault.tickets[def.id] ?? 0 : 0;
    const earned = allowedTicketsGain[def.id] ?? 0;
    const maxAllowedCount = Math.min(def.maxStack, prevCount + earned);
    const incCount = incomingVault.tickets[def.id] ?? 0;
    let finalCount = incCount;
    if (!isAdmin && incCount > maxAllowedCount) {
      flag('unauthorized_stars_tamper');
      finalCount = maxAllowedCount;
    }
    if (finalCount > 0) {
      sanitizedTickets[def.id] = finalCount;
    }
    const consumedOrOverflow = Math.max(0, prevCount + earned - finalCount);
    if (consumedOrOverflow > 0) {
      allowedBoostExtMs[def.boostId] = consumedOrOverflow * def.hours * 3_600_000;
    }
  }

  let finalEnergyPool = incomingVault.energyPool;
  let finalAntistressPool = incomingVault.antistressPool;
  let finalLiquidationShields = incomingVault.liquidationShields ?? 0;
  if (!isAdmin) {
    const baseEnergy = existing ? existingVault.energyPool : 0;
    const baseStress = existing ? existingVault.antistressPool : 0;
    const prevShields = existing ? (existingVault.liquidationShields ?? 0) : 0;
    const maxAllowedEnergy = Math.min(
      BOOST_VAULT_CAPS.energyPool,
      baseEnergy + allowedVaultEnergyGain + 25
    );
    const maxAllowedStress = Math.min(
      BOOST_VAULT_CAPS.antistressPool,
      baseStress + allowedVaultStressGain + 20
    );
    const maxAllowedShields = Math.min(
      BOOST_VAULT_CAPS.liquidationShields,
      prevShields + allowedShieldsGain
    );
    if (finalEnergyPool > maxAllowedEnergy) {
      if (finalEnergyPool - maxAllowedEnergy > 40) flag('invalid_payload_values');
      finalEnergyPool = maxAllowedEnergy;
    }
    if (finalAntistressPool > maxAllowedStress) {
      if (finalAntistressPool - maxAllowedStress > 40) flag('invalid_payload_values');
      finalAntistressPool = maxAllowedStress;
    }
    if (finalLiquidationShields > maxAllowedShields) {
      flag('invalid_payload_values');
      finalLiquidationShields = maxAllowedShields;
    }
  }

  nextState.boostVault = {
    ...incomingVault,
    energyPool: finalEnergyPool,
    antistressPool: finalAntistressPool,
    liquidationShields: finalLiquidationShields,
    tickets: sanitizedTickets,
  };

  const existingBoosts = asObj(existingDonate.activeBoosts) || {};
  const incomingBoosts = asObj(incomingDonate.activeBoosts) || {};
  const verifiedActiveBoosts: Record<string, number> = {};
  for (const bid of VALID_BOOST_IDS) {
    const incExp = Number(incomingBoosts[bid]) || 0;
    const exExp = Number(existingBoosts[bid]) || 0;
    if (exExp > 0) verifiedActiveBoosts[bid] = exExp;
    if (incExp > exExp) {
      const extAllowance = allowedBoostExtMs[bid] ?? 0;
      const maxDays = maxActiveDaysByBoost[bid] ?? 14;
      const maxLegitExp = Math.min(
        nowMs + maxDays * 86_400_000,
        Math.max(nowMs, exExp) + extAllowance + 5 * 60_000
      );
      if (isAdmin) {
        verifiedActiveBoosts[bid] = incExp;
      } else if (extAllowance > 0 && incExp <= maxLegitExp) {
        verifiedActiveBoosts[bid] = incExp;
      } else if (extAllowance > 0 && incExp <= maxLegitExp + 15 * 60_000) {
        // Mild mobile device clock skew on legitimate Boost Vault ticket activation: clamp without striking.
        verifiedActiveBoosts[bid] = maxLegitExp;
      } else if (incExp > Math.max(nowMs, exExp) + 5_000) {
        flag('unauthorized_stars_tamper');
      }
    }
  }

  const existingStarAvatars = new Set<string>(
    [
      ...(Array.isArray(existing?.unlockedAvatars) ? existing.unlockedAvatars : []),
      ...(Array.isArray(existing?.ownedAvatars) ? existing.ownedAvatars : []),
    ].filter((x): x is string => typeof x === 'string' && STARS_AVATAR_SET.has(x))
  );
  const incomingAvatars = (Array.isArray(nextState.unlockedAvatars) ? nextState.unlockedAvatars : []).filter(
    (x): x is string => typeof x === 'string'
  );
  const cleanStarAvatars = new Set<string>(existingStarAvatars);
  for (const av of incomingAvatars) {
    if (STARS_AVATAR_SET.has(av)) {
      if (isAdmin) {
        cleanStarAvatars.add(av);
      } else if (!existingStarAvatars.has(av)) {
        flag('unauthorized_stars_tamper');
      }
    }
  }
  nextState.unlockedAvatars = Array.from(cleanStarAvatars);

  const existingStarCosmetics = new Set<string>(
    [
      ...(Array.isArray(existing?.unlockedCosmetics) ? existing.unlockedCosmetics : []),
      ...(Array.isArray(existing?.ownedCosmetics) ? existing.ownedCosmetics : []),
    ].filter((x): x is string => typeof x === 'string' && STARS_COSMETIC_SET.has(x))
  );
  const incomingCosmetics = (Array.isArray(nextState.unlockedCosmetics) ? nextState.unlockedCosmetics : []).filter(
    (x): x is string => typeof x === 'string'
  );
  const cleanCosmetics = new Set<string>(['cos_default', 'cos_bronze', ...existingStarCosmetics]);
  for (const cos of incomingCosmetics) {
    if (STARS_COSMETIC_SET.has(cos)) {
      if (isAdmin) {
        cleanCosmetics.add(cos);
      } else if (!existingStarCosmetics.has(cos)) {
        flag('unauthorized_stars_tamper');
      }
    } else if (EARNABLE_COSMETIC_SET.has(cos)) {
      cleanCosmetics.add(cos);
    }
  }
  nextState.unlockedCosmetics = Array.from(cleanCosmetics);

  const existingStarFrames = new Set<string>(
    (Array.isArray(existing?.unlockedMessageFrames) ? existing.unlockedMessageFrames : []).filter(
      (x): x is string => typeof x === 'string' && STARS_MESSAGE_FRAME_SET.has(x)
    )
  );
  const incomingFrames = (
    Array.isArray(nextState.unlockedMessageFrames) ? nextState.unlockedMessageFrames : []
  ).filter((x): x is string => typeof x === 'string');
  const cleanFrames = new Set<string>(['msg_default', ...existingStarFrames]);
  for (const fr of incomingFrames) {
    if (STARS_MESSAGE_FRAME_SET.has(fr)) {
      if (isAdmin) {
        cleanFrames.add(fr);
      } else if (!existingStarFrames.has(fr)) {
        flag('unauthorized_stars_tamper');
      }
    } else if (FREE_MESSAGE_FRAME_SET.has(fr)) {
      cleanFrames.add(fr);
    }
  }
  nextState.unlockedMessageFrames = Array.from(cleanFrames);

  const existingStarStickerPacks = new Set<string>(
    (Array.isArray(existing?.unlockedStickerPacks) ? existing.unlockedStickerPacks : []).filter(
      (x): x is string => typeof x === 'string' && STARS_STICKER_PACK_SET.has(x)
    )
  );
  const incomingStickerPacks = (
    Array.isArray(nextState.unlockedStickerPacks) ? nextState.unlockedStickerPacks : []
  ).filter((x): x is string => typeof x === 'string');
  const cleanStickerPacks = new Set<string>([...FREE_STICKER_PACK_IDS, ...existingStarStickerPacks]);
  for (const sp of incomingStickerPacks) {
    if (STARS_STICKER_PACK_SET.has(sp)) {
      if (isAdmin) {
        cleanStickerPacks.add(sp);
      } else if (!existingStarStickerPacks.has(sp)) {
        flag('unauthorized_stars_tamper');
      }
    } else if (FREE_STICKER_PACK_SET.has(sp)) {
      cleanStickerPacks.add(sp);
    }
  }
  nextState.unlockedStickerPacks = Array.from(cleanStickerPacks);

  const existingStarNameStyles = new Set<string>(
    (Array.isArray(existing?.unlockedNameStyles) ? existing.unlockedNameStyles : []).filter(
      (x): x is string => typeof x === 'string' && STARS_NAME_STYLE_SET.has(x)
    )
  );
  const incomingNameStyles = (
    Array.isArray(nextState.unlockedNameStyles) ? nextState.unlockedNameStyles : []
  ).filter((x): x is string => typeof x === 'string');
  const cleanNameStyles = new Set<string>([...FREE_NAME_STYLE_IDS, ...existingStarNameStyles]);
  for (const ns of incomingNameStyles) {
    if (STARS_NAME_STYLE_SET.has(ns)) {
      if (isAdmin) {
        cleanNameStyles.add(ns);
      } else if (!existingStarNameStyles.has(ns)) {
        flag('unauthorized_stars_tamper');
      }
    } else if (FREE_NAME_STYLE_SET.has(ns)) {
      cleanNameStyles.add(ns);
    }
  }
  nextState.unlockedNameStyles = Array.from(cleanNameStyles);

  const existingStarUiThemes = new Set<string>(
    (Array.isArray(existing?.unlockedUiThemes) ? existing.unlockedUiThemes : []).filter(
      (x): x is string => typeof x === 'string' && STARS_UI_THEME_SET.has(x)
    )
  );
  const incomingUiThemes = (
    Array.isArray(nextState.unlockedUiThemes) ? nextState.unlockedUiThemes : []
  ).filter((x): x is string => typeof x === 'string');
  const cleanUiThemes = new Set<string>([...FREE_UI_THEME_IDS, ...existingStarUiThemes]);
  for (const ut of incomingUiThemes) {
    if (STARS_UI_THEME_SET.has(ut)) {
      if (isAdmin) {
        cleanUiThemes.add(ut);
      } else if (!existingStarUiThemes.has(ut)) {
        flag('unauthorized_stars_tamper');
      }
    } else if (FREE_OR_CASH_UI_THEME_SET.has(ut)) {
      cleanUiThemes.add(ut);
    }
  }
  nextState.unlockedUiThemes = Array.from(cleanUiThemes);

  // Lock server-authoritative donate & referral state (preserving ticket-backed activeBoosts)
  nextState.donate = existing
    ? {
        ...structuredClone(existingDonate),
        activeBoosts: verifiedActiveBoosts,
      }
    : {
        activeBoosts: verifiedActiveBoosts,
        dailyCashPacksDate: new Date(nowMs).toISOString().slice(0, 10),
        dailyCashPacksCount: 0,
        totalStarsSpent: 0,
        claimedChargeIds: [],
        starsBalance: 0,
        dailyAdsDate: new Date(nowMs).toISOString().slice(0, 10),
        dailyAdsCount: 0,
      };

  const todayUtcRef = new Date(nowMs).toISOString().slice(0, 10);
  const prevRefDailyDate =
    existingRef && typeof existingRef.dailyClaimsDate === 'string' ? existingRef.dailyClaimsDate : todayUtcRef;
  const prevRefDailyCount =
    prevRefDailyDate === todayUtcRef ? Math.max(0, Number(existingRef?.dailyClaimsCount) || 0) : 0;
  const prevTotalClaimed = existingRef ? Math.max(0, Number(existingRef.totalClaimedInvitees) || 0) : 0;
  const prevLastClaimAt = existingRef ? Math.max(0, Number(existingRef.lastClaimAtMs) || 0) : 0;

  nextState.referral = {
    ...incomingRef,
    myCode: input.serverReferralCode || (typeof incomingRef.myCode === 'string' ? incomingRef.myCode : ''),
    referredByCode: resolvedReferredByCode,
    inviteeBonusClaimed: finalInviteeBonusClaimed,
    invitees: verifiedInvitees,
    claimedMilestoneIds: Array.from(verifiedMilestoneSet),
    totalClaimedInvitees: prevTotalClaimed + verifiedNewInvClaimCount,
    dailyClaimsCount: Math.min(REFERRAL_CONFIG.maxClaimsPerUtcDay, prevRefDailyCount + verifiedNewInvClaimCount),
    dailyClaimsDate: verifiedNewInvClaimCount > 0 ? todayUtcRef : prevRefDailyDate,
    lastClaimAtMs: verifiedNewInvClaimCount > 0 ? nowMs : prevLastClaimAt,
  };

  // Validate equipped avatar / cosmetic / message frame against verified ownership
  const rawAvatar = typeof nextState.avatar === 'string' ? nextState.avatar.trim().slice(0, 64) : '';
  const safeAvatar =
    FREE_AVATAR_SET.has(rawAvatar) || cleanStarAvatars.has(rawAvatar)
      ? rawAvatar
      : FREE_AVATAR_IDS[0];
  nextState.avatar = safeAvatar;

  const rawEquippedCos =
    typeof nextState.equippedCosmeticId === 'string' ? nextState.equippedCosmeticId.trim() : '';
  nextState.equippedCosmeticId = cleanCosmetics.has(rawEquippedCos) ? rawEquippedCos : 'cos_default';

  const rawEquippedFrame =
    typeof nextState.equippedMessageFrameId === 'string' ? nextState.equippedMessageFrameId.trim() : '';
  nextState.equippedMessageFrameId = cleanFrames.has(rawEquippedFrame) ? rawEquippedFrame : 'msg_default';

  const rawEquippedNameStyle =
    typeof nextState.equippedNameStyleId === 'string' ? nextState.equippedNameStyleId.trim() : '';
  nextState.equippedNameStyleId = cleanNameStyles.has(rawEquippedNameStyle)
    ? rawEquippedNameStyle
    : DEFAULT_NAME_STYLE_ID;

  const rawEquippedUiTheme =
    typeof nextState.equippedUiThemeId === 'string' ? nextState.equippedUiThemeId.trim() : '';
  nextState.equippedUiThemeId = cleanUiThemes.has(rawEquippedUiTheme)
    ? rawEquippedUiTheme
    : DEFAULT_UI_THEME_ID;

  // Enforce clan membership & strip invalid syndicate structures
  const rawSynId = typeof nextState.syndicateId === 'string' ? nextState.syndicateId : '';
  const customSyn = asObj(nextState.customSyndicate);
  if (!input.isInClan || LEGACY_PRESET_CLAN_IDS.has(rawSynId) || !customSyn?.tag) {
    nextState.syndicateId = '';
    nextState.customSyndicate = null;
    nextState.clanXp = 0;
    nextState.clanTreasury = 0;
    nextState.clanContribTotal = 0;
    nextState.clanUpgrades = {};
  }

  // Clamp basic bounded stats
  const safeBalance = clamp(Number.isFinite(rawBalance) ? rawBalance : 0, 0, 1_000_000_000);
  const safeDebt = clamp(Number.isFinite(rawDebt) ? rawDebt : 0, 0, 1_000_000_000);
  const safeDay = Math.max(1, Math.min(1_000_000, Math.floor(Number.isFinite(rawDay) ? rawDay : 1)));
  nextState.balance = Number(safeBalance.toFixed(2));
  nextState.debt = Number(safeDebt.toFixed(2));
  nextState.day = safeDay;
  nextState.focus = clamp(Math.round(Number(nextState.focus) || 0), 0, 300);
  nextState.stress = clamp(Math.round(Number(nextState.stress) || 0), 0, 300);

  if (!HOUSING_COST_MAP.has(String(nextState.housingId || ''))) {
    nextState.housingId = 'home_box';
  }
  if (!CAR_COST_MAP.has(String(nextState.carId || ''))) {
    nextState.carId = 'car_none';
  }
  if (!CLOTHING_COST_MAP.has(String(nextState.clothingId || ''))) {
    nextState.clothingId = 'cloth_rags';
  }
  const rawOwnedClothes = Array.isArray(nextState.ownedClothingIds) ? nextState.ownedClothingIds : [];
  const cleanOwnedClothes = new Set<string>(['cloth_rags']);
  for (const cid of rawOwnedClothes) {
    if (typeof cid === 'string' && CLOTHING_COST_MAP.has(cid)) {
      cleanOwnedClothes.add(cid);
    }
  }
  cleanOwnedClothes.add(String(nextState.clothingId));
  nextState.ownedClothingIds = Array.from(cleanOwnedClothes);
  if (Array.isArray(nextState.storySeenIds)) {
    nextState.storySeenIds = nextState.storySeenIds
      .filter((x): x is string => typeof x === 'string')
      .slice(0, 64);
  } else {
    nextState.storySeenIds = [];
  }

  // Validate open positions & pending orders against negative/NaN/forged bounds
  const coinBoundsById = new Map(verifiedCoins.map((c) => [c.id, getCoinPriceBounds(c.id)]));
  const rawFutures = asObj(nextState.futuresPos);
  if (rawFutures) {
    const fCoin = String(rawFutures.coinId || '');
    const fSide = rawFutures.side;
    const fMargin = finiteOrNaN(rawFutures.margin);
    const fLev = finiteOrNaN(rawFutures.leverage);
    const fEntry = finiteOrNaN(rawFutures.entryPrice);
    const bounds = VALID_COIN_SET.has(fCoin) ? coinBoundsById.get(fCoin as CoinId) : undefined;
    if (
      !bounds ||
      (fSide !== 'long' && fSide !== 'short') ||
      !Number.isFinite(fMargin) ||
      fMargin <= 0 ||
      fMargin > 1_000_000_000 ||
      !VALID_LEVERAGES.has(fLev) ||
      !Number.isFinite(fEntry) ||
      fEntry <= 0 ||
      fEntry < bounds.floor * 0.75 ||
      fEntry > bounds.ceiling * 1.25
    ) {
      flag('invalid_payload_values');
      nextState.futuresPos = null;
    } else if (authMarket && !isAdmin) {
      const prevFut = asObj(existing?.futuresPos);
      const isNewOrChangedFut =
        !prevFut ||
        String(prevFut.coinId || '') !== fCoin ||
        Math.abs((Number(prevFut.entryPrice) || 0) - fEntry) > 1e-8;
      const corridor = authMarket.corridors[fCoin as CoinId];
      if (isNewOrChangedFut && corridor && (fEntry < corridor.min * 0.85 || fEntry > corridor.max * 1.15)) {
        flag('forged_trade_price');
        nextState.futuresPos = null;
      }
    }
  }

  if (Array.isArray(nextState.spotLimitOrders)) {
    if (nextState.spotLimitOrders.length > 20) flag('invalid_payload_values');
    const prevLimitCreatedById = new Map<string, number>();
    if (Array.isArray(existing?.spotLimitOrders)) {
      for (const prevRaw of existing.spotLimitOrders) {
        const prevOrd = asObj(prevRaw);
        if (!prevOrd) continue;
        const pid = typeof prevOrd.id === 'string' ? prevOrd.id : '';
        const pCreated = Number(prevOrd.createdAtMs);
        if (pid && Number.isFinite(pCreated) && pCreated > 0) {
          prevLimitCreatedById.set(pid, Math.floor(pCreated));
        }
      }
    }
    const cleanLimits: Record<string, unknown>[] = [];
    for (const rawOrd of nextState.spotLimitOrders.slice(0, 20)) {
      const ord = asObj(rawOrd);
      if (!ord) {
        flag('invalid_payload_values');
        continue;
      }
      const oCoin = String(ord.coinId || '');
      const oSide = ord.side;
      const oQty = finiteOrNaN(ord.qty);
      const oTarget = finiteOrNaN(ord.targetPrice);
      const oLocked = ord.lockedUsd === undefined ? 0 : finiteOrNaN(ord.lockedUsd);
      const oLockedCoin = ord.lockedCoinQty === undefined ? 0 : finiteOrNaN(ord.lockedCoinQty);
      const oEntry =
        ord.entryPrice === undefined || ord.entryPrice === null
          ? undefined
          : finiteOrNaN(ord.entryPrice);
      const bounds = VALID_COIN_SET.has(oCoin) ? coinBoundsById.get(oCoin as CoinId) : undefined;
      if (
        !bounds ||
        (oSide !== 'buy' && oSide !== 'sell') ||
        !Number.isFinite(oQty) ||
        oQty <= 0 ||
        oQty > 1_000_000_000 ||
        !Number.isFinite(oTarget) ||
        oTarget <= 0 ||
        oTarget < bounds.floor * 0.1 ||
        oTarget > bounds.ceiling * 10 ||
        (oEntry !== undefined &&
          (!Number.isFinite(oEntry) || oEntry <= 0 || oEntry < bounds.floor * 0.5 || oEntry > bounds.ceiling * 2)) ||
        !Number.isFinite(oLocked) ||
        oLocked < 0 ||
        oLocked > 1_000_000_000 ||
        !Number.isFinite(oLockedCoin) ||
        oLockedCoin < 0 ||
        oLockedCoin > 1_000_000_000
      ) {
        flag('invalid_payload_values');
        // Never silently burn locked funds when sanitizing an admin save (non-admin syncs reject with 422).
        if (isAdmin) {
          if (Number.isFinite(oLocked) && oLocked > 0 && oLocked <= 1_000_000_000) {
            nextState.balance = Number(
              clamp((Number(nextState.balance) || 0) + oLocked, 0, 1_000_000_000).toFixed(2)
            );
          }
          if (
            VALID_COIN_SET.has(oCoin) &&
            Number.isFinite(oLockedCoin) &&
            oLockedCoin > 0 &&
            oLockedCoin <= 1_000_000_000
          ) {
            cleanHoldings[oCoin] = Number(
              clamp((cleanHoldings[oCoin] || 0) + oLockedCoin, 0, 1_000_000_000).toFixed(6)
            );
          }
        }
        continue;
      }
      const ordId = typeof ord.id === 'string' ? ord.id : '';
      const rawCreated = Number(ord.createdAtMs);
      const existingCreated = ordId ? prevLimitCreatedById.get(ordId) : undefined;
      const safeCreatedAtMs =
        existingCreated !== undefined
          ? existingCreated
          : Number.isFinite(rawCreated) && rawCreated > 0
            ? Math.floor(clamp(rawCreated, nowMs - 120_000, nowMs))
            : Math.floor(nowMs);
      cleanLimits.push({
        ...ord,
        ...(oEntry === undefined ? { entryPrice: undefined } : {}),
        createdAtMs: safeCreatedAtMs,
      });
    }
    nextState.spotLimitOrders = cleanLimits;
  }

  if (Array.isArray(nextState.userP2pOrders)) {
    if (nextState.userP2pOrders.length > 20) flag('invalid_payload_values');
    const cleanP2p: Record<string, unknown>[] = [];
    for (const rawOrd of nextState.userP2pOrders.slice(0, 20)) {
      const ord = asObj(rawOrd);
      if (!ord) {
        flag('invalid_payload_values');
        continue;
      }
      const oQty = ord.qty === undefined ? 0 : finiteOrNaN(ord.qty);
      const oUsd = ord.usdAmount === undefined ? 0 : finiteOrNaN(ord.usdAmount);
      const oLocked = ord.lockedUsd === undefined ? 0 : finiteOrNaN(ord.lockedUsd);
      const oLockedCoin = ord.lockedCoinQty === undefined ? 0 : finiteOrNaN(ord.lockedCoinQty);
      if (
        !Number.isFinite(oQty) ||
        oQty < 0 ||
        oQty > 1_000_000_000 ||
        !Number.isFinite(oUsd) ||
        oUsd < 0 ||
        oUsd > 1_000_000_000 ||
        !Number.isFinite(oLocked) ||
        oLocked < 0 ||
        oLocked > 1_000_000_000 ||
        !Number.isFinite(oLockedCoin) ||
        oLockedCoin < 0 ||
        oLockedCoin > 1_000_000_000
      ) {
        flag('invalid_payload_values');
        continue;
      }
      cleanP2p.push(ord);
    }
    nextState.userP2pOrders = cleanP2p;
  }

  const rawOptObj = asObj(nextState.activeOption);
  if (rawOptObj) {
    const st = finiteOrNaN(rawOptObj.stake);
    const oCoin = String(rawOptObj.coinId || '');
    const oEntry = finiteOrNaN(rawOptObj.entryPrice);
    if (!Number.isFinite(st) || st <= 0 || st > 1_000_000_000) {
      flag('invalid_payload_values');
      nextState.activeOption = null;
    } else if (authMarket && !isAdmin && VALID_COIN_SET.has(oCoin) && Number.isFinite(oEntry) && oEntry > 0) {
      const corridor = authMarket.corridors[oCoin as CoinId];
      if (corridor && (oEntry < corridor.min * 0.85 || oEntry > corridor.max * 1.15)) {
        flag('forged_trade_price');
        nextState.activeOption = null;
      }
    }
  }
  const rawListObj = asObj(nextState.activeListing);
  if (rawListObj) {
    const st = finiteOrNaN(rawListObj.investedUsd);
    if (!Number.isFinite(st) || st <= 0 || st > 1_000_000_000) {
      flag('invalid_payload_values');
      nextState.activeListing = null;
    }
  }
  // Strip removed Copy Trading legacy fields from incoming snapshots
  delete nextState.activeCopy;
  delete nextState.copyHistory;
  delete nextState.copyStakeAmount;
  delete nextState.copyStopLossPct;

  // Validate active Staking positions & prevent APR / clock / backdate / slot / principal tampering
  const existingStakeMap = new Map<string, Record<string, unknown>>();
  if (existing && Array.isArray(existing.stakingPositions)) {
    for (const raw of existing.stakingPositions) {
      const obj = asObj(raw);
      if (obj && typeof obj.id === 'string' && obj.id) existingStakeMap.set(obj.id, obj);
    }
  }
  const maxSlotsAllowed = Math.min(
    STAKING_LIMITS.maxActivePositionsCap,
    getStakingMaxSlots(String(nextState.housingId || 'home_box'))
  );
  if (Array.isArray(nextState.stakingPositions)) {
    if (nextState.stakingPositions.length > maxSlotsAllowed) {
      flag('invalid_payload_values');
    }
    const cleanStakes: Record<string, unknown>[] = [];
    for (const rawPos of nextState.stakingPositions.slice(0, maxSlotsAllowed)) {
      const pos = asObj(rawPos);
      if (!pos) {
        flag('invalid_payload_values');
        continue;
      }
      const sId = typeof pos.id === 'string' ? pos.id.trim().slice(0, 64) : '';
      const sCoin = String(pos.coinId || '');
      const sTerm = String(pos.termId || '');
      const sQty = finiteOrNaN(pos.principalQty);
      const sEntry = finiteOrNaN(pos.entryPrice);
      const sApr = finiteOrNaN(pos.aprPct);
      const sStart = finiteOrNaN(pos.startedAtMs);
      const sUnlock = finiteOrNaN(pos.unlockAtMs);
      const sLastClaim = finiteOrNaN(pos.lastClaimAtMs);
      const sClaimedTotal = pos.totalRewardClaimedQty === undefined ? 0 : finiteOrNaN(pos.totalRewardClaimedQty);
      const hasRawUnbond = pos.unbondingEndsAtMs !== undefined && pos.unbondingEndsAtMs !== null;
      const sUnbond = hasRawUnbond ? finiteOrNaN(pos.unbondingEndsAtMs) : 0;
      const bounds = VALID_COIN_SET.has(sCoin) ? coinBoundsById.get(sCoin as CoinId) : undefined;
      const term = STAKING_TERM_MAP.get(sTerm as import('../types/game').StakingTermId);

      const prevPos = sId ? existingStakeMap.get(sId) : undefined;
      if (
        !sId ||
        !bounds ||
        !term ||
        !VALID_STAKING_TERM_IDS.has(sTerm) ||
        !Number.isFinite(sQty) ||
        sQty <= 0 ||
        sQty > 1_000_000_000 ||
        !Number.isFinite(sEntry) ||
        sEntry <= 0 ||
        sEntry < bounds.floor * 0.5 ||
        sEntry > bounds.ceiling * 2 ||
        !Number.isFinite(sApr) ||
        sApr < 1 ||
        sApr > STAKING_LIMITS.maxSafeAprPct ||
        !Number.isFinite(sStart) ||
        sStart <= 0 ||
        sStart > nowMs + STAKING_LIMITS.antiCheatClockSkewMs ||
        !Number.isFinite(sUnlock) ||
        sUnlock < sStart + term.lockMs - STAKING_LIMITS.antiCheatClockSkewMs ||
        !Number.isFinite(sLastClaim) ||
        sLastClaim < sStart - STAKING_LIMITS.antiCheatClockSkewMs ||
        sLastClaim > nowMs + STAKING_LIMITS.antiCheatClockSkewMs ||
        !Number.isFinite(sClaimedTotal) ||
        sClaimedTotal < 0 ||
        (hasRawUnbond &&
          (term.unbondingMs <= 0 ||
            !Number.isFinite(sUnbond) ||
            sUnbond < sUnlock + term.unbondingMs - STAKING_LIMITS.antiCheatClockSkewMs ||
            sUnbond > nowMs + term.unbondingMs + STAKING_LIMITS.antiCheatClockSkewMs))
      ) {
        flag('invalid_payload_values');
        if (prevPos && !isAdmin) cleanStakes.push(prevPos);
        continue;
      }

      // Brand-new stake cannot be backdated before last server sync to farm instant rewards / skip lock
      const prevSyncAtMs = Number(input.existingUpdatedAtMs || 0);
      if (!prevPos && existing && prevSyncAtMs > 0 && !isAdmin) {
        if (sStart < prevSyncAtMs - STAKING_LIMITS.antiCheatClockSkewMs) {
          flag('invalid_payload_values');
          continue;
        }
      }

      if (prevPos && !isAdmin) {
        const prevQty = Number(prevPos.principalQty) || 0;
        const prevApr = Number(prevPos.aprPct) || 0;
        const prevLastClaim = Number(prevPos.lastClaimAtMs) || sStart;
        const prevUnlock = Number(prevPos.unlockAtMs) || sUnlock;
        const prevUnbond = Number(prevPos.unbondingEndsAtMs) || 0;
        const prevStart = Number(prevPos.startedAtMs) || sStart;
        const prevAccrual = getStakingAccrual(
          {
            id: sId,
            coinId: sCoin as CoinId,
            termId: sTerm as import('../types/game').StakingTermId,
            principalQty: prevQty,
            entryPrice: Number(prevPos.entryPrice) || sEntry,
            aprPct: prevApr,
            startedAtMs: prevStart,
            unlockAtMs: prevUnlock,
            lastClaimAtMs: prevLastClaim,
            totalRewardClaimedQty: Number(prevPos.totalRewardClaimedQty) || 0,
            ...(prevUnbond > 0 ? { unbondingEndsAtMs: prevUnbond } : {}),
          },
          sEntry,
          nowMs + STAKING_LIMITS.antiCheatClockSkewMs
        );
        // Prevent coin/term swaps, backward clock manipulation, shortened lock/unbonding timers, clearing unbonding, or inflated principal
        const unbondTampered =
          prevUnbond > 0 && (!hasRawUnbond || sUnbond < prevUnbond - STAKING_LIMITS.antiCheatClockSkewMs);
        if (
          String(prevPos.coinId || '') !== sCoin ||
          String(prevPos.termId || '') !== sTerm ||
          Math.abs(sStart - prevStart) > STAKING_LIMITS.antiCheatClockSkewMs ||
          sLastClaim < prevLastClaim - STAKING_LIMITS.antiCheatClockSkewMs ||
          sUnlock < prevUnlock - STAKING_LIMITS.antiCheatClockSkewMs ||
          unbondTampered ||
          sQty > prevQty + prevAccrual.accruedQty + 0.0001 ||
          sApr > Math.min(STAKING_LIMITS.maxSafeAprPct, prevApr + STAKING_LIMITS.maxAprRefreshDeltaPct)
        ) {
          flag('invalid_payload_values');
          cleanStakes.push(prevPos);
          continue;
        }
      }

      cleanStakes.push({
        id: sId,
        coinId: sCoin,
        termId: sTerm,
        principalQty: Number(sQty.toFixed(6)),
        entryPrice: Number(sEntry.toFixed(8)),
        aprPct: Number(sApr.toFixed(1)),
        startedAtMs: Math.floor(sStart),
        unlockAtMs: Math.floor(Math.max(sStart + term.lockMs, sUnlock)),
        lastClaimAtMs: Math.floor(Math.max(sStart, Math.min(sLastClaim, nowMs + STAKING_LIMITS.antiCheatClockSkewMs))),
        totalRewardClaimedQty: Number(sClaimedTotal.toFixed(8)),
        ...(hasRawUnbond && sUnbond > 0 ? { unbondingEndsAtMs: Math.floor(sUnbond) } : {}),
      });
    }
    nextState.stakingPositions = cleanStakes;
  } else {
    nextState.stakingPositions = [];
  }
  nextState.stakingHistory = Array.isArray(nextState.stakingHistory)
    ? nextState.stakingHistory.slice(0, STAKING_LIMITS.maxHistoryEntries)
    : [];
  nextState.stakingStreak = clamp(
    Math.floor(Number(nextState.stakingStreak) || 0),
    0,
    STAKING_LIMITS.maxStreakBonusDays
  );

  // Validate active Grid Bots & block slot / backdate / reserve / mark-to-market profit forgery
  const existingGridMap = new Map<string, Record<string, unknown>>();
  if (existing && Array.isArray(existing.gridBots)) {
    for (const raw of existing.gridBots) {
      const obj = asObj(raw);
      if (obj && typeof obj.id === 'string' && obj.id) existingGridMap.set(obj.id, obj);
    }
  }
  const maxGridSlotsAllowed = Math.min(
    GRID_BOT_LIMITS.maxActiveBotsCap,
    getGridBotMaxSlots(String(nextState.housingId || 'home_box'))
  );
  const verifiedPriceMap = new Map<CoinId, number>(verifiedCoins.map((c) => [c.id, c.price]));
  if (Array.isArray(nextState.gridBots)) {
    if (nextState.gridBots.length > maxGridSlotsAllowed) {
      flag('invalid_payload_values');
    }
    const cleanBots: Record<string, unknown>[] = [];
    for (const rawBot of nextState.gridBots.slice(0, maxGridSlotsAllowed)) {
      const bot = asObj(rawBot);
      if (!bot) {
        flag('invalid_payload_values');
        continue;
      }
      const bId = typeof bot.id === 'string' ? bot.id.trim().slice(0, 64) : '';
      const bCoin = String(bot.coinId || '');
      const bLower = finiteOrNaN(bot.lowerPrice);
      const bUpper = finiteOrNaN(bot.upperPrice);
      const bLevels = Math.floor(finiteOrNaN(bot.levels));
      const bBudget = finiteOrNaN(bot.initialBudgetUsd);
      const bEntry = finiteOrNaN(bot.entryPrice);
      const bCash = finiteOrNaN(bot.cashReserveUsd);
      const bQty = finiteOrNaN(bot.coinQty);
      const bRealized = finiteOrNaN(bot.realizedProfitUsd);
      const bHarvested = bot.totalProfitHarvestedUsd === undefined ? 0 : finiteOrNaN(bot.totalProfitHarvestedUsd);
      const bTrades = Math.floor(Number(bot.tradesCount) || 0);
      const bStart = finiteOrNaN(bot.startedAtMs);
      const bLastFill = bot.lastFillAtMs === undefined ? bStart : finiteOrNaN(bot.lastFillAtMs);
      const bounds = VALID_COIN_SET.has(bCoin) ? coinBoundsById.get(bCoin as CoinId) : undefined;
      const curCoinPrice = VALID_COIN_SET.has(bCoin) ? (verifiedPriceMap.get(bCoin as CoinId) ?? bEntry) : bEntry;
      const rangeRatio = bEntry > 0 ? (bUpper - bLower) / bEntry : 0;
      const prevBot = bId ? existingGridMap.get(bId) : undefined;

      if (
        !bId ||
        !bounds ||
        !Number.isFinite(bLower) ||
        !Number.isFinite(bUpper) ||
        bLower <= 0 ||
        bUpper <= bLower ||
        rangeRatio < GRID_BOT_LIMITS.minRangePct * 0.9 ||
        rangeRatio > GRID_BOT_LIMITS.maxRangePct * 1.1 ||
        !Number.isFinite(bBudget) ||
        bBudget < GRID_BOT_LIMITS.minBudgetUsd ||
        bBudget > 10_000_000 ||
        !Number.isFinite(bEntry) ||
        bEntry <= 0 ||
        bEntry < bounds.floor * 0.5 ||
        bEntry > bounds.ceiling * 2 ||
        !Number.isFinite(bLevels) ||
        bLevels < 2 ||
        bLevels > 12 ||
        !Number.isFinite(bCash) ||
        bCash < 0 ||
        bCash > bBudget * 3.5 ||
        !Number.isFinite(bQty) ||
        bQty < 0 ||
        bQty * bEntry > bBudget * 3.5 ||
        !Number.isFinite(bRealized) ||
        bRealized < 0 ||
        bRealized > bBudget * 2 ||
        !Number.isFinite(bHarvested) ||
        bHarvested < 0 ||
        bHarvested > bBudget * 5 ||
        !Number.isFinite(bStart) ||
        bStart <= 0 ||
        bStart > nowMs + GRID_BOT_LIMITS.antiCheatClockSkewMs
      ) {
        flag('invalid_payload_values');
        if (prevBot && !isAdmin) cleanBots.push(prevBot);
        continue;
      }

      const prevGridSyncAtMs = Number(input.existingUpdatedAtMs || 0);
      if (!prevBot && existing && prevGridSyncAtMs > 0 && !isAdmin) {
        // Brand-new bot cannot be backdated or start with inflated reserves/profits
        const startEquity = bCash + bQty * curCoinPrice + bHarvested;
        if (
          bStart < prevGridSyncAtMs - GRID_BOT_LIMITS.antiCheatClockSkewMs ||
          startEquity > bBudget * 1.35 + 10 ||
          bRealized > bBudget * 0.35 + 5 ||
          bHarvested > bBudget * 0.35 + 5
        ) {
          flag('invalid_payload_values');
          continue;
        }
      }

      if (prevBot && !isAdmin) {
        const prevBudget = Number(prevBot.initialBudgetUsd) || bBudget;
        const prevLower = Number(prevBot.lowerPrice) || bLower;
        const prevUpper = Number(prevBot.upperPrice) || bUpper;
        const prevEntry = Number(prevBot.entryPrice) || bEntry;
        const prevLevels = Math.floor(Number(prevBot.levels) || bLevels);
        const prevStart = Number(prevBot.startedAtMs) || bStart;
        const prevCash = Math.max(0, Number(prevBot.cashReserveUsd) || 0);
        const prevQty = Math.max(0, Number(prevBot.coinQty) || 0);
        const prevRealized = Math.max(0, Number(prevBot.realizedProfitUsd) || 0);
        const prevHarvested = Math.max(0, Number(prevBot.totalProfitHarvestedUsd) || 0);
        const prevTrades = Math.max(0, Math.floor(Number(prevBot.tradesCount) || 0));

        // Bound equity & realized profit gain above mark-to-market price appreciation
        const elapsedSec = Math.max(1, (nowMs - Math.max(prevStart, prevGridSyncAtMs || prevStart)) / 1000);
        const stepRatio = Math.max(0.005, (prevUpper - prevLower) / Math.max(2, prevLevels) / Math.max(0.000001, prevEntry));
        const maxCycleGainUsd =
          (prevBudget / Math.max(2, prevLevels)) * stepRatio * (1 + GRID_BOT_LIMITS.whaleSellBonusRate);
        const maxPlausibleCycles = Math.min(400, Math.ceil(elapsedSec / 2) + 4);
        const maxPlausibleGridGain = maxCycleGainUsd * maxPlausibleCycles + prevBudget * 0.08 + 5;

        const prevMtm = prevCash + prevQty * curCoinPrice + prevHarvested;
        const nextMtm = bCash + bQty * curCoinPrice + bHarvested;
        const mtmExcessGain = nextMtm - prevMtm;
        const realizedDelta = bRealized + bHarvested - (prevRealized + prevHarvested);

        if (
          String(prevBot.coinId || '') !== bCoin ||
          bLevels !== prevLevels ||
          Math.abs(bBudget - prevBudget) > 0.05 ||
          Math.abs(bEntry - prevEntry) > prevEntry * 0.001 ||
          Math.abs(bLower - prevLower) > prevLower * 0.001 ||
          Math.abs(bUpper - prevUpper) > prevUpper * 0.001 ||
          Math.abs(bStart - prevStart) > GRID_BOT_LIMITS.antiCheatClockSkewMs ||
          bHarvested < prevHarvested - 0.05 ||
          bTrades < prevTrades ||
          mtmExcessGain > maxPlausibleGridGain ||
          realizedDelta > maxPlausibleGridGain
        ) {
          flag('invalid_payload_values');
          cleanBots.push(prevBot);
          continue;
        }
      }

      const safeStop =
        typeof bot.stopLossBelowPct === 'number' &&
        Number.isFinite(bot.stopLossBelowPct) &&
        bot.stopLossBelowPct > 0 &&
        bot.stopLossBelowPct <= GRID_BOT_LIMITS.maxStopLossBelowPct
          ? Number(bot.stopLossBelowPct.toFixed(1))
          : null;

      const rawLastEval = Number(bot.lastEvalAtMs);
      const safeLastEval = Math.floor(
        Number.isFinite(rawLastEval) && rawLastEval >= bStart
          ? Math.min(rawLastEval, nowMs + GRID_BOT_LIMITS.antiCheatClockSkewMs)
          : Math.max(
              bStart,
              Number.isFinite(bLastFill)
                ? Math.min(bLastFill, nowMs + GRID_BOT_LIMITS.antiCheatClockSkewMs)
                : bStart
            )
      );

      cleanBots.push({
        id: bId,
        coinId: bCoin,
        lowerPrice: Number(bLower.toFixed(8)),
        upperPrice: Number(bUpper.toFixed(8)),
        levels: bLevels,
        initialBudgetUsd: Number(bBudget.toFixed(2)),
        entryPrice: Number(bEntry.toFixed(8)),
        cashReserveUsd: Number(bCash.toFixed(4)),
        coinQty: Number(bQty.toFixed(6)),
        lastLevelIdx: Math.max(0, Math.min(bLevels, Math.floor(Number(bot.lastLevelIdx) || 0))),
        realizedProfitUsd: Number(bRealized.toFixed(4)),
        totalProfitHarvestedUsd: Number(bHarvested.toFixed(2)),
        tradesCount: Math.max(0, bTrades),
        stopLossBelowPct: safeStop,
        startedAtMs: Math.floor(bStart),
        lastFillAtMs: Math.floor(
          Number.isFinite(bLastFill) && bLastFill >= bStart
            ? Math.min(bLastFill, nowMs + GRID_BOT_LIMITS.antiCheatClockSkewMs)
            : bStart
        ),
        lastEvalAtMs: safeLastEval,
        recentFills: Array.isArray(bot.recentFills)
          ? bot.recentFills.slice(0, GRID_BOT_LIMITS.maxRecentFills)
          : [],
      });
    }
    nextState.gridBots = cleanBots;
  } else {
    nextState.gridBots = [];
  }
  nextState.gridBotHistory = Array.isArray(nextState.gridBotHistory)
    ? nextState.gridBotHistory.slice(0, GRID_BOT_LIMITS.maxHistoryEntries)
    : [];

  // 3. Temporal, velocity, and unearned-asset checks (when comparing against an existing server save)
  const existingCoinsList = Array.isArray(input.existingCoins)
    ? input.existingCoins
        .map(asObj)
        .filter((c): c is Record<string, unknown> => Boolean(c && VALID_COIN_SET.has(String(c.id || ''))))
        .map((c) => ({ id: String(c.id) as CoinId, price: Math.max(0.000001, Number(c.price) || 1) }))
    : verifiedCoins;

  const nextMetrics = computeGrossAndNetWorth(nextState, verifiedCoins, nowMs);
  const authoritativeSeason =
    Math.floor(Math.max(0, nowMs - SEASON_EPOCH_MS) / (SEASON_DAYS * 86_400_000)) + 1;

  // Compute server-verified season baseline & P2P offset up front so Season Pass tier eligibility is exact
  const incomingSeasonStart = Math.max(1, Number(nextState.seasonStartNetWorth) || 100);
  let seasonStartNetWorth = Math.max(100, incomingSeasonStart);
  const rawIncomingP2p = Number(nextState.seasonP2pProfit);
  let seasonP2pProfit = Number.isFinite(rawIncomingP2p)
    ? clamp(Number(rawIncomingP2p.toFixed(2)), -10_000_000, 10_000_000)
    : 0;
  const prevMetricsForBaseline = existing ? computeGrossAndNetWorth(existing, existingCoinsList) : null;

  if (existing && !isAdmin && prevMetricsForBaseline) {
    const existingSeasonNum = Math.max(
      1,
      Math.trunc(Number(existing.activeSeasonNumber || existing.seasonNumber) || authoritativeSeason)
    );
    const existingSeasonStart = Math.max(1, Number(existing.seasonStartNetWorth) || 100);
    const existingP2p = Number.isFinite(Number(existing.seasonP2pProfit))
      ? Number(existing.seasonP2pProfit)
      : 0;
    const isHonestReset = safeDay === 1 && nextMetrics.grossAssets <= 250;
    if (existingSeasonNum === authoritativeSeason && !isHonestReset) {
      if (incomingSeasonStart < existingSeasonStart - 1 && nextMetrics.netWorth > incomingSeasonStart + 250) {
        flag('invalid_payload_values');
      }
      seasonStartNetWorth = Math.max(existingSeasonStart, incomingSeasonStart);
      seasonP2pProfit = Number(Math.max(existingP2p, seasonP2pProfit).toFixed(2));
    } else if (isHonestReset) {
      seasonStartNetWorth = Math.max(100, incomingSeasonStart);
      seasonP2pProfit = 0;
    } else {
      seasonStartNetWorth = Math.max(100, prevMetricsForBaseline.netWorth, incomingSeasonStart);
      seasonP2pProfit = 0;
    }
  } else if (isAdmin) {
    seasonStartNetWorth = incomingSeasonStart;
  }
  nextState.seasonStartNetWorth = Number(seasonStartNetWorth.toFixed(2));
  nextState.activeSeasonNumber = authoritativeSeason;
  nextState.seasonP2pProfit = seasonP2pProfit;

  // Login streak & season/daily rollover cash allowances (monotonic real-calendar verified)
  const prevStreakDate = typeof existing?.lastStreakClaimDate === 'string' ? existing.lastStreakClaimDate.trim() : '';
  const prevStreakDateMs = parseCalendarDateMs(prevStreakDate);
  let nextStreakDate =
    typeof nextState.lastStreakClaimDate === 'string' ? nextState.lastStreakClaimDate.trim() : '';
  const nextStreakDateMs = parseCalendarDateMs(nextStreakDate);
  if (!isAdmin && existing && prevStreakDateMs !== null) {
    if (nextStreakDateMs === null || nextStreakDateMs < prevStreakDateMs || nextStreakDateMs > maxAllowedCalMs) {
      nextState.lastStreakClaimDate = prevStreakDate;
      nextStreakDate = prevStreakDate;
    }
  } else if (!isAdmin && nextStreakDateMs !== null && nextStreakDateMs > maxAllowedCalMs) {
    nextState.lastStreakClaimDate = null;
    nextStreakDate = '';
  }
  let allowedStreakCash = 0;
  if (isValidForwardDateAdvance(prevStreakDate || null, nextStreakDate, nowMs)) {
    const prevStreakCount = Math.max(0, Math.floor(Number(existing?.loginStreak) || 0));
    const nextStreakCount = Math.max(1, Math.floor(Number(nextState.loginStreak) || 1));
    const boundedStreak = existing && !isAdmin && nextStreakCount > prevStreakCount + 1 ? 1 : nextStreakCount;
    allowedStreakCash = STREAK_REWARDS[(boundedStreak - 1) % STREAK_REWARDS.length]?.cash ?? 45;
  }

  let allowedRolloverCash = 0;
  let allowedDailyTournamentCash = 0;
  if (existing) {
    if (existingPassSeasonNum < authoritativeSeason) {
      allowedRolloverCash = 5_500;
    }
    const prevTourDate = typeof existing.dailyTournamentDate === 'string' ? existing.dailyTournamentDate : '';
    const prevTourDateMs = parseCalendarDateMs(prevTourDate);
    let nextTourDate = typeof nextState.dailyTournamentDate === 'string' ? nextState.dailyTournamentDate : '';
    const nextTourDateMs = parseCalendarDateMs(nextTourDate);
    if (!isAdmin && prevTourDateMs !== null) {
      if (nextTourDateMs === null || nextTourDateMs < prevTourDateMs || nextTourDateMs > maxAllowedCalMs) {
        nextState.dailyTournamentDate = prevTourDate;
        nextTourDate = prevTourDate;
      }
    }
    if (input.isInClan && prevTourDate && isValidForwardDateAdvance(prevTourDate, nextTourDate, nowMs)) {
      allowedDailyTournamentCash = 120;
    }
  }

  const requestedNewPassCash = SEASON_PASS_TIERS.reduce((sum, tierDef) => {
    let add = 0;
    if (incomingFreeTiers.includes(tierDef.tier) && !existingFreeTiers.has(tierDef.tier)) {
      add += tierDef.free.cash ?? 0;
    }
    if (incomingProTiers.includes(tierDef.tier) && !existingProTiers.has(tierDef.tier)) {
      add += tierDef.pro.cash ?? 0;
    }
    return sum + add;
  }, 0);

  if (existing && !isAdmin && prevMetricsForBaseline) {
    const prevMetrics = prevMetricsForBaseline;
    const prevDay = Math.max(1, Math.floor(Number(existing.day) || 1));
    const dtSec = Math.max(1, (nowMs - (input.existingUpdatedAtMs || nowMs)) / 1000);

    // Time warp check (ignore reset back to day 1)
    if (safeDay > prevDay) {
      const maxDayGain = Math.max(4, Math.ceil(dtSec / 60) + 3);
      if (safeDay - prevDay > maxDayGain) {
        flag('time_warp_detected');
      }
    }

    const activityDelta = computeActivityDelta(existing, nextState, nowMs);
    const nwDelta = nextMetrics.netWorth - prevMetrics.netWorth;
    const prevExposed = hasAnyOpenExposure(existing, prevMetrics.holdingsSum);

    // Allow verified qualified referral reward points & cash (invitees + milestones + invitee welcome bonus)
    const cappedNewInvClaims = Math.min(REFERRAL_CONFIG.maxClaimsPerUtcDay, verifiedNewInvClaimCount);
    const allowedReferralBonusPts = cappedNewInvClaims * Math.max(120, REFERRAL_CONFIG.inviterPerFriendSeasonPts);
    const allowedReferralCash =
      cappedNewInvClaims * Math.max(200, REFERRAL_CONFIG.inviterPerFriendCash) +
      allowedReferralMilestoneCash +
      allowedInviteeBonusCash;

    // Bonus points & daily tournament PnL tamper protection (allows legitimate Weekly Contracts + trading/futures/clan)
    const prevBonusPts = Math.max(0, Number(existing.seasonBonusPoints) || 0);
    const nextBonusPts = Math.max(0, Number(nextState.seasonBonusPoints) || 0);
    const bonusDelta = nextBonusPts - prevBonusPts;
    const prevClanContrib = Math.max(0, Number(existing.clanContribTotal) || 0);
    const nextClanContrib = Math.max(0, Number(nextState.clanContribTotal) || 0);
    const clanContribDelta = Math.max(0, nextClanContrib - prevClanContrib);
    const hasTradeOrExposureActivity = activityDelta > 0 || clanContribDelta > 0 || prevExposed;
    const realizedProfitBase = Math.max(0, nwDelta, prevExposed ? prevMetrics.grossAssets * 2 : 0);
    const tradeClanBonusAllowance = !hasTradeOrExposureActivity
      ? 0
      : Math.min(
          25_000,
          Math.round(realizedProfitBase * 0.55 + clanContribDelta * 0.25) +
            (activityDelta > 0 || prevExposed ? 60 : 15)
        );
    const prevUpgradesForPrestige = asObj(existing.upgrades) || {};
    const nextUpgradesForPrestige = asObj(nextState.upgrades) || {};
    let allowedPrestigeSeasonPts = 0;
    let newlyAddedPrestigeCost = 0;
    for (let i = 0; i < PRESTIGE_TIERS.length; i++) {
      const pt = PRESTIGE_TIERS[i];
      if (Boolean(nextUpgradesForPrestige[pt.id]) && !Boolean(prevUpgradesForPrestige[pt.id])) {
        const prevRequiredOwned =
          i === 0 ||
          Boolean(prevUpgradesForPrestige[PRESTIGE_TIERS[i - 1].id]) ||
          Boolean(nextUpgradesForPrestige[PRESTIGE_TIERS[i - 1].id]);
        if (prevRequiredOwned) {
          newlyAddedPrestigeCost += pt.cost;
          allowedPrestigeSeasonPts += pt.seasonPtsReward;
        }
      }
    }
    const maxAllowedBonusDelta =
      allowedWeeklySeasonPts +
      allowedReferralBonusPts +
      allowedStreakBonusPts +
      allowedPrestigeSeasonPts +
      allowedTradingChallengePts +
      tradeClanBonusAllowance;
    if (bonusDelta > maxAllowedBonusDelta) {
      if (
        bonusDelta > maxAllowedBonusDelta + (!hasTradeOrExposureActivity ? 5 : 500) ||
        (!hasTradeOrExposureActivity &&
          bonusDelta -
            allowedWeeklySeasonPts -
            allowedReferralBonusPts -
            allowedStreakBonusPts -
            allowedPrestigeSeasonPts -
            allowedTradingChallengePts >
            5)
      ) {
        flag('invalid_payload_values');
      }
      nextState.seasonBonusPoints = prevBonusPts + Math.max(0, maxAllowedBonusDelta);
    }

    const verifiedBonusForPass = clamp(Math.round(Number(nextState.seasonBonusPoints) || 0), 0, 100_000);

    // Sequentially verify newly claimed Season Pass tiers against pre-pass netWorth & bonus points
    const prePassBaseNW =
      activityDelta === 0 && !prevExposed
        ? prevMetrics.netWorth +
          allowedDailyCash +
          allowedWeeklyCash +
          allowedStreakCash +
          allowedRolloverCash +
          allowedDailyTournamentCash +
          allowedTradingChallengeCash
        : Math.max(prevMetrics.netWorth, nextMetrics.netWorth - requestedNewPassCash);
    let existingClaimedPassCash = 0;
    for (const tierDef of SEASON_PASS_TIERS) {
      if (existingFreeTiers.has(tierDef.tier)) existingClaimedPassCash += Math.max(0, Number(tierDef.free.cash) || 0);
      if (existingProTiers.has(tierDef.tier)) existingClaimedPassCash += Math.max(0, Number(tierDef.pro.cash) || 0);
    }
    const passEligiblePts =
      Math.max(
        0,
        Math.round(prePassBaseNW - Math.max(0, seasonP2pProfit) - existingClaimedPassCash - seasonStartNetWorth)
      ) + verifiedBonusForPass;
    let allowedSeasonPassCashGain = 0;
    for (const tierDef of SEASON_PASS_TIERS) {
      const isNewFree = incomingFreeTiers.includes(tierDef.tier) && !existingFreeTiers.has(tierDef.tier);
      const isNewPro = incomingProTiers.includes(tierDef.tier) && !existingProTiers.has(tierDef.tier);
      if (!isNewFree && !isNewPro) continue;
      if (passEligiblePts < tierDef.points) continue;
      if (isNewFree) {
        allowedSeasonPassCashGain += tierDef.free.cash ?? 0;
      }
      if (isNewPro) {
        allowedSeasonPassCashGain += tierDef.pro.cash ?? 0;
      }
    }

    // Career tiers unlocked cleanly from milestone progression
    const prevCareerSet = new Set<string>(
      (Array.isArray(existing.claimedCareerTierIds) ? existing.claimedCareerTierIds : []).filter(
        (x): x is string => typeof x === 'string'
      )
    );
    const nextCareerArr = (
      Array.isArray(nextState.claimedCareerTierIds) ? nextState.claimedCareerTierIds : []
    ).filter((x): x is string => typeof x === 'string');
    const careerReachableNW = Math.max(prevMetrics.netWorth, prePassBaseNW + allowedSeasonPassCashGain);
    let allowedCareerCashGain = 0;
    for (const ct of CAREER_TIERS) {
      if (nextCareerArr.includes(ct.id) && !prevCareerSet.has(ct.id) && careerReachableNW >= ct.minNetWorth) {
        allowedCareerCashGain += ct.bonusCash;
      }
    }

    const allowedNonTradeCashGain =
      allowedDailyCash +
      allowedWeeklyCash +
      allowedStreakCash +
      allowedRolloverCash +
      allowedDailyTournamentCash +
      allowedReferralCash +
      allowedSeasonPassCashGain +
      allowedCareerCashGain +
      allowedTradingChallengeCash;

    // Zero-activity wealth injection (excluding verified non-trade progression payouts)
    const unexplainedNwDelta = nwDelta - allowedNonTradeCashGain;
    if (activityDelta === 0 && !prevExposed && unexplainedNwDelta > Math.max(1500, prevMetrics.netWorth * 0.7)) {
      flag('zero_activity_wealth_injection');
    }

    // Proportional impossible wealth velocity check (blocks 2-sync millionaire jumps)
    const baseCapital = Math.max(100, prevMetrics.grossAssets);
    const maxVelocityGain =
      Math.max(3_500, baseCapital * 4.5) + Math.min(200_000, dtSec * Math.max(120, baseCapital * 0.2));
    if (unexplainedNwDelta > maxVelocityGain) {
      flag('impossible_wealth_velocity');
    }

    const prevDailyPnl = Number(existing.dailyTournamentPnl) || 0;
    const nextDailyPnl = Number(nextState.dailyTournamentPnl) || 0;
    if (activityDelta === 0 && !prevExposed && nextDailyPnl > prevDailyPnl + 50) {
      flag('invalid_payload_values');
      nextState.dailyTournamentPnl = prevDailyPnl;
    }

    const prevStatsObj = asObj(existing.stats) || {};
    const nextStatsObj = asObj(nextState.stats) || {};
    const prevExchangeProfit = Number(prevStatsObj.exchangeProfitTotal) || 0;
    const nextExchangeProfit = Number(nextStatsObj.exchangeProfitTotal) || 0;
    if (
      (activityDelta === 0 && !prevExposed && nextExchangeProfit > prevExchangeProfit + 50) ||
      nextExchangeProfit - prevExchangeProfit > maxVelocityGain
    ) {
      flag('invalid_payload_values');
      nextStatsObj.exchangeProfitTotal = prevExchangeProfit;
      nextState.stats = nextStatsObj;
    }

    // Unearned asset injection (upgrades, housing, cars added without spending gross assets or earning)
    let addedAssetCost = 0;
    const prevUpgrades = asObj(existing.upgrades) || {};
    const nextUpgrades = asObj(nextState.upgrades) || {};
    for (const uid of VALID_UPGRADE_IDS) {
      if (Boolean(nextUpgrades[uid]) && !Boolean(prevUpgrades[uid])) {
        addedAssetCost += UPGRADE_COST_MAP.get(uid) || 0;
      }
    }
    addedAssetCost += newlyAddedPrestigeCost;
    const prevHousing = String(existing.housingId || 'home_box');
    const nextHousing = String(nextState.housingId || 'home_box');
    if (nextHousing !== prevHousing) {
      addedAssetCost += HOUSING_COST_MAP.get(nextHousing) || 0;
    }
    const prevCar = String(existing.carId || 'car_none');
    const nextCar = String(nextState.carId || 'car_none');
    if (nextCar !== prevCar) {
      addedAssetCost += CAR_COST_MAP.get(nextCar) || 0;
    }
    const prevOwnedClothes = new Set<string>(
      [
        'cloth_rags',
        ...(Array.isArray(existing.ownedClothingIds) ? existing.ownedClothingIds : []),
        ...(typeof existing.clothingId === 'string' ? [existing.clothingId] : []),
      ].filter((x): x is string => typeof x === 'string')
    );
    const nextOwnedClothes = Array.isArray(nextState.ownedClothingIds) ? nextState.ownedClothingIds : [];
    for (const cid of nextOwnedClothes) {
      if (typeof cid === 'string' && !prevOwnedClothes.has(cid)) {
        addedAssetCost += CLOTHING_COST_MAP.get(cid) || 0;
      }
    }

    if (addedAssetCost > 0) {
      const cashSpent =
        Math.max(
          Math.max(0, prevMetrics.grossAssets - nextMetrics.grossAssets),
          Math.max(0, prevMetrics.balance - nextMetrics.balance)
        ) + Math.max(0, nextMetrics.debt - prevMetrics.debt);
      const activityBuffer =
        (activityDelta > 0 || prevExposed ? Math.max(1000, prevMetrics.grossAssets * 3) : 500) +
        allowedNonTradeCashGain;
      if (addedAssetCost > cashSpent + activityBuffer) {
        flag('unearned_asset_injection');
      }
    }
  } else if (!existing && !isAdmin) {
    // First ever server sync for a player: allow verified starter/pass/quest payouts while blocking forged wealth & bonus points
    const startActivity = getActivityScore(nextState);
    const rawStartBonus = Math.max(0, Math.round(Number(nextState.seasonBonusPoints) || 0));
    const maxAllowedStartBonus =
      allowedWeeklySeasonPts +
      allowedStreakBonusPts +
      (startActivity > 0 ? Math.min(2_500, Math.round(startActivity * 60) + 60) : 0);
    if (rawStartBonus > maxAllowedStartBonus) {
      if (rawStartBonus > maxAllowedStartBonus + 20) {
        flag('invalid_payload_values');
      }
      nextState.seasonBonusPoints = maxAllowedStartBonus;
    }
    const startBonus = clamp(Math.round(Number(nextState.seasonBonusPoints) || 0), 0, 100_000);
    const prePassBaseNW = Math.max(0, nextMetrics.netWorth - requestedNewPassCash);
    const startPassEligiblePts =
      Math.max(
        0,
        Math.round(prePassBaseNW - Math.max(0, seasonP2pProfit) - seasonStartNetWorth)
      ) + startBonus;
    let allowedSeasonPassCashGain = 0;
    for (const tierDef of SEASON_PASS_TIERS) {
      const isNewFree = incomingFreeTiers.includes(tierDef.tier);
      const isNewPro = incomingProTiers.includes(tierDef.tier);
      if (!isNewFree && !isNewPro) continue;
      if (startPassEligiblePts < tierDef.points) continue;
      if (isNewFree) {
        allowedSeasonPassCashGain += tierDef.free.cash ?? 0;
      }
      if (isNewPro) {
        allowedSeasonPassCashGain += tierDef.pro.cash ?? 0;
      }
    }
    const allowedFirstSyncCash =
      allowedDailyCash + allowedWeeklyCash + allowedStreakCash + allowedSeasonPassCashGain;
    const unexplainedStartGross = nextMetrics.grossAssets - allowedFirstSyncCash;
    if (startActivity === 0 && unexplainedStartGross > 2_500) {
      flag('zero_activity_wealth_injection');
    } else if (startActivity > 0 && unexplainedStartGross > Math.min(50_000, 2_500 + startActivity * 2_000)) {
      flag('impossible_wealth_velocity');
    }
  }

  let totalClaimedPassCash = 0;
  for (const tierDef of SEASON_PASS_TIERS) {
    if (incomingFreeTiers.includes(tierDef.tier)) totalClaimedPassCash += Math.max(0, Number(tierDef.free.cash) || 0);
    if (incomingProTiers.includes(tierDef.tier)) totalClaimedPassCash += Math.max(0, Number(tierDef.pro.cash) || 0);
  }
  const seasonBonusPoints = clamp(Math.round(Number(nextState.seasonBonusPoints) || 0), 0, 100_000);
  const seasonEffectiveNetWorth = nextMetrics.netWorth - Math.max(0, seasonP2pProfit) - totalClaimedPassCash;
  const seasonPoints = clamp(
    Math.max(0, Math.round(seasonEffectiveNetWorth - seasonStartNetWorth)) + seasonBonusPoints,
    0,
    10_000_000
  );
  const seasonNumber = authoritativeSeason;
  const syndicateTag =
    input.isInClan && !LEGACY_PRESET_CLAN_IDS.has(rawSynId) && typeof customSyn?.tag === 'string'
      ? customSyn.tag.trim().toUpperCase().slice(0, 4)
      : '';
  const nick = typeof nextState.nick === 'string' ? nextState.nick.trim().slice(0, 32) : '';
  const lang: 'ru' | 'en' = nextState.lang === 'en' ? 'en' : 'ru';
  const stats = asObj(nextState.stats) || {};
  const tradesCount = Math.max(0, Math.trunc(Number(stats.tradesCount) || 0));

  return {
    ok: !violation,
    reason: violation,
    verifiedState: nextState,
    verifiedCoins,
    balance: nextMetrics.balance,
    netWorth: nextMetrics.netWorth,
    seasonPoints,
    seasonNumber,
    leagueId: resolveLeagueId(seasonPoints),
    syndicateTag,
    avatar: safeAvatar || null,
    lang,
    nick,
    day: safeDay,
    tradesCount,
    grossAssets: nextMetrics.grossAssets,
    newlyClaimedInviteeUserIds,
  };
}
