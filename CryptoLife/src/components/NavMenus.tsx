import React from 'react';
import {
  Home,
  TrendingUp,
  Building2,
  Trophy,
  LayoutGrid,
  Wallet,
  Target,
  Compass,
  Settings,
  Shield,
  Star,
  Link2,
  Lock,
  X,
  LifeBuoy,
  Gamepad2,
  Award,
  Users,
} from 'lucide-react';
import { DAILY_TASKS, I18N, SEASON_PASS_TIERS, WEEKLY_TASKS } from '../data/gameData';
import { getVaultBadgeCount } from '../core/boostVault';
import { hasSeasonPassPro } from '../core/donate';
import type {
  CitySubtab,
  Coin,
  FeatureUnlockId,
  GameState,
  SocialSubtab,
  TabId,
} from '../types/game';
import {
  canClaimStreakToday,
  getNetWorth,
  getSeasonPoints,
  hasClan,
  hasUnreadClanAnnouncement,
} from '../utils/gameEngine';
import type { SoundKind } from '../utils/soundFx';
import { EnergyIcon, StarHudIcon } from './HudIcons';

export type NavMenuKey = 'home' | 'market' | 'city' | 'clans';
type MainNavId = NavMenuKey;

interface NavMenusSharedProps {
  state: GameState;
  coins: Coin[];
  unlockedFeatures: Record<FeatureUnlockId, boolean>;
  openNavMenu: NavMenuKey | null;
  moreMenuOpen: boolean;
  settingsOpen: boolean;
  supportOpen?: boolean;
  hideMobileNav?: boolean;
  claimableReferralCount: number;
  pendingClanInvitesCount?: number;
  waitingMinigamesCount?: number;
  incomingFriendsCount?: number;
  starsBalance?: number;
  setOpenNavMenu: React.Dispatch<React.SetStateAction<NavMenuKey | null>>;
  setMoreMenuOpen: React.Dispatch<React.SetStateAction<boolean>>;
  onOpenPortfolio: () => void;
  onOpenDaily: () => void;
  onOpenRoadmap: () => void;
  onOpenSettings: () => void;
  onOpenSupport: () => void;
  onSwitchTab: (tab: TabId, citySubtab?: CitySubtab, socialSubtab?: SocialSubtab) => void;
  onLockedFeature: (id: FeatureUnlockId) => void;
  updateAndSave: (updater: (prev: GameState) => GameState) => void;
  playSfx: (kind: SoundKind) => void;
}

