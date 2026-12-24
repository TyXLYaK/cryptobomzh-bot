import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Link2, Mail, RefreshCw, Send, Unlink } from 'lucide-react';
import {
  confirmEmailAccountLink,
  fetchAccountLinks,
  pollGoogleAccountLink,
  pollTelegramAccountLink,
  sendEmailLinkCode,
  startGoogleAccountLink,
  startTelegramAccountLink,
  unlinkAccountProvider,
  type AccountLinkProvider,
  type AccountLinksSummary,
} from '../../utils/api/authApi';
import { openExternalUrl } from '../../utils/appUpdate';

interface AccountLinksCardProps {
  en: boolean;
  lang: 'ru' | 'en';
  hasOnlineSession?: boolean;
}

function translateLinkError(code: string | undefined, en: boolean): string {
  switch (code) {
    case 'already_linked':
    case 'provider_already_linked':
      return en ? 'This method is already linked.' : 'Этот способ уже привязан.';
    case 'google_already_linked':
      return en
        ? 'This Google account is already linked to another player.'
        : 'Этот Google уже привязан к другому аккаунту.';
    case 'email_already_used':
    case 'email_taken':
      return en
        ? 'This email is already used by another account.'
        : 'Эта почта уже занята другим аккаунтом.';
    case 'telegram_already_linked':
      return en
        ? 'This Telegram account is already linked to another player.'
        : 'Этот Telegram уже привязан к другому аккаунту.';
    case 'telegram_has_progress':
      return en
        ? 'This Telegram account already has saved progress. Contact support to resolve.'
        : 'У этого Telegram уже есть игровой прогресс. Обратись в поддержку.';
    case 'telegram_account_banned':
      return en ? 'This Telegram account is banned.' : 'Этот Telegram-аккаунт заблокирован.';
    case 'google_not_configured':
      return en ? 'Google sign-in is unavailable on this server.' : 'Вход через Google временно недоступен на этом сервере.';
    case 'bot_username_unavailable':
      return en ? 'Telegram bot is unavailable right now.' : 'Telegram-бот сейчас недоступен.';
    case 'invalid_email':
      return en ? 'Enter a valid email address.' : 'Введи корректный email.';
    case 'weak_password':
      return en ? 'Password must be at least 6 characters.' : 'Пароль должен быть не короче 6 символов.';
    case 'invalid_code':
      return en ? 'Wrong verification code.' : 'Неверный код подтверждения.';
    case 'code_expired':
      return en ? 'Code expired. Request a new one.' : 'Срок кода истёк. Запроси новый.';
    case 'code_cooldown':
      return en ? 'Wait a moment before requesting another code.' : 'Подожди немного перед повторной отправкой кода.';
    case 'too_many_attempts':
      return en ? 'Too many attempts. Try again later.' : 'Слишком много попыток. Попробуй позже.';
    case 'email_service_not_configured':
      return en ? 'Email delivery is unavailable right now.' : 'Отправка писем сейчас недоступна.';
    case 'last_login_method':
      return en ? 'You cannot unlink your only login method.' : 'Нельзя отвязать единственный способ входа.';
    case 'cannot_unlink_primary':
      return en ? 'Primary login anchor cannot be unlinked.' : 'Основной способ входа нельзя отвязать.';
    default:
      return en ? 'Operation failed. Try again.' : 'Не удалось выполнить действие. Попробуй снова.';
  }
}

