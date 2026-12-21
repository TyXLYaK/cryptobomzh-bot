import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertCircle, X } from 'lucide-react';

export interface InfoNotePopoverProps {
  title?: React.ReactNode;
  body: React.ReactNode;
  tip?: React.ReactNode;
  badge?: React.ReactNode;
  ariaLabel: string;
  tone?: 'amber' | 'emerald';
  buttonClassName?: string;
  renderTrigger?: (opts: {
    open: boolean;
    toggle: (e: React.MouseEvent) => void;
    ref: React.RefObject<HTMLButtonElement | null>;
  }) => React.ReactNode;
}

interface PopoverCoords {
  top: number;
  left: number;
  width: number;
  arrowLeft: number;
  placement: 'top' | 'bottom';
  ready: boolean;
}

export const InfoNotePopover: React.FC<InfoNotePopoverProps> = ({
  title,
  body,
  tip,
  badge,
  ariaLabel,
  tone = 'amber',
  buttonClassName,
  renderTrigger,
}) => {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const [coords, setCoords] = useState<PopoverCoords>({
    top: -9999,
    left: 12,
    width: 268,
    arrowLeft: 20,
    placement: 'bottom',
    ready: false,
  });

  const updatePosition = useCallback(() => {
    const triggerEl = triggerRef.current;
    const popEl = popoverRef.current;
    if (!triggerEl || !popEl) return;

    const rect = triggerEl.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const margin = 12;
    const gap = 9;
    const width = Math.min(288, Math.max(210, vw - margin * 2));
    const popHeight = popEl.offsetHeight || 96;

    const triggerCenterX = rect.left + rect.width / 2;
    // Prefer aligning nicely relative to trigger without overflowing viewport edges
    const idealLeft =
      triggerCenterX > vw * 0.55
        ? rect.right - width
        : triggerCenterX < vw * 0.45
          ? rect.left
          : triggerCenterX - width / 2;
    const left = Math.min(Math.max(margin, idealLeft), vw - width - margin);
    const arrowLeft = Math.min(Math.max(14, triggerCenterX - left), width - 14);

    const spaceBelow = vh - rect.bottom - margin;
    const spaceAbove = rect.top - margin;

    let placement: 'top' | 'bottom' = 'bottom';
    let top = rect.bottom + gap;

    if (spaceBelow >= popHeight + gap) {
      placement = 'bottom';
      top = rect.bottom + gap;
    } else if (spaceAbove >= popHeight + gap) {
      placement = 'top';
      top = rect.top - popHeight - gap;
    } else if (spaceAbove > spaceBelow) {
      placement = 'top';
      top = Math.max(margin, rect.top - popHeight - gap);
    } else {
      placement = 'bottom';
      top = Math.min(vh - popHeight - margin, rect.bottom + gap);
    }

    setCoords({
      top,
      left,
      width,
      arrowLeft,
      placement,
      ready: true,
    });
  }, []);

  useLayoutEffect(() => {
    if (!open) {
      setCoords((prev) => (prev.ready ? { ...prev, ready: false } : prev));
      return;
    }
    updatePosition();
  }, [open, updatePosition, title, body, tip, badge]);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (triggerRef.current?.contains(target)) return;
      if (popoverRef.current?.contains(target)) return;
      setOpen(false);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };

    const handleScroll = (e: Event) => {
      const target = e.target as Node | null;
      if (target && popoverRef.current?.contains(target)) return;
      setOpen(false);
    };

    const handleResize = () => setOpen(false);

    document.addEventListener('pointerdown', handlePointerDown, true);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('resize', handleResize);

    return () => {
      document.removeEventListener('pointerdown', handlePointerDown, true);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('resize', handleResize);
    };
  }, [open]);

  const toggle = (e: React.MouseEvent) => {
    e.stopPropagation();
    setOpen((prev) => !prev);
  };

  const isEmerald = tone === 'emerald';
  const activeTriggerCls = isEmerald
    ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200'
    : 'bg-amber-500/20 border-amber-400/60 text-amber-200';
  const idleTriggerCls = 'bg-slate-900/95 border-slate-700/80 text-slate-400 hover:text-white';
  const popoverBorderCls = isEmerald ? 'border-emerald-400/50' : 'border-amber-400/50';
  const titleCls = isEmerald ? 'text-emerald-200' : 'text-amber-200';
  const arrowBorderCls = isEmerald ? 'border-emerald-400/50' : 'border-amber-400/50';

  return (
    <>
      {renderTrigger ? (
        renderTrigger({ open, toggle, ref: triggerRef })
      ) : (
        <button
          ref={triggerRef}
          type="button"
          onClick={toggle}
          aria-expanded={open}
          aria-label={ariaLabel}
          className={
            buttonClassName
              ? `${buttonClassName} ${open ? activeTriggerCls : ''}`
              : `w-6 h-6 rounded-md border flex items-center justify-center shrink-0 transition ${
                  open ? activeTriggerCls : idleTriggerCls
                }`
          }
        >
          <AlertCircle className="w-3.5 h-3.5" />
        </button>
      )}

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={popoverRef}
            role="dialog"
            aria-label={ariaLabel}
            onClick={(e) => e.stopPropagation()}
            style={{
              position: 'fixed',
              top: coords.top,
              left: coords.left,
              width: coords.width,
              zIndex: 140,
              opacity: coords.ready ? 1 : 0,
            }}
            className={`rounded-xl bg-[#0e1424]/98 sm:backdrop-blur-md border ${popoverBorderCls} px-3 py-2.5 shadow-[0_14px_38px_rgba(0,0,0,0.72)] text-[11.5px] leading-snug text-slate-200 transition-opacity duration-100`}
          >
            {/* Caret arrow pointing at the (!) trigger */}
            <span
              aria-hidden="true"
              style={{ left: coords.arrowLeft - 5 }}
              className={`absolute w-2.5 h-2.5 bg-[#0e1424] rotate-45 ${
                coords.placement === 'bottom'
                  ? `-top-[6px] border-l border-t ${arrowBorderCls}`
                  : `-bottom-[6px] border-r border-b ${arrowBorderCls}`
              }`}
            />

            <div className="relative flex items-start justify-between gap-2">
              <div className="min-w-0 flex-1 space-y-1">
                {(title || badge) && (
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {title && <span className={`font-extrabold text-[11.5px] ${titleCls}`}>{title}</span>}
                    {badge}
                  </div>
                )}
                <p className="text-slate-200 leading-relaxed">{body}</p>
                {tip && <p className="text-[10.5px] text-amber-300/95 leading-snug pt-0.5">{tip}</p>}
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setOpen(false);
                }}
                aria-label="Close"
                className="text-slate-500 hover:text-white p-0.5 -mr-1 -mt-0.5 shrink-0 rounded"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>,
          document.body
        )}
    </>
  );
};
