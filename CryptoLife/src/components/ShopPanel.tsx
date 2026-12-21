import React, { useEffect, useState } from 'react';
import { Coffee, Wrench, Home, Car, Shirt, Check, Lock } from 'lucide-react';
import { CARS, CLOTHES, CONSUMABLES, HOUSING, I18N, UPGRADES } from '../data/gameData';
import { getStageArt } from '../data/stageArt';
import type { GameState } from '../types/game';
import type { SoundKind } from '../utils/soundFx';
import { getShopBonuses, getStatusModifiers, getStoryPurchaseGate } from '../utils/gameEngine';
import { formatShopBonusChips, STAT_TEXT_CLASS, type StatChip } from '../utils/statChips';
import { VehicleCardIcon } from './VehicleArt';
import { ClothingItemArt } from './art/ClothingItemArt';
import { ConsumableItemArt } from './art/ConsumableItemArt';
import { UpgradeItemArt } from './art/UpgradeItemArt';
import { InfoNotePopover } from './InfoNotePopover';
import { EnergyIcon, MentalIcon } from './HudIcons';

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
  playSfx?: (kind: SoundKind) => void;
}

const ShopPanelInner: React.FC<ShopPanelProps> = ({
  state,
  requestedCategory,
  onBuyConsumable,
  onBuyUpgrade,
  onBuyHousing,
  onBuyCar,
  onBuyClothing,
  onEquipClothing,
  playSfx,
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

  const canBuyByCategory: Partial<Record<ShopCategory, boolean>> = {
    upgrades: UPGRADES.some((u) => !state.upgrades[u.id] && state.balance >= u.price),
    housing: HOUSING.some(
      (h, i) =>
        i > activeHomeIdx &&
        h.price > 0 &&
        state.balance >= h.price &&
        getStoryPurchaseGate(state, 'housing', h.id).allowed,
    ),
    cars: CARS.some(
      (c, i) =>
        i > activeCarIdx &&
        c.price > 0 &&
        state.balance >= c.price &&
        getStoryPurchaseGate(state, 'car', c.id).allowed,
    ),
    clothes: CLOTHES.some(
      (cl) =>
        !ownedClothesSet.has(cl.id) &&
        cl.price > 0 &&
        state.balance >= cl.price &&
        getStoryPurchaseGate(state, 'clothing', cl.id).allowed,
    ),
  };

  const isStatusCategory = category === 'housing' || category === 'cars' || category === 'clothes';
  const canBuyStatus = Boolean(
    canBuyByCategory.housing || canBuyByCategory.cars || canBuyByCategory.clothes
  );
  const statusSubtabs: Array<{
    id: 'housing' | 'cars' | 'clothes';
    label: string;
    icon: React.ReactNode;
  }> = [
    {
      id: 'housing',
      label: t.shopTabHousing,
      icon: <Home className="w-3.5 h-3.5 shrink-0" />,
    },
    {
      id: 'cars',
      label: t.shopTabCars,
      icon: <Car className="w-3.5 h-3.5 shrink-0" />,
    },
    {
      id: 'clothes',
      label: en ? 'Style' : 'Стиль',
      icon: <Shirt className="w-3.5 h-3.5 shrink-0" />,
    },
  ];

  const topGroups: Array<{
    id: 'consumables' | 'upgrades' | 'status';
    label: string;
    icon: React.ReactNode;
    active: boolean;
    canBuy: boolean;
    onClick: () => void;
  }> = [
    {
      id: 'consumables',
      label: t.shopTabTone,
      icon: <Coffee className="w-4 h-4 shrink-0" />,
      active: category === 'consumables',
      canBuy: Boolean(canBuyByCategory.consumables),
      onClick: () => {
        playSfx?.('nav');
        setCategory('consumables');
      },
    },
    {
      id: 'upgrades',
      label: en ? 'Upgrades' : 'Апгрейды',
      icon: <Wrench className="w-4 h-4 shrink-0" />,
      active: category === 'upgrades',
      canBuy: Boolean(canBuyByCategory.upgrades),
      onClick: () => {
        playSfx?.('nav');
        setCategory('upgrades');
      },
    },
    {
      id: 'status',
      label: en ? 'Status' : 'Статус',
      icon: <Home className="w-4 h-4 shrink-0" />,
      active: isStatusCategory,
      canBuy: canBuyStatus,
      onClick: () => {
        playSfx?.('nav');
        if (!isStatusCategory) {
          if (canBuyByCategory.housing) setCategory('housing');
          else if (canBuyByCategory.cars) setCategory('cars');
          else if (canBuyByCategory.clothes) setCategory('clothes');
          else setCategory('housing');
        }
      },
    },
  ];

  const wkLabel = en ? 'wk' : 'нед';

  return (
    <div className="screen-enter space-y-2.5">
      {/* Clean 3-Group Shop Filter Tray (visually nested under City underline tabs) */}
      <div
        className="grid grid-cols-3 gap-0.5 p-0.5 rounded-xl bg-[#070a12] ring-1 ring-slate-800/80"
        data-tour="shop-tabs"
      >
        {topGroups.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={item.onClick}
            aria-pressed={item.active}
            className={`relative min-h-[36px] px-2 py-1 rounded-lg flex items-center justify-center gap-1.5 transition active:scale-[0.97] whitespace-nowrap ${
              item.active
                ? 'bg-emerald-500/20 text-emerald-50 ring-1 ring-emerald-400/60 shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]'
                : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/50'
            }`}
          >
            {item.canBuy && (
              <span
                aria-label={en ? 'Affordable item ready' : 'Хватает на покупку'}
                className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-emerald-400 shadow-[0_0_6px_rgba(16,185,129,0.8)]"
              />
            )}
            {item.icon}
            <span className="text-xs font-extrabold leading-none truncate">
              {item.label}
            </span>
          </button>
        ))}
      </div>

      {/* Inline 3-way sub-filter when viewing Status (Housing | Cars | Style) */}
      {isStatusCategory && (
        <div className="grid grid-cols-3 gap-0.5 p-0.5 rounded-xl bg-[#070a12] ring-1 ring-slate-800/80">
          {statusSubtabs.map((sub) => {
            const active = category === sub.id;
            const canBuyHere = Boolean(canBuyByCategory[sub.id]);
            return (
              <button
                key={sub.id}
                type="button"
                onClick={() => {
                  playSfx?.('nav');
                  setCategory(sub.id);
                }}
                aria-pressed={active}
                className={`relative min-h-[32px] px-2 rounded-lg text-xs flex items-center justify-center gap-1.5 transition active:scale-95 whitespace-nowrap ${
                  active
                    ? 'bg-sky-500/20 text-sky-50 font-bold ring-1 ring-sky-400/60 shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/50 font-semibold'
                }`}
              >
                {canBuyHere && (
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
                )}
                {sub.icon}
                <span className="truncate">{sub.label}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Category 1: Consumables */}
      {category === 'consumables' && (
        <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3 sm:p-3.5 space-y-2.5">
          <div className="-mx-3 sm:-mx-3.5 -mt-3 sm:-mt-3.5 px-3 sm:px-3.5 py-2.5 bg-emerald-500/[0.06] border-b border-emerald-400/20 rounded-t-2xl flex items-center justify-between gap-2 min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-6 h-6 rounded-lg bg-emerald-500/15 text-emerald-300 flex items-center justify-center shrink-0">
                <Coffee className="w-3.5 h-3.5" />
              </span>
              <span className="font-bold text-[13px] text-emerald-200 tracking-tight truncate min-w-0">
                {t.consumablesTitle}
              </span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <div className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-[#070a12] border border-slate-800/80 font-mono-num text-[11px] whitespace-nowrap shrink-0">
                <span className="inline-flex items-center gap-1 text-emerald-300 font-extrabold whitespace-nowrap">
                  <EnergyIcon className="w-3.5 h-3.5 shrink-0" />
                  <span>{Math.round(state.focus)}/{m.maxFocus}</span>
                </span>
                <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
                <span className="inline-flex items-center gap-1 text-sky-300 font-extrabold whitespace-nowrap">
                  <MentalIcon className="w-3.5 h-3.5 shrink-0" />
                  <span>{Math.max(0, Math.min(m.maxStress, Math.round(state.stress)))}/{m.maxStress}</span>
                </span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {CONSUMABLES.map((item) => {
              const effFocus = Math.max(1, Math.round((item.focusGain + sb.foodFocusBonus) * m.recoveryMult));
              const effStress =
                item.stressGain < 0
                  ? Math.min(-1, Math.round((item.stressGain - sb.foodStressRelief) * m.recoveryMult))
                  : Math.max(0, Math.round(item.stressGain * sb.stressMult * m.stressGainMult));
              const displayCalm = -effStress;
              const canAfford = state.balance >= item.price;

              return (
                <div
                  key={item.id}
                  className="card-hover-lift rounded-2xl bg-[#070a12] border border-slate-800/90 hover:border-slate-700/90 p-2 flex flex-col gap-1.5"
                >
                  <div className="relative h-14 rounded-xl overflow-hidden bg-gradient-to-br from-emerald-500/12 via-emerald-950/28 to-[#070b14] border border-emerald-500/20 flex items-center justify-center">
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_50%,rgba(52,211,153,0.16),transparent_62%)]"
                    />
                    <ConsumableItemArt
                      itemId={item.id}
                      className="relative w-11 h-11 drop-shadow-[0_3px_6px_rgba(0,0,0,0.5)]"
                    />
                    <div className="absolute top-1.5 right-1.5 z-10">
                      <InfoNotePopover
                        title={`${item.icon} ${en ? item.enName : item.ruName}`}
                        body={en ? item.enDesc : item.ruDesc}
                        tip={`⚡ +${effFocus} | 🧠 ${displayCalm > 0 ? `+${displayCalm}` : displayCalm}`}
                        ariaLabel={en ? item.enName : item.ruName}
                        tone="amber"
                      />
                    </div>
                  </div>
                  <div className="min-h-[30px] flex items-center justify-center text-center font-extrabold text-xs text-white leading-snug">
                    {en ? item.enName : item.ruName}
                  </div>
                  <div className="mt-auto pt-1 border-t border-slate-800/70 flex items-center justify-center gap-x-3 text-[11px] font-mono-num font-bold">
                    <span className="inline-flex items-center gap-1 text-emerald-300">
                      <EnergyIcon className="w-3.5 h-3.5 shrink-0" />
                      <span>+{effFocus}</span>
                    </span>
                    <span className={`inline-flex items-center gap-1 ${displayCalm < 0 ? 'text-rose-400' : 'text-sky-300'}`}>
                      <MentalIcon className="w-3.5 h-3.5 shrink-0" />
                      <span>{displayCalm > 0 ? `+${displayCalm}` : displayCalm}</span>
                    </span>
                  </div>
                  <button
                    type="button"
                    data-tour="shop-buy"
                    onClick={() => onBuyConsumable(item.id)}
                    className={`w-full min-h-[40px] px-2.5 rounded-xl border text-xs font-black font-mono-num transition active:scale-[0.97] ${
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
          <div className="-mx-3 sm:-mx-3.5 -mt-3 sm:-mt-3.5 px-3 sm:px-3.5 py-2.5 bg-indigo-500/[0.06] border-b border-indigo-400/20 rounded-t-2xl flex items-center justify-between gap-2 min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-6 h-6 rounded-lg bg-indigo-500/15 text-indigo-300 flex items-center justify-center shrink-0">
                <Wrench className="w-3.5 h-3.5" />
              </span>
              <span className="font-bold text-[13px] text-indigo-200 tracking-tight truncate">{t.upgradesTitle}</span>
              <span className="text-[11px] text-indigo-300/80 font-mono-num font-semibold shrink-0">
                {ownedCount}/{UPGRADES.length}
              </span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <div className="inline-flex p-0.5 rounded-lg bg-[#070a12] ring-1 ring-slate-800/80">
                <button
                  type="button"
                  onClick={() => {
                    playSfx?.('click');
                    setUpgradeFilter('avail');
                  }}
                  className={`h-7 px-2.5 rounded-md text-[11px] transition ${
                    upgradeFilter === 'avail'
                      ? 'bg-indigo-500/20 text-indigo-50 font-bold ring-1 ring-indigo-400/60 shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]'
                      : 'text-slate-400 hover:text-slate-100 font-semibold'
                  }`}
                >
                  {t.shopFilterAvail} ({UPGRADES.length - ownedCount})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    playSfx?.('click');
                    setUpgradeFilter('all');
                  }}
                  className={`h-7 px-2.5 rounded-md text-[11px] transition ${
                    upgradeFilter === 'all'
                      ? 'bg-indigo-500/20 text-indigo-50 font-bold ring-1 ring-indigo-400/60 shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]'
                      : 'text-slate-400 hover:text-slate-100 font-semibold'
                  }`}
                >
                  {t.shopFilterAll}
                </button>
              </div>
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
                const bonusChips: StatChip[] = [
                  ...formatShopBonusChips(upg.bonus, state.lang),
                  ...(upg.id === 'terminal_v3'
                    ? [{ text: en ? '🛡️ Spot TP/SL' : '🛡️ Спот TP/SL', tone: 'emerald' as const }]
                    : []),
                ];

                return (
                  <div
                    key={upg.id}
                    className={`card-hover-lift rounded-2xl border p-2 flex flex-col gap-1.5 ${
                      owned
                        ? 'bg-[#070a12]/80 border-emerald-500/25 opacity-75'
                        : canAfford
                          ? 'bg-[#070a12] border-emerald-400/40'
                          : 'bg-[#070a12] border-slate-800/90'
                    }`}
                  >
                    <div
                      className={`relative h-14 rounded-xl overflow-hidden border flex items-center justify-center ${
                        owned
                          ? 'bg-gradient-to-br from-emerald-500/14 via-emerald-950/25 to-[#070b14] border-emerald-400/30'
                          : 'bg-gradient-to-br from-indigo-500/12 via-indigo-950/28 to-[#070b14] border-indigo-500/20'
                      }`}
                    >
                      <div
                        aria-hidden="true"
                        className={`pointer-events-none absolute inset-0 ${
                          owned
                            ? 'bg-[radial-gradient(circle_at_50%_50%,rgba(52,211,153,0.16),transparent_62%)]'
                            : 'bg-[radial-gradient(circle_at_50%_50%,rgba(129,140,248,0.16),transparent_62%)]'
                        }`}
                      />
                      <UpgradeItemArt
                        itemId={upg.id}
                        className="relative w-11 h-11 drop-shadow-[0_3px_6px_rgba(0,0,0,0.5)]"
                      />
                      <div className="absolute top-1.5 left-1.5 z-10">
                        <InfoNotePopover
                          title={`${upg.icon} ${en ? upg.enName : upg.ruName}`}
                          body={en ? upg.enDesc : upg.ruDesc}
                          tip={bonusChips.map((c) => c.text).join(' | ')}
                          ariaLabel={en ? upg.enName : upg.ruName}
                          tone={owned ? 'emerald' : 'amber'}
                        />
                      </div>
                      {owned && (
                        <span className="absolute top-1.5 right-1.5 w-4 h-4 rounded-full bg-emerald-500/25 border border-emerald-400/50 text-emerald-300 flex items-center justify-center">
                          <Check className="w-2.5 h-2.5" />
                        </span>
                      )}
                    </div>
                    <div className="min-h-[30px] flex items-center justify-center text-center font-extrabold text-xs text-white leading-snug">
                      {en ? upg.enName : upg.ruName}
                    </div>
                    <div className="mt-auto pt-1 border-t border-slate-800/70 flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 text-[11px] font-mono-num font-bold text-center">
                      {bonusChips.map((chip) => (
                        <span key={chip.text} className={`${STAT_TEXT_CLASS[chip.tone]} whitespace-nowrap`}>
                          {chip.text}
                        </span>
                      ))}
                    </div>
                    {owned ? (
                      <div className="w-full min-h-[40px] px-2.5 rounded-xl bg-slate-900/90 border border-emerald-500/35 text-emerald-300 text-xs font-bold flex items-center justify-center gap-1">
                        <Check className="w-3.5 h-3.5 shrink-0" />
                        <span>{t.ownedBadge}</span>
                      </div>
                    ) : (
                      <button
                        type="button"
                        data-tour="shop-buy"
                        onClick={() => onBuyUpgrade(upg.id)}
                        className={`w-full min-h-[40px] px-2.5 rounded-xl border text-xs font-black font-mono-num transition active:scale-[0.97] ${
                          canAfford
                            ? 'cta-sheen bg-emerald-500 hover:bg-emerald-400 border-emerald-300/60 text-slate-950 shadow-[0_3px_12px_rgba(16,185,129,0.22)]'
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

      {/* Story Subview: Housing (Sequential 1..8 — progression hints only on item buttons) */}
      {category === 'housing' && (
        <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 overflow-hidden">
          <div className="px-3 sm:px-3.5 py-2.5 bg-amber-500/[0.06] border-b border-amber-400/20 flex items-center justify-between gap-2 text-xs min-w-0">
            <span className="inline-flex items-center gap-2 font-bold text-[13px] text-amber-200 tracking-tight truncate min-w-0 shrink-0">
              <span className="w-6 h-6 rounded-lg bg-amber-500/15 border border-amber-400/30 text-amber-300 flex items-center justify-center shrink-0">
                <Home className="w-3.5 h-3.5" />
              </span>
              {t.housingTitle}
            </span>
            <span className="inline-flex items-center gap-1.5 text-amber-300 font-semibold text-xs truncate max-w-[180px] sm:max-w-none">
              <span className="truncate">{en ? activeHome.enName : activeHome.ruName}</span>
              <span className="text-slate-500 select-none" aria-hidden="true">|</span>
              <span className="font-mono-num text-amber-200/90 shrink-0">{activeHomeIdx + 1}/{HOUSING.length}</span>
            </span>
          </div>
          <div className="h-[2px] w-full bg-slate-900">
            <div
              className="h-full bg-gradient-to-r from-amber-500 to-yellow-300 transition-[width] duration-300"
              style={{ width: `${Math.round(((activeHomeIdx + 1) / HOUSING.length) * 100)}%` }}
            />
          </div>

          <div className="p-3 sm:p-3.5">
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
                ...(home.bankLoanLimit > 0
                  ? [
                      {
                        text: `💳 $${home.bankLoanLimit >= 1000 ? `${(home.bankLoanLimit / 1000).toFixed(0)}k` : home.bankLoanLimit}`,
                        tone: 'amber' as const,
                      },
                    ]
                  : []),
                ...(home.maxLimitOrders > 0
                  ? [
                      {
                        text: en ? `📋 ${home.maxLimitOrders} lim.` : `📋 ${home.maxLimitOrders} лим.`,
                        tone: 'indigo' as const,
                      },
                    ]
                  : []),
                {
                  text: `💸 -$${home.weeklyUpkeep}/${wkLabel}`,
                  tone: 'slate' as const,
                },
              ];

              return (
                <div
                  key={home.id}
                  id={`shop-item-${home.id}`}
                  className={`rounded-2xl border p-2.5 flex flex-col gap-2 transition ${
                    isHighlighted
                      ? 'bg-[#070a12] border-emerald-400 ring-2 ring-emerald-400/50 shadow-[0_0_20px_rgba(16,185,129,0.28)]'
                      : isCurrent
                        ? 'bg-[#070a12] border-sky-400/60'
                        : isPassed
                          ? 'bg-[#070a12]/70 border-slate-800/75 opacity-60 saturate-50'
                          : gate.allowed
                            ? 'bg-[#070a12] border-emerald-400/55 shadow-[0_0_16px_rgba(16,185,129,0.14)]'
                            : isNext
                              ? 'bg-[#070a12] border-amber-400/50 shadow-[0_0_16px_rgba(245,158,11,0.12)]'
                              : 'bg-[#070a12] border-slate-800/90'
                  }`}
                >
                  <div
                    className={`relative h-24 rounded-xl overflow-hidden border bg-gradient-to-br ${getStageArt(home.id).fallbackBg} ${
                      isCurrent ? 'border-sky-400/50' : isPassed ? 'border-slate-800/60' : 'border-amber-500/20'
                    }`}
                  >
                    {!failedHomeImgs[home.id] && (
                      <img
                        src={getStageArt(home.id).src}
                        alt={en ? home.enName : home.ruName}
                        loading="lazy"
                        decoding="async"
                        referrerPolicy="no-referrer"
                        onError={() => setFailedHomeImgs((prev) => ({ ...prev, [home.id]: true }))}
                        className={`w-full h-full object-cover object-center ${
                          isPassed || isLockedFuture ? 'opacity-45 grayscale-[45%]' : ''
                        }`}
                      />
                    )}
                    <div
                      className="absolute inset-0 bg-gradient-to-t from-[#070a12]/80 via-amber-950/15 to-amber-400/[0.08]"
                      aria-hidden="true"
                    />
                    <span className="absolute top-1.5 left-2 text-[10px] font-mono-num font-bold text-slate-200 bg-slate-950/75 px-1.5 py-0.5 rounded">
                      #{idx + 1}
                    </span>
                    {(isCurrent || isPassed) && (
                      <span className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-sky-500/35 sm:backdrop-blur-sm border border-sky-300/60 text-white flex items-center justify-center">
                        <Check className="w-3 h-3" />
                      </span>
                    )}
                    {!isCurrent && !isPassed && !gate.allowed && (
                      <span className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-slate-950/80 border border-slate-700 text-slate-400 flex items-center justify-center">
                        <Lock className="w-3 h-3" />
                      </span>
                    )}
                    <div className="absolute bottom-1.5 right-1.5 z-10">
                      <InfoNotePopover
                        title={`${home.icon} ${en ? home.enName : home.ruName}`}
                        body={en ? home.enDesc : home.ruDesc}
                        tip={bonusChips.map((c) => c.text).join(' | ')}
                        ariaLabel={en ? home.enName : home.ruName}
                        tone={isCurrent ? 'emerald' : 'amber'}
                      />
                    </div>
                  </div>
                  <div
                    className={`min-h-[28px] flex items-center justify-center text-center font-extrabold text-xs leading-tight px-0.5 ${
                      isPassed ? 'text-slate-400' : 'text-white'
                    }`}
                  >
                    {en ? home.enName : home.ruName}
                  </div>
                  <div className="mt-auto pt-1.5 border-t border-slate-800/70 flex flex-wrap items-center justify-center gap-1 text-[10px] font-mono-num font-bold text-center">
                    {bonusChips.map((chip) => (
                      <span key={chip.text} className={`${STAT_TEXT_CLASS[chip.tone]} whitespace-nowrap`}>
                        {chip.text}
                      </span>
                    ))}
                  </div>
                  {isCurrent ? (
                    <div className="w-full min-h-[36px] px-2 rounded-xl bg-sky-500/15 border border-sky-400/45 text-sky-200 text-xs font-bold flex items-center justify-center gap-1">
                      <Check className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{en ? 'Current Home' : 'Текущее жильё'}</span>
                    </div>
                  ) : isPassed ? (
                    <div className="w-full min-h-[36px] px-2 rounded-xl bg-slate-900/50 border border-slate-800/75 text-slate-500 text-xs font-bold flex items-center justify-center gap-1">
                      <Check className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{en ? 'Passed' : 'Пройдено'}</span>
                    </div>
                  ) : gate.allowed ? (
                    <button
                      type="button"
                      data-tour="shop-buy"
                      onClick={() => onBuyHousing(home.id)}
                      className={`w-full min-h-[40px] px-2 rounded-xl border text-xs font-black font-mono-num transition active:scale-[0.97] ${
                        canAfford
                          ? 'cta-sheen bg-emerald-500 hover:bg-emerald-400 border-emerald-300/60 text-slate-950 shadow-[0_3px_12px_rgba(16,185,129,0.22)]'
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
                      className="w-full min-h-[36px] px-2 py-1 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/60 text-amber-200 text-[10px] font-extrabold leading-tight flex items-center justify-center gap-1 text-center transition active:scale-[0.97] min-w-0"
                    >
                      <span className="shrink-0">{gate.requiredIcon}</span>
                      <span className="truncate">
                        {en
                          ? `Need: ${gate.requiredNameEn} →`
                          : `Сначала: ${gate.requiredNameRu} →`}
                      </span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => redirectToStoryItem('housing', gate.requiredId)}
                      className="w-full min-h-[36px] px-2 py-1 rounded-xl bg-slate-950 border border-slate-800/90 text-slate-400 text-[10px] font-bold leading-tight flex items-center justify-center gap-1 text-center min-w-0"
                    >
                      <Lock className="w-3 h-3 shrink-0 text-slate-500" />
                      <span className="truncate">
                        {gate.requiredNameRu
                          ? en
                            ? `Stage #${gate.requiredStepNum}: ${gate.requiredNameEn}`
                            : `Шаг #${gate.requiredStepNum}: ${gate.requiredNameRu}`
                          : `$${home.price.toLocaleString('en-US')}`}
                      </span>
                    </button>
                  )}
                </div>
              );
            })}
          </div>
          </div>
        </div>
      )}

      {/* Story Subview: Cars (Sequential 1..8 — progression hints only on item buttons) */}
      {category === 'cars' && (
        <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 overflow-hidden">
          <div className="px-3 sm:px-3.5 py-2.5 bg-cyan-500/[0.06] border-b border-cyan-400/20 flex items-center justify-between gap-2 text-xs min-w-0">
            <span className="inline-flex items-center gap-2 font-bold text-[13px] text-cyan-200 tracking-tight truncate min-w-0 shrink-0">
              <span className="w-6 h-6 rounded-lg bg-cyan-500/15 text-cyan-300 flex items-center justify-center shrink-0">
                <Car className="w-3.5 h-3.5" />
              </span>
              {t.carsTitle}
            </span>
            <span className="inline-flex items-center gap-1.5 text-cyan-300 font-semibold text-xs truncate max-w-[180px] sm:max-w-none">
              <span className="truncate">{en ? activeCar.enName : activeCar.ruName}</span>
              <span className="text-slate-500 select-none" aria-hidden="true">|</span>
              <span className="font-mono-num text-cyan-200/90 shrink-0">{activeCarIdx + 1}/{CARS.length}</span>
            </span>
          </div>
          <div className="h-[2px] w-full bg-slate-900">
            <div
              className="h-full bg-gradient-to-r from-cyan-500 to-sky-300 transition-[width] duration-300"
              style={{ width: `${Math.round(((activeCarIdx + 1) / CARS.length) * 100)}%` }}
            />
          </div>

          <div className="p-3 sm:p-3.5">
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
                  className={`rounded-2xl border p-2.5 flex flex-col gap-2 transition ${
                    isHighlighted
                      ? 'bg-[#070a12] border-emerald-400 ring-2 ring-emerald-400/50 shadow-[0_0_20px_rgba(16,185,129,0.28)]'
                      : isCurrent
                        ? 'bg-[#070a12] border-cyan-400/60'
                        : isPassed
                          ? 'bg-[#070a12]/70 border-slate-800/75 opacity-60 saturate-50'
                          : gate.allowed
                            ? 'bg-[#070a12] border-emerald-400/55 shadow-[0_0_16px_rgba(16,185,129,0.14)]'
                            : isNext
                              ? 'bg-[#070a12] border-amber-400/50 shadow-[0_0_16px_rgba(245,158,11,0.12)]'
                              : 'bg-[#070a12] border-slate-800/90'
                  }`}
                >
                  <div
                    className={`relative h-[88px] rounded-xl border overflow-hidden flex items-center justify-center px-2 pt-2.5 pb-1 ${
                      isCurrent
                        ? 'bg-gradient-to-b from-cyan-500/14 via-cyan-950/28 to-[#060912] border-cyan-400/45 shadow-[inset_0_1px_12px_rgba(34,211,238,0.12)]'
                        : isPassed
                          ? 'bg-slate-900/60 border-slate-800/70 opacity-65'
                          : isNext
                            ? 'bg-gradient-to-b from-amber-500/12 via-cyan-950/20 to-[#060912] border-amber-400/35'
                            : isLockedFuture
                              ? 'bg-gradient-to-b from-cyan-950/25 via-slate-900/75 to-[#05070e] border-slate-800/90 opacity-75'
                              : 'bg-gradient-to-b from-cyan-500/10 via-cyan-950/25 to-[#060912] border-cyan-500/20'
                    }`}
                  >
                    {/* Subtle showroom floor highlight */}
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-3 bottom-1.5 h-2 rounded-full bg-cyan-400/10 blur-[4px]"
                    />
                    <span className="absolute top-1.5 left-2 z-10 text-[10px] font-mono-num font-bold text-slate-300/90">
                      #{idx + 1}
                    </span>
                    <VehicleCardIcon
                      carId={car.id}
                      className={`w-full h-full max-w-[160px] drop-shadow-[0_4px_8px_rgba(0,0,0,0.55)] ${
                        isPassed || isLockedFuture ? 'opacity-65 saturate-50' : ''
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
                    <div className="absolute bottom-1.5 right-1.5 z-10">
                      <InfoNotePopover
                        title={`${car.icon} ${en ? car.enName : car.ruName}`}
                        body={en ? car.enDesc : car.ruDesc}
                        tip={bonusChips.map((c) => c.text).join(' | ')}
                        ariaLabel={en ? car.enName : car.ruName}
                        tone={isCurrent ? 'emerald' : 'amber'}
                      />
                    </div>
                  </div>
                  <div
                    className={`min-h-[30px] flex items-center justify-center text-center font-extrabold text-xs leading-snug ${
                      isPassed ? 'text-slate-400' : 'text-white'
                    }`}
                  >
                    {en ? car.enName : car.ruName}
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
                    <div className="w-full min-h-[38px] px-2.5 rounded-xl bg-slate-900/50 border border-slate-800/75 text-slate-500 text-xs font-bold flex items-center justify-center gap-1">
                      <Check className="w-3.5 h-3.5 shrink-0" />
                      <span>{en ? 'Passed Stage' : 'Пройдено'}</span>
                    </div>
                  ) : gate.allowed ? (
                    <button
                      type="button"
                      data-tour="shop-buy"
                      onClick={() => onBuyCar(car.id)}
                      className={`w-full min-h-[40px] px-2.5 rounded-xl border text-xs font-black font-mono-num transition active:scale-[0.97] ${
                        canAfford
                          ? 'cta-sheen bg-emerald-500 hover:bg-emerald-400 border-emerald-300/60 text-slate-950 shadow-[0_3px_12px_rgba(16,185,129,0.22)]'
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
                      className="w-full min-h-[36px] px-2 py-1 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/60 text-amber-200 text-[10px] font-extrabold leading-tight flex items-center justify-center gap-1 text-center transition active:scale-[0.97] min-w-0"
                    >
                      <span className="shrink-0">{gate.requiredIcon}</span>
                      <span className="truncate">
                        {en
                          ? `Need: ${gate.requiredNameEn} →`
                          : `Сначала: ${gate.requiredNameRu} →`}
                      </span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => redirectToStoryItem('cars', gate.requiredId)}
                      className="w-full min-h-[36px] px-2 py-1 rounded-xl bg-slate-950 border border-slate-800/90 text-slate-400 text-[10px] font-bold leading-tight flex items-center justify-center gap-1 text-center min-w-0"
                    >
                      <Lock className="w-3 h-3 shrink-0 text-slate-500" />
                      <span className="truncate">
                        {gate.requiredNameRu
                          ? en
                            ? `Stage #${gate.requiredStepNum}: ${gate.requiredNameEn}`
                            : `Шаг #${gate.requiredStepNum}: ${gate.requiredNameRu}`
                          : `$${car.price.toLocaleString('en-US')}`}
                      </span>
                    </button>
                  )}
                </div>
              );
            })}
          </div>
          </div>
        </div>
      )}

      {/* Story Subview: Clothes (Sequential 1..10 + Re-equip any owned outfit) */}
      {category === 'clothes' && (
        <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 overflow-hidden">
          <div className="px-3 sm:px-3.5 py-2.5 bg-sky-500/[0.06] border-b border-sky-400/20 flex items-center justify-between gap-2 text-xs min-w-0">
            <span className="inline-flex items-center gap-2 font-bold text-[13px] text-sky-200 tracking-tight truncate min-w-0 shrink-0">
              <span className="w-6 h-6 rounded-lg bg-sky-500/15 text-sky-300 flex items-center justify-center shrink-0">
                <Shirt className="w-3.5 h-3.5" />
              </span>
              {t.clothesTitle}
            </span>
            <span className="inline-flex items-center gap-1.5 text-sky-300 font-semibold text-xs truncate max-w-[180px] sm:max-w-none">
              <span className="truncate">{en ? activeCloth.enName : activeCloth.ruName}</span>
              <span className="text-slate-500 select-none" aria-hidden="true">|</span>
              <span className="font-mono-num text-sky-200/90 shrink-0">{maxClothIdx + 1}/{CLOTHES.length}</span>
            </span>
          </div>
          <div className="h-[2px] w-full bg-slate-900">
            <div
              className="h-full bg-gradient-to-r from-sky-500 to-indigo-300 transition-[width] duration-300"
              style={{ width: `${Math.round(((maxClothIdx + 1) / CLOTHES.length) * 100)}%` }}
            />
          </div>

          <div className="p-3 sm:p-3.5">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {CLOTHES.map((cloth, idx) => {
              const isOwned = ownedClothesSet.has(cloth.id);
              const isEquipped = state.clothingId === cloth.id;
              const isPassedOutfit = isOwned && !isEquipped;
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
                  className={`rounded-2xl border p-2.5 flex flex-col gap-2 transition ${
                    isHighlighted
                      ? 'bg-[#070a12] border-sky-400 ring-2 ring-sky-400/50 shadow-[0_0_20px_rgba(56,189,248,0.28)]'
                      : isEquipped
                        ? 'bg-[#070a12] border-sky-400/60'
                        : isPassedOutfit
                          ? 'bg-[#070a12]/75 border-slate-800/80 opacity-80'
                          : gate.allowed && isNext
                            ? 'bg-[#070a12] border-emerald-400/55 shadow-[0_0_16px_rgba(16,185,129,0.14)]'
                            : isNext
                              ? 'bg-[#070a12] border-amber-400/50 shadow-[0_0_16px_rgba(245,158,11,0.12)]'
                              : 'bg-[#070a12] border-slate-800/90'
                  }`}
                >
                  <div
                    className={`relative h-16 rounded-xl overflow-hidden border flex items-center justify-center ${
                      isEquipped
                        ? 'bg-gradient-to-br from-sky-500/16 via-sky-950/30 to-[#070b14] border-sky-400/45'
                        : isLockedFuture
                          ? 'bg-gradient-to-br from-sky-950/28 via-slate-900/70 to-[#060911] border-slate-800/90 opacity-70'
                          : 'bg-gradient-to-br from-sky-500/12 via-sky-950/25 to-[#070b14] border-sky-500/20'
                    }`}
                  >
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_50%,rgba(56,189,248,0.16),transparent_62%)]"
                    />
                    <span className="absolute top-1 left-2 text-[10px] font-mono-num font-bold text-slate-400">
                      #{idx + 1}
                    </span>
                    <ClothingItemArt
                      itemId={cloth.id}
                      className={`relative w-12 h-12 drop-shadow-[0_3px_6px_rgba(0,0,0,0.5)] ${
                        isLockedFuture ? 'saturate-50' : ''
                      }`}
                    />
                    {isOwned && (
                      <span className="absolute top-1 right-1.5 w-4 h-4 rounded-full bg-sky-500/25 border border-sky-400/50 text-sky-200 flex items-center justify-center">
                        <Check className="w-2.5 h-2.5" />
                      </span>
                    )}
                    {!isOwned && !gate.allowed && (
                      <span className="absolute top-1 right-1.5 w-4 h-4 rounded-full bg-slate-900 border border-slate-700 text-slate-500 flex items-center justify-center">
                        <Lock className="w-2.5 h-2.5" />
                      </span>
                    )}
                    <div className="absolute bottom-1 right-1.5 z-10">
                      <InfoNotePopover
                        title={`${cloth.icon} ${en ? cloth.enName : cloth.ruName}`}
                        body={en ? cloth.enDesc : cloth.ruDesc}
                        tip={bonusChips.length > 0 ? bonusChips.map((c) => c.text).join(' | ') : undefined}
                        ariaLabel={en ? cloth.enName : cloth.ruName}
                        tone={isEquipped ? 'emerald' : 'amber'}
                      />
                    </div>
                  </div>

                  <div
                    className={`min-h-[28px] flex items-center justify-center text-center font-extrabold text-xs leading-tight px-0.5 ${
                      isPassedOutfit ? 'text-slate-300' : 'text-white'
                    }`}
                  >
                    {en ? cloth.enName : cloth.ruName}
                  </div>

                  <div className="mt-auto pt-1.5 border-t border-slate-800/70 flex flex-wrap items-center justify-center gap-1 text-[10px] font-mono-num font-bold text-center">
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
                    <div className="w-full min-h-[36px] px-2.5 rounded-xl bg-slate-900/90 border border-sky-400/45 text-sky-200 text-xs font-bold flex items-center justify-center gap-1">
                      <Check className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{en ? 'Equipped' : 'Надето'}</span>
                    </div>
                  ) : isOwned ? (
                    <button
                      type="button"
                      onClick={() => onEquipClothing(cloth.id)}
                      className="w-full min-h-[36px] px-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-bold transition active:scale-[0.97]"
                    >
                      {en ? 'Wear Outfit' : 'Надеть'}
                    </button>
                  ) : gate.allowed ? (
                    <button
                      type="button"
                      data-tour="shop-buy"
                      onClick={() => onBuyClothing(cloth.id)}
                      className={`w-full min-h-[40px] px-2.5 rounded-xl border text-xs font-black font-mono-num transition active:scale-[0.97] ${
                        canAfford
                          ? 'cta-sheen bg-emerald-500 hover:bg-emerald-400 border-emerald-300/60 text-slate-950 shadow-[0_3px_12px_rgba(16,185,129,0.22)]'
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
                      className="w-full min-h-[36px] px-2 py-1 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/60 text-amber-200 text-[10px] font-extrabold leading-tight flex items-center justify-center gap-1 text-center transition active:scale-[0.97] min-w-0"
                    >
                      <span className="shrink-0">{gate.requiredIcon}</span>
                      <span className="truncate">
                        {en
                          ? `Need: ${gate.requiredNameEn} →`
                          : `Сначала: ${gate.requiredNameRu} →`}
                      </span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => redirectToStoryItem('clothing', gate.requiredId)}
                      className="w-full min-h-[36px] px-2 py-1 rounded-xl bg-slate-950 border border-slate-800/90 text-slate-400 text-[10px] font-bold leading-tight flex items-center justify-center gap-1 text-center min-w-0"
                    >
                      <Lock className="w-3 h-3 shrink-0 text-slate-500" />
                      <span className="truncate">
                        {gate.requiredNameRu
                          ? en
                            ? `Stage #${gate.requiredStepNum}: ${gate.requiredNameEn}`
                            : `Шаг #${gate.requiredStepNum}: ${gate.requiredNameRu}`
                          : prevCloth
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
        </div>
      )}
    </div>
  );
};

export const ShopPanel = React.memo(ShopPanelInner, (prev, next) => {
  if (prev.requestedCategory?.seq !== next.requestedCategory?.seq) return false;
  if (prev.requestedCategory?.category !== next.requestedCategory?.category) return false;
  const a = prev.state;
  const b = next.state;
  if (a === b) return true;
  return (
    a.lang === b.lang &&
    Math.floor(a.balance) === Math.floor(b.balance) &&
    Math.floor(a.focus) === Math.floor(b.focus) &&
    Math.floor(a.stress) === Math.floor(b.stress) &&
    a.housingId === b.housingId &&
    a.carId === b.carId &&
    a.clothingId === b.clothingId &&
    a.upgrades === b.upgrades &&
    a.ownedClothingIds === b.ownedClothingIds &&
    a.storySeenIds === b.storySeenIds &&
    a.donate === b.donate &&
    a.customSyndicate === b.customSyndicate &&
    a.syndicateId === b.syndicateId &&
    a.debt === b.debt &&
    a.day === b.day
  );
});
