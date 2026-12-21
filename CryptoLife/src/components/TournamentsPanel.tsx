import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Clock,
  Crown,
  Flame,
  Gift,
  Lock,
  RefreshCw,
  Shield,
  Sparkles,
  Swords,
  Trophy,
  User,
  Users,
} from 'lucide-react';
import { BOOST_ID_TO_TICKET_ID, BOOST_VAULT_TICKET_BY_ID } from '../core/boostVault';
import {
  type TournamentRewardTierDef,
  type TournamentScope,
  type TournamentStandingRowDto,
  type TournamentSummaryDto,
  type TournamentTier,
  type TournamentsListResponseDto,
} from '../core/tournaments';
import type { GameState } from '../types/game';
import {
  claimTournamentReward,
  fetchTournaments,
  fetchTournamentStandings,
  registerForTournament,
  type TournamentClaimResponse,
} from '../utils/api/tournamentsApi';
import type { SoundKind } from '../utils/soundFx';

interface TournamentsPanelProps {
  state: GameState;
  sessionReady: boolean;
  onRequestAuth: () => void;
  onApplyClaim: (res: TournamentClaimResponse) => void;
  notify: (msg: string) => void;
  playSfx: (kind: SoundKind) => void;
}

function fmtUsd(val: number): string {
  const n = Math.max(0, Number(val) || 0);
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 10_000) return `$${Math.round(n).toLocaleString('en-US')}`;
  return `$${Math.round(n).toLocaleString('en-US')}`;
}

function fmtBracketRange(minWorth: number, maxWorthExclusive: number | null, en: boolean): string {
  if (maxWorthExclusive === null) return `${fmtUsd(minWorth)}+`;
  if (minWorth <= 0) return en ? `up to ${fmtUsd(maxWorthExclusive)}` : `до ${fmtUsd(maxWorthExclusive)}`;
  return `${fmtUsd(minWorth)} – ${fmtUsd(maxWorthExclusive)}`;
}

