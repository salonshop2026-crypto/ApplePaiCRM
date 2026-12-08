import React, { useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  KeyRound,
  Copy,
  Check,
  ShieldCheck,
  AlertTriangle,
  Eye,
  EyeOff,
  User,
  Store,
  Mail,
  UserCheck
} from 'lucide-react';
import { toast } from 'sonner';

export interface CredentialsAccountData {
  fullName: string;
  userName: string;
  email: string;
  role: string;
  shopName: string;
  temporaryPassword?: string;
  actionType?: 'created' | 'reset';
}

interface CredentialsGeneratedDialogProps {
  isOpen: boolean;
  onClose: () => void;
  data: CredentialsAccountData | null;
}

export const CredentialsGeneratedDialog: React.FC<CredentialsGeneratedDialogProps> = ({
  isOpen,
  onClose,
  data,
}) => {
  const [copied, setCopied] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  if (!data) return null;

  const isReset = data.actionType === 'reset';

  const handleCopy = () => {
    const textToCopy = `ApplePai CRM Credentials:
Name: ${data.fullName}
Shop: ${data.shopName}
Role: ${data.role}
Username: ${data.userName}
Email: ${data.email}
Password: ${data.temporaryPassword || 'N/A'}`;

    navigator.clipboard.writeText(textToCopy);
    setCopied(true);
    toast.success('Credentials copied to clipboard');
    setTimeout(() => setCopied(false), 2500);
  };

  return (
    <Dialog open={isOpen} onOpenChange={open => !open && onClose()}>
      <DialogContent className="sm:max-w-md bg-background text-foreground border border-border shadow-xl p-6">
        <DialogHeader className="space-y-2">
          <div className="flex items-center space-x-2 text-primary">
            <div className="h-10 w-10 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center shrink-0">
              <KeyRound className="h-5 w-5 text-amber-600 dark:text-amber-400" />
            </div>
            <div>
              <DialogTitle className="text-lg font-bold text-foreground">
                {isReset ? 'Password Reset Successfully' : 'Login Account Created'}
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground">
                {isReset
                  ? 'The admin-provided password has been updated for this user.'
                  : 'Account credentials configured by the admin have been saved successfully.'}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="space-y-4 my-2">
          {/* Important Security Warning */}
          <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 p-3.5 flex items-start space-x-2.5">
            <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div className="text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
              <span className="font-bold text-amber-700 dark:text-amber-300">Security Notice: </span>
              This password will <strong className="underline">only be displayed once</strong>. Copy or share it securely with the user.
            </div>
          </div>

          {/* Account Details Card */}
          <div className="rounded-xl border border-border bg-card p-4 space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-border">
              <div className="flex items-center space-x-2">
                <User className="h-4 w-4 text-primary" />
                <span className="text-sm font-bold text-foreground">{data.fullName}</span>
              </div>
              <Badge className="bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-800 text-[11px] font-semibold">
                {data.role === 'MANAGER' || data.role === 'Shop Manager' ? 'Shop Manager' : (data.role === 'STAFF' ? 'Staff' : data.role)}
              </Badge>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="text-muted-foreground flex items-center gap-1.5">
                <Store className="h-3.5 w-3.5" />
                <span className="truncate text-foreground font-medium">{data.shopName}</span>
              </div>
              <div className="text-muted-foreground flex items-center gap-1.5">
                <Mail className="h-3.5 w-3.5" />
                <span className="truncate text-foreground font-medium">{data.email}</span>
              </div>
              <div className="col-span-2 text-muted-foreground flex items-center gap-1.5 pt-1">
                <UserCheck className="h-3.5 w-3.5" />
                <span>Username: <strong className="text-foreground font-mono">{data.userName}</strong></span>
              </div>
            </div>

            {/* Generated Password Box */}
            <div className="mt-3 pt-3 border-t border-border space-y-1.5">
              <label className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Password
              </label>
              <div className="flex items-center justify-between bg-muted/40 border border-input rounded-lg px-3 py-2">
                <span className="font-mono text-sm tracking-wider font-semibold text-primary select-all">
                  {showPassword ? data.temporaryPassword : '••••••••••••'}
                </span>
                <div className="flex items-center space-x-1.5">
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="text-muted-foreground hover:text-foreground p-1"
                    title={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={handleCopy}
                    className="h-7 px-2 text-xs text-primary hover:bg-muted"
                  >
                    {copied ? <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 mr-1" /> : <Copy className="h-3.5 w-3.5 mr-1" />}
                    {copied ? 'Copied' : 'Copy'}
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </div>

        <DialogFooter className="flex sm:justify-between items-center gap-2 pt-2">
          <div className="flex items-center text-[11px] text-emerald-600 dark:text-emerald-400 gap-1.5">
            <ShieldCheck className="h-4 w-4" />
            <span>Encrypted with standard authentication flow</span>
          </div>
          <Button
            type="button"
            onClick={onClose}
            className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold px-5"
          >
            Done
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
