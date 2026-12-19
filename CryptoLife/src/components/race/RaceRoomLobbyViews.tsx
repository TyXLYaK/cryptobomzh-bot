import React from 'react';
import { Check, CloudRain, Flag, Lock, Snowflake, Sun } from 'lucide-react';
import {
  isCarAllowedInClass,
  RACE_CAR_ORDER,
  RACE_CAR_SPECS,
  RACE_PERKS,
  type RacePerkId,
  type RaceRoomView,
  type RaceTireCompound,
} from '../../core/race';
import { AvatarDisplay } from '../AvatarDisplay';
import { VehicleCardIcon } from '../VehicleArt';
import { SLOT_COLORS, TIRE_META } from './raceConstants';

export interface RaceWaitingGridProps {
  room: RaceRoomView;
  isEn: boolean;
  busy: boolean;
  onStartRoom: () => void;
}

export const RaceWaitingGrid: React.FC<RaceWaitingGridProps> = ({
  room,
  isEn,
  busy,
  onStartRoom,
}) => (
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
        onClick={onStartRoom}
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
);

export interface RaceSetupBriefingProps {
  room: RaceRoomView;
  isEn: boolean;
  busy: boolean;
  unlockedCarIds: string[];
  onSetupUpdate: (patch: {
    carId?: string;
    startTire?: RaceTireCompound;
    perk?: RacePerkId;
    ready?: boolean;
  }) => void;
  onStartRoom: () => void;
}

export const RaceSetupBriefing: React.FC<RaceSetupBriefingProps> = ({
  room,
  isEn,
  busy,
  unlockedCarIds,
  onSetupUpdate,
  onStartRoom,
}) => {
  if (!room.me) return null;
  return (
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
                onClick={() => onSetupUpdate({ carId: cid })}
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
                  ⚡{spec.topSpeed} | 🛡️{spec.defense} | 🛞{spec.tireSave}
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
                onClick={() => onSetupUpdate({ startTire: comp })}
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
                onClick={() => onSetupUpdate({ perk: pk.id })}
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
          onClick={() => onSetupUpdate({ ready: !room.me?.ready })}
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
            onClick={onStartRoom}
            className="min-h-[44px] px-3.5 rounded-xl bg-amber-500/20 border border-amber-400/50 text-amber-100 text-xs font-extrabold shrink-0"
          >
            {isEn ? 'Start Now' : 'Старт сейчас'}
          </button>
        )}
      </div>
    </div>
  );
};
