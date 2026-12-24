import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Lock } from 'lucide-react';

export interface MarketModeItem {
  key: string;
  active: boolean;
  unlocked: boolean;
  icon: string;
  label: string;
  subtitle?: string;
  dot: boolean;
  activeCls: string;
  onClick: () => void;
}

interface MarketSectionSwitcherProps {
  items: readonly MarketModeItem[];
  lang: 'ru' | 'en';
  align?: 'left' | 'right';
}

export const MarketSectionSwitcher: React.FC<MarketSectionSwitcherProps> = ({
  items,
  lang,
  align = 'right',
}) => {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent | TouchEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('touchstart', onPointerDown, { passive: true });
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('touchstart', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const activeItem = items.find((m) => m.active) ?? items[0];
  if (!activeItem) return null;

  const otherHasDot = items.some((m) => !m.active && m.unlocked && m.dot);

  return (
    <div ref={wrapRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={lang === 'en' ? 'Switch exchange section' : 'Переключить раздел биржи'}
        className={`min-h-[36px] px-3 rounded-lg border text-xs font-extrabold leading-none inline-flex items-center gap-1.5 whitespace-nowrap transition active:scale-95 ${
          open
            ? 'bg-emerald-500/25 border-emerald-400/70 text-white shadow-sm shadow-emerald-500/20'
            : activeItem.key === 'listing'
              ? 'bg-indigo-500/18 border-indigo-400/50 text-indigo-100 hover:bg-indigo-500/25'
              : activeItem.key === 'p2p'
                ? 'bg-amber-500/18 border-amber-400/50 text-amber-100 hover:bg-amber-500/25'
                : activeItem.key === 'staking'
                  ? 'bg-teal-500/18 border-teal-400/50 text-teal-100 hover:bg-teal-500/25'
                  : activeItem.key === 'grid'
                    ? 'bg-cyan-500/18 border-cyan-400/50 text-cyan-100 hover:bg-cyan-500/25'
                    : 'bg-emerald-500/15 border-emerald-400/45 text-emerald-100 hover:bg-emerald-500/22'
        }`}
      >
        <span className="text-xs leading-none shrink-0">{activeItem.icon}</span>
        <span>{activeItem.label}</span>
        {otherHasDot && (
          <span
            className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0"
            aria-hidden="true"
          />
        )}
        <ChevronDown
          className={`w-3 h-3 shrink-0 opacity-85 transition-transform ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open && (
        <div
          className={`absolute ${
            align === 'left' ? 'left-0' : 'right-0'
          } top-[calc(100%+6px)] z-40 w-[216px] rounded-2xl bg-[#0c101b]/98 border border-slate-700/90 p-1.5 shadow-[0_14px_38px_rgba(0,0,0,0.85)] sm:backdrop-blur-md space-y-1`}
        >
          {items.map((m) => (
            <button
              key={m.key}
              type="button"
              onClick={() => {
                setOpen(false);
                m.onClick();
              }}
              className={`w-full px-2.5 py-2 rounded-xl border text-left flex items-center justify-between gap-2 transition active:scale-[0.98] ${
                !m.unlocked
                  ? 'border-transparent text-slate-500 hover:bg-slate-800/40 hover:text-slate-300'
                  : m.active
                    ? 'bg-emerald-500/16 border-emerald-400/45 text-white'
                    : 'border-transparent text-slate-200 hover:bg-slate-800/80'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-sm leading-none shrink-0">{m.icon}</span>
                <div className="min-w-0">
                  <div className="text-xs font-extrabold leading-tight truncate">
                    {m.label}
                  </div>
                  {m.subtitle && (
                    <div className="text-[11px] text-slate-400 leading-tight truncate mt-0.5">
                      {m.subtitle}
                    </div>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {!m.unlocked ? (
                  <Lock className="w-3 h-3 text-slate-500 shrink-0" />
                ) : (
                  <>
                    {m.dot && (
                      <span className="w-2 h-2 rounded-full bg-amber-400 shrink-0" />
                    )}
                    {m.active && (
                      <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    )}
                  </>
                )}
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

export const MarketModeBar = MarketSectionSwitcher;
