import React, { useCallback, useEffect, useState } from 'react';
import { ArrowRight, Clock, Crown, Flame, RefreshCw, Sparkles, Swords, Trophy, Users } from 'lucide-react';
import type { ClanActiveTournamentResponseDto, TournamentTier } from '../../core/tournaments';
import type { GameState } from '../../types/game';
import { fetchClanActiveTournament } from '../../utils/api/tournamentsApi';
import { AvatarDisplay } from '../AvatarDisplay';

interface ClanWarViewProps {
  state: GameState;
  inClan: boolean;
  onOpenTournaments?: () => void;
  onInspectPlayer?: (player: {
    id: string;
    nick: string;
    avatar: string;
    isPlayer: boolean;
    isOnline?: boolean;
    tag?: string;
  }) => void;
}

function fmtUsd(val: number): string {
  const n = Math.max(0, Number(val) || 0);
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(2)}M`;
  return `$${Math.round(n).toLocaleString('en-US')}`;
}

function fmtSignedUsd(val: number): string {
  const n = Number(val) || 0;
  const abs = Math.abs(n);
  const formatted =
    abs >= 1_000_000
      ? `$${(abs / 1_000_000).toFixed(2)}M`
      : `$${Math.round(abs).toLocaleString('en-US')}`;
  if (n > 0) return `+${formatted}`;
  if (n < 0) return `-${formatted}`;
  return '$0';
}

function fmtCountdown(endsAtIso: string, nowMs: number, en: boolean): string {
  const endMs = Date.parse(endsAtIso) || 0;
  const diff = Math.max(0, endMs - nowMs);
  if (diff <= 0) return en ? 'Finished' : 'Завершён';
  const totalSec = Math.floor(diff / 1000);
  const days = Math.floor(totalSec / 86400);
  const hrs = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (days > 0) return en ? `${days}d ${hrs}h` : `${days}д ${hrs}ч`;
  return `${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
}

function fmtBracketRange(minWorth: number, maxWorthExclusive: number | null, en: boolean): string {
  if (maxWorthExclusive === null) return `${fmtUsd(minWorth)}+`;
  if (minWorth <= 0) return en ? `up to ${fmtUsd(maxWorthExclusive)}` : `до ${fmtUsd(maxWorthExclusive)}`;
  return `${fmtUsd(minWorth)} – ${fmtUsd(maxWorthExclusive)}`;
}

function tierTheme(tier: TournamentTier) {
  if (tier === 'rookie') {
    return {
      cardBg: 'bg-[linear-gradient(135deg,rgba(16,185,129,0.14)_0%,rgba(12,16,27,0.98)_55%,#0c101b_100%)]',
      border: 'border-emerald-500/40',
      iconBox: 'bg-emerald-500/18 border-emerald-400/45 shadow-[0_0_16px_rgba(16,185,129,0.18)]',
      icon: <Sparkles className="w-5 h-5 text-emerald-300" />,
      badge: 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200',
      accentText: 'text-emerald-300',
    };
  }
  if (tier === 'mid') {
    return {
      cardBg: 'bg-[linear-gradient(135deg,rgba(56,189,248,0.15)_0%,rgba(12,16,27,0.98)_55%,#0c101b_100%)]',
      border: 'border-sky-500/40',
      iconBox: 'bg-sky-500/18 border-sky-400/45 shadow-[0_0_16px_rgba(56,189,248,0.2)]',
      icon: <Flame className="w-5 h-5 text-sky-300" />,
      badge: 'bg-sky-500/15 border-sky-400/35 text-sky-200',
      accentText: 'text-sky-300',
    };
  }
  return {
    cardBg: 'bg-[linear-gradient(135deg,rgba(251,191,36,0.18)_0%,rgba(28,20,10,0.8)_45%,#0c101b_100%)]',
    border: 'border-amber-400/45',
    iconBox: 'bg-amber-500/20 border-amber-300/50 shadow-[0_0_18px_rgba(251,191,36,0.22)]',
    icon: <Crown className="w-5 h-5 text-amber-300" />,
    badge: 'bg-amber-500/15 border-amber-300/40 text-amber-200',
    accentText: 'text-amber-300',
  };
}

