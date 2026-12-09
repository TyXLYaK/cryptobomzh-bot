import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronRight,
  CloudRain,
  Copy,
  Flag,
  Flame,
  Gauge,
  HelpCircle,
  Lock,
  LogOut,
  Megaphone,
  MessageSquare,
  Plus,
  RefreshCw,
  Send,
  Share2,
  Snowflake,
  Sun,
  Trophy,
  WifiOff,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import {
  getRaceRankTitle,
  getUnlockedRaceCarIds,
  interpolateTrackPoint,
  isCarAllowedInClass,
  RACE_CAR_ORDER,
  RACE_CAR_SPECS,
  RACE_DAILY_REWARD_CAP,
  RACE_ENTRY_FEE_USD,
  RACE_PERKS,
  RACE_PRIZES_USD,
  RACE_TRACKS,
  RACE_UPGRADES,
  sanitizeRaceRoomCode,
  type RaceCarClassFilter,
  type RaceLeaderboardEntry,
  type RaceMode,
  type RacePaceMode,
  type RacePerkId,
  type RaceRoomSummary,
  type RaceRoomView,
  type RaceTireCompound,
  type RaceTrackId,
  type RaceUpgradeId,
} from '../core/race';
import type { GameState } from '../types/game';
import {
  buyRaceUpgradeRemote,
  controlRaceRemote,
  createRaceRoomRemote,
  fetchRaceLeaderboard,
  fetchRaceProfile,
  fetchRaceRoom,
  fetchRaceRooms,
  joinRaceRoomRemote,
  leaveRaceRoomRemote,
  rematchRaceRemote,
  sendRaceChatRemote,
  setupRaceRemote,
  startRaceRemote,
  type RaceEconomySnapshot,
} from '../utils/api';
import type { SoundKind } from '../utils/soundFx';
import { AvatarDisplay } from './AvatarDisplay';
import { ConfirmDialog } from './ConfirmDialog';
import { VehicleCardIcon } from './VehicleArt';

export interface RacePanelProps {
  state: GameState;
  hasOnlineSession: boolean;
  hasClan: boolean;
  pendingRoomCode?: string | null;
  onClearPendingCode?: () => void;
  onSyncEconomy?: (eco: RaceEconomySnapshot) => void;
  onPostChatInvite: (channel: 'global' | 'clan', text: string) => void;
  onShareInvite: (text: string) => void;
  notify: (msg: string) => void;
  playSfx: (kind: SoundKind) => void;
}

type RaceSubtab = 'race' | 'garage' | 'leaderboard';

const TIRE_META: Record<
  RaceTireCompound,
  {
    ruShort: string;
    enShort: string;
    ru: string;
    en: string;
    color: string;
    bg: string;
    dot: string;
  }
> = {
  soft: {
    ruShort: 'Софт',
    enShort: 'Soft',
    ru: 'Софт',
    en: 'Soft',
    color: 'text-rose-300',
    bg: 'bg-rose-500/20 border-rose-400/55',
    dot: '#f43f5e',
  },
  medium: {
    ruShort: 'Медиум',
    enShort: 'Med',
    ru: 'Медиум',
    en: 'Medium',
    color: 'text-amber-300',
    bg: 'bg-amber-500/20 border-amber-400/55',
    dot: '#f59e0b',
  },
  hard: {
    ruShort: 'Хард',
    enShort: 'Hard',
    ru: 'Хард',
    en: 'Hard',
    color: 'text-slate-200',
    bg: 'bg-slate-600/35 border-slate-400/55',
    dot: '#cbd5e1',
  },
  wet: {
    ruShort: 'Дождь',
    enShort: 'Wet',
    ru: 'Дождь',
    en: 'Wet',
    color: 'text-sky-300',
    bg: 'bg-sky-500/20 border-sky-400/55',
    dot: '#38bdf8',
  },
};

const SLOT_COLORS = ['#10b981', '#38bdf8', '#f59e0b', '#f43f5e'] as const;

function mapRaceError(code: string | undefined, isEn: boolean): string {
  switch (code) {
    case 'offline':
      return isEn ? 'Online connection required.' : 'Нужна связь с сервером.';
    case 'insufficient_balance':
      return isEn ? 'Not enough cash.' : 'Недостаточно наличных.';
    case 'insufficient_balance_for_rematch':
      return isEn
        ? 'One of the drivers lacks cash for the rematch entry fee.'
        : 'У одного из гонщиков не хватает денег на взнос за реванш.';
    case 'already_in_room':
      return isEn ? 'You are already in an active race room.' : 'Вы уже находитесь в активном заезде.';
    case 'room_not_found':
    case 'not_found':
      return isEn ? 'Race room not found.' : 'Комната заезда не найдена.';
    case 'wrong_password':
      return isEn ? 'Wrong room password.' : 'Неверный пароль комнаты.';
    case 'room_full':
      return isEn ? 'Grid is already full (4 drivers).' : 'Стартовая решётка уже заполнена (4/4).';
    case 'already_started':
      return isEn ? 'This race has already started.' : 'Этот заезд уже стартовал.';
    case 'need_2_humans_for_ranked':
      return isEn
        ? 'Ranked races require at least 2 real players (or create a Practice race with bots).'
        : 'Для рейтингового заезда нужно минимум 2 живых игрока (для соло с ботами выберите «Тренировку»).';
    case 'only_host_can_start':
      return isEn ? 'Only the room host can launch the race.' : 'Запустить заезд может только хост.';
    case 'max_level_reached':
      return isEn ? 'Maximum upgrade level reached.' : 'Достигнут максимальный уровень улучшения.';
    case 'not_in_room':
      return isEn ? 'You are not in this race room.' : 'Вы вышли из этой комнаты.';
    case 'wrong_phase':
      return isEn ? 'Action is not available in this race phase.' : 'Действие недоступно на текущем этапе заезда.';
    case 'invalid_upgrade':
      return isEn ? 'Invalid upgrade selected.' : 'Некорректное улучшение.';
    case 'network_error':
      return isEn ? 'Network error. Please retry.' : 'Ошибка сети. Повторите попытку.';
    case 'internal_error':
    case 'create_room_failed':
    case 'upgrade_save_failed':
    case 'save_update_failed':
      return isEn ? 'Server error while saving race state.' : 'Ошибка сервера при сохранении (проверьте обновление game-api и SQL).';
    default:
      return isEn ? `Race action failed (${code || 'error'}).` : `Не удалось выполнить действие (${code || 'ошибка'}).`;
  }
}

function getTempMeta(temp: number, isEn: boolean): { text: string; cls: string } {
  if (temp > 92) {
    return {
      text: isEn ? `${Math.round(temp)}° Overheat` : `${Math.round(temp)}° Перегрев`,
      cls: 'text-rose-300',
    };
  }
  if (temp < 42) {
    return {
      text: isEn ? `${Math.round(temp)}° Cold` : `${Math.round(temp)}° Холод`,
      cls: 'text-sky-300',
    };
  }
  return {
    text: isEn ? `${Math.round(temp)}° Optimal` : `${Math.round(temp)}° Норма`,
    cls: 'text-emerald-300',
  };
}

