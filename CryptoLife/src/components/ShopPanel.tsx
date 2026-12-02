import React, { useState } from 'react';
import { Coffee, Wrench, Home, Car, Check } from 'lucide-react';
import { CARS, CONSUMABLES, HOUSING, I18N, UPGRADES } from '../data/gameData';
import type { GameState, ShopBonus } from '../types/game';
import { getShopBonuses, getStatusModifiers } from '../utils/gameEngine';

type ShopCategory = 'consumables' | 'upgrades' | 'housing' | 'cars';

interface ShopPanelProps {
  state: GameState;
  onBuyConsumable: (id: string) => void;
  onBuyUpgrade: (id: string) => void;
  onBuyHousing: (id: string) => void;
  onBuyCar: (id: string) => void;
}

interface BonusLine {
  text: string;
  tone: 'emerald' | 'sky' | 'indigo' | 'amber' | 'rose' | 'slate';
}

const TONE_CLASS: Record<BonusLine['tone'], string> = {
  emerald: 'text-emerald-300',
  sky: 'text-sky-300',
  indigo: 'text-indigo-300',
  amber: 'text-amber-300',
  rose: 'text-rose-400',
  slate: 'text-slate-400',
};

function formatBonusLines(bonus: ShopBonus, lang: 'ru' | 'en'): BonusLine[] {
  const en = lang === 'en';
  const lines: BonusLine[] = [];

  if (bonus.maxStressBonus) {
    lines.push({
      text: en
        ? `🧠 Max stress +${bonus.maxStressBonus}`
        : `🧠 Лимит стресса +${bonus.maxStressBonus}`,
      tone: 'sky',
    });
  }
  if (bonus.maxFocusBonus) {
    lines.push({
      text: en
        ? `⚡ Max energy +${bonus.maxFocusBonus}`
        : `⚡ Лимит энергии +${bonus.maxFocusBonus}`,
      tone: 'emerald',
    });
  }
  if (bonus.tradeEdge) {
    const feePct = Math.round(bonus.tradeEdge * 500);
    lines.push({
      text: en ? `📉 Spot fee -${feePct}%` : `📉 Комиссия -${feePct}%`,
      tone: 'indigo',
    });
  }
  if (bonus.slipCut) {
    lines.push({
      text: en
        ? `🎯 Slippage -${Math.round(bonus.slipCut * 100)}%`
        : `🎯 Проскальз. -${Math.round(bonus.slipCut * 100)}%`,
      tone: 'indigo',
    });
  }
  if (bonus.jobMult && bonus.jobMult > 1) {
    lines.push({
      text: en
        ? `💼 Jobs +${Math.round((bonus.jobMult - 1) * 100)}%`
        : `💼 Смены +${Math.round((bonus.jobMult - 1) * 100)}%`,
      tone: 'amber',
    });
  }
  if (bonus.jobFocusMult && bonus.jobFocusMult < 1) {
    lines.push({
      text: en
        ? `⚡ Shift cost -${Math.round((1 - bonus.jobFocusMult) * 100)}%`
        : `⚡ Смены -${Math.round((1 - bonus.jobFocusMult) * 100)}% ⚡`,
      tone: 'emerald',
    });
  }
  if (bonus.foodFocusBonus) {
    lines.push({
      text: en
        ? `🍔 Food +${bonus.foodFocusBonus} ⚡`
        : `🍔 Еда +${bonus.foodFocusBonus} ⚡`,
      tone: 'emerald',
    });
  }
  if (bonus.foodStressRelief) {
    lines.push({
      text: en
        ? `🍵 Food -${bonus.foodStressRelief} 🧠`
        : `🍵 Еда -${bonus.foodStressRelief} 🧠`,
      tone: 'sky',
    });
  }
  if (bonus.sleepFocusBonus) {
    lines.push({
      text: en
        ? `🌙 Sleep +${bonus.sleepFocusBonus} ⚡`
        : `🌙 Сон +${bonus.sleepFocusBonus} ⚡`,
      tone: 'emerald',
    });
  }
  if (bonus.sleepStressRelief) {
    lines.push({
      text: en
        ? `🌙 Sleep -${bonus.sleepStressRelief} 🧠`
        : `🌙 Сон -${bonus.sleepStressRelief} 🧠`,
      tone: 'sky',
    });
  }
  if (bonus.dayFocusBonus) {
    lines.push({
      text: en
        ? `☀️ Day +${bonus.dayFocusBonus} ⚡`
        : `☀️ День +${bonus.dayFocusBonus} ⚡`,
      tone: 'emerald',
    });
  }
  if (bonus.dayStressRelief) {
    lines.push({
      text: en
        ? `☀️ Day -${bonus.dayStressRelief} 🧠`
        : `☀️ День -${bonus.dayStressRelief} 🧠`,
      tone: 'sky',
    });
  }
  return lines;
}

