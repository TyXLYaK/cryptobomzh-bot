import React from 'react';
import {
  Award,
  Check,
  ChevronDown,
  ChevronRight,
  Crown,
  Eye,
  Lock,
  Medal,
  Trophy,
} from 'lucide-react';
import { ACHIEVEMENTS, CAREER_TIERS, COSMETICS, I18N } from '../../data/gameData';
import type { GameState } from '../../types/game';
import { formatUsd } from '../../utils/gameEngine';
import { InfoNotePopover } from '../InfoNotePopover';
import { RankPill } from '../RankBadge';

export interface SocialMedalsViewProps {
  state: GameState;
  isEn: boolean;
  playerNetWorth: number;
  unlockedAchCount: number;
  showAchievements: boolean;
  setShowAchievements: React.Dispatch<React.SetStateAction<boolean>>;
  onEquipCosmetic: (cosmeticId: string) => void;
  onPreviewCosmetic: (cosmeticId: string) => void;
}

export const SocialMedalsView: React.FC<SocialMedalsViewProps> = ({
  state,
  isEn,
  playerNetWorth,
  unlockedAchCount,
  showAchievements,
  setShowAchievements,
  onEquipCosmetic,
  onPreviewCosmetic,
}) => {
  const t = I18N[state.lang];

  return (
    <div className="space-y-3" data-tour="social-content">
      <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 overflow-hidden">
        <div className="px-3.5 py-2.5 bg-amber-500/[0.06] border-b border-amber-400/20 flex items-center justify-between gap-2">
          <div className="text-[13px] font-bold text-amber-200 flex items-center gap-2">
            <span className="w-6 h-6 rounded-lg bg-amber-500/15 text-amber-300 flex items-center justify-center shrink-0">
              <Medal className="w-3.5 h-3.5" />
            </span>
            <span>{t.eternalMedalsTitle}</span>
          </div>
          <span className="text-xs font-mono-num text-amber-300 font-semibold">{state.seasonMedals.length}</span>
        </div>
        <div className="p-3.5">
          {state.seasonMedals.length === 0 ? (
            <div className="rounded-xl bg-[#070a12] border border-slate-800/80 p-3 text-xs text-slate-400 leading-relaxed">
              {t.noMedalsYet}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {state.seasonMedals.map((medal) => (
                <div
                  key={medal.id}
                  className="rounded-xl bg-amber-950/20 border border-amber-500/35 p-3 flex items-center gap-3"
                >
                  <div
                    className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${
                      medal.rank === 1
                        ? 'bg-gradient-to-br from-amber-400/25 to-yellow-700/20 border-amber-400/50 text-amber-300'
                        : medal.rank <= 3
                          ? 'bg-gradient-to-br from-slate-300/20 to-slate-700/20 border-slate-400/45 text-slate-200'
                          : 'bg-gradient-to-br from-orange-500/20 to-amber-900/20 border-orange-400/40 text-orange-300'
                    }`}
                  >
                    {medal.rank === 1 ? <Crown className="w-5 h-5" /> : <Medal className="w-5 h-5" />}
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-white truncate">
                      {isEn ? medal.enTitle : medal.ruTitle}
                    </div>
                    <div className="text-[11px] text-amber-200 font-mono-num flex items-center gap-1.5 mt-0.5 flex-wrap">
                      <span>S{medal.season}</span>
                      <RankPill rank={medal.rank} />
                      <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
                      <span>{medal.points.toLocaleString('en-US')} pts</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 overflow-hidden">
        <div className="px-3.5 py-2.5 bg-emerald-500/[0.06] border-b border-emerald-400/20 flex items-center justify-between gap-2">
          <div className="text-[13px] font-bold text-emerald-200 flex items-center gap-2">
            <span className="w-6 h-6 rounded-lg bg-emerald-500/15 text-emerald-300 flex items-center justify-center shrink-0">
              <Crown className="w-3.5 h-3.5" />
            </span>
            <span>{t.cosmeticsTitle}</span>
          </div>
          <span className="text-xs font-mono-num text-emerald-300 font-semibold">
            {state.unlockedCosmetics.length}/{COSMETICS.length}
          </span>
        </div>
        <div className="p-3.5 grid grid-cols-1 sm:grid-cols-2 gap-2">
          {COSMETICS.map((cos) => {
            const unlocked = state.unlockedCosmetics.includes(cos.id);
            const equipped = state.equippedCosmeticId === cos.id;
            return (
              <div
                key={cos.id}
                className={`rounded-xl p-3 border flex items-center justify-between gap-2.5 ${
                  equipped
                    ? 'bg-emerald-950/25 border-emerald-400/50'
                    : unlocked
                      ? 'bg-[#070a12] border-slate-800/90'
                      : 'bg-[#070a12] border-slate-800/60 opacity-65'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className={`w-10 h-10 rounded-xl bg-slate-900 border flex items-center justify-center text-lg shrink-0 ${cos.ringClass}`}
                  >
                    {cos.icon}
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-white leading-snug">
                      {isEn ? cos.enTitle : cos.ruTitle}
                    </div>
                    <div className="text-[11px] text-slate-400 leading-snug">
                      {isEn ? cos.enDesc : cos.ruDesc}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => onPreviewCosmetic(cos.id)}
                    title={isEn ? 'Preview frame' : 'Посмотреть рамку'}
                    className="w-8 h-8 rounded-lg bg-slate-800/80 hover:bg-slate-700 border border-slate-700/80 flex items-center justify-center text-slate-300 transition shrink-0"
                  >
                    <Eye className="w-3.5 h-3.5" />
                  </button>
                  {unlocked ? (
                    <button
                      type="button"
                      disabled={equipped}
                      onClick={() => onEquipCosmetic(cos.id)}
                      className={`min-h-[36px] px-2.5 rounded-lg text-xs font-bold shrink-0 flex items-center gap-1 transition whitespace-nowrap ${
                        equipped
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/35'
                          : 'bg-slate-800 hover:bg-slate-700 text-white'
                      }`}
                    >
                      {equipped && <Check className="w-3 h-3" />}
                      <span>{equipped ? t.equippedBadge : t.equipBtn}</span>
                    </button>
                  ) : (
                    <span className="text-[11px] text-slate-500 font-semibold shrink-0 flex items-center gap-1 whitespace-nowrap">
                      <Lock className="w-3 h-3" />
                      <span>
                        {cos.seasonExclusive
                          ? isEn
                            ? 'Top-10'
                            : 'Топ-10'
                          : cos.donateOnly
                            ? '⭐'
                            : t.lockedBadge}
                      </span>
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 overflow-hidden">
        <div className="px-3.5 py-2.5 bg-sky-500/[0.06] border-b border-sky-400/20 flex items-center justify-between gap-2">
          <div className="text-[13px] font-bold text-sky-200 flex items-center gap-2">
            <span className="w-6 h-6 rounded-lg bg-sky-500/15 text-sky-300 flex items-center justify-center shrink-0">
              <Trophy className="w-3.5 h-3.5" />
            </span>
            <span>{t.careerTiersTitle}</span>
          </div>
          <span className="text-xs font-mono-num text-sky-300 font-semibold">
            {state.claimedCareerTierIds.length}/{CAREER_TIERS.length}
          </span>
        </div>
        <div className="p-3.5 grid grid-cols-3 sm:grid-cols-6 gap-1.5">
          {CAREER_TIERS.map((tier) => {
            const reached = state.claimedCareerTierIds.includes(tier.id) || playerNetWorth >= tier.minNetWorth;
            return (
              <div
                key={tier.id}
                className={`rounded-xl px-2 py-2 border text-center font-mono-num ${
                  reached
                    ? 'bg-emerald-950/25 border-emerald-500/40 text-emerald-200'
                    : 'bg-[#070a12] border-slate-800/80 text-slate-500'
                }`}
              >
                <div className="text-base leading-none">{tier.icon}</div>
                <div className="text-[10px] font-bold mt-1 truncate">
                  {formatUsd(tier.minNetWorth, 0)}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="rounded-2xl bg-[#0c101b] border border-slate-800/90 overflow-hidden">
        <button
          type="button"
          onClick={() => setShowAchievements((v) => !v)}
          className="w-full px-3.5 py-2.5 bg-indigo-500/[0.06] hover:bg-indigo-500/[0.1] flex items-center justify-between gap-2 text-left transition"
        >
          <div className="text-[13px] font-bold text-indigo-200 flex items-center gap-2">
            <span className="w-6 h-6 rounded-lg bg-indigo-500/15 text-indigo-300 flex items-center justify-center shrink-0">
              <Award className="w-3.5 h-3.5" />
            </span>
            <span>{t.achTitle}</span>
            <span className="text-xs font-mono-num text-indigo-300/80">
              {unlockedAchCount}/{ACHIEVEMENTS.length}
            </span>
          </div>
          {showAchievements ? (
            <ChevronDown className="w-4 h-4 text-indigo-300 shrink-0" />
          ) : (
            <ChevronRight className="w-4 h-4 text-indigo-300 shrink-0" />
          )}
        </button>
        {showAchievements && (
          <div className="p-3.5 pt-3 border-t border-indigo-400/20 grid grid-cols-1 sm:grid-cols-2 gap-2">
            {ACHIEVEMENTS.map((ach) => {
              const done = Boolean(state.upgrades[`ach_${ach.id}`]);
              return (
                <div
                  key={ach.id}
                  className={`rounded-xl p-3 border flex items-center justify-between gap-2.5 ${
                    done
                      ? 'bg-emerald-950/20 border-emerald-500/35'
                      : 'bg-[#070a12] border-slate-800/80'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <div
                      className={`w-10 h-10 rounded-xl border flex items-center justify-center text-lg shrink-0 ${
                        done
                          ? 'bg-emerald-500/15 border-emerald-400/45 text-emerald-300'
                          : 'bg-slate-900/80 border-slate-800 text-slate-400 grayscale'
                      }`}
                    >
                      {ach.icon || (done ? <Trophy className="w-4 h-4" /> : <Award className="w-4 h-4" />)}
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-white truncate">
                        {isEn ? ach.enTitle : ach.ruTitle}
                      </div>
                      <div className={`text-[11px] ${done ? 'text-emerald-300' : 'text-slate-400'}`}>
                        {done
                          ? isEn
                            ? 'Unlocked ✓'
                            : 'Открыто ✓'
                          : isEn
                            ? 'In progress'
                            : 'В процессе'}
                      </div>
                    </div>
                  </div>
                  <InfoNotePopover
                    title={`${ach.icon || '🏆'} ${isEn ? ach.enTitle : ach.ruTitle}`}
                    badge={
                      done ? (
                        <span className="text-[10px] font-bold text-emerald-300">
                          {isEn ? 'Unlocked ✓' : 'Открыто ✓'}
                        </span>
                      ) : undefined
                    }
                    body={isEn ? ach.enDesc : ach.ruDesc}
                    ariaLabel={isEn ? 'Achievement details' : 'Подробнее о достижении'}
                    tone={done ? 'emerald' : 'amber'}
                  />
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
