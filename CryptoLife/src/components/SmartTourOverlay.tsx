import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  GraduationCap,
  HelpCircle,
  LayoutGrid,
  Lock,
  MousePointerClick,
  Sparkles,
  X,
} from 'lucide-react';
import { I18N, TUTORIAL_STEPS } from '../data/gameData';
import { CONTEXT_TOURS, TUTORIAL_CONTENT, type TourContextId } from '../data/tourData';
import type { GameState } from '../types/game';
import { TradingPracticeChart, type PracticeScenarioId } from './TradingPracticeChart';

const TOUR_CONTEXT_TITLES: Record<TourContextId, { icon: string; ru: string; en: string }> = {
  home: { icon: '🏠', ru: 'Дом и социальный лифт', en: 'Home & Social Ladder' },
  'market:spot': { icon: '📈', ru: 'Биржа | Спот', en: 'Exchange | Spot' },
  'market:limit': { icon: '🎯', ru: 'Лимитные ордера', en: 'Limit Orders' },
  'market:futures': { icon: '⚡', ru: 'Фьючерсы и плечи', en: 'Futures & Leverage' },
  'market:options': { icon: '⏱️', ru: 'Быстрые опционы', en: 'Turbo Options' },
  'market:staking': { icon: '🪙', ru: 'Крипто-стейкинг', en: 'Crypto Staking' },
  'market:grid': { icon: '🤖', ru: 'Спот Грид-бот', en: 'Spot Grid Bot' },
  'market:listing': { icon: '🚀', ru: 'Листинг токенов', en: 'Token Launchpad' },
  'market:p2p': { icon: '🤝', ru: 'P2P-обменник', en: 'P2P Exchange' },
  'market:whales': { icon: '🐋', ru: 'Биржа | Волна китов', en: 'Exchange | Whale Waves' },
  'city:shop': { icon: '🛒', ru: 'Город | Магазин', en: 'City | Shop' },
  'city:bank': { icon: '🏦', ru: 'Город | Банк', en: 'City | Bank' },
  'city:jobs': { icon: '🛵', ru: 'Город | Подработки', en: 'City | Side Jobs' },
  'social:top': { icon: '🏆', ru: 'Топ | Рейтинг', en: 'Top | Rankings' },
  'social:season': { icon: '⏳', ru: 'Топ | Сезон', en: 'Top | Season' },
  'social:medals': { icon: '🎖️', ru: 'Топ | Медали', en: 'Top | Medals' },
  clans: { icon: '🛡️', ru: 'Кланы и турнир', en: 'Clans & Wars' },
  mafia: { icon: '🎭', ru: 'Крипто-Мафия', en: 'Crypto Mafia' },
  battleship: { icon: '⚓', ru: 'Морской бой', en: 'Battleship' },
  race: { icon: '🏎️', ru: 'Крипто Гран-При', en: 'Crypto Grand Prix' },
  donate: { icon: '⭐', ru: 'Премиум магазин', en: 'Premium Shop' },
  referral: { icon: '🎁', ru: 'Рефералы', en: 'Referrals' },
};

interface NormalizedStep {
  title: string;
  body: string;
  what?: string;
  why?: string;
  action?: string;
  tour?: string;
  fallbackTour?: string;
  requiresAction: boolean;
  practiceScenario?: PracticeScenarioId;
  terms?: Array<{ sym: string; label: string }>;
}

interface HoleRect {
  top: number;
  left: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

interface CardPlacement {
  mode: 'below' | 'above' | 'dock-bottom' | 'dock-top' | 'center';
  top: number;
  left: number;
  width: number;
  maxHeight: number;
  arrowLeftPx: number;
}

interface SmartTourOverlayProps {
  mode: 'tutorial' | 'tour';
  state: GameState;
  contextId?: TourContextId | null;
  sandboxMode?: boolean;
  chromeHiddenKey?: string;
  onAdvanceTutorial?: () => void;
  onBackTutorial?: () => void;
  onSkipTutorial?: () => void;
  onQuickFirstBuy?: () => void;
  onCloseTour?: () => void;
  onOpenFullHelp?: () => void;
  onOpenTourHub?: () => void;
}

function sameHole(a: HoleRect | null, b: HoleRect | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.top === b.top &&
    a.left === b.left &&
    a.right === b.right &&
    a.bottom === b.bottom &&
    a.width === b.width &&
    a.height === b.height
  );
}

function samePlacement(a: CardPlacement, b: CardPlacement): boolean {
  return (
    a.mode === b.mode &&
    a.top === b.top &&
    a.left === b.left &&
    a.width === b.width &&
    a.maxHeight === b.maxHeight &&
    a.arrowLeftPx === b.arrowLeftPx
  );
}

function findTourElement(
  primary?: string,
  fallback?: string
): { el: HTMLElement; matchedAttr: string } | null {
  if (typeof document === 'undefined') return null;
  const candidates = [primary, fallback].filter((x): x is string => Boolean(x));
  for (const attr of candidates) {
    const el = document.querySelector(`[data-tour="${attr}"]`);
    if (el instanceof HTMLElement) {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        return { el, matchedAttr: attr };
      }
    }
  }
  return null;
}

const CLICKABLE_SELECTOR =
  'button:not([disabled]), a[href], [role="button"]:not([aria-disabled="true"]), input[type="button"]:not([disabled]), input[type="submit"]:not([disabled])';

