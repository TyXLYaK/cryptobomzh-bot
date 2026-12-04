import {
  AVATARS,
  CARS,
  CLAN_MAX_RESEARCH_NODES,
  CLAN_UPGRADES,
  CLOTHES,
  CONSUMABLES,
  COSMETICS,
  DAILY_TASKS,
  DAY_SECONDS,
  HOUSING,
  I18N,
  MESSAGE_FRAMES,
  NEWS_ITEMS,
  P2P_SELLERS,
  STREAK_REWARDS,
  STREET_EVENTS,
  UPGRADES,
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
  getAvailableBankLoan,
  getAvailableLeverages,
  getActionFocusCost,
  getBankLoanLimit,
  getClanLevelProgress,
  getFuturesPnl,
  getMaxBankRepay,
  getMaxFocus,
  getMaxLimitOrders,
  getMaxStress,
  getNetWorth,
  getNextStreakDay,
  getPlayerClanRoleId,
  getShopBonuses,
  getSlotBetAmount,
  getSpotExecutionPrices,
  getSpotFeeRate,
  getStatusModifiers,
  getStreetEventScale,
  getTodayDateKey,
  getTournamentBonusMult,
  getUpdatedAvgEntry,
  getUtcDateKey,
  hasClan,
  isUserOrderFillable,
  pickSlotOutcome,
} from '../utils/gameEngine';
import type {
  Coin,
  CoinId,
  CopyTraderProfile,
  CustomSyndicate,
  DiceFace,
  GameState,
  OptionDirection,
  OptionDurationSec,
  SideJobId,
  SpotSide,
  WheelSectorId,
} from '../types/game';
import { BALANCE, calcDiceMultiplier, calcMinesMultiplier, WHEEL_SEGMENTS } from './balance';
import {
  DONATE_CONFIG,
  getDailyCashPacksUsed,
  getDonateSku,
  getPremiumAvatar,
  getSideJobDurationMultiplier,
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
import { createCounterRng, pickIndex, type Rng } from './rng';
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

export type GameCommand =
  | { type: 'analyzeNews' }
  | { type: 'buyConsumable'; id: string }
  | { type: 'buyUpgrade'; id: string }
  | { type: 'buyHousing'; id: string }
  | { type: 'buyCar'; id: string }
  | { type: 'buyClothing'; id: string }
  | { type: 'equipClothing'; id: string }
  | { type: 'markStorySeen'; storyId: string }
  | { type: 'borrow'; amount: number }
  | { type: 'repay'; amount: number }
  | { type: 'sideJob'; job: SideJobId; nowMs: number }
  | { type: 'sleep' }
  | { type: 'claimTask'; taskId: string }
  | { type: 'slotsStart'; bet: number }
  | { type: 'slotsSettle'; bet: number; mult: number }
  | { type: 'minesStart'; bet: number; minesCount: number }
  | { type: 'minesPick'; index: number }
  | { type: 'minesCashout' }
  | { type: 'diceStart'; bet: number; faces: DiceFace[] }
  | { type: 'diceSettle'; bet: number; mult: number }
  | { type: 'wheelStart'; bet: number; sector: WheelSectorId }
  | { type: 'wheelSettle'; bet: number; mult: number }
  | { type: 'buyRiskyP2P'; offerId: string; amountUsd: number }
  | { type: 'resolveStreetEvent'; choice: 'a' | 'b' }
  | { type: 'spotTrade'; side: SpotSide; qty: number; nowMs: number }
  | { type: 'createLimitOrder'; side: SpotSide; qty: number; targetPrice: number; nowMs: number }
  | { type: 'cancelLimitOrder'; orderId: string }
  | { type: 'setLeverage'; leverage: number }
  | { type: 'openFutures'; side: 'long' | 'short'; margin: number; tpPct: number | null; slPct: number | null }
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
  | { type: 'settleFinishedCopyTrade'; nowMs: number };

export type CommandSfx = 'click' | 'loss' | 'trade' | 'win' | 'sleep' | 'spin';

export type CommandError =
  | 'noMoney'
  | 'limit'
  | 'noFocus'
  | 'maxStress'
  | 'locked'
  | 'invalid'
  | 'already'
  | 'busy';

export interface LocalizedText {
  ru: string;
  en: string;
}

export interface SlotsStartData {
  reels: [string, string, string];
  mult: number;
  bet: number;
}

export interface MinesResultData {
  hitMine: boolean;
  index: number;
  mineIndices?: number[];
  mult?: number;
  payout?: number;
  autoCashout?: boolean;
}

export interface DiceRollData {
  roll: DiceFace;
  won: boolean;
  selectedFaces: DiceFace[];
  mult: number;
  bet: number;
  payout: number;
}

export interface WheelStartData {
  chosenSector: WheelSectorId;
  landedSector: WheelSectorId;
  segmentIndex: number;
  mult: number;
  bet: number;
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
  /** Extra payload for commands that need the UI to animate something. */
  slots?: SlotsStartData;
  mines?: MinesResultData;
  dice?: DiceRollData;
  wheel?: WheelStartData;
  /** RNG position before the command; with state.rngSeed it lets a server replay the outcome. */
  rngFrom?: number;
}

const round2 = (n: number) => Number(n.toFixed(2));
const clampFocus = (state: GameState, n: number) =>
  Math.max(0, Math.min(getMaxFocus(state), Math.round(n)));
const clampStress = (state: GameState, n: number) =>
  Math.max(0, Math.min(getMaxStress(state), Math.round(n)));
const isAtMaxStress = (state: GameState) => state.stress >= getMaxStress(state);

function fail(state: GameState, error: CommandError, msg?: LocalizedText, sfx: CommandSfx = 'loss'): CommandResult {
  return { ok: false, state, error, msg, sfx };
}

const noMoneyMsg: LocalizedText = { ru: I18N.ru.noMoney, en: I18N.en.noMoney };

const maxStressMsg: LocalizedText = {
  ru: 'У вас трясутся руки, нужно снять напряжение (Понизьте уровень стресса)',
  en: 'Your hands are shaking, you need to relieve tension (Lower your stress level)',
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
    cmd.type === 'slotsSettle' ||
    cmd.type === 'diceSettle' ||
    cmd.type === 'wheelSettle' ||
    cmd.type === 'equipCosmetic' ||
    cmd.type === 'equipMessageFrame' ||
    cmd.type === 'equipAvatar' ||
    cmd.type === 'equipClothing' ||
    cmd.type === 'markStorySeen' ||
    cmd.type === 'applyVerifiedStarPurchase' ||
    cmd.type === 'settleExpiredListing' ||
    cmd.type === 'settleOption' ||
    cmd.type === 'settleFinishedCopyTrade';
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
      const cost = BALANCE.news.analysisCost;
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
      const text = `${item.icon} ⚡ +${gainFocus} · 🧠 ${netStress > 0 ? '+' : ''}${netStress}`;
      return {
        ok: true,
        sfx: 'trade',
        msg: { ru: text, en: text },
        state: {
          ...state,
          balance: round2(state.balance - item.price),
          focus: clampFocus(state, state.focus + gainFocus),
          stress: clampStress(state, state.stress + netStress),
        },
      };
    }

    case 'buyUpgrade': {
      const upg = UPGRADES.find((u) => u.id === cmd.id);
      if (!upg) return fail(state, 'invalid');
      if (state.upgrades[cmd.id]) return fail(state, 'already', undefined, 'click');
      if (state.balance < upg.price) return fail(state, 'noMoney', noMoneyMsg);
      return {
        ok: true,
        sfx: 'win',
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
      const currentIdx = Math.max(0, HOUSING.findIndex((h) => h.id === state.housingId));
      if (targetIdx <= currentIdx) return fail(state, 'already', undefined, 'click');
      if (targetIdx > currentIdx + 1) {
        const reqHome = HOUSING[currentIdx + 1];
        return fail(state, 'locked', {
          ru: `Сначала открой предыдущую ступень: «${reqHome.ruName}»`,
          en: `Unlock the previous tier first: "${reqHome.enName}"`,
        });
      }
      if (home.price > 0 && state.balance < home.price) return fail(state, 'noMoney', noMoneyMsg);
      const nextState: GameState = { ...state, balance: round2(state.balance - home.price), housingId: home.id };
      nextState.focus = clampFocus(nextState, nextState.focus);
      nextState.stress = clampStress(nextState, nextState.stress);
      return {
        ok: true,
        sfx: 'win',
        msg: { ru: `${home.icon} ${home.ruName}`, en: `${home.icon} ${home.enName}` },
        state: nextState,
      };
    }

    case 'buyCar': {
      const targetIdx = CARS.findIndex((c) => c.id === cmd.id);
      if (targetIdx < 0) return fail(state, 'invalid');
      const car = CARS[targetIdx];
      const currentIdx = Math.max(0, CARS.findIndex((c) => c.id === state.carId));
      if (targetIdx <= currentIdx) return fail(state, 'already', undefined, 'click');
      if (targetIdx > currentIdx + 1) {
        const reqCar = CARS[currentIdx + 1];
        return fail(state, 'locked', {
          ru: `Сначала купи предыдущую машину: «${reqCar.ruName}»`,
          en: `Buy the previous vehicle first: "${reqCar.enName}"`,
        });
      }
      if (car.price > 0 && state.balance < car.price) return fail(state, 'noMoney', noMoneyMsg);
      const nextState: GameState = { ...state, balance: round2(state.balance - car.price), carId: car.id };
      nextState.focus = clampFocus(nextState, nextState.focus);
      nextState.stress = clampStress(nextState, nextState.stress);
      return {
        ok: true,
        sfx: 'win',
        msg: { ru: `${car.icon} ${car.ruName}`, en: `${car.icon} ${car.enName}` },
        state: nextState,
      };
    }

    case 'buyClothing': {
      const targetIdx = CLOTHES.findIndex((c) => c.id === cmd.id);
      if (targetIdx < 0) return fail(state, 'invalid');
      const item = CLOTHES[targetIdx];
      const ownedList = Array.isArray(state.ownedClothingIds) && state.ownedClothingIds.length
        ? state.ownedClothingIds
        : ['cloth_rags'];
      if (ownedList.includes(item.id)) return fail(state, 'already', undefined, 'click');
      let maxOwnedIdx = 0;
      for (let i = 0; i < CLOTHES.length; i++) {
        if (ownedList.includes(CLOTHES[i].id) || state.clothingId === CLOTHES[i].id) {
          maxOwnedIdx = i;
        }
      }
      if (targetIdx <= maxOwnedIdx) return fail(state, 'already', undefined, 'click');
      if (targetIdx > maxOwnedIdx + 1) {
        const reqCloth = CLOTHES[maxOwnedIdx + 1];
        return fail(state, 'locked', {
          ru: `Сначала купи предыдущий образ: «${reqCloth.ruName}»`,
          en: `Unlock the previous outfit first: "${reqCloth.enName}"`,
        });
      }
      if (item.price > 0 && state.balance < item.price) return fail(state, 'noMoney', noMoneyMsg);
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
        sfx: 'win',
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
        sfx: 'click',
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
        sfx: 'trade',
        msg: { ru: `+${usd(take, 0)}`, en: `+${usd(take, 0)}` },
        state: {
          ...state,
          debt: round2(state.debt + take),
          balance: round2(state.balance + take),
          stress: clampStress(state, state.stress + BALANCE.bank.borrowStress),
        },
      };
    }

    case 'repay': {
      if (!Number.isFinite(cmd.amount) || cmd.amount <= 0) {
        return fail(state, 'invalid');
      }
      const pay = Math.min(getMaxBankRepay(state.debt, state.balance), cmd.amount);
      if (!(pay > 0)) return fail(state, 'noMoney', noMoneyMsg);
      return {
        ok: true,
        sfx: 'win',
        msg: { ru: `-${usd(pay, 0)}`, en: `-${usd(pay, 0)}` },
        state: {
          ...state,
          balance: round2(state.balance - pay),
          debt: Math.max(0, round2(state.debt - pay)),
          stress: Math.max(0, state.stress - BALANCE.bank.repayStressRelief),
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
      if (state.spinning) {
        return fail(state, 'busy', {
          ru: 'Дождись остановки слотов!',
          en: 'Wait for slots to finish!',
        });
      }
      if (state.crashBet && !state.crashBet.cashedOut) {
        return fail(state, 'busy', {
          ru: 'Сначала заверши раунд в Краше!',
          en: 'Finish your active Crash round first!',
        });
      }
      if (state.activeMines) {
        return fail(state, 'busy', {
          ru: 'Сначала заверши раунд в Минах!',
          en: 'Finish your active Mines round first!',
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
      const m = getStatusModifiers(state);
      const sb = getShopBonuses(state, nowMs);
      const focusCost = Math.max(
        BALANCE.sideJob.minFocusCost,
        Math.round(cfg.focusCost * sb.jobFocusMult) + m.extraFocusCost
      );
      const stressGain = Math.max(1, Math.round(cfg.stressGain * sb.stressMult * m.stressGainMult));
      if (state.focus < focusCost) {
        return fail(state, 'noFocus', notEnoughFocusMsg(focusCost, state.focus));
      }
      const payout = Math.max(BALANCE.sideJob.minPayout, Math.round(cfg.payout * m.jobMult));
      const durationSec = Math.max(
        5,
        Math.round(cfg.timeCostSec * getSideJobDurationMultiplier(state, nowMs))
      );
      return {
        ok: true,
        sfx: 'click',
        msg: {
          ru: `Смена началась (${durationSec}с) · +$${payout} по завершении`,
          en: `Shift started (${durationSec}s) · +$${payout} on finish`,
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
      if (state.spinning || state.activeMines || (state.crashBet && !state.crashBet.cashedOut)) {
        return fail(state, 'busy', {
          ru: 'Сначала заверши игру в казино!',
          en: 'Finish your active casino round first!',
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
        state.dailyStats[task.statKey] < task.target
      ) {
        return { ok: false, state, error: 'invalid' };
      }
      return {
        ok: true,
        sfx: 'win',
        msg: { ru: I18N.ru.taskClaimed, en: I18N.en.taskClaimed },
        state: {
          ...state,
          claimedDailyTaskIds: [...state.claimedDailyTaskIds, task.id],
          balance: round2(state.balance + task.rewardCash),
          focus: clampFocus(state, state.focus + task.rewardFocus),
          stress: clampStress(state, state.stress + task.rewardStress),
        },
      };
    }

    case 'slotsStart': {
      if (state.spinning) return { ok: false, state, error: 'busy' };
      if (isAtMaxStress(state)) return fail(state, 'maxStress', maxStressMsg);
      const bet = getSlotBetAmount(cmd.bet);
      if (state.balance < bet) return fail(state, 'noMoney', noMoneyMsg);
      const focusCost = getActionFocusCost(state, BALANCE.focusCosts.casinoSpin);
      if (state.focus < focusCost) {
        return fail(state, 'noFocus', notEnoughFocusMsg(focusCost, state.focus));
      }
      const outcome = pickSlotOutcome(rng);
      return {
        ok: true,
        sfx: 'spin',
        slots: { reels: outcome.reels, mult: outcome.mult, bet },
        state: {
          ...state,
          bet,
          spinning: true,
          focus: Math.max(0, state.focus - focusCost),
          balance: round2(state.balance - bet),
        },
      };
    }

    case 'slotsSettle': {
      if (!state.spinning) return fail(state, 'invalid');
      const allowedMults = [0, ...BALANCE.slots.tiers.map((tier) => tier.mult)];
      if (!Number.isFinite(cmd.mult) || !allowedMults.includes(cmd.mult)) {
        return fail(state, 'invalid');
      }
      const bet = getSlotBetAmount(cmd.bet);
      if (bet !== getSlotBetAmount(state.bet)) return fail(state, 'invalid');
      if (cmd.mult > 0) {
        const winAmt = round2(bet * cmd.mult);
        const relief =
          cmd.mult >= BALANCE.slots.bigWinMult ? BALANCE.slots.bigWinStressRelief : BALANCE.slots.winStressRelief;
        const text = `+${usd(winAmt)} (x${cmd.mult})`;
        return {
          ok: true,
          sfx: 'win',
          msg: { ru: text, en: text },
          state: {
            ...state,
            spinning: false,
            balance: round2(state.balance + winAmt),
            stress: clampStress(state, state.stress - relief),
          },
        };
      }
      const m = getStatusModifiers(state);
      const shieldMult = state.upgrades.stress_shield ? 0.85 : 1;
      const lossStress = Math.max(
        BALANCE.slots.minLossStress,
        Math.round((BALANCE.slots.minLossStress + m.casinoLossStress) * shieldMult * m.stressGainMult)
      );
      const text = `-$${bet} · 🧠 +${lossStress}`;
      return {
        ok: true,
        sfx: 'loss',
        msg: { ru: text, en: text },
        state: { ...state, spinning: false, stress: clampStress(state, state.stress + lossStress) },
      };
    }

    case 'minesStart': {
      if (state.spinning || state.activeMines) {
        return fail(state, 'busy', {
          ru: 'Сначала заверши текущий раунд!',
          en: 'Finish the current round first!',
        });
      }
      if (isAtMaxStress(state)) return fail(state, 'maxStress', maxStressMsg);
      const bet = getSlotBetAmount(cmd.bet);
      const validCounts = BALANCE.mines.validMinesCounts as readonly number[];
      if (!validCounts.includes(cmd.minesCount)) return fail(state, 'invalid');
      if (state.balance < bet) return fail(state, 'noMoney', noMoneyMsg);
      const focusCost = getActionFocusCost(state, BALANCE.focusCosts.casinoSpin);
      if (state.focus < focusCost) {
        return fail(state, 'noFocus', notEnoughFocusMsg(focusCost, state.focus));
      }

      const pool = Array.from({ length: BALANCE.mines.gridSize }, (_, idx) => idx);
      for (let i = 0; i < cmd.minesCount; i++) {
        const swapIdx = i + pickIndex(rng, pool.length - i);
        const tmp = pool[i];
        pool[i] = pool[swapIdx];
        pool[swapIdx] = tmp;
      }
      const mineIndices = pool.slice(0, cmd.minesCount).sort((a, b) => a - b);

      return {
        ok: true,
        sfx: 'click',
        state: {
          ...state,
          bet,
          focus: Math.max(0, state.focus - focusCost),
          balance: round2(state.balance - bet),
          activeMines: {
            stake: bet,
            minesCount: cmd.minesCount,
            mineIndices,
            revealedSafe: [],
          },
        },
      };
    }

    case 'minesPick': {
      const mines = state.activeMines;
      if (!mines) return fail(state, 'invalid');
      if (!Number.isInteger(cmd.index) || cmd.index < 0 || cmd.index >= BALANCE.mines.gridSize) {
        return fail(state, 'invalid');
      }
      if (mines.revealedSafe.includes(cmd.index)) {
        return fail(state, 'already');
      }

      if (mines.mineIndices.includes(cmd.index)) {
        const m = getStatusModifiers(state);
        const shieldMult = state.upgrades.stress_shield ? 0.85 : 1;
        const lossStress = Math.max(
          BALANCE.mines.minLossStress,
          Math.round((BALANCE.mines.minLossStress + m.casinoLossStress) * shieldMult * m.stressGainMult)
        );
        const text = `💥 -$${mines.stake} · 🧠 +${lossStress}`;
        return {
          ok: true,
          sfx: 'loss',
          msg: { ru: text, en: text },
          mines: {
            hitMine: true,
            index: cmd.index,
            mineIndices: mines.mineIndices,
          },
          state: {
            ...state,
            activeMines: null,
            stress: clampStress(state, state.stress + lossStress),
          },
        };
      }

      const nextRevealed = [...mines.revealedSafe, cmd.index];
      const mult = calcMinesMultiplier(nextRevealed.length, mines.minesCount);
      const maxSafe = BALANCE.mines.gridSize - mines.minesCount;

      if (nextRevealed.length >= maxSafe) {
        const payout = round2(mines.stake * mult);
        const relief =
          mult >= BALANCE.mines.bigWinMult ? BALANCE.mines.bigWinStressRelief : BALANCE.mines.winStressRelief;
        const text = `+${usd(payout)} (x${mult})`;
        return {
          ok: true,
          sfx: 'win',
          msg: { ru: text, en: text },
          mines: {
            hitMine: false,
            index: cmd.index,
            mineIndices: mines.mineIndices,
            mult,
            payout,
            autoCashout: true,
          },
          state: {
            ...state,
            activeMines: null,
            balance: round2(state.balance + payout),
            stress: clampStress(state, state.stress - relief),
          },
        };
      }

      return {
        ok: true,
        sfx: 'trade',
        mines: {
          hitMine: false,
          index: cmd.index,
          mult,
        },
        state: {
          ...state,
          activeMines: {
            ...mines,
            revealedSafe: nextRevealed,
          },
        },
      };
    }

    case 'minesCashout': {
      const mines = state.activeMines;
      if (!mines) return fail(state, 'invalid');
      if (mines.revealedSafe.length < 1) {
        return fail(state, 'locked', {
          ru: 'Открой хотя бы 1 безопасную клетку!',
          en: 'Reveal at least 1 safe tile first!',
        });
      }
      const mult = calcMinesMultiplier(mines.revealedSafe.length, mines.minesCount);
      const payout = round2(mines.stake * mult);
      const relief =
        mult >= BALANCE.mines.bigWinMult ? BALANCE.mines.bigWinStressRelief : BALANCE.mines.winStressRelief;
      const text = `+${usd(payout)} (x${mult})`;
      return {
        ok: true,
        sfx: 'win',
        msg: { ru: text, en: text },
        mines: {
          hitMine: false,
          index: -1,
          mineIndices: mines.mineIndices,
          mult,
          payout,
        },
        state: {
          ...state,
          activeMines: null,
          balance: round2(state.balance + payout),
          stress: clampStress(state, state.stress - relief),
        },
      };
    }

    case 'diceStart': {
      if (state.spinning) return fail(state, 'busy');
      if (isAtMaxStress(state)) return fail(state, 'maxStress', maxStressMsg);
      const bet = getSlotBetAmount(cmd.bet);
      if (!Array.isArray(cmd.faces)) return fail(state, 'invalid');
      const uniqueFaces: DiceFace[] = [];
      for (const f of cmd.faces) {
        if (!Number.isInteger(f) || f < 1 || f > 6) return fail(state, 'invalid');
        const face = f as DiceFace;
        if (uniqueFaces.includes(face)) return fail(state, 'invalid');
        uniqueFaces.push(face);
      }
      uniqueFaces.sort((a, b) => a - b);
      if (uniqueFaces.length < BALANCE.dice.minFaces || uniqueFaces.length > BALANCE.dice.maxFaces) {
        return fail(state, 'invalid');
      }
      if (state.balance < bet) return fail(state, 'noMoney', noMoneyMsg);
      const focusCost = getActionFocusCost(state, BALANCE.focusCosts.casinoSpin);
      if (state.focus < focusCost) {
        return fail(state, 'noFocus', notEnoughFocusMsg(focusCost, state.focus));
      }

      const roll = (1 + pickIndex(rng, BALANCE.dice.faces.length)) as DiceFace;
      const won = uniqueFaces.includes(roll);
      const mult = won ? calcDiceMultiplier(uniqueFaces.length) : 0;
      const payout = won ? round2(bet * mult) : 0;

      return {
        ok: true,
        sfx: 'spin',
        dice: { roll, won, selectedFaces: uniqueFaces, mult, bet, payout },
        state: {
          ...state,
          bet,
          spinning: true,
          focus: Math.max(0, state.focus - focusCost),
          balance: round2(state.balance - bet),
        },
      };
    }

    case 'diceSettle': {
      if (!state.spinning) return fail(state, 'invalid');
      const allowedMults = [
        0,
        ...Array.from(
          { length: BALANCE.dice.maxFaces - BALANCE.dice.minFaces + 1 },
          (_, i) => calcDiceMultiplier(BALANCE.dice.minFaces + i)
        ),
      ];
      if (!Number.isFinite(cmd.mult) || !allowedMults.includes(cmd.mult)) {
        return fail(state, 'invalid');
      }
      const bet = getSlotBetAmount(cmd.bet);
      if (bet !== getSlotBetAmount(state.bet)) return fail(state, 'invalid');
      if (cmd.mult > 0) {
        const winAmt = round2(bet * cmd.mult);
        const relief =
          cmd.mult >= BALANCE.dice.bigWinMult ? BALANCE.dice.bigWinStressRelief : BALANCE.dice.winStressRelief;
        const text = `+${usd(winAmt)} (x${cmd.mult})`;
        return {
          ok: true,
          sfx: 'win',
          msg: { ru: text, en: text },
          state: {
            ...state,
            spinning: false,
            balance: round2(state.balance + winAmt),
            stress: clampStress(state, state.stress - relief),
          },
        };
      }
      const m = getStatusModifiers(state);
      const shieldMult = state.upgrades.stress_shield ? 0.85 : 1;
      const lossStress = Math.max(
        BALANCE.dice.minLossStress,
        Math.round((BALANCE.dice.minLossStress + m.casinoLossStress) * shieldMult * m.stressGainMult)
      );
      const text = `-$${bet} · 🧠 +${lossStress}`;
      return {
        ok: true,
        sfx: 'loss',
        msg: { ru: text, en: text },
        state: { ...state, spinning: false, stress: clampStress(state, state.stress + lossStress) },
      };
    }

    case 'wheelStart': {
      if (state.spinning) return fail(state, 'busy');
      if (isAtMaxStress(state)) return fail(state, 'maxStress', maxStressMsg);
      const sectorDef = BALANCE.wheel.sectors.find((s) => s.id === cmd.sector);
      if (!sectorDef) return fail(state, 'invalid');
      const bet = getSlotBetAmount(cmd.bet);
      if (state.balance < bet) return fail(state, 'noMoney', noMoneyMsg);
      const focusCost = getActionFocusCost(state, BALANCE.focusCosts.casinoSpin);
      if (state.focus < focusCost) {
        return fail(state, 'noFocus', notEnoughFocusMsg(focusCost, state.focus));
      }

      const segmentIndex = pickIndex(rng, WHEEL_SEGMENTS.length);
      const landedSector = WHEEL_SEGMENTS[segmentIndex];
      const mult = landedSector === cmd.sector ? sectorDef.mult : 0;

      return {
        ok: true,
        sfx: 'spin',
        wheel: {
          chosenSector: cmd.sector,
          landedSector,
          segmentIndex,
          mult,
          bet,
        },
        state: {
          ...state,
          bet,
          spinning: true,
          focus: Math.max(0, state.focus - focusCost),
          balance: round2(state.balance - bet),
        },
      };
    }

    case 'wheelSettle': {
      if (!state.spinning) return fail(state, 'invalid');
      const allowedMults: number[] = [0, ...BALANCE.wheel.sectors.map((s) => s.mult)];
      if (!Number.isFinite(cmd.mult) || !allowedMults.includes(cmd.mult)) {
        return fail(state, 'invalid');
      }
      const bet = getSlotBetAmount(cmd.bet);
      if (bet !== getSlotBetAmount(state.bet)) return fail(state, 'invalid');
      if (cmd.mult > 0) {
        const winAmt = round2(bet * cmd.mult);
        const relief =
          cmd.mult >= BALANCE.wheel.bigWinMult ? BALANCE.wheel.bigWinStressRelief : BALANCE.wheel.winStressRelief;
        const text = `+${usd(winAmt)} (x${cmd.mult})`;
        return {
          ok: true,
          sfx: 'win',
          msg: { ru: text, en: text },
          state: {
            ...state,
            spinning: false,
            balance: round2(state.balance + winAmt),
            stress: clampStress(state, state.stress - relief),
          },
        };
      }
      const m = getStatusModifiers(state);
      const shieldMult = state.upgrades.stress_shield ? 0.85 : 1;
      const lossStress = Math.max(
        BALANCE.wheel.minLossStress,
        Math.round((BALANCE.wheel.minLossStress + m.casinoLossStress) * shieldMult * m.stressGainMult)
      );
      const text = `-$${bet} · 🧠 +${lossStress}`;
      return {
        ok: true,
        sfx: 'loss',
        msg: { ru: text, en: text },
        state: { ...state, spinning: false, stress: clampStress(state, state.stress + lossStress) },
      };
    }

    case 'spotTrade': {
      const coin = ctx.coins.find((c) => c.id === state.selectedCoin) || ctx.coins[0];
      if (!Number.isFinite(cmd.qty) || cmd.qty <= 0) {
        return fail(state, 'invalid', { ru: 'Задай количество монет', en: 'Set coin amount' });
      }
      const m = getStatusModifiers(state);
      const feeRate = getSpotFeeRate(state);
      const executionPrices = getSpotExecutionPrices(coin.price, m.spotSlipRate, feeRate);
      const timeStr = formatShortTime(new Date(cmd.nowMs));

      const MIN_COUNTED_TRADE_USD = 1;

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
          (m.isTilt ? 3 : m.isPanicked ? 2 : m.isTense ? 1 : 0) +
          (m.isBurnout ? 2 : m.isDrained ? 1 : m.isTired ? 1 : 0);
        const buyStress =
          rawBuyStress > 0
            ? Math.max(1, Math.round(rawBuyStress * getShopBonuses(state, cmd.nowMs).stressMult))
            : 0;
        const qtyText = `${formatCoinQty(boughtQty, coin.id)} ${coin.name}`;
        return {
          ok: true,
          sfx: 'trade',
          msg: { ru: `${I18N.ru.p2pBuy} ${qtyText}`, en: `${I18N.en.p2pBuy} ${qtyText}` },
          state: {
            ...state,
            balance: round2(state.balance - cappedSpend),
            focus: Math.max(0, state.focus - focusCost),
            holdings: { ...state.holdings, [coin.id]: Number((prevQty + boughtQty).toFixed(6)) },
            avgEntryPrices: { ...state.avgEntryPrices, [coin.id]: nextAvg },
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
            stress: buyStress > 0 ? clampStress(state, state.stress + buyStress) : state.stress,
            dailyStats: {
              ...state.dailyStats,
              tradesToday: state.dailyStats.tradesToday + (countsAsTrade ? 1 : 0),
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
      if (remQty <= 0) delete nextAvg[coin.id];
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
          holdings: { ...state.holdings, [coin.id]: remQty },
          avgEntryPrices: nextAvg,
          balance: round2(state.balance + proceeds),
          unlockedCosmetics: nextUnlocked,
          dailyTournamentPnl: round2(state.dailyTournamentPnl + realizedPnl * tInfo.mult),
          seasonBonusPoints: Math.max(0, state.seasonBonusPoints + Math.round(realizedPnl * 0.25)),
          clanXp:
            hasClan(state) && countsAsTrade
              ? state.clanXp + (realizedPnl > 0 ? Math.max(4, Math.min(28, Math.round(realizedPnl * 0.4))) : 2)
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
          stress: Math.max(0, state.stress - relief),
          dailyStats: {
            ...state.dailyStats,
            tradesToday: state.dailyStats.tradesToday + (countsAsTrade ? 1 : 0),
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
      const cleanPrice = Number(cmd.targetPrice.toFixed(coin.price < 1 ? 6 : 2));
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
        return {
          ok: true,
          sfx: 'trade',
          msg: { ru: 'Лимитный ордер размещён', en: 'Limit order placed' },
          state: {
            ...state,
            balance: round2(state.balance - cappedLock),
            focus: Math.max(0, state.focus - focusCost),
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
        sfx: 'click',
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
      return { ok: true, sfx: 'click', state: { ...state, leverage: cmd.leverage } };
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
      return {
        ok: true,
        sfx: 'trade',
        msg: { ru: label, en: label },
        state: {
          ...state,
          leverage: lev,
          balance: round2(state.balance - margin),
          stress: clampStress(state, state.stress + addedStress),
          focus: Math.max(0, state.focus - focusCost),
          futuresPos: {
            coinId: coin.id,
            side: cmd.side,
            entryPrice: coin.price,
            margin,
            leverage: lev,
            tpPct: cmd.tpPct,
            slPct: cmd.slPct,
          },
          stats: {
            ...state.stats,
            futuresOpened: state.stats.futuresOpened + 1,
          },
        },
      };
    }

    case 'closeFutures': {
      const pos = state.futuresPos;
      if (!pos) return fail(state, 'invalid');
      const coin = ctx.coins.find((c) => c.id === pos.coinId) || ctx.coins[0];
      const pnl = getFuturesPnl(pos, ctx.coins);
      const meaningfulMove = Math.abs(pnl) >= 0.5;
      const stressDelta = pnl > 0 ? -3 : pnl < 0 ? 3 : 0;
      const tInfo = getTournamentBonusMult(state, 'futures', pos.coinId, cmd.nowMs);
      const nextUnlocked = [...state.unlockedCosmetics];
      if (meaningfulMove && tInfo.whaleHit && !nextUnlocked.includes('cos_whale')) nextUnlocked.push('cos_whale');
      const pnlMsg = `PnL: ${pnl >= 0 ? '+' : ''}${formatUsd(pnl)}`;
      return {
        ok: true,
        sfx: pnl >= 0 ? 'win' : 'loss',
        msg: { ru: pnlMsg, en: pnlMsg },
        state: {
          ...state,
          balance: round2(state.balance + Math.max(0, pos.margin + pnl)),
          futuresPos: null,
          stress: clampStress(state, state.stress + stressDelta),
          unlockedCosmetics: nextUnlocked,
          dailyTournamentPnl: round2(state.dailyTournamentPnl + pnl * tInfo.mult),
          seasonBonusPoints: Math.max(0, state.seasonBonusPoints + Math.round(pnl * 0.25)),
          clanXp:
            hasClan(state) && meaningfulMove
              ? state.clanXp + (pnl > 0 ? Math.max(5, Math.min(35, Math.round(pnl * 0.45))) : 3)
              : state.clanXp,
          dailyStats: {
            ...state.dailyStats,
            tradesToday: state.dailyStats.tradesToday + (meaningfulMove ? 1 : 0),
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
      const remaining = Math.max(0, seller.dailyUsdLimit - used);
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
      const stressAdd = m.highStress || m.isDrained || m.isBurnout ? 1 : 0;
      const text = `${seller.nick}: +${formatCoinQty(qty, coin.id)} ${coin.name}`;
      return {
        ok: true,
        sfx: 'trade',
        msg: { ru: text, en: text },
        state: {
          ...state,
          balance: round2(state.balance - spend),
          focus: Math.max(0, state.focus - focusCost),
          stress: stressAdd > 0 ? clampStress(state, state.stress + stressAdd) : state.stress,
          holdings: { ...state.holdings, [coin.id]: Number((prevQty + qty).toFixed(6)) },
          avgEntryPrices: {
            ...state.avgEntryPrices,
            [coin.id]: getUpdatedAvgEntry(prevQty, prevAvg, qty, effectivePrice),
          },
          p2pSellerUsedToday: { ...state.p2pSellerUsedToday, [seller.id]: round2(used + spend) },
          dailyStats: { ...state.dailyStats, p2pDealsToday: state.dailyStats.p2pDealsToday + 1 },
          stats: { ...state.stats, p2pDealsCount: state.stats.p2pDealsCount + 1 },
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
      const cleanRate = Number(cmd.rate.toFixed(coin.price < 1 ? 6 : 2));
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
        : { ru: 'Размещён (курс вне ±1.5% — ждёт цену)', en: 'Posted (outside ±1.5% band — waiting)' };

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
        sfx: 'click',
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
        sfx: 'click',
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
        sfx: 'trade',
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
        sfx: 'win',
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
        sfx: 'win',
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
          stress: Math.max(0, state.stress - 2),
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
        sfx: 'win',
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
        sfx: 'click',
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
        sfx: 'trade',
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
        sfx: 'trade',
        msg: { ru: `${def.icon} ${def.ruTitle}`, en: `${def.icon} ${def.enTitle}` },
        state: { ...state, equippedMessageFrameId: targetId },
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
          sfx: 'trade',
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
        sfx: 'trade',
        state: { ...state, avatar: target },
      };
    }

    case 'claimStreak': {
      const nowMs = Number.isFinite(cmd.nowMs) ? cmd.nowMs : Date.now();
      if (!canClaimStreakToday(state, nowMs)) return { ok: false, state, error: 'already' };
      const streakDay = getNextStreakDay(state, nowMs);
      const reward = STREAK_REWARDS[streakDay - 1] || STREAK_REWARDS[0];
      const todayKey = getTodayDateKey(new Date(nowMs));
      return {
        ok: true,
        sfx: 'win',
        msg: {
          ru: `Стрик дня ${streakDay}! +$${reward.cash}`,
          en: `Day ${streakDay} streak! +$${reward.cash}`,
        },
        state: {
          ...state,
          loginStreak: state.lastStreakClaimDate ? streakDay : 1,
          lastStreakClaimDate: todayKey,
          balance: round2(state.balance + reward.cash),
          focus: clampFocus(state, state.focus + reward.focus),
          stress: clampStress(state, state.stress + reward.stress),
        },
      };
    }

    case 'buyRiskyP2P': {
      if (isAtMaxStress(state)) return fail(state, 'maxStress', maxStressMsg);
      const bucket = Math.floor(Math.max(0, DAY_SECONDS - state.daySecLeft) / 60);
      const offer = generateSystemScamP2POffers(state.day, bucket).find((o) => o.id === cmd.offerId);
      if (!offer) return { ok: false, state, error: 'invalid' };
      const amount = cmd.amountUsd;
      if (!Number.isFinite(amount) || amount <= 0) return { ok: false, state, error: 'invalid' };
      if (state.balance < amount) return fail(state, 'noMoney', noMoneyMsg);
      const focusCost = getActionFocusCost(state, BALANCE.focusCosts.p2pRisky);
      if (state.focus < focusCost) {
        return fail(state, 'noFocus', notEnoughFocusMsg(focusCost, state.focus));
      }

      const coin = ctx.coins.find((c) => c.id === offer.coinId) || ctx.coins[0];
      const mods = getStatusModifiers(state);
      const sb = getShopBonuses(state);
      const scamChance = Math.max(0.05, Math.min(0.75, offer.scamChance + mods.p2pScamBonus));
      const unitPrice = coin.price * offer.priceMult;
      const qty = Number((amount / unitPrice).toFixed(6));
      const common = {
        dailyStats: { ...state.dailyStats, p2pDealsToday: state.dailyStats.p2pDealsToday + 1 },
        stats: { ...state.stats, p2pDealsCount: state.stats.p2pDealsCount + 1 },
      };

      if (rng.next() < scamChance) {
        const baseStressHit = state.upgrades.stress_shield ? 5 : 8;
        const stressHit = Math.max(4, Math.round(baseStressHit * sb.stressMult * mods.stressGainMult));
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
            stress: clampStress(state, state.stress + stressHit),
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
          stress: Math.max(0, state.stress - 2),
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
              stress += 5;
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
            stress -= 2;
            sfx = 'trade';
            msg = { ru: `Вопрос решён (-$${fine})`, en: `Settled quietly (-$${fine})` };
          } else {
            focus -= 14;
            stress += 7;
            sfx = 'loss';
            msg = { ru: 'Ушёл дворами (-14 энергии)', en: 'Sprinted away (-14 energy)' };
          }
          break;
        }
        case 'se_vip_drop': {
          const reward = Math.round(55 * scale);
          if (pickA && state.focus >= 18) {
            balance += reward;
            focus -= 18;
            stress += 6;
            sfx = 'win';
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
            sfx = 'win';
            const text = `+${formatCoinQty(gotQty, coin.id)} ${coin.name} (-16% OTC)`;
            msg = { ru: text, en: text };
          } else {
            stress -= 3;
            msg = { ru: '-3 стресса', en: '-3 stress' };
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
              stress += 4;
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
            stress -= 8;
            sfx = 'trade';
            msg = { ru: `Прокси включён (-$${proxyCost}, -8 стресса)`, en: `eSIM proxy active (-$${proxyCost})` };
          } else if (rng.next() < 0.3) {
            const lost = Math.min(balance, breachLoss);
            balance -= lost;
            stress += 6;
            sfx = 'loss';
            msg = { ru: `Слили сессию! -$${lost.toFixed(0)}`, en: `Session drained! -$${lost.toFixed(0)}` };
          } else {
            sfx = 'win';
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
        sfx: 'win',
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
          ru: `Нужна квалификация: ${q.tradesCurrent}/${q.tradesTarget} сделок · День ${q.dayCurrent}/${q.dayTarget} · $${q.netWorthCurrent}/$${q.netWorthTarget}`,
          en: `Qualification required: ${q.tradesCurrent}/${q.tradesTarget} trades · Day ${q.dayCurrent}/${q.dayTarget} · $${q.netWorthCurrent}/$${q.netWorthTarget}`,
        });
      }
      return {
        ok: true,
        sfx: 'win',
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
      if (ref.totalClaimedInvitees >= REFERRAL_CONFIG.maxLifetimeClaims) {
        return fail(state, 'limit', {
          ru: `Достигнут лимит аккаунта (${REFERRAL_CONFIG.maxLifetimeClaims} наград)`,
          en: `Account cap reached (${REFERRAL_CONFIG.maxLifetimeClaims} referral rewards)`,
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
        sfx: 'win',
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
      return {
        ok: true,
        sfx: 'win',
        msg: {
          ru: `Веха «${milestone.ruTitle}»: +$${milestone.rewardCash} · +${milestone.rewardFocus} энергии`,
          en: `Milestone "${milestone.enTitle}": +$${milestone.rewardCash} · +${milestone.rewardFocus} energy`,
        },
        state: {
          ...state,
          balance: round2(state.balance + milestone.rewardCash),
          focus: clampFocus(state, state.focus + milestone.rewardFocus),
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
          sfx: 'win',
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
          sfx: 'win',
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
          sfx: 'win',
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

      if (sku.category === 'boosts' && sku.boostId && sku.durationHours) {
        const currentUntil = Math.max(nowMs, state.donate.activeBoosts[sku.boostId] ?? 0);
        const nextUntil = currentUntil + sku.durationHours * 60 * 60 * 1000;
        return {
          ok: true,
          sfx: 'win',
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
          sfx: 'win',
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
      const maxAllowed = getListingMaxStake(state.balance, nw);
      if (rawStake > maxAllowed) {
        return fail(state, 'limit', {
          ru: `Лимит аллокации на раунд: $${maxAllowed.toFixed(0)} (до 35% капитала, макс. $${BALANCE.listing.maxStakeCap})`,
          en: `Round cap is $${maxAllowed.toFixed(0)} (up to 35% net worth, max $${BALANCE.listing.maxStakeCap})`,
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
      const baseStress = round.token.tier === 3 ? 8 : round.token.tier === 2 ? 5 : 3;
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
          stress: clampStress(state, state.stress + stressGain),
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
      const stressDelta = pnlUsd > 0 ? -2 : pnlUsd < 0 ? 3 : 0;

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
          ? `$${pos.ticker} · x${sellMult.toFixed(2)} (+${formatUsd(pnlUsd)})`
          : `$${pos.ticker} · x${sellMult.toFixed(2)} (-${formatUsd(Math.abs(pnlUsd))})`;

      return {
        ok: true,
        sfx: pnlUsd >= 0 ? 'win' : 'loss',
        msg: { ru: msgText, en: msgText },
        state: {
          ...state,
          balance: round2(state.balance + payoutUsd),
          stress: clampStress(state, state.stress + stressDelta),
          activeListing: null,
          listingLastSettledRoundId: pos.roundId,
          listingHistory: [histEntry, ...state.listingHistory].slice(0, 20),
          dailyTournamentPnl: round2(state.dailyTournamentPnl + pnlUsd),
          seasonBonusPoints: Math.max(0, state.seasonBonusPoints + Math.round(pnlUsd * 0.25)),
          clanXp:
            hasClan(state) && meaningfulMove
              ? state.clanXp + (pnlUsd > 0 ? Math.max(4, Math.min(25, Math.round(pnlUsd * 0.35))) : 2)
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
      const hardCap = getOptionHardCap(nw);
      if (rawStake > hardCap) {
        return fail(state, 'limit', {
          ru: `Лимит опциона: $${hardCap} (до 25% капитала, макс. $${BALANCE.options.maxStakeCap})`,
          en: `Option cap: $${hardCap} (up to 25% net worth, max $${BALANCE.options.maxStakeCap})`,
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
          ru: `Опцион ${dirArrow} ${coin.name} (${cmd.durationSec}с · x${mult.toFixed(2)}): $${rawStake}`,
          en: `Option ${dirArrow} ${coin.name} (${cmd.durationSec}s · x${mult.toFixed(2)}): $${rawStake}`,
        },
        state: {
          ...state,
          balance: round2(state.balance - rawStake),
          focus: Math.max(0, state.focus - focusCost),
          stress: clampStress(state, state.stress + stressGain),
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
      const stressDelta = outcome === 'win' ? -1 : outcome === 'loss' ? 2 : 0;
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
          stress: clampStress(state, state.stress + stressDelta),
          activeOption: null,
          optionHistory: [histEntry, ...state.optionHistory].slice(0, 20),
          dailyTournamentPnl: round2(state.dailyTournamentPnl + pnlUsd),
          seasonBonusPoints: Math.max(0, state.seasonBonusPoints + Math.round(pnlUsd * 0.25)),
          clanXp:
            hasClan(state) && counted
              ? state.clanXp + (outcome === 'win' ? Math.max(3, Math.min(20, Math.round(pnlUsd * 0.35))) : 1)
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
      const hardCap = getCopyHardCap(nw);
      if (rawStake > hardCap) {
        return fail(state, 'limit', {
          ru: `Лимит копитрейда: $${hardCap} (до 40% капитала, макс. $${BALANCE.copy.maxStakeCap})`,
          en: `Copy cap: $${hardCap} (up to 40% net worth, max $${BALANCE.copy.maxStakeCap})`,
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
          stress: clampStress(state, state.stress + entryStress),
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
      const stressDelta = computed.pnlUsd > 0 ? -2 : computed.pnlUsd < 0 ? 3 : 0;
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
          stress: clampStress(state, state.stress + stressDelta),
          activeCopy: null,
          copyHistory: [histEntry, ...state.copyHistory].slice(0, 20),
          dailyTournamentPnl: round2(state.dailyTournamentPnl + computed.pnlUsd),
          seasonBonusPoints: Math.max(0, state.seasonBonusPoints + Math.round(computed.pnlUsd * 0.25)),
          clanXp:
            hasClan(state) && counted
              ? state.clanXp +
                (computed.pnlUsd > 0 ? Math.max(4, Math.min(25, Math.round(computed.pnlUsd * 0.35))) : 2)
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
  }
  return fail(state, 'invalid');
}
