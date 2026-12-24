import React, { Suspense } from 'react';
import { LazyErrorBoundary, lazyRetry } from '../utils/lazyRetry';
import { FeatureUnlockToast } from './FeatureUnlockToast';
import { TradeReceiptCard, type TradeReceiptData } from './TradeReceiptCard';
import { ShareCardPreviewModal, type SharePreviewRequest } from './modals/ShareCardPreviewModal';
import { extractIncomingTrafficSource } from '../core/attribution';
import type { CommandResult, GameCommand } from '../core/commands';
import { hydrateState, isSavingFrozen, type OfflineRecoveryReport } from '../core/save';
import {
  DAILY_TASKS,
  I18N,
  TUTORIAL_STEPS,
  TUTORIAL_STEP_TARGETS,
  WEEKLY_TASKS,
} from '../data/gameData';
import type { StoryChapter } from '../data/storyData';
import { ALL_STORY_CHAPTER_IDS } from '../data/storyTriggers';
import type { TourContextId } from '../data/tourData';
import type {
  Coin,
  FeatureUnlockId,
  GameState,
  MinigameId,
  NotificationPrefs,
} from '../types/game';
import { hasNativeRewardedAdBridge, isRewardedAdsEnabled, type StoreChannel } from '../utils/ads';
import {
  flushPendingSync,
  getActiveSaveStorageKey,
  getAuthEmail,
  getAuthProvider,
  getAuthUserId,
  getIsAdmin,
  hasPendingSync,
  hasSession,
  setLocalSaveOwnerUserId,
  type ServerRegion,
} from '../utils/api/transport';
import { updateTgNotificationsRemote } from '../utils/api/socialApi';
import { unregisterApkPushOnSignOut } from '../utils/apkNotifications';
import { isNativeAndroidApk, openExternalUrl } from '../utils/appUpdate';
import {
  canClaimStreakToday,
  createInitialCoins,
  createInitialState,
  getNetWorth,
  hasClan,
} from '../utils/gameEngine';
import type { BlockedPlayerEntry } from '../utils/moderation';
import { soundFx, type SoundKind } from '../utils/soundFx';
import {
  getStoreReviewUrl,
  markStoreReviewLater,
  markStoreReviewNever,
  markStoreReviewRated,
} from '../utils/storeReview';
import { telegram } from '../utils/telegram';
import type { useBillingActions } from '../hooks/useBillingActions';
import type { useGameActionHandlers } from '../hooks/useGameActionHandlers';
import type { useModerationAndAccount } from '../hooks/useModerationAndAccount';
import type { useSocialSync } from '../hooks/useSocialSync';
import type { NavMenuKey } from './NavMenus';
import type { ShopCategory } from './ShopPanel';

// On-demand modals & overlays — loaded only when opened or triggered
const WebAuthModal = lazyRetry(() =>
  import('./WebAuthModal').then((m) => ({ default: m.WebAuthModal }))
);
const EnergyDepletionModal = lazyRetry(() =>
  import('./EnergyDepletionModal').then((m) => ({ default: m.EnergyDepletionModal }))
);
const WelcomePlaqueModal = lazyRetry(() =>
  import('./AccountDialogs').then((m) => ({ default: m.WelcomePlaqueModal }))
);
const NicknameChangeModal = lazyRetry(() =>
  import('./AccountDialogs').then((m) => ({ default: m.NicknameChangeModal }))
);
const AdminPanelModal = lazyRetry(() =>
  import('./AdminPanelModal').then((m) => ({ default: m.AdminPanelModal }))
);
const SupportModal = lazyRetry(() =>
  import('./SupportModal').then((m) => ({ default: m.SupportModal }))
);
const PlayerProfileModal = lazyRetry(() =>
  import('./PlayerProfileModal').then((m) => ({ default: m.PlayerProfileModal }))
);
const SmartTourOverlay = lazyRetry(() =>
  import('./SmartTourOverlay').then((m) => ({ default: m.SmartTourOverlay }))
);
const FeatureUnlockModal = lazyRetry(() =>
  import('./modals/TourAndStatusModals').then((m) => ({ default: m.FeatureUnlockModal }))
);
const ProfileCardModal = lazyRetry(() =>
  import('./modals/ProfileCardModal').then((m) => ({ default: m.ProfileCardModal }))
);
const SettingsModal = lazyRetry(() =>
  import('./modals/SettingsModal').then((m) => ({ default: m.SettingsModal }))
);
const PrivacyPolicyModal = lazyRetry(() =>
  import('./modals/PrivacyPolicyModal').then((m) => ({ default: m.PrivacyPolicyModal }))
);
const HelpModal = lazyRetry(() =>
  import('./modals/HelpModal').then((m) => ({ default: m.HelpModal }))
);
const TourHubModal = lazyRetry(() =>
  import('./modals/TourHubModal').then((m) => ({ default: m.TourHubModal }))
);
const StarsTopUpModal = lazyRetry(() =>
  import('./modals/StarsTopUpModal').then((m) => ({ default: m.StarsTopUpModal }))
);
const DailyTasksModal = lazyRetry(() =>
  import('./modals/DailyTasksModal').then((m) => ({ default: m.DailyTasksModal }))
);
const RoadmapModal = lazyRetry(() =>
  import('./modals/RoadmapModal').then((m) => ({ default: m.RoadmapModal }))
);
const ChatModal = lazyRetry(() =>
  import('./modals/ChatModal').then((m) => ({ default: m.ChatModal }))
);
const PlayerActionModal = lazyRetry(() =>
  import('./modals/PlayerActionModal').then((m) => ({ default: m.PlayerActionModal }))
);
const MobilePortfolioModal = lazyRetry(() =>
  import('./modals/MobilePortfolioModal').then((m) => ({ default: m.MobilePortfolioModal }))
);
const WorkShiftOverlay = lazyRetry(() =>
  import('./modals/TourAndStatusModals').then((m) => ({ default: m.WorkShiftOverlay }))
);
const SleepOverlay = lazyRetry(() =>
  import('./modals/TourAndStatusModals').then((m) => ({ default: m.SleepOverlay }))
);
const GameOverModal = lazyRetry(() =>
  import('./modals/TourAndStatusModals').then((m) => ({ default: m.GameOverModal }))
);
const StoryModal = lazyRetry(() =>
  import('./StoryModal').then((m) => ({ default: m.StoryModal }))
);
const WelcomeBackModal = lazyRetry(() =>
  import('./WelcomeBackModal').then((m) => ({ default: m.WelcomeBackModal }))
);
const StoreReviewModal = lazyRetry(() =>
  import('./StoreReviewModal').then((m) => ({ default: m.StoreReviewModal }))
);

