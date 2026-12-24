import React from 'react';
import { ChevronDown, X } from 'lucide-react';
import {
  MAFIA_ALLOWED_DISCUSS_SEC,
  MAFIA_ALLOWED_ENTRY_FEE,
  MAFIA_ALLOWED_NIGHT_SEC,
} from '../../core/mafia';
import type { SoundKind } from '../../utils/soundFx';

export interface MafiaCreateTableModalProps {
  isEn: boolean;
  hasOnlineSession: boolean;
  balance: number;
  submittingCreate: boolean;
  createTitle: string;
  createIsPublic: boolean;
  createPassword: string;
  createMaxPlayers: number;
  createEntryFee: number;
  createDiscussSec: number;
  createNightSec: number;
  createRevealOnDeath: boolean;
  createAdvancedOpen: boolean;
  onSetCreateTitle: (v: string) => void;
  onSetCreateIsPublic: React.Dispatch<React.SetStateAction<boolean>>;
  onSetCreatePassword: (v: string) => void;
  onSetCreateMaxPlayers: (v: number) => void;
  onSetCreateEntryFee: (v: number) => void;
  onSetCreateDiscussSec: (v: number) => void;
  onSetCreateNightSec: (v: number) => void;
  onSetCreateRevealOnDeath: React.Dispatch<React.SetStateAction<boolean>>;
  onToggleCreateAdvanced: () => void;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
  playSfx: (kind: SoundKind, extra?: { mult?: number }) => void;
}

