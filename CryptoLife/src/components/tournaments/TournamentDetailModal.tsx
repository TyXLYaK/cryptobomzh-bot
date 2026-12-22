import React from 'react';
import { createPortal } from 'react-dom';
import { Clock, Lock, RefreshCw, Trophy, Users, X } from 'lucide-react';
import type { TournamentStandingRowDto, TournamentSummaryDto } from '../../core/tournaments';
import type { GameState } from '../../types/game';
import type { SoundKind } from '../../utils/soundFx';
import { AvatarDisplay } from '../AvatarDisplay';
import { RankBadge, RankPill } from '../RankBadge';
import {
  fmtBracketRange,
  fmtCountdown,
  fmtSignedUsd,
  fmtUsd,
  ineligibleMessage,
  rewardBoostInfo,
  rewardTierStyle,
  tierVisuals,
} from './tournamentUiHelpers';

interface TournamentDetailModalProps {
  item: TournamentSummaryDto;
  state: GameState;
  nowMs: number;
  rows: TournamentStandingRowDto[];
  standingsLoading: boolean;
  modalTab: 'standings' | 'rewards';
  busyId: number | null;
  sessionReady: boolean;
  onClose: () => void;
  onSetModalTab: (tab: 'standings' | 'rewards') => void;
  onLoadStandings: (tournamentId: number) => void;
  onRegister: (item: TournamentSummaryDto) => void;
  onClaim: (item: TournamentSummaryDto) => void;
  onRequestAuth: () => void;
  playSfx: (kind: SoundKind) => void;
}

