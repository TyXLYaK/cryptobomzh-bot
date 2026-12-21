import React from 'react';
import { Lock, RefreshCw, Timer, Trophy } from 'lucide-react';
import {
  formatLapTimeMs,
  RACE_CAR_ORDER,
  RACE_CAR_SPECS,
  RACE_TRACK_ORDER,
  RACE_TRACKS,
  RACE_UPGRADES,
  type RaceCarClassFilter,
  type RaceLapRecordEntry,
  type RaceLeaderboardEntry,
  type RaceTrackId,
  type RaceUpgradeId,
} from '../../core/race';
import type { Lang } from '../../types/game';
import { tr } from '../../utils/i18n';
import type { SoundKind } from '../../utils/soundFx';
import { AvatarDisplay } from '../AvatarDisplay';
import { RankBadge } from '../RankBadge';
import { VehicleCardIcon } from '../VehicleArt';

interface RaceGarageTabProps {
  lang: Lang;
  balanceUsd: number;
  myUpgrades: Partial<Record<RaceUpgradeId, number>>;
  unlockedCarIds: string[];
  busy: boolean;
  onBuyUpgrade: (id: RaceUpgradeId) => void;
}

export const RaceGarageTab: React.FC<RaceGarageTabProps> = ({
  lang,
  balanceUsd,
  myUpgrades,
  unlockedCarIds,
  busy,
  onBuyUpgrade,
}) => (
  <div className="space-y-3">
    {/* Racing Upgrades Shop */}
    <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3 space-y-2.5">
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-extrabold text-white">
          {tr(lang, 'Гоночный тюнинг (навсегда)', 'Motorsport Tuning Lab')}
        </h3>
        <span className="text-xs font-mono-num font-bold text-emerald-300">
          ${balanceUsd.toLocaleString('en-US', { maximumFractionDigits: 2 })}
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {RACE_UPGRADES.map((upg) => {
          const lvl = myUpgrades[upg.id] || 0;
          const isMax = lvl >= upg.maxLevel;
          const price = isMax ? 0 : upg.prices[lvl];
          const canAfford = balanceUsd >= price;
          return (
            <div
              key={upg.id}
              className="p-2.5 rounded-xl bg-[#070a12] border border-slate-800/90 flex flex-col justify-between gap-2"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-extrabold text-white">
                    {upg.icon} {tr(lang, upg.ruName, upg.enName)}
                  </div>
                  <span className="text-[11px] font-mono-num font-bold text-sky-300">
                    {lvl}/{upg.maxLevel}
                  </span>
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  {tr(lang, upg.ruDesc, upg.enDesc)}
                </div>
              </div>
              <button
                type="button"
                disabled={isMax || !canAfford || busy}
                onClick={() => onBuyUpgrade(upg.id)}
                className={`min-h-[38px] w-full rounded-lg text-xs font-extrabold font-mono-num transition ${
                  isMax
                    ? 'bg-emerald-500/15 border border-emerald-400/40 text-emerald-200'
                    : canAfford
                      ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                      : 'bg-slate-800/70 text-slate-500'
                }`}
              >
                {isMax
                  ? tr(lang, 'МАКС. УРОВЕНЬ', 'MAXED')
                  : tr(
                      lang,
                      `Прокачать $${price.toLocaleString('en-US')}`,
                      `Upgrade $${price.toLocaleString('en-US')}`
                    )}
              </button>
            </div>
          );
        })}
      </div>
    </div>

    {/* Player's Unlocked Car Garage */}
    <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3 space-y-2.5">
      <div>
        <h3 className="text-xs font-extrabold text-white">
          {tr(lang, 'Ваш автопарк в гонках', 'Your Racing Fleet')}
        </h3>
        <p className="text-[11px] text-slate-400 mt-0.5">
          {tr(
            lang,
            'Покупайте машины в Городском магазине — каждая тачка имеет свои сильные стороны.',
            'Buy cars in the City Shop to unlock new classes. In Mixed races (BoP), every car stays competitive.'
          )}
        </p>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {RACE_CAR_ORDER.map((cid) => {
          const spec = RACE_CAR_SPECS[cid];
          const unlocked = unlockedCarIds.includes(cid);
          return (
            <div
              key={cid}
              className={`p-2.5 rounded-xl border flex items-center gap-2.5 ${
                unlocked
                  ? 'bg-[#070a12] border-slate-800'
                  : 'bg-[#070a12] border-slate-900 opacity-55'
              }`}
            >
              <div className="w-20 h-12 shrink-0 flex items-center justify-center relative">
                <VehicleCardIcon carId={cid} className="w-full h-full" />
                {!unlocked && <Lock className="w-3.5 h-3.5 text-slate-400 absolute top-0 right-0" />}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-extrabold text-white truncate">
                    {tr(lang, spec.ruName, spec.enName)}
                  </span>
                  <span className="text-[10px] font-mono-num text-amber-300 font-bold shrink-0">
                    {spec.carClass}
                  </span>
                </div>
                <div className="text-[10px] text-slate-400 truncate mt-0.5">
                  {tr(lang, spec.ruTrait, spec.enTrait)}
                </div>
                <div className="text-[10px] font-mono-num text-slate-300 mt-1">
                  ⚡{spec.topSpeed} | 🎯{spec.cornering} | 🛡️{spec.defense} | 🛞{spec.tireSave} | 🌧️{spec.wetGrip}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  </div>
);

interface RaceLeaderboardTabProps {
  lang: Lang;
  loading: boolean;
  lbTab: 'mmr' | 'laps';
  setLbTab: (tab: 'mmr' | 'laps') => void;
  lbTrack: RaceTrackId;
  setLbTrack: (track: RaceTrackId) => void;
  lbClass: RaceCarClassFilter;
  setLbClass: (cls: RaceCarClassFilter) => void;
  leaderboard: RaceLeaderboardEntry[];
  lapRecords: RaceLapRecordEntry[];
  onRefresh: () => void;
  playSfx: (kind: SoundKind, extra?: { mult?: number }) => void;
}

export const RaceLeaderboardTab: React.FC<RaceLeaderboardTabProps> = ({
  lang,
  loading,
  lbTab,
  setLbTab,
  lbTrack,
  setLbTrack,
  lbClass,
  setLbClass,
  leaderboard,
  lapRecords,
  onRefresh,
  playSfx,
}) => (
  <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3 space-y-2.5">
    <div className="flex items-center justify-between gap-2">
      <div className="flex items-center gap-1.5">
        {lbTab === 'mmr' ? (
          <Trophy className="w-4 h-4 text-amber-300" />
        ) : (
          <Timer className="w-4 h-4 text-sky-300" />
        )}
        <h3 className="text-xs font-extrabold text-white">
          {lbTab === 'mmr'
            ? tr(lang, 'Общий рейтинг гонщиков', 'Global Driver Standings')
            : tr(lang, 'Рекорды лучшего круга', 'Track Best Lap Records')}
        </h3>
      </div>
      <button
        type="button"
        onClick={onRefresh}
        className="min-h-[34px] min-w-[34px] text-xs text-slate-400 hover:text-white flex items-center justify-center"
      >
        <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
      </button>
    </div>

    <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#070a12] border border-slate-800/90">
      <button
        type="button"
        onClick={() => {
          playSfx('nav');
          setLbTab('mmr');
        }}
        className={`min-h-[38px] rounded-lg text-[11px] font-extrabold transition ${
          lbTab === 'mmr'
            ? 'bg-amber-500/20 border border-amber-400/50 text-amber-100'
            : 'text-slate-400 hover:text-white border border-transparent'
        }`}
      >
        {tr(lang, '🏆 Общий MMR', '🏆 Global MMR')}
      </button>
      <button
        type="button"
        onClick={() => {
          playSfx('nav');
          setLbTab('laps');
        }}
        className={`min-h-[38px] rounded-lg text-[11px] font-extrabold transition ${
          lbTab === 'laps'
            ? 'bg-sky-500/20 border border-sky-400/50 text-sky-100'
            : 'text-slate-400 hover:text-white border border-transparent'
        }`}
      >
        {tr(lang, '⏱️ Лучшие круги', '⏱️ Best Laps')}
      </button>
    </div>

    {lbTab === 'mmr' &&
      (leaderboard.length === 0 ? (
        <div className="py-6 text-center text-xs text-slate-400">
          {tr(
            lang,
            'Рейтинговых заездов пока не было — станьте первым в таблице!',
            'No ranked races finished yet. Be the first on the podium!'
          )}
        </div>
      ) : (
        <div className="space-y-1.5">
          {leaderboard.map((row) => {
            const fav = RACE_CAR_SPECS[row.favoriteCarId] || RACE_CAR_SPECS.car_none;
            return (
              <div
                key={row.userId}
                className="p-2.5 rounded-xl bg-[#070a12] border border-slate-800/90 flex items-center justify-between gap-2"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <RankBadge rank={row.rank} size="sm" />
                  <AvatarDisplay avatar={row.avatar} sizeClass="w-8 h-8 rounded-full shrink-0" emojiClassName="text-base" />
                  <div className="min-w-0">
                    <div className="text-xs font-extrabold text-white truncate">
                      {row.displayName}{' '}
                      {row.syndicateTag && (
                        <span className="text-slate-400 font-normal">[{row.syndicateTag}]</span>
                      )}
                    </div>
                    <div className="text-[10px] text-slate-400 truncate">
                      {tr(lang, row.rankTitleRu, row.rankTitleEn)}<span className="mx-1 text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>{tr(lang, fav.ruName, fav.enName)}
                    </div>
                  </div>
                </div>
                <div className="text-right font-mono-num shrink-0">
                  <div className="text-xs font-extrabold text-emerald-300">
                    {tr(lang, `${row.mmr} очков`, `${row.mmr} MMR`)}
                  </div>
                  <div className="text-[10px] text-slate-400">
                    🏆{row.wins}<span className="mx-1 text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>{tr(lang, `Под. ${row.podiums}`, `Pod ${row.podiums}`)}<span className="mx-1 text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>{row.winRatePct}%
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ))}

    {lbTab === 'laps' && (
      <div className="space-y-2">
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 max-h-[188px] overflow-y-auto custom-scroll pr-0.5">
          {RACE_TRACK_ORDER.map((tid) => {
            const track = RACE_TRACKS[tid];
            const active = lbTrack === tid;
            return (
              <button
                key={tid}
                type="button"
                onClick={() => {
                  playSfx('click');
                  setLbTrack(tid);
                }}
                className={`min-h-[40px] px-2.5 py-1.5 rounded-xl border text-left transition ${
                  active
                    ? 'bg-sky-500/20 border-sky-400/60 text-white'
                    : 'bg-[#070a12] border-slate-800 text-slate-300 hover:border-slate-700'
                }`}
              >
                <div className="text-[11px] font-extrabold truncate">
                  {tr(lang, track.ruName, track.enName)}
                </div>
                <div className="text-[10px] text-slate-400 font-mono-num">
                  {track.totalLaps} {tr(lang, 'кр.', 'laps')}
                </div>
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-[#070a12] border border-slate-800/90">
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
                setLbClass(cls.id);
              }}
              className={`min-h-[36px] rounded-lg text-[11px] font-extrabold transition ${
                lbClass === cls.id
                  ? 'bg-indigo-500/25 border border-indigo-400/50 text-indigo-100'
                  : 'text-slate-400 hover:text-white border border-transparent'
              }`}
            >
              {tr(lang, cls.ru, cls.en)}
            </button>
          ))}
        </div>

        {lapRecords.length === 0 ? (
          <div className="py-6 text-center text-xs text-slate-400">
            {tr(
              lang,
              'Рекордов круга для этой трассы и класса пока нет — установите первый!',
              'No lap records set on this track and class yet.'
            )}
          </div>
        ) : (
          <div className="space-y-1.5">
            {lapRecords.map((row) => {
              const car = RACE_CAR_SPECS[row.carId] || RACE_CAR_SPECS.car_none;
              return (
                <div
                  key={`${row.userId}-${row.carClass}`}
                  className="p-2.5 rounded-xl bg-[#070a12] border border-slate-800/90 flex items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-6 text-center text-xs font-extrabold font-mono-num text-sky-300 shrink-0">
                      #{row.rank}
                    </span>
                    <AvatarDisplay avatar={row.avatar} sizeClass="w-8 h-8 rounded-full shrink-0" emojiClassName="text-base" />
                    <div className="min-w-0">
                      <div className="text-xs font-extrabold text-white truncate">
                        {row.displayName}{' '}
                        {row.syndicateTag && (
                          <span className="text-slate-400 font-normal">[{row.syndicateTag}]</span>
                        )}
                      </div>
                      <div className="text-[10px] text-slate-400 truncate">
                        {tr(lang, car.ruName, car.enName)}<span className="mx-1 text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>{row.carClass} |{' '}
                        {row.mode === 'ranked'
                          ? tr(lang, 'Рейтинг', 'Ranked')
                          : tr(lang, 'Боты', 'Bots')}
                      </div>
                    </div>
                  </div>
                  <div className="text-right font-mono-num shrink-0">
                    <div className="text-xs font-extrabold text-amber-300 inline-flex items-center gap-1">
                      <Timer className="w-3.5 h-3.5 shrink-0" />
                      <span>{formatLapTimeMs(row.bestLapMs)}</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    )}
  </div>
);
