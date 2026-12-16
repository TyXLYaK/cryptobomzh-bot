import { interpolateTrackPose, RACE_TRACKS, type RaceTireCompound, type RaceTrackId, type RaceWeatherPreset, type RaceRoomView } from '../../core/race';
import type { Lang } from '../../types/game';
import { tr } from '../../utils/i18n';

export const TIRE_META: Record<
  RaceTireCompound,
  {
    ruShort: string;
    enShort: string;
    ru: string;
    en: string;
    color: string;
    bg: string;
    dot: string;
  }
> = {
  soft: {
    ruShort: 'Софт',
    enShort: 'Soft',
    ru: 'Софт',
    en: 'Soft',
    color: 'text-rose-300',
    bg: 'bg-rose-500/20 border-rose-400/55',
    dot: '#f43f5e',
  },
  medium: {
    ruShort: 'Медиум',
    enShort: 'Med',
    ru: 'Медиум',
    en: 'Medium',
    color: 'text-amber-300',
    bg: 'bg-amber-500/20 border-amber-400/55',
    dot: '#f59e0b',
  },
  hard: {
    ruShort: 'Хард',
    enShort: 'Hard',
    ru: 'Хард',
    en: 'Hard',
    color: 'text-slate-200',
    bg: 'bg-slate-600/35 border-slate-400/55',
    dot: '#cbd5e1',
  },
  wet: {
    ruShort: 'Дождь',
    enShort: 'Wet',
    ru: 'Дождь',
    en: 'Wet',
    color: 'text-sky-300',
    bg: 'bg-sky-500/20 border-sky-400/55',
    dot: '#38bdf8',
  },
};

export const WEATHER_PRESET_META: Record<
  RaceWeatherPreset,
  { icon: string; ru: string; en: string; ruHint: string; enHint: string; activeCls: string }
> = {
  auto: {
    icon: '🎲',
    ru: 'Авто',
    en: 'Auto',
    ruHint: 'По трассе',
    enHint: 'Track default',
    activeCls: 'bg-emerald-500/20 border-emerald-400/60 text-emerald-100',
  },
  dry: {
    icon: '☀️',
    ru: 'Сухо',
    en: 'Dry',
    ruHint: 'Без дождя',
    enHint: 'Always dry',
    activeCls: 'bg-amber-500/20 border-amber-400/60 text-amber-100',
  },
  mixed: {
    icon: '🌦️',
    ru: 'Дождь ±',
    en: 'Mixed',
    ruHint: 'Смена погоды',
    enHint: 'Mid-race rain',
    activeCls: 'bg-cyan-500/20 border-cyan-400/60 text-cyan-100',
  },
  wet: {
    icon: '🌧️',
    ru: 'Ливень',
    en: 'Storm',
    ruHint: 'Мокрый старт',
    enHint: 'Full wet race',
    activeCls: 'bg-sky-500/22 border-sky-400/65 text-sky-100',
  },
};

export const SLOT_COLORS = ['#10b981', '#38bdf8', '#f59e0b', '#f43f5e'] as const;
export const SLOT_LANE_OFFSET = [-2.4, -0.8, 0.8, 2.4] as const;

export function computeRacerSvgCoords(
  r: RaceRoomView['racers'][number],
  totalM: number,
  track: (typeof RACE_TRACKS)[RaceTrackId]
): { x: number; y: number; angleDeg: number } {
  const lapDist = r.finished
    ? 0
    : r.pitRemainingTicks > 0
      ? r.lapDistanceM
      : ((totalM % track.lapLengthM) + track.lapLengthM) % track.lapLengthM;
  const pct = r.finished ? 0 : Math.max(0, Math.min(0.9995, lapDist / track.lapLengthM));
  const pose = interpolateTrackPose(track.svgPoints, pct);
  const laneShift =
    r.pitRemainingTicks > 0
      ? -4.4
      : SLOT_LANE_OFFSET[r.slot % SLOT_LANE_OFFSET.length];
  return {
    x: pose.x + pose.nx * laneShift,
    y: pose.y + pose.ny * laneShift,
    angleDeg: pose.angleDeg,
  };
}

