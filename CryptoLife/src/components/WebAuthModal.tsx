import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  Globe,
  Loader2,
  Lock,
  Mail,
  RefreshCw,
  User,
  X,
} from 'lucide-react';
import {
  buildGoogleOAuthUrl,
  checkGoogleOAuthStatus,
  getSelectedServerRegion,
  isBackendConfigured,
  isEuServerConfigured,
  isRuServerConfigured,
  loginWebAccount,
  pollTelegramLinkAuth,
  registerWebAccount,
  setSelectedServerRegion,
  startTelegramLinkAuth,
  type ServerRegion,
} from '../utils/api';
import { APK_OAUTH_REDIRECT_URL, isNativeApp, openExternalUrl, openOAuthUrl } from '../utils/appUpdate';
import { validateNicknameClient } from './AccountDialogs';
import heroPortraitImg from '../assets/images/alex_boss_portrait_1796470929186.jpg';

const LAST_EMAIL_HINT_KEY = 'cryptobomzh_last_email_v1';

interface WebAuthModalProps {
  open: boolean;
  lang: 'ru' | 'en';
  variant?: 'modal' | 'screen';
  defaultMode?: 'login' | 'register';
  serverRegion?: ServerRegion;
  onChangeServerRegion?: (region: ServerRegion) => void;
  startParam?: string;
  externalBusyMessage?: string | null;
  onToggleLang?: () => void;
  onSuccess: (mode: 'login' | 'register') => Promise<void> | void;
  onClose: () => void;
}

function translateWebAuthError(code: string | undefined, lang: 'ru' | 'en'): string {
  const en = lang === 'en';
  switch (code) {
    case 'invalid_email':
      return en ? 'Enter a valid email address.' : 'Введи корректный адрес почты.';
    case 'weak_password':
      return en ? 'Password must be at least 6 characters.' : 'Пароль должен быть от 6 символов.';
    case 'email_taken':
      return en
        ? 'This email is already registered. Sign in instead.'
        : 'Эта почта уже занята. Войди в существующий аккаунт.';
    case 'nickname_taken':
      return en
        ? 'This nickname is already taken. Choose another one.'
        : 'Этот никнейм уже занят. Придумай другой.';
    case 'nickname_too_short':
      return en ? 'Nickname must be at least 3 characters.' : 'Никнейм должен быть от 3 символов.';
    case 'nickname_too_long':
      return en ? 'Nickname can be at most 24 characters.' : 'Никнейм не длиннее 24 символов.';
    case 'nickname_invalid_chars':
      return en
        ? 'Nickname: letters, numbers, spaces, _, -, .'
        : 'В нике разрешены буквы, цифры, пробел и _ - .';
    case 'nickname_reserved':
      return en ? 'This nickname is reserved.' : 'Этот никнейм зарезервирован.';
    case 'invalid_credentials':
      return en ? 'Incorrect email or password.' : 'Неверная почта или пароль.';
    case 'too_many_attempts':
      return en ? 'Too many attempts. Try again in a minute.' : 'Слишком много попыток. Подожди минуту.';
    case 'account_banned':
      return en ? 'This account is suspended.' : 'Этот аккаунт заблокирован.';
    case 'web_auth_not_migrated':
    case 'tg_link_not_migrated':
      return en ? 'Server update in progress. Try again shortly.' : 'Сервер обновляется. Попробуй через минуту.';
    case 'bot_username_unavailable':
      return en
        ? 'Telegram login is unavailable on this server right now.'
        : 'Вход через Telegram временно недоступен на этом сервере.';
    case 'google_token_invalid':
    case 'email_not_verified':
      return en
        ? 'Could not verify Google account. Try again.'
        : 'Не удалось подтвердить аккаунт Google. Попробуй ещё раз.';
    case 'server_not_configured':
      return en ? 'Server URL is missing in this build.' : 'В этой сборке не задан адрес сервера.';
    case 'network_error':
      return en ? 'Cannot reach server. Check connection.' : 'Нет связи с сервером. Проверь интернет.';
    default:
      return en ? 'Could not complete sign-in. Try again.' : 'Не удалось выполнить вход. Попробуй снова.';
  }
}

