import React, { useState, useMemo } from 'react';
import { format, addDays, startOfToday } from 'date-fns';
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
  UserPlus,
  Scissors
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

interface UpcomingAppointmentsViewProps {
  onManage: (appointment: Appointment) => void;
  onPay?: (appointment: Appointment) => void;
  onSwitchToBook: () => void;
  mode?: 'all' | 'future_only';
}

export function UpcomingAppointmentsView({
  onManage,
  onPay,
  onSwitchToBook,
  mode = 'future_only'
}: UpcomingAppointmentsViewProps) {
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
  const [dateFilter, setDateFilter] = useState<'all' | 'today' | 'tomorrow' | 'week' | 'month' | 'include_today'>('all');
  const [selectedStaff, setSelectedStaff] = useState<string>('all');
  const [paymentFilter, setPaymentFilter] = useState<'all' | 'paid' | 'pending'>('all');
  const [registeringAppointment, setRegisteringAppointment] = useState<Appointment | null>(null);

  const todayStr = useMemo(() => format(new Date(), 'yyyy-MM-dd'), []);
  const tomorrowStr = useMemo(() => format(addDays(startOfToday(), 1), 'yyyy-MM-dd'), []);
  const nextWeekStr = useMemo(() => format(addDays(startOfToday(), 7), 'yyyy-MM-dd'), []);
  const nextMonthStr = useMemo(() => format(addDays(startOfToday(), 30), 'yyyy-MM-dd'), []);

  // Filter for active upcoming appointments
  const allUpcomingAppointments = useMemo(() => {
    return (appointments || [])
      .filter((apt) => {
        if (!apt) return false;
        // Do not include cancelled appointments as active upcoming bookings
        if (apt.status === 'cancelled') return false;
        // If completed already, it belongs in history
        if (apt.status === 'completed') return false;

        const aptDate = apt.date || '';
        // If future_only and not explicitly including today via filter, show future bookings (> today)
        if (mode === 'future_only') {
          if (aptDate <= todayStr) return false;
        } else {
          // Otherwise active if date is today or in the future
          if (aptDate < todayStr) return false;
        }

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
        // Nearest upcoming first
        const dateComp = (a.date || '').localeCompare(b.date || '');
        if (dateComp !== 0) return dateComp;
        return (a.time || '').localeCompare(b.time || '');
      });
  }, [appointments, todayStr, mode, isStaff, currentStaffId, currentStaffName, isManager, managerShopId]);

  // Filtered upcoming appointments based on user selection
  const filteredAppointments = useMemo(() => {
    return (appointments || [])
      .filter((apt) => {
        if (!apt || apt.status === 'cancelled' || apt.status === 'completed') return false;
        const aptDate = apt.date || '';

        // If dateFilter is 'include_today', include today as well as future
        if (dateFilter === 'include_today') {
          if (aptDate < todayStr) return false;
        } else if (dateFilter === 'today') {
          if (aptDate !== todayStr) return false;
        } else if (dateFilter === 'tomorrow') {
          if (aptDate !== tomorrowStr) return false;
        } else if (dateFilter === 'week') {
          const minDate = mode === 'future_only' ? tomorrowStr : todayStr;
          if (aptDate > nextWeekStr || aptDate < minDate) return false;
        } else if (dateFilter === 'month') {
          const minDate = mode === 'future_only' ? tomorrowStr : todayStr;
          if (aptDate > nextMonthStr || aptDate < minDate) return false;
        } else {
          // 'all'
          if (mode === 'future_only') {
            if (aptDate <= todayStr) return false;
          } else {
            if (aptDate < todayStr) return false;
          }
        }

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
      })
      .sort((a, b) => {
        const getPriority = (apt: Appointment) => {
          const paymentInfo = getAppointmentPaymentInfo(apt, tallyItems);
          return paymentInfo.isPaid || apt.status === 'completed' ? 1 : 0;
        };
        const priorityDifference = getPriority(a) - getPriority(b);
        if (priorityDifference !== 0) return priorityDifference;

        const dateComp = (a.date || '').localeCompare(b.date || '');
        if (dateComp !== 0) return dateComp;
        return (a.time || '').localeCompare(b.time || '');
    });
  }, [appointments, customers, tallyItems, searchQuery, dateFilter, selectedStaff, paymentFilter, todayStr, tomorrowStr, nextWeekStr, nextMonthStr, mode]);

  // KPI Metrics
  const metrics = useMemo(() => {
    const totalCount = allUpcomingAppointments.length;
    const tomorrowCount = (appointments || []).filter((a) => a && a.status !== 'cancelled' && a.status !== 'completed' && a.date === tomorrowStr).length;
    const weekCount = (appointments || []).filter((a) => a && a.status !== 'cancelled' && a.status !== 'completed' && (a.date || '') > todayStr && (a.date || '') <= nextWeekStr).length;
    const projectedRevenue = allUpcomingAppointments.reduce((sum, a) => sum + (Number(a.total) || 0), 0);

    return { totalCount, tomorrowCount, weekCount, projectedRevenue };
  }, [allUpcomingAppointments, appointments, todayStr, tomorrowStr, nextWeekStr]);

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

  const handleWhatsApp = (e: React.MouseEvent, phone: string, name: string, date: string, time: string) => {
    e.stopPropagation();
    const normalized = normalizePhoneForWhatsApp(phone);
    if (!normalized.isValid) {
      toast.error('Customer phone number not available or invalid');
      return;
    }
    const salonName = localStorage.getItem('saloniq_shop_name') || 'ApplePai Salon';
    const text = encodeURIComponent(
      `Hello ${name}! Greetings from ${salonName}. This is regarding your salon appointment scheduled for ${safeFormat(date, 'dd MMM yyyy', date)} at ${time}. We look forward to seeing you!`
    );
    window.open(`https://wa.me/${normalized.normalized}?text=${text}`, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="space-y-6">
      {/* Top KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-4">
        <div className="p-3 sm:p-4 rounded-xl sm:rounded-2xl border-2 border-slate-300 dark:border-slate-700 bg-card shadow-sm flex items-center justify-between">
          <div>
            <p className="text-[10px] sm:text-xs font-semibold text-muted-foreground uppercase tracking-wider">
              Total Upcoming
            </p>
            <h3 className="text-xl sm:text-2xl font-extrabold text-foreground mt-0.5 sm:mt-1">
              {metrics.totalCount}
            </h3>
            <p className="text-[10px] sm:text-[11px] text-muted-foreground mt-0.5">
              Active scheduled bookings
            </p>
          </div>
          <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-xl sm:rounded-2xl bg-indigo-100 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shadow-xs shrink-0">
            <CalendarDays className="w-5 h-5 sm:w-6 sm:h-6" />
          </div>
        </div>

        <div className="p-3 sm:p-4 rounded-xl sm:rounded-2xl border-2 border-slate-300 dark:border-slate-700 bg-card shadow-sm flex items-center justify-between">
          <div>
            <p className="text-[10px] sm:text-xs font-semibold text-muted-foreground uppercase tracking-wider">
              {mode === 'future_only' ? 'Tomorrow & Next 7 Days' : 'Today & Tomorrow'}
            </p>
            <h3 className="text-xl sm:text-2xl font-extrabold text-amber-500 mt-0.5 sm:mt-1">
              {metrics.tomorrowCount} <span className="text-xs sm:text-sm font-normal text-muted-foreground">Tmrw</span> • {metrics.weekCount} <span className="text-xs sm:text-sm font-normal text-muted-foreground">{mode === 'future_only' ? '7-Day' : 'Today'}</span>
            </h3>
            <p className="text-[10px] sm:text-[11px] text-muted-foreground mt-0.5">
              Near-term scheduled visits
            </p>
          </div>
          <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-xl sm:rounded-2xl bg-amber-100 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center shadow-xs shrink-0">
            <Clock className="w-5 h-5 sm:w-6 sm:h-6" />
          </div>
        </div>

        <div className="p-3 sm:p-4 rounded-xl sm:rounded-2xl border-2 border-slate-300 dark:border-slate-700 bg-card shadow-sm flex items-center justify-between">
          <div>
            <p className="text-[10px] sm:text-xs font-semibold text-muted-foreground uppercase tracking-wider">
              Projected Revenue
            </p>
            <h3 className="text-xl sm:text-2xl font-extrabold text-emerald-600 dark:text-emerald-400 mt-0.5 sm:mt-1 truncate max-w-[140px] xs:max-w-none">
              ₹{safePrice(metrics.projectedRevenue)}
            </h3>
            <p className="text-[10px] sm:text-[11px] text-muted-foreground mt-0.5">
              From upcoming visits
            </p>
          </div>
          <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-xl sm:rounded-2xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shadow-xs shrink-0">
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
              placeholder="Search by customer name, mobile number, or appointment ID..."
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

          {/* Quick Date Filters */}
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar py-0.5">
            {(mode === 'future_only' ? [
              { id: 'all', label: 'All Upcoming' },
              { id: 'tomorrow', label: 'Tomorrow' },
              { id: 'week', label: 'Next 7 Days' },
              { id: 'month', label: 'Next 30 Days' },
              { id: 'include_today', label: 'Include Today' },
            ] as const : [
              { id: 'all', label: 'All Future' },
              { id: 'today', label: 'Today' },
              { id: 'tomorrow', label: 'Tomorrow' },
              { id: 'week', label: 'Next 7 Days' },
              { id: 'month', label: 'Next 30 Days' },
            ] as const).map((f) => {
              const isActive = dateFilter === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setDateFilter(f.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all border ${
                    isActive
                      ? 'bg-amber-500 text-slate-950 border-amber-500 shadow-xs'
                      : 'bg-muted/40 hover:bg-muted text-muted-foreground hover:text-foreground border-slate-300 dark:border-slate-700'
                  }`}
                >
                  {f.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Dropdown Filters (Staff & Payment Status) */}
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

            {(searchQuery || dateFilter !== 'all' || selectedStaff !== 'all' || paymentFilter !== 'all') && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setSearchQuery('');
                  setDateFilter('all');
                  setSelectedStaff('all');
                  setPaymentFilter('all');
                }}
                className="h-8 text-xs text-muted-foreground hover:text-foreground px-2 font-semibold"
              >
                Reset Filters
              </Button>
            )}
          </div>

          <div className="text-[11px] font-bold text-muted-foreground">
            Showing <span className="text-foreground">{filteredAppointments.length}</span> of {allUpcomingAppointments.length} upcoming appointments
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

              const isToday = apt.date === todayStr;
              const isTomorrow = apt.date === tomorrowStr;

              return (
                <div
                  key={apt.id}
                  onClick={() => onManage(apt)}
                  className="p-3.5 rounded-xl border-2 border-slate-300 dark:border-slate-700 bg-card shadow-xs hover:border-indigo-500/60 transition-all cursor-pointer space-y-3"
                >
                  {/* Header: Date & Time + Status Badge */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-black text-foreground">
                      <div className={`px-2 py-0.5 rounded-lg text-center shrink-0 text-[10px] font-extrabold ${
                        isToday
                          ? 'bg-amber-500/15 border border-amber-500/40 text-amber-600 dark:text-amber-400'
                          : isTomorrow
                          ? 'bg-indigo-500/15 border border-indigo-500/40 text-indigo-600 dark:text-indigo-400'
                          : 'bg-muted/80 border border-border text-foreground'
                      }`}>
                        {isToday ? 'Today' : isTomorrow ? 'Tomorrow' : safeFormat(apt.date, 'dd MMM')}
                      </div>
                      <div className="flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5 text-indigo-500" />
                        <span>{apt.time || 'Flexible'}</span>
                      </div>
                    </div>

                    {apt.status === 'completed' ? (
                      <Badge className="bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 font-bold text-[10px] gap-1 px-2 py-0.5">
                        <CheckCircle2 className="w-3 h-3" /> Completed
                      </Badge>
                    ) : (
                      <Badge className="bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 border border-indigo-500/30 font-bold text-[10px] gap-1 px-2 py-0.5">
                        <Clock className="w-3 h-3" /> Scheduled
                      </Badge>
                    )}
                  </div>

                  {/* Customer Row + Direct Call / WhatsApp */}
                  <div className="flex items-start justify-between gap-2 pt-1 border-t border-slate-200 dark:border-slate-800">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-extrabold text-sm text-foreground hover:text-indigo-500 transition-colors">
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
                          onClick={(e) => handleWhatsApp(e, customerPhone, customerName, apt.date, apt.time)}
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
                      <Scissors className="w-3 h-3 text-indigo-500 shrink-0" />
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
                          <DollarSign className="w-3.5 h-3.5 mr-0.5" /> Pay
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
                  <th className="py-3 px-3.5">Date & Time</th>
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

                  const isToday = apt.date === todayStr;
                  const isTomorrow = apt.date === tomorrowStr;

                  return (
                    <tr
                      key={apt.id}
                      onClick={() => onManage(apt)}
                      className="hover:bg-muted/60 transition-colors cursor-pointer group"
                      title="Click anywhere to open full appointment details"
                    >
                      {/* Date & Time */}
                      <td className="py-3.5 px-3.5 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <div className={`p-2 rounded-xl text-center shrink-0 min-w-[65px] ${
                            isToday
                              ? 'bg-amber-500/15 border border-amber-500/40 text-amber-600 dark:text-amber-400 font-extrabold'
                              : isTomorrow
                              ? 'bg-indigo-500/15 border border-indigo-500/40 text-indigo-600 dark:text-indigo-400 font-extrabold'
                              : 'bg-muted/80 border border-border text-foreground font-bold'
                          }`}>
                            <div className="text-[11px] leading-tight">
                              {isToday ? 'Today' : isTomorrow ? 'Tomorrow' : safeFormat(apt.date, 'dd MMM')}
                            </div>
                            <div className="text-[9px] font-normal opacity-80">
                              {safeFormat(apt.date, 'EEE')}
                            </div>
                          </div>
                          <div>
                            <div className="flex items-center gap-1 font-bold text-foreground text-xs">
                              <Clock className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                              <span>{apt.time}</span>
                            </div>
                            <div className="text-[10px] text-muted-foreground mt-0.5">
                              {safeFormat(apt.date, 'yyyy-MM-dd')}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Customer Name & Phone */}
                      <td className="py-3.5 px-3.5">
                        <div className="max-w-[170px]">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-bold text-xs text-foreground truncate group-hover:text-amber-500 transition-colors" title={customerName}>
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
                          <p className="text-[11px] text-muted-foreground font-mono truncate mt-0.5">
                            {customerPhone}
                          </p>
                          {/* Quick Call and WhatsApp Action Buttons */}
                          {customerPhone !== '—' && (
                            <div className="flex items-center gap-1.5 mt-1.5">
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="h-6 px-1.5 text-[10px] font-bold gap-1 text-emerald-600 dark:text-emerald-400 border-emerald-300 dark:border-emerald-800 bg-emerald-50/50 dark:bg-emerald-950/30 hover:bg-emerald-100"
                                onClick={(e) => handleCall(e, customerPhone, customerName)}
                                title={`Call ${customerPhone}`}
                              >
                                <PhoneCall className="w-2.5 h-2.5" /> Call
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="h-6 px-1.5 text-[10px] font-bold gap-1 text-[#25D366] border-emerald-300 dark:border-emerald-800 bg-emerald-50/50 dark:bg-emerald-950/30 hover:bg-emerald-100"
                                onClick={(e) => handleWhatsApp(e, customerPhone, customerName, apt.date, apt.time)}
                                title={`Message on WhatsApp`}
                              >
                                <WhatsAppIcon className="w-2.5 h-2.5" /> WhatsApp
                              </Button>
                            </div>
                          )}
                        </div>
                      </td>

                      {/* Booked Services */}
                      <td className="py-3.5 px-3.5">
                        <div className="max-w-[200px]">
                          {bookedServices.length > 0 ? (
                            <div className="space-y-1">
                              <div className="flex flex-wrap gap-1">
                                {bookedServices.slice(0, 2).map((srv) => (
                                  <Badge
                                    key={srv.id}
                                    variant="outline"
                                    className="text-[10px] font-semibold bg-muted/50 border-slate-300 dark:border-slate-700 px-1.5 py-0"
                                  >
                                    {srv.name}
                                  </Badge>
                                ))}
                                {bookedServices.length > 2 && (
                                  <Badge
                                    variant="outline"
                                    className="text-[9px] font-bold bg-amber-500/10 text-amber-600 border-amber-300 px-1 py-0"
                                  >
                                    +{bookedServices.length - 2} more
                                  </Badge>
                                )}
                              </div>
                              <p className="text-[10px] text-muted-foreground">
                                {bookedServices.reduce((sum, s) => sum + (s.duration || 0), 0)} mins total
                              </p>
                            </div>
                          ) : (
                            <span className="text-muted-foreground text-xs italic">Salon Service</span>
                          )}
                        </div>
                      </td>

                      {/* Stylist */}
                      <td className="py-3.5 px-3.5 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <div className="w-7 h-7 rounded-full bg-indigo-100 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300 flex items-center justify-center font-bold text-xs shrink-0">
                            {employee?.name ? employee.name.charAt(0) : <User className="w-3.5 h-3.5" />}
                          </div>
                          <div className="min-w-0">
                            <p className="font-bold text-xs text-foreground truncate max-w-[110px]" title={employee?.name || 'Stylist'}>
                              {employee?.name || 'Unassigned'}
                            </p>
                            <p className="text-[10px] text-muted-foreground truncate">
                              {employee?.role || 'Salon Specialist'}
                            </p>
                          </div>
                        </div>
                      </td>

                      {/* Status */}
                      <td className="py-3.5 px-3.5 text-center whitespace-nowrap">
                        <Badge className="bg-indigo-100 dark:bg-indigo-950/70 text-indigo-800 dark:text-indigo-300 border-indigo-300 dark:border-indigo-800 font-bold px-2.5 py-0.5">
                          <Clock className="w-3 h-3 mr-1" /> Scheduled
                        </Badge>
                      </td>

                      {/* Amount & Payment */}
                      <td className="py-3.5 px-3.5 whitespace-nowrap">
                        <p className="font-extrabold text-sm text-foreground">
                          ₹{safePrice(apt.total)}
                        </p>
                        <div className="mt-0.5">
                          {paymentInfo.isPaid ? (
                            <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-0.5">
                              <CheckCircle2 className="w-3 h-3" /> Paid
                            </span>
                          ) : paymentInfo.isPartial ? (
                            <span className="text-[10px] font-bold text-amber-600 dark:text-amber-400">
                              ₹{safePrice(paymentInfo.pendingAmount)} Pending
                            </span>
                          ) : (
                            <span className="text-[10px] font-semibold text-amber-600 dark:text-amber-400">
                              Payment Due
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Actions */}
                      <td className="py-3.5 px-3.5 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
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
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-7 text-xs font-bold px-3 border-slate-300 dark:border-slate-700 hover:border-amber-500 hover:text-amber-600"
                            onClick={() => onManage(apt)}
                            title="Open full appointment details"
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
        <div className="p-12 text-center border-2 border-dashed border-slate-300 dark:border-slate-700 rounded-2xl bg-card/50 flex flex-col items-center justify-center space-y-3">
          <div className="w-14 h-14 rounded-2xl bg-amber-500/10 text-amber-500 flex items-center justify-center">
            <CalendarDays className="w-7 h-7" />
          </div>
          <h3 className="font-extrabold text-base text-foreground">
            {allUpcomingAppointments.length === 0
              ? 'No Upcoming Appointments'
              : 'No Appointments Match Your Filters'}
          </h3>
          <p className="text-xs text-muted-foreground max-w-sm">
            {allUpcomingAppointments.length === 0
              ? 'There are no upcoming customer appointments scheduled yet. Click below to schedule a new appointment.'
              : 'Try clearing your search query or adjusting the date/stylist filters to see more appointments.'}
          </p>
          <div className="pt-2">
            {allUpcomingAppointments.length === 0 ? (
              <Button
                size="sm"
                onClick={onSwitchToBook}
                className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs h-9 px-4 gap-1.5 shadow-sm"
              >
                <Plus className="w-4 h-4" /> Book Appointment Now
              </Button>
            ) : (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setSearchQuery('');
                  setDateFilter('all');
                  setSelectedStaff('all');
                  setPaymentFilter('all');
                }}
                className="text-xs font-semibold"
              >
                Clear Filters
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
