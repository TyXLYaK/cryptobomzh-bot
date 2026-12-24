import React from 'react';
import {
  Clock,
  Copy,
  HelpCircle,
  Lock,
  LogOut,
  Megaphone,
  MessageSquare,
  Minimize2,
  RotateCcw,
  Send,
  Share2,
  Shield,
  Trophy,
  UserPlus,
} from 'lucide-react';
import type { BattleshipRoomView } from '../../core/battleship';
import type { SoundKind } from '../../utils/soundFx';
import { AvatarDisplay } from '../AvatarDisplay';
import { bsPhaseMeta, formatMsgTime, formatTimer } from './battleshipHelpers';

export interface BattleshipOnlineRoomViewProps {
  room: BattleshipRoomView;
  isEn: boolean;
  hasClan: boolean;
  displaySecLeft: number;
  actionBusy: boolean;
  inviteCooldownUntil: number;
  nowSecTick: number;
  chatInput: string;
  sendingChat: boolean;
  chatFeedRef: React.RefObject<HTMLDivElement | null>;
  canMinimize: boolean;
  onMinimize: () => void;
  onOpenHelp: () => void;
  onRequestLeave: () => void;
  onCopyCode: (code: string) => void;
  onBroadcastInvite: (channel: 'global' | 'clan') => void;
  onOpenInviteFriends: () => void;
  onTelegramShare: () => void;
  onRematch: () => void;
  onSetChatInput: (val: string) => void;
  onSendChat: (e: React.FormEvent) => void;
  playSfx: (kind: SoundKind, extra?: { mult?: number }) => void;
  placementBoard: React.ReactNode;
  combatBoards: React.ReactNode;
  overlays: React.ReactNode;
}

