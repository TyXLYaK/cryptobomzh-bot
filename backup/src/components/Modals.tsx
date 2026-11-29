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
} from 'lucide-react';
import {
  ACHIEVEMENTS,
  AVATARS,
  CARS,
  DAILY_TASKS,
  GLOSSARY,
  HOUSING,
  I18N,
  STREAK_REWARDS,
  TAB_TOURS,
  TUTORIAL_CONTENT,
  TUTORIAL_STEPS,
  UPGRADES,
} from '../data/gameData';
import { ConfirmDialog } from './ConfirmDialog';
import type { Coin, GameState, TabId } from '../types/game';
import {
  canClaimStreakToday,
  formatCoinQty,
  formatUsd,
  getActiveDailyEvent,
  getCareerProgress,
  getCosmeticDef,
  getGrossAssets,
  getLeagueProgress,
  getNetWorth,
  getNextStreakDay,
  getPlayerSyndicateInfo,
  getSeasonPoints,
  getShopBonuses,
} from '../utils/gameEngine';

interface TutorialModalProps {
  state: GameState;
  onAdvance: () => void;
  onSkip: () => void;
}

export const TutorialModal: React.FC<TutorialModalProps> = ({ state, onAdvance, onSkip }) => {
  if (state.tutorialDone) return null;
  const t = I18N[state.lang];
  const step = Math.max(0, Math.min(TUTORIAL_STEPS - 1, state.tutorialStep));
  const item = TUTORIAL_CONTENT[step] || TUTORIAL_CONTENT[0];
  const tabLabelKey: Record<TabId, string> = {
    market: t.navMarket,
    casino: t.navCasino,
    p2p: t.navP2P,
    shop: t.navShop,
    loan: t.navMoney,
    social: t.navTop,
  };
  const tabLabel = item.tab ? tabLabelKey[item.tab] : null;

  return (
    <div className="fixed inset-0 z-50 bg-gradient-to-b from-black/55 via-black/65 to-black/85 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-[#0c101b] border border-emerald-500/35 flex flex-col overflow-hidden shadow-2xl">
        <div className="px-4 py-3 bg-emerald-950/35 border-b border-emerald-500/25 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 flex items-center justify-center shrink-0">
              <GraduationCap className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <div className="font-bold text-sm text-white truncate">
                {state.lang === 'en' ? item.enTitle : item.ruTitle}
              </div>
              <div className="text-[11px] text-emerald-300/90 font-mono-num flex items-center gap-2">
                <span>
                  {step + 1} / {TUTORIAL_STEPS}
                </span>
                {tabLabel && (
                  <span className="normal-case font-bold px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-400/30 text-emerald-200/90">
                    {tabLabel}
                  </span>
                )}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onSkip}
            className="h-8 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold shrink-0"
          >
            {t.skipBtn}
          </button>
        </div>

        <div className="p-4 space-y-4">
          <p className="text-xs text-slate-200 leading-relaxed min-h-[4.5rem]">
            {state.lang === 'en' ? item.enBody : item.ruBody}
          </p>
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1.5 flex-1 flex-wrap">
              {TUTORIAL_CONTENT.map((_, i) => (
                <span
                  key={i}
                  className={`w-2 h-2 rounded-full ${i === step ? 'bg-emerald-400' : 'bg-slate-700'}`}
                />
              ))}
            </div>
            <button
              type="button"
              onClick={onAdvance}
              className="min-h-[40px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition shrink-0"
            >
              {step >= TUTORIAL_STEPS - 1 ? t.tutorialFinishBtn : t.nextBtn}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

interface TabTourProps {
  state: GameState;
  tab: TabId | null;
  onClose: () => void;
  onPrepare?: (tab: TabId, tour: string) => void;
}

export const TabTour: React.FC<TabTourProps> = ({ state, tab, onClose, onPrepare }) => {
  const t = I18N[state.lang];
  const [step, setStep] = useState(0);
  const [rect, setRect] = useState<{ top: number; left: number; width: number; height: number } | null>(
    null
  );

  useEffect(() => {
    setStep(0);
  }, [tab]);

  const steps = tab ? TAB_TOURS[tab] : null;
  const current = steps ? steps[Math.min(step, steps.length - 1)] : null;
  const tourKey = current?.tour;

  // Keep the latest onPrepare without re-running the reveal effect on every render.
  const onPrepareRef = useRef(onPrepare);
  useEffect(() => {
    onPrepareRef.current = onPrepare;
  });

  // Ensure the app shows the sub-screen that contains the current step's target
  // (e.g. market defaults to Futures, but the tour highlights the Spot form).
  useEffect(() => {
    if (tab && tourKey) onPrepareRef.current?.(tab, tourKey);
  }, [tab, tourKey]);

  // Measure the highlighted element (prefer the visible one across mobile/desktop).
  useEffect(() => {
    if (!tab || !tourKey) {
      setRect(null);
      return;
    }
    const measure = () => {
      const els = Array.from(document.querySelectorAll<HTMLElement>(`[data-tour="${tourKey}"]`));
      const el = els.find((candidate) => {
        const r = candidate.getBoundingClientRect();
        return r.width > 0 && r.height > 0;
      });
      if (!el) {
        setRect(null);
        return;
      }
      const r = el.getBoundingClientRect();
      setRect({ top: r.top, left: r.left, width: r.width, height: r.height });
    };
    const raf = window.requestAnimationFrame(measure);
    // Re-measure a few times so late-rendered targets (after a sub-mode switch) are caught.
    const timers = [80, 180, 320, 600, 1000].map((delay) => window.setTimeout(measure, delay));
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      window.cancelAnimationFrame(raf);
      timers.forEach((id) => window.clearTimeout(id));
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [tab, tourKey, step, state.marketTradeTab, state.casinoMode, state.socialSubtab]);

  if (!tab || !steps || !current) return null;

  const isLast = step >= steps.length - 1;
  const hasSpotlight = Boolean(rect);

  const card = (
    <div className="w-full rounded-2xl bg-[#0c101b] border border-emerald-500/35 flex flex-col overflow-hidden shadow-2xl">
      <div className="px-4 py-3 bg-emerald-950/35 border-b border-emerald-500/25 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-8 h-8 rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 flex items-center justify-center shrink-0">
            <GraduationCap className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <div className="font-bold text-sm text-white truncate">
              {state.lang === 'en' ? current.enTitle : current.ruTitle}
            </div>
            <div className="text-[11px] text-emerald-300/90 font-mono-num">
              {t.tourTitle} · {step + 1} / {steps.length}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="h-8 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold shrink-0"
        >
          {t.skipBtn}
        </button>
      </div>

      <div className="p-4 space-y-4">
        <p className="text-xs text-slate-200 leading-relaxed min-h-[3.5rem]">
          {state.lang === 'en' ? current.enBody : current.ruBody}
        </p>
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5 flex-1">
            {steps.map((_, i) => (
              <span
                key={i}
                className={`w-2 h-2 rounded-full ${i === step ? 'bg-emerald-400' : 'bg-slate-700'}`}
              />
            ))}
          </div>
          {step > 0 && (
            <button
              type="button"
              onClick={() => setStep((s) => Math.max(0, s - 1))}
              className="min-h-[40px] px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold transition shrink-0"
            >
              {t.tourBack}
            </button>
          )}
          <button
            type="button"
            onClick={() => (isLast ? onClose() : setStep((s) => s + 1))}
            className="min-h-[40px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition shrink-0"
          >
            {isLast ? t.tourDone : t.nextBtn}
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="fixed inset-0 z-[60]" role="dialog" aria-modal="true">
      {hasSpotlight && rect ? (
        <div
          className="absolute rounded-2xl border-2 border-emerald-400/85 pointer-events-none tour-pulse"
          style={{
            top: rect.top - 6,
            left: rect.left - 6,
            width: rect.width + 12,
            height: rect.height + 12,
            boxShadow: '0 0 0 9999px rgba(4,7,14,0.86)',
          }}
        />
      ) : (
        <div className="absolute inset-0 bg-black/80 backdrop-blur-sm" />
      )}
      <div
        className={`absolute inset-x-0 px-3 flex justify-center ${
          hasSpotlight ? 'bottom-24' : 'top-1/2 -translate-y-1/2'
        }`}
      >
        <div className="w-full sm:max-w-md">{card}</div>
      </div>
    </div>
  );
};

interface HelpModalProps {
  open: boolean;
  lang: 'ru' | 'en';
  onClose: () => void;
}

export const HelpModal: React.FC<HelpModalProps> = ({ open, lang, onClose }) => {
  if (!open) return null;
  const t = I18N[lang];

  const sections =
    lang === 'en'
      ? [
          {
            title: 'Market (Spot, Limits & Futures)',
            tone: 'text-emerald-300',
            body: 'Trade spot at market or place limit orders, switch Line/Candles charts, track realized PnL history, unlock news impact ($15), and trade futures up to x50.',
          },
          {
            title: 'Slots & Crash (87% RTP)',
            tone: 'text-fuchsia-300',
            body: 'Fair 87% RTP slots up to x10 and continuous crash rounds with a 5s betting window before each launch.',
          },
          {
            title: 'P2P Exchange',
            tone: 'text-indigo-300',
            body: 'Escrow sellers have daily volume caps. Custom orders auto-fill when priced within market range. Risky P2P offers steep discounts with real scam risk.',
          },
          {
            title: 'Streaks, Shop & Street Events',
            tone: 'text-amber-300',
            body: 'Claim daily login streaks, respond to urgent 35s street events, and buy upgrades/housing/cars. Side jobs unlock at gross assets ≤ $150; debt compounds 5%/day (bankruptcy at $1,500).',
          },
          {
            title: 'Seasons, Syndicates & Whale Waves',
            tone: 'text-sky-300',
            body: 'Each 21-day season resets ratings so everyone starts fair, while top players keep eternal medals and cosmetics. Join a Syndicate for the daily PnL tournament and catch synchronized hourly Whale Waves (last 15 min of every hour).',
          },
        ]
      : [
          {
            title: 'Рынок (Спот, Лимиты и Фьючерсы)',
            tone: 'text-emerald-300',
            body: 'Торгуй по рынку или ставь лимитные ордера на споте, переключай графики Линия/Свечи, смотри историю PnL, разбирай новости ($15) и открывай фьючерсы до x50.',
          },
          {
            title: 'Слоты и Краш (RTP 87%)',
            tone: 'text-fuchsia-300',
            body: 'Честные слоты с RTP 87% до x10 и непрерывный краш с 5-секундным окном ставок перед каждым запуском.',
          },
          {
            title: 'P2P-обменник',
            tone: 'text-indigo-300',
            body: 'У эскроу-продавцов есть дневной лимит объёма. Свои ордера исполняются автоматически при цене около рынка. «Рисковые P2P» дают дисконт, но есть шанс кидка.',
          },
          {
            title: 'Стрик, Магазин и Уличные события',
            tone: 'text-amber-300',
            body: 'Забирай ежедневный стрик входа в «Задачах дня», реагируй на срочные уличные события и покупай жильё/авто. Подработка открыта при активах ≤ $150, банкротство при долге $1,500.',
          },
          {
            title: 'Сезоны, Синдикаты и Движуха китов',
            tone: 'text-sky-300',
            body: 'Раз в 3 недели сезон обнуляет рейтинг (вечные медали и косметика остаются навсегда). Вступай в синдикат для турнира дня по PnL и лови часовую «движуху китов» (последние 15 минут каждого часа).',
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

interface ProfileMenuModalProps {
  open: boolean;
  state: GameState;
  tgActive: boolean;
  onClose: () => void;
  onSelectAvatar: (av: string) => void;
  onToggleSound: () => void;
  onToggleLang: () => void;
  onOpenHelp: () => void;
  onRestart: () => void;
}

export const ProfileMenuModal: React.FC<ProfileMenuModalProps> = ({
  open,
  state,
  tgActive,
  onClose,
  onSelectAvatar,
  onToggleSound,
  onToggleLang,
  onOpenHelp,
  onRestart,
}) => {
  const [confirmReset, setConfirmReset] = useState(false);
  useEffect(() => {
    if (!open) setConfirmReset(false);
  }, [open]);
  if (!open) return null;
  const t = I18N[state.lang];

  return (
    <>
    <div
      onClick={(e) => e.target === e.currentTarget && onClose()}
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div className="w-full sm:max-w-sm max-h-[85vh] rounded-t-3xl sm:rounded-2xl bg-[#0c101b] border border-slate-700/90 flex flex-col overflow-hidden">
        <div className="px-4 py-3 bg-[#070a12] border-b border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Settings className="w-4 h-4 text-amber-300" />
            <span className="font-bold text-sm text-white">{t.settingsTitle}</span>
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
          <div className="flex items-center gap-2.5">
            <span className="w-11 h-11 rounded-xl bg-slate-900 border border-slate-700 flex items-center justify-center text-2xl shrink-0">
              {state.avatar}
            </span>
            <div className="min-w-0 text-xs">
              <div className="font-bold text-white truncate">{t.chooseAvatar}</div>
              <div className="text-[11px] text-slate-400">
                {tgActive
                  ? state.lang === 'en'
                    ? 'Telegram Mini App connected'
                    : 'Telegram Mini App подключён'
                  : state.lang === 'en'
                    ? 'Browser mode'
                    : 'Режим браузера'}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-5 gap-2">
            {AVATARS.map((av) => (
              <button
                key={av}
                type="button"
                onClick={() => onSelectAvatar(av)}
                className={`h-12 rounded-xl text-2xl flex items-center justify-center border transition ${
                  state.avatar === av
                    ? 'bg-amber-400/25 border-amber-400 scale-105'
                    : 'bg-[#070a12] border-slate-800 hover:border-slate-600'
                }`}
              >
                {av}
              </button>
            ))}
          </div>

          <div className="space-y-2 pt-1 border-t border-slate-800/80">
            <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
              {t.preferencesLabel}
            </div>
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
          </div>

          <div className="space-y-2 pt-1 border-t border-slate-800/80">
            <button
              type="button"
              onClick={onOpenHelp}
              className="w-full min-h-[44px] px-3 rounded-xl bg-[#070a12] border border-slate-800/80 hover:border-slate-600 flex items-center gap-2 text-xs text-slate-200 font-semibold transition"
            >
              <HelpCircle className="w-4 h-4 text-sky-300" />
              <span>{t.helpTitle}</span>
            </button>
          </div>

          <div className="space-y-2 pt-1 border-t border-rose-900/40">
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="w-full min-h-[44px] px-3 rounded-xl bg-rose-950/40 border border-rose-500/40 hover:border-rose-400/70 flex items-center justify-center gap-2 text-xs text-rose-200 font-bold transition"
            >
              <RotateCcw className="w-4 h-4 text-rose-300" />
              <span>{t.resetProfileBtn}</span>
            </button>
          </div>
        </div>
      </div>
    </div>

    <ConfirmDialog
      open={confirmReset}
      title={t.resetProfileTitle}
      body={t.resetProfileBody}
      confirmLabel={t.resetProfileConfirm}
      cancelLabel={t.cancelBtn}
      onConfirm={() => {
        setConfirmReset(false);
        onRestart();
      }}
      onCancel={() => setConfirmReset(false)}
    />
    </>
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
            <span className="font-bold text-sm text-white">{t.dailyLoopTitle}</span>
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
                task.rewardFocus ? `⚡ +${task.rewardFocus}%` : '',
                task.rewardStress ? `🧠 ${task.rewardStress}%` : '',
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

interface ChatModalProps {
  open: boolean;
  state: GameState;
  onSend: (text: string) => void;
  onClose: () => void;
}

export const ChatModal: React.FC<ChatModalProps> = ({ open, state, onSend, onClose }) => {
  const [text, setText] = useState('');
  const listRef = useRef<HTMLDivElement | null>(null);
  const t = I18N[state.lang];

  useEffect(() => {
    if (open && listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [open, state.chatMessages.length]);

  if (!open) return null;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed) return;
    onSend(trimmed);
    setText('');
  };

  return (
    <div
      onClick={(e) => e.target === e.currentTarget && onClose()}
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div className="w-full sm:max-w-md h-[80vh] sm:h-[540px] rounded-t-3xl sm:rounded-2xl bg-[#0c101b] border border-slate-700/90 flex flex-col overflow-hidden">
        <div className="px-4 py-3 bg-[#070a12] border-b border-slate-800 flex items-center justify-between">
          <div className="font-bold text-sm text-white">{t.chatTitle}</div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div ref={listRef} className="flex-1 p-3 space-y-2 overflow-y-auto custom-scroll text-xs">
          {state.chatMessages.map((m) => (
            <div key={m.id} className="rounded-xl bg-[#070a12] border border-slate-800/80 p-2.5">
              <div className="flex items-center justify-between text-[11px] text-slate-400 mb-1">
                <span className="font-bold text-slate-200">
                  {m.avatar} {m.sender}
                </span>
                <span className="font-mono-num">{m.time}</span>
              </div>
              <div className="text-slate-200 break-words">{m.text}</div>
            </div>
          ))}
        </div>

        <form onSubmit={submit} className="p-3 bg-[#070a12] border-t border-slate-800 flex items-center gap-2">
          <input
            type="text"
            maxLength={140}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={state.lang === 'en' ? 'Write a message...' : 'Написать в чат...'}
            className="flex-1 h-10 rounded-xl bg-slate-900 border border-slate-700 px-3 text-xs text-white focus:outline-none focus:border-indigo-400"
          />
          <button
            type="submit"
            className="h-10 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white flex items-center justify-center transition"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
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
          ⚡ +{focusGain}% · 🧠 -{stressRelief}%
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
                [{syndicate.tag}] · 🎖️{state.seasonMedals.length}
              </span>
            </div>
          </div>

          <div className="rounded-xl bg-[#070a12] border border-slate-800/80 px-3 py-2 space-y-1">
            {coins.map((c) => {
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
                    <span className={qty > 0 ? 'text-sky-300 font-bold' : 'text-slate-500'}>
                      {formatCoinQty(qty, c.id)}
                    </span>
                    <span className="text-slate-500 ml-1.5">({formatUsd(usd)})</span>
                  </span>
                </div>
              );
            })}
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

            {(sb.tradeEdge > 0 || sb.p2pEdge > 0 || sb.stressMult < 1) && (
              <div className="pt-2 border-t border-slate-800/80 text-[11px] text-slate-400 font-mono-num">
                {state.lang === 'en' ? 'Buffs:' : 'Бонусы:'}{' '}
                <span className="text-emerald-300">
                  {sb.tradeEdge > 0
                    ? `-${(sb.tradeEdge * 100).toFixed(1)}% ${state.lang === 'en' ? 'slip' : 'проскальз.'}`
                    : ''}{' '}
                  {sb.p2pEdge > 0 ? `+${(sb.p2pEdge * 100).toFixed(1)}% P2P` : ''}{' '}
                  {sb.stressMult < 1 ? `-${Math.round((1 - sb.stressMult) * 100)}% stress` : ''}
                </span>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
