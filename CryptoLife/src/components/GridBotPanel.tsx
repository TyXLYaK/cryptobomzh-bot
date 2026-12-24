import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownToLine,
  BookOpen,
  Bot,
  ChevronDown,
  History,
  ShieldCheck,
  SlidersHorizontal,
  Square,
} from 'lucide-react';
import {
  getActiveWhaleCoinAtMs,
  getGridBotMaxSlots,
  getGridBotMaxTotalUsd,
  getGridBotMetrics,
  getGridBotsValueUsd,
  getGridLevelPrices,
  getGridStepMetrics,
  GRID_BOT_LEVEL_OPTIONS,
  GRID_BOT_LIMITS,
  GRID_BOT_PRESETS,
} from '../core/gridBot';
import type { Coin, CoinId, GameState, GridBotPosition, GridBotPresetId } from '../types/game';
import {
  formatCoinQty,
  formatUsd,
  formatUsdUnit,
  getActionFocusCost,
} from '../utils/gameEngine';
import { CoinIcon } from './CoinIcon';
import { EnergyIcon } from './HudIcons';
import { FeatureGuideModal } from './market/FeatureGuideModal';
import type { SoundKind } from '../utils/soundFx';

interface GridBotPanelProps {
  state: GameState;
  coins: Coin[];
  playSfx?: (kind: SoundKind) => void;
  onOpenBot: (params: {
    coinId: CoinId;
    lowerPrice: number;
    upperPrice: number;
    levels: number;
    budgetUsd: number;
    stopLossBelowPct: number | null;
  }) => void;
  onHarvestProfit: (botId: string) => void;
  onStopBot: (botId: string, keepCoins: boolean) => void;
}

