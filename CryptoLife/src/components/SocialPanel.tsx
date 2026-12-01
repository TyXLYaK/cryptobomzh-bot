import React, { useState } from 'react';
import {
  Trophy,
  Award,
  Share2,
  Medal,
  Check,
  Lock,
  ChevronDown,
  ChevronRight,
  Users,
  EyeOff,
} from 'lucide-react';
import {
  ACHIEVEMENTS,
  CAREER_TIERS,
  COSMETICS,
  I18N,
  LEAGUES,
} from '../data/gameData';
import type { Coin, GameState, SocialSubtab } from '../types/game';
import {
  formatUsd,
  getCareerProgress,
  getCosmeticDef,
  getLeagueProgress,
  getNetWorth,
  getSeasonClockState,
  getSeasonLeaderboard,
  getSeasonPoints,
  getSyndicateLeaderboard,
} from '../utils/gameEngine';
import type { LeaderRow, RemoteClan } from '../utils/api';
import { AvatarDisplay } from './AvatarDisplay';

interface SocialPanelProps {
  state: GameState;
  coins: Coin[];
  playerName: string;
  nowMs: number;
  liveTop?: LeaderRow[] | null;
  liveClans?: RemoteClan[] | null;
  onSetSubtab: (tab: SocialSubtab) => void;
  onShare: () => void;
  onEquipCosmetic: (cosmeticId: string) => void;
  onInspectPlayer?: (player: { id: string; nick: string; avatar: string; isPlayer: boolean }) => void;
}

type TopRow = {
  id: string;
  nick: string;
  tag: string;
  avatar: string;
  points: number;
  isPlayer: boolean;
  isOnline?: boolean;
  cosmeticId?: string;
  roiPct?: number;
};

