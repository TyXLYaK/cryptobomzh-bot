import React, { useEffect, useState } from 'react';
import { MessageSquare, Wallet, Home, Car, Wrench, ChevronDown, Package, Coins, Bot } from 'lucide-react';
import { CARS, HOUSING, I18N, UPGRADES } from '../data/gameData';
import { getVaultBadgeCount } from '../core/boostVault';
import { getGridBotsValueUsd } from '../core/gridBot';
import { getStakingPositionsValueUsd } from '../core/staking';
import type { BoostVaultTicketId, Coin, GameState } from '../types/game';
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
import { BoostVaultPanel } from './BoostVaultPanel';
import { CoinIcon } from './CoinIcon';
import { EnergyIcon, MedalHudIcon, MentalIcon } from './HudIcons';

interface PortfolioSidebarProps {
  state: GameState;
  coins: Coin[];
  nowMs?: number;
  unreadDmCount?: number;
  tabRequest?: { tab: 'assets' | 'vault'; seq: number } | null;
  onOpenChat: () => void;
  onUseVaultEnergy: () => void;
  onUseVaultAntistress: () => void;
  onUseVaultTicket: (ticketId: BoostVaultTicketId) => void;
}

const PortfolioSidebarInner: React.FC<PortfolioSidebarProps> = ({
  state,
  coins,
  nowMs: propNowMs,
  unreadDmCount = 0,
  tabRequest = null,
  onOpenChat,
  onUseVaultEnergy,
  onUseVaultAntistress,
  onUseVaultTicket,
}) => {
  const t = I18N[state.lang];
  const en = state.lang === 'en';
  const [activeTab, setActiveTab] = useState<'assets' | 'vault'>('assets');
  const [showAssets, setShowAssets] = useState(false);

  useEffect(() => {
    if (tabRequest) {
      setActiveTab(tabRequest.tab);
    }
  }, [tabRequest]);

  const vaultBadgeCount = getVaultBadgeCount(state.boostVault);
  const hasHoldings = coins.some((c) => Number(state.holdings[c.id] || 0) > 0);
  const effectiveNowMs = propNowMs ?? Date.now();
  const stakedValueUsd = getStakingPositionsValueUsd(state.stakingPositions, coins, effectiveNowMs);
  const activeStakesCount = state.stakingPositions?.length ?? 0;
  const gridBotsValueUsd = getGridBotsValueUsd(state.gridBots, coins);
  const activeBotsCount = state.gridBots?.length ?? 0;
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

        {/* 2-tab underline switcher: Assets / Boost Vault */}
        <div className="grid grid-cols-2 border-b border-slate-800/90">
          <button
            type="button"
            onClick={() => setActiveTab('assets')}
            className={`relative min-h-[36px] px-2 rounded-t-lg text-xs font-extrabold flex items-center justify-center gap-1.5 transition ${
              activeTab === 'assets'
                ? 'text-white bg-white/[0.055] after:absolute after:inset-x-2.5 after:bottom-0 after:h-[2.5px] after:rounded-full after:bg-emerald-400'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Wallet className={`w-3.5 h-3.5 shrink-0 ${activeTab === 'assets' ? 'text-emerald-400' : ''}`} />
            <span>{en ? 'Assets' : 'Активы'}</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('vault')}
            className={`relative min-h-[36px] px-2 rounded-t-lg text-xs font-extrabold flex items-center justify-center gap-1.5 transition ${
              activeTab === 'vault'
                ? 'text-white bg-white/[0.055] after:absolute after:inset-x-2.5 after:bottom-0 after:h-[2.5px] after:rounded-full after:bg-amber-400'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Package className={`w-3.5 h-3.5 shrink-0 ${activeTab === 'vault' ? 'text-amber-400' : ''}`} />
            <span>{en ? 'Boosts' : 'Склад'}</span>
            {vaultBadgeCount > 0 && (
              <span className="px-1.5 py-[1px] rounded-md bg-amber-400 text-slate-950 text-[10px] font-extrabold font-mono-num leading-none">
                {vaultBadgeCount > 9 ? '9+' : vaultBadgeCount}
              </span>
            )}
          </button>
        </div>

        {activeTab === 'vault' ? (
          <div className="max-h-[420px] overflow-y-auto custom-scroll pr-0.5">
            <BoostVaultPanel
              state={state}
              nowMs={propNowMs}
              compact
              onUseEnergy={onUseVaultEnergy}
              onUseAntistress={onUseVaultAntistress}
              onUseTicket={onUseVaultTicket}
            />
          </div>
        ) : (
          <>
            <div className="rounded-xl bg-[#070a12] border border-slate-800/80 p-2.5 space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-bold text-amber-200 truncate">
                  {career.current.icon} {en ? career.current.enTitle : career.current.ruTitle}
                </span>
                <span className="text-[11px] text-slate-400 font-mono-num shrink-0">
                  {career.next ? `→ ${formatUsd(career.next.minNetWorth, 0)}` : en ? 'MAX' : 'МАКС'}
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
                  {league.current.icon} {en ? league.current.enTitle : league.current.ruTitle}
                </span>
                <span className={`inline-flex items-center gap-1 font-mono-num font-bold shrink-0 ${cosmetic.accentTextClass}`}>
                  <span>{syndicate.tag ? `[${syndicate.tag}]` : en ? 'Solo' : 'Соло'} |</span>
                  <MedalHudIcon className="w-3.5 h-3.5 shrink-0" />
                  <span>{state.seasonMedals.length}</span>
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs font-mono-num">
              <div className="rounded-xl bg-[#070a12] border border-slate-800/80 p-2.5">
                <div className="text-[11px] text-slate-400">{en ? 'Cash' : 'Наличные'}</div>
                <div className="font-bold text-emerald-400 mt-0.5">{formatUsd(state.balance)}</div>
              </div>
              <div className="rounded-xl bg-[#070a12] border border-slate-800/80 p-2.5">
                <div className="text-[11px] text-slate-400">
                  {state.debt > 0 ? (en ? 'Debt' : 'Долг') : t.grossAssetsLabel}
                </div>
                <div
                  className={`font-bold mt-0.5 ${
                    state.debt > 0 ? 'text-rose-400' : 'text-slate-100'
                  }`}
                >
                  {formatUsd(state.debt > 0 ? state.debt : grossAssets)}
                </div>
              </div>
            </div>

            {activeStakesCount > 0 && (
              <div className="rounded-xl bg-[#070a12] border border-emerald-500/25 px-2.5 py-2 flex items-center justify-between gap-2 text-xs font-mono-num">
                <span className="inline-flex items-center gap-1.5 text-slate-300 font-semibold min-w-0">
                  <Coins className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span className="truncate">
                    {en ? `Staked (${activeStakesCount})` : `В стейкинге (${activeStakesCount})`}
                  </span>
                </span>
                <span className="font-bold text-emerald-300 shrink-0 tabular-nums">
                  {formatUsd(stakedValueUsd)}
                </span>
              </div>
            )}

            {activeBotsCount > 0 && (
              <div className="rounded-xl bg-[#070a12] border border-cyan-500/25 px-2.5 py-2 flex items-center justify-between gap-2 text-xs font-mono-num">
                <span className="inline-flex items-center gap-1.5 text-slate-300 font-semibold min-w-0">
                  <Bot className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                  <span className="truncate">
                    {en ? `Grid bots (${activeBotsCount})` : `Грид-боты (${activeBotsCount})`}
                  </span>
                </span>
                <span className="font-bold text-cyan-300 shrink-0 tabular-nums">
                  {formatUsd(gridBotsValueUsd)}
                </span>
              </div>
            )}

            {hasHoldings ? (
              <div className="space-y-1.5 pt-1 border-t border-slate-800/80 max-h-56 overflow-y-auto custom-scroll">
                {coins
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
                        <span className="text-slate-300 font-semibold inline-flex items-center gap-1.5">
                          <CoinIcon coinId={c.id} className="w-4 h-4" />
                          <span>{c.name}</span>
                        </span>
                        <span className="font-mono-num text-right">
                          <span className="text-sky-300 font-bold">{formatCoinQty(qty, c.id)}</span>
                          <span className="text-slate-500 ml-1.5">({formatUsd(usd)})</span>
                        </span>
                      </div>
                    );
                  })}
              </div>
            ) : (
              <div className="pt-2 border-t border-slate-800/80">
                <div className="rounded-xl bg-[#070a12] border border-dashed border-slate-800 px-3 py-2.5 flex items-center gap-2.5">
                  <div className="w-7 h-7 rounded-lg bg-slate-900 border border-slate-800 flex items-center justify-center text-emerald-400/80 shrink-0">
                    <Wallet className="w-3.5 h-3.5" />
                  </div>
                  <div className="min-w-0 text-left">
                    <div className="text-[11px] font-bold text-slate-200">
                      {en ? 'No coins held yet' : 'Портфель монет пуст'}
                    </div>
                    <div className="text-[10px] text-slate-400 leading-snug">
                      {t.emptyPortfolioHint}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </>
        )}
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
                {activeHome.icon} {en ? activeHome.enName : activeHome.ruName}
              </span>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-400 flex items-center gap-1.5">
                <Car className="w-3.5 h-3.5 text-amber-300" />
                <span>{t.carsTitle}</span>
              </span>
              <span className="font-semibold text-white truncate">
                {activeCar.icon} {en ? activeCar.enName : activeCar.ruName}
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
                  {en ? 'Buffs:' : 'Бонусы:'}
                </span>
                {sb.tradeEdge > 0 && (
                  <span className="text-indigo-300 whitespace-nowrap">
                    -{Math.round(sb.tradeEdge * 5000) / 10}% {en ? 'fee' : 'ком.'}
                  </span>
                )}
                {sb.slipCut > 0 && (
                  <span className="text-sky-300 whitespace-nowrap">
                    -{Math.round(sb.slipCut * 100)}% {en ? 'slip' : 'спред'}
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
                    <span>/{en ? 'max' : 'макс'}</span>
                  </span>
                )}
                {sb.maxStressBonus > 0 && (
                  <span className="inline-flex items-center gap-0.5 text-sky-300 whitespace-nowrap">
                    <span>+{sb.maxStressBonus}</span>
                    <MentalIcon className="w-3.5 h-3.5 shrink-0" />
                    <span>/{en ? 'max' : 'макс'}</span>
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
            <span className="text-[11px] text-emerald-300 font-mono-num">| NEW</span>
          )
        )}
      </button>
    </aside>
  );
};

