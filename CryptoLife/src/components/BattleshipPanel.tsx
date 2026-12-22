import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bot,
  ChevronDown,
  Clock,
  Copy,
  HelpCircle,
  Lock,
  LogOut,
  Megaphone,
  MessageSquare,
  Minimize2,
  RefreshCw,
  RotateCcw,
  Send,
  Share2,
  Shield,
  Trophy,
  UserPlus,
  X,
} from 'lucide-react';
import {
  acquireWsTopics,
  isWsConnected,
  onWsEvent,
  onWsStatusChange,
} from '../utils/wsClient';
import {
  applyBattleshipSalvo,
  applyBattleshipShot,
  applyBattleshipSonar,
  BS_ALLOWED_ENTRY_FEE,
  BS_ALLOWED_TURN_SEC,
  BS_COL_LABELS_EN,
  BS_COL_LABELS_RU,
  BS_FLEET_LENGTHS,
  canPlaceShipOnDraft,
  countRemainingShips,
  createDefaultBattleshipSkills,
  formatBattleshipCoord,
  generateRandomFleet,
  getBattleshipSkillCells,
  getShipCells,
  pickBotBattleshipAction,
  sanitizeBattleshipRoomCode,
  type BattleshipDir,
  type BattleshipPhase,
  type BattleshipRoomSummary,
  type BattleshipRoomView,
  type BattleshipShip,
  type BattleshipShot,
  type BattleshipSkillCharges,
  type BattleshipSkillId,
  type BattleshipSonarScan,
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
  useBattleshipSkillRemote,
  type MinigameCashSync,
} from '../utils/api/minigamesApi';
import type { FriendEntry } from '../utils/api/socialApi';
import type { SoundKind } from '../utils/soundFx';
import { buildTelegramMiniAppLink } from '../utils/telegram';
import type { InviteShareCardParams } from '../utils/shareCard';
import { AvatarDisplay } from './AvatarDisplay';
import { ConfirmDialog } from './ConfirmDialog';
import { InviteFriendsModal } from './InviteFriendsModal';
import {
  bsPhaseMeta,
  formatMsgTime,
  formatTimer,
  mapBsError,
  type ActiveCombatTool,
  type BotMatchState,
} from './battleship/battleshipHelpers';
import { BattleshipLobbyView } from './battleship/BattleshipLobbyView';
import { BattleshipHelpModal } from './battleship/BattleshipHelpModal';
import {
  BattleshipCombatBoards,
  BattleshipPlacementBoard,
} from './battleship/BattleshipBoards';
import type { MinimizedMinigameRoom } from '../hooks/useMinimizedMinigameRoom';

export interface BattleshipPanelProps {
  state: GameState;
  hasOnlineSession: boolean;
  hasClan: boolean;
  pendingRoomCode?: string | null;
  friends?: FriendEntry[];
  onRefreshFriends?: () => void;
  onClearPendingCode?: () => void;
  onMatchFinished?: (mode: 'pvp' | 'bot', won: boolean) => void;
  onMatchActiveChange?: (active: boolean) => void;
  onMinimizeRoom?: (info: Omit<MinimizedMinigameRoom, 'started'>) => void;
  onRoomActiveCode?: (code: string) => void;
  onSyncCashEconomy?: (eco: MinigameCashSync) => void;
  onPostChatInvite: (channel: 'global' | 'clan', text: string) => void;
  onShareInvite: (text: string, card?: InviteShareCardParams) => void;
  notify: (msg: string) => void;
  playSfx: (kind: SoundKind, extra?: { mult?: number }) => void;
}

