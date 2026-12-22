import React from 'react';
import { Share2, Zap } from 'lucide-react';
import {
  formatLapTimeMs,
  RACE_CAR_SPECS,
  RACE_FASTEST_LAP_MMR_BONUS,
  RACE_TRACK_ORDER,
  RACE_TRACKS,
  type RaceRoomView,
  type RaceTrackSpec,
  type RaceTrackId,
  type RaceWeatherPreset,
} from '../../core/race';
import { rematchRaceRemote, type RaceEconomySnapshot } from '../../utils/api/minigamesApi';
import type { SoundKind } from '../../utils/soundFx';
import { buildTelegramMiniAppLink } from '../../utils/telegram';
import type { InviteShareCardParams } from '../../utils/shareCard';
import { mapRaceError, WEATHER_PRESET_META } from './raceConstants';

interface RaceFinishCardProps {
  room: RaceRoomView;
  activeTrack: RaceTrackSpec;
  isEn: boolean;
  busy: boolean;
  rematchTrack: RaceTrackId;
  rematchWeather: RaceWeatherPreset;
  onSetRematchTrack: (track: RaceTrackId) => void;
  onSetRematchWeather: (weather: RaceWeatherPreset) => void;
  onApplyEconomy: (eco?: RaceEconomySnapshot) => void;
  onSetRoom: (room: RaceRoomView) => void;
  onShareInvite: (text: string, card?: InviteShareCardParams) => void;
  onLeaveRoom: () => void;
  notify: (msg: string) => void;
  playSfx: (kind: SoundKind, extra?: { mult?: number }) => void;
}

export const RaceFinishCard: React.FC<RaceFinishCardProps> = ({
  room,
  activeTrack,
  isEn,
  busy,
  rematchTrack,
  rematchWeather,
  onSetRematchTrack,
  onSetRematchWeather,
  onApplyEconomy,
  onSetRoom,
  onShareInvite,
  onLeaveRoom,
  notify,
  playSfx,
}) => {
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
          <div className="text-xs font-mono-num text-amber-300 font-bold inline-flex items-center gap-1">
            <Zap className="w-3.5 h-3.5 shrink-0" />
            <span>
              {isEn ? 'Fastest lap' : 'Лучший круг'}: {flRacer.nick} |{' '}
              {formatLapTimeMs(room.fastestLapMs)}
              {room.mode === 'ranked' && !flRacer.isBot
                ? ` (+${RACE_FASTEST_LAP_MMR_BONUS} MMR)`
                : ''}
            </span>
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
                onSetRematchTrack(pick);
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
                onSetRematchTrack(e.target.value as RaceTrackId);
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
                      onSetRematchWeather(wp);
                    }}
                    className={`min-h-[30px] px-2 rounded-lg border text-xs font-bold transition ${
                      active ? meta.activeCls : 'border-transparent text-slate-400 hover:text-white'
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
              const trackName = isEn ? activeTrack.enName : activeTrack.ruName;
              const text = isEn
                ? [
                    `🏁 CRYPTOHOBO · LAP RECORD`,
                    `━━━━━━━━━━`,
                    `🏆 Finish: P${myPos}`,
                    `🛣️ Track: ${trackName}`,
                    `🚗 Car: ${carLabel}`,
                    `⏱️ Best lap: ${myLap}`,
                    `━━━━━━━━━━`,
                    `Try to beat my time:\n${link}`,
                  ].join('\n')
                : [
                    `🏁 CRYPTOHOBO · ЛУЧШИЙ КРУГ`,
                    `━━━━━━━━━━`,
                    `🏆 Финиш: ${myPos}-е место`,
                    `🛣️ Трасса: «${trackName}»`,
                    `🚗 Болид: ${carLabel}`,
                    `⏱️ Рекорд: ${myLap}`,
                    `━━━━━━━━━━`,
                    `Попробуй побить моё время:\n${link}`,
                  ].join('\n');
              onShareInvite(text, {
                kind: 'race_lap',
                lang: isEn ? 'en' : 'ru',
                title: trackName,
                subtitle: `${isEn ? `Finished P${myPos}` : `Финиш: ${myPos}-е место`} · ${carLabel}`,
                heroValue: myLap,
                badges: [
                  `🏆 ${isEn ? `P${myPos}` : `${myPos}-е место`}`,
                  `🚗 ${carLabel}`,
                ],
                fileName: `cryptohobo-lap-${room.code.toLowerCase()}.png`,
                startParam: 'race',
                buttonText: isEn ? '🏁 Beat My Lap' : '🏁 Побить мой рекорд',
              });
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
              room.me?.isHost ? { trackId: rematchTrack, weatherPreset: rematchWeather } : undefined
            ).then((r) => {
              if (r.ok && r.room) {
                playSfx('race_lobby');
                onApplyEconomy(r.myEconomy);
                onSetRoom(r.room);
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
          onClick={onLeaveRoom}
          className="min-h-[42px] px-3.5 rounded-xl bg-[#070a12] border border-slate-800 text-xs font-bold text-slate-300"
        >
          {isEn ? 'Lobby' : 'В лобби'}
        </button>
      </div>
    </div>
  );
};
