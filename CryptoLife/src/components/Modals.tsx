import React, { useEffect, useState } from 'react';
import {
  X,
  Moon,
  GraduationCap,
  HelpCircle,
  Skull,
  RotateCcw,
  Share2,
  Wallet,
  Home,
  Car,
  Wrench,
  Settings,
  Languages,
  Volume2,
  VolumeX,
  Music,
  Shield,
  MessageSquare,
  User,
  Eye,
  EyeOff,
  Pencil,
  Briefcase,
  Trophy,
  Lock,
  Star,
  ChevronRight,
  Sparkles,
  Bell,
  BellOff,
  Gamepad2,
  LogIn,
  LogOut,
  Server,
  Globe2,
  Smartphone,
  ArrowRightLeft,
  RefreshCw,
  Clock,
  Package,
  BookOpen,
  LayoutGrid,
  PlayCircle,
  Ban,
  Trash2,
  AlertTriangle,
  FileText,
  ImageDown,
} from 'lucide-react';
import { shareOrDownloadProfileCard } from '../utils/shareCard';
import { getStoreDisplayName, isStoreReviewConfigured } from '../utils/storeReview';
import {
  ACHIEVEMENTS,
  AVATARS,
  CARS,
  CONTEXT_TOURS,
  COSMETICS,
  GLOSSARY,
  HOUSING,
  I18N,
  MESSAGE_FRAMES,
  TUTORIAL_CONTENT,
  TUTORIAL_STEPS,
  UPGRADES,
  type TourContextId,
} from '../data/gameData';
import { AvatarDisplay } from './AvatarDisplay';
import { BoostVaultPanel } from './BoostVaultPanel';
import { InfoNotePopover } from './InfoNotePopover';
import { SwipeSheet } from './SwipeSheet';
import { computeTraderStats } from '../utils/traderStats';
import { getVaultBadgeCount } from '../core/boostVault';
import { DONATE_CATALOG, PREMIUM_AVATARS, type DonateSkuDef } from '../core/donate';
import { AD_REWARD_CONFIG, getSkuRubPrice, getSkuTgStarsPrice } from '../core/promosAndAds';
import { isRewardedAdsEnabled, type StoreChannel } from '../utils/ads';
import { SIDE_JOB_META } from '../core/balance';
import { FEATURE_UNLOCKS } from '../core/unlocks';
import type { BoostVaultTicketId, Coin, FeatureUnlockId, GameState, Lang } from '../types/game';
import {
  getServerRegionLabel,
  isEuServerConfigured,
  isRuServerConfigured,
  probeTelegramServerProgress,
  type ServerRegion,
} from '../utils/api';
import { telegram } from '../utils/telegram';
import { isNativeApp, openExternalUrl } from '../utils/appUpdate';
import type { BlockedPlayerEntry } from '../utils/moderation';
import {
  formatCoinQty,
  formatCompactDurationRuEn,
  formatUsd,
  getCareerProgress,
  getCosmeticDef,
  getGrossAssets,
  getLeagueProgress,
  getMessageFrameDef,
  getNetWorth,
  getPlayerClanRole,
  getPlayerSyndicateInfo,
  getSeasonClockState,
  getSeasonLeaderboard,
  getSeasonPoints,
  getSeasonRoiPct,
  getShopBonuses,
  hasClan,
} from '../utils/gameEngine';

export { DailyTasksModal, RoadmapModal } from './modals/TasksRoadmapModals';
export { PlayerActionModal, type PlayerActionTarget } from './modals/PlayerActionModal';
export { ChatModal, parseAnyRoomInvite } from './modals/ChatModal';

interface TutorialModalProps {
  state: GameState;
  onAdvance: () => void;
  onBack: () => void;
  onSkip: () => void;
  onQuickFirstBuy?: () => void;
}

