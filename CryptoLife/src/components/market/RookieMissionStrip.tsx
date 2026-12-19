import React, { useState } from 'react';
import { Check, ChevronRight, Sparkles, X } from 'lucide-react';
import type { Coin, GameState } from '../../types/game';
import { formatUsd } from '../../utils/gameEngine';

const DISMISS_KEY = 'cryptobomzh_rookie_market_strip_v1';

interface RookieMissionStripProps {
  state: GameState;
  coins: Coin[];
  activeCoin: Coin;
  onQuickPreset50: () => void;
  onOpenShopUpgrades?: () => void;
}

/**
 * Ultra-compact First-60-Seconds mission bar shown on the Exchange ONLY during
 * a new player's very first trades so they immediately feel momentum without clutter.
 */
export const RookieMissionStrip: React.FC<RookieMissionStripProps> = React.memo(
  ({ state, coins, activeCoin, onQuickPreset50, onOpenShopUpgrades }) => {
    const [dismissed, setDismissed] = useState<boolean>(() => {
      try {
        return localStorage.getItem(DISMISS_KEY) === '1';
      } catch {
        return false;
      }
    });

    if (dismissed || state.day > 3 || state.stats.tradesCount >= 5) return null;

    const en = state.lang === 'en';
    const hasHoldings = coins.some((c) => Number(state.holdings[c.id] || 0) > 0);
    const hasSoldOnce = state.tradeHistory.some((tr) => tr.side === 'sell');
    const ownedClothesCount = new Set([
      'cloth_rags',
      ...(Array.isArray(state.ownedClothingIds) ? state.ownedClothingIds : []),
      state.clothingId,
    ]).size;
    const hasAnyShopBuy =
      state.housingId !== 'home_box' ||
      state.carId !== 'car_none' ||
      ownedClothesCount > 1 ||
      Object.entries(state.upgrades || {}).some(
        ([k, v]) => Boolean(v) && !k.startsWith('ach_') && !k.startsWith('prestige_')
      );

    const step1Done = hasHoldings || state.stats.tradesCount >= 1;
    const step2Done = hasSoldOnce || state.stats.tradesCount >= 2;
    const step3Done = hasAnyShopBuy;
    const doneCount = (step1Done ? 1 : 0) + (step2Done ? 1 : 0) + (step3Done ? 1 : 0);

    if (doneCount >= 3) return null;

    const heldActiveQty = Number(state.holdings[activeCoin.id] || 0);
    const activeStep = !step1Done
      ? {
          num: 1,
          title: en
            ? `Buy your 1st ${activeCoin.id} on Spot`
            : `Купи первый ${activeCoin.id} на Споте`,
          hint: en
            ? 'Zero liquidation on Spot — tap 50% then Buy below'
            : 'На Споте нет ликвидации — жми 50% и «Купить» ниже',
          cta: en ? 'Fill 50%' : 'Подставить 50%',
          onAction: onQuickPreset50,
          badge: '1/3',
        }
      : !step2Done
        ? {
            num: 2,
            title: en
              ? 'Take profit or close your 1st trade'
              : 'Зафиксируй прибыль — продай монету',
            hint:
              heldActiveQty > 0
                ? en
                  ? 'Selling on Spot costs 0 energy — catch a green candle'
                  : 'Продажа на Споте стоит 0 энергии — лови зелёную свечу'
                : en
                  ? 'Make one more quick trade to build momentum'
                  : 'Сделай ещё 1 сделку, чтобы набить первый профит',
            cta: en ? 'Fill 50%' : '50% суммы',
            onAction: onQuickPreset50,
            badge: '2/3',
          }
        : {
            num: 3,
            title: en
              ? 'Buy your 1st outfit or upgrade ($75+)'
              : 'Купи первую вещь или апгрейд (от $75)',
            hint: en
              ? `Cash ready: ${formatUsd(state.balance, 0)} / $75 — boosts max energy & calm`
              : `На балансе ${formatUsd(state.balance, 0)} / $75 — даст бонус к энергии и статам`,
            cta: onOpenShopUpgrades ? (en ? 'Shop' : 'В магазин') : null,
            onAction: onOpenShopUpgrades,
            badge: `${formatUsd(state.balance, 0)}/$75`,
          };

    return (
      <div className="rounded-xl bg-[#0c101b] border border-emerald-500/35 px-2.5 py-2 space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <Sparkles className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span className="text-[11px] font-extrabold text-emerald-200 truncate">
              {en ? `First Minute Guide | ${doneCount}/3` : `Быстрый старт | ${doneCount}/3`}
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <div className="flex items-center gap-1" aria-hidden="true">
              {[step1Done, step2Done, step3Done].map((done, i) => (
                <span
                  key={i}
                  className={`w-4 h-4 rounded-full flex items-center justify-center text-[9px] font-black ${
                    done
                      ? 'bg-emerald-400 text-slate-950'
                      : i + 1 === activeStep.num
                        ? 'bg-emerald-500/20 border border-emerald-400/60 text-emerald-200'
                        : 'bg-slate-800 text-slate-500'
                  }`}
                >
                  {done ? <Check className="w-2.5 h-2.5 stroke-[3]" /> : i + 1}
                </span>
              ))}
            </div>
            <button
              type="button"
              onClick={() => {
                setDismissed(true);
                try {
                  localStorage.setItem(DISMISS_KEY, '1');
                } catch {
                  // ignore storage errors
                }
              }}
              aria-label={en ? 'Hide quick guide' : 'Скрыть подсказку'}
              className="w-6 h-6 rounded-md bg-slate-900/80 hover:bg-slate-800 text-slate-400 hover:text-slate-200 flex items-center justify-center transition"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="text-xs font-extrabold text-white leading-tight truncate">
              {activeStep.title}
            </div>
            <div className="text-[10.5px] text-slate-400 leading-tight truncate mt-0.5">
              {activeStep.hint}
            </div>
          </div>
          {activeStep.cta && activeStep.onAction && (
            <button
              type="button"
              onClick={activeStep.onAction}
              className="min-h-[30px] px-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 active:scale-95 text-slate-950 text-[11px] font-black inline-flex items-center gap-0.5 shrink-0 whitespace-nowrap transition"
            >
              <span>{activeStep.cta}</span>
              <ChevronRight className="w-3.5 h-3.5 shrink-0" />
            </button>
          )}
        </div>
      </div>
    );
  }
);
