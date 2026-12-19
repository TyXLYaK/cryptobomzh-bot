import {
  getShipCells,
  type BattleshipPhase,
  type BattleshipShip,
  type BattleshipShot,
  type BattleshipSkillCharges,
  type BattleshipSonarScan,
} from '../../core/battleship';

export interface BotMatchState {
  matchId: number;
  phase: 'placing' | 'playing' | 'finished';
  turn: 'player' | 'bot';
  playerShips: BattleshipShip[];
  botShips: BattleshipShip[];
  playerShots: BattleshipShot[];
  botShots: BattleshipShot[];
  playerSkills: BattleshipSkillCharges;
  botSkills: BattleshipSkillCharges;
  playerSonarScans: BattleshipSonarScan[];
  botSonarScans: BattleshipSonarScan[];
  winner: 'player' | 'bot' | null;
  lastEventRu: string;
  lastEventEn: string;
}

export type ActiveCombatTool = 'shot' | 'sonar' | 'torpedo' | 'cross';

export function formatTimer(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export function formatMsgTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function mapBsError(code: string | undefined, isEn: boolean): string {
  switch (code) {
    case 'offline':
      return isEn ? 'Online connection required.' : 'Нужна связь с сервером.';
    case 'room_not_found':
    case 'not_found':
      return isEn ? 'Room not found or closed.' : 'Комната не найдена или закрыта.';
    case 'wrong_password':
      return isEn ? 'Wrong room password.' : 'Неверный пароль комнаты.';
    case 'room_full':
      return isEn ? 'Room already has 2 players.' : 'В комнате уже 2 игрока.';
    case 'not_in_room':
      return isEn ? 'You left this room.' : 'Вы уже вышли из комнаты.';
    case 'not_your_turn':
      return isEn ? 'Wait for your turn!' : 'Сейчас ход соперника!';
    case 'already_shot':
      return isEn ? 'Already fired here.' : 'Сюда уже стреляли.';
    case 'already_scanned':
      return isEn ? 'Sector already scanned.' : 'Этот центр уже просканирован.';
    case 'no_skill_charges':
      return isEn ? 'Skill already used in this duel.' : 'Навык уже использован в этом бою.';
    case 'invalid_skill':
      return isEn ? 'Unknown tactical skill.' : 'Неизвестный навык.';
    case 'insufficient_balance':
      return isEn
        ? 'Not enough cash for this table stake.'
        : 'Недостаточно средств на балансе для ставки этого стола.';
    case 'host_insufficient_balance':
      return isEn
        ? 'Host no longer has enough cash for this stake.'
        : 'У создателя стола недостаточно средств для ставки.';
    case 'insufficient_balance_for_rematch':
      return isEn
        ? 'One of the players lacks cash for a staked rematch.'
        : 'У одного из игроков не хватает средств на реванш со ставкой.';
    case 'invalid_fleet_count':
    case 'invalid_fleet_composition':
    case 'invalid_ship_placement':
      return isEn
        ? 'Ships cannot touch even diagonally.'
        : 'Корабли не могут касаться даже углами.';
    default:
      return isEn ? 'Action failed — try again.' : 'Не удалось выполнить действие.';
  }
}

export function bsPhaseMeta(
  phase: BattleshipPhase,
  isMyTurn: boolean,
  isEn: boolean
): { text: string; tone: string } {
  switch (phase) {
    case 'waiting':
      return {
        text: isEn ? 'Waiting' : 'Ожидание',
        tone: 'bg-sky-500/20 border-sky-400/45 text-sky-200',
      };
    case 'placing':
      return {
        text: isEn ? 'Placement' : 'Расстановка',
        tone: 'bg-amber-500/20 border-amber-400/45 text-amber-200',
      };
    case 'playing':
      return isMyTurn
        ? {
            text: isEn ? 'Your Turn' : 'Ваш ход',
            tone: 'bg-emerald-500/25 border-emerald-400/55 text-emerald-200',
          }
        : {
            text: isEn ? 'Enemy Turn' : 'Ход врага',
            tone: 'bg-slate-800/90 border-slate-600 text-slate-300',
          };
    case 'finished':
      return {
        text: isEn ? 'Finished' : 'Финал',
        tone: 'bg-purple-500/20 border-purple-400/45 text-purple-200',
      };
  }
}

export function buildShipCellSet(ships: BattleshipShip[]): Set<string> {
  const s = new Set<string>();
  for (const ship of ships) {
    for (const c of getShipCells(ship)) s.add(`${c.x},${c.y}`);
  }
  return s;
}

export function buildShotMap(shots: BattleshipShot[]): Map<string, BattleshipShot['kind']> {
  const m = new Map<string, BattleshipShot['kind']>();
  for (const sh of shots) m.set(`${sh.x},${sh.y}`, sh.kind);
  return m;
}
