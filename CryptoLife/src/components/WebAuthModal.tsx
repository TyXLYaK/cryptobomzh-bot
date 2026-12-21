import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  Play,
  RefreshCw,
  Send,
  ShieldCheck,
  User,
  X,
} from 'lucide-react';
import {
  buildGoogleOAuthUrl,
  checkGoogleOAuthStatus,
  loginWebAccount,
  pollTelegramLinkAuth,
  registerWebAccount,
  sendWebRegisterCode,
  startTelegramLinkAuth,
} from '../utils/api/authApi';
import {
  getSelectedServerRegion,
  isBackendConfigured,
  isEuServerConfigured,
  isRuServerConfigured,
  setSelectedServerRegion,
  type ServerRegion,
} from '../utils/api/transport';
import { APK_OAUTH_REDIRECT_URL, isNativeApp, openExternalUrl, openOAuthUrl } from '../utils/appUpdate';
import { isGooglePlayBuild } from '../utils/ads';
import { validateNicknameClient } from './AccountDialogs';
import heroPortraitImg from '../assets/images/alex_boss_portrait_1796470929186.webp';

const LAST_IDENTIFIER_HINT_KEY = 'cryptobomzh_last_email_v1';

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
  onOpenPrivacy?: () => void;
  onSuccess: (mode: 'login' | 'register') => Promise<void> | void;
  onClose: () => void;
}

function translateWebAuthError(
  code: string | undefined,
  lang: 'ru' | 'en',
  retryAfterSec?: number
): string {
  const en = lang === 'en';
  switch (code) {
    case 'invalid_email':
      return en ? 'Enter a valid email address.' : 'Введи корректный адрес почты.';
    case 'weak_password':
      return en ? 'Password must be at least 8 characters.' : 'Пароль должен быть от 8 символов.';
    case 'email_taken':
      return en
        ? 'This email is already registered. Sign in instead.'
        : 'Эта почта уже зарегистрирована. Войди в существующий аккаунт.';
    case 'nickname_taken':
      return en
        ? 'This login is already taken. Choose another one.'
        : 'Этот логин уже занят. Придумай другой.';
    case 'nickname_too_short':
      return en ? 'Login must be at least 3 characters.' : 'Логин должен быть от 3 символов.';
    case 'nickname_too_long':
      return en ? 'Login can be at most 24 characters.' : 'Логин не длиннее 24 символов.';
    case 'nickname_invalid_chars':
      return en
        ? 'Login: letters, numbers, spaces, _, -, .'
        : 'В логине разрешены буквы, цифры, пробел и _ - .';
    case 'nickname_reserved':
      return en ? 'This login is reserved.' : 'Этот логин зарезервирован.';
    case 'code_required':
      return en
        ? 'Request a verification code to your email first.'
        : 'Сначала нажми «Получить код» на свою почту.';
    case 'invalid_code':
      return en
        ? 'Incorrect 6-digit verification code.'
        : 'Неверный 6-значный код подтверждения.';
    case 'code_expired':
      return en
        ? 'Verification code expired. Request a new one.'
        : 'Срок действия кода истёк. Запроси новый код.';
    case 'code_cooldown':
      return en
        ? `Please wait ${retryAfterSec ?? 60}s before requesting another code.`
        : `Повторная отправка кода доступна через ${retryAfterSec ?? 60}с.`;
    case 'too_many_code_attempts':
      return en
        ? 'Too many wrong code attempts. Request a new code.'
        : 'Слишком много неверных кодов. Запроси новый код.';
    case 'email_service_not_configured':
      return en
        ? 'Email verification is temporarily unavailable on this server.'
        : 'Отправка кодов на почту временно недоступна на сервере.';
    case 'email_send_failed':
      return en
        ? 'Failed to send email. Check the address and try again.'
        : 'Не удалось отправить письмо. Проверь адрес почты и попробуй снова.';
    case 'invalid_credentials':
      return en ? 'Incorrect email/login or password.' : 'Неверная почта/логин или пароль.';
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
    case 'eu_server_misrouted':
      return en
        ? 'Europe server endpoint is misrouted to CIS/Russia. Check VITE_EU_SERVER_URL.'
        : 'Адрес сервера Европа сейчас ведёт на СНГ/Россия. Проверьте VITE_EU_SERVER_URL.';
    case 'ru_server_misrouted':
      return en
        ? 'CIS/Russia server endpoint is misrouted. Check VITE_RU_SERVER_URL.'
        : 'Адрес сервера СНГ/Россия настроен неверно. Проверьте VITE_RU_SERVER_URL.';
    case 'network_error':
      return en ? 'Cannot reach server. Check connection.' : 'Нет связи с сервером. Проверь интернет.';
    default:
      return en ? 'Could not complete sign-in. Try again.' : 'Не удалось выполнить вход. Попробуй снова.';
  }
}

