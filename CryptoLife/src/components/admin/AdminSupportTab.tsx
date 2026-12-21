import React from 'react';
import { Loader2, Mail, RefreshCw } from 'lucide-react';
import {
  getSupportCategoryDef,
  SUPPORT_CATEGORIES,
  type SupportCategory,
  type SupportTicketRow,
  type SupportTicketStatus,
} from '../../core/support';
import { updateAdminSupportTicket } from '../../utils/api/socialApi';

interface AdminSupportTabProps {
  isEn: boolean;
  tickets: SupportTicketRow[];
  loadingTickets: boolean;
  ticketsError: boolean;
  ticketFolder: SupportCategory | 'all';
  ticketStatusFilter: SupportTicketStatus | 'all';
  countsByCat: Record<SupportCategory | 'all', number>;
  newCountsByCat: Record<SupportCategory | 'all', number>;
  noteDrafts: Record<number, string>;
  notifyDrafts: Record<number, boolean>;
  busyTicketId: number | null;
  onSetTicketFolder: (folder: SupportCategory | 'all') => void;
  onSetTicketStatusFilter: (status: SupportTicketStatus | 'all') => void;
  onSetNoteDraft: (ticketId: number, value: string) => void;
  onSetNotifyDraft: (ticketId: number, value: boolean) => void;
  onSetBusyTicketId: (id: number | null) => void;
  onSetFeedback: (fb: { ok: boolean; text: string } | null) => void;
  onLoadTickets: (folder: SupportCategory | 'all', status: SupportTicketStatus | 'all') => Promise<void>;
  onOpenPlayer: (userId: number) => void;
}

