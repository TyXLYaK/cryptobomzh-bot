import {
  ACHIEVEMENTS,
  CAREER_TIERS,
  LEAGUES,
  SEASON_CLAN_TOP_REWARDS,
  SEASON_PERSONAL_TOP_REWARDS,
} from '../data/gameData';
import { PRICE_HISTORY_LIMIT } from './world';
import type { ChatMessage, Coin, GameState, SeasonMedal } from '../types/game';
import type { RemoteChatMessage } from '../utils/api/socialApi';
import type { SyncPayload } from '../utils/api/transport';
import {
  getLeagueProgress,
  getNetWorth,
  getSeasonClockState,
  getSeasonPoints,
  getTodayDateKey,
  getUtcDateKey,
  hasClan,
} from '../utils/gameEngine';

// The cloud snapshot is for recovery only; client values never create leaderboard scores.
export function buildSyncPayload(s: GameState, c: Coin[]): SyncPayload {
  const compactState: GameState = {
    ...s,
    chatMessages: [],
    clanChatMessages: [],
    newsHistory: Array.isArray(s.newsHistory) ? s.newsHistory.slice(0, 10) : [],
    tradeHistory: Array.isArray(s.tradeHistory) ? s.tradeHistory.slice(0, 100) : [],
  };
  return {
    state: compactState,
    coins: c.map((x) => ({
      id: x.id,
      price: x.price,
      prevPrice: x.prevPrice,
      history: x.history.slice(-PRICE_HISTORY_LIMIT),
    })),
  };
}

export function formatRemoteChatMessage(m: RemoteChatMessage): ChatMessage {
  const d = new Date(m.createdAt);
  const hh = Number.isNaN(d.getTime()) ? '00' : String(d.getHours()).padStart(2, '0');
  const mm = Number.isNaN(d.getTime()) ? '00' : String(d.getMinutes()).padStart(2, '0');
  return {
    id: m.id,
    userId: m.userId,
    sender: m.sender,
    avatar: m.avatar,
    role: m.role,
    ...(m.tag ? { tag: m.tag } : {}),
    text: m.text,
    time: `${hh}:${mm}`,
    isSelf: m.isSelf,
    ...(typeof m.isOnline === 'boolean' ? { isOnline: m.isOnline } : {}),
    ...(m.messageFrameId ? { messageFrameId: m.messageFrameId } : {}),
    ...(m.nameStyleId ? { nameStyleId: m.nameStyleId } : {}),
  };
}

export function mergeRemoteChatList(prev: ChatMessage[], remote: RemoteChatMessage[]): ChatMessage[] {
  const mapped = remote.map(formatRemoteChatMessage);
  const seen = new Set(mapped.map((m) => m.id));
  const pendingOptimistic = prev.filter((m) => {
    if (!m.id.startsWith('tmp_')) return false;
    // Drop optimistic placeholder once a matching server message has arrived
    return !mapped.some((rm) => rm.sender === m.sender && rm.text === m.text);
  });
  const combined = [...mapped];
  for (const opt of pendingOptimistic) {
    if (!seen.has(opt.id)) {
      seen.add(opt.id);
      combined.push(opt);
    }
  }
  return combined.slice(-40);
}

export interface SeasonRolloverRanks {
  personalRank?: number;
  clanRank?: number;
}

