import { useCallback, useEffect, useRef, useState } from 'react';
import { configurePwaIdentity, getPwaAppKind, type PwaAppKind } from '@/lib/pwa';

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
  __pwaRole?: string;
  __consumed?: boolean;
}

declare global {
  interface Window {
    __saloniq_role_prompts?: Record<string, BeforeInstallPromptEvent | null>;
  }
}

export type PwaInstallResult = 'accepted' | 'dismissed' | 'ios' | 'unavailable' | 'installed';

export const isStandaloneDisplayMode = () => {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone)
  );
};

const normalizeKind = (kind?: PwaAppKind): PwaAppKind => {
  if (kind === 'customer') return 'public';
  return kind || 'public';
};

export function usePwaInstall(explicitKind?: PwaAppKind) {
  const promptInFlightRef = useRef(false);
  const getInitialKind = (): PwaAppKind => {
    if (explicitKind) return normalizeKind(explicitKind);
    if (typeof window !== 'undefined') {
      const docKind = document.documentElement.dataset.pwaKind as PwaAppKind | undefined;
      if (docKind) return normalizeKind(docKind);
      return normalizeKind(getPwaAppKind(window.location.pathname));
    }
    return 'public';
  };

  const [effectiveKind, setEffectiveKind] = useState<PwaAppKind>(getInitialKind);

  const getRolePrompt = useCallback((role: PwaAppKind): BeforeInstallPromptEvent | null => {
    if (typeof window === 'undefined') return null;
    const prompt = window.__saloniq_role_prompts?.[role];
    if (prompt && !prompt.__consumed && prompt.__pwaRole === role) {
      return prompt;
    }
    return null;
  }, []);

  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(() => {
    return getRolePrompt(getInitialKind());
  });

  const checkIsRoleInstalled = useCallback((role: PwaAppKind): boolean => {
    if (typeof window === 'undefined') return false;

    // 1. In standalone display mode: Check which app is actually active
    if (isStandaloneDisplayMode()) {
      const activeSessionRole = sessionStorage.getItem('saloniq_active_pwa_session');
      if (activeSessionRole) {
        return activeSessionRole === role;
      }
      const path = window.location.pathname;
      if (role === 'admin') return path === '/admin' || path.startsWith('/admin/');
      if (role === 'manager') return path === '/manager' || path.startsWith('/manager/');
      if (role === 'staff') return path === '/staff' || path.startsWith('/staff/');
      if (role === 'public') return !path.startsWith('/admin') && !path.startsWith('/manager') && !path.startsWith('/staff');
      return false;
    }

    // 2. In normal browser tab:
    // If browser actively provides an install prompt for this role, the app is eligible/not installed
    const activePrompt = window.__saloniq_role_prompts?.[role];
    if (activePrompt && !activePrompt.__consumed && activePrompt.__pwaRole === role) {
      return false;
    }

    // Check if an accepted install record exists for this specific role
    try {
      const record = localStorage.getItem(`saloniq_pwa_installed_${role}`);
      if (record) {
        return true;
      }
    } catch {
      // Storage can be unavailable in private or restricted browser contexts.
    }

    return false;
  }, []);

  const [installed, setInstalled] = useState<boolean>(() => checkIsRoleInstalled(getInitialKind()));
  const isIos = typeof window !== 'undefined' && (
    /iphone|ipad|ipod/i.test(window.navigator.userAgent) ||
    (/macintosh/i.test(window.navigator.userAgent) && window.navigator.maxTouchPoints > 1)
  );

  useEffect(() => {
    const targetKind = normalizeKind(explicitKind || getPwaAppKind(window.location.pathname));
    setEffectiveKind(targetKind);
    configurePwaIdentity(targetKind);

    const syncState = () => {
      const currentPrompt = getRolePrompt(targetKind);
      setInstallPrompt(currentPrompt);
      setInstalled(checkIsRoleInstalled(targetKind));
    };

    syncState();

    const handlePromptReady = (event: Event) => {
      const customEvent = event as CustomEvent<{ kind?: string }>;
      const eventKind = customEvent.detail?.kind;
      if (!eventKind || eventKind === targetKind || (eventKind === 'customer' && targetKind === 'public')) {
        syncState();
      }
    };

    const handleInstallState = (event: Event) => {
      const customEvent = event as CustomEvent<{ kind?: string }>;
      if (customEvent.detail?.kind === targetKind) syncState();
    };

    window.addEventListener('saloniq:pwa-prompt-ready', handlePromptReady);
    window.addEventListener('saloniq:pwa-install-state', handleInstallState);
    window.addEventListener('focus', syncState);

    return () => {
      window.removeEventListener('saloniq:pwa-prompt-ready', handlePromptReady);
      window.removeEventListener('saloniq:pwa-install-state', handleInstallState);
      window.removeEventListener('focus', syncState);
    };
  }, [explicitKind, getRolePrompt, checkIsRoleInstalled]);

  const install = useCallback(async (): Promise<PwaInstallResult> => {
    if (installed) return 'installed';
    if (isIos) return 'ios';
    if (promptInFlightRef.current) return 'unavailable';

    const promptToUse = getRolePrompt(effectiveKind);
    if (!promptToUse) {
      return 'unavailable';
    }

    try {
      promptInFlightRef.current = true;
      // Mark as consumed immediately to prevent reuse
      promptToUse.__consumed = true;
      if (typeof window !== 'undefined' && window.__saloniq_role_prompts) {
        window.__saloniq_role_prompts[effectiveKind] = null;
      }
      setInstallPrompt(null);

      // Invoke prompt synchronously inside user gesture
      await promptToUse.prompt();
      const choice = await promptToUse.userChoice;

      if (choice.outcome === 'accepted') {
        try {
          localStorage.setItem(
            `saloniq_pwa_installed_${effectiveKind}`,
            JSON.stringify({ role: effectiveKind, installedAt: Date.now() })
          );
        } catch {
          // Installation still succeeds when persistent storage is unavailable.
        }
        setInstalled(true);
        return 'accepted';
      }

      return choice.outcome;
    } catch (err) {
      console.warn('Install prompt execution failed:', err);
      return 'unavailable';
    } finally {
      promptInFlightRef.current = false;
    }
  }, [effectiveKind, getRolePrompt, installed, isIos]);

  return {
    install,
    installed,
    installReady: Boolean(installPrompt || getRolePrompt(effectiveKind)),
    isIos,
    kind: effectiveKind,
  };
}
