import {
  CARS,
  CLOTHES,
  CONSUMABLES,
  HOUSING,
  NEWS_ITEMS,
  STREAK_REWARDS,
  STREET_EVENTS,
  UPGRADES,
} from '../../data/gameData';
import {
  canClaimStreakToday,
  canWorkSideJob,
  formatCoinQty,
  getAvailableBankLoan,
  getBankLoanLimit,
  getIsoWeekKey,
  getMaxBankRepay,
  getNetWorth,
  getNextStreakDay,
  getShopBonuses,
  getStatusModifiers,
  getStoryPurchaseGate,
  getStreetEventScale,
  getTodayDateKey,
  getUpdatedAvgEntry,
  getYesterdayDateKey,
} from '../../utils/gameEngine';
import { type GameState } from '../../types/game';
import {
  BALANCE,
  getNewsAnalysisCost,
} from '../balance';
import {
  depositRewardToBoostVault,
  normalizeBoostVault,
} from '../boostVault';
import { type Rng } from '../rng';
import {
  getTradingChallengeProgress,
  getTradingChallengeReward,
  getTradingChallengeWindow,
} from '../tradingChallenge';
import { PRESTIGE_TIERS } from '../prestige';
import {
  type CommandContext,
  type CommandResult,
  type CommandSfx,
  type GameCommand,
  type LocalizedText,
  round2,
  clampFocus,
  clampStress,
  isAtMaxStress,
  fail,
  noMoneyMsg,
  maxStressMsg,
  notEnoughFocusMsg,
  usd
} from './types';

export function handleLifeCommand(
  state: GameState,
  cmd: GameCommand,
  ctx: CommandContext,
  rng: Rng
): CommandResult | null {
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
            excludedCashDelta: 0,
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
    default:
      return null;
  }
}