const GoogleGlyph: React.FC = () => (
  <svg viewBox="0 0 24 24" className="w-[18px] h-[18px] shrink-0" aria-hidden="true">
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
  <svg viewBox="0 0 24 24" className="w-[18px] h-[18px] shrink-0" aria-hidden="true">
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
  onOpenPrivacy,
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
  const [loginIdentifier, setLoginIdentifier] = useState('');
  const [registerEmail, setRegisterEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [emailCode, setEmailCode] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [codeCooldownSec, setCodeCooldownSec] = useState(0);
  const [codeSentEmail, setCodeSentEmail] = useState<string | null>(null);
  const [sendingCode, setSendingCode] = useState(false);

  const [busy, setBusy] = useState<'email' | 'google' | 'tg' | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [tgPending, setTgPending] = useState<{ code: string; botUrl: string } | null>(null);
  const pollingRef = useRef(false);

  const handleSelectRegion = (next: ServerRegion) => {
    if (next === activeRegion || busy || sendingCode) return;
    setErrorMsg(null);
    setInfoMsg(null);
    setTgPending(null);
    setCodeSentEmail(null);
    setCodeCooldownSec(0);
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
      setSendingCode(false);
      return;
    }
    setMode(defaultMode);
    setErrorMsg(null);
    setInfoMsg(null);
    setPassword('');
    setEmailCode('');
    setTgPending(null);
    try {
      const savedHint = localStorage.getItem(LAST_IDENTIFIER_HINT_KEY) || '';
      if (savedHint) {
        setLoginIdentifier(savedHint);
        if (savedHint.includes('@')) {
          setRegisterEmail(savedHint);
        }
      }
    } catch {
      // ignore
    }
  }, [open, defaultMode, activeRegion]);

  useEffect(() => {
    if (codeCooldownSec <= 0) return;
    const timer = window.setInterval(() => {
      setCodeCooldownSec((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [codeCooldownSec]);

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

  const handleSwitchMode = (nextMode: 'login' | 'register') => {
    if (nextMode === mode || busy || sendingCode) return;
    setMode(nextMode);
    setErrorMsg(null);
    setInfoMsg(null);
    setShowPassword(false);
  };

  const handleSendEmailCode = async () => {
    if (busy || sendingCode || codeCooldownSec > 0) return;
    setErrorMsg(null);
    setInfoMsg(null);
    if (isNativeApp() && !isBackendConfigured()) {
      setErrorMsg(translateWebAuthError('server_not_configured', lang));
      return;
    }
    const cleanEmail = registerEmail.trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail)) {
      setErrorMsg(translateWebAuthError('invalid_email', lang));
      return;
    }

    setSendingCode(true);
    try {
      const res = await sendWebRegisterCode({ email: cleanEmail, lang });
      if (!res.ok) {
        if (res.retryAfterSec && res.retryAfterSec > 0) {
          setCodeCooldownSec(res.retryAfterSec);
        }
        setErrorMsg(translateWebAuthError(res.error, lang, res.retryAfterSec));
        return;
      }
      setCodeSentEmail(cleanEmail);
      setCodeCooldownSec(res.cooldownSec ?? 60);
      if (res.devCode) {
        setEmailCode(res.devCode);
        setInfoMsg(
          en
            ? `Dev mode code: ${res.devCode}`
            : `Режим разработки — код: ${res.devCode}`
        );
      } else {
        setInfoMsg(
          en
            ? 'Code sent! Check your Inbox (and Spam folder).'
            : 'Код отправлен на почту! Проверь «Входящие» и «Спам».'
        );
      }
    } finally {
      setSendingCode(false);
    }
  };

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

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || sendingCode) return;
    setErrorMsg(null);
    setInfoMsg(null);
    if (isNativeApp() && !isBackendConfigured()) {
      setErrorMsg(translateWebAuthError('server_not_configured', lang));
      return;
    }

    if (mode === 'login') {
      const cleanIdent = loginIdentifier.trim();
      if (cleanIdent.length < 3 || !password) {
        setErrorMsg(translateWebAuthError('invalid_credentials', lang));
        return;
      }
      setBusy('email');
      try {
        const res = await loginWebAccount({
          identifier: cleanIdent,
          password,
        });
        if (!res.ok) {
          setErrorMsg(translateWebAuthError(res.error, lang));
          return;
        }
        try {
          localStorage.setItem(LAST_IDENTIFIER_HINT_KEY, cleanIdent);
        } catch {
          // ignore
        }
        await onSuccess('login');
        if (!isScreen) onClose();
      } finally {
        setBusy(null);
      }
      return;
    }

    // Registration validation
    const cleanEmail = registerEmail.trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail)) {
      setErrorMsg(translateWebAuthError('invalid_email', lang));
      return;
    }
    const nickCheck = validateNicknameClient(displayName, '');
    if (!nickCheck.ok) {
      setErrorMsg(translateWebAuthError(nickCheck.error, lang));
      return;
    }
    if (password.length < 8) {
      setErrorMsg(translateWebAuthError('weak_password', lang));
      return;
    }
    const cleanCode = emailCode.replace(/\D/g, '').slice(0, 6);
    if (!/^\d{6}$/.test(cleanCode)) {
      setErrorMsg(
        codeSentEmail === cleanEmail
          ? translateWebAuthError('invalid_code', lang)
          : translateWebAuthError('code_required', lang)
      );
      return;
    }

    setBusy('email');
    try {
      const res = await registerWebAccount({
        email: cleanEmail,
        password,
        code: cleanCode,
        displayName: displayName.trim(),
        startParam,
      });
      if (!res.ok) {
        setErrorMsg(translateWebAuthError(res.error, lang));
        return;
      }
      try {
        localStorage.setItem(LAST_IDENTIFIER_HINT_KEY, cleanEmail);
      } catch {
        // ignore
      }
      await onSuccess('register');
      if (!isScreen) onClose();
    } finally {
      setBusy(null);
    }
  };

  const anyBusy = busy !== null || Boolean(externalBusyMessage);
  const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(registerEmail.trim());
  const canSendCode = !anyBusy && !sendingCode && codeCooldownSec === 0 && emailValid;
  const codeReadyForCurrentEmail =
    Boolean(codeSentEmail) && codeSentEmail === registerEmail.trim().toLowerCase();

  return (
    <div
      onClick={(e) => {
        if (!isScreen && e.target === e.currentTarget && !anyBusy) onClose();
      }}
      className={
        isScreen
          ? 'min-h-[100dvh] w-full bg-[#070910] bg-[radial-gradient(ellipse_at_top,rgba(16,185,129,0.12),transparent_55%),radial-gradient(ellipse_at_bottom_right,rgba(14,165,233,0.08),transparent_50%)] text-slate-100 safe-pt safe-pb-compact flex items-center justify-center px-3.5 py-4 sm:p-6 overflow-y-auto'
          : 'fixed inset-0 z-[125] bg-black/80 sm:backdrop-blur-sm safe-pt flex items-center justify-center px-3.5 py-4 overflow-y-auto'
      }
    >
      <div className="w-full max-w-[404px] rounded-[22px] bg-[#0d121f] border border-slate-800/90 shadow-[0_24px_60px_rgba(0,0,0,0.65)] overflow-hidden my-auto">
        {/* Compact Hero Brand Bar */}
        <div className="px-4 pt-4 pb-3.5 bg-gradient-to-b from-slate-900/80 to-transparent border-b border-slate-800/75 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="relative w-11 h-11 rounded-2xl overflow-hidden border border-emerald-400/40 bg-slate-900 shadow-md shadow-emerald-950/50 shrink-0">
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
            <div className="min-w-0">
              <h1 className="text-[16px] font-black text-white tracking-tight leading-tight truncate">
                CryptoHobo
              </h1>
              <p className="text-[11.5px] text-slate-400 leading-snug truncate mt-0.5">
                {en
                  ? 'Cloud save, clans, P2P & leagues'
                  : 'Облако, кланы, P2P и рейтинги'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {onToggleLang && (
              <button
                type="button"
                onClick={onToggleLang}
                aria-label={en ? 'Switch language' : 'Сменить язык'}
                className="min-h-[38px] px-2.5 rounded-xl bg-slate-900/90 border border-slate-800 text-[11px] font-bold text-slate-200 hover:text-white hover:border-slate-700 transition flex items-center gap-1.5 whitespace-nowrap"
              >
                <Globe className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                <span>{lang.toUpperCase()}</span>
              </button>
            )}
            {!isScreen && (
              <button
                type="button"
                disabled={anyBusy}
                onClick={onClose}
                aria-label={en ? 'Close' : 'Закрыть'}
                className="w-[38px] h-[38px] rounded-xl bg-slate-900/90 border border-slate-800 text-slate-400 hover:text-white hover:border-slate-700 transition flex items-center justify-center shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        <div className="p-4 space-y-3">
          {/* Server Region Selector (only when both regional servers are available) */}
          {bothServers && (
            <div className="space-y-1">
              <div className="flex items-center justify-between px-0.5 text-[11px] text-slate-400">
                <span className="font-semibold text-slate-300">
                  {en ? 'Game server' : 'Сервер игры'}
                </span>
                <span>{en ? 'Separate saves' : 'Разные аккаунты'}</span>
              </div>
              <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-950 border border-slate-800/90">
                <button
                  type="button"
                  disabled={anyBusy || sendingCode}
                  onClick={() => handleSelectRegion('ru')}
                  className={`min-h-[38px] px-2 rounded-lg text-[11.5px] font-extrabold transition flex items-center justify-center gap-1.5 whitespace-nowrap ${
                    activeRegion === 'ru'
                      ? 'bg-emerald-500 text-slate-950 shadow-sm'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <span aria-hidden="true">🇷🇺</span>
                  <span>{en ? 'CIS / Russia' : 'СНГ/Россия'}</span>
                </button>
                <button
                  type="button"
                  disabled={anyBusy || sendingCode}
                  onClick={() => handleSelectRegion('eu')}
                  className={`min-h-[38px] px-2 rounded-lg text-[11.5px] font-extrabold transition flex items-center justify-center gap-1.5 whitespace-nowrap ${
                    activeRegion === 'eu'
                      ? 'bg-sky-500 text-slate-950 shadow-sm'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <span aria-hidden="true">🌍</span>
                  <span>{en ? 'EU / USA' : 'Европа / США'}</span>
                </button>
              </div>
            </div>
          )}

          {/* Mode Switcher: Вход / Регистрация */}
          <div
            role="tablist"
            aria-label={en ? 'Authentication mode' : 'Режим авторизации'}
            className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-950 border border-slate-800"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'login'}
              disabled={anyBusy || sendingCode}
              onClick={() => handleSwitchMode('login')}
              className={`min-h-[38px] rounded-lg text-xs font-extrabold transition whitespace-nowrap ${
                mode === 'login'
                  ? 'bg-slate-800 text-white shadow-sm border border-slate-700/80'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {en ? 'Sign In' : 'Вход'}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'register'}
              disabled={anyBusy || sendingCode}
              onClick={() => handleSwitchMode('register')}
              className={`min-h-[38px] rounded-lg text-xs font-extrabold transition whitespace-nowrap ${
                mode === 'register'
                  ? 'bg-slate-800 text-white shadow-sm border border-slate-700/80'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {en ? 'Register' : 'Регистрация'}
            </button>
          </div>

          {externalBusyMessage && (
            <div className="px-3 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/35 text-xs font-semibold text-emerald-200 flex items-center gap-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
              <span>{externalBusyMessage}</span>
            </div>
          )}

          {/* Compact Email/Password Form */}
          <form onSubmit={handleFormSubmit} className="space-y-2.5">
            {mode === 'login' ? (
              <>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    required
                    autoComplete="username"
                    value={loginIdentifier}
                    onChange={(e) => {
                      setLoginIdentifier(e.target.value);
                      if (errorMsg) setErrorMsg(null);
                    }}
                    placeholder={en ? 'Email or login' : 'Почта или логин'}
                    className="w-full h-11 pl-9 pr-3 rounded-xl bg-slate-950/90 border border-slate-800 text-[14px] text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500/75 transition"
                  />
                </div>

                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    maxLength={128}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (errorMsg) setErrorMsg(null);
                    }}
                    placeholder={en ? 'Password' : 'Пароль'}
                    className="w-full h-11 pl-9 pr-11 rounded-xl bg-slate-950/90 border border-slate-800 text-[14px] text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500/75 transition"
                  />
                  <button
                    type="button"
                    tabIndex={-1}
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? (en ? 'Hide password' : 'Скрыть пароль') : (en ? 'Show password' : 'Показать пароль')}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 w-9 h-9 flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-200 transition"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </>
            ) : (
              <>
                {/* Register Step 1: Email + Send Code inline */}
                <div className="flex items-stretch gap-1.5">
                  <div className="relative flex-1 min-w-0">
                    <Mail className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="email"
                      required
                      autoComplete="email"
                      value={registerEmail}
                      onChange={(e) => {
                        setRegisterEmail(e.target.value);
                        if (errorMsg) setErrorMsg(null);
                      }}
                      placeholder={en ? 'Email' : 'Почта (email)'}
                      className="w-full h-11 pl-9 pr-2.5 rounded-xl bg-slate-950/90 border border-slate-800 text-[14px] text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500/75 transition"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={!canSendCode}
                    onClick={() => void handleSendEmailCode()}
                    className={`h-11 px-3 rounded-xl text-[11.5px] font-extrabold shrink-0 whitespace-nowrap transition flex items-center justify-center gap-1.5 border ${
                      codeCooldownSec > 0
                        ? 'bg-slate-900 border-slate-800 text-slate-400 cursor-not-allowed'
                        : canSendCode
                          ? 'bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-500/45 text-emerald-200 active:scale-[0.98]'
                          : 'bg-slate-900/70 border-slate-800/80 text-slate-500 cursor-not-allowed'
                    }`}
                  >
                    {sendingCode ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : codeCooldownSec > 0 ? (
                      <span className="font-mono-num">{codeCooldownSec}{en ? 's' : 'с'}</span>
                    ) : (
                      <>
                        <Send className="w-3.5 h-3.5 shrink-0" />
                        <span>{en ? 'Code' : 'Код'}</span>
                      </>
                    )}
                  </button>
                </div>

                {/* Register Step 2: 6-digit OTP code right beneath Email for clear logical flow */}
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    required
                    maxLength={6}
                    value={emailCode}
                    onChange={(e) => {
                      const digits = e.target.value.replace(/\D/g, '').slice(0, 6);
                      setEmailCode(digits);
                      if (errorMsg) setErrorMsg(null);
                    }}
                    placeholder={
                      codeReadyForCurrentEmail
                        ? en
                          ? 'Enter 6-digit code from email'
                          : 'Введи 6 цифр из письма'
                        : en
                          ? '6-digit code (tap "Code" above)'
                          : 'Код из письма (нажми «Код» выше)'
                    }
                    className={`w-full h-11 pl-9 pr-3 rounded-xl bg-slate-950/90 border text-[14px] font-mono-num tracking-[0.22em] font-bold text-white placeholder:font-sans placeholder:tracking-normal placeholder:font-normal placeholder:text-[13px] placeholder-slate-500 focus:outline-none transition ${
                      codeReadyForCurrentEmail
                        ? 'border-emerald-500/60 focus:border-emerald-400'
                        : 'border-slate-800 focus:border-emerald-500/75'
                    }`}
                  />
                </div>

                {/* Register Step 3: Nickname & Password */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div className="relative">
                    <User className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      required
                      minLength={3}
                      maxLength={24}
                      autoComplete="username"
                      value={displayName}
                      onChange={(e) => {
                        setDisplayName(e.target.value);
                        if (errorMsg) setErrorMsg(null);
                      }}
                      placeholder={en ? 'Nickname (3–24)' : 'Ник (3–24 симв.)'}
                      className="w-full h-11 pl-9 pr-3 rounded-xl bg-slate-950/90 border border-slate-800 text-[14px] text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500/75 transition"
                    />
                  </div>

                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={8}
                      maxLength={128}
                      autoComplete="new-password"
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        if (errorMsg) setErrorMsg(null);
                      }}
                      placeholder={en ? 'Password (8+)' : 'Пароль (от 8)'}
                      className="w-full h-11 pl-9 pr-10 rounded-xl bg-slate-950/90 border border-slate-800 text-[14px] text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500/75 transition"
                    />
                    <button
                      type="button"
                      tabIndex={-1}
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? (en ? 'Hide password' : 'Скрыть пароль') : (en ? 'Show password' : 'Показать пароль')}
                      className="absolute right-1 top-1/2 -translate-y-1/2 w-9 h-9 flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-200 transition"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              </>
            )}

            {errorMsg && (
              <div
                role="alert"
                className="px-3 py-2 rounded-xl bg-rose-500/12 border border-rose-500/40 text-[11.5px] font-semibold text-rose-200 leading-snug"
              >
                {errorMsg}
              </div>
            )}

            {infoMsg && (
              <div className="px-3 py-2 rounded-xl bg-sky-500/12 border border-sky-500/40 text-[11.5px] font-semibold text-sky-200 leading-snug">
                {infoMsg}
              </div>
            )}

            <button
              type="submit"
              disabled={anyBusy || sendingCode}
              className="w-full min-h-[44px] rounded-xl bg-emerald-500 hover:bg-emerald-400 active:scale-[0.99] disabled:opacity-60 text-slate-950 font-black text-[13px] transition flex items-center justify-center gap-1.5 shadow-sm shadow-emerald-500/20 whitespace-nowrap"
            >
              {busy === 'email' && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>
                {mode === 'login'
                  ? en
                    ? 'Sign In'
                    : 'Войти в аккаунт'
                  : en
                    ? 'Create Account'
                    : 'Создать аккаунт'}
              </span>
            </button>
          </form>

          {/* Horizontal Divider + 1-Tap Social Login Row */}
          <div className="flex items-center gap-2.5 pt-0.5">
            <div className="h-px flex-1 bg-slate-800/90" />
            <span className="text-[11px] font-semibold text-slate-400 shrink-0 whitespace-nowrap">
              {en ? 'Or continue with' : 'Или войти через'}
            </span>
            <div className="h-px flex-1 bg-slate-800/90" />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={anyBusy || sendingCode}
              onClick={() => void handleGoogleLogin()}
              aria-label="Google"
              className="min-h-[44px] px-3 rounded-xl bg-white hover:bg-slate-100 active:scale-[0.99] disabled:opacity-60 text-slate-900 font-extrabold text-xs transition flex items-center justify-center gap-2 shadow-sm whitespace-nowrap"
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
              disabled={anyBusy || sendingCode}
              onClick={() => void handleTelegramLogin()}
              aria-label="Telegram"
              className="min-h-[44px] px-3 rounded-xl bg-[#0e263c] hover:bg-[#133250] active:scale-[0.99] disabled:opacity-60 border border-sky-400/35 text-sky-100 font-extrabold text-xs transition flex items-center justify-center gap-2 whitespace-nowrap"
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
                  className="min-h-[36px] rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/40 text-sky-100 text-[11px] font-bold flex items-center justify-center gap-1 whitespace-nowrap"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{en ? 'Open Bot' : 'Открыть бота'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void checkTelegramApproval(tgPending.code, true)}
                  className="min-h-[36px] rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-[11px] font-bold flex items-center justify-center gap-1 whitespace-nowrap"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>{en ? 'Check' : 'Проверить'}</span>
                </button>
              </div>
            </div>
          )}

          {/* Guest Play CTA at the bottom of the startup screen */}
          {isScreen && (
            <button
              type="button"
              disabled={anyBusy || sendingCode}
              onClick={onClose}
              className="w-full min-h-[46px] px-3.5 py-2 rounded-xl bg-slate-900/90 hover:bg-slate-800/95 active:scale-[0.99] disabled:opacity-60 border border-slate-700/85 hover:border-emerald-400/45 text-slate-100 transition flex items-center justify-center gap-2.5 text-left"
            >
              <span className="w-7 h-7 rounded-lg bg-emerald-500/18 border border-emerald-400/35 text-emerald-300 flex items-center justify-center shrink-0">
                <Play className="w-3.5 h-3.5 fill-emerald-300 ml-0.5" />
              </span>
              <span className="min-w-0">
                <span className="block text-[12.5px] font-extrabold text-white leading-tight truncate">
                  {en ? 'Play Now as Guest' : 'Играть без регистрации'}
                </span>
                <span className="block text-[10.5px] text-slate-400 leading-tight truncate mt-0.5">
                  {en
                    ? 'Saves locally | Link account anytime'
                    : 'Офлайн-сейв | Аккаунт можно привязать позже'}
                </span>
              </span>
            </button>
          )}

          {/* Compact Trust & Privacy Footer */}
          <div className="pt-2 border-t border-slate-800/75 text-center space-y-1">
            <div className="flex items-center justify-center gap-1.5 text-[10.5px] text-slate-400 leading-snug">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400/80 shrink-0" />
              <span>
                {en
                  ? 'Virtual simulator — no real money or crypto'
                  : 'Виртуальный симулятор — без реальных денег'}
              </span>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-[10.5px]">
              {!isGooglePlayBuild() && (
                <>
                  <a
                    href="/offer.html"
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(e) => {
                      e.preventDefault();
                      void openExternalUrl('/offer.html');
                    }}
                    className="font-bold text-sky-400 hover:text-sky-300 underline underline-offset-2 transition"
                  >
                    {en ? 'Offer & Prices' : 'Оферта и цены'}
                  </a>
                  <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
                </>
              )}
              <button
                type="button"
                onClick={() => {
                  if (onOpenPrivacy) onOpenPrivacy();
                  else void openExternalUrl('/privacy.html');
                }}
                className="font-bold text-sky-400 hover:text-sky-300 underline underline-offset-2 transition"
              >
                {en ? 'Privacy & Terms' : 'Конфиденциальность и правила'}
              </button>
              {!isGooglePlayBuild() && (
                <>
                  <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
                  <a
                    href="mailto:support@cryptohobo.ru"
                    className="font-semibold text-slate-300 hover:text-white underline underline-offset-2 transition"
                  >
                    support@cryptohobo.ru
                  </a>
                </>
              )}
              {!isScreen && (
                <>
                  <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
                  <button
                    type="button"
                    disabled={anyBusy || sendingCode}
                    onClick={onClose}
                    className="font-semibold text-slate-400 hover:text-slate-200 transition"
                  >
                    {en ? 'Later' : 'Позже'}
                  </button>
                </>
              )}
            </div>
            {!isGooglePlayBuild() && (
              <div className="text-[10.5px] text-slate-400/90 leading-snug">
                {en
                  ? 'Self-employed · Tax ID 668510480628 · Refund & delivery terms in Offer'
                  : 'Самозанятый · ИНН 668510480628 · Условия доставки и возврата в оферте'}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
