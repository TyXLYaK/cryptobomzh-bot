import { CARS, HOUSING, UPGRADES } from '../data/gameData';
import { createInitialState, getShopBonuses, getStatusModifiers } from '../utils/gameEngine';
import type { GameState, SideJobId } from '../types/game';
import { BALANCE, SIDE_JOB_IDS } from './balance';

export interface SideJobRow {
  job: SideJobId;
  payout: number;
  focusCost: number;
  timeCostSec: number;
  stressGain: number;
  perFocusPoint: number;
  perGameMinute: number;
  jobsFromFullFocus: number;
  incomeFromFullFocus: number;
}

export function sideJobTable(state: GameState = createInitialState()): SideJobRow[] {
  const m = getStatusModifiers(state);
  const sb = getShopBonuses(state);
  return SIDE_JOB_IDS.map((job) => {
    const cfg = BALANCE.sideJob[job];
    const focusCost = Math.max(
      BALANCE.sideJob.minFocusCost,
      Math.round(cfg.focusCost * sb.jobFocusMult) + m.extraFocusCost
    );
    const payout = Math.max(BALANCE.sideJob.minPayout, Math.round(cfg.payout * m.jobMult));
    const stressGain = Math.max(1, Math.round(cfg.stressGain * sb.stressMult * m.stressGainMult));
    const jobsFromFullFocus = Math.floor(100 / focusCost);
    return {
      job,
      payout,
      focusCost,
      timeCostSec: cfg.timeCostSec,
      stressGain,
      perFocusPoint: Number((payout / focusCost).toFixed(2)),
      perGameMinute: Number(((payout / cfg.timeCostSec) * 60).toFixed(1)),
      jobsFromFullFocus,
      incomeFromFullFocus: jobsFromFullFocus * payout,
    };
  });
}

export interface GoalRow {
  kind: 'upgrade' | 'housing' | 'car';
  name: string;
  price: number;
  fullFocusRuns: number;
}

/** How many full-focus side-job runs (using the best job) it takes to afford each purchase. */
export function goalTable(state: GameState = createInitialState()): GoalRow[] {
  const best = Math.max(...sideJobTable(state).map((r) => r.incomeFromFullFocus), 1);
  const rows: Omit<GoalRow, 'fullFocusRuns'>[] = [
    ...UPGRADES.map((u) => ({ kind: 'upgrade' as const, name: u.ruName, price: u.price })),
    ...HOUSING.map((h) => ({ kind: 'housing' as const, name: h.ruName, price: h.price })),
    ...CARS.map((c) => ({ kind: 'car' as const, name: c.ruName, price: c.price })),
  ];
  return rows
    .filter((r) => r.price > 0)
    .map((r) => ({ ...r, fullFocusRuns: Number((r.price / best).toFixed(1)) }))
    .sort((a, b) => a.price - b.price);
}
