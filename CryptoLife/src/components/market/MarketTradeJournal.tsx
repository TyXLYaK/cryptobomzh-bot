import React, { useState } from 'react';
import { History, MessageSquare, Share2, Shield } from 'lucide-react';
import { I18N } from '../../data/gameData';
import type { TradeHistoryEntry } from '../../types/game';
import { formatCoinQty, formatUsd, formatUsdUnit } from '../../utils/gameEngine';
import type { SoundKind } from '../../utils/soundFx';
import { computeTraderStats } from '../../utils/traderStats';
import { TradingPnlCalendar, type WeeklyPnlSummaryPayload } from './TradingPnlCalendar';

interface MarketTradeJournalProps {
  lang: 'ru' | 'en';
  isRookieMarket: boolean;
  tradeHistory: TradeHistoryEntry[];
  dailyPnlHistory?: Record<string, number>;
  hasClan: boolean;
  onShareTrade: (entry: TradeHistoryEntry, target: 'global' | 'clan' | 'external') => void;
  onShareWeek?: (summary: WeeklyPnlSummaryPayload) => void;
  playSfx?: (kind: SoundKind) => void;
}

const MarketTradeJournalInner: React.FC<MarketTradeJournalProps> = ({
  lang,
  isRookieMarket,
  tradeHistory,
  dailyPnlHistory,
  hasClan,
  onShareTrade,
  onShareWeek,
  playSfx,
}) => {
  const [showTradeHistory, setShowTradeHistory] = useState(false);
  const [historyCoinFilter, setHistoryCoinFilter] = useState<string>('ALL');
  const [historyKindFilter, setHistoryKindFilter] = useState<'all' | 'spot' | 'futures' | 'limit'>('all');

  const t = I18N[lang];
  const canShowHistory = !isRookieMarket || tradeHistory.length > 0;
  if (!canShowHistory) return null;

  const historyCoins = Array.from(new Set(tradeHistory.map((e) => e.coinId)));
  const filteredHistory = tradeHistory.filter((entry) => {
    if (historyCoinFilter !== 'ALL' && entry.coinId !== historyCoinFilter) return false;
    if (historyKindFilter !== 'all' && entry.kind !== historyKindFilter) return false;
    return true;
  });
  const histStats = computeTraderStats(filteredHistory);
  const allJournalStats = computeTraderStats(tradeHistory);

  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={() => {
          playSfx?.('toggle');
          setShowTradeHistory((v) => !v);
        }}
        className={`w-full rounded-xl border px-3 py-2 flex items-center justify-between gap-2 text-left transition active:scale-[0.99] min-w-0 ${
          showTradeHistory
            ? 'bg-[#101829] border-sky-400/50 text-white'
            : 'bg-[#0c101b] border-slate-800/90 hover:border-slate-700 text-white'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <History className="w-3.5 h-3.5 text-sky-300 shrink-0" />
          <span className="text-[11px] sm:text-xs font-extrabold text-white truncate">
            {t.tradeHistoryTitle}
          </span>
          <span className="text-[11px] font-mono-num text-slate-400 truncate">
            ({tradeHistory.length}
            {histStats.closedCount > 0 ? (
              <span
                className={`font-bold ${
                  histStats.totalPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {' '}| WR {histStats.winRatePct}%
              </span>
            ) : null}
            )
          </span>
        </div>
        <span className="text-xs text-slate-400 shrink-0">{showTradeHistory ? '▾' : '▸'}</span>
      </button>

      {showTradeHistory && (
        <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3.5 space-y-2.5">
          {tradeHistory.length > 0 && (
            <>
              {/* Compact Trader Summary Strip */}
              {histStats.closedCount > 0 && (
                <div className="space-y-1.5">
                  <div className="grid grid-cols-4 divide-x divide-slate-800/80 rounded-xl bg-[#070a12] border border-slate-800/80 py-2.5 text-center font-mono-num">
                    <div className="px-1">
                      <div className="text-[11px] text-slate-400">{lang === 'en' ? 'Winrate' : 'Винрейт'}</div>
                      <div className="text-xs sm:text-[13px] font-extrabold text-emerald-300 mt-0.5">{histStats.winRatePct}%</div>
                    </div>
                    <div className="px-1">
                      <div className="text-[11px] text-slate-400">{lang === 'en' ? 'Net PnL' : 'Итог'}</div>
                      <div
                        className={`text-xs sm:text-[13px] font-extrabold mt-0.5 ${
                          histStats.totalPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {histStats.totalPnl >= 0 ? '+' : ''}
                        {formatUsd(histStats.totalPnl, 0)}
                      </div>
                    </div>
                    <div className="px-1">
                      <div className="text-[11px] text-slate-400">{lang === 'en' ? 'Best' : 'Лучшая'}</div>
                      <div className="text-xs sm:text-[13px] font-extrabold text-emerald-400 mt-0.5">
                        {histStats.bestTrade && (histStats.bestTrade.pnlUsd ?? 0) >= 0 ? '+' : ''}
                        {formatUsd(histStats.bestTrade?.pnlUsd ?? 0, 0)}
                      </div>
                    </div>
                    <div className="px-1">
                      <div className="text-[11px] text-slate-400">{lang === 'en' ? 'Avg' : 'Средн.'}</div>
                      <div
                        className={`text-xs sm:text-[13px] font-extrabold mt-0.5 ${
                          histStats.avgPnl >= 0 ? 'text-sky-300' : 'text-rose-400'
                        }`}
                      >
                        {histStats.avgPnl >= 0 ? '+' : ''}
                        {formatUsd(histStats.avgPnl, 0)}
                      </div>
                    </div>
                  </div>

                  {(allJournalStats.spotStats.closedCount > 0 || allJournalStats.futuresStats.closedCount > 0) && (
                    <div className="rounded-xl bg-[#070a12] border border-slate-800/80 px-2.5 py-2 space-y-1.5 text-[11px] font-mono-num">
                      <div className="grid grid-cols-2 divide-x divide-slate-800/80 gap-2">
                        <div className="pr-2 flex items-center justify-between gap-1 min-w-0">
                          <span className="text-slate-400 truncate">
                            {lang === 'en' ? 'Spot' : 'Спот'} ({allJournalStats.spotStats.closedCount})
                          </span>
                          <span
                            className={`font-bold shrink-0 ${
                              allJournalStats.spotStats.totalPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
                            }`}
                          >
                            {allJournalStats.spotStats.closedCount > 0
                              ? `${allJournalStats.spotStats.winRatePct}% | ${
                                  allJournalStats.spotStats.totalPnl >= 0 ? '+' : ''
                                }${formatUsd(allJournalStats.spotStats.totalPnl, 0)}`
                              : '—'}
                          </span>
                        </div>
                        <div className="pl-2 flex items-center justify-between gap-1 min-w-0">
                          <span className="text-slate-400 truncate">
                            {lang === 'en' ? 'Futures' : 'Фьючи'} ({allJournalStats.futuresStats.closedCount})
                          </span>
                          <span
                            className={`font-bold shrink-0 ${
                              allJournalStats.futuresStats.totalPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
                            }`}
                          >
                            {allJournalStats.futuresStats.closedCount > 0
                              ? `${allJournalStats.futuresStats.winRatePct}% | ${
                                  allJournalStats.futuresStats.totalPnl >= 0 ? '+' : ''
                                }${formatUsd(allJournalStats.futuresStats.totalPnl, 0)}`
                              : '—'}
                          </span>
                        </div>
                      </div>

                      {(allJournalStats.bestCoin || allJournalStats.worstCoin || allJournalStats.profitFactor > 0) && (
                        <div className="pt-1.5 border-t border-slate-800/70 flex flex-wrap items-center justify-between gap-x-2.5 gap-y-0.5 text-[11px]">
                          <div className="flex items-center gap-2 min-w-0 truncate">
                            {allJournalStats.bestCoin && (
                              <span className="text-emerald-400 font-semibold truncate">
                                {lang === 'en' ? 'Top' : 'Топ'}: {allJournalStats.bestCoin.coinId}{' '}
                                {allJournalStats.bestCoin.totalPnl >= 0 ? '+' : ''}
                                {formatUsd(allJournalStats.bestCoin.totalPnl, 0)}
                              </span>
                            )}
                            {allJournalStats.worstCoin && (
                              <span className="text-rose-400 font-semibold truncate">
                                {lang === 'en' ? 'Worst' : 'Минус'}: {allJournalStats.worstCoin.coinId}{' '}
                                {allJournalStats.worstCoin.totalPnl >= 0 ? '+' : ''}
                                {formatUsd(allJournalStats.worstCoin.totalPnl, 0)}
                              </span>
                            )}
                          </div>
                          {allJournalStats.profitFactor > 0 && (
                            <span className="text-slate-400 shrink-0">
                              PF{' '}
                              <strong className="text-slate-200">
                                {allJournalStats.profitFactor >= 99 ? '∞' : allJournalStats.profitFactor.toFixed(2)}
                              </strong>
                            </span>
                          )}
                        </div>
                      )}
                      {allJournalStats.coinsBreakdown.length > 0 && (
                        <div className="pt-1.5 border-t border-slate-800/70 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                          {allJournalStats.coinsBreakdown.slice(0, 6).map((cb) => (
                            <button
                              key={cb.coinId}
                              type="button"
                              onClick={() =>
                                setHistoryCoinFilter((prev) => (prev === cb.coinId ? 'ALL' : cb.coinId))
                              }
                              className={`shrink-0 px-2 py-0.5 rounded-md border text-[10px] font-bold transition ${
                                historyCoinFilter === cb.coinId
                                  ? 'bg-sky-500/20 border-sky-400/50 text-sky-200'
                                  : cb.totalPnl >= 0
                                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                                    : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
                              }`}
                            >
                              {cb.coinId} {cb.winRatePct}% ({cb.trades})
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              <TradingPnlCalendar
                lang={lang}
                dailyPnlHistory={dailyPnlHistory}
                tradeHistory={tradeHistory}
                onShareWeek={onShareWeek}
              />

              {/* Filter Controls: Kind + Coin */}
              <div className="space-y-2">
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                  {(
                    [
                      { id: 'all', label: lang === 'en' ? 'All' : 'Все' },
                      { id: 'spot', label: lang === 'en' ? 'Spot' : 'Спот' },
                      { id: 'futures', label: lang === 'en' ? 'Futures' : 'Фьючерсы' },
                      { id: 'limit', label: lang === 'en' ? 'Limit' : 'Лимитки' },
                    ] as const
                  ).map((k) => (
                    <button
                      key={k.id}
                      type="button"
                      onClick={() => setHistoryKindFilter(k.id)}
                      className={`min-h-[36px] px-3 rounded-lg text-xs font-bold shrink-0 transition whitespace-nowrap border ${
                        historyKindFilter === k.id
                          ? 'bg-sky-500/20 border-sky-400/50 text-sky-200'
                          : 'bg-[#070a12] border-slate-800 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {k.label}
                    </button>
                  ))}
                </div>

                {historyCoins.length > 1 && (
                  <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                    <button
                      type="button"
                      onClick={() => setHistoryCoinFilter('ALL')}
                      className={`min-h-[34px] px-2.5 rounded-lg text-[11px] font-mono-num font-bold shrink-0 transition border ${
                        historyCoinFilter === 'ALL'
                          ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                          : 'bg-[#070a12] border-slate-800 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {lang === 'en' ? 'All coins' : 'Все монеты'}
                    </button>
                    {historyCoins.map((cid) => (
                      <button
                        key={cid}
                        type="button"
                        onClick={() => setHistoryCoinFilter(cid)}
                        className={`min-h-[34px] px-2.5 rounded-lg text-[11px] font-mono-num font-bold shrink-0 transition border ${
                          historyCoinFilter === cid
                            ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                            : 'bg-[#070a12] border-slate-800 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {cid}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}

          <div className="space-y-1.5 max-h-56 overflow-y-auto custom-scroll">
            {filteredHistory.length === 0 ? (
              <div className="rounded-xl bg-[#070a12] border border-dashed border-slate-700/75 px-3 py-4 flex flex-col items-center justify-center text-center gap-1.5">
                <div className="w-8 h-8 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-center text-sky-300/80">
                  <History className="w-4 h-4" />
                </div>
                <div className="text-xs font-bold text-slate-200">
                  {tradeHistory.length === 0
                    ? lang === 'en'
                      ? 'No trades recorded yet'
                      : 'Журнал сделок пока пуст'
                    : lang === 'en'
                      ? 'No trades match this filter'
                      : 'Нет сделок по выбранному фильтру'}
                </div>
                <div className="text-[11px] text-slate-400 max-w-[230px] leading-snug">
                  {tradeHistory.length === 0
                    ? t.emptyHistory
                    : lang === 'en'
                      ? 'Clear filters to view all recent orders.'
                      : 'Сбрось фильтр, чтобы увидеть всю историю.'}
                </div>
                {tradeHistory.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setHistoryCoinFilter('ALL');
                      setHistoryKindFilter('all');
                    }}
                    className="mt-1 min-h-[36px] px-3 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/40 text-sky-200 text-xs font-bold transition"
                  >
                    {lang === 'en' ? 'Reset filters' : 'Сбросить фильтр'}
                  </button>
                )}
              </div>
            ) : (
              filteredHistory.slice(0, 50).map((entry) => {
                const hasPnl = typeof entry.pnlUsd === 'number';
                const isProfit = (entry.pnlUsd ?? 0) >= 0;
                return (
                  <div
                    key={entry.id}
                    className="rounded-xl bg-[#070a12] border border-slate-800/80 px-3 py-2.5 flex items-center justify-between gap-2 text-xs font-mono-num"
                  >
                    <div className="min-w-0">
                      <div className="text-white font-bold truncate">
                        {entry.kind === 'futures'
                          ? `${entry.side.toUpperCase()} ${entry.coinId} x${entry.leverage ?? 1}`
                          : `${entry.kind === 'limit' ? 'LIMIT ' : ''}${entry.side.toUpperCase()} ${formatCoinQty(entry.qty, entry.coinId)} ${entry.coinId}`}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        D{entry.day}<span className="mx-1 text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>{entry.time} | @{formatUsdUnit(entry.price)}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {hasPnl ? (
                        <span className={`font-bold ${isProfit ? 'text-emerald-400' : 'text-rose-400'}`}>
                          {isProfit ? '+' : ''}
                          {formatUsd(entry.pnlUsd ?? 0)}
                        </span>
                      ) : (
                        <span className="text-slate-400">{formatUsd(entry.qty * entry.price)}</span>
                      )}
                      {hasPnl && (
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => onShareTrade(entry, 'global')}
                            aria-label={lang === 'en' ? 'Post to Global Chat' : 'Отправить в общий чат'}
                            title={lang === 'en' ? 'Post to Global Chat' : 'Отправить в общий чат'}
                            className="w-9 h-9 rounded-lg border bg-sky-500/15 hover:bg-sky-500/25 border-sky-400/40 text-sky-200 flex items-center justify-center transition active:scale-95"
                          >
                            <MessageSquare className="w-4 h-4" />
                          </button>
                          {hasClan && (
                            <button
                              type="button"
                              onClick={() => onShareTrade(entry, 'clan')}
                              aria-label={lang === 'en' ? 'Post to Clan Chat' : 'Отправить в чат клана'}
                              title={lang === 'en' ? 'Post to Clan Chat' : 'Отправить в чат клана'}
                              className="w-9 h-9 rounded-lg border bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-400/40 text-emerald-200 flex items-center justify-center transition active:scale-95"
                            >
                              <Shield className="w-4 h-4" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onShareTrade(entry, 'external')}
                            aria-label={t.shareBtn}
                            title={t.shareBtn}
                            className={`w-9 h-9 rounded-lg border flex items-center justify-center transition active:scale-95 ${
                              isProfit
                                ? 'bg-indigo-600/20 hover:bg-indigo-600/35 border-indigo-400/40 text-indigo-200'
                                : 'bg-rose-500/15 hover:bg-rose-500/25 border-rose-400/35 text-rose-200'
                            }`}
                          >
                            <Share2 className="w-4 h-4" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export const MarketTradeJournal = React.memo(MarketTradeJournalInner, (prev, next) => {
  return (
    prev.lang === next.lang &&
    prev.isRookieMarket === next.isRookieMarket &&
    prev.tradeHistory === next.tradeHistory &&
    prev.dailyPnlHistory === next.dailyPnlHistory &&
    prev.hasClan === next.hasClan
  );
});
