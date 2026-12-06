import React from 'react';
import type { GameState, MinigameId } from '../types/game';
import type { SoundKind } from '../utils/soundFx';
import { BattleshipPanel } from './BattleshipPanel';
import { MafiaPanel } from './MafiaPanel';

export interface MinigamesHubProps {
  state: GameState;
  activeGame: MinigameId;
  hasOnlineSession: boolean;
  hasClan: boolean;
  waitingMafiaCount?: number;
  waitingBattleshipCount?: number;
  pendingMafiaCode?: string | null;
  pendingBattleshipCode?: string | null;
  onSelectGame: (game: MinigameId) => void;
  onClearPendingMafiaCode?: () => void;
  onClearPendingBattleshipCode?: () => void;
  onRecordMinigameResult?: (game: 'mafia' | 'battleship' | 'battleship_bot', won: boolean) => void;
  onPostChatInvite: (channel: 'global' | 'clan', text: string) => void;
  onShareInvite: (text: string) => void;
  notify: (msg: string) => void;
  playSfx: (kind: SoundKind) => void;
}

export const MinigamesHub: React.FC<MinigamesHubProps> = ({
  state,
  activeGame,
  hasOnlineSession,
  hasClan,
  waitingMafiaCount = 0,
  waitingBattleshipCount = 0,
  pendingMafiaCode,
  pendingBattleshipCode,
  onSelectGame,
  onClearPendingMafiaCode,
  onClearPendingBattleshipCode,
  onRecordMinigameResult,
  onPostChatInvite,
  onShareInvite,
  notify,
  playSfx,
}) => {
  const isEn = state.lang === 'en';

  return (
    <div className="space-y-2.5">
      {/* Compact 2-game segmented switcher */}
      <div className="grid grid-cols-2 gap-1.5 p-1.5 rounded-2xl bg-[#0c101b] border border-slate-800/90">
        <button
          type="button"
          onClick={() => {
            if (activeGame !== 'mafia') playSfx('click');
            onSelectGame('mafia');
          }}
          className={`min-h-[42px] px-2.5 rounded-xl border flex items-center justify-center gap-1.5 transition active:scale-[0.98] ${
            activeGame === 'mafia'
              ? 'bg-gradient-to-r from-rose-500/20 to-purple-500/20 border-rose-400/55 text-white'
              : 'bg-[#070a12] hover:bg-slate-800/80 border-slate-800/90 text-slate-300'
          }`}
        >
          <span className="text-base leading-none shrink-0">🎭</span>
          <span className="text-xs font-extrabold leading-tight text-center">
            {isEn ? 'Mafia' : 'Мафия'}
          </span>
          {waitingMafiaCount > 0 && (
            <span className="px-1.5 py-0.5 rounded-md bg-emerald-500/25 border border-emerald-400/50 text-[10px] font-extrabold font-mono-num text-emerald-200 leading-none shrink-0">
              {waitingMafiaCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => {
            if (activeGame !== 'battleship') playSfx('click');
            onSelectGame('battleship');
          }}
          className={`min-h-[42px] px-2.5 rounded-xl border flex items-center justify-center gap-1.5 transition active:scale-[0.98] ${
            activeGame === 'battleship'
              ? 'bg-gradient-to-r from-sky-500/20 to-indigo-500/20 border-sky-400/55 text-white'
              : 'bg-[#070a12] hover:bg-slate-800/80 border-slate-800/90 text-slate-300'
          }`}
        >
          <span className="text-base leading-none shrink-0">⚓</span>
          <span className="text-xs font-extrabold leading-tight text-center">
            {isEn ? 'Battleship' : 'Морской бой'}
          </span>
          {waitingBattleshipCount > 0 && (
            <span className="px-1.5 py-0.5 rounded-md bg-emerald-500/25 border border-emerald-400/50 text-[10px] font-extrabold font-mono-num text-emerald-200 leading-none shrink-0">
              {waitingBattleshipCount}
            </span>
          )}
        </button>
      </div>

      {/* Active Mini-Game Panel */}
      {activeGame === 'mafia' ? (
        <MafiaPanel
          state={state}
          hasOnlineSession={hasOnlineSession}
          hasClan={hasClan}
          pendingRoomCode={pendingMafiaCode}
          onClearPendingCode={onClearPendingMafiaCode}
          onMatchFinished={(won) => onRecordMinigameResult?.('mafia', won)}
          onPostChatInvite={onPostChatInvite}
          onShareInvite={onShareInvite}
          notify={notify}
          playSfx={playSfx}
        />
      ) : (
        <BattleshipPanel
          state={state}
          hasOnlineSession={hasOnlineSession}
          hasClan={hasClan}
          pendingRoomCode={pendingBattleshipCode}
          onClearPendingCode={onClearPendingBattleshipCode}
          onMatchFinished={(mode, won) =>
            onRecordMinigameResult?.(mode === 'bot' ? 'battleship_bot' : 'battleship', won)
          }
          onPostChatInvite={onPostChatInvite}
          onShareInvite={onShareInvite}
          notify={notify}
          playSfx={playSfx}
        />
      )}
    </div>
  );
};