export const TutorialModal: React.FC<TutorialModalProps> = ({
  state,
  onAdvance,
  onBack,
  onSkip,
  onQuickFirstBuy,
}) => {
  const active = !state.tutorialDone;
  if (!active) return null;

  const t = I18N[state.lang];
  const step = Math.max(0, Math.min(TUTORIAL_STEPS - 1, state.tutorialStep));

  const item = TUTORIAL_CONTENT[step] || TUTORIAL_CONTENT[0];
  const titleText = state.lang === 'en' ? item.enTitle : item.ruTitle;
  const bodyText = state.lang === 'en' ? item.enBody : item.ruBody;
  const actionText = state.lang === 'en' ? item.enAction : item.ruAction;

  return (
    <div
      className="fixed inset-0 z-[45] pointer-events-none"
      aria-live="polite"
      aria-label={titleText}
    >
      <div className="absolute inset-x-0 px-2.5 sm:px-4 flex justify-center transition-all duration-200 bottom-[72px] sm:bottom-5">
        <div className="pointer-events-auto w-full sm:max-w-md rounded-2xl bg-[#0c101b]/95 backdrop-blur-md border border-emerald-500/45 shadow-[0_12px_32px_rgba(0,0,0,0.65)] overflow-hidden unlock-enter">
          <div className="px-3 py-2 bg-emerald-950/40 border-b border-emerald-500/25 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-6 h-6 rounded-lg bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 flex items-center justify-center shrink-0">
                <Sparkles className="w-3.5 h-3.5" />
              </span>
              <div className="font-bold text-xs sm:text-[13px] text-white truncate">{titleText}</div>
            </div>
            <button
              type="button"
              onClick={onSkip}
              className="h-7 px-2 rounded-lg bg-slate-800/90 hover:bg-slate-700 text-slate-300 text-[11px] font-bold shrink-0 transition"
            >
              {t.skipBtn}
            </button>
          </div>

          <div className="px-3 py-2.5 space-y-2.5">
            <p className="text-[11px] sm:text-xs text-slate-200 leading-snug">{bodyText}</p>
            <p className="text-[11px] font-semibold text-emerald-300 leading-snug">{actionText}</p>

            {step === 0 && state.stats.tradesCount === 0 && onQuickFirstBuy && state.balance >= 5 && (
              <button
                type="button"
                onClick={onQuickFirstBuy}
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-xs sm:text-[13px] flex items-center justify-center transition active:scale-[0.98] shadow-lg shadow-emerald-950/40"
              >
                {state.lang === 'en'
                  ? `Quick Start: Buy ${state.selectedCoin} (25%)`
                  : `Быстрый старт: Купить ${state.selectedCoin} на 25%`}
              </button>
            )}

            <div className="flex items-center gap-2 pt-0.5">
              <div className="flex items-center gap-1.5 flex-1">
                {TUTORIAL_CONTENT.map((_, i) => (
                  <span
                    key={i}
                    className={`h-1.5 rounded-full transition-all ${
                      i === step ? 'w-5 bg-emerald-400' : i < step ? 'w-2 bg-emerald-500/50' : 'w-2 bg-slate-700'
                    }`}
                  />
                ))}
              </div>
              {step > 0 && (
                <button
                  type="button"
                  onClick={onBack}
                  className="h-8 px-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-bold transition shrink-0"
                >
                  {t.tourBack}
                </button>
              )}
              <button
                type="button"
                onClick={onAdvance}
                className="h-8 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold transition active:scale-[0.98] shrink-0"
              >
                {step >= TUTORIAL_STEPS - 1 ? t.tutorialFinishBtn : t.nextBtn}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

interface FeatureUnlockModalProps {
  featureId: FeatureUnlockId | null;
  lang: 'ru' | 'en';
  onDismiss: (mode: 'skip' | 'open' | 'tour') => void;
}

export const FeatureUnlockModal: React.FC<FeatureUnlockModalProps> = ({
  featureId,
  lang,
  onDismiss,
}) => {
  if (!featureId) return null;
  const def = FEATURE_UNLOCKS[featureId];
  const en = lang === 'en';
  const steps = en ? def.enSteps : def.ruSteps;
  const hasInteractiveChart = Boolean(
    CONTEXT_TOURS[def.tourContextId]?.some((s) => Boolean(s.practiceScenario))
  );

  return (
    <div
      className="fixed inset-0 z-[65] bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full sm:max-w-md max-h-[90dvh] rounded-t-3xl sm:rounded-2xl bg-[#0c101b] border border-amber-400/55 flex flex-col overflow-hidden shadow-2xl unlock-enter">
        <div className="px-4 py-3 bg-gradient-to-r from-amber-500/15 via-emerald-500/10 to-transparent border-b border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-400/40 flex items-center justify-center text-xl shrink-0">
              {def.icon}
            </span>
            <div className="min-w-0">
              <div className="text-[11px] font-bold text-amber-300">
                {en ? `Unlocked · ${def.enBadge}` : `Открыто · ${def.ruBadge}`}
              </div>
              <div className="font-extrabold text-base text-white truncate">
                {en ? def.enName : def.ruName}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onDismiss('skip')}
            aria-label="Close"
            className="w-9 h-9 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3.5 sm:p-4 space-y-3 overflow-y-auto custom-scroll">
          <p className="text-xs sm:text-[13px] text-slate-100 leading-relaxed font-medium">
            {en ? def.enSummary : def.ruSummary}
          </p>

          <div className="space-y-1.5">
            {steps.map((line, idx) => (
              <div
                key={idx}
                className="rounded-xl bg-[#070a12] border border-slate-800/90 px-3 py-2 flex items-start gap-2.5"
              >
                <span className="w-5 h-5 rounded-md bg-emerald-500/15 border border-emerald-400/35 text-emerald-300 text-[11px] font-extrabold font-mono-num flex items-center justify-center shrink-0 mt-0.5">
                  {idx + 1}
                </span>
                <p className="text-xs text-slate-200 leading-snug">{line}</p>
              </div>
            ))}
          </div>

          <div className="rounded-xl bg-amber-950/25 border border-amber-500/35 px-3 py-2 text-xs text-amber-100/90 leading-snug">
            <span className="font-bold text-amber-300 mr-1">
              {en ? 'Next:' : 'Дальше:'}
            </span>
            {en ? def.enTip : def.ruTip}
          </div>

          <div className="space-y-2 pt-0.5">
            <button
              type="button"
              onClick={() => onDismiss('tour')}
              className="w-full min-h-[44px] px-4 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 hover:to-teal-300 text-slate-950 text-xs font-black flex items-center justify-center gap-1.5 shadow-[0_8px_22px_rgba(16,185,129,0.28)] transition active:scale-[0.98]"
            >
              <GraduationCap className="w-4 h-4 shrink-0" />
              <span>
                {hasInteractiveChart
                  ? en
                    ? 'Practice on Mini-Chart + Guide'
                    : 'Пройти практику на графике'
                  : en
                    ? 'Start Interactive Guide'
                    : 'Пройти быстрое обучение'}
              </span>
            </button>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onDismiss('skip')}
                className="min-h-[42px] px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-bold transition"
              >
                {en ? 'Later' : 'Позже'}
              </button>
              <button
                type="button"
                onClick={() => onDismiss('open')}
                className="min-h-[42px] px-3 rounded-xl bg-sky-600/25 hover:bg-sky-600/35 border border-sky-400/50 text-sky-100 text-xs font-bold transition active:scale-[0.98]"
              >
                {en ? def.enCta : def.ruCta} →
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

const CHEAT_SHEET_META: Record<
  TourContextId,
  { icon: string; ruTitle: string; enTitle: string }
> = {
  home: { icon: '🏠', ruTitle: 'Дом и социальная лестница', enTitle: 'Home & Social Ladder' },
  'market:spot': { icon: '📈', ruTitle: 'Рынок · Спот', enTitle: 'Market · Spot' },
  'market:limit': { icon: '🎯', ruTitle: 'Рынок · Лимитные ордера', enTitle: 'Market · Limit Orders' },
  'market:futures': { icon: '⚡', ruTitle: 'Рынок · Фьючерсы', enTitle: 'Market · Futures' },
  'market:options': { icon: '⏱️', ruTitle: 'Рынок · Опционы', enTitle: 'Market · Options' },
  'market:listing': { icon: '🚀', ruTitle: 'Рынок · Листинг', enTitle: 'Market · Launchpad' },
  'market:copy': { icon: '🪞', ruTitle: 'Рынок · Копитрейд', enTitle: 'Market · Copy Trade' },
  'market:p2p': { icon: '🤝', ruTitle: 'Рынок · P2P-обмен', enTitle: 'Market · P2P Desk' },
  'market:whales': { icon: '🐋', ruTitle: 'Биржа · Волна китов', enTitle: 'Exchange · Whale Waves' },
  'city:shop': { icon: '🛍️', ruTitle: 'Город · Магазин', enTitle: 'City · Shop' },
  'city:bank': { icon: '🏦', ruTitle: 'Город · Банк', enTitle: 'City · Bank' },
  'city:jobs': { icon: '🛵', ruTitle: 'Город · Подработки', enTitle: 'City · Side Jobs' },
  'social:top': { icon: '🏆', ruTitle: 'Топ · Рейтинг', enTitle: 'Top · Rankings' },
  'social:season': { icon: '⏳', ruTitle: 'Топ · Сезон', enTitle: 'Top · Season' },
  'social:medals': { icon: '🎖️', ruTitle: 'Топ · Медали', enTitle: 'Top · Medals' },
  clans: { icon: '🛡️', ruTitle: 'Кланы и турнир', enTitle: 'Clans & Tournament' },
  mafia: { icon: '🎭', ruTitle: 'Крипто-Мафия', enTitle: 'Crypto Mafia' },
  battleship: { icon: '⚓', ruTitle: 'Морской бой 1×1', enTitle: 'Battleship 1v1' },
  race: { icon: '🏎️', ruTitle: 'Крипто Гран-При', enTitle: 'Crypto Grand Prix' },
  donate: { icon: '⭐', ruTitle: 'Премиум магазин', enTitle: 'Premium Shop' },
  referral: { icon: '🎁', ruTitle: 'Рефералы', enTitle: 'Referrals' },
};

interface TabTourProps {
  state: GameState;
  contextId: TourContextId | null;
  onClose: () => void;
  onOpenFullHelp?: () => void;
}

export const TabTour: React.FC<TabTourProps> = ({ state, contextId, onClose, onOpenFullHelp }) => {
  if (!contextId) return null;
  const steps = CONTEXT_TOURS[contextId];
  if (!steps || steps.length === 0) return null;

  const t = I18N[state.lang];
  const en = state.lang === 'en';
  const meta = CHEAT_SHEET_META[contextId];

  return (
    <div
      onClick={(e) => e.target === e.currentTarget && onClose()}
      className="fixed inset-0 z-[60] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full sm:max-w-md max-h-[82vh] rounded-t-3xl sm:rounded-2xl bg-[#0c101b] border border-sky-500/40 flex flex-col overflow-hidden shadow-2xl unlock-enter">
        <div className="px-4 py-3 bg-[#070a12] border-b border-slate-800 flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-sky-500/15 border border-sky-400/35 flex items-center justify-center text-lg shrink-0">
              {meta.icon}
            </span>
            <div className="min-w-0">
              <div className="text-[11px] font-bold text-sky-300 leading-tight">{t.tourTitle}</div>
              <div className="font-extrabold text-sm text-white truncate">
                {en ? meta.enTitle : meta.ruTitle}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.tourDone}
            className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center shrink-0 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3.5 sm:p-4 space-y-2.5 overflow-y-auto custom-scroll">
          {steps.map((item, idx) => {
            const rawTitle = en ? item.enTitle : item.ruTitle;
            const cleanTitle = rawTitle.replace(/^\d+\.\s*/, '');
            const body = en ? item.enBody : item.ruBody;
            return (
              <div
                key={idx}
                className="rounded-xl bg-[#070a12] border border-slate-800/90 px-3 py-2.5 flex items-start gap-2.5"
              >
                <span className="w-5 h-5 rounded-md bg-sky-500/15 border border-sky-400/35 text-sky-300 text-[11px] font-extrabold font-mono-num flex items-center justify-center shrink-0 mt-0.5">
                  {idx + 1}
                </span>
                <div className="min-w-0 space-y-0.5">
                  <div className="text-xs font-bold text-slate-100 leading-snug">{cleanTitle}</div>
                  <p className="text-[11px] sm:text-xs text-slate-300 leading-relaxed">{body}</p>
                </div>
              </div>
            );
          })}

          <div className={`grid gap-2 pt-1 ${onOpenFullHelp ? 'grid-cols-2' : 'grid-cols-1'}`}>
            {onOpenFullHelp && (
              <button
                type="button"
                onClick={onOpenFullHelp}
                className="min-h-[42px] px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-sky-200 text-xs font-bold transition flex items-center justify-center gap-1.5"
              >
                <HelpCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{en ? 'All Rules' : 'Все правила'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="min-h-[42px] px-4 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold transition active:scale-[0.98]"
            >
              {en ? 'Got it' : 'Понятно'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

interface TourHubModalProps {
  open: boolean;
  lang: 'ru' | 'en';
  currentContextId: TourContextId;
  unlockedFeatures?: Partial<Record<FeatureUnlockId, boolean>>;
  onClose: () => void;
  onExplainCurrentPage: () => void;
  onSelectSection: (ctx: TourContextId) => void;
  onReplayTutorial: () => void;
  onOpenMarketGuide: () => void;
  onOpenFullHelp: () => void;
}

export const TourHubModal: React.FC<TourHubModalProps> = ({
  open,
  lang,
  currentContextId,
  unlockedFeatures,
  onClose,
  onExplainCurrentPage,
  onSelectSection,
  onReplayTutorial,
  onOpenMarketGuide,
  onOpenFullHelp,
}) => {
  if (!open) return null;
  const en = lang === 'en';
  const curMeta = CHEAT_SHEET_META[currentContextId] || CHEAT_SHEET_META['market:spot'];

  const isLocked = (ctx: TourContextId): boolean => {
    if (!unlockedFeatures) return false;
    if (ctx === 'market:limit') return !unlockedFeatures.limit_orders;
    if (ctx === 'market:options') return !unlockedFeatures.options;
    if (ctx === 'market:futures') return !unlockedFeatures.futures;
    if (ctx === 'market:listing') return !unlockedFeatures.listing;
    if (ctx === 'market:copy') return !unlockedFeatures.copy;
    if (ctx === 'market:p2p') return !unlockedFeatures.p2p;
    if (ctx === 'city:bank') return !unlockedFeatures.bank;
    if (ctx === 'social:top' || ctx === 'social:season' || ctx === 'social:medals') return !unlockedFeatures.social;
    if (ctx === 'clans') return !unlockedFeatures.clans;
    return false;
  };

  const groups: Array<{
    title: string;
    items: Array<{ ctx: TourContextId; badge?: string }>;
  }> = [
    {
      title: en ? 'Exchange' : 'Биржа',
      items: [
        { ctx: 'market:spot' },
        { ctx: 'market:whales', badge: ':50–:59' },
        { ctx: 'market:limit' },
        { ctx: 'market:options' },
        { ctx: 'market:futures' },
        { ctx: 'market:listing' },
        { ctx: 'market:copy' },
        { ctx: 'market:p2p' },
      ],
    },
    {
      title: en ? 'City & Progression' : 'Город и развитие',
      items: [
        { ctx: 'home' },
        { ctx: 'city:shop' },
        { ctx: 'city:bank' },
        { ctx: 'city:jobs' },
      ],
    },
    {
      title: en ? 'Social, Clans & Games' : 'Социум, кланы и игры',
      items: [
        { ctx: 'social:top' },
        { ctx: 'social:season' },
        { ctx: 'social:medals' },
        { ctx: 'clans' },
        { ctx: 'mafia' },
        { ctx: 'battleship' },
        { ctx: 'race' },
        { ctx: 'donate' },
        { ctx: 'referral' },
      ],
    },
  ];

  return (
    <div
      onClick={(e) => e.target === e.currentTarget && onClose()}
      className="fixed inset-0 z-[70] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <SwipeSheet
        onClose={onClose}
        className="w-full sm:max-w-md max-h-[86vh] rounded-t-3xl sm:rounded-2xl bg-[#0c101b] border border-emerald-500/40 flex flex-col overflow-hidden shadow-2xl"
      >
        <div className="px-4 py-3 bg-[#070a12] border-b border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-7 h-7 rounded-lg bg-emerald-500/15 border border-emerald-400/40 text-emerald-300 flex items-center justify-center shrink-0">
              <LayoutGrid className="w-3.5 h-3.5" />
            </span>
            <div className="min-w-0">
              <div className="font-extrabold text-sm text-white truncate">
                {en ? 'Learning Center' : 'Меню обучения'}
              </div>
              <div className="text-[10px] text-slate-400 truncate">
                {en ? 'Pick any topic or explain this screen' : 'Выбери любой раздел или разбор этой страницы'}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3.5 space-y-3 overflow-y-auto custom-scroll">
          {/* Primary contextual shortcut: explain the exact screen the user is on right now */}
          <button
            type="button"
            onClick={onExplainCurrentPage}
            className="w-full min-h-[48px] px-3.5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs flex items-center justify-between gap-2 shadow-lg shadow-emerald-950/40 transition active:scale-[0.98]"
          >
            <div className="flex items-center gap-2 min-w-0 text-left">
              <span className="text-base leading-none shrink-0">{curMeta.icon}</span>
              <div className="min-w-0">
                <div className="leading-tight truncate">
                  {en ? 'Explain current page' : 'Объяснить текущую страницу'}
                </div>
                <div className="text-[10px] font-bold text-slate-900/80 truncate">
                  {en ? curMeta.enTitle : curMeta.ruTitle}
                </div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 shrink-0" />
          </button>

          {/* Fast access: Market analysis mentor guide + 5-step beginner onboarding */}
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={onOpenMarketGuide}
              className="min-h-[42px] px-2.5 py-2 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/40 text-sky-100 text-[11px] font-bold flex items-center justify-center gap-1.5 transition active:scale-[0.98]"
            >
              <BookOpen className="w-3.5 h-3.5 text-sky-300 shrink-0" />
              <span className="truncate">{en ? 'Market Guide' : 'Анализ рынка'}</span>
            </button>
            <button
              type="button"
              onClick={onReplayTutorial}
              className="min-h-[42px] px-2.5 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 text-amber-100 text-[11px] font-bold flex items-center justify-center gap-1.5 transition active:scale-[0.98]"
            >
              <GraduationCap className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              <span className="truncate">{en ? 'Start Tour (5)' : 'Старт (5 шагов)'}</span>
            </button>
          </div>

          {/* All interactive topic sections */}
          {groups.map((grp) => (
            <div key={grp.title} className="space-y-1.5">
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 px-0.5">
                {grp.title}
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {grp.items.map(({ ctx, badge }) => {
                  const meta = CHEAT_SHEET_META[ctx];
                  const locked = isLocked(ctx);
                  const isCurrent = ctx === currentContextId;
                  return (
                    <button
                      key={ctx}
                      type="button"
                      onClick={() => onSelectSection(ctx)}
                      className={`min-h-[44px] px-2.5 py-2 rounded-xl border text-left flex items-center justify-between gap-1.5 transition active:scale-[0.98] ${
                        isCurrent
                          ? 'bg-emerald-500/15 border-emerald-400/55 text-emerald-100'
                          : ctx === 'market:whales'
                            ? 'bg-sky-950/35 hover:bg-sky-950/55 border-sky-400/40 text-sky-100'
                            : locked
                              ? 'bg-[#070a12]/70 hover:bg-slate-900 border-slate-800/80 text-slate-400'
                              : 'bg-[#070a12] hover:bg-slate-900 border-slate-800 hover:border-slate-700 text-slate-200'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="text-sm leading-none shrink-0">{meta.icon}</span>
                        <span className="text-[11px] font-bold leading-tight truncate">
                          {en ? meta.enTitle : meta.ruTitle}
                        </span>
                      </div>
                      {locked ? (
                        <Lock className="w-3 h-3 text-slate-500 shrink-0" />
                      ) : badge ? (
                        <span className="px-1 py-[1px] rounded bg-sky-500/20 border border-sky-400/40 text-[9px] font-mono-num font-bold text-sky-200 shrink-0">
                          {badge}
                        </span>
                      ) : (
                        <ChevronRight className="w-3 h-3 text-slate-500 shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}

          <button
            type="button"
            onClick={onOpenFullHelp}
            className="w-full min-h-[40px] px-3 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-sky-300 text-xs font-bold flex items-center justify-center gap-1.5 transition"
          >
            <HelpCircle className="w-3.5 h-3.5 shrink-0" />
            <span>{en ? 'Full Rules & Glossary' : 'Полная справка и глоссарий'}</span>
          </button>
        </div>
      </SwipeSheet>
    </div>
  );
};

interface HelpModalProps {
  open: boolean;
  lang: 'ru' | 'en';
  onClose: () => void;
  onReplayTutorial?: () => void;
  onOpenTourHub?: () => void;
}

export const HelpModal: React.FC<HelpModalProps> = ({ open, lang, onClose, onReplayTutorial, onOpenTourHub }) => {
  if (!open) return null;
  const t = I18N[lang];
  const en = lang === 'en';

  const sections = en
    ? [
        {
          icon: <GraduationCap className="w-3.5 h-3.5 text-emerald-300" />,
          badgeBg: 'bg-emerald-500/15 border-emerald-400/35',
          title: '9-Stage Progression',
          tone: 'text-emerald-300',
          body: 'Start with Spot, Shop & Side Jobs. Bank, P2P, Limits, Options, Top, Listings, Futures, Copy Trade & Clans unlock as you trade.',
        },
        {
          icon: <Package className="w-3.5 h-3.5 text-amber-300" />,
          badgeBg: 'bg-amber-500/15 border-amber-400/35',
          title: 'Boost Vault (⚡, 🧠 & 24h Tickets)',
          tone: 'text-amber-300',
          body: '⚡/🧠 from Quests & Pass store safely instead of wasting at full bars (use cap 100⚡ / -80🧠/day). 24h VIP & boost tickets wait paused until Activate.',
          chips: ['Tap ⚡/🧠 up top', 'Portfolio → Boosts (More tab)'],
        },
        {
          icon: <ArrowRightLeft className="w-3.5 h-3.5 text-emerald-300" />,
          badgeBg: 'bg-emerald-500/15 border-emerald-400/35',
          title: 'Exchange & P2P',
          tone: 'text-emerald-300',
          body: 'Spot (0.4% base fee, dashed AVG entry line & touch crosshair), dynamic news hints ($3–$15), Limits, 30s/60s Options, Listings, Futures (x2–x50), Copy Trade & Escrow P2P (±2.2%, 0.25% fee).',
        },
        {
          icon: <Briefcase className="w-3.5 h-3.5 text-sky-300" />,
          badgeBg: 'bg-sky-500/15 border-sky-400/35',
          title: 'City: Shop, Bank & Jobs',
          tone: 'text-sky-300',
          body: 'Upgrades, housing & cars cut fees, deepen Spot liquidity (less slippage) & raise Bank credit. Side jobs pay risk-free at assets ≤ $400; debt grows 5%/day (bankrupt at $1,800).',
        },
        {
          icon: <Trophy className="w-3.5 h-3.5 text-indigo-300" />,
          badgeBg: 'bg-indigo-500/15 border-indigo-400/35',
          title: 'Seasons, Lv.20 Clans & Whale Waves 🐋',
          tone: 'text-indigo-300',
          body: '21-day seasons award eternal medals & frames. Every hour :50–:59 Whale Waves boost PnL +10% on 1 coin, but volatility jumps 1.8x with 30% fake stop-hunt spikes.',
        },
      ]
    : [
        {
          icon: <GraduationCap className="w-3.5 h-3.5 text-emerald-300" />,
          badgeBg: 'bg-emerald-500/15 border-emerald-400/35',
          title: 'Пошаговое открытие (9 этапов)',
          tone: 'text-emerald-300',
          body: 'Старт со Спота, Магазина и Подработок. Дальше по сделкам открываются Банк, P2P, Лимитки, Опционы, Топ, Листинг, Фьючерсы, Копитрейд и Кланы.',
        },
        {
          icon: <Package className="w-3.5 h-3.5 text-amber-300" />,
          badgeBg: 'bg-amber-500/15 border-amber-400/35',
          title: 'Склад бустов (⚡, 🧠 и билеты 24ч)',
          tone: 'text-amber-300',
          body: '⚡ и 🧠 с квестов/пропуска не сгорают при полной шкале (лимит трат 100⚡ и -80🧠 в день). Суточные VIP и бусты лежат на паузе до кнопки «Включить».',
          chips: ['Тап ⚡/🧠 сверху', 'Ещё → Портфель → Склад'],
        },
        {
          icon: <ArrowRightLeft className="w-3.5 h-3.5 text-emerald-300" />,
          badgeBg: 'bg-emerald-500/15 border-emerald-400/35',
          title: 'Биржа и P2P',
          tone: 'text-emerald-300',
          body: 'Спот (от 0.4%, пунктир «ВХОД» и прицел по касанию), анализ новостей ($3–$15 по капиталу), Лимитки, Опционы 30с/60с, Листинг, Фьючерсы до x50, Копитрейд и эскроу P2P (±2.2%, ком. 0.25%).',
        },
        {
          icon: <Briefcase className="w-3.5 h-3.5 text-sky-300" />,
          badgeBg: 'bg-sky-500/15 border-sky-400/35',
          title: 'Город: Магазин, Банк и Подработки',
          tone: 'text-sky-300',
          body: 'Жильё, авто и P2P-репутация режут комиссии и проскальзывание и повышают кредит/лимитки. Подработки без риска при активах ≤ $400; долг +5%/день, банкротство на $1,800.',
        },
        {
          icon: <Trophy className="w-3.5 h-3.5 text-indigo-300" />,
          badgeBg: 'bg-indigo-500/15 border-indigo-400/35',
          title: 'Сезоны, Кланы (20 ур.) и Волна китов 🐋',
          tone: 'text-indigo-300',
          body: 'Сезон 21 день даёт вечные медали и рамки. Каждый час с :50 по :59 идёт Волна китов (+10% PnL по целевой монете, но волатильность ×1.8 и 30% ложных шипов).',
        },
      ];

  const glossaryIcons: Record<string, string> = {
    spot: '📈',
    limit_orders: '📋',
    options: '⏱️',
    listing: '🚀',
    futures: '⚡',
    copytrade: '🤝',
    leverage: '⚖️',
    focus: '⚡',
    stress: '🧠',
    boost_vault: '📦',
    bankruptcy: '💀',
    escrow: '🛡️',
    pnl: '💹',
    slip: '📉',
    syndicate: '🏴',
    gross: '💼',
    whale: '🐳',
  };

  return (
    <div
      onClick={(e) => e.target === e.currentTarget && onClose()}
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <SwipeSheet
        onClose={onClose}
        className="w-full sm:max-w-md max-h-[84vh] rounded-t-3xl sm:rounded-2xl bg-[#0c101b] border border-slate-700/90 flex flex-col overflow-hidden"
      >
        <div className="px-4 py-3 bg-[#070a12] border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <HelpCircle className="w-4 h-4 text-sky-300" />
            <span className="font-bold text-sm text-white">{t.helpTitle}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-3.5 space-y-2.5 overflow-y-auto custom-scroll text-xs">
          {(onOpenTourHub || onReplayTutorial) && (
            <div className={`grid gap-1.5 ${onOpenTourHub && onReplayTutorial ? 'grid-cols-2' : 'grid-cols-1'}`}>
              {onOpenTourHub && (
                <button
                  type="button"
                  onClick={onOpenTourHub}
                  className="w-full min-h-[42px] px-2.5 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/45 flex items-center justify-center gap-1.5 text-xs text-sky-200 font-bold transition"
                >
                  <LayoutGrid className="w-4 h-4 text-sky-300 shrink-0" />
                  <span className="truncate">{en ? 'All Topics' : 'Все разделы'}</span>
                </button>
              )}
              {onReplayTutorial && (
                <button
                  type="button"
                  onClick={onReplayTutorial}
                  className="w-full min-h-[42px] px-2.5 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-400/45 flex items-center justify-center gap-1.5 text-xs text-emerald-200 font-bold transition"
                >
                  <GraduationCap className="w-4 h-4 text-emerald-300 shrink-0" />
                  <span className="truncate">{t.replayTutorialBtn}</span>
                </button>
              )}
            </div>
          )}

          {sections.map((s) => (
            <div key={s.title} className="rounded-xl bg-[#070a12] border border-slate-800/90 p-3 space-y-1.5">
              <div className="flex items-center gap-2">
                <span className={`w-6 h-6 rounded-lg border flex items-center justify-center shrink-0 ${s.badgeBg}`}>
                  {s.icon}
                </span>
                <div className={`font-bold ${s.tone}`}>{s.title}</div>
              </div>
              <div className="text-slate-300 leading-relaxed">{s.body}</div>
              {'chips' in s && Array.isArray(s.chips) && (
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {s.chips.map((chip) => (
                    <span
                      key={chip}
                      className="px-2 py-0.5 rounded-md bg-amber-500/10 border border-amber-400/35 text-[10px] font-bold text-amber-200"
                    >
                      {chip}
                    </span>
                  ))}
                </div>
              )}
            </div>
          ))}

          <div className="rounded-xl bg-[#070a12] border border-sky-500/25 p-3 space-y-2">
            <div className="font-bold text-sky-300 flex items-center gap-1.5">
              <HelpCircle className="w-3.5 h-3.5" />
              <span>{t.glossaryTitle}</span>
            </div>
            <div className="space-y-1.5">
              {GLOSSARY.map((g) => (
                <div
                  key={g.id}
                  className="border-b border-slate-800/60 last:border-b-0 pb-1.5 last:pb-0 flex items-start gap-2"
                >
                  <span className="text-sm leading-none mt-0.5 shrink-0">{glossaryIcons[g.id] ?? '•'}</span>
                  <div className="min-w-0">
                    <div className="font-bold text-slate-100">{en ? g.enTerm : g.ruTerm}</div>
                    <div className="text-slate-300 leading-relaxed">{en ? g.enBody : g.ruBody}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </SwipeSheet>
    </div>
  );
};

interface ProfileCardModalProps {
  open: boolean;
  state: GameState;
  coins: Coin[];
  playerName: string;
  nowMs: number;
  tgActive: boolean;
  hasOnlineSession?: boolean;
  nicknameChangesLeft?: number;
  onClose: () => void;
  onSelectAvatar: (av: string) => void;
  onEquipCosmetic?: (cosmeticId: string) => void;
  onEquipMessageFrame?: (frameId: string) => void;
  onToggleProfileHidden: () => void;
  onShare: () => void;
  onShareCardResult?: (status: 'shared' | 'downloaded' | 'error') => void;
  onOpenDonate?: () => void;
  onOpenChangeNickname?: () => void;
}

export const ProfileCardModal: React.FC<ProfileCardModalProps> = ({
  open,
  state,
  coins,
  playerName,
  nowMs,
  tgActive,
  hasOnlineSession,
  nicknameChangesLeft = 1,
  onClose,
  onSelectAvatar,
  onEquipCosmetic,
  onEquipMessageFrame,
  onToggleProfileHidden,
  onShare,
  onShareCardResult,
  onOpenDonate,
  onOpenChangeNickname,
}) => {
  const [profileTab, setProfileTab] = useState<'overview' | 'stats' | 'trophies'>('overview');
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [customizeTab, setCustomizeTab] = useState<'avatar' | 'frame' | 'message'>('avatar');
  const [draftAvatar, setDraftAvatar] = useState(state.avatar);
  const [draftCosmeticId, setDraftCosmeticId] = useState(state.equippedCosmeticId);
  const [draftMessageFrameId, setDraftMessageFrameId] = useState(state.equippedMessageFrameId);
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

  return (
    <div
      onClick={(e) => e.target === e.currentTarget && onClose()}
      className="fixed inset-0 z-[70] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <SwipeSheet
        onClose={onClose}
        className="w-full sm:max-w-md max-h-[88vh] rounded-t-3xl sm:rounded-2xl bg-[#0c101b] border border-slate-700/90 flex flex-col overflow-hidden"
      >
        <div className="px-4 py-3 bg-[#070a12] border-b border-slate-800 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <User className="w-4 h-4 text-emerald-400 shrink-0" />
            <span className="font-bold text-sm text-white truncate">
              {isEn ? 'Player Profile' : 'Профиль'}
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              disabled={cardBusy}
              onClick={async () => {
                if (cardBusy) return;
                setCardBusy(true);
                try {
                  const status = await shareOrDownloadProfileCard({
                    lang: state.lang,
                    playerName,
                    clanTag: inClan ? syndicate.tag : null,
                    avatar: state.avatar,
                    careerTitle: isEn ? career.current.enTitle : career.current.ruTitle,
                    leagueTitle: isEn ? league.current.enTitle : league.current.ruTitle,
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
              <span>{t.shareBtn}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Fixed Compact Identity Header + Segmented Tabs */}
        <div className="px-4 pt-3.5 pb-2.5 bg-[#090d17] border-b border-slate-800/80 space-y-3 shrink-0">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={openCustomizeOverlay}
              title={isEn ? 'Customize avatar & frames' : 'Настроить аватар и рамки'}
              className={`relative w-14 h-14 rounded-2xl bg-slate-900 border flex items-center justify-center shrink-0 hover:scale-[1.03] active:scale-95 transition ${cosmetic.ringClass}`}
            >
              <span className="w-full h-full rounded-[inherit] overflow-hidden block">
                <AvatarDisplay avatar={state.avatar} emojiClassName="text-3xl" alt={playerName} />
              </span>
              <span className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-emerald-500 border border-slate-950 flex items-center justify-center text-slate-950 z-10 shadow">
                <Pencil className="w-2.5 h-2.5" />
              </span>
            </button>

            <div className="min-w-0 flex-1 space-y-0.5">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="text-base font-extrabold text-white truncate">{playerName}</span>
                {inClan && syndicate.tag && (
                  <span className={`text-xs font-extrabold font-mono-num shrink-0 ${cosmetic.accentTextClass}`}>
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
                    className={`w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 transition ${
                      hasOnlineSession && nicknameChangesLeft <= 0
                        ? 'bg-slate-900/70 border-slate-800 text-slate-500'
                        : 'bg-slate-800/90 hover:bg-slate-700 border-slate-700 text-amber-300'
                    }`}
                  >
                    {hasOnlineSession && nicknameChangesLeft <= 0 ? (
                      <Lock className="w-3 h-3" />
                    ) : (
                      <Pencil className="w-3 h-3" />
                    )}
                  </button>
                )}
              </div>
              <div className="text-xs text-slate-300 truncate">
                {career.current.icon} {isEn ? career.current.enTitle : career.current.ruTitle}
                <span className="text-slate-600 mx-1.5" aria-hidden="true">·</span>
                {league.current.icon} {isEn ? league.current.enTitle : league.current.ruTitle}
              </div>
              <div className="text-[11px] text-slate-400 font-mono-num truncate">
                {t.dayLabel} {state.day}
                <span className="text-slate-600 mx-1.5" aria-hidden="true">·</span>
                {cosmetic.icon} {isEn ? cosmetic.enTitle : cosmetic.ruTitle}
                {tgActive ? ' · Telegram' : ''}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#070a12] border border-slate-800/90">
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
                className={`min-h-[34px] px-2 rounded-lg text-[11px] font-extrabold transition whitespace-nowrap ${
                  profileTab === item.id
                    ? 'bg-emerald-500 text-slate-950 shadow-sm'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        <div className="p-4 space-y-3 overflow-y-auto custom-scroll flex-1">
          {profileTab === 'overview' && (
            <>
              {/* Core Stats 2x2 Grid */}
              <div className="grid grid-cols-2 gap-2 font-mono-num">
                <div className="rounded-xl bg-[#070a12] border border-slate-800/80 p-3 space-y-0.5">
                  <div className="text-[11px] text-slate-400">{t.netWorthLabel}</div>
                  <div className="text-base font-extrabold text-emerald-400">{formatUsd(netWorth, 0)}</div>
                  <div className="text-[11px] text-slate-400">
                    {isEn ? 'Peak:' : 'Пик:'}{' '}
                    <span className="text-slate-200">{formatUsd(state.peakNetWorth, 0)}</span>
                  </div>
                </div>

                <div className="rounded-xl bg-[#070a12] border border-slate-800/80 p-3 space-y-0.5">
                  <div className="text-[11px] text-slate-400">
                    {isEn ? `Season #${seasonClock.seasonNumber}` : `Сезон #${seasonClock.seasonNumber}`}
                  </div>
                  <div className="text-base font-extrabold text-sky-300">
                    #{seasonRank} · {seasonPts.toLocaleString('en-US')}
                  </div>
                  <div className={`text-[11px] font-semibold ${seasonRoi >= 0 ? 'text-emerald-300' : 'text-rose-400'}`}>
                    ROI {seasonRoi >= 0 ? '+' : ''}
                    {seasonRoi}%
                  </div>
                </div>

                <div className="rounded-xl bg-[#070a12] border border-slate-800/80 p-3 space-y-0.5">
                  <div className="text-[11px] text-slate-400">{isEn ? 'Trading' : 'Торговля'}</div>
                  <div className="text-base font-extrabold text-white">
                    {state.stats.tradesCount}{' '}
                    <span className="text-xs font-semibold text-slate-400">{isEn ? 'trades' : 'сд.'}</span>
                  </div>
                  <div className="text-[11px] text-slate-400">
                    {traderStats.closedCount > 0 ? (
                      <>
                        WR <span className="text-emerald-300 font-bold">{traderStats.winRatePct}%</span> · P2P{' '}
                        {state.stats.p2pDealsCount}
                      </>
                    ) : (
                      <>
                        {isEn ? 'Fut:' : 'Фьюч:'} {state.stats.futuresOpened} · P2P {state.stats.p2pDealsCount}
                      </>
                    )}
                  </div>
                </div>

                <div className="rounded-xl bg-[#070a12] border border-slate-800/80 p-3 space-y-0.5">
                  <div className="text-[11px] text-slate-400">{isEn ? 'Progress' : 'Прогресс'}</div>
                  <div className="text-base font-extrabold text-amber-300">
                    {achDone}/{ACHIEVEMENTS.length}{' '}
                    <span className="text-xs font-semibold text-slate-400">{isEn ? 'ach.' : 'дост.'}</span>
                  </div>
                  <div className="text-[11px] text-slate-400">
                    🎖️ {state.seasonMedals.length} · 🔥 {state.loginStreak}
                    {isEn ? 'd' : 'д'}
                  </div>
                </div>
              </div>

              {/* Compact Visual Asset Cards (Clan, Housing, Car) */}
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-xl bg-[#070a12] border border-slate-800/80 p-2.5 text-center space-y-1">
                  <div className="text-lg leading-none">{inClan ? syndicate.icon : '🛡️'}</div>
                  <div className="text-[10px] text-slate-400">{t.navClan}</div>
                  <div className="text-[11px] font-bold text-white truncate">
                    {inClan ? `[${syndicate.tag}]` : isEn ? 'None' : 'Нет'}
                  </div>
                  <div className="text-[10px] text-slate-500 truncate">
                    {inClan ? (isEn ? clanRole.en : clanRole.ru) : isEn ? 'Free agent' : 'Свободный'}
                  </div>
                </div>

                <div className="rounded-xl bg-[#070a12] border border-slate-800/80 p-2.5 text-center space-y-1">
                  <div className="text-lg leading-none">{activeHome.icon}</div>
                  <div className="text-[10px] text-slate-400">{t.housingTitle}</div>
                  <div className="text-[11px] font-bold text-white leading-tight line-clamp-2">
                    {isEn ? activeHome.enName : activeHome.ruName}
                  </div>
                </div>

                <div className="rounded-xl bg-[#070a12] border border-slate-800/80 p-2.5 text-center space-y-1">
                  <div className="text-lg leading-none">{activeCar.icon}</div>
                  <div className="text-[10px] text-slate-400">{t.carsTitle}</div>
                  <div className="text-[11px] font-bold text-white leading-tight line-clamp-2">
                    {isEn ? activeCar.enName : activeCar.ruName}
                  </div>
                </div>
              </div>

              {/* Privacy Toggle */}
              <div className="rounded-xl bg-[#070a12] border border-slate-800/90 p-3 space-y-2">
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
              {/* Trader Statistics Card */}
              <div className="rounded-xl bg-[#070a12] border border-slate-800/90 p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-white">
                    {isEn ? 'Trader Analytics' : 'Статистика трейдера'}
                  </span>
                  <span className="text-[11px] font-mono-num text-slate-400">
                    {isEn ? `Last ${traderStats.closedCount} closed` : `Посл. ${traderStats.closedCount} закр.`}
                  </span>
                </div>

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
                          className="h-full bg-emerald-400 transition-all"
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

              {/* Mini-Games 3-Column Visual Cards (Racing, Mafia, Battleship) */}
              <div className="space-y-2">
                <div className="flex items-center justify-between px-0.5">
                  <span className="text-xs font-extrabold text-white flex items-center gap-1.5">
                    <Gamepad2 className="w-3.5 h-3.5 text-indigo-400" />
                    <span>{isEn ? 'Mini-Games' : 'Мини-игры'}</span>
                  </span>
                  <span className="text-[11px] font-mono-num text-amber-300 font-bold">
                    🏆 {isEn ? 'Daily cups:' : 'Турниры дня:'} {state.dailyTournamentWins}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2 font-mono-num">
                  <div className="rounded-xl bg-[#070a12] border border-amber-500/25 p-2.5 text-center space-y-1">
                    <div className="text-lg leading-none">🏎️</div>
                    <div className="text-[10px] font-bold text-amber-200">{isEn ? 'Racing' : 'Гонки'}</div>
                    <div className="text-base font-extrabold text-white">{state.stats.raceWins || 0}</div>
                    <div className="text-[10px] text-slate-400 leading-tight">
                      {isEn ? 'wins' : 'побед'} · 🏅{state.stats.racePodiums || 0}
                    </div>
                    <div className="text-[10px] text-amber-300/90 font-bold">
                      {state.stats.raceMmr || 1000} MMR
                    </div>
                  </div>

                  <div className="rounded-xl bg-[#070a12] border border-fuchsia-500/25 p-2.5 text-center space-y-1">
                    <div className="text-lg leading-none">🎭</div>
                    <div className="text-[10px] font-bold text-fuchsia-200">{isEn ? 'Mafia' : 'Мафия'}</div>
                    <div className="text-base font-extrabold text-white">{state.stats.mafiaWins || 0}</div>
                    <div className="text-[10px] text-slate-400 leading-tight">
                      {isEn ? 'wins' : 'побед'}
                    </div>
                    <div className="text-[10px] text-slate-500">
                      {state.stats.mafiaGames || 0} {isEn ? 'games' : 'игр'}
                    </div>
                  </div>

                  <div className="rounded-xl bg-[#070a12] border border-sky-500/25 p-2.5 text-center space-y-1">
                    <div className="text-lg leading-none">⚓</div>
                    <div className="text-[10px] font-bold text-sky-200">{isEn ? 'Battleship' : 'Морской бой'}</div>
                    <div className="text-base font-extrabold text-white">{state.stats.battleshipWins || 0}</div>
                    <div className="text-[10px] text-slate-400 leading-tight">
                      PvP {(state.stats.battleshipBotWins || 0) > 0 ? `· 🤖${state.stats.battleshipBotWins}` : ''}
                    </div>
                    <div className="text-[10px] text-slate-500">
                      {state.stats.battleshipGames || 0} {isEn ? 'games' : 'игр'}
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}

          {profileTab === 'trophies' && (
            <>
              {/* Eternal Season Medals */}
              <div className="rounded-xl bg-[#070a12] border border-slate-800/90 p-3 space-y-2">
                <div className="flex items-center justify-between text-xs font-extrabold text-white">
                  <span>{t.eternalMedalsTitle}</span>
                  <span className="font-mono-num text-amber-300">{state.seasonMedals.length}</span>
                </div>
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

              {/* Achievements Visual Grid (includes Racing, Mafia, Battleship & Trading) */}
              <div className="space-y-2">
                <div className="flex items-center justify-between px-0.5 text-xs font-extrabold text-white">
                  <span>{isEn ? 'Achievements' : 'Достижения'}</span>
                  <span className="font-mono-num text-emerald-300">
                    {achDone}/{ACHIEVEMENTS.length}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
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
      </SwipeSheet>

      {/* Layered Profile Style Overlay (Avatar / Avatar Frame / Message Frame) */}
      {customizeOpen && (() => {
        const previewCosmetic = getCosmeticDef(draftCosmeticId);
        const previewMsgFrame = getMessageFrameDef(draftMessageFrameId);
        const ownedCosmetics = new Set(['cos_default', ...state.unlockedCosmetics]);
        const ownedMsgFrames = new Set(['msg_default', ...state.unlockedMessageFrames]);
        const hasChanges =
          draftAvatar !== state.avatar ||
          draftCosmeticId !== state.equippedCosmeticId ||
          draftMessageFrameId !== state.equippedMessageFrameId;

        return (
          <div
            onClick={(e) => {
              e.stopPropagation();
              if (e.target === e.currentTarget) setCustomizeOpen(false);
            }}
            className="fixed inset-0 z-[90] bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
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
                    <span className="text-xs font-extrabold text-white truncate">{playerName}</span>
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

              {/* 3 Segmented Tabs */}
              <div className="px-3 pt-2.5 pb-2 bg-[#0c101b] border-b border-slate-800/70 shrink-0">
                <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-950 border border-slate-800">
                  {(
                    [
                      { id: 'avatar', label: isEn ? 'Avatar' : 'Аватарка' },
                      { id: 'frame', label: isEn ? 'Frame' : 'Рамка' },
                      { id: 'message', label: isEn ? 'Messages' : 'Сообщения' },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setCustomizeTab(tab.id)}
                      className={`h-8 rounded-lg text-[11px] font-extrabold transition ${
                        customizeTab === tab.id
                          ? 'bg-emerald-500 text-slate-950 shadow-sm'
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

interface SettingsModalProps {
  open: boolean;
  state: GameState;
  tgActive: boolean;
  authUserId?: number | null;
  authEmail?: string | null;
  authProvider?: 'telegram' | 'google' | 'email' | null;
  playerName?: string;
  hasOnlineSession?: boolean;
  nicknameChangesLeft?: number;
  serverRegion?: ServerRegion;
  isAdmin?: boolean;
  onClose: () => void;
  onToggleSound: () => void;
  onToggleMusic?: () => void;
  onToggleHaptics?: () => void;
  onToggleLang: () => void;
  onToggleTgNotifications?: () => void;
  onOpenWebAuth?: () => void;
  onSignOutWeb?: () => void;
  onSwitchServerRegion?: (region: ServerRegion) => void;
  onTransferFromPeerServer?: (
    sourceRegion: ServerRegion
  ) => Promise<{ ok: boolean; error?: string }>;
  onOpenChangeNickname?: () => void;
  blockedPlayers?: BlockedPlayerEntry[];
  onUnblockPlayer?: (playerId: string) => void;
  onOpenPrivacy?: () => void;
  onDeleteAccount?: () => Promise<{ ok: boolean; error?: string }>;
  onOpenHelp: () => void;
  onReplayTutorial?: () => void;
  onRateApp?: () => void;
  onOpenAdmin?: () => void;
  onResetLocalTest?: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  state,
  tgActive,
  authUserId,
  authEmail,
  authProvider,
  playerName,
  hasOnlineSession,
  nicknameChangesLeft = 1,
  serverRegion,
  isAdmin,
  onClose,
  onToggleSound,
  onToggleMusic,
  onToggleHaptics,
  onToggleLang,
  onToggleTgNotifications,
  onOpenWebAuth,
  onSignOutWeb,
  onSwitchServerRegion,
  onTransferFromPeerServer,
  onOpenChangeNickname,
  blockedPlayers = [],
  onUnblockPlayer,
  onOpenPrivacy,
  onDeleteAccount,
  onOpenHelp,
  onReplayTutorial,
  onRateApp,
  onOpenAdmin,
}) => {
  const [confirmTransfer, setConfirmTransfer] = useState(false);
  const [transferBusy, setTransferBusy] = useState(false);
  const [transferError, setTransferError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState(false);
  const [legacyEuTransferReady, setLegacyEuTransferReady] = useState(false);
  const [confirmDeleteStep, setConfirmDeleteStep] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const ruAvailable = isRuServerConfigured();
  const euAvailable = isEuServerConfigured();
  const bothServersAvailable = ruAvailable && euAvailable;

  useEffect(() => {
    if (!open) {
      setConfirmTransfer(false);
      setTransferBusy(false);
      setTransferError(null);
      setCopiedId(false);
      setLegacyEuTransferReady(false);
      setConfirmDeleteStep(false);
      setDeleteBusy(false);
      setDeleteError(null);
      return;
    }
    if (!tgActive || !bothServersAvailable) {
      setLegacyEuTransferReady(false);
      return;
    }
    const initData = telegram.getInitData();
    if (!initData) {
      setLegacyEuTransferReady(false);
      return;
    }
    let cancelled = false;
    void Promise.all([
      probeTelegramServerProgress('eu', initData),
      probeTelegramServerProgress('ru', initData),
    ]).then(([euProbe, ruProbe]) => {
      if (cancelled) return;
      const alreadyMigrated = Boolean(ruProbe.migratedFromRegion);
      const eligible = Boolean(euProbe.reachable && euProbe.hasSave && euProbe.legacyTransferEligible && !alreadyMigrated);
      setLegacyEuTransferReady(eligible);
    });
    return () => {
      cancelled = true;
    };
  }, [open, tgActive, bothServersAvailable, serverRegion]);

  if (!open) return null;
  const t = I18N[state.lang];
  const en = state.lang === 'en';
  const migratedFrom =
    typeof (state as unknown as { migratedFromRegion?: unknown }).migratedFromRegion === 'string'
      ? String((state as unknown as { migratedFromRegion?: unknown }).migratedFromRegion)
      : '';

  const showLegacyTgTransfer =
    Boolean(onTransferFromPeerServer) &&
    tgActive &&
    bothServersAvailable &&
    legacyEuTransferReady &&
    !migratedFrom;

  const providerBadge = tgActive
    ? 'Telegram'
    : !hasOnlineSession
      ? en
        ? 'Offline'
        : 'Офлайн'
      : authProvider === 'google'
        ? 'Google'
        : authProvider === 'telegram'
          ? 'Telegram'
          : 'Email';

  const handleRunLegacyTransfer = async () => {
    if (!onTransferFromPeerServer || transferBusy) return;
    setTransferError(null);
    setTransferBusy(true);
    try {
      const res = await onTransferFromPeerServer('eu');
      if (res.ok) {
        setConfirmTransfer(false);
        setLegacyEuTransferReady(false);
      } else {
        const msg =
          res.error === 'already_migrated'
            ? en
              ? 'This account already used its 1-time transfer.'
              : 'Единоразовый перенос уже выполнен.'
            : res.error === 'source_save_empty'
              ? en
                ? 'No legacy Europe save found.'
                : 'На Европе нет сохранения для переноса.'
              : en
                ? 'Transfer failed. Try again.'
                : 'Не удалось перенести. Попробуй ещё раз.';
        setTransferError(msg);
      }
    } finally {
      setTransferBusy(false);
    }
  };

  return (
    <div
      onClick={(e) => e.target === e.currentTarget && onClose()}
      className="fixed inset-0 z-[120] bg-black/80 backdrop-blur-sm safe-pt flex items-end sm:items-center justify-center p-0 sm:p-3"
    >
      <SwipeSheet
        onClose={onClose}
        className="w-full sm:max-w-[380px] max-h-[86dvh] rounded-t-3xl sm:rounded-2xl bg-[#0e1320] border border-slate-700/90 shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Compact Header */}
        <div className="px-3.5 py-2.5 bg-[#080b14] border-b border-slate-800 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2">
            <Settings className="w-4 h-4 text-amber-300 shrink-0" />
            <h2 className="font-extrabold text-sm text-white">{t.settingsTitle}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={en ? 'Close settings' : 'Закрыть настройки'}
            className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3 space-y-2.5 overflow-y-auto custom-scroll">
          {/* Compact Account Bar */}
          <div className="rounded-xl bg-[#080b14] border border-slate-800/90 p-2.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-extrabold text-white truncate">
                    {playerName || 'CryptoHobo'}
                  </span>
                  <span className="text-[10px] font-bold text-emerald-300 shrink-0">
                    · {providerBadge}
                  </span>
                </div>
                {authEmail && !tgActive && (
                  <div className="text-[10.5px] text-slate-400 truncate">{authEmail}</div>
                )}
              </div>
              {authUserId && (
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(String(authUserId)).catch(() => {});
                    setCopiedId(true);
                    window.setTimeout(() => setCopiedId(false), 1500);
                  }}
                  title={en ? 'Copy ID' : 'Скопировать ID'}
                  className="px-2 py-1 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700 font-mono-num text-[10px] text-slate-300 shrink-0"
                >
                  {copiedId ? '✓ ID' : `ID ${authUserId}`}
                </button>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              {hasOnlineSession && onOpenChangeNickname && (
                <button
                  type="button"
                  onClick={onOpenChangeNickname}
                  className="flex-1 h-8 px-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-[11px] font-bold text-slate-200 flex items-center justify-center gap-1.5 transition truncate"
                >
                  {nicknameChangesLeft > 0 ? (
                    <Pencil className="w-3 h-3 text-amber-300 shrink-0" />
                  ) : (
                    <Lock className="w-3 h-3 text-slate-500 shrink-0" />
                  )}
                  <span className="truncate">
                    {en ? 'Nickname' : 'Ник'} ({nicknameChangesLeft > 0 ? '1' : '0'})
                  </span>
                </button>
              )}

              {!tgActive && (onOpenWebAuth || onSignOutWeb) && (
                hasOnlineSession
                  ? onSignOutWeb && (
                      <button
                        type="button"
                        onClick={onSignOutWeb}
                        className="flex-1 h-8 px-2.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-[11px] font-bold text-rose-200 flex items-center justify-center gap-1.5 transition"
                      >
                        <LogOut className="w-3.5 h-3.5 text-rose-300 shrink-0" />
                        <span>{en ? 'Sign Out' : 'Выйти'}</span>
                      </button>
                    )
                  : onOpenWebAuth && (
                      <button
                        type="button"
                        onClick={onOpenWebAuth}
                        className="flex-1 h-8 px-2.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/45 text-[11px] font-bold text-emerald-200 flex items-center justify-center gap-1.5 transition"
                      >
                        <LogIn className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                        <span>{en ? 'Sign In' : 'Войти'}</span>
                      </button>
                    )
              )}
            </div>
          </div>

          {/* Compact Server Switcher + Legacy-Only Telegram Transfer */}
          {serverRegion && (
            <div className="rounded-xl bg-[#080b14] border border-slate-800/90 p-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-extrabold text-slate-200 flex items-center gap-1.5">
                  <Server className="w-3.5 h-3.5 text-sky-400" />
                  <span>{en ? 'Server' : 'Сервер'}</span>
                </span>
                <span className="text-[10px] text-slate-500">
                  {en ? 'Separate accounts' : 'Разные аккаунты'}
                </span>
              </div>

              {onSwitchServerRegion && bothServersAvailable ? (
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      if (serverRegion !== 'ru') onSwitchServerRegion('ru');
                    }}
                    className={`h-9 px-2 rounded-lg border text-xs font-extrabold transition flex items-center justify-center gap-1.5 ${
                      serverRegion === 'ru'
                        ? 'bg-emerald-500/15 border-emerald-400 text-white'
                        : 'bg-[#0e1320] border-slate-800 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <span>🇷🇺</span>
                    <span>{en ? 'Moscow' : 'Москва'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (serverRegion !== 'eu') onSwitchServerRegion('eu');
                    }}
                    className={`h-9 px-2 rounded-lg border text-xs font-extrabold transition flex items-center justify-center gap-1.5 ${
                      serverRegion === 'eu'
                        ? 'bg-sky-500/15 border-sky-400 text-white'
                        : 'bg-[#0e1320] border-slate-800 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <Globe2 className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                    <span>EU / USA</span>
                  </button>
                </div>
              ) : (
                <div className="px-2.5 py-1.5 rounded-lg bg-[#0e1320] border border-slate-800 text-xs font-bold text-slate-200">
                  {serverRegion === 'ru' ? '🇷🇺 ' : '🌍 '}
                  {getServerRegionLabel(serverRegion, state.lang)}
                </div>
              )}

              {/* Strictly only for pre-existing legacy Telegram accounts */}
              {showLegacyTgTransfer && (
                confirmTransfer ? (
                  <div className="rounded-lg bg-sky-950/40 border border-sky-500/40 p-2 space-y-2">
                    <div className="text-[11px] text-sky-100 leading-snug">
                      {en
                        ? 'Transfer your legacy Europe Telegram progress to Moscow (1-time)? Europe & Moscow stay separate afterwards.'
                        : 'Перенести твой старый Telegram-прогресс с Европы на Москву (1 раз)? После переноса серверы останутся разными аккаунтами.'}
                    </div>
                    {transferError && (
                      <div className="text-[11px] text-rose-300 font-semibold">{transferError}</div>
                    )}
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        disabled={transferBusy}
                        onClick={() => {
                          setConfirmTransfer(false);
                          setTransferError(null);
                        }}
                        className="h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-bold"
                      >
                        {en ? 'Cancel' : 'Отмена'}
                      </button>
                      <button
                        type="button"
                        disabled={transferBusy}
                        onClick={() => void handleRunLegacyTransfer()}
                        className="h-8 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-[11px] font-extrabold flex items-center justify-center gap-1 disabled:opacity-60"
                      >
                        {transferBusy && <RefreshCw className="w-3 h-3 animate-spin" />}
                        <span>{en ? 'Transfer' : 'Перенести'}</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setTransferError(null);
                      setConfirmTransfer(true);
                    }}
                    className="w-full h-9 px-2.5 rounded-lg bg-sky-500/12 hover:bg-sky-500/22 border border-sky-500/40 flex items-center justify-center gap-1.5 text-[11px] font-extrabold text-sky-200 transition"
                  >
                    <ArrowRightLeft className="w-3.5 h-3.5 text-sky-300 shrink-0" />
                    <span>
                      {en ? 'Transfer legacy save EU → Moscow (1x)' : 'Перенести прогресс Европа → Москва (1 раз)'}
                    </span>
                  </button>
                )
              )}
            </div>
          )}

          {/* Compact Quick Toggles Grid */}
          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onToggleSound}
                className={`flex-1 min-w-0 h-11 px-2 rounded-xl border flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold transition active:scale-95 ${
                  state.soundEnabled
                    ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-200'
                    : 'bg-[#080b14] border-slate-800 text-slate-400'
                }`}
              >
                {state.soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                <span className="truncate">{en ? 'Sound' : 'Звук'}</span>
              </button>

              {onToggleMusic && (
                <button
                  type="button"
                  onClick={onToggleMusic}
                  className={`flex-1 min-w-0 h-11 px-2 rounded-xl border flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold transition active:scale-95 ${
                    state.musicEnabled !== false
                      ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-200'
                      : 'bg-[#080b14] border-slate-800 text-slate-400'
                  }`}
                >
                  <Music className="w-3.5 h-3.5" />
                  <span className="truncate">{en ? 'Music' : 'Музыка'}</span>
                </button>
              )}

              {onToggleHaptics && (
                <button
                  type="button"
                  onClick={onToggleHaptics}
                  className={`flex-1 min-w-0 h-11 px-2 rounded-xl border flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold transition active:scale-95 ${
                    state.hapticsEnabled !== false
                      ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-200'
                      : 'bg-[#080b14] border-slate-800 text-slate-400'
                  }`}
                >
                  <Smartphone className="w-3.5 h-3.5" />
                  <span className="truncate">{en ? 'Haptic' : 'Вибро'}</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onToggleLang}
                className="flex-1 min-w-0 h-11 px-2 rounded-xl bg-[#080b14] border border-slate-800 hover:border-slate-600 flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold text-slate-200 transition active:scale-95"
              >
                <Languages className="w-3.5 h-3.5 text-sky-400" />
                <span>{state.lang.toUpperCase()}</span>
              </button>

              {onToggleTgNotifications && (
                <button
                  type="button"
                  onClick={onToggleTgNotifications}
                  className={`flex-1 min-w-0 h-11 px-2 rounded-xl border flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold transition active:scale-95 ${
                    state.tgNotificationsEnabled !== false
                      ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-200'
                      : 'bg-[#080b14] border-slate-800 text-slate-400'
                  }`}
                >
                  {state.tgNotificationsEnabled !== false ? (
                    <Bell className="w-3.5 h-3.5" />
                  ) : (
                    <BellOff className="w-3.5 h-3.5" />
                  )}
                  <span className="truncate">{en ? 'Alerts' : isNativeApp() ? 'Уведомл.' : 'TG-бот'}</span>
                </button>
              )}
            </div>
            {onToggleTgNotifications && state.tgNotificationsEnabled !== false && (
              <div className="text-[10px] text-slate-400 px-1 leading-snug">
                {en
                  ? 'Bot pushes: P2P deals, limit fills, futures TP/SL, Race/Mafia/Battleship rooms, clan & Weekend Sprint.'
                  : 'Пуши бота: P2P, лимитки, TP/SL фьючерсов, комнаты гонок и мини-игр, клан и рывок выходного дня.'}
              </div>
            )}
          </div>

          {/* Utility Actions */}
          <div className="space-y-1.5 pt-2 border-t border-slate-800/80">
            <button
              type="button"
              onClick={onOpenHelp}
              className="w-full h-9 px-3 rounded-xl bg-[#080b14] hover:bg-slate-900 border border-slate-800 hover:border-slate-600 flex items-center justify-between gap-2 text-xs font-bold text-slate-200 transition active:scale-[0.99]"
            >
              <span className="flex items-center gap-2 min-w-0">
                <HelpCircle className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                <span className="truncate">{t.helpTitle}</span>
              </span>
              <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
            </button>

            {onReplayTutorial && (
              <button
                type="button"
                onClick={onReplayTutorial}
                className="w-full h-9 px-3 rounded-xl bg-[#080b14] hover:bg-slate-900 border border-slate-800 hover:border-amber-400/50 flex items-center justify-between gap-2 text-xs font-bold text-slate-200 transition active:scale-[0.99]"
              >
                <span className="flex items-center gap-2 min-w-0">
                  <GraduationCap className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span className="truncate">{en ? 'Replay Tutorial' : 'Пройти обучение заново'}</span>
                </span>
                <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
              </button>
            )}

            {onOpenPrivacy && (
              <button
                type="button"
                onClick={onOpenPrivacy}
                className="w-full h-9 px-3 rounded-xl bg-[#080b14] hover:bg-slate-900 border border-slate-800 hover:border-emerald-400/50 flex items-center justify-between gap-2 text-xs font-bold text-slate-200 transition active:scale-[0.99]"
              >
                <span className="flex items-center gap-2 min-w-0">
                  <FileText className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span className="truncate">
                    {en ? 'Privacy Policy & Terms' : 'Политика конфиденциальности'}
                  </span>
                </span>
                <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
              </button>
            )}

            {onRateApp && isStoreReviewConfigured() && (
              <button
                type="button"
                onClick={onRateApp}
                className="w-full h-9 px-3 rounded-xl bg-[#080b14] hover:bg-slate-900 border border-slate-800 hover:border-amber-400/50 flex items-center justify-between gap-2 text-xs font-bold text-slate-200 transition active:scale-[0.99]"
              >
                <span className="flex items-center gap-2 min-w-0">
                  <Star className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span className="truncate">
                    {en
                      ? `Rate on ${getStoreDisplayName('en')}`
                      : `Оценить в ${getStoreDisplayName('ru')}`}
                  </span>
                </span>
                <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
              </button>
            )}
          </div>

          {blockedPlayers.length > 0 && onUnblockPlayer && (
            <div className="rounded-xl bg-[#080b14] border border-slate-800/90 p-2.5 space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-bold text-slate-300">
                <span className="flex items-center gap-1.5">
                  <Ban className="w-3.5 h-3.5 text-rose-400" />
                  <span>{en ? 'Blocked players' : 'Чёрный список'}</span>
                </span>
                <span className="font-mono-num text-slate-400">{blockedPlayers.length}</span>
              </div>
              <div className="space-y-1 max-h-28 overflow-y-auto custom-scroll pr-0.5">
                {blockedPlayers.map((bp) => (
                  <div
                    key={bp.id}
                    className="flex items-center justify-between gap-2 px-2 py-1 rounded-lg bg-[#0e1320] border border-slate-800/80 text-[11px]"
                  >
                    <span className="text-slate-200 font-semibold truncate">{bp.nick}</span>
                    <button
                      type="button"
                      onClick={() => onUnblockPlayer(bp.id)}
                      className="px-2 py-0.5 rounded bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/35 text-emerald-200 text-[10px] font-bold shrink-0 transition"
                    >
                      {en ? 'Unblock' : 'Разблок.'}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {isAdmin && onOpenAdmin && (
            <button
              type="button"
              onClick={onOpenAdmin}
              className="w-full h-9 px-3 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/45 flex items-center justify-between gap-2 text-xs text-amber-200 font-bold transition"
            >
              <span className="flex items-center gap-1.5">
                <Shield className="w-3.5 h-3.5 text-amber-300" />
                <span>{en ? 'Admin Panel' : 'Админ-панель'}</span>
              </span>
              <ChevronRight className="w-4 h-4 text-amber-300" />
            </button>
          )}

          {hasOnlineSession && onDeleteAccount && (
            <div className="pt-2 border-t border-slate-800/80 space-y-1.5">
              {!confirmDeleteStep ? (
                <button
                  type="button"
                  onClick={() => {
                    setDeleteError(null);
                    setConfirmDeleteStep(true);
                  }}
                  className="w-full h-9 px-3 rounded-xl bg-rose-950/35 hover:bg-rose-950/55 border border-rose-500/35 flex items-center justify-between gap-2 text-xs font-bold text-rose-200 transition active:scale-[0.99]"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <Trash2 className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                    <span className="truncate">
                      {en ? 'Delete Account & Data' : 'Удалить аккаунт и данные'}
                    </span>
                  </span>
                  <ChevronRight className="w-4 h-4 text-rose-400/70 shrink-0" />
                </button>
              ) : (
                <div className="rounded-xl bg-rose-950/45 border border-rose-500/50 p-2.5 space-y-2">
                  <div className="flex items-start gap-2 text-[11px] text-rose-100 leading-snug">
                    <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                    <div>
                      <div className="font-extrabold">
                        {en ? 'Permanent Account Deletion' : 'Безвозвратное удаление аккаунта'}
                      </div>
                      <p className="text-rose-200/85 mt-0.5">
                        {en
                          ? 'Your profile, cloud progress, messages, ⭐ balance, and P2P deals will be permanently erased.'
                          : 'Профиль, облачный прогресс, переписка, баланс ⭐ и сделки будут удалены навсегда без восстановления.'}
                      </p>
                    </div>
                  </div>
                  {deleteError && (
                    <div className="text-[11px] font-semibold text-rose-300">{deleteError}</div>
                  )}
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      disabled={deleteBusy}
                      onClick={() => {
                        setConfirmDeleteStep(false);
                        setDeleteError(null);
                      }}
                      className="h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-bold"
                    >
                      {en ? 'Cancel' : 'Отмена'}
                    </button>
                    <button
                      type="button"
                      disabled={deleteBusy}
                      onClick={async () => {
                        if (deleteBusy) return;
                        setDeleteError(null);
                        setDeleteBusy(true);
                        try {
                          const res = await onDeleteAccount();
                          if (!res.ok) {
                            setDeleteError(
                              en
                                ? 'Could not delete account right now. Check connection and try again.'
                                : 'Не удалось удалить аккаунт. Проверь соединение и попробуй снова.'
                            );
                          }
                        } finally {
                          setDeleteBusy(false);
                        }
                      }}
                      className="h-8 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-extrabold flex items-center justify-center gap-1 disabled:opacity-60"
                    >
                      {deleteBusy && <RefreshCw className="w-3 h-3 animate-spin" />}
                      <span>{en ? 'Delete Forever' : 'Удалить навсегда'}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </SwipeSheet>
    </div>
  );
};

interface WorkShiftOverlayProps {
  state: GameState;
  nowMs: number;
  unreadDmCount?: number;
  onOpenChat: () => void;
}

export const WorkShiftOverlay: React.FC<WorkShiftOverlayProps> = ({
  state,
  nowMs,
  unreadDmCount = 0,
  onOpenChat,
}) => {
  const activeJob = state.activeSideJob;
  const [smoothNowMs, setSmoothNowMs] = useState(nowMs);

  useEffect(() => {
    setSmoothNowMs(nowMs);
  }, [nowMs]);

  useEffect(() => {
    if (!activeJob) return;
    setSmoothNowMs(Date.now());
    const id = window.setInterval(() => setSmoothNowMs(Date.now()), 100);
    return () => window.clearInterval(id);
  }, [activeJob]);

  if (!activeJob) return null;

  const isEn = state.lang === 'en';
  const totalMs = Math.max(1000, activeJob.endsAtMs - activeJob.startedAtMs);
  const remainingMs = Math.max(0, activeJob.endsAtMs - smoothNowMs);
  const leftSec = Math.max(0, Math.ceil(remainingMs / 1000));
  const progress = Math.max(0, Math.min(1, 1 - remainingMs / totalMs));
  const jobMeta = SIDE_JOB_META[activeJob.job];
  const jobLabel = jobMeta
    ? isEn
      ? jobMeta.enShiftLabel
      : jobMeta.ruShiftLabel
    : isEn
      ? 'Work shift'
      : 'Смена';
  const hasUnread =
    state.unreadChat || (hasClan(state) && state.unreadClanChat) || unreadDmCount > 0;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-4">
      <div className="w-full max-w-sm rounded-3xl bg-[#0c101b] border border-amber-400/40 p-6 text-center space-y-4 shadow-2xl">
        <div className="w-12 h-12 rounded-2xl bg-amber-500/15 border border-amber-400/35 text-amber-300 flex items-center justify-center mx-auto text-2xl">
          {jobMeta?.icon ?? '💼'}
        </div>

        <div className="space-y-1.5">
          <div className="font-extrabold text-base text-white flex items-center justify-center gap-1.5">
            <Briefcase className="w-4 h-4 text-amber-300 shrink-0" />
            <span>{jobLabel}</span>
          </div>
          <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-lg bg-[#070a12] border border-slate-800 text-[11px] text-slate-300">
            <span>⏸️ {isEn ? 'Market paused' : 'Биржа на паузе'}</span>
            <span className="text-slate-600">·</span>
            <span>💬 {isEn ? 'Chat open' : 'Чат открыт'}</span>
          </div>
        </div>

        <div className="space-y-2">
          <div className="text-3xl font-extrabold text-amber-300 font-mono-num">{leftSec}s</div>
          <div className="h-2 rounded-full bg-slate-800/90 overflow-hidden">
            <div
              className="h-full w-full origin-left bg-gradient-to-r from-amber-400 to-emerald-400 transition-transform duration-100 ease-linear"
              style={{ transform: `scaleX(${Math.max(0.03, progress)})` }}
            />
          </div>
          <div className="text-xs text-emerald-300 font-bold font-mono-num">
            +{formatUsd(activeJob.payout, 0)} · <span className="text-rose-300">🧠 -{activeJob.stressGain}</span>
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenChat}
          className="relative w-full min-h-[44px] px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center justify-center gap-2 transition active:scale-[0.98]"
        >
          <MessageSquare className="w-4 h-4" />
          <span>{isEn ? 'Open Chat' : 'Открыть чат'}</span>
          {unreadDmCount > 0 ? (
            <span className="px-1.5 py-0.5 rounded-full bg-emerald-400 text-slate-950 text-[10px] font-extrabold font-mono-num leading-none shadow-[0_0_8px_rgba(52,211,153,0.75)]">
              {unreadDmCount > 9 ? '9+' : unreadDmCount}
            </span>
          ) : (
            hasUnread && <span className="w-2 h-2 rounded-full bg-emerald-300 shrink-0" />
          )}
        </button>
      </div>
    </div>
  );
};

interface SleepOverlayProps {
  state: GameState;
}

export const SleepOverlay: React.FC<SleepOverlayProps> = ({ state }) => {
  if (state.sleepSecLeft <= 0) return null;
  const sb = getShopBonuses(state);
  const focusGain = 45 + sb.sleepFocusBonus;
  const stressRelief = 25 + sb.sleepStressRelief;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-4">
      <div className="w-full max-w-sm rounded-3xl bg-[#0c101b] border border-sky-400/40 p-6 text-center space-y-3 shadow-2xl">
        <div className="w-12 h-12 rounded-2xl bg-sky-500/15 border border-sky-400/35 text-sky-300 flex items-center justify-center mx-auto">
          <Moon className="w-6 h-6" />
        </div>
        <div className="font-extrabold text-base text-white">
          {state.lang === 'en' ? 'Napping on the block...' : 'Сон на районе...'}
        </div>
        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#070a12] border border-slate-800 text-[11px] text-slate-300">
          <Clock className="w-3 h-3 text-sky-300 shrink-0" />
          <span>{state.lang === 'en' ? 'Market runs live' : 'Рынок идёт в реальном времени'}</span>
        </div>
        <div className="text-3xl font-extrabold text-sky-300 font-mono-num">{state.sleepSecLeft}s</div>
        <div className="text-xs text-emerald-300 font-bold font-mono-num">
          ⚡ +{focusGain} · <span className="text-sky-300">🧠 +{stressRelief}</span>
        </div>
      </div>
    </div>
  );
};

interface GameOverModalProps {
  state: GameState;
  coins: Coin[];
  onRestart: () => void;
  onShare: () => void;
}

export const GameOverModal: React.FC<GameOverModalProps> = ({ state, onRestart, onShare }) => {
  if (!state.gameOverReason) return null;
  const t = I18N[state.lang];
  const achCount = ACHIEVEMENTS.filter((a) => Boolean(state.upgrades[`ach_${a.id}`])).length;

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl bg-[#0c101b] border border-rose-500/45 p-5 space-y-4 shadow-2xl text-center">
        <div className="w-12 h-12 rounded-2xl bg-rose-500/20 border border-rose-400/40 text-rose-300 flex items-center justify-center mx-auto">
          <Skull className="w-6 h-6" />
        </div>
        <div className="space-y-1">
          <h2 className="text-lg font-extrabold text-white">{t.bankruptcyTitle}</h2>
          <p className="text-xs text-slate-300 leading-relaxed">{t.bankruptcySub}</p>
        </div>
        <div className="grid grid-cols-2 gap-2 text-left font-mono-num">
          <div className="rounded-xl bg-[#070a12] border border-slate-800 p-2.5">
            <div className="text-[11px] text-slate-400">{t.dayLabel}</div>
            <div className="text-sm font-bold text-white">{state.day}</div>
          </div>
          <div className="rounded-xl bg-[#070a12] border border-slate-800 p-2.5">
            <div className="text-[11px] text-slate-400">
              {state.lang === 'en' ? 'Peak Net Worth' : 'Пик капитала'}
            </div>
            <div className="text-sm font-bold text-emerald-400">{formatUsd(state.peakNetWorth, 0)}</div>
          </div>
          <div className="rounded-xl bg-[#070a12] border border-slate-800 p-2.5">
            <div className="text-[11px] text-slate-400">
              {state.lang === 'en' ? 'Trades' : 'Сделок'}
            </div>
            <div className="text-sm font-bold text-white">{state.stats.tradesCount}</div>
          </div>
          <div className="rounded-xl bg-[#070a12] border border-slate-800 p-2.5">
            <div className="text-[11px] text-slate-400">{t.achTab}</div>
            <div className="text-sm font-bold text-amber-300">
              {achCount}/{ACHIEVEMENTS.length}
            </div>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={onShare}
            className="w-full min-h-[44px] rounded-xl bg-indigo-600/25 hover:bg-indigo-600/35 border border-indigo-400/45 text-indigo-100 text-xs font-bold flex items-center justify-center gap-1.5 transition"
          >
            <Share2 className="w-4 h-4" />
            <span>{t.shareBtn}</span>
          </button>
          <button
            type="button"
            onClick={onRestart}
            className="w-full min-h-[44px] rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition"
          >
            <RotateCcw className="w-4 h-4" />
            <span>{t.newRunBtn}</span>
          </button>
        </div>
      </div>
    </div>
  );
};

interface MobilePortfolioModalProps {
  open: boolean;
  initialTab?: 'assets' | 'vault';
  nowMs?: number;
  state: GameState;
  coins: Coin[];
  onClose: () => void;
  onUseVaultEnergy: () => void;
  onUseVaultAntistress: () => void;
  onUseVaultTicket: (ticketId: BoostVaultTicketId) => void;
}

export const MobilePortfolioModal: React.FC<MobilePortfolioModalProps> = ({
  open,
  initialTab = 'assets',
  nowMs = Date.now(),
  state,
  coins,
  onClose,
  onUseVaultEnergy,
  onUseVaultAntistress,
  onUseVaultTicket,
}) => {
  const [tab, setTab] = useState<'assets' | 'vault'>(initialTab);

  useEffect(() => {
    if (open) {
      setTab(initialTab);
    }
  }, [open, initialTab]);

  if (!open) return null;
  const t = I18N[state.lang];
  const en = state.lang === 'en';
  const vaultBadgeCount = getVaultBadgeCount(state.boostVault);
  const netWorth = getNetWorth(state, coins);
  const grossAssets = getGrossAssets(state, coins);
  const sb = getShopBonuses(state);
  const career = getCareerProgress(netWorth);
  const seasonPts = getSeasonPoints(state, netWorth);
  const league = getLeagueProgress(seasonPts);
  const syndicate = getPlayerSyndicateInfo(state);
  const cosmetic = getCosmeticDef(state.equippedCosmeticId);
  const activeHome = HOUSING.find((h) => h.id === state.housingId) || HOUSING[0];
  const activeCar = CARS.find((c) => c.id === state.carId) || CARS[0];
  const ownedUpgrades = UPGRADES.filter((u) => Boolean(state.upgrades[u.id])).length;

  return (
    <div
      onClick={(e) => e.target === e.currentTarget && onClose()}
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <SwipeSheet
        onClose={onClose}
        className="w-full sm:max-w-md max-h-[85vh] rounded-t-3xl sm:rounded-2xl bg-[#0c101b] border border-slate-700/90 flex flex-col overflow-hidden"
      >
        <div className="px-4 py-3 bg-[#070a12] border-b border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Wallet className="w-4 h-4 text-emerald-400" />
            <span className="font-bold text-sm text-white">{t.portfolioSidebarTitle}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Portfolio 2-tab switcher: Assets / Boost Vault */}
        <div className="px-3.5 pt-3 pb-1 bg-[#0c101b]">
          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#070a12] border border-slate-800/80">
            <button
              type="button"
              onClick={() => setTab('assets')}
              className={`min-h-[36px] px-2.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition ${
                tab === 'assets'
                  ? 'bg-emerald-500/20 border border-emerald-400/45 text-emerald-200'
                  : 'border border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <Wallet className="w-3.5 h-3.5 shrink-0" />
              <span>{en ? 'Assets' : 'Активы'}</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('vault')}
              className={`min-h-[36px] px-2.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition ${
                tab === 'vault'
                  ? 'bg-amber-500/20 border border-amber-400/45 text-amber-200'
                  : 'border border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <Package className="w-3.5 h-3.5 shrink-0" />
              <span>{en ? 'Boost Vault' : 'Склад бустов'}</span>
              {vaultBadgeCount > 0 && (
                <span className="px-1.5 py-[1px] rounded-md bg-amber-400 text-slate-950 text-[10px] font-extrabold font-mono-num leading-none">
                  {vaultBadgeCount > 9 ? '9+' : vaultBadgeCount}
                </span>
              )}
            </button>
          </div>
        </div>

        <div className="p-3.5 space-y-3 overflow-y-auto custom-scroll">
          {tab === 'vault' ? (
            <BoostVaultPanel
              state={state}
              nowMs={nowMs}
              onUseEnergy={onUseVaultEnergy}
              onUseAntistress={onUseVaultAntistress}
              onUseTicket={onUseVaultTicket}
            />
          ) : (
            <>
              <div className="grid grid-cols-2 gap-2 text-xs font-mono-num">
            <div className="rounded-xl bg-[#070a12] border border-slate-800/80 p-2.5">
              <div className="text-[11px] text-slate-400">{t.netWorthLabel}</div>
              <div className="text-sm font-extrabold text-emerald-400 mt-0.5">{formatUsd(netWorth)}</div>
            </div>
            <div className="rounded-xl bg-[#070a12] border border-slate-800/80 p-2.5">
              <div className="text-[11px] text-slate-400">{t.grossAssetsLabel}</div>
              <div className="text-sm font-extrabold text-slate-100 mt-0.5">{formatUsd(grossAssets)}</div>
            </div>
          </div>

          <div className="rounded-xl bg-[#070a12] border border-slate-800/80 p-3 space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-bold text-amber-200 truncate">
                {career.current.icon} {state.lang === 'en' ? career.current.enTitle : career.current.ruTitle}
              </span>
              <span className="text-[11px] text-slate-400 font-mono-num shrink-0">
                {career.next ? `→ ${formatUsd(career.next.minNetWorth, 0)}` : 'MAX'}
              </span>
            </div>
            <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-amber-400 to-emerald-400 transition-all"
                style={{ width: `${career.progressPct}%` }}
              />
            </div>
            <div className="flex items-center justify-between gap-2 text-[11px] pt-0.5 text-slate-400">
              <span className="truncate">
                {league.current.icon} {state.lang === 'en' ? league.current.enTitle : league.current.ruTitle}
              </span>
              <span className={`font-mono-num font-bold shrink-0 ${cosmetic.accentTextClass}`}>
                {syndicate.tag ? `[${syndicate.tag}]` : state.lang === 'en' ? 'Solo' : 'Соло'} · 🎖️{state.seasonMedals.length}
              </span>
            </div>
          </div>

          <div className="rounded-xl bg-[#070a12] border border-slate-800/80 px-3 py-2 space-y-1">
            {coins.some((c) => Number(state.holdings[c.id] || 0) > 0) ? (
              coins
                .filter((c) => Number(state.holdings[c.id] || 0) > 0)
                .sort(
                  (a, b) =>
                    Number(state.holdings[b.id] || 0) * b.price -
                    Number(state.holdings[a.id] || 0) * a.price
                )
                .map((c) => {
                  const qty = Number(state.holdings[c.id] || 0);
                  const usd = qty * c.price;
                  return (
                    <div
                      key={c.id}
                      className="flex items-center justify-between text-xs py-1.5 border-b border-slate-800/50 last:border-b-0"
                    >
                      <span className="text-slate-300 font-semibold">
                        {c.icon} {c.name}
                      </span>
                      <span className="font-mono-num text-right">
                        <span className="text-sky-300 font-bold">{formatCoinQty(qty, c.id)}</span>
                        <span className="text-slate-500 ml-1.5">({formatUsd(usd)})</span>
                      </span>
                    </div>
                  );
                })
            ) : (
              <div className="py-2 text-center space-y-0.5">
                <div className="text-xs font-bold text-slate-300">{t.emptyPortfolio}</div>
                <div className="text-[11px] text-slate-400">{t.emptyPortfolioHint}</div>
              </div>
            )}
          </div>

          <div className="rounded-xl bg-[#070a12] border border-slate-800/80 p-3 space-y-2 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-400 flex items-center gap-1.5">
                <Home className="w-3.5 h-3.5 text-sky-300" />
                <span>{t.housingTitle}</span>
              </span>
              <span className="font-semibold text-white truncate">
                {activeHome.icon} {state.lang === 'en' ? activeHome.enName : activeHome.ruName}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-400 flex items-center gap-1.5">
                <Car className="w-3.5 h-3.5 text-amber-300" />
                <span>{t.carsTitle}</span>
              </span>
              <span className="font-semibold text-white truncate">
                {activeCar.icon} {state.lang === 'en' ? activeCar.enName : activeCar.ruName}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-400 flex items-center gap-1.5">
                <Wrench className="w-3.5 h-3.5 text-indigo-300" />
                <span>{t.upgradesTitle}</span>
              </span>
              <span className="font-mono-num font-bold text-indigo-300">
                {ownedUpgrades}/{UPGRADES.length}
              </span>
            </div>

            {(sb.tradeEdge > 0 || sb.p2pEdge > 0 || sb.maxFocusBonus > 0 || sb.maxStressBonus > 0) && (
              <div className="pt-2 border-t border-slate-800/80 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-mono-num font-bold">
                <span className="text-slate-400 font-semibold">
                  {state.lang === 'en' ? 'Buffs:' : 'Бонусы:'}
                </span>
                {sb.tradeEdge > 0 && (
                  <span className="text-indigo-300 whitespace-nowrap">
                    -{(sb.tradeEdge * 100).toFixed(1)}% {state.lang === 'en' ? 'slip' : 'спред'}
                  </span>
                )}
                {sb.p2pEdge > 0 && (
                  <span className="text-amber-300 whitespace-nowrap">
                    +{(sb.p2pEdge * 100).toFixed(1)}% P2P
                  </span>
                )}
                {sb.maxFocusBonus > 0 && (
                  <span className="text-emerald-300 whitespace-nowrap">
                    +{sb.maxFocusBonus}⚡/max
                  </span>
                )}
                {sb.maxStressBonus > 0 && (
                  <span className="text-sky-300 whitespace-nowrap">
                    +{sb.maxStressBonus}🧠/max
                  </span>
                )}
              </div>
            )}
          </div>
            </>
          )}
        </div>
      </SwipeSheet>
    </div>
  );
};

interface StarsTopUpModalProps {
  open: boolean;
  lang: Lang;
  storeChannel: StoreChannel;
  starsBalance: number;
  rubPaymentsEnabled: boolean;
  shortageForSku: DonateSkuDef | null;
  busySkuId: string | null;
  dailyAdsUsed: number;
  dailyAdsLimit: number;
  adCooldownSec: number;
  adCountdownSec: number;
  adBusy: boolean;
  onClose: () => void;
  onBuyPack: (packSku: DonateSkuDef) => void;
  onDirectBuySku?: (sku: DonateSkuDef) => void;
  onWatchRewardedAd: () => void;
}

export const StarsTopUpModal: React.FC<StarsTopUpModalProps> = ({
  open,
  lang,
  storeChannel,
  starsBalance,
  rubPaymentsEnabled,
  shortageForSku,
  busySkuId,
  dailyAdsUsed,
  dailyAdsLimit,
  adCooldownSec,
  adCountdownSec,
  adBusy,
  onClose,
  onBuyPack,
  onDirectBuySku,
  onWatchRewardedAd,
}) => {
  if (!open || storeChannel === 'google_play') return null;

  const isEn = lang === 'en';
  const isTelegram = storeChannel === 'telegram';
  const starPacks = DONATE_CATALOG.filter((sku) => sku.category === 'stars');
  const missing = shortageForSku ? Math.max(1, shortageForSku.stars - starsBalance) : 0;
  const recommendedPack =
    missing > 0
      ? starPacks.find((p) => (p.starsCredit ?? p.stars) >= missing) ??
        starPacks[starPacks.length - 1]
      : starPacks.find((p) => p.id === 'sku_stars_100') ?? starPacks[0];

  const adsRemaining = Math.max(0, dailyAdsLimit - dailyAdsUsed);
  const adButtonDisabled = adBusy || adsRemaining <= 0 || adCooldownSec > 0;
  const canDirectCheckout = isTelegram || rubPaymentsEnabled;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <SwipeSheet
        onClose={onClose}
        className="bg-[#0c101b] border border-amber-400/35 rounded-t-3xl sm:rounded-2xl max-w-md w-full p-4 space-y-3 shadow-2xl max-h-[88vh] overflow-y-auto sheet-enter safe-pb-compact"
      >
        <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-800/80">
          <div className="flex items-center gap-2 min-w-0">
            <Star className="w-4 h-4 text-amber-300 fill-amber-300/30 shrink-0" />
            <h3 className="text-sm font-extrabold text-white truncate">
              {isEn ? 'Top Up Stars' : 'Пополнить звёзды'}
            </h3>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-400/35 text-xs font-mono-num font-extrabold text-amber-200 whitespace-nowrap">
              ⭐ {starsBalance}
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label={isEn ? 'Close' : 'Закрыть'}
              className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {shortageForSku && missing > 0 && (
          <div className="rounded-xl bg-amber-500/12 border border-amber-400/45 p-3 space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-extrabold text-amber-200 leading-snug">
                  {isEn ? `Need ${missing} more ⭐` : `Не хватает ещё ${missing} ⭐`}
                </div>
                <div className="text-[11px] text-slate-200 mt-0.5 leading-snug">
                  {isEn ? shortageForSku.enTitle : shortageForSku.ruTitle} ·{' '}
                  <span className="font-mono-num font-bold text-amber-300">
                    {shortageForSku.stars} ⭐
                  </span>{' '}
                  <span className="text-slate-400">
                    ({isEn ? `balance: ${starsBalance} ⭐` : `на балансе: ${starsBalance} ⭐`})
                  </span>
                </div>
              </div>
              <span className="px-2 py-0.5 rounded-md bg-rose-500/20 border border-rose-400/45 text-[11px] font-mono-num font-extrabold text-rose-200 shrink-0 whitespace-nowrap">
                -{missing} ⭐
              </span>
            </div>

            {canDirectCheckout && onDirectBuySku && (
              <button
                type="button"
                disabled={busySkuId === shortageForSku.id}
                onClick={() => onDirectBuySku(shortageForSku)}
                className="w-full min-h-[38px] px-3 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-extrabold flex items-center justify-center gap-1.5 transition disabled:opacity-50 whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {busySkuId === shortageForSku.id
                    ? isEn
                      ? 'Processing...'
                      : 'Оформляем...'
                    : isTelegram
                      ? isEn
                        ? `Pay directly · ${getSkuTgStarsPrice(shortageForSku.stars)} ⭐ TG`
                        : `Оплатить напрямую · ${getSkuTgStarsPrice(shortageForSku.stars)} ⭐ TG`
                      : isEn
                        ? `Buy item directly · ${getSkuRubPrice(shortageForSku.stars)} ₽`
                        : `Купить товар напрямую · ${getSkuRubPrice(shortageForSku.stars)} ₽`}
                </span>
              </button>
            )}
          </div>
        )}

        <div
          className={`rounded-xl border px-2.5 py-2 text-[11px] leading-snug ${
            canDirectCheckout
              ? 'bg-emerald-500/10 border-emerald-400/35 text-emerald-100'
              : 'bg-sky-500/10 border-sky-400/35 text-sky-100'
          }`}
        >
          {isTelegram
            ? isEn
              ? 'Instant ⭐ balance top-up via Telegram Stars.'
              : 'Мгновенное пополнение баланса ⭐ через Telegram Stars.'
            : rubPaymentsEnabled
              ? isEn
                ? 'Instant ⭐ top-up via SBP or bank card (YooKassa).'
                : 'Мгновенное пополнение ⭐ через СБП или карту РФ (ЮKassa).'
              : isEn
                ? 'Card / SBP payments (YooKassa) are completing final verification and will be connected soon. Meanwhile, you can earn ⭐ via ads & promo codes.'
                : 'Оплата картой / СБП (ЮKassa) на финальном подтверждении и скоро заработает! Пока ⭐ можно добирать за рекламу и промокоды.'}
        </div>

        <div className="space-y-1.5">
          {starPacks.map((pack) => {
            const credit = pack.starsCredit ?? pack.stars;
            const rubPrice = getSkuRubPrice(pack.stars);
            const isRecommended = recommendedPack?.id === pack.id;
            const busy = busySkuId === pack.id;

            return (
              <div
                key={pack.id}
                className={`rounded-xl bg-[#070a12] border px-3 py-2.5 flex items-center justify-between gap-2.5 ${
                  isRecommended ? 'border-emerald-400/60' : 'border-slate-800/90'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="text-xl leading-none shrink-0" aria-hidden="true">
                    {pack.icon}
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-xs font-extrabold font-mono-num text-amber-300 whitespace-nowrap">
                        +{credit} ⭐
                      </span>
                      {isRecommended && (
                        <span className="px-1.5 py-[1px] rounded bg-emerald-500/20 border border-emerald-400/45 text-[10px] font-bold text-emerald-200 whitespace-nowrap">
                          {isEn ? 'Best fit' : 'Подходит'}
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-300 font-semibold truncate">
                      {isEn ? pack.enTitle : pack.ruTitle}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={Boolean(busySkuId)}
                  onClick={() => onBuyPack(pack)}
                  className={`min-h-[38px] px-3 rounded-lg border text-xs font-extrabold font-mono-num shrink-0 transition whitespace-nowrap active:scale-95 disabled:opacity-50 ${
                    isRecommended
                      ? 'bg-emerald-500/25 hover:bg-emerald-500/35 border-emerald-400/60 text-emerald-100'
                      : 'bg-amber-500/20 hover:bg-amber-500/30 border-amber-400/45 text-amber-100'
                  }`}
                >
                  {busy
                    ? isEn
                      ? '...'
                      : '...'
                    : isTelegram
                      ? `${getSkuTgStarsPrice(pack.stars)} ⭐ TG`
                      : rubPaymentsEnabled
                        ? `${rubPrice} ₽`
                        : isEn
                          ? `${rubPrice} ₽ · Soon`
                          : `${rubPrice} ₽ · Скоро`}
                </button>
              </div>
            );
          })}
        </div>

        {isRewardedAdsEnabled(storeChannel) && (
          <div className="rounded-xl bg-[#070a12] border border-slate-800/90 px-3 py-2 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[11px] font-bold text-white truncate">
                {isEn ? 'Free Stars for video' : 'Бесплатные ⭐ за видео'}
              </div>
              <div className="text-[10px] font-mono-num text-slate-400">
                +{AD_REWARD_CONFIG.rewardStars} ⭐ · +{AD_REWARD_CONFIG.rewardFocus} ⚡ ({dailyAdsUsed}/{dailyAdsLimit})
              </div>
            </div>

            <button
              type="button"
              disabled={adButtonDisabled}
              onClick={onWatchRewardedAd}
              className="min-h-[36px] px-3 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/45 text-amber-100 text-[11px] font-extrabold flex items-center gap-1.5 shrink-0 transition disabled:opacity-45 whitespace-nowrap"
            >
              <PlayCircle className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              <span>
                {adCountdownSec > 0
                  ? `${adCountdownSec}s...`
                  : adBusy
                    ? isEn
                      ? 'Loading...'
                      : 'Загрузка...'
                    : adsRemaining <= 0
                      ? `${dailyAdsLimit}/${dailyAdsLimit}`
                      : adCooldownSec > 0
                        ? `${adCooldownSec}s`
                        : isEn
                          ? 'Watch Ad'
                          : 'Смотреть'}
              </span>
            </button>
          </div>
        )}
      </SwipeSheet>
    </div>
  );
};

interface PrivacyPolicyModalProps {
  open: boolean;
  lang: Lang;
  storeChannel?: StoreChannel;
  onClose: () => void;
}

export const PrivacyPolicyModal: React.FC<PrivacyPolicyModalProps> = ({
  open,
  lang,
  storeChannel = 'web',
  onClose,
}) => {
  if (!open) return null;
  const isEn = lang === 'en';
  const showAdSdkNote = storeChannel !== 'google_play' && storeChannel !== 'telegram';

  return (
    <div
      onClick={(e) => e.target === e.currentTarget && onClose()}
      className="fixed inset-0 z-[140] bg-black/80 backdrop-blur-sm safe-pt flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <SwipeSheet
        onClose={onClose}
        className="w-full sm:max-w-md max-h-[86dvh] rounded-t-3xl sm:rounded-2xl bg-[#0e1320] border border-slate-700/90 shadow-2xl flex flex-col overflow-hidden"
      >
        <div className="px-4 py-3 bg-[#080b14] border-b border-slate-800 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <FileText className="w-4 h-4 text-emerald-400 shrink-0" />
            <h2 className="font-extrabold text-sm text-white truncate">
              {isEn ? 'Privacy Policy & Rules' : 'Политика конфиденциальности'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isEn ? 'Close' : 'Закрыть'}
            className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center shrink-0 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3 overflow-y-auto custom-scroll text-xs text-slate-200 leading-relaxed">
          <div className="rounded-xl bg-amber-500/10 border border-amber-400/35 p-3 space-y-1">
            <div className="font-extrabold text-amber-200">
              {isEn ? 'Virtual Simulator Disclaimer' : 'Отказ от ответственности (симулятор)'}
            </div>
            <p className="text-[11px] text-amber-100/90">
              {isEn
                ? 'CryptoHobo is an entertainment trading simulator. All coins, balances, P2P trades, futures, and prizes are 100% virtual. There is no real cryptocurrency, financial advice, or cash withdrawal.'
                : 'CryptoHobo — игровой симулятор трейдера. Все монеты, балансы, P2P-сделки, фьючерсы и награды полностью виртуальны. В игре нет реальной криптовалюты, финансовых советов или вывода денег.'}
            </p>
          </div>

          <div className="rounded-xl bg-[#080b14] border border-slate-800 p-3 space-y-1.5">
            <div className="font-extrabold text-white">
              {isEn ? '1. Data We Process' : '1. Какие данные хранятся'}
            </div>
            <ul className="list-disc pl-4 space-y-1 text-[11px] text-slate-300">
              <li>
                {isEn
                  ? 'Account credentials (email, Google ID, or Telegram ID) for cross-device cloud saves.'
                  : 'Данные входа (email, Google ID или Telegram ID) для облачного сохранения прогресса.'}
              </li>
              <li>
                {isEn
                  ? 'Nickname, avatar, virtual portfolio, stats, clan membership, chat/DM messages, and player reports.'
                  : 'Никнейм, аватар, виртуальный портфель, достижения, клан, сообщения в чате/ЛС и жалобы модерации.'}
              </li>
              {showAdSdkNote && (
                <li>
                  {isEn
                    ? 'Rewarded ads SDK (Android builds) may process advertising identifiers for ad rewards.'
                    : 'В Android-сборках с вознаграждаемой рекламой рекламный SDK может использовать рекламный ID.'}
                </li>
              )}
            </ul>
          </div>

          <div className="rounded-xl bg-[#080b14] border border-slate-800 p-3 space-y-1.5">
            <div className="font-extrabold text-white">
              {isEn ? '2. Chat Safety & Account Deletion' : '2. Безопасность чата и удаление аккаунта'}
            </div>
            <p className="text-[11px] text-slate-300">
              {isEn
                ? 'You can report abusive players or block them anytime from chat, DMs, or their profile. You can also erase your account and cloud data permanently via Settings -> Delete Account & Data.'
                : 'Вы можете пожаловаться на нарушителя или заблокировать его в чате, ЛС или профиле. Удалить аккаунт и все облачные данные навсегда можно в Настройках → Удалить аккаунт и данные.'}
            </p>
            <p className="text-[11px] text-slate-400">
              {isEn ? 'Support & Privacy contact:' : 'Почта поддержки и приватности:'}{' '}
              <span className="text-sky-300 font-semibold">support@cryptohobo.ru</span>
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2 pt-0.5">
            <button
              type="button"
              onClick={() => void openExternalUrl('https://cryptohobo.ru/privacy.html')}
              className="h-9 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-sky-300 text-[11px] font-bold transition"
            >
              {isEn ? 'Full Web Policy' : 'Полная версия (сайт)'}
            </button>
            <button
              type="button"
              onClick={() => void openExternalUrl('https://cryptohobo.ru/delete-account.html')}
              className="h-9 px-3 rounded-xl bg-rose-500/12 hover:bg-rose-500/22 border border-rose-500/35 text-rose-200 text-[11px] font-bold transition"
            >
              {isEn ? 'Deletion Guide' : 'Инструкция удаления'}
            </button>
          </div>
        </div>
      </SwipeSheet>
    </div>
  );
};


