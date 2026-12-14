import { useCallback, useEffect, useRef, useState } from 'react';

export type NetworkStatus = 'online' | 'offline' | 'reconnecting';

function readNavigatorOnline(): boolean {
  if (typeof navigator === 'undefined') return true;
  return navigator.onLine !== false;
}

/**
 * Tracks browser / Android WebView network connectivity and runs an automatic
 * resync callback whenever connectivity returns (including after app resume).
 */
export function useNetworkStatus(onReconnected?: () => Promise<boolean | void> | boolean | void) {
  const [status, setStatus] = useState<NetworkStatus>(() =>
    readNavigatorOnline() ? 'online' : 'offline'
  );
  const [checking, setChecking] = useState(false);

  const statusRef = useRef<NetworkStatus>(status);
  statusRef.current = status;

  const onReconnectedRef = useRef(onReconnected);
  onReconnectedRef.current = onReconnected;

  const settleTimerRef = useRef<number | null>(null);
  const reconnectingRef = useRef(false);

  const clearSettleTimer = useCallback(() => {
    if (settleTimerRef.current != null) {
      window.clearTimeout(settleTimerRef.current);
      settleTimerRef.current = null;
    }
  }, []);

  const runReconnect = useCallback(async () => {
    if (reconnectingRef.current) return;
    if (!readNavigatorOnline()) {
      clearSettleTimer();
      setStatus('offline');
      return;
    }

    reconnectingRef.current = true;
    clearSettleTimer();
    setStatus('reconnecting');

    try {
      const result = await onReconnectedRef.current?.();
      if (!readNavigatorOnline()) {
        setStatus('offline');
        return;
      }
      if (result === false) {
        // Still unreachable even though navigator reports online
        setStatus('offline');
        return;
      }
      settleTimerRef.current = window.setTimeout(() => {
        settleTimerRef.current = null;
        setStatus(readNavigatorOnline() ? 'online' : 'offline');
      }, 950);
    } catch {
      setStatus(readNavigatorOnline() ? 'online' : 'offline');
    } finally {
      reconnectingRef.current = false;
    }
  }, [clearSettleTimer]);

  const checkNow = useCallback(async () => {
    if (checking) return;
    setChecking(true);
    try {
      await runReconnect();
    } finally {
      setChecking(false);
    }
  }, [checking, runReconnect]);

  useEffect(() => {
    const handleOffline = () => {
      clearSettleTimer();
      setStatus('offline');
    };

    const handleOnline = () => {
      void runReconnect();
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState !== 'visible') return;
      if (!readNavigatorOnline()) {
        clearSettleTimer();
        setStatus('offline');
        return;
      }
      if (statusRef.current === 'offline') {
        void runReconnect();
      }
    };

    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      clearSettleTimer();
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [clearSettleTimer, runReconnect]);

  return {
    status,
    isOffline: status === 'offline',
    isReconnecting: status === 'reconnecting',
    checking,
    checkNow,
  };
}
