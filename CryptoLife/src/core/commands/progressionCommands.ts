import {
  AVATARS,
  COSMETICS,
  DAILY_ALL_COMPLETE_BONUS,
  DAILY_TASKS,
  I18N,
  MESSAGE_FRAMES,
  SEASON_PASS_TIERS,
  WEEKLY_ALL_COMPLETE_BONUS,
  WEEKLY_TASKS,
} from '../../data/gameData';
import {
  formatDurationHhMmSs,
  getActiveDailyEvent,
  getIsoWeekKey,
  getMaxFocus,
  getMaxStress,
  getNetWorth,
  getSeasonClockState,
  getSeasonPoints,
  getTodayDateKey,
  getUtcDateKey,
  getWeekendSprintInfo,
} from '../../utils/gameEngine';
import { type GameState } from '../../types/game';
import { getDailyQuestHousingMult } from '../balance';
import {
  BOOST_ID_TO_TICKET_ID,
  BOOST_VAULT_CAPS,
  BOOST_VAULT_TICKET_BY_ID,
  depositRewardToBoostVault,
  normalizeBoostVault,
} from '../boostVault';
import {
  DONATE_CONFIG,
  getDailyCashPacksUsed,
  getDonateSku,
  getPremiumAvatar,
  hasSeasonPassPro,
} from '../donate';
import {
  canBindReferralCode,
  getDailyReferralClaimsUsed,
  getQualifiedInviteeCount,
  getReferralQualification,
  isValidReferralCode,
  normalizeReferralCode,
  REFERRAL_CONFIG,
  REFERRAL_MILESTONES,
} from '../referral';
import { type Rng } from '../rng';
import {
  DEFAULT_NAME_STYLE_ID,
  NAME_STYLES,
} from '../nameStyles';
import {
  DEFAULT_UI_THEME_ID,
  FREE_UI_THEME_IDS,
  normalizeUnlockedUiThemes,
  UI_THEME_MAP,
} from '../uiThemes';
import {
  type CommandContext,
  type CommandResult,
  type GameCommand,
  round2,
  clampFocus,
  clampStress,
  fail
} from './types';

export function handleProgressionCommand(
  state: GameState,
  cmd: GameCommand,
  ctx: CommandContext,
  rng: Rng
): CommandResult | null {
  switch (cmd.type) {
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

    case 'buyUiTheme': {
      const targetId = String(cmd.themeId || '').trim();
      const def = UI_THEME_MAP[targetId];
      if (!def) return fail(state, 'invalid');
      const currentThemes = normalizeUnlockedUiThemes(state.unlockedUiThemes);
      if (currentThemes.includes(targetId)) {
        return fail(state, 'already', {
          ru: 'Эта тема уже открыта',
          en: 'Theme already owned',
        });
      }
      if (def.tier !== 'cash' || !def.priceUsd || def.priceUsd <= 0) {
        return fail(state, 'locked', {
          ru: 'Эта тема открывается в Премиум-магазине',
          en: 'This theme is unlocked in the Premium Shop',
        });
      }
      if (state.balance < def.priceUsd) {
        return fail(state, 'noMoney', {
          ru: `Недостаточно средств (нужно $${def.priceUsd.toLocaleString()})`,
          en: `Not enough cash ($${def.priceUsd.toLocaleString()} required)`,
        });
      }
      const nextThemes = Array.from(new Set([...FREE_UI_THEME_IDS, ...currentThemes, targetId]));
      return {
        ok: true,
        sfx: 'equip',
        msg: {
          ru: `${def.icon} Тема «${def.ruTitle}» куплена и применена!`,
          en: `${def.icon} "${def.enTitle}" theme unlocked & applied!`,
        },
        state: {
          ...state,
          balance: round2(state.balance - def.priceUsd),
          unlockedUiThemes: nextThemes,
          equippedUiThemeId: targetId,
        },
      };
    }

    case 'equipUiTheme': {
      const targetId = String(cmd.themeId || '').trim();
      const def = UI_THEME_MAP[targetId];
      if (!def) return fail(state, 'invalid');
      const currentThemes = normalizeUnlockedUiThemes(state.unlockedUiThemes);
      if (!currentThemes.includes(targetId)) {
        return fail(state, 'locked', {
          ru: 'Сначала разблокируй эту тему',
          en: 'Unlock this theme first',
        });
      }
      return {
        ok: true,
        sfx: 'equip',
        msg: {
          ru: `${def.icon} Тема: ${def.ruTitle}`,
          en: `${def.icon} Theme: ${def.enTitle}`,
        },
        state: {
          ...state,
          unlockedUiThemes: currentThemes,
          equippedUiThemeId: targetId || DEFAULT_UI_THEME_ID,
        },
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

      if (sku.category === 'cosmetics' && sku.uiThemeId) {
        const currentThemes = normalizeUnlockedUiThemes(state.unlockedUiThemes);
        if (currentThemes.includes(sku.uiThemeId)) {
          return fail(state, 'already', {
            ru: 'Эта тема оформления уже открыта',
            en: 'UI theme already owned',
          });
        }
        const nextThemes = Array.from(new Set([...currentThemes, sku.uiThemeId]));
        return {
          ok: true,
          sfx: 'equip',
          msg: {
            ru: `${sku.icon} Открыта и применена ${sku.ruTitle}!`,
            en: `${sku.icon} Unlocked & applied ${sku.enTitle}!`,
          },
          state: {
            ...state,
            unlockedUiThemes: nextThemes,
            equippedUiThemeId: sku.uiThemeId,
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

    default:
      return null;
  }
}
