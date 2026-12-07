import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, ChevronDown, ChevronUp, ExternalLink, Eye, EyeOff, Globe2, Languages, Lock, Mail, RefreshCw, Send, Server, User, X } from 'lucide-react';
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
  startTelegramLinkAuth,
  type ServerRegion,
} from '../utils/api';
import { APK_OAUTH_REDIRECT_URL, isNativeApp, openExternalUrl, openOAuthUrl } from '../utils/appUpdate';
import heroPortraitImg from '../assets/images/alex_boss_portrait_1796470929186.jpg';

interface WebAuthModalProps {
  open: boolean;
  lang: 'ru' | 'en';
  variant?: 'modal' | 'screen';
  defaultMode?: 'login' | 'register';
  serverRegion?: ServerRegion;
  startParam?: string;
  externalBusyMessage?: string | null;
  onChangeServerRegion?: (region: ServerRegion) => void;
  onToggleLang?: () => void;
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
    case 'tg_link_not_migrated':
      return en
        ? 'Auth tables are not migrated on the server yet.'
        : 'Нужно применить SQL-миграцию в Supabase (таблица аккаунтов ещё не создана).';
    case 'bot_username_unavailable':
      return en
        ? 'Telegram bot is temporarily unavailable.'
        : 'Не удалось определить имя Telegram-бота на сервере.';
    case 'google_token_invalid':
      return en
        ? 'Google session expired. Try signing in again.'
        : 'Сессия Google устарела, попробуй войти снова.';
    case 'email_not_verified':
      return en ? 'Google email is not verified.' : 'Почта Google не подтверждена.';
    case 'server_not_configured':
      return en
        ? 'This APK build is missing server settings (VITE_SUPABASE_URL). Rebuild APK with GitHub Variables/Secrets.'
        : 'В эту сборку APK не переданы настройки сервера (VITE_SUPABASE_URL в GitHub Actions). Пересобери APK после добавления переменных.';
    case 'network_error':
      return en ? 'Server unreachable right now.' : 'Нет связи с сервером. Проверь интернет или VPN.';
    default:
      return en ? 'Sign in failed. Please try again.' : 'Не удалось войти. Попробуй ещё раз.';
  }
}

function buildTelegramAppDeepLink(botUrl: string): string | null {
  const m = /^https:\/\/t\.me\/([A-Za-z0-9_]{3,64})\?start=([A-Za-z0-9_-]{1,80})$/.exec(botUrl.trim());
  if (!m) return null;
  return `tg://resolve?domain=${encodeURIComponent(m[1])}&start=${encodeURIComponent(m[2])}`;
}

const GoogleLogo: React.FC = () => (
  <svg viewBox="0 0 24 24" className="w-5 h-5 shrink-0" aria-hidden="true">
    <path
      fill="#4285F4"
      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
    />
    <path
      fill="#34A853"
      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
    />
    <path
      fill="#FBBC05"
      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
    />
    <path
      fill="#EA4335"
      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
    />
  </svg>
);

