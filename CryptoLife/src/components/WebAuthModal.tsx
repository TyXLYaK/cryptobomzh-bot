import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, Lock, Mail, User, X } from 'lucide-react';
import { loginWebAccount, registerWebAccount } from '../utils/api';

interface WebAuthModalProps {
  open: boolean;
  lang: 'ru' | 'en';
  defaultMode?: 'login' | 'register';
  startParam?: string;
  onSuccess: (mode: 'login' | 'register') => void | Promise<void>;
  onClose: () => void;
}

const LAST_EMAIL_HINT_KEY = 'cryptobomzh_web_email';

function translateWebAuthError(code: string | undefined, lang: 'ru' | 'en'): string {
  const en = lang === 'en';
  switch (code) {
    case 'invalid_email':
      return en ? 'Enter a valid email address.' : 'Укажи корректный email.';
    case 'weak_password':
      return en ? 'Password must be at least 8 characters.' : 'Пароль должен быть от 8 символов.';
    case 'email_taken':
      return en
        ? 'This email is already registered. Try signing in.'
        : 'Эта почта уже зарегистрирована — попробуй войти.';
    case 'invalid_credentials':
      return en ? 'Wrong email or password.' : 'Неверная почта или пароль.';
    case 'too_many_attempts':
      return en ? 'Too many attempts. Wait 5 minutes.' : 'Слишком много попыток. Подожди 5 минут.';
    case 'account_banned':
      return en ? 'Account is blocked.' : 'Аккаунт заблокирован.';
    case 'web_auth_not_migrated':
      return en
        ? 'Online accounts are being enabled on the server.'
        : 'Серверная таблица аккаунтов ещё не применена в базе.';
    case 'network_error':
      return en ? 'Server unreachable right now.' : 'Нет связи с сервером.';
    default:
      return en ? 'Sign in failed. Please try again.' : 'Не удалось войти. Попробуй ещё раз.';
  }
}

export const WebAuthModal: React.FC<WebAuthModalProps> = ({
  open,
  lang,
  defaultMode = 'login',
  startParam,
  onSuccess,
  onClose,
}) => {
  const en = lang === 'en';
  const [mode, setMode] = useState<'login' | 'register'>(defaultMode);
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setMode(defaultMode);
    setErrorMsg(null);
    setPassword('');
    try {
      const savedEmail = localStorage.getItem(LAST_EMAIL_HINT_KEY) || '';
      if (savedEmail) setEmail(savedEmail);
    } catch {
      // ignore
    }
  }, [open, defaultMode]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setErrorMsg(null);
    setBusy(true);
    try {
      const res =
        mode === 'register'
          ? await registerWebAccount({
              email,
              password,
              displayName,
              startParam,
            })
          : await loginWebAccount({
              email,
              password,
            });
      if (!res.ok) {
        setErrorMsg(translateWebAuthError(res.error, lang));
        return;
      }
      try {
        localStorage.setItem(LAST_EMAIL_HINT_KEY, email.trim().toLowerCase());
      } catch {
        // ignore
      }
      await onSuccess(mode);
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      onClick={(e) => e.target === e.currentTarget && !busy && onClose()}
      className="fixed inset-0 z-[130] bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div className="w-full sm:max-w-sm rounded-t-3xl sm:rounded-2xl bg-[#0c101b] border border-slate-700/90 overflow-hidden shadow-2xl">
        <div className="px-4 py-3 bg-[#070a12] border-b border-slate-800 flex items-center justify-between gap-2">
          <div className="font-bold text-sm text-white">
            {mode === 'login'
              ? en
                ? 'Sign In to Cloud Save'
                : 'Вход в онлайн-аккаунт'
              : en
                ? 'Create Online Account'
                : 'Создать онлайн-аккаунт'}
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 space-y-3">
          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#070a12] border border-slate-800/90">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setErrorMsg(null);
              }}
              className={`min-h-[36px] rounded-lg text-xs font-bold transition ${
                mode === 'login'
                  ? 'bg-emerald-500 text-slate-950'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {en ? 'Sign In' : 'Вход'}
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setErrorMsg(null);
              }}
              className={`min-h-[36px] rounded-lg text-xs font-bold transition ${
                mode === 'register'
                  ? 'bg-emerald-500 text-slate-950'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {en ? 'Register' : 'Регистрация'}
            </button>
          </div>

          <p className="text-[11px] text-slate-400 leading-snug">
            {en
              ? 'Syncs your progress, clans, P2P, leaderboards, and store purchases on APK & Web.'
              : 'Открывает общий сервер с игроками Telegram: лидерборд, кланы, P2P, облачный сейв и покупки.'}
          </p>

          <div className="space-y-2">
            <label className="block space-y-1">
              <span className="text-[11px] font-semibold text-slate-300">Email</span>
              <div className="relative flex items-center">
                <Mail className="w-4 h-4 text-slate-500 absolute left-3 pointer-events-none" />
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="player@example.com"
                  className="w-full min-h-[42px] pl-9 pr-3 rounded-xl bg-[#070a12] border border-slate-700/80 focus:border-emerald-400 outline-none text-xs text-white"
                />
              </div>
            </label>

            {mode === 'register' && (
              <label className="block space-y-1">
                <span className="text-[11px] font-semibold text-slate-300">
                  {en ? 'Nickname (optional)' : 'Ник в игре (по желанию)'}
                </span>
                <div className="relative flex items-center">
                  <User className="w-4 h-4 text-slate-500 absolute left-3 pointer-events-none" />
                  <input
                    type="text"
                    maxLength={32}
                    autoComplete="nickname"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder={en ? 'CryptoBum' : 'КриптоБомж'}
                    className="w-full min-h-[42px] pl-9 pr-3 rounded-xl bg-[#070a12] border border-slate-700/80 focus:border-emerald-400 outline-none text-xs text-white"
                  />
                </div>
              </label>
            )}

            <label className="block space-y-1">
              <span className="text-[11px] font-semibold text-slate-300">
                {en ? 'Password (min 8 chars)' : 'Пароль (от 8 символов)'}
              </span>
              <div className="relative flex items-center">
                <Lock className="w-4 h-4 text-slate-500 absolute left-3 pointer-events-none" />
                <input
                  type={showPass ? 'text' : 'password'}
                  required
                  minLength={8}
                  maxLength={128}
                  autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full min-h-[42px] pl-9 pr-10 rounded-xl bg-[#070a12] border border-slate-700/80 focus:border-emerald-400 outline-none text-xs text-white"
                />
                <button
                  type="button"
                  onClick={() => setShowPass((v) => !v)}
                  className="absolute right-2.5 text-slate-400 hover:text-white p-1"
                  aria-label="Toggle password"
                >
                  {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </label>
          </div>

          {errorMsg && (
            <div className="rounded-xl bg-rose-950/50 border border-rose-500/45 px-3 py-2 text-[11px] font-semibold text-rose-200">
              {errorMsg}
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full min-h-[44px] rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-xs transition disabled:opacity-50"
          >
            {busy
              ? en
                ? 'Please wait...'
                : 'Подключаем...'
              : mode === 'login'
                ? en
                  ? 'Sign In'
                  : 'Войти в аккаунт'
                : en
                  ? 'Create Account & Play'
                  : 'Создать аккаунт и играть'}
          </button>
        </form>
      </div>
    </div>
  );
};
