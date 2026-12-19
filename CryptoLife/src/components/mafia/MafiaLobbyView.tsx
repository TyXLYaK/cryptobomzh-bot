import React from 'react';
import {
  ArrowRight,
  HelpCircle,
  Lock,
  Plus,
  RefreshCw,
  WifiOff,
  Zap,
} from 'lucide-react';
import type { MafiaRoomSummary } from '../../core/mafia';
import type { SoundKind } from '../../utils/soundFx';

interface MafiaLobbyViewProps {
  isEn: boolean;
  hasOnlineSession: boolean;
  loadingRooms: boolean;
  submittingCreate: boolean;
  joiningCode: string | null;
  myRoomCode: string | null;
  joinCode: string;
  joinPassword: string;
  rooms: MafiaRoomSummary[];
  passwordPromptRoomCode: string | null;
  promptPasswordValue: string;
  onSetJoinCode: (value: string) => void;
  onSetJoinPassword: (value: string) => void;
  onSetPasswordPromptRoomCode: (code: string | null) => void;
  onSetPromptPasswordValue: (value: string) => void;
  onOpenHelp: () => void;
  onRefreshRooms: () => void;
  onQuickMatch: () => void;
  onOpenCreate: () => void;
  onJoinRoom: (code: string, password?: string) => void;
  playSfx: (kind: SoundKind, extra?: { mult?: number }) => void;
  createTableModal: React.ReactNode;
  mafiaHelpOverlay: React.ReactNode;
}

