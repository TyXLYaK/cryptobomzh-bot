import React from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Crown,
  Eye,
  EyeOff,
  Ghost,
  HelpCircle,
  Lock,
  LogOut,
  Megaphone,
  MessageSquare,
  Minimize2,
  Moon,
  Play,
  RotateCcw,
  Send,
  Share2,
  Shield,
  Skull,
  Sun,
  UserMinus,
  UserPlus,
  Users,
  Vote,
} from 'lucide-react';
import {
  isMafiaTeamRole,
  MAFIA_MIN_PLAYERS,
  MAFIA_ROLES,
  type MafiaRoomView,
} from '../../core/mafia';
import type { SoundKind } from '../../utils/soundFx';
import { AvatarDisplay } from '../AvatarDisplay';
import { formatMsgTime, formatTimer, phaseLabel } from './mafiaHelpers';

export interface MafiaActiveRoomViewProps {
  room: MafiaRoomView;
  isEn: boolean;
  hasClan: boolean;
  displaySecLeft: number;
  hideRole: boolean;
  historyOpen: boolean;
  actionBusy: boolean;
  chatTab: 'public' | 'mafia' | 'ghost';
  chatInput: string;
  sendingChat: boolean;
  inviteCooldownUntil: number;
  nowSecTick: number;
  visibleMessages: MafiaRoomView['messages'];
  chatFeedRef: React.RefObject<HTMLDivElement | null>;
  canMinimize: boolean;
  onMinimize: () => void;
  onOpenHelp: () => void;
  onRequestLeave: () => void;
  onCopyCode: (code: string) => void;
  onBroadcastInvite: (channel: 'global' | 'clan') => void;
  onOpenInviteFriends: () => void;
  onTelegramShare: () => void;
  onRestartRoom: () => void;
  onToggleHideRole: () => void;
  onToggleHistory: () => void;
  onToggleReady: () => void;
  onVote: (targetUserId: number) => void;
  onKick: (targetUserId: number) => void;
  onNightAction: (targetUserId: number) => void;
  onStartGame: () => void;
  onSetChatTab: (tab: 'public' | 'mafia' | 'ghost') => void;
  onSetChatInput: (val: string) => void;
  onSendRoomChat: (e: React.FormEvent) => void;
  playSfx: (kind: SoundKind, extra?: { mult?: number }) => void;
  overlays: React.ReactNode;
}

