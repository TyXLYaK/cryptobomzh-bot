import type { GameState } from '../types/game';
import { createCounterRng, type Rng } from './rng';
import { handleClanCommand } from './commands/clanCommands';
import { handleLifeCommand } from './commands/lifeCommands';
import { handleProgressionCommand } from './commands/progressionCommands';
import { handleGridBotCommand } from './commands/gridBotCommands';
import { handleStakingCommand } from './commands/stakingCommands';
import { handleTradingCommand } from './commands/tradingCommands';
import {
  fail,
  type CommandContext,
  type CommandError,
  type CommandResult,
  type CommandSfx,
  type GameCommand,
  type LocalizedText,
} from './commands/types';

export type {
  CommandContext,
  CommandError,
  CommandResult,
  CommandSfx,
  GameCommand,
  LocalizedText,
};

/**
 * Pure game rules: (state, command) -> new state plus a description of what the
 * UI should play/show. No React, no timers, no Math.random: randomness comes
 * from the seeded counter RNG stored in the state, so the same function can run
 * in a Supabase Edge Function and reproduce the client's outcome exactly.
 */
const TRADING_CASH_COMMANDS = new Set<GameCommand['type']>([
  'spotTrade',
  'openFutures',
  'closeFutures',
  'createLimitOrder',
  'cancelLimitOrder',
  'buyEscrowP2P',
  'buyRiskyP2P',
  'createUserP2pOrder',
  'cancelUserP2pOrder',
  'enterListing',
  'sellListing',
  'settleExpiredListing',
  'openOption',
  'settleOption',
  'borrow',
  'repay',
  'openStake',
  'claimStakeReward',
  'compoundStake',
  'unstakePosition',
  'openGridBot',
  'harvestGridBotProfit',
  'stopGridBot',
  'startTradingChallenge',
  'claimTradingChallenge',
]);

function applyNonTradeWindfallExclusion(
  prevState: GameState,
  nextState: GameState,
  cmdType: GameCommand['type']
): GameState {
  const ch = nextState.tradingChallenge;
  if (!ch || ch.claimed || TRADING_CASH_COMMANDS.has(cmdType)) return nextState;
  const cashGain = Number((nextState.balance - prevState.balance).toFixed(2));
  if (cashGain <= 0) return nextState;
  return {
    ...nextState,
    tradingChallenge: {
      ...ch,
      excludedCashDelta: Number(((Number(ch.excludedCashDelta) || 0) + cashGain).toFixed(2)),
    },
  };
}

export function applyCommand(state: GameState, cmd: GameCommand, ctx: CommandContext): CommandResult {
  if (ctx.rng) {
    const res = runCommand(state, cmd, ctx, ctx.rng);
    if (!res.ok) return res;
    return { ...res, state: applyNonTradeWindfallExclusion(state, res.state, cmd.type) };
  }
  const rng = createCounterRng(state.rngSeed, state.rngCounter);
  const res = runCommand(state, cmd, ctx, rng);
  if (!res.ok) return res;
  const nextState = applyNonTradeWindfallExclusion(state, res.state, cmd.type);
  return { ...res, rngFrom: state.rngCounter, state: { ...nextState, rngCounter: rng.cursor() } };
}

function runCommand(state: GameState, cmd: GameCommand, ctx: CommandContext, rng: Rng): CommandResult {
  const allowedWhileBusy =
    cmd.type === 'equipCosmetic' ||
    cmd.type === 'equipMessageFrame' ||
    cmd.type === 'equipNameStyle' ||
    cmd.type === 'buyUiTheme' ||
    cmd.type === 'equipUiTheme' ||
    cmd.type === 'equipAvatar' ||
    cmd.type === 'equipClothing' ||
    cmd.type === 'markStorySeen' ||
    cmd.type === 'applyVerifiedStarPurchase' ||
    cmd.type === 'closeFutures' ||
    cmd.type === 'settleExpiredListing' ||
    cmd.type === 'settleOption' ||
    cmd.type === 'recordMinigameResult';
  if (state.activeSideJob && !allowedWhileBusy) {
    return fail(state, 'busy', {
      ru: 'Ты на смене! Пока работаешь, доступен только чат.',
      en: 'On shift! Only chat is available while working.',
    });
  }
  if (state.sleepSecLeft > 0 && !allowedWhileBusy) {
    return fail(state, 'busy', {
      ru: 'Сначала выспись!',
      en: 'Finish resting first!',
    });
  }

  return (
    handleLifeCommand(state, cmd, ctx, rng) ??
    handleProgressionCommand(state, cmd, ctx, rng) ??
    handleTradingCommand(state, cmd, ctx, rng) ??
    handleStakingCommand(state, cmd, ctx) ??
    handleGridBotCommand(state, cmd, ctx) ??
    handleClanCommand(state, cmd, ctx, rng) ??
    fail(state, 'invalid')
  );
}
