import React, { useState } from 'react';
import { ChevronRight, Crown, EyeOff, UserMinus, Users } from 'lucide-react';
import { getNameStyleClass } from '../../core/nameStyles';
import { CLAN_ROLES } from '../../data/gameData';
import type { ClanRoleId, ClanRoleLabels, GameState } from '../../types/game';
import type { RemoteClanMember } from '../../utils/api/socialApi';
import {
  formatUsd,
  getClanRoleDef,
  getClanRoleIcon,
  getClanRoleLabel,
} from '../../utils/gameEngine';
import { AvatarDisplay } from '../AvatarDisplay';

interface ClanRosterViewProps {
  state: GameState;
  inClan: boolean;
  clanRoster: RemoteClanMember[];
  maxMembers: number;
  roleLabels?: ClanRoleLabels;
  myRoleId: ClanRoleId;
  deputyCount: number;
  deputyLimit: number;
  officerCount: number;
  officerLimit: number;
  transferring: boolean;
  onInspectPlayer?: (player: {
    id: string;
    nick: string;
    avatar: string;
    isPlayer: boolean;
    isOnline?: boolean;
    tag?: string;
  }) => void;
  onSetClanMemberRole?: (memberUserId: string, roleId: ClanRoleId) => Promise<boolean> | boolean;
  onKickClanMember?: (memberUserId: string, memberNick: string) => Promise<boolean> | boolean;
  onTransferClanLeader?: (memberUserId: string, memberNick: string) => Promise<boolean> | boolean;
  onOpenTransferConfirm: (target: { id: string; nick: string }) => void;
}

