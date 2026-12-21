import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  LifeBuoy,
  Loader2,
  Send,
  X,
} from 'lucide-react';
import {
  getSupportCategoryDef,
  SUPPORT_CATEGORIES,
  SUPPORT_COOLDOWN_SEC,
  SUPPORT_MAX_LEN,
  SUPPORT_MIN_LEN,
  type SupportCategory,
  type SupportTicketRow,
  type SupportTicketStatus,
} from '../core/support';
import type { Coin, GameState } from '../types/game';
import { fetchMySupportTickets, submitSupportTicket } from '../utils/api/socialApi';
import { getNetWorth } from '../utils/gameEngine';
import { SwipeSheet } from './SwipeSheet';

interface SupportModalProps {
  open: boolean;
  state: GameState;
  coins: Coin[];
  sessionReady: boolean;
  onClose: () => void;
  onSubmitted?: () => void;
}

const STATUS_META: Record<
  SupportTicketStatus,
  { ru: string; en: string; textClass: string }
> = {
  new: { ru: 'Отправлено', en: 'Sent', textClass: 'text-amber-300' },
  in_progress: { ru: 'В работе', en: 'In Progress', textClass: 'text-sky-300' },
  resolved: { ru: 'Решено', en: 'Resolved', textClass: 'text-emerald-300' },
  closed: { ru: 'Закрыто', en: 'Closed', textClass: 'text-slate-400' },
};

