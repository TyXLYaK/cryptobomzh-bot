import React, { useState } from 'react';
import { Archive, ChevronDown, Newspaper, Search, Waves, Zap } from 'lucide-react';
import { I18N, NEWS_ITEMS } from '../../data/gameData';
import type { CoinId, GameState, Lang } from '../../types/game';
import { useClockMs, useNewsSecLeft } from '../../utils/clockStore';
import { formatMmSs, getWhaleWaveState } from '../../utils/gameEngine';
import type { SoundKind } from '../../utils/soundFx';

const NewsStatusBadge: React.FC<{ fallbackSecLeft: number; lang: Lang }> = React.memo(
  ({ fallbackSecLeft, lang }) => {
    const secLeft = useNewsSecLeft(fallbackSecLeft);
    return (
      <>
        <span
          className={`inline-flex items-center gap-0.5 text-[10px] font-bold shrink-0 whitespace-nowrap ${
            secLeft >= 29
              ? 'text-sky-300'
              : secLeft >= 6
                ? 'text-emerald-300'
                : 'text-slate-500'
          }`}
        >
          {secLeft >= 29 ? (
            lang === 'en' ? 'Signal' : 'Сигнал'
          ) : secLeft >= 6 ? (
            <>
              <Zap className="w-2.5 h-2.5 shrink-0" />
              <span>{lang === 'en' ? 'Wave' : 'Волна'}</span>
            </>
          ) : lang === 'en' ? (
            'Settling'
          ) : (
            'Отыграно'
          )}
        </span>
        <span className="text-[10px] font-mono-num text-slate-500 shrink-0 tabular-nums">
          {secLeft}s
        </span>
      </>
    );
  }
);

const WhaleCountdownBadge: React.FC<{ propNowMs?: number }> = React.memo(({ propNowMs }) => {
  const clockNowMs = useClockMs(1000, propNowMs === undefined);
  const whale = getWhaleWaveState(propNowMs ?? clockNowMs);
  return <span className="font-mono-num font-bold text-sky-300 tabular-nums">{formatMmSs(whale.secLeft)}</span>;
});

export interface MarketNewsBarProps {
  state: GameState;
  activeCoinId: CoinId;
  newsUnlocked: boolean;
  newsCost: number;
  whale: ReturnType<typeof getWhaleWaveState>;
  propNowMs?: number;
  onSelectCoin: (id: CoinId) => void;
  onAnalyzeNews: () => void;
  playSfx?: (kind: SoundKind) => void;
}

