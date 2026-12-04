import React from 'react';
import { X, User, Shield, Home, Car, Trophy, EyeOff, Calendar, MessageSquare, UserPlus, Gamepad2 } from 'lucide-react';
import { ACHIEVEMENTS, CARS, HOUSING, I18N } from '../data/gameData';
import type { Lang } from '../types/game';
import type { PublicPlayerProfile } from '../utils/api';
import {
  formatUsd,
  getCareerProgress,
  getCosmeticDef,
  getLeagueProgress,
} from '../utils/gameEngine';
import { AvatarDisplay } from './AvatarDisplay';

interface PlayerProfileModalProps {
  open: boolean;
  lang: Lang;
  profile: PublicPlayerProfile | null;
  loading: boolean;
  error: boolean;
  fallbackNick?: string;
  fallbackAvatar?: string;
  canInviteToClan?: boolean;
  onInviteToClan?: (player: { id: string; nick: string }) => void;
  onMessagePlayer?: (player: { id: string; nick: string; avatar: string; tag?: string }) => void;
  onClose: () => void;
}

function formatLastSeen(lastSeenAt: string | null, lang: Lang): string {
  const isEn = lang === 'en';
  if (!lastSeenAt) return isEn ? 'Offline' : 'Офлайн';
  const ts = Date.parse(lastSeenAt);
  if (!ts || Number.isNaN(ts)) return isEn ? 'Offline' : 'Офлайн';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 120) {
    return isEn ? 'Offline · just now' : 'Офлайн · только что';
  }
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) {
    return isEn ? `Offline · ${diffMin}m ago` : `Офлайн · ${diffMin} мин назад`;
  }
  const diffHrs = Math.floor(diffMin / 60);
  if (diffHrs < 24) {
    return isEn ? `Offline · ${diffHrs}h ago` : `Офлайн · ${diffHrs} ч назад`;
  }
  const diffDays = Math.floor(diffHrs / 24);
  return isEn ? `Offline · ${diffDays}d ago` : `Офлайн · ${diffDays} дн назад`;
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

