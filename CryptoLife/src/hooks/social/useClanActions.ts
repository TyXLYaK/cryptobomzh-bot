import {
  type CommandResult,
  type GameCommand,
} from '../../core/commands';
import { CLAN_ICONS } from '../../data/gameData';
import {
  type ClanRoleId,
  type ClanRoleLabels,
  type ClanWeeklyContractId,
  type ClanWeeklyContractsProgress,
  type Coin,
  type CustomSyndicate,
  type GameState,
} from '../../types/game';
import { normalizeBoostVault } from '../../core/boostVault';
import {
  flushPendingSync,
  hasPendingSync,
  hasSession,
} from '../../utils/api/transport';
import {
  claimClanContractRemote,
  contributeClanRemote,
  createClanRemote,
  disbandClanRemote,
  fetchClanInvites,
  fetchClans,
  inviteToClanRemote,
  joinClanRemote,
  kickClanMemberRemote,
  leaveClanRemote,
  researchClanRemote,
  respondClanInviteRemote,
  setClanMemberRoleRemote,
  transferClanLeaderRemote,
  updateClanRemote,
  updateClanRoleNamesRemote,
  type ClanInviteRow,
  type RemoteClan,
  type RemoteClanMember,
} from '../../utils/api/socialApi';
import {
  getMaxFocus,
  getMaxStress,
  hasClan,
} from '../../utils/gameEngine';
import { type SoundKind } from '../../utils/soundFx';
import type React from 'react';
import type { ClanCapacityInfo } from '../useSocialSync';

export interface UseClanActionsParams {
  stateRef: React.MutableRefObject<GameState>;
  coinsRef: React.MutableRefObject<Coin[]>;
  playerName: string;
  liveClans: RemoteClan[] | null;
  creatingClan: boolean;
  joiningClanTag: string | null;
  setCreatingClan: React.Dispatch<React.SetStateAction<boolean>>;
  setJoiningClanTag: React.Dispatch<React.SetStateAction<string | null>>;
  setLiveClans: React.Dispatch<React.SetStateAction<RemoteClan[] | null>>;
  setLiveClanRoster: React.Dispatch<React.SetStateAction<RemoteClanMember[] | null>>;
  setClanCapacityInfo: React.Dispatch<React.SetStateAction<ClanCapacityInfo | null>>;
  setClanWeeklyContracts: React.Dispatch<React.SetStateAction<ClanWeeklyContractsProgress | null>>;
  setClanInvites: React.Dispatch<React.SetStateAction<ClanInviteRow[]>>;
  setChatChannel: React.Dispatch<React.SetStateAction<'global' | 'clan' | 'dm'>>;
  setChatOpen: React.Dispatch<React.SetStateAction<boolean>>;
  syncClanRoster: (tag: string, includeDirectory?: boolean) => Promise<void>;
  handleSendChat: (text: string, channel?: 'global' | 'clan') => void;
  updateAndSave: (
    updater: (prev: GameState) => GameState,
    nextCoins?: Coin[],
    immediateSync?: boolean
  ) => void;
  dispatch: (cmd: GameCommand) => CommandResult;
  notify: (msg: string) => void;
  playSfx: (kind: SoundKind, extra?: { mult?: number }) => void;
}

