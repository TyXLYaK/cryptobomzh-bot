import React, { Suspense } from 'react';
import type { GameState, MinigameId } from '../types/game';
import type { MinigameCashSync, RaceEconomySnapshot } from '../utils/api/minigamesApi';
import type { FriendEntry } from '../utils/api/socialApi';
import { LazyErrorBoundary, lazyRetry } from '../utils/lazyRetry';
import type { SoundKind } from '../utils/soundFx';
import type { InviteShareCardParams } from '../utils/shareCard';
import { MinigameTabIcon } from './art/MinigameTabIcon';
import type { MinimizedMinigameRoom } from '../hooks/useMinimizedMinigameRoom';
import { Award, Crown, Medal, Shield } from 'lucide-react';
import { EnergyIcon, MentalIcon } from './HudIcons';

const BattleshipPanel = lazyRetry(() =>
  import('./BattleshipPanel').then((m) => ({ default: m.BattleshipPanel }))
);
const MafiaPanel = lazyRetry(() =>
  import('./MafiaPanel').then((m) => ({ default: m.MafiaPanel }))
);
const RacePanel = lazyRetry(() =>
  import('./RacePanel').then((m) => ({ default: m.RacePanel }))
);

export interface MinigamesHubProps {
  state: GameState;
  activeGame: MinigameId;
  hasOnlineSession: boolean;
  hasClan: boolean;
  waitingMafiaCount?: number;
  waitingBattleshipCount?: number;
  waitingRaceCount?: number;
  pendingMafiaCode?: string | null;
  pendingBattleshipCode?: string | null;
  pendingRaceCode?: string | null;
  friends?: FriendEntry[];
  onRefreshFriends?: () => void;
  onSelectGame: (game: MinigameId) => void;
  onClearPendingMafiaCode?: () => void;
  onClearPendingBattleshipCode?: () => void;
  onClearPendingRaceCode?: () => void;
  onRecordMinigameResult?: (game: 'mafia' | 'battleship' | 'battleship_bot' | 'race', won: boolean) => void;
  onMatchActiveChange?: (active: boolean) => void;
  onMinimizeRoom?: (info: Omit<MinimizedMinigameRoom, 'started'>) => void;
  onRoomActiveCode?: (code: string) => void;
  onSyncRaceEconomy?: (eco: RaceEconomySnapshot) => void;
  onSyncCashEconomy?: (eco: MinigameCashSync) => void;
  onPostChatInvite: (channel: 'global' | 'clan', text: string) => void;
  onShareInvite: (text: string, card?: InviteShareCardParams) => void;
  notify: (msg: string) => void;
  playSfx: (kind: SoundKind, extra?: { mult?: number }) => void;
}

