import React from 'react';
import { BOOST_VAULT_CAPS, normalizeBoostVault } from '../core/boostVault';
import type { GameState } from '../types/game';

export interface ToastItem {
  id: number;
  text: string;
  tone: 'emerald' | 'rose' | 'amber' | 'sky';
  actionLabel?: string;
  onAction?: () => void;
}

export interface FloaterItem {
  id: number;
  text: string;
  tone: 'emerald' | 'rose' | 'amber' | 'sky';
  xPct: number;
}

const CELEBRATION_SPARKS: Array<{ x: string; y: string; rot: string; color: string }> = [
  { x: '-78px', y: '-54px', rot: '-140deg', color: 'bg-amber-300' },
  { x: '-46px', y: '-74px', rot: '110deg', color: 'bg-emerald-400' },
  { x: '-16px', y: '-84px', rot: '-90deg', color: 'bg-yellow-200' },
  { x: '18px', y: '-82px', rot: '130deg', color: 'bg-sky-300' },
  { x: '50px', y: '-70px', rot: '-120deg', color: 'bg-emerald-300' },
  { x: '82px', y: '-50px', rot: '150deg', color: 'bg-amber-400' },
  { x: '-62px', y: '-18px', rot: '95deg', color: 'bg-fuchsia-300' },
  { x: '66px', y: '-20px', rot: '-115deg', color: 'bg-cyan-300' },
  { x: '-28px', y: '-34px', rot: '165deg', color: 'bg-amber-200' },
  { x: '30px', y: '-32px', rot: '-155deg', color: 'bg-emerald-400' },
];

export interface AppFeedbackOverlaysProps {
  state: GameState;
  toasts: ToastItem[];
  celebrationBursts: number[];
  stressBannerVisible: boolean;
  stressShakeSeq: number;
  floaters: FloaterItem[];
  onDismissToast: (id: number) => void;
  onDismissStressBanner: () => void;
  onUseVaultAntistress: () => void;
  onSleep: () => void;
  onOpenConsumablesShop: () => void;
}

export const AppFeedbackOverlays: React.FC<AppFeedbackOverlaysProps> = ({
  state,
  toasts,
  celebrationBursts,
  stressBannerVisible,
  stressShakeSeq,
  floaters,
  onDismissToast,
  onDismissStressBanner,
  onUseVaultAntistress,
  onSleep,
  onOpenConsumablesShop,
}) => (
  <>
    {toasts.length > 0 && (
      <div
        style={{ top: 'calc(env(safe-area-inset-top, 0px) + 0.75rem)' }}
        className="fixed left-1/2 -translate-x-1/2 z-[110] flex flex-col items-center gap-1.5 max-w-[92vw] pointer-events-none"
      >
        {toasts.map((item) => (
          <div
            key={item.id}
            onClick={() => onDismissToast(item.id)}
            className={`pointer-events-auto toast-enter cursor-pointer px-3.5 py-2 rounded-xl text-xs font-bold shadow-2xl sm:backdrop-blur-md text-center border transition flex items-center gap-2 ${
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
                  onDismissToast(item.id);
                }}
                className="shrink-0 px-2.5 py-1 rounded-lg bg-white/15 hover:bg-white/25 border border-white/25 text-white text-[11px] font-extrabold whitespace-nowrap transition active:scale-95"
              >
                {item.actionLabel}
              </button>
            )}
          </div>
        ))}
      </div>
    )}

    {celebrationBursts.length > 0 && (
      <div className="fixed top-24 left-1/2 -translate-x-1/2 z-[112] pointer-events-none">
        {celebrationBursts.map((burstId) => (
          <div key={burstId} className="relative">
            {CELEBRATION_SPARKS.map((sp, idx) => (
              <span
                key={idx}
                style={
                  {
                    '--spark-x': sp.x,
                    '--spark-y': sp.y,
                    '--spark-rot': sp.rot,
                  } as React.CSSProperties
                }
                className={`celebration-spark absolute left-0 top-0 w-2 h-2 rounded-[3px] shadow-sm ${sp.color}`}
              />
            ))}
          </div>
        ))}
      </div>
    )}

    {stressBannerVisible && (() => {
      const vault = normalizeBoostVault(state.boostVault);
      const vaultStressCapLeft = Math.max(0, BOOST_VAULT_CAPS.dailyStressLimit - vault.dailyStressUsed);
      const vaultStressStep = Math.min(
        BOOST_VAULT_CAPS.antistressUseStep,
        vault.antistressPool,
        vaultStressCapLeft
      );
      const canSleepCheap = !state.sleptToday && !state.activeSideJob && state.balance < 15;
      const btnLabel =
        vaultStressStep > 0
          ? state.lang === 'en'
            ? `🧠 +${vaultStressStep} Vault`
            : `🧠 +${vaultStressStep} Склад`
          : canSleepCheap
            ? state.lang === 'en'
              ? '😴 Sleep'
              : '😴 Поспать'
            : state.lang === 'en'
              ? '🍵 Recover'
              : '🍵 Восстановиться';
      return (
        <div className="fixed top-14 left-1/2 -translate-x-1/2 z-[115] pointer-events-auto max-w-[94vw] w-max">
          <div
            key={stressShakeSeq}
            className="stress-fade-banner px-3.5 py-2 rounded-xl bg-rose-950/95 border border-rose-400/70 text-xs sm:text-sm font-extrabold text-rose-100 shadow-2xl sm:backdrop-blur-md flex items-center gap-2.5"
          >
            <span className="shrink-0">🫨</span>
            <span className="truncate">
              {state.lang === 'en'
                ? 'Hands shaking | calm reserve at 0'
                : 'Руки трясутся | спокойствие на нуле'}
            </span>
            <button
              type="button"
              onClick={() => {
                onDismissStressBanner();
                if (vaultStressStep > 0) {
                  onUseVaultAntistress();
                } else if (canSleepCheap) {
                  onSleep();
                } else {
                  onOpenConsumablesShop();
                }
              }}
              className="shrink-0 px-2.5 py-1 rounded-lg bg-white/15 hover:bg-white/25 border border-white/25 text-white text-[11px] font-extrabold whitespace-nowrap transition active:scale-95"
            >
              {btnLabel}
            </button>
          </div>
        </div>
      );
    })()}

    <div className="fixed top-20 inset-x-0 z-[105] pointer-events-none">
      {floaters.map((f) => (
        <div
          key={f.id}
          style={{ left: `${f.xPct}%` }}
          className={`absolute top-0 float-delta font-mono-num text-sm font-extrabold drop-shadow-[0_2px_8px_rgba(0,0,0,0.85)] whitespace-nowrap ${
            f.tone === 'emerald'
              ? 'text-emerald-300'
              : f.tone === 'rose'
                ? 'text-rose-400'
                : f.tone === 'amber'
                  ? 'text-amber-300'
                  : 'text-sky-300'
          }`}
        >
          {f.text}
        </div>
      ))}
    </div>
  </>
);
