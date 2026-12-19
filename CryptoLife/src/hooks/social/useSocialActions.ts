import { useCallback } from 'react';
import { formatRemoteChatMessage } from '../../core/achievements';
import {
  type ChatMessage,
  type Coin,
  type GameState,
} from '../../types/game';
import { type PlayerActionTarget } from '../../components/modals/PlayerActionModal';
import {
  flushPendingSync,
  hasPendingSync,
  hasSession,
} from '../../utils/api/transport';
import {
  fetchDmThreads,
  removeFriendRemote,
  respondFriendRequestRemote,
  sendChatMessage,
  sendDirectMessage,
  sendFriendRequestRemote,
  type DmPeer,
  type DmThread,
  type FriendEntry,
  type PublicPlayerProfile,
  type RemoteDirectMessage,
} from '../../utils/api/socialApi';
import {
  getPlayerClanRole,
  getPlayerSyndicateInfo,
  hasClan,
} from '../../utils/gameEngine';
import { type SoundKind } from '../../utils/soundFx';
import type React from 'react';

export interface UseSocialActionsParams {
  stateRef: React.MutableRefObject<GameState>;
  coinsRef: React.MutableRefObject<Coin[]>;
  playerName: string;
  actionSheetTarget: PlayerActionTarget | null;
  friends: FriendEntry[];
  lastChatSentAtRef: React.MutableRefObject<number>;
  lastDmSentAtRef: React.MutableRefObject<number>;
  lastSeenServerChatIdRef: React.MutableRefObject<{ global: string | null; clan: string | null }>;
  globalSessionSelfIdsRef: React.MutableRefObject<Set<string>>;
  setActionSheetTarget: React.Dispatch<React.SetStateAction<PlayerActionTarget | null>>;
  setActiveDmPeer: React.Dispatch<React.SetStateAction<DmPeer | null>>;
  setChatChannel: React.Dispatch<React.SetStateAction<'global' | 'clan' | 'dm'>>;
  setChatOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setProfileOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setDmMessages: React.Dispatch<React.SetStateAction<RemoteDirectMessage[]>>;
  setDmThreads: React.Dispatch<React.SetStateAction<DmThread[]>>;
  setDmUnreadCount: React.Dispatch<React.SetStateAction<number>>;
  setInspectedTarget: React.Dispatch<React.SetStateAction<{
    id: string;
    nick: string;
    avatar: string;
  } | null>>;
  setInspectedProfile: React.Dispatch<React.SetStateAction<PublicPlayerProfile | null>>;
  setInspectedError: React.Dispatch<React.SetStateAction<boolean>>;
  setState: React.Dispatch<React.SetStateAction<GameState>>;
  refreshFriends: (showSpinner?: boolean) => Promise<void>;
  persist: (nextState: GameState, nextCoins: Coin[], immediateSync?: boolean) => GameState;
  notify: (msg: string) => void;
  playSfx: (kind: SoundKind, extra?: { mult?: number }) => void;
}