export const MafiaActiveRoomView: React.FC<MafiaActiveRoomViewProps> = ({
  room,
  isEn,
  hasClan,
  displaySecLeft,
  hideRole,
  historyOpen,
  actionBusy,
  chatTab,
  chatInput,
  sendingChat,
  inviteCooldownUntil,
  nowSecTick,
  visibleMessages,
  chatFeedRef,
  canMinimize,
  onMinimize,
  onOpenHelp,
  onRequestLeave,
  onCopyCode,
  onBroadcastInvite,
  onOpenInviteFriends,
  onTelegramShare,
  onRestartRoom,
  onToggleHideRole,
  onToggleHistory,
  onToggleReady,
  onVote,
  onKick,
  onNightAction,
  onStartGame,
  onSetChatTab,
  onSetChatInput,
  onSendRoomChat,
  playSfx,
  overlays,
}) => {
  const phaseMeta = phaseLabel(room.status, room.roundNum, isEn);
  const myRoleMeta = room.me.role ? MAFIA_ROLES[room.me.role] : null;
  const amIMafia = isMafiaTeamRole(room.me.role);
  const showMafiaTab =
    amIMafia ||
    (room.status === 'finished' && room.messages.some((m) => m.channel === 'mafia'));
  const showGhostTab =
    (!room.me.alive && room.status !== 'lobby' && room.status !== 'finished') ||
    (room.status === 'finished' && room.messages.some((m) => m.channel === 'ghost'));

  const canSendInCurrentTab =
    chatTab === 'public'
      ? room.status !== 'night' &&
        (room.me.alive || room.status === 'lobby' || room.status === 'finished')
      : chatTab === 'mafia'
        ? room.me.alive &&
          amIMafia &&
          (room.status === 'night' || room.status === 'role_reveal')
        : !room.me.alive && room.status !== 'lobby' && room.status !== 'finished';

  const chatLockedHint =
    chatTab === 'public'
      ? room.status === 'night'
        ? isEn
          ? '🌙 Night silence — public chat opens at dawn'
          : '🌙 Ночью общий чат спит — тишина до утра'
        : !room.me.alive && room.status !== 'lobby' && room.status !== 'finished'
          ? isEn
            ? '👻 You are eliminated — switch to Ghost Chat'
            : '👻 Вы выбыли — переключитесь на Чат призраков'
          : ''
      : chatTab === 'mafia'
        ? !room.me.alive
          ? isEn
            ? '👻 Eliminated Mafia cannot write here'
            : '👻 Выбывшая мафия может только читать'
          : isEn
            ? '☀️ Mafia chat opens at night'
            : '☀️ Секретный чат Мафии открывается ночью'
        : isEn
          ? 'Ghost chat is read-only now'
          : 'Чат призраков сейчас только для чтения';

  const inviteCooldownLeft = Math.max(0, Math.ceil((inviteCooldownUntil - nowSecTick) / 1000));
  const lastSummary = isEn ? room.lastSummaryEn : room.lastSummaryRu;

  // Helper for mafia teammates' current night votes
  const mafiaVoteCountByTarget = new Map<number, string[]>();
  if (amIMafia && room.status === 'night') {
    for (const [voterIdStr, targetId] of Object.entries(room.me.mafiaTeamVotes || {})) {
      const voter = room.players.find((p) => p.userId === Number(voterIdStr));
      const list = mafiaVoteCountByTarget.get(targetId) || [];
      list.push(voter ? voter.nick : `#${voterIdStr}`);
      mafiaVoteCountByTarget.set(targetId, list);
    }
  }

  const activePlayerNamesById = new Map<number, string>(
    room.players.map((p) => [p.userId, p.nick])
  );

  const readyCountLobby = room.players.filter((p) => p.isReady).length;
  const neededPlayers = Math.max(0, MAFIA_MIN_PLAYERS - room.players.length);

  return (
    <div className="space-y-3" data-tour="mafia-table">
      {/* Room Header */}
      <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3.5 space-y-2.5">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-base leading-none">🎭</span>
              <h2 className="text-sm font-extrabold text-white truncate max-w-[190px] sm:max-w-[260px]">
                {room.title}
              </h2>
              {room.hasPassword && (
                <span
                  title={isEn ? 'Password protected' : 'Комната с паролем'}
                  className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-amber-500/15 border border-amber-400/35 text-[10px] font-bold text-amber-200"
                >
                  <Lock className="w-2.5 h-2.5" />
                </span>
              )}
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
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-[11px] font-bold ${phaseMeta.tone}`}
              >
                {room.status === 'night' ? (
                  <Moon className="w-3 h-3" />
                ) : room.status === 'day_discuss' ? (
                  <Sun className="w-3 h-3" />
                ) : room.status === 'day_vote' ? (
                  <Vote className="w-3 h-3" />
                ) : null}
                <span>{phaseMeta.text}</span>
              </span>
              {(room.potUsd > 0 || (room.config.entryFeeUsd || 0) > 0) && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-500/15 border border-amber-400/45 text-[11px] font-mono-num font-extrabold text-amber-200">
                  {room.potUsd > 0
                    ? `💰 ${isEn ? 'Pot' : 'Банк'} $${room.potUsd}`
                    : `💵 $${room.config.entryFeeUsd}`}
                </span>
              )}
              {room.phaseEndsAt && room.status !== 'lobby' && room.status !== 'finished' && (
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
            {room.status === 'lobby' && canMinimize && (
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
              aria-label={isEn ? 'Guide' : 'Правила'}
              className="w-8 h-8 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 flex items-center justify-center transition"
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

        {/* Invite Buttons Strip (Lobby) */}
        {room.status === 'lobby' && (
          <div className="pt-2 border-t border-slate-800/80 flex flex-wrap sm:flex-nowrap items-center gap-1.5">
            <button
              type="button"
              disabled={inviteCooldownLeft > 0}
              onClick={() => onBroadcastInvite('global')}
              className="flex-1 min-w-[92px] h-8 px-2 sm:px-2.5 rounded-xl bg-indigo-500/15 hover:bg-indigo-500/25 disabled:opacity-50 border border-indigo-400/40 text-indigo-100 text-[11px] font-bold flex items-center justify-center gap-1 transition active:scale-95"
            >
              <Megaphone className="w-3.5 h-3.5 text-indigo-300 shrink-0" />
              <span className="truncate">
                {inviteCooldownLeft > 0
                  ? `${isEn ? 'Wait' : 'Ждать'} ${inviteCooldownLeft}s`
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
              className="h-8 px-2.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/45 text-rose-100 text-[11px] font-bold flex items-center justify-center gap-1 shrink-0 whitespace-nowrap transition active:scale-95"
            >
              <UserPlus className="w-3.5 h-3.5 text-rose-300 shrink-0" />
              <span>{isEn ? 'Friends' : 'Друзьям'}</span>
            </button>
            {hasClan && (
              <button
                type="button"
                disabled={inviteCooldownLeft > 0}
                onClick={() => onBroadcastInvite('clan')}
                className="h-8 px-2 sm:px-2.5 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 disabled:opacity-50 border border-sky-400/40 text-sky-100 text-[11px] font-bold flex items-center justify-center gap-1 shrink-0 whitespace-nowrap transition active:scale-95"
              >
                <Shield className="w-3.5 h-3.5 text-sky-300 shrink-0" />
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

      {/* Winner Banner (Finished) */}
      {room.status === 'finished' && (
        <div
          className={`rounded-2xl border p-4 space-y-2.5 ${
            room.winner === 'town'
              ? 'bg-gradient-to-br from-emerald-950/60 via-[#0c101b] to-teal-950/40 border-emerald-400/50'
              : 'bg-gradient-to-br from-rose-950/60 via-[#0c101b] to-purple-950/40 border-rose-400/50'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="space-y-0.5">
              <div className="text-base font-extrabold text-white">
                {room.winner === 'town'
                  ? isEn
                    ? '🏆 Town Wins!'
                    : '🏆 Победа Мирных!'
                  : isEn
                    ? '🎭 Scammers Win!'
                    : '🎭 Победа Скамеров!'}
              </div>
              <p className="text-xs text-slate-300">
                {room.winner === 'town'
                  ? isEn
                    ? 'All scammers were exposed and banned from the exchange.'
                    : 'Все скамеры разоблачены и выгнаны с крипто-биржи.'
                  : isEn
                    ? 'Scammers took control of the exchange.'
                    : 'Скамеры захватили контроль над биржей.'}
              </p>
              {room.potUsd > 0 && (
                <div className="text-xs font-mono-num font-extrabold text-amber-300 pt-0.5">
                  💰 {isEn ? `Pot $${room.potUsd} split among winners!` : `Банк $${room.potUsd} разделён между победителями!`}
                </div>
              )}
            </div>
            {room.me.isHost && (
              <button
                type="button"
                disabled={actionBusy}
                onClick={onRestartRoom}
                className="h-9 px-3.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold flex items-center gap-1.5 shrink-0 transition active:scale-95"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{isEn ? 'Rematch' : 'Новая партия'}</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Secret Role Card (shown when assigned) */}
      {myRoleMeta && (
        <div
          className={`rounded-2xl border p-3.5 space-y-2 ${
            amIMafia
              ? 'bg-gradient-to-r from-rose-950/45 via-[#0c101b] to-purple-950/35 border-rose-500/45'
              : 'bg-gradient-to-r from-emerald-950/35 via-[#0c101b] to-sky-950/30 border-emerald-500/40'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-xl leading-none">{hideRole ? '🃏' : myRoleMeta.icon}</span>
              <div className="min-w-0">
                <div className="text-xs font-extrabold text-white truncate">
                  {hideRole
                    ? isEn
                      ? 'Role hidden'
                      : 'Роль скрыта'
                    : isEn
                      ? myRoleMeta.enTitle
                      : myRoleMeta.ruTitle}
                </div>
                {!hideRole && (
                  <div className="flex items-center gap-1.5 text-[10px]">
                    <span
                      className={`font-bold ${
                        amIMafia ? 'text-rose-300' : 'text-emerald-300'
                      }`}
                    >
                      {amIMafia
                        ? isEn
                          ? 'Mafia Team'
                          : 'Команда Мафии'
                        : isEn
                          ? 'Town Team'
                          : 'Команда Мирных'}
                    </span>
                    {!room.me.alive && (
                      <span className="text-slate-400">
                        | {isEn ? 'Eliminated' : 'Выбыли'}
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  playSfx('nav');
                  onOpenHelp();
                }}
                aria-label={isEn ? 'Role details' : 'Описание роли'}
                className="w-7 h-7 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-slate-700 text-slate-300 flex items-center justify-center"
              >
                <HelpCircle className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={onToggleHideRole}
                className="h-7 px-2 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-slate-700 text-[10px] font-bold text-slate-300 flex items-center gap-1"
              >
                {hideRole ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                <span>{hideRole ? (isEn ? 'Show' : 'Показать') : isEn ? 'Hide' : 'Скрыть'}</span>
              </button>
            </div>
          </div>

          {!hideRole && (
            <>
              {amIMafia && room.me.mafiaTeammateIds.length > 0 && (
                <div className="pt-1.5 border-t border-rose-500/20 flex items-center gap-1.5 flex-wrap text-[11px]">
                  <span className="text-rose-300/90 font-bold">
                    {isEn ? 'Mafia team:' : 'Подельники:'}
                  </span>
                  {room.me.mafiaTeammateIds.map((id) => {
                    const mate = room.players.find((p) => p.userId === id);
                    if (!mate) return null;
                    const mateMeta = mate.role ? MAFIA_ROLES[mate.role] : null;
                    return (
                      <span
                        key={id}
                        className="px-2 py-0.5 rounded-md bg-rose-500/15 border border-rose-400/35 text-rose-100 font-semibold"
                      >
                        {mateMeta?.icon || '🎭'} {mate.nick}
                        {!mate.alive ? ' 💀' : ''}
                      </span>
                    );
                  })}
                </div>
              )}

              {room.me.role === 'sheriff' && room.me.sheriffChecks.length > 0 && (
                <div className="pt-1.5 border-t border-emerald-500/20 space-y-1">
                  <div className="text-[10px] font-bold text-sky-300 uppercase tracking-wide">
                    {isEn ? 'Inspection log' : 'Результаты проверок'}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {room.me.sheriffChecks.map((chk, idx) => (
                      <span
                        key={`${chk.round}-${chk.targetUserId}-${idx}`}
                        className={`px-2 py-0.5 rounded-md border text-[11px] font-bold ${
                          chk.blocked
                            ? 'bg-amber-500/15 border-amber-400/40 text-amber-200'
                            : chk.isScammer
                              ? 'bg-rose-500/20 border-rose-400/45 text-rose-200'
                              : 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200'
                        }`}
                      >
                        {isEn ? `N${chk.round}` : `Н${chk.round}`}:{' '}
                        {chk.targetNick || activePlayerNamesById.get(chk.targetUserId) || `#${chk.targetUserId}`}{' '}
                        {chk.blocked
                          ? isEn
                            ? '⚡ DDoS Blocked'
                            : '⚡ ДДоС-блок'
                          : chk.isScammer
                            ? isEn
                              ? '🚨 SCAMMER'
                              : '🚨 СКАМЕР'
                            : isEn
                              ? '✅ Clean'
                              : '✅ Чист'}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* Last Event Summary + Chronicle Toggle */}
      {(lastSummary || room.history.length > 0) && (
        <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3 space-y-2">
          {lastSummary && (
            <div className="text-xs text-amber-100 leading-relaxed font-medium">
              {lastSummary}
            </div>
          )}
          {room.history.length > 0 && (
            <div>
              <button
                type="button"
                onClick={onToggleHistory}
                className="text-[11px] font-bold text-slate-400 hover:text-slate-200 flex items-center gap-1"
              >
                <span>
                  {isEn
                    ? `Match chronicle (${room.history.length})`
                    : `Хроника партии (${room.history.length})`}
                </span>
                {historyOpen ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>
              {historyOpen && (
                <div className="mt-2 space-y-1 max-h-36 overflow-y-auto pr-1">
                  {room.history.map((h, i) => (
                    <div
                      key={i}
                      className="text-[11px] text-slate-300 bg-[#070a12] border border-slate-800/80 rounded-lg px-2.5 py-1.5"
                    >
                      <span className="text-slate-500 font-mono-num mr-1.5">
                        {h.phase === 'night'
                          ? isEn
                            ? `N${h.round}`
                            : `Ночь ${h.round}`
                          : isEn
                            ? `D${h.round}`
                            : `День ${h.round}`}
                      </span>
                      {isEn ? h.en : h.ru}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Phase Action Guidance & Controls */}
      <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="font-bold text-slate-200 flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5 text-indigo-400" />
            <span>
              {room.status === 'lobby'
                ? isEn
                  ? `Players (${room.players.length}/${room.maxPlayers}) | Ready ${readyCountLobby}/${room.players.length}`
                  : `Игроки (${room.players.length}/${room.maxPlayers}) | Готовы ${readyCountLobby}/${room.players.length}`
                : isEn
                  ? `Alive: ${room.aliveCount}/${room.players.length}`
                  : `В живых: ${room.aliveCount}/${room.players.length}`}
            </span>
          </span>
          <span className="text-[10px] text-slate-400 font-mono-num">
            {isEn
              ? `Day ${room.config.discussSec}s | Night ${room.config.nightSec}s`
              : `День ${room.config.discussSec}с | Ночь ${room.config.nightSec}с`}
          </span>
        </div>

        {/* Compact phase action bar */}
        {room.status === 'night' && (
          <div className="rounded-xl bg-indigo-950/40 border border-indigo-500/35 px-3 py-2 text-[11px] font-semibold text-indigo-100">
            {room.me.canActNight && myRoleMeta
              ? isEn
                ? `🌙 Pick target: ${myRoleMeta.nightVerbEn || 'Act'}`
                : `🌙 Выберите цель: ${myRoleMeta.nightVerbRu || 'Ход'}`
              : room.me.alive
                ? isEn
                  ? '🌙 City sleeps...'
                  : '🌙 Город спит...'
                : isEn
                  ? '👻 Ghost mode'
                  : '👻 Режим призрака'}
          </div>
        )}

        {room.status === 'day_discuss' && room.me.alive && (
          <div className="flex items-center justify-between gap-2 rounded-xl bg-amber-950/30 border border-amber-500/35 px-3 py-1.5">
            <span className="text-[11px] font-semibold text-amber-100">
              {isEn ? '☀️ Day debate' : '☀️ Обсуждение'}
            </span>
            <button
              type="button"
              disabled={actionBusy}
              onClick={onToggleReady}
              className={`h-7 px-2.5 rounded-lg border text-[11px] font-bold shrink-0 transition active:scale-95 ${
                room.me.readyToVote
                  ? 'bg-emerald-500/25 border-emerald-400/55 text-emerald-100'
                  : 'bg-amber-500/20 hover:bg-amber-500/30 border-amber-400/45 text-amber-100'
              }`}
            >
              {room.me.readyToVote
                ? isEn
                  ? `✓ Ready (${room.readyToVoteCount}/${room.aliveCount})`
                  : `✓ К голосу (${room.readyToVoteCount}/${room.aliveCount})`
                : isEn
                  ? `Vote now (${room.readyToVoteCount}/${room.aliveCount})`
                  : `К голосу (${room.readyToVoteCount}/${room.aliveCount})`}
            </button>
          </div>
        )}

        {room.status === 'day_vote' && room.me.canVote && (
          <div className="flex items-center justify-between gap-2 rounded-xl bg-rose-950/35 border border-rose-500/35 px-3 py-1.5">
            <span className="text-[11px] font-semibold text-rose-100">
              {isEn ? '🗳️ Cast your vote' : '🗳️ Голосование'}
            </span>
            <button
              type="button"
              disabled={actionBusy}
              onClick={() => onVote(0)}
              className={`h-7 px-2.5 rounded-lg border text-[11px] font-bold shrink-0 transition active:scale-95 ${
                room.me.myVoteTarget === 0
                  ? 'bg-slate-200 text-slate-950 border-white'
                  : 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-200'
              }`}
            >
              {room.me.myVoteTarget === 0
                ? isEn
                  ? '✓ Skipped'
                  : '✓ Пропуск'
                : isEn
                  ? 'Skip'
                  : 'Пропустить'}
            </button>
          </div>
        )}

        {/* Players Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {room.players.map((p) => {
            const pRoleMeta = p.role ? MAFIA_ROLES[p.role] : null;
            const isSelectedNight = room.status === 'night' && room.me.myNightTarget === p.userId;
            const isSelectedVote = room.status === 'day_vote' && room.me.myVoteTarget === p.userId;
            const mafiaVoters = mafiaVoteCountByTarget.get(p.userId) || [];

            // Night target eligibility
            let canTargetNight = false;
            let nightDisableReason = '';
            if (room.status === 'night' && room.me.canActNight && p.alive) {
              if (room.me.role === 'doctor') {
                if (room.me.lastBlockedSelfTarget === p.userId) {
                  nightDisableReason = isEn ? '2 nights in a row' : 'Нельзя 2 раза подряд';
                } else {
                  canTargetNight = true;
                }
              } else if (room.me.role === 'blocker') {
                if (p.isSelf) {
                  nightDisableReason = isEn ? 'Self' : 'Себя нельзя';
                } else if (room.me.lastBlockedSelfTarget === p.userId) {
                  nightDisableReason = isEn ? '2 nights in a row' : 'Нельзя 2 раза подряд';
                } else {
                  canTargetNight = true;
                }
              } else if (room.me.role === 'sheriff') {
                if (!p.isSelf) canTargetNight = true;
              } else if (amIMafia) {
                if (!p.isSelf && !room.me.mafiaTeammateIds.includes(p.userId)) {
                  canTargetNight = true;
                }
              }
            }

            const canVoteTarget =
              room.status === 'day_vote' && room.me.canVote && p.alive && !p.isSelf;

            return (
              <div
                key={p.userId}
                className={`rounded-xl border p-2.5 flex items-center justify-between gap-2 transition ${
                  !p.alive
                    ? 'bg-[#070910] border-slate-800/60 opacity-60'
                    : isSelectedNight || isSelectedVote
                      ? 'bg-rose-500/15 border-rose-400/60'
                      : p.isSelf
                        ? 'bg-emerald-500/8 border-emerald-500/35'
                        : 'bg-[#070a12] border-slate-800/90'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <div className="relative shrink-0">
                    <span className="w-8 h-8 rounded-lg bg-slate-900 border border-slate-800 overflow-hidden inline-flex items-center justify-center">
                      <AvatarDisplay avatar={p.avatar} emojiClassName="text-base" />
                    </span>
                    <span
                      className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border border-[#070a12] ${
                        !p.alive
                          ? 'bg-slate-600'
                          : p.isOnline
                            ? 'bg-emerald-400'
                            : 'bg-amber-400'
                      }`}
                    />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1 text-xs font-bold text-white">
                      <span className="text-[10px] font-mono-num text-slate-500">#{p.seat}</span>
                      <span className={`truncate ${!p.alive ? 'line-through text-slate-400' : ''}`}>
                        {p.nick}
                      </span>
                      {p.isHost && <Crown className="w-3 h-3 text-amber-300 shrink-0" />}
                      {p.isSelf && (
                        <span className="text-[9px] text-emerald-300 font-extrabold shrink-0">
                          ({isEn ? 'You' : 'Вы'})
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 flex-wrap text-[10px] mt-0.5">
                      {room.status === 'lobby' ? (
                        <span
                          className={
                            p.isReady ? 'text-emerald-300 font-bold' : 'text-slate-500'
                          }
                        >
                          {p.isReady
                            ? isEn
                              ? '✓ Ready'
                              : '✓ Готов'
                            : isEn
                              ? 'Waiting...'
                              : 'Ждёт...'}
                        </span>
                      ) : !p.alive ? (
                        <span className="text-rose-300/80 inline-flex items-center gap-0.5 font-semibold">
                          <Skull className="w-3 h-3" />
                          <span>{isEn ? 'Eliminated' : 'Выбыл'}</span>
                        </span>
                      ) : null}

                      {pRoleMeta && (
                        <span
                          className={`px-1.5 py-0.5 rounded border font-bold ${
                            pRoleMeta.team === 'mafia'
                              ? 'bg-rose-500/15 border-rose-400/40 text-rose-200'
                              : 'bg-sky-500/15 border-sky-400/35 text-sky-200'
                          }`}
                        >
                          {pRoleMeta.icon} {isEn ? pRoleMeta.enShort : pRoleMeta.ruShort}
                        </span>
                      )}

                      {room.status === 'day_vote' && p.votesAgainst > 0 && (
                        <span className="px-1.5 py-0.5 rounded bg-rose-500/20 border border-rose-400/45 text-rose-200 font-mono-num font-extrabold">
                          🗳️ {p.votesAgainst}
                        </span>
                      )}

                      {mafiaVoters.length > 0 && (
                        <span className="px-1.5 py-0.5 rounded bg-purple-500/20 border border-purple-400/45 text-purple-200 font-semibold">
                          🎯 {mafiaVoters.join(', ')}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Right-side action button */}
                <div className="shrink-0">
                  {room.status === 'lobby' && room.me.isHost && !p.isSelf && (
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() => onKick(p.userId)}
                      title={isEn ? 'Kick player' : 'Исключить игрока'}
                      className="w-7 h-7 rounded-lg bg-slate-900 hover:bg-rose-950/60 border border-slate-700 hover:border-rose-500/50 text-slate-400 hover:text-rose-200 flex items-center justify-center transition"
                    >
                      <UserMinus className="w-3.5 h-3.5" />
                    </button>
                  )}

                  {room.status === 'night' && room.me.canActNight && p.alive && (
                    canTargetNight ? (
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => onNightAction(p.userId)}
                        className={`h-7 px-2.5 rounded-lg border text-[11px] font-bold transition active:scale-95 ${
                          isSelectedNight
                            ? 'bg-rose-500 text-white border-rose-300'
                            : 'bg-indigo-500/20 hover:bg-indigo-500/35 border-indigo-400/45 text-indigo-100'
                        }`}
                      >
                        {isSelectedNight
                          ? isEn
                            ? '✓ Picked'
                            : '✓ Выбран'
                          : isEn
                            ? myRoleMeta?.nightVerbEn || 'Pick'
                            : myRoleMeta?.nightVerbRu || 'Выбрать'}
                      </button>
                    ) : nightDisableReason ? (
                      <span className="text-[9px] text-slate-500 font-semibold">
                        {nightDisableReason}
                      </span>
                    ) : null
                  )}

                  {canVoteTarget && (
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() => onVote(p.userId)}
                      className={`h-7 px-2.5 rounded-lg border text-[11px] font-bold transition active:scale-95 ${
                        isSelectedVote
                          ? 'bg-rose-500 text-white border-rose-300'
                          : 'bg-rose-500/15 hover:bg-rose-500/30 border-rose-400/45 text-rose-100'
                      }`}
                    >
                      {isSelectedVote ? (isEn ? '✓ Voted' : '✓ Голос') : isEn ? 'Vote' : 'Голос'}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Lobby Controls (Ready + Start) */}
        {room.status === 'lobby' && (
          <div className="pt-1 flex flex-col sm:flex-row gap-2">
            <button
              type="button"
              disabled={actionBusy}
              onClick={onToggleReady}
              className={`flex-1 h-10 rounded-xl border text-xs font-extrabold flex items-center justify-center gap-1.5 transition active:scale-[0.98] ${
                room.me.isReady
                  ? 'bg-emerald-500/20 border-emerald-400/55 text-emerald-200'
                  : 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-200'
              }`}
            >
              <Check className="w-4 h-4" />
              <span>
                {room.me.isReady
                  ? isEn
                    ? 'Ready (tap to cancel)'
                    : 'Готов (нажми для отмены)'
                  : isEn
                    ? 'I am Ready'
                    : 'Я готов'}
              </span>
            </button>

            {room.me.isHost && (
              <button
                type="button"
                disabled={actionBusy || neededPlayers > 0}
                onClick={onStartGame}
                className="flex-1 h-10 rounded-xl bg-gradient-to-r from-rose-500 to-purple-600 hover:from-rose-400 hover:to-purple-500 disabled:from-slate-800 disabled:to-slate-800 disabled:text-slate-500 text-white text-xs font-extrabold flex items-center justify-center gap-1.5 transition active:scale-[0.98]"
              >
                <Play className="w-4 h-4" />
                <span>
                  {neededPlayers > 0
                    ? isEn
                      ? `Need ${neededPlayers} more (min ${MAFIA_MIN_PLAYERS})`
                      : `Нужно ещё ${neededPlayers} (мин. ${MAFIA_MIN_PLAYERS})`
                    : isEn
                      ? 'Start Match'
                      : 'Начать партию'}
                </span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Multi-Channel Room Chat */}
      <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 overflow-hidden flex flex-col">
        <div className="px-3 py-2 bg-[#070a12] border-b border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onSetChatTab('public')}
              className={`h-7 px-2.5 rounded-lg text-[11px] font-bold flex items-center gap-1 transition ${
                chatTab === 'public'
                  ? 'bg-indigo-500/25 border border-indigo-400/50 text-indigo-100'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <MessageSquare className="w-3 h-3" />
              <span>{isEn ? 'Room Chat' : 'Общий чат'}</span>
            </button>

            {showMafiaTab && (
              <button
                type="button"
                onClick={() => onSetChatTab('mafia')}
                className={`h-7 px-2.5 rounded-lg text-[11px] font-bold flex items-center gap-1 transition ${
                  chatTab === 'mafia'
                    ? 'bg-rose-500/25 border border-rose-400/50 text-rose-100'
                    : 'text-rose-300/75 hover:text-rose-200'
                }`}
              >
                <span>🎭</span>
                <span>{isEn ? 'Mafia' : 'Чат Мафии'}</span>
              </button>
            )}

            {showGhostTab && (
              <button
                type="button"
                onClick={() => onSetChatTab('ghost')}
                className={`h-7 px-2.5 rounded-lg text-[11px] font-bold flex items-center gap-1 transition ${
                  chatTab === 'ghost'
                    ? 'bg-purple-500/25 border border-purple-400/50 text-purple-100'
                    : 'text-purple-300/75 hover:text-purple-200'
                }`}
              >
                <Ghost className="w-3 h-3" />
                <span>{isEn ? 'Ghosts' : 'Призраки'}</span>
              </button>
            )}
          </div>
          <span className="text-[10px] text-slate-500 font-mono-num">
            {visibleMessages.length}
          </span>
        </div>

        <div
          ref={chatFeedRef}
          className="h-60 sm:h-64 overflow-y-auto p-3 space-y-2 bg-[#080b14]"
        >
          {visibleMessages.length === 0 ? (
            <div className="h-full flex items-center justify-center text-center text-xs text-slate-500 px-4">
              {chatTab === 'mafia'
                ? isEn
                  ? 'Secret Mafia channel — coordinate your night target here.'
                  : 'Секретный канал Мафии — договаривайтесь о ночной цели здесь.'
                : chatTab === 'ghost'
                  ? isEn
                    ? 'Ghost lounge — living players cannot see your messages.'
                    : 'Чат призраков — живые игроки не видят эти сообщения.'
                  : isEn
                    ? 'Discuss roles, share suspicions, and defend yourself here!'
                    : 'Обсуждайте роли, делитесь подозрениями и защищайтесь здесь!'}
            </div>
          ) : (
            visibleMessages.map((m) => {
              if (m.channel === 'system') {
                return (
                  <div
                    key={m.id}
                    className="rounded-xl bg-amber-500/10 border border-amber-400/30 px-2.5 py-1.5 text-[11px] text-amber-100 leading-snug"
                  >
                    <span className="font-bold text-amber-300 mr-1.5">🎭</span>
                    <span>{m.text}</span>
                  </div>
                );
              }
              const bubbleTone =
                m.channel === 'mafia'
                  ? 'bg-rose-950/35 border-rose-500/35'
                  : m.channel === 'ghost'
                    ? 'bg-purple-950/30 border-purple-500/30'
                    : m.isSelf
                      ? 'bg-emerald-500/10 border-emerald-500/35'
                      : 'bg-[#0e1424] border-slate-800/90';

              return (
                <div key={m.id} className={`rounded-xl border px-2.5 py-2 ${bubbleTone}`}>
                  <div className="flex items-center justify-between gap-2 text-[10px] mb-0.5">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="w-4 h-4 rounded bg-slate-900 inline-flex items-center justify-center overflow-hidden shrink-0">
                        <AvatarDisplay avatar={m.avatar} emojiClassName="text-[11px]" />
                      </span>
                      <span
                        className={`font-bold truncate ${
                          m.channel === 'mafia'
                            ? 'text-rose-200'
                            : m.channel === 'ghost'
                              ? 'text-purple-200'
                              : m.isSelf
                                ? 'text-emerald-300'
                                : 'text-slate-200'
                        }`}
                      >
                        {m.senderName}
                      </span>
                    </div>
                    <span className="text-slate-500 font-mono-num shrink-0">
                      {formatMsgTime(m.createdAt)}
                    </span>
                  </div>
                  <div className="text-xs text-slate-100 break-words leading-snug">{m.text}</div>
                </div>
              );
            })
          )}
        </div>

        <form
          onSubmit={onSendRoomChat}
          className="p-2.5 bg-[#070a12] border-t border-slate-800 space-y-1.5"
        >
          {!canSendInCurrentTab && chatLockedHint && (
            <div className="text-[10px] text-slate-400 px-1">{chatLockedHint}</div>
          )}
          <div className="flex items-center gap-2">
            <input
              type="text"
              maxLength={280}
              disabled={!canSendInCurrentTab || sendingChat}
              value={chatInput}
              onChange={(e) => onSetChatInput(e.target.value)}
              placeholder={
                chatTab === 'mafia'
                  ? isEn
                    ? 'Message fellow Scammers...'
                    : 'Сообщение подельникам...'
                  : chatTab === 'ghost'
                    ? isEn
                      ? 'Whisper to ghosts...'
                      : 'Написать призракам...'
                    : isEn
                      ? 'Speak to the table...'
                      : 'Высказаться за столом...'
              }
              className="flex-1 h-9 px-3 rounded-xl bg-[#0c101b] border border-slate-700/90 focus:border-indigo-400 outline-none text-xs text-white placeholder:text-slate-500 disabled:opacity-50"
            />
            <button
              type="submit"
              disabled={!canSendInCurrentTab || sendingChat || !chatInput.trim()}
              className="h-9 px-3 rounded-xl bg-indigo-500 hover:bg-indigo-400 disabled:bg-slate-800 disabled:text-slate-500 text-white text-xs font-bold flex items-center justify-center transition active:scale-95"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </div>
        </form>
      </div>

      {overlays}
    </div>
  );
};
