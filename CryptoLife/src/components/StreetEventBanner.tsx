import React, { useEffect, useState } from 'react';
import { Clock, X } from 'lucide-react';
import { I18N, STREET_EVENTS, STREET_EVENT_DURATION_SEC } from '../data/gameData';
import type { Coin, GameState } from '../types/game';
import { getStreetEventScale } from '../utils/gameEngine';

const useEventCountdown = (state: GameState) => {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const active = state.activeStreetEvent;

  useEffect(() => {
    if (!active) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [active]);

  if (!active) return null;
  const def = STREET_EVENTS.find((e) => e.id === active.eventId);
  if (!def) return null;
  const secsLeft = Math.max(0, Math.ceil((active.expiresAtMs - nowMs) / 1000));
  if (secsLeft <= 0) return null;
  return { def, secsLeft };
};

interface StreetEventBadgeProps {
  state: GameState;
  onOpen: () => void;
}

/**
 * Floating, pulsing badge that never shifts page layout.
 * Sits in the bottom-left corner (above the mobile tab bar).
 */
export const StreetEventBadge: React.FC<StreetEventBadgeProps> = ({ state, onOpen }) => {
  const live = useEventCountdown(state);
  if (!live) return null;
  const t = I18N[state.lang];
  const { def, secsLeft } = live;

  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`${t.streetEventLabel} — ${state.lang === 'en' ? def.enTitle : def.ruTitle} (${t.streetEventOpen})`}
      className="fixed left-3 bottom-[4.5rem] z-40 flex items-center gap-2 pl-2 pr-3 py-2 rounded-2xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/60 text-amber-50 shadow-lg shadow-amber-950/40 backdrop-blur-sm transition active:scale-95"
    >
      <span className="relative flex w-8 h-8 items-center justify-center">
        <span className="absolute inset-0 rounded-xl bg-amber-400/40 animate-ping" />
        <span className="relative w-8 h-8 rounded-xl bg-amber-500/25 border border-amber-300/50 flex items-center justify-center text-base">
          {def.icon}
        </span>
      </span>
      <span className="flex flex-col items-start leading-tight">
        <span className="text-[10px] font-bold uppercase tracking-wide text-amber-200">
          {t.streetEventLabel}
        </span>
        <span className="text-xs font-bold font-mono-num flex items-center gap-1">
          <Clock className="w-3 h-3" />
          {secsLeft}s
        </span>
      </span>
    </button>
  );
};

interface StreetEventSheetProps {
  state: GameState;
  coins: Coin[];
  open: boolean;
  onResolve: (choiceId: 'a' | 'b') => void;
  onDismiss: () => void;
}

function getScaledEventCopy(
  eventId: string,
  scale: number,
  lang: 'ru' | 'en'
): {
  desc?: string;
  choices: Partial<Record<'a' | 'b', { label?: string; hint?: string; minCash?: number }>>;
} {
  const en = lang === 'en';
  switch (eventId) {
    case 'se_insider': {
      const stake = Math.round(40 * scale);
      const winAmt = Math.round(56 * scale);
      const payout = stake + winAmt;
      return {
        desc: en
          ? `A local OTC syndicate invites you into a fast pool for $${stake}.`
          : `Знакомый из OTC-чата зовёт зайти в быстрый пул на $${stake}.`,
        choices: {
          a: {
            label: en
              ? `Drop $${stake} (62% → $${payout})`
              : `Зайти на $${stake} (62% → $${payout})`,
            minCash: stake,
          },
        },
      };
    }
    case 'se_patrol': {
      const fine = Math.round(35 * scale);
      return {
        choices: {
          a: {
            label: en ? `Settle quietly (-$${fine}, +2 🧠)` : `Решить тихо (-$${fine}, +2 🧠)`,
            minCash: fine,
          },
        },
      };
    }
    case 'se_vip_drop': {
      const reward = Math.round(55 * scale);
      return {
        choices: {
          a: {
            label: en ? `Take gig (+$${reward}, -18 ⚡, -6 🧠)` : `Взять заказ (+$${reward}, -18 ⚡, -6 🧠)`,
          },
        },
      };
    }
    case 'se_flash_dip': {
      const cost = Math.round(50 * scale);
      return {
        desc: en
          ? `An urgent seller offers $${cost} worth of coins at a 16% OTC discount.`
          : `Срочный продавец сбрасывает монеты на $${cost} со скидкой 16% к рынку.`,
        choices: {
          a: {
            label: en ? `Buy $${cost} (+16% bonus)` : `Забрать на $${cost} (+16% монет)`,
            minCash: cost,
          },
        },
      };
    }
    case 'se_duel': {
      const stake = Math.round(30 * scale);
      const winAmt = Math.round(35 * scale);
      const total = stake + winAmt;
      return {
        desc: en
          ? `A neighborhood regular challenges you to a fair 50/50 $${stake} coin flip.`
          : `Местный завсегдатай предлагает бросок монеты на $${stake}. Всё по-честному 50/50.`,
        choices: {
          a: {
            label: en ? `Flip $${stake} (50/50 -> $${total})` : `Бросить на $${stake} (50/50 -> $${total})`,
            minCash: stake,
          },
        },
      };
    }
    case 'se_phishing': {
      const proxyCost = Math.round(18 * scale);
      const breachLoss = Math.round(35 * scale);
      return {
        choices: {
          a: {
            label: en ? `Buy eSIM proxy (-$${proxyCost}, +8 🧠)` : `Включить eSIM-прокси (-$${proxyCost}, +8 🧠)`,
            minCash: proxyCost,
          },
          b: {
            label: en ? `Risk it (30% lose $${breachLoss})` : `Рискнуть (30% потерять $${breachLoss})`,
          },
        },
      };
    }
    default:
      return { choices: {} };
  }
}

