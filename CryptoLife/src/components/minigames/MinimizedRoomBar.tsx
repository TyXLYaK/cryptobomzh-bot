import React from 'react';
import { LogOut, Users } from 'lucide-react';
import type { MinimizedMinigameRoom } from '../../hooks/useMinimizedMinigameRoom';
import { MinigameTabIcon } from '../art/MinigameTabIcon';

interface MinimizedRoomBarProps {
  room: MinimizedMinigameRoom;
  lang: 'ru' | 'en';
  leaving?: boolean;
  onRestore: () => void;
  onLeave: () => void;
}

export const MinimizedRoomBar: React.FC<MinimizedRoomBarProps> = ({
  room,
  lang,
  leaving = false,
  onRestore,
  onLeave,
}) => {
  const isEn = lang === 'en';
  const gameLabel =
    room.game === 'mafia'
      ? isEn
        ? 'Mafia'
        : 'Мафия'
      : room.game === 'battleship'
        ? isEn
          ? 'Battleship'
          : 'Морской бой'
        : isEn
          ? 'Grand Prix'
          : 'Гран-При';

  return (
    <div
      className={`fixed inset-x-2.5 bottom-[calc(68px+env(safe-area-inset-bottom))] z-40 lg:inset-x-auto lg:right-5 lg:bottom-5 lg:w-[320px] rounded-2xl border shadow-2xl shadow-black/70 backdrop-blur-md transition ${
        room.started
          ? 'bg-[#0b1915]/95 border-emerald-400/70'
          : 'bg-[#0c101b]/95 border-slate-700/90'
      }`}
    >
      <div className="flex items-center gap-2 p-2">
        <button
          type="button"
          onClick={onRestore}
          className="flex-1 min-w-0 flex items-center gap-2.5 text-left active:scale-[0.99] transition"
        >
          <div className="w-9 h-9 rounded-xl bg-[#070a12] border border-slate-800/90 flex items-center justify-center shrink-0">
            <MinigameTabIcon game={room.game} className="w-6 h-6" />
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="text-xs font-extrabold text-white truncate">
                {room.title || gameLabel}
              </span>
              <span className="text-[10px] font-mono-num font-bold text-slate-400 shrink-0">
                #{room.code}
              </span>
            </div>
            <div className="text-[10.5px] font-medium truncate mt-0.5 text-slate-400">
              {room.started ? (
                <span className="text-emerald-300 font-bold">
                  {isEn ? 'Match started — tap to return!' : 'Игра началась — нажми, чтобы вернуться!'}
                </span>
              ) : (
                <span>
                  {gameLabel} · {isEn ? 'Waiting for players' : 'Набор игроков'}
                </span>
              )}
            </div>
          </div>

          {room.started ? (
            <span className="px-2 py-1 rounded-xl bg-emerald-500/20 border border-emerald-400/60 text-emerald-200 text-[10px] font-extrabold tracking-wide animate-pulse shrink-0">
              {isEn ? 'LIVE!' : 'В БОЙ!'}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 px-2 py-1 rounded-xl bg-amber-500/15 border border-amber-400/45 text-amber-200 text-xs font-extrabold font-mono-num shrink-0">
              <Users className="w-3.5 h-3.5 shrink-0" />
              <span>
                {room.playerCount}/{room.maxPlayers}
              </span>
            </span>
          )}
        </button>

        <button
          type="button"
          disabled={leaving}
          onClick={(e) => {
            e.stopPropagation();
            onLeave();
          }}
          aria-label={isEn ? 'Leave room' : 'Выйти из комнаты'}
          title={isEn ? 'Leave room' : 'Выйти из комнаты'}
          className="w-8 h-8 rounded-xl bg-slate-900 hover:bg-rose-950/60 border border-slate-700 hover:border-rose-500/45 text-slate-300 hover:text-rose-200 flex items-center justify-center shrink-0 transition disabled:opacity-50"
        >
          <LogOut className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
