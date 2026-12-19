import React from 'react';
import {
  Anchor,
  Check,
  Crosshair,
  Radar,
  RotateCw,
  Shuffle,
  Target,
  Trash2,
  Zap,
} from 'lucide-react';
import {
  BS_FLEET_LENGTHS,
  BS_GRID_SIZE,
  generateRandomFleet,
  getBattleshipSkillCells,
  type BattleshipShip,
  type BattleshipShot,
  type BattleshipSkillCharges,
  type BattleshipSkillId,
  type BattleshipSonarScan,
} from '../../core/battleship';
import type { SoundKind } from '../../utils/soundFx';
import { buildShipCellSet, buildShotMap, type ActiveCombatTool } from './battleshipHelpers';

export interface BattleshipPlacementBoardProps {
  isEn: boolean;
  colLabels: readonly string[];
  shipsToShow: BattleshipShip[];
  draftShips: BattleshipShip[];
  setDraftShips: React.Dispatch<React.SetStateAction<BattleshipShip[]>>;
  placeDir: 'H' | 'V';
  setPlaceDir: React.Dispatch<React.SetStateAction<'H' | 'V'>>;
  selectedLen: number;
  setSelectedLen: React.Dispatch<React.SetStateAction<number>>;
  remainingByLen: Record<number, number>;
  locked: boolean;
  busy: boolean;
  onTapDraftCell: (x: number, y: number, locked: boolean) => void;
  onConfirmFleet: () => void;
  playSfx: (kind: SoundKind) => void;
}

export const BattleshipPlacementBoard: React.FC<BattleshipPlacementBoardProps> = ({
  isEn,
  colLabels,
  shipsToShow,
  draftShips,
  setDraftShips,
  placeDir,
  setPlaceDir,
  selectedLen,
  setSelectedLen,
  remainingByLen,
  locked,
  busy,
  onTapDraftCell,
  onConfirmFleet,
  playSfx,
}) => {
  const myShipSet = buildShipCellSet(shipsToShow);
  return (
    <div className="rounded-2xl bg-[#0c101b] border border-sky-500/40 p-3 space-y-2.5">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <span className="text-xs font-extrabold text-white">
          {locked
            ? isEn
              ? '✓ Fleet ready'
              : '✓ Флот готов'
            : `${isEn ? 'Fleet' : 'Флот'} ${draftShips.length}/10`}
        </span>
        {!locked && (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                playSfx('ship_place');
                setDraftShips(generateRandomFleet());
              }}
              className="h-7 px-2.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/45 text-sky-100 text-[11px] font-bold flex items-center gap-1"
            >
              <Shuffle className="w-3 h-3" />
              <span>{isEn ? 'Random' : 'Случайно'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                playSfx('click');
                setPlaceDir((d) => (d === 'H' ? 'V' : 'H'));
              }}
              className="h-7 px-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-[11px] font-bold flex items-center gap-1"
            >
              <RotateCw className="w-3 h-3" />
              <span>{placeDir === 'H' ? (isEn ? 'H' : 'Гор.') : isEn ? 'V' : 'Верт.'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                playSfx('cancel');
                setDraftShips([]);
                setSelectedLen(4);
              }}
              title={isEn ? 'Clear' : 'Очистить'}
              className="h-7 w-7 rounded-lg bg-slate-900 hover:bg-rose-950/50 border border-slate-700 text-slate-400 hover:text-rose-200 flex items-center justify-center"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {!locked && (
        <div className="flex items-center gap-1.5 flex-wrap">
          {[4, 3, 2, 1].map((len) => {
            const left = remainingByLen[len] || 0;
            const active = selectedLen === len && left > 0;
            return (
              <button
                key={len}
                type="button"
                disabled={left === 0}
                onClick={() => setSelectedLen(len)}
                className={`px-2 py-1 rounded-lg border text-[11px] font-mono-num font-bold flex items-center gap-1.5 transition ${
                  active
                    ? 'bg-emerald-500/25 border-emerald-400/60 text-emerald-100'
                    : left > 0
                      ? 'bg-[#070a12] border-slate-700 text-slate-300'
                      : 'bg-[#070a12]/50 border-slate-800 text-slate-600 line-through'
                }`}
              >
                <span className="inline-flex gap-0.5">
                  {Array.from({ length: len }).map((_, i) => (
                    <span key={i} className="w-2 h-2 rounded-[2px] bg-current" />
                  ))}
                </span>
                <span>×{left}</span>
              </button>
            );
          })}
        </div>
      )}

      <div className="max-w-[332px] mx-auto select-none">
        <div className="grid grid-cols-11 gap-0.5 text-[9px] font-mono-num text-slate-500 text-center mb-0.5">
          <span />
          {colLabels.map((c) => (
            <span key={c}>{c}</span>
          ))}
        </div>
        <div className="space-y-0.5">
          {Array.from({ length: BS_GRID_SIZE }).map((_, y) => (
            <div key={y} className="grid grid-cols-11 gap-0.5 items-center">
              <span className="text-[9px] font-mono-num text-slate-500 text-center">{y + 1}</span>
              {Array.from({ length: BS_GRID_SIZE }).map((__, x) => {
                const hasShip = myShipSet.has(`${x},${y}`);
                return (
                  <button
                    key={x}
                    type="button"
                    disabled={locked}
                    onClick={() => onTapDraftCell(x, y, locked)}
                    className={`aspect-square rounded-[4px] border transition ${
                      hasShip
                        ? 'bg-emerald-500/45 border-emerald-300/75 shadow-[inset_0_0_6px_rgba(52,211,153,0.4)]'
                        : 'bg-[#081224] hover:bg-sky-900/50 border-slate-800/90'
                    }`}
                  />
                );
              })}
            </div>
          ))}
        </div>
      </div>

      {!locked && (
        <button
          type="button"
          disabled={busy || draftShips.length !== BS_FLEET_LENGTHS.length}
          onClick={onConfirmFleet}
          className="w-full h-10 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 disabled:from-slate-800 disabled:to-slate-800 disabled:text-slate-500 text-slate-950 text-xs font-extrabold flex items-center justify-center gap-1.5 transition active:scale-[0.98]"
        >
          <Check className="w-4 h-4" />
          <span>
            {draftShips.length === BS_FLEET_LENGTHS.length
              ? isEn
                ? 'Start Battle'
                : 'В бой!'
              : `${draftShips.length}/10`}
          </span>
        </button>
      )}
    </div>
  );
};