export interface AppModalsLayerProps {
  state: GameState;
  coins: Coin[];
  playerName: string;
  stateRef: React.MutableRefObject<GameState>;
  coinsRef: React.MutableRefObject<Coin[]>;
  saveSeqRef: React.MutableRefObject<number>;
  authGateBlockedRef: React.MutableRefObject<boolean>;
  setState: React.Dispatch<React.SetStateAction<GameState>>;
  setCoins: React.Dispatch<React.SetStateAction<Coin[]>>;
  social: ReturnType<typeof useSocialSync>;
  billing: ReturnType<typeof useBillingActions>;
  actions: ReturnType<typeof useGameActionHandlers>;
  moderation: ReturnType<typeof useModerationAndAccount>;
  storeChannel: StoreChannel;
  serverRegion: ServerRegion;
  nicknameChangesLeft: number;
  tournamentWins?: number;
  tournamentPodiums?: number;
  canInviteToClan: boolean;
  unlockedFeatures: Record<FeatureUnlockId, boolean>;
  isTutorialOverlayOpen: boolean;
  isTourSandbox: boolean;
  tourChromeKey: string;
  tourContext: TourContextId | null;
  setTourContext: React.Dispatch<React.SetStateAction<TourContextId | null>>;
  tourHubOpen: boolean;
  setTourHubOpen: React.Dispatch<React.SetStateAction<boolean>>;
  activeMinigame: MinigameId;
  setActiveMinigame: React.Dispatch<React.SetStateAction<MinigameId>>;
  setPendingMafiaCode: React.Dispatch<React.SetStateAction<string | null>>;
  setPendingBattleshipCode: React.Dispatch<React.SetStateAction<string | null>>;
  setPendingRaceCode: React.Dispatch<React.SetStateAction<string | null>>;
  storyModalOpen: boolean;
  setStoryModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
  manualStoryChapter: StoryChapter | null;
  setManualStoryChapter: React.Dispatch<React.SetStateAction<StoryChapter | null>>;
  pendingUnlockId: FeatureUnlockId | null;
  expandedUnlockModalId: FeatureUnlockId | null;
  setExpandedUnlockModalId: React.Dispatch<React.SetStateAction<FeatureUnlockId | null>>;
  profileOpen: boolean;
  setProfileOpen: React.Dispatch<React.SetStateAction<boolean>>;
  settingsOpen: boolean;
  setSettingsOpen: React.Dispatch<React.SetStateAction<boolean>>;
  webAuthOpen: boolean;
  setWebAuthOpen: React.Dispatch<React.SetStateAction<boolean>>;
  webAuthMode: 'login' | 'register';
  setWebAuthMode: React.Dispatch<React.SetStateAction<'login' | 'register'>>;
  setAuthProfileTick: React.Dispatch<React.SetStateAction<number>>;
  setAuthGatePassed: React.Dispatch<React.SetStateAction<boolean>>;
  welcomePlaqueOpen: boolean;
  welcomeBackReport: OfflineRecoveryReport | null;
  setWelcomeBackReport: React.Dispatch<React.SetStateAction<OfflineRecoveryReport | null>>;
  canShowPassiveOverlay: boolean;
  storeReviewOpen: boolean;
  setStoreReviewOpen: React.Dispatch<React.SetStateAction<boolean>>;
  nicknameModalOpen: boolean;
  setNicknameModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
  supportOpen: boolean;
  setSupportOpen: React.Dispatch<React.SetStateAction<boolean>>;
  adminOpen: boolean;
  setAdminOpen: React.Dispatch<React.SetStateAction<boolean>>;
  helpOpen: boolean;
  setHelpOpen: React.Dispatch<React.SetStateAction<boolean>>;
  dailyOpen: boolean;
  setDailyOpen: React.Dispatch<React.SetStateAction<boolean>>;
  roadmapOpen: boolean;
  setRoadmapOpen: React.Dispatch<React.SetStateAction<boolean>>;
  chatOpen: boolean;
  setChatOpen: React.Dispatch<React.SetStateAction<boolean>>;
  privacyOpen: boolean;
  setPrivacyOpen: React.Dispatch<React.SetStateAction<boolean>>;
  portfolioOpen: boolean;
  setPortfolioOpen: React.Dispatch<React.SetStateAction<boolean>>;
  portfolioInitialTab: 'assets' | 'vault';
  tradeReceipt: TradeReceiptData | null;
  setTradeReceipt: React.Dispatch<React.SetStateAction<TradeReceiptData | null>>;
  sharePreview: SharePreviewRequest | null;
  setSharePreview: React.Dispatch<React.SetStateAction<SharePreviewRequest | null>>;
  energyWarningSecLeft: number;
  resetEnergyWarning: () => void;
  blockedPlayers: BlockedPlayerEntry[];
  blockedUserIds: string[];
  setShopJumpRequest: React.Dispatch<
    React.SetStateAction<{ category: ShopCategory; seq: number } | null>
  >;
  setMoreMenuOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setOpenNavMenu: React.Dispatch<React.SetStateAction<NavMenuKey | null>>;
  resolveTourContext: (s: GameState, activeMinigame: MinigameId) => TourContextId;
  launchSmartTour: (ctx: TourContextId) => void;
  handleSelectTourSection: (ctx: TourContextId) => void;
  handleOpenMarketGuideFromHub: () => void;
  handleDismissFeatureUnlock: (mode: 'skip' | 'open' | 'tour') => void;
  handleLockedFeature: (id: FeatureUnlockId) => void;
  handleSwitchServerRegion: (region: ServerRegion) => void | Promise<void>;
  handleTransferFromPeerServer: (
    sourceRegion: ServerRegion,
    credentials?: { email: string; password: string }
  ) => Promise<{ ok: boolean; error?: string; day?: number }>;
  maybeShowWelcomePlaque: () => void;
  dismissWelcomePlaque: () => void;
  openChatRouting: (
    preferDmPeer?: { id: string; nick: string; avatar: string; tag?: string } | null
  ) => void;
  onOpenDonateStickers?: () => void;
  onOpenDonateThemes?: () => void;
  handleRestartGame: () => void;
  persist: (nextState: GameState, nextCoins: Coin[], immediateSync?: boolean) => GameState;
  persistLocalOnly: (nextState: GameState, nextCoins: Coin[]) => void;
  updateAndSave: (
    updater: (prev: GameState) => GameState,
    customCoins?: Coin[],
    immediateSync?: boolean
  ) => void;
  dispatch: (cmd: GameCommand) => CommandResult;
  notify: (msg: string) => void;
  playSfx: (kind: SoundKind, extra?: { mult?: number }) => void;
}

