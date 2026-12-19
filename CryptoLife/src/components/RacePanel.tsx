import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CloudRain,
  Copy,
  Flame,
  Gauge,
  HelpCircle,
  LogOut,
  Megaphone,
  MessageSquare,
  Share2,
  Shield,
  Snowflake,
  Sun,
  UserPlus,
  WifiOff,
  Wrench,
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
  formatLapTimeMs,
  getRaceRankTitle,
  getUnlockedRaceCarIds,
  RACE_CAR_SPECS,
  RACE_DAILY_REWARD_CAP,
  RACE_ENTRY_FEE_USD,
  RACE_ERS_BOOST_COST,
  RACE_ERS_DEFEND_COST,
  RACE_FASTEST_LAP_MMR_BONUS,
  RACE_TICK_MS,
  RACE_TRACK_ORDER,
  RACE_TRACKS,
  sanitizeRaceRoomCode,
  type RaceCarClassFilter,
  type RaceLapRecordEntry,
  type RaceLeaderboardEntry,
  type RaceMode,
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
  rematchRaceRemote,
  sendRaceChatRemote,
  setupRaceRemote,
  startRaceRemote,
  type RaceEconomySnapshot,
} from '../utils/api/minigamesApi';
import type { FriendEntry } from '../utils/api/socialApi';
import type { SoundKind } from '../utils/soundFx';
import { buildTelegramMiniAppLink } from '../utils/telegram';
import { AvatarDisplay } from './AvatarDisplay';
import { ConfirmDialog } from './ConfirmDialog';
import { InviteFriendsModal } from './InviteFriendsModal';
import {
  computeRacerSvgCoords,
  computeSafetyCarSvgCoords,
  getTempMeta,
  mapRaceError,
  SLOT_COLORS,
  TIRE_META,
  WEATHER_PRESET_META,
} from './race/raceConstants';
import { RaceGarageTab, RaceLeaderboardTab } from './race/RaceGarageAndLeaderboard';
import { RaceLobbyView } from './race/RaceLobbyView';
import { RaceSetupBriefing, RaceWaitingGrid } from './race/RaceRoomLobbyViews';
import { RaceRulesModal } from './race/RaceRulesModal';
import { RaceCommentaryFeed, RaceRoomChat, RaceStandingsList } from './race/RaceStandingsAndChat';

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
  onPostChatInvite: (channel: 'global' | 'clan', text: string) => void;
  onShareInvite: (text: string) => void;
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
  onPostChatInvite,
  onShareInvite,
  notify,
  playSfx,
}) => {
  const isEn = state.lang === 'en';
  const [subtab, setSubtab] = useState<RaceSubtab>('race');
  const [rooms, setRooms] = useState<RaceRoomSummary[]>([]);
  const [room, setRoom] = useState<RaceRoomView | null>(null);

  const isInActiveRace = Boolean(room);
  useEffect(() => {
    onMatchActiveChange?.(isInActiveRace);
    return () => {
      onMatchActiveChange?.(false);
    };
  }, [isInActiveRace, onMatchActiveChange]);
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
  const animDistRef = useRef<Record<number, number>>({});
  const animVelRef = useRef<Record<number, number>>({});
  const animAngleRef = useRef<Record<number, number>>({});
  const animScAngleRef = useRef<number | null>(null);
  const clockOffsetRef = useRef<number | null>(null);
  const lastPollRttRef = useRef<number>(80);
  const racerGroupRefs = useRef<Record<number, SVGGElement | null>>({});
  const racerBodyRefs = useRef<Record<number, SVGGElement | null>>({});
  const scGroupRef = useRef<SVGGElement | null>(null);
  const scBodyRef = useRef<SVGGElement | null>(null);
  const animAnchorRef = useRef<{
    roomCode: string;
    tick: number;
    tickMs: number;
    snapshotAtMs: number;
    racers: RaceRoomView['racers'];
    status: string;
    trackId: RaceTrackId;
    safetyCarTicks: number;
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

  // Sync smooth interpolation anchor whenever server race snapshot arrives
  useEffect(() => {
    if (!room) {
      animDistRef.current = {};
      animVelRef.current = {};
      animAngleRef.current = {};
      animScAngleRef.current = null;
      clockOffsetRef.current = null;
      animAnchorRef.current = null;
      setupQueuedPatchRef.current = null;
      controlQueuedPatchRef.current = null;
      return;
    }
    const prevAnchor = animAnchorRef.current;
    const isSameRace =
      Boolean(prevAnchor) && prevAnchor!.roomCode === room.code && room.status === 'racing';
    const isSameTick =
      Boolean(isSameRace) &&
      prevAnchor!.status === 'racing' &&
      prevAnchor!.tick === room.tick;

    const tickMs = room.tickMs && room.tickMs >= 400 ? room.tickMs : RACE_TICK_MS;
    const nowPerf = performance.now();
    const rttHalfMs = Math.round(lastPollRttRef.current * 0.5);

    // Smoothly track server->client clock offset (EMA) + 140ms micro jitter buffer
    let computedSnapshotAtMs: number;
    if (isSameTick && prevAnchor) {
      computedSnapshotAtMs = prevAnchor.snapshotAtMs;
    } else if (room.serverNowMs && room.lastTickAtMs) {
      const sampleOffset = nowPerf - rttHalfMs - room.serverNowMs;
      if (
        !isSameRace ||
        clockOffsetRef.current === null ||
        Math.abs(sampleOffset - clockOffsetRef.current) > 2500
      ) {
        clockOffsetRef.current = sampleOffset;
      } else {
        clockOffsetRef.current =
          clockOffsetRef.current + (sampleOffset - clockOffsetRef.current) * 0.14;
      }
      const jitterBufferMs = 140;
      const rawAnchor = room.lastTickAtMs + clockOffsetRef.current + jitterBufferMs;
      computedSnapshotAtMs = Math.max(nowPerf - tickMs * 1.4, Math.min(nowPerf + 220, rawAnchor));
    } else {
      computedSnapshotAtMs = nowPerf - Math.min(tickMs * 0.6, rttHalfMs);
    }

    const nextDist: Record<number, number> = {};
    const nextVel: Record<number, number> = {};
    for (const r of room.racers) {
      const prev = animDistRef.current[r.slot];
      const baseSpd = r.finished || r.pitRemainingTicks > 0 ? 0 : Math.max(48, r.lastSpeedMs || 105);
      if (
        !isSameRace ||
        r.finished ||
        r.pitRemainingTicks > 0 ||
        typeof prev !== 'number' ||
        Math.abs(r.totalDistanceM - prev) > 380
      ) {
        nextDist[r.slot] = r.totalDistanceM;
        nextVel[r.slot] = baseSpd;
      } else {
        nextDist[r.slot] = prev;
        nextVel[r.slot] =
          typeof animVelRef.current[r.slot] === 'number' ? animVelRef.current[r.slot] : baseSpd;
      }
    }
    if (!isSameRace) {
      animAngleRef.current = {};
      animScAngleRef.current = null;
    }
    animDistRef.current = nextDist;
    animVelRef.current = nextVel;
    animAnchorRef.current = {
      roomCode: room.code,
      tick: room.tick,
      tickMs,
      snapshotAtMs: computedSnapshotAtMs,
      racers: room.racers,
      status: room.status,
      trackId: room.trackId,
      safetyCarTicks: room.safetyCarTicks || 0,
    };

    // Only write static DOM transforms when race is not actively driven by RAF (or on initial mount)
    if (room.status !== 'racing' || !isSameRace) {
      const track = RACE_TRACKS[room.trackId] || RACE_TRACKS.avenue;
      let leaderTotalM = 0;
      for (const r of room.racers) {
        const gEl = racerGroupRefs.current[r.slot];
        const totalM = nextDist[r.slot] ?? r.totalDistanceM;
        if (totalM > leaderTotalM) leaderTotalM = totalM;
        if (!gEl) continue;
        const coords = computeRacerSvgCoords(r, totalM, track);
        animAngleRef.current[r.slot] = coords.angleDeg;
        gEl.setAttribute('transform', `translate(${coords.x.toFixed(2)}, ${coords.y.toFixed(2)})`);
        const bEl = racerBodyRefs.current[r.slot];
        if (bEl) bEl.setAttribute('transform', `rotate(${coords.angleDeg.toFixed(1)})`);
      }
      if ((room.safetyCarTicks || 0) > 0 && scGroupRef.current) {
        const scCoords = computeSafetyCarSvgCoords(leaderTotalM, track);
        animScAngleRef.current = scCoords.angleDeg;
        scGroupRef.current.setAttribute(
          'transform',
          `translate(${scCoords.x.toFixed(2)}, ${scCoords.y.toFixed(2)})`
        );
        if (scBodyRef.current) {
          scBodyRef.current.setAttribute('transform', `rotate(${scCoords.angleDeg.toFixed(1)})`);
        }
      }
    }
  }, [room]);

  // Client-side 60 FPS requestAnimationFrame direct SVG DOM interpolation (zero React re-renders per frame)
  useEffect(() => {
    if (!room || room.status !== 'racing') return;
    let rafId = 0;
    let lastFrameMs = performance.now();

    const stepAngle = (cur: number | undefined, target: number, alpha: number): number => {
      if (typeof cur !== 'number' || !Number.isFinite(cur)) return target;
      let diff = target - cur;
      while (diff > 180) diff -= 360;
      while (diff < -180) diff += 360;
      return cur + diff * alpha;
    };

    const stepFrame = (now: number) => {
      const anchor = animAnchorRef.current;
      if (anchor && anchor.status === 'racing') {
        const frameDtSec = Math.min(0.06, Math.max(0.001, (now - lastFrameMs) / 1000));
        lastFrameMs = now;
        const maxExtrapSec = Math.max(2.2, (anchor.tickMs / 1000) * 2.8);
        const elapsedSec = Math.min(maxExtrapSec, Math.max(-0.25, (now - anchor.snapshotAtMs) / 1000));
        const track = RACE_TRACKS[anchor.trackId] || RACE_TRACKS.avenue;
        const velAlpha = 1 - Math.exp(-7.5 * frameDtSec);
        const angAlpha = 1 - Math.exp(-14 * frameDtSec);
        let leaderM = 0;

        for (const r of anchor.racers) {
          let nextM: number;
          if (r.finished || r.pitRemainingTicks > 0) {
            nextM = r.totalDistanceM;
            animVelRef.current[r.slot] = 0;
          } else {
            const speed = Math.max(48, r.lastSpeedMs || 105);
            const target = r.totalDistanceM + speed * elapsedSec;
            const cur = animDistRef.current[r.slot] ?? target;
            const err = target - cur;
            if (Math.abs(err) > 380) {
              nextM = target;
              animVelRef.current[r.slot] = speed;
            } else {
              // Gentle proportional tracking + exponential velocity inertia (absorbs network jitter smoothly)
              const desiredVel = Math.max(
                speed * 0.82,
                Math.min(speed * 1.28, speed + err * 1.85)
              );
              const prevVel = animVelRef.current[r.slot] ?? speed;
              const smoothVel = prevVel + (desiredVel - prevVel) * velAlpha;
              animVelRef.current[r.slot] = smoothVel;
              nextM = cur + smoothVel * frameDtSec;
            }
          }
          animDistRef.current[r.slot] = nextM;
          if (nextM > leaderM) leaderM = nextM;

          const gEl = racerGroupRefs.current[r.slot];
          if (gEl) {
            const coords = computeRacerSvgCoords(r, nextM, track);
            const smoothAngle = stepAngle(animAngleRef.current[r.slot], coords.angleDeg, angAlpha);
            animAngleRef.current[r.slot] = smoothAngle;
            gEl.setAttribute('transform', `translate(${coords.x.toFixed(2)}, ${coords.y.toFixed(2)})`);
            const bEl = racerBodyRefs.current[r.slot];
            if (bEl) bEl.setAttribute('transform', `rotate(${smoothAngle.toFixed(1)})`);
          }
        }

        if (anchor.safetyCarTicks > 0 && scGroupRef.current) {
          const scCoords = computeSafetyCarSvgCoords(leaderM, track);
          const smoothScAngle = stepAngle(
            animScAngleRef.current ?? undefined,
            scCoords.angleDeg,
            angAlpha
          );
          animScAngleRef.current = smoothScAngle;
          scGroupRef.current.setAttribute(
            'transform',
            `translate(${scCoords.x.toFixed(2)}, ${scCoords.y.toFixed(2)})`
          );
          if (scBodyRef.current) {
            scBodyRef.current.setAttribute('transform', `rotate(${smoothScAngle.toFixed(1)})`);
          }
        }
      } else {
        lastFrameMs = now;
      }
      rafId = window.requestAnimationFrame(stepFrame);
    };

    rafId = window.requestAnimationFrame(stepFrame);
    return () => window.cancelAnimationFrame(rafId);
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
                    const link = buildTelegramMiniAppLink(`race_${room.code}`);
                    const lockNote = room.hasPassword
                      ? isEn
                        ? ' (ask me for the password)'
                        : ' (пароль спроси у меня)'
                      : '';
                    const text = isEn
                      ? `🏎️ Join my CryptoHobo Grand Prix "${room.title}" (${activeTrack.enName})! Code: ${room.code}${lockNote}\n${link}`
                      : `🏎️ Залетай в CryptoHobo Гран-При «${room.title}» (${activeTrack.ruName})! Код: ${room.code}${lockNote}\n${link}`;
                    onShareInvite(text);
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
          {(room.status === 'racing' || room.status === 'finished') && (() => {
            const myRacer = room.me
              ? room.racers.find((x) => !x.isBot && x.slot === room.me?.slot) || null
              : null;
            const myTireMeta = myRacer ? TIRE_META[myRacer.tireCompound] || TIRE_META.medium : null;
            const myTempMeta = myRacer ? getTempMeta(myRacer.tireTemp, isEn) : null;
            const scTicks = room.safetyCarTicks || 0;
            const isSc = scTicks > 0 && room.status === 'racing';
            const scSec = Math.max(1, Math.ceil((scTicks * (room.tickMs || RACE_TICK_MS)) / 1000));
            const scReasonText =
              room.safetyCarReason === 'storm'
                ? isEn
                  ? 'Heavy rain aquaplaning'
                  : 'Сильный ливень'
                : isEn
                  ? 'Track debris'
                  : 'Обломки на трассе';
            const leaderTotalM = Math.max(
              0,
              ...room.racers.map((r) =>
                room.status === 'racing'
                  ? (animDistRef.current[r.slot] ?? r.totalDistanceM)
                  : r.totalDistanceM
              )
            );
            const scInitialCoords = isSc
              ? computeSafetyCarSvgCoords(leaderTotalM, activeTrack)
              : null;
            const ersPct = myRacer ? Math.max(0, Math.min(100, Math.round(myRacer.ers))) : 0;

            return (
            <div className="space-y-1.5">
              {/* Unified 1-Screen Cockpit: Slim Header + Locked Telemetry + Forecast + Live 2D Circuit + Stable Controls */}
              <div
                className={`rounded-2xl bg-[#0c101b] border p-2 space-y-1.5 ${
                  isSc
                    ? 'border-amber-400/60'
                    : room.me?.punctured && room.status === 'racing'
                      ? 'border-rose-400/65'
                      : 'border-slate-800/90'
                }`}
              >
                {/* Row 0: Clean Track & Lap Header (no weather/DRS clutter) */}
                <div className="flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                    <span className="font-extrabold text-white font-mono-num shrink-0">
                      {room.status === 'finished'
                        ? isEn
                          ? 'FINISH'
                          : 'ФИНИШ'
                        : `${isEn ? 'LAP' : 'КРУГ'} ${Math.min(
                            activeTrack.totalLaps,
                            Math.max(1, ...room.racers.map((r) => r.lap + 1))
                          )}/${activeTrack.totalLaps}`}
                    </span>
                    <span className="shrink-0 text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
                    <span className="text-[11px] font-semibold text-slate-300">
                      {isEn ? activeTrack.enName : activeTrack.ruName}
                    </span>
                  </div>

                  {room.status === 'racing' && (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          playSfx('nav');
                          setRulesOpen(true);
                        }}
                        aria-label={isEn ? 'Rules' : 'Правила'}
                        className="w-7 h-7 rounded-lg bg-[#070a12] border border-slate-800 text-slate-300 hover:text-white flex items-center justify-center"
                      >
                        <HelpCircle className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setLeaveConfirmOpen(true)}
                        aria-label={isEn ? 'Leave race' : 'Выйти'}
                        className="w-7 h-7 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/40 text-rose-200 flex items-center justify-center"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                {/* Row 1: Locked 1-Line Telemetry Strip (fixed height — never wraps or shifts layout) */}
                {myRacer && myTireMeta && myTempMeta && (
                  <div className="min-h-[18px] flex items-center justify-between gap-2 text-[10.5px] sm:text-[11px] font-mono-num text-slate-300 whitespace-nowrap overflow-hidden">
                    <div className="flex items-center gap-1.5 min-w-0 truncate">
                      <span className="font-extrabold text-emerald-300">
                        {isEn ? `P${myRacer.position}` : `${myRacer.position} место`}
                      </span>
                      <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
                      <span className={`font-bold ${myTireMeta.color}`}>
                        {isEn ? myTireMeta.enShort : myTireMeta.ruShort} {Math.round(myRacer.tireWear)}%
                      </span>
                      <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
                      <span className={myTempMeta.cls}>{Math.round(myRacer.tireTemp)}°</span>
                      <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
                      <span className="text-amber-300 font-bold">⚡{ersPct}%</span>
                    </div>
                    {myRacer.bestLapMs != null && (
                      <span className="text-slate-300 shrink-0">⏱️{formatLapTimeMs(myRacer.bestLapMs)}</span>
                    )}
                  </div>
                )}

                {/* Row 2: Compact Unclipped Weather Forecast Lap Strip */}
                {room.status === 'racing' && room.forecast && room.forecast.length > 0 && (() => {
                  const curLap = Math.min(
                    activeTrack.totalLaps,
                    Math.max(1, ...room.racers.map((r) => r.lap + 1))
                  );
                  return (
                    <div className="flex items-center gap-1" aria-label={isEn ? 'Weather forecast' : 'Прогноз погоды'}>
                      {room.forecast.map((seg, idx) => {
                        const span = Math.max(1, seg.toLap - seg.fromLap + 1);
                        const activeSeg = curLap >= seg.fromLap && curLap <= seg.toLap;
                        const icon = seg.weather === 'rain' ? '🌧️' : seg.weather === 'cloudy' ? '⛅' : '☀️';
                        const tone =
                          seg.weather === 'rain'
                            ? activeSeg
                              ? 'bg-sky-500/25 border-sky-400/70 text-sky-100'
                              : 'bg-sky-950/40 border-sky-500/25 text-sky-300/80'
                            : seg.weather === 'cloudy'
                              ? activeSeg
                                ? 'bg-slate-600/35 border-slate-400/70 text-white'
                                : 'bg-slate-900/80 border-slate-800 text-slate-400'
                              : activeSeg
                                ? 'bg-amber-500/20 border-amber-400/70 text-amber-100'
                                : 'bg-amber-950/25 border-amber-500/20 text-amber-300/75';
                        return (
                          <div
                            key={`${seg.fromLap}-${seg.toLap}-${idx}`}
                            style={{ flexGrow: span }}
                            className={`min-w-fit px-1.5 py-0.5 rounded-md border text-[10.5px] font-mono-num font-bold flex items-center justify-center gap-1 whitespace-nowrap transition ${tone}`}
                          >
                            <span aria-hidden="true">{icon}</span>
                            <span>
                              {seg.fromLap}–{seg.toLap}
                            </span>
                            {activeSeg && <span className="w-1.5 h-1.5 rounded-full bg-current shrink-0" />}
                          </div>
                        );
                      })}
                    </div>
                  );
                })()}

                {/* Live 2D SVG Track Map + Single In-Window HUD Overlays (0 layout shift) */}
                <div className="relative rounded-xl bg-[#070a12] border border-slate-800/80 overflow-hidden">
                  {room.status === 'racing' && (
                    <div className="pointer-events-none absolute top-1.5 inset-x-1.5 z-10 flex items-center justify-between gap-1.5">
                      <div>
                        {isSc ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/20 border border-amber-400/65 text-[10px] font-extrabold font-mono-num text-amber-100 backdrop-blur-xs whitespace-nowrap">
                            🟡 SC | {scReasonText}<span className="mx-1 text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>{scSec}s
                          </span>
                        ) : myRacer?.inSlipstream && !myRacer.punctured ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-cyan-500/25 border border-cyan-400/65 text-[10px] font-extrabold font-mono-num text-cyan-100 backdrop-blur-xs animate-pulse whitespace-nowrap">
                            💨 DRS
                          </span>
                        ) : (myRacer?.ersDefendTicks || 0) > 0 && !myRacer?.punctured ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-sky-500/25 border border-sky-400/65 text-[10px] font-extrabold font-mono-num text-sky-100 backdrop-blur-xs whitespace-nowrap">
                            🛡️ {isEn ? 'DEFEND' : 'ОБОРОНА'}
                          </span>
                        ) : null}
                      </div>

                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-bold backdrop-blur-xs whitespace-nowrap ${
                          room.weather === 'rain'
                            ? 'bg-sky-950/85 border-sky-400/60 text-sky-200'
                            : room.weather === 'cloudy'
                              ? 'bg-slate-900/85 border-slate-600/60 text-slate-200'
                              : 'bg-amber-950/75 border-amber-400/50 text-amber-200'
                        }`}
                      >
                        {room.weather === 'rain' ? (
                          <>
                            <CloudRain className="w-3 h-3 shrink-0" />
                            <span>{isEn ? 'Rain' : 'Дождь'}</span>
                          </>
                        ) : room.weather === 'cloudy' ? (
                          <>
                            <Snowflake className="w-3 h-3 shrink-0" />
                            <span>{isEn ? 'Cloudy' : 'Облачно'}</span>
                          </>
                        ) : (
                          <>
                            <Sun className="w-3 h-3 shrink-0" />
                            <span>{isEn ? 'Dry' : 'Сухо'}</span>
                          </>
                        )}
                      </span>
                    </div>
                  )}

                  {room.status === 'racing' && (room.me?.punctured || room.me?.pitQueuedCompound) && (
                    <div className="pointer-events-none absolute bottom-1.5 inset-x-1.5 z-10 flex items-center justify-between gap-1.5">
                      <div>
                        {room.me?.punctured && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-950/90 border border-rose-400/80 text-[10px] font-extrabold text-rose-100 backdrop-blur-xs animate-pulse whitespace-nowrap">
                            {isEn
                              ? '💥 Puncture — pick pit tyres'
                              : '💥 Прокол — выберите шины на пит'}
                          </span>
                        )}
                      </div>
                      {room.me?.pitQueuedCompound && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-950/90 border border-amber-400/65 text-[10px] font-extrabold font-mono-num text-amber-200 backdrop-blur-xs whitespace-nowrap">
                          🔧{' '}
                          {isEn
                            ? `Pit → ${TIRE_META[room.me.pitQueuedCompound].enShort}`
                            : `Пит → ${TIRE_META[room.me.pitQueuedCompound].ruShort}`}
                        </span>
                      )}
                    </div>
                  )}

                  <svg viewBox="0 0 320 150" className="w-full h-[112px] sm:h-[138px]">
                    {/* Track Outer Curb / Shoulder */}
                    <polygon
                      points={activeTrack.svgPoints.map((p) => `${p[0]},${p[1]}`).join(' ')}
                      fill="none"
                      stroke="#1e293b"
                      strokeWidth="17"
                      strokeLinejoin="round"
                    />
                    {/* Asphalt */}
                    <polygon
                      points={activeTrack.svgPoints.map((p) => `${p[0]},${p[1]}`).join(' ')}
                      fill="none"
                      stroke={room.weather === 'rain' ? '#0f2537' : '#334155'}
                      strokeWidth="11"
                      strokeLinejoin="round"
                    />
                    {/* Racing Centerline (amber dashed during Safety Car) */}
                    <polygon
                      points={activeTrack.svgPoints.map((p) => `${p[0]},${p[1]}`).join(' ')}
                      fill="none"
                      stroke={isSc ? 'rgba(251,191,36,0.55)' : 'rgba(255,255,255,0.16)'}
                      strokeWidth={isSc ? '1.6' : '1'}
                      strokeDasharray="4 4"
                      strokeLinejoin="round"
                    />
                    {/* Start / Finish Marker */}
                    <line
                      x1={activeTrack.svgPoints[0][0]}
                      y1={activeTrack.svgPoints[0][1] - 8.5}
                      x2={activeTrack.svgPoints[0][0]}
                      y2={activeTrack.svgPoints[0][1] + 8.5}
                      stroke="#f8fafc"
                      strokeWidth="2.5"
                    />
                    {/* Safety Car Pace Vehicle (when active — RAF owns transform to prevent 1Hz re-render stutter) */}
                    {isSc && scInitialCoords && (
                      <g
                        ref={(el) => {
                          scGroupRef.current = el;
                          if (el && !el.getAttribute('transform')) {
                            el.setAttribute(
                              'transform',
                              `translate(${scInitialCoords.x.toFixed(2)}, ${scInitialCoords.y.toFixed(2)})`
                            );
                          }
                        }}
                      >
                        <circle
                          r="12"
                          fill="none"
                          stroke="#fbbf24"
                          strokeWidth="1.4"
                          strokeDasharray="3 2"
                          opacity="0.9"
                        />
                        <g
                          ref={(el) => {
                            scBodyRef.current = el;
                            if (el && !el.getAttribute('transform')) {
                              el.setAttribute(
                                'transform',
                                `rotate(${scInitialCoords.angleDeg.toFixed(1)})`
                              );
                            }
                          }}
                        >
                          <rect
                            x="-9"
                            y="-5"
                            width="18"
                            height="10"
                            rx="3.5"
                            fill="#f59e0b"
                            stroke="#fef3c7"
                            strokeWidth="1.5"
                          />
                          {/* Amber lightbar */}
                          <rect x="-1.5" y="-4" width="3" height="8" rx="1" fill="#fef08a" />
                        </g>
                        <text
                          x="0"
                          y="2.2"
                          textAnchor="middle"
                          fontSize="5.8"
                          fontWeight="900"
                          fill="#070a12"
                        >
                          SC
                        </text>
                      </g>
                    )}
                    {/* Racer Cars (sorted so player's car draws on top; RAF owns transform during live race) */}
                    {[...room.racers]
                      .sort(
                        (a, b) =>
                          Number(a.slot === room.me?.slot) - Number(b.slot === room.me?.slot)
                      )
                      .map((r) => {
                        const totalM =
                          room.status === 'racing'
                            ? (animDistRef.current[r.slot] ?? r.totalDistanceM)
                            : r.totalDistanceM;
                        const coords = computeRacerSvgCoords(r, totalM, activeTrack);
                        const isMe = Boolean(room.me && r.slot === room.me.slot);
                        const col = SLOT_COLORS[r.slot % SLOT_COLORS.length];
                        const isBoosting = r.ersBoostTicks > 0;
                        const isDefending = (r.ersDefendTicks || 0) > 0;
                        const isPunctured = Boolean(r.punctured);
                        const isPitting = r.pitRemainingTicks > 0;
                        return (
                          <g
                            key={r.slot}
                            ref={(el) => {
                              racerGroupRefs.current[r.slot] = el;
                              if (el && (room.status !== 'racing' || !el.getAttribute('transform'))) {
                                el.setAttribute(
                                  'transform',
                                  `translate(${coords.x.toFixed(2)}, ${coords.y.toFixed(2)})`
                                );
                              }
                            }}
                          >
                            {isMe && (
                              <circle
                                r="11.5"
                                fill="none"
                                stroke="#ffffff"
                                strokeWidth="1.4"
                                opacity="0.82"
                              />
                            )}
                            {isDefending && !isPitting && (
                              <circle
                                r="9.8"
                                fill="none"
                                stroke="#38bdf8"
                                strokeWidth="1.7"
                                opacity="0.92"
                              />
                            )}
                            {isPunctured && !isPitting && (
                              <circle
                                r="10.2"
                                fill="none"
                                stroke="#f43f5e"
                                strokeWidth="1.6"
                                strokeDasharray="3 2"
                                opacity="0.95"
                              />
                            )}
                            {isPitting && (
                              <circle
                                r="10.5"
                                fill="none"
                                stroke="#f59e0b"
                                strokeWidth="1.4"
                                strokeDasharray="2.5 2"
                                opacity="0.9"
                              />
                            )}
                            <g
                              ref={(el) => {
                                racerBodyRefs.current[r.slot] = el;
                                if (el && (room.status !== 'racing' || !el.getAttribute('transform'))) {
                                  el.setAttribute(
                                    'transform',
                                    `rotate(${coords.angleDeg.toFixed(1)})`
                                  );
                                }
                              }}
                            >
                              {isBoosting && (
                                <polygon
                                  points="-15,-3 -7.5,0 -15,3"
                                  fill="#fbbf24"
                                  opacity="0.95"
                                />
                              )}
                              <rect
                                x="-8.5"
                                y="-4.8"
                                width="17"
                                height="9.6"
                                rx="4.2"
                                fill={col}
                                stroke={isBoosting ? '#fde68a' : isDefending ? '#7dd3fc' : '#070a12'}
                                strokeWidth="1.5"
                              />
                              {/* Front windshield / nose direction indicator */}
                              <polygon
                                points="2.5,-2.6 6.5,-1.5 6.5,1.5 2.5,2.6"
                                fill="rgba(7,10,18,0.55)"
                              />
                            </g>
                            <text
                              x="-0.8"
                              y="2.4"
                              textAnchor="middle"
                              fontSize="6.8"
                              fontWeight="900"
                              fill="#070a12"
                            >
                              {r.position}
                            </text>
                          </g>
                        );
                      })}
                  </svg>
                </div>

                {/* Compact Fixed-Geometry Pit-Wall Controls (NEVER shifts height on puncture / SC / pit) */}
                {room.status === 'racing' && room.me && (
                  <div className="space-y-1.5">
                    {/* Row 1: Pace Mode (3 crisp unclipped buttons) */}
                    <div className="grid grid-cols-3 gap-1.5">
                      {(
                        [
                          { id: 'conserve', ru: 'Беречь', en: 'Save', icon: Snowflake },
                          { id: 'balanced', ru: 'Баланс', en: 'Norm', icon: Gauge },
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
                            className={`min-h-[35px] px-2 rounded-xl border text-[11px] font-extrabold flex items-center justify-center gap-1 whitespace-nowrap transition active:scale-[0.98] ${
                              active
                                ? pm.id === 'push'
                                  ? 'bg-rose-500/22 border-rose-400 text-rose-100'
                                  : pm.id === 'conserve'
                                    ? 'bg-sky-500/22 border-sky-400 text-sky-100'
                                    : 'bg-emerald-500/22 border-emerald-400 text-emerald-100'
                                : 'bg-[#070a12] border-slate-800 text-slate-300'
                            }`}
                          >
                            <Icon className="w-3.5 h-3.5 shrink-0" />
                            <span>{isEn ? pm.en : pm.ru}</span>
                          </button>
                        );
                      })}
                    </div>

                    {/* Row 2: ERS Boost & Defend (concise unclipped labels + inner charge bar) */}
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        disabled={
                          isSc ||
                          room.me.ersBoostTicks > 0 ||
                          (room.me.ersDefendTicks || 0) > 0 ||
                          room.me.ers < RACE_ERS_BOOST_COST ||
                          room.me.pitRemainingTicks > 0 ||
                          Boolean(room.me.punctured)
                        }
                        onClick={() => void handleRaceControl({ activateErs: true })}
                        className={`relative overflow-hidden min-h-[35px] px-2 rounded-xl border text-[11px] font-extrabold flex items-center justify-center gap-1.5 whitespace-nowrap transition active:scale-[0.98] ${
                          room.me.ersBoostTicks > 0
                            ? 'bg-amber-500/25 border-amber-400 text-amber-100'
                            : !isSc &&
                                (room.me.ersDefendTicks || 0) === 0 &&
                                !room.me.punctured &&
                                room.me.ers >= RACE_ERS_BOOST_COST
                              ? 'bg-amber-500 hover:bg-amber-400 border-amber-400 text-slate-950'
                              : 'bg-[#070a12] border-slate-800 text-slate-400'
                        }`}
                      >
                        <Zap className="w-3.5 h-3.5 shrink-0 relative z-10" />
                        <span className="relative z-10">
                          {isSc
                            ? isEn
                              ? 'SC Locked'
                              : 'SC | Стоп'
                            : room.me.ersBoostTicks > 0
                              ? isEn
                                ? 'BOOSTING'
                                : 'РЫВОК!'
                              : isEn
                                ? `Boost -${RACE_ERS_BOOST_COST}%`
                                : `Рывок -${RACE_ERS_BOOST_COST}%`}
                        </span>
                        <span
                          aria-hidden="true"
                          className="absolute bottom-0 left-0 h-[2px] bg-amber-400/80 transition-all"
                          style={{ width: `${ersPct}%` }}
                        />
                      </button>

                      <button
                        type="button"
                        disabled={
                          isSc ||
                          (room.me.ersDefendTicks || 0) > 0 ||
                          room.me.ersBoostTicks > 0 ||
                          room.me.ers < RACE_ERS_DEFEND_COST ||
                          room.me.pitRemainingTicks > 0 ||
                          Boolean(room.me.punctured)
                        }
                        onClick={() => void handleRaceControl({ activateDefend: true })}
                        className={`relative overflow-hidden min-h-[35px] px-2 rounded-xl border text-[11px] font-extrabold flex items-center justify-center gap-1.5 whitespace-nowrap transition active:scale-[0.98] ${
                          (room.me.ersDefendTicks || 0) > 0
                            ? 'bg-sky-500/25 border-sky-400 text-sky-100'
                            : !isSc &&
                                room.me.ersBoostTicks === 0 &&
                                !room.me.punctured &&
                                room.me.ers >= RACE_ERS_DEFEND_COST
                              ? 'bg-sky-500 hover:bg-sky-400 border-sky-400 text-slate-950'
                              : 'bg-[#070a12] border-slate-800 text-slate-400'
                        }`}
                      >
                        <Shield className="w-3.5 h-3.5 shrink-0 relative z-10" />
                        <span className="relative z-10">
                          {isSc
                            ? isEn
                              ? 'SC Locked'
                              : 'SC | Стоп'
                            : (room.me.ersDefendTicks || 0) > 0
                              ? isEn
                                ? 'DEFENDING'
                                : 'ОБОРОНА!'
                              : isEn
                                ? `Defend -${RACE_ERS_DEFEND_COST}%`
                                : `Защита -${RACE_ERS_DEFEND_COST}%`}
                        </span>
                        <span
                          aria-hidden="true"
                          className="absolute bottom-0 left-0 h-[2px] bg-sky-400/80 transition-all"
                          style={{ width: `${ersPct}%` }}
                        />
                      </button>
                    </div>

                    {/* Row 3: Pit-Stop Tires (fixed-border wrapper highlights on puncture with 0px shift) */}
                    <div
                      className={`flex items-center gap-1 p-0.5 rounded-xl border transition-colors ${
                        room.me.punctured
                          ? 'bg-rose-500/15 border-rose-400/80'
                          : isSc
                            ? 'bg-amber-500/10 border-amber-400/45'
                            : 'border-transparent'
                      }`}
                    >
                      <span
                        className={`text-[10.5px] font-extrabold shrink-0 px-1 flex items-center gap-1 whitespace-nowrap ${
                          room.me.punctured
                            ? 'text-rose-200'
                            : isSc
                              ? 'text-amber-300'
                              : 'text-slate-400'
                        }`}
                      >
                        <Wrench className="w-3 h-3 shrink-0" />
                        <span>{isEn ? 'Pit' : 'Пит'}</span>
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
                            className={`flex-1 min-w-0 min-h-[34px] px-1 rounded-lg border text-[10.5px] sm:text-[11px] font-extrabold whitespace-nowrap transition active:scale-[0.98] ${
                              queued
                                ? `${tm.bg} ${tm.color} ring-1 ring-white/40`
                                : room.me?.punctured
                                  ? 'bg-[#070a12] border-rose-400/45 text-white hover:border-rose-300'
                                  : isSc
                                    ? 'bg-[#070a12] border-amber-500/35 text-slate-200 hover:border-amber-400'
                                    : 'bg-[#070a12] border-slate-800 text-slate-300 hover:border-slate-600'
                            }`}
                          >
                            {isEn ? tm.enShort : tm.ruShort}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* Finished Podium & Rematch Actions */}
              {room.status === 'finished' && (() => {
                const flRacer =
                  room.fastestLapSlot !== null && room.fastestLapSlot !== undefined
                    ? room.racers.find((x) => x.slot === room.fastestLapSlot)
                    : null;
                return (
                <div className="rounded-2xl bg-[#0c101b] border border-emerald-400/40 p-3.5 space-y-2.5">
                  <div className="text-xs text-slate-200 space-y-1">
                    <div>
                      {room.mode === 'ranked'
                        ? isEn
                          ? 'Ranked rewards & driver rating updated on the server.'
                          : 'Призы и рейтинг гонщика начислены сервером.'
                        : isEn
                          ? 'Practice complete (MMR unchanged; best lap saved to Track Records).'
                          : 'Тренировка завершена (общий MMR не изменён, лучший круг записан в рейтинг трассы).'}
                    </div>
                    {flRacer && room.fastestLapMs && (
                      <div className="text-xs font-mono-num text-amber-300 font-bold">
                        ⚡ {isEn ? 'Fastest lap' : 'Лучший круг'}: {flRacer.nick} |{' '}
                        {formatLapTimeMs(room.fastestLapMs)}
                        {room.mode === 'ranked' && !flRacer.isBot
                          ? ` (+${RACE_FASTEST_LAP_MMR_BONUS} MMR)`
                          : ''}
                      </div>
                    )}
                  </div>

                  {/* Host Rematch Next Track & Weather Switcher */}
                  {room.me?.isHost && !room.me.rematchVoted ? (
                    <div className="p-2.5 rounded-xl bg-[#070a12] border border-slate-800/90 space-y-2">
                      <div className="flex items-center justify-between gap-2 text-[11px] font-bold text-slate-400">
                        <span>{isEn ? 'Next race setup' : 'Трасса и погода для реванша'}</span>
                        <button
                          type="button"
                          onClick={() => {
                            playSfx('click');
                            const pool = RACE_TRACK_ORDER.filter((t) => t !== rematchTrack);
                            const pick = pool[Math.floor(Math.random() * pool.length)] || RACE_TRACK_ORDER[0];
                            setRematchTrack(pick);
                          }}
                          className="px-2 py-0.5 rounded-md bg-slate-800 hover:bg-slate-700 text-emerald-300 font-extrabold transition"
                        >
                          🎲 {isEn ? 'Random' : 'Случайная'}
                        </button>
                      </div>
                      <div className="flex flex-col sm:flex-row gap-2">
                        <select
                          value={rematchTrack}
                          onChange={(e) => {
                            playSfx('click');
                            setRematchTrack(e.target.value as RaceTrackId);
                          }}
                          className="flex-1 min-h-[38px] px-2.5 rounded-xl bg-[#0c101b] border border-slate-700 text-xs font-bold text-white outline-none focus:border-emerald-400"
                        >
                          {RACE_TRACK_ORDER.map((tid) => {
                            const tr = RACE_TRACKS[tid];
                            return (
                              <option key={tid} value={tid}>
                                {isEn ? tr.enName : tr.ruName} ({tr.totalLaps} {isEn ? 'L' : 'кр.'})
                              </option>
                            );
                          })}
                        </select>
                        <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-[#0c101b] border border-slate-800 shrink-0">
                          {(['auto', 'dry', 'mixed', 'wet'] as const).map((wp) => {
                            const meta = WEATHER_PRESET_META[wp];
                            const active = rematchWeather === wp;
                            return (
                              <button
                                key={wp}
                                type="button"
                                title={isEn ? meta.en : meta.ru}
                                onClick={() => {
                                  playSfx('click');
                                  setRematchWeather(wp);
                                }}
                                className={`min-h-[30px] px-2 rounded-lg border text-xs font-bold transition ${
                                  active
                                    ? meta.activeCls
                                    : 'border-transparent text-slate-400 hover:text-white'
                                }`}
                              >
                                {meta.icon}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  ) : room.rematchTrackId ? (
                    <div className="px-2.5 py-1.5 rounded-xl bg-[#070a12] border border-slate-800/90 text-xs text-slate-300 flex items-center gap-1.5 flex-wrap">
                      <span className="text-slate-400">{isEn ? 'Next grid:' : 'След. трасса:'}</span>
                      <span className="font-extrabold text-emerald-300">
                        {isEn
                          ? (RACE_TRACKS[room.rematchTrackId] || activeTrack).enName
                          : (RACE_TRACKS[room.rematchTrackId] || activeTrack).ruName}
                      </span>
                      {room.rematchWeatherPreset && (
                        <span className="text-slate-300">
                          | {WEATHER_PRESET_META[room.rematchWeatherPreset].icon}{' '}
                          {isEn
                            ? WEATHER_PRESET_META[room.rematchWeatherPreset].en
                            : WEATHER_PRESET_META[room.rematchWeatherPreset].ru}
                        </span>
                      )}
                    </div>
                  ) : null}

                  <div className="flex flex-wrap gap-2">
                    {room.me?.bestLapMs != null && (
                      <button
                        type="button"
                        onClick={() => {
                          const myLap = formatLapTimeMs(room.me!.bestLapMs!);
                          const myRacer = room.racers.find((r) => r.slot === room.me!.slot);
                          const myPos = myRacer?.position ?? 1;
                          const myCarSpec = RACE_CAR_SPECS[room.me!.carId];
                          const carLabel = myCarSpec
                            ? isEn
                              ? myCarSpec.enName
                              : myCarSpec.ruName
                            : room.me!.carId;
                          const link = buildTelegramMiniAppLink('race');
                          const text = isEn
                            ? `🏎️ CryptoHobo Grand Prix | P${myPos} on ${activeTrack.enName} (${carLabel}) | Best lap: ⏱️ ${myLap}! Beat my time:\n${link}`
                            : `🏎️ CryptoHobo Гран-При | ${myPos}-е место на трассе «${activeTrack.ruName}» (${carLabel}) | Лучший круг: ⏱️ ${myLap}! Попробуй побить:\n${link}`;
                          onShareInvite(text);
                        }}
                        className="min-h-[42px] px-3 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/50 text-amber-200 text-xs font-extrabold flex items-center justify-center gap-1.5 transition active:scale-95"
                      >
                        <Share2 className="w-3.5 h-3.5 shrink-0" />
                        <span>{isEn ? 'Share Lap' : 'Поделиться'}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busy || Boolean(room.me?.rematchVoted)}
                      onClick={() => {
                        playSfx('click');
                        void rematchRaceRemote(
                          room.code,
                          room.me?.isHost
                            ? { trackId: rematchTrack, weatherPreset: rematchWeather }
                            : undefined
                        ).then((r) => {
                          if (r.ok && r.room) {
                            playSfx('race_lobby');
                            applyEconomy(r.myEconomy);
                            setRoom(r.room);
                          } else if (r.error) {
                            playSfx('error');
                            notify(mapRaceError(r.error, isEn));
                          }
                        });
                      }}
                      className="flex-1 min-h-[42px] px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold disabled:opacity-50 transition active:scale-[0.98]"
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
                      className="min-h-[42px] px-3.5 rounded-xl bg-[#070a12] border border-slate-800 text-xs font-bold text-slate-300"
                    >
                      {isEn ? 'Lobby' : 'В лобби'}
                    </button>
                  </div>
                </div>
                );
              })()}

              {/* 4-Driver Live Telemetry & Standings (below controls) */}
              <RaceStandingsList room={room} isEn={isEn} />

              {/* Live Commentary Feed */}
              <RaceCommentaryFeed room={room} isEn={isEn} />
            </div>
            );
          })()}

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
