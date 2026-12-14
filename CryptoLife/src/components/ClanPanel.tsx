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
  Megaphone,
  Trash2,
  Bell,
  AlertTriangle,
  X,
} from 'lucide-react';
import {
  CLAN_ICONS,
  CLAN_LEVELS,
  CLAN_MAX_RESEARCH_NODES,
  CLAN_RESEARCH_BRANCHES,
  CLAN_ROLES,
  CLAN_ROLE_ICON_CHOICES,
  CLAN_ROLE_LIMITS,
  CLAN_UPGRADES,
  CLAN_WEEKLY_CONTRACTS,
  getClanMaxMembers,
  I18N,
} from '../data/gameData';
import { ConfirmDialog } from './ConfirmDialog';
import { AvatarDisplay } from './AvatarDisplay';
import type {
  ClanResearchBranchId,
  ClanRoleIcons,
  ClanRoleId,
  ClanRoleLabels,
  ClanSubtab,
  ClanWeeklyContractId,
  ClanWeeklyContractsProgress,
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
  getClanResearchTotalSummary,
  getClanRoleDef,
  getClanRoleIcon,
  getClanRoleLabel,
  getClanRoster,
  getMsUntilNextWeek,
  getPlayerClanRole,
  getPlayerClanRoleId,
  getPlayerSyndicateInfo,
  getSyndicateLeaderboard,
  getUtcDayCountdown,
  getWhaleWaveState,
  hasClan,
  hasUnreadClanAnnouncement,
  markClanAnnouncementRead,
} from '../utils/gameEngine';
import { getClanUpgradeChips, STAT_CHIP_CLASS } from '../utils/statChips';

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
  weeklyContracts?: ClanWeeklyContractsProgress | null;
  clanInvites?: ClanInviteRow[];
  creatingClan?: boolean;
  joiningTag?: string | null;
  onJoinSyndicate: (clan: CustomSyndicate) => void;
  onLeaveSyndicate: () => void;
  onCreateSyndicate: (tag: string, name: string, icon: string, motto?: string) => Promise<boolean> | boolean | void;
  onContributeClan: (amountUsd: number) => void;
  onClaimWeeklyContract?: (contractId: ClanWeeklyContractId) => Promise<boolean> | void;
  onBuyClanUpgrade: (upgradeId: string) => void;
  onResetClanResearch?: () => void;
  onSendGlobalClanRecruitment?: (customText: string) => boolean;
  onOpenClanChat: () => void;
  onJumpToWhale: (coinId: CoinId) => void;
  onInspectPlayer?: (player: {
    id: string;
    nick: string;
    avatar: string;
    isPlayer: boolean;
    isOnline?: boolean;
  }) => void;
  onRespondClanInvite?: (inviteId: string, accept: boolean) => Promise<void> | void;
  onUpdateClanMotto?: (motto: string) => Promise<boolean>;
  onUpdateClanAnnouncement?: (announcement: string) => Promise<boolean>;
  onKickClanMember?: (targetUserId: string, nick: string) => Promise<boolean>;
  onSetClanMemberRole?: (targetUserId: string, role: ClanRoleId) => Promise<boolean>;
  onTransferClanLeader?: (targetUserId: string, targetNick: string) => Promise<boolean>;
  onUpdateClanRoleNames?: (labels: ClanRoleLabels) => Promise<boolean>;
  onDisbandClan?: (confirmTag: string) => Promise<boolean>;
}

const DONATE_PRESETS = [25, 50, 100, 250];
const TIER_ROMAN = ['I', 'II', 'III', 'IV', 'V'] as const;