export const ShopPanel: React.FC<ShopPanelProps> = ({
  state,
  onBuyConsumable,
  onBuyUpgrade,
  onBuyHousing,
  onBuyCar,
}) => {
  const t = I18N[state.lang];
  const en = state.lang === 'en';
  const [category, setCategory] = useState<ShopCategory>('consumables');
  const [upgradeFilter, setUpgradeFilter] = useState<'avail' | 'all'>('avail');

  const sb = getShopBonuses(state);
  const m = getStatusModifiers(state);
  const ownedCount = UPGRADES.filter((u) => Boolean(state.upgrades[u.id])).length;
  const activeHomeIdx = Math.max(0, HOUSING.findIndex((h) => h.id === state.housingId));
  const activeHome = HOUSING[activeHomeIdx] || HOUSING[0];
  const activeCarIdx = Math.max(0, CARS.findIndex((c) => c.id === state.carId));
  const activeCar = CARS[activeCarIdx] || CARS[0];

  const visibleUpgrades =
    upgradeFilter === 'avail' ? UPGRADES.filter((u) => !state.upgrades[u.id]) : UPGRADES;

  const categoryCards: Array<{
    id: ShopCategory;
    label: string;
    meta: string;
    icon: React.ReactNode;
    activeCardCls: string;
    activeIconCls: string;
    inactiveIconCls: string;
  }> = [
    {
      id: 'consumables',
      label: t.shopTabTone,
      meta: `${CONSUMABLES.length} ${en ? 'items' : 'поз.'}`,
      icon: <Coffee className="w-5 h-5 sm:w-6 sm:h-6" />,
      activeCardCls: 'bg-amber-500/15 border-amber-400/60 text-amber-100 shadow-[0_6px_20px_rgba(245,158,11,0.12)]',
      activeIconCls: 'bg-amber-500/20 border-amber-400/50 text-amber-300',
      inactiveIconCls: 'bg-slate-900/90 border-slate-800 text-amber-300/75',
    },
    {
      id: 'upgrades',
      label: t.shopTabUpgrades,
      meta: `${ownedCount}/${UPGRADES.length}`,
      icon: <Wrench className="w-5 h-5 sm:w-6 sm:h-6" />,
      activeCardCls: 'bg-indigo-500/15 border-indigo-400/60 text-indigo-100 shadow-[0_6px_20px_rgba(99,102,241,0.14)]',
      activeIconCls: 'bg-indigo-500/20 border-indigo-400/50 text-indigo-300',
      inactiveIconCls: 'bg-slate-900/90 border-slate-800 text-indigo-300/75',
    },
    {
      id: 'housing',
      label: t.shopTabHousing,
      meta: `${activeHomeIdx + 1}/${HOUSING.length}`,
      icon: <Home className="w-5 h-5 sm:w-6 sm:h-6" />,
      activeCardCls: 'bg-sky-500/15 border-sky-400/60 text-sky-100 shadow-[0_6px_20px_rgba(56,189,248,0.12)]',
      activeIconCls: 'bg-sky-500/20 border-sky-400/50 text-sky-300',
      inactiveIconCls: 'bg-slate-900/90 border-slate-800 text-sky-300/75',
    },
    {
      id: 'cars',
      label: t.shopTabCars,
      meta: `${activeCarIdx + 1}/${CARS.length}`,
      icon: <Car className="w-5 h-5 sm:w-6 sm:h-6" />,
      activeCardCls: 'bg-emerald-500/15 border-emerald-400/60 text-emerald-100 shadow-[0_6px_20px_rgba(16,185,129,0.12)]',
      activeIconCls: 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300',
      inactiveIconCls: 'bg-slate-900/90 border-slate-800 text-emerald-300/75',
    },
  ];

  const wkLabel = en ? 'wk' : 'нед';

  return (
    <div className="screen-enter space-y-3">
      {/* 4 Square Category Cards */}
      <div
        className="grid grid-cols-4 gap-2 sm:gap-2.5"
        data-tour="shop-tabs"
      >
        {categoryCards.map((card) => {
          const active = category === card.id;
          return (
            <button
              key={card.id}
              type="button"
              onClick={() => setCategory(card.id)}
              aria-pressed={active}
              className={`aspect-square rounded-2xl border p-2 sm:p-3 flex flex-col items-center justify-center gap-1.5 sm:gap-2 transition active:scale-[0.97] ${
                active
                  ? card.activeCardCls
                  : 'bg-[#0c101b] border-slate-800/90 text-slate-300 hover:border-slate-700 hover:bg-slate-900/80'
              }`}
            >
              <div
                className={`w-9 h-9 sm:w-11 sm:h-11 rounded-xl border flex items-center justify-center shrink-0 transition ${
                  active ? card.activeIconCls : card.inactiveIconCls
                }`}
              >
                {card.icon}
              </div>
              <span className="text-[11px] sm:text-xs font-extrabold leading-tight truncate max-w-full">
                {card.label}
              </span>
              <span
                className={`text-[10px] font-mono-num leading-none ${
                  active ? 'text-slate-200/90' : 'text-slate-500'
                }`}
              >
                {card.meta}
              </span>
            </button>
          );
        })}
      </div>

      {/* Category 1: Consumables */}
      {category === 'consumables' && (
        <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3 sm:p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-extrabold text-sm text-white">{t.consumablesTitle}</span>
            <span className="text-amber-300 font-mono-num text-[11px]">
              ⚡ {Math.round(state.focus)}/{m.maxFocus} · 🧠 {Math.round(state.stress)}/{m.maxStress}
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {CONSUMABLES.map((item) => {
              const effFocus = Math.max(1, Math.round((item.focusGain + sb.foodFocusBonus) * m.recoveryMult));
              const effStress =
                item.stressGain < 0
                  ? Math.min(-1, Math.round((item.stressGain - sb.foodStressRelief) * m.recoveryMult))
                  : Math.max(0, Math.round(item.stressGain * sb.stressMult * m.stressGainMult));
              const canAfford = state.balance >= item.price;

              return (
                <div
                  key={item.id}
                  className="rounded-2xl bg-[#070a12] border border-slate-800/90 p-2.5 flex flex-col gap-2"
                >
                  <div className="h-12 rounded-xl bg-amber-500/10 border border-amber-400/20 flex items-center justify-center text-2xl">
                    {item.icon}
                  </div>
                  <div className="space-y-0.5">
                    <div className="font-extrabold text-xs text-white leading-snug">
                      {en ? item.enName : item.ruName}
                    </div>
                    <p className="text-[11px] text-slate-400 leading-snug">
                      {en ? item.enDesc : item.ruDesc}
                    </p>
                  </div>
                  <div className="mt-auto pt-1.5 border-t border-slate-800/70 space-y-0.5 text-[11px] font-mono-num font-semibold">
                    <div className="text-emerald-300">⚡ +{effFocus}</div>
                    <div className={effStress > 0 ? 'text-rose-400' : 'text-sky-300'}>
                      🧠 {effStress > 0 ? `+${effStress}` : effStress}
                    </div>
                  </div>
                  <button
                    type="button"
                    data-tour="shop-buy"
                    onClick={() => onBuyConsumable(item.id)}
                    className={`w-full min-h-[38px] px-2.5 rounded-xl border text-xs font-extrabold font-mono-num transition active:scale-[0.97] ${
                      canAfford
                        ? 'bg-amber-500/20 hover:bg-amber-500/30 border-amber-400/45 text-amber-200'
                        : 'bg-slate-900/80 border-slate-800 text-slate-500 hover:text-slate-300'
                    }`}
                  >
                    ${item.price}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Category 2: Upgrades */}
      {category === 'upgrades' && (
        <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3 sm:p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="font-extrabold text-sm text-white flex items-center gap-2">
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
            <div className="rounded-xl bg-[#070a12] border border-emerald-500/30 p-3.5 text-xs text-emerald-300 font-semibold">
              {en ? 'All upgrades purchased!' : 'Все апгрейды уже куплены!'}
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {visibleUpgrades.map((upg) => {
                const owned = Boolean(state.upgrades[upg.id]);
                const canAfford = state.balance >= upg.price;
                const bonusLines = formatBonusLines(upg.bonus, state.lang);
                if (upg.id === 'stress_shield') {
                  bonusLines.push({
                    text: en ? '🛡️ Risk stress -15%' : '🛡️ Риск-стресс -15%',
                    tone: 'indigo',
                  });
                }

                return (
                  <div
                    key={upg.id}
                    className={`rounded-2xl bg-[#070a12] border p-2.5 flex flex-col gap-2 ${
                      owned ? 'border-emerald-500/40' : 'border-slate-800/90'
                    }`}
                  >
                    <div
                      className={`relative h-12 rounded-xl border flex items-center justify-center text-2xl ${
                        owned
                          ? 'bg-emerald-500/12 border-emerald-400/30'
                          : 'bg-indigo-500/10 border-indigo-400/20'
                      }`}
                    >
                      <span>{upg.icon}</span>
                      {owned && (
                        <span className="absolute top-1.5 right-1.5 w-4 h-4 rounded-full bg-emerald-500/25 border border-emerald-400/50 text-emerald-300 flex items-center justify-center">
                          <Check className="w-2.5 h-2.5" />
                        </span>
                      )}
                    </div>
                    <div className="space-y-0.5">
                      <div className="font-extrabold text-xs text-white leading-snug">
                        {en ? upg.enName : upg.ruName}
                      </div>
                      <p className="text-[11px] text-slate-400 leading-snug">
                        {en ? upg.enDesc : upg.ruDesc}
                      </p>
                    </div>
                    <div className="mt-auto pt-1.5 border-t border-slate-800/70 space-y-0.5 text-[11px] font-mono-num font-semibold">
                      {bonusLines.map((line) => (
                        <div key={line.text} className={`${TONE_CLASS[line.tone]} leading-snug`}>
                          {line.text}
                        </div>
                      ))}
                    </div>
                    {owned ? (
                      <div className="w-full min-h-[38px] px-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs font-bold flex items-center justify-center gap-1">
                        <Check className="w-3.5 h-3.5 shrink-0" />
                        <span>{t.ownedBadge}</span>
                      </div>
                    ) : (
                      <button
                        type="button"
                        data-tour="shop-buy"
                        onClick={() => onBuyUpgrade(upg.id)}
                        className={`w-full min-h-[38px] px-2.5 rounded-xl border text-xs font-extrabold font-mono-num transition active:scale-[0.97] ${
                          canAfford
                            ? 'bg-indigo-600/25 hover:bg-indigo-600/35 border-indigo-400/45 text-indigo-200'
                            : 'bg-slate-900/80 border-slate-800 text-slate-500 hover:text-slate-300'
                        }`}
                      >
                        ${upg.price.toLocaleString('en-US')}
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
        <div className="rounded-2xl bg-[#0c101b] border border-sky-500/25 p-3 sm:p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-extrabold text-sm text-white">{t.housingTitle}</span>
            <span className="text-sky-300 font-semibold truncate">
              {activeHome.icon} {en ? activeHome.enName : activeHome.ruName}
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {HOUSING.map((home) => {
              const isCurrent = activeHome.id === home.id;
              const canAfford = home.price === 0 || state.balance >= home.price;
              const bonusLines: BonusLine[] = [
                ...formatBonusLines(home.bonus, state.lang),
                {
                  text: en
                    ? `💳 Loan $${home.bankLoanLimit.toLocaleString('en-US')}`
                    : `💳 Кредит $${home.bankLoanLimit.toLocaleString('en-US')}`,
                  tone: 'amber',
                },
                {
                  text: en
                    ? `📋 ${home.maxLimitOrders} limit orders`
                    : `📋 Лимиток: ${home.maxLimitOrders}`,
                  tone: 'indigo',
                },
                {
                  text: `💸 -$${home.weeklyUpkeep}/${wkLabel}`,
                  tone: 'slate',
                },
              ];

              return (
                <div
                  key={home.id}
                  className={`rounded-2xl bg-[#070a12] border p-2.5 flex flex-col gap-2 ${
                    isCurrent ? 'border-sky-400/55' : 'border-slate-800/90'
                  }`}
                >
                  <div
                    className={`relative h-12 rounded-xl border flex items-center justify-center text-2xl ${
                      isCurrent
                        ? 'bg-sky-500/20 border-sky-400/40'
                        : 'bg-sky-500/10 border-sky-400/20'
                    }`}
                  >
                    <span>{home.icon}</span>
                    {isCurrent && (
                      <span className="absolute top-1.5 right-1.5 w-4 h-4 rounded-full bg-sky-500/25 border border-sky-400/50 text-sky-300 flex items-center justify-center">
                        <Check className="w-2.5 h-2.5" />
                      </span>
                    )}
                  </div>
                  <div className="space-y-0.5">
                    <div className="font-extrabold text-xs text-white leading-snug">
                      {en ? home.enName : home.ruName}
                    </div>
                    <p className="text-[11px] text-slate-400 leading-snug">
                      {en ? home.enDesc : home.ruDesc}
                    </p>
                  </div>
                  <div className="mt-auto pt-1.5 border-t border-slate-800/70 space-y-0.5 text-[11px] font-mono-num font-semibold">
                    {bonusLines.map((line) => (
                      <div key={line.text} className={`${TONE_CLASS[line.tone]} leading-snug`}>
                        {line.text}
                      </div>
                    ))}
                  </div>
                  {isCurrent ? (
                    <div className="w-full min-h-[38px] px-2.5 rounded-xl bg-sky-500/12 border border-sky-400/35 text-sky-300 text-xs font-bold flex items-center justify-center gap-1">
                      <Check className="w-3.5 h-3.5 shrink-0" />
                      <span>{t.ownedBadge}</span>
                    </div>
                  ) : (
                    <button
                      type="button"
                      data-tour="shop-buy"
                      onClick={() => onBuyHousing(home.id)}
                      className={`w-full min-h-[38px] px-2.5 rounded-xl border text-xs font-extrabold font-mono-num transition active:scale-[0.97] ${
                        canAfford
                          ? 'bg-sky-600/25 hover:bg-sky-600/35 border-sky-400/45 text-sky-100'
                          : 'bg-slate-900/80 border-slate-800 text-slate-500 hover:text-slate-300'
                      }`}
                    >
                      {home.price > 0 ? `$${home.price.toLocaleString('en-US')}` : t.selectBtn}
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
        <div className="rounded-2xl bg-[#0c101b] border border-emerald-500/25 p-3 sm:p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-extrabold text-sm text-white">{t.carsTitle}</span>
            <span className="text-emerald-300 font-semibold truncate">
              {activeCar.icon} {en ? activeCar.enName : activeCar.ruName}
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {CARS.map((car) => {
              const isCurrent = activeCar.id === car.id;
              const canAfford = car.price === 0 || state.balance >= car.price;
              const bonusLines: BonusLine[] = [
                ...formatBonusLines(car.bonus, state.lang),
                {
                  text:
                    car.weeklyUpkeep > 0
                      ? `💸 -$${car.weeklyUpkeep}/${wkLabel}`
                      : en
                        ? '💸 $0 upkeep'
                        : '💸 Без содержания',
                  tone: 'slate',
                },
              ];

              return (
                <div
                  key={car.id}
                  className={`rounded-2xl bg-[#070a12] border p-2.5 flex flex-col gap-2 ${
                    isCurrent ? 'border-emerald-400/55' : 'border-slate-800/90'
                  }`}
                >
                  <div
                    className={`relative h-12 rounded-xl border flex items-center justify-center text-2xl ${
                      isCurrent
                        ? 'bg-emerald-500/20 border-emerald-400/40'
                        : 'bg-emerald-500/10 border-emerald-400/20'
                    }`}
                  >
                    <span>{car.icon}</span>
                    {isCurrent && (
                      <span className="absolute top-1.5 right-1.5 w-4 h-4 rounded-full bg-emerald-500/25 border border-emerald-400/50 text-emerald-300 flex items-center justify-center">
                        <Check className="w-2.5 h-2.5" />
                      </span>
                    )}
                  </div>
                  <div className="space-y-0.5">
                    <div className="font-extrabold text-xs text-white leading-snug">
                      {en ? car.enName : car.ruName}
                    </div>
                    <p className="text-[11px] text-slate-400 leading-snug">
                      {en ? car.enDesc : car.ruDesc}
                    </p>
                  </div>
                  <div className="mt-auto pt-1.5 border-t border-slate-800/70 space-y-0.5 text-[11px] font-mono-num font-semibold">
                    {bonusLines.map((line) => (
                      <div key={line.text} className={`${TONE_CLASS[line.tone]} leading-snug`}>
                        {line.text}
                      </div>
                    ))}
                  </div>
                  {isCurrent ? (
                    <div className="w-full min-h-[38px] px-2.5 rounded-xl bg-emerald-500/12 border border-emerald-400/35 text-emerald-300 text-xs font-bold flex items-center justify-center gap-1">
                      <Check className="w-3.5 h-3.5 shrink-0" />
                      <span>{t.ownedBadge}</span>
                    </div>
                  ) : (
                    <button
                      type="button"
                      data-tour="shop-buy"
                      onClick={() => onBuyCar(car.id)}
                      className={`w-full min-h-[38px] px-2.5 rounded-xl border text-xs font-extrabold font-mono-num transition active:scale-[0.97] ${
                        canAfford
                          ? 'bg-emerald-600/25 hover:bg-emerald-600/35 border-emerald-400/45 text-emerald-100'
                          : 'bg-slate-900/80 border-slate-800 text-slate-500 hover:text-slate-300'
                      }`}
                    >
                      {car.price > 0 ? `$${car.price.toLocaleString('en-US')}` : t.selectBtn}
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