function useNavMenuElements(props: NavMenusSharedProps) {
  const {
    state,
    unlockedFeatures,
    moreMenuOpen,
    settingsOpen,
    supportOpen = false,
    claimableReferralCount,
    pendingClanInvitesCount = 0,
    waitingMinigamesCount = 0,
    incomingFriendsCount = 0,
    starsBalance,
    setMoreMenuOpen,
    onOpenPortfolio,
    onOpenDaily,
    onOpenRoadmap,
    onOpenSettings,
    onOpenSupport,
    onSwitchTab,
    onLockedFeature,
    playSfx,
  } = props;

  const [, setAnnReadTick] = React.useState(0);
  React.useEffect(() => {
    const onRead = () => setAnnReadTick((n) => n + 1);
    window.addEventListener('clan-announcement-read', onRead);
    return () => window.removeEventListener('clan-announcement-read', onRead);
  }, []);

  const t = I18N[state.lang];
  const mainNavItems: Array<{ id: MainNavId; label: string; icon: React.ReactNode }> = [
    { id: 'home', label: t.navHome, icon: <Home className="w-4 h-4" /> },
    { id: 'market', label: t.navMarket, icon: <TrendingUp className="w-4 h-4" /> },
    { id: 'city', label: t.navCity, icon: <Building2 className="w-4 h-4" /> },
    { id: 'clans', label: t.navClan, icon: <Shield className="w-4 h-4" /> },
  ];

  const readyTasksCount =
    DAILY_TASKS.filter(
      (task) => !state.claimedDailyTaskIds.includes(task.id) && (state.dailyStats[task.statKey] ?? 0) >= task.target
    ).length +
    WEEKLY_TASKS.filter(
      (task) =>
        !(state.claimedWeeklyTaskIds ?? []).includes(task.id) &&
        ((state.weeklyStats?.[task.statKey] ?? 0) >= task.target)
    ).length;
  const readyTotalCount = readyTasksCount + (canClaimStreakToday(state) ? 1 : 0);
  const seasonPoints = getSeasonPoints(state, getNetWorth(state, props.coins));
  const passProActive = hasSeasonPassPro(state);
  const claimedFree = state.seasonPassClaimedFree ?? [];
  const claimedPro = state.seasonPassClaimedPro ?? [];
  const reachedPassCount = SEASON_PASS_TIERS.filter((tr) => seasonPoints >= tr.points).length;
  const nextPassTier = SEASON_PASS_TIERS.find((tr) => seasonPoints < tr.points) ?? null;
  const prevPassPts = reachedPassCount > 0 ? SEASON_PASS_TIERS[reachedPassCount - 1].points : 0;
  const levelStepPct = nextPassTier
    ? Math.max(
        0,
        Math.min(
          100,
          Math.round(((seasonPoints - prevPassPts) / Math.max(1, nextPassTier.points - prevPassPts)) * 100)
        )
      )
    : 100;
  const claimablePassCount = SEASON_PASS_TIERS.reduce((acc, tr) => {
    if (seasonPoints < tr.points) return acc;
    let add = 0;
    if (!claimedFree.includes(tr.tier)) add += 1;
    if (passProActive && !claimedPro.includes(tr.tier)) add += 1;
    return acc + add;
  }, 0);
  const inClan = hasClan(state);
  const unreadClanAnn = inClan && hasUnreadClanAnnouncement(state);
  const hasClanAlert =
    unlockedFeatures.clans &&
    (pendingClanInvitesCount > 0 || (inClan && (state.unreadClanChat || unreadClanAnn)));
  const moreAlertCount = readyTotalCount + claimableReferralCount + claimablePassCount + incomingFriendsCount;
  const hasMoreAlert = moreAlertCount > 0;

  const isMoreActive =
    moreMenuOpen ||
    settingsOpen ||
    supportOpen ||
    state.activeTab === 'pass' ||
    state.activeTab === 'minigames' ||
    state.activeTab === 'friends' ||
    state.activeTab === 'social' ||
    state.activeTab === 'referral' ||
    state.activeTab === 'donate';

  const starsCount = Math.max(0, Math.floor(Number(starsBalance ?? state.donate?.starsBalance) || 0));
  const vaultBadgeCount = getVaultBadgeCount(state.boostVault);

  const moreMenuGrid = (
    <div className="space-y-2.5">
      {/* Highlighted Season Pass Card */}
      <button
        type="button"
        data-tour="nav-pass"
        onClick={() => onSwitchTab('pass')}
        className={`w-full relative px-2.5 py-2 rounded-xl border flex flex-col gap-1.5 transition active:scale-[0.98] ${
          state.activeTab === 'pass'
            ? 'bg-gradient-to-r from-amber-500/20 to-emerald-500/15 border-amber-400/60 text-amber-100'
            : 'bg-gradient-to-r from-[#13120b] to-[#0a1314] hover:brightness-110 border-amber-500/40 text-slate-100'
        }`}
      >
        <div className="w-full flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-6 h-6 rounded-lg bg-amber-400/15 border border-amber-400/40 flex items-center justify-center shrink-0">
              <Award className="w-3.5 h-3.5 text-amber-300" />
            </div>
            <div className="text-left min-w-0">
              <div className="text-[11.5px] font-extrabold leading-tight">
                {state.lang === 'en' ? 'Season Pass' : 'Сезонный пропуск'}
              </div>
              <div className="text-[10px] font-mono-num text-amber-200/85 leading-tight flex items-center gap-1">
                <span>
                  {state.lang === 'en'
                    ? `Tier ${reachedPassCount}/${SEASON_PASS_TIERS.length} · ${passProActive ? 'PRO' : 'Standard'}`
                    : `Ур. ${reachedPassCount}/${SEASON_PASS_TIERS.length} · ${passProActive ? 'PRO' : 'Стандарт'}`}
                </span>
                {passProActive && <StarHudIcon className="w-3 h-3 shrink-0" />}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <span className="text-[10px] font-mono-num text-slate-400 hidden sm:inline">
              {nextPassTier
                ? `${seasonPoints.toLocaleString('en-US')}/${nextPassTier.points.toLocaleString('en-US')}`
                : '30/30'}
            </span>
            {claimablePassCount > 0 ? (
              <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-emerald-500 text-slate-950 text-[10px] font-black font-mono-num flex items-center justify-center shadow-sm shadow-emerald-500/30 shrink-0">
                {claimablePassCount}
              </span>
            ) : (
              <span className="text-xs font-bold text-amber-300 shrink-0">→</span>
            )}
          </div>
        </div>

        <div className="w-full h-1 rounded-full bg-slate-900/90 border border-slate-800/80 overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-emerald-400 via-amber-400 to-yellow-300 transition-all"
            style={{ width: `${levelStepPct}%` }}
          />
        </div>
      </button>

      {/* Group 1: Gameplay & Progress */}
      <div className="space-y-1">
        <div className="px-1 text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
          {state.lang === 'en' ? 'Activities & Progress' : 'Игра и прогресс'}
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            data-tour="nav-minigames"
            onClick={() => onSwitchTab('minigames')}
            className={`relative min-h-[42px] px-2.5 py-1.5 rounded-xl border flex items-center justify-between gap-1.5 transition active:scale-95 min-w-0 ${
              state.activeTab === 'minigames'
                ? 'bg-indigo-500/20 border-indigo-400/55 text-indigo-200'
                : 'bg-[#070a12] hover:bg-slate-800/80 border-indigo-500/30 text-slate-200'
            }`}
          >
            <span className="flex items-center gap-1.5 min-w-0">
              <Gamepad2 className="w-4 h-4 text-indigo-300 shrink-0" />
              <span className="text-[11px] font-bold leading-[1.15] text-left truncate">{t.navMinigames}</span>
            </span>
            {waitingMinigamesCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-md bg-emerald-500/25 border border-emerald-400/50 text-[10px] font-extrabold font-mono-num text-emerald-200 leading-none shrink-0">
                {waitingMinigamesCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              playSfx('nav');
              setMoreMenuOpen(false);
              onOpenPortfolio();
            }}
            className="relative min-h-[42px] px-2.5 py-1.5 rounded-xl bg-[#070a12] hover:bg-slate-800/80 border border-slate-800/90 text-slate-200 flex items-center justify-between gap-1.5 transition active:scale-95 min-w-0"
          >
            <span className="flex items-center gap-1.5 min-w-0">
              <Wallet className="w-4 h-4 text-emerald-400 shrink-0" />
              <span className="text-[11px] font-bold leading-[1.15] text-left truncate">{t.portfolioBtn}</span>
            </span>
            {vaultBadgeCount > 0 && (
              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-amber-500/20 border border-amber-400/45 text-[10px] font-extrabold font-mono-num text-amber-200 leading-none shrink-0">
                <EnergyIcon className="w-3 h-3 shrink-0" />
                <span>{vaultBadgeCount > 9 ? '9+' : vaultBadgeCount}</span>
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              playSfx('nav');
              setMoreMenuOpen(false);
              onOpenDaily();
            }}
            className="relative min-h-[42px] px-2.5 py-1.5 rounded-xl bg-[#070a12] hover:bg-slate-800/80 border border-slate-800/90 text-slate-200 flex items-center justify-between gap-1.5 transition active:scale-95 min-w-0"
          >
            <span className="flex items-center gap-1.5 min-w-0">
              <Target className="w-4 h-4 text-amber-300 shrink-0" />
              <span className="text-[11px] font-bold leading-[1.15] text-left truncate">{t.tasksTab}</span>
            </span>
            {readyTotalCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-md bg-amber-500/25 border border-amber-400/50 text-[10px] font-extrabold font-mono-num text-amber-200 leading-none shrink-0">
                !{readyTotalCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              playSfx('nav');
              setMoreMenuOpen(false);
              onOpenRoadmap();
            }}
            className="min-h-[42px] px-2.5 py-1.5 rounded-xl bg-[#070a12] hover:bg-slate-800/80 border border-slate-800/90 text-slate-200 flex items-center gap-1.5 transition active:scale-95 min-w-0"
          >
            <Compass className="w-4 h-4 text-emerald-400 shrink-0" />
            <span className="text-[11px] font-bold leading-[1.15] text-left truncate">{t.roadmapTab}</span>
          </button>
        </div>
      </div>

      {/* Group 2: Social & Perks */}
      <div className="space-y-1">
        <div className="px-1 text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
          {state.lang === 'en' ? 'Community & Perks' : 'Сообщество и бонусы'}
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            data-tour="nav-friends"
            onClick={() => onSwitchTab('friends')}
            className={`relative min-h-[42px] px-2.5 py-1.5 rounded-xl border flex items-center justify-between gap-1.5 transition active:scale-95 min-w-0 ${
              state.activeTab === 'friends'
                ? 'bg-emerald-500/15 border-emerald-400/55 text-emerald-200'
                : 'bg-[#070a12] hover:bg-slate-800/80 border-emerald-500/30 text-slate-200'
            }`}
          >
            <span className="flex items-center gap-1.5 min-w-0">
              <Users className="w-4 h-4 text-emerald-400 shrink-0" />
              <span className="text-[11px] font-bold leading-[1.15] text-left truncate">{t.navFriends}</span>
            </span>
            {incomingFriendsCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-md bg-emerald-500/25 border border-emerald-400/50 text-[10px] font-extrabold font-mono-num text-emerald-200 leading-none shrink-0">
                +{incomingFriendsCount > 9 ? '9+' : incomingFriendsCount}
              </span>
            )}
          </button>

          <button
            type="button"
            data-tour="nav-social"
            onClick={() => onSwitchTab('social')}
            className={`relative min-h-[42px] px-2.5 py-1.5 rounded-xl border flex items-center justify-between gap-1.5 transition active:scale-95 min-w-0 ${
              state.activeTab === 'social'
                ? 'bg-amber-500/15 border-amber-400/50 text-amber-100'
                : unlockedFeatures.social
                  ? 'bg-[#070a12] hover:bg-slate-800/80 border-slate-800/90 text-slate-200'
                  : 'bg-[#070a12]/70 border-slate-800/70 text-slate-500'
            }`}
          >
            <span className="flex items-center gap-1.5 min-w-0">
              {unlockedFeatures.social ? (
                <Trophy className="w-4 h-4 text-amber-300 shrink-0" />
              ) : (
                <Lock className="w-4 h-4 text-slate-500 shrink-0" />
              )}
              <span className="text-[11px] font-bold leading-[1.15] text-left truncate">{t.navTop}</span>
            </span>
          </button>

          <button
            type="button"
            data-tour="nav-referral"
            onClick={() => onSwitchTab('referral')}
            className={`relative min-h-[42px] px-2.5 py-1.5 rounded-xl border flex items-center justify-between gap-1.5 transition active:scale-95 min-w-0 ${
              state.activeTab === 'referral'
                ? 'bg-indigo-500/20 border-indigo-400/55 text-indigo-200'
                : 'bg-[#070a12] hover:bg-slate-800/80 border-indigo-500/30 text-slate-200'
            }`}
          >
            <span className="flex items-center gap-1.5 min-w-0">
              <Link2 className="w-4 h-4 text-indigo-300 shrink-0" />
              <span className="text-[11px] font-bold leading-[1.15] text-left truncate">{t.navReferral}</span>
            </span>
            {claimableReferralCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-md bg-amber-500/25 border border-amber-400/50 text-[10px] font-extrabold font-mono-num text-amber-200 leading-none shrink-0">
                !{claimableReferralCount}
              </span>
            )}
          </button>

          <button
            type="button"
            data-tour="nav-donate"
            onClick={() => onSwitchTab('donate')}
            className={`min-h-[42px] px-2.5 py-1.5 rounded-xl border flex items-center justify-between gap-1.5 transition active:scale-95 min-w-0 ${
              state.activeTab === 'donate'
                ? 'bg-amber-500/18 border-amber-400/55 text-amber-200'
                : 'bg-[#070a12] hover:bg-slate-800/80 border-amber-500/35 text-amber-100'
            }`}
          >
            <span className="flex items-center gap-1.5 min-w-0">
              <Star className="w-4 h-4 text-amber-300 fill-amber-300/25 shrink-0" />
              <span className="text-[11px] font-bold leading-[1.15] text-left truncate">{t.navDonate}</span>
            </span>
            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-amber-500/15 border border-amber-400/35 text-[10px] font-mono-num font-extrabold text-amber-200 leading-none shrink-0 whitespace-nowrap">
              <StarHudIcon className="w-3 h-3 shrink-0" />
              <span>{starsCount}</span>
            </span>
          </button>
        </div>
      </div>
    </div>
  );

  const moreHeaderActions = (
    <div className="flex items-center gap-1.5">
      <button
        type="button"
        onClick={() => {
          playSfx('nav');
          setMoreMenuOpen(false);
          onOpenSettings();
        }}
        title={state.lang === 'en' ? 'Settings' : 'Настройки'}
        aria-label={state.lang === 'en' ? 'Settings' : 'Настройки'}
        className={`h-8 px-2 rounded-xl border text-[11px] font-bold flex items-center justify-center gap-1 transition active:scale-95 ${
          settingsOpen
            ? 'bg-slate-700/70 border-slate-500/70 text-white'
            : 'bg-[#070a12] hover:bg-slate-800/80 border-slate-800 text-slate-300'
        }`}
      >
        <Settings className="w-3.5 h-3.5 shrink-0" />
        <span className="hidden sm:inline">{state.lang === 'en' ? 'Settings' : 'Настройки'}</span>
      </button>

      <button
        type="button"
        data-tour="nav-support"
        onClick={() => {
          playSfx('nav');
          setMoreMenuOpen(false);
          onOpenSupport();
        }}
        title={t.supportTab}
        aria-label={t.supportTab}
        className={`h-8 px-2 rounded-xl border text-[11px] font-bold flex items-center justify-center gap-1 transition active:scale-95 ${
          supportOpen
            ? 'bg-sky-500/18 border-sky-400/55 text-sky-200'
            : 'bg-[#070a12] hover:bg-slate-800/80 border-sky-500/30 text-sky-300'
        }`}
      >
        <LifeBuoy className="w-3.5 h-3.5 shrink-0" />
        <span className="hidden sm:inline">{t.supportTab}</span>
      </button>
    </div>
  );

  return {
    t,
    mainNavItems,
    hasClanAlert,
    hasMoreAlert,
    moreAlertCount,
    isMoreActive,
    moreMenuGrid,
    moreHeaderActions,
  };
}

