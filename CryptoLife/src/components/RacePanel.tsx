import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  HelpCircle,
  LogOut,
  Megaphone,
  MessageSquare,
  Minimize2,
  Share2,
  UserPlus,
  WifiOff,
} from 'lucide-react';
import {
  acquireWsTopics,
  isWsConnected,
  onWsEvent,
  onWsStatusChange,
} from '../utils/wsClient';
import {
  getRaceRankTitle,
  getUnlockedRaceCarIds,
  RACE_CAR_SPECS,
  RACE_DAILY_REWARD_CAP,
  RACE_ERS_BOOST_COST,
  RACE_ERS_DEFEND_COST,
  RACE_TICK_MS,
  RACE_TRACKS,
  sanitizeRaceRoomCode,
  type RaceCarClassFilter,
  type RaceLapRecordEntry,
  type RaceLeaderboardEntry,
  type RacePaceMode,
  type RacePerkId,
  type RaceRoomSummary,
  type RaceRoomView,
  type RaceTireCompound,
  type RaceTrackId,
  type RaceUpgradeId,
  type RaceWeatherPreset,
} from '../core/race';
import type { GameState } from '../types/game';
import {
  buyRaceUpgradeRemote,
  controlRaceRemote,
  createRaceRoomRemote,
  fetchRaceLapRecords,
  fetchRaceLeaderboard,
  fetchRaceProfile,
  fetchRaceRoom,
  fetchRaceRooms,
  joinRaceRoomRemote,
  leaveRaceRoomRemote,
  sendRaceChatRemote,
  setupRaceRemote,
  startRaceRemote,
  type RaceEconomySnapshot,
} from '../utils/api/minigamesApi';
import type { FriendEntry } from '../utils/api/socialApi';
import type { SoundKind } from '../utils/soundFx';
import type { InviteShareCardParams } from '../utils/shareCard';
import { ConfirmDialog } from './ConfirmDialog';
import { InviteFriendsModal } from './InviteFriendsModal';
import type { MinimizedMinigameRoom } from '../hooks/useMinimizedMinigameRoom';
import {
  mapRaceError,
  WEATHER_PRESET_META,
} from './race/raceConstants';
import { RaceGarageTab, RaceLeaderboardTab } from './race/RaceGarageAndLeaderboard';
import { RaceLiveCockpit } from './race/RaceLiveCockpit';
import { RaceLobbyView } from './race/RaceLobbyView';
import { RaceSetupBriefing, RaceWaitingGrid } from './race/RaceRoomLobbyViews';
import { RaceRulesModal } from './race/RaceRulesModal';
import { RaceRoomChat } from './race/RaceStandingsAndChat';

export interface RacePanelProps {
  state: GameState;
  hasOnlineSession: boolean;
  hasClan: boolean;
  pendingRoomCode?: string | null;
  friends?: FriendEntry[];
  onRefreshFriends?: () => void;
  onClearPendingCode?: () => void;
  onSyncEconomy?: (eco: RaceEconomySnapshot) => void;
  onMatchFinished?: (won: boolean) => void;
  onMatchActiveChange?: (active: boolean) => void;
  onMinimizeRoom?: (info: Omit<MinimizedMinigameRoom, 'started'>) => void;
  onRoomActiveCode?: (code: string) => void;
  onPostChatInvite: (channel: 'global' | 'clan', text: string) => void;
  onShareInvite: (text: string, card?: InviteShareCardParams) => void;
  notify: (msg: string) => void;
  playSfx: (kind: SoundKind, extra?: { mult?: number }) => void;
}

type RaceSubtab = 'race' | 'garage' | 'leaderboard';

