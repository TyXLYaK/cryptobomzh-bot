import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ChevronRight,
  Download,
  FileText,
  Globe2,
  GraduationCap,
  HelpCircle,
  Music,
  Palette,
  Settings,
  Shield,
  Sliders,
  Smartphone,
  Sparkles,
  Star,
  User,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { I18N } from '../../data/gameData';
import type { GameState, NotificationPrefs } from '../../types/game';
import {
  fetchServerTransferStatus,
  loginPeerServerAccount,
  probeTelegramServerProgress,
  type ServerTransferStatus,
} from '../../utils/api/authApi';
import {
  isEuServerConfigured,
  isRuServerConfigured,
  readPersistedSession,
  type ServerRegion,
} from '../../utils/api/transport';
import { openExternalUrl } from '../../utils/appUpdate';
import type { BlockedPlayerEntry } from '../../utils/moderation';
import { soundFx } from '../../utils/soundFx';
import { getStoreDisplayName, isStoreReviewConfigured } from '../../utils/storeReview';
import { telegram } from '../../utils/telegram';
import { getReduceMotionPref, setReduceMotionPref } from '../../utils/uiPrefs';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import { getUiThemeDef, normalizeUnlockedUiThemes, UI_THEMES } from '../../core/uiThemes';
import { SwipeSheet } from '../SwipeSheet';
import { UiThemePicker } from '../UiThemePicker';
import {
  SettingsRegionAccountPanel,
  type CrossServerTransferInfo,
} from './SettingsRegionAccountPanel';

export interface SettingsModalProps {
  open: boolean;
  state: GameState;
  tgActive: boolean;
  authUserId?: number | null;
  authEmail?: string | null;
  authProvider?: 'telegram' | 'google' | 'email' | null;
  playerName?: string;
  hasOnlineSession?: boolean;
  nicknameChangesLeft?: number;
  serverRegion?: ServerRegion;
  isAdmin?: boolean;
  onClose: () => void;
  onToggleSound: () => void;
  onToggleMusic?: () => void;
  onToggleHaptics?: () => void;
  onToggleLang: () => void;
  onToggleTgNotifications?: () => void;
  onToggleNotifPref?: (key: keyof NotificationPrefs) => void;
  onOpenWebAuth?: () => void;
  onSignOutWeb?: () => void;
  onSwitchServerRegion?: (region: ServerRegion) => void;
  onTransferFromPeerServer?: (
    sourceRegion: ServerRegion
  ) => Promise<{ ok: boolean; error?: string }>;
  onOpenChangeNickname?: () => void;
  blockedPlayers?: BlockedPlayerEntry[];
  onUnblockPlayer?: (playerId: string) => void;
  onOpenPrivacy?: () => void;
  onDeleteAccount?: () => Promise<{ ok: boolean; error?: string }>;
  onOpenHelp: () => void;
  onReplayTutorial?: () => void;
  onRateApp?: () => void;
  onOpenAdmin?: () => void;
  onResetLocalTest?: () => void;
  onEquipUiTheme?: (themeId: string) => void;
  onBuyUiTheme?: (themeId: string) => void;
  onOpenPremiumThemes?: () => void;
}

