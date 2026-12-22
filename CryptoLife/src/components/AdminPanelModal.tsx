import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Coins,
  Crown,
  Inbox,
  Loader2,
  RefreshCw,
  RotateCcw,
  Search,
  Shield,
  Sparkles,
  Ticket,
  UserCheck,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import type { AdminGrantPayload, AdminPlayerRow } from '../core/admin';
import type { AdminLiveOpsSummary, AdminTrafficSourceRow } from '../core/attribution';
import type { SupportCategory, SupportTicketRow, SupportTicketStatus } from '../core/support';
import { PREMIUM_AVATARS } from '../core/donate';
import { CARS, CLOTHES, COSMETICS, HOUSING, INITIAL_COINS, MESSAGE_FRAMES } from '../data/gameData';
import type { CoinId, Lang } from '../types/game';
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
import { AvatarDisplay } from './AvatarDisplay';
import { AdminPromosTab } from './admin/AdminPromosTab';
import { AdminSupportTab } from './admin/AdminSupportTab';
import { AdminTrafficTab } from './admin/AdminTrafficTab';

interface AdminPanelModalProps {
  open: boolean;
  lang: Lang;
  selfUserId: number | null;
  onClose: () => void;
  onSelfGranted: (nextState: Record<string, unknown>, opts?: { resetAccount?: boolean }) => void;
}

