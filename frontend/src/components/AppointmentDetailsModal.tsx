import React, { useState, useEffect, useMemo } from 'react';
import { format, isBefore, startOfToday, addDays } from 'date-fns';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Calendar } from '@/components/ui/calendar';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { 
  User, 
  Phone, 
  Mail, 
  Calendar as CalendarIcon, 
  Clock, 
  Scissors, 
  CreditCard, 
  FileText, 
  CheckCircle2, 
  XCircle, 
  Save, 
  History, 
  CalendarClock, 
  CalendarPlus, 
  Copy, 
  Check, 
  UserCheck, 
  Sparkles,
  DollarSign,
  Boxes,
  Package,
  Trash2,
  Layers,
  PhoneCall,
  ExternalLink,
  MessageSquare,
  X,
  Edit2,
  Plus,
  Search,
  AlertTriangle,
  RotateCcw,
  UserPlus
} from 'lucide-react';
import { Appointment, useAppointments, getAppointmentBookingMode } from '@/contexts/AppointmentsContext';
import { useCustomers, Customer } from '@/contexts/CustomersContext';
import { useStaff, Employee } from '@/contexts/StaffContext';
import { useServices, SalonService, SALON_CATEGORIES } from '@/contexts/ServicesContext';
import { useInventory } from '@/contexts/InventoryContext';
import { useTally } from '@/contexts/TallyContext';
import { useAuth } from '@/contexts/AuthContext-Loginpage';
import { HistoricalPaymentReview } from '@/components/HistoricalPaymentReview';
import { findMatchingCustomer, isAppointmentNewCustomer, extractAppointmentCustomerDetails } from '@/utils/customerMatching';
import { RegisterCustomerModal } from '@/components/appointments/RegisterCustomerModal';
import { MaterialSelectionModal } from '@/components/MaterialSelectionModal';
import { getAppointmentPaymentInfo, isStaffSlotBooked, checkStaffDurationConflict } from '@/utils/staffAvailability';
import { toast } from 'sonner';

// Official WhatsApp brand icon SVG
const WhatsAppIcon = ({ className = 'w-4 h-4' }: { className?: string }) => (
  <svg
    viewBox="0 0 24 24"
    width="24"
    height="24"
    stroke="currentColor"
    strokeWidth="0"
    fill="currentColor"
    className={className}
    aria-hidden="true"
  >
    <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z" />
  </svg>
);

// Phone normalization for calling (tel:)
function normalizePhoneForCalling(phone: string): string {
  const cleaned = phone.replace(/[\s().-]/g, '');
  if (!cleaned.startsWith('+') && cleaned.length === 10) {
    return `+91${cleaned}`;
  }
  return cleaned;
}

// Phone normalization for WhatsApp (wa.me)
function normalizePhoneForWhatsApp(phone: string): { isValid: boolean; normalized: string; error?: string } {
  if (!phone || phone === 'Not provided') {
    return { isValid: false, normalized: '', error: 'Customer phone number is not available.' };
  }

  const digits = phone.replace(/\D/g, '');
  if (digits.length < 7) {
    return { isValid: false, normalized: '', error: 'Customer phone number is too short or invalid.' };
  }

  // If originally had a '+' or starts with country code
  if (phone.trim().startsWith('+')) {
    return { isValid: true, normalized: digits };
  }

  if (digits.length === 10) {
    return { isValid: true, normalized: `91${digits}` };
  }

  return { isValid: true, normalized: digits };
}

// Safe number/price formatting helper (never crashes on undefined/null/NaN)
function safePrice(val: unknown): string {
  const num = Number(val);
  if (isNaN(num)) return '0';
  return num.toLocaleString('en-IN');
}

// Safe Date parser that never returns an Invalid Date
function safeParseDate(input: unknown): Date {
  if (!input) return new Date();
  if (input instanceof Date) {
    return isNaN(input.getTime()) ? new Date() : input;
  }
  if (typeof input === 'number') {
    const d = new Date(input);
    if (!isNaN(d.getTime())) return d;
  }
  if (typeof input === 'string') {
    const trimmed = input.trim();
    if (!trimmed) return new Date();
    // Handle pure "YYYY-MM-DD"
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      const d = new Date(`${trimmed}T00:00:00`);
      if (!isNaN(d.getTime())) return d;
    }
    // Handle any standard date or ISO string
    const parsed = new Date(trimmed);
    if (!isNaN(parsed.getTime())) return parsed;
  }
  return new Date();
}

// Safe date formatter that never throws RangeError: Invalid time value
function safeFormat(dateInput: unknown, formatPattern: string, fallback = ''): string {
  try {
    if (!dateInput) return fallback;
    const d = dateInput instanceof Date ? dateInput : safeParseDate(dateInput);
    if (isNaN(d.getTime())) return fallback || String(dateInput || '');
    return format(d, formatPattern);
  } catch {
    return fallback || String(dateInput || '');
  }
}

interface AppointmentDetailsModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  appointment: Appointment | null;
  onPayClick?: (appointment: Appointment) => void;
}

const DEFAULT_TIME_SLOTS = [
  '09:00 AM',
  '09:30 AM',
  '10:00 AM',
  '10:30 AM',
  '11:00 AM',
  '11:30 AM',
  '12:00 PM',
  '12:30 PM',
  '01:00 PM',
  '01:30 PM',
  '02:00 PM',
  '02:30 PM',
  '03:00 PM',
  '03:30 PM',
  '04:00 PM',
  '04:30 PM',
  '05:00 PM',
  '05:30 PM',
  '06:00 PM',
  '06:30 PM',
  '07:00 PM',
  '07:30 PM',
  '08:00 PM',
];

