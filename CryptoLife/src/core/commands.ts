import {
  AVATARS,
  CARS,
  CLAN_MAX_RESEARCH_NODES,
  CLAN_UPGRADES,
  CLOTHES,
  CONSUMABLES,
  COSMETICS,
  DAILY_ALL_COMPLETE_BONUS,
  DAILY_TASKS,
  DAY_SECONDS,
  HOUSING,
  I18N,
  MESSAGE_FRAMES,
  NEWS_ITEMS,
  P2P_SELLERS,
  SEASON_PASS_TIERS,
  STREAK_REWARDS,
  STREET_EVENTS,
  UPGRADES,
  WEEKLY_ALL_COMPLETE_BONUS,
  WEEKLY_TASKS,
} from '../data/gameData';
import {
  canClaimStreakToday,
  canWorkSideJob,
  CLAN_REJOIN_COOLDOWN_MS,
  formatCoinQty,
  formatDurationHhMmSs,
  formatShortTime,
  formatUsd,
  generateSystemScamP2POffers,
  getActiveDailyEvent,
  getAvailableBankLoan,
  getAvailableLeverages,
  getActionFocusCost,
  getBankLoanLimit,
  getClanLevelProgress,
  getEffectiveP2pSellerDailyLimit,
  getFuturesPnl,
  getFuturesRawPnl,
  getIsoWeekKey,
  getMaxBankRepay,
  getMaxFocus,
  getMaxLimitOrders,
  getMaxStress,
  getNetWorth,
  getNextStreakDay,
  getPlayerClanRoleId,
  getSeasonClockState,
  getSeasonPoints,
  getShopBonuses,
  getSpotExecutionPrices,
  getSpotFeeRate,
  getSpotOrderImpactSlip,
  getStatusModifiers,
  getStoryPurchaseGate,
  getStreetEventScale,
  getTodayDateKey,
  getTournamentBonusMult,
  getUpdatedAvgEntry,
  getUtcDateKey,
  getWeekendSprintInfo,
  getYesterdayDateKey,
  hasClan,
  isUserOrderFillable,
} from '../utils/gameEngine';
import type {
  BoostVaultTicketId,
  Coin,
  CoinId,
  CopyTraderProfile,
  CustomSyndicate,
  GameState,
  OptionDirection,
  OptionDurationSec,
  SideJobId,
  SpotSide,
} from '../types/game';
import { BALANCE, getDailyQuestHousingMult, getNewsAnalysisCost } from './balance';
import {
  BOOST_ID_TO_TICKET_ID,
  BOOST_VAULT_CAPS,
  BOOST_VAULT_TICKET_BY_ID,
  depositRewardToBoostVault,
  normalizeBoostVault,
} from './boostVault';
import {
  DONATE_CONFIG,
  getDailyCashPacksUsed,
  getDonateSku,
  getPremiumAvatar,
  hasSeasonPassPro,
} from './donate';
import {
  canBindReferralCode,
  getDailyReferralClaimsUsed,
  getQualifiedInviteeCount,
  getReferralQualification,
  isValidReferralCode,
  normalizeReferralCode,
  REFERRAL_CONFIG,
  REFERRAL_MILESTONES,
} from './referral';
import { createCounterRng, type Rng } from './rng';
import { rollP2pFillDelayMs } from './world';
import {
  getListingMaxStake,
  getListingRoundOutcome,
  getListingRoundState,
} from './listing';
import {
  evaluateOptionOutcome,
  getOptionHardCap,
  getOptionPayoutMult,
} from './options';
import {
  computeCopySessionState,
  getCopyHardCap,
  getCopyStyleParams,
  normalizeCopyStyle,
  normalizeFavCoins,
} from './copytrade';
import {
  getTradingChallengeProgress,
  getTradingChallengeReward,
  getTradingChallengeWindow,
} from './tradingChallenge';
import { PRESTIGE_TIERS } from './prestige';
import { DEFAULT_NAME_STYLE_ID, NAME_STYLES } from './nameStyles';

function updateTradingChallengeOnTrade(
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
  const liveRoi = Number((((nextNetWorth - baseNw) / baseNw) * 100).toFixed(2));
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
  | { type: 'openFutures'; side: 'long' | 'short'; margin: number; tpPct: number | null; slPct: number | null }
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
      type: 'startCopyTrade';
      trader: CopyTraderProfile;
      stake: number;
      stopLossPct: number;
      nowMs: number;
    }
  | { type: 'stopCopyTrade'; nowMs: number }
  | { type: 'settleFinishedCopyTrade'; nowMs: number }
  | {
      type: 'recordMinigameResult';
      game: 'mafia' | 'battleship' | 'battleship_bot' | 'race';
      won: boolean;
      nowMs?: number;
    };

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

const round2 = (n: number) => Number(n.toFixed(2));
const clampFocus = (state: GameState, n: number) =>
  Math.max(0, Math.min(getMaxFocus(state), Math.round(n)));
const clampStress = (state: GameState, n: number) =>
  Math.max(0, Math.min(getMaxStress(state), Math.round(n)));
const isAtMaxStress = (state: GameState) => state.stress <= 0;

function fail(state: GameState, error: CommandError, msg?: LocalizedText, sfx: CommandSfx = 'error'): CommandResult {
  return { ok: false, state, error, msg, sfx };
}

const noMoneyMsg: LocalizedText = { ru: I18N.ru.noMoney, en: I18N.en.noMoney };

const maxStressMsg: LocalizedText = {
  ru: 'У вас трясутся руки, спокойствие на нуле (Восстановите 🧠)',
  en: 'Your hands are shaking, calm reserve hit 0 (Restore 🧠)',
};

function notEnoughFocusMsg(needed: number, cur: number): LocalizedText {
  const curInt = Math.floor(Math.max(0, cur));
  return {
    ru: `Не хватает энергии (нужно ${needed}, сейчас ${curInt}). Поспите или купите еду в Магазине.`,
    en: `Not enough energy (need ${needed}, have ${curInt}). Sleep or buy food in the Shop.`,
  };
}

function usd(n: number, digits = 2) {
  return `$${n.toFixed(digits)}`;
}

/**
 * Pure game rules: (state, command) -> new state plus a description of what the
 * UI should play/show. No React, no timers, no Math.random: randomness comes
 * from the seeded counter RNG stored in the state, so the same function can run
 * in a Supabase Edge Function and reproduce the client's outcome exactly.
 */
export function applyCommand(state: GameState, cmd: GameCommand, ctx: CommandContext): CommandResult {
  if (ctx.rng) return runCommand(state, cmd, ctx, ctx.rng);
  const rng = createCounterRng(state.rngSeed, state.rngCounter);
  const res = runCommand(state, cmd, ctx, rng);
  if (!res.ok) return res;
  return { ...res, rngFrom: state.rngCounter, state: { ...res.state, rngCounter: rng.cursor() } };
}