export const BattleshipOnlineRoomView: React.FC<BattleshipOnlineRoomViewProps> = ({
  room,
  isEn,
  hasClan,
  displaySecLeft,
  actionBusy,
  inviteCooldownUntil,
  nowSecTick,
  chatInput,
  sendingChat,
  chatFeedRef,
  canMinimize,
  onMinimize,
  onOpenHelp,
  onRequestLeave,
  onCopyCode,
  onBroadcastInvite,
  onOpenInviteFriends,
  onTelegramShare,
  onRematch,
  onSetChatInput,
  onSendChat,
  playSfx,
  placementBoard,
  combatBoards,
  overlays,
}) => {
  const phaseMeta = bsPhaseMeta(room.status, room.me.isMyTurn, isEn);
  const inviteCooldownLeft = Math.max(0, Math.ceil((inviteCooldownUntil - nowSecTick) / 1000));
  const isMatchActive = room.status === 'placing' || room.status === 'playing';
  const lastEvent = isEn ? room.lastEventEn : room.lastEventRu;
  const opponent = room.me.isHost ? room.guest : room.host;
  const selfPlayer = room.me.isHost ? room.host : room.guest;
  const iWon = room.status === 'finished' && room.winnerUserId === room.me.userId;

  return (
    <div className="space-y-2.5" data-tour="battleship-table">
      {/* Compact Room Header */}
      <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3 space-y-2.5">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-1.5">
              <span className="text-sm leading-none">⚓</span>
              <h2 className="text-xs font-extrabold text-white truncate max-w-[170px] sm:max-w-[240px]">
                {room.title}
              </h2>
              {room.hasPassword && <Lock className="w-3 h-3 text-amber-300 shrink-0" />}
            </div>
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => onCopyCode(room.code)}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] font-mono-num font-bold text-slate-200 transition active:scale-95"
              >
                <span>{room.code}</span>
                <Copy className="w-3 h-3 text-slate-400" />
              </button>
              <span className={`inline-flex items-center px-2 py-0.5 rounded-lg border text-[11px] font-bold ${phaseMeta.tone}`}>
                {phaseMeta.text}
              </span>
              {(room.potUsd > 0 || (room.entryFeeUsd || 0) > 0) && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-500/15 border border-amber-400/45 text-[11px] font-mono-num font-extrabold text-amber-200">
                  {room.potUsd > 0
                    ? `💰 ${isEn ? 'Pot' : 'Банк'} $${room.potUsd}`
                    : `💵 $${room.entryFeeUsd}`}
                </span>
              )}
              {room.phaseEndsAt && isMatchActive && (
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border font-mono-num text-[11px] font-extrabold ${
                    displaySecLeft <= 8
                      ? 'bg-rose-500/20 border-rose-400/50 text-rose-200 animate-pulse'
                      : 'bg-slate-900 border-slate-700 text-slate-200'
                  }`}
                >
                  <Clock className="w-3 h-3" />
                  <span>{formatTimer(displaySecLeft)}</span>
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {room.status === 'waiting' && canMinimize && (
              <button
                type="button"
                onClick={onMinimize}
                aria-label={isEn ? 'Minimize room' : 'Свернуть комнату'}
                title={isEn ? 'Minimize room' : 'Свернуть комнату'}
                className="h-8 px-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-[11px] font-bold flex items-center gap-1 transition"
              >
                <Minimize2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{isEn ? 'Hide' : 'Свернуть'}</span>
              </button>
            )}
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
              disabled={actionBusy}
              onClick={onRequestLeave}
              className="h-8 px-2.5 rounded-xl bg-slate-900 hover:bg-rose-950/50 border border-slate-700 hover:border-rose-500/45 text-slate-300 hover:text-rose-200 text-[11px] font-bold flex items-center gap-1 transition"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>{isEn ? 'Leave' : 'Выйти'}</span>
            </button>
          </div>
        </div>

        {/* Players Score Strip */}
        <div className="grid grid-cols-2 gap-2">
          <div
            className={`rounded-xl border px-2.5 py-1.5 flex items-center gap-2 ${
              room.status === 'playing' && room.me.isMyTurn
                ? 'bg-emerald-500/12 border-emerald-400/50'
                : 'bg-[#070a12] border-slate-800/90'
            }`}
          >
            <span className="w-7 h-7 rounded-lg bg-slate-900 border border-slate-800 overflow-hidden inline-flex items-center justify-center shrink-0">
              <AvatarDisplay avatar={selfPlayer?.avatar || '⚓'} emojiClassName="text-sm" />
            </span>
            <div className="min-w-0">
              <div className="text-[11px] font-extrabold text-emerald-200 truncate">
                {selfPlayer?.nick || (isEn ? 'You' : 'Вы')}
              </div>
              <div className="text-[10px] text-slate-400 font-mono-num">
                {room.status === 'placing'
                  ? room.me.myReady
                    ? isEn
                      ? '✓ Ready'
                      : '✓ Готов'
                    : isEn
                      ? 'Placing...'
                      : 'Расставляет...'
                  : room.status === 'waiting'
                    ? isEn
                      ? 'Host'
                      : 'Хост'
                    : `🚢 ${room.me.myShipsRemaining}/10`}
              </div>
            </div>
          </div>

          <div
            className={`rounded-xl border px-2.5 py-1.5 flex items-center gap-2 ${
              room.status === 'playing' && !room.me.isMyTurn
                ? 'bg-sky-500/12 border-sky-400/50'
                : 'bg-[#070a12] border-slate-800/90'
            }`}
          >
            {opponent ? (
              <>
                <span className="w-7 h-7 rounded-lg bg-slate-900 border border-slate-800 overflow-hidden inline-flex items-center justify-center shrink-0">
                  <AvatarDisplay avatar={opponent.avatar} emojiClassName="text-sm" />
                </span>
                <div className="min-w-0">
                  <div className="text-[11px] font-extrabold text-sky-200 truncate">{opponent.nick}</div>
                  <div className="text-[10px] text-slate-400 font-mono-num">
                    {room.status === 'placing'
                      ? room.me.opponentReady
                        ? isEn
                          ? '✓ Ready'
                          : '✓ Готов'
                        : isEn
                          ? 'Placing...'
                          : 'Расставляет...'
                      : `🚢 ${room.me.enemyShipsRemaining}/10`}
                  </div>
                </div>
              </>
            ) : (
              <div className="text-[11px] text-slate-500 font-semibold">
                {isEn ? 'Waiting for 2nd...' : 'Ждём соперника...'}
              </div>
            )}
          </div>
        </div>

        {/* Invite Strip (Waiting) */}
        {room.status === 'waiting' && (
          <div className="pt-2 border-t border-slate-800/80 flex flex-wrap sm:flex-nowrap items-center gap-1.5">
            <button
              type="button"
              disabled={inviteCooldownLeft > 0}
              onClick={() => onBroadcastInvite('global')}
              className="flex-1 min-w-[92px] h-8 px-2 sm:px-2.5 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 disabled:opacity-50 border border-sky-400/40 text-sky-100 text-[11px] font-bold flex items-center justify-center gap-1 transition active:scale-95"
            >
              <Megaphone className="w-3.5 h-3.5 text-sky-300 shrink-0" />
              <span className="truncate">
                {inviteCooldownLeft > 0
                  ? `${inviteCooldownLeft}s`
                  : isEn
                    ? 'Chat'
                    : 'В чат'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                playSfx('nav');
                onOpenInviteFriends();
              }}
              className="h-8 px-2.5 rounded-xl bg-indigo-500/18 hover:bg-indigo-500/28 border border-indigo-400/45 text-indigo-100 text-[11px] font-bold flex items-center justify-center gap-1 shrink-0 whitespace-nowrap transition active:scale-95"
            >
              <UserPlus className="w-3.5 h-3.5 text-indigo-300 shrink-0" />
              <span>{isEn ? 'Friends' : 'Друзьям'}</span>
            </button>
            {hasClan && (
              <button
                type="button"
                disabled={inviteCooldownLeft > 0}
                onClick={() => onBroadcastInvite('clan')}
                className="h-8 px-2 sm:px-2.5 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 disabled:opacity-50 border border-cyan-400/40 text-cyan-100 text-[11px] font-bold flex items-center justify-center gap-1 shrink-0 whitespace-nowrap transition active:scale-95"
              >
                <Shield className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
                <span>{isEn ? 'Clan' : 'Клан'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onTelegramShare}
              className="h-8 px-2 sm:px-2.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/40 text-emerald-100 text-[11px] font-bold flex items-center justify-center gap-1 shrink-0 whitespace-nowrap transition active:scale-95"
            >
              <Share2 className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
              <span>{isEn ? 'Share' : 'ТГ'}</span>
            </button>
          </div>
        )}
      </div>

      {/* Last Shot Banner */}
      {lastEvent && (
        <div className="rounded-xl bg-[#0c101b] border border-slate-800/90 px-3 py-2 text-xs text-sky-100 font-medium">
          {lastEvent}
        </div>
      )}

      {/* Winner Banner (Finished) */}
      {room.status === 'finished' && (
        <div
          className={`rounded-2xl border p-3.5 flex items-center justify-between gap-3 ${
            iWon
              ? 'bg-gradient-to-r from-emerald-950/60 via-[#0c101b] to-teal-950/40 border-emerald-400/50'
              : 'bg-gradient-to-r from-rose-950/55 via-[#0c101b] to-slate-950/50 border-rose-400/45'
          }`}
        >
          <div>
            <div className="text-sm font-extrabold text-white flex items-center gap-1.5">
              {iWon ? <Trophy className="w-4 h-4 text-amber-300" /> : <span>⚓</span>}
              <span>{iWon ? (isEn ? 'Victory!' : 'Победа!') : isEn ? 'Defeat' : 'Поражение'}</span>
            </div>
            {(room.me.opponentRematchVoted || room.me.rematchVoted) && (
              <div className="text-[11px] text-slate-300 mt-0.5">
                {room.me.opponentRematchVoted && !room.me.rematchVoted
                  ? isEn
                    ? 'Opponent wants a rematch!'
                    : 'Соперник предлагает реванш!'
                  : isEn
                    ? 'Waiting for opponent...'
                    : 'Ждём ответа соперника...'}
              </div>
            )}
          </div>
          {room.guest && (
            <button
              type="button"
              disabled={actionBusy || room.me.rematchVoted}
              onClick={onRematch}
              className="h-9 px-3.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:bg-slate-800 disabled:text-slate-400 text-slate-950 text-xs font-extrabold flex items-center gap-1.5 shrink-0 transition active:scale-95"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>
                {room.me.rematchVoted ? (isEn ? 'Waiting' : 'Ждём') : isEn ? 'Rematch' : 'Реванш'}
              </span>
            </button>
          )}
        </div>
      )}

      {/* PLACING PHASE */}
      {room.status === 'placing' && placementBoard}

      {/* PLAYING & FINISHED PHASE */}
      {(room.status === 'playing' || room.status === 'finished') && combatBoards}

      {/* 1v1 Room Chat */}
      <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 overflow-hidden flex flex-col">
        <div className="px-3 py-2 bg-[#070a12] border-b border-slate-800 flex items-center justify-between text-[11px] font-bold text-slate-300">
          <span className="flex items-center gap-1.5">
            <MessageSquare className="w-3.5 h-3.5 text-sky-400" />
            <span>{isEn ? 'Duel Chat' : 'Чат боя'}</span>
          </span>
          <span className="text-[10px] text-slate-500 font-mono-num">{room.messages.length}</span>
        </div>

        <div ref={chatFeedRef} className="h-36 overflow-y-auto p-2.5 space-y-1.5 bg-[#080b14]">
          {room.messages.map((m) =>
            m.isSystem ? (
              <div
                key={m.id}
                className="rounded-lg bg-sky-500/10 border border-sky-400/25 px-2.5 py-1 text-[11px] text-sky-100"
              >
                {m.text}
              </div>
            ) : (
              <div
                key={m.id}
                className={`rounded-lg border px-2.5 py-1.5 ${
                  m.isSelf
                    ? 'bg-emerald-500/10 border-emerald-500/35'
                    : 'bg-[#0e1424] border-slate-800'
                }`}
              >
                <div className="flex items-center justify-between text-[10px] mb-0.5">
                  <span className={`font-bold ${m.isSelf ? 'text-emerald-300' : 'text-sky-200'}`}>
                    {m.senderName}
                  </span>
                  <span className="text-slate-500 font-mono-num">{formatMsgTime(m.createdAt)}</span>
                </div>
                <div className="text-xs text-slate-100 break-words">{m.text}</div>
              </div>
            )
          )}
        </div>

        <form onSubmit={onSendChat} className="p-2 bg-[#070a12] border-t border-slate-800 flex items-center gap-2">
          <input
            type="text"
            maxLength={220}
            disabled={sendingChat}
            value={chatInput}
            onChange={(e) => onSetChatInput(e.target.value)}
            placeholder={isEn ? 'Message...' : 'Написать...'}
            className="flex-1 h-8 px-3 rounded-lg bg-[#0c101b] border border-slate-700/90 focus:border-sky-400 outline-none text-xs text-white placeholder:text-slate-500"
          />
          <button
            type="submit"
            disabled={sendingChat || !chatInput.trim()}
            className="h-8 px-3 rounded-lg bg-sky-500 hover:bg-sky-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 text-xs font-extrabold flex items-center justify-center"
          >
            <Send className="w-3.5 h-3.5" />
          </button>
        </form>
      </div>

      {overlays}
    </div>
  );
};
