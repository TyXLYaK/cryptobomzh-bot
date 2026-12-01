import React, { useState } from 'react';
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Gift,
  Lock,
  Share2,
  ShieldCheck,
  Users,
} from 'lucide-react';
import type { Coin, GameState } from '../types/game';
import {
  canBindReferralCode,
  getDailyReferralClaimsUsed,
  getQualifiedInviteeCount,
  getReferralQualification,
  REFERRAL_CONFIG,
  REFERRAL_MILESTONES,
} from '../core/referral';
import { formatDurationHhMmSs, formatUsd, getNetWorth } from '../utils/gameEngine';

interface ReferralPanelProps {
  state: GameState;
  coins: Coin[];
  nowMs: number;
  onBindReferralCode: (code: string) => void;
  onClaimInviteeBonus: () => void;
  onClaimInviterReward: (inviteeId: string) => void;
  onClaimReferralMilestone: (milestoneId: string) => void;
  onCopyReferralLink: () => void;
  onShareReferralLink: () => void;
  onInspectPlayer?: (player: { id: string; nick: string; avatar: string; isPlayer: boolean }) => void;
}

export const ReferralPanel: React.FC<ReferralPanelProps> = ({
  state,
  coins,
  nowMs,
  onBindReferralCode,
  onClaimInviteeBonus,
  onClaimInviterReward,
  onClaimReferralMilestone,
  onCopyReferralLink,
  onShareReferralLink,
  onInspectPlayer,
}) => {
  const [refCodeInput, setRefCodeInput] = useState('');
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
    dailyClaimsUsed < REFERRAL_CONFIG.maxClaimsPerUtcDay &&
    refState.totalClaimedInvitees < REFERRAL_CONFIG.maxLifetimeClaims;

  return (
    <div className="screen-enter space-y-3">
      {/* Invite & Personal Code Card */}
      <div
        data-tour="referral-code"
        className="rounded-2xl bg-[#0c101b] border border-indigo-500/35 p-4 space-y-3"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-white flex items-center gap-1.5">
              <Gift className="w-4 h-4 text-indigo-300 shrink-0" />
              <span>{isEn ? 'Referral Program' : 'Реферальная программа'}</span>
            </h2>
            <p className="text-xs text-slate-400 mt-1 leading-relaxed">
              {isEn
                ? `You get +$${REFERRAL_CONFIG.inviterPerFriendCash} & +${REFERRAL_CONFIG.inviterPerFriendSeasonPts} pts per active friend. Friend gets +$${REFERRAL_CONFIG.inviteeRewardCash} & ⚡+${REFERRAL_CONFIG.inviteeRewardFocus}%.`
                : `За активного друга: +$${REFERRAL_CONFIG.inviterPerFriendCash} и +${REFERRAL_CONFIG.inviterPerFriendSeasonPts} очков. Друг получает +$${REFERRAL_CONFIG.inviteeRewardCash} и ⚡+${REFERRAL_CONFIG.inviteeRewardFocus}%.`}
            </p>
          </div>
        </div>

        <div className="rounded-xl bg-[#070a12] border border-slate-800/90 px-3 py-2.5 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[11px] text-slate-400 font-medium">
              {isEn ? 'Your invite code' : 'Твой реферальный код'}
            </div>
            <div className="text-base font-extrabold font-mono-num text-emerald-300 tracking-wide">
              {refState.myCode}
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onCopyReferralLink}
              className="min-h-[40px] px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 text-xs font-bold flex items-center gap-1.5 transition whitespace-nowrap"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>{isEn ? 'Copy' : 'Ссылка'}</span>
            </button>
            <button
              type="button"
              onClick={onShareReferralLink}
              className="min-h-[40px] px-3 rounded-xl bg-indigo-600/30 hover:bg-indigo-600/45 border border-indigo-400/50 text-indigo-100 text-xs font-bold flex items-center gap-1.5 transition whitespace-nowrap"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>{isEn ? 'Invite' : 'Позвать'}</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2 font-mono-num">
          <div className="rounded-xl bg-[#070a12] border border-slate-800/80 px-2.5 py-2 text-center">
            <div className="text-[10px] text-slate-400">{isEn ? 'Active' : 'Активных'}</div>
            <div className="text-sm font-extrabold text-emerald-400 mt-0.5">{qualifiedCount}</div>
          </div>
          <div className="rounded-xl bg-[#070a12] border border-slate-800/80 px-2.5 py-2 text-center">
            <div className="text-[10px] text-slate-400">{isEn ? 'Daily cap' : 'Лимит/день'}</div>
            <div className="text-sm font-extrabold text-sky-300 mt-0.5">
              {dailyClaimsUsed}/{REFERRAL_CONFIG.maxClaimsPerUtcDay}
            </div>
          </div>
          <div className="rounded-xl bg-[#070a12] border border-slate-800/80 px-2.5 py-2 text-center">
            <div className="text-[10px] text-slate-400">{isEn ? 'Total paid' : 'Всего выплат'}</div>
            <div className="text-sm font-extrabold text-amber-300 mt-0.5">
              {refState.totalClaimedInvitees}/{REFERRAL_CONFIG.maxLifetimeClaims}
            </div>
          </div>
        </div>
      </div>

      {/* Invitee Code Binding & Welcome Bonus Card */}
      <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-4 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="text-sm font-bold text-white">
            {isEn ? 'Invited by a Friend?' : 'Пришёл по приглашению?'}
          </div>
          {refState.referredByCode && (
            <span className="text-xs font-mono-num font-bold text-indigo-300">
              {refState.referredByCode}
            </span>
          )}
        </div>

        {!refState.referredByCode ? (
          bindCheck.allowed ? (
            <div className="space-y-2">
              <p className="text-xs text-slate-400">
                {isEn
                  ? `Enter a friend's code while your account is new (Day ≤ ${REFERRAL_CONFIG.bindMaxDay}, < ${REFERRAL_CONFIG.bindMaxTrades} trades).`
                  : `Введи код друга, пока аккаунт новый (День ≤ ${REFERRAL_CONFIG.bindMaxDay} и < ${REFERRAL_CONFIG.bindMaxTrades} сделок).`}
              </p>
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
                  className="h-11 px-4 rounded-xl bg-emerald-600/25 hover:bg-emerald-600/35 border border-emerald-400/45 text-emerald-100 text-xs font-bold shrink-0 transition disabled:opacity-45 whitespace-nowrap"
                >
                  {isEn ? 'Apply' : 'Применить'}
                </button>
              </div>
            </div>
          ) : (
            <div className="rounded-xl bg-[#070a12] border border-slate-800/80 p-3 flex items-start gap-2.5 text-xs text-slate-400">
              <Lock className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
              <span>
                {isEn
                  ? `Code binding is closed for accounts past Day ${REFERRAL_CONFIG.bindMaxDay} or ${REFERRAL_CONFIG.bindMaxTrades}+ trades (anti-abuse rule).`
                  : `Ввод реферального кода закрыт после Дня ${REFERRAL_CONFIG.bindMaxDay} или ${REFERRAL_CONFIG.bindMaxTrades}+ сделок (защита от накрутки).`}
              </span>
            </div>
          )
        ) : refState.inviteeBonusClaimed ? (
          <div className="rounded-xl bg-emerald-950/25 border border-emerald-500/35 px-3 py-2.5 flex items-center gap-2 text-xs text-emerald-200 font-semibold">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>
              {isEn
                ? `Welcome bonus claimed (+$${REFERRAL_CONFIG.inviteeRewardCash}, ⚡+${REFERRAL_CONFIG.inviteeRewardFocus}%).`
                : `Приветственный бонус получен (+$${REFERRAL_CONFIG.inviteeRewardCash}, ⚡+${REFERRAL_CONFIG.inviteeRewardFocus}%).`}
            </span>
          </div>
        ) : (
          <div className="space-y-2.5">
            <div className="grid grid-cols-3 gap-1.5 text-[11px] font-mono-num">
              <div
                className={`rounded-lg px-2 py-1.5 border ${
                  qualification.tradesOk
                    ? 'bg-emerald-950/25 border-emerald-500/40 text-emerald-200'
                    : 'bg-[#070a12] border-slate-800/80 text-slate-400'
                }`}
              >
                <div className="text-[10px] opacity-80">{isEn ? 'Trades' : 'Сделки'}</div>
                <div className="font-bold">
                  {qualification.tradesCurrent}/{qualification.tradesTarget}
                </div>
              </div>
              <div
                className={`rounded-lg px-2 py-1.5 border ${
                  qualification.dayOk
                    ? 'bg-emerald-950/25 border-emerald-500/40 text-emerald-200'
                    : 'bg-[#070a12] border-slate-800/80 text-slate-400'
                }`}
              >
                <div className="text-[10px] opacity-80">{isEn ? 'Day' : 'День'}</div>
                <div className="font-bold">
                  {qualification.dayCurrent}/{qualification.dayTarget}
                </div>
              </div>
              <div
                className={`rounded-lg px-2 py-1.5 border ${
                  qualification.netWorthOk
                    ? 'bg-emerald-950/25 border-emerald-500/40 text-emerald-200'
                    : 'bg-[#070a12] border-slate-800/80 text-slate-400'
                }`}
              >
                <div className="text-[10px] opacity-80">{isEn ? 'Capital' : 'Капитал'}</div>
                <div className="font-bold">
                  ${qualification.netWorthCurrent}/${qualification.netWorthTarget}
                </div>
              </div>
            </div>

            <button
              type="button"
              disabled={!qualification.qualified}
              onClick={onClaimInviteeBonus}
              className={`w-full min-h-[44px] rounded-xl text-xs font-extrabold transition ${
                qualification.qualified
                  ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                  : 'bg-slate-900 border border-slate-800 text-slate-400 disabled:opacity-75'
              }`}
            >
              {qualification.qualified
                ? isEn
                  ? `Claim Welcome Bonus (+$${REFERRAL_CONFIG.inviteeRewardCash} & ⚡+${REFERRAL_CONFIG.inviteeRewardFocus}%)`
                  : `Забрать бонус (+$${REFERRAL_CONFIG.inviteeRewardCash} и ⚡+${REFERRAL_CONFIG.inviteeRewardFocus}%)`
                : isEn
                  ? `Complete ${qualification.completedSteps}/${qualification.totalSteps} activation steps`
                  : `Выполни условия активации (${qualification.completedSteps}/${qualification.totalSteps})`}
            </button>
          </div>
        )}
      </div>

      {/* Referral Milestones Ladder */}
      <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-4 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="text-sm font-bold text-white">
            {isEn ? 'Recruit Milestones' : 'Награды за друзей'}
          </div>
          <span className="text-xs font-mono-num text-emerald-300">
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
                className={`rounded-xl px-3 py-2.5 border flex items-center justify-between gap-2.5 ${
                  claimed
                    ? 'bg-emerald-950/20 border-emerald-500/35'
                    : ready
                      ? 'bg-amber-500/10 border-amber-400/45'
                      : 'bg-[#070a12] border-slate-800/85'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold text-white truncate">
                    {isEn ? ms.enTitle : ms.ruTitle}
                    <span className="ml-1.5 text-[11px] font-mono-num text-slate-400">
                      ({Math.min(qualifiedCount, ms.requiredQualified)}/{ms.requiredQualified})
                    </span>
                  </div>
                  <div className="text-[11px] font-mono-num text-emerald-300 mt-0.5">
                    +${ms.rewardCash} · ⚡+{ms.rewardFocus}%
                    {ms.cosmeticId
                      ? isEn
                        ? ' · 🐋 Whale Frame'
                        : ' · 🐋 Рамка кита'
                      : ''}
                  </div>
                </div>
                {claimed ? (
                  <span className="text-[11px] font-bold text-emerald-400 flex items-center gap-1 shrink-0">
                    <Check className="w-3.5 h-3.5" />
                    <span>{isEn ? 'Done' : 'Взято'}</span>
                  </span>
                ) : ready ? (
                  <button
                    type="button"
                    onClick={() => onClaimReferralMilestone(ms.id)}
                    className="min-h-[38px] px-3 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-extrabold shrink-0 transition whitespace-nowrap"
                  >
                    {isEn ? 'Claim' : 'Забрать'}
                  </button>
                ) : (
                  <span className="text-[11px] text-slate-500 font-mono-num shrink-0">
                    {ms.requiredQualified} {isEn ? 'act.' : 'акт.'}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Invited Friends List */}
      <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-4 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="text-sm font-bold text-white flex items-center gap-1.5">
            <Users className="w-4 h-4 text-sky-400" />
            <span>{isEn ? 'Invited Friends' : 'Приглашённые друзья'}</span>
          </div>
          {claimCooldownLeftMs > 0 && (
            <span className="text-[11px] font-mono-num text-amber-300 flex items-center gap-1">
              <Clock className="w-3 h-3" />
              <span>{formatDurationHhMmSs(claimCooldownLeftMs, state.lang)}</span>
            </span>
          )}
        </div>

        {refState.invitees.length === 0 ? (
          <div className="rounded-xl bg-[#070a12] border border-slate-800/80 p-3 text-xs text-slate-400 leading-relaxed">
            {isEn
              ? 'No referred friends yet. Share your code — friends appear here automatically once they join via your link and pass activation.'
              : 'Пока нет приглашённых друзей. Поделись ссылкой — друзья появятся здесь автоматически, как только зайдут по коду и пройдут активацию.'}
          </div>
        ) : (
          <div className="space-y-2">
            {refState.invitees.map((inv) => {
              const tgNumericId = inv.id.startsWith('tg_') ? inv.id.slice(3) : '';
              const canInspect = Boolean(onInspectPlayer && /^\d+$/.test(tgNumericId));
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
                        })
                      }
                      className="min-w-0 flex-1 text-left hover:opacity-90 transition"
                    >
                      <div className="text-xs font-bold text-white truncate">{inv.nick}</div>
                      <div className="text-[11px] font-mono-num text-slate-400 mt-0.5">
                        {inv.qualified
                          ? isEn
                            ? `Qualified · D${inv.day} · ${formatUsd(inv.netWorth, 0)}`
                            : `Активирован · Д${inv.day} · ${formatUsd(inv.netWorth, 0)}`
                          : isEn
                            ? `Pending · ${inv.tradesCount}/${REFERRAL_CONFIG.qualifyMinTrades} trades · D${inv.day}`
                            : `В процессе · ${inv.tradesCount}/${REFERRAL_CONFIG.qualifyMinTrades} сделок · Д${inv.day}`}
                      </div>
                    </button>
                  ) : (
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-white truncate">{inv.nick}</div>
                      <div className="text-[11px] font-mono-num text-slate-400 mt-0.5">
                        {inv.qualified
                          ? isEn
                            ? `Qualified · D${inv.day} · ${formatUsd(inv.netWorth, 0)}`
                            : `Активирован · Д${inv.day} · ${formatUsd(inv.netWorth, 0)}`
                          : isEn
                            ? `Pending · ${inv.tradesCount}/${REFERRAL_CONFIG.qualifyMinTrades} trades · D${inv.day}`
                            : `В процессе · ${inv.tradesCount}/${REFERRAL_CONFIG.qualifyMinTrades} сделок · Д${inv.day}`}
                      </div>
                    </div>
                  )}
                  {inv.rewardClaimed ? (
                    <span className="text-[11px] font-bold text-emerald-400 flex items-center gap-1 shrink-0">
                      <Check className="w-3.5 h-3.5" />
                      <span>{isEn ? 'Paid' : 'Получено'}</span>
                    </span>
                  ) : inv.qualified ? (
                    <button
                      type="button"
                      disabled={!canClaimInviterNow}
                      onClick={() => onClaimInviterReward(inv.id)}
                      className="min-h-[38px] px-3 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold shrink-0 transition disabled:opacity-45 whitespace-nowrap"
                    >
                      +${REFERRAL_CONFIG.inviterPerFriendCash}
                    </button>
                  ) : (
                    <span className="text-[11px] text-slate-500 font-semibold shrink-0">
                      {isEn ? 'Not ready' : 'Ожидаем'}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Anti-Abuse Fair Play Rules */}
      <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 p-4 space-y-1.5">
        <div className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
          <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{isEn ? 'Anti-Abuse Protection' : 'Защита от накрутки'}</span>
        </div>
        <p className="text-[11px] text-slate-400 leading-relaxed">
          {isEn
            ? `Self-referrals and old accounts (Day > ${REFERRAL_CONFIG.bindMaxDay} or ${REFERRAL_CONFIG.bindMaxTrades}+ trades) are blocked. Rewards unlock only after real play (${REFERRAL_CONFIG.qualifyMinTrades} trades, Day ${REFERRAL_CONFIG.qualifyMinDay}, $${REFERRAL_CONFIG.qualifyMinNetWorth} capital). Payouts are capped at ${REFERRAL_CONFIG.maxClaimsPerUtcDay}/day (10m cooldown) and ${REFERRAL_CONFIG.maxLifetimeClaims} total, and persist across profile resets.`
            : `Самоприглашение и старые аккаунты (День > ${REFERRAL_CONFIG.bindMaxDay} или ${REFERRAL_CONFIG.bindMaxTrades}+ сделок) блокируются. Награда открывается только после реальной игры (${REFERRAL_CONFIG.qualifyMinTrades} сделки, День ${REFERRAL_CONFIG.qualifyMinDay}, капитал $${REFERRAL_CONFIG.qualifyMinNetWorth}). Лимит выплат: ${REFERRAL_CONFIG.maxClaimsPerUtcDay}/день (пауза 10 мин) и до ${REFERRAL_CONFIG.maxLifetimeClaims} всего; статус сохраняется при сбросе профиля.`}
        </p>
      </div>
    </div>
  );
};
