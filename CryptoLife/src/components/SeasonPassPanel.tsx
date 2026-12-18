import React, { memo, useCallback, useEffect, useMemo, useRef } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Crown,
  Gift,
  Lock,
  Sparkles,
  Trophy,
  Zap,
} from 'lucide-react';
import { SEASON_PASS_TIERS } from '../data/gameData';
import { hasSeasonPassPro } from '../core/donate';
import type { Coin, DonateBoostId, GameState, SeasonPassReward } from '../types/game';
import { getNetWorth, getSeasonClockState, getSeasonPoints } from '../utils/gameEngine';
import { useClockMs } from '../utils/clockStore';
import { CashHudIcon, EnergyIcon, MedalHudIcon, MentalIcon, StarHudIcon } from './HudIcons';

interface SeasonPassPanelProps {
  state: GameState;
  coins: Coin[];
  nowMs?: number;
  onClaimTier: (tier: number, track: 'free' | 'pro') => void;
  onClaimAll: () => void;
  onBuyPro: () => void;
  onOpenSeasonTab: () => void;
  busy?: boolean;
}

const TOTAL_TIERS = SEASON_PASS_TIERS.length;
const MAX_PASS_PTS = SEASON_PASS_TIERS[TOTAL_TIERS - 1]?.points || 15000;
const MAX_PASS_PTS_STR = MAX_PASS_PTS.toLocaleString('en-US');
const TOTAL_FREE_CASH = SEASON_PASS_TIERS.reduce((sum, tr) => sum + (tr.free.cash ?? 0), 0);
const TOTAL_PRO_CASH = SEASON_PASS_TIERS.reduce((sum, tr) => sum + (tr.pro.cash ?? 0), 0);
const TOTAL_FREE_CASH_STR = TOTAL_FREE_CASH.toLocaleString('en-US');
const TOTAL_PRO_CASH_STR = TOTAL_PRO_CASH.toLocaleString('en-US');
const TOTAL_FREE_BOOSTS = SEASON_PASS_TIERS.filter((tr) => Boolean(tr.free.boostId)).length;
const TOTAL_PRO_BOOSTS = SEASON_PASS_TIERS.filter((tr) => Boolean(tr.pro.boostId)).length;

interface PreformattedTier {
  tier: number;
  points: number;
  pointsStr: string;
  free: SeasonPassReward;
  freeCashStr: string | null;
  pro: SeasonPassReward;
  proCashStr: string | null;
}

const PREFORMATTED_TIERS: PreformattedTier[] = SEASON_PASS_TIERS.map((tr) => ({
  tier: tr.tier,
  points: tr.points,
  pointsStr: tr.points.toLocaleString('en-US'),
  free: tr.free,
  freeCashStr: typeof tr.free.cash === 'number' && tr.free.cash > 0 ? tr.free.cash.toLocaleString('en-US') : null,
  pro: tr.pro,
  proCashStr: typeof tr.pro.cash === 'number' && tr.pro.cash > 0 ? tr.pro.cash.toLocaleString('en-US') : null,
}));

function getBoostLabel(boostId: DonateBoostId, boostHours: number, isEn: boolean): string {
  switch (boostId) {
    case 'boost_vip_7d':
      return isEn ? `VIP ${Math.round(boostHours / 24)}d` : `VIP ${Math.round(boostHours / 24)}д`;
    case 'boost_trader_24h':
      return isEn ? `Trader ${boostHours}h` : `Трейдер ${boostHours}ч`;
    case 'boost_energy_24h':
      return isEn ? `Energy ${boostHours}h` : `Энергия ${boostHours}ч`;
    case 'boost_focus_24h':
      return isEn ? `Focus ${boostHours}h` : `Фокус ${boostHours}ч`;
    case 'boost_job_24h':
      return isEn ? `Hustle ${boostHours}h` : `Буст дел ${boostHours}ч`;
    default:
      return isEn ? `Boost ${boostHours}h` : `Буст ${boostHours}ч`;
  }
}

