import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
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
  Moon,
  Play,
  Plus,
  RefreshCw,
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
  WifiOff,
  X,
  Zap,
} from 'lucide-react';
import {
  acquireWsTopics,
  isWsConnected,
  onWsEvent,
  onWsStatusChange,
} from '../utils/wsClient';
import {
  buildMafiaRolePool,
  isMafiaTeamRole,
  MAFIA_ALLOWED_DISCUSS_SEC,
  MAFIA_ALLOWED_ENTRY_FEE,
  MAFIA_ALLOWED_NIGHT_SEC,
  MAFIA_MIN_PLAYERS,
  MAFIA_ROLES,
  sanitizeMafiaRoomCode,
  type MafiaChatChannel,
  type MafiaPhase,
  type MafiaRoleId,
  type MafiaRoomSummary,
  type MafiaRoomView,
} from '../core/mafia';
import type { GameState } from '../types/game';
import {
  createMafiaRoomRemote,
  fetchMafiaRoom,
  fetchMafiaRooms,
  joinMafiaRoomRemote,
  kickMafiaPlayerRemote,
  leaveMafiaRoomRemote,
  restartMafiaRoomRemote,
  sendMafiaChatRemote,
  startMafiaGameRemote,
  submitMafiaNightActionRemote,
  submitMafiaVoteRemote,
  toggleMafiaReadyRemote,
  type MinigameCashSync,
} from '../utils/api/minigamesApi';
import type { FriendEntry } from '../utils/api/socialApi';
import type { SoundKind } from '../utils/soundFx';
import { buildTelegramMiniAppLink } from '../utils/telegram';
import { AvatarDisplay } from './AvatarDisplay';
import { ConfirmDialog } from './ConfirmDialog';
import { InviteFriendsModal } from './InviteFriendsModal';

export interface MafiaPanelProps {
  state: GameState;
  hasOnlineSession: boolean;
  hasClan: boolean;
  pendingRoomCode?: string | null;
  friends?: FriendEntry[];
  onRefreshFriends?: () => void;
  onClearPendingCode?: () => void;
  onMatchFinished?: (won: boolean) => void;
  onMatchActiveChange?: (active: boolean) => void;
  onSyncCashEconomy?: (eco: MinigameCashSync) => void;
  onPostChatInvite: (channel: 'global' | 'clan', text: string) => void;
  onShareInvite: (text: string) => void;
  notify: (msg: string) => void;
  playSfx: (kind: SoundKind, extra?: { mult?: number }) => void;
}

const ROLE_ORDER: MafiaRoleId[] = ['citizen', 'scammer', 'don', 'sheriff', 'doctor', 'blocker'];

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

function mapMafiaError(code: string | undefined, isEn: boolean): string {
  switch (code) {
    case 'offline':
      return isEn ? 'Online connection required for multiplayer Mafia.' : 'Нужна связь с сервером для комнат Мафии.';
    case 'room_not_found':
    case 'not_found':
      return isEn ? 'Room not found or already closed.' : 'Комната не найдена или уже закрыта.';
    case 'wrong_password':
      return isEn ? 'Wrong room password.' : 'Неверный пароль комнаты.';
    case 'room_full':
      return isEn ? 'Room is already full.' : 'В комнате нет свободных мест.';
    case 'game_already_started':
    case 'already_started':
      return isEn ? 'Match already started in this room.' : 'Партия в этой комнате уже началась.';
    case 'need_min_players':
    case 'not_enough_players':
      return isEn
        ? `At least ${MAFIA_MIN_PLAYERS} players are needed to start.`
        : `Для старта нужно минимум ${MAFIA_MIN_PLAYERS} игроков.`;
    case 'host_only':
      return isEn ? 'Only the room host can do this.' : 'Это может сделать только создатель комнаты.';
    case 'not_in_room':
      return isEn ? 'You are no longer in this room.' : 'Вы уже вышли из этой комнаты.';
    case 'cannot_target_self':
      return isEn ? 'You cannot target yourself.' : 'Нельзя выбрать самого себя.';
    case 'cannot_target_teammate':
      return isEn ? 'You cannot attack a fellow Scammer.' : 'Нельзя атаковать своего подельника.';
    case 'same_target_twice':
      return isEn
        ? 'You cannot pick the same player two nights in a row.'
        : 'Нельзя выбирать одного и того же игрока 2 ночи подряд.';
    case 'invalid_target':
      return isEn ? 'Target player is not eligible.' : 'Этого игрока нельзя выбрать.';
    case 'night_silence':
      return isEn ? 'City sleeps at night — public chat is quiet.' : 'Ночью город спит — общий чат закрыт.';
    case 'ghosts_use_ghost_chat':
      return isEn ? 'Eliminated players speak in Ghost Chat.' : 'Выбывшие игроки общаются в чате призраков.';
    case 'mafia_chat_forbidden':
      return isEn
        ? 'Mafia chat is open to alive Mafia at night.'
        : 'Чат Мафии открыт живым скамерам ночью.';
    case 'ghost_chat_forbidden':
      return isEn
        ? 'Ghost chat is only for eliminated players during a match.'
        : 'Чат призраков доступен только выбывшим во время партии.';
    case 'insufficient_balance':
      return isEn
        ? 'Not enough cash for the table stake.'
        : 'Недостаточно средств на балансе для ставки стола.';
    case 'rate_limited':
      return isEn ? 'Too fast — wait a moment.' : 'Слишком часто — подождите пару секунд.';
    default:
      return isEn ? 'Action failed — try again.' : 'Не удалось выполнить действие — попробуйте ещё раз.';
  }
}

function phaseLabel(phase: MafiaPhase, roundNum: number, isEn: boolean): { text: string; tone: string } {
  switch (phase) {
    case 'lobby':
      return {
        text: isEn ? 'Lobby' : 'Лобби | Набор',
        tone: 'bg-indigo-500/20 border-indigo-400/45 text-indigo-200',
      };
    case 'role_reveal':
      return {
        text: isEn ? 'Role Reveal' : 'Раздача ролей',
        tone: 'bg-purple-500/20 border-purple-400/45 text-purple-200',
      };
    case 'night':
      return {
        text: isEn ? `Night ${roundNum}` : `Ночь ${roundNum}`,
        tone: 'bg-slate-800/90 border-indigo-400/50 text-indigo-200',
      };
    case 'day_discuss':
      return {
        text: isEn ? `Day ${roundNum} | Debate` : `День ${roundNum} | Обсуждение`,
        tone: 'bg-amber-500/20 border-amber-400/45 text-amber-200',
      };
    case 'day_vote':
      return {
        text: isEn ? `Day ${roundNum} | Vote` : `День ${roundNum} | Голосование`,
        tone: 'bg-rose-500/20 border-rose-400/50 text-rose-200',
      };
    case 'finished':
      return {
        text: isEn ? 'Match Over' : 'Финал партии',
        tone: 'bg-emerald-500/20 border-emerald-400/45 text-emerald-200',
      };
  }
}

