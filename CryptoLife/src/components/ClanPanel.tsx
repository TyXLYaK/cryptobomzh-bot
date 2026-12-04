import React, { useEffect, useState } from 'react';
import {
  Shield,
  Users,
  Crown,
  Coins,
  Sparkles,
  MessageSquare,
  Swords,
  Clock,
  ArrowRight,
  Check,
  LogOut,
  EyeOff,
  Lock,
  ChevronRight,
  Search,
  Pencil,
  UserMinus,
  Mail,
  ChevronDown,
  ChevronUp,
  RotateCcw,
} from 'lucide-react';
import { CLAN_ICONS, CLAN_LEVELS, CLAN_ROLES, CLAN_ROLE_LIMITS, CLAN_UPGRADES, getClanMaxMembers, I18N } from '../data/gameData';
import { ConfirmDialog } from './ConfirmDialog';
import { AvatarDisplay } from './AvatarDisplay';
import type {
  ClanRoleId,
  ClanRoleLabels,
  ClanSubtab,
  Coin,
  CustomSyndicate,
  GameState,
  CoinId,
} from '../types/game';
import type { ClanInviteRow, RemoteClan, RemoteClanMember } from '../utils/api';
import type { ClanCapacityInfo } from '../hooks/useSocialSync';
import {
  formatDurationHhMmSs,
  formatMmSs,
  formatUsd,
  getClanLevelProgress,
  getClanRoleDef,
  getClanRoleLabel,
  getClanRoster,
  getPlayerClanRole,
  getPlayerClanRoleId,
  getPlayerSyndicateInfo,
  getSyndicateLeaderboard,
  getUtcDayCountdown,
  getWhaleWaveState,
  hasClan,
} from '../utils/gameEngine';

interface ClanPanelProps {
  state: GameState;
  coins: Coin[];
  playerName: string;
  nowMs: number;
  clanView: ClanSubtab;
  onSetClanView: (view: ClanSubtab) => void;
  liveClans?: RemoteClan[] | null;
  liveRoster?: RemoteClanMember[] | null;
  clanCapacityInfo?: ClanCapacityInfo | null;
  clanInvites?: ClanInviteRow[];
  creatingClan?: boolean;
  joiningTag?: string | null;
  onJoinSyndicate: (clan: CustomSyndicate) => void;
  onLeaveSyndicate: () => void;
  onCreateSyndicate: (tag: string, name: string, icon: string, motto?: string) => Promise<boolean> | boolean | void;
  onContributeClan: (amountUsd: number) => void;
  onBuyClanUpgrade: (upgradeId: string) => void;
  onOpenClanChat: () => void;
  onJumpToWhale: (coinId: CoinId) => void;
  onInspectPlayer?: (player: { id: string; nick: string; avatar: string; isPlayer: boolean }) => void;
  onRespondClanInvite?: (inviteId: string, accept: boolean) => Promise<void> | void;
  onUpdateClanMotto?: (motto: string) => Promise<boolean>;
  onKickClanMember?: (targetUserId: string, nick: string) => Promise<boolean>;
  onSetClanMemberRole?: (targetUserId: string, role: ClanRoleId) => Promise<boolean>;
  onTransferClanLeader?: (targetUserId: string, targetNick: string) => Promise<boolean>;
  onUpdateClanRoleNames?: (labels: ClanRoleLabels) => Promise<boolean>;
}

const DONATE_PRESETS = [25, 50, 100, 250];

