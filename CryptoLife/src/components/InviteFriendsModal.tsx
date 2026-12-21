import React, { useEffect, useMemo, useState } from 'react';
import { Check, Search, Send, Users, X } from 'lucide-react';
import type { Lang } from '../types/game';
import { inviteFriendsToRoomRemote, type FriendEntry } from '../utils/api/socialApi';
import type { SoundKind } from '../utils/soundFx';
import { AvatarDisplay } from './AvatarDisplay';
import { SwipeSheet } from './SwipeSheet';

export interface InviteFriendsModalProps {
  open: boolean;
  lang: Lang;
  game: 'mafia' | 'battleship' | 'race';
  roomCode: string;
  roomTitle?: string;
  friends: FriendEntry[];
  onRefreshFriends?: () => void;
  notify: (msg: string) => void;
  playSfx?: (kind: SoundKind, extra?: { mult?: number }) => void;
  onClose: () => void;
}

export const InviteFriendsModal: React.FC<InviteFriendsModalProps> = ({
  open,
  lang,
  game,
  roomCode,
  roomTitle,
  friends,
  onRefreshFriends,
  notify,
  playSfx,
  onClose,
}) => {
  const isEn = lang === 'en';
  const [query, setQuery] = useState('');
  const [onlineOnly, setOnlineOnly] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setSelectedIds([]);
    onRefreshFriends?.();
  }, [open, roomCode]); // eslint-disable-line react-hooks/exhaustive-deps

  const filteredFriends = useMemo(() => {
    const q = query.trim().toLowerCase();
    return friends.filter((f) => {
      if (onlineOnly && !f.isOnline) return false;
      if (q && !f.nick.toLowerCase().includes(q) && !f.id.includes(q)) return false;
      return true;
    });
  }, [friends, onlineOnly, query]);

  if (!open) return null;

  const gameMeta =
    game === 'mafia'
      ? {
          icon: '🎭',
          ru: 'Крипто-Мафия',
          en: 'Crypto Mafia',
          accent: 'border-rose-500/45',
          btn: 'bg-gradient-to-r from-rose-500 to-purple-600 hover:from-rose-400 hover:to-purple-500 text-white',
        }
      : game === 'battleship'
        ? {
            icon: '⚓',
            ru: 'Морской бой',
            en: 'Battleship',
            accent: 'border-sky-500/45',
            btn: 'bg-gradient-to-r from-sky-500 to-indigo-600 hover:from-sky-400 hover:to-indigo-500 text-white',
          }
        : {
            icon: '🏎️',
            ru: 'Крипто Гран-При',
            en: 'Grand Prix',
            accent: 'border-emerald-500/45',
            btn: 'bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-slate-950',
          };

  const toggleId = (id: string) => {
    playSfx?.('click');
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : prev.length < 20 ? [...prev, id] : prev
    );
  };

  const visibleIds = filteredFriends.slice(0, 20).map((f) => f.id);
  const allVisibleSelected =
    visibleIds.length > 0 && visibleIds.every((id) => selectedIds.includes(id));

  const toggleAllVisible = () => {
    playSfx?.('click');
    if (allVisibleSelected) {
      const set = new Set(visibleIds);
      setSelectedIds((prev) => prev.filter((id) => !set.has(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...visibleIds])).slice(0, 20));
    }
  };

  const handleSend = async () => {
    if (selectedIds.length === 0 || sending) return;
    setSending(true);
    const res = await inviteFriendsToRoomRemote({
      recipientIds: selectedIds,
      game,
      code: roomCode,
      roomTitle,
    });
    setSending(false);
    if (!res.ok) {
      playSfx?.('error');
      if (res.error === 'rate_limited') {
        notify(isEn ? 'Wait a couple of seconds before sending again.' : 'Подожди пару секунд перед новой рассылкой.');
      } else {
        notify(isEn ? 'Could not send DM invites.' : 'Не удалось отправить приглашения.');
      }
      return;
    }
    playSfx?.('friend_add');
    const count = res.sentCount ?? selectedIds.length;
    notify(
      isEn
        ? `DM invite sent to ${count} friend${count === 1 ? '' : 's'}!`
        : `Приглашение отправлено в ЛС (${count})!`
    );
    onClose();
  };

  const handleCancelClose = () => {
    playSfx?.('cancel');
    onClose();
  };

  return (
    <div
      onClick={(e) => e.target === e.currentTarget && handleCancelClose()}
      className="fixed inset-0 z-[80] bg-black/75 sm:backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <SwipeSheet
        onClose={handleCancelClose}
        className={`w-full sm:max-w-md max-h-[84vh] rounded-t-3xl sm:rounded-2xl bg-[#0c101b] border ${gameMeta.accent} flex flex-col overflow-hidden shadow-2xl`}
      >
        <div className="px-4 py-3 bg-[#070a12] border-b border-slate-800 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-base leading-none">{gameMeta.icon}</span>
              <h3 className="text-sm font-extrabold text-white truncate">
                {isEn ? 'Invite Friends via DM' : 'Позвать друзей в ЛС'}
              </h3>
            </div>
            <div className="text-[11px] text-slate-400 font-mono-num truncate mt-0.5">
              {isEn ? gameMeta.en : gameMeta.ru} | #{roomCode}
              {roomTitle ? ` | ${roomTitle}` : ''}
            </div>
          </div>
          <button
            type="button"
            onClick={handleCancelClose}
            aria-label={isEn ? 'Close' : 'Закрыть'}
            className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3 space-y-2.5 overflow-y-auto flex-1">
          {friends.length > 0 && (
            <div className="flex items-center gap-1.5">
              <div className="relative flex-1 min-w-0">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={isEn ? 'Filter friends...' : 'Поиск по друзьям...'}
                  className="w-full h-9 pl-8 pr-2.5 rounded-xl bg-[#070a12] border border-slate-800 focus:border-indigo-400 outline-none text-xs text-white placeholder:text-slate-500"
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  playSfx?.('toggle');
                  setOnlineOnly((v) => !v);
                }}
                className={`h-9 px-2.5 rounded-xl border text-[11px] font-bold shrink-0 transition ${
                  onlineOnly
                    ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                    : 'bg-[#070a12] border-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                {isEn ? 'Online' : 'В сети'}
              </button>
              {visibleIds.length > 1 && (
                <button
                  type="button"
                  onClick={toggleAllVisible}
                  className="h-9 px-2.5 rounded-xl bg-[#070a12] hover:bg-slate-800 border border-slate-800 text-[11px] font-bold text-slate-300 shrink-0"
                >
                  {allVisibleSelected ? (isEn ? 'Clear' : 'Снять') : isEn ? 'All' : 'Все'}
                </button>
              )}
            </div>
          )}

          {friends.length === 0 ? (
            <div className="py-8 px-4 text-center space-y-1.5">
              <Users className="w-8 h-8 text-slate-600 mx-auto" />
              <div className="text-xs font-bold text-slate-200">
                {isEn ? 'No friends yet' : 'Список друзей пока пуст'}
              </div>
              <p className="text-[11px] text-slate-400 leading-relaxed">
                {isEn
                  ? 'Add players from Leaderboard, Chat, or the Top → Friends tab to send instant room invites.'
                  : 'Добавь игроков в разделе Топ → Друзья или прямо из профиля, чтобы звать их в игру в один клик.'}
              </p>
            </div>
          ) : filteredFriends.length === 0 ? (
            <div className="py-6 text-center text-xs text-slate-400">
              {isEn ? 'No friends match filter.' : 'По фильтру друзья не найдены.'}
            </div>
          ) : (
            <div className="space-y-1.5">
              {filteredFriends.map((f) => {
                const checked = selectedIds.includes(f.id);
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => toggleId(f.id)}
                    className={`w-full min-h-[48px] px-3 py-2 rounded-xl border flex items-center justify-between gap-2.5 text-left transition active:scale-[0.99] ${
                      checked
                        ? 'bg-indigo-500/15 border-indigo-400/55 text-white'
                        : 'bg-[#070a12] hover:bg-slate-900/70 border-slate-800/90 text-slate-200'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="relative w-8 h-8 shrink-0">
                        <span className="w-8 h-8 rounded-lg bg-slate-900 border border-slate-800 overflow-hidden inline-flex items-center justify-center">
                          <AvatarDisplay avatar={f.avatar} emojiClassName="text-base" />
                        </span>
                        <span
                          className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full ring-2 ring-[#070a12] ${
                            f.isOnline ? 'bg-emerald-400' : 'bg-slate-600'
                          }`}
                        />
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="text-xs font-extrabold truncate">{f.nick}</span>
                          {f.tag && (
                            <span className="text-[10px] font-mono-num text-sky-300 shrink-0">
                              [{f.tag}]
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-400 font-mono-num">
                          <span className={f.isOnline ? 'text-emerald-400' : 'text-slate-500'}>
                            {f.isOnline ? (isEn ? 'Online' : 'Онлайн') : isEn ? 'Offline' : 'Офлайн'}
                          </span>
                          {' | '}
                          {f.seasonPoints.toLocaleString('en-US')} {isEn ? 'pts' : 'очк.'}
                        </div>
                      </div>
                    </div>

                    <span
                      className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition ${
                        checked
                          ? 'bg-indigo-500 border-indigo-300 text-white'
                          : 'bg-slate-900 border-slate-700 text-transparent'
                      }`}
                    >
                      <Check className="w-3.5 h-3.5" />
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="px-4 py-3 bg-[#070a12] border-t border-slate-800 flex items-center gap-2">
          <button
            type="button"
            onClick={handleCancelClose}
            className="min-h-[42px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 text-xs font-bold"
          >
            {isEn ? 'Cancel' : 'Отмена'}
          </button>
          <button
            type="button"
            disabled={selectedIds.length === 0 || sending}
            onClick={() => void handleSend()}
            className={`flex-1 min-h-[42px] px-4 rounded-xl disabled:from-slate-800 disabled:to-slate-800 disabled:bg-slate-800 disabled:text-slate-500 text-xs font-extrabold flex items-center justify-center gap-1.5 transition active:scale-[0.98] ${gameMeta.btn}`}
          >
            <Send className="w-3.5 h-3.5" />
            <span>
              {sending
                ? isEn
                  ? 'Sending...'
                  : 'Отправляем...'
                : selectedIds.length > 0
                  ? isEn
                    ? `Send to DM (${selectedIds.length})`
                    : `Отправить в ЛС (${selectedIds.length})`
                  : isEn
                    ? 'Select friends'
                    : 'Выбери друзей'}
            </span>
          </button>
        </div>
      </SwipeSheet>
    </div>
  );
};
