import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowRightLeft,
  BarChart3,
  CheckCircle2,
  Inbox,
  Shield,
  Ticket,
  Users,
  X,
} from 'lucide-react';
import type { AdminGrantPayload, AdminPlayerRow } from '../core/admin';
import type { AdminLiveOpsSummary, AdminTrafficSourceRow } from '../core/attribution';
import type { SupportCategory, SupportTicketRow, SupportTicketStatus } from '../core/support';
import type { Lang } from '../types/game';
import { fetchAdminPromos, type AdminPromoRecord } from '../utils/api/billingMarketApi';
import {
  fetchAdminPlayers,
  fetchAdminSupportTickets,
  fetchAdminTrafficSources,
  grantAdminRewards,
  reconcileLeaderboardAdmin,
  runAdminFcmTest,
  runAdminRetentionPushes,
} from '../utils/api/socialApi';
import { AdminPlayersTab } from './admin/AdminPlayersTab';
import { AdminPromosTab } from './admin/AdminPromosTab';
import { AdminSupportTab } from './admin/AdminSupportTab';
import { AdminTrafficTab } from './admin/AdminTrafficTab';
import { AdminTransferTab } from './admin/AdminTransferTab';

interface AdminPanelModalProps {
  open: boolean;
  lang: Lang;
  selfUserId: number | null;
  onClose: () => void;
  onSelfGranted: (nextState: Record<string, unknown>, opts?: { resetAccount?: boolean }) => void;
}

type AdminTab = 'players' | 'transfer' | 'support' | 'traffic' | 'promos';

