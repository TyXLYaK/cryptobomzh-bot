import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Anchor,
  Bot,
  Check,
  Clock,
  Copy,
  Crosshair,
  HelpCircle,
  Lock,
  LogOut,
  Megaphone,
  MessageSquare,
  Plus,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Send,
  Share2,
  Shield,
  Shuffle,
  Trash2,
  Trophy,
  WifiOff,
  X,
} from 'lucide-react';
import {
  applyBattleshipShot,
  BS_ALLOWED_TURN_SEC,
  BS_COL_LABELS_EN,
  BS_COL_LABELS_RU,
  BS_FLEET_LENGTHS,
  BS_GRID_SIZE,
  canPlaceShipOnDraft,
  countRemainingShips,
  formatBattleshipCoord,
  generateRandomFleet,
  getShipCells,
  pickBotBattleshipShot,
  sanitizeBattleshipRoomCode,
  type BattleshipDir,
  type BattleshipPhase,
  type BattleshipRoomSummary,
  type BattleshipRoomView,
  type BattleshipShip,
  type BattleshipShot,
} from '../core/battleship';
import type { GameState } from '../types/game';
import {
  createBattleshipRoomRemote,
  fetchBattleshipRoom,
  fetchBattleshipRooms,
  fireBattleshipShotRemote,
  joinBattleshipRoomRemote,
  leaveBattleshipRoomRemote,
  placeBattleshipFleetRemote,
  rematchBattleshipRemote,
  sendBattleshipChatRemote,
} from '../utils/api';
import type { SoundKind } from '../utils/soundFx';
import { AvatarDisplay } from './AvatarDisplay';
import { ConfirmDialog } from './ConfirmDialog';

export interface BattleshipPanelProps {
  state: GameState;
  hasOnlineSession: boolean;
  hasClan: boolean;
  pendingRoomCode?: string | null;
  onClearPendingCode?: () => void;
  onMatchFinished?: (mode: 'pvp' | 'bot', won: boolean) => void;
  onPostChatInvite: (channel: 'global' | 'clan', text: string) => void;
  onShareInvite: (text: string) => void;
  notify: (msg: string) => void;
  playSfx: (kind: SoundKind) => void;
}

interface BotMatchState {
  matchId: number;
  phase: 'placing' | 'playing' | 'finished';
  turn: 'player' | 'bot';
  playerShips: BattleshipShip[];
  botShips: BattleshipShip[];
  playerShots: BattleshipShot[];
  botShots: BattleshipShot[];
  winner: 'player' | 'bot' | null;
  lastEventRu: string;
  lastEventEn: string;
}

