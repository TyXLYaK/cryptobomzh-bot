import React, { useState } from 'react';
import { MessageSquare, Wallet, Home, Car, Wrench, ChevronDown } from 'lucide-react';
import { CARS, HOUSING, I18N, UPGRADES } from '../data/gameData';
import type { Coin, GameState } from '../types/game';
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
} from '../utils/gameEngine';

interface PortfolioSidebarProps {
  state: GameState;
  coins: Coin[];
  unreadDmCount?: number;
  onOpenChat: () => void;
}

export const PortfolioSidebar: React.FC<PortfolioSidebarProps> = ({
  state,
  coins,
  unreadDmCount = 0,
  onOpenChat,
}) => {
  const t = I18N[state.lang];
  const [showAssets, setShowAssets] = useState(false);
  const hasHoldings = coins.some((c) => Number(state.holdings[c.id] || 0) > 0);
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
    <aside className="hidden lg:flex flex-col gap-3 sticky top-3">
      <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3.5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="font-bold text-sm text-white flex items-center gap-2">
            <Wallet className="w-4 h-4 text-emerald-400" />
            <span>{t.portfolioSidebarTitle}</span>
          </div>
          <span className="text-xs font-bold text-emerald-400 font-mono-num">
            {formatUsd(netWorth)}
          </span>
        </div>

        <div className="rounded-xl bg-[#070a12] border border-slate-800/80 p-2.5 space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-bold text-amber-200 truncate">
              {career.current.icon} {state.lang === 'en' ? career.current.enTitle : career.current.ruTitle}
            </span>
            <span className="text-[11px] text-slate-400 font-mono-num shrink-0">
              {career.next ? `→ ${formatUsd(career.next.minNetWorth, 0)}` : 'MAX'}
            </span>
          </div>
          <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-amber-400 to-emerald-400 transition-all"
              style={{ width: `${career.progressPct}%` }}
            />
          </div>
          <div className="flex items-center justify-between gap-2 text-[11px] pt-0.5 text-slate-400">
            <span className="truncate">
              {league.current.icon} {state.lang === 'en' ? league.current.enTitle : league.current.ruTitle}
            </span>
            <span className={`font-mono-num font-bold shrink-0 ${cosmetic.accentTextClass}`}>
              {syndicate.tag ? `[${syndicate.tag}]` : state.lang === 'en' ? 'Solo' : 'Соло'} · 🎖️{state.seasonMedals.length}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 text-xs font-mono-num">
          <div className="rounded-xl bg-[#070a12] border border-slate-800/80 p-2.5">
            <div className="text-[11px] text-slate-400">{t.netWorthLabel}</div>
            <div className="font-bold text-emerald-400 mt-0.5">{formatUsd(netWorth)}</div>
          </div>
          <div className="rounded-xl bg-[#070a12] border border-slate-800/80 p-2.5">
            <div className="text-[11px] text-slate-400">{t.grossAssetsLabel}</div>
            <div className="font-bold text-slate-100 mt-0.5">{formatUsd(grossAssets)}</div>
          </div>
        </div>

        <div className="space-y-1.5 pt-1 border-t border-slate-800/80 max-h-56 overflow-y-auto custom-scroll">
          {hasHoldings ? (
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
                    className="flex items-center justify-between text-xs py-1 border-b border-slate-800/50 last:border-b-0"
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
            <div className="rounded-xl bg-[#070a12] border border-dashed border-slate-700/70 px-3 py-3 text-center space-y-1">
              <div className="text-xs font-bold text-slate-300">{t.emptyPortfolio}</div>
              <div className="text-[11px] text-slate-400">{t.emptyPortfolioHint}</div>
            </div>
          )}
        </div>
      </div>

      <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 overflow-hidden text-xs">
        <button
          type="button"
          onClick={() => setShowAssets((v) => !v)}
          aria-expanded={showAssets}
          className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-slate-300 hover:text-white transition"
        >
          <span className="flex items-center gap-1.5 font-bold">
            <Home className="w-3.5 h-3.5 text-sky-300" />
            <span>{t.assetsToggle}</span>
          </span>
          <ChevronDown className={`w-4 h-4 transition-transform ${showAssets ? 'rotate-180' : ''}`} />
        </button>

        {showAssets && (
          <div className="px-3.5 pb-3.5 pt-2.5 space-y-2.5 border-t border-slate-800/80">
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

            {(sb.tradeEdge > 0 || sb.p2pEdge > 0 || sb.maxFocusBonus > 0 || sb.maxStressBonus > 0) && (
              <div className="pt-2 border-t border-slate-800/80 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-mono-num font-bold">
                <span className="text-slate-400 font-semibold">
                  {state.lang === 'en' ? 'Buffs:' : 'Бонусы:'}
                </span>
                {sb.tradeEdge > 0 && (
                  <span className="text-indigo-300 whitespace-nowrap">
                    -{(sb.tradeEdge * 100).toFixed(1)}% {state.lang === 'en' ? 'slip' : 'спред'}
                  </span>
                )}
                {sb.p2pEdge > 0 && (
                  <span className="text-amber-300 whitespace-nowrap">
                    +{(sb.p2pEdge * 100).toFixed(1)}% P2P
                  </span>
                )}
                {sb.maxFocusBonus > 0 && (
                  <span className="text-emerald-300 whitespace-nowrap">
                    +{sb.maxFocusBonus}⚡/max
                  </span>
                )}
                {sb.maxStressBonus > 0 && (
                  <span className="text-sky-300 whitespace-nowrap">
                    +{sb.maxStressBonus}🧠/max
                  </span>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      <button
        type="button"
        onClick={onOpenChat}
        className="w-full min-h-[44px] rounded-2xl bg-indigo-600/25 hover:bg-indigo-600/35 border border-indigo-400/40 text-indigo-100 text-xs font-bold flex items-center justify-center gap-2 transition"
      >
        <MessageSquare className="w-4 h-4" />
        <span>{t.chatTitle}</span>
        {unreadDmCount > 0 ? (
          <span className="px-1.5 py-0.5 rounded-full bg-emerald-400 text-slate-950 text-[10px] font-extrabold font-mono-num">
            {unreadDmCount > 9 ? '9+' : unreadDmCount}
          </span>
        ) : (
          state.unreadChat && (
            <span className="text-[11px] text-emerald-300 font-mono-num">· NEW</span>
          )
        )}
      </button>
    </aside>
  );
};