export function useSocialActions({
  stateRef,
  coinsRef,
  playerName,
  actionSheetTarget,
  friends,
  lastChatSentAtRef,
  lastDmSentAtRef,
  lastSeenServerChatIdRef,
  globalSessionSelfIdsRef,
  setActionSheetTarget,
  setActiveDmPeer,
  setChatChannel,
  setChatOpen,
  setProfileOpen,
  setDmMessages,
  setDmThreads,
  setDmUnreadCount,
  setInspectedTarget,
  setInspectedProfile,
  setInspectedError,
  setState,
  refreshFriends,
  persist,
  notify,
  playSfx,
}: UseSocialActionsParams) {
  const handleSendFriendRequest = useCallback(
    async (target: { id: string; nick: string }): Promise<boolean> => {
      if (!hasSession()) return false;
      const isEn = stateRef.current.lang === 'en';
      const res = await sendFriendRequestRemote(target.id);
      if (!res.ok) {
        playSfx('error');
        notify(
          res.error === 'friends_limit_reached'
            ? isEn
              ? 'Friends list limit reached.'
              : 'Достигнут лимит списка друзей.'
            : isEn
              ? 'Could not send friend request.'
              : 'Не удалось отправить заявку в друзья.'
        );
        return false;
      }
      playSfx('friend_add');
      if (res.status === 'accepted') {
        notify(
          isEn
            ? `${target.nick} is now in your friends!`
            : `${target.nick} теперь у тебя в друзьях!`
        );
      } else {
        notify(
          isEn
            ? `Friend request sent to ${target.nick}.`
            : `Заявка в друзья отправлена: ${target.nick}.`
        );
      }
      setInspectedProfile((prev) =>
        prev && prev.id === target.id
          ? {
              ...prev,
              friendStatus: res.status === 'accepted' ? 'friend' : 'outgoing',
              ...(res.friendshipId ? { friendshipId: res.friendshipId } : {}),
            }
          : prev
      );
      void refreshFriends(false);
      return true;
    },
    [notify, playSfx, refreshFriends, stateRef]
  );

  const handleRespondFriendRequest = useCallback(
    async (friendshipId: string, accept: boolean, peerNick?: string): Promise<boolean> => {
      if (!hasSession()) return false;
      const isEn = stateRef.current.lang === 'en';
      const res = await respondFriendRequestRemote(friendshipId, accept);
      if (!res.ok) {
        playSfx('error');
        notify(isEn ? 'Request is no longer active.' : 'Заявка больше не активна.');
        void refreshFriends(false);
        return false;
      }
      playSfx(accept ? 'friend_add' : 'cancel');
      notify(
        accept
          ? isEn
            ? `${peerNick || 'Player'} added to friends!`
            : `${peerNick || 'Игрок'} добавлен в друзья!`
          : isEn
            ? 'Request removed.'
            : 'Заявка убрана.'
      );
      setInspectedProfile((prev) =>
        prev && prev.friendshipId === friendshipId
          ? { ...prev, friendStatus: accept ? 'friend' : 'none', friendshipId: accept ? friendshipId : null }
          : prev
      );
      void refreshFriends(false);
      return true;
    },
    [notify, playSfx, refreshFriends, stateRef]
  );

  const handleRemoveFriend = useCallback(
    async (friendUserId: string, peerNick?: string): Promise<boolean> => {
      if (!hasSession()) return false;
      const isEn = stateRef.current.lang === 'en';
      const ok = await removeFriendRemote(friendUserId);
      if (!ok) {
        playSfx('error');
        return false;
      }
      playSfx('cancel');
      notify(
        isEn
          ? `${peerNick || 'Player'} removed from friends.`
          : `${peerNick || 'Игрок'} удалён из друзей.`
      );
      setInspectedProfile((prev) =>
        prev && prev.id === friendUserId ? { ...prev, friendStatus: 'none', friendshipId: null } : prev
      );
      void refreshFriends(false);
      return true;
    },
    [notify, playSfx, refreshFriends, stateRef]
  );

  const handleInspectPlayer = useCallback(
    (player: {
      id: string;
      nick: string;
      avatar: string;
      isPlayer: boolean;
      isOnline?: boolean;
      tag?: string;
    }) => {
      playSfx('click');
      if (player.isPlayer) {
        setProfileOpen(true);
        return;
      }
      setActionSheetTarget({
        id: player.id,
        nick: player.nick,
        avatar: player.avatar,
        ...(player.tag ? { tag: player.tag } : {}),
        ...(typeof player.isOnline === 'boolean' ? { isOnline: player.isOnline } : {}),
      });
    },
    [playSfx, setProfileOpen]
  );

  const handleOpenDmWithPeer = useCallback(
    (peer: DmPeer) => {
      playSfx('nav');
      setActionSheetTarget(null);
      setInspectedTarget(null);
      setProfileOpen(false);
      setActiveDmPeer(peer);
      setDmMessages([]);
      setChatChannel('dm');
      setChatOpen(true);
      setDmThreads((prev) => {
        let cleared = 0;
        const next = prev.map((th) => {
          if (th.peerId === peer.id && th.unreadCount > 0) {
            cleared += th.unreadCount;
            return { ...th, unreadCount: 0 };
          }
          return th;
        });
        if (cleared > 0) {
          setDmUnreadCount((c) => Math.max(0, c - cleared));
        }
        return next;
      });
    },
    [playSfx, setChatOpen, setProfileOpen]
  );

  const handleActionOpenProfile = useCallback(() => {
    if (!actionSheetTarget) return;
    playSfx('nav');
    const target = actionSheetTarget;
    setActionSheetTarget(null);
    setInspectedProfile(null);
    setInspectedError(false);
    setInspectedTarget({ id: target.id, nick: target.nick, avatar: target.avatar });
  }, [actionSheetTarget, playSfx]);

  const handleActionOpenDm = useCallback(() => {
    if (!actionSheetTarget) return;
    handleOpenDmWithPeer({
      id: actionSheetTarget.id,
      nick: actionSheetTarget.nick,
      avatar: actionSheetTarget.avatar,
      tag: actionSheetTarget.tag,
      ...(typeof actionSheetTarget.isOnline === 'boolean' ? { isOnline: actionSheetTarget.isOnline } : {}),
    });
  }, [actionSheetTarget, handleOpenDmWithPeer]);

  const handleOpenDmPeerProfile = useCallback(
    (peer: DmPeer) => {
      playSfx('nav');
      setInspectedProfile(null);
      setInspectedError(false);
      setInspectedTarget({ id: peer.id, nick: peer.nick, avatar: peer.avatar });
    },
    [playSfx]
  );

  const handleSendDm = useCallback(
    (peerId: string, rawText: string) => {
      const trimmed = rawText.trim();
      if (!trimmed || !hasSession()) return;
      const nowMs = Date.now();
      if (nowMs - lastDmSentAtRef.current < 2_000) {
        notify(
          stateRef.current.lang === 'en'
            ? 'Max 1 message every 2 seconds'
            : 'Не чаще 1 сообщения в 2 секунды'
        );
        return;
      }
      lastDmSentAtRef.current = nowMs;
      const tempId = `tmp_dm_${nowMs}_${Math.random().toString(36).slice(2, 6)}`;
      const nowIso = new Date().toISOString();
      playSfx('chat');

      const optimistic: RemoteDirectMessage = {
        id: tempId,
        senderId: 'self',
        recipientId: peerId,
        text: trimmed,
        createdAt: nowIso,
        readAt: null,
        isSelf: true,
        messageFrameId: stateRef.current.equippedMessageFrameId,
        nameStyleId: stateRef.current.equippedNameStyleId,
      };
      setDmMessages((prev) => [...prev, optimistic]);

      void sendDirectMessage(peerId, trimmed).then((res) => {
        if (res.ok && res.message) {
          const confirmed = res.message;
          setDmMessages((prev) =>
            prev.filter((m) => m.id !== tempId && m.id !== confirmed.id).concat(confirmed)
          );
          void fetchDmThreads().then((threadsRes) => {
            if (!threadsRes) return;
            setDmThreads(threadsRes.threads);
            setDmUnreadCount(threadsRes.totalUnread);
          });
          return;
        }

        setDmMessages((prev) => prev.filter((m) => m.id !== tempId));
        if (res.error === 'rate_limited') {
          notify(
            stateRef.current.lang === 'en'
              ? 'Max 1 message every 2 seconds'
              : 'Не чаще 1 сообщения в 2 секунды'
          );
        } else if (res.error === 'sticker_cooldown') {
          notify(
            stateRef.current.lang === 'en'
              ? 'Max 1 sticker every 4 seconds'
              : 'Не чаще 1 стикера в 4 секунды'
          );
        } else if (res.error === 'sticker_locked') {
          notify(
            stateRef.current.lang === 'en'
              ? 'Unlock this sticker pack in the Premium Shop first'
              : 'Сначала открой этот стикерпак в Магазине'
          );
        } else if (res.error === 'invalid_sticker') {
          notify(
            stateRef.current.lang === 'en'
              ? 'Invalid sticker format'
              : 'Некорректный стикер'
          );
        } else {
          notify(
            stateRef.current.lang === 'en'
              ? 'Could not send direct message.'
              : 'Не удалось отправить личное сообщение.'
          );
        }
      });
    },
    [notify, playSfx, stateRef]
  );

  const handleSendChat = useCallback(
    (text: string, channel: 'global' | 'clan' = 'global') => {
      if (channel === 'clan' && !hasClan(stateRef.current)) return;
      const trimmed = text.trim();
      if (!trimmed) return;
      const nowMs = Date.now();
      if (nowMs - lastChatSentAtRef.current < 2_000) {
        notify(
          stateRef.current.lang === 'en'
            ? 'Max 1 message every 2 seconds'
            : 'Не чаще 1 сообщения в 2 секунды'
        );
        return;
      }
      lastChatSentAtRef.current = nowMs;

      const now = new Date();
      const hh = String(now.getHours()).padStart(2, '0');
      const mm = String(now.getMinutes()).padStart(2, '0');
      const tempId = `tmp_${nowMs}_${Math.random().toString(36).slice(2, 6)}`;
      const role =
        channel === 'clan'
          ? stateRef.current.lang === 'en'
            ? getPlayerClanRole(stateRef.current).en
            : getPlayerClanRole(stateRef.current).ru
          : undefined;
      playSfx('chat');

      const curSynTag = getPlayerSyndicateInfo(stateRef.current)?.tag;
      const optimisticMsg: ChatMessage = {
        id: tempId,
        sender: playerName,
        avatar: stateRef.current.avatar,
        ...(curSynTag ? { tag: curSynTag } : {}),
        ...(role ? { role } : {}),
        text: trimmed,
        time: `${hh}:${mm}`,
        isSelf: true,
        messageFrameId: stateRef.current.equippedMessageFrameId,
      };

      setState((s) => {
        const updated: GameState =
          channel === 'clan'
            ? { ...s, clanChatMessages: [...s.clanChatMessages, optimisticMsg].slice(-40) }
            : { ...s, chatMessages: [...s.chatMessages, optimisticMsg].slice(-40) };
        stateRef.current = updated;
        return updated;
      });

      if (!hasSession()) {
        persist(stateRef.current, coinsRef.current);
        return;
      }

      void sendChatMessage(channel, trimmed, role).then((res) => {
        if (res.ok && res.message) {
          const confirmed = formatRemoteChatMessage(res.message);
          if (channel === 'global') {
            globalSessionSelfIdsRef.current.add(confirmed.id);
          }
          lastSeenServerChatIdRef.current[channel] = confirmed.id;
          setState((s) => {
            const list = channel === 'clan' ? s.clanChatMessages : s.chatMessages;
            const withoutTempAndDup = list.filter((m) => m.id !== tempId && m.id !== confirmed.id);
            const nextList = [...withoutTempAndDup, confirmed].slice(-40);
            const updated: GameState =
              channel === 'clan'
                ? { ...s, clanChatMessages: nextList }
                : { ...s, chatMessages: nextList };
            stateRef.current = updated;
            return updated;
          });
          return;
        }

        if (
          res.error === 'rate_limited' ||
          res.error === 'sticker_cooldown' ||
          res.error === 'sticker_locked' ||
          res.error === 'invalid_sticker'
        ) {
          if (res.error === 'rate_limited') {
            notify(
              stateRef.current.lang === 'en'
                ? 'Max 1 message every 2 seconds'
                : 'Не чаще 1 сообщения в 2 секунды'
            );
          } else if (res.error === 'sticker_cooldown') {
            notify(
              stateRef.current.lang === 'en'
                ? 'Max 1 sticker every 4 seconds'
                : 'Не чаще 1 стикера в 4 секунды'
            );
          } else if (res.error === 'sticker_locked') {
            notify(
              stateRef.current.lang === 'en'
                ? 'Unlock this sticker pack in the Premium Shop first'
                : 'Сначала открой этот стикерпак в Магазине'
            );
          } else {
            notify(
              stateRef.current.lang === 'en'
                ? 'Invalid sticker format'
                : 'Некорректный стикер'
            );
          }
          setState((s) => {
            const list = (channel === 'clan' ? s.clanChatMessages : s.chatMessages).filter(
              (m) => m.id !== tempId
            );
            const updated: GameState =
              channel === 'clan' ? { ...s, clanChatMessages: list } : { ...s, chatMessages: list };
            stateRef.current = updated;
            return updated;
          });
        } else if (res.error === 'not_in_clan' && hasPendingSync()) {
          void flushPendingSync({ keepalive: false });
        }
      });
    },
    [coinsRef, notify, persist, playSfx, playerName, setState, stateRef]
  );


  return {
    handleSendFriendRequest,
    handleRespondFriendRequest,
    handleRemoveFriend,
    handleInspectPlayer,
    handleOpenDmWithPeer,
    handleActionOpenProfile,
    handleActionOpenDm,
    handleOpenDmPeerProfile,
    handleSendDm,
    handleSendChat,
  };
}