export const ClanPanel: React.FC<ClanPanelProps> = ({
  state,
  playerName,
  nowMs,
  clanView,
  onSetClanView,
  liveClans,
  liveRoster,
  clanCapacityInfo,
  clanInvites = [],
  creatingClan = false,
  joiningTag = null,
  onJoinSyndicate,
  onLeaveSyndicate,
  onCreateSyndicate,
  onContributeClan,
  onBuyClanUpgrade,
  onOpenClanChat,
  onJumpToWhale,
  onInspectPlayer,
  onRespondClanInvite,
  onUpdateClanMotto,
  onKickClanMember,
  onSetClanMemberRole,
  onTransferClanLeader,
  onUpdateClanRoleNames,
}) => {
  const t = I18N[state.lang];
  const isEn = state.lang === 'en';
  const inClan = hasClan(state);
  const cooldownLeftMs = Math.max(0, (state.clanCooldownUntilMs || 0) - nowMs);
  const isOnCooldown = !inClan && cooldownLeftMs > 0;
  const cooldownText = formatDurationHhMmSs(cooldownLeftMs, state.lang);

  const [customTag, setCustomTag] = useState('');
  const [customName, setCustomName] = useState('');
  const [customMotto, setCustomMotto] = useState('');
  const [customIcon, setCustomIcon] = useState(CLAN_ICONS[0]);
  const [searchQuery, setSearchQuery] = useState('');
  const [confirmLeaveOpen, setConfirmLeaveOpen] = useState(false);

  // Clan management UI state
  const [editingMotto, setEditingMotto] = useState(false);
  const [mottoDraft, setMottoDraft] = useState('');
  const [savingMotto, setSavingMotto] = useState(false);

  const [editingRoles, setEditingRoles] = useState(false);
  const [roleDrafts, setRoleDrafts] = useState<ClanRoleLabels>({});
  const [savingRoles, setSavingRoles] = useState(false);

  const [showAllUpgrades, setShowAllUpgrades] = useState(false);
  const [kickConfirmId, setKickConfirmId] = useState<string | null>(null);
  const [transferTarget, setTransferTarget] = useState<{ id: string; nick: string } | null>(null);
  const [transferring, setTransferring] = useState(false);
  const [busyMemberId, setBusyMemberId] = useState<string | null>(null);
  const [busyInviteId, setBusyInviteId] = useState<string | null>(null);

  useEffect(() => {
    if (!inClan && (clanView === 'hq' || clanView === 'roster')) {
      onSetClanView('browse');
    }
  }, [inClan, clanView, onSetClanView]);

  const mySyndicate = getPlayerSyndicateInfo(state);
  const clanLv = getClanLevelProgress(state.clanXp || 0);
  const myRoleId = getPlayerClanRoleId(state);
  const myRoleDef = getClanRoleDef(myRoleId);
  const clanRole = getPlayerClanRole(state);
  const roleLabels = state.customSyndicate?.roleLabels;
  const localRoster = getClanRoster(state, playerName, nowMs);
  const clanRoster: RemoteClanMember[] =
    liveRoster && liveRoster.length > 0
      ? liveRoster
      : localRoster.map((m) => ({
          ...m,
          roleId: myRoleId,
          isFounder: Boolean(state.customSyndicate?.isFounder),
          hidden: false,
        }));

  const localSyndicateRows = getSyndicateLeaderboard(state, nowMs);
  const directoryClans: RemoteClan[] =
    liveClans !== null && liveClans !== undefined
      ? liveClans
      : localSyndicateRows.map((c) => ({
          tag: c.tag,
          name: isEn ? c.enName : c.ruName,
          icon: c.icon,
          motto: state.customSyndicate?.motto || '',
          founderUserId: state.customSyndicate?.founderUserId || '',
          founderName: state.customSyndicate?.founderName || playerName,
          members: c.members,
          onlineCount: c.isPlayerSyndicate ? 1 : 0,
          teamPnl: c.teamPnl,
          totalPoints: 0,
          createdAt: new Date().toISOString(),
        }));

  const normalizedSearch = searchQuery.trim().toLowerCase();
  const filteredClans = normalizedSearch
    ? directoryClans.filter(
        (c) =>
          c.tag.toLowerCase().includes(normalizedSearch) ||
          c.name.toLowerCase().includes(normalizedSearch) ||
          c.founderName.toLowerCase().includes(normalizedSearch)
      )
    : directoryClans;

  const utcDaily = getUtcDayCountdown(nowMs);
  const whale = getWhaleWaveState(nowMs);

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (inClan || isOnCooldown || creatingClan) return;
    const ok = await onCreateSyndicate(customTag, customName, customIcon, customMotto);
    if (ok !== false) {
      setCustomTag('');
      setCustomName('');
      setCustomMotto('');
      onSetClanView('hq');
    }
  };

  const handleStartEditMotto = () => {
    setMottoDraft(state.customSyndicate?.motto || '');
    setEditingMotto(true);
  };

  const handleSaveMotto = async () => {
    if (!onUpdateClanMotto || savingMotto) return;
    setSavingMotto(true);
    const ok = await onUpdateClanMotto(mottoDraft.trim().slice(0, 120));
    setSavingMotto(false);
    if (ok) setEditingMotto(false);
  };

  const handleStartEditRoles = () => {
    const initial: ClanRoleLabels = {};
    for (const r of CLAN_ROLES) {
      initial[r.id] = roleLabels?.[r.id] || '';
    }
    setRoleDrafts(initial);
    setEditingRoles(true);
  };

  const handleSaveRoles = async () => {
    if (!onUpdateClanRoleNames || savingRoles) return;
    setSavingRoles(true);
    const cleaned: ClanRoleLabels = {};
    for (const r of CLAN_ROLES) {
      const val = (roleDrafts[r.id] || '').trim().slice(0, 22);
      if (val) cleaned[r.id] = val;
    }
    const ok = await onUpdateClanRoleNames(cleaned);
    setSavingRoles(false);
    if (ok) setEditingRoles(false);
  };

  const handleResetRoles = async () => {
    if (!onUpdateClanRoleNames || savingRoles) return;
    setSavingRoles(true);
    const ok = await onUpdateClanRoleNames({});
    setSavingRoles(false);
    if (ok) {
      setRoleDrafts({});
      setEditingRoles(false);
    }
  };

  const boughtUpgradesCount = CLAN_UPGRADES.filter((u) => Boolean(state.clanUpgrades[u.id])).length;
  const maxMembers = clanCapacityInfo?.maxMembers || getClanMaxMembers(clanLv.current.level);
  const deputyLimit = clanCapacityInfo?.deputyLimit || CLAN_ROLE_LIMITS.deputy;
  const officerLimit = clanCapacityInfo?.officerLimit || CLAN_ROLE_LIMITS.officer;
  const deputyCount =
    clanCapacityInfo?.deputyCount ??
    clanRoster.filter((m) => (m.roleId || (m.isFounder ? 'leader' : 'member')) === 'deputy').length;
  const officerCount =
    clanCapacityInfo?.officerCount ??
    clanRoster.filter((m) => (m.roleId || (m.isFounder ? 'leader' : 'member')) === 'officer').length;

  const visibleUpgrades = showAllUpgrades
    ? CLAN_UPGRADES
    : (() => {
        const unboughtUnlocked = CLAN_UPGRADES.filter(
          (u) => !state.clanUpgrades[u.id] && clanLv.current.level >= u.minLevel
        );
        const upcoming = CLAN_UPGRADES.filter(
          (u) => !state.clanUpgrades[u.id] && clanLv.current.level < u.minLevel
        );
        const owned = CLAN_UPGRADES.filter((u) => Boolean(state.clanUpgrades[u.id]));
        const picked = [...unboughtUnlocked, ...upcoming, ...owned].slice(0, 4);
        return picked;
      })();

  return (
    <div className="screen-enter space-y-3">
      {/* Active Clan or Free-Agent Hero Card */}
      <div
        data-tour="social-join"
        className={`rounded-2xl bg-[#0c101b] border p-3.5 space-y-3 ${
          inClan ? 'border-sky-500/35' : 'border-slate-800/90'
        }`}
      >
        <div className="flex items-start justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`w-11 h-11 rounded-xl border flex items-center justify-center text-2xl shrink-0 ${
                inClan
                  ? 'bg-sky-500/15 border-sky-400/40'
                  : 'bg-slate-900 border-slate-700/80'
              }`}
            >
              {mySyndicate.icon}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                {inClan && mySyndicate.tag && (
                  <span className="text-xs font-extrabold text-amber-300 font-mono-num">
                    [{mySyndicate.tag}]
                  </span>
                )}
                <span className="text-sm font-extrabold text-white truncate">
                  {isEn ? mySyndicate.enName : mySyndicate.ruName}
                </span>
              </div>
              <div className="flex items-center gap-1.5 mt-0.5 text-[11px] text-slate-400 flex-wrap">
                {inClan ? (
                  <>
                    <span className="text-sky-300 font-semibold">
                      {t.clanLevelLabel} {clanLv.current.level}/{CLAN_LEVELS.length} ·{' '}
                      {isEn ? clanLv.current.enTitle : clanLv.current.ruTitle}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="text-slate-200 font-semibold">
                      {myRoleDef.icon} {isEn ? clanRole.en : clanRole.ru}
                    </span>
                  </>
                ) : isOnCooldown ? (
                  <span className="text-amber-300 font-mono-num font-semibold">
                    {isEn
                      ? `Rejoin cooldown: ${cooldownText}`
                      : `Ожидание перед вступлением: ${cooldownText}`}
                  </span>
                ) : (
                  <span>
                    {isEn
                      ? 'Free agent · Join a player clan or found the next one'
                      : 'Свободный агент · Вступи в клан игроков или создай свой'}
                  </span>
                )}
              </div>
            </div>
          </div>

          {inClan && (
            <button
              type="button"
              onClick={onOpenClanChat}
              className="relative h-9 px-3 rounded-xl bg-indigo-600/25 hover:bg-indigo-600/35 border border-indigo-400/45 text-indigo-100 text-xs font-bold flex items-center gap-1.5 shrink-0 transition whitespace-nowrap"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>{t.openClanChatBtn}</span>
              {state.unreadClanChat && (
                <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
              )}
            </button>
          )}
        </div>

        {/* Clan XP Bar & Key Stats (when in a clan) */}
        {inClan && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-mono-num text-slate-400">
              <span>
                XP: <strong className="text-sky-300">{state.clanXp}</strong>
                {clanLv.next ? ` / ${clanLv.next.minXp}` : ' (MAX)'}
              </span>
              <span>
                {t.clanTreasuryLabel}:{' '}
                <strong className="text-emerald-400">{formatUsd(state.clanTreasury, 0)}</strong>
              </span>
            </div>
            <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-sky-400 via-indigo-400 to-emerald-400 transition-all"
                style={{ width: `${clanLv.progressPct}%` }}
              />
            </div>
          </div>
        )}

        {/* 24h Cooldown Banner when clanless */}
        {isOnCooldown && (
          <div className="rounded-xl bg-amber-950/30 border border-amber-500/35 px-3 py-2.5 flex items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 min-w-0 text-amber-100">
              <Clock className="w-4 h-4 text-amber-300 shrink-0" />
              <span className="leading-snug">
                {isEn
                  ? 'You left your previous clan. Wait 24h before joining or creating a new one.'
                  : 'Ты вышел из клана. Вступить в новый или создать свой можно через сутки.'}
              </span>
            </div>
            <span className="font-mono-num font-extrabold text-amber-300 shrink-0 whitespace-nowrap">
              {cooldownText}
            </span>
          </div>
        )}

      </div>

      {/* Clan Subtab Navigation Switcher */}
      <div className="grid grid-cols-4 gap-1.5 p-1 rounded-2xl bg-[#0c101b] border border-slate-800/90 shadow-sm">
        {inClan ? (
          <>
            <button
              type="button"
              onClick={() => onSetClanView('hq')}
              className={`h-9 px-2 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 ${
                clanView === 'hq'
                  ? 'bg-sky-500/20 text-sky-200 border border-sky-400/50 shadow-sm'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50 border border-transparent'
              }`}
            >
              <span>🏛️</span>
              <span>{isEn ? 'HQ' : 'Штаб'}</span>
            </button>
            <button
              type="button"
              onClick={() => onSetClanView('roster')}
              className={`h-9 px-2 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 ${
                clanView === 'roster'
                  ? 'bg-sky-500/20 text-sky-200 border border-sky-400/50 shadow-sm'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50 border border-transparent'
              }`}
            >
              <span>👥</span>
              <span className="truncate">{isEn ? 'Roster' : 'Состав'}</span>
              <span className="text-[10px] font-mono-num opacity-80">
                {clanRoster.length}/{maxMembers}
              </span>
            </button>
            <button
              type="button"
              onClick={() => onSetClanView('war')}
              className={`h-9 px-2 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 ${
                clanView === 'war'
                  ? 'bg-sky-500/20 text-sky-200 border border-sky-400/50 shadow-sm'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50 border border-transparent'
              }`}
            >
              <span>⚔️</span>
              <span>{isEn ? 'Wars' : 'Битвы'}</span>
            </button>
            <button
              type="button"
              onClick={() => onSetClanView('browse')}
              className={`h-9 px-2 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 ${
                clanView === 'browse'
                  ? 'bg-sky-500/20 text-sky-200 border border-sky-400/50 shadow-sm'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50 border border-transparent'
              }`}
            >
              <span>🏆</span>
              <span className="truncate">{isEn ? 'Clans' : 'Каталог'}</span>
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={() => onSetClanView('browse')}
              className={`col-span-2 h-9 px-2 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 ${
                clanView === 'browse'
                  ? 'bg-sky-500/20 text-sky-200 border border-sky-400/50 shadow-sm'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50 border border-transparent'
              }`}
            >
              <span>🏆</span>
              <span>{isEn ? 'Clan Directory' : 'Каталог кланов'}</span>
            </button>
            <button
              type="button"
              onClick={() => onSetClanView('war')}
              className={`col-span-2 h-9 px-2 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 ${
                clanView === 'war'
                  ? 'bg-sky-500/20 text-sky-200 border border-sky-400/50 shadow-sm'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50 border border-transparent'
              }`}
            >
              <span>⚔️</span>
              <span>{isEn ? 'Daily Tournament' : 'Турнир дня'}</span>
            </button>
          </>
        )}
      </div>

      {/* Pending Clan Invitations (shown when player is clanless and has invites) */}
      {!inClan && clanInvites.length > 0 && (
        <div className="rounded-2xl bg-indigo-950/35 border border-indigo-400/45 p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs font-bold text-indigo-100 flex items-center gap-1.5">
              <Mail className="w-4 h-4 text-amber-300 shrink-0" />
              <span>{isEn ? 'Clan invitations' : 'Приглашения в клан'}</span>
            </div>
            <span className="text-[11px] font-mono-num font-bold text-amber-300">
              {clanInvites.length}
            </span>
          </div>
          <div className="space-y-2">
            {clanInvites.map((inv) => {
              const busy = busyInviteId === inv.id;
              return (
                <div
                  key={inv.id}
                  className="rounded-xl bg-[#070a12]/90 border border-indigo-400/30 p-3 space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-xl shrink-0">{inv.clanIcon}</span>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-white truncate">
                          [{inv.clanTag}] {inv.clanName}
                        </div>
                        <div className="text-[10px] text-slate-400 truncate">
                          {isEn ? 'Invited by' : 'Пригласил'}{' '}
                          <strong className="text-indigo-200">{inv.inviterNick}</strong> ·{' '}
                          {inv.members} {isEn ? 'm.' : 'уч.'}
                        </div>
                      </div>
                    </div>
                  </div>
                  {inv.clanMotto && (
                    <p className="text-[11px] text-slate-300 leading-snug line-clamp-2">
                      {inv.clanMotto}
                    </p>
                  )}
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={busy || isOnCooldown}
                      onClick={async () => {
                        if (!onRespondClanInvite) return;
                        setBusyInviteId(inv.id);
                        await onRespondClanInvite(inv.id, true);
                        setBusyInviteId(null);
                        onSetClanView('hq');
                      }}
                      className="min-h-[36px] rounded-xl bg-emerald-600/25 hover:bg-emerald-600/35 border border-emerald-400/50 text-emerald-100 text-xs font-bold transition disabled:opacity-50"
                    >
                      {isOnCooldown
                        ? `⏳ ${cooldownText}`
                        : isEn
                          ? 'Accept'
                          : 'Принять'}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        if (!onRespondClanInvite) return;
                        setBusyInviteId(inv.id);
                        await onRespondClanInvite(inv.id, false);
                        setBusyInviteId(null);
                      }}
                      className="min-h-[36px] rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 text-xs font-bold transition disabled:opacity-50"
                    >
                      {isEn ? 'Decline' : 'Отклонить'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* SUBVIEW 1: CLAN HQ */}
      {clanView === 'hq' && (
        inClan ? (
          <div className="space-y-3">
            {/* Clan Motto & Bonuses Card */}
            <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3.5 space-y-2.5">
              {editingMotto ? (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span>{isEn ? 'Clan description (up to 120 chars)' : 'Описание клана (до 120 символов)'}</span>
                    <span className="font-mono-num">{mottoDraft.length}/120</span>
                  </div>
                  <textarea
                    rows={2}
                    maxLength={120}
                    value={mottoDraft}
                    onChange={(e) => setMottoDraft(e.target.value)}
                    placeholder={isEn ? 'Write clan description or rules...' : 'Напиши описание или правила клана...'}
                    className="w-full rounded-xl bg-[#070a12] border border-sky-500/50 px-3 py-2 text-xs text-white focus:outline-none focus:border-sky-400 resize-none"
                  />
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      disabled={savingMotto}
                      onClick={() => setEditingMotto(false)}
                      className="min-h-[34px] px-3 rounded-lg bg-slate-900 border border-slate-700 text-slate-300 text-xs font-bold"
                    >
                      {t.cancelBtn}
                    </button>
                    <button
                      type="button"
                      disabled={savingMotto}
                      onClick={handleSaveMotto}
                      className="min-h-[34px] px-3.5 rounded-lg bg-sky-600/30 hover:bg-sky-600/40 border border-sky-400/50 text-sky-100 text-xs font-bold disabled:opacity-50"
                    >
                      {savingMotto ? '...' : isEn ? 'Save' : 'Сохранить'}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex items-start justify-between gap-2">
                  <div className="text-xs text-slate-300 leading-relaxed min-w-0 break-words">
                    {isEn ? mySyndicate.enMotto : mySyndicate.ruMotto}
                  </div>
                  {myRoleDef.canEditMotto && onUpdateClanMotto && (
                    <button
                      type="button"
                      onClick={handleStartEditMotto}
                      className="h-7 px-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 hover:text-white text-[11px] font-semibold flex items-center gap-1 shrink-0 transition"
                    >
                      <Pencil className="w-3 h-3" />
                      <span>{isEn ? 'Edit' : 'Изм.'}</span>
                    </button>
                  )}
                </div>
              )}

              <div className="flex items-center gap-2 flex-wrap text-xs">
                <span className="text-emerald-300 font-semibold">
                  {isEn ? mySyndicate.bonusEn : mySyndicate.bonusRu}
                </span>
                {clanLv.current.pnlMultBonus > 0 && (
                  <>
                    <span className="text-slate-600" aria-hidden="true">·</span>
                    <span className="text-sky-300 font-semibold font-mono-num">
                      +{Math.round(clanLv.current.pnlMultBonus * 100)}% PnL (Lv.{clanLv.current.level})
                    </span>
                  </>
                )}
              </div>
            </div>

            {/* Donate to Clan Treasury */}
            <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="font-bold text-xs text-white flex items-center gap-1.5">
                  <Coins className="w-4 h-4 text-amber-300 shrink-0" />
                  <span>{t.clanDonateTitle}</span>
                </div>
                <span className="text-[11px] font-mono-num text-slate-400">
                  {t.clanContribLabel}:{' '}
                  <strong className="text-amber-300">{formatUsd(state.clanContribTotal, 0)}</strong>
                </span>
              </div>
              <div className="grid grid-cols-4 gap-2">
                {DONATE_PRESETS.map((amt) => {
                  const xpGain = Math.max(5, Math.round(amt * 0.6));
                  const canAfford = state.balance >= amt;
                  return (
                    <button
                      key={amt}
                      type="button"
                      disabled={!canAfford}
                      onClick={() => onContributeClan(amt)}
                      className={`min-h-[46px] px-2 py-1.5 rounded-xl border flex flex-col items-center justify-center transition ${
                        canAfford
                          ? 'bg-[#070a12] hover:bg-amber-500/15 border-slate-800 hover:border-amber-400/50 text-white active:scale-95'
                          : 'bg-[#070a12] border-slate-800/60 text-slate-500 opacity-55 cursor-not-allowed'
                      }`}
                    >
                      <span className="text-xs font-extrabold font-mono-num">${amt}</span>
                      <span className="text-[10px] font-mono-num text-sky-300">+{xpGain} XP</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Clan Roles & Leader Custom Titles */}
            <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="font-bold text-xs text-white flex items-center gap-1.5">
                  <Crown className="w-4 h-4 text-amber-300 shrink-0" />
                  <span>{isEn ? 'Clan Roles' : 'Роли клана'}</span>
                </div>
                {myRoleDef.canRenameRoles && onUpdateClanRoleNames && !editingRoles && (
                  <button
                    type="button"
                    onClick={handleStartEditRoles}
                    className="h-7 px-2.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 text-amber-200 text-[11px] font-bold flex items-center gap-1 transition"
                  >
                    <Pencil className="w-3 h-3" />
                    <span>{isEn ? 'Rename roles' : 'Названия ролей'}</span>
                  </button>
                )}
              </div>

              {editingRoles ? (
                <div className="space-y-2">
                  <p className="text-[11px] text-slate-400 leading-snug">
                    {isEn
                      ? 'Only the clan leader can rename role titles. Role permissions stay fixed.'
                      : 'Только глава клана может переименовывать роли (например, Заместитель → Полководец). Права ролей фиксированы.'}
                  </p>
                  <div className="space-y-1.5">
                    {CLAN_ROLES.map((r) => (
                      <div key={r.id} className="flex items-center gap-2">
                        <span className="w-6 text-center text-sm shrink-0">{r.icon}</span>
                        <input
                          type="text"
                          maxLength={22}
                          value={roleDrafts[r.id] ?? ''}
                          onChange={(e) =>
                            setRoleDrafts((prev) => ({ ...prev, [r.id]: e.target.value }))
                          }
                          placeholder={isEn ? r.defaultEn : r.defaultRu}
                          className="flex-1 h-9 rounded-xl bg-[#070a12] border border-slate-700 px-2.5 text-xs text-white focus:outline-none focus:border-amber-400"
                        />
                      </div>
                    ))}
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <button
                      type="button"
                      disabled={savingRoles}
                      onClick={handleResetRoles}
                      className="min-h-[34px] px-2.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-300 text-[11px] font-bold flex items-center gap-1"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>{isEn ? 'Reset' : 'Сброс'}</span>
                    </button>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={savingRoles}
                        onClick={() => setEditingRoles(false)}
                        className="min-h-[34px] px-3 rounded-lg bg-slate-900 border border-slate-700 text-slate-300 text-xs font-bold"
                      >
                        {t.cancelBtn}
                      </button>
                      <button
                        type="button"
                        disabled={savingRoles}
                        onClick={handleSaveRoles}
                        className="min-h-[34px] px-3.5 rounded-lg bg-amber-500/25 hover:bg-amber-500/35 border border-amber-400/50 text-amber-100 text-xs font-bold disabled:opacity-50"
                      >
                        {savingRoles ? '...' : isEn ? 'Save' : 'Сохранить'}
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-1.5">
                  {CLAN_ROLES.map((r) => {
                    const isMine = r.id === myRoleId;
                    const resolvedName = getClanRoleLabel(r.id, roleLabels, state.lang);
                    return (
                      <div
                        key={r.id}
                        className={`rounded-xl px-2.5 py-2 border flex items-start justify-between gap-2 ${
                          isMine
                            ? 'bg-sky-500/10 border-sky-400/40'
                            : 'bg-[#070a12] border-slate-800/80'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-white flex items-center gap-1.5">
                            <span>{r.icon}</span>
                            <span className="truncate">{resolvedName}</span>
                            {isMine && (
                              <span className="text-[10px] font-semibold text-sky-300">
                                ({isEn ? 'you' : 'ты'})
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-400 leading-snug mt-0.5">
                            {isEn ? r.enPerms : r.ruPerms}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Clan Upgrades (Compact 20-Level Milestones) */}
            <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="font-bold text-xs text-white flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>{t.clanBuffsTitle}</span>
                  <span className="text-[11px] font-mono-num text-slate-400 font-normal">
                    ({boughtUpgradesCount}/{CLAN_UPGRADES.length})
                  </span>
                </div>
                <span className="text-xs font-bold font-mono-num text-emerald-400">
                  {formatUsd(state.clanTreasury, 0)}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {visibleUpgrades.map((upg) => {
                  const bought = Boolean(state.clanUpgrades[upg.id]);
                  const levelMet = clanLv.current.level >= upg.minLevel;
                  const canBuy = !bought && levelMet && state.clanTreasury >= upg.costTreasury;
                  return (
                    <div
                      key={upg.id}
                      className={`rounded-xl p-3 border flex flex-col justify-between gap-2 ${
                        bought
                          ? 'bg-emerald-950/20 border-emerald-500/45'
                          : levelMet
                            ? 'bg-[#070a12] border-sky-500/30'
                            : 'bg-[#070a12] border-slate-800/80 opacity-85'
                      }`}
                    >
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-white truncate">
                            {upg.icon} {isEn ? upg.enName : upg.ruName}
                          </span>
                          <span className="text-[10px] font-mono-num text-slate-400 shrink-0">
                            Lv.{upg.minLevel}+
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-400 leading-snug">
                          {isEn ? upg.enDesc : upg.ruDesc}
                        </p>
                      </div>

                      {bought ? (
                        <div className="min-h-[34px] rounded-lg bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-xs font-bold flex items-center justify-center gap-1">
                          <Check className="w-3.5 h-3.5" />
                          <span>{t.ownedBadge}</span>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={!canBuy}
                          onClick={() => onBuyClanUpgrade(upg.id)}
                          className={`min-h-[34px] rounded-lg text-xs font-bold font-mono-num transition ${
                            canBuy
                              ? 'bg-sky-600/25 hover:bg-sky-600/35 border border-sky-400/45 text-sky-100'
                              : 'bg-slate-900 border border-slate-800 text-slate-500 cursor-not-allowed'
                          }`}
                        >
                          {!levelMet
                            ? `${t.clanLevelLabel} ${upg.minLevel}`
                            : `$${upg.costTreasury}`}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              {CLAN_UPGRADES.length > 4 && (
                <button
                  type="button"
                  onClick={() => setShowAllUpgrades((v) => !v)}
                  className="w-full min-h-[34px] rounded-xl bg-[#070a12] hover:bg-slate-900 border border-slate-800 text-slate-300 text-xs font-bold flex items-center justify-center gap-1.5 transition"
                >
                  {showAllUpgrades ? (
                    <>
                      <ChevronUp className="w-3.5 h-3.5" />
                      <span>{isEn ? 'Collapse upgrades' : 'Свернуть улучшения'}</span>
                    </>
                  ) : (
                    <>
                      <ChevronDown className="w-3.5 h-3.5" />
                      <span>
                        {isEn
                          ? `Show all milestones (${CLAN_UPGRADES.length}, Lv.1–${CLAN_LEVELS.length})`
                          : `Показать все улучшения (${CLAN_UPGRADES.length}, Lv.1–${CLAN_LEVELS.length})`}
                      </span>
                    </>
                  )}
                </button>
              )}
            </div>

            {/* Leave Current Clan Action */}
            <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3.5 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-200">
                  {isEn ? 'Leave current clan' : 'Покинуть клан'}
                </div>
                <p className="text-[11px] text-slate-400 leading-snug mt-0.5">
                  {isEn
                    ? 'After leaving, you must wait 24 hours before joining a new clan.'
                    : 'Чтобы сменить клан, сначала нужно выйти. Новый клан откроется через 24 часа.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setConfirmLeaveOpen(true)}
                className="min-h-[40px] px-3 rounded-xl bg-rose-950/40 hover:bg-rose-950/65 border border-rose-500/40 text-rose-200 text-xs font-bold flex items-center gap-1.5 shrink-0 transition active:scale-95 whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>{isEn ? 'Leave' : 'Выйти'}</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-5 text-center space-y-3">
            <div className="text-2xl">🚶</div>
            <div className="space-y-1">
              <div className="text-sm font-bold text-white">
                {isEn ? 'You are not in a clan' : 'Ты не состоишь в клане'}
              </div>
              <p className="text-xs text-slate-400 leading-relaxed max-w-sm mx-auto">
                {isOnCooldown
                  ? isEn
                    ? `Wait ${cooldownText} after leaving your previous clan before joining or founding a new one.`
                    : `После выхода из прошлого клана нужно подождать ещё ${cooldownText}, прежде чем вступить в новый.`
                  : isEn
                    ? 'Join a player-created clan or found your own to unlock treasury buffs and daily clan tournaments.'
                    : 'Вступи в клан игроков или создай свой за $50, чтобы открыть казну, баффы и клановый чат.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onSetClanView('browse')}
              className="min-h-[40px] px-4 rounded-xl bg-indigo-600/25 hover:bg-indigo-600/35 border border-indigo-400/45 text-indigo-100 text-xs font-bold inline-flex items-center gap-1.5 transition"
            >
              <Crown className="w-3.5 h-3.5" />
              <span>{isEn ? 'Find or Create Clan' : 'Найти или создать клан'}</span>
            </button>
          </div>
        )
      )}

      {/* SUBVIEW 2: CLAN ROSTER */}
      {clanView === 'roster' && (
        inClan ? (
          <div className="space-y-3">
            {/* Clan Roster Quotas and Slots Strip */}
            <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="font-bold text-xs text-white flex items-center gap-1.5">
                  <Users className="w-4 h-4 text-sky-400 shrink-0" />
                  <span>{isEn ? 'Hierarchy & Role Quotas' : 'Иерархия и квоты мест'}</span>
                </div>
                <span className="text-[11px] font-mono-num font-semibold text-sky-300">
                  {isEn ? 'Capacity: ' : 'Мест в клане: '}
                  <strong className="text-white">{clanRoster.length}</strong> / {maxMembers}
                </span>
              </div>
              <div className="grid grid-cols-4 gap-1.5 text-center text-[11px] font-mono-num">
                <div className="rounded-xl bg-[#070a12] border border-slate-800/80 p-2">
                  <div className="text-slate-400 text-[10px]">{isEn ? 'Leader' : 'Лидер'}</div>
                  <div className="font-bold text-amber-300">👑 1/1</div>
                </div>
                <div
                  className={`rounded-xl bg-[#070a12] border p-2 ${
                    deputyCount >= deputyLimit ? 'border-amber-500/40' : 'border-slate-800/80'
                  }`}
                >
                  <div className="text-slate-400 text-[10px]">{isEn ? 'Deputies' : 'Замы'}</div>
                  <div
                    className={`font-bold ${
                      deputyCount >= deputyLimit ? 'text-amber-400' : 'text-sky-300'
                    }`}
                  >
                    ⚔️ {deputyCount}/{deputyLimit}
                  </div>
                </div>
                <div
                  className={`rounded-xl bg-[#070a12] border p-2 ${
                    officerCount >= officerLimit ? 'border-amber-500/40' : 'border-slate-800/80'
                  }`}
                >
                  <div className="text-slate-400 text-[10px]">{isEn ? 'Officers' : 'Офицеры'}</div>
                  <div
                    className={`font-bold ${
                      officerCount >= officerLimit ? 'text-amber-400' : 'text-sky-300'
                    }`}
                  >
                    📣 {officerCount}/{officerLimit}
                  </div>
                </div>
                <div className="rounded-xl bg-[#070a12] border border-slate-800/80 p-2">
                  <div className="text-slate-400 text-[10px]">{isEn ? 'Level' : 'Уровень'}</div>
                  <div className="font-bold text-emerald-400">Lv.{clanLv.current.level}</div>
                </div>
              </div>
              <div className="text-[10px] text-slate-400 leading-tight">
                {isEn
                  ? 'Quotas: Leader (1), Deputies (max 2), Officers (max 5) are fixed. Total clan slots scale with Clan Level (25 → 50).'
                  : 'Квоты: Лидер (1), Замы (макс. 2), Офицеры (макс. 5) фиксированы. Общее число мест растёт с уровнем клана (25 → 50).'}
              </div>
            </div>

            <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="font-bold text-sm text-white">{t.clanRosterTitle}</div>
                <span className="text-xs font-mono-num text-slate-400">
                  {clanRoster.length} / {maxMembers} {isEn ? 'members' : 'уч.'}
                </span>
              </div>
              <div className="space-y-2">
                {clanRoster.map((m) => {
                  const canInspect = Boolean(onInspectPlayer && (m.isPlayer || /^\d+$/.test(m.id)));
                  const targetRoleId: ClanRoleId = m.roleId || (m.isFounder ? 'leader' : 'member');
                  const targetRoleDef = getClanRoleDef(targetRoleId);
                  const canManageTarget =
                    !m.isPlayer &&
                    !m.isFounder &&
                    /^\d+$/.test(m.id) &&
                    myRoleDef.rank > targetRoleDef.rank;
                  const assignableRoles = CLAN_ROLES.filter(
                    (r) => r.id !== 'leader' && r.rank < myRoleDef.rank
                  );
                  const showRolePicker =
                    canManageTarget &&
                    myRoleDef.canAssignRolesBelow &&
                    Boolean(onSetClanMemberRole) &&
                    assignableRoles.length > 0;
                  const showKickBtn =
                    canManageTarget && myRoleDef.canKickBelow && Boolean(onKickClanMember);
                  const showTransferBtn =
                    myRoleId === 'leader' &&
                    !m.isPlayer &&
                    /^\d+$/.test(m.id) &&
                    Boolean(onTransferClanLeader);
                  const isBusy = busyMemberId === m.id;
                  const confirmingKick = kickConfirmId === m.id;

                  return (
                    <div
                      key={m.id}
                      className={`rounded-xl border overflow-hidden ${
                        m.isPlayer
                          ? 'bg-emerald-500/10 border-emerald-500/45'
                          : 'bg-[#070a12] border-slate-800/80'
                      }`}
                    >
                      <button
                        type="button"
                        disabled={!canInspect}
                        onClick={() =>
                          onInspectPlayer?.({
                            id: m.id,
                            nick: m.nick,
                            avatar: m.avatar,
                            isPlayer: m.isPlayer,
                          })
                        }
                        className="w-full text-left flex items-center justify-between gap-2 px-3 py-2.5 transition hover:bg-white/[0.02] disabled:cursor-default"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="relative w-8 h-8 shrink-0">
                            <span className="w-8 h-8 rounded-lg bg-slate-900 border border-slate-700 overflow-hidden flex items-center justify-center">
                              <AvatarDisplay
                                avatar={m.isPlayer && state.profileHidden ? '🕵️' : m.avatar}
                                emojiClassName="text-base"
                              />
                            </span>
                            {m.isOnline && !(m.isPlayer && state.profileHidden) && (
                              <span
                                title={isEn ? 'Online' : 'Онлайн'}
                                className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-400 ring-2 ring-[#070a12]"
                              />
                            )}
                          </span>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 text-xs">
                              <span className="font-bold text-white truncate">
                                {m.isPlayer && state.profileHidden
                                  ? isEn
                                    ? 'Hidden Trader'
                                    : 'Скрытый трейдер'
                                  : m.nick}
                              </span>
                              {m.isPlayer && state.profileHidden && (
                                <EyeOff className="w-3 h-3 text-slate-400 shrink-0" />
                              )}
                              <span className="text-slate-600" aria-hidden="true">·</span>
                              <span className="text-[11px] text-sky-300 font-medium shrink-0">
                                {targetRoleDef.icon} {isEn ? m.roleEn : m.roleRu}
                              </span>
                            </div>
                            <div className="text-[10px] text-slate-400 font-mono-num mt-0.5">
                              {isEn ? 'Treasury:' : 'Взнос:'} {formatUsd(m.contrib, 0)}
                              {m.isOnline && !(m.isPlayer && state.profileHidden) && (
                                <span className="text-emerald-400 ml-1.5">
                                  · {isEn ? 'Online' : 'Онлайн'}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <div className="text-right font-mono-num">
                            <div
                              className={`text-xs font-bold ${
                                m.dailyPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
                              }`}
                            >
                              {m.dailyPnl >= 0 ? '+' : ''}
                              {formatUsd(m.dailyPnl, 0)}
                            </div>
                            <div className="text-[10px] text-slate-500">PnL</div>
                          </div>
                          {canInspect && <ChevronRight className="w-3.5 h-3.5 text-slate-500 shrink-0" />}
                        </div>
                      </button>

                      {(showRolePicker || showKickBtn || showTransferBtn) && (
                        <div className="px-3 py-2 bg-[#090d17] border-t border-slate-800/80 flex items-center justify-between gap-2 flex-wrap">
                          {showRolePicker ? (
                            <label className="flex items-center gap-1.5 text-[11px] text-slate-400">
                              <span>{isEn ? 'Role:' : 'Роль:'}</span>
                              <select
                                disabled={isBusy}
                                value={targetRoleId}
                                onChange={async (e) => {
                                  const nextRole = e.target.value as ClanRoleId;
                                  if (!onSetClanMemberRole || nextRole === targetRoleId) return;
                                  setBusyMemberId(m.id);
                                  await onSetClanMemberRole(m.id, nextRole);
                                  setBusyMemberId(null);
                                }}
                                className="h-7 rounded-lg bg-slate-900 border border-slate-700 px-2 text-[11px] font-semibold text-white focus:outline-none focus:border-sky-400 disabled:opacity-50"
                              >
                                {assignableRoles.map((r) => {
                                  const isDeputyFull =
                                    r.id === 'deputy' &&
                                    targetRoleId !== 'deputy' &&
                                    deputyCount >= deputyLimit;
                                  const isOfficerFull =
                                    r.id === 'officer' &&
                                    targetRoleId !== 'officer' &&
                                    officerCount >= officerLimit;
                                  const isBlocked = isDeputyFull || isOfficerFull;
                                  const quotaSuffix =
                                    r.id === 'deputy'
                                      ? ` (${deputyCount}/${deputyLimit})`
                                      : r.id === 'officer'
                                        ? ` (${officerCount}/${officerLimit})`
                                        : '';
                                  return (
                                    <option key={r.id} value={r.id} disabled={isBlocked}>
                                      {r.icon} {getClanRoleLabel(r.id, roleLabels, state.lang)}
                                      {quotaSuffix}
                                      {isBlocked ? (isEn ? ' (Full)' : ' (Лимит)') : ''}
                                    </option>
                                  );
                                })}
                              </select>
                            </label>
                          ) : (
                            <span />
                          )}

                          <div className="flex items-center gap-1.5 ml-auto">
                            {showTransferBtn && (
                              <button
                                type="button"
                                disabled={isBusy || transferring}
                                onClick={() => setTransferTarget({ id: m.id, nick: m.nick })}
                                className="h-7 px-2 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 text-amber-200 text-[11px] font-bold flex items-center gap-1 transition disabled:opacity-50"
                                title={isEn ? 'Transfer leadership' : 'Передать пост лидера'}
                              >
                                <Crown className="w-3 h-3 text-amber-300" />
                                <span>{isEn ? 'Make Leader' : 'Передать лидерство'}</span>
                              </button>
                            )}

                            {showKickBtn && (
                              confirmingKick ? (
                                <div className="flex items-center gap-1.5">
                                  <span className="text-[11px] text-rose-300 font-semibold">
                                    {isEn ? 'Kick?' : 'Кикнуть?'}
                                  </span>
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={async () => {
                                      if (!onKickClanMember) return;
                                      setBusyMemberId(m.id);
                                      await onKickClanMember(m.id, m.nick);
                                      setBusyMemberId(null);
                                      setKickConfirmId(null);
                                    }}
                                    className="h-7 px-2.5 rounded-lg bg-rose-600/35 hover:bg-rose-600/50 border border-rose-400/60 text-rose-100 text-[11px] font-bold disabled:opacity-50"
                                  >
                                    {isEn ? 'Yes' : 'Да'}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => setKickConfirmId(null)}
                                    className="h-7 px-2 rounded-lg bg-slate-900 border border-slate-700 text-slate-300 text-[11px] font-bold"
                                  >
                                    {t.cancelBtn}
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => setKickConfirmId(m.id)}
                                  className="h-7 px-2.5 rounded-lg bg-rose-950/45 hover:bg-rose-950/70 border border-rose-500/40 text-rose-200 text-[11px] font-bold flex items-center gap-1 transition disabled:opacity-50"
                                >
                                  <UserMinus className="w-3 h-3" />
                                  <span>{isEn ? 'Kick' : 'Кикнуть'}</span>
                                </button>
                              )
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        ) : (
          <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-5 text-center space-y-2">
            <div className="text-sm font-bold text-white">
              {isEn ? 'No clan roster' : 'Нет состава клана'}
            </div>
            <p className="text-xs text-slate-400">
              {isEn
                ? 'Join a player clan or found your own to see teammates and their daily tournament PnL.'
                : 'Вступи в клан или создай свой, чтобы видеть соклановцев и их вклад в турнир дня.'}
            </p>
          </div>
        )
      )}

      {/* SUBVIEW 3: WAR & TOURNAMENT */}
      {clanView === 'war' && (
        <div className="space-y-3">
          <div
            className={`rounded-2xl p-3.5 border space-y-2.5 ${
              whale.isActive
                ? 'bg-sky-950/35 border-sky-400/50'
                : 'bg-[#0c101b] border-slate-800/90'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-xl shrink-0">🐋</span>
                <div className="min-w-0">
                  <div className="text-sm font-bold text-white truncate">{t.whalePanelTitle}</div>
                  <div className="text-[11px] font-mono-num text-sky-300">
                    {whale.coinId} · {whale.direction === 'pump' ? '▲ Pump' : '▼ Dump'} · ~{whale.magnitudePct}%
                  </div>
                </div>
              </div>
              <div className="text-right shrink-0">
                <div className="text-[10px] text-slate-400">
                  {whale.isActive
                    ? isEn
                      ? 'Ends in'
                      : 'До конца'
                    : isEn
                      ? 'Starts in'
                      : 'Старт через'}
                </div>
                <div className="text-base font-extrabold text-amber-300 font-mono-num">
                  {formatMmSs(whale.secLeft)}
                </div>
              </div>
            </div>

            <p className="text-xs text-slate-300 leading-relaxed">
              {whale.isActive ? t.whalePanelActiveDesc : t.whalePanelWaitDesc}
            </p>

            <button
              type="button"
              onClick={() => onJumpToWhale(whale.coinId)}
              className="w-full min-h-[38px] rounded-xl bg-sky-600/25 hover:bg-sky-600/35 border border-sky-400/45 text-sky-100 text-xs font-bold flex items-center justify-center gap-1.5 transition"
            >
              <span>
                {isEn ? `Trade ${whale.coinId} Now` : `Открыть ${whale.coinId} на рынке`}
              </span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-sm font-bold text-white truncate">{t.dailyTournamentTitle}</div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  {inClan ? (
                    <>
                      {t.yourSyndicateLabel}:{' '}
                      <strong className="text-amber-300">
                        {mySyndicate.icon} [{mySyndicate.tag}]
                      </strong>{' '}
                      · {isEn ? 'Your PnL:' : 'Твой PnL:'}{' '}
                      <strong className={state.dailyTournamentPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                        {state.dailyTournamentPnl >= 0 ? '+' : ''}
                        {formatUsd(state.dailyTournamentPnl)}
                      </strong>
                    </>
                  ) : (
                    <span>
                      {isEn
                        ? 'Join or found a clan to earn daily tournament rewards'
                        : 'Вступи в клан или создай свой, чтобы участвовать в призах турнира дня'}
                    </span>
                  )}
                </div>
              </div>
              <div className="text-right shrink-0 font-mono-num">
                <div className="text-[10px] text-slate-400 flex items-center justify-end gap-1">
                  <Clock className="w-3 h-3" />
                  <span>{t.tournamentResetLabel}</span>
                </div>
                <div className="text-xs font-bold text-amber-300">{utcDaily.hhmmss}</div>
              </div>
            </div>

            {directoryClans.length === 0 ? (
              <div className="rounded-xl bg-[#070a12] border border-slate-800/80 px-3 py-4 text-center text-xs text-slate-400">
                {isEn
                  ? 'No player clans exist yet. Found the very first clan!'
                  : 'Кланов пока нет — первый клан ещё никто не создал!'}
              </div>
            ) : (
              <div className="space-y-2">
                {directoryClans.map((syn, idx) => {
                  const isMine = inClan && state.customSyndicate?.tag === syn.tag;
                  return (
                    <div
                      key={syn.tag}
                      className={`flex items-center justify-between rounded-xl px-3 py-2.5 border ${
                        isMine
                          ? 'bg-sky-500/10 border-sky-400/45'
                          : 'bg-[#070a12] border-slate-800/80'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="text-xs font-bold text-slate-400 w-5 font-mono-num">#{idx + 1}</span>
                        <span className="text-lg shrink-0">{syn.icon}</span>
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-white truncate">
                            [{syn.tag}] {syn.name}
                          </div>
                          <div className="text-[10px] text-slate-400 font-mono-num">
                            {syn.members} {isEn ? 'members' : 'уч.'}
                            {syn.onlineCount > 0 ? ` · ${syn.onlineCount} ${isEn ? 'online' : 'онлайн'}` : ''}
                            {idx < 3 ? ` · 🏆 $${idx === 0 ? 120 : idx === 1 ? 75 : 40}` : ''}
                          </div>
                        </div>
                      </div>
                      <span
                        className={`text-xs font-bold font-mono-num shrink-0 ${
                          syn.teamPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {syn.teamPnl >= 0 ? '+' : ''}
                        {formatUsd(syn.teamPnl, 0)}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUBVIEW 4: BROWSE PLAYER CLANS / FOUND NEW CLAN */}
      {clanView === 'browse' && (
        <div className="space-y-3">
          {inClan && (
            <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3 flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 min-w-0 text-slate-300">
                <Lock className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                <span className="leading-snug">
                  {isEn
                    ? 'To switch or create a new clan, leave your current clan first (24h cooldown).'
                    : 'Чтобы сменить или создать другой клан, сначала выйди из текущего (ожидание 24ч).'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setConfirmLeaveOpen(true)}
                className="min-h-[34px] px-2.5 rounded-lg bg-rose-950/40 hover:bg-rose-950/65 border border-rose-500/40 text-rose-200 text-[11px] font-bold shrink-0 whitespace-nowrap transition"
              >
                {isEn ? 'Leave' : 'Выйти'}
              </button>
            </div>
          )}

          {/* Create Clan Form (highlighted when clanless) */}
          {!inClan && (
            <form
              onSubmit={handleCreateSubmit}
              className="rounded-2xl bg-[#0c101b] border border-amber-500/35 p-3.5 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-bold text-amber-200 flex items-center gap-1.5">
                  <Crown className="w-4 h-4 text-amber-300 shrink-0" />
                  <span>{isEn ? 'Found a Clan ($50)' : 'Создать клан ($50)'}</span>
                </div>
                <span className="text-[11px] font-mono-num text-emerald-300">
                  {isEn ? '+$50 to treasury' : '+$50 в казну'}
                </span>
              </div>

              <div className="grid grid-cols-6 sm:grid-cols-8 gap-1.5">
                {CLAN_ICONS.map((ic) => (
                  <button
                    key={ic}
                    type="button"
                    disabled={isOnCooldown || creatingClan}
                    onClick={() => setCustomIcon(ic)}
                    className={`h-9 rounded-lg border text-base flex items-center justify-center transition disabled:opacity-45 ${
                      customIcon === ic
                        ? 'bg-amber-500/25 border-amber-400'
                        : 'bg-slate-900 border-slate-800 hover:border-slate-600'
                    }`}
                  >
                    {ic}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-12 gap-2">
                <input
                  type="text"
                  maxLength={4}
                  disabled={isOnCooldown || creatingClan}
                  value={customTag}
                  onChange={(e) => setCustomTag(e.target.value.toUpperCase())}
                  placeholder={t.customSyndicateTagPh}
                  className="col-span-4 h-10 rounded-xl bg-slate-900 border border-slate-700 px-2.5 text-xs font-mono-num font-bold text-white uppercase focus:outline-none focus:border-amber-400 disabled:opacity-45"
                />
                <input
                  type="text"
                  maxLength={20}
                  disabled={isOnCooldown || creatingClan}
                  value={customName}
                  onChange={(e) => setCustomName(e.target.value)}
                  placeholder={t.customSyndicateNamePh}
                  className="col-span-8 h-10 rounded-xl bg-slate-900 border border-slate-700 px-3 text-xs text-white focus:outline-none focus:border-amber-400 disabled:opacity-45"
                />
              </div>

              <input
                type="text"
                maxLength={120}
                disabled={isOnCooldown || creatingClan}
                value={customMotto}
                onChange={(e) => setCustomMotto(e.target.value)}
                placeholder={isEn ? 'Clan description (optional, up to 120 chars)' : 'Описание клана (необязательно, до 120 символов)'}
                className="w-full h-9 rounded-xl bg-slate-900 border border-slate-800 px-3 text-xs text-slate-200 focus:outline-none focus:border-amber-400 disabled:opacity-45"
              />

              <button
                type="submit"
                disabled={
                  isOnCooldown ||
                  creatingClan ||
                  state.balance < 50 ||
                  customTag.trim().length < 2 ||
                  customName.trim().length < 2
                }
                className="w-full min-h-[40px] rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/45 text-amber-100 text-xs font-bold transition disabled:opacity-45 font-mono-num"
              >
                {isOnCooldown
                  ? `⏳ ${cooldownText}`
                  : creatingClan
                    ? isEn
                      ? 'Creating...'
                      : 'Создаём...'
                    : state.balance < 50
                      ? isEn
                        ? 'Need $50 balance'
                        : 'Нужно $50 на балансе'
                      : t.createSyndicateBtn}
              </button>
            </form>
          )}

          {/* Player-Created Clans Directory */}
          <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="font-bold text-xs text-white flex items-center gap-1.5">
                <Users className="w-4 h-4 text-sky-400 shrink-0" />
                <span>{isEn ? 'Player Clans' : 'Кланы игроков'}</span>
              </div>
              <span className="text-[11px] font-mono-num text-slate-400">
                {directoryClans.length}
              </span>
            </div>

            {directoryClans.length > 3 && (
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={isEn ? 'Search by tag or name...' : 'Поиск по тегу или названию...'}
                  className="w-full h-9 rounded-xl bg-[#070a12] border border-slate-800 pl-8 pr-3 text-xs text-white focus:outline-none focus:border-sky-400"
                />
              </div>
            )}

            {filteredClans.length === 0 ? (
              <div className="rounded-xl bg-[#070a12] border border-slate-800/80 px-4 py-6 text-center space-y-1.5">
                <div className="text-2xl">🏴</div>
                <div className="text-xs font-bold text-slate-200">
                  {directoryClans.length === 0
                    ? isEn
                      ? 'No clans created yet'
                      : 'Кланов пока нет'
                    : isEn
                      ? 'Nothing found'
                      : 'Ничего не найдено'}
                </div>
                <p className="text-[11px] text-slate-400 leading-relaxed max-w-xs mx-auto">
                  {directoryClans.length === 0
                    ? isEn
                      ? 'All clans are created by players. Be the first to claim a legendary tag above!'
                      : 'Все кланы создают сами игроки — первый клан пока свободен. Займи лучший тег выше!'
                    : isEn
                      ? 'Try a different tag or clan name.'
                      : 'Попробуй другой тег или название.'}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {filteredClans.map((syn) => {
                  const isJoined = inClan && state.customSyndicate?.tag === syn.tag;
                  const clanLevel = syn.level || 1;
                  const clanMax = syn.maxMembers || getClanMaxMembers(clanLevel);
                  const isFull = !isJoined && syn.members >= clanMax;
                  const blocked = isJoined || inClan || isOnCooldown || isFull || joiningTag === syn.tag;
                  return (
                    <div
                      key={syn.tag}
                      className={`rounded-xl p-3 border flex flex-col justify-between gap-2.5 ${
                        isJoined
                          ? 'bg-emerald-950/20 border-emerald-500/45'
                          : 'bg-[#070a12] border-slate-800/80'
                      }`}
                    >
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-white truncate">
                            {syn.icon} [{syn.tag}] {syn.name}
                          </span>
                          <span className="text-[10px] font-mono-num text-slate-400 shrink-0">
                            <span className="text-sky-300 font-bold mr-1">Lv.{clanLevel}</span>
                            <span className={syn.members >= clanMax ? 'text-amber-400 font-bold' : ''}>
                              {syn.members}/{clanMax}
                            </span>{' '}
                            {isEn ? 'm.' : 'уч.'}
                            {syn.onlineCount > 0 && (
                              <span className="text-emerald-400 ml-1">· {syn.onlineCount} ●</span>
                            )}
                          </span>
                        </div>
                        {syn.motto ? (
                          <p className="text-[11px] text-slate-400 leading-snug line-clamp-2">{syn.motto}</p>
                        ) : (
                          <p className="text-[11px] text-emerald-300/90 font-semibold">
                            {isEn ? '+12% tournament PnL on all trades' : '+12% к турнирному PnL по всем сделкам'}
                          </p>
                        )}
                        <div className="flex items-center justify-between text-[10px] text-slate-400 font-mono-num">
                          <span className="truncate">
                            👑 {syn.founderName || 'CryptoBum'}
                          </span>
                          <span className={syn.teamPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                            {syn.teamPnl >= 0 ? '+' : ''}
                            {formatUsd(syn.teamPnl, 0)}
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={blocked}
                        onClick={() => {
                          onJoinSyndicate({
                            tag: syn.tag,
                            name: syn.name,
                            icon: syn.icon,
                            motto: syn.motto,
                            founderUserId: syn.founderUserId,
                            founderName: syn.founderName,
                            isFounder: false,
                          });
                          onSetClanView('hq');
                        }}
                        className={`min-h-[38px] rounded-xl text-xs font-bold transition ${
                          isJoined
                            ? 'bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 cursor-default'
                            : blocked
                              ? 'bg-slate-900 border border-slate-800 text-slate-500 cursor-not-allowed font-mono-num'
                              : 'bg-indigo-600/25 hover:bg-indigo-600/35 border border-indigo-400/45 text-indigo-100'
                        }`}
                      >
                        {isJoined
                          ? t.joinedBadge
                          : isFull
                            ? (isEn ? '🚫 Full clan' : '🚫 Мест нет')
                            : joiningTag === syn.tag
                              ? isEn
                                ? 'Joining...'
                                : 'Вступаем...'
                              : inClan
                                ? isEn
                                  ? 'Leave current clan first'
                                  : 'Сначала выйди из клана'
                                : isOnCooldown
                                  ? `⏳ ${cooldownText}`
                                  : t.joinBtn}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmLeaveOpen}
        title={isEn ? 'Leave current clan?' : 'Выйти из текущего клана?'}
        body={
          isEn
            ? 'You will lose active clan perks and treasury progress. You can join or create a new clan only after 24 hours.'
            : 'Ты потеряешь текущие клановые бонусы и прогресс казны. Вступить в новый клан или создать свой можно будет только через 24 часа.'
        }
        confirmLabel={isEn ? 'Leave clan' : 'Выйти из клана'}
        cancelLabel={t.cancelBtn}
        onConfirm={() => {
          setConfirmLeaveOpen(false);
          onLeaveSyndicate();
          onSetClanView('browse');
        }}
        onCancel={() => setConfirmLeaveOpen(false)}
      />

      <ConfirmDialog
        open={Boolean(transferTarget)}
        title={isEn ? 'Transfer Leadership?' : 'Передать пост лидера клана?'}
        body={
          isEn
            ? `Are you sure you want to transfer clan leadership to ${transferTarget?.nick}? You will step down to Deputy, and they will become the Clan Leader.`
            : `Ты действительно хочешь передать пост лидера клана игроку ${transferTarget?.nick}? Ты перейдёшь на роль Заместителя, а он станет полноправным лидером клана.`
        }
        confirmLabel={
          transferring
            ? isEn
              ? 'Transferring...'
              : 'Передаём...'
            : isEn
              ? 'Transfer Leader'
              : 'Передать лидерство'
        }
        cancelLabel={t.cancelBtn}
        onConfirm={async () => {
          if (!transferTarget || !onTransferClanLeader || transferring) return;
          setTransferring(true);
          await onTransferClanLeader(transferTarget.id, transferTarget.nick);
          setTransferring(false);
          setTransferTarget(null);
        }}
        onCancel={() => {
          if (!transferring) setTransferTarget(null);
        }}
      />
    </div>
  );
};
