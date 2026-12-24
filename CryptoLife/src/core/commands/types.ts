import { I18N } from '../../data/gameData';
import {
  getMaxFocus,
  getMaxStress,
} from '../../utils/gameEngine';
import {
  type BoostVaultTicketId,
  type Coin,
  type CoinId,
  type CustomSyndicate,
  type GameState,
  type OptionDirection,
  type OptionDurationSec,
  type SideJobId,
  type SpotSide,
  type StakingTermId,
} from '../../types/game';
import { type Rng } from '../rng';
import { getTradingChallengeWindow } from '../tradingChallenge';

export function updateTradingChallengeOnTrade(
  challenge: GameState['tradingChallenge'],
  coinId: CoinId,
  nextNetWorth: number,
  nowMs: number,
  incrementTrade: boolean
): GameState['tradingChallenge'] {
  if (!challenge || challenge.claimed) return challenge;
  const win = getTradingChallengeWindow(nowMs);
  if (challenge.slotId !== win.slotId) return challenge;
  const baseNw = Math.max(50, Number(challenge.startNetWorth) || 100);
  const excludedCash = Math.max(0, Number(challenge.excludedCashDelta) || 0);
  const liveRoi = Number((((nextNetWorth - excludedCash - baseNw) / baseNw) * 100).toFixed(2));
  const bestRoiPct = Math.max(Number(challenge.bestRoiPct) || 0, liveRoi);
  const tradesOnCoin =
    incrementTrade && challenge.coinId === coinId
      ? (challenge.tradesOnCoin || 0) + 1
      : challenge.tradesOnCoin || 0;
  if (bestRoiPct === challenge.bestRoiPct && tradesOnCoin === challenge.tradesOnCoin) {
    return challenge;
  }
  return {
    ...challenge,
    tradesOnCoin,
    bestRoiPct,
  };
}

export type GameCommand =
  | { type: 'analyzeNews' }
  | { type: 'buyConsumable'; id: string }
  | { type: 'buyUpgrade'; id: string }
  | { type: 'buyPrestige'; id: string }
  | { type: 'buyHousing'; id: string }
  | { type: 'buyCar'; id: string }
  | { type: 'buyClothing'; id: string }
  | { type: 'equipClothing'; id: string }
  | { type: 'markStorySeen'; storyId: string }
  | { type: 'borrow'; amount: number }
  | { type: 'repay'; amount: number }
  | { type: 'sideJob'; job: SideJobId; nowMs: number }
  | { type: 'sleep' }
  | { type: 'claimTask'; taskId: string; nowMs?: number }
  | { type: 'claimWeeklyTask'; taskId: string; nowMs?: number }
  | { type: 'claimSeasonPassTier'; tier: number; track: 'free' | 'pro'; nowMs?: number }
  | { type: 'claimAllSeasonPass'; nowMs?: number }
  | { type: 'useVaultEnergy'; nowMs?: number }
  | { type: 'useVaultAntistress'; nowMs?: number }
  | { type: 'useVaultTicket'; ticketId: BoostVaultTicketId; nowMs?: number }
  | { type: 'buyRiskyP2P'; offerId: string; amountUsd: number }
  | { type: 'resolveStreetEvent'; choice: 'a' | 'b' }
  | { type: 'spotTrade'; side: SpotSide; qty: number; nowMs: number }
  | { type: 'setSpotProtection'; coinId: CoinId; tpPct: number | null; slPct: number | null; trailingPct: number | null; nowMs?: number }
  | { type: 'startTradingChallenge'; nowMs?: number }
  | { type: 'claimTradingChallenge'; nowMs?: number }
  | { type: 'createLimitOrder'; side: SpotSide; qty: number; targetPrice: number; nowMs: number }
  | { type: 'cancelLimitOrder'; orderId: string }
  | { type: 'setLeverage'; leverage: number }
  | { type: 'openFutures'; side: 'long' | 'short'; margin: number; tpPct: number | null; slPct: number | null; nowMs?: number }
  | { type: 'updateFuturesTpSl'; tpPct: number | null; slPct: number | null; breakeven?: boolean }
  | { type: 'closeFutures'; nowMs: number }
  | { type: 'buyEscrowP2P'; sellerId: string; amountUsd: number }
  | { type: 'createUserP2pOrder'; side: 'buy' | 'sell'; coinId: CoinId; qty: number; rate: number; method: string; nowMs: number }
  | { type: 'cancelUserP2pOrder'; orderId: string }
  | { type: 'joinSyndicate'; syndicateId: string; clan?: CustomSyndicate; nowMs: number }
  | { type: 'leaveSyndicate'; nowMs: number }
  | { type: 'createCustomSyndicate'; tag: string; name: string; icon: string; motto?: string; nowMs: number }
  | { type: 'contributeClan'; amountUsd: number }
  | { type: 'buyClanUpgrade'; upgradeId: string }
  | { type: 'resetClanResearch' }
  | { type: 'equipCosmetic'; cosmeticId: string }
  | { type: 'equipMessageFrame'; frameId: string }
  | { type: 'equipNameStyle'; styleId: string }
  | { type: 'buyUiTheme'; themeId: string }
  | { type: 'equipUiTheme'; themeId: string }
  | { type: 'equipAvatar'; avatar: string }
  | { type: 'claimStreak'; nowMs: number }
  | { type: 'bindReferralCode'; code: string; nowMs: number }
  | { type: 'claimInviteeBonus'; nowMs: number }
  | { type: 'claimInviterReward'; inviteeId: string; nowMs: number }
  | { type: 'claimReferralMilestone'; milestoneId: string }
  | { type: 'applyVerifiedStarPurchase'; skuId: string; chargeId: string; nowMs: number }
  | { type: 'enterListing'; stake: number; nowMs: number }
  | { type: 'sellListing'; nowMs: number }
  | { type: 'settleExpiredListing'; nowMs: number }
  | {
      type: 'openOption';
      coinId: CoinId;
      direction: OptionDirection;
      durationSec: OptionDurationSec;
      stake: number;
      nowMs: number;
    }
  | { type: 'settleOption'; nowMs: number }
  | {
      type: 'recordMinigameResult';
      game: 'mafia' | 'battleship' | 'battleship_bot' | 'race';
      won: boolean;
      nowMs?: number;
    }
  | { type: 'openStake'; coinId: CoinId; termId: StakingTermId; qty: number; nowMs?: number }
  | { type: 'claimStakeReward'; positionId: string; nowMs?: number }
  | { type: 'compoundStake'; positionId: string; nowMs?: number }
  | { type: 'unstakePosition'; positionId: string; confirmEarly?: boolean; nowMs?: number }
  | {
      type: 'openGridBot';
      coinId: CoinId;
      lowerPrice: number;
      upperPrice: number;
      levels: number;
      budgetUsd: number;
      stopLossBelowPct?: number | null;
      nowMs?: number;
    }
  | { type: 'harvestGridBotProfit'; botId: string; nowMs?: number }
  | { type: 'stopGridBot'; botId: string; keepCoins?: boolean; nowMs?: number };

