import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Compass,
  Crown,
  Eye,
  EyeOff,
  Flame,
  Gamepad2,
  HelpCircle,
  ImageDown,
  Lock,
  Pencil,
  Settings,
  Share2,
  Shield,
  Sparkles,
  Star,
  Trophy,
  Wallet,
  X,
} from 'lucide-react';
import { PREMIUM_AVATARS } from '../../core/donate';
import { DEFAULT_NAME_STYLE_ID, getNameStyleClass, NAME_STYLES } from '../../core/nameStyles';
import {
  getHighestPrestigeTier,
  getOwnedPrestigeTiers,
  getPrestigeGameplayBonuses,
  PRESTIGE_TIERS,
} from '../../core/prestige';
import { ACHIEVEMENTS, AVATARS, CARS, COSMETICS, HOUSING, I18N, MESSAGE_FRAMES } from '../../data/gameData';
import type { Coin, GameState } from '../../types/game';
import {
  formatUsd,
  getCareerProgress,
  getCosmeticDef,
  getLeagueProgress,
  getMessageFrameDef,
  getNetWorth,
  getPlayerClanRole,
  getPlayerSyndicateInfo,
  getSeasonClockState,
  getSeasonLeaderboard,
  getSeasonPoints,
  getSeasonRoiPct,
  hasClan,
} from '../../utils/gameEngine';
import { useClockMs } from '../../utils/clockStore';
import { computeTraderStats } from '../../utils/traderStats';
import { AvatarDisplay } from '../AvatarDisplay';
import { EquityCurveCard } from '../EquityCurveCard';
import { MedalHudIcon } from '../HudIcons';
import { RankPill } from '../RankBadge';
import { InfoNotePopover } from '../InfoNotePopover';

interface ProfileCardModalProps {
  open: boolean;
  state: GameState;
  coins: Coin[];
  playerName: string;
  nowMs?: number;
  tgActive: boolean;
  hasOnlineSession?: boolean;
  nicknameChangesLeft?: number;
  tournamentWins?: number;
  tournamentPodiums?: number;
  onClose: () => void;
  onSelectAvatar: (av: string) => void;
  onEquipCosmetic?: (cosmeticId: string) => void;
  onEquipMessageFrame?: (frameId: string) => void;
  onEquipNameStyle?: (styleId: string) => void;
  onToggleProfileHidden: () => void;
  onShare: () => void;
  onShareCardResult?: (status: 'shared' | 'downloaded' | 'error') => void;
  onOpenDonate?: () => void;
  onOpenChangeNickname?: () => void;
  onOpenRoadmap?: () => void;
  onOpenPortfolio?: () => void;
  onOpenHelp?: () => void;
  onOpenSettings?: () => void;
}

