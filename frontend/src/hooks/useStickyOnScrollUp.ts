import { useEffect, useRef, useState } from 'react';

const DEFAULT_HEADER_HEIGHT = 56;

function readHeaderHeight() {
  const raw = getComputedStyle(document.documentElement).getPropertyValue('--app-header-height');
  const parsed = Number.parseFloat(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_HEADER_HEIGHT;
}

/**
 * Sticky tab bars: stop at the bottom of the app header when scrolling up the page,
 * and move down naturally when scrolling down back towards the top of the page.
 */
export function useStickyOnScrollUp(minWidth = 0) {
  const sentinelRef = useRef<HTMLDivElement>(null);
  const [isStuck, setIsStuck] = useState(false);
  const [isVisible, setIsVisible] = useState(true);

  useEffect(() => {
    let frame = 0;

    const update = () => {
      frame = 0;
      if (minWidth > 0 && window.innerWidth < minWidth) {
        setIsStuck(false);
        setIsVisible(true);
        return;
      }

      const sentinel = sentinelRef.current;
      if (!sentinel) return;

      const headerHeight = readHeaderHeight();
      const rect = sentinel.getBoundingClientRect();
      const stuck = rect.top <= headerHeight + 1;
      setIsStuck(stuck);
      setIsVisible(true);
    };

    const onScrollOrResize = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(update);
    };

    update();
    window.addEventListener('scroll', onScrollOrResize, { passive: true });
    window.addEventListener('resize', onScrollOrResize);
    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      window.removeEventListener('scroll', onScrollOrResize);
      window.removeEventListener('resize', onScrollOrResize);
    };
  }, [minWidth]);

  return { sentinelRef, isStuck, isVisible };
}

export function stickyOnScrollUpClassName(isStuck: boolean, _isVisible = true) {
  return [
    'sticky z-30 top-[var(--app-header-height,3.5rem)]',
    'transition-all duration-200 ease-out',
  ].filter(Boolean).join(' ');
}
