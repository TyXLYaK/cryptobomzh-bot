import React from 'react';
import {
  ArrowRight,
  ChevronDown,
  Lock,
  Plus,
  RefreshCw,
  X,
  Zap,
} from 'lucide-react';
import {
  RACE_ENTRY_FEE_USD,
  RACE_TRACK_ORDER,
  RACE_TRACKS,
  type RaceCarClassFilter,
  type RaceRoomSummary,
  type RaceTrackId,
  type RaceWeatherPreset,
} from '../../core/race';
import type { SoundKind } from '../../utils/soundFx';
import { WEATHER_PRESET_META } from './raceConstants';

export interface RaceLobbyViewProps {
  isEn: boolean;
  busy: boolean;
  loading: boolean;
  rooms: RaceRoomSummary[];
  joinCode: string;
  setJoinCode: (value: string) => void;
  joinPassword: string;
  setJoinPassword: (value: string) => void;
  createOpen: boolean;
  setCreateOpen: React.Dispatch<React.SetStateAction<boolean>>;
  createAdvancedOpen: boolean;
  setCreateAdvancedOpen: React.Dispatch<React.SetStateAction<boolean>>;
  createTitle: string;
  setCreateTitle: (value: string) => void;
  createTrack: RaceTrackId;
  setCreateTrack: (value: RaceTrackId) => void;
  createClass: RaceCarClassFilter;
  setCreateClass: (value: RaceCarClassFilter) => void;
  createFormat: 'ranked' | 'practice' | 'solo_bots';
  setCreateFormat: (value: 'ranked' | 'practice' | 'solo_bots') => void;
  createWeather: RaceWeatherPreset;
  setCreateWeather: (value: RaceWeatherPreset) => void;
  createFillBots: boolean;
  setCreateFillBots: React.Dispatch<React.SetStateAction<boolean>>;
  createPublic: boolean;
  setCreatePublic: React.Dispatch<React.SetStateAction<boolean>>;
  createPw: string;
  setCreatePw: (value: string) => void;
  onQuickMatch: () => void | Promise<void>;
  onLoadLobby: () => void | Promise<void>;
  onJoinRoom: (code: string, password?: string) => void | Promise<void>;
  onCreateRoom: () => void | Promise<void>;
  playSfx: (kind: SoundKind, extra?: { mult?: number }) => void;
}

