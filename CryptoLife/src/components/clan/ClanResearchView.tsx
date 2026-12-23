import React from 'react';
import { Check, ChevronDown, ChevronUp, FlaskConical, Lock, RotateCcw, Sparkles } from 'lucide-react';
import {
  CLAN_MAX_RESEARCH_NODES,
  CLAN_RESEARCH_BRANCHES,
  CLAN_UPGRADES,
  I18N,
} from '../../data/gameData';
import type { ClanResearchBranchId, GameState } from '../../types/game';
import { formatUsd, getClanLevelProgress, getClanResearchTotalSummary } from '../../utils/gameEngine';
import { getClanUpgradeChips, STAT_TEXT_CLASS } from '../../utils/statChips';

interface ClanResearchViewProps {
  state: GameState;
  boughtUpgradesCount: number;
  researchLimitReached: boolean;
  canManageResearch: boolean;
  selectedBranch: ClanResearchBranchId;
  onSelectBranch: (branch: ClanResearchBranchId) => void;
  boostsExpanded: boolean;
  onToggleBoostsExpanded: () => void;
  activeBoostLedger: Array<{ label: string; value: string }>;
  researchSummary: ReturnType<typeof getClanResearchTotalSummary>;
  clanLv: ReturnType<typeof getClanLevelProgress>;
  onBuyClanUpgrade: (upgradeId: string) => void;
  onOpenResetConfirm?: () => void;
}

