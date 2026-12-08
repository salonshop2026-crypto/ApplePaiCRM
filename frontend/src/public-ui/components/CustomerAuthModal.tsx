import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Sparkles } from 'lucide-react';
import { CustomerAuthPanel } from '@/public-ui/components/CustomerAuthPanel';

interface CustomerAuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (phone: string) => void;
  title?: string;
  description?: string;
}

export function CustomerAuthModal({
  isOpen,
  onClose,
  onSuccess,
  title = 'Sign in to save',
  description = 'Use your verified customer account to save and sync your favorite looks.',
}: CustomerAuthModalProps) {
  return (
    <Dialog open={isOpen} onOpenChange={open => !open && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto rounded-3xl border bg-card p-6 shadow-2xl sm:max-w-[480px]">
        <DialogHeader className="space-y-2 text-center sm:text-left">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-tr from-amber-500 via-amber-400 to-yellow-300 shadow-md sm:mx-0">
            <Sparkles className="h-6 w-6 text-slate-950" />
          </div>
          <DialogTitle className="text-xl font-black tracking-tight">{title}</DialogTitle>
          <DialogDescription className="text-xs leading-relaxed">{description}</DialogDescription>
        </DialogHeader>
        <div className="mt-3">
          <CustomerAuthPanel
            compact
            onAuthenticated={phone => {
              onSuccess(phone.replace(/\D/g, '').slice(-10));
              onClose();
            }}
          />
        </div>
      </DialogContent>
    </Dialog>
  );
}

export default CustomerAuthModal;
