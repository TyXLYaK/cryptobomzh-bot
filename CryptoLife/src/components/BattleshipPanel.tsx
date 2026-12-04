import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Anchor,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Crosshair,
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
} from 'lucide-react';
import {
  BS_ALLOWED_TURN_SEC,
  BS_COL_LABELS_EN,
  BS_COL_LABELS_RU,
  BS_FLEET_LENGTHS,
  BS_GRID_SIZE,
  canPlaceShipOnDraft,
  generateRandomFleet,
  getShipCells,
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
  onPostChatInvite: (channel: 'global' | 'clan', text: string) => void;
  onShareInvite: (text: string) => void;
  notify: (msg: string) => void;
  playSfx: (kind: SoundKind) => void;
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
      return isEn ? 'Online connection required.' : 'Нужна связь с сервером для Морского боя.';
    case 'room_not_found':
    case 'not_found':
      return isEn ? 'Room not found or already closed.' : 'Комната не найдена или уже закрыта.';
    case 'wrong_password':
      return isEn ? 'Wrong room password.' : 'Неверный пароль комнаты.';
    case 'room_full':
      return isEn ? 'Room already has 2 players.' : 'В комнате уже 2 игрока.';
    case 'not_in_room':
      return isEn ? 'You are no longer in this room.' : 'Вы уже вышли из комнаты.';
    case 'not_your_turn':
      return isEn ? 'Wait for your turn!' : 'Сейчас ход соперника!';
    case 'already_shot':
      return isEn ? 'You already fired at this cell.' : 'Вы уже стреляли в эту клетку.';
    case 'invalid_fleet_count':
    case 'invalid_fleet_composition':
    case 'invalid_ship_placement':
      return isEn
        ? 'Place all 10 ships with no ships touching (even diagonally).'
        : 'Расставьте все 10 кораблей так, чтобы они не касались даже углами.';
    default:
      return isEn ? 'Action failed — try again.' : 'Не удалось выполнить действие — попробуйте ещё раз.';
  }
}

function bsPhaseMeta(phase: BattleshipPhase, isMyTurn: boolean, isEn: boolean): { text: string; tone: string } {
  switch (phase) {
    case 'waiting':
      return {
        text: isEn ? 'Waiting for opponent' : 'Ждём соперника',
        tone: 'bg-sky-500/20 border-sky-400/45 text-sky-200',
      };
    case 'placing':
      return {
        text: isEn ? 'Fleet Placement' : 'Расстановка флота',
        tone: 'bg-amber-500/20 border-amber-400/45 text-amber-200',
      };
    case 'playing':
      return isMyTurn
        ? {
            text: isEn ? 'Your Turn — FIRE!' : 'Ваш ход — ОГОНЬ!',
            tone: 'bg-emerald-500/25 border-emerald-400/55 text-emerald-200',
          }
        : {
            text: isEn ? "Opponent's Turn" : 'Ход соперника',
            tone: 'bg-slate-800/90 border-slate-600 text-slate-300',
          };
    case 'finished':
      return {
        text: isEn ? 'Battle Over' : 'Бой окончен',
        tone: 'bg-purple-500/20 border-purple-400/45 text-purple-200',
      };
  }
}

