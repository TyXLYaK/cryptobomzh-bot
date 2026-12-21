import React from 'react';
import { Minus, TrendingDown, TrendingUp } from 'lucide-react';
import type { ChartTimeframe, CoinMarketStats } from '../../core/marketFeed';
import type { Coin, CoinId, MarketTradeTab, SpotOrderMode } from '../../types/game';
import { formatUsdUnit, type getWhaleWaveState } from '../../utils/gameEngine';
import type { SoundKind } from '../../utils/soundFx';
import type { computeTrendSignal, RsiZone } from '../../utils/technicalIndicators';

export interface MarketActionVerdictProps {
  lang: 'ru' | 'en';
  whale: ReturnType<typeof getWhaleWaveState>;
  activeCoin: Coin;
  effectiveMarketTab: MarketTradeTab;
  effectiveSpotMode: SpotOrderMode;
  buySpotQty: number;
  spotImpactSlip: number;
  heldQty: number;
  netWorth: number;
  unrealizedPct: number | null;
  rsiZone: RsiZone;
  rangePosPct: number;
  tfBadgeLabel: string;
  timeframe: ChartTimeframe;
  activeCoinStats: CoinMarketStats;
  btcDriverStats?: CoinMarketStats;
  trendSignal: ReturnType<typeof computeTrendSignal>;
  spotPresetFrac: number | null;
  analyticsExpanded: boolean;
  playSfx?: (sound: SoundKind) => void;
  onQuickSellAll: () => void;
  onSelectCoin: (id: CoinId) => void;
}