export function computeSafetyCarSvgCoords(
  leaderTotalM: number,
  track: (typeof RACE_TRACKS)[RaceTrackId]
): { x: number; y: number; angleDeg: number } {
  const scTotalM = leaderTotalM + 34;
  const lapDist = ((scTotalM % track.lapLengthM) + track.lapLengthM) % track.lapLengthM;
  const pct = Math.max(0, Math.min(0.9995, lapDist / track.lapLengthM));
  const pose = interpolateTrackPose(track.svgPoints, pct);
  return {
    x: pose.x,
    y: pose.y,
    angleDeg: pose.angleDeg,
  };
}

export function mapRaceError(code: string | undefined, isEn: boolean): string {
  const lang: Lang = isEn ? 'en' : 'ru';
  switch (code) {
    case 'offline':
      return tr(lang, 'Нужна связь с сервером.', 'Online connection required.');
    case 'insufficient_balance':
      return tr(lang, 'Недостаточно наличных.', 'Not enough cash.');
    case 'insufficient_balance_for_rematch':
      return tr(
        lang,
        'У одного из гонщиков не хватает денег на взнос за реванш.',
        'One of the drivers lacks cash for the rematch entry fee.'
      );
    case 'already_in_room':
      return tr(lang, 'Вы уже находитесь в активном заезде.', 'You are already in an active race room.');
    case 'room_not_found':
    case 'not_found':
      return tr(lang, 'Комната заезда не найдена.', 'Race room not found.');
    case 'wrong_password':
      return tr(lang, 'Неверный пароль комнаты.', 'Wrong room password.');
    case 'room_full':
      return tr(lang, 'Стартовая решётка уже заполнена (4/4).', 'Grid is already full (4 drivers).');
    case 'already_started':
      return tr(lang, 'Этот заезд уже стартовал.', 'This race has already started.');
    case 'need_2_humans_for_ranked':
      return tr(
        lang,
        'Для рейтингового заезда нужно минимум 2 живых игрока (для соло с ботами выберите «Тренировку»).',
        'Ranked races require at least 2 real players (or create a Practice race with bots).'
      );
    case 'only_host_can_start':
      return tr(lang, 'Запустить заезд может только хост.', 'Only the room host can launch the race.');
    case 'max_level_reached':
      return tr(lang, 'Достигнут максимальный уровень улучшения.', 'Maximum upgrade level reached.');
    case 'not_in_room':
      return tr(lang, 'Вы вышли из этой комнаты.', 'You are not in this race room.');
    case 'wrong_phase':
      return tr(lang, 'Действие недоступно на текущем этапе заезда.', 'Action is not available in this race phase.');
    case 'invalid_upgrade':
      return tr(lang, 'Некорректное улучшение.', 'Invalid upgrade selected.');
    case 'chat_rate_limited':
      return tr(
        lang,
        'Не так быстро — подождите секунду перед следующим сообщением.',
        'Slow down — wait a moment before sending another message.'
      );
    case 'network_error':
      return tr(lang, 'Ошибка сети. Повторите попытку.', 'Network error. Please retry.');
    case 'internal_error':
    case 'create_room_failed':
    case 'upgrade_save_failed':
    case 'save_update_failed':
      return tr(
        lang,
        'Ошибка сервера при сохранении (проверьте обновление сервера и SQL).',
        'Server error while saving race state.'
      );
    default:
      return tr(lang, `Не удалось выполнить действие (${code || 'ошибка'}).`, `Race action failed (${code || 'error'}).`);
  }
}

export function getTempMeta(temp: number, isEn: boolean): { text: string; cls: string } {
  const lang: Lang = isEn ? 'en' : 'ru';
  if (temp > 92) {
    return {
      text: tr(lang, `${Math.round(temp)}° Перегрев`, `${Math.round(temp)}° Overheat`),
      cls: 'text-rose-300',
    };
  }
  if (temp < 42) {
    return {
      text: tr(lang, `${Math.round(temp)}° Холод`, `${Math.round(temp)}° Cold`),
      cls: 'text-sky-300',
    };
  }
  return {
    text: tr(lang, `${Math.round(temp)}° Норма`, `${Math.round(temp)}° Optimal`),
    cls: 'text-emerald-300',
  };
}
