import React, { useEffect, useRef, type Dispatch, type MutableRefObject, type SetStateAction } from 'react';
import {
  CloudRain,
  Flame,
  Gauge,
  HelpCircle,
  LogOut,
  Shield,
  Snowflake,
  Sun,
  Wrench,
  Zap,
} from 'lucide-react';
import {
  formatLapTimeMs,
  RACE_ERS_BOOST_COST,
  RACE_ERS_DEFEND_COST,
  RACE_TICK_MS,
  RACE_TRACKS,
  type RacePaceMode,
  type RaceRoomView,
  type RaceTireCompound,
  type RaceTrackId,
  type RaceTrackSpec,
  type RaceWeatherPreset,
} from '../../core/race';
import type { RaceEconomySnapshot } from '../../utils/api/minigamesApi';
import type { InviteShareCardParams } from '../../utils/shareCard';
import type { SoundKind } from '../../utils/soundFx';
import {
  computeRacerSvgCoords,
  computeSafetyCarSvgCoords,
  getTempMeta,
  SLOT_COLORS,
  TIRE_META,
} from './raceConstants';
import { RaceFinishCard } from './RaceFinishCard';
import { RaceCommentaryFeed, RaceStandingsList } from './RaceStandingsAndChat';

interface RaceLiveCockpitProps {
  room: RaceRoomView;
  activeTrack: RaceTrackSpec;
  isEn: boolean;
  busy: boolean;
  lastPollRttRef: MutableRefObject<number>;
  rematchTrack: RaceTrackId;
  rematchWeather: RaceWeatherPreset;
  onSetRematchTrack: (track: RaceTrackId) => void;
  onSetRematchWeather: (weather: RaceWeatherPreset) => void;
  onApplyEconomy: (eco?: RaceEconomySnapshot) => void;
  onSetRoom: Dispatch<SetStateAction<RaceRoomView | null>>;
  onRaceControl: (patch: {
    pace?: RacePaceMode;
    pitCompound?: RaceTireCompound | null;
    activateErs?: boolean;
    activateDefend?: boolean;
  }) => void;
  onOpenRules: () => void;
  onRequestLeave: () => void;
  onLeaveRoom: () => void;
  onShareInvite: (text: string, card?: InviteShareCardParams) => void;
  notify: (msg: string) => void;
  playSfx: (kind: SoundKind, extra?: { mult?: number }) => void;
}

