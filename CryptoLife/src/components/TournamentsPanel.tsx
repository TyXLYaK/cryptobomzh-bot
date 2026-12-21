import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ChevronRight,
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
  X,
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
import { SwipeSheet } from './SwipeSheet';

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
  if (diff <= 0) return en ? 'Finished' : 'Завершён';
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
      card: 'border-emerald-500/35 border-l-emerald-400 from-[#0a1613] to-[#0c101b]',
      pill: 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200',
      iconBox: 'bg-emerald-500/15 border-emerald-400/40',
      icon: <Sparkles className="w-4 h-4 text-emerald-300 shrink-0" />,
      accentText: 'text-emerald-300',
    };
  }
  if (tier === 'mid') {
    return {
      card: 'border-sky-500/35 border-l-sky-400 from-[#0b1420] to-[#0c101b]',
      pill: 'bg-sky-500/15 border-sky-400/40 text-sky-200',
      iconBox: 'bg-sky-500/15 border-sky-400/40',
      icon: <Flame className="w-4 h-4 text-sky-300 shrink-0" />,
      accentText: 'text-sky-300',
    };
  }
  return {
    card: 'border-amber-500/40 border-l-amber-400 from-[#171208] to-[#0c101b]',
    pill: 'bg-amber-500/15 border-amber-400/45 text-amber-200',
    iconBox: 'bg-amber-500/15 border-amber-400/45',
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

function ineligibleMessage(item: TournamentSummaryDto, en: boolean): string {
  switch (item.ineligibleReason) {
    case 'worth_too_high':
      return en
        ? `Capital exceeds bracket (${fmtUsd(item.maxWorthExclusive || 0)} max)`
        : `Капитал выше лиги (макс. ${fmtUsd(item.maxWorthExclusive || 0)})`;
    case 'worth_too_low':
      return en
        ? `Requires at least ${fmtUsd(item.minWorth)}`
        : `Нужен капитал от ${fmtUsd(item.minWorth)}`;
    case 'no_clan':
      return en ? 'Join a clan first' : 'Вступите в клан';
    case 'clan_role_required':
      return en
        ? 'Leader, Deputy, or Recruiter only'
        : 'Заявить клан может Глава, Зам или Вербовщик';
    case 'unverified':
      return en ? 'Account restricted by anti-cheat' : 'Доступ ограничен проверкой аккаунта';
    default:
      return en ? 'Sign in to register' : 'Войдите в аккаунт для участия';
  }
}

function registerErrorText(err: string | undefined, en: boolean): string {
  switch (err) {
    case 'unauthorized':
      return en ? 'Sign in first' : 'Сначала войдите в аккаунт';
    case 'already_registered':
      return en ? 'Already registered' : 'Вы уже зарегистрированы';
    case 'worth_too_low':
      return en ? 'Capital too low for this tier' : 'Недостаточно капитала для этой лиги';
    case 'worth_too_high':
      return en ? 'Capital exceeds this tier cap' : 'Капитал превышает лимит этой лиги';
    case 'no_clan':
      return en ? 'Join a clan first' : 'Сначала вступите в клан';
    case 'clan_role_required':
      return en ? 'Clan officer role required' : 'Нужна роль Главы, Зама или Вербовщика';
    case 'score_unverified':
      return en ? 'Account verification required' : 'Доступ ограничен проверкой аккаунта';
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
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [standingsById, setStandingsById] = useState<Record<number, TournamentStandingRowDto[]>>({});
  const [standingsLoadingId, setStandingsLoadingId] = useState<number | null>(null);

  const loadList = useCallback(async (isManual = false) => {
    if (isManual) setRefreshing(true);
    const res = await fetchTournaments();
    if (res) setData(res);
    setLoading(false);
    setRefreshing(false);
  }, []);

  const loadStandings = useCallback(async (tournamentId: number) => {
    setStandingsLoadingId(tournamentId);
    const res = await fetchTournamentStandings(tournamentId);
    if (res) {
      setStandingsById((prev) => ({ ...prev, [tournamentId]: res.rows }));
    }
    setStandingsLoadingId((cur) => (cur === tournamentId ? null : cur));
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

  const openTournamentModal = useCallback(
    (tournamentId: number) => {
      playSfx('nav');
      setSelectedId(tournamentId);
      void loadStandings(tournamentId);
    },
    [loadStandings, playSfx]
  );

  const closeTournamentModal = useCallback(() => {
    playSfx('nav');
    setSelectedId(null);
  }, [playSfx]);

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
      await Promise.all([loadList(false), loadStandings(item.id)]);
    },
    [en, loadList, loadStandings, notify, onRequestAuth, playSfx, sessionReady]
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

  const selectedTournament = useMemo(() => {
    if (selectedId === null || !data) return null;
    return (
      data.tournaments.find((t) => t.id === selectedId) ||
      data.finished.find((t) => t.id === selectedId) ||
      null
    );
  }, [data, selectedId]);

  const renderRewardLine = (r: TournamentRewardTierDef) => {
    const placeLabel = r.minRank === r.maxRank ? `#${r.minRank}` : `#${r.minRank}–${r.maxRank}`;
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
          {boostLabel ? <span className="text-purple-200 font-semibold">{boostLabel}</span> : null}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-3 pb-6">
      {/* Compact Header card */}
      <div className="rounded-2xl bg-gradient-to-br from-[#1d0d13] via-[#120d14] to-[#0c101b] border border-rose-500/40 border-l-4 border-l-rose-500 p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-rose-500/25 border border-rose-400/45 flex items-center justify-center shrink-0">
              <Swords className="w-4 h-4 text-rose-200" />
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
            className="w-8 h-8 rounded-xl bg-[#070a12]/90 hover:bg-slate-800/90 border border-rose-500/30 text-rose-200 flex items-center justify-center shrink-0 transition active:scale-95"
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
            className={`min-h-[36px] px-3 rounded-lg text-xs font-extrabold flex items-center justify-center gap-1.5 transition ${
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
            className={`min-h-[36px] px-3 rounded-lg text-xs font-extrabold flex items-center justify-center gap-1.5 transition ${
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
          <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-[#070a12]/80 border border-slate-800/80 text-xs">
            {scope === 'solo' ? (
              <>
                <span className="text-slate-400 truncate">
                  {en ? 'Your league:' : 'Ваша лига:'}{' '}
                  <strong className="text-white">{tierBadgeLabel(data.playerSoloTier, en)}</strong>
                </span>
                <span className="font-mono-num font-bold text-emerald-300 shrink-0">
                  {fmtUsd(data.playerNetWorth)}
                </span>
              </>
            ) : data.clanTag ? (
              <>
                <span className="text-slate-400 truncate">
                  [{data.clanTag}]{' '}
                  <strong className="text-white">
                    {data.clanTier ? tierBadgeLabel(data.clanTier, en) : '—'}
                  </strong>
                </span>
                <span className="font-mono-num font-bold text-orange-300 shrink-0">
                  {fmtUsd(data.clanTotalWorth)}
                </span>
              </>
            ) : (
              <span className="text-amber-200/90">
                {en ? 'Join a clan to enter Clan cups.' : 'Вступите в клан для участия в клановых турнирах.'}
              </span>
            )}
          </div>
        )}
      </div>

      {/* Claimable rewards banner */}
      {claimableFinished.length > 0 && (
        <div className="rounded-2xl bg-gradient-to-r from-amber-500/18 to-emerald-500/12 border border-amber-400/50 p-3 space-y-2">
          <div className="flex items-center gap-2 text-amber-200 text-xs font-extrabold">
            <Gift className="w-4 h-4 shrink-0" />
            <span>
              {en
                ? `Rewards ready (${claimableFinished.length})`
                : `Доступны награды (${claimableFinished.length})`}
            </span>
          </div>
          {claimableFinished.map((item) => (
            <div
              key={`claim-${item.id}`}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#070a12]/80 border border-amber-500/30 p-2.5"
            >
              <div className="min-w-0">
                <div className="text-xs font-extrabold text-white">
                  {en ? item.titleEn : item.titleRu} — #{item.myRank}
                </div>
                {item.claimableReward && (
                  <div className="text-[11px] font-mono-num text-amber-200/90 mt-0.5">
                    +{fmtUsd(item.claimableReward.cashUsd)} • +{item.claimableReward.stars} ⭐ • +
                    {item.claimableReward.seasonPoints} SP
                  </div>
                )}
              </div>
              <button
                type="button"
                disabled={busyId === item.id}
                onClick={() => void handleClaim(item)}
                className="min-h-[34px] px-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black transition active:scale-95 disabled:opacity-60"
              >
                {busyId === item.id ? '...' : en ? 'Claim' : 'Забрать'}
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Loading skeleton */}
      {loading && (
        <div className="space-y-2.5 animate-pulse">
          {[1, 2, 3].map((k) => (
            <div key={k} className="h-[88px] rounded-2xl bg-[#0c101b] border border-slate-800/80" />
          ))}
        </div>
      )}

      {/* Error fallback */}
      {!loading && !data && (
        <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-5 text-center space-y-2">
          <Trophy className="w-7 h-7 text-slate-500 mx-auto" />
          <p className="text-xs text-slate-300">
            {en ? 'Could not load tournaments.' : 'Не удалось загрузить турниры.'}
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

      {/* Compact clickable Tournament Cards (all 3 fit cleanly without scrolling) */}
      {!loading && data && (
        <div className="space-y-2">
          {visibleTournaments.map((item) => {
            const vis = tierVisuals(item.tier);
            const topPrize = item.rewards[0];
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => openTournamentModal(item.id)}
                className={`w-full text-left rounded-2xl bg-gradient-to-r border border-l-4 px-3 py-2.5 transition active:scale-[0.985] hover:brightness-110 ${vis.card}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${vis.iconBox}`}
                    >
                      {vis.icon}
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-sm font-extrabold text-white leading-tight truncate">
                          {en ? item.titleEn : item.titleRu}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded-md border text-[10.5px] font-bold leading-none ${vis.pill}`}
                        >
                          {en ? item.badgeEn : item.badgeRu}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 mt-1 text-[11.5px] font-mono-num">
                        <span className={`font-bold ${vis.accentText}`}>
                          {fmtBracketRange(item.minWorth, item.maxWorthExclusive, en)}
                        </span>
                        <span className="text-slate-400 inline-flex items-center gap-1">
                          <Users className="w-3 h-3" />
                          <span>{item.filledCount}</span>
                        </span>
                        <span className="text-slate-400 inline-flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          <span>{fmtCountdown(item.endsAt, nowMs, en)}</span>
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {item.registered ? (
                      <span className="px-2 py-1 rounded-lg bg-emerald-500/20 border border-emerald-400/45 text-[11px] font-extrabold text-emerald-200 leading-none">
                        {item.myRank ? `#${item.myRank}` : '✓'}
                      </span>
                    ) : item.eligible ? (
                      <span className="px-2 py-1 rounded-lg bg-emerald-500/15 border border-emerald-400/40 text-[11px] font-bold text-emerald-200 leading-none">
                        {en ? 'Open' : 'Доступно'}
                      </span>
                    ) : (
                      <Lock className="w-3.5 h-3.5 text-slate-500" />
                    )}
                    <ChevronRight className="w-4 h-4 text-slate-400" />
                  </div>
                </div>

                {topPrize && (
                  <div className="mt-2 pt-1.5 border-t border-slate-800/70 flex items-center justify-between gap-2 text-[11px] font-mono-num">
                    <span className="text-slate-400 font-semibold">
                      {en ? '1st place:' : 'За 1 место:'}
                    </span>
                    <div className="flex items-center gap-2 font-bold">
                      <span className="text-emerald-300">{fmtUsd(topPrize.cashUsd)}</span>
                      <span className="text-amber-300">+{topPrize.stars} ⭐</span>
                      <span className="text-sky-300">+{topPrize.seasonPoints} SP</span>
                    </div>
                  </div>
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Recent finished cups (compact clickable rows) */}
      {!loading && recentFinished.length > 0 && (
        <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3 space-y-1.5">
          <div className="text-xs font-extrabold text-slate-400 px-0.5">
            {en ? 'Finished' : 'Завершённые'}
          </div>
          {recentFinished.slice(0, 4).map((item) => (
            <button
              key={`fin-${item.id}`}
              type="button"
              onClick={() => openTournamentModal(item.id)}
              className="w-full text-left rounded-xl bg-[#070a12] hover:bg-slate-900/90 border border-slate-800/80 px-3 py-2 flex items-center justify-between gap-2 text-xs transition"
            >
              <div className="min-w-0">
                <div className="font-bold text-slate-200 truncate">
                  {en ? item.titleEn : item.titleRu} · {en ? item.badgeEn : item.badgeRu}
                </div>
                <div className="text-[11px] text-slate-400 font-mono-num">
                  {en ? `Participants: ${item.filledCount}` : `Участников: ${item.filledCount}`}
                  {item.myRank ? ` • #${item.myRank}` : ''}
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
            </button>
          ))}
        </div>
      )}

      {/* Detail Modal Panel */}
      {selectedTournament && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={closeTournamentModal}
        >
          <SwipeSheet
            onClose={closeTournamentModal}
            className="w-full sm:max-w-md max-h-[88vh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-[#0c101b] border-t sm:border border-slate-700/80 shadow-2xl overflow-hidden"
          >
            {(() => {
              const item = selectedTournament;
              const vis = tierVisuals(item.tier);
              const rows = standingsById[item.id] || [];
              const isFinished = item.status === 'finished';

              return (
                <>
                  {/* Modal Header */}
                  <div className="px-4 pt-3 pb-3 border-b border-slate-800/90 flex items-center justify-between gap-2 shrink-0">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${vis.iconBox}`}
                      >
                        {vis.icon}
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <h3 className="text-sm font-extrabold text-white leading-tight truncate">
                            {en ? item.titleEn : item.titleRu}
                          </h3>
                          <span
                            className={`px-1.5 py-0.5 rounded-md border text-[10.5px] font-bold leading-none ${vis.pill}`}
                          >
                            {en ? item.badgeEn : item.badgeRu}
                          </span>
                        </div>
                        <div className="flex items-center gap-2.5 mt-0.5 text-[11px] font-mono-num text-slate-400">
                          <span className={`font-bold ${vis.accentText}`}>
                            {fmtBracketRange(item.minWorth, item.maxWorthExclusive, en)}
                          </span>
                          <span>•</span>
                          <span className="inline-flex items-center gap-1">
                            <Users className="w-3 h-3" />
                            <span>{item.filledCount}</span>
                          </span>
                          <span>•</span>
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3 h-3" />
                            <span>{fmtCountdown(item.endsAt, nowMs, en)}</span>
                          </span>
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={closeTournamentModal}
                      className="w-8 h-8 rounded-xl bg-[#070a12] hover:bg-slate-800 border border-slate-800 text-slate-300 flex items-center justify-center shrink-0"
                      aria-label={en ? 'Close' : 'Закрыть'}
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Scrollable Body */}
                  <div className="overflow-y-auto p-4 space-y-3.5">
                    {/* Status / Action block */}
                    {item.registered && (
                      <div className="rounded-xl bg-emerald-500/12 border border-emerald-400/35 px-3 py-2.5 flex items-center justify-between gap-2 text-xs">
                        <span className="font-bold text-emerald-200">
                          {item.scope === 'clan'
                            ? en
                              ? `Clan rank #${item.myRank ?? '—'}`
                              : `Место клана #${item.myRank ?? '—'}`
                            : en
                              ? `Your rank #${item.myRank ?? '—'}`
                              : `Ваше место #${item.myRank ?? '—'}`}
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

                    {!isFinished && !item.registered && (
                      <div>
                        {!sessionReady ? (
                          <button
                            type="button"
                            onClick={() => {
                              closeTournamentModal();
                              onRequestAuth();
                            }}
                            className="w-full min-h-[42px] rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black transition active:scale-[0.98]"
                          >
                            {en ? 'Sign in to join' : 'Войти и участвовать'}
                          </button>
                        ) : item.eligible ? (
                          <button
                            type="button"
                            disabled={busyId === item.id}
                            onClick={() => void handleRegister(item)}
                            className="w-full min-h-[42px] rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black transition active:scale-[0.98] disabled:opacity-60"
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
                          <div className="rounded-xl bg-[#070a12] border border-slate-800 px-3 py-2.5 flex items-center gap-2 text-xs text-slate-400">
                            <Lock className="w-4 h-4 shrink-0 text-slate-500" />
                            <span>{ineligibleMessage(item, en)}</span>
                          </div>
                        )}
                      </div>
                    )}

                    {isFinished && item.claimableReward && (
                      <button
                        type="button"
                        disabled={busyId === item.id}
                        onClick={() => void handleClaim(item)}
                        className="w-full min-h-[42px] rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black transition active:scale-[0.98] disabled:opacity-60"
                      >
                        {busyId === item.id ? '...' : en ? 'Claim Reward' : 'Забрать награду'}
                      </button>
                    )}

                    {/* Prize pool */}
                    <div className="rounded-xl bg-[#070a12] border border-slate-800/90 px-3 py-2.5">
                      <div className="text-[11px] font-bold uppercase tracking-wide text-slate-400 mb-1 flex items-center gap-1.5">
                        <Trophy className="w-3.5 h-3.5 text-amber-300" />
                        <span>{en ? 'Prize Pool' : 'Призовой фонд'}</span>
                      </div>
                      <div>{item.rewards.map(renderRewardLine)}</div>
                    </div>

                    {/* Live Standings */}
                    <div className="rounded-xl bg-[#070a12] border border-slate-800/90 p-3 space-y-1.5">
                      <div className="flex items-center justify-between gap-2 pb-1">
                        <span className="text-[11px] font-bold uppercase tracking-wide text-slate-400">
                          {en ? 'Leaderboard (ROI %)' : 'Таблица лидеров (% роста)'}
                        </span>
                        <button
                          type="button"
                          onClick={() => void loadStandings(item.id)}
                          className="text-[11px] font-bold text-slate-400 hover:text-white inline-flex items-center gap-1"
                        >
                          <RefreshCw
                            className={`w-3 h-3 ${standingsLoadingId === item.id ? 'animate-spin' : ''}`}
                          />
                          <span>{en ? 'Refresh' : 'Обновить'}</span>
                        </button>
                      </div>

                      {standingsLoadingId === item.id && rows.length === 0 ? (
                        <div className="text-xs text-slate-400 py-4 text-center">
                          {en ? 'Loading...' : 'Загрузка...'}
                        </div>
                      ) : rows.length === 0 ? (
                        <div className="text-xs text-slate-400 py-4 text-center">
                          {en
                            ? 'No participants yet — be the first!'
                            : 'Пока нет участников — станьте первым!'}
                        </div>
                      ) : (
                        rows.slice(0, 30).map((row) => (
                          <div
                            key={`${item.id}-${row.subjectId}`}
                            className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs ${
                              row.isMe
                                ? 'bg-emerald-500/15 border border-emerald-400/35'
                                : 'bg-[#0c101b]/80 border border-slate-800/60'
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
                                    <span className="ml-1 text-[11px] text-sky-300">
                                      [{row.clanTag}]
                                    </span>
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
                  </div>
                </>
              );
            })()}
          </SwipeSheet>
        </div>
      )}
    </div>
  );
};
