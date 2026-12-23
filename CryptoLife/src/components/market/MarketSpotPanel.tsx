import React from 'react';
import { Clock, X } from 'lucide-react';
import { I18N } from '../../data/gameData';
import type { Coin, CoinId, GameState, SpotOrderMode, SpotSide } from '../../types/game';
import { getLegacySellLimitQty } from '../../core/limitOrders';
import {
  formatCoinQty,
  formatUsd,
  formatUsdUnit,
  getSpotBreakevenPrice,
  getUpdatedAvgEntry,
} from '../../utils/gameEngine';
import type { SoundKind } from '../../utils/soundFx';
import { EnergyIcon } from '../HudIcons';
import { InfoNotePopover } from '../InfoNotePopover';
import { SpotProtectionBox } from './SpotProtectionBox';

export interface MarketSpotPanelProps {
  state: GameState;
  activeCoin: Coin;
  isRookieMarket: boolean;
  limitOrdersUnlocked: boolean;
  effectiveSpotMode: SpotOrderMode;
  maxLimitOrders: number;
  spotLiquidDepthUsd: number;
  spotFeeRate: number;
  spotInputUnit: 'usd' | 'coin';
  spotQty: number;
  spotQtyDraft: string | null;
  spotPresetFrac: number | null;
  limitPriceInput: string;
  buySpotQty: number;
  sellSpotQty: number;
  effectiveBuyPrice: number;
  spotBuyFocusCost: number;
  spotSellFocusCost: number;
  totalMarketSlip: number;
  heldSellSlipRate?: number;
  fatigueSlipRate: number;
  spotCooldownLeftSec: number;
  spotBuyEstUsd: number;
  spotSellEstUsd: number;
  spotSellEstPnl: number | null;
  tourSandboxActive: boolean;
  heldQty: number;
  avgEntry?: number;
  onChangeSpotOrderMode: (mode: SpotOrderMode) => void;
  onChangeSpotInputUnit: (unit: 'usd' | 'coin') => void;
  onChangeSpotQty: (qty: number) => void;
  onChangeSpotQtyDraft: (draft: string | null) => void;
  onChangeSpotPresetFrac: (frac: number | null) => void;
  onChangeLimitPriceInput: (val: string) => void;
  onSubmitSpotOrder: (side: SpotSide) => void;
  onCancelLimitOrder: (orderId: string) => void;
  onSetSpotProtection?: (
    coinId: CoinId,
    tpPct: number | null,
    slPct: number | null,
    trailingPct: number | null
  ) => void;
  onOpenShopUpgrades?: () => void;
  playSfx?: (kind: SoundKind) => void;
}