export function useClanActions({
  stateRef,
  coinsRef,
  playerName,
  liveClans,
  creatingClan,
  joiningClanTag,
  setCreatingClan,
  setJoiningClanTag,
  setLiveClans,
  setLiveClanRoster,
  setClanCapacityInfo,
  setClanWeeklyContracts,
  setClanInvites,
  setChatChannel,
  setChatOpen,
  syncClanRoster,
  handleSendChat,
  updateAndSave,
  dispatch,
  notify,
  playSfx,
}: UseClanActionsParams) {
  const handleJoinSyndicate = async (clan: CustomSyndicate) => {
    if (joiningClanTag) return;
    const now = Date.now();
    const cur = stateRef.current;

    if (hasClan(cur) || (cur.clanCooldownUntilMs || 0) > now) {
      dispatch({ type: 'joinSyndicate', syndicateId: 'syn_custom', clan, nowMs: now });
      return;
    }

    let nextClan: CustomSyndicate = clan;
    let joinedRemoteClan: RemoteClan | undefined;
    if (hasSession()) {
      setJoiningClanTag(clan.tag);
      const remote = await joinClanRemote(clan.tag);
      setJoiningClanTag(null);
      if (!remote.ok || !remote.clan) {
        playSfx('error');
        if (remote.error === 'clan_full') {
          notify(
            cur.lang === 'en'
              ? 'This clan is full! No open slots.'
              : 'В клане нет свободных мест! Клан заполнен.'
          );
        } else {
          notify(
            cur.lang === 'en'
              ? 'Could not join clan. Refresh the list and try again.'
              : 'Не удалось вступить в клан. Обнови список и попробуй снова.'
          );
        }
        return;
      }
      joinedRemoteClan = remote.clan;
      nextClan = {
        tag: remote.clan.tag,
        name: remote.clan.name,
        icon: remote.clan.icon,
        ...(remote.clan.motto ? { motto: remote.clan.motto } : {}),
        ...(remote.clan.founderUserId ? { founderUserId: remote.clan.founderUserId } : {}),
        ...(remote.clan.founderName ? { founderName: remote.clan.founderName } : {}),
        ...(remote.clan.roleLabels ? { roleLabels: remote.clan.roleLabels } : {}),
        role: 'member',
        isFounder: false,
      };
    }

    const res = dispatch({
      type: 'joinSyndicate',
      syndicateId: 'syn_custom',
      clan: nextClan,
      nowMs: Date.now(),
    });
    if (res.ok) {
      if (joinedRemoteClan) {
        const remoteXp = typeof joinedRemoteClan.clanXp === 'number' ? joinedRemoteClan.clanXp : undefined;
        const remoteTreasury =
          typeof joinedRemoteClan.clanTreasury === 'number' ? joinedRemoteClan.clanTreasury : undefined;
        const remoteResIds = Array.isArray(joinedRemoteClan.roleLabels?.__research)
          ? joinedRemoteClan.roleLabels.__research
          : undefined;
        if (remoteXp !== undefined || remoteTreasury !== undefined || remoteResIds !== undefined) {
          updateAndSave((prev) => ({
            ...prev,
            ...(remoteXp !== undefined ? { clanXp: remoteXp } : {}),
            ...(remoteTreasury !== undefined ? { clanTreasury: remoteTreasury } : {}),
            ...(remoteResIds !== undefined
              ? { clanUpgrades: Object.fromEntries(remoteResIds.map((id) => [id, true])) }
              : {}),
          }));
        }
      }
      setClanInvites([]);
      if (hasPendingSync()) void flushPendingSync({ keepalive: false });
      if (hasSession()) {
        void fetchClans().then((list) => list && setLiveClans(list));
        void syncClanRoster(nextClan.tag);
      }
    }
  };

  const handleLeaveSyndicate = async () => {
    const wasLeader = Boolean(
      stateRef.current.customSyndicate?.isFounder || stateRef.current.customSyndicate?.role === 'leader'
    );
    const lang = stateRef.current.lang;
    const res = dispatch({ type: 'leaveSyndicate', nowMs: Date.now() });
    if (res.ok) {
      setLiveClanRoster(null);
      setClanCapacityInfo(null);
      setClanWeeklyContracts(null);
      if (hasPendingSync()) void flushPendingSync({ keepalive: false });
      if (hasSession()) {
        const remote = await leaveClanRemote();
        if (wasLeader && remote.ok) {
          if (remote.disbanded) {
            notify(
              lang === 'en'
                ? 'You left the clan as its last member — the clan was closed.'
                : 'Ты вышел из клана последним — клан был закрыт.'
            );
          } else if (remote.newLeaderName) {
            notify(
              lang === 'en'
                ? `Leadership automatically transferred to ${remote.newLeaderName}.`
                : `Лидерство автоматически передано игроку ${remote.newLeaderName}.`
            );
          }
        }
        void fetchClans().then((list) => list && setLiveClans(list));
      }
    }
  };

  const handleDisbandClan = async (confirmTag: string): Promise<boolean> => {
    const cur = stateRef.current;
    if (!hasClan(cur) || !cur.customSyndicate) return false;
    const cleanConfirm = confirmTag.replace(/[^A-Z0-9А-ЯЁ]/gi, '').toUpperCase().slice(0, 4);
    if (cleanConfirm !== cur.customSyndicate.tag.toUpperCase()) {
      playSfx('error');
      notify(
        cur.lang === 'en'
          ? `Enter [${cur.customSyndicate.tag}] to confirm disbanding.`
          : `Введи тег [${cur.customSyndicate.tag}] для подтверждения роспуска.`
      );
      return false;
    }

    let disbandAdminRev: number | undefined;
    let disbandSaveSeq: number | undefined;
    if (hasSession()) {
      if (hasPendingSync()) {
        await flushPendingSync({ keepalive: false });
      }
      const remote = await disbandClanRemote(cleanConfirm);
      if (!remote.ok) {
        playSfx('error');
        const msg =
          remote.error === 'leader_only'
            ? cur.lang === 'en'
              ? 'Only the clan leader can disband the clan.'
              : 'Только глава клана может распустить клан.'
            : cur.lang === 'en'
              ? 'Could not disband the clan. Try again.'
              : 'Не удалось распустить клан. Попробуй снова.';
        notify(msg);
        return false;
      }
      disbandAdminRev = remote.adminRevision;
      disbandSaveSeq = remote.saveSeq;
    }

    const clanTag = cur.customSyndicate.tag;
    setLiveClanRoster(null);
    setClanCapacityInfo(null);
    setClanWeeklyContracts(null);
    updateAndSave(
      (prev) => ({
        ...prev,
        syndicateId: '',
        customSyndicate: null,
        clanXp: 0,
        clanTreasury: 0,
        clanContribTotal: 0,
        clanUpgrades: {},
        clanChatMessages: [],
        unreadClanChat: false,
        clanCooldownUntilMs: Date.now() + 24 * 60 * 60 * 1000,
        ...(typeof disbandAdminRev === 'number' && Number.isFinite(disbandAdminRev)
          ? { adminRevision: Math.max(Math.floor(Number(prev.adminRevision) || 0), Math.floor(disbandAdminRev)) }
          : {}),
        ...(typeof disbandSaveSeq === 'number' && Number.isFinite(disbandSaveSeq)
          ? { saveSeq: Math.max(Math.floor(Number(prev.saveSeq) || 0), Math.floor(disbandSaveSeq)) }
          : {}),
      }),
      coinsRef.current,
      true
    );
    playSfx('cancel');
    notify(
      cur.lang === 'en'
        ? `Clan [${clanTag}] has been disbanded.`
        : `Клан [${clanTag}] распущен.`
    );
    if (hasSession()) {
      void fetchClans().then((list) => list && setLiveClans(list));
    }
    return true;
  };

  const handleContributeClan = async (amountUsd: number): Promise<void> => {
    const cur = stateRef.current;
    const amt = Math.round(Number(amountUsd) * 100) / 100;
    if (!hasClan(cur) || !Number.isFinite(amt) || amt < 10) return;
    if (!hasSession()) {
      dispatch({ type: 'contributeClan', amountUsd: amt });
      return;
    }
    if (cur.balance < amt) {
      playSfx('error');
      notify(cur.lang === 'en' ? 'Not enough cash for contribution.' : 'Не хватает наличных для взноса.');
      return;
    }

    // Flush latest pending balance to server first so contribution validates against current cash
    if (hasPendingSync()) {
      await flushPendingSync({ keepalive: false });
    }
    const remote = await contributeClanRemote(amt);
    if (!remote.ok) {
      playSfx('error');
      if (remote.error === 'insufficient_balance') {
        notify(cur.lang === 'en' ? 'Not enough cash on server balance.' : 'Недостаточно средств для взноса.');
      } else {
        notify(
          cur.lang === 'en'
            ? 'Could not process clan contribution. Try again.'
            : 'Не удалось внести средства в казну. Попробуй снова.'
        );
      }
      return;
    }

    playSfx('pay');
    updateAndSave((prev) => ({
      ...prev,
      balance: typeof remote.balance === 'number' ? remote.balance : Math.max(0, Math.round((prev.balance - amt) * 100) / 100),
      clanXp: typeof remote.clanXp === 'number' ? remote.clanXp : prev.clanXp + (remote.gainedXp || 0),
      clanTreasury: typeof remote.clanTreasury === 'number' ? remote.clanTreasury : prev.clanTreasury + amt,
      clanContribTotal:
        typeof remote.clanContribTotal === 'number' ? remote.clanContribTotal : prev.clanContribTotal + amt,
      seasonBonusPoints:
        typeof remote.seasonBonusPoints === 'number'
          ? remote.seasonBonusPoints
          : prev.seasonBonusPoints + (remote.gainedSeasonPts || 0),
      stress:
        typeof remote.stress === 'number'
          ? Math.min(getMaxStress(prev), Math.max(0, Math.round(remote.stress)))
          : Math.min(getMaxStress(prev), prev.stress + 2),
      ...(typeof remote.adminRevision === 'number' && Number.isFinite(remote.adminRevision)
        ? { adminRevision: Math.max(Math.floor(Number(prev.adminRevision) || 0), Math.floor(remote.adminRevision)) }
        : {}),
      ...(typeof remote.saveSeq === 'number' && Number.isFinite(remote.saveSeq)
        ? { saveSeq: Math.max(Math.floor(Number(prev.saveSeq) || 0), Math.floor(remote.saveSeq)) }
        : {}),
    }));
    notify(
      cur.lang === 'en'
        ? `Treasury +$${amt} | Clan XP +${remote.gainedXp || 0}`
        : `Казна +$${amt} | Опыт клана +${remote.gainedXp || 0}`
    );
    if (cur.customSyndicate?.tag) {
      void syncClanRoster(cur.customSyndicate.tag);
    }
    void fetchClans().then((list) => list && setLiveClans(list));
  };

  const handleClaimClanContract = async (contractId: ClanWeeklyContractId): Promise<boolean> => {
    const cur = stateRef.current;
    if (!hasClan(cur) || !hasSession()) return false;
    if (hasPendingSync()) {
      await flushPendingSync({ keepalive: false });
    }
    const remote = await claimClanContractRemote(contractId);
    if (!remote.ok) {
      playSfx('error');
      const errMsg =
        remote.error === 'already_claimed'
          ? cur.lang === 'en'
            ? 'Reward already claimed this week.'
            : 'Награда за этот контракт уже получена на этой неделе.'
          : remote.error === 'contract_not_completed'
            ? cur.lang === 'en'
              ? 'Contract target not reached yet.'
              : 'Цель кланового контракта ещё не выполнена.'
            : cur.lang === 'en'
              ? 'Could not claim contract reward.'
              : 'Не удалось забрать награду контракта.';
      notify(errMsg);
      return false;
    }

    if (remote.weeklyContracts) {
      setClanWeeklyContracts(remote.weeklyContracts);
    }
    const nowMs = Date.now();
    playSfx('reward');
    updateAndSave((prev) => {
      const nextVault = remote.boostVault
        ? normalizeBoostVault(remote.boostVault, nowMs)
        : prev.boostVault;
      const nextFocus =
        typeof remote.focus === 'number' && Number.isFinite(remote.focus)
          ? Math.min(getMaxFocus(prev), Math.max(0, Math.round(remote.focus)))
          : prev.focus;
      const nextStress =
        typeof remote.stress === 'number' && Number.isFinite(remote.stress)
          ? Math.min(getMaxStress(prev), Math.max(0, Math.round(remote.stress)))
          : prev.stress;
      return {
        ...prev,
        boostVault: nextVault,
        focus: nextFocus,
        stress: nextStress,
        clanXp: typeof remote.clanXp === 'number' ? remote.clanXp : prev.clanXp,
        clanTreasury: typeof remote.clanTreasury === 'number' ? remote.clanTreasury : prev.clanTreasury,
        seasonBonusPoints:
          typeof remote.seasonBonusPoints === 'number'
            ? remote.seasonBonusPoints
            : prev.seasonBonusPoints + (remote.gainedSeasonPts || 0),
        ...(typeof remote.adminRevision === 'number' && Number.isFinite(remote.adminRevision)
          ? { adminRevision: Math.max(Math.floor(Number(prev.adminRevision) || 0), Math.floor(remote.adminRevision)) }
          : {}),
        ...(typeof remote.saveSeq === 'number' && Number.isFinite(remote.saveSeq)
          ? { saveSeq: Math.max(Math.floor(Number(prev.saveSeq) || 0), Math.floor(remote.saveSeq)) }
          : {}),
      };
    });

    const parts: string[] = [];
    if ((remote.gainedEnergy || 0) > 0) parts.push(`+${remote.gainedEnergy}⚡`);
    if ((remote.gainedStress || 0) > 0) parts.push(`+${remote.gainedStress}🧠`);
    if ((remote.gainedSeasonPts || 0) > 0) parts.push(`+${remote.gainedSeasonPts} 🏆`);
    if ((remote.clanXpGain || 0) > 0) parts.push(`+${remote.clanXpGain} XP`);
    if ((remote.clanTreasuryGain || 0) > 0) parts.push(`+$${remote.clanTreasuryGain}`);
    notify(
      cur.lang === 'en'
        ? `📜 Clan Contract claimed: ${parts.join(' | ')}`
        : `📜 Контракт клана получен: ${parts.join(' | ')}`
    );
    if (cur.customSyndicate?.tag) {
      void syncClanRoster(cur.customSyndicate.tag);
    }
    void fetchClans().then((list) => list && setLiveClans(list));
    return true;
  };

  const handleBuyClanUpgrade = async (upgradeId: string): Promise<void> => {
    const cur = stateRef.current;
    if (!hasClan(cur) || !cur.customSyndicate) return;
    if (!hasSession()) {
      dispatch({ type: 'buyClanUpgrade', upgradeId });
      return;
    }
    const remote = await researchClanRemote({ action: 'buy', upgradeId });
    if (!remote.ok) {
      playSfx('error');
      const errMap: Record<string, { ru: string; en: string }> = {
        forbidden: { ru: 'Только глава и замы могут запускать исследования.', en: 'Only leader and deputies can research.' },
        insufficient_treasury: { ru: 'Недостаточно средств в казне клана.', en: 'Not enough funds in clan treasury.' },
        level_too_low: { ru: 'Уровень клана пока слишком низкий.', en: 'Clan level is too low.' },
        missing_prerequisite: { ru: 'Сначала изучите предыдущую технологию ветки.', en: 'Research the previous node in this branch first.' },
        research_cap_reached: { ru: 'Достигнут лимит технологий клана (15/15).', en: 'Clan research cap reached (15/15).' },
        already_researched: { ru: 'Эта технология уже изучена.', en: 'Already researched.' },
      };
      const m = errMap[remote.error || ''] || {
        ru: 'Не удалось изучить технологию.',
        en: 'Could not unlock clan research.',
      };
      notify(cur.lang === 'en' ? m.en : m.ru);
      return;
    }
    playSfx('upgrade');
    const resIds = Array.isArray(remote.research) ? remote.research : [];
    updateAndSave((prev) => {
      if (!prev.customSyndicate) return prev;
      return {
        ...prev,
        clanXp: typeof remote.clanXp === 'number' ? remote.clanXp : prev.clanXp,
        clanTreasury: typeof remote.clanTreasury === 'number' ? remote.clanTreasury : prev.clanTreasury,
        clanUpgrades: Object.fromEntries(resIds.map((id) => [id, true])),
        customSyndicate: {
          ...prev.customSyndicate,
          roleLabels: remote.roleLabels ?? { ...(prev.customSyndicate.roleLabels || {}), __research: resIds },
        },
      };
    });
    notify(cur.lang === 'en' ? 'Clan research unlocked!' : 'Клановая технология изучена!');
    void syncClanRoster(cur.customSyndicate.tag);
  };

  const handleResetClanResearch = async (): Promise<void> => {
    const cur = stateRef.current;
    if (!hasClan(cur) || !cur.customSyndicate) return;
    if (!hasSession()) {
      dispatch({ type: 'resetClanResearch' });
      return;
    }
    const remote = await researchClanRemote({ action: 'reset' });
    if (!remote.ok) {
      playSfx('error');
      notify(
        remote.error === 'forbidden'
          ? cur.lang === 'en'
            ? 'Only leader and deputies can reset research.'
            : 'Только глава и замы могут сбрасывать науку.'
          : cur.lang === 'en'
            ? 'Could not reset clan research.'
            : 'Не удалось сбросить исследования.'
      );
      return;
    }
    playSfx('cancel');
    updateAndSave((prev) => {
      if (!prev.customSyndicate) return prev;
      return {
        ...prev,
        clanXp: typeof remote.clanXp === 'number' ? remote.clanXp : prev.clanXp,
        clanTreasury: typeof remote.clanTreasury === 'number' ? remote.clanTreasury : prev.clanTreasury,
        clanUpgrades: {},
        customSyndicate: {
          ...prev.customSyndicate,
          roleLabels: remote.roleLabels ?? prev.customSyndicate.roleLabels,
        },
      };
    });
    notify(
      cur.lang === 'en'
        ? `Research reset! Treasury refunded +$${remote.refund || 0}.`
        : `Наука сброшена! В казну возвращено +$${remote.refund || 0}.`
    );
    void syncClanRoster(cur.customSyndicate.tag);
  };

  const handleCreateCustomSyndicate = async (
    tagRaw: string,
    nameRaw: string,
    icon: string,
    mottoRaw?: string
  ): Promise<boolean> => {
    if (creatingClan) return false;
    const now = Date.now();
    const cur = stateRef.current;
    const cleanTag = tagRaw.trim().toUpperCase().slice(0, 4);
    const cleanName = nameRaw.trim().slice(0, 20);
    const cleanMotto = (mottoRaw || '').trim().slice(0, 120);

    if (
      hasClan(cur) ||
      (cur.clanCooldownUntilMs || 0) > now ||
      cleanTag.length < 2 ||
      cleanName.length < 2 ||
      cur.balance < 50
    ) {
      dispatch({
        type: 'createCustomSyndicate',
        tag: cleanTag,
        name: cleanName,
        icon,
        motto: cleanMotto,
        nowMs: now,
      });
      return false;
    }

    let finalTag = cleanTag;
    let finalName = cleanName;
    let finalIcon = icon || CLAN_ICONS[0];
    let finalMotto = cleanMotto;

    if (hasSession()) {
      setCreatingClan(true);
      const remote = await createClanRemote({
        tag: cleanTag,
        name: cleanName,
        icon: finalIcon,
        ...(cleanMotto ? { motto: cleanMotto } : {}),
      });
      setCreatingClan(false);
      if (!remote.ok || !remote.clan) {
        playSfx('error');
        if (remote.error === 'tag_taken') {
          notify(
            cur.lang === 'en'
              ? `Tag [${cleanTag}] is already taken`
              : `Тег [${cleanTag}] уже занят другим кланом`
          );
        } else {
          notify(
            cur.lang === 'en'
              ? 'Could not create clan. Try again.'
              : 'Не удалось создать клан. Попробуй снова.'
          );
        }
        return false;
      }
      finalTag = remote.clan.tag;
      finalName = remote.clan.name;
      finalIcon = remote.clan.icon;
      finalMotto = remote.clan.motto || cleanMotto;
    }

    const res = dispatch({
      type: 'createCustomSyndicate',
      tag: finalTag,
      name: finalName,
      icon: finalIcon,
      motto: finalMotto,
      nowMs: Date.now(),
    });
    if (res.ok) {
      setClanInvites([]);
      if (hasPendingSync()) void flushPendingSync({ keepalive: false });
      if (hasSession()) {
        void fetchClans().then((list) => list && setLiveClans(list));
        void syncClanRoster(finalTag);
      }
    }
    return res.ok;
  };

  const handleUpdateClanMotto = async (mottoRaw: string): Promise<boolean> => {
    const cur = stateRef.current;
    if (!hasClan(cur) || !cur.customSyndicate) return false;
    const cleanMotto = mottoRaw.trim().slice(0, 120);
    if (hasSession()) {
      const res = await updateClanRemote({ motto: cleanMotto });
      if (!res.ok) {
        playSfx('error');
        notify(
          cur.lang === 'en'
            ? 'Only the leader and deputies can edit the clan description.'
            : 'Только глава и замы могут менять описание клана.'
        );
        return false;
      }
    }
    playSfx('click');
    updateAndSave((prev) =>
      prev.customSyndicate
        ? { ...prev, customSyndicate: { ...prev.customSyndicate, motto: cleanMotto } }
        : prev
    );
    notify(cur.lang === 'en' ? 'Clan description updated!' : 'Описание клана обновлено!');
    if (hasSession()) {
      void fetchClans().then((list) => list && setLiveClans(list));
    }
    return true;
  };

  const handleUpdateClanAnnouncement = async (announcementRaw: string): Promise<boolean> => {
    const cur = stateRef.current;
    if (!hasClan(cur) || !cur.customSyndicate) return false;
    const cleanAnn = announcementRaw.trim().slice(0, 180);
    let nextLabels: ClanRoleLabels = { ...(cur.customSyndicate.roleLabels || {}) };
    if (cleanAnn) {
      nextLabels.__announcement = cleanAnn;
      nextLabels.__announcementBy = playerName;
      nextLabels.__announcementAt = new Date().toISOString();
    } else {
      delete nextLabels.__announcement;
      delete nextLabels.__announcementBy;
      delete nextLabels.__announcementAt;
    }
    if (hasSession()) {
      const res = await updateClanRemote({ announcement: cleanAnn });
      if (!res.ok) {
        playSfx('error');
        notify(
          cur.lang === 'en'
            ? 'Only the leader and deputies can post announcements.'
            : 'Только глава и замы могут публиковать объявления клана.'
        );
        return false;
      }
      if (res.roleLabels) nextLabels = res.roleLabels;
    }
    playSfx('chat');
    updateAndSave((prev) =>
      prev.customSyndicate
        ? { ...prev, customSyndicate: { ...prev.customSyndicate, roleLabels: nextLabels } }
        : prev
    );
    notify(
      cleanAnn
        ? cur.lang === 'en'
          ? 'Clan announcement published!'
          : 'Объявление для клана опубликовано!'
        : cur.lang === 'en'
          ? 'Clan announcement removed.'
          : 'Объявление клана удалено.'
    );
    return true;
  };

  const handleKickClanMember = async (targetUserId: string, nick: string): Promise<boolean> => {
    const cur = stateRef.current;
    if (!hasClan(cur) || !cur.customSyndicate || !hasSession()) return false;
    const res = await kickClanMemberRemote(targetUserId);
    if (!res.ok) {
      playSfx('error');
      notify(
        cur.lang === 'en'
          ? 'Could not kick this member.'
          : 'Не удалось исключить участника.'
      );
      return false;
    }
    playSfx('cancel');
    notify(
      cur.lang === 'en'
        ? `${nick} was removed from the clan.`
        : `${nick} исключён из клана.`
    );
    await syncClanRoster(cur.customSyndicate.tag);
    void fetchClans().then((list) => list && setLiveClans(list));
    return true;
  };

  const handleSetClanMemberRole = async (
    targetUserId: string,
    role: ClanRoleId
  ): Promise<boolean> => {
    const cur = stateRef.current;
    if (!hasClan(cur) || !cur.customSyndicate || !hasSession()) return false;
    const res = await setClanMemberRoleRemote(targetUserId, role);
    if (!res.ok) {
      playSfx('error');
      if (res.error === 'deputy_limit_reached') {
        notify(
          cur.lang === 'en'
            ? 'Deputy quota reached (max 2)!'
            : 'Лимит заместителей исчерпан (максимум 2)!'
        );
      } else if (res.error === 'officer_limit_reached') {
        notify(
          cur.lang === 'en'
            ? 'Officer quota reached (max 5)!'
            : 'Лимит вербовщиков/офицеров исчерпан (максимум 5)!'
        );
      } else {
        notify(
          cur.lang === 'en'
            ? 'Could not change member role.'
            : 'Не удалось изменить роль участника.'
        );
      }
      return false;
    }
    playSfx('equip');
    notify(cur.lang === 'en' ? 'Member role updated!' : 'Роль участника обновлена!');
    await syncClanRoster(cur.customSyndicate.tag);
    return true;
  };

  const handleTransferClanLeader = async (
    targetUserId: string,
    targetNick: string
  ): Promise<boolean> => {
    const cur = stateRef.current;
    if (!hasClan(cur) || !cur.customSyndicate || !hasSession()) return false;
    const res = await transferClanLeaderRemote(targetUserId);
    if (!res.ok) {
      playSfx('error');
      notify(
        cur.lang === 'en'
          ? 'Failed to transfer leadership.'
          : 'Не удалось передать лидерство клана.'
      );
      return false;
    }
    playSfx('friend_add');
    notify(
      cur.lang === 'en'
        ? `Leadership transferred to ${targetNick}!`
        : `Лидерство клана передано игроку ${targetNick}!`
    );
    updateAndSave((prev) => {
      if (!prev.customSyndicate) return prev;
      return {
        ...prev,
        customSyndicate: {
          ...prev.customSyndicate,
          founderUserId: targetUserId,
          founderName: targetNick,
          isFounder: false,
          role: 'deputy',
        },
      };
    });
    await syncClanRoster(cur.customSyndicate.tag);
    void fetchClans().then((list) => list && setLiveClans(list));
    return true;
  };

  const handleUpdateClanRoleNames = async (labels: ClanRoleLabels): Promise<boolean> => {
    const cur = stateRef.current;
    if (!hasClan(cur) || !cur.customSyndicate) return false;
    let nextLabels: ClanRoleLabels = labels;
    if (hasSession()) {
      const res = await updateClanRoleNamesRemote(labels);
      if (!res.ok) {
        playSfx('error');
        notify(
          cur.lang === 'en'
            ? 'Only the clan leader can rename roles.'
            : 'Только глава клана может переименовывать роли.'
        );
        return false;
      }
      if (res.roleLabels) nextLabels = res.roleLabels;
    }
    playSfx('click');
    updateAndSave((prev) =>
      prev.customSyndicate
        ? { ...prev, customSyndicate: { ...prev.customSyndicate, roleLabels: nextLabels } }
        : prev
    );
    notify(cur.lang === 'en' ? 'Clan role titles updated!' : 'Названия ролей клана обновлены!');
    if (hasSession() && cur.customSyndicate.tag) {
      await syncClanRoster(cur.customSyndicate.tag);
    }
    return true;
  };

  const handleInviteToClan = async (target: { id: string; nick: string }): Promise<boolean> => {
    const cur = stateRef.current;
    if (!hasClan(cur) || !hasSession()) return false;
    const res = await inviteToClanRemote(target.id);
    if (!res.ok) {
      playSfx('error');
      const errMap: Record<string, { ru: string; en: string }> = {
        target_in_clan: {
          ru: `${target.nick} уже состоит в клане.`,
          en: `${target.nick} is already in a clan.`,
        },
        already_invited: {
          ru: `Приглашение для ${target.nick} уже отправлено.`,
          en: `${target.nick} already has a pending invite.`,
        },
        clan_full: {
          ru: 'В клане нет свободных мест! Прокачайте уровень клана.',
          en: 'Clan is full! Level up the clan to increase capacity.',
        },
        forbidden: {
          ru: 'У твоей роли нет прав приглашать в клан.',
          en: 'Your role cannot send clan invitations.',
        },
      };
      const msg = errMap[res.error || ''] || {
        ru: 'Не удалось отправить приглашение в клан.',
        en: 'Could not send clan invitation.',
      };
      notify(cur.lang === 'en' ? msg.en : msg.ru);
      return false;
    }
    playSfx('friend_add');
    notify(
      cur.lang === 'en'
        ? `Clan invite sent to ${target.nick}!`
        : `Приглашение в клан отправлено игроку ${target.nick}!`
    );
    return true;
  };

  const handleRespondClanInvite = async (inviteId: string, accept: boolean): Promise<void> => {
    const cur = stateRef.current;
    if (!hasSession()) return;
    if (accept && (cur.clanCooldownUntilMs || 0) > Date.now()) {
      playSfx('error');
      notify(
        cur.lang === 'en'
          ? 'Wait for the 24h clan cooldown before accepting.'
          : 'Дождись окончания 24ч ожидания перед вступлением.'
      );
      return;
    }
    const res = await respondClanInviteRemote(inviteId, accept);
    if (!res.ok) {
      playSfx('error');
      if (res.error === 'clan_full') {
        notify(
          cur.lang === 'en'
            ? 'This clan is already full.'
            : 'В этом клане закончились свободные места.'
        );
      } else {
        notify(
          cur.lang === 'en'
            ? 'Invitation is no longer available.'
            : 'Приглашение больше не актуально.'
        );
      }
      const refreshed = await fetchClanInvites();
      if (refreshed) setClanInvites(refreshed);
      return;
    }
    setClanInvites((prev) => prev.filter((i) => i.id !== inviteId));
    if (accept && res.clan) {
      const nextClan: CustomSyndicate = {
        tag: res.clan.tag,
        name: res.clan.name,
        icon: res.clan.icon,
        ...(res.clan.motto ? { motto: res.clan.motto } : {}),
        ...(res.clan.founderUserId ? { founderUserId: res.clan.founderUserId } : {}),
        ...(res.clan.founderName ? { founderName: res.clan.founderName } : {}),
        ...(res.clan.roleLabels ? { roleLabels: res.clan.roleLabels } : {}),
        role: 'member',
        isFounder: false,
      };
      const joinRes = dispatch({
        type: 'joinSyndicate',
        syndicateId: 'syn_custom',
        clan: nextClan,
        nowMs: Date.now(),
      });
      if (joinRes.ok) {
        const remoteXp = typeof res.clan.clanXp === 'number' ? res.clan.clanXp : undefined;
        const remoteTreasury = typeof res.clan.clanTreasury === 'number' ? res.clan.clanTreasury : undefined;
        const remoteResIds = Array.isArray(res.clan.roleLabels?.__research)
          ? res.clan.roleLabels.__research
          : undefined;
        if (remoteXp !== undefined || remoteTreasury !== undefined || remoteResIds !== undefined) {
          updateAndSave((prev) => ({
            ...prev,
            ...(remoteXp !== undefined ? { clanXp: remoteXp } : {}),
            ...(remoteTreasury !== undefined ? { clanTreasury: remoteTreasury } : {}),
            ...(remoteResIds !== undefined
              ? { clanUpgrades: Object.fromEntries(remoteResIds.map((id) => [id, true])) }
              : {}),
          }));
        }
        setClanInvites([]);
        if (hasPendingSync()) void flushPendingSync({ keepalive: false });
        void fetchClans().then((list) => list && setLiveClans(list));
        void syncClanRoster(nextClan.tag);
      }
    } else {
      playSfx('cancel');
      notify(cur.lang === 'en' ? 'Invitation declined.' : 'Приглашение отклонено.');
    }
  };

  const handleSendGlobalClanRecruitment = (customTextRaw: string): boolean => {
    const cur = stateRef.current;
    if (!hasClan(cur) || !cur.customSyndicate) return false;
    const tag = cur.customSyndicate.tag;
    const name = cur.customSyndicate.name;
    const cleanBody =
      customTextRaw.replace(/\s+/g, ' ').trim().slice(0, 115) ||
      (cur.lang === 'en'
        ? `Join clan [${tag}] ${name}! Active research & daily tournaments!`
        : `Набираем активных игроков в клан [${tag}] ${name}! Качаем науку и берём топ турнира!`);
    const formatted = `📣 [${tag}] ${cleanBody}`;
    handleSendChat(formatted, 'global');
    notify(
      cur.lang === 'en'
        ? `📣 Clan recruitment posted to Global Chat!`
        : `📣 Приглашение в клан [${tag}] отправлено в общий чат!`
    );
    return true;
  };

  const handleJoinClanTagFromChat = async (rawTag: string) => {
    const cleanTag = rawTag.trim().toUpperCase().slice(0, 4);
    if (!cleanTag) return;
    const cur = stateRef.current;
    updateAndSave((s) => ({ ...s, activeTab: 'clans', clanSubtab: 'browse' }));
    if (hasClan(cur)) {
      notify(
        cur.lang === 'en'
          ? 'You are already in a clan.'
          : 'Ты уже состоишь в клане.'
      );
      return;
    }
    const existing = (liveClans || []).find((c) => c.tag.toUpperCase() === cleanTag);
    await handleJoinSyndicate({
      tag: cleanTag,
      name: existing?.name || cleanTag,
      icon: existing?.icon || '🚀',
      motto: existing?.motto,
      founderUserId: existing?.founderUserId,
      founderName: existing?.founderName,
      isFounder: false,
    });
  };

  const handleOpenClanChat = () => {
    playSfx('nav');
    setChatChannel('clan');
    setChatOpen(true);
    updateAndSave((s) => ({ ...s, unreadClanChat: false }));
  };

  return {
    handleJoinSyndicate,
    handleLeaveSyndicate,
    handleDisbandClan,
    handleContributeClan,
    handleClaimClanContract,
    handleBuyClanUpgrade,
    handleResetClanResearch,
    handleCreateCustomSyndicate,
    handleUpdateClanMotto,
    handleUpdateClanAnnouncement,
    handleKickClanMember,
    handleSetClanMemberRole,
    handleTransferClanLeader,
    handleUpdateClanRoleNames,
    handleInviteToClan,
    handleRespondClanInvite,
    handleSendGlobalClanRecruitment,
    handleJoinClanTagFromChat,
    handleOpenClanChat,
  };
}
