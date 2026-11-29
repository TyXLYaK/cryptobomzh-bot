import {
  CARS,
  CONSUMABLES,
  DAILY_TASKS,
  DAY_SECONDS,
  HOUSING,
  I18N,
  NEWS_ITEMS,
  STREET_EVENTS,
  UPGRADES,
} from '../data/gameData';
import {
  canWorkSideJob,
  formatCoinQty,
  generateSystemScamP2POffers,
  getAvailableBankLoan,
  getMaxBankRepay,
  getShopBonuses,
  getSlotBetAmount,
  getStatusModifiers,
  getUpdatedAvgEntry,
  pickSlotOutcome,
} from '../utils/gameEngine';
import type { Coin, GameState } from '../types/game';
import { BALANCE } from './balance';
import { createCounterRng, type Rng } from './rng';

export type GameCommand =
  | { type: 'analyzeNews' }
  | { type: 'buyConsumable'; id: string }
  | { type: 'buyUpgrade'; id: string }
  | { type: 'buyHousing'; id: string }
  | { type: 'buyCar'; id: string }
  | { type: 'borrow'; amount: number }
  | { type: 'repay'; amount: number }
  | { type: 'sideJob'; job: 'courier' | 'promo' }
  | { type: 'sleep' }
  | { type: 'claimTask'; taskId: string }
  | { type: 'slotsStart'; bet: number }
  | { type: 'slotsSettle'; bet: number; mult: number }
  | { type: 'buyRiskyP2P'; offerId: string; amountUsd: number }
  | { type: 'resolveStreetEvent'; choice: 'a' | 'b' };

export type CommandSfx = 'click' | 'loss' | 'trade' | 'win' | 'sleep' | 'spin';

export type CommandError =
  | 'noMoney'
  | 'limit'
  | 'noFocus'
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
  /** RNG position before the command; with state.rngSeed it lets a server replay the outcome. */
  rngFrom?: number;
}

const round2 = (n: number) => Number(n.toFixed(2));
const round1 = (n: number) => Number(n.toFixed(1));
const clamp100 = (n: number) => Math.max(0, Math.min(100, n));

function fail(state: GameState, error: CommandError, msg?: LocalizedText, sfx: CommandSfx = 'loss'): CommandResult {
  return { ok: false, state, error, msg, sfx };
}

