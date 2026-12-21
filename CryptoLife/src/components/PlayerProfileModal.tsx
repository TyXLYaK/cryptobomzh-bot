import React, { useEffect, useState } from 'react';
import {
  X,
  User,
  Trophy,
  EyeOff,
  Calendar,
  MessageSquare,
  UserPlus,
  UserCheck,
  UserMinus,
  Clock,
  Gamepad2,
  Flag,
  Ban,
} from 'lucide-react';
import { ACHIEVEMENTS, CARS, HOUSING, I18N } from '../data/gameData';
import { getNameStyleClass } from '../core/nameStyles';
import type { Lang } from '../types/game';
import type { PublicPlayerProfile } from '../utils/api/socialApi';
import {
  formatUsd,
  getCareerProgress,
  getCosmeticDef,
  getLeagueProgress,
} from '../utils/gameEngine';
import { AvatarDisplay } from './AvatarDisplay';
import { SwipeSheet } from './SwipeSheet';

interface PlayerProfileModalProps {
  open: boolean;
  lang: Lang;
  profile: PublicPlayerProfile | null;
  loading: boolean;
  error: boolean;
  fallbackNick?: string;
  fallbackAvatar?: string;
  canInviteToClan?: boolean;
  isBlocked?: boolean;
  onInviteToClan?: (player: { id: string; nick: string }) => void;
  onAddFriend?: (player: { id: string; nick: string }) => void;
  onRespondFriend?: (friendshipId: string, accept: boolean, nick?: string) => void;
  onRemoveFriend?: (friendUserId: string, nick?: string) => void;
  onMessagePlayer?: (player: { id: string; nick: string; avatar: string; tag?: string }) => void;
  onToggleBlock?: (player: { id: string; nick: string }) => void;
  onReportPlayer?: (player: { id: string; nick: string }) => void;
  onClose: () => void;
}

function formatLastSeen(lastSeenAt: string | null, lang: Lang): string {
  const isEn = lang === 'en';
  if (!lastSeenAt) return isEn ? 'Offline' : 'Офлайн';
  const ts = Date.parse(lastSeenAt);
  if (!ts || Number.isNaN(ts)) return isEn ? 'Offline' : 'Офлайн';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 120) {
    return isEn ? 'Offline | just now' : 'Офлайн | только что';
  }
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) {
    return isEn ? `Offline | ${diffMin}m ago` : `Офлайн | ${diffMin} мин назад`;
  }
  const diffHrs = Math.floor(diffMin / 60);
  if (diffHrs < 24) {
    return isEn ? `Offline | ${diffHrs}h ago` : `Офлайн | ${diffHrs} ч назад`;
  }
  const diffDays = Math.floor(diffHrs / 24);
  return isEn ? `Offline | ${diffDays}d ago` : `Офлайн | ${diffDays} дн назад`;
}