export const RacePanel: React.FC<RacePanelProps> = ({
  state,
  hasOnlineSession,
  hasClan,
  pendingRoomCode,
  onClearPendingCode,
  onSyncEconomy,
  onPostChatInvite,
  onShareInvite,
  notify,
  playSfx,
}) => {
  const isEn = state.lang === 'en';
  const [subtab, setSubtab] = useState<RaceSubtab>('race');
  const [rooms, setRooms] = useState<RaceRoomSummary[]>([]);
  const [room, setRoom] = useState<RaceRoomView | null>(null);
  const [economy, setEconomy] = useState<RaceEconomySnapshot | null>(null);
  const [leaderboard, setLeaderboard] = useState<RaceLeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);

  // Create room form
  const [createOpen, setCreateOpen] = useState(false);
  const [createTitle, setCreateTitle] = useState('');
  const [createTrack, setCreateTrack] = useState<RaceTrackId>('avenue');
  const [createClass, setCreateClass] = useState<RaceCarClassFilter>('all');
  const [createMode, setCreateMode] = useState<RaceMode>('ranked');
  const [createFillBots, setCreateFillBots] = useState(true);
  const [createPublic, setCreatePublic] = useState(true);
  const [createPw, setCreatePw] = useState('');

  // Join by code / password prompt
  const [joinCode, setJoinCode] = useState('');
  const [pwPromptCode, setPwPromptCode] = useState<string | null>(null);
  const [pwPromptInput, setPwPromptInput] = useState('');

  // Room chat & dialogs
  const [chatInput, setChatInput] = useState('');
  const [rulesOpen, setRulesOpen] = useState(false);
  const [leaveConfirmOpen, setLeaveConfirmOpen] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [animDistBySlot, setAnimDistBySlot] = useState<Record<number, number>>({});
  const animDistRef = useRef<Record<number, number>>({});
  const animAnchorRef = useRef<{
    roomCode: string;
    tick: number;
    snapshotAtMs: number;
    racers: RaceRoomView['racers'];
    status: string;
  } | null>(null);

  const mutationEpochRef = useRef(0);
  const setupFlushActiveRef = useRef(false);
  const setupQueuedPatchRef = useRef<{
    carId?: string;
    startTire?: RaceTireCompound;
    perk?: RacePerkId;
    ready?: boolean;
  } | null>(null);
  const controlFlushActiveRef = useRef(false);
  const controlQueuedPatchRef = useRef<{
    pace?: RacePaceMode;
    pitCompound?: RaceTireCompound | null;
    activateErs?: boolean;
  } | null>(null);

  const economyCallbackRef = useRef(onSyncEconomy);
  economyCallbackRef.current = onSyncEconomy;

  const applyEconomy = useCallback((eco?: RaceEconomySnapshot) => {
    if (!eco) return;
    setEconomy(eco);
    economyCallbackRef.current?.(eco);
  }, []);

  const loadLobby = useCallback(async () => {
    if (!hasOnlineSession) return;
    setLoading(true);
    try {
      const [roomsRes, profRes] = await Promise.all([fetchRaceRooms(), fetchRaceProfile()]);
      if (profRes.ok && profRes.profile) applyEconomy(profRes.profile);
      if (roomsRes?.ok) {
        setRooms(roomsRes.rooms);
        if (roomsRes.activeRoomCode && !room) {
          const r = await fetchRaceRoom(roomsRes.activeRoomCode);
          if (r.ok && r.room) {
            setRoom(r.room);
            applyEconomy(r.myEconomy);
          }
        }
      }
    } finally {
      setLoading(false);
    }
  }, [hasOnlineSession, room, applyEconomy]);

  const loadLeaderboard = useCallback(async () => {
    if (!hasOnlineSession) return;
    setLoading(true);
    try {
      const res = await fetchRaceLeaderboard();
      if (res?.ok) {
        setLeaderboard(res.entries);
        applyEconomy(res.myEconomy);
      }
    } finally {
      setLoading(false);
    }
  }, [hasOnlineSession, applyEconomy]);

  useEffect(() => {
    if (!hasOnlineSession) return;
    void loadLobby();
  }, [hasOnlineSession]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (subtab === 'leaderboard') void loadLeaderboard();
  }, [subtab, loadLeaderboard]);

  // Handle pending invite code from chat/URL
  useEffect(() => {
    if (!pendingRoomCode || !hasOnlineSession) return;
    const clean = sanitizeRaceRoomCode(pendingRoomCode);
    onClearPendingCode?.();
    if (!clean) return;
    setSubtab('race');
    setJoinCode(clean);
    void (async () => {
      const res = await joinRaceRoomRemote(clean);
      if (res.ok && res.room) {
        setRoom(res.room);
        applyEconomy(res.myEconomy);
        playSfx('click');
      } else if (res.error === 'wrong_password') {
        setPwPromptCode(clean);
      } else {
        notify(mapRaceError(res.error, isEn));
      }
    })();
  }, [pendingRoomCode, hasOnlineSession]); // eslint-disable-line react-hooks/exhaustive-deps

  // Tick-aligned non-overlapping room polling (~1.52s while racing/setup, 3s while waiting/finished)
  // Aiming slightly past the 1500ms server tick boundary eliminates wasted "0-step" polls without adding server load.
  useEffect(() => {
    if (!hasOnlineSession || !room) return;
    let cancelled = false;
    let timerId = 0;
    let lastTickSeen = room.tick;
    const baseMs = room.status === 'racing' || room.status === 'setup' ? 1520 : 3000;

    const scheduleNext = (delayMs: number) => {
      if (cancelled) return;
      timerId = window.setTimeout(() => void pollOnce(), Math.max(400, delayMs));
    };

    const pollOnce = async () => {
      if (cancelled) return;
      if (setupFlushActiveRef.current || controlFlushActiveRef.current) {
        scheduleNext(650);
        return;
      }
      const reqEpoch = mutationEpochRef.current;
      const startedAt = performance.now();
      const res = await fetchRaceRoom(room.code);
      if (cancelled) return;
      const rtt = performance.now() - startedAt;

      if (res.ok && res.room) {
        if (
          reqEpoch !== mutationEpochRef.current ||
          setupFlushActiveRef.current ||
          controlFlushActiveRef.current
        ) {
          scheduleNext(baseMs - rtt);
          return;
        }
        const sameTickInRace =
          room.status === 'racing' && res.room.status === 'racing' && res.room.tick === lastTickSeen;
        lastTickSeen = res.room.tick;
        setRoom(res.room);
        applyEconomy(res.myEconomy);
        scheduleNext(sameTickInRace ? 520 : baseMs - rtt);
      } else if (res.error === 'not_found') {
        setRoom(null);
        void loadLobby();
      } else {
        scheduleNext(baseMs);
      }
    };

    scheduleNext(baseMs);
    return () => {
      cancelled = true;
      window.clearTimeout(timerId);
    };
  }, [hasOnlineSession, room?.code, room?.status, applyEconomy, loadLobby]);

  // Sync smooth interpolation anchor whenever server race snapshot arrives
  useEffect(() => {
    if (!room) {
      animDistRef.current = {};
      animAnchorRef.current = null;
      setupQueuedPatchRef.current = null;
      controlQueuedPatchRef.current = null;
      setAnimDistBySlot({});
      return;
    }
    const prevAnchor = animAnchorRef.current;
    const isSameRace =
      Boolean(prevAnchor) && prevAnchor!.roomCode === room.code && room.status === 'racing';
    const isSameTick =
      Boolean(isSameRace) &&
      prevAnchor!.status === 'racing' &&
      prevAnchor!.tick === room.tick;

    const nextDist: Record<number, number> = {};
    for (const r of room.racers) {
      const prev = animDistRef.current[r.slot];
      if (
        !isSameRace ||
        r.finished ||
        r.pitRemainingTicks > 0 ||
        typeof prev !== 'number' ||
        Math.abs(r.totalDistanceM - prev) > 380
      ) {
        nextDist[r.slot] = r.totalDistanceM;
      } else {
        nextDist[r.slot] = prev;
      }
    }
    animDistRef.current = nextDist;
    animAnchorRef.current = {
      roomCode: room.code,
      tick: room.tick,
      // Keep original tick clock if only metadata (e.g. pit/pace button) changed without advancing tick
      snapshotAtMs: isSameTick && prevAnchor ? prevAnchor.snapshotAtMs : performance.now(),
      racers: room.racers,
      status: room.status,
    };
    if (!isSameRace) {
      setAnimDistBySlot(nextDist);
    }
  }, [room]);

  // Client-side 40ms (~25 FPS) continuous forward-only velocity interpolation (zero extra server requests)
  useEffect(() => {
    if (!room || room.status !== 'racing') return;
    let lastFrameMs = performance.now();
    const id = window.setInterval(() => {
      const anchor = animAnchorRef.current;
      if (!anchor || anchor.status !== 'racing') return;
      const now = performance.now();
      const frameDtSec = Math.min(0.12, Math.max(0.015, (now - lastFrameMs) / 1000));
      lastFrameMs = now;
      const elapsedSec = Math.min(2.8, Math.max(0, (now - anchor.snapshotAtMs) / 1000));
      const updated: Record<number, number> = {};
      for (const r of anchor.racers) {
        if (r.finished || r.pitRemainingTicks > 0) {
          updated[r.slot] = r.totalDistanceM;
          continue;
        }
        const speed = Math.max(52, r.lastSpeedMs || 105);
        const target = r.totalDistanceM + speed * elapsedSec;
        const cur = animDistRef.current[r.slot] ?? r.totalDistanceM;
        const err = target - cur;
        if (Math.abs(err) > 380) {
          updated[r.slot] = r.totalDistanceM;
        } else {
          // Forward-only proportional velocity blending: cars slow slightly if ahead of target, never freeze or reverse
          const blendVel =
            err >= 0
              ? speed + Math.min(speed * 0.6, err * 1.8)
              : Math.max(speed * 0.58, speed + err * 1.35);
          updated[r.slot] = cur + blendVel * frameDtSec;
        }
      }
      animDistRef.current = updated;
      setAnimDistBySlot(updated);
    }, 40);
    return () => window.clearInterval(id);
  }, [room?.code, room?.status]);

  // Lobby auto-refresh
  useEffect(() => {
    if (!hasOnlineSession || room || subtab !== 'race') return;
    const id = window.setInterval(() => {
      void fetchRaceRooms().then((r) => {
        if (r?.ok) setRooms(r.rooms);
      });
    }, 6000);
    return () => window.clearInterval(id);
  }, [hasOnlineSession, room, subtab]);

  const myMmr = economy?.mmr ?? state.stats.raceMmr ?? 1000;
  const myTitle = useMemo(() => getRaceRankTitle(myMmr), [myMmr]);
  const myUpgrades = economy?.upgrades ?? { aero: 0, cooling: 0, ers: 0, pitcrew: 0 };
  const unlockedCarIds = useMemo(
    () => getUnlockedRaceCarIds(economy?.highestCarId || state.carId),
    [economy?.highestCarId, state.carId]
  );

  const handleCreateRoom = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await createRaceRoomRemote({
        title: createTitle.trim(),
        trackId: createTrack,
        carClass: createClass,
        mode: createMode,
        fillBots: createFillBots,
        isPublic: createPublic,
        password: createPw.trim(),
      });
      if (res.ok && res.room) {
        setRoom(res.room);
        applyEconomy(res.myEconomy);
        setCreateOpen(false);
        setCreateTitle('');
        setCreatePw('');
        playSfx('trade');
      } else {
        notify(mapRaceError(res.error, isEn));
      }
    } finally {
      setBusy(false);
    }
  };

  const handleJoinRoom = async (code: string, pw = '') => {
    const clean = sanitizeRaceRoomCode(code);
    if (!clean || busy) return;
    setBusy(true);
    try {
      const res = await joinRaceRoomRemote(clean, pw);
      if (res.ok && res.room) {
        setRoom(res.room);
        applyEconomy(res.myEconomy);
        setPwPromptCode(null);
        setPwPromptInput('');
        setJoinCode('');
        playSfx('click');
      } else if (res.error === 'wrong_password' && !pw) {
        setPwPromptCode(clean);
      } else {
        notify(mapRaceError(res.error, isEn));
      }
    } finally {
      setBusy(false);
    }
  };

  const handleLeaveRoom = async () => {
    if (!room || busy) return;
    setBusy(true);
    try {
      const res = await leaveRaceRoomRemote(room.code);
      if (res.ok) {
        applyEconomy(res.myEconomy);
        setRoom(null);
        setLeaveConfirmOpen(false);
        void loadLobby();
      } else {
        notify(mapRaceError(res.error, isEn));
      }
    } finally {
      setBusy(false);
    }
  };

  const handleStartRoom = async () => {
    if (!room || busy) return;
    setBusy(true);
    try {
      const res = await startRaceRemote(room.code);
      if (res.ok && res.room) {
        setRoom(res.room);
        playSfx('trade');
      } else {
        notify(mapRaceError(res.error, isEn));
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSetupUpdate = async (patch: {
    carId?: string;
    startTire?: RaceTireCompound;
    perk?: RacePerkId;
    ready?: boolean;
  }) => {
    if (!room) return;
    const roomCode = room.code;
    mutationEpochRef.current += 1;
    playSfx('click');

    setRoom((prev) => {
      if (!prev || prev.code !== roomCode || !prev.me) return prev;
      const nextMe = { ...prev.me, ...patch };
      const nextRacers = prev.racers.map((r) => {
        if (r.isBot || r.slot !== prev.me?.slot) return r;
        return {
          ...r,
          carId: patch.carId ?? r.carId,
          carClass: patch.carId ? RACE_CAR_SPECS[patch.carId]?.carClass || r.carClass : r.carClass,
          startTire: patch.startTire ?? r.startTire,
          tireCompound: patch.startTire ?? r.tireCompound,
          perk: patch.perk ?? r.perk,
          ready: typeof patch.ready === 'boolean' ? patch.ready : r.ready,
        };
      });
      return { ...prev, me: nextMe, racers: nextRacers };
    });

    setupQueuedPatchRef.current = { ...(setupQueuedPatchRef.current || {}), ...patch };
    if (setupFlushActiveRef.current) return;

    setupFlushActiveRef.current = true;
    try {
      while (setupQueuedPatchRef.current) {
        const batch = setupQueuedPatchRef.current;
        setupQueuedPatchRef.current = null;
        const res = await setupRaceRemote({ code: roomCode, ...batch });
        if (res.ok && res.room) {
          if (!setupQueuedPatchRef.current) {
            setRoom(res.room);
          }
        } else {
          setupQueuedPatchRef.current = null;
          notify(mapRaceError(res.error, isEn));
        }
      }
    } finally {
      setupFlushActiveRef.current = false;
    }
  };

  const handleRaceControl = async (patch: {
    pace?: RacePaceMode;
    pitCompound?: RaceTireCompound | null;
    activateErs?: boolean;
  }) => {
    if (!room) return;
    const roomCode = room.code;
    mutationEpochRef.current += 1;
    playSfx(patch.activateErs ? 'trade' : 'click');

    setRoom((prev) => {
      if (!prev || prev.code !== roomCode || !prev.me) return prev;
      const canBoost =
        patch.activateErs === true &&
        prev.me.ersBoostTicks === 0 &&
        prev.me.ers >= 25 &&
        prev.me.pitRemainingTicks === 0;
      const nextErs = canBoost ? Number(Math.max(0, prev.me.ers - 25).toFixed(1)) : prev.me.ers;
      const nextBoostTicks = canBoost ? 3 : prev.me.ersBoostTicks;
      const nextMe = {
        ...prev.me,
        pace: patch.pace !== undefined ? patch.pace : prev.me.pace,
        pitQueuedCompound:
          patch.pitCompound !== undefined ? patch.pitCompound : prev.me.pitQueuedCompound,
        ers: nextErs,
        ersBoostTicks: nextBoostTicks,
      };
      const nextRacers = prev.racers.map((r) => {
        if (r.isBot || r.slot !== prev.me?.slot) return r;
        return {
          ...r,
          pace: nextMe.pace,
          pitQueuedCompound: nextMe.pitQueuedCompound,
          ers: nextErs,
          ersBoostTicks: nextBoostTicks,
        };
      });
      return { ...prev, me: nextMe, racers: nextRacers };
    });

    const prevQ = controlQueuedPatchRef.current || {};
    controlQueuedPatchRef.current = {
      ...prevQ,
      ...patch,
      activateErs: Boolean(prevQ.activateErs || patch.activateErs),
    };
    if (controlFlushActiveRef.current) return;

    controlFlushActiveRef.current = true;
    try {
      while (controlQueuedPatchRef.current) {
        const batch = controlQueuedPatchRef.current;
        controlQueuedPatchRef.current = null;
        const res = await controlRaceRemote({ code: roomCode, ...batch });
        if (res.ok && res.room) {
          applyEconomy(res.myEconomy);
          if (!controlQueuedPatchRef.current) {
            setRoom(res.room);
          }
        } else {
          controlQueuedPatchRef.current = null;
          if (res.error) notify(mapRaceError(res.error, isEn));
        }
      }
    } finally {
      controlFlushActiveRef.current = false;
    }
  };

  const handleBuyUpgrade = async (upgradeId: RaceUpgradeId) => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await buyRaceUpgradeRemote(upgradeId);
      if (res.ok && res.upgrades) {
        setEconomy((prev) =>
          prev
            ? {
                ...prev,
                upgrades: res.upgrades!,
                balance: typeof res.balance === 'number' ? res.balance : prev.balance,
                adminRevision: typeof res.adminRevision === 'number' ? res.adminRevision : prev.adminRevision,
              }
            : prev
        );
        if (typeof res.balance === 'number') {
          economyCallbackRef.current?.({
            balance: res.balance,
            adminRevision: res.adminRevision ?? (state.adminRevision || 0) + 1,
            mmr: myMmr,
            wins: economy?.wins ?? 0,
            podiums: economy?.podiums ?? 0,
            games: economy?.games ?? 0,
            upgrades: res.upgrades,
            rewardsToday: economy?.rewardsToday ?? 0,
            dailyRewardCap: economy?.dailyRewardCap ?? RACE_DAILY_REWARD_CAP,
            highestCarId: economy?.highestCarId || state.carId,
          });
        }
        playSfx('trade');
        notify(isEn ? 'Upgrade installed!' : 'Улучшение установлено!');
      } else {
        notify(mapRaceError(res.error, isEn));
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!room || !chatInput.trim()) return;
    const text = chatInput.trim();
    setChatInput('');
    const res = await sendRaceChatRemote(room.code, text);
    if (res.ok && res.room) setRoom(res.room);
  };

  if (!hasOnlineSession) {
    return (
      <div className="rounded-2xl bg-[#0c101b] border border-slate-800 p-4 text-center space-y-2">
        <WifiOff className="w-7 h-7 text-slate-400 mx-auto" />
        <div className="text-sm font-bold text-white">
          {isEn ? 'Server connection required' : 'Нужно подключение к серверу'}
        </div>
        <div className="text-xs text-slate-400">
          {isEn
            ? 'Grand Prix races, garage tuning, and the driver leaderboard work online.'
            : 'Гонки Гран-При, тюнинг гаража и рейтинг гонщиков работают при подключении к серверу.'}
        </div>
      </div>
    );
  }

  const activeTrack = room ? RACE_TRACKS[room.trackId] : RACE_TRACKS[createTrack];

  return (
    <div data-tour="race-lobby" className="space-y-3">
      {/* Compact Header & Subtab Switcher */}
      <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-base leading-none">🏎️</span>
              <h2 className="text-sm font-extrabold text-white truncate">
                {isEn ? 'Crypto Grand Prix' : 'Крипто Гран-При'}
              </h2>
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-400 font-mono-num">
              <span className="text-amber-300 font-bold">
                {myTitle.icon} {isEn ? myTitle.en : myTitle.ru}
              </span>
              <span aria-hidden="true">·</span>
              <span>{isEn ? `${myMmr} MMR` : `Рейтинг ${myMmr}`}</span>
              <span aria-hidden="true">·</span>
              <span>
                {isEn ? 'Payouts today' : 'Наград сегодня'}: {economy?.rewardsToday ?? 0}/
                {economy?.dailyRewardCap ?? RACE_DAILY_REWARD_CAP}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setRulesOpen(true)}
            className="min-h-[38px] min-w-[38px] px-2.5 rounded-xl bg-[#070a12] border border-slate-800 text-slate-300 hover:text-white flex items-center justify-center gap-1 text-xs font-bold shrink-0"
            title={isEn ? 'Race Rules' : 'Правила'}
          >
            <HelpCircle className="w-4 h-4" />
          </button>
        </div>

        {/* 3 Clean Subtabs */}
        <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#070a12] border border-slate-800/90">
          {(
            [
              { id: 'race', ru: room ? 'В заезде' : 'Заезды', en: room ? 'In Race' : 'Races' },
              { id: 'garage', ru: 'Гараж и Тюнинг', en: 'Garage & Tuning' },
              { id: 'leaderboard', ru: 'Рейтинг', en: 'Standings' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                playSfx('click');
                setSubtab(tab.id);
              }}
              className={`min-h-[38px] px-2 rounded-lg text-[11px] font-extrabold whitespace-nowrap truncate transition ${
                subtab === tab.id
                  ? 'bg-emerald-500/20 border border-emerald-400/50 text-emerald-200'
                  : 'text-slate-400 hover:text-white border border-transparent'
              }`}
            >
              {isEn ? tab.en : tab.ru}
            </button>
          ))}
        </div>
      </div>

      {/* ========================= SUBTAB: RACE / ROOM ========================= */}
      {subtab === 'race' && !room && (
        <div className="space-y-2.5">
          {/* Action bar: Create + Join by code */}
          <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setCreateOpen((v) => !v)}
                className="min-h-[42px] px-3.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/55 text-emerald-100 text-xs font-extrabold flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                <span>{isEn ? 'Create Grand Prix' : 'Создать заезд'}</span>
              </button>
              <button
                type="button"
                onClick={() => void loadLobby()}
                disabled={loading}
                className="min-h-[42px] px-3 rounded-xl bg-[#070a12] border border-slate-800 text-slate-300 hover:text-white text-xs font-bold flex items-center gap-1.5"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span>{isEn ? 'Refresh' : 'Обновить'}</span>
              </button>
            </div>

            <div className="flex gap-1.5">
              <input
                type="text"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                placeholder={isEn ? 'Room code (e.g. A7K9P2)' : 'Код комнаты (напр. A7K9P2)'}
                maxLength={8}
                className="flex-1 min-w-0 min-h-[40px] px-3 rounded-xl bg-[#070a12] border border-slate-800 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-400/60"
              />
              <button
                type="button"
                onClick={() => void handleJoinRoom(joinCode)}
                disabled={!joinCode.trim() || busy}
                className="min-h-[40px] px-3.5 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/50 text-sky-100 text-xs font-extrabold disabled:opacity-45"
              >
                {isEn ? 'Join' : 'Войти'}
              </button>
            </div>

            {createOpen && (
              <div
                onClick={(e) => e.target === e.currentTarget && setCreateOpen(false)}
                className="fixed inset-0 z-[75] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
                role="dialog"
                aria-modal="true"
              >
                <div className="w-full sm:max-w-md max-h-[88vh] rounded-t-3xl sm:rounded-2xl bg-[#0c101b] border border-emerald-500/45 flex flex-col overflow-hidden shadow-2xl unlock-enter">
                  <div className="sm:hidden pt-2 pb-0.5 bg-[#070a12] flex justify-center">
                    <span className="w-10 h-1 rounded-full bg-slate-600/70" />
                  </div>
                  <div className="px-4 py-3.5 bg-[#070a12] border-b border-slate-800/90 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-400/35 flex items-center justify-center text-lg shrink-0">
                        🏎️
                      </div>
                      <div className="min-w-0">
                        <div className="font-extrabold text-sm text-white leading-tight truncate">
                          {isEn ? 'Create Grand Prix' : 'Новый заезд · Гран-При'}
                        </div>
                        <div className="text-[11px] text-slate-400 truncate">
                          {isEn ? 'Choose track, car class and format' : 'Выбери трассу, класс авто и формат'}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setCreateOpen(false)}
                      aria-label={isEn ? 'Close' : 'Закрыть'}
                      className="w-9 h-9 rounded-xl bg-slate-800/90 hover:bg-slate-700 text-slate-300 flex items-center justify-center shrink-0 transition"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="p-4 space-y-4 overflow-y-auto custom-scroll">
                    {/* Title */}
                    <div className="rounded-2xl bg-[#070a12] border border-slate-800/90 p-3.5 space-y-2">
                      <label className="block text-[11px] font-bold uppercase tracking-wide text-slate-400">
                        {isEn ? 'Race title (optional)' : 'Название заезда'}
                      </label>
                      <input
                        type="text"
                        value={createTitle}
                        onChange={(e) => setCreateTitle(e.target.value)}
                        maxLength={36}
                        placeholder={isEn ? 'Midnight Sprint' : 'Ночной спринт'}
                        className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#0c101b] border border-slate-700/90 focus:border-emerald-400 outline-none text-xs font-semibold text-white placeholder:text-slate-500 transition"
                      />
                    </div>

                    {/* Circuit */}
                    <div className="rounded-2xl bg-[#070a12] border border-slate-800/90 p-3.5 space-y-2.5">
                      <div className="text-[11px] font-bold uppercase tracking-wide text-slate-400">
                        {isEn ? 'Circuit' : 'Трасса'}
                      </div>
                      <div className="grid grid-cols-1 gap-2">
                        {(Object.values(RACE_TRACKS) as Array<(typeof RACE_TRACKS)[RaceTrackId]>).map((tr) => (
                          <button
                            key={tr.id}
                            type="button"
                            onClick={() => setCreateTrack(tr.id)}
                            className={`min-h-[48px] px-3.5 py-2.5 rounded-xl border flex items-center justify-between gap-2 text-left transition active:scale-[0.98] ${
                              createTrack === tr.id
                                ? 'bg-emerald-500/18 border-emerald-400/60 text-white'
                                : 'bg-[#0c101b] border-slate-800 text-slate-300 hover:border-slate-700'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-extrabold truncate">
                                {isEn ? tr.enName : tr.ruName}
                              </div>
                              <div className="text-[11px] text-slate-400 font-mono-num">
                                {tr.totalLaps} {isEn ? 'laps' : 'кругов'} · {isEn ? 'Rain' : 'Дождь'} {tr.baseRainChance}%
                              </div>
                            </div>
                            {createTrack === tr.id && (
                              <Check className="w-4 h-4 text-emerald-300 shrink-0" />
                            )}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Format */}
                    <div className="rounded-2xl bg-[#070a12] border border-slate-800/90 p-3.5 space-y-2.5">
                      <div className="text-[11px] font-bold uppercase tracking-wide text-slate-400">
                        {isEn ? 'Format' : 'Формат'}
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setCreateMode('ranked')}
                          className={`min-h-[54px] px-3 py-2 rounded-xl border text-left transition active:scale-[0.98] ${
                            createMode === 'ranked'
                              ? 'bg-amber-500/18 border-amber-400/60 text-amber-100'
                              : 'bg-[#0c101b] border-slate-800 text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          <div className="text-xs font-extrabold">
                            {isEn ? `Ranked $${RACE_ENTRY_FEE_USD}` : `Рейтинг $${RACE_ENTRY_FEE_USD}`}
                          </div>
                          <div className="text-[10px] opacity-80 font-mono-num">
                            {isEn
                              ? `Prizes $${RACE_PRIZES_USD[0]}/$${RACE_PRIZES_USD[1]}/$${RACE_PRIZES_USD[2]}`
                              : `Призы $${RACE_PRIZES_USD[0]}/$${RACE_PRIZES_USD[1]}/$${RACE_PRIZES_USD[2]}`}
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => setCreateMode('practice')}
                          className={`min-h-[54px] px-3 py-2 rounded-xl border text-left transition active:scale-[0.98] ${
                            createMode === 'practice'
                              ? 'bg-sky-500/18 border-sky-400/60 text-sky-100'
                              : 'bg-[#0c101b] border-slate-800 text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          <div className="text-xs font-extrabold">
                            {isEn ? 'Practice $0' : 'Тренировка $0'}
                          </div>
                          <div className="text-[10px] opacity-80">
                            {isEn ? 'Free test & AI bots' : 'Тест тачек без риска'}
                          </div>
                        </button>
                      </div>
                    </div>

                    {/* Car Class visual grid */}
                    <div className="rounded-2xl bg-[#070a12] border border-slate-800/90 p-3.5 space-y-2.5">
                      <div className="text-[11px] font-bold uppercase tracking-wide text-slate-400">
                        {isEn ? 'Car Class' : 'Класс авто'}
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        {(
                          [
                            { id: 'all', ru: 'Все + BoP', en: 'All + BoP', subRu: 'Автобаланс', subEn: 'Balanced' },
                            { id: 'D', ru: 'Класс D', en: 'Class D', subRu: 'Улица', subEn: 'Street' },
                            { id: 'B', ru: 'Класс B', en: 'Class B', subRu: 'Тюнинг', subEn: 'Tuner' },
                            { id: 'S', ru: 'Класс S', en: 'Class S', subRu: 'Суперкар', subEn: 'Supercar' },
                          ] as const
                        ).map((cls) => (
                          <button
                            key={cls.id}
                            type="button"
                            onClick={() => setCreateClass(cls.id)}
                            className={`min-h-[48px] px-3 py-2 rounded-xl border text-left transition active:scale-[0.98] ${
                              createClass === cls.id
                                ? 'bg-indigo-500/20 border-indigo-400/60 text-indigo-100'
                                : 'bg-[#0c101b] border-slate-800 text-slate-400 hover:text-slate-200'
                            }`}
                          >
                            <div className="text-xs font-extrabold">{isEn ? cls.en : cls.ru}</div>
                            <div className="text-[10px] opacity-75">{isEn ? cls.subEn : cls.subRu}</div>
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Toggles */}
                    <div className="space-y-2">
                      <button
                        type="button"
                        role="switch"
                        aria-checked={createFillBots}
                        onClick={() => setCreateFillBots((v) => !v)}
                        className="w-full flex items-center justify-between gap-3 rounded-2xl bg-[#070a12] border border-slate-800/90 hover:border-slate-700 px-3.5 py-3 text-left transition"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-white">
                            {isEn ? 'Fill empty slots with AI bots' : 'Добить пустые места ботами'}
                          </div>
                          <div className="text-[11px] text-slate-400">
                            {isEn ? 'Auto-fill starting grid up to 4 cars' : 'Автоматически до 4 машин на старте'}
                          </div>
                        </div>
                        <span
                          className={`w-11 h-6 rounded-full p-0.5 flex items-center transition-colors shrink-0 ${
                            createFillBots ? 'bg-emerald-500 justify-end' : 'bg-slate-700 justify-start'
                          }`}
                        >
                          <span className="w-5 h-5 rounded-full bg-white shadow" />
                        </span>
                      </button>

                      <button
                        type="button"
                        role="switch"
                        aria-checked={createPublic}
                        onClick={() => setCreatePublic((v) => !v)}
                        className="w-full flex items-center justify-between gap-3 rounded-2xl bg-[#070a12] border border-slate-800/90 hover:border-slate-700 px-3.5 py-3 text-left transition"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-white">
                            {isEn ? 'Public starting grid' : 'Открытая комната'}
                          </div>
                          <div className="text-[11px] text-slate-400">
                            {createPublic
                              ? isEn
                                ? 'Anyone in lobby can join'
                                : 'Видна всем в списке заездов'
                              : isEn
                                ? 'Private — join by code only'
                                : 'Приватная — вход только по коду'}
                          </div>
                        </div>
                        <span
                          className={`w-11 h-6 rounded-full p-0.5 flex items-center transition-colors shrink-0 ${
                            createPublic ? 'bg-emerald-500 justify-end' : 'bg-slate-700 justify-start'
                          }`}
                        >
                          <span className="w-5 h-5 rounded-full bg-white shadow" />
                        </span>
                      </button>

                      {!createPublic && (
                        <input
                          type="text"
                          value={createPw}
                          onChange={(e) => setCreatePw(e.target.value)}
                          maxLength={24}
                          placeholder={isEn ? 'Password (optional)' : 'Пароль комнаты (необязательно)'}
                          className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#070a12] border border-slate-700/90 focus:border-emerald-400 outline-none text-xs text-white placeholder:text-slate-500"
                        />
                      )}
                    </div>
                  </div>

                  <div className="px-4 py-3 bg-[#070a12] border-t border-slate-800 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setCreateOpen(false)}
                      className="min-h-[44px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 text-xs font-bold transition"
                    >
                      {isEn ? 'Cancel' : 'Отмена'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleCreateRoom()}
                      disabled={busy}
                      className="flex-1 min-h-[44px] px-4 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 disabled:from-slate-800 disabled:to-slate-800 disabled:text-slate-500 text-slate-950 text-xs font-extrabold transition active:scale-[0.98]"
                    >
                      {isEn ? 'Launch Grid' : 'Создать заезд'}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Open Races List */}
          <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3 space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-extrabold text-white">
                {isEn ? 'Open Starting Grids' : 'Открытые заезды'}
              </h3>
              <span className="text-[11px] text-slate-400 font-mono-num">{rooms.length}</span>
            </div>

            {rooms.length === 0 ? (
              <div className="py-5 text-center text-xs text-slate-400">
                {isEn
                  ? 'No active grids yet. Create a Ranked or Practice race above!'
                  : 'Пока нет открытых заездов. Создайте свой заезд сверху или позовите игроков в чат!'}
              </div>
            ) : (
              <div className="space-y-1.5">
                {rooms.map((rm) => {
                  const tr = RACE_TRACKS[rm.trackId] || RACE_TRACKS.avenue;
                  return (
                    <div
                      key={rm.code}
                      className="p-2.5 rounded-xl bg-[#070a12] border border-slate-800/90 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-extrabold text-white truncate">{rm.title}</span>
                          {rm.hasPassword && <Lock className="w-3 h-3 text-amber-300 shrink-0" />}
                        </div>
                        <div className="text-[11px] text-slate-400 font-mono-num mt-0.5 flex flex-wrap gap-x-2">
                          <span>{isEn ? tr.enName : tr.ruName}</span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {rm.mode === 'ranked'
                              ? isEn
                                ? `Ranked · $${rm.entryFeeUsd}`
                                : `Рейтинг · $${rm.entryFeeUsd}`
                              : isEn
                                ? 'Practice $0'
                                : 'Тренировка $0'}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {rm.humanCount}/{rm.maxPlayers} {isEn ? 'racers' : 'гонщиков'}
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={busy || (rm.status !== 'waiting' && !rm.isJoined)}
                        onClick={() => void handleJoinRoom(rm.code)}
                        className="min-h-[38px] px-3 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/50 text-emerald-100 text-xs font-extrabold shrink-0 disabled:opacity-45"
                      >
                        {rm.isJoined ? (isEn ? 'Enter' : 'Открыть') : isEn ? 'Join' : 'Войти'}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ========================= INSIDE ACTIVE RACE ROOM ========================= */}
      {subtab === 'race' && room && (
        <div className="space-y-2.5">
          {/* Room Header */}
          <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-extrabold text-white truncate">{room.title}</span>
                  <span className="text-[11px] font-mono-num text-emerald-300 font-bold">#{room.code}</span>
                </div>
                <div className="text-[11px] text-slate-400 font-mono-num mt-0.5">
                  {isEn ? activeTrack.enName : activeTrack.ruName} · {activeTrack.totalLaps}{' '}
                  {isEn ? 'laps' : 'кругов'} ·{' '}
                  {room.mode === 'ranked'
                    ? isEn
                      ? `Ranked ($${room.entryFeeUsd})`
                      : `Рейтинг ($${room.entryFeeUsd})`
                    : isEn
                      ? 'Practice ($0)'
                      : 'Тренировка ($0)'}
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  room.status === 'racing' ? setLeaveConfirmOpen(true) : void handleLeaveRoom()
                }
                className="min-h-[38px] px-2.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/40 text-rose-200 text-xs font-bold flex items-center gap-1 shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>{isEn ? 'Leave' : 'Выйти'}</span>
              </button>
            </div>

            {/* Invites in Waiting phase */}
            {room.status === 'waiting' && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(room.code);
                    setCopiedCode(true);
                    setTimeout(() => setCopiedCode(false), 1800);
                  }}
                  className="min-h-[36px] px-2.5 rounded-lg bg-[#070a12] border border-slate-800 text-[11px] font-bold text-slate-200 flex items-center gap-1"
                >
                  {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{room.code}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onPostChatInvite(
                      'global',
                      `🏎️ Гонка «${room.title}» (${isEn ? activeTrack.enName : activeTrack.ruName})! Код: ${room.code}`
                    );
                    notify(isEn ? 'Invite sent to global chat' : 'Приглашение отправлено в чат');
                  }}
                  className="min-h-[36px] px-2.5 rounded-lg bg-sky-500/15 border border-sky-400/40 text-[11px] font-bold text-sky-200 flex items-center gap-1"
                >
                  <Megaphone className="w-3.5 h-3.5" />
                  <span>{isEn ? 'Global Chat' : 'В общий чат'}</span>
                </button>
                {hasClan && (
                  <button
                    type="button"
                    onClick={() => {
                      onPostChatInvite('clan', `🏎️ Клан-заезд «${room.title}»! Код: ${room.code}`);
                      notify(isEn ? 'Invite sent to clan chat' : 'Отправлено в клан');
                    }}
                    className="min-h-[36px] px-2.5 rounded-lg bg-indigo-500/15 border border-indigo-400/40 text-[11px] font-bold text-indigo-200 flex items-center gap-1"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    <span>{isEn ? 'Clan' : 'В клан'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() =>
                    onShareInvite(`🏎️ Залетай в Крипто Гран-При! Комната ${room.code}`)
                  }
                  className="min-h-[36px] px-2.5 rounded-lg bg-[#070a12] border border-slate-800 text-[11px] font-bold text-slate-300 flex items-center gap-1"
                >
                  <Share2 className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>

          {/* WAITING GRID */}
          {room.status === 'waiting' && (
            <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-extrabold text-white">
                  {isEn ? 'Starting Grid (2–4 Drivers)' : 'Стартовая решётка (2–4 гонщика)'}
                </h3>
                <span className="text-[11px] font-mono-num text-slate-400">
                  {room.racers.filter((r) => !r.isBot).length}/{room.maxPlayers}
                  {room.fillBots ? (isEn ? ' + AI fill' : ' + боты') : ''}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {[0, 1, 2, 3].map((slot) => {
                  const r = room.racers.find((x) => x.slot === slot);
                  const carSpec = r ? RACE_CAR_SPECS[r.carId] : null;
                  return (
                    <div
                      key={slot}
                      className="p-2.5 rounded-xl bg-[#070a12] border border-slate-800/90 flex items-center gap-2.5"
                    >
                      <div
                        className="w-2 h-8 rounded-full shrink-0"
                        style={{ backgroundColor: r ? SLOT_COLORS[slot] : '#1e293b' }}
                      />
                      {r ? (
                        <>
                          <AvatarDisplay avatar={r.avatar} sizeClass="w-8 h-8 rounded-full shrink-0" emojiClassName="text-base" />
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-extrabold text-white truncate">{r.nick}</div>
                            <div className="text-[11px] text-slate-400 truncate">
                              {carSpec ? (isEn ? carSpec.enName : carSpec.ruName) : r.carId}
                            </div>
                          </div>
                        </>
                      ) : (
                        <div className="text-xs text-slate-500">
                          {room.fillBots
                            ? isEn
                              ? `Slot ${slot + 1} (AI Bot if empty)`
                              : `Место ${slot + 1} (заменит AI-бот)`
                            : isEn
                              ? `Waiting for driver #${slot + 1}...`
                              : `Ожидание игрока #${slot + 1}...`}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {room.me?.isHost ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleStartRoom()}
                  className="w-full min-h-[44px] rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  <Flag className="w-4 h-4" />
                  <span>{isEn ? 'Open Pre-Race Briefing' : 'Начать брифинг и выбор машин'}</span>
                </button>
              ) : (
                <div className="text-center text-xs text-slate-400 py-1">
                  {isEn ? 'Waiting for host to start the briefing...' : 'Ждём, пока хост запустит брифинг...'}
                </div>
              )}
            </div>
          )}

          {/* SETUP / BRIEFING PHASE */}
          {room.status === 'setup' && room.me && (
            <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-extrabold text-white">
                  {isEn ? 'Pre-Race Setup' : 'Настройка перед стартом'}
                </h3>
                <span className="text-xs font-mono-num font-extrabold text-amber-300">
                  {room.secLeft} {isEn ? 'sec' : 'сек'}
                </span>
              </div>

              {/* Weather forecast */}
              <div className="p-2.5 rounded-xl bg-[#070a12] border border-slate-800/90">
                <div className="text-[11px] font-bold text-slate-400 mb-1.5">
                  {isEn ? 'Weather Forecast Radar' : 'Прогноз погоды по кругам'}
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {room.forecast.map((w, idx) => (
                    <div key={idx} className="text-center p-1.5 rounded-lg bg-[#0c101b] border border-slate-800/70">
                      <div className="text-[10px] text-slate-400 font-mono-num">
                        {isEn ? `Laps ${w.fromLap}–${w.toLap}` : `Круги ${w.fromLap}–${w.toLap}`}
                      </div>
                      <div className="text-xs font-bold text-white flex items-center justify-center gap-1 mt-0.5">
                        {w.weather === 'rain' ? (
                          <CloudRain className="w-3.5 h-3.5 text-sky-400" />
                        ) : w.weather === 'cloudy' ? (
                          <Snowflake className="w-3.5 h-3.5 text-slate-300" />
                        ) : (
                          <Sun className="w-3.5 h-3.5 text-amber-300" />
                        )}
                        <span className="font-mono-num text-[11px]">{w.rainChancePct}%</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Car Selector from Player's Garage */}
              <div className="space-y-1.5">
                <div className="text-[11px] font-bold text-slate-400">
                  {isEn ? 'Select Car from Your Garage' : 'Выберите машину из вашего гаража'}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  {RACE_CAR_ORDER.filter((cid) => isCarAllowedInClass(cid, room.carClass)).map((cid) => {
                    const spec = RACE_CAR_SPECS[cid];
                    const owned = unlockedCarIds.includes(cid) || (room.carClass !== 'all' && cid === room.me?.carId);
                    const selected = room.me?.carId === cid;
                    return (
                      <button
                        key={cid}
                        type="button"
                        disabled={!owned}
                        onClick={() => void handleSetupUpdate({ carId: cid })}
                        className={`p-2 rounded-xl border text-left transition flex flex-col gap-1 ${
                          selected
                            ? 'bg-emerald-500/15 border-emerald-400 text-white'
                            : owned
                              ? 'bg-[#070a12] border-slate-800 text-slate-300 hover:border-slate-600'
                              : 'bg-[#070a12] border-slate-900 text-slate-600 opacity-50'
                        }`}
                      >
                        <div className="h-10 flex items-center justify-center relative">
                          <VehicleCardIcon carId={cid} className="w-full h-full max-w-[90px]" />
                          {!owned && <Lock className="w-3.5 h-3.5 absolute top-0 right-0 text-slate-500" />}
                        </div>
                        <div className="text-[11px] font-extrabold truncate">
                          {isEn ? spec.enName : spec.ruName}
                        </div>
                        <div className="text-[10px] text-slate-400 font-mono-num">
                          ⚡{spec.topSpeed} · 🛞{spec.tireSave} · 🌧️{spec.wetGrip}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Start Tires */}
              <div className="space-y-1">
                <div className="text-[11px] font-bold text-slate-400">
                  {isEn ? 'Starting Tyres' : 'Стартовая резина'}
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {(['soft', 'medium', 'hard', 'wet'] as RaceTireCompound[]).map((comp) => {
                    const m = TIRE_META[comp];
                    const active = room.me?.startTire === comp;
                    return (
                      <button
                        key={comp}
                        type="button"
                        onClick={() => void handleSetupUpdate({ startTire: comp })}
                        className={`min-h-[40px] rounded-xl border text-xs font-extrabold transition ${
                          active ? `${m.bg} ${m.color}` : 'bg-[#070a12] border-slate-800 text-slate-400'
                        }`}
                      >
                        {isEn ? m.en : m.ru}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Strategy Perk */}
              <div className="space-y-1">
                <div className="text-[11px] font-bold text-slate-400">
                  {isEn ? 'Pit-Wall Strategy Card' : 'Карта тактики (бонус бесплатно)'}
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {(Object.values(RACE_PERKS) as Array<(typeof RACE_PERKS)[RacePerkId]>).map((pk) => {
                    const active = room.me?.perk === pk.id;
                    return (
                      <button
                        key={pk.id}
                        type="button"
                        onClick={() => void handleSetupUpdate({ perk: pk.id })}
                        className={`p-2 rounded-xl border text-left transition ${
                          active
                            ? 'bg-sky-500/15 border-sky-400/60 text-white'
                            : 'bg-[#070a12] border-slate-800 text-slate-300'
                        }`}
                      >
                        <div className="text-[11px] font-extrabold">
                          {pk.icon} {isEn ? pk.enName : pk.ruName}
                        </div>
                        <div className="text-[10px] text-slate-400 mt-0.5 leading-snug">
                          {isEn ? pk.enDesc : pk.ruDesc}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => void handleSetupUpdate({ ready: !room.me?.ready })}
                  className={`flex-1 min-h-[44px] rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition ${
                    room.me.ready
                      ? 'bg-emerald-500/25 border border-emerald-400 text-emerald-100'
                      : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                  }`}
                >
                  <Check className="w-4 h-4" />
                  <span>
                    {room.me.ready
                      ? isEn
                        ? 'Ready! Waiting...'
                        : 'Готов! Ждём остальных...'
                      : isEn
                        ? 'Ready to Race'
                        : 'Готов к старту'}
                  </span>
                </button>
                {room.me.isHost && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleStartRoom()}
                    className="min-h-[44px] px-3.5 rounded-xl bg-amber-500/20 border border-amber-400/50 text-amber-100 text-xs font-extrabold shrink-0"
                  >
                    {isEn ? 'Start Now' : 'Старт сейчас'}
                  </button>
                )}
              </div>
            </div>
          )}

          {/* LIVE RACING & FINISHED COCKPIT (Track + Controls together on 1 screen) */}
          {(room.status === 'racing' || room.status === 'finished') && (() => {
            const myRacer = room.me
              ? room.racers.find((x) => !x.isBot && x.slot === room.me?.slot) || null
              : null;
            const myTireMeta = myRacer ? TIRE_META[myRacer.tireCompound] || TIRE_META.medium : null;
            const myTempMeta = myRacer ? getTempMeta(myRacer.tireTemp, isEn) : null;

            return (
            <div className="space-y-2.5">
              {/* Unified Cockpit: Track Header + Live 2D Circuit + Pit-Wall Controls */}
              <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-2.5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-1.5 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-extrabold text-white font-mono-num">
                      {room.status === 'finished'
                        ? isEn
                          ? 'CHECKERED FLAG'
                          : 'ФИНИШ ГРАН-ПРИ'
                        : `${isEn ? 'LAP' : 'КРУГ'} ${Math.min(
                            activeTrack.totalLaps,
                            Math.max(1, ...room.racers.map((r) => r.lap + 1))
                          )}/${activeTrack.totalLaps}`}
                    </span>
                    {myRacer && myTireMeta && myTempMeta && (
                      <span className="px-2 py-0.5 rounded-lg bg-[#070a12] border border-slate-800 text-[11px] font-mono-num flex items-center gap-1.5">
                        <span className="font-extrabold text-emerald-300">
                          {isEn ? `P${myRacer.position}` : `${myRacer.position} место`}
                        </span>
                        <span className={`font-bold ${myTireMeta.color}`}>
                          {isEn ? myTireMeta.enShort : myTireMeta.ruShort} {Math.round(myRacer.tireWear)}%
                        </span>
                        <span className={myTempMeta.cls}>{Math.round(myRacer.tireTemp)}°</span>
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 text-[11px] font-bold">
                    {room.weather === 'rain' ? (
                      <span className="text-sky-300 flex items-center gap-1">
                        <CloudRain className="w-3.5 h-3.5" />
                        {isEn ? 'Wet Track' : 'Дождь'}
                      </span>
                    ) : room.weather === 'cloudy' ? (
                      <span className="text-slate-300 flex items-center gap-1">
                        <Snowflake className="w-3.5 h-3.5" />
                        {isEn ? 'Overcast' : 'Пасмурно'}
                      </span>
                    ) : (
                      <span className="text-amber-300 flex items-center gap-1">
                        <Sun className="w-3.5 h-3.5" />
                        {isEn ? 'Dry Track' : 'Сухо'}
                      </span>
                    )}
                  </div>
                </div>

                {/* Live 2D SVG Track Map (smooth 60ms path interpolation) */}
                <div className="relative rounded-xl bg-[#070a12] border border-slate-800/80 overflow-hidden">
                  <svg viewBox="0 0 320 150" className="w-full h-[126px] sm:h-[154px]">
                    {/* Track Outer Shoulder */}
                    <polygon
                      points={activeTrack.svgPoints.map((p) => `${p[0]},${p[1]}`).join(' ')}
                      fill="none"
                      stroke="#1e293b"
                      strokeWidth="16"
                      strokeLinejoin="round"
                    />
                    {/* Asphalt */}
                    <polygon
                      points={activeTrack.svgPoints.map((p) => `${p[0]},${p[1]}`).join(' ')}
                      fill="none"
                      stroke={room.weather === 'rain' ? '#0f2537' : '#334155'}
                      strokeWidth="10"
                      strokeLinejoin="round"
                    />
                    {/* Racing Centerline */}
                    <polygon
                      points={activeTrack.svgPoints.map((p) => `${p[0]},${p[1]}`).join(' ')}
                      fill="none"
                      stroke="rgba(255,255,255,0.16)"
                      strokeWidth="1"
                      strokeDasharray="4 4"
                      strokeLinejoin="round"
                    />
                    {/* Start / Finish Marker */}
                    <line
                      x1={activeTrack.svgPoints[0][0]}
                      y1={activeTrack.svgPoints[0][1] - 8}
                      x2={activeTrack.svgPoints[0][0]}
                      y2={activeTrack.svgPoints[0][1] + 8}
                      stroke="#f8fafc"
                      strokeWidth="2.5"
                    />
                    {/* Racer Dots */}
                    {room.racers.map((r) => {
                      const totalM =
                        room.status === 'racing'
                          ? (animDistBySlot[r.slot] ?? r.totalDistanceM)
                          : r.totalDistanceM;
                      const lapDist =
                        r.finished
                          ? activeTrack.lapLengthM
                          : r.pitRemainingTicks > 0
                            ? r.lapDistanceM
                            : totalM % activeTrack.lapLengthM;
                      const pct = Math.max(0, Math.min(0.999, lapDist / activeTrack.lapLengthM));
                      const pt = interpolateTrackPoint(activeTrack.svgPoints, pct);
                      const isMe = room.me && r.slot === room.me.slot;
                      const col = SLOT_COLORS[r.slot % SLOT_COLORS.length];
                      return (
                        <g
                          key={r.slot}
                          style={{
                            transform: `translate(${pt.x.toFixed(2)}px, ${pt.y.toFixed(2)}px)`,
                          }}
                        >
                          {r.ersBoostTicks > 0 && (
                            <circle r="12" fill="none" stroke="#f59e0b" strokeWidth="1.6" opacity="0.85" />
                          )}
                          {isMe && (
                            <circle r="10" fill="none" stroke="#ffffff" strokeWidth="1.5" opacity="0.75" />
                          )}
                          <circle r="6.5" fill={col} stroke="#070a12" strokeWidth="1.8" />
                          <text
                            y="3"
                            textAnchor="middle"
                            fontSize="7.5"
                            fontWeight="800"
                            fill="#070a12"
                          >
                            {r.position}
                          </text>
                        </g>
                      );
                    })}
                  </svg>
                </div>

                {/* Pit-Wall Controls RIGHT BELOW Track Map so map & controls fit 1 screen! */}
                {room.status === 'racing' && room.me && (
                  <div className="space-y-2 pt-0.5">
                    <div className="grid grid-cols-3 gap-1.5">
                      {(
                        [
                          { id: 'conserve', ru: 'Беречь', en: 'Conserve', icon: Snowflake },
                          { id: 'balanced', ru: 'Баланс', en: 'Balanced', icon: Gauge },
                          { id: 'push', ru: 'Атака', en: 'Push', icon: Flame },
                        ] as const
                      ).map((pm) => {
                        const Icon = pm.icon;
                        const active = room.me?.pace === pm.id;
                        return (
                          <button
                            key={pm.id}
                            type="button"
                            onClick={() => void handleRaceControl({ pace: pm.id })}
                            className={`min-h-[42px] px-2 rounded-xl border text-xs font-extrabold flex items-center justify-center gap-1 transition ${
                              active
                                ? pm.id === 'push'
                                  ? 'bg-rose-500/20 border-rose-400 text-rose-100'
                                  : pm.id === 'conserve'
                                    ? 'bg-sky-500/20 border-sky-400 text-sky-100'
                                    : 'bg-emerald-500/20 border-emerald-400 text-emerald-100'
                                : 'bg-[#070a12] border-slate-800 text-slate-300'
                            }`}
                          >
                            <Icon className="w-3.5 h-3.5 shrink-0" />
                            <span>{isEn ? pm.en : pm.ru}</span>
                          </button>
                        );
                      })}
                    </div>

                    {/* ERS Boost + Pit-Stop Tires */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        disabled={
                          room.me.ersBoostTicks > 0 ||
                          room.me.ers < 25 ||
                          room.me.pitRemainingTicks > 0
                        }
                        onClick={() => void handleRaceControl({ activateErs: true })}
                        className={`min-h-[42px] px-3 rounded-xl border text-xs font-extrabold flex items-center justify-between transition ${
                          room.me.ersBoostTicks > 0
                            ? 'bg-amber-500/25 border-amber-400 text-amber-100'
                            : room.me.ers >= 25
                              ? 'bg-amber-500 hover:bg-amber-400 border-amber-400 text-slate-950'
                              : 'bg-[#070a12] border-slate-800 text-slate-500'
                        }`}
                      >
                        <span className="flex items-center gap-1.5">
                          <Zap className="w-4 h-4" />
                          <span>
                            {room.me.ersBoostTicks > 0
                              ? isEn
                                ? 'ERS BOOSTING'
                                : 'УСКОРЕНИЕ АКТИВНО'
                              : isEn
                                ? 'Deploy ERS (-25%)'
                                : 'Ускорение (-25%)'}
                          </span>
                        </span>
                        <span className="font-mono-num">{Math.round(room.me.ers)}%</span>
                      </button>

                      <div className="flex items-center gap-1">
                        <span className="text-[11px] font-bold text-slate-400 shrink-0 mr-0.5 flex items-center gap-1">
                          <Wrench className="w-3.5 h-3.5" />
                          <span>{isEn ? 'Pit:' : 'Пит-стоп:'}</span>
                        </span>
                        {(['soft', 'medium', 'hard', 'wet'] as RaceTireCompound[]).map((c) => {
                          const queued = room.me?.pitQueuedCompound === c;
                          const tm = TIRE_META[c];
                          return (
                            <button
                              key={c}
                              type="button"
                              onClick={() =>
                                void handleRaceControl({ pitCompound: queued ? null : c })
                              }
                              className={`flex-1 min-h-[42px] px-1 rounded-xl border text-[10.5px] sm:text-[11px] font-extrabold whitespace-nowrap transition ${
                                queued
                                  ? `${tm.bg} ${tm.color} ring-1 ring-white/40`
                                  : 'bg-[#070a12] border-slate-800 text-slate-300 hover:border-slate-600'
                              }`}
                            >
                              {isEn ? tm.enShort : tm.ruShort}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}

                {/* Next Weather Window Hint */}
                {room.status === 'racing' && (
                  <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] text-slate-400 pt-0.5">
                    <span>
                      {isEn ? 'Forecast (laps)' : 'Прогноз (по кругам)'}:{' '}
                      {room.forecast
                        .map((w) => `${w.fromLap}–${w.toLap}: ${w.rainChancePct}%🌧️`)
                        .join(' · ')}
                    </span>
                    {room.me?.pitQueuedCompound && (
                      <span className="text-amber-300 font-bold">
                        {isEn
                          ? `Pit queued: ${TIRE_META[room.me.pitQueuedCompound].en}`
                          : `Пит-стоп в конце круга: ${TIRE_META[room.me.pitQueuedCompound].ru}`}
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* Finished Podium & Rematch Actions */}
              {room.status === 'finished' && (
                <div className="rounded-2xl bg-[#0c101b] border border-emerald-400/40 p-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs text-slate-200">
                    {room.mode === 'ranked'
                      ? isEn
                        ? 'Ranked rewards & driver rating updated on the server.'
                        : 'Призы и рейтинг гонщика начислены сервером.'
                      : isEn
                        ? 'Practice session complete.'
                        : 'Тренировочный заезд завершён.'}
                  </div>
                  <div className="flex gap-2 w-full sm:w-auto">
                    <button
                      type="button"
                      disabled={busy || Boolean(room.me?.rematchVoted)}
                      onClick={() => void rematchRaceRemote(room.code).then((r) => r.ok && r.room && setRoom(r.room))}
                      className="flex-1 sm:flex-initial min-h-[40px] px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold disabled:opacity-50"
                    >
                      {room.me?.rematchVoted
                        ? isEn
                          ? 'Voted Rematch'
                          : 'Голос за реванш'
                        : isEn
                          ? 'Rematch'
                          : 'Реванш'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleLeaveRoom()}
                      className="min-h-[40px] px-3 rounded-xl bg-[#070a12] border border-slate-800 text-xs font-bold text-slate-300"
                    >
                      {isEn ? 'Lobby' : 'В лобби'}
                    </button>
                  </div>
                </div>
              )}

              {/* 4-Driver Live Telemetry & Standings (below controls) */}
              <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-2.5 space-y-1.5">
                {[...room.racers]
                  .sort((a, b) => a.position - b.position)
                  .map((r) => {
                    const isMe = room.me && r.slot === room.me.slot;
                    const tMeta = TIRE_META[r.tireCompound] || TIRE_META.medium;
                    const tempMeta = getTempMeta(r.tireTemp, isEn);
                    const carSpec = RACE_CAR_SPECS[r.carId];
                    const prizeUsd =
                      room.status === 'finished' && room.mode === 'ranked'
                        ? RACE_PRIZES_USD[Math.max(0, Math.min(3, r.position - 1))] || 0
                        : 0;
                    return (
                      <div
                        key={r.slot}
                        className={`p-2 rounded-xl border flex items-center justify-between gap-2 ${
                          isMe
                            ? 'bg-emerald-500/10 border-emerald-400/50'
                            : 'bg-[#070a12] border-slate-800/80'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-5 h-5 rounded-md text-[11px] font-extrabold font-mono-num flex items-center justify-center text-slate-950 shrink-0"
                            style={{ backgroundColor: SLOT_COLORS[r.slot % SLOT_COLORS.length] }}
                          >
                            {r.position}
                          </span>
                          <div className="min-w-0">
                            <div className="text-xs font-extrabold text-white truncate">
                              {r.nick}
                              {r.ersBoostTicks > 0 && ' ⚡'}
                              {r.pitRemainingTicks > 0 && (isEn ? ' (PIT)' : ' (БОКСЫ)')}
                            </div>
                            <div className="text-[10px] text-slate-400 truncate">
                              {carSpec ? (isEn ? carSpec.enName : carSpec.ruName) : r.carId} ·{' '}
                              <span className={tempMeta.cls}>{tempMeta.text}</span>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0 font-mono-num">
                          <div className="text-right">
                            <div className="text-[11px] font-bold text-slate-200">
                              {r.position === 1
                                ? isEn
                                  ? 'Leader'
                                  : 'Лидер'
                                : `+${r.gapToLeaderSec.toFixed(1)} ${isEn ? 'sec' : 'сек'}`}
                            </div>
                            {prizeUsd > 0 && (
                              <div className="text-[10px] font-extrabold text-emerald-300">
                                +${prizeUsd}
                              </div>
                            )}
                          </div>
                          <div className="w-20 text-right">
                            <div className={`text-[10px] font-extrabold ${tMeta.color}`}>
                              {isEn ? tMeta.enShort : tMeta.ruShort} {Math.round(r.tireWear)}%
                            </div>
                            <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden mt-0.5">
                              <div
                                className="h-full rounded-full transition-all"
                                style={{
                                  width: `${Math.max(4, Math.min(100, r.tireWear))}%`,
                                  backgroundColor:
                                    r.tireWear <= 25 ? '#f43f5e' : tMeta.dot,
                                }}
                              />
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
              </div>

              {/* Live Commentary Feed */}
              {room.feed.length > 0 && (
                <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-2.5 space-y-1 max-h-28 overflow-y-auto">
                  {room.feed.slice(0, 6).map((item) => (
                    <div key={item.id} className="text-[11px] text-slate-300">
                      <span className="text-slate-500 font-mono-num mr-1.5">
                        {isEn ? `Lap ${item.lap}` : `Круг ${item.lap}`}
                      </span>
                      <span>{isEn ? item.en : item.ru}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
            );
          })()}

          {/* Room Chat */}
          <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3 space-y-2">
            <div className="max-h-32 overflow-y-auto space-y-1 text-xs">
              {room.messages.map((m) => (
                <div key={m.id} className={m.isSystem ? 'text-slate-400 text-[11px]' : 'text-slate-200'}>
                  {!m.isSystem && (
                    <span className="font-bold text-emerald-300 mr-1.5">{m.senderName}:</span>
                  )}
                  <span>{m.text}</span>
                </div>
              ))}
            </div>
            <form onSubmit={handleSendChat} className="flex gap-1.5">
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                maxLength={220}
                placeholder={isEn ? 'Pit-wall radio message...' : 'Сообщение в радио пит-уолла...'}
                className="flex-1 min-w-0 min-h-[38px] px-3 rounded-xl bg-[#070a12] border border-slate-800 text-xs text-white"
              />
              <button
                type="submit"
                disabled={!chatInput.trim()}
                className="min-h-[38px] px-3 rounded-xl bg-emerald-500/20 border border-emerald-400/50 text-emerald-200 disabled:opacity-40"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </form>
          </div>
        </div>
      )}

      {/* ========================= SUBTAB: GARAGE & TUNING ========================= */}
      {subtab === 'garage' && (
        <div className="space-y-3">
          {/* Racing Upgrades Shop */}
          <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3 space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-extrabold text-white">
                {isEn ? 'Motorsport Tuning Lab' : 'Гоночный тюнинг (навсегда)'}
              </h3>
              <span className="text-xs font-mono-num font-bold text-emerald-300">
                ${(economy?.balance ?? state.balance).toLocaleString('en-US', { maximumFractionDigits: 2 })}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {RACE_UPGRADES.map((upg) => {
                const lvl = myUpgrades[upg.id] || 0;
                const isMax = lvl >= upg.maxLevel;
                const price = isMax ? 0 : upg.prices[lvl];
                const canAfford = (economy?.balance ?? state.balance) >= price;
                return (
                  <div
                    key={upg.id}
                    className="p-2.5 rounded-xl bg-[#070a12] border border-slate-800/90 flex flex-col justify-between gap-2"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <div className="text-xs font-extrabold text-white">
                          {upg.icon} {isEn ? upg.enName : upg.ruName}
                        </div>
                        <span className="text-[11px] font-mono-num font-bold text-sky-300">
                          {lvl}/{upg.maxLevel}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        {isEn ? upg.enDesc : upg.ruDesc}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={isMax || !canAfford || busy}
                      onClick={() => void handleBuyUpgrade(upg.id)}
                      className={`min-h-[38px] w-full rounded-lg text-xs font-extrabold font-mono-num transition ${
                        isMax
                          ? 'bg-emerald-500/15 border border-emerald-400/40 text-emerald-200'
                          : canAfford
                            ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                            : 'bg-slate-800/70 text-slate-500'
                      }`}
                    >
                      {isMax
                        ? isEn
                          ? 'MAXED'
                          : 'МАКС. УРОВЕНЬ'
                        : isEn
                          ? `Upgrade $${price.toLocaleString('en-US')}`
                          : `Прокачать $${price.toLocaleString('en-US')}`}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Player's Unlocked Car Garage */}
          <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3 space-y-2.5">
            <div>
              <h3 className="text-xs font-extrabold text-white">
                {isEn ? 'Your Racing Fleet' : 'Ваш автопарк в гонках'}
              </h3>
              <p className="text-[11px] text-slate-400 mt-0.5">
                {isEn
                  ? 'Buy cars in the City Shop to unlock new classes. In Mixed races (BoP), every car stays competitive.'
                  : 'Покупайте машины в Городском магазине — каждая тачка имеет свои сильные стороны.'}
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {RACE_CAR_ORDER.map((cid) => {
                const spec = RACE_CAR_SPECS[cid];
                const unlocked = unlockedCarIds.includes(cid);
                return (
                  <div
                    key={cid}
                    className={`p-2.5 rounded-xl border flex items-center gap-2.5 ${
                      unlocked
                        ? 'bg-[#070a12] border-slate-800'
                        : 'bg-[#070a12] border-slate-900 opacity-55'
                    }`}
                  >
                    <div className="w-20 h-12 shrink-0 flex items-center justify-center relative">
                      <VehicleCardIcon carId={cid} className="w-full h-full" />
                      {!unlocked && <Lock className="w-3.5 h-3.5 text-slate-400 absolute top-0 right-0" />}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-extrabold text-white truncate">
                          {isEn ? spec.enName : spec.ruName}
                        </span>
                        <span className="text-[10px] font-mono-num text-amber-300 font-bold shrink-0">
                          {spec.carClass}
                        </span>
                      </div>
                      <div className="text-[10px] text-slate-400 truncate mt-0.5">
                        {isEn ? spec.enTrait : spec.ruTrait}
                      </div>
                      <div className="text-[10px] font-mono-num text-slate-300 mt-1">
                        ⚡{spec.topSpeed} · 🎯{spec.cornering} · 🛞{spec.tireSave} · 🌧️{spec.wetGrip}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ========================= SUBTAB: LEADERBOARD ========================= */}
      {subtab === 'leaderboard' && (
        <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3 space-y-2.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <Trophy className="w-4 h-4 text-amber-300" />
              <h3 className="text-xs font-extrabold text-white">
                {isEn ? 'Global Driver Standings' : 'Общий рейтинг гонщиков'}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => void loadLeaderboard()}
              className="text-xs text-slate-400 hover:text-white flex items-center gap-1"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>

          {leaderboard.length === 0 ? (
            <div className="py-6 text-center text-xs text-slate-400">
              {isEn
                ? 'No ranked races finished yet. Be the first on the podium!'
                : 'Рейтинговых заездов пока не было — станьте первым в таблице!'}
            </div>
          ) : (
            <div className="space-y-1.5">
              {leaderboard.map((row) => {
                const fav = RACE_CAR_SPECS[row.favoriteCarId] || RACE_CAR_SPECS.car_none;
                return (
                  <div
                    key={row.userId}
                    className="p-2.5 rounded-xl bg-[#070a12] border border-slate-800/90 flex items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-6 text-center text-xs font-extrabold font-mono-num text-amber-300 shrink-0">
                        #{row.rank}
                      </span>
                      <AvatarDisplay avatar={row.avatar} sizeClass="w-8 h-8 rounded-full shrink-0" emojiClassName="text-base" />
                      <div className="min-w-0">
                        <div className="text-xs font-extrabold text-white truncate">
                          {row.displayName}{' '}
                          {row.syndicateTag && (
                            <span className="text-slate-400 font-normal">[{row.syndicateTag}]</span>
                          )}
                        </div>
                        <div className="text-[10px] text-slate-400 truncate">
                          {isEn ? row.rankTitleEn : row.rankTitleRu} ·{' '}
                          {isEn ? fav.enName : fav.ruName}
                        </div>
                      </div>
                    </div>
                    <div className="text-right font-mono-num shrink-0">
                      <div className="text-xs font-extrabold text-emerald-300">
                        {isEn ? `${row.mmr} MMR` : `${row.mmr} очков`}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        🏆{row.wins} · 🥇🥉{row.podiums} · {row.winRatePct}%
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Rules Modal */}
      {rulesOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="max-w-md w-full rounded-2xl bg-[#0c101b] border border-slate-700 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-white flex items-center gap-1.5">
                <ChevronRight className="w-4 h-4 text-emerald-400" />
                <span>{isEn ? 'How to Win Grand Prix' : 'Как побеждать в Гран-При'}</span>
              </h3>
              <button type="button" onClick={() => setRulesOpen(false)} className="text-slate-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="text-xs text-slate-300 space-y-2 leading-relaxed">
              <p>
                {isEn
                  ? '1. Watch tyre wear & temperature: overheating (>92°C) or dropping below 25% ("the cliff") kills lap times.'
                  : '1. Следите за износом и температурой шин: при перегреве (>92°C) или остатке <25% темп резко падает.'}
              </p>
              <p>
                {isEn
                  ? '2. Pit-stop timing: queue a new compound anytime — you pit automatically at the finish line. Switch to Wet before heavy rain!'
                  : '2. Пит-стопы: выберите новую резину в боксах заранее — машина заедет на смену при пересечении линии. В дождь ставьте «Дождь»!'}
              </p>
              <p>
                {isEn
                  ? '3. Use Conserve to cool tyres and charge ERS, then hit Push + ERS on the straight to overtake!'
                  : '3. Копите заряд на режиме «Беречь» и включайте «Атака + Ускорение» для обгонов.'}
              </p>
              <p>
                {isEn
                  ? `4. Ranked Entry: $${RACE_ENTRY_FEE_USD}. Rewards ($${RACE_PRIZES_USD[0]}/$${RACE_PRIZES_USD[1]}/$${RACE_PRIZES_USD[2]}) apply up to ${RACE_DAILY_REWARD_CAP} times per day (2–4 human players required).`
                  : `4. Рейтинговые заезды: взнос $${RACE_ENTRY_FEE_USD}, призы $${RACE_PRIZES_USD[0]} / $${RACE_PRIZES_USD[1]} / $${RACE_PRIZES_USD[2]} (лимит ${RACE_DAILY_REWARD_CAP} наград в день, нужно 2–4 живых игрока).`}
              </p>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={leaveConfirmOpen}
        title={isEn ? 'Retire from Race?' : 'Сойти с дистанции?'}
        body={
          isEn
            ? 'Leaving mid-race hands control of your car to an AI driver and forfeits entry fees.'
            : 'При выходе во время заезда управление перейдёт к боту, а взнос за заезд не возвращается.'
        }
        confirmLabel={isEn ? 'Retire' : 'Выйти'}
        cancelLabel={isEn ? 'Stay' : 'Остаться'}
        onCancel={() => setLeaveConfirmOpen(false)}
        onConfirm={() => void handleLeaveRoom()}
      />

      {pwPromptCode && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="max-w-xs w-full rounded-2xl bg-[#0c101b] border border-slate-700 p-4 space-y-3">
            <div className="text-xs font-extrabold text-white">
              {isEn ? `Password for ${pwPromptCode}` : `Пароль для комнаты ${pwPromptCode}`}
            </div>
            <input
              type="password"
              value={pwPromptInput}
              onChange={(e) => setPwPromptInput(e.target.value)}
              className="w-full min-h-[38px] px-3 rounded-xl bg-[#070a12] border border-slate-800 text-xs text-white"
            />
            <div className="flex gap-2 justify-end">
              <button
                type="button"
                onClick={() => {
                  setPwPromptCode(null);
                  setPwPromptInput('');
                }}
                className="min-h-[36px] px-3 rounded-lg bg-slate-800 text-xs text-slate-300"
              >
                {isEn ? 'Cancel' : 'Отмена'}
              </button>
              <button
                type="button"
                onClick={() => void handleJoinRoom(pwPromptCode, pwPromptInput)}
                className="min-h-[36px] px-3 rounded-lg bg-emerald-500 text-slate-950 text-xs font-extrabold"
              >
                {isEn ? 'Enter' : 'Войти'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