type SettingsMiniPanel = 'themes' | 'audio' | 'region' | 'account' | 'app' | null;

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  state,
  tgActive,
  authUserId,
  authEmail,
  authProvider,
  playerName,
  hasOnlineSession,
  nicknameChangesLeft = 1,
  serverRegion,
  isAdmin,
  onClose,
  onToggleSound,
  onToggleMusic,
  onToggleHaptics,
  onToggleLang,
  onToggleTgNotifications,
  onToggleNotifPref,
  onOpenWebAuth,
  onSignOutWeb,
  onSwitchServerRegion,
  onTransferFromPeerServer,
  onOpenChangeNickname,
  blockedPlayers = [],
  onUnblockPlayer,
  onOpenPrivacy,
  onDeleteAccount,
  onOpenHelp,
  onReplayTutorial,
  onRateApp,
  onOpenAdmin,
  onEquipUiTheme,
  onBuyUiTheme,
  onOpenPremiumThemes,
}) => {
  const [activePanel, setActivePanel] = useState<SettingsMiniPanel>(null);
  const [confirmTransfer, setConfirmTransfer] = useState(false);
  const [transferBusy, setTransferBusy] = useState(false);
  const [transferError, setTransferError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState(false);
  const [legacyEuTransferReady, setLegacyEuTransferReady] = useState(false);
  const [transferInfo, setTransferInfo] = useState<CrossServerTransferInfo | null>(null);
  const [transferLoading, setTransferLoading] = useState(false);
  const [transferCheckNonce, setTransferCheckNonce] = useState(0);
  const [confirmDeleteStep, setConfirmDeleteStep] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [sfxVolPct, setSfxVolPct] = useState(() => Math.round(soundFx.getSfxVolume() * 100));
  const [musicVolPct, setMusicVolPct] = useState(() => Math.round(soundFx.getMusicVolume() * 100));
  const [reduceMotion, setReduceMotion] = useState(() => getReduceMotionPref());
  const [showIosInstallHint, setShowIosInstallHint] = useState(false);

  const pwa = usePWAInstall();
  const ruAvailable = isRuServerConfigured();
  const euAvailable = isEuServerConfigured();
  const bothServersAvailable = ruAvailable && euAvailable;

  useEffect(() => {
    if (!open) {
      setActivePanel(null);
      setConfirmTransfer(false);
      setTransferBusy(false);
      setTransferError(null);
      setCopiedId(false);
      setLegacyEuTransferReady(false);
      setTransferInfo(null);
      setTransferLoading(false);
      setConfirmDeleteStep(false);
      setDeleteBusy(false);
      setDeleteError(null);
      setShowIosInstallHint(false);
      return;
    }
    setSfxVolPct(Math.round(soundFx.getSfxVolume() * 100));
    setMusicVolPct(Math.round(soundFx.getMusicVolume() * 100));
    setReduceMotion(getReduceMotionPref());

    if (!bothServersAvailable) {
      setLegacyEuTransferReady(false);
      setTransferInfo(null);
      setTransferLoading(false);
      return;
    }

    const currentRegion: ServerRegion = serverRegion || 'eu';
    const peerRegion: ServerRegion = currentRegion === 'eu' ? 'ru' : 'eu';
    let cancelled = false;

    if (tgActive) {
      const initData = telegram.getInitData();
      if (!initData) {
        setLegacyEuTransferReady(false);
        setTransferInfo(null);
        setTransferLoading(false);
        return;
      }
      setTransferLoading(true);
      void Promise.all([
        probeTelegramServerProgress('eu', initData),
        probeTelegramServerProgress('ru', initData),
      ])
        .then(([euProbe, ruProbe]) => {
          if (cancelled) return;
          const localProbe = currentRegion === 'eu' ? euProbe : ruProbe;
          const peerProbe = currentRegion === 'eu' ? ruProbe : euProbe;

          if (localProbe.migratedFromRegion) {
            const fromReg: ServerRegion = localProbe.migratedFromRegion === 'ru' ? 'ru' : 'eu';
            setLegacyEuTransferReady(false);
            setTransferInfo({
              canTransferNow: false,
              sourceRegion: fromReg,
              targetRegion: currentRegion,
              alreadyUsedReason: 'imported',
              usedFromRegion: fromReg,
              usedToRegion: currentRegion,
              needsPeerAuth: false,
              needsTargetSwitch: false,
              peerEmpty: false,
            });
            return;
          }
          if (localProbe.exportedToRegion) {
            const toReg: ServerRegion = localProbe.exportedToRegion === 'ru' ? 'ru' : 'eu';
            setLegacyEuTransferReady(false);
            setTransferInfo({
              canTransferNow: false,
              sourceRegion: currentRegion,
              targetRegion: toReg,
              alreadyUsedReason: 'exported',
              usedFromRegion: currentRegion,
              usedToRegion: toReg,
              needsPeerAuth: false,
              needsTargetSwitch: false,
              peerEmpty: false,
            });
            return;
          }
          if (peerProbe.migratedFromRegion || peerProbe.exportedToRegion) {
            setLegacyEuTransferReady(false);
            setTransferInfo({
              canTransferNow: false,
              sourceRegion: peerRegion,
              targetRegion: currentRegion,
              alreadyUsedReason: 'peer_used',
              needsPeerAuth: false,
              needsTargetSwitch: false,
              peerEmpty: false,
            });
            return;
          }

          if (currentRegion === 'ru' && euProbe.reachable && euProbe.hasSave && euProbe.legacyTransferEligible) {
            setLegacyEuTransferReady(true);
            setTransferInfo({
              canTransferNow: true,
              sourceRegion: 'eu',
              targetRegion: 'ru',
              alreadyUsedReason: null,
              needsPeerAuth: false,
              needsTargetSwitch: false,
              peerEmpty: false,
              sourceSummary: {
                nick: euProbe.nick,
                day: euProbe.day,
                netWorth: euProbe.netWorth,
                starsBalance: euProbe.starsBalance,
              },
            });
            return;
          }

          if (
            currentRegion === 'eu' &&
            ruProbe.reachable &&
            ruProbe.hasSave &&
            ruProbe.legacyTransferEligible &&
            !euProbe.hasSave
          ) {
            setLegacyEuTransferReady(true);
            setTransferInfo({
              canTransferNow: true,
              sourceRegion: 'ru',
              targetRegion: 'eu',
              alreadyUsedReason: null,
              needsPeerAuth: false,
              needsTargetSwitch: false,
              peerEmpty: false,
              sourceSummary: {
                nick: ruProbe.nick,
                day: ruProbe.day,
                netWorth: ruProbe.netWorth,
                starsBalance: ruProbe.starsBalance,
              },
            });
            return;
          }

          if (currentRegion === 'eu' && euProbe.reachable && euProbe.hasSave && euProbe.legacyTransferEligible) {
            setLegacyEuTransferReady(true);
            setTransferInfo({
              canTransferNow: true,
              sourceRegion: 'eu',
              targetRegion: 'ru',
              alreadyUsedReason: null,
              needsPeerAuth: false,
              needsTargetSwitch: false,
              peerEmpty: false,
              sourceSummary: {
                nick: euProbe.nick,
                day: euProbe.day,
                netWorth: euProbe.netWorth,
                starsBalance: euProbe.starsBalance,
              },
            });
            return;
          }

          setLegacyEuTransferReady(false);
          setTransferInfo(null);
        })
        .finally(() => {
          if (!cancelled) setTransferLoading(false);
        });
      return () => {
        cancelled = true;
      };
    }

    if (!hasOnlineSession) {
      setLegacyEuTransferReady(false);
      setTransferInfo(null);
      setTransferLoading(false);
      return;
    }

    const hasPeerToken = Boolean(readPersistedSession(peerRegion)?.token);
    setTransferLoading(true);
    void Promise.all([
      fetchServerTransferStatus(currentRegion),
      hasPeerToken ? fetchServerTransferStatus(peerRegion) : Promise.resolve<ServerTransferStatus | null>(null),
    ])
      .then(([localStatus, peerStatus]) => {
        if (cancelled) return;
        setLegacyEuTransferReady(false);

        if (localStatus.migratedFromRegion) {
          const fromReg: ServerRegion = localStatus.migratedFromRegion === 'ru' ? 'ru' : 'eu';
          setTransferInfo({
            canTransferNow: false,
            sourceRegion: fromReg,
            targetRegion: currentRegion,
            alreadyUsedReason: 'imported',
            usedFromRegion: fromReg,
            usedToRegion: currentRegion,
            needsPeerAuth: false,
            needsTargetSwitch: false,
            peerEmpty: false,
          });
          return;
        }
        if (localStatus.exportedToRegion) {
          const toReg: ServerRegion = localStatus.exportedToRegion === 'ru' ? 'ru' : 'eu';
          setTransferInfo({
            canTransferNow: false,
            sourceRegion: currentRegion,
            targetRegion: toReg,
            alreadyUsedReason: 'exported',
            usedFromRegion: currentRegion,
            usedToRegion: toReg,
            needsPeerAuth: false,
            needsTargetSwitch: false,
            peerEmpty: false,
          });
          return;
        }
        if (peerStatus && (peerStatus.migratedFromRegion || peerStatus.exportedToRegion)) {
          setTransferInfo({
            canTransferNow: false,
            sourceRegion: peerRegion,
            targetRegion: currentRegion,
            alreadyUsedReason: 'peer_used',
            needsPeerAuth: false,
            needsTargetSwitch: false,
            peerEmpty: false,
          });
          return;
        }

        if (peerStatus && peerStatus.reachable && !peerStatus.authExpired) {
          if (peerStatus.hasSave && peerStatus.canExport && localStatus.canImport) {
            setTransferInfo({
              canTransferNow: true,
              sourceRegion: peerRegion,
              targetRegion: currentRegion,
              alreadyUsedReason: null,
              needsPeerAuth: false,
              needsTargetSwitch: false,
              peerEmpty: false,
              sourceSummary: {
                nick: peerStatus.displayName,
                day: peerStatus.day,
                netWorth: peerStatus.netWorth,
                starsBalance: peerStatus.starsBalance,
              },
            });
            return;
          }
          if (!peerStatus.hasSave && localStatus.hasSave && localStatus.canExport) {
            setTransferInfo({
              canTransferNow: false,
              sourceRegion: currentRegion,
              targetRegion: peerRegion,
              alreadyUsedReason: null,
              needsPeerAuth: false,
              needsTargetSwitch: true,
              peerEmpty: false,
            });
            return;
          }
          setTransferInfo({
            canTransferNow: false,
            sourceRegion: peerRegion,
            targetRegion: currentRegion,
            alreadyUsedReason: null,
            needsPeerAuth: false,
            needsTargetSwitch: false,
            peerEmpty: true,
          });
          return;
        }

        if (currentRegion === 'eu' && localStatus.hasSave && localStatus.canExport) {
          setTransferInfo({
            canTransferNow: false,
            sourceRegion: 'eu',
            targetRegion: 'ru',
            alreadyUsedReason: null,
            needsPeerAuth: false,
            needsTargetSwitch: true,
            peerEmpty: false,
          });
          return;
        }

        if (localStatus.canImport) {
          setTransferInfo({
            canTransferNow: false,
            sourceRegion: peerRegion,
            targetRegion: currentRegion,
            alreadyUsedReason: null,
            needsPeerAuth: true,
            needsTargetSwitch: false,
            peerEmpty: false,
          });
          return;
        }

        setTransferInfo(null);
      })
      .finally(() => {
        if (!cancelled) setTransferLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, tgActive, bothServersAvailable, serverRegion, hasOnlineSession, transferCheckNonce]);

  if (!open) return null;

  const t = I18N[state.lang];
  const en = state.lang === 'en';
  const migratedFrom =
    typeof (state as unknown as { migratedFromRegion?: unknown }).migratedFromRegion === 'string'
      ? String((state as unknown as { migratedFromRegion?: unknown }).migratedFromRegion)
      : '';

  const showLegacyTgTransfer =
    Boolean(onTransferFromPeerServer) &&
    tgActive &&
    bothServersAvailable &&
    legacyEuTransferReady &&
    !migratedFrom;

  const providerBadge = tgActive
    ? 'Telegram'
    : !hasOnlineSession
      ? en
        ? 'Offline'
        : 'Офлайн'
      : authProvider === 'google'
        ? 'Google'
        : authProvider === 'telegram'
          ? 'Telegram'
          : 'Email';

  const handleRunLegacyTransfer = async (sourceRegionArg?: ServerRegion) => {
    if (!onTransferFromPeerServer || transferBusy) return;
    const srcRegion: ServerRegion = sourceRegionArg || transferInfo?.sourceRegion || 'eu';
    setTransferError(null);
    setTransferBusy(true);
    try {
      const res = await onTransferFromPeerServer(srcRegion);
      if (res.ok) {
        setConfirmTransfer(false);
        setLegacyEuTransferReady(false);
        setTransferCheckNonce((v) => v + 1);
      } else {
        const msg =
          res.error === 'already_migrated'
            ? en
              ? 'This account already used its 1-time transfer.'
              : 'Единоразовый перенос уже выполнен.'
            : res.error === 'source_save_empty'
              ? en
                ? 'No cloud save found on the source server.'
                : 'На исходном сервере нет сохранения для переноса.'
              : res.error === 'account_mismatch'
                ? en
                  ? 'Both servers must use the same account (matching Email or Telegram).'
                  : 'На обоих серверах должен быть один и тот же аккаунт (одинаковый Email или Telegram).'
                : res.error === 'source_auth_expired' || res.error === 'source_login_required'
                  ? en
                    ? 'Source server session expired — please connect it again.'
                    : 'Сессия на исходном сервере истекла — подключи его заново.'
                  : res.error === 'source_unavailable' || res.error === 'source_unreachable'
                    ? en
                      ? 'Source server is temporarily unreachable. Try again later.'
                      : 'Исходный сервер временно недоступен. Попробуй позже.'
                    : en
                      ? 'Transfer failed. Try again.'
                      : 'Не удалось перенести. Попробуй ещё раз.';
        setTransferError(msg);
      }
    } finally {
      setTransferBusy(false);
    }
  };

  const handleLoginPeerForTransfer = async (
    peerRegion: ServerRegion,
    identifier: string,
    password: string
  ): Promise<{ ok: boolean; error?: string }> => {
    const res = await loginPeerServerAccount(peerRegion, identifier, password);
    if (res.ok) {
      setTransferCheckNonce((v) => v + 1);
    }
    return { ok: res.ok, error: res.error };
  };

  const handleSfxSlider = (pct: number) => {
    const clamped = Math.max(0, Math.min(100, Math.round(pct)));
    setSfxVolPct(clamped);
    soundFx.setSfxVolume(clamped / 100);
  };

  const handleMusicSlider = (pct: number) => {
    const clamped = Math.max(0, Math.min(100, Math.round(pct)));
    setMusicVolPct(clamped);
    soundFx.setMusicVolume(clamped / 100);
  };

  const handleToggleReduceMotion = () => {
    const next = setReduceMotionPref(!reduceMotion);
    setReduceMotion(next);
    soundFx.play('toggle', state.soundEnabled);
  };

  const openPanel = (panel: Exclude<SettingsMiniPanel, null>) => {
    soundFx.play('nav', state.soundEnabled);
    setActivePanel(panel);
  };

  const closePanel = () => {
    soundFx.play('cancel', state.soundEnabled);
    setConfirmTransfer(false);
    setConfirmDeleteStep(false);
    setDeleteError(null);
    setTransferError(null);
    setActivePanel(null);
  };

  const audioSummary = !state.soundEnabled && state.musicEnabled === false
    ? en
      ? 'Muted'
      : 'Выкл'
    : `${state.soundEnabled ? `SFX ${sfxVolPct}%` : 'SFX —'} | ${
        state.musicEnabled !== false ? `${en ? 'Music' : 'Муз'} ${musicVolPct}%` : `${en ? 'Music' : 'Муз'} —`
      }`;

  const regionSummary = `${state.lang.toUpperCase()}${
    serverRegion
      ? ` | ${serverRegion === 'ru' ? (en ? 'CIS/Russia' : 'СНГ/Россия') : 'EU/US'}`
      : ''
  }`;

  const accountSummary =
    blockedPlayers.length > 0
      ? `${providerBadge} | ${en ? 'Blocked' : 'ЧС'} ${blockedPlayers.length}`
      : providerBadge;

  const appSummary = pwa.isInstallable || pwa.isIOS
    ? en
      ? 'Guide | Install'
      : 'Гайд | Установка'
    : en
      ? 'Guide & Legal'
      : 'Гайд и инфо';

  const activeThemeDef = getUiThemeDef(state.equippedUiThemeId);
  const ownedThemesCount = normalizeUnlockedUiThemes(state.unlockedUiThemes).length;
  const themesSummary = `${en ? activeThemeDef.enTitle : activeThemeDef.ruTitle} | ${ownedThemesCount}/${UI_THEMES.length}`;

  const panelMeta: Record<
    Exclude<SettingsMiniPanel, null>,
    { title: string; icon: React.ReactNode }
  > = {
    themes: {
      title: en ? 'App Themes' : 'Темы оформления',
      icon: <Palette className="w-4 h-4 text-fuchsia-300 shrink-0" />,
    },
    audio: {
      title: en ? 'Audio & Visuals' : 'Звук и эффекты',
      icon: <Sliders className="w-4 h-4 text-emerald-400 shrink-0" />,
    },
    region: {
      title: en ? 'Language & Server' : 'Язык и сервер',
      icon: <Globe2 className="w-4 h-4 text-sky-400 shrink-0" />,
    },
    account: {
      title: en ? 'Account & Privacy' : 'Аккаунт и доступ',
      icon: <User className="w-4 h-4 text-amber-300 shrink-0" />,
    },
    app: {
      title: en ? 'Help & App' : 'Справка и приложение',
      icon: <HelpCircle className="w-4 h-4 text-indigo-300 shrink-0" />,
    },
  };

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          if (activePanel) closePanel();
          else onClose();
        }
      }}
      className="fixed inset-0 z-[120] bg-black/80 sm:backdrop-blur-sm safe-pt flex items-end sm:items-center justify-center p-0 sm:p-3"
    >
      {/* Main Compact Settings Hub */}
      <SwipeSheet
        onClose={activePanel ? closePanel : onClose}
        className="w-full sm:max-w-[376px] max-h-[86dvh] rounded-t-3xl sm:rounded-2xl bg-[#0c101b] border border-slate-800/90 shadow-2xl flex flex-col overflow-hidden relative"
      >
        {/* Compact Header */}
        <div className="px-3.5 py-2.5 bg-[#070a12] border-b border-slate-800 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Settings className="w-4 h-4 text-amber-300 shrink-0" />
            <h2 className="font-extrabold text-sm text-white truncate">{t.settingsTitle}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={en ? 'Close settings' : 'Закрыть настройки'}
            className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3 space-y-2 overflow-y-auto custom-scroll">
          {/* Compact Identity Strip */}
          <div className="rounded-xl bg-[#070a12] border border-slate-800/90 px-3 py-2 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-extrabold text-white truncate">
                  {playerName || 'CryptoHobo'}
                </span>
                <span className="text-[10px] font-bold text-emerald-300 shrink-0">
                  | {providerBadge}
                </span>
              </div>
              {authEmail && !tgActive && (
                <div className="text-[10px] text-slate-400 truncate">{authEmail}</div>
              )}
            </div>
            {authUserId && (
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(String(authUserId)).catch(() => {});
                  soundFx.play('copy', state.soundEnabled);
                  setCopiedId(true);
                  window.setTimeout(() => setCopiedId(false), 1500);
                }}
                title={en ? 'Copy ID' : 'Скопировать ID'}
                className="px-2 py-1 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700 font-mono-num text-[10px] text-slate-300 shrink-0 transition"
              >
                {copiedId ? '✓ ID' : `ID ${authUserId}`}
              </button>
            )}
          </div>

          {/* Category Triggers that open pop-out mini-panels */}
          <div className="space-y-1.5">
            {onEquipUiTheme && onBuyUiTheme && (
              <button
                type="button"
                onClick={() => openPanel('themes')}
                className="w-full px-3 py-2.5 rounded-xl bg-[#070a12] hover:bg-slate-900 border border-slate-800 hover:border-fuchsia-500/45 flex items-center justify-between gap-2.5 transition active:scale-[0.99] text-left"
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <span className="w-8 h-8 rounded-lg bg-fuchsia-500/12 border border-fuchsia-500/30 flex items-center justify-center shrink-0">
                    <Palette className="w-4 h-4 text-fuchsia-300" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-xs font-extrabold text-white truncate">
                      {en ? 'App Themes' : 'Темы оформления'}
                    </span>
                    <span className="block text-[10.5px] text-slate-400 truncate">
                      {themesSummary}
                    </span>
                  </span>
                </span>
                <span className="flex items-center gap-1.5 shrink-0">
                  <span className="flex items-center -space-x-1">
                    {activeThemeDef.swatches.slice(0, 3).map((hex, idx) => (
                      <span
                        key={idx}
                        className="w-3 h-3 rounded-full border border-white/25"
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                  </span>
                  <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => openPanel('audio')}
              className="w-full px-3 py-2.5 rounded-xl bg-[#070a12] hover:bg-slate-900 border border-slate-800 hover:border-emerald-500/40 flex items-center justify-between gap-2.5 transition active:scale-[0.99] text-left"
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <span className="w-8 h-8 rounded-lg bg-emerald-500/12 border border-emerald-500/30 flex items-center justify-center shrink-0">
                  <Sliders className="w-4 h-4 text-emerald-400" />
                </span>
                <span className="min-w-0">
                  <span className="block text-xs font-extrabold text-white truncate">
                    {en ? 'Audio & Visuals' : 'Звук и эффекты'}
                  </span>
                  <span className="block text-[10.5px] text-slate-400 truncate">
                    {audioSummary}
                    {reduceMotion ? (en ? ' | Calm UI' : ' | Без анимаций') : ''}
                  </span>
                </span>
              </span>
              <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => openPanel('region')}
              className="w-full px-3 py-2.5 rounded-xl bg-[#070a12] hover:bg-slate-900 border border-slate-800 hover:border-sky-500/40 flex items-center justify-between gap-2.5 transition active:scale-[0.99] text-left"
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <span className="w-8 h-8 rounded-lg bg-sky-500/12 border border-sky-500/30 flex items-center justify-center shrink-0 relative">
                  <Globe2 className="w-4 h-4 text-sky-400" />
                  {(showLegacyTgTransfer || Boolean(transferInfo?.canTransferNow)) && (
                    <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-sky-400" />
                  )}
                </span>
                <span className="min-w-0">
                  <span className="block text-xs font-extrabold text-white truncate">
                    {en ? 'Language & Server' : 'Язык и сервер'}
                  </span>
                  <span className="block text-[10.5px] text-slate-400 truncate">
                    {regionSummary}
                  </span>
                </span>
              </span>
              <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => openPanel('account')}
              className="w-full px-3 py-2.5 rounded-xl bg-[#070a12] hover:bg-slate-900 border border-slate-800 hover:border-amber-400/40 flex items-center justify-between gap-2.5 transition active:scale-[0.99] text-left"
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <span className="w-8 h-8 rounded-lg bg-amber-500/12 border border-amber-500/30 flex items-center justify-center shrink-0">
                  <User className="w-4 h-4 text-amber-300" />
                </span>
                <span className="min-w-0">
                  <span className="block text-xs font-extrabold text-white truncate">
                    {en ? 'Account & Privacy' : 'Аккаунт и доступ'}
                  </span>
                  <span className="block text-[10.5px] text-slate-400 truncate">
                    {accountSummary}
                  </span>
                </span>
              </span>
              <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => openPanel('app')}
              className="w-full px-3 py-2.5 rounded-xl bg-[#070a12] hover:bg-slate-900 border border-slate-800 hover:border-indigo-400/40 flex items-center justify-between gap-2.5 transition active:scale-[0.99] text-left"
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <span className="w-8 h-8 rounded-lg bg-indigo-500/12 border border-indigo-400/30 flex items-center justify-center shrink-0">
                  <HelpCircle className="w-4 h-4 text-indigo-300" />
                </span>
                <span className="min-w-0">
                  <span className="block text-xs font-extrabold text-white truncate">
                    {en ? 'Help & App' : 'Справка и приложение'}
                  </span>
                  <span className="block text-[10.5px] text-slate-400 truncate">
                    {appSummary}
                  </span>
                </span>
              </span>
              <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
            </button>
          </div>

          {isAdmin && onOpenAdmin && (
            <button
              type="button"
              onClick={onOpenAdmin}
              className="w-full h-9 px-3 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/45 flex items-center justify-between gap-2 text-xs text-amber-200 font-bold transition"
            >
              <span className="flex items-center gap-1.5">
                <Shield className="w-3.5 h-3.5 text-amber-300" />
                <span>{en ? 'Admin Panel' : 'Админ-панель'}</span>
              </span>
              <ChevronRight className="w-4 h-4 text-amber-300" />
            </button>
          )}
        </div>
      </SwipeSheet>

      {/* Pop-Out Mini-Panel Overlay */}
      {activePanel && (
        <div
          onClick={(e) => e.target === e.currentTarget && closePanel()}
          className="fixed inset-0 z-[130] bg-black/65 flex items-center justify-center p-3"
        >
          <div
            className={`w-full ${
              activePanel === 'themes' ? 'max-w-[440px]' : 'max-w-[356px]'
            } max-h-[84dvh] rounded-2xl bg-[#0c101b] border border-slate-800/90 shadow-[0_24px_70px_rgba(0,0,0,0.8)] flex flex-col overflow-hidden animate-in`}
          >
            {/* Mini-panel Header */}
            <div className="px-3 py-2.5 bg-[#070a12] border-b border-slate-800 flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <button
                  type="button"
                  onClick={closePanel}
                  aria-label={en ? 'Back' : 'Назад'}
                  className="w-7 h-7 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center shrink-0 transition"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                </button>
                {panelMeta[activePanel].icon}
                <h3 className="font-extrabold text-xs sm:text-sm text-white truncate">
                  {panelMeta[activePanel].title}
                </h3>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label={en ? 'Close settings' : 'Закрыть настройки'}
                className="w-7 h-7 rounded-lg bg-slate-800/80 hover:bg-slate-700 text-slate-400 hover:text-white flex items-center justify-center shrink-0 transition"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="p-3 space-y-2.5 overflow-y-auto custom-scroll">
              {/* 0. APP THEMES MINI-PANEL */}
              {activePanel === 'themes' && onEquipUiTheme && onBuyUiTheme && (
                <UiThemePicker
                  state={state}
                  onEquipTheme={onEquipUiTheme}
                  onBuyCashTheme={onBuyUiTheme}
                  onOpenPremiumThemes={
                    onOpenPremiumThemes
                      ? () => {
                          setActivePanel(null);
                          onClose();
                          onOpenPremiumThemes();
                        }
                      : undefined
                  }
                />
              )}

              {/* 1. AUDIO & VISUALS MINI-PANEL */}
              {activePanel === 'audio' && (
                <>
                  {/* SFX Toggle + Volume Slider */}
                  <div className="rounded-xl bg-[#070a12] border border-slate-800/90 p-2.5 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-2 text-xs font-bold text-slate-100">
                        {state.soundEnabled ? (
                          <Volume2 className="w-4 h-4 text-emerald-400" />
                        ) : (
                          <VolumeX className="w-4 h-4 text-slate-500" />
                        )}
                        <span>{en ? 'Sound Effects' : 'Звуковые эффекты'}</span>
                      </span>
                      <button
                        type="button"
                        onClick={onToggleSound}
                        className={`px-2.5 h-7 rounded-lg text-[11px] font-extrabold border transition ${
                          state.soundEnabled
                            ? 'bg-emerald-500/15 border-emerald-400/50 text-emerald-200'
                            : 'bg-slate-900 border-slate-700 text-slate-400'
                        }`}
                      >
                        {state.soundEnabled ? (en ? 'ON' : 'ВКЛ') : en ? 'OFF' : 'ВЫКЛ'}
                      </button>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <input
                        type="range"
                        min={0}
                        max={100}
                        step={5}
                        disabled={!state.soundEnabled}
                        value={sfxVolPct}
                        aria-label={en ? 'Sound effects volume' : 'Громкость звуков'}
                        onChange={(e) => handleSfxSlider(Number(e.target.value))}
                        onPointerUp={() => {
                          if (state.soundEnabled) soundFx.play('click', true);
                        }}
                        className="flex-1 h-1.5 rounded-lg accent-emerald-400 bg-slate-800 cursor-pointer disabled:opacity-40"
                      />
                      <span className="w-9 text-right font-mono-num text-[11px] font-bold text-slate-300">
                        {sfxVolPct}%
                      </span>
                    </div>
                  </div>

                  {/* Music Toggle + Volume Slider */}
                  {onToggleMusic && (
                    <div className="rounded-xl bg-[#070a12] border border-slate-800/90 p-2.5 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-2 text-xs font-bold text-slate-100">
                          <Music
                            className={`w-4 h-4 ${
                              state.musicEnabled !== false ? 'text-sky-400' : 'text-slate-500'
                            }`}
                          />
                          <span>{en ? 'Background Music' : 'Фоновая музыка'}</span>
                        </span>
                        <button
                          type="button"
                          onClick={onToggleMusic}
                          className={`px-2.5 h-7 rounded-lg text-[11px] font-extrabold border transition ${
                            state.musicEnabled !== false
                              ? 'bg-sky-500/15 border-sky-400/50 text-sky-200'
                              : 'bg-slate-900 border-slate-700 text-slate-400'
                          }`}
                        >
                          {state.musicEnabled !== false ? (en ? 'ON' : 'ВКЛ') : en ? 'OFF' : 'ВЫКЛ'}
                        </button>
                      </div>
                      <div className="flex items-center gap-2.5">
                        <input
                          type="range"
                          min={0}
                          max={100}
                          step={5}
                          disabled={state.musicEnabled === false}
                          value={musicVolPct}
                          aria-label={en ? 'Music volume' : 'Громкость музыки'}
                          onChange={(e) => handleMusicSlider(Number(e.target.value))}
                          className="flex-1 h-1.5 rounded-lg accent-sky-400 bg-slate-800 cursor-pointer disabled:opacity-40"
                        />
                        <span className="w-9 text-right font-mono-num text-[11px] font-bold text-slate-300">
                          {musicVolPct}%
                        </span>
                      </div>
                    </div>
                  )}

                  {/* Haptics & Reduce Motion */}
                  <div className="grid grid-cols-2 gap-1.5">
                    {onToggleHaptics && (
                      <button
                        type="button"
                        onClick={onToggleHaptics}
                        className={`px-2.5 py-2.5 rounded-xl border flex flex-col items-center justify-center gap-1 text-[11px] font-bold transition active:scale-95 ${
                          state.hapticsEnabled !== false
                            ? 'bg-emerald-500/12 border-emerald-500/35 text-emerald-200'
                            : 'bg-[#070a12] border-slate-800 text-slate-400'
                        }`}
                      >
                        <Smartphone className="w-4 h-4" />
                        <span>{en ? 'Haptics' : 'Вибрация'}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={handleToggleReduceMotion}
                      className={`px-2.5 py-2.5 rounded-xl border flex flex-col items-center justify-center gap-1 text-[11px] font-bold transition active:scale-95 ${
                        onToggleHaptics ? '' : 'col-span-2'
                      } ${
                        reduceMotion
                          ? 'bg-amber-500/12 border-amber-400/45 text-amber-200'
                          : 'bg-[#070a12] border-slate-800 text-slate-300'
                      }`}
                    >
                      <Sparkles className="w-4 h-4" />
                      <span>{en ? 'Reduce Motion' : 'Меньше анимаций'}</span>
                    </button>
                  </div>
                </>
              )}

              {/* 2 & 3. LANGUAGE/SERVER & ACCOUNT MINI-PANELS */}
              {(activePanel === 'region' || activePanel === 'account') && (
                <SettingsRegionAccountPanel
                  activePanel={activePanel}
                  state={state}
                  en={en}
                  tgActive={tgActive}
                  hasOnlineSession={hasOnlineSession}
                  nicknameChangesLeft={nicknameChangesLeft}
                  serverRegion={serverRegion}
                  bothServersAvailable={bothServersAvailable}
                  showLegacyTgTransfer={showLegacyTgTransfer}
                  transferInfo={transferInfo}
                  transferLoading={transferLoading}
                  confirmTransfer={confirmTransfer}
                  transferBusy={transferBusy}
                  transferError={transferError}
                  blockedPlayers={blockedPlayers}
                  confirmDeleteStep={confirmDeleteStep}
                  deleteBusy={deleteBusy}
                  deleteError={deleteError}
                  onToggleLang={onToggleLang}
                  onSwitchServerRegion={onSwitchServerRegion}
                  onSetConfirmTransfer={setConfirmTransfer}
                  onSetTransferError={setTransferError}
                  onRunLegacyTransfer={handleRunLegacyTransfer}
                  onLoginPeerForTransfer={handleLoginPeerForTransfer}
                  onOpenChangeNickname={onOpenChangeNickname}
                  onOpenWebAuth={onOpenWebAuth}
                  onSignOutWeb={onSignOutWeb}
                  onToggleTgNotifications={onToggleTgNotifications}
                  onToggleNotifPref={onToggleNotifPref}
                  onUnblockPlayer={onUnblockPlayer}
                  onSetConfirmDeleteStep={setConfirmDeleteStep}
                  onSetDeleteBusy={setDeleteBusy}
                  onSetDeleteError={setDeleteError}
                  onDeleteAccount={onDeleteAccount}
                />
              )}

              {/* 4. HELP & APP MINI-PANEL */}
              {activePanel === 'app' && (
                <div className="space-y-1.5">
                  <button
                    type="button"
                    onClick={onOpenHelp}
                    className="w-full h-10 px-3 rounded-xl bg-[#070a12] hover:bg-slate-900 border border-slate-800 hover:border-slate-600 flex items-center justify-between gap-2 text-xs font-bold text-slate-200 transition active:scale-[0.99]"
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <HelpCircle className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                      <span className="truncate">{t.helpTitle}</span>
                    </span>
                    <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
                  </button>

                  {onReplayTutorial && (
                    <button
                      type="button"
                      onClick={onReplayTutorial}
                      className="w-full h-10 px-3 rounded-xl bg-[#070a12] hover:bg-slate-900 border border-slate-800 hover:border-amber-400/50 flex items-center justify-between gap-2 text-xs font-bold text-slate-200 transition active:scale-[0.99]"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <GraduationCap className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                        <span className="truncate">
                          {en ? 'Replay Tutorial' : 'Пройти обучение заново'}
                        </span>
                      </span>
                      <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
                    </button>
                  )}

                  {onOpenPrivacy && (
                    <button
                      type="button"
                      onClick={onOpenPrivacy}
                      className="w-full h-10 px-3 rounded-xl bg-[#070a12] hover:bg-slate-900 border border-slate-800 hover:border-emerald-400/50 flex items-center justify-between gap-2 text-xs font-bold text-slate-200 transition active:scale-[0.99]"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <FileText className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        <span className="truncate">
                          {en ? 'Privacy Policy & Terms' : 'Политика конфиденциальности'}
                        </span>
                      </span>
                      <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => void openExternalUrl('https://cryptohobo.ru/offer.html')}
                    className="w-full h-10 px-3 rounded-xl bg-[#070a12] hover:bg-slate-900 border border-slate-800 hover:border-sky-400/50 flex items-center justify-between gap-2 text-xs font-bold text-slate-200 transition active:scale-[0.99]"
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <FileText className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                      <span className="truncate">
                        {en ? 'Public Offer & Digital Goods Terms' : 'Публичная оферта (покупки)'}
                      </span>
                    </span>
                    <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
                  </button>

                  {onRateApp && isStoreReviewConfigured() && (
                    <button
                      type="button"
                      onClick={onRateApp}
                      className="w-full h-10 px-3 rounded-xl bg-[#070a12] hover:bg-slate-900 border border-slate-800 hover:border-amber-400/50 flex items-center justify-between gap-2 text-xs font-bold text-slate-200 transition active:scale-[0.99]"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <Star className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                        <span className="truncate">
                          {en
                            ? `Rate on ${getStoreDisplayName('en')}`
                            : `Оценить в ${getStoreDisplayName('ru')}`}
                        </span>
                      </span>
                      <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
                    </button>
                  )}

                  {/* Web PWA Install Action */}
                  {pwa.isInstallable && (
                    <button
                      type="button"
                      onClick={() => void pwa.install()}
                      className="w-full h-10 px-3 rounded-xl bg-emerald-500/12 hover:bg-emerald-500/22 border border-emerald-400/45 flex items-center justify-between gap-2 text-xs font-extrabold text-emerald-200 transition active:scale-[0.99]"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <Download className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                        <span className="truncate">
                          {en ? 'Install as App (PWA)' : 'Установить на экран (PWA)'}
                        </span>
                      </span>
                      <ChevronRight className="w-4 h-4 text-emerald-300 shrink-0" />
                    </button>
                  )}

                  {pwa.isIOS && (
                    <div className="rounded-xl bg-[#070a12] border border-slate-800 p-2.5 space-y-1">
                      <button
                        type="button"
                        onClick={() => setShowIosInstallHint((v) => !v)}
                        className="w-full flex items-center justify-between gap-2 text-xs font-bold text-sky-200"
                      >
                        <span className="flex items-center gap-2">
                          <Download className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                          <span>{en ? 'Add to Home Screen (iOS)' : 'Установить на iPhone'}</span>
                        </span>
                        <ChevronRight
                          className={`w-4 h-4 text-slate-500 transition-transform ${
                            showIosInstallHint ? 'rotate-90' : ''
                          }`}
                        />
                      </button>
                      {showIosInstallHint && (
                        <p className="text-[11px] text-slate-400 leading-snug pt-1">
                          {en
                            ? 'Tap Share in Safari, then choose "Add to Home Screen" for full-screen launch.'
                            : 'В Safari нажми «Поделиться» внизу экрана и выбери «На экран Домой».'}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
