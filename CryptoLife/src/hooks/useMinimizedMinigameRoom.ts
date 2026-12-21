import { useCallback, useEffect, useRef, useState } from 'react';
import type { MinigameId, TabId } from '../types/game';
import {
  fetchBattleshipRoom,
  fetchMafiaRoom,
  fetchRaceRoom,
  leaveBattleshipRoomRemote,
  leaveMafiaRoomRemote,
  leaveRaceRoomRemote,
} from '../utils/api/minigamesApi';
import type { SoundKind } from '../utils/soundFx';

export interface MinimizedMinigameRoom {
  game: 'mafia' | 'battleship' | 'race';
  code: string;
  title: string;
  playerCount: number;
  maxPlayers: number;
  started: boolean;
}

interface UseMinimizedMinigameRoomParams {
  lang: 'ru' | 'en';
  hasOnlineSession: boolean;
  onSwitchTab: (tab: TabId) => void;
  setActiveMinigame: React.Dispatch<React.SetStateAction<MinigameId>>;
  setPendingMafiaCode: React.Dispatch<React.SetStateAction<string | null>>;
  setPendingBattleshipCode: React.Dispatch<React.SetStateAction<string | null>>;
  setPendingRaceCode: React.Dispatch<React.SetStateAction<string | null>>;
  notify: (msg: string) => void;
  playSfx: (kind: SoundKind, extra?: { mult?: number }) => void;
}

const POLL_MS = 3000;

