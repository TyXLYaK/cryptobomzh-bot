import React, { useEffect, useState } from 'react';
import { Search, X } from 'lucide-react';
import type { CoinMarketStats } from '../../core/marketFeed';
import { I18N } from '../../data/gameData';
import type { Coin, CoinId, Lang } from '../../types/game';
import { formatCoinQty, formatUsd, formatUsdUnit } from '../../utils/gameEngine';
import { buildClientCoinStats, computeRangePositionPct } from '../../utils/technicalIndicators';
import { useClockMs } from '../../utils/clockStore';
import { CoinIcon } from '../CoinIcon';
import { SwipeSheet } from '../SwipeSheet';

interface CoinPickerSheetProps {
  open: boolean;
  lang: Lang;
  coins: Coin[];
  selectedCoin: CoinId;
  holdings: Record<CoinId, number>;
  marketStats?: Record<string, CoinMarketStats>;
  whale: { isActive: boolean; coinId: CoinId };
  nowMs?: number;
  onSelectCoin: (coinId: CoinId) => void;
  onClose: () => void;
}

const CoinSparkline: React.FC<{
  coinId: string;
  history: number[];
  positiveHint: boolean;
}> = React.memo(({ coinId, history, positiveHint }) => {
  const pts = history.length >= 2 ? history.slice(-20) : [];
  if (pts.length < 2) return null;
  let min = pts[0];
  let max = pts[0];
  for (let i = 1; i < pts.length; i++) {
    if (pts[i] < min) min = pts[i];
    if (pts[i] > max) max = pts[i];
  }
  const span = Math.max(max - min, Math.abs(max) * 0.0005, 1e-9);
  const w = 54;
  const h = 22;
  const padY = 2.5;
  const coords = pts.map((val, idx) => {
    const x = Number(((idx / (pts.length - 1)) * (w - 4) + 2).toFixed(1));
    const y = Number((padY + (1 - (val - min) / span) * (h - padY * 2)).toFixed(1));
    return { x, y };
  });
  const lineStr = coords.map((p) => `${p.x},${p.y}`).join(' ');
  const first = coords[0];
  const last = coords[coords.length - 1];
  const areaPath = `M ${first.x} ${h} L ${coords.map((p) => `${p.x} ${p.y}`).join(' L ')} L ${last.x} ${h} Z`;
  const isUp = pts[pts.length - 1] > pts[0] ? true : pts[pts.length - 1] < pts[0] ? false : positiveHint;
  const stroke = isUp ? '#34d399' : '#fb7185';
  const gradId = `sp-${coinId}`;

  return (
    <svg
      width={w}
      height={h}
      viewBox={`0 0 ${w} ${h}`}
      className="shrink-0 overflow-visible"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={stroke} stopOpacity="0.28" />
          <stop offset="100%" stopColor={stroke} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={areaPath} fill={`url(#${gradId})`} />
      <polyline
        fill="none"
        stroke={stroke}
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={lineStr}
      />
      <circle cx={last.x} cy={last.y} r="2" fill={stroke} />
    </svg>
  );
});