export const MarketSpotPanel: React.FC<MarketSpotPanelProps> = ({
  state,
  activeCoin,
  isRookieMarket,
  limitOrdersUnlocked,
  effectiveSpotMode,
  maxLimitOrders,
  spotLiquidDepthUsd,
  spotFeeRate,
  spotInputUnit,
  spotQty,
  spotQtyDraft,
  spotPresetFrac,
  limitPriceInput,
  buySpotQty,
  sellSpotQty,
  effectiveBuyPrice,
  spotBuyFocusCost,
  spotSellFocusCost,
  totalMarketSlip,
  heldSellSlipRate,
  fatigueSlipRate,
  spotCooldownLeftSec,
  spotBuyEstUsd,
  spotSellEstUsd,
  spotSellEstPnl,
  tourSandboxActive,
  heldQty,
  avgEntry,
  onChangeSpotOrderMode,
  onChangeSpotInputUnit,
  onChangeSpotQty,
  onChangeSpotQtyDraft,
  onChangeSpotPresetFrac,
  onChangeLimitPriceInput,
  onSubmitSpotOrder,
  onCancelLimitOrder,
  onSetSpotProtection,
  onOpenShopUpgrades,
  playSfx,
}) => {
  const t = I18N[state.lang];
  const en = state.lang === 'en';

  return (
    <div className="space-y-1.5 pt-0.5" data-tour="market-spot-panel">
      {/* Market / Limit Mode Row (Buy & Sell live directly on the dual action buttons below) */}
      {limitOrdersUnlocked && (
        <div className="flex items-center gap-1.5">
          <div className="grid grid-cols-2 gap-0.5 p-0.5 rounded-lg bg-[#070a12] ring-1 ring-slate-800/80 flex-1 min-w-0">
            <button
              type="button"
              onClick={() => {
                playSfx?.('click');
                onChangeSpotOrderMode('market');
              }}
              className={`min-h-[34px] px-2 rounded-md text-xs transition whitespace-nowrap ${
                effectiveSpotMode === 'market'
                  ? 'bg-gradient-to-b from-slate-200/20 to-slate-400/10 text-slate-50 font-bold ring-1 ring-sky-300/75 shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_0_10px_rgba(125,211,252,0.16)]'
                  : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/50 font-semibold'
              }`}
            >
              {t.spotModeMarket}
            </button>
            <button
              type="button"
              data-tour="market-mode"
              onClick={() => {
                playSfx?.('click');
                onChangeSpotOrderMode('limit');
              }}
              className={`min-h-[34px] px-2 rounded-md text-xs font-mono-num transition whitespace-nowrap ${
                effectiveSpotMode === 'limit'
                  ? 'bg-gradient-to-b from-slate-200/20 to-slate-400/10 text-slate-50 font-bold ring-1 ring-sky-300/75 shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_0_10px_rgba(125,211,252,0.16)]'
                  : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/50 font-semibold'
              }`}
            >
              {en ? 'Limit' : 'Лимит'} {state.spotLimitOrders.length}/{maxLimitOrders}
            </button>
          </div>

          <InfoNotePopover
            title={
              effectiveSpotMode === 'limit'
                ? en
                  ? 'Limit Orders (24/7)'
                  : 'Лимитные ордера (24/7)'
                : en
                  ? 'Spot & Orderbook Depth'
                  : 'Спот и глубина стакана'
            }
            body={
              effectiveSpotMode === 'limit'
                ? en
                  ? 'Auto-executes at your target price with zero slippage — even while you are offline. Upgrade housing to hold more simultaneous limit orders.'
                  : 'Срабатывает автоматически, когда курс доходит до вашей цели — без проскальзывания и даже в оффлайне. Новое жильё увеличивает число ордеров.'
                : en
                  ? `Direct coin buy/sell with no liquidation. Current liquid depth is ${formatUsd(spotLiquidDepthUsd, 0)} — bigger orders add slippage.`
                  : `Покупка и продажа монет без риска ликвидации. Глубина стакана сейчас ${formatUsd(spotLiquidDepthUsd, 0)} — ордера крупнее дают проскальзывание.`
            }
            tip={
              en
                ? `Current spot fee: ${(spotFeeRate * 100).toFixed(2)}% (lowered by upgrades, P2P trust, and clan buffs).`
                : `Комиссия спота сейчас: ${(spotFeeRate * 100).toFixed(2)}% (снижается апгрейдами, доверием P2P и бафами клана).`
            }
            ariaLabel={en ? 'Spot trading details' : 'Подробнее о споте и лимитах'}
            tone="emerald"
            buttonClassName="w-8 h-8 rounded-lg bg-slate-900/60 hover:bg-slate-800 text-slate-400 hover:text-white flex items-center justify-center shrink-0 transition"
          />
        </div>
      )}

      {/* Clean Custom Amount Input with Proportional $ / Coin Unit Switcher */}
      <div className="flex items-center gap-1.5">
        <div className="flex items-center gap-2 h-10 flex-1 min-w-0 rounded-xl bg-[#070a12] border border-slate-700/90 pl-3 pr-1 focus-within:border-sky-300/75 transition-colors">
          {spotInputUnit === 'usd' && (
            <span className="text-xs font-extrabold text-slate-300 shrink-0 pointer-events-none">$</span>
          )}
          <input
            type="text"
            inputMode="decimal"
            value={
              spotQtyDraft !== null
                ? spotQtyDraft
                : spotPresetFrac !== null
                  ? ''
                  : spotQty > 0
                    ? String(spotQty)
                    : ''
            }
            placeholder={
              spotPresetFrac !== null
                ? en
                  ? `${Math.round(spotPresetFrac * 100)}% preset | or type ${spotInputUnit === 'usd' ? '$' : activeCoin.name}`
                  : `Пресет ${Math.round(spotPresetFrac * 100)}% | или введи ${spotInputUnit === 'usd' ? '$' : activeCoin.name}`
                : '0'
            }
            onFocus={() => {
              if (spotPresetFrac !== null) {
                onChangeSpotQtyDraft('');
              } else {
                onChangeSpotQtyDraft(spotQty > 0 ? String(spotQty) : '');
              }
            }}
            onChange={(e) => {
              const raw = e.target.value.replace(',', '.');
              if (raw === '' || /^\d*\.?\d*$/.test(raw)) {
                onChangeSpotPresetFrac(null);
                onChangeSpotQtyDraft(raw);
                onChangeSpotQty(Math.max(0, Number(raw) || 0));
              }
            }}
            onBlur={() => {
              if (spotQtyDraft === '' && spotPresetFrac === null && spotQty <= 0) {
                onChangeSpotPresetFrac(0.25);
              }
              onChangeSpotQtyDraft(null);
            }}
            aria-label={t.spotBuyTab}
            className="flex-1 min-w-0 bg-transparent text-xs sm:text-sm font-bold text-white placeholder:text-slate-500 placeholder:font-medium focus:outline-none font-mono-num"
          />
          <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-900/95 shrink-0">
            <button
              type="button"
              onClick={() => {
                playSfx?.('click');
                if (spotInputUnit !== 'usd') {
                  if (spotPresetFrac === null && spotQty > 0 && activeCoin.price > 0) {
                    onChangeSpotQty(Number((spotQty * activeCoin.price).toFixed(2)));
                  }
                  onChangeSpotInputUnit('usd');
                  onChangeSpotQtyDraft(null);
                }
              }}
              className={`min-h-[32px] min-w-[36px] px-2.5 rounded-md text-xs font-extrabold font-mono-num flex items-center justify-center transition active:scale-95 ${
                spotInputUnit === 'usd'
                  ? 'bg-gradient-to-b from-slate-200/20 to-slate-400/10 text-slate-50 ring-1 ring-sky-300/75 shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_0_8px_rgba(125,211,252,0.14)]'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              $
            </button>
            <button
              type="button"
              onClick={() => {
                playSfx?.('click');
                if (spotInputUnit !== 'coin') {
                  if (spotPresetFrac === null && spotQty > 0 && activeCoin.price > 0) {
                    onChangeSpotQty(Number((spotQty / activeCoin.price).toFixed(6)));
                  }
                  onChangeSpotInputUnit('coin');
                  onChangeSpotQtyDraft(null);
                }
              }}
              className={`min-h-[32px] min-w-[46px] px-2.5 rounded-md text-xs font-extrabold font-mono-num flex items-center justify-center transition active:scale-95 ${
                spotInputUnit === 'coin'
                  ? 'bg-gradient-to-b from-slate-200/20 to-slate-400/10 text-slate-50 ring-1 ring-sky-300/75 shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_0_8px_rgba(125,211,252,0.14)]'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              {activeCoin.name}
            </button>
          </div>
        </div>
        {!limitOrdersUnlocked && (
          <InfoNotePopover
            title={en ? 'Spot Trading' : 'Спот-торговля'}
            body={
              en
                ? `Direct coin buy/sell with no liquidation. Current liquid depth is ${formatUsd(spotLiquidDepthUsd, 0)} — bigger orders add slippage.`
                : `Покупка и продажа монет без риска ликвидации. Глубина стакана сейчас ${formatUsd(spotLiquidDepthUsd, 0)} — ордера крупнее дают проскальзывание.`
            }
            tip={
              en
                ? `Current spot fee: ${(spotFeeRate * 100).toFixed(2)}% (lowered by upgrades, P2P trust, and clan buffs).`
                : `Комиссия спота сейчас: ${(spotFeeRate * 100).toFixed(2)}% (снижается апгрейдами, доверием P2P и бафами клана).`
            }
            ariaLabel={en ? 'Spot trading details' : 'Подробнее о споте'}
            tone="emerald"
            buttonClassName="w-9 h-10 rounded-lg bg-slate-900/60 hover:bg-slate-800 text-slate-400 hover:text-white flex items-center justify-center shrink-0 transition"
          />
        )}
      </div>

      {effectiveSpotMode === 'limit' && (
        <div
          data-tour="market-limit-price"
          className="flex items-center gap-1 rounded-xl bg-[#070a12] border border-sky-500/30 px-2 py-1"
        >
          <span className="text-[11px] font-bold text-sky-300 shrink-0">
            {en ? 'Target' : 'Цена'}
          </span>
          <input
            type="number"
            min={0.000001}
            step="any"
            value={limitPriceInput}
            onChange={(e) => onChangeLimitPriceInput(e.target.value)}
            className="flex-1 min-w-0 min-h-[34px] bg-transparent px-1 text-xs font-bold text-sky-100 focus:outline-none font-mono-num"
          />
          {[-0.05, -0.02, 0.02, 0.05].map((pct) => (
            <button
              key={pct}
              type="button"
              onClick={() => {
                const val = Number(
                  (activeCoin.price * (1 + pct)).toFixed(activeCoin.price < 0.01 ? 6 : 4)
                );
                onChangeLimitPriceInput(String(val));
              }}
              className="min-h-[34px] px-2 rounded-md bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] font-bold text-slate-300 font-mono-num shrink-0"
            >
              {pct > 0 ? `+${pct * 100}%` : `${pct * 100}%`}
            </button>
          ))}
        </div>
      )}

      {/* Quick 25/50/75/100% Presets (single recessed borderless tray) */}
      <div
        className="grid grid-cols-4 gap-0.5 p-0.5 rounded-lg bg-[#070a12] ring-1 ring-slate-800/80"
        data-tour="market-pct"
      >
        {[0.25, 0.5, 0.75, 1].map((frac) => {
          const isSelected = spotPresetFrac === frac;
          return (
            <button
              key={frac}
              type="button"
              onClick={() => {
                playSfx?.('click');
                onChangeSpotPresetFrac(frac);
                onChangeSpotQtyDraft(null);
              }}
              className={`min-h-[36px] rounded-md text-xs font-mono-num transition active:scale-95 ${
                isSelected
                  ? 'bg-gradient-to-b from-slate-200/20 to-slate-400/10 text-slate-50 font-bold ring-1 ring-sky-300/75 shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_0_10px_rgba(125,211,252,0.16)]'
                  : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/50 font-semibold'
              }`}
            >
              {frac === 1 ? '100%' : `${frac * 100}%`}
            </button>
          );
        })}
      </div>

      {/* High-Contrast Execution Summary Bar: Entry, Exchange Fee, Spread & Energy */}
      <div className="space-y-1 pt-0.5">
        <div className="rounded-xl bg-[#070a12] border border-slate-800/90 px-2.5 py-1.5 text-[11px] font-mono-num tabular-nums">
          <div className="flex items-center justify-between gap-2 min-w-0">
            <div className="flex items-center gap-2 min-w-0 truncate">
              {effectiveSpotMode === 'market' && buySpotQty > 0 ? (
                <span className="inline-flex items-center gap-1 whitespace-nowrap">
                  <span className="text-slate-400 font-semibold">
                    {en ? 'Entry' : 'Вход'}
                  </span>
                  <strong className="text-white font-extrabold">
                    ~{formatUsdUnit(effectiveBuyPrice)}
                  </strong>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 whitespace-nowrap">
                  <span className="text-slate-400 font-semibold">
                    {en ? 'Fee' : 'Комиссия'}
                  </span>
                  <strong className="text-amber-200 font-extrabold">
                    {(spotFeeRate * 100).toFixed(2)}%
                  </strong>
                  {effectiveSpotMode === 'limit' && (
                    <span className="text-sky-300/90 font-semibold">
                      | 24/7
                    </span>
                  )}
                </span>
              )}
            </div>
            <div className="shrink-0 inline-flex items-center gap-1.5 whitespace-nowrap">
              <span className="text-emerald-300 font-extrabold inline-flex items-center gap-0.5">
                <span>{en ? 'Buy' : 'Куп.'}</span>
                <EnergyIcon className="w-3 h-3 shrink-0" />
                <span>-{spotBuyFocusCost}</span>
              </span>
              <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
              <span className="text-slate-200 font-bold inline-flex items-center gap-0.5">
                <span>{en ? 'Sell' : 'Прод.'}</span>
                <EnergyIcon className="w-3 h-3 shrink-0" />
                <span>{spotSellFocusCost > 0 ? `-${spotSellFocusCost}` : '0'}</span>
              </span>
            </div>
          </div>
          {effectiveSpotMode === 'market' && (buySpotQty > 0 || totalMarketSlip > 0.0005) && (
            <div className="flex items-center justify-between gap-2 pt-1 mt-1 border-t border-slate-800/70">
              {buySpotQty > 0 ? (
                <span className="inline-flex items-center gap-1 whitespace-nowrap">
                  <span className="text-slate-400 font-semibold">
                    {en ? 'Fee' : 'Комиссия'}
                  </span>
                  <strong className="text-amber-200 font-extrabold">
                    {(spotFeeRate * 100).toFixed(2)}%
                  </strong>
                </span>
              ) : (
                <span />
              )}
              {totalMarketSlip > 0.0005 && (
                <span
                  className={`inline-flex items-center gap-1 whitespace-nowrap font-extrabold ${
                    totalMarketSlip >= 0.004 || fatigueSlipRate > 0
                      ? 'text-amber-300'
                      : 'text-slate-300'
                  }`}
                >
                  <span>
                    {en ? 'Spread' : 'Спред'} +{(totalMarketSlip * 100).toFixed(1)}%
                  </span>
                  {fatigueSlipRate > 0 && (
                    <span className="inline-flex items-center gap-1">
                      <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
                      <span>{en ? 'Fatigue' : 'Устал.'}</span>
                    </span>
                  )}
                </span>
              )}
            </div>
          )}
          {heldQty > 0 && typeof avgEntry === 'number' && avgEntry > 0 && activeCoin.price > 0 && (() => {
            const breakevenPrice = getSpotBreakevenPrice(
              avgEntry,
              heldSellSlipRate ?? totalMarketSlip,
              spotFeeRate
            );
            const inProfit = activeCoin.price >= breakevenPrice;
            const gapPct = ((breakevenPrice - activeCoin.price) / activeCoin.price) * 100;
            return (
              <div className="flex items-center justify-between gap-2 pt-1 mt-1 border-t border-slate-800/70">
                <span className="inline-flex items-center gap-1 whitespace-nowrap">
                  <span className="text-slate-400 font-semibold">
                    {en ? 'Breakeven' : 'Безубыток'}
                  </span>
                  <strong className={inProfit ? 'text-emerald-300 font-extrabold' : 'text-amber-200 font-extrabold'}>
                    {formatUsdUnit(breakevenPrice)}
                  </strong>
                </span>
                <span
                  className={`whitespace-nowrap font-extrabold ${
                    inProfit ? 'text-emerald-400' : 'text-amber-300'
                  }`}
                >
                  {inProfit
                    ? en
                      ? 'in profit'
                      : 'в плюсе'
                    : en
                      ? `+${gapPct.toFixed(gapPct >= 10 ? 1 : 2)}% to even`
                      : `до нуля +${gapPct.toFixed(gapPct >= 10 ? 1 : 2)}%`}
                </span>
              </div>
            );
          })()}
          {heldQty > 0 &&
            typeof avgEntry === 'number' &&
            avgEntry > 0 &&
            buySpotQty > 0 &&
            effectiveBuyPrice > 0 &&
            (() => {
              const lockedSellQty = getLegacySellLimitQty(state.spotLimitOrders, activeCoin.id);
              const nextAvg = getUpdatedAvgEntry(
                heldQty + lockedSellQty,
                avgEntry,
                buySpotQty,
                effectiveBuyPrice
              );
              const diffPct = ((nextAvg - avgEntry) / avgEntry) * 100;
              if (!Number.isFinite(nextAvg) || nextAvg <= 0 || Math.abs(diffPct) < 0.05) {
                return null;
              }
              const lowered = nextAvg < avgEntry;
              return (
                <div className="flex items-center justify-between gap-2 pt-1 mt-1 border-t border-slate-800/70">
                  <span className="inline-flex items-center gap-1 whitespace-nowrap min-w-0 truncate">
                    <span className="text-slate-400 font-semibold">
                      {en ? 'New avg' : 'Новая ср.'}
                    </span>
                    <span className="text-slate-400 font-semibold">
                      {formatUsdUnit(avgEntry)} →
                    </span>
                    <strong className={lowered ? 'text-emerald-300 font-extrabold' : 'text-amber-200 font-extrabold'}>
                      {formatUsdUnit(nextAvg)}
                    </strong>
                  </span>
                  <span
                    className={`whitespace-nowrap font-extrabold shrink-0 ${
                      lowered ? 'text-emerald-400' : 'text-amber-300'
                    }`}
                  >
                    {diffPct > 0 ? '+' : ''}
                    {diffPct.toFixed(Math.abs(diffPct) >= 10 ? 1 : 2)}%
                  </span>
                </div>
              );
            })()}
        </div>
        {effectiveSpotMode === 'market' && state.stats.tradesCount < 5 && (
          <div className="px-0.5 text-[11px] text-slate-400/95 leading-snug">
            {en
              ? 'Tip: Entry price is slightly above market due to exchange fee & spread.'
              : 'Подсказка: цена входа чуть выше курса из-за комиссии биржи и спреда — это норма.'}
          </div>
        )}

        <div
          data-tour="market-confirm"
          className={tourSandboxActive ? 'grid grid-cols-2 gap-2 pt-0.5' : 'hidden lg:grid grid-cols-2 gap-2 pt-0.5'}
        >
          <button
            type="button"
            disabled={spotCooldownLeftSec > 0 || (!tourSandboxActive && buySpotQty <= 0)}
            onClick={() => onSubmitSpotOrder('buy')}
            className={`h-11 px-2 rounded-xl border transition active:scale-[0.98] shadow-md active:shadow-inner flex flex-col items-center justify-center leading-tight font-mono-num disabled:opacity-45 disabled:cursor-not-allowed ${
              spotCooldownLeftSec > 0
                ? 'bg-slate-800 border-slate-700 text-slate-300'
                : effectiveSpotMode === 'limit'
                  ? 'bg-sky-600 hover:bg-sky-500 border-sky-400 text-white shadow-sky-950/40'
                  : 'bg-emerald-600 hover:bg-emerald-500 border-emerald-400 text-white shadow-emerald-950/40'
            }`}
          >
            <span className="text-xs font-extrabold whitespace-nowrap inline-flex items-center gap-1">
              {spotCooldownLeftSec > 0 ? (
                <>
                  <Clock className="w-3.5 h-3.5 shrink-0" />
                  <span>{spotCooldownLeftSec}{en ? 's' : 'с'}</span>
                </>
              ) : (
                `${
                  effectiveSpotMode === 'limit'
                    ? en
                      ? 'Limit Buy'
                      : 'Лимит Купить'
                    : en
                      ? 'Buy'
                      : 'Купить'
                }${
                  buySpotQty > 0
                    ? ` | ${formatUsd(spotBuyEstUsd, spotBuyEstUsd >= 100 ? 0 : 2)}`
                    : ''
                }`
              )}
            </span>
            {buySpotQty > 0 && spotCooldownLeftSec <= 0 && (
              <span className="text-[11px] text-white/85 font-bold truncate max-w-full">
                +{formatCoinQty(buySpotQty, activeCoin.id)} {activeCoin.name}
              </span>
            )}
          </button>
          <button
            type="button"
            disabled={spotCooldownLeftSec > 0 || (!tourSandboxActive && sellSpotQty <= 0)}
            onClick={() => onSubmitSpotOrder('sell')}
            className={`h-11 px-2 rounded-xl border transition active:scale-[0.98] shadow-md active:shadow-inner flex flex-col items-center justify-center leading-tight font-mono-num disabled:opacity-40 disabled:cursor-not-allowed ${
              spotCooldownLeftSec > 0
                ? 'bg-slate-800 border-slate-700 text-slate-300'
                : 'bg-rose-600 hover:bg-rose-500 border-rose-400 text-white shadow-rose-950/40'
            }`}
          >
            <span className="text-xs font-extrabold whitespace-nowrap inline-flex items-center gap-1">
              {spotCooldownLeftSec > 0 ? (
                <>
                  <Clock className="w-3.5 h-3.5 shrink-0" />
                  <span>{spotCooldownLeftSec}{en ? 's' : 'с'}</span>
                </>
              ) : (
                `${
                  effectiveSpotMode === 'limit'
                    ? en
                      ? 'Limit Sell'
                      : 'Лимит Продать'
                    : en
                      ? 'Sell'
                      : 'Продать'
                }${
                  sellSpotQty > 0
                    ? ` | +${formatUsd(spotSellEstUsd, spotSellEstUsd >= 100 ? 0 : 2)}`
                    : ''
                }`
              )}
            </span>
            {sellSpotQty > 0 && spotCooldownLeftSec <= 0 && (
              <span className="text-[11px] text-white/85 font-bold truncate max-w-full">
                {formatCoinQty(sellSpotQty, activeCoin.id)} {activeCoin.name}
                {spotSellEstPnl !== null
                  ? ` | ${spotSellEstPnl >= 0 ? '+' : ''}${formatUsd(
                      spotSellEstPnl,
                      Math.abs(spotSellEstPnl) >= 100 ? 0 : 2
                    )}`
                  : ''}
              </span>
            )}
          </button>
        </div>
      </div>

      {!isRookieMarket && heldQty > 0 && Boolean(state.upgrades.terminal_v3) && onSetSpotProtection && (
        <SpotProtectionBox
          coin={activeCoin}
          lang={state.lang}
          hasTerminalV3={true}
          heldQty={heldQty}
          avgEntry={avgEntry}
          protection={state.spotProtections?.[activeCoin.id]}
          onSaveProtection={onSetSpotProtection}
          onOpenShopUpgrades={onOpenShopUpgrades}
        />
      )}

      {state.spotLimitOrders.length > 0 && (
        <div className="pt-1 border-t border-slate-800/80 space-y-1">
          <div className="flex items-center justify-between text-[11px] font-bold text-sky-200">
            <span>
              {t.activeLimitsTitle}{' '}
              <span className="text-[11px] text-slate-400 font-semibold">
                ({en ? '24/7 offline' : 'работают 24/7'})
              </span>
            </span>
            <span className="font-mono-num">
              {state.spotLimitOrders.length}/{maxLimitOrders}
            </span>
          </div>
          {state.spotLimitOrders.map((ord) => {
            const entryBasis =
              ord.side === 'sell'
                ? typeof ord.entryPrice === 'number' && Number.isFinite(ord.entryPrice) && ord.entryPrice > 0
                  ? ord.entryPrice
                  : state.avgEntryPrices[ord.coinId]
                : undefined;
            const estNetProceeds =
              ord.side === 'sell' ? ord.qty * ord.targetPrice * (1 - spotFeeRate) : 0;
            const estPnl =
              ord.side === 'sell' && typeof entryBasis === 'number' && entryBasis > 0
                ? Number((estNetProceeds - ord.qty * entryBasis).toFixed(2))
                : null;
            return (
              <div
                key={ord.id}
                className="rounded-lg bg-[#070a12] border border-slate-800 px-2.5 py-2 flex items-center justify-between gap-2 text-[11px] font-mono-num"
              >
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="truncate">
                    <span className={ord.side === 'buy' ? 'text-emerald-400 font-bold' : 'text-rose-400 font-bold'}>
                      {ord.side === 'buy' ? t.p2pBuy : t.p2pSell}
                    </span>{' '}
                    <span className="text-white font-bold">
                      {formatCoinQty(ord.qty, ord.coinId)} {ord.coinId}
                    </span>{' '}
                    <span className="text-slate-400">@ {formatUsdUnit(ord.targetPrice)}</span>
                  </div>
                  {ord.side === 'sell' && typeof entryBasis === 'number' && entryBasis > 0 && estPnl !== null ? (
                    <div className="text-[11px] leading-tight truncate text-slate-400">
                      <span>
                        {en ? 'Entry' : 'Вход'} {formatUsdUnit(entryBasis)} →{' '}
                      </span>
                      <span className={estPnl >= 0 ? 'text-emerald-400 font-bold' : 'text-rose-400 font-bold'}>
                        {estPnl >= 0 ? '+' : '-'}
                        {formatUsd(Math.abs(estPnl), Math.abs(estPnl) >= 100 ? 0 : 2)}
                      </span>
                    </div>
                  ) : ord.side === 'buy' && ord.lockedUsd > 0 ? (
                    <div className="text-[11px] leading-tight truncate text-slate-400">
                      {en ? 'Locked' : 'Заморожено'}: {formatUsd(ord.lockedUsd, ord.lockedUsd >= 100 ? 0 : 2)}
                    </div>
                  ) : null}
                </div>
                <button
                  type="button"
                  onClick={() => onCancelLimitOrder(ord.id)}
                  aria-label={t.p2pCancel}
                  className="min-h-[34px] px-2.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center gap-1 shrink-0 text-[11px] font-semibold transition active:scale-95"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>{t.p2pCancel}</span>
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
