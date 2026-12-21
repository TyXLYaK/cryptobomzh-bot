import React from 'react';
import {
  Ban,
  ChevronRight,
  Clock,
  Flag,
  Mail,
  User,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import type { Lang } from '../../types/game';
import { AvatarDisplay } from '../AvatarDisplay';
import { SwipeSheet } from '../SwipeSheet';

export interface PlayerActionTarget {
  id: string;
  nick: string;
  avatar: string;
  tag?: string;
  isOnline?: boolean;
}

interface PlayerActionModalProps {
  open: boolean;
  lang: Lang;
  target: PlayerActionTarget | null;
  canInviteToClan?: boolean;
  isBlocked?: boolean;
  friendStatus?: 'none' | 'friend' | 'incoming' | 'outgoing';
  onInviteToClan?: () => void;
  onAddFriend?: () => void;
  onRespondFriend?: (accept: boolean) => void;
  onOpenProfile: () => void;
  onOpenDm: () => void;
  onToggleBlock?: () => void;
  onReportPlayer?: () => void;
  onClose: () => void;
}

export const PlayerActionModal: React.FC<PlayerActionModalProps> = ({
  open,
  lang,
  target,
  canInviteToClan = false,
  isBlocked = false,
  friendStatus = 'none',
  onInviteToClan,
  onAddFriend,
  onRespondFriend,
  onOpenProfile,
  onOpenDm,
  onToggleBlock,
  onReportPlayer,
  onClose,
}) => {
  if (!open || !target) return null;
  const isEn = lang === 'en';
  const canDm = /^\d+$/.test(target.id);
  const showInvite = Boolean(canInviteToClan && canDm && onInviteToClan);
  const targetInClan = Boolean(target.tag);

  return (
    <div
      onClick={(e) => e.target === e.currentTarget && onClose()}
      className="fixed inset-0 z-[65] bg-black/75 sm:backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <SwipeSheet
        onClose={onClose}
        className="w-full sm:max-w-xs rounded-t-3xl sm:rounded-2xl bg-[#0c101b] border border-slate-700/90 overflow-hidden shadow-2xl"
      >
        <div className="px-4 py-3.5 bg-[#070a12] border-b border-slate-800 flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="relative w-10 h-10 shrink-0">
              <span className="w-10 h-10 rounded-xl bg-slate-900 border border-slate-700 overflow-hidden inline-flex items-center justify-center">
                <AvatarDisplay avatar={target.avatar} emojiClassName="text-xl" alt={target.nick} />
              </span>
              {typeof target.isOnline === 'boolean' && (
                <span
                  className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full ring-2 ring-[#070a12] ${
                    target.isOnline ? 'bg-emerald-400' : 'bg-slate-500'
                  }`}
                />
              )}
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="text-sm font-extrabold text-white truncate">{target.nick}</span>
                {target.tag && (
                  <span className="text-[11px] font-bold font-mono-num text-sky-300 shrink-0">
                    [{target.tag}]
                  </span>
                )}
              </div>
              <div className="text-[11px] text-slate-400 flex items-center gap-1.5">
                {typeof target.isOnline === 'boolean' ? (
                  <>
                    <span className={target.isOnline ? 'text-emerald-400 font-semibold' : 'text-slate-400'}>
                      {target.isOnline ? (isEn ? 'Online' : 'Онлайн') : isEn ? 'Offline' : 'Офлайн'}
                    </span>
                    <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
                    <span>{isEn ? 'Action' : 'Действие'}</span>
                  </>
                ) : (
                  <span>{isEn ? 'Choose an action' : 'Выбери действие'}</span>
                )}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isEn ? 'Close' : 'Закрыть'}
            className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center shrink-0 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3.5 space-y-2">
          <button
            type="button"
            onClick={onOpenProfile}
            className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#070a12] hover:bg-slate-800/85 border border-slate-700/80 text-white text-xs font-bold flex items-center justify-between gap-2 transition active:scale-[0.99]"
          >
            <span className="flex items-center gap-2.5">
              <User className="w-4 h-4 text-sky-400 shrink-0" />
              <span>{isEn ? 'Open Profile' : 'Открыть профиль'}</span>
            </span>
            <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
          </button>

          <button
            type="button"
            disabled={!canDm}
            onClick={onOpenDm}
            className="w-full min-h-[46px] px-3.5 rounded-xl bg-indigo-600/20 hover:bg-indigo-600/30 border border-indigo-400/45 text-indigo-100 text-xs font-bold flex items-center justify-between gap-2 transition active:scale-[0.99] disabled:opacity-45 disabled:cursor-not-allowed"
          >
            <span className="flex items-center gap-2.5">
              <Mail className="w-4 h-4 text-indigo-300 shrink-0" />
              <span>{isEn ? 'Send Direct Message' : 'Написать в ЛС'}</span>
            </span>
            <ChevronRight className="w-4 h-4 text-indigo-300/70 shrink-0" />
          </button>

          {canDm && friendStatus === 'incoming' && onRespondFriend ? (
            <button
              type="button"
              onClick={() => onRespondFriend(true)}
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/50 text-emerald-100 text-xs font-bold flex items-center justify-between gap-2 transition active:scale-[0.99]"
            >
              <span className="flex items-center gap-2.5">
                <UserCheck className="w-4 h-4 text-emerald-300 shrink-0" />
                <span>{isEn ? 'Accept Friend Request' : 'Принять в друзья'}</span>
              </span>
              <ChevronRight className="w-4 h-4 text-emerald-300/70 shrink-0" />
            </button>
          ) : canDm && friendStatus === 'friend' ? (
            <div className="w-full min-h-[40px] px-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-200 text-xs font-bold flex items-center gap-2.5">
              <UserCheck className="w-4 h-4 text-emerald-300 shrink-0" />
              <span>{isEn ? 'In your Friends' : 'В друзьях'}</span>
            </div>
          ) : canDm && friendStatus === 'outgoing' ? (
            <div className="w-full min-h-[40px] px-3.5 rounded-xl bg-slate-900/70 border border-slate-800 text-slate-300 text-xs font-bold flex items-center gap-2.5">
              <Clock className="w-4 h-4 text-amber-300 shrink-0" />
              <span>{isEn ? 'Friend Request Sent' : 'Заявка в друзья отправлена'}</span>
            </div>
          ) : canDm && onAddFriend ? (
            <button
              type="button"
              onClick={onAddFriend}
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/45 text-sky-100 text-xs font-bold flex items-center justify-between gap-2 transition active:scale-[0.99]"
            >
              <span className="flex items-center gap-2.5">
                <UserPlus className="w-4 h-4 text-sky-300 shrink-0" />
                <span>{isEn ? 'Add Friend' : 'Добавить в друзья'}</span>
              </span>
              <ChevronRight className="w-4 h-4 text-sky-300/70 shrink-0" />
            </button>
          ) : null}

          {showInvite && (
            <button
              type="button"
              disabled={targetInClan}
              onClick={() => {
                if (targetInClan) return;
                onInviteToClan?.();
              }}
              className={`w-full min-h-[46px] px-3.5 rounded-xl border text-xs font-bold flex items-center justify-between gap-2 transition ${
                targetInClan
                  ? 'bg-slate-800/75 border-slate-700/80 text-slate-500 cursor-not-allowed'
                  : 'bg-emerald-600/20 hover:bg-emerald-600/30 border-emerald-400/45 text-emerald-100 active:scale-[0.99]'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <UserPlus
                  className={`w-4 h-4 shrink-0 ${
                    targetInClan ? 'text-slate-500' : 'text-emerald-300'
                  }`}
                />
                <span>
                  {targetInClan
                    ? isEn
                      ? 'Invite to Clan (Already in Clan)'
                      : 'Пригласить в клан (уже в клане)'
                    : isEn
                      ? 'Invite to Clan'
                      : 'Пригласить в клан'}
                </span>
              </span>
              {!targetInClan && <ChevronRight className="w-4 h-4 text-emerald-300/70 shrink-0" />}
            </button>
          )}

          {canDm && (onReportPlayer || onToggleBlock) && (
            <div className="grid grid-cols-2 gap-2 pt-0.5">
              {onReportPlayer && (
                <button
                  type="button"
                  onClick={onReportPlayer}
                  className="min-h-[40px] px-3 rounded-xl bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/35 text-amber-200 text-[11px] font-bold flex items-center justify-center gap-1.5 transition active:scale-[0.99]"
                >
                  <Flag className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                  <span>{isEn ? 'Report' : 'Пожаловаться'}</span>
                </button>
              )}
              {onToggleBlock && (
                <button
                  type="button"
                  onClick={onToggleBlock}
                  className={`min-h-[40px] px-3 rounded-xl border text-[11px] font-bold flex items-center justify-center gap-1.5 transition active:scale-[0.99] ${
                    isBlocked
                      ? 'bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-400/45 text-emerald-200'
                      : 'bg-rose-500/10 hover:bg-rose-500/20 border-rose-500/35 text-rose-200'
                  }`}
                >
                  <Ban className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {isBlocked
                      ? isEn
                        ? 'Unblock'
                        : 'Разблок.'
                      : isEn
                        ? 'Block'
                        : 'Блок'}
                  </span>
                </button>
              )}
            </div>
          )}

          {!canDm && (
            <p className="text-[11px] text-slate-500 text-center pt-0.5">
              {isEn
                ? 'Direct messages require a connected online player.'
                : 'Личные сообщения доступны только для онлайн-игроков.'}
            </p>
          )}
        </div>
      </SwipeSheet>
    </div>
  );
};