function areNavPropsEqual(prev: NavMenusSharedProps, next: NavMenusSharedProps): boolean {
  if (
    prev.openNavMenu !== next.openNavMenu ||
    prev.moreMenuOpen !== next.moreMenuOpen ||
    prev.settingsOpen !== next.settingsOpen ||
    prev.supportOpen !== next.supportOpen ||
    prev.hideMobileNav !== next.hideMobileNav ||
    prev.claimableReferralCount !== next.claimableReferralCount ||
    prev.pendingClanInvitesCount !== next.pendingClanInvitesCount ||
    prev.waitingMinigamesCount !== next.waitingMinigamesCount ||
    prev.incomingFriendsCount !== next.incomingFriendsCount ||
    prev.starsBalance !== next.starsBalance
  ) {
    return false;
  }
  const a = prev.state;
  const b = next.state;
  if (
    a.activeTab !== b.activeTab ||
    a.lang !== b.lang ||
    a.claimedDailyTaskIds !== b.claimedDailyTaskIds ||
    a.dailyStats !== b.dailyStats ||
    a.claimedWeeklyTaskIds !== b.claimedWeeklyTaskIds ||
    a.weeklyStats !== b.weeklyStats ||
    a.seasonPassClaimedFree !== b.seasonPassClaimedFree ||
    a.seasonPassClaimedPro !== b.seasonPassClaimedPro ||
    a.lastStreakClaimDate !== b.lastStreakClaimDate ||
    a.unreadClanChat !== b.unreadClanChat ||
    a.customSyndicate !== b.customSyndicate ||
    a.syndicateId !== b.syndicateId ||
    hasUnreadClanAnnouncement(a) !== hasUnreadClanAnnouncement(b) ||
    a.boostVault !== b.boostVault ||
    a.donate !== b.donate ||
    Boolean(a.activeListing) !== Boolean(b.activeListing) ||
    Boolean(a.activeCopy) !== Boolean(b.activeCopy) ||
    Boolean(a.activeOption) !== Boolean(b.activeOption) ||
    Boolean(a.activeSideJob) !== Boolean(b.activeSideJob) ||
    a.userP2pOrders.length !== b.userP2pOrders.length
  ) {
    return false;
  }
  if (prev.unlockedFeatures !== next.unlockedFeatures) {
    const keys = Object.keys(prev.unlockedFeatures) as FeatureUnlockId[];
    for (const k of keys) {
      if (prev.unlockedFeatures[k] !== next.unlockedFeatures[k]) return false;
    }
  }
  if (next.moreMenuOpen) {
    const prevPts = getSeasonPoints(a, getNetWorth(a, prev.coins));
    const nextPts = getSeasonPoints(b, getNetWorth(b, next.coins));
    if (prevPts !== nextPts) return false;
  }
  return true;
}

