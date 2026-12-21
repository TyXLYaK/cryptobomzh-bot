import React from 'react';
import { X } from 'lucide-react';

export interface BattleshipHelpModalProps {
  isEn: boolean;
  onClose: () => void;
}

export const BattleshipHelpModal: React.FC<BattleshipHelpModalProps> = ({ isEn, onClose }) => {
  return (
    <div
      onClick={(e) => e.target === e.currentTarget && onClose()}
      className="fixed inset-0 z-[75] bg-black/75 sm:backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full sm:max-w-md max-h-[82vh] rounded-t-3xl sm:rounded-2xl bg-[#0c101b] border border-sky-500/45 flex flex-col overflow-hidden shadow-2xl">
        <div className="px-4 py-3 bg-[#070a12] border-b border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-extrabold text-sm text-white">
            <span>⚓</span>
            <span>{isEn ? 'Battleship Mechanics' : 'Механика Морского боя'}</span>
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
        <div className="p-4 space-y-2.5 overflow-y-auto text-xs text-slate-300">
          <div className="rounded-xl bg-[#070a12] border border-slate-800/90 p-3 space-y-1">
            <div className="font-bold text-sky-300">{isEn ? 'Fleet (10 ships)' : 'Состав флота (10 кораблей)'}</div>
            <p className="text-[11px] leading-relaxed">
              {isEn
                ? '1×4-cell, 2×3-cell, 3×2-cell, 4×1-cell (20 cells total). Ships cannot touch even diagonally.'
                : '1 четырёхпалубный, 2 трёхпалубных, 3 двухпалубных и 4 однопалубных (20 клеток). Корабли не касаются даже углами.'}
            </p>
          </div>
          <div className="rounded-xl bg-[#070a12] border border-slate-800/90 p-3 space-y-1">
            <div className="font-bold text-emerald-300">{isEn ? 'Placement Controls' : 'Управление расстановкой'}</div>
            <p className="text-[11px] leading-relaxed">
              {isEn
                ? 'Tap water to place selected ship, tap a placed ship to pick it up, use Random for instant valid layout or Rotate to switch H/V.'
                : 'Нажмите на клетку — поставить корабль. Нажмите на стоящий корабль — убрать. «Случайно» мгновенно соберёт флот, «Гориз./Верт.» меняет поворот.'}
            </p>
          </div>
          <div className="rounded-xl bg-[#070a12] border border-slate-800/90 p-3 space-y-1">
            <div className="font-bold text-amber-300">{isEn ? 'Combat & Fog of War' : 'Бой и туман войны'}</div>
            <p className="text-[11px] leading-relaxed">
              {isEn
                ? 'Hit = shoot again! Sinking a ship auto-marks water around it. Enemy ships stay hidden on the server until sunk or match end.'
                : 'Попал — стреляешь ещё раз! Вокруг потопленного корабля вода отмечается сама. Вражеский флот скрыт на сервере до конца боя.'}
            </p>
          </div>
          <div className="rounded-xl bg-[#070a12] border border-slate-800/90 p-3 space-y-1.5">
            <div className="font-bold text-cyan-300">{isEn ? 'Balanced Tactical Skills (1× per duel)' : 'Тактические навыки (по 1 разу за бой)'}</div>
            <ul className="text-[11px] leading-relaxed space-y-1 text-slate-300">
              <li>
                <span className="font-bold text-cyan-200">📡 {isEn ? 'Sonar 3×3' : 'Сонар 3×3'}:</span>{' '}
                {isEn
                  ? 'Free action — reveals exact count of intact enemy cells inside 3×3 without spending your turn.'
                  : 'Бесплатное действие — показывает точное число целых вражеских палуб в квадрате 3×3, не тратя ход.'}
              </li>
              <li>
                <span className="font-bold text-amber-200">🔱 {isEn ? 'Torpedo 1×3' : 'Торпеда 1×3'}:</span>{' '}
                {isEn
                  ? 'Strikes 3 cells in a line (H or V). You keep your turn if at least 1 cell hits.'
                  : 'Бьёт по 3 клеткам в ряд (гор./верт.). При хотя бы одном попадании ход остаётся за вами.'}
              </li>
              <li>
                <span className="font-bold text-rose-200">💥 {isEn ? 'Cross Salvo (+)' : 'Залп «Крест» (+)'}:</span>{' '}
                {isEn
                  ? 'Covers up to 5 cells in a cross, but always passes turn afterwards.'
                  : 'Накрывает до 5 клеток крестом, но всегда завершает ваш ход после залпа.'}
              </li>
            </ul>
          </div>
          <div className="rounded-xl bg-[#070a12] border border-slate-800/90 p-3 space-y-1">
            <div className="font-bold text-indigo-300">{isEn ? 'PvP Stakes & Solo Bot' : 'Ставки PvP и игра с ботом'}</div>
            <p className="text-[11px] leading-relaxed">
              {isEn
                ? 'Play 1v1 for free ($0) or optional $5 / $25 stakes (winner takes the 2× pot), or practice anytime against the smart Bot.'
                : 'Играйте 1×1 бесплатно ($0) или со ставкой $5 / $25 (победитель забирает весь банк ×2), либо тренируйтесь против умного бота.'}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
