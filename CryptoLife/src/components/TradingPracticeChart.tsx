import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Pause, Play, RotateCcw, TrendingUp } from 'lucide-react';

export type PracticeScenarioId = 'spot' | 'limit' | 'futures' | 'options' | 'listing';

interface TradingPracticeChartProps {
  scenario: PracticeScenarioId;
  lang: 'ru' | 'en';
  onComplete?: () => void;
}

interface ScenarioConfig {
  pair: string;
  ruBadge: string;
  enBadge: string;
  prices: number[];
  startIdx: number;
  pause1Idx: number;
  pause2Idx?: number;
  fillIdx?: number;
  endIdx: number;
  tickMs: number;
  unitPrefix: string;
  decimals: number;
}

const SCENARIOS: Record<PracticeScenarioId, ScenarioConfig> = {
  spot: {
    pair: 'TON / USD',
    ruBadge: 'Симулятор · Спот',
    enBadge: 'Practice · Spot',
    // Pullback to support $4.75 -> rally to peak $5.92 (+24.6%) -> pullback to $5.22
    prices: [
      5.38, 5.34, 5.41, 5.31, 5.22, 5.16, 5.05, 4.96, 4.88, 4.81, 4.75,
      4.79, 4.86, 4.95, 5.08, 5.19, 5.33, 5.47, 5.62, 5.76, 5.87, 5.92,
      5.81, 5.66, 5.51, 5.39, 5.28, 5.22,
    ],
    startIdx: 4,
    pause1Idx: 10, // $4.75 dip
    pause2Idx: 21, // $5.92 peak
    endIdx: 27,
    tickMs: 170,
    unitPrefix: '$',
    decimals: 2,
  },
  limit: {
    pair: 'SOL / USD',
    ruBadge: 'Симулятор · Лимит',
    enBadge: 'Practice · Limit',
    // Starts at $100 -> dips to $91.8 (triggers $92.0 limit) -> rebounds to $106.4
    prices: [
      101.2, 100.8, 101.5, 100.6, 100.2, 100.0,
      98.9, 97.4, 95.8, 94.3, 92.8, 91.8,
      92.6, 94.2, 96.4, 98.7, 100.9, 103.1, 104.8, 106.4,
    ],
    startIdx: 5,
    pause1Idx: 5, // place limit at $92 (-8%)
    fillIdx: 11, // crosses $92
    endIdx: 19,
    tickMs: 185,
    unitPrefix: '$',
    decimals: 1,
  },
  futures: {
    pair: 'BTC / USD · x5',
    ruBadge: 'Симулятор · Фьючерс',
    enBadge: 'Practice · Futures',
    // Starts at $50.0 -> slight dip to $48.7 (above SL $48.0, way above Liq $40.0) -> hits TP $52.50 (+25% ROE)
    prices: [
      50.9, 50.6, 50.2, 49.8, 50.1, 50.0,
      49.5, 48.9, 48.7, 49.3, 50.1, 50.8, 51.4, 51.9, 52.3, 52.55,
    ],
    startIdx: 5,
    pause1Idx: 5, // open LONG x5 with TP/SL
    endIdx: 15, // hits TP
    tickMs: 200,
    unitPrefix: '$',
    decimals: 2,
  },
  options: {
    pair: 'ETH · 30s',
    ruBadge: 'Симулятор · Опцион',
    enBadge: 'Practice · Option',
    // Pullback to $20.00 -> user taps HIGHER -> breaks up to $20.68 by expiry
    prices: [
      20.25, 20.18, 20.09, 19.98, 19.95, 20.0,
      20.08, 20.03, 20.16, 20.28, 20.36, 20.49, 20.57, 20.68,
    ],
    startIdx: 5,
    pause1Idx: 5, // pick HIGHER
    endIdx: 13,
    tickMs: 240,
    unitPrefix: '$',
    decimals: 2,
  },
  listing: {
    pair: 'PEPE2 · IEO',
    ruBadge: 'Симулятор · Листинг',
    enBadge: 'Practice · Listing',
    // Subscription 1.00x -> launch surge to 2.75x -> pause at peak -> post-hype dump to 0.88x
    prices: [
      1.0, 1.0, 1.0, 1.0,
      1.18, 1.38, 1.65, 1.94, 2.26, 2.54, 2.75,
      2.32, 1.84, 1.41, 1.09, 0.88,
    ],
    startIdx: 3,
    pause1Idx: 3, // subscribe at 1.00x
    pause2Idx: 10, // peak 2.75x
    endIdx: 15,
    tickMs: 195,
    unitPrefix: '',
    decimals: 2,
  },
};

