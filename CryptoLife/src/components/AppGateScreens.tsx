import React, { Suspense } from 'react';
import { extractIncomingTrafficSource } from '../core/attribution';
import type { GameState } from '../types/game';
import type { ServerRegion } from '../utils/api/transport';
import { LazyErrorBoundary, lazyRetry } from '../utils/lazyRetry';
import type { SoundKind } from '../utils/soundFx';
import { telegram } from '../utils/telegram';
import type { ToastItem } from './AppFeedbackOverlays';
import { LoadingScreen } from './LoadingScreen';

const WebAuthModal = lazyRetry(() =>
  import('./WebAuthModal').then((m) => ({ default: m.WebAuthModal }))
);
const PrivacyPolicyModal = lazyRetry(() =>
  import('./modals/PrivacyPolicyModal').then((m) => ({ default: m.PrivacyPolicyModal }))
);
const TelegramServerSelectScreen = lazyRetry(() =>
  import('./TelegramServerSelectScreen').then((m) => ({ default: m.TelegramServerSelectScreen }))
);

const GateToastList: React.FC<{ toasts: ToastItem[]; onDismiss: (id: number) => void }> = ({
  toasts,
  onDismiss,
}) =>
  toasts.length > 0 ? (
    <div className="fixed top-3 left-1/2 -translate-x-1/2 z-[150] flex flex-col items-center gap-1.5 max-w-[92vw] pointer-events-none">
      {toasts.map((item) => (
        <div
          key={item.id}
          onClick={() => onDismiss(item.id)}
          className={`pointer-events-auto toast-enter cursor-pointer px-3.5 py-2 rounded-xl text-xs font-bold text-white shadow-2xl sm:backdrop-blur-md text-center border flex items-center gap-2 ${
            item.tone === 'rose'
              ? 'bg-rose-950/95 border-rose-400/55 text-rose-100'
              : item.tone === 'amber'
                ? 'bg-amber-950/95 border-amber-400/55 text-amber-100'
                : item.tone === 'emerald'
                  ? 'bg-emerald-950/95 border-emerald-400/55 text-emerald-50'
                  : 'bg-slate-900/95 border-sky-400/45 text-white'
          }`}
        >
          <span>{item.text}</span>
          {item.actionLabel && item.onAction && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                item.onAction?.();
                onDismiss(item.id);
              }}
              className="shrink-0 px-2.5 py-1 rounded-lg bg-white/15 hover:bg-white/25 border border-white/25 text-white text-[11px] font-extrabold whitespace-nowrap transition active:scale-95"
            >
              {item.actionLabel}
            </button>
          )}
        </div>
      ))}
    </div>
  ) : null;

export interface TelegramServerGateViewProps {
  tgServerPromptState: 'checking' | 'choose' | 'done';
  bootProgressPct: number;
  loadingSplashNode: React.ReactNode;
  toasts: ToastItem[];
  state: GameState;
  onDismissToast: (id: number) => void;
  onToggleLang: () => void;
  onSelectRegion: (region: ServerRegion) => Promise<void>;
}

export const TelegramServerGateView: React.FC<TelegramServerGateViewProps> = ({
  tgServerPromptState,
  bootProgressPct,
  loadingSplashNode,
  toasts,
  state,
  onDismissToast,
  onToggleLang,
  onSelectRegion,
}) => {
  if (tgServerPromptState === 'checking') {
    return (
      <LoadingScreen
        lang={state.lang}
        progressPct={bootProgressPct}
        statusText={state.lang === 'en' ? 'Connecting to Telegram...' : 'Подключаем Telegram...'}
      />
    );
  }
  return (
    <>
      {loadingSplashNode}
      <GateToastList toasts={toasts} onDismiss={onDismissToast} />
      <LazyErrorBoundary lang={state.lang}>
        <Suspense fallback={null}>
          <TelegramServerSelectScreen
            lang={state.lang}
            initData={telegram.getInitData()}
            onToggleLang={onToggleLang}
            onSelectRegion={onSelectRegion}
          />
        </Suspense>
      </LazyErrorBoundary>
    </>
  );
};