export const RaceLobbyView: React.FC<RaceLobbyViewProps> = ({
  isEn,
  busy,
  loading,
  rooms,
  joinCode,
  setJoinCode,
  joinPassword,
  setJoinPassword,
  createOpen,
  setCreateOpen,
  createAdvancedOpen,
  setCreateAdvancedOpen,
  createTitle,
  setCreateTitle,
  createTrack,
  setCreateTrack,
  createClass,
  setCreateClass,
  createFormat,
  setCreateFormat,
  createWeather,
  setCreateWeather,
  createFillBots,
  setCreateFillBots,
  createPublic,
  setCreatePublic,
  createPw,
  setCreatePw,
  onQuickMatch,
  onLoadLobby,
  onJoinRoom,
  onCreateRoom,
  playSfx,
}) => {
  return (
    <div className="space-y-2.5">
      {/* Action bar: Quick Match + Create + Compact Code Entry */}
      <div className="rounded-2xl bg-[#0c101b] border border-emerald-500/35 p-3 space-y-2.5">
        <button
          type="button"
          disabled={busy}
          onClick={() => void onQuickMatch()}
          className="w-full h-10 px-3.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 disabled:opacity-50 text-slate-950 text-xs font-black flex items-center justify-center gap-1.5 shadow-md shadow-emerald-950/50 transition active:scale-[0.98]"
        >
          <Zap className="w-4 h-4 shrink-0" />
          <span>{isEn ? 'Quick Match (Auto-Join or Create)' : 'Быстрый подбор'}</span>
        </button>

        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              playSfx('nav');
              setCreateOpen((v) => !v);
            }}
            className="flex-1 h-9 px-3 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/45 text-emerald-100 text-xs font-extrabold flex items-center justify-center gap-1.5"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>{isEn ? 'Create Grand Prix' : 'Создать заезд'}</span>
          </button>
          <button
            type="button"
            onClick={() => void onLoadLobby()}
            disabled={loading}
            aria-label={isEn ? 'Refresh' : 'Обновить'}
            className="w-9 h-9 rounded-xl bg-[#070a12] border border-slate-800 text-slate-300 hover:text-white flex items-center justify-center shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void onJoinRoom(joinCode, joinPassword);
          }}
          className="pt-2 border-t border-slate-800/80 flex items-center gap-1.5"
        >
          <input
            type="text"
            value={joinCode}
            onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
            placeholder={isEn ? 'CODE' : 'КОД'}
            maxLength={8}
            className="w-20 sm:w-28 h-9 px-2.5 rounded-xl bg-[#070a12] border border-slate-700/90 focus:border-emerald-400 outline-none text-xs font-mono-num font-bold text-white uppercase placeholder:text-slate-500 shrink-0"
          />
          <input
            type="text"
            value={joinPassword}
            onChange={(e) => setJoinPassword(e.target.value)}
            placeholder={isEn ? 'Password (opt.)' : 'Пароль (необяз.)'}
            maxLength={24}
            className="flex-1 min-w-0 h-9 px-2.5 rounded-xl bg-[#070a12] border border-slate-700/90 focus:border-emerald-400 outline-none text-xs text-white placeholder:text-slate-500"
          />
          <button
            type="submit"
            disabled={!joinCode.trim() || busy}
            className="h-9 px-3 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/35 disabled:bg-slate-800 border border-emerald-400/45 disabled:border-slate-700 text-emerald-100 disabled:text-slate-500 text-xs font-extrabold flex items-center gap-1 shrink-0 transition active:scale-95"
          >
            <span>{isEn ? 'Join' : 'Войти'}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </form>

        {createOpen && (() => {
          const selTrack = RACE_TRACKS[createTrack] || RACE_TRACKS.avenue;
          const isSoloBots = createFormat === 'solo_bots';
          const trackTrait =
            selTrack.straightWeight >= 0.6
              ? isEn
                ? 'High Speed'
                : 'Скоростная'
              : selTrack.cornerWeight >= 0.55
                ? isEn
                  ? 'Technical'
                  : 'Техничная'
                : isEn
                  ? 'Balanced'
                  : 'Баланс';
          return (
            <div
              onClick={(e) => e.target === e.currentTarget && setCreateOpen(false)}
              className="fixed inset-0 z-[75] bg-black/75 sm:backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
              role="dialog"
              aria-modal="true"
            >
              <div className="w-full sm:max-w-md max-h-[88vh] rounded-t-3xl sm:rounded-2xl bg-[#0c101b] border border-emerald-500/45 flex flex-col overflow-hidden shadow-2xl unlock-enter">
                <div className="sm:hidden pt-1.5 pb-0.5 bg-[#070a12] flex justify-center">
                  <span className="w-10 h-1 rounded-full bg-slate-600/70" />
                </div>
                <div className="px-4 py-3 bg-[#070a12] border-b border-slate-800/90 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="text-lg leading-none shrink-0">🏎️</span>
                    <div className="min-w-0">
                      <div className="font-extrabold text-[15px] text-white leading-tight truncate">
                        {isEn ? 'Create Grand Prix' : 'Создать заезд'}
                      </div>
                      <div className="text-xs text-slate-400 font-mono-num truncate">
                        {isEn ? selTrack.enName : selTrack.ruName}<span className="mx-1 text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>{selTrack.totalLaps}{' '}
                        {isEn ? 'laps' : 'кр.'}<span className="mx-1 text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>{WEATHER_PRESET_META[createWeather].icon}{' '}
                        {isEn ? WEATHER_PRESET_META[createWeather].en : WEATHER_PRESET_META[createWeather].ru}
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
                  {/* Format 3-Way Segmented Control */}
                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        playSfx('click');
                        setCreateFormat('ranked');
                      }}
                      className={`min-h-[52px] px-2.5 py-2 rounded-xl border text-left transition active:scale-[0.98] ${
                        createFormat === 'ranked'
                          ? 'bg-amber-500/18 border-amber-400/65 text-amber-100'
                          : 'bg-[#070a12] border-slate-800 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      <div className="text-xs font-extrabold truncate">
                        {isEn ? '🏆 Ranked' : '🏆 Рейтинг'}
                      </div>
                      <div className="text-[11px] opacity-85 font-mono-num truncate mt-0.5">
                        ${RACE_ENTRY_FEE_USD}<span className="mx-1 text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>{isEn ? 'Prizes' : 'Призы'}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        playSfx('click');
                        setCreateFormat('practice');
                      }}
                      className={`min-h-[52px] px-2.5 py-2 rounded-xl border text-left transition active:scale-[0.98] ${
                        createFormat === 'practice'
                          ? 'bg-emerald-500/18 border-emerald-400/65 text-emerald-100'
                          : 'bg-[#070a12] border-slate-800 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      <div className="text-xs font-extrabold truncate">
                        {isEn ? '🤝 Lobby' : '🤝 Лобби'}
                      </div>
                      <div className="text-[11px] opacity-85 truncate mt-0.5">
                        $0 | {isEn ? 'Friends' : 'С друзьями'}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        playSfx('click');
                        setCreateFormat('solo_bots');
                      }}
                      className={`min-h-[52px] px-2.5 py-2 rounded-xl border text-left transition active:scale-[0.98] ${
                        isSoloBots
                          ? 'bg-sky-500/20 border-sky-400/65 text-sky-100'
                          : 'bg-[#070a12] border-slate-800 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      <div className="text-xs font-extrabold truncate">
                        {isEn ? '🤖 Bots' : '🤖 Боты'}
                      </div>
                      <div className="text-[11px] opacity-85 truncate mt-0.5">
                        $0 | {isEn ? 'Instant' : 'Быстро'}
                      </div>
                    </button>
                  </div>

                  {/* Horizontal Snap-Scroll Circuit Strip (10 Tracks, zero vertical bloat) */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-xs font-bold text-slate-300">
                      <span>
                        {isEn ? `Circuit (${RACE_TRACK_ORDER.length})` : `Трасса (${RACE_TRACK_ORDER.length})`}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          playSfx('click');
                          const pool = RACE_TRACK_ORDER.filter((t) => t !== createTrack);
                          const pick = pool[Math.floor(Math.random() * pool.length)] || RACE_TRACK_ORDER[0];
                          setCreateTrack(pick);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-slate-800/90 hover:bg-slate-700 border border-slate-700/80 text-[11px] font-extrabold text-emerald-300 transition active:scale-95"
                      >
                        🎲 {isEn ? 'Random' : 'Случайная'}
                      </button>
                    </div>
                    <div className="flex gap-2 overflow-x-auto pb-1.5 custom-scroll snap-x">
                      {RACE_TRACK_ORDER.map((tid) => {
                        const tr = RACE_TRACKS[tid];
                        const selected = createTrack === tr.id;
                        return (
                          <button
                            key={tr.id}
                            type="button"
                            onClick={() => {
                              playSfx('click');
                              setCreateTrack(tr.id);
                            }}
                            className={`w-[138px] shrink-0 snap-start px-2.5 py-2 rounded-xl border flex flex-col gap-1.5 text-left transition active:scale-[0.98] ${
                              selected
                                ? 'bg-emerald-500/18 border-emerald-400/70 text-white'
                                : 'bg-[#070a12] border-slate-800 text-slate-300 hover:border-slate-700'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1.5">
                              <svg
                                viewBox="0 0 320 150"
                                className="w-11 h-6 shrink-0 opacity-95"
                                aria-hidden="true"
                              >
                                <polygon
                                  points={tr.svgPoints.map((p) => `${p[0]},${p[1]}`).join(' ')}
                                  fill="none"
                                  stroke={selected ? '#34d399' : '#64748b'}
                                  strokeWidth="16"
                                  strokeLinejoin="round"
                                />
                              </svg>
                              <span className="text-[11px] font-mono-num text-slate-400 shrink-0">
                                🌧️{tr.baseRainChance}%
                              </span>
                            </div>
                            <div className="text-xs font-extrabold leading-tight truncate">
                              {isEn ? tr.enName : tr.ruName}
                            </div>
                            <div className="text-[11px] text-slate-400 font-mono-num truncate">
                              {tr.totalLaps} {isEn ? 'laps' : 'кр.'}<span className="mx-1 text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>{tr.wearMul.toFixed(1)}x
                            </div>
                          </button>
                        );
                      })}
                    </div>
                    <div className="px-2.5 py-1.5 rounded-lg bg-[#070a12] border border-slate-800/80 flex items-center justify-between gap-2 text-[11px] font-mono-num text-slate-300">
                      <span className="truncate font-bold text-emerald-300">
                        {isEn ? selTrack.enName : selTrack.ruName}
                      </span>
                      <span className="shrink-0 text-slate-400">
                        {trackTrait}<span className="mx-1 text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>{isEn ? 'Wear' : 'Износ'} {selTrack.wearMul.toFixed(1)}x
                      </span>
                    </div>
                  </div>

                  {/* Weather & Car Class Stacked Cleanly */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs font-bold text-slate-300">
                      <span>{isEn ? 'Weather & Rain' : 'Погода и дождь'}</span>
                      <span className="text-[11px] text-slate-400 font-mono-num">
                        {createWeather === 'auto'
                          ? isEn
                            ? `Rain ${selTrack.baseRainChance}%`
                            : `Дождь ${selTrack.baseRainChance}%`
                          : isEn
                            ? WEATHER_PRESET_META[createWeather].enHint
                            : WEATHER_PRESET_META[createWeather].ruHint}
                      </span>
                    </div>
                    <div className="grid grid-cols-4 gap-1.5 p-1 rounded-xl bg-[#070a12] border border-slate-800/90">
                      {(['auto', 'dry', 'mixed', 'wet'] as const).map((wp) => {
                        const meta = WEATHER_PRESET_META[wp];
                        const active = createWeather === wp;
                        return (
                          <button
                            key={wp}
                            type="button"
                            onClick={() => {
                              playSfx('click');
                              setCreateWeather(wp);
                            }}
                            className={`min-h-[40px] px-1 rounded-lg border text-xs font-extrabold flex items-center justify-center gap-1 whitespace-nowrap transition active:scale-[0.98] ${
                              active
                                ? meta.activeCls
                                : 'text-slate-400 hover:text-white border-transparent'
                            }`}
                          >
                            <span aria-hidden="true">{meta.icon}</span>
                            <span className="truncate">{isEn ? meta.en : meta.ru}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="text-xs font-bold text-slate-300">
                      {isEn ? 'Car Class' : 'Класс авто'}
                    </div>
                    <div className="grid grid-cols-4 gap-1.5 p-1 rounded-xl bg-[#070a12] border border-slate-800/90">
                      {(
                        [
                          { id: 'all', ru: 'Все', en: 'All' },
                          { id: 'D', ru: 'Класс D', en: 'Class D' },
                          { id: 'B', ru: 'Класс B', en: 'Class B' },
                          { id: 'S', ru: 'Класс S', en: 'Class S' },
                        ] as const
                      ).map((cls) => (
                        <button
                          key={cls.id}
                          type="button"
                          onClick={() => {
                            playSfx('click');
                            setCreateClass(cls.id);
                          }}
                          className={`min-h-[40px] rounded-lg text-xs font-extrabold transition ${
                            createClass === cls.id
                              ? 'bg-indigo-500/25 border border-indigo-400/55 text-indigo-100'
                              : 'text-slate-400 hover:text-white border border-transparent'
                          }`}
                        >
                          {isEn ? cls.en : cls.ru}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Collapsible Extra Settings (keeps main modal crisp and scroll-free) */}
                  {isSoloBots ? (
                    <div className="px-3 py-2 rounded-xl bg-sky-500/10 border border-sky-500/30 text-xs text-sky-200 leading-snug">
                      {isEn
                        ? 'Instant solo race vs 3 bots ($0). Best lap counts toward Track Records.'
                        : 'Быстрый одиночный старт против 3 ботов ($0). Лучший круг идёт в рекорды трассы.'}
                    </div>
                  ) : (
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
                            {createPublic
                              ? isEn
                                ? 'Public'
                                : 'Открытая'
                              : isEn
                                ? 'Private'
                                : 'Приватная'}
                            {createFillBots ? (isEn ? ' | Bots' : ' | Боты') : ''}
                          </span>
                        </div>
                        <ChevronDown
                          className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${
                            createAdvancedOpen ? 'rotate-180' : ''
                          }`}
                        />
                      </button>

                      {createAdvancedOpen && (
                        <div className="px-3 pb-3 pt-1.5 border-t border-slate-800/80 space-y-2.5">
                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              role="switch"
                              aria-checked={createFillBots}
                              onClick={() => {
                                playSfx('toggle');
                                setCreateFillBots((v) => !v);
                              }}
                              className={`min-h-[42px] px-2.5 py-1.5 rounded-xl border flex items-center justify-between gap-2 text-left transition ${
                                createFillBots
                                  ? 'bg-emerald-500/12 border-emerald-500/45 text-white'
                                  : 'bg-[#0c101b] border-slate-800 text-slate-400'
                              }`}
                            >
                              <span className="text-xs font-bold truncate">
                                {isEn ? 'AI Bots' : 'Боты до 4'}
                              </span>
                              <span
                                className={`w-8 h-4.5 rounded-full p-0.5 flex items-center transition-colors shrink-0 ${
                                  createFillBots ? 'bg-emerald-500 justify-end' : 'bg-slate-700 justify-start'
                                }`}
                              >
                                <span className="w-3.5 h-3.5 rounded-full bg-white shadow" />
                              </span>
                            </button>

                            <button
                              type="button"
                              role="switch"
                              aria-checked={createPublic}
                              onClick={() => {
                                playSfx('toggle');
                                setCreatePublic((v) => !v);
                              }}
                              className={`min-h-[42px] px-2.5 py-1.5 rounded-xl border flex items-center justify-between gap-2 text-left transition ${
                                createPublic
                                  ? 'bg-emerald-500/12 border-emerald-500/45 text-white'
                                  : 'bg-[#0c101b] border-slate-800 text-slate-400'
                              }`}
                            >
                              <span className="text-xs font-bold truncate">
                                {createPublic
                                  ? isEn
                                    ? 'Public'
                                    : 'Открытая'
                                  : isEn
                                    ? 'Private'
                                    : 'По коду'}
                              </span>
                              <span
                                className={`w-8 h-4.5 rounded-full p-0.5 flex items-center transition-colors shrink-0 ${
                                  createPublic ? 'bg-emerald-500 justify-end' : 'bg-slate-700 justify-start'
                                }`}
                              >
                                <span className="w-3.5 h-3.5 rounded-full bg-white shadow" />
                              </span>
                            </button>
                          </div>

                          <div className={createPublic ? '' : 'grid grid-cols-2 gap-2'}>
                            <input
                              type="text"
                              value={createTitle}
                              onChange={(e) => setCreateTitle(e.target.value)}
                              maxLength={36}
                              placeholder={isEn ? 'Room title (optional)' : 'Название (необяз.)'}
                              className="w-full min-h-[40px] px-3 rounded-xl bg-[#0c101b] border border-slate-800 focus:border-emerald-400 outline-none text-xs text-white placeholder:text-slate-500 transition"
                            />
                            {!createPublic && (
                              <input
                                type="text"
                                value={createPw}
                                onChange={(e) => setCreatePw(e.target.value)}
                                maxLength={24}
                                placeholder={isEn ? 'Password (opt.)' : 'Пароль (необяз.)'}
                                className="w-full min-h-[40px] px-3 rounded-xl bg-[#0c101b] border border-slate-800 focus:border-emerald-400 outline-none text-xs text-white placeholder:text-slate-500 transition"
                              />
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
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
                    type="button"
                    onClick={() => void onCreateRoom()}
                    disabled={busy}
                    className={`flex-1 min-h-[44px] px-4 rounded-xl disabled:from-slate-800 disabled:to-slate-800 disabled:text-slate-500 text-slate-950 text-[13px] font-extrabold transition active:scale-[0.98] ${
                      isSoloBots
                        ? 'bg-gradient-to-r from-sky-400 to-cyan-400 hover:from-sky-300 hover:to-cyan-300'
                        : 'bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400'
                    }`}
                  >
                    {isSoloBots
                      ? isEn
                        ? 'Start vs Bots ($0)'
                        : 'Старт с ботами ($0)'
                      : createFormat === 'ranked'
                        ? isEn
                          ? `Launch Ranked ($${RACE_ENTRY_FEE_USD})`
                          : `Создать ($${RACE_ENTRY_FEE_USD})`
                        : isEn
                          ? 'Launch Lobby ($0)'
                          : 'Создать ($0)'}
                  </button>
                </div>
              </div>
            </div>
          );
        })()}
      </div>

      {/* Compact Open Races List */}
      <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-2.5 space-y-1.5">
        <div className="flex items-center justify-between px-1">
          <h3 className="text-xs font-extrabold text-white">
            {isEn ? 'Open Starting Grids' : 'Открытые заезды'}
          </h3>
          <span className="text-[11px] text-slate-400 font-mono-num font-bold">{rooms.length}</span>
        </div>

        {rooms.length === 0 ? (
          <div className="rounded-xl bg-[#070a12] border border-slate-800/80 py-4 px-3 text-center text-xs text-slate-400 font-semibold">
            {isEn
              ? 'No active grids yet. Create a Ranked or Practice race above!'
              : 'Пока нет открытых заездов. Создайте заезд выше!'}
          </div>
        ) : (
          <div className="space-y-1.5">
            {rooms.map((rm) => {
              const tr = RACE_TRACKS[rm.trackId] || RACE_TRACKS.avenue;
              const isWaiting = rm.status === 'waiting';
              return (
                <div
                  key={rm.code}
                  className="px-2.5 py-2 rounded-xl bg-[#070a12] border border-slate-800/90 hover:border-slate-700/90 flex items-center justify-between gap-2 transition"
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        title={isWaiting ? (isEn ? 'Waiting' : 'Набор') : isEn ? 'Racing' : 'В заезде'}
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          isWaiting ? 'bg-emerald-400' : 'bg-amber-400'
                        }`}
                      />
                      <span className="text-xs font-extrabold text-white truncate">{rm.title}</span>
                      {rm.hasPassword && <Lock className="w-3 h-3 text-amber-300 shrink-0" />}
                      <span className="text-[10px] font-mono-num text-slate-500 shrink-0">#{rm.code}</span>
                    </div>
                    <div className="text-[11px] text-slate-400 font-mono-num flex flex-wrap items-center gap-1.5 leading-tight">
                      <span className="text-slate-300 font-sans font-semibold truncate max-w-[125px]">
                        {isEn ? tr.enName : tr.ruName}
                      </span>
                      {rm.weatherPreset && rm.weatherPreset !== 'auto' && (
                        <>
                          <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
                          <span className="text-sky-300">
                            {WEATHER_PRESET_META[rm.weatherPreset].icon}{' '}
                            {isEn
                              ? WEATHER_PRESET_META[rm.weatherPreset].en
                              : WEATHER_PRESET_META[rm.weatherPreset].ru}
                          </span>
                        </>
                      )}
                      <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
                      <span className={rm.mode === 'ranked' ? 'text-amber-300 font-bold' : ''}>
                        {rm.mode === 'ranked'
                          ? isEn
                            ? `Ranked $${rm.entryFeeUsd}`
                            : `Рейтинг $${rm.entryFeeUsd}`
                          : isEn
                            ? 'Free $0'
                            : 'Тренировка $0'}
                      </span>
                      <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
                      <span>{rm.humanCount}/{rm.maxPlayers}</span>
                    </div>
                  </div>

                  {isWaiting || rm.isJoined ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void onJoinRoom(rm.code)}
                      className="h-8 px-2.5 rounded-lg bg-emerald-500/18 hover:bg-emerald-500/32 border border-emerald-400/45 text-emerald-100 text-[11px] font-extrabold flex items-center gap-1 shrink-0 whitespace-nowrap transition active:scale-95"
                    >
                      <span>{rm.isJoined ? (isEn ? 'Enter' : 'Открыть') : isEn ? 'Join' : 'Войти'}</span>
                      <ArrowRight className="w-3 h-3" />
                    </button>
                  ) : (
                    <span className="text-[10px] font-bold text-amber-300/90 px-1.5 shrink-0 whitespace-nowrap">
                      {isEn ? 'Racing' : 'В пути'}
                    </span>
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
