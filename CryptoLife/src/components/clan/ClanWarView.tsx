import React from 'react';
import { ArrowRight, Clock, Trophy } from 'lucide-react';
import { I18N } from '../../data/gameData';
import type { CoinId, GameState } from '../../types/game';
import type { RemoteClan } from '../../utils/api/socialApi';
import {
  formatMmSs,
  formatUsd,
  getPlayerSyndicateInfo,
  getUtcDayCountdown,
  getWhaleWaveState,
} from '../../utils/gameEngine';

interface ClanWarViewProps {
  state: GameState;
  inClan: boolean;
  mySyndicate: ReturnType<typeof getPlayerSyndicateInfo>;
  whale: ReturnType<typeof getWhaleWaveState>;
  utcDaily: ReturnType<typeof getUtcDayCountdown>;
  directoryClans: RemoteClan[];
  onJumpToWhale: (coinId: CoinId) => void;
}

export const ClanWarView: React.FC<ClanWarViewProps> = ({
  state,
  inClan,
  mySyndicate,
  whale,
  utcDaily,
  directoryClans,
  onJumpToWhale,
}) => {
  const t = I18N[state.lang];
  const isEn = state.lang === 'en';

  return (
    <div className="space-y-3.5 pt-0.5">
      {/* Whale Wave Card */}
      <div
        className={`rounded-2xl border overflow-hidden ${
          whale.isActive
            ? 'bg-[#0c101b] border-sky-400/45'
            : 'bg-[#0c101b] border-slate-800/90'
        }`}
      >
        <div className="px-3.5 py-2.5 bg-sky-500/[0.06] border-b border-sky-400/20 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-6 h-6 rounded-lg bg-sky-500/15 border border-sky-400/30 flex items-center justify-center text-sm shrink-0">
              🐋
            </span>
            <span className="text-[13px] font-bold text-sky-200 tracking-tight truncate">
              {t.whalePanelTitle}
            </span>
          </div>
          <span className="text-xs font-extrabold text-amber-300 font-mono-num shrink-0">
            {formatMmSs(whale.secLeft)}
          </span>
        </div>

        <div className="p-3.5 space-y-3">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-mono-num font-bold text-white">
              {whale.coinId}{' '}
              <span className="text-slate-400 font-normal">
                | {whale.isActive
                  ? isEn ? 'Live | +10% PnL' : 'Активно | +10% PnL'
                  : isEn ? '10 min wave' : 'Волна 10 мин'}
              </span>
            </span>
            <span className="text-[11px] text-slate-400 shrink-0">
              {whale.isActive
                ? isEn ? 'Ends in' : 'До конца'
                : isEn ? 'Starts in' : 'Старт через'}
            </span>
          </div>

          <button
            type="button"
            onClick={() => onJumpToWhale(whale.coinId)}
            className="w-full min-h-[42px] rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/45 text-sky-100 text-xs font-bold flex items-center justify-center gap-1.5 transition"
          >
            <span>{isEn ? `Trade ${whale.coinId} Now` : `Открыть ${whale.coinId} на бирже`}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Daily Standings Table */}
      <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 divide-y divide-slate-800/70 overflow-hidden">
        <div className="px-3.5 py-2.5 bg-amber-500/[0.06] border-b border-amber-400/20 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-6 h-6 rounded-lg bg-amber-500/15 border border-amber-400/30 text-amber-300 flex items-center justify-center shrink-0">
              <Trophy className="w-3.5 h-3.5" />
            </span>
            <span className="text-[13px] font-bold text-amber-200 tracking-tight truncate">
              {t.dailyTournamentTitle}
            </span>
          </div>
          <div className="text-[11px] font-mono-num font-bold text-amber-300 flex items-center gap-1 shrink-0">
            <Clock className="w-3 h-3 text-amber-300/80" />
            <span>{utcDaily.hhmmss}</span>
          </div>
        </div>

        <div className="px-3.5 py-2 bg-[#080c15] text-[11px] text-slate-400 flex items-center justify-between gap-2">
          {inClan ? (
            <>
              <span className="truncate">
                <strong className="text-amber-300 font-mono-num">[{mySyndicate.tag}]</strong> |{' '}
                {isEn ? 'Your PnL:' : 'Твой PnL:'}{' '}
                <strong className={`font-mono-num ${state.dailyTournamentPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                  {state.dailyTournamentPnl >= 0 ? '+' : ''}
                  {formatUsd(state.dailyTournamentPnl)}
                </strong>
              </span>
              <span className="text-[10.5px] text-slate-500 shrink-0">{t.tournamentResetLabel}</span>
            </>
          ) : (
            <span>
              {isEn
                ? 'Join or found a clan for daily prizes'
                : 'Вступи в клан или создай свой для участия в призах'}
            </span>
          )}
        </div>

        {directoryClans.length === 0 ? (
          <div className="px-4 py-6 text-center text-xs text-slate-400">
            {isEn
              ? 'No player clans exist yet. Found the very first clan!'
              : 'Кланов пока нет — первый клан ещё никто не создал!'}
          </div>
        ) : (
          directoryClans.map((syn, idx) => {
            const isMine = inClan && state.customSyndicate?.tag === syn.tag;
            return (
              <div
                key={syn.tag}
                className={`flex items-center justify-between px-3.5 py-3 ${
                  isMine ? 'bg-sky-500/[0.08]' : ''
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="text-xs font-bold text-slate-400 w-5 font-mono-num">#{idx + 1}</span>
                  <span className="text-lg shrink-0">{syn.icon}</span>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-white truncate">
                      [{syn.tag}] {syn.name}
                    </div>
                    <div className="text-[11px] text-slate-400 font-mono-num">
                      {syn.members} {isEn ? 'm.' : 'уч.'}
                      {syn.onlineCount > 0 ? ` | ${syn.onlineCount} ${isEn ? 'online' : 'онлайн'}` : ''}
                      {idx < 3 ? ` | 🏆 $${idx === 0 ? 120 : idx === 1 ? 75 : 40}` : ''}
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
            );
          })
        )}
      </div>
    </div>
  );
};
