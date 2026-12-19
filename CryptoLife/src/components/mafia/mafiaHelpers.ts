import { MAFIA_MIN_PLAYERS, type MafiaPhase, type MafiaRoleId } from '../../core/mafia';

export const ROLE_ORDER: MafiaRoleId[] = [
  'citizen',
  'scammer',
  'don',
  'sheriff',
  'doctor',
  'blocker',
];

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

export function mapMafiaError(code: string | undefined, isEn: boolean): string {
  switch (code) {
    case 'offline':
      return isEn
        ? 'Online connection required for multiplayer Mafia.'
        : 'Нужна связь с сервером для комнат Мафии.';
    case 'room_not_found':
    case 'not_found':
      return isEn ? 'Room not found or already closed.' : 'Комната не найдена или уже закрыта.';
    case 'wrong_password':
      return isEn ? 'Wrong room password.' : 'Неверный пароль комнаты.';
    case 'room_full':
      return isEn ? 'Room is already full.' : 'В комнате нет свободных мест.';
    case 'game_already_started':
    case 'already_started':
      return isEn ? 'Match already started in this room.' : 'Партия в этой комнате уже началась.';
    case 'need_min_players':
    case 'not_enough_players':
      return isEn
        ? `At least ${MAFIA_MIN_PLAYERS} players are needed to start.`
        : `Для старта нужно минимум ${MAFIA_MIN_PLAYERS} игроков.`;
    case 'host_only':
      return isEn ? 'Only the room host can do this.' : 'Это может сделать только создатель комнаты.';
    case 'not_in_room':
      return isEn ? 'You are no longer in this room.' : 'Вы уже вышли из этой комнаты.';
    case 'cannot_target_self':
      return isEn ? 'You cannot target yourself.' : 'Нельзя выбрать самого себя.';
    case 'cannot_target_teammate':
      return isEn ? 'You cannot attack a fellow Scammer.' : 'Нельзя атаковать своего подельника.';
    case 'same_target_twice':
      return isEn
        ? 'You cannot pick the same player two nights in a row.'
        : 'Нельзя выбирать одного и того же игрока 2 ночи подряд.';
    case 'invalid_target':
      return isEn ? 'Target player is not eligible.' : 'Этого игрока нельзя выбрать.';
    case 'night_silence':
      return isEn
        ? 'City sleeps at night — public chat is quiet.'
        : 'Ночью город спит — общий чат закрыт.';
    case 'ghosts_use_ghost_chat':
      return isEn
        ? 'Eliminated players speak in Ghost Chat.'
        : 'Выбывшие игроки общаются в чате призраков.';
    case 'mafia_chat_forbidden':
      return isEn
        ? 'Mafia chat is open to alive Mafia at night.'
        : 'Чат Мафии открыт живым скамерам ночью.';
    case 'ghost_chat_forbidden':
      return isEn
        ? 'Ghost chat is only for eliminated players during a match.'
        : 'Чат призраков доступен только выбывшим во время партии.';
    case 'insufficient_balance':
      return isEn
        ? 'Not enough cash for the table stake.'
        : 'Недостаточно средств на балансе для ставки стола.';
    case 'rate_limited':
      return isEn ? 'Too fast — wait a moment.' : 'Слишком часто — подождите пару секунд.';
    default:
      return isEn ? 'Action failed — try again.' : 'Не удалось выполнить действие — попробуйте ещё раз.';
  }
}

export function phaseLabel(
  phase: MafiaPhase,
  roundNum: number,
  isEn: boolean
): { text: string; tone: string } {
  switch (phase) {
    case 'lobby':
      return {
        text: isEn ? 'Lobby' : 'Лобби | Набор',
        tone: 'bg-indigo-500/20 border-indigo-400/45 text-indigo-200',
      };
    case 'role_reveal':
      return {
        text: isEn ? 'Role Reveal' : 'Раздача ролей',
        tone: 'bg-purple-500/20 border-purple-400/45 text-purple-200',
      };
    case 'night':
      return {
        text: isEn ? `Night ${roundNum}` : `Ночь ${roundNum}`,
        tone: 'bg-slate-800/90 border-indigo-400/50 text-indigo-200',
      };
    case 'day_discuss':
      return {
        text: isEn ? `Day ${roundNum} | Debate` : `День ${roundNum} | Обсуждение`,
        tone: 'bg-amber-500/20 border-amber-400/45 text-amber-200',
      };
    case 'day_vote':
      return {
        text: isEn ? `Day ${roundNum} | Vote` : `День ${roundNum} | Голосование`,
        tone: 'bg-rose-500/20 border-rose-400/50 text-rose-200',
      };
    case 'finished':
      return {
        text: isEn ? 'Match Over' : 'Финал партии',
        tone: 'bg-emerald-500/20 border-emerald-400/45 text-emerald-200',
      };
  }
}