export const AdminPanelModal: React.FC<AdminPanelModalProps> = ({
  open,
  lang,
  selfUserId,
  onClose,
  onSelfGranted,
}) => {
  const isEn = lang === 'en';
  const [adminTab, setAdminTab] = useState<AdminTab>('players');
  const [transferTargetId, setTransferTargetId] = useState<number | null>(selfUserId);

  const [promos, setPromos] = useState<AdminPromoRecord[]>([]);
  const [loadingPromos, setLoadingPromos] = useState(false);
  const [promoCodeDraft, setPromoCodeDraft] = useState('');
  const [promoStarsDraft, setPromoStarsDraft] = useState('25');
  const [promoCashDraft, setPromoCashDraft] = useState('0');
  const [promoMaxUsesDraft, setPromoMaxUsesDraft] = useState('100');
  const [promoDaysDraft, setPromoDaysDraft] = useState('30');
  const [promoNoteDraft, setPromoNoteDraft] = useState('');
  const [copiedPromoCode, setCopiedPromoCode] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [players, setPlayers] = useState<AdminPlayerRow[]>([]);
  const [loadingPlayers, setLoadingPlayers] = useState(false);
  const [selectedId, setSelectedId] = useState<number | null>(selfUserId);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [confirmResetId, setConfirmResetId] = useState<number | null>(null);

  const [tickets, setTickets] = useState<SupportTicketRow[]>([]);
  const [loadingTickets, setLoadingTickets] = useState(false);
  const [ticketsError, setTicketsError] = useState(false);
  const [ticketFolder, setTicketFolder] = useState<SupportCategory | 'all'>('all');
  const [ticketStatusFilter, setTicketStatusFilter] = useState<SupportTicketStatus | 'all'>('all');
  const [countsByCat, setCountsByCat] = useState<Record<SupportCategory | 'all', number>>({
    all: 0,
    bug: 0,
    idea: 0,
    partner: 0,
    report: 0,
  });
  const [newCountsByCat, setNewCountsByCat] = useState<Record<SupportCategory | 'all', number>>({
    all: 0,
    bug: 0,
    idea: 0,
    partner: 0,
    report: 0,
  });
  const [noteDrafts, setNoteDrafts] = useState<Record<number, string>>({});
  const [notifyDrafts, setNotifyDrafts] = useState<Record<number, boolean>>({});
  const [busyTicketId, setBusyTicketId] = useState<number | null>(null);

  const [sources, setSources] = useState<AdminTrafficSourceRow[]>([]);
  const [liveOps, setLiveOps] = useState<AdminLiveOpsSummary | null>(null);
  const [totalTrackedUsers, setTotalTrackedUsers] = useState(0);
  const [loadingSources, setLoadingSources] = useState(false);
  const [sourcesError, setSourcesError] = useState(false);
  const [retentionBusy, setRetentionBusy] = useState(false);
  const [campaignSlugInput, setCampaignSlugInput] = useState('vk_clip_1');
  const [copiedCampaignLink, setCopiedCampaignLink] = useState(false);

  const loadPlayers = useCallback(async (q: string) => {
    setLoadingPlayers(true);
    try {
      const list = await fetchAdminPlayers(q);
      if (list) setPlayers(list);
    } finally {
      setLoadingPlayers(false);
    }
  }, []);

  const loadTickets = useCallback(
    async (
      cat: SupportCategory | 'all' = ticketFolder,
      st: SupportTicketStatus | 'all' = ticketStatusFilter
    ) => {
      setLoadingTickets(true);
      setTicketsError(false);
      try {
        const res = await fetchAdminSupportTickets(cat, st);
        if (res) {
          setTickets(res.tickets);
          setCountsByCat(res.countsByCategory);
          setNewCountsByCat(res.newCountsByCategory);
        } else {
          setTicketsError(true);
        }
      } finally {
        setLoadingTickets(false);
      }
    },
    [ticketFolder, ticketStatusFilter]
  );

  const loadSources = useCallback(async () => {
    setLoadingSources(true);
    setSourcesError(false);
    try {
      const res = await fetchAdminTrafficSources();
      if (res) {
        setSources(res.sources);
        setTotalTrackedUsers(res.totalUsers);
        setLiveOps(res.liveOps ?? null);
      } else {
        setSourcesError(true);
      }
    } finally {
      setLoadingSources(false);
    }
  }, []);

  const loadPromos = useCallback(async () => {
    setLoadingPromos(true);
    try {
      const res = await fetchAdminPromos();
      if (res.ok) setPromos(res.promos);
    } finally {
      setLoadingPromos(false);
    }
  }, []);

  const handleRunRetentionPushes = async () => {
    setRetentionBusy(true);
    setFeedback(null);
    try {
      const res = await runAdminRetentionPushes();
      if (res.ok) {
        setFeedback({
          ok: true,
          text: isEn
            ? `Retention pushes sent: ${res.totalSent ?? 0} (streak ${res.streakSent ?? 0}, energy ${res.energySent ?? 0}, season ${res.seasonSent ?? 0})`
            : `Оффлайн-пуши отправлены: ${res.totalSent ?? 0} (стрик ${res.streakSent ?? 0}, энергия ${res.energySent ?? 0}, сезон ${res.seasonSent ?? 0})`,
        });
      } else {
        setFeedback({
          ok: false,
          text: `${isEn ? 'Error' : 'Ошибка'}: ${res.error || 'failed'}`,
        });
      }
    } finally {
      setRetentionBusy(false);
    }
  };

  const handleRunFcmTest = async (delaySec: number) => {
    setRetentionBusy(true);
    setFeedback(null);
    const buildFlag = import.meta.env.VITE_FCM_PUSH_ENABLED === '1' ? '1' : '0';
    try {
      const res = await runAdminFcmTest(delaySec);
      if (!res.ok) {
        setFeedback({
          ok: false,
          text: `FCM ошибка (APK flag=${buildFlag}): ${res.error || 'failed'}`,
        });
        return;
      }
      const parts = [
        `APK:${buildFlag}`,
        `Key:${res.fcmConfigured ? 'OK' : 'NO'}`,
        `OAuth:${res.oauthOk ? 'OK' : 'FAIL'}`,
        `Tokens:${res.deviceTokenCount ?? 0}`,
      ];
      if (res.projectId) parts.push(`Proj:${res.projectId}`);
      if (res.queued) {
        parts.push(`Отправка через ${res.delaySec}с — закрой игру!`);
      } else if (res.sent) {
        parts.push(`Sent:${res.httpStatus ?? 200}`);
      } else {
        parts.push(`Err:${res.error || res.httpStatus || 'fail'}`);
      }
      setFeedback({ ok: Boolean(res.sent), text: parts.join(' · ') });
    } finally {
      setRetentionBusy(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    setFeedback(null);
    setConfirmResetId(null);
    if (selfUserId && !selectedId) setSelectedId(selfUserId);
    if (selfUserId && !transferTargetId) setTransferTargetId(selfUserId);
    void loadPlayers(searchQuery);
    void loadTickets(ticketFolder, ticketStatusFilter);
    void loadSources();
    void loadPromos();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open) return null;

  const effectiveTargetId = selectedId || selfUserId;

  const runGrant = async (patch: Omit<AdminGrantPayload, 'targetUserId'>, label: string) => {
    if (!effectiveTargetId || busy) return;
    setBusy(true);
    setFeedback(null);
    setConfirmResetId(null);
    try {
      const res = await grantAdminRewards({
        ...patch,
        targetUserId: effectiveTargetId,
      });
      if (!res.ok) {
        setFeedback({
          ok: false,
          text: `${isEn ? 'Error' : 'Ошибка'}: ${res.error || 'failed'}`,
        });
        return;
      }
      if (res.state && selfUserId && Number(res.targetUserId) === selfUserId) {
        onSelfGranted(res.state, { resetAccount: Boolean(patch.resetAccount) });
      }
      setFeedback({
        ok: true,
        text: `${label} → ID ${effectiveTargetId}${
          typeof res.starsBalance === 'number' ? ` (⭐ ${res.starsBalance})` : ''
        }`,
      });
      void loadPlayers(searchQuery);
    } finally {
      setBusy(false);
    }
  };

  const runReconcileLeaderboard = async () => {
    if (busy) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await reconcileLeaderboardAdmin();
      if (!res.ok) {
        setFeedback({
          ok: false,
          text: `${isEn ? 'Error' : 'Ошибка'}: ${res.error || 'reconcile_failed'}`,
        });
        return;
      }
      setFeedback({
        ok: true,
        text: isEn
          ? `Leaderboard resynced from DB saves (${res.updatedCount ?? 0} players)`
          : `Рейтинг пересчитан из сейвов БД (${res.updatedCount ?? 0} игроков)`,
      });
      void loadPlayers(searchQuery);
    } finally {
      setBusy(false);
    }
  };

  const navTabs: Array<{
    id: AdminTab;
    label: string;
    icon: React.ReactNode;
    accent: string;
    badge?: number;
    onOpen?: () => void;
  }> = [
    {
      id: 'players',
      label: isEn ? 'Players' : 'Игроки',
      icon: <Users className="w-3.5 h-3.5 shrink-0" />,
      accent: 'bg-amber-500/20 border-amber-400/50 text-amber-200',
    },
    {
      id: 'transfer',
      label: isEn ? 'Transfer' : 'Перенос',
      icon: <ArrowRightLeft className="w-3.5 h-3.5 shrink-0" />,
      accent: 'bg-sky-500/20 border-sky-400/50 text-sky-200',
    },
    {
      id: 'support',
      label: isEn ? 'Tickets' : 'Тикеты',
      icon: <Inbox className="w-3.5 h-3.5 shrink-0" />,
      accent: 'bg-indigo-500/20 border-indigo-400/50 text-indigo-200',
      badge: newCountsByCat.all,
      onOpen: () => void loadTickets(ticketFolder, ticketStatusFilter),
    },
    {
      id: 'traffic',
      label: isEn ? 'Stats' : 'Статы',
      icon: <BarChart3 className="w-3.5 h-3.5 shrink-0" />,
      accent: 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200',
      onOpen: () => void loadSources(),
    },
    {
      id: 'promos',
      label: isEn ? 'Promos' : 'Промо',
      icon: <Ticket className="w-3.5 h-3.5 shrink-0" />,
      accent: 'bg-fuchsia-500/20 border-fuchsia-400/50 text-fuchsia-200',
      onOpen: () => void loadPromos(),
    },
  ];

  return (
    <div
      onClick={(e) => e.target === e.currentTarget && onClose()}
      className="fixed inset-0 z-[80] bg-black/80 sm:backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div className="w-full sm:max-w-xl max-h-[90vh] rounded-t-3xl sm:rounded-2xl bg-[#0c101b] border border-slate-700/80 flex flex-col overflow-hidden shadow-2xl">
        {/* Clean Single-Row Header */}
        <div className="px-4 py-2.5 bg-[#070a12] border-b border-slate-800 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Shield className="w-4 h-4 text-amber-300 shrink-0" />
            <div className="min-w-0 flex items-baseline gap-2">
              <span className="font-extrabold text-sm text-white truncate">
                {isEn ? 'Admin Panel' : 'Админ-панель'}
              </span>
              {selfUserId && (
                <span className="text-[11px] text-slate-500 font-mono-num shrink-0">
                  ID {selfUserId}
                </span>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isEn ? 'Close admin panel' : 'Закрыть админ-панель'}
            className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 5-Tab Compact Navigation */}
        <div className="px-3 py-2 bg-[#070a12] border-b border-slate-800/90 grid grid-cols-5 gap-1 shrink-0">
          {navTabs.map((tab) => {
            const active = adminTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setAdminTab(tab.id);
                  tab.onOpen?.();
                }}
                className={`h-9 px-1 rounded-xl text-[10.5px] font-bold flex items-center justify-center gap-1 border whitespace-nowrap transition ${
                  active
                    ? tab.accent
                    : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                {tab.icon}
                <span className="truncate hidden min-[380px]:inline">{tab.label}</span>
                {tab.badge && tab.badge > 0 ? (
                  <span className="text-[10px] font-mono-num text-rose-300 font-extrabold shrink-0">
                    +{tab.badge}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>

        <div className="p-3.5 space-y-3 overflow-y-auto custom-scroll">
          {feedback && (
            <div
              className={`rounded-xl px-3 py-2 text-xs font-semibold flex items-start gap-2 border ${
                feedback.ok
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200'
                  : 'bg-rose-500/15 border-rose-500/40 text-rose-200'
              }`}
            >
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span className="break-words leading-snug min-w-0 select-all">{feedback.text}</span>
            </div>
          )}

          {adminTab === 'players' && (
            <AdminPlayersTab
              isEn={isEn}
              selfUserId={selfUserId}
              players={players}
              loadingPlayers={loadingPlayers}
              searchQuery={searchQuery}
              selectedId={selectedId}
              busy={busy}
              confirmResetId={confirmResetId}
              onSetSearchQuery={setSearchQuery}
              onSelectPlayer={setSelectedId}
              onLoadPlayers={loadPlayers}
              onRunGrant={runGrant}
              onRunReconcileLeaderboard={runReconcileLeaderboard}
              onSetConfirmResetId={setConfirmResetId}
              onOpenTransferForPlayer={(id) => {
                setTransferTargetId(id);
                setAdminTab('transfer');
              }}
            />
          )}

          {adminTab === 'transfer' && (
            <AdminTransferTab
              key={transferTargetId ?? 'empty'}
              isEn={isEn}
              initialUserId={transferTargetId ?? effectiveTargetId ?? null}
              selfUserId={selfUserId}
              onSetFeedback={setFeedback}
              onSelfTransferred={(nextState) => onSelfGranted(nextState)}
            />
          )}

          {adminTab === 'support' && (
            <AdminSupportTab
              isEn={isEn}
              tickets={tickets}
              loadingTickets={loadingTickets}
              ticketsError={ticketsError}
              ticketFolder={ticketFolder}
              ticketStatusFilter={ticketStatusFilter}
              countsByCat={countsByCat}
              newCountsByCat={newCountsByCat}
              noteDrafts={noteDrafts}
              notifyDrafts={notifyDrafts}
              busyTicketId={busyTicketId}
              onSetTicketFolder={setTicketFolder}
              onSetTicketStatusFilter={setTicketStatusFilter}
              onSetNoteDraft={(id, val) => setNoteDrafts((prev) => ({ ...prev, [id]: val }))}
              onSetNotifyDraft={(id, val) => setNotifyDrafts((prev) => ({ ...prev, [id]: val }))}
              onSetBusyTicketId={setBusyTicketId}
              onSetFeedback={setFeedback}
              onLoadTickets={loadTickets}
              onOpenPlayer={(numUid) => {
                setSelectedId(numUid);
                setTransferTargetId(numUid);
                setSearchQuery(String(numUid));
                setAdminTab('players');
                void loadPlayers(String(numUid));
              }}
            />
          )}

          {adminTab === 'traffic' && (
            <AdminTrafficTab
              isEn={isEn}
              liveOps={liveOps}
              sources={sources}
              totalTrackedUsers={totalTrackedUsers}
              loadingSources={loadingSources}
              sourcesError={sourcesError}
              retentionBusy={retentionBusy}
              campaignSlugInput={campaignSlugInput}
              copiedCampaignLink={copiedCampaignLink}
              onSetCampaignSlugInput={setCampaignSlugInput}
              onSetCopiedCampaignLink={setCopiedCampaignLink}
              onLoadSources={loadSources}
              onRunRetentionPushes={handleRunRetentionPushes}
              onRunFcmTest={handleRunFcmTest}
            />
          )}

          {adminTab === 'promos' && (
            <AdminPromosTab
              isEn={isEn}
              promos={promos}
              loadingPromos={loadingPromos}
              busy={busy}
              promoCodeDraft={promoCodeDraft}
              promoStarsDraft={promoStarsDraft}
              promoCashDraft={promoCashDraft}
              promoMaxUsesDraft={promoMaxUsesDraft}
              promoDaysDraft={promoDaysDraft}
              promoNoteDraft={promoNoteDraft}
              copiedPromoCode={copiedPromoCode}
              onSetPromoCodeDraft={setPromoCodeDraft}
              onSetPromoStarsDraft={setPromoStarsDraft}
              onSetPromoCashDraft={setPromoCashDraft}
              onSetPromoMaxUsesDraft={setPromoMaxUsesDraft}
              onSetPromoDaysDraft={setPromoDaysDraft}
              onSetPromoNoteDraft={setPromoNoteDraft}
              onSetCopiedPromoCode={setCopiedPromoCode}
              onSetBusy={setBusy}
              onSetFeedback={setFeedback}
              onLoadPromos={loadPromos}
            />
          )}
        </div>
      </div>
    </div>
  );
};
