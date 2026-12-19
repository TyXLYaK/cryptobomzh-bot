import {
  CLAN_MAX_RESEARCH_NODES,
  CLAN_UPGRADES,
} from '../../data/gameData';
import {
  CLAN_REJOIN_COOLDOWN_MS,
  formatDurationHhMmSs,
  formatShortTime,
  getClanLevelProgress,
  getPlayerClanRoleId,
  hasClan,
} from '../../utils/gameEngine';
import { type GameState } from '../../types/game';
import { type Rng } from '../rng';
import {
  type CommandContext,
  type CommandResult,
  type GameCommand,
  round2,
  clampStress,
  fail,
  noMoneyMsg
} from './types';

export function handleClanCommand(
  state: GameState,
  cmd: GameCommand,
  ctx: CommandContext,
  rng: Rng
): CommandResult | null {
  switch (cmd.type) {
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

    default:
      return null;
  }
}