export type CommandSfx =
  | 'click'
  | 'nav'
  | 'toggle'
  | 'cancel'
  | 'error'
  | 'loss'
  | 'trade'
  | 'cash'
  | 'pay'
  | 'consume'
  | 'equip'
  | 'upgrade'
  | 'home_unlock'
  | 'car_buy'
  | 'reward'
  | 'friend_add'
  | 'work'
  | 'win'
  | 'sleep';

export type CommandError =
  | 'noMoney'
  | 'limit'
  | 'noFocus'
  | 'maxStress'
  | 'locked'
  | 'invalid'
  | 'already'
  | 'busy'
  | 'cooldown';

export interface LocalizedText {
  ru: string;
  en: string;
}

export interface CommandContext {
  coins: Coin[];
  rng?: Rng;
}

export interface CommandResult {
  ok: boolean;
  state: GameState;
  error?: CommandError;
  sfx?: CommandSfx;
  msg?: LocalizedText;
  /** RNG position before the command; with state.rngSeed it lets a server replay the outcome. */
  rngFrom?: number;
}

export const round2 = (n: number) => Number(n.toFixed(2));
export const clampFocus = (state: GameState, n: number) =>
  Math.max(0, Math.min(getMaxFocus(state), Math.round(n)));
export const clampStress = (state: GameState, n: number) =>
  Math.max(0, Math.min(getMaxStress(state), Math.round(n)));
export const isAtMaxStress = (state: GameState) => state.stress <= 0;

export function fail(state: GameState, error: CommandError, msg?: LocalizedText, sfx: CommandSfx = 'error'): CommandResult {
  return { ok: false, state, error, msg, sfx };
}

export const noMoneyMsg: LocalizedText = { ru: I18N.ru.noMoney, en: I18N.en.noMoney };

export const maxStressMsg: LocalizedText = {
  ru: 'У вас трясутся руки, спокойствие на нуле (Восстановите 🧠)',
  en: 'Your hands are shaking, calm reserve hit 0 (Restore 🧠)',
};

export function notEnoughFocusMsg(needed: number, cur: number): LocalizedText {
  const curInt = Math.floor(Math.max(0, cur));
  return {
    ru: `Не хватает энергии (нужно ${needed}, сейчас ${curInt}). Поспите или купите еду в Магазине.`,
    en: `Not enough energy (need ${needed}, have ${curInt}). Sleep or buy food in the Shop.`,
  };
}

export function usd(n: number, digits = 2) {
  return `$${n.toFixed(digits)}`;
}
