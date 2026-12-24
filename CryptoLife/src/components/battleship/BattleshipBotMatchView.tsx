import React from 'react';
import { Bot, HelpCircle, LogOut, RotateCcw, Trophy } from 'lucide-react';
import { countRemainingShips, type BattleshipShip } from '../../core/battleship';
import type { SoundKind } from '../../utils/soundFx';
import { bsPhaseMeta, type BotMatchState } from './battleshipHelpers';

export interface BattleshipBotMatchViewProps {
  botMatch: BotMatchState;
  draftShips: BattleshipShip[];
  isEn: boolean;
  onOpenHelp: () => void;
  onExit: () => void;
  onRematch: () => void;
  playSfx: (kind: SoundKind, extra?: { mult?: number }) => void;
  placementBoard: React.ReactNode;
  combatBoards: React.ReactNode;
  helpOverlay: React.ReactNode;
}

export const BattleshipBotMatchView: React.FC<BattleshipBotMatchViewProps> = ({
  botMatch,
  draftShips,
  isEn,
  onOpenHelp,
  onExit,
  onRematch,
  playSfx,
  placementBoard,
  combatBoards,
  helpOverlay,
}) => {
  const isMyTurn = botMatch.phase === 'playing' && botMatch.turn === 'player';
  const phaseMeta = bsPhaseMeta(botMatch.phase, isMyTurn, isEn);
  const myShipsRem =
    botMatch.phase === 'placing'
      ? draftShips.length
      : countRemainingShips(botMatch.playerShips, botMatch.botShots);
  const botShipsRem = countRemainingShips(botMatch.botShips, botMatch.playerShots);
  const lastEvent = isEn ? botMatch.lastEventEn : botMatch.lastEventRu;

  return (
    <div className="space-y-2.5" data-tour="battleship-bot">
      <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-8 h-8 rounded-xl bg-sky-500/15 border border-sky-400/35 flex items-center justify-center shrink-0">
              <Bot className="w-4 h-4 text-sky-300" />
            </span>
            <div className="min-w-0">
              <div className="text-xs font-extrabold text-white truncate">
                {isEn ? 'Battleship | vs Bot' : 'Морской бой | Бот'}
              </div>
              <div className="flex items-center gap-1.5 mt-0.5">
                <span className={`inline-flex items-center px-1.5 py-0.5 rounded-md border text-[10px] font-bold ${phaseMeta.tone}`}>
                  {phaseMeta.text}
                </span>
                <span className="text-[10px] font-mono-num text-slate-400">
                  🚢 {myShipsRem}/{botShipsRem}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                playSfx('nav');
                onOpenHelp();
              }}
              aria-label={isEn ? 'Rules' : 'Правила'}
              className="w-8 h-8 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 flex items-center justify-center"
            >
              <HelpCircle className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                playSfx('cancel');
                onExit();
              }}
              className="h-8 px-2.5 rounded-xl bg-slate-900 hover:bg-rose-950/50 border border-slate-700 hover:border-rose-500/45 text-slate-300 hover:text-rose-200 text-[11px] font-bold flex items-center gap-1"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>{isEn ? 'Exit' : 'Выйти'}</span>
            </button>
          </div>
        </div>
      </div>

      {lastEvent && (
        <div className="rounded-xl bg-[#0c101b] border border-slate-800/90 px-3 py-2 text-xs text-sky-100 font-medium">
          {lastEvent}
        </div>
      )}

      {botMatch.phase === 'finished' && (
        <div
          className={`rounded-2xl border p-3.5 flex items-center justify-between gap-3 ${
            botMatch.winner === 'player'
              ? 'bg-gradient-to-r from-emerald-950/60 via-[#0c101b] to-teal-950/40 border-emerald-400/50'
              : 'bg-gradient-to-r from-rose-950/55 via-[#0c101b] to-slate-950/50 border-rose-400/45'
          }`}
        >
          <div className="text-sm font-extrabold text-white flex items-center gap-1.5">
            {botMatch.winner === 'player' ? <Trophy className="w-4 h-4 text-amber-300" /> : <span>🤖</span>}
            <span>
              {botMatch.winner === 'player'
                ? isEn
                  ? 'Victory!'
                  : 'Победа!'
                : isEn
                  ? 'Bot Wins'
                  : 'Бот победил'}
            </span>
          </div>
          <button
            type="button"
            onClick={onRematch}
            className="h-9 px-3.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold flex items-center gap-1.5 shrink-0 transition active:scale-95"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{isEn ? 'Rematch' : 'Реванш'}</span>
          </button>
        </div>
      )}

      {botMatch.phase === 'placing' && placementBoard}

      {(botMatch.phase === 'playing' || botMatch.phase === 'finished') && combatBoards}

      {helpOverlay}
    </div>
  );
};
