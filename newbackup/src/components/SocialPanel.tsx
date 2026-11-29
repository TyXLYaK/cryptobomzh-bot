import React, { useState } from 'react';
import {
  Trophy,
  Award,
  Share2,
  Users,
  Medal,
  Check,
  Lock,
  Clock,
  ArrowRight,
  Crown,
  ChevronDown,
  ChevronRight,
  Shield,
  MessageSquare,
  Coins,
  Swords,
  Sparkles,
} from 'lucide-react';
import {
  ACHIEVEMENTS,
  CAREER_TIERS,
  CLAN_UPGRADES,
  COSMETICS,
  I18N,
  LEAGUES,
  SYNDICATES,
} from '../data/gameData';
import type { Coin, CoinId, GameState, SocialSubtab } from '../types/game';
import {
  formatMmSs,
  formatUsd,
  getCareerProgress,
  getClanLevelProgress,
  getClanRoster,
  getCosmeticDef,
  getLeagueProgress,
  getNetWorth,
  getPlayerClanRole,
  getPlayerSyndicateInfo,
  getSeasonClockState,
  getSeasonLeaderboard,
  getSeasonPoints,
  getSyndicateLeaderboard,
  getUtcDayCountdown,
  getWhaleWaveState,
} from '../utils/gameEngine';
import type { LeaderRow } from '../utils/api';

interface SocialPanelProps {
  state: GameState;
  coins: Coin[];
  playerName: string;
  nowMs: number;
  liveTop?: LeaderRow[] | null;
  onSetSubtab: (tab: SocialSubtab) => void;
  onShare: () => void;
  onJoinSyndicate: (syndicateId: string) => void;
  onCreateSyndicate: (tag: string, name: string, icon: string) => void;
  onContributeClan: (amountUsd: number) => void;
  onBuyClanUpgrade: (upgradeId: string) => void;
  onOpenClanChat: () => void;
  onEquipCosmetic: (cosmeticId: string) => void;
  onJumpToWhale: (coinId: CoinId) => void;
}

