import type React from 'react';
import { useCallback, useEffect } from 'react';
import { extractIncomingTrafficSource } from '../core/attribution';
import { buildBundle, hydrateState, isSavingFrozen, loadGame, parseSave } from '../core/save';
import { CLOUD_KEY } from '../data/gameData';
import type { Coin, GameState } from '../types/game';
import {
  auth as apiAuth,
  loginWithGoogleAccessToken,
  transferProgressFromPeerServer,
} from '../utils/api/authApi';
import {
  flushPendingSync,
  getActiveSaveStorageKey,
  getAuthUserId,
  getSelectedServerRegion,
  hasPendingSync,
  hasSession,
  isEuServerConfigured,
  isRuServerConfigured,
  SERVER_REGION_KEY,
  setLocalSaveOwnerUserId,
  setSelectedServerRegion,
  type ServerRegion,
} from '../utils/api/transport';
import { extractOAuthAccessTokenFromUrl, subscribeNativeOAuthCallback } from '../utils/appUpdate';
import type { SoundKind } from '../utils/soundFx';
import { telegram } from '../utils/telegram';

export interface UseServerAuthRoutingParams {
  stateRef: React.MutableRefObject<GameState>;
  coinsRef: React.MutableRefObject<Coin[]>;
  saveSeqRef: React.MutableRefObject<number>;
  authGateBlockedRef: React.MutableRefObject<boolean>;
  needsTgServerPickerRef: React.MutableRefObject<boolean>;
  setState: React.Dispatch<React.SetStateAction<GameState>>;
  setCoins: React.Dispatch<React.SetStateAction<Coin[]>>;
  setServerRegionState: React.Dispatch<React.SetStateAction<ServerRegion>>;
  setTgServerPromptState: React.Dispatch<React.SetStateAction<'checking' | 'choose' | 'done'>>;
  setAuthProfileTick: React.Dispatch<React.SetStateAction<number>>;
  setAuthGatePassed: React.Dispatch<React.SetStateAction<boolean>>;
  setGoogleAuthBusy: React.Dispatch<React.SetStateAction<boolean>>;
  setWebAuthOpen: React.Dispatch<React.SetStateAction<boolean>>;
  social: {
    authenticateTelegramNow: (mode: 'auto' | 'login') => Promise<boolean>;
    resetSessionState: (clearPersisted?: boolean) => void;
    hydrateAfterAuth: (mode: 'login' | 'register') => Promise<unknown>;
  };
  refreshStarsWallet: () => Promise<void> | void;
  maybeShowWelcomePlaque: () => void;
  notify: (msg: string) => void;
  playSfx: (kind: SoundKind, extra?: { mult?: number }) => void;
}

