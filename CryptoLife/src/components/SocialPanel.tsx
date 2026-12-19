import React, { useState } from 'react';
import {
  Trophy,
  Award,
  Medal,
  ChevronRight,
  Users,
  EyeOff,
  Crown,
  Clock,
  Shield,
} from 'lucide-react';
import {
  ACHIEVEMENTS,
  I18N,
  type SeasonTopRewardTier,
} from '../data/gameData';
import { hasSeasonPassPro } from '../core/donate';
import { getNameStyleClass } from '../core/nameStyles';
import type { Coin, GameState, SocialSubtab } from '../types/game';
import {
  formatUsd,
  getCosmeticDef,
  getLeagueProgress,
  getNetWorth,
  getPlayerSyndicateInfo,
  getSeasonClockState,
  getSeasonLeaderboard,
  getSeasonPoints,
  getSyndicateLeaderboard,
  hasClan,
} from '../utils/gameEngine';
import type { RemoteClan } from '../utils/api/socialApi';
import type { LeaderboardSnapshot, LeaderRow } from '../utils/api/transport';
import { useClockMs } from '../utils/clockStore';
import { AvatarDisplay } from './AvatarDisplay';
import { SocialSeasonView } from './social/SocialSeasonView';
import { SocialMedalsView } from './social/SocialMedalsView';
import {
  SocialRewardPreviewModal,
  type RewardPreviewModalState,
} from './social/SocialRewardPreviewModal';

interface SocialPanelProps {
  state: GameState;
  coins: Coin[];
  playerName: string;
  nowMs?: number;
  liveTop?: LeaderRow[] | null;
  liveTopMeta?: Omit<LeaderboardSnapshot, 'rows'> | null;
  liveAllTimeTop?: LeaderRow[] | null;
  liveAllTimeTopMeta?: Omit<LeaderboardSnapshot, 'rows'> | null;
  liveClans?: RemoteClan[] | null;
  loadingLiveTop?: boolean;
  onSetSubtab: (tab: SocialSubtab) => void;
  onEquipCosmetic: (cosmeticId: string) => void;
  onEquipMessageFrame?: (frameId: string) => void;
  onInspectPlayer?: (player: {
    id: string;
    nick: string;
    avatar: string;
    isPlayer: boolean;
    isOnline?: boolean;
    tag?: string;
  }) => void;
  onOpenSeasonPass?: () => void;
}

type TopRow = {
  id: string;
  nick: string;
  tag: string;
  avatar: string;
  points: number;
  netWorth?: number;
  isPlayer: boolean;
  isOnline?: boolean;
  cosmeticId?: string;
  nameStyleId?: string;
  roiPct?: number;
};

type ClanRankRow = {
  id: string;
  tag: string;
  icon: string;
  ruName: string;
  enName: string;
  members: number;
  onlineCount: number;
  totalPoints: number;
  isPlayerSyndicate: boolean;
};

