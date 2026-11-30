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
  Copy,
  CheckCircle2,
  Gift,
  ShieldCheck,
  UserPlus,
  Clock,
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
  formatDurationHhMmSs,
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
import {
  canBindReferralCode,
  getClaimableReferralCount,
  getDailyReferralClaimsUsed,
  getQualifiedInviteeCount,
  getReferralQualification,
  REFERRAL_CONFIG,
  REFERRAL_MILESTONES,
} from '../core/referral';
import type { LeaderRow } from '../utils/api';

interface SocialPanelProps {
  state: GameState;
  coins: Coin[];
  playerName: string;
  nowMs: number;
  liveTop?: LeaderRow[] | null;
  onSetSubtab: (tab: SocialSubtab) => void;
  onShare: () => void;
  onEquipCosmetic: (cosmeticId: string) => void;
  onBindReferralCode: (code: string) => void;
  onClaimInviteeBonus: () => void;
  onClaimInviterReward: (inviteeId: string) => void;
  onClaimReferralMilestone: (milestoneId: string) => void;
  onCopyReferralLink: () => void;
  onShareReferralLink: () => void;
}

type TopRow = {
  id: string;
  nick: string;
  tag: string;
  avatar: string;
  points: number;
  isPlayer: boolean;
  cosmeticId?: string;
  roiPct?: number;
};

