import React, { useEffect, useRef } from 'react';

interface SwipeSheetProps {
  onClose: () => void;
  className?: string;
  showHandle?: boolean;
  children: React.ReactNode;
}

/**
 * Mobile bottom-sheet container with smooth swipe-down-to-close gesture.
 * Only activates drag-to-close when the touched scrollable ancestor is at scrollTop === 0,
 * so normal scrolling inside long modals (Chat, Profile, Settings, Daily, Roadmap) is never blocked.
 */
export const SwipeSheet: React.FC<SwipeSheetProps> = ({
  onClose,
  className = '',
  showHandle = true,
  children,
}) => {
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const startYRef = useRef<number | null>(null);
  const startXRef = useRef<number | null>(null);
  const activeDragRef = useRef<boolean>(false);
  const dragYRef = useRef<number>(0);

  const resetSheetTransform = (animate: boolean) => {
    const el = sheetRef.current;
    if (!el) return;
    if (animate) {
      el.style.transition = 'transform 180ms cubic-bezier(0.22, 1, 0.36, 1)';
      el.style.transform = 'translate3d(0, 0, 0)';
      window.setTimeout(() => {
        if (sheetRef.current && !activeDragRef.current) {
          sheetRef.current.style.transition = '';
          sheetRef.current.style.transform = '';
        }
      }, 190);
    } else {
      el.style.transition = '';
      el.style.transform = '';
    }
  };

  useEffect(() => {
    return () => {
      startYRef.current = null;
      startXRef.current = null;
      activeDragRef.current = false;
      dragYRef.current = 0;
    };
  }, []);

  const canStartDragFromTarget = (target: EventTarget | null): boolean => {
    if (typeof window !== 'undefined' && window.innerWidth >= 640) return false;
    let node = target as HTMLElement | null;
    const root = sheetRef.current;
    while (node && node !== root) {
      const tag = node.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return false;
      const style = window.getComputedStyle(node);
      const scrollable =
        (style.overflowY === 'auto' || style.overflowY === 'scroll') &&
        node.scrollHeight > node.clientHeight + 2;
      if (scrollable && node.scrollTop > 2) return false;
      node = node.parentElement;
    }
    return true;
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 1) return;
    if (!canStartDragFromTarget(e.target)) {
      startYRef.current = null;
      return;
    }
    startYRef.current = e.touches[0].clientY;
    startXRef.current = e.touches[0].clientX;
    activeDragRef.current = false;
    dragYRef.current = 0;
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (startYRef.current === null || startXRef.current === null || e.touches.length !== 1) return;
    const dy = e.touches[0].clientY - startYRef.current;
    const dx = Math.abs(e.touches[0].clientX - startXRef.current);
    if (!activeDragRef.current) {
      if (dy < 12) return;
      if (dx > dy * 0.85) {
        startYRef.current = null;
        return;
      }
      activeDragRef.current = true;
    }
    const clamped = dy > 0 ? Math.min(260, dy) : 0;
    dragYRef.current = clamped;
    const el = sheetRef.current;
    if (el) {
      el.style.transition = 'none';
      el.style.transform = clamped > 0 ? `translate3d(0, ${clamped}px, 0)` : '';
    }
  };

  const handleTouchEnd = () => {
    const shouldClose = activeDragRef.current && dragYRef.current >= 72;
    const hadDrag = dragYRef.current > 0;
    startYRef.current = null;
    startXRef.current = null;
    activeDragRef.current = false;
    dragYRef.current = 0;
    if (shouldClose) {
      resetSheetTransform(false);
      onClose();
    } else if (hadDrag) {
      resetSheetTransform(true);
    }
  };

  return (
    <div
      ref={sheetRef}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchEnd}
      className={`sheet-enter overscroll-contain will-change-transform ${className}`}
    >
      {showHandle && (
        <div
          className="sm:hidden w-full pt-2 pb-1 flex justify-center bg-[#070a12] shrink-0"
          aria-hidden="true"
        >
          <span className="w-10 h-1 rounded-full bg-slate-600/80" />
        </div>
      )}
      {children}
    </div>
  );
};
