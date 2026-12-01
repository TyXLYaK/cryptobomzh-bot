import React from 'react';
import {
  TrendingUp,
  Dices,
  Dice5,
  Bomb,
  Disc,
  Handshake,
  ShoppingBag,
  Banknote,
  Briefcase,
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
  Rocket,
  Users,
  ShieldCheck,
  ListOrdered,
  History,
  Lock,
  X,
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
import type { P2PSubtab } from './P2PPanel';
import {
  canClaimStreakToday,
  formatDurationHhMmSs,
  formatUsd,
  getClanLevelProgress,
  getNetWorth,
  getPlayerSyndicateInfo,
  hasClan,
} from '../utils/gameEngine';
import type { SoundKind } from '../utils/soundFx';

export type NavMenuKey = 'market' | 'p2p' | 'city' | 'casino';

interface NavMenusSharedProps {
  state: GameState;
  coins: Coin[];
  nowMs: number;
  unlockedFeatures: Record<FeatureUnlockId, boolean>;
  p2pSubtab: P2PSubtab;
  openNavMenu: NavMenuKey | null;
  moreMenuOpen: boolean;
  settingsOpen: boolean;
  claimableReferralCount: number;
  pendingClanInvitesCount?: number;
  setOpenNavMenu: React.Dispatch<React.SetStateAction<NavMenuKey | null>>;
  setMoreMenuOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setP2PSubtab: React.Dispatch<React.SetStateAction<P2PSubtab>>;
  onOpenPortfolio: () => void;
  onOpenDaily: () => void;
  onOpenRoadmap: () => void;
  onOpenSettings: () => void;
  onSwitchTab: (tab: TabId, citySubtab?: CitySubtab, socialSubtab?: SocialSubtab) => void;
  onLockedFeature: (id: FeatureUnlockId) => void;
  updateAndSave: (updater: (prev: GameState) => GameState) => void;
  playSfx: (kind: SoundKind) => void;
}

function useNavMenuElements(props: NavMenusSharedProps) {
  const {
    state,
    coins,
    nowMs,
    unlockedFeatures,
    p2pSubtab,
    moreMenuOpen,
    settingsOpen,
    claimableReferralCount,
    pendingClanInvitesCount = 0,
    setOpenNavMenu,
    setMoreMenuOpen,
    setP2PSubtab,
    onOpenPortfolio,
    onOpenDaily,
    onOpenRoadmap,
    onOpenSettings,
    onSwitchTab,
    onLockedFeature,
    updateAndSave,
    playSfx,
  } = props;

  const t = I18N[state.lang];
  const mainNavItems: Array<{ id: NavMenuKey; label: string; icon: React.ReactNode }> = [
    { id: 'market', label: t.navMarket, icon: <TrendingUp className="w-4 h-4" /> },
    { id: 'p2p', label: t.navP2P, icon: <Handshake className="w-4 h-4" /> },
    { id: 'city', label: t.navCity, icon: <Building2 className="w-4 h-4" /> },
    { id: 'casino', label: t.navCasino, icon: <Dices className="w-4 h-4" /> },
  ];

  const readyTasksCount = DAILY_TASKS.filter(
    (task) => !state.claimedDailyTaskIds.includes(task.id) && state.dailyStats[task.statKey] >= task.target
  ).length;
  const readyTotalCount = readyTasksCount + (canClaimStreakToday(state) ? 1 : 0);
  const mySyn = getPlayerSyndicateInfo(state);
  const clanLv = getClanLevelProgress(state.clanXp || 0);
  const hasMoreAlert =
    readyTotalCount > 0 ||
    claimableReferralCount > 0 ||
    (unlockedFeatures.clans && pendingClanInvitesCount > 0) ||
    (hasClan(state) && state.unreadClanChat);
  const isMoreActive =
    moreMenuOpen ||
    settingsOpen ||
    state.activeTab === 'social' ||
    state.activeTab === 'clans' ||
    state.activeTab === 'referral' ||
    state.activeTab === 'donate';

  const moreMenuGrid = (
    <div className="grid grid-cols-2 gap-2">
      {/* Row 1: Social & Competition */}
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
        onClick={() => onSwitchTab('clans')}
        className={`relative min-h-[64px] p-2.5 rounded-xl border flex flex-col items-center justify-center gap-1 transition active:scale-95 ${
          state.activeTab === 'clans'
            ? 'bg-sky-500/15 border-sky-400/50 text-sky-200'
            : unlockedFeatures.clans
              ? 'bg-[#070a12] hover:bg-slate-800/80 border-slate-800/90 text-slate-200'
              : 'bg-[#070a12]/70 border-slate-800/70 text-slate-500'
        }`}
      >
        {unlockedFeatures.clans ? (
          <Shield className="w-5 h-5 text-sky-400" />
        ) : (
          <Lock className="w-4 h-4 text-slate-500" />
        )}
        <span className="text-[11px] font-bold truncate max-w-full">{t.navClan}</span>
        <span className="text-[10px] text-sky-300/80 font-mono-num leading-none truncate max-w-full">
          {unlockedFeatures.clans
            ? hasClan(state)
              ? `[${mySyn.tag}] · Lv.${clanLv.current.level}`
              : pendingClanInvitesCount > 0
                ? state.lang === 'en'
                  ? `Invites: ${pendingClanInvitesCount}`
                  : `Пригл.: ${pendingClanInvitesCount}`
                : state.clanCooldownUntilMs > nowMs
                  ? `⏳ ${formatDurationHhMmSs(state.clanCooldownUntilMs - nowMs, state.lang)}`
                  : state.lang === 'en'
                    ? 'No clan'
                    : 'Без клана'
            : state.lang === 'en'
              ? 'Day 4 or $420'
              : 'День 4 или $420'}
        </span>
        {unlockedFeatures.clans && pendingClanInvitesCount > 0 ? (
          <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded-md bg-amber-500/25 border border-amber-400/50 text-[10px] font-extrabold font-mono-num text-amber-200 leading-none">
            !{pendingClanInvitesCount}
          </span>
        ) : (
          unlockedFeatures.clans &&
          hasClan(state) &&
          state.unreadClanChat && (
            <span className="absolute top-2 right-2 w-2.5 h-2.5 rounded-full bg-emerald-400" />
          )
        )}
      </button>

      {/* Row 2: Player Assets & Daily Tasks */}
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

      {/* Row 4: Career & Settings */}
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

      <button
        type="button"
        onClick={() => {
          playSfx('click');
          setMoreMenuOpen(false);
          onOpenSettings();
        }}
        className="relative min-h-[64px] p-2.5 rounded-xl bg-[#070a12] hover:bg-slate-800/80 border border-slate-800/90 text-slate-200 flex flex-col items-center justify-center gap-1 transition active:scale-95"
      >
        <Settings className="w-5 h-5 text-slate-300" />
        <span className="text-[11px] font-bold truncate max-w-full">{t.settingsTitle}</span>
        <span className="text-[10px] text-slate-400 leading-none truncate max-w-full">
          {state.lang.toUpperCase()} · {state.soundEnabled ? '🔊' : '🔇'}
        </span>
      </button>
    </div>
  );

  const marketMenuColumn = (
    <div className="rounded-2xl bg-[#0c101b] border border-slate-700/90 p-1 shadow-2xl flex flex-col gap-1 screen-enter">
      <button
        type="button"
        onClick={() => {
          playSfx('click');
          setOpenNavMenu(null);
          updateAndSave((s) => ({
            ...s,
            activeTab: 'market',
            marketTradeTab:
              s.marketTradeTab === 'listing' || s.marketTradeTab === 'copy'
                ? 'spot'
                : s.marketTradeTab,
          }));
        }}
        className={`relative min-h-[52px] px-1 py-1.5 rounded-xl flex flex-col items-center justify-center gap-0.5 transition active:scale-95 ${
          state.activeTab === 'market' &&
          state.marketTradeTab !== 'listing' &&
          state.marketTradeTab !== 'copy'
            ? 'bg-emerald-500/15 border border-emerald-400/50 text-emerald-300'
            : 'bg-[#070a12] hover:bg-slate-800/80 border border-slate-800/90 text-slate-300'
        }`}
      >
        <TrendingUp className="w-4 h-4 shrink-0" />
        <span className="text-[10px] font-bold truncate max-w-full leading-tight">
          {state.lang === 'en' ? 'Trade' : 'Торги'}
        </span>
        {state.activeOption && (
          <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-amber-400" />
        )}
      </button>

      <button
        type="button"
        onClick={() => {
          if (!unlockedFeatures.listing) {
            onLockedFeature('listing');
            return;
          }
          playSfx('click');
          setOpenNavMenu(null);
          updateAndSave((s) => ({
            ...s,
            activeTab: 'market',
            marketTradeTab: 'listing',
          }));
        }}
        className={`relative min-h-[52px] px-1 py-1.5 rounded-xl flex flex-col items-center justify-center gap-0.5 transition active:scale-95 ${
          state.activeTab === 'market' && state.marketTradeTab === 'listing'
            ? 'bg-indigo-500/20 border border-indigo-400/55 text-indigo-200'
            : unlockedFeatures.listing
              ? 'bg-[#070a12] hover:bg-slate-800/80 border border-slate-800/90 text-slate-300'
              : 'bg-[#070a12]/70 border border-slate-800/70 text-slate-500'
        }`}
      >
        {unlockedFeatures.listing ? (
          <Rocket className="w-4 h-4 text-indigo-300 shrink-0" />
        ) : (
          <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
        )}
        <span className="text-[10px] font-bold truncate max-w-full leading-tight">
          {state.lang === 'en' ? 'Listing' : 'Листинг'}
        </span>
        {unlockedFeatures.listing && state.activeListing && (
          <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-indigo-400" />
        )}
      </button>

      <button
        type="button"
        onClick={() => {
          if (!unlockedFeatures.copy) {
            onLockedFeature('copy');
            return;
          }
          playSfx('click');
          setOpenNavMenu(null);
          updateAndSave((s) => ({
            ...s,
            activeTab: 'market',
            marketTradeTab: 'copy',
          }));
        }}
        className={`relative min-h-[52px] px-1 py-1.5 rounded-xl flex flex-col items-center justify-center gap-0.5 transition active:scale-95 ${
          state.activeTab === 'market' && state.marketTradeTab === 'copy'
            ? 'bg-sky-500/20 border border-sky-400/55 text-sky-200'
            : unlockedFeatures.copy
              ? 'bg-[#070a12] hover:bg-slate-800/80 border border-slate-800/90 text-slate-300'
              : 'bg-[#070a12]/70 border border-slate-800/70 text-slate-500'
        }`}
      >
        {unlockedFeatures.copy ? (
          <Users className="w-4 h-4 text-sky-300 shrink-0" />
        ) : (
          <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
        )}
        <span className="text-[10px] font-bold truncate max-w-full leading-tight">
          {t.marketTabCopy}
        </span>
        {unlockedFeatures.copy && state.activeCopy && (
          <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-sky-400" />
        )}
      </button>
    </div>
  );

  const p2pMenuColumn = (
    <div className="rounded-2xl bg-[#0c101b] border border-slate-700/90 p-1 shadow-2xl flex flex-col gap-1 screen-enter">
      <button
        type="button"
        onClick={() => {
          playSfx('click');
          setOpenNavMenu(null);
          setP2PSubtab('deals');
          updateAndSave((s) => ({ ...s, activeTab: 'p2p' }));
        }}
        className={`relative min-h-[52px] px-1 py-1.5 rounded-xl flex flex-col items-center justify-center gap-0.5 transition active:scale-95 ${
          state.activeTab === 'p2p' && p2pSubtab === 'deals'
            ? 'bg-emerald-500/15 border border-emerald-400/50 text-emerald-300'
            : 'bg-[#070a12] hover:bg-slate-800/80 border border-slate-800/90 text-slate-300'
        }`}
      >
        <ShieldCheck className="w-4 h-4 shrink-0" />
        <span className="text-[10px] font-bold truncate max-w-full leading-tight">
          {t.p2pTabDeals}
        </span>
      </button>

      <button
        type="button"
        onClick={() => {
          playSfx('click');
          setOpenNavMenu(null);
          setP2PSubtab('orders');
          updateAndSave((s) => ({ ...s, activeTab: 'p2p' }));
        }}
        className={`relative min-h-[52px] px-1 py-1.5 rounded-xl flex flex-col items-center justify-center gap-0.5 transition active:scale-95 ${
          state.activeTab === 'p2p' && p2pSubtab === 'orders'
            ? 'bg-indigo-500/20 border border-indigo-400/55 text-indigo-200'
            : 'bg-[#070a12] hover:bg-slate-800/80 border border-slate-800/90 text-slate-300'
        }`}
      >
        <ListOrdered className="w-4 h-4 text-indigo-300 shrink-0" />
        <span className="text-[10px] font-bold truncate max-w-full leading-tight">
          {t.p2pTabOrders}
        </span>
        {state.userP2pOrders.length > 0 && (
          <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-indigo-400" />
        )}
      </button>

      <button
        type="button"
        onClick={() => {
          playSfx('click');
          setOpenNavMenu(null);
          setP2PSubtab('log');
          updateAndSave((s) => ({ ...s, activeTab: 'p2p' }));
        }}
        className={`relative min-h-[52px] px-1 py-1.5 rounded-xl flex flex-col items-center justify-center gap-0.5 transition active:scale-95 ${
          state.activeTab === 'p2p' && p2pSubtab === 'log'
            ? 'bg-sky-500/20 border border-sky-400/55 text-sky-200'
            : 'bg-[#070a12] hover:bg-slate-800/80 border border-slate-800/90 text-slate-300'
        }`}
      >
        <History className="w-4 h-4 text-slate-300 shrink-0" />
        <span className="text-[10px] font-bold truncate max-w-full leading-tight">
          {t.p2pTabLog}
        </span>
      </button>
    </div>
  );

  const cityMenuColumn = (
    <div className="rounded-2xl bg-[#0c101b] border border-slate-700/90 p-1 shadow-2xl flex flex-col gap-1 screen-enter">
      <button
        type="button"
        onClick={() => {
          playSfx('click');
          setOpenNavMenu(null);
          updateAndSave((s) => ({ ...s, activeTab: 'city', citySubtab: 'shop' }));
        }}
        className={`relative min-h-[52px] px-1 py-1.5 rounded-xl flex flex-col items-center justify-center gap-0.5 transition active:scale-95 ${
          state.activeTab === 'city' && state.citySubtab === 'shop'
            ? 'bg-emerald-500/15 border border-emerald-400/50 text-emerald-300'
            : 'bg-[#070a12] hover:bg-slate-800/80 border border-slate-800/90 text-slate-300'
        }`}
      >
        <ShoppingBag className="w-4 h-4 text-amber-300 shrink-0" />
        <span className="text-[10px] font-bold truncate max-w-full leading-tight">
          {t.cityShopTab}
        </span>
      </button>

      <button
        type="button"
        onClick={() => {
          if (!unlockedFeatures.bank) {
            onLockedFeature('bank');
            return;
          }
          playSfx('click');
          setOpenNavMenu(null);
          updateAndSave((s) => ({ ...s, activeTab: 'city', citySubtab: 'money' }));
        }}
        className={`relative min-h-[52px] px-1 py-1.5 rounded-xl flex flex-col items-center justify-center gap-0.5 transition active:scale-95 ${
          state.activeTab === 'city' && state.citySubtab === 'money'
            ? 'bg-sky-500/20 border border-sky-400/55 text-sky-200'
            : unlockedFeatures.bank
              ? 'bg-[#070a12] hover:bg-slate-800/80 border border-slate-800/90 text-slate-300'
              : 'bg-[#070a12]/70 border border-slate-800/70 text-slate-500'
        }`}
      >
        {unlockedFeatures.bank ? (
          <Banknote className="w-4 h-4 text-sky-300 shrink-0" />
        ) : (
          <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
        )}
        <span className="text-[10px] font-bold truncate max-w-full leading-tight">
          {t.cityMoneyTab}
        </span>
      </button>

      <button
        type="button"
        onClick={() => {
          playSfx('click');
          setOpenNavMenu(null);
          updateAndSave((s) => ({ ...s, activeTab: 'city', citySubtab: 'jobs' }));
        }}
        className={`relative min-h-[52px] px-1 py-1.5 rounded-xl flex flex-col items-center justify-center gap-0.5 transition active:scale-95 ${
          state.activeTab === 'city' && state.citySubtab === 'jobs'
            ? 'bg-teal-500/20 border border-teal-400/55 text-teal-200'
            : 'bg-[#070a12] hover:bg-slate-800/80 border border-slate-800/90 text-slate-300'
        }`}
      >
        <Briefcase className="w-4 h-4 text-emerald-300 shrink-0" />
        <span className="text-[10px] font-bold truncate max-w-full leading-tight">
          {t.cityJobsTab}
        </span>
        {state.activeSideJob && (
          <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-emerald-400" />
        )}
      </button>
    </div>
  );

  const casinoMenuColumn = (
    <div className="rounded-2xl bg-[#0c101b] border border-slate-700/90 p-1 shadow-2xl flex flex-col gap-1 screen-enter">
      <button
        type="button"
        disabled={state.spinning}
        onClick={() => {
          playSfx('click');
          setOpenNavMenu(null);
          updateAndSave((s) => ({ ...s, activeTab: 'casino', casinoMode: 'slots' }));
        }}
        className={`relative min-h-[44px] px-1 py-1 rounded-xl flex flex-col items-center justify-center gap-0.5 transition active:scale-95 disabled:opacity-50 ${
          state.activeTab === 'casino' && state.casinoMode === 'slots'
            ? 'bg-fuchsia-500/20 border border-fuchsia-400/55 text-fuchsia-200'
            : 'bg-[#070a12] hover:bg-slate-800/80 border border-slate-800/90 text-slate-300'
        }`}
      >
        <Dices className="w-4 h-4 text-fuchsia-300 shrink-0" />
        <span className="text-[10px] font-bold truncate max-w-full leading-tight">
          {t.modeSlots}
        </span>
      </button>

      <button
        type="button"
        disabled={state.spinning}
        onClick={() => {
          playSfx('click');
          setOpenNavMenu(null);
          updateAndSave((s) => ({ ...s, activeTab: 'casino', casinoMode: 'crash' }));
        }}
        className={`relative min-h-[44px] px-1 py-1 rounded-xl flex flex-col items-center justify-center gap-0.5 transition active:scale-95 disabled:opacity-50 ${
          state.activeTab === 'casino' && state.casinoMode === 'crash'
            ? 'bg-emerald-500/15 border border-emerald-400/50 text-emerald-300'
            : 'bg-[#070a12] hover:bg-slate-800/80 border border-slate-800/90 text-slate-300'
        }`}
      >
        <TrendingUp className="w-4 h-4 text-emerald-300 shrink-0" />
        <span className="text-[10px] font-bold truncate max-w-full leading-tight">
          {t.modeCrash}
        </span>
        {state.crashBet && (
          <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-emerald-400" />
        )}
      </button>

      <button
        type="button"
        disabled={state.spinning}
        onClick={() => {
          playSfx('click');
          setOpenNavMenu(null);
          updateAndSave((s) => ({ ...s, activeTab: 'casino', casinoMode: 'mines' }));
        }}
        className={`relative min-h-[44px] px-1 py-1 rounded-xl flex flex-col items-center justify-center gap-0.5 transition active:scale-95 disabled:opacity-50 ${
          state.activeTab === 'casino' && state.casinoMode === 'mines'
            ? 'bg-amber-500/20 border border-amber-400/55 text-amber-200'
            : 'bg-[#070a12] hover:bg-slate-800/80 border border-slate-800/90 text-slate-300'
        }`}
      >
        <Bomb className="w-4 h-4 text-amber-300 shrink-0" />
        <span className="text-[10px] font-bold truncate max-w-full leading-tight">
          {t.modeMines}
        </span>
        {state.activeMines && (
          <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-amber-400" />
        )}
      </button>

      <button
        type="button"
        disabled={state.spinning}
        onClick={() => {
          playSfx('click');
          setOpenNavMenu(null);
          updateAndSave((s) => ({ ...s, activeTab: 'casino', casinoMode: 'dice' }));
        }}
        className={`relative min-h-[44px] px-1 py-1 rounded-xl flex flex-col items-center justify-center gap-0.5 transition active:scale-95 disabled:opacity-50 ${
          state.activeTab === 'casino' && state.casinoMode === 'dice'
            ? 'bg-cyan-500/20 border border-cyan-400/55 text-cyan-200'
            : 'bg-[#070a12] hover:bg-slate-800/80 border border-slate-800/90 text-slate-300'
        }`}
      >
        <Dice5 className="w-4 h-4 text-cyan-300 shrink-0" />
        <span className="text-[10px] font-bold truncate max-w-full leading-tight">
          {t.modeDice}
        </span>
      </button>

      <button
        type="button"
        disabled={state.spinning}
        onClick={() => {
          playSfx('click');
          setOpenNavMenu(null);
          updateAndSave((s) => ({ ...s, activeTab: 'casino', casinoMode: 'wheel' }));
        }}
        className={`relative min-h-[44px] px-1 py-1 rounded-xl flex flex-col items-center justify-center gap-0.5 transition active:scale-95 disabled:opacity-50 ${
          state.activeTab === 'casino' && state.casinoMode === 'wheel'
            ? 'bg-amber-500/20 border border-amber-400/55 text-amber-200'
            : 'bg-[#070a12] hover:bg-slate-800/80 border border-slate-800/90 text-slate-300'
        }`}
      >
        <Disc className="w-4 h-4 text-amber-300 shrink-0" />
        <span className="text-[10px] font-bold truncate max-w-full leading-tight">
          {t.modeWheel}
        </span>
      </button>
    </div>
  );

  const navMenuColumns: Record<NavMenuKey, React.ReactNode> = {
    market: marketMenuColumn,
    p2p: p2pMenuColumn,
    city: cityMenuColumn,
    casino: casinoMenuColumn,
  };

  return { t, mainNavItems, hasMoreAlert, isMoreActive, moreMenuGrid, navMenuColumns };
}

export const DesktopNavStrip: React.FC<NavMenusSharedProps> = (props) => {
  const {
    state,
    unlockedFeatures,
    openNavMenu,
    moreMenuOpen,
    setOpenNavMenu,
    setMoreMenuOpen,
    onLockedFeature,
    playSfx,
  } = props;
  const { t, mainNavItems, hasMoreAlert, isMoreActive, moreMenuGrid, navMenuColumns } =
    useNavMenuElements(props);

  return (
    <nav className="relative z-40 hidden lg:grid grid-cols-5 gap-1.5 p-1.5 rounded-2xl bg-[#0c101b] border border-slate-800/90">
      {mainNavItems.map((item) => {
        const navKey = item.id;
        const active = state.activeTab === item.id;
        const menuOpen = openNavMenu === navKey;
        const locked =
          (item.id === 'p2p' && !unlockedFeatures.p2p) ||
          (item.id === 'casino' && !unlockedFeatures.casino);
        const dotColor =
          item.id === 'market'
            ? state.activeListing
              ? 'bg-indigo-400'
              : state.activeCopy
                ? 'bg-sky-400'
                : state.activeOption
                  ? 'bg-amber-400'
                  : null
            : item.id === 'p2p' && state.userP2pOrders.length > 0
              ? 'bg-indigo-400'
              : item.id === 'city' && state.activeSideJob
                ? 'bg-sky-400'
                : item.id === 'casino' && (state.crashBet || state.activeMines)
                  ? state.crashBet
                    ? 'bg-emerald-400'
                    : 'bg-amber-400'
                  : null;

        return (
          <div key={item.id} className="relative">
            <button
              type="button"
              data-tour={`nav-${item.id}`}
              onClick={() => {
                if (item.id === 'p2p' && !unlockedFeatures.p2p) {
                  onLockedFeature('p2p');
                  return;
                }
                if (item.id === 'casino' && !unlockedFeatures.casino) {
                  onLockedFeature('casino');
                  return;
                }
                playSfx('click');
                setMoreMenuOpen(false);
                setOpenNavMenu((prev) => (prev === navKey ? null : navKey));
              }}
              aria-expanded={locked ? undefined : menuOpen}
              className={`w-full relative min-h-[42px] px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition whitespace-nowrap ${
                active || menuOpen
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
            {menuOpen && (
              <div className="absolute left-0 right-0 top-[calc(100%+10px)] z-50">
                {navMenuColumns[navKey]}
              </div>
            )}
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
    openNavMenu,
    moreMenuOpen,
    setOpenNavMenu,
    setMoreMenuOpen,
    onLockedFeature,
    playSfx,
  } = props;
  const { t, mainNavItems, hasMoreAlert, isMoreActive, moreMenuGrid, navMenuColumns } =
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

      {openNavMenu && (
        <div
          onClick={() => setOpenNavMenu(null)}
          className="fixed inset-0 z-30 bg-black/45 backdrop-blur-[1px]"
        />
      )}

      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-[#070910]/95 border-t border-slate-800/90 backdrop-blur-md safe-bottom-nav">
        <div className="max-w-3xl mx-auto grid grid-cols-5 gap-0.5 px-1 pt-1.5">
          {mainNavItems.map((item) => {
            const navKey = item.id;
            const active = state.activeTab === item.id;
            const menuOpen = openNavMenu === navKey;
            const primary = item.id === 'market';
            const locked =
              (item.id === 'p2p' && !unlockedFeatures.p2p) ||
              (item.id === 'casino' && !unlockedFeatures.casino);
            const dotColor =
              item.id === 'market'
                ? state.activeListing
                  ? 'bg-indigo-400'
                  : state.activeCopy
                    ? 'bg-sky-400'
                    : state.activeOption
                      ? 'bg-amber-400'
                      : null
                : item.id === 'p2p' && state.userP2pOrders.length > 0
                  ? 'bg-indigo-400'
                  : item.id === 'city' && state.activeSideJob
                    ? 'bg-sky-400'
                    : item.id === 'casino' && (state.crashBet || state.activeMines)
                      ? state.crashBet
                        ? 'bg-emerald-400'
                        : 'bg-amber-400'
                      : null;

            return (
              <div key={item.id} className="relative">
                {menuOpen && (
                  <div className="absolute left-0 right-0 bottom-[calc(100%+12px)] z-50">
                    {navMenuColumns[navKey]}
                  </div>
                )}
                <button
                  type="button"
                  data-tour={`nav-${item.id}`}
                  onClick={() => {
                    if (item.id === 'p2p' && !unlockedFeatures.p2p) {
                      onLockedFeature('p2p');
                      return;
                    }
                    if (item.id === 'casino' && !unlockedFeatures.casino) {
                      onLockedFeature('casino');
                      return;
                    }
                    playSfx('click');
                    setMoreMenuOpen(false);
                    setOpenNavMenu((prev) => (prev === navKey ? null : navKey));
                  }}
                  aria-expanded={locked ? undefined : menuOpen}
                  aria-current={active ? 'page' : undefined}
                  className={`w-full relative min-h-[52px] flex flex-col items-center justify-center gap-0.5 rounded-xl transition active:scale-95 ${
                    active || menuOpen
                      ? 'text-emerald-300 bg-emerald-500/12'
                      : locked
                        ? 'text-slate-600'
                        : primary
                          ? 'text-emerald-500/80 active:text-emerald-300'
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
