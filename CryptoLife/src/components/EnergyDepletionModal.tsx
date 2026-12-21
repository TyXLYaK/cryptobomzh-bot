import React from 'react';
import { AlertTriangle, Clapperboard, Package } from 'lucide-react';
import { BALANCE } from '../core/balance';
import { BOOST_VAULT_CAPS, normalizeBoostVault } from '../core/boostVault';
import { CONSUMABLES } from '../data/gameData';
import type { Coin, GameState } from '../types/game';
import {
  formatUsd,
  formatUsdUnit,
  getFuturesPnl,
  getShopBonuses,
  getStatusModifiers,
} from '../utils/gameEngine';
import { EnergyIcon, MentalIcon } from './HudIcons';

interface EnergyDepletionModalProps {
  state: GameState;
  coins: Coin[];
  secLeft: number;
  onBuyConsumable: (id: string) => void;
  onUseVaultEnergy?: () => void;
  canWatchRewardedAd?: boolean;
  adsRemaining?: number;
  adCooldownSec?: number;
  adBusy?: boolean;
  onWatchRewardedAd?: () => void;
  onDeclineClose: () => void;
}

export const EnergyDepletionModal: React.FC<EnergyDepletionModalProps> = ({
  state,
  coins,
  secLeft,
  onBuyConsumable,
  onUseVaultEnergy,
  canWatchRewardedAd = false,
  adsRemaining = 0,
  adCooldownSec = 0,
  adBusy = false,
  onWatchRewardedAd,
  onDeclineClose,
}) => {
  const pos = state.futuresPos;
  if (!pos || secLeft <= 0) return null;

  const isEn = state.lang === 'en';
  const coin = coins.find((c) => c.id === pos.coinId) || coins[0];
  const pnl = getFuturesPnl(pos, coins);
  const roePct = pos.margin > 0 ? (pnl / pos.margin) * 100 : 0;
  const sb = getShopBonuses(state);
  const m = getStatusModifiers(state);
  const pct = Math.max(0, Math.min(100, (secLeft / BALANCE.passive.futuresZeroWarningSec) * 100));
  const shopItems = CONSUMABLES.filter((c) => c.focusGain > 0);

  const vault = normalizeBoostVault(state.boostVault);
  const vaultCapLeft = Math.max(0, BOOST_VAULT_CAPS.dailyEnergyLimit - vault.dailyEnergyUsed);
  const vaultStep = Math.min(BOOST_VAULT_CAPS.energyUseStep, vault.energyPool, vaultCapLeft);
  const canUseVault = Boolean(onUseVaultEnergy && vault.energyPool > 0 && vaultStep > 0);
  const showRewardedAdRescue = Boolean(onWatchRewardedAd && canWatchRewardedAd && adsRemaining > 0);
  const adReadyNow = showRewardedAdRescue && adCooldownSec <= 0 && !adBusy;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/85 sm:backdrop-blur-sm flex items-center justify-center p-3">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="energy-warning-title"
        className="w-full max-w-md rounded-2xl bg-[#0c101b] border border-rose-500/45 shadow-2xl p-4 space-y-3"
      >
        {/* Header + Countdown */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-rose-500/15 border border-rose-500/35 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5 text-rose-400" />
            </div>
            <div className="min-w-0">
              <h3 id="energy-warning-title" className="text-sm font-extrabold text-white leading-tight">
                {isEn ? 'Energy Hit Zero' : 'Энергия закончилась'}
              </h3>
              <p className="text-[11px] text-slate-400 leading-snug mt-0.5">
                {isEn
                  ? 'Restore energy right now or your active futures position closes at market.'
                  : 'Восстанови энергию сейчас, иначе открытый фьючерс закроется по рынку.'}
              </p>
            </div>
          </div>

          <div className="min-w-[48px] px-2.5 py-1.5 rounded-xl bg-[#070a12] border border-rose-500/45 text-rose-300 font-mono-num font-extrabold text-sm text-center shrink-0 whitespace-nowrap">
            {secLeft}{isEn ? 's' : 'с'}
          </div>
        </div>

        {/* Countdown Progress Bar */}
        <div className="h-1.5 rounded-full bg-[#070a12] border border-slate-800/80 overflow-hidden">
          <div
            className="h-full rounded-full bg-gradient-to-r from-rose-500 to-amber-400 transition-[width] duration-300"
            style={{ width: `${pct}%` }}
          />
        </div>

        {/* Active Futures Snapshot */}
        <div className="rounded-xl bg-[#070a12] border border-slate-800/90 px-3 py-2.5 flex items-center justify-between gap-2 text-xs">
          <div className="min-w-0">
            <div className="font-bold text-slate-100 truncate">
              {coin.icon} {pos.coinId} |{' '}
              <span className={pos.side === 'long' ? 'text-emerald-400' : 'text-rose-400'}>
                {pos.side === 'long' ? 'LONG' : 'SHORT'}
              </span>{' '}
              x{pos.leverage}
            </div>
            <div className="text-[11px] text-slate-400 font-mono-num">
              {isEn ? 'Margin' : 'Маржа'} {formatUsd(pos.margin, 0)}<span className="mx-1 text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>{formatUsdUnit(coin.price)}
            </div>
          </div>
          <div className="text-right font-mono-num shrink-0">
            <div className={`text-xs font-extrabold ${pnl >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
              {pnl >= 0 ? '+' : ''}
              {formatUsd(pnl)}
            </div>
            <div className={`text-[10px] ${roePct >= 0 ? 'text-emerald-300/90' : 'text-rose-300/90'}`}>
              {roePct >= 0 ? '+' : ''}
              {roePct.toFixed(1)}%
            </div>
          </div>
        </div>

        {/* Boost Vault Instant Rescue (Available even with $0 cash) */}
        {vault.energyPool > 0 && (
          <div
            className={`rounded-xl bg-[#070a12] border px-3 py-2.5 flex items-center justify-between gap-2.5 ${
              canUseVault ? 'border-emerald-500/45' : 'border-slate-800/90'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-emerald-500/15 border border-emerald-400/35 text-emerald-300 flex items-center justify-center shrink-0">
                <Package className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-100 truncate flex items-center gap-1">
                  <span>{isEn ? 'Boost Vault' : 'Склад бустов'}</span>
                  <span className="font-mono-num text-emerald-300 inline-flex items-center gap-0.5">
                    ({vault.energyPool}
                    <EnergyIcon className="w-3 h-3 shrink-0" />)
                  </span>
                </div>
                <div className="text-[10px] text-slate-400 font-mono-num truncate">
                  {vaultCapLeft > 0
                    ? isEn
                      ? `Free today: ${vaultCapLeft} energy left`
                      : `Бесплатно | лимит сегодня ${vaultCapLeft}`
                    : isEn
                      ? 'Daily vault limit reached'
                      : 'Дневной лимит склада исчерпан'}
                </div>
              </div>
            </div>

            <button
              type="button"
              disabled={!canUseVault}
              onClick={() => onUseVaultEnergy?.()}
              className="min-h-[44px] px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-800 disabled:text-slate-500 border border-emerald-400/60 disabled:border-slate-700 text-white text-xs font-extrabold font-mono-num whitespace-nowrap shrink-0 transition active:scale-95 inline-flex items-center gap-1"
            >
              <span>+{vaultStep > 0 ? vaultStep : BOOST_VAULT_CAPS.energyUseStep}</span>
              <EnergyIcon className="w-3.5 h-3.5 shrink-0" />
            </button>
          </div>
        )}

        {/* Free Rewarded Video Instant Rescue */}
        {showRewardedAdRescue && (
          <div
            className={`rounded-xl bg-[#070a12] border px-3 py-2.5 flex items-center justify-between gap-2.5 ${
              adReadyNow ? 'border-amber-400/50' : 'border-slate-800/90'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-amber-500/15 border border-amber-400/35 text-amber-300 flex items-center justify-center shrink-0">
                <Clapperboard className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-100 truncate">
                  {isEn ? 'Free Video Rescue' : 'Бесплатно за видео'}
                </div>
                <div className="text-[10px] font-mono-num text-amber-200/90 flex items-center gap-1.5 flex-wrap">
                  <span>+3 ⭐</span>
                  <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
                  <span className="inline-flex items-center gap-0.5 text-emerald-300 font-bold">
                    +10
                    <EnergyIcon className="w-3 h-3 shrink-0" />
                  </span>
                  <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
                  <span className="inline-flex items-center gap-0.5 text-sky-300 font-bold">
                    +10
                    <MentalIcon className="w-3 h-3 shrink-0" />
                  </span>
                </div>
              </div>
            </div>

            <button
              type="button"
              disabled={!adReadyNow}
              onClick={() => onWatchRewardedAd?.()}
              className="min-h-[44px] px-3 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:bg-slate-800 disabled:text-slate-400 text-slate-950 text-xs font-black font-mono-num whitespace-nowrap shrink-0 transition active:scale-95"
            >
              {adBusy
                ? isEn
                  ? 'Watching...'
                  : 'Идёт...'
                : adCooldownSec > 0
                  ? `${adCooldownSec}${isEn ? 's' : 'с'}`
                  : isEn
                    ? 'Watch'
                    : 'Смотреть'}
            </button>
          </div>
        )}

        {/* Quick Shop Energy Consumables */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px] text-slate-400 px-0.5">
            <span>{isEn ? 'Quick Shop Restore' : 'Пополнить из магазина'}</span>
            <span className="font-mono-num text-emerald-300 font-bold">
              {isEn ? 'Cash:' : 'Кэш:'} {formatUsd(state.balance)}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
            {shopItems.map((item) => {
              const canAfford = state.balance >= item.price;
              const actualFocus = Math.max(
                1,
                Math.round((item.focusGain + sb.foodFocusBonus) * m.recoveryMult)
              );
              const actualStress =
                item.stressGain < 0
                  ? Math.min(-1, Math.round((item.stressGain - sb.foodStressRelief) * m.recoveryMult))
                  : Math.max(0, Number((item.stressGain * sb.stressMult * m.stressGainMult).toFixed(1)));
              const calmDelta = -actualStress;
              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={!canAfford}
                  onClick={() => onBuyConsumable(item.id)}
                  className="min-h-[48px] text-left rounded-xl bg-[#070a12] hover:bg-slate-900 border border-slate-800/90 hover:border-emerald-400/45 disabled:opacity-45 disabled:hover:bg-[#070a12] px-2.5 py-2 transition active:scale-95 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-100 truncate">
                      {item.icon} {isEn ? item.enName : item.ruName}
                    </div>
                    <div className="text-[10px] font-mono-num text-slate-400 whitespace-nowrap flex items-center gap-1.5 mt-0.5">
                      <span className="text-emerald-300 font-bold inline-flex items-center gap-0.5">
                        <span>+{actualFocus}</span>
                        <EnergyIcon className="w-3 h-3 shrink-0" />
                      </span>
                      <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
                      <span className={`font-bold inline-flex items-center gap-0.5 ${calmDelta >= 0 ? 'text-sky-300' : 'text-rose-400'}`}>
                        <span>{calmDelta > 0 ? `+${calmDelta}` : calmDelta}</span>
                        <MentalIcon className="w-3 h-3 shrink-0" />
                      </span>
                    </div>
                  </div>
                  <span className="px-2 py-1 rounded-lg bg-emerald-500/15 border border-emerald-400/35 text-emerald-200 text-[11px] font-extrabold font-mono-num shrink-0 flex items-center gap-1 whitespace-nowrap">
                    <EnergyIcon className="w-3 h-3 shrink-0" />
                    <span>${item.price}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Decline & Close Position */}
        <button
          type="button"
          onClick={onDeclineClose}
          className="w-full min-h-[44px] py-2.5 px-3 rounded-xl bg-rose-500/12 hover:bg-rose-500/20 border border-rose-500/40 text-rose-200 text-xs font-bold transition active:scale-[0.99]"
        >
          {isEn
            ? `Decline & close position at market (${secLeft}s)`
            : `Отказаться и закрыть по рынку (${secLeft}с)`}
        </button>
      </div>
    </div>
  );
};