export function useMinimizedMinigameRoom({
  lang,
  hasOnlineSession,
  onSwitchTab,
  setActiveMinigame,
  setPendingMafiaCode,
  setPendingBattleshipCode,
  setPendingRaceCode,
  notify,
  playSfx,
}: UseMinimizedMinigameRoomParams) {
  const isEn = lang === 'en';
  const [minimizedRoom, setMinimizedRoom] = useState<MinimizedMinigameRoom | null>(null);
  const [leaving, setLeaving] = useState(false);
  const notifiedStartedKeyRef = useRef<string | null>(null);
  const roomRef = useRef<MinimizedMinigameRoom | null>(null);
  roomRef.current = minimizedRoom;

  const minimizeRoom = useCallback(
    (info: Omit<MinimizedMinigameRoom, 'started'>) => {
      notifiedStartedKeyRef.current = null;
      setMinimizedRoom({
        game: info.game,
        code: info.code.trim().toUpperCase(),
        title: info.title,
        playerCount: Math.max(0, info.playerCount),
        maxPlayers: Math.max(1, info.maxPlayers),
        started: false,
      });
      playSfx('nav');
      notify(
        isEn
          ? `Room #${info.code} minimized — we'll notify when it starts.`
          : `Комната #${info.code} свёрнута — сообщим о старте.`
      );
    },
    [isEn, notify, playSfx]
  );

  const clearMinimizedRoom = useCallback((code?: string) => {
    setMinimizedRoom((prev) => {
      if (!prev) return null;
      if (code && prev.code.toUpperCase() !== code.trim().toUpperCase()) return prev;
      notifiedStartedKeyRef.current = null;
      return null;
    });
  }, []);

  const restoreRoom = useCallback(() => {
    const cur = roomRef.current;
    if (!cur) return;
    notifiedStartedKeyRef.current = null;
    setMinimizedRoom(null);
    playSfx('nav');
    setActiveMinigame(cur.game);
    if (cur.game === 'mafia') {
      setPendingMafiaCode(cur.code);
    } else if (cur.game === 'battleship') {
      setPendingBattleshipCode(cur.code);
    } else {
      setPendingRaceCode(cur.code);
    }
    onSwitchTab('minigames');
  }, [
    onSwitchTab,
    playSfx,
    setActiveMinigame,
    setPendingBattleshipCode,
    setPendingMafiaCode,
    setPendingRaceCode,
  ]);

  const leaveMinimizedRoom = useCallback(async () => {
    const cur = roomRef.current;
    if (!cur || leaving) return;
    setLeaving(true);
    try {
      if (cur.game === 'mafia') {
        await leaveMafiaRoomRemote(cur.code);
      } else if (cur.game === 'battleship') {
        await leaveBattleshipRoomRemote(cur.code);
      } else {
        await leaveRaceRoomRemote(cur.code);
      }
    } finally {
      setLeaving(false);
      notifiedStartedKeyRef.current = null;
      setMinimizedRoom(null);
      playSfx('cancel');
      notify(isEn ? `Left room #${cur.code}` : `Вы вышли из комнаты #${cur.code}`);
    }
  }, [isEn, leaving, notify, playSfx]);

  // Poll minimized room for live player count and start transition
  const activeKey = minimizedRoom ? `${minimizedRoom.game}:${minimizedRoom.code}` : null;
  useEffect(() => {
    if (!activeKey || !hasOnlineSession) return;
    let cancelled = false;

    const poll = async () => {
      const cur = roomRef.current;
      if (!cur || cancelled) return;

      let nextCount = cur.playerCount;
      let nextMax = cur.maxPlayers;
      let nextTitle = cur.title;
      let isGathering = true;
      let isClosed = false;

      if (cur.game === 'mafia') {
        const res = await fetchMafiaRoom(cur.code);
        if (cancelled) return;
        if (!res.ok) {
          if (res.error === 'not_found' || res.error === 'room_not_found') {
            isClosed = true;
          } else {
            return;
          }
        } else if (res.room) {
          nextCount = res.room.players.length;
          nextMax = res.room.maxPlayers;
          nextTitle = res.room.title || cur.title;
          isGathering = res.room.status === 'lobby';
          if (res.room.status === 'finished') isClosed = true;
        }
      } else if (cur.game === 'battleship') {
        const res = await fetchBattleshipRoom(cur.code);
        if (cancelled) return;
        if (!res.ok) {
          if (res.error === 'not_found' || res.error === 'room_not_found') {
            isClosed = true;
          } else {
            return;
          }
        } else if (res.room) {
          nextCount = res.room.guest ? 2 : 1;
          nextMax = 2;
          nextTitle = res.room.title || cur.title;
          isGathering = res.room.status === 'waiting';
          if (res.room.status === 'finished') isClosed = true;
        }
      } else {
        const res = await fetchRaceRoom(cur.code);
        if (cancelled) return;
        if (!res.ok) {
          if (res.error === 'not_found' || res.error === 'room_not_found') {
            isClosed = true;
          } else {
            return;
          }
        } else if (res.room) {
          nextCount = res.room.racers.filter((r) => !r.isBot).length;
          nextMax = res.room.maxPlayers;
          nextTitle = res.room.title || cur.title;
          isGathering = res.room.status === 'waiting';
          if (res.room.status === 'finished') isClosed = true;
        }
      }

      if (cancelled) return;

      if (isClosed) {
        notifiedStartedKeyRef.current = null;
        setMinimizedRoom(null);
        return;
      }

      const started = !isGathering;
      if (started && notifiedStartedKeyRef.current !== activeKey) {
        notifiedStartedKeyRef.current = activeKey;
        playSfx('price_alert');
        const label =
          cur.game === 'mafia'
            ? isEn ? 'Mafia' : 'Мафия'
            : cur.game === 'battleship'
              ? isEn ? 'Battleship' : 'Морской бой'
              : isEn ? 'Grand Prix' : 'Гран-При';
        notify(
          isEn
            ? `${label} #${cur.code} has started!`
            : `${label} #${cur.code} — игра началась!`
        );
      }

      setMinimizedRoom((prev) => {
        if (!prev || `${prev.game}:${prev.code}` !== activeKey) return prev;
        if (
          prev.playerCount === nextCount &&
          prev.maxPlayers === nextMax &&
          prev.title === nextTitle &&
          prev.started === started
        ) {
          return prev;
        }
        return {
          ...prev,
          title: nextTitle,
          playerCount: nextCount,
          maxPlayers: nextMax,
          started,
        };
      });
    };

    void poll();
    const id = window.setInterval(() => {
      void poll();
    }, POLL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [activeKey, hasOnlineSession, isEn, notify, playSfx]);

  return {
    minimizedRoom,
    leavingMinimizedRoom: leaving,
    minimizeRoom,
    clearMinimizedRoom,
    restoreRoom,
    leaveMinimizedRoom,
  };
}
