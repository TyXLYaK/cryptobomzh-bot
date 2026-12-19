import React from 'react';
import { Check, Crown, Medal, MessageSquare, Sparkles, X } from 'lucide-react';
import { I18N, type SeasonTopRewardTier } from '../../data/gameData';
import type { GameState } from '../../types/game';
import {
  formatUsd,
  getCosmeticDef,
  getMessageFrameDef,
  getSeasonClockState,
} from '../../utils/gameEngine';
import { AvatarDisplay } from '../AvatarDisplay';

export type RewardPreviewModalState =
  | {
      kind: 'tier';
      board: 'players' | 'clans';
      tier: SeasonTopRewardTier;
      selectedCosmeticId: string | null;
      selectedFrameId: string | null;
    }
  | {
      kind: 'cosmetic';
      cosmeticId: string;
    };

export interface SocialRewardPreviewModalProps {
  state: GameState;
  isEn: boolean;
  playerName: string;
  playerInClan: boolean;
  playerClanTag: string;
  seasonClock: ReturnType<typeof getSeasonClockState>;
  previewModal: RewardPreviewModalState;
  setPreviewModal: React.Dispatch<React.SetStateAction<RewardPreviewModalState | null>>;
  onEquipCosmetic: (cosmeticId: string) => void;
  onEquipMessageFrame?: (frameId: string) => void;
  getTierMedalTitle: (tier: SeasonTopRewardTier, board: 'players' | 'clans', seasonNum: number) => string;
}

