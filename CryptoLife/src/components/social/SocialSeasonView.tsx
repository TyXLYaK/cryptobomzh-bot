import React from 'react';
import { Clock, Eye, Gift, Trophy } from 'lucide-react';
import {
  LEAGUES,
  SEASON_CLAN_TOP_REWARDS,
  SEASON_PASS_TIERS,
  SEASON_PERSONAL_TOP_REWARDS,
  type SeasonTopRewardTier,
} from '../../data/gameData';
import type { GameState, SocialSubtab } from '../../types/game';
import {
  formatUsd,
  getCosmeticDef,
  getLeagueProgress,
  getMessageFrameDef,
  getSeasonClockState,
} from '../../utils/gameEngine';

export interface SocialSeasonViewProps {
  state: GameState;
  isEn: boolean;
  seasonClock: ReturnType<typeof getSeasonClockState>;
  seasonPoints: number;
  league: ReturnType<typeof getLeagueProgress>;
  playerSeasonRank: number;
  passProActive: boolean;
  rewardBoardMode: 'players' | 'clans';
  setRewardBoardMode: (mode: 'players' | 'clans') => void;
  setTopBoardMode: (mode: 'players' | 'all_time' | 'clans') => void;
  onSetSubtab: (tab: SocialSubtab) => void;
  onOpenSeasonPass?: () => void;
  openTierPreview: (tier: SeasonTopRewardTier, board: 'players' | 'clans') => void;
  getRankTone: (rank: number) => string;
}