const DesktopNavStripInner: React.FC<NavMenusSharedProps> = (props) => {
  const {
    state,
    unlockedFeatures,
    moreMenuOpen,
    setOpenNavMenu,
    setMoreMenuOpen,
    onSwitchTab,
    onLockedFeature,
    playSfx,
  } = props;
  const {
    t,
    mainNavItems,
    hasClanAlert,
    hasMoreAlert,
    moreAlertCount,
    isMoreActive,
    moreMenuGrid,
    moreHeaderActions,
  } = useNavMenuElements(props);

  return (
    <nav className="relative z-20 hidden lg:grid grid-cols-5 gap-1.5 p-1.5 rounded-2xl bg-[#0c101b] border border-slate-800/90">
      {mainNavItems.map((item) => {
        const active = state.activeTab === item.id;
        const locked = item.id === 'clans' && !unlockedFeatures.clans;
        const dotColor =
          item.id === 'market'
            ? state.activeListing
              ? 'bg-indigo-400'
              : state.activeCopy
                ? 'bg-sky-400'
                : state.activeOption
                  ? 'bg-amber-400'
                  : unlockedFeatures.p2p && state.userP2pOrders.length > 0
                    ? 'bg-indigo-400'
                    : null
            : item.id === 'city' && state.activeSideJob
              ? 'bg-sky-400'
              : item.id === 'clans' && hasClanAlert
                ? 'bg-amber-400'
                : null;

        return (
          <div key={item.id} className="relative">
            <button
              type="button"
              data-tour={`nav-${item.id}`}
              onClick={() => {
                if (item.id === 'clans' && !unlockedFeatures.clans) {
                  onLockedFeature('clans');
                  return;
                }
                setMoreMenuOpen(false);
                setOpenNavMenu(null);
                onSwitchTab(item.id);
              }}
              className={`w-full relative min-h-[42px] px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition whitespace-nowrap ${
                active
                  ? 'bg-emerald-500/15 border border-emerald-400/45 text-emerald-300'
                  : locked
                    ? 'text-slate-600 hover:text-slate-400'
                    : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {locked ? <Lock className="w-3.5 h-3.5" /> : item.icon}
              <span>{item.label}</span>
              {dotColor && <span className={`w-2 h-2 rounded-full shrink-0 ${dotColor}`} />}
            </button>
          </div>
        );
      })}

      <button
        type="button"
        onClick={() => {
          playSfx('nav');
          setOpenNavMenu(null);
          setMoreMenuOpen((v) => !v);
        }}
        aria-expanded={moreMenuOpen}
        className={`relative min-h-[42px] px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition whitespace-nowrap ${
          isMoreActive
            ? 'bg-emerald-500/15 border border-emerald-400/45 text-emerald-300'
            : 'text-slate-400 hover:text-slate-200'
        }`}
      >
        <LayoutGrid className="w-4 h-4" />
        <span>{t.navMore}</span>
        {hasMoreAlert && (
          <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-amber-400 text-slate-950 text-[10px] font-black font-mono-num flex items-center justify-center leading-none shrink-0">
            {moreAlertCount > 9 ? '9+' : moreAlertCount}
          </span>
        )}
      </button>

      {moreMenuOpen && (
        <div className="hidden lg:block absolute right-0 top-[calc(100%+8px)] w-[356px] z-50 rounded-2xl bg-[#0c101b] border border-slate-700/90 p-2.5 shadow-2xl space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-white">{t.moreMenuTitle}</span>
            <div className="flex items-center gap-1.5">
              {moreHeaderActions}
              <button
                type="button"
                onClick={() => setMoreMenuOpen(false)}
                className="w-8 h-8 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
          {moreMenuGrid}
        </div>
      )}
    </nav>
  );
};

export const DesktopNavStrip = React.memo(DesktopNavStripInner, areNavPropsEqual);

const MobileNavAndPopoutsInner: React.FC<NavMenusSharedProps> = (props) => {
  const {
    state,
    unlockedFeatures,
    moreMenuOpen,
    setOpenNavMenu,
    setMoreMenuOpen,
    onSwitchTab,
    onLockedFeature,
    playSfx,
    hideMobileNav = false,
  } = props;
  const {
    t,
    mainNavItems,
    hasClanAlert,
    hasMoreAlert,
    moreAlertCount,
    isMoreActive,
    moreMenuGrid,
    moreHeaderActions,
  } = useNavMenuElements(props);
  const sheetDragStartYRef = React.useRef<number | null>(null);
  const [sheetDragY, setSheetDragY] = React.useState(0);

  React.useEffect(() => {
    if (!moreMenuOpen) {
      sheetDragStartYRef.current = null;
      setSheetDragY(0);
    }
  }, [moreMenuOpen]);

  if (hideMobileNav) return null;

  return (
    <>
      {moreMenuOpen && (
        <>
          <div
            onClick={() => setMoreMenuOpen(false)}
            className="lg:hidden fixed inset-0 z-30 bg-black/65 backdrop-blur-[2px]"
          />
          <div
            onTouchStart={(e) => {
              if (e.touches.length === 1) {
                sheetDragStartYRef.current = e.touches[0].clientY;
              }
            }}
            onTouchMove={(e) => {
              if (sheetDragStartYRef.current === null || e.touches.length !== 1) return;
              const delta = e.touches[0].clientY - sheetDragStartYRef.current;
              if (delta > 0) setSheetDragY(Math.min(180, delta));
            }}
            onTouchEnd={() => {
              if (sheetDragY >= 56) {
                playSfx('cancel');
                setMoreMenuOpen(false);
              }
              sheetDragStartYRef.current = null;
              setSheetDragY(0);
            }}
            style={
              sheetDragY > 0
                ? { transform: `translateY(${sheetDragY}px)`, transition: 'none' }
                : undefined
            }
            className="lg:hidden fixed inset-x-0 bottom-[calc(60px+env(safe-area-inset-bottom))] z-50 max-h-[calc(100dvh-82px)] overflow-y-auto rounded-t-3xl bg-[#0c101b]/98 border-t border-x border-slate-700/90 px-3 pt-2 pb-3.5 shadow-[0_-12px_36px_rgba(0,0,0,0.75)] backdrop-blur-md space-y-2.5 sheet-enter"
          >
            <div className="flex justify-center pb-0.5">
              <span className="w-10 h-1 rounded-full bg-slate-600/80" aria-hidden="true" />
            </div>
            <div className="flex items-center justify-between gap-2 px-0.5">
              <span className="text-xs font-extrabold text-white">{t.moreMenuTitle}</span>
              <div className="flex items-center gap-1.5">
                {moreHeaderActions}
                <button
                  type="button"
                  onClick={() => setMoreMenuOpen(false)}
                  aria-label={state.lang === 'en' ? 'Close menu' : 'Закрыть меню'}
                  className="w-8 h-8 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            {moreMenuGrid}
          </div>
        </>
      )}

      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-[#070910]/98 border-t border-slate-800/90 backdrop-blur-md safe-bottom-nav shadow-[0_-4px_24px_rgba(0,0,0,0.7)]">
        <div className="max-w-3xl mx-auto grid grid-cols-5 gap-1 px-1.5 pt-1 pb-0.5">
          {mainNavItems.map((item) => {
            const active = state.activeTab === item.id;
            const primary = item.id === 'home' || item.id === 'market';
            const locked = item.id === 'clans' && !unlockedFeatures.clans;
            const dotColor =
              item.id === 'market'
                ? state.activeListing
                  ? 'bg-indigo-400'
                  : state.activeCopy
                    ? 'bg-sky-400'
                    : state.activeOption
                      ? 'bg-amber-400'
                      : unlockedFeatures.p2p && state.userP2pOrders.length > 0
                        ? 'bg-indigo-400'
                        : null
                : item.id === 'city' && state.activeSideJob
                  ? 'bg-sky-400'
                  : item.id === 'clans' && hasClanAlert
                    ? 'bg-amber-400'
                    : null;

            return (
              <div key={item.id} className="relative">
                <button
                  type="button"
                  data-tour={`nav-${item.id}`}
                  onClick={() => {
                    if (item.id === 'clans' && !unlockedFeatures.clans) {
                      onLockedFeature('clans');
                      return;
                    }
                    setMoreMenuOpen(false);
                    setOpenNavMenu(null);
                    onSwitchTab(item.id);
                  }}
                  aria-current={active ? 'page' : undefined}
                  className={`w-full relative min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-xl transition active:scale-95 ${
                    active
                      ? 'text-emerald-300 bg-emerald-500/12 shadow-[inset_0_1px_0_rgba(52,211,153,0.3)]'
                      : locked
                        ? 'text-slate-600'
                        : primary
                          ? 'text-slate-200 active:text-emerald-300'
                          : 'text-slate-400 active:text-slate-200'
                  }`}
                >
                  {active && <span className="absolute top-0 h-0.5 w-6 rounded-full bg-emerald-400" />}
                  {locked ? <Lock className="w-3.5 h-3.5" /> : item.icon}
                  <span className="text-[10px] font-bold leading-none truncate max-w-full px-0.5">{item.label}</span>
                  {dotColor && <span className={`absolute top-1.5 right-3 w-2 h-2 rounded-full ${dotColor}`} />}
                </button>
              </div>
            );
          })}

          <button
            type="button"
            onClick={() => {
              playSfx('nav');
              setOpenNavMenu(null);
              setMoreMenuOpen((v) => !v);
            }}
            aria-expanded={moreMenuOpen}
            className={`relative min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-xl transition active:scale-95 ${
              isMoreActive
                ? 'text-emerald-300 bg-emerald-500/12'
                : 'text-slate-400 active:text-slate-200'
            }`}
          >
            {isMoreActive && <span className="absolute top-0 h-0.5 w-6 rounded-full bg-emerald-400" />}
            <LayoutGrid className="w-4 h-4" />
            <span className="text-[10px] font-bold leading-none truncate max-w-full px-0.5">
              {t.navMore}
            </span>
            {hasMoreAlert && (
              <span className="absolute top-1 right-2 min-w-[16px] h-[16px] px-1 rounded-full bg-amber-400 text-slate-950 text-[9px] font-black font-mono-num flex items-center justify-center leading-none shadow-sm shadow-amber-500/40">
                {moreAlertCount > 9 ? '9+' : moreAlertCount}
              </span>
            )}
          </button>
        </div>
      </nav>
    </>
  );
};

export const MobileNavAndPopouts = React.memo(MobileNavAndPopoutsInner, areNavPropsEqual);