const GoogleGlyph: React.FC = () => (
  <svg viewBox="0 0 24 24" className="w-5 h-5 shrink-0" aria-hidden="true">
    <path
      fill="#4285F4"
      d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.45a5.52 5.52 0 0 1-2.39 3.62v3h3.87c2.26-2.08 3.56-5.15 3.56-8.65Z"
    />
    <path
      fill="#34A853"
      d="M12 24c3.24 0 5.96-1.07 7.95-2.91l-3.87-3a7.21 7.21 0 0 1-10.72-3.79H1.36v3.09A12 12 0 0 0 12 24Z"
    />
    <path
      fill="#FBBC05"
      d="M5.36 14.3a7.22 7.22 0 0 1 0-4.6V6.61H1.36a12 12 0 0 0 0 10.78l4-3.09Z"
    />
    <path
      fill="#EA4335"
      d="M12 4.75c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.23 0 12 0A12 12 0 0 0 1.36 6.61l4 3.09A7.16 7.16 0 0 1 12 4.75Z"
    />
  </svg>
);

const TelegramGlyph: React.FC = () => (
  <svg viewBox="0 0 24 24" className="w-5 h-5 shrink-0" aria-hidden="true">
    <path
      fill="#38BDF8"
      d="M21.9 4.5 18.7 19.6c-.24 1.06-.88 1.32-1.78.82l-4.92-3.63-2.37 2.28c-.26.26-.48.48-.99.48l.35-5.01 9.12-8.24c.4-.35-.09-.55-.62-.2L6.22 13.19 1.37 11.67c-1.05-.33-1.07-1.05.22-1.56L20.5 2.82c.88-.32 1.65.21 1.4 1.68Z"
    />
  </svg>
);

