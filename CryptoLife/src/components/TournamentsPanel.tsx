import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ChevronRight,
  Clock,
  Gift,
  Lock,
  RefreshCw,
  Shield,
  Swords,
  Trophy,
  User,
  Users,
} from 'lucide-react';
import {
  type TournamentScope,
  type TournamentStandingRowDto,
  type TournamentSummaryDto,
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
import { RankBadge, RankPill } from './RankBadge';
import { TournamentDetailModal } from './tournaments/TournamentDetailModal';
import {
  fmtBracketRange,
  fmtCountdown,
  fmtSignedUsd,
  fmtUsd,
  registerErrorText,
  rewardBoostInfo,
  tierBadgeLabel,
  tierVisuals,
} from './tournaments/tournamentUiHelpers';

interface TournamentsPanelProps {
  state: GameState;
  sessionReady: boolean;
  onRequestAuth: () => void;
  onApplyClaim: (res: TournamentClaimResponse) => void;
  notify: (msg: string) => void;
  playSfx: (kind: SoundKind) => void;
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
    if (res) {
      setData(res);
      const claimable = Math.max(0, Math.floor(Number(res.claimableCount) || 0));
      try {
        window.localStorage.setItem('ch_claimable_tournaments', String(claimable));
        if (
          res.tournaments.some((t) => t.registered) ||
          res.finished.some((t) => t.registered) ||
          (res.playerTournamentWins ?? 0) > 0 ||
          (res.playerTournamentPodiums ?? 0) > 0
        ) {
          window.localStorage.setItem('ch_joined_tournament', '1');
        }
      } catch {
        // ignore storage errors
      }
      window.dispatchEvent(
        new CustomEvent('tournaments-updated', {
          detail: {
            claimableCount: res.claimableCount,
            tournamentWins: res.playerTournamentWins ?? 0,
            tournamentPodiums: res.playerTournamentPodiums ?? 0,
          },
        })
      );
    }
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
      try {
        window.localStorage.setItem('ch_joined_tournament', '1');
      } catch {
        // ignore storage errors
      }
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
            : res.error === 'no_exchange_profit'
              ? en
                ? 'Positive exchange profit is required for a prize'
                : 'Для награды нужна прибыль на бирже > $0'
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
                <div className="text-xs font-bold text-white flex items-center gap-1.5 min-w-0">
                  <span className="truncate">{en ? item.titleEn : item.titleRu}</span>
                  {item.myRank ? <RankPill rank={item.myRank} /> : null}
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

      {/* Rich, cohesive Tournament Cards */}
      {!loading && data && (
        <div className="space-y-2.5">
          {visibleTournaments.map((item) => {
            const vis = tierVisuals(item.tier);
            const topPrize = item.rewards[0];
            const boostInfo = topPrize ? rewardBoostInfo(topPrize, en) : null;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => openTournamentModal(item.id)}
                className={`w-full text-left rounded-2xl border px-3.5 py-3.5 transition active:scale-[0.99] overflow-hidden ${vis.cardBg} ${
                  item.registered
                    ? 'border-emerald-400/55 shadow-[0_0_20px_rgba(16,185,129,0.12)]'
                    : `${vis.border} ${vis.cardHover}`
                }`}
              >
                <div className="flex items-start justify-between gap-2.5">
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-11 h-11 rounded-xl border flex items-center justify-center shrink-0 ${vis.iconBox}`}
                    >
                      {vis.icon}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          className={`px-1.5 py-0.5 rounded border text-[9.5px] font-extrabold uppercase tracking-wide ${vis.badge}`}
                        >
                          {en ? item.badgeEn : item.badgeRu}
                        </span>
                        <span className="text-[11px] font-mono-num text-slate-400 inline-flex items-center gap-1">
                          <Clock className="w-3 h-3 text-slate-500" />
                          {fmtCountdown(item.endsAt, nowMs, en)}
                        </span>
                      </div>
                      <div className="text-[15px] font-black text-white leading-tight truncate mt-1">
                        {en ? item.titleEn : item.titleRu}
                      </div>
                      <div className={`text-[11.5px] font-mono-num font-bold mt-0.5 ${vis.accentText}`}>
                        {fmtBracketRange(item.minWorth, item.maxWorthExclusive, en)}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0 pt-0.5">
                    {item.registered ? (
                      <div className="text-right flex flex-col items-end">
                        {item.myRank ? (
                          <RankBadge rank={item.myRank} size="sm" />
                        ) : (
                          <span className="inline-flex px-2 py-0.5 rounded-md bg-emerald-500/20 border border-emerald-400/45 text-[11px] font-black text-emerald-200 font-mono-num">
                            ✓
                          </span>
                        )}
                        <div
                          className={`text-[11px] font-mono-num font-black mt-0.5 ${
                            (item.myRoiPct ?? 0) >= 0 ? 'text-emerald-300' : 'text-rose-300'
                          }`}
                        >
                          {(item.myRoiPct ?? 0) >= 0 ? '+' : ''}
                          {(item.myRoiPct ?? 0).toFixed(2)}%
                        </div>
                      </div>
                    ) : item.eligible ? (
                      <span className={`px-2.5 py-1 rounded-lg border text-[11px] font-extrabold leading-none ${vis.ctaBtn}`}>
                        {en ? 'Join' : 'Войти'}
                      </span>
                    ) : (
                      <span className="w-7 h-7 rounded-lg bg-black/35 border border-white/10 flex items-center justify-center">
                        <Lock className="w-3.5 h-3.5 text-slate-500" />
                      </span>
                    )}
                    <ChevronRight className="w-4 h-4 text-slate-500" />
                  </div>
                </div>

                {/* Live registered bar */}
                {item.registered && (
                  <div className="mt-2.5 px-2.5 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/25 flex items-center justify-between gap-2 text-[11px] font-mono-num">
                    <span className="text-emerald-200/90 font-semibold">
                      {en ? 'Your exchange profit' : 'Ваш результат на бирже'}
                    </span>
                    <span
                      className={`font-black ${
                        (item.myExchangeProfit ?? 0) >= 0 ? 'text-emerald-300' : 'text-rose-300'
                      }`}
                    >
                      {fmtSignedUsd(item.myExchangeProfit ?? 0)}
                    </span>
                  </div>
                )}

                {/* Prize showcase footer */}
                {topPrize && (
                  <div className="mt-2.5 pt-2.5 border-t border-white/10 flex items-center justify-between gap-2 text-[11.5px] font-mono-num">
                    <span className="inline-flex items-center gap-1.5 text-slate-400 shrink-0">
                      <Users className="w-3.5 h-3.5 text-slate-500" />
                      <strong className="text-slate-200">{item.filledCount}</strong>
                    </span>
                    <div className="flex items-center gap-2 min-w-0 truncate font-bold">
                      <RankBadge rank={1} size="xs" />
                      <span className="text-emerald-300">{fmtUsd(topPrize.cashUsd)}</span>
                      <span className="text-amber-300">+{topPrize.stars} ⭐</span>
                      <span className="text-sky-300 hidden sm:inline">+{topPrize.seasonPoints} SP</span>
                      {boostInfo ? (
                        <span className="inline-flex items-center text-purple-200 shrink-0 hidden sm:inline-flex">
                          {boostInfo.icon}
                        </span>
                      ) : null}
                    </div>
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
              <span className="font-bold text-slate-200 flex items-center gap-2 min-w-0">
                <span className="truncate">{en ? item.titleEn : item.titleRu}</span>
                {item.myRank ? <RankPill rank={item.myRank} /> : null}
              </span>
              <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
            </button>
          ))}
        </div>
      )}

      {selectedTournament && (
        <TournamentDetailModal
          item={selectedTournament}
          state={state}
          nowMs={nowMs}
          rows={standingsById[selectedTournament.id] || []}
          standingsLoading={standingsLoadingId === selectedTournament.id}
          modalTab={modalTab}
          busyId={busyId}
          sessionReady={sessionReady}
          onClose={closeTournamentModal}
          onSetModalTab={setModalTab}
          onLoadStandings={(id) => void loadStandings(id)}
          onRegister={(item) => void handleRegister(item)}
          onClaim={(item) => void handleClaim(item)}
          onRequestAuth={onRequestAuth}
          playSfx={playSfx}
        />
      )}
    </div>
  );
};
