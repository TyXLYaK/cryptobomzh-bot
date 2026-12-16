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
  Plus,
  FlaskConical,
  Trophy,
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
import { InfoNotePopover } from './InfoNotePopover';
import type {
  ClanResearchBranchId,
  ClanRoleIcons,
  ClanRoleId,
  ClanRoleLabels,
  ClanSubtab,
  ClanWeeklyContractId,
  ClanWeeklyContractsProgress,
  Coin,
  CoinId,
  CustomSyndicate,
  GameState,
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
import { getClanUpgradeChips, STAT_CHIP_CLASS, STAT_TEXT_CLASS } from '../utils/statChips';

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
    tag?: string;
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

  // Create clan form state
  const [customTag, setCustomTag] = useState('');
  const [customName, setCustomName] = useState('');
  const [customMotto, setCustomMotto] = useState('');
  const [customIcon, setCustomIcon] = useState(CLAN_ICONS[0]);
  const [iconPickerOpen, setIconPickerOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  // Confirmations & destructive modals
  const [confirmLeaveOpen, setConfirmLeaveOpen] = useState(false);
  const [disbandModalOpen, setDisbandModalOpen] = useState(false);
  const [disbandTagInput, setDisbandTagInput] = useState('');
  const [disbanding, setDisbanding] = useState(false);

  // Motto & announcement inline editing
  const [editingMotto, setEditingMotto] = useState(false);
  const [mottoDraft, setMottoDraft] = useState('');
  const [savingMotto, setSavingMotto] = useState(false);

  const [editingAnnouncement, setEditingAnnouncement] = useState(false);
  const [announcementDraft, setAnnouncementDraft] = useState('');
  const [savingAnnouncement, setSavingAnnouncement] = useState(false);

  // Consolidated HQ Management & Roles drawer
  const [manageExpanded, setManageExpanded] = useState(false);
  const [rolesExpanded, setRolesExpanded] = useState(false);
  const [editingRoles, setEditingRoles] = useState(false);
  const [roleDrafts, setRoleDrafts] = useState<ClanRoleLabels>({});
  const [roleIconDrafts, setRoleIconDrafts] = useState<ClanRoleIcons>({});
  const [openIconPickerRole, setOpenIconPickerRole] = useState<ClanRoleId | null>(null);
  const [savingRoles, setSavingRoles] = useState(false);

  // Global recruitment editor
  const [recruitTextDraft, setRecruitTextDraft] = useState('');
  const [recruitCooldownUntilMs, setRecruitCooldownUntilMs] = useState(0);
  const [recruitExpanded, setRecruitExpanded] = useState(false);

  // Research & contracts state
  const [selectedBranch, setSelectedBranch] = useState<ClanResearchBranchId>('trading');
  const [boostsExpanded, setBoostsExpanded] = useState(false);
  const [confirmResetResearchOpen, setConfirmResetResearchOpen] = useState(false);
  const [claimingContractId, setClaimingContractId] = useState<ClanWeeklyContractId | null>(null);

  // Roster & invites state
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
      setIconPickerOpen(false);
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
    setManageExpanded(true);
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

  // Build key-value boost ledger with visual icons for Research view
  const activeBoostLedger: { icon: string; label: string; value: string; tone: 'emerald' | 'sky' | 'indigo' | 'amber' }[] = [
    {
      icon: '⚔️',
      label: isEn ? 'Tournament PnL Bonus' : 'Бонус к турнирному PnL',
      value: `+${researchSummary.totalWarPnlPct}%`,
      tone: 'emerald',
    },
    ...(researchSummary.spotFeeDiscountPct > 0
      ? [{ icon: '💸', label: isEn ? 'Spot Fee Discount' : 'Скидка на комиссию', value: `-${researchSummary.spotFeeDiscountPct}%`, tone: 'sky' as const }]
      : []),
    ...(researchSummary.slipCutPct > 0
      ? [{ icon: '📉', label: isEn ? 'Slippage Reduction' : 'Снижение спреда', value: `-${researchSummary.slipCutPct}%`, tone: 'sky' as const }]
      : []),
    ...(researchSummary.tradeEdgePct > 0
      ? [{ icon: '📈', label: isEn ? 'Trade Edge' : 'Преимущество сделки', value: `+${researchSummary.tradeEdgePct}%`, tone: 'indigo' as const }]
      : []),
    ...(researchSummary.p2pEdgePct > 0
      ? [{ icon: '💱', label: isEn ? 'P2P Margin Bonus' : 'Бонус к P2P', value: `+${researchSummary.p2pEdgePct}%`, tone: 'amber' as const }]
      : []),
    ...(researchSummary.maxFocusBonus > 0
      ? [{ icon: '⚡', label: isEn ? 'Max Energy Cap' : 'Макс. энергия', value: `+${researchSummary.maxFocusBonus}`, tone: 'emerald' as const }]
      : []),
    ...(researchSummary.maxStressBonus > 0
      ? [{ icon: '🧠', label: isEn ? 'Max Composure Cap' : 'Макс. стрессоуст.', value: `+${researchSummary.maxStressBonus}`, tone: 'sky' as const }]
      : []),
    ...(researchSummary.focusRegenSecCut > 0
      ? [{ icon: '⏱️', label: isEn ? 'Energy Tick Speed' : 'Ускорение регена ⚡', value: isEn ? `-${researchSummary.focusRegenSecCut}s` : `-${researchSummary.focusRegenSecCut}с`, tone: 'emerald' as const }]
      : []),
    ...(researchSummary.focusRegenAmountBonus > 0
      ? [{ icon: '🔋', label: isEn ? 'Passive Energy Regen' : 'Пассивный реген ⚡', value: `+${researchSummary.focusRegenAmountBonus}⚡`, tone: 'emerald' as const }]
      : []),
    ...(researchSummary.stressReliefSecCut > 0
      ? [{ icon: '⏱️', label: isEn ? 'Composure Tick Speed' : 'Ускорение отдыха 🧠', value: isEn ? `-${researchSummary.stressReliefSecCut}s` : `-${researchSummary.stressReliefSecCut}с`, tone: 'sky' as const }]
      : []),
    ...(researchSummary.stressReliefAmountBonus > 0
      ? [{ icon: '🧘', label: isEn ? 'Passive Composure Regen' : 'Пассивный отдых 🧠', value: `+${researchSummary.stressReliefAmountBonus}🧠`, tone: 'sky' as const }]
      : []),
    ...(researchSummary.morningFocusBonus > 0
      ? [{ icon: '☀️', label: isEn ? 'Daily Morning Energy' : 'Бонус утра ⚡', value: `+${researchSummary.morningFocusBonus}⚡`, tone: 'emerald' as const }]
      : []),
    ...(researchSummary.morningStressRelief > 0
      ? [{ icon: '🌅', label: isEn ? 'Daily Morning Composure' : 'Бонус утра 🧠', value: `+${researchSummary.morningStressRelief}🧠`, tone: 'sky' as const }]
      : []),
    ...(researchSummary.sleepFocusBonus > 0
      ? [{ icon: '🌙', label: isEn ? 'Sleep Energy Recovery' : 'Восстановление сном ⚡', value: `+${researchSummary.sleepFocusBonus}⚡`, tone: 'emerald' as const }]
      : []),
    ...(researchSummary.sleepStressRelief > 0
      ? [{ icon: '🛋️', label: isEn ? 'Sleep Composure Recovery' : 'Восстановление сном 🧠', value: `+${researchSummary.sleepStressRelief}🧠`, tone: 'sky' as const }]
      : []),
    ...(researchSummary.foodFocusBonus > 0
      ? [{ icon: '🍔', label: isEn ? 'Food Energy Bonus' : 'Бонус от еды ⚡', value: `+${researchSummary.foodFocusBonus}⚡`, tone: 'emerald' as const }]
      : []),
    ...(researchSummary.foodStressRelief > 0
      ? [{ icon: '☕', label: isEn ? 'Food Composure Bonus' : 'Бонус от еды 🧠', value: `+${researchSummary.foodStressRelief}🧠`, tone: 'sky' as const }]
      : []),
  ];

  // Weekly contracts status
  const wc = weeklyContracts || {
    weekKey: '',
    trades: 0,
    minigames: 0,
    treasuryUsd: 0,
    completedIds: [],
    claimedContractIds: [],
  };
  const weekResetLabel = formatDurationHhMmSs(getMsUntilNextWeek(nowMs), state.lang);
  const doneContractsCount = CLAN_WEEKLY_CONTRACTS.filter((c) => Number(wc[c.metric] || 0) >= c.target).length;
  const claimableContractsCount = CLAN_WEEKLY_CONTRACTS.filter(
    (c) => Number(wc[c.metric] || 0) >= c.target && !wc.claimedContractIds.includes(c.id)
  ).length;

  return (
    <div className="screen-enter space-y-3">
      {/* 1. COMPACT CLAN HERO HEADER */}
      <div
        data-tour="social-join"
        className="rounded-2xl bg-[#0c101b] border border-slate-800/90 px-3.5 py-3 space-y-2.5"
      >
        <div className="flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`w-11 h-11 rounded-xl border flex items-center justify-center text-2xl shrink-0 ${
                inClan
                  ? 'bg-sky-500/10 border-sky-400/35'
                  : 'bg-slate-900 border-slate-800'
              }`}
            >
              {mySyndicate.icon}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 min-w-0">
                {inClan && mySyndicate.tag && (
                  <span className="text-xs font-extrabold text-amber-300 font-mono-num shrink-0">
                    [{mySyndicate.tag}]
                  </span>
                )}
                <span className="text-sm font-extrabold text-white truncate">
                  {isEn ? mySyndicate.enName : mySyndicate.ruName}
                </span>
              </div>
              <div className="mt-0.5 text-[11px] text-slate-400 truncate">
                {inClan ? (
                  <>
                    <span className="text-sky-300 font-semibold font-mono-num">
                      Lv.{clanLv.current.level}/{CLAN_LEVELS.length}
                    </span>
                    <span className="mx-1 text-slate-600" aria-hidden="true">·</span>
                    <span>{isEn ? clanLv.current.enTitle : clanLv.current.ruTitle}</span>
                    <span className="mx-1 text-slate-600" aria-hidden="true">·</span>
                    <span className="text-slate-200 font-medium">
                      {myRoleIcon} {isEn ? clanRole.en : clanRole.ru}
                    </span>
                  </>
                ) : isOnCooldown ? (
                  <span className="text-amber-300 font-mono-num font-semibold">
                    {isEn ? `Cooldown: ${cooldownText}` : `Ожидание: ${cooldownText}`}
                  </span>
                ) : (
                  <span>
                    {isEn
                      ? 'Free agent · Join a clan or found yours'
                      : 'Без клана · Вступи в клан или создай свой'}
                  </span>
                )}
              </div>
            </div>
          </div>

          {inClan && (
            <button
              type="button"
              onClick={onOpenClanChat}
              className="relative min-h-[40px] px-3 rounded-xl bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-400/40 text-indigo-100 text-xs font-bold flex items-center gap-1.5 shrink-0 transition active:scale-95 whitespace-nowrap"
            >
              <MessageSquare className="w-3.5 h-3.5 text-indigo-300" />
              <span>{t.openClanChatBtn}</span>
              {state.unreadClanChat && (
                <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
              )}
            </button>
          )}
        </div>

        {inClan && (
          <div className="space-y-1.5 pt-0.5">
            <div className="flex items-center justify-between text-[11px] font-mono-num text-slate-400">
              <span>
                XP <strong className="text-slate-200">{state.clanXp}</strong>
                {clanLv.next ? ` / ${clanLv.next.minXp}` : ' MAX'}
              </span>
              <span>
                {t.clanTreasuryLabel}:{' '}
                <strong className="text-emerald-400">{formatUsd(state.clanTreasury, 0)}</strong>
              </span>
            </div>
            <div className="h-1.5 rounded-full bg-slate-800/90 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-sky-400 to-emerald-400 transition-all"
                style={{ width: `${clanLv.progressPct}%` }}
              />
            </div>
          </div>
        )}

        {isOnCooldown && (
          <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between gap-2 text-xs text-amber-200">
            <span className="flex items-center gap-1.5 min-w-0">
              <Clock className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              <span className="truncate">
                {isEn ? 'Rejoin cooldown active (24h)' : 'Таймер смены клана (24ч)'}
              </span>
            </span>
            <span className="font-mono-num font-bold text-amber-300 shrink-0 whitespace-nowrap">
              {cooldownText}
            </span>
          </div>
        )}
      </div>

      {/* 2. CLEAN SEGMENTED SUBTAB BAR */}
      <div
        className={`grid ${
          inClan ? 'grid-cols-5' : 'grid-cols-2'
        } gap-1 p-1 rounded-2xl bg-[#0c101b] border border-slate-800/90`}
      >
        {inClan ? (
          <>
            <button
              type="button"
              onClick={() => onSetClanView('hq')}
              className={`relative min-h-[44px] px-1 rounded-xl transition flex flex-col items-center justify-center gap-0.5 ${
                clanView === 'hq'
                  ? 'bg-slate-800/95 text-white'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900/60'
              }`}
            >
              <Shield className="w-4 h-4 shrink-0" />
              <span className="text-[10.5px] font-bold leading-none whitespace-nowrap">
                {isEn ? 'HQ' : 'Штаб'}
              </span>
              {(isAnnouncementUnread || claimableContractsCount > 0) && (
                <span
                  title={isEn ? 'Action available' : 'Есть важное'}
                  className="absolute top-1.5 right-2 w-1.5 h-1.5 rounded-full bg-amber-400"
                />
              )}
            </button>
            <button
              type="button"
              onClick={() => onSetClanView('research')}
              className={`min-h-[44px] px-1 rounded-xl transition flex flex-col items-center justify-center gap-0.5 ${
                clanView === 'research'
                  ? 'bg-slate-800/95 text-emerald-300'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900/60'
              }`}
            >
              <FlaskConical className="w-4 h-4 shrink-0" />
              <span className="text-[10.5px] font-bold leading-none whitespace-nowrap">
                {isEn ? 'Tech' : 'Наука'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => onSetClanView('roster')}
              className={`min-h-[44px] px-1 rounded-xl transition flex flex-col items-center justify-center gap-0.5 ${
                clanView === 'roster'
                  ? 'bg-slate-800/95 text-white'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900/60'
              }`}
            >
              <Users className="w-4 h-4 shrink-0" />
              <span className="text-[10.5px] font-bold leading-none whitespace-nowrap">
                {isEn ? 'Roster' : 'Состав'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => onSetClanView('war')}
              className={`min-h-[44px] px-1 rounded-xl transition flex flex-col items-center justify-center gap-0.5 ${
                clanView === 'war'
                  ? 'bg-slate-800/95 text-white'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900/60'
              }`}
            >
              <Swords className="w-4 h-4 shrink-0" />
              <span className="text-[10.5px] font-bold leading-none whitespace-nowrap">
                {isEn ? 'Wars' : 'Битвы'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => onSetClanView('browse')}
              className={`min-h-[44px] px-1 rounded-xl transition flex flex-col items-center justify-center gap-0.5 ${
                clanView === 'browse'
                  ? 'bg-slate-800/95 text-white'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900/60'
              }`}
            >
              <Trophy className="w-4 h-4 shrink-0" />
              <span className="text-[10.5px] font-bold leading-none whitespace-nowrap">
                {isEn ? 'Clans' : 'Кланы'}
              </span>
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={() => onSetClanView('browse')}
              className={`min-h-[44px] px-3 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 ${
                clanView === 'browse'
                  ? 'bg-slate-800/95 text-white'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900/60'
              }`}
            >
              <Trophy className="w-4 h-4 shrink-0 text-amber-300" />
              <span>{isEn ? 'Clan Directory' : 'Каталог кланов'}</span>
            </button>
            <button
              type="button"
              onClick={() => onSetClanView('war')}
              className={`min-h-[44px] px-3 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 ${
                clanView === 'war'
                  ? 'bg-slate-800/95 text-white'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900/60'
              }`}
            >
              <Swords className="w-4 h-4 shrink-0 text-rose-300" />
              <span>{isEn ? 'Daily Tournament' : 'Турнир дня'}</span>
            </button>
          </>
        )}
      </div>

      {/* UNREAD ANNOUNCEMENT COMPACT STRIP (only off HQ) */}
      {inClan && isAnnouncementUnread && clanView !== 'hq' && (
        <button
          type="button"
          onClick={() => onSetClanView('hq')}
          className="w-full min-h-[48px] rounded-2xl bg-amber-950/35 hover:bg-amber-950/50 border border-amber-400/50 px-3.5 py-2.5 flex items-center justify-between gap-2.5 text-left transition"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <Bell className="w-4 h-4 text-amber-300 shrink-0" />
            <div className="min-w-0">
              <div className="text-[11px] font-bold text-amber-200 truncate">
                {isEn ? 'New Announcement' : 'Новое объявление'}
                {announcementBy ? ` · ${announcementBy}` : ''}
              </div>
              <p className="text-xs text-amber-50 truncate">{currentAnnouncement}</p>
            </div>
          </div>
          <span className="text-[11px] font-bold text-amber-200 shrink-0 whitespace-nowrap flex items-center gap-0.5">
            <span>{isEn ? 'Open' : 'Открыть'}</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </span>
        </button>
      )}

      {/* PENDING CLAN INVITES (clanless only) */}
      {!inClan && clanInvites.length > 0 && (
        <div className="rounded-2xl bg-[#0c101b] border border-indigo-400/40 divide-y divide-slate-800/70 overflow-hidden">
          <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
            <div className="text-xs font-bold text-indigo-100 flex items-center gap-1.5">
              <Mail className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              <span>{isEn ? 'Clan Invitations' : 'Приглашения в клан'}</span>
            </div>
            <span className="text-xs font-mono-num font-bold text-amber-300">{clanInvites.length}</span>
          </div>
          {clanInvites.map((inv) => {
            const busy = busyInviteId === inv.id;
            return (
              <div key={inv.id} className="px-3.5 py-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-xl shrink-0">{inv.clanIcon}</span>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-white truncate">
                        [{inv.clanTag}] {inv.clanName}
                      </div>
                      <div className="text-[11px] text-slate-400 truncate">
                        {isEn ? 'From' : 'От'} <strong className="text-slate-200">{inv.inviterNick}</strong> ·{' '}
                        {inv.members} {isEn ? 'members' : 'уч.'}
                      </div>
                    </div>
                  </div>
                </div>
                {inv.clanMotto && (
                  <p className="text-xs text-slate-300 leading-snug line-clamp-2">{inv.clanMotto}</p>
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
                    className="min-h-[40px] rounded-xl bg-emerald-600/25 hover:bg-emerald-600/35 border border-emerald-400/50 text-emerald-100 text-xs font-bold transition disabled:opacity-50"
                  >
                    {isOnCooldown ? `⏳ ${cooldownText}` : isEn ? 'Accept' : 'Принять'}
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
                    className="min-h-[40px] rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 text-xs font-bold transition disabled:opacity-50"
                  >
                    {isEn ? 'Decline' : 'Отклонить'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* =====================================================================
          SUBVIEW 1: CLAN HQ (STREAMLINED COMMAND HUB)
         ===================================================================== */}
      {clanView === 'hq' && (
        inClan ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-start">
            {/* LEFT COLUMN: INFO, DONATE, TECH SHORTCUT & MANAGEMENT */}
            <div className="lg:col-span-6 space-y-3">
              {/* Surface A: Motto + Announcement + Quick Donate + Tech Shortcut (Hairline-divided) */}
              <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 divide-y divide-slate-800/70 overflow-hidden">
                {/* 1. Motto + Announcement */}
                <div className="px-3.5 py-3 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                        {isEn ? 'Clan Motto' : 'Девиз клана'}
                      </div>
                      {editingMotto ? (
                        <div className="mt-1.5 space-y-2">
                          <input
                            type="text"
                            maxLength={120}
                            value={mottoDraft}
                            onChange={(e) => setMottoDraft(e.target.value)}
                            placeholder={isEn ? 'Write clan motto or rules...' : 'Напиши девиз или правила клана...'}
                            className="w-full min-h-[38px] rounded-xl bg-[#070a12] border border-sky-400/60 px-3 text-xs text-white focus:outline-none"
                          />
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[10px] font-mono-num text-slate-500">{mottoDraft.length}/120</span>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={savingMotto}
                                onClick={() => setEditingMotto(false)}
                                className="h-8 px-2.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-300 text-[11px] font-bold"
                              >
                                {t.cancelBtn}
                              </button>
                              <button
                                type="button"
                                disabled={savingMotto}
                                onClick={handleSaveMotto}
                                className="h-8 px-3 rounded-lg bg-sky-600/30 hover:bg-sky-600/40 border border-sky-400/50 text-sky-100 text-[11px] font-bold disabled:opacity-50"
                              >
                                {savingMotto ? '...' : isEn ? 'Save' : 'Сохранить'}
                              </button>
                            </div>
                          </div>
                        </div>
                      ) : (
                        <p className="mt-0.5 text-xs text-slate-200 leading-relaxed break-words">
                          {isEn ? mySyndicate.enMotto : mySyndicate.ruMotto}
                        </p>
                      )}
                    </div>

                    {myRoleDef.canEditMotto && onUpdateClanMotto && !editingMotto && (
                      <button
                        type="button"
                        onClick={handleStartEditMotto}
                        title={isEn ? 'Edit motto' : 'Изменить девиз'}
                        className="min-h-[34px] min-w-[34px] rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/70 flex items-center justify-center shrink-0 transition"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  {/* Announcement: shown cleanly ONLY if active, unread, editing, or leader quick-add */}
                  {(currentAnnouncement || editingAnnouncement || (myRoleDef.canEditMotto && onUpdateClanAnnouncement)) && (
                    editingAnnouncement ? (
                      <div className="pt-2.5 border-t border-slate-800/60 space-y-2">
                        <div className="flex items-center justify-between text-[11px] font-semibold text-amber-200">
                          <span className="flex items-center gap-1.5">
                            <Megaphone className="w-3.5 h-3.5 text-amber-300" />
                            <span>{isEn ? 'Clan Announcement' : 'Объявление для клана'}</span>
                          </span>
                          <span className="font-mono-num text-[10px] text-slate-500">
                            {announcementDraft.length}/180
                          </span>
                        </div>
                        <textarea
                          rows={3}
                          maxLength={180}
                          value={announcementDraft}
                          onChange={(e) => setAnnouncementDraft(e.target.value)}
                          placeholder={
                            isEn
                              ? 'Write an announcement for clan members...'
                              : 'Напиши важное объявление для всех участников...'
                          }
                          className="w-full min-h-[72px] rounded-xl bg-[#070a12] border border-amber-400/50 px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-300 resize-none"
                        />
                        <div className="flex items-center justify-end gap-1.5">
                          {currentAnnouncement && (
                            <button
                              type="button"
                              disabled={savingAnnouncement}
                              onClick={() => handleSaveAnnouncement(true)}
                              className="h-8 px-2.5 rounded-lg bg-rose-950/50 hover:bg-rose-950/80 border border-rose-500/40 text-rose-200 text-[11px] font-bold flex items-center gap-1 disabled:opacity-50"
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>{isEn ? 'Clear' : 'Удалить'}</span>
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={savingAnnouncement}
                            onClick={() => setEditingAnnouncement(false)}
                            className="h-8 px-2.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-300 text-[11px] font-bold"
                          >
                            {t.cancelBtn}
                          </button>
                          <button
                            type="button"
                            disabled={savingAnnouncement}
                            onClick={() => handleSaveAnnouncement(false)}
                            className="h-8 px-3 rounded-lg bg-amber-500/25 hover:bg-amber-500/35 border border-amber-400/50 text-amber-100 text-[11px] font-bold disabled:opacity-50"
                          >
                            {savingAnnouncement ? '...' : isEn ? 'Post' : 'Опубликовать'}
                          </button>
                        </div>
                      </div>
                    ) : currentAnnouncement ? (
                      <div
                        className={`pt-2.5 border-t border-slate-800/60 space-y-1.5 ${
                          isAnnouncementUnread ? 'bg-amber-500/[0.06] -mx-3.5 px-3.5 py-2.5 border-b border-amber-400/25' : ''
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 text-[11px] font-bold text-amber-300 min-w-0">
                            <Megaphone className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">
                              {isEn ? 'Announcement' : 'Объявление'}
                              {announcementBy ? ` · ${announcementBy}` : ''}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {isAnnouncementUnread && (
                              <button
                                type="button"
                                onClick={handleMarkAnnouncementRead}
                                className="h-7 px-2.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/50 text-emerald-100 text-[10px] font-bold flex items-center gap-1 transition"
                              >
                                <Check className="w-3 h-3" />
                                <span>{isEn ? 'Read' : 'Прочитано'}</span>
                              </button>
                            )}
                            {myRoleDef.canEditMotto && onUpdateClanAnnouncement && (
                              <button
                                type="button"
                                onClick={handleStartEditAnnouncement}
                                className="h-7 px-2 rounded-lg text-amber-200/80 hover:text-amber-100 hover:bg-amber-500/15 text-[10px] font-bold flex items-center gap-1 transition"
                              >
                                <Pencil className="w-3 h-3" />
                                <span>{isEn ? 'Edit' : 'Изм.'}</span>
                              </button>
                            )}
                          </div>
                        </div>
                        <p className="text-xs text-amber-50/95 leading-relaxed break-words whitespace-pre-wrap">
                          {currentAnnouncement}
                        </p>
                      </div>
                    ) : (
                      <div className="pt-2 border-t border-slate-800/60">
                        <button
                          type="button"
                          onClick={handleStartEditAnnouncement}
                          className="text-[11px] font-semibold text-amber-300/90 hover:text-amber-200 flex items-center gap-1.5 py-0.5 transition"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>{isEn ? 'Post clan announcement' : 'Опубликовать объявление клану'}</span>
                        </button>
                      </div>
                    )
                  )}
                </div>

                {/* 2. Treasury Donate Strip */}
                <div className="px-3.5 py-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-white flex items-center gap-1.5">
                      <Coins className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                      <span>{t.clanDonateTitle}</span>
                    </span>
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
                          className={`min-h-[44px] px-1 rounded-xl border flex flex-col items-center justify-center leading-tight transition ${
                            canAfford
                              ? 'bg-[#070a12] hover:bg-amber-500/15 border-slate-800 hover:border-amber-400/50 text-white active:scale-95'
                              : 'bg-[#070a12] border-slate-800/60 text-slate-500 opacity-50 cursor-not-allowed'
                          }`}
                        >
                          <span className="text-xs font-extrabold font-mono-num">${amt}</span>
                          <span className="text-[10px] font-mono-num text-sky-300">+{xpGain} XP</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 3. Research Tree Quick Row with 5 Branch Icons */}
                <div className="px-3.5 py-3 space-y-2">
                  <button
                    type="button"
                    onClick={() => onSetClanView('research')}
                    className="w-full flex items-center justify-between gap-2 text-left group"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <Sparkles className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span className="text-xs font-bold text-white truncate">
                        {isEn ? 'Clan Research Tree' : 'Древо науки клана'}
                      </span>
                      <span className="text-[11px] font-mono-num font-bold text-emerald-300 shrink-0">
                        {boughtUpgradesCount}/{CLAN_MAX_RESEARCH_NODES}
                      </span>
                    </div>
                    <span className="text-[11px] font-semibold text-emerald-300 group-hover:text-emerald-200 flex items-center gap-0.5 shrink-0">
                      <span>{isEn ? 'Open' : 'Открыть'}</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </span>
                  </button>

                  <div className="grid grid-cols-5 gap-1.5">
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
                          className={`min-h-[42px] rounded-xl border flex flex-col items-center justify-center leading-tight transition ${
                            maxed
                              ? 'bg-emerald-950/35 border-emerald-400/50 text-emerald-200'
                              : count > 0
                                ? 'bg-[#070a12] border-sky-500/40 text-sky-200 hover:border-sky-400'
                                : 'bg-[#070a12] border-slate-800/80 text-slate-400 hover:border-slate-700'
                          }`}
                        >
                          <span className="text-sm leading-none">{b.icon}</span>
                          <span className="text-[9.5px] font-mono-num font-bold mt-0.5">{count}/5</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Surface C: Clan Management, Recruitment, Roles & Exit (Single clean drawer card) */}
              <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 divide-y divide-slate-800/70 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setManageExpanded((v) => !v)}
                  className="w-full min-h-[48px] px-3.5 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-white/[0.02] transition"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <Crown className="w-4 h-4 text-amber-300 shrink-0" />
                    <span className="text-xs font-bold text-white truncate">
                      {canManageResearch
                        ? isEn
                          ? 'Clan Management & Recruitment'
                          : 'Управление кланом и набор'
                        : isEn
                          ? 'Clan Roles & Exit'
                          : 'Роли в клане и выход'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-xs tracking-wider text-slate-300">
                      {CLAN_ROLES.map((r) => getClanRoleIcon(r.id, roleLabels)).join(' ')}
                    </span>
                    {manageExpanded ? (
                      <ChevronUp className="w-4 h-4 text-slate-400" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-slate-400" />
                    )}
                  </div>
                </button>

                {manageExpanded && (
                  <div className="divide-y divide-slate-800/70 bg-[#080c15]">
                    {/* Global Recruitment Row */}
                    {canManageResearch && onSendGlobalClanRecruitment && (
                      <div className="px-3.5 py-3 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => setRecruitExpanded((v) => !v)}
                            className="flex items-center gap-1.5 min-w-0 text-left flex-1"
                          >
                            <Megaphone className="w-3.5 h-3.5 text-indigo-300 shrink-0" />
                            <span className="font-bold text-xs text-slate-100 truncate">
                              {isEn ? 'Global Chat Invite' : 'Зов в общий чат'}
                            </span>
                            <Pencil className="w-3 h-3 text-slate-500 shrink-0" />
                          </button>
                          <button
                            type="button"
                            disabled={recruitCooldownSecLeft > 0}
                            onClick={handleSendRecruitToGlobalChat}
                            className="min-h-[36px] px-3 rounded-xl bg-indigo-500/20 hover:bg-indigo-500/30 border border-indigo-400/45 text-indigo-100 text-[11px] font-bold flex items-center gap-1.5 shrink-0 transition disabled:opacity-50 font-mono-num whitespace-nowrap"
                          >
                            <span>📣</span>
                            <span>
                              {recruitCooldownSecLeft > 0
                                ? `${recruitCooldownSecLeft}s`
                                : isEn
                                  ? 'Send'
                                  : 'Отправить'}
                            </span>
                          </button>
                        </div>

                        {recruitExpanded && (
                          <div className="space-y-1">
                            <div className="flex items-center justify-end text-[10px] font-mono-num text-slate-500">
                              {recruitTextDraft.length}/110
                            </div>
                            <textarea
                              rows={2}
                              maxLength={110}
                              value={recruitTextDraft}
                              onChange={(e) => setRecruitTextDraft(e.target.value)}
                              placeholder={
                                isEn ? 'Invitation text for Global Chat...' : 'Текст приглашения в общий чат...'
                              }
                              className="w-full min-h-[56px] rounded-xl bg-[#0c101b] border border-slate-700/90 px-2.5 py-2 text-xs text-white leading-snug focus:outline-none focus:border-indigo-400 resize-none"
                            />
                          </div>
                        )}
                      </div>
                    )}

                    {/* Clan Roles List / Editor */}
                    <div className="px-3.5 py-3 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => setRolesExpanded((v) => !v)}
                          className="text-xs font-bold text-slate-200 flex items-center gap-1.5"
                        >
                          <span>{isEn ? 'Hierarchy & Permissions' : 'Иерархия ролей'}</span>
                          {rolesExpanded || editingRoles ? (
                            <ChevronUp className="w-3.5 h-3.5 text-slate-500" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5 text-slate-500" />
                          )}
                        </button>
                        {myRoleDef.canRenameRoles && onUpdateClanRoleNames && !editingRoles && (
                          <button
                            type="button"
                            onClick={handleStartEditRoles}
                            className="h-7 px-2.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 text-amber-200 text-[10px] font-bold flex items-center gap-1 transition"
                          >
                            <Pencil className="w-2.5 h-2.5" />
                            <span>{isEn ? 'Customize' : 'Настроить'}</span>
                          </button>
                        )}
                      </div>

                      {editingRoles ? (
                        <div className="space-y-2">
                          <p className="text-[11px] text-slate-400">
                            {isEn
                              ? 'Tap an icon to change it, or enter a custom title.'
                              : 'Нажми на значок слева, чтобы выбрать иконку, или впиши название.'}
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
                                      className={`h-9 px-2.5 rounded-xl border text-sm flex items-center gap-1 shrink-0 transition ${
                                        isPickerOpen
                                          ? 'bg-amber-500/25 border-amber-400 text-white'
                                          : 'bg-[#0c101b] border-slate-700 text-white'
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
                                      className="flex-1 h-9 rounded-xl bg-[#0c101b] border border-slate-700 px-3 text-xs text-white focus:outline-none focus:border-amber-400"
                                    />
                                  </div>

                                  {isPickerOpen && (
                                    <div className="rounded-xl bg-[#0c101b] border border-amber-500/35 p-1.5 grid grid-cols-10 gap-1">
                                      {CLAN_ROLE_ICON_CHOICES.map((ic) => (
                                        <button
                                          key={ic}
                                          type="button"
                                          onClick={() => {
                                            setRoleIconDrafts((prev) => ({ ...prev, [r.id]: ic }));
                                            setOpenIconPickerRole(null);
                                          }}
                                          className={`h-8 rounded-lg text-sm flex items-center justify-center transition ${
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
                          <div className="flex items-center justify-between gap-2 pt-1">
                            <button
                              type="button"
                              disabled={savingRoles}
                              onClick={handleResetRoles}
                              className="h-8 px-2.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-300 text-[11px] font-bold flex items-center gap-1"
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
                                className="h-8 px-2.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-300 text-[11px] font-bold"
                              >
                                {t.cancelBtn}
                              </button>
                              <button
                                type="button"
                                disabled={savingRoles}
                                onClick={handleSaveRoles}
                                className="h-8 px-3 rounded-lg bg-amber-500/25 hover:bg-amber-500/35 border border-amber-400/50 text-amber-100 text-[11px] font-bold disabled:opacity-50"
                              >
                                {savingRoles ? '...' : isEn ? 'Save' : 'Сохранить'}
                              </button>
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div className="divide-y divide-slate-800/60">
                          {(rolesExpanded ? CLAN_ROLES : CLAN_ROLES.slice(0, 4)).map((r) => {
                            const isMine = r.id === myRoleId;
                            const resolvedName = getClanRoleLabel(r.id, roleLabels, state.lang);
                            const resolvedIcon = getClanRoleIcon(r.id, roleLabels);
                            return (
                              <div
                                key={r.id}
                                className="py-2 first:pt-0 last:pb-0 flex items-center justify-between gap-2"
                              >
                                <div className="text-xs font-semibold text-white flex items-center gap-1.5 shrink-0">
                                  <span>{resolvedIcon}</span>
                                  <span>{resolvedName}</span>
                                  {isMine && (
                                    <span className="text-[10px] font-semibold text-sky-300">
                                      ({isEn ? 'you' : 'ты'})
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] text-slate-400 truncate text-right">
                                  {isEn ? r.enPerms : r.ruPerms}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Leave Clan Row */}
                <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-200 truncate">
                      {isEn ? 'Leave Clan' : 'Покинуть клан'}
                    </div>
                    <div className="text-[11px] text-slate-400 font-mono-num">
                      {myRoleId === 'leader'
                        ? isEn
                          ? '👑 → Deputy · 24h cooldown'
                          : '👑 → Заму · кд 24ч'
                        : isEn
                          ? '24h cooldown before rejoining'
                          : 'Ожидание 24ч перед вступлением'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setConfirmLeaveOpen(true)}
                    className="min-h-[38px] px-3 rounded-xl bg-rose-950/35 hover:bg-rose-950/60 border border-rose-500/40 text-rose-200 text-xs font-bold flex items-center gap-1.5 shrink-0 transition active:scale-95 whitespace-nowrap"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>{isEn ? 'Leave' : 'Выйти'}</span>
                  </button>
                </div>

                {/* Disband Clan Row (Leader only) */}
                {myRoleId === 'leader' && onDisbandClan && (
                  <div className="px-3.5 py-2.5 bg-rose-950/15 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-rose-200 truncate">
                        {isEn ? 'Disband Clan' : 'Распустить клан'}
                      </div>
                      <div className="text-[11px] text-rose-300/75 truncate">
                        {isEn ? 'Wipes chat, treasury & tech' : 'Удалит чат, казну и науку'}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setDisbandTagInput('');
                        setDisbandModalOpen(true);
                      }}
                      className="min-h-[38px] px-3 rounded-xl bg-rose-600/20 hover:bg-rose-600/35 border border-rose-500/50 text-rose-100 text-xs font-bold flex items-center gap-1.5 shrink-0 transition active:scale-95 whitespace-nowrap"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{isEn ? 'Disband' : 'Распустить'}</span>
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* RIGHT COLUMN: SHARED WEEKLY CLAN CONTRACTS (Hairline Ledger) */}
            <div className="lg:col-span-6">
              <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 divide-y divide-slate-800/70 overflow-hidden">
                <div className="px-3.5 py-3 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Swords className="w-4 h-4 text-amber-300 shrink-0" />
                    <span className="font-bold text-xs text-white truncate">
                      {isEn ? 'Weekly Contracts' : 'Контракты недели'}
                    </span>
                    <span className="text-xs font-mono-num font-bold text-amber-300 shrink-0">
                      {doneContractsCount}/{CLAN_WEEKLY_CONTRACTS.length}
                    </span>
                  </div>
                  <span className="text-[11px] font-mono-num text-slate-400 flex items-center gap-1 whitespace-nowrap shrink-0">
                    <Clock className="w-3 h-3 text-slate-500" />
                    {weekResetLabel}
                  </span>
                </div>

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
                  const exactHint =
                    def.id === 'cw_trades'
                      ? isEn
                        ? 'Counts closed Spot, Limit, and Futures trades from all clan members this week. Reward can be claimed once per member.'
                        : 'Считаются закрытые сделки на Споте, Лимитных ордерах и Фьючерсах от всех участников клана за неделю. Забрать награду может каждый участник.'
                      : def.id === 'cw_minigames'
                        ? isEn
                          ? 'Counts online wins by clan members in Mafia, Battleship, and Crypto Racing in the Games tab.'
                          : 'Считаются победы соклановцев в онлайн-Мафии, Морском бое и Крипто-Гонках во вкладке «Игры».'
                        : isEn
                          ? 'Counts all cash donations made by clan members to the Clan Treasury ($25–$250 buttons in HQ) this week.'
                          : 'Считаются любые пополнения казны клана участниками (кнопки $25–$250 в Штабе) за текущую неделю.';

                  return (
                    <div
                      key={def.id}
                      className={`px-3.5 py-3 space-y-2 ${
                        completed && !claimed ? 'bg-amber-500/[0.04]' : ''
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-2.5 min-w-0">
                          <span className="text-base leading-none mt-0.5 shrink-0">{def.icon}</span>
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-white leading-snug">
                              {isEn ? def.enTitle : def.ruTitle}
                            </div>
                            <div className="text-[11px] text-slate-400 leading-snug">
                              {isEn ? def.enDesc : def.ruDesc}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="text-xs font-mono-num font-bold text-slate-200 whitespace-nowrap">
                            {progText}
                          </span>
                          <InfoNotePopover
                            title={`${def.icon} ${isEn ? def.enTitle : def.ruTitle}`}
                            body={exactHint}
                            ariaLabel={isEn ? 'Contract details' : 'Подробнее о контракте'}
                            tone="amber"
                          />
                        </div>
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

                      <div className="flex items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] font-mono-num text-slate-300">
                          <span className="text-sky-300">+{def.clanXpReward} XP</span>
                          <span className="text-amber-300">+${def.clanTreasuryReward}</span>
                          {'memberVaultEnergy' in def && def.memberVaultEnergy ? (
                            <span className="text-emerald-300">+{def.memberVaultEnergy}⚡</span>
                          ) : null}
                          {'memberVaultStress' in def && def.memberVaultStress ? (
                            <span className="text-indigo-300">+{def.memberVaultStress}🧠</span>
                          ) : null}
                          <span className="text-slate-300">+{def.memberSeasonPts}🏆</span>
                        </div>

                        {claimed ? (
                          <span className="text-[11px] font-bold text-emerald-400 flex items-center gap-1 whitespace-nowrap shrink-0">
                            <Check className="w-3.5 h-3.5" />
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
                            className="min-h-[38px] px-3.5 rounded-xl bg-amber-500/25 hover:bg-amber-500/35 border border-amber-400/60 text-amber-100 text-xs font-extrabold transition active:scale-95 disabled:opacity-50 whitespace-nowrap shrink-0"
                          >
                            {busy ? '...' : isEn ? 'Claim' : 'Забрать'}
                          </button>
                        ) : (
                          <span className="text-[11px] font-mono-num text-slate-500 whitespace-nowrap shrink-0">
                            {pct}%
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        ) : (
          <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-6 text-center space-y-3">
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
                    ? 'Tech · Treasury · Weekly Contracts'
                    : 'Наука · Казна · Контракты недели'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onSetClanView('browse')}
              className="min-h-[44px] px-5 rounded-xl bg-indigo-600/25 hover:bg-indigo-600/35 border border-indigo-400/45 text-indigo-100 text-xs font-bold inline-flex items-center gap-1.5 transition"
            >
              <Crown className="w-4 h-4" />
              <span>{isEn ? 'Find or Create Clan' : 'Найти или создать клан'}</span>
            </button>
          </div>
        )
      )}

      {/* =====================================================================
          SUBVIEW 2: STRATEGIC CLAN RESEARCH TREE (NO PILL WALLS)
         ===================================================================== */}
      {clanView === 'research' && inClan && (
        <div className="space-y-3">
          {/* Overview + Expandable Boosts Ledger */}
          <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 divide-y divide-slate-800/70 overflow-hidden">
            <div className="px-3.5 py-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-extrabold text-white flex items-center gap-1.5">
                    <span>🧬</span>
                    <span>{isEn ? 'Clan Research Tree' : 'Древо науки клана'}</span>
                    <span
                      className={`font-mono-num ${
                        researchLimitReached ? 'text-amber-300' : 'text-emerald-300'
                      }`}
                    >
                      {boughtUpgradesCount}/{CLAN_MAX_RESEARCH_NODES}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-400 font-mono-num mt-0.5">
                    {t.clanTreasuryLabel}:{' '}
                    <strong className="text-emerald-400">{formatUsd(state.clanTreasury, 0)}</strong>
                  </div>
                </div>

                {canManageResearch && boughtUpgradesCount > 0 && onResetClanResearch && (
                  <button
                    type="button"
                    onClick={() => setConfirmResetResearchOpen(true)}
                    className="min-h-[36px] px-3 rounded-xl bg-rose-950/35 hover:bg-rose-950/60 border border-rose-500/40 text-rose-200 text-[11px] font-bold flex items-center gap-1.5 transition shrink-0"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>{isEn ? 'Reset' : 'Сброс'}</span>
                  </button>
                )}
              </div>

              <div className="h-1.5 rounded-full bg-slate-800/90 overflow-hidden">
                <div
                  className={`h-full transition-all ${
                    researchLimitReached
                      ? 'bg-gradient-to-r from-amber-400 to-orange-400'
                      : 'bg-gradient-to-r from-emerald-400 to-sky-400'
                  }`}
                  style={{
                    width: `${Math.min(100, Math.round((boughtUpgradesCount / CLAN_MAX_RESEARCH_NODES) * 100))}%`,
                  }}
                />
              </div>
            </div>

            {/* Clean Expandable Active Boosts Summary with Visual Icons */}
            <div>
              <button
                type="button"
                onClick={() => setBoostsExpanded((v) => !v)}
                className="w-full min-h-[44px] px-3.5 py-2 flex items-center justify-between gap-2 text-left hover:bg-white/[0.02] transition"
              >
                <div className="min-w-0 flex items-center gap-2">
                  <Sparkles className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span className="text-xs font-semibold text-slate-200 truncate">
                    {isEn ? 'Active Clan Boosts' : 'Активные бонусы клана'}
                  </span>
                  <span className="px-1.5 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/30 text-[10.5px] font-mono-num text-emerald-300 font-bold shrink-0">
                    ⚔️ +{researchSummary.totalWarPnlPct}% PnL
                  </span>
                </div>
                <div className="flex items-center gap-1.5 text-[11px] font-mono-num text-slate-400 shrink-0">
                  <span>{activeBoostLedger.length}</span>
                  {boostsExpanded ? (
                    <ChevronUp className="w-4 h-4" />
                  ) : (
                    <ChevronDown className="w-4 h-4" />
                  )}
                </div>
              </button>

              {boostsExpanded && (
                <div className="px-3.5 pb-3 pt-1.5 grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1.5 border-t border-slate-800/60 bg-[#080c15]">
                  {activeBoostLedger.map((item) => (
                    <div
                      key={item.label}
                      className="flex items-center justify-between gap-2 py-1 border-b border-slate-800/40 last:border-b-0 text-[11px]"
                    >
                      <span className="text-slate-300 truncate flex items-center gap-1.5">
                        <span className="shrink-0">{item.icon}</span>
                        <span className="truncate">{item.label}</span>
                      </span>
                      <span className={`font-mono-num font-bold shrink-0 ${STAT_TEXT_CLASS[item.tone]}`}>
                        {item.value}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* 5 Branch Switcher */}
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
                  className={`min-h-[52px] px-1 rounded-xl text-center transition flex flex-col items-center justify-center gap-0.5 ${
                    isSelected
                      ? 'bg-emerald-500/20 text-white border border-emerald-400/50'
                      : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900/60 border border-transparent'
                  }`}
                >
                  <span className="text-base leading-none">{b.icon}</span>
                  <span className="text-[10px] font-bold leading-tight whitespace-nowrap">
                    {isEn ? b.enTab : b.ruTab}
                  </span>
                  <span
                    className={`text-[9.5px] font-mono-num font-bold leading-none ${
                      isMaxed ? 'text-emerald-300' : count > 0 ? 'text-sky-300' : 'text-slate-500'
                    }`}
                  >
                    {count}/5
                  </span>
                </button>
              );
            })}
          </div>

          {/* Selected Branch Nodes (Restored Icons, Badges & Clean Hierarchy) */}
          <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 divide-y divide-slate-800/70 overflow-hidden">
            <div className="px-3.5 py-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-400/35 flex items-center justify-center text-lg shrink-0">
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
              <span className="text-xs font-mono-num font-bold text-emerald-300 shrink-0">
                {activeBranchNodes.filter((n) => Boolean(state.clanUpgrades[n.id])).length}/5
              </span>
            </div>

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
              const chips = getClanUpgradeChips(upg.id, state.lang);

              return (
                <div
                  key={upg.id}
                  className={`px-3.5 py-3 space-y-2 ${
                    bought
                      ? 'bg-emerald-500/[0.04]'
                      : !prevBought
                        ? 'opacity-70'
                        : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2.5">
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <div className="relative shrink-0">
                        <div
                          className={`w-9 h-9 rounded-xl border text-base flex items-center justify-center ${
                            bought
                              ? 'bg-emerald-500/15 border-emerald-400/50'
                              : prevBought
                                ? 'bg-sky-500/10 border-sky-400/40'
                                : 'bg-slate-900 border-slate-800 grayscale opacity-70'
                          }`}
                        >
                          {upg.icon}
                        </div>
                        <span
                          className={`absolute -bottom-1 -right-1 px-1 min-w-[16px] h-4 rounded-md border text-[9px] font-mono-num font-extrabold flex items-center justify-center ${
                            bought
                              ? 'bg-emerald-500 text-slate-950 border-emerald-300'
                              : prevBought
                                ? 'bg-[#0c101b] text-sky-300 border-sky-400/50'
                                : 'bg-slate-900 text-slate-500 border-slate-700'
                          }`}
                        >
                          {bought ? '✓' : TIER_ROMAN[idx] || upg.tier}
                        </span>
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-xs font-bold text-white leading-snug">
                            {isEn ? upg.enName : upg.ruName}
                          </span>
                          <span
                            className={`text-[10px] font-mono-num px-1.5 py-0.2 rounded shrink-0 ${
                              levelMet
                                ? 'bg-slate-900 text-slate-400 border border-slate-800'
                                : 'bg-amber-950/50 text-amber-300 border border-amber-500/35'
                            }`}
                          >
                            Lv.{upg.minLevel}+
                          </span>
                        </div>
                        {!bought && (
                          <div className="text-[10.5px] font-mono-num text-slate-400 mt-0.5">
                            <span className={treasuryMet ? 'text-emerald-300 font-semibold' : 'text-slate-400'}>
                              ${upg.costTreasury} {isEn ? 'treasury' : 'из казны'}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>

                    {bought ? (
                      <span className="px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/35 text-[11px] font-bold text-emerald-300 flex items-center gap-1 shrink-0 whitespace-nowrap">
                        <Check className="w-3.5 h-3.5" />
                        <span>{isEn ? 'Done' : 'Изучено'}</span>
                      </span>
                    ) : !prevBought ? (
                      <span className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800 text-[11px] font-semibold text-slate-500 flex items-center gap-1 shrink-0 whitespace-nowrap">
                        <Lock className="w-3 h-3" />
                        <span>
                          {isEn ? `Tier ${upg.tier - 1}` : `Ступ. ${TIER_ROMAN[idx - 1] || upg.tier - 1}`}
                        </span>
                      </span>
                    ) : researchLimitReached ? (
                      <span className="px-2.5 py-1 rounded-lg bg-amber-950/35 border border-amber-500/35 text-[11px] font-mono-num font-bold text-amber-300 shrink-0 whitespace-nowrap">
                        15/15 MAX
                      </span>
                    ) : !canManageResearch ? (
                      <span
                        title={
                          isEn
                            ? 'Only Clan Leader and Deputies can research'
                            : 'Изучать могут глава и заместители'
                        }
                        className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800 text-[11px] font-mono-num text-slate-400 shrink-0 whitespace-nowrap"
                      >
                        {isEn ? 'Leader/Dep' : 'Глава/Зам'}
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={!canResearch}
                        onClick={() => onBuyClanUpgrade(upg.id)}
                        className={`min-h-[38px] px-3.5 rounded-xl text-xs font-bold font-mono-num shrink-0 transition whitespace-nowrap ${
                          canResearch
                            ? 'bg-emerald-600/25 hover:bg-emerald-600/40 border border-emerald-400/50 text-emerald-100 active:scale-95'
                            : 'bg-slate-900 border border-slate-800 text-slate-500 cursor-not-allowed'
                        }`}
                      >
                        {!levelMet ? `Lv.${upg.minLevel}` : `$${upg.costTreasury}`}
                      </button>
                    )}
                  </div>

                  {/* Restored Visual Stat Chips with Icons */}
                  <div className="pl-11 flex flex-wrap items-center gap-1.5 text-[11px] font-mono-num font-bold">
                    {chips.map((chip) => (
                      <span
                        key={chip.text}
                        className={`px-2 py-0.5 rounded-md border whitespace-nowrap ${STAT_CHIP_CLASS[chip.tone]}`}
                      >
                        {chip.text}
                      </span>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* =====================================================================
          SUBVIEW 3: CLAN ROSTER (CLEAN HAIRLINE DIRECTORY)
         ===================================================================== */}
      {clanView === 'roster' && (
        inClan ? (
          <div className="space-y-3">
            {/* Single-Surface 4-Metric Quota Bar */}
            <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-800/70 text-center text-[11px] font-mono-num overflow-hidden">
              <div className="px-2 py-2.5">
                <div className="text-slate-400 text-[10px]">
                  {getClanRoleLabel('leader', roleLabels, state.lang)}
                </div>
                <div className="font-bold text-amber-300 mt-0.5">
                  {getClanRoleIcon('leader', roleLabels)} 1/1
                </div>
              </div>
              <div className="px-2 py-2.5">
                <div className="text-slate-400 text-[10px]">
                  {getClanRoleLabel('deputy', roleLabels, state.lang)}
                </div>
                <div className={`font-bold mt-0.5 ${deputyCount >= deputyLimit ? 'text-amber-400' : 'text-sky-300'}`}>
                  {getClanRoleIcon('deputy', roleLabels)} {deputyCount}/{deputyLimit}
                </div>
              </div>
              <div className="px-2 py-2.5">
                <div className="text-slate-400 text-[10px]">
                  {getClanRoleLabel('officer', roleLabels, state.lang)}
                </div>
                <div className={`font-bold mt-0.5 ${officerCount >= officerLimit ? 'text-amber-400' : 'text-sky-300'}`}>
                  {getClanRoleIcon('officer', roleLabels)} {officerCount}/{officerLimit}
                </div>
              </div>
              <div className="px-2 py-2.5">
                <div className="text-slate-400 text-[10px]">{isEn ? 'Members' : 'Состав'}</div>
                <div className="font-bold text-emerald-400 mt-0.5">
                  👥 {clanRoster.length}/{maxMembers}
                </div>
              </div>
            </div>

            {/* Clean Hairline Member Rows */}
            <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 divide-y divide-slate-800/70 overflow-hidden">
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
                  <div key={m.id} className={m.isPlayer ? 'bg-emerald-500/[0.06]' : ''}>
                    <button
                      type="button"
                      disabled={!canInspect}
                      onClick={() =>
                        onInspectPlayer?.({
                          id: m.id,
                          nick: m.nick,
                          avatar: m.avatar,
                          isPlayer: m.isPlayer,
                          ...(state.customSyndicate?.tag ? { tag: state.customSyndicate.tag } : {}),
                          ...(typeof m.isOnline === 'boolean' ? { isOnline: m.isOnline } : {}),
                        })
                      }
                      className="w-full min-h-[56px] text-left flex items-center justify-between gap-2.5 px-3.5 py-2.5 transition hover:bg-white/[0.02] disabled:cursor-default"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="relative w-8 h-8 shrink-0">
                          <span className="w-8 h-8 rounded-xl bg-slate-900 border border-slate-700/80 overflow-hidden flex items-center justify-center">
                            <AvatarDisplay
                              avatar={m.isPlayer && state.profileHidden ? '🕵️' : m.avatar}
                              emojiClassName="text-base"
                            />
                          </span>
                          {m.isOnline && !(m.isPlayer && state.profileHidden) && (
                            <span
                              title={isEn ? 'Online' : 'Онлайн'}
                              className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-400 ring-2 ring-[#0c101b]"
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
                          <div className="text-[11px] text-slate-400 font-mono-num">
                            {isEn ? 'Contrib:' : 'Взнос:'} {formatUsd(m.contrib, 0)}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <div className="text-right font-mono-num leading-tight">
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
                        {canInspect && <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />}
                      </div>
                    </button>

                    {(showRolePicker || showKickBtn || showTransferBtn) && (
                      <div className="px-3.5 py-2 bg-[#080c15] border-t border-slate-800/50 flex flex-wrap items-center justify-between gap-2">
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
                            className="min-h-[36px] max-w-[185px] sm:max-w-[215px] truncate rounded-lg bg-slate-900 border border-slate-700/90 px-2.5 text-[11px] font-semibold text-white focus:outline-none focus:border-sky-400 disabled:opacity-50"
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
                              className="min-h-[36px] px-2.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 text-amber-200 text-[11px] font-bold flex items-center gap-1.5 transition disabled:opacity-50 whitespace-nowrap"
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
                                  className="min-h-[36px] px-3 rounded-lg bg-rose-600/35 hover:bg-rose-600/50 border border-rose-400/60 text-rose-100 text-[11px] font-bold disabled:opacity-50"
                                >
                                  {isEn ? 'Kick!' : 'Кик!'}
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => setKickConfirmId(null)}
                                  className="min-h-[36px] px-2.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-300 text-[11px] font-bold"
                                >
                                  ✕
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => setKickConfirmId(m.id)}
                                className="min-h-[36px] px-2.5 rounded-lg bg-rose-950/45 hover:bg-rose-950/70 border border-rose-500/40 text-rose-200 text-[11px] font-bold flex items-center gap-1.5 transition disabled:opacity-50 whitespace-nowrap"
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
          <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-6 text-center space-y-2">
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

      {/* =====================================================================
          SUBVIEW 4: WAR & DAILY TOURNAMENT
         ===================================================================== */}
      {clanView === 'war' && (
        <div className="space-y-3">
          {/* Whale Wave Card */}
          <div
            className={`rounded-2xl p-3.5 border space-y-3 ${
              whale.isActive
                ? 'bg-sky-950/30 border-sky-400/50'
                : 'bg-[#0c101b] border-slate-800/90'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="text-2xl shrink-0">🐋</span>
                <div className="min-w-0">
                  <div className="text-sm font-bold text-white leading-snug">{t.whalePanelTitle}</div>
                  <div className="text-xs font-mono-num text-sky-300">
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
              className="w-full min-h-[44px] rounded-xl bg-sky-600/25 hover:bg-sky-600/35 border border-sky-400/45 text-sky-100 text-xs font-bold flex items-center justify-center gap-1.5 transition"
            >
              <span>{isEn ? `Trade ${whale.coinId} Now` : `Открыть ${whale.coinId} на бирже`}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          {/* Daily Standings Table */}
          <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 divide-y divide-slate-800/70 overflow-hidden">
            <div className="px-3.5 py-3 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-sm font-bold text-white leading-snug">{t.dailyTournamentTitle}</div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  {inClan ? (
                    <>
                      {mySyndicate.icon} <strong className="text-amber-300">[{mySyndicate.tag}]</strong> ·{' '}
                      {isEn ? 'Your PnL:' : 'Твой PnL:'}{' '}
                      <strong className={state.dailyTournamentPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                        {state.dailyTournamentPnl >= 0 ? '+' : ''}
                        {formatUsd(state.dailyTournamentPnl)}
                      </strong>
                    </>
                  ) : (
                    <span>
                      {isEn
                        ? 'Join or found a clan for daily prizes'
                        : 'Вступи в клан или создай свой для участия в призах'}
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
              <div className="px-4 py-6 text-center text-xs text-slate-400">
                {isEn
                  ? 'No player clans exist yet. Found the very first clan!'
                  : 'Кланов пока нет — первый клан ещё никто не создал!'}
              </div>
            ) : (
              directoryClans.map((syn, idx) => {
                const isMine = inClan && state.customSyndicate?.tag === syn.tag;
                return (
                  <div
                    key={syn.tag}
                    className={`flex items-center justify-between px-3.5 py-2.5 ${
                      isMine ? 'bg-sky-500/[0.08]' : ''
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="text-xs font-bold text-slate-400 w-5 font-mono-num">#{idx + 1}</span>
                      <span className="text-lg shrink-0">{syn.icon}</span>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-white truncate">
                          [{syn.tag}] {syn.name}
                        </div>
                        <div className="text-[11px] text-slate-400 font-mono-num">
                          {syn.members} {isEn ? 'm.' : 'уч.'}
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
              })
            )}
          </div>
        </div>
      )}

      {/* =====================================================================
          SUBVIEW 5: CLAN DIRECTORY & FOUNDING
         ===================================================================== */}
      {clanView === 'browse' && (
        <div className="space-y-3">
          {inClan && (
            <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 min-w-0 text-slate-300">
                <Lock className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                <span className="leading-snug">
                  {isEn
                    ? 'Leave your current clan before joining or founding another (24h cooldown).'
                    : 'Чтобы сменить или создать другой клан, сначала выйди из текущего (кд 24ч).'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setConfirmLeaveOpen(true)}
                className="min-h-[36px] px-3 rounded-xl bg-rose-950/35 hover:bg-rose-950/60 border border-rose-500/40 text-rose-200 text-xs font-bold shrink-0 whitespace-nowrap transition"
              >
                {isEn ? 'Leave' : 'Выйти'}
              </button>
            </div>
          )}

          {/* Streamlined Create Clan Card (collapsed icon picker saves ~110px) */}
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

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={isOnCooldown || creatingClan}
                  onClick={() => setIconPickerOpen((v) => !v)}
                  title={isEn ? 'Choose emblem' : 'Выбрать эмблему'}
                  className={`w-11 h-11 rounded-xl border text-xl flex items-center justify-center shrink-0 transition ${
                    iconPickerOpen
                      ? 'bg-amber-500/20 border-amber-400'
                      : 'bg-[#070a12] border-slate-700 hover:border-amber-400/60'
                  }`}
                >
                  {customIcon}
                </button>
                <input
                  type="text"
                  maxLength={4}
                  disabled={isOnCooldown || creatingClan}
                  value={customTag}
                  onChange={(e) => setCustomTag(e.target.value.toUpperCase())}
                  placeholder={t.customSyndicateTagPh}
                  className="w-24 h-11 rounded-xl bg-[#070a12] border border-slate-700 px-2.5 text-xs font-mono-num font-bold text-white uppercase focus:outline-none focus:border-amber-400 disabled:opacity-45"
                />
                <input
                  type="text"
                  maxLength={20}
                  disabled={isOnCooldown || creatingClan}
                  value={customName}
                  onChange={(e) => setCustomName(e.target.value)}
                  placeholder={t.customSyndicateNamePh}
                  className="flex-1 min-w-0 h-11 rounded-xl bg-[#070a12] border border-slate-700 px-3 text-xs text-white focus:outline-none focus:border-amber-400 disabled:opacity-45"
                />
              </div>

              {iconPickerOpen && (
                <div className="grid grid-cols-6 sm:grid-cols-8 gap-1.5 pt-0.5">
                  {CLAN_ICONS.map((ic) => (
                    <button
                      key={ic}
                      type="button"
                      disabled={isOnCooldown || creatingClan}
                      onClick={() => {
                        setCustomIcon(ic);
                        setIconPickerOpen(false);
                      }}
                      className={`h-9 rounded-lg border text-base flex items-center justify-center transition ${
                        customIcon === ic
                          ? 'bg-amber-500/25 border-amber-400'
                          : 'bg-[#070a12] border-slate-800 hover:border-slate-600'
                      }`}
                    >
                      {ic}
                    </button>
                  ))}
                </div>
              )}

              <input
                type="text"
                maxLength={120}
                disabled={isOnCooldown || creatingClan}
                value={customMotto}
                onChange={(e) => setCustomMotto(e.target.value)}
                placeholder={isEn ? 'Clan motto (optional, up to 120 chars)' : 'Девиз клана (необязательно)'}
                className="w-full h-10 rounded-xl bg-[#070a12] border border-slate-800 px-3 text-xs text-slate-200 focus:outline-none focus:border-amber-400 disabled:opacity-45"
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
                className="w-full min-h-[44px] rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/45 text-amber-100 text-xs font-bold transition disabled:opacity-45 font-mono-num"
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

          {/* Player Clans Directory */}
          <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 divide-y divide-slate-800/70 overflow-hidden">
            <div className="px-3.5 py-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="font-bold text-xs text-white flex items-center gap-1.5">
                  <Users className="w-4 h-4 text-sky-400 shrink-0" />
                  <span>{isEn ? 'Player Clans' : 'Кланы игроков'}</span>
                </div>
                <span className="text-xs font-mono-num text-slate-400">{directoryClans.length}</span>
              </div>

              {directoryClans.length > 3 && (
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={isEn ? 'Search by tag or name...' : 'Поиск по тегу или названию...'}
                    className="w-full h-10 rounded-xl bg-[#070a12] border border-slate-800 pl-8 pr-3 text-xs text-white focus:outline-none focus:border-sky-400"
                  />
                </div>
              )}
            </div>

            {filteredClans.length === 0 ? (
              <div className="px-4 py-8 text-center space-y-1.5">
                <div className="w-10 h-10 mx-auto rounded-xl bg-slate-800/70 flex items-center justify-center text-slate-300">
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
              filteredClans.map((syn) => {
                const isJoined = inClan && state.customSyndicate?.tag === syn.tag;
                const clanLevel = syn.level || 1;
                const clanMax = syn.maxMembers || getClanMaxMembers(clanLevel);
                const isFull = !isJoined && syn.members >= clanMax;
                const blocked = isJoined || inClan || isOnCooldown || isFull || joiningTag === syn.tag;

                return (
                  <div
                    key={syn.tag}
                    className={`px-3.5 py-3 flex items-center justify-between gap-3 ${
                      isJoined ? 'bg-emerald-500/[0.06]' : ''
                    }`}
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="text-base shrink-0">{syn.icon}</span>
                        <span className="text-xs font-bold text-white truncate">
                          [{syn.tag}] {syn.name}
                        </span>
                      </div>
                      <div className="text-[11px] font-mono-num text-slate-400 flex flex-wrap items-center gap-x-1.5">
                        <span className="text-sky-300 font-semibold">Lv.{clanLevel}</span>
                        <span>·</span>
                        <span className={syn.members >= clanMax ? 'text-amber-400 font-semibold' : ''}>
                          {syn.members}/{clanMax} {isEn ? 'm.' : 'уч.'}
                        </span>
                        {syn.onlineCount > 0 && (
                          <>
                            <span>·</span>
                            <span className="text-emerald-400">{syn.onlineCount} {isEn ? 'on' : 'онл.'}</span>
                          </>
                        )}
                        <span>·</span>
                        <span className={syn.teamPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                          {syn.teamPnl >= 0 ? '+' : ''}
                          {formatUsd(syn.teamPnl, 0)}
                        </span>
                      </div>
                      {syn.motto && (
                        <p className="text-[11px] text-slate-400 leading-snug line-clamp-1">{syn.motto}</p>
                      )}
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
                      className={`min-h-[40px] px-3.5 rounded-xl text-xs font-bold transition shrink-0 whitespace-nowrap ${
                        isJoined
                          ? 'bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 cursor-default'
                          : blocked
                            ? 'bg-slate-900 border border-slate-800 text-slate-500 cursor-not-allowed font-mono-num'
                            : 'bg-indigo-600/25 hover:bg-indigo-600/35 border border-indigo-400/45 text-indigo-100 active:scale-95'
                      }`}
                    >
                      {isJoined
                        ? t.joinedBadge
                        : isFull
                          ? isEn
                            ? 'Full'
                            : 'Мест нет'
                          : joiningTag === syn.tag
                            ? isEn
                              ? 'Joining...'
                              : 'Вступаем...'
                            : inClan
                              ? isEn
                                ? 'In clan'
                                : 'В клане'
                              : isOnCooldown
                                ? `⏳ ${cooldownText}`
                                : t.joinBtn}
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* CONFIRMATION DIALOGS */}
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
