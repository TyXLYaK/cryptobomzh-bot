import React, { useState } from 'react';
import { Banknote, Check, Clock, ShieldCheck, Sparkles, Star, Zap } from 'lucide-react';
import type { DonateTab, GameState } from '../types/game';
import {
  DONATE_CATALOG,
  DONATE_CONFIG,
  getBoostRemainingMs,
  getDailyCashPacksUsed,
  type DonateSkuDef,
} from '../core/donate';
import { formatDurationHhMmSs, formatUsd } from '../utils/gameEngine';

interface DonatePanelProps {
  state: GameState;
  playerName: string;
  nowMs: number;
  busySkuId: string | null;
  onBuySku: (sku: DonateSkuDef) => void;
  onEquipCosmetic: (cosmeticId: string) => void;
}

export const DonatePanel: React.FC<DonatePanelProps> = ({
  state,
  playerName,
  nowMs,
  busySkuId,
  onBuySku,
  onEquipCosmetic,
}) => {
  const [tab, setTab] = useState<DonateTab>('cosmetics');
  const isEn = state.lang === 'en';

  const cosmeticsSkus = DONATE_CATALOG.filter((item) => item.category === 'cosmetics');
  const boostSkus = DONATE_CATALOG.filter((item) => item.category === 'boosts');
  const cashSkus = DONATE_CATALOG.filter((item) => item.category === 'cash');

  const dailyCashUsed = getDailyCashPacksUsed(state.donate, nowMs);
  const dailyCashLeft = Math.max(0, DONATE_CONFIG.maxCashPacksPerUtcDay - dailyCashUsed);

  const tabs: Array<{ id: DonateTab; label: string; icon: React.ReactNode }> = [
    {
      id: 'cosmetics',
      label: isEn ? 'Style' : 'Стиль',
      icon: <Sparkles className="w-3.5 h-3.5 shrink-0" />,
    },
    {
      id: 'boosts',
      label: isEn ? 'Boosts' : 'Бусты',
      icon: <Zap className="w-3.5 h-3.5 shrink-0" />,
    },
    {
      id: 'cash',
      label: isEn ? 'Cash' : 'Кэш',
      icon: <Banknote className="w-3.5 h-3.5 shrink-0" />,
    },
  ];

  const activeBoostEntries = boostSkus
    .map((sku) => ({
      sku,
      remMs: sku.boostId ? getBoostRemainingMs(state.donate, sku.boostId, nowMs) : 0,
    }))
    .filter((entry) => entry.remMs > 0);

  return (
    <div className="screen-enter space-y-3">
      {/* Header & Telegram Stars Readiness Banner */}
      <div className="rounded-2xl bg-[#0c101b] border border-amber-400/30 p-4 space-y-2.5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-white flex items-center gap-1.5">
              <Star className="w-4 h-4 text-amber-300 shrink-0 fill-amber-300/25" />
              <span>{isEn ? 'Telegram Stars Store' : 'Магазин Telegram Stars'}</span>
            </h2>
            <p className="text-xs text-slate-400 mt-1 leading-relaxed">
              {isEn
                ? 'Exclusive profile frames, gentle comfort boosts, and daily-capped cash packs.'
                : 'Эксклюзивные рамки профиля, мягкие бусты комфорта и наборы кэша с честным дневным лимитом.'}
            </p>
          </div>
          <div className="text-right font-mono-num shrink-0">
            <div className="text-[11px] text-slate-400">{isEn ? 'Currency' : 'Оплата'}</div>
            <div className="text-sm font-extrabold text-amber-300 whitespace-nowrap">⭐ Stars</div>
          </div>
        </div>

        <div className="pt-2.5 border-t border-slate-800/80 flex items-center gap-2 text-[11px] text-slate-300">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          <span className="leading-snug">
            {isEn
              ? 'Preview showcase: payments activate automatically once the Telegram bot & backend are connected.'
              : 'Витрина готова: оплата через Telegram Stars заработает сразу после подключения бота и сервера.'}
          </span>
        </div>
      </div>

      {/* 3-Tab Segmented Switcher: Стиль · Бусты · Кэш */}
      <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-1.5 grid grid-cols-3 gap-1.5">
        {tabs.map((item) => {
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`min-h-[44px] px-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition whitespace-nowrap ${
                active
                  ? 'bg-amber-500/20 border border-amber-400/45 text-amber-200'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {item.icon}
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: EXCLUSIVE COSMETICS */}
      {tab === 'cosmetics' && (
        <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-bold text-sm text-white">
              {isEn ? 'Exclusive Frames' : 'Эксклюзивная кастомизация'}
            </span>
            <span className="text-slate-400 font-mono-num whitespace-nowrap">
              {isEn ? 'Stars only' : 'Только за Stars'}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {cosmeticsSkus.map((sku) => {
              const owned = Boolean(sku.cosmeticId && state.unlockedCosmetics.includes(sku.cosmeticId));
              const equipped = Boolean(sku.cosmeticId && state.equippedCosmeticId === sku.cosmeticId);
              const busy = busySkuId === sku.id;

              return (
                <div
                  key={sku.id}
                  className={`rounded-xl bg-[#070a12] border p-3.5 flex flex-col justify-between gap-3 ${
                    equipped ? 'border-emerald-400/50' : 'border-slate-800/90'
                  }`}
                >
                  <div className="space-y-2.5">
                    {/* Live Avatar Frame Preview */}
                    <div className="flex items-center gap-3">
                      <div
                        className={`w-12 h-12 rounded-xl bg-slate-900 border flex items-center justify-center text-2xl shrink-0 ${
                          sku.previewRingClass || 'border-slate-700'
                        }`}
                      >
                        {state.avatar}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-white truncate">
                            {isEn ? sku.enTitle : sku.ruTitle}
                          </span>
                          <span className="text-xs font-extrabold font-mono-num text-amber-300 shrink-0 whitespace-nowrap">
                            {sku.stars} ⭐
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 text-[11px] text-slate-400 mt-0.5 truncate">
                          <span className={`font-semibold truncate ${sku.previewAccentClass || 'text-slate-300'}`}>
                            {playerName}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="shrink-0">{isEn ? sku.enTag : sku.ruTag}</span>
                        </div>
                      </div>
                    </div>

                    <p className="text-xs text-slate-400 leading-relaxed">
                      {isEn ? sku.enDesc : sku.ruDesc}
                    </p>
                  </div>

                  {owned && sku.cosmeticId ? (
                    <button
                      type="button"
                      disabled={equipped}
                      onClick={() => onEquipCosmetic(sku.cosmeticId!)}
                      className={`w-full min-h-[44px] rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition whitespace-nowrap ${
                        equipped
                          ? 'bg-emerald-500/20 border border-emerald-500/40 text-emerald-300'
                          : 'bg-slate-800 hover:bg-slate-700 text-white'
                      }`}
                    >
                      {equipped && <Check className="w-3.5 h-3.5" />}
                      <span>
                        {equipped
                          ? isEn
                            ? 'Equipped'
                            : 'Надето'
                          : isEn
                            ? 'Equip Frame'
                            : 'Надеть рамку'}
                      </span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onBuySku(sku)}
                      className="w-full min-h-[44px] rounded-xl bg-amber-500/20 hover:bg-amber-500/30 active:scale-[0.99] border border-amber-400/45 text-amber-100 text-xs font-extrabold font-mono-num transition disabled:opacity-50 whitespace-nowrap"
                    >
                      {busy
                        ? isEn
                          ? 'Opening Telegram...'
                          : 'Открываем оплату...'
                        : isEn
                          ? `Unlock · ${sku.stars} ⭐`
                          : `Купить · ${sku.stars} ⭐`}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 2: SOFT BOOSTS */}
      {tab === 'boosts' && (
        <div className="space-y-3">
          {activeBoostEntries.length > 0 && (
            <div className="rounded-2xl bg-[#0c101b] border border-emerald-500/35 p-3.5 space-y-2">
              <div className="text-xs font-bold text-emerald-300">
                {isEn ? 'Active Boosts' : 'Активные бусты'}
              </div>
              <div className="space-y-1.5">
                {activeBoostEntries.map(({ sku, remMs }) => (
                  <div
                    key={sku.id}
                    className="flex items-center justify-between gap-2 text-xs font-mono-num"
                  >
                    <span className="text-white font-semibold truncate">
                      {sku.icon} {isEn ? sku.enTitle : sku.ruTitle}
                    </span>
                    <span className="text-emerald-300 flex items-center gap-1 shrink-0">
                      <Clock className="w-3 h-3" />
                      <span>{formatDurationHhMmSs(remMs, state.lang)}</span>
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-bold text-sm text-white">
                {isEn ? 'Soft Comfort Boosts' : 'Мягкие бусты'}
              </span>
              <span className="text-slate-400 whitespace-nowrap">
                {isEn ? 'No pay-to-win' : 'Без pay-to-win'}
              </span>
            </div>

            <div className="space-y-2.5">
              {boostSkus.map((sku) => {
                const remMs = sku.boostId ? getBoostRemainingMs(state.donate, sku.boostId, nowMs) : 0;
                const active = remMs > 0;
                const busy = busySkuId === sku.id;

                return (
                  <div
                    key={sku.id}
                    className={`rounded-xl bg-[#070a12] border p-3.5 space-y-3 ${
                      active ? 'border-emerald-500/45' : 'border-slate-800/90'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-center text-xl shrink-0">
                          {sku.icon}
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-white truncate">
                            {isEn ? sku.enTitle : sku.ruTitle}
                          </div>
                          <div className="text-[11px] text-slate-400 mt-0.5 flex items-center gap-1.5 font-mono-num">
                            <span>{isEn ? sku.enTag : sku.ruTag}</span>
                            {active && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-emerald-300 font-semibold">
                                  {isEn ? 'Left' : 'Осталось'} {formatDurationHhMmSs(remMs, state.lang)}
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                      <span className="text-xs font-extrabold font-mono-num text-amber-300 shrink-0 whitespace-nowrap">
                        {sku.stars} ⭐
                      </span>
                    </div>

                    <p className="text-xs text-slate-400 leading-relaxed">
                      {isEn ? sku.enDesc : sku.ruDesc}
                    </p>

                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onBuySku(sku)}
                      className="w-full min-h-[44px] rounded-xl bg-amber-500/20 hover:bg-amber-500/30 active:scale-[0.99] border border-amber-400/45 text-amber-100 text-xs font-extrabold font-mono-num transition disabled:opacity-50 whitespace-nowrap"
                    >
                      {busy
                        ? isEn
                          ? 'Opening Telegram...'
                          : 'Открываем оплату...'
                        : active
                          ? isEn
                            ? `Extend · ${sku.stars} ⭐`
                            : `Продлить · ${sku.stars} ⭐`
                          : isEn
                            ? `Activate · ${sku.stars} ⭐`
                            : `Активировать · ${sku.stars} ⭐`}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: CASH PACKS */}
      {tab === 'cash' && (
        <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-bold text-sm text-white">
              {isEn ? 'Cash Packs' : 'Наборы кэша'}
            </span>
            <span className="font-mono-num text-slate-300 whitespace-nowrap">
              {isEn ? 'Daily limit:' : 'Лимит/день:'}{' '}
              <strong className={dailyCashLeft > 0 ? 'text-emerald-300' : 'text-rose-400'}>
                {dailyCashUsed}/{DONATE_CONFIG.maxCashPacksPerUtcDay}
              </strong>
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {cashSkus.map((sku) => {
              const busy = busySkuId === sku.id;
              const capReached = dailyCashLeft <= 0;

              return (
                <div
                  key={sku.id}
                  className="rounded-xl bg-[#070a12] border border-slate-800/90 p-3.5 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-white truncate">
                        {sku.icon} {isEn ? sku.enTitle : sku.ruTitle}
                      </span>
                      <span className="text-xs font-extrabold font-mono-num text-amber-300 shrink-0 whitespace-nowrap">
                        {sku.stars} ⭐
                      </span>
                    </div>

                    <div className="flex items-baseline gap-2 font-mono-num">
                      <span className="text-lg font-extrabold text-emerald-400">
                        +{formatUsd(sku.cashAmount ?? 0, 0)}
                      </span>
                      {sku.bonusPct && (
                        <span className="text-[11px] font-bold text-amber-300">
                          · +{sku.bonusPct}% {isEn ? 'bonus' : 'бонус'}
                        </span>
                      )}
                    </div>

                    <p className="text-xs text-slate-400 leading-relaxed">
                      {isEn ? sku.enDesc : sku.ruDesc}
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={busy || capReached}
                    onClick={() => onBuySku(sku)}
                    className="w-full min-h-[44px] rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 active:scale-[0.99] border border-emerald-400/45 text-emerald-100 text-xs font-extrabold font-mono-num transition disabled:opacity-45 whitespace-nowrap"
                  >
                    {capReached
                      ? isEn
                        ? 'Daily limit reached'
                        : 'Лимит на сегодня исчерпан'
                      : busy
                        ? isEn
                          ? 'Opening Telegram...'
                          : 'Открываем оплату...'
                        : isEn
                          ? `Buy · ${sku.stars} ⭐`
                          : `Купить · ${sku.stars} ⭐`}
                  </button>
                </div>
              );
            })}
          </div>

          <p className="text-[11px] text-slate-400 leading-relaxed pt-1">
            {isEn
              ? `Fair-play rule: max ${DONATE_CONFIG.maxCashPacksPerUtcDay} cash packs per UTC day so seasonal rankings stay competitive.`
              : `Честный баланс: не более ${DONATE_CONFIG.maxCashPacksPerUtcDay} наборов кэша в сутки (UTC), чтобы рейтинг сезона оставался честным.`}
          </p>
        </div>
      )}
    </div>
  );
};
