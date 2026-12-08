import React, { useState, useEffect, useRef } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  UserCheck,
  UserPlus,
  RefreshCw,
  Camera,
  X,
  AlertTriangle,
  Loader2,
  ShieldAlert,
  ShieldCheck,
  Upload,
  Eye,
  EyeOff,
  KeyRound
} from 'lucide-react';
import { toast } from 'sonner';
import { DocumentUploadField } from './DocumentUploadField';
import { uploadImageToCloudinary } from '@/services/cloudinaryUploadService';
import { ImageUploadHint } from '@/components/ImageUploadHint';
import { formatIndianPhoneInput, validateIndianPhone, validateName, validateEmail } from '@/utils/validation';
import {
  ShopRecord,
  ShopManager,
  DocumentMetadata,
  shopService
} from '@/services/shopService';
import { saveCrmLoginAccount } from '@/services/adminCrmAccountService';

interface ManagerFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  shop: ShopRecord;
  mode: 'assign' | 'replace' | 'edit';
  currentManager?: ShopManager;
  onSuccess: (result: { manager: ShopManager; temporaryPassword?: string; isReplace?: boolean }) => void;
}

export const ManagerFormModal: React.FC<ManagerFormModalProps> = ({
  isOpen,
  onClose,
  shop,
  mode,
  currentManager,
  onSuccess,
}) => {
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [userName, setUserName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [photoUrl, setPhotoUrl] = useState<string | undefined>(undefined);
  const [aadhaarDoc, setAadhaarDoc] = useState<DocumentMetadata | undefined>(undefined);
  const [panDoc, setPanDoc] = useState<DocumentMetadata | undefined>(undefined);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      if (mode === 'edit' && currentManager) {
        setFullName(currentManager.fullName);
        const existingPhone = formatIndianPhoneInput(currentManager.phone || currentManager.userName);
        setPhone(existingPhone);
        setUserName(existingPhone);
        setEmail(currentManager.email);
        setPassword('');
        setConfirmPassword('');
        setPhotoUrl(currentManager.photoUrl);
        setAadhaarDoc(currentManager.aadhaarDoc);
        setPanDoc(currentManager.panDoc);
      } else {
        // Reset for assign or replace
        setFullName('');
        setPhone('');
        setUserName('');
        setEmail('');
        setPassword('');
        setConfirmPassword('');
        setPhotoUrl(undefined);
        setAadhaarDoc(undefined);
        setPanDoc(undefined);
      }
      setShowPassword(false);
      setPhotoError(null);
    }
  }, [isOpen, mode, currentManager]);

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (isUploadingPhoto) return;
    setPhotoError(null);
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setPhotoError('Only image files (JPG, PNG, WEBP) are allowed.');
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setPhotoError('Image must be under 5MB.');
      return;
    }

    setIsUploadingPhoto(true);
    try { setPhotoUrl(await uploadImageToCloudinary(file, 'saloniq/admin/managers', 'manager')); }
    catch (error) { setPhotoError(error instanceof Error ? error.message : 'Photo upload failed.'); }
    finally { setIsUploadingPhoto(false); }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isUploadingPhoto) { toast.error('Wait for the photo upload to finish.'); return; }

    const nameVal = validateName(fullName, 'Full name');
    if (!nameVal.isValid) {
      toast.error(nameVal.error);
      return;
    }
    const phoneVal = validateIndianPhone(phone);
    if (!phoneVal.isValid) {
      toast.error(phoneVal.error);
      return;
    }
    const mobileUsername = phoneVal.clean || '';
    if (userName !== mobileUsername) {
      toast.error('Login username must match the mobile number.');
      return;
    }
    const emailVal = validateEmail(email, true);
    if (!emailVal.isValid) {
      toast.error(emailVal.error);
      return;
    }

    // Password validation for manager
    if (mode !== 'edit' && !password) {
      toast.error('Admin must set a password for the manager');
      return;
    }
    if (password && password.length < 6) {
      toast.error('Password must be at least 6 characters long');
      return;
    }
    if (password && password !== confirmPassword) {
      toast.error('Passwords do not match');
      return;
    }

    setIsSubmitting(true);
    try {
      if (mode === 'edit' && currentManager) {
        // Update manager profile
        const updatedManager: ShopManager = {
          ...currentManager,
          fullName: fullName.trim(),
          phone: mobileUsername,
          userName: mobileUsername,
          email: email.trim().toLowerCase(),
          password: password,
          photoUrl,
          aadhaarDoc,
          panDoc,
        };

        const account = await saveCrmLoginAccount({
          role: 'MANAGER', email: updatedManager.email, password: password || undefined,
          userName: updatedManager.userName, fullName: updatedManager.fullName,
          phone: updatedManager.phone, shopId: Number(shop.id), userId: currentManager.id,
        });
        updatedManager.id = account.userId;
        await shopService.updateShop(shop.id, { manager: updatedManager, managerId: account.userId });

        toast.success(`Manager profile for ${fullName} updated successfully`);
        onSuccess({ manager: updatedManager, temporaryPassword: password || undefined });
        onClose();
      } else {
        // Assign or replace manager (with admin-created password)
        const result = await shopService.assignShopManager(shop.id, {
          fullName: fullName.trim(),
          phone: mobileUsername,
          userName: mobileUsername,
          email: email.trim().toLowerCase(),
          photoUrl,
          aadhaarDoc,
          panDoc,
          password: password,
        });

        toast.success(result.message);
        onSuccess({
          manager: result.manager,
          temporaryPassword: result.temporaryPassword || password,
          isReplace: mode === 'replace',
        });
        onClose();
      }
    } catch (err: unknown) {
      console.error('Manager submit error:', err);
      toast.error(err instanceof Error ? err.message : 'Failed to save manager details');
    } finally {
      setIsSubmitting(false);
    }
  };

  const titles = {
    assign: `Assign Manager to ${shop.name}`,
    replace: `Replace Manager for ${shop.name}`,
    edit: `Edit Manager Details - ${currentManager?.fullName || 'Manager'}`,
  };

  const descriptions = {
    assign: 'Every shop has exactly one active manager. Enter their details and set their login password.',
    replace: 'Replaces the current active manager. Historical bookings and past attribution are 100% preserved.',
    edit: 'Update manager profile, contact information, and verified documents.',
  };

  return (
    <Dialog open={isOpen} onOpenChange={open => !open && !isSubmitting && !isUploadingPhoto && onClose()}>
      <DialogContent className="sm:max-w-xl bg-background text-foreground border border-border shadow-2xl max-h-[90vh] overflow-y-auto p-6">
        <DialogHeader className="space-y-1.5 pb-3 border-b border-border">
          <div className="flex items-center space-x-2 text-amber-500 dark:text-amber-400">
            {mode === 'replace' ? (
              <RefreshCw className="h-5 w-5 text-amber-500 dark:text-amber-400" />
            ) : mode === 'edit' ? (
              <UserCheck className="h-5 w-5 text-amber-500 dark:text-amber-400" />
            ) : (
              <UserPlus className="h-5 w-5 text-amber-500 dark:text-amber-400" />
            )}
            <DialogTitle className="text-lg font-bold text-foreground">{titles[mode]}</DialogTitle>
          </div>
          <DialogDescription className="text-xs text-muted-foreground">
            {descriptions[mode]}
          </DialogDescription>
        </DialogHeader>

        {mode === 'replace' && currentManager && (
          <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 p-3 flex items-start space-x-2.5 my-2">
            <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div className="text-xs text-amber-800 dark:text-amber-200 leading-relaxed">
              Replacing active manager <strong className="text-foreground font-semibold">{currentManager.fullName}</strong>. They will be archived in the manager history. All historical appointment records in {shop.name} remain safe and intact.
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4 my-2">
          {/* Profile Photo Uploader */}
          <div className="flex items-center space-x-4 p-3 rounded-xl bg-muted/40 border border-border">
            <div className="relative group shrink-0">
              <div className="h-16 w-16 rounded-full overflow-hidden border-2 border-amber-500/40 bg-muted flex items-center justify-center">
                {photoUrl ? (
                  <img src={photoUrl} alt="Manager Preview" className="h-full w-full object-cover" />
                ) : (
                  <Camera className="h-6 w-6 text-muted-foreground" />
                )}
              </div>
              <input
                ref={photoInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handlePhotoUpload}
                className="hidden"
              />
              <button
                type="button"
                disabled={isUploadingPhoto}
                onClick={() => photoInputRef.current?.click()}
                className="absolute inset-0 bg-slate-950/70 rounded-full flex items-center justify-center text-[10px] text-white font-bold opacity-0 group-hover:opacity-100 transition-opacity"
              >
                Change
              </button>
            </div>
            <div className="flex-1">
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isUploadingPhoto}
                  onClick={() => photoInputRef.current?.click()}
                  className="h-7 text-xs border-amber-500/40 text-amber-700 dark:text-amber-300 hover:bg-amber-500/10"
                >
                  <Upload className="h-3 w-3 mr-1" />
                  {isUploadingPhoto ? 'Uploading...' : 'Upload Photo'}
                </Button>
                {photoUrl && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setPhotoUrl(undefined)}
                    className="h-7 text-xs text-destructive hover:bg-destructive/10"
                  >
                    Remove
                  </Button>
                )}
              </div>
              <p className="text-[10px] text-muted-foreground mt-1">
                JPG, PNG, or WEBP up to 5MB. Professional headshot recommended.
              </p>
              <ImageUploadHint kind="profile" />
              {photoError && <p className="text-[10px] text-destructive mt-0.5">{photoError}</p>}
            </div>
          </div>

          {/* Manager Basic Information */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-foreground">
                Full Name <span className="text-amber-500">*</span>
              </Label>
              <Input
                placeholder="e.g. Rahul Verma"
                value={fullName}
                onChange={e => setFullName(e.target.value)}
                className="h-9 text-xs bg-background border-input text-foreground"
                required
              />
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-foreground">
                Mobile Number <span className="text-amber-500">*</span>
              </Label>
              <Input
                placeholder="10-digit mobile number"
                type="tel"
                inputMode="numeric"
                maxLength={10}
                value={phone}
                onChange={e => { const value = formatIndianPhoneInput(e.target.value); setPhone(value); setUserName(value); }}
                className="h-9 text-xs bg-background border-input text-foreground font-mono"
                required
              />
              <span className="text-[10px] text-muted-foreground block mt-0.5">
                10 digits starting with 6, 7, 8, or 9
              </span>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-foreground">
                Login Username <span className="text-amber-500">*</span>
              </Label>
              <Input
                placeholder="Filled from mobile number"
                value={userName}
                readOnly
                className="h-9 text-xs bg-background border-input text-foreground font-mono"
                required
              />
              <p className="text-[10px] text-muted-foreground">Automatically matches the mobile number used for Manager Portal login.</p>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-foreground">
                Email Address <span className="text-amber-500">*</span>
              </Label>
              <Input
                type="email"
                placeholder="rahul.manager@saloniq.com"
                value={email}
                onChange={e => setEmail(e.target.value)}
                className="h-9 text-xs bg-background border-input text-foreground"
                required
              />
              <p className="text-[10px] text-muted-foreground">Official shop manager communications.</p>
            </div>
          </div>

          {/* Admin-Created & Editable Password Section (Shown on Assign, Replace, and Edit) */}
          <div className="p-3.5 rounded-xl bg-muted/30 border border-border space-y-3">
            <div className="flex items-center justify-between">
              <Label className="text-xs font-bold text-amber-600 dark:text-amber-400 flex items-center gap-1.5 uppercase tracking-wider">
                <KeyRound className="w-3.5 h-3.5 text-amber-500" />
                {mode === 'edit' ? 'Login Credentials & Password' : 'Admin-Created Password'}
              </Label>
              <span className="text-[10px] text-muted-foreground">{mode === 'edit' ? 'Editable by Admin' : 'Set by Admin'}</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-[11px] text-foreground font-medium">
                  Password <span className="text-amber-500">*</span>
                </Label>
                <div className="relative">
                  <Input
                    type={showPassword ? 'text' : 'password'}
                    placeholder={mode === 'edit' ? 'Leave blank to keep current password' : 'Enter password (min. 6 chars)'}
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    className="h-8 text-xs bg-background border-input text-foreground pr-8 font-mono"
                    required={mode !== 'edit'}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                    tabIndex={-1}
                    title={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>

              <div className="space-y-1">
                <Label className="text-[11px] text-foreground font-medium">
                  Confirm Password <span className="text-amber-500">*</span>
                </Label>
                <div className="relative">
                  <Input
                    type={showPassword ? 'text' : 'password'}
                    placeholder={mode === 'edit' ? 'Confirm only when changing password' : 'Confirm password'}
                    value={confirmPassword}
                    onChange={e => setConfirmPassword(e.target.value)}
                    className="h-8 text-xs bg-background border-input text-foreground pr-8 font-mono"
                    required={mode !== 'edit'}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                    tabIndex={-1}
                    title={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>
            </div>
            <p className="text-[10px] text-muted-foreground">
              {mode === 'edit' ? 'Leave both password fields blank to keep the current login password.' : 'The saved password will be shown once after the account is created.'}
            </p>
          </div>

          {/* Secure Identity Documents */}
          <div className="pt-2 border-t border-border space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold text-amber-600 dark:text-amber-400 uppercase tracking-wider">
                Identity Documents & Verification
              </h4>
              <span className="text-[10px] text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                <ShieldCheck className="h-3 w-3" />
                Private Document Storage
              </span>
            </div>

            <DocumentUploadField
              label="Aadhaar Card Document"
              docType="aadhaar"
              value={aadhaarDoc}
              onChange={setAadhaarDoc}
              disabled={isSubmitting || isUploadingPhoto}
            />

            <DocumentUploadField
              label="PAN Card Document"
              docType="pan"
              value={panDoc}
              onChange={setPanDoc}
              disabled={isSubmitting || isUploadingPhoto}
            />
          </div>

          <DialogFooter className="pt-3 border-t border-border flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onClose}
              disabled={isSubmitting || isUploadingPhoto}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={isSubmitting || isUploadingPhoto}
              className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold px-4"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />
                  Saving...
                </>
              ) : mode === 'replace' ? (
                'Confirm & Replace Manager'
              ) : mode === 'edit' ? (
                'Save Changes'
              ) : (
                'Assign & Create Account'
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
