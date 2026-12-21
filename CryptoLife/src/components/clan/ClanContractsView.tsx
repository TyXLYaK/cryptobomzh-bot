import React, { useState } from 'react';
import { Check, Clock, Swords } from 'lucide-react';
import { CLAN_WEEKLY_CONTRACTS } from '../../data/gameData';
import type {
  ClanWeeklyContractId,
  ClanWeeklyContractsProgress,
  Lang,
} from '../../types/game';
import { EnergyIcon, MentalIcon } from '../HudIcons';
import { InfoNotePopover } from '../InfoNotePopover';

interface ClanContractsViewProps {
  lang: Lang;
  weeklyContracts: ClanWeeklyContractsProgress;
  doneContractsCount: number;
  weekResetLabel: string;
  onClaimWeeklyContract?: (contractId: ClanWeeklyContractId) => Promise<boolean> | void;
}

export const ClanContractsView: React.FC<ClanContractsViewProps> = ({
  lang,
  weeklyContracts: wc,
  doneContractsCount,
  weekResetLabel,
  onClaimWeeklyContract,
}) => {
  const isEn = lang === 'en';
  const [claimingContractId, setClaimingContractId] = useState<ClanWeeklyContractId | null>(null);

  return (
    <div className="lg:col-span-6">
      <div className="rounded-2xl bg-[#0a0e18] border border-slate-800/90 overflow-hidden">
        <div className="px-3.5 py-2.5 bg-emerald-500/[0.06] border-b border-emerald-400/20 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-6 h-6 rounded-lg bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 flex items-center justify-center shrink-0">
              <Swords className="w-3.5 h-3.5" />
            </span>
            <span className="text-[13px] font-bold text-emerald-200 tracking-tight truncate">
              {isEn ? 'Weekly Contracts' : 'Контракты недели'}
            </span>
            <span className="text-[11px] font-mono-num font-semibold text-emerald-300/80 shrink-0">
              {doneContractsCount}/{CLAN_WEEKLY_CONTRACTS.length}
            </span>
          </div>
          <span className="text-[11px] font-mono-num text-emerald-200/75 flex items-center gap-1 whitespace-nowrap shrink-0">
            <Clock className="w-3 h-3 text-emerald-300/80" />
            {weekResetLabel}
          </span>
        </div>

        <div className="divide-y divide-slate-800/70">
          {CLAN_WEEKLY_CONTRACTS.map((def) => {
            const rawVal = Number(wc[def.metric] || 0);
            const val = def.metric === 'treasuryUsd' ? Math.round(rawVal) : Math.floor(rawVal);
            const cappedVal = Math.min(def.target, val);
            const pct = Math.min(100, Math.round((cappedVal / def.target) * 100));
            const completed = rawVal >= def.target;
            const claimed = wc.claimedContractIds.includes(def.id);
            const busy = claimingContractId === def.id;
            const progText =
              def.metric === 'treasuryUsd'
                ? `$${cappedVal}/$${def.target}`
                : `${cappedVal}/${def.target}`;
            const exactHint =
              def.id === 'cw_trades'
                ? isEn
                  ? 'Counts closed Spot, Limit, and Futures trades from all clan members this week. Reward can be claimed once per member.'
                  : 'Считаются закрытые сделки на Споте, Лимитных ордерах и Фьючерсах от всех участников клана за неделю. Забрать награду может каждый участник.'
                : def.id === 'cw_minigames'
                  ? isEn
                    ? 'Counts online wins by clan members in Mafia, Battleship, and Crypto Racing in the Games tab.'
                    : 'Считаются победы соклановцев в онлайн-Мафии, Морском бое и Крипто-Гонках во вкладке «Игры».'
                  : isEn
                    ? 'Counts all cash donations made by clan members to the Clan Treasury ($25–$5,000 slider in HQ) this week.'
                    : 'Считаются любые пополнения казны клана участниками (ползунок $25–$5,000 в Штабе) за текущую неделю.';

            return (
              <div
                key={def.id}
                className={`px-3.5 py-4 space-y-3 ${
                  completed && !claimed ? 'bg-amber-500/[0.04]' : ''
                }`}
              >
                <div className="flex items-start justify-between gap-2.5">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <div
                      className={`relative w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 text-lg leading-none ${
                        claimed
                          ? 'bg-emerald-500/12 border-emerald-400/40'
                          : completed
                            ? 'bg-amber-500/15 border-amber-400/45'
                            : 'bg-[#070a12] border-slate-800/90'
                      }`}
                      aria-hidden="true"
                    >
                      <span>{def.icon}</span>
                      {claimed && (
                        <span className="absolute -bottom-1 -right-1 w-4 h-4 rounded-full bg-emerald-500 border border-[#0a0e18] text-slate-950 flex items-center justify-center">
                          <Check className="w-2.5 h-2.5 stroke-[3]" />
                        </span>
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="text-[13px] font-semibold text-white leading-snug">
                        {isEn ? def.enTitle : def.ruTitle}
                      </div>
                      <div className="text-[11px] text-slate-400 leading-snug mt-0.5">
                        {isEn ? def.enDesc : def.ruDesc}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-xs font-mono-num font-bold text-slate-200 whitespace-nowrap">
                      {progText}
                    </span>
                    <InfoNotePopover
                      title={`${def.icon} ${isEn ? def.enTitle : def.ruTitle}`}
                      body={exactHint}
                      ariaLabel={isEn ? 'Contract details' : 'Подробнее о контракте'}
                      tone="amber"
                    />
                  </div>
                </div>

                <div className="w-full h-1.5 rounded-full bg-slate-900 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-[width] duration-300 ${
                      claimed
                        ? 'bg-emerald-400'
                        : completed
                          ? 'bg-amber-400'
                          : 'bg-emerald-400/70'
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>

                <div className="flex items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-mono-num text-slate-400">
                    <span className="text-amber-300 font-semibold">+${def.clanTreasuryReward}</span>
                    <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
                    <span className="text-slate-300">+{def.clanXpReward} XP</span>
                    {'memberVaultEnergy' in def && def.memberVaultEnergy ? (
                      <>
                        <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
                        <span className="text-emerald-300 inline-flex items-center gap-0.5">
                          <span>+{def.memberVaultEnergy}</span>
                          <EnergyIcon className="w-3 h-3 shrink-0" />
                        </span>
                      </>
                    ) : null}
                    {'memberVaultStress' in def && def.memberVaultStress ? (
                      <>
                        <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
                        <span className="text-sky-300 inline-flex items-center gap-0.5">
                          <span>+{def.memberVaultStress}</span>
                          <MentalIcon className="w-3 h-3 shrink-0" />
                        </span>
                      </>
                    ) : null}
                    <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
                    <span className="text-slate-300">+{def.memberSeasonPts} pts</span>
                  </div>

                  {claimed ? (
                    <span className="text-[11px] font-bold text-emerald-400 flex items-center gap-1 whitespace-nowrap shrink-0">
                      <Check className="w-3.5 h-3.5" />
                      <span>{isEn ? 'Claimed' : 'Получено'}</span>
                    </span>
                  ) : completed && onClaimWeeklyContract ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        setClaimingContractId(def.id);
                        try {
                          await onClaimWeeklyContract(def.id);
                        } finally {
                          setClaimingContractId(null);
                        }
                      }}
                      className="min-h-[38px] px-3.5 rounded-xl bg-amber-500/25 hover:bg-amber-500/35 border border-amber-400/60 text-amber-100 text-xs font-extrabold transition active:scale-95 disabled:opacity-50 whitespace-nowrap shrink-0"
                    >
                      {busy ? '...' : isEn ? 'Claim' : 'Забрать'}
                    </button>
                  ) : (
                    <span className="text-[11px] font-mono-num text-slate-500 whitespace-nowrap shrink-0">
                      {pct}%
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