export const AdminPanelModal: React.FC<AdminPanelModalProps> = ({
  open,
  lang,
  selfUserId,
  onClose,
  onSelfGranted,
}) => {
  const isEn = lang === 'en';
  const [adminTab, setAdminTab] = useState<'players' | 'support' | 'traffic' | 'promos'>('players');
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

  const [cashInput, setCashInput] = useState('5000');
  const [coinId, setCoinId] = useState<CoinId>('BTC');
  const [coinQty, setCoinQty] = useState('1');
  const [selectedCosmetic, setSelectedCosmetic] = useState('cos_star_satoshi');
  const [selectedMessageFrame, setSelectedMessageFrame] = useState('msg_star_satoshi');
  const [selectedHousing, setSelectedHousing] = useState('home_penthouse');
  const [selectedCar, setSelectedCar] = useState('car_hyper');
  const [selectedClothing, setSelectedClothing] = useState('cloth_tux');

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
    async (cat: SupportCategory | 'all' = ticketFolder, st: SupportTicketStatus | 'all' = ticketStatusFilter) => {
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
      setFeedback({
        ok: Boolean(res.sent),
        text: parts.join(' · '),
      });
    } finally {
      setRetentionBusy(false);
    }
  };

  const loadPromos = useCallback(async () => {
    setLoadingPromos(true);
    try {
      const res = await fetchAdminPromos();
      if (res.ok) setPromos(res.promos);
    } finally {
      setLoadingPromos(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    setFeedback(null);
    setConfirmResetId(null);
    if (selfUserId && !selectedId) setSelectedId(selfUserId);
    void loadPlayers(searchQuery);
    void loadTickets(ticketFolder, ticketStatusFilter);
    void loadSources();
    void loadPromos();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open) return null;

  const activePlayer = players.find((p) => Number(p.id) === selectedId) || null;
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
        text: `${label} → ID ${effectiveTargetId}`,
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

  return (
    <div
      onClick={(e) => e.target === e.currentTarget && onClose()}
      className="fixed inset-0 z-[80] bg-black/80 sm:backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div className="w-full sm:max-w-lg max-h-[90vh] rounded-t-3xl sm:rounded-2xl bg-[#0c101b] border border-amber-500/40 flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="px-4 py-3 bg-[#070a12] border-b border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-8 h-8 rounded-xl bg-amber-500/20 border border-amber-400/40 text-amber-300 flex items-center justify-center shrink-0">
              <Shield className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <div className="font-bold text-sm text-white truncate">
                {isEn ? 'Secret Admin Panel' : 'Секретная Админ-панель'}
              </div>
              <div className="text-[11px] text-amber-300/80 font-mono-num truncate">
                {selfUserId ? `Admin ID: ${selfUserId}` : 'Admin session'}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-3.5 pt-2.5 bg-[#070a12] border-b border-slate-800/90 grid grid-cols-4 gap-1.5 pb-2.5">
          <button
            type="button"
            onClick={() => setAdminTab('players')}
            className={`min-h-[38px] px-1.5 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1 border whitespace-nowrap transition ${
              adminTab === 'players'
                ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-slate-200'
            }`}
          >
            <Users className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{isEn ? 'Players' : 'Игроки'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setAdminTab('support');
              void loadTickets(ticketFolder, ticketStatusFilter);
            }}
            className={`min-h-[38px] px-1.5 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1 border whitespace-nowrap transition ${
              adminTab === 'support'
                ? 'bg-sky-500/20 border-sky-400/50 text-sky-200'
                : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-slate-200'
            }`}
          >
            <Inbox className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">
              {isEn ? 'Tickets' : 'Тикеты'} ({countsByCat.all})
            </span>
            {newCountsByCat.all > 0 && (
              <span className="text-[10px] font-mono-num text-rose-300 font-extrabold shrink-0">
                +{newCountsByCat.all}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => {
              setAdminTab('traffic');
              void loadSources();
            }}
            className={`min-h-[38px] px-1.5 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1 border whitespace-nowrap transition ${
              adminTab === 'traffic'
                ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-slate-200'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{isEn ? 'Analytics' : 'Аналитика'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setAdminTab('promos');
              void loadPromos();
            }}
            className={`min-h-[38px] px-1.5 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1 border whitespace-nowrap transition ${
              adminTab === 'promos'
                ? 'bg-fuchsia-500/20 border-fuchsia-400/50 text-fuchsia-200'
                : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-slate-200'
            }`}
          >
            <Ticket className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{isEn ? 'Promos' : 'Промо'}</span>
          </button>
        </div>

        <div className="p-3.5 space-y-3.5 overflow-y-auto custom-scroll">
          {/* Status Toast */}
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

          {adminTab === 'support' ? (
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
                setSearchQuery(String(numUid));
                setAdminTab('players');
                void loadPlayers(String(numUid));
              }}
            />
          ) : adminTab === 'traffic' ? (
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
          ) : adminTab === 'promos' ? (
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
          ) : (
            <>
              {/* 1. Target Player Picker */}
          <div className="rounded-2xl bg-[#070a12] border border-slate-800/90 p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
                <UserCheck className="w-3.5 h-3.5 text-emerald-400" />
                <span>{isEn ? 'Target Account' : 'Кому выдаём'}</span>
              </span>
              {selfUserId && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedId(selfUserId);
                    setSearchQuery(String(selfUserId));
                    void loadPlayers(String(selfUserId));
                  }}
                  className="px-2.5 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-200 text-[11px] font-bold"
                >
                  {isEn ? `Select Me (${selfUserId})` : `Выбрать себя (${selfUserId})`}
                </button>
              )}
            </div>

            <div className="flex gap-1.5">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && void loadPlayers(searchQuery)}
                  placeholder={isEn ? 'Telegram ID or @username...' : 'Telegram ID или @username...'}
                  className="w-full min-h-[40px] pl-8 pr-2.5 rounded-xl bg-slate-900 border border-slate-700/80 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400/60"
                />
              </div>
              <button
                type="button"
                onClick={() => void loadPlayers(searchQuery)}
                disabled={loadingPlayers}
                className="min-h-[40px] px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-bold flex items-center gap-1.5 shrink-0"
              >
                {loadingPlayers ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="w-3.5 h-3.5" />
                )}
                <span>{isEn ? 'Find' : 'Найти'}</span>
              </button>
            </div>

            {/* Compact Scrollable Player List */}
            <div className="max-h-36 overflow-y-auto custom-scroll divide-y divide-slate-800/70 rounded-xl border border-slate-800/80 bg-slate-950/60">
              {players.length === 0 ? (
                <div className="p-2.5 text-[11px] text-slate-500 text-center">
                  {loadingPlayers
                    ? isEn
                      ? 'Loading players...'
                      : 'Загрузка игроков...'
                    : isEn
                      ? 'No players found'
                      : 'Игроки не найдены'}
                </div>
              ) : (
                players.map((p) => {
                  const isSelected = Number(p.id) === effectiveTargetId;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        setSelectedId(Number(p.id));
                        setConfirmResetId(null);
                      }}
                      className={`w-full px-2.5 py-2 flex items-center justify-between gap-2 text-left transition ${
                        isSelected ? 'bg-amber-500/15' : 'hover:bg-slate-900/70'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="w-7 h-7 rounded-lg bg-slate-900 border border-slate-800 overflow-hidden shrink-0 flex items-center justify-center">
                          <AvatarDisplay avatar={p.avatar} emojiClassName="text-base" alt={p.nick} />
                        </span>
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-white truncate flex items-center gap-1">
                            <span className="truncate">{p.nick}</span>
                            {p.vipActive && <span className="text-amber-300 text-[10px]">⭐</span>}
                            {p.isBanned && (
                              <span className="px-1.5 py-0.5 rounded bg-rose-500/25 border border-rose-400/50 text-rose-200 text-[9px] font-black uppercase">
                                BANNED
                              </span>
                            )}
                            {!p.isBanned && (p.cheatStrikes || 0) > 0 && (
                              <span className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/40 text-amber-200 text-[9px] font-bold">
                                ⚠️ {p.cheatStrikes}
                              </span>
                            )}
                            {Number(p.id) === selfUserId && (
                              <span className="text-[10px] text-emerald-300 font-normal">
                                ({isEn ? 'you' : 'вы'})
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-slate-400 font-mono-num truncate">
                            ID {p.id}
                            {p.username ? ` | @${p.username}` : ''} | 🖼️ {p.avatarsCount}/12
                          </div>
                        </div>
                      </div>
                      <div className="text-right shrink-0 font-mono-num">
                        <div className="text-xs font-bold text-emerald-300">
                          ${Math.round(p.balance).toLocaleString('en-US')}
                        </div>
                        <div className="text-[10px] text-slate-500">
                          {p.isOnline ? '● online' : 'offline'}
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            {effectiveTargetId && (
              <div className="space-y-1.5 pt-0.5">
                <div className="text-[11px] text-slate-300 flex items-center justify-between gap-2 font-mono-num">
                  <span>
                    {isEn ? 'Selected:' : 'Выбран:'}{' '}
                    <strong className="text-amber-300">
                      {activePlayer ? `${activePlayer.nick} (ID ${effectiveTargetId})` : `ID ${effectiveTargetId}`}
                    </strong>
                  </span>
                  {activePlayer && (
                    <span className="text-slate-400">
                      🖼️ {activePlayer.avatarsCount}/12 | 🎨 {activePlayer.cosmeticsCount}
                    </span>
                  )}
                </div>
                {activePlayer && (activePlayer.isBanned || (activePlayer.cheatStrikes || 0) > 0 || activePlayer.cheatReason) && (
                  <div className="rounded-xl px-2.5 py-1.5 bg-rose-500/10 border border-rose-500/30 text-[10px] text-rose-200 flex items-center justify-between gap-2">
                    <span className="truncate">
                      {activePlayer.isBanned ? (isEn ? 'Banned' : 'Заблокирован') : isEn ? 'Anti-cheat flags' : 'Предупреждения'}:{' '}
                      <strong>{activePlayer.cheatStrikes || 0}</strong>
                      {activePlayer.cheatReason ? ` (${activePlayer.cheatReason})` : ''}
                    </span>
                  </div>
                )}
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    disabled={busy || !effectiveTargetId}
                    onClick={() =>
                      void runGrant(
                        { clearStrikes: true, setBanned: false },
                        isEn ? 'Strikes cleared & unbanned' : 'Предупреждения сняты / разбан'
                      )
                    }
                    className="min-h-[36px] px-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-200 text-[11px] font-bold disabled:opacity-50"
                  >
                    🛡️ {isEn ? 'Clear Strikes & Unban' : 'Снять страйки / Разбан'}
                  </button>
                  <button
                    type="button"
                    disabled={busy || !effectiveTargetId || effectiveTargetId === selfUserId}
                    onClick={() =>
                      void runGrant(
                        { setBanned: true },
                        isEn ? 'Player banned' : 'Игрок заблокирован'
                      )
                    }
                    className="min-h-[36px] px-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/35 text-rose-200 text-[11px] font-bold disabled:opacity-50"
                  >
                    ⛔ {isEn ? 'Ban Player' : 'Забанить игрока'}
                  </button>
                </div>

                {confirmResetId === effectiveTargetId ? (
                  <div className="rounded-xl bg-rose-950/40 border border-rose-500/50 p-2.5 space-y-2">
                    <div className="flex items-start gap-2 text-[11px] text-rose-100 leading-snug">
                      <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                      <span>
                        {isEn
                          ? `Reset account ${activePlayer ? `${activePlayer.nick} (ID ${effectiveTargetId})` : `ID ${effectiveTargetId}`} to Day 1 ($100)? Balance, crypto, upgrades, clan, frames, medals & season points will be wiped.`
                          : `Точно обнулить аккаунт ${activePlayer ? `«${activePlayer.nick}» (ID ${effectiveTargetId})` : `ID ${effectiveTargetId}`} до Дня 1 ($100)? Сбросятся баланс, крипта, апгрейды, клан, рамки, медали и сезон.`}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setConfirmResetId(null)}
                        className="min-h-[36px] px-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-[11px] font-bold"
                      >
                        {isEn ? 'Cancel' : 'Отмена'}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void runGrant(
                            { resetAccount: true },
                            isEn ? 'Account wiped to Day 1' : 'Аккаунт обнулён до Дня 1'
                          )
                        }
                        className="min-h-[36px] px-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-extrabold disabled:opacity-50"
                      >
                        {isEn ? 'Yes, Reset Account' : 'Да, обнулить'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={busy || !effectiveTargetId}
                    onClick={() => setConfirmResetId(effectiveTargetId)}
                    className="w-full min-h-[38px] px-2.5 rounded-xl bg-rose-500/12 hover:bg-rose-500/22 border border-rose-500/40 text-rose-200 text-[11px] font-bold flex items-center justify-center gap-1.5 disabled:opacity-50 transition"
                  >
                    <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                    <span>{isEn ? 'Reset Account to Zero' : 'Обнулить аккаунт'}</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {/* 2. One-Tap Bundles */}
          <div className="rounded-2xl bg-[#070a12] border border-slate-800/90 p-3 space-y-2">
            <div className="text-xs font-bold text-amber-200 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-amber-300" />
              <span>{isEn ? 'Quick Grants' : 'Быстрая выдача в 1 клик'}</span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={busy || !effectiveTargetId}
                onClick={() =>
                  void runGrant(
                    { grantAllAvatars: true },
                    isEn ? 'All 12 avatars granted' : 'Выданы все 12 аватарок'
                  )
                }
                className="min-h-[44px] px-2.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 text-amber-100 text-xs font-bold disabled:opacity-50"
              >
                🖼️ {isEn ? 'All 12 Avatars' : 'Все 12 аватарок'}
              </button>
              <button
                type="button"
                disabled={busy || !effectiveTargetId}
                onClick={() =>
                  void runGrant(
                    { grantAllCosmetics: true },
                    isEn ? 'All frames granted' : 'Выданы все рамки'
                  )
                }
                className="min-h-[44px] px-2.5 rounded-xl bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-400/40 text-indigo-100 text-xs font-bold disabled:opacity-50"
              >
                🎨 {isEn ? 'All Profile Frames' : 'Все рамки профиля'}
              </button>
              <button
                type="button"
                disabled={busy || !effectiveTargetId}
                onClick={() =>
                  void runGrant(
                    { grantAllUpgrades: true },
                    isEn ? 'All 18 upgrades granted' : 'Выданы все 18 апгрейдов'
                  )
                }
                className="min-h-[44px] px-2.5 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/40 text-sky-100 text-xs font-bold disabled:opacity-50"
              >
                {isEn ? 'All 18 Upgrades' : 'Все 18 апгрейдов'}
              </button>
              <button
                type="button"
                disabled={busy || !effectiveTargetId}
                onClick={() =>
                  void runGrant(
                    { grantAllBoostsDays: 30 },
                    isEn ? 'VIP + Boosts (30d)' : 'VIP + Бусты (30 дн.)'
                  )
                }
                className="min-h-[44px] px-2.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/40 text-emerald-100 text-xs font-bold disabled:opacity-50"
              >
                ⭐ {isEn ? 'VIP + Boosts 30d' : 'VIP + Бусты 30д'}
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={busy || !effectiveTargetId}
                onClick={() =>
                  void runGrant(
                    { grantAllMessageFrames: true },
                    isEn ? 'All chat frames granted' : 'Выданы все рамки чата'
                  )
                }
                className="min-h-[44px] px-2.5 rounded-xl bg-fuchsia-500/15 hover:bg-fuchsia-500/25 border border-fuchsia-400/40 text-fuchsia-100 text-xs font-bold disabled:opacity-50"
              >
                💬 {isEn ? 'All Chat Frames' : 'Все рамки чата'}
              </button>
              <button
                type="button"
                disabled={busy || !effectiveTargetId}
                onClick={() =>
                  void runGrant(
                    {
                      grantAllAvatars: true,
                      grantAllCosmetics: true,
                      grantAllMessageFrames: true,
                      grantAllUpgrades: true,
                      grantAllBoostsDays: 30,
                      housingId: 'home_penthouse',
                      carId: 'car_hyper',
                      clothingId: 'cloth_tux',
                      addBalance: 50_000,
                      resetDebtAndStress: true,
                    },
                    isEn ? 'GOD PACK granted' : 'Выдан Фулл-набор'
                  )
                }
                className="min-h-[44px] px-2.5 rounded-xl bg-gradient-to-r from-amber-500/25 to-emerald-500/25 hover:from-amber-500/35 hover:to-emerald-500/35 border border-amber-400/50 text-white text-xs font-extrabold disabled:opacity-50 flex items-center justify-center gap-1"
              >
                <Crown className="w-3.5 h-3.5 text-amber-300" />
                <span>{isEn ? 'Full Oligarch Pack' : 'Фулл-набор + $50k'}</span>
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={busy || !effectiveTargetId}
                onClick={() =>
                  void runGrant(
                    { resetDebtAndStress: true },
                    isEn ? 'Debt & stress cleared' : 'Долг и стресс сняты'
                  )
                }
                className="min-h-[40px] px-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-bold disabled:opacity-50"
              >
                🧘 {isEn ? 'Clear Debt/Stress' : 'Сброс долга/стресса'}
              </button>
              <button
                type="button"
                disabled={busy || !effectiveTargetId}
                onClick={() =>
                  void runGrant(
                    { resetAdsLimit: true },
                    isEn ? 'Ad limit reset (0/5)' : 'Лимит рекламы сброшен (0/5)'
                  )
                }
                className="min-h-[40px] px-2.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 text-amber-200 text-xs font-bold disabled:opacity-50 flex items-center justify-center gap-1"
              >
                <RotateCcw className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                <span>{isEn ? 'Reset Ads Limit' : 'Сброс рекламы (0/5)'}</span>
              </button>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() => void runReconcileLeaderboard()}
              className="w-full min-h-[40px] px-3 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/40 text-sky-200 text-xs font-bold disabled:opacity-50 flex items-center justify-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5 text-sky-300 shrink-0" />
              <span>
                {isEn
                  ? 'Resync All Leaderboard from DB Saves'
                  : 'Пересчитать весь топ из сейвов БД (saves → players)'}
              </span>
            </button>
          </div>

          {/* 3. Balance & Crypto */}
          <div className="rounded-2xl bg-[#070a12] border border-slate-800/90 p-3 space-y-2.5">
            <div className="text-xs font-bold text-emerald-300 flex items-center gap-1.5">
              <Wallet className="w-3.5 h-3.5" />
              <span>{isEn ? 'Cash & Crypto' : 'Баланс и крипта'}</span>
            </div>

            <div className="grid grid-cols-4 gap-1.5 font-mono-num">
              {[1000, 10000, 100000, 1000000].map((amt) => (
                <button
                  key={amt}
                  type="button"
                  disabled={busy || !effectiveTargetId}
                  onClick={() =>
                    void runGrant({ addBalance: amt }, `+$${amt.toLocaleString('en-US')}`)
                  }
                  className="min-h-[40px] rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-200 text-[11px] font-bold disabled:opacity-50"
                >
                  +{amt >= 1_000_000 ? '1M' : `${amt / 1000}k`}
                </button>
              ))}
            </div>

            <div className="flex gap-1.5">
              <input
                type="number"
                value={cashInput}
                onChange={(e) => setCashInput(e.target.value)}
                className="w-28 min-h-[40px] px-2.5 rounded-xl bg-slate-900 border border-slate-700/80 text-xs font-mono-num text-white"
              />
              <button
                type="button"
                disabled={busy || !effectiveTargetId}
                onClick={() =>
                  void runGrant(
                    { addBalance: Number(cashInput) || 0 },
                    `+$${Number(cashInput) || 0}`
                  )
                }
                className="flex-1 min-h-[40px] px-2.5 rounded-xl bg-emerald-600/30 hover:bg-emerald-600/40 border border-emerald-400/50 text-emerald-100 text-xs font-bold disabled:opacity-50"
              >
                {isEn ? 'Add $' : 'Добавить $'}
              </button>
              <button
                type="button"
                disabled={busy || !effectiveTargetId}
                onClick={() =>
                  void runGrant(
                    { setBalance: Math.max(0, Number(cashInput) || 0) },
                    `= $${Math.max(0, Number(cashInput) || 0)}`
                  )
                }
                className="flex-1 min-h-[40px] px-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-bold disabled:opacity-50"
              >
                {isEn ? 'Set =' : 'Задать ='}
              </button>
            </div>

            <div className="flex gap-1.5 pt-1 border-t border-slate-800/80">
              <select
                value={coinId}
                onChange={(e) => setCoinId(e.target.value as CoinId)}
                className="min-h-[40px] px-2 rounded-xl bg-slate-900 border border-slate-700/80 text-xs font-bold text-white"
              >
                {INITIAL_COINS.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <input
                type="number"
                value={coinQty}
                onChange={(e) => setCoinQty(e.target.value)}
                className="w-24 min-h-[40px] px-2.5 rounded-xl bg-slate-900 border border-slate-700/80 text-xs font-mono-num text-white"
              />
              <button
                type="button"
                disabled={busy || !effectiveTargetId}
                onClick={() =>
                  void runGrant(
                    { coinId, addCoinQty: Number(coinQty) || 0 },
                    `+${Number(coinQty) || 0} ${coinId}`
                  )
                }
                className="flex-1 min-h-[40px] px-2.5 rounded-xl bg-sky-600/30 hover:bg-sky-600/40 border border-sky-400/50 text-sky-100 text-xs font-bold flex items-center justify-center gap-1 disabled:opacity-50"
              >
                <Coins className="w-3.5 h-3.5" />
                <span>{isEn ? 'Add Coin' : 'Выдать монеты'}</span>
              </button>
            </div>
          </div>

          {/* 4. Specific Avatar / Frame / Housing / Car */}
          <div className="rounded-2xl bg-[#070a12] border border-slate-800/90 p-3 space-y-2.5">
            <div className="text-xs font-bold text-slate-200">
              {isEn ? 'Equip Avatar, Frame, Housing & Car' : 'Точечная выдача: аватар, рамка, жильё, авто'}
            </div>

            <div className="grid grid-cols-6 gap-1.5">
              {PREMIUM_AVATARS.map((av) => (
                <button
                  key={av.id}
                  type="button"
                  disabled={busy || !effectiveTargetId}
                  title={isEn ? av.enTitle : av.ruTitle}
                  onClick={() =>
                    void runGrant(
                      { avatarId: av.id },
                      `${isEn ? av.enTitle : av.ruTitle}`
                    )
                  }
                  className="aspect-square rounded-xl bg-slate-900 border border-slate-700/80 hover:border-amber-400 overflow-hidden flex items-center justify-center transition disabled:opacity-50"
                >
                  <AvatarDisplay avatar={av.id} emojiClassName="text-xl" alt={av.ruTitle} />
                </button>
              ))}
            </div>

            <div className="flex gap-1.5">
              <select
                value={selectedCosmetic}
                onChange={(e) => setSelectedCosmetic(e.target.value)}
                className="flex-1 min-h-[40px] px-2 rounded-xl bg-slate-900 border border-slate-700/80 text-xs text-white"
              >
                {COSMETICS.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.icon} {isEn ? c.enTitle : c.ruTitle}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={busy || !effectiveTargetId}
                onClick={() =>
                  void runGrant(
                    { cosmeticId: selectedCosmetic },
                    isEn ? 'Frame equipped' : 'Рамка выдана'
                  )
                }
                className="min-h-[40px] px-3 rounded-xl bg-indigo-600/30 hover:bg-indigo-600/40 border border-indigo-400/50 text-indigo-100 text-xs font-bold shrink-0 disabled:opacity-50"
              >
                {isEn ? 'Equip' : 'Выдать'}
              </button>
            </div>

            <div className="flex gap-1.5">
              <select
                value={selectedMessageFrame}
                onChange={(e) => setSelectedMessageFrame(e.target.value)}
                className="flex-1 min-h-[40px] px-2 rounded-xl bg-slate-900 border border-slate-700/80 text-xs text-white"
              >
                {MESSAGE_FRAMES.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.icon} {isEn ? m.enTitle : m.ruTitle}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={busy || !effectiveTargetId}
                onClick={() =>
                  void runGrant(
                    { messageFrameId: selectedMessageFrame },
                    isEn ? 'Chat frame equipped' : 'Рамка чата выдана'
                  )
                }
                className="min-h-[40px] px-3 rounded-xl bg-fuchsia-600/30 hover:bg-fuchsia-600/40 border border-fuchsia-400/50 text-fuchsia-100 text-xs font-bold shrink-0 disabled:opacity-50"
              >
                {isEn ? 'Equip' : 'Выдать'}
              </button>
            </div>

            <div className="flex gap-1.5">
              <select
                value={selectedHousing}
                onChange={(e) => setSelectedHousing(e.target.value)}
                className="flex-1 min-h-[40px] px-2 rounded-xl bg-slate-900 border border-slate-700/80 text-xs text-white"
              >
                {HOUSING.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.icon} {isEn ? h.enName : h.ruName}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={busy || !effectiveTargetId}
                onClick={() =>
                  void runGrant(
                    { housingId: selectedHousing },
                    isEn ? 'Housing set' : 'Жильё выдано'
                  )
                }
                className="min-h-[40px] px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-bold shrink-0 disabled:opacity-50"
              >
                {isEn ? 'Set' : 'Выдать'}
              </button>
            </div>

            <div className="flex gap-1.5">
              <select
                value={selectedCar}
                onChange={(e) => setSelectedCar(e.target.value)}
                className="flex-1 min-h-[40px] px-2 rounded-xl bg-slate-900 border border-slate-700/80 text-xs text-white"
              >
                {CARS.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.icon} {isEn ? c.enName : c.ruName}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={busy || !effectiveTargetId}
                onClick={() =>
                  void runGrant(
                    { carId: selectedCar },
                    isEn ? 'Car set' : 'Авто выдано'
                  )
                }
                className="min-h-[40px] px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-bold shrink-0 disabled:opacity-50"
              >
                {isEn ? 'Set' : 'Выдать'}
              </button>
            </div>

            <div className="flex gap-1.5">
              <select
                value={selectedClothing}
                onChange={(e) => setSelectedClothing(e.target.value)}
                className="flex-1 min-h-[40px] px-2 rounded-xl bg-slate-900 border border-slate-700/80 text-xs text-white"
              >
                {CLOTHES.map((cl) => (
                  <option key={cl.id} value={cl.id}>
                    {cl.icon} {isEn ? cl.enName : cl.ruName}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={busy || !effectiveTargetId}
                onClick={() =>
                  void runGrant(
                    { clothingId: selectedClothing },
                    isEn ? 'Outfit set' : 'Одежда выдана'
                  )
                }
                className="min-h-[40px] px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-bold shrink-0 disabled:opacity-50"
              >
                {isEn ? 'Set' : 'Выдать'}
              </button>
            </div>
          </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
