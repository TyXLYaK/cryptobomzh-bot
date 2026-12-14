import React, { useState } from 'react';
import { ArrowRight, Compass, Home } from 'lucide-react';
import { HOUSING } from '../data/gameData';
import { getStageArt } from '../data/stageArt';
import type { Coin, GameState } from '../types/game';
import { formatUsd, getCareerProgress, getNetWorth } from '../utils/gameEngine';

interface LifeStageCardProps {
  state: GameState;
  coins: Coin[];
  onQuickFirstBuy: () => void;
  onSkipTutorial: () => void;
  onOpenHousingShop: () => void;
  onOpenRoadmap: () => void;
}

export const LifeStageCard: React.FC<LifeStageCardProps> = ({
  state,
  coins,
  onQuickFirstBuy,
  onSkipTutorial,
  onOpenHousingShop,
  onOpenRoadmap,
}) => {
  const [imgFailed, setImgFailed] = useState(false);
  const en = state.lang === 'en';

  const currentIdx = Math.max(
    0,
    HOUSING.findIndex((h) => h.id === state.housingId)
  );
  const currentHome = HOUSING[currentIdx] || HOUSING[0];
  const nextHome = currentIdx < HOUSING.length - 1 ? HOUSING[currentIdx + 1] : null;
  const art = getStageArt(currentHome.id);

  const netWorth = getNetWorth(state, coins);
  const career = getCareerProgress(netWorth);
  const homeLabel = en ? currentHome.enName : currentHome.ruName;
  const careerLabel = en ? career.current.enTitle : career.current.ruTitle;
  const nextHomeLabel = nextHome ? (en ? nextHome.enName : nextHome.ruName) : null;

  const isRookieHero = !state.tutorialDone && state.stats.tradesCount === 0 && state.balance >= 5;
  const quickBuyUsd = Math.max(1, Math.round(state.balance * 0.25));
  const canMoveToNextHome = Boolean(nextHome && state.balance >= nextHome.price);
  const stagePct = nextHome
    ? Math.min(100, Math.max(4, Math.round((netWorth / nextHome.price) * 100)))
    : 100;

  if (isRookieHero) {
    return (
      <section
        aria-label={homeLabel}
        className="relative rounded-2xl overflow-hidden border border-slate-800/90 bg-[#0c101b] min-h-[168px] sm:min-h-[182px] flex flex-col justify-between screen-enter"
      >
        {/* Background stage art with resilient CSS fallback */}
        <div className={`absolute inset-0 bg-gradient-to-br ${art.fallbackBg}`} aria-hidden="true" />
        {!imgFailed && (
          <img
            key={art.src}
            src={art.src}
            alt={homeLabel}
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="absolute inset-0 w-full h-full object-cover object-right select-none"
          />
        )}
        <div
          className="absolute inset-0 bg-gradient-to-r from-[#070910] via-[#070910]/85 to-[#070910]/30"
          aria-hidden="true"
        />
        <div
          className="absolute inset-0 bg-gradient-to-t from-[#070910]/90 via-transparent to-transparent"
          aria-hidden="true"
        />

        <div className="relative z-10 p-3.5 sm:p-4 space-y-2.5 max-w-[310px] sm:max-w-md">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-300 tracking-wide">
            <span>{en ? `Day ${state.day}` : `День ${state.day}`}</span>
            <span aria-hidden="true" className="text-slate-500">·</span>
            <span className={art.accentText}>{homeLabel}</span>
          </div>

          <div className="space-y-1">
            <h1 className="text-lg sm:text-xl font-extrabold text-white tracking-tight leading-tight text-balance">
              {en ? art.enHookTitle : art.ruHookTitle}
            </h1>
            <p className="text-xs text-slate-300 leading-relaxed max-w-[34ch]">
              {en
                ? 'First spot trade with zero liquidation risk — climb toward a dorm ($500).'
                : 'Первая сделка без риска ликвидации — курс на общагу ($500).'}
            </p>
          </div>

          <div className="flex items-center gap-2 pt-0.5 flex-wrap">
            <button
              type="button"
              onClick={onQuickFirstBuy}
              className="min-h-[44px] px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-xs sm:text-[13px] inline-flex items-center justify-center gap-1.5 transition active:scale-[0.98] shadow-lg shadow-emerald-950/50 whitespace-nowrap shrink-0"
            >
              <span>
                {en
                  ? `Buy ${state.selectedCoin} ($${quickBuyUsd})`
                  : `Купить ${state.selectedCoin} за $${quickBuyUsd}`}
              </span>
              <ArrowRight className="w-3.5 h-3.5 shrink-0" />
            </button>
            <button
              type="button"
              onClick={onSkipTutorial}
              className="min-h-[44px] px-3 rounded-xl text-xs font-semibold text-slate-300 hover:text-white transition whitespace-nowrap shrink-0"
            >
              {en ? 'Skip guide' : 'Пропустить'}
            </button>
          </div>
        </div>

        {nextHome && (
          <div className="relative z-10 px-3.5 sm:px-4 pb-2.5 pt-1 space-y-1">
            <div className="flex items-center justify-between text-[10px] font-mono-num text-slate-300/90">
              <span>{en ? `Next goal: ${nextHomeLabel}` : `Ближайшая цель: ${nextHomeLabel}`}</span>
              <span className="font-bold text-emerald-300 tabular-nums">
                {formatUsd(netWorth, 0)} / {formatUsd(nextHome.price, 0)}
              </span>
            </div>
            <div className="h-1 rounded-full bg-slate-800/90 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-amber-400 to-emerald-400 transition-all duration-300"
                style={{ width: `${stagePct}%` }}
              />
            </div>
          </div>
        )}
      </section>
    );
  }

  // Compact atmospheric stage bar once player is rolling
  return (
    <section
      aria-label={homeLabel}
      className="relative rounded-2xl overflow-hidden border border-slate-800/90 bg-[#0c101b]"
    >
      <div className={`absolute inset-0 bg-gradient-to-r ${art.fallbackBg}`} aria-hidden="true" />
      {!imgFailed && (
        <img
          key={art.src}
          src={art.src}
          alt={homeLabel}
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="absolute inset-0 w-full h-full object-cover object-center opacity-60 select-none"
        />
      )}
      <div
        className="absolute inset-0 bg-gradient-to-r from-[#070910]/95 via-[#070910]/82 to-[#070910]/55"
        aria-hidden="true"
      />

      <div className="relative z-10 px-3 py-2.5 sm:px-3.5 flex items-center justify-between gap-2.5">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-300 truncate">
            <span className={`font-bold truncate ${art.accentText}`}>{homeLabel}</span>
            <span aria-hidden="true" className="text-slate-500">·</span>
            <span className="truncate text-slate-300">{careerLabel}</span>
          </div>
          {nextHome ? (
            <div className="space-y-1 max-w-[260px]">
              <div className="flex items-center justify-between gap-2 text-[10px] font-mono-num text-slate-300">
                <span className="truncate">
                  {en ? `To ${nextHomeLabel}` : `До «${nextHomeLabel}»`}
                </span>
                <span className="font-bold text-emerald-300 shrink-0 tabular-nums">
                  {formatUsd(netWorth, 0)}/{formatUsd(nextHome.price, 0)}
                </span>
              </div>
              <div className="h-1 rounded-full bg-slate-800/90 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-amber-400 to-emerald-400 transition-all duration-300"
                  style={{ width: `${stagePct}%` }}
                />
              </div>
            </div>
          ) : (
            <div className="text-[11px] font-mono-num text-amber-200 font-semibold">
              {en ? 'Peak estate unlocked · Net Worth ' : 'Топ-жильё открыто · Капитал '}
              <span className="text-emerald-300 font-bold">{formatUsd(netWorth, 0)}</span>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={canMoveToNextHome ? onOpenHousingShop : onOpenRoadmap}
          className={`min-h-[40px] px-3 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 shrink-0 transition active:scale-[0.97] whitespace-nowrap ${
            canMoveToNextHome
              ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 shadow-md shadow-emerald-950/50'
              : 'bg-[#070a12]/80 hover:bg-slate-800/90 border border-slate-700/80 text-slate-200'
          }`}
        >
          {canMoveToNextHome ? (
            <>
              <Home className="w-3.5 h-3.5 shrink-0" />
              <span>{en ? 'Upgrade home' : 'Переехать'}</span>
            </>
          ) : (
            <>
              <Compass className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
              <span>{en ? 'Roadmap' : 'Путь'}</span>
            </>
          )}
        </button>
      </div>
    </section>
  );
};
