import React, { useEffect, useState } from 'react';
import { Car, Home, Package, Wallet, Wrench, X } from 'lucide-react';
import { getVaultBadgeCount } from '../../core/boostVault';
import { CARS, HOUSING, I18N, UPGRADES } from '../../data/gameData';
import type { BoostVaultTicketId, Coin, GameState } from '../../types/game';
import {
  formatCoinQty,
  formatUsd,
  getCareerProgress,
  getCosmeticDef,
  getGrossAssets,
  getLeagueProgress,
  getNetWorth,
  getPlayerSyndicateInfo,
  getSeasonPoints,
  getShopBonuses,
} from '../../utils/gameEngine';
import { BoostVaultPanel } from '../BoostVaultPanel';
import { useClockMs } from '../../utils/clockStore';
import { EnergyIcon, MedalHudIcon, MentalIcon } from '../HudIcons';
import { SwipeSheet } from '../SwipeSheet';

interface MobilePortfolioModalProps {
  open: boolean;
  initialTab?: 'assets' | 'vault';
  nowMs?: number;
  state: GameState;
  coins: Coin[];
  onClose: () => void;
  onUseVaultEnergy: () => void;
  onUseVaultAntistress: () => void;
  onUseVaultTicket: (ticketId: BoostVaultTicketId) => void;
}