const RacePanelInner: React.FC<RacePanelProps> = ({
  state,
  hasOnlineSession,
  hasClan,
  pendingRoomCode,
  friends = [],
  onRefreshFriends,
  onClearPendingCode,
  onSyncEconomy,
  onMatchFinished,
  onMatchActiveChange,
  onMinimizeRoom,
  onRoomActiveCode,
  onPostChatInvite,
  onShareInvite,
  notify,
  playSfx,
}) => {
  const isEn = state.lang === 'en';
  const [subtab, setSubtab] = useState<RaceSubtab>('race');
  const [rooms, setRooms] = useState<RaceRoomSummary[]>([]);
  const [room, setRoom] = useState<RaceRoomView | null>(null);
  const autoJoinedOnceRef = useRef(false);

  const isInActiveRace = Boolean(room && room.status === 'racing');
  useEffect(() => {
    onMatchActiveChange?.(isInActiveRace);
    return () => {
      onMatchActiveChange?.(false);
    };
  }, [isInActiveRace, onMatchActiveChange]);

  useEffect(() => {
    if (room?.code) onRoomActiveCode?.(room.code);
  }, [room?.code, onRoomActiveCode]);
  const [economy, setEconomy] = useState<RaceEconomySnapshot | null>(null);
  const [leaderboard, setLeaderboard] = useState<RaceLeaderboardEntry[]>([]);
  const [lapRecords, setLapRecords] = useState<RaceLapRecordEntry[]>([]);
  const [lbTab, setLbTab] = useState<'mmr' | 'laps'>('mmr');
  const [lbTrack, setLbTrack] = useState<RaceTrackId>('avenue');
  const [lbClass, setLbClass] = useState<RaceCarClassFilter>('all');
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);

  // Create room form
  const [createOpen, setCreateOpen] = useState(false);
  const [createAdvancedOpen, setCreateAdvancedOpen] = useState(false);
  const [createTitle, setCreateTitle] = useState('');
  const [createTrack, setCreateTrack] = useState<RaceTrackId>('avenue');
  const [createClass, setCreateClass] = useState<RaceCarClassFilter>('all');
  const [createFormat, setCreateFormat] = useState<'ranked' | 'practice' | 'solo_bots'>('ranked');
  const [createWeather, setCreateWeather] = useState<RaceWeatherPreset>('auto');
  const [createFillBots, setCreateFillBots] = useState(true);
  const [createPublic, setCreatePublic] = useState(true);
  const [createPw, setCreatePw] = useState('');

  // Rematch next-race host selector
  const [rematchTrack, setRematchTrack] = useState<RaceTrackId>('avenue');
  const [rematchWeather, setRematchWeather] = useState<RaceWeatherPreset>('auto');

  // Telemetry audio transition refs (debounced so SFX never spams)
  const prevRaceStatusRef = useRef<string | null>(null);
  const prevMyPositionRef = useRef<number | null>(null);
  const prevPuncturedRef = useRef<boolean>(false);
  const prevPitTicksRef = useRef<number>(0);
  const prevScTicksRef = useRef<number>(0);
  const prevFastestLapMsRef = useRef<number | null>(null);
  const prevSlipstreamRef = useRef<boolean>(false);
  const prevRaceWeatherRef = useRef<string | null>(null);
  const lastTelemetryAudioAtRef = useRef<number>(0);

  // Join by code / password prompt
  const [joinCode, setJoinCode] = useState('');
  const [joinPassword, setJoinPassword] = useState('');
  const [pwPromptCode, setPwPromptCode] = useState<string | null>(null);
  const [pwPromptInput, setPwPromptInput] = useState('');

  // Room chat & dialogs
  const [chatInput, setChatInput] = useState('');
  const [rulesOpen, setRulesOpen] = useState(false);
  const [inviteFriendsOpen, setInviteFriendsOpen] = useState(false);
  const [leaveConfirmOpen, setLeaveConfirmOpen] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [wsLive, setWsLive] = useState<boolean>(() => isWsConnected());

  useEffect(() => onWsStatusChange(setWsLive), []);
  const lastPollRttRef = useRef<number>(80);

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
    activateDefend?: boolean;
  } | null>(null);

  const economyCallbackRef = useRef(onSyncEconomy);
  economyCallbackRef.current = onSyncEconomy;
  const matchFinishedRef = useRef(onMatchFinished);
  matchFinishedRef.current = onMatchFinished;
  const reportedFinishedCodesRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!room || room.status !== 'finished') return;
    setRematchTrack(room.rematchTrackId || room.trackId);
    setRematchWeather(room.rematchWeatherPreset || room.weatherPreset || 'auto');
    if (reportedFinishedCodesRef.current.has(room.code)) return;
    reportedFinishedCodesRef.current.add(room.code);
    const me = room.me
      ? room.racers.find((r) => !r.isBot && r.slot === room.me!.slot)
      : undefined;
    const won = Boolean(me && me.position === 1);
    matchFinishedRef.current?.(won);
  }, [room]);

  // Logical telemetry SFX cues for race start, finish podium, punctures, pit-stops, SC, rain, DRS, overtakes & fastest laps
  useEffect(() => {
    if (!room) {
      prevRaceStatusRef.current = null;
      prevMyPositionRef.current = null;
      prevPuncturedRef.current = false;
      prevPitTicksRef.current = 0;
      prevScTicksRef.current = 0;
      prevFastestLapMsRef.current = null;
      prevSlipstreamRef.current = false;
      prevRaceWeatherRef.current = null;
      return;
    }

    const prevStatus = prevRaceStatusRef.current;
    prevRaceStatusRef.current = room.status;
    const myRacer = room.me
      ? room.racers.find((x) => !x.isBot && x.slot === room.me?.slot) || null
      : null;

    if (room.status === 'finished') {
      if (prevStatus === 'racing') {
        const pos = myRacer?.position ?? 4;
        if (pos === 1) playSfx('win');
        else if (pos <= 3) playSfx('race_finish_podium');
        else playSfx('loss');
      }
      prevSlipstreamRef.current = false;
      prevRaceWeatherRef.current = null;
      prevPuncturedRef.current = false;
      prevPitTicksRef.current = 0;
      prevScTicksRef.current = 0;
      prevMyPositionRef.current = null;
      prevFastestLapMsRef.current = null;
      return;
    }

    if (room.status !== 'racing') {
      prevSlipstreamRef.current = false;
      prevRaceWeatherRef.current = null;
      prevPuncturedRef.current = false;
      prevPitTicksRef.current = 0;
      prevScTicksRef.current = 0;
      prevMyPositionRef.current = null;
      prevFastestLapMsRef.current = null;
      return;
    }

    const isPunctured = Boolean(myRacer?.punctured);
    const pitTicks = myRacer?.pitRemainingTicks || 0;
    const scTicks = room.safetyCarTicks || 0;
    const myBestMs = myRacer?.bestLapMs ?? null;
    const myPos = myRacer?.position ?? null;
    const inDraft = Boolean(myRacer?.inSlipstream && !isPunctured && scTicks === 0 && pitTicks === 0);

    if (prevStatus && prevStatus !== 'racing') {
      playSfx('race_start');
      prevPuncturedRef.current = isPunctured;
      prevPitTicksRef.current = pitTicks;
      prevScTicksRef.current = scTicks;
      prevFastestLapMsRef.current = myBestMs;
      prevMyPositionRef.current = myPos;
      prevSlipstreamRef.current = inDraft;
      prevRaceWeatherRef.current = room.weather;
      return;
    }

    const now = Date.now();

    if (isPunctured && !prevPuncturedRef.current) {
      playSfx('race_puncture');
    }
    prevPuncturedRef.current = isPunctured;

    if (pitTicks > 0 && prevPitTicksRef.current === 0) {
      playSfx('race_pit_enter');
    } else if (pitTicks === 0 && prevPitTicksRef.current > 0) {
      playSfx('race_pit_exit');
    }
    prevPitTicksRef.current = pitTicks;

    if (scTicks > 0 && prevScTicksRef.current === 0) {
      playSfx('race_sc');
    }
    prevScTicksRef.current = scTicks;

    const prevW = prevRaceWeatherRef.current;
    if (prevW && prevW !== room.weather && now - lastTelemetryAudioAtRef.current >= 1400) {
      lastTelemetryAudioAtRef.current = now;
      if (room.weather === 'rain') playSfx('race_rain');
      else if (prevW === 'rain') playSfx('nav');
    }
    prevRaceWeatherRef.current = room.weather;

    if (myRacer && room.fastestLapSlot === myRacer.slot && myBestMs && myBestMs !== prevFastestLapMsRef.current) {
      playSfx('race_fastest_lap');
    }
    prevFastestLapMsRef.current = myBestMs;

    if (
      myPos !== null &&
      prevMyPositionRef.current !== null &&
      myPos < prevMyPositionRef.current &&
      pitTicks === 0 &&
      prevPitTicksRef.current === 0
    ) {
      playSfx('race_overtake');
    }
    prevMyPositionRef.current = myPos;

    if (inDraft && !prevSlipstreamRef.current && now - lastTelemetryAudioAtRef.current >= 2200) {
      lastTelemetryAudioAtRef.current = now;
      playSfx('race_drs');
    }
    prevSlipstreamRef.current = inDraft;
  }, [room, playSfx]);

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
        if (roomsRes.activeRoomCode && !room && !autoJoinedOnceRef.current) {
          autoJoinedOnceRef.current = true;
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

  const loadLapRecords = useCallback(
    async (trackId: RaceTrackId, carClass: RaceCarClassFilter) => {
      if (!hasOnlineSession) return;
      setLoading(true);
      try {
        const records = await fetchRaceLapRecords(trackId, carClass);
        if (records) setLapRecords(records);
      } finally {
        setLoading(false);
      }
    },
    [hasOnlineSession]
  );

  useEffect(() => {
    if (!hasOnlineSession) return;
    void loadLobby();
  }, [hasOnlineSession]); // eslint-disable-line react-hooks/exhaustive-deps

  // Live WS updates for Race lobby tables + gentle safety refresh
  useEffect(() => {
    if (!hasOnlineSession || room) return;
    const release = acquireWsTopics(['rooms:race']);
    const offEvt = onWsEvent((evt) => {
      if (evt.type === 'rooms_dirty' && evt.game === 'race') {
        void loadLobby();
      }
    });
    const id = window.setInterval(() => {
      void loadLobby();
    }, wsLive ? 30_000 : 8000);
    return () => {
      release();
      offEvt();
      window.clearInterval(id);
    };
  }, [hasOnlineSession, room, wsLive, loadLobby]);

  useEffect(() => {
    if (subtab !== 'leaderboard') return;
    if (lbTab === 'mmr') {
      void loadLeaderboard();
    } else {
      void loadLapRecords(lbTrack, lbClass);
    }
  }, [subtab, lbTab, lbTrack, lbClass, loadLeaderboard, loadLapRecords]);

  // Handle pending invite code from chat/URL
  useEffect(() => {
    if (!pendingRoomCode || !hasOnlineSession) return;
    const clean = sanitizeRaceRoomCode(pendingRoomCode);
    onClearPendingCode?.();
    if (!clean) return;
    setSubtab('race');
    if (room && room.code === clean) return;
    setJoinCode(clean);
    void (async () => {
      const res = await joinRaceRoomRemote(clean);
      if (res.ok && res.room) {
        setRoom(res.room);
        applyEconomy(res.myEconomy);
        playSfx('nav');
      } else if (res.error === 'wrong_password') {
        playSfx('error');
        setPwPromptCode(clean);
      } else {
        playSfx('error');
        notify(mapRaceError(res.error, isEn));
      }
    })();
  }, [pendingRoomCode, hasOnlineSession]); // eslint-disable-line react-hooks/exhaustive-deps

  // Phase-locked polling synchronized to server tick (~750ms during racing) + live WS pushes for lobby/setup/control/chat/rematch
  useEffect(() => {
    if (!hasOnlineSession || !room) return;
    const code = room.code;
    let cancelled = false;
    let timerId = 0;

    const calcPhaseLockedDelay = (rm: RaceRoomView, rttMs: number): number => {
      const smoothedRtt = lastPollRttRef.current;
      if (rm.status === 'racing') {
        const tickMs = rm.tickMs && rm.tickMs >= 400 ? rm.tickMs : RACE_TICK_MS;
        if (rm.serverNowMs && rm.lastTickAtMs) {
          const ageInTick = Math.max(0, rm.serverNowMs - rm.lastTickAtMs);
          const msSinceLast = ageInTick % tickMs;
          const msUntilNext = tickMs - msSinceLast;
          const leadCompensation = Math.min(240, Math.round(smoothedRtt * 0.45));
          return Math.max(160, Math.min(tickMs + 120, msUntilNext + 35 - leadCompensation));
        }
        return Math.max(240, tickMs + 30 - Math.round(smoothedRtt * 0.45));
      }
      if (rm.status === 'setup') {
        return wsLive
          ? Math.max(1800, 4000 - Math.round(rttMs))
          : Math.max(450, 950 - Math.round(rttMs));
      }
      return wsLive
        ? Math.max(4000, 10_000 - Math.round(rttMs))
        : Math.max(900, 2500 - Math.round(rttMs));
    };

    const scheduleNext = (delayMs: number) => {
      if (cancelled) return;
      if (timerId) window.clearTimeout(timerId);
      timerId = window.setTimeout(() => void pollOnce(), Math.max(25, delayMs));
    };

    const pollOnce = async () => {
      if (cancelled) return;
      if (setupFlushActiveRef.current || controlFlushActiveRef.current) {
        scheduleNext(300);
        return;
      }
      const reqEpoch = mutationEpochRef.current;
      const startedAt = performance.now();
      const res = await fetchRaceRoom(code);
      if (cancelled) return;
      const rtt = Math.max(15, Math.min(2000, performance.now() - startedAt));
      lastPollRttRef.current = Math.round(lastPollRttRef.current * 0.72 + rtt * 0.28);

      if (res.ok && res.room) {
        if (
          reqEpoch !== mutationEpochRef.current ||
          setupFlushActiveRef.current ||
          controlFlushActiveRef.current
        ) {
          scheduleNext(calcPhaseLockedDelay(res.room, rtt));
          return;
        }
        setRoom(res.room);
        applyEconomy(res.myEconomy);
        scheduleNext(calcPhaseLockedDelay(res.room, rtt));
      } else if (res.error === 'not_found') {
        setRoom(null);
        void loadLobby();
      } else {
        scheduleNext(850);
      }
    };

    const release = acquireWsTopics([`race:${code}`]);
    const offEvt = onWsEvent((evt) => {
      if (evt.type === 'room_dirty' && evt.game === 'race' && evt.code === code) {
        scheduleNext(25);
      }
    });

    scheduleNext(calcPhaseLockedDelay(room, lastPollRttRef.current));
    return () => {
      cancelled = true;
      release();
      offEvt();
      window.clearTimeout(timerId);
    };
  }, [hasOnlineSession, room?.code, room?.status, wsLive, applyEconomy, loadLobby]);

  useEffect(() => {
    if (!room) {
      setupQueuedPatchRef.current = null;
      controlQueuedPatchRef.current = null;
    }
  }, [room]);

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
      const isSoloBots = createFormat === 'solo_bots';
      const tr = RACE_TRACKS[createTrack] || RACE_TRACKS.avenue;
      const res = await createRaceRoomRemote({
        title: isSoloBots
          ? isEn
            ? `Bots | ${tr.enName}`
            : `Боты | ${tr.ruName}`
          : createTitle.trim(),
        trackId: createTrack,
        carClass: createClass,
        mode: createFormat === 'ranked' ? 'ranked' : 'practice',
        weatherPreset: createWeather,
        fillBots: isSoloBots ? true : createFillBots,
        isPublic: isSoloBots ? false : createPublic,
        password: isSoloBots ? '' : createPw.trim(),
        quickStart: isSoloBots,
      });
      if (res.ok && res.room) {
        setRoom(res.room);
        applyEconomy(res.myEconomy);
        setCreateOpen(false);
        setCreateTitle('');
        setCreatePw('');
        playSfx(res.room.status === 'racing' ? 'race_start' : 'race_lobby');
      } else {
        playSfx('error');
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
        setJoinPassword('');
        playSfx('nav');
      } else if (res.error === 'wrong_password' && !pw) {
        playSfx('error');
        setPwPromptCode(clean);
      } else {
        playSfx('error');
        notify(mapRaceError(res.error, isEn));
      }
    } finally {
      setBusy(false);
    }
  };

  const handleQuickMatch = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const listRes = await fetchRaceRooms();
      const latestRooms = listRes?.ok && listRes.rooms ? listRes.rooms : rooms;
      if (listRes?.ok && listRes.rooms) setRooms(listRes.rooms);

      const rejoined = latestRooms.find((rm) => rm.isJoined);
      if (rejoined) {
        const res = await joinRaceRoomRemote(rejoined.code, '');
        if (res.ok && res.room) {
          setRoom(res.room);
          applyEconomy(res.myEconomy);
          playSfx('nav');
          return;
        }
      }

      const candidates = latestRooms
        .filter(
          (rm) =>
            rm.status === 'waiting' &&
            !rm.hasPassword &&
            rm.humanCount < rm.maxPlayers &&
            (rm.mode !== 'ranked' || state.balance >= rm.entryFeeUsd)
        )
        .sort((a, b) => b.humanCount - a.humanCount);

      if (candidates.length > 0) {
        const best = candidates[0];
        const res = await joinRaceRoomRemote(best.code, '');
        if (res.ok && res.room) {
          setRoom(res.room);
          applyEconomy(res.myEconomy);
          playSfx('nav');
          notify(
            isEn
              ? `Quick Match: joined "${best.title}"!`
              : `Быстрый подбор: зашли в «${best.title}»!`
          );
          return;
        }
      }

      const canRanked = state.balance >= 50;
      const tr = RACE_TRACKS[createTrack] || RACE_TRACKS.avenue;
      const res = await createRaceRoomRemote({
        title: isEn ? `Quick GP | ${tr.enName}` : `Быстрый Гран-При | ${tr.ruName}`,
        trackId: createTrack,
        carClass: createClass,
        mode: canRanked ? 'ranked' : 'practice',
        fillBots: true,
        isPublic: true,
        password: '',
        quickStart: false,
      });
      if (res.ok && res.room) {
        setRoom(res.room);
        applyEconomy(res.myEconomy);
        playSfx('race_lobby');
        notify(
          isEn
            ? `No open grid — created public race [${res.room.code}]. You can invite or start with bots!`
            : `Открытых заездов не было — создан публичный [${res.room.code}]. Ждите игроков или стартуйте с ботами!`
        );
      } else {
        playSfx('error');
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
        playSfx('cancel');
        applyEconomy(res.myEconomy);
        setRoom(null);
        setLeaveConfirmOpen(false);
        void loadLobby();
      } else {
        playSfx('error');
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
        playSfx(res.room.status === 'racing' ? 'race_start' : 'race_countdown');
      } else {
        playSfx('error');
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
    if (patch.carId || patch.perk) playSfx('equip');
    else if (patch.startTire) playSfx('race_pit_queue');
    else if (typeof patch.ready === 'boolean') playSfx(patch.ready ? 'click' : 'cancel');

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
          playSfx('error');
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
    activateDefend?: boolean;
  }) => {
    if (!room) return;
    const roomCode = room.code;
    mutationEpochRef.current += 1;
    if (patch.activateErs) {
      playSfx('race_ers');
    } else if (patch.activateDefend) {
      playSfx('race_defend');
    } else if (patch.pitCompound !== undefined) {
      playSfx(patch.pitCompound ? 'race_pit_queue' : 'cancel');
    } else if (patch.pace) {
      playSfx('race_shift', {
        mult: patch.pace === 'push' ? 1.25 : patch.pace === 'conserve' ? 0.85 : 1.0,
      });
    }

    setRoom((prev) => {
      if (!prev || prev.code !== roomCode || !prev.me) return prev;
      const myDefendTicks = prev.me.ersDefendTicks || 0;
      const isPunctured = Boolean(prev.me.punctured);
      const isScActive = (prev.safetyCarTicks || 0) > 0;
      const canBoost =
        patch.activateErs === true &&
        !isScActive &&
        prev.me.ersBoostTicks === 0 &&
        myDefendTicks === 0 &&
        prev.me.ers >= RACE_ERS_BOOST_COST &&
        prev.me.pitRemainingTicks === 0 &&
        !isPunctured;
      const canDefend =
        !canBoost &&
        !isScActive &&
        patch.activateDefend === true &&
        myDefendTicks === 0 &&
        prev.me.ersBoostTicks === 0 &&
        prev.me.ers >= RACE_ERS_DEFEND_COST &&
        prev.me.pitRemainingTicks === 0 &&
        !isPunctured;

      const ersCost = canBoost ? RACE_ERS_BOOST_COST : canDefend ? RACE_ERS_DEFEND_COST : 0;
      const nextErs = ersCost > 0 ? Number(Math.max(0, prev.me.ers - ersCost).toFixed(1)) : prev.me.ers;
      const durTicks = Math.max(3, Math.round(4.5 / (RACE_TICK_MS / 1000)));
      const nextBoostTicks = canBoost ? durTicks : prev.me.ersBoostTicks;
      const nextDefendTicks = canDefend ? durTicks : myDefendTicks;

      const nextMe = {
        ...prev.me,
        pace: patch.pace !== undefined ? patch.pace : prev.me.pace,
        pitQueuedCompound:
          patch.pitCompound !== undefined ? patch.pitCompound : prev.me.pitQueuedCompound,
        ers: nextErs,
        ersBoostTicks: nextBoostTicks,
        ersDefendTicks: nextDefendTicks,
      };
      const nextRacers = prev.racers.map((r) => {
        if (r.isBot || r.slot !== prev.me?.slot) return r;
        return {
          ...r,
          pace: nextMe.pace,
          pitQueuedCompound: nextMe.pitQueuedCompound,
          ers: nextErs,
          ersBoostTicks: nextBoostTicks,
          ersDefendTicks: nextDefendTicks,
        };
      });
      return { ...prev, me: nextMe, racers: nextRacers };
    });

    const prevQ = controlQueuedPatchRef.current || {};
    const nextActivateErs = patch.activateDefend
      ? false
      : Boolean(prevQ.activateErs || patch.activateErs);
    const nextActivateDefend = patch.activateErs
      ? false
      : Boolean(prevQ.activateDefend || patch.activateDefend);
    controlQueuedPatchRef.current = {
      ...prevQ,
      ...patch,
      activateErs: nextActivateErs,
      activateDefend: nextActivateDefend,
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
            adminRevision:
              typeof res.adminRevision === 'number' && Number.isFinite(res.adminRevision)
                ? res.adminRevision
                : (state.adminRevision || 0),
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
        playSfx('upgrade');
        notify(isEn ? 'Upgrade installed!' : 'Улучшение установлено!');
      } else {
        playSfx('error');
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
    if (res.ok && res.room) {
      playSfx('chat');
      setRoom(res.room);
    } else {
      playSfx('error');
    }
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
  const isLiveRacing = subtab === 'race' && room?.status === 'racing';

  return (
    <div data-tour="race-lobby" className={isLiveRacing ? 'space-y-2' : 'space-y-3'}>
      {/* Compact Header & Subtab Switcher (hidden during active racing so Track + Controls fit 1 screen) */}
      {!isLiveRacing && (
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
              <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
              <span>{isEn ? `${myMmr} MMR` : `Рейтинг ${myMmr}`}</span>
              <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
              <span>
                {isEn ? 'Payouts today' : 'Наград сегодня'}: {economy?.rewardsToday ?? 0}/
                {economy?.dailyRewardCap ?? RACE_DAILY_REWARD_CAP}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              playSfx('nav');
              setRulesOpen(true);
            }}
            className="min-h-[38px] min-w-[38px] px-2.5 rounded-xl bg-[#070a12] border border-slate-800 text-slate-300 hover:text-white flex items-center justify-center gap-1 text-xs font-bold shrink-0"
            title={isEn ? 'Race Rules' : 'Правила'}
          >
            <HelpCircle className="w-4 h-4" />
          </button>
        </div>

        {/* 3 Clean Underline Subtabs */}
        <div className="grid grid-cols-3 border-b border-slate-800/90">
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
                playSfx('nav');
                setSubtab(tab.id);
              }}
              className={`relative min-h-[38px] px-2 rounded-t-lg text-[11px] sm:text-xs font-extrabold whitespace-nowrap truncate transition ${
                subtab === tab.id
                  ? 'text-white bg-white/[0.055] after:absolute after:inset-x-2.5 after:bottom-0 after:h-[2.5px] after:rounded-full after:bg-emerald-400'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {isEn ? tab.en : tab.ru}
            </button>
          ))}
        </div>
      </div>
      )}

      {/* ========================= SUBTAB: RACE / ROOM ========================= */}
      {subtab === 'race' && !room && (
        <RaceLobbyView
          isEn={isEn}
          busy={busy}
          loading={loading}
          rooms={rooms}
          joinCode={joinCode}
          setJoinCode={setJoinCode}
          joinPassword={joinPassword}
          setJoinPassword={setJoinPassword}
          createOpen={createOpen}
          setCreateOpen={setCreateOpen}
          createAdvancedOpen={createAdvancedOpen}
          setCreateAdvancedOpen={setCreateAdvancedOpen}
          createTitle={createTitle}
          setCreateTitle={setCreateTitle}
          createTrack={createTrack}
          setCreateTrack={setCreateTrack}
          createClass={createClass}
          setCreateClass={setCreateClass}
          createFormat={createFormat}
          setCreateFormat={setCreateFormat}
          createWeather={createWeather}
          setCreateWeather={setCreateWeather}
          createFillBots={createFillBots}
          setCreateFillBots={setCreateFillBots}
          createPublic={createPublic}
          setCreatePublic={setCreatePublic}
          createPw={createPw}
          setCreatePw={setCreatePw}
          onQuickMatch={handleQuickMatch}
          onLoadLobby={loadLobby}
          onJoinRoom={handleJoinRoom}
          onCreateRoom={handleCreateRoom}
          playSfx={playSfx}
        />
      )}

      {/* ========================= INSIDE ACTIVE RACE ROOM ========================= */}
      {subtab === 'race' && room && (
        <div className={isLiveRacing ? 'space-y-2' : 'space-y-2.5'}>
          {/* Room Header (hidden while live racing — merged into 1-line cockpit bar) */}
          {!isLiveRacing && (
          <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-extrabold text-white truncate">{room.title}</span>
                  <span className="text-[11px] font-mono-num text-emerald-300 font-bold">#{room.code}</span>
                </div>
                <div className="text-[11px] text-slate-400 font-mono-num mt-0.5">
                  {isEn ? activeTrack.enName : activeTrack.ruName}<span className="mx-1 text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>{activeTrack.totalLaps}{' '}
                  {isEn ? 'laps' : 'кругов'}
                  {room.weatherPreset && room.weatherPreset !== 'auto'
                    ? ` | ${WEATHER_PRESET_META[room.weatherPreset].icon} ${
                        isEn
                          ? WEATHER_PRESET_META[room.weatherPreset].en
                          : WEATHER_PRESET_META[room.weatherPreset].ru
                      }`
                    : ''}{' '}
                  |{' '}
                  {room.mode === 'ranked'
                    ? isEn
                      ? `Ranked ($${room.entryFeeUsd})`
                      : `Рейтинг ($${room.entryFeeUsd})`
                    : isEn
                      ? 'Practice ($0)'
                      : 'Тренировка ($0)'}
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {room.status === 'waiting' && onMinimizeRoom && (
                  <button
                    type="button"
                    onClick={() => {
                      autoJoinedOnceRef.current = true;
                      onMinimizeRoom({
                        game: 'race',
                        code: room.code,
                        title: room.title,
                        playerCount: room.racers.filter((r) => !r.isBot).length,
                        maxPlayers: room.maxPlayers,
                      });
                      setRoom(null);
                    }}
                    aria-label={isEn ? 'Minimize room' : 'Свернуть комнату'}
                    title={isEn ? 'Minimize room' : 'Свернуть комнату'}
                    className="min-h-[38px] px-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-bold flex items-center gap-1 shrink-0 transition"
                  >
                    <Minimize2 className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">{isEn ? 'Hide' : 'Свернуть'}</span>
                  </button>
                )}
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
            </div>

            {/* Invites in Waiting phase */}
            {room.status === 'waiting' && (
              <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(room.code);
                    playSfx('copy');
                    setCopiedCode(true);
                    setTimeout(() => setCopiedCode(false), 1800);
                  }}
                  title={isEn ? 'Copy room code' : 'Скопировать код комнаты'}
                  className="h-8 px-2 rounded-lg bg-[#070a12] border border-slate-800 text-[11px] font-bold font-mono-num text-slate-200 flex items-center gap-1 shrink-0 whitespace-nowrap"
                >
                  {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" /> : <Copy className="w-3.5 h-3.5 shrink-0" />}
                  <span>{room.code}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onPostChatInvite(
                      'global',
                      `[RACE_INVITE:${room.code}] 🏎️ Гонка «${room.title}» (${isEn ? activeTrack.enName : activeTrack.ruName})!`
                    );
                    playSfx('chat');
                    notify(isEn ? 'Invite sent to global chat' : 'Приглашение отправлено в чат');
                  }}
                  className="flex-1 min-w-[78px] h-8 px-2 sm:px-2.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/40 text-[11px] font-bold text-sky-200 flex items-center justify-center gap-1 transition active:scale-95"
                >
                  <Megaphone className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{isEn ? 'Chat' : 'В чат'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    playSfx('nav');
                    setInviteFriendsOpen(true);
                  }}
                  className="h-8 px-2.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/45 text-[11px] font-bold text-emerald-100 flex items-center gap-1 shrink-0 whitespace-nowrap transition active:scale-95"
                >
                  <UserPlus className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                  <span>{isEn ? 'Friends' : 'Друзьям'}</span>
                </button>
                {hasClan && (
                  <button
                    type="button"
                    onClick={() => {
                      onPostChatInvite(
                        'clan',
                        `[RACE_INVITE:${room.code}] 🏎️ Клан-заезд «${room.title}» (${isEn ? activeTrack.enName : activeTrack.ruName})!`
                      );
                      playSfx('chat');
                      notify(isEn ? 'Invite sent to clan chat' : 'Отправлено в клан');
                    }}
                    className="h-8 px-2 sm:px-2.5 rounded-lg bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-400/40 text-[11px] font-bold text-indigo-200 flex items-center gap-1 shrink-0 whitespace-nowrap transition active:scale-95"
                  >
                    <MessageSquare className="w-3.5 h-3.5 shrink-0" />
                    <span>{isEn ? 'Clan' : 'Клан'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    const trackName = isEn ? activeTrack.enName : activeTrack.ruName;
                    const playersCount = room.racers.length;
                    onShareInvite(room.code, {
                      kind: 'race',
                      lang: state.lang,
                      title: room.title,
                      subtitle: trackName,
                      code: room.code,
                      heroValue: room.code,
                      badges: [
                        isEn ? `👥 ${playersCount} racers` : `👥 ${playersCount} на старте`,
                        room.hasPassword
                          ? isEn
                            ? '🔒 Password'
                            : '🔒 По паролю'
                          : isEn
                            ? '🔓 Open'
                            : '🔓 Открытый заезд',
                      ],
                      fileName: `cryptohobo-race-${room.code.toLowerCase()}.png`,
                      startParam: `race_${room.code}`,
                      buttonText: isEn ? '🏎️ Join Race' : '🏎️ Залететь в гонку',
                    });
                  }}
                  title={isEn ? 'Share in Telegram' : 'Поделиться в Telegram'}
                  className="h-8 px-2 sm:px-2.5 rounded-lg bg-teal-500/15 hover:bg-teal-500/25 border border-teal-400/40 text-[11px] font-bold text-teal-200 flex items-center gap-1 shrink-0 whitespace-nowrap transition active:scale-95"
                >
                  <Share2 className="w-3.5 h-3.5 shrink-0" />
                  <span>{isEn ? 'Share' : 'ТГ'}</span>
                </button>
              </div>
            )}
          </div>
          )}

          {/* WAITING GRID */}
          {room.status === 'waiting' && (
            <RaceWaitingGrid
              room={room}
              isEn={isEn}
              busy={busy}
              onStartRoom={() => void handleStartRoom()}
            />
          )}

          {/* SETUP / BRIEFING PHASE */}
          {room.status === 'setup' && room.me && (
            <RaceSetupBriefing
              room={room}
              isEn={isEn}
              busy={busy}
              unlockedCarIds={unlockedCarIds}
              onSetupUpdate={(patch) => void handleSetupUpdate(patch)}
              onStartRoom={() => void handleStartRoom()}
            />
          )}

          {/* LIVE RACING & FINISHED COCKPIT (Track + Controls together on 1 screen) */}
          {(room.status === 'racing' || room.status === 'finished') && (
            <RaceLiveCockpit
              room={room}
              activeTrack={activeTrack}
              isEn={isEn}
              busy={busy}
              lastPollRttRef={lastPollRttRef}
              rematchTrack={rematchTrack}
              rematchWeather={rematchWeather}
              onSetRematchTrack={setRematchTrack}
              onSetRematchWeather={setRematchWeather}
              onApplyEconomy={applyEconomy}
              onSetRoom={setRoom}
              onRaceControl={(patch) => void handleRaceControl(patch)}
              onOpenRules={() => {
                playSfx('nav');
                setRulesOpen(true);
              }}
              onRequestLeave={() => setLeaveConfirmOpen(true)}
              onLeaveRoom={() => void handleLeaveRoom()}
              onShareInvite={onShareInvite}
              notify={notify}
              playSfx={playSfx}
            />
          )}

          {/* Room Chat */}
          <RaceRoomChat
            room={room}
            isEn={isEn}
            chatInput={chatInput}
            setChatInput={setChatInput}
            onSendChat={handleSendChat}
          />
        </div>
      )}

      {/* ========================= SUBTAB: GARAGE & TUNING ========================= */}
      {subtab === 'garage' && (
        <RaceGarageTab
          lang={state.lang}
          balanceUsd={economy?.balance ?? state.balance}
          myUpgrades={myUpgrades}
          unlockedCarIds={unlockedCarIds}
          busy={busy}
          onBuyUpgrade={(id) => void handleBuyUpgrade(id)}
        />
      )}

      {/* ========================= SUBTAB: LEADERBOARD ========================= */}
      {subtab === 'leaderboard' && (
        <RaceLeaderboardTab
          lang={state.lang}
          loading={loading}
          lbTab={lbTab}
          setLbTab={setLbTab}
          lbTrack={lbTrack}
          setLbTrack={setLbTrack}
          lbClass={lbClass}
          setLbClass={setLbClass}
          leaderboard={leaderboard}
          lapRecords={lapRecords}
          onRefresh={() => (lbTab === 'mmr' ? void loadLeaderboard() : void loadLapRecords(lbTrack, lbClass))}
          playSfx={playSfx}
        />
      )}

      {/* Rules Modal */}
      {rulesOpen && (
        <RaceRulesModal
          isEn={isEn}
          onClose={() => {
            playSfx('cancel');
            setRulesOpen(false);
          }}
        />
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

      {room && (
        <InviteFriendsModal
          open={inviteFriendsOpen}
          lang={state.lang}
          game="race"
          roomCode={room.code}
          roomTitle={room.title}
          friends={friends}
          onRefreshFriends={onRefreshFriends}
          notify={notify}
          playSfx={playSfx}
          onClose={() => setInviteFriendsOpen(false)}
        />
      )}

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
                  playSfx('cancel');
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

export const RacePanel = React.memo(RacePanelInner, (prev, next) => (
  prev.state.lang === next.state.lang &&
  prev.state.balance === next.state.balance &&
  prev.state.carId === next.state.carId &&
  prev.state.stats === next.state.stats &&
  prev.state.adminRevision === next.state.adminRevision &&
  prev.hasOnlineSession === next.hasOnlineSession &&
  prev.hasClan === next.hasClan &&
  prev.pendingRoomCode === next.pendingRoomCode &&
  prev.friends === next.friends
));