const noMoneyMsg: LocalizedText = { ru: I18N.ru.noMoney, en: I18N.en.noMoney };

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
      if (state.balance < item.price) return fail(state, 'noMoney', noMoneyMsg);
      const sb = getShopBonuses(state);
      const gainFocus = item.focusGain + sb.foodFocusBonus;
      const netStress =
        item.stressGain < 0
          ? item.stressGain - sb.foodStressRelief
          : Math.max(0, round1(item.stressGain * sb.stressMult));
      const text = `${item.icon} ⚡ +${gainFocus}% · 🧠 ${netStress > 0 ? '+' : ''}${netStress}%`;
      return {
        ok: true,
        sfx: 'trade',
        msg: { ru: text, en: text },
        state: {
          ...state,
          balance: round2(state.balance - item.price),
          focus: clamp100(state.focus + gainFocus),
          stress: clamp100(round1(state.stress + netStress)),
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
      const home = HOUSING.find((h) => h.id === cmd.id);
      if (!home) return fail(state, 'invalid');
      if (state.housingId === cmd.id) return fail(state, 'already', undefined, 'click');
      if (home.price > 0 && state.balance < home.price) return fail(state, 'noMoney', noMoneyMsg);
      return {
        ok: true,
        sfx: 'win',
        msg: { ru: `${home.icon} ${home.ruName}`, en: `${home.icon} ${home.enName}` },
        state: { ...state, balance: round2(state.balance - home.price), housingId: home.id },
      };
    }

    case 'buyCar': {
      const car = CARS.find((c) => c.id === cmd.id);
      if (!car) return fail(state, 'invalid');
      if (state.carId === cmd.id) return fail(state, 'already', undefined, 'click');
      if (car.price > 0 && state.balance < car.price) return fail(state, 'noMoney', noMoneyMsg);
      return {
        ok: true,
        sfx: 'win',
        msg: { ru: `${car.icon} ${car.ruName}`, en: `${car.icon} ${car.enName}` },
        state: { ...state, balance: round2(state.balance - car.price), carId: car.id },
      };
    }

    case 'borrow': {
      const take = Math.min(getAvailableBankLoan(state.debt), cmd.amount);
      if (!(take > 0)) {
        return fail(state, 'limit', { ru: 'Лимит займа исчерпан', en: 'Loan limit reached' });
      }
      return {
        ok: true,
        sfx: 'trade',
        msg: { ru: `+${usd(take, 0)}`, en: `+${usd(take, 0)}` },
        state: {
          ...state,
          debt: round2(state.debt + take),
          balance: round2(state.balance + take),
          stress: Math.min(100, state.stress + BALANCE.bank.borrowStress),
        },
      };
    }

    case 'repay': {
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
      if (!canWorkSideJob(state, ctx.coins)) {
        const cap = BALANCE.sideJob.maxGrossAssets;
        return fail(state, 'locked', {
          ru: `Подработка доступна при активах ≤ $${cap}`,
          en: `Side jobs require gross assets ≤ $${cap}`,
        });
      }
      const cfg = BALANCE.sideJob[cmd.job];
      const m = getStatusModifiers(state);
      const sb = getShopBonuses(state);
      const focusCost = Math.max(BALANCE.sideJob.minFocusCost, Math.round(cfg.focusCost * sb.jobFocusMult));
      const stressGain = round1(cfg.stressGain * sb.stressMult);
      if (state.focus < focusCost) {
        return fail(state, 'noFocus', { ru: 'Не хватает фокуса!', en: 'Not enough focus!' });
      }
      const payout = Math.max(BALANCE.sideJob.minPayout, Math.round(cfg.payout * m.jobMult));
      return {
        ok: true,
        sfx: 'trade',
        msg: { ru: `${I18N.ru.jobDone}: +$${payout}`, en: `${I18N.en.jobDone}: +$${payout}` },
        state: {
          ...state,
          balance: round2(state.balance + payout),
          focus: Math.max(0, state.focus - focusCost),
          stress: Math.min(100, round1(state.stress + stressGain)),
          daySecLeft: Math.max(1, state.daySecLeft - cfg.timeCostSec),
          dailyStats: { ...state.dailyStats, jobsToday: state.dailyStats.jobsToday + 1 },
        },
      };
    }

    case 'sleep': {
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
          focus: clamp100(state.focus + task.rewardFocus),
          stress: clamp100(state.stress + task.rewardStress),
        },
      };
    }

    case 'slotsStart': {
      if (state.spinning) return { ok: false, state, error: 'busy' };
      const bet = getSlotBetAmount(cmd.bet);
      if (state.balance < bet) return fail(state, 'noMoney', noMoneyMsg);
      const outcome = pickSlotOutcome(rng);
      return {
        ok: true,
        sfx: 'spin',
        slots: { reels: outcome.reels, mult: outcome.mult, bet },
        state: { ...state, spinning: true, balance: round2(state.balance - bet) },
      };
    }

    case 'slotsSettle': {
      const bet = getSlotBetAmount(cmd.bet);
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
            stress: Math.max(0, round1(state.stress - relief)),
          },
        };
      }
      const lossStress = Math.max(BALANCE.slots.minLossStress, getStatusModifiers(state).casinoLossStress);
      const text = `-$${bet} · 🧠 +${lossStress}%`;
      return {
        ok: true,
        sfx: 'loss',
        msg: { ru: text, en: text },
        state: { ...state, spinning: false, stress: Math.min(100, round1(state.stress + lossStress)) },
      };
    }

    case 'buyRiskyP2P': {
      const bucket = Math.floor(Math.max(0, DAY_SECONDS - state.daySecLeft) / 60);
      const offer = generateSystemScamP2POffers(state.day, bucket).find((o) => o.id === cmd.offerId);
      if (!offer) return { ok: false, state, error: 'invalid' };
      const amount = cmd.amountUsd;
      if (!Number.isFinite(amount) || amount <= 0) return { ok: false, state, error: 'invalid' };
      if (state.balance < amount) return fail(state, 'noMoney', noMoneyMsg);

      const coin = ctx.coins.find((c) => c.id === offer.coinId) || ctx.coins[0];
      const mods = getStatusModifiers(state);
      const scamChance = Math.max(0.05, Math.min(0.75, offer.scamChance + mods.p2pScamBonus));
      const unitPrice = coin.price * offer.priceMult;
      const qty = Number((amount / unitPrice).toFixed(6));
      const common = {
        dailyStats: { ...state.dailyStats, p2pDealsToday: state.dailyStats.p2pDealsToday + 1 },
        stats: { ...state.stats, p2pDealsCount: state.stats.p2pDealsCount + 1 },
      };

      if (rng.next() < scamChance) {
        const stressHit = state.upgrades.stress_shield ? 5 : 8;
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
            stress: Math.min(100, state.stress + stressHit),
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

      const pickA = cmd.choice === 'a';
      let balance = state.balance;
      let focus = state.focus;
      let stress = state.stress;
      let sfx: CommandSfx = 'click';
      let msg: LocalizedText = { ru: '', en: '' };
      const holdings = { ...state.holdings };
      const avgEntryPrices = { ...state.avgEntryPrices };

      switch (ev.id) {
        case 'se_insider':
          if (pickA && state.balance >= 40) {
            if (rng.next() < 0.62) {
              balance += 56;
              sfx = 'win';
              msg = { ru: 'Пул выстрелил! +$56 чистого профита', en: 'Pool pumped! +$56 net' };
            } else {
              balance -= 40;
              stress += 5;
              sfx = 'loss';
              msg = { ru: 'Инсайд оказался фейком! -$40', en: 'Rugged tip! -$40' };
            }
          } else {
            focus += 4;
            msg = { ru: '+4⚡', en: '+4⚡' };
          }
          break;
        case 'se_patrol':
          if (pickA && state.balance >= 35) {
            balance -= 35;
            stress -= 2;
            sfx = 'trade';
            msg = { ru: 'Вопрос решён (-$35)', en: 'Settled quietly (-$35)' };
          } else {
            focus -= 14;
            stress += 7;
            sfx = 'loss';
            msg = { ru: 'Ушёл дворами (-14⚡)', en: 'Sprinted away (-14⚡)' };
          }
          break;
        case 'se_vip_drop':
          if (pickA && state.focus >= 18) {
            balance += 55;
            focus -= 18;
            stress += 6;
            sfx = 'win';
            msg = { ru: 'VIP-доставка выполнена! +$55', en: 'VIP delivery done! +$55' };
          } else {
            focus += 2;
            msg = { ru: '+2⚡', en: '+2⚡' };
          }
          break;
        case 'se_flash_dip':
          if (pickA && state.balance >= 50) {
            const coin = ctx.coins.find((c) => c.id === state.selectedCoin) || ctx.coins[0];
            const unitPrice = coin.price * 0.84;
            const gotQty = Number((50 / unitPrice).toFixed(6));
            const prevQty = Number(holdings[coin.id] || 0);
            avgEntryPrices[coin.id] = getUpdatedAvgEntry(prevQty, avgEntryPrices[coin.id], gotQty, unitPrice);
            holdings[coin.id] = Number((prevQty + gotQty).toFixed(6));
            balance -= 50;
            sfx = 'win';
            const text = `+${formatCoinQty(gotQty, coin.id)} ${coin.name} (-16% OTC)`;
            msg = { ru: text, en: text };
          } else {
            stress -= 3;
            msg = { ru: '-3🧠', en: '-3🧠' };
          }
          break;
        case 'se_duel':
          if (pickA && state.balance >= 30) {
            if (rng.next() < 0.5) {
              balance += 35;
              sfx = 'win';
              msg = { ru: 'Победа в дуэли! +$35', en: 'Won coin flip! +$35' };
            } else {
              balance -= 30;
              stress += 4;
              sfx = 'loss';
              msg = { ru: 'Не повезло (-$30)', en: 'Lost coin flip (-$30)' };
            }
          } else {
            focus += 3;
            msg = { ru: '+3⚡', en: '+3⚡' };
          }
          break;
        case 'se_phishing':
          if (pickA && state.balance >= 18) {
            balance -= 18;
            stress -= 8;
            sfx = 'trade';
            msg = { ru: 'Прокси включён (-$18, -8🧠)', en: 'eSIM proxy active (-$18)' };
          } else if (rng.next() < 0.3) {
            const lost = Math.min(balance, 35);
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

      return {
        ok: true,
        sfx,
        msg: msg.ru || msg.en ? msg : undefined,
        state: {
          ...state,
          balance: Math.max(0, round2(balance)),
          focus: clamp100(focus),
          stress: clamp100(stress),
          holdings,
          avgEntryPrices,
          activeStreetEvent: null,
          stats: { ...state.stats, streetEventsResolved: state.stats.streetEventsResolved + 1 },
        },
      };
    }
  }
}
