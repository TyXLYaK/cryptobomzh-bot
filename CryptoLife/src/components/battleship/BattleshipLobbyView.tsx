import React from 'react';
import {
  ArrowRight,
  Bot,
  HelpCircle,
  Lock,
  Plus,
  RefreshCw,
  WifiOff,
  Zap,
} from 'lucide-react';
import type { BattleshipRoomSummary } from '../../core/battleship';
import type { SoundKind } from '../../utils/soundFx';

interface BattleshipLobbyViewProps {
  isEn: boolean;
  secUnit: string;
  hasOnlineSession: boolean;
  loadingRooms: boolean;
  submittingCreate: boolean;
  joiningCode: string | null;
  myRoomCode: string | null;
  joinCode: string;
  joinPassword: string;
  rooms: BattleshipRoomSummary[];
  passwordPromptCode: string | null;
  promptPasswordVal: string;
  onSetJoinCode: (value: string) => void;
  onSetJoinPassword: (value: string) => void;
  onSetPasswordPromptCode: (code: string | null) => void;
  onSetPromptPasswordVal: (value: string) => void;
  onOpenHelp: () => void;
  onRefreshRooms: () => void;
  onQuickMatch: () => void;
  onOpenCreate: () => void;
  onStartBotMatch: () => void;
  onJoinRoom: (code: string, password?: string) => void;
  playSfx: (kind: SoundKind, extra?: { mult?: number }) => void;
  createTableModal: React.ReactNode;
  helpOverlay: React.ReactNode;
}

