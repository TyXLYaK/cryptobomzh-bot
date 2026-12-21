import React from 'react';
import { Send, Timer, Zap } from 'lucide-react';
import {
  formatLapTimeMs,
  RACE_CAR_SPECS,
  RACE_PRIZES_USD,
  type RaceRoomView,
} from '../../core/race';
import { getTempMeta, SLOT_COLORS, TIRE_META } from './raceConstants';

export interface RaceStandingsListProps {
  room: RaceRoomView;
  isEn: boolean;
}

export const RaceStandingsList: React.FC<RaceStandingsListProps> = ({ room, isEn }) => (
  <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-2.5 space-y-1.5">
    {[...room.racers]
      .sort((a, b) => a.position - b.position)
      .map((r) => {
        const isMe = room.me && r.slot === room.me.slot;
        const tMeta = TIRE_META[r.tireCompound] || TIRE_META.medium;
        const tempMeta = getTempMeta(r.tireTemp, isEn);
        const carSpec = RACE_CAR_SPECS[r.carId];
        const hasFastestLap =
          room.fastestLapSlot !== null &&
          room.fastestLapSlot !== undefined &&
          room.fastestLapSlot === r.slot;
        const prizeUsd =
          room.status === 'finished' && room.mode === 'ranked'
            ? RACE_PRIZES_USD[Math.max(0, Math.min(3, r.position - 1))] || 0
            : 0;
        return (
          <div
            key={r.slot}
            className={`p-2 rounded-xl border flex items-center justify-between gap-2 ${
              isMe
                ? 'bg-emerald-500/10 border-emerald-400/50'
                : 'bg-[#070a12] border-slate-800/80'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              <span
                className="w-5 h-5 rounded-md text-[11px] font-extrabold font-mono-num flex items-center justify-center text-slate-950 shrink-0"
                style={{ backgroundColor: SLOT_COLORS[r.slot % SLOT_COLORS.length] }}
              >
                {r.position}
              </span>
              <div className="min-w-0">
                <div className="text-xs font-extrabold text-white truncate flex items-center gap-1">
                  <span className="truncate">{r.nick}</span>
                  {r.ersBoostTicks > 0 && <Zap className="w-3 h-3 text-amber-300 shrink-0" />}
                  {(r.ersDefendTicks || 0) > 0 && ' 🛡️'}
                  {r.inSlipstream && ' 💨'}
                  {r.punctured && ' 💥'}
                  {r.pitRemainingTicks > 0 && (isEn ? ' (PIT)' : ' (БОКСЫ)')}
                </div>
                <div className="text-[10px] text-slate-400 truncate font-mono-num">
                  {carSpec ? (isEn ? carSpec.enName : carSpec.ruName) : r.carId} |{' '}
                  <span className={tempMeta.cls}>{tempMeta.text}</span>
                  {r.bestLapMs != null && (
                    <span className={`inline-flex items-center gap-0.5 align-middle ${hasFastestLap ? 'text-amber-300 font-bold' : ''}`}>
                      {' | '}
                      {hasFastestLap ? (
                        <Zap className="w-3 h-3 shrink-0" />
                      ) : (
                        <Timer className="w-3 h-3 shrink-0" />
                      )}
                      <span>{formatLapTimeMs(r.bestLapMs)}</span>
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0 font-mono-num">
              <div className="text-right">
                <div className="text-[11px] font-bold text-slate-200">
                  {r.position === 1
                    ? isEn
                      ? 'Leader'
                      : 'Лидер'
                    : `+${r.gapToLeaderSec.toFixed(1)} ${isEn ? 'sec' : 'сек'}`}
                </div>
                {prizeUsd > 0 && (
                  <div className="text-[10px] font-extrabold text-emerald-300">
                    +${prizeUsd}
                  </div>
                )}
              </div>
              <div className="w-20 text-right">
                <div className={`text-[10px] font-extrabold ${tMeta.color}`}>
                  {isEn ? tMeta.enShort : tMeta.ruShort} {Math.round(r.tireWear)}%
                </div>
                <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden mt-0.5">
                  <div
                    className="h-full rounded-full transition-[width]"
                    style={{
                      width: `${Math.max(4, Math.min(100, r.tireWear))}%`,
                      backgroundColor: r.tireWear <= 25 ? '#f43f5e' : tMeta.dot,
                    }}
                  />
                </div>
              </div>
            </div>
          </div>
        );
      })}
  </div>
);

export interface RaceCommentaryAndChatProps {
  room: RaceRoomView;
  isEn: boolean;
  showFeed: boolean;
  chatInput: string;
  setChatInput: (val: string) => void;
  onSendChat: (e: React.FormEvent) => void;
}

export const RaceCommentaryFeed: React.FC<{ room: RaceRoomView; isEn: boolean }> = ({ room, isEn }) =>
  room.feed.length > 0 ? (
    <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-2.5 space-y-1 max-h-28 overflow-y-auto">
      {room.feed.slice(0, 6).map((item) => (
        <div key={item.id} className="text-[11px] text-slate-300">
          <span className="text-slate-500 font-mono-num mr-1.5">
            {isEn ? `Lap ${item.lap}` : `Круг ${item.lap}`}
          </span>
          <span>{isEn ? item.en : item.ru}</span>
        </div>
      ))}
    </div>
  ) : null;

export const RaceRoomChat: React.FC<Omit<RaceCommentaryAndChatProps, 'showFeed'>> = ({
  room,
  isEn,
  chatInput,
  setChatInput,
  onSendChat,
}) => (
  <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3 space-y-2">
    <div className="max-h-32 overflow-y-auto space-y-1 text-xs">
      {room.messages.map((m) => (
        <div key={m.id} className={m.isSystem ? 'text-slate-400 text-[11px]' : 'text-slate-200'}>
          {!m.isSystem && (
            <span className="font-bold text-emerald-300 mr-1.5">{m.senderName}:</span>
          )}
          <span>{m.text}</span>
        </div>
      ))}
    </div>
    <form onSubmit={onSendChat} className="flex gap-1.5">
      <input
        type="text"
        value={chatInput}
        onChange={(e) => setChatInput(e.target.value)}
        maxLength={220}
        placeholder={isEn ? 'Pit-wall radio message...' : 'Сообщение в радио пит-уолла...'}
        className="flex-1 min-w-0 min-h-[38px] px-3 rounded-xl bg-[#070a12] border border-slate-800 text-xs text-white"
      />
      <button
        type="submit"
        disabled={!chatInput.trim()}
        className="min-h-[38px] px-3 rounded-xl bg-emerald-500/20 border border-emerald-400/50 text-emerald-200 disabled:opacity-40"
      >
        <Send className="w-3.5 h-3.5" />
      </button>
    </form>
  </div>
);