const BattleshipPanelInner: React.FC<BattleshipPanelProps> = ({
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
  const colLabels = isEn ? BS_COL_LABELS_EN : BS_COL_LABELS_RU;

  // Lobby browser state
  const [rooms, setRooms] = useState<BattleshipRoomSummary[]>([]);
  const [myRoomCode, setMyRoomCode] = useState<string | null>(null);
  const [loadingRooms, setLoadingRooms] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [createAdvancedOpen, setCreateAdvancedOpen] = useState(false);
  const [inviteFriendsOpen, setInviteFriendsOpen] = useState(false);

  // Create form state
  const [createTitle, setCreateTitle] = useState(isEn ? 'Naval Duel' : 'Морской бой');
  const [createIsPublic, setCreateIsPublic] = useState(true);
  const [createPassword, setCreatePassword] = useState('');
  const [createTurnSec, setCreateTurnSec] = useState<number>(40);
  const [createEntryFee, setCreateEntryFee] = useState<number>(0);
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

  const isInActiveMatch = Boolean(
    botMatch || (room && (room.status === 'placing' || room.status === 'playing'))
  );
  useEffect(() => {
    onMatchActiveChange?.(isInActiveMatch);
    return () => {
      onMatchActiveChange?.(false);
    };
  }, [isInActiveMatch, onMatchActiveChange]);

  useEffect(() => {
    if (room?.code) onRoomActiveCode?.(room.code);
  }, [room?.code, onRoomActiveCode]);

  // Fleet placement builder state (shared between PvP placing & Bot placing)
  const [draftShips, setDraftShips] = useState<BattleshipShip[]>(() => generateRandomFleet());
  const [placeDir, setPlaceDir] = useState<BattleshipDir>('H');
  const [selectedLen, setSelectedLen] = useState<number>(4);

  // Tactical combat tool selection & hover preview
  const [activeTool, setActiveTool] = useState<ActiveCombatTool>('shot');
  const [torpedoDir, setTorpedoDir] = useState<BattleshipDir>('H');
  const [hoverCell, setHoverCell] = useState<{ x: number; y: number } | null>(null);

  // Room chat state
  const [chatInput, setChatInput] = useState('');
  const [sendingChat, setSendingChat] = useState(false);
  const [inviteCooldownUntil, setInviteCooldownUntil] = useState<number>(0);
  const [nowSecTick, setNowSecTick] = useState<number>(() => Date.now());
  const [wsLive, setWsLive] = useState<boolean>(() => isWsConnected());

  useEffect(() => onWsStatusChange(setWsLive), []);

  const chatFeedRef = useRef<HTMLDivElement | null>(null);
  const prevStatusKeyRef = useRef<string | null>(null);
  const prevIncomingCountRef = useRef<number>(0);
  const prevMyShipsRemRef = useRef<number>(10);
  const prevTurnMineRef = useRef<boolean>(false);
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

  // Poll public rooms in browser mode (WS live + slow fallback)
  useEffect(() => {
    if (!hasOnlineSession || room || botMatch) return;
    void loadRoomsList(false);
    const release = acquireWsTopics(['rooms:battleship']);
    const offEvt = onWsEvent((evt) => {
      if (evt.type === 'rooms_dirty' && evt.game === 'battleship') {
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
  }, [hasOnlineSession, room, botMatch, wsLive, loadRoomsList]);

  // Active online room WS pushes + fallback polling (10s if WS live, 1.8s otherwise)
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
        const res = await fetchBattleshipRoom(code);
        if (!alive) return;
        if (res.ok && res.room) {
          setRoom(res.room);
          setDisplaySecLeft(res.room.secLeft);
          if (res.myEconomy) onSyncCashEconomy?.(res.myEconomy);
        } else if (res.error === 'not_in_room' || res.error === 'room_not_found' || res.error === 'not_found') {
          setRoom(null);
          setMyRoomCode(null);
          notify(mapBsError(res.error, isEn));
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
    const release = acquireWsTopics([`battleship:${code}`]);
    const offEvt = onWsEvent((evt) => {
      if (evt.type === 'room_dirty' && evt.game === 'battleship' && evt.code === code) {
        void poll();
      }
    });
    const id = window.setInterval(() => {
      void poll();
    }, wsLive ? 10_000 : 1800);
    return () => {
      alive = false;
      release();
      offEvt();
      window.clearInterval(id);
    };
  }, [hasOnlineSession, room?.code, wsLive, isEn, notify, loadRoomsList]);

  // Smooth local 1s countdown ticker
  useEffect(() => {
    const id = window.setInterval(() => {
      setNowSecTick(Date.now());
      setDisplaySecLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  // Track online phase changes, enemy salvos, turn changes & record PvP win/loss once
  useEffect(() => {
    if (!room) {
      prevStatusKeyRef.current = null;
      prevIncomingCountRef.current = 0;
      prevMyShipsRemRef.current = 10;
      prevTurnMineRef.current = false;
      return;
    }
    const key = `${room.code}:${room.status}:${room.turnUserId ?? ''}`;
    const incomingLen = room.me.incomingShots.length;
    const myShipsRem = room.me.myShipsRemaining;

    if (prevStatusKeyRef.current && prevStatusKeyRef.current !== key) {
      if (room.status === 'finished') {
        const iWon = room.winnerUserId === room.me.userId;
        playSfx(iWon ? 'win' : 'loss');
        const matchKey = `pvp:${room.code}:${room.winnerUserId ?? 0}:${room.me.myShots.length}:${incomingLen}`;
        if (!recordedMatchesRef.current.has(matchKey)) {
          recordedMatchesRef.current.add(matchKey);
          onMatchFinished?.('pvp', iWon);
        }
      } else if (room.status === 'placing' && !room.me.myReady && room.me.myShips.length === 0) {
        setDraftShips(generateRandomFleet());
      } else if (room.status === 'playing') {
        if (myShipsRem < prevMyShipsRemRef.current) {
          playSfx('ship_sunk');
        } else if (incomingLen > prevIncomingCountRef.current) {
          const newest = room.me.incomingShots[incomingLen - 1];
          if (newest?.kind === 'sunk') playSfx('ship_sunk');
          else if (newest?.kind === 'hit') playSfx('explosion');
          else playSfx('splash');
        }
        if (room.me.isMyTurn && !prevTurnMineRef.current) {
          playSfx('turn_mine');
        }
      }
    } else if (room.status === 'playing' && incomingLen > prevIncomingCountRef.current) {
      if (myShipsRem < prevMyShipsRemRef.current) {
        playSfx('ship_sunk');
      } else {
        const newest = room.me.incomingShots[incomingLen - 1];
        if (newest?.kind === 'sunk') playSfx('ship_sunk');
        else if (newest?.kind === 'hit') playSfx('explosion');
        else playSfx('splash');
      }
    }

    prevStatusKeyRef.current = key;
    prevIncomingCountRef.current = incomingLen;
    prevMyShipsRemRef.current = myShipsRem;
    prevTurnMineRef.current = room.status === 'playing' && room.me.isMyTurn;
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
    room?.me.myShipsRemaining,
    playSfx,
    onMatchFinished,
  ]);

  // Solo Bot AI turn loop (cleanly cancelled on unmount or exit)
  useEffect(() => {
    if (!botMatch || botMatch.phase !== 'playing' || botMatch.turn !== 'bot') return;
    const timer = window.setTimeout(() => {
      setBotMatch((prev) => {
        if (!prev || prev.phase !== 'playing' || prev.turn !== 'bot') return prev;
        const action = pickBotBattleshipAction(prev.botShots, prev.botSkills, prev.botSonarScans);
        if (!action) return prev;

        const coordRu = formatBattleshipCoord(action.x, action.y, 'ru');
        const coordEn = formatBattleshipCoord(action.x, action.y, 'en');

        if (action.type === 'skill') {
          if (action.skill === 'sonar') {
            const sonarRes = applyBattleshipSonar(
              prev.playerShips,
              prev.botShots,
              prev.botSonarScans,
              action.x,
              action.y
            );
            if (!sonarRes.ok) return prev;
            playSfx('sonar');
            return {
              ...prev,
              turn: 'bot',
              botSkills: { ...prev.botSkills, sonar: 0 },
              botSonarScans: sonarRes.nextScans,
              lastEventRu: `📡 Бот просканировал сектор 3×3 (${coordRu})...`,
              lastEventEn: `📡 Bot scanned a 3×3 sector (${coordEn})...`,
            };
          }

          const salvoRes = applyBattleshipSalvo(
            prev.playerShips,
            prev.botShots,
            action.skill,
            action.x,
            action.y
          );
          if (!salvoRes.ok) return prev;
          const nextBotSkills = {
            ...prev.botSkills,
            ...(action.skill === 'cross' ? { cross: 0 } : { torpedo: 0 }),
          };
          const labelRu = action.skill === 'cross' ? 'Залп «Крест»' : 'Торпедный залп';
          const labelEn = action.skill === 'cross' ? 'Cross Salvo' : 'Torpedo Salvo';

          if (salvoRes.allSunk) {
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
              botShots: salvoRes.nextShots,
              botSkills: nextBotSkills,
              winner: 'bot',
              lastEventRu: `🤖 Бот применил ${labelRu} (${coordRu}) и потопил последний корабль!`,
              lastEventEn: `🤖 Bot used ${labelEn} (${coordEn}) and sank your final ship!`,
            };
          }

          playSfx(
            salvoRes.sunkShips.length > 0
              ? 'ship_sunk'
              : salvoRes.hitCount > 0
                ? 'explosion'
                : 'splash'
          );
          if (!salvoRes.keepTurn) playSfx('turn_mine');
          return {
            ...prev,
            turn: salvoRes.keepTurn ? 'bot' : 'player',
            botShots: salvoRes.nextShots,
            botSkills: nextBotSkills,
            lastEventRu:
              salvoRes.sunkShips.length > 0
                ? `💥 Бот | ${labelRu} (${coordRu}): потоплено ${salvoRes.sunkShips.length}!${salvoRes.keepTurn ? ' Бьёт ещё...' : ' Ваш ход!'}`
                : salvoRes.hitCount > 0
                  ? `🔥 Бот | ${labelRu} (${coordRu}): попаданий ${salvoRes.hitCount}!${salvoRes.keepTurn ? ' Бьёт ещё...' : ' Ваш ход!'}`
                  : `🌊 Бот | ${labelRu} (${coordRu}) — мимо! Ваш ход!`,
            lastEventEn:
              salvoRes.sunkShips.length > 0
                ? `💥 Bot | ${labelEn} (${coordEn}): ${salvoRes.sunkShips.length} sunk!${salvoRes.keepTurn ? ' Firing again...' : ' Your turn!'}`
                : salvoRes.hitCount > 0
                  ? `🔥 Bot | ${labelEn} (${coordEn}): ${salvoRes.hitCount} hits!${salvoRes.keepTurn ? ' Firing again...' : ' Your turn!'}`
                  : `🌊 Bot | ${labelEn} (${coordEn}) — missed! Your turn!`,
          };
        }

        const res = applyBattleshipShot(prev.playerShips, prev.botShots, action.x, action.y);
        if (!res.ok) return prev;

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
          playSfx('ship_sunk');
          return {
            ...prev,
            turn: 'bot',
            botShots: res.nextShots,
            lastEventRu: `💥 Бот потопил ваш корабль на ${coordRu}!`,
            lastEventEn: `💥 Bot sank your ship at ${coordEn}!`,
          };
        }
        if (res.outcome === 'hit') {
          playSfx('explosion');
          return {
            ...prev,
            turn: 'bot',
            botShots: res.nextShots,
            lastEventRu: `🔥 Бот попал по ${coordRu} — стреляет ещё!`,
            lastEventEn: `🔥 Bot hit ${coordEn} — firing again!`,
          };
        }

        playSfx('splash');
        playSfx('turn_mine');
        return {
          ...prev,
          turn: 'player',
          botShots: res.nextShots,
          lastEventRu: `🌊 Бот промахнулся (${coordRu}) — ваш ход!`,
          lastEventEn: `🌊 Bot missed (${coordEn}) — your turn!`,
        };
      });
    }, 560);
    return () => window.clearTimeout(timer);
  }, [
    botMatch?.matchId,
    botMatch?.phase,
    botMatch?.turn,
    botMatch?.botShots.length,
    botMatch?.botSonarScans.length,
    playSfx,
    onMatchFinished,
  ]);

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
        playSfx('nav');
        setRoom(res.room);
        setDisplaySecLeft(res.room.secLeft);
        setMyRoomCode(res.room.code);
        if (res.room.status === 'placing' && res.room.me.myShips.length === 0) {
          setDraftShips(generateRandomFleet());
        }
      } else if (res.error === 'wrong_password') {
        playSfx('error');
        setJoinCode(clean);
        notify(
          isEn
            ? `Room ${clean} needs a password.`
            : `Комната ${clean} под паролем.`
        );
      } else {
        playSfx('error');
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
    playSfx('ship_place');
    setCreateOpen(false);
    setDraftShips(generateRandomFleet());
    setSelectedLen(4);
    setActiveTool('shot');
    setHoverCell(null);
    const id = botMatchSeqRef.current++;
    setBotMatch({
      matchId: id,
      phase: 'placing',
      turn: 'player',
      playerShips: [],
      botShips: generateRandomFleet(),
      playerShots: [],
      botShots: [],
      playerSkills: createDefaultBattleshipSkills(),
      botSkills: createDefaultBattleshipSkills(),
      playerSonarScans: [],
      botSonarScans: [],
      winner: null,
      lastEventRu: '',
      lastEventEn: '',
    });
  };

  const handleLockBotFleet = () => {
    if (!botMatch || draftShips.length !== BS_FLEET_LENGTHS.length) return;
    playSfx('ship_place');
    playSfx('turn_mine');
    setActiveTool('shot');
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

  const resolveSelectedSkillId = (): BattleshipSkillId | null => {
    if (activeTool === 'sonar') return 'sonar';
    if (activeTool === 'cross') return 'cross';
    if (activeTool === 'torpedo') return torpedoDir === 'H' ? 'torpedo_h' : 'torpedo_v';
    return null;
  };

  const handleFireAtBot = (x: number, y: number) => {
    if (!botMatch || botMatch.phase !== 'playing' || botMatch.turn !== 'player') return;
    const skillId = resolveSelectedSkillId();
    const coordRu = formatBattleshipCoord(x, y, 'ru');
    const coordEn = formatBattleshipCoord(x, y, 'en');

    if (skillId) {
      const chargeKey = skillId === 'sonar' ? 'sonar' : skillId === 'cross' ? 'cross' : 'torpedo';
      if (botMatch.playerSkills[chargeKey] <= 0) {
        notify(mapBsError('no_skill_charges', isEn));
        setActiveTool('shot');
        return;
      }

      if (skillId === 'sonar') {
        const sRes = applyBattleshipSonar(
          botMatch.botShips,
          botMatch.playerShots,
          botMatch.playerSonarScans,
          x,
          y
        );
        if (!sRes.ok) {
          playSfx('error');
          notify(mapBsError(sRes.error, isEn));
          return;
        }
        playSfx('sonar');
        setActiveTool('shot');
        setHoverCell(null);
        setBotMatch({
          ...botMatch,
          playerSkills: { ...botMatch.playerSkills, sonar: 0 },
          playerSonarScans: sRes.nextScans,
          lastEventRu:
            sRes.count > 0
              ? `📡 Сонар (${coordRu}): обнаружено целых палуб в 3×3 — ${sRes.count}! Ход ваш.`
              : `📡 Сонар (${coordRu}): в квадрате 3×3 чисто (0 палуб). Ход ваш.`,
          lastEventEn:
            sRes.count > 0
              ? `📡 Sonar (${coordEn}): ${sRes.count} intact ship cells detected in 3×3! Still your turn.`
              : `📡 Sonar (${coordEn}): 3×3 sector is clear (0 cells). Still your turn.`,
        });
        return;
      }

      const salvoRes = applyBattleshipSalvo(botMatch.botShips, botMatch.playerShots, skillId, x, y);
      if (!salvoRes.ok) {
        playSfx('error');
        notify(mapBsError(salvoRes.error, isEn));
        return;
      }
      playSfx('torpedo');
      const nextSkills = { ...botMatch.playerSkills, [chargeKey]: 0 };
      const labelRu = skillId === 'cross' ? 'Залп «Крест»' : 'Торпеда 1×3';
      const labelEn = skillId === 'cross' ? 'Cross Salvo' : 'Torpedo 1×3';
      setActiveTool('shot');
      setHoverCell(null);

      if (salvoRes.allSunk) {
        playSfx('win');
        const mKey = `bot:${botMatch.matchId}`;
        if (!recordedMatchesRef.current.has(mKey)) {
          recordedMatchesRef.current.add(mKey);
          onMatchFinished?.('bot', true);
        }
        setBotMatch({
          ...botMatch,
          phase: 'finished',
          playerShots: salvoRes.nextShots,
          playerSkills: nextSkills,
          winner: 'player',
          lastEventRu: `🏆 Победа! ${labelRu} (${coordRu}) потопил последний корабль бота!`,
          lastEventEn: `🏆 Victory! ${labelEn} (${coordEn}) sank the bot's final ship!`,
        });
        return;
      }

      playSfx(
        salvoRes.sunkShips.length > 0
          ? 'ship_sunk'
          : salvoRes.hitCount > 0
            ? 'explosion'
            : 'splash'
      );
      setBotMatch({
        ...botMatch,
        turn: salvoRes.keepTurn ? 'player' : 'bot',
        playerShots: salvoRes.nextShots,
        playerSkills: nextSkills,
        lastEventRu:
          salvoRes.sunkShips.length > 0
            ? `💥 ${labelRu} (${coordRu}): потоплено ${salvoRes.sunkShips.length}, попаданий ${salvoRes.hitCount}!${salvoRes.keepTurn ? ' Стреляйте ещё!' : ' Ход бота...'}`
            : salvoRes.hitCount > 0
              ? `🔥 ${labelRu} (${coordRu}): попаданий ${salvoRes.hitCount}!${salvoRes.keepTurn ? ' Стреляйте ещё!' : ' Ход бота...'}`
              : `🌊 ${labelRu} (${coordRu}) — мимо! Ход бота...`,
        lastEventEn:
          salvoRes.sunkShips.length > 0
            ? `💥 ${labelEn} (${coordEn}): ${salvoRes.sunkShips.length} sunk, ${salvoRes.hitCount} hits!${salvoRes.keepTurn ? ' Shoot again!' : " Bot's turn..."}`
            : salvoRes.hitCount > 0
              ? `🔥 ${labelEn} (${coordEn}): ${salvoRes.hitCount} hits!${salvoRes.keepTurn ? ' Shoot again!' : " Bot's turn..."}`
              : `🌊 ${labelEn} (${coordEn}) — all miss! Bot's turn...`,
      });
      return;
    }

    if (botMatch.playerShots.some((s) => s.x === x && s.y === y)) return;
    const res = applyBattleshipShot(botMatch.botShips, botMatch.playerShots, x, y);
    if (!res.ok) return;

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

    playSfx(
      res.outcome === 'sunk'
        ? 'ship_sunk'
        : res.outcome === 'hit'
          ? 'explosion'
          : 'splash'
    );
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
      entryFeeUsd: createEntryFee,
    });
    setSubmittingCreate(false);
    if (res.ok && res.room) {
      playSfx('ship_place');
      if (res.myEconomy) onSyncCashEconomy?.(res.myEconomy);
      setBotMatch(null);
      setRoom(res.room);
      setDisplaySecLeft(res.room.secLeft);
      setMyRoomCode(res.room.code);
      setCreateOpen(false);
      setCreatePassword('');
      setDraftShips(generateRandomFleet());
      notify(isEn ? `Table ${res.room.code} created!` : `Стол ${res.room.code} создан!`);
    } else {
      playSfx('error');
      notify(mapBsError(res.error, isEn));
    }
  };

  const handleJoinRoom = async (codeRaw: string, passRaw = '') => {
    const code = sanitizeBattleshipRoomCode(codeRaw);
    if (!code || code.length < 4) {
      playSfx('error');
      notify(isEn ? 'Enter a valid code.' : 'Введите код комнаты.');
      return;
    }
    setJoiningCode(code);
    const res = await joinBattleshipRoomRemote(code, passRaw.trim());
    setJoiningCode(null);
    if (res.ok && res.room) {
      playSfx('nav');
      if (res.myEconomy) onSyncCashEconomy?.(res.myEconomy);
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
      playSfx('error');
      notify(mapBsError(res.error, isEn));
    }
  };

  const handleQuickMatch = async () => {
    if (!hasOnlineSession || submittingCreate || joiningCode !== null) return;
    setSubmittingCreate(true);
    try {
      const listRes = await fetchBattleshipRooms();
      const latest = listRes?.ok && listRes.rooms ? listRes.rooms : rooms;
      if (listRes?.ok && listRes.rooms) setRooms(listRes.rooms);

      const rejoined = latest.find((rm) => rm.isJoined);
      if (rejoined) {
        const res = await joinBattleshipRoomRemote(rejoined.code, '');
        if (res.ok && res.room) {
          playSfx('nav');
          if (res.myEconomy) onSyncCashEconomy?.(res.myEconomy);
          setBotMatch(null);
          setRoom(res.room);
          setDisplaySecLeft(res.room.secLeft);
          setMyRoomCode(res.room.code);
          if (res.room.status === 'placing' && res.room.me.myShips.length === 0) {
            setDraftShips(generateRandomFleet());
          }
          return;
        }
      }

      const candidate = latest.find(
        (rm) =>
          rm.status === 'waiting' &&
          !rm.hasPassword &&
          !rm.guestUserId &&
          (rm.entryFeeUsd || 0) <= state.balance
      );
      if (candidate) {
        const res = await joinBattleshipRoomRemote(candidate.code, '');
        if (res.ok && res.room) {
          playSfx('nav');
          setBotMatch(null);
          setRoom(res.room);
          setDisplaySecLeft(res.room.secLeft);
          setMyRoomCode(res.room.code);
          if (res.room.status === 'placing' && res.room.me.myShips.length === 0) {
            setDraftShips(generateRandomFleet());
          }
          notify(
            isEn
              ? `Quick Match: joined "${candidate.title}"!`
              : `Быстрый подбор: зашли в бой «${candidate.title}»!`
          );
          return;
        }
      }

      const res = await createBattleshipRoomRemote({
        title: isEn ? 'Quick Naval Duel' : 'Быстрый морской бой',
        isPublic: true,
        password: '',
        turnSec: 35,
      });
      if (res.ok && res.room) {
        playSfx('ship_place');
        setBotMatch(null);
        setRoom(res.room);
        setDisplaySecLeft(res.room.secLeft);
        setMyRoomCode(res.room.code);
        setDraftShips(generateRandomFleet());
        notify(
          isEn
            ? `No open duel — created public table [${res.room.code}]!`
            : `Открытых дуэлей не было — создан публичный стол [${res.room.code}]!`
        );
      } else {
        playSfx('error');
        notify(mapBsError(res.error, isEn));
      }
    } finally {
      setSubmittingCreate(false);
    }
  };

  const executeLeaveRoom = async () => {
    if (!room) return;
    setLeaveConfirmOpen(false);
    setActionBusy(true);
    await leaveBattleshipRoomRemote(room.code);
    setActionBusy(false);
    playSfx('cancel');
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
      playSfx('cancel');
      setDraftShips((prev) => prev.filter((_, i) => i !== existingIdx));
      setSelectedLen(removed.len);
      return;
    }
    if ((remainingByLen[selectedLen] || 0) <= 0) return;

    const candidate: BattleshipShip = { x, y, len: selectedLen, dir: placeDir };
    if (canPlaceShipOnDraft(draftShips, candidate)) {
      playSfx('ship_place');
      setDraftShips((prev) => [...prev, candidate]);
    } else {
      playSfx('error');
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
      playSfx('ship_place');
      setRoom(res.room);
      setDisplaySecLeft(res.room.secLeft);
    } else {
      playSfx('error');
      notify(mapBsError(res.error, isEn));
    }
  };

  const handleFire = async (x: number, y: number) => {
    if (!room || actionBusy || !room.me.isMyTurn) return;
    const skillId = resolveSelectedSkillId();
    if (skillId) {
      setActionBusy(true);
      const res = await useBattleshipSkillRemote(room.code, skillId, x, y);
      setActionBusy(false);
      if (res.ok && res.room) {
        setActiveTool('shot');
        setHoverCell(null);
        if (skillId === 'sonar' && typeof res.sonarCount === 'number') {
          playSfx('sonar');
          const coord = formatBattleshipCoord(x, y, isEn ? 'en' : 'ru');
          notify(
            isEn
              ? `📡 Sonar (${coord}): ${res.sonarCount} intact cells in 3×3`
              : `📡 Сонар (${coord}): в зоне 3×3 найдено палуб — ${res.sonarCount}`
          );
        } else {
          playSfx('torpedo');
          playSfx(
            res.outcome === 'sunk'
              ? 'ship_sunk'
              : res.outcome === 'miss'
                ? 'splash'
                : 'explosion'
          );
        }
        setRoom(res.room);
        setDisplaySecLeft(res.room.secLeft);
        if (res.myEconomy) onSyncCashEconomy?.(res.myEconomy);
      } else {
        playSfx('error');
        notify(mapBsError(res.error, isEn));
      }
      return;
    }

    if (room.me.myShots.some((s) => s.x === x && s.y === y)) return;
    setActionBusy(true);
    const res = await fireBattleshipShotRemote(room.code, x, y);
    setActionBusy(false);
    if (res.ok && res.room) {
      playSfx(
        res.outcome === 'sunk'
          ? 'ship_sunk'
          : res.outcome === 'miss'
            ? 'splash'
            : 'explosion'
      );
      setRoom(res.room);
      setDisplaySecLeft(res.room.secLeft);
      if (res.myEconomy) onSyncCashEconomy?.(res.myEconomy);
    } else {
      playSfx('error');
      notify(mapBsError(res.error, isEn));
    }
  };

  const handleRematch = async () => {
    if (!room || actionBusy) return;
    setActionBusy(true);
    const res = await rematchBattleshipRemote(room.code);
    setActionBusy(false);
    if (res.ok && res.room) {
      playSfx('ship_place');
      setRoom(res.room);
      setDisplaySecLeft(res.room.secLeft);
      if (res.myEconomy) onSyncCashEconomy?.(res.myEconomy);
      if (res.room.status === 'placing') {
        setDraftShips(generateRandomFleet());
      }
    } else {
      playSfx('error');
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
      playSfx('chat');
      setChatInput('');
      setRoom(res.room);
      setDisplaySecLeft(res.room.secLeft);
    } else {
      playSfx('error');
      notify(mapBsError(res.error, isEn));
    }
  };

  const handleCopyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      playSfx('copy');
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
    playSfx('chat');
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
    const link = buildTelegramMiniAppLink(`bs_${room.code}`);
    const lockLine = room.hasPassword
      ? isEn
        ? '🔒 Access: Password (ask me)'
        : '🔒 Вход: по паролю (спроси у меня)'
      : isEn
        ? '🔓 Access: Open duel'
        : '🔓 Вход: свободная дуэль';
    const text = isEn
      ? [
          `⚓ CRYPTOHOBO · BATTLESHIP 1V1`,
          `━━━━━━━━━━`,
          `🚢 Arena: ${room.title}`,
          `⚔️ Mode: Fleet duel 1v1`,
          lockLine,
          `🔑 Code: ${room.code}`,
          `━━━━━━━━━━`,
          `Accept the naval challenge:\n${link}`,
        ].join('\n')
      : [
          `⚓ CRYPTOHOBO · МОРСКОЙ БОЙ 1×1`,
          `━━━━━━━━━━`,
          `🚢 Арена: «${room.title}»`,
          `⚔️ Формат: дуэль флотов 1×1`,
          lockLine,
          `🔑 Код: ${room.code}`,
          `━━━━━━━━━━`,
          `Принимай вызов на дуэль:\n${link}`,
        ].join('\n');
    onShareInvite(text, {
      kind: 'battleship',
      lang: state.lang,
      title: room.title,
      subtitle: isEn ? 'Battleship 1v1 Challenge' : 'Вызов в Морской бой 1×1',
      code: room.code,
      heroValue: room.code,
      badges: [
        isEn ? '⚔️ Duel 1v1' : '⚔️ Дуэль 1×1',
        room.hasPassword
          ? isEn
            ? '🔒 Password'
            : '🔒 По паролю'
          : isEn
            ? '🔓 Open'
            : '🔓 Открытая дуэль',
      ],
      fileName: `cryptohobo-battleship-${room.code.toLowerCase()}.png`,
      startParam: `bs_${room.code}`,
      buttonText: isEn ? '⚔️ Accept Duel' : '⚔️ Принять дуэль',
    });
  };

  // Shared Help Overlay Modal (triggered by compact "?" button)
  const helpOverlay = helpOpen && (
    <BattleshipHelpModal isEn={isEn} onClose={() => setHelpOpen(false)} />
  );

  // Reusable 10x10 Fleet Placement Panel
  const renderPlacementBoard = (
    shipsToShow: BattleshipShip[],
    locked: boolean,
    onConfirmFleet: () => void,
    busy: boolean
  ) => (
    <BattleshipPlacementBoard
      isEn={isEn}
      colLabels={colLabels}
      shipsToShow={shipsToShow}
      draftShips={draftShips}
      setDraftShips={setDraftShips}
      placeDir={placeDir}
      setPlaceDir={setPlaceDir}
      selectedLen={selectedLen}
      setSelectedLen={setSelectedLen}
      remainingByLen={remainingByLen}
      locked={locked}
      busy={busy}
      onTapDraftCell={handleTapDraftCell}
      onConfirmFleet={onConfirmFleet}
      playSfx={playSfx}
    />
  );

  // Reusable Dual Combat Boards (Enemy Radar + Own Fleet + Tactical Arsenal)
  const renderCombatBoards = (params: {
    isMyTurn: boolean;
    isFinished: boolean;
    myShips: BattleshipShip[];
    myShots: BattleshipShot[];
    incomingShots: BattleshipShot[];
    revealedEnemyShips: BattleshipShip[];
    myShipsRemaining: number;
    enemyShipsRemaining: number;
    mySkills: BattleshipSkillCharges;
    enemySkills: BattleshipSkillCharges;
    mySonarScans: BattleshipSonarScan[];
    busy: boolean;
    onFireCell: (x: number, y: number) => void;
  }) => (
    <BattleshipCombatBoards
      isEn={isEn}
      colLabels={colLabels}
      activeTool={activeTool}
      setActiveTool={setActiveTool}
      torpedoDir={torpedoDir}
      setTorpedoDir={setTorpedoDir}
      hoverCell={hoverCell}
      setHoverCell={setHoverCell}
      activeSkillId={resolveSelectedSkillId()}
      playSfx={playSfx}
      {...params}
    />
  );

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
                  {isEn ? 'Battleship | vs Bot' : 'Морской бой | Бот'}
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
                  playSfx('nav');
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
                  playSfx('cancel');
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
            mySkills: botMatch.playerSkills,
            enemySkills: botMatch.botSkills,
            mySonarScans: botMatch.playerSonarScans,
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
                {(room.potUsd > 0 || (room.entryFeeUsd || 0) > 0) && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-500/15 border border-amber-400/45 text-[11px] font-mono-num font-extrabold text-amber-200">
                    {room.potUsd > 0
                      ? `💰 ${isEn ? 'Pot' : 'Банк'} $${room.potUsd}`
                      : `💵 $${room.entryFeeUsd}`}
                  </span>
                )}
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
              {room.status === 'waiting' && onMinimizeRoom && (
                <button
                  type="button"
                  onClick={() => {
                    autoJoinedOnceRef.current = true;
                    onMinimizeRoom({
                      game: 'battleship',
                      code: room.code,
                      title: room.title,
                      playerCount: room.guest ? 2 : 1,
                      maxPlayers: 2,
                    });
                    setRoom(null);
                  }}
                  aria-label={isEn ? 'Minimize room' : 'Свернуть комнату'}
                  title={isEn ? 'Minimize room' : 'Свернуть комнату'}
                  className="h-8 px-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-[11px] font-bold flex items-center gap-1 transition"
                >
                  <Minimize2 className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">{isEn ? 'Hide' : 'Свернуть'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  playSfx('nav');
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
            <div className="pt-2 border-t border-slate-800/80 flex flex-wrap sm:flex-nowrap items-center gap-1.5">
              <button
                type="button"
                disabled={inviteCooldownLeft > 0}
                onClick={() => handleBroadcastInvite('global')}
                className="flex-1 min-w-[92px] h-8 px-2 sm:px-2.5 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 disabled:opacity-50 border border-sky-400/40 text-sky-100 text-[11px] font-bold flex items-center justify-center gap-1 transition active:scale-95"
              >
                <Megaphone className="w-3.5 h-3.5 text-sky-300 shrink-0" />
                <span className="truncate">
                  {inviteCooldownLeft > 0
                    ? `${inviteCooldownLeft}s`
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
                className="h-8 px-2.5 rounded-xl bg-indigo-500/18 hover:bg-indigo-500/28 border border-indigo-400/45 text-indigo-100 text-[11px] font-bold flex items-center justify-center gap-1 shrink-0 whitespace-nowrap transition active:scale-95"
              >
                <UserPlus className="w-3.5 h-3.5 text-indigo-300 shrink-0" />
                <span>{isEn ? 'Friends' : 'Друзьям'}</span>
              </button>
              {hasClan && (
                <button
                  type="button"
                  disabled={inviteCooldownLeft > 0}
                  onClick={() => handleBroadcastInvite('clan')}
                  className="h-8 px-2 sm:px-2.5 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 disabled:opacity-50 border border-cyan-400/40 text-cyan-100 text-[11px] font-bold flex items-center justify-center gap-1 shrink-0 whitespace-nowrap transition active:scale-95"
                >
                  <Shield className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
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
            mySkills: room.me.mySkills,
            enemySkills: room.me.enemySkills,
            mySonarScans: room.me.mySonarScans,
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
        <InviteFriendsModal
          open={inviteFriendsOpen}
          lang={state.lang}
          game="battleship"
          roomCode={room.code}
          roomTitle={room.title}
          friends={friends}
          onRefreshFriends={onRefreshFriends}
          notify={notify}
          playSfx={playSfx}
          onClose={() => setInviteFriendsOpen(false)}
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
      className="fixed inset-0 z-[75] bg-black/75 sm:backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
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
        <div className="px-4 py-3 bg-[#070a12] border-b border-slate-800/90 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="text-lg leading-none shrink-0">⚓</span>
            <div className="min-w-0">
              <div className="font-extrabold text-[15px] text-white leading-tight truncate">
                {isEn ? 'New Battleship Duel' : 'Новый стол | Морской бой'}
              </div>
              <div className="text-xs text-slate-400 font-mono-num truncate">
                10×10 | {createEntryFee > 0 ? `$${createEntryFee}` : isEn ? 'Free' : 'Бесплатно'} | {createTurnSec}{secUnit}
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
          {/* Stake Selector ($0 / $5 / $25) */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs font-bold">
              <span className="text-slate-300">💵 {isEn ? 'Duel Stake' : 'Ставка на дуэль'}</span>
              <span className="font-mono-num text-amber-300">
                {createEntryFee > 0
                  ? isEn
                    ? `Winner gets $${createEntryFee * 2}`
                    : `Победителю $${createEntryFee * 2}`
                  : isEn
                    ? 'Friendly ($0)'
                    : 'Без ставок'}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {BS_ALLOWED_ENTRY_FEE.map((fee) => {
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
                    className={`min-h-[48px] px-2 py-1.5 rounded-xl border flex flex-col items-center justify-center gap-0.5 transition active:scale-[0.98] disabled:opacity-40 ${
                      active
                        ? 'bg-amber-500/20 border-amber-400/65 text-amber-100'
                        : 'bg-[#070a12] border-slate-800 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    <span className="text-[13px] font-extrabold font-mono-num leading-none">
                      {fee === 0 ? (isEn ? 'Free' : 'Без $') : `$${fee}`}
                    </span>
                    <span className="text-[11px] opacity-80 leading-none">
                      {fee === 0
                        ? isEn
                          ? 'Casual'
                          : 'Обычный'
                        : !canAfford
                          ? isEn
                            ? 'Low cash'
                            : 'Мало $'
                          : `💰 $${fee * 2}`}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Turn Timer Cards */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs font-bold">
              <span className="text-slate-300">⏱ {isEn ? 'Turn timer' : 'Таймер хода'}</span>
              <span className="font-mono-num text-sky-300">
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
                    onClick={() => {
                      playSfx('click');
                      setCreateTurnSec(s);
                    }}
                    className={`min-h-[48px] px-2 py-1.5 rounded-xl border flex flex-col items-center justify-center gap-0.5 transition active:scale-[0.98] ${
                      createTurnSec === s
                        ? 'bg-sky-500/20 border-sky-400/65 text-sky-100'
                        : 'bg-[#070a12] border-slate-800 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <span className="text-[13px] font-extrabold font-mono-num leading-none">
                      {s}{secUnit}
                    </span>
                    <span className="text-[11px] opacity-80 leading-none">{paceLabel}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Collapsible Extra Settings (Access, Title, Password) */}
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
                <span className="text-[11px] text-slate-400 truncate">
                  {createIsPublic ? (isEn ? 'Public table' : 'Открытый стол') : isEn ? 'Private code' : 'По коду'}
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
                  <button
                    type="button"
                    onClick={() => {
                      playSfx('click');
                      setCreateIsPublic(true);
                    }}
                    className={`min-h-[42px] px-3 py-1.5 rounded-xl border text-center transition active:scale-[0.98] ${
                      createIsPublic
                        ? 'bg-emerald-500/18 border-emerald-400/55 text-emerald-100'
                        : 'bg-[#0c101b] border-slate-800 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <div className="text-xs font-extrabold">{isEn ? 'Public' : 'Открытый'}</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      playSfx('click');
                      setCreateIsPublic(false);
                    }}
                    className={`min-h-[42px] px-3 py-1.5 rounded-xl border text-center transition active:scale-[0.98] ${
                      !createIsPublic
                        ? 'bg-sky-500/18 border-sky-400/55 text-sky-100'
                        : 'bg-[#0c101b] border-slate-800 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <div className="text-xs font-extrabold">{isEn ? 'Private' : 'По коду'}</div>
                  </button>
                </div>

                <div className={createIsPublic ? '' : 'grid grid-cols-2 gap-2'}>
                  <input
                    type="text"
                    maxLength={36}
                    value={createTitle}
                    onChange={(e) => setCreateTitle(e.target.value)}
                    placeholder={isEn ? 'Table name (optional)' : 'Название стола (необяз.)'}
                    className="w-full min-h-[40px] px-3 rounded-xl bg-[#0c101b] border border-slate-800 focus:border-sky-400 outline-none text-xs text-white placeholder:text-slate-500 transition"
                  />
                  {!createIsPublic && (
                    <input
                      type="text"
                      maxLength={24}
                      value={createPassword}
                      onChange={(e) => setCreatePassword(e.target.value)}
                      placeholder={isEn ? 'Password (opt.)' : 'Пароль (необяз.)'}
                      className="w-full min-h-[40px] px-3 rounded-xl bg-[#0c101b] border border-slate-800 focus:border-sky-400 outline-none text-xs text-white placeholder:text-slate-500 transition"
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
                  ? `Create Duel ($${createEntryFee})`
                  : `Создать дуэль ($${createEntryFee})`
                : isEn
                  ? 'Create Duel ($0)'
                  : 'Создать стол'}
          </button>
        </div>
      </form>
    </div>
  );

  return (
    <BattleshipLobbyView
      isEn={isEn}
      secUnit={secUnit}
      hasOnlineSession={hasOnlineSession}
      loadingRooms={loadingRooms}
      submittingCreate={submittingCreate}
      joiningCode={joiningCode}
      myRoomCode={myRoomCode}
      joinCode={joinCode}
      joinPassword={joinPassword}
      rooms={rooms}
      passwordPromptCode={passwordPromptCode}
      promptPasswordVal={promptPasswordVal}
      onSetJoinCode={setJoinCode}
      onSetJoinPassword={setJoinPassword}
      onSetPasswordPromptCode={setPasswordPromptCode}
      onSetPromptPasswordVal={setPromptPasswordVal}
      onOpenHelp={() => setHelpOpen(true)}
      onRefreshRooms={() => void loadRoomsList(false)}
      onQuickMatch={() => void handleQuickMatch()}
      onOpenCreate={() => setCreateOpen(true)}
      onStartBotMatch={handleStartBotMatch}
      onJoinRoom={(code, password) => void handleJoinRoom(code, password)}
      playSfx={playSfx}
      createTableModal={createTableModal}
      helpOverlay={helpOverlay}
    />
  );
};

export const BattleshipPanel = React.memo(BattleshipPanelInner, (prev, next) => (
  prev.state.lang === next.state.lang &&
  prev.state.balance === next.state.balance &&
  prev.hasOnlineSession === next.hasOnlineSession &&
  prev.hasClan === next.hasClan &&
  prev.pendingRoomCode === next.pendingRoomCode &&
  prev.friends === next.friends
));