export const SocialPanel: React.FC<SocialPanelProps> = ({
  state,
  coins,
  playerName,
  nowMs,
  liveTop,
  liveClans,
  onSetSubtab,
  onShare,
  onEquipCosmetic,
  onInspectPlayer,
}) => {
  const t = I18N[state.lang];
  const [showAchievements, setShowAchievements] = useState(false);
  const [showFullLeaderboard, setShowFullLeaderboard] = useState(false);

  const unlockedAchCount = ACHIEVEMENTS.filter((a) => Boolean(state.upgrades[`ach_${a.id}`])).length;
  const playerNetWorth = getNetWorth(state, coins);
  const career = getCareerProgress(playerNetWorth);

  const seasonClock = getSeasonClockState(nowMs);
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
        isPlayer: r.isPlayer,
        cosmeticId: r.cosmeticId,
        roiPct: r.roiPct,
      }));
  const playerSeasonRank = topRows.findIndex((r) => r.isPlayer) + 1;
  const localClanRows = getSyndicateLeaderboard(state, nowMs);
  const syndicateRows =
    liveClans && liveClans.length > 0
      ? liveClans.map((c) => ({
          id: `clan_${c.tag}`,
          tag: c.tag,
          icon: c.icon,
          ruName: c.name,
          enName: c.name,
          members: c.members,
          onlineCount: c.onlineCount,
          teamPnl: c.teamPnl,
          isPlayerSyndicate: state.customSyndicate?.tag === c.tag,
        }))
      : liveClans === null || liveClans === undefined
        ? localClanRows.map((c) => ({ ...c, onlineCount: c.isPlayerSyndicate ? 1 : 0 }))
        : [];

  return (
    <div className="screen-enter space-y-3">
      {/* Career Milestones Summary */}
      <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[11px] text-slate-400">{t.careerLabel}</div>
            <div className="text-sm font-bold text-white truncate">
              {career.current.icon} {state.lang === 'en' ? career.current.enTitle : career.current.ruTitle}
            </div>
          </div>
          <button
            type="button"
            onClick={onShare}
            className="h-9 px-3 rounded-xl bg-indigo-600/25 hover:bg-indigo-600/35 border border-indigo-400/45 text-indigo-100 text-xs font-bold flex items-center gap-1.5 shrink-0 transition whitespace-nowrap"
          >
            <Share2 className="w-3.5 h-3.5" />
            <span>{t.shareBtn}</span>
          </button>
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between text-[11px] font-mono-num text-slate-400">
            <span>{formatUsd(playerNetWorth, 0)}</span>
            <span>
              {career.next
                ? `${state.lang === 'en' ? career.next.enTitle : career.next.ruTitle} · ${formatUsd(career.next.minNetWorth, 0)}`
                : 'MAX TIER'}
            </span>
          </div>
          <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-amber-400 to-emerald-400 transition-all"
              style={{ width: `${career.progressPct}%` }}
            />
          </div>
        </div>
      </div>

      {/* 3-Tab Segmented Navigation: Топ, Сезон, Медали */}
      <div
        className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-1.5 grid grid-cols-3 gap-1.5"
        data-tour="social-tabs"
      >
        <button
          type="button"
          onClick={() => onSetSubtab('top')}
          className={`min-h-[42px] px-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition whitespace-nowrap ${
            state.socialSubtab === 'top'
              ? 'bg-amber-500/20 border border-amber-400/45 text-amber-200'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Trophy className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">{t.topTab || 'Топ'}</span>
        </button>

        <button
          type="button"
          onClick={() => onSetSubtab('season')}
          className={`min-h-[42px] px-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition whitespace-nowrap ${
            state.socialSubtab === 'season'
              ? 'bg-sky-500/20 border border-sky-400/45 text-sky-200'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Award className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">{t.seasonTab}</span>
        </button>

        <button
          type="button"
          onClick={() => onSetSubtab('medals')}
          className={`min-h-[42px] px-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 font-mono-num transition whitespace-nowrap ${
            state.socialSubtab === 'medals'
              ? 'bg-emerald-500/20 border border-emerald-400/45 text-emerald-200'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Medal className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">{t.medalsTab}</span>
        </button>
      </div>

      {/* SUBTAB 1: LEADERBOARD (TOP PLAYERS & TOP CLANS) */}
      {state.socialSubtab === 'top' && (
        <div className="space-y-3">
          {/* Top Players Leaderboard */}
          <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <div className="font-bold text-sm text-white">{t.topTitle}</div>
                {usingLiveTop && (
                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-emerald-500/20 border border-emerald-400/45 text-emerald-300">
                    LIVE
                  </span>
                )}
              </div>
              <span className="text-[11px] text-slate-400 font-mono-num">
                {state.lang === 'en' ? `Season #${seasonClock.seasonNumber}` : `Сезон #${seasonClock.seasonNumber}`}
              </span>
            </div>
            <div className="space-y-2">
              {(showFullLeaderboard ? topRows : topRows.slice(0, 10)).map((r, idx) => {
                const cos = getCosmeticDef(r.cosmeticId);
                const canInspect = Boolean(onInspectPlayer && (r.isPlayer || /^\d+$/.test(r.id)));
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
                      })
                    }
                    className={`w-full text-left flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 min-h-[52px] border transition ${
                      r.isPlayer
                        ? 'bg-emerald-500/10 border-emerald-500/45 hover:bg-emerald-500/15'
                        : 'bg-[#070a12] border-slate-800/80 hover:border-slate-600/80 active:scale-[0.99]'
                    } disabled:cursor-default`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="text-xs font-bold text-slate-400 w-6 font-mono-num shrink-0">#{idx + 1}</span>
                      <span className="relative w-8 h-8 shrink-0">
                        <span
                          className={`w-8 h-8 rounded-lg bg-slate-900 border overflow-hidden flex items-center justify-center ${
                            r.isPlayer && state.profileHidden ? 'border-slate-700' : cos.ringClass
                          }`}
                        >
                          <AvatarDisplay
                            avatar={r.isPlayer && state.profileHidden ? '🕵️' : r.avatar}
                            emojiClassName="text-base"
                          />
                        </span>
                        {r.isOnline && !(r.isPlayer && state.profileHidden) && (
                          <span
                            title={state.lang === 'en' ? 'Online' : 'Онлайн'}
                            className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-400 ring-2 ring-[#070a12]"
                          />
                        )}
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-white truncate flex items-center gap-1">
                          <span className="truncate">
                            {r.isPlayer && state.profileHidden
                              ? state.lang === 'en'
                                ? 'Hidden Trader'
                                : 'Скрытый трейдер'
                              : r.nick}
                          </span>
                          {r.isPlayer && state.profileHidden ? (
                            <span className="inline-flex items-center gap-0.5 text-[10px] font-medium text-slate-400 shrink-0">
                              <EyeOff className="w-3 h-3" />
                              <span>{state.lang === 'en' ? '(You)' : '(Вы)'}</span>
                            </span>
                          ) : (
                            r.tag && (
                              <span className="text-[10px] font-mono-num text-slate-400 shrink-0">[{r.tag}]</span>
                            )
                          )}
                        </div>
                        {usingLiveTop && !(r.isPlayer && state.profileHidden) && (
                          <div
                            className={`text-[10px] font-medium ${
                              r.isOnline ? 'text-emerald-400' : 'text-slate-500'
                            }`}
                          >
                            {r.isOnline
                              ? state.lang === 'en'
                                ? 'Online'
                                : 'Онлайн'
                              : state.lang === 'en'
                                ? 'Offline'
                                : 'Офлайн'}
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <div className="text-right font-mono-num">
                        <div className="text-xs font-bold text-emerald-400">
                          {r.points.toLocaleString('en-US')} pts
                        </div>
                        {typeof r.roiPct === 'number' && (
                          <div
                            className={`text-[10px] font-semibold ${
                              r.roiPct >= 0 ? 'text-sky-300' : 'text-rose-400'
                            }`}
                          >
                            {r.roiPct >= 0 ? '+' : ''}
                            {r.roiPct}% {t.roiLabel}
                          </div>
                        )}
                      </div>
                      {canInspect && <ChevronRight className="w-3.5 h-3.5 text-slate-500 shrink-0" />}
                    </div>
                  </button>
                );
              })}
            </div>
            {topRows.length > 10 && (
              <button
                type="button"
                onClick={() => setShowFullLeaderboard((v) => !v)}
                className="w-full min-h-[36px] rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-bold text-slate-300 transition"
              >
                {showFullLeaderboard
                  ? (state.lang === 'en' ? 'Show Top 10 Only' : 'Свернуть до Топ-10')
                  : (state.lang === 'en' ? `Show All (${topRows.length})` : `Показать весь рейтинг (${topRows.length})`)}
              </button>
            )}
          </div>

          {/* Top Clans Leaderboard */}
          <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="font-bold text-sm text-white flex items-center gap-1.5">
                <Users className="w-4 h-4 text-sky-400" />
                <span>{state.lang === 'en' ? 'Clan Leaderboard' : 'Рейтинг кланов'}</span>
              </div>
            </div>
            {syndicateRows.length === 0 ? (
              <div className="rounded-xl bg-[#070a12] border border-slate-800/80 px-3 py-4 text-center text-xs text-slate-400">
                {state.lang === 'en'
                  ? 'No player clans have been founded yet. Be the first in the Clans tab!'
                  : 'Кланов пока нет — станьте первыми во вкладке «Кланы»!'}
              </div>
            ) : (
              <div className="space-y-2">
                {syndicateRows.slice(0, 5).map((syn, idx) => (
                  <div
                    key={syn.id}
                    className={`flex items-center justify-between rounded-xl px-3 py-2 border ${
                      syn.isPlayerSyndicate
                        ? 'bg-sky-500/10 border-sky-400/45'
                        : 'bg-[#070a12] border-slate-800/80'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="text-xs font-bold text-slate-400 w-5 font-mono-num">#{idx + 1}</span>
                      <span className="text-base shrink-0">{syn.icon}</span>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-white truncate">
                          [{syn.tag}] {state.lang === 'en' ? syn.enName : syn.ruName}
                        </div>
                        <div className="text-[10px] text-slate-400 font-mono-num">
                          {syn.members} {state.lang === 'en' ? 'members' : 'уч.'}
                          {syn.onlineCount > 0
                            ? ` · ${syn.onlineCount} ${state.lang === 'en' ? 'online' : 'онлайн'}`
                            : ''}
                        </div>
                      </div>
                    </div>
                    <span
                      className={`text-xs font-bold font-mono-num shrink-0 ${
                        syn.teamPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {syn.teamPnl >= 0 ? '+' : ''}
                      {formatUsd(syn.teamPnl, 0)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUBTAB 2: SEASON & LEAGUES */}
      {state.socialSubtab === 'season' && (
        <div className="space-y-3">
          <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3.5 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[11px] text-amber-300 font-semibold font-mono-num">
                  {state.lang === 'en'
                    ? `Season #${seasonClock.seasonNumber} · ${seasonClock.daysLeft}d ${seasonClock.hoursLeft}h left`
                    : `Сезон #${seasonClock.seasonNumber} · осталось ${seasonClock.daysLeft}д ${seasonClock.hoursLeft}ч`}
                </div>
                <div className="text-sm font-bold text-white mt-0.5">
                  {league.current.icon} {state.lang === 'en' ? league.current.enTitle : league.current.ruTitle}
                </div>
              </div>
              <div className="text-right font-mono-num shrink-0">
                <div className="text-[11px] text-slate-400">{t.seasonPointsLabel}</div>
                <div className="text-sm font-extrabold text-emerald-400">
                  {seasonPoints.toLocaleString('en-US')}
                </div>
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] font-mono-num text-slate-400">
                <span>
                  {state.lang === 'en' ? `Rank #${playerSeasonRank}` : `Место #${playerSeasonRank}`}
                </span>
                <span>
                  {league.next
                    ? `${league.next.icon} ${state.lang === 'en' ? league.next.enTitle : league.next.ruTitle} · ${league.next.minSeasonPoints}`
                    : 'MAX LEAGUE'}
                </span>
              </div>
              <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-amber-400 via-emerald-400 to-cyan-400 transition-all"
                  style={{ width: `${league.progressPct}%` }}
                />
              </div>
            </div>

            <div className="rounded-xl bg-[#070a12] border border-slate-800/80 p-2.5 flex items-center justify-between gap-2 text-xs">
              <div className="min-w-0">
                <div className="text-[11px] text-slate-400">{t.seasonRewardPreview}</div>
                <div className="font-semibold text-slate-100 truncate">
                  🏅 {state.lang === 'en' ? `S${seasonClock.seasonNumber} Medal` : `Вечная медаль С${seasonClock.seasonNumber}`}{' '}
                  + {formatUsd(league.current.endCashReward, 0)}
                </div>
              </div>
            </div>

            <p className="text-[11px] text-slate-400 leading-relaxed">{t.seasonResetHint}</p>

            {/* Leagues Ladder Strip */}
            <div className="grid grid-cols-5 gap-1.5 font-mono-num">
              {LEAGUES.map((lg) => {
                const reached = seasonPoints >= lg.minSeasonPoints;
                return (
                  <div
                    key={lg.id}
                    className={`rounded-xl py-1.5 px-1 text-center border text-[10px] ${
                      reached
                        ? 'bg-amber-500/15 border-amber-400/45 text-amber-100 font-bold'
                        : 'bg-[#070a12] border-slate-800/80 text-slate-500'
                    }`}
                  >
                    <div className="text-sm leading-none">{lg.icon}</div>
                    <div className="mt-1 truncate">{lg.minSeasonPoints}</div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* SUBTAB 3: MEDALS & COSMETICS */}
      {state.socialSubtab === 'medals' && (
        <div className="space-y-3">
          <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="font-bold text-sm text-white">{t.eternalMedalsTitle}</div>
              <span className="text-xs font-mono-num text-amber-300">{state.seasonMedals.length}</span>
            </div>
            {state.seasonMedals.length === 0 ? (
              <div className="rounded-xl bg-[#070a12] border border-slate-800/80 p-3 text-xs text-slate-400 leading-relaxed">
                {t.noMedalsYet}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {state.seasonMedals.map((medal) => (
                  <div
                    key={medal.id}
                    className="rounded-xl bg-amber-950/20 border border-amber-500/35 p-3 flex items-center gap-3"
                  >
                    <span className="text-2xl shrink-0">{medal.icon}</span>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-white truncate">
                        {state.lang === 'en' ? medal.enTitle : medal.ruTitle}
                      </div>
                      <div className="text-[11px] text-amber-200 font-mono-num">
                        S{medal.season} · #{medal.rank} · {medal.points.toLocaleString('en-US')} pts
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="font-bold text-sm text-white">{t.cosmeticsTitle}</div>
              <span className="text-xs font-mono-num text-emerald-300">
                {state.unlockedCosmetics.length}/{COSMETICS.length}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {COSMETICS.map((cos) => {
                const unlocked = state.unlockedCosmetics.includes(cos.id);
                const equipped = state.equippedCosmeticId === cos.id;
                return (
                  <div
                    key={cos.id}
                    className={`rounded-xl p-3 border flex items-center justify-between gap-2.5 ${
                      equipped
                        ? 'bg-emerald-950/25 border-emerald-400/50'
                        : unlocked
                          ? 'bg-[#070a12] border-slate-800/90'
                          : 'bg-[#070a12] border-slate-800/60 opacity-65'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className={`w-10 h-10 rounded-xl bg-slate-900 border flex items-center justify-center text-lg shrink-0 ${cos.ringClass}`}
                      >
                        {cos.icon}
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-white truncate">
                          {state.lang === 'en' ? cos.enTitle : cos.ruTitle}
                        </div>
                        <div className="text-[11px] text-slate-400 leading-snug line-clamp-2">
                          {state.lang === 'en' ? cos.enDesc : cos.ruDesc}
                        </div>
                      </div>
                    </div>

                    {unlocked ? (
                      <button
                        type="button"
                        disabled={equipped}
                        onClick={() => onEquipCosmetic(cos.id)}
                        className={`min-h-[36px] px-2.5 rounded-lg text-xs font-bold shrink-0 flex items-center gap-1 transition whitespace-nowrap ${
                          equipped
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/35'
                            : 'bg-slate-800 hover:bg-slate-700 text-white'
                        }`}
                      >
                        {equipped && <Check className="w-3 h-3" />}
                        <span>{equipped ? t.equippedBadge : t.equipBtn}</span>
                      </button>
                    ) : (
                      <span className="text-[11px] text-slate-500 font-semibold shrink-0 flex items-center gap-1">
                        <Lock className="w-3 h-3" />
                        <span>{t.lockedBadge}</span>
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="font-bold text-sm text-white">{t.careerTiersTitle}</div>
              <span className="text-xs font-mono-num text-emerald-300">
                {state.claimedCareerTierIds.length}/{CAREER_TIERS.length}
              </span>
            </div>
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
              {CAREER_TIERS.map((tier) => {
                const reached = state.claimedCareerTierIds.includes(tier.id) || playerNetWorth >= tier.minNetWorth;
                return (
                  <div
                    key={tier.id}
                    className={`rounded-xl px-2 py-2 border text-center font-mono-num ${
                      reached
                        ? 'bg-emerald-950/25 border-emerald-500/40 text-emerald-200'
                        : 'bg-[#070a12] border-slate-800/80 text-slate-500'
                    }`}
                  >
                    <div className="text-base leading-none">{tier.icon}</div>
                    <div className="text-[10px] font-bold mt-1 truncate">
                      {formatUsd(tier.minNetWorth, 0)}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 overflow-hidden">
            <button
              type="button"
              onClick={() => setShowAchievements((v) => !v)}
              className="w-full px-3.5 py-3 flex items-center justify-between gap-2 text-left hover:bg-slate-800/35 transition"
            >
              <div className="font-bold text-sm text-white flex items-center gap-1.5">
                <Award className="w-4 h-4 text-amber-300" />
                <span>{t.achTitle}</span>
                <span className="text-xs font-mono-num text-slate-400">
                  ({unlockedAchCount}/{ACHIEVEMENTS.length})
                </span>
              </div>
              {showAchievements ? (
                <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
              ) : (
                <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
              )}
            </button>
            {showAchievements && (
              <div className="p-3.5 pt-3 border-t border-slate-800/80 grid grid-cols-1 sm:grid-cols-2 gap-2">
                {ACHIEVEMENTS.map((ach) => {
                  const done = Boolean(state.upgrades[`ach_${ach.id}`]);
                  return (
                    <div
                      key={ach.id}
                      className={`rounded-xl p-3 border flex items-center gap-3 ${
                        done
                          ? 'bg-emerald-950/20 border-emerald-500/35'
                          : 'bg-[#070a12] border-slate-800/80 opacity-65'
                      }`}
                    >
                      <span className="text-2xl">{ach.icon}</span>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-white truncate">
                          {state.lang === 'en' ? ach.enTitle : ach.ruTitle}
                        </div>
                        <div className={`text-[11px] ${done ? 'text-emerald-300' : 'text-slate-400'}`}>
                          {done
                            ? state.lang === 'en'
                              ? 'Unlocked'
                              : 'Открыто'
                            : state.lang === 'en'
                              ? 'In progress'
                              : 'В процессе'}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