function runCommand(state: GameState, cmd: GameCommand, ctx: CommandContext, rng: Rng): CommandResult {
  const allowedWhileBusy =
    cmd.type === 'equipCosmetic' ||
    cmd.type === 'equipMessageFrame' ||
    cmd.type === 'equipNameStyle' ||
    cmd.type === 'equipAvatar' ||
    cmd.type === 'equipClothing' ||
    cmd.type === 'markStorySeen' ||
    cmd.type === 'applyVerifiedStarPurchase' ||
    cmd.type === 'settleExpiredListing' ||
    cmd.type === 'settleOption' ||
    cmd.type === 'settleFinishedCopyTrade' ||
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

  switch (cmd.type) {
    case 'analyzeNews': {
      const item = NEWS_ITEMS[state.newsIndex % NEWS_ITEMS.length] || NEWS_ITEMS[0];
      if (state.newsAnalyzedIds.includes(item.id)) {
        return { ok: false, state, error: 'already', sfx: 'click' };
      }
      const cost = getNewsAnalysisCost(getNetWorth(state, ctx.coins));
      if (state.balance < cost) return fail(state, 'noMoney', noMoneyMsg);
      return {
        ok: true,
        sfx: 'trade',
        msg: { ru: 'Разбор новости открыт', en: 'Impact unlocked' },
        state: {
          ...state,
          balance: round2(state.balance - cost),
          newsAnalyzedIds: [...state.newsAnalyzedIds, item.id],
        },
      };
    }

    case 'buyConsumable': {
      const item = CONSUMABLES.find((c) => c.id === cmd.id);
      if (!item) return fail(state, 'invalid');
      if (item.stressGain > 0 && isAtMaxStress(state)) {
        return fail(state, 'maxStress', maxStressMsg);
      }
      if (state.balance < item.price) return fail(state, 'noMoney', noMoneyMsg);
      const sb = getShopBonuses(state);
      const m = getStatusModifiers(state);
      const gainFocus = Math.max(1, Math.round((item.focusGain + sb.foodFocusBonus) * m.recoveryMult));
      const netStress =
        item.stressGain < 0
          ? Math.min(-1, Math.round((item.stressGain - sb.foodStressRelief) * m.recoveryMult))
          : Math.max(0, Math.round(item.stressGain * sb.stressMult * m.stressGainMult));
      const displayCalm = -netStress;
      const text = `${item.icon} ⚡ +${gainFocus} | 🧠 ${displayCalm > 0 ? `+${displayCalm}` : displayCalm}`;
      return {
        ok: true,
        sfx: 'consume',
        msg: { ru: text, en: text },
        state: {
          ...state,
          balance: round2(state.balance - item.price),
          focus: clampFocus(state, state.focus + gainFocus),
          stress: clampStress(state, state.stress + displayCalm),
        },
      };
    }

    case 'buyUpgrade': {
      const upg = UPGRADES.find((u) => u.id === cmd.id);
      if (!upg) return fail(state, 'invalid');
      if (state.upgrades[cmd.id]) return fail(state, 'already', undefined, 'error');
      if (state.balance < upg.price) return fail(state, 'noMoney', noMoneyMsg);
      return {
        ok: true,
        sfx: 'upgrade',
        msg: { ru: `${upg.icon} ${upg.ruName}`, en: `${upg.icon} ${upg.enName}` },
        state: {
          ...state,
          balance: round2(state.balance - upg.price),
          upgrades: { ...state.upgrades, [cmd.id]: true },
        },
      };
    }

    case 'buyHousing': {
      const targetIdx = HOUSING.findIndex((h) => h.id === cmd.id);
      if (targetIdx < 0) return fail(state, 'invalid');
      const home = HOUSING[targetIdx];
      const gate = getStoryPurchaseGate(state, 'housing', cmd.id);
      if (gate.status === 'owned') return fail(state, 'already', undefined, 'click');
      if (!gate.allowed) {
        if (gate.status === 'blocked_by_other_category') {
          const isCloth = gate.redirectCategory === 'clothing';
          return fail(state, 'locked', {
            ru: isCloth
              ? `По очереди сюжета сначала купи одежду #${gate.requiredStepNum}: «${gate.requiredNameRu}»`
              : `По очереди сюжета сначала купи транспорт #${gate.requiredStepNum}: «${gate.requiredNameRu}»`,
            en: isCloth
              ? `By story order, unlock outfit #${gate.requiredStepNum} first: "${gate.requiredNameEn}"`
              : `By story order, buy vehicle #${gate.requiredStepNum} first: "${gate.requiredNameEn}"`,
          });
        }
        return fail(state, 'locked', {
          ru: `Сначала открой предыдущую ступень жилья: «${gate.requiredNameRu}»`,
          en: `Unlock the previous housing tier first: "${gate.requiredNameEn}"`,
        });
      }
      if (home.price > 0 && state.balance < home.price) return fail(state, 'noMoney', noMoneyMsg);
      const nextState: GameState = { ...state, balance: round2(state.balance - home.price), housingId: home.id };
      nextState.focus = clampFocus(nextState, nextState.focus);
      nextState.stress = clampStress(nextState, nextState.stress);
      return {
        ok: true,
        sfx: 'home_unlock',
        msg: { ru: `${home.icon} ${home.ruName}`, en: `${home.icon} ${home.enName}` },
        state: nextState,
      };
    }

    case 'buyCar': {
      const targetIdx = CARS.findIndex((c) => c.id === cmd.id);
      if (targetIdx < 0) return fail(state, 'invalid');
      const car = CARS[targetIdx];
      const gate = getStoryPurchaseGate(state, 'car', cmd.id);
      if (gate.status === 'owned') return fail(state, 'already', undefined, 'error');
      if (!gate.allowed) {
        if (gate.status === 'blocked_by_other_category') {
          const isCloth = gate.redirectCategory === 'clothing';
          return fail(state, 'locked', {
            ru: isCloth
              ? `По очереди сюжета сначала купи одежду #${gate.requiredStepNum}: «${gate.requiredNameRu}»`
              : `По очереди сюжета сначала улучши жильё #${gate.requiredStepNum}: «${gate.requiredNameRu}»`,
            en: isCloth
              ? `By story order, unlock outfit #${gate.requiredStepNum} first: "${gate.requiredNameEn}"`
              : `By story order, upgrade housing #${gate.requiredStepNum} first: "${gate.requiredNameEn}"`,
          });
        }
        return fail(state, 'locked', {
          ru: `Сначала купи предыдущую машину: «${gate.requiredNameRu}»`,
          en: `Buy the previous vehicle first: "${gate.requiredNameEn}"`,
        });
      }
      if (car.price > 0 && state.balance < car.price) return fail(state, 'noMoney', noMoneyMsg);
      const nextState: GameState = { ...state, balance: round2(state.balance - car.price), carId: car.id };
      nextState.focus = clampFocus(nextState, nextState.focus);
      nextState.stress = clampStress(nextState, nextState.stress);
      return {
        ok: true,
        sfx: 'car_buy',
        msg: { ru: `${car.icon} ${car.ruName}`, en: `${car.icon} ${car.enName}` },
        state: nextState,
      };
    }

    case 'buyClothing': {
      const targetIdx = CLOTHES.findIndex((c) => c.id === cmd.id);
      if (targetIdx < 0) return fail(state, 'invalid');
      const item = CLOTHES[targetIdx];
      const gate = getStoryPurchaseGate(state, 'clothing', cmd.id);
      if (!gate.allowed) {
        if (gate.status === 'owned') return fail(state, 'already', undefined, 'error');
        if (gate.status === 'blocked_by_other_category') {
          const catLabelRu = gate.redirectCategory === 'cars' ? 'транспорт' : 'жильё';
          const catLabelEn = gate.redirectCategory === 'cars' ? 'ride' : 'housing';
          return fail(state, 'locked', {
            ru: `Сначала открой по сюжету ${catLabelRu}: «${gate.requiredNameRu}»`,
            en: `Unlock story ${catLabelEn} first: "${gate.requiredNameEn}"`,
          });
        }
        return fail(state, 'locked', {
          ru: `Сначала купи предыдущий образ: «${gate.requiredNameRu}»`,
          en: `Unlock the previous outfit first: "${gate.requiredNameEn}"`,
        });
      }
      if (item.price > 0 && state.balance < item.price) return fail(state, 'noMoney', noMoneyMsg);
      const ownedList = Array.isArray(state.ownedClothingIds) && state.ownedClothingIds.length
        ? state.ownedClothingIds
        : ['cloth_rags'];
      const nextOwned = Array.from(new Set([...ownedList, item.id]));
      const nextState: GameState = {
        ...state,
        balance: round2(state.balance - item.price),
        clothingId: item.id,
        ownedClothingIds: nextOwned,
      };
      nextState.focus = clampFocus(nextState, nextState.focus);
      nextState.stress = clampStress(nextState, nextState.stress);
      return {
        ok: true,
        sfx: 'equip',
        msg: { ru: `${item.icon} ${item.ruName}`, en: `${item.icon} ${item.enName}` },
        state: nextState,
      };
    }

    case 'equipClothing': {
      const item = CLOTHES.find((c) => c.id === cmd.id);
      if (!item) return fail(state, 'invalid');
      const ownedList = Array.isArray(state.ownedClothingIds) && state.ownedClothingIds.length
        ? state.ownedClothingIds
        : ['cloth_rags'];
      if (!ownedList.includes(item.id) && item.id !== 'cloth_rags') {
        return fail(state, 'locked', {
          ru: 'Сначала купи эту одежду в Магазине',
          en: 'Buy this outfit in the Shop first',
        });
      }
      if (state.clothingId === item.id) return fail(state, 'already', undefined, 'click');
      return {
        ok: true,
        sfx: 'equip',
        msg: { ru: `Надето: ${item.ruName}`, en: `Equipped: ${item.enName}` },
        state: {
          ...state,
          clothingId: item.id,
        },
      };
    }

    case 'markStorySeen': {
      const sid = String(cmd.storyId || '').trim();
      if (!sid) return fail(state, 'invalid');
      const seen = Array.isArray(state.storySeenIds) ? state.storySeenIds : [];
      if (seen.includes(sid)) {
        return { ok: true, state };
      }
      return {
        ok: true,
        sfx: 'click',
        state: {
          ...state,
          storySeenIds: [...seen, sid],
        },
      };
    }

    case 'buyPrestige': {
      const idx = PRESTIGE_TIERS.findIndex((p) => p.id === cmd.id);
      if (idx < 0) return fail(state, 'invalid');
      const tier = PRESTIGE_TIERS[idx];
      if (state.upgrades?.[tier.id]) {
        return fail(state, 'already', {
          ru: 'Этот статус уже открыт',
          en: 'This prestige tier is already unlocked',
        });
      }
      if (idx > 0 && !state.upgrades?.[PRESTIGE_TIERS[idx - 1].id]) {
        const prev = PRESTIGE_TIERS[idx - 1];
        return fail(state, 'locked', {
          ru: `Сначала открой «${prev.ruTitle}»`,
          en: `Unlock "${prev.enTitle}" first`,
        });
      }
      if (state.balance < tier.cost) return fail(state, 'noMoney', noMoneyMsg);
      return {
        ok: true,
        sfx: 'home_unlock',
        msg: {
          ru: `${tier.icon} ${tier.ruTitle} | +${tier.seasonPtsReward} очк. сезона`,
          en: `${tier.icon} ${tier.enTitle} | +${tier.seasonPtsReward} season pts`,
        },
        state: {
          ...state,
          balance: round2(state.balance - tier.cost),
          upgrades: {
            ...state.upgrades,
            [tier.id]: true,
          },
          seasonBonusPoints: Math.max(
            0,
            Math.round((state.seasonBonusPoints || 0) + tier.seasonPtsReward)
          ),
        },
      };
    }

    case 'borrow': {
      if (isAtMaxStress(state)) return fail(state, 'maxStress', maxStressMsg);
      if (!Number.isFinite(cmd.amount) || cmd.amount <= 0) {
        return fail(state, 'invalid');
      }
      const cap = getBankLoanLimit(state.housingId, state.p2pTrust);
      const take = Math.min(getAvailableBankLoan(state.debt, state.housingId, state.p2pTrust), cmd.amount);
      if (!(take > 0)) {
        return fail(state, 'limit', {
          ru: `Лимит займа ($${cap}) исчерпан — улучши жильё`,
          en: `Credit limit ($${cap}) reached — upgrade housing`,
        });
      }
      return {
        ok: true,
        sfx: 'cash',
        msg: { ru: `+${usd(take, 0)}`, en: `+${usd(take, 0)}` },
        state: {
          ...state,
          debt: round2(state.debt + take),
          balance: round2(state.balance + take),
          stress: clampStress(state, state.stress - BALANCE.bank.borrowStress),
        },
      };
    }

    case 'repay': {
      if (!Number.isFinite(cmd.amount) || cmd.amount <= 0) {
        return fail(state, 'invalid');
      }
      const pay = Math.min(getMaxBankRepay(state.debt, state.balance), cmd.amount);
      if (!(pay > 0)) return fail(state, 'noMoney', noMoneyMsg);
      if (state.debt >= 1 && pay < 1) {
        return fail(state, 'invalid', { ru: 'Мин. платёж $1', en: 'Min repayment $1' });
      }
      const nextDebt = Math.max(0, round2(state.debt - pay));
      const earnsRelief = nextDebt === 0 && pay >= 20;
      return {
        ok: true,
        sfx: earnsRelief ? 'reward' : 'pay',
        msg: { ru: `-${usd(pay, 0)}`, en: `-${usd(pay, 0)}` },
        state: {
          ...state,
          balance: round2(state.balance - pay),
          debt: nextDebt,
          stress: earnsRelief ? clampStress(state, state.stress + BALANCE.bank.repayStressRelief) : state.stress,
        },
      };
    }

    case 'sideJob': {
      if (state.activeSideJob) {
        return fail(state, 'busy', {
          ru: 'Смена уже идёт — дождись завершения',
          en: 'Shift already in progress',
        });
      }
      if (state.sleepSecLeft > 0) {
        return fail(state, 'busy', {
          ru: 'Сначала выспись!',
          en: 'Finish resting first!',
        });
      }
      if (!canWorkSideJob(state, ctx.coins)) {
        const cap = BALANCE.sideJob.maxGrossAssets;
        return fail(state, 'locked', {
          ru: `Подработка доступна при активах ≤ $${cap}`,
          en: `Side jobs require gross assets ≤ $${cap}`,
        });
      }
      if (isAtMaxStress(state)) return fail(state, 'maxStress', maxStressMsg);
      const cfg = BALANCE.sideJob[cmd.job];
      const nowMs = Number.isFinite(cmd.nowMs) ? cmd.nowMs : Date.now();
      const focusCost = cfg.focusCost;
      const stressGain = cfg.stressGain;
      if (state.focus < focusCost) {
        return fail(state, 'noFocus', notEnoughFocusMsg(focusCost, state.focus));
      }
      const payout = cfg.payout;
      const durationSec = cfg.timeCostSec;
      const fmtShiftDur = (sec: number, en: boolean) => {
        if (sec < 60) return `${sec}${en ? 's' : 'с'}`;
        const m = Math.floor(sec / 60);
        const sRem = sec % 60;
        if (sRem === 0) return `${m}${en ? 'm' : 'м'}`;
        return en ? `${m}m ${sRem}s` : `${m}м ${sRem}с`;
      };
      return {
        ok: true,
        sfx: 'work',
        msg: {
          ru: `Смена началась (${fmtShiftDur(durationSec, false)}) | +$${payout} по завершении`,
          en: `Shift started (${fmtShiftDur(durationSec, true)}) | +$${payout} on finish`,
        },
        state: {
          ...state,
          focus: Math.max(0, state.focus - focusCost),
          activeSideJob: {
            job: cmd.job,
            startedAtMs: nowMs,
            endsAtMs: nowMs + durationSec * 1000,
            durationSec,
            payout,
            stressGain,
          },
        },
      };
    }

    case 'sleep': {
      if (state.activeSideJob) {
        return fail(state, 'busy', {
          ru: 'Сначала доработай смену!',
          en: 'Finish your shift first!',
        });
      }
      if (state.sleepSecLeft > 0 || state.sleptToday) {
        return { ok: false, state, error: 'already' };
      }
      return {
        ok: true,
        sfx: 'sleep',
        state: { ...state, sleptToday: true, sleepSecLeft: BALANCE.sleep.durationSec },
      };
    }

    case 'claimTask': {
      const task = DAILY_TASKS.find((t) => t.id === cmd.taskId);
      if (
        !task ||
        state.claimedDailyTaskIds.includes(task.id) ||
        (state.dailyStats[task.statKey] ?? 0) < task.target
      ) {
        return { ok: false, state, error: 'invalid' };
      }
      const nowMs = typeof cmd.nowMs === 'number' && Number.isFinite(cmd.nowMs) ? cmd.nowMs : Date.now();
      const ev = getActiveDailyEvent(undefined, nowMs);
      const weekend = getWeekendSprintInfo(nowMs);
      const cashMult =
        (ev.dailyTaskCashMult ?? 1) *
        weekend.dailyQuestCashMult *
        getDailyQuestHousingMult(state.housingId);
      const baseCash = Math.round(task.rewardCash * cashMult);
      const nextClaimed = [...state.claimedDailyTaskIds, task.id];
      const allCompleted = DAILY_TASKS.every((dt) => nextClaimed.includes(dt.id));
      const bonusCash = allCompleted ? Math.round(DAILY_ALL_COMPLETE_BONUS.cash * cashMult) : 0;
      const bonusFocus = allCompleted ? DAILY_ALL_COMPLETE_BONUS.focus : 0;
      const bonusStress = allCompleted ? DAILY_ALL_COMPLETE_BONUS.stress : 0;
      const totalCash = baseCash + bonusCash;
      const totalFocus = task.rewardFocus + bonusFocus;
      const totalStress = task.rewardStress + bonusStress;
      const dep = depositRewardToBoostVault(
        state.boostVault,
        { focus: totalFocus, stress: totalStress },
        nowMs
      );
      const vaultNoteRu: string[] = [];
      const vaultNoteEn: string[] = [];
      if (dep.storedEnergy > 0) {
        vaultNoteRu.push(`+${dep.storedEnergy}⚡`);
        vaultNoteEn.push(`+${dep.storedEnergy}⚡`);
      }
      if (dep.storedStress > 0) {
        vaultNoteRu.push(`+${dep.storedStress}🧠`);
        vaultNoteEn.push(`+${dep.storedStress}🧠`);
      }
      const vaultSuffixRu = vaultNoteRu.length > 0 ? ` | ${vaultNoteRu.join(' ')} на склад` : '';
      const vaultSuffixEn = vaultNoteEn.length > 0 ? ` | ${vaultNoteEn.join(' ')} to Vault` : '';
      return {
        ok: true,
        sfx: allCompleted ? 'win' : 'reward',
        msg: allCompleted
          ? {
              ru: `Все ежедневные задания выполнены! +$${totalCash} (вкл. бонус +$${bonusCash})${vaultSuffixRu}`,
              en: `All daily quests complete! +$${totalCash} (incl. +$${bonusCash} bonus)${vaultSuffixEn}`,
            }
          : {
              ru: `${I18N.ru.taskClaimed} +$${totalCash}${vaultSuffixRu}`,
              en: `${I18N.en.taskClaimed} +$${totalCash}${vaultSuffixEn}`,
            },
        state: {
          ...state,
          dailyQuestDate: state.dailyQuestDate || getTodayDateKey(new Date(nowMs)),
          claimedDailyTaskIds: nextClaimed,
          balance: round2(state.balance + totalCash),
          focus: dep.overflowEnergy > 0 ? clampFocus(state, state.focus + dep.overflowEnergy) : state.focus,
          stress: dep.overflowStress > 0 ? clampStress(state, state.stress + dep.overflowStress) : state.stress,
          boostVault: dep.vault,
        },
      };
    }

    case 'claimWeeklyTask': {
      const task = WEEKLY_TASKS.find((t) => t.id === cmd.taskId);
      const claimed = state.claimedWeeklyTaskIds ?? [];
      const weekly = state.weeklyStats ?? { tradesWeek: 0, jobsWeek: 0, p2pWeek: 0, minigamesWeek: 0 };
      if (!task || claimed.includes(task.id) || (weekly[task.statKey] ?? 0) < task.target) {
        return { ok: false, state, error: 'invalid' };
      }
      const nowMs = typeof cmd.nowMs === 'number' && Number.isFinite(cmd.nowMs) ? cmd.nowMs : Date.now();
      const nextClaimed = [...claimed, task.id];
      const allCompleted = WEEKLY_TASKS.every((wt) => nextClaimed.includes(wt.id));
      const totalCash = task.rewardCash + (allCompleted ? WEEKLY_ALL_COMPLETE_BONUS.cash : 0);
      const totalSeasonPts = task.rewardSeasonPts + (allCompleted ? WEEKLY_ALL_COMPLETE_BONUS.seasonPts : 0);
      const totalFocus = task.rewardFocus + (allCompleted ? WEEKLY_ALL_COMPLETE_BONUS.focus : 0);
      const totalStress = task.rewardStress + (allCompleted ? WEEKLY_ALL_COMPLETE_BONUS.stress : 0);
      const dep = depositRewardToBoostVault(
        state.boostVault,
        { focus: totalFocus, stress: totalStress },
        nowMs
      );
      const vaultNoteRu: string[] = [];
      const vaultNoteEn: string[] = [];
      if (dep.storedEnergy > 0) {
        vaultNoteRu.push(`+${dep.storedEnergy}⚡`);
        vaultNoteEn.push(`+${dep.storedEnergy}⚡`);
      }
      if (dep.storedStress > 0) {
        vaultNoteRu.push(`+${dep.storedStress}🧠`);
        vaultNoteEn.push(`+${dep.storedStress}🧠`);
      }
      const vaultSuffixRu = vaultNoteRu.length > 0 ? ` | ${vaultNoteRu.join(' ')} на склад` : '';
      const vaultSuffixEn = vaultNoteEn.length > 0 ? ` | ${vaultNoteEn.join(' ')} to Vault` : '';
      return {
        ok: true,
        sfx: allCompleted ? 'win' : 'reward',
        msg: allCompleted
          ? {
              ru: `Недельный контракт закрыт полностью! +$${totalCash} | +${totalSeasonPts} очков сезона${vaultSuffixRu}`,
              en: `Weekly contract completed! +$${totalCash} | +${totalSeasonPts} season pts${vaultSuffixEn}`,
            }
          : {
              ru: `Недельный контракт выполнен! +$${totalCash} | +${totalSeasonPts} очков сезона${vaultSuffixRu}`,
              en: `Weekly contract claimed! +$${totalCash} | +${totalSeasonPts} season pts${vaultSuffixEn}`,
            },
        state: {
          ...state,
          weeklyQuestKey: state.weeklyQuestKey || getIsoWeekKey(new Date(nowMs)),
          claimedWeeklyTaskIds: nextClaimed,
          balance: round2(state.balance + totalCash),
          seasonBonusPoints: Math.max(0, Math.round((state.seasonBonusPoints || 0) + totalSeasonPts)),
          focus: dep.overflowEnergy > 0 ? clampFocus(state, state.focus + dep.overflowEnergy) : state.focus,
          stress: dep.overflowStress > 0 ? clampStress(state, state.stress + dep.overflowStress) : state.stress,
          boostVault: dep.vault,
        },
      };
    }

    case 'claimSeasonPassTier': {
      const tierDef = SEASON_PASS_TIERS.find((t) => t.tier === cmd.tier);
      if (!tierDef) return fail(state, 'invalid');
      const nowMs = typeof cmd.nowMs === 'number' && Number.isFinite(cmd.nowMs) ? cmd.nowMs : Date.now();
      const nw = getNetWorth(state, ctx.coins);
      const seasonPts = getSeasonPoints(state, nw);
      if (seasonPts < tierDef.points) {
        return fail(state, 'locked', {
          ru: `Нужно ${tierDef.points.toLocaleString('en-US')} очков сезона`,
          en: `Requires ${tierDef.points.toLocaleString('en-US')} season points`,
        });
      }
      if (cmd.track === 'pro' && !hasSeasonPassPro(state)) {
        return fail(state, 'locked', {
          ru: 'Нужен Сезонный пропуск PRO',
          en: 'Season Pass PRO required',
        });
      }
      const claimedFree = state.seasonPassClaimedFree ?? [];
      const claimedPro = state.seasonPassClaimedPro ?? [];
      if (cmd.track === 'free' && claimedFree.includes(tierDef.tier)) {
        return fail(state, 'already');
      }
      if (cmd.track === 'pro' && claimedPro.includes(tierDef.tier)) {
        return fail(state, 'already');
      }
      const reward = cmd.track === 'pro' ? tierDef.pro : tierDef.free;
      const dep = depositRewardToBoostVault(state.boostVault, reward, nowMs);
      const nextBoosts = { ...state.donate.activeBoosts };
      if (reward.boostId && dep.overflowBoostHours > 0) {
        const tid = BOOST_ID_TO_TICKET_ID[reward.boostId];
        const maxActiveDays = tid ? BOOST_VAULT_TICKET_BY_ID[tid].maxActiveDays : 14;
        const maxCapUntil = nowMs + maxActiveDays * 86_400_000;
        const curUntil = Math.max(nowMs, nextBoosts[reward.boostId] ?? 0);
        nextBoosts[reward.boostId] = Math.max(
          curUntil,
          Math.min(maxCapUntil, curUntil + dep.overflowBoostHours * 3_600_000)
        );
      }
      const partsRu: string[] = [];
      const partsEn: string[] = [];
      if (reward.cash) {
        partsRu.push(`+$${reward.cash}`);
        partsEn.push(`+$${reward.cash}`);
      }
      if (reward.focus) {
        partsRu.push(`+${reward.focus}⚡`);
        partsEn.push(`+${reward.focus}⚡`);
      }
      if (reward.stress) {
        const displayRewardStress = -reward.stress;
        partsRu.push(`${displayRewardStress > 0 ? '+' : ''}${displayRewardStress}🧠`);
        partsEn.push(`${displayRewardStress > 0 ? '+' : ''}${displayRewardStress}🧠`);
      }
      if (reward.boostId && reward.boostHours) {
        partsRu.push(
          dep.storedTickets > 0
            ? `билет ${reward.boostHours}ч`
            : `буст ${reward.boostHours}ч`
        );
        partsEn.push(
          dep.storedTickets > 0
            ? `${reward.boostHours}h ticket`
            : `${reward.boostHours}h boost`
        );
      }
      if (reward.liquidationShields && reward.liquidationShields > 0) {
        partsRu.push(`🛡️ +${reward.liquidationShields} щит`);
        partsEn.push(`🛡️ +${reward.liquidationShields} shield`);
      }
      const hasVaultStored =
        dep.storedEnergy > 0 || dep.storedStress > 0 || dep.storedTickets > 0 || dep.storedShields > 0;
      return {
        ok: true,
        sfx: 'reward',
        msg: {
          ru: `Пропуск | Уровень ${tierDef.tier} (${cmd.track === 'pro' ? 'PRO' : 'Free'}): ${partsRu.join(' | ')}${hasVaultStored ? ' (бусты на складе)' : ''}`,
          en: `Pass Tier ${tierDef.tier} (${cmd.track === 'pro' ? 'PRO' : 'Free'}): ${partsEn.join(' | ')}${hasVaultStored ? ' (saved in Vault)' : ''}`,
        },
        state: {
          ...state,
          balance: round2(state.balance + (reward.cash ?? 0)),
          focus: dep.overflowEnergy > 0 ? clampFocus(state, state.focus + dep.overflowEnergy) : state.focus,
          stress: dep.overflowStress > 0 ? clampStress(state, state.stress + dep.overflowStress) : state.stress,
          donate:
            reward.boostId && dep.overflowBoostHours > 0
              ? { ...state.donate, activeBoosts: nextBoosts }
              : state.donate,
          boostVault: dep.vault,
          seasonPassClaimedFree:
            cmd.track === 'free' ? [...claimedFree, tierDef.tier] : claimedFree,
          seasonPassClaimedPro:
            cmd.track === 'pro' ? [...claimedPro, tierDef.tier] : claimedPro,
        },
      };
    }

    case 'claimAllSeasonPass': {
      const nowMs = typeof cmd.nowMs === 'number' && Number.isFinite(cmd.nowMs) ? cmd.nowMs : Date.now();
      const nw = getNetWorth(state, ctx.coins);
      const seasonPts = getSeasonPoints(state, nw);
      const proActive = hasSeasonPassPro(state);
      const nextFree = [...(state.seasonPassClaimedFree ?? [])];
      const nextPro = [...(state.seasonPassClaimedPro ?? [])];
      const nextBoosts = { ...state.donate.activeBoosts };
      let currentVault = normalizeBoostVault(state.boostVault, nowMs);

      let totalCash = 0;
      let totalFocus = 0;
      let totalStress = 0;
      let overflowEnergyTotal = 0;
      let overflowStressTotal = 0;
      let totalStoredTickets = 0;
      let totalBoostHours = 0;
      let totalShields = 0;
      let claimedCount = 0;
      let hasDirectBoost = false;

      const applyReward = (reward: {
        cash?: number;
        focus?: number;
        stress?: number;
        boostId?: keyof typeof nextBoosts;
        boostHours?: number;
        liquidationShields?: number;
      }) => {
        totalCash += reward.cash ?? 0;
        totalFocus += reward.focus ?? 0;
        totalStress += reward.stress ?? 0;
        const dep = depositRewardToBoostVault(currentVault, reward, nowMs);
        currentVault = dep.vault;
        overflowEnergyTotal += dep.overflowEnergy;
        overflowStressTotal += dep.overflowStress;
        totalStoredTickets += dep.storedTickets;
        totalShields += dep.storedShields;
        if (reward.boostId && reward.boostHours) {
          totalBoostHours += reward.boostHours;
          if (dep.overflowBoostHours > 0) {
            hasDirectBoost = true;
            const tid = BOOST_ID_TO_TICKET_ID[reward.boostId];
            const maxActiveDays = tid ? BOOST_VAULT_TICKET_BY_ID[tid].maxActiveDays : 14;
            const maxCapUntil = nowMs + maxActiveDays * 86_400_000;
            const curUntil = Math.max(nowMs, nextBoosts[reward.boostId] ?? 0);
            nextBoosts[reward.boostId] = Math.max(
              curUntil,
              Math.min(maxCapUntil, curUntil + dep.overflowBoostHours * 3_600_000)
            );
          }
        }
        claimedCount += 1;
      };

      for (const tierDef of SEASON_PASS_TIERS) {
        if (seasonPts < tierDef.points) continue;
        if (!nextFree.includes(tierDef.tier)) {
          nextFree.push(tierDef.tier);
          applyReward(tierDef.free);
        }
        if (proActive && !nextPro.includes(tierDef.tier)) {
          nextPro.push(tierDef.tier);
          applyReward(tierDef.pro);
        }
      }

      if (claimedCount === 0) {
        return fail(state, 'already', {
          ru: 'Нет доступных наград для сбора',
          en: 'No unlocked rewards to claim',
        });
      }

      const partsRu: string[] = [];
      const partsEn: string[] = [];
      if (totalCash > 0) {
        partsRu.push(`+$${round2(totalCash)}`);
        partsEn.push(`+$${round2(totalCash)}`);
      }
      if (totalFocus > 0) {
        partsRu.push(`+${totalFocus}⚡`);
        partsEn.push(`+${totalFocus}⚡`);
      }
      if (totalStress < 0) {
        partsRu.push(`+${Math.abs(totalStress)}🧠`);
        partsEn.push(`+${Math.abs(totalStress)}🧠`);
      }
      if (totalBoostHours > 0) {
        partsRu.push(
          totalStoredTickets > 0
            ? `+${totalStoredTickets} бил. (${totalBoostHours}ч)`
            : `+${totalBoostHours}ч бустов`
        );
        partsEn.push(
          totalStoredTickets > 0
            ? `+${totalStoredTickets} tickets (${totalBoostHours}h)`
            : `+${totalBoostHours}h boosts`
        );
      }
      if (totalShields > 0) {
        partsRu.push(`🛡️ +${totalShields} щит`);
        partsEn.push(`🛡️ +${totalShields} shield`);
      }

      const savedToVault = totalFocus > 0 || totalStress < 0 || totalStoredTickets > 0 || totalShields > 0;
      return {
        ok: true,
        sfx: 'reward',
        msg: {
          ru: `Сезонный пропуск (${claimedCount}): ${partsRu.join(' | ')}${savedToVault ? ' → на склад' : ''}`,
          en: `Season Pass (${claimedCount}): ${partsEn.join(' | ')}${savedToVault ? ' → to Vault' : ''}`,
        },
        state: {
          ...state,
          balance: round2(state.balance + totalCash),
          focus: overflowEnergyTotal > 0 ? clampFocus(state, state.focus + overflowEnergyTotal) : state.focus,
          stress: overflowStressTotal > 0 ? clampStress(state, state.stress + overflowStressTotal) : state.stress,
          donate: hasDirectBoost
            ? { ...state.donate, activeBoosts: nextBoosts }
            : state.donate,
          boostVault: currentVault,
          seasonPassClaimedFree: nextFree,
          seasonPassClaimedPro: nextPro,
        },
      };
    }

    case 'useVaultEnergy': {
      const nowMs = typeof cmd.nowMs === 'number' && Number.isFinite(cmd.nowMs) ? cmd.nowMs : Date.now();
      const vault = normalizeBoostVault(state.boostVault, nowMs);
      if (vault.energyPool <= 0) {
        return fail(state, 'invalid', {
          ru: 'На складе нет запаса энергии',
          en: 'No stored energy in Vault',
        });
      }
      const maxFocus = getMaxFocus(state);
      const missing = Math.max(0, Math.round(maxFocus - state.focus));
      if (missing <= 0) {
        return fail(state, 'limit', {
          ru: 'Энергия уже полная — запас сохранён на складе',
          en: 'Energy is already full — reserve stays in Vault',
        });
      }
      const dailyLeft = Math.max(0, BOOST_VAULT_CAPS.dailyEnergyLimit - vault.dailyEnergyUsed);
      if (dailyLeft <= 0) {
        return fail(state, 'limit', {
          ru: `Дневной лимит склада (${BOOST_VAULT_CAPS.dailyEnergyLimit}⚡) исчерпан — обновится завтра`,
          en: `Daily Vault energy limit (${BOOST_VAULT_CAPS.dailyEnergyLimit}⚡) reached — resets tomorrow`,
        });
      }
      const amount = Math.min(BOOST_VAULT_CAPS.energyUseStep, missing, vault.energyPool, dailyLeft);
      if (amount <= 0) return fail(state, 'limit');
      const nextVault = {
        ...vault,
        energyPool: vault.energyPool - amount,
        dailyEnergyUsed: vault.dailyEnergyUsed + amount,
      };
      return {
        ok: true,
        sfx: 'consume',
        msg: {
          ru: `Склад: +${amount}⚡ энергии (осталось ${nextVault.energyPool}⚡)`,
          en: `Vault: +${amount}⚡ energy (${nextVault.energyPool}⚡ left)`,
        },
        state: {
          ...state,
          focus: clampFocus(state, state.focus + amount),
          boostVault: nextVault,
        },
      };
    }

    case 'useVaultAntistress': {
      const nowMs = typeof cmd.nowMs === 'number' && Number.isFinite(cmd.nowMs) ? cmd.nowMs : Date.now();
      const vault = normalizeBoostVault(state.boostVault, nowMs);
      if (vault.antistressPool <= 0) {
        return fail(state, 'invalid', {
          ru: 'На складе нет запаса спокойствия',
          en: 'No stored calm reserve in Vault',
        });
      }
      const maxStress = getMaxStress(state);
      const missing = Math.max(0, Math.round(maxStress - state.stress));
      if (missing <= 0) {
        return fail(state, 'limit', {
          ru: 'Спокойствие уже полное — запас сохранён на складе',
          en: 'Calm reserve is already full — reserve stays in Vault',
        });
      }
      const dailyLeft = Math.max(0, BOOST_VAULT_CAPS.dailyStressLimit - vault.dailyStressUsed);
      if (dailyLeft <= 0) {
        return fail(state, 'limit', {
          ru: `Дневной лимит спокойствия (${BOOST_VAULT_CAPS.dailyStressLimit}🧠) исчерпан — обновится завтра`,
          en: `Daily Vault calm limit (${BOOST_VAULT_CAPS.dailyStressLimit}🧠) reached — resets tomorrow`,
        });
      }
      const amount = Math.min(BOOST_VAULT_CAPS.antistressUseStep, missing, vault.antistressPool, dailyLeft);
      if (amount <= 0) return fail(state, 'limit');
      const nextVault = {
        ...vault,
        antistressPool: vault.antistressPool - amount,
        dailyStressUsed: vault.dailyStressUsed + amount,
      };
      return {
        ok: true,
        sfx: 'consume',
        msg: {
          ru: `Склад: +${amount}🧠 спокойствия (осталось ${nextVault.antistressPool}🧠)`,
          en: `Vault: +${amount}🧠 calm (${nextVault.antistressPool}🧠 left)`,
        },
        state: {
          ...state,
          stress: clampStress(state, state.stress + amount),
          boostVault: nextVault,
        },
      };
    }

    case 'useVaultTicket': {
      const nowMs = typeof cmd.nowMs === 'number' && Number.isFinite(cmd.nowMs) ? cmd.nowMs : Date.now();
      const def = BOOST_VAULT_TICKET_BY_ID[cmd.ticketId];
      if (!def) return fail(state, 'invalid');
      const vault = normalizeBoostVault(state.boostVault, nowMs);
      const count = vault.tickets[def.id] ?? 0;
      if (count <= 0) {
        return fail(state, 'invalid', {
          ru: 'Нет билетов этого буста на складе',
          en: 'No tickets of this boost in Vault',
        });
      }
      const curUntil = Math.max(nowMs, state.donate.activeBoosts[def.boostId] ?? 0);
      const maxCapUntil = nowMs + def.maxActiveDays * 86_400_000;
      const addedMs = def.hours * 3_600_000;
      if (curUntil >= maxCapUntil - 60_000) {
        return fail(state, 'limit', {
          ru: `Достигнут макс. срок активности (${def.maxActiveDays} дн.) — билет сохранён`,
          en: `Max active duration (${def.maxActiveDays}d) reached — ticket kept`,
        });
      }
      const nextUntil = Math.min(maxCapUntil, curUntil + addedMs);
      const nextTickets = { ...vault.tickets };
      if (count - 1 > 0) {
        nextTickets[def.id] = count - 1;
      } else {
        delete nextTickets[def.id];
      }
      return {
        ok: true,
        sfx: 'reward',
        msg: {
          ru: `Активирован «${def.ruTitle}» (+${def.hours}ч)`,
          en: `Activated "${def.enTitle}" (+${def.hours}h)`,
        },
        state: {
          ...state,
          donate: {
            ...state.donate,
            activeBoosts: {
              ...state.donate.activeBoosts,
              [def.boostId]: nextUntil,
            },
          },
          boostVault: {
            ...vault,
            tickets: nextTickets,
          },
        },
      };
    }

    case 'spotTrade': {
      const coin = ctx.coins.find((c) => c.id === state.selectedCoin) || ctx.coins[0];
      if (!Number.isFinite(cmd.qty) || cmd.qty <= 0) {
        return fail(state, 'invalid', { ru: 'Задай количество монет', en: 'Set coin amount' });
      }
      const spotCooldownMs = BALANCE.spot.tradeCooldownMs;
      const prevSpotAtMs = Math.max(0, Number(state.lastSpotTradeAtMs) || 0);
      const cooldownLeftMs = prevSpotAtMs + spotCooldownMs - cmd.nowMs;
      if (prevSpotAtMs > 0 && cooldownLeftMs > 0 && cooldownLeftMs <= spotCooldownMs) {
        const secLeft = Math.max(1, Math.ceil(cooldownLeftMs / 1000));
        return fail(state, 'cooldown', {
          ru: `Перезарядка спота: подожди ${secLeft}с`,
          en: `Spot cooldown: wait ${secLeft}s`,
        });
      }
      const m = getStatusModifiers(state);
      const feeRate = getSpotFeeRate(state);
      const rawOrderUsd =
        cmd.side === 'sell'
          ? Math.min(Number(state.holdings[coin.id] || 0), cmd.qty) * coin.price
          : Math.min(state.balance, cmd.qty * coin.price);
      const impactSlip = getSpotOrderImpactSlip(state, rawOrderUsd);
      const executionPrices = getSpotExecutionPrices(coin.price, m.spotSlipRate + impactSlip, feeRate);
      const timeStr = formatShortTime(new Date(cmd.nowMs));

      const MIN_COUNTED_TRADE_USD = 10;

      if (cmd.side === 'buy') {
        if (isAtMaxStress(state)) return fail(state, 'maxStress', maxStressMsg);
        const focusCost = getActionFocusCost(state, BALANCE.focusCosts.spotBuy);
        if (state.focus < focusCost) {
          return fail(state, 'noFocus', notEnoughFocusMsg(focusCost, state.focus));
        }
        const effectivePrice = executionPrices.buyPrice;
        const spend = round2(cmd.qty * effectivePrice);
        if (spend <= 0 || spend > state.balance + 0.01) {
          return fail(state, 'noMoney', noMoneyMsg);
        }
        const cappedSpend = Math.min(state.balance, spend);
        const boughtQty = Number((cappedSpend / effectivePrice).toFixed(6));
        if (boughtQty <= 0) return fail(state, 'invalid');
        const countsAsTrade = cappedSpend >= MIN_COUNTED_TRADE_USD;
        const prevQty = Number(state.holdings[coin.id] || 0);
        const nextAvg = getUpdatedAvgEntry(prevQty, state.avgEntryPrices[coin.id], boughtQty, effectivePrice);
        const tInfo = getTournamentBonusMult(state, 'spot', coin.id, cmd.nowMs);
        const nextUnlocked = [...state.unlockedCosmetics];
        if (countsAsTrade && tInfo.whaleHit && !nextUnlocked.includes('cos_whale')) nextUnlocked.push('cos_whale');
        const rawBuyStress =
          2 +
          (m.isTilt ? 3 : m.isPanicked ? 2 : m.isTense ? 1 : 0) +
          (m.isBurnout ? 2 : m.isDrained ? 1 : m.isTired ? 1 : 0);
        const buyStress = Math.max(1, Math.round(rawBuyStress * getShopBonuses(state, cmd.nowMs).stressMult));
        const qtyText = `${formatCoinQty(boughtQty, coin.id)} ${coin.name}`;
        const nextBalanceBuy = round2(state.balance - cappedSpend);
        const nextHoldingsBuy = { ...state.holdings, [coin.id]: Number((prevQty + boughtQty).toFixed(6)) };
        const nextNwBuy = getNetWorth({ ...state, balance: nextBalanceBuy, holdings: nextHoldingsBuy }, ctx.coins);
        return {
          ok: true,
          sfx: 'trade',
          msg: { ru: `${I18N.ru.p2pBuy} ${qtyText}`, en: `${I18N.en.p2pBuy} ${qtyText}` },
          state: {
            ...state,
            balance: nextBalanceBuy,
            focus: Math.max(0, state.focus - focusCost),
            lastSpotTradeAtMs: cmd.nowMs,
            holdings: nextHoldingsBuy,
            avgEntryPrices: { ...state.avgEntryPrices, [coin.id]: nextAvg },
            tradingChallenge: updateTradingChallengeOnTrade(
              state.tradingChallenge,
              coin.id,
              nextNwBuy,
              cmd.nowMs,
              countsAsTrade
            ),
            unlockedCosmetics: nextUnlocked,
            tradeHistory: [
              {
                id: `ts_${cmd.nowMs}_${state.rngCounter}_${state.tradeHistory.length}`,
                kind: 'spot' as const,
                side: 'buy' as const,
                coinId: coin.id,
                qty: boughtQty,
                price: effectivePrice,
                pnlUsd: null,
                day: state.day,
                time: timeStr,
              },
              ...state.tradeHistory,
            ].slice(0, 30),
            stress: clampStress(state, state.stress - buyStress),
            dailyStats: {
              ...state.dailyStats,
              tradesToday: state.dailyStats.tradesToday + (countsAsTrade ? 1 : 0),
            },
            weeklyStats: {
              tradesWeek: (state.weeklyStats?.tradesWeek ?? 0) + (countsAsTrade ? 1 : 0),
              jobsWeek: state.weeklyStats?.jobsWeek ?? 0,
              p2pWeek: state.weeklyStats?.p2pWeek ?? 0,
              minigamesWeek: state.weeklyStats?.minigamesWeek ?? 0,
            },
            stats: {
              ...state.stats,
              tradesCount: state.stats.tradesCount + (countsAsTrade ? 1 : 0),
            },
          },
        };
      }

      const owned = Number(state.holdings[coin.id] || 0);
      const sellQty = Math.min(owned, cmd.qty);
      if (sellQty <= 0) return fail(state, 'noMoney', noMoneyMsg);
      const fillPrice = executionPrices.sellPrice;
      const proceeds = round2(sellQty * fillPrice);
      const countsAsTrade = proceeds >= MIN_COUNTED_TRADE_USD;
      const avgCost = state.avgEntryPrices[coin.id] ?? coin.price;
      const realizedPnl = round2(proceeds - sellQty * avgCost);
      const remQty = Math.max(0, Number((owned - sellQty).toFixed(6)));
      const nextAvg = { ...state.avgEntryPrices };
      const nextProtections = { ...(state.spotProtections || {}) };
      if (remQty <= 0) {
        delete nextAvg[coin.id];
        delete nextProtections[coin.id];
      }
      const nextBalanceSell = round2(state.balance + proceeds);
      const nextHoldingsSell = { ...state.holdings, [coin.id]: remQty };
      const nextNwSell = getNetWorth({ ...state, balance: nextBalanceSell, holdings: nextHoldingsSell }, ctx.coins);
      const tInfo = getTournamentBonusMult(state, 'spot', coin.id, cmd.nowMs);
      const nextUnlocked = [...state.unlockedCosmetics];
      if (countsAsTrade && tInfo.whaleHit && !nextUnlocked.includes('cos_whale')) nextUnlocked.push('cos_whale');
      const relief =
        realizedPnl > 0 && proceeds >= BALANCE.spot.minStressReliefUsd ? BALANCE.spot.sellStressRelief : 0;
      const qtyText = `${formatCoinQty(sellQty, coin.id)} ${coin.name} (${realizedPnl >= 0 ? '+' : ''}${formatUsd(realizedPnl)})`;

      return {
        ok: true,
        sfx: realizedPnl > 0 ? 'win' : 'trade',
        msg: { ru: `${I18N.ru.p2pSell} ${qtyText}`, en: `${I18N.en.p2pSell} ${qtyText}` },
        state: {
          ...state,
          holdings: nextHoldingsSell,
          avgEntryPrices: nextAvg,
          spotProtections: nextProtections,
          balance: nextBalanceSell,
          lastSpotTradeAtMs: cmd.nowMs,
          tradingChallenge: updateTradingChallengeOnTrade(
            state.tradingChallenge,
            coin.id,
            nextNwSell,
            cmd.nowMs,
            countsAsTrade
          ),
          unlockedCosmetics: nextUnlocked,
          dailyTournamentPnl: round2(state.dailyTournamentPnl + realizedPnl * tInfo.mult),
          seasonBonusPoints: Math.max(
            0,
            state.seasonBonusPoints +
              Math.round(
                realizedPnl *
                  0.25 *
                  (realizedPnl > 0
                    ? (getActiveDailyEvent(state.day, cmd.nowMs).seasonPtsMult ?? 1) *
                      getWeekendSprintInfo(cmd.nowMs).seasonPtsMult
                    : 1)
              )
          ),
          clanXp:
            hasClan(state) && countsAsTrade && realizedPnl > 0
              ? state.clanXp + Math.max(4, Math.min(28, Math.round(realizedPnl * 0.4)))
              : state.clanXp,
          tradeHistory: [
            {
              id: `ts_${cmd.nowMs}_${state.rngCounter}_${state.tradeHistory.length}`,
              kind: 'spot' as const,
              side: 'sell' as const,
              coinId: coin.id,
              qty: sellQty,
              price: fillPrice,
              pnlUsd: realizedPnl,
              day: state.day,
              time: timeStr,
            },
            ...state.tradeHistory,
          ].slice(0, 30),
          stress: relief > 0 ? clampStress(state, state.stress + relief) : state.stress,
          dailyStats: {
            ...state.dailyStats,
            tradesToday: state.dailyStats.tradesToday + (countsAsTrade ? 1 : 0),
          },
          weeklyStats: {
            tradesWeek: (state.weeklyStats?.tradesWeek ?? 0) + (countsAsTrade ? 1 : 0),
            jobsWeek: state.weeklyStats?.jobsWeek ?? 0,
            p2pWeek: state.weeklyStats?.p2pWeek ?? 0,
            minigamesWeek: state.weeklyStats?.minigamesWeek ?? 0,
          },
          stats: {
            ...state.stats,
            tradesCount: state.stats.tradesCount + (countsAsTrade ? 1 : 0),
          },
        },
      };
    }

    case 'createLimitOrder': {
      const maxSlots = getMaxLimitOrders(state);
      if (state.spotLimitOrders.length >= maxSlots) {
        return fail(state, 'limit', {
          ru: `Лимит слотов (${maxSlots}): улучши жильё для большего числа ордеров`,
          en: `Limit slots full (${maxSlots}): upgrade housing for more slots`,
        });
      }
      if (cmd.side === 'buy' && isAtMaxStress(state)) {
        return fail(state, 'maxStress', maxStressMsg);
      }
      const coin = ctx.coins.find((c) => c.id === state.selectedCoin) || ctx.coins[0];
      if (!Number.isFinite(cmd.qty) || cmd.qty <= 0 || !Number.isFinite(cmd.targetPrice) || cmd.targetPrice <= 0) {
        return fail(state, 'invalid', {
          ru: 'Укажи количество и целевую цену',
          en: 'Set valid qty and target price',
        });
      }
      const cleanQty = Number(cmd.qty.toFixed(6));
      const cleanPrice = Number(cmd.targetPrice.toFixed(coin.price < 0.01 ? 6 : 4));
      if (cleanQty <= 0 || cleanPrice <= 0 || round2(cleanQty * cleanPrice) < 0.01) {
        return fail(state, 'invalid', {
          ru: 'Укажи количество и целевую цену',
          en: 'Set valid qty and target price',
        });
      }
      const focusCost = getActionFocusCost(state, BALANCE.focusCosts.limitOrder);
      if (state.focus < focusCost) {
        return fail(state, 'noFocus', notEnoughFocusMsg(focusCost, state.focus));
      }
      if (cmd.side === 'buy') {
        const feeRate = getSpotFeeRate(state);
        const lockUsd = round2(cleanQty * cleanPrice * (1 + feeRate));
        if (lockUsd <= 0 || lockUsd > state.balance + 0.01) {
          return fail(state, 'noMoney', noMoneyMsg);
        }
        const cappedLock = Math.min(state.balance, lockUsd);
        const m = getStatusModifiers(state);
        const limitStress = 1 + (m.isTilt || m.isPanicked || m.isTense ? 1 : 0);
        return {
          ok: true,
          sfx: 'trade',
          msg: { ru: 'Лимитный ордер размещён', en: 'Limit order placed' },
          state: {
            ...state,
            balance: round2(state.balance - cappedLock),
            focus: Math.max(0, state.focus - focusCost),
            stress: clampStress(state, state.stress - limitStress),
            spotLimitOrders: [
              {
                id: `lim_${cmd.nowMs}_${state.rngCounter}_${state.spotLimitOrders.length}`,
                side: 'buy' as const,
                coinId: coin.id,
                qty: cleanQty,
                targetPrice: cleanPrice,
                lockedUsd: cappedLock,
                lockedCoinQty: 0,
                createdAtMs: cmd.nowMs,
              },
              ...state.spotLimitOrders,
            ],
          },
        };
      }

      const held = Number(state.holdings[coin.id] || 0);
      const sellQty = Math.min(held, cleanQty);
      if (sellQty <= 0) return fail(state, 'noMoney', noMoneyMsg);
      return {
        ok: true,
        sfx: 'trade',
        msg: { ru: 'Лимитный ордер размещён', en: 'Limit order placed' },
        state: {
          ...state,
          focus: Math.max(0, state.focus - focusCost),
          holdings: {
            ...state.holdings,
            [coin.id]: Math.max(0, Number((held - sellQty).toFixed(6))),
          },
          spotLimitOrders: [
            {
              id: `lim_${cmd.nowMs}_${state.rngCounter}_${state.spotLimitOrders.length}`,
              side: 'sell' as const,
              coinId: coin.id,
              qty: sellQty,
              targetPrice: cleanPrice,
              lockedUsd: 0,
              lockedCoinQty: sellQty,
              createdAtMs: cmd.nowMs,
            },
            ...state.spotLimitOrders,
          ],
        },
      };
    }

    case 'cancelLimitOrder': {
      const ord = state.spotLimitOrders.find((o) => o.id === cmd.orderId);
      if (!ord) return fail(state, 'invalid');
      return {
        ok: true,
        sfx: 'cancel',
        msg: { ru: 'Лимитный ордер отменён', en: 'Limit order cancelled' },
        state: {
          ...state,
          balance: round2(state.balance + ord.lockedUsd),
          holdings: {
            ...state.holdings,
            [ord.coinId]: Number(((state.holdings[ord.coinId] || 0) + ord.lockedCoinQty).toFixed(6)),
          },
          spotLimitOrders: state.spotLimitOrders.filter((o) => o.id !== cmd.orderId),
        },
      };
    }

    case 'setLeverage': {
      const allowed = getAvailableLeverages(state.day, getNetWorth(state, ctx.coins));
      if (!allowed.includes(cmd.leverage)) {
        return fail(
          state,
          'locked',
          cmd.leverage >= 50
            ? {
                ru: 'x50 открывается с 7-го дня или капитала $2,500+',
                en: 'x50 unlocks on day 7 or $2,500+ net worth',
              }
            : {
                ru: 'x25 открывается с 3-го дня или капитала $800+',
                en: 'x25 unlocks on day 3 or $800+ net worth',
              }
        );
      }
      const m = getStatusModifiers(state);
      if (cmd.leverage > m.maxLeverage) {
        return fail(state, 'locked', {
          ru: `Из-за стресса/усталости макс. плечо сейчас x${m.maxLeverage}`,
          en: `Max leverage capped at x${m.maxLeverage} due to stress/fatigue`,
        });
      }
      return { ok: true, sfx: 'toggle', state: { ...state, leverage: cmd.leverage } };
    }

    case 'openFutures': {
      if (state.futuresPos) {
        return fail(state, 'already', {
          ru: 'Сначала закрой активную позицию',
          en: 'Close active position first',
        });
      }
      if (isAtMaxStress(state)) return fail(state, 'maxStress', maxStressMsg);
      const allowedLev = getAvailableLeverages(state.day, getNetWorth(state, ctx.coins));
      const lev = allowedLev.includes(state.leverage) ? state.leverage : allowedLev[0];
      const m = getStatusModifiers(state);
      if (lev > m.maxLeverage) {
        return fail(state, 'locked', {
          ru: `Плечо x${lev} недоступно: из-за стресса/усталости лимит x${m.maxLeverage}`,
          en: `x${lev} unavailable: stress/fatigue caps leverage at x${m.maxLeverage}`,
        });
      }
      const baseFocus =
        BALANCE.focusCosts.futuresOpen +
        (lev >= 50 ? BALANCE.focusCosts.futuresLev50Extra : lev >= 25 ? BALANCE.focusCosts.futuresLev25Extra : 0);
      const focusCost = getActionFocusCost(state, baseFocus);
      if (state.focus < focusCost) {
        return fail(state, 'noFocus', notEnoughFocusMsg(focusCost, state.focus));
      }
      const margin = round2(Number(cmd.margin) || 0);
      if (!Number.isFinite(margin) || margin < 10 || margin > state.balance) {
        return fail(state, 'noMoney', noMoneyMsg);
      }
      const maxMarginByLev =
        lev >= 50 ? state.balance * 0.25 : lev >= 25 ? state.balance * 0.35 : state.balance;
      if (margin > maxMarginByLev + 0.01) {
        return fail(state, 'limit', {
          ru: `Лимит высокого плеча: макс. маржа $${maxMarginByLev.toFixed(0)} при x${lev}`,
          en: `High leverage limit: max margin $${maxMarginByLev.toFixed(0)} at x${lev}`,
        });
      }
      if (cmd.tpPct !== null && (!Number.isFinite(cmd.tpPct) || cmd.tpPct < 5 || cmd.tpPct > 5000)) {
        return fail(state, 'invalid', {
          ru: 'Take Profit должен быть от 5% до 5000%',
          en: 'Take Profit must be between 5% and 5000%',
        });
      }
      if (cmd.slPct !== null && (!Number.isFinite(cmd.slPct) || cmd.slPct < 5 || cmd.slPct > 95)) {
        return fail(state, 'invalid', {
          ru: 'Stop Loss должен быть от 5% до 95%',
          en: 'Stop Loss must be between 5% and 95%',
        });
      }
      const coin = ctx.coins.find((c) => c.id === state.selectedCoin) || ctx.coins[0];
      const addedStress = m.getFuturesOpenStress(lev);
      const label = `${cmd.side === 'long' ? 'LONG' : 'SHORT'} ${coin.name} x${lev}`;
      const nextFutBalance = round2(state.balance - margin);
      const nextFutPos = {
        coinId: coin.id,
        side: cmd.side,
        entryPrice: coin.price,
        margin,
        leverage: lev,
        tpPct: cmd.tpPct,
        slPct: cmd.slPct,
        openedAtMs: Date.now(),
      };
      const nextNwFut = getNetWorth({ ...state, balance: nextFutBalance, futuresPos: nextFutPos }, ctx.coins);
      return {
        ok: true,
        sfx: 'trade',
        msg: { ru: label, en: label },
        state: {
          ...state,
          leverage: lev,
          balance: nextFutBalance,
          stress: clampStress(state, state.stress - addedStress),
          focus: Math.max(0, state.focus - focusCost),
          futuresPos: nextFutPos,
          tradingChallenge: updateTradingChallengeOnTrade(
            state.tradingChallenge,
            coin.id,
            nextNwFut,
            Date.now(),
            true
          ),
          stats: {
            ...state.stats,
            futuresOpened: state.stats.futuresOpened + 1,
          },
        },
      };
    }

    case 'updateFuturesTpSl': {
      const pos = state.futuresPos;
      if (!pos) {
        return fail(state, 'invalid', {
          ru: 'Нет открытой фьючерсной позиции',
          en: 'No active futures position',
        });
      }
      const pnl = getFuturesPnl(pos, ctx.coins);
      const roePct = pos.margin > 0 ? (pnl / pos.margin) * 100 : 0;

      if (cmd.breakeven) {
        if (roePct < 2) {
          return fail(state, 'locked', {
            ru: 'Нужно минимум +2% ROE, чтобы переставить SL в безубыток',
            en: 'Need at least +2% ROE to move SL to breakeven',
          });
        }
        const nextTp =
          cmd.tpPct !== undefined
            ? cmd.tpPct
            : pos.tpPct;
        if (nextTp !== null && (!Number.isFinite(nextTp) || nextTp < 5 || nextTp > 5000)) {
          return fail(state, 'invalid', {
            ru: 'Take Profit должен быть от 5% до 5000%',
            en: 'Take Profit must be between 5% and 5000%',
          });
        }
        return {
          ok: true,
          sfx: 'toggle',
          msg: {
            ru: 'Stop Loss перенесён в безубыток (+0.5% ROE)',
            en: 'Stop Loss moved to breakeven (+0.5% ROE)',
          },
          state: {
            ...state,
            futuresPos: {
              ...pos,
              tpPct: nextTp,
              slPct: -0.5,
            },
          },
        };
      }

      if (cmd.tpPct !== null && (!Number.isFinite(cmd.tpPct) || cmd.tpPct < 5 || cmd.tpPct > 5000)) {
        return fail(state, 'invalid', {
          ru: 'Take Profit должен быть от 5% до 5000%',
          en: 'Take Profit must be between 5% and 5000%',
        });
      }
      if (cmd.slPct !== null) {
        const isNormalSl = Number.isFinite(cmd.slPct) && cmd.slPct >= 5 && cmd.slPct <= 95;
        const isBreakevenLock = Number.isFinite(cmd.slPct) && cmd.slPct === -0.5 && roePct >= 2;
        if (!isNormalSl && !isBreakevenLock) {
          return fail(state, 'invalid', {
            ru: 'Stop Loss должен быть от 5% до 95%',
            en: 'Stop Loss must be between 5% and 95%',
          });
        }
      }
      if (cmd.tpPct !== null && cmd.slPct !== null && cmd.slPct < 0 && cmd.tpPct <= Math.abs(cmd.slPct)) {
        return fail(state, 'invalid', {
          ru: 'Take Profit должен быть выше уровня безубытка',
          en: 'Take Profit must be higher than breakeven stop',
        });
      }
      return {
        ok: true,
        sfx: 'toggle',
        msg: {
          ru: 'TP/SL обновлён',
          en: 'TP/SL updated',
        },
        state: {
          ...state,
          futuresPos: {
            ...pos,
            tpPct: cmd.tpPct,
            slPct: cmd.slPct,
          },
        },
      };
    }

    case 'closeFutures': {
      const pos = state.futuresPos;
      if (!pos) return fail(state, 'invalid');
      const coin = ctx.coins.find((c) => c.id === pos.coinId) || ctx.coins[0];
      const pnl = getFuturesPnl(pos, ctx.coins);
      const rawPricePnl = getFuturesRawPnl(pos, ctx.coins);
      const meaningfulMove = Math.abs(rawPricePnl) >= 0.5;
      const calmDelta = pnl > 0 ? 2 : pnl < 0 ? -5 : 0;
      const tInfo = getTournamentBonusMult(state, 'futures', pos.coinId, cmd.nowMs);
      const nextUnlocked = [...state.unlockedCosmetics];
      if (meaningfulMove && tInfo.whaleHit && !nextUnlocked.includes('cos_whale')) nextUnlocked.push('cos_whale');
      const pnlMsg = `PnL: ${pnl >= 0 ? '+' : ''}${formatUsd(pnl)}`;
      const nextCloseBal = round2(state.balance + Math.max(0, pos.margin + pnl));
      const nextCloseNw = getNetWorth({ ...state, balance: nextCloseBal, futuresPos: null }, ctx.coins);
      return {
        ok: true,
        sfx: pnl >= 0 ? 'win' : 'loss',
        msg: { ru: pnlMsg, en: pnlMsg },
        state: {
          ...state,
          balance: nextCloseBal,
          futuresPos: null,
          tradingChallenge: updateTradingChallengeOnTrade(
            state.tradingChallenge,
            pos.coinId,
            nextCloseNw,
            cmd.nowMs,
            meaningfulMove
          ),
          stress: clampStress(state, state.stress + calmDelta),
          unlockedCosmetics: nextUnlocked,
          dailyTournamentPnl: round2(state.dailyTournamentPnl + pnl * tInfo.mult),
          seasonBonusPoints: Math.max(
            0,
            state.seasonBonusPoints +
              Math.round(
                pnl *
                  0.25 *
                  (pnl > 0
                    ? (getActiveDailyEvent(state.day, cmd.nowMs).seasonPtsMult ?? 1) *
                      getWeekendSprintInfo(cmd.nowMs).seasonPtsMult
                    : 1)
              )
          ),
          clanXp:
            hasClan(state) && meaningfulMove && pnl > 0
              ? state.clanXp + Math.max(5, Math.min(35, Math.round(pnl * 0.45)))
              : state.clanXp,
          dailyStats: {
            ...state.dailyStats,
            tradesToday: state.dailyStats.tradesToday + (meaningfulMove ? 1 : 0),
          },
          weeklyStats: {
            tradesWeek: (state.weeklyStats?.tradesWeek ?? 0) + (meaningfulMove ? 1 : 0),
            jobsWeek: state.weeklyStats?.jobsWeek ?? 0,
            p2pWeek: state.weeklyStats?.p2pWeek ?? 0,
            minigamesWeek: state.weeklyStats?.minigamesWeek ?? 0,
          },
          stats: {
            ...state.stats,
            tradesCount: state.stats.tradesCount + (meaningfulMove ? 1 : 0),
          },
          tradeHistory: [
            {
              id: `tf_${cmd.nowMs}_${state.rngCounter}_${state.tradeHistory.length}`,
              kind: 'futures' as const,
              side: pos.side,
              coinId: pos.coinId,
              qty: pos.margin,
              price: coin.price,
              leverage: pos.leverage,
              pnlUsd: pnl,
              day: state.day,
              time: formatShortTime(new Date(cmd.nowMs)),
            },
            ...state.tradeHistory,
          ].slice(0, 30),
        },
      };
    }

    case 'buyEscrowP2P': {
      if (isAtMaxStress(state)) return fail(state, 'maxStress', maxStressMsg);
      const seller = P2P_SELLERS.find((s) => s.id === cmd.sellerId);
      if (!seller) return fail(state, 'invalid');
      const coin = ctx.coins.find((c) => c.id === seller.coinId) || ctx.coins[0];
      const used = Number(state.p2pSellerUsedToday[seller.id] || 0);
      const effectiveSellerLimit = getEffectiveP2pSellerDailyLimit(seller.dailyUsdLimit);
      const remaining = Math.max(0, effectiveSellerLimit - used);
      const spend = round2(Math.min(remaining, Math.max(0, cmd.amountUsd)));
      if (spend <= 0.5) {
        return fail(state, 'limit', {
          ru: 'Дневной лимит продавца исчерпан',
          en: 'Daily seller limit reached',
        });
      }
      if (state.balance < spend) return fail(state, 'noMoney', noMoneyMsg);
      const focusCost = getActionFocusCost(state, BALANCE.focusCosts.p2pEscrow);
      if (state.focus < focusCost) {
        return fail(state, 'noFocus', notEnoughFocusMsg(focusCost, state.focus));
      }
      const unitPrice = coin.price * seller.priceMult;
      const sb = getShopBonuses(state);
      const m = getStatusModifiers(state);
      const qty = Number(((spend / unitPrice) * Math.max(0.85, 1 + sb.p2pEdge - m.p2pEscrowPenalty)).toFixed(6));
      const prevQty = state.holdings[coin.id] || 0;
      const prevAvg = state.avgEntryPrices[coin.id] || coin.price;
      const effectivePrice = qty > 0 ? spend / qty : unitPrice;
      const stressCost = 2 + (m.highStress || m.isDrained || m.isBurnout ? 1 : 0);
      const countsAsDeal = spend >= 10 || remaining <= 10;
      const text = `${seller.nick}: +${formatCoinQty(qty, coin.id)} ${coin.name}`;
      return {
        ok: true,
        sfx: 'trade',
        msg: { ru: text, en: text },
        state: {
          ...state,
          balance: round2(state.balance - spend),
          focus: Math.max(0, state.focus - focusCost),
          stress: clampStress(state, state.stress - stressCost),
          holdings: { ...state.holdings, [coin.id]: Number((prevQty + qty).toFixed(6)) },
          avgEntryPrices: {
            ...state.avgEntryPrices,
            [coin.id]: getUpdatedAvgEntry(prevQty, prevAvg, qty, effectivePrice),
          },
          p2pSellerUsedToday: { ...state.p2pSellerUsedToday, [seller.id]: round2(used + spend) },
          dailyStats: {
            ...state.dailyStats,
            p2pDealsToday: state.dailyStats.p2pDealsToday + (countsAsDeal ? 1 : 0),
          },
          weeklyStats: {
            tradesWeek: state.weeklyStats?.tradesWeek ?? 0,
            jobsWeek: state.weeklyStats?.jobsWeek ?? 0,
            p2pWeek: (state.weeklyStats?.p2pWeek ?? 0) + (countsAsDeal ? 1 : 0),
            minigamesWeek: state.weeklyStats?.minigamesWeek ?? 0,
          },
          stats: {
            ...state.stats,
            p2pDealsCount: state.stats.p2pDealsCount + (countsAsDeal ? 1 : 0),
          },
          p2pActivityLog: [
            { day: state.day, text: `${text} (${formatUsd(spend)})` },
            ...state.p2pActivityLog,
          ].slice(0, 20),
        },
      };
    }

    case 'createUserP2pOrder': {
      if (state.userP2pOrders.length >= BALANCE.p2p.maxActiveOrders) {
        return fail(state, 'limit', {
          ru: `Макс. активных P2P-заявок: ${BALANCE.p2p.maxActiveOrders}`,
          en: `Max active P2P orders: ${BALANCE.p2p.maxActiveOrders}`,
        });
      }
      if (state.dailyStats.p2pUserOrdersToday >= BALANCE.p2p.maxUserOrdersPerDay) {
        return fail(state, 'limit', {
          ru: `Лимит P2P-ордеров на день: ${BALANCE.p2p.maxUserOrdersPerDay}`,
          en: `Daily P2P order limit reached (${BALANCE.p2p.maxUserOrdersPerDay})`,
        });
      }
      if (cmd.side === 'buy' && isAtMaxStress(state)) {
        return fail(state, 'maxStress', maxStressMsg);
      }
      const coin = ctx.coins.find((c) => c.id === cmd.coinId) || ctx.coins[0];
      if (!Number.isFinite(cmd.qty) || cmd.qty <= 0 || !Number.isFinite(cmd.rate) || cmd.rate <= 0) {
        return fail(state, 'invalid', {
          ru: 'Укажи корректное кол-во и курс',
          en: 'Invalid quantity or rate',
        });
      }
      const cleanQty = Number(cmd.qty.toFixed(6));
      const cleanRate = Number(cmd.rate.toFixed(coin.price < 0.01 ? 6 : 4));
      const totalUsd = round2(cleanQty * cleanRate);
      if (totalUsd <= 0) return fail(state, 'invalid');
      const focusCost = getActionFocusCost(state, BALANCE.focusCosts.p2pOrder);
      if (state.focus < focusCost) {
        return fail(state, 'noFocus', notEnoughFocusMsg(focusCost, state.focus));
      }
      const fillDelayMs = rollP2pFillDelayMs(rng);
      const fillableNow = isUserOrderFillable(cmd.side, cleanRate, coin.price);
      const msg: LocalizedText = fillableNow
        ? { ru: 'Ордер размещён в очередь эскроу', en: 'Order posted to escrow queue' }
        : { ru: 'Размещён (курс вне ±2.2% — ждёт цену)', en: 'Posted (outside ±2.2% band — waiting)' };

      if (cmd.side === 'buy') {
        if (state.balance < totalUsd) return fail(state, 'noMoney', noMoneyMsg);
        return {
          ok: true,
          sfx: 'trade',
          msg,
          state: {
            ...state,
            balance: round2(state.balance - totalUsd),
            focus: Math.max(0, state.focus - focusCost),
            stress: clampStress(state, state.stress - 2),
            dailyStats: {
              ...state.dailyStats,
              p2pUserOrdersToday: state.dailyStats.p2pUserOrdersToday + 1,
            },
            userP2pOrders: [
              {
                id: `ord_${cmd.nowMs}_${state.rngCounter}_${state.userP2pOrders.length}`,
                side: cmd.side,
                coinId: cmd.coinId,
                qty: cleanQty,
                rate: cleanRate,
                method: cmd.method,
                lockedUsd: totalUsd,
                lockedCoinQty: 0,
                createdAtMs: cmd.nowMs,
                fillAtMs: cmd.nowMs + fillDelayMs,
              },
              ...state.userP2pOrders,
            ],
          },
        };
      }

      const held = Number(state.holdings[cmd.coinId] || 0);
      if (held < cleanQty) {
        return fail(state, 'noMoney', {
          ru: `Не хватает ${coin.name} в портфеле`,
          en: `Not enough ${coin.name}`,
        });
      }
      return {
        ok: true,
        sfx: 'trade',
        msg,
        state: {
          ...state,
          focus: Math.max(0, state.focus - focusCost),
          holdings: { ...state.holdings, [cmd.coinId]: Number((held - cleanQty).toFixed(6)) },
          dailyStats: {
            ...state.dailyStats,
            p2pUserOrdersToday: state.dailyStats.p2pUserOrdersToday + 1,
          },
          userP2pOrders: [
            {
              id: `ord_${cmd.nowMs}_${state.rngCounter}_${state.userP2pOrders.length}`,
              side: cmd.side,
              coinId: cmd.coinId,
              qty: cleanQty,
              rate: cleanRate,
              method: cmd.method,
              lockedUsd: 0,
              lockedCoinQty: cleanQty,
              createdAtMs: cmd.nowMs,
              fillAtMs: cmd.nowMs + fillDelayMs,
            },
            ...state.userP2pOrders,
          ],
        },
      };
    }

    case 'cancelUserP2pOrder': {
      const ord = state.userP2pOrders.find((o) => o.id === cmd.orderId);
      if (!ord) return fail(state, 'invalid');
      return {
        ok: true,
        sfx: 'cancel',
        msg: { ru: 'Ордер отменён, средства возвращены', en: 'Order cancelled & refunded' },
        state: {
          ...state,
          balance: round2(state.balance + ord.lockedUsd),
          holdings: {
            ...state.holdings,
            [ord.coinId]: Number(((state.holdings[ord.coinId] || 0) + ord.lockedCoinQty).toFixed(6)),
          },
          userP2pOrders: state.userP2pOrders.filter((o) => o.id !== cmd.orderId),
        },
      };
    }

    case 'leaveSyndicate': {
      if (!hasClan(state)) {
        return fail(state, 'already', {
          ru: 'Ты уже не состоишь в клане',
          en: 'You are not in a clan',
        });
      }
      const nowMs = Number.isFinite(cmd.nowMs) ? cmd.nowMs : Date.now();
      return {
        ok: true,
        sfx: 'cancel',
        msg: {
          ru: 'Ты вышел из клана. Вступить в новый можно через 24 часа.',
          en: 'Left the clan. You can join a new one in 24 hours.',
        },
        state: {
          ...state,
          syndicateId: '',
          customSyndicate: null,
          clanCooldownUntilMs: nowMs + CLAN_REJOIN_COOLDOWN_MS,
          clanXp: 0,
          clanTreasury: 0,
          clanContribTotal: 0,
          clanUpgrades: {},
          clanChatMessages: [],
          unreadClanChat: false,
        },
      };
    }

    case 'joinSyndicate': {
      const clanData = cmd.clan;
      const tag = clanData?.tag?.trim().toUpperCase().slice(0, 4) || '';
      const name = clanData?.name?.trim().slice(0, 20) || '';
      if (!clanData || tag.length < 2 || name.length < 2) {
        return fail(state, 'invalid', {
          ru: 'Клан не найден',
          en: 'Clan not found',
        });
      }
      if (hasClan(state) && state.customSyndicate?.tag === tag) {
        return fail(state, 'already', undefined, 'click');
      }
      if (hasClan(state)) {
        return fail(state, 'locked', {
          ru: 'Сначала выйди из текущего клана!',
          en: 'Leave your current clan first!',
        });
      }
      const nowMs = Number.isFinite(cmd.nowMs) ? cmd.nowMs : Date.now();
      const cooldownLeftMs = Math.max(0, state.clanCooldownUntilMs - nowMs);
      if (cooldownLeftMs > 0) {
        return fail(state, 'locked', {
          ru: `Вступить в новый клан можно через ${formatDurationHhMmSs(cooldownLeftMs, 'ru')}`,
          en: `You can join a new clan in ${formatDurationHhMmSs(cooldownLeftMs, 'en')}`,
        });
      }
      const nowTime = formatShortTime();
      const motto = clanData.motto?.trim().slice(0, 120);
      return {
        ok: true,
        sfx: 'friend_add',
        msg: {
          ru: `Вступил в [${tag}] ${name}`,
          en: `Joined [${tag}] ${name}`,
        },
        state: {
          ...state,
          syndicateId: 'syn_custom',
          customSyndicate: {
            tag,
            name,
            icon: clanData.icon || '⚔️',
            ...(motto ? { motto } : {}),
            ...(clanData.founderUserId ? { founderUserId: clanData.founderUserId } : {}),
            ...(clanData.founderName ? { founderName: clanData.founderName } : {}),
            isFounder: Boolean(clanData.isFounder),
            role: clanData.isFounder ? 'leader' : (clanData.role || 'member'),
            ...(clanData.roleLabels ? { roleLabels: clanData.roleLabels } : {}),
          },
          clanCooldownUntilMs: 0,
          clanXp: 60,
          clanTreasury: 50,
          clanContribTotal: 0,
          clanUpgrades: {},
          clanChatMessages: [
            {
              id: `cm_join_${nowMs}`,
              sender: name,
              avatar: clanData.icon || '⚔️',
              role: state.lang === 'en' ? 'Clan' : 'Клан',
              text:
                state.lang === 'en'
                  ? `Welcome to [${tag}] ${name}!${motto ? ` ${motto}` : ''}`
                  : `Добро пожаловать в [${tag}] ${name}!${motto ? ` ${motto}` : ''}`,
              time: nowTime,
            },
          ],
          unreadClanChat: true,
        },
      };
    }

    case 'createCustomSyndicate': {
      if (hasClan(state)) {
        return fail(state, 'locked', {
          ru: 'Сначала выйди из текущего клана!',
          en: 'Leave your current clan first!',
        });
      }
      const nowMs = Number.isFinite(cmd.nowMs) ? cmd.nowMs : Date.now();
      const cooldownLeftMs = Math.max(0, state.clanCooldownUntilMs - nowMs);
      if (cooldownLeftMs > 0) {
        return fail(state, 'locked', {
          ru: `Создать новый клан можно через ${formatDurationHhMmSs(cooldownLeftMs, 'ru')}`,
          en: `You can found a new clan in ${formatDurationHhMmSs(cooldownLeftMs, 'en')}`,
        });
      }
      const tag = cmd.tag.trim().toUpperCase().slice(0, 4);
      const name = cmd.name.trim().slice(0, 20);
      const motto = (cmd.motto || '').trim().slice(0, 120);
      if (tag.length < 2 || name.length < 2) {
        return fail(state, 'invalid', {
          ru: 'Укажи тег (2–4 символа) и название',
          en: 'Enter a 2-4 char tag & name',
        });
      }
      if (state.balance < 50) return fail(state, 'noMoney', noMoneyMsg);
      return {
        ok: true,
        sfx: 'home_unlock',
        msg: {
          ru: `Клан [${tag}] ${name} создан!`,
          en: `Founded [${tag}] ${name}!`,
        },
        state: {
          ...state,
          balance: round2(state.balance - 50),
          syndicateId: 'syn_custom',
          customSyndicate: {
            tag,
            name,
            icon: cmd.icon || '⚔️',
            ...(motto ? { motto } : {}),
            isFounder: true,
            role: 'leader',
          },
          clanCooldownUntilMs: 0,
          clanXp: 100,
          clanTreasury: 50,
          clanContribTotal: 50,
          clanUpgrades: {},
          clanChatMessages: [
            {
              id: `cm_found_${nowMs}`,
              sender: name,
              avatar: cmd.icon || '⚔️',
              role: state.lang === 'en' ? 'System' : 'Штаб',
              text:
                state.lang === 'en'
                  ? `Clan [${tag}] ${name} founded! +$50 deposited into treasury.`
                  : `Клан [${tag}] ${name} основан! В казну зачислено $50.`,
              time: formatShortTime(),
            },
          ],
          unreadClanChat: true,
        },
      };
    }

    case 'contributeClan': {
      if (!hasClan(state)) {
        return fail(state, 'locked', {
          ru: 'Сначала вступи в клан',
          en: 'Join a clan first',
        });
      }
      const amt = round2(Math.max(0, cmd.amountUsd));
      if (!Number.isFinite(amt) || amt < 10) {
        return fail(state, 'invalid', { ru: 'Мин. взнос $10', en: 'Min donation $10' });
      }
      if (state.balance < amt) return fail(state, 'noMoney', noMoneyMsg);
      const gainedXp = Math.max(5, Math.round(amt * 0.6));
      const gainedSeasonPts = Math.max(2, Math.round(amt * 0.2));
      return {
        ok: true,
        sfx: 'pay',
        msg: {
          ru: `Взнос $${amt} в казну (+${gainedXp} XP клану)`,
          en: `Donated $${amt} to treasury (+${gainedXp} Clan XP)`,
        },
        state: {
          ...state,
          balance: round2(state.balance - amt),
          clanTreasury: round2(state.clanTreasury + amt),
          clanXp: state.clanXp + gainedXp,
          clanContribTotal: round2(state.clanContribTotal + amt),
          seasonBonusPoints: state.seasonBonusPoints + gainedSeasonPts,
          stress: clampStress(state, state.stress + 2),
        },
      };
    }

    case 'buyClanUpgrade': {
      if (!hasClan(state)) {
        return fail(state, 'locked', {
          ru: 'Сначала вступи в клан',
          en: 'Join a clan first',
        });
      }
      const roleId = getPlayerClanRoleId(state);
      if (roleId !== 'leader' && roleId !== 'deputy') {
        return fail(state, 'locked', {
          ru: 'Исследования могут выбирать только глава и заместители клана',
          en: 'Only the clan leader and deputies can research upgrades',
        });
      }
      const upg = CLAN_UPGRADES.find((u) => u.id === cmd.upgradeId);
      if (!upg) return fail(state, 'invalid');
      if (state.clanUpgrades[upg.id]) return fail(state, 'already');

      const activeCount = CLAN_UPGRADES.filter((u) => Boolean(state.clanUpgrades[u.id])).length;
      if (activeCount >= CLAN_MAX_RESEARCH_NODES) {
        return fail(state, 'limit', {
          ru: `Лимит исследований исчерпан (${CLAN_MAX_RESEARCH_NODES}/${CLAN_MAX_RESEARCH_NODES} — макс. 3 полные ветки)`,
          en: `Research cap reached (${CLAN_MAX_RESEARCH_NODES}/${CLAN_MAX_RESEARCH_NODES} — max 3 full branches)`,
        });
      }

      if (upg.requiresId && !state.clanUpgrades[upg.requiresId]) {
        const reqUpg = CLAN_UPGRADES.find((u) => u.id === upg.requiresId);
        return fail(state, 'locked', {
          ru: `Сначала изучи предыдущий шаг ветки: «${reqUpg?.ruName || ''}»`,
          en: `Research the previous branch tier first: "${reqUpg?.enName || ''}"`,
        });
      }

      const clanLv = getClanLevelProgress(state.clanXp).current.level;
      if (clanLv < upg.minLevel) {
        return fail(state, 'locked', {
          ru: `Нужен ${upg.minLevel}-й уровень клана`,
          en: `Requires Clan Level ${upg.minLevel}`,
        });
      }
      if (state.clanTreasury < upg.costTreasury) {
        return fail(state, 'noMoney', {
          ru: `В казне не хватает $${upg.costTreasury}`,
          en: `Need $${upg.costTreasury} in clan treasury`,
        });
      }
      return {
        ok: true,
        sfx: 'upgrade',
        msg: { ru: `${upg.icon} ${upg.ruName} изучено!`, en: `${upg.icon} ${upg.enName} researched!` },
        state: {
          ...state,
          clanTreasury: round2(state.clanTreasury - upg.costTreasury),
          clanUpgrades: { ...state.clanUpgrades, [upg.id]: true },
        },
      };
    }

    case 'resetClanResearch': {
      if (!hasClan(state)) return fail(state, 'locked');
      const roleId = getPlayerClanRoleId(state);
      if (roleId !== 'leader' && roleId !== 'deputy') {
        return fail(state, 'locked', {
          ru: 'Сбросить древо исследований могут только глава и заместители',
          en: 'Only the clan leader and deputies can reset research',
        });
      }
      const ownedNodes = CLAN_UPGRADES.filter((u) => Boolean(state.clanUpgrades[u.id]));
      if (ownedNodes.length === 0) return fail(state, 'invalid');
      const refund = Math.round(
        ownedNodes.reduce((sum, u) => sum + u.costTreasury, 0) * 0.5
      );
      return {
        ok: true,
        sfx: 'cancel',
        msg: {
          ru: `🔄 Древо сброшено (+$${refund} возвращено в казну)`,
          en: `🔄 Research tree reset (+$${refund} refunded to treasury)`,
        },
        state: {
          ...state,
          clanTreasury: round2(state.clanTreasury + refund),
          clanUpgrades: {},
        },
      };
    }

    case 'equipCosmetic': {
      if (!state.unlockedCosmetics.includes(cmd.cosmeticId)) return fail(state, 'locked');
      const def = COSMETICS.find((c) => c.id === cmd.cosmeticId);
      return {
        ok: true,
        sfx: 'equip',
        msg: def ? { ru: `${def.icon} ${def.ruTitle}`, en: `${def.icon} ${def.enTitle}` } : undefined,
        state: { ...state, equippedCosmeticId: cmd.cosmeticId },
      };
    }

    case 'equipMessageFrame': {
      const targetId = String(cmd.frameId || '').trim();
      const def = MESSAGE_FRAMES.find((f) => f.id === targetId);
      if (!def) return fail(state, 'invalid');
      const owned = targetId === 'msg_default' || state.unlockedMessageFrames.includes(targetId);
      if (!owned) return fail(state, 'locked');
      return {
        ok: true,
        sfx: 'equip',
        msg: { ru: `${def.icon} ${def.ruTitle}`, en: `${def.icon} ${def.enTitle}` },
        state: { ...state, equippedMessageFrameId: targetId },
      };
    }

    case 'equipNameStyle': {
      const targetId = String(cmd.styleId || '').trim();
      const def = NAME_STYLES.find((s) => s.id === targetId);
      if (!def) return fail(state, 'invalid');
      const currentStyles = Array.isArray(state.unlockedNameStyles)
        ? state.unlockedNameStyles
        : [DEFAULT_NAME_STYLE_ID];
      const owned = targetId === DEFAULT_NAME_STYLE_ID || currentStyles.includes(targetId);
      if (!owned) return fail(state, 'locked');
      return {
        ok: true,
        sfx: 'equip',
        msg: { ru: `${def.icon} ${def.ruTitle}`, en: `${def.icon} ${def.enTitle}` },
        state: { ...state, equippedNameStyleId: targetId },
      };
    }

    case 'equipAvatar': {
      const target = String(cmd.avatar || '').trim();
      if (!target) return fail(state, 'invalid');
      const premium = getPremiumAvatar(target);
      if (premium) {
        if (!state.unlockedAvatars.includes(premium.id)) return fail(state, 'locked');
        return {
          ok: true,
          sfx: 'equip',
          msg: {
            ru: `${premium.emoji} Аватар «${premium.ruTitle}» надет`,
            en: `${premium.emoji} Equipped "${premium.enTitle}"`,
          },
          state: { ...state, avatar: premium.id },
        };
      }
      if (!AVATARS.includes(target)) return fail(state, 'invalid');
      return {
        ok: true,
        sfx: 'equip',
        state: { ...state, avatar: target },
      };
    }

    case 'claimStreak': {
      const nowMs = Number.isFinite(cmd.nowMs) ? cmd.nowMs : Date.now();
      if (!canClaimStreakToday(state, nowMs)) return { ok: false, state, error: 'already' };
      const refDate = new Date(nowMs);
      const todayKey = getTodayDateKey(refDate);
      const yesterdayKey = getYesterdayDateKey(refDate);
      const rewardDay = getNextStreakDay(state, nowMs);
      const reward = STREAK_REWARDS[rewardDay - 1] || STREAK_REWARDS[0];
      const nextStreakCount =
        state.lastStreakClaimDate === yesterdayKey ? Math.max(1, state.loginStreak) + 1 : 1;
      return {
        ok: true,
        sfx: 'reward',
        msg: {
          ru: `Стрик входа (${nextStreakCount} дн.)! +$${reward.cash}`,
          en: `Login streak (Day ${nextStreakCount})! +$${reward.cash}`,
        },
        state: {
          ...state,
          loginStreak: nextStreakCount,
          lastStreakClaimDate: todayKey,
          balance: round2(state.balance + reward.cash),
        },
      };
    }

    case 'buyRiskyP2P': {
      if (isAtMaxStress(state)) return fail(state, 'maxStress', maxStressMsg);
      const bucket = Math.floor(Math.max(0, DAY_SECONDS - state.daySecLeft) / 60);
      const offer = generateSystemScamP2POffers(state.day, bucket).find((o) => o.id === cmd.offerId);
      if (!offer) return { ok: false, state, error: 'invalid' };
      const coin = ctx.coins.find((c) => c.id === offer.coinId) || ctx.coins[0];
      const unitPrice = coin.price * offer.priceMult;
      const maxOfferUsd = round2(Math.max(10, offer.qty * unitPrice));
      const rawAmount = cmd.amountUsd;
      if (!Number.isFinite(rawAmount) || rawAmount < 10) {
        return fail(state, 'invalid', { ru: 'Мин. сумма сделки $10', en: 'Min deal amount $10' });
      }
      const amount = round2(Math.min(rawAmount, maxOfferUsd));
      if (state.balance < amount) return fail(state, 'noMoney', noMoneyMsg);
      const focusCost = getActionFocusCost(state, BALANCE.focusCosts.p2pRisky);
      if (state.focus < focusCost) {
        return fail(state, 'noFocus', notEnoughFocusMsg(focusCost, state.focus));
      }

      const mods = getStatusModifiers(state);
      const sb = getShopBonuses(state);
      const scamChance = Math.max(0.05, Math.min(0.75, offer.scamChance + mods.p2pScamBonus));
      const qty = Number((amount / unitPrice).toFixed(6));
      const common = {
        dailyStats: { ...state.dailyStats, p2pDealsToday: state.dailyStats.p2pDealsToday + 1 },
        weeklyStats: {
          tradesWeek: state.weeklyStats?.tradesWeek ?? 0,
          jobsWeek: state.weeklyStats?.jobsWeek ?? 0,
          p2pWeek: (state.weeklyStats?.p2pWeek ?? 0) + 1,
          minigamesWeek: state.weeklyStats?.minigamesWeek ?? 0,
        },
        stats: { ...state.stats, p2pDealsCount: state.stats.p2pDealsCount + 1 },
      };

      if (rng.next() < scamChance) {
        const baseStressHit = state.upgrades.stress_shield ? 8 : 12;
        const stressHit = Math.max(5, Math.round(baseStressHit * sb.stressMult * mods.stressGainMult));
        return {
          ok: true,
          sfx: 'loss',
          msg: {
            ru: `Кинул ${offer.nick}! -${usd(amount)}`,
            en: `Scammed by ${offer.nick}! -${usd(amount)}`,
          },
          state: {
            ...state,
            ...common,
            balance: round2(state.balance - amount),
            focus: Math.max(0, state.focus - focusCost),
            stress: clampStress(state, state.stress - stressHit),
            p2pActivityLog: [
              { day: state.day, text: `Скам от ${offer.nick}: -${usd(amount)}` },
              ...state.p2pActivityLog,
            ].slice(0, 20),
          },
        };
      }

      const prevQty = state.holdings[coin.id] || 0;
      const prevAvg = state.avgEntryPrices[coin.id] || coin.price;
      const text = `${offer.nick}: +${formatCoinQty(qty, coin.id)} ${coin.name}`;
      return {
        ok: true,
        sfx: 'win',
        msg: { ru: text, en: text },
        state: {
          ...state,
          ...common,
          balance: round2(state.balance - amount),
          focus: Math.max(0, state.focus - focusCost),
          holdings: { ...state.holdings, [coin.id]: Number((prevQty + qty).toFixed(6)) },
          avgEntryPrices: {
            ...state.avgEntryPrices,
            [coin.id]: getUpdatedAvgEntry(prevQty, prevAvg, qty, unitPrice),
          },
          stress: clampStress(state, state.stress - 2),
          p2pActivityLog: [
            { day: state.day, text: `Риск (${offer.nick}): +${formatCoinQty(qty, coin.id)} ${coin.name}` },
            ...state.p2pActivityLog,
          ].slice(0, 20),
        },
      };
    }

    case 'resolveStreetEvent': {
      const active = state.activeStreetEvent;
      const ev = active && STREET_EVENTS.find((e) => e.id === active.eventId);
      if (!ev) return { ok: false, state, error: 'invalid' };

      const scale = getStreetEventScale(state, ctx.coins);
      const pickA = cmd.choice === 'a';
      let balance = state.balance;
      let focus = state.focus;
      let stress = state.stress;
      let sfx: CommandSfx = 'click';
      let msg: LocalizedText = { ru: '', en: '' };
      const holdings = { ...state.holdings };
      const avgEntryPrices = { ...state.avgEntryPrices };

      switch (ev.id) {
        case 'se_insider': {
          const stake = Math.round(40 * scale);
          const winAmt = Math.round(56 * scale);
          if (pickA && state.balance >= stake) {
            if (rng.next() < 0.62) {
              balance += winAmt;
              sfx = 'win';
              msg = { ru: `Пул выстрелил! +$${winAmt} чистого профита`, en: `Pool pumped! +$${winAmt} net` };
            } else {
              balance -= stake;
              stress -= 7;
              sfx = 'loss';
              msg = { ru: `Инсайд оказался фейком! -$${stake}`, en: `Rugged tip! -$${stake}` };
            }
          } else {
            focus += 4;
            msg = { ru: '+4 энергии', en: '+4 energy' };
          }
          break;
        }
        case 'se_patrol': {
          const fine = Math.round(35 * scale);
          if (pickA && state.balance >= fine) {
            balance -= fine;
            stress += 2;
            sfx = 'pay';
            msg = { ru: `Вопрос решён (-$${fine})`, en: `Settled quietly (-$${fine})` };
          } else {
            focus -= 16;
            stress -= 9;
            sfx = 'loss';
            msg = { ru: 'Ушёл дворами (-16 энергии)', en: 'Sprinted away (-16 energy)' };
          }
          break;
        }
        case 'se_vip_drop': {
          const reward = Math.round(55 * scale);
          if (pickA && state.focus >= 18) {
            balance += reward;
            focus -= 18;
            stress -= 8;
            sfx = 'cash';
            msg = { ru: `VIP-доставка выполнена! +$${reward}`, en: `VIP delivery done! +$${reward}` };
          } else {
            focus += 2;
            msg = { ru: '+2 энергии', en: '+2 energy' };
          }
          break;
        }
        case 'se_flash_dip': {
          const cost = Math.round(50 * scale);
          if (pickA && state.balance >= cost) {
            const coin = ctx.coins.find((c) => c.id === state.selectedCoin) || ctx.coins[0];
            const unitPrice = coin.price * 0.84;
            const gotQty = Number((cost / unitPrice).toFixed(6));
            const prevQty = Number(holdings[coin.id] || 0);
            avgEntryPrices[coin.id] = getUpdatedAvgEntry(prevQty, avgEntryPrices[coin.id], gotQty, unitPrice);
            holdings[coin.id] = Number((prevQty + gotQty).toFixed(6));
            balance -= cost;
            sfx = 'trade';
            const text = `+${formatCoinQty(gotQty, coin.id)} ${coin.name} (-16% OTC)`;
            msg = { ru: text, en: text };
          } else {
            stress += 3;
            msg = { ru: '+3 🧠 спокойствия', en: '+3 🧠 calm' };
          }
          break;
        }
        case 'se_duel': {
          const stake = Math.round(30 * scale);
          const winAmt = Math.round(35 * scale);
          if (pickA && state.balance >= stake) {
            if (rng.next() < 0.5) {
              balance += winAmt;
              sfx = 'win';
              msg = { ru: `Победа в дуэли! +$${winAmt}`, en: `Won coin flip! +$${winAmt}` };
            } else {
              balance -= stake;
              stress -= 6;
              sfx = 'loss';
              msg = { ru: `Не повезло (-$${stake})`, en: `Lost coin flip (-$${stake})` };
            }
          } else {
            focus += 3;
            msg = { ru: '+3 энергии', en: '+3 energy' };
          }
          break;
        }
        case 'se_phishing': {
          const proxyCost = Math.round(18 * scale);
          const breachLoss = Math.round(35 * scale);
          if (pickA && state.balance >= proxyCost) {
            balance -= proxyCost;
            stress += 8;
            sfx = 'pay';
            msg = { ru: `Прокси включён (-$${proxyCost}, +8 🧠)`, en: `eSIM proxy active (-$${proxyCost}, +8 🧠)` };
          } else if (rng.next() < 0.3) {
            const lost = Math.min(balance, breachLoss);
            balance -= lost;
            stress -= 9;
            sfx = 'loss';
            msg = { ru: `Слили сессию! -$${lost.toFixed(0)}`, en: `Session drained! -$${lost.toFixed(0)}` };
          } else {
            sfx = 'consume';
            msg = { ru: 'Обошлось без потерь!', en: 'No breach — safe!' };
          }
          break;
        }
      }

      return {
        ok: true,
        sfx,
        msg: msg.ru || msg.en ? msg : undefined,
        state: {
          ...state,
          balance: Math.max(0, round2(balance)),
          focus: clampFocus(state, focus),
          stress: clampStress(state, stress),
          holdings,
          avgEntryPrices,
          activeStreetEvent: null,
          stats: { ...state.stats, streetEventsResolved: state.stats.streetEventsResolved + 1 },
        },
      };
    }

    case 'bindReferralCode': {
      const check = canBindReferralCode(state);
      if (!check.allowed) {
        if (check.reason === 'already_bound') {
          return fail(state, 'already', {
            ru: 'Код пригласившего уже привязан к аккаунту',
            en: 'Inviter code is already bound to this account',
          });
        }
        return fail(state, 'locked', {
          ru: `Анти-абуз: код можно ввести только новым игрокам (до Дня ${REFERRAL_CONFIG.bindMaxDay} и менее ${REFERRAL_CONFIG.bindMaxTrades} сделок)`,
          en: `Anti-abuse: code can only be entered by new accounts (Day ≤ ${REFERRAL_CONFIG.bindMaxDay} & < ${REFERRAL_CONFIG.bindMaxTrades} trades)`,
        });
      }
      const norm = normalizeReferralCode(cmd.code);
      if (!isValidReferralCode(norm)) {
        return fail(state, 'invalid', {
          ru: 'Неверный формат кода (пример: CB-7K4M9P)',
          en: 'Invalid referral code format (e.g. CB-7K4M9P)',
        });
      }
      if (norm === state.referral.myCode) {
        return fail(state, 'locked', {
          ru: 'Анти-абуз: нельзя ввести собственный реферальный код!',
          en: 'Anti-abuse: you cannot use your own referral code!',
        });
      }
      const nowMs = Number.isFinite(cmd.nowMs) ? cmd.nowMs : Date.now();
      return {
        ok: true,
        sfx: 'friend_add',
        msg: {
          ru: `Код ${norm} привязан! Выполни условия квалификации для бонуса +$${REFERRAL_CONFIG.inviteeRewardCash}`,
          en: `Code ${norm} bound! Complete qualification to claim +$${REFERRAL_CONFIG.inviteeRewardCash}`,
        },
        state: {
          ...state,
          referral: {
            ...state.referral,
            referredByCode: norm,
            referredAtMs: nowMs,
          },
        },
      };
    }

    case 'claimInviteeBonus': {
      if (!state.referral.referredByCode) {
        return fail(state, 'locked', {
          ru: 'Сначала привяжи реферальный код друга',
          en: 'Bind a friend referral code first',
        });
      }
      if (state.referral.inviteeBonusClaimed) {
        return fail(state, 'already', {
          ru: 'Стартовый реферальный бонус уже получен',
          en: 'Welcome referral bonus already claimed',
        });
      }
      const nw = getNetWorth(state, ctx.coins);
      const q = getReferralQualification(state, nw);
      if (!q.qualified) {
        return fail(state, 'locked', {
          ru: `Нужна квалификация: ${q.tradesCurrent}/${q.tradesTarget} сделок | День ${q.dayCurrent}/${q.dayTarget} | $${q.netWorthCurrent}/$${q.netWorthTarget}`,
          en: `Qualification required: ${q.tradesCurrent}/${q.tradesTarget} trades | Day ${q.dayCurrent}/${q.dayTarget} | $${q.netWorthCurrent}/$${q.netWorthTarget}`,
        });
      }
      return {
        ok: true,
        sfx: 'reward',
        msg: {
          ru: `Бонус за приглашение получен: +$${REFERRAL_CONFIG.inviteeRewardCash} и +${REFERRAL_CONFIG.inviteeRewardFocus} энергии`,
          en: `Referral bonus claimed: +$${REFERRAL_CONFIG.inviteeRewardCash} & +${REFERRAL_CONFIG.inviteeRewardFocus} energy`,
        },
        state: {
          ...state,
          balance: round2(state.balance + REFERRAL_CONFIG.inviteeRewardCash),
          focus: clampFocus(state, state.focus + REFERRAL_CONFIG.inviteeRewardFocus),
          referral: {
            ...state.referral,
            inviteeBonusClaimed: true,
          },
        },
      };
    }

    case 'claimInviterReward': {
      const ref = state.referral;
      const invitee = ref.invitees.find((i) => i.id === cmd.inviteeId);
      if (!invitee) return fail(state, 'invalid');
      if (invitee.rewardClaimed) {
        return fail(state, 'already', {
          ru: 'Награда за этого друга уже получена',
          en: 'Reward for this friend already claimed',
        });
      }
      if (!invitee.qualified) {
        return fail(state, 'locked', {
          ru: 'Друг ещё не прошёл квалификацию (3 сделки, День 2+, $150+)',
          en: 'Friend has not qualified yet (3 trades, Day 2+, $150+)',
        });
      }
      const nowMs = Number.isFinite(cmd.nowMs) ? cmd.nowMs : Date.now();
      const todayUtc = getUtcDateKey(nowMs);
      const usedToday = getDailyReferralClaimsUsed(ref, nowMs);
      if (usedToday >= REFERRAL_CONFIG.maxClaimsPerUtcDay) {
        return fail(state, 'limit', {
          ru: `Анти-абуз: максимум ${REFERRAL_CONFIG.maxClaimsPerUtcDay} выплаты за друзей в сутки`,
          en: `Anti-abuse: max ${REFERRAL_CONFIG.maxClaimsPerUtcDay} referral payouts per UTC day`,
        });
      }
      const cdLeftMs = Math.max(0, (ref.lastClaimAtMs || 0) + REFERRAL_CONFIG.claimCooldownMs - nowMs);
      if (cdLeftMs > 0) {
        return fail(state, 'busy', {
          ru: `Пауза между выплатами: подожди ${formatDurationHhMmSs(cdLeftMs, 'ru')}`,
          en: `Payout cooldown: wait ${formatDurationHhMmSs(cdLeftMs, 'en')}`,
        });
      }
      return {
        ok: true,
        sfx: 'reward',
        msg: {
          ru: `Награда за ${invitee.nick}: +$${REFERRAL_CONFIG.inviterPerFriendCash} и +${REFERRAL_CONFIG.inviterPerFriendSeasonPts} pts`,
          en: `Reward for ${invitee.nick}: +$${REFERRAL_CONFIG.inviterPerFriendCash} & +${REFERRAL_CONFIG.inviterPerFriendSeasonPts} pts`,
        },
        state: {
          ...state,
          balance: round2(state.balance + REFERRAL_CONFIG.inviterPerFriendCash),
          seasonBonusPoints: state.seasonBonusPoints + REFERRAL_CONFIG.inviterPerFriendSeasonPts,
          referral: {
            ...ref,
            invitees: ref.invitees.map((i) =>
              i.id === invitee.id ? { ...i, rewardClaimed: true } : i
            ),
            dailyClaimsDate: todayUtc,
            dailyClaimsCount: usedToday + 1,
            totalClaimedInvitees: ref.totalClaimedInvitees + 1,
            lastClaimAtMs: nowMs,
          },
        },
      };
    }

    case 'claimReferralMilestone': {
      const milestone = REFERRAL_MILESTONES.find((m) => m.id === cmd.milestoneId);
      if (!milestone) return fail(state, 'invalid');
      if (state.referral.claimedMilestoneIds.includes(milestone.id)) {
        return fail(state, 'already', {
          ru: 'Эта веха уже получена',
          en: 'Milestone already claimed',
        });
      }
      const qualifiedCount = getQualifiedInviteeCount(state.referral);
      if (qualifiedCount < milestone.requiredQualified) {
        return fail(state, 'locked', {
          ru: `Нужно активных друзей: ${qualifiedCount}/${milestone.requiredQualified}`,
          en: `Need qualified friends: ${qualifiedCount}/${milestone.requiredQualified}`,
        });
      }
      const nextCosmetics = [...state.unlockedCosmetics];
      if (milestone.cosmeticId && !nextCosmetics.includes(milestone.cosmeticId)) {
        nextCosmetics.push(milestone.cosmeticId);
      }
      const dep = depositRewardToBoostVault(state.boostVault, { focus: milestone.rewardFocus });
      return {
        ok: true,
        sfx: 'reward',
        msg: {
          ru: `Веха «${milestone.ruTitle}»: +$${milestone.rewardCash} | +${milestone.rewardFocus}⚡${dep.storedEnergy > 0 ? ' (на склад)' : ''}`,
          en: `Milestone "${milestone.enTitle}": +$${milestone.rewardCash} | +${milestone.rewardFocus}⚡${dep.storedEnergy > 0 ? ' (to Vault)' : ''}`,
        },
        state: {
          ...state,
          balance: round2(state.balance + milestone.rewardCash),
          focus: dep.overflowEnergy > 0 ? clampFocus(state, state.focus + dep.overflowEnergy) : state.focus,
          boostVault: dep.vault,
          unlockedCosmetics: nextCosmetics,
          referral: {
            ...state.referral,
            claimedMilestoneIds: [...state.referral.claimedMilestoneIds, milestone.id],
          },
        },
      };
    }

    case 'applyVerifiedStarPurchase': {
      const sku = getDonateSku(cmd.skuId);
      const chargeId = String(cmd.chargeId || '').trim();
      if (!sku || !chargeId) return fail(state, 'invalid');
      if (state.donate.claimedChargeIds.includes(chargeId)) {
        return fail(state, 'already', {
          ru: 'Эта покупка уже зачислена',
          en: 'Purchase already credited',
        });
      }
      const nowMs = Number.isFinite(cmd.nowMs) ? cmd.nowMs : Date.now();
      const todayUtc = getUtcDateKey(nowMs);
      const nextChargeIds = [...state.donate.claimedChargeIds, chargeId].slice(-50);

      if (sku.category === 'avatars' && sku.avatarId) {
        if (state.unlockedAvatars.includes(sku.avatarId)) {
          return fail(state, 'already', {
            ru: 'Эта аватарка уже открыта',
            en: 'Avatar already owned',
          });
        }
        return {
          ok: true,
          sfx: 'equip',
          msg: {
            ru: `Открыта аватарка «${sku.ruTitle}»!`,
            en: `Unlocked "${sku.enTitle}" avatar!`,
          },
          state: {
            ...state,
            unlockedAvatars: [...state.unlockedAvatars, sku.avatarId],
            avatar: sku.avatarId,
            donate: {
              ...state.donate,
              totalStarsSpent: state.donate.totalStarsSpent + sku.stars,
              claimedChargeIds: nextChargeIds,
            },
          },
        };
      }

      if (sku.category === 'cosmetics' && sku.messageFrameId) {
        if (state.unlockedMessageFrames.includes(sku.messageFrameId)) {
          return fail(state, 'already', {
            ru: 'Эта рамка сообщений уже открыта',
            en: 'Message frame already owned',
          });
        }
        return {
          ok: true,
          sfx: 'equip',
          msg: {
            ru: `Открыта рамка сообщений «${sku.ruTitle}»!`,
            en: `Unlocked "${sku.enTitle}" message frame!`,
          },
          state: {
            ...state,
            unlockedMessageFrames: [...state.unlockedMessageFrames, sku.messageFrameId],
            equippedMessageFrameId: sku.messageFrameId,
            donate: {
              ...state.donate,
              totalStarsSpent: state.donate.totalStarsSpent + sku.stars,
              claimedChargeIds: nextChargeIds,
            },
          },
        };
      }

      if (sku.category === 'cosmetics' && sku.cosmeticId) {
        if (state.unlockedCosmetics.includes(sku.cosmeticId)) {
          return fail(state, 'already', {
            ru: 'Эта рамка уже открыта',
            en: 'Cosmetic already owned',
          });
        }
        return {
          ok: true,
          sfx: 'equip',
          msg: {
            ru: `Открыта рамка «${sku.ruTitle}»!`,
            en: `Unlocked "${sku.enTitle}" frame!`,
          },
          state: {
            ...state,
            unlockedCosmetics: [...state.unlockedCosmetics, sku.cosmeticId],
            equippedCosmeticId: sku.cosmeticId,
            donate: {
              ...state.donate,
              totalStarsSpent: state.donate.totalStarsSpent + sku.stars,
              claimedChargeIds: nextChargeIds,
            },
          },
        };
      }

      if (sku.category === 'cosmetics' && sku.nameStyleId) {
        const currentStyles = Array.isArray(state.unlockedNameStyles)
          ? state.unlockedNameStyles
          : [DEFAULT_NAME_STYLE_ID];
        if (currentStyles.includes(sku.nameStyleId)) {
          return fail(state, 'already', {
            ru: 'Этот стиль ника уже открыт',
            en: 'Nickname style already owned',
          });
        }
        const nextStyles = Array.from(new Set([DEFAULT_NAME_STYLE_ID, ...currentStyles, sku.nameStyleId]));
        return {
          ok: true,
          sfx: 'equip',
          msg: {
            ru: `Открыт стиль ника «${sku.ruTitle}»!`,
            en: `Unlocked "${sku.enTitle}"!`,
          },
          state: {
            ...state,
            unlockedNameStyles: nextStyles,
            equippedNameStyleId: sku.nameStyleId,
            donate: {
              ...state.donate,
              totalStarsSpent: state.donate.totalStarsSpent + sku.stars,
              claimedChargeIds: nextChargeIds,
            },
          },
        };
      }

      if (sku.category === 'cosmetics' && sku.stickerPackId) {
        const currentPacks = Array.isArray(state.unlockedStickerPacks)
          ? state.unlockedStickerPacks
          : ['pack_crypto_starter'];
        if (currentPacks.includes(sku.stickerPackId)) {
          return fail(state, 'already', {
            ru: 'Этот стикерпак уже открыт',
            en: 'Sticker pack already owned',
          });
        }
        const nextPacks = Array.from(new Set(['pack_crypto_starter', ...currentPacks, sku.stickerPackId]));
        return {
          ok: true,
          sfx: 'equip',
          msg: {
            ru: `Открыт стикерпак «${sku.ruTitle}»! Доступен в чате.`,
            en: `Unlocked "${sku.enTitle}" sticker pack! Ready in chat.`,
          },
          state: {
            ...state,
            unlockedStickerPacks: nextPacks,
            donate: {
              ...state.donate,
              totalStarsSpent: state.donate.totalStarsSpent + sku.stars,
              claimedChargeIds: nextChargeIds,
            },
          },
        };
      }

      if (sku.starterBundle) {
        if (state.donate.starterPackClaimed) {
          return fail(state, 'already', {
            ru: 'Стартовый набор уже получен на этот аккаунт',
            en: 'Starter Bundle already claimed on this account',
          });
        }
        const nextActiveBoosts = { ...state.donate.activeBoosts };
        if (sku.boostId && sku.durationHours) {
          const until = Math.max(nowMs, nextActiveBoosts[sku.boostId] ?? 0) + sku.durationHours * 3_600_000;
          nextActiveBoosts[sku.boostId] = until;
        }
        if (sku.extraBoostId && sku.extraBoostHours) {
          const until = Math.max(nowMs, nextActiveBoosts[sku.extraBoostId] ?? 0) + sku.extraBoostHours * 3_600_000;
          nextActiveBoosts[sku.extraBoostId] = until;
        }
        const cashBonus = Math.max(0, Number(sku.cashAmount) || 0);
        return {
          ok: true,
          sfx: 'reward',
          msg: {
            ru: `Стартовый набор открыт: +$${cashBonus.toLocaleString('en-US')}, VIP 24ч и Энерго-резерв 24ч!`,
            en: `Starter Bundle unlocked: +$${cashBonus.toLocaleString('en-US')}, 24h VIP & 24h Energy Reserve!`,
          },
          state: {
            ...state,
            balance: round2(state.balance + cashBonus),
            donate: {
              ...state.donate,
              starterPackClaimed: true,
              activeBoosts: nextActiveBoosts,
              totalStarsSpent: state.donate.totalStarsSpent + sku.stars,
              claimedChargeIds: nextChargeIds,
            },
          },
        };
      }

      if (sku.category === 'boosts' && sku.boostId && sku.durationHours) {
        const currentUntil = Math.max(nowMs, state.donate.activeBoosts[sku.boostId] ?? 0);
        const nextUntil = currentUntil + sku.durationHours * 60 * 60 * 1000;
        return {
          ok: true,
          sfx: 'upgrade',
          msg: {
            ru: `Активирован буст «${sku.ruTitle}»!`,
            en: `Activated "${sku.enTitle}"!`,
          },
          state: {
            ...state,
            donate: {
              ...state.donate,
              activeBoosts: {
                ...state.donate.activeBoosts,
                [sku.boostId]: nextUntil,
              },
              totalStarsSpent: state.donate.totalStarsSpent + sku.stars,
              claimedChargeIds: nextChargeIds,
            },
          },
        };
      }

      if (sku.category === 'cash' && sku.cashAmount) {
        const usedToday = getDailyCashPacksUsed(state.donate, nowMs);
        if (usedToday >= DONATE_CONFIG.maxCashPacksPerUtcDay) {
          return fail(state, 'limit', {
            ru: `Дневной лимит кэш-паков (${DONATE_CONFIG.maxCashPacksPerUtcDay}/день) исчерпан`,
            en: `Daily cash pack limit (${DONATE_CONFIG.maxCashPacksPerUtcDay}/day) reached`,
          });
        }
        return {
          ok: true,
          sfx: 'cash',
          msg: {
            ru: `Зачислено +$${sku.cashAmount.toLocaleString('en-US')}!`,
            en: `Credited +$${sku.cashAmount.toLocaleString('en-US')}!`,
          },
          state: {
            ...state,
            balance: round2(state.balance + sku.cashAmount),
            donate: {
              ...state.donate,
              dailyCashPacksDate: todayUtc,
              dailyCashPacksCount: usedToday + 1,
              totalStarsSpent: state.donate.totalStarsSpent + sku.stars,
              claimedChargeIds: nextChargeIds,
            },
          },
        };
      }

      if (sku.category === 'pass' && sku.seasonPass) {
        const curSeason = getSeasonClockState(nowMs).seasonNumber;
        if ((state.donate.seasonPassProSeason ?? 0) === curSeason) {
          return fail(state, 'already', {
            ru: 'Сезонный пропуск PRO уже активен в этом сезоне',
            en: 'Season Pass PRO is already active this season',
          });
        }
        return {
          ok: true,
          sfx: 'reward',
          msg: {
            ru: `Активирован «${sku.ruTitle}» на Сезон #${curSeason}!`,
            en: `Activated "${sku.enTitle}" for Season #${curSeason}!`,
          },
          state: {
            ...state,
            activeSeasonNumber: Math.max(state.activeSeasonNumber || 0, curSeason),
            donate: {
              ...state.donate,
              seasonPassProSeason: curSeason,
              totalStarsSpent: state.donate.totalStarsSpent + sku.stars,
              claimedChargeIds: nextChargeIds,
            },
          },
        };
      }

      if (sku.category === 'stars' && sku.starsCredit) {
        const prevStarsBalance = Math.max(0, Math.floor(Number(state.donate.starsBalance) || 0));
        return {
          ok: true,
          sfx: 'reward',
          msg: {
            ru: `Начислено +${sku.starsCredit} ⭐ на баланс!`,
            en: `Credited +${sku.starsCredit} ⭐ to your balance!`,
          },
          state: {
            ...state,
            donate: {
              ...state.donate,
              starsBalance: prevStarsBalance + sku.starsCredit,
              claimedChargeIds: nextChargeIds,
            },
          },
        };
      }

      return fail(state, 'invalid');
    }

    case 'enterListing': {
      const round = getListingRoundState(cmd.nowMs);
      if (round.phase !== 'subscription') {
        return fail(state, 'locked', {
          ru: 'Подписка на этот раунд уже закрыта — дождись следующего листинга',
          en: 'Subscription for this round is closed — wait for the next listing',
        });
      }
      if (state.activeListing || state.listingLastSettledRoundId === round.roundId) {
        return fail(state, 'already', {
          ru: 'Ты уже участвуешь в этом листинге',
          en: 'Already entered this listing round',
        });
      }
      if (isAtMaxStress(state)) return fail(state, 'maxStress', maxStressMsg);
      const rawStake = round2(Number(cmd.stake) || 0);
      if (!Number.isFinite(rawStake) || rawStake < BALANCE.listing.minStake) {
        return fail(state, 'invalid', {
          ru: `Минимальный вход в листинг: $${BALANCE.listing.minStake}`,
          en: `Minimum listing allocation: $${BALANCE.listing.minStake}`,
        });
      }
      if (rawStake > state.balance) {
        return fail(state, 'noMoney', noMoneyMsg);
      }
      const nw = getNetWorth(state, ctx.coins);
      const maxAllowed = getListingMaxStake(state.balance, nw, state.housingId);
      if (rawStake > maxAllowed) {
        return fail(state, 'limit', {
          ru: `Лимит аллокации на раунд: $${maxAllowed.toFixed(0)} (улучши жильё для роста лимита)`,
          en: `Round cap is $${maxAllowed.toFixed(0)} (upgrade housing to raise cap)`,
        });
      }
      const m = getStatusModifiers(state);
      const focusCost = getActionFocusCost(state, BALANCE.focusCosts.listingEnter);
      if (state.focus < focusCost) {
        return fail(state, 'noFocus', notEnoughFocusMsg(focusCost, state.focus));
      }
      const feeRate = Math.min(0.12, BALANCE.listing.feeRate + m.derivateFeeAdd);
      const netStakeUsd = round2(rawStake * (1 - feeRate));
      const tokenQty = Number((netStakeUsd / round.entryPrice).toFixed(4));
      const sb = getShopBonuses(state, cmd.nowMs);
      const baseStress = BALANCE.listing.entryStressByTier[round.token.tier];
      const stressGain = Math.max(1, Math.round(baseStress * sb.stressMult * m.stressGainMult));

      return {
        ok: true,
        sfx: 'trade',
        msg: {
          ru: `Заявка на $${round.token.ticker} принята: ${formatUsd(rawStake)}`,
          en: `Entered $${round.token.ticker} listing: ${formatUsd(rawStake)}`,
        },
        state: {
          ...state,
          balance: round2(state.balance - rawStake),
          focus: Math.max(0, state.focus - focusCost),
          stress: clampStress(state, state.stress - stressGain),
          listingStakeAmount: rawStake,
          activeListing: {
            roundId: round.roundId,
            tokenId: round.token.id,
            ticker: round.token.ticker,
            tier: round.token.tier,
            investedUsd: rawStake,
            netStakeUsd,
            entryPrice: round.entryPrice,
            tokenQty,
          },
        },
      };
    }

    case 'sellListing': {
      const pos = state.activeListing;
      if (!pos) return fail(state, 'invalid');
      const round = getListingRoundState(cmd.nowMs);
      if (round.roundId === pos.roundId && round.phase === 'subscription') {
        return fail(state, 'locked', {
          ru: 'Торги ещё не открылись — дождись старта листинга',
          en: 'Trading has not launched yet — wait for open',
        });
      }
      const expiredOrCooldown =
        round.roundId > pos.roundId || (round.roundId === pos.roundId && round.phase === 'cooldown');
      const outcome = expiredOrCooldown ? getListingRoundOutcome(pos.roundId) : null;
      const sellMult = outcome ? outcome.closeMult : round.currentMult;
      const athMult = outcome ? outcome.athMult : round.athMult;
      const payoutUsd = round2(pos.netStakeUsd * sellMult);
      const pnlUsd = round2(payoutUsd - pos.investedUsd);
      const meaningfulMove = Math.abs(pnlUsd) >= 0.5;
      const calmDelta = pnlUsd > 0 ? 2 : pnlUsd < 0 ? -5 : 0;

      const histEntry = {
        id: `lst_${pos.roundId}_${cmd.nowMs}`,
        roundId: pos.roundId,
        ticker: pos.ticker,
        tier: pos.tier,
        investedUsd: pos.investedUsd,
        sellMult: Number(sellMult.toFixed(2)),
        athMult: Number(athMult.toFixed(2)),
        payoutUsd,
        pnlUsd,
        autoSettled: expiredOrCooldown,
        day: state.day,
        time: formatShortTime(),
      };

      const msgText =
        pnlUsd >= 0
          ? `$${pos.ticker} | x${sellMult.toFixed(2)} (+${formatUsd(pnlUsd)})`
          : `$${pos.ticker} | x${sellMult.toFixed(2)} (-${formatUsd(Math.abs(pnlUsd))})`;

      return {
        ok: true,
        sfx: pnlUsd >= 0 ? 'win' : 'loss',
        msg: { ru: msgText, en: msgText },
        state: {
          ...state,
          balance: round2(state.balance + payoutUsd),
          stress: clampStress(state, state.stress + calmDelta),
          activeListing: null,
          listingLastSettledRoundId: pos.roundId,
          listingHistory: [histEntry, ...state.listingHistory].slice(0, 20),
          dailyTournamentPnl: round2(state.dailyTournamentPnl + pnlUsd),
          seasonBonusPoints: Math.max(0, state.seasonBonusPoints + Math.round(pnlUsd * 0.25)),
          clanXp:
            hasClan(state) && meaningfulMove && pnlUsd > 0
              ? state.clanXp + Math.max(4, Math.min(25, Math.round(pnlUsd * 0.35)))
              : state.clanXp,
          dailyStats: {
            ...state.dailyStats,
            tradesToday: state.dailyStats.tradesToday + (meaningfulMove ? 1 : 0),
          },
          stats: {
            ...state.stats,
            tradesCount: state.stats.tradesCount + (meaningfulMove ? 1 : 0),
          },
        },
      };
    }

    case 'settleExpiredListing': {
      const pos = state.activeListing;
      if (!pos) return fail(state, 'invalid');
      const round = getListingRoundState(cmd.nowMs);
      const isFinished =
        round.roundId > pos.roundId || (round.roundId === pos.roundId && round.phase === 'cooldown');
      if (!isFinished) {
        return fail(state, 'locked');
      }
      const outcome = getListingRoundOutcome(pos.roundId);
      const payoutUsd = round2(pos.netStakeUsd * outcome.closeMult);
      const pnlUsd = round2(payoutUsd - pos.investedUsd);
      const meaningfulMove = Math.abs(pnlUsd) >= 0.5;
      const histEntry = {
        id: `lst_${pos.roundId}_${cmd.nowMs}`,
        roundId: pos.roundId,
        ticker: pos.ticker,
        tier: pos.tier,
        investedUsd: pos.investedUsd,
        sellMult: Number(outcome.closeMult.toFixed(2)),
        athMult: Number(outcome.athMult.toFixed(2)),
        payoutUsd,
        pnlUsd,
        autoSettled: true,
        day: state.day,
        time: formatShortTime(),
      };
      const sign = pnlUsd >= 0 ? '+' : '-';
      return {
        ok: true,
        sfx: pnlUsd >= 0 ? 'win' : 'loss',
        msg: {
          ru: `Итог листинга $${pos.ticker}: x${outcome.closeMult.toFixed(2)} (${sign}${formatUsd(Math.abs(pnlUsd))})`,
          en: `Listing $${pos.ticker} closed: x${outcome.closeMult.toFixed(2)} (${sign}${formatUsd(Math.abs(pnlUsd))})`,
        },
        state: {
          ...state,
          balance: round2(state.balance + payoutUsd),
          activeListing: null,
          listingLastSettledRoundId: pos.roundId,
          listingHistory: [histEntry, ...state.listingHistory].slice(0, 20),
          dailyTournamentPnl: round2(state.dailyTournamentPnl + pnlUsd),
          seasonBonusPoints: Math.max(0, state.seasonBonusPoints + Math.round(pnlUsd * 0.25)),
          dailyStats: {
            ...state.dailyStats,
            tradesToday: state.dailyStats.tradesToday + (meaningfulMove ? 1 : 0),
          },
          stats: {
            ...state.stats,
            tradesCount: state.stats.tradesCount + (meaningfulMove ? 1 : 0),
          },
        },
      };
    }

    case 'openOption': {
      if (state.activeOption) {
        return fail(state, 'already', {
          ru: 'Дождись завершения текущего опциона',
          en: 'Wait for your active option to expire',
        });
      }
      if (isAtMaxStress(state)) return fail(state, 'maxStress', maxStressMsg);
      const coin = ctx.coins.find((c) => c.id === cmd.coinId);
      if (!coin || coin.price <= 0) return fail(state, 'invalid');
      if (cmd.durationSec !== 30 && cmd.durationSec !== 60) return fail(state, 'invalid');

      const rawStake = round2(Number(cmd.stake) || 0);
      if (!Number.isFinite(rawStake) || rawStake < BALANCE.options.minStake) {
        return fail(state, 'invalid', {
          ru: `Минимальная ставка в опционе: $${BALANCE.options.minStake}`,
          en: `Minimum option stake: $${BALANCE.options.minStake}`,
        });
      }
      if (rawStake > state.balance) {
        return fail(state, 'noMoney', noMoneyMsg);
      }

      const nw = getNetWorth(state, ctx.coins);
      const hardCap = getOptionHardCap(nw, state.housingId);
      if (rawStake > hardCap) {
        return fail(state, 'limit', {
          ru: `Лимит опциона: $${hardCap} (до 25% капитала, растёт с жильём)`,
          en: `Option cap: $${hardCap} (up to 25% net worth, scales with housing)`,
        });
      }

      const nowMs = Number.isFinite(cmd.nowMs) ? cmd.nowMs : Date.now();
      const m = getStatusModifiers(state);
      const baseFocus =
        cmd.durationSec === 30 ? BALANCE.focusCosts.option30s : BALANCE.focusCosts.option60s;
      const focusCost = getActionFocusCost(state, baseFocus);
      if (state.focus < focusCost) {
        return fail(state, 'noFocus', notEnoughFocusMsg(focusCost, state.focus));
      }
      const { mult } = getOptionPayoutMult(cmd.durationSec, coin.id, nowMs, m.optionPayoutPenalty);
      const sb = getShopBonuses(state, nowMs);
      const baseStress =
        cmd.durationSec === 30 ? BALANCE.options.entryStress30s : BALANCE.options.entryStress60s;
      const stressGain = Math.max(1, Math.round(baseStress * sb.stressMult * m.stressGainMult));
      const dirArrow = cmd.direction === 'up' ? '▲' : '▼';

      return {
        ok: true,
        sfx: 'trade',
        msg: {
          ru: `Опцион ${dirArrow} ${coin.name} (${cmd.durationSec}с | x${mult.toFixed(2)}): $${rawStake}`,
          en: `Option ${dirArrow} ${coin.name} (${cmd.durationSec}s | x${mult.toFixed(2)}): $${rawStake}`,
        },
        state: {
          ...state,
          balance: round2(state.balance - rawStake),
          focus: Math.max(0, state.focus - focusCost),
          stress: clampStress(state, state.stress - stressGain),
          optionStakeAmount: rawStake,
          optionDurationSec: cmd.durationSec,
          activeOption: {
            id: `opt_${nowMs}_${state.rngCounter}`,
            coinId: coin.id,
            direction: cmd.direction,
            durationSec: cmd.durationSec,
            strikePrice: coin.price,
            stake: rawStake,
            payoutMult: mult,
            openedAtMs: nowMs,
            expiresAtMs: nowMs + cmd.durationSec * 1000,
          },
        },
      };
    }

    case 'settleOption': {
      const pos = state.activeOption;
      if (!pos) return fail(state, 'invalid');
      const nowMs = Number.isFinite(cmd.nowMs) ? cmd.nowMs : Date.now();
      if (nowMs < pos.expiresAtMs) {
        return fail(state, 'locked', {
          ru: 'Опцион ещё не истёк',
          en: 'Option has not expired yet',
        });
      }

      const coin = ctx.coins.find((c) => c.id === pos.coinId) || ctx.coins[0];
      const { outcome, payoutUsd, pnlUsd } = evaluateOptionOutcome(pos, coin.price);
      const calmDelta = outcome === 'win' ? 1 : outcome === 'loss' ? -4 : 0;
      const counted = outcome !== 'tie';
      const dirArrow = pos.direction === 'up' ? '▲' : '▼';

      const histEntry = {
        id: pos.id,
        coinId: pos.coinId,
        direction: pos.direction,
        durationSec: pos.durationSec,
        strikePrice: pos.strikePrice,
        closePrice: coin.price,
        stake: pos.stake,
        payoutMult: pos.payoutMult,
        outcome,
        payoutUsd,
        pnlUsd,
        day: state.day,
        time: formatShortTime(new Date(nowMs)),
      };

      const msg: LocalizedText =
        outcome === 'win'
          ? {
              ru: `Опцион ${dirArrow} ${pos.coinId} в плюс: +${formatUsd(pnlUsd)}`,
              en: `Option ${dirArrow} ${pos.coinId} won: +${formatUsd(pnlUsd)}`,
            }
          : outcome === 'tie'
            ? {
                ru: `Опцион ${dirArrow} ${pos.coinId}: ничья, возврат ${formatUsd(payoutUsd)}`,
                en: `Option ${dirArrow} ${pos.coinId}: push, refunded ${formatUsd(payoutUsd)}`,
              }
            : {
                ru: `Опцион ${dirArrow} ${pos.coinId} не зашёл: -${formatUsd(pos.stake)}`,
                en: `Option ${dirArrow} ${pos.coinId} lost: -${formatUsd(pos.stake)}`,
              };

      return {
        ok: true,
        sfx: outcome === 'win' ? 'win' : outcome === 'tie' ? 'click' : 'loss',
        msg,
        state: {
          ...state,
          balance: round2(state.balance + payoutUsd),
          stress: clampStress(state, state.stress + calmDelta),
          activeOption: null,
          optionHistory: [histEntry, ...state.optionHistory].slice(0, 20),
          dailyTournamentPnl: round2(state.dailyTournamentPnl + pnlUsd),
          seasonBonusPoints: Math.max(0, state.seasonBonusPoints + Math.round(pnlUsd * 0.25)),
          clanXp:
            hasClan(state) && counted && outcome === 'win'
              ? state.clanXp + Math.max(3, Math.min(20, Math.round(pnlUsd * 0.35)))
              : state.clanXp,
          dailyStats: {
            ...state.dailyStats,
            tradesToday: state.dailyStats.tradesToday + (counted ? 1 : 0),
          },
          stats: {
            ...state.stats,
            tradesCount: state.stats.tradesCount + (counted ? 1 : 0),
          },
        },
      };
    }

    case 'startCopyTrade': {
      if (state.activeCopy) {
        return fail(state, 'already', {
          ru: 'У тебя уже запущено копирование трейдера',
          en: 'You already have an active copy session',
        });
      }
      if (isAtMaxStress(state)) return fail(state, 'maxStress', maxStressMsg);
      const rawTrader = cmd.trader;
      const traderId = String(rawTrader?.id || '').trim().slice(0, 64);
      if (!traderId || traderId === 'player' || traderId === 'self') {
        return fail(state, 'invalid');
      }
      const traderNick = String(rawTrader?.nick || '').trim().slice(0, 32);
      if (!traderNick) return fail(state, 'invalid');
      const traderAvatar = String(rawTrader?.avatar || '👤').slice(0, 64);
      const traderTag = String(rawTrader?.tag || '').trim().toUpperCase().slice(0, 4);
      const traderRank = Math.max(1, Math.min(1000, Math.floor(Number(rawTrader?.rank) || 1)));
      const style = normalizeCopyStyle(rawTrader?.style);
      const styleParams = getCopyStyleParams(style);
      const favCoins = normalizeFavCoins(rawTrader?.favCoins, traderId);

      const validSl = BALANCE.copy.validStopLosses as readonly number[];
      const stopLossPct = validSl.includes(cmd.stopLossPct) ? cmd.stopLossPct : 35;

      const rawStake = round2(Number(cmd.stake) || 0);
      if (!Number.isFinite(rawStake) || rawStake < BALANCE.copy.minStake) {
        return fail(state, 'invalid', {
          ru: `Минимальный депозит для копитрейдинга: $${BALANCE.copy.minStake}`,
          en: `Minimum copy allocation: $${BALANCE.copy.minStake}`,
        });
      }
      if (rawStake > state.balance) {
        return fail(state, 'noMoney', noMoneyMsg);
      }

      const nowMs = Number.isFinite(cmd.nowMs) ? cmd.nowMs : Date.now();
      const nw = getNetWorth(state, ctx.coins);
      const hardCap = getCopyHardCap(nw, state.housingId);
      if (rawStake > hardCap) {
        return fail(state, 'limit', {
          ru: `Лимит копитрейда: $${hardCap} (до 40% капитала, растёт с жильём)`,
          en: `Copy cap: $${hardCap} (up to 40% net worth, scales with housing)`,
        });
      }

      const m = getStatusModifiers(state);
      const focusCost = getActionFocusCost(state, BALANCE.focusCosts.copyStart);
      if (state.focus < focusCost) {
        return fail(state, 'noFocus', notEnoughFocusMsg(focusCost, state.focus));
      }
      const feeRate = Math.min(0.10, BALANCE.copy.entryFeeRate + m.derivateFeeAdd);
      const netStakeUsd = round2(rawStake * (1 - feeRate));
      const startSlotId = Math.floor(nowMs / BALANCE.copy.tradeIntervalMs);
      const sb = getShopBonuses(state, nowMs);
      const entryStress = Math.max(1, Math.round(styleParams.entryStress * sb.stressMult * m.stressGainMult));

      return {
        ok: true,
        sfx: 'trade',
        msg: {
          ru: `Копируешь #${traderRank} ${traderNick}: ${formatUsd(rawStake)} (SL -${stopLossPct}%)`,
          en: `Copying #${traderRank} ${traderNick}: ${formatUsd(rawStake)} (SL -${stopLossPct}%)`,
        },
        state: {
          ...state,
          balance: round2(state.balance - rawStake),
          focus: Math.max(0, state.focus - focusCost),
          stress: clampStress(state, state.stress - entryStress),
          copyStakeAmount: rawStake,
          copyStopLossPct: stopLossPct,
          activeCopy: {
            id: `cpy_${nowMs}_${state.rngCounter}`,
            traderId,
            traderNick,
            traderAvatar,
            traderTag,
            traderRank,
            traderStyle: style,
            favCoins,
            investedUsd: rawStake,
            netStakeUsd,
            stopLossPct,
            profitShareRate: styleParams.profitShareRate,
            startSlotId,
            maxTrades: BALANCE.copy.maxTradesPerSession,
            startedAtMs: nowMs,
          },
        },
      };
    }

    case 'stopCopyTrade':
    case 'settleFinishedCopyTrade': {
      const pos = state.activeCopy;
      if (!pos) return fail(state, 'invalid');
      const nowMs = Number.isFinite(cmd.nowMs) ? cmd.nowMs : Date.now();
      const computed = computeCopySessionState(pos, nowMs);

      if (cmd.type === 'settleFinishedCopyTrade' && !computed.isFinished) {
        return fail(state, 'locked');
      }

      const nick = pos.traderNick || pos.traderId;
      const avatar = pos.traderAvatar || '👤';
      const rank = pos.traderRank || 1;
      const counted = computed.tradesDone > 0;
      const calmDelta = computed.pnlUsd > 0 ? 2 : computed.pnlUsd < 0 ? -5 : 0;
      const autoSettled = cmd.type === 'settleFinishedCopyTrade' || computed.isFinished;

      const histEntry = {
        id: pos.id,
        traderId: pos.traderId,
        traderNick: nick,
        traderAvatar: avatar,
        traderRank: rank,
        investedUsd: pos.investedUsd,
        grossEquityUsd: computed.currentEquityUsd,
        profitShareUsd: computed.profitShareUsd,
        payoutUsd: computed.payoutUsd,
        pnlUsd: computed.pnlUsd,
        tradesCount: computed.tradesDone,
        slTriggered: computed.slTriggered,
        autoSettled,
        day: state.day,
        time: formatShortTime(new Date(nowMs)),
      };

      const sign = computed.pnlUsd >= 0 ? '+' : '-';
      const absPnl = formatUsd(Math.abs(computed.pnlUsd));
      const msg: LocalizedText = computed.slTriggered
        ? {
            ru: `Стоп-лосс у ${nick} (-${pos.stopLossPct}%): возврат ${formatUsd(computed.payoutUsd)}`,
            en: `${nick} Stop-Loss (-${pos.stopLossPct}%): returned ${formatUsd(computed.payoutUsd)}`,
          }
        : {
            ru: `Копитрейд ${nick} закрыт: ${sign}${absPnl}`,
            en: `Copy ${nick} closed: ${sign}${absPnl}`,
          };

      return {
        ok: true,
        sfx: computed.pnlUsd >= 0 ? 'win' : 'loss',
        msg,
        state: {
          ...state,
          balance: round2(state.balance + computed.payoutUsd),
          stress: clampStress(state, state.stress + calmDelta),
          activeCopy: null,
          copyHistory: [histEntry, ...state.copyHistory].slice(0, 20),
          dailyTournamentPnl: round2(state.dailyTournamentPnl + computed.pnlUsd),
          seasonBonusPoints: Math.max(0, state.seasonBonusPoints + Math.round(computed.pnlUsd * 0.25)),
          clanXp:
            hasClan(state) && counted && computed.pnlUsd > 0
              ? state.clanXp + Math.max(4, Math.min(25, Math.round(computed.pnlUsd * 0.35)))
              : state.clanXp,
          dailyStats: {
            ...state.dailyStats,
            tradesToday: state.dailyStats.tradesToday + (counted ? 1 : 0),
          },
          stats: {
            ...state.stats,
            tradesCount: state.stats.tradesCount + (counted ? 1 : 0),
          },
        },
      };
    }

    case 'recordMinigameResult': {
      const nowMs = Number.isFinite(cmd.nowMs) ? Number(cmd.nowMs) : Date.now();
      const isPvp = cmd.game !== 'battleship_bot';
      const prevStreak = Math.max(0, Math.floor(Number(state.stats.minigameWinStreak) || 0));
      const prevBest = Math.max(prevStreak, Math.floor(Number(state.stats.minigameBestStreak) || 0));
      const prevRewards = Math.max(0, Math.floor(Number(state.stats.minigameStreakRewards) || 0));
      const nextStreak = isPvp ? (cmd.won ? prevStreak + 1 : 0) : prevStreak;
      const nextBest = Math.max(prevBest, nextStreak);
      const triggeredHotHand = isPvp && cmd.won && nextStreak > 0 && nextStreak % 3 === 0;

      let nextVault = normalizeBoostVault(state.boostVault, nowMs);
      let nextFocus = state.focus;
      let nextStress = state.stress;
      let nextSeasonPts = state.seasonBonusPoints;
      let nextRewards = prevRewards;
      let hotHandMsg: LocalizedText | undefined;

      if (triggeredHotHand) {
        const dep = depositRewardToBoostVault(nextVault, { focus: 15, stress: -10 }, nowMs);
        nextVault = dep.vault;
        if (dep.overflowEnergy > 0) nextFocus = clampFocus(state, nextFocus + dep.overflowEnergy);
        if (dep.overflowStress > 0) nextStress = clampStress(state, nextStress + dep.overflowStress);
        nextSeasonPts = state.seasonBonusPoints + 25;
        nextRewards = prevRewards + 1;
        hotHandMsg = {
          ru: `🔥 Горячая рука (${nextStreak} побед подряд): +15⚡ | +10🧠 на склад и +25 оч. сезона!`,
          en: `🔥 Hot Hand (${nextStreak}-win streak): +15⚡ | +10🧠 to Vault & +25 season pts!`,
        };
      }

      const curWeekKey = getIsoWeekKey(new Date(nowMs));
      const isNewWeek = (state.weeklyQuestKey || curWeekKey) !== curWeekKey;

      return {
        ok: true,
        sfx: triggeredHotHand ? 'win' : undefined,
        msg: hotHandMsg,
        state: {
          ...state,
          focus: nextFocus,
          stress: nextStress,
          boostVault: nextVault,
          seasonBonusPoints: nextSeasonPts,
          dailyStats: {
            ...state.dailyStats,
            minigamesToday: (state.dailyStats.minigamesToday || 0) + 1,
          },
          weeklyQuestKey: curWeekKey,
          weeklyStats: {
            tradesWeek: isNewWeek ? 0 : state.weeklyStats?.tradesWeek || 0,
            jobsWeek: isNewWeek ? 0 : state.weeklyStats?.jobsWeek || 0,
            p2pWeek: isNewWeek ? 0 : state.weeklyStats?.p2pWeek || 0,
            minigamesWeek: (isNewWeek ? 0 : state.weeklyStats?.minigamesWeek || 0) + 1,
          },
          stats: {
            ...state.stats,
            mafiaGames: (state.stats.mafiaGames || 0) + (cmd.game === 'mafia' ? 1 : 0),
            mafiaWins: (state.stats.mafiaWins || 0) + (cmd.game === 'mafia' && cmd.won ? 1 : 0),
            battleshipGames:
              (state.stats.battleshipGames || 0) + (cmd.game === 'battleship' ? 1 : 0),
            battleshipWins:
              (state.stats.battleshipWins || 0) + (cmd.game === 'battleship' && cmd.won ? 1 : 0),
            battleshipBotWins:
              (state.stats.battleshipBotWins || 0) + (cmd.game === 'battleship_bot' && cmd.won ? 1 : 0),
            minigameWinStreak: nextStreak,
            minigameBestStreak: nextBest,
            minigameStreakRewards: nextRewards,
            seasonMinigameGames: (state.stats.seasonMinigameGames || 0) + (isPvp ? 1 : 0),
            seasonMinigameWins: (state.stats.seasonMinigameWins || 0) + (isPvp && cmd.won ? 1 : 0),
          },
        },
      };
    }

    case 'setSpotProtection': {
      const coin = ctx.coins.find((c) => c.id === cmd.coinId);
      if (!coin) return fail(state, 'invalid');
      const hasAny = cmd.tpPct !== null || cmd.slPct !== null || cmd.trailingPct !== null;
      if (!hasAny) {
        const nextProt = { ...(state.spotProtections || {}) };
        delete nextProt[coin.id];
        return {
          ok: true,
          sfx: 'cancel',
          msg: {
            ru: `Авто-защита ${coin.name} отключена`,
            en: `${coin.name} auto-protection cleared`,
          },
          state: {
            ...state,
            spotProtections: nextProt,
          },
        };
      }
      if (!state.upgrades.terminal_v3) {
        return fail(state, 'locked', {
          ru: 'Нужен апгрейд «Терминал v3» в Магазине для спот TP/SL и Трейлинг-стопа',
          en: 'Unlock "Terminal v3" in Shop for Spot TP/SL & Trailing Stop',
        });
      }
      const held = Number(state.holdings[coin.id] || 0);
      if (held <= 0) {
        return fail(state, 'invalid', {
          ru: `Нет ${coin.name} на балансе для установки защиты`,
          en: `No ${coin.name} held to protect`,
        });
      }
      if (cmd.tpPct !== null && (!Number.isFinite(cmd.tpPct) || cmd.tpPct < 2 || cmd.tpPct > 500)) {
        return fail(state, 'invalid', {
          ru: 'Спот TP должен быть от 2% до 500%',
          en: 'Spot TP must be between 2% and 500%',
        });
      }
      if (cmd.slPct !== null && (!Number.isFinite(cmd.slPct) || cmd.slPct < 2 || cmd.slPct > 80)) {
        return fail(state, 'invalid', {
          ru: 'Спот SL должен быть от 2% до 80%',
          en: 'Spot SL must be between 2% and 80%',
        });
      }
      if (
        cmd.trailingPct !== null &&
        (!Number.isFinite(cmd.trailingPct) || cmd.trailingPct < 1.5 || cmd.trailingPct > 50)
      ) {
        return fail(state, 'invalid', {
          ru: 'Трейлинг-стоп должен быть от 1.5% до 50%',
          en: 'Trailing stop must be between 1.5% and 50%',
        });
      }
      const nowMs = typeof cmd.nowMs === 'number' && Number.isFinite(cmd.nowMs) ? cmd.nowMs : Date.now();
      const prevProt = state.spotProtections?.[coin.id];
      const peakPrice = Math.max(coin.price, Number(prevProt?.peakPrice) || coin.price);
      const nextProt = {
        ...(state.spotProtections || {}),
        [coin.id]: {
          coinId: coin.id,
          tpPct: cmd.tpPct,
          slPct: cmd.slPct,
          trailingPct: cmd.trailingPct,
          peakPrice,
          updatedAtMs: nowMs,
        },
      };
      return {
        ok: true,
        sfx: 'toggle',
        msg: {
          ru: `🛡️ Защита ${coin.name} активна${cmd.trailingPct ? ` (Трейлинг -${cmd.trailingPct}%)` : ''}`,
          en: `🛡️ ${coin.name} protection active${cmd.trailingPct ? ` (Trailing -${cmd.trailingPct}%)` : ''}`,
        },
        state: {
          ...state,
          spotProtections: nextProt,
        },
      };
    }

    case 'startTradingChallenge': {
      const nowMs = typeof cmd.nowMs === 'number' && Number.isFinite(cmd.nowMs) ? cmd.nowMs : Date.now();
      const win = getTradingChallengeWindow(nowMs);
      if (state.tradingChallenge && state.tradingChallenge.slotId === win.slotId) {
        return fail(state, 'already', {
          ru: 'Ты уже участвуешь в этом 15-мин спринте',
          en: 'Already joined this 15-min sprint',
        });
      }
      const nw = getNetWorth(state, ctx.coins);
      return {
        ok: true,
        sfx: 'trade',
        msg: {
          ru: `⚡ Спринт 15м запущен! Торгуй ${win.coinId} и сделай +${win.targetRoiPct}% ROI`,
          en: `⚡ 15m Sprint started! Trade ${win.coinId} and reach +${win.targetRoiPct}% ROI`,
        },
        state: {
          ...state,
          selectedCoin: win.coinId,
          tradingChallenge: {
            slotId: win.slotId,
            coinId: win.coinId,
            targetRoiPct: win.targetRoiPct,
            startNetWorth: Math.max(50, round2(nw)),
            bestRoiPct: 0,
            tradesOnCoin: 0,
            startedAtMs: nowMs,
            claimed: false,
          },
        },
      };
    }

    case 'claimTradingChallenge': {
      const nowMs = typeof cmd.nowMs === 'number' && Number.isFinite(cmd.nowMs) ? cmd.nowMs : Date.now();
      const nw = getNetWorth(state, ctx.coins);
      const progress = getTradingChallengeProgress(state.tradingChallenge, nw, nowMs);
      if (!progress.isJoined || !state.tradingChallenge) {
        return fail(state, 'invalid', {
          ru: 'Сначала начни текущий 15-минутный спринт',
          en: 'Join the current 15-min sprint first',
        });
      }
      if (progress.claimed) {
        return fail(state, 'already', {
          ru: 'Награда за этот спринт уже получена',
          en: 'Sprint reward already claimed',
        });
      }
      if (!progress.canClaim) {
        return fail(state, 'locked', {
          ru: `Нужно 1+ сделку по ${state.tradingChallenge.coinId} и ROI ≥ +${state.tradingChallenge.targetRoiPct}%`,
          en: `Need 1+ trade on ${state.tradingChallenge.coinId} & ROI ≥ +${state.tradingChallenge.targetRoiPct}%`,
        });
      }
      const reward = getTradingChallengeReward(state.housingId);
      const dep = depositRewardToBoostVault(
        state.boostVault,
        { focus: reward.vaultEnergy, liquidationShields: reward.liquidationShields },
        nowMs
      );
      return {
        ok: true,
        sfx: 'win',
        msg: {
          ru: `🏆 Спринт закрыт! +$${reward.cash} | +${reward.vaultEnergy}⚡ | 🛡️ +${reward.liquidationShields} щит | +${reward.seasonPts} оч.`,
          en: `🏆 Sprint cleared! +$${reward.cash} | +${reward.vaultEnergy}⚡ | 🛡️ +${reward.liquidationShields} shield | +${reward.seasonPts} pts`,
        },
        state: {
          ...state,
          balance: round2(state.balance + reward.cash),
          focus: dep.overflowEnergy > 0 ? clampFocus(state, state.focus + dep.overflowEnergy) : state.focus,
          boostVault: dep.vault,
          seasonBonusPoints: state.seasonBonusPoints + reward.seasonPts,
          tradingChallenge: {
            ...state.tradingChallenge,
            bestRoiPct: Math.max(state.tradingChallenge.bestRoiPct, progress.effectiveRoiPct),
            claimed: true,
          },
        },
      };
    }
  }
  return fail(state, 'invalid');
}