function formatCooldown(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const mm = Math.floor(s / 60);
  const ss = s % 60;
  return `${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
}

export const SupportModal: React.FC<SupportModalProps> = ({
  open,
  state,
  coins,
  sessionReady,
  onClose,
  onSubmitted,
}) => {
  const isEn = state.lang === 'en';
  const [category, setCategory] = useState<SupportCategory>('bug');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [historyError, setHistoryError] = useState(false);
  const [tickets, setTickets] = useState<SupportTicketRow[]>([]);
  const [cooldownSec, setCooldownSec] = useState(0);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const dropdownRef = useRef<HTMLDivElement | null>(null);

  const netWorth = getNetWorth(state, coins);

  const loadHistory = async () => {
    if (!sessionReady) {
      setTickets([]);
      setHistoryError(false);
      return;
    }
    setLoadingHistory(true);
    setHistoryError(false);
    try {
      const res = await fetchMySupportTickets();
      if (!res) {
        setHistoryError(true);
        return;
      }
      setTickets(res.tickets);
      setCooldownSec(res.cooldownSecLeft);
    } finally {
      setLoadingHistory(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    setFeedback(null);
    setDropdownOpen(false);
    void loadHistory();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, sessionReady]);

  useEffect(() => {
    if (!open || cooldownSec <= 0) return;
    const timer = window.setInterval(() => {
      setCooldownSec((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [open, cooldownSec]);

  useEffect(() => {
    if (!dropdownOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [dropdownOpen]);

  if (!open) return null;

  const activeCat = getSupportCategoryDef(category);
  const trimmedLen = message.trim().length;
  const canSend =
    sessionReady &&
    !busy &&
    cooldownSec <= 0 &&
    trimmedLen >= SUPPORT_MIN_LEN &&
    trimmedLen <= SUPPORT_MAX_LEN;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sessionReady) {
      setFeedback({
        ok: false,
        text: isEn
          ? 'Connect to the online server to send a support ticket.'
          : 'Для отправки обращения нужно подключение к серверу игры.',
      });
      return;
    }
    if (cooldownSec > 0) {
      setFeedback({
        ok: false,
        text: isEn
          ? `Please wait ${formatCooldown(cooldownSec)} before sending the next ticket.`
          : `Подожди ${formatCooldown(cooldownSec)} перед следующей отправкой.`,
      });
      return;
    }
    const clean = message.trim();
    if (clean.length < SUPPORT_MIN_LEN) {
      setFeedback({
        ok: false,
        text: isEn
          ? `Write at least ${SUPPORT_MIN_LEN} characters.`
          : `Опиши ситуацию подробнее (минимум ${SUPPORT_MIN_LEN} символов).`,
      });
      return;
    }

    setBusy(true);
    setFeedback(null);
    try {
      const res = await submitSupportTicket({
        category,
        message: clean,
        day: state.day,
        balance: state.balance,
        netWorth,
      });

      if (!res.ok) {
        if (res.error === 'cooldown' && typeof res.retryAfterSec === 'number') {
          setCooldownSec(res.retryAfterSec);
          setFeedback({
            ok: false,
            text: isEn
              ? `Anti-spam cooldown: wait ${formatCooldown(res.retryAfterSec)}.`
              : `Защита от спама: подожди ${formatCooldown(res.retryAfterSec)}.`,
          });
        } else if (res.error === 'message_too_short') {
          setFeedback({
            ok: false,
            text: isEn
              ? `Write at least ${SUPPORT_MIN_LEN} characters.`
              : `Сообщение слишком короткое (минимум ${SUPPORT_MIN_LEN} символов).`,
          });
        } else {
          setFeedback({
            ok: false,
            text: isEn
              ? 'Failed to send ticket. Please try again later.'
              : 'Не удалось отправить обращение. Попробуй чуть позже.',
          });
        }
        return;
      }

      if (res.ticket) {
        setTickets((prev) => [res.ticket as SupportTicketRow, ...prev].slice(0, 12));
      }
      setCooldownSec(res.cooldownSec || SUPPORT_COOLDOWN_SEC);
      setMessage('');
      setFeedback({
        ok: true,
        text: isEn
          ? `Ticket #${res.ticket?.id ?? ''} sent! We received your details.`
          : `Обращение #${res.ticket?.id ?? ''} отправлено в техподдержку!`,
      });
      onSubmitted?.();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      onClick={(e) => e.target === e.currentTarget && onClose()}
      className="fixed inset-0 z-50 bg-black/75 sm:backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <SwipeSheet
        onClose={onClose}
        className="w-full sm:max-w-xl max-h-[92vh] rounded-t-3xl sm:rounded-2xl bg-[#0c101b] border border-slate-800/90 flex flex-col overflow-hidden shadow-2xl"
      >
        {/* Header */}
        <div className="px-4 py-3 bg-[#070a12] border-b border-slate-800/90 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-xl bg-[#070a12] border border-sky-400/35 text-sky-300 flex items-center justify-center shrink-0">
              <LifeBuoy className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <div className="font-bold text-sm text-white truncate">
                {isEn ? 'Support' : 'Техподдержка'}
              </div>
              <div className="text-[11px] text-slate-400 truncate">
                {isEn
                  ? 'Direct line to developers & moderation'
                  : 'Прямая связь с командой игры'}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isEn ? 'Close' : 'Закрыть'}
            className="w-10 h-10 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center shrink-0 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="p-4 space-y-3.5 overflow-y-auto custom-scroll">
          {!sessionReady && (
            <div className="rounded-xl bg-amber-500/12 border border-amber-500/35 px-3 py-2.5 text-xs text-amber-200 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
              <span>
                {isEn
                  ? 'Server connection is required to submit a support ticket.'
                  : 'Отправка обращений доступна при подключении к серверу игры.'}
              </span>
            </div>
          )}

          {feedback && (
            <div
              className={`rounded-xl px-3 py-2.5 text-xs font-semibold flex items-start gap-2 border ${
                feedback.ok
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200'
                  : 'bg-rose-500/15 border-rose-500/40 text-rose-200'
              }`}
            >
              {feedback.ok ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-4 h-4 text-rose-300 shrink-0 mt-0.5" />
              )}
              <span>{feedback.text}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3.5">
            {/* Step 1: Dropdown Category Selector */}
            <div className="space-y-1.5" ref={dropdownRef}>
              <div className="text-xs font-bold text-slate-300">
                {isEn ? 'Issue category' : 'Тема обращения'}
              </div>
              <div className="relative">
                <button
                  type="button"
                  aria-expanded={dropdownOpen}
                  aria-haspopup="listbox"
                  onClick={() => setDropdownOpen((v) => !v)}
                  className={`w-full min-h-[48px] px-3.5 py-2.5 rounded-xl bg-[#070a12] border text-left flex items-center justify-between gap-2 transition ${
                    dropdownOpen
                      ? 'border-sky-400/70 text-white'
                      : 'border-slate-800 hover:border-slate-700 text-slate-100'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="text-base leading-none shrink-0">{activeCat.icon}</span>
                    <span className="text-xs sm:text-sm font-bold truncate">
                      {isEn ? activeCat.enLabel : activeCat.ruLabel}
                    </span>
                  </div>
                  <ChevronDown
                    className={`w-4 h-4 text-slate-400 shrink-0 transition-transform duration-150 ${
                      dropdownOpen ? 'rotate-180 text-sky-300' : ''
                    }`}
                  />
                </button>

                {dropdownOpen && (
                  <div
                    role="listbox"
                    className="absolute left-0 right-0 top-[calc(100%+6px)] z-30 rounded-xl bg-[#0c101b] border border-slate-800/90 shadow-2xl overflow-hidden divide-y divide-slate-800/80"
                  >
                    {SUPPORT_CATEGORIES.map((cat) => {
                      const selected = cat.id === category;
                      return (
                        <button
                          key={cat.id}
                          type="button"
                          role="option"
                          aria-selected={selected}
                          onClick={() => {
                            setCategory(cat.id);
                            setDropdownOpen(false);
                          }}
                          className={`w-full min-h-[48px] px-3.5 py-2.5 text-left flex items-center justify-between gap-2.5 transition ${
                            selected
                              ? 'bg-sky-500/15 text-white'
                              : 'hover:bg-slate-800/70 text-slate-200'
                          }`}
                        >
                          <div className="flex items-start gap-2.5 min-w-0">
                            <span className="text-base leading-none pt-0.5 shrink-0">{cat.icon}</span>
                            <div className="min-w-0">
                              <div className="text-xs sm:text-sm font-bold leading-snug">
                                {isEn ? cat.enLabel : cat.ruLabel}
                              </div>
                              <div className="text-[11px] text-slate-400 leading-snug mt-0.5">
                                {isEn ? cat.enDesc : cat.ruDesc}
                              </div>
                            </div>
                          </div>
                          {selected && <Check className="w-4 h-4 text-sky-300 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Step 2: Spacious Message Box */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <label htmlFor="support-message-input" className="font-bold text-slate-300">
                  {isEn ? 'Message' : 'Текст обращения'}
                </label>
                <span
                  className={`font-mono-num text-[11px] ${
                    trimmedLen > 0 && trimmedLen < SUPPORT_MIN_LEN
                      ? 'text-amber-300'
                      : 'text-slate-400'
                  }`}
                >
                  {trimmedLen} / {SUPPORT_MAX_LEN}
                </span>
              </div>
              <textarea
                id="support-message-input"
                value={message}
                onChange={(e) => setMessage(e.target.value.slice(0, SUPPORT_MAX_LEN))}
                rows={6}
                maxLength={SUPPORT_MAX_LEN}
                placeholder={isEn ? activeCat.enPlaceholder : activeCat.ruPlaceholder}
                className="w-full min-h-[168px] p-3.5 rounded-xl bg-[#070a12] border border-slate-800 focus:border-sky-400/70 text-xs sm:text-sm leading-relaxed text-white placeholder:text-slate-500 focus:outline-none resize-y"
              />
            </div>

            {/* Submit button */}
            <button
              type="submit"
              disabled={!canSend}
              className="w-full min-h-[48px] px-4 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 font-extrabold text-xs sm:text-sm flex items-center justify-center gap-2 transition active:scale-[0.98]"
            >
              {busy ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{isEn ? 'Sending...' : 'Отправка...'}</span>
                </>
              ) : cooldownSec > 0 ? (
                <>
                  <Clock className="w-4 h-4" />
                  <span className="font-mono-num">
                    {isEn
                      ? `Cooldown ${formatCooldown(cooldownSec)}`
                      : `Пауза перед отправкой | ${formatCooldown(cooldownSec)}`}
                  </span>
                </>
              ) : (
                <>
                  <Send className="w-4 h-4" />
                  <span>{isEn ? 'Send Ticket' : 'Отправить'}</span>
                </>
              )}
            </button>
          </form>

          {/* Recent tickets history */}
          {(loadingHistory || historyError || tickets.length > 0) && (
            <div className="pt-2 border-t border-slate-800/80 space-y-2">
              <div className="text-xs font-bold text-slate-300 flex items-center justify-between">
                <span>{isEn ? 'Your recent tickets' : 'Твои обращения'}</span>
                {loadingHistory && <Loader2 className="w-3.5 h-3.5 text-slate-400 animate-spin" />}
              </div>
              {historyError && tickets.length === 0 && (
                <div className="rounded-xl bg-rose-500/10 border border-rose-500/35 px-3 py-2 flex items-center justify-between gap-2 text-xs text-rose-200">
                  <span>
                    {isEn ? 'Failed to load ticket history.' : 'Не удалось загрузить историю обращений.'}
                  </span>
                  <button
                    type="button"
                    onClick={() => void loadHistory()}
                    className="px-2.5 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/40 font-bold shrink-0"
                  >
                    {isEn ? 'Retry' : 'Повторить'}
                  </button>
                </div>
              )}
              <div className="space-y-1.5">
                {tickets.map((tk) => {
                  const cat = getSupportCategoryDef(tk.category);
                  const st = STATUS_META[tk.status] || STATUS_META.new;
                  const dateLabel = tk.createdAt
                    ? new Date(tk.createdAt).toLocaleString(isEn ? 'en-US' : 'ru-RU', {
                        day: '2-digit',
                        month: '2-digit',
                        hour: '2-digit',
                        minute: '2-digit',
                      })
                    : '';
                  return (
                    <div
                      key={tk.id}
                      className="rounded-xl bg-[#070a12] border border-slate-800/90 p-2.5 space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-bold text-slate-200 truncate">
                          {cat.icon} #{tk.id}<span className="mx-1 text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>{isEn ? cat.enLabel : cat.ruLabel}
                        </span>
                        <span className={`font-bold whitespace-nowrap shrink-0 ${st.textClass}`}>
                          {isEn ? st.en : st.ru}
                        </span>
                      </div>
                      <div className="text-xs text-slate-300 whitespace-pre-wrap break-words line-clamp-3">
                        {tk.message}
                      </div>
                      {tk.adminNote && (
                        <div className="pt-1 border-t border-slate-800/70 text-[11px] text-emerald-300">
                          {isEn ? 'Reply: ' : 'Ответ: '}
                          {tk.adminNote}
                        </div>
                      )}
                      {dateLabel && (
                        <div className="text-[10px] text-slate-500 font-mono-num">{dateLabel}</div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </SwipeSheet>
    </div>
  );
};