export const TournamentDetailModal: React.FC<TournamentDetailModalProps> = ({
  item,
  state,
  nowMs,
  rows,
  standingsLoading,
  modalTab,
  busyId,
  sessionReady,
  onClose,
  onSetModalTab,
  onLoadStandings,
  onRegister,
  onClaim,
  onRequestAuth,
  playSfx,
}) => {
  if (typeof document === 'undefined') return null;

  const en = state.lang === 'en';
  const vis = tierVisuals(item.tier);
  const isFinished = item.status === 'finished';

  return createPortal(
    <div
      className="fixed inset-0 z-[90] bg-black/75 sm:backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md max-h-[85vh] flex flex-col rounded-t-2xl sm:rounded-2xl bg-[#0c101b] border-t sm:border border-slate-800 shadow-2xl overflow-hidden"
      >
        {/* Modal Header */}
        <div
          className={`px-4 py-3.5 border-b border-slate-800/90 flex items-center justify-between gap-2 shrink-0 ${vis.headerBg}`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-11 h-11 rounded-xl border flex items-center justify-center shrink-0 ${vis.iconBox}`}
            >
              {vis.icon}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span
                  className={`px-1.5 py-0.5 rounded border text-[9.5px] font-extrabold uppercase tracking-wide ${vis.badge}`}
                >
                  {en ? item.badgeEn : item.badgeRu}
                </span>
                {item.registered && (
                  <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/40 text-[9.5px] font-extrabold text-emerald-200 uppercase">
                    {en ? 'Joined' : 'Участие'}
                  </span>
                )}
              </div>
              <h3 className="text-[15px] font-black text-white leading-tight truncate mt-0.5">
                {en ? item.titleEn : item.titleRu}
              </h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-xl bg-black/40 hover:bg-slate-800 border border-white/10 text-slate-300 flex items-center justify-center shrink-0"
            aria-label={en ? 'Close' : 'Закрыть'}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="overflow-y-auto p-4 space-y-3">
          {/* Compact KPI strip */}
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-xl bg-[#070a12] border border-slate-800/90 px-2.5 py-2 text-center">
              <div className="text-[9.5px] font-bold text-slate-500 uppercase tracking-wide">
                {en ? 'Capital' : 'Капитал'}
              </div>
              <div
                className={`text-[11px] font-mono-num font-extrabold mt-0.5 truncate ${vis.accentText}`}
              >
                {fmtBracketRange(item.minWorth, item.maxWorthExclusive, en)}
              </div>
            </div>
            <div className="rounded-xl bg-[#070a12] border border-slate-800/90 px-2.5 py-2 text-center">
              <div className="text-[9.5px] font-bold text-slate-500 uppercase tracking-wide flex items-center justify-center gap-1">
                <Users className="w-2.5 h-2.5" />
                {en ? 'Entries' : 'Участников'}
              </div>
              <div className="text-xs font-mono-num font-extrabold text-white mt-0.5">
                {item.filledCount}
              </div>
            </div>
            <div className="rounded-xl bg-[#070a12] border border-slate-800/90 px-2.5 py-2 text-center">
              <div className="text-[9.5px] font-bold text-slate-500 uppercase tracking-wide flex items-center justify-center gap-1">
                <Clock className="w-2.5 h-2.5" />
                {en ? 'Time left' : 'До конца'}
              </div>
              <div className="text-xs font-mono-num font-extrabold text-slate-100 mt-0.5">
                {fmtCountdown(item.endsAt, nowMs, en)}
              </div>
            </div>
          </div>

          {/* My status if registered */}
          {item.registered && (
            <div className="rounded-xl bg-[linear-gradient(135deg,rgba(16,185,129,0.16)_0%,rgba(7,10,18,0.96)_70%)] border border-emerald-500/40 px-3.5 py-2.5 flex items-center justify-between gap-2">
              <div>
                <div className="text-xs font-extrabold text-emerald-200 flex items-center gap-1.5">
                  <Trophy className="w-3.5 h-3.5 text-emerald-300" />
                  <span>
                    {item.scope === 'clan'
                      ? en
                        ? 'Clan rank'
                        : 'Место клана'
                      : en
                        ? 'Your rank'
                        : 'Ваше место'}
                  </span>
                  {item.myRank ? (
                    <RankPill rank={item.myRank} />
                  ) : (
                    <span className="text-slate-400">—</span>
                  )}
                </div>
                <div className="text-[11px] font-mono-num text-slate-300 mt-0.5">
                  {en ? 'Exchange profit:' : 'Прибыль на бирже:'}{' '}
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
                className={`text-base font-mono-num font-black ${
                  (item.myRoiPct ?? 0) >= 0 ? 'text-emerald-300' : 'text-rose-300'
                }`}
              >
                {(item.myRoiPct ?? 0) >= 0 ? '+' : ''}
                {(item.myRoiPct ?? 0).toFixed(2)}%
              </div>
            </div>
          )}

          {/* Concise scoring note */}
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-900/60 text-[11px] text-slate-400">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
            <span>
              {en
                ? 'Exchange trading ROI only. Prizes (profit > $0) are credited automatically when finished.'
                : 'Только ROI с биржи. Призы (прибыль > $0) начисляются автоматически по итогам.'}
            </span>
          </div>

          {/* Register or Claim CTA */}
          {!isFinished &&
            !item.registered &&
            (!sessionReady ? (
              <button
                type="button"
                onClick={() => {
                  onClose();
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
                onClick={() => onRegister(item)}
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
            ))}

          {isFinished && item.claimableReward && (
            <button
              type="button"
              disabled={busyId === item.id}
              onClick={() => onClaim(item)}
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
                onSetModalTab('standings');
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
                onSetModalTab('rewards');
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
                  onClick={() => onLoadStandings(item.id)}
                  className="text-[11px] font-bold text-slate-400 hover:text-white inline-flex items-center gap-1"
                >
                  <RefreshCw className={`w-3 h-3 ${standingsLoading ? 'animate-spin' : ''}`} />
                  <span>{en ? 'Refresh' : 'Обновить'}</span>
                </button>
              </div>

              {standingsLoading && rows.length === 0 ? (
                <div className="text-xs text-slate-400 py-5 text-center">
                  {en ? 'Loading...' : 'Загрузка...'}
                </div>
              ) : rows.length === 0 ? (
                <div className="text-xs text-slate-400 py-5 text-center">
                  {en ? 'No participants yet' : 'Пока нет участников'}
                </div>
              ) : (
                rows.slice(0, 30).map((row) => {
                  const rowCls = row.isMe
                    ? 'bg-emerald-500/15 border border-emerald-400/45'
                    : row.rank === 1
                      ? 'bg-[linear-gradient(90deg,rgba(251,191,36,0.1)_0%,rgba(12,16,27,0.95)_65%)] border border-amber-500/30'
                      : 'bg-[#0c101b] border border-slate-800/75';
                  return (
                    <div
                      key={`${item.id}-${row.subjectId}`}
                      className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-xs ${rowCls}`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <RankBadge rank={row.rank} size="sm" />
                        <span className="w-8 h-8 rounded-xl bg-slate-900 border border-slate-800/90 overflow-hidden flex items-center justify-center shrink-0">
                          {item.scope === 'solo' ? (
                            <AvatarDisplay
                              avatar={row.isMe ? state.avatar : row.avatar}
                              emojiClassName="text-base"
                              alt={row.name}
                            />
                          ) : (
                            <span className="text-base leading-none select-none">{row.avatar}</span>
                          )}
                        </span>
                        <div className="min-w-0">
                          <div className="font-bold text-white truncate">
                            {row.name}
                            {row.clanTag && item.scope === 'solo' ? (
                              <span className="ml-1 text-[11px] text-sky-300">[{row.clanTag}]</span>
                            ) : null}
                          </div>
                          <div className="text-[11px] font-mono-num text-slate-400">
                            {en ? 'Profit:' : 'Биржа:'}{' '}
                            <span
                              className={
                                row.exchangeProfit >= 0 ? 'text-emerald-300' : 'text-rose-300'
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
                          <div className="text-[10.5px] text-amber-300">
                            +{row.reward.stars} ⭐
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          ) : (
            <div className="space-y-2">
              {item.rewards.map((r) => {
                const placeLabel =
                  r.minRank === r.maxRank
                    ? en
                      ? `Place ${r.minRank}`
                      : `${r.minRank} место`
                    : en
                      ? `Places ${r.minRank}–${r.maxRank}`
                      : `Места ${r.minRank}–${r.maxRank}`;
                const boostInfo = rewardBoostInfo(r, en);
                const rStyle = rewardTierStyle(r.minRank);
                return (
                  <div
                    key={`${r.minRank}-${r.maxRank}`}
                    className={`rounded-xl border px-3.5 py-3 space-y-2 ${rStyle.box}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className={`text-xs font-extrabold flex items-center gap-2 ${rStyle.title}`}>
                        <RankBadge rank={r.minRank} size="sm" />
                        <span>{placeLabel}</span>
                      </div>
                      <span className="text-xs font-mono-num font-black text-emerald-300">
                        {fmtUsd(r.cashUsd)}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11.5px] font-mono-num font-bold pt-1.5 border-t border-white/10">
                      <span className="text-amber-300">+{r.stars} ⭐</span>
                      <span className="text-sky-300">+{r.seasonPoints} SP</span>
                      {r.clanTreasuryUsd ? (
                        <span className="text-indigo-300">
                          {en ? 'Treasury' : 'Казна'} +{fmtUsd(r.clanTreasuryUsd)}
                        </span>
                      ) : null}
                      {boostInfo ? (
                        <span className="inline-flex items-center gap-1 text-purple-200 font-semibold">
                          {boostInfo.icon}
                          <span>{boostInfo.title}</span>
                        </span>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