export const SocialSeasonView: React.FC<SocialSeasonViewProps> = ({
  state,
  isEn,
  seasonClock,
  seasonPoints,
  league,
  playerSeasonRank,
  passProActive,
  rewardBoardMode,
  setRewardBoardMode,
  setTopBoardMode,
  onSetSubtab,
  onOpenSeasonPass,
  openTierPreview,
  getRankTone,
}) => {
  return (
    <div className="space-y-3" data-tour="social-content">
      {/* 1. Clean Season Summary Card */}
      <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 overflow-hidden">
        {/* Tinted Header + Countdown */}
        <div className="px-3.5 py-2.5 bg-sky-500/[0.06] border-b border-sky-400/20 flex items-center justify-between gap-2">
          <div className="text-[13px] font-bold text-sky-200 flex items-center gap-2">
            <span className="w-6 h-6 rounded-lg bg-sky-500/15 text-sky-300 flex items-center justify-center shrink-0">
              <Trophy className="w-3.5 h-3.5" />
            </span>
            <span>{isEn ? `Season #${seasonClock.seasonNumber}` : `Сезон #${seasonClock.seasonNumber}`}</span>
          </div>
          <span className="inline-flex items-center gap-1 text-xs font-bold font-mono-num text-amber-300">
            <Clock className="w-3.5 h-3.5 shrink-0" />
            {isEn
              ? `${seasonClock.daysLeft}d ${seasonClock.hoursLeft}h`
              : `${seasonClock.daysLeft}д ${seasonClock.hoursLeft}ч`}
          </span>
        </div>

        <div className="p-3.5 space-y-3">
          {/* 3-Column Hairline Metrics Strip (no nested boxes) */}
          <div className="grid grid-cols-3 divide-x divide-slate-800/80 rounded-xl bg-[#070a12] py-2.5 text-center">
            <div className="px-1.5 min-w-0">
              <div className="text-[10px] text-slate-400">{isEn ? 'League' : 'Лига'}</div>
              <div className="text-xs font-extrabold text-white truncate mt-0.5">
                {league.current.icon} {isEn ? league.current.enTitle : league.current.ruTitle}
              </div>
            </div>
            <div className="px-1.5 min-w-0 font-mono-num">
              <div className="text-[10px] text-slate-400">{isEn ? 'Points' : 'Очки'}</div>
              <div className="text-xs font-extrabold text-emerald-400 mt-0.5">
                {seasonPoints.toLocaleString('en-US')}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setTopBoardMode('players');
                onSetSubtab('top');
              }}
              className="px-1.5 min-w-0 font-mono-num hover:opacity-85 transition"
            >
              <div className="text-[10px] text-slate-400">{isEn ? 'Rank' : 'Место'}</div>
              <div className={`text-xs font-extrabold mt-0.5 ${getRankTone(playerSeasonRank || 999)}`}>
                {playerSeasonRank > 0 ? `#${playerSeasonRank}` : '—'}
              </div>
            </button>
          </div>

          {/* Slim League Progress + Minimal Icon Track */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-[11px] font-mono-num">
              <span className="text-slate-400">
                {league.next
                  ? `${isEn ? 'Next' : 'До'} ${league.next.icon} ${isEn ? league.next.enTitle : league.next.ruTitle}`
                  : isEn
                    ? 'MAX'
                    : 'МАКС'}
              </span>
              <span className="text-slate-300 font-bold">
                {league.next ? `${seasonPoints.toLocaleString('en-US')} / ${league.next.minSeasonPoints}` : '100%'}
              </span>
            </div>
            <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-amber-400 via-emerald-400 to-cyan-400 transition-[width]"
                style={{ width: `${league.progressPct}%` }}
              />
            </div>
            <div className="flex items-center justify-between pt-0.5 px-0.5">
              {LEAGUES.map((lg) => {
                const reached = seasonPoints >= lg.minSeasonPoints;
                return (
                  <div
                    key={lg.id}
                    className={`flex items-center gap-1 text-[10px] font-mono-num ${
                      reached ? 'text-amber-200 font-bold' : 'text-slate-600'
                    }`}
                  >
                    <span className={reached ? '' : 'opacity-45 grayscale'}>{lg.icon}</span>
                    <span>{lg.minSeasonPoints}</span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Clean Inline League Reward Line */}
          <div className="pt-2 border-t border-slate-800/70 flex items-center justify-between gap-2 text-xs">
            <span className="text-slate-300 font-semibold">
              {isEn ? 'League finish reward' : 'Приз твоей лиги'}
            </span>
            <span className="font-mono-num font-extrabold text-emerald-400">
              +{formatUsd(league.current.endCashReward, 0)}
            </span>
          </div>
        </div>
      </div>

      {/* 1.5 Season Pass Shortcut Card */}
      {(() => {
        const claimedFree = state.seasonPassClaimedFree ?? [];
        const claimedPro = state.seasonPassClaimedPro ?? [];
        const reachedCount = SEASON_PASS_TIERS.filter((tr) => seasonPoints >= tr.points).length;
        const nextTierIdx = SEASON_PASS_TIERS.findIndex((tr) => seasonPoints < tr.points);
        const overallPct =
          nextTierIdx < 0
            ? 100
            : (() => {
                const prevPts = nextTierIdx > 0 ? SEASON_PASS_TIERS[nextTierIdx - 1].points : 0;
                const nextPts = SEASON_PASS_TIERS[nextTierIdx].points;
                return Math.min(
                  100,
                  Math.max(0, Math.round(((seasonPoints - prevPts) / Math.max(1, nextPts - prevPts)) * 100))
                );
              })();
        const claimableCount = SEASON_PASS_TIERS.reduce((acc, tr) => {
          if (seasonPoints < tr.points) return acc;
          let add = 0;
          if (!claimedFree.includes(tr.tier)) add += 1;
          if (passProActive && !claimedPro.includes(tr.tier)) add += 1;
          return acc + add;
        }, 0);

        return (
          <div className="rounded-2xl bg-gradient-to-r from-[#13120a] via-[#0c101b] to-[#0b1315] border border-amber-500/35 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-sm font-extrabold text-white">
                  <span>🎖️</span>
                  <span>
                    {isEn
                      ? `Season Pass #${seasonClock.seasonNumber}`
                      : `Сезонный пропуск #${seasonClock.seasonNumber}`}
                  </span>
                  {claimableCount > 0 && (
                    <span className="px-1.5 py-0.5 rounded-md bg-emerald-500/20 border border-emerald-400/45 text-[10px] font-mono-num text-emerald-300">
                      +{claimableCount}
                    </span>
                  )}
                </div>
                <div className="text-[11px] text-slate-400 font-mono-num mt-0.5">
                  {isEn
                    ? `Tier ${reachedCount}/${SEASON_PASS_TIERS.length} | ${passProActive ? 'PRO ⭐' : 'Standard'}`
                    : `Уровень ${reachedCount}/${SEASON_PASS_TIERS.length} | ${passProActive ? 'PRO ⭐' : 'Стандартный'}`}
                </div>
              </div>

              {onOpenSeasonPass && (
                <button
                  type="button"
                  onClick={onOpenSeasonPass}
                  className="h-8 px-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-[11px] font-black shrink-0 transition active:scale-95 whitespace-nowrap"
                >
                  {isEn ? 'Open Pass →' : 'Открыть →'}
                </button>
              )}
            </div>

            <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-emerald-400 via-amber-400 to-yellow-300 transition-[width]"
                style={{ width: `${overallPct}%` }}
              />
            </div>
          </div>
        );
      })()}

      {/* 2. Clean Top-10 Rewards Card */}
      <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 overflow-hidden">
        <div className="px-3.5 py-2.5 bg-[linear-gradient(135deg,rgba(99,102,241,0.12)_0%,rgba(12,16,27,0.98)_68%)] border-b border-slate-800/90 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-[13px] font-bold text-indigo-200">
            <span className="w-7 h-7 rounded-lg bg-[#070a12] border border-indigo-400/35 text-indigo-300 flex items-center justify-center shrink-0">
              <Gift className="w-3.5 h-3.5" />
            </span>
            <span>{isEn ? 'Top-10 Rewards' : 'Призы Топ-10'}</span>
          </div>

          <div className="inline-flex gap-1 p-0.5 rounded-xl bg-[#070a12]">
            <button
              type="button"
              onClick={() => setRewardBoardMode('players')}
              className={`h-7 px-3 rounded-lg text-[11px] font-bold transition ${
                rewardBoardMode === 'players'
                  ? 'bg-amber-500/20 text-amber-50 ring-1 ring-amber-400/60'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {isEn ? 'Players' : 'Игроки'}
            </button>
            <button
              type="button"
              onClick={() => setRewardBoardMode('clans')}
              className={`h-7 px-3 rounded-lg text-[11px] font-bold transition ${
                rewardBoardMode === 'clans'
                  ? 'bg-indigo-500/25 text-indigo-50 ring-1 ring-indigo-400/65'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {isEn ? 'Clans' : 'Кланы'}
            </button>
          </div>
        </div>

        {/* Clean Flat Hairline-Divided Rewards List (1 tap opens live visual preview) */}
        <div className="divide-y divide-slate-800/75">
          {(rewardBoardMode === 'players'
            ? SEASON_PERSONAL_TOP_REWARDS
            : SEASON_CLAN_TOP_REWARDS
          ).map((tier, idx) => {
            const primaryCos = tier.cosmeticIds[0] ? getCosmeticDef(tier.cosmeticIds[0]) : null;
            const primaryFrame = tier.messageFrameIds[0]
              ? getMessageFrameDef(tier.messageFrameIds[0])
              : null;

            return (
              <button
                key={tier.id}
                type="button"
                onClick={() => openTierPreview(tier, rewardBoardMode)}
                className={`w-full text-left px-3.5 py-2.5 flex items-center justify-between gap-2.5 transition active:bg-slate-900/90 ${
                  idx === 0
                    ? rewardBoardMode === 'players'
                      ? 'bg-amber-950/15 hover:bg-amber-950/25'
                      : 'bg-violet-950/15 hover:bg-violet-950/25'
                    : 'hover:bg-slate-900/50'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="text-lg leading-none shrink-0">{tier.icon}</span>
                  <div className="min-w-0">
                    <div className="text-xs font-extrabold text-white truncate">
                      {isEn ? tier.enRankLabel : tier.ruRankLabel}
                    </div>
                    <div className="flex items-center gap-1.5 text-[11px] text-slate-400 truncate mt-0.5">
                      {primaryCos && (
                        <span className={`font-semibold truncate ${primaryCos.accentTextClass}`}>
                          {isEn ? primaryCos.enTitle : primaryCos.ruTitle}
                        </span>
                      )}
                      {primaryCos && primaryFrame && (
                        <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
                      )}
                      {primaryFrame && (
                        <span className="shrink-0">
                          {isEn ? 'Chat frame' : 'Рамка чата'}
                        </span>
                      )}
                      <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
                      <span className="text-amber-300/90 shrink-0">
                        {isEn ? 'Medal' : 'Медаль'}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0 font-mono-num tabular-nums">
                  <div className="text-right">
                    <div className="text-xs font-black text-emerald-400">
                      +{formatUsd(tier.cashReward, 0)}
                    </div>
                    {tier.clanXpReward ? (
                      <div className="text-[11px] font-bold text-sky-300">
                        +{tier.clanXpReward} XP
                      </div>
                    ) : null}
                  </div>
                  <Eye className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                </div>
              </button>
            );
          })}
        </div>

        <div className="px-3.5 py-2.5 border-t border-slate-800/75 text-[11px] text-slate-500 text-center">
          {isEn
            ? 'Tap any row to preview | Medals & frames stay forever.'
            : 'Нажми на строку для примерки | Медали и рамки остаются навсегда.'}
        </div>
      </div>
    </div>
  );
};