export const ClanRosterView: React.FC<ClanRosterViewProps> = ({
  state,
  inClan,
  clanRoster,
  maxMembers,
  roleLabels,
  myRoleId,
  deputyCount,
  deputyLimit,
  officerCount,
  officerLimit,
  transferring,
  onInspectPlayer,
  onSetClanMemberRole,
  onKickClanMember,
  onTransferClanLeader,
  onOpenTransferConfirm,
}) => {
  const isEn = state.lang === 'en';
  const myRoleDef = getClanRoleDef(myRoleId);
  const [busyMemberId, setBusyMemberId] = useState<string | null>(null);
  const [kickConfirmId, setKickConfirmId] = useState<string | null>(null);

  if (!inClan) {
    return (
      <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-6 text-center space-y-2">
        <div className="text-sm font-bold text-white">
          {isEn ? 'No clan roster' : 'Нет состава клана'}
        </div>
        <p className="text-xs text-slate-400">
          {isEn
            ? 'Join a player clan or found your own to see teammates and their tournament contributions.'
            : 'Вступи в клан или создай свой, чтобы видеть соклановцев и их вклад в турниры.'}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3.5 pt-0.5">
      {/* Single-Surface 4-Metric Quota Bar */}
      <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-800/70 text-center text-xs font-mono-num overflow-hidden">
        <div className="px-2 py-2.5">
          <div className="text-slate-400 text-[11px]">
            {getClanRoleLabel('leader', roleLabels, state.lang)}
          </div>
          <div className="font-bold text-amber-300 mt-0.5">1/1</div>
        </div>
        <div className="px-2 py-2.5">
          <div className="text-slate-400 text-[11px]">
            {getClanRoleLabel('deputy', roleLabels, state.lang)}
          </div>
          <div className={`font-bold mt-0.5 ${deputyCount >= deputyLimit ? 'text-amber-300' : 'text-slate-200'}`}>
            {deputyCount}/{deputyLimit}
          </div>
        </div>
        <div className="px-2 py-2.5">
          <div className="text-slate-400 text-[11px]">
            {getClanRoleLabel('officer', roleLabels, state.lang)}
          </div>
          <div className={`font-bold mt-0.5 ${officerCount >= officerLimit ? 'text-amber-300' : 'text-slate-200'}`}>
            {officerCount}/{officerLimit}
          </div>
        </div>
        <div className="px-2 py-2.5">
          <div className="text-slate-400 text-[11px]">{isEn ? 'Members' : 'Состав'}</div>
          <div className="font-bold text-emerald-400 mt-0.5">
            {clanRoster.length}/{maxMembers}
          </div>
        </div>
      </div>

      {/* Clean Hairline Member Rows with Emerald Header */}
      <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 divide-y divide-slate-800/70 overflow-hidden">
        <div className="px-3.5 py-2.5 bg-emerald-500/[0.06] border-b border-emerald-400/20 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-6 h-6 rounded-lg bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 flex items-center justify-center shrink-0">
              <Users className="w-3.5 h-3.5" />
            </span>
            <span className="text-[13px] font-bold text-emerald-200 tracking-tight truncate">
              {isEn ? 'Clan Members' : 'Участники клана'}
            </span>
          </div>
          <span className="text-[11px] font-mono-num font-semibold text-emerald-300/80 shrink-0">
            {clanRoster.length}/{maxMembers}
          </span>
        </div>
        {clanRoster.map((m) => {
          const canInspect = Boolean(onInspectPlayer && (m.isPlayer || /^\d+$/.test(m.id)));
          const targetRoleId: ClanRoleId = m.roleId || (m.isFounder ? 'leader' : 'member');
          const targetRoleDef = getClanRoleDef(targetRoleId);
          const targetRoleIcon = getClanRoleIcon(targetRoleId, roleLabels);
          const targetRoleLabel = getClanRoleLabel(targetRoleId, roleLabels, state.lang);
          const canManageTarget =
            !m.isPlayer &&
            !m.isFounder &&
            /^\d+$/.test(m.id) &&
            myRoleDef.rank > targetRoleDef.rank;
          const assignableRoles = CLAN_ROLES.filter(
            (r) => r.id !== 'leader' && r.rank < myRoleDef.rank
          );
          const showRolePicker =
            canManageTarget &&
            myRoleDef.canAssignRolesBelow &&
            Boolean(onSetClanMemberRole) &&
            assignableRoles.length > 0;
          const showKickBtn =
            canManageTarget && myRoleDef.canKickBelow && Boolean(onKickClanMember);
          const showTransferBtn =
            myRoleId === 'leader' &&
            !m.isPlayer &&
            /^\d+$/.test(m.id) &&
            Boolean(onTransferClanLeader);
          const isBusy = busyMemberId === m.id;
          const confirmingKick = kickConfirmId === m.id;

          return (
            <div key={m.id} className={m.isPlayer ? 'bg-emerald-500/[0.06]' : ''}>
              <button
                type="button"
                disabled={!canInspect}
                onClick={() =>
                  onInspectPlayer?.({
                    id: m.id,
                    nick: m.nick,
                    avatar: m.avatar,
                    isPlayer: m.isPlayer,
                    ...(state.customSyndicate?.tag ? { tag: state.customSyndicate.tag } : {}),
                    ...(typeof m.isOnline === 'boolean' ? { isOnline: m.isOnline } : {}),
                  })
                }
                className="w-full min-h-[60px] text-left flex items-center justify-between gap-2.5 px-3.5 py-3 transition hover:bg-white/[0.02] disabled:cursor-default"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="relative w-8 h-8 shrink-0">
                    <span className="w-8 h-8 rounded-xl bg-slate-900 border border-slate-700/80 overflow-hidden flex items-center justify-center">
                      <AvatarDisplay
                        avatar={m.isPlayer && state.profileHidden ? '🕵️' : m.avatar}
                        emojiClassName="text-base"
                      />
                    </span>
                    {m.isOnline && !(m.isPlayer && state.profileHidden) && (
                      <span
                        title={isEn ? 'Online' : 'Онлайн'}
                        className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-400 ring-2 ring-[#0c101b]"
                      />
                    )}
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-xs">
                      <span
                        className={`font-bold truncate ${getNameStyleClass(
                          m.isPlayer && state.profileHidden
                            ? undefined
                            : m.isPlayer
                              ? state.equippedNameStyleId
                              : m.nameStyleId
                        )}`}
                      >
                        {m.isPlayer && state.profileHidden
                          ? isEn
                            ? 'Hidden Trader'
                            : 'Скрытый трейдер'
                          : m.nick}
                      </span>
                      {m.isPlayer && state.profileHidden && (
                        <EyeOff className="w-3 h-3 text-slate-400 shrink-0" />
                      )}
                      <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
                      <span className="text-[11px] text-sky-300 font-medium shrink-0">
                        {targetRoleIcon} {targetRoleLabel}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-400 font-mono-num">
                      {isEn ? 'Contrib:' : 'Взнос:'} {formatUsd(m.contrib, 0)}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <div className="text-right font-mono-num leading-tight">
                    <div
                      className={`text-xs font-bold ${
                        m.dailyPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {m.dailyPnl >= 0 ? '+' : ''}
                      {formatUsd(m.dailyPnl, 0)}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {isEn ? 'PnL 24h' : 'PnL 24ч'}
                    </div>
                  </div>
                  {canInspect && <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />}
                </div>
              </button>

              {(showRolePicker || showKickBtn || showTransferBtn) && (
                <div className="px-3.5 py-2.5 bg-[#080c15] border-t border-slate-800/50 flex flex-wrap items-center justify-between gap-2">
                  {showRolePicker ? (
                    <select
                      disabled={isBusy}
                      value={targetRoleId}
                      aria-label={isEn ? 'Member role' : 'Роль участника'}
                      onChange={async (e) => {
                        const nextRole = e.target.value as ClanRoleId;
                        if (!onSetClanMemberRole || nextRole === targetRoleId) return;
                        setBusyMemberId(m.id);
                        await onSetClanMemberRole(m.id, nextRole);
                        setBusyMemberId(null);
                      }}
                      className="min-h-[40px] max-w-[190px] sm:max-w-[220px] truncate rounded-lg bg-slate-900 border border-slate-700/90 px-2.5 text-xs font-semibold text-white focus:outline-none focus:border-sky-400 disabled:opacity-50"
                    >
                      {assignableRoles.map((r) => {
                        const isDeputyFull =
                          r.id === 'deputy' &&
                          targetRoleId !== 'deputy' &&
                          deputyCount >= deputyLimit;
                        const isOfficerFull =
                          r.id === 'officer' &&
                          targetRoleId !== 'officer' &&
                          officerCount >= officerLimit;
                        const isBlocked = isDeputyFull || isOfficerFull;
                        const quotaSuffix =
                          r.id === 'deputy'
                            ? ` (${deputyCount}/${deputyLimit})`
                            : r.id === 'officer'
                              ? ` (${officerCount}/${officerLimit})`
                              : '';
                        return (
                          <option key={r.id} value={r.id} disabled={isBlocked}>
                            {getClanRoleIcon(r.id, roleLabels)}{' '}
                            {getClanRoleLabel(r.id, roleLabels, state.lang)}
                            {quotaSuffix}
                          </option>
                        );
                      })}
                    </select>
                  ) : (
                    <span />
                  )}

                  <div className="flex items-center gap-2 ml-auto shrink-0">
                    {showTransferBtn && !confirmingKick && (
                      <button
                        type="button"
                        disabled={isBusy || transferring}
                        onClick={() => onOpenTransferConfirm({ id: m.id, nick: m.nick })}
                        className="min-h-[40px] px-3 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 text-amber-200 text-xs font-bold flex items-center gap-1.5 transition disabled:opacity-50 whitespace-nowrap"
                      >
                        <Crown className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                        <span>{isEn ? 'Leader' : 'Лидерство'}</span>
                      </button>
                    )}

                    {showKickBtn && (
                      confirmingKick ? (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={async () => {
                              if (!onKickClanMember) return;
                              setBusyMemberId(m.id);
                              await onKickClanMember(m.id, m.nick);
                              setBusyMemberId(null);
                              setKickConfirmId(null);
                            }}
                            className="min-h-[40px] px-3.5 rounded-lg bg-rose-600/35 hover:bg-rose-600/50 border border-rose-400/60 text-rose-100 text-xs font-bold disabled:opacity-50"
                          >
                            {isEn ? 'Kick!' : 'Кик!'}
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setKickConfirmId(null)}
                            aria-label={isEn ? 'Cancel kick' : 'Отменить кик'}
                            className="min-h-[40px] min-w-[40px] px-3 rounded-lg bg-slate-900 border border-slate-700 text-slate-300 text-xs font-bold"
                          >
                            ✕
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setKickConfirmId(m.id)}
                          className="min-h-[40px] px-3 rounded-lg bg-rose-950/45 hover:bg-rose-950/70 border border-rose-500/40 text-rose-200 text-xs font-bold flex items-center gap-1.5 transition disabled:opacity-50 whitespace-nowrap"
                        >
                          <UserMinus className="w-3.5 h-3.5 shrink-0" />
                          <span>{isEn ? 'Kick' : 'Кик'}</span>
                        </button>
                      )
                    )}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