export const SocialRewardPreviewModal: React.FC<SocialRewardPreviewModalProps> = ({
  state,
  isEn,
  playerName,
  playerInClan,
  playerClanTag,
  seasonClock,
  previewModal,
  setPreviewModal,
  onEquipCosmetic,
  onEquipMessageFrame,
  getTierMedalTitle,
}) => {
  const t = I18N[state.lang];

  return (
    <div
      className="fixed inset-0 z-[70] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      onClick={() => setPreviewModal(null)}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md max-h-[88vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-[#0c101b] border border-slate-700/80 shadow-2xl p-4 space-y-4"
      >
        {/* Mobile Drag Handle */}
        <div className="w-10 h-1 rounded-full bg-slate-700 mx-auto sm:hidden" />

        {previewModal.kind === 'tier' ? (() => {
          const { tier, board, selectedCosmeticId, selectedFrameId } = previewModal;
          const activeCosId = selectedCosmeticId ?? tier.cosmeticIds[0] ?? null;
          const activeFrameId = selectedFrameId ?? tier.messageFrameIds[0] ?? null;
          const activeCos = activeCosId ? getCosmeticDef(activeCosId) : null;
          const activeFrame = activeFrameId ? getMessageFrameDef(activeFrameId) : null;
          const cosUnlocked = activeCos ? state.unlockedCosmetics.includes(activeCos.id) : false;
          const cosEquipped = activeCos ? state.equippedCosmeticId === activeCos.id : false;
          const frameUnlocked = activeFrame
            ? state.unlockedMessageFrames.includes(activeFrame.id)
            : false;
          const frameEquipped = activeFrame
            ? state.equippedMessageFrameId === activeFrame.id
            : false;
          const medalTitle = getTierMedalTitle(tier, board, seasonClock.seasonNumber);

          return (
            <>
              {/* Modal Header */}
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold text-amber-300 font-mono-num">
                    {board === 'players'
                      ? isEn
                        ? `Players Top-10 | Season #${seasonClock.seasonNumber}`
                        : `Личный Топ-10 | Сезон #${seasonClock.seasonNumber}`
                      : isEn
                        ? `Clans Top-10 | Season #${seasonClock.seasonNumber}`
                        : `Кланы Топ-10 | Сезон #${seasonClock.seasonNumber}`}
                  </div>
                  <h3 className="text-base font-extrabold text-white mt-0.5">
                    {tier.icon} {isEn ? tier.enRankLabel : tier.ruRankLabel}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setPreviewModal(null)}
                  aria-label={isEn ? 'Close' : 'Закрыть'}
                  className="min-h-[40px] min-w-[40px] rounded-xl bg-slate-800/90 hover:bg-slate-700 border border-slate-700 flex items-center justify-center text-slate-300 shrink-0 transition"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* 1. Profile Frame Live Showcase */}
              {activeCos && (
                <div className="rounded-2xl bg-[#070a12] border border-slate-800/90 p-3.5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                      <span>{isEn ? 'Profile Frame' : 'Рамка профиля'}</span>
                    </div>
                    {cosUnlocked ? (
                      <button
                        type="button"
                        disabled={cosEquipped}
                        onClick={() => onEquipCosmetic(activeCos.id)}
                        className={`min-h-[30px] px-2.5 rounded-lg text-[11px] font-bold flex items-center gap-1 transition ${
                          cosEquipped
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/35'
                            : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                        }`}
                      >
                        {cosEquipped && <Check className="w-3 h-3" />}
                        <span>{cosEquipped ? t.equippedBadge : t.equipBtn}</span>
                      </button>
                    ) : (
                      <span className="text-[10px] font-semibold text-amber-300/85">
                        {isEn ? 'Exclusive | Not for sale' : 'Эксклюзив | Нельзя купить'}
                      </span>
                    )}
                  </div>

                  {tier.cosmeticIds.length > 1 && (
                    <div className="flex flex-wrap gap-1.5">
                      {tier.cosmeticIds.map((cid) => {
                        const cDef = getCosmeticDef(cid);
                        const selected = cid === activeCos.id;
                        return (
                          <button
                            key={cid}
                            type="button"
                            onClick={() =>
                              setPreviewModal((prev) =>
                                prev && prev.kind === 'tier'
                                  ? { ...prev, selectedCosmeticId: cid }
                                  : prev
                              )
                            }
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition ${
                              selected
                                ? 'bg-amber-500/20 border-amber-400/50 text-amber-100'
                                : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
                            }`}
                          >
                            {cDef.icon} {isEn ? cDef.enTitle : cDef.ruTitle}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* Live Profile Card Mockup */}
                  <div className="rounded-xl bg-gradient-to-br from-slate-900/95 via-[#0b1020] to-slate-950 border border-slate-800 p-3 flex items-center gap-3">
                    <div
                      className={`w-14 h-14 rounded-2xl bg-slate-900 border overflow-hidden flex items-center justify-center shrink-0 ${activeCos.ringClass}`}
                    >
                      <AvatarDisplay
                        avatar={state.avatar}
                        emojiClassName="text-3xl"
                        alt={playerName}
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="text-sm font-extrabold text-white truncate">
                          {playerName}
                        </span>
                        {playerInClan && playerClanTag && (
                          <span
                            className={`text-xs font-extrabold font-mono-num shrink-0 ${activeCos.accentTextClass}`}
                          >
                            [{playerClanTag}]
                          </span>
                        )}
                      </div>
                      <div className={`text-xs font-bold mt-0.5 ${activeCos.accentTextClass}`}>
                        {activeCos.icon} {isEn ? activeCos.enTitle : activeCos.ruTitle}
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5 leading-snug">
                        {isEn ? activeCos.enDesc : activeCos.ruDesc}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* 2. Chat Message Frame Live Showcase */}
              {activeFrame && (
                <div className="rounded-2xl bg-[#070a12] border border-slate-800/90 p-3.5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
                      <MessageSquare className="w-3.5 h-3.5 text-sky-300 shrink-0" />
                      <span>{isEn ? 'Chat Message Frame' : 'Рамка сообщений в чате'}</span>
                    </div>
                    {frameUnlocked && onEquipMessageFrame ? (
                      <button
                        type="button"
                        disabled={frameEquipped}
                        onClick={() => onEquipMessageFrame(activeFrame.id)}
                        className={`min-h-[30px] px-2.5 rounded-lg text-[11px] font-bold flex items-center gap-1 transition ${
                          frameEquipped
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/35'
                            : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                        }`}
                      >
                        {frameEquipped && <Check className="w-3 h-3" />}
                        <span>{frameEquipped ? t.equippedBadge : t.equipBtn}</span>
                      </button>
                    ) : (
                      <span className="text-[10px] font-semibold text-sky-300/85">
                        {activeFrame.icon} {isEn ? activeFrame.enTitle : activeFrame.ruTitle}
                      </span>
                    )}
                  </div>

                  {tier.messageFrameIds.length > 1 && (
                    <div className="flex flex-wrap gap-1.5">
                      {tier.messageFrameIds.map((fid) => {
                        const fDef = getMessageFrameDef(fid);
                        const selected = fid === activeFrame.id;
                        return (
                          <button
                            key={fid}
                            type="button"
                            onClick={() =>
                              setPreviewModal((prev) =>
                                prev && prev.kind === 'tier'
                                  ? { ...prev, selectedFrameId: fid }
                                  : prev
                              )
                            }
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition ${
                              selected
                                ? 'bg-sky-500/20 border-sky-400/50 text-sky-100'
                                : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
                            }`}
                          >
                            {fDef.icon} {isEn ? fDef.enTitle : fDef.ruTitle}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* Two-perspective Chat Mockup (Self & Others) */}
                  <div className="space-y-2.5">
                    <div className="space-y-1">
                      <div className="text-[10px] text-slate-500 px-0.5">
                        {isEn ? 'How you see your message' : 'Как видите вы'}
                      </div>
                      <div className={`rounded-xl border px-3 py-2 text-xs ${activeFrame.selfBubbleClass}`}>
                        <div className="flex items-center justify-between gap-2 text-[11px] mb-0.5">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className={`font-extrabold truncate ${activeFrame.senderClass}`}>
                              {playerName}
                            </span>
                            {activeFrame.badge && (
                              <span className="text-xs shrink-0">{activeFrame.badge}</span>
                            )}
                          </div>
                          <span className="text-[10px] text-slate-400 font-mono-num shrink-0">
                            12:45
                          </span>
                        </div>
                        <div className="text-slate-100 text-xs leading-snug">
                          {board === 'clans'
                            ? isEn
                              ? 'Our clan took the season crown!'
                              : 'Наш клан забрал корону сезона!'
                            : isEn
                              ? 'Closed the trade in profit, heading for #1!'
                              : 'Закрыл сделку в плюс, идём за Топ-1!'}
                        </div>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <div className="text-[10px] text-slate-500 px-0.5">
                        {isEn ? 'How other players see it in chat' : 'Как видят другие игроки'}
                      </div>
                      <div className="flex items-start gap-2">
                        <span
                          className={`w-8 h-8 rounded-lg bg-slate-900 border overflow-hidden flex items-center justify-center shrink-0 mt-0.5 ${
                            activeCos ? activeCos.ringClass : getCosmeticDef(state.equippedCosmeticId).ringClass
                          }`}
                        >
                          <AvatarDisplay
                            avatar={state.avatar}
                            emojiClassName="text-sm"
                            alt={playerName}
                          />
                        </span>
                        <div
                          className={`flex-1 min-w-0 rounded-xl border px-3 py-2 text-xs ${activeFrame.bubbleClass}`}
                        >
                          <div className="flex items-center justify-between gap-2 text-[11px] mb-0.5">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className={`font-extrabold truncate ${activeFrame.senderClass}`}>
                                {playerName}
                              </span>
                              {activeFrame.badge && (
                                <span className="text-xs shrink-0">{activeFrame.badge}</span>
                              )}
                            </div>
                            <span className="text-[10px] text-slate-400 font-mono-num shrink-0">
                              12:45
                            </span>
                          </div>
                          <div className="text-slate-100 text-xs leading-snug">
                            {isEn
                              ? 'See you at the top of the leaderboard!'
                              : 'Увидимся на вершине сезонного топа!'}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* 3. Eternal Medal + Cash / Clan XP Summary */}
              <div className="rounded-2xl bg-[#070a12] border border-slate-800/90 p-3.5 space-y-2.5">
                <div className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
                  <Medal className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                  <span>{isEn ? 'Eternal Medal & Payout' : 'Вечная медаль и бонусы'}</span>
                </div>

                <div className="rounded-xl bg-amber-950/20 border border-amber-500/35 p-2.5 flex items-center gap-3">
                  <div
                    className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${
                      tier.minRank === 1
                        ? 'bg-gradient-to-br from-amber-400/25 to-yellow-700/20 border-amber-400/50 text-amber-300'
                        : tier.minRank <= 3
                          ? 'bg-gradient-to-br from-slate-300/20 to-slate-700/20 border-slate-400/45 text-slate-200'
                          : 'bg-gradient-to-br from-orange-500/20 to-amber-900/20 border-orange-400/40 text-orange-300'
                    }`}
                  >
                    {tier.minRank === 1 ? <Crown className="w-5 h-5" /> : <Medal className="w-5 h-5" />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-bold text-white truncate">{medalTitle}</div>
                    <div className="text-[11px] text-amber-200/90 font-mono-num">
                      S{seasonClock.seasonNumber} | #{tier.minRank}
                      {tier.maxRank > tier.minRank ? `–${tier.maxRank}` : ''} |{' '}
                      {isEn ? 'Forever in profile' : 'Навсегда в профиле'}
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 text-xs font-mono-num pt-0.5">
                  <span className="text-slate-400">
                    {isEn ? 'Season payout' : 'Награда в конце сезона'}
                  </span>
                  <div className="flex items-center gap-2 font-extrabold">
                    <span className="text-emerald-400">+{formatUsd(tier.cashReward, 0)}</span>
                    {tier.clanXpReward ? (
                      <span className="text-sky-300">+{tier.clanXpReward} XP</span>
                    ) : null}
                  </div>
                </div>
              </div>

              <p className="text-[11px] text-slate-400 leading-relaxed text-center">
                {board === 'players'
                  ? isEn
                    ? `Awarded automatically when Season #${seasonClock.seasonNumber} ends if you finish in ${tier.enRankLabel}.`
                    : `Начислится автоматически по итогам Сезона #${seasonClock.seasonNumber} за финиш в «${tier.ruRankLabel}».`
                  : isEn
                    ? `Awarded to every member of a clan that finishes in ${tier.enRankLabel} of Season #${seasonClock.seasonNumber}.`
                    : `Получит каждый участник клана, завершившего Сезон #${seasonClock.seasonNumber} в «${tier.ruRankLabel}».`}
              </p>

              <button
                type="button"
                onClick={() => setPreviewModal(null)}
                className="w-full min-h-[44px] rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold transition"
              >
                {isEn ? 'Close' : 'Закрыть'}
              </button>
            </>
          );
        })() : (() => {
          const cos = getCosmeticDef(previewModal.cosmeticId);
          const unlocked = state.unlockedCosmetics.includes(cos.id);
          const equipped = state.equippedCosmeticId === cos.id;
          return (
            <>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold text-amber-300">
                    {cos.seasonExclusive
                      ? isEn
                        ? 'Season Top-10 Exclusive'
                        : 'Эксклюзив Топ-10 сезона'
                      : cos.donateOnly
                        ? isEn
                          ? 'Premium Frame ⭐'
                          : 'Премиум-рамка ⭐'
                        : isEn
                          ? 'Profile Frame'
                          : 'Рамка профиля'}
                  </div>
                  <h3 className={`text-base font-extrabold mt-0.5 ${cos.accentTextClass}`}>
                    {cos.icon} {isEn ? cos.enTitle : cos.ruTitle}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setPreviewModal(null)}
                  aria-label={isEn ? 'Close' : 'Закрыть'}
                  className="min-h-[40px] min-w-[40px] rounded-xl bg-slate-800/90 hover:bg-slate-700 border border-slate-700 flex items-center justify-center text-slate-300 shrink-0 transition"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="rounded-2xl bg-[#070a12] border border-slate-800/90 p-4 flex items-center gap-3.5">
                <div
                  className={`w-16 h-16 rounded-2xl bg-slate-900 border overflow-hidden flex items-center justify-center shrink-0 ${cos.ringClass}`}
                >
                  <AvatarDisplay
                    avatar={state.avatar}
                    emojiClassName="text-3xl"
                    alt={playerName}
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="text-sm font-extrabold text-white truncate">
                      {playerName}
                    </span>
                    {playerInClan && playerClanTag && (
                      <span className={`text-xs font-extrabold font-mono-num shrink-0 ${cos.accentTextClass}`}>
                        [{playerClanTag}]
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                    {isEn ? cos.enDesc : cos.ruDesc}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {unlocked && (
                  <button
                    type="button"
                    disabled={equipped}
                    onClick={() => onEquipCosmetic(cos.id)}
                    className={`flex-1 min-h-[44px] rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition ${
                      equipped
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/35'
                        : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                    }`}
                  >
                    {equipped && <Check className="w-4 h-4" />}
                    <span>{equipped ? t.equippedBadge : t.equipBtn}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setPreviewModal(null)}
                  className="flex-1 min-h-[44px] rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold transition"
                >
                  {isEn ? 'Close' : 'Закрыть'}
                </button>
              </div>
            </>
          );
        })()}
      </div>
    </div>
  );
};
