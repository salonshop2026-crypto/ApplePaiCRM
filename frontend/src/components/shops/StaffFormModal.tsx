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
import { Badge } from '@/components/ui/badge';
import {
  UserPlus,
  UserCheck,
  Camera,
  Upload,
  Loader2,
  ShieldCheck,
  Sparkles,
  Clock,
  Eye,
  EyeOff,
  KeyRound
} from 'lucide-react';
import { toast } from 'sonner';
import { DocumentUploadField } from './DocumentUploadField';
import { uploadImageToCloudinary } from '@/services/cloudinaryUploadService';
import { normalizeIndianPhone } from '@/utils/phoneLogin';
import { saveCrmLoginAccount } from '@/services/adminCrmAccountService';
import { ImageUploadHint } from '@/components/ImageUploadHint';
import { formatIndianPhoneInput, validateIndianPhone, validateName, validateEmail } from '@/utils/validation';
import {
  ShopRecord,
  ShopStaff,
  DocumentMetadata,
  shopService
} from '@/services/shopService';

interface StaffFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  shop: ShopRecord;
  mode: 'add' | 'edit';
  staffMember?: ShopStaff;
  onSuccess: (result: { staff: ShopStaff; temporaryPassword?: string }) => void;
}

const COMMON_SPECIALTIES = [
  'Haircut',
  'Styling',
  'Coloring',
  'Beard Grooming',
  'Skin Care',
  'Facials',
  'Head Massage',
  'Spa Therapy',
  'Nail Art',
  'Pedicure',
  'Manicure',
  'Bridal Makeup',
];

const ROLES = [
  'Senior Stylist',
  'Master Barber & Stylist',
  'Hair Colorist',
  'Skin & Spa Specialist',
  'Esthetician',
  'Nail Artist',
  'Makeup Artist',
  'Junior Stylist',
  'Salon Assistant',
];