interface RewardChipsProps {
  reward: SeasonPassReward;
  cashStr: string | null;
  isProTrack: boolean;
  isEn: boolean;
  claimed: boolean;
}

const RewardDetails: React.FC<RewardChipsProps> = memo(({ reward, cashStr, isProTrack, isEn, claimed }) => {
  return (
    <div className={`space-y-1 text-[11px] leading-tight ${claimed ? 'opacity-70' : ''}`}>
      {cashStr !== null && (
        <div
          className={`font-mono-num font-extrabold flex items-center gap-1 ${
            isProTrack ? 'text-amber-200' : 'text-emerald-300'
          }`}
        >
          <CashHudIcon className="w-3.5 h-3.5 shrink-0" />
          <span>+${cashStr}</span>
        </div>
      )}
      {typeof reward.focus === 'number' && reward.focus > 0 && (
        <div className="font-mono-num font-bold text-amber-300 flex items-center gap-1">
          <EnergyIcon className="w-3.5 h-3.5 shrink-0" />
          <span>+{reward.focus}</span>
        </div>
      )}
      {typeof reward.stress === 'number' && reward.stress < 0 && (
        <div className="font-mono-num font-bold text-sky-300 flex items-center gap-1">
          <MentalIcon className="w-3.5 h-3.5 shrink-0" />
          <span>+{Math.abs(reward.stress)}</span>
        </div>
      )}
      {reward.boostId && reward.boostHours && (
        <div
          className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[10px] font-bold font-mono-num ${
            isProTrack
              ? 'bg-amber-400/15 border-amber-400/40 text-amber-200'
              : 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200'
          }`}
        >
          <Zap className="w-2.5 h-2.5 shrink-0" />
          <span>{getBoostLabel(reward.boostId, reward.boostHours, isEn)}</span>
        </div>
      )}
      {typeof reward.liquidationShields === 'number' && reward.liquidationShields > 0 && (
        <div className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[10px] font-bold font-mono-num bg-cyan-500/15 border-cyan-400/40 text-cyan-200">
          <span>🛡️</span>
          <span>+{reward.liquidationShields} {isEn ? 'Shield' : 'Щит'}</span>
        </div>
      )}
    </div>
  );
});

interface TierMatrixProps {
  reachedCount: number;
  unlockedMask: number;
  nextTargetTierNum: number;
  claimedFreeKey: string;
  claimedProKey: string;
  passProActive: boolean;
  isEn: boolean;
  busy: boolean;
  scrollerRef: React.RefObject<HTMLDivElement | null>;
  tierRefs: React.MutableRefObject<Record<number, HTMLDivElement | null>>;
  onClaimTier: (tier: number, track: 'free' | 'pro') => void;
  onBuyPro: () => void;
}

const SeasonPassTierMatrix: React.FC<TierMatrixProps> = memo(
  ({
    reachedCount,
    unlockedMask,
    nextTargetTierNum,
    claimedFreeKey,
    claimedProKey,
    passProActive,
    isEn,
    busy,
    scrollerRef,
    tierRefs,
    onClaimTier,
    onBuyPro,
  }) => {
    const claimedFreeSet = useMemo(() => {
      const set = new Set<number>();
      if (!claimedFreeKey) return set;
      for (const part of claimedFreeKey.split(',')) {
        const n = Number(part);
        if (Number.isFinite(n) && n > 0) set.add(n);
      }
      return set;
    }, [claimedFreeKey]);

    const claimedProSet = useMemo(() => {
      const set = new Set<number>();
      if (!claimedProKey) return set;
      for (const part of claimedProKey.split(',')) {
        const n = Number(part);
        if (Number.isFinite(n) && n > 0) set.add(n);
      }
      return set;
    }, [claimedProKey]);

    return (
      <div
        ref={scrollerRef}
        className="overflow-x-auto pb-2 overscroll-x-contain"
        style={{ WebkitOverflowScrolling: 'touch' }}
      >
        <div className="min-w-max flex flex-col gap-2">
          {/* Row 0: Tier Milestones Header */}
          <div className="flex items-stretch gap-2">
            <div className="sticky left-0 z-20 transform-gpu w-[100px] sm:w-[108px] shrink-0 rounded-xl bg-[#0a0e18] border border-slate-800 px-2.5 py-2 flex flex-col justify-center">
              <div className="text-[10px] uppercase tracking-wider font-extrabold text-slate-400">
                {isEn ? 'Tiers' : 'Уровни'}
              </div>
              <div className="text-xs font-mono-num font-black text-white">
                {reachedCount}/{TOTAL_TIERS}
              </div>
            </div>

            {PREFORMATTED_TIERS.map((tr) => {
              const unlocked = (unlockedMask & (1 << (tr.tier - 1))) !== 0;
              const isNext = nextTargetTierNum === tr.tier;
              return (
                <div
                  key={`hdr-${tr.tier}`}
                  ref={(el) => {
                    tierRefs.current[tr.tier] = el;
                  }}
                  className={`w-[138px] sm:w-[148px] shrink-0 rounded-xl border px-2.5 py-2 flex items-center justify-between gap-1.5 ${
                    unlocked
                      ? 'bg-emerald-950/35 border-emerald-500/45'
                      : isNext
                        ? 'bg-amber-950/25 border-amber-400/50'
                        : 'bg-[#070a12] border-slate-800/85'
                  }`}
                >
                  <div>
                    <div className="text-xs font-black font-mono-num text-white">
                      {isEn ? `Tier ${tr.tier}` : `Ур. ${tr.tier}`}
                    </div>
                    <div
                      className={`text-[10px] font-mono-num font-bold ${
                        unlocked ? 'text-emerald-300' : isNext ? 'text-amber-300' : 'text-slate-400'
                      }`}
                    >
                      {tr.pointsStr} pts
                    </div>
                  </div>
                  <span
                    className={`w-6 h-6 rounded-full border flex items-center justify-center text-[11px] font-black shrink-0 ${
                      unlocked
                        ? 'bg-emerald-500/20 border-emerald-400/55 text-emerald-300'
                        : isNext
                          ? 'bg-amber-500/20 border-amber-400/55 text-amber-200'
                          : 'bg-slate-900 border-slate-700 text-slate-500'
                    }`}
                  >
                    {unlocked ? <Check className="w-3.5 h-3.5" /> : tr.tier}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Row 1: Standard Track (Стандартный) */}
          <div className="flex items-stretch gap-2">
            <div className="sticky left-0 z-20 transform-gpu w-[100px] sm:w-[108px] shrink-0 rounded-xl bg-[#0c261f] border border-emerald-400/75 shadow-[inset_0_1px_0_rgba(110,231,183,0.35)] px-2 py-2.5 flex items-center justify-center text-center">
              <span className="text-[11px] font-black tracking-wide text-emerald-100 leading-tight whitespace-nowrap">
                {isEn ? 'Standard' : 'Стандартный'}
              </span>
            </div>

            {PREFORMATTED_TIERS.map((tr) => {
              const unlocked = (unlockedMask & (1 << (tr.tier - 1))) !== 0;
              const done = claimedFreeSet.has(tr.tier);
              const canClaim = unlocked && !done;

              return (
                <div
                  key={`free-${tr.tier}`}
                  className={`w-[138px] sm:w-[148px] shrink-0 rounded-xl border p-2.5 flex flex-col justify-between gap-2 min-h-[108px] ${
                    done
                      ? 'bg-[#091213] border-emerald-500/30'
                      : canClaim
                        ? 'bg-emerald-950/35 border-emerald-400/65 shadow-sm shadow-emerald-500/15'
                        : 'bg-[#070a12] border-slate-800/85'
                  }`}
                >
                  <RewardDetails
                    reward={tr.free}
                    cashStr={tr.freeCashStr}
                    isProTrack={false}
                    isEn={isEn}
                    claimed={done}
                  />

                  {done ? (
                    <div className="h-7 rounded-lg bg-emerald-500/12 border border-emerald-500/30 text-emerald-300 text-[10px] font-bold flex items-center justify-center gap-1">
                      <Check className="w-3 h-3 shrink-0" />
                      <span>{isEn ? 'Claimed' : 'Получено'}</span>
                    </div>
                  ) : canClaim ? (
                    <button
                      type="button"
                      onClick={() => onClaimTier(tr.tier, 'free')}
                      className="h-7 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-[11px] font-black transition active:scale-95"
                    >
                      {isEn ? 'Claim' : 'Забрать'}
                    </button>
                  ) : (
                    <div className="h-7 rounded-lg bg-slate-900/90 border border-slate-800 text-slate-500 text-[10px] font-mono-num font-bold flex items-center justify-center gap-1">
                      <Lock className="w-3 h-3 shrink-0" />
                      <span>{tr.pointsStr}</span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Row 2: PRO Track */}
          <div className="flex items-stretch gap-2">
            <div className="sticky left-0 z-20 transform-gpu w-[100px] sm:w-[108px] shrink-0 rounded-xl bg-[#291d07] border border-amber-300/80 shadow-[inset_0_1px_0_rgba(253,224,71,0.4)] px-2 py-2.5 flex items-center justify-center text-center">
              <span className="text-xs font-black tracking-wide text-amber-100 flex items-center gap-1 leading-tight whitespace-nowrap">
                <span>PRO</span>
                <StarHudIcon className="w-3.5 h-3.5 shrink-0" />
              </span>
            </div>

            {PREFORMATTED_TIERS.map((tr) => {
              const unlocked = (unlockedMask & (1 << (tr.tier - 1))) !== 0;
              const done = claimedProSet.has(tr.tier);
              const canClaim = unlocked && passProActive && !done;
              const needPro = unlocked && !passProActive && !done;

              return (
                <div
                  key={`pro-${tr.tier}`}
                  className={`w-[138px] sm:w-[148px] shrink-0 rounded-xl border p-2.5 flex flex-col justify-between gap-2 min-h-[108px] ${
                    done
                      ? 'bg-[#141008] border-amber-500/30'
                      : canClaim
                        ? 'bg-amber-950/35 border-amber-400/70 shadow-sm shadow-amber-500/15'
                        : needPro
                          ? 'bg-[#120e07] border-amber-500/40'
                          : 'bg-[#090807] border-amber-900/35'
                  }`}
                >
                  <RewardDetails
                    reward={tr.pro}
                    cashStr={tr.proCashStr}
                    isProTrack={true}
                    isEn={isEn}
                    claimed={done}
                  />

                  {done ? (
                    <div className="h-7 rounded-lg bg-amber-400/12 border border-amber-400/30 text-amber-300 text-[10px] font-bold flex items-center justify-center gap-1">
                      <Check className="w-3 h-3 shrink-0" />
                      <span>{isEn ? 'Claimed' : 'Получено'}</span>
                    </div>
                  ) : canClaim ? (
                    <button
                      type="button"
                      onClick={() => onClaimTier(tr.tier, 'pro')}
                      className="h-7 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-[11px] font-black transition active:scale-95"
                    >
                      {isEn ? 'Claim' : 'Забрать'}
                    </button>
                  ) : needPro ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={onBuyPro}
                      className="h-7 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/50 text-amber-200 text-[10px] font-black flex items-center justify-center gap-1 transition active:scale-95 disabled:opacity-60"
                    >
                      <Lock className="w-3 h-3 shrink-0" />
                      <span>{isEn ? 'Unlock PRO' : 'Нужен PRO'}</span>
                    </button>
                  ) : (
                    <div className="h-7 rounded-lg bg-slate-900/90 border border-slate-800 text-slate-500 text-[10px] font-mono-num font-bold flex items-center justify-center gap-1">
                      <Lock className="w-3 h-3 shrink-0 text-amber-500/50" />
                      <span>{tr.pointsStr}</span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  }
);

const SeasonPassPanelInner: React.FC<SeasonPassPanelProps> = ({
  state,
  coins,
  nowMs: propNowMs,
  onClaimTier,
  onClaimAll,
  onBuyPro,
  onOpenSeasonTab,
  busy = false,
}) => {
  const clockNowMs = useClockMs(60_000, propNowMs === undefined);
  const nowMs = propNowMs ?? clockNowMs;
  const isEn = state.lang === 'en';
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const tierRefs = useRef<Record<number, HTMLDivElement | null>>({});
  const initialScrolledRef = useRef(false);
  const callbacksRef = useRef({ onClaimTier, onBuyPro });
  callbacksRef.current = { onClaimTier, onBuyPro };

  const stableOnClaimTier = useCallback((tier: number, track: 'free' | 'pro') => {
    callbacksRef.current.onClaimTier(tier, track);
  }, []);
  const stableOnBuyPro = useCallback(() => {
    callbacksRef.current.onBuyPro();
  }, []);

  const nw = getNetWorth(state, coins);
  const seasonPoints = getSeasonPoints(state, nw);
  const clockBucketMs = Math.floor(nowMs / 60_000) * 60_000;
  const seasonClock = useMemo(() => getSeasonClockState(clockBucketMs), [clockBucketMs]);
  const passProActive = hasSeasonPassPro(state);

  const claimedFree = state.seasonPassClaimedFree ?? [];
  const claimedPro = state.seasonPassClaimedPro ?? [];
  const claimedFreeKey = claimedFree.join(',');
  const claimedProKey = claimedPro.join(',');

  const { reachedCount, unlockedMask } = useMemo(() => {
    let count = 0;
    let mask = 0;
    for (const tr of SEASON_PASS_TIERS) {
      if (seasonPoints >= tr.points) {
        count += 1;
        mask |= 1 << (tr.tier - 1);
      }
    }
    return { reachedCount: count, unlockedMask: mask };
  }, [seasonPoints]);

  const claimableCount = useMemo(
    () =>
      SEASON_PASS_TIERS.reduce((acc, tr) => {
        if ((unlockedMask & (1 << (tr.tier - 1))) === 0) return acc;
        let add = 0;
        if (!claimedFree.includes(tr.tier)) add += 1;
        if (passProActive && !claimedPro.includes(tr.tier)) add += 1;
        return acc + add;
      }, 0),
    [unlockedMask, claimedFree, claimedPro, passProActive]
  );

  const nextTargetTier = useMemo(
    () => SEASON_PASS_TIERS.find((tr) => seasonPoints < tr.points) ?? null,
    [seasonPoints]
  );
  const nextTargetTierNum = nextTargetTier?.tier ?? 0;

  const focusTier = useMemo(() => {
    const firstClaimable = SEASON_PASS_TIERS.find(
      (tr) =>
        (unlockedMask & (1 << (tr.tier - 1))) !== 0 &&
        (!claimedFree.includes(tr.tier) || (passProActive && !claimedPro.includes(tr.tier)))
    );
    if (firstClaimable) return firstClaimable.tier;
    if (nextTargetTier) return nextTargetTier.tier;
    return TOTAL_TIERS;
  }, [unlockedMask, claimedFree, claimedPro, passProActive, nextTargetTier]);

  const prevTierPoints = useMemo(() => {
    if (!nextTargetTier) return MAX_PASS_PTS;
    const idx = SEASON_PASS_TIERS.findIndex((tr) => tr.tier === nextTargetTier.tier);
    return idx > 0 ? SEASON_PASS_TIERS[idx - 1].points : 0;
  }, [nextTargetTier]);

  const tierProgressPct = useMemo(() => {
    if (!nextTargetTier) return 100;
    const span = Math.max(1, nextTargetTier.points - prevTierPoints);
    const gained = Math.max(0, seasonPoints - prevTierPoints);
    return Math.min(100, Math.max(0, Math.round((gained / span) * 100)));
  }, [nextTargetTier, prevTierPoints, seasonPoints]);

  const scrollToTier = useCallback((tier: number, behavior: ScrollBehavior = 'smooth') => {
    const container = scrollerRef.current;
    const node = tierRefs.current[tier];
    if (!container || !node) return;
    const stickyOffset = 108;
    const left = Math.max(0, node.offsetLeft - stickyOffset - 12);
    container.scrollTo({ left, behavior });
  }, []);

  useEffect(() => {
    if (initialScrolledRef.current) return;
    initialScrolledRef.current = true;
    if (focusTier <= 1) return;
    const timer = window.setTimeout(() => {
      scrollToTier(focusTier, 'auto');
    }, 60);
    return () => window.clearTimeout(timer);
  }, [focusTier, scrollToTier]);

  const scrollByStep = (dir: -1 | 1) => {
    const container = scrollerRef.current;
    if (!container) return;
    container.scrollBy({ left: dir * 290, behavior: 'smooth' });
  };

  return (
    <div className="space-y-3.5 pb-2">
      {/* 1. Hero Header Card */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#121629] via-[#0c101b] to-[#17120a] border border-amber-500/40 p-4 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2">
              <MedalHudIcon className="w-5 h-5 shrink-0" />
              <h2 className="text-base sm:text-lg font-extrabold text-white tracking-tight">
                {isEn
                  ? `Season Pass #${seasonClock.seasonNumber}`
                  : `Сезонный пропуск #${seasonClock.seasonNumber}`}
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-slate-300 font-mono-num">
              <span className="inline-flex items-center gap-1 text-amber-300 font-bold">
                <Clock className="w-3.5 h-3.5 shrink-0" />
                {isEn
                  ? `${seasonClock.daysLeft}d ${seasonClock.hoursLeft}h left`
                  : `Осталось ${seasonClock.daysLeft}д ${seasonClock.hoursLeft}ч`}
              </span>
              <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
              <span className="text-slate-300 font-semibold">
                {isEn ? `Tier ${reachedCount}/${TOTAL_TIERS}` : `Ур. ${reachedCount}/${TOTAL_TIERS}`}
              </span>
              <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
              <span className="text-emerald-300 font-bold">
                {seasonPoints.toLocaleString('en-US')} pts
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {claimableCount > 0 && (
              <button
                type="button"
                onClick={onClaimAll}
                className="h-9 px-3.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black flex items-center gap-1.5 transition active:scale-95 whitespace-nowrap"
              >
                <Gift className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {isEn ? `Claim All (${claimableCount})` : `Забрать всё (${claimableCount})`}
                </span>
              </button>
            )}

            {passProActive ? (
              <div className="h-9 px-3.5 rounded-xl bg-amber-400/15 border border-amber-400/50 text-amber-200 text-xs font-black flex items-center gap-1.5 whitespace-nowrap">
                <Crown className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                <span>{isEn ? 'PRO Active ✓' : 'PRO Активен ✓'}</span>
              </div>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={onBuyPro}
                className="h-9 px-3.5 rounded-xl bg-gradient-to-r from-amber-400 via-yellow-300 to-amber-400 hover:brightness-105 text-slate-950 text-xs font-black flex items-center gap-1.5 shadow-lg shadow-amber-500/20 transition active:scale-95 disabled:opacity-60 whitespace-nowrap"
              >
                <Crown className="w-3.5 h-3.5 shrink-0" />
                {busy ? (
                  <span>...</span>
                ) : (
                  <span className="inline-flex items-center gap-1">
                    <span>{isEn ? 'Unlock PRO | 300' : 'Открыть PRO | 300'}</span>
                    <StarHudIcon className="w-3.5 h-3.5 shrink-0" />
                  </span>
                )}
              </button>
            )}
          </div>
        </div>

        {/* Season Progress Bar & Clean Track Summary */}
        <div className="space-y-2.5">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-[11px] font-mono-num">
              <span className="text-slate-300 font-semibold">
                {nextTargetTier
                  ? isEn
                    ? `To Tier ${nextTargetTier.tier}: ${(
                        nextTargetTier.points - seasonPoints
                      ).toLocaleString('en-US')} pts left`
                    : `До ур. ${nextTargetTier.tier}: осталось ${(
                        nextTargetTier.points - seasonPoints
                      ).toLocaleString('en-US')} pts`
                  : isEn
                    ? 'All 30 Season Pass tiers unlocked!'
                    : 'Все 30 уровней пропуска открыты!'}
              </span>
              <span className="font-bold text-amber-300">{tierProgressPct}%</span>
            </div>
            <div className="h-2.5 rounded-full bg-slate-900/90 border border-slate-800 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-emerald-400 via-amber-400 to-yellow-300 transition-all duration-300"
                style={{ width: `${tierProgressPct}%` }}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-xl bg-emerald-950/25 border border-emerald-500/35 px-2.5 py-1.5 flex flex-col justify-between gap-0.5">
              <div className="flex items-center justify-between gap-1">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-300 truncate">
                  {isEn ? 'Standard' : 'Стандартный'}
                </span>
              </div>
              <div className="flex items-baseline justify-between gap-1.5 whitespace-nowrap">
                <span className="text-xs sm:text-[13px] font-mono-num font-black text-white">
                  ${TOTAL_FREE_CASH_STR}
                </span>
                <span className="text-[10px] font-bold text-emerald-200/85 font-mono-num">
                  {isEn ? `+${TOTAL_FREE_BOOSTS} boosts` : `+${TOTAL_FREE_BOOSTS} буста`}
                </span>
              </div>
            </div>

            <div className="rounded-xl bg-amber-950/30 border border-amber-400/45 px-2.5 py-1.5 flex flex-col justify-between gap-0.5">
              <div className="flex items-center justify-between gap-1">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-amber-300 inline-flex items-center gap-1 whitespace-nowrap">
                  <span>PRO</span>
                  <StarHudIcon className="w-3 h-3 shrink-0" />
                </span>
                <span className="text-[10px] font-black text-amber-200/90 whitespace-nowrap">
                  +VIP
                </span>
              </div>
              <div className="flex items-baseline justify-between gap-1.5 whitespace-nowrap">
                <span className="text-xs sm:text-[13px] font-mono-num font-black text-amber-100">
                  +${TOTAL_PRO_CASH_STR}
                </span>
                <span className="text-[10px] font-bold text-amber-200/85 font-mono-num">
                  {isEn ? `+${TOTAL_PRO_BOOSTS} boosts` : `+${TOTAL_PRO_BOOSTS} бустов`}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 2. Dual-Track Horizontal Scroller (Standard + PRO) */}
      <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3 space-y-2.5">
        {/* Track Controls */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <Sparkles className="w-4 h-4 text-amber-300 shrink-0" />
            <span className="text-xs sm:text-sm font-extrabold text-white whitespace-nowrap">
              {isEn ? '30 Tiers' : '30 уровней'}
              <span className="hidden sm:inline text-slate-400 font-semibold">
                {isEn ? ' | Standard & PRO' : ' | Стандарт и PRO'}
              </span>
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => scrollToTier(focusTier)}
              className="h-8 px-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-[11px] font-bold text-slate-200 transition whitespace-nowrap"
            >
              {isEn ? `Tier ${focusTier}` : `К ур. ${focusTier}`}
            </button>
            <button
              type="button"
              onClick={() => scrollByStep(-1)}
              aria-label={isEn ? 'Scroll left' : 'Листать влево'}
              className="w-8 h-8 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-slate-200 flex items-center justify-center transition active:scale-95"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => scrollByStep(1)}
              aria-label={isEn ? 'Scroll right' : 'Листать вправо'}
              className="w-8 h-8 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-slate-200 flex items-center justify-center transition active:scale-95"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable 2-Row Matrix */}
        <SeasonPassTierMatrix
          reachedCount={reachedCount}
          unlockedMask={unlockedMask}
          nextTargetTierNum={nextTargetTierNum}
          claimedFreeKey={claimedFreeKey}
          claimedProKey={claimedProKey}
          passProActive={passProActive}
          isEn={isEn}
          busy={busy}
          scrollerRef={scrollerRef}
          tierRefs={tierRefs}
          onClaimTier={stableOnClaimTier}
          onBuyPro={stableOnBuyPro}
        />
      </div>

      {/* 3. Season Info & Link to Leagues/Rankings */}
      <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-1.5 flex-1 min-w-[200px] text-[11px] text-slate-300">
          <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#070a12] border border-slate-800">
            💰 {isEn ? 'Capital > $100' : 'Капитал > $100'}
          </span>
          <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#070a12] border border-slate-800">
            🎯 {isEn ? 'Quests & Clan' : 'Квесты и клан'}
          </span>
          <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-500/10 border border-amber-400/30 text-amber-200">
            📦 {isEn ? 'VIP/⚡/🧠 → Boost Vault' : 'VIP/⚡/🧠 → Склад (⚡/🧠 сверху)'}
          </span>
        </div>
        <button
          type="button"
          onClick={onOpenSeasonTab}
          className="h-9 px-3.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-xs font-bold text-slate-200 flex items-center gap-1.5 transition shrink-0"
        >
          <Trophy className="w-3.5 h-3.5 text-amber-300 shrink-0" />
          <span>{isEn ? 'Leagues & Top →' : 'Лиги и Топ →'}</span>
        </button>
      </div>

      {/* Thumb-zone sticky Claim All bar on mobile when rewards are ready */}
      {claimableCount > 0 && (
        <div className="lg:hidden sticky bottom-[calc(64px+env(safe-area-inset-bottom))] z-20 pt-1">
          <button
            type="button"
            onClick={onClaimAll}
            className="w-full min-h-[46px] px-4 rounded-2xl bg-gradient-to-r from-emerald-500 via-emerald-400 to-teal-400 hover:brightness-105 text-slate-950 text-xs sm:text-sm font-black flex items-center justify-center gap-2 shadow-[0_8px_24px_rgba(16,185,129,0.4)] transition active:scale-[0.98]"
          >
            <Gift className="w-4 h-4 shrink-0" />
            <span>
              {isEn
                ? `Claim All Ready Rewards (${claimableCount})`
                : `Забрать все награды (${claimableCount})`}
            </span>
          </button>
        </div>
      )}
    </div>
  );
};