export const ClanResearchView: React.FC<ClanResearchViewProps> = ({
  state,
  boughtUpgradesCount,
  researchLimitReached,
  canManageResearch,
  selectedBranch,
  onSelectBranch,
  boostsExpanded,
  onToggleBoostsExpanded,
  activeBoostLedger,
  researchSummary,
  clanLv,
  onBuyClanUpgrade,
  onOpenResetConfirm,
}) => {
  const t = I18N[state.lang];
  const isEn = state.lang === 'en';
  const activeBranchDef =
    CLAN_RESEARCH_BRANCHES.find((b) => b.id === selectedBranch) || CLAN_RESEARCH_BRANCHES[0];
  const activeBranchNodes = CLAN_UPGRADES.filter((u) => u.branch === activeBranchDef.id).sort(
    (a, b) => a.tier - b.tier
  );

  return (
    <div className="space-y-3.5 pt-0.5">
      {/* Overview + Expandable Boosts Ledger */}
      <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 overflow-hidden">
        <div className="px-3.5 py-2.5 bg-indigo-500/[0.06] border-b border-indigo-400/20 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-6 h-6 rounded-lg bg-indigo-500/15 border border-indigo-400/30 text-indigo-300 flex items-center justify-center shrink-0">
              <FlaskConical className="w-3.5 h-3.5" />
            </span>
            <span className="text-[13px] font-bold text-indigo-200 tracking-tight truncate">
              {isEn ? 'Clan Research Tree' : 'Древо науки клана'}
            </span>
            <span
              className={`text-[11px] font-mono-num font-semibold shrink-0 ${
                researchLimitReached ? 'text-amber-300' : 'text-indigo-300/85'
              }`}
            >
              {boughtUpgradesCount}/{CLAN_MAX_RESEARCH_NODES}
            </span>
          </div>

          {canManageResearch && boughtUpgradesCount > 0 && onOpenResetConfirm && (
            <button
              type="button"
              onClick={onOpenResetConfirm}
              className="min-h-[36px] px-3 rounded-lg bg-rose-950/40 hover:bg-rose-950/70 border border-rose-500/35 text-rose-200 text-xs font-bold flex items-center gap-1.5 transition shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{isEn ? 'Reset' : 'Сброс'}</span>
            </button>
          )}
        </div>

        <div className="px-3.5 py-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2 text-[11px] font-mono-num text-slate-400">
            <span>
              {t.clanTreasuryLabel}:{' '}
              <strong className="text-amber-300">{formatUsd(state.clanTreasury, 0)}</strong>
            </span>
            <span className="text-emerald-300 font-semibold">
              +{researchSummary.totalWarPnlPct}% War PnL
            </span>
          </div>

          <div className="h-1.5 rounded-full bg-slate-800/90 overflow-hidden">
            <div
              className={`h-full transition-[width] ${
                researchLimitReached
                  ? 'bg-gradient-to-r from-amber-400 to-orange-400'
                  : 'bg-gradient-to-r from-emerald-400 to-teal-300'
              }`}
              style={{
                width: `${Math.min(100, Math.round((boughtUpgradesCount / CLAN_MAX_RESEARCH_NODES) * 100))}%`,
              }}
            />
          </div>
        </div>

        {/* Clean Expandable Active Boosts Summary */}
        <div className="border-t border-slate-800/70">
          <button
            type="button"
            onClick={onToggleBoostsExpanded}
            className="w-full min-h-[42px] px-3.5 py-2 flex items-center justify-between gap-2 text-left hover:bg-white/[0.02] transition"
          >
            <div className="min-w-0 flex items-center gap-2">
              <Sparkles className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span className="text-xs font-semibold text-slate-200 truncate">
                {isEn ? 'Active Clan Boosts' : 'Активные бонусы клана'}
              </span>
            </div>
            <div className="flex items-center gap-1.5 text-[11px] font-mono-num text-slate-400 shrink-0">
              <span>{activeBoostLedger.length}</span>
              {boostsExpanded ? (
                <ChevronUp className="w-4 h-4" />
              ) : (
                <ChevronDown className="w-4 h-4" />
              )}
            </div>
          </button>

          {boostsExpanded && (
            <div className="px-3.5 pb-3 pt-1.5 grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1.5 border-t border-slate-800/60 bg-[#080c15]">
              {activeBoostLedger.map((item) => (
                <div
                  key={item.label}
                  className="flex items-center justify-between gap-2 py-1 border-b border-slate-800/40 last:border-b-0 text-[11px]"
                >
                  <span className="text-slate-300 truncate">{item.label}</span>
                  <span className="font-mono-num font-bold shrink-0 text-emerald-300">
                    {item.value}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* 5 Branch Switcher (Recessed Borderless Tray) */}
      <div className="grid grid-cols-5 gap-0.5 p-0.5 rounded-xl bg-[#070a12] ring-1 ring-slate-800/80">
        {CLAN_RESEARCH_BRANCHES.map((b) => {
          const count = CLAN_UPGRADES.filter(
            (u) => u.branch === b.id && Boolean(state.clanUpgrades[u.id])
          ).length;
          const isSelected = selectedBranch === b.id;
          const isMaxed = count >= 5;
          return (
            <button
              key={b.id}
              type="button"
              onClick={() => onSelectBranch(b.id)}
              className={`min-h-[48px] px-1 rounded-lg text-center transition flex flex-col items-center justify-center gap-0.5 ${
                isSelected
                  ? 'bg-emerald-500/20 text-emerald-50 ring-1 ring-emerald-400/60 shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]'
                  : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/50'
              }`}
            >
              <span className="text-sm leading-none">{b.icon}</span>
              <span className="text-[10.5px] sm:text-[11px] font-bold leading-tight truncate max-w-full">
                {isEn ? b.enTab : b.ruTab}
              </span>
              <span
                className={`text-[11px] font-mono-num font-bold leading-none ${
                  isMaxed ? 'text-emerald-300' : isSelected ? 'text-emerald-200' : 'text-slate-400'
                }`}
              >
                {count}/5
              </span>
            </button>
          );
        })}
      </div>

      {/* Selected Branch Nodes (Clean Hierarchy, No Boxed Pill Walls) */}
      <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 divide-y divide-slate-800/70 overflow-hidden">
        <div className="px-3.5 py-2.5 bg-emerald-500/[0.06] border-b border-emerald-400/20 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-7 h-7 rounded-lg bg-emerald-500/15 border border-emerald-400/30 flex items-center justify-center text-sm shrink-0">
              {activeBranchDef.icon}
            </span>
            <div className="min-w-0">
              <div className="text-[13px] font-bold text-emerald-200 tracking-tight truncate">
                {isEn ? activeBranchDef.enName : activeBranchDef.ruName}
              </div>
              <div className="text-[11px] text-slate-400 truncate">
                {isEn ? activeBranchDef.enSummary : activeBranchDef.ruSummary}
              </div>
            </div>
          </div>
          <span className="text-xs font-mono-num font-bold text-emerald-300 shrink-0">
            {activeBranchNodes.filter((n) => Boolean(state.clanUpgrades[n.id])).length}/5
          </span>
        </div>

        {activeBranchNodes.map((upg) => {
          const bought = Boolean(state.clanUpgrades[upg.id]);
          const prevBought = !upg.requiresId || Boolean(state.clanUpgrades[upg.requiresId]);
          const levelMet = clanLv.current.level >= upg.minLevel;
          const treasuryMet = state.clanTreasury >= upg.costTreasury;
          const canResearch =
            !bought &&
            canManageResearch &&
            prevBought &&
            !researchLimitReached &&
            levelMet &&
            treasuryMet;
          const chips = getClanUpgradeChips(upg.id, state.lang);

          const rawTitle = isEn ? upg.enName : upg.ruName;
          const cleanTitle = rawTitle.replace(/\s+(I|II|III|IV|V)$/, '');

          return (
            <div
              key={upg.id}
              className={`flex items-stretch ${
                bought
                  ? 'bg-emerald-500/[0.04]'
                  : !prevBought
                    ? 'opacity-70'
                    : ''
              }`}
            >
              <div
                className={`relative w-12 sm:w-14 shrink-0 flex items-center justify-center border-r ${
                  bought
                    ? 'bg-emerald-500/12 border-emerald-400/25'
                    : prevBought
                      ? 'bg-[#090d17]/75 border-slate-700/80'
                      : 'bg-[#070a12] border-slate-800/80'
                }`}
              >
                <span className="text-xl leading-none">{upg.icon}</span>
                {bought && (
                  <span className="absolute bottom-1.5 right-1.5 w-4 h-4 rounded-full bg-emerald-500 border border-[#0c101b] text-slate-950 flex items-center justify-center">
                    <Check className="w-2.5 h-2.5 stroke-[3]" />
                  </span>
                )}
              </div>

              <div className="flex-1 min-w-0 px-3 sm:px-3.5 py-3.5 flex items-center justify-between gap-2.5">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-[13px] font-semibold text-white leading-snug">
                      {cleanTitle}
                    </span>
                    <span className="text-slate-400/90 font-semibold select-none text-[11px]" aria-hidden="true">
                      |
                    </span>
                    <span
                      className={`text-[10.5px] font-mono-num shrink-0 ${
                        levelMet ? 'text-slate-400' : 'text-amber-300 font-semibold'
                      }`}
                    >
                      Lv.{upg.minLevel}+
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-mono-num text-slate-400 mt-1">
                    {chips.map((chip, chipIdx) => (
                      <React.Fragment key={chip.text}>
                        {chipIdx > 0 && (
                          <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">
                            |
                          </span>
                        )}
                        <span className={`font-semibold ${STAT_TEXT_CLASS[chip.tone]}`}>
                          {chip.text}
                        </span>
                      </React.Fragment>
                    ))}
                  </div>
                </div>

                {bought ? (
                  <span className="text-[11px] font-bold text-emerald-400 shrink-0 whitespace-nowrap">
                    {isEn ? 'Done' : 'Изучено'}
                  </span>
                ) : !prevBought ? (
                  <span className="text-[11px] font-semibold text-slate-500 flex items-center gap-1 shrink-0 whitespace-nowrap">
                    <Lock className="w-3 h-3" />
                    <span>
                      {isEn ? `Tier ${upg.tier - 1}` : `Ступ. ${upg.tier - 1}`}
                    </span>
                  </span>
                ) : researchLimitReached ? (
                  <span className="text-[11px] font-mono-num font-bold text-amber-300 shrink-0 whitespace-nowrap">
                    {isEn ? '15/15 MAX' : '15/15 МАКС'}
                  </span>
                ) : !canManageResearch ? (
                  <span
                    title={
                      isEn
                        ? 'Only Clan Leader and Deputies can research'
                        : 'Изучать могут глава и заместители'
                    }
                    className="text-[11px] font-mono-num text-slate-400 shrink-0 whitespace-nowrap"
                  >
                    ${upg.costTreasury}
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={!canResearch}
                    onClick={() => onBuyClanUpgrade(upg.id)}
                    className={`min-h-[36px] px-3 rounded-xl text-xs font-bold font-mono-num shrink-0 transition whitespace-nowrap ${
                      canResearch
                        ? 'bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/50 text-emerald-100 active:scale-95'
                        : 'bg-slate-900 border border-slate-800 text-slate-500 cursor-not-allowed'
                    }`}
                  >
                    {!levelMet ? `Lv.${upg.minLevel}` : `$${upg.costTreasury}`}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
