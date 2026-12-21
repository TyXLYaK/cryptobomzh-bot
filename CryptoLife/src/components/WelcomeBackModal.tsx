import React from 'react';
import { BarChart3, Clock, Gift, TrendingDown, TrendingUp, X } from 'lucide-react';
import type { OfflineRecoveryReport } from '../core/save';
import type { Coin, CoinId } from '../types/game';
import { formatCompactDurationRuEn, formatUsd } from '../utils/gameEngine';
import { COMMON_I18N, tr } from '../utils/i18n';
import { CoinIcon } from './CoinIcon';
import { EnergyIcon, MentalIcon } from './HudIcons';

interface WelcomeBackModalProps {
  open: boolean;
  lang: 'ru' | 'en';
  report: OfflineRecoveryReport | null;
  coins?: Coin[];
  currentNetWorth: number;
  readyRewardsCount: number;
  streakReady: boolean;
  onOpenCoinChart?: (coinId: CoinId) => void;
  onClaimRewards: () => void;
  onContinue: () => void;
}

export const WelcomeBackModal: React.FC<WelcomeBackModalProps> = ({
  open,
  lang,
  report,
  coins = [],
  currentNetWorth,
  readyRewardsCount,
  streakReady,
  onOpenCoinChart,
  onClaimRewards,
  onContinue,
}) => {
  if (!open || !report) return null;
  const en = lang === 'en';
  const awayLabel = formatCompactDurationRuEn(report.offlineSec * 1000, en);
  const netWorthDelta =
    report.savedNetWorth > 0 ? currentNetWorth - report.savedNetWorth : 0;
  const showDelta = Math.abs(netWorthDelta) >= 1;
  const totalRewards = readyRewardsCount + (streakReady ? 1 : 0);

  // Offline market summary: compare saved coin prices against live prices
  const savedPrices = report.savedCoinPrices || {};
  let btcMovePct: number | null = null;
  let topMover: { id: CoinId; name: string; pct: number } | null = null;
  for (const c of coins) {
    const oldPx = Number(savedPrices[c.id] || 0);
    if (oldPx > 0 && c.price > 0) {
      const pct = ((c.price - oldPx) / oldPx) * 100;
      if (c.id === 'BTC') btcMovePct = pct;
      if (!topMover || Math.abs(pct) > Math.abs(topMover.pct)) {
        topMover = { id: c.id, name: c.name, pct };
      }
    }
  }
  const hasMarketSummary = Boolean(topMover && Math.abs(topMover.pct) >= 0.5);

  return (
    <div
      onClick={(e) => e.target === e.currentTarget && onContinue()}
      className="fixed inset-0 z-[122] bg-black/75 sm:backdrop-blur-sm flex items-end sm:items-center justify-center p-3 sm:p-4"
    >
      <div className="w-full max-w-sm rounded-3xl bg-[#0c101b] border border-emerald-400/35 shadow-2xl overflow-hidden">
        <div className="px-4 py-3.5 bg-[#070a12] border-b border-slate-800/90 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-emerald-500/15 border border-emerald-400/35 flex items-center justify-center shrink-0">
              <Clock className="w-4 h-4 text-emerald-300" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-extrabold text-white truncate">
                {tr(lang, 'Пока тебя не было', 'Welcome Back!')}
              </h3>
              <div className="text-[11px] text-slate-400 font-mono-num">
                {tr(lang, `Отсутствовал ${awayLabel}`, `Away for ${awayLabel}`)}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onContinue}
            aria-label={COMMON_I18N[lang].close}
            className="w-8 h-8 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-white flex items-center justify-center transition shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-xl bg-[#070a12] border border-slate-800/90 p-3">
              <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                <EnergyIcon className="w-3.5 h-3.5 shrink-0" />
                <span>{COMMON_I18N[lang].energy}</span>
              </div>
              <div className="mt-1 text-base font-extrabold font-mono-num text-emerald-300">
                {report.focusGain > 0 ? `+${report.focusGain}` : tr(lang, 'Полная', 'Full')}
              </div>
              <div className="text-[10px] text-slate-500 font-mono-num">
                {report.focusAfter}/{report.maxFocus}
              </div>
            </div>

            <div className="rounded-xl bg-[#070a12] border border-slate-800/90 p-3">
              <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                <MentalIcon className="w-3.5 h-3.5 shrink-0" />
                <span>{COMMON_I18N[lang].calmness}</span>
              </div>
              <div className="mt-1 text-base font-extrabold font-mono-num text-sky-300">
                {report.stressRelief > 0 ? `+${report.stressRelief}` : tr(lang, 'Полное', 'Full')}
              </div>
              <div className="text-[10px] text-slate-500 font-mono-num">
                {report.stressAfter}/{report.maxStress}
              </div>
            </div>
          </div>

          <div className="rounded-xl bg-[#070a12] border border-slate-800/90 px-3 py-2.5 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[11px] text-slate-400">
                {en ? 'Current net worth' : 'Текущий капитал'}
              </div>
              <div className="text-sm font-extrabold text-white font-mono-num">
                {formatUsd(currentNetWorth)}
              </div>
            </div>
            {showDelta && (
              <div
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-extrabold font-mono-num shrink-0 ${
                  netWorthDelta >= 0
                    ? 'bg-emerald-500/15 border border-emerald-400/35 text-emerald-300'
                    : 'bg-rose-500/15 border border-rose-400/35 text-rose-300'
                }`}
              >
                {netWorthDelta >= 0 ? (
                  <TrendingUp className="w-3.5 h-3.5" />
                ) : (
                  <TrendingDown className="w-3.5 h-3.5" />
                )}
                <span>
                  {netWorthDelta >= 0 ? '+' : ''}
                  {formatUsd(netWorthDelta)}
                </span>
              </div>
            )}
          </div>

          {hasMarketSummary && topMover && (
            <div className="rounded-xl bg-[#070a12] border border-indigo-500/30 px-3 py-2.5 flex items-center justify-between gap-2">
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-1.5 text-[11px] font-bold text-indigo-200">
                  <BarChart3 className="w-3.5 h-3.5 text-indigo-300 shrink-0" />
                  <span className="truncate">
                    {en ? 'Market moved while away' : 'Пока ты отдыхал, рынок двигался'}
                  </span>
                </div>
                <div className="flex items-center gap-2 flex-wrap text-[11px] font-mono-num">
                  {btcMovePct !== null && (
                    <span className="inline-flex items-center gap-1 text-slate-300">
                      <span>BTC</span>
                      <span
                        className={`font-extrabold ${
                          btcMovePct >= 0 ? 'text-emerald-300' : 'text-rose-400'
                        }`}
                      >
                        {btcMovePct >= 0 ? '+' : ''}
                        {btcMovePct.toFixed(1)}%
                      </span>
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1 text-slate-200">
                    <CoinIcon coinId={topMover.id} className="w-3.5 h-3.5 shrink-0" />
                    <span className="font-bold">{topMover.name}</span>
                    <span
                      className={`font-extrabold ${
                        topMover.pct >= 0 ? 'text-emerald-300' : 'text-rose-400'
                      }`}
                    >
                      {topMover.pct >= 0 ? '+' : ''}
                      {topMover.pct.toFixed(1)}%
                    </span>
                  </span>
                </div>
              </div>
              {onOpenCoinChart && (
                <button
                  type="button"
                  onClick={() => onOpenCoinChart(topMover.id)}
                  className="min-h-[34px] px-2.5 rounded-lg bg-indigo-500/20 hover:bg-indigo-500/35 border border-indigo-400/45 text-indigo-100 text-[11px] font-extrabold whitespace-nowrap shrink-0 transition active:scale-[0.97]"
                >
                  {en ? 'Open Chart' : 'График'}
                </button>
              )}
            </div>
          )}

          {totalRewards > 0 && (
            <div className="rounded-xl bg-amber-500/10 border border-amber-400/35 px-3 py-2.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Gift className="w-4 h-4 text-amber-300 shrink-0" />
                <div className="min-w-0">
                  <div className="text-xs font-extrabold text-amber-100 truncate">
                    {en ? 'Rewards ready to claim!' : 'Ждут готовые награды!'}
                  </div>
                  <div className="text-[11px] text-amber-200/80 truncate">
                    {streakReady
                      ? en
                        ? 'Daily login bonus + quests'
                        : 'Ежедневный бонус и задания'
                      : en
                        ? `${totalRewards} completed task${totalRewards > 1 ? 's' : ''}`
                        : `Готово к сбору: ${totalRewards}`}
                  </div>
                </div>
              </div>
            </div>
          )}

          <div className="flex items-center gap-2 pt-0.5">
            {totalRewards > 0 ? (
              <>
                <button
                  type="button"
                  onClick={onClaimRewards}
                  className="flex-1 min-h-[42px] rounded-xl bg-amber-400 hover:bg-amber-300 active:scale-[0.99] text-slate-950 font-extrabold text-xs flex items-center justify-center gap-1.5 transition"
                >
                  <Gift className="w-4 h-4" />
                  <span>{en ? 'Claim Rewards' : 'Забрать награды'}</span>
                </button>
                <button
                  type="button"
                  onClick={onContinue}
                  className="min-h-[42px] px-3.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-slate-200 font-bold text-xs transition"
                >
                  {en ? 'Later' : 'Позже'}
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={onContinue}
                className="w-full min-h-[42px] rounded-xl bg-emerald-500 hover:bg-emerald-400 active:scale-[0.99] text-slate-950 font-extrabold text-sm transition"
              >
                {en ? 'Back to Trading' : 'Вернуться в игру'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