export const StaffFormModal: React.FC<StaffFormModalProps> = ({
  isOpen,
  onClose,
  shop,
  mode,
  staffMember,
  onSuccess,
}) => {
  const [name, setName] = useState('');
  const [role, setRole] = useState(ROLES[0]);
  const [phone, setPhone] = useState('');
  const [userName, setUserName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [photo, setPhoto] = useState<string | undefined>(undefined);
  const [specialties, setSpecialties] = useState<string[]>(['Haircut', 'Styling']);
  const [workStart, setWorkStart] = useState('09:00');
  const [workEnd, setWorkEnd] = useState('18:00');
  const [aadhaarDoc, setAadhaarDoc] = useState<DocumentMetadata | undefined>(undefined);
  const [panDoc, setPanDoc] = useState<DocumentMetadata | undefined>(undefined);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      if (mode === 'edit' && staffMember) {
        setName(staffMember.name);
        setRole(staffMember.role || ROLES[0]);
        const existingPhone = formatIndianPhoneInput(staffMember.phone || staffMember.userName || '');
        setPhone(existingPhone);
        setUserName(existingPhone);
        setEmail(staffMember.email || '');
        setPassword('');
        setConfirmPassword('');
        setPhoto(staffMember.photo);
        setSpecialties(staffMember.specialties?.length ? staffMember.specialties : ['Haircut', 'Styling']);
        setWorkStart(staffMember.workingHours?.start || '09:00');
        setWorkEnd(staffMember.workingHours?.end || '18:00');
        setAadhaarDoc(staffMember.aadhaarDoc);
        setPanDoc(staffMember.panDoc);
      } else {
        setName('');
        setRole(ROLES[0]);
        setPhone('');
        setUserName('');
        setEmail('');
        setPassword('');
        setConfirmPassword('');
        setPhoto(undefined);
        setSpecialties(['Haircut', 'Styling']);
        setWorkStart('09:00');
        setWorkEnd('18:00');
        setAadhaarDoc(undefined);
        setPanDoc(undefined);
      }
      setShowPassword(false);
      setPhotoError(null);
    }
  }, [isOpen, mode, staffMember]);

  const handleToggleSpecialty = (spec: string) => {
    setSpecialties(prev =>
      prev.includes(spec) ? prev.filter(s => s !== spec) : [...prev, spec]
    );
  };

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
    try { setPhoto(await uploadImageToCloudinary(file, 'saloniq/admin/staff', 'staff')); }
    catch (error) { setPhotoError(error instanceof Error ? error.message : 'Photo upload failed.'); }
    finally { setIsUploadingPhoto(false); }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isUploadingPhoto) { toast.error('Wait for the photo upload to finish.'); return; }

    const nameVal = validateName(name, 'Staff name');
    if (!nameVal.isValid) {
      toast.error(nameVal.error);
      return;
    }
    const normalizedAuthPhone = normalizeIndianPhone(phone);
    if (!normalizedAuthPhone) {
      toast.error('Valid 10-digit mobile number is required');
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

    // Password validation for staff
    if (mode === 'add' && !password) {
      toast.error('Admin must set a password for the staff account');
      return;
    }
    if (password && password.length < 8) {
      toast.error('Password must be at least 8 characters long');
      return;
    }
    if (password && password !== confirmPassword) {
      toast.error('Passwords do not match');
      return;
    }

    setIsSubmitting(true);
    try {
      if (mode === 'edit' && staffMember) {
        await saveCrmLoginAccount({
          role: 'STAFF', email: email.trim().toLowerCase(), password: password || undefined,
          userName: mobileUsername, fullName: name.trim(), phone: mobileUsername,
          shopId: Number(shop.id), staffId: staffMember.id,
        });
        const updated = await shopService.updateShopStaff(shop.id, staffMember.id, {
          name: name.trim(),
          role,
          phone: mobileUsername,
          userName: mobileUsername,
          email: email.trim().toLowerCase(),
          photo,
          specialties,
          workingHours: { start: workStart, end: workEnd },
          aadhaarDoc,
          panDoc,
        });

        toast.success(`Staff member ${name} updated successfully`);
        onSuccess({ staff: updated, temporaryPassword: password || undefined });
        onClose();
      } else {
        const result = await shopService.addShopStaff(shop.id, {
          name: name.trim(),
          role,
          phone: mobileUsername,
          userName: mobileUsername,
          email: email.trim().toLowerCase(),
          photo,
          specialties,
          workingHours: { start: workStart, end: workEnd },
          aadhaarDoc,
          panDoc,
          password: password,
        });

        toast.success(`Staff member ${result.staff.name} created successfully for ${shop.name}`);
        onSuccess({
          staff: result.staff,
          temporaryPassword: result.temporaryPassword || password,
        });
        onClose();
      }
    } catch (err: unknown) {
      console.error('Staff form submit error:', err);
      toast.error(err instanceof Error ? err.message : 'Failed to save staff member');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={open => !open && !isSubmitting && !isUploadingPhoto && onClose()}>
      <DialogContent className="sm:max-w-xl bg-background text-foreground border border-border shadow-2xl max-h-[90vh] overflow-y-auto p-6">
        <DialogHeader className="space-y-1.5 pb-3 border-b border-border">
          <div className="flex items-center space-x-2 text-amber-500 dark:text-amber-400">
            {mode === 'edit' ? (
              <UserCheck className="h-5 w-5 text-amber-500 dark:text-amber-400" />
            ) : (
              <UserPlus className="h-5 w-5 text-amber-500 dark:text-amber-400" />
            )}
            <DialogTitle className="text-lg font-bold text-foreground">
              {mode === 'edit' ? `Edit Staff Member - ${staffMember?.name || ''}` : `Add Staff Member to ${shop.name}`}
            </DialogTitle>
          </div>
          <DialogDescription className="text-xs text-muted-foreground">
            {mode === 'edit'
              ? 'Update staff member profile, role, specialties, and documents.'
              : 'Add a new staff member to this shop. Set their profile details and login password.'}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4 my-2">
          {/* Profile Photo Uploader */}
          <div className="flex items-center space-x-4 p-3 rounded-xl bg-muted/40 border border-border">
            <div className="relative group shrink-0">
              <div className="h-16 w-16 rounded-full overflow-hidden border-2 border-amber-500/40 bg-muted flex items-center justify-center">
                {photo ? (
                  <img src={photo} alt="Staff Preview" className="h-full w-full object-cover" />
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
                {photo && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setPhoto(undefined)}
                    className="h-7 text-xs text-destructive hover:bg-destructive/10"
                  >
                    Remove
                  </Button>
                )}
              </div>
              <p className="text-[10px] text-muted-foreground mt-1">
                JPG, PNG, or WEBP up to 5MB. Visible on booking schedules and appointment cards.
              </p>
              <ImageUploadHint kind="profile" />
              {photoError && <p className="text-[10px] text-destructive mt-0.5">{photoError}</p>}
            </div>
          </div>

          {/* Basic Info */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-foreground">
                Full Name <span className="text-amber-500">*</span>
              </Label>
              <Input
                placeholder="e.g. Sneha Roy"
                value={name}
                onChange={e => setName(e.target.value)}
                className="h-9 text-xs bg-background border-input text-foreground"
                required
              />
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-foreground">
                Role / Designation <span className="text-amber-500">*</span>
              </Label>
              <select
                value={role}
                onChange={e => setRole(e.target.value)}
                className="h-9 w-full rounded-md border border-input bg-background px-3 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-amber-500"
              >
                {ROLES.map(r => (
                  <option key={r} value={r} className="bg-background text-foreground">
                    {r}
                  </option>
                ))}
              </select>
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
                className="h-9 text-xs bg-background border-input text-foreground"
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
              <p className="text-[10px] text-muted-foreground">Automatically matches the mobile number. Staff sign in with this 10-digit number.</p>
            </div>

            <div className="space-y-1 sm:col-span-2">
              <Label className="text-xs font-semibold text-foreground">
                Email Address <span className="text-amber-500">*</span>
              </Label>
              <Input
                type="email"
                placeholder="sneha.roy@saloniq.com"
                value={email}
                onChange={e => setEmail(e.target.value)}
                className="h-9 text-xs bg-background border-input text-foreground"
                required
              />
            </div>
          </div>

          {/* Admin-Created & Editable Password Section (Shown on Add and Edit) */}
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
                  Password {mode === 'add' && <span className="text-amber-500">*</span>}
                </Label>
                <div className="relative">
                  <Input
                    type={showPassword ? 'text' : 'password'}
                    placeholder={mode === 'add' ? 'Enter password (min. 8 chars)' : 'Leave blank to keep password'}
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    className="h-8 text-xs bg-background border-input text-foreground pr-8 font-mono"
                    required={mode === 'add'}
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
                  Confirm Password {mode === 'add' && <span className="text-amber-500">*</span>}
                </Label>
                <div className="relative">
                  <Input
                    type={showPassword ? 'text' : 'password'}
                    placeholder={mode === 'edit' ? 'Confirm only when changing password' : 'Confirm password'}
                    value={confirmPassword}
                    onChange={e => setConfirmPassword(e.target.value)}
                    className="h-8 text-xs bg-background border-input text-foreground pr-8 font-mono"
                    required={mode === 'add' || Boolean(password)}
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

          {/* Working Hours */}
          <div className="p-3 rounded-xl bg-muted/40 border border-border space-y-2">
            <Label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-amber-500" />
              Standard Working Hours
            </Label>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <span className="text-[10px] text-muted-foreground">Shift Start</span>
                <Input
                  type="time"
                  value={workStart}
                  onChange={e => setWorkStart(e.target.value)}
                  className="h-8 text-xs bg-background border-input text-foreground"
                />
              </div>
              <div className="space-y-1">
                <span className="text-[10px] text-muted-foreground">Shift End</span>
                <Input
                  type="time"
                  value={workEnd}
                  onChange={e => setWorkEnd(e.target.value)}
                  className="h-8 text-xs bg-background border-input text-foreground"
                />
              </div>
            </div>
          </div>

          {/* Specialties Selector */}
          <div className="space-y-2">
            <Label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-amber-500" />
              Specialties & Services Handled
            </Label>
            <div className="flex flex-wrap gap-1.5">
              {COMMON_SPECIALTIES.map(spec => {
                const selected = specialties.includes(spec);
                return (
                  <Badge
                    key={spec}
                    variant={selected ? 'default' : 'outline'}
                    onClick={() => handleToggleSpecialty(spec)}
                    className={`cursor-pointer text-xs transition-all ${
                      selected
                        ? 'bg-amber-500 text-slate-950 hover:bg-amber-600 font-bold border-amber-400 shadow-sm'
                        : 'border-border text-muted-foreground hover:border-amber-500/50 hover:text-foreground bg-background'
                    }`}
                  >
                    {spec}
                  </Badge>
                );
              })}
            </div>
          </div>

          {/* Identity Documents */}
          <div className="pt-2 border-t border-border space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold text-amber-600 dark:text-amber-400 uppercase tracking-wider">
                Staff Verification Documents
              </h4>
              <span className="text-[10px] text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                <ShieldCheck className="h-3 w-3" />
                Private Encrypted
              </span>
            </div>

            <DocumentUploadField
              label="Aadhaar Card Document"
              docType="aadhaar"
              value={aadhaarDoc}
              onChange={setAadhaarDoc}
              disabled={isSubmitting}
            />

            <DocumentUploadField
              label="PAN Card Document"
              docType="pan"
              value={panDoc}
              onChange={setPanDoc}
              disabled={isSubmitting}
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
              ) : mode === 'edit' ? (
                'Save Changes'
              ) : (
                'Add Staff Member'
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