export const MarketNewsBar: React.FC<MarketNewsBarProps> = ({
  state,
  activeCoinId,
  newsUnlocked,
  newsCost,
  whale,
  propNowMs,
  onSelectCoin,
  onAnalyzeNews,
  playSfx,
}) => {
  const [isNewsExpanded, setIsNewsExpanded] = useState(false);
  const [showArchive, setShowArchive] = useState(false);

  if (!(state.stats.tradesCount > 0 || state.tutorialDone || whale.isActive)) {
    return null;
  }

  const t = I18N[state.lang];
  const en = state.lang === 'en';
  const currentNews = NEWS_ITEMS[state.newsIndex % NEWS_ITEMS.length] || NEWS_ITEMS[0];

  return (
    <div className="rounded-xl bg-[#0c101b] border border-slate-800/90 px-2.5 py-1.5 space-y-1">
      <div className="flex items-center justify-between gap-1.5">
        <button
          type="button"
          onClick={() => {
            playSfx?.('click');
            setIsNewsExpanded((v) => !v);
          }}
          className="flex items-center gap-1.5 min-w-0 flex-1 text-left"
        >
          <Newspaper className="w-3.5 h-3.5 text-amber-300 shrink-0" />
          <p className="text-[11px] sm:text-xs font-semibold text-slate-100 leading-tight truncate">
            {en ? currentNews.en : currentNews.ru}
          </p>
          <NewsStatusBadge fallbackSecLeft={state.newsSecLeft} lang={state.lang} />
          <ChevronDown
            className={`w-3 h-3 text-slate-400 shrink-0 transition-transform ${
              isNewsExpanded ? 'rotate-180' : ''
            }`}
          />
        </button>

        <button
          type="button"
          data-tour="market-analyze"
          onClick={() => {
            onAnalyzeNews();
            setIsNewsExpanded(true);
          }}
          title={t.analyzeBtn}
          className="h-6 px-2 rounded-md bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 text-[10px] font-bold text-amber-200 flex items-center gap-1 shrink-0 transition whitespace-nowrap"
        >
          <Search className="w-2.5 h-2.5" />
          {!newsUnlocked ? <span className="font-mono-num">${newsCost}</span> : <span>{t.analyzeBtn}</span>}
        </button>
      </div>

      {whale.isActive && (
        <div className="pt-1 border-t border-slate-800/70 flex items-center justify-between gap-2 text-[11px]">
          <div className="min-w-0">
            <div className="text-sky-200 font-semibold leading-snug truncate flex items-center gap-1">
              <Waves className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              <span className="truncate">
                {en
                  ? `Whales: ${whale.coinId} (+10% PnL)`
                  : `Киты: ${whale.coinId} (+10% PnL)`}
              </span>
            </div>
            <div className="text-[10px] text-amber-200/85 leading-tight truncate">
              {en
                ? '1.8x swings & stop-hunts | go light on leverage'
                : 'Волатильность ×1.8 и ложные шипы | осторожнее с плечами'}
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <WhaleCountdownBadge propNowMs={propNowMs} />
            {state.selectedCoin !== whale.coinId && (
              <button
                type="button"
                onClick={() => onSelectCoin(whale.coinId)}
                className="px-1.5 py-0.5 rounded-md bg-sky-500/25 hover:bg-sky-500/35 border border-sky-400/50 text-sky-100 text-[10px] font-bold transition whitespace-nowrap"
              >
                {whale.coinId} →
              </button>
            )}
          </div>
        </div>
      )}

      {(isNewsExpanded || newsUnlocked) && (
        <div className="space-y-1.5 pt-1 border-t border-slate-800/70">
          {isNewsExpanded && (
            <div className="flex items-start justify-between gap-2">
              <p className="text-xs text-slate-200 leading-snug flex-1">
                {en ? currentNews.en : currentNews.ru}
              </p>
              <button
                type="button"
                onClick={() => {
                  playSfx?.('click');
                  setShowArchive((v) => !v);
                }}
                className={`h-6 px-2 rounded-md border text-[10px] font-bold flex items-center gap-1 shrink-0 transition ${
                  showArchive
                    ? 'bg-slate-800 border-slate-600 text-white'
                    : 'bg-slate-900 hover:bg-slate-800 border-slate-700/80 text-slate-300'
                }`}
              >
                <Archive className="w-2.5 h-2.5" />
                <span>{t.historyBtn}</span>
              </button>
            </div>
          )}
          {newsUnlocked && (
            <div className="rounded-lg bg-amber-950/30 border border-amber-500/35 px-2.5 py-1.5 space-y-1.5">
              <div className="text-xs text-amber-100 leading-snug">
                {en ? currentNews.impactEn : currentNews.impactRu}
              </div>
              {(() => {
                const affected = Object.entries(currentNews.effects)
                  .filter(([, mult]) => typeof mult === 'number' && Math.abs(mult) > 0.001)
                  .sort((a, b) => Math.abs(Number(b[1])) - Math.abs(Number(a[1])));
                if (affected.length === 0) return null;
                return (
                  <div className="flex flex-wrap items-center gap-1">
                    {affected.map(([cid, mult]) => {
                      const positive = Number(mult) > 0;
                      const isCur = cid === activeCoinId;
                      return (
                        <button
                          key={cid}
                          type="button"
                          onClick={() => onSelectCoin(cid as CoinId)}
                          className={`h-6 px-2 rounded-md border text-[10px] font-bold font-mono-num inline-flex items-center gap-1 transition active:scale-95 ${
                            positive
                              ? isCur
                                ? 'bg-emerald-500/30 border-emerald-300 text-emerald-100'
                                : 'bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-400/45 text-emerald-200'
                              : isCur
                                ? 'bg-rose-500/30 border-rose-300 text-rose-100'
                                : 'bg-rose-500/15 hover:bg-rose-500/25 border-rose-400/45 text-rose-200'
                          }`}
                        >
                          <span>{cid}</span>
                          <span>{positive ? '↗' : '↘'}</span>
                        </button>
                      );
                    })}
                  </div>
                );
              })()}
            </div>
          )}
          {isNewsExpanded && showArchive && (
            <div className="rounded-lg bg-[#070a12] border border-slate-800 p-2 text-xs text-slate-300 space-y-1 max-h-28 overflow-y-auto custom-scroll">
              {state.newsHistory.length === 0 ? (
                <div className="text-slate-500">
                  {en ? 'Archive is empty yet.' : 'Архив пока пуст.'}
                </div>
              ) : (
                state.newsHistory.map((item, idx) => (
                  <div key={idx}>
                    <span className="text-slate-500 font-mono-num mr-1.5">[D{item.day}]</span>
                    {item.text}
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