const SYNDICATE_ICONS = ['🚀', '🐋', '⚡', '🤝', '🐺', '💎'];
const DONATE_PRESETS = [25, 50, 100, 250];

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
  onJoinSyndicate,
  onCreateSyndicate,
  onContributeClan,
  onBuyClanUpgrade,
  onOpenClanChat,
  onEquipCosmetic,
  onJumpToWhale,
}) => {
  const t = I18N[state.lang];
  const [customTag, setCustomTag] = useState(state.customSyndicate?.tag || '');
  const [customName, setCustomName] = useState(state.customSyndicate?.name || '');
  const [customIcon, setCustomIcon] = useState(state.customSyndicate?.icon || '🐺');
  const [clanView, setClanView] = useState<'hq' | 'roster' | 'war' | 'browse'>('hq');
  const [showAchievements, setShowAchievements] = useState(false);

  const unlockedAchCount = ACHIEVEMENTS.filter((a) => Boolean(state.upgrades[`ach_${a.id}`])).length;
  const playerNetWorth = getNetWorth(state, coins);
  const career = getCareerProgress(playerNetWorth);

  const seasonClock = getSeasonClockState(nowMs);
  const seasonPoints = getSeasonPoints(state, playerNetWorth);
  const league = getLeagueProgress(seasonPoints);
  const seasonRows = getSeasonLeaderboard(state, playerNetWorth, playerName, nowMs);

  // Если сервер отдал реальный топ — показываем его, иначе локальных ботов.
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

  const utcDaily = getUtcDayCountdown(nowMs);
  const whale = getWhaleWaveState(nowMs);
  const mySyndicate = getPlayerSyndicateInfo(state);
  const clanLv = getClanLevelProgress(state.clanXp || 0);
  const clanRole = getPlayerClanRole(state);
  const clanRoster = getClanRoster(state, playerName, nowMs);
  const syndicateRows = getSyndicateLeaderboard(state, nowMs);
  const mySyndicateRank = syndicateRows.findIndex((r) => r.isPlayerSyndicate) + 1;

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onCreateSyndicate(customTag, customName, customIcon);
  };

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

      {/* 3-Tab Segmented Navigation */}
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
          <span className="truncate">{t.seasonTab}</span>
        </button>

        <button
          type="button"
          onClick={() => onSetSubtab('syndicates')}
          className={`min-h-[42px] px-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition whitespace-nowrap ${
            state.socialSubtab === 'syndicates'
              ? 'bg-sky-500/20 border border-sky-400/45 text-sky-200'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Users className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">{t.syndicatesTab}</span>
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
          <span className="truncate">
            {t.medalsTab} ({state.seasonMedals.length})
          </span>
        </button>
      </div>

      {/* TAB 1: SEASON & LEAGUES */}
      {state.socialSubtab === 'top' && (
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
              {league.current.cosmeticId && (
                <span className="text-[11px] font-bold text-amber-300 shrink-0">
                  {getCosmeticDef(league.current.cosmeticId).icon}{' '}
                  {state.lang === 'en'
                    ? getCosmeticDef(league.current.cosmeticId).enTitle
                    : getCosmeticDef(league.current.cosmeticId).ruTitle}
                </span>
              )}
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
              {topRows.map((r, idx) => {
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
                        className={`w-8 h-8 rounded-lg bg-slate-900 border flex items-center justify-center text-base shrink-0 ${cos.ringClass}`}
                      >
                        {r.avatar}
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-white truncate">
                          {r.nick}{' '}
                          <span className="text-[10px] font-mono-num text-slate-400">[{r.tag}]</span>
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
          </div>
        </div>
      )}

      {/* TAB 2: FULL CLAN HUB */}
      {state.socialSubtab === 'syndicates' && (
        <div className="space-y-3">
          {/* Active Clan Hero Card */}
          <div
            data-tour="social-join"
            className="rounded-2xl bg-[#0c101b] border border-sky-500/35 p-3.5 space-y-3"
          >
            <div className="flex items-start justify-between gap-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-11 h-11 rounded-xl bg-sky-500/15 border border-sky-400/40 flex items-center justify-center text-2xl shrink-0">
                  {mySyndicate.icon}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-xs font-extrabold text-amber-300 font-mono-num">
                      [{mySyndicate.tag}]
                    </span>
                    <span className="text-sm font-extrabold text-white truncate">
                      {state.lang === 'en' ? mySyndicate.enName : mySyndicate.ruName}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 mt-0.5 text-[11px] flex-wrap">
                    <span className="px-1.5 py-0.5 rounded-md bg-sky-500/15 border border-sky-400/30 text-sky-200 font-bold">
                      {t.clanLevelLabel} {clanLv.current.level} ·{' '}
                      {state.lang === 'en' ? clanLv.current.enTitle : clanLv.current.ruTitle}
                    </span>
                    <span className="px-1.5 py-0.5 rounded-md bg-slate-800 text-slate-200 font-semibold">
                      {state.lang === 'en' ? clanRole.en : clanRole.ru}
                    </span>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={onOpenClanChat}
                className="relative h-9 px-3 rounded-xl bg-indigo-600/25 hover:bg-indigo-600/35 border border-indigo-400/45 text-indigo-100 text-xs font-bold flex items-center gap-1.5 shrink-0 transition whitespace-nowrap"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>{t.openClanChatBtn}</span>
                {state.unreadClanChat && (
                  <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
                )}
              </button>
            </div>

            {/* Clan XP Bar & Key Stats */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-mono-num text-slate-400">
                <span>
                  XP: <strong className="text-sky-300">{state.clanXp}</strong>
                  {clanLv.next ? ` / ${clanLv.next.minXp}` : ' (MAX)'}
                </span>
                <span>
                  {t.clanTreasuryLabel}:{' '}
                  <strong className="text-emerald-400">{formatUsd(state.clanTreasury, 0)}</strong>
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-sky-400 via-indigo-400 to-emerald-400 transition-all"
                  style={{ width: `${clanLv.progressPct}%` }}
                />
              </div>
            </div>

            {/* 4-Way Clan Sub-Navigation */}
            <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-[#070a12] border border-slate-800/80">
              <button
                type="button"
                onClick={() => setClanView('hq')}
                className={`min-h-[36px] px-1.5 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 transition whitespace-nowrap ${
                  clanView === 'hq'
                    ? 'bg-sky-500/20 border border-sky-400/45 text-sky-200'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Shield className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{t.clanSubHq}</span>
              </button>
              <button
                type="button"
                onClick={() => setClanView('roster')}
                className={`min-h-[36px] px-1.5 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 transition whitespace-nowrap ${
                  clanView === 'roster'
                    ? 'bg-emerald-500/20 border border-emerald-400/45 text-emerald-200'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Users className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{t.clanSubRoster}</span>
              </button>
              <button
                type="button"
                onClick={() => setClanView('war')}
                className={`min-h-[36px] px-1.5 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 transition whitespace-nowrap ${
                  clanView === 'war'
                    ? 'bg-amber-500/20 border border-amber-400/45 text-amber-200'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Swords className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">
                  {t.clanSubWar} #{mySyndicateRank}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setClanView('browse')}
                className={`min-h-[36px] px-1.5 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 transition whitespace-nowrap ${
                  clanView === 'browse'
                    ? 'bg-indigo-500/20 border border-indigo-400/45 text-indigo-200'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Crown className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{t.clanSubBrowse}</span>
              </button>
            </div>
          </div>

          {/* SUBVIEW 1: CLAN HQ (MOTTO, DONATE TO TREASURY, CLAN UPGRADES) */}
          {clanView === 'hq' && (
            <div className="space-y-3">
              {/* Passive Clan Perks Summary */}
              <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3.5 space-y-2">
                <div className="text-xs text-slate-300 leading-relaxed">
                  {state.lang === 'en' ? mySyndicate.enMotto : mySyndicate.ruMotto}
                </div>
                <div className="flex flex-wrap gap-1.5 text-[11px]">
                  <span className="px-2 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 font-semibold">
                    {state.lang === 'en' ? mySyndicate.bonusEn : mySyndicate.bonusRu}
                  </span>
                  {clanLv.current.pnlMultBonus > 0 && (
                    <span className="px-2 py-1 rounded-lg bg-sky-500/10 border border-sky-500/30 text-sky-300 font-semibold font-mono-num">
                      +{Math.round(clanLv.current.pnlMultBonus * 100)}% PnL (Lv.{clanLv.current.level})
                    </span>
                  )}
                </div>
              </div>

              {/* Donate to Clan Treasury */}
              <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="font-bold text-xs text-white flex items-center gap-1.5">
                    <Coins className="w-4 h-4 text-amber-300 shrink-0" />
                    <span>{t.clanDonateTitle}</span>
                  </div>
                  <span className="text-[11px] font-mono-num text-slate-400">
                    {t.clanContribLabel}: <strong className="text-amber-300">{formatUsd(state.clanContribTotal, 0)}</strong>
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-2">
                  {DONATE_PRESETS.map((amt) => {
                    const xpGain = Math.max(5, Math.round(amt * 0.6));
                    const canAfford = state.balance >= amt;
                    return (
                      <button
                        key={amt}
                        type="button"
                        disabled={!canAfford}
                        onClick={() => onContributeClan(amt)}
                        className={`min-h-[46px] px-2 py-1.5 rounded-xl border flex flex-col items-center justify-center transition ${
                          canAfford
                            ? 'bg-[#070a12] hover:bg-amber-500/15 border-slate-800 hover:border-amber-400/50 text-white active:scale-95'
                            : 'bg-[#070a12] border-slate-800/60 text-slate-500 opacity-55 cursor-not-allowed'
                        }`}
                      >
                        <span className="text-xs font-extrabold font-mono-num">${amt}</span>
                        <span className="text-[10px] font-mono-num text-sky-300">+{xpGain} XP</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Clan Treasury Buffs / Upgrades */}
              <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="font-bold text-xs text-white flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>{t.clanBuffsTitle}</span>
                  </div>
                  <span className="text-xs font-bold font-mono-num text-emerald-400">
                    {formatUsd(state.clanTreasury, 0)}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {CLAN_UPGRADES.map((upg) => {
                    const bought = Boolean(state.clanUpgrades[upg.id]);
                    const levelMet = clanLv.current.level >= upg.minLevel;
                    const canBuy = !bought && levelMet && state.clanTreasury >= upg.costTreasury;
                    return (
                      <div
                        key={upg.id}
                        className={`rounded-xl p-3 border flex flex-col justify-between gap-2 ${
                          bought
                            ? 'bg-emerald-950/20 border-emerald-500/45'
                            : 'bg-[#070a12] border-slate-800/80'
                        }`}
                      >
                        <div className="space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-white truncate">
                              {upg.icon} {state.lang === 'en' ? upg.enName : upg.ruName}
                            </span>
                            <span className="text-[10px] font-mono-num text-slate-400 shrink-0">
                              Lv.{upg.minLevel}+
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-400 leading-snug">
                            {state.lang === 'en' ? upg.enDesc : upg.ruDesc}
                          </p>
                        </div>

                        {bought ? (
                          <div className="min-h-[34px] rounded-lg bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-xs font-bold flex items-center justify-center gap-1">
                            <Check className="w-3.5 h-3.5" />
                            <span>{t.ownedBadge}</span>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={!canBuy}
                            onClick={() => onBuyClanUpgrade(upg.id)}
                            className={`min-h-[34px] rounded-lg text-xs font-bold font-mono-num transition ${
                              canBuy
                                ? 'bg-sky-600/25 hover:bg-sky-600/35 border border-sky-400/45 text-sky-100'
                                : 'bg-slate-900 border border-slate-800 text-slate-500 cursor-not-allowed'
                            }`}
                          >
                            {!levelMet
                              ? `${t.clanLevelLabel} ${upg.minLevel}`
                              : `$${upg.costTreasury}`}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* SUBVIEW 2: CLAN ROSTER */}
          {clanView === 'roster' && (
            <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="font-bold text-sm text-white">{t.clanRosterTitle}</div>
                <span className="text-xs font-mono-num text-slate-400">
                  {clanRoster.length} {state.lang === 'en' ? 'active' : 'в строю'}
                </span>
              </div>
              <div className="space-y-2">
                {clanRoster.map((m) => (
                  <div
                    key={m.id}
                    className={`flex items-center justify-between rounded-xl px-3 py-2.5 border ${
                      m.isPlayer
                        ? 'bg-emerald-500/10 border-emerald-500/45'
                        : 'bg-[#070a12] border-slate-800/80'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-8 h-8 rounded-lg bg-slate-900 border border-slate-700 flex items-center justify-center text-base shrink-0">
                        {m.avatar}
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-bold text-white truncate">{m.nick}</span>
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-sky-200 font-semibold shrink-0">
                            {state.lang === 'en' ? m.roleEn : m.roleRu}
                          </span>
                        </div>
                        <div className="text-[10px] text-slate-400 font-mono-num mt-0.5">
                          {state.lang === 'en' ? 'Treasury:' : 'Взнос:'} {formatUsd(m.contrib, 0)}
                        </div>
                      </div>
                    </div>
                    <div className="text-right font-mono-num shrink-0">
                      <div
                        className={`text-xs font-bold ${
                          m.dailyPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {m.dailyPnl >= 0 ? '+' : ''}
                        {formatUsd(m.dailyPnl, 0)}
                      </div>
                      <div className="text-[10px] text-slate-500">PnL</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* SUBVIEW 3: DAILY SYNDICATE TOURNAMENT & WHALE WAVE */}
          {clanView === 'war' && (
            <div className="space-y-3">
              {/* Synchronized Hourly Whale Movement */}
              <div
                className={`rounded-2xl p-3.5 border space-y-2.5 ${
                  whale.isActive
                    ? 'bg-sky-950/35 border-sky-400/50'
                    : 'bg-[#0c101b] border-slate-800/90'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-xl shrink-0">🐋</span>
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-white truncate">{t.whalePanelTitle}</div>
                      <div className="text-[11px] font-mono-num text-sky-300">
                        {whale.coinId} · {whale.direction === 'pump' ? '▲ Pump' : '▼ Dump'} · ~{whale.magnitudePct}%
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-[10px] text-slate-400">
                      {whale.isActive
                        ? state.lang === 'en'
                          ? 'Ends in'
                          : 'До конца'
                        : state.lang === 'en'
                          ? 'Starts in'
                          : 'Старт через'}
                    </div>
                    <div className="text-base font-extrabold text-amber-300 font-mono-num">
                      {formatMmSs(whale.secLeft)}
                    </div>
                  </div>
                </div>

                <p className="text-xs text-slate-300 leading-relaxed">
                  {whale.isActive ? t.whalePanelActiveDesc : t.whalePanelWaitDesc}
                </p>

                <button
                  type="button"
                  onClick={() => onJumpToWhale(whale.coinId)}
                  className="w-full min-h-[38px] rounded-xl bg-sky-600/25 hover:bg-sky-600/35 border border-sky-400/45 text-sky-100 text-xs font-bold flex items-center justify-center gap-1.5 transition"
                >
                  <span>
                    {state.lang === 'en' ? `Trade ${whale.coinId} Now` : `Открыть ${whale.coinId} на рынке`}
                  </span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Daily Syndicate PnL Tournament */}
              <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3.5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-white truncate">{t.dailyTournamentTitle}</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      {t.yourSyndicateLabel}: <strong className="text-amber-300">{mySyndicate.icon} [{mySyndicate.tag}]</strong> ·{' '}
                      {state.lang === 'en' ? 'Your PnL:' : 'Твой вклад:'}{' '}
                      <strong className={state.dailyTournamentPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                        {state.dailyTournamentPnl >= 0 ? '+' : ''}
                        {formatUsd(state.dailyTournamentPnl)}
                      </strong>
                    </div>
                  </div>
                  <div className="text-right shrink-0 font-mono-num">
                    <div className="text-[10px] text-slate-400 flex items-center justify-end gap-1">
                      <Clock className="w-3 h-3" />
                      <span>{t.tournamentResetLabel}</span>
                    </div>
                    <div className="text-xs font-bold text-amber-300">{utcDaily.hhmmss}</div>
                  </div>
                </div>

                <div className="space-y-2">
                  {syndicateRows.map((syn, idx) => (
                    <div
                      key={syn.id}
                      className={`flex items-center justify-between rounded-xl px-3 py-2.5 border ${
                        syn.isPlayerSyndicate
                          ? 'bg-sky-500/10 border-sky-400/45'
                          : 'bg-[#070a12] border-slate-800/80'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="text-xs font-bold text-slate-400 w-5 font-mono-num">#{idx + 1}</span>
                        <span className="text-lg shrink-0">{syn.icon}</span>
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-white truncate">
                            [{syn.tag}] {state.lang === 'en' ? syn.enName : syn.ruName}
                          </div>
                          <div className="text-[10px] text-slate-400 font-mono-num">
                            {syn.members} {state.lang === 'en' ? 'members' : 'уч.'}
                            {idx < 3 ? ` · 🏆 $${idx === 0 ? 120 : idx === 1 ? 75 : 40}` : ''}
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

                <div className="text-[11px] text-slate-400 flex items-center justify-between pt-1 border-t border-slate-800/70 font-mono-num">
                  <span>
                    {state.lang === 'en'
                      ? `Clan #${mySyndicateRank} today`
                      : `Клан сейчас #${mySyndicateRank} в турнире дня`}
                  </span>
                  <span>
                    {state.lang === 'en' ? 'Wins:' : 'Побед:'} {state.dailyTournamentWins}
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* SUBVIEW 4: BROWSE OR CREATE CLAN */}
          {clanView === 'browse' && (
            <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3.5 space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {SYNDICATES.map((syn) => {
                  const isJoined = state.syndicateId === syn.id;
                  return (
                    <div
                      key={syn.id}
                      className={`rounded-xl p-3 border flex flex-col justify-between gap-2 ${
                        isJoined
                          ? 'bg-emerald-950/20 border-emerald-500/45'
                          : 'bg-[#070a12] border-slate-800/80'
                      }`}
                    >
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-white truncate">
                            {syn.icon} [{syn.tag}] {state.lang === 'en' ? syn.enName : syn.ruName}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-400 leading-snug">
                          {state.lang === 'en' ? syn.enMotto : syn.ruMotto}
                        </p>
                        <div className="text-[11px] text-emerald-300 font-semibold">
                          {state.lang === 'en' ? syn.bonusEn : syn.bonusRu}
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={isJoined}
                        onClick={() => {
                          onJoinSyndicate(syn.id);
                          setClanView('hq');
                        }}
                        className={`min-h-[38px] rounded-xl text-xs font-bold transition ${
                          isJoined
                            ? 'bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 cursor-default'
                            : 'bg-slate-800 hover:bg-slate-700 text-white'
                        }`}
                      >
                        {isJoined ? t.joinedBadge : t.joinBtn}
                      </button>
                    </div>
                  );
                })}
              </div>

              <form
                onSubmit={(e) => {
                  handleCreateSubmit(e);
                  setClanView('hq');
                }}
                className="rounded-xl bg-[#070a12] border border-slate-800/80 p-3 space-y-2.5 mt-2"
              >
                <div className="text-xs font-bold text-amber-200 flex items-center gap-1.5">
                  <Crown className="w-3.5 h-3.5" />
                  <span>{t.createSyndicateTitle}</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {SYNDICATE_ICONS.map((ic) => (
                    <button
                      key={ic}
                      type="button"
                      onClick={() => setCustomIcon(ic)}
                      className={`w-9 h-9 rounded-lg border text-base flex items-center justify-center transition ${
                        customIcon === ic
                          ? 'bg-amber-500/25 border-amber-400'
                          : 'bg-slate-900 border-slate-800'
                      }`}
                    >
                      {ic}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-12 gap-2">
                  <input
                    type="text"
                    maxLength={5}
                    value={customTag}
                    onChange={(e) => setCustomTag(e.target.value.toUpperCase())}
                    placeholder={t.customSyndicateTagPh}
                    className="col-span-4 h-10 rounded-xl bg-slate-900 border border-slate-700 px-2.5 text-xs font-mono-num font-bold text-white uppercase focus:outline-none focus:border-amber-400"
                  />
                  <input
                    type="text"
                    maxLength={22}
                    value={customName}
                    onChange={(e) => setCustomName(e.target.value)}
                    placeholder={t.customSyndicateNamePh}
                    className="col-span-8 h-10 rounded-xl bg-slate-900 border border-slate-700 px-3 text-xs text-white focus:outline-none focus:border-amber-400"
                  />
                </div>
                <button
                  type="submit"
                  disabled={state.balance < 50 || customTag.trim().length < 2 || customName.trim().length < 3}
                  className="w-full min-h-[40px] rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/45 text-amber-100 text-xs font-bold transition disabled:opacity-45"
                >
                  {t.createSyndicateBtn}
                </button>
              </form>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: ETERNAL MEDALS, COSMETICS & ACHIEVEMENTS */}
      {state.socialSubtab === 'medals' && (
        <div className="space-y-3">
          {/* Eternal Medals */}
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

          {/* Cosmetics Locker */}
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

          {/* Career Ladder */}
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

          {/* Collapsible Achievements */}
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
