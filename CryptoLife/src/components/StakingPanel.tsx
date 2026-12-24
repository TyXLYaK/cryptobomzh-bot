import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownToLine,
  BookOpen,
  ChevronDown,
  Clock,
  Flame,
  History,
  Lock,
  RefreshCw,
  ShieldCheck,
  TrendingUp,
  Unlock,
} from 'lucide-react';
import {
  aprPctToDailyPct,
  formatStakingDuration,
  getCoinRiskTier,
  getEffectiveStakingAprPct,
  getPoolDynamicDeltaPct,
  getStakingAccrual,
  getStakingMaxSlots,
  getStakingMaxTotalUsd,
  getStakingStreakBonusPct,
  STAKING_LIMITS,
  STAKING_TERM_MAP,
  STAKING_TERMS,
} from '../core/staking';
import type { Coin, CoinId, GameState, StakingPosition, StakingTermId } from '../types/game';
import {
  formatCoinQty,
  formatUsd,
  formatUsdUnit,
  getActionFocusCost,
  hasClan,
} from '../utils/gameEngine';
import { CoinIcon } from './CoinIcon';
import { EnergyIcon } from './HudIcons';
import { FeatureGuideModal } from './market/FeatureGuideModal';
import type { SoundKind } from '../utils/soundFx';

function formatYieldUsd(value: number): string {
  const n = Number(value || 0);
  if (n <= 0) return '$0.00';
  if (n >= 0.1) return formatUsd(n, 2);
  if (n >= 0.01) return `$${n.toFixed(3)}`;
  if (n >= 0.0001) return `$${n.toFixed(4)}`;
  return '<$0.0001';
}

function formatYieldCoinQty(qty: number, coinId: CoinId): string {
  const n = Number(qty || 0);
  if (n <= 0) return '0';
  if (coinId === 'PEPE' || coinId === 'SHIB' || n >= 100) {
    return n.toLocaleString('en-US', { maximumFractionDigits: n >= 1000 ? 0 : 1 });
  }
  if (n >= 10) return n.toFixed(2);
  if (n >= 1) return n.toFixed(3);
  if (n >= 0.01) return n.toFixed(4);
  if (n >= 0.0001) return n.toFixed(6);
  return n.toFixed(8).replace(/0+$/, '').replace(/\.$/, '') || '0';
}

interface StakingPanelProps {
  state: GameState;
  coins: Coin[];
  playSfx?: (kind: SoundKind) => void;
  onOpenStake: (coinId: CoinId, termId: StakingTermId, qty: number) => void;
  onClaimReward: (positionId: string) => void;
  onCompound: (positionId: string) => void;
  onUnstake: (positionId: string, confirmEarly?: boolean) => void;
  onGoToExchange?: () => void;
}