export function evaluateAchievements(
  s: GameState,
  coins: Coin[],
  _playerName = 'CryptoBum',
  nowMs = Date.now(),
  seasonRanks?: SeasonRolloverRanks
): GameState {
  let changed = false;
  const nextUpgrades = { ...s.upgrades };
  ACHIEVEMENTS.forEach((ach) => {
    const key = `ach_${ach.id}`;
    if (!nextUpgrades[key] && ach.check(s, coins)) {
      nextUpgrades[key] = true;
      changed = true;
    }
  });
  let nextState = changed ? { ...s, upgrades: nextUpgrades } : s;

  const nw = getNetWorth(nextState, coins);
  const newlyReached = CAREER_TIERS.filter(
    (tier) => nw >= tier.minNetWorth && !nextState.claimedCareerTierIds.includes(tier.id)
  );
  if (newlyReached.length > 0) {
    const bonusSum = newlyReached.reduce((sum, tr) => sum + tr.bonusCash, 0);
    nextState = {
      ...nextState,
      balance: Number((nextState.balance + bonusSum).toFixed(2)),
      claimedCareerTierIds: [
        ...nextState.claimedCareerTierIds,
        ...newlyReached.map((tr) => tr.id),
      ],
    };
  }

  // Unlock League Cosmetics & track peak season points
  const seasonPts = getSeasonPoints(nextState, nw);
  const nextCosmetics = [...nextState.unlockedCosmetics];
  let cosChanged = false;
  LEAGUES.forEach((lg) => {
    if (seasonPts >= lg.minSeasonPoints && lg.cosmeticId && !nextCosmetics.includes(lg.cosmeticId)) {
      nextCosmetics.push(lg.cosmeticId);
      cosChanged = true;
    }
  });
  if (cosChanged || seasonPts > nextState.seasonPeakPoints) {
    nextState = {
      ...nextState,
      unlockedCosmetics: nextCosmetics,
      seasonPeakPoints: Math.max(nextState.seasonPeakPoints, seasonPts),
    };
  }

  // Automatic Season Rollover (21-day cycle) with Top-10 Personal & Clan Exclusive Rewards
  const seasonClock = getSeasonClockState(nowMs);
  if (seasonClock.seasonNumber > nextState.activeSeasonNumber) {
    nextState = checkAndApplySeasonRollover(nextState, coins, nowMs, seasonRanks).state;
  }

  // Daily UTC Syndicate Tournament Rollover (requires positive realized PnL)
  const utcToday = getUtcDateKey(nowMs);
  if (utcToday !== nextState.dailyTournamentDate) {
    if (hasClan(nextState)) {
      const dailyPnl = Number(nextState.dailyTournamentPnl) || 0;
      const dailyPrize = dailyPnl >= 500 ? 120 : dailyPnl >= 100 ? 75 : dailyPnl >= 10 ? 40 : 0;
      const earnedWin = dailyPnl >= 500;
      nextState = {
        ...nextState,
        balance: Number((nextState.balance + dailyPrize).toFixed(2)),
        dailyTournamentDate: utcToday,
        dailyTournamentPnl: 0,
        dailyTournamentWins: nextState.dailyTournamentWins + (earnedWin ? 1 : 0),
      };
    } else {
      nextState = {
        ...nextState,
        dailyTournamentDate: utcToday,
        dailyTournamentPnl: 0,
      };
    }
  }

  return nextState;
}