export const RaceLiveCockpit: React.FC<RaceLiveCockpitProps> = ({
  room,
  activeTrack,
  isEn,
  busy,
  lastPollRttRef,
  rematchTrack,
  rematchWeather,
  onSetRematchTrack,
  onSetRematchWeather,
  onApplyEconomy,
  onSetRoom,
  onRaceControl,
  onOpenRules,
  onRequestLeave,
  onLeaveRoom,
  onShareInvite,
  notify,
  playSfx,
}) => {
  const animDistRef = useRef<Record<number, number>>({});
  const animVelRef = useRef<Record<number, number>>({});
  const animAngleRef = useRef<Record<number, number>>({});
  const animScAngleRef = useRef<number | null>(null);
  const clockOffsetRef = useRef<number | null>(null);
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

  // Sync smooth interpolation anchor whenever server race snapshot arrives
  useEffect(() => {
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
  }, [room, lastPollRttRef]);

  // Client-side 60 FPS requestAnimationFrame direct SVG DOM interpolation (zero React re-renders per frame)
  useEffect(() => {
    if (room.status !== 'racing') return;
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
  }, [room.code, room.status]);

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
  const scInitialCoords = isSc ? computeSafetyCarSvgCoords(leaderTotalM, activeTrack) : null;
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
        {/* Row 0: Clean Track & Lap Header */}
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
                onClick={onOpenRules}
                aria-label={isEn ? 'Rules' : 'Правила'}
                className="w-7 h-7 rounded-lg bg-[#070a12] border border-slate-800 text-slate-300 hover:text-white flex items-center justify-center"
              >
                <HelpCircle className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={onRequestLeave}
                aria-label={isEn ? 'Leave race' : 'Выйти'}
                className="w-7 h-7 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/40 text-rose-200 flex items-center justify-center"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* Row 1: Locked 1-Line Telemetry Strip */}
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
              <span className="text-amber-300 font-bold inline-flex items-center gap-0.5">
                <Zap className="w-3 h-3 shrink-0" />
                <span>{ersPct}%</span>
              </span>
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

        {/* Live 2D SVG Track Map + Single In-Window HUD Overlays */}
        <div className="relative rounded-xl bg-[#070a12] border border-slate-800/80 overflow-hidden">
          {room.status === 'racing' && (
            <div className="pointer-events-none absolute top-1.5 inset-x-1.5 z-10 flex items-center justify-between gap-1.5">
              <div>
                {isSc ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-950/92 border border-amber-400/65 text-[10px] font-extrabold font-mono-num text-amber-100 whitespace-nowrap">
                    🟡 SC | {scReasonText}<span className="mx-1 text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>{scSec}s
                  </span>
                ) : myRacer?.inSlipstream && !myRacer.punctured ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-cyan-950/92 border border-cyan-400/65 text-[10px] font-extrabold font-mono-num text-cyan-100 animate-pulse whitespace-nowrap">
                    💨 DRS
                  </span>
                ) : (myRacer?.ersDefendTicks || 0) > 0 && !myRacer?.punctured ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-sky-950/92 border border-sky-400/65 text-[10px] font-extrabold font-mono-num text-sky-100 whitespace-nowrap">
                    🛡️ {isEn ? 'DEFEND' : 'ОБОРОНА'}
                  </span>
                ) : null}
              </div>

              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-bold whitespace-nowrap ${
                  room.weather === 'rain'
                    ? 'bg-sky-950/92 border-sky-400/60 text-sky-200'
                    : room.weather === 'cloudy'
                      ? 'bg-slate-900/92 border-slate-600/60 text-slate-200'
                      : 'bg-amber-950/88 border-amber-400/50 text-amber-200'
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
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-950/95 border border-rose-400/80 text-[10px] font-extrabold text-rose-100 animate-pulse whitespace-nowrap">
                    {isEn
                      ? '💥 Puncture — pick pit tyres'
                      : '💥 Прокол — выберите шины на пит'}
                  </span>
                )}
              </div>
              {room.me?.pitQueuedCompound && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-950/95 border border-amber-400/65 text-[10px] font-extrabold font-mono-num text-amber-200 whitespace-nowrap">
                  🔧{' '}
                  {isEn
                    ? `Pit → ${TIRE_META[room.me.pitQueuedCompound].enShort}`
                    : `Пит → ${TIRE_META[room.me.pitQueuedCompound].ruShort}`}
                </span>
              )}
            </div>
          )}

          <svg viewBox="0 0 320 150" className="w-full h-[112px] sm:h-[138px]">
            <polygon
              points={activeTrack.svgPoints.map((p) => `${p[0]},${p[1]}`).join(' ')}
              fill="none"
              stroke="#1e293b"
              strokeWidth="17"
              strokeLinejoin="round"
            />
            <polygon
              points={activeTrack.svgPoints.map((p) => `${p[0]},${p[1]}`).join(' ')}
              fill="none"
              stroke={room.weather === 'rain' ? '#0f2537' : '#334155'}
              strokeWidth="11"
              strokeLinejoin="round"
            />
            <polygon
              points={activeTrack.svgPoints.map((p) => `${p[0]},${p[1]}`).join(' ')}
              fill="none"
              stroke={isSc ? 'rgba(251,191,36,0.55)' : 'rgba(255,255,255,0.16)'}
              strokeWidth={isSc ? '1.6' : '1'}
              strokeDasharray="4 4"
              strokeLinejoin="round"
            />
            <line
              x1={activeTrack.svgPoints[0][0]}
              y1={activeTrack.svgPoints[0][1] - 8.5}
              x2={activeTrack.svgPoints[0][0]}
              y2={activeTrack.svgPoints[0][1] + 8.5}
              stroke="#f8fafc"
              strokeWidth="2.5"
            />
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

        {/* Compact Fixed-Geometry Pit-Wall Controls */}
        {room.status === 'racing' && room.me && (
          <div className="space-y-1.5">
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
                    onClick={() => onRaceControl({ pace: pm.id })}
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
                onClick={() => onRaceControl({ activateErs: true })}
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
                  className="absolute bottom-0 left-0 h-[2px] bg-amber-400/80 transition-[width]"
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
                onClick={() => onRaceControl({ activateDefend: true })}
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
                  className="absolute bottom-0 left-0 h-[2px] bg-sky-400/80 transition-[width]"
                  style={{ width: `${ersPct}%` }}
                />
              </button>
            </div>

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
                    onClick={() => onRaceControl({ pitCompound: queued ? null : c })}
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
      {room.status === 'finished' && (
        <RaceFinishCard
          room={room}
          activeTrack={activeTrack}
          isEn={isEn}
          busy={busy}
          rematchTrack={rematchTrack}
          rematchWeather={rematchWeather}
          onSetRematchTrack={onSetRematchTrack}
          onSetRematchWeather={onSetRematchWeather}
          onApplyEconomy={onApplyEconomy}
          onSetRoom={onSetRoom}
          onShareInvite={onShareInvite}
          onLeaveRoom={onLeaveRoom}
          notify={notify}
          playSfx={playSfx}
        />
      )}

      {/* 4-Driver Live Telemetry & Standings */}
      <RaceStandingsList room={room} isEn={isEn} />

      {/* Live Commentary Feed */}
      <RaceCommentaryFeed room={room} isEn={isEn} />
    </div>
  );
};