export const MinigamesHub: React.FC<MinigamesHubProps> = ({
  state,
  activeGame,
  hasOnlineSession,
  hasClan,
  waitingMafiaCount = 0,
  waitingBattleshipCount = 0,
  waitingRaceCount = 0,
  pendingMafiaCode,
  pendingBattleshipCode,
  pendingRaceCode,
  friends = [],
  onRefreshFriends,
  onSelectGame,
  onClearPendingMafiaCode,
  onClearPendingBattleshipCode,
  onClearPendingRaceCode,
  onRecordMinigameResult,
  onMatchActiveChange,
  onMinimizeRoom,
  onRoomActiveCode,
  onSyncRaceEconomy,
  onSyncCashEconomy,
  onPostChatInvite,
  onShareInvite,
  notify,
  playSfx,
}) => {
  const isEn = state.lang === 'en';
  const [matchActive, setMatchActive] = React.useState(false);

  const handleMatchActiveChange = React.useCallback(
    (active: boolean) => {
      setMatchActive(active);
      onMatchActiveChange?.(active);
    },
    [onMatchActiveChange]
  );

  React.useEffect(() => {
    return () => {
      onMatchActiveChange?.(false);
    };
  }, [onMatchActiveChange]);

  const panelFallback = (
    <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-8 text-center text-xs text-slate-400">
      {isEn ? 'Loading arena…' : 'Загрузка арены…'}
    </div>
  );

  return (
    <div className="space-y-2.5">
      {/* Compact 3-game segmented switcher (hidden during active match to maximize viewport) */}
      {!matchActive && (
      <div className="grid grid-cols-3 gap-1.5 p-1.5 rounded-2xl bg-[#0c101b] border border-slate-800/90">
        <button
          type="button"
          onClick={() => {
            if (activeGame !== 'mafia') playSfx('nav');
            onSelectGame('mafia');
          }}
          className={`relative min-h-[48px] sm:min-h-[42px] px-1.5 sm:px-2 py-1 rounded-xl border flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 transition active:scale-[0.98] min-w-0 ${
            activeGame === 'mafia'
              ? 'bg-gradient-to-r from-rose-500/20 to-purple-500/20 border-rose-400/55 text-white'
              : 'bg-[#070a12] hover:bg-slate-800/80 border-slate-800/90 text-slate-300'
          }`}
        >
          <MinigameTabIcon game="mafia" className="w-5 h-5 shrink-0" />
          <span className="text-[11px] sm:text-xs font-extrabold leading-tight text-center truncate max-w-full">
            {isEn ? 'Mafia' : 'Мафия'}
          </span>
          {waitingMafiaCount > 0 && (
            <span className="absolute top-1 right-1 sm:static px-1.5 py-0.5 rounded-md bg-emerald-500/25 border border-emerald-400/50 text-[9.5px] sm:text-[10px] font-extrabold font-mono-num text-emerald-200 leading-none shrink-0">
              {waitingMafiaCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => {
            if (activeGame !== 'battleship') playSfx('nav');
            onSelectGame('battleship');
          }}
          className={`relative min-h-[48px] sm:min-h-[42px] px-1.5 sm:px-2 py-1 rounded-xl border flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 transition active:scale-[0.98] min-w-0 ${
            activeGame === 'battleship'
              ? 'bg-gradient-to-r from-sky-500/20 to-indigo-500/20 border-sky-400/55 text-white'
              : 'bg-[#070a12] hover:bg-slate-800/80 border-slate-800/90 text-slate-300'
          }`}
        >
          <MinigameTabIcon game="battleship" className="w-5 h-5 shrink-0" />
          <span className="text-[11px] sm:text-xs font-extrabold leading-tight text-center truncate max-w-full">
            {isEn ? 'Battleship' : 'Морской бой'}
          </span>
          {waitingBattleshipCount > 0 && (
            <span className="absolute top-1 right-1 sm:static px-1.5 py-0.5 rounded-md bg-emerald-500/25 border border-emerald-400/50 text-[9.5px] sm:text-[10px] font-extrabold font-mono-num text-emerald-200 leading-none shrink-0">
              {waitingBattleshipCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => {
            if (activeGame !== 'race') playSfx('nav');
            onSelectGame('race');
          }}
          className={`relative min-h-[48px] sm:min-h-[42px] px-1.5 sm:px-2 py-1 rounded-xl border flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 transition active:scale-[0.98] min-w-0 ${
            activeGame === 'race'
              ? 'bg-gradient-to-r from-emerald-500/20 to-amber-500/20 border-emerald-400/55 text-white'
              : 'bg-[#070a12] hover:bg-slate-800/80 border-slate-800/90 text-slate-300'
          }`}
        >
          <MinigameTabIcon game="race" className="w-5 h-5 shrink-0" />
          <span className="text-[11px] sm:text-xs font-extrabold leading-tight text-center truncate max-w-full">
            {isEn ? 'Grand Prix' : 'Гран-При'}
          </span>
          {waitingRaceCount > 0 && (
            <span className="absolute top-1 right-1 sm:static px-1.5 py-0.5 rounded-md bg-emerald-500/25 border border-emerald-400/50 text-[9.5px] sm:text-[10px] font-extrabold font-mono-num text-emerald-200 leading-none shrink-0">
              {waitingRaceCount}
            </span>
          )}
        </button>
      </div>
      )}

      {!matchActive && (() => {
        const streak = Math.max(0, Math.floor(Number(state.stats.minigameWinStreak) || 0));
        const bestStreak = Math.max(streak, Math.floor(Number(state.stats.minigameBestStreak) || 0));
        const seasonWins = Math.max(0, Math.floor(Number(state.stats.seasonMinigameWins) || 0));
        const seasonGames = Math.max(0, Math.floor(Number(state.stats.seasonMinigameGames) || 0));
        const litSegments = streak === 0 ? 0 : streak % 3 === 0 ? 3 : streak % 3;
        const arenaTier =
          seasonWins >= 15
            ? { icon: <Crown className="w-3.5 h-3.5 shrink-0 text-cyan-300" />, ru: 'Чемпион', en: 'Champion', cls: 'text-cyan-300' }
            : seasonWins >= 8
              ? { icon: <Award className="w-3.5 h-3.5 shrink-0 text-amber-300" />, ru: 'Мастер', en: 'Master', cls: 'text-amber-300' }
              : seasonWins >= 3
                ? { icon: <Medal className="w-3.5 h-3.5 shrink-0 text-slate-200" />, ru: 'Боец', en: 'Contender', cls: 'text-slate-200' }
                : { icon: <Shield className="w-3.5 h-3.5 shrink-0 text-amber-500/90" />, ru: 'Новичок', en: 'Rookie', cls: 'text-amber-500/90' };
        return (
          <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 px-3 py-2 flex flex-wrap items-center justify-between gap-x-2.5 gap-y-1 text-[11px]">
            <div className="flex items-center gap-2 min-w-0 flex-wrap">
              <span className="font-bold text-slate-200 truncate">
                {isEn ? 'Hot Hand' : 'Горячая рука'}
              </span>
              <div className="flex items-center gap-1 shrink-0" aria-label={`${litSegments}/3`}>
                {[0, 1, 2].map((idx) => (
                  <span
                    key={idx}
                    className={`h-2 w-3.5 rounded-sm transition ${
                      idx < litSegments
                        ? 'bg-gradient-to-r from-amber-400 to-rose-400'
                        : 'bg-slate-800 border border-slate-700/80'
                    }`}
                  />
                ))}
              </div>
              <span className="font-mono-num font-extrabold text-amber-300 shrink-0 whitespace-nowrap">
                🔥{streak}
              </span>
              <span className="inline-flex items-center gap-1 text-[10px] text-slate-400 font-mono-num whitespace-nowrap">
                <span>| 3W:</span>
                <span className="inline-flex items-center gap-0.5 text-emerald-300 font-bold">
                  <EnergyIcon className="w-3 h-3 shrink-0" />
                  +15
                </span>
                <span className="inline-flex items-center gap-0.5 text-sky-300 font-bold">
                  <MentalIcon className="w-3 h-3 shrink-0" />
                  +10
                </span>
                <span className="hidden sm:inline text-amber-300 font-bold">+25pts</span>
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0 font-mono-num whitespace-nowrap">
              <span className={`font-extrabold inline-flex items-center gap-1 ${arenaTier.cls}`}>
                {arenaTier.icon}
                <span>{isEn ? arenaTier.en : arenaTier.ru}</span>
              </span>
              <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
              <span className="text-slate-300 font-bold">
                {seasonWins}/{seasonGames}W
              </span>
              {bestStreak >= 2 && (
                <span className="text-[10px] text-slate-400">
                  ({isEn ? 'Best' : 'Пик'} {bestStreak})
                </span>
              )}
            </div>
          </div>
        );
      })()}

      {/* Active Mini-Game Panel (individually code-split with retry + error boundary) */}
      <LazyErrorBoundary lang={state.lang} resetKey={activeGame}>
        <Suspense fallback={panelFallback}>
          {activeGame === 'mafia' ? (
            <MafiaPanel
              state={state}
              hasOnlineSession={hasOnlineSession}
              hasClan={hasClan}
              pendingRoomCode={pendingMafiaCode}
              friends={friends}
              onRefreshFriends={onRefreshFriends}
              onClearPendingCode={onClearPendingMafiaCode}
              onMatchFinished={(won) => onRecordMinigameResult?.('mafia', won)}
              onMatchActiveChange={handleMatchActiveChange}
              onMinimizeRoom={onMinimizeRoom}
              onRoomActiveCode={onRoomActiveCode}
              onSyncCashEconomy={onSyncCashEconomy}
              onPostChatInvite={onPostChatInvite}
              onShareInvite={onShareInvite}
              notify={notify}
              playSfx={playSfx}
            />
          ) : activeGame === 'battleship' ? (
            <BattleshipPanel
              state={state}
              hasOnlineSession={hasOnlineSession}
              hasClan={hasClan}
              pendingRoomCode={pendingBattleshipCode}
              friends={friends}
              onRefreshFriends={onRefreshFriends}
              onClearPendingCode={onClearPendingBattleshipCode}
              onMatchFinished={(mode, won) =>
                onRecordMinigameResult?.(mode === 'bot' ? 'battleship_bot' : 'battleship', won)
              }
              onMatchActiveChange={handleMatchActiveChange}
              onMinimizeRoom={onMinimizeRoom}
              onRoomActiveCode={onRoomActiveCode}
              onSyncCashEconomy={onSyncCashEconomy}
              onPostChatInvite={onPostChatInvite}
              onShareInvite={onShareInvite}
              notify={notify}
              playSfx={playSfx}
            />
          ) : (
            <RacePanel
              state={state}
              hasOnlineSession={hasOnlineSession}
              hasClan={hasClan}
              pendingRoomCode={pendingRaceCode}
              friends={friends}
              onRefreshFriends={onRefreshFriends}
              onClearPendingCode={onClearPendingRaceCode}
              onSyncEconomy={onSyncRaceEconomy}
              onMatchFinished={(won) => onRecordMinigameResult?.('race', won)}
              onMatchActiveChange={handleMatchActiveChange}
              onMinimizeRoom={onMinimizeRoom}
              onRoomActiveCode={onRoomActiveCode}
              onPostChatInvite={onPostChatInvite}
              onShareInvite={onShareInvite}
              notify={notify}
              playSfx={playSfx}
            />
          )}
        </Suspense>
      </LazyErrorBoundary>
    </div>
  );
};