type Phase = 'intro_run' | 'wait_action_1' | 'mid_run' | 'wait_action_2' | 'post_run' | 'done';

export const TradingPracticeChart: React.FC<TradingPracticeChartProps> = ({
  scenario,
  lang,
  onComplete,
}) => {
  const en = lang === 'en';
  const cfg = SCENARIOS[scenario];

  const [cursor, setCursor] = useState<number>(cfg.startIdx);
  const [phase, setPhase] = useState<Phase>(
    cfg.startIdx < cfg.pause1Idx ? 'intro_run' : 'wait_action_1'
  );
  const [spotAllocPct, setSpotAllocPct] = useState<25 | 50 | 100>(25);
  const [entryIdx, setEntryIdx] = useState<number | null>(null);
  const [exitIdx, setExitIdx] = useState<number | null>(null);
  const completedNotifiedRef = useRef(false);

  // Reset when scenario switches
  useEffect(() => {
    setCursor(cfg.startIdx);
    setPhase(cfg.startIdx < cfg.pause1Idx ? 'intro_run' : 'wait_action_1');
    setSpotAllocPct(25);
    setEntryIdx(null);
    setExitIdx(null);
    completedNotifiedRef.current = false;
  }, [scenario, cfg.startIdx, cfg.pause1Idx]);

  // Notify parent once done
  useEffect(() => {
    if (phase === 'done' && !completedNotifiedRef.current) {
      completedNotifiedRef.current = true;
      onComplete?.();
    }
  }, [phase, onComplete]);

  // Deterministic local ticker (zero server impact)
  useEffect(() => {
    if (phase !== 'intro_run' && phase !== 'mid_run' && phase !== 'post_run') return;

    const timer = window.setTimeout(() => {
      setCursor((prev) => {
        const next = Math.min(cfg.endIdx, prev + 1);

        if (phase === 'intro_run' && next >= cfg.pause1Idx) {
          setPhase('wait_action_1');
          return cfg.pause1Idx;
        }

        if (phase === 'mid_run') {
          if (scenario === 'limit' && cfg.fillIdx !== undefined && next === cfg.fillIdx) {
            setEntryIdx(cfg.fillIdx);
          }
          if (cfg.pause2Idx !== undefined && next >= cfg.pause2Idx) {
            setPhase('wait_action_2');
            return cfg.pause2Idx;
          }
          if (next >= cfg.endIdx) {
            setExitIdx(cfg.endIdx);
            setPhase('done');
            return cfg.endIdx;
          }
        }

        if (phase === 'post_run' && next >= cfg.endIdx) {
          setPhase('done');
          return cfg.endIdx;
        }

        return next;
      });
    }, cfg.tickMs);

    return () => window.clearTimeout(timer);
  }, [phase, cursor, cfg, scenario]);

  const handleRestart = () => {
    setCursor(cfg.startIdx);
    setPhase(cfg.startIdx < cfg.pause1Idx ? 'intro_run' : 'wait_action_1');
    setEntryIdx(null);
    setExitIdx(null);
  };

  const handleAction1 = () => {
    if (phase !== 'wait_action_1') return;
    if (scenario !== 'limit') {
      setEntryIdx(cursor);
    }
    setPhase('mid_run');
  };

  const handleAction2 = () => {
    if (phase !== 'wait_action_2') return;
    setExitIdx(cursor);
    setPhase('post_run');
  };

  const visiblePrices = useMemo(() => cfg.prices.slice(0, cursor + 1), [cfg.prices, cursor]);
  const currentPrice = cfg.prices[cursor] ?? cfg.prices[0];

  const formatVal = (v: number) =>
    scenario === 'listing' ? `${v.toFixed(2)}x` : `${cfg.unitPrefix}${v.toFixed(cfg.decimals)}`;

  // Demo capital & PnL numbers
  const demoCapital = 200;
  const stakeUsd =
    scenario === 'spot'
      ? Math.round((demoCapital * spotAllocPct) / 100)
      : scenario === 'listing'
        ? 50
        : scenario === 'options'
          ? 20
          : 50;

  const activeEntryPrice =
    entryIdx !== null
      ? scenario === 'limit'
        ? 92.0
        : cfg.prices[entryIdx]
      : null;

  const realizedOrLivePrice = exitIdx !== null ? cfg.prices[exitIdx] : currentPrice;

  const pnlInfo = useMemo(() => {
    if (activeEntryPrice === null) return null;
    if (scenario === 'options') {
      const won = realizedOrLivePrice > activeEntryPrice;
      const usd = won ? stakeUsd * 0.85 : -stakeUsd;
      return { pct: won ? 85 : -100, usd };
    }
    const rawPct = ((realizedOrLivePrice - activeEntryPrice) / activeEntryPrice) * 100;
    const mult = scenario === 'futures' ? 5 : 1;
    const pct = rawPct * mult;
    const usd = (stakeUsd * pct) / 100;
    return { pct, usd };
  }, [activeEntryPrice, realizedOrLivePrice, scenario, stakeUsd]);

  // SVG chart layout
  const W = 320;
  const H = 128;
  const padX = 8;
  const padTop = 14;
  const padBottom = 14;

  const allYValues = useMemo(() => {
    const vals = [...cfg.prices];
    if (scenario === 'limit') vals.push(92.0);
    if (scenario === 'futures') vals.push(52.5, 48.0, 46.5);
    return vals;
  }, [cfg.prices, scenario]);

  const minP = Math.min(...allYValues);
  const maxP = Math.max(...allYValues);
  const spanP = Math.max(0.001, maxP - minP);

  const toX = (idx: number) =>
    padX + (idx / Math.max(1, cfg.prices.length - 1)) * (W - padX * 2);
  const toY = (price: number) =>
    padTop + ((maxP - price) / spanP) * (H - padTop - padBottom);

  const linePath = visiblePrices
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${toX(idx).toFixed(1)} ${toY(p).toFixed(1)}`)
    .join(' ');

  const areaPath = `${linePath} L ${toX(visiblePrices.length - 1).toFixed(1)} ${(H - 2).toFixed(1)} L ${toX(0).toFixed(1)} ${(H - 2).toFixed(1)} Z`;

  const isUpTrend =
    activeEntryPrice !== null
      ? currentPrice >= activeEntryPrice
      : currentPrice >= cfg.prices[0];

  const strokeColor =
    phase === 'wait_action_2'
      ? '#fbbf24'
      : isUpTrend
        ? '#34d399'
        : '#f43f5e';

  const isPaused = phase === 'wait_action_1' || phase === 'wait_action_2';

  // Step-by-step coach prompt
  const coachCopy = useMemo(() => {
    if (scenario === 'spot') {
      if (phase === 'intro_run') {
        return en
          ? 'Watch the price pull back toward support…'
          : 'Смотри: курс снижается к поддержке…';
      }
      if (phase === 'wait_action_1') {
        return en
          ? 'Paused at a dip ($4.75)! Pick 25% of balance (safe start) and tap Buy (-5⚡).'
          : 'Пауза на откате ($4.75)! Выбери 25% баланса (безопасный вход) и жми «Купить» (-5⚡).';
      }
      if (phase === 'mid_run') {
        return en
          ? 'Position open! Hold while the wave climbs…'
          : 'Монета куплена! Держим позицию, пока идёт волна роста…';
      }
      if (phase === 'wait_action_2') {
        return en
          ? 'Look! Peak +24.6% ($5.92) — ideal moment to Sell before a pullback. Selling costs 0⚡!'
          : 'Смотри! Пик +24.6% ($5.92) — идеальный момент продать, пока курс не откатился. Продажа = 0⚡!';
      }
      if (phase === 'post_run') {
        return en
          ? 'Profit locked! Watch what happened right after…'
          : 'Профит зафиксирован! Смотри, что случилось дальше…';
      }
      return en
        ? 'Perfect! Buying dips and selling peaks saved your profit before the drop to $5.22.'
        : 'Отлично! Ты взял на спаде и продал на пике — успел забрать прибыль до отката на $5.22.';
    }

    if (scenario === 'limit') {
      if (phase === 'wait_action_1') {
        return en
          ? 'Price is high ($100). Place a Buy Limit at -8% ($92) so the exchange buys the dip for you.'
          : 'Сейчас дорого ($100). Поставь Лимитку -8% ($92) — биржа сама купит, когда цена упадёт.';
      }
      if (phase === 'mid_run') {
        return entryIdx === null
          ? en
            ? 'Waiting for price to touch your $92 dashed line…'
            : 'Ждём касания твоей пунктирной линии $92…'
          : en
            ? 'Limit filled automatically at $92! Riding the bounce…'
            : 'Ордер сработал сам на $92! Ловим отскок вверх…';
      }
      return en
        ? 'Limit order caught the dip at $92 automatically and bounced to $106.4 (+15.7%)!'
        : 'Лимитка сама поймала дно на $92 и принесла +15.7% на отскоке к $106.4!';
    }

    if (scenario === 'futures') {
      if (phase === 'wait_action_1') {
        return en
          ? 'LONG x5 multiplies moves by 5x. Always set TP (+25%) & SL (-20%) so you never get liquidated.'
          : 'LONG x5 умножает движение в 5 раз. Ставь TP (+25%) и SL (-20%), чтобы не словить ликвидацию.';
      }
      if (phase === 'mid_run') {
        return en
          ? 'Position live: SL protects downside while price heads toward Take-Profit…'
          : 'Сделка открыта: SL страхует от слива, цена идёт к Take-Profit…';
      }
      return en
        ? 'Take-Profit hit! +25% ROE locked automatically without risking liquidation.'
        : 'Take-Profit сработал! +25% к марже зафиксировано автоматически и безопасно.';
    }

    if (scenario === 'options') {
      if (phase === 'wait_action_1') {
        return en
          ? 'Price is turning up at $20.00. Tap HIGHER to lock the strike line for the countdown.'
          : 'Курс разворачивается вверх от $20.00. Жми «ВЫШЕ», чтобы зафиксировать линию страйка.';
      }
      if (phase === 'mid_run') {
        return en
          ? 'Strike locked at $20.00 — finish above the dashed line when the timer ends…'
          : 'Страйк $20.00 зафиксирован — удерживаемся выше линии до конца таймера…';
      }
      return en
        ? 'Closed above $20.00 ($20.68)! Fixed +85% option payout credited.'
        : 'Закрылись выше $20.00 ($20.68)! Фиксированная выплата +85% начислена.';
    }

    // listing
    if (phase === 'wait_action_1') {
      return en
        ? 'Subscription phase (1.00x). Enter early before trading opens!'
        : 'Фаза подписки (1.00x). Зайди заранее до открытия торгов!';
    }
    if (phase === 'mid_run') {
      return en
        ? 'Trading live! Hype candle is pumping…'
        : 'Торги открыты! Свеча хайпа летит вверх…';
    }
    if (phase === 'wait_action_2') {
      return en
        ? 'Hype peak x2.75 (+175%)! Sell now before early whales dump!'
        : 'Пик хайпа x2.75 (+175%)! Продавай сейчас, пока киты не начали слив!';
    }
    if (phase === 'post_run') {
      return en
        ? 'Sold at x2.75! Watch the post-launch dump…'
        : 'Продано на x2.75! Смотри, как сливают опоздавших…';
    }
    return en
      ? 'Clean exit! Selling on hype (+175%) saved you from the dump to 0.88x.'
      : 'Идеальный выход! Ты забрал +175% до обвала на 0.88x.';
  }, [scenario, phase, entryIdx, en]);

  const optionSecondsLeft =
    scenario === 'options' && phase === 'mid_run'
      ? Math.max(1, Math.ceil(((cfg.endIdx - cursor) / Math.max(1, cfg.endIdx - cfg.pause1Idx)) * 30))
      : 0;

  return (
    <div className="rounded-xl bg-[#070a12] border border-slate-700/80 p-2.5 space-y-2">
      {/* Compact Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <TrendingUp className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          <span className="text-[11px] font-black text-white truncate">{cfg.pair}</span>
          <span className="text-[10px] font-semibold text-slate-400 truncate">
            {en ? cfg.enBadge : cfg.ruBadge}
          </span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0 font-mono-num">
          {scenario === 'options' && phase === 'mid_run' && (
            <span className="text-[10px] font-extrabold text-amber-300 tabular-nums">
              {optionSecondsLeft}s
            </span>
          )}
          <span
            className={`text-xs font-black tabular-nums ${
              isPaused ? 'text-amber-300' : isUpTrend ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            {formatVal(currentPrice)}
          </span>
          {pnlInfo && (
            <span
              className={`text-[10.5px] font-extrabold tabular-nums ${
                pnlInfo.usd >= 0 ? 'text-emerald-300' : 'text-rose-300'
              }`}
            >
              {pnlInfo.pct >= 0 ? '+' : ''}
              {pnlInfo.pct.toFixed(1)}%
            </span>
          )}
        </div>
      </div>

      {/* Local Animated Mini-Chart SVG */}
      <div className="relative rounded-lg bg-[#050811] border border-slate-800/90 overflow-hidden">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="w-full h-[116px] sm:h-[128px] block"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={`prac-grad-${scenario}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={strokeColor} stopOpacity="0.28" />
              <stop offset="100%" stopColor={strokeColor} stopOpacity="0.02" />
            </linearGradient>
          </defs>

          {/* Subtle horizontal grid */}
          {[0.25, 0.5, 0.75].map((ratio) => (
            <line
              key={ratio}
              x1={0}
              x2={W}
              y1={H * ratio}
              y2={H * ratio}
              stroke="rgba(148,163,184,0.1)"
              strokeDasharray="3 3"
            />
          ))}

          {/* Scenario-specific target/entry lines */}
          {scenario === 'limit' && phase !== 'wait_action_1' && (
            <g>
              <line
                x1={0}
                x2={W}
                y1={toY(92.0)}
                y2={toY(92.0)}
                stroke="#38bdf8"
                strokeWidth="1.2"
                strokeDasharray="4 3"
              />
              <text x={W - 4} y={toY(92.0) - 3} textAnchor="end" fill="#7dd3fc" fontSize="9" fontWeight="700">
                BUY $92.0
              </text>
            </g>
          )}

          {scenario === 'futures' && phase !== 'wait_action_1' && (
            <g>
              <line
                x1={0}
                x2={W}
                y1={toY(52.5)}
                y2={toY(52.5)}
                stroke="#34d399"
                strokeWidth="1.2"
                strokeDasharray="4 3"
              />
              <text x={W - 4} y={toY(52.5) - 3} textAnchor="end" fill="#6ee7b7" fontSize="9" fontWeight="700">
                TP +25%
              </text>
              <line
                x1={0}
                x2={W}
                y1={toY(48.0)}
                y2={toY(48.0)}
                stroke="#fbbf24"
                strokeWidth="1.1"
                strokeDasharray="4 3"
              />
              <text x={W - 4} y={toY(48.0) - 3} textAnchor="end" fill="#fcd34d" fontSize="9" fontWeight="700">
                SL -20%
              </text>
            </g>
          )}

          {activeEntryPrice !== null && (
            <g>
              <line
                x1={0}
                x2={W}
                y1={toY(activeEntryPrice)}
                y2={toY(activeEntryPrice)}
                stroke={scenario === 'options' ? '#fbbf24' : '#34d399'}
                strokeWidth="1.1"
                strokeDasharray="3 3"
              />
              <text
                x={6}
                y={Math.max(11, toY(activeEntryPrice) - 4)}
                fill={scenario === 'options' ? '#fde68a' : '#6ee7b7'}
                fontSize="9"
                fontWeight="700"
              >
                {scenario === 'options'
                  ? en
                    ? 'STRIKE'
                    : 'СТРАЙК'
                  : en
                    ? 'BUY'
                    : 'ВХОД'}{' '}
                {formatVal(activeEntryPrice)}
              </text>
            </g>
          )}

          {/* Price area & line */}
          <path d={areaPath} fill={`url(#prac-grad-${scenario})`} />
          <path
            d={linePath}
            fill="none"
            stroke={strokeColor}
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Entry point dot */}
          {entryIdx !== null && (
            <circle
              cx={toX(entryIdx)}
              cy={toY(cfg.prices[entryIdx])}
              r="4"
              fill="#10b981"
              stroke="#052e16"
              strokeWidth="1.5"
            />
          )}

          {/* Exit point dot */}
          {exitIdx !== null && (
            <circle
              cx={toX(exitIdx)}
              cy={toY(cfg.prices[exitIdx])}
              r="4.5"
              fill="#fbbf24"
              stroke="#451a03"
              strokeWidth="1.5"
            />
          )}

          {/* Live head dot */}
          <circle
            cx={toX(cursor)}
            cy={toY(currentPrice)}
            r={isPaused ? '5.5' : '4'}
            fill={strokeColor}
            stroke="#ffffff"
            strokeWidth="1.5"
          />
        </svg>

        {/* Subtle pause / live badge inside chart corner */}
        <div
          className={`absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded-md text-[9.5px] font-extrabold flex items-center gap-1 ${
            isPaused
              ? 'bg-amber-400 text-slate-950'
              : phase === 'done'
                ? 'bg-emerald-500 text-slate-950'
                : 'bg-slate-900/90 text-slate-200 border border-slate-700/80'
          }`}
        >
          {isPaused ? (
            <>
              <Pause className="w-2.5 h-2.5" />
              <span>{en ? 'PAUSED' : 'ПАУЗА'}</span>
            </>
          ) : phase === 'done' ? (
            <>
              <CheckCircle2 className="w-2.5 h-2.5" />
              <span>{en ? 'DONE' : 'ПРОЙДЕНО'}</span>
            </>
          ) : (
            <>
              <Play className="w-2.5 h-2.5" />
              <span>{en ? 'LIVE SIM' : 'ГРАФИК'}</span>
            </>
          )}
        </div>
      </div>

      {/* Coach Message */}
      <div
        className={`rounded-lg px-2.5 py-1.5 text-[11px] leading-snug font-semibold border ${
          isPaused
            ? 'bg-amber-500/12 border-amber-400/45 text-amber-100'
            : phase === 'done'
              ? 'bg-emerald-500/12 border-emerald-400/45 text-emerald-100'
              : 'bg-slate-900/90 border-slate-800 text-slate-200'
        }`}
      >
        {coachCopy}
      </div>

      {/* Interactive Controls */}
      {scenario === 'spot' && phase === 'wait_action_1' && (
        <div className="space-y-1.5">
          <div className="grid grid-cols-3 gap-1.5">
            {([25, 50, 100] as const).map((pct) => (
              <button
                key={pct}
                type="button"
                onClick={() => setSpotAllocPct(pct)}
                className={`min-h-[34px] rounded-lg text-[11px] font-extrabold font-mono-num border transition ${
                  spotAllocPct === pct
                    ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                    : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-slate-200'
                }`}
              >
                {pct === 100 ? 'ALL-IN' : `${pct}%`}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={handleAction1}
            className="w-full min-h-[42px] px-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black transition active:scale-[0.98]"
          >
            {en
              ? `Buy TON (${spotAllocPct}% · $${stakeUsd})`
              : `Купить TON (${spotAllocPct}% · $${stakeUsd})`}
          </button>
        </div>
      )}

      {scenario === 'spot' && phase === 'wait_action_2' && (
        <button
          type="button"
          onClick={handleAction2}
          className="w-full min-h-[42px] px-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black transition active:scale-[0.98]"
        >
          {en
            ? `Sell at Peak (+$${(pnlInfo?.usd ?? 0).toFixed(2)} · 0⚡)`
            : `Продать на пике (+$${(pnlInfo?.usd ?? 0).toFixed(2)} · 0⚡)`}
        </button>
      )}

      {scenario === 'limit' && phase === 'wait_action_1' && (
        <button
          type="button"
          onClick={handleAction1}
          className="w-full min-h-[42px] px-3 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-black transition active:scale-[0.98]"
        >
          {en ? 'Place Buy Limit @ $92.0 (-8%)' : 'Поставить лимитку BUY @ $92.0 (-8%)'}
        </button>
      )}

      {scenario === 'futures' && phase === 'wait_action_1' && (
        <button
          type="button"
          onClick={handleAction1}
          className="w-full min-h-[42px] px-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black transition active:scale-[0.98]"
        >
          {en ? 'Open LONG x5 (TP +25% / SL -20%)' : 'Открыть LONG x5 (TP +25% / SL -20%)'}
        </button>
      )}

      {scenario === 'options' && phase === 'wait_action_1' && (
        <button
          type="button"
          onClick={handleAction1}
          className="w-full min-h-[42px] px-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black transition active:scale-[0.98]"
        >
          {en ? '▲ HIGHER · Lock Strike $20.00' : '▲ ВЫШЕ · Зафиксировать $20.00'}
        </button>
      )}

      {scenario === 'listing' && phase === 'wait_action_1' && (
        <button
          type="button"
          onClick={handleAction1}
          className="w-full min-h-[42px] px-3 rounded-xl bg-indigo-500 hover:bg-indigo-400 text-white text-xs font-black transition active:scale-[0.98]"
        >
          {en ? 'Subscribe $50 @ 1.00x' : 'Подписаться $50 @ 1.00x'}
        </button>
      )}

      {scenario === 'listing' && phase === 'wait_action_2' && (
        <button
          type="button"
          onClick={handleAction2}
          className="w-full min-h-[42px] px-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black transition active:scale-[0.98]"
        >
          {en ? 'Sell on Hype Peak (2.75x · +175%)' : 'Продать на пике (2.75x · +175%)'}
        </button>
      )}

      {phase === 'done' && (
        <div className="flex items-center justify-between gap-2 pt-0.5">
          <div className="text-[11px] font-mono-num font-extrabold text-emerald-300">
            {en ? 'Demo profit:' : 'Учебный профит:'}{' '}
            +${Math.max(0, pnlInfo?.usd ?? 0).toFixed(2)} (
            +{(pnlInfo?.pct ?? 0).toFixed(1)}%)
          </div>
          <button
            type="button"
            onClick={handleRestart}
            className="min-h-[34px] px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-[11px] font-bold flex items-center gap-1 shrink-0 transition"
          >
            <RotateCcw className="w-3 h-3" />
            <span>{en ? 'Replay' : 'Ещё раз'}</span>
          </button>
        </div>
      )}
    </div>
  );
};
