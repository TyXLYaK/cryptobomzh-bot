import React, { useState } from 'react';
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Gift,
  Lock,
  Share2,
  Users,
} from 'lucide-react';
import type { Coin, GameState } from '../types/game';
import { EnergyIcon } from './HudIcons';
import {
  canBindReferralCode,
  getDailyReferralClaimsUsed,
  getQualifiedInviteeCount,
  getReferralQualification,
  REFERRAL_CONFIG,
  REFERRAL_MILESTONES,
} from '../core/referral';
import { formatDurationHhMmSs, formatUsd, getNetWorth } from '../utils/gameEngine';
import { useClockMs } from '../utils/clockStore';
import { AvatarDisplay } from './AvatarDisplay';

interface ReferralPanelProps {
  state: GameState;
  coins: Coin[];
  nowMs?: number;
  onBindReferralCode: (code: string) => void;
  onClaimInviteeBonus: () => void;
  onClaimInviterReward: (inviteeId: string) => void;
  onClaimReferralMilestone: (milestoneId: string) => void;
  onCopyReferralLink: () => void;
  onShareReferralLink: () => void;
  onInspectPlayer?: (player: {
    id: string;
    nick: string;
    avatar: string;
    isPlayer: boolean;
    isOnline?: boolean;
    tag?: string;
  }) => void;
}

