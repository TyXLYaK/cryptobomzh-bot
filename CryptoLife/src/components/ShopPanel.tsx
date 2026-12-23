import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Coffee, Wrench, Home, Car, Shirt, Palette, Check, Lock, Sparkles, ChevronLeft, ChevronRight } from 'lucide-react';
import { CARS, CLOTHES, CONSUMABLES, HOUSING, I18N, UPGRADES } from '../data/gameData';
import { getUiThemeDef, normalizeUnlockedUiThemes, UI_THEMES } from '../core/uiThemes';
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
import {
  CONFIRM_PURCHASE_THRESHOLD_USD,
  ShopConfirmModal,
  ShopPriceButton,
  formatShopBonusDeltaChips,
  type PendingShopConfirm,
} from './shop/shopUxHelpers';
import { UiThemePicker } from './UiThemePicker';

export type ShopCategory = 'consumables' | 'upgrades' | 'housing' | 'cars' | 'clothes' | 'themes';

interface ShopPanelProps {
  state: GameState;
  requestedCategory?: { category: ShopCategory; seq: number } | null;
  onBuyConsumable: (id: string) => void;
  onBuyUpgrade: (id: string) => void;
  onBuyHousing: (id: string) => void;
  onBuyCar: (id: string) => void;
  onBuyClothing: (id: string) => void;
  onEquipClothing: (id: string) => void;
  onBuyUiTheme?: (themeId: string) => void;
  onEquipUiTheme?: (themeId: string) => void;
  onOpenPremiumThemes?: () => void;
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
  onBuyUiTheme,
  onEquipUiTheme,
  onOpenPremiumThemes,
  playSfx,
}) => {
  const t = I18N[state.lang];
  const en = state.lang === 'en';
  const [category, setCategory] = useState<ShopCategory>(requestedCategory?.category ?? 'consumables');
  const [upgradeFilter, setUpgradeFilter] = useState<'avail' | 'all'>('avail');
  const [failedHomeImgs, setFailedHomeImgs] = useState<Record<string, boolean>>({});
  const [highlightedItemId, setHighlightedItemId] = useState<string | null>(null);
  const [pendingConfirm, setPendingConfirm] = useState<PendingShopConfirm | null>(null);
  const tabsScrollRef = useRef<HTMLDivElement | null>(null);
  const [tabsScroll, setTabsScroll] = useState({ left: false, right: false });

  const syncTabsScroll = useCallback(() => {
    const el = tabsScrollRef.current;
    if (!el) return;
    setTabsScroll({
      left: el.scrollLeft > 4,
      right: el.scrollLeft + el.clientWidth < el.scrollWidth - 4,
    });
  }, []);

  useEffect(() => {
    syncTabsScroll();
    const el = tabsScrollRef.current;
    if (!el) return;
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(syncTabsScroll) : null;
    ro?.observe(el);
    window.addEventListener('resize', syncTabsScroll);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', syncTabsScroll);
    };
  }, [syncTabsScroll, state.lang]);

  useEffect(() => {
    const el = tabsScrollRef.current;
    const activeBtn = el?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (activeBtn && typeof activeBtn.scrollIntoView === 'function') {
      activeBtn.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
    }
    const id = window.setTimeout(syncTabsScroll, 220);
    return () => window.clearTimeout(id);
  }, [category, syncTabsScroll]);

  const jumpToItem = (targetCat: ShopCategory, targetId?: string) => {
    setCategory(targetCat);
    if (targetId) {
      setHighlightedItemId(targetId);
      window.setTimeout(() => {
        const el = document.getElementById(`shop-item-${targetId}`);
        if (el && typeof el.scrollIntoView === 'function') {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }, 60);
      window.setTimeout(() => {
        setHighlightedItemId((prev) => (prev === targetId ? null : prev));
      }, 2400);
    }
  };

  const redirectToStoryItem = (targetCat: 'housing' | 'cars' | 'clothing', targetId?: string) => {
    jumpToItem(targetCat === 'clothing' ? 'clothes' : targetCat, targetId);
  };

  useEffect(() => {
    if (requestedCategory) {
      setCategory(requestedCategory.category);
    }
  }, [requestedCategory]);

  const requestPurchase = (opts: PendingShopConfirm) => {
    if (opts.price >= CONFIRM_PURCHASE_THRESHOLD_USD && state.balance >= opts.price) {
      playSfx?.('click');
      setPendingConfirm(opts);
      return;
    }
    opts.onConfirm();
  };

  const sb = getShopBonuses(state);
  const m = getStatusModifiers(state);
  const curFocus = Math.round(state.focus);
  const curCalm = Math.max(0, Math.min(m.maxStress, Math.round(state.stress)));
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
  const activeCloth =
    CLOTHES.find((c) => c.id === state.clothingId) || CLOTHES[maxClothIdx] || CLOTHES[0];

  // Sort upgrades: affordable unowned first, then unowned by price, then owned
  const baseUpgrades =
    upgradeFilter === 'avail' ? UPGRADES.filter((u) => !state.upgrades[u.id]) : [...UPGRADES];
  const visibleUpgrades = [...baseUpgrades].sort((a, b) => {
    const aOwned = Boolean(state.upgrades[a.id]) ? 1 : 0;
    const bOwned = Boolean(state.upgrades[b.id]) ? 1 : 0;
    if (aOwned !== bOwned) return aOwned - bOwned;
    const aAfford = !aOwned && state.balance >= a.price ? 0 : 1;
    const bAfford = !bOwned && state.balance >= b.price ? 0 : 1;
    if (aAfford !== bAfford) return aAfford - bAfford;
    return a.price - b.price;
  });

  const affordableHome = HOUSING.find(
    (h, i) =>
      i > activeHomeIdx &&
      h.price > 0 &&
      state.balance >= h.price &&
      getStoryPurchaseGate(state, 'housing', h.id).allowed
  );
  const affordableCar = CARS.find(
    (c, i) =>
      i > activeCarIdx &&
      c.price > 0 &&
      state.balance >= c.price &&
      getStoryPurchaseGate(state, 'car', c.id).allowed
  );
  const affordableCloth = CLOTHES.find(
    (cl) =>
      !ownedClothesSet.has(cl.id) &&
      cl.price > 0 &&
      state.balance >= cl.price &&
      getStoryPurchaseGate(state, 'clothing', cl.id).allowed
  );
  const affordableUpgrades = UPGRADES.filter((u) => !state.upgrades[u.id] && state.balance >= u.price).sort(
    (a, b) => a.price - b.price
  );

  const unlockedThemeSet = new Set(normalizeUnlockedUiThemes(state.unlockedUiThemes));
  const affordableCashTheme = UI_THEMES.find(
    (th) => th.tier === 'cash' && !unlockedThemeSet.has(th.id) && typeof th.priceUsd === 'number' && state.balance >= th.priceUsd
  );

  const canBuyByCategory: Partial<Record<ShopCategory, boolean>> = {
    upgrades: affordableUpgrades.length > 0,
    housing: Boolean(affordableHome),
    cars: Boolean(affordableCar),
    clothes: Boolean(affordableCloth),
    themes: Boolean(affordableCashTheme),
  };

  const quickBuyItems: Array<{
    key: string;
    cat: ShopCategory;
    id: string;
    icon: string;
    label: string;
    price: number;
  }> = [];
  if (affordableHome) {
    quickBuyItems.push({
      key: `h-${affordableHome.id}`,
      cat: 'housing',
      id: affordableHome.id,
      icon: affordableHome.icon,
      label: en ? affordableHome.enName : affordableHome.ruName,
      price: affordableHome.price,
    });
  }
  if (affordableCar) {
    quickBuyItems.push({
      key: `c-${affordableCar.id}`,
      cat: 'cars',
      id: affordableCar.id,
      icon: affordableCar.icon,
      label: en ? affordableCar.enName : affordableCar.ruName,
      price: affordableCar.price,
    });
  }
  if (affordableCloth) {
    quickBuyItems.push({
      key: `cl-${affordableCloth.id}`,
      cat: 'clothes',
      id: affordableCloth.id,
      icon: affordableCloth.icon,
      label: en ? affordableCloth.enName : affordableCloth.ruName,
      price: affordableCloth.price,
    });
  }
  for (const upg of affordableUpgrades.slice(0, 2)) {
    quickBuyItems.push({
      key: `u-${upg.id}`,
      cat: 'upgrades',
      id: upg.id,
      icon: upg.icon,
      label: en ? upg.enName : upg.ruName,
      price: upg.price,
    });
  }

  const flatTabs: Array<{
    id: ShopCategory;
    label: string;
    icon: React.ReactNode;
    activeCls: string;
  }> = [
    {
      id: 'consumables',
      label: t.shopTabTone,
      icon: <Coffee className="w-3.5 h-3.5 shrink-0" />,
      activeCls: 'bg-emerald-500/20 text-emerald-50 ring-1 ring-emerald-400/60',
    },
    {
      id: 'upgrades',
      label: en ? 'Upgrades' : 'Апгрейды',
      icon: <Wrench className="w-3.5 h-3.5 shrink-0" />,
      activeCls: 'bg-indigo-500/20 text-indigo-50 ring-1 ring-indigo-400/60',
    },
    {
      id: 'housing',
      label: t.shopTabHousing,
      icon: <Home className="w-3.5 h-3.5 shrink-0" />,
      activeCls: 'bg-amber-500/20 text-amber-50 ring-1 ring-amber-400/60',
    },
    {
      id: 'cars',
      label: t.shopTabCars,
      icon: <Car className="w-3.5 h-3.5 shrink-0" />,
      activeCls: 'bg-cyan-500/20 text-cyan-50 ring-1 ring-cyan-400/60',
    },
    {
      id: 'clothes',
      label: en ? 'Style' : 'Стиль',
      icon: <Shirt className="w-3.5 h-3.5 shrink-0" />,
      activeCls: 'bg-sky-500/20 text-sky-50 ring-1 ring-sky-400/60',
    },
    ...(onBuyUiTheme && onEquipUiTheme
      ? [
          {
            id: 'themes' as ShopCategory,
            label: en ? 'Themes' : 'Темы',
            icon: <Palette className="w-3.5 h-3.5 shrink-0" />,
            activeCls: 'bg-fuchsia-500/20 text-fuchsia-50 ring-1 ring-fuchsia-400/60',
          },
        ]
      : []),
  ];

  const wkLabel = en ? 'wk' : 'нед';

  return (
    <div className="screen-enter space-y-2.5">
      {/* Flat 1-row 5-category navigation with unmistakable scroll fades & arrows */}
      <div className="relative rounded-xl bg-[#070a12] ring-1 ring-slate-800/80 overflow-hidden">
        <div
          ref={tabsScrollRef}
          onScroll={syncTabsScroll}
          className="flex items-center gap-1 p-1 overflow-x-auto no-scrollbar scroll-smooth"
          data-tour="shop-tabs"
        >
          {flatTabs.map((item) => {
            const active = category === item.id;
            const canBuyHere = Boolean(canBuyByCategory[item.id]);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  playSfx?.('nav');
                  setCategory(item.id);
                }}
                aria-pressed={active}
                className={`relative flex-1 min-w-fit min-h-[36px] px-2.5 py-1 rounded-lg flex items-center justify-center gap-1.5 transition active:scale-[0.97] whitespace-nowrap ${
                  active
                    ? `${item.activeCls} shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]`
                    : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/50'
                }`}
              >
                {canBuyHere && (
                  <span
                    aria-label={en ? 'Affordable item ready' : 'Хватает на покупку'}
                    className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-emerald-400 shadow-[0_0_6px_rgba(16,185,129,0.85)]"
                  />
                )}
                {item.icon}
                <span className="text-[11.5px] font-extrabold leading-none">{item.label}</span>
              </button>
            );
          })}
        </div>

        {tabsScroll.left && (
          <div className="absolute inset-y-0 left-0 w-10 bg-gradient-to-r from-[#070a12] via-[#070a12]/85 to-transparent flex items-center justify-start pl-1 pointer-events-none">
            <button
              type="button"
              aria-label={en ? 'Scroll categories left' : 'Прокрутить разделы влево'}
              onClick={() => tabsScrollRef.current?.scrollBy({ left: -140, behavior: 'smooth' })}
              className="pointer-events-auto w-6 h-6 rounded-full bg-slate-900/95 border border-slate-700/90 text-slate-200 hover:text-white flex items-center justify-center shadow-md active:scale-90 transition"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {tabsScroll.right && (
          <div className="absolute inset-y-0 right-0 w-10 bg-gradient-to-l from-[#070a12] via-[#070a12]/85 to-transparent flex items-center justify-end pr-1 pointer-events-none">
            <button
              type="button"
              aria-label={en ? 'Scroll categories right' : 'Прокрутить разделы вправо'}
              onClick={() => tabsScrollRef.current?.scrollBy({ left: 140, behavior: 'smooth' })}
              className="pointer-events-auto w-6 h-6 rounded-full bg-slate-900/95 border border-slate-700/90 text-slate-200 hover:text-white flex items-center justify-center shadow-md active:scale-90 transition"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Compact "Ready to Buy Now" quick-jump strip */}
      {quickBuyItems.length > 0 && (
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          <span className="inline-flex items-center gap-1 text-[10.5px] font-extrabold text-emerald-300 whitespace-nowrap shrink-0 pl-0.5">
            <Sparkles className="w-3 h-3 shrink-0" />
            <span>{en ? 'Ready:' : 'Можно взять:'}</span>
          </span>
          {quickBuyItems.map((q) => (
            <button
              key={q.key}
              type="button"
              onClick={() => {
                playSfx?.('click');
                if (q.cat === 'upgrades' && upgradeFilter !== 'avail') setUpgradeFilter('avail');
                jumpToItem(q.cat, q.id);
              }}
              className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-emerald-500/12 hover:bg-emerald-500/22 border border-emerald-400/35 text-[11px] font-bold text-emerald-100 whitespace-nowrap shrink-0 transition active:scale-95"
            >
              <span>{q.icon}</span>
              <span>{q.label}</span>
              <span className="font-mono-num text-emerald-300 font-black">
                ${q.price.toLocaleString('en-US')}
              </span>
            </button>
          ))}
        </div>
      )}

      {/* Category 1: Consumables */}
      {category === 'consumables' && (
        <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3 sm:p-3.5 space-y-2.5">
          <div className="-mx-3 sm:-mx-3.5 -mt-3 sm:-mt-3.5 px-3 sm:px-3.5 py-2.5 bg-emerald-500/[0.06] border-b border-emerald-400/20 rounded-t-2xl flex items-center justify-between gap-2 min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-7 h-7 rounded-xl bg-gradient-to-br from-emerald-400/32 to-emerald-600/15 border border-emerald-400/45 text-emerald-200 shadow-[0_0_12px_rgba(16,185,129,0.24)] flex items-center justify-center shrink-0">
                <Coffee className="w-3.5 h-3.5" />
              </span>
              <span className="font-bold text-[13px] text-emerald-200 tracking-tight truncate min-w-0">
                {t.consumablesTitle}
              </span>
            </div>
            <div className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-[#070a12] border border-slate-800/80 font-mono-num text-[11px] whitespace-nowrap shrink-0">
              <span className="inline-flex items-center gap-1 text-emerald-300 font-extrabold whitespace-nowrap">
                <EnergyIcon className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {curFocus}/{m.maxFocus}
                </span>
              </span>
              <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">
                |
              </span>
              <span className="inline-flex items-center gap-1 text-sky-300 font-extrabold whitespace-nowrap">
                <MentalIcon className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {curCalm}/{m.maxStress}
                </span>
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {CONSUMABLES.map((item) => {
              const effFocus = Math.max(
                1,
                Math.round((item.focusGain + sb.foodFocusBonus) * m.recoveryMult)
              );
              const effStress =
                item.stressGain < 0
                  ? Math.min(-1, Math.round((item.stressGain - sb.foodStressRelief) * m.recoveryMult))
                  : Math.max(0, Math.round(item.stressGain * sb.stressMult * m.stressGainMult));
              const displayCalm = -effStress;

              const focusGap = Math.max(0, m.maxFocus - curFocus);
              const calmGap = Math.max(0, m.maxStress - curCalm);
              const realFocusGain = Math.min(effFocus, focusGap);
              const realCalmGain = displayCalm > 0 ? Math.min(displayCalm, calmGap) : displayCalm;
              const isZeroGain =
                (effFocus <= 0 || focusGap === 0) && (displayCalm <= 0 || calmGap === 0);
              const isPartialWaste =
                !isZeroGain &&
                ((effFocus > 0 && realFocusGain < effFocus) ||
                  (displayCalm > 0 && realCalmGain < displayCalm));

              return (
                <div
                  key={item.id}
                  className={`card-hover-lift rounded-2xl bg-[#070a12] border p-2 flex flex-col gap-1.5 ${
                    isZeroGain ? 'border-slate-800/75 opacity-80' : 'border-slate-800/90 hover:border-slate-700/90'
                  }`}
                >
                  <div className="relative h-14 rounded-xl overflow-hidden bg-gradient-to-br from-emerald-500/24 via-teal-950/45 to-[#08101c] border border-emerald-400/35 shadow-[inset_0_1px_12px_rgba(52,211,153,0.16)] flex items-center justify-center">
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_48%,rgba(52,211,153,0.28),transparent_64%)]"
                    />
                    <ConsumableItemArt
                      itemId={item.id}
                      className="relative w-11 h-11 drop-shadow-[0_4px_8px_rgba(0,0,0,0.55)]"
                    />
                    {/* Consistent bottom-right Info button */}
                    <div className="absolute bottom-1 right-1.5 z-10">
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
                  <div className="mt-auto pt-1 border-t border-slate-800/70 flex flex-col items-center gap-0.5">
                    <div className="flex items-center justify-center gap-x-3 text-[11px] font-mono-num font-bold">
                      <span className="inline-flex items-center gap-1 text-emerald-300">
                        <EnergyIcon className="w-3.5 h-3.5 shrink-0" />
                        <span>+{effFocus}</span>
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 ${
                          displayCalm < 0 ? 'text-rose-400' : 'text-sky-300'
                        }`}
                      >
                        <MentalIcon className="w-3.5 h-3.5 shrink-0" />
                        <span>{displayCalm > 0 ? `+${displayCalm}` : displayCalm}</span>
                      </span>
                    </div>
                    {isZeroGain && (
                      <span className="text-[9.5px] font-bold text-amber-300/90 leading-none">
                        {en ? 'Stats already full' : 'Уже максимум'}
                      </span>
                    )}
                    {isPartialWaste && (
                      <span className="text-[9.5px] font-bold text-amber-300/85 leading-none font-mono-num">
                        {effFocus > 0 && realFocusGain < effFocus
                          ? en
                            ? `Fits +${realFocusGain}⚡ of +${effFocus}`
                            : `Влезет +${realFocusGain}⚡ из +${effFocus}`
                          : en
                            ? `Fits +${realCalmGain}🧠 of +${displayCalm}`
                            : `Влезет +${realCalmGain}🧠 из +${displayCalm}`}
                      </span>
                    )}
                  </div>
                  <ShopPriceButton
                    price={item.price}
                    balance={state.balance}
                    en={en}
                    dataTour="shop-buy"
                    muted={isZeroGain && state.balance >= item.price}
                    onClick={() => onBuyConsumable(item.id)}
                  />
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
              <span className="w-7 h-7 rounded-xl bg-gradient-to-br from-indigo-400/32 to-indigo-600/15 border border-indigo-400/45 text-indigo-200 shadow-[0_0_12px_rgba(99,102,241,0.24)] flex items-center justify-center shrink-0">
                <Wrench className="w-3.5 h-3.5" />
              </span>
              <span className="font-bold text-[13px] text-indigo-200 tracking-tight truncate">
                {t.upgradesTitle}
              </span>
              <span className="text-[11px] text-indigo-300/80 font-mono-num font-semibold shrink-0">
                {ownedCount}/{UPGRADES.length}
              </span>
            </div>
            <div className="inline-flex p-0.5 rounded-lg bg-[#070a12] ring-1 ring-slate-800/80 shrink-0">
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

          {visibleUpgrades.length === 0 ? (
            <div className="rounded-xl bg-[#070a12] border border-emerald-500/30 p-3.5 text-xs text-emerald-300 font-semibold">
              {en ? 'All upgrades purchased!' : 'Все апгрейды уже куплены!'}
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {(() => {
                const topCount = visibleUpgrades.filter((u) => !state.upgrades[u.id]).length;
                const bottomCount = visibleUpgrades.length - topCount;
                return visibleUpgrades.map((upg, orderIdx) => {
                  const owned = Boolean(state.upgrades[upg.id]);
                  const showOwnedDivider = topCount > 0 && bottomCount > 0 && orderIdx === topCount;
                  const canAfford = state.balance >= upg.price;
                  const isHighlighted = highlightedItemId === upg.id;
                  const bonusChips: StatChip[] = [
                    ...formatShopBonusChips(upg.bonus, state.lang),
                    ...(upg.id === 'stress_shield'
                      ? [{ text: en ? '🛡️ -fut. stress' : '🛡️ -стресс фьюч.', tone: 'sky' as const }]
                      : []),
                    ...(upg.id === 'terminal_v3'
                      ? [{ text: en ? '🛡️ Spot TP/SL' : '🛡️ Спот TP/SL', tone: 'emerald' as const }]
                      : []),
                  ];

                  return (
                    <React.Fragment key={upg.id}>
                      {showOwnedDivider && (
                        <div className="col-span-full flex items-center gap-2 pt-1.5 pb-0.5 text-[10.5px] font-bold uppercase tracking-wider text-slate-500">
                          <span className="h-px flex-1 bg-slate-800/90" />
                          <span className="whitespace-nowrap">
                            {en ? `Owned (${bottomCount})` : `Куплено (${bottomCount})`}
                          </span>
                          <span className="h-px flex-1 bg-slate-800/90" />
                        </div>
                      )}
                      <div
                        id={`shop-item-${upg.id}`}
                    className={`card-hover-lift rounded-2xl border p-2 flex flex-col gap-1.5 transition ${
                      isHighlighted
                        ? 'bg-[#070a12] border-emerald-400 ring-2 ring-emerald-400/50 shadow-[0_0_20px_rgba(16,185,129,0.28)]'
                        : owned
                          ? 'bg-[#070a12]/80 border-emerald-500/25 opacity-75'
                          : canAfford
                            ? 'bg-[#070a12] border-emerald-400/45'
                            : 'bg-[#070a12] border-slate-800/90'
                    }`}
                  >
                    <div
                      className={`relative h-14 rounded-xl overflow-hidden border flex items-center justify-center ${
                        owned
                          ? 'bg-gradient-to-br from-emerald-500/24 via-teal-950/42 to-[#08101c] border-emerald-400/40 shadow-[inset_0_1px_12px_rgba(52,211,153,0.18)]'
                          : 'bg-gradient-to-br from-indigo-500/24 via-violet-950/42 to-[#08101c] border-indigo-400/35 shadow-[inset_0_1px_12px_rgba(129,140,248,0.18)]'
                      }`}
                    >
                      <div
                        aria-hidden="true"
                        className={`pointer-events-none absolute inset-0 ${
                          owned
                            ? 'bg-[radial-gradient(circle_at_50%_48%,rgba(52,211,153,0.28),transparent_64%)]'
                            : 'bg-[radial-gradient(circle_at_50%_48%,rgba(129,140,248,0.30),transparent_64%)]'
                        }`}
                      />
                      <UpgradeItemArt
                        itemId={upg.id}
                        className="relative w-11 h-11 drop-shadow-[0_4px_8px_rgba(0,0,0,0.55)]"
                      />
                      {owned && (
                        <span className="absolute top-1.5 right-1.5 w-4 h-4 rounded-full bg-emerald-500/25 border border-emerald-400/50 text-emerald-300 flex items-center justify-center">
                          <Check className="w-2.5 h-2.5" />
                        </span>
                      )}
                      {/* Consistent bottom-right Info button */}
                      <div className="absolute bottom-1 right-1.5 z-10">
                        <InfoNotePopover
                          title={`${upg.icon} ${en ? upg.enName : upg.ruName}`}
                          body={en ? upg.enDesc : upg.ruDesc}
                          tip={bonusChips.map((c) => c.text).join(' | ')}
                          ariaLabel={en ? upg.enName : upg.ruName}
                          tone={owned ? 'emerald' : 'amber'}
                        />
                      </div>
                    </div>
                    <div className="min-h-[30px] flex items-center justify-center text-center font-extrabold text-xs text-white leading-snug">
                      {en ? upg.enName : upg.ruName}
                    </div>
                    <div className="mt-auto pt-1 border-t border-slate-800/70 flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 text-[11px] font-mono-num font-bold text-center">
                      {bonusChips.map((chip) => (
                        <span
                          key={chip.text}
                          className={`${STAT_TEXT_CLASS[chip.tone]} whitespace-nowrap`}
                        >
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
                      <ShopPriceButton
                        price={upg.price}
                        balance={state.balance}
                        en={en}
                        dataTour="shop-buy"
                        emphasis
                        onClick={() =>
                          requestPurchase({
                            title: en ? upg.enName : upg.ruName,
                            price: upg.price,
                            icon: upg.icon,
                            chips: bonusChips,
                            onConfirm: () => onBuyUpgrade(upg.id),
                          })
                        }
                      />
                    )}
                      </div>
                    </React.Fragment>
                  );
                });
              })()}
            </div>
          )}
        </div>
      )}

      {/* Housing (Sequential 1..8 with Δ comparison vs current home) */}
      {category === 'housing' && (
        <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 overflow-hidden">
          <div className="px-3 sm:px-3.5 py-2.5 bg-amber-500/[0.06] border-b border-amber-400/20 flex items-center justify-between gap-2 text-xs min-w-0">
            <span className="inline-flex items-center gap-2 font-bold text-[13px] text-amber-200 tracking-tight truncate min-w-0 shrink-0">
              <span className="w-7 h-7 rounded-xl bg-gradient-to-br from-amber-400/32 to-amber-600/15 border border-amber-400/45 text-amber-200 shadow-[0_0_12px_rgba(245,158,11,0.24)] flex items-center justify-center shrink-0">
                <Home className="w-3.5 h-3.5" />
              </span>
              {t.housingTitle}
            </span>
            <span className="inline-flex items-center gap-1.5 text-amber-300 font-semibold text-xs truncate max-w-[180px] sm:max-w-none">
              <span className="truncate">{en ? activeHome.enName : activeHome.ruName}</span>
              <span className="text-slate-500 select-none" aria-hidden="true">
                |
              </span>
              <span className="font-mono-num text-amber-200/90 shrink-0">
                {activeHomeIdx + 1}/{HOUSING.length}
              </span>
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
              {(() => {
                const entries = HOUSING.map((home, idx) => ({ home, idx }));
                const top = entries.filter(({ idx }) => idx >= activeHomeIdx);
                const bottom = entries.filter(({ idx }) => idx < activeHomeIdx);
                const ordered = [...top, ...bottom];
                return ordered.map(({ home, idx }, orderIdx) => {
                  const showOwnedDivider = top.length > 0 && bottom.length > 0 && orderIdx === top.length;
                  const isCurrent = activeHomeIdx === idx;
                  const isPassed = idx < activeHomeIdx;
                  const isNext = idx === activeHomeIdx + 1;
                  const isLockedFuture = idx > activeHomeIdx + 1;
                  const gate = getStoryPurchaseGate(state, 'housing', home.id);
                  const isHighlighted = highlightedItemId === home.id;

                  const rawChips: StatChip[] = [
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
                  const isFuture = idx > activeHomeIdx;
                  const displayChips = isFuture
                    ? formatShopBonusDeltaChips(home.bonus, activeHome.bonus, state.lang, {
                        targetLoan: home.bankLoanLimit,
                        currentLoan: activeHome.bankLoanLimit,
                        targetLimits: home.maxLimitOrders,
                        currentLimits: activeHome.maxLimitOrders,
                        targetUpkeep: home.weeklyUpkeep,
                        currentUpkeep: activeHome.weeklyUpkeep,
                      })
                    : rawChips;

                  return (
                    <React.Fragment key={home.id}>
                      {showOwnedDivider && (
                        <div className="col-span-full flex items-center gap-2 pt-1.5 pb-0.5 text-[10.5px] font-bold uppercase tracking-wider text-slate-500">
                          <span className="h-px flex-1 bg-slate-800/90" />
                          <span className="whitespace-nowrap">
                            {en ? `Passed (${bottom.length})` : `Пройдено (${bottom.length})`}
                          </span>
                          <span className="h-px flex-1 bg-slate-800/90" />
                        </div>
                      )}
                      <div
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
                        isCurrent
                          ? 'border-sky-400/50'
                          : isPassed
                            ? 'border-slate-800/60'
                            : 'border-amber-500/20'
                      }`}
                    >
                      {!failedHomeImgs[home.id] && (
                        <img
                          src={getStageArt(home.id).src}
                          alt={en ? home.enName : home.ruName}
                          loading="lazy"
                          decoding="async"
                          referrerPolicy="no-referrer"
                          onError={() =>
                            setFailedHomeImgs((prev) => ({ ...prev, [home.id]: true }))
                          }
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
                      <div className="absolute bottom-1 right-1.5 z-10">
                        <InfoNotePopover
                          title={`${home.icon} ${en ? home.enName : home.ruName}`}
                          body={en ? home.enDesc : home.ruDesc}
                          tip={rawChips.map((c) => c.text).join(' | ')}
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
                    <div className="mt-auto pt-1.5 border-t border-slate-800/70 space-y-0.5">
                      {isFuture && (
                        <div className="text-center text-[9px] font-bold uppercase tracking-wider text-slate-500">
                          {en ? 'vs current' : 'к текущему'}
                        </div>
                      )}
                      <div className="flex flex-wrap items-center justify-center gap-1 text-[10px] font-mono-num font-bold text-center">
                        {(displayChips.length > 0 ? displayChips : rawChips).map((chip) => (
                          <span
                            key={chip.text}
                            className={`${STAT_TEXT_CLASS[chip.tone]} whitespace-nowrap`}
                          >
                            {chip.text}
                          </span>
                        ))}
                      </div>
                    </div>
                    {isCurrent ? (
                      <div className="w-full min-h-[40px] px-2 rounded-xl bg-sky-500/15 border border-sky-400/45 text-sky-200 text-xs font-bold flex items-center justify-center gap-1">
                        <Check className="w-3.5 h-3.5 shrink-0" />
                        <span>{en ? 'Current Home' : 'Текущее жильё'}</span>
                      </div>
                    ) : isPassed ? (
                      <div className="w-full min-h-[40px] px-2 rounded-xl bg-slate-900/50 border border-slate-800/75 text-slate-500 text-xs font-bold flex items-center justify-center gap-1">
                        <Check className="w-3.5 h-3.5 shrink-0" />
                        <span>{en ? 'Passed' : 'Пройдено'}</span>
                      </div>
                    ) : gate.allowed ? (
                      <ShopPriceButton
                        price={home.price}
                        balance={state.balance}
                        en={en}
                        dataTour="shop-buy"
                        emphasis
                        onClick={() =>
                          requestPurchase({
                            title: en ? home.enName : home.ruName,
                            price: home.price,
                            icon: home.icon,
                            chips: displayChips,
                            upkeepDelta: home.weeklyUpkeep - activeHome.weeklyUpkeep,
                            onConfirm: () => onBuyHousing(home.id),
                          })
                        }
                      />
                    ) : gate.status === 'blocked_by_other_category' ? (
                      <button
                        type="button"
                        onClick={() =>
                          redirectToStoryItem(gate.redirectCategory || 'cars', gate.requiredId)
                        }
                        className="w-full min-h-[40px] px-2 py-1 rounded-xl bg-amber-500/18 hover:bg-amber-500/28 border border-amber-400/55 text-amber-200 text-[10px] font-extrabold leading-snug flex items-center justify-center gap-1 text-center whitespace-normal transition active:scale-[0.97]"
                      >
                        <span className="shrink-0">{gate.requiredIcon}</span>
                        <span>
                          {en
                            ? `Need: ${gate.requiredNameEn} →`
                            : `Сначала: ${gate.requiredNameRu} →`}
                        </span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => redirectToStoryItem('housing', gate.requiredId)}
                        className="w-full min-h-[40px] px-2 py-1 rounded-xl bg-slate-950 border border-slate-800/90 text-slate-400 text-[10px] font-bold leading-snug flex items-center justify-center gap-1 text-center whitespace-normal"
                      >
                        <Lock className="w-3 h-3 shrink-0 text-slate-500" />
                        <span>
                          {gate.requiredNameRu
                            ? en
                              ? `Stage #${gate.requiredStepNum}: ${gate.requiredNameEn}`
                              : `Шаг #${gate.requiredStepNum}: ${gate.requiredNameRu}`
                            : `$${home.price.toLocaleString('en-US')}`}
                        </span>
                      </button>
                    )}
                      </div>
                    </React.Fragment>
                  );
                });
              })()}
            </div>
          </div>
        </div>
      )}

      {/* Cars (Sequential 1..8 with Δ comparison vs current car) */}
      {category === 'cars' && (
        <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 overflow-hidden">
          <div className="px-3 sm:px-3.5 py-2.5 bg-cyan-500/[0.06] border-b border-cyan-400/20 flex items-center justify-between gap-2 text-xs min-w-0">
            <span className="inline-flex items-center gap-2 font-bold text-[13px] text-cyan-200 tracking-tight truncate min-w-0 shrink-0">
              <span className="w-7 h-7 rounded-xl bg-gradient-to-br from-cyan-400/32 to-cyan-600/15 border border-cyan-400/45 text-cyan-200 shadow-[0_0_12px_rgba(34,211,238,0.24)] flex items-center justify-center shrink-0">
                <Car className="w-3.5 h-3.5" />
              </span>
              {t.carsTitle}
            </span>
            <span className="inline-flex items-center gap-1.5 text-cyan-300 font-semibold text-xs truncate max-w-[180px] sm:max-w-none">
              <span className="truncate">{en ? activeCar.enName : activeCar.ruName}</span>
              <span className="text-slate-500 select-none" aria-hidden="true">
                |
              </span>
              <span className="font-mono-num text-cyan-200/90 shrink-0">
                {activeCarIdx + 1}/{CARS.length}
              </span>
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
              {(() => {
                const entries = CARS.map((car, idx) => ({ car, idx }));
                const top = entries.filter(({ idx }) => idx >= activeCarIdx);
                const bottom = entries.filter(({ idx }) => idx < activeCarIdx);
                const ordered = [...top, ...bottom];
                return ordered.map(({ car, idx }, orderIdx) => {
                  const showOwnedDivider = top.length > 0 && bottom.length > 0 && orderIdx === top.length;
                  const isCurrent = activeCarIdx === idx;
                  const isPassed = idx < activeCarIdx;
                  const isNext = idx === activeCarIdx + 1;
                  const isLockedFuture = idx > activeCarIdx + 1;
                  const gate = getStoryPurchaseGate(state, 'car', car.id);
                  const isHighlighted = highlightedItemId === car.id;

                  const rawChips: StatChip[] = [
                    ...formatShopBonusChips(car.bonus, state.lang),
                    {
                      text:
                        car.weeklyUpkeep > 0
                          ? `💸 -$${car.weeklyUpkeep}/${wkLabel}`
                          : `💸 $0/${wkLabel}`,
                      tone: 'slate',
                    },
                  ];
                  const isFuture = idx > activeCarIdx;
                  const displayChips = isFuture
                    ? formatShopBonusDeltaChips(car.bonus, activeCar.bonus, state.lang, {
                        targetUpkeep: car.weeklyUpkeep,
                        currentUpkeep: activeCar.weeklyUpkeep,
                      })
                    : rawChips;

                  return (
                    <React.Fragment key={car.id}>
                      {showOwnedDivider && (
                        <div className="col-span-full flex items-center gap-2 pt-1.5 pb-0.5 text-[10.5px] font-bold uppercase tracking-wider text-slate-500">
                          <span className="h-px flex-1 bg-slate-800/90" />
                          <span className="whitespace-nowrap">
                            {en ? `Passed (${bottom.length})` : `Пройдено (${bottom.length})`}
                          </span>
                          <span className="h-px flex-1 bg-slate-800/90" />
                        </div>
                      )}
                      <div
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
                          ? 'bg-gradient-to-b from-cyan-500/24 via-cyan-950/42 to-[#060912] border-cyan-400/55 shadow-[inset_0_1px_14px_rgba(34,211,238,0.22)]'
                          : isPassed
                            ? 'bg-slate-900/60 border-slate-800/70 opacity-65'
                            : isNext
                              ? 'bg-gradient-to-b from-amber-500/22 via-cyan-950/32 to-[#060912] border-amber-400/45 shadow-[inset_0_1px_12px_rgba(245,158,11,0.16)]'
                              : isLockedFuture
                                ? 'bg-gradient-to-b from-cyan-950/30 via-slate-900/75 to-[#05070e] border-slate-800/90 opacity-75'
                                : 'bg-gradient-to-b from-cyan-500/20 via-cyan-950/38 to-[#060912] border-cyan-400/35 shadow-[inset_0_1px_12px_rgba(34,211,238,0.14)]'
                      }`}
                    >
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-x-3 bottom-1.5 h-2 rounded-full bg-cyan-400/20 blur-[4px]"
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
                      <div className="absolute bottom-1 right-1.5 z-10">
                        <InfoNotePopover
                          title={`${car.icon} ${en ? car.enName : car.ruName}`}
                          body={en ? car.enDesc : car.ruDesc}
                          tip={rawChips.map((c) => c.text).join(' | ')}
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
                    <div className="mt-auto pt-1.5 border-t border-slate-800/70 space-y-0.5">
                      {isFuture && (
                        <div className="text-center text-[9px] font-bold uppercase tracking-wider text-slate-500">
                          {en ? 'vs current' : 'к текущему'}
                        </div>
                      )}
                      <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 text-[10.5px] font-mono-num font-bold text-center">
                        {(displayChips.length > 0 ? displayChips : rawChips).map((chip) => (
                          <span
                            key={chip.text}
                            className={`${STAT_TEXT_CLASS[chip.tone]} whitespace-nowrap`}
                          >
                            {chip.text}
                          </span>
                        ))}
                      </div>
                    </div>
                    {isCurrent ? (
                      <div className="w-full min-h-[40px] px-2.5 rounded-xl bg-slate-900/90 border border-cyan-400/45 text-cyan-200 text-xs font-bold flex items-center justify-center gap-1">
                        <Check className="w-3.5 h-3.5 shrink-0" />
                        <span>{en ? 'In Garage' : 'В гараже'}</span>
                      </div>
                    ) : isPassed ? (
                      <div className="w-full min-h-[40px] px-2.5 rounded-xl bg-slate-900/50 border border-slate-800/75 text-slate-500 text-xs font-bold flex items-center justify-center gap-1">
                        <Check className="w-3.5 h-3.5 shrink-0" />
                        <span>{en ? 'Passed Stage' : 'Пройдено'}</span>
                      </div>
                    ) : gate.allowed ? (
                      <ShopPriceButton
                        price={car.price}
                        balance={state.balance}
                        en={en}
                        dataTour="shop-buy"
                        emphasis
                        onClick={() =>
                          requestPurchase({
                            title: en ? car.enName : car.ruName,
                            price: car.price,
                            icon: car.icon,
                            chips: displayChips,
                            upkeepDelta: car.weeklyUpkeep - activeCar.weeklyUpkeep,
                            onConfirm: () => onBuyCar(car.id),
                          })
                        }
                      />
                    ) : gate.status === 'blocked_by_other_category' ? (
                      <button
                        type="button"
                        onClick={() =>
                          redirectToStoryItem(gate.redirectCategory || 'housing', gate.requiredId)
                        }
                        className="w-full min-h-[40px] px-2 py-1 rounded-xl bg-amber-500/18 hover:bg-amber-500/28 border border-amber-400/55 text-amber-200 text-[10px] font-extrabold leading-snug flex items-center justify-center gap-1 text-center whitespace-normal transition active:scale-[0.97]"
                      >
                        <span className="shrink-0">{gate.requiredIcon}</span>
                        <span>
                          {en
                            ? `Need: ${gate.requiredNameEn} →`
                            : `Сначала: ${gate.requiredNameRu} →`}
                        </span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => redirectToStoryItem('cars', gate.requiredId)}
                        className="w-full min-h-[40px] px-2 py-1 rounded-xl bg-slate-950 border border-slate-800/90 text-slate-400 text-[10px] font-bold leading-snug flex items-center justify-center gap-1 text-center whitespace-normal"
                      >
                        <Lock className="w-3 h-3 shrink-0 text-slate-500" />
                        <span>
                          {gate.requiredNameRu
                            ? en
                              ? `Stage #${gate.requiredStepNum}: ${gate.requiredNameEn}`
                              : `Шаг #${gate.requiredStepNum}: ${gate.requiredNameRu}`
                            : `$${car.price.toLocaleString('en-US')}`}
                        </span>
                      </button>
                    )}
                      </div>
                    </React.Fragment>
                  );
                });
              })()}
            </div>
          </div>
        </div>
      )}

      {/* Clothes (Sequential 1..10 + Re-equip any owned outfit + Δ vs current max owned) */}
      {category === 'clothes' && (
        <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 overflow-hidden">
          <div className="px-3 sm:px-3.5 py-2.5 bg-sky-500/[0.06] border-b border-sky-400/20 flex items-center justify-between gap-2 text-xs min-w-0">
            <span className="inline-flex items-center gap-2 font-bold text-[13px] text-sky-200 tracking-tight truncate min-w-0 shrink-0">
              <span className="w-7 h-7 rounded-xl bg-gradient-to-br from-sky-400/32 to-sky-600/15 border border-sky-400/45 text-sky-200 shadow-[0_0_12px_rgba(56,189,248,0.24)] flex items-center justify-center shrink-0">
                <Shirt className="w-3.5 h-3.5" />
              </span>
              {t.clothesTitle}
            </span>
            <span className="inline-flex items-center gap-1.5 text-sky-300 font-semibold text-xs truncate max-w-[180px] sm:max-w-none">
              <span className="truncate">{en ? activeCloth.enName : activeCloth.ruName}</span>
              <span className="text-slate-500 select-none" aria-hidden="true">
                |
              </span>
              <span className="font-mono-num text-sky-200/90 shrink-0">
                {maxClothIdx + 1}/{CLOTHES.length}
              </span>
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
              {(() => {
                const entries = CLOTHES.map((cloth, idx) => ({ cloth, idx }));
                const equippedEntry = entries.filter(({ cloth }) => state.clothingId === cloth.id);
                const unownedEntries = entries.filter(({ cloth }) => !ownedClothesSet.has(cloth.id));
                const top = [...equippedEntry, ...unownedEntries];
                const bottom = entries.filter(
                  ({ cloth }) => ownedClothesSet.has(cloth.id) && state.clothingId !== cloth.id
                );
                const ordered = [...top, ...bottom];
                return ordered.map(({ cloth, idx }, orderIdx) => {
                  const showOwnedDivider = top.length > 0 && bottom.length > 0 && orderIdx === top.length;
                  const isOwned = ownedClothesSet.has(cloth.id);
                  const isEquipped = state.clothingId === cloth.id;
                  const isPassedOutfit = isOwned && !isEquipped;
                  const isNext = idx === maxClothIdx + 1;
                  const isLockedFuture = idx > maxClothIdx + 1;
                  const gate = getStoryPurchaseGate(state, 'clothing', cloth.id);
                  const isHighlighted = highlightedItemId === cloth.id;
                  const prevCloth = idx > 0 ? CLOTHES[idx - 1] : null;
                  const maxOwnedCloth = CLOTHES[maxClothIdx] || CLOTHES[0];
                  const rawChips = formatShopBonusChips(cloth.bonus, state.lang);
                  const isFuture = !isOwned && idx > maxClothIdx;
                  const displayChips = isFuture
                    ? formatShopBonusDeltaChips(cloth.bonus, maxOwnedCloth.bonus, state.lang)
                    : rawChips;

                  return (
                    <React.Fragment key={cloth.id}>
                      {showOwnedDivider && (
                        <div className="col-span-full flex items-center gap-2 pt-1.5 pb-0.5 text-[10.5px] font-bold uppercase tracking-wider text-slate-500">
                          <span className="h-px flex-1 bg-slate-800/90" />
                          <span className="whitespace-nowrap">
                            {en ? `Owned (${bottom.length})` : `Куплено (${bottom.length})`}
                          </span>
                          <span className="h-px flex-1 bg-slate-800/90" />
                        </div>
                      )}
                      <div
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
                          ? 'bg-gradient-to-br from-sky-500/26 via-sky-950/42 to-[#070b14] border-sky-400/55 shadow-[inset_0_1px_12px_rgba(56,189,248,0.22)]'
                          : isLockedFuture
                            ? 'bg-gradient-to-br from-sky-950/32 via-slate-900/72 to-[#060911] border-slate-800/90 opacity-70'
                            : 'bg-gradient-to-br from-sky-500/22 via-indigo-950/38 to-[#070b14] border-sky-400/35 shadow-[inset_0_1px_12px_rgba(56,189,248,0.16)]'
                      }`}
                    >
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_48%,rgba(56,189,248,0.28),transparent_64%)]"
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
                          tip={rawChips.length > 0 ? rawChips.map((c) => c.text).join(' | ') : undefined}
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

                    <div className="mt-auto pt-1.5 border-t border-slate-800/70 space-y-0.5">
                      {isFuture && displayChips.length > 0 && (
                        <div className="text-center text-[9px] font-bold uppercase tracking-wider text-slate-500">
                          {en ? 'vs best' : 'к лучшему'}
                        </div>
                      )}
                      <div className="flex flex-wrap items-center justify-center gap-1 text-[10px] font-mono-num font-bold text-center">
                        {(displayChips.length > 0 ? displayChips : rawChips).length > 0 ? (
                          (displayChips.length > 0 ? displayChips : rawChips).map((chip) => (
                            <span
                              key={chip.text}
                              className={`${STAT_TEXT_CLASS[chip.tone]} whitespace-nowrap`}
                            >
                              {chip.text}
                            </span>
                          ))
                        ) : (
                          <span className="text-slate-500 font-semibold">
                            {en ? 'Starter outfit' : 'Стартовый прикид'}
                          </span>
                        )}
                      </div>
                    </div>

                    {isEquipped ? (
                      <div className="w-full min-h-[40px] px-2.5 rounded-xl bg-slate-900/90 border border-sky-400/45 text-sky-200 text-xs font-bold flex items-center justify-center gap-1">
                        <Check className="w-3.5 h-3.5 shrink-0" />
                        <span>{en ? 'Equipped' : 'Надето'}</span>
                      </div>
                    ) : isOwned ? (
                      <button
                        type="button"
                        onClick={() => onEquipClothing(cloth.id)}
                        className="w-full min-h-[40px] px-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-bold transition active:scale-[0.97]"
                      >
                        {en ? 'Wear Outfit' : 'Надеть'}
                      </button>
                    ) : gate.allowed ? (
                      <ShopPriceButton
                        price={cloth.price}
                        balance={state.balance}
                        en={en}
                        dataTour="shop-buy"
                        emphasis
                        onClick={() =>
                          requestPurchase({
                            title: en ? cloth.enName : cloth.ruName,
                            price: cloth.price,
                            icon: cloth.icon,
                            chips: displayChips,
                            onConfirm: () => onBuyClothing(cloth.id),
                          })
                        }
                      />
                    ) : gate.status === 'blocked_by_other_category' ? (
                      <button
                        type="button"
                        onClick={() =>
                          redirectToStoryItem(gate.redirectCategory || 'cars', gate.requiredId)
                        }
                        className="w-full min-h-[40px] px-2 py-1 rounded-xl bg-amber-500/18 hover:bg-amber-500/28 border border-amber-400/55 text-amber-200 text-[10px] font-extrabold leading-snug flex items-center justify-center gap-1 text-center whitespace-normal transition active:scale-[0.97]"
                      >
                        <span className="shrink-0">{gate.requiredIcon}</span>
                        <span>
                          {en
                            ? `Need: ${gate.requiredNameEn} →`
                            : `Сначала: ${gate.requiredNameRu} →`}
                        </span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => redirectToStoryItem('clothing', gate.requiredId)}
                        className="w-full min-h-[40px] px-2 py-1 rounded-xl bg-slate-950 border border-slate-800/90 text-slate-400 text-[10px] font-bold leading-snug flex items-center justify-center gap-1 text-center whitespace-normal"
                      >
                        <Lock className="w-3 h-3 shrink-0 text-slate-500" />
                        <span>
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
                    </React.Fragment>
                  );
                });
              })()}
            </div>
          </div>
        </div>
      )}

      {category === 'themes' && onBuyUiTheme && onEquipUiTheme && (
        <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3">
          <UiThemePicker
            state={state}
            onEquipTheme={onEquipUiTheme}
            onBuyCashTheme={(themeId) => {
              const def = getUiThemeDef(themeId);
              if (!def.priceUsd) return;
              requestPurchase({
                title: en ? def.enTitle : def.ruTitle,
                price: def.priceUsd,
                icon: def.icon,
                chips: [],
                onConfirm: () => onBuyUiTheme(themeId),
              });
            }}
            onOpenPremiumThemes={onOpenPremiumThemes}
          />
        </div>
      )}

      {/* Compact confirmation modal for expensive purchases (>= $250) */}
      <ShopConfirmModal
        pending={pendingConfirm}
        balance={state.balance}
        en={en}
        onCancel={() => setPendingConfirm(null)}
      />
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
    a.unlockedUiThemes === b.unlockedUiThemes &&
    a.equippedUiThemeId === b.equippedUiThemeId &&
    a.storySeenIds === b.storySeenIds &&
    a.donate === b.donate &&
    a.customSyndicate === b.customSyndicate &&
    a.syndicateId === b.syndicateId &&
    a.debt === b.debt &&
    a.day === b.day
  );
});