const GridBotPanelInner: React.FC<GridBotPanelProps> = ({
  state,
  coins,
  playSfx,
  onOpenBot,
  onHarvestProfit,
  onStopBot,
}) => {
  const en = state.lang === 'en';
  const [selectedCoinId, setSelectedCoinId] = useState<CoinId>(state.selectedCoin || 'BTC');
  const [presetId, setPresetId] = useState<GridBotPresetId>('balanced');
  const [levels, setLevels] = useState<number>(6);
  const [budgetPct, setBudgetPct] = useState<number>(25);
  const [customBudget, setCustomBudget] = useState<string>('');
  const [showCustomBounds, setShowCustomBounds] = useState<boolean>(false);
  const [customLower, setCustomLower] = useState<string>('');
  const [customUpper, setCustomUpper] = useState<string>('');
  const [stopLossOn, setStopLossOn] = useState<boolean>(true);
  const [confirmStopId, setConfirmStopId] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState<boolean>(false);
  const [guideOpen, setGuideOpen] = useState<boolean>(false);

  const bots = Array.isArray(state.gridBots) ? state.gridBots : [];
  const history = Array.isArray(state.gridBotHistory) ? state.gridBotHistory : [];
  const maxSlots = getGridBotMaxSlots(state.housingId);
  const maxTotalUsd = getGridBotMaxTotalUsd(state.housingId);
  const focusCost = getActionFocusCost(state, GRID_BOT_LIMITS.openFocusCost);
  const coinMap = useMemo(() => new Map(coins.map((c) => [c.id, c])), [coins]);

  const selectedCoin = coinMap.get(selectedCoinId) ?? coins[0];
  const preset = GRID_BOT_PRESETS.find((p) => p.id === presetId) ?? GRID_BOT_PRESETS[1];

  const defaultLower = Number((selectedCoin.price * (1 - preset.halfRangePct)).toFixed(selectedCoin.price < 0.01 ? 6 : 4));
  const defaultUpper = Number((selectedCoin.price * (1 + preset.halfRangePct)).toFixed(selectedCoin.price < 0.01 ? 6 : 4));

  const lowerPrice = useMemo(() => {
    if (showCustomBounds && customLower.trim() !== '') {
      const n = Number(customLower.replace(',', '.'));
      if (Number.isFinite(n) && n > 0) return n;
    }
    return defaultLower;
  }, [showCustomBounds, customLower, defaultLower]);

  const upperPrice = useMemo(() => {
    if (showCustomBounds && customUpper.trim() !== '') {
      const n = Number(customUpper.replace(',', '.'));
      if (Number.isFinite(n) && n > 0) return n;
    }
    return defaultUpper;
  }, [showCustomBounds, customUpper, defaultUpper]);

  const activeBotsEquityUsd = getGridBotsValueUsd(bots, coins);
  const capRemainingUsd = Math.max(0, maxTotalUsd - activeBotsEquityUsd);
  const maxAffordableBudget = Math.min(state.balance, capRemainingUsd);

  const budgetUsd = useMemo(() => {
    if (customBudget.trim() !== '') {
      const parsed = Number(customBudget.replace(',', '.'));
      if (Number.isFinite(parsed) && parsed > 0) {
        return Math.floor(Math.min(parsed, maxAffordableBudget) * 100) / 100;
      }
      return 0;
    }
    return Math.floor(((maxAffordableBudget * budgetPct) / 100) * 100) / 100;
  }, [customBudget, maxAffordableBudget, budgetPct]);

  const stepMeta = getGridStepMetrics(lowerPrice, upperPrice, levels, budgetUsd);
  const rangePct = selectedCoin.price > 0 ? ((upperPrice - lowerPrice) / selectedCoin.price) * 100 : 0;
  const priceInside = selectedCoin.price > lowerPrice && selectedCoin.price < upperPrice;
  const validBounds =
    upperPrice > lowerPrice &&
    priceInside &&
    rangePct >= GRID_BOT_LIMITS.minRangePct * 100 &&
    rangePct <= GRID_BOT_LIMITS.maxRangePct * 100;
  const slotsFull = bots.length >= maxSlots;
  const canLaunch =
    !slotsFull &&
    validBounds &&
    stepMeta.isFeeProfitable &&
    budgetUsd >= GRID_BOT_LIMITS.minBudgetUsd &&
    budgetUsd <= state.balance + 0.001 &&
    state.focus >= focusCost;

  const launchDisabledLabel = slotsFull
    ? en
      ? `Slots full (${bots.length}/${maxSlots})`
      : `Слоты заняты (${bots.length}/${maxSlots})`
    : !priceInside || upperPrice <= lowerPrice
      ? en
        ? 'Price outside corridor'
        : 'Цена вне коридора'
      : !validBounds
        ? en
          ? 'Range must be 1.5–50%'
          : 'Ширина коридора 1.5–50%'
        : !stepMeta.isFeeProfitable
          ? en
            ? 'Step too tight for fees'
            : 'Узко для комиссии'
          : capRemainingUsd < GRID_BOT_LIMITS.minBudgetUsd
            ? en
              ? `Housing cap ($${maxTotalUsd.toLocaleString('en-US')})`
              : `Лимит жилья ($${maxTotalUsd.toLocaleString('en-US')})`
            : budgetUsd < GRID_BOT_LIMITS.minBudgetUsd
              ? en
                ? `Minimum $${GRID_BOT_LIMITS.minBudgetUsd}`
                : `Минимум $${GRID_BOT_LIMITS.minBudgetUsd}`
              : budgetUsd > state.balance + 0.001
                ? en
                  ? 'Not enough cash'
                  : 'Мало наличных'
                : state.focus < focusCost
                  ? en
                    ? `Low energy (${state.focus}/${focusCost})`
                    : `Мало энергии (${state.focus}/${focusCost})`
                  : null;

  const summary = useMemo(() => {
    let totalRealized = 0;
    let totalNetPnl = 0;
    let totalFills = 0;
    for (const b of bots) {
      const m = getGridBotMetrics(b, coinMap.get(b.coinId)?.price ?? b.entryPrice);
      totalRealized += m.harvestableProfitUsd;
      totalNetPnl += m.totalPnlUsd;
      totalFills += b.tradesCount;
    }
    return {
      totalRealized: Number(totalRealized.toFixed(2)),
      totalNetPnl: Number(totalNetPnl.toFixed(2)),
      totalFills,
    };
  }, [bots, coinMap]);

  const whaleWindowIdx = Math.floor(Date.now() / 30_000);
  const activeWhaleCoin = useMemo(
    () => getActiveWhaleCoinAtMs(whaleWindowIdx * 30_000),
    [whaleWindowIdx]
  );

  const renderCorridorBar = (bot: GridBotPosition, currentPrice: number) => {
    const levelsArr = getGridLevelPrices(bot.lowerPrice, bot.upperPrice, bot.levels);
    const m = getGridBotMetrics(bot, currentPrice);
    const dotColor =
      m.status === 'active'
        ? 'bg-emerald-300 shadow-[0_0_8px_rgba(52,211,153,0.9)]'
        : m.status === 'out_above'
          ? 'bg-sky-300 shadow-[0_0_8px_rgba(56,189,248,0.85)]'
          : 'bg-rose-400 shadow-[0_0_8px_rgba(251,113,133,0.85)]';

    return (
      <div className="space-y-1">
        <div className="relative h-3 rounded-full bg-slate-900 border border-slate-800/90 overflow-visible">
          {levelsArr.map((_, idx) => {
            if (idx === 0 || idx === levelsArr.length - 1) return null;
            const leftPct = (idx / bot.levels) * 100;
            const isBuySide = idx < bot.lastLevelIdx;
            return (
              <span
                key={idx}
                className={`absolute top-0 bottom-0 w-[1.5px] ${
                  isBuySide ? 'bg-emerald-500/45' : 'bg-sky-400/40'
                }`}
                style={{ left: `${leftPct}%` }}
              />
            );
          })}
          <span
            className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2.5 h-2.5 rounded-full border border-slate-950 transition-[left] duration-300 ${dotColor}`}
            style={{ left: `${m.progressPct}%` }}
          />
        </div>
        <div className="flex items-center justify-between gap-2 text-[10px] font-mono-num tabular-nums text-slate-400">
          <span>{formatUsdUnit(bot.lowerPrice)}</span>
          <span
            className={
              m.status === 'active'
                ? 'text-emerald-300 font-bold'
                : m.status === 'out_above'
                  ? 'text-sky-300 font-bold'
                  : 'text-rose-300 font-bold'
            }
          >
            {formatUsdUnit(currentPrice)}
            {m.status === 'out_above'
              ? en
                ? ' · above'
                : ' · выше сетки'
              : m.status === 'out_below'
                ? en
                  ? ' · below'
                  : ' · ниже сетки'
                : ''}
          </span>
          <span>{formatUsdUnit(bot.upperPrice)}</span>
        </div>
      </div>
    );
  };

  const renderBotCard = (bot: GridBotPosition) => {
    const coin = coinMap.get(bot.coinId);
    const curPrice = coin?.price ?? bot.entryPrice;
    const m = getGridBotMetrics(bot, curPrice);
    const isConfirmingStop = confirmStopId === bot.id;

    return (
      <div
        key={bot.id}
        className={`rounded-xl bg-[#070a12] border p-3 space-y-2.5 ${
          m.status === 'out_below'
            ? 'border-rose-500/45'
            : m.status === 'out_above'
              ? 'border-sky-400/45'
              : 'border-slate-800/90'
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <CoinIcon coinId={bot.coinId} className="w-8 h-8 shrink-0" />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-sm font-extrabold text-white truncate">
                <span>{coin?.name ?? bot.coinId}</span>
                <span className="text-slate-600 font-normal" aria-hidden="true">·</span>
                <span className="text-xs font-mono-num text-cyan-300">{bot.levels} {en ? 'lines' : 'лин.'}</span>
                <span className="text-slate-600 font-normal" aria-hidden="true">·</span>
                <span
                  className={`text-[11px] font-bold ${
                    m.status === 'active'
                      ? 'text-emerald-300'
                      : m.status === 'out_above'
                        ? 'text-sky-300'
                        : 'text-rose-300'
                  }`}
                >
                  {m.status === 'active'
                    ? en
                      ? 'Working'
                      : 'Работает'
                    : m.status === 'out_above'
                      ? en
                        ? 'Paused ↑'
                        : 'Пауза ↑'
                      : en
                        ? 'Below ↓'
                        : 'Ниже ↓'}
                </span>
              </div>
              <div className="text-[11px] text-slate-400 font-mono-num tabular-nums mt-0.5">
                {en ? `Step ${m.stepPct}%` : `Шаг ${m.stepPct}%`}
                <span className="mx-1.5 text-slate-600">·</span>
                {en ? `${bot.tradesCount} fills` : `${bot.tradesCount} сд.`}
                {m.stopLossPrice !== null && (
                  <>
                    <span className="mx-1.5 text-slate-600">·</span>
                    <span className="text-amber-300/90">SL {formatUsdUnit(m.stopLossPrice)}</span>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="text-right font-mono-num tabular-nums shrink-0">
            <div className="text-xs font-extrabold text-white">{formatUsd(m.totalEquityUsd)}</div>
            <div
              className={`text-[11px] font-bold ${
                m.totalPnlUsd > 0 ? 'text-emerald-400' : m.totalPnlUsd < 0 ? 'text-rose-400' : 'text-slate-400'
              }`}
            >
              {m.totalPnlUsd > 0 ? '+' : ''}
              {formatUsd(m.totalPnlUsd)}
            </div>
          </div>
        </div>

        {renderCorridorBar(bot, curPrice)}

        <div className="grid grid-cols-3 divide-x divide-slate-800/80 text-center text-[11px] font-mono-num tabular-nums pt-1">
          <div className="px-1 min-w-0">
            <div className="text-[10px] text-slate-400">{en ? 'Earned' : 'Прибыль'}</div>
            <div className="font-bold text-emerald-300 truncate">+{formatUsd(m.harvestableProfitUsd)}</div>
          </div>
          <div className="px-1 min-w-0">
            <div className="text-[10px] text-slate-400">{en ? 'In USD' : 'В запасе $'}</div>
            <div className="font-bold text-slate-200 truncate">{formatUsd(bot.cashReserveUsd)}</div>
          </div>
          <div className="px-1 min-w-0">
            <div className="text-[10px] text-slate-400">{coin?.name ?? bot.coinId}</div>
            <div className="font-bold text-sky-300 truncate">{formatCoinQty(bot.coinQty, bot.coinId)}</div>
          </div>
        </div>

        {bot.recentFills.length > 0 && (
          <div className="pt-1.5 border-t border-slate-800/70 flex items-center gap-2 overflow-x-auto no-scrollbar text-[10px] font-mono-num tabular-nums">
            {bot.recentFills.slice(0, 3).map((f, i) => (
              <span key={`${f.time}_${f.levelIdx}_${i}`} className="whitespace-nowrap text-slate-400 shrink-0">
                <strong className={f.side === 'buy' ? 'text-emerald-300' : 'text-sky-300'}>
                  {f.side === 'buy' ? (en ? 'BUY' : 'КУП') : en ? 'SELL' : 'ПРОД'}
                </strong>{' '}
                {formatUsdUnit(f.price)}
                {f.profitUsd > 0 && <span className="text-emerald-300 ml-1">+${f.profitUsd.toFixed(2)}</span>}
              </span>
            ))}
          </div>
        )}

        {isConfirmingStop ? (
          <div className="pt-2 border-t border-slate-800/80 space-y-2">
            <div className="flex items-start gap-2 text-[11px] text-slate-300 leading-snug">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
              <span>
                {en
                  ? 'Stop bot: sell coins to USD (0.04% fee) or move coins to your wallet.'
                  : 'Как закрыть бота: продать монеты в $ (комиссия 0.04%) или забрать монетами.'}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={() => setConfirmStopId(null)}
                className="min-h-[40px] rounded-xl bg-slate-900 border border-slate-700 text-[11px] font-bold text-slate-200 transition active:scale-95"
              >
                {en ? 'Cancel' : 'Отмена'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmStopId(null);
                  onStopBot(bot.id, true);
                }}
                className="min-h-[40px] rounded-xl bg-sky-500/20 border border-sky-400/45 text-[11px] font-bold text-sky-100 transition active:scale-95"
              >
                {en ? 'Keep coin' : 'В монету'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmStopId(null);
                  onStopBot(bot.id, false);
                }}
                className="min-h-[40px] rounded-xl bg-amber-500/20 border border-amber-400/50 text-[11px] font-bold text-amber-100 transition active:scale-95"
              >
                {en ? 'To USD' : 'В $'}
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-1.5 pt-1">
            <button
              type="button"
              disabled={m.harvestableProfitUsd < 0.01}
              onClick={() => onHarvestProfit(bot.id)}
              className="min-h-[42px] px-2.5 rounded-xl bg-emerald-500/18 hover:bg-emerald-500/28 border border-emerald-400/40 text-emerald-100 text-[11px] font-bold flex items-center justify-center gap-1.5 disabled:opacity-40 transition active:scale-95"
            >
              <ArrowDownToLine className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">
                {en ? `Claim $${m.harvestableProfitUsd.toFixed(2)}` : `Снять $${m.harvestableProfitUsd.toFixed(2)}`}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setConfirmStopId(bot.id)}
              className="min-h-[42px] px-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-[11px] font-bold flex items-center justify-center gap-1.5 transition active:scale-95"
            >
              <Square className="w-3 h-3 shrink-0" />
              <span>{en ? 'Stop Bot' : 'Остановить'}</span>
            </button>
          </div>
        )}
      </div>
    );
  };

  const launchBotSection = (
    <div
      data-tour="grid-panel"
      className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3.5 space-y-3"
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-[13px] font-extrabold text-white tracking-tight">
          {en ? 'Launch Grid Bot' : 'Запустить грид-бот'}
        </h3>
        <span className="text-[11px] font-mono-num text-slate-300 tabular-nums">
          {selectedCoin.name}: <strong className="text-white">{formatUsdUnit(selectedCoin.price)}</strong>
        </span>
      </div>

      {/* Coin selector */}
      <div className="grid grid-cols-4 sm:grid-cols-5 gap-1.5 max-h-[118px] overflow-y-auto pr-0.5 custom-scroll">
        {coins.map((c) => {
          const active = c.id === selectedCoin.id;
          const chg = c.prevPrice > 0 ? ((c.price - c.prevPrice) / c.prevPrice) * 100 : 0;
          return (
            <button
              key={c.id}
              type="button"
              onClick={() => {
                setSelectedCoinId(c.id);
                setCustomLower('');
                setCustomUpper('');
              }}
              className={`min-h-[42px] px-1.5 py-1 rounded-xl border text-left flex flex-col justify-center gap-0.5 transition active:scale-95 ${
                active
                  ? 'bg-cyan-500/18 border-cyan-400/60 text-white'
                  : 'bg-[#070a12] border-slate-800/85 text-slate-200 hover:border-slate-600'
              }`}
            >
              <span className="inline-flex items-center gap-1 min-w-0">
                <CoinIcon coinId={c.id} className="w-3.5 h-3.5 shrink-0" />
                <span className="text-[11px] font-extrabold truncate">{c.name}</span>
              </span>
              <span
                className={`text-[10px] font-mono-num tabular-nums ${
                  chg > 0 ? 'text-emerald-400' : chg < 0 ? 'text-rose-400' : 'text-slate-500'
                }`}
              >
                {chg > 0 ? '+' : ''}
                {chg.toFixed(1)}%
              </span>
            </button>
          );
        })}
      </div>

      {/* Corridor presets */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2 text-[11px]">
          <span className="text-slate-400">{en ? 'Price corridor' : 'Коридор цен'}</span>
          <button
            type="button"
            onClick={() => {
              if (!showCustomBounds) {
                setCustomLower(String(defaultLower));
                setCustomUpper(String(defaultUpper));
              }
              setShowCustomBounds((v) => !v);
            }}
            className="inline-flex items-center gap-1 text-cyan-300 font-bold hover:text-cyan-200 transition"
          >
            <SlidersHorizontal className="w-3 h-3" />
            <span>{showCustomBounds ? (en ? 'Use presets' : 'Пресеты') : en ? 'Fine-tune' : 'Вручную'}</span>
          </button>
        </div>

        {!showCustomBounds ? (
          <div className="grid grid-cols-3 gap-1.5">
            {GRID_BOT_PRESETS.map((p) => {
              const active = p.id === presetId;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setPresetId(p.id)}
                  className={`min-h-[52px] px-2 py-1.5 rounded-xl border text-center flex flex-col items-center justify-center gap-0.5 transition active:scale-95 ${
                    active
                      ? 'bg-cyan-500/20 border-cyan-400/65 text-white'
                      : 'bg-[#070a12] border-slate-800 text-slate-300 hover:border-slate-600'
                  }`}
                >
                  <span className="text-[11px] font-extrabold whitespace-nowrap">
                    {en ? p.enTitle : p.ruTitle}
                  </span>
                  <span className="text-[10px] text-slate-400 leading-tight">
                    {en ? p.enHint : p.ruHint}
                  </span>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1">
              <span className="text-[10px] text-slate-400">{en ? 'Lower bound' : 'Нижняя граница'}</span>
              <input
                type="number"
                inputMode="decimal"
                step="any"
                value={customLower}
                onChange={(e) => setCustomLower(e.target.value)}
                className="w-full h-10 rounded-xl bg-[#070a12] border border-slate-700 px-2.5 text-xs font-mono-num font-bold text-white focus:outline-none focus:border-cyan-400"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[10px] text-slate-400">{en ? 'Upper bound' : 'Верхняя граница'}</span>
              <input
                type="number"
                inputMode="decimal"
                step="any"
                value={customUpper}
                onChange={(e) => setCustomUpper(e.target.value)}
                className="w-full h-10 rounded-xl bg-[#070a12] border border-slate-700 px-2.5 text-xs font-mono-num font-bold text-white focus:outline-none focus:border-cyan-400"
              />
            </label>
          </div>
        )}
      </div>

      {/* Levels + Stop-Loss row */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <span className="text-[11px] text-slate-400 mr-1">{en ? 'Lines:' : 'Линий:'}</span>
          {GRID_BOT_LEVEL_OPTIONS.map((lv) => (
            <button
              key={lv}
              type="button"
              onClick={() => setLevels(lv)}
              className={`min-h-[36px] min-w-[38px] px-2 rounded-lg border text-xs font-mono-num font-extrabold transition active:scale-95 ${
                levels === lv
                  ? 'bg-cyan-500/20 border-cyan-400/65 text-cyan-100'
                  : 'bg-[#070a12] border-slate-800 text-slate-300 hover:border-slate-600'
              }`}
            >
              {lv}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => setStopLossOn((v) => !v)}
          className={`min-h-[36px] px-2.5 rounded-lg border text-[11px] font-bold transition active:scale-95 whitespace-nowrap ${
            stopLossOn
              ? 'bg-amber-500/18 border-amber-400/50 text-amber-200'
              : 'bg-[#070a12] border-slate-800 text-slate-400'
          }`}
        >
          {en
            ? `Stop-Loss -${GRID_BOT_LIMITS.defaultStopLossBelowPct}% ${stopLossOn ? 'ON' : 'OFF'}`
            : `Стоп-лосс -${GRID_BOT_LIMITS.defaultStopLossBelowPct}% ${stopLossOn ? 'ВКЛ' : 'ВЫКЛ'}`}
        </button>
      </div>

      {/* Budget USD */}
      <div className="space-y-2">
        <div className="flex items-center gap-2">
          <input
            type="number"
            inputMode="decimal"
            min={0}
            step="any"
            placeholder={String(budgetUsd)}
            value={customBudget}
            onChange={(e) => setCustomBudget(e.target.value)}
            className="flex-1 min-w-0 h-11 rounded-xl bg-[#070a12] border border-slate-700 px-3 text-xs font-mono-num font-bold text-white focus:outline-none focus:border-cyan-400"
          />
          <div className="text-right font-mono-num tabular-nums shrink-0 min-w-[82px]">
            <div className="text-xs font-extrabold text-white">{formatUsd(state.balance)}</div>
            <div className="text-[10px] text-slate-400">{en ? 'Cash avail.' : 'Наличные'}</div>
          </div>
        </div>
        <div className="grid grid-cols-4 gap-1.5 font-mono-num">
          {[25, 50, 75, 100].map((pct) => {
            const active = customBudget === '' && budgetPct === pct;
            return (
              <button
                key={pct}
                type="button"
                onClick={() => {
                  setCustomBudget('');
                  setBudgetPct(pct);
                }}
                className={`min-h-[38px] rounded-xl border text-xs font-bold transition active:scale-95 ${
                  active
                    ? 'bg-cyan-500/20 border-cyan-400/60 text-cyan-100'
                    : 'bg-[#070a12] hover:bg-slate-800/80 border-slate-800 text-slate-300'
                }`}
              >
                {pct === 100 ? (en ? 'MAX' : 'МАКС') : `${pct}%`}
              </button>
            );
          })}
        </div>
      </div>

      {/* Summary breakdown */}
      <div className="rounded-xl bg-[#070a12] border border-slate-800/85 p-2.5 space-y-1.5 text-[11px] font-mono-num tabular-nums">
        <div className="flex items-center justify-between gap-2">
          <span className="text-slate-400">{en ? 'Range' : 'Диапазон'}</span>
          <span className={validBounds ? 'text-slate-200 font-bold' : 'text-rose-300 font-bold'}>
            {formatUsdUnit(lowerPrice)} — {formatUsdUnit(upperPrice)} ({rangePct.toFixed(1)}%)
          </span>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="text-slate-400">{en ? 'Step · per trade' : 'Шаг цены · сделка'}</span>
          <span className="text-cyan-300 font-bold">
            {stepMeta.stepPct}% · {formatUsd(stepMeta.orderUsd)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="text-slate-400">{en ? 'Profit per bounce' : 'Прибыль за сделку'}</span>
          <span className={stepMeta.isFeeProfitable ? 'text-emerald-300 font-bold' : 'text-rose-300 font-bold'}>
            {stepMeta.isFeeProfitable
              ? `≈+${formatUsd(stepMeta.estProfitPerRoundTripUsd, stepMeta.estProfitPerRoundTripUsd < 0.1 ? 3 : 2)}`
              : en
                ? 'Too narrow for fee'
                : 'Узко для комиссии'}
          </span>
        </div>
      </div>

      <button
        type="button"
        disabled={!canLaunch}
        onClick={() => {
          onOpenBot({
            coinId: selectedCoin.id,
            lowerPrice,
            upperPrice,
            levels,
            budgetUsd,
            stopLossBelowPct: stopLossOn ? GRID_BOT_LIMITS.defaultStopLossBelowPct : null,
          });
          setCustomBudget('');
        }}
        className={`w-full min-h-[46px] rounded-xl text-xs font-black flex items-center justify-center gap-2 transition active:scale-[0.98] ${
          canLaunch
            ? 'cta-sheen bg-cyan-400 hover:bg-cyan-300 text-slate-950 shadow-[0_3px_14px_rgba(34,211,238,0.28)]'
            : 'bg-slate-900 border border-slate-700/80 text-slate-400'
        }`}
      >
        <Bot className="w-4 h-4 shrink-0" />
        <span className="truncate">
          {launchDisabledLabel ??
            (en
              ? `Launch ${selectedCoin.name} Bot · ${formatUsd(budgetUsd)}`
              : `Запустить ${selectedCoin.name} · ${formatUsd(budgetUsd)}`)}
        </span>
        {canLaunch && (
          <span className="inline-flex items-center gap-0.5 font-mono-num text-[11px] opacity-85 shrink-0">
            <span>-{focusCost}</span>
            <EnergyIcon className="w-3.5 h-3.5 shrink-0" />
          </span>
        )}
      </button>

      <p
        className={`text-[11px] leading-snug flex items-start gap-1.5 ${
          activeWhaleCoin === selectedCoin.id ? 'text-amber-200' : 'text-slate-400'
        }`}
      >
        <ShieldCheck
          className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
            activeWhaleCoin === selectedCoin.id ? 'text-amber-300' : 'text-slate-400'
          }`}
        />
        <span>
          {activeWhaleCoin === selectedCoin.id
            ? en
              ? `Whale Wave on ${selectedCoin.name}: +10% extra profit on sales. Stop-Loss (-${GRID_BOT_LIMITS.defaultStopLossBelowPct}%) protects against crashes.`
              : `Волна китов на ${selectedCoin.name}: +10% к прибыли с продаж. Стоп-лосс (-${GRID_BOT_LIMITS.defaultStopLossBelowPct}%) защитит при падении.`
            : en
              ? `Works offline up to 12h (0.04% fee). Below range it holds coins (or sells at Stop-Loss -${GRID_BOT_LIMITS.defaultStopLossBelowPct}%); above range it pauses in USD.`
              : `Работает в офлайне до 12ч (комиссия 0.04%). Ниже коридора держит монету (или продаёт по стопу -${GRID_BOT_LIMITS.defaultStopLossBelowPct}%), выше — ждёт в $.`}
        </span>
      </p>
    </div>
  );

  const activeBotsSection = (
    <div
      data-tour="grid-positions"
      className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3.5 space-y-2.5"
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-[13px] font-extrabold text-white tracking-tight">
          {en ? 'Active Bots' : 'Активные боты'}
        </h3>
        <span className="text-[11px] font-mono-num text-slate-400 tabular-nums">
          {bots.length}/{maxSlots}
        </span>
      </div>

      {bots.length === 0 ? (
        <div className="rounded-xl bg-[#070a12] border border-dashed border-slate-800 px-3 py-4 text-center text-xs text-slate-400">
          {en
            ? 'No active bots yet. Pick a coin and launch one above.'
            : 'Активных ботов пока нет. Выбери монету и запусти бота выше.'}
        </div>
      ) : (
        <div className="space-y-2.5">{bots.map(renderBotCard)}</div>
      )}
    </div>
  );

  return (
    <div className="space-y-3">
      {/* Header Summary Card */}
      <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 overflow-hidden">
        <div className="px-3.5 py-2.5 bg-cyan-500/[0.06] border-b border-cyan-400/20 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-6 h-6 rounded-lg bg-cyan-500/15 border border-cyan-400/30 text-cyan-300 flex items-center justify-center shrink-0">
              <Bot className="w-3.5 h-3.5" />
            </span>
            <span className="font-bold text-[13px] text-cyan-200 tracking-tight truncate">
              {en ? 'Spot Grid Bot' : 'Спот Грид-бот'}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                playSfx?.('nav');
                setGuideOpen(true);
              }}
              aria-label={en ? 'Grid Bot Guide & Risks' : 'Гайд и риски Грид-бота'}
              className="h-7 px-2 rounded-lg bg-[#0c101b] hover:bg-slate-800/90 border border-sky-500/35 hover:border-sky-400/60 text-sky-200 text-[11px] font-bold inline-flex items-center gap-1 transition active:scale-95 whitespace-nowrap"
            >
              <BookOpen className="w-3.5 h-3.5 text-sky-300 shrink-0" />
              <span>{en ? 'Guide' : 'Гайд'}</span>
            </button>
            <span className="text-[11px] font-mono-num font-bold text-slate-300 tabular-nums">
              {bots.length}/{maxSlots} {en ? 'slots' : 'слот.'}
            </span>
          </div>
        </div>

        <div className="p-3.5 space-y-2.5">
          <div className="grid grid-cols-3 divide-x divide-slate-800/80 text-center font-mono-num tabular-nums">
            <div className="px-1 min-w-0">
              <div className="text-[10px] text-slate-400">{en ? 'In bots' : 'В ботах'}</div>
              <div className="text-sm font-extrabold text-white mt-0.5 truncate">
                {formatUsd(activeBotsEquityUsd, activeBotsEquityUsd >= 1000 ? 0 : 2)}
              </div>
            </div>
            <div className="px-1 min-w-0">
              <div className="text-[10px] text-slate-400">{en ? 'Earned' : 'Заработано'}</div>
              <div className="text-sm font-extrabold text-emerald-300 mt-0.5 truncate">
                +{formatUsd(summary.totalRealized)}
              </div>
            </div>
            <div className="px-1 min-w-0">
              <div className="text-[10px] text-slate-400">{en ? 'Total +/-' : 'Итого +/-'}</div>
              <div
                className={`text-sm font-extrabold mt-0.5 truncate ${
                  summary.totalNetPnl > 0
                    ? 'text-emerald-400'
                    : summary.totalNetPnl < 0
                      ? 'text-rose-400'
                      : 'text-slate-300'
                }`}
              >
                {summary.totalNetPnl > 0 ? '+' : ''}
                {formatUsd(summary.totalNetPnl)}
              </div>
            </div>
          </div>

          <div className="pt-2 border-t border-slate-800/75 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400 font-mono-num tabular-nums">
            <span>
              {en ? 'Cap:' : 'Лимит:'}{' '}
              <strong className="text-slate-200">${maxTotalUsd.toLocaleString('en-US')}</strong>
              <span className="mx-1.5 text-slate-600">·</span>
              {en ? 'Fee:' : 'Комиссия:'} <strong className="text-emerald-300">0.04%</strong>
              <span className="mx-1.5 text-slate-600">·</span>
              <strong className="text-cyan-300">{en ? 'Offline 12h' : 'Офлайн 12ч'}</strong>
            </span>
            <span>
              {en ? 'Trades:' : 'Сделок:'} <strong className="text-cyan-300">{summary.totalFills}</strong>
            </span>
          </div>
        </div>
      </div>

      {bots.length > 0 ? (
        <>
          {activeBotsSection}
          {launchBotSection}
        </>
      ) : (
        <>
          {launchBotSection}
          {activeBotsSection}
        </>
      )}

      {/* History */}
      {history.length > 0 && (
        <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 overflow-hidden">
          <button
            type="button"
            onClick={() => setShowHistory((v) => !v)}
            aria-expanded={showHistory}
            className="w-full px-3.5 min-h-[44px] flex items-center justify-between gap-2 text-xs font-bold text-slate-300 hover:text-white transition"
          >
            <span className="inline-flex items-center gap-2">
              <History className="w-3.5 h-3.5 text-slate-400" />
              <span>{en ? 'Bot History' : 'История ботов'}</span>
            </span>
            <span className="inline-flex items-center gap-1.5 font-mono-num text-[11px] text-slate-500">
              <span>{history.length}</span>
              <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showHistory ? 'rotate-180' : ''}`} />
            </span>
          </button>

          {showHistory && (
            <div className="px-3.5 pb-3 pt-1 divide-y divide-slate-800/70 border-t border-slate-800/80">
              {history.slice(0, 10).map((item) => {
                const coinName = coinMap.get(item.coinId)?.name ?? item.coinId;
                const label =
                  item.reason === 'stop_loss'
                    ? en
                      ? 'Stop-Loss'
                      : 'Стоп-лосс'
                    : item.reason === 'harvest'
                      ? en
                        ? 'Profit claim'
                        : 'Снятие прибыли'
                      : en
                        ? 'Stopped'
                        : 'Остановлен';
                return (
                  <div key={item.id} className="py-2 flex items-center justify-between gap-2 text-[11px]">
                    <div className="min-w-0">
                      <div className="font-bold text-slate-200 truncate">
                        {label} · {coinName}
                      </div>
                      <div className="text-slate-500 font-mono-num">
                        {en ? `Day ${item.day}` : `День ${item.day}`} · {item.time} · {item.tradesCount}{' '}
                        {en ? 'fills' : 'сд.'}
                      </div>
                    </div>
                    <div
                      className={`font-mono-num font-bold tabular-nums shrink-0 ${
                        item.pnlUsd > 0
                          ? 'text-emerald-300'
                          : item.pnlUsd < 0
                            ? 'text-rose-400'
                            : 'text-slate-400'
                      }`}
                    >
                      {item.pnlUsd > 0 ? '+' : ''}
                      {formatUsd(item.pnlUsd)}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      <FeatureGuideModal
        open={guideOpen}
        mode="grid"
        lang={state.lang}
        onClose={() => setGuideOpen(false)}
        playSfx={playSfx}
      />
    </div>
  );
};

export const GridBotPanel = React.memo(GridBotPanelInner, (prev, next) => {
  if (
    prev.onOpenBot !== next.onOpenBot ||
    prev.onHarvestProfit !== next.onHarvestProfit ||
    prev.onStopBot !== next.onStopBot ||
    prev.playSfx !== next.playSfx
  ) {
    return false;
  }
  const ps = prev.state;
  const ns = next.state;
  if (
    ps.lang !== ns.lang ||
    ps.housingId !== ns.housingId ||
    ps.balance !== ns.balance ||
    ps.focus !== ns.focus ||
    ps.gridBots !== ns.gridBots ||
    ps.gridBotHistory !== ns.gridBotHistory ||
    ps.stress !== ns.stress ||
    ps.day !== ns.day ||
    getActionFocusCost(ps, GRID_BOT_LIMITS.openFocusCost) !== getActionFocusCost(ns, GRID_BOT_LIMITS.openFocusCost)
  ) {
    return false;
  }
  if (prev.coins === next.coins) return true;
  if (prev.coins.length !== next.coins.length) return false;
  for (let i = 0; i < prev.coins.length; i += 1) {
    if (prev.coins[i].id !== next.coins[i].id || prev.coins[i].price !== next.coins[i].price) {
      return false;
    }
  }
  return true;
});