export const SeasonPassPanel = React.memo(SeasonPassPanelInner, (prev, next) => (
  prev.busy === next.busy &&
  prev.coins === next.coins &&
  prev.nowMs === next.nowMs &&
  prev.state.lang === next.state.lang &&
  prev.state.day === next.state.day &&
  prev.state.balance === next.state.balance &&
  prev.state.debt === next.state.debt &&
  prev.state.holdings === next.state.holdings &&
  prev.state.futuresPos === next.state.futuresPos &&
  prev.state.seasonPassClaimedFree === next.state.seasonPassClaimedFree &&
  prev.state.seasonPassClaimedPro === next.state.seasonPassClaimedPro &&
  prev.state.activeSeasonNumber === next.state.activeSeasonNumber &&
  prev.state.seasonStartNetWorth === next.state.seasonStartNetWorth &&
  prev.state.seasonBonusPoints === next.state.seasonBonusPoints &&
  prev.state.seasonP2pProfit === next.state.seasonP2pProfit &&
  prev.state.seasonPeakPoints === next.state.seasonPeakPoints &&
  prev.state.seasonMedals === next.state.seasonMedals &&
  prev.state.donate === next.state.donate &&
  prev.state.stats === next.state.stats &&
  prev.state.referral === next.state.referral
));
