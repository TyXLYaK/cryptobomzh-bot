import { useCallback, useEffect, useRef, useState } from 'react';
import { getLastApiReachableAt, subscribeApiReachable } from '../utils/api/transport';

export type NetworkStatus = 'online' | 'offline' | 'reconnecting';

function readNavigatorOnline(): boolean {
  if (typeof navigator === 'undefined') return true;
  return navigator.onLine !== false;
}

/**
 * Tracks browser / Android WebView network connectivity using real server
 * reachability instead of trusting stale `navigator.onLine === false` flags.
 */
export function useNetworkStatus(onReconnected?: () => Promise<boolean | void> | boolean | void) {
  const [status, setStatus] = useState<NetworkStatus>('online');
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

  const runReconnect = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (reconnectingRef.current) return;
      reconnectingRef.current = true;
      clearSettleTimer();
      if (!opts?.silent) {
        setStatus('reconnecting');
      }

      try {
        const result = await onReconnectedRef.current?.();
        if (result === false) {
          setStatus('offline');
          return;
        }
        if (opts?.silent) {
          setStatus('online');
          return;
        }
        setStatus('reconnecting');
        settleTimerRef.current = window.setTimeout(() => {
          settleTimerRef.current = null;
          setStatus('online');
        }, 700);
      } catch {
        setStatus(readNavigatorOnline() ? 'online' : 'offline');
      } finally {
        reconnectingRef.current = false;
      }
    },
    [clearSettleTimer]
  );

  const checkNow = useCallback(async () => {
    if (checking) return;
    setChecking(true);
    try {
      await runReconnect({ silent: false });
    } finally {
      setChecking(false);
    }
  }, [checking, runReconnect]);

  useEffect(() => {
    // If WebView boots with navigator.onLine === false, verify silently against the backend
    // instead of flashing/locking an offline banner while internet actually works.
    if (!readNavigatorOnline() && Date.now() - getLastApiReachableAt() > 10_000) {
      void runReconnect({ silent: true });
    }

    const unsubReachable = subscribeApiReachable(() => {
      if (statusRef.current !== 'online') {
        clearSettleTimer();
        setStatus('online');
      }
    });

    const handleOffline = () => {
      clearSettleTimer();
      // If real API traffic succeeded very recently, verify silently before showing offline
      if (Date.now() - getLastApiReachableAt() < 8_000) {
        void runReconnect({ silent: true });
        return;
      }
      setStatus('offline');
      void runReconnect({ silent: true });
    };

    const handleOnline = () => {
      void runReconnect({ silent: false });
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState !== 'visible') return;
      if (statusRef.current === 'offline' || !readNavigatorOnline()) {
        void runReconnect({ silent: statusRef.current === 'online' });
      }
    };

    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      unsubReachable();
      clearSettleTimer();
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [clearSettleTimer, runReconnect]);

  // Auto-heal when stuck in offline while app is open (some WebViews never emit 'online')
  useEffect(() => {
    if (status !== 'offline') return;
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void runReconnect({ silent: true });
      }
    }, 12_000);
    return () => window.clearInterval(id);
  }, [status, runReconnect]);

  return {
    status,
    isOffline: status === 'offline',
    isReconnecting: status === 'reconnecting',
    checking,
    checkNow,
  };
}
