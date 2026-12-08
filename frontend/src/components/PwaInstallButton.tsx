import { useState } from 'react';
import { CheckCircle2, Download, Share2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { usePwaInstall } from '@/hooks/usePwaInstall';
import { getPwaAppKind, type PwaAppKind } from '@/lib/pwa';
import { useLocation } from 'react-router-dom';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';

interface PwaInstallButtonProps {
  compact?: boolean;
  className?: string;
  kind?: PwaAppKind;
}

export function PwaInstallButton({ compact = false, className, kind }: PwaInstallButtonProps) {
  const [showIosGuide, setShowIosGuide] = useState(false);
  let locationPath = '';
  try {
    const loc = useLocation();
    locationPath = loc.pathname;
  } catch {
    locationPath = typeof window !== 'undefined' ? window.location.pathname : '';
  }

  const resolvedKind = kind || getPwaAppKind(locationPath);
  const normalizedKind = resolvedKind === 'customer' ? 'public' : resolvedKind;
  const { install, installed, isIos } = usePwaInstall(normalizedKind);
  const pwaPaths: Record<string, string> = {
    public: '/',
    admin: '/admin',
    manager: '/manager',
    staff: '/staff',
  };
  const isCorrectPwaPage = getPwaAppKind(locationPath) === normalizedKind;
  const displayInstalled = isCorrectPwaPage && installed;

  const appNames: Record<string, string> = {
    customer: 'ApplePai Salon — Public',
    public: 'ApplePai Salon — Public',
    admin: 'ApplePai Admin',
    manager: 'ApplePai Manager',
    staff: 'ApplePai Staff',
  };

  const appName = appNames[normalizedKind] || 'ApplePai Salon — Public';

  const handleInstall = async () => {
    if (!isCorrectPwaPage) {
      window.location.assign(`${pwaPaths[normalizedKind]}?install=1`);
      return;
    }

    if (displayInstalled) {
      toast.success(`${appName} is already open as an installed app.`);
      return;
    }

    const result = await install();

    if (result === 'accepted') {
      toast.success(`Installing ${appName}...`);
    } else if (result === 'dismissed') {
      // User cancelled install prompt
    } else if (result === 'installed') {
      toast.success(`${appName} is already open as an installed app.`);
    } else if (result === 'ios' || isIos) {
      setShowIosGuide(true);
    } else if (result === 'unavailable') {
      const isMobile = typeof navigator !== 'undefined' && (
        /android|iphone|ipad|ipod/i.test(navigator.userAgent) ||
        (navigator.maxTouchPoints > 1 && /mac/i.test(navigator.userAgent))
      );
      if (isMobile) {
        toast.info(
          `To install ${appName}: Tap Chrome menu (⋮) → "Install app".`,
          { duration: 4000 }
        );
      } else {
        toast.info(
          `To install ${appName}: Click install icon (⊕) in browser address bar, or menu (⋮) → "Install page as app...".`,
          { duration: 4000 }
        );
      }
    }
  };

  return (
    <>
    <Button
      type="button"
      onClick={handleInstall}
      disabled={displayInstalled}
      aria-label={displayInstalled ? `${appName} is installed` : `Install ${appName} app`}
      className={cn(
        'font-bold transition-colors focus-visible:ring-2 focus-visible:ring-violet-400 focus-visible:ring-offset-2',
        compact
          ? 'h-9 w-full justify-start rounded-xl border border-gray-700 bg-gray-900 px-3 text-xs text-gray-100 shadow-none hover:bg-gray-800 disabled:border-emerald-500/20 disabled:bg-gray-900 disabled:text-emerald-400'
          : 'h-10 rounded-xl bg-violet-600 px-4 text-xs text-white shadow-md shadow-violet-600/20 hover:bg-violet-500 disabled:bg-emerald-600 disabled:text-white',
        className
      )}
    >
      {displayInstalled ? <CheckCircle2 className="mr-2 h-4 w-4 text-emerald-400" /> : <Download className="mr-2 h-4 w-4" />}
      {displayInstalled ? 'App Installed' : `Install ${appName}`}
    </Button>
    <Dialog open={showIosGuide} onOpenChange={setShowIosGuide}>
      <DialogContent className="w-[calc(100vw-2rem)] max-w-sm rounded-2xl p-5 sm:p-6">
        <DialogHeader className="text-left">
          <DialogTitle>Install {appName} on iPhone</DialogTitle>
          <DialogDescription>Use Safari to add this app to your Home Screen.</DialogDescription>
        </DialogHeader>
        <ol className="space-y-3 text-sm text-foreground">
          <li>1. Open this page in Safari if you are using another browser.</li>
          <li className="flex items-start gap-2"><span>2.</span><Share2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /><span>Tap Share, then choose <strong>Add to Home Screen</strong>.</span></li>
          <li>3. Check the name, then tap <strong>Add</strong>.</li>
        </ol>
      </DialogContent>
    </Dialog>
    </>
  );
}