export const MobilePortfolioModal: React.FC<MobilePortfolioModalProps> = ({
  open,
  initialTab = 'assets',
  nowMs: propNowMs,
  state,
  coins,
  onClose,
  onUseVaultEnergy,
  onUseVaultAntistress,
  onUseVaultTicket,
}) => {
  const clockNowMs = useClockMs(15_000, open && propNowMs === undefined);
  const nowMs = propNowMs ?? clockNowMs;
  const [tab, setTab] = useState<'assets' | 'vault'>(initialTab);

  useEffect(() => {
    if (open) {
      setTab(initialTab);
    }
  }, [open, initialTab]);

  if (!open) return null;
  const t = I18N[state.lang];
  const en = state.lang === 'en';
  const vaultBadgeCount = getVaultBadgeCount(state.boostVault);
  const netWorth = getNetWorth(state, coins);
  const grossAssets = getGrossAssets(state, coins);
  const sb = getShopBonuses(state);
  const career = getCareerProgress(netWorth);
  const seasonPts = getSeasonPoints(state, netWorth);
  const league = getLeagueProgress(seasonPts);
  const syndicate = getPlayerSyndicateInfo(state);
  const cosmetic = getCosmeticDef(state.equippedCosmeticId);
  const activeHome = HOUSING.find((h) => h.id === state.housingId) || HOUSING[0];
  const activeCar = CARS.find((c) => c.id === state.carId) || CARS[0];
  const ownedUpgrades = UPGRADES.filter((u) => Boolean(state.upgrades[u.id])).length;

  return (
    <div
      onClick={(e) => e.target === e.currentTarget && onClose()}
      className="fixed inset-0 z-50 bg-black/75 sm:backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <SwipeSheet
        onClose={onClose}
        className="w-full sm:max-w-md max-h-[85vh] rounded-t-3xl sm:rounded-2xl bg-[#0c101b] border border-slate-700/90 flex flex-col overflow-hidden"
      >
        <div className="px-4 py-3 bg-[#070a12] border-b border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Wallet className="w-4 h-4 text-emerald-400" />
            <span className="font-bold text-sm text-white">{t.portfolioSidebarTitle}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Portfolio 2-tab switcher: Assets / Boost Vault */}
        <div className="px-3.5 pt-3 pb-1 bg-[#0c101b]">
          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#070a12] border border-slate-800/80">
            <button
              type="button"
              onClick={() => setTab('assets')}
              className={`min-h-[36px] px-2.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition ${
                tab === 'assets'
                  ? 'bg-emerald-500/20 border border-emerald-400/45 text-emerald-200'
                  : 'border border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <Wallet className="w-3.5 h-3.5 shrink-0" />
              <span>{en ? 'Assets' : 'Активы'}</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('vault')}
              className={`min-h-[36px] px-2.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition ${
                tab === 'vault'
                  ? 'bg-amber-500/20 border border-amber-400/45 text-amber-200'
                  : 'border border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <Package className="w-3.5 h-3.5 shrink-0" />
              <span>{en ? 'Boost Vault' : 'Склад бустов'}</span>
              {vaultBadgeCount > 0 && (
                <span className="px-1.5 py-[1px] rounded-md bg-amber-400 text-slate-950 text-[10px] font-extrabold font-mono-num leading-none">
                  {vaultBadgeCount > 9 ? '9+' : vaultBadgeCount}
                </span>
              )}
            </button>
          </div>
        </div>

        <div className="p-3.5 space-y-3 overflow-y-auto custom-scroll">
          {tab === 'vault' ? (
            <BoostVaultPanel
              state={state}
              nowMs={nowMs}
              onUseEnergy={onUseVaultEnergy}
              onUseAntistress={onUseVaultAntistress}
              onUseTicket={onUseVaultTicket}
            />
          ) : (
            <>
              <div className="grid grid-cols-2 gap-2 text-xs font-mono-num">
            <div className="rounded-xl bg-[#070a12] border border-slate-800/80 p-2.5">
              <div className="text-[11px] text-slate-400">{t.netWorthLabel}</div>
              <div className="text-sm font-extrabold text-emerald-400 mt-0.5">{formatUsd(netWorth)}</div>
            </div>
            <div className="rounded-xl bg-[#070a12] border border-slate-800/80 p-2.5">
              <div className="text-[11px] text-slate-400">{t.grossAssetsLabel}</div>
              <div className="text-sm font-extrabold text-slate-100 mt-0.5">{formatUsd(grossAssets)}</div>
            </div>
          </div>

          <div className="rounded-xl bg-[#070a12] border border-slate-800/80 p-3 space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-bold text-amber-200 truncate">
                {career.current.icon} {state.lang === 'en' ? career.current.enTitle : career.current.ruTitle}
              </span>
              <span className="text-[11px] text-slate-400 font-mono-num shrink-0">
                {career.next ? `→ ${formatUsd(career.next.minNetWorth, 0)}` : state.lang === 'en' ? 'MAX' : 'МАКС'}
              </span>
            </div>
            <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-amber-400 to-emerald-400 transition-[width]"
                style={{ width: `${career.progressPct}%` }}
              />
            </div>
            <div className="flex items-center justify-between gap-2 text-[11px] pt-0.5 text-slate-400">
              <span className="truncate">
                {league.current.icon} {state.lang === 'en' ? league.current.enTitle : league.current.ruTitle}
              </span>
              <span className={`inline-flex items-center gap-1 font-mono-num font-bold shrink-0 ${cosmetic.accentTextClass}`}>
                <span>{syndicate.tag ? `[${syndicate.tag}]` : state.lang === 'en' ? 'Solo' : 'Соло'} |</span>
                <MedalHudIcon className="w-3.5 h-3.5 shrink-0" />
                <span>{state.seasonMedals.length}</span>
              </span>
            </div>
          </div>

          <div className="rounded-xl bg-[#070a12] border border-slate-800/80 px-3 py-2 space-y-1">
            {coins.some((c) => Number(state.holdings[c.id] || 0) > 0) ? (
              coins
                .filter((c) => Number(state.holdings[c.id] || 0) > 0)
                .sort(
                  (a, b) =>
                    Number(state.holdings[b.id] || 0) * b.price -
                    Number(state.holdings[a.id] || 0) * a.price
                )
                .map((c) => {
                  const qty = Number(state.holdings[c.id] || 0);
                  const usd = qty * c.price;
                  return (
                    <div
                      key={c.id}
                      className="flex items-center justify-between text-xs py-1.5 border-b border-slate-800/50 last:border-b-0"
                    >
                      <span className="text-slate-300 font-semibold">
                        {c.icon} {c.name}
                      </span>
                      <span className="font-mono-num text-right">
                        <span className="text-sky-300 font-bold">{formatCoinQty(qty, c.id)}</span>
                        <span className="text-slate-500 ml-1.5">({formatUsd(usd)})</span>
                      </span>
                    </div>
                  );
                })
            ) : (
              <div className="py-2 text-center space-y-0.5">
                <div className="text-xs font-bold text-slate-300">{t.emptyPortfolio}</div>
                <div className="text-[11px] text-slate-400">{t.emptyPortfolioHint}</div>
              </div>
            )}
          </div>

          <div className="rounded-xl bg-[#070a12] border border-slate-800/80 p-3 space-y-2 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-400 flex items-center gap-1.5">
                <Home className="w-3.5 h-3.5 text-sky-300" />
                <span>{t.housingTitle}</span>
              </span>
              <span className="font-semibold text-white truncate">
                {activeHome.icon} {state.lang === 'en' ? activeHome.enName : activeHome.ruName}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-400 flex items-center gap-1.5">
                <Car className="w-3.5 h-3.5 text-amber-300" />
                <span>{t.carsTitle}</span>
              </span>
              <span className="font-semibold text-white truncate">
                {activeCar.icon} {state.lang === 'en' ? activeCar.enName : activeCar.ruName}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-400 flex items-center gap-1.5">
                <Wrench className="w-3.5 h-3.5 text-indigo-300" />
                <span>{t.upgradesTitle}</span>
              </span>
              <span className="font-mono-num font-bold text-indigo-300">
                {ownedUpgrades}/{UPGRADES.length}
              </span>
            </div>

            {(sb.tradeEdge > 0 || sb.slipCut > 0 || sb.p2pEdge > 0 || sb.maxFocusBonus > 0 || sb.maxStressBonus > 0) && (
              <div className="pt-2 border-t border-slate-800/80 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-mono-num font-bold">
                <span className="text-slate-400 font-semibold">
                  {state.lang === 'en' ? 'Buffs:' : 'Бонусы:'}
                </span>
                {sb.tradeEdge > 0 && (
                  <span className="text-indigo-300 whitespace-nowrap">
                    -{Math.round(sb.tradeEdge * 5000) / 10}% {state.lang === 'en' ? 'fee' : 'ком.'}
                  </span>
                )}
                {sb.slipCut > 0 && (
                  <span className="text-sky-300 whitespace-nowrap">
                    -{Math.round(sb.slipCut * 100)}% {state.lang === 'en' ? 'slip' : 'спред'}
                  </span>
                )}
                {sb.p2pEdge > 0 && (
                  <span className="text-amber-300 whitespace-nowrap">
                    +{(sb.p2pEdge * 100).toFixed(1)}% P2P
                  </span>
                )}
                {sb.maxFocusBonus > 0 && (
                  <span className="inline-flex items-center gap-0.5 text-emerald-300 whitespace-nowrap">
                    <span>+{sb.maxFocusBonus}</span>
                    <EnergyIcon className="w-3.5 h-3.5 shrink-0" />
                    <span>/{state.lang === 'en' ? 'max' : 'макс'}</span>
                  </span>
                )}
                {sb.maxStressBonus > 0 && (
                  <span className="inline-flex items-center gap-0.5 text-sky-300 whitespace-nowrap">
                    <span>+{sb.maxStressBonus}</span>
                    <MentalIcon className="w-3.5 h-3.5 shrink-0" />
                    <span>/{state.lang === 'en' ? 'max' : 'макс'}</span>
                  </span>
                )}
              </div>
            )}
          </div>
            </>
          )}
        </div>
      </SwipeSheet>
    </div>
  );
};
