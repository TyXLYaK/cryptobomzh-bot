import React, { useEffect, useRef, useState } from 'react';
import {
  X,
  Send,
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
  Flame,
  Target,
  Compass,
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
  ArrowLeft,
  Mail,
  Check,
  CheckCheck,
  UserPlus,
  Sparkles,
  Bell,
  BellOff,
  Gamepad2,
  LogIn,
  LogOut,
  Server,
  Globe2,
  ArrowRightLeft,
  RefreshCw,
} from 'lucide-react';
import {
  ACHIEVEMENTS,
  AVATARS,
  CARS,
  CONTEXT_TOURS,
  DAILY_TASKS,
  GLOSSARY,
  HOUSING,
  I18N,
  MESSAGE_FRAMES,
  STREAK_REWARDS,
  TUTORIAL_CONTENT,
  TUTORIAL_STEPS,
  UPGRADES,
  type TourContextId,
} from '../data/gameData';
import { RoadmapPanel } from './NextStepCard';
import { AvatarDisplay } from './AvatarDisplay';
import { PREMIUM_AVATARS } from '../core/donate';
import { SIDE_JOB_META } from '../core/balance';
import { FEATURE_UNLOCKS } from '../core/unlocks';
import { parseMafiaInviteChatText } from '../core/mafia';
import { parseBattleshipInviteChatText } from '../core/battleship';
import type { CitySubtab, Coin, FeatureUnlockId, GameState, Lang, MarketTradeTab, SocialSubtab, TabId } from '../types/game';
import type { ShopCategory } from './ShopPanel';
import {
  getServerRegionLabel,
  isEuServerConfigured,
  isRuServerConfigured,
  type DmPeer,
  type DmThread,
  type RemoteDirectMessage,
  type ServerRegion,
} from '../utils/api';
import {
  canClaimStreakToday,
  formatCoinQty,
  formatUsd,
  getActiveDailyEvent,
  getCareerProgress,
  getCosmeticDef,
  getGrossAssets,
  getLeagueProgress,
  getMessageFrameDef,
  getNetWorth,
  getNextStreakDay,
  getPlayerClanRole,
  getPlayerSyndicateInfo,
  getSeasonClockState,
  getSeasonLeaderboard,
  getSeasonPoints,
  getSeasonRoiPct,
  getShopBonuses,
  hasClan,
} from '../utils/gameEngine';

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

  return (
    <div
      className="fixed inset-0 z-[65] bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full sm:max-w-md max-h-[88vh] rounded-t-3xl sm:rounded-2xl bg-[#0c101b] border border-amber-400/55 flex flex-col overflow-hidden shadow-2xl unlock-enter">
        <div className="px-4 py-3.5 bg-gradient-to-r from-amber-500/15 via-emerald-500/10 to-transparent border-b border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-11 h-11 rounded-2xl bg-amber-500/15 border border-amber-400/40 flex items-center justify-center text-2xl shrink-0">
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
            className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3.5 overflow-y-auto custom-scroll">
          <p className="text-xs sm:text-[13px] text-slate-100 leading-relaxed font-medium">
            {en ? def.enSummary : def.ruSummary}
          </p>

          <div className="space-y-2">
            <div className="text-[11px] font-bold text-slate-400">
              {en ? 'How it works' : 'Как это работает'}
            </div>
            <div className="space-y-2">
              {steps.map((line, idx) => (
                <div
                  key={idx}
                  className="rounded-xl bg-[#070a12] border border-slate-800/90 px-3 py-2.5 flex items-start gap-2.5"
                >
                  <span className="w-5 h-5 rounded-md bg-emerald-500/15 border border-emerald-400/35 text-emerald-300 text-[11px] font-extrabold font-mono-num flex items-center justify-center shrink-0 mt-0.5">
                    {idx + 1}
                  </span>
                  <p className="text-xs text-slate-200 leading-relaxed">{line}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl bg-amber-950/25 border border-amber-500/35 px-3 py-2.5 space-y-0.5">
            <div className="text-[11px] font-bold text-amber-300">
              {en ? 'Next step' : 'Следующий шаг'}
            </div>
            <p className="text-xs text-amber-100/90 leading-snug">{en ? def.enTip : def.ruTip}</p>
          </div>

          <div className="space-y-2 pt-0.5">
            <button
              type="button"
              onClick={() => onDismiss('tour')}
              className="w-full min-h-[44px] px-4 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 hover:to-teal-300 text-slate-950 text-xs font-black flex items-center justify-center gap-1.5 shadow-[0_8px_22px_rgba(16,185,129,0.28)] transition active:scale-[0.98]"
            >
              <GraduationCap className="w-4 h-4 shrink-0" />
              <span>
                {en ? 'Start Smart Interactive Guide' : 'Перейти к подробному обучению'}
              </span>
            </button>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onDismiss('skip')}
                className="min-h-[42px] px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-bold transition"
              >
                {en ? 'Got it (Skip)' : 'Понятно'}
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
  'city:shop': { icon: '🛍️', ruTitle: 'Город · Магазин', enTitle: 'City · Shop' },
  'city:bank': { icon: '🏦', ruTitle: 'Город · Банк', enTitle: 'City · Bank' },
  'city:jobs': { icon: '🛵', ruTitle: 'Город · Подработки', enTitle: 'City · Side Jobs' },
  'social:top': { icon: '🏆', ruTitle: 'Топ · Рейтинг', enTitle: 'Top · Rankings' },
  'social:season': { icon: '⏳', ruTitle: 'Топ · Сезон', enTitle: 'Top · Season' },
  'social:medals': { icon: '🎖️', ruTitle: 'Топ · Медали', enTitle: 'Top · Medals' },
  clans: { icon: '🛡️', ruTitle: 'Кланы и турнир', enTitle: 'Clans & Tournament' },
  mafia: { icon: '🎭', ruTitle: 'Крипто-Мафия', enTitle: 'Crypto Mafia' },
  battleship: { icon: '⚓', ruTitle: 'Морской бой 1×1', enTitle: 'Battleship 1v1' },
  donate: { icon: '⭐', ruTitle: 'Магазин Stars', enTitle: 'Stars Store' },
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

interface HelpModalProps {
  open: boolean;
  lang: 'ru' | 'en';
  onClose: () => void;
  onReplayTutorial?: () => void;
}

export const HelpModal: React.FC<HelpModalProps> = ({ open, lang, onClose, onReplayTutorial }) => {
  if (!open) return null;
  const t = I18N[lang];

  const sections =
    lang === 'en'
      ? [
          {
            title: '9-Stage Beginner Progression',
            tone: 'text-emerald-300',
            body: 'Start simple with Spot, Shop, and Side Jobs. Bank, P2P, Limit Orders, Options, Top, Listings, Futures, Copy Trade, and Clans unlock step-by-step with built-in guides.',
          },
          {
            title: 'Market (Spot, Limits, Options, Listing, Futures & Copy)',
            tone: 'text-emerald-300',
            body: 'Trade Spot (0.4% base fee) or set Limit Orders, predict 30s/60s Turbo Options, catch Launchpad Listings, open x2–x50 Futures, or mirror top leaders via Copy Trade.',
          },
          {
            title: 'P2P Exchange',
            tone: 'text-indigo-300',
            body: 'Escrow sellers have daily volume caps. Custom orders (±1.5% market band, 1.5% escrow fee) auto-fill when price is in range. Risky P2P carries real scam risk.',
          },
          {
            title: 'City: Shop, Bank & Side Jobs',
            tone: 'text-amber-300',
            body: 'Buy upgrades, housing & cars (raising bank credit & limit slots with weekly upkeep). Side jobs open risk-free at gross assets ≤ $400; debt compounds 5%/day (bankruptcy at $1,800).',
          },
          {
            title: 'Seasons, 20-Level Clans & Chat Frames',
            tone: 'text-sky-300',
            body: '21-day seasons award eternal medals. Join or found a 20-level clan with custom role names, invites from chat/profiles, treasury buffs, and daily Whale Wave tournaments.',
          },
        ]
      : [
          {
            title: 'Пошаговое открытие (9 этапов)',
            tone: 'text-emerald-300',
            body: 'Новички начинают только с базы: Спот, Магазин и Подработки. Далее по очереди открываются Банк, P2P, Лимитки, Опционы, Топ, Листинг, Фьючерсы, Копитрейд и Кланы.',
          },
          {
            title: 'Рынок (Спот, Лимитки, Опционы, Листинг, Фьючерсы и Копитрейд)',
            tone: 'text-emerald-300',
            body: 'Покупай по рынку (от 0.4%) или ставь лимитки, играй на коротких Опционах 30с/60с, входи в Листинги токенов, открывай Фьючерсы до x50 и копируй сделки лидеров рейтинга.',
          },
          {
            title: 'P2P-обменник',
            tone: 'text-indigo-300',
            body: 'У эскроу-продавцов есть дневной лимит объёма. Свои ордера (±1.5% от рынка, комиссия 1.5%) исполняются сами. «Рисковые P2P» дают дисконт с шансом кидка.',
          },
          {
            title: 'Город: Магазин, Банк и Подработки',
            tone: 'text-amber-300',
            body: 'Покупай апгрейды, жильё и авто (растят кредитный лимит и слоты лимиток с расходами/нед). Подработки открыты при активах ≤ $400, банкротство при долге $1,800 (+5%/день).',
          },
          {
            title: 'Сезоны, Кланы (20 ур.) и Движуха китов',
            tone: 'text-sky-300',
            body: 'Раз в 3 недели сезон даёт вечные медали. Вступай или создай клан до 20 уровня (роли, приглашения, девиз, баффы казны), ставь донатные рамки в чат и лови волну китов.',
          },
        ];

  return (
    <div
      onClick={(e) => e.target === e.currentTarget && onClose()}
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div className="w-full sm:max-w-md max-h-[84vh] rounded-t-3xl sm:rounded-2xl bg-[#0c101b] border border-slate-700/90 flex flex-col overflow-hidden">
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
          {onReplayTutorial && (
            <button
              type="button"
              onClick={onReplayTutorial}
              className="w-full min-h-[42px] px-3 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-400/45 flex items-center justify-center gap-2 text-xs text-emerald-200 font-bold transition"
            >
              <GraduationCap className="w-4 h-4 text-emerald-300" />
              <span>{t.replayTutorialBtn}</span>
            </button>
          )}

          {sections.map((s) => (
            <div key={s.title} className="rounded-xl bg-[#070a12] border border-slate-800/90 p-3 space-y-1">
              <div className={`font-bold ${s.tone}`}>{s.title}</div>
              <div className="text-slate-300 leading-relaxed">{s.body}</div>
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
                  className="border-b border-slate-800/60 last:border-b-0 pb-1.5 last:pb-0"
                >
                  <div className="font-bold text-slate-100">{lang === 'en' ? g.enTerm : g.ruTerm}</div>
                  <div className="text-slate-300 leading-relaxed">{lang === 'en' ? g.enBody : g.ruBody}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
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
  onToggleProfileHidden: () => void;
  onShare: () => void;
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
  onToggleProfileHidden,
  onShare,
  onOpenDonate,
  onOpenChangeNickname,
}) => {
  const [editingAvatar, setEditingAvatar] = useState(false);

  useEffect(() => {
    if (!open) setEditingAvatar(false);
  }, [open]);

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

  return (
    <div
      onClick={(e) => e.target === e.currentTarget && onClose()}
      className="fixed inset-0 z-[70] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div className="w-full sm:max-w-md max-h-[88vh] rounded-t-3xl sm:rounded-2xl bg-[#0c101b] border border-slate-700/90 flex flex-col overflow-hidden">
        <div className="px-4 py-3 bg-[#070a12] border-b border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <User className="w-4 h-4 text-emerald-400 shrink-0" />
            <span className="font-bold text-sm text-white truncate">
              {isEn ? 'Player Profile' : 'Карточка профиля'}
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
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

        <div className="p-4 space-y-3.5 overflow-y-auto custom-scroll">
          {/* Identity Banner */}
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setEditingAvatar((v) => !v)}
              title={t.chooseAvatar}
              className={`relative w-14 h-14 rounded-2xl bg-slate-900 border flex items-center justify-center shrink-0 hover:scale-[1.03] active:scale-95 transition ${cosmetic.ringClass}`}
            >
              <span className="w-full h-full rounded-[inherit] overflow-hidden block">
                <AvatarDisplay avatar={state.avatar} emojiClassName="text-3xl" alt={playerName} />
              </span>
              <span className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-slate-800 border border-slate-600 flex items-center justify-center text-slate-200 z-10">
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

          {/* Collapsible Avatar Selector */}
          {editingAvatar && (
            <div className="pt-2.5 border-t border-slate-800/80 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-300">{t.chooseAvatar}</span>
                <button
                  type="button"
                  onClick={() => setEditingAvatar(false)}
                  className="text-[11px] text-emerald-400 font-bold"
                >
                  {isEn ? 'Done' : 'Готово'}
                </button>
              </div>
              <div className="grid grid-cols-5 gap-2">
                {AVATARS.map((av) => (
                  <button
                    key={av}
                    type="button"
                    onClick={() => onSelectAvatar(av)}
                    className={`h-11 rounded-xl text-2xl flex items-center justify-center border transition ${
                      state.avatar === av
                        ? 'bg-amber-400/25 border-amber-400 scale-105'
                        : 'bg-[#070a12] border-slate-800 hover:border-slate-600'
                    }`}
                  >
                    {av}
                  </button>
                ))}
              </div>

              {/* Premium Telegram Stars Avatars */}
              <div className="pt-2.5 border-t border-slate-800/70 space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-amber-200 flex items-center gap-1">
                    <Star className="w-3.5 h-3.5 text-amber-300 fill-amber-300/25 shrink-0" />
                    <span>{isEn ? 'Stars Collector Avatars' : 'Донатные аватарки'}</span>
                  </span>
                  {onOpenDonate && (
                    <button
                      type="button"
                      onClick={onOpenDonate}
                      className="text-[11px] font-bold text-amber-300 hover:text-amber-200 transition whitespace-nowrap"
                    >
                      {isEn ? 'Stars Store →' : 'В магазин →'}
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-4 gap-2">
                  {PREMIUM_AVATARS.map((av) => {
                    const owned = state.unlockedAvatars.includes(av.id);
                    const equipped = state.avatar === av.id;
                    return (
                      <button
                        key={av.id}
                        type="button"
                        onClick={() => {
                          if (owned) onSelectAvatar(av.id);
                          else onOpenDonate?.();
                        }}
                        title={isEn ? av.enTitle : av.ruTitle}
                        className={`relative aspect-square rounded-xl border overflow-hidden flex items-center justify-center transition ${
                          equipped
                            ? 'border-amber-400 ring-1 ring-amber-400/50 scale-[1.03]'
                            : owned
                              ? 'border-emerald-500/45 hover:border-amber-400/70'
                              : 'border-slate-800/90 opacity-60 hover:opacity-90'
                        }`}
                      >
                        <AvatarDisplay
                          avatar={av.id}
                          emojiClassName="text-2xl"
                          alt={isEn ? av.enTitle : av.ruTitle}
                        />
                        {!owned && (
                          <span className="absolute inset-0 bg-slate-950/45 flex items-center justify-center">
                            <Lock className="w-3.5 h-3.5 text-amber-200 drop-shadow" />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* Core Stats 2x2 Grid */}
          <div className="grid grid-cols-2 gap-2 font-mono-num">
            <div className="rounded-xl bg-[#070a12] border border-slate-800/80 p-3 space-y-0.5">
              <div className="text-[11px] text-slate-400">{t.netWorthLabel}</div>
              <div className="text-base font-extrabold text-emerald-400">{formatUsd(netWorth, 0)}</div>
              <div className="text-[11px] text-slate-400">
                {isEn ? 'Peak:' : 'Пик:'} <span className="text-slate-200">{formatUsd(state.peakNetWorth, 0)}</span>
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
                {isEn ? 'Fut:' : 'Фьюч:'} {state.stats.futuresOpened} · P2P: {state.stats.p2pDealsCount}
              </div>
            </div>

            <div className="rounded-xl bg-[#070a12] border border-slate-800/80 p-3 space-y-0.5">
              <div className="text-[11px] text-slate-400">{isEn ? 'Milestones' : 'Прогресс'}</div>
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

          {/* Lifestyle & Clan Summary (clean unboxed hairline list) */}
          <div className="divide-y divide-slate-800/70 border-y border-slate-800/80 text-xs">
            <div className="py-2 flex items-center justify-between gap-2">
              <span className="text-slate-400 flex items-center gap-1.5">
                <Shield className="w-3.5 h-3.5 text-sky-400" />
                <span>{t.navClan}</span>
              </span>
              <span className="font-semibold text-white truncate">
                {inClan
                  ? `${syndicate.icon} [${syndicate.tag}] ${isEn ? syndicate.enName : syndicate.ruName} · ${isEn ? clanRole.en : clanRole.ru}`
                  : isEn
                    ? 'Free agent'
                    : 'Без клана'}
              </span>
            </div>

            <div className="py-2 flex items-center justify-between gap-2">
              <span className="text-slate-400 flex items-center gap-1.5">
                <Home className="w-3.5 h-3.5 text-emerald-400" />
                <span>{t.housingTitle}</span>
              </span>
              <span className="font-semibold text-white truncate">
                {activeHome.icon} {isEn ? activeHome.enName : activeHome.ruName}
              </span>
            </div>

            <div className="py-2 flex items-center justify-between gap-2">
              <span className="text-slate-400 flex items-center gap-1.5">
                <Car className="w-3.5 h-3.5 text-amber-300" />
                <span>{t.carsTitle}</span>
              </span>
              <span className="font-semibold text-white truncate">
                {activeCar.icon} {isEn ? activeCar.enName : activeCar.ruName}
              </span>
            </div>

            <div className="py-2 flex items-center justify-between gap-2">
              <span className="text-slate-400 flex items-center gap-1.5">
                <Trophy className="w-3.5 h-3.5 text-amber-400" />
                <span>{isEn ? 'Daily tournament wins' : 'Победы в турнирах дня'}</span>
              </span>
              <span className="font-bold font-mono-num text-amber-300">{state.dailyTournamentWins}</span>
            </div>

            <div className="py-2 flex items-center justify-between gap-2">
              <span className="text-slate-400 flex items-center gap-1.5">
                <Gamepad2 className="w-3.5 h-3.5 text-indigo-400" />
                <span>{isEn ? 'Mini-game wins' : 'Победы в мини-играх'}</span>
              </span>
              <span className="font-bold font-mono-num text-indigo-200">
                🎭 {state.stats.mafiaWins || 0} · ⚓ {state.stats.battleshipWins || 0}
                {(state.stats.battleshipBotWins || 0) > 0 ? ` · 🤖 ${state.stats.battleshipBotWins}` : ''}
              </span>
            </div>
          </div>

          {/* Medals Showcase (if earned) */}
          {state.seasonMedals.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-slate-400">
                {t.eternalMedalsTitle} ({state.seasonMedals.length})
              </div>
              <div className="flex flex-wrap gap-1.5">
                {state.seasonMedals.slice(0, 6).map((m) => (
                  <span
                    key={m.id}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#070a12] border border-amber-500/30 text-[11px] text-amber-200 font-mono-num"
                  >
                    <span>{m.icon}</span>
                    <span>
                      S{m.season} #{m.rank}
                    </span>
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Privacy Toggle: Hide Profile From Other Players */}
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
                    {isEn ? 'Hide profile from other players' : 'Скрыть профиль от других игроков'}
                  </div>
                  <p className="text-[11px] text-slate-400 leading-snug mt-0.5">
                    {state.profileHidden
                      ? isEn
                        ? 'Your nickname, avatar and stats appear as "Hidden Trader" in rankings and clan roster.'
                        : 'В рейтингах и клане твои имя, аватар и статистика скрыты под маской «Скрытый трейдер».'
                      : isEn
                        ? 'Other players can view your nickname, avatar, league and leaderboard stats.'
                        : 'Другие игроки видят твой ник, аватар, лигу и статистику в таблице лидеров.'}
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

            {state.profileHidden && (
              <div className="pt-2 border-t border-slate-800/80 text-[11px] text-amber-200/90 flex items-center gap-1.5">
                <span>🕵️</span>
                <span>
                  {isEn
                    ? 'Public view: Hidden Trader · Profile stats hidden'
                    : 'Как видят другие: Скрытый трейдер · Статистика скрыта'}
                </span>
              </div>
            )}
          </div>
        </div>
      </div>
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
  onToggleLang: () => void;
  onToggleTgNotifications?: () => void;
  onOpenWebAuth?: () => void;
  onSignOutWeb?: () => void;
  onSwitchServerRegion?: (region: ServerRegion) => void;
  onTransferFromPeerServer?: (
    sourceRegion: ServerRegion
  ) => Promise<{ ok: boolean; error?: string }>;
  onOpenChangeNickname?: () => void;
  onOpenHelp: () => void;
  onReplayTutorial?: () => void;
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
  onToggleLang,
  onToggleTgNotifications,
  onOpenWebAuth,
  onSignOutWeb,
  onSwitchServerRegion,
  onTransferFromPeerServer,
  onOpenChangeNickname,
  onOpenHelp,
  onReplayTutorial,
  onOpenAdmin,
  onResetLocalTest,
}) => {
  const [confirmLocalReset, setConfirmLocalReset] = useState(false);
  const [confirmTransfer, setConfirmTransfer] = useState(false);
  const [transferBusy, setTransferBusy] = useState(false);
  const [transferError, setTransferError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState(false);

  useEffect(() => {
    if (!open) {
      setConfirmLocalReset(false);
      setConfirmTransfer(false);
      setTransferBusy(false);
      setTransferError(null);
      setCopiedId(false);
    }
  }, [open]);

  if (!open) return null;
  const t = I18N[state.lang];
  const en = state.lang === 'en';
  const ruAvailable = isRuServerConfigured();
  const euAvailable = isEuServerConfigured();
  const bothServersAvailable = ruAvailable && euAvailable;
  const otherRegion: ServerRegion | null =
    serverRegion === 'ru' && euAvailable
      ? 'eu'
      : serverRegion === 'eu' && ruAvailable
        ? 'ru'
        : null;
  const migratedFrom =
    typeof (state as unknown as { migratedFromRegion?: unknown }).migratedFromRegion === 'string'
      ? String((state as unknown as { migratedFromRegion?: unknown }).migratedFromRegion)
      : '';

  const providerBadge = tgActive
    ? 'Telegram Mini App'
    : !hasOnlineSession
      ? en
        ? 'Offline'
        : 'Офлайн'
      : authProvider === 'google'
        ? 'Google'
        : authProvider === 'telegram'
          ? 'Telegram'
          : 'Email';

  const handleRunTransfer = async () => {
    if (!otherRegion || !onTransferFromPeerServer || transferBusy) return;
    setTransferError(null);
    setTransferBusy(true);
    try {
      const res = await onTransferFromPeerServer(otherRegion);
      if (res.ok) {
        setConfirmTransfer(false);
      } else {
        const msg =
          res.error === 'source_login_required'
            ? en
              ? `Sign into your ${getServerRegionLabel(otherRegion, state.lang)} account first (or open inside Telegram), then retry.`
              : `Сначала войди в тот же аккаунт на сервере «${getServerRegionLabel(otherRegion, state.lang)}» (или открой через Telegram), затем повтори.`
            : res.error === 'already_migrated'
              ? en
                ? 'This account already used its 1-time progress transfer.'
                : 'На этот аккаунт уже был выполнен единоразовый перенос.'
              : res.error === 'source_save_empty'
                ? en
                  ? 'No saved progress found on the other server.'
                  : 'На другом сервере нет сохранения для переноса.'
                : res.error === 'account_mismatch'
                  ? en
                    ? 'Accounts on Moscow and Europe have different IDs.'
                    : 'Аккаунты на Москве и Европе принадлежат разным профилям.'
                  : en
                    ? 'Transfer failed. Enable VPN if needed and try again.'
                    : 'Не удалось перенести прогресс. Если нужно, включи VPN и попробуй ещё раз.';
        setTransferError(msg);
      }
    } finally {
      setTransferBusy(false);
    }
  };

  return (
    <div
      onClick={(e) => e.target === e.currentTarget && onClose()}
      className="fixed inset-0 z-[120] bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5"
    >
      <div className="w-full max-w-md max-h-[86dvh] rounded-2xl bg-[#0c101b] border border-slate-700/90 shadow-2xl flex flex-col overflow-hidden">
        <div className="px-4 py-3.5 bg-[#070a12] border-b border-slate-800 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-amber-500/15 border border-amber-400/35 flex items-center justify-center">
              <Settings className="w-4 h-4 text-amber-300" />
            </div>
            <div>
              <h2 className="font-extrabold text-sm text-white leading-tight">{t.settingsTitle}</h2>
              <p className="text-[11px] text-slate-400 leading-tight">
                {en ? 'Account, server & game options' : 'Аккаунт, сервер и параметры игры'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={en ? 'Close settings' : 'Закрыть настройки'}
            className="w-9 h-9 rounded-xl bg-slate-800/90 hover:bg-slate-700 border border-slate-700/70 text-slate-200 flex items-center justify-center transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3.5 overflow-y-auto custom-scroll">
          {/* Account Card */}
          <div className="rounded-2xl bg-[#070a12] border border-slate-800/90 p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-extrabold text-white truncate">
                    {playerName || (en ? 'CryptoHobo' : 'КриптоБомж')}
                  </span>
                  <span
                    className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold shrink-0 ${
                      tgActive || hasOnlineSession
                        ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                        : 'bg-slate-800 text-slate-400 border border-slate-700'
                    }`}
                  >
                    {providerBadge}
                  </span>
                </div>
                <div className="text-[11px] text-slate-400 truncate mt-0.5">
                  {tgActive
                    ? en
                      ? 'Synced via Telegram'
                      : 'Привязан к Telegram'
                    : hasOnlineSession
                      ? authEmail || (en ? 'Remembered on this device' : 'Сессия запомнена на устройстве')
                      : en
                        ? 'Local browser save only'
                        : 'Локальный прогресс без входа'}
                </div>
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
                  className="px-2.5 py-1 rounded-lg bg-slate-800/90 hover:bg-slate-700 border border-slate-700/80 font-mono-num text-[11px] text-slate-200 transition shrink-0"
                >
                  {copiedId ? '✓ ID' : `ID ${authUserId}`}
                </button>
              )}
            </div>

            {!tgActive && (onOpenWebAuth || onSignOutWeb) && (
              hasOnlineSession ? (
                onSignOutWeb && (
                  <button
                    type="button"
                    onClick={onSignOutWeb}
                    className="w-full min-h-[42px] px-3 rounded-xl bg-rose-500/12 hover:bg-rose-500/22 border border-rose-500/40 flex items-center justify-center gap-2 text-xs text-rose-200 font-bold transition"
                  >
                    <LogOut className="w-4 h-4 text-rose-300" />
                    <span>{en ? 'Sign Out of Account' : 'Выйти из аккаунта'}</span>
                  </button>
                )
              ) : (
                onOpenWebAuth && (
                  <button
                    type="button"
                    onClick={onOpenWebAuth}
                    className="w-full min-h-[42px] px-3 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/45 flex items-center justify-between gap-2 text-xs text-emerald-200 font-bold transition"
                  >
                    <span className="flex items-center gap-2">
                      <LogIn className="w-4 h-4 text-emerald-300" />
                      <span>
                        {en ? 'Sign In / Create Cloud Account' : 'Войти / Создать онлайн-аккаунт'}
                      </span>
                    </span>
                    <ChevronRight className="w-4 h-4 text-emerald-300" />
                  </button>
                )
              )
            )}

            {hasOnlineSession && onOpenChangeNickname && (
              <button
                type="button"
                onClick={onOpenChangeNickname}
                className={`w-full min-h-[40px] px-3 rounded-xl bg-[#0c101b] border flex items-center justify-between gap-2 text-xs transition ${
                  nicknameChangesLeft > 0
                    ? 'border-amber-500/35 hover:border-amber-400/60 text-slate-100'
                    : 'border-slate-800/80 text-slate-400'
                }`}
              >
                <span className="flex items-center gap-2 font-semibold truncate">
                  {nicknameChangesLeft > 0 ? (
                    <Pencil className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                  ) : (
                    <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                  )}
                  <span className="truncate">{en ? 'Change Nickname' : 'Сменить никнейм'}</span>
                </span>
                <span
                  className={`text-[11px] font-bold font-mono-num shrink-0 ${
                    nicknameChangesLeft > 0 ? 'text-amber-300' : 'text-slate-500'
                  }`}
                >
                  {nicknameChangesLeft > 0
                    ? en
                      ? '1 left'
                      : '1 раз'
                    : en
                      ? 'Used (1/1)'
                      : '1/1'}
                </span>
              </button>
            )}
          </div>

          {/* Server Switcher & One-Time Transfer */}
          {serverRegion && (
            <div className="rounded-2xl bg-[#070a12] border border-slate-800/90 p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-slate-200 flex items-center gap-1.5">
                  <Server className="w-3.5 h-3.5 text-sky-400" />
                  <span>{en ? 'Game Server' : 'Сервер игры'}</span>
                </span>
                <span className="text-[10px] text-slate-400">
                  {en ? 'Separate progress & top' : 'Отдельные аккаунты'}
                </span>
              </div>

              {onSwitchServerRegion && bothServersAvailable ? (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (serverRegion !== 'ru') onSwitchServerRegion('ru');
                    }}
                    className={`min-h-[48px] px-2.5 py-2 rounded-xl border text-left transition flex flex-col justify-center ${
                      serverRegion === 'ru'
                        ? 'bg-emerald-500/15 border-emerald-400 text-white'
                        : 'bg-[#0c101b] border-slate-800 text-slate-400 hover:border-slate-700 hover:text-slate-200'
                    }`}
                  >
                    <span className="text-xs font-extrabold leading-tight">🇷🇺 Москва</span>
                    <span className="text-[10px] text-slate-400 leading-tight mt-0.5">
                      {en ? 'Russia / CIS' : 'РФ / СНГ · Без VPN'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      if (serverRegion !== 'eu') onSwitchServerRegion('eu');
                    }}
                    className={`min-h-[48px] px-2.5 py-2 rounded-xl border text-left transition flex flex-col justify-center ${
                      serverRegion === 'eu'
                        ? 'bg-sky-500/15 border-sky-400 text-white'
                        : 'bg-[#0c101b] border-slate-800 text-slate-400 hover:border-slate-700 hover:text-slate-200'
                    }`}
                  >
                    <span className="text-xs font-extrabold leading-tight flex items-center gap-1">
                      <Globe2 className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                      <span>EU / USA</span>
                    </span>
                    <span className="text-[10px] text-slate-400 leading-tight mt-0.5">
                      {en ? 'Global' : 'Европа и США'}
                    </span>
                  </button>
                </div>
              ) : (
                <div className="px-3 py-2 rounded-xl bg-[#0c101b] border border-slate-800 text-xs font-bold text-slate-100">
                  {serverRegion === 'ru' ? '🇷🇺 ' : '🌍 '}
                  {getServerRegionLabel(serverRegion, state.lang)}
                </div>
              )}

              {onTransferFromPeerServer && otherRegion && (tgActive || hasOnlineSession) && (
                migratedFrom ? (
                  <div className="text-[11px] text-emerald-300/90 px-1">
                    {en
                      ? `Progress transferred from ${migratedFrom.toUpperCase()} server.`
                      : `Прогресс уже перенесён с сервера ${migratedFrom === 'eu' ? 'Европа' : 'Москва'}.`}
                  </div>
                ) : confirmTransfer ? (
                  <div className="rounded-xl bg-sky-950/35 border border-sky-500/40 p-2.5 space-y-2">
                    <div className="text-[11px] text-sky-100 leading-snug">
                      {en
                        ? `Copy your ${getServerRegionLabel(otherRegion, state.lang)} save onto this server (1-time)? Both servers remain independent afterwards.`
                        : `Скопировать твой прогресс с сервера «${getServerRegionLabel(otherRegion, state.lang)}» на текущий (1 раз)? Текущий сейв здесь заменится, а потом серверы останутся разными аккаунтами.`}
                    </div>
                    {transferError && (
                      <div className="text-[11px] text-rose-300 font-semibold leading-snug">
                        {transferError}
                      </div>
                    )}
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        disabled={transferBusy}
                        onClick={() => {
                          setConfirmTransfer(false);
                          setTransferError(null);
                        }}
                        className="min-h-[36px] rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold"
                      >
                        {en ? 'Cancel' : 'Отмена'}
                      </button>
                      <button
                        type="button"
                        disabled={transferBusy}
                        onClick={() => void handleRunTransfer()}
                        className="min-h-[36px] rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-extrabold flex items-center justify-center gap-1.5 disabled:opacity-60"
                      >
                        {transferBusy && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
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
                    className="w-full min-h-[38px] px-3 rounded-xl bg-sky-500/10 hover:bg-sky-500/20 border border-sky-500/35 flex items-center justify-center gap-1.5 text-[11px] font-bold text-sky-200 transition"
                  >
                    <ArrowRightLeft className="w-3.5 h-3.5 text-sky-300 shrink-0" />
                    <span>
                      {otherRegion === 'eu'
                        ? en
                          ? 'Transfer progress from EU → Moscow'
                          : 'Перенести прогресс с Европы → сюда'
                        : en
                          ? 'Transfer progress from Moscow → EU'
                          : 'Перенести прогресс с Москвы → сюда'}
                    </span>
                  </button>
                )
              )}
            </div>
          )}

          {/* Audio / Language / Alerts */}
          <div className="space-y-2">
            <button
              type="button"
              onClick={onToggleSound}
              className="w-full min-h-[44px] px-3 rounded-xl bg-[#070a12] border border-slate-800/80 hover:border-slate-600 flex items-center justify-between gap-2 text-xs transition"
            >
              <span className="flex items-center gap-2 text-slate-200 font-semibold">
                {state.soundEnabled ? (
                  <Volume2 className="w-4 h-4 text-emerald-400" />
                ) : (
                  <VolumeX className="w-4 h-4 text-slate-500" />
                )}
                <span>{state.soundEnabled ? t.soundOnMsg : t.soundOffMsg}</span>
              </span>
              <span
                className={`text-[11px] font-bold font-mono-num ${
                  state.soundEnabled ? 'text-emerald-300' : 'text-slate-500'
                }`}
              >
                {state.soundEnabled ? 'ON' : 'OFF'}
              </span>
            </button>

            <button
              type="button"
              onClick={onToggleLang}
              className="w-full min-h-[44px] px-3 rounded-xl bg-[#070a12] border border-slate-800/80 hover:border-slate-600 flex items-center justify-between gap-2 text-xs transition"
            >
              <span className="flex items-center gap-2 text-slate-200 font-semibold">
                <Languages className="w-4 h-4 text-sky-300" />
                <span>RU / EN</span>
              </span>
              <span className="text-[11px] font-bold font-mono-num text-slate-300">
                {state.lang.toUpperCase()}
              </span>
            </button>

            {onToggleTgNotifications && (
              <button
                type="button"
                onClick={onToggleTgNotifications}
                className="w-full min-h-[44px] px-3 rounded-xl bg-[#070a12] border border-slate-800/80 hover:border-slate-600 flex items-center justify-between gap-2 text-xs transition"
              >
                <span className="flex items-center gap-2 text-slate-200 font-semibold">
                  {state.tgNotificationsEnabled !== false ? (
                    <Bell className="w-4 h-4 text-emerald-400" />
                  ) : (
                    <BellOff className="w-4 h-4 text-slate-500" />
                  )}
                  <span>{en ? 'Telegram Bot Alerts' : 'Уведомления в Telegram'}</span>
                </span>
                <span
                  className={`text-[11px] font-bold font-mono-num ${
                    state.tgNotificationsEnabled !== false ? 'text-emerald-300' : 'text-slate-500'
                  }`}
                >
                  {state.tgNotificationsEnabled !== false ? 'ON' : 'OFF'}
                </span>
              </button>
            )}
          </div>

          {/* Help / Tutorial / Admin / Reset */}
          <div className="space-y-2 pt-2 border-t border-slate-800/80">
            <button
              type="button"
              onClick={onOpenHelp}
              className="w-full min-h-[44px] px-3 rounded-xl bg-[#070a12] border border-slate-800/80 hover:border-slate-600 flex items-center gap-2 text-xs text-slate-200 font-semibold transition"
            >
              <HelpCircle className="w-4 h-4 text-sky-300" />
              <span>{t.helpTitle}</span>
            </button>

            {onReplayTutorial && (
              <button
                type="button"
                onClick={onReplayTutorial}
                className="w-full min-h-[44px] px-3 rounded-xl bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/35 flex items-center gap-2 text-xs text-emerald-200 font-semibold transition"
              >
                <GraduationCap className="w-4 h-4 text-emerald-300" />
                <span>{t.replayTutorialBtn}</span>
              </button>
            )}

            {isAdmin && onOpenAdmin && (
              <button
                type="button"
                onClick={onOpenAdmin}
                className="w-full min-h-[44px] px-3 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/45 flex items-center justify-between gap-2 text-xs text-amber-200 font-bold transition"
              >
                <span className="flex items-center gap-2">
                  <Shield className="w-4 h-4 text-amber-300" />
                  <span>{en ? 'Secret Admin Panel' : 'Секретная Админ-панель'}</span>
                </span>
                <ChevronRight className="w-4 h-4 text-amber-300" />
              </button>
            )}

            {!tgActive && onResetLocalTest && (
              confirmLocalReset ? (
                <div className="rounded-xl bg-rose-950/35 border border-rose-500/45 p-2.5 space-y-2">
                  <div className="text-[11px] text-rose-100 leading-snug">
                    {en
                      ? 'Reset local browser save to Day 1 ($100, 0 trades, starter guide)?'
                      : 'Сбросить локальный прогресс до Дня 1 ($100, 0 сделок и стартовый экран)?'}
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setConfirmLocalReset(false)}
                      className="min-h-[36px] rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold"
                    >
                      {en ? 'Cancel' : 'Отмена'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmLocalReset(false);
                        onResetLocalTest();
                      }}
                      className="min-h-[36px] rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-extrabold"
                    >
                      {en ? 'Reset' : 'Сбросить'}
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmLocalReset(true)}
                  className="w-full min-h-[44px] px-3 rounded-xl bg-rose-500/12 hover:bg-rose-500/22 border border-rose-500/35 flex items-center gap-2 text-xs text-rose-200 font-semibold transition"
                >
                  <RotateCcw className="w-4 h-4 text-rose-300" />
                  <span>
                    {en ? 'Reset to Day 1 (Browser Test)' : 'Сбросить до Дня 1 (тест с нуля)'}
                  </span>
                </button>
              )
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

interface DailyTasksModalProps {
  open: boolean;
  state: GameState;
  onClose: () => void;
  onClaimTask: (taskId: string) => void;
  onClaimStreak: () => void;
}

export const DailyTasksModal: React.FC<DailyTasksModalProps> = ({
  open,
  state,
  onClose,
  onClaimTask,
  onClaimStreak,
}) => {
  if (!open) return null;
  const t = I18N[state.lang];
  const dailyEv = getActiveDailyEvent(state.day);
  const streakAvailable = canClaimStreakToday(state);
  const nextStreakDay = getNextStreakDay(state);

  return (
    <div
      onClick={(e) => e.target === e.currentTarget && onClose()}
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div className="w-full sm:max-w-md max-h-[85vh] rounded-t-3xl sm:rounded-2xl bg-[#0c101b] border border-slate-700/90 flex flex-col overflow-hidden">
        <div className="px-4 py-3 bg-[#070a12] border-b border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Target className="w-4 h-4 text-amber-300" />
            <span className="font-bold text-sm text-white">{t.tasksTab}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3.5 space-y-3 overflow-y-auto custom-scroll">
          {/* 7-Day Login Streak */}
          <div className="rounded-xl bg-[#070a12] border border-slate-800/90 p-2.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-white">
                <Flame className="w-3.5 h-3.5 text-amber-400" />
                <span>{t.streakTitle}</span>
                <span className="text-amber-300 font-mono-num">
                  · {state.loginStreak}
                  {state.lang === 'en' ? 'd' : 'д'}
                </span>
              </div>
              {streakAvailable ? (
                <button
                  type="button"
                  onClick={onClaimStreak}
                  className="px-2.5 py-1 rounded-lg bg-emerald-500/25 hover:bg-emerald-500/35 border border-emerald-400/50 text-emerald-200 text-xs font-bold transition whitespace-nowrap"
                >
                  {t.streakClaimBtn} (+${STREAK_REWARDS[nextStreakDay - 1]?.cash ?? 35})
                </button>
              ) : (
                <span className="text-[11px] text-slate-400 font-semibold">{t.streakClaimedToday}</span>
              )}
            </div>
            <div className="grid grid-cols-7 gap-1 font-mono-num">
              {STREAK_REWARDS.map((sr) => {
                const isNext = streakAvailable && sr.day === nextStreakDay;
                const isClaimed = streakAvailable ? sr.day < nextStreakDay : sr.day <= nextStreakDay;
                return (
                  <div
                    key={sr.day}
                    className={`rounded-lg py-1.5 px-1 text-center border text-[10px] leading-tight ${
                      isNext
                        ? 'bg-amber-500/20 border-amber-400/60 text-amber-100 font-bold'
                        : isClaimed
                          ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                          : 'bg-slate-900/70 border-slate-800 text-slate-500'
                    }`}
                  >
                    <div>D{sr.day}</div>
                    <div className="mt-0.5">${sr.cash}</div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="text-xs text-slate-300 pb-2 border-b border-slate-800/80">
            <span className="font-bold text-indigo-300">
              {t.dailyEventPrefix}: {state.lang === 'en' ? dailyEv.enTitle : dailyEv.ruTitle}
            </span>
            <p className="text-[11px] text-slate-400 mt-0.5">
              {state.lang === 'en' ? dailyEv.enDesc : dailyEv.ruDesc}
            </p>
          </div>

          <div className="space-y-2">
            {DAILY_TASKS.map((task) => {
              const prog = Math.min(task.target, state.dailyStats[task.statKey] || 0);
              const pct = Math.min(100, Math.round((prog / task.target) * 100));
              const claimed = state.claimedDailyTaskIds.includes(task.id);
              const canClaim = !claimed && prog >= task.target;
              const rewards = [
                `+$${task.rewardCash}`,
                task.rewardFocus ? `⚡ +${task.rewardFocus}` : '',
                task.rewardStress ? `🧠 ${task.rewardStress}` : '',
              ]
                .filter(Boolean)
                .join(' · ');

              return (
                <div key={task.id} className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-white truncate">
                        {state.lang === 'en' ? task.enTitle : task.ruTitle}{' '}
                        <span className="text-slate-400 font-normal font-mono-num">
                          ({prog}/{task.target})
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-400 truncate">
                        {state.lang === 'en' ? task.enDesc : task.ruDesc}
                      </div>
                    </div>
                    {claimed ? (
                      <span className="text-[11px] text-slate-500 font-bold shrink-0">{t.claimedBadge}</span>
                    ) : (
                      <button
                        type="button"
                        disabled={!canClaim}
                        onClick={() => onClaimTask(task.id)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold shrink-0 transition whitespace-nowrap ${
                          canClaim
                            ? 'bg-emerald-500/25 hover:bg-emerald-500/35 border border-emerald-400/50 text-emerald-200'
                            : 'bg-slate-800/70 border border-slate-700/60 text-slate-500 cursor-not-allowed'
                        }`}
                      >
                        {t.claimRewardBtn}
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="flex-1 h-1.5 rounded-full bg-slate-800 overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-amber-400 to-emerald-400 transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <span className="text-[11px] text-emerald-300 font-mono-num shrink-0">{rewards}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};

interface RoadmapModalProps {
  open: boolean;
  state: GameState;
  coins: Coin[];
  onClose: () => void;
  onNavigate: (
    tab: TabId,
    citySubtab?: CitySubtab,
    socialSubtab?: SocialSubtab,
    extra?: { marketTab?: MarketTradeTab; shopCategory?: ShopCategory }
  ) => void;
}

export const RoadmapModal: React.FC<RoadmapModalProps> = ({
  open,
  state,
  coins,
  onClose,
  onNavigate,
}) => {
  if (!open) return null;
  const t = I18N[state.lang];

  return (
    <div
      onClick={(e) => e.target === e.currentTarget && onClose()}
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div className="w-full sm:max-w-lg max-h-[88vh] rounded-t-3xl sm:rounded-2xl bg-[#0c101b] border border-slate-700/90 flex flex-col overflow-hidden">
        <div className="px-4 py-3 bg-[#070a12] border-b border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Compass className="w-4 h-4 text-emerald-400" />
            <span className="font-bold text-sm text-white">{t.roadmapTab}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3.5 overflow-y-auto custom-scroll">
          <RoadmapPanel
            state={state}
            coins={coins}
            onNavigate={(tab, citySubtab, socialSubtab, extra) => {
              onClose();
              onNavigate(tab, citySubtab, socialSubtab, extra);
            }}
          />
        </div>
      </div>
    </div>
  );
};

export interface PlayerActionTarget {
  id: string;
  nick: string;
  avatar: string;
  tag?: string;
}

interface PlayerActionModalProps {
  open: boolean;
  lang: Lang;
  target: PlayerActionTarget | null;
  canInviteToClan?: boolean;
  onInviteToClan?: () => void;
  onOpenProfile: () => void;
  onOpenDm: () => void;
  onClose: () => void;
}

export const PlayerActionModal: React.FC<PlayerActionModalProps> = ({
  open,
  lang,
  target,
  canInviteToClan = false,
  onInviteToClan,
  onOpenProfile,
  onOpenDm,
  onClose,
}) => {
  if (!open || !target) return null;
  const isEn = lang === 'en';
  const canDm = /^\d+$/.test(target.id);
  const showInvite = Boolean(canInviteToClan && canDm && !target.tag && onInviteToClan);

  return (
    <div
      onClick={(e) => e.target === e.currentTarget && onClose()}
      className="fixed inset-0 z-[65] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full sm:max-w-xs rounded-t-3xl sm:rounded-2xl bg-[#0c101b] border border-slate-700/90 overflow-hidden shadow-2xl">
        <div className="px-4 py-3.5 bg-[#070a12] border-b border-slate-800 flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-10 h-10 rounded-xl bg-slate-900 border border-slate-700 overflow-hidden inline-flex items-center justify-center shrink-0">
              <AvatarDisplay avatar={target.avatar} emojiClassName="text-xl" alt={target.nick} />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="text-sm font-extrabold text-white truncate">{target.nick}</span>
                {target.tag && (
                  <span className="text-[11px] font-bold font-mono-num text-sky-300 shrink-0">
                    [{target.tag}]
                  </span>
                )}
              </div>
              <div className="text-[11px] text-slate-400">
                {isEn ? 'Choose an action' : 'Выбери действие'}
              </div>
            </div>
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

        <div className="p-3.5 space-y-2">
          <button
            type="button"
            onClick={onOpenProfile}
            className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#070a12] hover:bg-slate-800/85 border border-slate-700/80 text-white text-xs font-bold flex items-center justify-between gap-2 transition active:scale-[0.99]"
          >
            <span className="flex items-center gap-2.5">
              <User className="w-4 h-4 text-sky-400 shrink-0" />
              <span>{isEn ? 'Open Profile' : 'Открыть профиль'}</span>
            </span>
            <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
          </button>

          <button
            type="button"
            disabled={!canDm}
            onClick={onOpenDm}
            className="w-full min-h-[46px] px-3.5 rounded-xl bg-indigo-600/20 hover:bg-indigo-600/30 border border-indigo-400/45 text-indigo-100 text-xs font-bold flex items-center justify-between gap-2 transition active:scale-[0.99] disabled:opacity-45 disabled:cursor-not-allowed"
          >
            <span className="flex items-center gap-2.5">
              <Mail className="w-4 h-4 text-indigo-300 shrink-0" />
              <span>{isEn ? 'Send Direct Message' : 'Написать в ЛС'}</span>
            </span>
            <ChevronRight className="w-4 h-4 text-indigo-300/70 shrink-0" />
          </button>

          {showInvite && (
            <button
              type="button"
              onClick={onInviteToClan}
              className="w-full min-h-[46px] px-3.5 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-400/45 text-emerald-100 text-xs font-bold flex items-center justify-between gap-2 transition active:scale-[0.99]"
            >
              <span className="flex items-center gap-2.5">
                <UserPlus className="w-4 h-4 text-emerald-300 shrink-0" />
                <span>{isEn ? 'Invite to Clan' : 'Пригласить в клан'}</span>
              </span>
              <ChevronRight className="w-4 h-4 text-emerald-300/70 shrink-0" />
            </button>
          )}

          {!canDm && (
            <p className="text-[11px] text-slate-500 text-center pt-0.5">
              {isEn
                ? 'Direct messages require a connected online player.'
                : 'Личные сообщения доступны только для онлайн-игроков.'}
            </p>
          )}
        </div>
      </div>
    </div>
  );
};

function formatDmClock(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

interface ChatModalProps {
  open: boolean;
  state: GameState;
  nowMs?: number;
  initialChannel?: 'global' | 'clan' | 'dm';
  dmThreads?: DmThread[];
  dmUnreadCount?: number;
  activeDmPeer?: DmPeer | null;
  dmMessages?: RemoteDirectMessage[];
  dmLoading?: boolean;
  hasOnlineSession?: boolean;
  onChannelChange?: (ch: 'global' | 'clan' | 'dm') => void;
  onClearUnread?: (ch: 'global' | 'clan' | 'dm') => void;
  onOpenClan?: () => void;
  onJoinClanTagFromChat?: (tag: string) => void;
  onJoinMafiaCodeFromChat?: (code: string) => void;
  onJoinBattleshipCodeFromChat?: (code: string) => void;
  onInspectPlayer?: (player: { id: string; nick: string; avatar: string; isPlayer: boolean }) => void;
  onSelectDmPeer?: (peer: DmPeer | null) => void;
  onOpenDmPeerProfile?: (peer: DmPeer) => void;
  onSendDm?: (peerId: string, text: string) => void;
  onEquipMessageFrame?: (frameId: string) => void;
  onSend: (text: string, channel: 'global' | 'clan') => void;
  onClose: () => void;
}

export const ChatModal: React.FC<ChatModalProps> = ({
  open,
  state,
  nowMs = Date.now(),
  initialChannel = 'global',
  dmThreads = [],
  dmUnreadCount = 0,
  activeDmPeer = null,
  dmMessages = [],
  dmLoading = false,
  hasOnlineSession = false,
  onChannelChange,
  onClearUnread,
  onOpenClan,
  onJoinClanTagFromChat,
  onJoinMafiaCodeFromChat,
  onJoinBattleshipCodeFromChat,
  onInspectPlayer,
  onSelectDmPeer,
  onOpenDmPeerProfile,
  onSendDm,
  onEquipMessageFrame,
  onSend,
  onClose,
}) => {
  const [text, setText] = useState('');
  const [channel, setChannel] = useState<'global' | 'clan' | 'dm'>(initialChannel);
  const [framePickerOpen, setFramePickerOpen] = useState(false);
  const listRef = useRef<HTMLDivElement | null>(null);
  const t = I18N[state.lang];
  const isEn = state.lang === 'en';
  const mySyn = getPlayerSyndicateInfo(state);
  const inClan = hasClan(state);

  useEffect(() => {
    if (open) {
      const startCh = initialChannel === 'clan' && !inClan ? 'global' : initialChannel;
      setChannel(startCh);
      setFramePickerOpen(false);
      onClearUnread?.(startCh);
    }
  }, [open, initialChannel, inClan]); // eslint-disable-line react-hooks/exhaustive-deps

  const activeMessages = channel === 'clan' ? state.clanChatMessages : state.chatMessages;

  useEffect(() => {
    if (open && listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [open, channel, activeMessages.length, dmMessages.length, activeDmPeer?.id]);

  if (!open) return null;

  const activeJob = state.activeSideJob;
  const shiftLeftSec = activeJob ? Math.max(0, Math.ceil((activeJob.endsAtMs - nowMs) / 1000)) : 0;

  const switchChannel = (next: 'global' | 'clan' | 'dm') => {
    setChannel(next);
    onChannelChange?.(next);
    onClearUnread?.(next);
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed) return;
    if (channel === 'dm') {
      if (!activeDmPeer || !hasOnlineSession || !onSendDm) return;
      onSendDm(activeDmPeer.id, trimmed);
      setText('');
      return;
    }
    if (channel === 'clan' && !inClan) return;
    onSend(trimmed, channel);
    setText('');
  };

  const dmInputDisabled = channel === 'dm' && (!activeDmPeer || !hasOnlineSession);
  const clanInputDisabled = channel === 'clan' && !inClan;

  return (
    <div
      onClick={(e) => e.target === e.currentTarget && onClose()}
      className="fixed inset-0 z-[60] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div className="w-full sm:max-w-md h-[82vh] sm:h-[560px] rounded-t-3xl sm:rounded-2xl bg-[#0c101b] border border-slate-700/90 flex flex-col overflow-hidden">
        <div className="px-4 py-3 bg-[#070a12] border-b border-slate-800 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="font-bold text-sm text-white flex items-center gap-2 min-w-0">
              {channel === 'clan' ? (
                <Shield className="w-4 h-4 text-sky-400 shrink-0" />
              ) : channel === 'dm' ? (
                <Mail className="w-4 h-4 text-indigo-300 shrink-0" />
              ) : (
                <MessageSquare className="w-4 h-4 text-indigo-400 shrink-0" />
              )}
              <span className="truncate">
                {channel === 'clan'
                  ? inClan
                    ? `${mySyn.icon} [${mySyn.tag}] ${t.clanChatTab}`
                    : t.clanChatTab
                  : channel === 'dm'
                    ? isEn
                      ? 'Direct Messages'
                      : 'Личные сообщения'
                    : t.chatTitle}
              </span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {onEquipMessageFrame && (
                <button
                  type="button"
                  onClick={() => setFramePickerOpen((v) => !v)}
                  title={isEn ? 'Message Frame' : 'Рамка сообщений'}
                  className={`h-8 px-2 rounded-lg border text-[11px] font-bold flex items-center gap-1 transition ${
                    framePickerOpen
                      ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                      : 'bg-slate-800/90 hover:bg-slate-700 border-slate-700 text-slate-300'
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span className="hidden xs:inline">{isEn ? 'Frame' : 'Рамка'}</span>
                </button>
              )}
              {channel === 'clan' && onOpenClan && !activeJob && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenClan();
                  }}
                  className="h-8 px-2.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/35 text-sky-200 text-[11px] font-bold transition"
                >
                  {t.navClan}
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {framePickerOpen && onEquipMessageFrame && (
            <div className="rounded-xl bg-[#0c1120] border border-slate-700/90 p-2.5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-slate-200 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                  {isEn ? 'Message frame' : 'Рамка сообщений в чате'}
                </span>
                <span className="text-[10px] text-slate-400 font-mono-num">
                  {state.unlockedMessageFrames.length}/{MESSAGE_FRAMES.length}
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto pr-0.5">
                {MESSAGE_FRAMES.map((frame) => {
                  const unlocked = state.unlockedMessageFrames.includes(frame.id);
                  const active = (state.equippedMessageFrameId || 'msg_default') === frame.id;
                  return (
                    <button
                      key={frame.id}
                      type="button"
                      disabled={!unlocked}
                      onClick={() => {
                        if (!unlocked) return;
                        onEquipMessageFrame(frame.id);
                      }}
                      className={`px-2 py-1 rounded-lg border text-[11px] font-semibold flex items-center gap-1.5 transition ${
                        active
                          ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-100'
                          : unlocked
                            ? 'bg-slate-900/90 hover:bg-slate-800 border-slate-700/80 text-slate-200'
                            : 'bg-slate-950/60 border-slate-800/70 text-slate-500 opacity-65 cursor-not-allowed'
                      }`}
                    >
                      <span
                        className={`w-3.5 h-3.5 rounded-sm border shrink-0 ${
                          frame.id === 'msg_default'
                            ? 'bg-indigo-600/40 border-indigo-400/50'
                            : frame.bubbleClass
                        }`}
                      />
                      <span className="truncate max-w-[120px]">
                        {isEn ? frame.enTitle : frame.ruTitle}
                      </span>
                      {active ? (
                        <Check className="w-3 h-3 text-emerald-300 shrink-0" />
                      ) : !unlocked ? (
                        <span className="text-[9px] text-amber-400/80 shrink-0">
                          {frame.seasonExclusive ? (isEn ? 'Top-10' : 'Топ-10') : '⭐'}
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {activeJob && (
            <div className="rounded-lg bg-amber-950/35 border border-amber-500/35 px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px] font-mono-num">
              <span className="text-amber-200 font-semibold truncate">
                {SIDE_JOB_META[activeJob.job]?.icon ?? '💼'}{' '}
                {isEn ? 'On shift · Chat only' : 'Идёт смена · Доступен чат'}
              </span>
              <span className="font-bold text-amber-300 shrink-0">
                {shiftLeftSec}s · +${activeJob.payout}
              </span>
            </div>
          )}

          {/* Channel Tabs */}
          <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#0c101b] border border-slate-800/90">
            <button
              type="button"
              onClick={() => switchChannel('global')}
              className={`relative min-h-[38px] px-1.5 rounded-lg text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1 transition leading-tight text-center ${
                channel === 'global'
                  ? 'bg-indigo-600/25 border border-indigo-400/45 text-indigo-100'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <span>{t.globalChatTab}</span>
              {state.unreadChat && channel !== 'global' && (
                <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
              )}
            </button>
            <button
              type="button"
              onClick={() => switchChannel('clan')}
              className={`relative min-h-[38px] px-1.5 rounded-lg text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1 transition leading-tight text-center ${
                channel === 'clan'
                  ? 'bg-sky-500/20 border border-sky-400/45 text-sky-100'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <span className="truncate">
                {inClan ? `${mySyn.icon} [${mySyn.tag}]` : isEn ? 'Clan' : 'Клан'}
              </span>
              {inClan && state.unreadClanChat && channel !== 'clan' && (
                <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
              )}
            </button>
            <button
              type="button"
              onClick={() => switchChannel('dm')}
              className={`relative min-h-[38px] px-1.5 rounded-lg text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1.5 transition leading-tight text-center ${
                channel === 'dm'
                  ? 'bg-emerald-500/20 border border-emerald-400/45 text-emerald-100'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <span>{isEn ? 'DMs' : 'Личные'}</span>
              {dmUnreadCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-emerald-400 text-slate-950 text-[10px] font-extrabold font-mono-num leading-none shrink-0 shadow-[0_0_8px_rgba(52,211,153,0.75)]">
                  {dmUnreadCount > 9 ? '9+' : dmUnreadCount}
                </span>
              )}
            </button>
          </div>
        </div>

        {/* Active DM Peer Subheader */}
        {channel === 'dm' && activeDmPeer && (
          <div className="px-3 py-2 bg-[#090d17] border-b border-slate-800/80 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={() => onSelectDmPeer?.(null)}
                aria-label={isEn ? 'Back to inbox' : 'К списку диалогов'}
                className="w-8 h-8 rounded-lg bg-slate-800/90 hover:bg-slate-700 text-slate-200 flex items-center justify-center shrink-0 transition"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <div className="relative w-8 h-8 rounded-lg bg-slate-900 border border-slate-700 shrink-0">
                <span className="w-full h-full rounded-[inherit] overflow-hidden block">
                  <AvatarDisplay avatar={activeDmPeer.avatar} emojiClassName="text-base" alt={activeDmPeer.nick} />
                </span>
                <span
                  className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full ring-2 ring-[#090d17] ${
                    activeDmPeer.isOnline ? 'bg-emerald-400' : 'bg-slate-500'
                  }`}
                />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1 min-w-0">
                  <span className="text-xs font-bold text-white truncate">{activeDmPeer.nick}</span>
                  {activeDmPeer.tag && (
                    <span className="text-[10px] font-bold font-mono-num text-sky-300 shrink-0">
                      [{activeDmPeer.tag}]
                    </span>
                  )}
                </div>
                <div
                  className={`text-[10px] font-semibold ${
                    activeDmPeer.isOnline ? 'text-emerald-400' : 'text-slate-400'
                  }`}
                >
                  {activeDmPeer.isOnline
                    ? isEn
                      ? 'Online'
                      : 'Онлайн'
                    : isEn
                      ? 'Offline'
                      : 'Офлайн'}
                </div>
              </div>
            </div>

            {onOpenDmPeerProfile && (
              <button
                type="button"
                onClick={() => onOpenDmPeerProfile(activeDmPeer)}
                className="h-8 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-[11px] font-bold flex items-center gap-1 shrink-0 transition"
              >
                <User className="w-3.5 h-3.5 text-sky-400" />
                <span>{isEn ? 'Profile' : 'Профиль'}</span>
              </button>
            )}
          </div>
        )}

        <div ref={listRef} className="flex-1 p-3 space-y-2 overflow-y-auto custom-scroll text-xs">
          {channel === 'dm' ? (
            !hasOnlineSession ? (
              <div className="h-full flex flex-col items-center justify-center text-center px-4 space-y-2 text-slate-400">
                <Mail className="w-7 h-7 text-slate-600" />
                <div className="font-bold text-slate-200">
                  {isEn ? 'Online session required' : 'Нужно подключение к серверу'}
                </div>
                <p className="text-[11px] leading-relaxed">
                  {isEn
                    ? 'Direct messages sync live through the game server.'
                    : 'Личные сообщения работают при активном соединении с сервером.'}
                </p>
              </div>
            ) : !activeDmPeer ? (
              dmThreads.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center px-4 space-y-2 text-slate-400">
                  <Mail className="w-7 h-7 text-slate-600" />
                  <div className="font-bold text-slate-200">
                    {isEn ? 'No direct messages yet' : 'Личных диалогов пока нет'}
                  </div>
                  <p className="text-[11px] leading-relaxed">
                    {isEn
                      ? 'Tap any player in chat, clan, leaderboard, or referrals and select Direct Message.'
                      : 'Нажми на любого игрока в чате, клане, рейтинге или рефералах и выбери «Написать в ЛС».'}
                  </p>
                </div>
              ) : (
                dmThreads.map((th) => (
                  <button
                    key={th.peerId}
                    type="button"
                    onClick={() =>
                      onSelectDmPeer?.({
                        id: th.peerId,
                        nick: th.nick,
                        avatar: th.avatar,
                        tag: th.tag || undefined,
                        isOnline: th.isOnline,
                      })
                    }
                    className={`w-full text-left rounded-xl border p-2.5 flex items-center gap-2.5 transition active:scale-[0.99] ${
                      th.unreadCount > 0
                        ? 'bg-emerald-500/5 border-emerald-500/40 hover:border-emerald-400/65'
                        : 'bg-[#070a12] border-slate-800/85 hover:border-slate-600/80'
                    }`}
                  >
                    <div className="relative w-10 h-10 rounded-xl bg-slate-900 border border-slate-800 shrink-0">
                      <span className="w-full h-full rounded-[inherit] overflow-hidden block">
                        <AvatarDisplay avatar={th.avatar} emojiClassName="text-xl" alt={th.nick} />
                      </span>
                      <span
                        className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full ring-2 ring-[#070a12] ${
                          th.isOnline ? 'bg-emerald-400' : 'bg-slate-500'
                        }`}
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1 min-w-0">
                          <span className="font-bold text-white truncate">{th.nick}</span>
                          {th.tag && (
                            <span className="text-[10px] font-bold font-mono-num text-sky-300 shrink-0">
                              [{th.tag}]
                            </span>
                          )}
                        </div>
                        <span className="text-[10px] font-mono-num text-slate-500 shrink-0">
                          {formatDmClock(th.lastAt)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 mt-0.5">
                        <p className="text-[11px] text-slate-400 truncate">
                          {th.lastFromSelf ? (isEn ? 'You: ' : 'Ты: ') : ''}
                          {th.lastText}
                        </p>
                        {th.unreadCount > 0 && (
                          <span className="px-1.5 py-0.5 rounded-full bg-emerald-400 text-slate-950 text-[10px] font-extrabold font-mono-num leading-none shrink-0">
                            {th.unreadCount}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                ))
              )
            ) : dmLoading && dmMessages.length === 0 ? (
              <div className="h-full flex items-center justify-center text-slate-400 text-xs">
                {isEn ? 'Loading messages...' : 'Загружаем переписку...'}
              </div>
            ) : dmMessages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center px-4 space-y-1.5 text-slate-400">
                <MessageSquare className="w-7 h-7 text-slate-600" />
                <div className="font-bold text-slate-200">
                  {isEn ? 'Start a conversation' : 'Начни диалог'}
                </div>
                <p className="text-[11px] leading-relaxed">
                  {isEn
                    ? `Send a private message to ${activeDmPeer.nick}.`
                    : `Напиши личное сообщение игроку ${activeDmPeer.nick}.`}
                </p>
              </div>
            ) : (
              dmMessages.map((dm) => {
                const frame = getMessageFrameDef(dm.messageFrameId);
                const hasCustomFrame = frame.id !== 'msg_default';
                const bubbleTone = hasCustomFrame
                  ? `${dm.isSelf ? frame.selfBubbleClass : frame.bubbleClass} text-slate-100`
                  : dm.isSelf
                    ? 'bg-indigo-600/20 border-indigo-400/40 text-slate-100'
                    : 'bg-[#070a12] border-slate-800/90 text-slate-200';
                return (
                  <div
                    key={dm.id}
                    className={`flex ${dm.isSelf ? 'justify-end' : 'justify-start'}`}
                  >
                    <div
                      className={`max-w-[82%] rounded-2xl px-3 py-2 border space-y-1 ${bubbleTone} ${
                        dm.isSelf ? 'rounded-br-sm' : 'rounded-bl-sm'
                      }`}
                    >
                      <div className="break-words leading-relaxed">{dm.text}</div>
                      <div className="flex items-center justify-end gap-1 text-[10px] font-mono-num text-slate-400">
                        {hasCustomFrame && frame.badge && <span className="text-[10px]">{frame.badge}</span>}
                        <span>{formatDmClock(dm.createdAt)}</span>
                        {dm.isSelf &&
                          (dm.readAt ? (
                            <CheckCheck className="w-3 h-3 text-emerald-400" />
                          ) : (
                            <Check className="w-3 h-3 text-slate-500" />
                          ))}
                      </div>
                    </div>
                  </div>
                );
              })
            )
          ) : channel === 'clan' && !inClan ? (
            <div className="h-full flex flex-col items-center justify-center text-center px-4 space-y-2 text-slate-400">
              <Shield className="w-7 h-7 text-slate-600" />
              <div className="font-bold text-slate-200">
                {isEn ? 'You are not in a clan' : 'Ты не состоишь в клане'}
              </div>
              <p className="text-[11px] leading-relaxed">
                {isEn
                  ? 'Join a clan or found your own to unlock the private clan chat.'
                  : 'Вступи в клан или создай свой, чтобы общаться в клановом чате.'}
              </p>
            </div>
          ) : activeMessages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center px-4 space-y-1.5 text-slate-400">
              <MessageSquare className="w-7 h-7 text-slate-600" />
              <div className="font-bold text-slate-200">
                {isEn ? 'No messages yet' : 'Сообщений пока нет'}
              </div>
              <p className="text-[11px] leading-relaxed">
                {isEn ? 'Start the conversation below.' : 'Напиши первое сообщение внизу.'}
              </p>
            </div>
          ) : (
            activeMessages.map((m) => {
              const canInspect = Boolean(onInspectPlayer && (m.userId || m.isSelf));
              const frame = getMessageFrameDef(m.messageFrameId);
              const hasCustomFrame = frame.id !== 'msg_default';
              const boxClass = hasCustomFrame
                ? m.isSelf
                  ? frame.selfBubbleClass
                  : frame.bubbleClass
                : channel === 'clan'
                  ? 'bg-[#070a12] border-sky-900/40 hover:border-sky-500/50'
                  : m.isSelf
                    ? 'bg-emerald-500/5 border-emerald-500/30 hover:border-emerald-400/55'
                    : 'bg-[#070a12] border-slate-800/80 hover:border-slate-600/80';

              const clanAdMatch =
                channel === 'global' ? /^📣 \[([A-Z0-9]{2,4})\]\s*(.+)$/s.exec(m.text) : null;
              const adClanTag = clanAdMatch ? clanAdMatch[1] : null;
              const adClanText = clanAdMatch ? clanAdMatch[2] : m.text;
              const mafiaInvite = !adClanTag ? parseMafiaInviteChatText(m.text) : null;
              const battleshipInvite =
                !adClanTag && !mafiaInvite ? parseBattleshipInviteChatText(m.text) : null;

              const headerRow = (
                <div className="flex items-center justify-between text-[11px] text-slate-400 mb-1 gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="w-5 h-5 rounded-md bg-slate-900 border border-slate-800 overflow-hidden inline-flex items-center justify-center shrink-0">
                      <AvatarDisplay avatar={m.avatar} emojiClassName="text-xs" />
                    </span>
                    <span
                      className={`font-bold truncate ${
                        hasCustomFrame
                          ? frame.senderClass
                          : m.isSelf
                            ? 'text-emerald-300'
                            : 'text-slate-200'
                      }`}
                    >
                      {m.sender}
                    </span>
                    {hasCustomFrame && frame.badge && (
                      <span className="text-[11px] shrink-0">{frame.badge}</span>
                    )}
                    {m.role && (
                      <span className="text-[10px] font-semibold text-sky-300 shrink-0">
                        · {m.role}
                      </span>
                    )}
                    {adClanTag && (
                      <span className="px-1.5 py-0.5 rounded-md bg-amber-500/20 border border-amber-400/40 text-amber-200 text-[10px] font-bold font-mono-num shrink-0">
                        📣 [{adClanTag}]
                      </span>
                    )}
                    {mafiaInvite && (
                      <span className="px-1.5 py-0.5 rounded-md bg-rose-500/20 border border-rose-400/40 text-rose-200 text-[10px] font-bold font-mono-num shrink-0">
                        🎭 #{mafiaInvite.code}
                      </span>
                    )}
                    {battleshipInvite && (
                      <span className="px-1.5 py-0.5 rounded-md bg-sky-500/20 border border-sky-400/40 text-sky-200 text-[10px] font-bold font-mono-num shrink-0">
                        ⚓ #{battleshipInvite.code}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <span className="font-mono-num">{m.time}</span>
                    {canInspect && <ChevronRight className="w-3.5 h-3.5 text-slate-500" />}
                  </div>
                </div>
              );

              if (mafiaInvite) {
                return (
                  <div
                    key={m.id}
                    className="rounded-xl border border-rose-500/45 bg-gradient-to-r from-rose-950/40 via-[#070a12] to-purple-950/35 p-2.5 space-y-2"
                  >
                    <div>
                      {headerRow}
                      <div className="text-rose-50/95 break-words leading-snug">
                        {mafiaInvite.body || (isEn ? 'Crypto Mafia room invite!' : 'Приглашение в комнату Крипто-Мафии!')}
                      </div>
                    </div>
                    {onJoinMafiaCodeFromChat && !activeJob && (
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onJoinMafiaCodeFromChat(mafiaInvite.code);
                          }}
                          className="h-7 px-3 rounded-lg bg-rose-500/25 hover:bg-rose-500/40 border border-rose-400/50 text-rose-100 text-[11px] font-bold flex items-center gap-1.5 transition active:scale-95"
                        >
                          <span>🎭</span>
                          <span>
                            {isEn ? `Join #${mafiaInvite.code}` : `Зайти #${mafiaInvite.code}`}
                          </span>
                        </button>
                      </div>
                    )}
                  </div>
                );
              }

              if (battleshipInvite) {
                return (
                  <div
                    key={m.id}
                    className="rounded-xl border border-sky-500/45 bg-gradient-to-r from-sky-950/40 via-[#070a12] to-indigo-950/35 p-2.5 space-y-2"
                  >
                    <div>
                      {headerRow}
                      <div className="text-sky-50/95 break-words leading-snug">
                        {battleshipInvite.body || (isEn ? 'Battleship 1v1 duel invite!' : 'Вызов на Морской бой 1 на 1!')}
                      </div>
                    </div>
                    {onJoinBattleshipCodeFromChat && !activeJob && (
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onJoinBattleshipCodeFromChat(battleshipInvite.code);
                          }}
                          className="h-7 px-3 rounded-lg bg-sky-500/25 hover:bg-sky-500/40 border border-sky-400/50 text-sky-100 text-[11px] font-bold flex items-center gap-1.5 transition active:scale-95"
                        >
                          <span>⚓</span>
                          <span>
                            {isEn ? `Fight #${battleshipInvite.code}` : `В бой #${battleshipInvite.code}`}
                          </span>
                        </button>
                      </div>
                    )}
                  </div>
                );
              }

              if (adClanTag) {
                return (
                  <div
                    key={m.id}
                    className="rounded-xl border border-amber-500/45 bg-gradient-to-r from-amber-950/35 via-[#070a12] to-indigo-950/30 p-2.5 space-y-2"
                  >
                    {canInspect ? (
                      <button
                        type="button"
                        onClick={() =>
                          onInspectPlayer?.({
                            id: m.userId || 'player',
                            nick: m.sender,
                            avatar: m.avatar,
                            isPlayer: Boolean(m.isSelf),
                          })
                        }
                        className="w-full text-left"
                      >
                        {headerRow}
                        <div className="text-amber-50/95 break-words leading-snug">{adClanText}</div>
                      </button>
                    ) : (
                      <div>
                        {headerRow}
                        <div className="text-amber-50/95 break-words leading-snug">{adClanText}</div>
                      </div>
                    )}
                    {!inClan && onJoinClanTagFromChat && (
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onJoinClanTagFromChat(adClanTag);
                          }}
                          className="h-7 px-3 rounded-lg bg-amber-500/25 hover:bg-amber-500/35 border border-amber-400/50 text-amber-100 text-[11px] font-bold flex items-center gap-1.5 transition active:scale-95"
                        >
                          <UserPlus className="w-3 h-3 text-amber-300" />
                          <span>
                            {isEn ? `Join [${adClanTag}]` : `Вступить в [${adClanTag}]`}
                          </span>
                        </button>
                      </div>
                    )}
                  </div>
                );
              }

              const cardContent = (
                <>
                  {headerRow}
                  <div className="text-slate-200 break-words">{m.text}</div>
                </>
              );

              return canInspect ? (
                <button
                  key={m.id}
                  type="button"
                  onClick={() =>
                    onInspectPlayer?.({
                      id: m.userId || 'player',
                      nick: m.sender,
                      avatar: m.avatar,
                      isPlayer: Boolean(m.isSelf),
                    })
                  }
                  className={`w-full text-left rounded-xl border p-2.5 transition active:scale-[0.99] ${boxClass}`}
                >
                  {cardContent}
                </button>
              ) : (
                <div
                  key={m.id}
                  className={`rounded-xl border p-2.5 ${boxClass}`}
                >
                  {cardContent}
                </div>
              );
            })
          )}
        </div>

        {(channel !== 'dm' || activeDmPeer) && (
          <form onSubmit={submit} className="p-3 bg-[#070a12] border-t border-slate-800 flex items-center gap-2">
            <input
              type="text"
              maxLength={channel === 'dm' ? 280 : 140}
              disabled={clanInputDisabled || dmInputDisabled}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={
                channel === 'dm'
                  ? activeDmPeer
                    ? isEn
                      ? `Message ${activeDmPeer.nick}...`
                      : `Написать ${activeDmPeer.nick}...`
                    : isEn
                      ? 'Select a dialog...'
                      : 'Выбери диалог...'
                  : channel === 'clan'
                    ? inClan
                      ? isEn
                        ? `Message [${mySyn.tag}]...`
                        : `Написать в клан [${mySyn.tag}]...`
                      : isEn
                        ? 'Join a clan to send messages...'
                        : 'Вступи в клан, чтобы писать...'
                    : isEn
                      ? 'Write a message...'
                      : 'Написать в чат...'
              }
              className="flex-1 h-10 rounded-xl bg-slate-900 border border-slate-700 px-3 text-xs text-white focus:outline-none focus:border-indigo-400 disabled:opacity-45"
            />
            <button
              type="submit"
              disabled={clanInputDisabled || dmInputDisabled}
              className="h-10 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white flex items-center justify-center transition disabled:opacity-45"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        )}
      </div>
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

        <div className="space-y-1">
          <div className="font-extrabold text-base text-white flex items-center justify-center gap-1.5">
            <Briefcase className="w-4 h-4 text-amber-300 shrink-0" />
            <span>{jobLabel}</span>
          </div>
          <p className="text-xs text-slate-300 leading-relaxed">
            {isEn
              ? 'You are on the clock — trading and shopping are paused until the shift ends. Only chat is available.'
              : 'Ты сейчас на смене — биржа и покупки недоступны до конца работы. Пока можно только общаться в чате.'}
          </p>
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
            +{formatUsd(activeJob.payout, 0)} · 🧠 +{activeJob.stressGain}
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
        <p className="text-xs text-slate-300 leading-relaxed">
          {state.lang === 'en'
            ? 'Market quotes and day clock keep running in real time.'
            : 'Время суток и котировки продолжают идти в реальном времени.'}
        </p>
        <div className="text-3xl font-extrabold text-sky-300 font-mono-num">{state.sleepSecLeft}s</div>
        <div className="text-xs text-emerald-300 font-bold font-mono-num">
          ⚡ +{focusGain} · 🧠 -{stressRelief}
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
  state: GameState;
  coins: Coin[];
  onClose: () => void;
}

export const MobilePortfolioModal: React.FC<MobilePortfolioModalProps> = ({
  open,
  state,
  coins,
  onClose,
}) => {
  if (!open) return null;
  const t = I18N[state.lang];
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
      <div className="w-full sm:max-w-md max-h-[85vh] rounded-t-3xl sm:rounded-2xl bg-[#0c101b] border border-slate-700/90 flex flex-col overflow-hidden">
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

        <div className="p-3.5 space-y-3 overflow-y-auto custom-scroll">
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
        </div>
      </div>
    </div>
  );
};
