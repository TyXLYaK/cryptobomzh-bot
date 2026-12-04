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
} from 'lucide-react';
import { REFERRAL_CONFIG } from '../core/referral';
import { DAILY_TASKS, I18N } from '../data/gameData';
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
  formatUsd,
  getNetWorth,
  hasClan,
  hasUnreadClanAnnouncement,
} from '../utils/gameEngine';
import type { SoundKind } from '../utils/soundFx';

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
  claimableReferralCount: number;
  pendingClanInvitesCount?: number;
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
    coins,
    unlockedFeatures,
    moreMenuOpen,
    settingsOpen,
    supportOpen = false,
    claimableReferralCount,
    pendingClanInvitesCount = 0,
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

  const readyTasksCount = DAILY_TASKS.filter(
    (task) => !state.claimedDailyTaskIds.includes(task.id) && state.dailyStats[task.statKey] >= task.target
  ).length;
  const readyTotalCount = readyTasksCount + (canClaimStreakToday(state) ? 1 : 0);
  const inClan = hasClan(state);
  const unreadClanAnn = inClan && hasUnreadClanAnnouncement(state);
  const hasClanAlert =
    unlockedFeatures.clans &&
    (pendingClanInvitesCount > 0 || (inClan && (state.unreadClanChat || unreadClanAnn)));
  const hasMoreAlert = readyTotalCount > 0 || claimableReferralCount > 0;

  const isMoreActive =
    moreMenuOpen ||
    settingsOpen ||
    supportOpen ||
    state.activeTab === 'minigames' ||
    state.activeTab === 'social' ||
    state.activeTab === 'referral' ||
    state.activeTab === 'donate';

  const moreMenuGrid = (
    <div className="grid grid-cols-2 gap-2">
      {/* Featured: Mini-Games Hub (Crypto Mafia + Battleship) */}
      <button
        type="button"
        data-tour="nav-minigames"
        onClick={() => onSwitchTab('minigames')}
        className={`col-span-2 relative min-h-[58px] px-3.5 py-2.5 rounded-xl border flex items-center justify-between gap-3 transition active:scale-[0.98] ${
          state.activeTab === 'minigames'
            ? 'bg-gradient-to-r from-indigo-500/25 via-purple-500/20 to-sky-500/25 border-indigo-400/60 text-indigo-50'
            : 'bg-gradient-to-r from-indigo-950/45 via-[#070a12] to-sky-950/40 hover:from-indigo-950/60 hover:to-sky-950/55 border-indigo-500/40 text-slate-100'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-9 h-9 rounded-lg bg-indigo-500/15 border border-indigo-400/35 flex items-center justify-center text-lg shrink-0">
            🎮
          </span>
          <div className="text-left min-w-0">
            <div className="text-xs font-extrabold tracking-tight truncate">{t.navMinigames}</div>
            <div className="text-[10px] text-indigo-200/80 leading-tight truncate">
              {state.lang === 'en'
                ? '🎭 Mafia 5–10 · ⚓ Battleship 1v1'
                : '🎭 Мафия 5–10 · ⚓ Морской бой 1×1'}
            </div>
          </div>
        </div>
        <span className="px-2 py-0.5 rounded-md bg-indigo-500/20 border border-indigo-400/40 text-[10px] font-extrabold text-indigo-200 uppercase shrink-0">
          {state.lang === 'en' ? '2 GAMES' : '2 ИГРЫ'}
        </span>
      </button>

      {/* Row 1: Social & Portfolio */}
      <button
        type="button"
        data-tour="nav-social"
        onClick={() => onSwitchTab('social')}
        className={`relative min-h-[64px] p-2.5 rounded-xl border flex flex-col items-center justify-center gap-1 transition active:scale-95 ${
          state.activeTab === 'social'
            ? 'bg-emerald-500/15 border-emerald-400/50 text-emerald-200'
            : unlockedFeatures.social
              ? 'bg-[#070a12] hover:bg-slate-800/80 border-slate-800/90 text-slate-200'
              : 'bg-[#070a12]/70 border-slate-800/70 text-slate-500'
        }`}
      >
        {unlockedFeatures.social ? (
          <Trophy className="w-5 h-5 text-amber-300" />
        ) : (
          <Lock className="w-4 h-4 text-slate-500" />
        )}
        <span className="text-[11px] font-bold truncate max-w-full">{t.navTop}</span>
        <span className="text-[10px] text-slate-400 leading-none truncate max-w-full">
          {unlockedFeatures.social
            ? state.lang === 'en'
              ? 'Season · Medals'
              : 'Сезон · Медали'
            : state.lang === 'en'
              ? '3 trades or $240'
              : '3 сделки или $240'}
        </span>
      </button>

      <button
        type="button"
        onClick={() => {
          playSfx('click');
          setMoreMenuOpen(false);
          onOpenPortfolio();
        }}
        className="min-h-[64px] p-2.5 rounded-xl bg-[#070a12] hover:bg-slate-800/80 border border-slate-800/90 text-slate-200 flex flex-col items-center justify-center gap-1 transition active:scale-95"
      >
        <Wallet className="w-5 h-5 text-emerald-400" />
        <span className="text-[11px] font-bold truncate max-w-full">{t.portfolioBtn}</span>
        <span className="text-[10px] text-emerald-300 font-mono-num leading-none">
          {formatUsd(getNetWorth(state, coins), 0)}
        </span>
      </button>

      {/* Row 2: Daily Tasks & Roadmap */}
      <button
        type="button"
        onClick={() => {
          playSfx('click');
          setMoreMenuOpen(false);
          onOpenDaily();
        }}
        className="relative min-h-[64px] p-2.5 rounded-xl bg-[#070a12] hover:bg-slate-800/80 border border-slate-800/90 text-slate-200 flex flex-col items-center justify-center gap-1 transition active:scale-95"
      >
        <Target className="w-5 h-5 text-amber-300" />
        <span className="text-[11px] font-bold truncate max-w-full">{t.tasksTab}</span>
        {readyTotalCount > 0 && (
          <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded-md bg-amber-500/25 border border-amber-400/50 text-[10px] font-extrabold font-mono-num text-amber-200 leading-none">
            !{readyTotalCount}
          </span>
        )}
      </button>

      <button
        type="button"
        onClick={() => {
          playSfx('click');
          setMoreMenuOpen(false);
          onOpenRoadmap();
        }}
        className="min-h-[64px] p-2.5 rounded-xl bg-[#070a12] hover:bg-slate-800/80 border border-slate-800/90 text-slate-200 flex flex-col items-center justify-center gap-1 transition active:scale-95"
      >
        <Compass className="w-5 h-5 text-emerald-400" />
        <span className="text-[11px] font-bold truncate max-w-full">{t.roadmapTab}</span>
      </button>

      {/* Row 3: Growth & Stars */}
      <button
        type="button"
        data-tour="nav-referral"
        onClick={() => onSwitchTab('referral')}
        className={`relative min-h-[64px] p-2.5 rounded-xl border flex flex-col items-center justify-center gap-1 transition active:scale-95 ${
          state.activeTab === 'referral'
            ? 'bg-indigo-500/20 border-indigo-400/55 text-indigo-200'
            : 'bg-[#070a12] hover:bg-slate-800/80 border-indigo-500/30 text-slate-200'
        }`}
      >
        <Link2 className="w-5 h-5 text-indigo-300" />
        <span className="text-[11px] font-bold truncate max-w-full">{t.navReferral}</span>
        <span className="text-[10px] text-indigo-300/85 font-mono-num leading-none truncate max-w-full">
          {state.lang === 'en'
            ? `+$${REFERRAL_CONFIG.inviterPerFriendCash} / friend`
            : `+$${REFERRAL_CONFIG.inviterPerFriendCash} / друг`}
        </span>
        {claimableReferralCount > 0 && (
          <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded-md bg-amber-500/25 border border-amber-400/50 text-[10px] font-extrabold font-mono-num text-amber-200 leading-none">
            !{claimableReferralCount}
          </span>
        )}
      </button>

      <button
        type="button"
        data-tour="nav-donate"
        onClick={() => onSwitchTab('donate')}
        className={`relative min-h-[64px] p-2.5 rounded-xl border flex flex-col items-center justify-center gap-1 transition active:scale-95 ${
          state.activeTab === 'donate'
            ? 'bg-amber-500/18 border-amber-400/55 text-amber-200'
            : 'bg-[#070a12] hover:bg-slate-800/80 border-amber-500/30 text-slate-200'
        }`}
      >
        <Star className="w-5 h-5 text-amber-300 fill-amber-300/25" />
        <span className="text-[11px] font-bold truncate max-w-full">{t.navDonate}</span>
        <span className="text-[10px] text-amber-300/85 leading-none truncate max-w-full">
          {state.lang === 'en' ? 'Avatars · Stars' : 'Аватарки · Stars'}
        </span>
      </button>

      {/* Row 4: Settings & Support */}
      <button
        type="button"
        onClick={() => {
          playSfx('click');
          setMoreMenuOpen(false);
          onOpenSettings();
        }}
        className="min-h-[60px] p-2.5 rounded-xl bg-[#070a12] hover:bg-slate-800/80 border border-slate-800/90 text-slate-200 flex flex-col items-center justify-center gap-1 transition active:scale-95"
      >
        <Settings className="w-5 h-5 text-slate-300" />
        <span className="text-[11px] font-bold truncate max-w-full">
          {state.lang === 'en' ? 'Settings' : 'Настройки'}
        </span>
        <span className="text-[10px] text-slate-400 leading-none truncate">
          {state.lang.toUpperCase()} · {state.soundEnabled ? '🔊' : '🔇'}
        </span>
      </button>

      <button
        type="button"
        data-tour="nav-support"
        onClick={() => {
          playSfx('click');
          setMoreMenuOpen(false);
          onOpenSupport();
        }}
        className={`min-h-[60px] p-2.5 rounded-xl border flex flex-col items-center justify-center gap-1 transition active:scale-95 ${
          supportOpen
            ? 'bg-sky-500/18 border-sky-400/55 text-sky-200'
            : 'bg-[#070a12] hover:bg-slate-800/80 border-sky-500/30 text-slate-200'
        }`}
      >
        <LifeBuoy className="w-5 h-5 text-sky-300" />
        <span className="text-[11px] font-bold truncate max-w-full">{t.supportTab}</span>
        <span className="text-[10px] text-sky-300/85 leading-none truncate max-w-full">
          {state.lang === 'en' ? 'Bugs · Ideas' : 'Баги · Идеи'}
        </span>
      </button>
    </div>
  );

  return { t, mainNavItems, hasClanAlert, hasMoreAlert, isMoreActive, moreMenuGrid };
}

export const DesktopNavStrip: React.FC<NavMenusSharedProps> = (props) => {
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
  const { t, mainNavItems, hasClanAlert, hasMoreAlert, isMoreActive, moreMenuGrid } =
    useNavMenuElements(props);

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
          playSfx('click');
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
        {hasMoreAlert && <span className="w-2 h-2 rounded-full bg-amber-400 shrink-0" />}
      </button>

      {moreMenuOpen && (
        <div className="hidden lg:block absolute right-0 top-[calc(100%+8px)] w-80 z-50 rounded-2xl bg-[#0c101b] border border-slate-700/90 p-3 shadow-2xl space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-white">{t.moreMenuTitle}</span>
            <button
              type="button"
              onClick={() => setMoreMenuOpen(false)}
              className="w-7 h-7 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          {moreMenuGrid}
        </div>
      )}
    </nav>
  );
};

export const MobileNavAndPopouts: React.FC<NavMenusSharedProps> = (props) => {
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
  const { t, mainNavItems, hasClanAlert, hasMoreAlert, isMoreActive, moreMenuGrid } =
    useNavMenuElements(props);

  return (
    <>
      {moreMenuOpen && (
        <>
          <div
            onClick={() => setMoreMenuOpen(false)}
            className="lg:hidden fixed inset-0 z-30 bg-black/60 backdrop-blur-[2px]"
          />
          <div className="lg:hidden fixed inset-x-2.5 bottom-[calc(64px+env(safe-area-inset-bottom)+8px)] z-50 rounded-2xl bg-[#0c101b] border border-slate-700/90 p-3 shadow-2xl space-y-2.5 screen-enter">
            <div className="flex items-center justify-between gap-2 px-0.5">
              <span className="text-xs font-bold text-white">{t.moreMenuTitle}</span>
              <button
                type="button"
                onClick={() => setMoreMenuOpen(false)}
                className="w-7 h-7 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            {moreMenuGrid}
          </div>
        </>
      )}

      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-[#070910]/95 border-t border-slate-800/90 backdrop-blur-md safe-bottom-nav">
        <div className="max-w-3xl mx-auto grid grid-cols-5 gap-0.5 px-1 pt-1.5">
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
                  className={`w-full relative min-h-[52px] flex flex-col items-center justify-center gap-0.5 rounded-xl transition active:scale-95 ${
                    active
                      ? 'text-emerald-300 bg-emerald-500/12'
                      : locked
                        ? 'text-slate-600'
                        : primary
                          ? 'text-slate-200 active:text-emerald-300'
                          : 'text-slate-400 active:text-slate-200'
                  }`}
                >
                  {active && <span className="absolute top-0 h-0.5 w-6 rounded-full bg-emerald-400" />}
                  {locked ? <Lock className="w-3.5 h-3.5" /> : item.icon}
                  <span className="text-[11px] font-bold truncate max-w-full px-0.5">{item.label}</span>
                  {dotColor && <span className={`absolute top-2 right-3 w-2 h-2 rounded-full ${dotColor}`} />}
                </button>
              </div>
            );
          })}

          <button
            type="button"
            onClick={() => {
              playSfx('click');
              setOpenNavMenu(null);
              setMoreMenuOpen((v) => !v);
            }}
            aria-expanded={moreMenuOpen}
            className={`relative min-h-[52px] flex flex-col items-center justify-center gap-0.5 rounded-xl transition active:scale-95 ${
              isMoreActive
                ? 'text-emerald-300 bg-emerald-500/12'
                : 'text-slate-400 active:text-slate-200'
            }`}
          >
            {isMoreActive && <span className="absolute top-0 h-0.5 w-6 rounded-full bg-emerald-400" />}
            <LayoutGrid className="w-4 h-4" />
            <span className="text-[11px] font-bold truncate max-w-full px-0.5">
              {t.navMore}
            </span>
            {hasMoreAlert && (
              <span className="absolute top-2 right-3 w-2 h-2 rounded-full bg-amber-400" />
            )}
          </button>
        </div>
      </nav>
    </>
  );
};