export interface BattleshipCombatBoardsProps {
  isEn: boolean;
  colLabels: readonly string[];
  activeTool: ActiveCombatTool;
  setActiveTool: React.Dispatch<React.SetStateAction<ActiveCombatTool>>;
  torpedoDir: 'H' | 'V';
  setTorpedoDir: React.Dispatch<React.SetStateAction<'H' | 'V'>>;
  hoverCell: { x: number; y: number } | null;
  setHoverCell: React.Dispatch<React.SetStateAction<{ x: number; y: number } | null>>;
  activeSkillId: BattleshipSkillId | null;
  isMyTurn: boolean;
  isFinished: boolean;
  myShips: BattleshipShip[];
  myShots: BattleshipShot[];
  incomingShots: BattleshipShot[];
  revealedEnemyShips: BattleshipShip[];
  myShipsRemaining: number;
  enemyShipsRemaining: number;
  mySkills: BattleshipSkillCharges;
  enemySkills: BattleshipSkillCharges;
  mySonarScans: BattleshipSonarScan[];
  busy: boolean;
  onFireCell: (x: number, y: number) => void;
  playSfx: (kind: SoundKind) => void;
}

export const BattleshipCombatBoards: React.FC<BattleshipCombatBoardsProps> = ({
  isEn,
  colLabels,
  activeTool,
  setActiveTool,
  torpedoDir,
  setTorpedoDir,
  hoverCell,
  setHoverCell,
  activeSkillId,
  isMyTurn,
  isFinished,
  myShips,
  myShots,
  incomingShots,
  revealedEnemyShips,
  myShipsRemaining,
  enemyShipsRemaining,
  mySkills,
  enemySkills,
  mySonarScans,
  busy,
  onFireCell,
  playSfx,
}) => {
  const myShipSet = buildShipCellSet(myShips);
  const incomingShotMap = buildShotMap(incomingShots);
  const myShotMap = buildShotMap(myShots);
  const revealedEnemyShipSet = buildShipCellSet(revealedEnemyShips);

  const previewCellSet = new Set<string>();
  if (!isFinished && isMyTurn && hoverCell && activeSkillId) {
    for (const c of getBattleshipSkillCells(activeSkillId, hoverCell.x, hoverCell.y)) {
      previewCellSet.add(`${c.x},${c.y}`);
    }
  }

  const sonarCenterMap = new Map<string, number>();
  const sonarClearedSet = new Set<string>();
  const sonarHotSet = new Set<string>();
  for (const sc of mySonarScans) {
    sonarCenterMap.set(`${sc.x},${sc.y}`, sc.count);
    for (const c of getBattleshipSkillCells('sonar', sc.x, sc.y)) {
      if (sc.count === 0) sonarClearedSet.add(`${c.x},${c.y}`);
      else sonarHotSet.add(`${c.x},${c.y}`);
    }
  }

  const enemySkillsLeft =
    (enemySkills.sonar > 0 ? 1 : 0) +
    (enemySkills.torpedo > 0 ? 1 : 0) +
    (enemySkills.cross > 0 ? 1 : 0);

  const skillHintText =
    activeTool === 'sonar'
      ? isEn
        ? 'Sonar 3×3: tap any sector — reveals intact ship count without spending your turn.'
        : 'Сонар 3×3: нажмите на клетку — покажет число целых палуб, ход останется за вами.'
      : activeTool === 'torpedo'
        ? isEn
          ? `Torpedo 1×3 (${torpedoDir === 'H' ? 'Horiz.' : 'Vert.'}): hits 3 cells; keeps turn on any hit.`
          : `Торпеда 1×3 (${torpedoDir === 'H' ? 'Гориз.' : 'Верт.'}): бьёт 3 клетки; при попадании ход ваш.`
        : activeTool === 'cross'
          ? isEn
            ? 'Cross Salvo (+): strikes up to 5 cells at once, then passes turn.'
            : 'Залп «Крест» (+): бьёт по 5 клеткам сразу, но завершает ваш ход.'
          : null;

  return (
    <div className="space-y-2.5">
      {/* TACTICAL ARSENAL BAR */}
      {!isFinished && (
        <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-2.5 space-y-2">
          <div className="flex items-center justify-between gap-2 text-[10px] font-bold text-slate-400 px-0.5">
            <span>{isEn ? 'Tactical Arsenal' : 'Тактические навыки'}</span>
            <span className="font-mono-num text-slate-500">
              {isEn ? `Enemy charges: ${enemySkillsLeft}/3` : `Навыки врага: ${enemySkillsLeft}/3`}
            </span>
          </div>

          <div className="grid grid-cols-4 gap-1.5">
            <button
              type="button"
              disabled={!isMyTurn || busy}
              onClick={() => {
                playSfx('click');
                setActiveTool('shot');
              }}
              className={`min-h-[40px] px-1.5 py-1 rounded-xl border text-[11px] font-extrabold flex flex-col items-center justify-center gap-0.5 transition ${
                activeTool === 'shot'
                  ? 'bg-emerald-500/20 border-emerald-400/65 text-emerald-100'
                  : 'bg-[#070a12] border-slate-800 text-slate-300 hover:border-slate-700 disabled:opacity-45'
              }`}
            >
              <span className="flex items-center gap-1 leading-none">
                <Target className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{isEn ? 'Shot' : 'Выстрел'}</span>
              </span>
              <span className="text-[9px] font-mono-num opacity-75 leading-none">∞</span>
            </button>

            <button
              type="button"
              disabled={!isMyTurn || busy || mySkills.sonar <= 0}
              onClick={() => {
                playSfx('click');
                setActiveTool((t) => (t === 'sonar' ? 'shot' : 'sonar'));
              }}
              className={`min-h-[40px] px-1.5 py-1 rounded-xl border text-[11px] font-extrabold flex flex-col items-center justify-center gap-0.5 transition ${
                mySkills.sonar <= 0
                  ? 'bg-[#070a12]/60 border-slate-800/70 text-slate-600 line-through'
                  : activeTool === 'sonar'
                    ? 'bg-cyan-500/25 border-cyan-400/75 text-cyan-100 shadow-[0_0_12px_rgba(34,211,238,0.18)]'
                    : 'bg-[#070a12] border-slate-800 text-cyan-200/90 hover:border-cyan-500/45 disabled:opacity-45'
              }`}
            >
              <span className="flex items-center gap-1 leading-none">
                <Radar className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{isEn ? 'Sonar' : 'Сонар'}</span>
              </span>
              <span className="text-[9px] font-mono-num opacity-80 leading-none">
                3×3 | {mySkills.sonar}
              </span>
            </button>

            <button
              type="button"
              disabled={!isMyTurn || busy || mySkills.torpedo <= 0}
              onClick={() => {
                playSfx('click');
                if (activeTool === 'torpedo') {
                  setTorpedoDir((d) => (d === 'H' ? 'V' : 'H'));
                } else {
                  setActiveTool('torpedo');
                }
              }}
              className={`min-h-[40px] px-1.5 py-1 rounded-xl border text-[11px] font-extrabold flex flex-col items-center justify-center gap-0.5 transition ${
                mySkills.torpedo <= 0
                  ? 'bg-[#070a12]/60 border-slate-800/70 text-slate-600 line-through'
                  : activeTool === 'torpedo'
                    ? 'bg-amber-500/25 border-amber-400/75 text-amber-100 shadow-[0_0_12px_rgba(245,158,11,0.18)]'
                    : 'bg-[#070a12] border-slate-800 text-amber-200/90 hover:border-amber-500/45 disabled:opacity-45'
              }`}
            >
              <span className="flex items-center gap-1 leading-none">
                <Zap className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{isEn ? 'Torpedo' : 'Торпеда'}</span>
              </span>
              <span className="text-[9px] font-mono-num opacity-80 leading-none">
                1×3 {torpedoDir === 'H' ? '↔' : '↕'}<span className="mx-1 text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>{mySkills.torpedo}
              </span>
            </button>

            <button
              type="button"
              disabled={!isMyTurn || busy || mySkills.cross <= 0}
              onClick={() => {
                playSfx('click');
                setActiveTool((t) => (t === 'cross' ? 'shot' : 'cross'));
              }}
              className={`min-h-[40px] px-1.5 py-1 rounded-xl border text-[11px] font-extrabold flex flex-col items-center justify-center gap-0.5 transition ${
                mySkills.cross <= 0
                  ? 'bg-[#070a12]/60 border-slate-800/70 text-slate-600 line-through'
                  : activeTool === 'cross'
                    ? 'bg-rose-500/25 border-rose-400/75 text-rose-100 shadow-[0_0_12px_rgba(244,63,94,0.18)]'
                    : 'bg-[#070a12] border-slate-800 text-rose-200/90 hover:border-rose-500/45 disabled:opacity-45'
              }`}
            >
              <span className="flex items-center gap-1 leading-none">
                <Crosshair className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{isEn ? 'Cross' : 'Крест'}</span>
              </span>
              <span className="text-[9px] font-mono-num opacity-80 leading-none">
                +5 | {mySkills.cross}
              </span>
            </button>
          </div>

          {skillHintText && (
            <div className="flex items-center justify-between gap-2 rounded-xl bg-[#070a12] border border-slate-800/90 px-2.5 py-1.5 text-[11px] text-slate-200">
              <span className="leading-snug">{skillHintText}</span>
              {activeTool === 'torpedo' && (
                <button
                  type="button"
                  onClick={() => {
                    playSfx('click');
                    setTorpedoDir((d) => (d === 'H' ? 'V' : 'H'));
                  }}
                  className="h-7 px-2 rounded-lg bg-amber-500/20 border border-amber-400/50 text-amber-100 text-[10px] font-bold flex items-center gap-1 shrink-0"
                >
                  <RotateCw className="w-3 h-3" />
                  <span>{torpedoDir === 'H' ? '↔' : '↕'}</span>
                </button>
              )}
            </div>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {/* ENEMY RADAR */}
        <div
          className={`rounded-2xl bg-[#0c101b] border p-3 space-y-2 ${
            isMyTurn && !isFinished
              ? 'border-emerald-400/60 shadow-[0_0_18px_rgba(16,185,129,0.12)]'
              : 'border-slate-800/90'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-extrabold text-white flex items-center gap-1.5">
              <Crosshair
                className={`w-3.5 h-3.5 ${isMyTurn && !isFinished ? 'text-emerald-400' : 'text-slate-400'}`}
              />
              <span>{isEn ? 'Enemy Radar' : 'Поле врага'}</span>
            </span>
            <span className="text-[11px] font-mono-num text-rose-300 font-bold">
              🚢 {enemyShipsRemaining}/10
            </span>
          </div>

          <div
            className="max-w-[320px] mx-auto select-none"
            onMouseLeave={() => setHoverCell(null)}
          >
            <div className="grid grid-cols-11 gap-0.5 text-[9px] font-mono-num text-slate-500 text-center mb-0.5">
              <span />
              {colLabels.map((c) => (
                <span key={c}>{c}</span>
              ))}
            </div>
            <div className="space-y-0.5">
              {Array.from({ length: BS_GRID_SIZE }).map((_, y) => (
                <div key={y} className="grid grid-cols-11 gap-0.5 items-center">
                  <span className="text-[9px] font-mono-num text-slate-500 text-center">{y + 1}</span>
                  {Array.from({ length: BS_GRID_SIZE }).map((__, x) => {
                    const k = `${x},${y}`;
                    const shot = myShotMap.get(k);
                    const revealedShip = revealedEnemyShipSet.has(k);
                    const scanCenterCount = sonarCenterMap.get(k);
                    const inClearedSonar = sonarClearedSet.has(k);
                    const inHotSonar = sonarHotSet.has(k);
                    const inPreview = previewCellSet.has(k);

                    const canUseSkillHere = activeSkillId
                      ? activeSkillId === 'sonar'
                        ? !sonarCenterMap.has(k)
                        : getBattleshipSkillCells(activeSkillId, x, y).some(
                            (c) => !myShotMap.has(`${c.x},${c.y}`)
                          )
                      : !shot;

                    const clickable = !isFinished && isMyTurn && !busy && canUseSkillHere;

                    let cellClass = 'bg-[#081224] border-slate-800/90';
                    let content: React.ReactNode = null;

                    if (shot === 'sunk') {
                      cellClass = 'bg-rose-600/55 border-rose-400/80';
                      content = <span className="text-[10px] leading-none">💥</span>;
                    } else if (shot === 'hit') {
                      cellClass = 'bg-amber-500/45 border-amber-300/80';
                      content = <span className="text-[10px] leading-none">🔥</span>;
                    } else if (shot === 'miss') {
                      cellClass = 'bg-slate-900/90 border-slate-700/70';
                      content = <span className="w-1.5 h-1.5 rounded-full bg-sky-300/75" />;
                    } else if (shot === 'auto_miss') {
                      cellClass = 'bg-slate-950/80 border-slate-800/60';
                      content = <span className="w-1 h-1 rounded-full bg-slate-600" />;
                    } else if (revealedShip && isFinished) {
                      cellClass = 'bg-purple-500/35 border-purple-400/70';
                    } else if (inClearedSonar) {
                      cellClass = 'bg-cyan-950/35 border-cyan-800/60';
                      content =
                        scanCenterCount !== undefined ? (
                          <span className="text-[9px] font-mono-num font-extrabold text-cyan-300">
                            0
                          </span>
                        ) : (
                          <span className="w-1 h-1 rounded-full bg-cyan-500/45" />
                        );
                    } else if (scanCenterCount !== undefined) {
                      cellClass = 'bg-cyan-500/20 border-cyan-400/75';
                      content = (
                        <span className="text-[9px] font-mono-num font-extrabold text-cyan-100">
                          {scanCenterCount}
                        </span>
                      );
                    } else if (inHotSonar) {
                      cellClass =
                        'bg-cyan-950/30 hover:bg-emerald-500/30 border-cyan-500/45 cursor-crosshair';
                    } else if (clickable) {
                      cellClass =
                        'bg-[#0a1830] hover:bg-emerald-500/30 hover:border-emerald-400/70 border-sky-900/70 cursor-crosshair active:scale-90';
                    }

                    if (inPreview) {
                      cellClass +=
                        activeSkillId === 'sonar'
                          ? ' ring-1 ring-inset ring-cyan-300 bg-cyan-500/20'
                          : activeSkillId === 'cross'
                            ? ' ring-1 ring-inset ring-rose-300 bg-rose-500/25'
                            : ' ring-1 ring-inset ring-amber-300 bg-amber-500/25';
                    }

                    return (
                      <button
                        key={x}
                        type="button"
                        disabled={!clickable}
                        onMouseEnter={() => setHoverCell({ x, y })}
                        onClick={() => onFireCell(x, y)}
                        className={`relative aspect-square rounded-[4px] border flex items-center justify-center transition ${cellClass}`}
                      >
                        {content}
                        {shot && scanCenterCount !== undefined && (
                          <span className="absolute -top-0.5 -right-0.5 px-0.5 rounded bg-cyan-950/90 text-[7px] font-mono-num font-extrabold text-cyan-300 leading-tight">
                            {scanCenterCount}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* OWN FLEET */}
        <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-extrabold text-slate-200 flex items-center gap-1.5">
              <Anchor className="w-3.5 h-3.5 text-sky-400" />
              <span>{isEn ? 'Your Fleet' : 'Ваш флот'}</span>
            </span>
            <span className="text-[11px] font-mono-num text-emerald-300 font-bold">
              🚢 {myShipsRemaining}/10
            </span>
          </div>

          <div className="max-w-[320px] mx-auto select-none">
            <div className="grid grid-cols-11 gap-0.5 text-[9px] font-mono-num text-slate-500 text-center mb-0.5">
              <span />
              {colLabels.map((c) => (
                <span key={c}>{c}</span>
              ))}
            </div>
            <div className="space-y-0.5">
              {Array.from({ length: BS_GRID_SIZE }).map((_, y) => (
                <div key={y} className="grid grid-cols-11 gap-0.5 items-center">
                  <span className="text-[9px] font-mono-num text-slate-500 text-center">{y + 1}</span>
                  {Array.from({ length: BS_GRID_SIZE }).map((__, x) => {
                    const k = `${x},${y}`;
                    const hasShip = myShipSet.has(k);
                    const shot = incomingShotMap.get(k);

                    let cellClass = hasShip
                      ? 'bg-emerald-500/35 border-emerald-400/60'
                      : 'bg-[#081224] border-slate-800/80';
                    let content: React.ReactNode = null;

                    if (shot === 'sunk') {
                      cellClass = 'bg-rose-600/55 border-rose-400/80';
                      content = <span className="text-[10px] leading-none">💥</span>;
                    } else if (shot === 'hit') {
                      cellClass = 'bg-amber-500/50 border-amber-300/80';
                      content = <span className="text-[10px] leading-none">🔥</span>;
                    } else if (shot === 'miss') {
                      cellClass = 'bg-slate-900/90 border-slate-700/70';
                      content = <span className="w-1.5 h-1.5 rounded-full bg-sky-300/75" />;
                    } else if (shot === 'auto_miss') {
                      cellClass = 'bg-slate-950/80 border-slate-800/60';
                      content = <span className="w-1 h-1 rounded-full bg-slate-600" />;
                    }

                    return (
                      <div
                        key={x}
                        className={`aspect-square rounded-[4px] border flex items-center justify-center ${cellClass}`}
                      >
                        {content}
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
