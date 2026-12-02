import React, { useState } from 'react';
import { Coffee, Wrench, Home, Car } from 'lucide-react';
import { CARS, CONSUMABLES, HOUSING, I18N, UPGRADES } from '../data/gameData';
import type { GameState } from '../types/game';
import { getStatusModifiers } from '../utils/gameEngine';

type ShopCategory = 'consumables' | 'upgrades' | 'housing' | 'cars';

interface ShopPanelProps {
  state: GameState;
  onBuyConsumable: (id: string) => void;
  onBuyUpgrade: (id: string) => void;
  onBuyHousing: (id: string) => void;
  onBuyCar: (id: string) => void;
}

export const ShopPanel: React.FC<ShopPanelProps> = ({
  state,
  onBuyConsumable,
  onBuyUpgrade,
  onBuyHousing,
  onBuyCar,
}) => {
  const t = I18N[state.lang];
  const [category, setCategory] = useState<ShopCategory>('consumables');
  const [upgradeFilter, setUpgradeFilter] = useState<'avail' | 'all'>('avail');

  const m = getStatusModifiers(state);
  const ownedCount = UPGRADES.filter((u) => Boolean(state.upgrades[u.id])).length;
  const activeHome = HOUSING.find((h) => h.id === state.housingId) || HOUSING[0];
  const activeCar = CARS.find((c) => c.id === state.carId) || CARS[0];

  const visibleUpgrades =
    upgradeFilter === 'avail' ? UPGRADES.filter((u) => !state.upgrades[u.id]) : UPGRADES;

  const tabs: Array<{ id: ShopCategory; label: string; icon: React.ReactNode }> = [
    { id: 'consumables', label: t.shopTabTone, icon: <Coffee className="w-3.5 h-3.5 shrink-0" /> },
    { id: 'upgrades', label: `${t.shopTabUpgrades}`, icon: <Wrench className="w-3.5 h-3.5 shrink-0" /> },
    { id: 'housing', label: t.shopTabHousing, icon: <Home className="w-3.5 h-3.5 shrink-0" /> },
    { id: 'cars', label: t.shopTabCars, icon: <Car className="w-3.5 h-3.5 shrink-0" /> },
  ];

  return (
    <div className="screen-enter space-y-3">
      {/* 4-Tab Segmented Category Switcher */}
      <div
        className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-1.5 grid grid-cols-4 gap-1"
        data-tour="shop-tabs"
      >
        {tabs.map((tab) => {
          const active = category === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setCategory(tab.id)}
              className={`min-h-[42px] px-1.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1 transition whitespace-nowrap ${
                active
                  ? 'bg-amber-500/20 border border-amber-400/45 text-amber-200'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {tab.icon}
              <span className="truncate">{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Category 1: Consumables */}
      {category === 'consumables' && (
        <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3.5 space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-bold text-sm text-white">{t.consumablesTitle}</span>
            <span className="text-amber-300 font-mono-num">
              ⚡ {Math.round(state.focus)}% · 🧠 {Math.round(state.stress)}%
              {m.recoveryMult < 1
                ? ` · ${state.lang === 'en' ? 'Rec' : 'Отдых'} ×${Math.round(m.recoveryMult * 100)}%`
                : ''}
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {CONSUMABLES.map((item) => (
              <div
                key={item.id}
                className="rounded-xl bg-[#070a12] border border-slate-800/90 p-3 flex flex-col justify-between gap-2.5"
              >
                <div>
                  <div className="font-bold text-xs text-white flex items-center justify-between gap-2">
                    <span className="truncate">
                      {item.icon} {state.lang === 'en' ? item.enName : item.ruName}
                    </span>
                    <span className="text-emerald-400 font-mono-num shrink-0">${item.price}</span>
                  </div>
                  <p className="text-[11px] text-slate-400 mt-1 leading-snug">
                    {state.lang === 'en' ? item.enDesc : item.ruDesc}
                  </p>
                </div>
                <button
                  type="button"
                  data-tour="shop-buy"
                  onClick={() => onBuyConsumable(item.id)}
                  className="w-full min-h-[40px] rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-amber-200 text-xs font-bold transition"
                >
                  {t.p2pBuy} · ${item.price}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Category 2: Upgrades */}
      {category === 'upgrades' && (
        <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3.5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="font-bold text-sm text-white flex items-center gap-2">
              <span>{t.upgradesTitle}</span>
              <span className="text-xs text-indigo-300 font-mono-num">
                {ownedCount}/{UPGRADES.length}
              </span>
            </div>
            <div className="inline-flex p-0.5 rounded-lg bg-[#070a12] border border-slate-800">
              <button
                type="button"
                onClick={() => setUpgradeFilter('avail')}
                className={`h-7 px-2.5 rounded-md text-[11px] font-bold transition ${
                  upgradeFilter === 'avail'
                    ? 'bg-indigo-600/30 text-indigo-100'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {t.shopFilterAvail} ({UPGRADES.length - ownedCount})
              </button>
              <button
                type="button"
                onClick={() => setUpgradeFilter('all')}
                className={`h-7 px-2.5 rounded-md text-[11px] font-bold transition ${
                  upgradeFilter === 'all'
                    ? 'bg-slate-800 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {t.shopFilterAll}
              </button>
            </div>
          </div>

          {visibleUpgrades.length === 0 ? (
            <div className="rounded-xl bg-[#070a12] border border-emerald-500/30 p-3 text-xs text-emerald-300 font-semibold">
              {state.lang === 'en' ? 'All upgrades purchased!' : 'Все апгрейды уже куплены!'}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {visibleUpgrades.map((upg) => {
                const owned = Boolean(state.upgrades[upg.id]);
                return (
                  <div
                    key={upg.id}
                    className="rounded-xl bg-[#070a12] border border-slate-800/90 p-3 flex items-center justify-between gap-2.5"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-xs text-white truncate">
                        {upg.icon} {state.lang === 'en' ? upg.enName : upg.ruName}
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5 leading-snug">
                        {state.lang === 'en' ? upg.enDesc : upg.ruDesc}
                      </div>
                    </div>
                    {owned ? (
                      <span className="text-xs text-emerald-400 font-bold shrink-0">✓ {t.ownedBadge}</span>
                    ) : (
                      <button
                        type="button"
                        data-tour="shop-buy"
                        onClick={() => onBuyUpgrade(upg.id)}
                        className="min-h-[40px] px-3 rounded-xl bg-indigo-600/25 hover:bg-indigo-600/35 border border-indigo-400/45 text-indigo-200 text-xs font-bold shrink-0 font-mono-num transition"
                      >
                        ${upg.price}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Category 3: Housing */}
      {category === 'housing' && (
        <div className="rounded-2xl bg-[#0c101b] border border-sky-500/25 p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-bold text-sm text-white">{t.housingTitle}</span>
            <span className="text-sky-300 font-semibold truncate">
              {activeHome.icon} {state.lang === 'en' ? activeHome.enName : activeHome.ruName}
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {HOUSING.map((home) => {
              const isCurrent = activeHome.id === home.id;
              const wkLabel = state.lang === 'en' ? 'wk' : 'нед';
              return (
                <div
                  key={home.id}
                  className={`rounded-xl bg-[#070a12] border p-3 flex items-center justify-between gap-2.5 ${
                    isCurrent ? 'border-sky-400/50' : 'border-slate-800/90'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="font-bold text-xs text-white truncate">
                      {home.icon} {state.lang === 'en' ? home.enName : home.ruName}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5 leading-snug">
                      {state.lang === 'en' ? home.enDesc : home.ruDesc}
                    </div>
                    <div className="text-[10px] font-mono-num text-sky-300/90 mt-1">
                      -${home.weeklyUpkeep}/{wkLabel} · 💳 ${home.bankLoanLimit.toLocaleString('en-US')} · 📋{' '}
                      {home.maxLimitOrders}
                    </div>
                  </div>
                  {isCurrent ? (
                    <span className="text-xs text-sky-300 font-bold shrink-0">✓ {t.ownedBadge}</span>
                  ) : (
                    <button
                      type="button"
                      data-tour="shop-buy"
                      onClick={() => onBuyHousing(home.id)}
                      className="min-h-[44px] px-3 rounded-xl bg-sky-600/25 hover:bg-sky-600/35 border border-sky-400/45 text-sky-100 text-xs font-bold shrink-0 font-mono-num transition"
                    >
                      {home.price > 0 ? `$${home.price}` : t.selectBtn}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Category 4: Cars */}
      {category === 'cars' && (
        <div className="rounded-2xl bg-[#0c101b] border border-amber-500/25 p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-bold text-sm text-white">{t.carsTitle}</span>
            <span className="text-amber-300 font-semibold truncate">
              {activeCar.icon} {state.lang === 'en' ? activeCar.enName : activeCar.ruName}
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {CARS.map((car) => {
              const isCurrent = activeCar.id === car.id;
              const wkLabel = state.lang === 'en' ? 'wk' : 'нед';
              return (
                <div
                  key={car.id}
                  className={`rounded-xl bg-[#070a12] border p-3 flex items-center justify-between gap-2.5 ${
                    isCurrent ? 'border-amber-400/50' : 'border-slate-800/90'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="font-bold text-xs text-white truncate">
                      {car.icon} {state.lang === 'en' ? car.enName : car.ruName}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5 leading-snug">
                      {state.lang === 'en' ? car.enDesc : car.ruDesc}
                    </div>
                    {car.weeklyUpkeep > 0 && (
                      <div className="text-[10px] font-mono-num text-amber-300/90 mt-1">
                        -${car.weeklyUpkeep}/{wkLabel}
                      </div>
                    )}
                  </div>
                  {isCurrent ? (
                    <span className="text-xs text-amber-300 font-bold shrink-0">✓ {t.ownedBadge}</span>
                  ) : (
                    <button
                      type="button"
                      data-tour="shop-buy"
                      onClick={() => onBuyCar(car.id)}
                      className="min-h-[44px] px-3 rounded-xl bg-amber-600/25 hover:bg-amber-600/35 border border-amber-400/45 text-amber-100 text-xs font-bold shrink-0 font-mono-num transition"
                    >
                      {car.price > 0 ? `$${car.price}` : t.selectBtn}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
