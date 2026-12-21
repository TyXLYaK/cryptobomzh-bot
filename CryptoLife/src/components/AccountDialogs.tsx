import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Lock, Pencil, Sparkles, X } from 'lucide-react';
import { changeAccountNickname } from '../utils/api/authApi';
import heroPortraitImg from '../assets/images/alex_boss_portrait_1796470929186.webp';

const RESERVED_NICKNAMES = new Set([
  'admin',
  'administrator',
  'moderator',
  'system',
  'support',
  'hidden trader',
  'админ',
  'администратор',
  'модератор',
  'система',
  'поддержка',
  'скрытый трейдер',
]);

export function validateNicknameClient(raw: string, currentNickname: string): {
  ok: boolean;
  normalized: string;
  error?: string;
} {
  const cleaned = raw
    .replace(/[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleaned.length < 3) return { ok: false, normalized: cleaned, error: 'nickname_too_short' };
  if (cleaned.length > 24) return { ok: false, normalized: cleaned, error: 'nickname_too_long' };
  if (!/^[\p{L}\p{N} _.-]+$/u.test(cleaned)) {
    return { ok: false, normalized: cleaned, error: 'nickname_invalid_chars' };
  }
  const alnumCount = (cleaned.match(/[\p{L}\p{N}]/gu) || []).length;
  if (alnumCount < 2) {
    return { ok: false, normalized: cleaned, error: 'nickname_invalid_chars' };
  }
  if (RESERVED_NICKNAMES.has(cleaned.toLowerCase())) {
    return { ok: false, normalized: cleaned, error: 'nickname_reserved' };
  }
  if (cleaned === currentNickname.trim()) {
    return { ok: false, normalized: cleaned, error: 'same_nickname' };
  }
  return { ok: true, normalized: cleaned };
}

function translateNicknameError(code: string | undefined, lang: 'ru' | 'en'): string {
  const en = lang === 'en';
  switch (code) {
    case 'nickname_too_short':
      return en ? 'Nickname must be at least 3 characters.' : 'Никнейм должен быть от 3 символов.';
    case 'nickname_too_long':
      return en ? 'Nickname can be at most 24 characters.' : 'Никнейм не может быть длиннее 24 символов.';
    case 'nickname_invalid_chars':
      return en
        ? 'Use only letters, numbers, spaces, _, -, or .'
        : 'Разрешены только буквы, цифры, пробел и символы _ - .';
    case 'nickname_reserved':
      return en ? 'This nickname is reserved.' : 'Этот никнейм зарезервирован системой.';
    case 'nickname_taken':
      return en
        ? 'This nickname is already taken. Choose another one.'
        : 'Этот никнейм уже занят другим игроком. Выбери другой.';
    case 'same_nickname':
      return en ? 'Enter a different nickname.' : 'Новый ник совпадает с текущим.';
    case 'nickname_limit_reached':
      return en
        ? 'You have already used your 1-time nickname change.'
        : 'Ты уже использовал единственную смену никнейма (лимит 1/1).';
    case 'nickname_not_migrated':
      return en
        ? 'Server migration 0017 is required in Supabase first.'
        : 'Нужно применить SQL-миграцию 0017 в Supabase для смены никнейма.';
    case 'unauthorized':
      return en ? 'Sign in to change your nickname.' : 'Войди в аккаунт, чтобы сменить никнейм.';
    case 'network_error':
      return en ? 'Server unreachable right now.' : 'Нет связи с сервером. Попробуй чуть позже.';
    default:
      return en ? 'Could not change nickname.' : 'Не удалось изменить никнейм.';
  }
}

interface WelcomePlaqueModalProps {
  open: boolean;
  lang: 'ru' | 'en';
  nickname: string;
  canChangeNickname: boolean;
  onContinue: () => void;
  onOpenNicknameChange: () => void;
}

export const WelcomePlaqueModal: React.FC<WelcomePlaqueModalProps> = ({
  open,
  lang,
  nickname,
  canChangeNickname,
  onContinue,
  onOpenNicknameChange,
}) => {
  if (!open) return null;
  const en = lang === 'en';
  const safeNick = nickname.trim() || (en ? 'Trader' : 'Трейдер');

  return (
    <div
      onClick={(e) => e.target === e.currentTarget && onContinue()}
      className="fixed inset-0 z-[140] bg-black/80 sm:backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div className="w-full max-w-sm rounded-3xl bg-[#0c101b] border border-slate-700/90 shadow-2xl overflow-hidden">
        <div className="p-6 text-center space-y-4">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-emerald-500/15 border border-emerald-400/35 flex items-center justify-center overflow-hidden">
            <img
              src={heroPortraitImg}
              alt="CryptoHobo"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
              onError={(e) => {
                e.currentTarget.style.display = 'none';
              }}
            />
          </div>

          <div className="space-y-2">
            <h2 className="text-xl font-extrabold text-white tracking-tight text-balance leading-snug">
              {en
                ? `Welcome to CryptoHobo, ${safeNick}!`
                : `Добро пожаловать в CryptoHobo, ${safeNick}!`}
            </h2>
            <p className="text-xs text-slate-300 leading-relaxed">
              {en
                ? 'Your account is active. Progress, clan, P2P deals, and leaderboard rankings sync automatically.'
                : 'Твой аккаунт готов. Прогресс, клан, P2P-сделки и рейтинг синхронизируются автоматически.'}
            </p>
          </div>

          <div className="pt-1 space-y-2">
            <button
              type="button"
              onClick={onContinue}
              className="w-full min-h-[48px] px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 active:scale-[0.99] text-slate-950 font-extrabold text-sm transition flex items-center justify-center gap-2"
            >
              <Sparkles className="w-4 h-4 shrink-0" />
              <span>{en ? 'Start Playing' : 'Начать игру'}</span>
            </button>

            {canChangeNickname && (
              <button
                type="button"
                onClick={onOpenNicknameChange}
                className="w-full min-h-[44px] px-4 rounded-xl bg-[#070a12] hover:bg-slate-900 border border-slate-800 hover:border-slate-700 text-slate-200 font-semibold text-xs transition flex items-center justify-center gap-2"
              >
                <Pencil className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                <span>{en ? 'Change nickname (1 time available)' : 'Сменить никнейм (доступно 1 раз)'}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

interface NicknameChangeModalProps {
  open: boolean;
  lang: 'ru' | 'en';
  currentNickname: string;
  hasOnlineSession: boolean;
  nicknameChangesLeft: number;
  onClose: () => void;
  onOpenAuth?: () => void;
  onSuccess: (nextNickname: string) => void;
}

export const NicknameChangeModal: React.FC<NicknameChangeModalProps> = ({
  open,
  lang,
  currentNickname,
  hasOnlineSession,
  nicknameChangesLeft,
  onClose,
  onOpenAuth,
  onSuccess,
}) => {
  const en = lang === 'en';
  const [draft, setDraft] = useState('');
  const [step, setStep] = useState<'edit' | 'confirm'>('edit');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setDraft(currentNickname || '');
    setStep('edit');
    setBusy(false);
    setErrorMsg(null);
  }, [open, currentNickname]);

  if (!open) return null;

  const canChange = hasOnlineSession && nicknameChangesLeft > 0;
  const validation = validateNicknameClient(draft, currentNickname);

  const handleContinueToConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!validation.ok) {
      setErrorMsg(translateNicknameError(validation.error, lang));
      return;
    }
    setStep('confirm');
  };

  const handleConfirmChange = async () => {
    if (busy || !validation.ok) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await changeAccountNickname(validation.normalized);
      if (!res.ok || !res.displayName) {
        setErrorMsg(translateNicknameError(res.error, lang));
        if (res.error === 'nickname_limit_reached') {
          setStep('edit');
        }
        return;
      }
      onSuccess(res.displayName);
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      onClick={(e) => e.target === e.currentTarget && !busy && onClose()}
      className="fixed inset-0 z-[145] bg-black/80 sm:backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div className="w-full sm:max-w-sm rounded-t-3xl sm:rounded-2xl bg-[#0c101b] border border-slate-700/90 shadow-2xl overflow-hidden">
        <div className="px-4 py-3 bg-[#070a12] border-b border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Pencil className="w-4 h-4 text-amber-300 shrink-0" />
            <span className="font-bold text-sm text-white truncate">
              {en ? 'Change Nickname' : 'Смена никнейма'}
            </span>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="min-h-[36px] min-w-[36px] rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3.5">
          {!hasOnlineSession ? (
            <div className="space-y-3">
              <p className="text-xs text-slate-300 leading-relaxed">
                {en
                  ? 'Sign in to your account (Google, Telegram, or Email) to set a custom nickname.'
                  : 'Войди в аккаунт (Google, Telegram или почта), чтобы сменить никнейм.'}
              </p>
              {onOpenAuth && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenAuth();
                  }}
                  className="w-full min-h-[44px] rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-xs transition"
                >
                  {en ? 'Sign In' : 'Войти в аккаунт'}
                </button>
              )}
            </div>
          ) : !canChange ? (
            <div className="space-y-3">
              <div className="rounded-xl bg-slate-900/90 border border-slate-700/80 p-3.5 flex items-start gap-2.5">
                <Lock className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                <div className="space-y-1 text-xs">
                  <div className="font-bold text-white">
                    {en ? 'Nickname change limit reached (1/1)' : 'Лимит смены никнейма исчерпан (1/1)'}
                  </div>
                  <p className="text-slate-400 leading-snug">
                    {en
                      ? `Your current nickname "${currentNickname}" is permanent. Each account can change its nickname only once.`
                      : `Твой текущий ник «${currentNickname}» закреплён навсегда. Сменить никнейм на аккаунте можно только 1 раз.`}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="w-full min-h-[44px] rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 font-bold text-xs transition"
              >
                {en ? 'Close' : 'Понятно'}
              </button>
            </div>
          ) : step === 'edit' ? (
            <form onSubmit={handleContinueToConfirm} className="space-y-3">
              <div className="rounded-xl bg-amber-950/35 border border-amber-500/45 p-3 flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                <div className="text-xs text-amber-100 leading-snug">
                  <span className="font-bold block mb-0.5">
                    {en ? 'One-time change only' : 'Можно сменить только 1 раз'}
                  </span>
                  {en
                    ? 'After you save a new nickname, you will not be able to change it again on this account.'
                    : 'Предупреждение: сменить никнейм можно всего один раз на аккаунт. После подтверждения изменить его повторно будет нельзя.'}
                </div>
              </div>

              <div className="flex items-center justify-between text-xs text-slate-400 px-0.5">
                <span>{en ? 'Current nickname' : 'Текущий ник'}</span>
                <span className="font-bold text-slate-200 truncate max-w-[180px]">{currentNickname}</span>
              </div>

              <label className="block space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-200">
                    {en ? 'New nickname' : 'Новый никнейм'}
                  </span>
                  <span className="font-mono-num text-[11px] text-slate-400">
                    {validation.normalized.length}/24
                  </span>
                </div>
                <input
                  type="text"
                  value={draft}
                  maxLength={24}
                  autoFocus
                  onChange={(e) => {
                    setDraft(e.target.value);
                    setErrorMsg(null);
                  }}
                  placeholder={en ? 'Enter new nickname' : 'Введи новый никнейм'}
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#070a12] border border-slate-700/90 focus:border-emerald-400 outline-none text-sm text-white"
                />
                <p className="text-[11px] text-slate-400">
                  {en
                    ? '3–24 characters: letters, numbers, space, _, -, .'
                    : 'От 3 до 24 символов: буквы, цифры, пробел, _ - .'}
                </p>
              </label>

              {errorMsg && (
                <div className="rounded-xl bg-rose-950/50 border border-rose-500/45 px-3 py-2 text-xs font-semibold text-rose-200 leading-snug">
                  {errorMsg}
                </div>
              )}

              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[44px] rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs transition"
                >
                  {en ? 'Cancel' : 'Отмена'}
                </button>
                <button
                  type="submit"
                  className="min-h-[44px] rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-xs transition"
                >
                  {en ? 'Continue' : 'Продолжить'}
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-3.5">
              <div className="rounded-xl bg-amber-950/45 border border-amber-400/55 p-3.5 space-y-2">
                <div className="flex items-center gap-2 text-xs font-extrabold text-amber-200">
                  <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0" />
                  <span>{en ? 'Final Confirmation' : 'Последнее предупреждение'}</span>
                </div>
                <div className="py-2 px-3 rounded-lg bg-[#070a12] border border-slate-800 text-center text-xs">
                  <span className="text-slate-400 line-through">{currentNickname}</span>
                  <span className="mx-2 text-slate-500">→</span>
                  <span className="font-extrabold text-emerald-300">{validation.normalized}</span>
                </div>
                <p className="text-xs text-amber-100/95 leading-snug">
                  {en
                    ? 'This action is permanent. You will have 0 nickname changes remaining on this account.'
                    : 'Это действие нельзя отменить. После сохранения у тебя останется 0 попыток смены никнейма.'}
                </p>
              </div>

              {errorMsg && (
                <div className="rounded-xl bg-rose-950/50 border border-rose-500/45 px-3 py-2 text-xs font-semibold text-rose-200 leading-snug">
                  {errorMsg}
                </div>
              )}

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setStep('edit');
                    setErrorMsg(null);
                  }}
                  className="min-h-[44px] rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs transition disabled:opacity-50"
                >
                  {en ? 'Back' : 'Назад'}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleConfirmChange()}
                  className="min-h-[44px] rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-xs transition flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>
                    {busy
                      ? en
                        ? 'Saving...'
                        : 'Сохраняем...'
                      : en
                        ? 'Confirm Forever'
                        : 'Сменить навсегда'}
                  </span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