export const MafiaCreateTableModal: React.FC<MafiaCreateTableModalProps> = ({
  isEn,
  hasOnlineSession,
  balance,
  submittingCreate,
  createTitle,
  createIsPublic,
  createPassword,
  createMaxPlayers,
  createEntryFee,
  createDiscussSec,
  createNightSec,
  createRevealOnDeath,
  createAdvancedOpen,
  onSetCreateTitle,
  onSetCreateIsPublic,
  onSetCreatePassword,
  onSetCreateMaxPlayers,
  onSetCreateEntryFee,
  onSetCreateDiscussSec,
  onSetCreateNightSec,
  onSetCreateRevealOnDeath,
  onToggleCreateAdvanced,
  onClose,
  onSubmit,
  playSfx,
}) => (
  <div
    onClick={(e) => e.target === e.currentTarget && onClose()}
    className="fixed inset-0 z-[75] bg-black/75 sm:backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
    role="dialog"
    aria-modal="true"
  >
    <form
      onSubmit={onSubmit}
      className="w-full sm:max-w-md max-h-[88vh] rounded-t-3xl sm:rounded-2xl bg-[#0c101b] border border-rose-500/45 flex flex-col overflow-hidden shadow-2xl unlock-enter"
    >
      <div className="sm:hidden pt-2 pb-0.5 bg-[#070a12] flex justify-center">
        <span className="w-10 h-1 rounded-full bg-slate-600/70" />
      </div>
      <div className="px-4 py-3 bg-[#070a12] border-b border-slate-800/90 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="text-lg leading-none shrink-0">🎭</span>
          <div className="min-w-0">
            <div className="font-extrabold text-[15px] text-white leading-tight truncate">
              {isEn ? 'New Mafia Table' : 'Новый стол | Мафия'}
            </div>
            <div className="text-xs text-slate-400 font-mono-num truncate">
              {createMaxPlayers} {isEn ? 'seats' : 'мест'} |{' '}
              {createEntryFee > 0 ? `$${createEntryFee}` : isEn ? 'Free' : 'Бесплатно'} |{' '}
              {createIsPublic ? (isEn ? 'Public' : 'Открытый') : isEn ? 'Private' : 'По коду'}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            playSfx('cancel');
            onClose();
          }}
          aria-label={isEn ? 'Close' : 'Закрыть'}
          className="w-9 h-9 rounded-xl bg-slate-800/90 hover:bg-slate-700 text-slate-300 flex items-center justify-center shrink-0 transition"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="p-3.5 space-y-3 overflow-y-auto custom-scroll">
        {/* 3 Clean Quick Presets */}
        <div className="grid grid-cols-3 gap-2">
          {(
            [
              {
                id: 'blitz',
                icon: '⚡',
                ru: 'Блиц',
                en: 'Blitz',
                sub: '6 | 45с',
                enSub: '6 | 45s',
                seats: 6,
                discuss: 45,
                night: 20,
                pub: true,
              },
              {
                id: 'classic',
                icon: '🎭',
                ru: 'Классика',
                en: 'Classic',
                sub: '8 | 60с',
                enSub: '8 | 60s',
                seats: 8,
                discuss: 60,
                night: 25,
                pub: true,
              },
              {
                id: 'friends',
                icon: '🔐',
                ru: 'С друзьями',
                en: 'Friends',
                sub: 'По коду',
                enSub: 'Private',
                seats: 8,
                discuss: 60,
                night: 25,
                pub: false,
              },
            ] as const
          ).map((p) => {
            const active =
              createMaxPlayers === p.seats &&
              createDiscussSec === p.discuss &&
              createNightSec === p.night &&
              createIsPublic === p.pub;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  playSfx('click');
                  onSetCreateMaxPlayers(p.seats);
                  onSetCreateDiscussSec(p.discuss);
                  onSetCreateNightSec(p.night);
                  onSetCreateIsPublic(p.pub);
                }}
                className={`min-h-[52px] px-2 py-2 rounded-xl border text-center transition active:scale-[0.98] ${
                  active
                    ? 'bg-rose-500/18 border-rose-400/65 text-rose-100'
                    : 'bg-[#070a12] border-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                <div className="text-xs font-extrabold truncate">
                  {p.icon} {isEn ? p.en : p.ru}
                </div>
                <div className="text-[11px] opacity-80 font-mono-num truncate mt-0.5">
                  {isEn ? p.enSub : p.sub}
                </div>
              </button>
            );
          })}
        </div>

        {/* Entry Stake ($0 / $5 / $25) */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs font-bold">
            <span className="text-slate-300">💵 {isEn ? 'Table Stake' : 'Ставка с игрока'}</span>
            <span className="font-mono-num text-amber-300">
              {createEntryFee > 0
                ? isEn
                  ? `Pot up to $${createEntryFee * createMaxPlayers}`
                  : `Банк до $${createEntryFee * createMaxPlayers}`
                : isEn
                  ? 'Friendly ($0)'
                  : 'Без ставок'}
            </span>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {MAFIA_ALLOWED_ENTRY_FEE.map((fee) => {
              const active = createEntryFee === fee;
              const canAfford = balance >= fee;
              return (
                <button
                  key={fee}
                  type="button"
                  disabled={!canAfford}
                  onClick={() => {
                    playSfx('click');
                    onSetCreateEntryFee(fee);
                  }}
                  className={`min-h-[46px] px-2 py-1.5 rounded-xl border flex flex-col items-center justify-center gap-0.5 transition active:scale-[0.98] disabled:opacity-40 ${
                    active
                      ? 'bg-amber-500/20 border-amber-400/65 text-amber-100'
                      : 'bg-[#070a12] border-slate-800 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  <span className="text-[13px] font-extrabold font-mono-num leading-none">
                    {fee === 0 ? (isEn ? 'Free' : 'Без $') : `$${fee}`}
                  </span>
                  <span className="text-[11px] opacity-75 leading-none">
                    {fee === 0
                      ? isEn
                        ? 'Practice'
                        : 'Обычный'
                      : !canAfford
                        ? isEn
                          ? 'Low cash'
                          : 'Мало $'
                        : isEn
                          ? 'Winners split'
                          : 'Делят банк'}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Table Size */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs font-bold">
            <span className="text-slate-300">{isEn ? 'Players' : 'Игроков за столом'}</span>
            <span className="font-mono-num text-indigo-300">
              {createMaxPlayers} {isEn ? 'seats' : 'мест'}
            </span>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {[
              { n: 6, ru: '1 мафия', en: '1 Mafia' },
              { n: 8, ru: '2 мафии', en: '2 Mafia' },
              { n: 10, ru: '3 мафии', en: '3 Mafia' },
            ].map((opt) => (
              <button
                key={opt.n}
                type="button"
                onClick={() => {
                  playSfx('click');
                  onSetCreateMaxPlayers(opt.n);
                }}
                className={`min-h-[46px] px-2 py-1.5 rounded-xl border flex flex-col items-center justify-center gap-0.5 transition active:scale-[0.98] ${
                  createMaxPlayers === opt.n
                    ? 'bg-indigo-500/20 border-indigo-400/65 text-indigo-100'
                    : 'bg-[#070a12] border-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                <span className="text-[13px] font-extrabold font-mono-num leading-none">{opt.n}</span>
                <span className="text-[11px] opacity-80 leading-none">{isEn ? opt.en : opt.ru}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Collapsible Extra Settings (Timers, Access, Role Reveal, Title, Password) */}
        <div className="rounded-xl bg-[#070a12] border border-slate-800/90 overflow-hidden">
          <button
            type="button"
            onClick={() => {
              playSfx('nav');
              onToggleCreateAdvanced();
            }}
            className="w-full min-h-[42px] px-3 py-2 flex items-center justify-between gap-2 text-left hover:bg-slate-900/60 transition"
          >
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-xs font-extrabold text-slate-200">
                {isEn ? 'More options' : 'Доп. настройки'}
              </span>
              <span className="text-[11px] text-slate-400 font-mono-num truncate">
                {createDiscussSec}/{createNightSec}{isEn ? 's' : 'с'} |{' '}
                {createIsPublic ? (isEn ? 'Public' : 'Открытый') : isEn ? 'Private' : 'По коду'}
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
                <div className="space-y-1">
                  <div className="text-[11px] font-bold text-slate-400">
                    ☀️ {isEn ? 'Day (sec)' : 'День (сек)'}
                  </div>
                  <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#0c101b] border border-slate-800">
                    {MAFIA_ALLOWED_DISCUSS_SEC.map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => {
                          playSfx('click');
                          onSetCreateDiscussSec(s);
                        }}
                        className={`min-h-[34px] rounded-lg border text-xs font-mono-num font-extrabold transition ${
                          createDiscussSec === s
                            ? 'bg-amber-500/20 border-amber-400/60 text-amber-100'
                            : 'border-transparent text-slate-400 hover:text-white'
                        }`}
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="space-y-1">
                  <div className="text-[11px] font-bold text-slate-400">
                    🌙 {isEn ? 'Night (sec)' : 'Ночь (сек)'}
                  </div>
                  <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#0c101b] border border-slate-800">
                    {MAFIA_ALLOWED_NIGHT_SEC.map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => {
                          playSfx('click');
                          onSetCreateNightSec(s);
                        }}
                        className={`min-h-[34px] rounded-lg border text-xs font-mono-num font-extrabold transition ${
                          createNightSec === s
                            ? 'bg-purple-500/20 border-purple-400/60 text-purple-100'
                            : 'border-transparent text-slate-400 hover:text-white'
                        }`}
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  role="switch"
                  aria-checked={createIsPublic}
                  onClick={() => {
                    playSfx('toggle');
                    onSetCreateIsPublic((v) => !v);
                  }}
                  className={`min-h-[42px] px-2.5 py-1.5 rounded-xl border flex items-center justify-between gap-2 text-left transition ${
                    createIsPublic
                      ? 'bg-emerald-500/12 border-emerald-500/45 text-white'
                      : 'bg-[#0c101b] border-purple-400/45 text-purple-100'
                  }`}
                >
                  <span className="text-xs font-bold truncate">
                    {createIsPublic ? (isEn ? 'Public' : 'Открытый') : isEn ? 'Private' : 'По коду'}
                  </span>
                  <span
                    className={`w-8 h-4.5 rounded-full p-0.5 flex items-center transition-colors shrink-0 ${
                      createIsPublic ? 'bg-emerald-500 justify-end' : 'bg-purple-500/70 justify-start'
                    }`}
                  >
                    <span className="w-3.5 h-3.5 rounded-full bg-white shadow" />
                  </span>
                </button>

                <button
                  type="button"
                  role="switch"
                  aria-checked={createRevealOnDeath}
                  onClick={() => {
                    playSfx('toggle');
                    onSetCreateRevealOnDeath((v) => !v);
                  }}
                  className={`min-h-[42px] px-2.5 py-1.5 rounded-xl border flex items-center justify-between gap-2 text-left transition ${
                    createRevealOnDeath
                      ? 'bg-rose-500/14 border-rose-400/50 text-white'
                      : 'bg-[#0c101b] border-slate-800 text-slate-400'
                  }`}
                >
                  <span className="text-xs font-bold truncate">
                    {isEn ? 'Reveal roles' : 'Вскрывать роли'}
                  </span>
                  <span
                    className={`w-8 h-4.5 rounded-full p-0.5 flex items-center transition-colors shrink-0 ${
                      createRevealOnDeath ? 'bg-rose-500 justify-end' : 'bg-slate-700 justify-start'
                    }`}
                  >
                    <span className="w-3.5 h-3.5 rounded-full bg-white shadow" />
                  </span>
                </button>
              </div>

              <div className={createIsPublic ? '' : 'grid grid-cols-2 gap-2'}>
                <input
                  type="text"
                  maxLength={40}
                  value={createTitle}
                  onChange={(e) => onSetCreateTitle(e.target.value)}
                  placeholder={isEn ? 'Table name (optional)' : 'Название стола (необяз.)'}
                  className="w-full min-h-[40px] px-3 rounded-xl bg-[#0c101b] border border-slate-800 focus:border-rose-400 outline-none text-xs text-white placeholder:text-slate-500 transition"
                />
                {!createIsPublic && (
                  <input
                    type="text"
                    maxLength={24}
                    value={createPassword}
                    onChange={(e) => onSetCreatePassword(e.target.value)}
                    placeholder={isEn ? 'Password (opt.)' : 'Пароль (необяз.)'}
                    className="w-full min-h-[40px] px-3 rounded-xl bg-[#0c101b] border border-slate-800 focus:border-rose-400 outline-none text-xs text-white placeholder:text-slate-500 transition"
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
            onClose();
          }}
          className="min-h-[44px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 text-xs font-bold transition"
        >
          {isEn ? 'Cancel' : 'Отмена'}
        </button>
        <button
          type="submit"
          disabled={submittingCreate || !hasOnlineSession || balance < createEntryFee}
          className="flex-1 min-h-[44px] px-4 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 disabled:from-slate-800 disabled:to-slate-800 disabled:text-slate-500 text-slate-950 text-[13px] font-extrabold transition active:scale-[0.98]"
        >
          {submittingCreate
            ? isEn
              ? 'Creating...'
              : 'Создаём...'
            : createEntryFee > 0
              ? isEn
                ? `Create Table ($${createEntryFee})`
                : `Создать стол ($${createEntryFee})`
              : isEn
                ? 'Create Table ($0)'
                : 'Создать стол'}
        </button>
      </div>
    </form>
  </div>
);