export const ClanWarView: React.FC<ClanWarViewProps> = ({
  state,
  inClan,
  onOpenTournaments,
  onInspectPlayer,
}) => {
  const en = state.lang === 'en';
  const [data, setData] = useState<ClanActiveTournamentResponseDto | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const load = useCallback(async (isManual = false) => {
    if (isManual) setRefreshing(true);
    const res = await fetchClanActiveTournament();
    if (res) setData(res);
    setLoading(false);
    setRefreshing(false);
  }, []);

  useEffect(() => {
    void load(false);
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    const poll = window.setInterval(() => void load(false), 30_000);
    return () => {
      window.clearInterval(timer);
      window.clearInterval(poll);
    };
  }, [load, inClan]);

  if (loading) {
    return (
      <div className="space-y-3 pt-0.5 animate-pulse">
        <div className="h-[118px] rounded-2xl bg-[#0c101b] border border-slate-800/80" />
        <div className="h-[160px] rounded-2xl bg-[#0c101b] border border-slate-800/80" />
      </div>
    );
  }

  // Not in a clan or not registered in an active clan tournament
  if (!inClan || !data?.registered || !data.tournament) {
    return (
      <div className="pt-0.5">
        <div className="rounded-2xl bg-[linear-gradient(155deg,rgba(16,185,129,0.08)_0%,rgba(12,16,27,0.98)_50%,#0c101b_100%)] border border-slate-800/90 p-5 text-center space-y-3.5">
          <div className="w-12 h-12 rounded-2xl bg-[#070a12] border border-slate-800 flex items-center justify-center mx-auto">
            <Trophy className="w-6 h-6 text-slate-400" />
          </div>
          <div className="space-y-1">
            <h3 className="text-sm font-extrabold text-white">
              {inClan
                ? en
                  ? 'Not registered in a tournament'
                  : 'В данный момент вы не участвуете в турнире'
                : en
                  ? 'Join a clan for clan tournaments'
                  : 'Вступите в клан для участия в турнирах'}
            </h3>
            <p className="text-xs text-slate-400 max-w-xs mx-auto leading-relaxed">
              {inClan
                ? en
                  ? 'A Leader, Deputy, or Recruiter can register your clan in the Tournaments tab.'
                  : 'Заявить клан в подходящую лигу может Глава, Заместитель или Вербовщик во вкладке «Турниры».'
                : en
                  ? 'Join or create a clan to compete together for treasury cash, stars, and Season Pass points.'
                  : 'Вступите или создайте клан, чтобы вместе бороться за казну, звёзды и очки сезона.'}
            </p>
          </div>

          <div className="flex items-center justify-center gap-2 pt-1">
            {onOpenTournaments && (
              <button
                type="button"
                onClick={onOpenTournaments}
                className="min-h-[40px] px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black inline-flex items-center gap-1.5 transition active:scale-[0.98]"
              >
                <Swords className="w-3.5 h-3.5" />
                <span>{en ? 'Open Tournaments' : 'Открыть турниры'}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => void load(true)}
              disabled={refreshing}
              className="w-10 h-10 rounded-xl bg-[#070a12] hover:bg-slate-800 border border-slate-800 text-slate-300 flex items-center justify-center shrink-0 transition active:scale-95"
              aria-label={en ? 'Refresh' : 'Обновить'}
            >
              <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>
      </div>
    );
  }

  const tour = data.tournament;
  const theme = tierTheme(tour.tier);
  const topPrize = tour.rewards[0];
  const members = data.members;

  return (
    <div className="space-y-3 pt-0.5">
      {/* Registered Clan Tournament Banner */}
      <div className={`rounded-2xl border overflow-hidden ${theme.cardBg} ${theme.border}`}>
        <div className="p-3.5 space-y-3">
          <div className="flex items-start justify-between gap-2.5">
            <div className="flex items-center gap-3 min-w-0">
              <div
                className={`w-11 h-11 rounded-xl border flex items-center justify-center shrink-0 ${theme.iconBox}`}
              >
                {theme.icon}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className={`px-2 py-0.5 rounded-md border text-[10px] font-extrabold uppercase tracking-wide ${theme.badge}`}>
                    {en ? tour.badgeEn : tour.badgeRu}
                  </span>
                  <span className="text-[11px] font-mono-num text-slate-400">
                    {fmtBracketRange(tour.minWorth, tour.maxWorthExclusive, en)}
                  </span>
                </div>
                <h3 className="text-[15px] font-black text-white leading-tight truncate mt-1">
                  {en ? tour.titleEn : tour.titleRu}
                </h3>
              </div>
            </div>

            <button
              type="button"
              onClick={() => void load(true)}
              disabled={refreshing}
              className="w-8 h-8 rounded-xl bg-black/35 hover:bg-black/55 border border-white/10 text-slate-300 flex items-center justify-center shrink-0 transition active:scale-95"
              aria-label={en ? 'Refresh' : 'Обновить'}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            </button>
          </div>

          {/* KPI Strip */}
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-xl bg-black/35 border border-white/10 px-2.5 py-2 text-center">
              <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wide">
                {en ? 'Rank' : 'Место'}
              </div>
              <div className="text-sm font-mono-num font-black text-white mt-0.5">
                {tour.rank ? `#${tour.rank}` : '—'}
                <span className="text-[10.5px] font-bold text-slate-500">/{tour.filledCount}</span>
              </div>
            </div>
            <div className="rounded-xl bg-black/35 border border-white/10 px-2.5 py-2 text-center">
              <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wide">
                {en ? 'Clan ROI' : 'ROI клана'}
              </div>
              <div
                className={`text-sm font-mono-num font-black mt-0.5 ${
                  tour.roiPct >= 0 ? 'text-emerald-300' : 'text-rose-300'
                }`}
              >
                {tour.roiPct >= 0 ? '+' : ''}
                {tour.roiPct.toFixed(2)}%
              </div>
            </div>
            <div className="rounded-xl bg-black/35 border border-white/10 px-2.5 py-2 text-center">
              <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wide flex items-center justify-center gap-1">
                <Clock className="w-3 h-3" />
                {en ? 'Left' : 'До конца'}
              </div>
              <div className="text-xs font-mono-num font-black text-slate-100 mt-1">
                {fmtCountdown(tour.endsAt, nowMs, en)}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/10 text-xs">
            <div className="font-mono-num text-slate-300 min-w-0 truncate">
              {en ? 'Exchange:' : 'Биржа:'}{' '}
              <strong className={tour.exchangeProfit >= 0 ? 'text-emerald-300' : 'text-rose-300'}>
                {fmtSignedUsd(tour.exchangeProfit)}
              </strong>
              {topPrize ? (
                <span className="ml-2 text-slate-400">
                  · #1: <span className="text-amber-300 font-bold">+{topPrize.stars} ⭐</span>
                </span>
              ) : null}
            </div>
            {onOpenTournaments && (
              <button
                type="button"
                onClick={onOpenTournaments}
                className="min-h-[30px] px-2.5 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-[11px] font-bold text-white inline-flex items-center gap-1 shrink-0 transition"
              >
                <span>{en ? 'Standings' : 'Таблица'}</span>
                <ArrowRight className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Clan Members Contributions */}
      <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 overflow-hidden">
        <div className="px-3.5 py-2.5 border-b border-slate-800/80 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Users className="w-4 h-4 text-emerald-300 shrink-0" />
            <span className="text-xs font-extrabold text-white truncate">
              {en ? 'Member contributions' : 'Вклад участников'}
            </span>
          </div>
          <span className="text-[11px] font-mono-num font-bold text-slate-400 shrink-0">
            {members.length} {en ? 'm.' : 'уч.'}
          </span>
        </div>

        <div className="divide-y divide-slate-800/70">
          {members.length === 0 ? (
            <div className="px-4 py-6 text-center text-xs text-slate-400">
              {en ? 'No member data yet' : 'Данных по участникам пока нет'}
            </div>
          ) : (
            members.map((m, idx) => {
              const rank = idx + 1;
              const isPos = m.exchangeProfit > 0;
              const isNeg = m.exchangeProfit < 0;
              const medal = rank === 1 ? '🥇' : rank === 2 ? '🥈' : rank === 3 ? '🥉' : null;
              const barPct = m.sharePct > 0 ? Math.min(100, Math.max(4, m.sharePct)) : 0;

              return (
                <button
                  key={m.userId}
                  type="button"
                  onClick={() =>
                    onInspectPlayer?.({
                      id: m.userId,
                      nick: m.nick,
                      avatar: m.avatar,
                      isPlayer: m.isMe,
                      isOnline: m.isOnline,
                      tag: data.clanTag,
                    })
                  }
                  className={`w-full text-left px-3.5 py-2.5 transition hover:bg-white/[0.03] ${
                    m.isMe ? 'bg-emerald-500/[0.07]' : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-6 text-center font-mono-num font-bold text-xs text-slate-400 shrink-0">
                        {medal || `#${rank}`}
                      </span>
                      <span className="relative shrink-0">
                        <span className="w-8 h-8 rounded-xl bg-slate-900 border border-slate-800 overflow-hidden flex items-center justify-center">
                          <AvatarDisplay
                            avatar={m.isMe ? state.avatar : m.avatar}
                            emojiClassName="text-base"
                            alt={m.nick}
                          />
                        </span>
                        {m.isOnline && (
                          <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-400 ring-2 ring-[#0c101b]" />
                        )}
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="text-xs font-bold text-white truncate">{m.nick}</span>
                          {m.isMe && (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-[9.5px] font-extrabold text-emerald-300 shrink-0">
                              {en ? 'YOU' : 'ВЫ'}
                            </span>
                          )}
                        </div>
                        <div className="text-[10.5px] text-slate-400 truncate">
                          {!m.inBaseline
                            ? en
                              ? 'Joined after start'
                              : 'Вступил после старта'
                            : m.sharePct > 0
                              ? en
                                ? `${m.sharePct.toFixed(1)}% of clan profit`
                                : `${m.sharePct.toFixed(1)}% от вклада`
                              : en
                                ? 'No exchange profit yet'
                                : 'Пока без прибыли'}
                        </div>
                      </div>
                    </div>

                    <div
                      className={`text-xs font-mono-num font-black shrink-0 ${
                        isPos ? 'text-emerald-300' : isNeg ? 'text-rose-300' : 'text-slate-400'
                      }`}
                    >
                      {fmtSignedUsd(m.exchangeProfit)}
                    </div>
                  </div>

                  {m.inBaseline && barPct > 0 && (
                    <div className="mt-1.5 ml-[66px] h-1 rounded-full bg-slate-800/90 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-300 transition-all"
                        style={{ width: `${barPct}%` }}
                      />
                    </div>
                  )}
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
