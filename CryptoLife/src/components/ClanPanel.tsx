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
  Settings,
} from 'lucide-react';
import {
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
import { getNameStyleClass } from '../core/nameStyles';
import { ConfirmDialog } from './ConfirmDialog';
import { AvatarDisplay } from './AvatarDisplay';
import { InfoNotePopover } from './InfoNotePopover';
import { SwipeSheet } from './SwipeSheet';
import { ClanBrowseView } from './clan/ClanBrowseView';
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
import type { ClanInviteRow, RemoteClan, RemoteClanMember } from '../utils/api/socialApi';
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
import { getClanUpgradeChips, STAT_TEXT_CLASS } from '../utils/statChips';
import { useClockMs } from '../utils/clockStore';

interface ClanPanelProps {
  state: GameState;
  coins: Coin[];
  playerName: string;
  nowMs?: number;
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

const ClanPanelInner: React.FC<ClanPanelProps> = ({
  state,
  playerName,
  nowMs: propNowMs,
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
  const clockNowMs = useClockMs(1000, propNowMs === undefined);
  const nowMs = propNowMs ?? clockNowMs;
  const t = I18N[state.lang];
  const isEn = state.lang === 'en';
  const inClan = hasClan(state);
  const cooldownLeftMs = Math.max(0, (state.clanCooldownUntilMs || 0) - nowMs);
  const isOnCooldown = !inClan && cooldownLeftMs > 0;
  const cooldownText = formatDurationHhMmSs(cooldownLeftMs, state.lang);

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

  // Treasury donate & research & contracts state
  const [donateAmt, setDonateAmt] = useState(100);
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

  const utcDaily = getUtcDayCountdown(nowMs);
  const whale = getWhaleWaveState(nowMs);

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
    <div className="screen-enter space-y-3.5">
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
                  ? 'bg-emerald-500/10 border-emerald-400/30'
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
                    <span className="text-emerald-300 font-semibold font-mono-num">
                      Lv.{clanLv.current.level}/{CLAN_LEVELS.length}
                    </span>
                    <span className="mx-1.5 text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
                    <span className="text-slate-300 font-medium">
                      {isEn ? clanRole.en : clanRole.ru}
                    </span>
                  </>
                ) : isOnCooldown ? (
                  <span className="text-amber-300 font-mono-num font-semibold">
                    {isEn ? `Cooldown: ${cooldownText}` : `Ожидание: ${cooldownText}`}
                  </span>
                ) : (
                  <span>
                    {isEn
                      ? 'Free agent | Join a clan or found yours'
                      : 'Без клана | Вступи в клан или создай свой'}
                  </span>
                )}
              </div>
            </div>
          </div>

          {inClan && (
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={onOpenClanChat}
                className="relative min-h-[38px] px-3 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-slate-100 text-xs font-bold flex items-center gap-1.5 shrink-0 transition active:scale-95 whitespace-nowrap"
              >
                <MessageSquare className="w-3.5 h-3.5 text-emerald-300" />
                <span>{t.openClanChatBtn}</span>
                {state.unreadClanChat && (
                  <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
                )}
              </button>
              <button
                type="button"
                onClick={() => setManageExpanded(true)}
                aria-label={isEn ? 'Clan Management' : 'Управление кланом'}
                title={isEn ? 'Clan Management' : 'Управление кланом'}
                className="min-h-[38px] w-9 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-slate-300 hover:text-white flex items-center justify-center shrink-0 transition active:scale-95"
              >
                <Settings className="w-4 h-4" />
              </button>
            </div>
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

      {/* 2. CLEAN UNDERLINE SUBTAB BAR */}
      <div
        className={`grid ${
          inClan ? 'grid-cols-5' : 'grid-cols-2'
        } border-b border-slate-800/90 bg-[#0a0f1c]/70 rounded-t-xl`}
      >
        {inClan ? (
          <>
            <button
              type="button"
              onClick={() => onSetClanView('hq')}
              className={`relative min-h-[44px] px-1 rounded-t-xl transition flex flex-col items-center justify-center gap-0.5 ${
                clanView === 'hq'
                  ? 'text-white bg-white/[0.055] after:absolute after:inset-x-1.5 after:bottom-0 after:h-[2.5px] after:rounded-full after:bg-emerald-400'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Shield className={`w-4 h-4 shrink-0 ${clanView === 'hq' ? 'text-emerald-400' : ''}`} />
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
              className={`relative min-h-[44px] px-1 rounded-t-xl transition flex flex-col items-center justify-center gap-0.5 ${
                clanView === 'research'
                  ? 'text-white bg-white/[0.055] after:absolute after:inset-x-1.5 after:bottom-0 after:h-[2.5px] after:rounded-full after:bg-emerald-400'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <FlaskConical className={`w-4 h-4 shrink-0 ${clanView === 'research' ? 'text-emerald-400' : ''}`} />
              <span className="text-[10.5px] font-bold leading-none whitespace-nowrap">
                {isEn ? 'Tech' : 'Наука'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => onSetClanView('roster')}
              className={`relative min-h-[44px] px-1 rounded-t-xl transition flex flex-col items-center justify-center gap-0.5 ${
                clanView === 'roster'
                  ? 'text-white bg-white/[0.055] after:absolute after:inset-x-1.5 after:bottom-0 after:h-[2.5px] after:rounded-full after:bg-emerald-400'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Users className={`w-4 h-4 shrink-0 ${clanView === 'roster' ? 'text-emerald-400' : ''}`} />
              <span className="text-[10.5px] font-bold leading-none whitespace-nowrap">
                {isEn ? 'Roster' : 'Состав'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => onSetClanView('war')}
              className={`relative min-h-[44px] px-1 rounded-t-xl transition flex flex-col items-center justify-center gap-0.5 ${
                clanView === 'war'
                  ? 'text-white bg-white/[0.055] after:absolute after:inset-x-1.5 after:bottom-0 after:h-[2.5px] after:rounded-full after:bg-emerald-400'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Swords className={`w-4 h-4 shrink-0 ${clanView === 'war' ? 'text-emerald-400' : ''}`} />
              <span className="text-[10.5px] font-bold leading-none whitespace-nowrap">
                {isEn ? 'Wars' : 'Битвы'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => onSetClanView('browse')}
              className={`relative min-h-[44px] px-1 rounded-t-xl transition flex flex-col items-center justify-center gap-0.5 ${
                clanView === 'browse'
                  ? 'text-white bg-white/[0.055] after:absolute after:inset-x-1.5 after:bottom-0 after:h-[2.5px] after:rounded-full after:bg-emerald-400'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Trophy className={`w-4 h-4 shrink-0 ${clanView === 'browse' ? 'text-emerald-400' : ''}`} />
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
              className={`relative min-h-[44px] px-3 rounded-t-xl text-xs font-extrabold transition flex items-center justify-center gap-1.5 ${
                clanView === 'browse'
                  ? 'text-white bg-white/[0.055] after:absolute after:inset-x-3 after:bottom-0 after:h-[2.5px] after:rounded-full after:bg-emerald-400'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Trophy className={`w-4 h-4 shrink-0 ${clanView === 'browse' ? 'text-amber-300' : ''}`} />
              <span>{isEn ? 'Clan Directory' : 'Каталог кланов'}</span>
            </button>
            <button
              type="button"
              onClick={() => onSetClanView('war')}
              className={`relative min-h-[44px] px-3 rounded-t-xl text-xs font-extrabold transition flex items-center justify-center gap-1.5 ${
                clanView === 'war'
                  ? 'text-white bg-white/[0.055] after:absolute after:inset-x-3 after:bottom-0 after:h-[2.5px] after:rounded-full after:bg-emerald-400'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Swords className={`w-4 h-4 shrink-0 ${clanView === 'war' ? 'text-rose-300' : ''}`} />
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
                {announcementBy ? ` | ${announcementBy}` : ''}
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
                        {isEn ? 'From' : 'От'} <strong className="text-slate-200">{inv.inviterNick}</strong> |{' '}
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
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-start pt-0.5">
            {/* LEFT COLUMN: INFO, DONATE, TECH SHORTCUT & MANAGEMENT */}
            <div className="lg:col-span-6 space-y-3.5">
              {/* Card 1: Motto + Announcement (standalone clean surface) */}
              <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 overflow-hidden">
                <div className="px-3.5 py-2.5 bg-sky-500/[0.06] border-b border-sky-400/20 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-6 h-6 rounded-lg bg-sky-500/15 border border-sky-400/30 text-sky-300 flex items-center justify-center shrink-0">
                      <Shield className="w-3.5 h-3.5" />
                    </span>
                    <span className="text-[13px] font-bold text-sky-200 tracking-tight truncate">
                      {isEn ? 'Clan Motto' : 'Девиз клана'}
                    </span>
                  </div>
                  {myRoleDef.canEditMotto && onUpdateClanMotto && !editingMotto && (
                    <button
                      type="button"
                      onClick={handleStartEditMotto}
                      title={isEn ? 'Edit motto' : 'Изменить девиз'}
                      className="h-7 w-7 rounded-lg text-sky-200/80 hover:text-white hover:bg-sky-500/15 flex items-center justify-center shrink-0 transition"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <div className="px-3.5 py-3 space-y-2.5">
                  <div className="min-w-0">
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
                        <p className="text-xs text-slate-200 leading-relaxed break-words">
                          {isEn ? mySyndicate.enMotto : mySyndicate.ruMotto}
                        </p>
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
                              {announcementBy ? ` | ${announcementBy}` : ''}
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
              </div>

              {/* Card 2: Treasury Donate (standalone clean card) */}
              <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 overflow-hidden">
                <div className="px-3.5 py-2.5 bg-amber-500/[0.06] border-b border-amber-400/20 flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 min-w-0">
                    <span className="w-6 h-6 rounded-lg bg-amber-500/15 border border-amber-400/30 text-amber-300 flex items-center justify-center shrink-0">
                      <Coins className="w-3.5 h-3.5" />
                    </span>
                    <span className="text-[13px] font-bold text-amber-200 tracking-tight truncate">
                      {t.clanDonateTitle}
                    </span>
                  </span>
                  <span className="text-[11px] font-mono-num text-amber-200/75 shrink-0">
                    {t.clanContribLabel}:{' '}
                    <strong className="text-amber-100">{formatUsd(state.clanContribTotal, 0)}</strong>
                  </span>
                </div>
                <div className="p-3.5 space-y-2.5">
                  {(() => {
                    const clampedDonate = Math.min(5000, Math.max(25, Math.round(donateAmt / 25) * 25));
                    const xpGain = Math.max(5, Math.round(clampedDonate * 0.6));
                    const canAfford = state.balance >= clampedDonate;
                    return (
                      <>
                        <div className="flex items-center justify-between gap-2 text-xs font-mono-num">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="text-sm font-black text-amber-200">
                              ${clampedDonate.toLocaleString('en-US')}
                            </span>
                            <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
                            <span className="text-[11px] font-bold text-emerald-300">+{xpGain} XP</span>
                          </div>
                          <span className="text-[10px] text-slate-400 shrink-0">$25 — $5,000</span>
                        </div>

                        <div className="flex items-center gap-3">
                          <input
                            type="range"
                            min={25}
                            max={5000}
                            step={25}
                            value={clampedDonate}
                            onChange={(e) => setDonateAmt(Number(e.target.value))}
                            aria-label={t.clanDonateTitle}
                            className="flex-1 min-w-0 h-2 accent-amber-400 cursor-pointer"
                          />
                          <button
                            type="button"
                            disabled={!canAfford}
                            onClick={() => onContributeClan(clampedDonate)}
                            className={`h-10 px-4 rounded-xl border text-xs font-extrabold shrink-0 transition whitespace-nowrap ${
                              canAfford
                                ? 'bg-amber-500 hover:bg-amber-400 border-amber-300/60 text-slate-950 shadow-[0_3px_12px_rgba(245,158,11,0.22)] active:scale-95'
                                : 'bg-slate-900 border-slate-800 text-slate-500 cursor-not-allowed opacity-60'
                            }`}
                          >
                            {isEn ? 'Donate' : 'Внести'}
                          </button>
                        </div>
                      </>
                    );
                  })()}
                </div>
              </div>

              {/* Card 3: Compact Research Tree Link (keeps HQ uncluttered; branches live in Tech tab) */}
              <button
                type="button"
                onClick={() => onSetClanView('research')}
                className="w-full rounded-2xl bg-[#0c101b] hover:bg-[#111828] border border-slate-800/90 px-3.5 py-3 flex items-center justify-between gap-2 text-left group transition"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-7 h-7 rounded-lg bg-indigo-500/15 border border-indigo-400/30 text-indigo-300 flex items-center justify-center shrink-0">
                    <FlaskConical className="w-3.5 h-3.5" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-[13px] font-bold text-slate-100 tracking-tight truncate">
                      {isEn ? 'Clan Research Tree' : 'Древо науки клана'}
                    </div>
                    <div className="text-[11px] font-mono-num text-slate-400">
                      {isEn ? 'Researched:' : 'Изучено:'}{' '}
                      <span className="text-indigo-300 font-semibold">
                        {boughtUpgradesCount}/{CLAN_MAX_RESEARCH_NODES}
                      </span>
                    </div>
                  </div>
                </div>
                <span className="text-xs font-semibold text-slate-400 group-hover:text-indigo-200 flex items-center gap-1 shrink-0 transition">
                  <span>{isEn ? 'Open' : 'Открыть'}</span>
                  <ChevronRight className="w-4 h-4" />
                </span>
              </button>

              {/* Surface C moved to clean SwipeSheet drawer triggered by ⚙️ button in Clan Hero Header */}
              {manageExpanded && (
                <div
                  onClick={(e) => e.target === e.currentTarget && setManageExpanded(false)}
                  className="fixed inset-0 z-[65] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
                >
                  <SwipeSheet
                    onClose={() => setManageExpanded(false)}
                    className="w-full sm:max-w-md max-h-[85vh] rounded-t-3xl sm:rounded-2xl bg-[#0c101b] border border-slate-700/90 flex flex-col overflow-hidden"
                  >
                    <div className="px-4 py-3 bg-[#070a12] border-b border-slate-800 flex items-center justify-between gap-2 shrink-0">
                      <div className="flex items-center gap-2 min-w-0">
                        <Crown className="w-4 h-4 text-amber-300 shrink-0" />
                        <span className="text-sm font-extrabold text-white truncate">
                          {canManageResearch
                            ? isEn
                              ? 'Clan Management'
                              : 'Управление кланом'
                            : isEn
                              ? 'Clan Roles & Exit'
                              : 'Роли и выход'}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setManageExpanded(false)}
                        className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center shrink-0"
                        aria-label={isEn ? 'Close' : 'Закрыть'}
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                    <div className="overflow-y-auto divide-y divide-slate-800/70 bg-[#080c15]">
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

                {/* Leave Clan Row */}
                <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-200 truncate">
                      {isEn ? 'Leave Clan' : 'Покинуть клан'}
                    </div>
                    <div className="text-[11px] text-slate-400 font-mono-num">
                      {myRoleId === 'leader'
                        ? isEn
                          ? '👑 → Deputy | 24h cooldown'
                          : '👑 → Заму | кд 24ч'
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
                        setManageExpanded(false);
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
                  </SwipeSheet>
                </div>
              )}
            </div>

            {/* RIGHT COLUMN: SHARED WEEKLY CLAN CONTRACTS (Restrained Header + Distinct Contract Rows) */}
            <div className="lg:col-span-6">
              <div className="rounded-2xl bg-[#0a0e18] border border-slate-800/90 overflow-hidden">
                <div className="px-3.5 py-2.5 bg-emerald-500/[0.06] border-b border-emerald-400/20 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-6 h-6 rounded-lg bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 flex items-center justify-center shrink-0">
                      <Swords className="w-3.5 h-3.5" />
                    </span>
                    <span className="text-[13px] font-bold text-emerald-200 tracking-tight truncate">
                      {isEn ? 'Weekly Contracts' : 'Контракты недели'}
                    </span>
                    <span className="text-[11px] font-mono-num font-semibold text-emerald-300/80 shrink-0">
                      {doneContractsCount}/{CLAN_WEEKLY_CONTRACTS.length}
                    </span>
                  </div>
                  <span className="text-[11px] font-mono-num text-emerald-200/75 flex items-center gap-1 whitespace-nowrap shrink-0">
                    <Clock className="w-3 h-3 text-emerald-300/80" />
                    {weekResetLabel}
                  </span>
                </div>

                <div className="divide-y divide-slate-800/70">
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
                          ? 'Counts all cash donations made by clan members to the Clan Treasury ($25–$5,000 slider in HQ) this week.'
                          : 'Считаются любые пополнения казны клана участниками (ползунок $25–$5,000 в Штабе) за текущую неделю.';

                  return (
                    <div
                      key={def.id}
                      className={`px-3.5 py-4 space-y-3 ${
                        completed && !claimed ? 'bg-amber-500/[0.04]' : ''
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2.5">
                        <div className="flex items-start gap-2.5 min-w-0">
                          <div
                            className={`relative w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 text-lg leading-none ${
                              claimed
                                ? 'bg-emerald-500/12 border-emerald-400/40'
                                : completed
                                  ? 'bg-amber-500/15 border-amber-400/45'
                                  : 'bg-[#070a12] border-slate-800/90'
                            }`}
                            aria-hidden="true"
                          >
                            <span>{def.icon}</span>
                            {claimed && (
                              <span className="absolute -bottom-1 -right-1 w-4 h-4 rounded-full bg-emerald-500 border border-[#0a0e18] text-slate-950 flex items-center justify-center">
                                <Check className="w-2.5 h-2.5 stroke-[3]" />
                              </span>
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="text-[13px] font-semibold text-white leading-snug">
                              {isEn ? def.enTitle : def.ruTitle}
                            </div>
                            <div className="text-[11px] text-slate-400 leading-snug mt-0.5">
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
                                : 'bg-emerald-400/70'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-mono-num text-slate-400">
                          <span className="text-amber-300 font-semibold">+${def.clanTreasuryReward}</span>
                          <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
                          <span className="text-slate-300">+{def.clanXpReward} XP</span>
                          {'memberVaultEnergy' in def && def.memberVaultEnergy ? (
                            <>
                              <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
                              <span className="text-emerald-300">+{def.memberVaultEnergy}⚡</span>
                            </>
                          ) : null}
                          {'memberVaultStress' in def && def.memberVaultStress ? (
                            <>
                              <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
                              <span className="text-emerald-300">+{def.memberVaultStress}🧠</span>
                            </>
                          ) : null}
                          <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
                          <span className="text-slate-300">+{def.memberSeasonPts} pts</span>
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
                    ? 'Tech | Treasury | Weekly Contracts'
                    : 'Наука | Казна | Контракты недели'}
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
        <div className="space-y-3.5 pt-0.5">
          {/* Overview + Expandable Boosts Ledger */}
          <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 overflow-hidden">
            <div className="px-3.5 py-2.5 bg-indigo-500/[0.06] border-b border-indigo-400/20 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-6 h-6 rounded-lg bg-indigo-500/15 border border-indigo-400/30 text-indigo-300 flex items-center justify-center shrink-0">
                  <FlaskConical className="w-3.5 h-3.5" />
                </span>
                <span className="text-[13px] font-bold text-indigo-200 tracking-tight truncate">
                  {isEn ? 'Clan Research Tree' : 'Древо науки клана'}
                </span>
                <span
                  className={`text-[11px] font-mono-num font-semibold shrink-0 ${
                    researchLimitReached ? 'text-amber-300' : 'text-indigo-300/85'
                  }`}
                >
                  {boughtUpgradesCount}/{CLAN_MAX_RESEARCH_NODES}
                </span>
              </div>

              {canManageResearch && boughtUpgradesCount > 0 && onResetClanResearch && (
                <button
                  type="button"
                  onClick={() => setConfirmResetResearchOpen(true)}
                  className="h-7 px-2.5 rounded-lg bg-rose-950/40 hover:bg-rose-950/70 border border-rose-500/35 text-rose-200 text-[11px] font-bold flex items-center gap-1 transition shrink-0"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>{isEn ? 'Reset' : 'Сброс'}</span>
                </button>
              )}
            </div>

            <div className="px-3.5 py-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2 text-[11px] font-mono-num text-slate-400">
                <span>
                  {t.clanTreasuryLabel}:{' '}
                  <strong className="text-amber-300">{formatUsd(state.clanTreasury, 0)}</strong>
                </span>
                <span className="text-emerald-300 font-semibold">
                  +{researchSummary.totalWarPnlPct}% War PnL
                </span>
              </div>

              <div className="h-1.5 rounded-full bg-slate-800/90 overflow-hidden">
                <div
                  className={`h-full transition-all ${
                    researchLimitReached
                      ? 'bg-gradient-to-r from-amber-400 to-orange-400'
                      : 'bg-gradient-to-r from-emerald-400 to-teal-300'
                  }`}
                  style={{
                    width: `${Math.min(100, Math.round((boughtUpgradesCount / CLAN_MAX_RESEARCH_NODES) * 100))}%`,
                  }}
                />
              </div>
            </div>

            {/* Clean Expandable Active Boosts Summary */}
            <div className="border-t border-slate-800/70">
              <button
                type="button"
                onClick={() => setBoostsExpanded((v) => !v)}
                className="w-full min-h-[42px] px-3.5 py-2 flex items-center justify-between gap-2 text-left hover:bg-white/[0.02] transition"
              >
                <div className="min-w-0 flex items-center gap-2">
                  <Sparkles className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span className="text-xs font-semibold text-slate-200 truncate">
                    {isEn ? 'Active Clan Boosts' : 'Активные бонусы клана'}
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
                      <span className="text-slate-300 truncate">{item.label}</span>
                      <span className="font-mono-num font-bold shrink-0 text-emerald-300">
                        {item.value}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* 5 Branch Switcher (Recessed Borderless Tray) */}
          <div className="grid grid-cols-5 gap-0.5 p-0.5 rounded-xl bg-[#070a12] ring-1 ring-slate-800/80">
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
                  className={`min-h-[48px] px-1 rounded-lg text-center transition flex flex-col items-center justify-center gap-0.5 ${
                    isSelected
                      ? 'bg-emerald-500/20 text-emerald-50 ring-1 ring-emerald-400/60 shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]'
                      : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/50'
                  }`}
                >
                  <span className="text-sm leading-none">{b.icon}</span>
                  <span className="text-[10px] font-bold leading-tight whitespace-nowrap">
                    {isEn ? b.enTab : b.ruTab}
                  </span>
                  <span
                    className={`text-[9.5px] font-mono-num font-bold leading-none ${
                      isMaxed ? 'text-emerald-300' : isSelected ? 'text-emerald-200' : 'text-slate-500'
                    }`}
                  >
                    {count}/5
                  </span>
                </button>
              );
            })}
          </div>

          {/* Selected Branch Nodes (Clean Hierarchy, No Boxed Pill Walls) */}
          <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 divide-y divide-slate-800/70 overflow-hidden">
            <div className="px-3.5 py-2.5 bg-emerald-500/[0.06] border-b border-emerald-400/20 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-7 h-7 rounded-lg bg-emerald-500/15 border border-emerald-400/30 flex items-center justify-center text-sm shrink-0">
                  {activeBranchDef.icon}
                </span>
                <div className="min-w-0">
                  <div className="text-[13px] font-bold text-emerald-200 tracking-tight truncate">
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

            {activeBranchNodes.map((upg) => {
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

              const rawTitle = isEn ? upg.enName : upg.ruName;
              const cleanTitle = rawTitle.replace(/\s+(I|II|III|IV|V)$/, '');

              return (
                <div
                  key={upg.id}
                  className={`flex items-stretch ${
                    bought
                      ? 'bg-emerald-500/[0.04]'
                      : !prevBought
                        ? 'opacity-70'
                        : ''
                  }`}
                >
                  <div
                    className={`relative w-12 sm:w-14 shrink-0 flex items-center justify-center border-r ${
                      bought
                        ? 'bg-emerald-500/12 border-emerald-400/25'
                        : prevBought
                          ? 'bg-[#090d17]/75 border-slate-700/80'
                          : 'bg-[#070a12] border-slate-800/80'
                    }`}
                  >
                    <span className="text-xl leading-none">{upg.icon}</span>
                    {bought && (
                      <span className="absolute bottom-1.5 right-1.5 w-4 h-4 rounded-full bg-emerald-500 border border-[#0c101b] text-slate-950 flex items-center justify-center">
                        <Check className="w-2.5 h-2.5 stroke-[3]" />
                      </span>
                    )}
                  </div>

                  <div className="flex-1 min-w-0 px-3 sm:px-3.5 py-3.5 flex items-center justify-between gap-2.5">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-[13px] font-semibold text-white leading-snug">
                          {cleanTitle}
                        </span>
                        <span className="text-slate-400/90 font-semibold select-none text-[11px]" aria-hidden="true">
                          |
                        </span>
                        <span
                          className={`text-[10.5px] font-mono-num shrink-0 ${
                            levelMet ? 'text-slate-400' : 'text-amber-300 font-semibold'
                          }`}
                        >
                          Lv.{upg.minLevel}+
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-mono-num text-slate-400 mt-1">
                        {chips.map((chip, chipIdx) => (
                          <React.Fragment key={chip.text}>
                            {chipIdx > 0 && (
                              <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">
                                |
                              </span>
                            )}
                            <span className={`font-semibold ${STAT_TEXT_CLASS[chip.tone]}`}>
                              {chip.text}
                            </span>
                          </React.Fragment>
                        ))}
                      </div>
                    </div>

                    {bought ? (
                      <span className="text-[11px] font-bold text-emerald-400 shrink-0 whitespace-nowrap">
                        {isEn ? 'Done' : 'Изучено'}
                      </span>
                    ) : !prevBought ? (
                      <span className="text-[11px] font-semibold text-slate-500 flex items-center gap-1 shrink-0 whitespace-nowrap">
                        <Lock className="w-3 h-3" />
                        <span>
                          {isEn ? `Tier ${upg.tier - 1}` : `Ступ. ${upg.tier - 1}`}
                        </span>
                      </span>
                    ) : researchLimitReached ? (
                      <span className="text-[11px] font-mono-num font-bold text-amber-300 shrink-0 whitespace-nowrap">
                        15/15 MAX
                      </span>
                    ) : !canManageResearch ? (
                      <span
                        title={
                          isEn
                            ? 'Only Clan Leader and Deputies can research'
                            : 'Изучать могут глава и заместители'
                        }
                        className="text-[11px] font-mono-num text-slate-400 shrink-0 whitespace-nowrap"
                      >
                        ${upg.costTreasury}
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={!canResearch}
                        onClick={() => onBuyClanUpgrade(upg.id)}
                        className={`min-h-[36px] px-3 rounded-xl text-xs font-bold font-mono-num shrink-0 transition whitespace-nowrap ${
                          canResearch
                            ? 'bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/50 text-emerald-100 active:scale-95'
                            : 'bg-slate-900 border border-slate-800 text-slate-500 cursor-not-allowed'
                        }`}
                      >
                        {!levelMet ? `Lv.${upg.minLevel}` : `$${upg.costTreasury}`}
                      </button>
                    )}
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
          <div className="space-y-3.5 pt-0.5">
            {/* Single-Surface 4-Metric Quota Bar */}
            <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-800/70 text-center text-[11px] font-mono-num overflow-hidden">
              <div className="px-2 py-2.5">
                <div className="text-slate-400 text-[10px]">
                  {getClanRoleLabel('leader', roleLabels, state.lang)}
                </div>
                <div className="font-bold text-amber-300 mt-0.5">1/1</div>
              </div>
              <div className="px-2 py-2.5">
                <div className="text-slate-400 text-[10px]">
                  {getClanRoleLabel('deputy', roleLabels, state.lang)}
                </div>
                <div className={`font-bold mt-0.5 ${deputyCount >= deputyLimit ? 'text-amber-300' : 'text-slate-200'}`}>
                  {deputyCount}/{deputyLimit}
                </div>
              </div>
              <div className="px-2 py-2.5">
                <div className="text-slate-400 text-[10px]">
                  {getClanRoleLabel('officer', roleLabels, state.lang)}
                </div>
                <div className={`font-bold mt-0.5 ${officerCount >= officerLimit ? 'text-amber-300' : 'text-slate-200'}`}>
                  {officerCount}/{officerLimit}
                </div>
              </div>
              <div className="px-2 py-2.5">
                <div className="text-slate-400 text-[10px]">{isEn ? 'Members' : 'Состав'}</div>
                <div className="font-bold text-emerald-400 mt-0.5">
                  {clanRoster.length}/{maxMembers}
                </div>
              </div>
            </div>

            {/* Clean Hairline Member Rows with Emerald Header */}
            <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 divide-y divide-slate-800/70 overflow-hidden">
              <div className="px-3.5 py-2.5 bg-emerald-500/[0.06] border-b border-emerald-400/20 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-6 h-6 rounded-lg bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 flex items-center justify-center shrink-0">
                    <Users className="w-3.5 h-3.5" />
                  </span>
                  <span className="text-[13px] font-bold text-emerald-200 tracking-tight truncate">
                    {isEn ? 'Clan Members' : 'Участники клана'}
                  </span>
                </div>
                <span className="text-[11px] font-mono-num font-semibold text-emerald-300/80 shrink-0">
                  {clanRoster.length}/{maxMembers}
                </span>
              </div>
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
                      className="w-full min-h-[60px] text-left flex items-center justify-between gap-2.5 px-3.5 py-3 transition hover:bg-white/[0.02] disabled:cursor-default"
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
                            <span
                              className={`font-bold truncate ${getNameStyleClass(
                                m.isPlayer && state.profileHidden
                                  ? undefined
                                  : m.isPlayer
                                    ? state.equippedNameStyleId
                                    : m.nameStyleId
                              )}`}
                            >
                              {m.isPlayer && state.profileHidden
                                ? isEn
                                  ? 'Hidden Trader'
                                  : 'Скрытый трейдер'
                                : m.nick}
                            </span>
                            {m.isPlayer && state.profileHidden && (
                              <EyeOff className="w-3 h-3 text-slate-400 shrink-0" />
                            )}
                            <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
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
        <div className="space-y-3.5 pt-0.5">
          {/* Whale Wave Card */}
          <div
            className={`rounded-2xl border overflow-hidden ${
              whale.isActive
                ? 'bg-[#0c101b] border-sky-400/45'
                : 'bg-[#0c101b] border-slate-800/90'
            }`}
          >
            <div className="px-3.5 py-2.5 bg-sky-500/[0.06] border-b border-sky-400/20 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-6 h-6 rounded-lg bg-sky-500/15 border border-sky-400/30 flex items-center justify-center text-sm shrink-0">
                  🐋
                </span>
                <span className="text-[13px] font-bold text-sky-200 tracking-tight truncate">
                  {t.whalePanelTitle}
                </span>
              </div>
              <span className="text-xs font-extrabold text-amber-300 font-mono-num shrink-0">
                {formatMmSs(whale.secLeft)}
              </span>
            </div>

            <div className="p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-mono-num font-bold text-white">
                  {whale.coinId}{' '}
                  <span className="text-slate-400 font-normal">
                    | {whale.isActive
                      ? isEn ? 'Live | +10% PnL' : 'Активно | +10% PnL'
                      : isEn ? '10 min wave' : 'Волна 10 мин'}
                  </span>
                </span>
                <span className="text-[11px] text-slate-400 shrink-0">
                  {whale.isActive
                    ? isEn ? 'Ends in' : 'До конца'
                    : isEn ? 'Starts in' : 'Старт через'}
                </span>
              </div>

              <button
                type="button"
                onClick={() => onJumpToWhale(whale.coinId)}
                className="w-full min-h-[42px] rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/45 text-sky-100 text-xs font-bold flex items-center justify-center gap-1.5 transition"
              >
                <span>{isEn ? `Trade ${whale.coinId} Now` : `Открыть ${whale.coinId} на бирже`}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Daily Standings Table */}
          <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 divide-y divide-slate-800/70 overflow-hidden">
            <div className="px-3.5 py-2.5 bg-amber-500/[0.06] border-b border-amber-400/20 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-6 h-6 rounded-lg bg-amber-500/15 border border-amber-400/30 text-amber-300 flex items-center justify-center shrink-0">
                  <Trophy className="w-3.5 h-3.5" />
                </span>
                <span className="text-[13px] font-bold text-amber-200 tracking-tight truncate">
                  {t.dailyTournamentTitle}
                </span>
              </div>
              <div className="text-[11px] font-mono-num font-bold text-amber-300 flex items-center gap-1 shrink-0">
                <Clock className="w-3 h-3 text-amber-300/80" />
                <span>{utcDaily.hhmmss}</span>
              </div>
            </div>

            <div className="px-3.5 py-2 bg-[#080c15] text-[11px] text-slate-400 flex items-center justify-between gap-2">
              {inClan ? (
                <>
                  <span className="truncate">
                    <strong className="text-amber-300 font-mono-num">[{mySyndicate.tag}]</strong> |{' '}
                    {isEn ? 'Your PnL:' : 'Твой PnL:'}{' '}
                    <strong className={`font-mono-num ${state.dailyTournamentPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                      {state.dailyTournamentPnl >= 0 ? '+' : ''}
                      {formatUsd(state.dailyTournamentPnl)}
                    </strong>
                  </span>
                  <span className="text-[10.5px] text-slate-500 shrink-0">{t.tournamentResetLabel}</span>
                </>
              ) : (
                <span>
                  {isEn
                    ? 'Join or found a clan for daily prizes'
                    : 'Вступи в клан или создай свой для участия в призах'}
                </span>
              )}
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
                    className={`flex items-center justify-between px-3.5 py-3 ${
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
                          {syn.onlineCount > 0 ? ` | ${syn.onlineCount} ${isEn ? 'online' : 'онлайн'}` : ''}
                          {idx < 3 ? ` | 🏆 $${idx === 0 ? 120 : idx === 1 ? 75 : 40}` : ''}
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
        <ClanBrowseView
          state={state}
          inClan={inClan}
          isOnCooldown={isOnCooldown}
          cooldownText={cooldownText}
          creatingClan={creatingClan}
          joiningTag={joiningTag}
          directoryClans={directoryClans}
          onCreateSyndicate={onCreateSyndicate}
          onJoinSyndicate={onJoinSyndicate}
          onSetClanView={onSetClanView}
          onOpenLeaveConfirm={() => setConfirmLeaveOpen(true)}
        />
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

export const ClanPanel = React.memo(ClanPanelInner, (prev, next) => {
  if (
    prev.playerName !== next.playerName ||
    prev.clanView !== next.clanView ||
    prev.liveClans !== next.liveClans ||
    prev.liveRoster !== next.liveRoster ||
    prev.clanCapacityInfo !== next.clanCapacityInfo ||
    prev.weeklyContracts !== next.weeklyContracts ||
    prev.clanInvites !== next.clanInvites ||
    prev.creatingClan !== next.creatingClan ||
    prev.joiningTag !== next.joiningTag
  ) {
    return false;
  }
  const a = prev.state;
  const b = next.state;
  return (
    a.lang === b.lang &&
    a.balance === b.balance &&
    a.day === b.day &&
    a.syndicateId === b.syndicateId &&
    a.customSyndicate === b.customSyndicate &&
    a.clanXp === b.clanXp &&
    a.clanTreasury === b.clanTreasury &&
    a.clanContribTotal === b.clanContribTotal &&
    a.clanUpgrades === b.clanUpgrades &&
    a.unreadClanChat === b.unreadClanChat &&
    a.avatar === b.avatar &&
    a.equippedCosmeticId === b.equippedCosmeticId &&
    a.equippedNameStyleId === b.equippedNameStyleId &&
    a.holdings === b.holdings &&
    a.activeSeasonNumber === b.activeSeasonNumber &&
    a.seasonBonusPoints === b.seasonBonusPoints
  );
});