/**
 * Bottom sheet holding the street-event choices. Opening/closing it moves
 * nothing behind it — the underlying screen stays perfectly still.
 */
export const StreetEventSheet: React.FC<StreetEventSheetProps> = ({
  state,
  coins,
  open,
  onResolve,
  onDismiss,
}) => {
  const live = useEventCountdown(state);
  if (!open || !live) return null;
  const { def, secsLeft } = live;
  const pct = Math.max(0, Math.min(100, (secsLeft / STREET_EVENT_DURATION_SEC) * 100));
  const t = I18N[state.lang];
  const scale = getStreetEventScale(state, coins);
  const scaled = getScaledEventCopy(def.id, scale, state.lang);

  return (
    <div
      onClick={(e) => e.target === e.currentTarget && onDismiss()}
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div className="screen-enter w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-[#0c101b] border border-amber-500/45 flex flex-col overflow-hidden">
        <div className="flex items-start justify-between gap-2 p-3.5 pb-0">
          <div className="flex items-start gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-400/35 flex items-center justify-center text-lg shrink-0">
              {def.icon}
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-xs text-amber-300 font-semibold">
                <span>{t.streetEventLabel}</span>
                <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
                <span className="font-mono-num flex items-center gap-1">
                  <Clock className="w-3 h-3" />
                  {secsLeft}s
                </span>
              </div>
              <h3 className="text-sm font-bold text-white leading-snug mt-0.5">
                {state.lang === 'en' ? def.enTitle : def.ruTitle}
              </h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Close"
            className="w-8 h-8 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-400 hover:text-slate-200 flex items-center justify-center shrink-0 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3.5 space-y-2.5">
          <p className="text-xs text-slate-300 leading-relaxed">
            {scaled.desc ?? (state.lang === 'en' ? def.enDesc : def.ruDesc)}
          </p>

          <div className="h-1 rounded-full bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-amber-400 transition-[width] duration-200"
              style={{ width: `${pct}%` }}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pb-1">
            {def.choices.map((ch) => {
              const override = scaled.choices[ch.id];
              const reqCash = override?.minCash ?? ch.minCash;
              const lacksCash = typeof reqCash === 'number' && state.balance < reqCash;
              const lacksFocus = typeof ch.minFocus === 'number' && state.focus < ch.minFocus;
              const disabled = lacksCash || lacksFocus;
              return (
                <button
                  key={ch.id}
                  type="button"
                  disabled={disabled}
                  onClick={() => onResolve(ch.id)}
                  className={`min-h-[44px] px-3 py-2 rounded-xl border text-left transition flex flex-col justify-center ${
                    ch.id === 'a'
                      ? 'bg-amber-500/20 hover:bg-amber-500/30 border-amber-400/50 text-amber-100 disabled:opacity-40'
                      : 'bg-[#070a12] hover:bg-slate-900 border-slate-700/80 text-slate-200 disabled:opacity-40'
                  }`}
                >
                  <span className="text-xs font-bold leading-tight">
                    {override?.label ?? (state.lang === 'en' ? ch.enLabel : ch.ruLabel)}
                  </span>
                  <span className="text-[11px] text-slate-400 font-mono-num mt-0.5">
                    {disabled
                      ? lacksCash
                        ? state.lang === 'en'
                          ? `Need $${reqCash}`
                          : `Нужно $${reqCash}`
                        : state.lang === 'en'
                          ? `Need ${ch.minFocus} energy`
                          : `Нужно ${ch.minFocus} энергии`
                      : override?.hint ?? (state.lang === 'en' ? ch.enHint : ch.ruHint)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
