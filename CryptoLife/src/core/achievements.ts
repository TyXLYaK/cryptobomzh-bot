import {
  ACHIEVEMENTS,
  CAREER_TIERS,
  LEAGUES,
} from '../data/gameData';
import { PRICE_HISTORY_LIMIT } from './world';
import type { ChatMessage, Coin, GameState, SeasonMedal } from '../types/game';
import type { RemoteChatMessage, SyncPayload } from '../utils/api';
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
  return {
    state: s,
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
    text: m.text,
    time: `${hh}:${mm}`,
    isSelf: m.isSelf,
    ...(m.messageFrameId ? { messageFrameId: m.messageFrameId } : {}),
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

export function evaluateAchievements(
  s: GameState,
  coins: Coin[],
  _playerName = 'CryptoBum',
  nowMs = Date.now()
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

  // Automatic Season Rollover (21-day cycle)
  const seasonClock = getSeasonClockState(nowMs);
  if (seasonClock.seasonNumber > nextState.activeSeasonNumber) {
    const league = getLeagueProgress(seasonPts).current;
    const endedNum = nextState.activeSeasonNumber;
    const isLegend = league.id === 'legend';
    const isTopLeague = league.id === 'platinum' || league.id === 'gold';
    const medalIcon = isLegend ? '🥇' : isTopLeague ? '🥈' : league.icon;
    const newMedal: SeasonMedal = {
      id: `medal_s${endedNum}`,
      season: endedNum,
      rank: isLegend ? 1 : isTopLeague ? 3 : 0,
      leagueId: league.id,
      icon: medalIcon,
      ruTitle: isLegend
        ? `Легенда Сезона #${endedNum}`
        : isTopLeague
          ? `Призёр Сезона #${endedNum}`
          : `Участник Сезона #${endedNum}`,
      enTitle: isLegend
        ? `Season #${endedNum} Legend`
        : isTopLeague
          ? `Season #${endedNum} Top Finisher`
          : `Season #${endedNum} Finisher`,
      points: seasonPts,
      earnedAt: getTodayDateKey(new Date(nowMs)),
    };
    const updatedCosmetics = [...nextState.unlockedCosmetics];
    if (isLegend && !updatedCosmetics.includes('cos_legend')) updatedCosmetics.push('cos_legend');
    else if (isTopLeague && !updatedCosmetics.includes('cos_gold')) updatedCosmetics.push('cos_gold');

    nextState = {
      ...nextState,
      balance: Number((nextState.balance + league.endCashReward).toFixed(2)),
      seasonMedals: [newMedal, ...nextState.seasonMedals].slice(0, 20),
      unlockedCosmetics: updatedCosmetics,
      activeSeasonNumber: seasonClock.seasonNumber,
      seasonStartNetWorth: nw,
      seasonBonusPoints: 0,
      seasonP2pProfit: 0,
      seasonPeakPoints: 0,
    };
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