export const MafiaLobbyView: React.FC<MafiaLobbyViewProps> = ({
  isEn,
  hasOnlineSession,
  loadingRooms,
  submittingCreate,
  joiningCode,
  myRoomCode,
  joinCode,
  joinPassword,
  rooms,
  passwordPromptRoomCode,
  promptPasswordValue,
  onSetJoinCode,
  onSetJoinPassword,
  onSetPasswordPromptRoomCode,
  onSetPromptPasswordValue,
  onOpenHelp,
  onRefreshRooms,
  onQuickMatch,
  onOpenCreate,
  onJoinRoom,
  playSfx,
  createTableModal,
  mafiaHelpOverlay,
}) => (
  <div className="space-y-2.5" data-tour="mafia-lobby">
    {/* Unified Compact Control + Code-Entry Card */}
    <div className="rounded-2xl bg-[#0c101b] border border-rose-500/35 p-3 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-lg leading-none shrink-0">🎭</span>
          <h2 className="text-sm font-extrabold text-white tracking-tight truncate">
            {isEn ? 'Crypto Mafia' : 'Крипто-Мафия'}
          </h2>
          <span className="text-[11px] font-mono-num text-rose-300/85 font-bold shrink-0">5–10</span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              playSfx('nav');
              onOpenHelp();
            }}
            aria-label={isEn ? 'Roles & Rules' : 'Роли и правила'}
            className="w-8 h-8 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 flex items-center justify-center transition"
          >
            <HelpCircle className="w-4 h-4" />
          </button>
          <button
            type="button"
            disabled={loadingRooms || !hasOnlineSession}
            onClick={onRefreshRooms}
            title={isEn ? 'Refresh rooms' : 'Обновить список'}
            className="w-8 h-8 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 flex items-center justify-center transition"
          >
            <RefreshCw className={`w-4 h-4 ${loadingRooms ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          disabled={!hasOnlineSession || submittingCreate || joiningCode !== null}
          onClick={onQuickMatch}
          className="h-10 px-2.5 sm:px-3 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 disabled:from-slate-800 disabled:to-slate-800 disabled:text-slate-500 text-slate-950 text-xs font-black flex items-center justify-center gap-1.5 transition active:scale-[0.98] min-w-0"
        >
          <Zap className="w-4 h-4 shrink-0" />
          <span className="truncate">{isEn ? 'Quick Match' : 'Быстрый подбор'}</span>
        </button>
        <button
          type="button"
          disabled={!hasOnlineSession}
          onClick={() => {
            playSfx('nav');
            onOpenCreate();
          }}
          className="h-10 px-2.5 sm:px-3 rounded-xl bg-gradient-to-r from-rose-500 to-purple-600 hover:from-rose-400 hover:to-purple-500 disabled:from-slate-800 disabled:to-slate-800 disabled:text-slate-500 text-white text-xs font-extrabold flex items-center justify-center gap-1.5 transition active:scale-[0.98] min-w-0"
        >
          <Plus className="w-4 h-4 shrink-0" />
          <span className="truncate">{isEn ? 'Create Table' : 'Создать стол'}</span>
        </button>
      </div>

      {myRoomCode && (
        <button
          type="button"
          onClick={() => onJoinRoom(myRoomCode)}
          className="w-full h-9 px-3 rounded-xl bg-emerald-500/18 hover:bg-emerald-500/28 border border-emerald-400/50 text-emerald-100 text-xs font-extrabold flex items-center justify-center gap-1.5 transition"
        >
          <span>
            {isEn
              ? `Return to table #${myRoomCode}`
              : `Вернуться за стол #${myRoomCode}`}
          </span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      )}

      {/* Inline Join by Code Bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onJoinRoom(joinCode, joinPassword);
        }}
        className="pt-2 border-t border-slate-800/80 flex items-center gap-1.5"
      >
        <input
          type="text"
          maxLength={8}
          value={joinCode}
          onChange={(e) => onSetJoinCode(e.target.value.toUpperCase())}
          placeholder={isEn ? 'CODE' : 'КОД'}
          className="w-20 sm:w-28 h-9 px-2.5 rounded-xl bg-[#070a12] border border-slate-700/90 focus:border-rose-400 outline-none text-xs font-mono-num font-bold text-white uppercase placeholder:text-slate-500 shrink-0"
        />
        <input
          type="text"
          maxLength={24}
          value={joinPassword}
          onChange={(e) => onSetJoinPassword(e.target.value)}
          placeholder={isEn ? 'Password (opt.)' : 'Пароль (необяз.)'}
          className="flex-1 min-w-0 h-9 px-2.5 rounded-xl bg-[#070a12] border border-slate-700/90 focus:border-rose-400 outline-none text-xs text-white placeholder:text-slate-500"
        />
        <button
          type="submit"
          disabled={!hasOnlineSession || !joinCode.trim() || joiningCode !== null}
          className="h-9 px-3 rounded-xl bg-rose-500/20 hover:bg-rose-500/35 disabled:bg-slate-800 border border-rose-400/45 disabled:border-slate-700 text-rose-100 disabled:text-slate-500 text-xs font-extrabold flex items-center gap-1 shrink-0 transition active:scale-95"
        >
          <span>{joiningCode ? '...' : isEn ? 'Join' : 'Войти'}</span>
          {!joiningCode && <ArrowRight className="w-3.5 h-3.5" />}
        </button>
      </form>
    </div>

    {/* Offline Notice */}
    {!hasOnlineSession && (
      <div className="rounded-xl bg-amber-950/35 border border-amber-500/40 px-3 py-2 flex items-center gap-2 text-xs text-amber-100">
        <WifiOff className="w-4 h-4 text-amber-300 shrink-0" />
        <span className="font-semibold">
          {isEn ? 'Online server required for Mafia.' : 'Для столов Мафии нужно подключение к серверу.'}
        </span>
      </div>
    )}

    {/* Compact Open Public Rooms List */}
    <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-2.5 space-y-1.5">
      <div className="flex items-center justify-between gap-2 px-1">
        <span className="text-xs font-extrabold text-white">
          {isEn ? 'Open Tables' : 'Открытые столы'}
        </span>
        <span className="text-[11px] font-mono-num text-slate-400 font-bold">{rooms.length}</span>
      </div>

      {rooms.length === 0 ? (
        <div className="rounded-xl bg-[#070a12] border border-slate-800/80 py-4 px-3 text-center text-xs font-semibold text-slate-400">
          {isEn ? 'No open tables yet.' : 'Открытых столов пока нет.'}
        </div>
      ) : (
        <div className="space-y-1.5">
          {rooms.map((rm) => {
            const isLobby = rm.status === 'lobby';
            const isPrompting = passwordPromptRoomCode === rm.code;
            const secUnit = isEn ? 's' : 'с';
            return (
              <div
                key={rm.code}
                className="rounded-xl bg-[#070a12] border border-slate-800/90 hover:border-slate-700/90 px-2.5 py-2 space-y-1.5 transition"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        title={isLobby ? (isEn ? 'Open' : 'Набор') : isEn ? 'Playing' : 'В игре'}
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          isLobby ? 'bg-emerald-400' : 'bg-amber-400'
                        }`}
                      />
                      <span className="text-xs font-extrabold text-white truncate">
                        {rm.title}
                      </span>
                      {rm.hasPassword && <Lock className="w-3 h-3 text-amber-300 shrink-0" />}
                      <span className="text-[10px] font-mono-num text-slate-500 shrink-0">
                        #{rm.code}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 text-[11px] text-slate-400 font-mono-num flex-wrap leading-tight">
                      <span className="text-slate-300 font-sans font-semibold truncate max-w-[115px]">
                        {rm.hostNick}
                      </span>
                      <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
                      <span>{rm.playerCount}/{rm.maxPlayers}</span>
                      {(rm.entryFeeUsd || 0) > 0 && (
                        <>
                          <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
                          <span className="text-amber-300 font-extrabold">${rm.entryFeeUsd}</span>
                        </>
                      )}
                      <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
                      <span>{rm.discussSec}{secUnit}/{rm.nightSec}{secUnit}</span>
                    </div>
                  </div>

                  {(isLobby || rm.isJoined) ? (
                    <button
                      type="button"
                      disabled={joiningCode !== null}
                      onClick={() => {
                        if (rm.hasPassword && !rm.isJoined) {
                          onSetPasswordPromptRoomCode(isPrompting ? null : rm.code);
                          onSetPromptPasswordValue('');
                        } else {
                          onJoinRoom(rm.code);
                        }
                      }}
                      className="h-8 px-2.5 rounded-lg bg-rose-500/18 hover:bg-rose-500/32 border border-rose-400/45 text-rose-100 text-[11px] font-extrabold flex items-center gap-1 shrink-0 whitespace-nowrap transition active:scale-95"
                    >
                      <span>
                        {rm.isJoined
                          ? isEn
                            ? 'Return'
                            : 'Вернуться'
                          : isEn
                            ? 'Join'
                            : 'Войти'}
                      </span>
                      <ArrowRight className="w-3 h-3" />
                    </button>
                  ) : (
                    <span className="text-[10px] font-bold text-amber-300/90 px-1.5 shrink-0 whitespace-nowrap">
                      {isEn ? 'Playing' : 'Идёт'}
                    </span>
                  )}
                </div>

                {isPrompting && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      onJoinRoom(rm.code, promptPasswordValue);
                    }}
                    className="pt-1.5 border-t border-slate-800/80 flex items-center gap-1.5"
                  >
                    <input
                      type="text"
                      maxLength={24}
                      autoFocus
                      value={promptPasswordValue}
                      onChange={(e) => onSetPromptPasswordValue(e.target.value)}
                      placeholder={isEn ? 'Table password...' : 'Пароль стола...'}
                      className="flex-1 h-8 px-2.5 rounded-lg bg-[#0c101b] border border-amber-500/45 outline-none text-xs text-white"
                    />
                    <button
                      type="submit"
                      disabled={!promptPasswordValue.trim() || joiningCode !== null}
                      className="h-8 px-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold"
                    >
                      {isEn ? 'Enter' : 'ОК'}
                    </button>
                  </form>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
    {createTableModal}
    {mafiaHelpOverlay}
  </div>
);
