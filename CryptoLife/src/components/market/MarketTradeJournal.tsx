import React, { useState } from 'react';
import { BookOpen, ChevronRight, History, MessageSquare, Share2, Shield } from 'lucide-react';
import { I18N } from '../../data/gameData';
import type { TradeHistoryEntry } from '../../types/game';
import { formatCoinQty, formatUsd, formatUsdUnit } from '../../utils/gameEngine';
import type { SoundKind } from '../../utils/soundFx';
import { computeTraderStats } from '../../utils/traderStats';

interface MarketTradeJournalProps {
  lang: 'ru' | 'en';
  isRookieMarket: boolean;
  tradeHistory: TradeHistoryEntry[];
  hasClan: boolean;
  onOpenGuide: () => void;
  onShareTrade: (entry: TradeHistoryEntry, target: 'global' | 'clan' | 'external') => void;
  playSfx?: (kind: SoundKind) => void;
}

const MarketTradeJournalInner: React.FC<MarketTradeJournalProps> = ({
  lang,
  isRookieMarket,
  tradeHistory,
  hasClan,
  onOpenGuide,
  onShareTrade,
  playSfx,
}) => {
  const [showTradeHistory, setShowTradeHistory] = useState(false);
  const [historyCoinFilter, setHistoryCoinFilter] = useState<string>('ALL');
  const [historyKindFilter, setHistoryKindFilter] = useState<'all' | 'spot' | 'futures' | 'limit'>('all');

  const t = I18N[lang];
  const canShowHistory = !isRookieMarket || tradeHistory.length > 0;
  const historyCoins = Array.from(new Set(tradeHistory.map((e) => e.coinId)));
  const filteredHistory = tradeHistory.filter((entry) => {
    if (historyCoinFilter !== 'ALL' && entry.coinId !== historyCoinFilter) return false;
    if (historyKindFilter !== 'all' && entry.kind !== historyKindFilter) return false;
    return true;
  });
  const histStats = computeTraderStats(filteredHistory);
  const allJournalStats = computeTraderStats(tradeHistory);

  return (
    <div className="space-y-2.5">
      <div className={`grid ${canShowHistory ? 'grid-cols-2' : 'grid-cols-1'} gap-2`}>
        <button
          type="button"
          data-tour="market-guide-btn"
          onClick={() => {
            playSfx?.('nav');
            onOpenGuide();
          }}
          className="rounded-2xl bg-gradient-to-r from-[#0d1526] to-[#0f1a2d] hover:from-[#111c33] hover:to-[#101c2e] border border-sky-500/35 hover:border-sky-400/55 px-3 py-2.5 flex items-center justify-between gap-2 text-left transition active:scale-[0.99] shadow-sm min-w-0"
        >
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-7 h-7 rounded-xl bg-sky-500/15 border border-sky-400/40 text-sky-300 flex items-center justify-center shrink-0">
              <BookOpen className="w-3.5 h-3.5" />
            </span>
            <div className="min-w-0">
              <div className="text-[11px] sm:text-xs font-extrabold text-white leading-tight truncate">
                {lang === 'en' ? 'Market Guide' : 'Гайд по рынку'}
              </div>
              <div className="text-[10px] text-slate-400 leading-tight truncate">
                {lang === 'en' ? 'Charts & signals' : 'График и вход'}
              </div>
            </div>
          </div>
          <ChevronRight className="w-3.5 h-3.5 text-sky-300 shrink-0" />
        </button>

        {canShowHistory && (
          <button
            type="button"
            onClick={() => {
              playSfx?.('toggle');
              setShowTradeHistory((v) => !v);
            }}
            className={`rounded-2xl border px-3 py-2.5 flex items-center justify-between gap-2 text-left transition active:scale-[0.99] min-w-0 ${
              showTradeHistory
                ? 'bg-[#101829] border-sky-400/50 text-white'
                : 'bg-[#0c101b] border-slate-800/90 hover:border-slate-700 text-white'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-7 h-7 rounded-xl bg-slate-800/80 border border-slate-700/80 text-sky-300 flex items-center justify-center shrink-0">
                <History className="w-3.5 h-3.5" />
              </span>
              <div className="min-w-0">
                <div className="text-[11px] sm:text-xs font-extrabold text-white leading-tight truncate">
                  {t.tradeHistoryTitle}
                </div>
                <div className="text-[10px] font-mono-num text-slate-400 leading-tight truncate">
                  {tradeHistory.length}
                  {histStats.closedCount > 0 ? (
                    <span
                      className={`ml-1 font-bold ${
                        histStats.totalPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      | WR {histStats.winRatePct}%
                    </span>
                  ) : null}
                </div>
              </div>
            </div>
            <span className="text-xs text-slate-400 shrink-0">{showTradeHistory ? '▾' : '▸'}</span>
          </button>
        )}
      </div>

      {canShowHistory && showTradeHistory && (
        <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3.5 space-y-2.5">
          {tradeHistory.length > 0 && (
            <>
              {/* Compact Trader Summary Strip */}
              {histStats.closedCount > 0 && (
                <div className="space-y-1.5">
                  <div className="grid grid-cols-4 divide-x divide-slate-800/80 rounded-xl bg-[#070a12] border border-slate-800/80 py-2 text-center font-mono-num">
                    <div className="px-1">
                      <div className="text-[10px] text-slate-400">{lang === 'en' ? 'Winrate' : 'Винрейт'}</div>
                      <div className="text-xs font-extrabold text-emerald-300">{histStats.winRatePct}%</div>
                    </div>
                    <div className="px-1">
                      <div className="text-[10px] text-slate-400">{lang === 'en' ? 'Net PnL' : 'Итог'}</div>
                      <div
                        className={`text-xs font-extrabold ${
                          histStats.totalPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {histStats.totalPnl >= 0 ? '+' : ''}
                        {formatUsd(histStats.totalPnl, 0)}
                      </div>
                    </div>
                    <div className="px-1">
                      <div className="text-[10px] text-slate-400">{lang === 'en' ? 'Best' : 'Лучшая'}</div>
                      <div className="text-xs font-extrabold text-emerald-400">
                        {histStats.bestTrade && (histStats.bestTrade.pnlUsd ?? 0) >= 0 ? '+' : ''}
                        {formatUsd(histStats.bestTrade?.pnlUsd ?? 0, 0)}
                      </div>
                    </div>
                    <div className="px-1">
                      <div className="text-[10px] text-slate-400">{lang === 'en' ? 'Avg' : 'Средн.'}</div>
                      <div
                        className={`text-xs font-extrabold ${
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
                        <div className="pt-1 border-t border-slate-800/70 flex flex-wrap items-center justify-between gap-x-2.5 gap-y-0.5 text-[10px]">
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
                    </div>
                  )}
                </div>
              )}

              {/* Filter Controls: Kind + Coin */}
              <div className="space-y-1.5">
                <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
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
                      className={`min-h-[28px] px-2.5 rounded-lg text-[11px] font-bold shrink-0 transition whitespace-nowrap border ${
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
                  <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
                    <button
                      type="button"
                      onClick={() => setHistoryCoinFilter('ALL')}
                      className={`min-h-[26px] px-2 rounded-md text-[10px] font-mono-num font-bold shrink-0 transition border ${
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
                        className={`min-h-[26px] px-2 rounded-md text-[10px] font-mono-num font-bold shrink-0 transition border ${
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
              <div className="rounded-xl bg-[#070a12] border border-dashed border-slate-700/70 px-3 py-3 text-xs text-slate-400 text-center">
                {tradeHistory.length === 0
                  ? t.emptyHistory
                  : lang === 'en'
                    ? 'No trades match this filter'
                    : 'Нет сделок по этому фильтру'}
              </div>
            ) : (
              filteredHistory.slice(0, 20).map((entry) => {
                const hasPnl = typeof entry.pnlUsd === 'number';
                const isProfit = (entry.pnlUsd ?? 0) >= 0;
                return (
                  <div
                    key={entry.id}
                    className="rounded-xl bg-[#070a12] border border-slate-800/80 px-3 py-2 flex items-center justify-between gap-2 text-xs font-mono-num"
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
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => onShareTrade(entry, 'global')}
                            title={lang === 'en' ? 'Post to Global Chat' : 'Отправить в общий чат'}
                            className="w-7 h-7 rounded-lg border bg-sky-500/15 hover:bg-sky-500/25 border-sky-400/40 text-sky-200 flex items-center justify-center transition"
                          >
                            <MessageSquare className="w-3.5 h-3.5" />
                          </button>
                          {hasClan && (
                            <button
                              type="button"
                              onClick={() => onShareTrade(entry, 'clan')}
                              title={lang === 'en' ? 'Post to Clan Chat' : 'Отправить в чат клана'}
                              className="w-7 h-7 rounded-lg border bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-400/40 text-emerald-200 flex items-center justify-center transition"
                            >
                              <Shield className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onShareTrade(entry, 'external')}
                            title={t.shareBtn}
                            className={`w-7 h-7 rounded-lg border flex items-center justify-center transition ${
                              isProfit
                                ? 'bg-indigo-600/20 hover:bg-indigo-600/35 border-indigo-400/40 text-indigo-200'
                                : 'bg-rose-500/15 hover:bg-rose-500/25 border-rose-400/35 text-rose-200'
                            }`}
                          >
                            <Share2 className="w-3.5 h-3.5" />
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
    prev.hasClan === next.hasClan
  );
});