const ReferralPanelInner: React.FC<ReferralPanelProps> = ({
  state,
  coins,
  nowMs: propNowMs,
  onBindReferralCode,
  onClaimInviteeBonus,
  onClaimInviterReward,
  onClaimReferralMilestone,
  onCopyReferralLink,
  onShareReferralLink,
  onInspectPlayer,
}) => {
  const [refCodeInput, setRefCodeInput] = useState('');
  const clockNowMs = useClockMs(5_000, propNowMs === undefined);
  const nowMs = propNowMs ?? clockNowMs;
  const isEn = state.lang === 'en';

  const playerNetWorth = getNetWorth(state, coins);
  const refState = state.referral;
  const bindCheck = canBindReferralCode(state);
  const qualification = getReferralQualification(state, playerNetWorth);
  const qualifiedCount = getQualifiedInviteeCount(refState);
  const dailyClaimsUsed = getDailyReferralClaimsUsed(refState, nowMs);
  const claimCooldownLeftMs = Math.max(
    0,
    REFERRAL_CONFIG.claimCooldownMs - (nowMs - (refState.lastClaimAtMs || 0))
  );
  const canClaimInviterNow =
    claimCooldownLeftMs === 0 &&
    dailyClaimsUsed < REFERRAL_CONFIG.maxClaimsPerUtcDay;

  return (
    <div className="screen-enter space-y-3">
      {/* Invite & Personal Code Card */}
      <div
        data-tour="referral-code"
        className="rounded-2xl bg-[#0c101b] border border-indigo-500/35 p-3.5 sm:p-4 space-y-3"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-white flex items-center gap-1.5 min-w-0">
            <Gift className="w-4 h-4 text-indigo-300 shrink-0" />
            <span className="truncate">{isEn ? 'Referrals' : 'Рефералы'}</span>
          </h2>
          <span className="text-[11px] font-mono-num font-bold text-emerald-300 shrink-0 whitespace-nowrap">
            +${REFERRAL_CONFIG.inviterPerFriendCash} | +{REFERRAL_CONFIG.inviterPerFriendSeasonPts} pts
          </span>
        </div>

        <div className="rounded-xl bg-[#070a12] border border-slate-800/90 p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-slate-400 font-medium whitespace-nowrap">
              {isEn ? 'Your invite code' : 'Твой код'}
            </span>
            <span className="text-base font-extrabold font-mono-num text-emerald-300 tracking-wider whitespace-nowrap select-all">
              {refState.myCode}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onCopyReferralLink}
              className="min-h-[40px] px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 text-xs font-bold flex items-center justify-center gap-1.5 transition active:scale-[0.98] whitespace-nowrap"
            >
              <Copy className="w-3.5 h-3.5 shrink-0" />
              <span>{isEn ? 'Copy link' : 'Ссылка'}</span>
            </button>
            <button
              type="button"
              onClick={onShareReferralLink}
              className="min-h-[40px] px-3 rounded-xl bg-indigo-600/30 hover:bg-indigo-600/45 border border-indigo-400/50 text-indigo-100 text-xs font-bold flex items-center justify-center gap-1.5 transition active:scale-[0.98] whitespace-nowrap"
            >
              <Share2 className="w-3.5 h-3.5 shrink-0" />
              <span>{isEn ? 'Invite' : 'Позвать'}</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2 font-mono-num">
          <div className="rounded-xl bg-[#070a12] border border-slate-800/80 px-2 py-2 text-center min-w-0">
            <div className="text-[10px] text-slate-400 leading-tight">
              {isEn ? 'Active' : 'Активных'}
            </div>
            <div className="text-sm font-extrabold text-emerald-400 mt-0.5 tabular-nums">
              {qualifiedCount}
            </div>
          </div>
          <div className="rounded-xl bg-[#070a12] border border-slate-800/80 px-2 py-2 text-center min-w-0">
            <div className="text-[10px] text-slate-400 leading-tight">
              {isEn ? 'Today' : 'Сегодня'}
            </div>
            <div className="text-sm font-extrabold text-sky-300 mt-0.5 tabular-nums">
              {dailyClaimsUsed}/{REFERRAL_CONFIG.maxClaimsPerUtcDay}
            </div>
          </div>
          <div className="rounded-xl bg-[#070a12] border border-slate-800/80 px-2 py-2 text-center min-w-0">
            <div className="text-[10px] text-slate-400 leading-tight">
              {isEn ? 'Paid total' : 'Выплачено'}
            </div>
            <div className="text-sm font-extrabold text-amber-300 mt-0.5 tabular-nums">
              {refState.totalClaimedInvitees}
            </div>
          </div>
        </div>
        <div className="text-[11px] text-slate-300 flex items-center justify-between gap-2 pt-0.5 font-mono-num">
          <span className="font-bold text-emerald-300 inline-flex items-center gap-1">
            <span>🎁 +${REFERRAL_CONFIG.inviteeRewardCash} | +{REFERRAL_CONFIG.inviteeRewardFocus}</span>
            <EnergyIcon className="w-3.5 h-3.5 shrink-0" />
          </span>
          <span className="text-slate-400 shrink-0 whitespace-nowrap">
            📆 {REFERRAL_CONFIG.maxClaimsPerUtcDay}/{isEn ? 'day' : 'д'} | ∞
          </span>
        </div>
      </div>

      {/* Invitee Code Binding & Welcome Bonus Card */}
      <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3.5 sm:p-4 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="text-sm font-bold text-white min-w-0 leading-snug">
            {isEn ? 'Invited by a Friend?' : 'Пришёл по приглашению?'}
          </div>
          {refState.referredByCode && (
            <span className="text-xs font-mono-num font-bold text-indigo-300 shrink-0 whitespace-nowrap">
              {refState.referredByCode}
            </span>
          )}
        </div>

        {!refState.referredByCode ? (
          bindCheck.allowed ? (
            <div className="space-y-2">
              <div className="flex items-center gap-3 text-[11px] text-slate-400 font-mono-num">
                <span>📅 {isEn ? 'Day' : 'День'} ≤{REFERRAL_CONFIG.bindMaxDay}</span>
                <span>📊 {isEn ? 'Trades' : 'Сделки'} &lt;{REFERRAL_CONFIG.bindMaxTrades}</span>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={refCodeInput}
                  onChange={(e) => setRefCodeInput(e.target.value.toUpperCase())}
                  placeholder="CB-XXXXXX"
                  maxLength={12}
                  className="flex-1 min-w-0 h-11 rounded-xl bg-[#070a12] border border-slate-700 focus:border-indigo-400 px-3 text-sm font-mono-num font-bold text-white uppercase outline-none"
                />
                <button
                  type="button"
                  disabled={refCodeInput.trim().length < 6}
                  onClick={() => {
                    onBindReferralCode(refCodeInput);
                    setRefCodeInput('');
                  }}
                  className="h-11 px-3.5 rounded-xl bg-emerald-600/25 hover:bg-emerald-600/35 border border-emerald-400/45 text-emerald-100 text-xs font-bold shrink-0 transition disabled:opacity-45 whitespace-nowrap"
                >
                  {isEn ? 'Apply' : 'Применить'}
                </button>
              </div>
            </div>
          ) : (
            <div className="rounded-xl bg-[#070a12] border border-slate-800/80 px-3 py-2.5 flex items-center justify-between gap-2 text-xs text-slate-400 font-mono-num">
              <span className="flex items-center gap-1.5 font-semibold">
                <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                <span>{isEn ? 'Closed' : 'Закрыто'}</span>
              </span>
              <span className="text-[11px]">
                📅 &gt;{REFERRAL_CONFIG.bindMaxDay} | 📊 ≥{REFERRAL_CONFIG.bindMaxTrades}
              </span>
            </div>
          )
        ) : refState.inviteeBonusClaimed ? (
          <div className="rounded-xl bg-emerald-950/25 border border-emerald-500/35 px-3 py-2.5 flex items-center gap-2 text-xs text-emerald-200 font-semibold">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span className="leading-snug">
              {isEn
                ? `Welcome bonus claimed (+$${REFERRAL_CONFIG.inviteeRewardCash} | +${REFERRAL_CONFIG.inviteeRewardFocus} energy).`
                : `Бонус получен (+$${REFERRAL_CONFIG.inviteeRewardCash} | +${REFERRAL_CONFIG.inviteeRewardFocus} энергии).`}
            </span>
          </div>
        ) : (
          <div className="space-y-2.5">
            <div className="grid grid-cols-3 gap-1.5 text-[11px] font-mono-num">
              <div
                className={`rounded-lg px-2 py-1.5 border min-w-0 ${
                  qualification.tradesOk
                    ? 'bg-emerald-950/25 border-emerald-500/40 text-emerald-200'
                    : 'bg-[#070a12] border-slate-800/80 text-slate-400'
                }`}
              >
                <div className="text-[10px] opacity-80 leading-tight">
                  {isEn ? 'Trades' : 'Сделки'}
                </div>
                <div className="font-bold tabular-nums">
                  {qualification.tradesCurrent}/{qualification.tradesTarget}
                </div>
              </div>
              <div
                className={`rounded-lg px-2 py-1.5 border min-w-0 ${
                  qualification.dayOk
                    ? 'bg-emerald-950/25 border-emerald-500/40 text-emerald-200'
                    : 'bg-[#070a12] border-slate-800/80 text-slate-400'
                }`}
              >
                <div className="text-[10px] opacity-80 leading-tight">
                  {isEn ? 'Day' : 'День'}
                </div>
                <div className="font-bold tabular-nums">
                  {qualification.dayCurrent}/{qualification.dayTarget}
                </div>
              </div>
              <div
                className={`rounded-lg px-2 py-1.5 border min-w-0 ${
                  qualification.netWorthOk
                    ? 'bg-emerald-950/25 border-emerald-500/40 text-emerald-200'
                    : 'bg-[#070a12] border-slate-800/80 text-slate-400'
                }`}
              >
                <div className="text-[10px] opacity-80 leading-tight">
                  {isEn ? 'Capital' : 'Капитал'}
                </div>
                <div className="font-bold tabular-nums">
                  ${qualification.netWorthCurrent}/${qualification.netWorthTarget}
                </div>
              </div>
            </div>

            <button
              type="button"
              disabled={!qualification.qualified}
              onClick={onClaimInviteeBonus}
              className={`w-full min-h-[42px] px-3 py-2 rounded-xl text-xs font-extrabold transition text-center leading-snug ${
                qualification.qualified
                  ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                  : 'bg-slate-900 border border-slate-800 text-slate-400 disabled:opacity-75'
              }`}
            >
              {qualification.qualified
                ? isEn
                  ? `Claim Bonus (+$${REFERRAL_CONFIG.inviteeRewardCash} | +${REFERRAL_CONFIG.inviteeRewardFocus} energy)`
                  : `Забрать бонус (+$${REFERRAL_CONFIG.inviteeRewardCash} | +${REFERRAL_CONFIG.inviteeRewardFocus} энергии)`
                : isEn
                  ? `Activation steps: ${qualification.completedSteps}/${qualification.totalSteps}`
                  : `Условия активации: ${qualification.completedSteps}/${qualification.totalSteps}`}
            </button>
          </div>
        )}
      </div>

      {/* Referral Milestones Ladder */}
      <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3.5 sm:p-4 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="text-sm font-bold text-white min-w-0 truncate">
            {isEn ? 'Recruit Milestones' : 'Награды за друзей'}
          </div>
          <span className="text-xs font-mono-num text-emerald-300 shrink-0 whitespace-nowrap">
            {refState.claimedMilestoneIds.length}/{REFERRAL_MILESTONES.length}
          </span>
        </div>
        <div className="space-y-2">
          {REFERRAL_MILESTONES.map((ms) => {
            const claimed = refState.claimedMilestoneIds.includes(ms.id);
            const ready = !claimed && qualifiedCount >= ms.requiredQualified;
            return (
              <div
                key={ms.id}
                className={`rounded-xl px-3 py-2.5 border space-y-2 ${
                  claimed
                    ? 'bg-emerald-950/20 border-emerald-500/35'
                    : ready
                      ? 'bg-amber-500/10 border-amber-400/45'
                      : 'bg-[#070a12] border-slate-800/85'
                }`}
              >
                <div className="flex items-start justify-between gap-2.5">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                      <span className="text-xs font-bold text-white leading-snug">
                        {isEn ? ms.enTitle : ms.ruTitle}
                      </span>
                      <span className="text-[11px] font-mono-num text-slate-400 shrink-0 whitespace-nowrap">
                        ({Math.min(qualifiedCount, ms.requiredQualified)}/{ms.requiredQualified})
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-mono-num text-emerald-300 mt-1">
                      <span className="whitespace-nowrap">+${ms.rewardCash}</span>
                      <span className="whitespace-nowrap">+{ms.rewardFocus} {isEn ? 'energy' : 'энергии'}</span>
                      {ms.cosmeticId && (
                        <span className="whitespace-nowrap text-sky-300">
                          {isEn ? 'Whale Frame' : 'Рамка кита'}
                        </span>
                      )}
                    </div>
                  </div>
                  {claimed ? (
                    <span className="text-[11px] font-bold text-emerald-400 flex items-center gap-1 shrink-0 whitespace-nowrap pt-0.5">
                      <Check className="w-3.5 h-3.5 shrink-0" />
                      <span>{isEn ? 'Done' : 'Взято'}</span>
                    </span>
                  ) : !ready ? (
                    <span className="text-[11px] text-slate-500 font-mono-num shrink-0 whitespace-nowrap pt-0.5">
                      {ms.requiredQualified} {isEn ? 'act.' : 'акт.'}
                    </span>
                  ) : (
                    <span className="text-[10.5px] font-bold text-amber-300 shrink-0 whitespace-nowrap pt-0.5">
                      {isEn ? 'Ready' : 'Готово'}
                    </span>
                  )}
                </div>

                {ready && (
                  <button
                    type="button"
                    onClick={() => onClaimReferralMilestone(ms.id)}
                    className="w-full min-h-[38px] px-3 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-extrabold transition whitespace-nowrap"
                  >
                    {isEn ? 'Claim Reward' : 'Забрать награду'}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Invited Friends List */}
      <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-3.5 sm:p-4 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="text-sm font-bold text-white flex items-center gap-1.5 min-w-0">
            <Users className="w-4 h-4 text-sky-400 shrink-0" />
            <span className="truncate">{isEn ? 'Invited Friends' : 'Приглашённые друзья'}</span>
          </div>
          {claimCooldownLeftMs > 0 && (
            <span className="text-[11px] font-mono-num text-amber-300 flex items-center gap-1 shrink-0 whitespace-nowrap">
              <Clock className="w-3 h-3 shrink-0" />
              <span>{formatDurationHhMmSs(claimCooldownLeftMs, state.lang)}</span>
            </span>
          )}
        </div>

        {refState.invitees.length === 0 ? (
          <div className="rounded-xl bg-[#070a12] border border-slate-800/80 p-3 flex items-center justify-between gap-2 text-xs text-slate-400 font-mono-num flex-wrap">
            <span>{isEn ? 'No friends yet' : 'Пока никого'}</span>
            <span className="text-[11px] text-slate-300 font-bold">
              🎯 {REFERRAL_CONFIG.qualifyMinTrades} {isEn ? 'tr.' : 'сд.'} | 📅 {isEn ? 'D' : 'Д'}
              {REFERRAL_CONFIG.qualifyMinDay} | 💰 ${REFERRAL_CONFIG.qualifyMinNetWorth}
            </span>
          </div>
        ) : (
          <div className="space-y-2">
            {refState.invitees.map((inv) => {
              const tgNumericId = inv.id.startsWith('tg_') ? inv.id.slice(3) : '';
              const canInspect = Boolean(onInspectPlayer && /^\d+$/.test(tgNumericId));
              const showOnlineBadge = Boolean(inv.isOnline && !inv.hidden);
              const showStatusDot = typeof inv.isOnline === 'boolean' && !inv.hidden;
              const detailsRow = (
                <>
                  <span className="relative w-8 h-8 shrink-0">
                    <span className="w-8 h-8 rounded-lg bg-slate-900 border border-slate-800 overflow-hidden flex items-center justify-center">
                      <AvatarDisplay avatar={inv.avatar} emojiClassName="text-base" alt={inv.nick} />
                    </span>
                    {showStatusDot && (
                      <span
                        title={
                          inv.isOnline
                            ? isEn
                              ? 'Online'
                              : 'Онлайн'
                            : isEn
                              ? 'Offline'
                              : 'Офлайн'
                        }
                        className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full ring-2 ring-[#070a12] ${
                          inv.isOnline ? 'bg-emerald-400' : 'bg-slate-600'
                        }`}
                      />
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="text-xs font-bold text-white truncate">{inv.nick}</span>
                      {showOnlineBadge && (
                        <span className="text-[10px] font-semibold text-emerald-400 shrink-0">
                          | {isEn ? 'Online' : 'Онлайн'}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] font-mono-num text-slate-400 mt-0.5">
                      {inv.qualified ? (
                        <>
                          <span className="text-emerald-400 font-semibold whitespace-nowrap">
                            {isEn ? 'Active' : 'Активирован'}
                          </span>
                          <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
                          <span className="whitespace-nowrap">
                            {isEn ? `D${inv.day}` : `Д${inv.day}`}
                          </span>
                          <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
                          <span className="whitespace-nowrap">{formatUsd(inv.netWorth, 0)}</span>
                        </>
                      ) : (
                        <>
                          <span className="text-amber-300/90 font-semibold whitespace-nowrap">
                            {isEn ? 'Pending' : 'В процессе'}
                          </span>
                          <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
                          <span className="whitespace-nowrap">
                            {inv.tradesCount}/{REFERRAL_CONFIG.qualifyMinTrades}{' '}
                            {isEn ? 'trades' : 'сд.'}
                          </span>
                          <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
                          <span className="whitespace-nowrap">
                            {isEn ? `D${inv.day}` : `Д${inv.day}`}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </>
              );
              return (
                <div
                  key={inv.id}
                  className="rounded-xl bg-[#070a12] border border-slate-800/85 px-3 py-2.5 flex items-center justify-between gap-2.5"
                >
                  {canInspect ? (
                    <button
                      type="button"
                      onClick={() =>
                        onInspectPlayer?.({
                          id: tgNumericId,
                          nick: inv.nick,
                          avatar: inv.avatar,
                          isPlayer: false,
                          ...(typeof inv.isOnline === 'boolean' ? { isOnline: inv.isOnline } : {}),
                        })
                      }
                      className="min-w-0 flex-1 flex items-center gap-2.5 text-left hover:opacity-90 transition"
                    >
                      {detailsRow}
                    </button>
                  ) : (
                    <div className="min-w-0 flex-1 flex items-center gap-2.5">
                      {detailsRow}
                    </div>
                  )}
                  {inv.rewardClaimed ? (
                    <span className="min-w-[76px] text-[11px] font-bold text-emerald-400 flex items-center justify-end gap-1 shrink-0 whitespace-nowrap">
                      <Check className="w-3.5 h-3.5 shrink-0" />
                      <span>{isEn ? 'Paid' : 'Получено'}</span>
                    </span>
                  ) : inv.qualified ? (
                    <button
                      type="button"
                      disabled={!canClaimInviterNow}
                      onClick={() => onClaimInviterReward(inv.id)}
                      className="min-w-[76px] min-h-[36px] px-3 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold shrink-0 transition disabled:opacity-45 whitespace-nowrap"
                    >
                      +${REFERRAL_CONFIG.inviterPerFriendCash}
                    </button>
                  ) : (
                    <span className="min-w-[76px] text-right text-[11px] text-slate-500 font-semibold shrink-0 whitespace-nowrap">
                      {isEn ? 'Pending' : 'Ожидаем'}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

export const ReferralPanel = React.memo(ReferralPanelInner, (prev, next) => (
  prev.state.lang === next.state.lang &&
  prev.state.referral === next.state.referral &&
  prev.state.day === next.state.day &&
  prev.state.balance === next.state.balance &&
  prev.state.debt === next.state.debt &&
  prev.state.holdings === next.state.holdings &&
  prev.state.futuresPos === next.state.futuresPos &&
  prev.state.stats === next.state.stats &&
  prev.coins === next.coins &&
  prev.nowMs === next.nowMs
));
