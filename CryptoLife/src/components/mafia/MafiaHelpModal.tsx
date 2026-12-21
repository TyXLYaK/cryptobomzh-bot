import React from 'react';
import { X } from 'lucide-react';
import {
  buildMafiaRolePool,
  MAFIA_ROLES,
  type MafiaRoleId,
} from '../../core/mafia';
import { ROLE_ORDER } from './mafiaHelpers';

export interface MafiaHelpModalProps {
  isEn: boolean;
  helpTab: 'roles' | 'rules';
  setHelpTab: (tab: 'roles' | 'rules') => void;
  myRole?: MafiaRoleId | null;
  onClose: () => void;
}

export const MafiaHelpModal: React.FC<MafiaHelpModalProps> = ({
  isEn,
  helpTab,
  setHelpTab,
  myRole,
  onClose,
}) => {
  return (
    <div
      onClick={(e) => e.target === e.currentTarget && onClose()}
      className="fixed inset-0 z-[75] bg-black/75 sm:backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full sm:max-w-md max-h-[84vh] rounded-t-3xl sm:rounded-2xl bg-[#0c101b] border border-rose-500/45 flex flex-col overflow-hidden shadow-2xl">
        <div className="px-4 py-3 bg-[#070a12] border-b border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-extrabold text-sm text-white">
            <span>🎭</span>
            <span>{isEn ? 'Crypto Mafia Guide' : 'Механика Крипто-Мафии'}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isEn ? 'Close' : 'Закрыть'}
            className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-3.5 pt-3 pb-2 bg-[#070a12] border-b border-slate-800/80 grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => setHelpTab('roles')}
            className={`h-8 rounded-lg text-xs font-bold border transition ${
              helpTab === 'roles'
                ? 'bg-rose-500/20 border-rose-400/50 text-rose-100'
                : 'bg-[#0c101b] border-slate-800 text-slate-400'
            }`}
          >
            {isEn ? '6 Roles' : '6 ролей'}
          </button>
          <button
            type="button"
            onClick={() => setHelpTab('rules')}
            className={`h-8 rounded-lg text-xs font-bold border transition ${
              helpTab === 'rules'
                ? 'bg-indigo-500/20 border-indigo-400/50 text-indigo-100'
                : 'bg-[#0c101b] border-slate-800 text-slate-400'
            }`}
          >
            {isEn ? 'Phases & Balance' : 'Фазы и баланс'}
          </button>
        </div>

        <div className="p-3.5 space-y-2.5 overflow-y-auto text-xs">
          {helpTab === 'roles' ? (
            <div className="space-y-2">
              {ROLE_ORDER.map((rid) => {
                const r = MAFIA_ROLES[rid];
                const isMyRole = myRole === rid;
                return (
                  <div
                    key={rid}
                    className={`rounded-xl border p-2.5 space-y-1 ${
                      isMyRole
                        ? 'bg-amber-500/12 border-amber-400/60'
                        : r.team === 'mafia'
                          ? 'bg-rose-950/20 border-rose-500/30'
                          : 'bg-[#070a12] border-slate-800/90'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-white">
                        {r.icon} {isEn ? r.enTitle : r.ruTitle}
                        {isMyRole ? (isEn ? ' | You' : ' | Вы') : ''}
                      </span>
                      <span
                        className={`text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded ${
                          r.team === 'mafia'
                            ? 'bg-rose-500/20 text-rose-200'
                            : 'bg-emerald-500/15 text-emerald-200'
                        }`}
                      >
                        {r.team === 'mafia'
                          ? isEn
                            ? 'Mafia'
                            : 'Мафия'
                          : isEn
                            ? 'Town'
                            : 'Мирные'}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-300 leading-snug">
                      {isEn ? r.enDesc : r.ruDesc}
                    </p>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="rounded-xl bg-[#070a12] border border-slate-800/90 p-3 space-y-1">
                <div className="font-bold text-indigo-300">{isEn ? 'Night Phase' : 'Ночная фаза'}</div>
                <p className="text-[11px] text-slate-300 leading-relaxed">
                  {isEn
                    ? 'Public chat sleeps. Scammers coordinate in secret Mafia Chat, Hacker inspects, Admin shields, and DDoSer blocks one player.'
                    : 'Общий чат спит. Скамеры общаются в тайном чате Мафии, Белый Хакер проверяет, Админ защищает, а ДДоСер блокирует ночной ход цели.'}
                </p>
              </div>
              <div className="rounded-xl bg-[#070a12] border border-slate-800/90 p-3 space-y-1">
                <div className="font-bold text-amber-300">{isEn ? 'Day & Voting' : 'День и голосование'}</div>
                <p className="text-[11px] text-slate-300 leading-relaxed">
                  {isEn
                    ? 'Debate in chat (majority "Vote now" skips timer), then vote to ban a suspect or skip. Eliminated players move to Ghost Chat.'
                    : 'Обсуждайте подозреваемых (большинство «К голосу» ускоряет переход), затем голосуйте за изгнание или пропуск. Выбывшие переходят в Чат призраков.'}
                </p>
              </div>
              <div className="rounded-xl bg-[#070a12] border border-slate-800/90 p-3 space-y-1.5">
                <div className="font-bold text-slate-200">
                  {isEn ? 'Role balance (5–10 players)' : 'Баланс ролей (5–10 игроков)'}
                </div>
                <div className="grid grid-cols-2 gap-1.5 text-[10px] text-slate-400">
                  {[5, 6, 7, 8, 9, 10].map((n) => {
                    const pool = buildMafiaRolePool(n);
                    const icons = pool.map((id) => MAFIA_ROLES[id].icon).join('');
                    return (
                      <div
                        key={n}
                        className="px-2 py-1 rounded-lg bg-slate-900/80 border border-slate-800 flex items-center justify-between gap-1"
                      >
                        <span className="font-mono-num font-bold text-slate-200">{n}:</span>
                        <span className="truncate">{icons}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