export const PortfolioSidebar = React.memo(PortfolioSidebarInner, (prev, next) => {
  if (
    prev.nowMs !== next.nowMs ||
    prev.unreadDmCount !== next.unreadDmCount ||
    prev.tabRequest !== next.tabRequest
  ) {
    return false;
  }
  const a = prev.state;
  const b = next.state;
  if (
    a.lang !== b.lang ||
    a.balance !== b.balance ||
    a.debt !== b.debt ||
    a.housingId !== b.housingId ||
    a.carId !== b.carId ||
    a.clothingId !== b.clothingId ||
    a.ownedClothingIds !== b.ownedClothingIds ||
    a.upgrades !== b.upgrades ||
    a.clanUpgrades !== b.clanUpgrades ||
    a.customSyndicate !== b.customSyndicate ||
    a.syndicateId !== b.syndicateId ||
    a.donate !== b.donate ||
    a.equippedCosmeticId !== b.equippedCosmeticId ||
    a.seasonMedals !== b.seasonMedals ||
    a.seasonStartNetWorth !== b.seasonStartNetWorth ||
    a.seasonBonusPoints !== b.seasonBonusPoints ||
    a.seasonP2pProfit !== b.seasonP2pProfit ||
    a.boostVault !== b.boostVault ||
    a.holdings !== b.holdings ||
    a.stakingPositions !== b.stakingPositions ||
    a.gridBots !== b.gridBots ||
    a.unreadChat !== b.unreadChat ||
    a.stats !== b.stats ||
    a.tutorialDone !== b.tutorialDone
  ) {
    return false;
  }
  if (prev.coins === next.coins) return true;
  if (formatUsd(getNetWorth(a, prev.coins)) !== formatUsd(getNetWorth(b, next.coins))) {
    return false;
  }
  if (formatUsd(getGrossAssets(a, prev.coins)) !== formatUsd(getGrossAssets(b, next.coins))) {
    return false;
  }
  for (let i = 0; i < prev.coins.length; i += 1) {
    const pc = prev.coins[i];
    const nc = next.coins[i];
    if (!nc || pc.id !== nc.id) return false;
    const qty = Number(a.holdings[pc.id] || 0);
    if (qty > 0 && formatUsd(qty * pc.price) !== formatUsd(qty * nc.price)) {
      return false;
    }
  }
  return true;
});
