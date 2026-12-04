import React from 'react';
import { Gamepad2 } from 'lucide-react';
import type { GameState, MinigameId } from '../types/game';
import type { SoundKind } from '../utils/soundFx';
import { BattleshipPanel } from './BattleshipPanel';
import { MafiaPanel } from './MafiaPanel';

export interface MinigamesHubProps {
  state: GameState;
  activeGame: MinigameId;
  hasOnlineSession: boolean;
  hasClan: boolean;
  pendingMafiaCode?: string | null;
  pendingBattleshipCode?: string | null;
  onSelectGame: (game: MinigameId) => void;
  onClearPendingMafiaCode?: () => void;
  onClearPendingBattleshipCode?: () => void;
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
  pendingMafiaCode,
  pendingBattleshipCode,
  onSelectGame,
  onClearPendingMafiaCode,
  onClearPendingBattleshipCode,
  onPostChatInvite,
  onShareInvite,
  notify,
  playSfx,
}) => {
  const isEn = state.lang === 'en';

  return (
    <div className="space-y-3">
      {/* Mini-Games Hub Header & Game Switcher */}
      <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2 px-0.5">
          <div className="flex items-center gap-2">
            <Gamepad2 className="w-4 h-4 text-indigo-400" />
            <span className="text-xs font-extrabold text-white tracking-tight">
              {isEn ? 'Mini-Games Lounge' : 'Зал мини-игр'}
            </span>
          </div>
          <span className="text-[10px] text-slate-400 font-medium">
            {isEn ? 'Play with real players' : 'Онлайн-комнаты · Без ставок'}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              if (activeGame !== 'mafia') playSfx('click');
              onSelectGame('mafia');
            }}
            className={`p-2.5 rounded-xl border text-left flex items-center gap-2.5 transition active:scale-[0.98] ${
              activeGame === 'mafia'
                ? 'bg-gradient-to-r from-rose-500/20 to-purple-500/20 border-rose-400/60 text-white'
                : 'bg-[#070a12] hover:bg-slate-800/80 border-slate-800 text-slate-300'
            }`}
          >
            <span className="w-9 h-9 rounded-lg bg-rose-500/15 border border-rose-400/35 flex items-center justify-center text-lg shrink-0">
              🎭
            </span>
            <div className="min-w-0">
              <div className="text-xs font-extrabold truncate">
                {isEn ? 'Crypto Mafia' : 'Крипто-Мафия'}
              </div>
              <div className="text-[10px] text-slate-400 leading-tight truncate">
                {isEn ? '5–10 players · Roles' : '5–10 игроков · Роли'}
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              if (activeGame !== 'battleship') playSfx('click');
              onSelectGame('battleship');
            }}
            className={`p-2.5 rounded-xl border text-left flex items-center gap-2.5 transition active:scale-[0.98] ${
              activeGame === 'battleship'
                ? 'bg-gradient-to-r from-sky-500/20 to-indigo-500/20 border-sky-400/60 text-white'
                : 'bg-[#070a12] hover:bg-slate-800/80 border-slate-800 text-slate-300'
            }`}
          >
            <span className="w-9 h-9 rounded-lg bg-sky-500/15 border border-sky-400/35 flex items-center justify-center text-lg shrink-0">
              ⚓
            </span>
            <div className="min-w-0">
              <div className="text-xs font-extrabold truncate">
                {isEn ? 'Battleship' : 'Морской бой'}
              </div>
              <div className="text-[10px] text-slate-400 leading-tight truncate">
                {isEn ? '1v1 · 10×10 Fleet' : '1 на 1 · Поле 10×10'}
              </div>
            </div>
          </button>
        </div>
      </div>

      {/* Active Mini-Game Panel */}
      {activeGame === 'mafia' ? (
        <MafiaPanel
          state={state}
          hasOnlineSession={hasOnlineSession}
          hasClan={hasClan}
          pendingRoomCode={pendingMafiaCode}
          onClearPendingCode={onClearPendingMafiaCode}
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
          onPostChatInvite={onPostChatInvite}
          onShareInvite={onShareInvite}
          notify={notify}
          playSfx={playSfx}
        />
      )}
    </div>
  );
};