function formatJoinDate(joinedAt: string | null, lang: Lang): string {
  if (!joinedAt) return '—';
  const d = new Date(joinedAt);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString(lang === 'en' ? 'en-US' : 'ru-RU', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function resolveClanShort(profile: PublicPlayerProfile, isEn: boolean): { icon: string; main: string; sub: string } {
  if (profile.customSyndicate?.tag && profile.customSyndicate?.name) {
    return {
      icon: profile.customSyndicate.icon || '🛡️',
      main: `[${profile.customSyndicate.tag}]`,
      sub: profile.customSyndicate.name,
    };
  }
  if (profile.tag) {
    return { icon: '🛡️', main: `[${profile.tag}]`, sub: isEn ? 'Clan' : 'Клан' };
  }
  return { icon: '🛡️', main: isEn ? 'None' : 'Нет', sub: isEn ? 'Free agent' : 'Свободный' };
}

export const PlayerProfileModal: React.FC<PlayerProfileModalProps> = ({
  open,
  lang,
  profile,
  loading,
  error,
  fallbackNick,
  fallbackAvatar,
  canInviteToClan = false,
  isBlocked = false,
  onInviteToClan,
  onAddFriend,
  onRespondFriend,
  onRemoveFriend,
  onMessagePlayer,
  onToggleBlock,
  onReportPlayer,
  onClose,
}) => {
  const [tab, setTab] = useState<'overview' | 'games'>('overview');

  useEffect(() => {
    if (open) setTab('overview');
  }, [open, profile?.id]);

  if (!open) return null;

  const isEn = lang === 'en';
  const t = I18N[lang];

  const cosmetic = getCosmeticDef(profile?.cosmeticId);
  const career = profile ? getCareerProgress(profile.netWorth) : null;
  const league = profile ? getLeagueProgress(profile.seasonPoints) : null;
  const activeHome = HOUSING.find((h) => h.id === profile?.housingId) || HOUSING[0];
  const activeCar = CARS.find((c) => c.id === profile?.carId) || CARS[0];
  const clanInfo = profile ? resolveClanShort(profile, isEn) : null;

  return (
    <div
      onClick={(e) => e.target === e.currentTarget && onClose()}
      className="fixed inset-0 z-[70] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <SwipeSheet
        onClose={onClose}
        className="w-full sm:max-w-md max-h-[86vh] rounded-t-3xl sm:rounded-2xl bg-[#0c101b] border border-slate-700/90 flex flex-col overflow-hidden"
      >
        {/* Top Bar */}
        <div className="px-4 py-3 bg-[#070a12] border-b border-slate-800 flex items-center justify-between gap-2 shrink-0">
          <div className="font-bold text-sm text-white flex items-center gap-2 min-w-0">
            <User className="w-4 h-4 text-sky-400 shrink-0" />
            <span className="truncate">{isEn ? 'Player Profile' : 'Профиль игрока'}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isEn ? 'Close' : 'Закрыть'}
            className="w-9 h-9 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center shrink-0 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3 overflow-y-auto custom-scroll">
          {loading && !profile ? (
            <div className="space-y-3.5 py-2">
              <div className="flex items-center gap-3">
                <div className="w-14 h-14 rounded-2xl bg-slate-900 border border-slate-800 flex items-center justify-center shrink-0 overflow-hidden">
                  {fallbackAvatar ? (
                    <AvatarDisplay avatar={fallbackAvatar} emojiClassName="text-3xl" />
                  ) : (
                    <div className="w-6 h-6 rounded-full bg-slate-800" />
                  )}
                </div>
                <div className="min-w-0 flex-1 space-y-2">
                  <div className="text-base font-extrabold text-white truncate">
                    {fallbackNick || (isEn ? 'Loading...' : 'Загрузка...')}
                  </div>
                  <div className="h-3 w-36 rounded bg-slate-800/80" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="h-20 rounded-xl bg-[#070a12] border border-slate-800/80" />
                <div className="h-20 rounded-xl bg-[#070a12] border border-slate-800/80" />
                <div className="h-20 rounded-xl bg-[#070a12] border border-slate-800/80" />
                <div className="h-20 rounded-xl bg-[#070a12] border border-slate-800/80" />
              </div>
            </div>
          ) : error || !profile ? (
            <div className="py-8 text-center space-y-2">
              <div className="text-2xl">📡</div>
              <div className="text-sm font-bold text-white">
                {isEn ? 'Could not load profile' : 'Не удалось загрузить профиль'}
              </div>
              <p className="text-xs text-slate-400">
                {isEn
                  ? 'The player has not synced yet or the server is temporarily unreachable.'
                  : 'Игрок ещё не синхронизировался или сервер временно недоступен.'}
              </p>
            </div>
          ) : profile.hidden ? (
            <div className="py-6 text-center space-y-2.5">
              <div className="w-16 h-16 mx-auto rounded-2xl bg-slate-900 border border-slate-700 flex items-center justify-center text-3xl">
                🕵️
              </div>
              <div className="text-base font-extrabold text-white">
                {isEn ? 'Hidden Trader' : 'Скрытый трейдер'}
              </div>
              <div className="inline-flex items-center justify-center gap-1.5 text-xs text-amber-200/90">
                <EyeOff className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {isEn ? 'This player hid their profile stats' : 'Игрок скрыл свой профиль и статус'}
                </span>
              </div>
              <div className="pt-2 text-xs font-mono-num text-slate-400">
                {isEn ? `Season #${profile.seasonNumber}` : `Сезон #${profile.seasonNumber}`} |{' '}
                <span className="text-emerald-400 font-bold">
                  {profile.seasonPoints.toLocaleString('en-US')} pts
                </span>
              </div>
            </div>
          ) : (
            <>
              {/* Identity Banner with Real Online/Offline Indicator */}
              <div className="flex items-center gap-3">
                <div
                  className={`relative w-14 h-14 rounded-2xl bg-slate-900 border flex items-center justify-center shrink-0 ${cosmetic.ringClass}`}
                >
                  <span className="w-full h-full rounded-[inherit] overflow-hidden block">
                    <AvatarDisplay avatar={profile.avatar} emojiClassName="text-3xl" alt={profile.nick} />
                  </span>
                  <span
                    title={profile.isOnline ? (isEn ? 'Online' : 'Онлайн') : (isEn ? 'Offline' : 'Офлайн')}
                    className={`absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full ring-2 ring-[#0c101b] ${
                      profile.isOnline ? 'bg-emerald-400' : 'bg-slate-500'
                    }`}
                  />
                </div>

                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className={`text-base font-extrabold truncate ${getNameStyleClass(profile.nameStyleId)}`}>
                      {profile.nick}
                    </span>
                    {profile.tag && (
                      <span className={`text-xs font-extrabold font-mono-num shrink-0 ${cosmetic.accentTextClass}`}>
                        [{profile.tag}]
                      </span>
                    )}
                  </div>

                  {/* Live Online / Offline Status Line */}
                  <div className="flex items-center gap-1.5 text-xs">
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        profile.isOnline ? 'bg-emerald-400' : 'bg-slate-500'
                      }`}
                    />
                    <span
                      className={`font-semibold truncate ${
                        profile.isOnline ? 'text-emerald-400' : 'text-slate-400'
                      }`}
                    >
                      {profile.isOnline
                        ? isEn
                          ? 'Online'
                          : 'Онлайн'
                        : formatLastSeen(profile.lastSeenAt, lang)}
                    </span>
                  </div>

                  {career && league && (
                    <div className="text-[11px] text-slate-300 truncate">
                      {career.current.icon} {isEn ? career.current.enTitle : career.current.ruTitle}
                      <span className="mx-1.5 text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
                      {t.dayLabel} {profile.day}
                    </div>
                  )}
                </div>
              </div>

              {/* 2-Tab Underline Switcher */}
              <div className="grid grid-cols-2 border-b border-slate-800/90">
                <button
                  type="button"
                  onClick={() => setTab('overview')}
                  className={`relative min-h-[36px] rounded-t-lg text-xs font-extrabold transition ${
                    tab === 'overview'
                      ? 'text-white bg-white/[0.055] after:absolute after:inset-x-3 after:bottom-0 after:h-[2.5px] after:rounded-full after:bg-sky-400'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {isEn ? 'Overview' : 'Обзор'}
                </button>
                <button
                  type="button"
                  onClick={() => setTab('games')}
                  className={`relative min-h-[36px] rounded-t-lg text-xs font-extrabold transition ${
                    tab === 'games'
                      ? 'text-white bg-white/[0.055] after:absolute after:inset-x-3 after:bottom-0 after:h-[2.5px] after:rounded-full after:bg-sky-400'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {isEn ? 'Mini-Games & Medals' : 'Мини-игры и медали'}
                </button>
              </div>

              {tab === 'overview' ? (
                <>
                  {/* Core Stats 2x2 Grid */}
                  <div className="grid grid-cols-2 gap-2 font-mono-num">
                    <div className="rounded-xl bg-[#070a12] border border-slate-800/80 p-3 space-y-0.5">
                      <div className="text-[11px] text-slate-400">{t.netWorthLabel}</div>
                      <div className="text-base font-extrabold text-emerald-400">
                        {formatUsd(profile.netWorth, 0)}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {isEn ? 'Peak:' : 'Пик:'}{' '}
                        <span className="text-slate-200">{formatUsd(profile.peakNetWorth, 0)}</span>
                      </div>
                    </div>

                    <div className="rounded-xl bg-[#070a12] border border-slate-800/80 p-3 space-y-0.5">
                      <div className="text-[11px] text-slate-400">
                        {isEn ? `Season #${profile.seasonNumber}` : `Сезон #${profile.seasonNumber}`}
                      </div>
                      <div className="text-base font-extrabold text-sky-300">
                        {profile.seasonPoints.toLocaleString('en-US')} pts
                      </div>
                      {league && (
                        <div className="text-[11px] text-slate-300 truncate">
                          {league.current.icon} {isEn ? league.current.enTitle : league.current.ruTitle}
                        </div>
                      )}
                    </div>

                    <div className="rounded-xl bg-[#070a12] border border-slate-800/80 p-3 space-y-0.5">
                      <div className="text-[11px] text-slate-400">{isEn ? 'Trading' : 'Торговля'}</div>
                      <div className="text-base font-extrabold text-white">
                        {profile.tradesCount}{' '}
                        <span className="text-xs font-semibold text-slate-400">{isEn ? 'trades' : 'сд.'}</span>
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {isEn ? 'Fut:' : 'Фьюч:'} {profile.futuresOpened} | P2P: {profile.p2pDealsCount}
                      </div>
                    </div>

                    <div className="rounded-xl bg-[#070a12] border border-slate-800/80 p-3 space-y-0.5">
                      <div className="text-[11px] text-slate-400">{isEn ? 'Progress' : 'Прогресс'}</div>
                      <div className="text-base font-extrabold text-amber-300">
                        {profile.achievementsCount}/{ACHIEVEMENTS.length}{' '}
                        <span className="text-xs font-semibold text-slate-400">{isEn ? 'ach.' : 'дост.'}</span>
                      </div>
                      <div className="text-[11px] text-slate-400">
                        🎖️ {profile.seasonMedals.length} | 🔥 {profile.loginStreak}
                        {isEn ? 'd' : 'д'}
                      </div>
                    </div>
                  </div>

                  {/* Compact 3-Column Asset Tiles */}
                  <div className="grid grid-cols-3 gap-2">
                    <div className="rounded-xl bg-[#070a12] border border-slate-800/80 p-2.5 text-center space-y-1">
                      <div className="text-lg leading-none">{clanInfo?.icon}</div>
                      <div className="text-[10px] text-slate-400">{t.navClan}</div>
                      <div className="text-[11px] font-bold text-white truncate">{clanInfo?.main}</div>
                      <div className="text-[10px] text-slate-500 truncate">{clanInfo?.sub}</div>
                    </div>

                    <div className="rounded-xl bg-[#070a12] border border-slate-800/80 p-2.5 text-center space-y-1">
                      <div className="text-lg leading-none">{activeHome.icon}</div>
                      <div className="text-[10px] text-slate-400">{t.housingTitle}</div>
                      <div className="text-[11px] font-bold text-white leading-tight line-clamp-2">
                        {isEn ? activeHome.enName : activeHome.ruName}
                      </div>
                    </div>

                    <div className="rounded-xl bg-[#070a12] border border-slate-800/80 p-2.5 text-center space-y-1">
                      <div className="text-lg leading-none">{activeCar.icon}</div>
                      <div className="text-[10px] text-slate-400">{t.carsTitle}</div>
                      <div className="text-[11px] font-bold text-white leading-tight line-clamp-2">
                        {isEn ? activeCar.enName : activeCar.ruName}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between px-1 text-[11px] text-slate-400">
                    <span className="flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-slate-500" />
                      <span>{isEn ? 'In game since' : 'В игре с'}</span>
                    </span>
                    <span className="font-mono-num text-slate-300">{formatJoinDate(profile.joinedAt, lang)}</span>
                  </div>
                </>
              ) : (
                <>
                  {/* Mini-Games 3-Column Visual Cards (Racing, Mafia, Battleship) */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between px-0.5 text-xs">
                      <span className="font-extrabold text-white flex items-center gap-1.5">
                        <Gamepad2 className="w-3.5 h-3.5 text-indigo-400" />
                        <span>{isEn ? 'Mini-Games' : 'Мини-игры'}</span>
                      </span>
                      <span className="text-[11px] font-mono-num font-bold text-amber-300 flex items-center gap-1">
                        <Trophy className="w-3 h-3" />
                        <span>
                          {isEn ? 'Tournaments:' : 'Турниры:'} {profile.tournamentWins ?? 0}
                          {(profile.tournamentPodiums ?? 0) > 0 ? ` · 🏅${profile.tournamentPodiums}` : ''}
                        </span>
                      </span>
                    </div>

                    {(() => {
                      const fmtWr = (wins: number, games: number) =>
                        games > 0 ? `${Math.min(100, Math.round((wins / games) * 100))}%` : '—';
                      const rWins = Math.max(0, Math.floor(Number(profile.raceWins) || 0));
                      const rGames = Math.max(rWins, Math.floor(Number(profile.raceGames) || 0));
                      const rPodiums = Math.max(rWins, Math.floor(Number(profile.racePodiums) || 0));
                      const mWins = Math.max(0, Math.floor(Number(profile.mafiaWins) || 0));
                      const mGames = Math.max(mWins, Math.floor(Number(profile.mafiaGames) || 0));
                      const bWins = Math.max(0, Math.floor(Number(profile.battleshipWins) || 0));
                      const bGames = Math.max(bWins, Math.floor(Number(profile.battleshipGames) || 0));

                      return (
                        <div className="grid grid-cols-3 gap-2 font-mono-num">
                          <div className="rounded-xl bg-[#070a12] border border-amber-500/25 p-2.5 text-center space-y-1">
                            <div className="text-lg leading-none">🏎️</div>
                            <div className="text-[10px] font-bold text-amber-200">{isEn ? 'Racing' : 'Гонки'}</div>
                            <div className="text-base font-extrabold text-white leading-tight">{rWins}</div>
                            <div className="text-[10px] text-slate-400 leading-tight">
                              {rGames} {isEn ? 'g.' : 'игр'} ·{' '}
                              <span className={rGames > 0 ? 'text-emerald-300 font-bold' : 'text-slate-500'}>
                                {fmtWr(rWins, rGames)}
                              </span>
                            </div>
                            <div className="text-[9.5px] text-amber-300/90 font-bold leading-tight">
                              🏅{rPodiums} · {profile.raceMmr || 1000}
                            </div>
                          </div>

                          <div className="rounded-xl bg-[#070a12] border border-fuchsia-500/25 p-2.5 text-center space-y-1">
                            <div className="text-lg leading-none">🎭</div>
                            <div className="text-[10px] font-bold text-fuchsia-200">{isEn ? 'Mafia' : 'Мафия'}</div>
                            <div className="text-base font-extrabold text-white leading-tight">{mWins}</div>
                            <div className="text-[10px] text-slate-400 leading-tight">
                              {mGames} {isEn ? 'g.' : 'игр'} ·{' '}
                              <span className={mGames > 0 ? 'text-emerald-300 font-bold' : 'text-slate-500'}>
                                {fmtWr(mWins, mGames)}
                              </span>
                            </div>
                            <div className="text-[9.5px] text-slate-500 leading-tight">
                              {isEn ? 'win rate' : 'побед'}
                            </div>
                          </div>

                          <div className="rounded-xl bg-[#070a12] border border-sky-500/25 p-2.5 text-center space-y-1">
                            <div className="text-lg leading-none">⚓</div>
                            <div className="text-[10px] font-bold text-sky-200">{isEn ? 'Battleship' : 'Морской бой'}</div>
                            <div className="text-base font-extrabold text-white leading-tight">{bWins}</div>
                            <div className="text-[10px] text-slate-400 leading-tight">
                              {bGames} {isEn ? 'g.' : 'игр'} ·{' '}
                              <span className={bGames > 0 ? 'text-emerald-300 font-bold' : 'text-slate-500'}>
                                {fmtWr(bWins, bGames)}
                              </span>
                            </div>
                            <div className="text-[9.5px] text-slate-500 leading-tight">
                              PvP
                            </div>
                          </div>
                        </div>
                      );
                    })()}
                  </div>

                  {/* Season Medals Showcase */}
                  <div className="rounded-xl bg-[#070a12] border border-slate-800/80 p-3 space-y-2">
                    <div className="flex items-center justify-between text-xs font-extrabold text-white">
                      <span>{t.eternalMedalsTitle}</span>
                      <span className="font-mono-num text-amber-300">{profile.seasonMedals.length}</span>
                    </div>
                    {profile.seasonMedals.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5">
                        {profile.seasonMedals.slice(0, 12).map((m) => (
                          <span
                            key={m.id}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 border border-amber-500/30 text-[11px] text-amber-200 font-mono-num"
                          >
                            <span>{m.icon}</span>
                            <span>
                              S{m.season} #{m.rank}
                            </span>
                          </span>
                        ))}
                      </div>
                    ) : (
                      <div className="text-[11px] text-slate-400">
                        {isEn ? 'No eternal medals yet.' : 'Вечных медалей пока нет.'}
                      </div>
                    )}
                  </div>
                </>
              )}
            </>
          )}

          {profile && !profile.isSelf && /^\d+$/.test(profile.id) && (
            <div className="space-y-2">
              {canInviteToClan &&
                !profile.hidden &&
                onInviteToClan && (() => {
                  const targetInClan = Boolean(profile.tag || profile.customSyndicate);
                  return (
                    <button
                      type="button"
                      disabled={targetInClan}
                      onClick={() => {
                        if (targetInClan) return;
                        onInviteToClan({ id: profile.id, nick: profile.nick });
                        onClose();
                      }}
                      className={`w-full min-h-[44px] rounded-xl border text-xs font-extrabold flex items-center justify-center gap-2 transition ${
                        targetInClan
                          ? 'bg-slate-800/75 border-slate-700/80 text-slate-500 cursor-not-allowed'
                          : 'bg-emerald-600/25 hover:bg-emerald-600/35 border-emerald-400/50 text-emerald-100 active:scale-[0.99]'
                      }`}
                    >
                      <UserPlus className="w-4 h-4" />
                      <span>
                        {targetInClan
                          ? isEn
                            ? 'Invite to Clan (Already in Clan)'
                            : 'Пригласить в клан (уже в клане)'
                          : isEn
                            ? 'Invite to Clan'
                            : 'Пригласить в клан'}
                      </span>
                    </button>
                  );
                })()}

              {profile.friendStatus === 'friend' && onRemoveFriend ? (
                <button
                  type="button"
                  onClick={() => onRemoveFriend(profile.id, profile.nick)}
                  className="w-full min-h-[42px] rounded-xl bg-emerald-500/15 hover:bg-rose-500/15 border border-emerald-400/40 hover:border-rose-400/45 text-emerald-100 hover:text-rose-200 text-xs font-extrabold flex items-center justify-center gap-2 transition active:scale-[0.99] group"
                >
                  <UserCheck className="w-4 h-4 group-hover:hidden" />
                  <UserMinus className="w-4 h-4 hidden group-hover:block" />
                  <span className="group-hover:hidden">{isEn ? 'In Friends' : 'В друзьях'}</span>
                  <span className="hidden group-hover:inline">
                    {isEn ? 'Remove Friend' : 'Удалить из друзей'}
                  </span>
                </button>
              ) : profile.friendStatus === 'incoming' && profile.friendshipId && onRespondFriend ? (
                <button
                  type="button"
                  onClick={() => onRespondFriend(profile.friendshipId!, true, profile.nick)}
                  className="w-full min-h-[42px] rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold flex items-center justify-center gap-2 transition active:scale-[0.99]"
                >
                  <UserPlus className="w-4 h-4" />
                  <span>{isEn ? 'Accept Friend Request' : 'Принять в друзья'}</span>
                </button>
              ) : profile.friendStatus === 'outgoing' ? (
                <div className="w-full min-h-[40px] rounded-xl bg-slate-900 border border-slate-700 text-slate-300 text-xs font-bold flex items-center justify-center gap-2">
                  <Clock className="w-3.5 h-3.5 text-slate-400" />
                  <span>{isEn ? 'Friend Request Sent' : 'Заявка в друзья отправлена'}</span>
                </div>
              ) : onAddFriend ? (
                <button
                  type="button"
                  onClick={() => onAddFriend({ id: profile.id, nick: profile.nick })}
                  className="w-full min-h-[42px] rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/50 text-emerald-100 text-xs font-extrabold flex items-center justify-center gap-2 transition active:scale-[0.99]"
                >
                  <UserPlus className="w-4 h-4" />
                  <span>{isEn ? 'Add Friend' : 'Добавить в друзья'}</span>
                </button>
              ) : null}

              {onMessagePlayer && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onMessagePlayer({
                      id: profile.id,
                      nick: profile.nick,
                      avatar: profile.avatar,
                      tag: profile.tag || undefined,
                    });
                  }}
                  className="w-full min-h-[44px] rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-extrabold flex items-center justify-center gap-2 transition active:scale-[0.99]"
                >
                  <MessageSquare className="w-4 h-4" />
                  <span>{isEn ? 'Send Direct Message' : 'Написать в ЛС'}</span>
                </button>
              )}

              {(onReportPlayer || onToggleBlock) && (
                <div className="grid grid-cols-2 gap-2 pt-0.5">
                  {onReportPlayer && (
                    <button
                      type="button"
                      onClick={() => {
                        onReportPlayer({ id: profile.id, nick: profile.nick });
                        onClose();
                      }}
                      className="min-h-[40px] px-3 rounded-xl bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/35 text-amber-200 text-[11px] font-bold flex items-center justify-center gap-1.5 transition active:scale-[0.99]"
                    >
                      <Flag className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                      <span>{isEn ? 'Report' : 'Пожаловаться'}</span>
                    </button>
                  )}
                  {onToggleBlock && (
                    <button
                      type="button"
                      onClick={() => onToggleBlock({ id: profile.id, nick: profile.nick })}
                      className={`min-h-[40px] px-3 rounded-xl border text-[11px] font-bold flex items-center justify-center gap-1.5 transition active:scale-[0.99] ${
                        isBlocked
                          ? 'bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-400/45 text-emerald-200'
                          : 'bg-rose-500/10 hover:bg-rose-500/20 border-rose-500/35 text-rose-200'
                      }`}
                    >
                      <Ban className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        {isBlocked
                          ? isEn
                            ? 'Unblock'
                            : 'Разблокировать'
                          : isEn
                            ? 'Block'
                            : 'Заблокировать'}
                      </span>
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </SwipeSheet>
    </div>
  );
};