export const WebAuthModal: React.FC<WebAuthModalProps> = ({
  open,
  lang,
  variant = 'modal',
  defaultMode = 'login',
  serverRegion,
  startParam,
  externalBusyMessage,
  onChangeServerRegion,
  onToggleLang,
  onSuccess,
  onClose,
}) => {
  const en = lang === 'en';
  const isScreen = variant === 'screen';
  const activeRegion = serverRegion ?? getSelectedServerRegion();
  const ruAvailable = isRuServerConfigured();
  const euAvailable = isEuServerConfigured();
  const [mode, setMode] = useState<'login' | 'register'>(defaultMode);
  const [emailOpen, setEmailOpen] = useState(activeRegion === 'ru');
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [busy, setBusy] = useState<'tg' | 'google' | 'email' | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [tgPending, setTgPending] = useState<{ code: string; botUrl: string } | null>(null);
  const pollingRef = useRef(false);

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
    setEmailOpen(activeRegion === 'ru');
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
            ? 'Telegram login link expired. Please try again.'
            : 'Ссылка для входа через Telegram устарела. Нажми кнопку ещё раз.'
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
            : 'Пока ждём — нажми Start в открывшемся боте Telegram.'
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
    return () => {
      window.clearInterval(timer);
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
        if (res.error === 'bot_username_unavailable') {
          setEmailOpen(true);
          setInfoMsg(
            en
              ? 'Telegram login is not linked on this regional server yet. Use Email & Password below.'
              : 'Telegram-бот ещё не подключён на этом сервере. Войди по почте и паролю ниже — это работает всегда.'
          );
        } else {
          setErrorMsg(translateWebAuthError(res.error, lang));
        }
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
        setEmailOpen(true);
        setInfoMsg(
          en
            ? 'Google sign-in is not configured on this server yet. Use Email & password below.'
            : 'Кнопка Google на этом сервере пока не подключена — используй вход по почте и паролю ниже (любая почта Gmail/Mail/Yandex).'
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
    setBusy('email');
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
      if (!isScreen) onClose();
    } finally {
      setBusy(null);
    }
  };

  const authBody = externalBusyMessage ? (
    <div className="p-6 flex flex-col items-center justify-center text-center gap-3">
      <RefreshCw className="w-7 h-7 text-emerald-400 animate-spin" />
      <div className="text-sm font-bold text-white">{externalBusyMessage}</div>
      <p className="text-xs text-slate-400">
        {en ? 'Syncing your cloud profile...' : 'Синхронизируем твой профиль...'}
      </p>
    </div>
  ) : (
    <div className={isScreen ? 'p-5 space-y-3.5' : 'p-4 space-y-3'}>
      {onChangeServerRegion && (
        <div className="rounded-2xl bg-[#070a12] border border-slate-800/90 p-2.5 space-y-2">
          <div className="flex items-center justify-between gap-2 px-1">
            <span className="text-[11px] font-bold text-slate-300 flex items-center gap-1.5">
              <Server className="w-3.5 h-3.5 text-emerald-400" />
              <span>{en ? 'Game Server' : 'Игровой сервер'}</span>
            </span>
            <span className="text-[10px] text-slate-500">
              {en ? 'Separate progress & leaderboard' : 'Отдельный рейтинг и сейв'}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={Boolean(busy) || !ruAvailable}
              onClick={() => {
                if (!ruAvailable || activeRegion === 'ru') return;
                setErrorMsg(null);
                setInfoMsg(null);
                setTgPending(null);
                onChangeServerRegion('ru');
              }}
              className={`min-h-[50px] px-2.5 py-2 rounded-xl border text-left transition flex flex-col justify-center ${
                activeRegion === 'ru'
                  ? 'bg-emerald-500/15 border-emerald-400 text-white shadow-sm'
                  : 'bg-[#0c101b] border-slate-800 text-slate-400 hover:border-slate-700 hover:text-slate-200'
              } disabled:opacity-45`}
            >
              <span className="text-xs font-extrabold leading-tight flex items-center justify-between gap-1">
                <span>🇷🇺 Москва</span>
                {!ruAvailable && (
                  <span className="text-[9px] font-semibold text-amber-300">
                    {en ? 'Soon' : 'Скоро'}
                  </span>
                )}
              </span>
              <span className="text-[10px] text-slate-400 leading-tight mt-0.5">
                {en ? 'Russia / CIS · No VPN' : 'РФ / СНГ · Без VPN'}
              </span>
            </button>

            <button
              type="button"
              disabled={Boolean(busy) || (!euAvailable && ruAvailable)}
              onClick={() => {
                if (activeRegion === 'eu') return;
                setErrorMsg(null);
                setInfoMsg(null);
                setTgPending(null);
                onChangeServerRegion('eu');
              }}
              className={`min-h-[50px] px-2.5 py-2 rounded-xl border text-left transition flex flex-col justify-center ${
                activeRegion === 'eu'
                  ? 'bg-sky-500/15 border-sky-400 text-white shadow-sm'
                  : 'bg-[#0c101b] border-slate-800 text-slate-400 hover:border-slate-700 hover:text-slate-200'
              } disabled:opacity-45`}
            >
              <span className="text-xs font-extrabold leading-tight flex items-center gap-1">
                <Globe2 className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                <span>EU / USA</span>
              </span>
              <span className="text-[10px] text-slate-400 leading-tight mt-0.5">
                {en ? 'Global / English' : 'Европа и США'}
              </span>
            </button>
          </div>
        </div>
      )}

      <p className="text-[12px] text-slate-300 leading-snug text-center">
        {en
          ? 'Choose an account to start — progress, clan, P2P, and leaderboard sync automatically:'
          : 'Выбери способ входа — твой прогресс, клан, P2P и лидерборд будут на выбранном сервере:'}
      </p>

      {tgPending ? (
        <div className="rounded-2xl bg-sky-950/45 border border-sky-400/45 p-3.5 space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-bold text-sky-200">
            <Send className="w-4 h-4 text-sky-400 shrink-0" />
            <span>{en ? 'Confirm in Telegram' : 'Подтверди вход в Telegram'}</span>
          </div>
          <p className="text-[11px] text-slate-300 leading-snug">
            {en
              ? 'Tap Start in the opened bot chat, then return here — sign-in will complete automatically.'
              : 'Открой бота в Telegram и нажми «Старт / Start». Как только нажмёшь, приложение войдёт автоматически.'}
          </p>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => void openExternalUrl(tgPending.botUrl)}
              className="min-h-[44px] px-3 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-extrabold text-xs flex items-center justify-center gap-1.5"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>{en ? 'Open Telegram' : 'Открыть Telegram'}</span>
            </button>
            <button
              type="button"
              onClick={() => void checkTelegramApproval(tgPending.code, true)}
              className="min-h-[44px] px-3 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/45 text-emerald-200 font-bold text-xs flex items-center justify-center gap-1.5"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>{en ? 'Check' : 'Проверить'}</span>
            </button>
          </div>
          {(() => {
            const tgAppUrl = buildTelegramAppDeepLink(tgPending.botUrl);
            return tgAppUrl ? (
              <a
                href={tgAppUrl}
                className="block w-full py-1.5 text-center text-[11px] font-semibold text-sky-300 hover:text-sky-200 underline underline-offset-2"
              >
                {en ? 'Open directly in Telegram app' : 'Не открылся? Запустить приложение Telegram напрямую'}
              </a>
            ) : null;
          })()}
          <button
            type="button"
            onClick={() => {
              setTgPending(null);
              setInfoMsg(null);
            }}
            className="w-full py-1.5 text-[11px] text-slate-400 hover:text-white"
          >
            {en ? 'Cancel Telegram login' : 'Отменить и выбрать другой способ'}
          </button>
        </div>
      ) : (
        <div className="space-y-2.5">
          <button
            type="button"
            disabled={Boolean(busy)}
            onClick={() => void handleGoogleLogin()}
            className="w-full min-h-[52px] px-3.5 rounded-xl bg-white hover:bg-slate-100 active:scale-[0.99] text-slate-900 font-bold text-xs flex items-center justify-between gap-3 shadow-md transition disabled:opacity-50"
          >
            <span className="flex items-center gap-2.5 text-left">
              <span className="w-8 h-8 rounded-lg bg-slate-100 flex items-center justify-center shrink-0">
                <GoogleLogo />
              </span>
              <span>
                <span className="block text-[13px] font-extrabold leading-tight">
                  {busy === 'google'
                    ? en
                      ? 'Opening Google...'
                      : 'Открываем Google...'
                    : en
                      ? 'Continue with Google'
                      : 'Войти через Google'}
                </span>
                <span className="block text-[10px] text-slate-600 font-normal">
                  {en ? 'Choose Google account · Cloud save' : 'Выбор аккаунта Google · Облачный сейв'}
                </span>
              </span>
            </span>
            {busy === 'google' ? <RefreshCw className="w-4 h-4 animate-spin shrink-0 text-slate-600" /> : null}
          </button>

          <button
            type="button"
            disabled={Boolean(busy)}
            onClick={() => void handleTelegramLogin()}
            className="w-full min-h-[52px] px-3.5 rounded-xl bg-[#229ED9] hover:bg-[#1e8ec4] active:scale-[0.99] text-white font-bold text-xs flex items-center justify-between gap-3 shadow-lg shadow-sky-950/40 transition disabled:opacity-50"
          >
            <span className="flex items-center gap-2.5 text-left">
              <span className="w-8 h-8 rounded-lg bg-white/15 flex items-center justify-center shrink-0">
                <Send className="w-4 h-4 text-white" />
              </span>
              <span>
                <span className="block text-[13px] font-extrabold leading-tight">
                  {busy === 'tg'
                    ? en
                      ? 'Connecting Telegram...'
                      : 'Открываем Telegram...'
                    : en
                      ? 'Continue with Telegram'
                      : 'Войти через Telegram'}
                </span>
                <span className="block text-[10px] text-sky-100/90 font-normal">
                  {en ? 'Syncs your Telegram Mini App account' : 'Подтянет твой профиль из Telegram-бота'}
                </span>
              </span>
            </span>
            {busy === 'tg' ? <RefreshCw className="w-4 h-4 animate-spin shrink-0" /> : null}
          </button>
        </div>
      )}

      {infoMsg && (
        <div className="rounded-xl bg-amber-950/45 border border-amber-500/45 px-3 py-2 text-[11px] font-medium text-amber-200 leading-snug">
          {infoMsg}
        </div>
      )}

      {errorMsg && (
        <div className="rounded-xl bg-rose-950/50 border border-rose-500/45 px-3 py-2 text-[11px] font-semibold text-rose-200 leading-snug">
          {errorMsg}
        </div>
      )}

      <div className="pt-1">
        <button
          type="button"
          onClick={() => {
            setEmailOpen((v) => !v);
            setErrorMsg(null);
          }}
          className="w-full min-h-[44px] px-3 rounded-xl bg-[#070a12] border border-slate-800 hover:border-slate-700 text-slate-300 text-xs font-semibold flex items-center justify-between"
        >
          <span className="flex items-center gap-2">
            <Mail className="w-3.5 h-3.5 text-emerald-400" />
            <span>{en ? 'Sign in with Email & Password' : 'Вход / Регистрация по почте и паролю'}</span>
          </span>
          {emailOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>
      </div>

      {emailOpen && (
        <form onSubmit={handleEmailSubmit} className="pt-1 space-y-2.5">
          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#070a12] border border-slate-800/90">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setErrorMsg(null);
              }}
              className={`min-h-[38px] rounded-lg text-xs font-bold transition ${
                mode === 'login' ? 'bg-emerald-500 text-slate-950' : 'text-slate-400 hover:text-white'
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
              className={`min-h-[38px] rounded-lg text-xs font-bold transition ${
                mode === 'register' ? 'bg-emerald-500 text-slate-950' : 'text-slate-400 hover:text-white'
              }`}
            >
              {en ? 'Register' : 'Регистрация'}
            </button>
          </div>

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
                  placeholder="player@gmail.com"
                  className="w-full min-h-[44px] pl-9 pr-3 rounded-xl bg-[#070a12] border border-slate-700/80 focus:border-emerald-400 outline-none text-xs text-white"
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
                    maxLength={24}
                    autoComplete="nickname"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder={en ? 'CryptoHobo' : 'CryptoHobo'}
                    className="w-full min-h-[44px] pl-9 pr-3 rounded-xl bg-[#070a12] border border-slate-700/80 focus:border-emerald-400 outline-none text-xs text-white"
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
                  className="w-full min-h-[44px] pl-9 pr-10 rounded-xl bg-[#070a12] border border-slate-700/80 focus:border-emerald-400 outline-none text-xs text-white"
                />
                <button
                  type="button"
                  onClick={() => setShowPass((v) => !v)}
                  className="absolute right-2 text-slate-400 hover:text-white p-2"
                  aria-label="Toggle password"
                >
                  {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </label>
          </div>

          <button
            type="submit"
            disabled={Boolean(busy)}
            className="w-full min-h-[44px] rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-xs transition disabled:opacity-50"
          >
            {busy === 'email'
              ? en
                ? 'Please wait...'
                : 'Подключаем...'
              : mode === 'login'
                ? en
                  ? 'Sign In'
                  : 'Войти по почте'
                : en
                  ? 'Create Account & Play'
                  : 'Создать аккаунт'}
          </button>
        </form>
      )}

      <button
        type="button"
        disabled={Boolean(busy)}
        onClick={onClose}
        className="w-full min-h-[40px] rounded-xl text-[11px] font-semibold text-slate-400 hover:text-slate-200 hover:bg-slate-800/40 transition"
      >
        {en ? 'Continue offline (local save)' : 'Продолжить без входа (офлайн)'}
      </button>
    </div>
  );

  if (isScreen) {
    return (
      <div className="min-h-screen w-full bg-[#070910] text-slate-100 flex flex-col justify-between px-4 py-5 sm:p-6">
        <div className="w-full max-w-md mx-auto flex items-center justify-between gap-3">
          <span className="text-sm font-extrabold tracking-tight text-white whitespace-nowrap">
            CryptoHobo
          </span>
          {onToggleLang && (
            <button
              type="button"
              onClick={onToggleLang}
              className="min-h-[40px] px-3 rounded-xl bg-[#0c101b] border border-slate-800 hover:border-slate-700 text-xs font-bold text-slate-200 flex items-center gap-1.5 transition"
            >
              <Languages className="w-3.5 h-3.5 text-sky-300" />
              <span>{lang.toUpperCase()}</span>
            </button>
          )}
        </div>

        <div className="w-full max-w-md mx-auto my-auto py-6 space-y-5">
          <div className="text-center space-y-3">
            <div className="w-20 h-20 mx-auto rounded-3xl bg-[#0c101b] border border-slate-700/80 shadow-xl overflow-hidden flex items-center justify-center">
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
            <div className="space-y-1">
              <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight text-balance">
                {en ? 'Sign in to CryptoHobo' : 'Вход в CryptoHobo'}
              </h1>
              <p className="text-xs text-slate-400">
                {en
                  ? 'From cardboard box to crypto whale'
                  : 'От картонной коробки до криптокита'}
              </p>
            </div>
          </div>

          <div className="rounded-3xl bg-[#0c101b] border border-slate-800 shadow-2xl overflow-hidden">
            {authBody}
          </div>
        </div>

        <div className="w-full max-w-md mx-auto text-center text-[11px] text-slate-500">
          {en
            ? 'Cloud save works across Android APK, Web, and Telegram'
            : 'Единый облачный аккаунт для Android APK, сайта и Telegram'}
        </div>
      </div>
    );
  }

  return (
    <div
      onClick={(e) => e.target === e.currentTarget && !busy && onClose()}
      className="fixed inset-0 z-[130] bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div className="w-full sm:max-w-sm max-h-[90vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-[#0c101b] border border-slate-700/90 shadow-2xl">
        <div className="px-4 py-3 bg-[#070a12] border-b border-slate-800 flex items-center justify-between gap-2 sticky top-0 z-10">
          <div className="font-bold text-sm text-white">
            {en ? 'Sign In to CryptoHobo' : 'Вход в CryptoHobo'}
          </div>
          <button
            type="button"
            disabled={Boolean(busy)}
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {authBody}
      </div>
    </div>
  );
};