export function AppointmentDetailsModal({
  open,
  onOpenChange,
  appointment,
  onPayClick,
}: AppointmentDetailsModalProps) {
  const { appointments, updateAppointment, addAppointment } = useAppointments();
  const { customers } = useCustomers();
  const { employees } = useStaff();
  const { services } = useServices();
  const { tallyItems } = useTally();
  const { user } = useAuth();
  const isStaff = user?.role === 'STAFF' || (typeof window !== 'undefined' && window.location.pathname.startsWith('/staff'));

  // Registration modal state
  const [registerCustomerOpen, setRegisterCustomerOpen] = useState(false);

  // Keep live appointment reference in case context updates
  const activeAppointment = useMemo(() => {
    if (!appointment) return null;
    return appointments.find((a) => a && a.id === appointment.id) || appointment;
  }, [appointment, appointments]);

  // Notes state
  const [notes, setNotes] = useState('');
  const [isSavingNotes, setIsSavingNotes] = useState(false);
  const [copiedPhone, setCopiedPhone] = useState(false);

  // Reschedule state - properly initialized with activeAppointment or safe defaults
  const [rescheduleDate, setRescheduleDate] = useState<Date | undefined>(() => appointment?.date ? safeParseDate(appointment.date) : new Date());
  const [rescheduleTime, setRescheduleTime] = useState<string>(() => appointment?.time || '10:00 AM');
  const [rescheduleEmployeeId, setRescheduleEmployeeId] = useState<string>(() => appointment?.employeeId || '');
  const [isRescheduling, setIsRescheduling] = useState(false);

  // Book Next Appointment state - properly initialized
  const [nextDate, setNextDate] = useState<Date | undefined>(() => addDays(startOfToday(), 14));
  const [nextTime, setNextTime] = useState<string>('10:00 AM');
  const [nextEmployeeId, setNextEmployeeId] = useState<string>(() => appointment?.employeeId || '');
  const [nextServiceIds, setNextServiceIds] = useState<string[]>(() =>
    Array.isArray(appointment?.serviceIds) && appointment.serviceIds.length > 0
      ? [...appointment.serviceIds]
      : ['1']
  );
  const [isBookingNext, setIsBookingNext] = useState(false);
  const [serviceSearchQuery, setServiceSearchQuery] = useState('');

  // Active scheduling panel tab
  const [schedulingTab, setSchedulingTab] = useState<'reschedule' | 'book_next'>('reschedule');

  // Material usage state & handlers
  const [isMaterialModalOpen, setIsMaterialModalOpen] = useState(false);

  // WhatsApp Message Modal state
  const [isWhatsAppModalOpen, setIsWhatsAppModalOpen] = useState(false);
  const [whatsAppMessage, setWhatsAppMessage] = useState('');
  const [selectedWhatsAppTemplate, setSelectedWhatsAppTemplate] = useState<'confirmation' | 'reminder' | 'thankyou' | 'cancellation'>('confirmation');

  // Editable Services state
  const [isEditingServices, setIsEditingServices] = useState(false);
  const [editableServiceIds, setEditableServiceIds] = useState<string[]>([]);
  const [serviceCatalogSearch, setServiceCatalogSearch] = useState('');
  const [selectedServiceCategory, setSelectedServiceCategory] = useState<string>('All');
  const [isSavingServices, setIsSavingServices] = useState(false);

  // Financial confirmation dialog state
  const [financialConfirmOpen, setFinancialConfirmOpen] = useState(false);
  const [pendingSavePayload, setPendingSavePayload] = useState<{
    serviceIds: string[];
    newTotal: number;
    newDuration: number;
    newPaymentStatus: 'pending' | 'completed' | 'partial';
  } | null>(null);

  const handleClearMaterials = () => { setIsMaterialModalOpen(true); };

  // Reset/sync local state whenever the selected appointment changes
  useEffect(() => {
    if (activeAppointment) {
      setNotes(typeof activeAppointment.notes === 'string' ? activeAppointment.notes : '');

      // Initialize reschedule fields with current appointment details
      setRescheduleDate(safeParseDate(activeAppointment.date));
      setRescheduleTime(activeAppointment.time || '10:00 AM');
      setRescheduleEmployeeId(activeAppointment.employeeId || '');

      // Initialize book next fields (default 14 days later)
      setNextDate(addDays(startOfToday(), 14));
      setNextTime(activeAppointment.time || '10:00 AM');
      setNextEmployeeId(activeAppointment.employeeId || '');
      setNextServiceIds(
        Array.isArray(activeAppointment.serviceIds) && activeAppointment.serviceIds.length > 0
          ? [...activeAppointment.serviceIds]
          : (services[0]?.id ? [services[0].id] : ['1'])
      );

      // Reset service editing mode
      setIsEditingServices(false);
      setEditableServiceIds([]);
      setServiceCatalogSearch('');
      setSelectedServiceCategory('All');
      setFinancialConfirmOpen(false);
      setPendingSavePayload(null);
    }
  }, [activeAppointment?.id]);

  if (!activeAppointment) return null;

  // Extract customer information
  const customerNotesStr = typeof activeAppointment.notes === 'string' ? activeAppointment.notes : '';
  const customerPhoneFromNotes = customerNotesStr.match(/\(([^)]+)\)/)?.[1]?.trim();
  const customerNameFromNotes = customerNotesStr.match(/Public Booking:\s*([^(]+)/)?.[1]?.trim();

  const matchedCustomer = findMatchingCustomer(activeAppointment, customers);
  const customer: Customer | undefined =
    matchedCustomer ||
    customers.find((c) => c && c.id === activeAppointment.customerId) ||
    (customerPhoneFromNotes
      ? customers.find((c) => c && c.phone && String(c.phone).replace(/\D/g, '').includes(String(customerPhoneFromNotes).replace(/\D/g, '')))
      : undefined);

  const isNewCustomer = isAppointmentNewCustomer(activeAppointment, customers);
  const extractedDetails = extractAppointmentCustomerDetails(activeAppointment);

  const customerDisplayName = customer?.name || extractedDetails.name || customerNameFromNotes || 'Walk-in Customer';
  const customerDisplayPhone = customer?.phone ? String(customer.phone) : (extractedDetails.phone || customerPhoneFromNotes || 'Not provided');
  const customerDisplayEmail = customer?.email ? String(customer.email) : (extractedDetails.email || 'Not provided');

  // Extract staff member
  const assignedStaff: Employee | undefined = employees.find((e) => e && e.id === activeAppointment.employeeId);

  // Extract services booked
  const bookedServices: SalonService[] = (activeAppointment.serviceIds || [])
    .map((id) => services.find((s) => s && s.id === id))
    .filter((s): s is SalonService => Boolean(s));

  const totalDurationMinutes = bookedServices.reduce((sum, s) => sum + (Number(s?.duration) || 0), 0);

  // Payment record detection and unified payment calculation
  const appointmentTally = tallyItems.find(
    (item) =>
      item && (
        item.customerPhone === customerDisplayPhone ||
        (item.customerName === customerDisplayName && item.date === activeAppointment.date)
      )
  );

  const paymentInfo = getAppointmentPaymentInfo(activeAppointment, tallyItems);

  // Dynamically resolved edited services while in editing mode
  const currentEditableServices: SalonService[] = editableServiceIds
    .map((id) => services.find((s) => s && s.id === id))
    .filter((s): s is SalonService => Boolean(s));

  // Recalculated dynamic price and duration for edited services
  const editedTotalPrice = currentEditableServices.reduce(
    (sum, s) => sum + Number(s.price || 0),
    0,
  );

  const editedTotalDuration = currentEditableServices.reduce(
    (sum, s) => sum + Number(s.duration || 0),
    0,
  );

  // Price & duration differences
  const priceDiff = editedTotalPrice - (activeAppointment.total || 0);
  const durationDiff = editedTotalDuration - totalDurationMinutes;

  // Filtered available services in catalog
  const availableCatalogServices = services.filter((s) => {
    if (s.isActive === false) return false;
    const matchesSearch =
      serviceCatalogSearch.trim() === '' ||
      s.name.toLowerCase().includes(serviceCatalogSearch.toLowerCase()) ||
      s.category.toLowerCase().includes(serviceCatalogSearch.toLowerCase());
    const matchesCategory =
      selectedServiceCategory === 'All' || s.category === selectedServiceCategory;
    return matchesSearch && matchesCategory;
  });

  const handleStartEditServices = () => {
    const initialIds = Array.isArray(activeAppointment.serviceIds) && activeAppointment.serviceIds.length > 0
      ? [...activeAppointment.serviceIds]
      : (services[0]?.id ? [services[0].id] : []);
    setEditableServiceIds(initialIds);
    setServiceCatalogSearch('');
    setSelectedServiceCategory('All');
    setIsEditingServices(true);
  };

  const handleCancelEditServices = () => {
    setIsEditingServices(false);
    setEditableServiceIds([]);
    setServiceCatalogSearch('');
    setSelectedServiceCategory('All');
  };

  const handleAddService = (serviceId: string) => {
    if (editableServiceIds.includes(serviceId)) return;
    setEditableServiceIds((prev) => [...prev, serviceId]);
  };

  const handleRemoveService = (serviceId: string) => {
    setEditableServiceIds((prev) => prev.filter((id) => id !== serviceId));
  };

  const handleInitiateSaveServices = () => {
    // 1. Validation: At least 1 service required
    if (editableServiceIds.length === 0) {
      toast.error('An appointment must include at least one service. Please add a service before saving.');
      return;
    }

    // 2. Availability & Duration Conflict Check
    const targetEmployeeId = activeAppointment.employeeId;
    const targetDate = activeAppointment.date;
    const targetTime = activeAppointment.time;

    const conflictCheck = checkStaffDurationConflict(
      appointments,
      targetEmployeeId,
      targetDate,
      targetTime,
      editedTotalDuration,
      activeAppointment.id,
      services
    );

    if (conflictCheck.hasConflict) {
      toast.error(conflictCheck.message || 'The updated services cause a time conflict with another appointment for this stylist. Please choose shorter services or reschedule.');
      return;
    }

    // 3. Payment & Billing Safety Check
    const paidAmount = Number(paymentInfo.paidAmount || 0);
    const newTotal = editedTotalPrice;

    let newPaymentStatus: 'pending' | 'completed' | 'partial' = 'pending';
    if (paidAmount >= newTotal && paidAmount > 0) {
      newPaymentStatus = 'completed';
    } else if (paidAmount > 0 && paidAmount < newTotal) {
      newPaymentStatus = 'partial';
    } else {
      newPaymentStatus = 'pending';
    }

    const payload = {
      serviceIds: editableServiceIds,
      newTotal,
      newDuration: editedTotalDuration,
      newPaymentStatus
    };

    // If an existing payment was recorded and total changed, require admin review
    if (paidAmount > 0 && newTotal !== activeAppointment.total) {
      setPendingSavePayload(payload);
      setFinancialConfirmOpen(true);
      return;
    }

    // Otherwise, persist directly
    executeSaveServices(payload);
  };

  const executeSaveServices = async (payload: {
    serviceIds: string[];
    newTotal: number;
    newDuration: number;
    newPaymentStatus: 'pending' | 'completed' | 'partial';
  }) => {
    setIsSavingServices(true);
    try {
      await updateAppointment(activeAppointment.id, {
        serviceIds: payload.serviceIds,
        total: payload.newTotal,
        paymentStatus: payload.newPaymentStatus,
      });

      toast.success(
        `Services updated successfully! Total: ₹${safePrice(payload.newTotal)} (~${payload.newDuration} mins)`
      );
      setIsEditingServices(false);
      setFinancialConfirmOpen(false);
      setPendingSavePayload(null);
    } catch (err) {
      console.error('Failed to update appointment services:', err);
      toast.error('Failed to save service changes. Please try again.');
    } finally {
      setIsSavingServices(false);
    }
  };

  // Selected services data for Book Next Visit
  const nextSelectedServices = services.filter((s) => s && nextServiceIds.includes(s.id));

  const nextTotalEstPrice = nextSelectedServices.reduce(
    (sum, s) => sum + (Number(s?.price) || 0),
    0,
  );

  const nextTotalEstDuration = nextSelectedServices.reduce(
    (sum, s) => sum + (Number(s?.duration) || 0),
    0,
  );

  // Calculate previous appointments for this customer (Last 4 Visits)
  const previousAppointments = (appointments || [])
    .filter((a) => {
      if (!a || a.id === activeAppointment.id) return false;
      const aCustomerId = a.customerId;
      const isSameCustomer =
        (customer?.id && aCustomerId === customer.id) ||
        (activeAppointment.customerId && aCustomerId === activeAppointment.customerId) ||
        (customerDisplayPhone && customerDisplayPhone !== 'Not provided' && typeof a.notes === 'string' && a.notes.includes(customerDisplayPhone));
      if (!isSameCustomer) return false;
      // Filter for past or previous dates/times
      const aDate = String(a.date || '');
      const actDate = String(activeAppointment.date || '');
      const aTime = String(a.time || '');
      const actTime = String(activeAppointment.time || '');
      if (aDate < actDate) return true;
      if (aDate === actDate && aTime < actTime) return true;
      return false;
    })
    .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')) || String(b.time || '').localeCompare(String(a.time || '')))
    .slice(0, 4);

  // Copy phone handler
  const handleCopyPhone = () => {
    if (!customerDisplayPhone || customerDisplayPhone === 'Not provided') return;
    navigator.clipboard.writeText(customerDisplayPhone);
    setCopiedPhone(true);
    toast.success('Phone number copied to clipboard');
    setTimeout(() => setCopiedPhone(false), 2000);
  };

  // Generate dynamic WhatsApp message based on template & appointment status
  const generateWhatsAppMessage = (templateType: 'confirmation' | 'reminder' | 'thankyou' | 'cancellation') => {
    const salonName = localStorage.getItem('saloniq_shop_name') || 'ApplePai Salon';
    const formattedDate = safeFormat(activeAppointment.date, 'dd MMMM yyyy', activeAppointment.date || '');
    const servicesText = bookedServices.length > 0 
      ? bookedServices.map((s) => s.name).join(', ')
      : 'Salon Services';
    const stylistText = assignedStaff?.name ? ` with ${assignedStaff.name}` : '';

    switch (templateType) {
      case 'confirmation':
        return `Hello ${customerDisplayName}! Greetings from ${salonName}. We would like to confirm your salon appointment scheduled for ${formattedDate} at ${activeAppointment.time}. Service(s): ${servicesText}${stylistText}. Please reply to confirm your booking. Thank you!`;
      case 'reminder':
        return `Hello ${customerDisplayName}! Friendly reminder from ${salonName} for your salon appointment scheduled for ${formattedDate} at ${activeAppointment.time}. Service(s): ${servicesText}${stylistText}. We look forward to seeing you!`;
      case 'thankyou':
        return `Hello ${customerDisplayName}! Thank you for visiting ${salonName} on ${formattedDate}. We hope you loved your service(s) (${servicesText})${stylistText}. Looking forward to seeing you again soon! Have a great day!`;
      case 'cancellation':
        return `Hello ${customerDisplayName}! Your salon appointment at ${salonName} scheduled for ${formattedDate} at ${activeAppointment.time} has been cancelled. If you would like to reschedule, please let us know. Thank you!`;
    }
  };

  // Open WhatsApp Modal
  const handleOpenWhatsAppModal = () => {
    const normalized = normalizePhoneForWhatsApp(customerDisplayPhone);
    if (!normalized.isValid) {
      toast.error(normalized.error || 'Customer phone number is not available or invalid.');
      return;
    }

    let defaultTemplate: 'confirmation' | 'reminder' | 'thankyou' | 'cancellation' = 'confirmation';
    if (activeAppointment.status === 'completed') {
      defaultTemplate = 'thankyou';
    } else if (activeAppointment.status === 'cancelled') {
      defaultTemplate = 'cancellation';
    }

    setSelectedWhatsAppTemplate(defaultTemplate);
    setWhatsAppMessage(generateWhatsAppMessage(defaultTemplate));
    setIsWhatsAppModalOpen(true);
  };

  // Template switch handler
  const handleSelectTemplate = (template: 'confirmation' | 'reminder' | 'thankyou' | 'cancellation') => {
    setSelectedWhatsAppTemplate(template);
    setWhatsAppMessage(generateWhatsAppMessage(template));
  };

  // Trigger WhatsApp via click-to-chat URL
  const handleSendWhatsApp = () => {
    const normalized = normalizePhoneForWhatsApp(customerDisplayPhone);
    if (!normalized.isValid) {
      toast.error(normalized.error || 'Customer phone number is not available.');
      return;
    }

    if (!whatsAppMessage.trim()) {
      toast.error('Please enter a message to send via WhatsApp.');
      return;
    }

    const encodedText = encodeURIComponent(whatsAppMessage.trim());
    const waUrl = `https://wa.me/${normalized.normalized}?text=${encodedText}`;

    window.open(waUrl, '_blank', 'noopener,noreferrer');
    setIsWhatsAppModalOpen(false);
    toast.success('Opening WhatsApp... Review your message and click send in WhatsApp.');
  };

  // Direct Phone Call handler via tel:
  const handleCallCustomer = () => {
    if (!customerDisplayPhone || customerDisplayPhone === 'Not provided') {
      toast.error('Customer phone number is not available for calling.');
      return;
    }

    const normalized = normalizePhoneForCalling(customerDisplayPhone);
    if (normalized.replace(/\D/g, '').length < 5) {
      toast.error('Customer phone number is invalid.');
      return;
    }

    const telUrl = `tel:${normalized}`;
    window.location.href = telUrl;
    toast.success(`Calling ${customerDisplayName} (${customerDisplayPhone})...`);
  };

  // Save notes handler
  const handleSaveNotes = async () => {
    setIsSavingNotes(true);
    try {
      await updateAppointment(activeAppointment.id, { notes: notes.trim() });
      toast.success('Appointment notes saved successfully');
    } catch {
      toast.error('Failed to save notes');
    } finally {
      setIsSavingNotes(false);
    }
  };

  // Quick Status change handler
  const handleStatusChange = async (newStatus: 'scheduled' | 'completed' | 'cancelled') => {
    try {
      await updateAppointment(activeAppointment.id, { status: newStatus });
      toast.success(`Appointment status updated to ${newStatus.charAt(0).toUpperCase() + newStatus.slice(1)}`);
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Status change was not saved.'); }
  };

  // Reschedule handler
  const handleConfirmReschedule = async () => {
    if (!rescheduleDate || isNaN(rescheduleDate.getTime())) {
      toast.error('Please select a valid date to reschedule');
      return;
    }
    const newDateKey = safeFormat(rescheduleDate, 'yyyy-MM-dd');
    const targetEmployeeId = rescheduleEmployeeId || activeAppointment.employeeId;
    const targetTime = rescheduleTime || activeAppointment.time;

    if (isStaffSlotBooked(appointments, targetEmployeeId, newDateKey, targetTime, activeAppointment.id)) {
      const staffName = employees.find(e => e.id === targetEmployeeId)?.name || 'Stylist';
      toast.error(`${staffName} is already booked at ${targetTime} on ${safeFormat(rescheduleDate, 'dd MMM yyyy')}. Please select another time slot.`);
      return;
    }

    setIsRescheduling(true);
    try {
      await updateAppointment(activeAppointment.id, {
        date: newDateKey,
        time: targetTime,
        employeeId: targetEmployeeId,
      });
      toast.success(`Rescheduled to ${safeFormat(rescheduleDate, 'dd MMM yyyy')} at ${targetTime}`);
    } catch {
      toast.error('Failed to reschedule appointment');
    } finally {
      setIsRescheduling(false);
    }
  };

  // Book Next Visit handler
  const handleConfirmBookNext = async () => {
    if (!nextDate || isNaN(nextDate.getTime())) {
      toast.error('Please select a valid date for the next appointment');
      return;
    }
    if (nextServiceIds.length === 0) {
      toast.error('Please select at least one service');
      return;
    }
    const newDateKey = safeFormat(nextDate, 'yyyy-MM-dd');
    const targetEmployeeId = nextEmployeeId || activeAppointment.employeeId || (employees[0]?.id || '1');

    if (isStaffSlotBooked(appointments, targetEmployeeId, newDateKey, nextTime)) {
      const staffName = employees.find(e => e.id === targetEmployeeId)?.name || 'Stylist';
      toast.error(`${staffName} is already booked at ${nextTime} on ${safeFormat(nextDate, 'dd MMM yyyy')}. Please select another time slot.`);
      return;
    }

    setIsBookingNext(true);
    try {
      const calculatedTotal = nextSelectedServices.length > 0 
        ? nextTotalEstPrice 
        : nextServiceIds.reduce((sum, sId) => {
            const found = services.find((s) => s.id === sId);
            return sum + (found?.price || 0);
          }, 0);

      const nextAppointmentRecord: Appointment = {
        id: `apt-${Date.now()}`,
        customerId: customer?.id || activeAppointment.customerId || '',
        employeeId: targetEmployeeId,
        serviceIds: nextServiceIds,
        date: newDateKey,
        time: nextTime,
        status: 'scheduled',
        paymentStatus: 'pending',
        paidAmount: 0,
        total: calculatedTotal || 500,
        notes: `Next visit for ${customerDisplayName} (${customerDisplayPhone})`,
        createdAt: new Date().toISOString(),
        bookingMode: 'scheduled',
      };

      await addAppointment(nextAppointmentRecord);
      toast.success(`Next appointment booked for ${safeFormat(nextDate, 'dd MMM yyyy')} at ${nextTime}!`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to book next appointment';
      toast.error(msg);
    } finally {
      setIsBookingNext(false);
    }
  };

  // Status badge helper
  const renderStatusBadge = (status: string) => {
    switch (status) {
      case 'completed':
        return (
          <Badge className="bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800 font-bold px-2.5 py-0.5">
            <CheckCircle2 className="w-3.5 h-3.5 mr-1" /> Completed
          </Badge>
        );
      case 'cancelled':
        return (
          <Badge className="bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300 border-rose-300 dark:border-rose-800 font-bold px-2.5 py-0.5">
            <XCircle className="w-3.5 h-3.5 mr-1" /> Cancelled
          </Badge>
        );
      case 'confirmed':
        return (
          <Badge className="bg-teal-100 dark:bg-teal-950/60 text-teal-800 dark:text-teal-300 border-teal-300 dark:border-teal-800 font-bold px-2.5 py-0.5">
            <Sparkles className="w-3.5 h-3.5 mr-1" /> Confirmed
          </Badge>
        );
      default:
        return (
          <Badge className="bg-indigo-100 dark:bg-indigo-950/60 text-indigo-800 dark:text-indigo-300 border-indigo-300 dark:border-indigo-800 font-bold px-2.5 py-0.5">
            <Clock className="w-3.5 h-3.5 mr-1" /> Scheduled
          </Badge>
        );
    }
  };

  // Format date helper
  const formattedAppointmentDate = safeFormat(
    activeAppointment.date,
    'EEEE, dd MMMM yyyy',
    activeAppointment.date || 'Date not set'
  );

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[calc(100vw-2rem)] sm:max-w-3xl sm:w-full p-0 overflow-hidden bg-background border-2 border-border shadow-2xl rounded-2xl max-h-[92vh] flex flex-col">
        {/* Header */}
        <DialogHeader className="p-5 pb-4 bg-muted/40 border-b border-border/80 shrink-0">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pr-6">
            <div>
              <div className="flex items-center gap-2">
                <span className="p-1.5 rounded-lg bg-primary/10 text-primary">
                  <CalendarClock className="w-5 h-5" />
                </span>
                <DialogTitle className="text-xl font-bold tracking-tight text-foreground">
                  Appointment Details
                </DialogTitle>
                <Badge variant="outline" className="font-mono text-xs font-semibold bg-muted/60 text-muted-foreground">
                  #{String(activeAppointment.id || '').slice(0, 12)}
                </Badge>
              </div>
              <DialogDescription className="text-xs text-muted-foreground mt-1 flex items-center gap-2">
                <span>{formattedAppointmentDate}</span>
                <span>•</span>
                <span className="font-semibold text-foreground">{activeAppointment.time}</span>
              </DialogDescription>
            </div>
            <div className="flex items-center gap-2">
              {(() => {
                const mode = getAppointmentBookingMode(activeAppointment);
                return (
                  <Badge
                    variant="outline"
                    className={`capitalize font-bold text-xs px-2.5 py-0.5 border ${
                      mode === 'online'
                        ? 'bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border-sky-300 dark:border-sky-800'
                        : mode === 'scheduled'
                        ? 'bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border-purple-300 dark:border-purple-800'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700'
                    }`}
                  >
                    Mode: {mode}
                  </Badge>
                );
              })()}
              {renderStatusBadge(activeAppointment.status)}
            </div>
          </div>
        </DialogHeader>

        {/* Scrollable Body */}
        <div className="overflow-y-auto p-5 space-y-6 flex-1 scrollbar-thin">
          {/* Top Row: Customer Info & Appointment Info Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Section A: Customer Information */}
            <div className="p-4 rounded-xl border border-border bg-card/60 shadow-xs flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between pb-3 border-b border-border/60">
                  <div className="flex items-center gap-2.5">
                    <div className="w-10 h-10 rounded-full bg-gradient-to-tr from-amber-500 to-amber-600 text-slate-950 font-bold flex items-center justify-center text-sm shadow-xs shrink-0">
                      {String(customerDisplayName || 'C').charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h4 className="font-bold text-sm text-foreground truncate" title={customerDisplayName}>
                          {customerDisplayName}
                        </h4>
                        {isNewCustomer && (
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold tracking-wide uppercase bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30">
                            + NEW CUSTOMER
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-muted-foreground">
                        {customer?.gender && typeof customer.gender === 'string' ? customer.gender.charAt(0).toUpperCase() + customer.gender.slice(1) : 'Customer'}
                        {customer?.notes?.includes('VIP') && (
                          <span className="ml-1.5 px-1.5 py-0.2 bg-amber-500/20 text-amber-600 dark:text-amber-400 font-bold rounded text-[9px]">
                            VIP
                          </span>
                        )}
                      </p>
                    </div>
                  </div>
                  {customer?.visitCount !== undefined && (
                    <Badge variant="secondary" className="text-[10px] font-semibold">
                      {customer.visitCount} {customer.visitCount === 1 ? 'Visit' : 'Visits'}
                    </Badge>
                  )}
                </div>

                {/* Contact details */}
                <div className="mt-3 space-y-2 text-xs">
                  <div className="p-2.5 rounded-lg bg-muted/40 border border-border/50 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 truncate">
                        <Phone className="w-3.5 h-3.5 text-primary shrink-0" />
                        <span className="font-semibold text-foreground truncate">
                          {customerDisplayPhone}
                        </span>
                      </div>
                      {customerDisplayPhone !== 'Not provided' && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-6 w-6 text-muted-foreground hover:text-foreground shrink-0"
                          onClick={handleCopyPhone}
                          title="Copy phone number"
                        >
                          {copiedPhone ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                        </Button>
                      )}
                    </div>

                    {/* Direct Call & WhatsApp Action Buttons */}
                    <div className="flex items-center gap-2 pt-1.5 border-t border-border/50">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-7 text-xs font-bold gap-1.5 flex-1 bg-background hover:bg-emerald-50 hover:text-emerald-700 hover:border-emerald-300 dark:hover:bg-emerald-950/40 dark:hover:text-emerald-300"
                        onClick={handleCallCustomer}
                        disabled={customerDisplayPhone === 'Not provided'}
                        title={customerDisplayPhone !== 'Not provided' ? `Call ${customerDisplayPhone}` : 'Phone not available'}
                      >
                        <PhoneCall className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                        <span>Call</span>
                      </Button>

                      <Button
                        type="button"
                        size="sm"
                        className="h-7 text-xs font-bold gap-1.5 flex-1 bg-[#25D366] hover:bg-[#20ba59] text-white shadow-2xs border-0"
                        onClick={handleOpenWhatsAppModal}
                        disabled={customerDisplayPhone === 'Not provided'}
                        title={customerDisplayPhone !== 'Not provided' ? `Confirm & message via WhatsApp` : 'Phone not available'}
                      >
                        <WhatsAppIcon className="w-3.5 h-3.5 fill-current" />
                        <span>WhatsApp</span>
                      </Button>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 p-2 rounded-lg bg-muted/40 text-xs">
                    <Mail className="w-3.5 h-3.5 text-primary shrink-0" />
                    <span className="truncate text-muted-foreground">{customerDisplayEmail}</span>
                  </div>
                </div>

                {/* One-Click Customer Registration for Unmatched/New Customers */}
                {isNewCustomer && !isStaff && (
                  <div className="mt-3 pt-3 border-t border-border/50">
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => setRegisterCustomerOpen(true)}
                      className="w-full h-8 text-xs font-semibold gap-1.5 bg-amber-500 hover:bg-amber-600 text-slate-950 shadow-xs"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      <span>Add to Customer Database</span>
                    </Button>
                  </div>
                )}
              </div>

              {/* Financial snapshot for this customer */}
              {customer && (
                <div className="mt-4 pt-3 border-t border-border/60 flex items-center justify-between text-xs text-muted-foreground">
                  <div>
                    <span>Total Spent: </span>
                    <strong className="text-foreground font-semibold">₹{safePrice(customer.totalSpent)}</strong>
                  </div>
                  {customer.pendingAmount && customer.pendingAmount > 0 ? (
                    <Badge variant="outline" className="text-[10px] border-amber-300 text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40">
                      ₹{safePrice(customer.pendingAmount)} Pending
                    </Badge>
                  ) : null}
                </div>
              )}
            </div>

            {/* Section B: Appointment Summary & Stylist */}
            <div className="p-4 rounded-xl border border-border bg-card/60 shadow-xs flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between pb-3 border-b border-border/60">
                  <div className="flex items-center gap-2">
                    <CalendarIcon className="w-4 h-4 text-primary" />
                    <span className="font-bold text-xs uppercase tracking-wider text-muted-foreground">
                      Schedule & Staff
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="text-[10px] text-muted-foreground uppercase font-semibold">Total Amount</span>
                    <p className="font-bold text-sm text-foreground">
                      ₹{safePrice(isEditingServices ? editedTotalPrice : activeAppointment.total)}
                      {isEditingServices && priceDiff !== 0 && (
                        <span className={`text-[10px] ml-1 font-bold ${priceDiff > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                          ({priceDiff > 0 ? `+₹${priceDiff}` : `-₹${Math.abs(priceDiff)}`})
                        </span>
                      )}
                    </p>
                    {!isEditingServices && Number(activeAppointment.originalTotal || 0) > Number(activeAppointment.total) && (
                      <p className="text-[10px] text-muted-foreground">
                        Service ₹{safePrice(activeAppointment.originalTotal)} · Discount ₹{safePrice(Number(activeAppointment.originalTotal) - Number(activeAppointment.total))}
                      </p>
                    )}
                  </div>
                </div>

                {/* Date & Time pill */}
                <div className="mt-3 flex items-center gap-2 bg-primary/5 border border-primary/20 p-2 rounded-lg">
                  <Clock className="w-4 h-4 text-primary shrink-0" />
                  <div className="text-xs">
                    <p className="font-bold text-foreground">{activeAppointment.time}</p>
                    <p className="text-[11px] text-muted-foreground">{formattedAppointmentDate}</p>
                  </div>
                  {(isEditingServices ? editedTotalDuration : totalDurationMinutes) > 0 && (
                    <Badge variant="outline" className="ml-auto text-[10px] bg-background">
                      ~{isEditingServices ? editedTotalDuration : totalDurationMinutes} mins
                    </Badge>
                  )}
                </div>

                {/* Assigned Stylist Card */}
                <div className="mt-3 flex items-center gap-3 p-2 rounded-lg bg-muted/40">
                  {assignedStaff?.photo ? (
                    <img
                      src={assignedStaff.photo}
                      alt={assignedStaff.name}
                      className="w-9 h-9 rounded-full object-cover border border-border shrink-0"
                    />
                  ) : (
                    <div className="w-9 h-9 rounded-full bg-indigo-100 dark:bg-indigo-900/50 text-indigo-700 dark:text-indigo-300 flex items-center justify-center font-bold text-xs shrink-0">
                      <UserCheck className="w-4 h-4" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="font-bold text-xs text-foreground truncate">
                      {assignedStaff?.name || 'Stylist Not Assigned'}
                    </p>
                    <p className="text-[10px] text-muted-foreground truncate">
                      {assignedStaff?.role || 'Salon Specialist'}
                    </p>
                  </div>
                </div>
              </div>

              <HistoricalPaymentReview key={activeAppointment.id} appointment={activeAppointment} />
              {/* Payment state summary */}
              <div className="mt-3 pt-2.5 border-t border-border/60 flex items-center justify-between text-xs">
                <span className="text-muted-foreground flex items-center gap-1.5">
                  <CreditCard className="w-3.5 h-3.5" /> Payment Status:
                </span>
                {paymentInfo.isPaid ? (
                  <span className="font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Paid (₹{safePrice(paymentInfo.paidAmount)}) via {paymentInfo.paymentMethod?.toUpperCase() || 'CASH'}
                  </span>
                ) : paymentInfo.isPartial ? (
                  <span className="font-bold text-amber-600 dark:text-amber-400">
                    Partially Paid: ₹{safePrice(paymentInfo.paidAmount)} Paid, ₹{safePrice(paymentInfo.pendingAmount)} Balance
                  </span>
                ) : activeAppointment.status === 'cancelled' ? (
                  <span className="font-semibold text-rose-500">Cancelled</span>
                ) : (
                  <span className="font-semibold text-amber-600 dark:text-amber-400">
                    Payment Pending (₹{safePrice(paymentInfo.pendingAmount)})
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Booked Services Section: View Mode vs Interactive Edit Mode */}
          {!isEditingServices ? (
            <div className="p-4 rounded-xl border border-border bg-card/60 shadow-xs">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-1.5">
                  <Scissors className="w-4 h-4 text-primary" />
                  <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Booked Services ({bookedServices.length || (activeAppointment.serviceIds || []).length})
                  </h4>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-xs font-bold text-foreground">
                    Total: ₹{safePrice(activeAppointment.total)}
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 text-xs font-bold gap-1.5 border-primary/40 text-primary hover:bg-primary/10 cursor-pointer shadow-2xs"
                    onClick={handleStartEditServices}
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                    <span>Edit Services</span>
                  </Button>
                </div>
              </div>

              {bookedServices.length > 0 ? (
                <div className="divide-y divide-border/60 rounded-lg border border-border/80 overflow-hidden bg-background">
                  {bookedServices.map((service) => (
                    <div key={service.id} className="p-2.5 px-3 flex items-center justify-between text-xs">
                      <div>
                        <p className="font-bold text-foreground">{service.name}</p>
                        <p className="text-[10px] text-muted-foreground">
                          {service.category} • {service.duration} mins
                        </p>
                      </div>
                      <span className="font-bold text-primary">₹{service.price}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="p-3 bg-muted/40 rounded-lg text-xs text-muted-foreground flex items-center justify-between">
                  <span>Salon Services (Standard Package)</span>
                  <span className="font-bold text-foreground">₹{activeAppointment.total}</span>
                </div>
              )}
            </div>
          ) : (
            <div className="p-4 sm:p-5 rounded-xl border-2 border-primary/50 bg-gradient-to-b from-primary/5 via-card to-background shadow-md space-y-4">
              {/* Header with Title & Action Controls */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-border/70">
                <div className="flex items-center gap-2">
                  <span className="p-1.5 rounded-lg bg-primary/15 text-primary">
                    <Scissors className="w-4 h-4" />
                  </span>
                  <div>
                    <div className="flex items-center gap-2">
                      <h4 className="text-sm font-bold text-foreground uppercase tracking-wider">
                        Edit Booked Services
                      </h4>
                      <Badge variant="outline" className="text-[10px] font-bold bg-primary/10 text-primary border-primary/30">
                        {editableServiceIds.length} Selected
                      </Badge>
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      Customize services, update prices & duration dynamically
                    </p>
                  </div>
                </div>

                {/* Top Action Buttons */}
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={isSavingServices}
                    onClick={handleCancelEditServices}
                    className="h-8 text-xs font-semibold gap-1 text-muted-foreground hover:text-foreground cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Cancel</span>
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="salon"
                    disabled={isSavingServices || editableServiceIds.length === 0}
                    onClick={handleInitiateSaveServices}
                    className="h-8 text-xs font-bold gap-1.5 cursor-pointer shadow-sm"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>{isSavingServices ? 'Saving...' : 'Save Changes'}</span>
                  </Button>
                </div>
              </div>

              {/* Dynamic Real-time Calculations Summary Bar */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 p-3 rounded-xl bg-background border border-border shadow-2xs">
                <div className="flex flex-col">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                    Selected Services
                  </span>
                  <span className="text-base font-extrabold text-foreground">
                    {editableServiceIds.length} service{editableServiceIds.length === 1 ? '' : 's'}
                  </span>
                </div>
                <div className="flex flex-col">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                    Est. Duration
                  </span>
                  <div className="flex items-center gap-1.5">
                    <span className="text-base font-extrabold text-foreground">
                      ~{editedTotalDuration} mins
                    </span>
                    {durationDiff !== 0 && (
                      <span className={`text-[10px] font-bold px-1.5 py-0.2 rounded ${
                        durationDiff > 0 ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300' : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                      }`}>
                        {durationDiff > 0 ? `+${durationDiff}` : durationDiff}m
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex flex-col">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                    Revised Total
                  </span>
                  <div className="flex items-center gap-1.5">
                    <span className="text-base font-extrabold text-primary">
                      ₹{safePrice(editedTotalPrice)}
                    </span>
                    {priceDiff !== 0 && (
                      <span className={`text-[10px] font-bold px-1.5 py-0.2 rounded ${
                        priceDiff > 0 ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300' : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                      }`}>
                        {priceDiff > 0 ? `+₹${priceDiff}` : `-₹${Math.abs(priceDiff)}`}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Selected Services List */}
              <div className="space-y-1.5">
                <label className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider block">
                  Currently Selected ({currentEditableServices.length})
                </label>

                {currentEditableServices.length > 0 ? (
                  <div className="divide-y divide-border/60 rounded-xl border border-border/80 overflow-hidden bg-background">
                    {currentEditableServices.map((service, index) => (
                      <div
                        key={service.id}
                        className="p-2.5 px-3 flex items-center justify-between gap-3 text-xs hover:bg-muted/30 transition-colors"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="w-5 h-5 rounded-full bg-primary/10 text-primary font-bold text-[10px] flex items-center justify-center shrink-0">
                            {index + 1}
                          </span>
                          <div className="min-w-0">
                            <p className="font-bold text-foreground truncate">{service.name}</p>
                            <p className="text-[10px] text-muted-foreground">
                              {service.category} • ~{service.duration} mins
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-3 shrink-0">
                          <span className="font-bold text-xs text-foreground">
                            ₹{service.price}
                          </span>
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            onClick={() => handleRemoveService(service.id)}
                            className="h-7 w-7 text-muted-foreground hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 rounded-lg cursor-pointer"
                            title={`Remove ${service.name}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="p-4 rounded-xl border-2 border-dashed border-rose-300 dark:border-rose-800 bg-rose-50/40 dark:bg-rose-950/20 text-center">
                    <p className="text-xs font-bold text-rose-700 dark:text-rose-300">
                      No services selected
                    </p>
                    <p className="text-[11px] text-rose-600/80 dark:text-rose-400/80 mt-0.5">
                      An appointment requires at least one service. Add services from the catalog below.
                    </p>
                  </div>
                )}
              </div>

              {/* Add Service Catalog Picker */}
              <div className="space-y-2.5 pt-2 border-t border-border/70">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <label className="text-[11px] font-bold text-foreground uppercase tracking-wider flex items-center gap-1.5">
                    <Plus className="w-3.5 h-3.5 text-primary" /> Add Services from Salon Catalog
                  </label>
                  <span className="text-[10px] text-muted-foreground">
                    Showing {availableCatalogServices.length} service{availableCatalogServices.length === 1 ? '' : 's'}
                  </span>
                </div>

                {/* Search & Category Filter Toolbar */}
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                  <div className="relative flex-1">
                    <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                    <Input
                      value={serviceCatalogSearch}
                      onChange={(e) => setServiceCatalogSearch(e.target.value)}
                      placeholder="Search services by name or keyword..."
                      className="h-8 text-xs pl-8 bg-background"
                    />
                    {serviceCatalogSearch && (
                      <button
                        type="button"
                        onClick={() => setServiceCatalogSearch('')}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground text-xs"
                      >
                        ×
                      </button>
                    )}
                  </div>

                  <Select
                    value={selectedServiceCategory}
                    onValueChange={setSelectedServiceCategory}
                  >
                    <SelectTrigger className="h-8 text-xs w-full sm:w-[170px] bg-background">
                      <SelectValue placeholder="Category" />
                    </SelectTrigger>
                    <SelectContent>
                      {SALON_CATEGORIES.map((cat) => (
                        <SelectItem key={cat} value={cat} className="text-xs">
                          {cat}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {/* Scrollable Catalog Items */}
                <div className="max-h-[220px] overflow-y-auto rounded-xl border border-border/80 divide-y divide-border/50 bg-background scrollbar-thin">
                  {availableCatalogServices.map((service) => {
                    const isSelected = editableServiceIds.includes(service.id);
                    return (
                      <div
                        key={service.id}
                        className={`p-2 px-3 flex items-center justify-between gap-3 text-xs transition-colors ${
                          isSelected ? 'bg-primary/5' : 'hover:bg-muted/40'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <p className={`font-bold truncate ${isSelected ? 'text-primary' : 'text-foreground'}`}>
                              {service.name}
                            </p>
                            <Badge variant="outline" className="text-[9px] px-1.5 py-0 text-muted-foreground shrink-0">
                              {service.category}
                            </Badge>
                          </div>
                          <p className="text-[10px] text-muted-foreground truncate">
                            ~{service.duration} mins • {service.description || 'Professional salon service'}
                          </p>
                        </div>

                        <div className="flex items-center gap-3 shrink-0">
                          <span className="font-bold text-xs text-foreground">
                            ₹{service.price}
                          </span>
                          {isSelected ? (
                            <div className="flex items-center gap-1">
                              <Badge className="bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800 text-[10px] font-bold px-2 py-0.5 flex items-center gap-1">
                                <Check className="w-3 h-3 text-emerald-600" /> Added
                              </Badge>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onClick={() => handleRemoveService(service.id)}
                                className="h-6 w-6 p-0 text-muted-foreground hover:text-rose-500"
                                title="Remove"
                              >
                                <X className="w-3 h-3" />
                              </Button>
                            </div>
                          ) : (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => handleAddService(service.id)}
                              className="h-7 text-xs font-bold gap-1 text-primary hover:bg-primary/10 border-primary/40 cursor-pointer"
                            >
                              <Plus className="w-3 h-3" />
                              <span>Add</span>
                            </Button>
                          )}
                        </div>
                      </div>
                    );
                  })}

                  {availableCatalogServices.length === 0 && (
                    <div className="p-6 text-center text-xs text-muted-foreground">
                      <Search className="w-6 h-6 mx-auto mb-1.5 opacity-40" />
                      <p className="font-semibold text-foreground">No matching services found</p>
                      <p className="text-[11px] mt-0.5">Try searching with a different term or select "All" categories.</p>
                    </div>
                  )}
                </div>
              </div>

              {/* Bottom Actions inside Edit Mode */}
              <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-t border-border/60">
                <span className="text-[11px] text-muted-foreground">
                  Click <strong>Save Changes</strong> to recalculate totals and update the appointment.
                </span>
                <div className="flex items-center gap-2 justify-end">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={isSavingServices}
                    onClick={handleCancelEditServices}
                    className="h-8 text-xs font-semibold gap-1 text-muted-foreground cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Cancel Changes</span>
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="salon"
                    disabled={isSavingServices || editableServiceIds.length === 0}
                    onClick={handleInitiateSaveServices}
                    className="h-8 text-xs font-bold gap-1.5 cursor-pointer shadow-sm"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>{isSavingServices ? 'Saving...' : 'Save Changes'}</span>
                  </Button>
                </div>
              </div>
            </div>
          )}

          {/* Section: Materials Used */}
          <div className="p-4 rounded-xl border border-border bg-card/60 shadow-xs space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-1 border-b border-border/60">
              <div className="flex items-center gap-2">
                <span className="p-1 rounded-md bg-indigo-500/10 text-indigo-600 dark:text-indigo-400">
                  <Boxes className="w-4 h-4" />
                </span>
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-foreground flex items-center gap-1.5">
                    Materials Used {activeAppointment.materialsUsed && activeAppointment.materialsUsed.length > 0 && `(${activeAppointment.materialsUsed.length})`}
                  </h4>
                  <p className="text-[10px] text-muted-foreground">
                    Products and consumables used during this appointment
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {activeAppointment.materialsUsed && activeAppointment.materialsUsed.length > 0 ? (
                  <>
                    <Badge variant="outline" className="text-[11px] font-bold bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800">
                      {activeAppointment.materialsUsed.length} Material{activeAppointment.materialsUsed.length > 1 ? 's' : ''} Tagged
                    </Badge>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 text-xs font-bold gap-1 bg-background"
                      onClick={() => setIsMaterialModalOpen(true)}
                    >
                      <Boxes className="w-3.5 h-3.5" /> Edit Materials
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="h-7 text-xs text-muted-foreground hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30 px-2"
                      onClick={handleClearMaterials}
                      title="Clear materials from appointment"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  </>
                ) : (
                  <Button
                    type="button"
                    size="sm"
                    className="h-7 text-xs font-bold gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white shadow-xs"
                    onClick={() => setIsMaterialModalOpen(true)}
                  >
                    <Boxes className="w-3.5 h-3.5" /> Select Materials
                  </Button>
                )}
              </div>
            </div>

            {activeAppointment.materialsUsed && activeAppointment.materialsUsed.length > 0 ? (
              <div className="space-y-2">
                <div className="divide-y divide-border/60 rounded-lg border border-border/80 overflow-hidden bg-background">
                  {activeAppointment.materialsUsed.map((mat) => (
                    <div key={mat.id} className="p-2.5 px-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-7 h-7 rounded-md bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                          <Package className="w-3.5 h-3.5" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <p className="font-bold text-foreground truncate">{mat.materialName}</p>
                            {mat.sku && (
                              <Badge variant="outline" className="text-[9px] font-mono px-1 py-0">
                                {mat.sku}
                              </Badge>
                            )}
                          </div>
                          <p className="text-[10px] text-muted-foreground">
                            {mat.category || 'Salon Consumable'}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-2 text-xs shrink-0">
                        <Badge className="bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800 font-bold text-[11px] px-2.5 py-0.5 flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3 text-emerald-600 dark:text-emerald-400" /> {mat.quantity} {mat.unit} · {mat.source === 'in_use' ? 'Opened' : 'Available'}
                        </Badge>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="flex flex-wrap items-center justify-between text-[11px] text-muted-foreground px-1 pt-0.5">
                  <span>
                    Recorded by: <strong className="text-foreground">{activeAppointment.materialsUsed[0]?.recordedBy || assignedStaff?.name || 'Staff'}</strong>
                  </span>
                  <span>
                    Usage Recorded: <strong className="text-foreground">{safeFormat(activeAppointment.materialsUsed[0]?.recordedAt, 'dd MMM yyyy, hh:mm a', 'Recent')}</strong>
                  </span>
                </div>
              </div>
            ) : (
              <div className="p-5 rounded-lg border border-dashed border-border/80 bg-muted/20 text-center flex flex-col items-center justify-center py-6">
                <Boxes className="w-8 h-8 text-muted-foreground/40 mb-1.5" />
                <p className="text-xs font-bold text-foreground">No Materials Recorded</p>
                <p className="text-[11px] text-muted-foreground max-w-sm mt-0.5">
                  Tag the shampoos, hair colors, serums, and products used during this customer's appointment.
                </p>
                <Button
                  type="button"
                  size="sm"
                  className="mt-3.5 h-7 text-xs font-bold gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white shadow-xs"
                  onClick={() => setIsMaterialModalOpen(true)}
                >
                  <Boxes className="w-3.5 h-3.5" /> Select Materials
                </Button>
              </div>
            )}
          </div>

          {/* Section C: Appointment Description / Notes Box */}
          <div className="p-4 rounded-xl border border-border bg-card/60 shadow-xs space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5 text-primary" /> Appointment Description & Special Notes
              </label>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 text-xs font-bold gap-1.5 border-primary/30 text-primary hover:bg-primary/10"
                onClick={handleSaveNotes}
                disabled={isSavingNotes}
              >
                <Save className="w-3.5 h-3.5" />
                {isSavingNotes ? 'Saving...' : 'Save Notes'}
              </Button>
            </div>
            <Textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Record special instructions, hair preferences, product allergies, client requests, or visit notes here..."
              className="text-xs min-h-[75px] resize-y bg-background focus:ring-1 focus:ring-primary"
            />
            <p className="text-[10px] text-muted-foreground">
              Notes are saved permanently with this appointment record.
            </p>
          </div>

          {/* Section D: Reschedule / Book Next Appointment Calendar Panel */}
          <div className="p-4 rounded-xl border-2 border-indigo-200 dark:border-indigo-900/60 bg-gradient-to-br from-indigo-50/40 via-background to-purple-50/40 dark:from-indigo-950/20 dark:via-background dark:to-purple-950/20 shadow-xs">
            <Tabs
              value={schedulingTab}
              onValueChange={(v) => setSchedulingTab(v as 'reschedule' | 'book_next')}
              className="w-full"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-border/80">
                <div className="flex items-center gap-2">
                  <CalendarClock className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                  <span className="font-bold text-xs uppercase tracking-wider text-foreground">
                    Schedule Management
                  </span>
                </div>
                <TabsList className="grid grid-cols-2 h-8 w-full sm:w-auto p-0.5 bg-muted">
                  <TabsTrigger value="reschedule" className="text-xs font-bold px-3">
                    Reschedule
                  </TabsTrigger>
                  <TabsTrigger value="book_next" className="text-xs font-bold px-3">
                    Book Next Visit
                  </TabsTrigger>
                </TabsList>
              </div>

              {/* Sub-tab 1: Reschedule Appointment */}
              <TabsContent value="reschedule" className="mt-4 space-y-4">
                <p className="text-xs text-muted-foreground">
                  Change the date, time, or assigned stylist for this appointment without creating a duplicate record.
                </p>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Calendar for Date Picker */}
                  <div className="border border-border rounded-xl p-2 bg-background flex flex-col items-center">
                    <Calendar
                      mode="single"
                      selected={rescheduleDate && !isNaN(rescheduleDate.getTime()) ? rescheduleDate : undefined}
                      onSelect={setRescheduleDate}
                      disabled={(date) => {
                        try {
                          return date instanceof Date && !isNaN(date.getTime()) && isBefore(date, startOfToday());
                        } catch {
                          return false;
                        }
                      }}
                      className="rounded-md"
                    />
                    {rescheduleDate && !isNaN(rescheduleDate.getTime()) && (
                      <p className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 mt-1">
                        Selected: {safeFormat(rescheduleDate, 'EEEE, dd MMM yyyy')}
                      </p>
                    )}
                  </div>

                  {/* Time Slots & Staff */}
                  <div className="space-y-4 flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="text-xs font-bold text-foreground">Select Time Slot</label>
                        <span className="text-[10px] text-muted-foreground">Red = Booked</span>
                      </div>
                      <div className="grid grid-cols-3 gap-1.5 max-h-[160px] overflow-y-auto p-1 border border-border rounded-lg bg-background scrollbar-thin">
                        {DEFAULT_TIME_SLOTS.map((slot) => {
                          const isSelected = rescheduleTime === slot;
                          const rescheduleDateKey = rescheduleDate && !isNaN(rescheduleDate.getTime()) ? safeFormat(rescheduleDate, 'yyyy-MM-dd') : '';
                          const isBooked = isStaffSlotBooked(
                            appointments,
                            rescheduleEmployeeId || activeAppointment.employeeId,
                            rescheduleDateKey,
                            slot,
                            activeAppointment.id
                          );
                          return (
                            <button
                              key={slot}
                              type="button"
                              disabled={isBooked || isRescheduling}
                              onClick={() => setRescheduleTime(slot)}
                              className={`text-[11px] font-bold py-1.5 px-1 rounded-md transition-all text-center flex flex-col items-center justify-center ${
                                isBooked
                                  ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-300 dark:border-rose-800 opacity-80 cursor-not-allowed'
                                  : isSelected
                                  ? 'bg-indigo-600 text-white shadow-xs cursor-pointer'
                                  : 'bg-muted/60 text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer'
                              }`}
                            >
                              <span>{slot}</span>
                              {isBooked && (
                                <span className="text-[9px] font-semibold text-rose-600 dark:text-rose-400">
                                  Occupied
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      <label className="text-xs font-bold text-foreground mb-1.5 block">Assigned Stylist</label>
                      <Select
                        value={rescheduleEmployeeId || undefined}
                        onValueChange={setRescheduleEmployeeId}
                      >
                        <SelectTrigger className="w-full text-xs h-9 bg-background">
                          <SelectValue placeholder="Select staff member" />
                        </SelectTrigger>
                        <SelectContent>
                          {employees.map((emp) => (
                            <SelectItem key={emp.id} value={emp.id} className="text-xs">
                              {emp.name} ({emp.role})
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <Button
                      type="button"
                      className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs h-9"
                      onClick={handleConfirmReschedule}
                      disabled={isRescheduling || !rescheduleDate || isNaN(rescheduleDate.getTime())}
                    >
                      <CalendarClock className="w-4 h-4 mr-1.5" />
                      {isRescheduling ? 'Rescheduling...' : 'Confirm Reschedule'}
                    </Button>
                  </div>
                </div>
              </TabsContent>

              {/* Sub-tab 2: Book Next Visit */}
              <TabsContent value="book_next" className="mt-4 space-y-4">
                <p className="text-xs text-muted-foreground">
                  Schedule a future salon visit for <strong>{customerDisplayName}</strong> with customized services and preferred stylist.
                </p>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Calendar for Next Date */}
                  <div className="border border-border rounded-xl p-2 bg-background flex flex-col items-center">
                    <Calendar
                      mode="single"
                      selected={nextDate && !isNaN(nextDate.getTime()) ? nextDate : undefined}
                      onSelect={setNextDate}
                      disabled={(date) => {
                        try {
                          return date instanceof Date && !isNaN(date.getTime()) && isBefore(date, startOfToday());
                        } catch {
                          return false;
                        }
                      }}
                      className="rounded-md"
                    />
                    {nextDate && !isNaN(nextDate.getTime()) && (
                      <p className="text-[11px] font-bold text-purple-600 dark:text-purple-400 mt-1">
                        Next Visit: {safeFormat(nextDate, 'EEEE, dd MMM yyyy')}
                      </p>
                    )}
                  </div>

                  {/* Time slots, Staff and Services */}
                  <div className="space-y-3 flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-xs font-bold text-foreground">Preferred Time Slot</label>
                        <span className="text-[10px] text-muted-foreground">Red = Booked</span>
                      </div>
                      <div className="grid grid-cols-3 gap-1 max-h-[110px] overflow-y-auto p-1 border border-border rounded-lg bg-background scrollbar-thin">
                        {DEFAULT_TIME_SLOTS.map((slot) => {
                          const isSelected = nextTime === slot;
                          const nextDateKey = nextDate && !isNaN(nextDate.getTime()) ? safeFormat(nextDate, 'yyyy-MM-dd') : '';
                          const isBooked = isStaffSlotBooked(
                            appointments,
                            nextEmployeeId || activeAppointment.employeeId || '1',
                            nextDateKey,
                            slot
                          );
                          return (
                            <button
                              key={slot}
                              type="button"
                              disabled={isBooked || isBookingNext}
                              onClick={() => setNextTime(slot)}
                              className={`text-[10px] font-bold py-1 px-1 rounded transition-all text-center flex flex-col items-center justify-center ${
                                isBooked
                                  ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-300 dark:border-rose-800 opacity-80 cursor-not-allowed'
                                  : isSelected
                                  ? 'bg-purple-600 text-white shadow-xs cursor-pointer'
                                  : 'bg-muted/60 text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer'
                              }`}
                            >
                              <span>{slot}</span>
                              {isBooked && (
                                <span className="text-[8px] font-semibold text-rose-600 dark:text-rose-400 leading-tight">
                                  Occupied
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      <label className="text-xs font-bold text-foreground mb-1 block">Preferred Stylist</label>
                      <Select
                        value={nextEmployeeId || undefined}
                        onValueChange={setNextEmployeeId}
                      >
                        <SelectTrigger className="w-full text-xs h-8 bg-background">
                          <SelectValue placeholder="Select staff member" />
                        </SelectTrigger>
                        <SelectContent>
                          {employees.map((emp) => (
                            <SelectItem key={emp.id} value={emp.id} className="text-xs">
                              {emp.name} ({emp.role})
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    {/* Dynamic Customizable Service Picker */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-bold text-foreground">
                          Custom Services ({nextSelectedServices.length})
                        </label>
                        <span className="text-[11px] font-bold text-purple-600 dark:text-purple-400">
                          Total: ₹{safePrice(nextTotalEstPrice)} • {nextTotalEstDuration} mins
                        </span>
                      </div>

                      {/* Selected Service Chips with remove button */}
                      <div className="flex flex-wrap gap-1 p-1 bg-muted/30 border border-border rounded-lg min-h-[34px] max-h-[70px] overflow-y-auto scrollbar-thin">
                        {nextSelectedServices.map((srv) => (
                          <span
                            key={srv.id}
                            className="inline-flex items-center gap-1 text-[10px] font-bold bg-purple-100 dark:bg-purple-950/60 text-purple-900 dark:text-purple-200 border border-purple-200 dark:border-purple-800 rounded-md px-2 py-0.5"
                          >
                            <span className="truncate max-w-[110px]">{srv.name} (₹{srv.price})</span>
                            <button
                              type="button"
                              onClick={() => setNextServiceIds(nextServiceIds.filter((id) => id !== srv.id))}
                              className="text-purple-600 hover:text-purple-900 dark:text-purple-400 dark:hover:text-purple-100 cursor-pointer"
                              title="Remove"
                            >
                              <X className="w-2.5 h-2.5" />
                            </button>
                          </span>
                        ))}
                        {nextSelectedServices.length === 0 && (
                          <p className="text-[11px] text-muted-foreground p-1">No services selected.</p>
                        )}
                      </div>

                      {/* Search & Add services dropdown */}
                      <div className="space-y-1">
                        <Input
                          value={serviceSearchQuery}
                          onChange={(e) => setServiceSearchQuery(e.target.value)}
                          placeholder="Search services to add..."
                          className="h-7 text-xs bg-background"
                        />
                        <div className="max-h-[85px] overflow-y-auto border border-border rounded-lg p-1 space-y-0.5 bg-background scrollbar-thin">
                          {services
                            .filter(
                              (s) =>
                                s.isActive !== false &&
                                (s.name.toLowerCase().includes(serviceSearchQuery.toLowerCase()) ||
                                  s.category.toLowerCase().includes(serviceSearchQuery.toLowerCase()))
                            )
                            .slice(0, 15)
                            .map((service) => {
                              const isChecked = nextServiceIds.includes(service.id);
                              return (
                                <label
                                  key={service.id}
                                  className="flex items-center justify-between text-xs p-1 rounded hover:bg-muted/50 cursor-pointer"
                                >
                                  <div className="flex items-center gap-1.5 min-w-0">
                                    <input
                                      type="checkbox"
                                      checked={isChecked}
                                      onChange={(e) => {
                                        if (e.target.checked) {
                                          setNextServiceIds([...nextServiceIds, service.id]);
                                        } else {
                                          setNextServiceIds(nextServiceIds.filter((id) => id !== service.id));
                                        }
                                      }}
                                      className="rounded border-slate-300 text-purple-600 focus:ring-purple-500 h-3.5 w-3.5"
                                    />
                                    <span className="font-medium text-[11px] text-foreground truncate max-w-[130px]">
                                      {service.name}
                                    </span>
                                  </div>
                                  <span className="font-bold text-[10px] text-muted-foreground shrink-0">
                                    ₹{service.price} • {service.duration}m
                                  </span>
                                </label>
                              );
                            })}
                        </div>
                      </div>
                    </div>

                    <Button
                      type="button"
                      className="w-full bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs h-9 cursor-pointer mt-1"
                      onClick={handleConfirmBookNext}
                      disabled={isBookingNext || !nextDate || isNaN(nextDate.getTime()) || nextServiceIds.length === 0}
                    >
                      <CalendarPlus className="w-4 h-4 mr-1.5" />
                      {isBookingNext ? 'Booking...' : `Confirm Next Visit (₹${safePrice(nextTotalEstPrice)})`}
                    </Button>
                  </div>
                </div>
              </TabsContent>
            </Tabs>
          </div>

          {/* Section E: Customer's Appointment History (Last 4 Visits) */}
          <div className="p-4 rounded-xl border border-border bg-card/60 shadow-xs space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                <History className="w-3.5 h-3.5 text-primary" /> Customer Appointment History (Last 4 Visits)
              </h4>
              <span className="text-[11px] text-muted-foreground">
                {previousAppointments.length} past {previousAppointments.length === 1 ? 'visit' : 'visits'} recorded
              </span>
            </div>

            {previousAppointments.length > 0 ? (
              <div className="space-y-2">
                {previousAppointments.map((pastApt) => {
                  const pastStaff = employees.find((e) => e.id === pastApt.employeeId);
                  const pastServices = (pastApt.serviceIds || [])
                    .map((id) => services.find((s) => s.id === id)?.name)
                    .filter(Boolean)
                    .join(', ');

                  const pastFormattedDate = safeFormat(pastApt.date, 'dd MMM yyyy', pastApt.date || '—');

                  return (
                    <div
                      key={pastApt.id}
                      className="p-2.5 rounded-lg border border-border/80 bg-background flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs hover:border-primary/40 transition-colors"
                    >
                      <div className="flex items-center gap-3">
                        <div className="p-2 rounded-md bg-muted/60 text-muted-foreground font-bold text-[11px] shrink-0 text-center min-w-[70px]">
                          <div>{pastFormattedDate}</div>
                          <div className="text-[10px] font-normal text-muted-foreground">{pastApt.time}</div>
                        </div>
                        <div className="min-w-0">
                          <p className="font-bold text-foreground truncate max-w-[220px]" title={pastServices || 'Salon Services'}>
                            {pastServices || 'Salon Services'}
                          </p>
                          <p className="text-[11px] text-muted-foreground truncate">
                            Stylist: <span className="text-foreground font-medium">{pastStaff?.name || 'Assigned Staff'}</span>
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0 pt-1 sm:pt-0 border-t sm:border-0 border-border/40">
                        <span className="font-bold text-foreground">₹{safePrice(pastApt.total)}</span>
                        {renderStatusBadge(pastApt.status)}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="p-6 text-center rounded-lg border border-dashed border-border/80 bg-muted/20 text-xs text-muted-foreground">
                <History className="w-8 h-8 mx-auto text-muted-foreground/40 mb-2" />
                <p className="font-medium text-foreground">No previous appointments found</p>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  This is the first appointment on record for this customer.
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Dialog Footer with Status Change & Actions */}
        <DialogFooter className="p-4 bg-muted/40 border-t border-border/80 shrink-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          {/* Quick status action */}
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground font-medium shrink-0">Status:</span>
            <Select
              value={['scheduled', 'completed', 'cancelled'].includes(activeAppointment.status) ? activeAppointment.status : 'scheduled'}
              onValueChange={(val) => handleStatusChange(val as 'scheduled' | 'completed' | 'cancelled')}
            >
              <SelectTrigger className="w-[140px] h-8 text-xs bg-background font-bold">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="scheduled" className="text-xs font-medium">Scheduled</SelectItem>
                <SelectItem value="completed" className="text-xs font-medium text-emerald-600">Completed</SelectItem>
                <SelectItem value="cancelled" className="text-xs font-medium text-rose-600">Cancelled</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="flex items-center gap-2 justify-end">
            {activeAppointment.status !== 'cancelled' && (
              paymentInfo.isPaid ? (
                <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800 text-xs font-bold shadow-2xs">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span>Payment Completed (₹{safePrice(paymentInfo.paidAmount)})</span>
                </div>
              ) : activeAppointment.date === format(new Date(), 'yyyy-MM-dd') && onPayClick ? (
                <Button
                  type="button"
                  className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs h-8 px-3 cursor-pointer"
                  onClick={() => {
                    onOpenChange(false);
                    onPayClick(activeAppointment);
                  }}
                >
                  <DollarSign className="w-3.5 h-3.5 mr-1" />
                  {paymentInfo.isPartial ? `Pay Balance ₹${safePrice(paymentInfo.pendingAmount)}` : `Pay ₹${safePrice(paymentInfo.pendingAmount)}`}
                </Button>
              ) : (
                <Badge variant="outline" className="text-xs font-bold bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border-amber-300 dark:border-amber-800 px-2.5 py-1">
                  Payment Due on Visit: ₹{safePrice(paymentInfo.pendingAmount)}
                </Badge>
              )
            )}
            <Button
              type="button"
              variant="outline"
              className="text-xs font-bold h-8 cursor-pointer"
              onClick={() => onOpenChange(false)}
            >
              Close
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>

    <MaterialSelectionModal
      open={isMaterialModalOpen}
      onOpenChange={setIsMaterialModalOpen}
      appointmentId={activeAppointment.id}
      customerName={customerDisplayName}
      stylistName={assignedStaff?.name || 'Staff'}
      initialMaterials={activeAppointment.materialsUsed || []}
      initialRevision={activeAppointment.materialsRevision}
      requiresReview={activeAppointment.materialsReviewRequired}
    />

    {/* Direct WhatsApp Messaging & Confirmation Dialog */}
    <Dialog open={isWhatsAppModalOpen} onOpenChange={setIsWhatsAppModalOpen}>
      <DialogContent className="w-[calc(100vw-2rem)] sm:max-w-lg sm:w-full p-0 max-h-[90vh] overflow-y-auto bg-background border-2 border-border shadow-2xl rounded-2xl flex flex-col">
        <DialogHeader className="p-4 bg-muted/40 border-b border-border/80 shrink-0">
          <div className="flex items-center gap-2.5">
            <span className="p-2 rounded-xl bg-[#25D366]/15 text-[#25D366] shrink-0">
              <WhatsAppIcon className="w-5 h-5 fill-current" />
            </span>
            <div>
              <DialogTitle className="text-base font-bold text-foreground flex items-center gap-2">
                Confirm & Message via WhatsApp
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground mt-0.5">
                Send to <strong>{customerDisplayName}</strong> ({customerDisplayPhone})
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="p-4 space-y-3.5">
          {/* Quick Template Switcher */}
          <div>
            <label className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider block mb-1.5">
              Quick Message Templates
            </label>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => handleSelectTemplate('confirmation')}
                className={`text-xs font-semibold px-2.5 py-1 rounded-lg border transition-all ${
                  selectedWhatsAppTemplate === 'confirmation'
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-800 dark:bg-emerald-950/50 dark:border-emerald-800 dark:text-emerald-300'
                    : 'bg-muted/40 border-border text-muted-foreground hover:text-foreground hover:bg-muted'
                }`}
              >
                📌 Booking Confirmation
              </button>
              <button
                type="button"
                onClick={() => handleSelectTemplate('reminder')}
                className={`text-xs font-semibold px-2.5 py-1 rounded-lg border transition-all ${
                  selectedWhatsAppTemplate === 'reminder'
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-800 dark:bg-emerald-950/50 dark:border-emerald-800 dark:text-emerald-300'
                    : 'bg-muted/40 border-border text-muted-foreground hover:text-foreground hover:bg-muted'
                }`}
              >
                ⏰ Reminder
              </button>
              <button
                type="button"
                onClick={() => handleSelectTemplate('thankyou')}
                className={`text-xs font-semibold px-2.5 py-1 rounded-lg border transition-all ${
                  selectedWhatsAppTemplate === 'thankyou'
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-800 dark:bg-emerald-950/50 dark:border-emerald-800 dark:text-emerald-300'
                    : 'bg-muted/40 border-border text-muted-foreground hover:text-foreground hover:bg-muted'
                }`}
              >
                ✨ Thank You
              </button>
              <button
                type="button"
                onClick={() => handleSelectTemplate('cancellation')}
                className={`text-xs font-semibold px-2.5 py-1 rounded-lg border transition-all ${
                  selectedWhatsAppTemplate === 'cancellation'
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-800 dark:bg-emerald-950/50 dark:border-emerald-800 dark:text-emerald-300'
                    : 'bg-muted/40 border-border text-muted-foreground hover:text-foreground hover:bg-muted'
                }`}
              >
                ❌ Cancellation
              </button>
            </div>
          </div>

          {/* Editable Textarea */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-bold text-foreground">
                Message Content (Editable)
              </label>
              <span className="text-[10px] text-muted-foreground">
                {whatsAppMessage.length} characters
              </span>
            </div>
            <Textarea
              rows={5}
              value={whatsAppMessage}
              onChange={(e) => setWhatsAppMessage(e.target.value)}
              placeholder="Type your WhatsApp message..."
              className="text-xs font-medium leading-relaxed bg-background resize-none focus:ring-[#25D366]"
            />
            <p className="text-[10px] text-muted-foreground mt-1">
              You can edit this message freely before opening WhatsApp. It will be prefilled in the chat box ready to send.
            </p>
          </div>

          {/* Appointment Snapshot Info */}
          <div className="p-2.5 rounded-lg border border-border/80 bg-muted/30 text-xs space-y-1">
            <div className="flex items-center justify-between text-muted-foreground text-[11px]">
              <span>Date & Time:</span>
              <strong className="text-foreground">{formattedAppointmentDate} at {activeAppointment.time}</strong>
            </div>
            <div className="flex items-center justify-between text-muted-foreground text-[11px]">
              <span>Service(s):</span>
              <strong className="text-foreground truncate max-w-[240px] text-right">
                {bookedServices.length > 0 ? bookedServices.map((s) => s.name).join(', ') : 'Salon Services'}
              </strong>
            </div>
            {assignedStaff?.name && (
              <div className="flex items-center justify-between text-muted-foreground text-[11px]">
                <span>Assigned Stylist:</span>
                <strong className="text-foreground">{assignedStaff.name}</strong>
              </div>
            )}
          </div>
        </div>

        <DialogFooter className="p-3 bg-muted/30 border-t border-border/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <span className="text-[11px] text-muted-foreground">
            Direct Link: <code className="text-[10px] font-mono bg-muted px-1 py-0.5 rounded">wa.me/{normalizePhoneForWhatsApp(customerDisplayPhone).normalized || '...'}</code>
          </span>
          <div className="flex items-center gap-2 justify-end">
            <Button
              type="button"
              variant="outline"
              className="text-xs font-bold h-8"
              onClick={() => setIsWhatsAppModalOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              className="bg-[#25D366] hover:bg-[#20ba59] text-white font-bold text-xs h-8 px-4 gap-1.5 shadow-sm border-0"
              onClick={handleSendWhatsApp}
            >
              <WhatsAppIcon className="w-4 h-4 fill-current" />
              <span>Open in WhatsApp</span>
              <ExternalLink className="w-3 h-3 ml-0.5 opacity-80" />
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>

    {/* Financial Adjustment Notice Alert Dialog */}
    <AlertDialog open={financialConfirmOpen} onOpenChange={setFinancialConfirmOpen}>
      <AlertDialogContent className="max-w-md">
        <AlertDialogHeader>
          <div className="flex items-center gap-2 text-amber-600 dark:text-amber-400">
            <AlertTriangle className="w-5 h-5 shrink-0" />
            <AlertDialogTitle className="text-base font-bold">
              Review Billing Adjustment
            </AlertDialogTitle>
          </div>
          <AlertDialogDescription className="text-xs text-muted-foreground space-y-2.5 pt-2">
            <p>
              This appointment already has an active payment recorded. Please review the financial difference before applying the updated services:
            </p>
            <div className="p-3 bg-muted/60 rounded-xl border border-border/80 space-y-2 text-xs text-foreground">
              <div className="flex justify-between items-center">
                <span className="text-muted-foreground">Original Total:</span>
                <span className="font-semibold">₹{safePrice(activeAppointment.total)}</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-muted-foreground">Revised Service Total:</span>
                <span className="font-extrabold text-primary">₹{safePrice(pendingSavePayload?.newTotal || 0)}</span>
              </div>
              <div className="flex justify-between items-center border-t border-border/60 pt-1.5">
                <span className="text-muted-foreground">Amount Already Paid:</span>
                <span className="font-bold text-emerald-600 dark:text-emerald-400">
                  ₹{safePrice(paymentInfo.paidAmount)}
                </span>
              </div>
              <div className="flex justify-between items-center border-t border-border/60 pt-1.5 font-bold">
                {Number(pendingSavePayload?.newTotal || 0) > Number(paymentInfo.paidAmount || 0) ? (
                  <>
                    <span className="text-amber-600 dark:text-amber-400">Remaining Balance Due:</span>
                    <span className="text-amber-600 dark:text-amber-400 text-sm">
                      ₹{safePrice(Number(pendingSavePayload?.newTotal || 0) - Number(paymentInfo.paidAmount || 0))}
                    </span>
                  </>
                ) : (
                  <>
                    <span className="text-blue-600 dark:text-blue-400">Customer Credit / Excess Paid:</span>
                    <span className="text-blue-600 dark:text-blue-400 text-sm">
                      ₹{safePrice(Number(paymentInfo.paidAmount || 0) - Number(pendingSavePayload?.newTotal || 0))}
                    </span>
                  </>
                )}
              </div>
            </div>
            <p className="text-[11px] text-muted-foreground leading-relaxed">
              {Number(pendingSavePayload?.newTotal || 0) > Number(paymentInfo.paidAmount || 0)
                ? 'The existing payment record is preserved. The customer will have an updated pending balance for the added services.'
                : 'The existing payment record is preserved. Excess payment is retained as customer store balance/credit.'}
            </p>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter className="gap-2 sm:gap-0">
          <AlertDialogCancel disabled={isSavingServices} className="text-xs font-semibold h-8 cursor-pointer">
            Cancel
          </AlertDialogCancel>
          <AlertDialogAction
            disabled={isSavingServices}
            onClick={() => {
              if (pendingSavePayload) executeSaveServices(pendingSavePayload);
            }}
            className="bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-bold h-8 cursor-pointer"
          >
            {isSavingServices ? 'Saving...' : 'Confirm & Save Changes'}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>

    {/* One-Click Customer Registration Modal */}
    <RegisterCustomerModal
      appointment={activeAppointment}
      open={registerCustomerOpen}
      onOpenChange={setRegisterCustomerOpen}
    />
  </>
  );
}
