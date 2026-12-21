import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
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
  if (days > 0) return en ? `${days}d ${hrs}h` : `${days}д ${hrs}ч`;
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
      iconBox: 'bg-emerald-500/12 border-emerald-500/30',
      icon: <Sparkles className="w-4 h-4 text-emerald-300 shrink-0" />,
      accentText: 'text-emerald-300',
    };
  }
  if (tier === 'mid') {
    return {
      iconBox: 'bg-sky-500/12 border-sky-500/30',
      icon: <Flame className="w-4 h-4 text-sky-300 shrink-0" />,
      accentText: 'text-sky-300',
    };
  }
  return {
    iconBox: 'bg-amber-500/12 border-amber-500/35',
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
        : `Капитал выше лимита лиги (до ${fmtUsd(item.maxWorthExclusive || 0)})`;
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
  const [modalTab, setModalTab] = useState<'standings' | 'rewards'>('standings');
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
      setModalTab('standings');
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

  const modalNode =
    selectedTournament && typeof document !== 'undefined'
      ? createPortal(
          <div
            className="fixed inset-0 z-[90] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
            onClick={closeTournamentModal}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full sm:max-w-md max-h-[85vh] flex flex-col rounded-t-2xl sm:rounded-2xl bg-[#0c101b] border-t sm:border border-slate-800 shadow-2xl overflow-hidden"
            >
              {(() => {
                const item = selectedTournament;
                const vis = tierVisuals(item.tier);
                const rows = standingsById[item.id] || [];
                const isFinished = item.status === 'finished';

                return (
                  <>
                    {/* Modal Header */}
                    <div className="px-4 py-3 border-b border-slate-800/90 flex items-center justify-between gap-2 shrink-0">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${vis.iconBox}`}
                        >
                          {vis.icon}
                        </div>
                        <div className="min-w-0">
                          <h3 className="text-sm font-extrabold text-white leading-tight truncate">
                            {en ? item.titleEn : item.titleRu}
                          </h3>
                          <div className="flex items-center gap-2 mt-0.5 text-[11px] font-mono-num text-slate-400">
                            <span className={vis.accentText}>
                              {fmtBracketRange(item.minWorth, item.maxWorthExclusive, en)}
                            </span>
                            <span>·</span>
                            <span className="inline-flex items-center gap-1">
                              <Users className="w-3 h-3" />
                              {item.filledCount}
                            </span>
                            <span>·</span>
                            <span className="inline-flex items-center gap-1">
                              <Clock className="w-3 h-3" />
                              {fmtCountdown(item.endsAt, nowMs, en)}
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

                    {/* Modal Body */}
                    <div className="overflow-y-auto p-4 space-y-3">
                      {/* Scoring rule */}
                      <div className="rounded-xl bg-[#070a12] border border-slate-800/80 px-3 py-2 text-[11.5px] text-slate-300">
                        {en
                          ? 'Counts exchange trading profit only (% of entry capital). Purchases and pass rewards do not affect score.'
                          : 'Зачёт только по прибыли на бирже (% от капитала на входе). Покупки и награды пропуска не влияют.'}
                      </div>

                      {/* My status if registered */}
                      {item.registered && (
                        <div className="rounded-xl bg-emerald-500/12 border border-emerald-500/35 px-3 py-2.5 flex items-center justify-between gap-2 text-xs">
                          <div>
                            <div className="font-bold text-emerald-200">
                              {item.scope === 'clan'
                                ? en
                                  ? `Clan rank #${item.myRank ?? '—'}`
                                  : `Место клана #${item.myRank ?? '—'}`
                                : en
                                  ? `Your rank #${item.myRank ?? '—'}`
                                  : `Ваше место #${item.myRank ?? '—'}`}
                            </div>
                            <div className="text-[11px] font-mono-num text-slate-300 mt-0.5">
                              {en ? 'Exchange:' : 'Биржа:'}{' '}
                              <span
                                className={
                                  (item.myExchangeProfit ?? 0) >= 0
                                    ? 'text-emerald-300 font-bold'
                                    : 'text-rose-300 font-bold'
                                }
                              >
                                {fmtSignedUsd(item.myExchangeProfit ?? 0)}
                              </span>
                            </div>
                          </div>
                          <div
                            className={`text-sm font-mono-num font-black ${
                              (item.myRoiPct ?? 0) >= 0 ? 'text-emerald-300' : 'text-rose-300'
                            }`}
                          >
                            {(item.myRoiPct ?? 0) >= 0 ? '+' : ''}
                            {(item.myRoiPct ?? 0).toFixed(2)}%
                          </div>
                        </div>
                      )}

                      {/* Register or Claim CTA */}
                      {!isFinished && !item.registered && (
                        !sessionReady ? (
                          <button
                            type="button"
                            onClick={() => {
                              closeTournamentModal();
                              onRequestAuth();
                            }}
                            className="w-full min-h-[40px] rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black transition active:scale-[0.98]"
                          >
                            {en ? 'Sign in to join' : 'Войти и участвовать'}
                          </button>
                        ) : item.eligible ? (
                          <button
                            type="button"
                            disabled={busyId === item.id}
                            onClick={() => void handleRegister(item)}
                            className="w-full min-h-[40px] rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black transition active:scale-[0.98] disabled:opacity-60"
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
                        )
                      )}

                      {isFinished && item.claimableReward && (
                        <button
                          type="button"
                          disabled={busyId === item.id}
                          onClick={() => void handleClaim(item)}
                          className="w-full min-h-[40px] rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black transition active:scale-[0.98] disabled:opacity-60"
                        >
                          {busyId === item.id ? '...' : en ? 'Claim Reward' : 'Забрать награду'}
                        </button>
                      )}

                      {/* Modal Sub-tabs: Standings / Rewards */}
                      <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#070a12] border border-slate-800/90">
                        <button
                          type="button"
                          onClick={() => {
                            playSfx('nav');
                            setModalTab('standings');
                          }}
                          className={`min-h-[34px] rounded-lg text-xs font-bold transition ${
                            modalTab === 'standings'
                              ? 'bg-slate-800 text-white'
                              : 'text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          {en ? 'Leaderboard' : 'Таблица'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            playSfx('nav');
                            setModalTab('rewards');
                          }}
                          className={`min-h-[34px] rounded-lg text-xs font-bold transition ${
                            modalTab === 'rewards'
                              ? 'bg-slate-800 text-white'
                              : 'text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          {en ? 'Rewards' : 'Награды'}
                        </button>
                      </div>

                      {modalTab === 'standings' ? (
                        <div className="rounded-xl bg-[#070a12] border border-slate-800/90 p-2.5 space-y-1.5">
                          <div className="flex items-center justify-between px-1 pb-1">
                            <span className="text-[11px] font-bold text-slate-400">
                              {en ? 'Exchange ROI' : 'Доходность на бирже'}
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
                            <div className="text-xs text-slate-400 py-5 text-center">
                              {en ? 'Loading...' : 'Загрузка...'}
                            </div>
                          ) : rows.length === 0 ? (
                            <div className="text-xs text-slate-400 py-5 text-center">
                              {en ? 'No participants yet' : 'Пока нет участников'}
                            </div>
                          ) : (
                            rows.slice(0, 30).map((row) => (
                              <div
                                key={`${item.id}-${row.subjectId}`}
                                className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs ${
                                  row.isMe
                                    ? 'bg-emerald-500/15 border border-emerald-500/35'
                                    : 'bg-[#0c101b] border border-slate-800/70'
                                }`}
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <span className="w-6 font-mono-num font-bold text-slate-400 shrink-0">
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
                                      {en ? 'Profit:' : 'Биржа:'}{' '}
                                      <span
                                        className={
                                          row.exchangeProfit >= 0
                                            ? 'text-emerald-300'
                                            : 'text-rose-300'
                                        }
                                      >
                                        {fmtSignedUsd(row.exchangeProfit)}
                                      </span>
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
                      ) : (
                        <div className="rounded-xl bg-[#070a12] border border-slate-800/90 p-3 space-y-2">
                          {item.rewards.map((r) => {
                            const placeLabel =
                              r.minRank === r.maxRank
                                ? en
                                  ? `Place #${r.minRank}`
                                  : `Место #${r.minRank}`
                                : en
                                  ? `Places #${r.minRank}–${r.maxRank}`
                                  : `Места #${r.minRank}–${r.maxRank}`;
                            const boostLabel = rewardBoostLabel(r, en);
                            return (
                              <div
                                key={`${r.minRank}-${r.maxRank}`}
                                className="rounded-lg bg-[#0c101b] border border-slate-800/70 px-3 py-2 space-y-1"
                              >
                                <div className="text-xs font-extrabold text-white">{placeLabel}</div>
                                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-mono-num font-bold">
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
                          })}
                        </div>
                      )}
                    </div>
                  </>
                );
              })()}
            </div>
          </div>,
          document.body
        )
      : null;

  return (
    <div className="space-y-3 pb-6">
      {/* Native dark header matching SocialPanel / ClanPanel */}
      <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Swords className="w-4 h-4 text-emerald-300 shrink-0" />
            <h2 className="text-sm font-extrabold text-white leading-tight truncate">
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
            className="w-8 h-8 rounded-xl bg-[#070a12] hover:bg-slate-800/90 border border-slate-800 text-slate-300 flex items-center justify-center shrink-0 transition active:scale-95"
            aria-label={en ? 'Refresh' : 'Обновить'}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {/* Scope switcher */}
        <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#070a12] border border-slate-800/90">
          <button
            type="button"
            onClick={() => {
              playSfx('nav');
              setScope('solo');
            }}
            className={`min-h-[36px] px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition ${
              scope === 'solo'
                ? 'bg-emerald-500/20 border border-emerald-400/50 text-emerald-100'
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
            className={`min-h-[36px] px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition ${
              scope === 'clan'
                ? 'bg-emerald-500/20 border border-emerald-400/50 text-emerald-100'
                : 'text-slate-400 hover:text-slate-200 border border-transparent'
            }`}
          >
            <Shield className="w-3.5 h-3.5 shrink-0" />
            <span>{en ? 'Clans' : 'Клановые'}</span>
          </button>
        </div>

        {/* Compact league summary */}
        {data && sessionReady && (
          <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-[#070a12] border border-slate-800/80 text-xs">
            {scope === 'solo' ? (
              <>
                <span className="text-slate-400 truncate">
                  {en ? 'League:' : 'Лига:'}{' '}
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
                <span className="font-mono-num font-bold text-emerald-300 shrink-0">
                  {fmtUsd(data.clanTotalWorth)}
                </span>
              </>
            ) : (
              <span className="text-slate-400">
                {en ? 'Join a clan to enter Clan cups' : 'Вступите в клан для клановых турниров'}
              </span>
            )}
          </div>
        )}
      </div>

      {/* Claimable rewards banner */}
      {claimableFinished.length > 0 && (
        <div className="rounded-2xl bg-[#0c101b] border border-amber-500/45 p-3 space-y-2">
          <div className="flex items-center gap-2 text-amber-300 text-xs font-extrabold">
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
              className="flex items-center justify-between gap-2 rounded-xl bg-[#070a12] border border-slate-800 px-3 py-2"
            >
              <div className="min-w-0">
                <div className="text-xs font-bold text-white truncate">
                  {en ? item.titleEn : item.titleRu} · #{item.myRank}
                </div>
                {item.claimableReward && (
                  <div className="text-[11px] font-mono-num text-amber-200 mt-0.5">
                    +{fmtUsd(item.claimableReward.cashUsd)} · +{item.claimableReward.stars} ⭐
                  </div>
                )}
              </div>
              <button
                type="button"
                disabled={busyId === item.id}
                onClick={() => void handleClaim(item)}
                className="min-h-[34px] px-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black shrink-0"
              >
                {busyId === item.id ? '...' : en ? 'Claim' : 'Забрать'}
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Loading skeleton */}
      {loading && (
        <div className="space-y-2 animate-pulse">
          {[1, 2, 3].map((k) => (
            <div key={k} className="h-[74px] rounded-2xl bg-[#0c101b] border border-slate-800/80" />
          ))}
        </div>
      )}

      {/* Error fallback */}
      {!loading && !data && (
        <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-5 text-center space-y-2">
          <Trophy className="w-6 h-6 text-slate-500 mx-auto" />
          <p className="text-xs text-slate-400">
            {en ? 'Could not load tournaments.' : 'Не удалось загрузить турниры.'}
          </p>
          <button
            type="button"
            onClick={() => void loadList(true)}
            className="min-h-[34px] px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-white"
          >
            {en ? 'Retry' : 'Повторить'}
          </button>
        </div>
      )}

      {/* Clean, uncluttered compact Tournament Cards */}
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
                className="w-full text-left rounded-2xl bg-[#0c101b] hover:bg-[#111726] border border-slate-800/90 px-3.5 py-3 transition active:scale-[0.99]"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className={`w-8 h-8 rounded-xl border flex items-center justify-center shrink-0 ${vis.iconBox}`}
                    >
                      {vis.icon}
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-extrabold text-white leading-tight truncate">
                        {en ? item.titleEn : item.titleRu}
                      </div>
                      <div className="text-[11.5px] font-mono-num text-slate-400 mt-0.5 truncate">
                        <span className={vis.accentText}>
                          {fmtBracketRange(item.minWorth, item.maxWorthExclusive, en)}
                        </span>
                        <span className="mx-1.5 text-slate-600">·</span>
                        <span>{fmtCountdown(item.endsAt, nowMs, en)}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {item.registered ? (
                      <span className="px-2 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/40 text-[11px] font-extrabold text-emerald-300 leading-none">
                        {item.myRank ? `#${item.myRank}` : '✓'}
                      </span>
                    ) : item.eligible ? (
                      <span className="px-2 py-1 rounded-lg bg-slate-800/90 border border-slate-700 text-[11px] font-bold text-emerald-300 leading-none">
                        {en ? 'Open' : 'Вход'}
                      </span>
                    ) : (
                      <Lock className="w-3.5 h-3.5 text-slate-500" />
                    )}
                    <ChevronRight className="w-4 h-4 text-slate-500" />
                  </div>
                </div>

                {topPrize && (
                  <div className="mt-2 pt-2 border-t border-slate-800/70 flex items-center justify-between gap-2 text-[11.5px] font-mono-num">
                    <span className="text-slate-400">
                      {en ? `Players: ${item.filledCount}` : `Участников: ${item.filledCount}`}
                    </span>
                    <span className="font-bold text-slate-200">
                      #1: <span className="text-emerald-300">{fmtUsd(topPrize.cashUsd)}</span>{' '}
                      <span className="text-amber-300">+{topPrize.stars} ⭐</span>
                    </span>
                  </div>
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Finished recent cups */}
      {!loading && recentFinished.length > 0 && (
        <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3 space-y-1.5">
          <div className="text-xs font-bold text-slate-400 px-0.5">
            {en ? 'Finished' : 'Завершённые'}
          </div>
          {recentFinished.slice(0, 4).map((item) => (
            <button
              key={`fin-${item.id}`}
              type="button"
              onClick={() => openTournamentModal(item.id)}
              className="w-full text-left rounded-xl bg-[#070a12] hover:bg-slate-900/90 border border-slate-800/80 px-3 py-2 flex items-center justify-between gap-2 text-xs transition"
            >
              <span className="font-bold text-slate-200 truncate">
                {en ? item.titleEn : item.titleRu}
                {item.myRank ? ` · #${item.myRank}` : ''}
              </span>
              <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
            </button>
          ))}
        </div>
      )}

      {modalNode}
    </div>
  );
};