export const AppModalsLayer: React.FC<AppModalsLayerProps> = ({
  state,
  coins,
  playerName,
  stateRef,
  coinsRef,
  saveSeqRef,
  authGateBlockedRef,
  setState,
  setCoins,
  social,
  billing,
  actions,
  moderation,
  storeChannel,
  serverRegion,
  nicknameChangesLeft,
  tournamentWins = 0,
  tournamentPodiums = 0,
  canInviteToClan,
  unlockedFeatures,
  isTutorialOverlayOpen,
  isTourSandbox,
  tourChromeKey,
  tourContext,
  setTourContext,
  tourHubOpen,
  setTourHubOpen,
  activeMinigame,
  setActiveMinigame,
  setPendingMafiaCode,
  setPendingBattleshipCode,
  setPendingRaceCode,
  storyModalOpen,
  setStoryModalOpen,
  manualStoryChapter,
  setManualStoryChapter,
  pendingUnlockId,
  expandedUnlockModalId,
  setExpandedUnlockModalId,
  profileOpen,
  setProfileOpen,
  settingsOpen,
  setSettingsOpen,
  webAuthOpen,
  setWebAuthOpen,
  webAuthMode,
  setWebAuthMode,
  setAuthProfileTick,
  setAuthGatePassed,
  welcomePlaqueOpen,
  welcomeBackReport,
  setWelcomeBackReport,
  canShowPassiveOverlay,
  storeReviewOpen,
  setStoreReviewOpen,
  nicknameModalOpen,
  setNicknameModalOpen,
  supportOpen,
  setSupportOpen,
  adminOpen,
  setAdminOpen,
  helpOpen,
  setHelpOpen,
  dailyOpen,
  setDailyOpen,
  roadmapOpen,
  setRoadmapOpen,
  chatOpen,
  setChatOpen,
  privacyOpen,
  setPrivacyOpen,
  portfolioOpen,
  setPortfolioOpen,
  portfolioInitialTab,
  tradeReceipt,
  setTradeReceipt,
  sharePreview,
  setSharePreview,
  energyWarningSecLeft,
  resetEnergyWarning,
  blockedPlayers,
  blockedUserIds,
  setShopJumpRequest,
  setMoreMenuOpen,
  setOpenNavMenu,
  resolveTourContext,
  launchSmartTour,
  handleSelectTourSection,
  handleOpenMarketGuideFromHub,
  handleDismissFeatureUnlock,
  handleLockedFeature,
  handleSwitchServerRegion,
  handleTransferFromPeerServer,
  maybeShowWelcomePlaque,
  dismissWelcomePlaque,
  openChatRouting,
  onOpenDonateStickers,
  onOpenDonateThemes,
  handleRestartGame,
  persist,
  persistLocalOnly,
  updateAndSave,
  dispatch,
  notify,
  playSfx,
}) => {
  const t = I18N[state.lang];

  return (
    <LazyErrorBoundary lang={state.lang} compact>
      <Suspense fallback={null}>
        {isTutorialOverlayOpen && (
          <SmartTourOverlay
            mode="tutorial"
            state={state}
            sandboxMode={isTourSandbox}
            chromeHiddenKey={tourChromeKey}
            onQuickFirstBuy={actions.handleQuickFirstBuy}
            onAdvanceTutorial={() => {
              playSfx('click');
              if (state.tutorialStep >= TUTORIAL_STEPS - 1) {
                updateAndSave(
                  (s) => ({ ...s, tutorialDone: true, tutorialStep: TUTORIAL_STEPS }),
                  coinsRef.current,
                  true
                );
              } else {
                const nextStep = state.tutorialStep + 1;
                const nextCfg = TUTORIAL_STEP_TARGETS[nextStep];
                updateAndSave((s) => ({
                  ...s,
                  tutorialStep: nextStep,
                  ...(nextCfg?.tab
                    ? {
                        activeTab: nextCfg.tab,
                        ...(nextCfg.tab === 'market' ? { marketTradeTab: 'spot' as const } : {}),
                      }
                    : {}),
                  ...(nextCfg?.citySubtab ? { citySubtab: nextCfg.citySubtab } : {}),
                }));
              }
            }}
            onBackTutorial={() => {
              playSfx('click');
              const prevStep = Math.max(0, state.tutorialStep - 1);
              const prevCfg = TUTORIAL_STEP_TARGETS[prevStep];
              updateAndSave((s) => ({
                ...s,
                tutorialStep: prevStep,
                ...(prevCfg?.tab
                  ? {
                      activeTab: prevCfg.tab,
                      ...(prevCfg.tab === 'market' ? { marketTradeTab: 'spot' as const } : {}),
                    }
                  : {}),
                ...(prevCfg?.citySubtab ? { citySubtab: prevCfg.citySubtab } : {}),
              }));
            }}
            onOpenTourHub={() => {
              playSfx('nav');
              setTourHubOpen(true);
            }}
            onSkipTutorial={() => {
              playSfx('cancel');
              updateAndSave(
                (s) => ({ ...s, tutorialDone: true, tutorialStep: TUTORIAL_STEPS }),
                coinsRef.current,
                true
              );
            }}
          />
        )}

        {storyModalOpen && (
          <StoryModal
            open={storyModalOpen}
            state={state}
            initialChapter={manualStoryChapter}
            onMarkSeen={actions.handleMarkStorySeen}
            onSkipAllStory={() => {
              playSfx('cancel');
              const allIds = ALL_STORY_CHAPTER_IDS;
              setStoryModalOpen(false);
              setManualStoryChapter(null);
              updateAndSave(
                (s) => ({
                  ...s,
                  storySeenIds: Array.from(new Set([...(s.storySeenIds || []), ...allIds])),
                  activeTab: s.tutorialDone ? s.activeTab : 'market',
                  ...(s.tutorialDone ? {} : { marketTradeTab: 'spot' as const }),
                }),
                coinsRef.current,
                true
              );
              notify(
                state.lang === 'en'
                  ? 'Story cutscenes skipped (unlocked chapters remain in the Diary)'
                  : 'Сюжет пропущен (открытые главы всегда доступны в Дневнике)'
              );
            }}
            onFinishToMarket={(storyId) => {
              actions.handleMarkStorySeen(storyId);
              playSfx('nav');
              setStoryModalOpen(false);
              setManualStoryChapter(null);
              updateAndSave(
                (s) => ({
                  ...s,
                  storySeenIds: s.storySeenIds.includes(storyId)
                    ? s.storySeenIds
                    : [...s.storySeenIds, storyId],
                  activeTab: 'market',
                  marketTradeTab: 'spot',
                }),
                coinsRef.current,
                true
              );
            }}
            onClose={() => {
              setStoryModalOpen(false);
              setManualStoryChapter(null);
            }}
          />
        )}

        {pendingUnlockId && expandedUnlockModalId !== pendingUnlockId && (
          <FeatureUnlockToast
            featureId={pendingUnlockId}
            lang={state.lang}
            onOpenFeature={() => handleDismissFeatureUnlock('open')}
            onOpenDetails={() => {
              playSfx('nav');
              setExpandedUnlockModalId(pendingUnlockId);
            }}
            onDismiss={() => handleDismissFeatureUnlock('skip')}
          />
        )}

        {pendingUnlockId && expandedUnlockModalId === pendingUnlockId && (
          <FeatureUnlockModal
            featureId={pendingUnlockId}
            lang={state.lang}
            onDismiss={handleDismissFeatureUnlock}
          />
        )}

        {tourContext && (
          <SmartTourOverlay
            mode="tour"
            state={state}
            contextId={tourContext}
            sandboxMode={isTourSandbox}
            chromeHiddenKey={tourChromeKey}
            onOpenTourHub={() => {
              playSfx('nav');
              setTourContext(null);
              setTourHubOpen(true);
            }}
            onOpenFullHelp={() => {
              playSfx('nav');
              setTourContext(null);
              setHelpOpen(true);
            }}
            onCloseTour={() => {
              playSfx('cancel');
              setTourContext(null);
            }}
          />
        )}

        {profileOpen && (
          <ProfileCardModal
            open={profileOpen}
            state={state}
            coins={coins}
            playerName={playerName}
            tgActive={telegram.isActive()}
            hasOnlineSession={social.sessionReady}
            nicknameChangesLeft={nicknameChangesLeft}
            tournamentWins={tournamentWins}
            tournamentPodiums={tournamentPodiums}
            onOpenChangeNickname={() => {
              playSfx('nav');
              setNicknameModalOpen(true);
            }}
            onClose={() => setProfileOpen(false)}
            onSelectAvatar={actions.handleSelectAvatar}
            onEquipCosmetic={actions.handleEquipCosmetic}
            onEquipMessageFrame={actions.handleEquipMessageFrame}
            onEquipNameStyle={actions.handleEquipNameStyle}
            onToggleProfileHidden={() => {
              const next = !state.profileHidden;
              playSfx('toggle');
              updateAndSave((s) => ({ ...s, profileHidden: next }), coinsRef.current, true);
              notify(
                next
                  ? state.lang === 'en'
                    ? 'Profile hidden from other players'
                    : 'Профиль скрыт от других игроков'
                  : state.lang === 'en'
                    ? 'Profile visible to other players'
                    : 'Профиль открыт для других игроков'
              );
            }}
            onShare={actions.handleShareProfile}
            onShareCardResult={(status) => {
              if (status === 'downloaded') {
                playSfx('copy');
                notify(
                  state.lang === 'en'
                    ? 'Profile PNG card saved!'
                    : 'PNG-карточка профиля сохранена!'
                );
              } else if (status === 'shared') {
                playSfx('reward');
              } else {
                notify(
                  state.lang === 'en'
                    ? 'Could not generate PNG card'
                    : 'Не удалось создать PNG-карточку'
                );
              }
            }}
            onOpenDonate={() => {
              setProfileOpen(false);
              setChatOpen(false);
              actions.handleSwitchTab('donate');
            }}
            onOpenRoadmap={() => {
              playSfx('nav');
              setRoadmapOpen(true);
            }}
            onOpenPortfolio={() => {
              playSfx('nav');
              setPortfolioOpen(true);
            }}
            onOpenHelp={() => {
              playSfx('nav');
              setHelpOpen(true);
            }}
            onOpenSettings={() => {
              playSfx('nav');
              setSettingsOpen(true);
            }}
          />
        )}

        {settingsOpen && (
          <SettingsModal
            open={settingsOpen}
            state={state}
            tgActive={telegram.isActive()}
            authUserId={getAuthUserId() ?? telegram.getUserInfo()?.id ?? null}
            authEmail={getAuthEmail()}
            authProvider={getAuthProvider()}
            playerName={playerName}
            hasOnlineSession={social.sessionReady}
            nicknameChangesLeft={nicknameChangesLeft}
            serverRegion={serverRegion}
            isAdmin={social.sessionReady && getIsAdmin()}
            onClose={() => setSettingsOpen(false)}
            onOpenChangeNickname={() => {
              playSfx('nav');
              setSettingsOpen(false);
              setNicknameModalOpen(true);
            }}
            onToggleSound={() => {
              const next = !state.soundEnabled;
              updateAndSave((s) => ({ ...s, soundEnabled: next }));
              if (next) soundFx.play('toggle', true, {}, state.hapticsEnabled !== false);
              notify(next ? t.soundOnMsg : t.soundOffMsg);
            }}
            onToggleMusic={() => {
              const next = state.musicEnabled === false;
              if (next) playSfx('toggle');
              updateAndSave((s) => ({ ...s, musicEnabled: next }));
              soundFx.syncMusic(next);
              notify(next ? t.musicOnMsg : t.musicOffMsg);
            }}
            onToggleHaptics={() => {
              const next = state.hapticsEnabled === false;
              updateAndSave((s) => ({ ...s, hapticsEnabled: next }));
              if (next) telegram.haptic('success');
              if (state.soundEnabled) {
                soundFx.play('toggle', true, {}, false);
              }
              notify(
                next
                  ? state.lang === 'en'
                    ? 'Haptic feedback enabled'
                    : 'Виброотклик включён'
                  : state.lang === 'en'
                    ? 'Haptic feedback disabled'
                    : 'Виброотклик выключен'
              );
            }}
            onToggleLang={() => {
              playSfx('toggle');
              updateAndSave((s) => ({ ...s, lang: s.lang === 'ru' ? 'en' : 'ru' }));
            }}
            onToggleTgNotifications={() => {
              const next = state.tgNotificationsEnabled === false;
              playSfx('toggle');
              updateAndSave((s) => ({ ...s, tgNotificationsEnabled: next }));
              if (hasSession()) {
                void updateTgNotificationsRemote(next, state.tgNotifPrefs);
              }
              const native = isNativeAndroidApk();
              notify(
                next
                  ? state.lang === 'en'
                    ? native
                      ? 'Phone notifications enabled'
                      : 'Telegram bot alerts enabled'
                    : native
                      ? 'Уведомления на телефон включены'
                      : 'Уведомления в Telegram включены'
                  : state.lang === 'en'
                    ? native
                      ? 'Phone notifications muted'
                      : 'Telegram bot alerts muted'
                    : native
                      ? 'Уведомления на телефон отключены'
                      : 'Уведомления в Telegram отключены'
              );
            }}
            onToggleNotifPref={(key: keyof NotificationPrefs) => {
              const cur: NotificationPrefs = {
                trading: state.tgNotifPrefs?.trading !== false,
                social: state.tgNotifPrefs?.social !== false,
                retention: state.tgNotifPrefs?.retention !== false,
              };
              const nextPrefs: NotificationPrefs = { ...cur, [key]: !cur[key] };
              const master = state.tgNotificationsEnabled !== false;
              playSfx('toggle');
              updateAndSave((s) => ({ ...s, tgNotifPrefs: nextPrefs }));
              if (hasSession()) {
                void updateTgNotificationsRemote(master, nextPrefs);
              }
            }}
            onOpenWebAuth={() => {
              playSfx('nav');
              setSettingsOpen(false);
              setWebAuthMode('login');
              setWebAuthOpen(true);
            }}
            onSwitchServerRegion={handleSwitchServerRegion}
            onTransferFromPeerServer={handleTransferFromPeerServer}
            onSignOutWeb={async () => {
              playSfx('cancel');
              if (hasSession()) {
                await Promise.allSettled([
                  unregisterApkPushOnSignOut(),
                  !authGateBlockedRef.current && !isSavingFrozen() && hasPendingSync()
                    ? flushPendingSync({ keepalive: false })
                    : Promise.resolve(true),
                ]);
              }
              social.resetSessionState(true);
              try {
                localStorage.removeItem(getActiveSaveStorageKey());
                setLocalSaveOwnerUserId(null);
                sessionStorage.removeItem('cryptobomzh_skip_auth_prompt');
              } catch {
                // ignore
              }
              const fresh = { ...createInitialState(), lang: stateRef.current.lang };
              const freshCoins = createInitialCoins();
              saveSeqRef.current = 0;
              stateRef.current = fresh;
              coinsRef.current = freshCoins;
              setState(fresh);
              setCoins(freshCoins);
              setAuthProfileTick((v) => v + 1);
              setSettingsOpen(false);
              if (!telegram.isActive()) {
                setAuthGatePassed(false);
              }
              notify(
                state.lang === 'en'
                  ? 'Signed out. Choose an account to continue.'
                  : 'Вы вышли из аккаунта. Выберите аккаунт для входа.'
              );
            }}
            onOpenHelp={() => {
              playSfx('nav');
              setSettingsOpen(false);
              setHelpOpen(true);
            }}
            blockedPlayers={blockedPlayers}
            onUnblockPlayer={(id) => {
              const found = blockedPlayers.find((p) => p.id === id);
              moderation.handleToggleBlockUser({ id, nick: found?.nick || 'Player' });
            }}
            onOpenPrivacy={() => {
              playSfx('nav');
              setPrivacyOpen(true);
            }}
            onDeleteAccount={moderation.handleDeleteAccount}
            onReplayTutorial={() => {
              playSfx('click');
              setSettingsOpen(false);
              updateAndSave((s) => ({
                ...s,
                tutorialDone: false,
                tutorialStep: 0,
                activeTab: 'market',
                marketTradeTab: 'spot',
              }));
            }}
            onRateApp={() => {
              const url = getStoreReviewUrl();
              if (!url) return;
              playSfx('reward');
              markStoreReviewRated();
              setSettingsOpen(false);
              void openExternalUrl(url);
            }}
            onEquipUiTheme={actions.handleEquipUiTheme}
            onBuyUiTheme={actions.handleBuyUiTheme}
            onOpenPremiumThemes={onOpenDonateThemes}
            onOpenAdmin={() => {
              playSfx('nav');
              setSettingsOpen(false);
              setAdminOpen(true);
            }}
            onResetLocalTest={() => {
              const fresh = {
                ...createInitialState(),
                lang: state.lang,
                soundEnabled: state.soundEnabled,
                musicEnabled: state.musicEnabled,
                hapticsEnabled: state.hapticsEnabled,
              };
              const freshCoins = createInitialCoins();
              saveSeqRef.current = 0;
              const savedFresh = persist(fresh, freshCoins, true);
              stateRef.current = savedFresh;
              coinsRef.current = freshCoins;
              setState(savedFresh);
              setCoins(freshCoins);
              setSettingsOpen(false);
              playSfx('cancel');
              notify(
                state.lang === 'en'
                  ? 'Local save reset to Day 1'
                  : 'Локальный прогресс сброшен до Дня 1'
              );
            }}
          />
        )}

        {webAuthOpen && (
          <WebAuthModal
            open={webAuthOpen}
            lang={state.lang}
            defaultMode={webAuthMode}
            serverRegion={serverRegion}
            onChangeServerRegion={handleSwitchServerRegion}
            onOpenPrivacy={() => {
              playSfx('nav');
              setPrivacyOpen(true);
            }}
            startParam={
              extractIncomingTrafficSource(telegram.getStartParam()) ||
              state.referral.referredByCode ||
              undefined
            }
            onSuccess={async (mode) => {
              try {
                sessionStorage.removeItem('cryptobomzh_skip_auth_prompt');
              } catch {
                // ignore
              }
              const hydrated = await social.hydrateAfterAuth(mode);
              setAuthProfileTick((v) => v + 1);
              setAuthGatePassed(true);
              setWebAuthOpen(false);
              playSfx('reward');
              notify(
                mode === 'register'
                  ? stateRef.current.lang === 'en'
                    ? 'Online account created!'
                    : 'Онлайн-аккаунт создан!'
                  : hydrated.loadedRemote && hydrated.day && hydrated.day > 1
                    ? stateRef.current.lang === 'en'
                      ? `Cloud profile loaded (Day ${hydrated.day})`
                      : `Профиль загружен из облака (День ${hydrated.day})`
                    : stateRef.current.lang === 'en'
                      ? 'Signed in and cloud save synced!'
                      : 'Вход выполнен, облачный сейв синхронизирован!'
              );
              maybeShowWelcomePlaque();
            }}
            onClose={() => {
              try {
                sessionStorage.setItem('cryptobomzh_skip_auth_prompt', '1');
              } catch {
                // ignore
              }
              setWebAuthOpen(false);
            }}
          />
        )}

        {welcomePlaqueOpen && (
          <WelcomePlaqueModal
            open={welcomePlaqueOpen}
            lang={state.lang}
            nickname={playerName}
            canChangeNickname={social.sessionReady && nicknameChangesLeft > 0}
            onContinue={() => {
              playSfx('click');
              dismissWelcomePlaque();
            }}
            onOpenNicknameChange={() => {
              playSfx('nav');
              dismissWelcomePlaque();
              setNicknameModalOpen(true);
            }}
          />
        )}

        {welcomeBackReport && canShowPassiveOverlay && (
          <WelcomeBackModal
            open
            lang={state.lang}
            report={welcomeBackReport}
            coins={coins}
            currentNetWorth={getNetWorth(state, coins)}
            streakReady={canClaimStreakToday(state)}
            readyRewardsCount={
              DAILY_TASKS.filter(
                (task) =>
                  !state.claimedDailyTaskIds.includes(task.id) &&
                  (state.dailyStats[task.statKey] ?? 0) >= task.target
              ).length +
              WEEKLY_TASKS.filter(
                (task) =>
                  !(state.claimedWeeklyTaskIds ?? []).includes(task.id) &&
                  (state.weeklyStats?.[task.statKey] ?? 0) >= task.target
              ).length
            }
            onOpenCoinChart={(cid) => {
              playSfx('nav');
              setWelcomeBackReport(null);
              updateAndSave((s) => ({
                ...s,
                activeTab: 'market',
                marketTradeTab: 'spot',
                selectedCoin: cid,
              }));
            }}
            onClaimRewards={() => {
              playSfx('nav');
              setWelcomeBackReport(null);
              setDailyOpen(true);
            }}
            onContinue={() => {
              playSfx('click');
              setWelcomeBackReport(null);
            }}
          />
        )}

        {storeReviewOpen && (
          <StoreReviewModal
            open={storeReviewOpen}
            lang={state.lang}
            onRate={() => {
              playSfx('reward');
              markStoreReviewRated();
              setStoreReviewOpen(false);
              const url = getStoreReviewUrl();
              if (url) void openExternalUrl(url);
            }}
            onLater={() => {
              playSfx('cancel');
              markStoreReviewLater();
              setStoreReviewOpen(false);
            }}
            onNever={() => {
              playSfx('cancel');
              markStoreReviewNever();
              setStoreReviewOpen(false);
            }}
          />
        )}

        {nicknameModalOpen && (
          <NicknameChangeModal
            open={nicknameModalOpen}
            lang={state.lang}
            currentNickname={playerName}
            hasOnlineSession={social.sessionReady}
            nicknameChangesLeft={nicknameChangesLeft}
            onClose={() => setNicknameModalOpen(false)}
            onOpenAuth={() => {
              setWebAuthMode('login');
              setWebAuthOpen(true);
            }}
            onSuccess={(nextNick) => {
              setAuthProfileTick((v) => v + 1);
              playSfx('equip');
              notify(
                state.lang === 'en'
                  ? `Nickname changed to "${nextNick}"`
                  : `Никнейм изменён на «${nextNick}»`
              );
            }}
          />
        )}

        {supportOpen && (
          <SupportModal
            open={supportOpen}
            state={state}
            coins={coins}
            sessionReady={social.sessionReady}
            onClose={() => setSupportOpen(false)}
            onSubmitted={() => playSfx('chat')}
          />
        )}

        {social.sessionReady && getIsAdmin() && adminOpen && (
          <AdminPanelModal
            open={adminOpen}
            lang={state.lang}
            selfUserId={getAuthUserId()}
            onClose={() => setAdminOpen(false)}
            onSelfGranted={(nextState, opts) => {
              const hydrated = hydrateState({
                state: nextState as Partial<GameState>,
                coins: opts?.resetAccount ? [] : coinsRef.current,
              });
              stateRef.current = hydrated.state;
              if (opts?.resetAccount) {
                coinsRef.current = hydrated.coins;
              }
              setState(hydrated.state);
              if (opts?.resetAccount) {
                setCoins(hydrated.coins);
              }
              persistLocalOnly(
                hydrated.state,
                opts?.resetAccount ? hydrated.coins : coinsRef.current
              );
              if (nextState?.donate && typeof nextState.donate === 'object') {
                const don = nextState.donate as Record<string, unknown>;
                if (don.dailyAdsCount === 0 || !don.dailyAdsDate) {
                  billing.resetAdLimitsUi();
                }
              }
              void billing.refreshStarsWallet();
              playSfx('reward');
            }}
          />
        )}

        {helpOpen && (
          <HelpModal
            open={helpOpen}
            lang={state.lang}
            onClose={() => setHelpOpen(false)}
            onOpenTourHub={() => {
              playSfx('nav');
              setHelpOpen(false);
              setTourHubOpen(true);
            }}
            onReplayTutorial={() => {
              playSfx('click');
              setHelpOpen(false);
              updateAndSave((s) => ({
                ...s,
                tutorialDone: false,
                tutorialStep: 0,
                activeTab: 'market',
                marketTradeTab: 'spot',
              }));
            }}
          />
        )}

        {tourHubOpen && (
          <TourHubModal
            open={tourHubOpen}
            lang={state.lang}
            currentContextId={resolveTourContext(state, activeMinigame)}
            unlockedFeatures={unlockedFeatures}
            onClose={() => setTourHubOpen(false)}
            onExplainCurrentPage={() => {
              playSfx('nav');
              setTourHubOpen(false);
              launchSmartTour(resolveTourContext(stateRef.current, activeMinigame));
            }}
            onSelectSection={handleSelectTourSection}
            onReplayTutorial={() => {
              playSfx('click');
              setTourHubOpen(false);
              setTourContext(null);
              updateAndSave((s) => ({
                ...s,
                tutorialDone: false,
                tutorialStep: 0,
                activeTab: 'market',
                marketTradeTab: 'spot',
              }));
            }}
            onOpenMarketGuide={handleOpenMarketGuideFromHub}
            onOpenFullHelp={() => {
              playSfx('nav');
              setTourHubOpen(false);
              setHelpOpen(true);
            }}
          />
        )}

        {billing.starsTopUpState.open && storeChannel !== 'google_play' && (
          <StarsTopUpModal
            open={billing.starsTopUpState.open}
            lang={state.lang}
            storeChannel={storeChannel}
            starsBalance={billing.starsWalletBalance}
            rubPaymentsEnabled={billing.rubPaymentsEnabled}
            pendingRubPayment={billing.pendingRubPayment}
            checkingPendingPayment={billing.checkingPendingPayment}
            shortageForSku={billing.starsTopUpState.forSku}
            busySkuId={billing.busyDonateSkuId}
            dailyAdsUsed={billing.dailyAdsUsed}
            dailyAdsLimit={billing.dailyAdsLimit}
            adCooldownSec={billing.adCooldownSec}
            adCountdownSec={billing.adCountdownSec}
            adBusy={billing.adBusy}
            onClose={() => billing.setStarsTopUpState({ open: false, forSku: null })}
            onBuyPack={(packSku) => void billing.startExternalStarsCheckout(packSku)}
            onDirectBuySku={(sku) => void billing.startExternalStarsCheckout(sku)}
            onRecheckPendingPayment={billing.handleRecheckPendingPayment}
            onDismissPendingPayment={billing.handleDismissPendingPayment}
            onWatchRewardedAd={billing.handleWatchRewardedAd}
          />
        )}

        {dailyOpen && (
          <DailyTasksModal
            open={dailyOpen}
            state={state}
            onClose={() => setDailyOpen(false)}
            onClaimTask={actions.handleClaimTask}
            onClaimWeeklyTask={actions.handleClaimWeeklyTask}
            onClaimStreak={actions.handleClaimStreak}
          />
        )}

        {roadmapOpen && (
          <RoadmapModal
            open={roadmapOpen}
            state={state}
            coins={coins}
            onClose={() => setRoadmapOpen(false)}
            onNavigate={(tab, citySubtab, socialSubtab, extra) => {
              if (extra?.shopCategory) {
                setShopJumpRequest((prev) => ({
                  category: extra.shopCategory!,
                  seq: (prev?.seq ?? 0) + 1,
                }));
              }
              if (tab === 'market' && extra?.marketTab && extra.marketTab !== 'spot') {
                const sub = extra.marketTab;
                if (sub === 'p2p' && !unlockedFeatures.p2p) {
                  handleLockedFeature('p2p');
                  return;
                }
                if (sub === 'staking' && !unlockedFeatures.staking) {
                  handleLockedFeature('staking');
                  return;
                }
                if (sub === 'grid' && !unlockedFeatures.grid_bot) {
                  handleLockedFeature('grid_bot');
                  return;
                }
                if (sub === 'futures' && !unlockedFeatures.futures) {
                  handleLockedFeature('futures');
                  return;
                }
                if (sub === 'options' && !unlockedFeatures.options) {
                  handleLockedFeature('options');
                  return;
                }
                if (sub === 'listing' && !unlockedFeatures.listing) {
                  handleLockedFeature('listing');
                  return;
                }
                playSfx('nav');
                setMoreMenuOpen(false);
                setOpenNavMenu(null);
                updateAndSave((s) => ({
                  ...s,
                  activeTab: 'market',
                  marketTradeTab: sub,
                }));
                return;
              }
              actions.handleSwitchTab(tab, citySubtab, socialSubtab);
              if (tab === 'market' && extra?.marketTab === 'spot') {
                updateAndSave((s) => ({ ...s, marketTradeTab: 'spot' }));
              }
            }}
          />
        )}

        {chatOpen && (
          <ChatModal
            open={chatOpen}
            state={state}
            initialChannel={social.chatChannel}
            dmThreads={social.dmThreads}
            dmUnreadCount={social.dmUnreadCount}
            activeDmPeer={social.activeDmPeer}
            dmMessages={social.dmMessages}
            dmLoading={social.dmLoading}
            hasOnlineSession={social.sessionReady}
            onChannelChange={(ch) => {
              social.setChatChannel(ch);
            }}
            onClearUnread={(ch) => {
              if (ch === 'dm') return;
              updateAndSave((s) =>
                ch === 'clan' ? { ...s, unreadClanChat: false } : { ...s, unreadChat: false }
              );
            }}
            onOpenClan={() => {
              if (state.activeSideJob) return;
              actions.handleSwitchTab('clans');
            }}
            onJoinClanTagFromChat={(tag) => {
              if (state.activeSideJob) return;
              void social.handleJoinClanTagFromChat(tag);
            }}
            onJoinMafiaCodeFromChat={(code) => {
              if (state.activeSideJob) return;
              setActiveMinigame('mafia');
              setPendingMafiaCode(code);
              actions.handleSwitchTab('minigames');
            }}
            onJoinBattleshipCodeFromChat={(code) => {
              if (state.activeSideJob) return;
              setActiveMinigame('battleship');
              setPendingBattleshipCode(code);
              actions.handleSwitchTab('minigames');
            }}
            onJoinRaceCodeFromChat={(code) => {
              if (state.activeSideJob) return;
              setActiveMinigame('race');
              setPendingRaceCode(code);
              actions.handleSwitchTab('minigames');
            }}
            onInspectPlayer={social.handleInspectPlayer}
            dmFriendStatus={(() => {
              const peerId = social.activeDmPeer?.id;
              if (!peerId) return 'none';
              if (social.friends.some((f) => f.id === peerId)) return 'friend';
              if (social.incomingFriendRequests.some((r) => r.id === peerId)) return 'incoming';
              if (social.outgoingFriendRequests.some((r) => r.id === peerId)) return 'outgoing';
              return 'none';
            })()}
            onAddDmFriend={(peer) => {
              void social.handleSendFriendRequest({ id: peer.id, nick: peer.nick });
            }}
            onRespondDmFriend={(peer, accept) => {
              const req = social.incomingFriendRequests.find((r) => r.id === peer.id);
              if (!req) return;
              void social.handleRespondFriendRequest(req.friendshipId, accept, peer.nick);
            }}
            blockedUserIds={blockedUserIds}
            onToggleBlockUser={moderation.handleToggleBlockUser}
            onReportUser={(player) => void moderation.handleReportPlayer(player)}
            onSelectDmPeer={(peer) => {
              social.setActiveDmPeer(peer);
              if (!peer) social.setDmMessages([]);
            }}
            onOpenDmPeerProfile={social.handleOpenDmPeerProfile}
            onSendDm={social.handleSendDm}
            onEquipMessageFrame={actions.handleEquipMessageFrame}
            onOpenStickerShop={onOpenDonateStickers}
            onSend={social.handleSendChat}
            onClose={() => setChatOpen(false)}
          />
        )}

        {social.actionSheetTarget && (() => {
          const actionTarget = social.actionSheetTarget;
          const resolvedTag =
            actionTarget.tag ||
            social.friends.find((f) => f.id === actionTarget.id)?.tag ||
            social.liveTop?.find((r) => r.id === actionTarget.id)?.tag ||
            social.liveAllTimeTop?.find((r) => r.id === actionTarget.id)?.tag ||
            social.dmThreads.find((d) => d.peerId === actionTarget.id)?.tag;
          const resolvedTarget =
            resolvedTag && !actionTarget.tag ? { ...actionTarget, tag: resolvedTag } : actionTarget;
          const incomingReq = social.incomingFriendRequests.find((r) => r.id === actionTarget.id);
          const actionFriendStatus: 'none' | 'friend' | 'incoming' | 'outgoing' =
            social.friends.some((f) => f.id === actionTarget.id)
              ? 'friend'
              : incomingReq
                ? 'incoming'
                : social.outgoingFriendRequests.some((r) => r.id === actionTarget.id)
                  ? 'outgoing'
                  : 'none';
          return (
            <PlayerActionModal
              open={Boolean(actionTarget)}
              lang={state.lang}
              target={resolvedTarget}
              canInviteToClan={canInviteToClan}
              isBlocked={blockedUserIds.includes(actionTarget.id)}
              friendStatus={actionFriendStatus}
              onAddFriend={() => {
                social.setActionSheetTarget(null);
                void social.handleSendFriendRequest({ id: actionTarget.id, nick: actionTarget.nick });
              }}
              onRespondFriend={(accept) => {
                if (!incomingReq) return;
                social.setActionSheetTarget(null);
                void social.handleRespondFriendRequest(
                  incomingReq.friendshipId,
                  accept,
                  actionTarget.nick
                );
              }}
              onInviteToClan={() => {
                social.setActionSheetTarget(null);
                void social.handleInviteToClan({ id: actionTarget.id, nick: actionTarget.nick });
              }}
              onOpenProfile={social.handleActionOpenProfile}
              onOpenDm={social.handleActionOpenDm}
              onToggleBlock={() => {
                moderation.handleToggleBlockUser({ id: actionTarget.id, nick: actionTarget.nick });
              }}
              onReportPlayer={() => {
                social.setActionSheetTarget(null);
                void moderation.handleReportPlayer({ id: actionTarget.id, nick: actionTarget.nick });
              }}
              onClose={() => social.setActionSheetTarget(null)}
            />
          );
        })()}

        {social.inspectedTarget && (
          <PlayerProfileModal
            open={Boolean(social.inspectedTarget)}
            lang={state.lang}
            profile={social.inspectedProfile}
            loading={social.inspectedLoading}
            error={social.inspectedError}
            fallbackNick={social.inspectedTarget?.nick}
            fallbackAvatar={social.inspectedTarget?.avatar}
            canInviteToClan={canInviteToClan}
            isBlocked={Boolean(
              social.inspectedTarget && blockedUserIds.includes(social.inspectedTarget.id)
            )}
            onInviteToClan={(player) => {
              void social.handleInviteToClan(player);
            }}
            onAddFriend={(player) => {
              void social.handleSendFriendRequest(player);
            }}
            onRespondFriend={(friendshipId, accept, nick) => {
              void social.handleRespondFriendRequest(friendshipId, accept, nick);
            }}
            onRemoveFriend={(friendUserId, nick) => {
              void social.handleRemoveFriend(friendUserId, nick);
            }}
            onMessagePlayer={social.handleOpenDmWithPeer}
            onToggleBlock={moderation.handleToggleBlockUser}
            onReportPlayer={(player) => void moderation.handleReportPlayer(player)}
            onClose={() => social.setInspectedTarget(null)}
          />
        )}

        {privacyOpen && (
          <PrivacyPolicyModal
            open={privacyOpen}
            lang={state.lang}
            storeChannel={storeChannel}
            onClose={() => setPrivacyOpen(false)}
          />
        )}

        {portfolioOpen && (
          <MobilePortfolioModal
            open={portfolioOpen}
            initialTab={portfolioInitialTab}
            state={state}
            coins={coins}
            onClose={() => setPortfolioOpen(false)}
            onUseVaultEnergy={actions.handleUseVaultEnergy}
            onUseVaultAntistress={actions.handleUseVaultAntistress}
            onUseVaultTicket={actions.handleUseVaultTicket}
          />
        )}

        {state.activeSideJob && (
          <WorkShiftOverlay
            state={state}
            unreadDmCount={social.dmUnreadCount}
            onOpenChat={openChatRouting}
          />
        )}

        {state.sleepSecLeft > 0 && <SleepOverlay state={state} />}

        {state.gameOverReason && (
          <GameOverModal
            state={state}
            coins={coins}
            onRestart={handleRestartGame}
            onShare={actions.handleShareProfile}
          />
        )}

        {tradeReceipt && !state.gameOverReason && (
          <TradeReceiptCard
            receipt={tradeReceipt}
            lang={state.lang}
            hasOnlineSession={social.sessionReady}
            hasClan={hasClan(state)}
            onShare={actions.handleShareTrade}
            onDismiss={() => setTradeReceipt(null)}
          />
        )}

        {sharePreview && (
          <ShareCardPreviewModal
            request={sharePreview}
            uiLang={state.lang}
            onClose={() => setSharePreview(null)}
            notify={notify}
            playSfx={playSfx}
          />
        )}

        {energyWarningSecLeft > 0 && state.futuresPos && state.focus <= 0 && !state.gameOverReason && (
          <EnergyDepletionModal
            state={state}
            coins={coins}
            secLeft={energyWarningSecLeft}
            onBuyConsumable={(id) => {
              const res = dispatch({ type: 'buyConsumable', id });
              if (res.ok && res.state.focus > 0) resetEnergyWarning();
            }}
            onUseVaultEnergy={() => {
              const res = actions.handleUseVaultEnergy();
              if (res.ok && res.state.focus > 0) resetEnergyWarning();
            }}
            canWatchRewardedAd={
              social.sessionReady && isRewardedAdsEnabled(storeChannel) && hasNativeRewardedAdBridge()
            }
            adsRemaining={Math.max(0, billing.dailyAdsLimit - billing.dailyAdsUsed)}
            adCooldownSec={billing.adCooldownSec}
            adBusy={billing.adBusy}
            onWatchRewardedAd={() => {
              void billing.handleWatchRewardedAd();
            }}
            onDeclineClose={() => {
              resetEnergyWarning();
              const res = dispatch({ type: 'closeFutures', nowMs: Date.now() });
              if (res.ok) {
                notify(
                  state.lang === 'en'
                    ? 'Energy declined — futures closed at current price'
                    : 'Отказ от энергии — фьючерс закрыт по текущему курсу'
                );
              }
            }}
          />
        )}
      </Suspense>
    </LazyErrorBoundary>
  );
};