function resolveClanLabel(profile: PublicPlayerProfile, isEn: boolean): string {
  if (profile.customSyndicate?.tag && profile.customSyndicate?.name) {
    return `${profile.customSyndicate.icon || '🛡️'} [${profile.customSyndicate.tag}] ${profile.customSyndicate.name}`;
  }
  if (profile.tag) {
    return `🛡️ [${profile.tag}]`;
  }
  return isEn ? 'Free agent' : 'Без клана';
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
  onInviteToClan,
  onMessagePlayer,
  onClose,
}) => {
  if (!open) return null;

  const isEn = lang === 'en';
  const t = I18N[lang];

  const cosmetic = getCosmeticDef(profile?.cosmeticId);
  const career = profile ? getCareerProgress(profile.netWorth) : null;
  const league = profile ? getLeagueProgress(profile.seasonPoints) : null;
  const activeHome = HOUSING.find((h) => h.id === profile?.housingId) || HOUSING[0];
  const activeCar = CARS.find((c) => c.id === profile?.carId) || CARS[0];

  return (
    <div
      onClick={(e) => e.target === e.currentTarget && onClose()}
      className="fixed inset-0 z-[70] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full sm:max-w-md max-h-[86vh] rounded-t-3xl sm:rounded-2xl bg-[#0c101b] border border-slate-700/90 flex flex-col overflow-hidden">
        {/* Top Bar */}
        <div className="px-4 py-3 bg-[#070a12] border-b border-slate-800 flex items-center justify-between gap-2">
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

        <div className="p-4 space-y-3.5 overflow-y-auto custom-scroll">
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
                {isEn ? `Season #${profile.seasonNumber}` : `Сезон #${profile.seasonNumber}`} ·{' '}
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
                    <span className="text-base font-extrabold text-white truncate">{profile.nick}</span>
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
                      <span className="text-slate-600 mx-1.5" aria-hidden="true">·</span>
                      {t.dayLabel} {profile.day}
                    </div>
                  )}
                </div>
              </div>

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
                    {isEn ? 'Fut:' : 'Фьюч:'} {profile.futuresOpened} · P2P: {profile.p2pDealsCount}
                  </div>
                </div>

                <div className="rounded-xl bg-[#070a12] border border-slate-800/80 p-3 space-y-0.5">
                  <div className="text-[11px] text-slate-400">{isEn ? 'Progress' : 'Прогресс'}</div>
                  <div className="text-base font-extrabold text-amber-300">
                    {profile.achievementsCount}/{ACHIEVEMENTS.length}{' '}
                    <span className="text-xs font-semibold text-slate-400">{isEn ? 'ach.' : 'дост.'}</span>
                  </div>
                  <div className="text-[11px] text-slate-400">
                    🎖️ {profile.seasonMedals.length} · 🔥 {profile.loginStreak}
                    {isEn ? 'd' : 'д'}
                  </div>
                </div>
              </div>

              {/* Lifestyle & Clan Hairline List */}
              <div className="divide-y divide-slate-800/70 border-y border-slate-800/80 text-xs">
                <div className="py-2 flex items-center justify-between gap-2">
                  <span className="text-slate-400 flex items-center gap-1.5 shrink-0">
                    <Shield className="w-3.5 h-3.5 text-sky-400" />
                    <span>{t.navClan}</span>
                  </span>
                  <span className="font-semibold text-white truncate">{resolveClanLabel(profile, isEn)}</span>
                </div>

                <div className="py-2 flex items-center justify-between gap-2">
                  <span className="text-slate-400 flex items-center gap-1.5 shrink-0">
                    <Home className="w-3.5 h-3.5 text-emerald-400" />
                    <span>{t.housingTitle}</span>
                  </span>
                  <span className="font-semibold text-white truncate">
                    {activeHome.icon} {isEn ? activeHome.enName : activeHome.ruName}
                  </span>
                </div>

                <div className="py-2 flex items-center justify-between gap-2">
                  <span className="text-slate-400 flex items-center gap-1.5 shrink-0">
                    <Car className="w-3.5 h-3.5 text-amber-300" />
                    <span>{t.carsTitle}</span>
                  </span>
                  <span className="font-semibold text-white truncate">
                    {activeCar.icon} {isEn ? activeCar.enName : activeCar.ruName}
                  </span>
                </div>

                <div className="py-2 flex items-center justify-between gap-2">
                  <span className="text-slate-400 flex items-center gap-1.5 shrink-0">
                    <Trophy className="w-3.5 h-3.5 text-amber-400" />
                    <span>{isEn ? 'Daily tournament wins' : 'Победы в турнирах дня'}</span>
                  </span>
                  <span className="font-bold font-mono-num text-amber-300">
                    {profile.dailyTournamentWins}
                  </span>
                </div>

                <div className="py-2 flex items-center justify-between gap-2">
                  <span className="text-slate-400 flex items-center gap-1.5 shrink-0">
                    <Gamepad2 className="w-3.5 h-3.5 text-indigo-400" />
                    <span>{isEn ? 'Mini-game wins' : 'Победы в мини-играх'}</span>
                  </span>
                  <span className="font-bold font-mono-num text-indigo-200">
                    🎭 {profile.mafiaWins || 0} · ⚓ {profile.battleshipWins || 0}
                  </span>
                </div>

                <div className="py-2 flex items-center justify-between gap-2">
                  <span className="text-slate-400 flex items-center gap-1.5 shrink-0">
                    <Calendar className="w-3.5 h-3.5 text-slate-400" />
                    <span>{isEn ? 'In game since' : 'В игре с'}</span>
                  </span>
                  <span className="font-mono-num text-slate-300">{formatJoinDate(profile.joinedAt, lang)}</span>
                </div>
              </div>

              {/* Season Medals Showcase */}
              {profile.seasonMedals.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold text-slate-400">
                    {t.eternalMedalsTitle} ({profile.seasonMedals.length})
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {profile.seasonMedals.slice(0, 6).map((m) => (
                      <span
                        key={m.id}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#070a12] border border-amber-500/30 text-[11px] text-amber-200 font-mono-num"
                      >
                        <span>{m.icon}</span>
                        <span>
                          S{m.season} #{m.rank}
                        </span>
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}

          {profile && !profile.isSelf && /^\d+$/.test(profile.id) && (
            <div className="space-y-2">
              {canInviteToClan &&
                !profile.hidden &&
                !profile.tag &&
                !profile.customSyndicate &&
                onInviteToClan && (
                  <button
                    type="button"
                    onClick={() => {
                      onInviteToClan({ id: profile.id, nick: profile.nick });
                      onClose();
                    }}
                    className="w-full min-h-[44px] rounded-xl bg-emerald-600/25 hover:bg-emerald-600/35 border border-emerald-400/50 text-emerald-100 text-xs font-extrabold flex items-center justify-center gap-2 transition active:scale-[0.99]"
                  >
                    <UserPlus className="w-4 h-4" />
                    <span>{isEn ? 'Invite to Clan' : 'Пригласить в клан'}</span>
                  </button>
                )}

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
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
