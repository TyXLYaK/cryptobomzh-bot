import React, { Suspense } from 'react';
import type { GameState, MinigameId } from '../types/game';
import type { RaceEconomySnapshot } from '../utils/api';
import { LazyErrorBoundary, lazyRetry } from '../utils/lazyRetry';
import type { SoundKind } from '../utils/soundFx';
import { MinigameTabIcon } from './ShopItemArt';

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
  onSelectGame: (game: MinigameId) => void;
  onClearPendingMafiaCode?: () => void;
  onClearPendingBattleshipCode?: () => void;
  onClearPendingRaceCode?: () => void;
  onRecordMinigameResult?: (game: 'mafia' | 'battleship' | 'battleship_bot' | 'race', won: boolean) => void;
  onSyncRaceEconomy?: (eco: RaceEconomySnapshot) => void;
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
  waitingRaceCount = 0,
  pendingMafiaCode,
  pendingBattleshipCode,
  pendingRaceCode,
  onSelectGame,
  onClearPendingMafiaCode,
  onClearPendingBattleshipCode,
  onClearPendingRaceCode,
  onRecordMinigameResult,
  onSyncRaceEconomy,
  onPostChatInvite,
  onShareInvite,
  notify,
  playSfx,
}) => {
  const isEn = state.lang === 'en';

  const panelFallback = (
    <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-8 text-center text-xs text-slate-400">
      {isEn ? 'Loading arena…' : 'Загрузка арены…'}
    </div>
  );

  return (
    <div className="space-y-2.5">
      {/* Compact 3-game segmented switcher */}
      <div className="grid grid-cols-3 gap-1.5 p-1.5 rounded-2xl bg-[#0c101b] border border-slate-800/90">
        <button
          type="button"
          onClick={() => {
            if (activeGame !== 'mafia') playSfx('nav');
            onSelectGame('mafia');
          }}
          className={`min-h-[42px] px-2 rounded-xl border flex items-center justify-center gap-1.5 transition active:scale-[0.98] ${
            activeGame === 'mafia'
              ? 'bg-gradient-to-r from-rose-500/20 to-purple-500/20 border-rose-400/55 text-white'
              : 'bg-[#070a12] hover:bg-slate-800/80 border-slate-800/90 text-slate-300'
          }`}
        >
          <MinigameTabIcon game="mafia" className="w-5 h-5 shrink-0" />
          <span className="text-xs font-extrabold leading-tight text-center truncate">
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
            if (activeGame !== 'battleship') playSfx('nav');
            onSelectGame('battleship');
          }}
          className={`min-h-[42px] px-2 rounded-xl border flex items-center justify-center gap-1.5 transition active:scale-[0.98] ${
            activeGame === 'battleship'
              ? 'bg-gradient-to-r from-sky-500/20 to-indigo-500/20 border-sky-400/55 text-white'
              : 'bg-[#070a12] hover:bg-slate-800/80 border-slate-800/90 text-slate-300'
          }`}
        >
          <MinigameTabIcon game="battleship" className="w-5 h-5 shrink-0" />
          <span className="text-xs font-extrabold leading-tight text-center truncate">
            {isEn ? 'Battleship' : 'Морской бой'}
          </span>
          {waitingBattleshipCount > 0 && (
            <span className="px-1.5 py-0.5 rounded-md bg-emerald-500/25 border border-emerald-400/50 text-[10px] font-extrabold font-mono-num text-emerald-200 leading-none shrink-0">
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
          className={`min-h-[42px] px-2 rounded-xl border flex items-center justify-center gap-1.5 transition active:scale-[0.98] ${
            activeGame === 'race'
              ? 'bg-gradient-to-r from-emerald-500/20 to-amber-500/20 border-emerald-400/55 text-white'
              : 'bg-[#070a12] hover:bg-slate-800/80 border-slate-800/90 text-slate-300'
          }`}
        >
          <MinigameTabIcon game="race" className="w-5 h-5 shrink-0" />
          <span className="text-xs font-extrabold leading-tight text-center truncate">
            {isEn ? 'Grand Prix' : 'Гран-При'}
          </span>
          {waitingRaceCount > 0 && (
            <span className="px-1.5 py-0.5 rounded-md bg-emerald-500/25 border border-emerald-400/50 text-[10px] font-extrabold font-mono-num text-emerald-200 leading-none shrink-0">
              {waitingRaceCount}
            </span>
          )}
        </button>
      </div>

      {/* Active Mini-Game Panel (individually code-split with retry + error boundary) */}
      <LazyErrorBoundary lang={state.lang} resetKey={activeGame}>
        <Suspense fallback={panelFallback}>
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
          ) : activeGame === 'battleship' ? (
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
          ) : (
            <RacePanel
              state={state}
              hasOnlineSession={hasOnlineSession}
              hasClan={hasClan}
              pendingRoomCode={pendingRaceCode}
              onClearPendingCode={onClearPendingRaceCode}
              onSyncEconomy={onSyncRaceEconomy}
              onMatchFinished={(won) => onRecordMinigameResult?.('race', won)}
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