export interface StartupAuthGateViewProps {
  loadingSplashNode: React.ReactNode;
  toasts: ToastItem[];
  state: GameState;
  stateRef: React.MutableRefObject<GameState>;
  webAuthMode: 'login' | 'register';
  serverRegion: ServerRegion;
  googleAuthBusy: boolean;
  hydratingAuth: boolean;
  privacyOpen: boolean;
  storeChannel: ReturnType<typeof import('../utils/ads').getStoreChannel>;
  onDismissToast: (id: number) => void;
  onChangeServerRegion: (region: ServerRegion) => void;
  onToggleLang: () => void;
  onOpenPrivacy: () => void;
  onClosePrivacy: () => void;
  hydrateAfterAuth: (mode: 'login' | 'register') => Promise<{ loadedRemote?: boolean; day?: number }>;
  setAuthProfileTick: React.Dispatch<React.SetStateAction<number>>;
  setAuthGatePassed: React.Dispatch<React.SetStateAction<boolean>>;
  maybeShowWelcomePlaque: () => void;
  notify: (msg: string) => void;
  playSfx: (kind: SoundKind, extra?: { mult?: number }) => void;
}

export const StartupAuthGateView: React.FC<StartupAuthGateViewProps> = ({
  loadingSplashNode,
  toasts,
  state,
  stateRef,
  webAuthMode,
  serverRegion,
  googleAuthBusy,
  hydratingAuth,
  privacyOpen,
  storeChannel,
  onDismissToast,
  onChangeServerRegion,
  onToggleLang,
  onOpenPrivacy,
  onClosePrivacy,
  hydrateAfterAuth,
  setAuthProfileTick,
  setAuthGatePassed,
  maybeShowWelcomePlaque,
  notify,
  playSfx,
}) => (
  <>
    {loadingSplashNode}
    <GateToastList toasts={toasts} onDismiss={onDismissToast} />
    <LazyErrorBoundary lang={state.lang}>
      <Suspense fallback={null}>
        <WebAuthModal
          open
          variant="screen"
          lang={state.lang}
          defaultMode={webAuthMode}
          serverRegion={serverRegion}
          onChangeServerRegion={onChangeServerRegion}
          externalBusyMessage={
            googleAuthBusy
              ? state.lang === 'en'
                ? 'Completing Google sign-in...'
                : 'Завершаем вход через Google...'
              : hydratingAuth
                ? state.lang === 'en'
                  ? 'Loading your cloud profile...'
                  : 'Загружаем твой профиль из облака...'
                : null
          }
          startParam={
            extractIncomingTrafficSource(telegram.getStartParam()) ||
            state.referral.referredByCode ||
            undefined
          }
          onToggleLang={onToggleLang}
          onOpenPrivacy={onOpenPrivacy}
          onSuccess={async (mode) => {
            try {
              sessionStorage.removeItem('cryptobomzh_skip_auth_prompt');
            } catch {
              // ignore
            }
            const hydrated = await hydrateAfterAuth(mode);
            setAuthProfileTick((v) => v + 1);
            setAuthGatePassed(true);
            playSfx('reward');
            if (hydrated.loadedRemote && hydrated.day && hydrated.day > 1) {
              notify(
                stateRef.current.lang === 'en'
                  ? `Cloud profile loaded (Day ${hydrated.day})`
                  : `Профиль загружен из облака (День ${hydrated.day})`
              );
            }
            maybeShowWelcomePlaque();
          }}
          onClose={() => {
            try {
              sessionStorage.setItem('cryptobomzh_skip_auth_prompt', '1');
            } catch {
              // ignore
            }
            setAuthGatePassed(true);
            maybeShowWelcomePlaque();
          }}
        />
        {privacyOpen && (
          <PrivacyPolicyModal
            open={privacyOpen}
            lang={state.lang}
            storeChannel={storeChannel}
            onClose={onClosePrivacy}
          />
        )}
      </Suspense>
    </LazyErrorBoundary>
  </>
);
