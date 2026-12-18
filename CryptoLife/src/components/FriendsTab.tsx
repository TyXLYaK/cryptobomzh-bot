import React, { useEffect, useState } from 'react';
import {
  Check,
  Clock,
  MessageSquare,
  RefreshCw,
  Search,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type { Lang } from '../types/game';
import {
  searchFriends,
  type FriendEntry,
  type FriendRequestEntry,
  type FriendSearchPlayer,
} from '../utils/api/socialApi';
import { formatUsd } from '../utils/gameEngine';
import { AvatarDisplay } from './AvatarDisplay';

interface FriendsTabProps {
  lang: Lang;
  hasOnlineSession: boolean;
  friends: FriendEntry[];
  incoming: FriendRequestEntry[];
  outgoing: FriendRequestEntry[];
  loading: boolean;
  onRefresh: () => void;
  onSendRequest: (target: { id: string; nick: string }) => Promise<boolean>;
  onRespondRequest: (friendshipId: string, accept: boolean, nick?: string) => Promise<boolean>;
  onRemoveFriend: (friendUserId: string, nick?: string) => Promise<boolean>;
  onMessageFriend: (friend: { id: string; nick: string; avatar: string; tag?: string }) => void;
  onInspectPlayer?: (player: {
    id: string;
    nick: string;
    avatar: string;
    isPlayer: boolean;
    isOnline?: boolean;
    tag?: string;
  }) => void;
}

const FriendsTabInner: React.FC<FriendsTabProps> = ({
  lang,
  hasOnlineSession,
  friends,
  incoming,
  outgoing,
  loading,
  onRefresh,
  onSendRequest,
  onRespondRequest,
  onRemoveFriend,
  onMessageFriend,
  onInspectPlayer,
}) => {
  const isEn = lang === 'en';
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<FriendSearchPlayer[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [listFilter, setListFilter] = useState<'all' | 'online'>('all');

  useEffect(() => {
    const clean = query.trim();
    if (!hasOnlineSession || (!/^\d+$/.test(clean) && clean.length < 2)) {
      setSearchResults([]);
      setSearching(false);
      return;
    }
    let cancelled = false;
    setSearching(true);
    const timer = window.setTimeout(async () => {
      const list = await searchFriends(clean);
      if (cancelled) return;
      setSearchResults(list);
      setSearching(false);
    }, 280);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query, hasOnlineSession]);

  const handleAdd = async (p: FriendSearchPlayer) => {
    setBusyId(p.id);
    const ok = await onSendRequest({ id: p.id, nick: p.nick });
    setBusyId(null);
    if (ok) {
      setSearchResults((prev) =>
        prev.map((item) =>
          item.id === p.id
            ? { ...item, relation: p.relation === 'incoming' ? 'friend' : 'outgoing' }
            : item
        )
      );
    }
  };

  const handleRespond = async (req: FriendRequestEntry, accept: boolean) => {
    setBusyId(req.id);
    await onRespondRequest(req.friendshipId, accept, req.nick);
    setBusyId(null);
  };

  const handleRemove = async (f: FriendEntry) => {
    setBusyId(f.id);
    await onRemoveFriend(f.id, f.nick);
    setBusyId(null);
  };

  const onlineFriends = friends.filter((f) => f.isOnline);
  const onlineCount = onlineFriends.length;
  const displayedFriends = listFilter === 'online' ? onlineFriends : friends;

  return (
    <div className="screen-enter space-y-3">
      {/* Find & Add Players */}
      <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Users className="w-4 h-4 text-emerald-400 shrink-0" />
            <span className="text-sm font-extrabold text-white">
              {isEn ? 'Friends & Requests' : 'Друзья и заявки'}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="text-[11px] font-mono-num text-slate-400">
              <span className="text-emerald-400 font-bold">{onlineCount}</span> / {friends.length}
            </span>
            <button
              type="button"
              disabled={!hasOnlineSession || loading}
              onClick={onRefresh}
              aria-label={isEn ? 'Refresh' : 'Обновить'}
              className="w-8 h-8 rounded-lg bg-[#070a12] hover:bg-slate-800 border border-slate-800 text-slate-300 flex items-center justify-center transition"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            maxLength={32}
            disabled={!hasOnlineSession}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              hasOnlineSession
                ? isEn
                  ? 'Find player by nickname or ID...'
                  : 'Найти игрока по нику или ID...'
                : isEn
                  ? 'Connect to server to search players'
                  : 'Подключись к серверу для поиска'
            }
            className="w-full h-10 pl-9 pr-8 rounded-xl bg-[#070a12] border border-slate-800 focus:border-emerald-400/60 outline-none text-xs text-white placeholder:text-slate-500 transition"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label={isEn ? 'Clear' : 'Очистить'}
              className="w-6 h-6 rounded-md text-slate-400 hover:text-white absolute right-2 top-1/2 -translate-y-1/2 flex items-center justify-center"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {query.trim().length > 0 && (
          <div className="space-y-1.5 pt-0.5">
            {searching ? (
              <div className="text-[11px] text-slate-400 py-2 text-center">
                {isEn ? 'Searching...' : 'Ищем игроков...'}
              </div>
            ) : !/^\d+$/.test(query.trim()) && query.trim().length < 2 ? (
              <div className="text-[11px] text-slate-500 py-1 text-center">
                {isEn ? 'Enter at least 2 characters or user ID' : 'Введи минимум 2 символа или ID игрока'}
              </div>
            ) : searchResults.length === 0 ? (
              <div className="text-[11px] text-slate-400 py-2 text-center">
                {isEn ? 'No players found.' : 'Никого не найдено.'}
              </div>
            ) : (
              searchResults.map((p) => (
                <div
                  key={p.id}
                  className="px-2.5 py-2 rounded-xl bg-[#070a12] border border-slate-800/90 flex items-center justify-between gap-2"
                >
                  <button
                    type="button"
                    onClick={() =>
                      onInspectPlayer?.({
                        id: p.id,
                        nick: p.nick,
                        avatar: p.avatar,
                        isPlayer: false,
                        isOnline: p.isOnline,
                        ...(p.tag ? { tag: p.tag } : {}),
                      })
                    }
                    className="flex items-center gap-2 min-w-0 text-left"
                  >
                    <span className="relative w-8 h-8 shrink-0">
                      <span className="w-8 h-8 rounded-lg bg-slate-900 border border-slate-800 overflow-hidden inline-flex items-center justify-center">
                        <AvatarDisplay avatar={p.avatar} emojiClassName="text-base" />
                      </span>
                      <span
                        className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full ring-2 ring-[#070a12] ${
                          p.isOnline ? 'bg-emerald-400' : 'bg-slate-600'
                        }`}
                      />
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="text-xs font-extrabold text-white truncate">{p.nick}</span>
                        {p.tag && (
                          <span className="text-[10px] font-mono-num text-sky-300 shrink-0">
                            [{p.tag}]
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-400 font-mono-num">
                        {p.seasonPoints.toLocaleString('en-US')} {isEn ? 'pts' : 'очк.'} | #{p.id}
                      </div>
                    </div>
                  </button>

                  {p.relation === 'friend' ? (
                    <span className="h-8 px-2.5 rounded-lg bg-emerald-500/15 border border-emerald-400/35 text-emerald-200 text-[11px] font-bold flex items-center gap-1 shrink-0">
                      <UserCheck className="w-3.5 h-3.5" />
                      <span>{isEn ? 'Friend' : 'В друзьях'}</span>
                    </span>
                  ) : p.relation === 'outgoing' ? (
                    <span className="h-8 px-2.5 rounded-lg bg-slate-800/80 border border-slate-700 text-slate-300 text-[11px] font-bold flex items-center gap-1 shrink-0">
                      <Clock className="w-3.5 h-3.5" />
                      <span>{isEn ? 'Sent' : 'Отправлена'}</span>
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={busyId === p.id}
                      onClick={() => void handleAdd(p)}
                      className="h-8 px-3 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/35 border border-emerald-400/45 text-emerald-100 text-[11px] font-extrabold flex items-center gap-1 shrink-0 transition active:scale-95"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      <span>
                        {p.relation === 'incoming'
                          ? isEn
                            ? 'Accept'
                            : 'Принять'
                          : isEn
                            ? 'Add'
                            : 'Добавить'}
                      </span>
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {/* Incoming Friend Requests */}
      {incoming.length > 0 && (
        <div className="rounded-2xl bg-[#0c101b] border border-emerald-500/35 p-3.5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold text-emerald-200">
              {isEn ? `Incoming Requests (${incoming.length})` : `Входящие заявки (${incoming.length})`}
            </span>
          </div>
          <div className="space-y-1.5">
            {incoming.map((req) => (
              <div
                key={req.friendshipId}
                className="px-2.5 py-2 rounded-xl bg-[#070a12] border border-slate-800/90 flex items-center justify-between gap-2"
              >
                <button
                  type="button"
                  onClick={() =>
                    onInspectPlayer?.({
                      id: req.id,
                      nick: req.nick,
                      avatar: req.avatar,
                      isPlayer: false,
                      isOnline: req.isOnline,
                      ...(req.tag ? { tag: req.tag } : {}),
                    })
                  }
                  className="flex items-center gap-2 min-w-0 text-left"
                >
                  <span className="w-8 h-8 rounded-lg bg-slate-900 border border-slate-800 overflow-hidden inline-flex items-center justify-center shrink-0">
                    <AvatarDisplay avatar={req.avatar} emojiClassName="text-base" />
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="text-xs font-extrabold text-white truncate">{req.nick}</span>
                      {req.tag && (
                        <span className="text-[10px] font-mono-num text-sky-300 shrink-0">
                          [{req.tag}]
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-400 font-mono-num">
                      {req.seasonPoints.toLocaleString('en-US')} {isEn ? 'pts' : 'очк.'}
                    </div>
                  </div>
                </button>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    disabled={busyId === req.id}
                    onClick={() => void handleRespond(req, true)}
                    className="h-9 px-3 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-[11px] font-extrabold flex items-center gap-1 transition active:scale-95"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>{isEn ? 'Accept' : 'Принять'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={busyId === req.id}
                    onClick={() => void handleRespond(req, false)}
                    aria-label={isEn ? 'Decline' : 'Отклонить'}
                    className="w-9 h-9 rounded-lg bg-slate-900 hover:bg-rose-950/50 border border-slate-700 hover:border-rose-500/45 text-slate-300 hover:text-rose-200 flex items-center justify-center transition"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Accepted Friends List with All / Online Sections */}
      <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="grid grid-cols-2 gap-0.5 p-0.5 rounded-lg bg-[#070a12] ring-1 ring-slate-800/80 flex-1">
            <button
              type="button"
              onClick={() => setListFilter('all')}
              className={`min-h-[32px] px-2.5 rounded-md text-xs font-mono-num flex items-center justify-center transition whitespace-nowrap ${
                listFilter === 'all'
                  ? 'bg-emerald-500/20 text-emerald-50 font-bold ring-1 ring-emerald-400/60 shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]'
                  : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/50 font-semibold'
              }`}
            >
              {isEn ? `All (${friends.length})` : `Все (${friends.length})`}
            </button>
            <button
              type="button"
              onClick={() => setListFilter('online')}
              className={`min-h-[32px] px-2.5 rounded-md text-xs font-mono-num flex items-center justify-center gap-1.5 transition whitespace-nowrap ${
                listFilter === 'online'
                  ? 'bg-emerald-500/20 text-emerald-50 font-bold ring-1 ring-emerald-400/60 shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]'
                  : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/50 font-semibold'
              }`}
            >
              <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
              <span>{isEn ? `Online (${onlineCount})` : `Онлайн (${onlineCount})`}</span>
            </button>
          </div>
          {outgoing.length > 0 && (
            <span className="text-[11px] text-slate-400 font-mono-num shrink-0">
              {isEn ? `Sent: ${outgoing.length}` : `Исх.: ${outgoing.length}`}
            </span>
          )}
        </div>

        {friends.length === 0 ? (
          <div className="rounded-xl bg-[#070a12] border border-slate-800/80 py-6 px-4 text-center space-y-1">
            <div className="text-xs font-bold text-slate-300">
              {isEn ? 'No friends added yet' : 'Пока нет добавленных друзей'}
            </div>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              {isEn
                ? 'Search by nickname above or tap any player in Chat or Leaderboard to add friend.'
                : 'Найди друзей через поиск выше или нажми на игрока в чате или рейтинге («Добавить в друзья»).'}
            </p>
          </div>
        ) : displayedFriends.length === 0 ? (
          <div className="rounded-xl bg-[#070a12] border border-slate-800/80 py-5 px-4 text-center text-xs text-slate-400">
            {isEn ? 'No friends are online right now.' : 'Сейчас никого из друзей нет онлайн.'}
          </div>
        ) : (
          <div className="space-y-1.5">
            {displayedFriends.map((f) => (
              <div
                key={f.id}
                className="px-2.5 py-2 rounded-xl bg-[#070a12] border border-slate-800/90 flex items-center justify-between gap-2"
              >
                <button
                  type="button"
                  onClick={() =>
                    onInspectPlayer?.({
                      id: f.id,
                      nick: f.nick,
                      avatar: f.avatar,
                      isPlayer: false,
                      isOnline: f.isOnline,
                      ...(f.tag ? { tag: f.tag } : {}),
                    })
                  }
                  className="flex items-center gap-2.5 min-w-0 text-left flex-1"
                >
                  <span className="relative w-9 h-9 shrink-0">
                    <span className="w-9 h-9 rounded-lg bg-slate-900 border border-slate-800 overflow-hidden inline-flex items-center justify-center">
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
                      <span className="text-xs font-extrabold text-white truncate">{f.nick}</span>
                      {f.tag && (
                        <span className="text-[10px] font-mono-num text-sky-300 shrink-0">
                          [{f.tag}]
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-400 font-mono-num truncate">
                      <span className={f.isOnline ? 'text-emerald-400' : 'text-slate-500'}>
                        {f.isOnline ? (isEn ? 'Online' : 'Онлайн') : isEn ? 'Offline' : 'Офлайн'}
                      </span>
                      {' | '}
                      {f.seasonPoints.toLocaleString('en-US')} {isEn ? 'pts' : 'очк.'}
                      {' | '}
                      {formatUsd(f.netWorth)}
                    </div>
                  </div>
                </button>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      onMessageFriend({
                        id: f.id,
                        nick: f.nick,
                        avatar: f.avatar,
                        tag: f.tag || undefined,
                      })
                    }
                    className="h-9 px-2.5 rounded-lg bg-indigo-500/20 hover:bg-indigo-500/35 border border-indigo-400/45 text-indigo-100 text-[11px] font-bold flex items-center gap-1 transition active:scale-95"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    <span>{isEn ? 'DM' : 'ЛС'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={busyId === f.id}
                    onClick={() => void handleRemove(f)}
                    title={isEn ? 'Remove friend' : 'Удалить из друзей'}
                    aria-label={isEn ? 'Remove friend' : 'Удалить из друзей'}
                    className="w-9 h-9 rounded-lg bg-slate-900 hover:bg-rose-950/50 border border-slate-800 hover:border-rose-500/45 text-slate-400 hover:text-rose-200 flex items-center justify-center transition"
                  >
                    <UserMinus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {outgoing.length > 0 && (
          <div className="pt-2 border-t border-slate-800/80 space-y-1.5">
            <div className="text-[11px] font-bold text-slate-400">
              {isEn ? 'Pending sent requests' : 'Отправленные заявки'}
            </div>
            {outgoing.map((req) => (
              <div
                key={req.friendshipId}
                className="px-2.5 py-1.5 rounded-xl bg-[#070a12] border border-slate-800/80 flex items-center justify-between gap-2"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-7 h-7 rounded-lg bg-slate-900 border border-slate-800 overflow-hidden inline-flex items-center justify-center shrink-0">
                    <AvatarDisplay avatar={req.avatar} emojiClassName="text-sm" />
                  </span>
                  <span className="text-xs font-bold text-slate-200 truncate">{req.nick}</span>
                </div>
                <button
                  type="button"
                  disabled={busyId === req.id}
                  onClick={() => void handleRespond(req, false)}
                  className="h-7 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] font-bold shrink-0"
                >
                  {isEn ? 'Cancel' : 'Отменить'}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export const FriendsTab = React.memo(FriendsTabInner, (prev, next) => (
  prev.lang === next.lang &&
  prev.hasOnlineSession === next.hasOnlineSession &&
  prev.loading === next.loading &&
  prev.friends === next.friends &&
  prev.incoming === next.incoming &&
  prev.outgoing === next.outgoing
));

