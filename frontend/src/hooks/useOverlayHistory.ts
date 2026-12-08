import { useEffect, useRef, useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

export type OverlayId = 'sidebar' | 'notifications' | 'notification_detail' | 'cart' | 'social_contact';

/**
 * Safely extracts the current browser history state without mutating it
 * and guarantees preservation of React Router's internal metadata ({ usr, key, idx }).
 */
export function getSafeHistoryState(): Record<string, unknown> {
  try {
    const current = window.history.state;
    return (current && typeof current === 'object' && !Array.isArray(current)) ? { ...current } : {};
  } catch {
    return {};
  }
}

interface UseOverlayHistoryOptions {
  activeOverlay: OverlayId | null;
  onPopStateClose: (overlayId: OverlayId) => void;
}

export function useOverlayHistory({ activeOverlay, onPopStateClose }: UseOverlayHistoryOptions) {
  const isProgrammaticCloseRef = useRef(false);
  const activeOverlayRef = useRef<OverlayId | null>(activeOverlay);
  const location = useLocation();
  const navigate = useNavigate();

  // Keep the active overlay ref in sync synchronously
  useEffect(() => {
    activeOverlayRef.current = activeOverlay;
  }, [activeOverlay]);

  // On initial mount: if the page was refreshed while an overlay tag was present, clean it up
  useEffect(() => {
    const state = getSafeHistoryState();
    if (state.__applepai_overlay) {
      const { __applepai_overlay, ...cleanState } = state;
      window.history.replaceState(cleanState, '', window.location.href);
    }
  }, []);

  // Synchronize history entry when activeOverlay changes
  useEffect(() => {
    if (!activeOverlay) return;

    const existingState = getSafeHistoryState();

    // If history state already points to this overlay (e.g. after popstate), do not push duplicate
    if (existingState.__applepai_overlay === activeOverlay) {
      return;
    }

    // Push new history entry while preserving React Router's state (usr, key, idx)
    window.history.pushState(
      { ...existingState, __applepai_overlay: activeOverlay },
      '',
      window.location.href
    );
  }, [activeOverlay]);

  // Handle native browser back / Android back button / iOS edge-swipe popstate
  useEffect(() => {
    const handlePopState = (event: PopStateEvent) => {
      // If this popstate was triggered programmatically by our own close helper, suppress it
      if (isProgrammaticCloseRef.current) {
        isProgrammaticCloseRef.current = false;
        return;
      }

      const currentActive = activeOverlayRef.current;
      if (!currentActive) {
        // No overlay active; allow standard browser navigation
        return;
      }

      // Close topmost active overlay
      onPopStateClose(currentActive);
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [onPopStateClose]);

  /**
   * UI Close helper for X buttons, backdrops, or keyboard Escape key.
   * Immediately updates React state, sets programmatic guard, and pops the history entry if present.
   */
  const closeProgrammatically = useCallback((overlayId: OverlayId, closeStateFn?: () => void) => {
    if (closeStateFn) {
      closeStateFn();
    }

    const state = getSafeHistoryState();
    if (state.__applepai_overlay) {
      isProgrammaticCloseRef.current = true;
      window.history.back();
    }
  }, []);

  /**
   * Safe navigation helper for links inside open overlays.
   * If navigating to the same URL: simply closes the overlay cleanly.
   * If navigating to a different URL: replaces the transient overlay history entry
   * so pressing Back returns cleanly to the originating page with the drawer closed.
   */
  const navigateFromOverlay = useCallback((to: string, overlayId: OverlayId, closeStateFn?: () => void) => {
    const currentFull = location.pathname + location.search;

    if (to === currentFull) {
      closeProgrammatically(overlayId, closeStateFn);
      return;
    }

    if (closeStateFn) {
      closeStateFn();
    }

    navigate(to, { replace: true });
  }, [location.pathname, location.search, navigate, closeProgrammatically]);

  /**
   * Safe direct switching between Level 1 drawers (e.g. Notifications -> Cart).
   * Replaces the overlay tag in-place without adding extra history steps or leaving stale state.
   */
  const switchOverlay = useCallback((targetOverlay: OverlayId) => {
    const existingState = getSafeHistoryState();
    window.history.replaceState(
      { ...existingState, __applepai_overlay: targetOverlay },
      '',
      window.location.href
    );
  }, []);

  return {
    closeProgrammatically,
    navigateFromOverlay,
    switchOverlay,
  };
}
