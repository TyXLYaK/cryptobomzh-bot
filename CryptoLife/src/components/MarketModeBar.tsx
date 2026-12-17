import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

export interface MarketModeItem {
  key: string;
  active: boolean;
  unlocked: boolean;
  icon: string;
  label: string;
  dot: boolean;
  activeCls: string;
  onClick: () => void;
}

interface MarketModeBarProps {
  items: readonly MarketModeItem[];
  lang: 'ru' | 'en';
}

export const MarketModeBar: React.FC<MarketModeBarProps> = ({ items, lang }) => {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const activeBtnRef = useRef<HTMLButtonElement | null>(null);
  const [scrollMeta, setScrollMeta] = useState({
    canLeft: false,
    canRight: false,
    hasOverflow: false,
    thumbLeftPct: 0,
    thumbWidthPct: 100,
  });

  const syncScrollMeta = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const { scrollLeft, scrollWidth, clientWidth } = el;
    const maxScroll = Math.max(0, scrollWidth - clientWidth);
    const hasOverflow = maxScroll > 6;
    const canLeft = scrollLeft > 4;
    const canRight = maxScroll - scrollLeft > 4;
    const thumbWidthPct = hasOverflow
      ? Math.max(22, Math.min(85, (clientWidth / scrollWidth) * 100))
      : 100;
    const thumbLeftPct =
      hasOverflow && maxScroll > 0
        ? (scrollLeft / maxScroll) * (100 - thumbWidthPct)
        : 0;
    setScrollMeta((prev) =>
      prev.canLeft === canLeft &&
      prev.canRight === canRight &&
      prev.hasOverflow === hasOverflow &&
      Math.abs(prev.thumbLeftPct - thumbLeftPct) < 0.5 &&
      Math.abs(prev.thumbWidthPct - thumbWidthPct) < 0.5
        ? prev
        : { canLeft, canRight, hasOverflow, thumbLeftPct, thumbWidthPct }
    );
  }, []);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    syncScrollMeta();
    el.addEventListener('scroll', syncScrollMeta, { passive: true });
    window.addEventListener('resize', syncScrollMeta, { passive: true });
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(syncScrollMeta);
      ro.observe(el);
    }
    return () => {
      el.removeEventListener('scroll', syncScrollMeta);
      window.removeEventListener('resize', syncScrollMeta);
      ro?.disconnect();
    };
  }, [syncScrollMeta, items.length]);

  const activeKey = items.find((i) => i.active)?.key;
  useEffect(() => {
    const btn = activeBtnRef.current;
    const el = scrollRef.current;
    if (!btn || !el || el.scrollWidth <= el.clientWidth + 6) return;
    btn.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
  }, [activeKey]);

  const scrollByDir = (dir: -1 | 1) => {
    const el = scrollRef.current;
    if (!el) return;
    const step = Math.max(130, Math.round(el.clientWidth * 0.6));
    el.scrollBy({ left: dir * step, behavior: 'smooth' });
  };

  return (
    <div className="relative rounded-xl sm:rounded-2xl bg-[#0c101b]/95 border border-slate-800/80 overflow-hidden">
      <div
        ref={scrollRef}
        data-tour="market-trade-tabs"
        className={`flex items-center gap-1 overflow-x-auto no-scrollbar p-1 sm:p-1 sm:grid sm:grid-cols-6 ${
          scrollMeta.canRight ? 'pr-9 sm:pr-1' : ''
        } ${scrollMeta.canLeft ? 'pl-9 sm:pl-1' : ''}`}
      >
        {items.map((m) => (
          <button
            key={m.key}
            ref={m.active ? activeBtnRef : undefined}
            type="button"
            onClick={m.onClick}
            className={`relative min-h-[34px] shrink-0 px-2.5 sm:px-2 py-1 rounded-lg sm:rounded-xl text-[11px] sm:text-xs font-extrabold leading-none flex items-center justify-center gap-1 whitespace-nowrap transition active:scale-95 ${
              !m.unlocked
                ? 'text-slate-500 hover:text-slate-300'
                : m.active
                  ? m.activeCls
                  : 'text-slate-300 hover:bg-slate-900/75'
            }`}
          >
            <span className="text-xs leading-none shrink-0">{m.icon}</span>
            <span>{m.label}</span>
            {!m.unlocked ? (
              <span className="text-[10px] leading-none opacity-80 shrink-0">🔒</span>
            ) : m.dot ? (
              <span
                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                  m.active ? 'bg-slate-950' : 'bg-amber-400'
                }`}
              />
            ) : null}
          </button>
        ))}
      </div>

      {/* Mobile Left Scroll Indicator + Tap Arrow */}
      {scrollMeta.canLeft && (
        <div className="sm:hidden absolute inset-y-0 left-0 w-10 bg-gradient-to-r from-[#0c101b] via-[#0c101b]/92 to-transparent flex items-center justify-start pl-1 pointer-events-none">
          <button
            type="button"
            onClick={() => scrollByDir(-1)}
            aria-label={lang === 'en' ? 'Scroll tabs left' : 'Прокрутить вкладки влево'}
            className="pointer-events-auto w-6 h-6 rounded-md bg-slate-900/95 hover:bg-slate-800 border border-sky-400/45 text-sky-200 flex items-center justify-center shadow-[0_0_10px_rgba(56,189,248,0.28)] active:scale-90 transition"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Mobile Right Scroll Indicator + Tap Arrow */}
      {scrollMeta.canRight && (
        <div className="sm:hidden absolute inset-y-0 right-0 w-10 bg-gradient-to-l from-[#0c101b] via-[#0c101b]/92 to-transparent flex items-center justify-end pr-1 pointer-events-none">
          <button
            type="button"
            onClick={() => scrollByDir(1)}
            aria-label={lang === 'en' ? 'Scroll tabs right' : 'Прокрутить вкладки вправо'}
            className="pointer-events-auto w-6 h-6 rounded-md bg-slate-900/95 hover:bg-slate-800 border border-sky-400/55 text-sky-200 flex items-center justify-center shadow-[0_0_10px_rgba(56,189,248,0.32)] active:scale-90 transition"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Mobile Thin Bottom Scroll Position Bar */}
      {scrollMeta.hasOverflow && (
        <div
          aria-hidden="true"
          className="sm:hidden h-[2.5px] w-full bg-slate-800/80 relative overflow-hidden"
        >
          <div
            className="absolute top-0 bottom-0 rounded-full bg-gradient-to-r from-sky-400 via-emerald-400 to-sky-300 transition-[left,width] duration-100"
            style={{
              left: `${scrollMeta.thumbLeftPct}%`,
              width: `${scrollMeta.thumbWidthPct}%`,
            }}
          />
        </div>
      )}
    </div>
  );
};