export const AdminSupportTab: React.FC<AdminSupportTabProps> = ({
  isEn,
  tickets,
  loadingTickets,
  ticketsError,
  ticketFolder,
  ticketStatusFilter,
  countsByCat,
  newCountsByCat,
  noteDrafts,
  notifyDrafts,
  busyTicketId,
  onSetTicketFolder,
  onSetTicketStatusFilter,
  onSetNoteDraft,
  onSetNotifyDraft,
  onSetBusyTicketId,
  onSetFeedback,
  onLoadTickets,
  onOpenPlayer,
}) => (
  <div className="space-y-3">
    {/* 4 Folders + All */}
    <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
      <button
        type="button"
        onClick={() => {
          onSetTicketFolder('all');
          void onLoadTickets('all', ticketStatusFilter);
        }}
        className={`min-h-[40px] px-2.5 rounded-xl border text-left text-xs font-bold flex items-center justify-between gap-1.5 transition ${
          ticketFolder === 'all'
            ? 'bg-sky-500/20 border-sky-400/55 text-white'
            : 'bg-[#070a12] border-slate-800 text-slate-300 hover:border-slate-700'
        }`}
      >
        <span className="truncate">📁 {isEn ? 'All' : 'Все'}</span>
        <span className="font-mono-num text-[11px] text-slate-400">{countsByCat.all}</span>
      </button>
      {SUPPORT_CATEGORIES.map((cat) => {
        const active = ticketFolder === cat.id;
        const newCnt = newCountsByCat[cat.id] || 0;
        const totalCnt = countsByCat[cat.id] || 0;
        return (
          <button
            key={cat.id}
            type="button"
            onClick={() => {
              onSetTicketFolder(cat.id);
              void onLoadTickets(cat.id, ticketStatusFilter);
            }}
            className={`min-h-[40px] px-2.5 rounded-xl border text-left text-[11px] font-bold flex items-center justify-between gap-1.5 transition ${
              active
                ? 'bg-sky-500/20 border-sky-400/55 text-white'
                : 'bg-[#070a12] border-slate-800 text-slate-300 hover:border-slate-700'
            }`}
          >
            <span className="truncate">
              {cat.icon} {isEn ? cat.enLabel.split(' ')[0] : cat.subjectTag}
            </span>
            <span className="font-mono-num text-[10px] shrink-0">
              {newCnt > 0 ? (
                <span className="text-rose-300">
                  +{newCnt}/{totalCnt}
                </span>
              ) : (
                <span className="text-slate-400">{totalCnt}</span>
              )}
            </span>
          </button>
        );
      })}
    </div>

    {/* Status Filter + Refresh */}
    <div className="flex items-center justify-between gap-2">
      <div className="flex items-center gap-1 overflow-x-auto">
        {(
          [
            { id: 'all', ru: 'Все', en: 'All' },
            { id: 'new', ru: 'Новые', en: 'New' },
            { id: 'in_progress', ru: 'В работе', en: 'Active' },
            { id: 'resolved', ru: 'Решено', en: 'Done' },
          ] as const
        ).map((st) => (
          <button
            key={st.id}
            type="button"
            onClick={() => {
              onSetTicketStatusFilter(st.id);
              void onLoadTickets(ticketFolder, st.id);
            }}
            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border whitespace-nowrap transition ${
              ticketStatusFilter === st.id
                ? 'bg-slate-800 border-slate-600 text-white'
                : 'bg-[#070a12] border-slate-800/80 text-slate-400 hover:text-slate-200'
            }`}
          >
            {isEn ? st.en : st.ru}
          </button>
        ))}
      </div>
      <button
        type="button"
        disabled={loadingTickets}
        onClick={() => void onLoadTickets(ticketFolder, ticketStatusFilter)}
        className="min-h-[34px] px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-[11px] font-bold flex items-center gap-1 shrink-0"
      >
        {loadingTickets ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
        ) : (
          <RefreshCw className="w-3.5 h-3.5" />
        )}
      </button>
    </div>

    {/* Ticket Cards */}
    {ticketsError ? (
      <div className="rounded-2xl bg-rose-500/10 border border-rose-500/35 p-4 text-center space-y-2">
        <div className="text-xs text-rose-200 font-semibold">
          {isEn
            ? 'Could not load support tickets from server.'
            : 'Не удалось загрузить обращения с сервера.'}
        </div>
        <button
          type="button"
          onClick={() => void onLoadTickets(ticketFolder, ticketStatusFilter)}
          className="px-3 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/40 text-xs font-bold text-rose-100"
        >
          {isEn ? 'Retry' : 'Повторить'}
        </button>
      </div>
    ) : tickets.length === 0 ? (
      <div className="rounded-2xl bg-[#070a12] border border-slate-800/90 p-6 text-center text-xs text-slate-400">
        {loadingTickets
          ? isEn
            ? 'Loading tickets...'
            : 'Загрузка тикетов...'
          : isEn
            ? 'No tickets in this folder yet'
            : 'В этой папке пока нет обращений'}
      </div>
    ) : (
      <div className="space-y-2.5">
        {tickets.map((tk) => {
          const cat = getSupportCategoryDef(tk.category);
          const draftNote =
            noteDrafts[tk.id] !== undefined ? noteDrafts[tk.id] : tk.adminNote || '';
          const notifyTg = notifyDrafts[tk.id] ?? true;
          const isTicketBusy = busyTicketId === tk.id;
          const dateLabel = tk.createdAt
            ? new Date(tk.createdAt).toLocaleString(isEn ? 'en-US' : 'ru-RU', {
                day: '2-digit',
                month: '2-digit',
                hour: '2-digit',
                minute: '2-digit',
              })
            : '';
          const updateTicketStatus = async (nextStatus: SupportTicketStatus) => {
            onSetBusyTicketId(tk.id);
            try {
              const res = await updateAdminSupportTicket({
                ticketId: tk.id,
                status: nextStatus,
                adminNote: draftNote,
                notifyPlayer: notifyTg,
              });
              if (res.ok && res.ticket) {
                onSetFeedback({ ok: true, text: `#${tk.id} → ${nextStatus}` });
                await onLoadTickets(ticketFolder, ticketStatusFilter);
              } else {
                onSetFeedback({
                  ok: false,
                  text: `${isEn ? 'Error' : 'Ошибка'}: ${res.error || 'failed'}`,
                });
              }
            } finally {
              onSetBusyTicketId(null);
            }
          };

          return (
            <div
              key={tk.id}
              className="rounded-2xl bg-[#070a12] border border-slate-800/90 p-3 space-y-2"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-bold text-white flex items-center gap-1.5 flex-wrap">
                    <span>
                      {cat.icon} #{tk.id}
                      <span className="mx-1 text-slate-400/90 font-semibold select-none" aria-hidden="true">
                        |
                      </span>
                      {isEn ? cat.enLabel : cat.ruLabel}
                    </span>
                    <span
                      className={`text-[10px] font-mono-num ${
                        tk.status === 'new'
                          ? 'text-rose-300'
                          : tk.status === 'in_progress'
                            ? 'text-sky-300'
                            : tk.status === 'resolved'
                              ? 'text-emerald-300'
                              : 'text-slate-400'
                      }`}
                    >
                      [{tk.status}]
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-400 font-mono-num mt-0.5">
                    {tk.displayName}
                    {tk.username ? ` (@${tk.username})` : ''} | ID {tk.userId} |{' '}
                    {isEn ? `Day ${tk.playerDay}` : `День ${tk.playerDay}`} | $
                    {Math.round(tk.playerNetWorth).toLocaleString('en-US')}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const numUid = Number(tk.userId);
                    if (Number.isSafeInteger(numUid) && numUid > 0) {
                      onOpenPlayer(numUid);
                    }
                  }}
                  className="px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 text-amber-200 text-[10px] font-bold whitespace-nowrap shrink-0"
                >
                  {isEn ? 'Open Player' : 'К игроку'}
                </button>
              </div>

              <div className="rounded-xl bg-slate-900/75 border border-slate-800/80 p-2.5 text-xs text-slate-200 whitespace-pre-wrap break-words">
                {tk.message}
              </div>

              <div className="space-y-1 text-[10px] text-slate-500 font-mono-num">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1 truncate">
                    <Mail className="w-3 h-3 shrink-0" />
                    <span className="truncate">
                      {tk.emailSent
                        ? `✉️ ${tk.emailTarget}`
                        : `📥 DB only (${tk.emailTarget || 'no-mail'})`}
                    </span>
                  </span>
                  <span className="shrink-0">{dateLabel}</span>
                </div>
                {!tk.emailSent && tk.emailError && (
                  <div className="text-[10px] text-amber-300/90 break-all">
                    ⚠️ {tk.emailError}
                  </div>
                )}
              </div>

              <div className="space-y-1.5 pt-1 border-t border-slate-800/70">
                <input
                  type="text"
                  value={draftNote}
                  onChange={(e) => onSetNoteDraft(tk.id, e.target.value)}
                  placeholder={
                    isEn ? 'Admin note / reply to player...' : 'Ответ / заметка по тикету...'
                  }
                  className="w-full min-h-[36px] px-2.5 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-400/60"
                />
                <div className="flex items-center justify-between gap-1.5 flex-wrap">
                  <label className="flex items-center gap-1.5 text-[11px] text-slate-400 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={notifyTg}
                      onChange={(e) => onSetNotifyDraft(tk.id, e.target.checked)}
                      className="accent-sky-400"
                    />
                    <span>{isEn ? 'Notify TG' : 'Ответ в TG'}</span>
                  </label>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={isTicketBusy}
                      onClick={() => void updateTicketStatus('in_progress')}
                      className="min-h-[32px] px-2.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/40 text-sky-200 text-[11px] font-bold disabled:opacity-50"
                    >
                      {isEn ? 'In Work' : 'В работе'}
                    </button>
                    <button
                      type="button"
                      disabled={isTicketBusy}
                      onClick={() => void updateTicketStatus('resolved')}
                      className="min-h-[32px] px-2.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/45 text-emerald-200 text-[11px] font-bold disabled:opacity-50"
                    >
                      {isEn ? 'Resolve' : 'Решено'}
                    </button>
                    <button
                      type="button"
                      disabled={isTicketBusy}
                      onClick={() => void updateTicketStatus('closed')}
                      className="min-h-[32px] px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 text-[11px] font-bold disabled:opacity-50"
                    >
                      {isEn ? 'Close' : 'Закрыть'}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    )}
  </div>
);