export function checkAndApplySeasonRollover(
  state: GameState,
  coins: Coin[],
  nowMs = Date.now(),
  seasonRanks?: SeasonRolloverRanks
): { state: GameState; rolledOver: boolean; endedSeasonNumber?: number } {
  const seasonClock = getSeasonClockState(nowMs);
  const currentSeason = seasonClock.seasonNumber;
  const prevSeason = state.activeSeasonNumber || 0;
  if (currentSeason <= prevSeason) {
    return { state, rolledOver: false };
  }

  const nw = getNetWorth(state, coins);
  const seasonPts = getSeasonPoints(state, nw);
  const league = getLeagueProgress(seasonPts).current;
  const isLegend = league.id === 'league_legend';
  const isTopLeague = league.id === 'league_diamond' || league.id === 'league_gold';
  const pRank =
    seasonRanks?.personalRank && seasonRanks.personalRank > 0
      ? Math.floor(seasonRanks.personalRank)
      : 0;
  const cRank =
    hasClan(state) && seasonRanks?.clanRank && seasonRanks.clanRank > 0
      ? Math.floor(seasonRanks.clanRank)
      : 0;

  const personalTier =
    pRank > 0 && seasonPts > 0
      ? SEASON_PERSONAL_TOP_REWARDS.find((t) => pRank >= t.minRank && pRank <= t.maxRank) ?? null
      : null;
  const clanTier =
    cRank > 0 && hasClan(state)
      ? SEASON_CLAN_TOP_REWARDS.find((t) => cRank >= t.minRank && cRank <= t.maxRank) ?? null
      : null;

  const updatedCosmetics = [...state.unlockedCosmetics];
  const updatedFrames = [...state.unlockedMessageFrames];
  const addCos = (id: string) => {
    if (!updatedCosmetics.includes(id)) updatedCosmetics.push(id);
  };
  const addFrame = (id: string) => {
    if (!updatedFrames.includes(id)) updatedFrames.push(id);
  };

  if (isLegend) addCos('cos_legend');
  else if (isTopLeague) addCos('cos_gold');

  let cashBonus = league.endCashReward;
  let clanXpBonus = 0;
  const newMedals: SeasonMedal[] = [];
  const todayKey = getTodayDateKey(new Date(nowMs));

  // Only mint medal if rolling over from an actual played season (> 0)
  if (prevSeason > 0) {
    if (personalTier) {
      cashBonus += personalTier.cashReward;
      personalTier.cosmeticIds.forEach(addCos);
      personalTier.messageFrameIds.forEach(addFrame);
      newMedals.push({
        id: `medal_s${prevSeason}`,
        season: prevSeason,
        rank: pRank,
        leagueId: league.id,
        icon: personalTier.icon,
        ruTitle:
          pRank === 1
            ? `Чемпион Сезона #${prevSeason}`
            : pRank <= 3
              ? `Топ-${pRank} Сезона #${prevSeason}`
              : `Топ-10 Сезона #${prevSeason}`,
        enTitle:
          pRank === 1
            ? `Season #${prevSeason} Champion`
            : pRank <= 3
              ? `Season #${prevSeason} #${pRank} Podium`
              : `Season #${prevSeason} Top-10`,
        points: seasonPts,
        earnedAt: todayKey,
      });
    } else {
      const medalIcon = isLegend ? '🥇' : isTopLeague ? '🥈' : league.icon;
      newMedals.push({
        id: `medal_s${prevSeason}`,
        season: prevSeason,
        rank: pRank,
        leagueId: league.id,
        icon: medalIcon,
        ruTitle: isLegend
          ? `Легенда Сезона #${prevSeason}`
          : isTopLeague
            ? `Призёр Сезона #${prevSeason}`
            : `Участник Сезона #${prevSeason}`,
        enTitle: isLegend
          ? `Season #${prevSeason} Legend`
          : isTopLeague
            ? `Season #${prevSeason} Top Finisher`
            : `Season #${prevSeason} Finisher`,
        points: seasonPts,
        earnedAt: todayKey,
      });
    }

    if (clanTier && state.customSyndicate?.tag) {
      cashBonus += clanTier.cashReward;
      clanXpBonus += clanTier.clanXpReward ?? 0;
      clanTier.cosmeticIds.forEach(addCos);
      clanTier.messageFrameIds.forEach(addFrame);
      newMedals.push({
        id: `medal_clan_s${prevSeason}`,
        season: prevSeason,
        rank: cRank,
        leagueId: 'clan_season',
        icon: clanTier.icon,
        ruTitle: `Клан [${state.customSyndicate.tag}] #${cRank} | С${prevSeason}`,
        enTitle: `Clan [${state.customSyndicate.tag}] #${cRank} | S${prevSeason}`,
        points: seasonPts,
        earnedAt: todayKey,
      });
    }
  }

  // De-duplicate any existing medals for prevSeason
  const existingOtherMedals = (state.seasonMedals || []).filter((m) => m.season !== prevSeason);

  const nextState: GameState = {
    ...state,
    balance: Number((state.balance + (prevSeason > 0 ? cashBonus : 0)).toFixed(2)),
    clanXp: state.clanXp + (prevSeason > 0 ? clanXpBonus : 0),
    seasonMedals: [...newMedals, ...existingOtherMedals].slice(0, 24),
    unlockedCosmetics: updatedCosmetics,
    unlockedMessageFrames: updatedFrames,
    activeSeasonNumber: currentSeason,
    seasonStartNetWorth: nw,
    seasonBonusPoints: 0,
    seasonP2pProfit: 0,
    seasonPeakPoints: 0,
    seasonPassClaimedFree: [],
    seasonPassClaimedPro: [],
    stats: {
      ...state.stats,
      minigameWinStreak: 0,
      minigameStreakRewards: 0,
      seasonMinigameWins: 0,
      seasonMinigameGames: 0,
    },
  };

  return {
    state: nextState,
    rolledOver: true,
    endedSeasonNumber: prevSeason > 0 ? prevSeason : undefined,
  };
}

