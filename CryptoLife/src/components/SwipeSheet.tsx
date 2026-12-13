import React, { useEffect, useRef, useState } from 'react';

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
  const [dragY, setDragY] = useState(0);

  useEffect(() => {
    return () => {
      startYRef.current = null;
      startXRef.current = null;
      activeDragRef.current = false;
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
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (startYRef.current === null || startXRef.current === null || e.touches.length !== 1) return;
    const dy = e.touches[0].clientY - startYRef.current;
    const dx = Math.abs(e.touches[0].clientX - startXRef.current);
    if (!activeDragRef.current) {
      if (dy < 10) return;
      if (dx > dy * 0.9) {
        startYRef.current = null;
        return;
      }
      activeDragRef.current = true;
    }
    if (dy > 0) {
      setDragY(Math.min(260, dy));
    } else {
      setDragY(0);
    }
  };

  const handleTouchEnd = () => {
    const shouldClose = activeDragRef.current && dragY >= 72;
    startYRef.current = null;
    startXRef.current = null;
    activeDragRef.current = false;
    setDragY(0);
    if (shouldClose) {
      onClose();
    }
  };

  return (
    <div
      ref={sheetRef}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchEnd}
      style={
        dragY > 0
          ? {
              transform: `translateY(${dragY}px)`,
              transition: 'none',
            }
          : undefined
      }
      className={`sheet-enter ${className}`}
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
