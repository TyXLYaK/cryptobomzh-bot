import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  acquireWsTopics,
  isWsConnected,
  onWsEvent,
  onWsStatusChange,
} from '../utils/wsClient';
import {
  isMafiaTeamRole,
  sanitizeMafiaRoomCode,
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
import type { InviteShareCardParams } from '../utils/shareCard';
import { ConfirmDialog } from './ConfirmDialog';
import { InviteFriendsModal } from './InviteFriendsModal';
import type { MinimizedMinigameRoom } from '../hooks/useMinimizedMinigameRoom';
import { mapMafiaError } from './mafia/mafiaHelpers';
import { MafiaLobbyView } from './mafia/MafiaLobbyView';
import { MafiaHelpModal } from './mafia/MafiaHelpModal';
import { MafiaActiveRoomView } from './mafia/MafiaActiveRoomView';
import { MafiaCreateTableModal } from './mafia/MafiaCreateTableModal';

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
  onMinimizeRoom?: (info: Omit<MinimizedMinigameRoom, 'started'>) => void;
  onRoomActiveCode?: (code: string) => void;
  onSyncCashEconomy?: (eco: MinigameCashSync) => void;
  onPostChatInvite: (channel: 'global' | 'clan', text: string) => void;
  onShareInvite: (text: string, card?: InviteShareCardParams) => void;
  notify: (msg: string) => void;
  playSfx: (kind: SoundKind, extra?: { mult?: number }) => void;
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
  onMinimizeRoom,
  onRoomActiveCode,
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

  const isInActiveRoom = Boolean(room && room.status !== 'lobby' && room.status !== 'finished');
  useEffect(() => {
    onMatchActiveChange?.(isInActiveRoom);
    return () => {
      onMatchActiveChange?.(false);
    };
  }, [isInActiveRoom, onMatchActiveChange]);

  useEffect(() => {
    if (room?.code) onRoomActiveCode?.(room.code);
  }, [room?.code, onRoomActiveCode]);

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
    onShareInvite(room.code, {
      kind: 'mafia',
      lang: state.lang,
      title: room.title,
      subtitle: isEn ? 'Crypto Mafia Lobby' : 'Лобби Крипто-Мафии',
      code: room.code,
      heroValue: room.code,
      badges: [
        `👥 ${room.players.length}/${room.maxPlayers}`,
        room.hasPassword
          ? isEn
            ? '🔒 Password'
            : '🔒 По паролю'
          : isEn
            ? '🔓 Open'
            : '🔓 Открытый стол',
      ],
      fileName: `cryptohobo-mafia-${room.code.toLowerCase()}.png`,
      startParam: `mafia_${room.code}`,
      buttonText: isEn ? '🎭 Join Table' : '🎭 Войти в Мафию',
    });
  };

  // Shared Overlay Modal for Roles, Balance & Mechanics (opened via compact "?" button)
  const mafiaHelpOverlay = helpOpen && (
    <MafiaHelpModal
      isEn={isEn}
      helpTab={helpTab}
      setHelpTab={setHelpTab}
      myRole={room?.me.role}
      onClose={() => setHelpOpen(false)}
    />
  );

  // ============================================================================
  // RENDER: ACTIVE ROOM VIEW
  // ============================================================================
  if (room) {
    const isMatchActive = room.status !== 'lobby' && room.status !== 'finished';
    return (
      <MafiaActiveRoomView
        room={room}
        isEn={isEn}
        hasClan={hasClan}
        displaySecLeft={displaySecLeft}
        hideRole={hideRole}
        historyOpen={historyOpen}
        actionBusy={actionBusy}
        chatTab={chatTab}
        chatInput={chatInput}
        sendingChat={sendingChat}
        inviteCooldownUntil={inviteCooldownUntil}
        nowSecTick={nowSecTick}
        visibleMessages={visibleMessages}
        chatFeedRef={chatFeedRef}
        canMinimize={Boolean(onMinimizeRoom)}
        onMinimize={() => {
          autoJoinedOnceRef.current = true;
          onMinimizeRoom?.({
            game: 'mafia',
            code: room.code,
            title: room.title,
            playerCount: room.players.length,
            maxPlayers: room.maxPlayers,
          });
          setRoom(null);
        }}
        onOpenHelp={() => {
          setHelpTab('roles');
          setHelpOpen(true);
        }}
        onRequestLeave={() => {
          if (isMatchActive) {
            setLeaveConfirmOpen(true);
          } else {
            void executeLeaveRoom();
          }
        }}
        onCopyCode={(code) => void handleCopyCode(code)}
        onBroadcastInvite={handleBroadcastInvite}
        onOpenInviteFriends={() => setInviteFriendsOpen(true)}
        onTelegramShare={handleTelegramShare}
        onRestartRoom={() => void handleRestartRoom()}
        onToggleHideRole={() => setHideRole((v) => !v)}
        onToggleHistory={() => setHistoryOpen((v) => !v)}
        onToggleReady={() => void handleToggleReady()}
        onVote={(targetUserId) => void handleVote(targetUserId)}
        onKick={(targetUserId) => void handleKick(targetUserId)}
        onNightAction={(targetUserId) => void handleNightAction(targetUserId)}
        onStartGame={() => void handleStartGame()}
        onSetChatTab={setChatTab}
        onSetChatInput={setChatInput}
        onSendRoomChat={handleSendRoomChat}
        playSfx={playSfx}
        overlays={
          <>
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
          </>
        }
      />
    );
  }

  // ============================================================================
  // RENDER: LOBBY BROWSER VIEW
  // ============================================================================
  const createTableModal = createOpen && (
    <MafiaCreateTableModal
      isEn={isEn}
      hasOnlineSession={hasOnlineSession}
      balance={state.balance}
      submittingCreate={submittingCreate}
      createTitle={createTitle}
      createIsPublic={createIsPublic}
      createPassword={createPassword}
      createMaxPlayers={createMaxPlayers}
      createEntryFee={createEntryFee}
      createDiscussSec={createDiscussSec}
      createNightSec={createNightSec}
      createRevealOnDeath={createRevealOnDeath}
      createAdvancedOpen={createAdvancedOpen}
      onSetCreateTitle={setCreateTitle}
      onSetCreateIsPublic={setCreateIsPublic}
      onSetCreatePassword={setCreatePassword}
      onSetCreateMaxPlayers={setCreateMaxPlayers}
      onSetCreateEntryFee={setCreateEntryFee}
      onSetCreateDiscussSec={setCreateDiscussSec}
      onSetCreateNightSec={setCreateNightSec}
      onSetCreateRevealOnDeath={setCreateRevealOnDeath}
      onToggleCreateAdvanced={() => setCreateAdvancedOpen((v) => !v)}
      onClose={() => setCreateOpen(false)}
      onSubmit={handleCreateRoom}
      playSfx={playSfx}
    />
  );

  return (
    <MafiaLobbyView
      isEn={isEn}
      hasOnlineSession={hasOnlineSession}
      loadingRooms={loadingRooms}
      submittingCreate={submittingCreate}
      joiningCode={joiningCode}
      myRoomCode={myRoomCode}
      joinCode={joinCode}
      joinPassword={joinPassword}
      rooms={rooms}
      passwordPromptRoomCode={passwordPromptRoomCode}
      promptPasswordValue={promptPasswordValue}
      onSetJoinCode={setJoinCode}
      onSetJoinPassword={setJoinPassword}
      onSetPasswordPromptRoomCode={setPasswordPromptRoomCode}
      onSetPromptPasswordValue={setPromptPasswordValue}
      onOpenHelp={() => {
        setHelpTab('roles');
        setHelpOpen(true);
      }}
      onRefreshRooms={() => void loadRoomsList(false)}
      onQuickMatch={() => void handleQuickMatch()}
      onOpenCreate={() => setCreateOpen(true)}
      onJoinRoom={(code, password) => void handleJoinRoom(code, password)}
      playSfx={playSfx}
      createTableModal={createTableModal}
      mafiaHelpOverlay={mafiaHelpOverlay}
    />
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