function fmtCountdown(endsAtIso: string, nowMs: number, en: boolean): string {
  const endMs = Date.parse(endsAtIso) || 0;
  const diff = Math.max(0, endMs - nowMs);
  if (diff <= 0) return en ? 'Finishing...' : 'Итоги...';
  const totalSec = Math.floor(diff / 1000);
  const days = Math.floor(totalSec / 86400);
  const hrs = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (days > 0) return en ? `${days}d ${hrs}h ${mins}m` : `${days}д ${hrs}ч ${mins}м`;
  return `${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
}

function tierBadgeLabel(tier: TournamentTier, en: boolean): string {
  if (tier === 'rookie') return en ? 'Rookie' : 'Новички';
  if (tier === 'mid') return en ? 'Mid Class' : 'Средний класс';
  return en ? 'Whales' : 'Киты';
}

function tierVisuals(tier: TournamentTier) {
  if (tier === 'rookie') {
    return {
      card: 'border-emerald-500/35 from-[#0a1613] to-[#0c101b]',
      pill: 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200',
      bar: 'from-emerald-500 to-teal-300',
      icon: <Sparkles className="w-4 h-4 text-emerald-300 shrink-0" />,
      accentText: 'text-emerald-300',
    };
  }
  if (tier === 'mid') {
    return {
      card: 'border-sky-500/35 from-[#0b1420] to-[#0c101b]',
      pill: 'bg-sky-500/15 border-sky-400/40 text-sky-200',
      bar: 'from-sky-500 to-indigo-400',
      icon: <Flame className="w-4 h-4 text-sky-300 shrink-0" />,
      accentText: 'text-sky-300',
    };
  }
  return {
    card: 'border-amber-500/40 from-[#171208] to-[#0c101b]',
    pill: 'bg-amber-500/15 border-amber-400/45 text-amber-200',
    bar: 'from-amber-400 to-yellow-300',
    icon: <Crown className="w-4 h-4 text-amber-300 shrink-0" />,
    accentText: 'text-amber-300',
  };
}

function rewardBoostLabel(r: TournamentRewardTierDef, en: boolean): string | null {
  if (!r.boostId) return null;
  const ticketId = BOOST_ID_TO_TICKET_ID[r.boostId];
  const def = BOOST_VAULT_TICKET_BY_ID[ticketId];
  if (!def) return null;
  return `${def.icon} ${en ? def.enTitle : def.ruTitle}`;
}

function ineligibleMessage(
  item: TournamentSummaryDto,
  en: boolean
): string {
  switch (item.ineligibleReason) {
    case 'worth_too_high':
      return en
        ? `Your capital exceeds this bracket (${fmtUsd(item.maxWorthExclusive || 0)} max)`
        : `Ваш капитал выше лимита лиги (макс. ${fmtUsd(item.maxWorthExclusive || 0)})`;
    case 'worth_too_low':
      return en
        ? `Requires at least ${fmtUsd(item.minWorth)} net worth`
        : `Нужен капитал от ${fmtUsd(item.minWorth)}`;
    case 'no_clan':
      return en
        ? 'Join or create a clan to enter clan tournaments'
        : 'Вступите в клан или создайте свой для участия';
    case 'clan_role_required':
      return en
        ? 'Only Leader, Deputy, or Recruiter can register the clan'
        : 'Заявить клан может Глава, Заместитель или Вербовщик';
    case 'unverified':
      return en
        ? 'Sync your save once to verify your capital'
        : 'Синхронизируйте сохранение для проверки капитала';
    default:
      return en ? 'Sign in to register' : 'Войдите для регистрации';
  }
}

function registerErrorText(err: string | undefined, en: boolean): string {
  switch (err) {
    case 'unauthorized':
      return en ? 'Sign in first' : 'Сначала войдите в аккаунт';
    case 'already_registered':
      return en ? 'Already registered' : 'Вы уже зарегистрированы';
    case 'tournament_full':
      return en ? 'Tournament is full' : 'Все места заняты';
    case 'worth_too_low':
      return en ? 'Capital too low for this tier' : 'Недостаточно капитала для этой лиги';
    case 'worth_too_high':
      return en ? 'Capital exceeds this tier cap' : 'Капитал превышает лимит этой лиги';
    case 'no_clan':
      return en ? 'Join a clan first' : 'Сначала вступите в клан';
    case 'clan_role_required':
      return en ? 'Clan officer role required' : 'Нужна роль Главы, Зама или Вербовщика';
    case 'score_unverified':
      return en ? 'Wait for save verification' : 'Дождитесь проверки сохранения сервером';
    case 'tournament_ended':
      return en ? 'Tournament has already ended' : 'Турнир уже завершился';
    default:
      return en ? 'Could not register right now' : 'Не удалось зарегистрироваться';
  }
}

export const TournamentsPanel: React.FC<TournamentsPanelProps> = ({
  state,
  sessionReady,
  onRequestAuth,
  onApplyClaim,
  notify,
  playSfx,
}) => {
  const en = state.lang === 'en';
  const [scope, setScope] = useState<TournamentScope>('solo');
  const [data, setData] = useState<TournamentsListResponseDto | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [standingsById, setStandingsById] = useState<Record<number, TournamentStandingRowDto[]>>({});
  const [standingsLoadingId, setStandingsLoadingId] = useState<number | null>(null);

  const loadList = useCallback(async (isManual = false) => {
    if (isManual) setRefreshing(true);
    const res = await fetchTournaments();
    if (res) {
      setData(res);
    }
    setLoading(false);
    setRefreshing(false);
  }, []);

  useEffect(() => {
    void loadList(false);
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    const poll = window.setInterval(() => void loadList(false), 45_000);
    return () => {
      window.clearInterval(timer);
      window.clearInterval(poll);
    };
  }, [loadList, sessionReady]);

  const toggleStandings = useCallback(
    async (tournamentId: number) => {
      playSfx('nav');
      if (expandedId === tournamentId) {
        setExpandedId(null);
        return;
      }
      setExpandedId(tournamentId);
      setStandingsLoadingId(tournamentId);
      const res = await fetchTournamentStandings(tournamentId);
      if (res) {
        setStandingsById((prev) => ({ ...prev, [tournamentId]: res.rows }));
      }
      setStandingsLoadingId(null);
    },
    [expandedId, playSfx]
  );

  const handleRegister = useCallback(
    async (item: TournamentSummaryDto) => {
      if (!sessionReady) {
        onRequestAuth();
        return;
      }
      setBusyId(item.id);
      const res = await registerForTournament(item.id);
      setBusyId(null);
      if (!res.ok) {
        playSfx('error');
        notify(registerErrorText(res.error, en));
        return;
      }
      playSfx('reward');
      notify(
        item.scope === 'clan'
          ? en
            ? `Clan registered for ${item.titleEn}!`
            : `Клан зарегистрирован в «${item.titleRu}»!`
          : en
            ? `Registered for ${item.titleEn}!`
            : `Вы участвуете в «${item.titleRu}»!`
      );
      await loadList(false);
      if (expandedId === item.id) {
        const st = await fetchTournamentStandings(item.id);
        if (st) setStandingsById((prev) => ({ ...prev, [item.id]: st.rows }));
      }
    },
    [en, expandedId, loadList, notify, onRequestAuth, playSfx, sessionReady]
  );

  const handleClaim = useCallback(
    async (item: TournamentSummaryDto) => {
      if (!sessionReady) {
        onRequestAuth();
        return;
      }
      setBusyId(item.id);
      const res = await claimTournamentReward(item.id);
      setBusyId(null);
      if (!res.ok) {
        playSfx('error');
        notify(
          res.error === 'already_claimed'
            ? en
              ? 'Reward already claimed'
              : 'Награда уже получена'
            : en
              ? 'Failed to claim reward'
              : 'Не удалось забрать награду'
        );
        return;
      }
      playSfx('upgrade');
      onApplyClaim(res);
      if (res.reward) {
        notify(
          en
            ? `Claimed: +${fmtUsd(res.reward.cashUsd)}, +${res.reward.stars} ⭐, +${res.reward.seasonPoints} SP`
            : `Награда получена: +${fmtUsd(res.reward.cashUsd)}, +${res.reward.stars} ⭐, +${res.reward.seasonPoints} SP`
        );
      }
      await loadList(false);
    },
    [en, loadList, notify, onApplyClaim, onRequestAuth, playSfx, sessionReady]
  );

  const visibleTournaments = useMemo(
    () => (data?.tournaments || []).filter((t) => t.scope === scope),
    [data, scope]
  );

  const claimableFinished = useMemo(
    () => (data?.finished || []).filter((t) => Boolean(t.claimableReward)),
    [data]
  );

  const recentFinished = useMemo(
    () => (data?.finished || []).filter((t) => !t.claimableReward && t.scope === scope),
    [data, scope]
  );

  const renderRewardLine = (r: TournamentRewardTierDef) => {
    const placeLabel =
      r.minRank === r.maxRank
        ? `#${r.minRank}`
        : `#${r.minRank}–${r.maxRank}`;
    const boostLabel = rewardBoostLabel(r, en);
    return (
      <div
        key={`${r.minRank}-${r.maxRank}`}
        className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 py-1.5 border-b border-slate-800/60 last:border-b-0 text-[11.5px]"
      >
        <span className="font-mono-num font-bold text-slate-300 shrink-0">{placeLabel}</span>
        <div className="flex flex-wrap items-center justify-end gap-x-2.5 gap-y-0.5 font-mono-num font-bold">
          <span className="text-emerald-300">{fmtUsd(r.cashUsd)}</span>
          <span className="text-amber-300">+{r.stars} ⭐</span>
          <span className="text-sky-300">+{r.seasonPoints} SP</span>
          {r.clanTreasuryUsd ? (
            <span className="text-indigo-300">
              {en ? 'Treasury' : 'Казна'} +{fmtUsd(r.clanTreasuryUsd)}
            </span>
          ) : null}
          {boostLabel ? (
            <span className="text-purple-200 font-semibold">{boostLabel}</span>
          ) : null}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-3.5 pb-6">
      {/* Header card */}
      <div className="rounded-2xl bg-gradient-to-br from-[#1d0d13] via-[#120d14] to-[#0c101b] border border-rose-500/40 border-l-4 border-l-rose-500 p-3.5 space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-rose-500/25 border border-rose-400/45 flex items-center justify-center shrink-0">
              <Swords className="w-5 h-5 text-rose-200" />
            </div>
            <h2 className="text-base font-extrabold text-white leading-tight truncate">
              {en ? 'Tournaments' : 'Турниры'}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => {
              playSfx('nav');
              void loadList(true);
            }}
            disabled={refreshing}
            className="w-9 h-9 rounded-xl bg-[#070a12]/90 hover:bg-slate-800/90 border border-rose-500/30 text-rose-200 flex items-center justify-center shrink-0 transition active:scale-95"
            aria-label={en ? 'Refresh' : 'Обновить'}
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {/* Scope switcher */}
        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#070a12]/90 border border-rose-500/25">
          <button
            type="button"
            onClick={() => {
              playSfx('nav');
              setScope('solo');
            }}
            className={`min-h-[38px] px-3 rounded-lg text-xs font-extrabold flex items-center justify-center gap-1.5 transition ${
              scope === 'solo'
                ? 'bg-rose-500/25 border border-rose-400/55 text-rose-100'
                : 'text-slate-400 hover:text-slate-200 border border-transparent'
            }`}
          >
            <User className="w-3.5 h-3.5 shrink-0" />
            <span>{en ? 'Solo' : 'Личный зачёт'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              playSfx('nav');
              setScope('clan');
            }}
            className={`min-h-[38px] px-3 rounded-lg text-xs font-extrabold flex items-center justify-center gap-1.5 transition ${
              scope === 'clan'
                ? 'bg-orange-500/25 border border-orange-400/55 text-orange-100'
                : 'text-slate-400 hover:text-slate-200 border border-transparent'
            }`}
          >
            <Shield className="w-3.5 h-3.5 shrink-0" />
            <span>{en ? 'Clans' : 'Клановые'}</span>
          </button>
        </div>

        {/* Player / Clan Tier Summary */}
        {data && sessionReady && (
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#070a12] border border-slate-800/80 text-xs">
            {scope === 'solo' ? (
              <>
                <span className="text-slate-400">
                  {en ? 'Your Solo league:' : 'Ваша личная лига:'}{' '}
                  <strong className="text-white">{tierBadgeLabel(data.playerSoloTier, en)}</strong>
                </span>
                <span className="font-mono-num font-bold text-emerald-300">
                  {fmtUsd(data.playerNetWorth)}
                </span>
              </>
            ) : data.clanTag ? (
              <>
                <span className="text-slate-400">
                  [{data.clanTag}] {en ? 'Clan league:' : 'Лига клана:'}{' '}
                  <strong className="text-white">
                    {data.clanTier ? tierBadgeLabel(data.clanTier, en) : '—'}
                  </strong>
                </span>
                <span className="font-mono-num font-bold text-sky-300">
                  {fmtUsd(data.clanTotalWorth)}
                </span>
              </>
            ) : (
              <span className="text-amber-200/90">
                {en
                  ? 'You are not in a clan yet — join one to compete in Clan cups.'
                  : 'Вы пока не в клане — вступите в синдикат для участия в клановых турнирах.'}
              </span>
            )}
          </div>
        )}
      </div>

      {/* Claimable rewards banner */}
      {claimableFinished.length > 0 && (
        <div className="rounded-2xl bg-gradient-to-r from-amber-500/18 to-emerald-500/12 border border-amber-400/50 p-3.5 space-y-2.5">
          <div className="flex items-center gap-2 text-amber-200 text-xs font-extrabold">
            <Gift className="w-4 h-4 shrink-0" />
            <span>
              {en
                ? `Rewards ready to claim (${claimableFinished.length})`
                : `Доступны награды (${claimableFinished.length})`}
            </span>
          </div>
          {claimableFinished.map((item) => (
            <div
              key={`claim-${item.id}`}
              className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl bg-[#070a12]/80 border border-amber-500/30 p-2.5"
            >
              <div className="min-w-0">
                <div className="text-xs font-extrabold text-white">
                  {en ? item.titleEn : item.titleRu} — #{item.myRank}
                </div>
                {item.claimableReward && (
                  <div className="text-[11.5px] font-mono-num text-amber-200/90 mt-0.5">
                    +{fmtUsd(item.claimableReward.cashUsd)} • +{item.claimableReward.stars} ⭐ • +
                    {item.claimableReward.seasonPoints} SP
                  </div>
                )}
              </div>
              <button
                type="button"
                disabled={busyId === item.id}
                onClick={() => void handleClaim(item)}
                className="min-h-[36px] px-3.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black transition active:scale-95 disabled:opacity-60"
              >
                {busyId === item.id
                  ? '...'
                  : en
                    ? 'Claim'
                    : 'Забрать награду'}
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Loading skeleton */}
      {loading && (
        <div className="space-y-3 animate-pulse">
          {[1, 2, 3].map((k) => (
            <div key={k} className="h-44 rounded-2xl bg-[#0c101b] border border-slate-800/80" />
          ))}
        </div>
      )}

      {/* Empty fallback */}
      {!loading && !data && (
        <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-5 text-center space-y-2">
          <Trophy className="w-7 h-7 text-slate-500 mx-auto" />
          <p className="text-xs text-slate-300">
            {en
              ? 'Could not load tournaments right now. Check connection and retry.'
              : 'Не удалось загрузить турниры. Проверьте соединение и повторите.'}
          </p>
          <button
            type="button"
            onClick={() => void loadList(true)}
            className="min-h-[36px] px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-white"
          >
            {en ? 'Retry' : 'Повторить'}
          </button>
        </div>
      )}

      {/* Tournament cards */}
      {!loading && data && (
        <div className="space-y-3">
          {visibleTournaments.map((item) => {
            const vis = tierVisuals(item.tier);
            const full = item.filledCount >= item.maxParticipants;
            const fillPct = Math.min(
              100,
              Math.round((item.filledCount / Math.max(1, item.maxParticipants)) * 100)
            );
            const isExpanded = expandedId === item.id;
            const standings = standingsById[item.id] || [];

            return (
              <div
                key={item.id}
                className={`rounded-2xl bg-gradient-to-br border p-3.5 space-y-3 ${vis.card}`}
              >
                {/* Top row */}
                <div className="flex items-center justify-between gap-2.5">
                  <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                    {vis.icon}
                    <h3 className="text-sm font-extrabold text-white leading-tight">
                      {en ? item.titleEn : item.titleRu}
                    </h3>
                    <span
                      className={`px-2 py-0.5 rounded-md border text-[11px] font-bold leading-none ${vis.pill}`}
                    >
                      {en ? item.badgeEn : item.badgeRu}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 text-[11.5px] font-mono-num font-bold text-slate-300 bg-[#070a12]/90 border border-slate-800 px-2 py-1 rounded-lg shrink-0">
                    <Clock className="w-3.5 h-3.5 text-slate-400" />
                    <span>{fmtCountdown(item.endsAt, nowMs, en)}</span>
                  </div>
                </div>

                {/* Capital bracket + capacity bar */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                  <div className="rounded-xl bg-[#070a12]/80 border border-slate-800/80 px-3 py-2 flex items-center justify-between gap-2">
                    <span className="text-slate-400">
                      {en ? 'Capital gate' : 'Порог входа'}
                    </span>
                    <span className={`font-mono-num font-bold ${vis.accentText}`}>
                      {fmtBracketRange(item.minWorth, item.maxWorthExclusive, en)}
                    </span>
                  </div>
                  <div className="rounded-xl bg-[#070a12]/80 border border-slate-800/80 px-3 py-2 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-400 flex items-center gap-1">
                        <Users className="w-3.5 h-3.5" />
                        <span>{en ? 'Slots' : 'Мест занято'}</span>
                      </span>
                      <span className="font-mono-num font-bold text-white">
                        {item.filledCount}/{item.maxParticipants}
                      </span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-slate-900 overflow-hidden">
                      <div
                        className={`h-full rounded-full bg-gradient-to-r transition-all ${vis.bar}`}
                        style={{ width: `${fillPct}%` }}
                      />
                    </div>
                  </div>
                </div>

                {/* My active status */}
                {item.registered && (
                  <div className="rounded-xl bg-emerald-500/12 border border-emerald-400/35 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-bold text-emerald-200">
                      {item.scope === 'clan'
                        ? en
                          ? `Your clan is in • Rank #${item.myRank ?? '—'}`
                          : `Ваш клан участвует • Место #${item.myRank ?? '—'}`
                        : en
                          ? `You are in • Rank #${item.myRank ?? '—'}`
                          : `Вы участвуете • Место #${item.myRank ?? '—'}`}
                    </span>
                    <span
                      className={`font-mono-num font-black ${
                        (item.myRoiPct ?? 0) >= 0 ? 'text-emerald-300' : 'text-rose-300'
                      }`}
                    >
                      ROI {(item.myRoiPct ?? 0) >= 0 ? '+' : ''}
                      {(item.myRoiPct ?? 0).toFixed(2)}%
                    </span>
                  </div>
                )}

                {/* Rewards preview */}
                <div className="rounded-xl bg-[#070a12]/80 border border-slate-800/80 px-3 py-2">
                  <div className="text-[11px] font-bold uppercase tracking-wide text-slate-400 mb-1 flex items-center gap-1.5">
                    <Trophy className="w-3.5 h-3.5 text-amber-300" />
                    <span>{en ? 'Rewards' : 'Призовой фонд'}</span>
                  </div>
                  <div>{item.rewards.map(renderRewardLine)}</div>
                </div>

                {/* Actions row */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  {item.registered ? (
                    <span className="text-xs font-bold text-emerald-300">
                      {en ? '✓ Registered' : '✓ Зарегистрировано'}
                    </span>
                  ) : !sessionReady ? (
                    <button
                      type="button"
                      onClick={onRequestAuth}
                      className="min-h-[38px] px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black transition active:scale-95"
                    >
                      {en ? 'Sign in to join' : 'Войти и участвовать'}
                    </button>
                  ) : full ? (
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-rose-300">
                      <Lock className="w-3.5 h-3.5" />
                      <span>{en ? 'Tournament full' : 'Мест больше нет'}</span>
                    </span>
                  ) : item.eligible ? (
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() => void handleRegister(item)}
                      className="min-h-[38px] px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black transition active:scale-95 disabled:opacity-60"
                    >
                      {busyId === item.id
                        ? en
                          ? 'Registering...'
                          : 'Регистрация...'
                        : item.scope === 'clan'
                          ? en
                            ? 'Register clan'
                            : 'Заявить клан'
                          : en
                            ? 'Register'
                            : 'Зарегистрироваться'}
                    </button>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 text-xs text-slate-400 leading-snug">
                      <Lock className="w-3.5 h-3.5 shrink-0 text-slate-500" />
                      <span>{ineligibleMessage(item, en)}</span>
                    </span>
                  )}

                  <button
                    type="button"
                    onClick={() => void toggleStandings(item.id)}
                    className="min-h-[36px] px-3 rounded-xl bg-[#070a12] hover:bg-slate-800/90 border border-slate-800 text-xs font-bold text-slate-200 flex items-center gap-1 transition active:scale-95"
                  >
                    <span>{en ? 'Standings' : 'Таблица'}</span>
                    {isExpanded ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>

                {/* Live Standings Drawer */}
                {isExpanded && (
                  <div className="rounded-xl bg-[#070a12] border border-slate-800/90 p-2.5 space-y-1.5">
                    {standingsLoadingId === item.id ? (
                      <div className="text-xs text-slate-400 py-3 text-center">
                        {en ? 'Loading standings...' : 'Загрузка таблицы...'}
                      </div>
                    ) : standings.length === 0 ? (
                      <div className="text-xs text-slate-400 py-3 text-center">
                        {en
                          ? 'No participants yet — be the first!'
                          : 'Пока нет участников — станьте первым!'}
                      </div>
                    ) : (
                      standings.slice(0, 20).map((row) => (
                        <div
                          key={`${item.id}-${row.subjectId}`}
                          className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs ${
                            row.isMe
                              ? 'bg-emerald-500/15 border border-emerald-400/35'
                              : 'bg-[#0c101b]/70 border border-slate-800/50'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="w-6 font-mono-num font-black text-slate-400 shrink-0">
                              #{row.rank}
                            </span>
                            <span className="text-sm leading-none shrink-0">{row.avatar}</span>
                            <div className="min-w-0">
                              <div className="font-bold text-white truncate">
                                {row.name}
                                {row.clanTag && item.scope === 'solo' ? (
                                  <span className="ml-1 text-[11px] text-sky-300">[{row.clanTag}]</span>
                                ) : null}
                              </div>
                              <div className="text-[11px] font-mono-num text-slate-400">
                                {fmtUsd(row.startWorth)} → {fmtUsd(row.currentWorth)}
                              </div>
                            </div>
                          </div>
                          <div className="text-right font-mono-num shrink-0">
                            <div
                              className={`font-black ${
                                row.roiPct >= 0 ? 'text-emerald-300' : 'text-rose-300'
                              }`}
                            >
                              {row.roiPct >= 0 ? '+' : ''}
                              {row.roiPct.toFixed(2)}%
                            </div>
                            {row.reward && (
                              <div className="text-[11px] text-amber-300">
                                +{row.reward.stars} ⭐
                              </div>
                            )}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Finished recent cups */}
      {!loading && recentFinished.length > 0 && (
        <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3.5 space-y-2.5">
          <div className="text-xs font-extrabold text-slate-300">
            {en ? 'Recent finished tournaments' : 'Недавно завершённые турниры'}
          </div>
          {recentFinished.slice(0, 5).map((item) => (
            <div
              key={`fin-${item.id}`}
              className="rounded-xl bg-[#070a12] border border-slate-800/80 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
            >
              <div className="min-w-0">
                <div className="font-bold text-slate-200">
                  {en ? item.titleEn : item.titleRu} ({en ? item.badgeEn : item.badgeRu})
                </div>
                <div className="text-[11px] text-slate-400 font-mono-num">
                  {en ? `${item.filledCount} entered` : `Участников: ${item.filledCount}`}
                  {item.myRank ? ` • #${item.myRank}` : ''}
                  {item.rewardClaimed ? (en ? ' • Claimed' : ' • Награда получена') : ''}
                </div>
              </div>
              <button
                type="button"
                onClick={() => void toggleStandings(item.id)}
                className="text-xs font-bold text-sky-300 hover:text-sky-200"
              >
                {expandedId === item.id ? (en ? 'Hide' : 'Скрыть') : en ? 'Results' : 'Итоги'}
              </button>
              {expandedId === item.id && (
                <div className="w-full pt-2 border-t border-slate-800/70 space-y-1">
                  {(standingsById[item.id] || []).slice(0, 10).map((row) => (
                    <div
                      key={`fin-${item.id}-${row.subjectId}`}
                      className="flex items-center justify-between text-[11.5px]"
                    >
                      <span className="text-slate-200 truncate">
                        #{row.rank} {row.avatar} {row.name}
                      </span>
                      <span
                        className={`font-mono-num font-bold ${
                          row.roiPct >= 0 ? 'text-emerald-300' : 'text-rose-300'
                        }`}
                      >
                        {row.roiPct >= 0 ? '+' : ''}
                        {row.roiPct.toFixed(2)}%
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