export const WebAuthModal: React.FC<WebAuthModalProps> = ({
  open,
  lang,
  variant = 'modal',
  defaultMode = 'login',
  serverRegion,
  onChangeServerRegion,
  startParam,
  externalBusyMessage = null,
  onToggleLang,
  onSuccess,
  onClose,
}) => {
  const en = lang === 'en';
  const isScreen = variant === 'screen';
  const ruAvailable = isRuServerConfigured();
  const euAvailable = isEuServerConfigured();
  const bothServers = ruAvailable && euAvailable;

  const [localRegion, setLocalRegion] = useState<ServerRegion>(() => serverRegion ?? getSelectedServerRegion());
  const activeRegion = serverRegion ?? localRegion;

  const [mode, setMode] = useState<'login' | 'register'>(defaultMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState<'email' | 'google' | 'tg' | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [tgPending, setTgPending] = useState<{ code: string; botUrl: string } | null>(null);
  const pollingRef = useRef(false);

  const handleSelectRegion = (next: ServerRegion) => {
    if (next === activeRegion || busy) return;
    setErrorMsg(null);
    setInfoMsg(null);
    setTgPending(null);
    if (onChangeServerRegion) {
      onChangeServerRegion(next);
    } else {
      const applied = setSelectedServerRegion(next);
      setLocalRegion(applied);
    }
  };

  useEffect(() => {
    if (!open) {
      setTgPending(null);
      setBusy(null);
      return;
    }
    setMode(defaultMode);
    setErrorMsg(null);
    setInfoMsg(null);
    setPassword('');
    setTgPending(null);
    try {
      const savedEmail = localStorage.getItem(LAST_EMAIL_HINT_KEY) || '';
      if (savedEmail) setEmail(savedEmail);
    } catch {
      // ignore
    }
  }, [open, defaultMode, activeRegion]);

  const checkTelegramApproval = async (code: string, manual = false) => {
    if (pollingRef.current) return;
    pollingRef.current = true;
    try {
      const res = await pollTelegramLinkAuth(code);
      if (res.status === 'approved' && res.ok) {
        setTgPending(null);
        await onSuccess('login');
        if (!isScreen) onClose();
        return;
      }
      if (res.status === 'expired') {
        setTgPending(null);
        setErrorMsg(
          en
            ? 'Telegram login link expired. Request a new one.'
            : 'Ссылка для входа через Telegram устарела. Запроси новую.'
        );
        return;
      }
      if (res.status === 'error') {
        setErrorMsg(translateWebAuthError(res.error, lang));
        if (res.error === 'account_banned' || res.error === 'tg_link_not_migrated') {
          setTgPending(null);
        }
        return;
      }
      if (manual) {
        setInfoMsg(
          en
            ? 'Still waiting — press Start inside Telegram bot first.'
            : 'Ждём подтверждения — нажми Start в боте Telegram.'
        );
      }
    } finally {
      pollingRef.current = false;
    }
  };

  useEffect(() => {
    if (!open || !tgPending?.code) return;
    const code = tgPending.code;
    const timer = window.setInterval(() => {
      void checkTelegramApproval(code, false);
    }, 2000);
    const onWake = () => {
      if (document.visibilityState === 'visible') {
        void checkTelegramApproval(code, false);
      }
    };
    window.addEventListener('focus', onWake);
    document.addEventListener('visibilitychange', onWake);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', onWake);
      document.removeEventListener('visibilitychange', onWake);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, tgPending?.code]);

  if (!open) return null;

  const handleTelegramLogin = async () => {
    if (busy) return;
    setErrorMsg(null);
    setInfoMsg(null);
    if (isNativeApp() && !isBackendConfigured()) {
      setErrorMsg(translateWebAuthError('server_not_configured', lang));
      return;
    }
    setBusy('tg');
    try {
      const res = await startTelegramLinkAuth(startParam);
      if (!res.ok || !res.code || !res.botUrl) {
        setErrorMsg(translateWebAuthError(res.error, lang));
        return;
      }
      setTgPending({ code: res.code, botUrl: res.botUrl });
      await openExternalUrl(res.botUrl);
    } finally {
      setBusy(null);
    }
  };

  const handleGoogleLogin = async () => {
    if (busy) return;
    setErrorMsg(null);
    setInfoMsg(null);
    if (isNativeApp() && !isBackendConfigured()) {
      setErrorMsg(translateWebAuthError('server_not_configured', lang));
      return;
    }
    setBusy('google');
    try {
      const googleStatus = await checkGoogleOAuthStatus();
      if (googleStatus === 'not_configured') {
        setErrorMsg(translateWebAuthError('server_not_configured', lang));
        return;
      }
      if (googleStatus === 'network_error') {
        setErrorMsg(translateWebAuthError('network_error', lang));
        return;
      }
      if (googleStatus === 'disabled') {
        setInfoMsg(
          en
            ? 'Google sign-in is not configured on this server yet. Use email & password above.'
            : 'Вход через Google на этом сервере пока не подключён — используй почту и пароль выше.'
        );
        return;
      }
      const redirectTo = isNativeApp() ? APK_OAUTH_REDIRECT_URL : window.location.origin;
      const authUrl = buildGoogleOAuthUrl(redirectTo);
      if (!authUrl) {
        setErrorMsg(translateWebAuthError('network_error', lang));
        return;
      }
      await openOAuthUrl(authUrl);
    } finally {
      setBusy(null);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setErrorMsg(null);
    setInfoMsg(null);
    if (isNativeApp() && !isBackendConfigured()) {
      setErrorMsg(translateWebAuthError('server_not_configured', lang));
      return;
    }
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setErrorMsg(translateWebAuthError('invalid_email', lang));
      return;
    }
    if (mode === 'register') {
      const nickCheck = validateNicknameClient(displayName, '');
      if (!nickCheck.ok) {
        setErrorMsg(translateWebAuthError(nickCheck.error, lang));
        return;
      }
      if (password.length < 6) {
        setErrorMsg(translateWebAuthError('weak_password', lang));
        return;
      }
    } else if (!password) {
      setErrorMsg(translateWebAuthError('invalid_credentials', lang));
      return;
    }

    setBusy('email');
    try {
      const res =
        mode === 'register'
          ? await registerWebAccount({
              email: cleanEmail,
              password,
              displayName: displayName.trim(),
              startParam,
            })
          : await loginWebAccount({
              email: cleanEmail,
              password,
            });
      if (!res.ok) {
        setErrorMsg(translateWebAuthError(res.error, lang));
        return;
      }
      try {
        localStorage.setItem(LAST_EMAIL_HINT_KEY, cleanEmail);
      } catch {
        // ignore
      }
      await onSuccess(mode);
      if (!isScreen) onClose();
    } finally {
      setBusy(null);
    }
  };

  const anyBusy = busy !== null || Boolean(externalBusyMessage);

  return (
    <div
      onClick={(e) => {
        if (!isScreen && e.target === e.currentTarget && !anyBusy) onClose();
      }}
      className={
        isScreen
          ? 'min-h-screen w-full bg-[#070910] text-slate-100 safe-pt safe-pb-compact flex items-center justify-center p-4 overflow-y-auto'
          : 'fixed inset-0 z-[125] bg-black/80 backdrop-blur-sm safe-pt flex items-center justify-center p-4 overflow-y-auto'
      }
    >
      <div className="w-full max-w-[360px] rounded-2xl bg-[#0e1320] border border-slate-800/90 shadow-2xl overflow-hidden my-auto">
        {/* Compact Header */}
        <div className="px-4 pt-4 pb-3 flex items-center justify-between gap-2 border-b border-slate-800/70">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src={heroPortraitImg}
              alt="CryptoHobo"
              referrerPolicy="no-referrer"
              className="w-9 h-9 rounded-xl object-cover border border-emerald-400/35 shrink-0"
              onError={(e) => {
                e.currentTarget.style.display = 'none';
              }}
            />
            <div className="min-w-0">
              <div className="text-sm font-black text-white leading-tight truncate">
                {en ? 'CryptoHobo' : 'КриптоБомж'}
              </div>
              <div className="text-[11px] text-slate-400 leading-tight truncate">
                {mode === 'register'
                  ? en
                    ? 'Create account'
                    : 'Новый аккаунт'
                  : en
                    ? 'Sign in to account'
                    : 'Вход в аккаунт'}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {onToggleLang && (
              <button
                type="button"
                onClick={onToggleLang}
                className="h-8 px-2 rounded-lg bg-slate-900 border border-slate-800 text-[11px] font-bold text-slate-300 hover:text-white hover:bg-slate-800 transition flex items-center gap-1"
              >
                <Globe className="w-3.5 h-3.5 text-sky-400" />
                {lang.toUpperCase()}
              </button>
            )}
            {!isScreen && (
              <button
                type="button"
                disabled={anyBusy}
                onClick={onClose}
                aria-label={en ? 'Close' : 'Закрыть'}
                className="w-8 h-8 rounded-lg bg-slate-900 border border-slate-800 text-slate-400 hover:text-white hover:bg-slate-800 transition flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        <div className="p-4 space-y-3">
          {/* Compact Server Selector */}
          {bothServers && (
            <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-950/90 border border-slate-800/80">
              <button
                type="button"
                disabled={anyBusy}
                onClick={() => handleSelectRegion('ru')}
                className={`h-8 rounded-lg text-[11px] font-extrabold transition flex items-center justify-center gap-1 ${
                  activeRegion === 'ru'
                    ? 'bg-emerald-500 text-slate-950 shadow-sm'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <span>🇷🇺</span>
                <span>{en ? 'Moscow' : 'Москва'}</span>
              </button>
              <button
                type="button"
                disabled={anyBusy}
                onClick={() => handleSelectRegion('eu')}
                className={`h-8 rounded-lg text-[11px] font-extrabold transition flex items-center justify-center gap-1 ${
                  activeRegion === 'eu'
                    ? 'bg-sky-500 text-slate-950 shadow-sm'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <span>🌍</span>
                <span>{en ? 'EU / USA' : 'Европа / США'}</span>
              </button>
            </div>
          )}

          {externalBusyMessage && (
            <div className="px-3 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/35 text-xs font-semibold text-emerald-200 flex items-center gap-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
              <span>{externalBusyMessage}</span>
            </div>
          )}

          {/* Compact Email / Nickname / Password Form */}
          <form onSubmit={handleEmailSubmit} className="space-y-2.5">
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (errorMsg) setErrorMsg(null);
                }}
                placeholder={en ? 'Email' : 'Почта (email)'}
                className="w-full h-10 pl-9 pr-3 rounded-xl bg-slate-950/90 border border-slate-800 text-[13px] text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500/70 transition"
              />
            </div>

            {mode === 'register' && (
              <div className="relative">
                <User className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  required
                  minLength={3}
                  maxLength={24}
                  autoComplete="nickname"
                  value={displayName}
                  onChange={(e) => {
                    setDisplayName(e.target.value);
                    if (errorMsg) setErrorMsg(null);
                  }}
                  placeholder={en ? 'Unique nickname (3–24 chars)' : 'Никнейм (уникальный, 3–24 симв.)'}
                  className="w-full h-10 pl-9 pr-3 rounded-xl bg-slate-950/90 border border-emerald-500/40 text-[13px] text-white placeholder-slate-500 focus:outline-none focus:border-emerald-400 transition"
                />
              </div>
            )}

            <div className="relative">
              <Lock className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type={showPassword ? 'text' : 'password'}
                required
                minLength={mode === 'register' ? 6 : 1}
                maxLength={128}
                autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (errorMsg) setErrorMsg(null);
                }}
                placeholder={
                  mode === 'register'
                    ? en
                      ? 'Password (min 6 chars)'
                      : 'Пароль (от 6 символов)'
                    : en
                      ? 'Password'
                      : 'Пароль'
                }
                className="w-full h-10 pl-9 pr-10 rounded-xl bg-slate-950/90 border border-slate-800 text-[13px] text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500/70 transition"
              />
              <button
                type="button"
                tabIndex={-1}
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-200 transition"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>

            {errorMsg && (
              <div className="px-3 py-2 rounded-xl bg-rose-500/10 border border-rose-500/35 text-[11.5px] font-semibold text-rose-200 leading-snug">
                {errorMsg}
              </div>
            )}

            {infoMsg && (
              <div className="px-3 py-2 rounded-xl bg-sky-500/10 border border-sky-500/35 text-[11.5px] font-semibold text-sky-200 leading-snug">
                {infoMsg}
              </div>
            )}

            {/* Login & Register Action Buttons */}
            <div className="grid grid-cols-2 gap-2 pt-0.5">
              {mode === 'login' ? (
                <>
                  <button
                    type="submit"
                    disabled={anyBusy}
                    className="h-10 rounded-xl bg-emerald-500 hover:bg-emerald-400 active:scale-[0.99] disabled:opacity-60 text-slate-950 font-black text-xs transition flex items-center justify-center gap-1.5"
                  >
                    {busy === 'email' && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>{en ? 'Sign In' : 'Войти'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={anyBusy}
                    onClick={() => {
                      setMode('register');
                      setErrorMsg(null);
                      setInfoMsg(null);
                    }}
                    className="h-10 rounded-xl bg-slate-800/90 hover:bg-slate-700/90 border border-slate-700 text-slate-100 font-bold text-xs transition flex items-center justify-center"
                  >
                    {en ? 'Register' : 'Регистрация'}
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={anyBusy}
                    onClick={() => {
                      setMode('login');
                      setErrorMsg(null);
                      setInfoMsg(null);
                    }}
                    className="h-10 rounded-xl bg-slate-800/90 hover:bg-slate-700/90 border border-slate-700 text-slate-200 font-bold text-xs transition flex items-center justify-center"
                  >
                    {en ? 'Sign In' : 'Войти'}
                  </button>
                  <button
                    type="submit"
                    disabled={anyBusy}
                    className="h-10 rounded-xl bg-emerald-500 hover:bg-emerald-400 active:scale-[0.99] disabled:opacity-60 text-slate-950 font-black text-xs transition flex items-center justify-center gap-1.5"
                  >
                    {busy === 'email' && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>{en ? 'Create Account' : 'Зарегистрироваться'}</span>
                  </button>
                </>
              )}
            </div>
          </form>

          {/* Divider + Social Sign-In Icons */}
          <div className="flex items-center gap-2.5 pt-0.5">
            <div className="h-px flex-1 bg-slate-800" />
            <span className="text-[11px] font-semibold text-slate-400 shrink-0">
              {en ? 'Or sign in with' : 'Войдите с помощью'}
            </span>
            <div className="h-px flex-1 bg-slate-800" />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={anyBusy}
              onClick={() => void handleGoogleLogin()}
              aria-label="Google"
              className="h-11 rounded-xl bg-white hover:bg-slate-100 active:scale-[0.99] disabled:opacity-60 text-slate-900 font-extrabold text-xs transition flex items-center justify-center gap-2 shadow-sm"
            >
              {busy === 'google' ? (
                <Loader2 className="w-4 h-4 animate-spin text-slate-700" />
              ) : (
                <GoogleGlyph />
              )}
              <span>Google</span>
            </button>

            <button
              type="button"
              disabled={anyBusy}
              onClick={() => void handleTelegramLogin()}
              aria-label="Telegram"
              className="h-11 rounded-xl bg-[#0e263c] hover:bg-[#133250] active:scale-[0.99] disabled:opacity-60 border border-sky-400/35 text-sky-100 font-extrabold text-xs transition flex items-center justify-center gap-2"
            >
              {busy === 'tg' ? (
                <Loader2 className="w-4 h-4 animate-spin text-sky-300" />
              ) : (
                <TelegramGlyph />
              )}
              <span>Telegram</span>
            </button>
          </div>

          {/* Pending Telegram Bot Approval Box */}
          {tgPending && (
            <div className="p-3 rounded-xl bg-sky-500/10 border border-sky-400/35 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-sky-200">
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0 text-sky-300" />
                  <span>{en ? 'Confirm in Telegram bot' : 'Подтверди вход в боте'}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setTgPending(null)}
                  className="text-[11px] font-bold text-slate-400 hover:text-white"
                >
                  {en ? 'Cancel' : 'Отмена'}
                </button>
              </div>
              <div className="text-[11px] text-slate-300 leading-snug">
                {en
                  ? 'Tap Start in Telegram, then return here. Link stays valid for 30 min.'
                  : 'Нажми Start в Telegram и вернись сюда. Ссылка активна 30 мин.'}
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => void openExternalUrl(tgPending.botUrl)}
                  className="h-8 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/40 text-sky-100 text-[11px] font-bold flex items-center justify-center gap-1"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{en ? 'Open Bot' : 'Открыть бота'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void checkTelegramApproval(tgPending.code, true)}
                  className="h-8 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-[11px] font-bold flex items-center justify-center gap-1"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>{en ? 'Check' : 'Проверить'}</span>
                </button>
              </div>
            </div>
          )}

          {/* Subtle Skip / Offline link */}
          <div className="pt-0.5 text-center space-y-2">
            <button
              type="button"
              disabled={anyBusy}
              onClick={onClose}
              className="text-[11px] font-semibold text-slate-500 hover:text-slate-300 transition py-1"
            >
              {en ? 'Continue offline without account' : 'Продолжить без входа (офлайн)'}
            </button>
            <div className="flex items-center justify-center gap-2 pt-1 border-t border-slate-800/70">
              <a
                href="/downloads/cryptobomzh-full-project.zip"
                download="cryptobomzh-full-project.zip"
                className="px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-[10px] font-bold text-emerald-200 no-underline"
              >
                📦 Скачать ZIP (7.2 МБ)
              </a>
              <a
                href="/downloads/copy-game-api.html"
                className="px-2.5 py-1 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/40 text-[10px] font-bold text-sky-200 no-underline"
              >
                📋 Панель кодов
              </a>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
