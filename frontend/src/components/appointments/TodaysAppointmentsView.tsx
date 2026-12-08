import React, { useState, useMemo } from 'react';
import { format } from 'date-fns';
import { 
  CalendarDays, 
  Clock, 
  User, 
  PhoneCall, 
  Search, 
  CheckCircle2, 
  SlidersHorizontal,
  Plus,
  DollarSign,
  CalendarCheck,
  Sparkles,
  Scissors,
  UserPlus
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Appointment, useAppointments } from '@/contexts/AppointmentsContext';
import { useCustomers } from '@/contexts/CustomersContext';
import { useStaff } from '@/contexts/StaffContext';
import { type SalonService, useServices } from '@/contexts/ServicesContext';
import { useTally } from '@/contexts/TallyContext';
import { getAppointmentPaymentInfo } from '@/utils/staffAvailability';
import { useAuth } from '@/contexts/AuthContext-Loginpage';
import { toast } from 'sonner';
import { findMatchingCustomer, isAppointmentNewCustomer } from '@/utils/customerMatching';
import { RegisterCustomerModal } from '@/components/appointments/RegisterCustomerModal';

// Official WhatsApp icon SVG
const WhatsAppIcon = ({ className = 'w-3.5 h-3.5' }: { className?: string }) => (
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

function safePrice(val: unknown): string {
  const num = Number(val);
  if (isNaN(num)) return '0';
  return num.toLocaleString('en-IN');
}

function safeFormat(dateInput: unknown, formatPattern: string, fallback = ''): string {
  try {
    if (!dateInput) return fallback;
    const d = dateInput instanceof Date ? dateInput : new Date(String(dateInput));
    if (isNaN(d.getTime())) return fallback || String(dateInput || '');
    return format(d, formatPattern);
  } catch {
    return fallback || String(dateInput || '');
  }
}

function normalizePhoneForCalling(phone: string): string {
  const cleaned = phone.replace(/[\s().-]/g, '');
  if (!cleaned.startsWith('+') && cleaned.length === 10) {
    return `+91${cleaned}`;
  }
  return cleaned;
}

function normalizePhoneForWhatsApp(phone: string): { isValid: boolean; normalized: string } {
  if (!phone || phone === 'Not provided' || phone === '—') return { isValid: false, normalized: '' };
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 7) return { isValid: false, normalized: '' };
  if (phone.trim().startsWith('+')) return { isValid: true, normalized: digits };
  if (digits.length === 10) return { isValid: true, normalized: `91${digits}` };
  return { isValid: true, normalized: digits };
}

interface TodaysAppointmentsViewProps {
  onManage: (appointment: Appointment) => void;
  onPay?: (appointment: Appointment) => void;
  onSwitchToBook: () => void;
}

