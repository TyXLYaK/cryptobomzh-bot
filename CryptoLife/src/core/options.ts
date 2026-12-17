import type { ActiveOptionPos, CoinId, OptionDurationSec } from '../types/game';
import { getWhaleWaveState } from '../utils/gameEngine';
import { BALANCE, getHousingStakeCapMult } from './balance';

export function getOptionHardCap(netWorth: number, housingId?: string): number {
  const scaledCap = Math.round(BALANCE.options.maxStakeCap * getHousingStakeCapMult(housingId));
  const byNetWorth = Math.max(
    20,
    Math.floor(Math.max(0, Number(netWorth) || 0) * BALANCE.options.maxNetWorthShare)
  );
  return Math.min(scaledCap, byNetWorth);
}

export function getOptionMaxStake(balance: number, netWorth: number, housingId?: string): number {
  const cap = getOptionHardCap(netWorth, housingId);
  return Math.max(0, Number(Math.min(cap, Math.max(0, Number(balance) || 0)).toFixed(2)));
}

export function getOptionPayoutMult(
  durationSec: OptionDurationSec,
  coinId: CoinId,
  nowMs: number,
  payoutPenalty = 0
): { mult: number; whaleSpread: boolean } {
  const base = durationSec === 30 ? BALANCE.options.payout30s : BALANCE.options.payout60s;
  const whale = getWhaleWaveState(nowMs);
  const whaleSpread = whale.isActive && whale.coinId === coinId;
  const afterWhale = whaleSpread ? base - BALANCE.options.whaleSpreadPenalty : base;
  const mult = Math.max(1.2, Number((afterWhale - Math.max(0, payoutPenalty)).toFixed(2)));
  return { mult, whaleSpread };
}

export function evaluateOptionOutcome(
  pos: ActiveOptionPos,
  closePrice: number
): { outcome: 'win' | 'loss' | 'tie'; payoutUsd: number; pnlUsd: number } {
  const strike = Number(pos.strikePrice) || 0;
  const close = Number(closePrice) || 0;
  if (close === strike) {
    return { outcome: 'tie', payoutUsd: Number(pos.stake.toFixed(2)), pnlUsd: 0 };
  }
  const won = pos.direction === 'up' ? close > strike : close < strike;
  if (won) {
    const payoutUsd = Number((pos.stake * pos.payoutMult).toFixed(2));
    return {
      outcome: 'win',
      payoutUsd,
      pnlUsd: Number((payoutUsd - pos.stake).toFixed(2)),
    };
  }
  return {
    outcome: 'loss',
    payoutUsd: 0,
    pnlUsd: Number((-pos.stake).toFixed(2)),
  };
}