export const ClanPanel: React.FC<ClanPanelProps> = ({
  state,
  playerName,
  nowMs,
  clanView,
  onSetClanView,
  liveClans,
  liveRoster,
  clanCapacityInfo,
  weeklyContracts,
  clanInvites = [],
  creatingClan = false,
  joiningTag = null,
  onJoinSyndicate,
  onLeaveSyndicate,
  onCreateSyndicate,
  onContributeClan,
  onClaimWeeklyContract,
  onBuyClanUpgrade,
  onResetClanResearch,
  onSendGlobalClanRecruitment,
  onOpenClanChat,
  onJumpToWhale,
  onInspectPlayer,
  onRespondClanInvite,
  onUpdateClanMotto,
  onUpdateClanAnnouncement,
  onKickClanMember,
  onSetClanMemberRole,
  onTransferClanLeader,
  onUpdateClanRoleNames,
  onDisbandClan,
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
  const [disbandModalOpen, setDisbandModalOpen] = useState(false);
  const [disbandTagInput, setDisbandTagInput] = useState('');
  const [disbanding, setDisbanding] = useState(false);

  // Clan management UI state
  const [editingMotto, setEditingMotto] = useState(false);
  const [mottoDraft, setMottoDraft] = useState('');
  const [savingMotto, setSavingMotto] = useState(false);

  const [editingAnnouncement, setEditingAnnouncement] = useState(false);
  const [announcementDraft, setAnnouncementDraft] = useState('');
  const [savingAnnouncement, setSavingAnnouncement] = useState(false);

  const [rolesExpanded, setRolesExpanded] = useState(false);
  const [editingRoles, setEditingRoles] = useState(false);
  const [roleDrafts, setRoleDrafts] = useState<ClanRoleLabels>({});
  const [roleIconDrafts, setRoleIconDrafts] = useState<ClanRoleIcons>({});
  const [openIconPickerRole, setOpenIconPickerRole] = useState<ClanRoleId | null>(null);
  const [savingRoles, setSavingRoles] = useState(false);

  // Clan Research Tree UI state
  const [selectedBranch, setSelectedBranch] = useState<ClanResearchBranchId>('trading');
  const [confirmResetResearchOpen, setConfirmResetResearchOpen] = useState(false);
  const [claimingContractId, setClaimingContractId] = useState<ClanWeeklyContractId | null>(null);

  // Global Chat Recruitment UI state
  const [recruitTextDraft, setRecruitTextDraft] = useState('');
  const [recruitCooldownUntilMs, setRecruitCooldownUntilMs] = useState(0);
  const [recruitExpanded, setRecruitExpanded] = useState(false);

  const [kickConfirmId, setKickConfirmId] = useState<string | null>(null);
  const [transferTarget, setTransferTarget] = useState<{ id: string; nick: string } | null>(null);
  const [transferring, setTransferring] = useState(false);
  const [busyMemberId, setBusyMemberId] = useState<string | null>(null);
  const [busyInviteId, setBusyInviteId] = useState<string | null>(null);

  useEffect(() => {
    if (!inClan && (clanView === 'hq' || clanView === 'research' || clanView === 'roster')) {
      onSetClanView('browse');
    }
  }, [inClan, clanView, onSetClanView]);

  const mySyndicate = getPlayerSyndicateInfo(state);
  const clanLv = getClanLevelProgress(state.clanXp || 0);
  const myRoleId = getPlayerClanRoleId(state);
  const myRoleDef = getClanRoleDef(myRoleId);
  const clanRole = getPlayerClanRole(state);
  const roleLabels = state.customSyndicate?.roleLabels;
  const myRoleIcon = getClanRoleIcon(myRoleId, roleLabels);
  const currentAnnouncement = (roleLabels?.__announcement || '').trim();
  const announcementBy = (roleLabels?.__announcementBy || '').trim();
  const canManageResearch = myRoleId === 'leader' || myRoleId === 'deputy';
  const researchSummary = getClanResearchTotalSummary(state);

  const [annReadRev, setAnnReadRev] = useState(0);
  useEffect(() => {
    const onRead = () => setAnnReadRev((n) => n + 1);
    window.addEventListener('clan-announcement-read', onRead);
    return () => window.removeEventListener('clan-announcement-read', onRead);
  }, []);
  const isAnnouncementUnread = annReadRev >= 0 && hasUnreadClanAnnouncement(state);
  const handleMarkAnnouncementRead = () => {
    markClanAnnouncementRead(state);
    setAnnReadRev((n) => n + 1);
  };

  useEffect(() => {
    if (!inClan || !mySyndicate.tag) return;
    setRecruitTextDraft((prev) => {
      if (prev.trim().length > 0) return prev;
      return isEn
        ? `Recruiting active traders into ${mySyndicate.enName}! Treasury buffs & daily wars — tap Join!`
        : `Набираем активных трейдеров в ${mySyndicate.ruName}! Казна, наука и турниры — жми «Вступить»!`;
    });
  }, [inClan, mySyndicate.tag, mySyndicate.enName, mySyndicate.ruName, isEn]);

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

  const handleStartEditAnnouncement = () => {
    setAnnouncementDraft(currentAnnouncement);
    setEditingAnnouncement(true);
  };

  const handleSaveAnnouncement = async (clear = false) => {
    if (!onUpdateClanAnnouncement || savingAnnouncement) return;
    setSavingAnnouncement(true);
    const nextText = clear ? '' : announcementDraft.trim().slice(0, 180);
    const ok = await onUpdateClanAnnouncement(nextText);
    setSavingAnnouncement(false);
    if (ok) {
      if (clear) setAnnouncementDraft('');
      setEditingAnnouncement(false);
      setTimeout(() => {
        markClanAnnouncementRead(state);
        setAnnReadRev((n) => n + 1);
      }, 60);
    }
  };

  const handleStartEditRoles = () => {
    const initialNames: ClanRoleLabels = {};
    const initialIcons: ClanRoleIcons = {};
    for (const r of CLAN_ROLES) {
      initialNames[r.id] = roleLabels?.[r.id] || '';
      initialIcons[r.id] = roleLabels?.__icons?.[r.id] || r.icon;
    }
    setRoleDrafts(initialNames);
    setRoleIconDrafts(initialIcons);
    setOpenIconPickerRole(null);
    setRolesExpanded(true);
    setEditingRoles(true);
  };

  const handleSaveRoles = async () => {
    if (!onUpdateClanRoleNames || savingRoles) return;
    setSavingRoles(true);
    const cleaned: ClanRoleLabels = {};
    const cleanedIcons: ClanRoleIcons = {};
    for (const r of CLAN_ROLES) {
      const val = (roleDrafts[r.id] || '').trim().slice(0, 22);
      if (val) cleaned[r.id] = val;
      const ic = (roleIconDrafts[r.id] || '').trim().slice(0, 8);
      if (ic && ic !== r.icon) {
        cleanedIcons[r.id] = ic;
      }
    }
    if (Object.keys(cleanedIcons).length > 0) {
      cleaned.__icons = cleanedIcons;
    }
    if (currentAnnouncement) {
      cleaned.__announcement = currentAnnouncement;
      if (announcementBy) cleaned.__announcementBy = announcementBy;
      if (roleLabels?.__announcementAt) cleaned.__announcementAt = roleLabels.__announcementAt;
    }
    if (roleLabels?.__research && roleLabels.__research.length > 0) {
      cleaned.__research = roleLabels.__research;
    }
    const ok = await onUpdateClanRoleNames(cleaned);
    setSavingRoles(false);
    if (ok) {
      setOpenIconPickerRole(null);
      setEditingRoles(false);
    }
  };

  const handleResetRoles = async () => {
    if (!onUpdateClanRoleNames || savingRoles) return;
    setSavingRoles(true);
    const preserved: ClanRoleLabels = {};
    if (currentAnnouncement) {
      preserved.__announcement = currentAnnouncement;
      if (announcementBy) preserved.__announcementBy = announcementBy;
      if (roleLabels?.__announcementAt) preserved.__announcementAt = roleLabels.__announcementAt;
    }
    if (roleLabels?.__research && roleLabels.__research.length > 0) {
      preserved.__research = roleLabels.__research;
    }
    const ok = await onUpdateClanRoleNames(preserved);
    setSavingRoles(false);
    if (ok) {
      setRoleDrafts({});
      setRoleIconDrafts({});
      setOpenIconPickerRole(null);
      setEditingRoles(false);
    }
  };

  const recruitCooldownSecLeft = Math.max(0, Math.ceil((recruitCooldownUntilMs - nowMs) / 1000));
  const handleSendRecruitToGlobalChat = () => {
    if (!onSendGlobalClanRecruitment || !canManageResearch || recruitCooldownSecLeft > 0) return;
    const ok = onSendGlobalClanRecruitment(recruitTextDraft);
    if (ok) {
      setRecruitCooldownUntilMs(Date.now() + 30_000);
    }
  };

  const boughtUpgrades = CLAN_UPGRADES.filter((u) => Boolean(state.clanUpgrades[u.id]));
  const boughtUpgradesCount = boughtUpgrades.length;
  const totalSpentOnResearch = boughtUpgrades.reduce((acc, u) => acc + u.costTreasury, 0);
  const researchRefundAmount = Math.floor(totalSpentOnResearch * 0.5);
  const researchLimitReached = boughtUpgradesCount >= CLAN_MAX_RESEARCH_NODES;

  const maxMembers = clanCapacityInfo?.maxMembers || getClanMaxMembers(clanLv.current.level);
  const deputyLimit = clanCapacityInfo?.deputyLimit || CLAN_ROLE_LIMITS.deputy;
  const officerLimit = clanCapacityInfo?.officerLimit || CLAN_ROLE_LIMITS.officer;
  const deputyCount =
    clanCapacityInfo?.deputyCount ??
    clanRoster.filter((m) => (m.roleId || (m.isFounder ? 'leader' : 'member')) === 'deputy').length;
  const officerCount =
    clanCapacityInfo?.officerCount ??
    clanRoster.filter((m) => (m.roleId || (m.isFounder ? 'leader' : 'member')) === 'officer').length;

  const activeBranchDef =
    CLAN_RESEARCH_BRANCHES.find((b) => b.id === selectedBranch) || CLAN_RESEARCH_BRANCHES[0];
  const activeBranchNodes = CLAN_UPGRADES.filter((u) => u.branch === activeBranchDef.id).sort(
    (a, b) => a.tier - b.tier
  );

  return (
    <div className="screen-enter space-y-2.5">
      {/* Active Clan or Free-Agent Hero Card */}
      <div
        data-tour="social-join"
        className={`rounded-2xl bg-[#0c101b] border p-3 space-y-2.5 ${
          inClan ? 'border-sky-500/35' : 'border-slate-800/90'
        }`}
      >
        <div className="flex items-start justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`w-10 h-10 rounded-xl border flex items-center justify-center text-xl shrink-0 ${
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
                      {myRoleIcon} {isEn ? clanRole.en : clanRole.ru}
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
          <div className="space-y-1">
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
          <div className="rounded-xl bg-amber-950/30 border border-amber-500/35 px-3 py-2 flex items-center justify-between gap-2 text-xs">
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
      <div
        className={`grid ${
          inClan ? 'grid-cols-5' : 'grid-cols-4'
        } gap-1 p-1 rounded-2xl bg-[#0c101b] border border-slate-800/90 shadow-sm`}
      >
        {inClan ? (
          <>
            <button
              type="button"
              onClick={() => onSetClanView('hq')}
              className={`relative py-1.5 px-1 rounded-xl transition flex flex-col items-center justify-center gap-0.5 ${
                clanView === 'hq'
                  ? 'bg-sky-500/20 text-sky-200 border border-sky-400/50 shadow-sm'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50 border border-transparent'
              }`}
            >
              <span className="text-sm leading-none">🏛️</span>
              <span className="text-[11px] font-bold leading-none whitespace-nowrap">
                {isEn ? 'HQ' : 'Штаб'}
              </span>
              {isAnnouncementUnread && (
                <span
                  title={isEn ? 'Unread clan announcement!' : 'Новое объявление клана!'}
                  className="absolute top-1 right-1.5 w-2 h-2 rounded-full bg-amber-400 ring-2 ring-[#0c101b]"
                />
              )}
            </button>
            <button
              type="button"
              onClick={() => onSetClanView('research')}
              className={`py-1.5 px-1 rounded-xl transition flex flex-col items-center justify-center gap-0.5 ${
                clanView === 'research'
                  ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/50 shadow-sm'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50 border border-transparent'
              }`}
            >
              <span className="text-sm leading-none">🧬</span>
              <span className="text-[11px] font-bold leading-none whitespace-nowrap">
                {isEn ? 'Tech' : 'Наука'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => onSetClanView('roster')}
              className={`py-1.5 px-1 rounded-xl transition flex flex-col items-center justify-center gap-0.5 ${
                clanView === 'roster'
                  ? 'bg-sky-500/20 text-sky-200 border border-sky-400/50 shadow-sm'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50 border border-transparent'
              }`}
            >
              <span className="text-sm leading-none">👥</span>
              <span className="text-[11px] font-bold leading-none whitespace-nowrap">
                {isEn ? 'Roster' : 'Состав'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => onSetClanView('war')}
              className={`py-1.5 px-1 rounded-xl transition flex flex-col items-center justify-center gap-0.5 ${
                clanView === 'war'
                  ? 'bg-sky-500/20 text-sky-200 border border-sky-400/50 shadow-sm'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50 border border-transparent'
              }`}
            >
              <span className="text-sm leading-none">⚔️</span>
              <span className="text-[11px] font-bold leading-none whitespace-nowrap">
                {isEn ? 'Wars' : 'Битвы'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => onSetClanView('browse')}
              className={`py-1.5 px-1 rounded-xl transition flex flex-col items-center justify-center gap-0.5 ${
                clanView === 'browse'
                  ? 'bg-sky-500/20 text-sky-200 border border-sky-400/50 shadow-sm'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50 border border-transparent'
              }`}
            >
              <span className="text-sm leading-none">🏆</span>
              <span className="text-[11px] font-bold leading-none whitespace-nowrap">
                {isEn ? 'Clans' : 'Кланы'}
              </span>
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

      {/* Unread Clan Announcement Alert Banner (shown on non-HQ subtabs so players never miss it) */}
      {inClan && isAnnouncementUnread && clanView !== 'hq' && (
        <button
          type="button"
          onClick={() => onSetClanView('hq')}
          className="w-full rounded-2xl bg-amber-950/45 hover:bg-amber-950/65 border border-amber-400/60 px-3 py-2.5 flex items-center justify-between gap-2 text-left transition shadow-sm"
        >
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-7 h-7 rounded-xl bg-amber-500/25 border border-amber-400/50 flex items-center justify-center shrink-0">
              <Bell className="w-3.5 h-3.5 text-amber-200" />
            </span>
            <div className="min-w-0">
              <div className="text-[11px] font-extrabold text-amber-200 flex items-center gap-1.5">
                <span>
                  {isEn ? 'New Clan Announcement!' : 'Новое объявление клана!'}
                </span>
                {announcementBy && (
                  <span className="text-[10px] font-normal text-amber-300/80 truncate">
                    · {announcementBy}
                  </span>
                )}
              </div>
              <p className="text-xs text-amber-50 truncate">{currentAnnouncement}</p>
            </div>
          </div>
          <span className="px-2 py-1 rounded-lg bg-amber-500/25 border border-amber-400/50 text-amber-100 text-[10px] font-bold shrink-0 whitespace-nowrap">
            {isEn ? 'Read →' : 'Читать →'}
          </span>
        </button>
      )}

      {/* Pending Clan Invitations (shown when player is clanless and has invites) */}
      {!inClan && clanInvites.length > 0 && (
        <div className="rounded-2xl bg-indigo-950/35 border border-indigo-400/45 p-3 space-y-2">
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
                  className="rounded-xl bg-[#070a12]/90 border border-indigo-400/30 p-2.5 space-y-2"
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
                      className="min-h-[34px] rounded-xl bg-emerald-600/25 hover:bg-emerald-600/35 border border-emerald-400/50 text-emerald-100 text-xs font-bold transition disabled:opacity-50"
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
                      className="min-h-[34px] rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 text-xs font-bold transition disabled:opacity-50"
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

      {/* SUBVIEW 1: CLAN HQ (CLEAN COMMAND CENTER) */}
      {clanView === 'hq' && (
        inClan ? (
          <div className="space-y-2">
            {/* Block 1: Unified Clan Command Dashboard (Motto + Announcement Board) */}
            <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3 space-y-2.5">
              {/* Motto Header + Edit Trigger */}
              <div className="flex items-center justify-between gap-2">
                <div className="text-[11px] font-bold text-slate-300 flex items-center gap-1.5">
                  <span>📜</span>
                  <span>{isEn ? 'Clan Motto' : 'Девиз клана'}</span>
                </div>
                {myRoleDef.canEditMotto && onUpdateClanMotto && !editingMotto && (
                  <button
                    type="button"
                    onClick={handleStartEditMotto}
                    title={isEn ? 'Edit clan motto' : 'Изменить девиз клана'}
                    className="h-6.5 px-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-slate-300 hover:text-white text-[10px] font-bold flex items-center gap-1 shrink-0 transition"
                  >
                    <Pencil className="w-2.5 h-2.5" />
                    <span>{isEn ? 'Edit' : 'Изменить'}</span>
                  </button>
                )}
              </div>

              {/* Clan Motto Quote or Editor */}
              {editingMotto ? (
                <div className="space-y-1.5 rounded-xl bg-[#070a12] border border-sky-500/40 p-2">
                  <div className="flex items-center justify-between text-[10px] text-slate-400">
                    <span>{isEn ? 'Clan motto (up to 120 chars)' : 'Девиз клана (до 120 симв.)'}</span>
                    <span className="font-mono-num">{mottoDraft.length}/120</span>
                  </div>
                  <input
                    type="text"
                    maxLength={120}
                    value={mottoDraft}
                    onChange={(e) => setMottoDraft(e.target.value)}
                    placeholder={isEn ? 'Write clan motto or rules...' : 'Напиши девиз или правила клана...'}
                    className="w-full h-8 rounded-lg bg-[#0c101b] border border-slate-700 px-2.5 text-xs text-white focus:outline-none focus:border-sky-400"
                  />
                  <div className="flex items-center justify-end gap-1.5">
                    <button
                      type="button"
                      disabled={savingMotto}
                      onClick={() => setEditingMotto(false)}
                      className="h-6.5 px-2.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-300 text-[10px] font-bold"
                    >
                      {t.cancelBtn}
                    </button>
                    <button
                      type="button"
                      disabled={savingMotto}
                      onClick={handleSaveMotto}
                      className="h-6.5 px-3 rounded-lg bg-sky-600/30 hover:bg-sky-600/40 border border-sky-400/50 text-sky-100 text-[10px] font-bold disabled:opacity-50"
                    >
                      {savingMotto ? '...' : isEn ? 'Save' : 'Сохранить'}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="rounded-xl bg-[#070a12] border border-slate-800/80 px-2.5 py-2 text-xs text-slate-200 leading-snug break-words">
                  {isEn ? mySyndicate.enMotto : mySyndicate.ruMotto}
                </div>
              )}

              {/* Pinned Clan Announcement Board */}
              <div
                className={`rounded-xl px-2.5 py-2.5 space-y-2 transition ${
                  isAnnouncementUnread
                    ? 'bg-amber-950/45 border-2 border-amber-400/80 ring-2 ring-amber-400/20 shadow-md'
                    : 'bg-amber-950/20 border border-amber-500/30'
                }`}
              >
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold text-amber-200 min-w-0 flex-wrap">
                    <Megaphone className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                    <span className="truncate">
                      {isEn ? 'Clan Announcement' : 'Объявление для соклановцев'}
                    </span>
                    {isAnnouncementUnread && (
                      <span className="px-1.5 py-0.5 rounded-md bg-amber-400 text-slate-950 text-[9px] font-extrabold uppercase tracking-wide">
                        🔔 {isEn ? 'NEW' : 'НОВОЕ'}
                      </span>
                    )}
                    {announcementBy && currentAnnouncement && (
                      <span className="text-[10px] font-normal text-amber-300/75 truncate">
                        · {announcementBy}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {isAnnouncementUnread && !editingAnnouncement && (
                      <button
                        type="button"
                        onClick={handleMarkAnnouncementRead}
                        className="h-6 px-2 rounded-md bg-emerald-500/25 hover:bg-emerald-500/35 border border-emerald-400/60 text-emerald-100 text-[10px] font-extrabold flex items-center gap-1 transition"
                      >
                        <Check className="w-3 h-3" />
                        <span>{isEn ? 'Mark read' : 'Прочитано'}</span>
                      </button>
                    )}
                    {myRoleDef.canEditMotto && onUpdateClanAnnouncement && !editingAnnouncement && (
                      <button
                        type="button"
                        onClick={handleStartEditAnnouncement}
                        className="h-6 px-2 rounded-md bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 text-amber-200 text-[10px] font-bold flex items-center gap-1 shrink-0 transition"
                      >
                        <Pencil className="w-2.5 h-2.5" />
                        <span>
                          {currentAnnouncement
                            ? isEn
                              ? 'Edit'
                              : 'Изм.'
                            : isEn
                              ? 'Write'
                              : 'Написать'}
                        </span>
                      </button>
                    )}
                  </div>
                </div>

                {editingAnnouncement ? (
                  <div className="space-y-1.5">
                    <textarea
                      rows={3}
                      maxLength={180}
                      value={announcementDraft}
                      onChange={(e) => setAnnouncementDraft(e.target.value)}
                      placeholder={
                        isEn
                          ? 'Write an announcement for clan members (up to 180 chars)...'
                          : 'Напиши важное объявление для всех участников клана (до 180 симв.)...'
                      }
                      className="w-full min-h-[68px] rounded-lg bg-[#070a12] border border-amber-400/50 px-2.5 py-2 text-xs text-white focus:outline-none focus:border-amber-300 resize-none"
                    />
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-mono-num text-slate-400">
                        {announcementDraft.length}/180
                      </span>
                      <div className="flex items-center gap-1.5">
                        {currentAnnouncement && (
                          <button
                            type="button"
                            disabled={savingAnnouncement}
                            onClick={() => handleSaveAnnouncement(true)}
                            className="h-6.5 px-2 rounded-md bg-rose-950/50 hover:bg-rose-950/80 border border-rose-500/40 text-rose-200 text-[10px] font-bold flex items-center gap-1 disabled:opacity-50"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>{isEn ? 'Clear' : 'Удалить'}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={savingAnnouncement}
                          onClick={() => setEditingAnnouncement(false)}
                          className="h-6.5 px-2 rounded-md bg-slate-900 border border-slate-700 text-slate-300 text-[10px] font-bold"
                        >
                          {t.cancelBtn}
                        </button>
                        <button
                          type="button"
                          disabled={savingAnnouncement}
                          onClick={() => handleSaveAnnouncement(false)}
                          className="h-6.5 px-2.5 rounded-md bg-amber-500/25 hover:bg-amber-500/35 border border-amber-400/50 text-amber-100 text-[10px] font-bold disabled:opacity-50"
                        >
                          {savingAnnouncement ? '...' : isEn ? 'Post' : 'Опубликовать'}
                        </button>
                      </div>
                    </div>
                  </div>
                ) : currentAnnouncement ? (
                  <p className="text-xs text-amber-50/95 leading-snug break-words whitespace-pre-wrap">
                    {currentAnnouncement}
                  </p>
                ) : (
                  <p className="text-[11px] text-slate-400 italic">
                    {isEn
                      ? 'No active announcement from clan leadership.'
                      : 'Пока нет объявлений от главы или заместителей.'}
                  </p>
                )}
              </div>
            </div>

            {/* Block 2: 2-Column Command Grid — Treasury Donations & Research Tree Summary */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {/* Left Card: Quick Treasury Donation */}
              <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3 flex flex-col justify-between gap-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="font-bold text-xs text-white flex items-center gap-1.5">
                    <Coins className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                    <span>{t.clanDonateTitle}</span>
                  </div>
                  <span className="text-[10px] font-mono-num text-slate-400">
                    {t.clanContribLabel}:{' '}
                    <strong className="text-amber-300">{formatUsd(state.clanContribTotal, 0)}</strong>
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {DONATE_PRESETS.map((amt) => {
                    const xpGain = Math.max(5, Math.round(amt * 0.6));
                    const canAfford = state.balance >= amt;
                    return (
                      <button
                        key={amt}
                        type="button"
                        disabled={!canAfford}
                        onClick={() => onContributeClan(amt)}
                        className={`h-10 px-1 rounded-xl border flex flex-col items-center justify-center leading-tight transition ${
                          canAfford
                            ? 'bg-[#070a12] hover:bg-amber-500/15 border-slate-800 hover:border-amber-400/50 text-white active:scale-95'
                            : 'bg-[#070a12] border-slate-800/60 text-slate-500 opacity-55 cursor-not-allowed'
                        }`}
                      >
                        <span className="text-xs font-extrabold font-mono-num">${amt}</span>
                        <span className="text-[9px] font-mono-num text-sky-300">+{xpGain} XP</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Right Card: Research Tree Summary Widget */}
              <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3 flex flex-col justify-between gap-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="font-bold text-xs text-white flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span>{isEn ? 'Research Tree' : 'Древо науки'}</span>
                    <span
                      className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono-num font-bold ${
                        researchLimitReached
                          ? 'bg-amber-500/20 text-amber-300 border border-amber-400/40'
                          : 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                      }`}
                    >
                      {boughtUpgradesCount}/{CLAN_MAX_RESEARCH_NODES}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onSetClanView('research')}
                    className="h-6.5 px-2 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/40 text-emerald-200 text-[10px] font-bold flex items-center gap-1 transition shrink-0"
                  >
                    <span>{isEn ? 'Open tree' : 'К древу'}</span>
                    <ArrowRight className="w-3 h-3" />
                  </button>
                </div>

                {/* 5 Branch Mini Progress Pills */}
                <div className="grid grid-cols-5 gap-1">
                  {CLAN_RESEARCH_BRANCHES.map((b) => {
                    const count = CLAN_UPGRADES.filter(
                      (u) => u.branch === b.id && Boolean(state.clanUpgrades[u.id])
                    ).length;
                    const maxed = count >= 5;
                    return (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => {
                          setSelectedBranch(b.id);
                          onSetClanView('research');
                        }}
                        title={isEn ? b.enName : b.ruName}
                        className={`h-10 rounded-xl border flex flex-col items-center justify-center leading-tight transition ${
                          maxed
                            ? 'bg-emerald-950/35 border-emerald-400/50 text-emerald-200'
                            : count > 0
                              ? 'bg-[#070a12] border-sky-500/40 text-sky-200 hover:border-sky-400'
                              : 'bg-[#070a12] border-slate-800/80 text-slate-400 hover:border-slate-700'
                        }`}
                      >
                        <span className="text-xs">{b.icon}</span>
                        <span className="text-[9px] font-mono-num font-bold mt-0.5">{count}/5</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Block 2.5: Shared Weekly Clan Contracts */}
            {(() => {
              const wc = weeklyContracts || {
                weekKey: '',
                trades: 0,
                minigames: 0,
                treasuryUsd: 0,
                completedIds: [],
                claimedContractIds: [],
              };
              const weekResetLabel = formatDurationHhMmSs(getMsUntilNextWeek(nowMs), state.lang);
              const doneCount = CLAN_WEEKLY_CONTRACTS.filter((c) => Number(wc[c.metric] || 0) >= c.target).length;
              return (
                <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <Swords className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                      <span className="font-bold text-xs text-white truncate">
                        {isEn ? 'Weekly Contracts' : 'Контракты недели'}
                      </span>
                      <span className="px-1.5 py-0.5 rounded-md bg-amber-500/15 border border-amber-400/30 text-[10px] font-mono-num font-bold text-amber-300 whitespace-nowrap">
                        {doneCount}/{CLAN_WEEKLY_CONTRACTS.length}
                      </span>
                    </div>
                    <span className="text-[10px] font-mono-num text-slate-400 flex items-center gap-1 whitespace-nowrap shrink-0">
                      <Clock className="w-3 h-3 text-slate-500" />
                      {weekResetLabel}
                    </span>
                  </div>

                  <div className="space-y-1.5">
                    {CLAN_WEEKLY_CONTRACTS.map((def) => {
                      const rawVal = Number(wc[def.metric] || 0);
                      const val = def.metric === 'treasuryUsd' ? Math.round(rawVal) : Math.floor(rawVal);
                      const cappedVal = Math.min(def.target, val);
                      const pct = Math.min(100, Math.round((cappedVal / def.target) * 100));
                      const completed = rawVal >= def.target;
                      const claimed = wc.claimedContractIds.includes(def.id);
                      const busy = claimingContractId === def.id;
                      const progText =
                        def.metric === 'treasuryUsd'
                          ? `$${cappedVal}/$${def.target}`
                          : `${cappedVal}/${def.target}`;

                      return (
                        <div
                          key={def.id}
                          className={`rounded-xl bg-[#070a12] border p-2.5 space-y-1.5 ${
                            claimed
                              ? 'border-emerald-500/35'
                              : completed
                                ? 'border-amber-400/50'
                                : 'border-slate-800/80'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="text-sm shrink-0">{def.icon}</span>
                              <div className="min-w-0">
                                <div className="text-xs font-bold text-white truncate">
                                  {isEn ? def.enTitle : def.ruTitle}
                                </div>
                                <div className="text-[10px] text-slate-400 leading-snug">
                                  {isEn ? def.enDesc : def.ruDesc}
                                </div>
                              </div>
                            </div>
                            <span className="text-[11px] font-mono-num font-bold text-slate-200 whitespace-nowrap shrink-0">
                              {progText}
                            </span>
                          </div>

                          <div className="w-full h-1.5 rounded-full bg-slate-900 overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all duration-300 ${
                                claimed
                                  ? 'bg-emerald-400'
                                  : completed
                                    ? 'bg-amber-400'
                                    : 'bg-sky-400/80'
                              }`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>

                          <div className="flex items-center justify-between gap-2 pt-0.5">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] font-mono-num text-slate-300">
                              <span className="text-sky-300">+{def.clanXpReward} XP</span>
                              <span className="text-amber-300">+${def.clanTreasuryReward}</span>
                              {'memberVaultEnergy' in def && def.memberVaultEnergy ? (
                                <span className="text-emerald-300">+{def.memberVaultEnergy}⚡</span>
                              ) : null}
                              {'memberVaultStress' in def && def.memberVaultStress ? (
                                <span className="text-purple-300">+{def.memberVaultStress}🧠</span>
                              ) : null}
                              <span className="text-indigo-300">+{def.memberSeasonPts} 🏆</span>
                            </div>

                            {claimed ? (
                              <span className="px-2 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-[10px] font-bold flex items-center gap-1 whitespace-nowrap shrink-0">
                                <Check className="w-3 h-3" />
                                <span>{isEn ? 'Claimed' : 'Получено'}</span>
                              </span>
                            ) : completed && onClaimWeeklyContract ? (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={async () => {
                                  setClaimingContractId(def.id);
                                  try {
                                    await onClaimWeeklyContract(def.id);
                                  } finally {
                                    setClaimingContractId(null);
                                  }
                                }}
                                className="min-h-[36px] px-3 rounded-lg bg-amber-500/25 hover:bg-amber-500/35 border border-amber-400/60 text-amber-100 text-[11px] font-extrabold transition active:scale-95 disabled:opacity-50 whitespace-nowrap shrink-0"
                              >
                                {busy ? '...' : isEn ? 'Claim' : 'Забрать'}
                              </button>
                            ) : (
                              <span className="text-[10px] font-mono-num text-slate-500 whitespace-nowrap shrink-0">
                                {pct}%
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })()}

            {/* Block 3: Compact Global Chat Recruitment Bar */}
            {canManageResearch && onSendGlobalClanRecruitment && (
              <div className="rounded-2xl bg-[#0c101b] border border-indigo-500/35 p-2.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setRecruitExpanded((v) => !v)}
                    className="flex items-center gap-1.5 min-w-0 text-left flex-1"
                  >
                    <Megaphone className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                    <span className="font-bold text-xs text-indigo-100 truncate">
                      {isEn ? 'Global Invite' : 'Зов в общий чат'}
                    </span>
                    <Pencil className="w-3 h-3 text-slate-400 shrink-0" />
                  </button>
                  <button
                    type="button"
                    disabled={recruitCooldownSecLeft > 0}
                    onClick={handleSendRecruitToGlobalChat}
                    className="h-8 px-3 rounded-lg bg-indigo-600/30 hover:bg-indigo-600/45 border border-indigo-400/50 text-indigo-100 text-[11px] font-bold flex items-center gap-1 shrink-0 transition disabled:opacity-50 font-mono-num whitespace-nowrap"
                  >
                    <span>📣</span>
                    <span>
                      {recruitCooldownSecLeft > 0
                        ? `${recruitCooldownSecLeft}s`
                        : isEn
                          ? 'Post'
                          : 'Отправить'}
                    </span>
                  </button>
                </div>

                {recruitExpanded && (
                  <div className="space-y-1 pt-1 border-t border-slate-800/80">
                    <div className="flex items-center justify-end text-[10px] font-mono-num text-slate-500">
                      {recruitTextDraft.length}/110
                    </div>
                    <textarea
                      rows={2}
                      maxLength={110}
                      value={recruitTextDraft}
                      onChange={(e) => setRecruitTextDraft(e.target.value)}
                      placeholder={
                        isEn
                          ? 'Invitation text for Global Chat...'
                          : 'Текст приглашения в общий чат...'
                      }
                      className="w-full min-h-[56px] rounded-xl bg-[#070a12] border border-slate-700/90 px-2.5 py-2 text-xs text-white leading-snug focus:outline-none focus:border-indigo-400 resize-none"
                    />
                  </div>
                )}
              </div>
            )}

            {/* Block 4: Collapsible Clan Roles & Custom Icons Drawer */}
            <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setRolesExpanded((v) => !v)}
                  className="flex items-center gap-2 min-w-0 text-left flex-1"
                >
                  <Crown className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                  <span className="font-bold text-xs text-white truncate">
                    {isEn ? 'Clan Roles' : 'Роли и значки клана'}
                  </span>
                  <div className="flex items-center gap-1 text-xs shrink-0">
                    {CLAN_ROLES.map((r) => (
                      <span
                        key={r.id}
                        title={getClanRoleLabel(r.id, roleLabels, state.lang)}
                        className="inline-flex items-center justify-center w-5 h-5 rounded-md bg-[#070a12] border border-slate-800 text-[11px]"
                      >
                        {getClanRoleIcon(r.id, roleLabels)}
                      </span>
                    ))}
                  </div>
                </button>

                <div className="flex items-center gap-1.5 shrink-0">
                  {myRoleDef.canRenameRoles && onUpdateClanRoleNames && !editingRoles && (
                    <button
                      type="button"
                      onClick={handleStartEditRoles}
                      className="h-6.5 px-2 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 text-amber-200 text-[10px] font-bold flex items-center gap-1 transition"
                    >
                      <Pencil className="w-2.5 h-2.5" />
                      <span>{isEn ? 'Customize' : 'Изменить'}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setRolesExpanded((v) => !v)}
                    className="h-6.5 w-6.5 rounded-lg bg-[#070a12] border border-slate-800 text-slate-400 hover:text-white flex items-center justify-center"
                    aria-label={isEn ? 'Toggle roles' : 'Развернуть роли'}
                  >
                    {rolesExpanded || editingRoles ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>

              {(rolesExpanded || editingRoles) && (
                editingRoles ? (
                  <div className="space-y-2 pt-1 border-t border-slate-800/80">
                    <p className="text-[10px] text-slate-400 leading-snug">
                      {isEn
                        ? 'Tap the role badge to change its icon, or type a custom role title.'
                        : 'Нажми на значок слева, чтобы выбрать иконку роли, или введи своё название.'}
                    </p>
                    <div className="space-y-1.5">
                      {CLAN_ROLES.map((r) => {
                        const activeIcon = roleIconDrafts[r.id] || getClanRoleIcon(r.id, roleLabels);
                        const isPickerOpen = openIconPickerRole === r.id;
                        return (
                          <div key={r.id} className="space-y-1">
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  setOpenIconPickerRole((prev) => (prev === r.id ? null : r.id))
                                }
                                title={isEn ? 'Change role icon' : 'Сменить значок роли'}
                                className={`h-8 px-2 rounded-lg border text-sm flex items-center gap-1 shrink-0 transition ${
                                  isPickerOpen
                                    ? 'bg-amber-500/25 border-amber-400 text-white'
                                    : 'bg-[#070a12] border-slate-700 hover:border-amber-400/60 text-white'
                                }`}
                              >
                                <span>{activeIcon}</span>
                                <ChevronDown className="w-3 h-3 text-slate-400" />
                              </button>
                              <input
                                type="text"
                                maxLength={22}
                                value={roleDrafts[r.id] ?? ''}
                                onChange={(e) =>
                                  setRoleDrafts((prev) => ({ ...prev, [r.id]: e.target.value }))
                                }
                                placeholder={isEn ? r.defaultEn : r.defaultRu}
                                className="flex-1 h-8 rounded-lg bg-[#070a12] border border-slate-700 px-2.5 text-xs text-white focus:outline-none focus:border-amber-400"
                              />
                            </div>

                            {isPickerOpen && (
                              <div className="rounded-xl bg-[#070a12] border border-amber-500/35 p-1.5 grid grid-cols-10 gap-1">
                                {CLAN_ROLE_ICON_CHOICES.map((ic) => (
                                  <button
                                    key={ic}
                                    type="button"
                                    onClick={() => {
                                      setRoleIconDrafts((prev) => ({ ...prev, [r.id]: ic }));
                                      setOpenIconPickerRole(null);
                                    }}
                                    className={`h-7 rounded-md text-sm flex items-center justify-center transition ${
                                      activeIcon === ic
                                        ? 'bg-amber-500/30 border border-amber-400'
                                        : 'hover:bg-slate-800'
                                    }`}
                                  >
                                    {ic}
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-0.5">
                      <button
                        type="button"
                        disabled={savingRoles}
                        onClick={handleResetRoles}
                        className="h-7 px-2.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-300 text-[11px] font-bold flex items-center gap-1"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>{isEn ? 'Reset' : 'Сброс'}</span>
                      </button>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={savingRoles}
                          onClick={() => {
                            setOpenIconPickerRole(null);
                            setEditingRoles(false);
                          }}
                          className="h-7 px-2.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-300 text-[11px] font-bold"
                        >
                          {t.cancelBtn}
                        </button>
                        <button
                          type="button"
                          disabled={savingRoles}
                          onClick={handleSaveRoles}
                          className="h-7 px-3 rounded-lg bg-amber-500/25 hover:bg-amber-500/35 border border-amber-400/50 text-amber-100 text-[11px] font-bold disabled:opacity-50"
                        >
                          {savingRoles ? '...' : isEn ? 'Save' : 'Сохранить'}
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-1 pt-1 border-t border-slate-800/80">
                    {CLAN_ROLES.map((r) => {
                      const isMine = r.id === myRoleId;
                      const resolvedName = getClanRoleLabel(r.id, roleLabels, state.lang);
                      const resolvedIcon = getClanRoleIcon(r.id, roleLabels);
                      return (
                        <div
                          key={r.id}
                          className={`rounded-lg px-2.5 py-1.5 border flex items-center justify-between gap-2 ${
                            isMine
                              ? 'bg-sky-500/10 border-sky-400/40'
                              : 'bg-[#070a12] border-slate-800/80'
                          }`}
                        >
                          <div className="text-xs font-bold text-white flex items-center gap-1.5 shrink-0">
                            <span>{resolvedIcon}</span>
                            <span>{resolvedName}</span>
                            {isMine && (
                              <span className="text-[10px] font-semibold text-sky-300">
                                ({isEn ? 'you' : 'ты'})
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-slate-400 truncate text-right">
                            {isEn ? r.enPerms : r.ruPerms}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )
              )}
            </div>

            {/* Block 5: Leave Clan & Leader Disband Zone */}
            <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 divide-y divide-slate-800/80 overflow-hidden">
              <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-200 truncate">
                    {isEn ? 'Leave clan' : 'Покинуть клан'}
                  </div>
                  <div className="text-[11px] text-slate-400 font-mono-num">
                    {myRoleId === 'leader'
                      ? isEn
                        ? '👑 → Deputy · ⏳ 24h CD'
                        : '👑 → Заму · ⏳ 24ч КД'
                      : isEn
                        ? '⏳ 24h rejoin cooldown'
                        : '⏳ 24ч КД на новый клан'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setConfirmLeaveOpen(true)}
                  className="min-h-[36px] px-3 rounded-xl bg-rose-950/40 hover:bg-rose-950/65 border border-rose-500/40 text-rose-200 text-xs font-bold flex items-center gap-1.5 shrink-0 transition active:scale-95 whitespace-nowrap"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>{isEn ? 'Leave' : 'Выйти'}</span>
                </button>
              </div>

              {myRoleId === 'leader' && onDisbandClan && (
                <div className="px-3.5 py-2.5 bg-rose-950/15 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-rose-200 truncate">
                      {isEn ? 'Disband clan' : 'Распустить клан'}
                    </div>
                    <div className="text-[11px] text-rose-300/75 font-mono-num">
                      🗑️ {isEn ? 'Chat · Tech · Treasury' : 'Чат · Наука · Казна'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setDisbandTagInput('');
                      setDisbandModalOpen(true);
                    }}
                    className="min-h-[36px] px-3 rounded-xl bg-rose-600/25 hover:bg-rose-600/40 border border-rose-500/55 text-rose-100 text-xs font-bold flex items-center gap-1.5 shrink-0 transition active:scale-95 whitespace-nowrap"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{isEn ? 'Disband' : 'Распустить'}</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-5 text-center space-y-3">
            <div className="w-11 h-11 mx-auto rounded-2xl bg-indigo-500/12 border border-indigo-400/30 flex items-center justify-center text-indigo-300">
              <Users className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <div className="text-sm font-bold text-white">
                {isEn ? 'No clan yet' : 'Ты не в клане'}
              </div>
              <p className="text-xs text-slate-400 font-mono-num">
                {isOnCooldown
                  ? `⏳ ${cooldownText}`
                  : isEn
                    ? '🧬 Tech · 🏛️ Treasury · ⚔️ Wars'
                    : '🧬 Наука · 🏛️ Казна · ⚔️ Битвы'}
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

      {/* SUBVIEW 1.5: STRATEGIC CLAN RESEARCH TREE (5 BRANCHES × 5 TIERS, CAP 15) */}
      {clanView === 'research' && inClan && (
        <div className="space-y-2.5">
          {/* Research Overview & Cap Banner */}
          <div className="rounded-2xl bg-[#0c101b] border border-emerald-500/35 p-2.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0 flex-1">
                <span className="text-base shrink-0">🧬</span>
                <span className="text-xs font-extrabold text-white truncate">
                  {isEn ? 'Clan Research Tree' : 'Древо исследований клана'}
                </span>
                <span
                  className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono-num font-bold shrink-0 ${
                    researchLimitReached
                      ? 'bg-amber-500/20 text-amber-300 border border-amber-400/50'
                      : 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
                  }`}
                >
                  {boughtUpgradesCount} / {CLAN_MAX_RESEARCH_NODES}
                </span>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <div className="text-right font-mono-num leading-tight">
                  <div className="text-[9px] text-slate-400">{t.clanTreasuryLabel}</div>
                  <div className="text-xs font-extrabold text-emerald-400">
                    {formatUsd(state.clanTreasury, 0)}
                  </div>
                </div>
                {canManageResearch && boughtUpgradesCount > 0 && onResetClanResearch && (
                  <button
                    type="button"
                    onClick={() => setConfirmResetResearchOpen(true)}
                    title={
                      isEn
                        ? 'Reset research tree (50% treasury refund)'
                        : 'Сбросить древо исследований (возврат 50% в казну)'
                    }
                    className="h-7 px-2 rounded-lg bg-rose-950/40 hover:bg-rose-950/70 border border-rose-500/40 text-rose-200 text-[10px] font-bold flex items-center gap-1 transition shrink-0"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>{isEn ? 'Reset' : 'Сброс'}</span>
                  </button>
                )}
              </div>
            </div>

            {/* Progress bar towards 15-node cap */}
            <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
              <div
                className={`h-full transition-all ${
                  researchLimitReached
                    ? 'bg-gradient-to-r from-amber-400 to-orange-400'
                    : 'bg-gradient-to-r from-emerald-400 via-teal-400 to-sky-400'
                }`}
                style={{
                  width: `${Math.min(100, Math.round((boughtUpgradesCount / CLAN_MAX_RESEARCH_NODES) * 100))}%`,
                }}
              />
            </div>

            {/* Active Clan Boosts & Researched Technology Summary Banner */}
            <div className="rounded-xl bg-[#070a12] border border-slate-800/90 p-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="text-[11px] font-bold text-emerald-300 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span>
                    {isEn
                      ? 'Total Active Clan & Tech Boosts'
                      : 'Общие показатели бустов клана и технологий'}
                  </span>
                </div>
                <span className="text-[10px] font-mono-num text-slate-400">
                  {isEn
                    ? `Active tech: ${boughtUpgradesCount}`
                    : `Изучено: ${boughtUpgradesCount}`}
                </span>
              </div>

              <div className="flex flex-wrap gap-1">
                <span className="px-1.5 py-0.5 rounded-md bg-emerald-500/12 border border-emerald-500/35 text-emerald-300 text-[11px] font-bold font-mono-num whitespace-nowrap">
                  ⚔️ +{researchSummary.totalWarPnlPct}% PnL
                  {(researchSummary.levelWarPnlPct > 0 || researchSummary.techWarPnlPct > 0) && (
                    <span className="text-emerald-300/70 font-normal ml-1">
                      (12%
                      {researchSummary.levelWarPnlPct > 0 ? `+${researchSummary.levelWarPnlPct}%` : ''}
                      {researchSummary.techWarPnlPct > 0 ? `+${researchSummary.techWarPnlPct}%` : ''})
                    </span>
                  )}
                </span>

                {researchSummary.spotFeeDiscountPct > 0 && (
                  <span className="px-1.5 py-0.5 rounded-md bg-sky-500/12 border border-sky-400/30 text-sky-300 text-[11px] font-bold font-mono-num whitespace-nowrap">
                    {isEn ? `-${researchSummary.spotFeeDiscountPct}% fee` : `-${researchSummary.spotFeeDiscountPct}% ком.`}
                  </span>
                )}

                {researchSummary.slipCutPct > 0 && (
                  <span className="px-1.5 py-0.5 rounded-md bg-sky-500/12 border border-sky-400/30 text-sky-300 text-[11px] font-bold font-mono-num whitespace-nowrap">
                    {isEn ? `-${researchSummary.slipCutPct}% slip` : `-${researchSummary.slipCutPct}% спред`}
                  </span>
                )}

                {researchSummary.tradeEdgePct > 0 && (
                  <span className="px-1.5 py-0.5 rounded-md bg-indigo-500/12 border border-indigo-400/30 text-indigo-300 text-[11px] font-bold font-mono-num whitespace-nowrap">
                    {isEn ? `+${researchSummary.tradeEdgePct}% edge` : `+${researchSummary.tradeEdgePct}% сделка`}
                  </span>
                )}

                {researchSummary.maxFocusBonus > 0 && (
                  <span className="px-1.5 py-0.5 rounded-md bg-emerald-500/12 border border-emerald-500/30 text-emerald-300 text-[11px] font-bold font-mono-num whitespace-nowrap">
                    +{researchSummary.maxFocusBonus}⚡/max
                  </span>
                )}

                {researchSummary.maxStressBonus > 0 && (
                  <span className="px-1.5 py-0.5 rounded-md bg-sky-500/12 border border-sky-400/30 text-sky-300 text-[11px] font-bold font-mono-num whitespace-nowrap">
                    +{researchSummary.maxStressBonus}🧠/max
                  </span>
                )}

                {researchSummary.focusRegenSecCut > 0 && (
                  <span className="px-1.5 py-0.5 rounded-md bg-emerald-500/12 border border-emerald-500/30 text-emerald-300 text-[11px] font-bold font-mono-num whitespace-nowrap">
                    {isEn ? `⏱️-${researchSummary.focusRegenSecCut}s ⚡` : `⏱️-${researchSummary.focusRegenSecCut}с ⚡`}
                  </span>
                )}

                {researchSummary.focusRegenAmountBonus > 0 && (
                  <span className="px-1.5 py-0.5 rounded-md bg-emerald-500/12 border border-emerald-500/30 text-emerald-300 text-[11px] font-bold font-mono-num whitespace-nowrap">
                    {isEn ? `+${researchSummary.focusRegenAmountBonus}⚡/regen` : `+${researchSummary.focusRegenAmountBonus}⚡/пассив`}
                  </span>
                )}

                {researchSummary.stressReliefSecCut > 0 && (
                  <span className="px-1.5 py-0.5 rounded-md bg-sky-500/12 border border-sky-400/30 text-sky-300 text-[11px] font-bold font-mono-num whitespace-nowrap">
                    {isEn ? `⏱️-${researchSummary.stressReliefSecCut}s 🧠` : `⏱️-${researchSummary.stressReliefSecCut}с 🧠`}
                  </span>
                )}

                {researchSummary.stressReliefAmountBonus > 0 && (
                  <span className="px-1.5 py-0.5 rounded-md bg-sky-500/12 border border-sky-400/30 text-sky-300 text-[11px] font-bold font-mono-num whitespace-nowrap">
                    {isEn ? `+${researchSummary.stressReliefAmountBonus}🧠/regen` : `+${researchSummary.stressReliefAmountBonus}🧠/пассив`}
                  </span>
                )}

                {researchSummary.morningFocusBonus > 0 && (
                  <span className="px-1.5 py-0.5 rounded-md bg-emerald-500/12 border border-emerald-500/30 text-emerald-300 text-[11px] font-bold font-mono-num whitespace-nowrap">
                    {isEn ? `+${researchSummary.morningFocusBonus}⚡/day` : `+${researchSummary.morningFocusBonus}⚡/утро`}
                  </span>
                )}

                {researchSummary.morningStressRelief > 0 && (
                  <span className="px-1.5 py-0.5 rounded-md bg-sky-500/12 border border-sky-400/30 text-sky-300 text-[11px] font-bold font-mono-num whitespace-nowrap">
                    {isEn ? `+${researchSummary.morningStressRelief}🧠/day` : `+${researchSummary.morningStressRelief}🧠/утро`}
                  </span>
                )}

                {researchSummary.sleepFocusBonus > 0 && (
                  <span className="px-1.5 py-0.5 rounded-md bg-emerald-500/12 border border-emerald-500/30 text-emerald-300 text-[11px] font-bold font-mono-num whitespace-nowrap">
                    {isEn ? `+${researchSummary.sleepFocusBonus}⚡/sleep` : `+${researchSummary.sleepFocusBonus}⚡/сон`}
                  </span>
                )}

                {researchSummary.sleepStressRelief > 0 && (
                  <span className="px-1.5 py-0.5 rounded-md bg-sky-500/12 border border-sky-400/30 text-sky-300 text-[11px] font-bold font-mono-num whitespace-nowrap">
                    {isEn ? `+${researchSummary.sleepStressRelief}🧠/sleep` : `+${researchSummary.sleepStressRelief}🧠/сон`}
                  </span>
                )}

                {researchSummary.foodFocusBonus > 0 && (
                  <span className="px-1.5 py-0.5 rounded-md bg-emerald-500/12 border border-emerald-500/30 text-emerald-300 text-[11px] font-bold font-mono-num whitespace-nowrap">
                    {isEn ? `+${researchSummary.foodFocusBonus}⚡/food` : `+${researchSummary.foodFocusBonus}⚡/еда`}
                  </span>
                )}

                {researchSummary.foodStressRelief > 0 && (
                  <span className="px-1.5 py-0.5 rounded-md bg-sky-500/12 border border-sky-400/30 text-sky-300 text-[11px] font-bold font-mono-num whitespace-nowrap">
                    {isEn ? `+${researchSummary.foodStressRelief}🧠/food` : `+${researchSummary.foodStressRelief}🧠/еда`}
                  </span>
                )}

                {researchSummary.p2pEdgePct > 0 && (
                  <span className="px-1.5 py-0.5 rounded-md bg-amber-500/12 border border-amber-400/30 text-amber-300 text-[11px] font-bold font-mono-num whitespace-nowrap">
                    +{researchSummary.p2pEdgePct}% P2P
                  </span>
                )}
              </div>

              {boughtUpgradesCount === 0 && (
                <div className="text-[10px] text-slate-400">
                  {isEn
                    ? 'Research technologies below to unlock additional trading, P2P, psychology, whale radar, and ops bonuses for all clan members.'
                    : 'Изучайте технологии ниже, чтобы открыть дополнительные бонусы к торговле, P2P, фокусу, китам и операциям для всего клана.'}
                </div>
              )}
            </div>
          </div>

          {/* 5 Branch Selector Tabs */}
          <div className="grid grid-cols-5 gap-1 p-1 rounded-2xl bg-[#0c101b] border border-slate-800/90">
            {CLAN_RESEARCH_BRANCHES.map((b) => {
              const count = CLAN_UPGRADES.filter(
                (u) => u.branch === b.id && Boolean(state.clanUpgrades[u.id])
              ).length;
              const isSelected = selectedBranch === b.id;
              const isMaxed = count >= 5;
              return (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => setSelectedBranch(b.id)}
                  className={`py-1.5 px-1 rounded-xl border text-center transition flex flex-col items-center justify-center gap-0.5 ${
                    isSelected
                      ? 'bg-emerald-500/20 border-emerald-400/60 text-white shadow-sm'
                      : isMaxed
                        ? 'bg-emerald-950/25 border-emerald-500/30 text-emerald-200 hover:bg-emerald-950/40'
                        : 'bg-[#070a12] border-transparent text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
                  }`}
                >
                  <span className="text-sm leading-none">{b.icon}</span>
                  <span className="text-[10px] font-bold leading-tight whitespace-nowrap">
                    {isEn ? b.enTab : b.ruTab}
                  </span>
                  <span
                    className={`text-[9px] font-mono-num font-bold ${
                      isMaxed
                        ? 'text-emerald-300'
                        : count > 0
                          ? 'text-sky-300'
                          : 'text-slate-500'
                    }`}
                  >
                    {count}/5
                  </span>
                </button>
              );
            })}
          </div>

          {/* Selected Branch Tech Tree (Tiers I -> V) */}
          <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-slate-800/80">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-8 h-8 rounded-xl bg-emerald-500/15 border border-emerald-400/35 flex items-center justify-center text-base shrink-0">
                  {activeBranchDef.icon}
                </span>
                <div className="min-w-0">
                  <div className="text-xs font-extrabold text-white truncate">
                    {isEn ? activeBranchDef.enName : activeBranchDef.ruName}
                  </div>
                  <div className="text-[11px] text-slate-400 truncate">
                    {isEn ? activeBranchDef.enSummary : activeBranchDef.ruSummary}
                  </div>
                </div>
              </div>
              <span className="text-[11px] font-mono-num font-bold text-emerald-300 shrink-0">
                {activeBranchNodes.filter((n) => Boolean(state.clanUpgrades[n.id])).length} / 5
              </span>
            </div>

            <div className="space-y-2">
              {activeBranchNodes.map((upg, idx) => {
                const bought = Boolean(state.clanUpgrades[upg.id]);
                const prevBought = !upg.requiresId || Boolean(state.clanUpgrades[upg.requiresId]);
                const levelMet = clanLv.current.level >= upg.minLevel;
                const treasuryMet = state.clanTreasury >= upg.costTreasury;
                const canResearch =
                  !bought &&
                  canManageResearch &&
                  prevBought &&
                  !researchLimitReached &&
                  levelMet &&
                  treasuryMet;

                return (
                  <div key={upg.id} className="relative">
                    {idx > 0 && (
                      <div
                        className={`w-0.5 h-2 mx-5 -mt-2 mb-0.5 ${
                          bought
                            ? 'bg-emerald-400/70'
                            : prevBought
                              ? 'bg-sky-400/50'
                              : 'bg-slate-800'
                        }`}
                      />
                    )}
                    <div
                      className={`rounded-xl px-2.5 py-2 border flex flex-col gap-2 transition ${
                        bought
                          ? 'bg-emerald-950/25 border-emerald-500/45'
                          : prevBought && !researchLimitReached
                            ? 'bg-[#070a12] border-sky-500/35'
                            : 'bg-[#070a12] border-slate-800/80 opacity-80'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0 flex-1">
                          <div
                            className={`w-7 h-7 rounded-lg border text-[11px] font-mono-num font-extrabold flex items-center justify-center shrink-0 ${
                              bought
                                ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                                : prevBought
                                  ? 'bg-sky-500/15 border-sky-400/40 text-sky-200'
                                  : 'bg-slate-900 border-slate-800 text-slate-500'
                            }`}
                          >
                            {bought ? <Check className="w-3.5 h-3.5" /> : TIER_ROMAN[idx] || upg.tier}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-xs font-bold text-white leading-tight">
                                {upg.icon} {isEn ? upg.enName : upg.ruName}
                              </span>
                              <span
                                className={`text-[10px] font-mono-num px-1.5 py-0.2 rounded shrink-0 ${
                                  levelMet
                                    ? 'bg-slate-900 text-slate-400'
                                    : 'bg-amber-950/50 text-amber-300 border border-amber-500/30'
                                }`}
                              >
                                Lv.{upg.minLevel}+
                              </span>
                            </div>
                          </div>
                        </div>

                        {bought ? (
                          <div className="h-7 px-2.5 rounded-lg bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-[10px] font-bold flex items-center gap-1 shrink-0">
                            <Check className="w-3 h-3" />
                            <span>{isEn ? 'Researched' : 'Изучено'}</span>
                          </div>
                        ) : !prevBought ? (
                          <div className="h-7 px-2.5 rounded-lg bg-slate-900 border border-slate-800 text-slate-500 text-[10px] font-bold flex items-center gap-1 shrink-0">
                            <Lock className="w-3 h-3" />
                            <span>
                              {isEn ? `Tier ${upg.tier - 1}` : `Ступень ${TIER_ROMAN[idx - 1] || upg.tier - 1}`}
                            </span>
                          </div>
                        ) : researchLimitReached ? (
                          <div className="h-7 px-2.5 rounded-lg bg-amber-950/35 border border-amber-500/35 text-amber-300 text-[10px] font-bold font-mono-num flex items-center shrink-0">
                            {isEn ? 'Cap 15/15' : 'Лимит 15/15'}
                          </div>
                        ) : !canManageResearch ? (
                          <div
                            title={
                              isEn
                                ? 'Only Clan Leader and Deputies can research'
                                : 'Изучать технологии могут только глава и заместители'
                            }
                            className="h-7 px-2.5 rounded-lg bg-slate-900 border border-slate-800 text-slate-400 text-[10px] font-mono-num font-bold flex items-center gap-1 shrink-0"
                          >
                            <span>${upg.costTreasury}</span>
                            <span className="text-[9px] text-slate-500">
                              · {isEn ? 'Leader/Dep' : 'Глава/Зам'}
                            </span>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={!canResearch}
                            onClick={() => onBuyClanUpgrade(upg.id)}
                            className={`h-7.5 px-3 rounded-lg text-[11px] font-bold font-mono-num shrink-0 transition ${
                              canResearch
                                ? 'bg-emerald-600/25 hover:bg-emerald-600/40 border border-emerald-400/50 text-emerald-100 active:scale-95'
                                : 'bg-slate-900 border border-slate-800 text-slate-500 cursor-not-allowed'
                            }`}
                          >
                            {!levelMet ? `Lv.${upg.minLevel}` : `$${upg.costTreasury}`}
                          </button>
                        )}
                      </div>

                      <div className="pt-1.5 border-t border-slate-800/70 flex flex-wrap items-center justify-center gap-1.5 text-[11px] font-mono-num font-bold">
                        {getClanUpgradeChips(upg.id, state.lang).map((chip) => (
                          <span
                            key={chip.text}
                            className={`px-2 py-0.5 rounded-md border whitespace-nowrap ${STAT_CHIP_CLASS[chip.tone]}`}
                          >
                            {chip.text}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* SUBVIEW 2: CLAN ROSTER (COMPACT, NO VERBOSE DESCRIPTIONS) */}
      {clanView === 'roster' && (
        inClan ? (
          <div className="space-y-2.5">
            {/* Compact Quotas Strip (no extra descriptions) */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-center text-[11px] font-mono-num">
              <div className="rounded-xl bg-[#0c101b] border border-slate-800/90 px-2 py-1.5">
                <div className="text-slate-400 text-[10px] leading-tight">
                  {getClanRoleLabel('leader', roleLabels, state.lang)}
                </div>
                <div className="font-bold text-amber-300 mt-0.5">
                  {getClanRoleIcon('leader', roleLabels)} 1/1
                </div>
              </div>
              <div
                className={`rounded-xl bg-[#0c101b] border px-2 py-1.5 ${
                  deputyCount >= deputyLimit ? 'border-amber-500/40' : 'border-slate-800/90'
                }`}
              >
                <div className="text-slate-400 text-[10px] leading-tight">
                  {getClanRoleLabel('deputy', roleLabels, state.lang)}
                </div>
                <div
                  className={`font-bold mt-0.5 ${
                    deputyCount >= deputyLimit ? 'text-amber-400' : 'text-sky-300'
                  }`}
                >
                  {getClanRoleIcon('deputy', roleLabels)} {deputyCount}/{deputyLimit}
                </div>
              </div>
              <div
                className={`rounded-xl bg-[#0c101b] border px-2 py-1.5 ${
                  officerCount >= officerLimit ? 'border-amber-500/40' : 'border-slate-800/90'
                }`}
              >
                <div className="text-slate-400 text-[10px] leading-tight">
                  {getClanRoleLabel('officer', roleLabels, state.lang)}
                </div>
                <div
                  className={`font-bold mt-0.5 ${
                    officerCount >= officerLimit ? 'text-amber-400' : 'text-sky-300'
                  }`}
                >
                  {getClanRoleIcon('officer', roleLabels)} {officerCount}/{officerLimit}
                </div>
              </div>
              <div className="rounded-xl bg-[#0c101b] border border-slate-800/90 px-2 py-1.5">
                <div className="text-slate-400 text-[10px] leading-tight">
                  {isEn ? 'Members' : 'Состав'}
                </div>
                <div className="font-bold text-emerald-400 mt-0.5">
                  👥 {clanRoster.length}/{maxMembers}
                </div>
              </div>
            </div>

            <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3 space-y-1.5">
              {clanRoster.map((m) => {
                const canInspect = Boolean(onInspectPlayer && (m.isPlayer || /^\d+$/.test(m.id)));
                const targetRoleId: ClanRoleId = m.roleId || (m.isFounder ? 'leader' : 'member');
                const targetRoleDef = getClanRoleDef(targetRoleId);
                const targetRoleIcon = getClanRoleIcon(targetRoleId, roleLabels);
                const targetRoleLabel = getClanRoleLabel(targetRoleId, roleLabels, state.lang);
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
                          ...(typeof m.isOnline === 'boolean' ? { isOnline: m.isOnline } : {}),
                        })
                      }
                      className="w-full text-left flex items-center justify-between gap-2 px-2.5 py-2 transition hover:bg-white/[0.02] disabled:cursor-default"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="relative w-7 h-7 shrink-0">
                          <span className="w-7 h-7 rounded-lg bg-slate-900 border border-slate-700 overflow-hidden flex items-center justify-center">
                            <AvatarDisplay
                              avatar={m.isPlayer && state.profileHidden ? '🕵️' : m.avatar}
                              emojiClassName="text-sm"
                            />
                          </span>
                          {m.isOnline && !(m.isPlayer && state.profileHidden) && (
                            <span
                              title={isEn ? 'Online' : 'Онлайн'}
                              className="absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full bg-emerald-400 ring-2 ring-[#070a12]"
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
                              {targetRoleIcon} {targetRoleLabel}
                            </span>
                          </div>
                          <div className="text-[10px] text-slate-400 font-mono-num">
                            {isEn ? 'Contrib:' : 'Взнос:'} {formatUsd(m.contrib, 0)}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <div className="text-right font-mono-num leading-tight">
                          <div
                            className={`text-xs font-bold ${
                              m.dailyPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
                            }`}
                          >
                            {m.dailyPnl >= 0 ? '+' : ''}
                            {formatUsd(m.dailyPnl, 0)}
                          </div>
                          <div className="text-[9px] text-slate-500">PnL</div>
                        </div>
                        {canInspect && <ChevronRight className="w-3.5 h-3.5 text-slate-500 shrink-0" />}
                      </div>
                    </button>

                    {(showRolePicker || showKickBtn || showTransferBtn) && (
                      <div className="px-3 py-2 bg-[#090d17] border-t border-slate-800/70 flex flex-wrap items-center justify-between gap-2">
                        {showRolePicker ? (
                          <select
                            disabled={isBusy}
                            value={targetRoleId}
                            aria-label={isEn ? 'Member role' : 'Роль участника'}
                            onChange={async (e) => {
                              const nextRole = e.target.value as ClanRoleId;
                              if (!onSetClanMemberRole || nextRole === targetRoleId) return;
                              setBusyMemberId(m.id);
                              await onSetClanMemberRole(m.id, nextRole);
                              setBusyMemberId(null);
                            }}
                            className="min-h-[34px] max-w-[185px] sm:max-w-[215px] truncate rounded-lg bg-slate-900 border border-slate-700/90 px-2.5 text-[11px] font-semibold text-white focus:outline-none focus:border-sky-400 disabled:opacity-50"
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
                                  {getClanRoleIcon(r.id, roleLabels)}{' '}
                                  {getClanRoleLabel(r.id, roleLabels, state.lang)}
                                  {quotaSuffix}
                                </option>
                              );
                            })}
                          </select>
                        ) : (
                          <span />
                        )}

                        <div className="flex items-center gap-1.5 ml-auto shrink-0">
                          {showTransferBtn && !confirmingKick && (
                            <button
                              type="button"
                              disabled={isBusy || transferring}
                              onClick={() => setTransferTarget({ id: m.id, nick: m.nick })}
                              className="min-h-[34px] px-2.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 text-amber-200 text-[11px] font-bold flex items-center gap-1.5 transition disabled:opacity-50 whitespace-nowrap"
                              title={isEn ? 'Transfer leadership' : 'Передать пост лидера'}
                            >
                              <Crown className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                              <span>{isEn ? 'Leader' : 'Лидерство'}</span>
                            </button>
                          )}

                          {showKickBtn && (
                            confirmingKick ? (
                              <div className="flex items-center gap-1.5">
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
                                  className="min-h-[34px] px-3 rounded-lg bg-rose-600/35 hover:bg-rose-600/50 border border-rose-400/60 text-rose-100 text-[11px] font-bold disabled:opacity-50"
                                >
                                  {isEn ? 'Kick!' : 'Кик!'}
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => setKickConfirmId(null)}
                                  className="min-h-[34px] px-2.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-300 text-[11px] font-bold"
                                >
                                  ✕
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => setKickConfirmId(m.id)}
                                title={isEn ? 'Kick member' : 'Исключить из клана'}
                                className="min-h-[34px] px-2.5 rounded-lg bg-rose-950/45 hover:bg-rose-950/70 border border-rose-500/40 text-rose-200 text-[11px] font-bold flex items-center gap-1.5 transition disabled:opacity-50 whitespace-nowrap"
                              >
                                <UserMinus className="w-3.5 h-3.5 shrink-0" />
                                <span>{isEn ? 'Kick' : 'Кик'}</span>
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
                  <div className="text-sm font-bold text-white leading-snug">{t.whalePanelTitle}</div>
                  <div className="text-[11px] font-mono-num text-sky-300">
                    {whale.isActive
                      ? isEn
                        ? `${whale.coinId} · Live · +10% PnL`
                        : `${whale.coinId} · Активно · +10% PnL`
                      : isEn
                        ? `${whale.coinId} · 10 min`
                        : `${whale.coinId} · 10 мин`}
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
                <div className="text-sm font-bold text-white leading-snug">{t.dailyTournamentTitle}</div>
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
                <div className="w-11 h-11 mx-auto rounded-2xl bg-slate-800/70 border border-slate-700/80 flex items-center justify-center text-slate-300">
                  <Shield className="w-5 h-5" />
                </div>
                <div className="text-xs font-bold text-slate-200">
                  {directoryClans.length === 0
                    ? isEn
                      ? 'No clans created yet'
                      : 'Кланов пока нет'
                    : isEn
                      ? 'Nothing found'
                      : 'Ничего не найдено'}
                </div>
                <p className="text-[11px] text-slate-400">
                  {directoryClans.length === 0
                    ? isEn
                      ? 'Create the first clan above'
                      : 'Создай первый клан выше'
                    : isEn
                      ? 'Try another tag'
                      : 'Попробуй другой тег'}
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
          myRoleId === 'leader'
            ? isEn
              ? 'Leadership will automatically pass to the Deputy who has been in the clan the longest (or the highest-ranked longest-serving member). The clan level, XP, and treasury stay intact; the clan only closes if you are the last member. You will get a 24-hour cooldown before joining or creating another clan.'
              : 'Лидерство автоматически перейдёт к Заместителю, который состоит в клане дольше всех (или к старшему по званию и стажу участнику). Уровень, опыт и казна клана полностью сохранятся — клан закроется, только если в нём никого не останется. После выхода будет кд 24 часа на вступление в новый клан.'
            : isEn
              ? 'You will lose active clan perks and receive a 24-hour cooldown before joining or founding a new clan. The clan’s level, XP, and treasury remain intact.'
              : 'Ты потеряешь активные бонусы клана и получишь кд 24 часа на вступление или создание нового клана. Уровень, опыт и казна клана при твоём выходе не снизятся.'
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

      <ConfirmDialog
        open={confirmResetResearchOpen}
        title={isEn ? 'Reset Clan Research Tree?' : 'Сбросить древо исследований?'}
        body={
          isEn
            ? `All ${boughtUpgradesCount} researched technologies will be reset so you can choose a new specialization. The clan treasury will receive a 50% refund ($${researchRefundAmount}).`
            : `Все изученные технологии (${boughtUpgradesCount} шт.) будут сброшены, чтобы выбрать новую специализацию клана. В казну вернётся 50% стоимости ($${researchRefundAmount}).`
        }
        confirmLabel={
          isEn
            ? `Reset (+$${researchRefundAmount})`
            : `Сбросить (+$${researchRefundAmount})`
        }
        cancelLabel={t.cancelBtn}
        onConfirm={() => {
          setConfirmResetResearchOpen(false);
          onResetClanResearch?.();
        }}
        onCancel={() => setConfirmResetResearchOpen(false)}
      />

      {disbandModalOpen && myRoleId === 'leader' && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
          onClick={() => {
            if (!disbanding) setDisbandModalOpen(false);
          }}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-[#0d1220] border border-rose-500/45 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3.5 bg-rose-950/35 border-b border-rose-500/30 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-rose-500/20 border border-rose-400/45 flex items-center justify-center text-rose-300 shrink-0">
                  <AlertTriangle className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-extrabold text-white truncate">
                    {isEn ? `Disband [${mySyndicate.tag}]?` : `Распустить клан [${mySyndicate.tag}]?`}
                  </h3>
                  <div className="text-[11px] text-rose-200/80 truncate">
                    {isEn ? 'Irreversible leader action' : 'Необратимое действие лидера'}
                  </div>
                </div>
              </div>
              <button
                type="button"
                disabled={disbanding}
                onClick={() => setDisbandModalOpen(false)}
                aria-label={isEn ? 'Close' : 'Закрыть'}
                className="w-8 h-8 rounded-xl bg-slate-900/90 border border-slate-700/80 text-slate-300 hover:text-white flex items-center justify-center shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-4">
              <div className="rounded-xl bg-rose-950/25 border border-rose-500/30 p-3 text-xs text-rose-100/90 leading-relaxed space-y-1.5">
                <p>
                  {isEn
                    ? `Disbanding [${mySyndicate.tag}] will immediately remove all members, delete the clan chat, and permanently wipe all clan XP, treasury, and researched technologies.`
                    : `Роспуск клана [${mySyndicate.tag}] немедленно исключит всех участников, удалит клановый чат и навсегда сотрёт опыт, казну и все исследования клана.`}
                </p>
                <p className="text-rose-200/80 text-[11px]">
                  {isEn
                    ? 'Tip: If you only want to step down while keeping the clan alive, use "Leave" instead — leadership will pass to your longest-serving Deputy.'
                    : 'Совет: если хочешь просто уйти и сохранить клан, используй «Выйти» — лидерство автоматически перейдёт заму со стажем.'}
                </p>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-200">
                  {isEn ? (
                    <>
                      Type clan tag <span className="font-mono-num text-rose-300 font-bold">{mySyndicate.tag}</span> to confirm:
                    </>
                  ) : (
                    <>
                      Введи тег клана <span className="font-mono-num text-rose-300 font-bold">{mySyndicate.tag}</span> для подтверждения:
                    </>
                  )}
                </label>
                <input
                  type="text"
                  value={disbandTagInput}
                  disabled={disbanding}
                  onChange={(e) => setDisbandTagInput(e.target.value.toUpperCase().slice(0, 8))}
                  placeholder={mySyndicate.tag}
                  autoComplete="off"
                  spellCheck={false}
                  className="w-full min-h-[44px] rounded-xl bg-slate-950 border border-slate-700 focus:border-rose-400 px-3.5 text-sm font-mono-num font-bold tracking-wider text-white uppercase placeholder:text-slate-600 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={disbanding}
                  onClick={() => setDisbandModalOpen(false)}
                  className="min-h-[44px] rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-bold transition disabled:opacity-50"
                >
                  {t.cancelBtn}
                </button>
                <button
                  type="button"
                  disabled={
                    disbanding ||
                    !onDisbandClan ||
                    disbandTagInput.trim().toUpperCase() !== (mySyndicate.tag || '').trim().toUpperCase()
                  }
                  onClick={async () => {
                    if (!onDisbandClan || disbanding) return;
                    const expected = (mySyndicate.tag || '').trim().toUpperCase();
                    if (!expected || disbandTagInput.trim().toUpperCase() !== expected) return;
                    setDisbanding(true);
                    const ok = await onDisbandClan(disbandTagInput.trim().toUpperCase());
                    setDisbanding(false);
                    if (ok) {
                      setDisbandModalOpen(false);
                      setDisbandTagInput('');
                      onSetClanView('browse');
                    }
                  }}
                  className="min-h-[44px] rounded-xl bg-rose-600 hover:bg-rose-500 disabled:bg-rose-950/40 disabled:text-rose-300/40 disabled:border-rose-900/50 border border-rose-400/60 text-white text-xs font-extrabold transition flex items-center justify-center gap-1.5"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>
                    {disbanding
                      ? isEn
                        ? 'Disbanding...'
                        : 'Распускаем...'
                      : isEn
                        ? 'Disband Clan'
                        : 'Распустить клан'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