function formatTimer(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function formatMsgTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function mapBsError(code: string | undefined, isEn: boolean): string {
  switch (code) {
    case 'offline':
      return isEn ? 'Online connection required.' : 'Нужна связь с сервером.';
    case 'room_not_found':
    case 'not_found':
      return isEn ? 'Room not found or closed.' : 'Комната не найдена или закрыта.';
    case 'wrong_password':
      return isEn ? 'Wrong room password.' : 'Неверный пароль комнаты.';
    case 'room_full':
      return isEn ? 'Room already has 2 players.' : 'В комнате уже 2 игрока.';
    case 'not_in_room':
      return isEn ? 'You left this room.' : 'Вы уже вышли из комнаты.';
    case 'not_your_turn':
      return isEn ? 'Wait for your turn!' : 'Сейчас ход соперника!';
    case 'already_shot':
      return isEn ? 'Already fired here.' : 'Сюда уже стреляли.';
    case 'invalid_fleet_count':
    case 'invalid_fleet_composition':
    case 'invalid_ship_placement':
      return isEn
        ? 'Ships cannot touch even diagonally.'
        : 'Корабли не могут касаться даже углами.';
    default:
      return isEn ? 'Action failed — try again.' : 'Не удалось выполнить действие.';
  }
}

function bsPhaseMeta(phase: BattleshipPhase, isMyTurn: boolean, isEn: boolean): { text: string; tone: string } {
  switch (phase) {
    case 'waiting':
      return {
        text: isEn ? 'Waiting' : 'Ожидание',
        tone: 'bg-sky-500/20 border-sky-400/45 text-sky-200',
      };
    case 'placing':
      return {
        text: isEn ? 'Placement' : 'Расстановка',
        tone: 'bg-amber-500/20 border-amber-400/45 text-amber-200',
      };
    case 'playing':
      return isMyTurn
        ? {
            text: isEn ? 'Your Turn' : 'Ваш ход',
            tone: 'bg-emerald-500/25 border-emerald-400/55 text-emerald-200',
          }
        : {
            text: isEn ? 'Enemy Turn' : 'Ход врага',
            tone: 'bg-slate-800/90 border-slate-600 text-slate-300',
          };
    case 'finished':
      return {
        text: isEn ? 'Finished' : 'Финал',
        tone: 'bg-purple-500/20 border-purple-400/45 text-purple-200',
      };
  }
}

function buildShipCellSet(ships: BattleshipShip[]): Set<string> {
  const s = new Set<string>();
  for (const ship of ships) {
    for (const c of getShipCells(ship)) s.add(`${c.x},${c.y}`);
  }
  return s;
}

function buildShotMap(shots: BattleshipShot[]): Map<string, BattleshipShot['kind']> {
  const m = new Map<string, BattleshipShot['kind']>();
  for (const sh of shots) m.set(`${sh.x},${sh.y}`, sh.kind);
  return m;
}

export const BattleshipPanel: React.FC<BattleshipPanelProps> = ({
  state,
  hasOnlineSession,
  hasClan,
  pendingRoomCode = null,
  onClearPendingCode,
  onMatchFinished,
  onPostChatInvite,
  onShareInvite,
  notify,
  playSfx,
}) => {
  const isEn = state.lang === 'en';
  const colLabels = isEn ? BS_COL_LABELS_EN : BS_COL_LABELS_RU;

  // Lobby browser state
  const [rooms, setRooms] = useState<BattleshipRoomSummary[]>([]);
  const [myRoomCode, setMyRoomCode] = useState<string | null>(null);
  const [loadingRooms, setLoadingRooms] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);

  // Create form state
  const [createTitle, setCreateTitle] = useState(isEn ? 'Naval Duel' : 'Морской бой');
  const [createIsPublic, setCreateIsPublic] = useState(true);
  const [createPassword, setCreatePassword] = useState('');
  const [createTurnSec, setCreateTurnSec] = useState<number>(40);
  const [submittingCreate, setSubmittingCreate] = useState(false);

  // Join by code / password state
  const [joinCode, setJoinCode] = useState('');
  const [joinPassword, setJoinPassword] = useState('');
  const [joiningCode, setJoiningCode] = useState<string | null>(null);
  const [passwordPromptCode, setPasswordPromptCode] = useState<string | null>(null);
  const [promptPasswordVal, setPromptPasswordVal] = useState('');

  // Active online room state
  const [room, setRoom] = useState<BattleshipRoomView | null>(null);
  const [displaySecLeft, setDisplaySecLeft] = useState<number>(0);
  const [actionBusy, setActionBusy] = useState(false);
  const [leaveConfirmOpen, setLeaveConfirmOpen] = useState(false);

  // Solo Bot Duel state
  const [botMatch, setBotMatch] = useState<BotMatchState | null>(null);
  const botMatchSeqRef = useRef(1);

  // Fleet placement builder state (shared between PvP placing & Bot placing)
  const [draftShips, setDraftShips] = useState<BattleshipShip[]>(() => generateRandomFleet());
  const [placeDir, setPlaceDir] = useState<BattleshipDir>('H');
  const [selectedLen, setSelectedLen] = useState<number>(4);

  // Room chat state
  const [chatInput, setChatInput] = useState('');
  const [sendingChat, setSendingChat] = useState(false);
  const [inviteCooldownUntil, setInviteCooldownUntil] = useState<number>(0);
  const [nowSecTick, setNowSecTick] = useState<number>(() => Date.now());

  const chatFeedRef = useRef<HTMLDivElement | null>(null);
  const prevStatusKeyRef = useRef<string | null>(null);
  const autoJoinedOnceRef = useRef(false);
  const recordedMatchesRef = useRef<Set<string>>(new Set());

  const loadRoomsList = useCallback(
    async (silent = false) => {
      if (!hasOnlineSession) return;
      if (!silent) setLoadingRooms(true);
      const res = await fetchBattleshipRooms();
      if (!silent) setLoadingRooms(false);
      if (!res) return;
      setRooms(res.rooms);
      setMyRoomCode(res.myRoomCode);
      if (res.myRoomCode && !room && !botMatch && !pendingRoomCode && !autoJoinedOnceRef.current) {
        autoJoinedOnceRef.current = true;
        const r = await fetchBattleshipRoom(res.myRoomCode);
        if (r.ok && r.room) {
          setRoom(r.room);
          setDisplaySecLeft(r.room.secLeft);
        }
      }
    },
    [hasOnlineSession, room, botMatch, pendingRoomCode]
  );

  // Poll public rooms in browser mode
  useEffect(() => {
    if (!hasOnlineSession || room || botMatch) return;
    void loadRoomsList(false);
    const id = window.setInterval(() => {
      void loadRoomsList(true);
    }, 6000);
    return () => window.clearInterval(id);
  }, [hasOnlineSession, room, botMatch, loadRoomsList]);

  // Poll active online room every 1.8s
  useEffect(() => {
    if (!hasOnlineSession || !room?.code) return;
    const code = room.code;
    let alive = true;
    const poll = async () => {
      const res = await fetchBattleshipRoom(code);
      if (!alive) return;
      if (res.ok && res.room) {
        setRoom(res.room);
        setDisplaySecLeft(res.room.secLeft);
      } else if (res.error === 'not_in_room' || res.error === 'room_not_found' || res.error === 'not_found') {
        setRoom(null);
        setMyRoomCode(null);
        notify(mapBsError(res.error, isEn));
        void loadRoomsList(true);
      }
    };
    const id = window.setInterval(() => {
      void poll();
    }, 1800);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, [hasOnlineSession, room?.code, isEn, notify, loadRoomsList]);

  // Smooth local 1s countdown ticker
  useEffect(() => {
    const id = window.setInterval(() => {
      setNowSecTick(Date.now());
      setDisplaySecLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  // Track online phase changes & record PvP win/loss once
  useEffect(() => {
    if (!room) {
      prevStatusKeyRef.current = null;
      return;
    }
    const key = `${room.code}:${room.status}:${room.turnUserId ?? ''}`;
    if (prevStatusKeyRef.current && prevStatusKeyRef.current !== key) {
      if (room.status === 'finished') {
        const iWon = room.winnerUserId === room.me.userId;
        playSfx(iWon ? 'win' : 'click');
        const matchKey = `pvp:${room.code}:${room.winnerUserId ?? 0}:${room.me.myShots.length}:${room.me.incomingShots.length}`;
        if (!recordedMatchesRef.current.has(matchKey)) {
          recordedMatchesRef.current.add(matchKey);
          onMatchFinished?.('pvp', iWon);
        }
      } else if (room.status === 'placing' && !room.me.myReady && room.me.myShips.length === 0) {
        setDraftShips(generateRandomFleet());
      } else if (room.status === 'playing' && room.me.isMyTurn) {
        playSfx('click');
      }
    }
    prevStatusKeyRef.current = key;
  }, [
    room?.code,
    room?.status,
    room?.turnUserId,
    room?.winnerUserId,
    room?.me.userId,
    room?.me.myReady,
    room?.me.myShips.length,
    room?.me.isMyTurn,
    room?.me.myShots.length,
    room?.me.incomingShots.length,
    playSfx,
    onMatchFinished,
  ]);

  // Solo Bot AI turn loop (cleanly cancelled on unmount or exit)
  useEffect(() => {
    if (!botMatch || botMatch.phase !== 'playing' || botMatch.turn !== 'bot') return;
    const timer = window.setTimeout(() => {
      setBotMatch((prev) => {
        if (!prev || prev.phase !== 'playing' || prev.turn !== 'bot') return prev;
        const pick = pickBotBattleshipShot(prev.botShots);
        if (!pick) return prev;
        const res = applyBattleshipShot(prev.playerShips, prev.botShots, pick.x, pick.y);
        if (!res.ok) return prev;

        const coordRu = formatBattleshipCoord(pick.x, pick.y, 'ru');
        const coordEn = formatBattleshipCoord(pick.x, pick.y, 'en');

        if (res.allSunk) {
          playSfx('loss');
          const mKey = `bot:${prev.matchId}`;
          if (!recordedMatchesRef.current.has(mKey)) {
            recordedMatchesRef.current.add(mKey);
            onMatchFinished?.('bot', false);
          }
          return {
            ...prev,
            phase: 'finished',
            turn: 'player',
            botShots: res.nextShots,
            winner: 'bot',
            lastEventRu: `🤖 Бот потопил последний корабль (${coordRu})!`,
            lastEventEn: `🤖 Bot sank your final ship (${coordEn})!`,
          };
        }

        if (res.outcome === 'sunk') {
          playSfx('click');
          return {
            ...prev,
            turn: 'bot',
            botShots: res.nextShots,
            lastEventRu: `💥 Бот потопил ваш корабль на ${coordRu}!`,
            lastEventEn: `💥 Bot sank your ship at ${coordEn}!`,
          };
        }
        if (res.outcome === 'hit') {
          playSfx('click');
          return {
            ...prev,
            turn: 'bot',
            botShots: res.nextShots,
            lastEventRu: `🔥 Бот попал по ${coordRu} — стреляет ещё!`,
            lastEventEn: `🔥 Bot hit ${coordEn} — firing again!`,
          };
        }

        return {
          ...prev,
          turn: 'player',
          botShots: res.nextShots,
          lastEventRu: `🌊 Бот промахнулся (${coordRu}) — ваш ход!`,
          lastEventEn: `🌊 Bot missed (${coordEn}) — your turn!`,
        };
      });
    }, 520);
    return () => window.clearTimeout(timer);
  }, [botMatch?.matchId, botMatch?.phase, botMatch?.turn, botMatch?.botShots.length, playSfx, onMatchFinished]);

  // Handle pending deep-link or chat-invite code
  useEffect(() => {
    if (!pendingRoomCode || !hasOnlineSession) return;
    const clean = sanitizeBattleshipRoomCode(pendingRoomCode);
    onClearPendingCode?.();
    if (!clean || clean.length < 4) return;
    if (room && room.code === clean) return;

    let cancelled = false;
    (async () => {
      setBotMatch(null);
      setJoiningCode(clean);
      const res = await joinBattleshipRoomRemote(clean, '');
      if (cancelled) return;
      setJoiningCode(null);
      if (res.ok && res.room) {
        playSfx('win');
        setRoom(res.room);
        setDisplaySecLeft(res.room.secLeft);
        setMyRoomCode(res.room.code);
        if (res.room.status === 'placing' && res.room.me.myShips.length === 0) {
          setDraftShips(generateRandomFleet());
        }
      } else if (res.error === 'wrong_password') {
        setJoinCode(clean);
        notify(
          isEn
            ? `Room ${clean} needs a password.`
            : `Комната ${clean} под паролем.`
        );
      } else {
        setJoinCode(clean);
        notify(mapBsError(res.error, isEn));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [pendingRoomCode, hasOnlineSession]); // eslint-disable-line react-hooks/exhaustive-deps

  // Auto-scroll room chat
  useEffect(() => {
    if (chatFeedRef.current) {
      chatFeedRef.current.scrollTop = chatFeedRef.current.scrollHeight;
    }
  }, [room?.messages.length]);

  // Remaining ship counts for manual placement
  const remainingByLen = useMemo(() => {
    const targetCounts: Record<number, number> = { 4: 0, 3: 0, 2: 0, 1: 0 };
    for (const l of BS_FLEET_LENGTHS) targetCounts[l] = (targetCounts[l] || 0) + 1;
    for (const s of draftShips) targetCounts[s.len] = Math.max(0, (targetCounts[s.len] || 0) - 1);
    return targetCounts;
  }, [draftShips]);

  useEffect(() => {
    if ((remainingByLen[selectedLen] || 0) === 0) {
      const next = [4, 3, 2, 1].find((l) => (remainingByLen[l] || 0) > 0);
      if (next) setSelectedLen(next);
    }
  }, [remainingByLen, selectedLen]);

  // Solo Bot handlers
  const handleStartBotMatch = () => {
    playSfx('click');
    setCreateOpen(false);
    setDraftShips(generateRandomFleet());
    setSelectedLen(4);
    const id = botMatchSeqRef.current++;
    setBotMatch({
      matchId: id,
      phase: 'placing',
      turn: 'player',
      playerShips: [],
      botShips: generateRandomFleet(),
      playerShots: [],
      botShots: [],
      winner: null,
      lastEventRu: '',
      lastEventEn: '',
    });
  };

  const handleLockBotFleet = () => {
    if (!botMatch || draftShips.length !== BS_FLEET_LENGTHS.length) return;
    playSfx('win');
    setBotMatch((prev) =>
      prev
        ? {
            ...prev,
            phase: 'playing',
            turn: 'player',
            playerShips: draftShips,
            lastEventRu: '⚓ Бой начался — ваш первый выстрел!',
            lastEventEn: '⚓ Battle started — your opening shot!',
          }
        : null
    );
  };

  const handleFireAtBot = (x: number, y: number) => {
    if (!botMatch || botMatch.phase !== 'playing' || botMatch.turn !== 'player') return;
    if (botMatch.playerShots.some((s) => s.x === x && s.y === y)) return;
    const res = applyBattleshipShot(botMatch.botShips, botMatch.playerShots, x, y);
    if (!res.ok) return;

    const coordRu = formatBattleshipCoord(x, y, 'ru');
    const coordEn = formatBattleshipCoord(x, y, 'en');

    if (res.allSunk) {
      playSfx('win');
      const mKey = `bot:${botMatch.matchId}`;
      if (!recordedMatchesRef.current.has(mKey)) {
        recordedMatchesRef.current.add(mKey);
        onMatchFinished?.('bot', true);
      }
      setBotMatch({
        ...botMatch,
        phase: 'finished',
        playerShots: res.nextShots,
        winner: 'player',
        lastEventRu: `🏆 Победа! Последний корабль бота потоплен (${coordRu})!`,
        lastEventEn: `🏆 Victory! Final bot ship sunk (${coordEn})!`,
      });
      return;
    }

    playSfx(res.outcome === 'miss' ? 'click' : 'win');
    setBotMatch({
      ...botMatch,
      turn: res.outcome === 'miss' ? 'bot' : 'player',
      playerShots: res.nextShots,
      lastEventRu:
        res.outcome === 'sunk'
          ? `💥 Потоплен на ${coordRu} — стреляйте ещё!`
          : res.outcome === 'hit'
            ? `🔥 Попадание на ${coordRu} — стреляйте ещё!`
            : `🌊 Мимо (${coordRu}) — ход бота...`,
      lastEventEn:
        res.outcome === 'sunk'
          ? `💥 Sunk at ${coordEn} — shoot again!`
          : res.outcome === 'hit'
            ? `🔥 Hit at ${coordEn} — shoot again!`
            : `🌊 Miss (${coordEn}) — bot's turn...`,
    });
  };

  // Online room handlers
  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hasOnlineSession || submittingCreate) return;
    setSubmittingCreate(true);
    const res = await createBattleshipRoomRemote({
      title: createTitle.trim() || (isEn ? 'Naval Duel' : 'Морской бой'),
      isPublic: createIsPublic,
      password: createPassword.trim(),
      turnSec: createTurnSec,
    });
    setSubmittingCreate(false);
    if (res.ok && res.room) {
      playSfx('win');
      setBotMatch(null);
      setRoom(res.room);
      setDisplaySecLeft(res.room.secLeft);
      setMyRoomCode(res.room.code);
      setCreateOpen(false);
      setCreatePassword('');
      setDraftShips(generateRandomFleet());
      notify(isEn ? `Table ${res.room.code} created!` : `Стол ${res.room.code} создан!`);
    } else {
      notify(mapBsError(res.error, isEn));
    }
  };

  const handleJoinRoom = async (codeRaw: string, passRaw = '') => {
    const code = sanitizeBattleshipRoomCode(codeRaw);
    if (!code || code.length < 4) {
      notify(isEn ? 'Enter a valid code.' : 'Введите код комнаты.');
      return;
    }
    setJoiningCode(code);
    const res = await joinBattleshipRoomRemote(code, passRaw.trim());
    setJoiningCode(null);
    if (res.ok && res.room) {
      playSfx('win');
      setBotMatch(null);
      setRoom(res.room);
      setDisplaySecLeft(res.room.secLeft);
      setMyRoomCode(res.room.code);
      setJoinCode('');
      setJoinPassword('');
      setPasswordPromptCode(null);
      setPromptPasswordVal('');
      if (res.room.status === 'placing' && res.room.me.myShips.length === 0) {
        setDraftShips(generateRandomFleet());
      }
    } else {
      notify(mapBsError(res.error, isEn));
    }
  };

  const executeLeaveRoom = async () => {
    if (!room) return;
    setLeaveConfirmOpen(false);
    setActionBusy(true);
    await leaveBattleshipRoomRemote(room.code);
    setActionBusy(false);
    playSfx('click');
    setRoom(null);
    setMyRoomCode(null);
    void loadRoomsList(false);
  };

  const handleTapDraftCell = (x: number, y: number, locked: boolean) => {
    if (locked) return;
    const existingIdx = draftShips.findIndex((s) =>
      getShipCells(s).some((c) => c.x === x && c.y === y)
    );
    if (existingIdx >= 0) {
      const removed = draftShips[existingIdx];
      playSfx('click');
      setDraftShips((prev) => prev.filter((_, i) => i !== existingIdx));
      setSelectedLen(removed.len);
      return;
    }
    if ((remainingByLen[selectedLen] || 0) <= 0) return;

    const candidate: BattleshipShip = { x, y, len: selectedLen, dir: placeDir };
    if (canPlaceShipOnDraft(draftShips, candidate)) {
      playSfx('click');
      setDraftShips((prev) => [...prev, candidate]);
    } else {
      notify(
        isEn
          ? 'Cannot place here (edge or touching ship).'
          : 'Нельзя поставить сюда (край или касание).'
      );
    }
  };

  const handleLockFleet = async () => {
    if (!room || actionBusy || draftShips.length !== BS_FLEET_LENGTHS.length) return;
    setActionBusy(true);
    const res = await placeBattleshipFleetRemote(room.code, draftShips);
    setActionBusy(false);
    if (res.ok && res.room) {
      playSfx('win');
      setRoom(res.room);
      setDisplaySecLeft(res.room.secLeft);
    } else {
      notify(mapBsError(res.error, isEn));
    }
  };

  const handleFire = async (x: number, y: number) => {
    if (!room || actionBusy || !room.me.isMyTurn) return;
    if (room.me.myShots.some((s) => s.x === x && s.y === y)) return;
    setActionBusy(true);
    const res = await fireBattleshipShotRemote(room.code, x, y);
    setActionBusy(false);
    if (res.ok && res.room) {
      playSfx(res.outcome === 'miss' ? 'click' : 'win');
      setRoom(res.room);
      setDisplaySecLeft(res.room.secLeft);
    } else {
      notify(mapBsError(res.error, isEn));
    }
  };

  const handleRematch = async () => {
    if (!room || actionBusy) return;
    setActionBusy(true);
    const res = await rematchBattleshipRemote(room.code);
    setActionBusy(false);
    if (res.ok && res.room) {
      playSfx('click');
      setRoom(res.room);
      setDisplaySecLeft(res.room.secLeft);
      if (res.room.status === 'placing') {
        setDraftShips(generateRandomFleet());
      }
    } else {
      notify(mapBsError(res.error, isEn));
    }
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!room || sendingChat) return;
    const text = chatInput.trim();
    if (!text) return;
    setSendingChat(true);
    const res = await sendBattleshipChatRemote(room.code, text);
    setSendingChat(false);
    if (res.ok && res.room) {
      setChatInput('');
      setRoom(res.room);
      setDisplaySecLeft(res.room.secLeft);
    } else {
      notify(mapBsError(res.error, isEn));
    }
  };

  const handleCopyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      playSfx('click');
      notify(isEn ? `Code ${code} copied!` : `Код ${code} скопирован!`);
    } catch {
      notify(isEn ? `Code: ${code}` : `Код: ${code}`);
    }
  };

  const handleBroadcastInvite = (channel: 'global' | 'clan') => {
    if (!room) return;
    if (Date.now() < inviteCooldownUntil) {
      const left = Math.ceil((inviteCooldownUntil - Date.now()) / 1000);
      notify(isEn ? `Wait ${left}s.` : `Подождите ${left}с.`);
      return;
    }
    const lockTag = room.hasPassword ? (isEn ? ' 🔒(pass)' : ' 🔒(пароль)') : '';
    const msg = isEn
      ? `[BS_INVITE:${room.code}] ⚓ Battleship 1v1 "${room.title}"${lockTag} — who wants a duel?`
      : `[BS_INVITE:${room.code}] ⚓ Зову в Морской бой 1×1 «${room.title}»${lockTag} — кто на дуэль?`;
    onPostChatInvite(channel, msg);
    setInviteCooldownUntil(Date.now() + 20_000);
    playSfx('win');
    notify(
      channel === 'clan'
        ? isEn
          ? 'Sent to Clan Chat!'
          : 'Отправлено в чат клана!'
        : isEn
          ? 'Sent to District Chat!'
          : 'Отправлено в общий чат!'
    );
  };

  const handleTelegramShare = () => {
    if (!room) return;
    const link = `https://t.me/CryptoGameLifebot/play?startapp=bs_${room.code}`;
    const text = isEn
      ? `⚓ Challenge you to Battleship 1v1 in CryptoHobo! Room code: ${room.code}\n${link}`
      : `⚓ Вызываю тебя на Морской бой 1×1 в CryptoHobo! Код комнаты: ${room.code}\n${link}`;
    onShareInvite(text);
  };

  // Shared Help Overlay Modal (triggered by compact "?" button)
  const helpOverlay = helpOpen && (
    <div
      onClick={(e) => e.target === e.currentTarget && setHelpOpen(false)}
      className="fixed inset-0 z-[75] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full sm:max-w-md max-h-[82vh] rounded-t-3xl sm:rounded-2xl bg-[#0c101b] border border-sky-500/45 flex flex-col overflow-hidden shadow-2xl">
        <div className="px-4 py-3 bg-[#070a12] border-b border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-extrabold text-sm text-white">
            <span>⚓</span>
            <span>{isEn ? 'Battleship Mechanics' : 'Механика Морского боя'}</span>
          </div>
          <button
            type="button"
            onClick={() => setHelpOpen(false)}
            aria-label={isEn ? 'Close' : 'Закрыть'}
            className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-4 space-y-2.5 overflow-y-auto text-xs text-slate-300">
          <div className="rounded-xl bg-[#070a12] border border-slate-800/90 p-3 space-y-1">
            <div className="font-bold text-sky-300">{isEn ? 'Fleet (10 ships)' : 'Состав флота (10 кораблей)'}</div>
            <p className="text-[11px] leading-relaxed">
              {isEn
                ? '1×4-cell, 2×3-cell, 3×2-cell, 4×1-cell (20 cells total). Ships cannot touch even diagonally.'
                : '1 четырёхпалубный, 2 трёхпалубных, 3 двухпалубных и 4 однопалубных (20 клеток). Корабли не касаются даже углами.'}
            </p>
          </div>
          <div className="rounded-xl bg-[#070a12] border border-slate-800/90 p-3 space-y-1">
            <div className="font-bold text-emerald-300">{isEn ? 'Placement Controls' : 'Управление расстановкой'}</div>
            <p className="text-[11px] leading-relaxed">
              {isEn
                ? 'Tap water to place selected ship, tap a placed ship to pick it up, use Random for instant valid layout or Rotate to switch H/V.'
                : 'Нажмите на клетку — поставить корабль. Нажмите на стоящий корабль — убрать. «Случайно» мгновенно соберёт флот, «Гориз./Верт.» меняет поворот.'}
            </p>
          </div>
          <div className="rounded-xl bg-[#070a12] border border-slate-800/90 p-3 space-y-1">
            <div className="font-bold text-amber-300">{isEn ? 'Combat & Fog of War' : 'Бой и туман войны'}</div>
            <p className="text-[11px] leading-relaxed">
              {isEn
                ? 'Hit = shoot again! Sinking a ship auto-marks water around it. Enemy ships stay hidden on the server until sunk or match end.'
                : 'Попал — стреляешь ещё раз! Вокруг потопленного корабля вода отмечается сама. Вражеский флот скрыт на сервере до конца боя.'}
            </p>
          </div>
          <div className="rounded-xl bg-[#070a12] border border-slate-800/90 p-3 space-y-1">
            <div className="font-bold text-indigo-300">{isEn ? 'PvP & Solo Bot · No Bets' : 'Онлайн, Бот и статистика'}</div>
            <p className="text-[11px] leading-relaxed">
              {isEn
                ? 'Play 1v1 against players (counts toward Admiral achievements & profile wins) or practice anytime against the smart Hunt-and-Target Bot. Zero cash bets.'
                : 'Играйте 1×1 с игроками (победы идут в профиль и достижения) или тренируйтесь против умного бота в любое время. Ставок на баланс нет.'}
            </p>
          </div>
        </div>
      </div>
    </div>
  );

  // Reusable 10x10 Fleet Placement Panel
  const renderPlacementBoard = (
    shipsToShow: BattleshipShip[],
    locked: boolean,
    onConfirmFleet: () => void,
    busy: boolean
  ) => {
    const myShipSet = buildShipCellSet(shipsToShow);
    return (
      <div className="rounded-2xl bg-[#0c101b] border border-sky-500/40 p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <span className="text-xs font-extrabold text-white">
            {locked
              ? isEn
                ? '✓ Fleet ready'
                : '✓ Флот готов'
              : `${isEn ? 'Fleet' : 'Флот'} ${draftShips.length}/10`}
          </span>
          {!locked && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  playSfx('click');
                  setDraftShips(generateRandomFleet());
                }}
                className="h-7 px-2.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/45 text-sky-100 text-[11px] font-bold flex items-center gap-1"
              >
                <Shuffle className="w-3 h-3" />
                <span>{isEn ? 'Random' : 'Случайно'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  playSfx('click');
                  setPlaceDir((d) => (d === 'H' ? 'V' : 'H'));
                }}
                className="h-7 px-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-[11px] font-bold flex items-center gap-1"
              >
                <RotateCw className="w-3 h-3" />
                <span>{placeDir === 'H' ? (isEn ? 'H' : 'Гор.') : isEn ? 'V' : 'Верт.'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  playSfx('click');
                  setDraftShips([]);
                  setSelectedLen(4);
                }}
                title={isEn ? 'Clear' : 'Очистить'}
                className="h-7 w-7 rounded-lg bg-slate-900 hover:bg-rose-950/50 border border-slate-700 text-slate-400 hover:text-rose-200 flex items-center justify-center"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        {!locked && (
          <div className="flex items-center gap-1.5 flex-wrap">
            {[4, 3, 2, 1].map((len) => {
              const left = remainingByLen[len] || 0;
              const active = selectedLen === len && left > 0;
              return (
                <button
                  key={len}
                  type="button"
                  disabled={left === 0}
                  onClick={() => setSelectedLen(len)}
                  className={`px-2 py-1 rounded-lg border text-[11px] font-mono-num font-bold flex items-center gap-1.5 transition ${
                    active
                      ? 'bg-emerald-500/25 border-emerald-400/60 text-emerald-100'
                      : left > 0
                        ? 'bg-[#070a12] border-slate-700 text-slate-300'
                        : 'bg-[#070a12]/50 border-slate-800 text-slate-600 line-through'
                  }`}
                >
                  <span className="inline-flex gap-0.5">
                    {Array.from({ length: len }).map((_, i) => (
                      <span key={i} className="w-2 h-2 rounded-[2px] bg-current" />
                    ))}
                  </span>
                  <span>×{left}</span>
                </button>
              );
            })}
          </div>
        )}

        <div className="max-w-[332px] mx-auto select-none">
          <div className="grid grid-cols-11 gap-0.5 text-[9px] font-mono-num text-slate-500 text-center mb-0.5">
            <span />
            {colLabels.map((c) => (
              <span key={c}>{c}</span>
            ))}
          </div>
          <div className="space-y-0.5">
            {Array.from({ length: BS_GRID_SIZE }).map((_, y) => (
              <div key={y} className="grid grid-cols-11 gap-0.5 items-center">
                <span className="text-[9px] font-mono-num text-slate-500 text-center">{y + 1}</span>
                {Array.from({ length: BS_GRID_SIZE }).map((__, x) => {
                  const hasShip = myShipSet.has(`${x},${y}`);
                  return (
                    <button
                      key={x}
                      type="button"
                      disabled={locked}
                      onClick={() => handleTapDraftCell(x, y, locked)}
                      className={`aspect-square rounded-[4px] border transition ${
                        hasShip
                          ? 'bg-emerald-500/45 border-emerald-300/75 shadow-[inset_0_0_6px_rgba(52,211,153,0.4)]'
                          : 'bg-[#081224] hover:bg-sky-900/50 border-slate-800/90'
                      }`}
                    />
                  );
                })}
              </div>
            ))}
          </div>
        </div>

        {!locked && (
          <button
            type="button"
            disabled={busy || draftShips.length !== BS_FLEET_LENGTHS.length}
            onClick={onConfirmFleet}
            className="w-full h-10 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 disabled:from-slate-800 disabled:to-slate-800 disabled:text-slate-500 text-slate-950 text-xs font-extrabold flex items-center justify-center gap-1.5 transition active:scale-[0.98]"
          >
            <Check className="w-4 h-4" />
            <span>
              {draftShips.length === BS_FLEET_LENGTHS.length
                ? isEn
                  ? 'Start Battle'
                  : 'В бой!'
                : `${draftShips.length}/10`}
            </span>
          </button>
        )}
      </div>
    );
  };

  // Reusable Dual Combat Boards (Enemy Radar + Own Fleet)
  const renderCombatBoards = (params: {
    isMyTurn: boolean;
    isFinished: boolean;
    myShips: BattleshipShip[];
    myShots: BattleshipShot[];
    incomingShots: BattleshipShot[];
    revealedEnemyShips: BattleshipShip[];
    myShipsRemaining: number;
    enemyShipsRemaining: number;
    busy: boolean;
    onFireCell: (x: number, y: number) => void;
  }) => {
    const myShipSet = buildShipCellSet(params.myShips);
    const incomingShotMap = buildShotMap(params.incomingShots);
    const myShotMap = buildShotMap(params.myShots);
    const revealedEnemyShipSet = buildShipCellSet(params.revealedEnemyShips);

    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {/* ENEMY RADAR */}
        <div
          className={`rounded-2xl bg-[#0c101b] border p-3 space-y-2 ${
            params.isMyTurn && !params.isFinished
              ? 'border-emerald-400/60 shadow-[0_0_18px_rgba(16,185,129,0.12)]'
              : 'border-slate-800/90'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-extrabold text-white flex items-center gap-1.5">
              <Crosshair
                className={`w-3.5 h-3.5 ${params.isMyTurn && !params.isFinished ? 'text-emerald-400' : 'text-slate-400'}`}
              />
              <span>{isEn ? 'Enemy Radar' : 'Поле врага'}</span>
            </span>
            <span className="text-[11px] font-mono-num text-rose-300 font-bold">
              🚢 {params.enemyShipsRemaining}/10
            </span>
          </div>

          <div className="max-w-[320px] mx-auto select-none">
            <div className="grid grid-cols-11 gap-0.5 text-[9px] font-mono-num text-slate-500 text-center mb-0.5">
              <span />
              {colLabels.map((c) => (
                <span key={c}>{c}</span>
              ))}
            </div>
            <div className="space-y-0.5">
              {Array.from({ length: BS_GRID_SIZE }).map((_, y) => (
                <div key={y} className="grid grid-cols-11 gap-0.5 items-center">
                  <span className="text-[9px] font-mono-num text-slate-500 text-center">{y + 1}</span>
                  {Array.from({ length: BS_GRID_SIZE }).map((__, x) => {
                    const k = `${x},${y}`;
                    const shot = myShotMap.get(k);
                    const revealedShip = revealedEnemyShipSet.has(k);
                    const clickable = !params.isFinished && params.isMyTurn && !shot && !params.busy;

                    let cellClass = 'bg-[#081224] border-slate-800/90';
                    let content: React.ReactNode = null;

                    if (shot === 'sunk') {
                      cellClass = 'bg-rose-600/55 border-rose-400/80';
                      content = <span className="text-[10px] leading-none">💥</span>;
                    } else if (shot === 'hit') {
                      cellClass = 'bg-amber-500/45 border-amber-300/80';
                      content = <span className="text-[10px] leading-none">🔥</span>;
                    } else if (shot === 'miss') {
                      cellClass = 'bg-slate-900/90 border-slate-700/70';
                      content = <span className="w-1.5 h-1.5 rounded-full bg-sky-300/75" />;
                    } else if (shot === 'auto_miss') {
                      cellClass = 'bg-slate-950/80 border-slate-800/60';
                      content = <span className="w-1 h-1 rounded-full bg-slate-600" />;
                    } else if (revealedShip && params.isFinished) {
                      cellClass = 'bg-purple-500/35 border-purple-400/70';
                    } else if (clickable) {
                      cellClass =
                        'bg-[#0a1830] hover:bg-emerald-500/30 hover:border-emerald-400/70 border-sky-900/70 cursor-crosshair active:scale-90';
                    }

                    return (
                      <button
                        key={x}
                        type="button"
                        disabled={!clickable}
                        onClick={() => params.onFireCell(x, y)}
                        className={`aspect-square rounded-[4px] border flex items-center justify-center transition ${cellClass}`}
                      >
                        {content}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* OWN FLEET */}
        <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-extrabold text-slate-200 flex items-center gap-1.5">
              <Anchor className="w-3.5 h-3.5 text-sky-400" />
              <span>{isEn ? 'Your Fleet' : 'Ваш флот'}</span>
            </span>
            <span className="text-[11px] font-mono-num text-emerald-300 font-bold">
              🚢 {params.myShipsRemaining}/10
            </span>
          </div>

          <div className="max-w-[320px] mx-auto select-none">
            <div className="grid grid-cols-11 gap-0.5 text-[9px] font-mono-num text-slate-500 text-center mb-0.5">
              <span />
              {colLabels.map((c) => (
                <span key={c}>{c}</span>
              ))}
            </div>
            <div className="space-y-0.5">
              {Array.from({ length: BS_GRID_SIZE }).map((_, y) => (
                <div key={y} className="grid grid-cols-11 gap-0.5 items-center">
                  <span className="text-[9px] font-mono-num text-slate-500 text-center">{y + 1}</span>
                  {Array.from({ length: BS_GRID_SIZE }).map((__, x) => {
                    const k = `${x},${y}`;
                    const hasShip = myShipSet.has(k);
                    const shot = incomingShotMap.get(k);

                    let cellClass = hasShip
                      ? 'bg-emerald-500/35 border-emerald-400/60'
                      : 'bg-[#081224] border-slate-800/80';
                    let content: React.ReactNode = null;

                    if (shot === 'sunk') {
                      cellClass = 'bg-rose-600/55 border-rose-400/80';
                      content = <span className="text-[10px] leading-none">💥</span>;
                    } else if (shot === 'hit') {
                      cellClass = 'bg-amber-500/50 border-amber-300/80';
                      content = <span className="text-[10px] leading-none">🔥</span>;
                    } else if (shot === 'miss') {
                      cellClass = 'bg-slate-900/90 border-slate-700/70';
                      content = <span className="w-1.5 h-1.5 rounded-full bg-sky-300/75" />;
                    } else if (shot === 'auto_miss') {
                      cellClass = 'bg-slate-950/80 border-slate-800/60';
                      content = <span className="w-1 h-1 rounded-full bg-slate-600" />;
                    }

                    return (
                      <div
                        key={x}
                        className={`aspect-square rounded-[4px] border flex items-center justify-center ${cellClass}`}
                      >
                        {content}
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  };

  // ============================================================================
  // RENDER: SOLO BOT DUEL
  // ============================================================================
  if (botMatch) {
    const isMyTurn = botMatch.phase === 'playing' && botMatch.turn === 'player';
    const phaseMeta = bsPhaseMeta(botMatch.phase, isMyTurn, isEn);
    const myShipsRem =
      botMatch.phase === 'placing'
        ? draftShips.length
        : countRemainingShips(botMatch.playerShips, botMatch.botShots);
    const botShipsRem = countRemainingShips(botMatch.botShips, botMatch.playerShots);
    const lastEvent = isEn ? botMatch.lastEventEn : botMatch.lastEventRu;

    return (
      <div className="space-y-2.5" data-tour="battleship-bot">
        <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-8 h-8 rounded-xl bg-sky-500/15 border border-sky-400/35 flex items-center justify-center shrink-0">
                <Bot className="w-4 h-4 text-sky-300" />
              </span>
              <div className="min-w-0">
                <div className="text-xs font-extrabold text-white truncate">
                  {isEn ? 'Battleship · vs Bot' : 'Морской бой · Бот'}
                </div>
                <span className={`inline-flex items-center px-1.5 py-0.5 mt-0.5 rounded-md border text-[10px] font-bold ${phaseMeta.tone}`}>
                  {phaseMeta.text}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  playSfx('click');
                  setHelpOpen(true);
                }}
                aria-label={isEn ? 'Rules' : 'Правила'}
                className="w-8 h-8 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 flex items-center justify-center"
              >
                <HelpCircle className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  playSfx('click');
                  setBotMatch(null);
                }}
                className="h-8 px-2.5 rounded-xl bg-slate-900 hover:bg-rose-950/50 border border-slate-700 hover:border-rose-500/45 text-slate-300 hover:text-rose-200 text-[11px] font-bold flex items-center gap-1"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>{isEn ? 'Exit' : 'Выйти'}</span>
              </button>
            </div>
          </div>
        </div>

        {lastEvent && (
          <div className="rounded-xl bg-[#0c101b] border border-slate-800/90 px-3 py-2 text-xs text-sky-100 font-medium">
            {lastEvent}
          </div>
        )}

        {botMatch.phase === 'finished' && (
          <div
            className={`rounded-2xl border p-3.5 flex items-center justify-between gap-3 ${
              botMatch.winner === 'player'
                ? 'bg-gradient-to-r from-emerald-950/60 via-[#0c101b] to-teal-950/40 border-emerald-400/50'
                : 'bg-gradient-to-r from-rose-950/55 via-[#0c101b] to-slate-950/50 border-rose-400/45'
            }`}
          >
            <div className="text-sm font-extrabold text-white flex items-center gap-1.5">
              {botMatch.winner === 'player' ? <Trophy className="w-4 h-4 text-amber-300" /> : <span>🤖</span>}
              <span>
                {botMatch.winner === 'player'
                  ? isEn
                    ? 'Victory!'
                    : 'Победа!'
                  : isEn
                    ? 'Bot Wins'
                    : 'Бот победил'}
              </span>
            </div>
            <button
              type="button"
              onClick={handleStartBotMatch}
              className="h-9 px-3.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold flex items-center gap-1.5 shrink-0 transition active:scale-95"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{isEn ? 'Rematch' : 'Реванш'}</span>
            </button>
          </div>
        )}

        {botMatch.phase === 'placing' &&
          renderPlacementBoard(draftShips, false, handleLockBotFleet, false)}

        {(botMatch.phase === 'playing' || botMatch.phase === 'finished') &&
          renderCombatBoards({
            isMyTurn,
            isFinished: botMatch.phase === 'finished',
            myShips: botMatch.playerShips,
            myShots: botMatch.playerShots,
            incomingShots: botMatch.botShots,
            revealedEnemyShips: botMatch.phase === 'finished' ? botMatch.botShips : [],
            myShipsRemaining: myShipsRem,
            enemyShipsRemaining: botShipsRem,
            busy: false,
            onFireCell: handleFireAtBot,
          })}

        {helpOverlay}
      </div>
    );
  }

  // ============================================================================
  // RENDER: ACTIVE ONLINE ROOM
  // ============================================================================
  if (room) {
    const phaseMeta = bsPhaseMeta(room.status, room.me.isMyTurn, isEn);
    const inviteCooldownLeft = Math.max(0, Math.ceil((inviteCooldownUntil - nowSecTick) / 1000));
    const isMatchActive = room.status === 'placing' || room.status === 'playing';
    const lastEvent = isEn ? room.lastEventEn : room.lastEventRu;
    const opponent = room.me.isHost ? room.guest : room.host;
    const selfPlayer = room.me.isHost ? room.host : room.guest;
    const myShipsToShow = room.status === 'placing' && !room.me.myReady ? draftShips : room.me.myShips;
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
                  onClick={() => void handleCopyCode(room.code)}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] font-mono-num font-bold text-slate-200 transition active:scale-95"
                >
                  <span>{room.code}</span>
                  <Copy className="w-3 h-3 text-slate-400" />
                </button>
                <span className={`inline-flex items-center px-2 py-0.5 rounded-lg border text-[11px] font-bold ${phaseMeta.tone}`}>
                  {phaseMeta.text}
                </span>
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
              <button
                type="button"
                onClick={() => {
                  playSfx('click');
                  setHelpOpen(true);
                }}
                aria-label={isEn ? 'Rules' : 'Правила'}
                className="w-8 h-8 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 flex items-center justify-center"
              >
                <HelpCircle className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => {
                  if (isMatchActive) setLeaveConfirmOpen(true);
                  else void executeLeaveRoom();
                }}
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
            <div className="pt-2 border-t border-slate-800/80 flex flex-wrap gap-1.5">
              <button
                type="button"
                disabled={inviteCooldownLeft > 0}
                onClick={() => handleBroadcastInvite('global')}
                className="flex-1 min-w-[110px] h-8 px-2.5 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 disabled:opacity-50 border border-sky-400/40 text-sky-100 text-[11px] font-bold flex items-center justify-center gap-1.5 transition active:scale-95"
              >
                <Megaphone className="w-3.5 h-3.5 text-sky-300 shrink-0" />
                <span className="truncate">
                  {inviteCooldownLeft > 0
                    ? `${inviteCooldownLeft}s`
                    : isEn
                      ? 'Global Chat'
                      : 'В общий чат'}
                </span>
              </button>
              {hasClan && (
                <button
                  type="button"
                  disabled={inviteCooldownLeft > 0}
                  onClick={() => handleBroadcastInvite('clan')}
                  className="h-8 px-2.5 rounded-xl bg-indigo-500/15 hover:bg-indigo-500/25 disabled:opacity-50 border border-indigo-400/40 text-indigo-100 text-[11px] font-bold flex items-center justify-center gap-1.5 transition active:scale-95"
                >
                  <Shield className="w-3.5 h-3.5 text-indigo-300 shrink-0" />
                  <span>{isEn ? 'Clan' : 'Клан'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleTelegramShare}
                className="h-8 px-2.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/40 text-emerald-100 text-[11px] font-bold flex items-center justify-center gap-1.5 transition active:scale-95"
              >
                <Share2 className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                <span>Telegram</span>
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
                onClick={() => void handleRematch()}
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
        {room.status === 'placing' &&
          renderPlacementBoard(myShipsToShow, room.me.myReady, () => void handleLockFleet(), actionBusy)}

        {/* PLAYING & FINISHED PHASE */}
        {(room.status === 'playing' || room.status === 'finished') &&
          renderCombatBoards({
            isMyTurn: room.me.isMyTurn,
            isFinished: room.status === 'finished',
            myShips: room.me.myShips,
            myShots: room.me.myShots,
            incomingShots: room.me.incomingShots,
            revealedEnemyShips: room.me.revealedEnemyShips,
            myShipsRemaining: room.me.myShipsRemaining,
            enemyShipsRemaining: room.me.enemyShipsRemaining,
            busy: actionBusy,
            onFireCell: (x, y) => void handleFire(x, y),
          })}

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

          <form onSubmit={handleSendChat} className="p-2 bg-[#070a12] border-t border-slate-800 flex items-center gap-2">
            <input
              type="text"
              maxLength={220}
              disabled={sendingChat}
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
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

        <ConfirmDialog
          open={leaveConfirmOpen}
          title={isEn ? 'Forfeit battle?' : 'Сдаться и выйти?'}
          body={
            isEn
              ? 'Leaving an active duel awards victory to your opponent.'
              : 'При выходе из активного боя победа засчитается сопернику.'
          }
          confirmLabel={isEn ? 'Leave' : 'Выйти'}
          cancelLabel={isEn ? 'Stay' : 'Остаться'}
          onConfirm={() => void executeLeaveRoom()}
          onCancel={() => setLeaveConfirmOpen(false)}
        />
        {helpOverlay}
      </div>
    );
  }

  // ============================================================================
  // RENDER: LOBBY BROWSER (Minimal, Clean, "?" Overlay + Create Table Modal)
  // ============================================================================
  const secUnit = isEn ? 's' : 'с';

  const createTableModal = createOpen && (
    <div
      onClick={(e) => e.target === e.currentTarget && setCreateOpen(false)}
      className="fixed inset-0 z-[75] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <form
        onSubmit={handleCreateRoom}
        className="w-full sm:max-w-md max-h-[88vh] rounded-t-3xl sm:rounded-2xl bg-[#0c101b] border border-sky-500/45 flex flex-col overflow-hidden shadow-2xl unlock-enter"
      >
        <div className="sm:hidden pt-2 pb-0.5 bg-[#070a12] flex justify-center">
          <span className="w-10 h-1 rounded-full bg-slate-600/70" />
        </div>
        <div className="px-4 py-3.5 bg-[#070a12] border-b border-slate-800/90 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-sky-500/15 border border-sky-400/35 flex items-center justify-center text-lg shrink-0">
              ⚓
            </div>
            <div className="min-w-0">
              <div className="font-extrabold text-sm text-white leading-tight truncate">
                {isEn ? 'New Battleship Table' : 'Новый стол · Морской бой'}
              </div>
              <div className="text-[11px] text-slate-400 truncate">
                {isEn ? 'Classic 10×10 naval duel' : 'Классическая дуэль 10×10'}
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
          {/* Name & access */}
          <div className="rounded-2xl bg-[#070a12] border border-slate-800/90 p-3.5 space-y-3">
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wide text-slate-400 mb-1.5">
                {isEn ? 'Table name' : 'Название стола'}
              </label>
              <input
                type="text"
                maxLength={36}
                value={createTitle}
                onChange={(e) => setCreateTitle(e.target.value)}
                placeholder={isEn ? 'Naval Duel' : 'Морская дуэль'}
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#0c101b] border border-slate-700/90 focus:border-sky-400 outline-none text-xs font-semibold text-white placeholder:text-slate-500 transition"
              />
            </div>

            <div className="space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wide text-slate-400">
                {isEn ? 'Access mode' : 'Доступ к столу'}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setCreateIsPublic(true)}
                  className={`min-h-[44px] px-3 py-2 rounded-xl border text-left transition active:scale-[0.98] ${
                    createIsPublic
                      ? 'bg-emerald-500/18 border-emerald-400/55 text-emerald-100'
                      : 'bg-[#0c101b] border-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <div className="text-xs font-extrabold">{isEn ? 'Public' : 'Открытый'}</div>
                  <div className="text-[10px] opacity-75">
                    {isEn ? 'Visible in lobby' : 'Виден всем в лобби'}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setCreateIsPublic(false)}
                  className={`min-h-[44px] px-3 py-2 rounded-xl border text-left transition active:scale-[0.98] ${
                    !createIsPublic
                      ? 'bg-sky-500/18 border-sky-400/55 text-sky-100'
                      : 'bg-[#0c101b] border-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <div className="text-xs font-extrabold">{isEn ? 'Private' : 'По коду'}</div>
                  <div className="text-[10px] opacity-75">
                    {isEn ? 'Invite code only' : 'Только по коду'}
                  </div>
                </button>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wide text-slate-400 mb-1.5">
                {isEn ? 'Password (optional)' : 'Пароль (необязательно)'}
              </label>
              <input
                type="text"
                maxLength={24}
                value={createPassword}
                onChange={(e) => setCreatePassword(e.target.value)}
                placeholder={isEn ? 'No password' : 'Без пароля'}
                className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#0c101b] border border-slate-700/90 focus:border-sky-400 outline-none text-xs text-white placeholder:text-slate-500 transition"
              />
            </div>
          </div>

          {/* Turn timer cards */}
          <div className="rounded-2xl bg-[#070a12] border border-slate-800/90 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wide text-slate-400">
                ⏱ {isEn ? 'Turn timer' : 'Таймер хода'}
              </span>
              <span className="text-[11px] font-mono-num font-bold text-sky-300">
                {createTurnSec}{secUnit}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {BS_ALLOWED_TURN_SEC.map((s, idx) => {
                const paceLabel =
                  idx === 0
                    ? isEn
                      ? 'Blitz'
                      : 'Блиц'
                    : idx === 1
                      ? isEn
                        ? 'Standard'
                        : 'Стандарт'
                      : isEn
                        ? 'Relaxed'
                        : 'Спокойно';
                return (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setCreateTurnSec(s)}
                    className={`min-h-[52px] px-2 py-2 rounded-xl border flex flex-col items-center justify-center gap-0.5 transition active:scale-[0.98] ${
                      createTurnSec === s
                        ? 'bg-sky-500/20 border-sky-400/60 text-sky-100'
                        : 'bg-[#0c101b] border-slate-800 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <span className="text-sm font-extrabold font-mono-num leading-none">
                      {s}{secUnit}
                    </span>
                    <span className="text-[10px] opacity-80 leading-none">{paceLabel}</span>
                  </button>
                );
              })}
            </div>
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
            type="submit"
            disabled={submittingCreate || !hasOnlineSession}
            className="flex-1 min-h-[44px] px-4 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 disabled:from-slate-800 disabled:to-slate-800 disabled:text-slate-500 text-slate-950 text-xs font-extrabold transition active:scale-[0.98]"
          >
            {submittingCreate
              ? isEn
                ? 'Creating...'
                : 'Создаём...'
              : isEn
                ? 'Create & Enter'
                : 'Создать стол'}
          </button>
        </div>
      </form>
    </div>
  );

  return (
    <div className="space-y-2.5" data-tour="battleship-lobby">
      {/* Compact Top Control Bar */}
      <div className="rounded-2xl bg-[#0c101b] border border-sky-500/35 p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-lg leading-none shrink-0">⚓</span>
            <h2 className="text-sm font-extrabold text-white tracking-tight">
              {isEn ? 'Battleship 1v1' : 'Морской бой'}
            </h2>
            <span className="text-[11px] font-mono-num text-sky-300/85 font-bold shrink-0">10×10</span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                playSfx('click');
                setHelpOpen(true);
              }}
              aria-label={isEn ? 'Rules' : 'Правила'}
              className="w-9 h-9 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 flex items-center justify-center transition"
            >
              <HelpCircle className="w-4 h-4" />
            </button>
            <button
              type="button"
              disabled={loadingRooms || !hasOnlineSession}
              onClick={() => void loadRoomsList(false)}
              title={isEn ? 'Refresh' : 'Обновить'}
              className="w-9 h-9 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 flex items-center justify-center transition"
            >
              <RefreshCw className={`w-4 h-4 ${loadingRooms ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={!hasOnlineSession}
            onClick={() => {
              playSfx('click');
              setCreateOpen(true);
            }}
            className="h-10 px-3 rounded-xl bg-gradient-to-r from-sky-500 to-indigo-600 hover:from-sky-400 hover:to-indigo-500 disabled:from-slate-800 disabled:to-slate-800 disabled:text-slate-500 text-white text-xs font-extrabold flex items-center justify-center gap-1.5 transition active:scale-[0.98]"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>{isEn ? 'Create Table' : 'Создать стол'}</span>
          </button>
          <button
            type="button"
            onClick={handleStartBotMatch}
            className="h-10 px-3 rounded-xl bg-emerald-500/18 hover:bg-emerald-500/28 border border-emerald-400/45 text-emerald-100 text-xs font-extrabold flex items-center justify-center gap-1.5 transition active:scale-[0.98]"
          >
            <Bot className="w-4 h-4 text-emerald-300 shrink-0" />
            <span>{isEn ? 'vs Bot' : 'С ботом'}</span>
          </button>
        </div>

        {myRoomCode && (
          <button
            type="button"
            onClick={() => void handleJoinRoom(myRoomCode)}
            className="w-full h-10 px-3 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/50 text-sky-100 text-xs font-extrabold flex items-center justify-center gap-1.5 transition"
          >
            <span>
              {isEn ? `Return to duel [${myRoomCode}]` : `Вернуться в бой [${myRoomCode}]`}
            </span>
          </button>
        )}
      </div>

      {!hasOnlineSession && (
        <div className="rounded-xl bg-amber-950/35 border border-amber-500/40 px-3 py-2 flex items-center gap-2 text-xs text-amber-100">
          <WifiOff className="w-4 h-4 text-amber-300 shrink-0" />
          <span className="font-semibold">
            {isEn ? 'PvP needs server — Bot mode works offline.' : 'PvP требует сеть · игра с ботом доступна всегда.'}
          </span>
        </div>
      )}

      {/* Join by Code Bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void handleJoinRoom(joinCode, joinPassword);
        }}
        className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3 space-y-2"
      >
        <div className="text-[11px] font-bold text-slate-300">
          {isEn ? 'Join by table code' : 'Войти по коду стола'}
        </div>
        <div className="grid grid-cols-12 gap-1.5">
          <input
            type="text"
            maxLength={8}
            value={joinCode}
            onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
            placeholder={isEn ? 'CODE' : 'КОД'}
            className="col-span-4 h-10 px-2.5 rounded-xl bg-[#070a12] border border-slate-700 focus:border-sky-400 outline-none text-xs font-mono-num font-bold text-white uppercase placeholder:text-slate-500"
          />
          <input
            type="text"
            maxLength={24}
            value={joinPassword}
            onChange={(e) => setJoinPassword(e.target.value)}
            placeholder={isEn ? 'Password' : 'Пароль'}
            className="col-span-5 h-10 px-2.5 rounded-xl bg-[#070a12] border border-slate-700 focus:border-sky-400 outline-none text-xs text-white placeholder:text-slate-500"
          />
          <button
            type="submit"
            disabled={!hasOnlineSession || !joinCode.trim() || joiningCode !== null}
            className="col-span-3 h-10 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 text-xs font-extrabold transition"
          >
            {joiningCode ? '...' : isEn ? 'Join' : 'Войти'}
          </button>
        </div>
      </form>

      {/* Open Rooms List */}
      <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3 space-y-2">
        <div className="flex items-center justify-between px-0.5">
          <span className="text-xs font-extrabold text-white">
            {isEn ? `Tables (${rooms.length})` : `Столы (${rooms.length})`}
          </span>
        </div>

        {rooms.length === 0 ? (
          <div className="rounded-xl bg-[#070a12] border border-slate-800/80 py-5 px-3 text-center text-xs text-slate-400 font-semibold">
            {isEn ? 'No open tables — create one or play vs Bot.' : 'Открытых столов нет — создайте стол или сыграйте с ботом.'}
          </div>
        ) : (
          <div className="space-y-2">
            {rooms.map((rm) => {
              const isWaiting = rm.status === 'waiting';
              const isPrompting = passwordPromptCode === rm.code;
              return (
                <div
                  key={rm.code}
                  className="rounded-xl bg-[#070a12] border border-slate-800/90 p-3 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-extrabold text-white truncate">{rm.title}</span>
                        {rm.hasPassword && <Lock className="w-3 h-3 text-amber-300 shrink-0" />}
                        <span className="text-[10px] font-mono-num text-slate-500 shrink-0">#{rm.code}</span>
                      </div>
                      <div className="flex items-center gap-2 text-[10px] text-slate-400">
                        <span className="text-slate-300 font-semibold truncate">{rm.hostNick}</span>
                        <span className="font-mono-num shrink-0">{rm.guestUserId ? '2/2' : '1/2'}</span>
                        <span className="font-mono-num shrink-0">
                          {rm.turnSec}{secUnit}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {(isWaiting || rm.isJoined) ? (
                        <button
                          type="button"
                          disabled={joiningCode !== null}
                          onClick={() => {
                            if (rm.hasPassword && !rm.isJoined) {
                              setPasswordPromptCode(isPrompting ? null : rm.code);
                              setPromptPasswordVal('');
                            } else {
                              void handleJoinRoom(rm.code);
                            }
                          }}
                          className="h-8 px-3 rounded-lg bg-sky-500/20 hover:bg-sky-500/35 border border-sky-400/45 text-sky-100 text-[11px] font-bold transition whitespace-nowrap"
                        >
                          {rm.isJoined ? (isEn ? 'Return' : 'Войти') : isEn ? 'Fight' : 'В бой'}
                        </button>
                      ) : (
                        <span className="text-[10px] font-bold text-amber-300 px-2 whitespace-nowrap">
                          {isEn ? 'In battle' : 'В бою'}
                        </span>
                      )}
                    </div>
                  </div>

                  {isPrompting && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void handleJoinRoom(rm.code, promptPasswordVal);
                      }}
                      className="pt-2 border-t border-slate-800/80 flex items-center gap-2"
                    >
                      <input
                        type="text"
                        maxLength={24}
                        autoFocus
                        value={promptPasswordVal}
                        onChange={(e) => setPromptPasswordVal(e.target.value)}
                        placeholder={isEn ? 'Enter table password...' : 'Введите пароль стола...'}
                        className="flex-1 h-9 px-2.5 rounded-lg bg-[#0c101b] border border-amber-500/45 outline-none text-xs text-white"
                      />
                      <button
                        type="submit"
                        disabled={!promptPasswordVal.trim() || joiningCode !== null}
                        className="h-9 px-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold"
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
};