export function useServerAuthRouting({
  stateRef,
  coinsRef,
  saveSeqRef,
  authGateBlockedRef,
  needsTgServerPickerRef,
  setState,
  setCoins,
  setServerRegionState,
  setTgServerPromptState,
  setAuthProfileTick,
  setAuthGatePassed,
  setGoogleAuthBusy,
  setWebAuthOpen,
  social,
  refreshStarsWallet,
  maybeShowWelcomePlaque,
  notify,
  playSfx,
}: UseServerAuthRoutingParams) {
  useEffect(() => {
    if (!needsTgServerPickerRef.current) return;
    let cancelled = false;
    void telegram.getCloudValue(SERVER_REGION_KEY).then((saved) => {
      if (cancelled) return;
      if (
        (saved === 'ru' && isRuServerConfigured()) ||
        (saved === 'eu' && isEuServerConfigured())
      ) {
        const applied = setSelectedServerRegion(saved);
        setServerRegionState(applied);
        const reloaded = loadGame(getActiveSaveStorageKey(applied));
        stateRef.current = reloaded.state;
        coinsRef.current = reloaded.coins;
        setState(reloaded.state);
        setCoins(reloaded.coins);
        setTgServerPromptState('done');
        void social.authenticateTelegramNow('auto');
      } else {
        setTgServerPromptState('choose');
      }
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSelectTelegramInitialServer = useCallback(
    async (nextRegion: ServerRegion) => {
      playSfx('nav');
      social.resetSessionState(false);
      const applied = setSelectedServerRegion(nextRegion);
      setServerRegionState(applied);
      const reloaded = loadGame(getActiveSaveStorageKey(applied));
      saveSeqRef.current = Math.max(0, Math.floor(Number(reloaded.state.saveSeq) || 0));
      stateRef.current = reloaded.state;
      coinsRef.current = reloaded.coins;
      setState(reloaded.state);
      setCoins(reloaded.coins);
      const ok = await social.authenticateTelegramNow('login');
      if (!ok) {
        throw new Error('tg_server_auth_failed');
      }
      telegram.setCloudValue(SERVER_REGION_KEY, applied);
      setTgServerPromptState('done');
      setAuthProfileTick((v) => v + 1);
      playSfx('reward');
    },
    [playSfx, social]
  );

  const handleSwitchServerRegion = useCallback(
    (nextRegion: ServerRegion) => {
      if (nextRegion === getSelectedServerRegion()) return;
      if (hasSession() && !authGateBlockedRef.current && !isSavingFrozen() && hasPendingSync()) {
        void flushPendingSync({ keepalive: true });
      }
      social.resetSessionState(false);
      const applied = setSelectedServerRegion(nextRegion);
      setServerRegionState(applied);
      if (telegram.isActive()) {
        telegram.setCloudValue(SERVER_REGION_KEY, applied);
      }
      const reloaded = loadGame(getActiveSaveStorageKey(applied));
      saveSeqRef.current = Math.max(0, Math.floor(Number(reloaded.state.saveSeq) || 0));
      stateRef.current = reloaded.state;
      coinsRef.current = reloaded.coins;
      setState(reloaded.state);
      setCoins(reloaded.coins);
      setAuthProfileTick((v) => v + 1);
      if (telegram.isActive()) {
        void social.authenticateTelegramNow('login').then((ok) => {
          if (ok) {
            setAuthProfileTick((v) => v + 1);
            notify(
              stateRef.current.lang === 'en'
                ? 'Server switched & profile synced!'
                : 'Сервер переключён, профиль загружен!'
            );
          }
        });
      } else if (hasSession()) {
        setAuthGatePassed(true);
        void social.hydrateAfterAuth('login');
      }
    },
    [notify, social]
  );

  const handleTransferFromPeerServer = useCallback(
    async (sourceRegion: ServerRegion): Promise<{ ok: boolean; error?: string }> => {
      const targetRegion: ServerRegion = sourceRegion === 'eu' ? 'ru' : 'eu';
      const initData = telegram.isActive() ? telegram.getInitData() : '';
      // If user triggers transfer while still on the source region inside Telegram, switch to target first & auth there
      if (getSelectedServerRegion() === sourceRegion) {
        if (!initData) {
          return { ok: false, error: 'source_login_required' };
        }
        const applied = setSelectedServerRegion(targetRegion);
        setServerRegionState(applied);
        telegram.setCloudValue(SERVER_REGION_KEY, applied);
        const authedOnTarget = await apiAuth(initData, telegram.getUserInfo()?.displayName);
        if (!authedOnTarget) {
          return { ok: false, error: 'transfer_failed' };
        }
      }
      const res = await transferProgressFromPeerServer(
        sourceRegion,
        initData || undefined
      );
      if (!res.ok || !res.save) {
        return { ok: false, error: res.error || 'transfer_failed' };
      }
      const parsed = parseSave(
        JSON.stringify({
          savedAtMs: Date.parse(res.save.updated_at) || Date.now(),
          state: res.save.state,
          coins: res.save.coins,
        })
      );
      if (!parsed.bundle) {
        return { ok: false, error: 'transfer_failed' };
      }
      const hydrated = hydrateState(parsed.bundle, undefined, { resetToStartScreen: false });
      const nextState: GameState = {
        ...hydrated.state,
        lang: stateRef.current.lang,
        activeTab: stateRef.current.activeTab,
        marketTradeTab: stateRef.current.marketTradeTab,
        citySubtab: stateRef.current.citySubtab,
        socialSubtab: stateRef.current.socialSubtab,
      };
      saveSeqRef.current = Math.max(0, Math.floor(Number(nextState.saveSeq) || 0));
      stateRef.current = nextState;
      coinsRef.current = hydrated.coins;
      setState(nextState);
      setCoins(hydrated.coins);
      try {
        const serialized = JSON.stringify(buildBundle(nextState, hydrated.coins));
        localStorage.setItem(getActiveSaveStorageKey(), serialized);
        const uid = getAuthUserId();
        if (uid) setLocalSaveOwnerUserId(uid);
        const regionCloudKey = getSelectedServerRegion() === 'ru' ? `${CLOUD_KEY}_ru` : CLOUD_KEY;
        telegram.saveCloud(regionCloudKey, serialized, true);
      } catch {
        // ignore storage errors
      }
      setAuthProfileTick((v) => v + 1);
      void refreshStarsWallet();
      playSfx('reward');
      const targetLabelRu = targetRegion === 'ru' ? 'СНГ/Россия' : 'Европа / США';
      const targetLabelEn = targetRegion === 'ru' ? 'CIS/Russia' : 'Europe / USA';
      notify(
        stateRef.current.lang === 'en'
          ? `Progress transferred to ${targetLabelEn} server!`
          : `Прогресс перенесён на сервер ${targetLabelRu}!`
      );
      return { ok: true };
    },
    [notify, playSfx, refreshStarsWallet]
  );

  useEffect(() => {
    if (telegram.isActive()) return;
    let cancelled = false;

    const handleGoogleAccessToken = async (accessToken: string) => {
      setGoogleAuthBusy(true);
      try {
        const startParam =
          extractIncomingTrafficSource(telegram.getStartParam()) ||
          stateRef.current.referral.referredByCode ||
          undefined;
        const res = await loginWithGoogleAccessToken(accessToken, startParam);
        if (cancelled) return;
        if (res.ok) {
          try {
            sessionStorage.removeItem('cryptobomzh_skip_auth_prompt');
          } catch {
            // ignore
          }
          await social.hydrateAfterAuth('login');
          if (cancelled) return;
          setAuthProfileTick((v) => v + 1);
          setAuthGatePassed(true);
          setWebAuthOpen(false);
          playSfx('reward');
          notify(
            stateRef.current.lang === 'en'
              ? 'Signed in with Google!'
              : 'Вход через Google выполнен!'
          );
          maybeShowWelcomePlaque();
        } else {
          notify(
            stateRef.current.lang === 'en'
              ? 'Google sign in failed. Try again.'
              : 'Не удалось войти через Google. Попробуй снова.'
          );
        }
      } finally {
        if (!cancelled) setGoogleAuthBusy(false);
      }
    };

    const urlToken = extractOAuthAccessTokenFromUrl(window.location.href);
    if (urlToken) {
      try {
        window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
      } catch {
        // ignore
      }
      void handleGoogleAccessToken(urlToken);
    }

    const unsubscribeNativeOAuth = subscribeNativeOAuthCallback((tokenFromAppUrl) => {
      void handleGoogleAccessToken(tokenFromAppUrl);
    });

    return () => {
      cancelled = true;
      unsubscribeNativeOAuth();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return {
    handleSelectTelegramInitialServer,
    handleSwitchServerRegion,
    handleTransferFromPeerServer,
  };
}
