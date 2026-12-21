import React, { useState } from 'react';
import { Lock, ShieldCheck, SlidersHorizontal } from 'lucide-react';
import { BALANCE, getFuturesDrainByLeverage } from '../../core/balance';
import type { I18N } from '../../data/gameData';
import type { Coin, FuturesPosition, GameState } from '../../types/game';
import { formatUsd, formatUsdUnit, type getStatusModifiers } from '../../utils/gameEngine';
import type { SoundKind } from '../../utils/soundFx';
import { EnergyIcon, MentalIcon } from '../HudIcons';
import { InfoNotePopover } from '../InfoNotePopover';

export interface MarketFuturesTabProps {
  state: GameState;
  t: (typeof I18N)['ru'];
  activeCoin: Coin;
  m: ReturnType<typeof getStatusModifiers>;
  allowedLeverages: number[];
  effectiveFutMargin: number;
  maxFutMargin: number;
  futPct: number;
  futFocusCost: number;
  futMarginDraft: string | null;
  setFutMargin: (margin: number) => void;
  setFutMarginDraft: (draft: string | null) => void;
  showTpSl: boolean;
  setShowTpSl: React.Dispatch<React.SetStateAction<boolean>>;
  tpInput: string;
  setTpInput: (val: string) => void;
  slInput: string;
  setSlInput: (val: string) => void;
  activePos: FuturesPosition | null;
  activePosPnl: number;
  activePosRoe: number;
  tourSandboxActive: boolean;
  onSetLeverage: (lev: number) => void;
  onOpenFutures: (side: 'long' | 'short', margin: number, tpPct: number | null, slPct: number | null) => void;
  onUpdateFuturesTpSl?: (tpPct: number | null, slPct: number | null, breakeven?: boolean) => void;
  onCloseFutures: () => void;
  onConfirmAllIn: (action: () => void) => void;
  playSfx?: (kind: SoundKind) => void;
}