export const AccountLinksCard: React.FC<AccountLinksCardProps> = ({
  en,
  lang,
  hasOnlineSession,
}) => {
  const [summary, setSummary] = useState<AccountLinksSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [busyProvider, setBusyProvider] = useState<AccountLinkProvider | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [confirmUnlink, setConfirmUnlink] = useState<AccountLinkProvider | null>(null);

  const [pendingPoll, setPendingPoll] = useState<{
    provider: 'google' | 'telegram';
    code: string;
  } | null>(null);
  const pollTimerRef = useRef<number | null>(null);

  const [emailFormOpen, setEmailFormOpen] = useState(false);
  const [emailVal, setEmailVal] = useState('');
  const [codeVal, setCodeVal] = useState('');
  const [passwordVal, setPasswordVal] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [emailBusy, setEmailBusy] = useState(false);

  const loadLinks = useCallback(async () => {
    if (!hasOnlineSession) return;
    setLoading(true);
    try {
      const res = await fetchAccountLinks();
      if (res.ok && res.data) {
        setSummary(res.data);
      }
    } finally {
      setLoading(false);
    }
  }, [hasOnlineSession]);

  useEffect(() => {
    if (hasOnlineSession) {
      void loadLinks();
    } else {
      setSummary(null);
    }
  }, [hasOnlineSession, loadLinks]);

  useEffect(() => {
    if (!pendingPoll) {
      if (pollTimerRef.current !== null) {
        window.clearInterval(pollTimerRef.current);
        pollTimerRef.current = null;
      }
      return;
    }
    let cancelled = false;
    const tick = async () => {
      const res =
        pendingPoll.provider === 'google'
          ? await pollGoogleAccountLink(pendingPoll.code)
          : await pollTelegramAccountLink(pendingPoll.code);
      if (cancelled) return;
      if (res.status === 'pending') return;
      setPendingPoll(null);
      setBusyProvider(null);
      if (res.status === 'linked' && res.data) {
        setSummary(res.data);
        setErrorMsg(null);
        setSuccessMsg(
          pendingPoll.provider === 'google'
            ? en
              ? 'Google linked!'
              : 'Google привязан!'
            : en
              ? 'Telegram linked!'
              : 'Telegram привязан!'
        );
      } else if (res.status === 'conflict') {
        setErrorMsg(translateLinkError(res.error, en));
      } else if (res.status === 'expired') {
        setErrorMsg(
          en ? 'Link request expired. Try again.' : 'Срок ссылки истёк. Попробуй ещё раз.'
        );
      } else {
        setErrorMsg(translateLinkError(res.error, en));
      }
    };
    pollTimerRef.current = window.setInterval(() => {
      void tick();
    }, 2500);
    return () => {
      cancelled = true;
      if (pollTimerRef.current !== null) {
        window.clearInterval(pollTimerRef.current);
        pollTimerRef.current = null;
      }
    };
  }, [pendingPoll, en]);

  if (!hasOnlineSession) return null;

  const handleStartTelegram = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setConfirmUnlink(null);
    setBusyProvider('telegram');
    const res = await startTelegramAccountLink();
    if (!res.ok || !res.code || !res.botUrl) {
      setBusyProvider(null);
      setErrorMsg(translateLinkError(res.error, en));
      return;
    }
    setPendingPoll({ provider: 'telegram', code: res.code });
    void openExternalUrl(res.botUrl);
  };

  const handleStartGoogle = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setConfirmUnlink(null);
    setBusyProvider('google');
    const res = await startGoogleAccountLink();
    if (!res.ok || !res.code || !res.authUrl) {
      setBusyProvider(null);
      setErrorMsg(translateLinkError(res.error, en));
      return;
    }
    setPendingPoll({ provider: 'google', code: res.code });
    void openExternalUrl(res.authUrl);
  };

  const handleSendEmailCode = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setEmailBusy(true);
    try {
      const res = await sendEmailLinkCode(emailVal.trim(), lang);
      if (!res.ok) {
        setErrorMsg(translateLinkError(res.error, en));
        return;
      }
      setCodeSent(true);
      setSuccessMsg(
        res.devCode
          ? `DEV код: ${res.devCode}`
          : en
            ? 'Code sent to your email.'
            : 'Код отправлен на почту.'
      );
    } finally {
      setEmailBusy(false);
    }
  };

  const handleConfirmEmail = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setEmailBusy(true);
    try {
      const res = await confirmEmailAccountLink({
        email: emailVal.trim(),
        code: codeVal.trim(),
        password: passwordVal,
      });
      if (!res.ok || !res.data) {
        setErrorMsg(translateLinkError(res.error, en));
        return;
      }
      setSummary(res.data);
      setEmailFormOpen(false);
      setCodeSent(false);
      setCodeVal('');
      setPasswordVal('');
      setEmailVal('');
      setSuccessMsg(en ? 'Email linked!' : 'Почта привязана!');
    } finally {
      setEmailBusy(false);
    }
  };

  const handleUnlink = async (provider: AccountLinkProvider) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setBusyProvider(provider);
    try {
      const res = await unlinkAccountProvider(provider);
      setConfirmUnlink(null);
      if (!res.ok || !res.data) {
        setErrorMsg(translateLinkError(res.error, en));
        return;
      }
      setSummary(res.data);
      setSuccessMsg(en ? 'Method unlinked.' : 'Способ входа отвязан.');
    } finally {
      setBusyProvider(null);
    }
  };

  const rows: Array<{
    provider: AccountLinkProvider;
    title: string;
    icon: React.ReactNode;
    available: boolean;
  }> = [
    {
      provider: 'telegram',
      title: 'Telegram',
      icon: <Send className="w-3.5 h-3.5 text-sky-400 shrink-0" />,
      available: summary?.providers.telegram ?? false,
    },
    {
      provider: 'google',
      title: 'Google',
      icon: <Link2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />,
      available: summary?.providers.google ?? false,
    },
    {
      provider: 'email',
      title: 'Email',
      icon: <Mail className="w-3.5 h-3.5 text-amber-300 shrink-0" />,
      available: true,
    },
  ];

  return (
    <div className="rounded-xl bg-[#080b14] border border-slate-800/90 p-2.5 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-extrabold text-slate-200 flex items-center gap-1.5">
          <Link2 className="w-3.5 h-3.5 text-emerald-400" />
          <span>{en ? 'Linked Sign-In Methods' : 'Привязанные способы входа'}</span>
        </span>
        {loading && <RefreshCw className="w-3 h-3 text-slate-400 animate-spin" />}
      </div>

      <p className="text-[10.5px] text-slate-400 leading-snug">
        {en
          ? 'Link Telegram, Google or Email to open this same account on any device (same server).'
          : 'Привяжи Telegram, Google или почту, чтобы заходить в этот же аккаунт с любого устройства.'}
      </p>

      {errorMsg && (
        <div className="text-[11px] font-semibold text-rose-300 bg-rose-950/35 border border-rose-500/35 rounded-lg px-2.5 py-1.5">
          {errorMsg}
        </div>
      )}
      {successMsg && (
        <div className="text-[11px] font-semibold text-emerald-300 bg-emerald-950/35 border border-emerald-500/35 rounded-lg px-2.5 py-1.5 flex items-center gap-1.5">
          <Check className="w-3.5 h-3.5 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {pendingPoll && (
        <div className="rounded-lg bg-sky-950/35 border border-sky-500/35 px-2.5 py-2 flex items-center justify-between gap-2 text-[11px] text-sky-200">
          <span className="flex items-center gap-1.5 min-w-0">
            <RefreshCw className="w-3 h-3 animate-spin shrink-0" />
            <span className="truncate">
              {pendingPoll.provider === 'google'
                ? en
                  ? 'Confirm in browser...'
                  : 'Подтверди в браузере...'
                : en
                  ? 'Tap Start in Telegram bot...'
                  : 'Нажми Start в Telegram-боте...'}
            </span>
          </span>
          <button
            type="button"
            onClick={() => {
              setPendingPoll(null);
              setBusyProvider(null);
            }}
            className="text-[10px] font-bold text-slate-300 hover:text-white shrink-0"
          >
            {en ? 'Cancel' : 'Отмена'}
          </button>
        </div>
      )}

      <div className="divide-y divide-slate-800/80 rounded-lg border border-slate-800/80 bg-[#0d1322]">
        {rows.map((r) => {
          const info = summary?.methods[r.provider];
          const isLinked = Boolean(info?.linked);
          const isPrimary = Boolean(info?.isPrimary);
          const isBusy = busyProvider === r.provider;
          const isConfirming = confirmUnlink === r.provider;

          return (
            <div key={r.provider} className="px-2.5 py-2 flex items-center justify-between gap-2">
              <div className="min-w-0 flex items-center gap-2">
                {r.icon}
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-100 flex items-center gap-1.5">
                    <span>{r.title}</span>
                    {isPrimary && (
                      <span className="text-[10px] font-semibold text-slate-400">
                        · {en ? 'Primary' : 'Основной'}
                      </span>
                    )}
                  </div>
                  <div className="text-[10.5px] text-slate-400 truncate">
                    {isLinked
                      ? info?.label || (en ? 'Linked' : 'Привязан')
                      : en
                        ? 'Not linked'
                        : 'Не привязан'}
                  </div>
                </div>
              </div>

              <div className="shrink-0">
                {isLinked ? (
                  info?.canUnlink ? (
                    isConfirming ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setConfirmUnlink(null)}
                          className="h-7 px-2 rounded-md bg-slate-800 text-[10px] font-bold text-slate-300"
                        >
                          {en ? 'No' : 'Нет'}
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleUnlink(r.provider)}
                          className="h-7 px-2 rounded-md bg-rose-600 hover:bg-rose-500 text-[10px] font-extrabold text-white disabled:opacity-60"
                        >
                          {en ? 'Unlink' : 'Да'}
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => setConfirmUnlink(r.provider)}
                        className="h-7 px-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10.5px] font-bold text-slate-300 flex items-center gap-1"
                      >
                        <Unlink className="w-3 h-3" />
                        <span>{en ? 'Unlink' : 'Отвязать'}</span>
                      </button>
                    )
                  ) : (
                    <span className="text-[10.5px] font-semibold text-emerald-400">
                      {en ? 'Linked' : 'Привязан'}
                    </span>
                  )
                ) : (
                  <button
                    type="button"
                    disabled={Boolean(busyProvider) || !summary || (r.provider !== 'email' && !r.available)}
                    onClick={() => {
                      if (r.provider === 'telegram') void handleStartTelegram();
                      else if (r.provider === 'google') void handleStartGoogle();
                      else {
                        setErrorMsg(null);
                        setSuccessMsg(null);
                        setEmailFormOpen((v) => !v);
                      }
                    }}
                    className="h-7 px-2.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/40 text-[10.5px] font-extrabold text-emerald-200 disabled:opacity-45 transition"
                  >
                    {r.provider !== 'email' && !r.available
                      ? en
                        ? 'N/A'
                        : 'Недоступно'
                      : en
                        ? 'Link'
                        : 'Привязать'}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {emailFormOpen && !summary?.methods.email.linked && (
        <div className="rounded-lg bg-[#0d1322] border border-slate-800 p-2.5 space-y-2">
          <input
            type="email"
            value={emailVal}
            onChange={(e) => setEmailVal(e.target.value)}
            placeholder="name@example.com"
            className="w-full h-8 px-2.5 rounded-lg bg-[#080b14] border border-slate-700 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-400"
          />
          {!codeSent ? (
            <div className="flex items-center justify-end gap-1.5">
              <button
                type="button"
                onClick={() => setEmailFormOpen(false)}
                className="h-8 px-2.5 rounded-lg bg-slate-800 text-[11px] font-bold text-slate-300"
              >
                {en ? 'Cancel' : 'Отмена'}
              </button>
              <button
                type="button"
                disabled={emailBusy || !emailVal.trim()}
                onClick={() => void handleSendEmailCode()}
                className="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-[11px] font-extrabold text-white disabled:opacity-50"
              >
                {emailBusy ? '...' : en ? 'Send Code' : 'Отправить код'}
              </button>
            </div>
          ) : (
            <div className="space-y-1.5">
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={codeVal}
                onChange={(e) => setCodeVal(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder={en ? '6-digit code' : '6-значный код'}
                className="w-full h-8 px-2.5 rounded-lg bg-[#080b14] border border-slate-700 text-xs font-mono-num text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-400"
              />
              <input
                type="password"
                value={passwordVal}
                onChange={(e) => setPasswordVal(e.target.value)}
                placeholder={en ? 'Password (min 6 chars)' : 'Пароль (от 6 символов)'}
                className="w-full h-8 px-2.5 rounded-lg bg-[#080b14] border border-slate-700 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-400"
              />
              <div className="flex items-center justify-between gap-1.5 pt-0.5">
                <button
                  type="button"
                  disabled={emailBusy}
                  onClick={() => void handleSendEmailCode()}
                  className="text-[10.5px] font-bold text-slate-400 hover:text-slate-200"
                >
                  {en ? 'Resend' : 'Ещё раз'}
                </button>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setEmailFormOpen(false);
                      setCodeSent(false);
                    }}
                    className="h-8 px-2.5 rounded-lg bg-slate-800 text-[11px] font-bold text-slate-300"
                  >
                    {en ? 'Cancel' : 'Отмена'}
                  </button>
                  <button
                    type="button"
                    disabled={emailBusy || codeVal.length < 6 || passwordVal.length < 6}
                    onClick={() => void handleConfirmEmail()}
                    className="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-[11px] font-extrabold text-white disabled:opacity-50"
                  >
                    {emailBusy ? '...' : en ? 'Confirm' : 'Привязать'}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