export const BattleshipLobbyView: React.FC<BattleshipLobbyViewProps> = ({
  isEn,
  secUnit,
  hasOnlineSession,
  loadingRooms,
  submittingCreate,
  joiningCode,
  myRoomCode,
  joinCode,
  joinPassword,
  rooms,
  passwordPromptCode,
  promptPasswordVal,
  onSetJoinCode,
  onSetJoinPassword,
  onSetPasswordPromptCode,
  onSetPromptPasswordVal,
  onOpenHelp,
  onRefreshRooms,
  onQuickMatch,
  onOpenCreate,
  onStartBotMatch,
  onJoinRoom,
  playSfx,
  createTableModal,
  helpOverlay,
}) => (
  <div className="space-y-2.5" data-tour="battleship-lobby">
    {/* Unified Compact Control + Code-Entry Card */}
    <div className="rounded-2xl bg-[#0c101b] border border-sky-500/35 p-3 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-lg leading-none shrink-0">⚓</span>
          <h2 className="text-sm font-extrabold text-white tracking-tight truncate">
            {isEn ? 'Battleship 1v1' : 'Морской бой'}
          </h2>
          <span className="text-[11px] font-mono-num text-sky-300/85 font-bold shrink-0">10×10</span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              playSfx('nav');
              onOpenHelp();
            }}
            aria-label={isEn ? 'Rules' : 'Правила'}
            className="w-8 h-8 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 flex items-center justify-center transition"
          >
            <HelpCircle className="w-4 h-4" />
          </button>
          <button
            type="button"
            disabled={loadingRooms || !hasOnlineSession}
            onClick={onRefreshRooms}
            title={isEn ? 'Refresh' : 'Обновить'}
            className="w-8 h-8 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 flex items-center justify-center transition"
          >
            <RefreshCw className={`w-4 h-4 ${loadingRooms ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      <button
        type="button"
        disabled={!hasOnlineSession || submittingCreate || joiningCode !== null}
        onClick={onQuickMatch}
        className="w-full h-10 px-3 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 disabled:from-slate-800 disabled:to-slate-800 disabled:text-slate-500 text-slate-950 text-xs font-black flex items-center justify-center gap-1.5 transition active:scale-[0.98]"
      >
        <Zap className="w-4 h-4 shrink-0" />
        <span>{isEn ? 'Quick Match (PvP)' : 'Быстрый подбор (PvP)'}</span>
      </button>

      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          disabled={!hasOnlineSession}
          onClick={() => {
            playSfx('nav');
            onOpenCreate();
          }}
          className="h-10 px-3 rounded-xl bg-gradient-to-r from-sky-500 to-indigo-600 hover:from-sky-400 hover:to-indigo-500 disabled:from-slate-800 disabled:to-slate-800 disabled:text-slate-500 text-white text-xs font-extrabold flex items-center justify-center gap-1.5 transition active:scale-[0.98]"
        >
          <Plus className="w-4 h-4 shrink-0" />
          <span>{isEn ? 'Create Table' : 'Создать стол'}</span>
        </button>
        <button
          type="button"
          onClick={onStartBotMatch}
          className="h-10 px-3 rounded-xl bg-emerald-500/18 hover:bg-emerald-500/28 border border-emerald-400/45 text-emerald-100 text-xs font-extrabold flex items-center justify-center gap-1.5 transition active:scale-[0.98]"
        >
          <Bot className="w-4 h-4 text-emerald-300 shrink-0" />
          <span>{isEn ? 'vs Bot' : 'С ботом'}</span>
        </button>
      </div>

      {myRoomCode && (
        <button
          type="button"
          onClick={() => onJoinRoom(myRoomCode)}
          className="w-full h-9 px-3 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/50 text-sky-100 text-xs font-extrabold flex items-center justify-center gap-1.5 transition"
        >
          <span>
            {isEn ? `Return to duel #${myRoomCode}` : `Вернуться в бой #${myRoomCode}`}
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
          className="w-24 sm:w-28 h-9 px-2.5 rounded-xl bg-[#070a12] border border-slate-700/90 focus:border-sky-400 outline-none text-xs font-mono-num font-bold text-white uppercase placeholder:text-slate-500"
        />
        <input
          type="text"
          maxLength={24}
          value={joinPassword}
          onChange={(e) => onSetJoinPassword(e.target.value)}
          placeholder={isEn ? 'Password (opt.)' : 'Пароль (необяз.)'}
          className="flex-1 min-w-0 h-9 px-2.5 rounded-xl bg-[#070a12] border border-slate-700/90 focus:border-sky-400 outline-none text-xs text-white placeholder:text-slate-500"
        />
        <button
          type="submit"
          disabled={!hasOnlineSession || !joinCode.trim() || joiningCode !== null}
          className="h-9 px-3 rounded-xl bg-sky-500/20 hover:bg-sky-500/35 disabled:bg-slate-800 border border-sky-400/45 disabled:border-slate-700 text-sky-100 disabled:text-slate-500 text-xs font-extrabold flex items-center gap-1 shrink-0 transition active:scale-95"
        >
          <span>{joiningCode ? '...' : isEn ? 'Join' : 'Войти'}</span>
          {!joiningCode && <ArrowRight className="w-3.5 h-3.5" />}
        </button>
      </form>
    </div>

    {!hasOnlineSession && (
      <div className="rounded-xl bg-amber-950/35 border border-amber-500/40 px-3 py-2 flex items-center gap-2 text-xs text-amber-100">
        <WifiOff className="w-4 h-4 text-amber-300 shrink-0" />
        <span className="font-semibold">
          {isEn ? 'PvP needs server — Bot mode works offline.' : 'PvP требует сеть | игра с ботом доступна всегда.'}
        </span>
      </div>
    )}

    {/* Compact Open Rooms List */}
    <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-2.5 space-y-1.5">
      <div className="flex items-center justify-between px-1">
        <span className="text-xs font-extrabold text-white">
          {isEn ? 'Open Tables' : 'Открытые столы'}
        </span>
        <span className="text-[11px] font-mono-num text-slate-400 font-bold">{rooms.length}</span>
      </div>

      {rooms.length === 0 ? (
        <div className="rounded-xl bg-[#070a12] border border-slate-800/80 py-4 px-3 text-center text-xs text-slate-400 font-semibold">
          {isEn ? 'No open tables — create one or play vs Bot.' : 'Открытых столов нет — создайте стол или сыграйте с ботом.'}
        </div>
      ) : (
        <div className="space-y-1.5">
          {rooms.map((rm) => {
            const isWaiting = rm.status === 'waiting';
            const isPrompting = passwordPromptCode === rm.code;
            return (
              <div
                key={rm.code}
                className="rounded-xl bg-[#070a12] border border-slate-800/90 hover:border-slate-700/90 px-2.5 py-2 space-y-1.5 transition"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        title={isWaiting ? (isEn ? 'Open' : 'Ожидание') : isEn ? 'In battle' : 'В бою'}
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          isWaiting ? 'bg-emerald-400' : 'bg-amber-400'
                        }`}
                      />
                      <span className="text-xs font-extrabold text-white truncate">{rm.title}</span>
                      {rm.hasPassword && <Lock className="w-3 h-3 text-amber-300 shrink-0" />}
                      <span className="text-[10px] font-mono-num text-slate-500 shrink-0">#{rm.code}</span>
                    </div>
                    <div className="flex items-center gap-1.5 text-[11px] text-slate-400 font-mono-num flex-wrap leading-tight">
                      <span className="text-slate-300 font-sans font-semibold truncate max-w-[120px]">{rm.hostNick}</span>
                      <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
                      <span>{rm.guestUserId ? '2/2' : '1/2'}</span>
                      {(rm.entryFeeUsd || 0) > 0 && (
                        <>
                          <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
                          <span className="text-amber-300 font-extrabold">${rm.entryFeeUsd}</span>
                        </>
                      )}
                      <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
                      <span>{rm.turnSec}{secUnit}</span>
                    </div>
                  </div>

                  {(isWaiting || rm.isJoined) ? (
                    <button
                      type="button"
                      disabled={joiningCode !== null}
                      onClick={() => {
                        if (rm.hasPassword && !rm.isJoined) {
                          onSetPasswordPromptCode(isPrompting ? null : rm.code);
                          onSetPromptPasswordVal('');
                        } else {
                          onJoinRoom(rm.code);
                        }
                      }}
                      className="h-8 px-2.5 rounded-lg bg-sky-500/18 hover:bg-sky-500/32 border border-sky-400/45 text-sky-100 text-[11px] font-extrabold flex items-center gap-1 shrink-0 whitespace-nowrap transition active:scale-95"
                    >
                      <span>{rm.isJoined ? (isEn ? 'Return' : 'Войти') : isEn ? 'Fight' : 'В бой'}</span>
                      <ArrowRight className="w-3 h-3" />
                    </button>
                  ) : (
                    <span className="text-[10px] font-bold text-amber-300/90 px-1.5 shrink-0 whitespace-nowrap">
                      {isEn ? 'In battle' : 'В бою'}
                    </span>
                  )}
                </div>

                {isPrompting && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      onJoinRoom(rm.code, promptPasswordVal);
                    }}
                    className="pt-1.5 border-t border-slate-800/80 flex items-center gap-1.5"
                  >
                    <input
                      type="text"
                      maxLength={24}
                      autoFocus
                      value={promptPasswordVal}
                      onChange={(e) => onSetPromptPasswordVal(e.target.value)}
                      placeholder={isEn ? 'Table password...' : 'Пароль стола...'}
                      className="flex-1 h-8 px-2.5 rounded-lg bg-[#0c101b] border border-amber-500/45 outline-none text-xs text-white"
                    />
                    <button
                      type="submit"
                      disabled={!promptPasswordVal.trim() || joiningCode !== null}
                      className="h-8 px-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold"
                    >
                      {isEn ? 'OK' : 'ОК'}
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
    {helpOverlay}
  </div>
);
