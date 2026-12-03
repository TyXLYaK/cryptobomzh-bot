import React, { useEffect, useState } from 'react';
import { Coffee, Wrench, Home, Car, Shirt, Check, Lock } from 'lucide-react';
import { CARS, CLOTHES, CONSUMABLES, HOUSING, I18N, UPGRADES } from '../data/gameData';
import { getStageArt } from '../data/stageArt';
import type { GameState, ShopBonus } from '../types/game';
import { getShopBonuses, getStatusModifiers } from '../utils/gameEngine';

export type ShopCategory = 'consumables' | 'upgrades' | 'housing' | 'cars' | 'clothes';

interface ShopPanelProps {
  state: GameState;
  requestedCategory?: { category: ShopCategory; seq: number } | null;
  onBuyConsumable: (id: string) => void;
  onBuyUpgrade: (id: string) => void;
  onBuyHousing: (id: string) => void;
  onBuyCar: (id: string) => void;
  onBuyClothing: (id: string) => void;
  onEquipClothing: (id: string) => void;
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
  requestedCategory,
  onBuyConsumable,
  onBuyUpgrade,
  onBuyHousing,
  onBuyCar,
  onBuyClothing,
  onEquipClothing,
}) => {
  const t = I18N[state.lang];
  const en = state.lang === 'en';
  const [category, setCategory] = useState<ShopCategory>(requestedCategory?.category ?? 'consumables');
  const [upgradeFilter, setUpgradeFilter] = useState<'avail' | 'all'>('avail');
  const [failedHomeImgs, setFailedHomeImgs] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (requestedCategory) {
      setCategory(requestedCategory.category);
    }
  }, [requestedCategory]);

  const sb = getShopBonuses(state);
  const m = getStatusModifiers(state);
  const ownedCount = UPGRADES.filter((u) => Boolean(state.upgrades[u.id])).length;
  const activeHomeIdx = Math.max(0, HOUSING.findIndex((h) => h.id === state.housingId));
  const activeHome = HOUSING[activeHomeIdx] || HOUSING[0];
  const activeCarIdx = Math.max(0, CARS.findIndex((c) => c.id === state.carId));
  const activeCar = CARS[activeCarIdx] || CARS[0];

  const ownedClothesSet = new Set<string>([
    'cloth_rags',
    ...(Array.isArray(state.ownedClothingIds) ? state.ownedClothingIds : []),
    state.clothingId,
  ]);
  let maxClothIdx = 0;
  for (let i = 0; i < CLOTHES.length; i++) {
    if (ownedClothesSet.has(CLOTHES[i].id)) maxClothIdx = i;
  }
  const activeCloth = CLOTHES.find((c) => c.id === state.clothingId) || CLOTHES[maxClothIdx] || CLOTHES[0];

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
      icon: <Coffee className="w-4 h-4 sm:w-5 sm:h-5" />,
      activeCardCls: 'bg-amber-500/15 border-amber-400/60 text-amber-100 shadow-[0_6px_20px_rgba(245,158,11,0.12)]',
      activeIconCls: 'bg-amber-500/20 border-amber-400/50 text-amber-300',
      inactiveIconCls: 'bg-slate-900/90 border-slate-800 text-amber-300/75',
    },
    {
      id: 'upgrades',
      label: t.shopTabUpgrades,
      meta: `${ownedCount}/${UPGRADES.length}`,
      icon: <Wrench className="w-4 h-4 sm:w-5 sm:h-5" />,
      activeCardCls: 'bg-indigo-500/15 border-indigo-400/60 text-indigo-100 shadow-[0_6px_20px_rgba(99,102,241,0.14)]',
      activeIconCls: 'bg-indigo-500/20 border-indigo-400/50 text-indigo-300',
      inactiveIconCls: 'bg-slate-900/90 border-slate-800 text-indigo-300/75',
    },
    {
      id: 'housing',
      label: t.shopTabHousing,
      meta: `${activeHomeIdx + 1}/${HOUSING.length}`,
      icon: <Home className="w-4 h-4 sm:w-5 sm:h-5" />,
      activeCardCls: 'bg-sky-500/15 border-sky-400/60 text-sky-100 shadow-[0_6px_20px_rgba(56,189,248,0.12)]',
      activeIconCls: 'bg-sky-500/20 border-sky-400/50 text-sky-300',
      inactiveIconCls: 'bg-slate-900/90 border-slate-800 text-sky-300/75',
    },
    {
      id: 'cars',
      label: t.shopTabCars,
      meta: `${activeCarIdx + 1}/${CARS.length}`,
      icon: <Car className="w-4 h-4 sm:w-5 sm:h-5" />,
      activeCardCls: 'bg-emerald-500/15 border-emerald-400/60 text-emerald-100 shadow-[0_6px_20px_rgba(16,185,129,0.12)]',
      activeIconCls: 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300',
      inactiveIconCls: 'bg-slate-900/90 border-slate-800 text-emerald-300/75',
    },
    {
      id: 'clothes',
      label: t.shopTabClothes,
      meta: `${maxClothIdx + 1}/${CLOTHES.length}`,
      icon: <Shirt className="w-4 h-4 sm:w-5 sm:h-5" />,
      activeCardCls: 'bg-fuchsia-500/15 border-fuchsia-400/60 text-fuchsia-100 shadow-[0_6px_20px_rgba(217,70,239,0.12)]',
      activeIconCls: 'bg-fuchsia-500/20 border-fuchsia-400/50 text-fuchsia-300',
      inactiveIconCls: 'bg-slate-900/90 border-slate-800 text-fuchsia-300/75',
    },
  ];

  const wkLabel = en ? 'wk' : 'нед';

  return (
    <div className="screen-enter space-y-3">
      {/* 5 Category Cards */}
      <div
        className="grid grid-cols-5 gap-1.5 sm:gap-2"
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
              className={`min-h-[78px] sm:min-h-[88px] rounded-2xl border p-1.5 sm:p-2.5 flex flex-col items-center justify-center gap-1 sm:gap-1.5 transition active:scale-[0.97] ${
                active
                  ? card.activeCardCls
                  : 'bg-[#0c101b] border-slate-800/90 text-slate-300 hover:border-slate-700 hover:bg-slate-900/80'
              }`}
            >
              <div
                className={`w-8 h-8 sm:w-10 sm:h-10 rounded-xl border flex items-center justify-center shrink-0 transition ${
                  active ? card.activeIconCls : card.inactiveIconCls
                }`}
              >
                {card.icon}
              </div>
              <span className="text-[10px] sm:text-xs font-extrabold leading-tight truncate max-w-full">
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

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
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
                  className="rounded-2xl bg-[#070a12] border border-slate-800/90 p-2 flex flex-col gap-1.5"
                >
                  <div className="h-10 rounded-xl bg-gradient-to-br from-amber-500/18 via-orange-500/10 to-slate-900 border border-amber-400/25 flex items-center justify-center text-xl">
                    {item.icon}
                  </div>
                  <div className="space-y-0.5">
                    <div className="font-extrabold text-xs text-white leading-tight truncate">
                      {en ? item.enName : item.ruName}
                    </div>
                    <p className="text-[10px] text-slate-400 leading-snug line-clamp-2">
                      {en ? item.enDesc : item.ruDesc}
                    </p>
                  </div>
                  <div className="mt-auto pt-1 border-t border-slate-800/70 flex items-center justify-between gap-1 text-[11px] font-mono-num font-bold">
                    <span className="text-emerald-300">⚡ +{effFocus}</span>
                    <span className={effStress > 0 ? 'text-rose-400' : 'text-sky-300'}>
                      🧠 {effStress > 0 ? `+${effStress}` : effStress}
                    </span>
                  </div>
                  <button
                    type="button"
                    data-tour="shop-buy"
                    onClick={() => onBuyConsumable(item.id)}
                    className={`w-full min-h-[34px] px-2.5 rounded-xl border text-xs font-black font-mono-num transition active:scale-[0.97] ${
                      canAfford
                        ? 'bg-emerald-500 hover:bg-emerald-400 border-emerald-300/60 text-slate-950 shadow-[0_3px_12px_rgba(16,185,129,0.22)]'
                        : 'bg-slate-900/90 border-slate-700/80 text-slate-400 hover:text-slate-200'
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
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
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
                    className={`rounded-2xl bg-[#070a12] border p-2 flex flex-col gap-1.5 ${
                      owned ? 'border-emerald-500/40' : 'border-slate-800/90'
                    }`}
                  >
                    <div
                      className={`relative h-10 rounded-xl border flex items-center justify-center text-xl ${
                        owned
                          ? 'bg-gradient-to-br from-emerald-500/18 to-slate-900 border-emerald-400/35'
                          : 'bg-gradient-to-br from-indigo-500/18 via-violet-500/10 to-slate-900 border-indigo-400/25'
                      }`}
                    >
                      <span>{upg.icon}</span>
                      {owned && (
                        <span className="absolute top-1 right-1 w-4 h-4 rounded-full bg-emerald-500/25 border border-emerald-400/50 text-emerald-300 flex items-center justify-center">
                          <Check className="w-2.5 h-2.5" />
                        </span>
                      )}
                    </div>
                    <div className="space-y-0.5">
                      <div className="font-extrabold text-xs text-white leading-tight">
                        {en ? upg.enName : upg.ruName}
                      </div>
                      <p className="text-[10px] text-slate-400 leading-snug line-clamp-2">
                        {en ? upg.enDesc : upg.ruDesc}
                      </p>
                    </div>
                    <div className="mt-auto pt-1 border-t border-slate-800/70 space-y-0.5 text-[11px] font-mono-num font-semibold">
                      {bonusLines.map((line) => (
                        <div key={line.text} className={`${TONE_CLASS[line.tone]} leading-snug`}>
                          {line.text}
                        </div>
                      ))}
                    </div>
                    {owned ? (
                      <div className="w-full min-h-[34px] px-2.5 rounded-xl bg-slate-900/90 border border-emerald-500/35 text-emerald-300 text-xs font-bold flex items-center justify-center gap-1">
                        <Check className="w-3.5 h-3.5 shrink-0" />
                        <span>{t.ownedBadge}</span>
                      </div>
                    ) : (
                      <button
                        type="button"
                        data-tour="shop-buy"
                        onClick={() => onBuyUpgrade(upg.id)}
                        className={`w-full min-h-[34px] px-2.5 rounded-xl border text-xs font-black font-mono-num transition active:scale-[0.97] ${
                          canAfford
                            ? 'bg-emerald-500 hover:bg-emerald-400 border-emerald-300/60 text-slate-950 shadow-[0_3px_12px_rgba(16,185,129,0.22)]'
                            : 'bg-slate-900/90 border-slate-700/80 text-slate-400 hover:text-slate-200'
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

      {/* Category 3: Housing (Sequential 1..8) */}
      {category === 'housing' && (
        <div className="rounded-2xl bg-[#0c101b] border border-sky-500/25 p-3 sm:p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-extrabold text-sm text-white">{t.housingTitle}</span>
            <span className="text-sky-300 font-semibold truncate">
              {activeHome.icon} {en ? activeHome.enName : activeHome.ruName} ({activeHomeIdx + 1}/{HOUSING.length})
            </span>
          </div>

          <div className="text-[11px] text-slate-400">
            {en
              ? 'Housing unlocks step-by-step from alley box to penthouse. Each move opens a new story chapter.'
              : 'Жильё открывается строго по порядку — от коробки до пентхауса. Каждый переезд открывает новую главу сюжета.'}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {HOUSING.map((home, idx) => {
              const isCurrent = activeHomeIdx === idx;
              const isPassed = idx < activeHomeIdx;
              const isNext = idx === activeHomeIdx + 1;
              const isLockedFuture = idx > activeHomeIdx + 1;
              const prevHome = idx > 0 ? HOUSING[idx - 1] : null;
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
                    isCurrent
                      ? 'border-sky-400/60'
                      : isNext
                        ? 'border-amber-400/50 shadow-[0_0_16px_rgba(245,158,11,0.12)]'
                        : 'border-slate-800/90'
                  }`}
                >
                  <div
                    className={`relative h-24 rounded-xl overflow-hidden border bg-gradient-to-br ${getStageArt(home.id).fallbackBg} ${
                      isCurrent ? 'border-sky-400/50' : 'border-slate-800/80'
                    }`}
                  >
                    {!failedHomeImgs[home.id] && (
                      <img
                        src={getStageArt(home.id).src}
                        alt={en ? home.enName : home.ruName}
                        referrerPolicy="no-referrer"
                        onError={() => setFailedHomeImgs((prev) => ({ ...prev, [home.id]: true }))}
                        className={`w-full h-full object-cover object-center ${isLockedFuture ? 'opacity-50 grayscale-[35%]' : ''}`}
                      />
                    )}
                    <div
                      className="absolute inset-0 bg-gradient-to-t from-[#070a12]/80 via-transparent to-transparent"
                      aria-hidden="true"
                    />
                    <span className="absolute top-1.5 left-2 text-[10px] font-mono-num font-bold text-slate-200 bg-slate-950/75 px-1.5 py-0.5 rounded">
                      #{idx + 1}
                    </span>
                    <span className="absolute bottom-1.5 left-2 text-base leading-none drop-shadow">
                      {home.icon}
                    </span>
                    {(isCurrent || isPassed) && (
                      <span className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-sky-500/35 backdrop-blur-sm border border-sky-300/60 text-white flex items-center justify-center">
                        <Check className="w-3 h-3" />
                      </span>
                    )}
                    {isLockedFuture && (
                      <span className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-slate-950/80 border border-slate-700 text-slate-400 flex items-center justify-center">
                        <Lock className="w-3 h-3" />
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
                    <div className="w-full min-h-[38px] px-2.5 rounded-xl bg-sky-500/15 border border-sky-400/45 text-sky-200 text-xs font-bold flex items-center justify-center gap-1">
                      <Check className="w-3.5 h-3.5 shrink-0" />
                      <span>{en ? 'Current Home' : 'Текущее жильё'}</span>
                    </div>
                  ) : isPassed ? (
                    <div className="w-full min-h-[38px] px-2.5 rounded-xl bg-slate-900/70 border border-slate-800 text-slate-400 text-xs font-bold flex items-center justify-center gap-1">
                      <Check className="w-3.5 h-3.5 shrink-0" />
                      <span>{en ? 'Passed Stage' : 'Пройдено'}</span>
                    </div>
                  ) : isNext ? (
                    <button
                      type="button"
                      data-tour="shop-buy"
                      onClick={() => onBuyHousing(home.id)}
                      className={`w-full min-h-[36px] px-2.5 rounded-xl border text-xs font-black font-mono-num transition active:scale-[0.97] ${
                        canAfford
                          ? 'bg-emerald-500 hover:bg-emerald-400 border-emerald-300/60 text-slate-950 shadow-[0_3px_12px_rgba(16,185,129,0.22)]'
                          : 'bg-slate-900/90 border-slate-700/80 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      ${home.price.toLocaleString('en-US')}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onBuyHousing(home.id)}
                      className="w-full min-h-[38px] px-2 rounded-xl bg-slate-950 border border-slate-800/90 text-slate-500 text-[10px] font-bold flex items-center justify-center gap-1 truncate"
                    >
                      <Lock className="w-3 h-3 shrink-0" />
                      <span className="truncate">
                        {prevHome
                          ? en
                            ? `Need: ${prevHome.enName}`
                            : `Сначала: ${prevHome.ruName}`
                          : `$${home.price}`}
                      </span>
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Category 4: Cars (Sequential 1..8) */}
      {category === 'cars' && (
        <div className="rounded-2xl bg-[#0c101b] border border-emerald-500/25 p-3 sm:p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-extrabold text-sm text-white">{t.carsTitle}</span>
            <span className="text-emerald-300 font-semibold truncate">
              {activeCar.icon} {en ? activeCar.enName : activeCar.ruName} ({activeCarIdx + 1}/{CARS.length})
            </span>
          </div>

          <div className="text-[11px] text-slate-400">
            {en
              ? 'Vehicles unlock sequentially from rusty moped to Apex Supercar and appear parked on your Home screen.'
              : 'Машины покупаются по очереди — от старого мопеда до суперкара «Apex» — и сразу паркуются у тебя на главной.'}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {CARS.map((car, idx) => {
              const isCurrent = activeCarIdx === idx;
              const isPassed = idx < activeCarIdx;
              const isNext = idx === activeCarIdx + 1;
              const isLockedFuture = idx > activeCarIdx + 1;
              const prevCar = idx > 0 ? CARS[idx - 1] : null;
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
                    isCurrent
                      ? 'border-emerald-400/60'
                      : isNext
                        ? 'border-amber-400/50 shadow-[0_0_16px_rgba(245,158,11,0.12)]'
                        : 'border-slate-800/90'
                  }`}
                >
                  <div
                    className={`relative h-10 rounded-xl border flex items-center justify-center text-xl ${
                      isCurrent
                        ? 'bg-gradient-to-br from-cyan-500/22 via-sky-500/12 to-slate-900 border-cyan-400/45'
                        : isLockedFuture
                          ? 'bg-slate-900/60 border-slate-800 opacity-60'
                          : 'bg-gradient-to-br from-cyan-500/16 via-sky-500/10 to-slate-900 border-cyan-400/25'
                    }`}
                  >
                    <span className="absolute top-1 left-2 text-[10px] font-mono-num font-bold text-slate-400">
                      #{idx + 1}
                    </span>
                    <span>{car.icon}</span>
                    {(isCurrent || isPassed) && (
                      <span className="absolute top-1 right-1.5 w-4 h-4 rounded-full bg-cyan-500/25 border border-cyan-400/50 text-cyan-200 flex items-center justify-center">
                        <Check className="w-2.5 h-2.5" />
                      </span>
                    )}
                    {isLockedFuture && (
                      <span className="absolute top-1 right-1.5 w-4 h-4 rounded-full bg-slate-900 border border-slate-700 text-slate-500 flex items-center justify-center">
                        <Lock className="w-2.5 h-2.5" />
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
                    <div className="w-full min-h-[36px] px-2.5 rounded-xl bg-slate-900/90 border border-cyan-400/45 text-cyan-200 text-xs font-bold flex items-center justify-center gap-1">
                      <Check className="w-3.5 h-3.5 shrink-0" />
                      <span>{en ? 'In Garage' : 'В гараже'}</span>
                    </div>
                  ) : isPassed ? (
                    <div className="w-full min-h-[36px] px-2.5 rounded-xl bg-slate-900/70 border border-slate-800 text-slate-400 text-xs font-bold flex items-center justify-center gap-1">
                      <Check className="w-3.5 h-3.5 shrink-0" />
                      <span>{en ? 'Passed Stage' : 'Пройдено'}</span>
                    </div>
                  ) : isNext ? (
                    <button
                      type="button"
                      data-tour="shop-buy"
                      onClick={() => onBuyCar(car.id)}
                      className={`w-full min-h-[36px] px-2.5 rounded-xl border text-xs font-black font-mono-num transition active:scale-[0.97] ${
                        canAfford
                          ? 'bg-emerald-500 hover:bg-emerald-400 border-emerald-300/60 text-slate-950 shadow-[0_3px_12px_rgba(16,185,129,0.22)]'
                          : 'bg-slate-900/90 border-slate-700/80 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      ${car.price.toLocaleString('en-US')}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onBuyCar(car.id)}
                      className="w-full min-h-[38px] px-2 rounded-xl bg-slate-950 border border-slate-800/90 text-slate-500 text-[10px] font-bold flex items-center justify-center gap-1 truncate"
                    >
                      <Lock className="w-3 h-3 shrink-0" />
                      <span className="truncate">
                        {prevCar
                          ? en
                            ? `Need: ${prevCar.enName}`
                            : `Сначала: ${prevCar.ruName}`
                          : `$${car.price}`}
                      </span>
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Category 5: Clothes (Sequential 1..10 + Re-equip any owned outfit) */}
      {category === 'clothes' && (
        <div className="rounded-2xl bg-[#0c101b] border border-fuchsia-500/25 p-3 sm:p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-extrabold text-sm text-white">{t.clothesTitle}</span>
            <span className="text-fuchsia-300 font-semibold truncate">
              {activeCloth.icon} {en ? activeCloth.enName : activeCloth.ruName} ({maxClothIdx + 1}/{CLOTHES.length})
            </span>
          </div>

          <div className="text-[11px] text-slate-400">
            {en
              ? 'Outfits unlock in order. Stat bonuses always come from your highest unlocked tier, and you can freely wear any owned look.'
              : 'Одежда открывается по ступеням. Бонусы всегда работают от лучшего купленного образа, а надеть на героя можно любой открытый.'}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {CLOTHES.map((cloth, idx) => {
              const isOwned = ownedClothesSet.has(cloth.id);
              const isEquipped = state.clothingId === cloth.id;
              const isNext = idx === maxClothIdx + 1;
              const isLockedFuture = idx > maxClothIdx + 1;
              const prevCloth = idx > 0 ? CLOTHES[idx - 1] : null;
              const canAfford = cloth.price === 0 || state.balance >= cloth.price;
              const bonusLines = formatBonusLines(cloth.bonus, state.lang);

              return (
                <div
                  key={cloth.id}
                  className={`rounded-2xl bg-[#070a12] border p-2.5 flex flex-col gap-2 ${
                    isEquipped
                      ? 'border-fuchsia-400/60'
                      : isNext
                        ? 'border-amber-400/50 shadow-[0_0_16px_rgba(245,158,11,0.12)]'
                        : 'border-slate-800/90'
                  }`}
                >
                  <div
                    className={`relative h-10 rounded-xl border flex items-center justify-center text-xl ${
                      isEquipped
                        ? 'bg-gradient-to-br from-fuchsia-500/22 via-purple-500/12 to-slate-900 border-fuchsia-400/45'
                        : isLockedFuture
                          ? 'bg-slate-900/60 border-slate-800 opacity-60'
                          : 'bg-gradient-to-br from-fuchsia-500/16 via-purple-500/10 to-slate-900 border-fuchsia-400/25'
                    }`}
                  >
                    <span className="absolute top-1 left-2 text-[10px] font-mono-num font-bold text-slate-400">
                      #{idx + 1}
                    </span>
                    <span>{cloth.icon}</span>
                    {isOwned && (
                      <span className="absolute top-1 right-1.5 w-4 h-4 rounded-full bg-fuchsia-500/25 border border-fuchsia-400/50 text-fuchsia-300 flex items-center justify-center">
                        <Check className="w-2.5 h-2.5" />
                      </span>
                    )}
                    {isLockedFuture && (
                      <span className="absolute top-1 right-1.5 w-4 h-4 rounded-full bg-slate-900 border border-slate-700 text-slate-500 flex items-center justify-center">
                        <Lock className="w-2.5 h-2.5" />
                      </span>
                    )}
                  </div>

                  <div className="space-y-0.5">
                    <div className="font-extrabold text-xs text-white leading-snug">
                      {en ? cloth.enName : cloth.ruName}
                    </div>
                    <p className="text-[11px] text-slate-400 leading-snug">
                      {en ? cloth.enDesc : cloth.ruDesc}
                    </p>
                  </div>

                  <div className="mt-auto pt-1.5 border-t border-slate-800/70 space-y-0.5 text-[11px] font-mono-num font-semibold">
                    {bonusLines.length > 0 ? (
                      bonusLines.map((line) => (
                        <div key={line.text} className={`${TONE_CLASS[line.tone]} leading-snug`}>
                          {line.text}
                        </div>
                      ))
                    ) : (
                      <div className="text-slate-500">
                        {en ? 'Starter outfit' : 'Стартовый прикид'}
                      </div>
                    )}
                  </div>

                  {isEquipped ? (
                    <div className="w-full min-h-[36px] px-2.5 rounded-xl bg-slate-900/90 border border-fuchsia-400/45 text-fuchsia-200 text-xs font-bold flex items-center justify-center gap-1">
                      <Check className="w-3.5 h-3.5 shrink-0" />
                      <span>{en ? 'Equipped' : 'Надето'}</span>
                    </div>
                  ) : isOwned ? (
                    <button
                      type="button"
                      onClick={() => onEquipClothing(cloth.id)}
                      className="w-full min-h-[36px] px-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-bold transition active:scale-[0.97]"
                    >
                      {en ? 'Wear Outfit' : 'Надеть'}
                    </button>
                  ) : isNext ? (
                    <button
                      type="button"
                      data-tour="shop-buy"
                      onClick={() => onBuyClothing(cloth.id)}
                      className={`w-full min-h-[36px] px-2.5 rounded-xl border text-xs font-black font-mono-num transition active:scale-[0.97] ${
                        canAfford
                          ? 'bg-emerald-500 hover:bg-emerald-400 border-emerald-300/60 text-slate-950 shadow-[0_3px_12px_rgba(16,185,129,0.22)]'
                          : 'bg-slate-900/90 border-slate-700/80 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      ${cloth.price.toLocaleString('en-US')}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onBuyClothing(cloth.id)}
                      className="w-full min-h-[38px] px-2 rounded-xl bg-slate-950 border border-slate-800/90 text-slate-500 text-[10px] font-bold flex items-center justify-center gap-1 truncate"
                    >
                      <Lock className="w-3 h-3 shrink-0" />
                      <span className="truncate">
                        {prevCloth
                          ? en
                            ? `Need: ${prevCloth.enName}`
                            : `Сначала: ${prevCloth.ruName}`
                          : `$${cloth.price}`}
                      </span>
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
