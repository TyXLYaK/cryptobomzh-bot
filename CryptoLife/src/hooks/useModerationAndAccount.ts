import { useCallback } from 'react';
import type { Coin, GameState } from '../types/game';
import { createInitialCoins, createInitialState, getNetWorth } from '../utils/gameEngine';
import type { SoundKind } from '../utils/soundFx';
import { telegram } from '../utils/telegram';
import {
  discardPendingSync,
  getActiveSaveStorageKey,
  getAuthUserId,
  hasSession,
  setLocalSaveOwnerUserId,
} from '../utils/api/transport';
import { deleteMyAccount } from '../utils/api/authApi';
import { submitSupportTicket } from '../utils/api/socialApi';
import { unregisterApkPushOnSignOut } from '../utils/apkNotifications';
import { writeBlockedPlayers, type BlockedPlayerEntry } from '../utils/moderation';

export interface UseModerationAndAccountParams {
  stateRef: React.MutableRefObject<GameState>;
  coinsRef: React.MutableRefObject<Coin[]>;
  saveSeqRef: React.MutableRefObject<number>;
  sessionReady: boolean;
  resetSessionState: (clearPersisted?: boolean) => void;
  setBlockedPlayers: React.Dispatch<React.SetStateAction<BlockedPlayerEntry[]>>;
  setState: React.Dispatch<React.SetStateAction<GameState>>;
  setCoins: React.Dispatch<React.SetStateAction<Coin[]>>;
  setAuthProfileTick: React.Dispatch<React.SetStateAction<number>>;
  setSettingsOpen: (open: boolean) => void;
  setPrivacyOpen: (open: boolean) => void;
  setAuthGatePassed: (passed: boolean) => void;
  notify: (msg: string) => void;
  playSfx: (kind: SoundKind, opts?: { mult?: number }) => void;
}

export function useModerationAndAccount({
  stateRef,
  coinsRef,
  saveSeqRef,
  sessionReady,
  resetSessionState,
  setBlockedPlayers,
  setState,
  setCoins,
  setAuthProfileTick,
  setSettingsOpen,
  setPrivacyOpen,
  setAuthGatePassed,
  notify,
  playSfx,
}: UseModerationAndAccountParams) {
  const handleToggleBlockUser = useCallback(
    (player: { id: string; nick: string }) => {
      const targetId = String(player.id || '').trim();
      if (!targetId) return;
      const selfId = String(getAuthUserId() ?? telegram.getUserInfo()?.id ?? '');
      if (selfId && targetId === selfId) return;
      const cleanNick = String(player.nick || 'Player').trim().slice(0, 40) || 'Player';
      let nowBlocked = false;
      setBlockedPlayers((prev) => {
        const exists = prev.some((p) => p.id === targetId);
        const next = exists
          ? prev.filter((p) => p.id !== targetId)
          : [{ id: targetId, nick: cleanNick, blockedAtMs: Date.now() }, ...prev].slice(0, 200);
        nowBlocked = !exists;
        writeBlockedPlayers(next);
        return next;
      });
      playSfx('toggle');
      notify(
        stateRef.current.lang === 'en'
          ? nowBlocked
            ? `${cleanNick} blocked. Their messages are now hidden.`
            : `${cleanNick} unblocked.`
          : nowBlocked
            ? `${cleanNick} заблокирован — его сообщения скрыты.`
            : `${cleanNick} разблокирован.`
      );
    },
    [notify, playSfx, setBlockedPlayers, stateRef]
  );

  const handleReportPlayer = useCallback(
    async (player: {
      id: string;
      nick: string;
      messageText?: string;
      channel?: 'global' | 'clan' | 'dm';
    }) => {
      playSfx('click');
      if (!sessionReady) {
        notify(
          stateRef.current.lang === 'en'
            ? 'Sign in to an online account to send a moderation report.'
            : 'Войди в онлайн-аккаунт, чтобы отправить жалобу.'
        );
        return;
      }
      const cleanNick = String(player.nick || 'Player').trim().slice(0, 40) || 'Player';
      const cleanId = String(player.id || '').trim() || 'unknown';
      const ctxPart = player.channel ? ` | Channel: ${player.channel}` : '';
      const msgPart = player.messageText
        ? ` | Msg: "${String(player.messageText).trim().slice(0, 140)}"`
        : '';
      const message = `[UGC Report] Player: ${cleanNick} (ID ${cleanId})${ctxPart}${msgPart}`;
      const res = await submitSupportTicket({
        category: 'report',
        message,
        day: stateRef.current.day,
        balance: stateRef.current.balance,
        netWorth: getNetWorth(stateRef.current, coinsRef.current),
      });
      if (res.ok) {
        notify(
          stateRef.current.lang === 'en'
            ? 'Report sent to moderation.'
            : 'Жалоба отправлена модераторам.'
        );
      } else if (res.error === 'cooldown') {
        const wait = res.retryAfterSec ?? 60;
        notify(
          stateRef.current.lang === 'en'
            ? `Please wait ${wait}s before sending another report.`
            : `Подожди ${wait} сек. перед следующей жалобой.`
        );
      } else {
        notify(
          stateRef.current.lang === 'en'
            ? 'Could not send report. Try again later.'
            : 'Не удалось отправить жалобу. Попробуй позже.'
        );
      }
    },
    [coinsRef, notify, playSfx, sessionReady, stateRef]
  );

  const handleDeleteAccount = useCallback(async (): Promise<{
    ok: boolean;
    error?: string;
  }> => {
    discardPendingSync();
    if (hasSession()) {
      await Promise.allSettled([unregisterApkPushOnSignOut()]);
    }
    const res = await deleteMyAccount();
    if (!res.ok) return res;
    resetSessionState(true);
    try {
      localStorage.removeItem(getActiveSaveStorageKey());
      setLocalSaveOwnerUserId(null);
      sessionStorage.removeItem('cryptobomzh_skip_auth_prompt');
    } catch {
      // ignore
    }
    writeBlockedPlayers([]);
    setBlockedPlayers([]);
    const fresh = {
      ...createInitialState(),
      lang: stateRef.current.lang,
      soundEnabled: stateRef.current.soundEnabled,
      musicEnabled: stateRef.current.musicEnabled,
      hapticsEnabled: stateRef.current.hapticsEnabled,
    };
    const freshCoins = createInitialCoins();
    saveSeqRef.current = 0;
    stateRef.current = fresh;
    coinsRef.current = freshCoins;
    setState(fresh);
    setCoins(freshCoins);
    setAuthProfileTick((v) => v + 1);
    setSettingsOpen(false);
    setPrivacyOpen(false);
    if (!telegram.isActive()) {
      setAuthGatePassed(false);
    }
    playSfx('cancel');
    notify(
      stateRef.current.lang === 'en'
        ? 'Account and game data permanently deleted.'
        : 'Аккаунт и все данные игры удалены.'
    );
    return { ok: true };
  }, [
    coinsRef,
    notify,
    playSfx,
    resetSessionState,
    saveSeqRef,
    setAuthGatePassed,
    setAuthProfileTick,
    setBlockedPlayers,
    setCoins,
    setPrivacyOpen,
    setSettingsOpen,
    setState,
    stateRef,
  ]);

  return {
    handleToggleBlockUser,
    handleReportPlayer,
    handleDeleteAccount,
  };
}