export function TodaysAppointmentsView({
  onManage,
  onPay,
  onSwitchToBook,
}: TodaysAppointmentsViewProps) {
  const { appointments } = useAppointments();
  const { customers } = useCustomers();
  const { employees } = useStaff();
  const { services } = useServices();
  const { tallyItems } = useTally();
  const { user } = useAuth();
  const isStaff = user?.role === 'STAFF' || (typeof window !== 'undefined' && window.location.pathname.startsWith('/staff'));
  const isManager = !isStaff && (user?.role === 'MANAGER' || (typeof window !== 'undefined' && window.location.pathname.startsWith('/manager')));
  const managerShopId = String(user?.shopId || '2');
  const currentStaffId = user?.staffId || (user?.userName?.toLowerCase().includes('rahul') ? '2' : user?.userName?.toLowerCase().includes('deepak') ? '4' : '1');
  const currentStaffName = user?.staffName || (user?.userName?.toLowerCase().includes('rahul') ? 'Rahul Sharma' : user?.userName?.toLowerCase().includes('deepak') ? 'Deepak Verma' : 'Priyanka Patil');

  // Filters & Search state
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedStaff, setSelectedStaff] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'scheduled' | 'completed'>('all');
  const [paymentFilter, setPaymentFilter] = useState<'all' | 'paid' | 'pending'>('all');
  const [registeringAppointment, setRegisteringAppointment] = useState<Appointment | null>(null);

  const todayStr = useMemo(() => format(new Date(), 'yyyy-MM-dd'), []);

  // Filter for today's appointments (date === todayStr, exclude cancelled)
  const allTodayAppointments = useMemo(() => {
    return (appointments || [])
      .filter((apt) => {
        if (!apt) return false;
        if (apt.status === 'cancelled') return false;
        if ((apt.date || '') !== todayStr) return false;

        // On staff dashboard, strictly show only this particular staff member's appointments
        if (isStaff) {
          const matchId = currentStaffId && String(apt.employeeId || '').toLowerCase() === String(currentStaffId).toLowerCase();
          const matchName = currentStaffName && String(apt.employeeId || '').toLowerCase() === String(currentStaffName).toLowerCase();
          if (!matchId && !matchName) return false;
        }

        // On manager dashboard, filter strictly by managerShopId
        if (isManager && apt.shopId && String(apt.shopId) !== managerShopId) {
          return false;
        }

        return true;
      })
      .sort((a, b) => {
        // Earliest time slot first
        return (a.time || '').localeCompare(b.time || '');
      });
  }, [appointments, todayStr, isStaff, currentStaffId, currentStaffName, isManager, managerShopId]);

  // Filtered today's appointments based on user selection
  const filteredAppointments = useMemo(() => {
    return allTodayAppointments.filter((apt) => {
      const customer = customers.find((c) => c.id === apt.customerId);
      const customerName =
        apt.customerName || customer?.name || apt.notes?.match(/Public Booking:\s*([^(]+)/)?.[1]?.trim() || 'Walk-in Customer';
      const customerPhone = apt.phone || customer?.phone || apt.notes?.match(/\(([^)]+)\)/)?.[1]?.trim() || '';

      // Text search
      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase().trim();
        const matchesName = customerName.toLowerCase().includes(query);
        const matchesPhone = customerPhone.replace(/\D/g, '').includes(query.replace(/\D/g, ''));
        const matchesNotes = (apt.notes || '').toLowerCase().includes(query);
        const matchesId = (apt.id || '').toLowerCase().includes(query);
        if (!matchesName && !matchesPhone && !matchesNotes && !matchesId) return false;
      }

      // Status filter
      if (statusFilter !== 'all') {
        if (apt.status !== statusFilter) return false;
      }

      // Staff filter
      if (selectedStaff !== 'all') {
        if (apt.employeeId !== selectedStaff) return false;
      }

      // Payment filter
      if (paymentFilter !== 'all') {
        const paymentInfo = getAppointmentPaymentInfo(apt, tallyItems);
        if (paymentFilter === 'paid' && !paymentInfo.isPaid) return false;
        if (paymentFilter === 'pending' && paymentInfo.isPaid) return false;
      }

      return true;
    }).sort((a, b) => {
      const getPriority = (apt: Appointment) => {
        if (apt.status === 'cancelled') return 2;
        const paymentInfo = getAppointmentPaymentInfo(apt, tallyItems);
        return paymentInfo.isPaid || apt.status === 'completed' ? 1 : 0;
      };

      return getPriority(a) - getPriority(b);
    });
  }, [allTodayAppointments, customers, tallyItems, searchQuery, statusFilter, selectedStaff, paymentFilter]);

  // Real-time operational metrics for today
  const metrics = useMemo(() => {
    const totalCount = allTodayAppointments.length;
    const scheduledCount = allTodayAppointments.filter((a) => a.status === 'scheduled').length;
    const completedCount = allTodayAppointments.filter((a) => a.status === 'completed').length;
    const totalRevenue = allTodayAppointments.reduce((sum, a) => sum + (Number(a.total) || 0), 0);

    return { totalCount, scheduledCount, completedCount, totalRevenue };
  }, [allTodayAppointments]);

  const handleCall = (e: React.MouseEvent, phone: string, name: string) => {
    e.stopPropagation();
    if (!phone || phone === 'Not provided' || phone === '—') {
      toast.error('Customer phone number not available');
      return;
    }
    const normalized = normalizePhoneForCalling(phone);
    window.location.href = `tel:${normalized}`;
    toast.success(`Calling ${name} (${phone})...`);
  };

  const handleWhatsApp = (e: React.MouseEvent, phone: string, name: string, time: string) => {
    e.stopPropagation();
    const normalized = normalizePhoneForWhatsApp(phone);
    if (!normalized.isValid) {
      toast.error('Customer phone number not available or invalid');
      return;
    }
    const salonName = localStorage.getItem('saloniq_shop_name') || 'ApplePai Salon';
    const text = encodeURIComponent(
      `Hello ${name}! Greetings from ${salonName}. This is a gentle reminder regarding your salon appointment scheduled for today at ${time}. We look forward to seeing you!`
    );
    window.open(`https://wa.me/${normalized.normalized}?text=${text}`, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="space-y-6">
      {/* Top Today KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
        {/* Metric 1: Total Today */}
        <div className="p-3 sm:p-4 rounded-xl sm:rounded-2xl border-2 border-slate-300 dark:border-slate-700 bg-card shadow-sm flex items-center justify-between">
          <div>
            <p className="text-[10px] sm:text-xs font-semibold text-muted-foreground uppercase tracking-wider">
              Today's Bookings
            </p>
            <h3 className="text-xl sm:text-2xl font-extrabold text-foreground mt-0.5 sm:mt-1">
              {metrics.totalCount}
            </h3>
            <p className="text-[10px] sm:text-[11px] text-muted-foreground mt-0.5 hidden xs:block">
              Active clients today
            </p>
          </div>
          <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-xl sm:rounded-2xl bg-amber-100 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center shadow-xs shrink-0">
            <Clock className="w-5 h-5 sm:w-6 sm:h-6" />
          </div>
        </div>

        {/* Metric 2: Scheduled / In-Progress */}
        <div className="p-3 sm:p-4 rounded-xl sm:rounded-2xl border-2 border-slate-300 dark:border-slate-700 bg-card shadow-sm flex items-center justify-between">
          <div>
            <p className="text-[10px] sm:text-xs font-semibold text-muted-foreground uppercase tracking-wider">
              Scheduled
            </p>
            <h3 className="text-xl sm:text-2xl font-extrabold text-indigo-600 dark:text-indigo-400 mt-0.5 sm:mt-1">
              {metrics.scheduledCount}
            </h3>
            <p className="text-[10px] sm:text-[11px] text-muted-foreground mt-0.5 hidden xs:block">
              Pending completion
            </p>
          </div>
          <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-xl sm:rounded-2xl bg-indigo-100 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shadow-xs shrink-0">
            <CalendarCheck className="w-5 h-5 sm:w-6 sm:h-6" />
          </div>
        </div>

        {/* Metric 3: Completed Today */}
        <div className="p-3 sm:p-4 rounded-xl sm:rounded-2xl border-2 border-slate-300 dark:border-slate-700 bg-card shadow-sm flex items-center justify-between">
          <div>
            <p className="text-[10px] sm:text-xs font-semibold text-muted-foreground uppercase tracking-wider">
              Completed
            </p>
            <h3 className="text-xl sm:text-2xl font-extrabold text-emerald-600 dark:text-emerald-400 mt-0.5 sm:mt-1">
              {metrics.completedCount}
            </h3>
            <p className="text-[10px] sm:text-[11px] text-muted-foreground mt-0.5 hidden xs:block">
              Services rendered
            </p>
          </div>
          <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-xl sm:rounded-2xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shadow-xs shrink-0">
            <CheckCircle2 className="w-5 h-5 sm:w-6 sm:h-6" />
          </div>
        </div>

        {/* Metric 4: Projected & Collected Revenue */}
        <div className="p-3 sm:p-4 rounded-xl sm:rounded-2xl border-2 border-slate-300 dark:border-slate-700 bg-card shadow-sm flex items-center justify-between">
          <div>
            <p className="text-[10px] sm:text-xs font-semibold text-muted-foreground uppercase tracking-wider">
              Revenue
            </p>
            <h3 className="text-xl sm:text-2xl font-extrabold text-amber-500 mt-0.5 sm:mt-1 truncate max-w-[100px] xs:max-w-none">
              ₹{safePrice(metrics.totalRevenue)}
            </h3>
            <p className="text-[10px] sm:text-[11px] text-muted-foreground mt-0.5 hidden xs:block">
              Total value
            </p>
          </div>
          <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-xl sm:rounded-2xl bg-amber-100 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center shadow-xs shrink-0">
            <DollarSign className="w-5 h-5 sm:w-6 sm:h-6" />
          </div>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="p-4 rounded-2xl border-2 border-slate-300 dark:border-slate-700 bg-card shadow-sm space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          {/* Search Input */}
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search today's appointments by customer name, phone, notes, ID..."
              className="pl-9 h-9 text-xs border-2 border-slate-300 dark:border-slate-700 rounded-xl bg-background"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-muted-foreground hover:text-foreground"
              >
                ×
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <Badge variant="outline" className="text-xs px-2.5 py-1 bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30 font-bold flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5" />
              <span>{format(new Date(), 'EEEE, dd MMMM yyyy')}</span>
            </Badge>
          </div>
        </div>

        {/* Dropdown Filters (Staff, Status & Payment) */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200 dark:border-slate-800 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-bold text-muted-foreground flex items-center gap-1 text-[11px] uppercase tracking-wider">
              <SlidersHorizontal className="w-3.5 h-3.5 text-amber-500" /> Filter:
            </span>

            {/* Stylist Filter (Omitted on Staff Dashboard) */}
            {!isStaff && (
              <Select value={selectedStaff} onValueChange={setSelectedStaff}>
                <SelectTrigger className="w-[170px] h-8 text-xs border-slate-300 dark:border-slate-700 bg-background">
                  <SelectValue placeholder="All Stylists" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all" className="text-xs">All Stylists / Staff</SelectItem>
                  {employees.map((emp) => (
                    <SelectItem key={emp.id} value={emp.id} className="text-xs">
                      {emp.name} ({emp.role})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}

            {/* Status Filter */}
            <Select value={statusFilter} onValueChange={(val: typeof statusFilter) => setStatusFilter(val)}>
              <SelectTrigger className="w-[140px] h-8 text-xs border-slate-300 dark:border-slate-700 bg-background">
                <SelectValue placeholder="All Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all" className="text-xs">All Statuses</SelectItem>
                <SelectItem value="scheduled" className="text-xs text-indigo-600 dark:text-indigo-400 font-semibold">Scheduled</SelectItem>
                <SelectItem value="completed" className="text-xs text-emerald-600 dark:text-emerald-400 font-semibold">Completed</SelectItem>
              </SelectContent>
            </Select>

            {/* Payment Filter */}
            <Select value={paymentFilter} onValueChange={(val: typeof paymentFilter) => setPaymentFilter(val)}>
              <SelectTrigger className="w-[140px] h-8 text-xs border-slate-300 dark:border-slate-700 bg-background">
                <SelectValue placeholder="All Payments" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all" className="text-xs">All Payments</SelectItem>
                <SelectItem value="paid" className="text-xs text-emerald-600 dark:text-emerald-400 font-semibold">Fully Paid</SelectItem>
                <SelectItem value="pending" className="text-xs text-amber-600 dark:text-amber-400 font-semibold">Pending / Partial</SelectItem>
              </SelectContent>
            </Select>

            {(searchQuery || selectedStaff !== 'all' || statusFilter !== 'all' || paymentFilter !== 'all') && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setSearchQuery('');
                  setSelectedStaff('all');
                  setStatusFilter('all');
                  setPaymentFilter('all');
                }}
                className="h-8 text-xs text-muted-foreground hover:text-foreground px-2 font-semibold"
              >
                Reset Filters
              </Button>
            )}
          </div>

          <div className="text-[11px] font-bold text-muted-foreground">
            Showing <span className="text-foreground">{filteredAppointments.length}</span> of {allTodayAppointments.length} appointments today
          </div>
        </div>
      </div>

      {/* Appointments List (Table for Desktop, Responsive Cards for Mobile) */}
      {filteredAppointments.length > 0 ? (
        <div className="space-y-4">
          {/* Compact appointment cards across mobile and large screens */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
            {filteredAppointments.map((apt) => {
              const matchedCustomer = findMatchingCustomer(apt, customers);
              const isNewCustomer = !matchedCustomer;
              const employee = employees.find((e) => e.id === apt.employeeId);
              const bookedServices = (apt.serviceIds || [])
                .map((id) => services.find((s) => s.id === id))
                .filter((s): s is SalonService => Boolean(s));

              const customerName =
                matchedCustomer?.name || apt.customerName || apt.notes?.match(/Public Booking:\s*([^(,]+)/)?.[1]?.trim() || 'Walk-in Customer';
              const customerPhone = matchedCustomer?.phone || apt.phone || apt.notes?.match(/\(([^)]+)\)/)?.[1]?.trim() || '—';
              const paymentInfo = getAppointmentPaymentInfo(apt, tallyItems);

              return (
                <div
                  key={apt.id}
                  onClick={() => onManage(apt)}
                  className="p-3.5 rounded-xl border-2 border-slate-300 dark:border-slate-700 bg-card shadow-xs hover:border-amber-500/60 transition-all cursor-pointer space-y-3"
                >
                  {/* Header: Time Slot + Status Badge */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-black text-foreground">
                      <div className="p-1.5 rounded-lg bg-amber-500/10 text-amber-500 border border-amber-500/20">
                        <Clock className="w-3.5 h-3.5" />
                      </div>
                      <span>{apt.time || 'Flexible'}</span>
                      <span className="text-[10px] font-semibold text-muted-foreground">• Today</span>
                    </div>

                    {apt.status === 'completed' ? (
                      <Badge className="bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 font-bold text-[10px] gap-1 px-2 py-0.5">
                        <CheckCircle2 className="w-3 h-3" /> Completed
                      </Badge>
                    ) : (
                      <Badge className="bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30 font-bold text-[10px] gap-1 px-2 py-0.5">
                        <Clock className="w-3 h-3" /> Scheduled
                      </Badge>
                    )}
                  </div>

                  {/* Customer Row + Direct Call / WhatsApp */}
                  <div className="flex items-start justify-between gap-2 pt-1 border-t border-slate-200 dark:border-slate-800">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-extrabold text-sm text-foreground hover:text-amber-500 transition-colors">
                          {customerName}
                        </span>
                        {isNewCustomer && (
                          <Badge
                            variant="outline"
                            className="bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-300 dark:border-amber-700 font-extrabold text-[9px] tracking-wide uppercase px-1.5 py-0.2 rounded gap-0.5 shrink-0"
                          >
                            <UserPlus className="w-2.5 h-2.5 text-amber-500" />
                            + NEW
                          </Badge>
                        )}
                      </div>
                      <div className="text-xs font-mono text-muted-foreground mt-0.5">
                        {customerPhone}
                      </div>
                    </div>

                    {customerPhone !== '—' && (
                      <div className="flex items-center gap-1.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          title="Call customer"
                          onClick={(e) => handleCall(e, customerPhone, customerName)}
                          className="p-2 rounded-lg bg-muted hover:bg-emerald-500/20 hover:text-emerald-500 text-muted-foreground transition-colors cursor-pointer"
                          aria-label={`Call ${customerName}`}
                        >
                          <PhoneCall className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          title="Message on WhatsApp"
                          onClick={(e) => handleWhatsApp(e, customerPhone, customerName, apt.time)}
                          className="p-2 rounded-lg bg-muted hover:bg-emerald-500/20 hover:text-emerald-500 text-muted-foreground transition-colors cursor-pointer"
                          aria-label={`WhatsApp message ${customerName}`}
                        >
                          <WhatsAppIcon className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Services & Stylist */}
                  <div className="space-y-1.5 text-xs">
                    <div className="flex items-center gap-1.5 text-muted-foreground text-[11px]">
                      <Scissors className="w-3 h-3 text-amber-500 shrink-0" />
                      <span className="font-medium">Stylist:</span>
                      <span className="font-bold text-foreground">{employee ? employee.name : 'Unassigned'}</span>
                    </div>

                    <div className="flex flex-wrap gap-1">
                      {bookedServices.length > 0 ? (
                        bookedServices.map((svc) => (
                          <Badge
                            key={svc.id}
                            variant="outline"
                            className="text-[10px] font-semibold bg-muted/60 text-foreground border-slate-300 dark:border-slate-700 px-1.5 py-0.2"
                          >
                            {svc.name}
                          </Badge>
                        ))
                      ) : (
                        <span className="text-muted-foreground italic text-[11px]">
                          {apt.notes || 'Salon Service'}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Amount, Payment Status & Action Buttons */}
                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                    <div>
                      <div className="text-sm font-black text-foreground">
                        ₹{safePrice(apt.total)}
                      </div>
                      <div>
                        {paymentInfo.isPaid ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                            Paid
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-600 dark:text-amber-400">
                            <span className="w-1.5 h-1.5 rounded-full bg-amber-500"></span>
                            ₹{safePrice(paymentInfo.pendingAmount)} Pending
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 flex-wrap justify-end" onClick={(e) => e.stopPropagation()}>
                      {isNewCustomer && !isStaff && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setRegisteringAppointment(apt)}
                          className="h-8 text-[10px] font-bold border-amber-400 dark:border-amber-700 text-amber-800 dark:text-amber-300 bg-amber-50/60 dark:bg-amber-950/30 px-2 gap-1 shadow-2xs"
                          title="Add customer to database"
                        >
                          <UserPlus className="w-3 h-3 text-amber-500" />
                          <span>+ Customer</span>
                        </Button>
                      )}
                      {!paymentInfo.isPaid && onPay && (
                        <Button
                          size="sm"
                          onClick={() => onPay(apt)}
                          className="h-8 text-xs font-extrabold bg-emerald-600 hover:bg-emerald-700 text-white px-2.5 shadow-xs"
                        >
                          <DollarSign className="w-3.5 h-3.5 mr-0.5" /> Pay / Edit Price
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => onManage(apt)}
                        className="h-8 text-xs font-bold border-slate-300 dark:border-slate-700 px-2.5 hover:border-amber-500"
                      >
                        Manage
                      </Button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop & Tablet Table (Preserved 100%) */}
          <div className="hidden rounded-2xl border-2 border-slate-300 dark:border-slate-700 bg-card shadow-sm overflow-hidden">
            <div className="overflow-x-auto scrollbar-thin">
              <table className="w-full text-xs text-left min-w-[700px]">
                <thead>
                  <tr className="border-b-2 border-slate-300 dark:border-slate-700 bg-muted/40 text-foreground font-bold">
                    <th className="py-3 px-3.5">Time Slot</th>
                    <th className="py-3 px-3.5">Customer & Contact</th>
                    <th className="py-3 px-3.5">Booked Service(s)</th>
                    <th className="py-3 px-3.5">Assigned Stylist</th>
                    <th className="py-3 px-3.5 text-center">Status</th>
                    <th className="py-3 px-3.5">Amount & Payment</th>
                    <th className="py-3 px-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {filteredAppointments.map((apt) => {
                    const matchedCustomer = findMatchingCustomer(apt, customers);
                    const isNewCustomer = !matchedCustomer;
                    const employee = employees.find((e) => e.id === apt.employeeId);
                    const bookedServices = (apt.serviceIds || [])
                      .map((id) => services.find((s) => s.id === id))
                      .filter((s): s is SalonService => Boolean(s));

                    const customerName =
                      matchedCustomer?.name || apt.customerName || apt.notes?.match(/Public Booking:\s*([^(,]+)/)?.[1]?.trim() || 'Walk-in Customer';
                    const customerPhone = matchedCustomer?.phone || apt.phone || apt.notes?.match(/\(([^)]+)\)/)?.[1]?.trim() || '—';
                    const paymentInfo = getAppointmentPaymentInfo(apt, tallyItems);

                    return (
                      <tr
                        key={apt.id}
                        onClick={() => onManage(apt)}
                        className="hover:bg-muted/40 transition-colors cursor-pointer group"
                      >
                        {/* Column 1: Time Slot */}
                        <td className="py-3.5 px-3.5 whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            <div className="p-2 rounded-xl bg-amber-500/10 text-amber-500 border border-amber-500/20 group-hover:scale-105 transition-transform">
                              <Clock className="w-4 h-4" />
                            </div>
                            <div>
                              <div className="font-black text-sm text-foreground">
                                {apt.time || 'Flexible'}
                              </div>
                              <div className="text-[10px] font-semibold text-muted-foreground flex items-center gap-1">
                                <span className="inline-block w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                                Today
                              </div>
                            </div>
                          </div>
                        </td>

                        {/* Column 2: Customer Name & Phone */}
                        <td className="py-3.5 px-3.5">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-extrabold text-foreground group-hover:text-amber-500 transition-colors">
                              {customerName}
                            </span>
                            {isNewCustomer && (
                              <Badge
                                variant="outline"
                                className="bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-300 dark:border-amber-700 font-extrabold text-[9px] tracking-wide uppercase px-1.5 py-0.5 rounded gap-0.5 shrink-0"
                              >
                                <UserPlus className="w-2.5 h-2.5 text-amber-500" />
                                + NEW CUSTOMER
                              </Badge>
                            )}
                          </div>
                          <div className="flex items-center gap-2 mt-1">
                            <span className="text-[11px] font-mono text-muted-foreground">
                              {customerPhone}
                            </span>
                            {customerPhone !== '—' && (
                              <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                                <button
                                  type="button"
                                  title="Call customer"
                                  onClick={(e) => handleCall(e, customerPhone, customerName)}
                                  className="p-1 rounded-md bg-muted hover:bg-emerald-500/20 hover:text-emerald-500 text-muted-foreground transition-colors"
                                >
                                  <PhoneCall className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  title="Message on WhatsApp"
                                  onClick={(e) => handleWhatsApp(e, customerPhone, customerName, apt.time)}
                                  className="p-1 rounded-md bg-muted hover:bg-emerald-500/20 hover:text-emerald-500 text-muted-foreground transition-colors"
                                >
                                  <WhatsAppIcon className="w-3 h-3" />
                                </button>
                              </div>
                            )}
                          </div>
                        </td>

                        {/* Column 3: Booked Services */}
                        <td className="py-3.5 px-3.5 max-w-[200px]">
                          <div className="flex flex-wrap gap-1">
                            {bookedServices.length > 0 ? (
                              bookedServices.map((svc) => (
                                <Badge
                                  key={svc.id}
                                  variant="outline"
                                  className="text-[10px] font-semibold bg-muted/60 text-foreground border-slate-300 dark:border-slate-700 px-1.5 py-0.5"
                                >
                                  {svc.name}
                                </Badge>
                              ))
                            ) : (
                              <span className="text-muted-foreground italic text-[11px]">
                                {apt.notes || 'Salon Service'}
                              </span>
                            )}
                          </div>
                        </td>

                        {/* Column 4: Assigned Stylist */}
                        <td className="py-3.5 px-3.5 whitespace-nowrap">
                          <div className="font-bold text-foreground flex items-center gap-1.5">
                            <Scissors className="w-3 h-3 text-amber-500" />
                            <span>{employee ? employee.name : 'Unassigned'}</span>
                          </div>
                          {employee && (
                            <div className="text-[10px] text-muted-foreground capitalize">
                              {employee.role}
                            </div>
                          )}
                        </td>

                        {/* Column 5: Status */}
                        <td className="py-3.5 px-3.5 text-center whitespace-nowrap">
                          {apt.status === 'completed' ? (
                            <Badge className="bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 font-bold text-[10px] gap-1">
                              <CheckCircle2 className="w-3 h-3" /> Completed
                            </Badge>
                          ) : (
                            <Badge className="bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30 font-bold text-[10px] gap-1">
                              <Clock className="w-3 h-3" /> Scheduled
                            </Badge>
                          )}
                        </td>

                        {/* Column 6: Amount & Payment */}
                        <td className="py-3.5 px-3.5 whitespace-nowrap">
                          <div className="font-black text-foreground">
                            ₹{safePrice(apt.total)}
                          </div>
                          <div className="mt-0.5">
                            {paymentInfo.isPaid ? (
                              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                                Fully Paid
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-600 dark:text-amber-400">
                                <span className="w-1.5 h-1.5 rounded-full bg-amber-500"></span>
                                ₹{safePrice(paymentInfo.pendingAmount)} Pending
                              </span>
                            )}
                          </div>
                        </td>

                        {/* Column 7: Actions */}
                        <td className="py-3.5 px-3.5 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                          <div className="flex items-center justify-end gap-1.5">
                            {isNewCustomer && !isStaff && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => setRegisteringAppointment(apt)}
                                className="h-7 text-[10px] font-bold border-amber-400 dark:border-amber-700 text-amber-800 dark:text-amber-300 bg-amber-50/60 dark:bg-amber-950/30 hover:bg-amber-100 dark:hover:bg-amber-900/40 px-2 gap-1 shadow-2xs"
                                title="Add customer to database"
                              >
                                <UserPlus className="w-3 h-3 text-amber-500" />
                                <span className="hidden sm:inline">Add to Customer Database</span>
                                <span className="sm:hidden">+ Customer</span>
                              </Button>
                            )}
                            {!paymentInfo.isPaid && onPay && (
                              <Button
                                size="sm"
                                onClick={() => onPay(apt)}
                                className="h-7 text-[11px] font-extrabold bg-emerald-600 hover:bg-emerald-700 text-white px-2.5 shadow-xs"
                              >
                                <DollarSign className="w-3 h-3 mr-0.5" /> Pay / Edit Price
                              </Button>
                            )}
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => onManage(apt)}
                              className="h-7 text-[11px] font-bold border-slate-300 dark:border-slate-700 px-2.5 hover:border-amber-500"
                            >
                              Manage
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        /* Empty State */
        <div className="text-center py-16 px-4 rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-700 bg-card shadow-sm space-y-4">
          <div className="w-14 h-14 mx-auto rounded-full bg-amber-500/10 text-amber-500 flex items-center justify-center">
            <Clock className="w-7 h-7" />
          </div>
          <div className="max-w-md mx-auto space-y-1">
            <h3 className="text-lg font-black text-foreground">
              {allTodayAppointments.length === 0
                ? "No Appointments Scheduled For Today"
                : "No Matching Appointments Found"}
            </h3>
            <p className="text-xs text-muted-foreground">
              {allTodayAppointments.length === 0
                ? "There are currently no salon client visits booked for today. Book a walk-in or new appointment to get started."
                : "Try clearing your search query or adjusting your filters to see other appointments for today."}
            </p>
          </div>
          <div>
            {allTodayAppointments.length === 0 ? (
              <Button
                onClick={onSwitchToBook}
                className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-extrabold text-xs h-9 gap-1.5 shadow-md"
              >
                <Plus className="w-4 h-4" /> Book Appointment for Today
              </Button>
            ) : (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setSearchQuery('');
                  setSelectedStaff('all');
                  setStatusFilter('all');
                  setPaymentFilter('all');
                }}
                className="text-xs font-semibold"
              >
                Clear All Filters
              </Button>
            )}
          </div>
        </div>
      )}

      {/* Pre-filled Customer Registration Modal */}
      <RegisterCustomerModal
        isOpen={Boolean(registeringAppointment)}
        onClose={() => setRegisteringAppointment(null)}
        appointment={registeringAppointment}
      />
    </div>
  );
}