const StakingPanelInner: React.FC<StakingPanelProps> = ({
  state,
  coins,
  playSfx,
  onOpenStake,
  onClaimReward,
  onCompound,
  onUnstake,
  onGoToExchange,
}) => {
  const en = state.lang === 'en';
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [selectedCoinId, setSelectedCoinId] = useState<CoinId>(() => {
    const firstHeld = coins.find((c) => Number(state.holdings[c.id] || 0) * c.price >= STAKING_LIMITS.minStakeUsd);
    return firstHeld?.id ?? state.selectedCoin ?? 'BTC';
  });
  const [selectedTermId, setSelectedTermId] = useState<StakingTermId>('lock_24h');
  const [amountPct, setAmountPct] = useState<number>(50);
  const [customQty, setCustomQty] = useState<string>('');
  const [confirmEarlyId, setConfirmEarlyId] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState<boolean>(false);
  const [guideOpen, setGuideOpen] = useState<boolean>(false);

  const positions = Array.isArray(state.stakingPositions) ? state.stakingPositions : [];
  const hasActivePositions = positions.length > 0;
  useEffect(() => {
    const intervalMs = hasActivePositions ? 1000 : 15_000;
    const id = window.setInterval(() => setNowMs(Date.now()), intervalMs);
    return () => window.clearInterval(id);
  }, [hasActivePositions]);

  const history = Array.isArray(state.stakingHistory) ? state.stakingHistory : [];
  const maxSlots = getStakingMaxSlots(state.housingId);
  const maxTotalUsd = getStakingMaxTotalUsd(state.housingId);
  const streakDays = Math.max(0, Math.min(STAKING_LIMITS.maxStreakBonusDays, Math.floor(Number(state.stakingStreak) || 0)));
  const streakBonusPct = getStakingStreakBonusPct(streakDays);
  const playerHasClan = hasClan(state);
  const focusCost = getActionFocusCost(state, STAKING_LIMITS.openFocusCost);

  const coinMap = useMemo(() => new Map(coins.map((c) => [c.id, c])), [coins]);

  // Summary metrics across all active positions
  const summary = useMemo(() => {
    let totalPrincipalUsd = 0;
    let totalAccruedUsd = 0;
    let totalPricePnlUsd = 0;
    let totalDailyUsd = 0;
    for (const pos of positions) {
      const price = coinMap.get(pos.coinId)?.price ?? pos.entryPrice;
      const acc = getStakingAccrual(pos, price, nowMs);
      totalPrincipalUsd += acc.principalUsd;
      totalAccruedUsd += acc.accruedUsd;
      totalPricePnlUsd += acc.pricePnlUsd;
      totalDailyUsd += acc.estDailyUsd;
    }
    return {
      totalPrincipalUsd: Number(totalPrincipalUsd.toFixed(2)),
      totalAccruedUsd: Number(totalAccruedUsd.toFixed(2)),
      totalPricePnlUsd: Number(totalPricePnlUsd.toFixed(2)),
      totalDailyUsd,
      totalHourlyUsd: totalDailyUsd / 24,
    };
  }, [positions, coinMap, nowMs]);

  const poolEpochIdx = Math.floor(nowMs / STAKING_LIMITS.poolEpochMs);

  // Sort selectable coins: held coins first, then hot pools, then alphabetical
  const sortedCoins = useMemo(() => {
    const epochSampleMs = poolEpochIdx * STAKING_LIMITS.poolEpochMs;
    return [...coins].sort((a, b) => {
      const aUsd = Number(state.holdings[a.id] || 0) * a.price;
      const bUsd = Number(state.holdings[b.id] || 0) * b.price;
      const aHas = aUsd >= STAKING_LIMITS.minStakeUsd ? 1 : 0;
      const bHas = bUsd >= STAKING_LIMITS.minStakeUsd ? 1 : 0;
      if (aHas !== bHas) return bHas - aHas;
      if (aHas && bHas) return bUsd - aUsd;
      const aPool = getPoolDynamicDeltaPct(a.id, epochSampleMs).deltaPct;
      const bPool = getPoolDynamicDeltaPct(b.id, epochSampleMs).deltaPct;
      return bPool - aPool;
    });
  }, [coins, state.holdings, poolEpochIdx]);

  const hotPools = useMemo(() => {
    const epochSampleMs = poolEpochIdx * STAKING_LIMITS.poolEpochMs;
    return coins
      .map((c) => ({ coin: c, pool: getPoolDynamicDeltaPct(c.id, epochSampleMs) }))
      .filter((x) => x.pool.isHot)
      .sort((a, b) => b.pool.deltaPct - a.pool.deltaPct)
      .slice(0, 4);
  }, [coins, poolEpochIdx]);

  const selectedCoin = coinMap.get(selectedCoinId) ?? coins[0];
  const heldQty = selectedCoin ? Math.max(0, Number(state.holdings[selectedCoin.id] || 0)) : 0;
  const heldUsd = selectedCoin ? heldQty * selectedCoin.price : 0;
  const aprInfo = getEffectiveStakingAprPct(selectedCoin.id, selectedTermId, {
    nowMs,
    stakingStreak: streakDays,
    hasClan: playerHasClan,
    clanUpgrades: state.clanUpgrades,
  });
  const selectedTerm = STAKING_TERM_MAP.get(selectedTermId) ?? STAKING_TERMS[0];
  const riskTier = getCoinRiskTier(selectedCoin.id);

  const computedQty = useMemo(() => {
    if (customQty.trim() !== '') {
      const parsed = Number(customQty.replace(',', '.'));
      if (Number.isFinite(parsed) && parsed > 0) {
        return Math.floor(Math.min(parsed, heldQty) * 1e6) / 1e6;
      }
      return 0;
    }
    return Math.floor(((heldQty * amountPct) / 100) * 1e6) / 1e6;
  }, [customQty, heldQty, amountPct]);

  const computedUsd = selectedCoin ? computedQty * selectedCoin.price : 0;
  const estDailyQty = computedQty * (aprInfo.aprPct / 100) * (1 / 365);
  const estDailyUsd = estDailyQty * (selectedCoin?.price ?? 0);
  const estHourlyQty = estDailyQty / 24;
  const estHourlyUsd = estDailyUsd / 24;
  const estCapUsd = estDailyUsd * (selectedTerm.harvestCapHours / 24);
  const capRemainingUsd = Math.max(0, maxTotalUsd - summary.totalPrincipalUsd);
  const slotsFull = positions.length >= maxSlots;
  const canStake =
    !slotsFull &&
    computedQty > 0 &&
    computedUsd >= STAKING_LIMITS.minStakeUsd &&
    computedUsd <= capRemainingUsd + 0.01 &&
    state.focus >= focusCost;

  const stakeDisabledLabel = slotsFull
    ? en
      ? `Slots full (${positions.length}/${maxSlots})`
      : `Слоты заняты (${positions.length}/${maxSlots})`
    : heldUsd < STAKING_LIMITS.minStakeUsd
      ? en
        ? `Need $${STAKING_LIMITS.minStakeUsd}+ in ${selectedCoin.name}`
        : `Нужно от $${STAKING_LIMITS.minStakeUsd} в ${selectedCoin.name}`
      : computedUsd < STAKING_LIMITS.minStakeUsd
        ? en
          ? `Minimum $${STAKING_LIMITS.minStakeUsd}`
          : `Минимум $${STAKING_LIMITS.minStakeUsd}`
        : computedUsd > capRemainingUsd + 0.01
          ? en
            ? `Housing cap ($${maxTotalUsd.toLocaleString('en-US')})`
            : `Лимит жилья ($${maxTotalUsd.toLocaleString('en-US')})`
          : state.focus < focusCost
            ? en
              ? `Low energy (${state.focus}/${focusCost})`
              : `Мало энергии (${state.focus}/${focusCost})`
            : null;

  const epochSecLeft = aprInfo.epochSecLeft;

  const renderRiskLabel = (tier: 'low' | 'mid' | 'high') => {
    if (tier === 'low') {
      return {
        text: en ? 'Calm coin' : 'Спокойная монета',
        cls: 'text-emerald-300',
      };
    }
    if (tier === 'high') {
      return {
        text: en ? 'Big price swings' : 'Сильные скачки',
        cls: 'text-rose-300',
      };
    }
    return {
      text: en ? 'Normal swings' : 'Средние скачки',
      cls: 'text-amber-300',
    };
  };

  const renderPositionCard = (pos: StakingPosition) => {
    const coin = coinMap.get(pos.coinId);
    const price = coin?.price ?? pos.entryPrice;
    const acc = getStakingAccrual(pos, price, nowMs);
    const term = STAKING_TERM_MAP.get(pos.termId) ?? STAKING_TERMS[0];
    const isConfirmingEarly = confirmEarlyId === pos.id;
    const priceDiffPct =
      pos.entryPrice > 0 ? Number((((price - pos.entryPrice) / pos.entryPrice) * 100).toFixed(1)) : 0;
    const canClaim = acc.accruedUsd >= 0.01 && acc.accruedQty >= 0.000001;
    const compoundCapBlocked = summary.totalPrincipalUsd + acc.accruedUsd > maxTotalUsd + 0.01;
    const canCompound = canClaim && !compoundCapBlocked;
    const currentDailyPct = aprPctToDailyPct(pos.aprPct);
    const refreshedCompoundRate = getEffectiveStakingAprPct(pos.coinId, pos.termId, {
      nowMs,
      stakingStreak: Math.max(1, streakDays),
      hasClan: playerHasClan,
      clanUpgrades: state.clanUpgrades,
    }).dailyPct;
    const showCompoundRateShift =
      !acc.isUnbonding && canCompound && Math.abs(refreshedCompoundRate - currentDailyPct) >= 0.05;

    return (
      <div
        key={pos.id}
        className={`rounded-xl bg-[#070a12] border p-3 space-y-2.5 ${
          acc.isUnbondingReady
            ? 'border-emerald-400/65'
            : acc.isUnbonding
              ? 'border-sky-400/50'
              : acc.isCapReached
                ? 'border-amber-400/60'
                : acc.isLocked
                  ? 'border-slate-800/90'
                  : 'border-emerald-500/35'
        }`}
      >
        <div className="flex items-start justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <CoinIcon coinId={pos.coinId} className="w-8 h-8 shrink-0" />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-sm font-extrabold text-white truncate">
                <span>{coin?.name ?? pos.coinId}</span>
                <span className="text-slate-500 font-normal" aria-hidden="true">·</span>
                <span className={`font-mono-num text-xs ${acc.isUnbonding ? 'text-sky-300' : 'text-emerald-300'}`}>
                  {acc.isUnbonding
                    ? en
                      ? '0% · Withdrawing'
                      : '0% · Вывод'
                    : `${aprPctToDailyPct(pos.aprPct)}%/${en ? 'day' : 'день'}`}
                </span>
              </div>
              <div className="flex items-center flex-wrap gap-x-1.5 text-[11px] text-slate-400 mt-0.5">
                <span>{en ? term.enTitle : term.ruTitle}</span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 font-mono-num tabular-nums">
                  {acc.isUnbondingReady ? (
                    <>
                      <Unlock className="w-3 h-3 text-emerald-300 shrink-0" />
                      <span className="text-emerald-300 font-bold">
                        {en ? 'Ready to withdraw' : 'Готово к выводу'}
                      </span>
                    </>
                  ) : acc.isUnbonding ? (
                    <>
                      <Clock className="w-3 h-3 text-sky-300 shrink-0" />
                      <span className="text-sky-200">{formatStakingDuration(acc.unbondingRemainingMs, en)}</span>
                    </>
                  ) : acc.isLocked ? (
                    <>
                      <Lock className="w-3 h-3 text-amber-300 shrink-0" />
                      <span className="text-amber-200">{formatStakingDuration(acc.lockRemainingMs, en)}</span>
                    </>
                  ) : (
                    <>
                      <Unlock className="w-3 h-3 text-emerald-300 shrink-0" />
                      <span className="text-emerald-300">{en ? 'Unlocked' : 'Свободно'}</span>
                    </>
                  )}
                </span>
              </div>
            </div>
          </div>

          <div className="text-right shrink-0 font-mono-num tabular-nums">
            <div className="text-xs font-extrabold text-slate-100">
              {formatCoinQty(pos.principalQty, pos.coinId)} {coin?.name ?? pos.coinId}
            </div>
            <div className="text-[11px] text-slate-400">
              {formatUsd(acc.principalUsd)}
              <span
                className={`ml-1 font-bold ${
                  priceDiffPct > 0 ? 'text-emerald-400' : priceDiffPct < 0 ? 'text-rose-400' : 'text-slate-500'
                }`}
              >
                {priceDiffPct > 0 ? `+${priceDiffPct}%` : `${priceDiffPct}%`}
              </span>
            </div>
          </div>
        </div>

        {/* Live hourly & daily yield pace OR unbonding notice */}
        {acc.isUnbonding ? (
          <div className="text-[11px] text-slate-400 leading-snug">
            {acc.isUnbondingReady
              ? en
                ? 'Ready — take your coins back with 0% fee.'
                : 'Готово — забирай монеты без штрафа.'
              : en
                ? 'Waiting to unlock: 0% interest, coin price still moves.'
                : 'Идёт вывод: проценты не капают, но курс меняется.'}
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-[11px] font-mono-num tabular-nums text-slate-400">
            <span>
              {en ? 'Earns:' : 'Капает:'}{' '}
              <strong className="text-emerald-300">
                +{formatYieldCoinQty(acc.estDailyQty / 24, pos.coinId)} {coin?.name ?? pos.coinId}/{en ? 'h' : 'ч'}
              </strong>{' '}
              <span>(≈{formatYieldUsd(acc.estDailyUsd / 24)})</span>
            </span>
            <span className="text-slate-300">
              ≈{formatYieldUsd(acc.estDailyUsd)}/{en ? 'day' : 'день'}
            </span>
          </div>
        )}

        {/* Reward harvest buffer OR unbonding cooldown progress bar */}
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2 text-[11px] font-mono-num tabular-nums">
            <span
              className={
                acc.isUnbondingReady
                  ? 'text-emerald-300 font-bold'
                  : acc.isUnbonding
                    ? 'text-sky-300 font-bold'
                    : acc.isCapReached
                      ? 'text-amber-300 font-bold'
                      : 'text-slate-400'
              }
            >
              {acc.isUnbondingReady
                ? en
                  ? 'Ready to claim · 100%'
                  : 'Готово к выводу · 100%'
                : acc.isUnbonding
                  ? en
                    ? `Withdrawing · ${acc.fillPct}%`
                    : `Вывод · ${acc.fillPct}%`
                  : acc.isCapReached
                    ? en
                      ? 'Full — claim to keep earning'
                      : 'Копилка полна — забери %'
                    : en
                      ? `Reward cap · ${acc.fillPct}%`
                      : `Копилка · ${acc.fillPct}%`}
            </span>
            {acc.isUnbonding ? (
              <span className="text-slate-300 font-bold">
                {acc.isUnbondingReady
                  ? en
                    ? '0% fee'
                    : 'Без штрафа'
                  : formatStakingDuration(acc.unbondingRemainingMs, en)}
              </span>
            ) : (
              <span className="text-emerald-300 font-extrabold">
                +{formatCoinQty(acc.accruedQty, pos.coinId)} ({formatUsd(acc.accruedUsd)})
              </span>
            )}
          </div>
          <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
            <div
              className={`h-full rounded-full transition-[width] duration-300 ${
                acc.isUnbondingReady
                  ? 'bg-emerald-400'
                  : acc.isUnbonding
                    ? 'bg-sky-400'
                    : acc.isCapReached
                      ? 'bg-amber-400'
                      : 'bg-emerald-400'
              }`}
              style={{
                width: `${Math.max(acc.isUnbonding || acc.accruedQty > 0 ? 3 : 0, acc.fillPct)}%`,
              }}
            />
          </div>
        </div>

        {isConfirmingEarly ? (
          <div className="pt-2 border-t border-rose-500/30 space-y-2">
            <div className="flex items-start gap-2 text-[11px] text-rose-200 leading-snug">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span>
                {acc.isUnbonding
                  ? en
                    ? `Skip the ${formatStakingDuration(acc.unbondingRemainingMs, en)} wait for a ${Math.round(term.earlyPenaltyRate * 100)}% fee (-${formatCoinQty(acc.earlyPenaltyQty, pos.coinId)} ${coin?.name ?? pos.coinId}).`
                    : `Вывести сразу без ожидания (${formatStakingDuration(acc.unbondingRemainingMs, en)}) — штраф ${Math.round(term.earlyPenaltyRate * 100)}% (-${formatCoinQty(acc.earlyPenaltyQty, pos.coinId)} ${coin?.name ?? pos.coinId}).`
                  : en
                    ? `Early exit burns unclaimed interest (${formatUsd(acc.accruedUsd)}) and takes a ${Math.round(term.earlyPenaltyRate * 100)}% fee (-${formatCoinQty(acc.earlyPenaltyQty, pos.coinId)} ${coin?.name ?? pos.coinId}).`
                    : `Досрочный вывод сожжёт незабранные проценты (${formatUsd(acc.accruedUsd)}) и спишет ${Math.round(term.earlyPenaltyRate * 100)}% (-${formatCoinQty(acc.earlyPenaltyQty, pos.coinId)} ${coin?.name ?? pos.coinId}).`}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setConfirmEarlyId(null)}
                className="min-h-[42px] rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-bold text-slate-200 transition active:scale-95"
              >
                {acc.isUnbonding ? (en ? 'Keep waiting' : 'Ждать') : en ? 'Keep locked' : 'Оставить'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmEarlyId(null);
                  onUnstake(pos.id, true);
                }}
                className="min-h-[42px] rounded-xl bg-rose-500/25 hover:bg-rose-500/35 border border-rose-400/50 text-xs font-bold text-rose-100 transition active:scale-95"
              >
                {en ? 'Withdraw anyway' : 'Вывести со штрафом'}
              </button>
            </div>
          </div>
        ) : acc.isUnbonding ? (
          <div className="pt-1">
            {acc.isUnbondingReady ? (
              <button
                type="button"
                onClick={() => onUnstake(pos.id, false)}
                className="w-full min-h-[42px] px-3 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 text-xs font-black flex items-center justify-center gap-1.5 transition active:scale-95"
              >
                <Unlock className="w-3.5 h-3.5 shrink-0" />
                <span>{en ? 'Withdraw coins' : 'Забрать монеты'}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmEarlyId(pos.id)}
                className="w-full min-h-[42px] px-3 rounded-xl bg-slate-900 hover:bg-rose-500/15 border border-slate-700 hover:border-rose-400/40 text-slate-300 hover:text-rose-200 text-xs font-bold flex items-center justify-center gap-1.5 transition active:scale-95"
              >
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {en
                    ? `Instant exit (-${Math.round(term.earlyPenaltyRate * 100)}%)`
                    : `Вывести срочно (-${Math.round(term.earlyPenaltyRate * 100)}%)`}
                </span>
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-1.5 pt-1">
            <button
              type="button"
              disabled={!canClaim}
              onClick={() => onClaimReward(pos.id)}
              className="min-h-[42px] px-2 rounded-xl bg-emerald-500/18 hover:bg-emerald-500/28 border border-emerald-400/40 text-emerald-100 text-[11px] font-bold flex items-center justify-center gap-1 whitespace-nowrap disabled:opacity-40 transition active:scale-95"
            >
              <ArrowDownToLine className="w-3.5 h-3.5 shrink-0" />
              <span>{en ? 'Claim' : 'Забрать'}</span>
            </button>
            <button
              type="button"
              disabled={!canCompound}
              title={
                compoundCapBlocked
                  ? en
                    ? `Housing cap ($${maxTotalUsd.toLocaleString('en-US')}) reached — claim rewards or upgrade housing`
                    : `Лимит жилья ($${maxTotalUsd.toLocaleString('en-US')}) достигнут — забери награду или улучши жильё`
                  : undefined
              }
              onClick={() => onCompound(pos.id)}
              className="min-h-[42px] px-2 rounded-xl bg-sky-500/18 hover:bg-sky-500/28 border border-sky-400/40 text-sky-100 text-[11px] font-bold flex items-center justify-center gap-1 whitespace-nowrap disabled:opacity-40 transition active:scale-95"
            >
              <RefreshCw className="w-3.5 h-3.5 shrink-0" />
              <span>{en ? 'Add +' : 'Добавить'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (acc.isLocked) {
                  setConfirmEarlyId(pos.id);
                } else {
                  onUnstake(pos.id, false);
                }
              }}
              className={`min-h-[42px] px-2 rounded-xl border text-[11px] font-bold flex items-center justify-center gap-1 whitespace-nowrap transition active:scale-95 ${
                acc.isLocked
                  ? 'bg-slate-900 hover:bg-rose-500/15 border-slate-700 hover:border-rose-400/40 text-slate-300 hover:text-rose-200'
                  : term.unbondingMs > 0
                    ? 'bg-sky-500/20 hover:bg-sky-500/30 border-sky-400/45 text-sky-100'
                    : 'bg-amber-500/20 hover:bg-amber-500/30 border-amber-400/45 text-amber-100'
              }`}
            >
              {acc.isLocked ? (
                <Lock className="w-3 h-3 shrink-0" />
              ) : term.unbondingMs > 0 ? (
                <Clock className="w-3 h-3 shrink-0" />
              ) : (
                <Unlock className="w-3 h-3 shrink-0" />
              )}
              <span>
                {!acc.isLocked && term.unbondingMs > 0
                  ? en
                    ? `Wait ${term.unbondingHours}h`
                    : `Вывод ${term.unbondingHours}ч`
                  : en
                    ? 'Withdraw'
                    : 'Вывести'}
              </span>
            </button>
          </div>
        )}
        {!isConfirmingEarly && !acc.isUnbonding && compoundCapBlocked && canClaim && (
          <div className="text-[11px] text-amber-300/90 leading-snug">
            {en
              ? `Housing cap ($${maxTotalUsd.toLocaleString('en-US')}) full — claim rewards or upgrade housing.`
              : `Лимит жилья ($${maxTotalUsd.toLocaleString('en-US')}) заполнен — забери проценты или улучши жильё.`}
          </div>
        )}
        {!isConfirmingEarly && showCompoundRateShift && (
          <div
            className={`text-[11px] leading-snug font-mono-num tabular-nums ${
              refreshedCompoundRate < currentDailyPct ? 'text-amber-300/90' : 'text-emerald-300/90'
            }`}
          >
            {en
              ? `Adding to stake updates rate: ${currentDailyPct}% → ${refreshedCompoundRate}%/day.`
              : `«Добавить» обновит ставку: ${currentDailyPct}% → ${refreshedCompoundRate}%/день.`}
          </div>
        )}
      </div>
    );
  };

  const riskMeta = renderRiskLabel(riskTier);

  const openStakeSection = (
    <div
      data-tour="staking-panel"
      className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3.5 space-y-3"
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-[13px] font-extrabold text-white tracking-tight">
          {en ? 'Open New Stake' : 'Открыть вклад в монете'}
        </h3>
        <span className="text-[11px] font-mono-num font-bold text-emerald-300 tabular-nums">
          {aprPctToDailyPct(aprInfo.aprPct)}%/{en ? 'day' : 'день'}
        </span>
      </div>

      {/* Coin picker row */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2 text-[11px]">
          <span className="text-slate-400">{en ? 'Asset to lock' : 'Монета для стейкинга'}</span>
          <span className="font-mono-num tabular-nums text-slate-300">
            {en ? 'Wallet:' : 'На руках:'}{' '}
            <strong className="text-white">
              {formatCoinQty(heldQty, selectedCoin.id)} {selectedCoin.name}
            </strong>{' '}
            <span className="text-slate-500">({formatUsd(heldUsd)})</span>
          </span>
        </div>

        <div className="grid grid-cols-4 sm:grid-cols-5 gap-1.5 max-h-[126px] overflow-y-auto pr-0.5 custom-scroll">
          {sortedCoins.map((c) => {
            const bal = Number(state.holdings[c.id] || 0);
            const valUsd = bal * c.price;
            const isSelected = c.id === selectedCoin.id;
            const pool = getPoolDynamicDeltaPct(c.id, nowMs);
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  setSelectedCoinId(c.id);
                  setCustomQty('');
                }}
                className={`min-h-[44px] px-1.5 py-1 rounded-xl border text-left flex flex-col justify-center gap-0.5 transition active:scale-95 ${
                  isSelected
                    ? 'bg-emerald-500/18 border-emerald-400/60 text-white'
                    : valUsd >= STAKING_LIMITS.minStakeUsd
                      ? 'bg-[#070a12] border-slate-700/85 text-slate-100 hover:border-slate-500'
                      : 'bg-[#070a12]/70 border-slate-800/70 text-slate-500 hover:text-slate-300'
                }`}
              >
                <span className="inline-flex items-center gap-1 min-w-0">
                  <CoinIcon coinId={c.id} className="w-3.5 h-3.5 shrink-0" />
                  <span className="text-[11px] font-extrabold truncate">{c.name}</span>
                </span>
                <span className="text-[10px] font-mono-num tabular-nums truncate">
                  {valUsd >= STAKING_LIMITS.minStakeUsd
                    ? formatUsd(valUsd, valUsd >= 1000 ? 0 : 1)
                    : pool.isHot
                      ? `+${pool.deltaPct}%/${en ? 'd' : 'д'}`
                      : '—'}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Term selector */}
      <div className="grid grid-cols-3 gap-1.5">
        {STAKING_TERMS.map((term) => {
          const info = getEffectiveStakingAprPct(selectedCoin.id, term.id, {
            nowMs,
            stakingStreak: streakDays,
            hasClan: playerHasClan,
            clanUpgrades: state.clanUpgrades,
          });
          const active = term.id === selectedTermId;
          return (
            <button
              key={term.id}
              type="button"
              onClick={() => setSelectedTermId(term.id)}
              className={`min-h-[58px] px-2 py-2 rounded-xl border text-center flex flex-col items-center justify-center gap-0.5 transition active:scale-95 ${
                active
                  ? 'bg-emerald-500/20 border-emerald-400/65 text-white'
                  : 'bg-[#070a12] border-slate-800 text-slate-300 hover:border-slate-600'
              }`}
            >
              <span className="text-[11px] font-extrabold whitespace-nowrap">
                {en ? term.enShort : term.ruShort}
              </span>
              <span className="text-xs font-mono-num font-black text-emerald-300 tabular-nums">
                {info.dailyPct}%/{en ? 'd' : 'д'}
              </span>
              <span className="text-[10px] text-slate-400 whitespace-nowrap">
                {term.unbondingHours > 0
                  ? en
                    ? `wait ${term.unbondingHours}h · -${Math.round(term.earlyPenaltyRate * 100)}%`
                    : `вывод ${term.unbondingHours}ч · -${Math.round(term.earlyPenaltyRate * 100)}%`
                  : en
                    ? 'withdraw anytime'
                    : 'вывод сразу'}
              </span>
            </button>
          );
        })}
      </div>

      {/* Amount controls */}
      {heldUsd < STAKING_LIMITS.minStakeUsd ? (
        <div className="rounded-xl bg-[#070a12] border border-dashed border-slate-700/90 px-3 py-3 flex items-center justify-between gap-2.5">
          <div className="min-w-0 text-xs text-slate-300 leading-snug">
            {en
              ? `Need at least $${STAKING_LIMITS.minStakeUsd} in ${selectedCoin.name} to stake.`
              : `Нужно минимум $${STAKING_LIMITS.minStakeUsd} в ${selectedCoin.name} для вклада.`}
          </div>
          {onGoToExchange && (
            <button
              type="button"
              onClick={onGoToExchange}
              className="min-h-[40px] px-3 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/50 text-emerald-100 text-xs font-bold shrink-0 whitespace-nowrap transition active:scale-95"
            >
              {en ? 'Buy on Spot' : 'На биржу'}
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-2">
          <div className="flex items-center gap-2 min-w-0">
            <input
              type="number"
              inputMode="decimal"
              min={0}
              step="any"
              placeholder={formatCoinQty((heldQty * amountPct) / 100, selectedCoin.id)}
              value={customQty}
              onChange={(e) => setCustomQty(e.target.value)}
              className="flex-1 min-w-0 h-11 rounded-xl bg-[#070a12] border border-slate-700 px-3 text-xs font-mono-num font-bold text-white focus:outline-none focus:border-emerald-400"
            />
            <div className="text-right font-mono-num tabular-nums shrink-0 min-w-[72px]">
              <div className="text-xs font-extrabold text-white">{formatUsd(computedUsd)}</div>
              <div className="text-[10px] text-slate-400">
                {en ? 'Value' : 'Сумма'}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-4 gap-1.5 font-mono-num">
            {[25, 50, 75, 100].map((pct) => {
              const isActive = customQty === '' && amountPct === pct;
              return (
                <button
                  key={pct}
                  type="button"
                  onClick={() => {
                    setCustomQty('');
                    setAmountPct(pct);
                  }}
                  className={`min-h-[40px] rounded-xl border text-xs font-bold transition active:scale-95 ${
                    isActive
                      ? 'bg-emerald-500/20 border-emerald-400/55 text-emerald-100'
                      : 'bg-[#070a12] hover:bg-slate-800/80 border-slate-800 text-slate-300'
                  }`}
                >
                  {pct === 100 ? (en ? 'MAX' : 'МАКС') : `${pct}%`}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Honest hourly & daily yield breakdown */}
      <div className="rounded-xl bg-[#070a12] border border-slate-800/85 p-2.5 space-y-2">
        <div className="grid grid-cols-2 divide-x divide-slate-800/80 font-mono-num tabular-nums">
          <div className="pr-2.5 min-w-0">
            <div className="text-[10px] text-slate-400">
              {en ? 'Per hour (at spot)' : 'Доход в час (по курсу)'}
            </div>
            <div className="text-xs font-extrabold text-emerald-300 mt-0.5 truncate">
              +{formatYieldCoinQty(estHourlyQty, selectedCoin.id)} {selectedCoin.name}
            </div>
            <div className="text-[11px] text-slate-300 font-semibold">
              ≈ {formatYieldUsd(estHourlyUsd)}
            </div>
          </div>
          <div className="pl-2.5 min-w-0">
            <div className="text-[10px] text-slate-400">
              {en ? 'Per day (at spot)' : 'Доход в день (по курсу)'}
            </div>
            <div className="text-xs font-extrabold text-emerald-300 mt-0.5 truncate">
              +{formatYieldCoinQty(estDailyQty, selectedCoin.id)} {selectedCoin.name}
            </div>
            <div className="text-[11px] text-slate-300 font-semibold">
              ≈ {formatYieldUsd(estDailyUsd)}
            </div>
          </div>
        </div>

        <div className="pt-1.5 border-t border-slate-800/75 space-y-1 text-[11px]">
          <div className="flex items-center justify-between gap-2 font-mono-num tabular-nums">
            <span className="text-slate-400">
              {en ? `Max before pause (${selectedTerm.harvestCapHours}h)` : `Копится до паузы (${selectedTerm.harvestCapHours}ч)`}
            </span>
            <span className="text-slate-200 font-semibold">
              ≈{formatYieldUsd(estCapUsd)} ({formatYieldCoinQty(estDailyQty * (selectedTerm.harvestCapHours / 24), selectedCoin.id)} {selectedCoin.name})
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className={`font-semibold ${riskMeta.cls}`}>{riskMeta.text}</span>
            <span className="inline-flex items-center gap-1 text-slate-400 font-mono-num tabular-nums">
              <span>{aprInfo.baseDailyPct}%</span>
              {aprInfo.poolDeltaPct !== 0 && (
                <span className={aprInfo.poolDeltaPct > 0 ? 'text-emerald-300' : 'text-rose-300'}>
                  {aprInfo.poolDeltaPct > 0 ? `+${aprInfo.poolDeltaPct}%` : `${aprInfo.poolDeltaPct}%`}
                </span>
              )}
              <span>×{aprInfo.termMult}</span>
              {aprInfo.streakBonusPct > 0 && <span className="text-amber-300">+{aprInfo.streakBonusPct}%</span>}
              {aprInfo.clanBonusPct > 0 && <span className="text-sky-300">+{aprInfo.clanBonusPct}%</span>}
            </span>
          </div>
        </div>
      </div>

      <button
        type="button"
        disabled={!canStake}
        onClick={() => {
          onOpenStake(selectedCoin.id, selectedTermId, computedQty);
          setCustomQty('');
        }}
        className={`w-full min-h-[46px] rounded-xl text-xs font-black flex items-center justify-center gap-2 transition active:scale-[0.98] ${
          canStake
            ? 'cta-sheen bg-emerald-400 hover:bg-emerald-300 text-slate-950 shadow-[0_3px_14px_rgba(16,185,129,0.28)]'
            : 'bg-slate-900 border border-slate-700/80 text-slate-400'
        }`}
      >
        <Lock className="w-4 h-4 shrink-0" />
        <span className="truncate">
          {stakeDisabledLabel ??
            (en
              ? `Stake ${selectedCoin.name} · ${aprInfo.dailyPct}%/day`
              : `Застейкать ${selectedCoin.name} · ${aprInfo.dailyPct}%/день`)}
        </span>
        {canStake && (
          <span className="inline-flex items-center gap-0.5 font-mono-num text-[11px] opacity-85 shrink-0">
            <span>-{focusCost}</span>
            <EnergyIcon className="w-3.5 h-3.5 shrink-0" />
          </span>
        )}
      </button>

      <p className="text-[11px] text-slate-400 leading-snug flex items-start gap-1.5">
        <ShieldCheck className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
        <span>
          {en
            ? `Interest pays in ${selectedCoin.name} (price still moves). 24h/72h locks take 1h/3h to withdraw.`
            : `Проценты капают в ${selectedCoin.name} (курс меняется). Вклады 24ч/72ч выводятся 1ч/3ч.`}
        </span>
      </p>
    </div>
  );

  const activePositionsSection = (
    <div
      data-tour="staking-positions"
      className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3.5 space-y-2.5"
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-[13px] font-extrabold text-white tracking-tight">
          {en ? 'Active Stakes' : 'Активные вклады'}
        </h3>
        <span className="text-[11px] font-mono-num text-slate-400 tabular-nums">
          {positions.length}/{maxSlots}
        </span>
      </div>

      {positions.length === 0 ? (
        <div className="rounded-xl bg-[#070a12] border border-dashed border-slate-800 px-3 py-4 text-center text-xs text-slate-400">
          {en
            ? 'No active stakes yet. Pick a coin and term above to start earning yield.'
            : 'Активных вкладов пока нет. Выбери монету и срок выше, чтобы получать проценты.'}
        </div>
      ) : (
        <div className="space-y-2.5">{positions.map(renderPositionCard)}</div>
      )}
    </div>
  );

  return (
    <div className="space-y-3">
      {/* Portfolio Summary Header */}
      <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 overflow-hidden">
        <div className="px-3.5 py-2.5 bg-emerald-500/[0.06] border-b border-emerald-400/20 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-6 h-6 rounded-lg bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 flex items-center justify-center shrink-0">
              <TrendingUp className="w-3.5 h-3.5" />
            </span>
            <span className="font-bold text-[13px] text-emerald-200 tracking-tight truncate">
              {en ? 'Crypto Staking' : 'Крипто-стейкинг'}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                playSfx?.('nav');
                setGuideOpen(true);
              }}
              aria-label={en ? 'Staking Guide & Risks' : 'Гайд и риски Стейкинга'}
              className="h-7 px-2 rounded-lg bg-[#0c101b] hover:bg-slate-800/90 border border-sky-500/35 hover:border-sky-400/60 text-sky-200 text-[11px] font-bold inline-flex items-center gap-1 transition active:scale-95 whitespace-nowrap"
            >
              <BookOpen className="w-3.5 h-3.5 text-sky-300 shrink-0" />
              <span>{en ? 'Guide' : 'Гайд'}</span>
            </button>
            <span className="text-[11px] font-mono-num font-bold text-slate-300 tabular-nums">
              {positions.length}/{maxSlots} {en ? 'slots' : 'слот.'}
            </span>
          </div>
        </div>

        <div className="p-3.5 space-y-2.5">
          <div className="grid grid-cols-3 divide-x divide-slate-800/80 text-center font-mono-num tabular-nums">
            <div className="px-1 min-w-0">
              <div className="text-[10px] text-slate-400">{en ? 'Staked' : 'В работе'}</div>
              <div className="text-sm font-extrabold text-white mt-0.5 truncate">
                {formatUsd(summary.totalPrincipalUsd, summary.totalPrincipalUsd >= 1000 ? 0 : 2)}
              </div>
            </div>
            <div className="px-1 min-w-0">
              <div className="text-[10px] text-slate-400">{en ? 'Pending' : 'Начислено'}</div>
              <div className="text-sm font-extrabold text-emerald-300 mt-0.5 truncate">
                +{formatUsd(summary.totalAccruedUsd)}
              </div>
            </div>
            <div className="px-1 min-w-0">
              <div className="text-[10px] text-slate-400">{en ? 'Price +/-' : 'От цены'}</div>
              <div
                className={`text-sm font-extrabold mt-0.5 truncate ${
                  summary.totalPricePnlUsd > 0
                    ? 'text-emerald-400'
                    : summary.totalPricePnlUsd < 0
                      ? 'text-rose-400'
                      : 'text-slate-300'
                }`}
              >
                {summary.totalPricePnlUsd > 0 ? '+' : ''}
                {formatUsd(summary.totalPricePnlUsd)}
              </div>
            </div>
          </div>

          <div className="pt-2 border-t border-slate-800/75 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] text-slate-400">
            <span className="font-mono-num tabular-nums">
              {en ? 'Cap:' : 'Лимит:'}{' '}
              <strong className="text-slate-200">${maxTotalUsd.toLocaleString('en-US')}</strong>
              <span className="mx-1.5 text-slate-600">·</span>
              {en ? 'Streak:' : 'Серия:'}{' '}
              <strong className="text-amber-300">
                {streakDays}/{STAKING_LIMITS.maxStreakBonusDays}
                {streakBonusPct > 0 ? ` (+${streakBonusPct}%)` : ''}
              </strong>
            </span>
            <span className="inline-flex items-center gap-1 font-mono-num tabular-nums text-slate-400">
              <Clock className="w-3 h-3 shrink-0" />
              <span>
                {en ? 'New rates:' : 'Новые ставки:'} {formatStakingDuration(epochSecLeft * 1000, en)}
              </span>
            </span>
          </div>
          {summary.totalDailyUsd > 0 && (
            <div className="rounded-xl bg-[#070a12] border border-emerald-500/20 px-2.5 py-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] font-mono-num tabular-nums">
              <span className="text-slate-400">
                {en ? 'Est. total yield (at spot):' : 'Прогноз дохода (по курсу):'}
              </span>
              <span className="font-bold text-emerald-300 whitespace-nowrap">
                ≈{formatYieldUsd(summary.totalHourlyUsd)}/{en ? 'h' : 'ч'}
                <span className="mx-1.5 text-slate-600">·</span>
                ≈{formatYieldUsd(summary.totalDailyUsd)}/{en ? 'day' : 'день'}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Hot Pools Strip */}
      {hotPools.length > 0 && (
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-300 shrink-0 pr-1">
            <Flame className="w-3.5 h-3.5 shrink-0" />
            <span>{en ? 'Hot:' : 'Топ пулы:'}</span>
          </span>
          {hotPools.map(({ coin, pool }) => {
            const active = coin.id === selectedCoin.id;
            return (
              <button
                key={coin.id}
                type="button"
                onClick={() => {
                  setSelectedCoinId(coin.id);
                  setCustomQty('');
                }}
                className={`min-h-[34px] px-2.5 rounded-lg border text-[11px] font-mono-num font-bold inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap transition active:scale-95 ${
                  active
                    ? 'bg-amber-500/20 border-amber-400/55 text-amber-100'
                    : 'bg-[#0c101b] border-slate-800 text-slate-200 hover:border-amber-400/35'
                }`}
              >
                <CoinIcon coinId={coin.id} className="w-3.5 h-3.5 shrink-0" />
                <span>{coin.name}</span>
                <span className="text-emerald-300">+{pool.deltaPct}%/{en ? 'd' : 'д'}</span>
              </button>
            );
          })}
        </div>
      )}

      {positions.length > 0 ? (
        <>
          {activePositionsSection}
          {openStakeSection}
        </>
      ) : (
        <>
          {openStakeSection}
          {activePositionsSection}
        </>
      )}

      {/* Collapsible History */}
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
              <span>{en ? 'Staking History' : 'История стейкинга'}</span>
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
                const isPenalty = item.kind === 'early_unstake';
                const labelRu =
                  item.kind === 'claim'
                    ? 'Сбор %'
                    : item.kind === 'compound'
                      ? 'Добавлено в вклад'
                      : item.kind === 'unbond_start'
                        ? 'Начат вывод'
                        : item.kind === 'early_unstake'
                          ? 'Срочный вывод'
                          : 'Вывод';
                const labelEn =
                  item.kind === 'claim'
                    ? 'Claim'
                    : item.kind === 'compound'
                      ? 'Added to stake'
                      : item.kind === 'unbond_start'
                        ? 'Withdraw started'
                        : item.kind === 'early_unstake'
                          ? 'Instant exit'
                          : 'Withdraw';
                return (
                  <div
                    key={item.id}
                    className="py-2 flex items-center justify-between gap-2 text-[11px]"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-slate-200 truncate">
                        {en ? labelEn : labelRu} · {coinName}
                      </div>
                      <div className="text-slate-500 font-mono-num">
                        {en ? `Day ${item.day}` : `День ${item.day}`} · {item.time}
                      </div>
                    </div>
                    <div className="text-right font-mono-num tabular-nums shrink-0">
                      {isPenalty ? (
                        <span className="text-rose-400 font-bold">
                          -{formatUsd(item.penaltyUsd)}
                        </span>
                      ) : item.rewardUsd > 0 ? (
                        <span className="text-emerald-300 font-bold">
                          +{formatUsd(item.rewardUsd)}
                        </span>
                      ) : (
                        <span className="text-slate-400">
                          {formatCoinQty(item.principalQty, item.coinId)} {coinName}
                        </span>
                      )}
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
        mode="staking"
        lang={state.lang}
        onClose={() => setGuideOpen(false)}
        playSfx={playSfx}
      />
    </div>
  );
};

export const StakingPanel = React.memo(StakingPanelInner, (prev, next) => {
  if (
    prev.onOpenStake !== next.onOpenStake ||
    prev.onClaimReward !== next.onClaimReward ||
    prev.onCompound !== next.onCompound ||
    prev.onUnstake !== next.onUnstake ||
    prev.onGoToExchange !== next.onGoToExchange ||
    prev.playSfx !== next.playSfx
  ) {
    return false;
  }
  const ps = prev.state;
  const ns = next.state;
  if (
    ps.lang !== ns.lang ||
    ps.housingId !== ns.housingId ||
    ps.focus !== ns.focus ||
    ps.stakingStreak !== ns.stakingStreak ||
    ps.stakingPositions !== ns.stakingPositions ||
    ps.stakingHistory !== ns.stakingHistory ||
    ps.holdings !== ns.holdings ||
    ps.clanUpgrades !== ns.clanUpgrades ||
    ps.syndicateId !== ns.syndicateId ||
    ps.customSyndicate !== ns.customSyndicate ||
    ps.stress !== ns.stress ||
    ps.day !== ns.day ||
    getActionFocusCost(ps, STAKING_LIMITS.openFocusCost) !== getActionFocusCost(ns, STAKING_LIMITS.openFocusCost)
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
