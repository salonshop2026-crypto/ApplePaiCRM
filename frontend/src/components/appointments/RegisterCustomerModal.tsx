import React, { useState, useEffect } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import {
  UserPlus,
  Loader2,
  Building2,
  ShieldAlert,
  Sparkles,
  Phone,
  Mail,
  User,
  FileText,
  AlertCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import { Appointment, useAppointments } from '@/contexts/AppointmentsContext';
import { useCustomers, Customer } from '@/contexts/CustomersContext';
import { useAuth } from '@/contexts/AuthContext-Loginpage';
import {
  getActiveShopIdSync,
  isManagerShopLocked,
  isStaffUser,
} from '@/services/salonDataService';
import {
  normalizeEmail,
  extractAppointmentCustomerDetails,
} from '@/utils/customerMatching';

interface RegisterCustomerModalProps {
  isOpen?: boolean;
  open?: boolean;
  onClose?: () => void;
  onOpenChange?: (open: boolean) => void;
  appointment: Appointment | null;
  onCustomerRegistered?: (customer: Customer) => void;
}

export function RegisterCustomerModal({
  isOpen,
  open,
  onClose,
  onOpenChange,
  appointment,
  onCustomerRegistered,
}: RegisterCustomerModalProps) {
  const isModalOpen = open !== undefined ? open : Boolean(isOpen);
  const handleClose = () => {
    if (onClose) onClose();
    if (onOpenChange) onOpenChange(false);
  };

  const { user } = useAuth();
  const { addCustomer, checkDuplicateCustomer } = useCustomers();
  const { updateAppointment } = useAppointments();

  const isStaff = isStaffUser() || user?.role === 'STAFF';
  const isManagerLocked = isManagerShopLocked() || user?.role === 'MANAGER';
  const activeShopId = getActiveShopIdSync();

  // Authoritative shop determination: Managers strictly locked to activeShopId;
  // Admins default to appointment's shop (if valid) or activeShopId.
  const authoritativeShopId = isManagerLocked
    ? activeShopId
    : Number(appointment?.shopId || appointment?.shop_id || activeShopId);

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [gender, setGender] = useState<'male' | 'female'>('female');
  const [notes, setNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);

  // Pre-fill form values whenever modal opens or appointment changes
  useEffect(() => {
    if (isModalOpen && appointment) {
      const extracted = extractAppointmentCustomerDetails(appointment);
      setFullName(extracted.name !== 'Walk-in Customer' ? extracted.name : '');
      setPhone(extracted.phone || '');
      setEmail(extracted.email || '');
      setGender(extracted.gender || 'female');
      setNotes(
        extracted.notes && !extracted.notes.toLowerCase().startsWith('public booking')
          ? extracted.notes
          : ''
      );
      setValidationError(null);
    }
  }, [isOpen, appointment]);

  if (!isOpen || !appointment) return null;

  // Strict role enforcement: Staff members are forbidden from registering customers
  if (isStaff) {
    return (
      <Dialog open={isOpen} onOpenChange={onClose}>
        <DialogContent className="w-[calc(100vw-2rem)] sm:max-w-md max-h-[85vh] overflow-y-auto border-2 border-rose-300 dark:border-rose-800 bg-card p-4 sm:p-6 rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-rose-600 flex items-center gap-2">
              <ShieldAlert className="h-5 w-5" /> Access Denied
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground mt-2">
              Staff accounts are not authorized to create or manage customer directory records. Please request an Admin or Branch Manager to register this client.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={onClose} className="w-full sm:w-auto h-9 min-h-[40px] text-xs font-semibold">
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    setValidationError(null);

    // 1. Validation
    const trimmedName = fullName.trim();
    if (!trimmedName || trimmedName.length < 2) {
      setValidationError('Please enter a valid customer full name (at least 2 characters).');
      return;
    }

    const normPhone = phone.replace(/\D/g, '');
    if (!/^[6-9]\d{9}$/.test(normPhone)) {
      setValidationError('Enter a 10-digit Indian mobile number starting with 6, 7, 8, or 9. Do not include +91.');
      return;
    }

    let normEmail: string | null = null;
    if (email.trim()) {
      normEmail = normalizeEmail(email);
      if (!normEmail) {
        setValidationError('Please enter a valid email address (e.g., name@gmail.com) or leave blank.');
        return;
      }
    }

    setIsSubmitting(true);

    try {
      // 2. Immediate pre-insert duplicate check (across in-memory context and live Supabase)
      const existingMatch = await checkDuplicateCustomer(normPhone, normEmail, authoritativeShopId);

      if (existingMatch) {
        toast.info(
          `Customer already exists as "${existingMatch.name}". Linking appointment to existing record...`
        );

        // Link appointment to the existing customer
        await updateAppointment(appointment.id, {
          customerId: existingMatch.id,
          customerName: existingMatch.name,
          phone: existingMatch.phone,
        });

        if (onCustomerRegistered) {
          onCustomerRegistered(existingMatch);
        }

        onClose();
        return;
      }

      // 3. Create customer via CustomersContext
      const formattedPhoneForDb = `+91 ${normPhone.slice(0, 5)} ${normPhone.slice(5)}`;
      const savedCustomer = await addCustomer({
        name: trimmedName,
        phone: formattedPhoneForDb,
        email: normEmail || '',
        gender: gender,
        preferredServices: appointment.serviceIds || [],
        notes: notes.trim() || `First registered from appointment (${appointment.date} at ${appointment.time})`,
        photo: '',
        shopId: String(authoritativeShopId),
        totalSpent: Number(appointment.total) || 0,
        visitCount: 1,
      });

      // 4. Update appointment with new customer ID so '+ NEW CUSTOMER' badge disappears immediately
      await updateAppointment(appointment.id, {
        customerId: savedCustomer.id,
        customerName: savedCustomer.name,
        phone: savedCustomer.phone,
      });

      toast.success(
        `✓ Customer "${savedCustomer.name}" successfully registered and linked to appointment!`
      );

      if (onCustomerRegistered) {
        onCustomerRegistered(savedCustomer);
      }

      handleClose();
    } catch (err) {
      console.error('Customer registration error:', err);
      const msg = err instanceof Error ? err.message : 'Failed to register customer. Please verify details and try again.';
      setValidationError(msg);
      toast.error(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={isModalOpen} onOpenChange={(nextOpen) => !isSubmitting && !nextOpen && handleClose()}>
      <DialogContent className="w-[calc(100vw-2rem)] sm:max-w-lg max-h-[90vh] overflow-y-auto border-2 border-slate-300 dark:border-slate-700 bg-card p-4 sm:p-6 shadow-2xl rounded-2xl">
        <DialogHeader className="pb-2 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center justify-between gap-2">
            <DialogTitle className="text-lg font-extrabold text-foreground flex items-center gap-2">
              <div className="h-8 w-8 rounded-lg bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-600 dark:text-amber-400">
                <UserPlus className="h-4 w-4" />
              </div>
              <span>Add to Customer Database</span>
            </DialogTitle>
            <Badge
              variant="outline"
              className="text-[10px] font-bold bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-300 dark:border-amber-700 uppercase tracking-wide gap-1"
            >
              <Sparkles className="h-2.5 w-2.5" />
              Pre-filled from Appointment
            </Badge>
          </div>
          <DialogDescription className="text-xs text-muted-foreground mt-1">
            Register this client in the central salon database. Once saved, their record is linked and the appointment badge updates immediately.
          </DialogDescription>
        </DialogHeader>

        {/* Validation Alert */}
        {validationError && (
          <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800 text-rose-800 dark:text-rose-200 text-xs flex items-start gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-600 mt-0.5" />
            <span>{validationError}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4 pt-2">
          {/* Shop Assignment (Authoritative & Locked for Manager) */}
          <div className="p-2.5 rounded-lg bg-muted/50 border border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
            <div className="flex items-center gap-2">
              <Building2 className="h-4 w-4 text-amber-500" />
              <span className="font-semibold text-foreground">Branch Assignment:</span>
              <span className="font-bold text-amber-600 dark:text-amber-400">
                Shop #{authoritativeShopId}
              </span>
            </div>
            <span className="text-[10px] text-muted-foreground font-mono">
              {isManagerLocked ? '🔒 Locked to your assigned shop' : 'Central Admin Authorized'}
            </span>
          </div>

          {/* Full Name */}
          <div className="space-y-1.5">
            <Label htmlFor="cust-name" className="text-xs font-bold flex items-center gap-1.5">
              <User className="h-3.5 w-3.5 text-muted-foreground" />
              <span>Full Name</span>
              <span className="text-rose-500">*</span>
            </Label>
            <Input
              id="cust-name"
              placeholder="e.g. Priya Sharma"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              disabled={isSubmitting}
              className="h-9 text-xs border-slate-300 dark:border-slate-700 bg-background font-medium focus-visible:ring-amber-500"
              required
            />
          </div>

          {/* Phone & Gender in 2 columns */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* Phone */}
            <div className="space-y-1.5">
              <Label htmlFor="cust-phone" className="text-xs font-bold flex items-center gap-1.5">
                <Phone className="h-3.5 w-3.5 text-muted-foreground" />
                <span>Phone Number</span>
                <span className="text-rose-500">*</span>
              </Label>
              <Input
                id="cust-phone"
                type="tel"
                inputMode="numeric"
                maxLength={10}
                placeholder="e.g. 9876543210"
                value={phone}
                onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                disabled={isSubmitting}
                className="h-9 text-xs font-mono border-slate-300 dark:border-slate-700 bg-background focus-visible:ring-amber-500"
                required
              />
              <span className="text-[10px] text-muted-foreground block">
                Enter 10 digits only — do not include +91
              </span>
            </div>

            {/* Gender */}
            <div className="space-y-1.5">
              <Label htmlFor="cust-gender" className="text-xs font-bold">
                Gender
              </Label>
              <Select
                value={gender}
                onValueChange={(val: 'male' | 'female') => setGender(val)}
                disabled={isSubmitting}
              >
                <SelectTrigger id="cust-gender" className="h-9 text-xs border-slate-300 dark:border-slate-700 bg-background">
                  <SelectValue placeholder="Select gender" />
                </SelectTrigger>
                <SelectContent className="border-2 border-slate-300 dark:border-slate-700">
                  <SelectItem value="female" className="text-xs">Female</SelectItem>
                  <SelectItem value="male" className="text-xs">Male</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Email */}
          <div className="space-y-1.5">
            <Label htmlFor="cust-email" className="text-xs font-bold flex items-center gap-1.5">
              <Mail className="h-3.5 w-3.5 text-muted-foreground" />
              <span>Email Address</span>
              <span className="text-muted-foreground font-normal text-[11px]">(Optional)</span>
            </Label>
            <Input
              id="cust-email"
              type="email"
              placeholder="e.g. client@gmail.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={isSubmitting}
              className="h-9 text-xs border-slate-300 dark:border-slate-700 bg-background focus-visible:ring-amber-500"
            />
          </div>

          {/* Salon Notes */}
          <div className="space-y-1.5">
            <Label htmlFor="cust-notes" className="text-xs font-bold flex items-center gap-1.5">
              <FileText className="h-3.5 w-3.5 text-muted-foreground" />
              <span>Salon Notes</span>
              <span className="text-muted-foreground font-normal text-[11px]">(Optional)</span>
            </Label>
            <Textarea
              id="cust-notes"
              placeholder="e.g. Prefers ammonia-free hair color, VIP client, allergy details..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              disabled={isSubmitting}
              rows={2}
              className="text-xs border-slate-300 dark:border-slate-700 bg-background focus-visible:ring-amber-500 resize-none"
            />
          </div>

          <DialogFooter className="pt-2 border-t border-slate-200 dark:border-slate-800 flex flex-col-reverse sm:flex-row gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleClose}
              disabled={isSubmitting}
              className="text-xs font-bold border-slate-300 dark:border-slate-700 h-9 min-h-[40px] w-full sm:w-auto"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={isSubmitting || !fullName.trim() || !phone.trim()}
              className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-extrabold text-xs px-5 shadow-sm h-9 min-h-[40px] w-full sm:w-auto"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />
                  Saving Customer...
                </>
              ) : (
                <>
                  <UserPlus className="h-3.5 w-3.5 mr-1.5" />
                  Save Customer
                </>
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