const SocialPanelInner: React.FC<SocialPanelProps> = ({
  state,
  coins,
  playerName,
  nowMs: propNowMs,
  liveTop,
  liveTopMeta,
  liveAllTimeTop,
  liveAllTimeTopMeta,
  liveClans,
  loadingLiveTop = false,
  onSetSubtab,
  onEquipCosmetic,
  onEquipMessageFrame,
  onInspectPlayer,
  onOpenSeasonPass,
}) => {
  const clockNowMs = useClockMs(15_000, propNowMs === undefined);
  const nowMs = propNowMs ?? clockNowMs;
  const t = I18N[state.lang];
  const isEn = state.lang === 'en';
  const [showAchievements, setShowAchievements] = useState(false);
  const [showFullPlayers, setShowFullPlayers] = useState(false);
  const [showFullClans, setShowFullClans] = useState(false);
  const [topBoardMode, setTopBoardMode] = useState<'players' | 'all_time' | 'clans'>('players');
  const [rewardBoardMode, setRewardBoardMode] = useState<'players' | 'clans'>('players');
  const [previewModal, setPreviewModal] = useState<RewardPreviewModalState | null>(null);

  const passProActive = hasSeasonPassPro(state);

  const playerSyndicate = getPlayerSyndicateInfo(state);
  const playerInClan = hasClan(state);

  const openTierPreview = (
    tier: SeasonTopRewardTier,
    board: 'players' | 'clans',
    opts?: { cosmeticId?: string; frameId?: string }
  ) => {
    setPreviewModal({
      kind: 'tier',
      board,
      tier,
      selectedCosmeticId: opts?.cosmeticId ?? tier.cosmeticIds[0] ?? null,
      selectedFrameId: opts?.frameId ?? tier.messageFrameIds[0] ?? null,
    });
  };

  const getTierMedalTitle = (tier: SeasonTopRewardTier, board: 'players' | 'clans', seasonNum: number) => {
    if (board === 'players') {
      if (tier.minRank === 1) {
        return isEn ? `Season #${seasonNum} Champion` : `Чемпион Сезона #${seasonNum}`;
      }
      if (tier.maxRank <= 3) {
        return isEn ? `Season #${seasonNum} Podium` : `Призёр Топ-3 Сезона #${seasonNum}`;
      }
      return isEn ? `Season #${seasonNum} Top-10` : `Топ-10 Сезона #${seasonNum}`;
    }
    if (tier.minRank === 1) {
      return isEn ? `Season #${seasonNum} #1 Clan` : `Клан-Чемпион Сезона #${seasonNum}`;
    }
    if (tier.maxRank <= 3) {
      return isEn ? `Season #${seasonNum} Top-3 Clan` : `Клан Топ-3 Сезона #${seasonNum}`;
    }
    return isEn ? `Season #${seasonNum} Top-10 Clan` : `Клан Топ-10 Сезона #${seasonNum}`;
  };

  const unlockedAchCount = ACHIEVEMENTS.filter((a) => Boolean(state.upgrades[`ach_${a.id}`])).length;
  const playerNetWorth = getNetWorth(state, coins);

  const seasonClock = getSeasonClockState(nowMs);
  const seasonCountdownLabel =
    seasonClock.daysLeft > 0
      ? isEn
        ? `${seasonClock.daysLeft}d ${seasonClock.hoursLeft}h`
        : `${seasonClock.daysLeft}д ${seasonClock.hoursLeft}ч`
      : seasonClock.hoursLeft > 0
        ? isEn
          ? `${seasonClock.hoursLeft}h ${seasonClock.minsLeft}m`
          : `${seasonClock.hoursLeft}ч ${seasonClock.minsLeft}м`
        : isEn
          ? `${Math.max(1, seasonClock.minsLeft)}m`
          : `${Math.max(1, seasonClock.minsLeft)}м`;
  const seasonPoints = getSeasonPoints(state, playerNetWorth);
  const league = getLeagueProgress(seasonPoints);
  const seasonRows = getSeasonLeaderboard(state, playerNetWorth, playerName, nowMs);

  const usingLiveTop = Boolean(liveTop && liveTop.length);
  const topRows: TopRow[] = usingLiveTop
    ? (liveTop as LeaderRow[])
    : seasonRows.map((r) => ({
        id: r.id,
        nick: r.nick,
        tag: r.tag,
        avatar: r.avatar,
        points: r.points,
        netWorth: r.isPlayer ? playerNetWorth : undefined,
        isPlayer: r.isPlayer,
        cosmeticId: r.cosmeticId,
        nameStyleId: r.isPlayer ? state.equippedNameStyleId : undefined,
        roiPct: r.roiPct,
      }));
  const idxInTopRows = topRows.findIndex((r) => r.isPlayer);
  const playerSeasonRank =
    idxInTopRows >= 0 ? idxInTopRows + 1 : usingLiveTop && liveTopMeta?.myRank ? liveTopMeta.myRank : 0;
  const myTopRow =
    (idxInTopRows >= 0 ? topRows[idxInTopRows] : null) ??
    (usingLiveTop ? liveTopMeta?.myEntry ?? null : null);
  const totalLivePlayers =
    usingLiveTop && liveTopMeta?.totalPlayers
      ? Math.max(topRows.length, liveTopMeta.totalPlayers)
      : topRows.length;

  const usingLiveAllTime = Boolean(liveAllTimeTop && liveAllTimeTop.length);
  const allTimeRows: TopRow[] = usingLiveAllTime
    ? (liveAllTimeTop as LeaderRow[])
    : [...seasonRows]
        .map((r) => ({
          id: r.id,
          nick: r.nick,
          tag: r.tag,
          avatar: r.avatar,
          points: r.points,
          netWorth: r.isPlayer ? playerNetWorth : Math.max(100, Math.round(r.points + 100)),
          isPlayer: r.isPlayer,
          cosmeticId: r.cosmeticId,
          nameStyleId: r.isPlayer ? state.equippedNameStyleId : undefined,
          roiPct: r.roiPct,
        }))
        .sort((a, b) => (b.netWorth ?? 0) - (a.netWorth ?? 0));
  const idxInAllTimeRows = allTimeRows.findIndex((r) => r.isPlayer);
  const playerAllTimeRank =
    idxInAllTimeRows >= 0
      ? idxInAllTimeRows + 1
      : usingLiveAllTime && liveAllTimeTopMeta?.myRank
        ? liveAllTimeTopMeta.myRank
        : 0;
  const myAllTimeRow =
    (idxInAllTimeRows >= 0 ? allTimeRows[idxInAllTimeRows] : null) ??
    (usingLiveAllTime ? liveAllTimeTopMeta?.myEntry ?? null : null);
  const totalAllTimePlayers =
    usingLiveAllTime && liveAllTimeTopMeta?.totalPlayers
      ? Math.max(allTimeRows.length, liveAllTimeTopMeta.totalPlayers)
      : allTimeRows.length;

  const isAllTimeMode = topBoardMode === 'all_time';
  const activePlayerRows = isAllTimeMode ? allTimeRows : topRows;
  const activeUsingLive = isAllTimeMode ? usingLiveAllTime : usingLiveTop;
  const activePlayerRank = isAllTimeMode ? playerAllTimeRank : playerSeasonRank;
  const activeMyTopRow = isAllTimeMode ? myAllTimeRow : myTopRow;
  const activeTotalPlayers = isAllTimeMode ? totalAllTimePlayers : totalLivePlayers;

  const localClanRows = getSyndicateLeaderboard(state, nowMs, seasonPoints);
  const rawClanRows: ClanRankRow[] =
    liveClans && liveClans.length > 0
      ? liveClans.map((c) => ({
          id: `clan_${c.tag}`,
          tag: c.tag,
          icon: c.icon,
          ruName: c.name,
          enName: c.name,
          members: c.members,
          onlineCount: c.onlineCount,
          totalPoints: Math.max(0, Math.round(c.totalPoints || 0)),
          isPlayerSyndicate: state.customSyndicate?.tag === c.tag,
        }))
      : liveClans === null || liveClans === undefined
        ? localClanRows.map((c) => ({
            id: c.id,
            tag: c.tag,
            icon: c.icon,
            ruName: c.ruName,
            enName: c.enName,
            members: c.members,
            onlineCount: c.isPlayerSyndicate ? 1 : 0,
            totalPoints: c.totalPoints,
            isPlayerSyndicate: c.isPlayerSyndicate,
          }))
        : [];

  const seasonClanRows = [...rawClanRows].sort(
    (a, b) => b.totalPoints - a.totalPoints || b.members - a.members
  );
  const playerClanSeasonRank = seasonClanRows.findIndex((c) => c.isPlayerSyndicate) + 1;
  const myClanRow = seasonClanRows.find((c) => c.isPlayerSyndicate) ?? null;

  const getRankTone = (rank: number) => {
    if (rank === 1) return 'text-amber-300';
    if (rank === 2) return 'text-slate-200';
    if (rank === 3) return 'text-orange-300';
    if (rank <= 10) return 'text-emerald-300';
    return 'text-slate-400';
  };

  const getRankBadgeStyle = (rank: number) => {
    if (rank === 1) return 'bg-amber-400/20 border-amber-300/60 text-amber-200';
    if (rank === 2) return 'bg-slate-400/15 border-slate-300/45 text-slate-100';
    if (rank === 3) return 'bg-orange-500/15 border-orange-400/50 text-orange-200';
    if (rank <= 10) return 'bg-emerald-500/10 border-emerald-400/35 text-emerald-300';
    return 'bg-slate-900 border-slate-800 text-slate-400';
  };

  const renderPlayerRow = (r: TopRow, rank: number, allTime = false) => {
    const cos = getCosmeticDef(r.cosmeticId);
    const canInspect = Boolean(onInspectPlayer && (r.isPlayer || /^\d+$/.test(r.id)));
    const hiddenSelf = r.isPlayer && state.profileHidden;
    const displayName = hiddenSelf
      ? isEn
        ? 'Hidden Trader'
        : 'Скрытый трейдер'
      : r.nick;

    return (
      <button
        key={r.id}
        type="button"
        disabled={!canInspect}
        onClick={() =>
          onInspectPlayer?.({
            id: r.id,
            nick: r.nick,
            avatar: r.avatar,
            isPlayer: r.isPlayer,
            ...(r.tag ? { tag: r.tag } : {}),
            ...(typeof r.isOnline === 'boolean' ? { isOnline: r.isOnline } : {}),
          })
        }
        className={`w-full text-left flex items-center justify-between gap-2.5 px-3 py-2.5 transition ${
          r.isPlayer
            ? 'bg-emerald-500/12 hover:bg-emerald-500/16'
            : 'hover:bg-slate-900/60 active:bg-slate-900/80'
        } disabled:cursor-default`}
      >
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <span
            className={`w-7 text-center text-xs font-extrabold font-mono-num shrink-0 ${getRankTone(rank)}`}
          >
            #{rank}
          </span>

          <span className="relative w-9 h-9 shrink-0">
            <span
              className={`w-9 h-9 rounded-xl bg-slate-900 border overflow-hidden flex items-center justify-center ${
                hiddenSelf ? 'border-slate-700' : cos.ringClass
              }`}
            >
              <AvatarDisplay
                avatar={hiddenSelf ? '🕵️' : r.avatar}
                emojiClassName="text-base"
              />
            </span>
            {r.isOnline && !hiddenSelf && (
              <span
                title={isEn ? 'Online' : 'Онлайн'}
                className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-400 ring-2 ring-[#070a12]"
              />
            )}
          </span>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 min-w-0">
              <span
                className={`text-xs font-bold truncate leading-tight ${getNameStyleClass(
                  hiddenSelf ? undefined : r.isPlayer ? state.equippedNameStyleId : r.nameStyleId
                )}`}
              >
                {displayName}
              </span>
              {!hiddenSelf && r.tag && (
                <span className="text-[10px] text-sky-300/90 font-mono-num font-bold shrink-0">
                  [{r.tag}]
                </span>
              )}
            </div>
            {hiddenSelf && (
              <div className="inline-flex items-center gap-1 text-[10px] text-slate-400 mt-0.5">
                <EyeOff className="w-3 h-3 shrink-0" />
                <span>{isEn ? 'Hidden' : 'Скрыто'}</span>
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <div className="text-right font-mono-num">
            {allTime ? (
              <div className="text-xs font-extrabold text-amber-300 whitespace-nowrap">
                {formatUsd(r.netWorth ?? 0, 0)}
              </div>
            ) : (
              <>
                <div className="text-xs font-extrabold text-emerald-400 whitespace-nowrap">
                  {r.points.toLocaleString('en-US')}{' '}
                  <span className="text-[10px] font-semibold text-emerald-300/75">pts</span>
                </div>
                {typeof r.roiPct === 'number' && r.roiPct !== 0 && (
                  <div
                    className={`text-[10px] font-semibold whitespace-nowrap ${
                      r.roiPct >= 0 ? 'text-sky-300/90' : 'text-rose-400'
                    }`}
                  >
                    {r.roiPct >= 0 ? '+' : ''}
                    {r.roiPct}%
                  </div>
                )}
              </>
            )}
          </div>
          {canInspect && <ChevronRight className="w-3.5 h-3.5 text-slate-600 shrink-0" />}
        </div>
      </button>
    );
  };

  const renderClanRow = (syn: ClanRankRow, rank: number) => (
    <div
      key={syn.id}
      className={`flex items-center justify-between gap-2.5 px-3 py-2.5 ${
        syn.isPlayerSyndicate ? 'bg-sky-500/12' : ''
      }`}
    >
      <div className="flex items-center gap-2.5 min-w-0 flex-1">
        <span
          className={`w-7 text-center text-xs font-extrabold font-mono-num shrink-0 ${getRankTone(rank)}`}
        >
          #{rank}
        </span>

        <span className="w-9 h-9 rounded-xl bg-slate-900 border border-slate-700/80 flex items-center justify-center text-lg shrink-0">
          {syn.icon}
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-xs font-bold text-white truncate leading-tight">
              {isEn ? syn.enName : syn.ruName}
            </span>
            <span className="text-[10px] text-sky-300 font-mono-num font-bold shrink-0">
              [{syn.tag}]
            </span>
          </div>
          <div className="text-[10px] font-mono-num text-slate-500 mt-0.5">
            {syn.members} {isEn ? 'mbr' : 'уч.'}
            {syn.onlineCount > 0 ? ` | ${syn.onlineCount} online` : ''}
          </div>
        </div>
      </div>

      <div className="text-right font-mono-num shrink-0">
        <div className="text-xs font-extrabold text-sky-300 whitespace-nowrap">
          {syn.totalPoints.toLocaleString('en-US')}{' '}
          <span className="text-[10px] font-semibold text-sky-300/75">pts</span>
        </div>
      </div>
    </div>
  );

  const playerPodium =
    activePlayerRows.length >= 3 ? [activePlayerRows[1], activePlayerRows[0], activePlayerRows[2]] : [];
  const clanPodium = seasonClanRows.length >= 3 ? [seasonClanRows[1], seasonClanRows[0], seasonClanRows[2]] : [];

  const visiblePlayers =
    activePlayerRows.length >= 3
      ? showFullPlayers
        ? activePlayerRows.slice(3)
        : activePlayerRows.slice(3, 10)
      : activePlayerRows;

  const visibleClans =
    seasonClanRows.length >= 3
      ? showFullClans
        ? seasonClanRows.slice(3)
        : seasonClanRows.slice(3, 10)
      : seasonClanRows;

  return (
    <div className="screen-enter space-y-3">
      {/* 3-Tab Underline Navigation: Рейтинг, Сезон, Медали */}
      <div
        className="grid grid-cols-3 border-b border-slate-800/90 bg-[#0a0f1c]/70 rounded-t-xl"
        data-tour="social-tabs"
      >
        <button
          type="button"
          onClick={() => onSetSubtab('top')}
          className={`relative min-h-[42px] px-2 rounded-t-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition whitespace-nowrap ${
            state.socialSubtab === 'top'
              ? 'text-white bg-white/[0.055] after:absolute after:inset-x-2.5 after:bottom-0 after:h-[2.5px] after:rounded-full after:bg-amber-400'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Trophy className={`w-3.5 h-3.5 shrink-0 ${state.socialSubtab === 'top' ? 'text-amber-400' : ''}`} />
          <span>{t.topTab}</span>
        </button>

        <button
          type="button"
          onClick={() => onSetSubtab('season')}
          className={`relative min-h-[42px] px-2 rounded-t-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition whitespace-nowrap ${
            state.socialSubtab === 'season'
              ? 'text-white bg-white/[0.055] after:absolute after:inset-x-2.5 after:bottom-0 after:h-[2.5px] after:rounded-full after:bg-sky-400'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Award className={`w-3.5 h-3.5 shrink-0 ${state.socialSubtab === 'season' ? 'text-sky-400' : ''}`} />
          <span>{t.seasonTab}</span>
        </button>

        <button
          type="button"
          onClick={() => onSetSubtab('medals')}
          className={`relative min-h-[42px] px-2 rounded-t-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition whitespace-nowrap ${
            state.socialSubtab === 'medals'
              ? 'text-white bg-white/[0.055] after:absolute after:inset-x-2.5 after:bottom-0 after:h-[2.5px] after:rounded-full after:bg-emerald-400'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Medal className={`w-3.5 h-3.5 shrink-0 ${state.socialSubtab === 'medals' ? 'text-emerald-400' : ''}`} />
          <span>{t.medalsTab}</span>
        </button>
      </div>

      {/* SUBTAB 1: UNIFIED SEASONAL RANKINGS (PLAYERS & CLANS) */}
      {state.socialSubtab === 'top' && (
        <div
          data-tour="social-content"
          className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3.5 space-y-3.5"
        >
          {/* Header + Season Context */}
          <div className="-mx-3.5 -mt-3.5 px-3.5 py-2.5 bg-amber-500/[0.06] border-b border-amber-400/20 rounded-t-2xl flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-6 h-6 rounded-lg bg-amber-500/15 border border-amber-400/30 text-amber-300 flex items-center justify-center shrink-0">
                <Trophy className="w-3.5 h-3.5" />
              </span>
              <span className="font-bold text-[13px] text-amber-200 tracking-tight truncate">
                {topBoardMode === 'players'
                  ? isEn
                    ? 'Season Players'
                    : 'Топ сезона'
                  : topBoardMode === 'all_time'
                    ? isEn
                      ? 'All-Time Top'
                      : 'Общий рейтинг'
                    : isEn
                      ? 'Season Clans'
                      : 'Топ кланов'}
              </span>
            </div>
            <span className="text-[11px] text-amber-300 font-bold font-mono-num flex items-center gap-1 shrink-0 whitespace-nowrap">
              <Clock className="w-3 h-3" />
              {topBoardMode === 'all_time'
                ? isEn
                  ? `All Seasons | ${activeTotalPlayers}`
                  : `Все сезоны | ${activeTotalPlayers}`
                : isEn
                  ? `Season #${seasonClock.seasonNumber} | ${seasonCountdownLabel}`
                  : `Сезон #${seasonClock.seasonNumber} | ${seasonCountdownLabel}`}
            </span>
          </div>

          {/* Season / All-Time / Clans Recessed Filter Tray */}
          <div className="grid grid-cols-3 gap-0.5 p-0.5 rounded-lg bg-[#070a12] ring-1 ring-slate-800/80">
            <button
              type="button"
              onClick={() => {
                setTopBoardMode('players');
                setShowFullPlayers(false);
              }}
              className={`min-h-[34px] px-1.5 rounded-md text-[11px] flex items-center justify-center gap-1 transition whitespace-nowrap ${
                topBoardMode === 'players'
                  ? 'bg-amber-500/20 text-amber-50 font-bold ring-1 ring-amber-400/60 shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]'
                  : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/50 font-semibold'
              }`}
            >
              <Crown className={`w-3.5 h-3.5 shrink-0 ${topBoardMode === 'players' ? 'text-amber-300' : ''}`} />
              <span>{isEn ? 'Season' : 'Сезон'}</span>
              {playerSeasonRank > 0 && (
                <span className={`text-[10px] font-mono-num px-1 py-0.5 rounded font-bold ${topBoardMode === 'players' ? 'bg-amber-400/20 text-amber-100' : 'bg-black/30 text-amber-200/80'}`}>
                  #{playerSeasonRank}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                setTopBoardMode('all_time');
                setShowFullPlayers(false);
              }}
              className={`min-h-[34px] px-1.5 rounded-md text-[11px] flex items-center justify-center gap-1 transition whitespace-nowrap ${
                topBoardMode === 'all_time'
                  ? 'bg-emerald-500/20 text-emerald-50 font-bold ring-1 ring-emerald-400/60 shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]'
                  : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/50 font-semibold'
              }`}
            >
              <Trophy className={`w-3.5 h-3.5 shrink-0 ${topBoardMode === 'all_time' ? 'text-emerald-300' : ''}`} />
              <span>{isEn ? 'All-Time' : 'Общий'}</span>
              {playerAllTimeRank > 0 && (
                <span className={`text-[10px] font-mono-num px-1 py-0.5 rounded font-bold ${topBoardMode === 'all_time' ? 'bg-emerald-400/20 text-emerald-100' : 'bg-black/30 text-emerald-200/80'}`}>
                  #{playerAllTimeRank}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setTopBoardMode('clans')}
              className={`min-h-[34px] px-1.5 rounded-md text-[11px] flex items-center justify-center gap-1 transition whitespace-nowrap ${
                topBoardMode === 'clans'
                  ? 'bg-sky-500/20 text-sky-50 font-bold ring-1 ring-sky-400/60 shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]'
                  : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/50 font-semibold'
              }`}
            >
              <Users className={`w-3.5 h-3.5 shrink-0 ${topBoardMode === 'clans' ? 'text-sky-300' : ''}`} />
              <span>{isEn ? 'Clans' : 'Кланы'}</span>
              {playerClanSeasonRank > 0 && (
                <span className={`text-[10px] font-mono-num px-1 py-0.5 rounded font-bold ${topBoardMode === 'clans' ? 'bg-sky-400/20 text-sky-100' : 'bg-black/30 text-sky-200/80'}`}>
                  #{playerClanSeasonRank}
                </span>
              )}
            </button>
          </div>

          {topBoardMode === 'players' || topBoardMode === 'all_time' ? (
            loadingLiveTop && !usingLiveTop && !usingLiveAllTime ? (
              <div className="space-y-3 pt-1" aria-busy="true" aria-label={isEn ? 'Loading leaderboard' : 'Загрузка рейтинга'}>
                <div className="grid grid-cols-3 gap-2 items-end">
                  <div className="h-[132px] rounded-2xl border border-slate-800/80 skeleton-shimmer" />
                  <div className="h-[148px] rounded-2xl border border-amber-500/25 skeleton-shimmer" />
                  <div className="h-[132px] rounded-2xl border border-slate-800/80 skeleton-shimmer" />
                </div>
                <div className="space-y-2">
                  {[0, 1, 2, 3, 4].map((idx) => (
                    <div
                      key={idx}
                      className="h-12 rounded-xl border border-slate-800/75 skeleton-shimmer"
                    />
                  ))}
                </div>
              </div>
            ) : (
            <>
              {/* Top-3 Visual Podium */}
              {playerPodium.length === 3 && (
                <div className="grid grid-cols-3 gap-2 items-end pt-1">
                  {playerPodium.map((r, slotIdx) => {
                    const rank = slotIdx === 0 ? 2 : slotIdx === 1 ? 1 : 3;
                    const cos = getCosmeticDef(r.cosmeticId);
                    const hiddenSelf = r.isPlayer && state.profileHidden;
                    const canInspect = Boolean(onInspectPlayer && (r.isPlayer || /^\d+$/.test(r.id)));
                    const podiumStyle =
                      rank === 1
                        ? 'bg-gradient-to-b from-amber-500/18 via-amber-950/20 to-[#070a12] border-amber-400/50 pt-3 pb-2.5'
                        : rank === 2
                          ? 'bg-gradient-to-b from-slate-400/12 to-[#070a12] border-slate-500/40 pt-2.5 pb-2'
                          : 'bg-gradient-to-b from-orange-500/12 to-[#070a12] border-orange-400/40 pt-2.5 pb-2';
                    const medalIcon = rank === 1 ? '🥇' : rank === 2 ? '🥈' : '🥉';

                    return (
                      <button
                        key={r.id}
                        type="button"
                        disabled={!canInspect}
                        onClick={() =>
                          onInspectPlayer?.({
                            id: r.id,
                            nick: r.nick,
                            avatar: r.avatar,
                            isPlayer: r.isPlayer,
                            ...(r.tag ? { tag: r.tag } : {}),
                            ...(typeof r.isOnline === 'boolean' ? { isOnline: r.isOnline } : {}),
                          })
                        }
                        className={`rounded-2xl border px-2 flex flex-col items-center text-center transition active:scale-[0.98] disabled:cursor-default min-w-0 ${podiumStyle} ${
                          r.isPlayer ? 'ring-1 ring-emerald-400/60' : ''
                        }`}
                      >
                        <div className="text-xs font-extrabold leading-none mb-1.5">
                          {medalIcon}{' '}
                          <span className={`font-mono-num ${getRankTone(rank)}`}>#{rank}</span>
                        </div>
                        <span className="relative">
                          <span
                            className={`${
                              rank === 1 ? 'w-12 h-12' : 'w-10 h-10'
                            } rounded-xl bg-slate-900 border overflow-hidden flex items-center justify-center ${
                              hiddenSelf ? 'border-slate-700' : cos.ringClass
                            }`}
                          >
                            <AvatarDisplay
                              avatar={hiddenSelf ? '🕵️' : r.avatar}
                              emojiClassName={rank === 1 ? 'text-xl' : 'text-lg'}
                            />
                          </span>
                          {r.isOnline && !hiddenSelf && (
                            <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-400 ring-2 ring-[#070a12]" />
                          )}
                        </span>
                        <div className="w-full mt-2 min-w-0">
                          <div
                            className={`text-[11px] font-bold truncate max-w-full ${getNameStyleClass(
                              hiddenSelf ? undefined : r.isPlayer ? state.equippedNameStyleId : r.nameStyleId
                            )}`}
                          >
                            {hiddenSelf ? (isEn ? 'Hidden' : 'Скрыт') : r.nick}
                          </div>
                          <div className="text-[10px] font-mono-num text-slate-400 truncate h-3.5">
                            {!hiddenSelf && r.tag ? `[${r.tag}]` : r.isPlayer ? (isEn ? 'You' : 'Вы') : '\u00A0'}
                          </div>
                        </div>
                        <div
                          className={`mt-1 text-[11px] font-extrabold font-mono-num whitespace-nowrap ${
                            isAllTimeMode ? 'text-amber-300' : 'text-emerald-400'
                          }`}
                        >
                          {isAllTimeMode
                            ? formatUsd(r.netWorth ?? 0, 0)
                            : `${r.points.toLocaleString('en-US')} pts`}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Remaining Players List (single clean list without stacked box clutter) */}
              {visiblePlayers.length > 0 && (
                <div className="rounded-2xl bg-[#070a12] border border-slate-800/80 divide-y divide-slate-800/60 overflow-hidden">
                  {visiblePlayers.map((r, i) =>
                    renderPlayerRow(r, activePlayerRows.length >= 3 ? i + 4 : i + 1, isAllTimeMode)
                  )}
                </div>
              )}

              {/* Pinned Own Row if outside visible slice */}
              {activeMyTopRow &&
                ((!showFullPlayers && activePlayerRank > 10) ||
                  (showFullPlayers && activePlayerRank > activePlayerRows.length)) && (
                  <div className="rounded-2xl bg-[#070a12] border border-emerald-500/40 overflow-hidden">
                    {renderPlayerRow(activeMyTopRow, activePlayerRank, isAllTimeMode)}
                  </div>
                )}

              {activePlayerRows.length > 10 && (
                <button
                  type="button"
                  onClick={() => setShowFullPlayers((v) => !v)}
                  className="w-full min-h-[38px] rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-bold text-slate-300 transition"
                >
                  {showFullPlayers
                    ? isEn
                      ? 'Show Top-10 Only'
                      : 'Свернуть до Топ-10'
                    : activeTotalPlayers > activePlayerRows.length
                      ? isEn
                        ? `Show Top-${activePlayerRows.length} (of ${activeTotalPlayers})`
                        : `Показать всех (${activePlayerRows.length} из ${activeTotalPlayers})`
                      : isEn
                        ? `Show All Players (${activePlayerRows.length})`
                        : `Показать всех игроков (${activePlayerRows.length})`}
                </button>
              )}
            </>
            )
          ) : (
            <>
              {seasonClanRows.length === 0 ? (
                <div className="rounded-xl bg-[#070a12] border border-slate-800/80 px-4 py-6 text-center space-y-1.5">
                  <div className="w-11 h-11 mx-auto rounded-2xl bg-sky-500/12 border border-sky-400/30 flex items-center justify-center text-sky-300">
                    <Shield className="w-5 h-5" />
                  </div>
                  <div className="text-xs font-bold text-slate-200">
                    {isEn ? 'No clans in this season yet' : 'В этом сезоне кланов пока нет'}
                  </div>
                  <p className="text-[11px] text-slate-400">
                    {isEn
                      ? 'Found or join a clan in the Clans tab to compete for Top-10 clan rewards.'
                      : 'Создай свой клан или вступи в существующий во вкладке «Кланы», чтобы бороться за награды Топ-10.'}
                  </p>
                </div>
              ) : (
                <>
                  {/* Top-3 Clan Podium */}
                  {clanPodium.length === 3 && (
                    <div className="grid grid-cols-3 gap-2 items-end pt-1">
                      {clanPodium.map((syn, slotIdx) => {
                        const rank = slotIdx === 0 ? 2 : slotIdx === 1 ? 1 : 3;
                        const podiumStyle =
                          rank === 1
                            ? 'bg-gradient-to-b from-sky-500/18 via-indigo-950/25 to-[#070a12] border-sky-400/50 pt-3 pb-2.5'
                            : rank === 2
                              ? 'bg-gradient-to-b from-slate-400/12 to-[#070a12] border-slate-500/40 pt-2.5 pb-2'
                              : 'bg-gradient-to-b from-orange-500/12 to-[#070a12] border-orange-400/40 pt-2.5 pb-2';
                        const medalIcon = rank === 1 ? '🥇' : rank === 2 ? '🥈' : '🥉';

                        return (
                          <div
                            key={syn.id}
                            className={`rounded-2xl border px-2 flex flex-col items-center text-center min-w-0 ${podiumStyle} ${
                              syn.isPlayerSyndicate ? 'ring-1 ring-sky-400/70' : ''
                            }`}
                          >
                            <div className="text-xs font-extrabold leading-none mb-1.5">
                              {medalIcon}{' '}
                              <span className={`font-mono-num ${getRankTone(rank)}`}>#{rank}</span>
                            </div>
                            <span
                              className={`${
                                rank === 1 ? 'w-12 h-12 text-2xl' : 'w-10 h-10 text-xl'
                              } rounded-xl bg-slate-900 border border-slate-700/80 flex items-center justify-center`}
                            >
                              {syn.icon}
                            </span>
                            <div className="w-full mt-2 min-w-0">
                              <div className="text-[11px] font-bold text-white truncate">
                                {isEn ? syn.enName : syn.ruName}
                              </div>
                              <div className="text-[10px] font-mono-num text-sky-300 truncate">
                                [{syn.tag}] | {syn.members} {isEn ? 'mbr' : 'уч.'}
                              </div>
                            </div>
                            <div className="mt-1 text-[11px] font-extrabold font-mono-num text-sky-300 whitespace-nowrap">
                              {syn.totalPoints.toLocaleString('en-US')} pts
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Remaining Clans List */}
                  {visibleClans.length > 0 && (
                    <div className="rounded-2xl bg-[#070a12] border border-slate-800/80 divide-y divide-slate-800/60 overflow-hidden">
                      {visibleClans.map((syn, i) =>
                        renderClanRow(syn, seasonClanRows.length >= 3 ? i + 4 : i + 1)
                      )}
                    </div>
                  )}

                  {!showFullClans && playerClanSeasonRank > 10 && myClanRow && (
                    <div className="rounded-2xl bg-[#070a12] border border-sky-500/40 overflow-hidden">
                      {renderClanRow(myClanRow, playerClanSeasonRank)}
                    </div>
                  )}

                  {seasonClanRows.length > 10 && (
                    <button
                      type="button"
                      onClick={() => setShowFullClans((v) => !v)}
                      className="w-full min-h-[38px] rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-bold text-slate-300 transition"
                    >
                      {showFullClans
                        ? isEn
                          ? 'Show Top-10 Only'
                          : 'Свернуть до Топ-10'
                        : isEn
                          ? `Show All Clans (${seasonClanRows.length})`
                          : `Показать все кланы (${seasonClanRows.length})`}
                    </button>
                  )}
                </>
              )}
            </>
          )}

          {/* Sticky "My Rank" motivation strip with gap to next bracket */}
          {(topBoardMode === 'players' || topBoardMode === 'all_time') && activePlayerRank > 0 && (() => {
            const myVal = isAllTimeMode
              ? Math.round(activeMyTopRow?.netWorth ?? playerNetWorth)
              : Math.round(activeMyTopRow?.points ?? seasonPoints);
            const targetIdx =
              activePlayerRank > 10 ? 9 : activePlayerRank > 3 ? 2 : activePlayerRank > 1 ? 0 : -1;
            const targetRow = targetIdx >= 0 ? activePlayerRows[targetIdx] : null;
            const targetRankLabel =
              targetIdx === 9
                ? isEn ? 'Top-10' : 'Топ-10'
                : targetIdx === 2
                  ? isEn ? 'Top-3' : 'Топ-3'
                  : '#1';
            const targetVal = targetRow
              ? Math.round(isAllTimeMode ? targetRow.netWorth ?? 0 : targetRow.points)
              : 0;
            const gap = targetRow ? Math.max(1, targetVal - myVal) : 0;

            return (
              <div className="sticky bottom-[calc(64px+env(safe-area-inset-bottom))] lg:bottom-2 z-20 rounded-2xl bg-[#0d1424]/95 backdrop-blur-md border border-emerald-500/45 shadow-[0_8px_24px_rgba(0,0,0,0.45)] px-3 py-2 flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`px-2 py-0.5 rounded-lg border text-[11px] font-black font-mono-num shrink-0 ${getRankBadgeStyle(
                      activePlayerRank
                    )}`}
                  >
                    #{activePlayerRank}
                  </span>
                  <div className="min-w-0">
                    <div className="text-[11px] font-extrabold text-white truncate">
                      {isEn ? 'Your rank' : 'Твоё место'}
                      <span className="text-slate-400 font-mono-num font-semibold ml-1">
                        / {activeTotalPlayers}
                      </span>
                    </div>
                    <div className="text-[10.5px] font-mono-num font-bold text-emerald-300 truncate">
                      {isAllTimeMode
                        ? formatUsd(myVal, 0)
                        : `${myVal.toLocaleString('en-US')} pts`}
                    </div>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  {activePlayerRank === 1 ? (
                    <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-400/15 border border-amber-400/45 text-amber-200 text-[10.5px] font-black">
                      🏆 {isEn ? 'Leader!' : 'Ты #1!'}
                    </span>
                  ) : targetRow ? (
                    <div className="font-mono-num">
                      <div className="text-[9.5px] text-slate-400 leading-tight">
                        {isEn ? `To ${targetRankLabel}` : `До ${targetRankLabel}`}
                      </div>
                      <div className="text-[11px] font-extrabold text-amber-300 leading-tight">
                        +{isAllTimeMode ? formatUsd(gap, 0) : `${gap.toLocaleString('en-US')} pts`}
                      </div>
                    </div>
                  ) : null}
                </div>
              </div>
            );
          })()}

          {topBoardMode === 'clans' && playerClanSeasonRank > 0 && myClanRow && (() => {
            const targetIdx =
              playerClanSeasonRank > 10 ? 9 : playerClanSeasonRank > 3 ? 2 : playerClanSeasonRank > 1 ? 0 : -1;
            const targetClan = targetIdx >= 0 ? seasonClanRows[targetIdx] : null;
            const targetRankLabel =
              targetIdx === 9
                ? isEn ? 'Top-10' : 'Топ-10'
                : targetIdx === 2
                  ? isEn ? 'Top-3' : 'Топ-3'
                  : '#1';
            const gap = targetClan ? Math.max(1, targetClan.totalPoints - myClanRow.totalPoints) : 0;

            return (
              <div className="sticky bottom-[calc(64px+env(safe-area-inset-bottom))] lg:bottom-2 z-20 rounded-2xl bg-[#0d1424]/95 backdrop-blur-md border border-sky-500/45 shadow-[0_8px_24px_rgba(0,0,0,0.45)] px-3 py-2 flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`px-2 py-0.5 rounded-lg border text-[11px] font-black font-mono-num shrink-0 ${getRankBadgeStyle(
                      playerClanSeasonRank
                    )}`}
                  >
                    #{playerClanSeasonRank}
                  </span>
                  <div className="min-w-0">
                    <div className="text-[11px] font-extrabold text-white truncate">
                      [{myClanRow.tag}] {isEn ? myClanRow.enName : myClanRow.ruName}
                    </div>
                    <div className="text-[10.5px] font-mono-num font-bold text-sky-300 truncate">
                      {myClanRow.totalPoints.toLocaleString('en-US')} pts
                    </div>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  {playerClanSeasonRank === 1 ? (
                    <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-400/15 border border-amber-400/45 text-amber-200 text-[10.5px] font-black">
                      🏆 {isEn ? '#1 Clan!' : 'Клан #1!'}
                    </span>
                  ) : targetClan ? (
                    <div className="font-mono-num">
                      <div className="text-[9.5px] text-slate-400 leading-tight">
                        {isEn ? `To ${targetRankLabel}` : `До ${targetRankLabel}`}
                      </div>
                      <div className="text-[11px] font-extrabold text-amber-300 leading-tight">
                        +{gap.toLocaleString('en-US')} pts
                      </div>
                    </div>
                  ) : null}
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {/* SUBTAB 2: CLEAN SEASON HUB & TOP-10 REWARDS */}
      {state.socialSubtab === 'season' && (
        <SocialSeasonView
          state={state}
          isEn={isEn}
          seasonClock={seasonClock}
          seasonPoints={seasonPoints}
          league={league}
          playerSeasonRank={playerSeasonRank}
          passProActive={passProActive}
          rewardBoardMode={rewardBoardMode}
          setRewardBoardMode={setRewardBoardMode}
          setTopBoardMode={setTopBoardMode}
          onSetSubtab={onSetSubtab}
          onOpenSeasonPass={onOpenSeasonPass}
          openTierPreview={openTierPreview}
          getRankTone={getRankTone}
        />
      )}

      {/* SUBTAB 3: MEDALS & COSMETICS */}
      {state.socialSubtab === 'medals' && (
        <SocialMedalsView
          state={state}
          isEn={isEn}
          playerNetWorth={playerNetWorth}
          unlockedAchCount={unlockedAchCount}
          showAchievements={showAchievements}
          setShowAchievements={setShowAchievements}
          onEquipCosmetic={onEquipCosmetic}
          onPreviewCosmetic={(cosmeticId) => setPreviewModal({ kind: 'cosmetic', cosmeticId })}
        />
      )}

      {/* EXCLUSIVE REWARD VISUAL PREVIEW MODAL */}
      {previewModal && (
        <SocialRewardPreviewModal
          state={state}
          isEn={isEn}
          playerName={playerName}
          playerInClan={playerInClan}
          playerClanTag={playerSyndicate.tag}
          seasonClock={seasonClock}
          previewModal={previewModal}
          setPreviewModal={setPreviewModal}
          onEquipCosmetic={onEquipCosmetic}
          onEquipMessageFrame={onEquipMessageFrame}
          getTierMedalTitle={getTierMedalTitle}
        />
      )}
    </div>
  );
};

export const SocialPanel = React.memo(SocialPanelInner, (prev, next) => {
  if (
    prev.playerName !== next.playerName ||
    prev.liveTop !== next.liveTop ||
    prev.liveTopMeta !== next.liveTopMeta ||
    prev.liveAllTimeTop !== next.liveAllTimeTop ||
    prev.liveAllTimeTopMeta !== next.liveAllTimeTopMeta ||
    prev.liveClans !== next.liveClans ||
    prev.loadingLiveTop !== next.loadingLiveTop
  ) {
    return false;
  }
  const a = prev.state;
  const b = next.state;
  return (
    a.lang === b.lang &&
    a.socialSubtab === b.socialSubtab &&
    a.balance === b.balance &&
    a.holdings === b.holdings &&
    a.day === b.day &&
    a.activeSeasonNumber === b.activeSeasonNumber &&
    a.seasonBonusPoints === b.seasonBonusPoints &&
    a.seasonStartNetWorth === b.seasonStartNetWorth &&
    a.seasonPeakPoints === b.seasonPeakPoints &&
    a.seasonP2pProfit === b.seasonP2pProfit &&
    a.seasonMedals === b.seasonMedals &&
    a.seasonPassClaimedFree === b.seasonPassClaimedFree &&
    a.seasonPassClaimedPro === b.seasonPassClaimedPro &&
    a.unlockedCosmetics === b.unlockedCosmetics &&
    a.equippedCosmeticId === b.equippedCosmeticId &&
    a.equippedMessageFrameId === b.equippedMessageFrameId &&
    a.equippedNameStyleId === b.equippedNameStyleId &&
    a.syndicateId === b.syndicateId &&
    a.customSyndicate === b.customSyndicate &&
    a.stats === b.stats &&
    a.donate === b.donate
  );
});