export const ProfileCardModal: React.FC<ProfileCardModalProps> = ({
  open,
  state,
  coins,
  playerName,
  nowMs: propNowMs,
  tgActive,
  hasOnlineSession,
  nicknameChangesLeft = 1,
  tournamentWins = 0,
  tournamentPodiums = 0,
  onClose,
  onSelectAvatar,
  onEquipCosmetic,
  onEquipMessageFrame,
  onEquipNameStyle,
  onToggleProfileHidden,
  onShare,
  onShareCardResult,
  onOpenDonate,
  onOpenChangeNickname,
  onOpenRoadmap,
  onOpenPortfolio,
  onOpenHelp,
  onOpenSettings,
}) => {
  const clockNowMs = useClockMs(15_000, open && propNowMs === undefined);
  const nowMs = propNowMs ?? clockNowMs;
  const [profileTab, setProfileTab] = useState<'overview' | 'stats' | 'trophies'>('overview');
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [customizeTab, setCustomizeTab] = useState<'avatar' | 'frame' | 'name' | 'message'>('avatar');
  const [draftAvatar, setDraftAvatar] = useState(state.avatar);
  const [draftCosmeticId, setDraftCosmeticId] = useState(state.equippedCosmeticId);
  const [draftMessageFrameId, setDraftMessageFrameId] = useState(state.equippedMessageFrameId);
  const [draftNameStyleId, setDraftNameStyleId] = useState(
    state.equippedNameStyleId || DEFAULT_NAME_STYLE_ID
  );
  const [cardBusy, setCardBusy] = useState(false);

  useEffect(() => {
    if (!open) {
      setCustomizeOpen(false);
    } else {
      setProfileTab('overview');
    }
  }, [open]);

  const openCustomizeOverlay = () => {
    setDraftAvatar(state.avatar);
    setDraftCosmeticId(state.equippedCosmeticId);
    setDraftMessageFrameId(state.equippedMessageFrameId);
    setDraftNameStyleId(state.equippedNameStyleId || DEFAULT_NAME_STYLE_ID);
    setCustomizeTab('avatar');
    setCustomizeOpen(true);
  };

  const handleSaveCustomization = () => {
    if (draftAvatar !== state.avatar) {
      onSelectAvatar(draftAvatar);
    }
    if (draftCosmeticId !== state.equippedCosmeticId && onEquipCosmetic) {
      onEquipCosmetic(draftCosmeticId);
    }
    if (draftMessageFrameId !== state.equippedMessageFrameId && onEquipMessageFrame) {
      onEquipMessageFrame(draftMessageFrameId);
    }
    if (
      draftNameStyleId !== (state.equippedNameStyleId || DEFAULT_NAME_STYLE_ID) &&
      onEquipNameStyle
    ) {
      onEquipNameStyle(draftNameStyleId);
    }
    setCustomizeOpen(false);
  };

  if (!open) return null;

  const t = I18N[state.lang];
  const isEn = state.lang === 'en';
  const netWorth = getNetWorth(state, coins);
  const career = getCareerProgress(netWorth);
  const cosmetic = getCosmeticDef(state.equippedCosmeticId);
  const syndicate = getPlayerSyndicateInfo(state);
  const inClan = hasClan(state);
  const clanRole = getPlayerClanRole(state);
  const seasonClock = getSeasonClockState(nowMs);
  const seasonPts = getSeasonPoints(state, netWorth);
  const seasonRoi = getSeasonRoiPct(state, netWorth);
  const league = getLeagueProgress(seasonPts);
  const seasonBoard = getSeasonLeaderboard(state, netWorth, playerName, nowMs);
  const seasonRank = Math.max(1, seasonBoard.findIndex((r) => r.isPlayer) + 1);
  const achDone = ACHIEVEMENTS.filter((a) => Boolean(state.upgrades[`ach_${a.id}`])).length;
  const activeHome = HOUSING.find((h) => h.id === state.housingId) || HOUSING[0];
  const activeCar = CARS.find((c) => c.id === state.carId) || CARS[0];
  const traderStats = computeTraderStats(state.tradeHistory);
  const highestPrestige = getHighestPrestigeTier(state);
  const ownedPrestigeTiers = getOwnedPrestigeTiers(state);
  const prestigeBonuses = getPrestigeGameplayBonuses(state);
  const prestigeAuraClass = !highestPrestige
    ? 'bg-[#070a12] border-slate-800/85'
    : highestPrestige.tier >= 5
      ? 'bg-gradient-to-br from-amber-500/18 via-[#0c101b] to-yellow-500/12 border-amber-300/65 shadow-[0_0_24px_rgba(251,191,36,0.18)]'
      : highestPrestige.tier === 4
        ? 'bg-gradient-to-br from-emerald-500/16 via-[#0c101b] to-teal-500/10 border-emerald-400/55 shadow-[0_0_20px_rgba(16,185,129,0.16)]'
        : highestPrestige.tier === 3
          ? 'bg-gradient-to-br from-indigo-500/16 via-[#0c101b] to-purple-500/10 border-indigo-400/55 shadow-[0_0_20px_rgba(129,140,248,0.16)]'
          : highestPrestige.tier === 2
            ? 'bg-gradient-to-br from-sky-500/15 via-[#0c101b] to-cyan-500/10 border-sky-400/50 shadow-[0_0_18px_rgba(56,189,248,0.14)]'
            : 'bg-gradient-to-br from-amber-500/12 via-[#0c101b] to-[#070a12] border-amber-400/45 shadow-[0_0_16px_rgba(245,158,11,0.12)]';

  return (
    <div
      onClick={(e) => e.target === e.currentTarget && onClose()}
      className="fixed inset-0 z-[70] bg-[#070910] sm:bg-black/75 sm:backdrop-blur-sm flex items-stretch sm:items-center justify-center p-0 sm:p-4"
    >
      <div className="w-full h-[100dvh] sm:h-auto sm:max-h-[90vh] sm:max-w-lg sm:rounded-2xl bg-[#0b0f1a] sm:border sm:border-slate-700/90 flex flex-col overflow-hidden screen-enter">
        {/* Slim Sticky Top App Bar (full-screen tab feel on mobile) */}
        <div className="px-3 py-2 pt-[max(0.5rem,env(safe-area-inset-top))] bg-[#070a12] border-b border-slate-800/90 flex items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="flex items-center gap-1.5 min-w-0 py-1 pr-2 rounded-lg text-slate-200 hover:text-white active:scale-95 transition"
          >
            <ArrowLeft className="w-4 h-4 text-emerald-400 shrink-0" />
            <span className="font-extrabold text-sm text-white truncate">
              {isEn ? 'Profile' : 'Профиль'}
            </span>
          </button>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              disabled={cardBusy}
              onClick={async () => {
                if (cardBusy) return;
                setCardBusy(true);
                try {
                  const { shareOrDownloadProfileCard } = await import('../../utils/shareCard');
                  const status = await shareOrDownloadProfileCard({
                    lang: state.lang,
                    playerName,
                    clanTag: inClan ? syndicate.tag : null,
                    avatar: state.avatar,
                    careerTitle: isEn ? career.current.enTitle : career.current.ruTitle,
                    leagueTitle: isEn ? league.current.enTitle : league.current.ruTitle,
                    prestigeTitle: highestPrestige
                      ? isEn
                        ? highestPrestige.enTitle
                        : highestPrestige.ruTitle
                      : null,
                    seasonNumber: seasonClock.seasonNumber,
                    seasonRank,
                    netWorth,
                    seasonRoiPct: seasonRoi,
                    bestTradeUsd: Math.max(0, Number(traderStats.bestTrade?.pnlUsd || 0)),
                    day: state.day,
                    streak: state.loginStreak,
                    housingName: isEn ? activeHome.enName : activeHome.ruName,
                    carName: isEn ? activeCar.enName : activeCar.ruName,
                  });
                  onShareCardResult?.(status);
                } finally {
                  setCardBusy(false);
                }
              }}
              title={isEn ? 'Share PNG card' : 'Карточка PNG'}
              className="h-8 px-2 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/35 disabled:opacity-60 border border-emerald-400/40 text-emerald-100 text-[11px] font-bold flex items-center gap-1 transition whitespace-nowrap"
            >
              <ImageDown className="w-3.5 h-3.5" />
              <span>PNG</span>
            </button>
            <button
              type="button"
              onClick={onShare}
              title={t.shareBtn}
              className="h-8 px-2.5 rounded-lg bg-indigo-600/25 hover:bg-indigo-600/35 border border-indigo-400/40 text-indigo-100 text-[11px] font-bold flex items-center gap-1.5 transition whitespace-nowrap"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span className="hidden min-[380px]:inline">{t.shareBtn}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label={isEn ? 'Close' : 'Закрыть'}
              className="hidden sm:flex w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 items-center justify-center"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Slim Sticky 3-Tab Underline Switcher */}
        <div className="px-2 bg-[#090d17] border-b border-slate-800/90 shrink-0">
          <div className="grid grid-cols-3">
            {(
              [
                { id: 'overview', label: isEn ? 'Overview' : 'Обзор' },
                { id: 'stats', label: isEn ? 'Stats' : 'Статистика' },
                { id: 'trophies', label: isEn ? `Awards (${achDone})` : `Награды (${achDone})` },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setProfileTab(item.id)}
                className={`relative h-9 px-2 text-xs font-extrabold transition whitespace-nowrap rounded-t-lg ${
                  profileTab === item.id
                    ? 'text-white bg-white/[0.055] after:absolute after:inset-x-2.5 after:bottom-0 after:h-[2.5px] after:rounded-full after:bg-emerald-400'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        <div className="p-3 sm:p-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] space-y-2.5 overflow-y-auto custom-scroll flex-1">
          {profileTab === 'overview' && (
            <>
              {/* Compact Identity Card with Prestige Aura */}
              <div className={`rounded-xl border p-2.5 flex items-center gap-3 transition ${prestigeAuraClass}`}>
                <button
                  type="button"
                  onClick={openCustomizeOverlay}
                  title={isEn ? 'Customize avatar & frames' : 'Настроить аватар и рамки'}
                  className={`relative w-12 h-12 rounded-xl bg-slate-900 border flex items-center justify-center shrink-0 hover:scale-[1.03] active:scale-95 transition ${cosmetic.ringClass}`}
                >
                  <span className="w-full h-full rounded-[inherit] overflow-hidden block">
                    <AvatarDisplay avatar={state.avatar} emojiClassName="text-2xl" alt={playerName} />
                  </span>
                  <span className="absolute -bottom-1 -right-1 w-4.5 h-4.5 rounded-full bg-emerald-500 border border-slate-950 flex items-center justify-center text-slate-950 z-10 shadow">
                    <Pencil className="w-2.5 h-2.5" />
                  </span>
                </button>

                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className={`text-sm font-extrabold truncate ${getNameStyleClass(state.equippedNameStyleId)}`}>
                      {playerName}
                    </span>
                    {highestPrestige && (
                      <span
                        title={isEn ? highestPrestige.enTitle : highestPrestige.ruTitle}
                        className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-black/35 border ${highestPrestige.borderClass} text-[10px] font-extrabold shrink-0 ${highestPrestige.accentClass}`}
                      >
                        <Crown className="w-2.5 h-2.5 shrink-0" />
                        <span>T{highestPrestige.tier}</span>
                      </span>
                    )}
                    {inClan && syndicate.tag && (
                      <span className={`text-[11px] font-extrabold font-mono-num shrink-0 ${cosmetic.accentTextClass}`}>
                        [{syndicate.tag}]
                      </span>
                    )}
                    {onOpenChangeNickname && (
                      <button
                        type="button"
                        onClick={onOpenChangeNickname}
                        title={
                          hasOnlineSession && nicknameChangesLeft <= 0
                            ? isEn
                              ? 'Nickname already changed (1/1)'
                              : 'Никнейм уже изменён (1/1)'
                            : isEn
                              ? 'Change nickname (1 time)'
                              : 'Сменить никнейм (1 раз)'
                        }
                        className={`w-6 h-6 rounded-md border flex items-center justify-center shrink-0 transition ${
                          hasOnlineSession && nicknameChangesLeft <= 0
                            ? 'bg-slate-900/70 border-slate-800 text-slate-500'
                            : 'bg-slate-800/90 hover:bg-slate-700 border-slate-700 text-amber-300'
                        }`}
                      >
                        {hasOnlineSession && nicknameChangesLeft <= 0 ? (
                          <Lock className="w-2.5 h-2.5" />
                        ) : (
                          <Pencil className="w-2.5 h-2.5" />
                        )}
                      </button>
                    )}
                  </div>
                  <div className="text-[11.5px] text-slate-300 truncate">
                    {career.current.icon} {isEn ? career.current.enTitle : career.current.ruTitle}
                    <span className="mx-1 text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
                    {league.current.icon} {isEn ? league.current.enTitle : league.current.ruTitle}
                  </div>
                  <div className="text-[10.5px] text-slate-400 font-mono-num truncate">
                    {t.dayLabel} {state.day}
                    <span className="mx-1 text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
                    {highestPrestige ? (
                      <span className={highestPrestige.accentClass}>
                        {highestPrestige.icon} {isEn ? highestPrestige.enTitle : highestPrestige.ruTitle}
                      </span>
                    ) : (
                      <>
                        {cosmetic.icon} {isEn ? cosmetic.enTitle : cosmetic.ruTitle}
                      </>
                    )}
                    {tgActive ? ' | Telegram' : ''}
                  </div>
                </div>
              </div>

              {/* Quick Character Hub Shortcuts */}
              {(onOpenRoadmap || onOpenPortfolio || onOpenHelp || onOpenSettings) && (
                <div className="grid grid-cols-4 gap-1.5">
                  {onOpenRoadmap && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenRoadmap();
                      }}
                      className="min-h-[38px] px-1.5 py-1 rounded-xl bg-[#070a12] hover:bg-slate-800/90 border border-slate-800/90 text-slate-200 flex items-center justify-center gap-1 text-[11px] font-bold transition active:scale-95 whitespace-nowrap"
                    >
                      <Compass className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      <span className="truncate">{isEn ? 'Path' : 'Путь'}</span>
                    </button>
                  )}
                  {onOpenPortfolio && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenPortfolio();
                      }}
                      className="min-h-[38px] px-1.5 py-1 rounded-xl bg-[#070a12] hover:bg-slate-800/90 border border-slate-800/90 text-slate-200 flex items-center justify-center gap-1 text-[11px] font-bold transition active:scale-95 whitespace-nowrap"
                    >
                      <Wallet className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                      <span className="truncate">{isEn ? 'Assets' : 'Активы'}</span>
                    </button>
                  )}
                  {onOpenHelp && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenHelp();
                      }}
                      className="min-h-[38px] px-1.5 py-1 rounded-xl bg-[#070a12] hover:bg-slate-800/90 border border-slate-800/90 text-slate-200 flex items-center justify-center gap-1 text-[11px] font-bold transition active:scale-95 whitespace-nowrap"
                    >
                      <HelpCircle className="w-3.5 h-3.5 text-sky-300 shrink-0" />
                      <span className="truncate">{isEn ? 'Help' : 'Помощь'}</span>
                    </button>
                  )}
                  {onOpenSettings && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenSettings();
                      }}
                      className="min-h-[38px] px-1.5 py-1 rounded-xl bg-[#070a12] hover:bg-slate-800/90 border border-slate-800/90 text-slate-200 flex items-center justify-center gap-1 text-[11px] font-bold transition active:scale-95 whitespace-nowrap"
                    >
                      <Settings className="w-3.5 h-3.5 text-slate-300 shrink-0" />
                      <span className="truncate">{isEn ? 'Prefs' : 'Опции'}</span>
                    </button>
                  )}
                </div>
              )}

              {/* Core Stats 2x2 Grid (compact so entire Overview fits on 1 mobile screen) */}
              <div className="grid grid-cols-2 gap-2 font-mono-num">
                <div className="rounded-xl bg-[#070a12] border border-slate-800/80 p-2.5 space-y-0.5">
                  <div className="text-[10.5px] text-slate-400">{t.netWorthLabel}</div>
                  <div className="text-sm sm:text-base font-extrabold text-emerald-400">{formatUsd(netWorth, 0)}</div>
                  <div className="text-[10.5px] text-slate-400">
                    {isEn ? 'Peak:' : 'Пик:'}{' '}
                    <span className="text-slate-200">{formatUsd(state.peakNetWorth, 0)}</span>
                  </div>
                </div>

                <div className="rounded-xl bg-[#070a12] border border-slate-800/80 p-2.5 space-y-0.5">
                  <div className="text-[10.5px] text-slate-400">
                    {isEn ? `Season ${seasonClock.seasonNumber}` : `Сезон ${seasonClock.seasonNumber}`}
                  </div>
                  <div className="text-sm sm:text-base font-extrabold text-sky-300 flex items-center gap-1.5 flex-wrap">
                    <RankPill rank={seasonRank} />
                    <span className="text-slate-400/90 font-semibold text-xs select-none" aria-hidden="true">|</span>
                    <span>{seasonPts.toLocaleString('en-US')}</span>
                  </div>
                  <div className={`text-[10.5px] font-semibold ${seasonRoi >= 0 ? 'text-emerald-300' : 'text-rose-400'}`}>
                    ROI {seasonRoi >= 0 ? '+' : ''}
                    {seasonRoi}%
                  </div>
                </div>

                <div className="rounded-xl bg-[#070a12] border border-slate-800/80 p-2.5 space-y-0.5">
                  <div className="text-[10.5px] text-slate-400">{isEn ? 'Trading' : 'Торговля'}</div>
                  <div className="text-sm sm:text-base font-extrabold text-white">
                    {state.stats.tradesCount}{' '}
                    <span className="text-xs font-semibold text-slate-400">{isEn ? 'trades' : 'сд.'}</span>
                  </div>
                  <div className="text-[10.5px] text-slate-400">
                    {traderStats.closedCount > 0 ? (
                      <>
                        WR <span className="text-emerald-300 font-bold">{traderStats.winRatePct}%</span> | P2P{' '}
                        {state.stats.p2pDealsCount}
                      </>
                    ) : (
                      <>
                        {isEn ? 'Fut:' : 'Фьюч:'} {state.stats.futuresOpened} | P2P {state.stats.p2pDealsCount}
                      </>
                    )}
                  </div>
                </div>

                <div className="rounded-xl bg-[#070a12] border border-slate-800/80 p-2.5 space-y-0.5">
                  <div className="text-[10.5px] text-slate-400">{isEn ? 'Progress' : 'Прогресс'}</div>
                  <div className="text-sm sm:text-base font-extrabold text-amber-300">
                    {achDone}/{ACHIEVEMENTS.length}{' '}
                    <span className="text-xs font-semibold text-slate-400">{isEn ? 'ach.' : 'дост.'}</span>
                  </div>
                  <div className="flex items-center gap-2 text-[10.5px] text-slate-400 font-mono-num">
                    <span className="inline-flex items-center gap-1">
                      <MedalHudIcon className="w-3.5 h-3.5 shrink-0" />
                      <span>{state.seasonMedals.length}</span>
                    </span>
                    <span className="text-slate-400/90 font-semibold select-none" aria-hidden="true">|</span>
                    <span className="inline-flex items-center gap-1">
                      <Flame className="w-3 h-3 text-orange-400 shrink-0" />
                      <span>
                        {state.loginStreak}
                        {isEn ? 'd' : 'д'}
                      </span>
                    </span>
                  </div>
                </div>
              </div>

              {/* Compact Visual Asset Cards (Clan, Housing, Car) */}
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-xl bg-[#070a12] border border-slate-800/80 p-2 text-center space-y-0.5">
                  <div className="h-5 flex items-center justify-center text-base leading-none">
                    {inClan ? syndicate.icon : <Shield className="w-4 h-4 text-sky-400" />}
                  </div>
                  <div className="text-[10px] text-slate-400">{t.navClan}</div>
                  <div className="text-[11px] font-bold text-white truncate">
                    {inClan ? `[${syndicate.tag}]` : isEn ? 'None' : 'Нет'}
                  </div>
                  <div className="text-[9.5px] text-slate-500 truncate">
                    {inClan ? (isEn ? clanRole.en : clanRole.ru) : isEn ? 'Free agent' : 'Свободный'}
                  </div>
                </div>

                <div className="rounded-xl bg-[#070a12] border border-slate-800/80 p-2 text-center space-y-0.5">
                  <div className="text-base leading-none">{activeHome.icon}</div>
                  <div className="text-[10px] text-slate-400">{t.housingTitle}</div>
                  <div className="text-[11px] font-bold text-white leading-tight line-clamp-2">
                    {isEn ? activeHome.enName : activeHome.ruName}
                  </div>
                </div>

                <div className="rounded-xl bg-[#070a12] border border-slate-800/80 p-2 text-center space-y-0.5">
                  <div className="text-base leading-none">{activeCar.icon}</div>
                  <div className="text-[10px] text-slate-400">{t.carsTitle}</div>
                  <div className="text-[11px] font-bold text-white leading-tight line-clamp-2">
                    {isEn ? activeCar.enName : activeCar.ruName}
                  </div>
                </div>
              </div>

              {/* Compact Privacy Toggle */}
              <div className="rounded-xl bg-[#070a12] border border-slate-800/90 px-3 py-2.5">
                <button
                  type="button"
                  role="switch"
                  aria-checked={state.profileHidden}
                  onClick={onToggleProfileHidden}
                  className="w-full flex items-center justify-between gap-3 text-left"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    {state.profileHidden ? (
                      <EyeOff className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                    ) : (
                      <Eye className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    )}
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-white">
                        {isEn ? 'Hide profile from others' : 'Скрыть профиль от других'}
                      </div>
                      <p className="text-[11px] text-slate-400 leading-snug mt-0.5">
                        {state.profileHidden
                          ? isEn
                            ? 'Shown as "Hidden Trader" in rankings & clan.'
                            : 'В рейтингах и клане виден как «Скрытый трейдер».'
                          : isEn
                            ? 'Visible to other players in Top & clan.'
                            : 'Другие игроки видят твой ник, лигу и статистику.'}
                      </p>
                    </div>
                  </div>

                  <span
                    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors ${
                      state.profileHidden
                        ? 'bg-amber-500/30 border-amber-400/60'
                        : 'bg-slate-800 border-slate-700'
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 rounded-full transition-transform ${
                        state.profileHidden ? 'translate-x-5 bg-amber-300' : 'translate-x-1 bg-slate-400'
                      }`}
                    />
                  </span>
                </button>
              </div>
            </>
          )}

          {profileTab === 'stats' && (
            <>
              <EquityCurveCard
                tradeHistory={state.tradeHistory}
                netWorth={netWorth}
                peakNetWorth={state.peakNetWorth}
                lang={state.lang}
              />

              {/* Trader Statistics Card */}
              <div className="rounded-xl bg-[#070a12] border border-slate-800/90 overflow-hidden">
                <div className="px-3 py-2 bg-emerald-500/[0.06] border-b border-emerald-400/20 flex items-center justify-between gap-2">
                  <span className="text-[12.5px] font-bold text-emerald-200">
                    {isEn ? 'Trader Analytics' : 'Статистика трейдера'}
                  </span>
                  <span className="text-[11px] font-mono-num text-slate-400">
                    {isEn ? `Last ${traderStats.closedCount} closed` : `Посл. ${traderStats.closedCount} закр.`}
                  </span>
                </div>

                <div className="p-3 space-y-2.5">
                  {traderStats.closedCount > 0 ? (
                    <>
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px] font-mono-num">
                          <span className="text-emerald-300 font-bold">
                            {isEn ? 'Winrate' : 'Винрейт'} {traderStats.winRatePct}% ({traderStats.wins}W / {traderStats.losses}L)
                          </span>
                          <span
                            className={`font-extrabold ${
                              traderStats.totalPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
                            }`}
                          >
                            {traderStats.totalPnl >= 0 ? '+' : ''}
                            {formatUsd(traderStats.totalPnl)}
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-rose-500/35 overflow-hidden">
                          <div
                            className="h-full bg-emerald-400 transition-[width]"
                            style={{ width: `${Math.max(4, Math.min(100, traderStats.winRatePct))}%` }}
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-2 pt-1 font-mono-num text-center">
                        <div className="rounded-lg bg-slate-900/70 border border-slate-800/80 py-2 px-1.5">
                          <div className="text-[10px] text-slate-400">{isEn ? 'Best' : 'Лучшая'}</div>
                          <div className="text-xs font-extrabold text-emerald-400 mt-0.5">
                            {traderStats.bestTrade && (traderStats.bestTrade.pnlUsd ?? 0) >= 0 ? '+' : ''}
                            {formatUsd(traderStats.bestTrade?.pnlUsd ?? 0)}
                          </div>
                          <div className="text-[10px] text-slate-500">{traderStats.bestTrade?.coinId || '—'}</div>
                        </div>

                        <div className="rounded-lg bg-slate-900/70 border border-slate-800/80 py-2 px-1.5">
                          <div className="text-[10px] text-slate-400">{isEn ? 'Worst' : 'Худшая'}</div>
                          <div
                            className={`text-xs font-extrabold mt-0.5 ${
                              (traderStats.worstTrade?.pnlUsd ?? 0) < 0 ? 'text-rose-400' : 'text-slate-300'
                            }`}
                          >
                            {(traderStats.worstTrade?.pnlUsd ?? 0) > 0 ? '+' : ''}
                            {formatUsd(traderStats.worstTrade?.pnlUsd ?? 0)}
                          </div>
                          <div className="text-[10px] text-slate-500">{traderStats.worstTrade?.coinId || '—'}</div>
                        </div>

                        <div className="rounded-lg bg-slate-900/70 border border-slate-800/80 py-2 px-1.5">
                          <div className="text-[10px] text-slate-400">{isEn ? 'Avg PnL' : 'Средняя'}</div>
                          <div
                            className={`text-xs font-extrabold mt-0.5 ${
                              traderStats.avgPnl >= 0 ? 'text-emerald-300' : 'text-rose-400'
                            }`}
                          >
                            {traderStats.avgPnl >= 0 ? '+' : ''}
                            {formatUsd(traderStats.avgPnl)}
                          </div>
                          <div className="text-[10px] text-slate-500">
                            {state.stats.tradesCount} {isEn ? 'tot.' : 'всего'}
                          </div>
                        </div>
                      </div>
                    </>
                  ) : (
                    <div className="text-xs text-slate-400 py-2 text-center">
                      {isEn
                        ? 'Close your first profitable or losing trade to see winrate & PnL stats.'
                        : 'Закрой первую сделку на Бирже, чтобы увидеть винрейт и статистику PnL.'}
                    </div>
                  )}

                  <div className="pt-2 border-t border-slate-800/70 flex items-center justify-between text-[11px] font-mono-num text-slate-400">
                    <span>
                      {isEn ? 'Spot/All:' : 'Сделок:'} <strong className="text-white">{state.stats.tradesCount}</strong>
                    </span>
                    <span>
                      {isEn ? 'Futures:' : 'Фьючерсы:'} <strong className="text-white">{state.stats.futuresOpened}</strong>
                    </span>
                    <span>
                      P2P: <strong className="text-white">{state.stats.p2pDealsCount}</strong>
                    </span>
                  </div>
                </div>
              </div>

              {/* Mini-Games Card */}
              <div className="rounded-xl bg-[#070a12] border border-slate-800/90 overflow-hidden">
                <div className="px-3 py-2 bg-indigo-500/[0.06] border-b border-indigo-400/20 flex items-center justify-between gap-2">
                  <span className="text-[12.5px] font-bold text-indigo-200 flex items-center gap-1.5">
                    <Gamepad2 className="w-3.5 h-3.5 text-indigo-300" />
                    <span>{isEn ? 'Mini-Games' : 'Мини-игры'}</span>
                  </span>
                  <span className="text-[11px] font-mono-num text-amber-300 font-bold flex items-center gap-1">
                    <Trophy className="w-3 h-3" />
                    <span>
                      {isEn ? 'Tournaments:' : 'Турниры:'} {tournamentWins}
                      {tournamentPodiums > 0 ? ` · 🏅${tournamentPodiums}` : ''}
                    </span>
                  </span>
                </div>

                {(() => {
                  const fmtWr = (wins: number, games: number) =>
                    games > 0 ? `${Math.min(100, Math.round((wins / games) * 100))}%` : '—';
                  const rWins = Math.max(0, Math.floor(Number(state.stats.raceWins) || 0));
                  const rGames = Math.max(rWins, Math.floor(Number(state.stats.raceGames) || 0));
                  const rPodiums = Math.max(rWins, Math.floor(Number(state.stats.racePodiums) || 0));
                  const mWins = Math.max(0, Math.floor(Number(state.stats.mafiaWins) || 0));
                  const mGames = Math.max(mWins, Math.floor(Number(state.stats.mafiaGames) || 0));
                  const bWins = Math.max(0, Math.floor(Number(state.stats.battleshipWins) || 0));
                  const bGames = Math.max(bWins, Math.floor(Number(state.stats.battleshipGames) || 0));
                  const bBotWins = Math.max(0, Math.floor(Number(state.stats.battleshipBotWins) || 0));

                  return (
                    <div className="p-2.5 grid grid-cols-3 gap-2 font-mono-num">
                      <div className="rounded-xl bg-[#0c101b] border border-amber-500/25 p-2.5 text-center space-y-1">
                        <div className="text-lg leading-none">🏎️</div>
                        <div className="text-[10px] font-bold text-amber-200">{isEn ? 'Racing' : 'Гонки'}</div>
                        <div className="text-base font-extrabold text-white leading-tight">{rWins}</div>
                        <div className="text-[10px] text-slate-400 leading-tight">
                          {rGames} {isEn ? 'g.' : 'игр'} ·{' '}
                          <span className={rGames > 0 ? 'text-emerald-300 font-bold' : 'text-slate-500'}>
                            {fmtWr(rWins, rGames)}
                          </span>
                        </div>
                        <div className="text-[9.5px] text-amber-300/90 font-bold leading-tight">
                          🏅{rPodiums} · {state.stats.raceMmr || 1000}
                        </div>
                      </div>

                      <div className="rounded-xl bg-[#0c101b] border border-fuchsia-500/25 p-2.5 text-center space-y-1">
                        <div className="text-lg leading-none">🎭</div>
                        <div className="text-[10px] font-bold text-fuchsia-200">{isEn ? 'Mafia' : 'Мафия'}</div>
                        <div className="text-base font-extrabold text-white leading-tight">{mWins}</div>
                        <div className="text-[10px] text-slate-400 leading-tight">
                          {mGames} {isEn ? 'g.' : 'игр'} ·{' '}
                          <span className={mGames > 0 ? 'text-emerald-300 font-bold' : 'text-slate-500'}>
                            {fmtWr(mWins, mGames)}
                          </span>
                        </div>
                        <div className="text-[9.5px] text-slate-500 leading-tight">
                          {isEn ? 'win rate' : 'побед'}
                        </div>
                      </div>

                      <div className="rounded-xl bg-[#0c101b] border border-sky-500/25 p-2.5 text-center space-y-1">
                        <div className="text-lg leading-none">⚓</div>
                        <div className="text-[10px] font-bold text-sky-200">{isEn ? 'Battleship' : 'Морской бой'}</div>
                        <div className="text-base font-extrabold text-white leading-tight">{bWins}</div>
                        <div className="text-[10px] text-slate-400 leading-tight">
                          {bGames} {isEn ? 'g.' : 'игр'} ·{' '}
                          <span className={bGames > 0 ? 'text-emerald-300 font-bold' : 'text-slate-500'}>
                            {fmtWr(bWins, bGames)}
                          </span>
                        </div>
                        <div className="text-[9.5px] text-slate-500 leading-tight">
                          PvP{bBotWins > 0 ? ` · 🤖${bBotWins}` : ''}
                        </div>
                      </div>
                    </div>
                  );
                })()}
              </div>
            </>
          )}

          {profileTab === 'trophies' && (
            <>
              {/* Hall of Prestige Trophy Showcase */}
              <div className="rounded-xl bg-[#070a12] border border-amber-500/30 overflow-hidden">
                <div className="px-3 py-2 bg-gradient-to-r from-amber-500/12 via-yellow-500/[0.06] to-transparent border-b border-amber-400/20 flex items-center justify-between gap-2 text-[12.5px] font-bold text-amber-200">
                  <span className="inline-flex items-center gap-1.5">
                    <Crown className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                    <span>{isEn ? 'Hall of Prestige Showcase' : 'Витрина Зала престижа'}</span>
                  </span>
                  <span className="font-mono-num text-amber-300">
                    {ownedPrestigeTiers.length}/{PRESTIGE_TIERS.length}
                  </span>
                </div>
                <div className="p-2.5 space-y-2">
                  <div className="grid grid-cols-5 gap-1.5">
                    {PRESTIGE_TIERS.map((pt) => {
                      const unlocked = Boolean(state.upgrades?.[pt.id]);
                      const roman = ['I', 'II', 'III', 'IV', 'V'][pt.tier - 1] || String(pt.tier);
                      return (
                        <div
                          key={pt.id}
                          title={`${isEn ? pt.enTitle : pt.ruTitle} — ${isEn ? pt.enPerk : pt.ruPerk}`}
                          className={`relative rounded-xl border px-1 py-2 flex flex-col items-center justify-center text-center transition ${
                            unlocked
                              ? `bg-gradient-to-b from-amber-500/14 via-slate-900/90 to-[#070a12] ${pt.borderClass} shadow-[0_2px_12px_rgba(245,158,11,0.14)]`
                              : 'bg-slate-950/80 border-slate-800/80 opacity-55'
                          }`}
                        >
                          <span
                            className={`text-xl leading-none ${unlocked ? 'drop-shadow-[0_2px_6px_rgba(251,191,36,0.35)]' : 'grayscale opacity-50'}`}
                          >
                            {pt.icon}
                          </span>
                          <span
                            className={`mt-1 text-[9.5px] font-mono-num font-black tracking-wide ${
                              unlocked ? pt.accentClass : 'text-slate-500'
                            }`}
                          >
                            {roman}
                          </span>
                          <span className="text-[8.5px] text-slate-400 truncate max-w-full px-0.5 leading-tight mt-0.5">
                            {isEn ? pt.enTitle.split(' ')[0] : pt.ruTitle.split(' ')[0]}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                  {ownedPrestigeTiers.length > 0 ? (
                    <div className="rounded-lg bg-amber-500/[0.08] border border-amber-400/25 px-2.5 py-1.5 text-[10.5px] font-mono-num text-amber-100 flex items-center justify-between gap-2 flex-wrap">
                      <span className="font-bold text-amber-300">
                        {isEn ? 'Active Perks:' : 'Активные перки:'}
                      </span>
                      <span>
                        -{prestigeBonuses.spotFeeDiscountPct}% {isEn ? 'fee' : 'ком.'} | +
                        {prestigeBonuses.extraLimitSlots} {isEn ? 'lim.' : 'лим.'}
                        {prestigeBonuses.maxFocusBonus > 0 ? ` | +${prestigeBonuses.maxFocusBonus} EN` : ''}
                        {prestigeBonuses.maxStressBonus > 0
                          ? ` | +${prestigeBonuses.maxStressBonus} ${isEn ? 'calm' : 'сп.'}`
                          : ''}
                      </span>
                    </div>
                  ) : (
                    <div className="text-[10.5px] text-slate-400 leading-snug">
                      {isEn
                        ? 'Unlock Prestige trophies in City → Bank to gain permanent fee discounts, extra limit slots & profile aura.'
                        : 'Открывай трофеи в Город → Банк: вечные скидки на комиссии, доп. лимит-слоты и аура профиля.'}
                    </div>
                  )}
                </div>
              </div>

              {/* Eternal Season Medals */}
              <div className="rounded-xl bg-[#070a12] border border-slate-800/90 overflow-hidden">
                <div className="px-3 py-2 bg-amber-500/[0.06] border-b border-amber-400/20 flex items-center justify-between text-[12.5px] font-bold text-amber-200">
                  <span>{t.eternalMedalsTitle}</span>
                  <span className="font-mono-num text-amber-300">{state.seasonMedals.length}</span>
                </div>
                <div className="p-3">
                  {state.seasonMedals.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {state.seasonMedals.slice(0, 12).map((m) => (
                        <span
                          key={m.id}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 border border-amber-500/35 text-[11px] text-amber-200 font-mono-num"
                        >
                          <span>{m.icon}</span>
                          <span>
                            S{m.season} #{m.rank}
                          </span>
                        </span>
                      ))}
                    </div>
                  ) : (
                    <div className="text-[11px] text-slate-400">
                      {isEn
                        ? 'Finish a 21-day season in Top-10 or reach milestones to collect eternal medals.'
                        : 'Заверши 21-дневный сезон в рейтинге, чтобы собрать вечные медали.'}
                    </div>
                  )}
                </div>
              </div>

              {/* Achievements Visual Grid (includes Racing, Mafia, Battleship & Trading) */}
              <div className="rounded-xl bg-[#070a12] border border-slate-800/90 overflow-hidden">
                <div className="px-3 py-2 bg-emerald-500/[0.06] border-b border-emerald-400/20 flex items-center justify-between text-[12.5px] font-bold text-emerald-200">
                  <span>{isEn ? 'Achievements' : 'Достижения'}</span>
                  <span className="font-mono-num text-emerald-300">
                    {achDone}/{ACHIEVEMENTS.length}
                  </span>
                </div>
                <div className="p-2.5 grid grid-cols-2 gap-1.5">
                  {ACHIEVEMENTS.map((a) => {
                    const unlocked = Boolean(state.upgrades[`ach_${a.id}`]);
                    return (
                      <InfoNotePopover
                        key={a.id}
                        title={`${a.icon} ${isEn ? a.enTitle : a.ruTitle}`}
                        badge={
                          unlocked ? (
                            <span className="text-[10px] font-bold text-emerald-300">
                              {isEn ? 'Unlocked ✓' : 'Открыто ✓'}
                            </span>
                          ) : undefined
                        }
                        body={isEn ? a.enDesc : a.ruDesc}
                        ariaLabel={isEn ? a.enTitle : a.ruTitle}
                        tone={unlocked ? 'emerald' : 'amber'}
                        renderTrigger={({ open: noteOpen, toggle, ref }) => (
                          <button
                            ref={ref}
                            type="button"
                            onClick={toggle}
                            aria-expanded={noteOpen}
                            className={`rounded-xl border px-2.5 py-2 flex items-center gap-2 text-left transition ${
                              noteOpen
                                ? 'bg-amber-500/15 border-amber-400/60 text-white'
                                : unlocked
                                  ? 'bg-emerald-500/10 border-emerald-500/35 text-white hover:border-emerald-400/55'
                                  : 'bg-[#070a12] border-slate-800/80 text-slate-400 hover:border-slate-700'
                            }`}
                          >
                            <span className={`text-base leading-none shrink-0 ${unlocked ? '' : 'grayscale opacity-70'}`}>
                              {a.icon}
                            </span>
                            <span className="text-[11px] font-bold leading-tight truncate flex-1">
                              {isEn ? a.enTitle : a.ruTitle}
                            </span>
                            {unlocked ? (
                              <span className="text-[10px] font-bold text-emerald-300 shrink-0">✓</span>
                            ) : (
                              <span className={`text-[10px] font-black leading-none w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                                noteOpen
                                  ? 'border-amber-400/60 bg-amber-500/20 text-amber-200'
                                  : 'border-slate-700/80 bg-slate-900 text-slate-400'
                              }`}>
                                !
                              </span>
                            )}
                          </button>
                        )}
                      />
                    );
                  })}
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Layered Profile Style Overlay (Avatar / Avatar Frame / Nickname / Message Frame) */}
      {customizeOpen && (() => {
        const previewCosmetic = getCosmeticDef(draftCosmeticId);
        const previewMsgFrame = getMessageFrameDef(draftMessageFrameId);
        const ownedCosmetics = new Set(['cos_default', ...state.unlockedCosmetics]);
        const ownedMsgFrames = new Set(['msg_default', ...state.unlockedMessageFrames]);
        const ownedNameStyles = new Set([DEFAULT_NAME_STYLE_ID, ...(state.unlockedNameStyles ?? [])]);
        const hasChanges =
          draftAvatar !== state.avatar ||
          draftCosmeticId !== state.equippedCosmeticId ||
          draftMessageFrameId !== state.equippedMessageFrameId ||
          draftNameStyleId !== (state.equippedNameStyleId || DEFAULT_NAME_STYLE_ID);

        return (
          <div
            onClick={(e) => {
              e.stopPropagation();
              if (e.target === e.currentTarget) setCustomizeOpen(false);
            }}
            className="fixed inset-0 z-[90] bg-black/80 sm:backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
          >
            <div className="w-full max-w-[390px] max-h-[84dvh] rounded-2xl bg-[#0e1320] border border-slate-700/90 shadow-2xl flex flex-col overflow-hidden">
              {/* Overlay Header */}
              <div className="px-4 py-3 bg-[#080b14] border-b border-slate-800 flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-2 min-w-0">
                  <Sparkles className="w-4 h-4 text-amber-300 shrink-0" />
                  <span className="font-extrabold text-sm text-white truncate">
                    {isEn ? 'Profile Appearance' : 'Оформление профиля'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setCustomizeOpen(false)}
                  aria-label={isEn ? 'Close' : 'Закрыть'}
                  className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Compact Live Preview Strip */}
              <div className="px-4 py-3 bg-[#090d17] border-b border-slate-800/80 flex items-center gap-3 shrink-0">
                <div
                  className={`w-14 h-14 rounded-2xl bg-slate-900 border flex items-center justify-center shrink-0 ${previewCosmetic.ringClass}`}
                >
                  <span className="w-full h-full rounded-[inherit] overflow-hidden block">
                    <AvatarDisplay avatar={draftAvatar} emojiClassName="text-3xl" alt={playerName} />
                  </span>
                </div>
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className={`text-xs font-extrabold truncate ${getNameStyleClass(draftNameStyleId)}`}>
                      {playerName}
                    </span>
                    <span className={`text-[10px] font-bold truncate ${previewCosmetic.accentTextClass}`}>
                      {previewCosmetic.icon} {isEn ? previewCosmetic.enTitle : previewCosmetic.ruTitle}
                    </span>
                  </div>
                  <div
                    className={`px-2.5 py-1.5 rounded-xl border text-[11px] leading-tight truncate ${previewMsgFrame.selfBubbleClass}`}
                  >
                    {isEn ? 'To the moon! 🚀' : 'Ловим иксы на споте! 🚀'}
                  </div>
                </div>
              </div>

              {/* 4 Segmented Tabs */}
              <div className="px-3 pt-2.5 pb-2 bg-[#0c101b] border-b border-slate-800/70 shrink-0">
                <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-[#070a12]">
                  {(
                    [
                      { id: 'avatar', label: isEn ? 'Avatar' : 'Аватар' },
                      { id: 'frame', label: isEn ? 'Frame' : 'Рамка' },
                      { id: 'name', label: isEn ? 'Name' : 'Ник' },
                      { id: 'message', label: isEn ? 'Chat' : 'Чат' },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setCustomizeTab(tab.id)}
                      className={`h-8 rounded-lg text-[11px] font-bold transition ${
                        customizeTab === tab.id
                          ? 'bg-emerald-500/20 text-emerald-50 ring-1 ring-emerald-400/60'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Scrollable Tab Body */}
              <div className="p-3.5 overflow-y-auto custom-scroll flex-1 space-y-3">
                {customizeTab === 'avatar' && (
                  <>
                    <div className="grid grid-cols-5 gap-2">
                      {AVATARS.map((av) => (
                        <button
                          key={av}
                          type="button"
                          onClick={() => setDraftAvatar(av)}
                          className={`h-11 rounded-xl overflow-hidden flex items-center justify-center border transition ${
                            draftAvatar === av
                              ? 'bg-emerald-500/20 border-emerald-400 scale-[1.04] ring-1 ring-emerald-400/50'
                              : 'bg-[#070a12] border-slate-800 hover:border-slate-600'
                          }`}
                        >
                          <AvatarDisplay avatar={av} sizeClass="w-full h-full" />
                        </button>
                      ))}
                    </div>

                    <div className="pt-2.5 border-t border-slate-800/80 space-y-2">
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-bold text-amber-200 flex items-center gap-1">
                          <Star className="w-3.5 h-3.5 text-amber-300 fill-amber-300/25 shrink-0" />
                          <span>{isEn ? 'Collector Avatars' : 'Коллекционные аватарки'}</span>
                        </span>
                        {onOpenDonate && (
                          <button
                            type="button"
                            onClick={() => {
                              setCustomizeOpen(false);
                              onOpenDonate();
                            }}
                            className="font-bold text-amber-300 hover:text-amber-200 whitespace-nowrap"
                          >
                            {isEn ? 'Store →' : 'Магазин →'}
                          </button>
                        )}
                      </div>
                      <div className="grid grid-cols-4 gap-2">
                        {PREMIUM_AVATARS.map((av) => {
                          const owned = state.unlockedAvatars.includes(av.id);
                          const selected = draftAvatar === av.id;
                          return (
                            <button
                              key={av.id}
                              type="button"
                              onClick={() => {
                                if (owned) setDraftAvatar(av.id);
                                else if (onOpenDonate) {
                                  setCustomizeOpen(false);
                                  onOpenDonate();
                                }
                              }}
                              title={isEn ? av.enTitle : av.ruTitle}
                              className={`relative aspect-square rounded-xl border overflow-hidden flex items-center justify-center transition ${
                                selected
                                  ? 'border-emerald-400 ring-1 ring-emerald-400/50 scale-[1.03]'
                                  : owned
                                    ? 'border-slate-700 hover:border-emerald-400/60'
                                    : 'border-slate-800/90 opacity-60 hover:opacity-90'
                              }`}
                            >
                              <AvatarDisplay
                                avatar={av.id}
                                emojiClassName="text-2xl"
                                alt={isEn ? av.enTitle : av.ruTitle}
                              />
                              {!owned && (
                                <span className="absolute inset-0 bg-slate-950/50 flex items-center justify-center">
                                  <Lock className="w-3.5 h-3.5 text-amber-200 drop-shadow" />
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </>
                )}

                {customizeTab === 'frame' && (
                  <div className="grid grid-cols-2 gap-2">
                    {COSMETICS.map((c) => {
                      const owned = ownedCosmetics.has(c.id);
                      const selected = draftCosmeticId === c.id;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => {
                            if (owned) setDraftCosmeticId(c.id);
                            else if (c.donateOnly && onOpenDonate) {
                              setCustomizeOpen(false);
                              onOpenDonate();
                            }
                          }}
                          className={`p-2.5 rounded-xl border text-left transition flex items-center gap-2.5 ${
                            selected
                              ? 'bg-emerald-500/15 border-emerald-400'
                              : owned
                                ? 'bg-[#070a12] border-slate-800 hover:border-slate-600'
                                : 'bg-[#070a12]/70 border-slate-800/70 opacity-60'
                          }`}
                        >
                          <div
                            className={`w-10 h-10 rounded-xl bg-slate-900 border flex items-center justify-center shrink-0 relative ${c.ringClass}`}
                          >
                            <span className="text-lg leading-none">{c.icon}</span>
                            {!owned && (
                              <span className="absolute -bottom-1 -right-1 w-4 h-4 rounded-full bg-slate-950 border border-slate-700 flex items-center justify-center">
                                <Lock className="w-2.5 h-2.5 text-slate-400" />
                              </span>
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-extrabold text-white truncate">
                              {isEn ? c.enTitle : c.ruTitle}
                            </div>
                            <div className="text-[10px] text-slate-400 line-clamp-2 leading-tight mt-0.5">
                              {owned
                                ? selected
                                  ? isEn
                                    ? 'Selected'
                                    : 'Выбрано'
                                  : isEn
                                    ? 'Unlocked'
                                    : 'Открыто'
                                : isEn
                                  ? c.enDesc
                                  : c.ruDesc}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}

                {customizeTab === 'name' && (
                  <div className="grid grid-cols-2 gap-2">
                    {NAME_STYLES.map((ns) => {
                      const owned = ownedNameStyles.has(ns.id);
                      const selected = draftNameStyleId === ns.id;
                      return (
                        <button
                          key={ns.id}
                          type="button"
                          onClick={() => {
                            if (owned) setDraftNameStyleId(ns.id);
                            else if (ns.donateOnly && onOpenDonate) {
                              setCustomizeOpen(false);
                              onOpenDonate();
                            }
                          }}
                          className={`p-2.5 rounded-xl border text-left transition space-y-1.5 ${
                            selected
                              ? 'bg-emerald-500/15 border-emerald-400'
                              : owned
                                ? 'bg-[#070a12] border-slate-800 hover:border-slate-600'
                                : 'bg-[#070a12]/70 border-slate-800/70 opacity-65'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1.5 min-w-0">
                            <span className={`text-xs font-extrabold truncate max-w-full ${getNameStyleClass(ns.id)}`}>
                              {playerName}
                            </span>
                            {!owned && (
                              <Lock className="w-3 h-3 text-amber-300 shrink-0" />
                            )}
                          </div>
                          <div className="flex items-center justify-between gap-1 text-[10px]">
                            <span className="text-slate-400 truncate">
                              {isEn ? ns.enTitle : ns.ruTitle}
                            </span>
                            {owned ? (
                              selected ? (
                                <span className="font-bold text-emerald-300 shrink-0">✓</span>
                              ) : null
                            ) : (
                              <span className="font-bold text-amber-300 shrink-0">Stars</span>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}

                {customizeTab === 'message' && (
                  <div className="space-y-2">
                    {MESSAGE_FRAMES.map((mf) => {
                      const owned = ownedMsgFrames.has(mf.id);
                      const selected = draftMessageFrameId === mf.id;
                      return (
                        <button
                          key={mf.id}
                          type="button"
                          onClick={() => {
                            if (owned) setDraftMessageFrameId(mf.id);
                            else if (mf.donateOnly && onOpenDonate) {
                              setCustomizeOpen(false);
                              onOpenDonate();
                            }
                          }}
                          className={`w-full p-2.5 rounded-xl border text-left transition space-y-1.5 ${
                            selected
                              ? 'bg-emerald-500/15 border-emerald-400'
                              : owned
                                ? 'bg-[#070a12] border-slate-800 hover:border-slate-600'
                                : 'bg-[#070a12]/70 border-slate-800/70 opacity-65'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-extrabold text-white flex items-center gap-1.5 truncate">
                              <span>{mf.icon}</span>
                              <span className="truncate">{isEn ? mf.enTitle : mf.ruTitle}</span>
                            </span>
                            {owned ? (
                              selected ? (
                                <span className="text-[10px] font-bold text-emerald-300 shrink-0">
                                  ✓ {isEn ? 'Selected' : 'Выбрано'}
                                </span>
                              ) : (
                                <span className="text-[10px] font-semibold text-slate-400 shrink-0">
                                  {isEn ? 'Unlocked' : 'Открыто'}
                                </span>
                              )
                            ) : (
                              <span className="text-[10px] font-bold text-amber-300 flex items-center gap-1 shrink-0">
                                <Lock className="w-3 h-3" />
                                <span>{mf.donateOnly ? 'Stars' : isEn ? 'Locked' : 'Закрыто'}</span>
                              </span>
                            )}
                          </div>
                          <div
                            className={`px-2.5 py-1.5 rounded-xl border text-[11px] leading-tight truncate ${mf.selfBubbleClass}`}
                          >
                            {isEn ? 'Sample chat message preview' : 'Пример сообщения в общем чате'}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Sticky Footer: Close & Save */}
              <div className="px-3.5 py-3 bg-[#080b14] border-t border-slate-800 grid grid-cols-2 gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setCustomizeOpen(false)}
                  className="h-10 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-bold text-xs transition"
                >
                  {isEn ? 'Close' : 'Закрыть'}
                </button>
                <button
                  type="button"
                  onClick={handleSaveCustomization}
                  className={`h-10 rounded-xl font-black text-xs transition ${
                    hasChanges
                      ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 shadow-sm'
                      : 'bg-emerald-500/80 hover:bg-emerald-400 text-slate-950'
                  }`}
                >
                  {isEn ? 'Save' : 'Сохранить'}
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