export const SocialPanel: React.FC<SocialPanelProps> = ({
  state,
  coins,
  playerName,
  nowMs,
  liveTop,
  onSetSubtab,
  onShare,
  onEquipCosmetic,
  onBindReferralCode,
  onClaimInviteeBonus,
  onClaimInviterReward,
  onClaimReferralMilestone,
  onCopyReferralLink,
  onShareReferralLink,
}) => {
  const t = I18N[state.lang];
  const [showAchievements, setShowAchievements] = useState(false);
  const [showFullLeaderboard, setShowFullLeaderboard] = useState(false);
  const [refCodeInput, setRefCodeInput] = useState('');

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
  const syndicateRows = getSyndicateLeaderboard(state, nowMs);

  const refState = state.referral;
  const bindCheck = canBindReferralCode(state);
  const qualification = getReferralQualification(state, playerNetWorth);
  const qualifiedCount = getQualifiedInviteeCount(refState);
  const dailyClaimsUsed = getDailyReferralClaimsUsed(refState, nowMs);
  const claimableRefCount = getClaimableReferralCount(state, playerNetWorth, nowMs);
  const claimCooldownLeftMs = Math.max(
    0,
    REFERRAL_CONFIG.claimCooldownMs - (nowMs - (refState.lastClaimAtMs || 0))
  );
  const canClaimInviterNow =
    claimCooldownLeftMs === 0 &&
    dailyClaimsUsed < REFERRAL_CONFIG.maxClaimsPerUtcDay &&
    refState.totalClaimedInvitees < REFERRAL_CONFIG.maxLifetimeClaims;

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

      {/* 4-Tab Segmented Navigation: Топ, Сезон, Друзья, Медали */}
      <div
        className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-1.5 grid grid-cols-4 gap-1"
        data-tour="social-tabs"
      >
        <button
          type="button"
          onClick={() => onSetSubtab('top')}
          className={`min-h-[42px] px-1.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1 transition whitespace-nowrap ${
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
          className={`min-h-[42px] px-1.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1 transition whitespace-nowrap ${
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
          onClick={() => onSetSubtab('friends')}
          className={`relative min-h-[42px] px-1.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1 transition whitespace-nowrap ${
            state.socialSubtab === 'friends'
              ? 'bg-indigo-500/20 border border-indigo-400/45 text-indigo-200'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <UserPlus className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">{state.lang === 'en' ? 'Friends' : 'Друзья'}</span>
          {claimableRefCount > 0 && (
            <span className="w-2 h-2 rounded-full bg-amber-400 shrink-0" />
          )}
        </button>

        <button
          type="button"
          onClick={() => onSetSubtab('medals')}
          className={`min-h-[42px] px-1.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1 font-mono-num transition whitespace-nowrap ${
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
                return (
                  <div
                    key={r.id}
                    className={`flex items-center justify-between rounded-xl px-3 py-2 border ${
                      r.isPlayer
                        ? 'bg-emerald-500/10 border-emerald-500/45'
                        : 'bg-[#070a12] border-slate-800/80'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="text-xs font-bold text-slate-400 w-6 font-mono-num">#{idx + 1}</span>
                      <span
                        className={`w-8 h-8 rounded-lg bg-slate-900 border flex items-center justify-center text-base shrink-0 ${
                          r.isPlayer && state.profileHidden ? 'border-slate-700' : cos.ringClass
                        }`}
                      >
                        {r.isPlayer && state.profileHidden ? '🕵️' : r.avatar}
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
                      </div>
                    </div>
                    <div className="text-right font-mono-num shrink-0">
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
                  </div>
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

      {/* SUBTAB 3: REFERRAL SYSTEM (FRIENDS) */}
      {state.socialSubtab === 'friends' && (
        <div className="space-y-3">
          {/* Invite & Personal Code Card */}
          <div className="rounded-2xl bg-[#0c101b] border border-indigo-500/35 p-3.5 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-sm font-bold text-white flex items-center gap-1.5">
                  <Gift className="w-4 h-4 text-indigo-300 shrink-0" />
                  <span>{state.lang === 'en' ? 'Invite Friends' : 'Реферальная программа'}</span>
                </div>
                <p className="text-xs text-slate-400 mt-0.5 leading-snug">
                  {state.lang === 'en'
                    ? `You get +$${REFERRAL_CONFIG.inviterPerFriendCash} & +${REFERRAL_CONFIG.inviterPerFriendSeasonPts} pts per active friend. Friend gets +$${REFERRAL_CONFIG.inviteeRewardCash} & ⚡+${REFERRAL_CONFIG.inviteeRewardFocus}%.`
                    : `За активного друга: +$${REFERRAL_CONFIG.inviterPerFriendCash} и +${REFERRAL_CONFIG.inviterPerFriendSeasonPts} очков. Друг получает +$${REFERRAL_CONFIG.inviteeRewardCash} и ⚡+${REFERRAL_CONFIG.inviteeRewardFocus}%.`}
                </p>
              </div>
            </div>

            <div className="rounded-xl bg-[#070a12] border border-slate-800/90 px-3 py-2.5 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">
                  {state.lang === 'en' ? 'Your Invite Code' : 'Твой реферальный код'}
                </div>
                <div className="text-base font-extrabold font-mono-num text-emerald-300 tracking-wide">
                  {refState.myCode}
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={onCopyReferralLink}
                  className="h-9 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 text-xs font-bold flex items-center gap-1.5 transition"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>{state.lang === 'en' ? 'Copy' : 'Ссылка'}</span>
                </button>
                <button
                  type="button"
                  onClick={onShareReferralLink}
                  className="h-9 px-3 rounded-xl bg-indigo-600/30 hover:bg-indigo-600/45 border border-indigo-400/50 text-indigo-100 text-xs font-bold flex items-center gap-1.5 transition"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span>{state.lang === 'en' ? 'Invite' : 'Позвать'}</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2 font-mono-num">
              <div className="rounded-xl bg-[#070a12] border border-slate-800/80 px-2.5 py-2 text-center">
                <div className="text-[10px] text-slate-400">
                  {state.lang === 'en' ? 'Active' : 'Активных'}
                </div>
                <div className="text-sm font-extrabold text-emerald-400 mt-0.5">{qualifiedCount}</div>
              </div>
              <div className="rounded-xl bg-[#070a12] border border-slate-800/80 px-2.5 py-2 text-center">
                <div className="text-[10px] text-slate-400">
                  {state.lang === 'en' ? 'Daily Cap' : 'Лимит/день'}
                </div>
                <div className="text-sm font-extrabold text-sky-300 mt-0.5">
                  {dailyClaimsUsed}/{REFERRAL_CONFIG.maxClaimsPerUtcDay}
                </div>
              </div>
              <div className="rounded-xl bg-[#070a12] border border-slate-800/80 px-2.5 py-2 text-center">
                <div className="text-[10px] text-slate-400">
                  {state.lang === 'en' ? 'Total Paid' : 'Всего выплат'}
                </div>
                <div className="text-sm font-extrabold text-amber-300 mt-0.5">
                  {refState.totalClaimedInvitees}/{REFERRAL_CONFIG.maxLifetimeClaims}
                </div>
              </div>
            </div>
          </div>

          {/* Invitee Code Binding & Welcome Bonus Card */}
          <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="text-sm font-bold text-white">
                {state.lang === 'en' ? 'Invited by a Friend?' : 'Пришёл по приглашению?'}
              </div>
              {refState.referredByCode && (
                <span className="text-xs font-mono-num font-bold text-indigo-300">
                  {refState.referredByCode}
                </span>
              )}
            </div>

            {!refState.referredByCode ? (
              bindCheck.allowed ? (
                <div className="space-y-2">
                  <p className="text-xs text-slate-400">
                    {state.lang === 'en'
                      ? `Enter a friend's code while your account is new (Day ≤ ${REFERRAL_CONFIG.bindMaxDay}, < ${REFERRAL_CONFIG.bindMaxTrades} trades).`
                      : `Введи код друга, пока аккаунт новый (День ≤ ${REFERRAL_CONFIG.bindMaxDay} и < ${REFERRAL_CONFIG.bindMaxTrades} сделок).`}
                  </p>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={refCodeInput}
                      onChange={(e) => setRefCodeInput(e.target.value.toUpperCase())}
                      placeholder="CB-XXXXXX"
                      maxLength={12}
                      className="flex-1 min-w-0 h-11 rounded-xl bg-[#070a12] border border-slate-700 focus:border-indigo-400 px-3 text-sm font-mono-num font-bold text-white uppercase outline-none"
                    />
                    <button
                      type="button"
                      disabled={refCodeInput.trim().length < 6}
                      onClick={() => {
                        onBindReferralCode(refCodeInput);
                        setRefCodeInput('');
                      }}
                      className="h-11 px-4 rounded-xl bg-emerald-600/25 hover:bg-emerald-600/35 border border-emerald-400/45 text-emerald-100 text-xs font-bold shrink-0 transition disabled:opacity-45"
                    >
                      {state.lang === 'en' ? 'Apply' : 'Применить'}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="rounded-xl bg-[#070a12] border border-slate-800/80 p-3 flex items-start gap-2.5 text-xs text-slate-400">
                  <Lock className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
                  <span>
                    {state.lang === 'en'
                      ? `Code binding is closed for accounts past Day ${REFERRAL_CONFIG.bindMaxDay} or ${REFERRAL_CONFIG.bindMaxTrades}+ trades (anti-abuse rule).`
                      : `Ввод реферального кода закрыт после Дня ${REFERRAL_CONFIG.bindMaxDay} или ${REFERRAL_CONFIG.bindMaxTrades}+ сделок (защита от накрутки).`}
                  </span>
                </div>
              )
            ) : refState.inviteeBonusClaimed ? (
              <div className="rounded-xl bg-emerald-950/25 border border-emerald-500/35 px-3 py-2.5 flex items-center gap-2 text-xs text-emerald-200 font-semibold">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>
                  {state.lang === 'en'
                    ? `Welcome bonus claimed (+$${REFERRAL_CONFIG.inviteeRewardCash}, ⚡+${REFERRAL_CONFIG.inviteeRewardFocus}%).`
                    : `Приветственный бонус получен (+$${REFERRAL_CONFIG.inviteeRewardCash}, ⚡+${REFERRAL_CONFIG.inviteeRewardFocus}%).`}
                </span>
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="grid grid-cols-3 gap-1.5 text-[11px] font-mono-num">
                  <div
                    className={`rounded-lg px-2 py-1.5 border ${
                      qualification.tradesOk
                        ? 'bg-emerald-950/25 border-emerald-500/40 text-emerald-200'
                        : 'bg-[#070a12] border-slate-800/80 text-slate-400'
                    }`}
                  >
                    <div className="text-[10px] opacity-80">
                      {state.lang === 'en' ? 'Trades' : 'Сделки'}
                    </div>
                    <div className="font-bold">
                      {qualification.tradesCurrent}/{qualification.tradesTarget}
                    </div>
                  </div>
                  <div
                    className={`rounded-lg px-2 py-1.5 border ${
                      qualification.dayOk
                        ? 'bg-emerald-950/25 border-emerald-500/40 text-emerald-200'
                        : 'bg-[#070a12] border-slate-800/80 text-slate-400'
                    }`}
                  >
                    <div className="text-[10px] opacity-80">
                      {state.lang === 'en' ? 'Day' : 'День'}
                    </div>
                    <div className="font-bold">
                      {qualification.dayCurrent}/{qualification.dayTarget}
                    </div>
                  </div>
                  <div
                    className={`rounded-lg px-2 py-1.5 border ${
                      qualification.netWorthOk
                        ? 'bg-emerald-950/25 border-emerald-500/40 text-emerald-200'
                        : 'bg-[#070a12] border-slate-800/80 text-slate-400'
                    }`}
                  >
                    <div className="text-[10px] opacity-80">
                      {state.lang === 'en' ? 'Capital' : 'Капитал'}
                    </div>
                    <div className="font-bold">
                      ${qualification.netWorthCurrent}/${qualification.netWorthTarget}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={!qualification.qualified}
                  onClick={onClaimInviteeBonus}
                  className={`w-full min-h-[44px] rounded-xl text-xs font-extrabold transition ${
                    qualification.qualified
                      ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                      : 'bg-slate-900 border border-slate-800 text-slate-400 disabled:opacity-75'
                  }`}
                >
                  {qualification.qualified
                    ? state.lang === 'en'
                      ? `Claim Welcome Bonus (+$${REFERRAL_CONFIG.inviteeRewardCash} & ⚡+${REFERRAL_CONFIG.inviteeRewardFocus}%)`
                      : `Забрать бонус (+$${REFERRAL_CONFIG.inviteeRewardCash} и ⚡+${REFERRAL_CONFIG.inviteeRewardFocus}%)`
                    : state.lang === 'en'
                      ? `Complete ${qualification.completedSteps}/${qualification.totalSteps} activation steps`
                      : `Выполни условия активации (${qualification.completedSteps}/${qualification.totalSteps})`}
                </button>
              </div>
            )}
          </div>

          {/* Referral Milestones Ladder */}
          <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="text-sm font-bold text-white">
                {state.lang === 'en' ? 'Recruit Milestones' : 'Награды за друзей'}
              </div>
              <span className="text-xs font-mono-num text-emerald-300">
                {refState.claimedMilestoneIds.length}/{REFERRAL_MILESTONES.length}
              </span>
            </div>
            <div className="space-y-2">
              {REFERRAL_MILESTONES.map((ms) => {
                const claimed = refState.claimedMilestoneIds.includes(ms.id);
                const ready = !claimed && qualifiedCount >= ms.requiredQualified;
                return (
                  <div
                    key={ms.id}
                    className={`rounded-xl px-3 py-2.5 border flex items-center justify-between gap-2.5 ${
                      claimed
                        ? 'bg-emerald-950/20 border-emerald-500/35'
                        : ready
                          ? 'bg-amber-500/10 border-amber-400/45'
                          : 'bg-[#070a12] border-slate-800/85'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-white truncate">
                        {state.lang === 'en' ? ms.enTitle : ms.ruTitle}
                        <span className="ml-1.5 text-[11px] font-mono-num text-slate-400">
                          ({Math.min(qualifiedCount, ms.requiredQualified)}/{ms.requiredQualified})
                        </span>
                      </div>
                      <div className="text-[11px] font-mono-num text-emerald-300 mt-0.5">
                        +${ms.rewardCash} · ⚡+{ms.rewardFocus}%
                        {ms.cosmeticId
                          ? state.lang === 'en'
                            ? ' · 🐋 Whale Frame'
                            : ' · 🐋 Рамка кита'
                          : ''}
                      </div>
                    </div>
                    {claimed ? (
                      <span className="text-[11px] font-bold text-emerald-400 flex items-center gap-1 shrink-0">
                        <Check className="w-3.5 h-3.5" />
                        <span>{state.lang === 'en' ? 'Done' : 'Взято'}</span>
                      </span>
                    ) : ready ? (
                      <button
                        type="button"
                        onClick={() => onClaimReferralMilestone(ms.id)}
                        className="h-9 px-3 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-extrabold shrink-0 transition"
                      >
                        {state.lang === 'en' ? 'Claim' : 'Забрать'}
                      </button>
                    ) : (
                      <span className="text-[11px] text-slate-500 font-mono-num shrink-0">
                        {ms.requiredQualified} {state.lang === 'en' ? 'act.' : 'акт.'}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Invited Friends List */}
          <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="text-sm font-bold text-white flex items-center gap-1.5">
                <Users className="w-4 h-4 text-sky-400" />
                <span>{state.lang === 'en' ? 'Invited Friends' : 'Приглашённые друзья'}</span>
              </div>
              {claimCooldownLeftMs > 0 && (
                <span className="text-[11px] font-mono-num text-amber-300 flex items-center gap-1">
                  <Clock className="w-3 h-3" />
                  <span>{formatDurationHhMmSs(claimCooldownLeftMs, state.lang)}</span>
                </span>
              )}
            </div>

            {refState.invitees.length === 0 ? (
              <div className="rounded-xl bg-[#070a12] border border-slate-800/80 p-3 text-xs text-slate-400 leading-relaxed">
                {state.lang === 'en'
                  ? 'No referred friends yet. Share your code — friends appear here automatically once they join via your link and pass activation.'
                  : 'Пока нет приглашённых друзей. Поделись ссылкой — друзья появятся здесь автоматически, как только зайдут по коду и пройдут активацию.'}
              </div>
            ) : (
              <div className="space-y-2">
                {refState.invitees.map((inv) => (
                  <div
                    key={inv.id}
                    className="rounded-xl bg-[#070a12] border border-slate-800/85 px-3 py-2.5 flex items-center justify-between gap-2.5"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-white truncate">{inv.nick}</div>
                      <div className="text-[11px] font-mono-num text-slate-400 mt-0.5">
                        {inv.qualified
                          ? state.lang === 'en'
                            ? `Qualified · D${inv.day} · ${formatUsd(inv.netWorth, 0)}`
                            : `Активирован · Д${inv.day} · ${formatUsd(inv.netWorth, 0)}`
                          : state.lang === 'en'
                            ? `Pending · ${inv.tradesCount}/${REFERRAL_CONFIG.qualifyMinTrades} trades · D${inv.day}`
                            : `В процессе · ${inv.tradesCount}/${REFERRAL_CONFIG.qualifyMinTrades} сделок · Д${inv.day}`}
                      </div>
                    </div>
                    {inv.rewardClaimed ? (
                      <span className="text-[11px] font-bold text-emerald-400 flex items-center gap-1 shrink-0">
                        <Check className="w-3.5 h-3.5" />
                        <span>{state.lang === 'en' ? 'Paid' : 'Получено'}</span>
                      </span>
                    ) : inv.qualified ? (
                      <button
                        type="button"
                        disabled={!canClaimInviterNow}
                        onClick={() => onClaimInviterReward(inv.id)}
                        className="h-9 px-3 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold shrink-0 transition disabled:opacity-45"
                      >
                        +${REFERRAL_CONFIG.inviterPerFriendCash}
                      </button>
                    ) : (
                      <span className="text-[11px] text-slate-500 font-semibold shrink-0">
                        {state.lang === 'en' ? 'Not ready' : 'Ожидаем'}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Anti-Abuse Fair Play Rules */}
          <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3.5 space-y-1.5">
            <div className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>{state.lang === 'en' ? 'Anti-Abuse Protection' : 'Защита от накрутки'}</span>
            </div>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              {state.lang === 'en'
                ? `Self-referrals and old accounts (Day > ${REFERRAL_CONFIG.bindMaxDay} or ${REFERRAL_CONFIG.bindMaxTrades}+ trades) are blocked. Rewards unlock only after real play (${REFERRAL_CONFIG.qualifyMinTrades} trades, Day ${REFERRAL_CONFIG.qualifyMinDay}, $${REFERRAL_CONFIG.qualifyMinNetWorth} capital). Payouts are capped at ${REFERRAL_CONFIG.maxClaimsPerUtcDay}/day (10m cooldown) and ${REFERRAL_CONFIG.maxLifetimeClaims} total, and persist across profile resets.`
                : `Самоприглашение и старые аккаунты (День > ${REFERRAL_CONFIG.bindMaxDay} или ${REFERRAL_CONFIG.bindMaxTrades}+ сделок) блокируются. Награда открывается только после реальной игры (${REFERRAL_CONFIG.qualifyMinTrades} сделки, День ${REFERRAL_CONFIG.qualifyMinDay}, капитал $${REFERRAL_CONFIG.qualifyMinNetWorth}). Лимит выплат: ${REFERRAL_CONFIG.maxClaimsPerUtcDay}/день (пауза 10 мин) и до ${REFERRAL_CONFIG.maxLifetimeClaims} всего; статус сохраняется при сбросе профиля.`}
            </p>
          </div>
        </div>
      )}

      {/* SUBTAB 4: MEDALS & COSMETICS */}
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