export const MarketActionVerdict: React.FC<MarketActionVerdictProps> = ({
  lang,
  whale,
  activeCoin,
  effectiveMarketTab,
  effectiveSpotMode,
  buySpotQty,
  spotImpactSlip,
  heldQty,
  netWorth,
  unrealizedPct,
  rsiZone,
  rangePosPct,
  tfBadgeLabel,
  timeframe,
  activeCoinStats,
  btcDriverStats,
  trendSignal,
  spotPresetFrac,
  analyticsExpanded,
  playSfx,
  onQuickSellAll,
  onSelectCoin,
}) => {
  const isWhaleSelected = whale.isActive && whale.coinId === activeCoin.id;
  const isHeavySpotSlip =
    effectiveMarketTab === 'spot' &&
    effectiveSpotMode === 'market' &&
    buySpotQty > 0 &&
    spotImpactSlip >= 0.004;
  const spotPositionUsd = heldQty * activeCoin.price;
  const isMeaningfulSpotPos = heldQty > 0 && spotPositionUsd >= Math.max(5, netWorth * 0.02);
  const inSpotProfit =
    effectiveMarketTab === 'spot' &&
    isMeaningfulSpotPos &&
    unrealizedPct !== null &&
    unrealizedPct >= 1.5;

  let shortBadge = '';
  let shortCue = '';
  let badgeCls = 'bg-slate-800/80 border-slate-700/70 text-slate-200';
  let verdictText = '';
  let verdictTone = 'text-slate-300';
  let showQuickFixSell = false;

  if (isWhaleSelected) {
    shortBadge = lang === 'en' ? '🐋 Whales ×1.8' : '🐋 Киты ×1.8';
    shortCue = lang === 'en' ? 'Spot in pieces' : 'Спот частями';
    badgeCls = 'bg-sky-500/15 border-sky-400/40 text-sky-200';
    verdictText =
      lang === 'en'
        ? 'Whale wave: 1.8x swings + fake spikes — trade dips in portions, go light on leverage'
        : 'Волна китов: свечи ×1.8 и ложные шипы — бери частями на Спот, осторожнее с плечами';
    verdictTone = 'text-sky-200';
  } else if (isHeavySpotSlip) {
    shortBadge =
      lang === 'en'
        ? `⚠️ Slip +${(spotImpactSlip * 100).toFixed(1)}%`
        : `⚠️ Слип +${(spotImpactSlip * 100).toFixed(1)}%`;
    shortCue = lang === 'en' ? 'Split / Limit order' : 'Дроби / Лимитка';
    badgeCls = 'bg-amber-500/15 border-amber-400/40 text-amber-200';
    verdictText =
      lang === 'en'
        ? `Large order slippage +${(spotImpactSlip * 100).toFixed(1)}% — split size, use Limit, or upgrade housing/P2P`
        : `Крупный ордер (+${(spotImpactSlip * 100).toFixed(1)}% проскальзывание) — бери частями, Лимиткой или качай жильё/P2P`;
    verdictTone = 'text-amber-200';
  } else if (inSpotProfit && unrealizedPct !== null) {
    const nearPeak = rsiZone === 'overbought' || rangePosPct >= 75;
    shortBadge =
      lang === 'en'
        ? `💰 +${unrealizedPct.toFixed(1)}% (0 EN)`
        : `💰 +${unrealizedPct.toFixed(1)}% (0 ЭН)`;
    shortCue = nearPeak
      ? lang === 'en'
        ? 'Near peak | Lock profit'
        : 'У пика | Фиксируй'
      : lang === 'en'
        ? 'In profit'
        : 'В плюсе';
    badgeCls = 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200';
    verdictText = nearPeak
      ? lang === 'en'
        ? `In profit +${unrealizedPct.toFixed(1)}% near peak — great time to take profit (0 EN)`
        : `В плюсе +${unrealizedPct.toFixed(1)}% у пика — отличный момент зафиксировать без траты энергии`
      : lang === 'en'
        ? `In profit +${unrealizedPct.toFixed(1)}% — safe to take profit (0 EN)`
        : `В плюсе +${unrealizedPct.toFixed(1)}% — можно фиксировать без траты энергии`;
    verdictTone = 'text-emerald-300';
    showQuickFixSell = spotPresetFrac !== 1;
  } else if (rangePosPct <= 25 && rsiZone === 'oversold') {
    shortBadge = lang === 'en' ? '🟢 24h Low' : '🟢 Дно 24ч';
    shortCue = lang === 'en' ? 'Partial buy 25–50%' : 'Добор 25–50%';
    badgeCls = 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200';
    verdictText =
      lang === 'en'
        ? `24h Low + ${tfBadgeLabel} oversold — strong zone for a partial 25–50% entry`
        : `Дно 24ч + перепродано (${tfBadgeLabel}) — сильная зона для частичной покупки (25–50%)`;
    verdictTone = 'text-emerald-300';
  } else if (rangePosPct <= 30 && rsiZone === 'overbought') {
    shortBadge = lang === 'en' ? `⏳ ${tfBadgeLabel} Hot` : `⏳ Перегрев ${tfBadgeLabel}`;
    shortCue = lang === 'en' ? 'Wait EMA dip' : 'Жди откат к EMA';
    badgeCls = 'bg-amber-500/15 border-amber-400/40 text-amber-200';
    verdictText =
      lang === 'en'
        ? `Still low on 24h (${rangePosPct}%), but ${tfBadgeLabel} is overheated — wait for a pullback to EMA`
        : `По 24ч недорого (${rangePosPct}%), но ${tfBadgeLabel} перегрет — жди откат к EMA`;
    verdictTone = 'text-amber-200';
  } else if (rangePosPct >= 75 && rsiZone === 'overbought') {
    shortBadge = lang === 'en' ? '🔴 24h Peak' : '🔴 Пик 24ч';
    shortCue = lang === 'en' ? 'Risky | Wait dip' : 'Опасно | Жди откат';
    badgeCls = 'bg-rose-500/15 border-rose-400/40 text-rose-200';
    verdictText =
      lang === 'en'
        ? `24h High + ${tfBadgeLabel} overbought — risky to chase; better wait or take profit`
        : `Пик 24ч + перегрев (${tfBadgeLabel}) — покупать поздно, лучше ждать откат или фиксировать`;
    verdictTone = 'text-rose-300';
  } else if (rangePosPct >= 78 && rsiZone === 'oversold') {
    shortBadge = lang === 'en' ? `⚠️ High (${rangePosPct}%)` : `⚠️ У пика (${rangePosPct}%)`;
    shortCue = lang === 'en' ? 'Micro dip | Risky' : 'Мелкий откат | Риск';
    badgeCls = 'bg-amber-500/15 border-amber-400/40 text-amber-200';
    verdictText =
      lang === 'en'
        ? `Near 24h High (${rangePosPct}%) — ${tfBadgeLabel} dip is just a micro pullback, risky entry`
        : `У пика 24ч (${rangePosPct}%) — на ${tfBadgeLabel} лишь мелкий откат, вход рискованный`;
    verdictTone = 'text-amber-200';
  } else if (
    timeframe !== '1h' &&
    timeframe !== '4h' &&
    activeCoinStats.change1hPct >= 1.2 &&
    (rsiZone === 'oversold' || trendSignal.kind === 'downtrend')
  ) {
    shortBadge =
      lang === 'en'
        ? `📈 1h +${activeCoinStats.change1hPct.toFixed(1)}%`
        : `📈 Фон 1ч +${activeCoinStats.change1hPct.toFixed(1)}%`;
    shortCue = lang === 'en' ? 'Dip near EMA' : 'Откат к EMA';
    badgeCls = 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200';
    verdictText =
      lang === 'en'
        ? `1h trend is up (+${activeCoinStats.change1hPct.toFixed(1)}%), ${tfBadgeLabel} dip — look for entry near EMA`
        : `Фон 1ч вверх (+${activeCoinStats.change1hPct.toFixed(1)}%), на ${tfBadgeLabel} откат — удобно искать вход у EMA`;
    verdictTone = 'text-emerald-200';
  } else if (
    activeCoin.id !== 'BTC' &&
    btcDriverStats &&
    btcDriverStats.change1hPct <= -1.2 &&
    trendSignal.kind !== 'uptrend'
  ) {
    shortBadge = `📉 BTC ${btcDriverStats.change1hPct.toFixed(1)}%`;
    shortCue = lang === 'en' ? 'Alts pressured' : 'Альты под давлением';
    badgeCls = 'bg-amber-500/15 border-amber-400/40 text-amber-200';
    verdictText =
      lang === 'en'
        ? `BTC is dropping (${btcDriverStats.change1hPct.toFixed(1)}% 1h) — altcoins face pressure`
        : `BTC снижается (${btcDriverStats.change1hPct.toFixed(1)}% за 1ч) — альты под давлением, не спеши`;
    verdictTone = 'text-amber-200';
  } else if (rsiZone === 'oversold' || rangePosPct <= 20) {
    shortBadge = lang === 'en' ? '🟢 Oversold' : '🟢 Перепродано';
    shortCue = lang === 'en' ? 'Partial 25–50%' : 'Добор 25–50%';
    badgeCls = 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200';
    verdictText =
      lang === 'en'
        ? `${tfBadgeLabel}: oversold / near 24h Low — good zone for a partial entry`
        : `${tfBadgeLabel}: перепродано / у дна 24ч — удачно для частичной покупки (25–50%)`;
    verdictTone = 'text-emerald-300';
  } else if (rsiZone === 'overbought' || rangePosPct >= 80) {
    shortBadge = lang === 'en' ? '🔴 Overheated' : '🔴 Перегрето';
    shortCue = lang === 'en' ? 'Wait pullback' : 'Жди откат';
    badgeCls = 'bg-rose-500/15 border-rose-400/40 text-rose-200';
    verdictText =
      lang === 'en'
        ? `${tfBadgeLabel}: overheated / near 24h High — risky to buy late, wait for pullback`
        : `${tfBadgeLabel}: перегрето / у пика 24ч — покупать поздно, лучше ждать откат`;
    verdictTone = 'text-rose-300';
  } else if (trendSignal.kind === 'uptrend') {
    shortBadge = lang === 'en' ? '📈 Uptrend' : '📈 Тренд вверх';
    shortCue = lang === 'en' ? 'Buy dips to EMA' : 'Откаты к EMA';
    badgeCls = 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200';
    verdictText =
      lang === 'en'
        ? `${tfBadgeLabel} uptrend — dips toward yellow EMA often bounce`
        : `${tfBadgeLabel}: тренд вверх — откаты к жёлтой EMA часто выкупают`;
    verdictTone = 'text-emerald-200/90';
  } else if (trendSignal.kind === 'downtrend') {
    shortBadge = lang === 'en' ? '📉 Downtrend' : '📉 Тренд вниз';
    shortCue = lang === 'en' ? 'Wait EMA break' : 'Жди пробой EMA';
    badgeCls = 'bg-rose-500/15 border-rose-400/35 text-rose-200';
    verdictText =
      lang === 'en'
        ? `${tfBadgeLabel} downtrend — wait for candles to break back above EMA`
        : `${tfBadgeLabel}: тренд вниз — не спеши ловить падение до пробоя EMA вверх`;
    verdictTone = 'text-rose-200/90';
  } else {
    shortBadge = lang === 'en' ? '⚖️ Range' : '⚖️ Боковик';
    shortCue = lang === 'en' ? 'Edges / Limits' : 'Края / Лимитки';
    badgeCls = 'bg-slate-800/80 border-slate-700/70 text-slate-200';
    verdictText =
      lang === 'en'
        ? `${tfBadgeLabel} range — trade near L—H edges or set Limit orders`
        : `${tfBadgeLabel}: спокойный боковик — удобно брать у краёв или Лимитками`;
    verdictTone = 'text-slate-300';
  }

  return (
    <>
      {analyticsExpanded && (
        <div className="pt-1 border-t border-slate-800/70 flex items-center justify-between gap-2 text-[11px] leading-snug">
          <div className="flex items-center gap-1.5 min-w-0 flex-1 overflow-hidden">
            <span
              className={`inline-flex items-center px-1.5 py-0.5 rounded-md border text-[11px] font-extrabold shrink-0 whitespace-nowrap ${badgeCls}`}
            >
              {shortBadge}
            </span>
            <span className={`${verdictTone} font-semibold truncate`}>{shortCue}</span>
          </div>
          {showQuickFixSell && (
            <button
              type="button"
              onClick={() => {
                playSfx?.('click');
                onQuickSellAll();
              }}
              className="px-2 py-0.5 rounded-md bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/45 text-[11px] font-bold text-emerald-200 shrink-0 transition active:scale-95"
            >
              100% →
            </button>
          )}
        </div>
      )}

      {analyticsExpanded && (
        <div className="pt-1.5 border-t border-slate-800/70 space-y-1.5">
          <div
            className={`text-[11px] font-bold flex items-center gap-1.5 ${
              trendSignal.tone === 'emerald'
                ? 'text-emerald-300'
                : trendSignal.tone === 'rose'
                  ? 'text-rose-300'
                  : trendSignal.tone === 'amber'
                    ? 'text-amber-200'
                    : 'text-slate-200'
            }`}
          >
            {trendSignal.kind === 'oversold_bounce' || trendSignal.kind === 'uptrend' ? (
              <TrendingUp className="w-3.5 h-3.5 shrink-0" />
            ) : trendSignal.kind === 'overbought_peak' || trendSignal.kind === 'downtrend' ? (
              <TrendingDown className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <Minus className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>{lang === 'en' ? trendSignal.enLabel : trendSignal.ruLabel}</span>
          </div>
          <div className={`text-[11px] leading-snug font-medium ${verdictTone}`}>{verdictText}</div>
          <div className="flex items-center justify-between gap-2 text-[11px] font-mono-num flex-wrap">
            <div className="flex items-center gap-2.5 shrink-0">
              <span className="text-slate-400">
                {lang === 'en' ? '1h:' : '1ч:'}{' '}
                <strong className={activeCoinStats.change1hPct >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                  {activeCoinStats.change1hPct >= 0 ? '+' : ''}
                  {activeCoinStats.change1hPct.toFixed(1)}%
                </strong>
              </span>
              <span className="text-slate-400">
                {lang === 'en' ? '24h:' : '24ч:'}{' '}
                <strong className={activeCoinStats.change24hPct >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                  {activeCoinStats.change24hPct >= 0 ? '+' : ''}
                  {activeCoinStats.change24hPct.toFixed(1)}%
                </strong>
              </span>
            </div>

            {activeCoin.id !== 'BTC' && btcDriverStats ? (
              <button
                type="button"
                onClick={() => onSelectCoin('BTC')}
                className="font-mono-num text-[11px] text-slate-300 hover:text-white inline-flex items-center gap-1 transition shrink-0"
              >
                <span className="text-amber-300 font-bold">BTC</span>
                <span className="text-slate-500">{lang === 'en' ? '1h' : '1ч'}</span>
                <span className={`font-bold ${btcDriverStats.change1hPct >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                  {btcDriverStats.change1hPct >= 0 ? '+' : ''}
                  {btcDriverStats.change1hPct.toFixed(1)}%
                </span>
              </button>
            ) : (
              <span className="text-slate-400 truncate">
                {formatUsdUnit(activeCoinStats.low24h)} — {formatUsdUnit(activeCoinStats.high24h)}
              </span>
            )}
          </div>
        </div>
      )}
    </>
  );
};
