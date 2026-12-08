import React, { useState, useEffect, useMemo, useRef } from "react";
import { useNavigate, useSearchParams, useLocation } from "react-router-dom";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { 
  Calendar, 
  Clock, 
  User, 
  Search, 
  Plus, 
  Scissors, 
  Sparkles, 
  Check, 
  SlidersHorizontal, 
  RotateCcw, 
  Pencil, 
  Trash2, 
  CheckCircle2,
  Tag,
  AlertCircle,
  CalendarPlus,
  CalendarDays,
  History,
  Loader2
} from "lucide-react";
import { useSidebarCollapsed, getFloatingBarPositionClasses } from "@/hooks/useSidebarCollapsed";
import { createId as uuidv4 } from '@/services/salonDataService';
import { format } from 'date-fns';
import { StaffAndTimeSelector } from "@/components/StaffAndTimeSelector";
import { useAppointments, Appointment } from "@/contexts/AppointmentsContext";
import { type Customer, useCustomers } from "@/contexts/CustomersContext";
import { AddCustomerButton } from "@/components/AddCustomerButton";
import { useStaff } from '@/contexts/StaffContext';
import { useAttendance } from '@/contexts/AttendanceContext';
import { isStaffMarkedAbsent } from '@/utils/attendanceBooking';
import { useServices, SALON_CATEGORIES, SalonService } from '@/contexts/ServicesContext';
import { useTally, PaymentMethod } from "@/contexts/TallyContext";
import { isStaffSlotBooked, getAppointmentPaymentInfo } from "@/utils/staffAvailability";
import { UpcomingAppointmentsView } from "@/components/appointments/UpcomingAppointmentsView";
import { TodaysAppointmentsView } from "@/components/appointments/TodaysAppointmentsView";
import { AppointmentsHistoryView } from "@/components/appointments/AppointmentsHistoryView";
import { AppointmentDetailsModal } from "@/components/AppointmentDetailsModal";
import { PaymentDialog } from "@/components/PaymentDialog";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext-Loginpage";
import { getActiveShopIdSync, subscribeToActiveShop } from "@/services/salonDataService";
import { supabase } from '@/lib/supabase';
import { stickyOnScrollUpClassName, useStickyOnScrollUp } from "@/hooks/useStickyOnScrollUp";

const DEFAULT_SHOPS: Record<string, string> = {
  '1': 'Shop 1 - Pune',
  '2': 'Shop 2 - Mumbai',
  '3': 'Shop 3 - Bengaluru',
  '4': 'Shop 4 - Hyderabad',
  '5': 'Shop 5 - New Delhi',
  '6': 'Shop 6 - Kolkata',
  '7': 'Shop 7 - Chennai',
};

// Modal Error Boundary to prevent any detail popup crashes from affecting the page
interface ModalErrorBoundaryProps {
  children: React.ReactNode;
  isOpen: boolean;
  onClose: () => void;
}

interface ModalErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