export const CoinPickerSheet: React.FC<CoinPickerSheetProps> = ({
  open,
  lang,
  coins,
  selectedCoin,
  holdings,
  marketStats,
  whale,
  nowMs: propNowMs,
  onSelectCoin,
  onClose,
}) => {
  const clockNowMs = useClockMs(15_000, open && propNowMs === undefined);
  const nowMs = propNowMs ?? clockNowMs;
  const [coinSearch, setCoinSearch] = useState('');
  const [coinFilter, setCoinFilter] = useState<'all' | 'held' | 'gainers' | 'losers'>('all');

  useEffect(() => {
    if (open) {
      setCoinSearch('');
    }
  }, [open]);

  if (!open) return null;

  const t = I18N[lang];
  const en = lang === 'en';

  const enriched = coins.map((c) => {
    const st = marketStats?.[c.id] ?? buildClientCoinStats(c.id, c.vol, c.price, nowMs);
    const change1hPct = st.change1hPct;
    const change24hPct = st.change24hPct;
    const rangePct = computeRangePositionPct(
      c.price,
      Math.min(st.low24h, c.price),
      Math.max(st.high24h, c.price)
    );
    return { coin: c, change1hPct, change24hPct, rangePct };
  });

  const filtered = enriched
    .filter(({ coin: c, change1hPct }) => {
      if (coinFilter === 'held' && Number(holdings[c.id] || 0) <= 0) return false;
      if (coinFilter === 'gainers' && change1hPct <= 0) return false;
      if (coinFilter === 'losers' && change1hPct >= 0) return false;
      const q = coinSearch.trim().toLowerCase();
      if (!q) return true;
      return c.name.toLowerCase().includes(q) || c.full.toLowerCase().includes(q);
    })
    .sort((a, b) => {
      if (coinFilter === 'gainers') return b.change1hPct - a.change1hPct;
      if (coinFilter === 'losers') return a.change1hPct - b.change1hPct;
      return 0;
    });

  return (
    <div
      onClick={(e) => e.target === e.currentTarget && onClose()}
      className="fixed inset-0 z-50 bg-black/75 sm:backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <SwipeSheet
        onClose={onClose}
        className="w-full sm:max-w-md max-h-[82vh] rounded-t-3xl sm:rounded-2xl bg-[#0c101b] border border-slate-700/90 flex flex-col overflow-hidden shadow-2xl"
      >
        <div className="px-4 py-3 bg-[#070a12] border-b border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="font-bold text-sm text-white">{t.selectCoinTitle}</span>
            <span className="text-xs font-mono-num text-slate-400">({coins.length})</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3 border-b border-slate-800/80 space-y-2 bg-[#0c101b]">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={coinSearch}
              onChange={(e) => setCoinSearch(e.target.value)}
              placeholder={t.coinSearchPh}
              className="w-full h-9 rounded-xl bg-[#070a12] border border-slate-700 pl-8 pr-3 text-xs text-white focus:outline-none focus:border-emerald-400"
            />
          </div>
          <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-[#070a12] border border-slate-800/80">
            <button
              type="button"
              onClick={() => setCoinFilter('all')}
              className={`h-8 rounded-lg text-[11px] font-bold transition whitespace-nowrap ${
                coinFilter === 'all'
                  ? 'bg-emerald-500/20 border border-emerald-400/45 text-emerald-200'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {en ? 'All' : 'Все'}
            </button>
            <button
              type="button"
              onClick={() => setCoinFilter('held')}
              className={`h-8 rounded-lg text-[11px] font-bold transition whitespace-nowrap ${
                coinFilter === 'held'
                  ? 'bg-sky-500/20 border border-sky-400/45 text-sky-200'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {en ? 'Held' : 'Портф.'} ({coins.filter((c) => Number(holdings[c.id] || 0) > 0).length})
            </button>
            <button
              type="button"
              onClick={() => setCoinFilter('gainers')}
              className={`h-8 rounded-lg text-[11px] font-bold transition whitespace-nowrap ${
                coinFilter === 'gainers'
                  ? 'bg-emerald-500/20 border border-emerald-400/45 text-emerald-200'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {en ? 'Up ▲' : 'Рост ▲'}
            </button>
            <button
              type="button"
              onClick={() => setCoinFilter('losers')}
              className={`h-8 rounded-lg text-[11px] font-bold transition whitespace-nowrap ${
                coinFilter === 'losers'
                  ? 'bg-rose-500/20 border border-rose-400/45 text-rose-200'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {en ? 'Down ▼' : 'Пад. ▼'}
            </button>
          </div>
        </div>

        <div className="p-2.5 space-y-1.5 overflow-y-auto custom-scroll">
          {filtered.length === 0 ? (
            <div className="py-6 text-center text-xs text-slate-500">
              {en ? 'No coins match this filter.' : 'Нет монет по выбранному фильтру.'}
            </div>
          ) : (
            filtered.map(({ coin: c, change1hPct, change24hPct, rangePct }) => {
              const active = c.id === selectedCoin;
              const isWhale = whale.isActive && whale.coinId === c.id;
              const qty = Number(holdings[c.id] || 0);
              const isBottomZone = rangePct !== null && rangePct <= 20;
              const isTopZone = rangePct !== null && rangePct >= 80;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    onSelectCoin(c.id);
                    onClose();
                  }}
                  className={`w-full min-h-[54px] px-3 py-2 rounded-xl border flex items-center justify-between gap-2 text-left transition ${
                    active
                      ? 'bg-emerald-500/15 border-emerald-400/60'
                      : isWhale
                        ? 'bg-sky-950/30 border-sky-400/45 hover:border-sky-300/70'
                        : 'bg-[#070a12] border-slate-800/80 hover:border-slate-600'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-8 h-8 rounded-lg bg-slate-900 border border-slate-700/80 flex items-center justify-center shrink-0">
                      <CoinIcon coinId={c.id} className="w-6 h-6" />
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-xs font-extrabold text-white">{c.name}</span>
                        <span className="text-[11px] text-slate-400 truncate">{c.full}</span>
                        {isWhale && <span className="text-xs shrink-0">🐋</span>}
                        {isBottomZone && (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-400/40 text-[11px] font-bold text-emerald-300 whitespace-nowrap">
                            {en ? '24h Low' : 'Дно 24ч'}
                          </span>
                        )}
                        {isTopZone && (
                          <span className="px-1.5 py-0.5 rounded bg-rose-500/15 border border-rose-400/40 text-[11px] font-bold text-rose-300 whitespace-nowrap">
                            {en ? '24h High' : 'Пик 24ч'}
                          </span>
                        )}
                      </div>
                      {qty > 0 && (
                        <div className="text-[11px] text-sky-300 font-mono-num">
                          {formatCoinQty(qty, c.id)} {c.name}<span className="mx-1 text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>{formatUsd(qty * c.price)}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <div className="hidden min-[350px]:flex items-center">
                      <CoinSparkline
                        coinId={c.id}
                        history={c.history}
                        positiveHint={change1hPct >= 0}
                      />
                    </div>
                    <div className="text-right font-mono-num shrink-0 min-w-[78px]">
                      <div className="text-xs font-bold text-white">{formatUsdUnit(c.price)}</div>
                      <div className="flex items-center justify-end gap-1.5 text-[11px]">
                        <span
                          className={`font-bold ${
                            change1hPct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          {en ? '1h' : '1ч'} {change1hPct >= 0 ? '+' : ''}
                          {change1hPct.toFixed(1)}%
                        </span>
                        <span
                          className={
                            change24hPct >= 0 ? 'text-emerald-400/75' : 'text-rose-400/75'
                          }
                        >
                          {en ? '24h' : '24ч'} {change24hPct >= 0 ? '+' : ''}
                          {change24hPct.toFixed(1)}%
                        </span>
                      </div>
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </SwipeSheet>
    </div>
  );
};