function hasEnabledClickableChild(el: HTMLElement | null): boolean {
  if (!el) return false;
  if (el.matches(CLICKABLE_SELECTOR)) return true;
  return Boolean(el.querySelector(CLICKABLE_SELECTOR));
}

function findFirstClickableRect(el: HTMLElement | null): DOMRect | null {
  if (!el) return null;
  if (el.matches(CLICKABLE_SELECTOR)) return el.getBoundingClientRect();
  const child = el.querySelector(CLICKABLE_SELECTOR);
  return child instanceof HTMLElement ? child.getBoundingClientRect() : el.getBoundingClientRect();
}

function getSafeViewportBand() {
  const vv = typeof window !== 'undefined' ? window.visualViewport : null;
  const vw = Math.round(vv?.width ?? window.innerWidth);
  const vh = Math.round(vv?.height ?? window.innerHeight);
  const offsetTop = Math.round(vv?.offsetTop ?? 0);
  const headerEl = document.querySelector('header');
  const headerRect = headerEl ? headerEl.getBoundingClientRect() : null;
  const headerBottom =
    headerRect && headerRect.height > 0 && headerRect.bottom > offsetTop ? headerRect.bottom : offsetTop;
  const navEl = document.querySelector('nav.fixed.bottom-0');
  const navRect = navEl ? navEl.getBoundingClientRect() : null;
  const navTop = vw < 1024 && navRect && navRect.height > 0 ? navRect.top : offsetTop + vh;

  const safeTop = Math.max(offsetTop + 8, Math.round(headerBottom) + 8);
  const safeBottom = Math.min(offsetTop + vh - 8, Math.round(navTop) - 8);

  return {
    vw,
    vh,
    safeTop,
    safeBottom: Math.max(safeTop + 180, safeBottom),
  };
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

export const SmartTourOverlay: React.FC<SmartTourOverlayProps> = ({
  mode,
  state,
  contextId,
  sandboxMode = true,
  chromeHiddenKey = '',
  onAdvanceTutorial,
  onBackTutorial,
  onSkipTutorial,
  onQuickFirstBuy,
  onCloseTour,
  onOpenFullHelp,
  onOpenTourHub,
}) => {
  const en = state.lang === 'en';
  const t = I18N[state.lang];

  const [tourStepIdx, setTourStepIdx] = useState(0);
  const [hole, setHole] = useState<HoleRect | null>(null);
  const [canInteractWithHole, setCanInteractWithHole] = useState(false);
  const [practiceCompletedKey, setPracticeCompletedKey] = useState<string>('');
  const [isAutoScrolling, setIsAutoScrolling] = useState(false);
  const [placement, setPlacement] = useState<CardPlacement>(() => ({
    mode: 'center',
    top: 100,
    left: 12,
    width: typeof window !== 'undefined' ? Math.min(396, window.innerWidth - 24) : 340,
    maxHeight: 360,
    arrowLeftPx: 160,
  }));

  const cardRef = useRef<HTMLDivElement | null>(null);
  const cardBodyRef = useRef<HTMLDivElement | null>(null);
  const cardHeightRef = useRef<number>(230);
  const lastScrolledKeyRef = useRef<string>('');
  const isProgrammaticScrollRef = useRef<boolean>(false);
  const lockedScrollYRef = useRef<number>(typeof window !== 'undefined' ? window.scrollY : 0);
  const scrollAnimRafRef = useRef<number>(0);
  const handledActionKeyRef = useRef<string>('');
  const advanceTimerRef = useRef<number>(0);
  const handleNextRef = useRef<() => void>(() => {});

  // Reset tour index on mode/context switch
  useEffect(() => {
    setTourStepIdx(0);
    lastScrolledKeyRef.current = '';
    handledActionKeyRef.current = '';
  }, [mode, contextId]);

  const rawSteps = useMemo<NormalizedStep[]>(() => {
    if (mode === 'tutorial') {
      return TUTORIAL_CONTENT.map((item) => ({
        title: en ? item.enTitle : item.ruTitle,
        body: en ? item.enBody : item.ruBody,
        what: en ? item.enWhat : item.ruWhat,
        why: en ? item.enWhy : item.ruWhy,
        action: en ? item.enAction : item.ruAction,
        tour: item.tour,
        fallbackTour: item.fallbackTour,
        requiresAction: Boolean(item.requiresAction),
        practiceScenario: item.practiceScenario,
        terms: en ? item.enTerms : item.ruTerms,
      }));
    }
    const items = contextId ? CONTEXT_TOURS[contextId] || [] : [];
    return items.map((item) => ({
      title: en ? item.enTitle : item.ruTitle,
      body: en ? item.enBody : item.ruBody,
      what: en ? item.enWhat : item.ruWhat,
      why: en ? item.enWhy : item.ruWhy,
      tour: item.tour,
      fallbackTour: item.fallbackTour,
      requiresAction: Boolean(item.requiresAction),
      practiceScenario: item.practiceScenario,
      terms: en ? item.enTerms : item.ruTerms,
    }));
  }, [mode, contextId, en]);

  const totalSteps = mode === 'tutorial' ? TUTORIAL_STEPS : rawSteps.length;
  const activeIdx =
    mode === 'tutorial'
      ? Math.max(0, Math.min(TUTORIAL_STEPS - 1, state.tutorialStep))
      : Math.max(0, Math.min(Math.max(0, rawSteps.length - 1), tourStepIdx));
  const step = rawSteps[activeIdx] || rawSteps[0];
  const stepTour = step?.tour || '';
  const stepFallback = step?.fallbackTour || '';
  const stepRequiresAction = Boolean(step?.requiresAction);
  const stepPractice = step?.practiceScenario;
  const hasStep = Boolean(step);
  const stepKey = `${mode}:${contextId || 'tut'}:${activeIdx}:${stepTour}:${stepPractice || ''}`;

  const measureAndPlace = useCallback(() => {
    if (typeof window === 'undefined' || !hasStep) return;
    const { vw, vh, safeTop, safeBottom } = getSafeViewportBand();
    const cardW = Math.min(412, Math.max(268, vw - 16));
    const cardLeft = Math.round((vw - cardW) / 2);
    const safeSpan = Math.max(200, safeBottom - safeTop);
    const liveH = cardRef.current?.getBoundingClientRect().height || 0;
    const measuredH = Math.max(
      148,
      Math.min(safeSpan, liveH > 40 ? Math.round(liveH) : cardHeightRef.current)
    );

    // Interactive mini-chart steps always render centered with clean safe-area fit
    if (stepPractice) {
      setCanInteractWithHole((prev) => (prev === false ? prev : false));
      setHole((prev) => (prev === null ? prev : null));
      const maxH = Math.min(540, Math.max(220, safeSpan - 8));
      const effectiveH = Math.min(measuredH, maxH);
      const centeredTop = Math.round(safeTop + Math.max(4, (safeSpan - effectiveH) / 2));
      const nextPlacement: CardPlacement = {
        mode: 'center',
        top: Math.max(safeTop + 4, Math.min(safeBottom - effectiveH - 4, centeredTop)),
        left: cardLeft,
        width: cardW,
        maxHeight: maxH,
        arrowLeftPx: Math.round(cardW / 2),
      };
      setPlacement((prev) => (samePlacement(prev, nextPlacement) ? prev : nextPlacement));
      return;
    }

    const found = findTourElement(stepTour || undefined, stepFallback || undefined);
    const targetEl = found?.el ?? null;
    const isEffectiveActionStep = stepRequiresAction;
    const clickableInside = isEffectiveActionStep && hasEnabledClickableChild(targetEl);
    setCanInteractWithHole((prev) => (prev === clickableInside ? prev : clickableInside));

    if (!targetEl) {
      setHole((prev) => (prev === null ? prev : null));
      const avail = Math.max(160, safeSpan - 12);
      const effectiveH = Math.min(measuredH, avail);
      const centeredTop = Math.round(safeTop + Math.max(0, (avail - effectiveH) / 2));
      const nextPlacement: CardPlacement = {
        mode: 'center',
        top: Math.max(safeTop + 4, centeredTop),
        left: cardLeft,
        width: cardW,
        maxHeight: avail,
        arrowLeftPx: Math.round(cardW / 2),
      };
      setPlacement((prev) => (samePlacement(prev, nextPlacement) ? prev : nextPlacement));
      return;
    }

    const r = targetEl.getBoundingClientRect();
    const pad = 5;
    const nextHole: HoleRect = {
      top: Math.max(2, Math.round(r.top - pad)),
      left: Math.max(2, Math.round(r.left - pad)),
      right: Math.min(vw - 2, Math.round(r.right + pad)),
      bottom: Math.min(vh - 2, Math.round(r.bottom + pad)),
      width: Math.max(16, Math.round(r.width + pad * 2)),
      height: Math.max(16, Math.round(r.height + pad * 2)),
    };
    setHole((prev) => (sameHole(prev, nextHole) ? prev : nextHole));

    const minReadableH = Math.min(230, Math.max(168, Math.round(safeSpan * 0.38)));
    const desiredMaxH = Math.min(400, Math.max(minReadableH, Math.round(safeSpan * 0.7)));

    const gap = 8;
    const availBelow = Math.max(0, safeBottom - (nextHole.bottom + gap));
    const availAbove = Math.max(0, nextHole.top - gap - safeTop);
    const targetCenterX = nextHole.left + nextHole.width / 2;
    const arrowX = Math.max(22, Math.min(cardW - 22, Math.round(targetCenterX - cardLeft)));

    if (availBelow >= minReadableH && (availBelow >= measuredH || availBelow >= availAbove)) {
      const clampedMaxH = Math.min(desiredMaxH, availBelow);
      const effectiveH = Math.min(measuredH, clampedMaxH);
      const top = Math.min(safeBottom - effectiveH, nextHole.bottom + gap);
      const nextPlacement: CardPlacement = {
        mode: 'below',
        top: Math.max(safeTop, Math.round(top)),
        left: cardLeft,
        width: cardW,
        maxHeight: clampedMaxH,
        arrowLeftPx: arrowX,
      };
      setPlacement((prev) => (samePlacement(prev, nextPlacement) ? prev : nextPlacement));
      return;
    }

    if (availAbove >= minReadableH) {
      const clampedMaxH = Math.min(desiredMaxH, availAbove);
      const effectiveH = Math.min(measuredH, clampedMaxH);
      const top = Math.max(safeTop, nextHole.top - gap - effectiveH);
      const nextPlacement: CardPlacement = {
        mode: 'above',
        top: Math.round(top),
        left: cardLeft,
        width: cardW,
        maxHeight: clampedMaxH,
        arrowLeftPx: arrowX,
      };
      setPlacement((prev) => (samePlacement(prev, nextPlacement) ? prev : nextPlacement));
      return;
    }

    // Target fills most of a small mobile viewport: dock the tooltip cleanly inside safe bounds
    // while keeping the highlighted interactive control uncovered and generous readable height.
    const dockMaxH = Math.min(350, Math.max(minReadableH, Math.round(safeSpan * 0.56)));
    const dockEffectiveH = Math.min(measuredH, dockMaxH);
    const midSafeY = safeTop + safeSpan * 0.52;

    let preferDockTop = false;
    if (clickableInside) {
      const clickRect = findFirstClickableRect(targetEl);
      const clickCenterY = clickRect ? clickRect.top + clickRect.height / 2 : r.top + r.height / 2;
      preferDockTop = clickCenterY >= midSafeY;
    } else {
      preferDockTop = availAbove > availBelow + 24;
    }

    if (preferDockTop) {
      const nextPlacement: CardPlacement = {
        mode: 'dock-top',
        top: Math.round(safeTop + 4),
        left: cardLeft,
        width: cardW,
        maxHeight: dockMaxH,
        arrowLeftPx: arrowX,
      };
      setPlacement((prev) => (samePlacement(prev, nextPlacement) ? prev : nextPlacement));
    } else {
      const top = Math.max(safeTop + 4, Math.round(safeBottom - dockEffectiveH - 4));
      const nextPlacement: CardPlacement = {
        mode: 'dock-bottom',
        top,
        left: cardLeft,
        width: cardW,
        maxHeight: dockMaxH,
        arrowLeftPx: arrowX,
      };
      setPlacement((prev) => (samePlacement(prev, nextPlacement) ? prev : nextPlacement));
    }
  }, [hasStep, stepTour, stepFallback, stepRequiresAction, stepPractice]);

  const measureRef = useRef(measureAndPlace);
  measureRef.current = measureAndPlace;

  // Custom 60fps eased scroll so spotlight + tooltip stay 100% locked with zero rubber-banding
  const runSmoothScroll = useCallback((rawDesiredY: number, durationMs = 460) => {
    if (typeof window === 'undefined') return;
    if (scrollAnimRafRef.current) {
      window.cancelAnimationFrame(scrollAnimRafRef.current);
      scrollAnimRafRef.current = 0;
    }

    const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    const targetY = Math.max(0, Math.min(maxScroll, Math.round(rawDesiredY)));
    const startY = window.scrollY;
    const delta = targetY - startY;

    if (Math.abs(delta) < 18) {
      lockedScrollYRef.current = startY;
      isProgrammaticScrollRef.current = false;
      setIsAutoScrolling(false);
      measureRef.current();
      return;
    }

    isProgrammaticScrollRef.current = true;
    setIsAutoScrolling(true);
    const startTime = performance.now();

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / durationMs);
      const eased = easeInOutCubic(progress);
      const nextY = Math.round(startY + delta * eased);

      lockedScrollYRef.current = nextY;
      window.scrollTo({ top: nextY, behavior: 'instant' as ScrollBehavior });
      measureRef.current();

      if (progress < 1) {
        scrollAnimRafRef.current = window.requestAnimationFrame(tick);
      } else {
        scrollAnimRafRef.current = 0;
        lockedScrollYRef.current = targetY;
        window.scrollTo({ top: targetY, behavior: 'instant' as ScrollBehavior });
        isProgrammaticScrollRef.current = false;
        setIsAutoScrolling(false);
        measureRef.current();
      }
    };

    scrollAnimRafRef.current = window.requestAnimationFrame(tick);
  }, []);

  // Auto-frame highlighted target smoothly when step changes
  useEffect(() => {
    if (!hasStep || stepPractice) {
      measureRef.current();
      return;
    }
    if (lastScrolledKeyRef.current === stepKey) return;
    lastScrolledKeyRef.current = stepKey;

    const timer = window.setTimeout(() => {
      const targetEl = findTourElement(stepTour || undefined, stepFallback || undefined)?.el ?? null;
      if (!targetEl) {
        measureRef.current();
        return;
      }

      const rect = targetEl.getBoundingClientRect();
      const { safeTop, safeBottom } = getSafeViewportBand();
      const safeSpan = safeBottom - safeTop;
      const docTop = rect.top + window.scrollY;
      const estimatedCard = cardRef.current?.getBoundingClientRect().height || cardHeightRef.current || 230;

      const isInFixedHeader = Boolean(targetEl.closest('header'));
      if (!isInFixedHeader) {
        const hasRoomBelow = safeBottom - (rect.bottom + 14) >= estimatedCard;
        const hasRoomAbove = rect.top - 14 - safeTop >= estimatedCard;
        const insideSafe = rect.top >= safeTop + 8 && rect.bottom <= safeBottom - 8;

        if (!insideSafe || (!hasRoomBelow && !hasRoomAbove)) {
          const docHeight = document.documentElement.scrollHeight;
          const roomAtBottomDoc = docHeight - (docTop + rect.height);
          let desiredScrollY = window.scrollY;

          if (roomAtBottomDoc + safeSpan * 0.45 >= estimatedCard + 30 && rect.height < safeSpan * 0.65) {
            desiredScrollY = Math.max(0, docTop - (safeTop + 16));
          } else {
            desiredScrollY = Math.max(0, docTop + rect.height - (safeBottom - 16));
          }
          runSmoothScroll(desiredScrollY, 460);
          return;
        }
      }

      measureRef.current();
    }, 45);

    return () => {
      window.clearTimeout(timer);
    };
  }, [hasStep, stepKey, stepTour, stepFallback, stepPractice, runSmoothScroll]);

  // Cancel any in-flight scroll animation on unmount
  useEffect(() => {
    return () => {
      if (scrollAnimRafRef.current) {
        window.cancelAnimationFrame(scrollAnimRafRef.current);
      }
      isProgrammaticScrollRef.current = false;
    };
  }, []);

  // Measure tooltip card height cleanly with ResizeObserver
  useLayoutEffect(() => {
    const el = cardRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    let rafId = 0;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const h = Math.round(entry.contentRect.height);
        if (h > 40 && Math.abs(h - cardHeightRef.current) > 4) {
          cardHeightRef.current = h;
          if (rafId) window.cancelAnimationFrame(rafId);
          rafId = window.requestAnimationFrame(() => measureRef.current());
        }
      }
    });
    ro.observe(el);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [hasStep]);

  // Keep spotlight aligned on resize/DOM/chrome transitions without periodic jumping
  useEffect(() => {
    lockedScrollYRef.current = window.scrollY;
    measureRef.current();
    let rafId = window.requestAnimationFrame(() => measureRef.current());
    const schedule = () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(() => measureRef.current());
    };
    window.addEventListener('resize', schedule, { passive: true });
    window.visualViewport?.addEventListener('resize', schedule);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', schedule);
      window.visualViewport?.removeEventListener('resize', schedule);
    };
  }, [hasStep, activeIdx, mode, contextId, stepTour, stepFallback, stepPractice, chromeHiddenKey]);

  // Strictly lock manual page scroll & keyboard page scroll during smart tour
  useEffect(() => {
    if (!hasStep) return;
    lockedScrollYRef.current = window.scrollY;

    const canScrollCardBody = (target: EventTarget | null) => {
      const body = cardBodyRef.current;
      if (!body || !(target instanceof Node) || !body.contains(target)) return false;
      return body.scrollHeight > body.clientHeight + 2;
    };

    const onWheel = (e: WheelEvent) => {
      if (canScrollCardBody(e.target)) return;
      e.preventDefault();
    };

    const onTouchMove = (e: TouchEvent) => {
      if (canScrollCardBody(e.target)) return;
      // Allow dragging range sliders inside the highlighted element if interactive
      if (e.target instanceof HTMLInputElement && e.target.type === 'range') return;
      e.preventDefault();
    };

    const onScrollGuard = () => {
      if (isProgrammaticScrollRef.current) return;
      if (Math.abs(window.scrollY - lockedScrollYRef.current) > 2) {
        window.scrollTo({ top: lockedScrollYRef.current, behavior: 'instant' as ScrollBehavior });
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '].includes(e.key)) {
        const active = document.activeElement;
        const isTypingInput =
          active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement;
        if (isTypingInput && e.key === ' ') return;
        e.preventDefault();
      }
    };

    window.addEventListener('wheel', onWheel, { capture: true, passive: false });
    window.addEventListener('touchmove', onTouchMove, { capture: true, passive: false });
    window.addEventListener('scroll', onScrollGuard, { capture: true, passive: true });
    window.addEventListener('keydown', onKeyDown, { capture: true });

    return () => {
      window.removeEventListener('wheel', onWheel, { capture: true });
      window.removeEventListener('touchmove', onTouchMove, { capture: true });
      window.removeEventListener('scroll', onScrollGuard, { capture: true });
      window.removeEventListener('keydown', onKeyDown, { capture: true });
    };
  }, [hasStep]);

  const handleClose = useCallback(() => {
    if (mode === 'tutorial') {
      onSkipTutorial?.();
    } else {
      onCloseTour?.();
    }
  }, [mode, onSkipTutorial, onCloseTour]);

  const handlePrev = useCallback(() => {
    if (mode === 'tutorial') {
      onBackTutorial?.();
    } else {
      setTourStepIdx((i) => Math.max(0, i - 1));
    }
  }, [mode, onBackTutorial]);

  const handleNext = useCallback(() => {
    if (mode === 'tutorial') {
      onAdvanceTutorial?.();
    } else if (activeIdx >= totalSteps - 1) {
      onCloseTour?.();
    } else {
      setTourStepIdx((i) => Math.min(totalSteps - 1, i + 1));
    }
  }, [mode, activeIdx, totalSteps, onAdvanceTutorial, onCloseTour]);
  handleNextRef.current = handleNext;

  // Cancel any pending step-advance timer ONLY when the step changes or overlay unmounts
  useEffect(() => {
    return () => {
      if (advanceTimerRef.current) {
        window.clearTimeout(advanceTimerRef.current);
        advanceTimerRef.current = 0;
      }
    };
  }, [stepKey]);

  // Capture-phase click listener so React state updates / node swaps never hide clicked controls
  useEffect(() => {
    if (!hasStep || !stepRequiresAction) return;

    const onDocumentClick = (e: MouseEvent) => {
      const found = findTourElement(stepTour || undefined, stepFallback || undefined);
      if (!found || !(e.target instanceof Element)) return;
      const targetEl = found.el;
      if (!targetEl.contains(e.target)) return;

      const clickable = e.target.closest(CLICKABLE_SELECTOR);
      if (!clickable || !targetEl.contains(clickable)) return;
      if (handledActionKeyRef.current === stepKey) return;
      handledActionKeyRef.current = stepKey;

      if (advanceTimerRef.current) window.clearTimeout(advanceTimerRef.current);
      advanceTimerRef.current = window.setTimeout(() => {
        advanceTimerRef.current = 0;
        handleNextRef.current();
      }, 180);
    };

    document.addEventListener('click', onDocumentClick, true);
    return () => {
      document.removeEventListener('click', onDocumentClick, true);
    };
  }, [hasStep, stepRequiresAction, stepTour, stepFallback, stepKey]);

  if (!step || totalSteps <= 0) return null;

  const isTutorial = mode === 'tutorial';
  const contextMeta = contextId ? TOUR_CONTEXT_TITLES[contextId] : null;
  const headerBadge = isTutorial
    ? en
      ? `Smart Guide | ${activeIdx + 1}/${totalSteps}`
      : `Умное обучение | ${activeIdx + 1}/${totalSteps}`
    : `${contextMeta?.icon || '🎓'} ${en ? contextMeta?.en || 'Guide' : contextMeta?.ru || 'Обучение'} | ${activeIdx + 1}/${totalSteps}`;

  const isLast = activeIdx >= totalSteps - 1;
  const actionRequired = canInteractWithHole;

  return (
    <div
      className="fixed inset-0 z-[72] pointer-events-none select-none"
      role="dialog"
      aria-live="polite"
      aria-label={step.title}
    >
      {/* 4-Panel Spotlight Mask (instant frame-locked geometry so scroll never rubber-bands) */}
      {hole ? (
        <>
          <div
            className="fixed left-0 right-0 top-0 bg-black/72 sm:backdrop-blur-[1px] pointer-events-auto touch-none"
            style={{ height: hole.top }}
          />
          <div
            className="fixed left-0 right-0 bottom-0 bg-black/72 sm:backdrop-blur-[1px] pointer-events-auto touch-none"
            style={{ top: hole.bottom }}
          />
          <div
            className="fixed left-0 bg-black/72 sm:backdrop-blur-[1px] pointer-events-auto touch-none"
            style={{ top: hole.top, height: hole.height, width: hole.left }}
          />
          <div
            className="fixed right-0 bg-black/72 sm:backdrop-blur-[1px] pointer-events-auto touch-none"
            style={{ top: hole.top, height: hole.height, left: hole.right }}
          />

          {/* Protective click shield over non-interactive informational blocks */}
          {!actionRequired && (
            <div
              className="fixed pointer-events-auto touch-none cursor-default"
              style={{
                top: hole.top,
                left: hole.left,
                width: hole.width,
                height: hole.height,
              }}
            />
          )}

          {/* Glowing Highlight Ring */}
          <div
            className={`fixed pointer-events-none rounded-xl border-2 tour-pulse ${
              actionRequired
                ? 'border-amber-400 shadow-[0_0_26px_rgba(251,191,36,0.7)]'
                : 'border-emerald-400 shadow-[0_0_22px_rgba(52,211,153,0.55)]'
            }`}
            style={{
              top: hole.top,
              left: hole.left,
              width: hole.width,
              height: hole.height,
            }}
          />

          {/* Interactive Tap Beacon (hidden if it would collide with the tooltip card) */}
          {actionRequired && (() => {
            const beaconTop = Math.max(8, hole.top - 12);
            const cardBottomEst = placement.top + Math.min(cardHeightRef.current || 220, placement.maxHeight);
            const overlapsCard = beaconTop + 22 > placement.top - 4 && beaconTop < cardBottomEst + 4;
            if (overlapsCard) return null;
            return (
              <div
                style={{
                  top: beaconTop,
                  left: Math.min(
                    (typeof window !== 'undefined' ? window.innerWidth : 380) - 96,
                    Math.max(8, hole.left + 8)
                  ),
                }}
                className="fixed z-[74] pointer-events-none px-2 py-0.5 rounded-md bg-amber-400 text-slate-950 text-[10px] font-black shadow-lg flex items-center gap-1"
              >
                <span>👆</span>
                <span>{en ? 'Tap here' : 'Нажми'}</span>
              </div>
            );
          })()}
        </>
      ) : (
        <div className="fixed inset-0 bg-black/68 sm:backdrop-blur-[1px] pointer-events-auto touch-none" />
      )}

      {/* Non-Overlapping Smart Tooltip Card */}
      <div
        ref={cardRef}
        style={{
          top: placement.top,
          left: placement.left,
          width: placement.width,
          maxHeight: placement.maxHeight,
        }}
        className={`fixed z-[75] pointer-events-auto rounded-2xl bg-[#0c101b]/98 border border-emerald-400/65 shadow-[0_18px_42px_rgba(0,0,0,0.88)] flex flex-col overflow-visible unlock-enter ${
          isAutoScrolling ? 'transition-none' : 'transition-[top,left] duration-300 ease-out'
        }`}
      >
        {/* Directional Pointer Arrow aligned with Highlighted Element */}
        {hole && placement.mode === 'below' && (
          <div
            style={{ left: placement.arrowLeftPx - 7 }}
            className="absolute -top-[7px] w-3.5 h-3.5 rotate-45 bg-[#0e1923] border-l border-t border-emerald-400/65 pointer-events-none"
          />
        )}
        {hole && placement.mode === 'above' && (
          <div
            style={{ left: placement.arrowLeftPx - 7 }}
            className="absolute -bottom-[7px] w-3.5 h-3.5 rotate-45 bg-[#0c101b] border-r border-b border-emerald-400/65 pointer-events-none"
          />
        )}

        {/* Header */}
        <div className="px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-t-2xl bg-gradient-to-r from-emerald-950/65 via-sky-950/35 to-[#0c101b] border-b border-emerald-500/25 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="w-5 h-5 sm:w-6 sm:h-6 rounded-lg bg-emerald-500/20 border border-emerald-400/45 text-emerald-300 flex items-center justify-center shrink-0">
              <Sparkles className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
            </span>
            <span className="text-[11px] font-extrabold text-emerald-300 truncate">
              {headerBadge}
            </span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {onOpenTourHub && (
              <button
                type="button"
                onClick={onOpenTourHub}
                title={en ? 'All Learning Sections' : 'Все разделы обучения'}
                aria-label={en ? 'All Learning Sections' : 'Все разделы обучения'}
                className="h-7 px-2 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/40 text-emerald-200 text-[10.5px] font-bold flex items-center gap-1 shrink-0 transition"
              >
                <LayoutGrid className="w-3 h-3 shrink-0" />
                <span>{en ? 'Topics' : 'Разделы'}</span>
              </button>
            )}
            {!isTutorial && onOpenFullHelp && (
              <button
                type="button"
                onClick={onOpenFullHelp}
                title={en ? 'Full Rules' : 'Полные правила'}
                aria-label={en ? 'Full Rules' : 'Полные правила'}
                className="h-7 px-2 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-slate-700 text-sky-300 text-[10.5px] font-bold flex items-center gap-1 shrink-0 transition"
              >
                <HelpCircle className="w-3 h-3 shrink-0" />
                <span className="hidden sm:inline">{en ? 'Rules' : 'Справка'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleClose}
              title={en ? 'Exit guide' : 'Закрыть обучение'}
              aria-label={en ? 'Exit guide' : 'Закрыть обучение'}
              className="h-7 px-2 rounded-lg bg-slate-800/90 hover:bg-slate-700 border border-slate-700 text-slate-300 text-[10.5px] font-bold flex items-center gap-1 shrink-0 transition"
            >
              <span className="hidden xs:inline sm:inline">{en ? 'Exit' : 'Выйти'}</span>
              <X className="w-3 h-3 shrink-0" />
            </button>
          </div>
        </div>

        {/* Sandbox Notice Banner */}
        {sandboxMode && (
          <div className="px-2.5 sm:px-3 py-1 bg-amber-500/12 border-b border-amber-400/20 flex items-center gap-1.5 text-[10px] leading-tight font-bold text-amber-200 shrink-0">
            <GraduationCap className="w-3.5 h-3.5 text-amber-300 shrink-0" />
            <span className="truncate">
              {en
                ? 'Training sandbox | test funds (balance safe)'
                : 'Учебный режим | тестовые деньги (баланс цел)'}
            </span>
          </div>
        )}

        {/* Scrollable Content (internal card text scrolls cleanly without shrinking header/footer) */}
        <div
          ref={cardBodyRef}
          className="flex-1 min-h-0 px-2.5 sm:px-3 py-1.5 sm:py-2 space-y-1 sm:space-y-1.5 overflow-y-auto custom-scroll select-text"
        >
          <div className="text-xs sm:text-[13px] font-black text-white leading-snug">
            {step.title}
          </div>

          <p className="text-[11px] sm:text-xs text-slate-200 leading-snug sm:leading-relaxed">
            {step.body}
          </p>

          {stepPractice && (
            <TradingPracticeChart
              scenario={stepPractice}
              lang={state.lang}
              onComplete={() => setPracticeCompletedKey(stepKey)}
            />
          )}

          {!stepPractice && step.what && (
            <div
              className={`rounded-xl px-2 sm:px-2.5 py-1 sm:py-1.5 flex items-start gap-1.5 sm:gap-2 border ${
                actionRequired
                  ? 'bg-amber-950/35 border-amber-400/50'
                  : 'bg-emerald-950/35 border-emerald-400/40'
              }`}
            >
              <MousePointerClick
                className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
                  actionRequired ? 'text-amber-300' : 'text-emerald-300'
                }`}
              />
              <div className="min-w-0 text-[11px] leading-snug">
                <span
                  className={`font-extrabold ${
                    actionRequired ? 'text-amber-300' : 'text-emerald-300'
                  }`}
                >
                  {actionRequired
                    ? en
                      ? 'Tap now: '
                      : 'Нажми сейчас: '
                    : en
                      ? 'Look here: '
                      : 'Здесь: '}
                </span>
                <span className="text-slate-100 font-semibold">{step.what}</span>
              </div>
            </div>
          )}

          {!stepPractice && step.why && (
            <div className="rounded-xl bg-[#070a12] border border-slate-700/80 px-2 sm:px-2.5 py-1 sm:py-1.5 text-[11px] leading-snug text-slate-300">
              <span className="font-extrabold text-sky-300">
                {en ? 'How it works: ' : 'Зачем: '}
              </span>
              <span>{step.why}</span>
            </div>
          )}

          {!stepPractice && !step.why && step.action && (
            <div className="text-[11px] font-semibold text-emerald-300 leading-snug">
              {step.action}
            </div>
          )}

          {step.terms && step.terms.length > 0 && (
            <div className="rounded-xl bg-[#070a12] border border-slate-800/90 px-2.5 py-1.5 space-y-1">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                {en ? 'Key symbols' : 'Обозначения'}
              </div>
              <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] leading-snug">
                {step.terms.map((term) => (
                  <div key={term.sym} className="inline-flex items-baseline gap-1 min-w-0">
                    <span className="font-mono-num font-black text-amber-300 shrink-0">
                      {term.sym}
                    </span>
                    <span className="text-slate-300">— {term.label}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {isTutorial && activeIdx === 1 && onQuickFirstBuy && (
            <button
              type="button"
              onClick={() => {
                if (handledActionKeyRef.current === stepKey) return;
                handledActionKeyRef.current = stepKey;
                onQuickFirstBuy();
                window.setTimeout(() => handleNext(), 170);
              }}
              className="w-full min-h-[42px] px-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs flex items-center justify-center transition active:scale-[0.98] shadow-lg shadow-emerald-950/40"
            >
              {en
                ? `Test Buy: ${state.selectedCoin} (25% Sandbox)`
                : `Тестовый старт: Купить ${state.selectedCoin} (25%)`}
            </button>
          )}
        </div>

        {/* Footer Controls (overlap-proof flex-wrap layout for narrow & scaled mobile fonts) */}
        <div className="px-2.5 sm:px-3 py-2 border-t border-slate-800/80 bg-[#070a12]/90 rounded-b-2xl flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-1.5 shrink-0">
            {totalSteps > 1 && (
              <div className="flex items-center gap-1">
                {rawSteps.map((_, idx) => (
                  <span
                    key={idx}
                    aria-hidden="true"
                    className={`h-1.5 rounded-full transition-[width,background-color] ${
                      idx === activeIdx
                        ? 'w-4 bg-emerald-400'
                        : idx < activeIdx
                          ? 'w-1.5 bg-emerald-500/50'
                          : 'w-1.5 bg-slate-700'
                    }`}
                  />
                ))}
              </div>
            )}
          </div>

          <div className="flex items-center gap-1.5 ml-auto shrink-0">
            {activeIdx > 0 && (
              <button
                type="button"
                onClick={handlePrev}
                className="min-h-[38px] px-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-bold flex items-center gap-0.5 shrink-0 whitespace-nowrap transition"
              >
                <ChevronLeft className="w-3.5 h-3.5 shrink-0" />
                <span>{t.tourBack}</span>
              </button>
            )}

            {stepPractice && practiceCompletedKey !== stepKey ? (
              <button
                type="button"
                onClick={handleNext}
                className="min-h-[38px] px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 text-[11px] font-bold flex items-center gap-1 shrink-0 whitespace-nowrap transition"
              >
                <span>{en ? 'Skip demo' : 'Пропустить'}</span>
                <ChevronRight className="w-3.5 h-3.5 shrink-0" />
              </button>
            ) : actionRequired ? (
              <div
                className="min-h-[38px] px-2.5 rounded-xl bg-amber-500/15 border border-amber-400/45 text-amber-200 text-[11px] font-extrabold flex items-center gap-1 shrink-0 whitespace-nowrap"
                title={
                  en
                    ? 'Tap the highlighted control on screen to continue'
                    : 'Нажмите на подсвеченную кнопку на экране, чтобы продолжить'
                }
              >
                <Lock className="w-3 h-3 text-amber-300 shrink-0" />
                <span>
                  {en
                    ? placement.mode === 'above' || placement.mode === 'dock-top'
                      ? 'Tap below'
                      : placement.mode === 'below' || placement.mode === 'dock-bottom'
                        ? 'Tap above'
                        : 'Tap target'
                    : placement.mode === 'above' || placement.mode === 'dock-top'
                      ? 'Нажми ниже'
                      : placement.mode === 'below' || placement.mode === 'dock-bottom'
                        ? 'Нажми выше'
                        : 'Нажми цель'}
                </span>
              </div>
            ) : (
              <button
                type="button"
                onClick={handleNext}
                className="min-h-[38px] px-3.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black flex items-center gap-1 shrink-0 whitespace-nowrap transition active:scale-[0.98]"
              >
                <span>
                  {isLast
                    ? isTutorial
                      ? t.tutorialFinishBtn
                      : en
                        ? 'Finish'
                        : 'Готово'
                    : t.nextBtn}
                </span>
                {!isLast && <ChevronRight className="w-3.5 h-3.5 shrink-0" />}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