const MarketFuturesTabInner: React.FC<MarketFuturesTabProps> = ({
  state,
  t,
  activeCoin,
  m,
  allowedLeverages,
  effectiveFutMargin,
  maxFutMargin,
  futPct,
  futFocusCost,
  futMarginDraft,
  setFutMargin,
  setFutMarginDraft,
  showTpSl,
  setShowTpSl,
  tpInput,
  setTpInput,
  slInput,
  setSlInput,
  activePos,
  activePosPnl,
  activePosRoe,
  tourSandboxActive,
  onSetLeverage,
  onOpenFutures,
  onUpdateFuturesTpSl,
  onCloseFutures,
  onConfirmAllIn,
  playSfx,
}) => {
  const [editPosTpSlOpen, setEditPosTpSlOpen] = useState(false);
  const [editPosTp, setEditPosTp] = useState('');
  const [editPosSl, setEditPosSl] = useState('');

  const isAllInActive = maxFutMargin >= 10 && effectiveFutMargin === maxFutMargin && ![50, 100, 250].includes(effectiveFutMargin);

  return (
    <div className="space-y-1.5 pt-0.5">
      {/* Compact Margin Input + Recessed Preset Tray */}
      <div className="flex items-center gap-1.5" data-tour="market-futures-margin">
        <div className="relative w-[92px] sm:w-[116px] shrink-0">
          <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] font-bold text-slate-400 pointer-events-none">
            $
          </span>
          <input
            type="text"
            inputMode="decimal"
            value={futMarginDraft !== null ? futMarginDraft : String(effectiveFutMargin)}
            onFocus={() => setFutMarginDraft(String(effectiveFutMargin))}
            onChange={(e) => {
              const raw = e.target.value.replace(',', '.');
              if (raw === '' || /^\d*\.?\d*$/.test(raw)) {
                setFutMarginDraft(raw);
                setFutMargin(Math.max(0, Number(raw) || 0));
              }
            }}
            onBlur={() => setFutMarginDraft(null)}
            aria-label={t.marginLabel}
            className="w-full min-h-[38px] rounded-lg bg-[#060911] border border-slate-700/90 pl-5 pr-2 text-xs font-bold text-white focus:outline-none focus:border-slate-400 font-mono-num transition-colors"
          />
        </div>
        <div className="grid grid-cols-4 gap-0.5 p-0.5 rounded-lg bg-[#070a12] ring-1 ring-slate-800/80 flex-1 min-w-0">
          {[50, 100, 250].map((preset) => {
            const isSelected = effectiveFutMargin === Math.min(maxFutMargin, preset) && maxFutMargin >= preset;
            return (
              <button
                key={preset}
                type="button"
                disabled={maxFutMargin < preset}
                onClick={() => setFutMargin(Math.min(maxFutMargin, preset))}
                className={`min-h-[34px] rounded-md text-xs font-mono-num transition disabled:opacity-35 ${
                  isSelected
                    ? 'bg-gradient-to-b from-slate-200/20 to-slate-400/10 text-slate-50 font-bold ring-1 ring-sky-300/75 shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_0_10px_rgba(125,211,252,0.16)]'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/50 font-semibold'
                }`}
              >
                ${preset}
              </button>
            );
          })}
          <button
            type="button"
            disabled={maxFutMargin < 10}
            onClick={() => {
              if (tourSandboxActive) {
                setFutMargin(maxFutMargin);
                return;
              }
              onConfirmAllIn(() => setFutMargin(maxFutMargin));
            }}
            className={`min-h-[34px] rounded-md text-xs font-mono-num whitespace-nowrap transition disabled:opacity-35 ${
              isAllInActive
                ? 'bg-gradient-to-b from-slate-200/20 to-slate-400/10 text-slate-50 font-bold ring-1 ring-sky-300/75 shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_0_10px_rgba(125,211,252,0.16)]'
                : 'text-slate-300 hover:text-white hover:bg-slate-800/50 font-semibold'
            }`}
          >
            ALL
          </button>
        </div>
      </div>

      {/* Recessed Leverage Tray + Subtle Utility Controls */}
      <div className="flex items-center gap-1.5" data-tour="market-futures-lev">
        <div className="grid grid-cols-5 gap-0.5 p-0.5 rounded-lg bg-[#070a12] ring-1 ring-slate-800/80 flex-1 min-w-0">
          {[2, 5, 10, 25, 50].map((lv) => {
            const unlocked = allowedLeverages.includes(lv);
            const capped = lv > m.maxLeverage;
            const levAvailable = unlocked && !capped;
            const active = state.leverage === lv;
            return (
              <button
                key={lv}
                type="button"
                onClick={() => onSetLeverage(lv)}
                title={
                  capped
                    ? state.lang === 'en'
                      ? `Capped at x${m.maxLeverage} by stress/fatigue`
                      : `Ограничено до x${m.maxLeverage} из-за стресса/усталости`
                    : undefined
                }
                className={`min-h-[36px] rounded-md text-xs font-mono-num flex items-center justify-center gap-0.5 transition ${
                  active
                    ? levAvailable
                      ? 'bg-gradient-to-b from-slate-200/20 to-slate-400/10 text-slate-50 font-bold ring-1 ring-sky-300/75 shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_0_10px_rgba(125,211,252,0.16)]'
                      : 'bg-rose-500/30 text-rose-100 font-bold ring-1 ring-rose-400/70'
                    : levAvailable
                      ? 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/50 font-semibold'
                      : 'text-slate-600 font-semibold'
                }`}
              >
                {!levAvailable && <Lock className="w-2.5 h-2.5" />}
                <span>x{lv}</span>
              </button>
            );
          })}
        </div>
        <button
          type="button"
          onClick={() => {
            playSfx?.('toggle');
            setShowTpSl((v) => !v);
          }}
          className={`min-h-[38px] px-2.5 rounded-lg text-[11px] font-bold flex items-center gap-0.5 shrink-0 transition whitespace-nowrap font-mono-num ${
            showTpSl || tpInput || slInput
              ? 'bg-gradient-to-b from-slate-200/20 to-slate-400/10 text-slate-50 ring-1 ring-sky-300/75 shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_0_8px_rgba(125,211,252,0.14)]'
              : 'bg-slate-900/70 hover:bg-slate-800 text-slate-300 hover:text-white'
          }`}
        >
          <span>TP/SL</span>
          <span>{showTpSl ? '▾' : '▸'}</span>
        </button>
        <InfoNotePopover
          title={state.lang === 'en' ? 'Futures & Liquidation (24/7)' : 'Фьючерсы и ликвидация (24/7)'}
          body={
            state.lang === 'en'
              ? 'Leverage multiplies both profits and losses. Liquidation triggers at -95% margin (after fees). TP, SL and Liquidation work 24/7 on the server — even when you are offline.'
              : 'Плечо умножает и прибыль, и убыток. Ликвидация срабатывает при -95% маржи (с учётом комиссии). TP, SL и ликвидация работают 24/7 на сервере — даже в оффлайне.'
          }
          tip={
            state.lang === 'en'
              ? `Max leverage now: x${m.maxLeverage} (high stress lowers the cap).`
              : `Доступное плечо сейчас: до x${m.maxLeverage} (стресс снижает лимит).`
          }
          ariaLabel={state.lang === 'en' ? 'Futures info' : 'Подробнее о фьючерсах'}
          tone="amber"
          buttonClassName="w-[38px] h-[38px] rounded-lg bg-slate-900/60 hover:bg-slate-800 text-slate-400 hover:text-white flex items-center justify-center shrink-0 transition"
        />
      </div>

      {(showTpSl || Boolean(tpInput) || Boolean(slInput)) && (
        <div className="grid grid-cols-2 gap-1.5" data-tour="market-futures-tpsl">
          <div className="flex items-center gap-1.5 rounded-lg bg-[#070a12] border border-slate-700/90 px-2.5 min-h-[38px]">
            <span className="text-[11px] font-bold text-emerald-400 shrink-0">TP%</span>
            <input
              type="number"
              min={5}
              max={5000}
              placeholder="+25"
              value={tpInput}
              onChange={(e) => setTpInput(e.target.value)}
              className="w-full bg-transparent text-xs font-bold text-emerald-300 focus:outline-none font-mono-num"
            />
          </div>
          <div className="flex items-center gap-1.5 rounded-lg bg-[#070a12] border border-slate-700/90 px-2.5 min-h-[38px]">
            <span className="text-[11px] font-bold text-rose-400 shrink-0">SL%</span>
            <input
              type="number"
              min={5}
              max={95}
              placeholder="-35"
              value={slInput}
              onChange={(e) => setSlInput(e.target.value)}
              className="w-full bg-transparent text-xs font-bold text-rose-300 focus:outline-none font-mono-num"
            />
          </div>
        </div>
      )}

      {activePos ? (
        <div
          data-tour="market-futures-cta"
          className={`rounded-xl border px-2.5 py-2 space-y-2 transition-colors ${
            activePosRoe <= -65
              ? 'bg-rose-950/25 border-rose-500/80 liq-danger-pulse'
              : 'bg-[#070a12] border-indigo-500/40'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs font-bold text-white truncate flex items-center gap-1.5">
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    activePos.side === 'long' ? 'bg-emerald-400' : 'bg-rose-400'
                  }`}
                />
                <span>
                  {activePos.side === 'long' ? 'LONG' : 'SHORT'} {activePos.coinId} x{activePos.leverage}
                </span>
                {activePosRoe <= -65 && (
                  <span className="px-1.5 py-[1px] rounded bg-rose-500/25 border border-rose-400/60 text-[11px] font-black text-rose-200 uppercase tracking-wide shrink-0">
                    {state.lang === 'en' ? 'LIQ RISK' : 'РИСК ЛИКВ.'}
                  </span>
                )}
              </div>
              <div className="text-[11px] text-slate-400 font-mono-num truncate">
                ${activePos.margin} | @{formatUsdUnit(activePos.entryPrice)}
                {activePos.tpPct ? ` | TP +${activePos.tpPct}%` : ''}
                {activePos.slPct !== null && activePos.slPct !== undefined
                  ? activePos.slPct <= 0
                    ? ` | SL B/E +${Math.abs(activePos.slPct)}%`
                    : ` | SL -${activePos.slPct}%`
                  : ''}
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <div
                className={`text-right font-mono-num text-xs font-bold leading-tight ${
                  activePosPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                <div>
                  {activePosPnl >= 0 ? '+' : ''}
                  {formatUsd(activePosPnl)}
                </div>
                <div className="text-[11px]">
                  ({activePosRoe >= 0 ? '+' : ''}
                  {activePosRoe.toFixed(1)}%)
                </div>
              </div>
              {onUpdateFuturesTpSl && (
                <>
                  {activePosRoe >= 2 && (activePos.slPct === null || activePos.slPct > 0) && (
                    <button
                      type="button"
                      onClick={() => {
                        playSfx?.('click');
                        onUpdateFuturesTpSl(activePos.tpPct ?? null, -0.5, true);
                      }}
                      title={
                        state.lang === 'en'
                          ? 'Lock SL in breakeven (+0.5% ROE net of fees)'
                          : 'Перенести SL в безубыток (+0.5% ROE)'
                      }
                      className="min-h-[36px] px-2.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/50 text-emerald-200 text-xs font-extrabold whitespace-nowrap flex items-center gap-1"
                    >
                      <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                      <span>B/E</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      playSfx?.('toggle');
                      setEditPosTp(activePos.tpPct ? String(activePos.tpPct) : '');
                      setEditPosSl(
                        activePos.slPct !== null && activePos.slPct > 0
                          ? String(activePos.slPct)
                          : ''
                      );
                      setEditPosTpSlOpen((v) => !v);
                    }}
                    title={state.lang === 'en' ? 'Edit TP / SL' : 'Изменить TP / SL'}
                    className={`min-h-[36px] px-2.5 rounded-lg border text-[11px] font-bold flex items-center gap-1 transition whitespace-nowrap ${
                      editPosTpSlOpen
                        ? 'bg-gradient-to-b from-slate-200/20 to-slate-400/10 border-sky-300/75 text-slate-50 shadow-[inset_0_1px_0_rgba(255,255,255,0.2),0_0_8px_rgba(125,211,252,0.14)]'
                        : 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-300'
                    }`}
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    <span>TP/SL</span>
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={onCloseFutures}
                className="min-h-[36px] px-3 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/50 text-amber-200 text-xs font-bold whitespace-nowrap"
              >
                {state.lang === 'en' ? 'Close' : 'Закрыть'}
              </button>
            </div>
          </div>

          {onUpdateFuturesTpSl && editPosTpSlOpen && (
            <div className="pt-1.5 border-t border-slate-800/80 grid grid-cols-12 gap-1.5 items-center">
              <div className="col-span-4 flex items-center gap-1 rounded-lg bg-[#0c101b] border border-slate-700/90 px-2 min-h-[36px]">
                <span className="text-[11px] font-bold text-emerald-400 shrink-0">TP%</span>
                <input
                  type="number"
                  min={5}
                  max={5000}
                  placeholder="+25"
                  value={editPosTp}
                  onChange={(e) => setEditPosTp(e.target.value)}
                  className="w-full bg-transparent text-xs font-bold text-emerald-300 focus:outline-none font-mono-num"
                />
              </div>
              <div className="col-span-4 flex items-center gap-1 rounded-lg bg-[#0c101b] border border-slate-700/90 px-2 min-h-[36px]">
                <span className="text-[11px] font-bold text-rose-400 shrink-0">SL%</span>
                <input
                  type="number"
                  min={5}
                  max={95}
                  placeholder="-35"
                  value={editPosSl}
                  onChange={(e) => setEditPosSl(e.target.value)}
                  className="w-full bg-transparent text-xs font-bold text-rose-300 focus:outline-none font-mono-num"
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  const tpNum = Number(editPosTp) > 0 ? Number(editPosTp) : null;
                  const slNum =
                    editPosSl.trim() === ''
                      ? activePos.slPct !== null && activePos.slPct <= 0
                        ? activePos.slPct
                        : null
                      : Number(editPosSl) > 0
                        ? Number(editPosSl)
                        : null;
                  onUpdateFuturesTpSl(tpNum, slNum, false);
                  setEditPosTpSlOpen(false);
                }}
                className="col-span-4 h-8 rounded-lg bg-indigo-500 hover:bg-indigo-400 text-white text-[11px] font-extrabold whitespace-nowrap transition"
              >
                {state.lang === 'en' ? 'Save' : 'Сохранить'}
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-1" data-tour="market-futures-cta">
          {(() => {
            const notional = effectiveFutMargin * state.leverage;
            const roundTripFee = notional * BALANCE.futures.takerFeeRate * 2;
            const liqMoveFrac = Math.max(
              0.005,
              (0.95 - 2 * state.leverage * BALANCE.futures.takerFeeRate) / Math.max(1, state.leverage)
            );
            const longLiqPrice = activeCoin.price * Math.max(0.000001, 1 - liqMoveFrac);
            const shortLiqPrice = activeCoin.price * (1 + liqMoveFrac);
            const tpNum = Number(tpInput) > 0 ? Number(tpInput) : null;
            const slNum = Number(slInput) > 0 ? Number(slInput) : null;
            const tpUsd = tpNum ? (effectiveFutMargin * tpNum) / 100 : null;
            const slUsd = slNum ? (effectiveFutMargin * slNum) / 100 : null;
            const levDrain = getFuturesDrainByLeverage(state.leverage);
            const shieldsCount = state.boostVault?.liquidationShields ?? 0;
            return (
              <div className="rounded-xl bg-[#070a12] border border-slate-800/90 px-2.5 py-1.5 space-y-1 text-[11px] font-mono-num">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    {effectiveFutMargin > 0 ? (
                      <span className="inline-flex items-center gap-1 whitespace-nowrap">
                        <span className="text-slate-400 font-semibold">
                          {state.lang === 'en' ? 'Size' : 'Объём'}
                        </span>
                        <strong className="text-white font-extrabold">{formatUsd(notional, 0)}</strong>
                        <span className="text-indigo-300 font-bold">({futPct}%)</span>
                      </span>
                    ) : (
                      <span className="text-slate-300 font-semibold whitespace-nowrap">
                        {state.lang === 'en' ? 'Max' : 'Макс'}:{' '}
                        <strong className="text-white">{formatUsd(maxFutMargin)}</strong>
                      </span>
                    )}
                  </div>
                  <span className="shrink-0 flex items-center gap-1.5 whitespace-nowrap">
                    <span className="text-emerald-300 font-extrabold inline-flex items-center gap-0.5">
                      <EnergyIcon className="w-3 h-3 shrink-0" />
                      <span>-{futFocusCost}</span>
                    </span>
                    <span className="text-sky-300 font-extrabold inline-flex items-center gap-0.5">
                      <MentalIcon className="w-3 h-3 shrink-0" />
                      <span>-{m.getFuturesOpenStress(state.leverage)}</span>
                    </span>
                    {shieldsCount > 0 && (
                      <span className="text-cyan-300 font-extrabold">🛡️×{shieldsCount}</span>
                    )}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-800/70">
                  {effectiveFutMargin > 0 ? (
                    <span className="inline-flex items-center gap-1 whitespace-nowrap shrink-0">
                      <span className="text-slate-400 font-semibold">
                        {state.lang === 'en' ? 'Fee' : 'Комиссия'}
                      </span>
                      <strong className="text-amber-300 font-extrabold">
                        -{formatUsd(roundTripFee, roundTripFee >= 10 ? 0 : 2)}
                      </strong>
                    </span>
                  ) : (
                    <span className="text-slate-400 font-semibold whitespace-nowrap shrink-0">
                      {state.lang === 'en' ? 'Lev.' : 'Плечо'}{' '}
                      <strong className="text-indigo-200 font-extrabold">x{state.leverage}</strong>
                    </span>
                  )}
                  <span className="shrink-0 flex items-center gap-1.5 whitespace-nowrap text-slate-300 font-semibold">
                    {tpUsd !== null || slUsd !== null ? (
                      <>
                        {tpUsd !== null && (
                          <span className="text-emerald-400 font-extrabold">
                            TP+{formatUsd(tpUsd, tpUsd >= 10 ? 0 : 2)}
                          </span>
                        )}
                        {slUsd !== null && (
                          <span className="text-rose-400 font-extrabold">
                            SL-{formatUsd(slUsd, slUsd >= 10 ? 0 : 2)}
                          </span>
                        )}
                        <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
                      </>
                    ) : null}
                    <span className="inline-flex items-center gap-0.5 whitespace-nowrap">
                      <span>-{levDrain.focus}</span>
                      <EnergyIcon className="w-3 h-3 shrink-0" />
                      <span className="opacity-60">/</span>
                      <span>-{levDrain.stress}</span>
                      <MentalIcon className="w-3 h-3 shrink-0" />
                      <span>{state.lang === 'en' ? '/20s' : '/20с'}</span>
                    </span>
                  </span>
                </div>

                {effectiveFutMargin > 0 && (
                  <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-800/70">
                    <span className="text-slate-400 font-semibold shrink-0">
                      {state.lang === 'en' ? 'Liq.' : 'Ликв.'}
                    </span>
                    <span className="text-amber-300 font-bold whitespace-nowrap">
                      L {formatUsdUnit(longLiqPrice)}
                      <span className="mx-1.5 text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
                      S {formatUsdUnit(shortLiqPrice)}
                    </span>
                  </div>
                )}
              </div>
            );
          })()}
          <div className={tourSandboxActive ? 'grid grid-cols-2 gap-2 pt-0.5' : 'hidden lg:grid grid-cols-2 gap-2 pt-0.5'}>
            <button
              type="button"
              onClick={() =>
                onOpenFutures(
                  'long',
                  effectiveFutMargin,
                  Number(tpInput) > 0 ? Number(tpInput) : null,
                  Number(slInput) > 0 ? Number(slInput) : null
                )
              }
              className="h-10 rounded-xl bg-emerald-600 hover:bg-emerald-500 border border-emerald-400 text-white shadow-md shadow-emerald-950/40 transition active:scale-95 active:shadow-inner flex items-center justify-center gap-1.5 font-mono-num px-2"
            >
              <span className="text-xs font-extrabold">{t.openLong}</span>
              <span className="text-[11px] text-emerald-100 font-bold">
                {formatUsd(effectiveFutMargin, Number.isInteger(effectiveFutMargin) ? 0 : 2)}
              </span>
            </button>
            <button
              type="button"
              onClick={() =>
                onOpenFutures(
                  'short',
                  effectiveFutMargin,
                  Number(tpInput) > 0 ? Number(tpInput) : null,
                  Number(slInput) > 0 ? Number(slInput) : null
                )
              }
              className="h-10 rounded-xl bg-rose-600 hover:bg-rose-500 border border-rose-400 text-white shadow-md shadow-rose-950/40 transition active:scale-95 active:shadow-inner flex items-center justify-center gap-1.5 font-mono-num px-2"
            >
              <span className="text-xs font-extrabold">{t.openShort}</span>
              <span className="text-[11px] text-rose-100 font-bold">
                {formatUsd(effectiveFutMargin, Number.isInteger(effectiveFutMargin) ? 0 : 2)}
              </span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export const MarketFuturesTab = React.memo(MarketFuturesTabInner);
