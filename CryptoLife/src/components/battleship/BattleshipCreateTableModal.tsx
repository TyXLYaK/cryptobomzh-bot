import React from 'react';
import { ChevronDown, X } from 'lucide-react';
import { BS_ALLOWED_ENTRY_FEE, BS_ALLOWED_TURN_SEC } from '../../core/battleship';
import type { SoundKind } from '../../utils/soundFx';

export interface BattleshipCreateTableModalProps {
  isEn: boolean;
  secUnit: string;
  hasOnlineSession: boolean;
  balance: number;
  submittingCreate: boolean;
  createTitle: string;
  createIsPublic: boolean;
  createPassword: string;
  createTurnSec: number;
  createEntryFee: number;
  createAdvancedOpen: boolean;
  onSetCreateTitle: (v: string) => void;
  onSetCreateIsPublic: (v: boolean) => void;
  onSetCreatePassword: (v: string) => void;
  onSetCreateTurnSec: (v: number) => void;
  onSetCreateEntryFee: (v: number) => void;
  onToggleCreateAdvanced: () => void;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
  playSfx: (kind: SoundKind, extra?: { mult?: number }) => void;
}

export const BattleshipCreateTableModal: React.FC<BattleshipCreateTableModalProps> = ({
  isEn,
  secUnit,
  hasOnlineSession,
  balance,
  submittingCreate,
  createTitle,
  createIsPublic,
  createPassword,
  createTurnSec,
  createEntryFee,
  createAdvancedOpen,
  onSetCreateTitle,
  onSetCreateIsPublic,
  onSetCreatePassword,
  onSetCreateTurnSec,
  onSetCreateEntryFee,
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
            onClose();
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
                    onSetCreateTurnSec(s);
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
              onToggleCreateAdvanced();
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
                    onSetCreateIsPublic(true);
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
                    onSetCreateIsPublic(false);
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
                  onChange={(e) => onSetCreateTitle(e.target.value)}
                  placeholder={isEn ? 'Table name (optional)' : 'Название стола (необяз.)'}
                  className="w-full min-h-[40px] px-3 rounded-xl bg-[#0c101b] border border-slate-800 focus:border-sky-400 outline-none text-xs text-white placeholder:text-slate-500 transition"
                />
                {!createIsPublic && (
                  <input
                    type="text"
                    maxLength={24}
                    value={createPassword}
                    onChange={(e) => onSetCreatePassword(e.target.value)}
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