class ModalErrorBoundary extends React.Component<ModalErrorBoundaryProps, ModalErrorBoundaryState> {
  constructor(props: ModalErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): ModalErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error('[AppointmentDetailsModal Error caught by boundary in Booking page]:', error, errorInfo);
  }

  componentDidUpdate(prevProps: ModalErrorBoundaryProps) {
    if (prevProps.isOpen !== this.props.isOpen && this.state.hasError) {
      this.setState({ hasError: false, error: null });
    }
  }

  render() {
    if (this.state.hasError && this.props.isOpen) {
      return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="bg-background border-2 border-rose-300 dark:border-rose-800 rounded-xl max-w-md w-full p-5 shadow-2xl space-y-4">
            <div className="flex items-center gap-2.5 text-rose-600 font-bold text-base">
              <AlertCircle className="w-5 h-5 shrink-0" />
              <span>Unable to Display Appointment</span>
            </div>
            <p className="text-xs text-muted-foreground">
              An unexpected error occurred while rendering the appointment card. The appointments view remains protected and active.
            </p>
            {this.state.error?.message && (
              <div className="p-2.5 bg-rose-50 dark:bg-rose-950/40 rounded-lg text-[11px] font-mono text-rose-700 dark:text-rose-300 overflow-auto max-h-24">
                {this.state.error.message}
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  this.setState({ hasError: false, error: null });
                  this.props.onClose();
                }}
                className="text-xs font-semibold"
              >
                Close
              </Button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function Booking() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const dateQueryParam = searchParams.get('date');
  const tabQueryParam = searchParams.get('tab');

  type BookingTab = 'book' | 'today' | 'upcoming' | 'history';

  const [activeTab, setActiveTab] = useState<BookingTab>(() => {
    if (tabQueryParam === 'today' || tabQueryParam === 'upcoming' || tabQueryParam === 'history') {
      return tabQueryParam;
    }
    return 'book';
  });

  // Sync tab state when URL changes
  useEffect(() => {
    if (tabQueryParam === 'today' || tabQueryParam === 'upcoming' || tabQueryParam === 'history' || tabQueryParam === 'book') {
      if (tabQueryParam !== activeTab) {
        setActiveTab(tabQueryParam as BookingTab);
      }
    }
  }, [tabQueryParam]);

  const handleTabChange = (newTab: BookingTab) => {
    setActiveTab(newTab);
    const newParams = new URLSearchParams(searchParams);
    newParams.set('tab', newTab);
    setSearchParams(newParams);
  };

  const { sentinelRef: appointmentTabsSentinelRef, isStuck: appointmentTabsStuck, isVisible: appointmentTabsVisible } = useStickyOnScrollUp();

  const { user } = useAuth();
  const location = useLocation();
  const isStaff = user?.role === 'STAFF' || (typeof window !== 'undefined' && window.location.pathname.startsWith('/staff'));
  const isManager = !isStaff && (user?.role === 'MANAGER' || (typeof window !== 'undefined' && window.location.pathname.startsWith('/manager')));
  const isAdmin = !isStaff && !isManager;
  const currentStaffId = isStaff ? user?.staffId || null : null;
  const currentStaffName = isStaff ? user?.staffName || null : null;

  const { appointments, addAppointment, updateAppointment, adjustFinalPrice, selectedCustomerId, setSelectedCustomerId } = useAppointments();
  const { customers, addCustomer, checkDuplicateCustomer, addPendingAmount, refreshCustomers } = useCustomers();
  const { employees } = useStaff();
  const { records: attendanceRecords } = useAttendance();
  const { tallyItems, collectAppointmentPayment } = useTally();
  const { 
    services, 
    addService, 
    updateService, 
    deleteService, 
    toggleServiceStatus, 
    resetToDefaultServices 
  } = useServices();
  
  const [selectedEmployee, setSelectedEmployee] = useState<string | null>(() => {
    return (isStaff && currentStaffId) ? currentStaffId : null;
  });
  const [selectedServices, setSelectedServices] = useState<string[]>([]);
  const [selectedTime, setSelectedTime] = useState<string | null>(null);
  const [selectedDate, setSelectedDate] = useState<Date>(() => {
    if (dateQueryParam) {
      const parsed = new Date(`${dateQueryParam}T00:00:00`);
      if (!isNaN(parsed.getTime())) return parsed;
    }
    return new Date();
  });
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(
    selectedCustomerId ? customers.find(c => c.id === selectedCustomerId) || null : null
  );
  const [customerSearch, setCustomerSearch] = useState("");
  const [serviceSearch, setServiceSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("All");

  // Admin Service Management Modal State
  const [isManageServicesOpen, setIsManageServicesOpen] = useState(false);
  const [isAddServiceOpen, setIsAddServiceOpen] = useState(false);
  const [editingService, setEditingService] = useState<SalonService | null>(null);
  const [newServiceForm, setNewServiceForm] = useState({
    name: '',
    genderApplicable: '' as 'Men' | 'Women' | '',
    category: 'Hair Services',
    price: 300,
    duration: 30,
    description: ''
  });
  
  const [activeShopNum, setActiveShopNum] = useState<number>(() => getActiveShopIdSync() || 1);

  useEffect(() => {
    return subscribeToActiveShop((newId) => {
      setActiveShopNum(newId);
    });
  }, []);

  const currentStaffShopId = String(user?.shopId || activeShopNum || '1');
  const targetShopId = isStaff
    ? currentStaffShopId
    : isManager
      ? String(user?.shopId || activeShopNum || '2')
      : String(activeShopNum || user?.shopId || '1');

  const previousBookingShop = useRef(targetShopId);
  useEffect(() => {
    if (previousBookingShop.current === targetShopId) return;
    previousBookingShop.current = targetShopId;
    setSelectedCustomerId(null);
    setSelectedCustomer(null);
    setSelectedEmployee(isStaff ? currentStaffId : null);
    setSelectedServices([]);
    setSelectedTime(null);
    setCustomerSearch('');
    setStep(1);
  }, [targetShopId, isStaff, currentStaffId, setSelectedCustomerId]);

  // Update selectedCustomer when selectedCustomerId changes
  useEffect(() => {
    if (selectedCustomerId) {
      const customer = customers.find(c => c.id === selectedCustomerId);
      if (customer) {
        if (String(customer.shopId) !== targetShopId) {
          setSelectedCustomerId(null);
          setSelectedCustomer(null);
          return;
        }
        setSelectedCustomer(customer);
      }
    }
  }, [selectedCustomerId, customers, isStaff, isManager, targetShopId]);

  // Ensure staff member's own staffId is always locked if user role is STAFF
  useEffect(() => {
    if (isStaff && currentStaffId && selectedEmployee !== currentStaffId) {
      setSelectedEmployee(currentStaffId);
    }
  }, [isStaff, currentStaffId, selectedEmployee]);

  // Update selectedDate if date query param changes in URL
  useEffect(() => {
    if (dateQueryParam) {
      const parsed = new Date(`${dateQueryParam}T00:00:00`);
      if (!isNaN(parsed.getTime())) {
        setSelectedDate(parsed);
      }
    }
  }, [dateQueryParam]);
  
  const availableCustomers = useMemo(() => customers.filter(
    customer => String(customer.shopId) === targetShopId,
  ), [customers, targetShopId]);

  const filteredCustomers = availableCustomers.filter(customer => 
    customer.name.toLowerCase().includes(customerSearch.toLowerCase()) ||
    customer.phone.includes(customerSearch)
  );

  // Active salon services (excluding inactive ones for public/booking catalog)
  const activeServices = useMemo(() => {
    return services.filter(s => s.isActive !== false);
  }, [services]);

  // Filtered by selected category and search term
  const displayServices = useMemo(() => {
    return activeServices.filter(service => {
      const matchesCategory = selectedCategory === "All" || service.category === selectedCategory;
      const matchesSearch = 
        service.name.toLowerCase().includes(serviceSearch.toLowerCase()) ||
        (service.description && service.description.toLowerCase().includes(serviceSearch.toLowerCase())) ||
        service.category.toLowerCase().includes(serviceSearch.toLowerCase());
      return matchesCategory && matchesSearch;
    });
  }, [activeServices, selectedCategory, serviceSearch]);

  const isSidebarCollapsed = useSidebarCollapsed();
  const [isServicesDialogOpen, setIsServicesDialogOpen] = useState(false);
  const [isCustomerDialogOpen, setIsCustomerDialogOpen] = useState(false);
  const [step, setStep] = useState(1);
  const [isBooking, setIsBooking] = useState(false);

  const steps = [
    { number: 1, title: "Select Services" },
    { number: 2, title: "Staff & Time" },
    { number: 3, title: "Confirm" }
  ];

  const selectedEmployeeData = selectedEmployee 
    ? employees.find(e => e.id === selectedEmployee)
    : null;

  const selectedServicesData = services.filter(s => selectedServices.includes(s.id));
  const totalDuration = selectedServicesData.reduce((acc, service) => acc + (Number(service.duration) || 0), 0);
  const totalPrice = selectedServicesData.reduce((acc, service) => acc + (Number(service.price) || 0), 0);

  const handleServiceToggle = (serviceId: string) => {
    setSelectedServices(prev => 
      prev.includes(serviceId) 
        ? prev.filter(id => id !== serviceId)
        : [...prev, serviceId]
    );
  };

  const formatPrice = (price: number | undefined | null) => {
    const validPrice = typeof price === 'number' && !isNaN(price) ? price : 0;
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 0
    }).format(validPrice);
  };

  const formatDuration = (minutes: number | undefined | null) => {
    const m = typeof minutes === 'number' && !isNaN(minutes) ? minutes : 0;
    if (m < 60) return `${m} min`;
    const hrs = Math.floor(m / 60);
    const rem = m % 60;
    return rem > 0 ? `${hrs}h ${rem}m` : `${hrs} hr${hrs > 1 ? 's' : ''}`;
  };
  
  const formatPhoneNumber = (phone: string) => {
    return phone.replace(/(\d{2})(\d{5})(\d{5})/, '+$1 $2 $3');
  };

  const handleBooking = async () => {
    if (isBooking) return;

    if (!selectedEmployeeData || !selectedCustomer || !selectedTime || selectedServices.length === 0) {
      toast.error('Please complete all required fields (customer, staff, time, and at least one service)');
      return;
    }
    if (isStaff && selectedEmployeeData.id !== currentStaffId) {
      toast.error('Staff bookings must be assigned to your own account.');
      return;
    }
    if (String(selectedEmployeeData.shopId) !== targetShopId) {
      toast.error('The selected staff member does not belong to your branch.');
      return;
    }

    if (selectedCustomer.shopId && String(selectedCustomer.shopId) !== targetShopId) {
      toast.error('Unauthorized: Customer does not belong to your assigned branch.');
      return;
    }

    const dateStr = format(selectedDate, 'yyyy-MM-dd');
    const { data: latestAbsence, error: absenceError } = await supabase
      .from('staff_attendance')
      .select('id')
      .eq('staff_id', selectedEmployeeData.id)
      .eq('shop_id', targetShopId)
      .eq('date', dateStr)
      .eq('status', 'ABSENT')
      .limit(1);
    if (absenceError || (latestAbsence?.length ?? 0) > 0 || isStaffMarkedAbsent(attendanceRecords, selectedEmployeeData.id, dateStr, targetShopId)) {
      toast.error(absenceError ? 'Could not verify staff attendance. Please try again.' : `${selectedEmployeeData.name} is absent on the selected date.`);
      return;
    }
    if (isStaffSlotBooked(appointments, selectedEmployeeData.id, dateStr, selectedTime)) {
      toast.error(
        `${selectedEmployeeData.name} is already booked at ${selectedTime} on ${format(selectedDate, 'PPP')}. Please choose another time slot or stylist.`
      );
      return;
    }

    setIsBooking(true);
    
    try {
      // A walk-in starts as a temporary selection. Persist it to this branch
      // before booking so it remains available in the customer picker later.
      const bookingCustomer = selectedCustomer.id === 'walk-in'
        ? (await checkDuplicateCustomer(selectedCustomer.phone, null, targetShopId)) || await addCustomer({
            name: selectedCustomer.name,
            phone: selectedCustomer.phone,
            email: '',
            gender: selectedCustomer.gender,
            preferredServices: [],
            photo: '',
            shopId: targetShopId,
            visitCount: 0,
          })
        : selectedCustomer;
      const newAppointment = {
        id: uuidv4(),
        customerId: bookingCustomer.id,
        customerName: bookingCustomer.name,
        phone: bookingCustomer.phone,
        employeeId: selectedEmployeeData.id,
        employeeName: selectedEmployeeData.name,
        serviceIds: selectedServices,
        date: format(selectedDate, 'yyyy-MM-dd'),
        time: selectedTime,
        status: 'scheduled' as const,
        total: totalPrice,
        notes: `Salon services: ${selectedServicesData.map(s => s.name).join(', ')} (${totalDuration} mins)`,
        bookingMode: 'offline' as const,
        shopId: targetShopId
      };

      // Add the new appointment to the context and await real database persistence
      await addAppointment(newAppointment);
      
      toast.success(
        `Booking confirmed for ${selectedCustomer.name} with ${selectedEmployeeData.name} on ${format(selectedDate, 'PPP')} at ${selectedTime}! Total: ${formatPrice(totalPrice)}`
      );
      
      // Reset form and context
      setSelectedCustomer(null);
      setSelectedCustomerId(null);
      setSelectedServices([]);
      setSelectedEmployee(currentStaffId);
      setSelectedTime(null);
      setStep(1);
      const isBookedForToday = format(selectedDate, 'yyyy-MM-dd') === format(new Date(), 'yyyy-MM-dd');
      handleTabChange(isBookedForToday ? 'today' : 'upcoming');
    } catch (error) {
      console.error('Error creating booking:', error);
      const errorMsg = error instanceof Error ? error.message : 'Failed to create booking. Please try again.';
      toast.error(errorMsg);
    } finally {
      setIsBooking(false);
    }
  };

  const handleSaveNewService = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newServiceForm.name.trim()) {
      toast.error('Please enter a service name');
      return;
    }
    if (!newServiceForm.genderApplicable) {
      toast.error('Choose Men or Women for this service.');
      return;
    }
    await addService({
      name: newServiceForm.name.trim(),
      genderApplicable: newServiceForm.genderApplicable,
      category: newServiceForm.category,
      price: Number(newServiceForm.price) || 200,
      duration: Number(newServiceForm.duration) || 30,
      description: newServiceForm.description.trim() || 'Professional salon service',
      isActive: true
    });
    setNewServiceForm({
      name: '',
      genderApplicable: '',
      category: 'Hair Services',
      price: 300,
      duration: 30,
      description: ''
    });
    setIsAddServiceOpen(false);
    toast.success('Salon service added successfully');
  };

  const handleUpdateService = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingService) return;
    await updateService(editingService.id, {
      name: editingService.name,
      category: editingService.category,
      price: Number(editingService.price) || 0,
      duration: Number(editingService.duration) || 0,
      description: editingService.description
    });
    setEditingService(null);
    toast.success('Service updated successfully');
  };

  const handleResetCatalog = () => {
    if (window.confirm('Reset all services to the official default salon catalog? Custom services and modified prices will be restored.')) {
      resetToDefaultServices();
      setSelectedServices([]);
      toast.success('Service catalog restored to default salon services');
    }
  };

  // Counts for top navigation badges
  const todayStr = useMemo(() => format(new Date(), 'yyyy-MM-dd'), []);

  const isStaffApt = (apt: Appointment) => {
    if (!isStaff) return true;
    const matchId = currentStaffId && String(apt.employeeId || '').toLowerCase() === String(currentStaffId).toLowerCase();
    const matchName = currentStaffName && String(apt.employeeId || '').toLowerCase() === String(currentStaffName).toLowerCase();
    return Boolean(matchId || matchName);
  };

  const todayCount = useMemo(() => {
    return (appointments || []).filter((apt) => 
      apt && apt.status !== 'cancelled' && (apt.date || '') === todayStr && isStaffApt(apt)
    ).length;
  }, [appointments, todayStr, isStaff, currentStaffId, currentStaffName]);

  const upcomingCount = useMemo(() => {
    return (appointments || []).filter((apt) => 
      apt && apt.status !== 'cancelled' && apt.status !== 'completed' && (apt.date || '') > todayStr && isStaffApt(apt)
    ).length;
  }, [appointments, todayStr, isStaff, currentStaffId, currentStaffName]);

  const historyCount = useMemo(() => {
    return (appointments || []).filter((apt) => 
      apt && (apt.status === 'completed' || apt.status === 'cancelled' || (apt.date || '') < todayStr) && isStaffApt(apt)
    ).length;
  }, [appointments, todayStr, isStaff, currentStaffId, currentStaffName]);

  // Shared modals state (Details & Payment)
  const [detailsModalOpen, setDetailsModalOpen] = useState(false);
  const [detailsAppointment, setDetailsAppointment] = useState<Appointment | null>(null);

  const [paymentDialogOpen, setPaymentDialogOpen] = useState(false);
  const [selectedPaymentAppointment, setSelectedPaymentAppointment] = useState<{
    id: string;
    customerName: string;
    customerPhone: string;
    amount: number;
  } | null>(null);

  const activeDetailsAppointment = useMemo(() => {
    if (!detailsAppointment) return null;
    return appointments.find((a) => a.id === detailsAppointment.id) || detailsAppointment;
  }, [appointments, detailsAppointment]);

  const handleOpenDetails = (apt: Appointment) => {
    setDetailsAppointment(apt);
    setDetailsModalOpen(true);
  };

  const handleOpenPay = (apt: Appointment) => {
    const customer = customers.find((c) => c.id === apt.customerId);
    const customerName = customer?.name || apt.notes?.match(/Public Booking:\s*([^(]+)/)?.[1]?.trim() || 'Customer';
    const customerPhone = customer?.phone || apt.notes?.match(/\(([^)]+)\)/)?.[1]?.trim() || '';
    const paymentInfo = getAppointmentPaymentInfo(apt, tallyItems);
    setSelectedPaymentAppointment({
      id: apt.id,
      customerName,
      customerPhone,
      amount: paymentInfo.pendingAmount > 0 ? paymentInfo.pendingAmount : (apt.total || 0)
    });
    setPaymentDialogOpen(true);
  };

  return (
    <div className="min-w-0 max-w-7xl mx-auto space-y-6 pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight flex items-center gap-2">
            <Scissors className="h-7 w-7 text-amber-500" />
            {activeTab === 'book' && 'Book Salon Appointment'}
            {activeTab === 'today' && "Today's Appointments"}
            {activeTab === 'upcoming' && 'Upcoming Appointments'}
            {activeTab === 'history' && 'Appointments History'}
          </h1>
          <p className="text-muted-foreground text-xs sm:text-sm mt-1">
            {activeTab === 'book' && 'Select specialized salon services, allocate professional stylists, and schedule appointments.'}
            {activeTab === 'today' && "Track today's live client schedule, monitor stylist allocations, and manage real-time appointments."}
            {activeTab === 'upcoming' && 'View upcoming schedule, manage customer visits, initiate calls/WhatsApp, and reschedule.'}
            {activeTab === 'history' && 'Browse past, completed, and cancelled client records with full audit trail and receipts.'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {activeTab === 'book' ? (
            isAdmin && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setIsManageServicesOpen(true)}
                className="border-2 border-slate-300 dark:border-slate-700 text-xs font-semibold h-9 gap-1.5 hover:border-amber-500"
              >
                <SlidersHorizontal className="h-3.5 w-3.5 text-amber-500" />
                Manage Services ({services.length})
              </Button>
            )
          ) : (
            <Button
              size="sm"
              onClick={() => handleTabChange('book')}
              className="bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-bold h-9 gap-1.5 shadow-sm"
            >
              <CalendarPlus className="h-4 w-4" />
              Book New Appointment
            </Button>
          )}
        </div>
      </div>

      {/* Top-Level Segmented Navigation Tabs */}
      <div ref={appointmentTabsSentinelRef} className="h-0 w-full pointer-events-none" aria-hidden="true" />
      <div
        className={cn(
          stickyOnScrollUpClassName(appointmentTabsStuck, appointmentTabsVisible),
          "bg-card/95 backdrop-blur-md border-2 border-slate-300 dark:border-slate-700 rounded-2xl p-1 md:p-1.5 shadow-sm max-w-full overflow-hidden",
          appointmentTabsStuck && "shadow-lg border-amber-500/30"
        )}
        style={{ top: 'var(--app-header-height, 56px)' }}
      >
        <div className="grid grid-cols-4 gap-0.5 xs:gap-1 md:gap-1.5 max-w-full overflow-x-auto no-scrollbar">
          {/* Tab 1: Book Appointment */}
          <button
            type="button"
            onClick={() => handleTabChange('book')}
            className={cn(
              "flex items-center justify-center gap-0.5 xs:gap-1 md:gap-2 px-1 md:px-3 py-2 md:py-2.5 rounded-xl text-[10px] xs:text-[11px] md:text-sm font-bold transition-all duration-200 cursor-pointer min-w-0 select-none",
              activeTab === 'book'
                ? "bg-amber-500 text-slate-950 shadow-md ring-2 ring-amber-500/20"
                : "text-muted-foreground hover:text-foreground hover:bg-muted/60"
            )}
            aria-label="Book Appointment"
          >
            <CalendarPlus className="w-3.5 h-3.5 md:w-4 md:h-4 shrink-0 hidden xs:inline-block md:inline-block" />
            <span className="truncate">
              <span className="md:hidden">Book</span>
              <span className="hidden md:inline">Book Appointment</span>
            </span>
          </button>

          {/* Tab 2: Today's Appointments */}
          <button
            type="button"
            onClick={() => handleTabChange('today')}
            className={cn(
              "flex items-center justify-center gap-0.5 xs:gap-1 md:gap-2 px-1 md:px-3 py-2 md:py-2.5 rounded-xl text-[10px] xs:text-[11px] md:text-sm font-bold transition-all duration-200 cursor-pointer min-w-0 select-none",
              activeTab === 'today'
                ? "bg-amber-500 text-slate-950 shadow-md ring-2 ring-amber-500/20"
                : "text-muted-foreground hover:text-foreground hover:bg-muted/60"
            )}
            aria-label="Today's Appointments"
          >
            <Clock className="w-3.5 h-3.5 md:w-4 md:h-4 shrink-0 hidden xs:inline-block md:inline-block" />
            <span className="truncate">
              <span className="md:hidden">Today</span>
              <span className="hidden md:inline">Todays</span>
            </span>
            <Badge
              variant="secondary"
              className={cn(
                "ml-0.5 text-[8px] md:text-[10px] font-extrabold px-1 md:px-1.5 py-0 rounded-full shrink-0",
                activeTab === 'today'
                  ? "bg-slate-950 text-amber-400 border border-slate-800"
                  : "bg-muted text-muted-foreground border border-border"
              )}
            >
              {todayCount}
            </Badge>
          </button>

          {/* Tab 3: Upcoming Appointments */}
          <button
            type="button"
            onClick={() => handleTabChange('upcoming')}
            className={cn(
              "flex items-center justify-center gap-0.5 xs:gap-1 md:gap-2 px-1 md:px-3 py-2 md:py-2.5 rounded-xl text-[10px] xs:text-[11px] md:text-sm font-bold transition-all duration-200 cursor-pointer min-w-0 select-none",
              activeTab === 'upcoming'
                ? "bg-amber-500 text-slate-950 shadow-md ring-2 ring-amber-500/20"
                : "text-muted-foreground hover:text-foreground hover:bg-muted/60"
            )}
            aria-label="Upcoming Appointments"
          >
            <CalendarDays className="w-3.5 h-3.5 md:w-4 md:h-4 shrink-0 hidden xs:inline-block md:inline-block" />
            <span className="truncate">
              <span className="md:hidden">Upcoming</span>
              <span className="hidden md:inline">Upcoming</span>
            </span>
            <Badge
              variant="secondary"
              className={cn(
                "ml-0.5 text-[8px] md:text-[10px] font-extrabold px-1 md:px-1.5 py-0 rounded-full shrink-0",
                activeTab === 'upcoming'
                  ? "bg-slate-950 text-amber-400 border border-slate-800"
                  : "bg-muted text-muted-foreground border border-border"
              )}
            >
              {upcomingCount}
            </Badge>
          </button>

          {/* Tab 4: Appointments History */}
          <button
            type="button"
            onClick={() => handleTabChange('history')}
            className={cn(
              "flex items-center justify-center gap-0.5 xs:gap-1 md:gap-2 px-1 md:px-3 py-2 md:py-2.5 rounded-xl text-[10px] xs:text-[11px] md:text-sm font-bold transition-all duration-200 cursor-pointer min-w-0 select-none",
              activeTab === 'history'
                ? "bg-amber-500 text-slate-950 shadow-md ring-2 ring-amber-500/20"
                : "text-muted-foreground hover:text-foreground hover:bg-muted/60"
            )}
            aria-label="Appointments History"
          >
            <History className="w-3.5 h-3.5 md:w-4 md:h-4 shrink-0 hidden xs:inline-block md:inline-block" />
            <span className="truncate">
              <span className="md:hidden">History</span>
              <span className="hidden md:inline">History</span>
            </span>
            <Badge
              variant="secondary"
              className={cn(
                "ml-0.5 text-[8px] md:text-[10px] font-extrabold px-1 md:px-1.5 py-0 rounded-full shrink-0",
                activeTab === 'history'
                  ? "bg-slate-950 text-amber-400 border border-slate-800"
                  : "bg-muted text-muted-foreground border border-border"
              )}
            >
              {historyCount}
            </Badge>
          </button>
        </div>
      </div>

      {/* TAB 1: BOOK APPOINTMENT CONTENT */}
      {activeTab === 'book' && (
        <>
          {/* Steps Indicator */}
          <div className="flex items-center justify-center space-x-1 sm:space-x-4 mb-6">
            {steps.map((stepItem) => (
              <div key={stepItem.number} className="flex items-center">
                <div className={`w-7 h-7 sm:w-8 sm:h-8 rounded-full flex items-center justify-center text-xs sm:text-sm font-bold transition-all ${
                  step >= stepItem.number 
                    ? 'bg-amber-500 text-slate-950 shadow-md ring-2 ring-amber-500/30' 
                    : 'bg-muted text-muted-foreground'
                }`}>
                  {stepItem.number}
                </div>
                <span className={`ml-1.5 sm:ml-2 text-xs sm:text-sm font-bold ${
                  step >= stepItem.number ? 'text-foreground' : 'text-muted-foreground'
                }`}>
                  <span className="hidden xs:inline">{stepItem.title}</span>
                  <span className="xs:hidden">{step === stepItem.number ? stepItem.title.split(' ')[0] : ''}</span>
                </span>
                {stepItem.number < 3 && (
                  <div className={`w-3 sm:w-12 h-0.5 mx-1.5 sm:mx-4 ${
                    step > stepItem.number ? 'bg-amber-500' : 'bg-muted'
                  }`} />
                )}
              </div>
            ))}
          </div>

      {/* Step 1: Select Services */}
      {step === 1 && (
        <div className="space-y-6">
          <Card className="bg-card border-2 border-slate-300 dark:border-slate-700 shadow-md">
            <CardHeader className="pb-4 border-b-2 border-slate-300 dark:border-slate-700">
              <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
                <div>
                  <CardTitle className="text-lg font-extrabold flex items-center gap-2">
                    <Sparkles className="h-5 w-5 text-amber-500" />
                    Salon Services Catalog
                  </CardTitle>
                  <CardDescription className="text-xs text-muted-foreground mt-0.5">
                    Browse hair, skin, grooming, manicure/pedicure, and bridal packages with exact pricing and durations
                  </CardDescription>
                </div>

                {/* Search Box */}
                <div className="relative w-full md:w-72">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    placeholder="Search salon services..."
                    value={serviceSearch}
                    onChange={(e) => setServiceSearch(e.target.value)}
                    className="pl-9 text-xs h-9 border-2 border-slate-300 dark:border-slate-700 rounded-xl"
                  />
                  {serviceSearch && (
                    <button 
                      onClick={() => setServiceSearch('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-muted-foreground hover:text-foreground"
                    >
                      ×
                    </button>
                  )}
                </div>
              </div>

              {/* Category Filter Pills */}
              <div className="flex items-center gap-2 overflow-x-auto pt-3 pb-1 no-scrollbar">
                {SALON_CATEGORIES.map((category) => {
                  const count = category === 'All' 
                    ? activeServices.length 
                    : activeServices.filter(s => s.category === category).length;
                  const isSelected = selectedCategory === category;

                  return (
                    <button
                      key={category}
                      onClick={() => setSelectedCategory(category)}
                      className={`px-3 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-all border ${
                        isSelected
                          ? 'bg-amber-500 text-slate-950 border-amber-500 shadow-sm'
                          : 'bg-muted/50 hover:bg-muted text-muted-foreground hover:text-foreground border-slate-300 dark:border-slate-700'
                      }`}
                    >
                      {category} <span className="opacity-75 text-[11px]">({count})</span>
                    </button>
                  );
                })}
              </div>
            </CardHeader>

            <CardContent className={cn("pt-5", selectedServices.length > 0 ? "pb-36 sm:pb-40 md:pb-36" : "")}>
              {displayServices.length === 0 ? (
                <div className="text-center py-12 border-2 border-dashed border-slate-300 dark:border-slate-700 rounded-2xl">
                  <AlertCircle className="h-10 w-10 text-muted-foreground mx-auto mb-3 opacity-50" />
                  <h3 className="font-bold text-sm">No services found</h3>
                  <p className="text-xs text-muted-foreground mt-1">
                    Try searching with another term or switch categories.
                  </p>
                  <Button 
                    variant="outline" 
                    size="sm" 
                    className="mt-4 text-xs font-semibold"
                    onClick={() => { setSelectedCategory('All'); setServiceSearch(''); }}
                  >
                    Clear Filters
                  </Button>
                </div>
              ) : (
                <div className="grid grid-cols-2 md:grid-cols-2 lg:grid-cols-3 gap-2 sm:gap-3.5">
                  {displayServices.map((service) => {
                    const isSelected = selectedServices.includes(service.id);

                    return (
                      <div
                        key={service.id}
                        onClick={() => handleServiceToggle(service.id)}
                        className={`p-2.5 sm:p-4 rounded-xl sm:rounded-2xl border-2 cursor-pointer transition-all flex flex-col justify-between relative group ${
                          isSelected
                            ? 'border-amber-500 bg-amber-500/10 shadow-md ring-1 ring-amber-500/30'
                            : 'border-slate-300 dark:border-slate-700 hover:border-amber-500/60 hover:shadow-sm bg-card'
                        }`}
                      >
                        <div>
                          <div className="flex items-start justify-between gap-1.5 sm:gap-2">
                            <h3 className="font-bold text-xs sm:text-sm text-foreground group-hover:text-amber-500 transition-colors line-clamp-2 leading-snug">
                              {service.name}
                            </h3>
                            <div className={`w-4 h-4 sm:w-5 sm:h-5 rounded-md flex items-center justify-center shrink-0 transition-colors ${
                              isSelected 
                                ? 'bg-amber-500 text-slate-950 font-bold' 
                                : 'border border-slate-400 dark:border-slate-600'
                            }`}>
                              {isSelected && <Check className="h-3 w-3 sm:h-3.5 sm:w-3.5 stroke-[3]" />}
                            </div>
                          </div>

                          <div className="flex items-center gap-1 sm:gap-1.5 mt-1 sm:mt-1.5">
                            <Badge variant="outline" className="text-[9px] sm:text-[10px] px-1 sm:px-1.5 py-0 font-medium text-muted-foreground border-slate-300 dark:border-slate-700 truncate max-w-full">
                              {service.category}
                            </Badge>
                          </div>

                          <p className="text-[11px] sm:text-xs text-muted-foreground mt-1 sm:mt-2 line-clamp-2 leading-relaxed">
                            {service.description || 'Professional salon treatment tailored for you.'}
                          </p>
                        </div>

                        <div className="flex items-center justify-between mt-2.5 sm:mt-4 pt-2 sm:pt-3 border-t border-slate-200 dark:border-slate-800">
                          <div className="flex items-center text-[10px] sm:text-xs font-semibold text-muted-foreground">
                            <Clock className="h-3 w-3 sm:h-3.5 sm:w-3.5 mr-0.5 sm:mr-1 text-amber-500 shrink-0" />
                            <span>{formatDuration(service.duration)}</span>
                          </div>
                          <div className="flex flex-col items-end">
                            <span className="font-extrabold text-xs sm:text-base text-amber-500">
                              {service.priceType === 'range' && service.priceMax
                                ? `${formatPrice(service.price)} – ${formatPrice(service.priceMax)}`
                                : service.priceType === 'starting'
                                  ? `From ${formatPrice(service.price)}`
                                  : formatPrice(service.price)}
                            </span>
                            {service.priceNotes && (
                              <span className="text-[9px] sm:text-[10px] text-muted-foreground italic line-clamp-1">
                                {service.priceNotes}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
              
              {/* Selected Services Desktop Popped-Up Bottom Bar (Large Screens View >= 768px) */}
              {selectedServices.length > 0 && (
                <div
                  className={cn(
                    "hidden md:flex fixed bottom-5 z-40",
                    getFloatingBarPositionClasses(isSidebarCollapsed),
                    "bg-slate-950/95 dark:bg-slate-950/95 backdrop-blur-md border-2 border-amber-500 rounded-2xl p-3.5 sm:p-4 shadow-2xl text-white items-center justify-between gap-4 animate-in slide-in-from-bottom duration-300 transition-all"
                  )}
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="h-10 w-10 rounded-xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center shrink-0 text-amber-400">
                      <CheckCircle2 className="h-5 w-5" />
                    </div>

                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-extrabold text-sm md:text-base text-white whitespace-nowrap">
                          {selectedServices.length} Service{selectedServices.length > 1 ? 's' : ''} Selected
                        </span>
                        <span className="text-slate-500">•</span>
                        <span className="text-amber-400 font-bold text-xs whitespace-nowrap">
                          {formatDuration(totalDuration)}
                        </span>
                      </div>

                      <div className="flex items-center gap-2 mt-1">
                        <span className="text-xs text-slate-300 line-clamp-1 max-w-xs xl:max-w-md hidden sm:inline">
                          {selectedServicesData.map(s => s.name).join(', ')}
                        </span>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => setIsServicesDialogOpen(true)}
                          className="h-6 px-2 text-[11px] font-semibold bg-slate-800/90 hover:bg-slate-800 text-amber-300 border-amber-500/40 rounded-lg cursor-pointer shrink-0"
                        >
                          View List ({selectedServices.length}) ▾
                        </Button>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-4 shrink-0">
                    <div className="text-right">
                      <div className="text-[11px] text-slate-400 font-semibold uppercase tracking-wider">Total Cost</div>
                      <div className="text-xl md:text-2xl font-black text-amber-400">
                        {formatPrice(totalPrice)}
                      </div>
                    </div>

                    <Button
                      type="button"
                      onClick={() => setStep(2)}
                      className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-black px-6 h-11 text-xs sm:text-sm shadow-lg shadow-amber-500/25 rounded-xl cursor-pointer transition-transform active:scale-95"
                    >
                      Next: Staff & Time →
                    </Button>
                  </div>
                </div>
              )}

              {/* Selected Services Pop-Up Dialog */}
              <Dialog open={isServicesDialogOpen} onOpenChange={setIsServicesDialogOpen}>
                <DialogContent className="w-[calc(100vw-2rem)] sm:max-w-lg max-h-[85vh] flex flex-col border-2 border-amber-500/60 bg-slate-950 text-white p-4 sm:p-6 rounded-2xl shadow-2xl">
                  <DialogHeader className="pb-3 border-b border-slate-800">
                    <DialogTitle className="font-extrabold text-base sm:text-lg flex items-center justify-between text-white">
                      <span className="flex items-center gap-2">
                        <Sparkles className="h-5 w-5 text-amber-400" />
                        Selected Services ({selectedServices.length})
                      </span>
                      <span className="text-amber-400 font-black text-base">{formatPrice(totalPrice)}</span>
                    </DialogTitle>
                    <DialogDescription className="text-xs text-slate-400">
                      Total duration: {formatDuration(totalDuration)}. Click the remove icon to unselect any service.
                    </DialogDescription>
                  </DialogHeader>

                  <div className="flex-1 overflow-y-auto space-y-2 py-3 pr-1 scrollbar-thin">
                    {selectedServicesData.map((svc) => (
                      <div
                        key={svc.id}
                        className="flex items-center justify-between p-3 rounded-xl bg-slate-900 border border-slate-800 hover:border-slate-700 transition-colors"
                      >
                        <div className="min-w-0 pr-3">
                          <p className="font-bold text-xs sm:text-sm text-white truncate">{svc.name}</p>
                          <div className="flex items-center gap-2 mt-0.5 text-[11px] text-slate-400">
                            <span className="px-1.5 py-0.5 rounded bg-slate-800 text-amber-300 font-medium text-[10px]">{svc.category}</span>
                            <span>•</span>
                            <span>{formatDuration(svc.duration)}</span>
                          </div>
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          <span className="font-extrabold text-xs sm:text-sm text-amber-400">{formatPrice(svc.price)}</span>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => handleServiceToggle(svc.id)}
                            className="h-7 w-7 p-0 text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 rounded-lg cursor-pointer"
                            title="Remove service"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="pt-3 border-t border-slate-800 flex items-center justify-between gap-3">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setSelectedServices([])}
                      className="text-xs border-slate-800 text-slate-400 hover:text-rose-400 hover:bg-rose-500/10"
                    >
                      Clear All
                    </Button>
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setIsServicesDialogOpen(false)}
                        className="text-xs border-slate-700 text-slate-300"
                      >
                        Close
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => {
                          setIsServicesDialogOpen(false);
                          setStep(2);
                        }}
                        className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs"
                      >
                        Next: Staff & Time →
                      </Button>
                    </div>
                  </div>
                </DialogContent>
              </Dialog>

              {/* Mobile Sticky Checkout Bar (< 768px) */}
              {selectedServices.length > 0 && (
                <div className="md:hidden fixed bottom-[calc(3.5rem+env(safe-area-inset-bottom,0px)+0.5rem)] inset-x-2.5 z-50 bg-slate-950/95 dark:bg-slate-950/95 border-2 border-amber-500 rounded-2xl p-2.5 shadow-2xl backdrop-blur-md animate-in slide-in-from-bottom duration-200">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0 flex-1 pl-1">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-amber-400">
                        <CheckCircle2 className="h-3.5 w-3.5 text-amber-500 shrink-0" />
                        <span className="truncate">{selectedServices.length} Selected</span>
                        <span className="text-slate-500">•</span>
                        <span className="text-slate-300 font-medium text-[11px] truncate">{formatDuration(totalDuration)}</span>
                      </div>
                      <div className="text-sm font-black text-white mt-0.5">
                        {formatPrice(totalPrice)}
                      </div>
                    </div>

                    <Button 
                      onClick={() => setStep(2)}
                      size="sm"
                      className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-black px-3.5 h-9 text-xs shadow-md shrink-0 rounded-xl"
                    >
                      <span className="xs:hidden">Book Now →</span>
                      <span className="hidden xs:inline">Next: Staff & Time →</span>
                    </Button>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* Step 2: Combined Staff & Time Selection */}
      {step === 2 && (
        <div className="space-y-6">
          <Card className="bg-card border-2 border-slate-300 dark:border-slate-700 shadow-md">
            <CardHeader className="border-b-2 border-slate-300 dark:border-slate-700">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <CardTitle className="font-bold flex items-center gap-2">
                    <User className="h-5 w-5 text-amber-500" />
                    Select Stylist & Appointment Time
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Pick your preferred salon professional and schedule a slot ({formatDuration(totalDuration)} needed)
                  </CardDescription>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex flex-wrap items-center gap-1.5 bg-muted/60 p-1 rounded-xl border border-slate-300 dark:border-slate-700">
                    <Button
                      type="button"
                      size="sm"
                      variant={format(selectedDate, 'yyyy-MM-dd') === format(new Date(), 'yyyy-MM-dd') ? 'default' : 'ghost'}
                      className={`h-7 px-2.5 text-xs font-bold ${format(selectedDate, 'yyyy-MM-dd') === format(new Date(), 'yyyy-MM-dd') ? 'bg-amber-500 text-slate-950 hover:bg-amber-600' : ''}`}
                      onClick={() => {
                        setSelectedDate(new Date());
                        setSelectedTime(null);
                      }}
                    >
                      Today
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant={format(selectedDate, 'yyyy-MM-dd') === format(new Date(Date.now() + 86400000), 'yyyy-MM-dd') ? 'default' : 'ghost'}
                      className={`h-7 px-2.5 text-xs font-bold ${format(selectedDate, 'yyyy-MM-dd') === format(new Date(Date.now() + 86400000), 'yyyy-MM-dd') ? 'bg-amber-500 text-slate-950 hover:bg-amber-600' : ''}`}
                      onClick={() => {
                        setSelectedDate(new Date(Date.now() + 86400000));
                        setSelectedTime(null);
                      }}
                    >
                      Tomorrow
                    </Button>
                    <Input
                      type="date"
                      value={format(selectedDate, 'yyyy-MM-dd')}
                      onChange={(e) => {
                        if (e.target.value) {
                          const [y, m, d] = e.target.value.split('-').map(Number);
                          setSelectedDate(new Date(y, m - 1, d));
                          setSelectedTime(null);
                        }
                      }}
                      className="h-7 w-32 text-xs font-bold bg-background border border-slate-300 dark:border-slate-700 px-2 rounded-lg"
                    />
                  </div>
                </div>
              </div>
            </CardHeader>
            <CardContent className="pt-5 pb-24 md:pb-32">
              <StaffAndTimeSelector
                selectedDate={selectedDate}
                selectedEmployee={selectedEmployee}
                selectedTime={selectedTime}
                onEmployeeSelect={setSelectedEmployee}
                onTimeSelect={setSelectedTime}
                onDateChange={(date) => {
                  setSelectedDate(date);
                  setSelectedTime(null);
                }}
                onBack={() => setStep(1)}
                onNext={() => setStep(3)}
              />
            </CardContent>
          </Card>
        </div>
      )}

      {/* Step 3: Confirm */}
      {step === 3 && (
        <div className="space-y-6">
          <Card className="bg-card border-2 border-slate-300 dark:border-slate-700 shadow-md">
            <CardHeader className="border-b-2 border-slate-300 dark:border-slate-700">
              <CardTitle className="font-bold">Confirm Your Appointment</CardTitle>
              <CardDescription className="text-xs">
                Please review your salon booking details before confirming
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6 p-4 md:p-6 pt-5 pb-24 md:pb-36">
              {/* Customer Selection */}
              <div className="space-y-2">
                <h3 className="font-bold text-sm">Customer Details</h3>
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between p-4 bg-muted/40 rounded-2xl border-2 border-slate-300 dark:border-slate-700 gap-3">
                  {selectedCustomer ? (
                    <div className="flex items-center space-x-3">
                      <Avatar className="h-11 w-11 border-2 border-amber-500">
                        <AvatarImage 
                          src={selectedCustomer.photo} 
                          alt={selectedCustomer.name}
                          onError={(e) => {
                            const target = e.target as HTMLImageElement;
                            target.removeAttribute('src');
                          }}
                        />
                        <AvatarFallback>{selectedCustomer.name.charAt(0)}</AvatarFallback>
                      </Avatar>
                      <div>
                        <p className="font-bold text-sm">{selectedCustomer.name}</p>
                        <p className="text-xs text-muted-foreground">{formatPhoneNumber(selectedCustomer.phone.replace(/\D/g,''))}</p>
                        {selectedCustomer.email && (
                          <p className="text-[11px] text-muted-foreground">{selectedCustomer.email}</p>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div>
                      <p className="text-xs text-rose-500 font-bold flex items-center gap-1.5">
                        <AlertCircle className="h-4 w-4" /> Please select a customer to link this booking
                      </p>
                    </div>
                  )}
                  <Dialog open={isCustomerDialogOpen} onOpenChange={open => {
                    setIsCustomerDialogOpen(open);
                    if (open) void refreshCustomers();
                  }}>
                    <DialogTrigger asChild>
                      <Button variant="outline" className="border-2 border-slate-300 dark:border-slate-700 font-bold text-xs">
                        <User className="h-4 w-4 mr-2 text-amber-500" />
                        {selectedCustomer ? 'Change Customer' : 'Select Customer'}
                      </Button>
                    </DialogTrigger>
                    <DialogContent className="w-[calc(100vw-2rem)] sm:max-w-2xl max-h-[85vh] flex flex-col border-2 border-slate-300 dark:border-slate-700 p-4 sm:p-6 rounded-2xl">
                      <DialogHeader>
                        <DialogTitle className="font-bold">Select Customer</DialogTitle>
                      </DialogHeader>
                      <div className="space-y-4 flex-1 overflow-hidden flex flex-col">
                        <div className="relative">
                          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                          <Input
                            placeholder="Search by customer name or phone..."
                            className="pl-9 text-xs"
                            value={customerSearch}
                            onChange={(e) => setCustomerSearch(e.target.value)}
                          />
                        </div>
                        <div className="border-2 border-slate-300 dark:border-slate-700 rounded-xl overflow-hidden flex-1 overflow-y-auto">
                          <div className="divide-y divide-slate-200 dark:divide-slate-800">
                            {filteredCustomers.length === 0 ? (
                              <div className="p-8 text-center text-xs text-muted-foreground">
                                No customers found for this branch.
                              </div>
                            ) : (
                              filteredCustomers.map((customer) => (
                                <div 
                                  key={customer.id}
                                  className={`p-3.5 flex items-center justify-between cursor-pointer hover:bg-accent/50 ${selectedCustomer?.id === customer.id ? 'bg-accent' : ''}`}
                                  onClick={() => {
                                    setSelectedCustomer(customer);
                                    setSelectedCustomerId(customer.id);
                                    setIsCustomerDialogOpen(false);
                                  }}
                                >
                                  <div className="flex items-center space-x-3">
                                    <Avatar className="h-9 w-9">
                                      <AvatarImage src={customer.photo} alt={customer.name} />
                                      <AvatarFallback>{customer.name.charAt(0)}</AvatarFallback>
                                    </Avatar>
                                    <div>
                                      <div className="flex items-center gap-1.5">
                                        <p className="font-bold text-xs">{customer.name}</p>
                                        <Badge variant="outline" className="text-[9px] font-bold bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30 px-1 py-0">
                                          {DEFAULT_SHOPS[String(customer.shopId || '1')] || `Shop ${customer.shopId}`}
                                        </Badge>
                                      </div>
                                      <p className="text-[11px] text-muted-foreground">{formatPhoneNumber(customer.phone.replace(/\D/g,''))}</p>
                                    </div>
                                  </div>
                                  <div className="text-xs text-muted-foreground font-semibold">
                                    {customer.visitCount} visits
                                  </div>
                                </div>
                              ))
                            )}
                          </div>
                        </div>
                        <AddCustomerButton
                          key={targetShopId}
                          variant="outline"
                          className="w-full border-2 border-slate-300 dark:border-slate-700 font-bold text-xs"
                          shopId={targetShopId}
                          onCustomerAdded={(customer) => {
                            setSelectedCustomer(customer);
                            setSelectedCustomerId(customer.id);
                            setCustomerSearch('');
                            setIsCustomerDialogOpen(false);
                          }}
                        >
                          <Plus className="h-4 w-4 mr-2" />
                          Add New Customer
                        </AddCustomerButton>
                      </div>
                    </DialogContent>
                  </Dialog>
                </div>
              </div>

              {/* Services Summary */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <h3 className="font-bold text-sm">Selected Salon Services ({selectedServicesData.length})</h3>
                  <span className="text-xs font-semibold text-muted-foreground">Total: {formatDuration(totalDuration)}</span>
                </div>
                <div className="space-y-2">
                  {selectedServicesData.map((service) => (
                    <div key={service.id} className="flex justify-between items-center p-3.5 bg-muted/40 rounded-xl border-2 border-slate-300 dark:border-slate-700">
                      <div>
                        <div className="font-bold text-sm text-foreground">{service.name}</div>
                        <div className="text-xs text-muted-foreground flex items-center gap-2 mt-0.5">
                          <Badge variant="outline" className="text-[10px] px-1.5 py-0">{service.category}</Badge>
                          <span>•</span>
                          <span>{formatDuration(service.duration)}</span>
                        </div>
                      </div>
                      <div className="font-extrabold text-amber-500 text-sm">{formatPrice(service.price)}</div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Staff & Time Summary */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <h3 className="font-bold text-sm mb-2">Assigned Stylist</h3>
                  <div className="flex items-center space-x-3 p-3.5 bg-muted/40 rounded-xl border-2 border-slate-300 dark:border-slate-700">
                    <Avatar className="w-11 h-11 border-2 border-amber-500">
                      <AvatarImage src={selectedEmployeeData?.photo} alt={selectedEmployeeData?.name} />
                      <AvatarFallback>
                        {selectedEmployeeData?.name.split(' ').map(n => n[0]).join('')}
                      </AvatarFallback>
                    </Avatar>
                    <div>
                      <div className="font-bold text-sm">{selectedEmployeeData?.name || 'Any Available Stylist'}</div>
                      <div className="text-xs text-muted-foreground">{selectedEmployeeData?.role || 'Salon Specialist'}</div>
                    </div>
                  </div>
                </div>

                <div>
                  <h3 className="font-bold text-sm mb-2">Appointment Schedule</h3>
                  <div className="p-3.5 bg-muted/40 rounded-xl border-2 border-slate-300 dark:border-slate-700">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center space-x-2">
                        <Calendar className="h-4 w-4 text-amber-500" />
                        <span className="font-bold text-xs">{format(selectedDate, 'EEEE, dd MMMM yyyy')}</span>
                      </div>
                      <div className="flex items-center space-x-1.5 text-xs font-bold text-amber-500">
                        <Clock className="h-4 w-4" />
                        <span>{selectedTime}</span>
                      </div>
                    </div>
                    <div className="text-xs text-muted-foreground mt-2">
                      Reserved slot: {formatDuration(totalDuration)}
                    </div>
                  </div>
                </div>
              </div>

              {/* Grand Total */}
              <div className="border-t-2 border-slate-300 dark:border-slate-700 pt-4">
                <div className="flex justify-between items-center text-lg sm:text-xl font-black">
                  <span>Grand Total</span>
                  <span className="text-amber-500">{formatPrice(totalPrice)}</span>
                </div>
              </div>

              {/* Mobile-only inline action buttons (< 768px) */}
              <div className="flex flex-col-reverse md:hidden items-stretch gap-2.5 mt-6">
                <Button 
                  type="button"
                  variant="outline" 
                  onClick={() => setStep(2)}
                  className="border-2 border-slate-300 dark:border-slate-700 font-bold text-xs w-full h-10"
                >
                  ← Back to Staff & Time
                </Button>
                <Button 
                  type="button"
                  onClick={handleBooking} 
                  className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-extrabold shadow-md w-full px-4 h-11 text-xs sm:text-sm"
                  disabled={isBooking || !selectedCustomer || !selectedEmployee}
                >
                  {isBooking ? 'Confirming...' : 'Confirm Appointment ✓'}
                </Button>
              </div>

              {/* Desktop Popped-Up Grand Total Card & Confirm Appointment Bar (Large Screens View >= 768px) */}
              <div
                className={cn(
                  "hidden md:flex fixed bottom-5 z-40",
                  getFloatingBarPositionClasses(isSidebarCollapsed),
                  "bg-slate-950/95 dark:bg-slate-950/95 backdrop-blur-md border-2 border-amber-500 rounded-2xl p-3.5 sm:p-4 shadow-2xl text-white items-center justify-between gap-4 animate-in slide-in-from-bottom duration-300 transition-all"
                )}
              >
                <div className="flex items-center gap-4 min-w-0">
                  <div className="text-left shrink-0">
                    <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                      <Sparkles className="h-3.5 w-3.5 text-amber-400" /> Grand Total
                    </div>
                    <div className="text-xl md:text-2xl font-black text-amber-400 leading-tight">
                      {formatPrice(totalPrice)}
                    </div>
                  </div>

                  <div className="h-8 w-px bg-slate-800 hidden sm:block shrink-0" />

                  <div className="flex items-center gap-2 overflow-hidden">
                    <span className="hidden sm:inline-flex items-center gap-1 text-xs text-slate-300 font-medium bg-slate-900 border border-slate-800 px-2.5 py-1.5 rounded-xl whitespace-nowrap">
                      {selectedServices.length} Service{selectedServices.length > 1 ? 's' : ''} ({formatDuration(totalDuration)})
                    </span>

                    {selectedCustomer ? (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-300 text-xs font-bold truncate">
                        <User className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                        <span className="truncate">{selectedCustomer.name}</span>
                      </span>
                    ) : (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setIsCustomerDialogOpen(true)}
                        className="h-8 px-2.5 text-xs bg-rose-500/15 border-rose-500/40 text-rose-300 hover:bg-rose-500/25 rounded-xl animate-pulse cursor-pointer shrink-0"
                      >
                        <AlertCircle className="h-3.5 w-3.5 mr-1" />
                        Select Customer
                      </Button>
                    )}

                    <span className="hidden lg:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-800 text-slate-300 text-xs font-medium whitespace-nowrap">
                      <Calendar className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                      <span>{selectedTime || 'Time'}, {format(selectedDate, 'dd MMM')}</span>
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setStep(2)}
                    className="border-slate-700 bg-slate-800/80 hover:bg-slate-800 text-slate-200 font-bold text-xs h-11 px-4 rounded-xl cursor-pointer"
                  >
                    ← Back
                  </Button>
                  <Button
                    type="button"
                    onClick={handleBooking}
                    disabled={isBooking || !selectedCustomer || !selectedEmployee}
                    className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-black px-6 md:px-8 h-11 text-xs sm:text-sm shadow-lg shadow-amber-500/25 rounded-xl transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {isBooking ? (
                      <span className="flex items-center gap-2">
                        <Loader2 className="h-4 w-4 animate-spin" /> Confirming...
                      </span>
                    ) : (
                      'Confirm Appointment ✓'
                    )}
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </>
  )}

      {/* TAB 2: TODAY'S APPOINTMENTS */}
      {activeTab === 'today' && (
        <TodaysAppointmentsView
          onManage={handleOpenDetails}
          onPay={handleOpenPay}
          onSwitchToBook={() => handleTabChange('book')}
        />
      )}

      {/* TAB 3: UPCOMING APPOINTMENTS */}
      {activeTab === 'upcoming' && (
        <UpcomingAppointmentsView
          onManage={handleOpenDetails}
          onPay={handleOpenPay}
          onSwitchToBook={() => handleTabChange('book')}
          mode="future_only"
        />
      )}

      {/* TAB 4: APPOINTMENTS HISTORY */}
      {activeTab === 'history' && (
        <AppointmentsHistoryView
          onManage={handleOpenDetails}
          onPay={handleOpenPay}
        />
      )}

  {/* Admin Service Management Modal */}
  <Dialog open={isManageServicesOpen} onOpenChange={setIsManageServicesOpen}>
        <DialogContent className="w-[calc(100vw-2rem)] sm:max-w-4xl max-h-[90vh] flex flex-col border-2 border-slate-300 dark:border-slate-700 p-4 sm:p-6 rounded-2xl">
          <DialogHeader>
            <div className="flex items-center justify-between pr-6">
              <div>
                <DialogTitle className="text-xl font-bold flex items-center gap-2">
                  <Scissors className="h-5 w-5 text-amber-500" />
                  Salon Services Configuration
                </DialogTitle>
                <DialogDescription className="text-xs mt-0.5">
                  Update prices, service durations, toggle active status, or add custom salon treatments.
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          <div className="flex items-center justify-between gap-3 pt-2 pb-3 border-b border-slate-200 dark:border-slate-800">
            <Button
              size="sm"
              onClick={() => setIsAddServiceOpen(true)}
              className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs h-8 gap-1.5"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Custom Service
            </Button>

            <Button
              variant="outline"
              size="sm"
              onClick={handleResetCatalog}
              className="border-2 border-slate-300 dark:border-slate-700 text-xs font-semibold h-8 gap-1.5 text-muted-foreground hover:text-foreground"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset to Default Catalog
            </Button>
          </div>

          {/* Services List Table */}
          <div className="flex-1 overflow-y-auto pr-1">
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {services.map((service) => (
                <div key={service.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-sm text-foreground">{service.name}</span>
                      <Badge variant="outline" className="text-[10px] px-1.5 py-0">
                        {service.category}
                      </Badge>
                      {service.isActive === false && (
                        <Badge variant="destructive" className="text-[10px] px-1.5 py-0">
                          Inactive
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground mt-0.5 line-clamp-1">
                      {service.description}
                    </p>
                  </div>

                  <div className="flex items-center gap-4 shrink-0">
                    <div className="text-right">
                      <div className="font-extrabold text-amber-500 text-sm">{formatPrice(service.price)}</div>
                      <div className="text-[11px] text-muted-foreground">{formatDuration(service.duration)}</div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setEditingService(service)}
                        className="h-8 px-2.5 text-xs font-medium border-slate-300 dark:border-slate-700"
                      >
                        <Pencil className="h-3 w-3 mr-1" /> Edit
                      </Button>
                      <Button
                        variant={service.isActive === false ? 'outline' : 'secondary'}
                        size="sm"
                        onClick={() => toggleServiceStatus(service.id)}
                        className="h-8 px-2.5 text-xs font-medium"
                      >
                        {service.isActive === false ? 'Enable' : 'Disable'}
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={async () => {
                          if (window.confirm(`Permanently delete "${service.name}"?`)) {
                            try {
                              await deleteService(service.id);
                            } catch {
                              toast.error('Failed to delete service.');
                            }
                          }
                        }}
                        className="h-8 w-8 text-rose-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Add New Service Dialog */}
      <Dialog open={isAddServiceOpen} onOpenChange={setIsAddServiceOpen}>
        <DialogContent className="w-[calc(100vw-2rem)] sm:max-w-md max-h-[90vh] overflow-y-auto border-2 border-slate-300 dark:border-slate-700 p-4 sm:p-6 rounded-2xl">
          <DialogHeader>
            <DialogTitle className="font-bold">Add New Salon Service</DialogTitle>
            <DialogDescription className="text-xs">
              Configure treatment name, category, price in INR, and duration in minutes.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveNewService} className="space-y-4 pt-2">
            <div>
              <Label className="text-xs font-semibold">Service Name</Label>
              <Input
                required
                placeholder="e.g., Keratin Hair Treatment"
                value={newServiceForm.name}
                onChange={(e) => setNewServiceForm({ ...newServiceForm, name: e.target.value })}
                className="text-xs mt-1"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label className="text-xs font-semibold">Price (₹ INR)</Label>
                <Input
                  required
                  type="number"
                  min="0"
                  step="50"
                  value={newServiceForm.price}
                  onChange={(e) => setNewServiceForm({ ...newServiceForm, price: Number(e.target.value) })}
                  className="text-xs mt-1"
                />
              </div>
              <div>
                <Label className="text-xs font-semibold">Duration (Mins)</Label>
                <Input
                  required
                  type="number"
                  min="5"
                  step="5"
                  value={newServiceForm.duration}
                  onChange={(e) => setNewServiceForm({ ...newServiceForm, duration: Number(e.target.value) })}
                  className="text-xs mt-1"
                />
              </div>
            </div>
            <div>
              <Label className="text-xs font-semibold">Category</Label>
              <select
                value={newServiceForm.category}
                onChange={(e) => setNewServiceForm({ ...newServiceForm, category: e.target.value })}
                className="w-full text-xs h-9 rounded-md border border-input bg-background px-3 py-1 mt-1"
              >
                {SALON_CATEGORIES.filter(c => c !== 'All').map(c => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div>
              <Label className="text-xs font-semibold" htmlFor="booking-service-gender">Service For</Label>
              <select
                id="booking-service-gender"
                required
                value={newServiceForm.genderApplicable}
                onChange={(e) => setNewServiceForm({ ...newServiceForm, genderApplicable: e.target.value as 'Men' | 'Women' | '' })}
                className="w-full text-xs h-9 rounded-md border border-input bg-background px-3 py-1 mt-1"
              >
                <option value="">Select Men or Women</option>
                <option value="Men">Men</option>
                <option value="Women">Women</option>
              </select>
            </div>
            <div>
              <Label className="text-xs font-semibold">Short Description</Label>
              <Input
                placeholder="e.g., Deep conditioning and repair"
                value={newServiceForm.description}
                onChange={(e) => setNewServiceForm({ ...newServiceForm, description: e.target.value })}
                className="text-xs mt-1"
              />
            </div>
            <DialogFooter className="pt-2 flex flex-col-reverse sm:flex-row gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setIsAddServiceOpen(false)} className="h-9 min-h-[40px] text-xs font-semibold w-full sm:w-auto">
                Cancel
              </Button>
              <Button type="submit" size="sm" className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold h-9 min-h-[40px] text-xs w-full sm:w-auto">
                Save Service
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Edit Service Dialog */}
      {editingService && (
        <Dialog open={Boolean(editingService)} onOpenChange={(open) => !open && setEditingService(null)}>
          <DialogContent className="w-[calc(100vw-2rem)] sm:max-w-md max-h-[90vh] overflow-y-auto border-2 border-slate-300 dark:border-slate-700 p-4 sm:p-6 rounded-2xl">
            <DialogHeader>
              <DialogTitle className="font-bold">Edit Salon Service</DialogTitle>
              <DialogDescription className="text-xs">
                Modify pricing, category, duration, or description for "{editingService.name}".
              </DialogDescription>
            </DialogHeader>
            <form onSubmit={handleUpdateService} className="space-y-4 pt-2">
              <div>
                <Label className="text-xs font-semibold">Service Name</Label>
                <Input
                  required
                  value={editingService.name}
                  onChange={(e) => setEditingService({ ...editingService, name: e.target.value })}
                  className="text-xs mt-1"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <Label className="text-xs font-semibold">Price (₹ INR)</Label>
                  <Input
                    required
                    type="number"
                    min="0"
                    step="50"
                    value={editingService.price}
                    onChange={(e) => setEditingService({ ...editingService, price: Number(e.target.value) })}
                    className="text-xs mt-1"
                  />
                </div>
                <div>
                  <Label className="text-xs font-semibold">Duration (Mins)</Label>
                  <Input
                    required
                    type="number"
                    min="5"
                    step="5"
                    value={editingService.duration}
                    onChange={(e) => setEditingService({ ...editingService, duration: Number(e.target.value) })}
                    className="text-xs mt-1"
                  />
                </div>
              </div>
              <div>
                <Label className="text-xs font-semibold">Category</Label>
                <select
                  value={editingService.category}
                  onChange={(e) => setEditingService({ ...editingService, category: e.target.value })}
                  className="w-full text-xs h-9 rounded-md border border-input bg-background px-3 py-1 mt-1"
                >
                  {SALON_CATEGORIES.filter(c => c !== 'All').map(c => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
              <div>
                <Label className="text-xs font-semibold">Description</Label>
                <Input
                  value={editingService.description || ''}
                  onChange={(e) => setEditingService({ ...editingService, description: e.target.value })}
                  className="text-xs mt-1"
                />
              </div>
              <DialogFooter className="pt-2 flex flex-col-reverse sm:flex-row gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setEditingService(null)} className="h-9 min-h-[40px] text-xs font-semibold w-full sm:w-auto">
                  Cancel
                </Button>
                <Button type="submit" size="sm" className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold h-9 min-h-[40px] text-xs w-full sm:w-auto">
                  Update Changes
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      )}

      {/* Payment Dialog */}
      {selectedPaymentAppointment && (
        <PaymentDialog
          open={paymentDialogOpen}
          onOpenChange={setPaymentDialogOpen}
          amount={selectedPaymentAppointment.amount}
          appointmentTotal={appointments.find(a => a.id === selectedPaymentAppointment.id)?.total}
          originalTotal={appointments.find(a => a.id === selectedPaymentAppointment.id)?.originalTotal}
          alreadyPaid={Number(appointments.find(a => a.id === selectedPaymentAppointment.id)?.paidAmount || 0)}
          onAdjustFinalPrice={async (finalTotal, reason) => {
            const appointment = appointments.find(a => a.id === selectedPaymentAppointment.id);
            if (!appointment) throw new Error('Refresh this appointment before changing its price.');
            await adjustFinalPrice(appointment.id, finalTotal, appointment.total, reason);
            setSelectedPaymentAppointment(current => current?.id === appointment.id
              ? { ...current, amount: Math.max(0, finalTotal - Number(appointment.paidAmount || 0)) } : current);
          }}
          customerPhone={selectedPaymentAppointment.customerPhone}
          customerId={appointments.find((a) => a.id === selectedPaymentAppointment.id)?.customerId}
          customerName={selectedPaymentAppointment.customerName}
          currentServiceIds={appointments.find((a) => a.id === selectedPaymentAppointment.id)?.serviceIds}
          currentEmployeeId={appointments.find((a) => a.id === selectedPaymentAppointment.id)?.employeeId}
          onBookNextAppointment={async (nextData) => {
            if (isStaffSlotBooked(appointments, nextData.employeeId, nextData.date, nextData.time)) {
              const staffName = employees.find((e) => e.id === nextData.employeeId)?.name || 'Selected staff member';
              toast.error(`${staffName} is already booked at ${nextData.time} on ${format(new Date(nextData.date), 'dd MMM yyyy')}. Please select another time slot.`);
              return;
            }

            const newApt = {
              id: `apt-${Date.now()}`,
              customerId: nextData.customerId || appointments.find((a) => a.id === selectedPaymentAppointment.id)?.customerId || '',
              employeeId: nextData.employeeId,
              serviceIds: nextData.serviceIds,
              date: nextData.date,
              time: nextData.time,
              status: 'scheduled' as const,
              paymentStatus: 'pending' as const,
              paidAmount: 0,
              total: nextData.total,
              notes: nextData.notes || `Next appointment for ${selectedPaymentAppointment.customerName}`,
              createdAt: new Date().toISOString(),
              bookingMode: 'scheduled' as const
            };
            try {
              await addAppointment(newApt);
              toast.success(`Next appointment scheduled for ${selectedPaymentAppointment.customerName} on ${format(new Date(nextData.date), 'dd MMM yyyy')}!`);
            } catch (err) {
              const msg = err instanceof Error ? err.message : 'Failed to schedule next appointment';
              toast.error(msg);
            }
          }}
          onCancelAppointment={async (): Promise<void> => {
            const appointment = appointments.find(item => item.id === selectedPaymentAppointment.id);
            if (!appointment) throw new Error('Appointment not found. Refresh and try again.');
            if (Number(appointment.paidAmount || 0) > 0 || appointment.paymentReconciliationRequired) {
              throw new Error('Review the payment and any refund before cancelling this appointment.');
            }
            await updateAppointment(appointment.id, { status: 'cancelled' });
            toast.success('Appointment cancelled.');
          }}
          onPaymentComplete={async (method: PaymentMethod | 'pending', upiTransactionId?: string, _pendingAmount?: number, requestId?: string, collectedAmount?: number): Promise<void> => {
            const appointment = appointments.find(item => item.id === selectedPaymentAppointment.id);
            if (!appointment || !requestId) throw new Error('Refresh the appointment before recording payment.');
            await collectAppointmentPayment({ appointmentId: appointment.id, method, requestId,
              amount: method === 'pending' ? 0 : collectedAmount ?? selectedPaymentAppointment.amount,
              expectedPaid: Number(appointment.paidAmount || 0), upiReference: upiTransactionId });
            toast.success(method === 'pending' ? 'Outstanding balance recorded.' : 'Payment receipt saved.');
          }}
        />
      )}

      {/* Appointment Details Modal protected by Error Boundary */}
      <ModalErrorBoundary 
        key={activeDetailsAppointment?.id || 'none'}
        isOpen={detailsModalOpen} 
        onClose={() => {
          setDetailsModalOpen(false);
          setDetailsAppointment(null);
        }}
      >
        <AppointmentDetailsModal
          open={detailsModalOpen}
          onOpenChange={(isOpen) => {
            setDetailsModalOpen(isOpen);
            if (!isOpen) setDetailsAppointment(null);
          }}
          appointment={activeDetailsAppointment}
          onPayClick={(apt) => {
            const customer = customers.find((c) => c.id === apt.customerId);
            const customerName = customer?.name || apt.notes?.match(/Public Booking:\s*([^(]+)/)?.[1]?.trim() || 'Customer';
            const customerPhone = customer?.phone || apt.notes?.match(/\(([^)]+)\)/)?.[1]?.trim() || '';
            const paymentInfo = getAppointmentPaymentInfo(apt, tallyItems);
            setSelectedPaymentAppointment({
              id: apt.id,
              customerName,
              customerPhone,
              amount: paymentInfo.pendingAmount > 0 ? paymentInfo.pendingAmount : (apt.total || 0)
            });
            setPaymentDialogOpen(true);
          }}
        />
      </ModalErrorBoundary>
    </div>
  );
}