const MafiaPanelInner: React.FC<MafiaPanelProps> = ({
  state,
  hasOnlineSession,
  hasClan,
  pendingRoomCode = null,
  friends = [],
  onRefreshFriends,
  onClearPendingCode,
  onMatchFinished,
  onMatchActiveChange,
  onSyncCashEconomy,
  onPostChatInvite,
  onShareInvite,
  notify,
  playSfx,
}) => {
  const isEn = state.lang === 'en';

  // Lobby browser state
  const [rooms, setRooms] = useState<MafiaRoomSummary[]>([]);
  const [myRoomCode, setMyRoomCode] = useState<string | null>(null);
  const [loadingRooms, setLoadingRooms] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [helpTab, setHelpTab] = useState<'roles' | 'rules'>('roles');
  const [createOpen, setCreateOpen] = useState(false);
  const [createAdvancedOpen, setCreateAdvancedOpen] = useState(false);
  const [inviteFriendsOpen, setInviteFriendsOpen] = useState(false);

  // Create room form state
  const [createTitle, setCreateTitle] = useState(isEn ? 'Crypto Mafia' : 'Крипто-Мафия');
  const [createIsPublic, setCreateIsPublic] = useState(true);
  const [createPassword, setCreatePassword] = useState('');
  const [createMaxPlayers, setCreateMaxPlayers] = useState(8);
  const [createEntryFee, setCreateEntryFee] = useState<number>(0);
  const [createDiscussSec, setCreateDiscussSec] = useState<number>(60);
  const [createNightSec, setCreateNightSec] = useState<number>(25);
  const [createRevealOnDeath, setCreateRevealOnDeath] = useState(true);
  const [submittingCreate, setSubmittingCreate] = useState(false);

  // Join by code / password state
  const [joinCode, setJoinCode] = useState('');
  const [joinPassword, setJoinPassword] = useState('');
  const [joiningCode, setJoiningCode] = useState<string | null>(null);
  const [passwordPromptRoomCode, setPasswordPromptRoomCode] = useState<string | null>(null);
  const [promptPasswordValue, setPromptPasswordValue] = useState('');

  // Active room state
  const [room, setRoom] = useState<MafiaRoomView | null>(null);
  const [displaySecLeft, setDisplaySecLeft] = useState<number>(0);
  const [hideRole, setHideRole] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [leaveConfirmOpen, setLeaveConfirmOpen] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);

  // Room chat state
  const [chatTab, setChatTab] = useState<'public' | 'mafia' | 'ghost'>('public');
  const [chatInput, setChatInput] = useState('');
  const [sendingChat, setSendingChat] = useState(false);
  const [inviteCooldownUntil, setInviteCooldownUntil] = useState<number>(0);
  const [nowSecTick, setNowSecTick] = useState<number>(() => Date.now());
  const [wsLive, setWsLive] = useState<boolean>(() => isWsConnected());

  useEffect(() => onWsStatusChange(setWsLive), []);

  const isInActiveRoom = Boolean(room);
  useEffect(() => {
    onMatchActiveChange?.(isInActiveRoom);
    return () => {
      onMatchActiveChange?.(false);
    };
  }, [isInActiveRoom, onMatchActiveChange]);

  const chatFeedRef = useRef<HTMLDivElement | null>(null);
  const prevPhaseRef = useRef<string | null>(null);
  const prevAliveCountRef = useRef<number | null>(null);
  const autoJoinedOnceRef = useRef(false);
  const recordedMatchesRef = useRef<Set<string>>(new Set());

  const loadRoomsList = useCallback(
    async (silent = false) => {
      if (!hasOnlineSession) return;
      if (!silent) setLoadingRooms(true);
      const res = await fetchMafiaRooms();
      if (!silent) setLoadingRooms(false);
      if (!res) return;
      setRooms(res.rooms);
      setMyRoomCode(res.myRoomCode);
      // If user is already seated in a room and no pending invite overrides it, auto-enter on initial load
      if (res.myRoomCode && !room && !pendingRoomCode && !autoJoinedOnceRef.current) {
        autoJoinedOnceRef.current = true;
        const r = await fetchMafiaRoom(res.myRoomCode);
        if (r.ok && r.room) {
          setRoom(r.room);
          setDisplaySecLeft(r.room.secLeft);
        }
      }
    },
    [hasOnlineSession, room, pendingRoomCode]
  );

  // Refresh rooms list when in browser mode (WS live + slow fallback)
  useEffect(() => {
    if (!hasOnlineSession || room) return;
    void loadRoomsList(false);
    const release = acquireWsTopics(['rooms:mafia']);
    const offEvt = onWsEvent((evt) => {
      if (evt.type === 'rooms_dirty' && evt.game === 'mafia') {
        void loadRoomsList(true);
      }
    });
    const id = window.setInterval(() => {
      void loadRoomsList(true);
    }, wsLive ? 25_000 : 6000);
    return () => {
      release();
      offEvt();
      window.clearInterval(id);
    };
  }, [hasOnlineSession, room, wsLive, loadRoomsList]);

  // Active room WS pushes + fallback polling (10s if WS live, 2s otherwise)
  useEffect(() => {
    if (!hasOnlineSession || !room?.code) return;
    const code = room.code;
    let alive = true;
    let inFlight = false;
    let queued = false;
    const poll = async () => {
      if (inFlight) {
        queued = true;
        return;
      }
      inFlight = true;
      try {
        const res = await fetchMafiaRoom(code);
        if (!alive) return;
        if (res.ok && res.room) {
          setRoom(res.room);
          setDisplaySecLeft(res.room.secLeft);
          if (res.myEconomy) onSyncCashEconomy?.(res.myEconomy);
        } else if (res.error === 'not_in_room' || res.error === 'room_not_found' || res.error === 'not_found') {
          setRoom(null);
          setMyRoomCode(null);
          notify(mapMafiaError(res.error, isEn));
          void loadRoomsList(true);
        }
      } finally {
        inFlight = false;
        if (queued && alive) {
          queued = false;
          void poll();
        }
      }
    };
    const release = acquireWsTopics([`mafia:${code}`]);
    const offEvt = onWsEvent((evt) => {
      if (evt.type === 'room_dirty' && evt.game === 'mafia' && evt.code === code) {
        void poll();
      }
    });
    const id = window.setInterval(() => {
      void poll();
    }, wsLive ? 10_000 : 2000);
    return () => {
      alive = false;
      release();
      offEvt();
      window.clearInterval(id);
    };
  }, [hasOnlineSession, room?.code, wsLive, isEn, notify, loadRoomsList]);

  // Smooth local 1s countdown & cooldown tick
  useEffect(() => {
    const id = window.setInterval(() => {
      setNowSecTick(Date.now());
      setDisplaySecLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  // React to phase transitions: SFX + smart chat channel switching
  useEffect(() => {
    if (!room) {
      prevPhaseRef.current = null;
      prevAliveCountRef.current = null;
      return;
    }
    const phaseKey = `${room.code}:${room.status}:${room.roundNum}:${room.me.alive ? 1 : 0}`;
    if (prevPhaseRef.current && prevPhaseRef.current !== phaseKey) {
      if (room.status === 'finished') {
        const isMaf = isMafiaTeamRole(room.me.role);
        const won = (room.winner === 'mafia' && isMaf) || (room.winner === 'town' && !isMaf);
        playSfx(won ? 'win' : 'loss');
        const matchKey = `mafia:${room.code}:${room.roundNum}:${room.winner}:${room.history.length}`;
        if ((room.winner === 'town' || room.winner === 'mafia') && !recordedMatchesRef.current.has(matchKey)) {
          recordedMatchesRef.current.add(matchKey);
          onMatchFinished?.(won);
        }
      } else if (prevAliveCountRef.current !== null && room.aliveCount < prevAliveCountRef.current) {
        playSfx('mafia_eliminated');
      } else if (room.status === 'night' || room.status === 'role_reveal') {
        playSfx('mafia_deal');
      } else if (room.status === 'day_discuss') {
        playSfx('mafia_day');
      } else if (room.status === 'day_vote') {
        playSfx('mafia_vote');
      } else {
        playSfx('nav');
      }
    }
    prevPhaseRef.current = phaseKey;
    prevAliveCountRef.current = room.aliveCount;

    const isMafia = isMafiaTeamRole(room.me.role);
    if (room.status === 'lobby' || room.status === 'finished') {
      if (chatTab === 'ghost' || (chatTab === 'mafia' && room.status === 'lobby')) {
        setChatTab('public');
      }
    } else if (!room.me.alive) {
      if (chatTab !== 'ghost') setChatTab('ghost');
    } else if (room.status === 'night') {
      if (isMafia && chatTab !== 'mafia') setChatTab('mafia');
    } else if (room.status === 'day_discuss' || room.status === 'day_vote') {
      if (chatTab !== 'public') setChatTab('public');
    }
  }, [room?.code, room?.status, room?.roundNum, room?.me.alive, room?.me.role]); // eslint-disable-line react-hooks/exhaustive-deps

  // Handle pending deep-link / chat-invite room code
  useEffect(() => {
    if (!pendingRoomCode || !hasOnlineSession) return;
    const clean = sanitizeMafiaRoomCode(pendingRoomCode);
    onClearPendingCode?.();
    if (!clean || clean.length < 4) return;
    if (room && room.code === clean) return;

    let cancelled = false;
    (async () => {
      setJoiningCode(clean);
      const res = await joinMafiaRoomRemote(clean, '');
      if (cancelled) return;
      setJoiningCode(null);
      if (res.ok && res.room) {
        playSfx('nav');
        setRoom(res.room);
        setDisplaySecLeft(res.room.secLeft);
        setMyRoomCode(res.room.code);
      } else if (res.error === 'wrong_password') {
        playSfx('error');
        setJoinCode(clean);
        notify(
          isEn
            ? `Room ${clean} requires a password — enter it below.`
            : `Комната ${clean} под паролем — введите пароль ниже.`
        );
      } else {
        playSfx('error');
        setJoinCode(clean);
        notify(mapMafiaError(res.error, isEn));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [pendingRoomCode, hasOnlineSession]); // eslint-disable-line react-hooks/exhaustive-deps

  // Auto-scroll room chat when new messages arrive
  const visibleMessages = useMemo(() => {
    if (!room) return [];
    return room.messages.filter((m) => {
      if (chatTab === 'public') return m.channel === 'public' || m.channel === 'system';
      if (chatTab === 'mafia') return m.channel === 'mafia';
      return m.channel === 'ghost';
    });
  }, [room, chatTab]);

  useEffect(() => {
    if (chatFeedRef.current) {
      chatFeedRef.current.scrollTop = chatFeedRef.current.scrollHeight;
    }
  }, [visibleMessages.length, chatTab]);

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hasOnlineSession || submittingCreate) return;
    setSubmittingCreate(true);
    const res = await createMafiaRoomRemote({
      title: createTitle.trim() || (isEn ? 'Crypto Mafia' : 'Крипто-Мафия'),
      isPublic: createIsPublic,
      password: createPassword.trim(),
      maxPlayers: createMaxPlayers,
      discussSec: createDiscussSec,
      nightSec: createNightSec,
      revealRoleOnDeath: createRevealOnDeath,
      entryFeeUsd: createEntryFee,
    });
    setSubmittingCreate(false);
    if (res.ok && res.room) {
      playSfx('mafia_deal');
      if (res.myEconomy) onSyncCashEconomy?.(res.myEconomy);
      setRoom(res.room);
      setDisplaySecLeft(res.room.secLeft);
      setMyRoomCode(res.room.code);
      setCreateOpen(false);
      setCreatePassword('');
      notify(isEn ? `Room ${res.room.code} created!` : `Комната ${res.room.code} создана!`);
    } else {
      playSfx('error');
      notify(mapMafiaError(res.error, isEn));
    }
  };

  const handleJoinRoom = async (codeRaw: string, passRaw = '') => {
    const code = sanitizeMafiaRoomCode(codeRaw);
    if (!code || code.length < 4) {
      playSfx('error');
      notify(isEn ? 'Enter a valid room code.' : 'Введите корректный код комнаты.');
      return;
    }
    setJoiningCode(code);
    const res = await joinMafiaRoomRemote(code, passRaw.trim());
    setJoiningCode(null);
    if (res.ok && res.room) {
      playSfx('nav');
      setRoom(res.room);
      setDisplaySecLeft(res.room.secLeft);
      setMyRoomCode(res.room.code);
      setJoinCode('');
      setJoinPassword('');
      setPasswordPromptRoomCode(null);
      setPromptPasswordValue('');
    } else {
      playSfx('error');
      notify(mapMafiaError(res.error, isEn));
    }
  };

  const handleQuickMatch = async () => {
    if (!hasOnlineSession || submittingCreate || joiningCode !== null) return;
    setSubmittingCreate(true);
    try {
      const listRes = await fetchMafiaRooms();
      const latest = listRes?.ok && listRes.rooms ? listRes.rooms : rooms;
      if (listRes?.ok && listRes.rooms) setRooms(listRes.rooms);

      const rejoined = latest.find((rm) => rm.isJoined);
      if (rejoined) {
        const res = await joinMafiaRoomRemote(rejoined.code, '');
        if (res.ok && res.room) {
          playSfx('nav');
          setRoom(res.room);
          setDisplaySecLeft(res.room.secLeft);
          setMyRoomCode(res.room.code);
          return;
        }
      }

      const candidates = latest
        .filter(
          (rm) =>
            rm.status === 'lobby' &&
            !rm.hasPassword &&
            rm.playerCount < rm.maxPlayers &&
            (rm.entryFeeUsd || 0) <= state.balance
        )
        .sort((a, b) => b.playerCount - a.playerCount);

      if (candidates.length > 0) {
        const best = candidates[0];
        const res = await joinMafiaRoomRemote(best.code, '');
        if (res.ok && res.room) {
          playSfx('nav');
          setRoom(res.room);
          setDisplaySecLeft(res.room.secLeft);
          setMyRoomCode(res.room.code);
          notify(
            isEn
              ? `Quick Match: joined "${best.title}"!`
              : `Быстрый подбор: зашли за стол «${best.title}»!`
          );
          return;
        }
      }

      const res = await createMafiaRoomRemote({
        title: isEn ? 'Quick Crypto Mafia' : 'Быстрая Крипто-Мафия',
        isPublic: true,
        password: '',
        maxPlayers: 6,
        discussSec: 60,
        nightSec: 30,
        revealRoleOnDeath: true,
      });
      if (res.ok && res.room) {
        playSfx('mafia_deal');
        setRoom(res.room);
        setDisplaySecLeft(res.room.secLeft);
        setMyRoomCode(res.room.code);
        notify(
          isEn
            ? `No open table — created public room [${res.room.code}]!`
            : `Открытых столов не было — создан публичный стол [${res.room.code}]!`
        );
      } else {
        playSfx('error');
        notify(mapMafiaError(res.error, isEn));
      }
    } finally {
      setSubmittingCreate(false);
    }
  };

  const executeLeaveRoom = async () => {
    if (!room) return;
    setLeaveConfirmOpen(false);
    setActionBusy(true);
    const code = room.code;
    await leaveMafiaRoomRemote(code);
    setActionBusy(false);
    playSfx('cancel');
    setRoom(null);
    setMyRoomCode(null);
    void loadRoomsList(false);
  };

  const handleToggleReady = async () => {
    if (!room || actionBusy) return;
    setActionBusy(true);
    const res = await toggleMafiaReadyRemote(room.code);
    setActionBusy(false);
    if (res.ok && res.room) {
      const nowReady =
        res.room.status === 'day_discuss' ? res.room.me.readyToVote : res.room.me.isReady;
      playSfx(nowReady ? 'click' : 'cancel');
      setRoom(res.room);
      setDisplaySecLeft(res.room.secLeft);
    } else {
      playSfx('error');
      notify(mapMafiaError(res.error, isEn));
    }
  };

  const handleKick = async (targetUserId: number) => {
    if (!room || actionBusy) return;
    setActionBusy(true);
    const res = await kickMafiaPlayerRemote(room.code, targetUserId);
    setActionBusy(false);
    if (res.ok && res.room) {
      playSfx('cancel');
      setRoom(res.room);
      setDisplaySecLeft(res.room.secLeft);
    } else {
      playSfx('error');
      notify(mapMafiaError(res.error, isEn));
    }
  };

  const handleStartGame = async () => {
    if (!room || actionBusy) return;
    setActionBusy(true);
    const res = await startMafiaGameRemote(room.code);
    setActionBusy(false);
    if (res.ok && res.room) {
      playSfx('mafia_deal');
      if (res.myEconomy) onSyncCashEconomy?.(res.myEconomy);
      setRoom(res.room);
      setDisplaySecLeft(res.room.secLeft);
      setHideRole(false);
    } else {
      playSfx('error');
      notify(mapMafiaError(res.error, isEn));
    }
  };

  const handleRestartRoom = async () => {
    if (!room || actionBusy) return;
    setActionBusy(true);
    const res = await restartMafiaRoomRemote(room.code);
    setActionBusy(false);
    if (res.ok && res.room) {
      playSfx('mafia_deal');
      if (res.myEconomy) onSyncCashEconomy?.(res.myEconomy);
      setRoom(res.room);
      setDisplaySecLeft(res.room.secLeft);
      setChatTab('public');
    } else {
      playSfx('error');
      notify(mapMafiaError(res.error, isEn));
    }
  };

  const handleNightAction = async (targetUserId: number) => {
    if (!room || actionBusy) return;
    setActionBusy(true);
    const res = await submitMafiaNightActionRemote(room.code, targetUserId);
    setActionBusy(false);
    if (res.ok && res.room) {
      playSfx('mafia_vote');
      if (res.myEconomy) onSyncCashEconomy?.(res.myEconomy);
      setRoom(res.room);
      setDisplaySecLeft(res.room.secLeft);
    } else {
      playSfx('error');
      notify(mapMafiaError(res.error, isEn));
    }
  };

  const handleVote = async (targetUserId: number) => {
    if (!room || actionBusy) return;
    setActionBusy(true);
    const res = await submitMafiaVoteRemote(room.code, targetUserId);
    setActionBusy(false);
    if (res.ok && res.room) {
      playSfx('mafia_vote');
      if (res.myEconomy) onSyncCashEconomy?.(res.myEconomy);
      setRoom(res.room);
      setDisplaySecLeft(res.room.secLeft);
    } else {
      playSfx('error');
      notify(mapMafiaError(res.error, isEn));
    }
  };

  const handleSendRoomChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!room || sendingChat) return;
    const text = chatInput.trim();
    if (!text) return;
    setSendingChat(true);
    const res = await sendMafiaChatRemote(room.code, chatTab, text);
    setSendingChat(false);
    if (res.ok && res.room) {
      playSfx('chat');
      setChatInput('');
      setRoom(res.room);
      setDisplaySecLeft(res.room.secLeft);
    } else {
      playSfx('error');
      notify(mapMafiaError(res.error, isEn));
    }
  };

  const handleCopyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      playSfx('copy');
      notify(isEn ? `Room code ${code} copied!` : `Код комнаты ${code} скопирован!`);
    } catch {
      notify(isEn ? `Room code: ${code}` : `Код комнаты: ${code}`);
    }
  };

  const handleBroadcastInvite = (channel: 'global' | 'clan') => {
    if (!room) return;
    if (Date.now() < inviteCooldownUntil) {
      const left = Math.ceil((inviteCooldownUntil - Date.now()) / 1000);
      notify(
        isEn
          ? `Wait ${left}s before posting another invite.`
          : `Подождите ${left}с перед повторным приглашением.`
      );
      return;
    }
    const lockTag = room.hasPassword ? (isEn ? ' 🔒(pass)' : ' 🔒(пароль)') : '';
    const msg = isEn
      ? `[MAFIA_INVITE:${room.code}] 🎭 Crypto Mafia "${room.title}" (${room.players.length}/${room.maxPlayers})${lockTag} — join us!`
      : `[MAFIA_INVITE:${room.code}] 🎭 Собираю Крипто-Мафию «${room.title}» (${room.players.length}/${room.maxPlayers})${lockTag} — залетайте!`;
    onPostChatInvite(channel, msg);
    setInviteCooldownUntil(Date.now() + 20_000);
    playSfx('chat');
    notify(
      channel === 'clan'
        ? isEn
          ? 'Invite sent to Clan Chat!'
          : 'Приглашение отправлено в чат клана!'
        : isEn
          ? 'Invite sent to District Chat!'
          : 'Приглашение отправлено в общий чат!'
    );
  };

  const handleTelegramShare = () => {
    if (!room) return;
    const link = buildTelegramMiniAppLink(`mafia_${room.code}`);
    const lockNote = room.hasPassword
      ? isEn
        ? ' (ask me for the password)'
        : ' (пароль спроси у меня)'
      : '';
    const text = isEn
      ? `🎭 Join my Crypto Mafia room "${room.title}"! Code: ${room.code}${lockNote}\n${link}`
      : `🎭 Залетай в мою комнату Крипто-Мафии «${room.title}»! Код: ${room.code}${lockNote}\n${link}`;
    onShareInvite(text);
  };

  // Shared Overlay Modal for Roles, Balance & Mechanics (opened via compact "?" button)
  const mafiaHelpOverlay = helpOpen && (
    <div
      onClick={(e) => e.target === e.currentTarget && setHelpOpen(false)}
      className="fixed inset-0 z-[75] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full sm:max-w-md max-h-[84vh] rounded-t-3xl sm:rounded-2xl bg-[#0c101b] border border-rose-500/45 flex flex-col overflow-hidden shadow-2xl">
        <div className="px-4 py-3 bg-[#070a12] border-b border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-extrabold text-sm text-white">
            <span>🎭</span>
            <span>{isEn ? 'Crypto Mafia Guide' : 'Механика Крипто-Мафии'}</span>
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

        <div className="px-3.5 pt-3 pb-2 bg-[#070a12] border-b border-slate-800/80 grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => setHelpTab('roles')}
            className={`h-8 rounded-lg text-xs font-bold border transition ${
              helpTab === 'roles'
                ? 'bg-rose-500/20 border-rose-400/50 text-rose-100'
                : 'bg-[#0c101b] border-slate-800 text-slate-400'
            }`}
          >
            {isEn ? '6 Roles' : '6 ролей'}
          </button>
          <button
            type="button"
            onClick={() => setHelpTab('rules')}
            className={`h-8 rounded-lg text-xs font-bold border transition ${
              helpTab === 'rules'
                ? 'bg-indigo-500/20 border-indigo-400/50 text-indigo-100'
                : 'bg-[#0c101b] border-slate-800 text-slate-400'
            }`}
          >
            {isEn ? 'Phases & Balance' : 'Фазы и баланс'}
          </button>
        </div>

        <div className="p-3.5 space-y-2.5 overflow-y-auto text-xs">
          {helpTab === 'roles' ? (
            <div className="space-y-2">
              {ROLE_ORDER.map((rid) => {
                const r = MAFIA_ROLES[rid];
                const isMyRole = room?.me.role === rid;
                return (
                  <div
                    key={rid}
                    className={`rounded-xl border p-2.5 space-y-1 ${
                      isMyRole
                        ? 'bg-amber-500/12 border-amber-400/60'
                        : r.team === 'mafia'
                          ? 'bg-rose-950/20 border-rose-500/30'
                          : 'bg-[#070a12] border-slate-800/90'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-white">
                        {r.icon} {isEn ? r.enTitle : r.ruTitle}
                        {isMyRole ? (isEn ? ' | You' : ' | Вы') : ''}
                      </span>
                      <span
                        className={`text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded ${
                          r.team === 'mafia'
                            ? 'bg-rose-500/20 text-rose-200'
                            : 'bg-emerald-500/15 text-emerald-200'
                        }`}
                      >
                        {r.team === 'mafia'
                          ? isEn
                            ? 'Mafia'
                            : 'Мафия'
                          : isEn
                            ? 'Town'
                            : 'Мирные'}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-300 leading-snug">
                      {isEn ? r.enDesc : r.ruDesc}
                    </p>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="rounded-xl bg-[#070a12] border border-slate-800/90 p-3 space-y-1">
                <div className="font-bold text-indigo-300">{isEn ? 'Night Phase' : 'Ночная фаза'}</div>
                <p className="text-[11px] text-slate-300 leading-relaxed">
                  {isEn
                    ? 'Public chat sleeps. Scammers coordinate in secret Mafia Chat, Hacker inspects, Admin shields, and DDoSer blocks one player.'
                    : 'Общий чат спит. Скамеры общаются в тайном чате Мафии, Белый Хакер проверяет, Админ защищает, а ДДоСер блокирует ночной ход цели.'}
                </p>
              </div>
              <div className="rounded-xl bg-[#070a12] border border-slate-800/90 p-3 space-y-1">
                <div className="font-bold text-amber-300">{isEn ? 'Day & Voting' : 'День и голосование'}</div>
                <p className="text-[11px] text-slate-300 leading-relaxed">
                  {isEn
                    ? 'Debate in chat (majority "Vote now" skips timer), then vote to ban a suspect or skip. Eliminated players move to Ghost Chat.'
                    : 'Обсуждайте подозреваемых (большинство «К голосу» ускоряет переход), затем голосуйте за изгнание или пропуск. Выбывшие переходят в Чат призраков.'}
                </p>
              </div>
              <div className="rounded-xl bg-[#070a12] border border-slate-800/90 p-3 space-y-1.5">
                <div className="font-bold text-slate-200">
                  {isEn ? 'Role balance (5–10 players)' : 'Баланс ролей (5–10 игроков)'}
                </div>
                <div className="grid grid-cols-2 gap-1.5 text-[10px] text-slate-400">
                  {[5, 6, 7, 8, 9, 10].map((n) => {
                    const pool = buildMafiaRolePool(n);
                    const icons = pool.map((id) => MAFIA_ROLES[id].icon).join('');
                    return (
                      <div
                        key={n}
                        className="px-2 py-1 rounded-lg bg-slate-900/80 border border-slate-800 flex items-center justify-between gap-1"
                      >
                        <span className="font-mono-num font-bold text-slate-200">{n}:</span>
                        <span className="truncate">{icons}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );

  // ============================================================================
  // RENDER: ACTIVE ROOM VIEW
  // ============================================================================
  if (room) {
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
    const isMatchActive = room.status !== 'lobby' && room.status !== 'finished';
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
                  onClick={() => void handleCopyCode(room.code)}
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
              <button
                type="button"
                onClick={() => {
                  playSfx('nav');
                  setHelpTab('roles');
                  setHelpOpen(true);
                }}
                aria-label={isEn ? 'Guide' : 'Правила'}
                className="w-8 h-8 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 flex items-center justify-center transition"
              >
                <HelpCircle className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => {
                  if (isMatchActive) {
                    setLeaveConfirmOpen(true);
                  } else {
                    void executeLeaveRoom();
                  }
                }}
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
                onClick={() => handleBroadcastInvite('global')}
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
                  setInviteFriendsOpen(true);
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
                  onClick={() => handleBroadcastInvite('clan')}
                  className="h-8 px-2 sm:px-2.5 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 disabled:opacity-50 border border-sky-400/40 text-sky-100 text-[11px] font-bold flex items-center justify-center gap-1 shrink-0 whitespace-nowrap transition active:scale-95"
                >
                  <Shield className="w-3.5 h-3.5 text-sky-300 shrink-0" />
                  <span>{isEn ? 'Clan' : 'Клан'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleTelegramShare}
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
                  onClick={() => void handleRestartRoom()}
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
                    setHelpTab('roles');
                    setHelpOpen(true);
                  }}
                  aria-label={isEn ? 'Role details' : 'Описание роли'}
                  className="w-7 h-7 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-slate-700 text-slate-300 flex items-center justify-center"
                >
                  <HelpCircle className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setHideRole((v) => !v)}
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
                  onClick={() => setHistoryOpen((v) => !v)}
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
                onClick={() => void handleToggleReady()}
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
                onClick={() => void handleVote(0)}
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
                        onClick={() => void handleKick(p.userId)}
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
                          onClick={() => void handleNightAction(p.userId)}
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
                        onClick={() => void handleVote(p.userId)}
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
                onClick={() => void handleToggleReady()}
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
                  onClick={() => void handleStartGame()}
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
                onClick={() => setChatTab('public')}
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
                  onClick={() => setChatTab('mafia')}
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
                  onClick={() => setChatTab('ghost')}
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
            onSubmit={handleSendRoomChat}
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
                onChange={(e) => setChatInput(e.target.value)}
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

        <ConfirmDialog
          open={leaveConfirmOpen}
          title={isEn ? 'Leave active match?' : 'Выйти из активной партии?'}
          body={
            isEn
              ? 'The game is in progress. If you leave now, your seat will be eliminated.'
              : 'Партия ещё идёт. Если выйти сейчас, вы выбываете из текущей игры.'
          }
          confirmLabel={isEn ? 'Leave' : 'Выйти'}
          cancelLabel={isEn ? 'Stay' : 'Остаться'}
          onConfirm={() => void executeLeaveRoom()}
          onCancel={() => setLeaveConfirmOpen(false)}
        />
        <InviteFriendsModal
          open={inviteFriendsOpen}
          lang={state.lang}
          game="mafia"
          roomCode={room.code}
          roomTitle={room.title}
          friends={friends}
          onRefreshFriends={onRefreshFriends}
          notify={notify}
          playSfx={playSfx}
          onClose={() => setInviteFriendsOpen(false)}
        />
        {mafiaHelpOverlay}
      </div>
    );
  }

  // ============================================================================
  // RENDER: LOBBY BROWSER VIEW
  // ============================================================================
  const createTableModal = createOpen && (
    <div
      onClick={(e) => e.target === e.currentTarget && setCreateOpen(false)}
      className="fixed inset-0 z-[75] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <form
        onSubmit={handleCreateRoom}
        className="w-full sm:max-w-md max-h-[88vh] rounded-t-3xl sm:rounded-2xl bg-[#0c101b] border border-rose-500/45 flex flex-col overflow-hidden shadow-2xl unlock-enter"
      >
        <div className="sm:hidden pt-2 pb-0.5 bg-[#070a12] flex justify-center">
          <span className="w-10 h-1 rounded-full bg-slate-600/70" />
        </div>
        <div className="px-4 py-3 bg-[#070a12] border-b border-slate-800/90 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="text-lg leading-none shrink-0">🎭</span>
            <div className="min-w-0">
              <div className="font-extrabold text-[15px] text-white leading-tight truncate">
                {isEn ? 'New Mafia Table' : 'Новый стол | Мафия'}
              </div>
              <div className="text-xs text-slate-400 font-mono-num truncate">
                {createMaxPlayers} {isEn ? 'seats' : 'мест'} | {createEntryFee > 0 ? `$${createEntryFee}` : isEn ? 'Free' : 'Бесплатно'} |{' '}
                {createIsPublic ? (isEn ? 'Public' : 'Открытый') : isEn ? 'Private' : 'По коду'}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              playSfx('cancel');
              setCreateOpen(false);
            }}
            aria-label={isEn ? 'Close' : 'Закрыть'}
            className="w-9 h-9 rounded-xl bg-slate-800/90 hover:bg-slate-700 text-slate-300 flex items-center justify-center shrink-0 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3.5 space-y-3 overflow-y-auto custom-scroll">
          {/* 3 Clean Quick Presets */}
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                {
                  id: 'blitz',
                  icon: '⚡',
                  ru: 'Блиц',
                  en: 'Blitz',
                  sub: '6 | 45с',
                  enSub: '6 | 45s',
                  seats: 6,
                  discuss: 45,
                  night: 20,
                  pub: true,
                },
                {
                  id: 'classic',
                  icon: '🎭',
                  ru: 'Классика',
                  en: 'Classic',
                  sub: '8 | 60с',
                  enSub: '8 | 60s',
                  seats: 8,
                  discuss: 60,
                  night: 25,
                  pub: true,
                },
                {
                  id: 'friends',
                  icon: '🔐',
                  ru: 'С друзьями',
                  en: 'Friends',
                  sub: 'По коду',
                  enSub: 'Private',
                  seats: 8,
                  discuss: 60,
                  night: 25,
                  pub: false,
                },
              ] as const
            ).map((p) => {
              const active =
                createMaxPlayers === p.seats &&
                createDiscussSec === p.discuss &&
                createNightSec === p.night &&
                createIsPublic === p.pub;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    playSfx('click');
                    setCreateMaxPlayers(p.seats);
                    setCreateDiscussSec(p.discuss);
                    setCreateNightSec(p.night);
                    setCreateIsPublic(p.pub);
                  }}
                  className={`min-h-[52px] px-2 py-2 rounded-xl border text-center transition active:scale-[0.98] ${
                    active
                      ? 'bg-rose-500/18 border-rose-400/65 text-rose-100'
                      : 'bg-[#070a12] border-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <div className="text-xs font-extrabold truncate">
                    {p.icon} {isEn ? p.en : p.ru}
                  </div>
                  <div className="text-[11px] opacity-80 font-mono-num truncate mt-0.5">
                    {isEn ? p.enSub : p.sub}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Entry Stake ($0 / $5 / $25) */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs font-bold">
              <span className="text-slate-300">💵 {isEn ? 'Table Stake' : 'Ставка с игрока'}</span>
              <span className="font-mono-num text-amber-300">
                {createEntryFee > 0
                  ? isEn
                    ? `Pot up to $${createEntryFee * createMaxPlayers}`
                    : `Банк до $${createEntryFee * createMaxPlayers}`
                  : isEn
                    ? 'Friendly ($0)'
                    : 'Без ставок'}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {MAFIA_ALLOWED_ENTRY_FEE.map((fee) => {
                const active = createEntryFee === fee;
                const canAfford = state.balance >= fee;
                return (
                  <button
                    key={fee}
                    type="button"
                    disabled={!canAfford}
                    onClick={() => {
                      playSfx('click');
                      setCreateEntryFee(fee);
                    }}
                    className={`min-h-[46px] px-2 py-1.5 rounded-xl border flex flex-col items-center justify-center gap-0.5 transition active:scale-[0.98] disabled:opacity-40 ${
                      active
                        ? 'bg-amber-500/20 border-amber-400/65 text-amber-100'
                        : 'bg-[#070a12] border-slate-800 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    <span className="text-[13px] font-extrabold font-mono-num leading-none">
                      {fee === 0 ? (isEn ? 'Free' : 'Без $') : `$${fee}`}
                    </span>
                    <span className="text-[11px] opacity-75 leading-none">
                      {fee === 0
                        ? isEn
                          ? 'Practice'
                          : 'Обычный'
                        : !canAfford
                          ? isEn
                            ? 'Low cash'
                            : 'Мало $'
                          : isEn
                            ? 'Winners split'
                            : 'Делят банк'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Table Size */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs font-bold">
              <span className="text-slate-300">{isEn ? 'Players' : 'Игроков за столом'}</span>
              <span className="font-mono-num text-indigo-300">
                {createMaxPlayers} {isEn ? 'seats' : 'мест'}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {[
                { n: 6, ru: '1 мафия', en: '1 Mafia' },
                { n: 8, ru: '2 мафии', en: '2 Mafia' },
                { n: 10, ru: '3 мафии', en: '3 Mafia' },
              ].map((opt) => (
                <button
                  key={opt.n}
                  type="button"
                  onClick={() => {
                    playSfx('click');
                    setCreateMaxPlayers(opt.n);
                  }}
                  className={`min-h-[46px] px-2 py-1.5 rounded-xl border flex flex-col items-center justify-center gap-0.5 transition active:scale-[0.98] ${
                    createMaxPlayers === opt.n
                      ? 'bg-indigo-500/20 border-indigo-400/65 text-indigo-100'
                      : 'bg-[#070a12] border-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <span className="text-[13px] font-extrabold font-mono-num leading-none">{opt.n}</span>
                  <span className="text-[11px] opacity-80 leading-none">{isEn ? opt.en : opt.ru}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Collapsible Extra Settings (Timers, Access, Role Reveal, Title, Password) */}
          <div className="rounded-xl bg-[#070a12] border border-slate-800/90 overflow-hidden">
            <button
              type="button"
              onClick={() => {
                playSfx('nav');
                setCreateAdvancedOpen((v) => !v);
              }}
              className="w-full min-h-[42px] px-3 py-2 flex items-center justify-between gap-2 text-left hover:bg-slate-900/60 transition"
            >
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-xs font-extrabold text-slate-200">
                  {isEn ? 'More options' : 'Доп. настройки'}
                </span>
                <span className="text-[11px] text-slate-400 font-mono-num truncate">
                  {createDiscussSec}/{createNightSec}{isEn ? 's' : 'с'} |{' '}
                  {createIsPublic ? (isEn ? 'Public' : 'Открытый') : isEn ? 'Private' : 'По коду'}
                </span>
              </div>
              <ChevronDown
                className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${
                  createAdvancedOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {createAdvancedOpen && (
              <div className="px-3 pb-3 pt-2 border-t border-slate-800/80 space-y-2.5">
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <div className="text-[11px] font-bold text-slate-400">
                      ☀️ {isEn ? 'Day (sec)' : 'День (сек)'}
                    </div>
                    <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#0c101b] border border-slate-800">
                      {MAFIA_ALLOWED_DISCUSS_SEC.map((s) => (
                        <button
                          key={s}
                          type="button"
                          onClick={() => {
                            playSfx('click');
                            setCreateDiscussSec(s);
                          }}
                          className={`min-h-[34px] rounded-lg border text-xs font-mono-num font-extrabold transition ${
                            createDiscussSec === s
                              ? 'bg-amber-500/20 border-amber-400/60 text-amber-100'
                              : 'border-transparent text-slate-400 hover:text-white'
                          }`}
                        >
                          {s}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="space-y-1">
                    <div className="text-[11px] font-bold text-slate-400">
                      🌙 {isEn ? 'Night (sec)' : 'Ночь (сек)'}
                    </div>
                    <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#0c101b] border border-slate-800">
                      {MAFIA_ALLOWED_NIGHT_SEC.map((s) => (
                        <button
                          key={s}
                          type="button"
                          onClick={() => {
                            playSfx('click');
                            setCreateNightSec(s);
                          }}
                          className={`min-h-[34px] rounded-lg border text-xs font-mono-num font-extrabold transition ${
                            createNightSec === s
                              ? 'bg-purple-500/20 border-purple-400/60 text-purple-100'
                              : 'border-transparent text-slate-400 hover:text-white'
                          }`}
                        >
                          {s}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={createIsPublic}
                    onClick={() => {
                      playSfx('toggle');
                      setCreateIsPublic((v) => !v);
                    }}
                    className={`min-h-[42px] px-2.5 py-1.5 rounded-xl border flex items-center justify-between gap-2 text-left transition ${
                      createIsPublic
                        ? 'bg-emerald-500/12 border-emerald-500/45 text-white'
                        : 'bg-[#0c101b] border-purple-400/45 text-purple-100'
                    }`}
                  >
                    <span className="text-xs font-bold truncate">
                      {createIsPublic ? (isEn ? 'Public' : 'Открытый') : isEn ? 'Private' : 'По коду'}
                    </span>
                    <span
                      className={`w-8 h-4.5 rounded-full p-0.5 flex items-center transition-colors shrink-0 ${
                        createIsPublic ? 'bg-emerald-500 justify-end' : 'bg-purple-500/70 justify-start'
                      }`}
                    >
                      <span className="w-3.5 h-3.5 rounded-full bg-white shadow" />
                    </span>
                  </button>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={createRevealOnDeath}
                    onClick={() => {
                      playSfx('toggle');
                      setCreateRevealOnDeath((v) => !v);
                    }}
                    className={`min-h-[42px] px-2.5 py-1.5 rounded-xl border flex items-center justify-between gap-2 text-left transition ${
                      createRevealOnDeath
                        ? 'bg-rose-500/14 border-rose-400/50 text-white'
                        : 'bg-[#0c101b] border-slate-800 text-slate-400'
                    }`}
                  >
                    <span className="text-xs font-bold truncate">
                      {isEn ? 'Reveal roles' : 'Вскрывать роли'}
                    </span>
                    <span
                      className={`w-8 h-4.5 rounded-full p-0.5 flex items-center transition-colors shrink-0 ${
                        createRevealOnDeath ? 'bg-rose-500 justify-end' : 'bg-slate-700 justify-start'
                      }`}
                    >
                      <span className="w-3.5 h-3.5 rounded-full bg-white shadow" />
                    </span>
                  </button>
                </div>

                <div className={createIsPublic ? '' : 'grid grid-cols-2 gap-2'}>
                  <input
                    type="text"
                    maxLength={40}
                    value={createTitle}
                    onChange={(e) => setCreateTitle(e.target.value)}
                    placeholder={isEn ? 'Table name (optional)' : 'Название стола (необяз.)'}
                    className="w-full min-h-[40px] px-3 rounded-xl bg-[#0c101b] border border-slate-800 focus:border-rose-400 outline-none text-xs text-white placeholder:text-slate-500 transition"
                  />
                  {!createIsPublic && (
                    <input
                      type="text"
                      maxLength={24}
                      value={createPassword}
                      onChange={(e) => setCreatePassword(e.target.value)}
                      placeholder={isEn ? 'Password (opt.)' : 'Пароль (необяз.)'}
                      className="w-full min-h-[40px] px-3 rounded-xl bg-[#0c101b] border border-slate-800 focus:border-rose-400 outline-none text-xs text-white placeholder:text-slate-500 transition"
                    />
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="px-4 py-3 bg-[#070a12] border-t border-slate-800 flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              playSfx('cancel');
              setCreateOpen(false);
            }}
            className="min-h-[44px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 text-xs font-bold transition"
          >
            {isEn ? 'Cancel' : 'Отмена'}
          </button>
          <button
            type="submit"
            disabled={submittingCreate || !hasOnlineSession || state.balance < createEntryFee}
            className="flex-1 min-h-[44px] px-4 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 disabled:from-slate-800 disabled:to-slate-800 disabled:text-slate-500 text-slate-950 text-[13px] font-extrabold transition active:scale-[0.98]"
          >
            {submittingCreate
              ? isEn
                ? 'Creating...'
                : 'Создаём...'
              : createEntryFee > 0
                ? isEn
                  ? `Create Table ($${createEntryFee})`
                  : `Создать стол ($${createEntryFee})`
                : isEn
                  ? 'Create Table ($0)'
                  : 'Создать стол'}
          </button>
        </div>
      </form>
    </div>
  );

  return (
    <div className="space-y-2.5" data-tour="mafia-lobby">
      {/* Unified Compact Control + Code-Entry Card */}
      <div className="rounded-2xl bg-[#0c101b] border border-rose-500/35 p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-lg leading-none shrink-0">🎭</span>
            <h2 className="text-sm font-extrabold text-white tracking-tight truncate">
              {isEn ? 'Crypto Mafia' : 'Крипто-Мафия'}
            </h2>
            <span className="text-[11px] font-mono-num text-rose-300/85 font-bold shrink-0">5–10</span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                playSfx('nav');
                setHelpTab('roles');
                setHelpOpen(true);
              }}
              aria-label={isEn ? 'Roles & Rules' : 'Роли и правила'}
              className="w-8 h-8 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 flex items-center justify-center transition"
            >
              <HelpCircle className="w-4 h-4" />
            </button>
            <button
              type="button"
              disabled={loadingRooms || !hasOnlineSession}
              onClick={() => void loadRoomsList(false)}
              title={isEn ? 'Refresh rooms' : 'Обновить список'}
              className="w-8 h-8 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 flex items-center justify-center transition"
            >
              <RefreshCw className={`w-4 h-4 ${loadingRooms ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={!hasOnlineSession || submittingCreate || joiningCode !== null}
            onClick={() => void handleQuickMatch()}
            className="h-10 px-2.5 sm:px-3 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 disabled:from-slate-800 disabled:to-slate-800 disabled:text-slate-500 text-slate-950 text-xs font-black flex items-center justify-center gap-1.5 transition active:scale-[0.98] min-w-0"
          >
            <Zap className="w-4 h-4 shrink-0" />
            <span className="truncate">{isEn ? 'Quick Match' : 'Быстрый подбор'}</span>
          </button>
          <button
            type="button"
            disabled={!hasOnlineSession}
            onClick={() => {
              playSfx('nav');
              setCreateOpen(true);
            }}
            className="h-10 px-2.5 sm:px-3 rounded-xl bg-gradient-to-r from-rose-500 to-purple-600 hover:from-rose-400 hover:to-purple-500 disabled:from-slate-800 disabled:to-slate-800 disabled:text-slate-500 text-white text-xs font-extrabold flex items-center justify-center gap-1.5 transition active:scale-[0.98] min-w-0"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span className="truncate">{isEn ? 'Create Table' : 'Создать стол'}</span>
          </button>
        </div>

        {myRoomCode && (
          <button
            type="button"
            onClick={() => void handleJoinRoom(myRoomCode)}
            className="w-full h-9 px-3 rounded-xl bg-emerald-500/18 hover:bg-emerald-500/28 border border-emerald-400/50 text-emerald-100 text-xs font-extrabold flex items-center justify-center gap-1.5 transition"
          >
            <span>
              {isEn
                ? `Return to table #${myRoomCode}`
                : `Вернуться за стол #${myRoomCode}`}
            </span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        )}

        {/* Inline Join by Code Bar */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleJoinRoom(joinCode, joinPassword);
          }}
          className="pt-2 border-t border-slate-800/80 flex items-center gap-1.5"
        >
          <input
            type="text"
            maxLength={8}
            value={joinCode}
            onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
            placeholder={isEn ? 'CODE' : 'КОД'}
            className="w-20 sm:w-28 h-9 px-2.5 rounded-xl bg-[#070a12] border border-slate-700/90 focus:border-rose-400 outline-none text-xs font-mono-num font-bold text-white uppercase placeholder:text-slate-500 shrink-0"
          />
          <input
            type="text"
            maxLength={24}
            value={joinPassword}
            onChange={(e) => setJoinPassword(e.target.value)}
            placeholder={isEn ? 'Password (opt.)' : 'Пароль (необяз.)'}
            className="flex-1 min-w-0 h-9 px-2.5 rounded-xl bg-[#070a12] border border-slate-700/90 focus:border-rose-400 outline-none text-xs text-white placeholder:text-slate-500"
          />
          <button
            type="submit"
            disabled={!hasOnlineSession || !joinCode.trim() || joiningCode !== null}
            className="h-9 px-3 rounded-xl bg-rose-500/20 hover:bg-rose-500/35 disabled:bg-slate-800 border border-rose-400/45 disabled:border-slate-700 text-rose-100 disabled:text-slate-500 text-xs font-extrabold flex items-center gap-1 shrink-0 transition active:scale-95"
          >
            <span>{joiningCode ? '...' : isEn ? 'Join' : 'Войти'}</span>
            {!joiningCode && <ArrowRight className="w-3.5 h-3.5" />}
          </button>
        </form>
      </div>

      {/* Offline Notice */}
      {!hasOnlineSession && (
        <div className="rounded-xl bg-amber-950/35 border border-amber-500/40 px-3 py-2 flex items-center gap-2 text-xs text-amber-100">
          <WifiOff className="w-4 h-4 text-amber-300 shrink-0" />
          <span className="font-semibold">
            {isEn ? 'Online server required for Mafia.' : 'Для столов Мафии нужно подключение к серверу.'}
          </span>
        </div>
      )}

      {/* Compact Open Public Rooms List */}
      <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-2.5 space-y-1.5">
        <div className="flex items-center justify-between gap-2 px-1">
          <span className="text-xs font-extrabold text-white">
            {isEn ? 'Open Tables' : 'Открытые столы'}
          </span>
          <span className="text-[11px] font-mono-num text-slate-400 font-bold">{rooms.length}</span>
        </div>

        {rooms.length === 0 ? (
          <div className="rounded-xl bg-[#070a12] border border-slate-800/80 py-4 px-3 text-center text-xs font-semibold text-slate-400">
            {isEn ? 'No open tables yet.' : 'Открытых столов пока нет.'}
          </div>
        ) : (
          <div className="space-y-1.5">
            {rooms.map((rm) => {
              const isLobby = rm.status === 'lobby';
              const isPrompting = passwordPromptRoomCode === rm.code;
              const secUnit = isEn ? 's' : 'с';
              return (
                <div
                  key={rm.code}
                  className="rounded-xl bg-[#070a12] border border-slate-800/90 hover:border-slate-700/90 px-2.5 py-2 space-y-1.5 transition"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          title={isLobby ? (isEn ? 'Open' : 'Набор') : isEn ? 'Playing' : 'В игре'}
                          className={`w-2 h-2 rounded-full shrink-0 ${
                            isLobby ? 'bg-emerald-400' : 'bg-amber-400'
                          }`}
                        />
                        <span className="text-xs font-extrabold text-white truncate">
                          {rm.title}
                        </span>
                        {rm.hasPassword && <Lock className="w-3 h-3 text-amber-300 shrink-0" />}
                        <span className="text-[10px] font-mono-num text-slate-500 shrink-0">
                          #{rm.code}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 text-[11px] text-slate-400 font-mono-num flex-wrap leading-tight">
                        <span className="text-slate-300 font-sans font-semibold truncate max-w-[115px]">
                          {rm.hostNick}
                        </span>
                        <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
                        <span>{rm.playerCount}/{rm.maxPlayers}</span>
                        {(rm.entryFeeUsd || 0) > 0 && (
                          <>
                            <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
                            <span className="text-amber-300 font-extrabold">${rm.entryFeeUsd}</span>
                          </>
                        )}
                        <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
                        <span>{rm.discussSec}{secUnit}/{rm.nightSec}{secUnit}</span>
                      </div>
                    </div>

                    {(isLobby || rm.isJoined) ? (
                      <button
                        type="button"
                        disabled={joiningCode !== null}
                        onClick={() => {
                          if (rm.hasPassword && !rm.isJoined) {
                            setPasswordPromptRoomCode(isPrompting ? null : rm.code);
                            setPromptPasswordValue('');
                          } else {
                            void handleJoinRoom(rm.code);
                          }
                        }}
                        className="h-8 px-2.5 rounded-lg bg-rose-500/18 hover:bg-rose-500/32 border border-rose-400/45 text-rose-100 text-[11px] font-extrabold flex items-center gap-1 shrink-0 whitespace-nowrap transition active:scale-95"
                      >
                        <span>
                          {rm.isJoined
                            ? isEn
                              ? 'Return'
                              : 'Вернуться'
                            : isEn
                              ? 'Join'
                              : 'Войти'}
                        </span>
                        <ArrowRight className="w-3 h-3" />
                      </button>
                    ) : (
                      <span className="text-[10px] font-bold text-amber-300/90 px-1.5 shrink-0 whitespace-nowrap">
                        {isEn ? 'Playing' : 'Идёт'}
                      </span>
                    )}
                  </div>

                  {isPrompting && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void handleJoinRoom(rm.code, promptPasswordValue);
                      }}
                      className="pt-1.5 border-t border-slate-800/80 flex items-center gap-1.5"
                    >
                      <input
                        type="text"
                        maxLength={24}
                        autoFocus
                        value={promptPasswordValue}
                        onChange={(e) => setPromptPasswordValue(e.target.value)}
                        placeholder={isEn ? 'Table password...' : 'Пароль стола...'}
                        className="flex-1 h-8 px-2.5 rounded-lg bg-[#0c101b] border border-amber-500/45 outline-none text-xs text-white"
                      />
                      <button
                        type="submit"
                        disabled={!promptPasswordValue.trim() || joiningCode !== null}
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
      {createTableModal}
      {mafiaHelpOverlay}
    </div>
  );
};

export const MafiaPanel = React.memo(MafiaPanelInner, (prev, next) => (
  prev.state.lang === next.state.lang &&
  prev.state.balance === next.state.balance &&
  prev.hasOnlineSession === next.hasOnlineSession &&
  prev.hasClan === next.hasClan &&
  prev.pendingRoomCode === next.pendingRoomCode &&
  prev.friends === next.friends
));
