import React, { useEffect, useState } from 'react';
import { Coffee, Wrench, Home, Car, Shirt, Check, Lock } from 'lucide-react';
import { CARS, CLOTHES, CONSUMABLES, HOUSING, I18N, UPGRADES } from '../data/gameData';
import { getStageArt } from '../data/stageArt';
import type { GameState } from '../types/game';
import { getShopBonuses, getStatusModifiers, getStoryPurchaseGate } from '../utils/gameEngine';
import { formatShopBonusChips, STAT_TEXT_CLASS, type StatChip } from '../utils/statChips';
import { VehicleCardIcon } from './VehicleArt';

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
  const [highlightedItemId, setHighlightedItemId] = useState<string | null>(null);

  const redirectToStoryItem = (targetCat: 'housing' | 'cars' | 'clothing', targetId?: string) => {
    setCategory(targetCat === 'clothing' ? 'clothes' : targetCat);
    if (targetId) {
      setHighlightedItemId(targetId);
      window.setTimeout(() => {
        const el = document.getElementById(`shop-item-${targetId}`);
        if (el && typeof el.scrollIntoView === 'function') {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }, 60);
    }
  };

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
              className={`min-h-[82px] sm:min-h-[88px] rounded-2xl border px-1 py-1.5 sm:p-2.5 flex flex-col items-center justify-center gap-1 sm:gap-1.5 transition active:scale-[0.97] ${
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
              <span className="text-[10px] sm:text-xs font-extrabold leading-tight text-center">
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
                    <div className="font-extrabold text-xs text-white leading-snug">
                      {en ? item.enName : item.ruName}
                    </div>
                    <p className="text-[11px] text-slate-400 leading-snug">
                      {en ? item.enDesc : item.ruDesc}
                    </p>
                  </div>
                  <div className="mt-auto pt-1 border-t border-slate-800/70 flex items-center justify-center gap-x-4 text-[11px] font-mono-num font-bold">
                    <span className="text-emerald-300">⚡ +{effFocus}</span>
                    <span className={effStress > 0 ? 'text-rose-400' : 'text-sky-300'}>
                      🧠 {effStress > 0 ? `+${effStress}` : effStress}
                    </span>
                  </div>
                  <button
                    type="button"
                    data-tour="shop-buy"
                    onClick={() => onBuyConsumable(item.id)}
                    className={`w-full min-h-[38px] px-2.5 rounded-xl border text-xs font-black font-mono-num transition active:scale-[0.97] ${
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
                const bonusChips = formatShopBonusChips(upg.bonus, state.lang);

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
                      <div className="font-extrabold text-xs text-white leading-snug">
                        {en ? upg.enName : upg.ruName}
                      </div>
                      <p className="text-[11px] text-slate-400 leading-snug">
                        {en ? upg.enDesc : upg.ruDesc}
                      </p>
                    </div>
                    <div className="mt-auto pt-1 border-t border-slate-800/70 flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 text-[11px] font-mono-num font-bold text-center">
                      {bonusChips.map((chip) => (
                        <span key={chip.text} className={`${STAT_TEXT_CLASS[chip.tone]} whitespace-nowrap`}>
                          {chip.text}
                        </span>
                      ))}
                    </div>
                    {owned ? (
                      <div className="w-full min-h-[38px] px-2.5 rounded-xl bg-slate-900/90 border border-emerald-500/35 text-emerald-300 text-xs font-bold flex items-center justify-center gap-1">
                        <Check className="w-3.5 h-3.5 shrink-0" />
                        <span>{t.ownedBadge}</span>
                      </div>
                    ) : (
                      <button
                        type="button"
                        data-tour="shop-buy"
                        onClick={() => onBuyUpgrade(upg.id)}
                        className={`w-full min-h-[38px] px-2.5 rounded-xl border text-xs font-black font-mono-num transition active:scale-[0.97] ${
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
              ? 'Housing and vehicles alternate in story order (#2 Moped → #2 Basement → #3 Hatchback → #3 Dorm...).'
              : 'Жильё и транспорт открываются по очереди глав сюжета (сначала #2 Мопед → затем #2 Подвал → #3 Хэтчбек → #3 Общага...).'}
          </div>

          {activeHomeIdx + 1 < HOUSING.length && activeCarIdx <= activeHomeIdx && (
            <button
              type="button"
              onClick={() =>
                redirectToStoryItem('cars', CARS[activeCarIdx + 1]?.id)
              }
              className="w-full rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/50 px-3 py-2 flex items-center justify-between gap-2 text-left text-xs text-amber-100 transition active:scale-[0.99]"
            >
              <span>
                {CARS[activeCarIdx + 1]?.icon}{' '}
                {en
                  ? `Next by story order: Vehicle #${activeCarIdx + 2} "${CARS[activeCarIdx + 1]?.enName}" ($${CARS[activeCarIdx + 1]?.price.toLocaleString('en-US')})`
                  : `Следующий шаг по сюжету: машина #${activeCarIdx + 2} «${CARS[activeCarIdx + 1]?.ruName}» ($${CARS[activeCarIdx + 1]?.price.toLocaleString('en-US')})`}
              </span>
              <span className="font-extrabold text-amber-300 shrink-0">
                {en ? 'Go to Cars →' : 'К машинам →'}
              </span>
            </button>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {HOUSING.map((home, idx) => {
              const isCurrent = activeHomeIdx === idx;
              const isPassed = idx < activeHomeIdx;
              const isNext = idx === activeHomeIdx + 1;
              const isLockedFuture = idx > activeHomeIdx + 1;
              const gate = getStoryPurchaseGate(state, 'housing', home.id);
              const isHighlighted = highlightedItemId === home.id;
              const canAfford = home.price === 0 || state.balance >= home.price;
              const bonusChips: StatChip[] = [
                ...formatShopBonusChips(home.bonus, state.lang),
                {
                  text: `💳 $${home.bankLoanLimit.toLocaleString('en-US')}`,
                  tone: 'amber',
                },
                {
                  text: en ? `📋 ${home.maxLimitOrders} lim.` : `📋 ${home.maxLimitOrders} лим.`,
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
                  id={`shop-item-${home.id}`}
                  className={`rounded-2xl bg-[#070a12] border p-2.5 flex flex-col gap-2 transition ${
                    isHighlighted
                      ? 'border-emerald-400 ring-2 ring-emerald-400/50 shadow-[0_0_20px_rgba(16,185,129,0.28)]'
                      : isCurrent
                        ? 'border-sky-400/60'
                        : gate.allowed
                          ? 'border-emerald-400/55 shadow-[0_0_16px_rgba(16,185,129,0.14)]'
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
                    {!isCurrent && !isPassed && !gate.allowed && (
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
                  <div className="mt-auto pt-1.5 border-t border-slate-800/70 flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 text-[11px] font-mono-num font-bold text-center">
                    {bonusChips.map((chip) => (
                      <span key={chip.text} className={`${STAT_TEXT_CLASS[chip.tone]} whitespace-nowrap`}>
                        {chip.text}
                      </span>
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
                  ) : gate.allowed ? (
                    <button
                      type="button"
                      data-tour="shop-buy"
                      onClick={() => onBuyHousing(home.id)}
                      className={`w-full min-h-[38px] px-2.5 rounded-xl border text-xs font-black font-mono-num transition active:scale-[0.97] ${
                        canAfford
                          ? 'bg-emerald-500 hover:bg-emerald-400 border-emerald-300/60 text-slate-950 shadow-[0_3px_12px_rgba(16,185,129,0.22)]'
                          : 'bg-slate-900/90 border-slate-700/80 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      ${home.price.toLocaleString('en-US')}
                    </button>
                  ) : gate.status === 'blocked_by_other_category' ? (
                    <button
                      type="button"
                      onClick={() =>
                        redirectToStoryItem(gate.redirectCategory || 'cars', gate.requiredId)
                      }
                      className="w-full min-h-[38px] px-2 py-1 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/60 text-amber-200 text-[10px] font-extrabold leading-tight flex items-center justify-center gap-1 text-center transition active:scale-[0.97]"
                    >
                      <span>{gate.requiredIcon}</span>
                      <span>
                        {en
                          ? `Story: Buy Car #${gate.requiredStepNum} "${gate.requiredNameEn}" →`
                          : `По сюжету: к машине #${gate.requiredStepNum} «${gate.requiredNameRu}» →`}
                      </span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => redirectToStoryItem('housing', gate.requiredId)}
                      className="w-full min-h-[38px] px-2 py-1 rounded-xl bg-slate-950 border border-slate-800/90 text-slate-400 text-[10px] font-bold leading-tight flex items-center justify-center gap-1 text-center"
                    >
                      <Lock className="w-3 h-3 shrink-0" />
                      <span>
                        {gate.requiredNameRu
                          ? en
                            ? `Need #${gate.requiredStepNum}: ${gate.requiredNameEn}`
                            : `Сначала #${gate.requiredStepNum}: ${gate.requiredNameRu}`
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

      {/* Category 4: Cars (Sequential 1..8 interleaved with Housing by Story Order) */}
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
              ? 'Vehicles alternate with housing in story chapter order (#2 Moped → #2 Basement → #3 Hatchback → #3 Dorm...).'
              : 'Машины чередуются с покупкой жилья по сюжету (#2 Мопед → #2 Подвал → #3 Хэтчбек → #3 Общага...) и паркуются на главной.'}
          </div>

          {activeCarIdx + 1 < CARS.length && activeHomeIdx < activeCarIdx && (
            <button
              type="button"
              onClick={() =>
                redirectToStoryItem('housing', HOUSING[activeHomeIdx + 1]?.id)
              }
              className="w-full rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/50 px-3 py-2 flex items-center justify-between gap-2 text-left text-xs text-amber-100 transition active:scale-[0.99]"
            >
              <span>
                {HOUSING[activeHomeIdx + 1]?.icon}{' '}
                {en
                  ? `Next by story order: Housing #${activeHomeIdx + 2} "${HOUSING[activeHomeIdx + 1]?.enName}" ($${HOUSING[activeHomeIdx + 1]?.price.toLocaleString('en-US')})`
                  : `Следующий шаг по сюжету: жильё #${activeHomeIdx + 2} «${HOUSING[activeHomeIdx + 1]?.ruName}» ($${HOUSING[activeHomeIdx + 1]?.price.toLocaleString('en-US')})`}
              </span>
              <span className="font-extrabold text-amber-300 shrink-0">
                {en ? 'Go to Housing →' : 'К жилью →'}
              </span>
            </button>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {CARS.map((car, idx) => {
              const isCurrent = activeCarIdx === idx;
              const isPassed = idx < activeCarIdx;
              const isNext = idx === activeCarIdx + 1;
              const isLockedFuture = idx > activeCarIdx + 1;
              const gate = getStoryPurchaseGate(state, 'car', car.id);
              const isHighlighted = highlightedItemId === car.id;
              const canAfford = car.price === 0 || state.balance >= car.price;
              const bonusChips: StatChip[] = [
                ...formatShopBonusChips(car.bonus, state.lang),
                {
                  text: car.weeklyUpkeep > 0 ? `💸 -$${car.weeklyUpkeep}/${wkLabel}` : `💸 $0/${wkLabel}`,
                  tone: 'slate',
                },
              ];

              return (
                <div
                  key={car.id}
                  id={`shop-item-${car.id}`}
                  className={`rounded-2xl bg-[#070a12] border p-2.5 flex flex-col gap-2 transition ${
                    isHighlighted
                      ? 'border-emerald-400 ring-2 ring-emerald-400/50 shadow-[0_0_20px_rgba(16,185,129,0.28)]'
                      : isCurrent
                        ? 'border-emerald-400/60'
                        : gate.allowed
                          ? 'border-emerald-400/55 shadow-[0_0_16px_rgba(16,185,129,0.14)]'
                          : isNext
                            ? 'border-amber-400/50 shadow-[0_0_16px_rgba(245,158,11,0.12)]'
                            : 'border-slate-800/90'
                  }`}
                >
                  <div
                    className={`relative h-[76px] rounded-xl border overflow-hidden flex items-center justify-center px-2 pt-2.5 pb-1 ${
                      isCurrent
                        ? 'bg-gradient-to-b from-cyan-500/20 via-sky-900/20 to-[#050811] border-cyan-400/50 shadow-[inset_0_1px_12px_rgba(34,211,238,0.16)]'
                        : isNext
                          ? 'bg-gradient-to-b from-amber-500/16 via-slate-900/75 to-[#050811] border-amber-400/35'
                          : isLockedFuture
                            ? 'bg-gradient-to-b from-slate-900/80 to-[#05070e] border-slate-800/90 opacity-65'
                            : 'bg-gradient-to-b from-cyan-500/12 via-slate-900/70 to-[#050811] border-cyan-400/25'
                    }`}
                  >
                    {/* Subtle showroom floor highlight */}
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-3 bottom-1.5 h-2 rounded-full bg-cyan-400/12 blur-[4px]"
                    />
                    <span className="absolute top-1.5 left-2 z-10 text-[10px] font-mono-num font-bold text-slate-300/90">
                      #{idx + 1}
                    </span>
                    <VehicleCardIcon
                      carId={car.id}
                      className={`w-full h-full max-w-[148px] drop-shadow-[0_4px_8px_rgba(0,0,0,0.55)] ${
                        isLockedFuture ? 'saturate-50' : ''
                      }`}
                    />
                    {(isCurrent || isPassed) && (
                      <span className="absolute top-1.5 right-1.5 z-10 w-4 h-4 rounded-full bg-cyan-500/25 border border-cyan-400/50 text-cyan-200 flex items-center justify-center">
                        <Check className="w-2.5 h-2.5" />
                      </span>
                    )}
                    {!isCurrent && !isPassed && !gate.allowed && (
                      <span className="absolute top-1.5 right-1.5 z-10 w-4 h-4 rounded-full bg-slate-900 border border-slate-700 text-slate-500 flex items-center justify-center">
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
                  <div className="mt-auto pt-1.5 border-t border-slate-800/70 flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 text-[11px] font-mono-num font-bold text-center">
                    {bonusChips.map((chip) => (
                      <span key={chip.text} className={`${STAT_TEXT_CLASS[chip.tone]} whitespace-nowrap`}>
                        {chip.text}
                      </span>
                    ))}
                  </div>
                  {isCurrent ? (
                    <div className="w-full min-h-[38px] px-2.5 rounded-xl bg-slate-900/90 border border-cyan-400/45 text-cyan-200 text-xs font-bold flex items-center justify-center gap-1">
                      <Check className="w-3.5 h-3.5 shrink-0" />
                      <span>{en ? 'In Garage' : 'В гараже'}</span>
                    </div>
                  ) : isPassed ? (
                    <div className="w-full min-h-[38px] px-2.5 rounded-xl bg-slate-900/70 border border-slate-800 text-slate-400 text-xs font-bold flex items-center justify-center gap-1">
                      <Check className="w-3.5 h-3.5 shrink-0" />
                      <span>{en ? 'Passed Stage' : 'Пройдено'}</span>
                    </div>
                  ) : gate.allowed ? (
                    <button
                      type="button"
                      data-tour="shop-buy"
                      onClick={() => onBuyCar(car.id)}
                      className={`w-full min-h-[38px] px-2.5 rounded-xl border text-xs font-black font-mono-num transition active:scale-[0.97] ${
                        canAfford
                          ? 'bg-emerald-500 hover:bg-emerald-400 border-emerald-300/60 text-slate-950 shadow-[0_3px_12px_rgba(16,185,129,0.22)]'
                          : 'bg-slate-900/90 border-slate-700/80 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      ${car.price.toLocaleString('en-US')}
                    </button>
                  ) : gate.status === 'blocked_by_other_category' ? (
                    <button
                      type="button"
                      onClick={() =>
                        redirectToStoryItem(gate.redirectCategory || 'housing', gate.requiredId)
                      }
                      className="w-full min-h-[38px] px-2 py-1 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/60 text-amber-200 text-[10px] font-extrabold leading-tight flex items-center justify-center gap-1 text-center transition active:scale-[0.97]"
                    >
                      <span>{gate.requiredIcon}</span>
                      <span>
                        {en
                          ? `Story: Buy Home #${gate.requiredStepNum} "${gate.requiredNameEn}" →`
                          : `По сюжету: к жилью #${gate.requiredStepNum} «${gate.requiredNameRu}» →`}
                      </span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => redirectToStoryItem('cars', gate.requiredId)}
                      className="w-full min-h-[38px] px-2 py-1 rounded-xl bg-slate-950 border border-slate-800/90 text-slate-400 text-[10px] font-bold leading-tight flex items-center justify-center gap-1 text-center"
                    >
                      <Lock className="w-3 h-3 shrink-0" />
                      <span>
                        {gate.requiredNameRu
                          ? en
                            ? `Need #${gate.requiredStepNum}: ${gate.requiredNameEn}`
                            : `Сначала #${gate.requiredStepNum}: ${gate.requiredNameRu}`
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
              const gate = getStoryPurchaseGate(state, 'clothing', cloth.id);
              const isHighlighted = highlightedItemId === cloth.id;
              const prevCloth = idx > 0 ? CLOTHES[idx - 1] : null;
              const canAfford = cloth.price === 0 || state.balance >= cloth.price;
              const bonusChips = formatShopBonusChips(cloth.bonus, state.lang);

              return (
                <div
                  key={cloth.id}
                  id={`shop-item-${cloth.id}`}
                  className={`rounded-2xl bg-[#070a12] border p-2.5 flex flex-col gap-2 transition ${
                    isHighlighted
                      ? 'border-amber-400 ring-2 ring-amber-400/50 shadow-[0_0_20px_rgba(245,158,11,0.28)]'
                      : isEquipped
                        ? 'border-fuchsia-400/60'
                        : gate.allowed && isNext
                          ? 'border-emerald-400/55 shadow-[0_0_16px_rgba(16,185,129,0.14)]'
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
                    {!isOwned && !gate.allowed && (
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

                  <div className="mt-auto pt-1.5 border-t border-slate-800/70 flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 text-[11px] font-mono-num font-bold text-center">
                    {bonusChips.length > 0 ? (
                      bonusChips.map((chip) => (
                        <span key={chip.text} className={`${STAT_TEXT_CLASS[chip.tone]} whitespace-nowrap`}>
                          {chip.text}
                        </span>
                      ))
                    ) : (
                      <span className="text-slate-500 font-semibold">
                        {en ? 'Starter outfit' : 'Стартовый прикид'}
                      </span>
                    )}
                  </div>

                  {isEquipped ? (
                    <div className="w-full min-h-[38px] px-2.5 rounded-xl bg-slate-900/90 border border-fuchsia-400/45 text-fuchsia-200 text-xs font-bold flex items-center justify-center gap-1">
                      <Check className="w-3.5 h-3.5 shrink-0" />
                      <span>{en ? 'Equipped' : 'Надето'}</span>
                    </div>
                  ) : isOwned ? (
                    <button
                      type="button"
                      onClick={() => onEquipClothing(cloth.id)}
                      className="w-full min-h-[38px] px-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-bold transition active:scale-[0.97]"
                    >
                      {en ? 'Wear Outfit' : 'Надеть'}
                    </button>
                  ) : gate.allowed ? (
                    <button
                      type="button"
                      data-tour="shop-buy"
                      onClick={() => onBuyClothing(cloth.id)}
                      className={`w-full min-h-[38px] px-2.5 rounded-xl border text-xs font-black font-mono-num transition active:scale-[0.97] ${
                        canAfford
                          ? 'bg-emerald-500 hover:bg-emerald-400 border-emerald-300/60 text-slate-950 shadow-[0_3px_12px_rgba(16,185,129,0.22)]'
                          : 'bg-slate-900/90 border-slate-700/80 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      ${cloth.price.toLocaleString('en-US')}
                    </button>
                  ) : gate.status === 'blocked_by_other_category' ? (
                    <button
                      type="button"
                      onClick={() =>
                        redirectToStoryItem(gate.redirectCategory || 'cars', gate.requiredId)
                      }
                      className="w-full min-h-[38px] px-2 py-1 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/60 text-amber-200 text-[10px] font-extrabold leading-tight flex items-center justify-center gap-1 text-center transition active:scale-[0.97]"
                    >
                      <span>{gate.requiredIcon}</span>
                      <span>
                        {en
                          ? `Story: Need ${gate.redirectCategory === 'cars' ? 'Ride' : 'Home'} "${gate.requiredNameEn}" →`
                          : `По сюжету: к ${gate.redirectCategory === 'cars' ? 'машине' : 'жилью'} «${gate.requiredNameRu}» →`}
                      </span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => redirectToStoryItem('clothing', gate.requiredId)}
                      className="w-full min-h-[38px] px-2 py-1 rounded-xl bg-slate-950 border border-slate-800/90 text-slate-400 text-[10px] font-bold leading-tight flex items-center justify-center gap-1 text-center"
                    >
                      <Lock className="w-3 h-3 shrink-0" />
                      <span>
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