export const BattleshipPanel: React.FC<BattleshipPanelProps> = ({
  state,
  hasOnlineSession,
  hasClan,
  pendingRoomCode = null,
  onClearPendingCode,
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
  const [rulesOpen, setRulesOpen] = useState(false);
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

  // Active room state
  const [room, setRoom] = useState<BattleshipRoomView | null>(null);
  const [displaySecLeft, setDisplaySecLeft] = useState<number>(0);
  const [actionBusy, setActionBusy] = useState(false);
  const [leaveConfirmOpen, setLeaveConfirmOpen] = useState(false);

  // Fleet placement builder state (local draft during 'placing' before locking in)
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

  const loadRoomsList = useCallback(
    async (silent = false) => {
      if (!hasOnlineSession) return;
      if (!silent) setLoadingRooms(true);
      const res = await fetchBattleshipRooms();
      if (!silent) setLoadingRooms(false);
      if (!res) return;
      setRooms(res.rooms);
      setMyRoomCode(res.myRoomCode);
      if (res.myRoomCode && !room && !pendingRoomCode && !autoJoinedOnceRef.current) {
        autoJoinedOnceRef.current = true;
        const r = await fetchBattleshipRoom(res.myRoomCode);
        if (r.ok && r.room) {
          setRoom(r.room);
          setDisplaySecLeft(r.room.secLeft);
        }
      }
    },
    [hasOnlineSession, room, pendingRoomCode]
  );

  // Poll public rooms in browser mode
  useEffect(() => {
    if (!hasOnlineSession || room) return;
    void loadRoomsList(false);
    const id = window.setInterval(() => {
      void loadRoomsList(true);
    }, 6000);
    return () => window.clearInterval(id);
  }, [hasOnlineSession, room, loadRoomsList]);

  // Poll active room every 1.8s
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

  // Reset local placement draft whenever entering 'placing' fresh
  useEffect(() => {
    if (!room) {
      prevStatusKeyRef.current = null;
      return;
    }
    const key = `${room.code}:${room.status}:${room.turnUserId ?? ''}`;
    if (prevStatusKeyRef.current && prevStatusKeyRef.current !== key) {
      if (room.status === 'finished') {
        playSfx(room.winnerUserId === room.me.userId ? 'win' : 'click');
      } else if (room.status === 'placing' && !room.me.myReady && room.me.myShips.length === 0) {
        setDraftShips(generateRandomFleet());
      } else if (room.status === 'playing' && room.me.isMyTurn) {
        playSfx('click');
      }
    }
    prevStatusKeyRef.current = key;
  }, [room?.code, room?.status, room?.turnUserId, room?.winnerUserId, room?.me.userId, room?.me.myReady, room?.me.myShips.length, room?.me.isMyTurn, playSfx]);

  // Handle pending deep-link or chat-invite code
  useEffect(() => {
    if (!pendingRoomCode || !hasOnlineSession) return;
    const clean = sanitizeBattleshipRoomCode(pendingRoomCode);
    onClearPendingCode?.();
    if (!clean || clean.length < 4) return;
    if (room && room.code === clean) return;

    let cancelled = false;
    (async () => {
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
            ? `Room ${clean} requires a password — enter it below.`
            : `Комната ${clean} под паролем — введите пароль ниже.`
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

  // Auto-advance selected ship length when current size is exhausted
  useEffect(() => {
    if ((remainingByLen[selectedLen] || 0) === 0) {
      const next = [4, 3, 2, 1].find((l) => (remainingByLen[l] || 0) > 0);
      if (next) setSelectedLen(next);
    }
  }, [remainingByLen, selectedLen]);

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
      notify(isEn ? 'Enter a valid room code.' : 'Введите корректный код комнаты.');
      return;
    }
    setJoiningCode(code);
    const res = await joinBattleshipRoomRemote(code, passRaw.trim());
    setJoiningCode(null);
    if (res.ok && res.room) {
      playSfx('win');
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

  const handleTapDraftCell = (x: number, y: number) => {
    if (!room || room.me.myReady) return;
    // If tapping an existing ship -> remove it so player can reposition it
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
          ? 'Cannot place here (out of bounds or touching another ship).'
          : 'Сюда нельзя поставить (за полем или касается другого корабля).'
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
      notify(isEn ? `Wait ${left}s before posting again.` : `Подождите ${left}с перед повторным приглашением.`);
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
          ? 'Challenge sent to Clan Chat!'
          : 'Вызов отправлен в чат клана!'
        : isEn
          ? 'Challenge sent to District Chat!'
          : 'Вызов отправлен в общий чат!'
    );
  };

  const handleTelegramShare = () => {
    if (!room) return;
    const link = `https://t.me/CryptoGameLifebot/play?startapp=bs_${room.code}`;
    const text = isEn
      ? `⚓ Challenge you to Battleship 1v1 in CryptoBum! Room code: ${room.code}\n${link}`
      : `⚓ Вызываю тебя на Морской бой 1×1 в КриптоБомж! Код комнаты: ${room.code}\n${link}`;
    onShareInvite(text);
  };

  // Helper to build fast O(1) cell lookup maps
  const buildShipCellSet = (ships: BattleshipShip[]): Set<string> => {
    const s = new Set<string>();
    for (const ship of ships) {
      for (const c of getShipCells(ship)) s.add(`${c.x},${c.y}`);
    }
    return s;
  };
  const buildShotMap = (shots: BattleshipShot[]): Map<string, BattleshipShot['kind']> => {
    const m = new Map<string, BattleshipShot['kind']>();
    for (const sh of shots) m.set(`${sh.x},${sh.y}`, sh.kind);
    return m;
  };

  // ============================================================================
  // RENDER: ACTIVE ROOM
  // ============================================================================
  if (room) {
    const phaseMeta = bsPhaseMeta(room.status, room.me.isMyTurn, isEn);
    const inviteCooldownLeft = Math.max(0, Math.ceil((inviteCooldownUntil - nowSecTick) / 1000));
    const isMatchActive = room.status === 'placing' || room.status === 'playing';
    const lastEvent = isEn ? room.lastEventEn : room.lastEventRu;
    const opponent = room.me.isHost ? room.guest : room.host;
    const selfPlayer = room.me.isHost ? room.host : room.guest;

    const myShipsToShow = room.status === 'placing' && !room.me.myReady ? draftShips : room.me.myShips;
    const myShipSet = buildShipCellSet(myShipsToShow);
    const incomingShotMap = buildShotMap(room.me.incomingShots);
    const myShotMap = buildShotMap(room.me.myShots);
    const revealedEnemyShipSet = buildShipCellSet(room.me.revealedEnemyShips);

    const iWon = room.status === 'finished' && room.winnerUserId === room.me.userId;

    return (
      <div className="space-y-3" data-tour="battleship-table">
        {/* Top Room Header */}
        <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3.5 space-y-2.5">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 space-y-1">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-base leading-none">⚓</span>
                <h2 className="text-sm font-extrabold text-white truncate max-w-[190px] sm:max-w-[260px]">
                  {room.title}
                </h2>
                {room.hasPassword && (
                  <span className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-amber-500/15 border border-amber-400/35 text-[10px] font-bold text-amber-200">
                    <Lock className="w-2.5 h-2.5" />
                  </span>
                )}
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
                <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-[11px] font-bold ${phaseMeta.tone}`}>
                  <span>{phaseMeta.text}</span>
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

            <button
              type="button"
              disabled={actionBusy}
              onClick={() => {
                if (isMatchActive) setLeaveConfirmOpen(true);
                else void executeLeaveRoom();
              }}
              className="h-8 px-2.5 rounded-xl bg-slate-900 hover:bg-rose-950/50 border border-slate-700 hover:border-rose-500/45 text-slate-300 hover:text-rose-200 text-[11px] font-bold flex items-center gap-1 shrink-0 transition"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>{isEn ? 'Leave' : 'Выйти'}</span>
            </button>
          </div>

          {/* Players Score Strip */}
          <div className="grid grid-cols-2 gap-2 pt-1">
            <div
              className={`rounded-xl border px-2.5 py-2 flex items-center justify-between gap-2 ${
                room.status === 'playing' && room.me.isMyTurn
                  ? 'bg-emerald-500/12 border-emerald-400/50'
                  : 'bg-[#070a12] border-slate-800/90'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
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
            </div>

            <div
              className={`rounded-xl border px-2.5 py-2 flex items-center justify-between gap-2 ${
                room.status === 'playing' && !room.me.isMyTurn
                  ? 'bg-sky-500/12 border-sky-400/50'
                  : 'bg-[#070a12] border-slate-800/90'
              }`}
            >
              {opponent ? (
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-7 h-7 rounded-lg bg-slate-900 border border-slate-800 overflow-hidden inline-flex items-center justify-center shrink-0">
                    <AvatarDisplay avatar={opponent.avatar} emojiClassName="text-sm" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-[11px] font-extrabold text-sky-200 truncate">
                      {opponent.nick}
                    </div>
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
                </div>
              ) : (
                <div className="text-[11px] text-slate-500 font-semibold">
                  {isEn ? 'Waiting for 2nd player...' : 'Ждём 2-го игрока...'}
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
                className="flex-1 min-w-[120px] h-8 px-2.5 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 disabled:opacity-50 border border-sky-400/40 text-sky-100 text-[11px] font-bold flex items-center justify-center gap-1.5 transition active:scale-95"
              >
                <Megaphone className="w-3.5 h-3.5 text-sky-300 shrink-0" />
                <span className="truncate">
                  {inviteCooldownLeft > 0
                    ? `${isEn ? 'Wait' : 'Ждать'} ${inviteCooldownLeft}s`
                    : isEn
                      ? 'Invite in Chat'
                      : 'Позвать в общий чат'}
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
                  <span>{isEn ? 'Clan' : 'В клан'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleTelegramShare}
                className="h-8 px-2.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/40 text-emerald-100 text-[11px] font-bold flex items-center justify-center gap-1.5 transition active:scale-95"
              >
                <Share2 className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                <span>{isEn ? 'Share' : 'Telegram'}</span>
              </button>
            </div>
          )}
        </div>

        {/* Last Shot / Status Banner */}
        {lastEvent && (
          <div className="rounded-xl bg-[#0c101b] border border-slate-800/90 px-3 py-2 text-xs text-sky-100 font-medium">
            {lastEvent}
          </div>
        )}

        {/* Winner Banner (Finished) */}
        {room.status === 'finished' && (
          <div
            className={`rounded-2xl border p-4 flex items-center justify-between gap-3 ${
              iWon
                ? 'bg-gradient-to-r from-emerald-950/60 via-[#0c101b] to-teal-950/40 border-emerald-400/50'
                : 'bg-gradient-to-r from-rose-950/55 via-[#0c101b] to-slate-950/50 border-rose-400/45'
            }`}
          >
            <div>
              <div className="text-base font-extrabold text-white flex items-center gap-1.5">
                {iWon ? <Trophy className="w-4 h-4 text-amber-300" /> : <span>⚓</span>}
                <span>
                  {iWon
                    ? isEn
                      ? 'Victory!'
                      : 'Победа!'
                    : isEn
                      ? 'Defeat'
                      : 'Поражение'}
                </span>
              </div>
              <div className="text-[11px] text-slate-300 mt-0.5">
                {room.me.opponentRematchVoted && !room.me.rematchVoted
                  ? isEn
                    ? 'Opponent wants a rematch!'
                    : 'Соперник предлагает реванш!'
                  : room.me.rematchVoted
                    ? isEn
                      ? 'Waiting for opponent to accept rematch...'
                      : 'Ждём согласия соперника на реванш...'
                    : isEn
                      ? 'All enemy ships are now revealed on the radar.'
                      : 'Все корабли соперника теперь открыты на радаре.'}
              </div>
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
                  {room.me.rematchVoted
                    ? isEn
                      ? 'Waiting...'
                      : 'Ждём...'
                    : isEn
                      ? 'Rematch'
                      : 'Реванш'}
                </span>
              </button>
            )}
          </div>
        )}

        {/* PLACING PHASE: Interactive Fleet Builder */}
        {room.status === 'placing' && (
          <div className="rounded-2xl bg-[#0c101b] border border-sky-500/40 p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="text-xs font-extrabold text-white">
                {room.me.myReady
                  ? isEn
                    ? '✅ Fleet locked! Waiting for opponent...'
                    : '✅ Флот готов! Ждём соперника...'
                  : isEn
                    ? `Place your fleet (${draftShips.length}/10)`
                    : `Расставьте флот (${draftShips.length}/10)`}
              </div>
              {!room.me.myReady && (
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
                    <span>{placeDir === 'H' ? (isEn ? 'Horiz' : 'Гориз.') : isEn ? 'Vert' : 'Верт.'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      playSfx('click');
                      setDraftShips([]);
                      setSelectedLen(4);
                    }}
                    title={isEn ? 'Clear board' : 'Очистить поле'}
                    className="h-7 w-7 rounded-lg bg-slate-900 hover:bg-rose-950/50 border border-slate-700 text-slate-400 hover:text-rose-200 flex items-center justify-center"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>

            {!room.me.myReady && (
              <>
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
                <div className="text-[10px] text-slate-400">
                  {isEn
                    ? 'Tap water to place selected ship · Tap a placed ship to remove it.'
                    : 'Нажмите на клетку, чтобы поставить корабль · Нажмите на корабль, чтобы убрать его.'}
                </div>
              </>
            )}

            {/* 10x10 Placement Grid */}
            <div className="max-w-[340px] mx-auto select-none">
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
                          disabled={room.me.myReady}
                          onClick={() => handleTapDraftCell(x, y)}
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

            {!room.me.myReady && (
              <button
                type="button"
                disabled={actionBusy || draftShips.length !== BS_FLEET_LENGTHS.length}
                onClick={() => void handleLockFleet()}
                className="w-full h-10 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 disabled:from-slate-800 disabled:to-slate-800 disabled:text-slate-500 text-slate-950 text-xs font-extrabold flex items-center justify-center gap-1.5 transition active:scale-[0.98]"
              >
                <Check className="w-4 h-4" />
                <span>
                  {draftShips.length === BS_FLEET_LENGTHS.length
                    ? isEn
                      ? 'Ready for Battle!'
                      : 'Готов к бою!'
                    : isEn
                      ? `Place ${BS_FLEET_LENGTHS.length - draftShips.length} more ship(s)`
                      : `Расставьте ещё ${BS_FLEET_LENGTHS.length - draftShips.length} кор.`}
                </span>
              </button>
            )}
          </div>
        )}

        {/* PLAYING & FINISHED PHASE: Enemy Radar + My Fleet Boards */}
        {(room.status === 'playing' || room.status === 'finished') && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* ENEMY RADAR (Target Grid) */}
            <div
              className={`rounded-2xl bg-[#0c101b] border p-3 space-y-2 ${
                room.me.isMyTurn
                  ? 'border-emerald-400/60 shadow-[0_0_20px_rgba(16,185,129,0.12)]'
                  : 'border-slate-800/90'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-white flex items-center gap-1.5">
                  <Crosshair className={`w-3.5 h-3.5 ${room.me.isMyTurn ? 'text-emerald-400' : 'text-slate-400'}`} />
                  <span>{isEn ? 'Enemy Radar' : 'Поле соперника'}</span>
                </span>
                <span className="text-[10px] font-mono-num text-rose-300 font-bold">
                  🚢 {room.me.enemyShipsRemaining}/10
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
                        const clickable = room.status === 'playing' && room.me.isMyTurn && !shot && !actionBusy;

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
                          content = <span className="w-1.5 h-1.5 rounded-full bg-sky-300/70" />;
                        } else if (shot === 'auto_miss') {
                          cellClass = 'bg-slate-950/80 border-slate-800/60';
                          content = <span className="w-1 h-1 rounded-full bg-slate-600" />;
                        } else if (revealedShip && room.status === 'finished') {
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
                            onClick={() => void handleFire(x, y)}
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

            {/* MY FLEET BOARD */}
            <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-slate-200 flex items-center gap-1.5">
                  <Anchor className="w-3.5 h-3.5 text-sky-400" />
                  <span>{isEn ? 'Your Fleet' : 'Ваш флот'}</span>
                </span>
                <span className="text-[10px] font-mono-num text-emerald-300 font-bold">
                  🚢 {room.me.myShipsRemaining}/10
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
                          content = <span className="w-1.5 h-1.5 rounded-full bg-sky-300/70" />;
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
        )}

        {/* 1v1 Room Chat */}
        <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 overflow-hidden flex flex-col">
          <div className="px-3 py-2 bg-[#070a12] border-b border-slate-800 flex items-center justify-between text-[11px] font-bold text-slate-300">
            <span className="flex items-center gap-1.5">
              <MessageSquare className="w-3.5 h-3.5 text-sky-400" />
              <span>{isEn ? 'Duel Chat' : 'Чат боя'}</span>
            </span>
            <span className="text-[10px] text-slate-500 font-mono-num">{room.messages.length}</span>
          </div>

          <div ref={chatFeedRef} className="h-40 overflow-y-auto p-2.5 space-y-1.5 bg-[#080b14]">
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
              placeholder={isEn ? 'Message opponent...' : 'Написать сопернику...'}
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
          title={isEn ? 'Forfeit battle?' : 'Сдаться и выйти из боя?'}
          body={
            isEn
              ? 'Leaving an active duel awards victory to your opponent.'
              : 'Если выйти во время боя, победа будет засчитана сопернику.'
          }
          confirmLabel={isEn ? 'Leave' : 'Выйти'}
          cancelLabel={isEn ? 'Stay' : 'Остаться'}
          onConfirm={() => void executeLeaveRoom()}
          onCancel={() => setLeaveConfirmOpen(false)}
        />
      </div>
    );
  }

  // ============================================================================
  // RENDER: LOBBY BROWSER
  // ============================================================================
  return (
    <div className="space-y-3" data-tour="battleship-lobby">
      {/* Hero Banner */}
      <div className="rounded-2xl bg-gradient-to-br from-sky-950/50 via-[#0c101b] to-indigo-950/45 border border-sky-500/35 p-4 space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="text-xl leading-none">⚓</span>
              <h2 className="text-base font-extrabold text-white tracking-tight">
                {isEn ? 'Battleship 1v1' : 'Морской бой 1×1'}
              </h2>
              <span className="px-2 py-0.5 rounded-md bg-sky-500/20 border border-sky-400/40 text-[10px] font-extrabold text-sky-200">
                10×10
              </span>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              {isEn
                ? 'Classic 10×10 naval duel with manual or 1-tap random fleet placement, fog of war, turn timer, and instant rematch.'
                : 'Классическая дуэль 10×10: расстановка вручную или в 1 клик, туман войны на сервере, таймер хода и мгновенный реванш.'}
            </p>
          </div>
          <button
            type="button"
            disabled={loadingRooms || !hasOnlineSession}
            onClick={() => void loadRoomsList(false)}
            title={isEn ? 'Refresh' : 'Обновить'}
            className="w-8 h-8 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-700 text-slate-300 flex items-center justify-center shrink-0 transition"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingRooms ? 'animate-spin' : ''}`} />
          </button>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={!hasOnlineSession}
            onClick={() => {
              playSfx('click');
              setCreateOpen((v) => !v);
            }}
            className="flex-1 min-w-[140px] h-9 px-3 rounded-xl bg-gradient-to-r from-sky-500 to-indigo-600 hover:from-sky-400 hover:to-indigo-500 disabled:from-slate-800 disabled:to-slate-800 disabled:text-slate-500 text-white text-xs font-extrabold flex items-center justify-center gap-1.5 transition active:scale-[0.98]"
          >
            <Plus className="w-4 h-4" />
            <span>{isEn ? 'Create Duel' : 'Создать стол'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              playSfx('click');
              setRulesOpen((v) => !v);
            }}
            className="h-9 px-3 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-bold flex items-center justify-center gap-1.5"
          >
            <span>{isEn ? 'Rules' : 'Правила'}</span>
            {rulesOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>

        {myRoomCode && (
          <button
            type="button"
            onClick={() => void handleJoinRoom(myRoomCode)}
            className="w-full h-9 px-3 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/50 text-emerald-100 text-xs font-extrabold flex items-center justify-center gap-1.5"
          >
            <span>
              {isEn ? `Return to your duel [${myRoomCode}]` : `Вернуться в ваш бой [${myRoomCode}]`}
            </span>
          </button>
        )}
      </div>

      {!hasOnlineSession && (
        <div className="rounded-2xl bg-amber-950/35 border border-amber-500/40 p-3.5 flex items-start gap-2.5 text-xs text-amber-100">
          <WifiOff className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
          <div>
            <div className="font-bold">
              {isEn ? 'Online server required' : 'Нужно онлайн-подключение'}
            </div>
            <p className="text-[11px] text-amber-200/85 mt-0.5">
              {isEn
                ? 'Multiplayer Battleship connects real players via the server.'
                : 'Онлайн-комнаты Морского боя работают через сервер с реальными соперниками.'}
            </p>
          </div>
        </div>
      )}

      {rulesOpen && (
        <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3.5 space-y-2 text-xs text-slate-300">
          <div className="font-extrabold text-white">
            {isEn ? 'Classic 10×10 Rules' : 'Классические правила 10×10'}
          </div>
          <ul className="space-y-1 text-[11px] text-slate-300 list-disc pl-4">
            <li>
              {isEn
                ? 'Fleet: 1×4, 2×3, 3×2, 4×1 (10 ships, 20 cells). Ships cannot touch even diagonally.'
                : 'Флот: 1 четырёхпалубный, 2 трёхпалубных, 3 двухпалубных и 4 однопалубных. Корабли не касаются даже углами.'}
            </li>
            <li>
              {isEn
                ? 'Hit = shoot again! When a ship sinks, water around it is marked automatically.'
                : 'Попал — стреляешь ещё раз! Когда корабль потоплен, клетки вокруг него отмечаются автоматически.'}
            </li>
            <li>
              {isEn
                ? 'Zero cash bets — pure duel for fun while waiting on the market.'
                : 'Без ставок на баланс — чистая дуэль для отдыха между сделками.'}
            </li>
          </ul>
        </div>
      )}

      {/* Create Room Form */}
      {createOpen && (
        <form
          onSubmit={handleCreateRoom}
          className="rounded-2xl bg-[#0c101b] border border-sky-500/40 p-3.5 space-y-3"
        >
          <div className="text-xs font-extrabold text-white flex items-center gap-1.5">
            <Plus className="w-3.5 h-3.5 text-sky-300" />
            <span>{isEn ? 'New Battleship Table' : 'Новый стол Морского боя'}</span>
          </div>

          <div className="space-y-2">
            <div>
              <label className="block text-[10px] font-bold text-slate-400 mb-1">
                {isEn ? 'Room title' : 'Название комнаты'}
              </label>
              <input
                type="text"
                maxLength={36}
                value={createTitle}
                onChange={(e) => setCreateTitle(e.target.value)}
                placeholder={isEn ? 'Naval Duel' : 'Морской бой'}
                className="w-full h-9 px-3 rounded-xl bg-[#070a12] border border-slate-700 focus:border-sky-400 outline-none text-xs text-white"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] font-bold text-slate-400 mb-1">
                  {isEn ? 'Access' : 'Доступ'}
                </label>
                <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#070a12] border border-slate-800">
                  <button
                    type="button"
                    onClick={() => setCreateIsPublic(true)}
                    className={`h-7 rounded-lg text-[11px] font-bold ${
                      createIsPublic
                        ? 'bg-emerald-500/25 text-emerald-200 border border-emerald-400/45'
                        : 'text-slate-400'
                    }`}
                  >
                    {isEn ? 'Public' : 'Открытая'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setCreateIsPublic(false)}
                    className={`h-7 rounded-lg text-[11px] font-bold ${
                      !createIsPublic
                        ? 'bg-sky-500/25 text-sky-200 border border-sky-400/45'
                        : 'text-slate-400'
                    }`}
                  >
                    {isEn ? 'By code' : 'По коду'}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-bold text-slate-400 mb-1">
                  {isEn ? 'Password (optional)' : 'Пароль (необязательно)'}
                </label>
                <input
                  type="text"
                  maxLength={24}
                  value={createPassword}
                  onChange={(e) => setCreatePassword(e.target.value)}
                  placeholder={isEn ? 'No password' : 'Без пароля'}
                  className="w-full h-9 px-3 rounded-xl bg-[#070a12] border border-slate-700 focus:border-sky-400 outline-none text-xs text-white"
                />
              </div>
            </div>

            <div>
              <label className="block text-[10px] font-bold text-slate-400 mb-1">
                {isEn ? 'Turn timer (sec)' : 'Таймер хода (сек)'}
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                {BS_ALLOWED_TURN_SEC.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setCreateTurnSec(s)}
                    className={`h-8 rounded-lg border text-xs font-mono-num font-bold ${
                      createTurnSec === s
                        ? 'bg-sky-500/25 border-sky-400/50 text-sky-100'
                        : 'bg-[#070a12] border-slate-800 text-slate-400'
                    }`}
                  >
                    {s}с
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="h-9 px-3 rounded-xl bg-slate-900 border border-slate-700 text-slate-300 text-xs font-bold"
            >
              {isEn ? 'Cancel' : 'Отмена'}
            </button>
            <button
              type="submit"
              disabled={submittingCreate || !hasOnlineSession}
              className="flex-1 h-9 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 text-xs font-extrabold"
            >
              {submittingCreate
                ? isEn
                  ? 'Creating...'
                  : 'Создаём...'
                : isEn
                  ? 'Create & Enter'
                  : 'Создать и войти'}
            </button>
          </div>
        </form>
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
          {isEn ? 'Join by room code' : 'Войти по коду комнаты'}
        </div>
        <div className="grid grid-cols-12 gap-2">
          <input
            type="text"
            maxLength={8}
            value={joinCode}
            onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
            placeholder={isEn ? 'CODE' : 'КОД'}
            className="col-span-4 h-9 px-2.5 rounded-xl bg-[#070a12] border border-slate-700 focus:border-sky-400 outline-none text-xs font-mono-num font-bold text-white uppercase"
          />
          <input
            type="text"
            maxLength={24}
            value={joinPassword}
            onChange={(e) => setJoinPassword(e.target.value)}
            placeholder={isEn ? 'Password (if any)' : 'Пароль (если есть)'}
            className="col-span-5 h-9 px-2.5 rounded-xl bg-[#070a12] border border-slate-700 focus:border-sky-400 outline-none text-xs text-white"
          />
          <button
            type="submit"
            disabled={!hasOnlineSession || !joinCode.trim() || joiningCode !== null}
            className="col-span-3 h-9 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 text-xs font-extrabold"
          >
            {joiningCode ? '...' : isEn ? 'Join' : 'Войти'}
          </button>
        </div>
      </form>

      {/* Open Rooms List */}
      <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3.5 space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-extrabold text-white">
            {isEn ? `Open Tables (${rooms.length})` : `Открытые столы (${rooms.length})`}
          </span>
          <span className="text-[10px] text-slate-400">
            {isEn ? '1v1 · No bets' : '1×1 · Без ставок'}
          </span>
        </div>

        {rooms.length === 0 ? (
          <div className="rounded-xl bg-[#070a12] border border-slate-800/80 p-5 text-center space-y-1.5">
            <div className="text-2xl">⚓</div>
            <div className="text-xs font-bold text-slate-200">
              {isEn ? 'No open duels yet' : 'Открытых столов пока нет'}
            </div>
            <p className="text-[11px] text-slate-400">
              {isEn
                ? 'Create a table and challenge someone in District or Clan chat!'
                : 'Создайте стол и бросьте вызов игрокам в общий чат или чат клана!'}
            </p>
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
                        <span className="text-[10px] font-mono-num text-slate-500">#{rm.code}</span>
                      </div>
                      <div className="flex items-center gap-2 text-[10px] text-slate-400 flex-wrap">
                        <span>
                          {isEn ? 'Host:' : 'Хост:'} <b className="text-slate-200">{rm.hostNick}</b>
                        </span>
                        <span className="font-mono-num">👥 {rm.guestUserId ? '2/2' : '1/2'}</span>
                        <span className="font-mono-num">⏱ {rm.turnSec}с</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <span
                        className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${
                          isWaiting
                            ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200'
                            : 'bg-amber-500/15 border-amber-400/35 text-amber-200'
                        }`}
                      >
                        {isWaiting ? (isEn ? 'Open' : 'Ждёт 2-го') : isEn ? 'In Battle' : 'В бою'}
                      </span>

                      {(isWaiting || rm.isJoined) && (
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
                          className="h-7 px-2.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/35 border border-sky-400/45 text-sky-100 text-[11px] font-bold"
                        >
                          {rm.isJoined
                            ? isEn
                              ? 'Return'
                              : 'Вернуться'
                            : isEn
                              ? 'Fight'
                              : 'В бой'}
                        </button>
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
                        placeholder={isEn ? 'Enter room password...' : 'Введите пароль комнаты...'}
                        className="flex-1 h-8 px-2.5 rounded-lg bg-[#0c101b] border border-amber-500/45 outline-none text-xs text-white"
                      />
                      <button
                        type="submit"
                        disabled={!promptPasswordVal.trim() || joiningCode !== null}
                        className="h-8 px-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold"
                      >
                        {isEn ? 'Enter' : 'ОК'}
                      </button>
                    </form>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
