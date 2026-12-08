import React, { useState, useMemo } from 'react';
import { format, subDays, startOfToday } from 'date-fns';
import { 
  History, 
  Clock, 
  User, 
  PhoneCall, 
  Search, 
  Scissors, 
  CheckCircle2, 
  XCircle,
  SlidersHorizontal,
  ChevronLeft,
  ChevronRight,
  DollarSign,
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

interface AppointmentsHistoryViewProps {
  onManage: (appointment: Appointment) => void;
  onPay?: (appointment: Appointment) => void;
}

const ITEMS_PER_PAGE = 10;

export function AppointmentsHistoryView({ onManage, onPay }: AppointmentsHistoryViewProps) {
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

  // Filters & State
  const [searchQuery, setSearchQuery] = useState('');
  const [dateFilter, setDateFilter] = useState<'all' | 'today' | 'yesterday' | 'week' | 'month'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'completed' | 'cancelled' | 'scheduled'>('all');
  const [selectedStaff, setSelectedStaff] = useState<string>('all');
  const [paymentFilter, setPaymentFilter] = useState<'all' | 'paid' | 'pending'>('all');
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [registeringAppointment, setRegisteringAppointment] = useState<Appointment | null>(null);

  const todayStr = useMemo(() => format(new Date(), 'yyyy-MM-dd'), []);
  const yesterdayStr = useMemo(() => format(subDays(startOfToday(), 1), 'yyyy-MM-dd'), []);
  const lastWeekStr = useMemo(() => format(subDays(startOfToday(), 7), 'yyyy-MM-dd'), []);
  const lastMonthStr = useMemo(() => format(subDays(startOfToday(), 30), 'yyyy-MM-dd'), []);

  // Filter for historical appointments:
  // Includes completed appointments, cancelled appointments, or appointments with date < today
  const allHistoryAppointments = useMemo(() => {
    return (appointments || [])
      .filter((apt) => {
        if (!apt) return false;
        // If status is completed or cancelled, it's history
        if (apt.status === 'completed' || apt.status === 'cancelled') {
          // Check staff match
        } else if (apt.date < todayStr) {
          // Check staff match
        } else {
          return false;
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
        // Most recent first
        const dateComp = (b.date || '').localeCompare(a.date || '');
        if (dateComp !== 0) return dateComp;
        return (b.time || '').localeCompare(a.time || '');
      });
  }, [appointments, todayStr, isStaff, currentStaffId, currentStaffName, isManager, managerShopId]);

  // Filtered dataset
  const filteredAppointments = useMemo(() => {
    return allHistoryAppointments.filter((apt) => {
      const customer = customers.find((c) => c.id === apt.customerId);
      const customerName =
        apt.customerName || customer?.name || apt.notes?.match(/Public Booking:\s*([^(]+)/)?.[1]?.trim() || 'Walk-in Customer';
      const customerPhone = apt.phone || customer?.phone || apt.notes?.match(/\(([^)]+)\)/)?.[1]?.trim() || '';
      const aptDate = apt.date || '';

      // Text search
      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase().trim();
        const matchesName = customerName.toLowerCase().includes(query);
        const matchesPhone = customerPhone.replace(/\D/g, '').includes(query.replace(/\D/g, ''));
        const matchesNotes = (apt.notes || '').toLowerCase().includes(query);
        const matchesId = (apt.id || '').toLowerCase().includes(query);
        if (!matchesName && !matchesPhone && !matchesNotes && !matchesId) return false;
      }

      // Date filter
      if (dateFilter === 'today') {
        if (aptDate !== todayStr) return false;
      } else if (dateFilter === 'yesterday') {
        if (aptDate !== yesterdayStr) return false;
      } else if (dateFilter === 'week') {
        if (aptDate < lastWeekStr || aptDate > todayStr) return false;
      } else if (dateFilter === 'month') {
        if (aptDate < lastMonthStr || aptDate > todayStr) return false;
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
  }, [allHistoryAppointments, customers, tallyItems, searchQuery, dateFilter, statusFilter, selectedStaff, paymentFilter, todayStr, yesterdayStr, lastWeekStr, lastMonthStr]);

  // Reset to page 1 when filters change
  React.useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, dateFilter, statusFilter, selectedStaff, paymentFilter]);

  // Pagination calculation
  const totalPages = Math.ceil(filteredAppointments.length / ITEMS_PER_PAGE) || 1;
  const paginatedAppointments = useMemo(() => {
    const startIdx = (currentPage - 1) * ITEMS_PER_PAGE;
    return filteredAppointments.slice(startIdx, startIdx + ITEMS_PER_PAGE);
  }, [filteredAppointments, currentPage]);

  const renderPaginationControls = (position: 'top' | 'bottom') => {
    if (totalPages <= 1) return null;

    return (
      <div
        className={`flex items-center justify-between text-xs ${
          position === 'top'
            ? 'p-2.5 sm:p-3 bg-card border-2 border-slate-300 dark:border-slate-700 rounded-xl shadow-xs'
            : 'p-3 bg-muted/30 border-t border-slate-200 dark:border-slate-800'
        }`}
      >
        <span className="text-muted-foreground text-[11px]">
          Page <strong className="text-foreground">{currentPage}</strong> of{" "}
          <strong className="text-foreground">{totalPages}</strong> (
          {filteredAppointments.length} total)
        </span>

        <div className="flex items-center gap-1.5">
          <Button
            variant="outline"
            size="sm"
            disabled={currentPage === 1}
            onClick={() => {
              setCurrentPage((p) => Math.max(1, p - 1));
              if (position === 'bottom') {
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }
            }}
            className="h-7 px-2 text-xs font-bold cursor-pointer disabled:cursor-not-allowed"
          >
            <ChevronLeft className="w-3.5 h-3.5 mr-0.5" /> Previous
          </Button>

          <div className="flex items-center gap-1">
            {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
              let pageNum = i + 1;
              if (totalPages > 5 && currentPage > 3) {
                pageNum = Math.min(totalPages - 4 + i, Math.max(1, currentPage - 2 + i));
              }
              return (
                <button
                  key={`${position}-page-${pageNum}`}
                  type="button"
                  onClick={() => {
                    setCurrentPage(pageNum);
                    if (position === 'bottom') {
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }
                  }}
                  className={`w-7 h-7 rounded-md font-bold text-xs transition-colors cursor-pointer ${
                    currentPage === pageNum
                      ? 'bg-amber-500 text-slate-950 shadow-xs'
                      : 'bg-muted hover:bg-muted/80 text-muted-foreground'
                  }`}
                >
                  {pageNum}
                </button>
              );
            })}
          </div>

          <Button
            variant="outline"
            size="sm"
            disabled={currentPage === totalPages}
            onClick={() => {
              setCurrentPage((p) => Math.min(totalPages, p + 1));
              if (position === 'bottom') {
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }
            }}
            className="h-7 px-2 text-xs font-bold cursor-pointer disabled:cursor-not-allowed"
          >
            Next <ChevronRight className="w-3.5 h-3.5 ml-0.5" />
          </Button>
        </div>
      </div>
    );
  };

  // KPI Metrics
  const metrics = useMemo(() => {
    const totalCount = allHistoryAppointments.length;
    const completedCount = allHistoryAppointments.filter((a) => a.status === 'completed').length;
    const cancelledCount = allHistoryAppointments.filter((a) => a.status === 'cancelled').length;
    const totalRevenue = allHistoryAppointments
      .filter((a) => a.status === 'completed')
      .reduce((sum, a) => sum + (Number(a.total) || 0), 0);

    return { totalCount, completedCount, cancelledCount, totalRevenue };
  }, [allHistoryAppointments]);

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
      `Hello ${name}! Thank you for choosing ${salonName}. This is regarding your appointment on ${safeFormat(date, 'dd MMM yyyy', date)} at ${time}. Hope you enjoyed our services!`
    );
    window.open(`https://wa.me/${normalized.normalized}?text=${text}`, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="space-y-6">
      {/* Top KPI Metrics */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
        <div className="p-4 rounded-2xl border-2 border-slate-300 dark:border-slate-700 bg-card shadow-sm">
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
            Total Past Visits
          </p>
          <h3 className="text-2xl font-extrabold text-foreground mt-1">
            {metrics.totalCount}
          </h3>
          <p className="text-[11px] text-muted-foreground mt-0.5">
            Historical appointment logs
          </p>
        </div>

        <div className="p-4 rounded-2xl border-2 border-slate-300 dark:border-slate-700 bg-card shadow-sm">
          <p className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 uppercase tracking-wider">
            Completed Services
          </p>
          <h3 className="text-2xl font-extrabold text-emerald-600 dark:text-emerald-400 mt-1">
            {metrics.completedCount}
          </h3>
          <p className="text-[11px] text-muted-foreground mt-0.5">
            Successfully fulfilled
          </p>
        </div>

        <div className="p-4 rounded-2xl border-2 border-slate-300 dark:border-slate-700 bg-card shadow-sm">
          <p className="text-xs font-semibold text-rose-600 dark:text-rose-400 uppercase tracking-wider">
            Cancelled Bookings
          </p>
          <h3 className="text-2xl font-extrabold text-rose-600 dark:text-rose-400 mt-1">
            {metrics.cancelledCount}
          </h3>
          <p className="text-[11px] text-muted-foreground mt-0.5">
            Cancelled or no-shows
          </p>
        </div>

        <div className="p-4 rounded-2xl border-2 border-slate-300 dark:border-slate-700 bg-card shadow-sm">
          <p className="text-xs font-semibold text-amber-500 uppercase tracking-wider">
            Realized Revenue
          </p>
          <h3 className="text-2xl font-extrabold text-amber-500 mt-1">
            ₹{safePrice(metrics.totalRevenue)}
          </h3>
          <p className="text-[11px] text-muted-foreground mt-0.5">
            From completed visits
          </p>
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
              placeholder="Search history by customer name, phone, appointment ID, or service notes..."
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
            {([
              { id: 'all', label: 'All Time' },
              { id: 'today', label: 'Today' },
              { id: 'yesterday', label: 'Yesterday' },
              { id: 'week', label: 'Last 7 Days' },
              { id: 'month', label: 'Last 30 Days' },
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

        {/* Dropdown Filters (Status, Staff, Payment) */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200 dark:border-slate-800 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-bold text-muted-foreground flex items-center gap-1 text-[11px] uppercase tracking-wider">
              <SlidersHorizontal className="w-3.5 h-3.5 text-amber-500" /> Filter:
            </span>

            {/* Status Filter */}
            <Select value={statusFilter} onValueChange={(v: typeof statusFilter) => setStatusFilter(v)}>
              <SelectTrigger className="w-[140px] h-8 text-xs border-slate-300 dark:border-slate-700 bg-background">
                <SelectValue placeholder="All Statuses" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all" className="text-xs">All Statuses</SelectItem>
                <SelectItem value="completed" className="text-xs text-emerald-600 dark:text-emerald-400 font-semibold">Completed</SelectItem>
                <SelectItem value="cancelled" className="text-xs text-rose-600 dark:text-rose-400 font-semibold">Cancelled</SelectItem>
                <SelectItem value="scheduled" className="text-xs text-indigo-600 dark:text-indigo-400 font-semibold">Past Scheduled</SelectItem>
              </SelectContent>
            </Select>

            {/* Stylist Filter (Omitted on Staff Dashboard) */}
            {!isStaff && (
              <Select value={selectedStaff} onValueChange={setSelectedStaff}>
                <SelectTrigger className="w-[160px] h-8 text-xs border-slate-300 dark:border-slate-700 bg-background">
                  <SelectValue placeholder="All Stylists" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all" className="text-xs">All Stylists</SelectItem>
                  {employees.map((emp) => (
                    <SelectItem key={emp.id} value={emp.id} className="text-xs">
                      {emp.name} ({emp.role})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}

            {/* Payment Filter */}
            <Select value={paymentFilter} onValueChange={(v: typeof paymentFilter) => setPaymentFilter(v)}>
              <SelectTrigger className="w-[140px] h-8 text-xs border-slate-300 dark:border-slate-700 bg-background">
                <SelectValue placeholder="All Payments" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all" className="text-xs">All Payments</SelectItem>
                <SelectItem value="paid" className="text-xs text-emerald-600 font-semibold">Paid</SelectItem>
                <SelectItem value="pending" className="text-xs text-amber-600 font-semibold">Pending Balance</SelectItem>
              </SelectContent>
            </Select>

            {(searchQuery || dateFilter !== 'all' || statusFilter !== 'all' || selectedStaff !== 'all' || paymentFilter !== 'all') && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setSearchQuery('');
                  setDateFilter('all');
                  setStatusFilter('all');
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
            Showing <span className="text-foreground">{filteredAppointments.length}</span> recorded visits
          </div>
        </div>
      </div>

      {/* History Table Container */}
      {filteredAppointments.length > 0 ? (
        <div className="space-y-4">
          {/* Top Pagination Controls */}
          {renderPaginationControls('top')}

          {/* Compact appointment cards across mobile and large screens */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
            {paginatedAppointments.map((apt) => {
              const matchedCustomer = findMatchingCustomer(apt, customers);
              const isNewCustomer = !matchedCustomer;
              const employee = employees.find((e) => e.id === apt.employeeId);
              const bookedServices = (apt.serviceIds || [])
                .map((id) => services.find((s) => s.id === id))
                .filter((s): s is SalonService => Boolean(s));

              const isCancelled = apt.status === 'cancelled';
              const isCompleted = apt.status === 'completed';

              const customerName =
                matchedCustomer?.name || apt.customerName || apt.notes?.match(/Public Booking:\s*([^(,]+)/)?.[1]?.trim() || 'Walk-in Customer';
              const customerPhone = matchedCustomer?.phone || apt.phone || apt.notes?.match(/\(([^)]+)\)/)?.[1]?.trim() || '—';
              const paymentInfo = getAppointmentPaymentInfo(apt, tallyItems);

              return (
                <div
                  key={`mobile-${apt.id}`}
                  className={`p-3.5 rounded-xl border-2 border-slate-300 dark:border-slate-700 space-y-3 transition-colors ${
                    isCancelled ? 'bg-rose-50/30 dark:bg-rose-950/20' : 'bg-card'
                  }`}
                >
                  {/* Top Bar: Date, Time & Status */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-foreground">
                      <Clock className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                      <span>{safeFormat(apt.date, 'dd MMM yyyy')}</span>
                      <span className="text-muted-foreground">•</span>
                      <span>{apt.time}</span>
                    </div>

                    <div className="shrink-0">
                      {isCompleted ? (
                        <Badge className="bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800 font-bold text-[10px] px-2 py-0.5">
                          <CheckCircle2 className="w-3 h-3 mr-1" /> Completed
                        </Badge>
                      ) : isCancelled ? (
                        <Badge className="bg-rose-100 dark:bg-rose-950/70 text-rose-800 dark:text-rose-300 border-rose-300 dark:border-rose-800 font-bold text-[10px] px-2 py-0.5">
                          <XCircle className="w-3 h-3 mr-1" /> Cancelled
                        </Badge>
                      ) : (
                        <Badge className="bg-indigo-100 dark:bg-indigo-950/70 text-indigo-800 dark:text-indigo-300 border-indigo-300 dark:border-indigo-800 font-bold text-[10px] px-2 py-0.5">
                          <Clock className="w-3 h-3 mr-1" /> Scheduled
                        </Badge>
                      )}
                    </div>
                  </div>

                  {/* Customer Info & Contact */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className={`font-bold text-sm truncate ${
                          isCancelled ? 'text-rose-900 dark:text-rose-200' : 'text-foreground'
                        }`}>
                          {customerName}
                        </span>
                        {isNewCustomer && (
                          <Badge
                            variant="outline"
                            className="bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-300 dark:border-amber-700 font-extrabold text-[9px] px-1.5 py-0 rounded shrink-0"
                          >
                            + NEW
                          </Badge>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground font-mono mt-0.5">
                        {customerPhone}
                      </p>
                    </div>

                    {customerPhone !== '—' && (
                      <div className="flex items-center gap-1.5 shrink-0">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-7 px-2 text-[11px] font-bold gap-1 text-emerald-600 dark:text-emerald-400 border-emerald-300 dark:border-emerald-800 bg-emerald-50/50 dark:bg-emerald-950/30 hover:bg-emerald-100"
                          onClick={(e) => handleCall(e, customerPhone, customerName)}
                          title={`Call ${customerPhone}`}
                        >
                          <PhoneCall className="w-3 h-3" /> Call
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-7 px-2 text-[11px] font-bold gap-1 text-[#25D366] border-emerald-300 dark:border-emerald-800 bg-emerald-50/50 dark:bg-emerald-950/30 hover:bg-emerald-100"
                          onClick={(e) => handleWhatsApp(e, customerPhone, customerName, apt.date, apt.time)}
                          title={`Message via WhatsApp`}
                        >
                          <WhatsAppIcon className="w-3 h-3" /> WhatsApp
                        </Button>
                      </div>
                    )}
                  </div>

                  {/* Services & Stylist */}
                  <div className="p-2.5 rounded-xl bg-muted/40 border border-border/60 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] text-muted-foreground font-medium">Stylist:</span>
                      <span className="font-bold text-foreground truncate">{employee?.name || 'Unassigned'}</span>
                    </div>

                    <div>
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="text-[11px] text-muted-foreground font-medium">Services:</span>
                        <span className="text-[10px] text-muted-foreground">
                          {bookedServices.reduce((sum, s) => sum + (s.duration || 0), 0)} mins total
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {bookedServices.length > 0 ? (
                          bookedServices.map((srv) => (
                            <Badge
                              key={srv.id}
                              variant="outline"
                              className={`text-[10px] font-semibold px-1.5 py-0 ${
                                isCancelled
                                  ? 'line-through opacity-70 border-rose-300 text-rose-700'
                                  : 'bg-background border-slate-300 dark:border-slate-700'
                              }`}
                            >
                              {srv.name} (₹{srv.price})
                            </Badge>
                          ))
                        ) : (
                          <span className="text-muted-foreground text-xs italic">Salon Service</span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Bottom Row: Amount / Paid + Action Buttons */}
                  <div className="flex items-center justify-between pt-1 gap-2">
                    <div>
                      <span className={`font-black text-sm ${
                        isCancelled ? 'text-muted-foreground line-through' : 'text-foreground'
                      }`}>
                        ₹{safePrice(apt.total)}
                      </span>
                      {Number(apt.originalTotal || 0) > Number(apt.total) && (
                        <div className="text-[10px] text-muted-foreground">
                          Service ₹{safePrice(apt.originalTotal)} · Discount ₹{safePrice(Number(apt.originalTotal) - Number(apt.total))}
                        </div>
                      )}
                      <div className="text-[10px]">
                        {paymentInfo.isPaid ? (
                          <span className="font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-0.5">
                            <CheckCircle2 className="w-2.5 h-2.5" /> Paid ({paymentInfo.paymentMethod?.toUpperCase() || 'CASH'})
                          </span>
                        ) : isCancelled ? (
                          <span className="text-rose-500 font-semibold">Cancelled</span>
                        ) : (
                          <span className="font-semibold text-amber-600 dark:text-amber-400">
                            Balance ₹{safePrice(paymentInfo.pendingAmount)}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {isNewCustomer && !isStaff && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setRegisteringAppointment(apt)}
                          className="h-7 text-[10px] font-bold border-amber-400 dark:border-amber-700 text-amber-800 dark:text-amber-300 bg-amber-50/60 dark:bg-amber-950/30 hover:bg-amber-100 px-2 gap-1"
                        >
                          <UserPlus className="w-3 h-3 text-amber-500" />
                          + Customer
                        </Button>
                      )}
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-7 text-xs font-bold px-3 border-slate-300 dark:border-slate-700 hover:border-amber-500 hover:text-amber-600"
                        onClick={() => onManage(apt)}
                      >
                        Details
                      </Button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop Table (>= 768px) */}
          <div className="hidden overflow-x-auto scrollbar-thin">
            <table className="w-full text-xs text-left min-w-[720px]">
              <thead>
                <tr className="border-b-2 border-slate-300 dark:border-slate-700 bg-muted/40 text-foreground font-bold">
                  <th className="py-3 px-3.5">Visit Date & Time</th>
                  <th className="py-3 px-3.5">Customer & Phone</th>
                  <th className="py-3 px-3.5">Services Delivered</th>
                  <th className="py-3 px-3.5">Stylist</th>
                  <th className="py-3 px-3.5 text-center">Status</th>
                  <th className="py-3 px-3.5">Total & Payment</th>
                  <th className="py-3 px-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {paginatedAppointments.map((apt) => {
                  const matchedCustomer = findMatchingCustomer(apt, customers);
                  const isNewCustomer = !matchedCustomer;
                  const employee = employees.find((e) => e.id === apt.employeeId);
                  const bookedServices = (apt.serviceIds || [])
                    .map((id) => services.find((s) => s.id === id))
                    .filter((s): s is SalonService => Boolean(s));

                  const isCancelled = apt.status === 'cancelled';
                  const isCompleted = apt.status === 'completed';

                  const customerName =
                    matchedCustomer?.name || apt.customerName || apt.notes?.match(/Public Booking:\s*([^(,]+)/)?.[1]?.trim() || 'Walk-in Customer';
                  const customerPhone = matchedCustomer?.phone || apt.phone || apt.notes?.match(/\(([^)]+)\)/)?.[1]?.trim() || '—';
                  const paymentInfo = getAppointmentPaymentInfo(apt, tallyItems);

                  return (
                    <tr
                      key={apt.id}
                      onClick={() => onManage(apt)}
                      className={`hover:bg-muted/60 transition-colors cursor-pointer group ${
                        isCancelled ? 'bg-rose-50/40 dark:bg-rose-950/20' : ''
                      }`}
                      title="Click to view full appointment details & materials used"
                    >
                      {/* Visit Date & Time */}
                      <td className="py-3.5 px-3.5 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <div className={`p-2 rounded-xl text-center shrink-0 min-w-[65px] ${
                            isCompleted
                              ? 'bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 font-bold'
                              : isCancelled
                              ? 'bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300 font-bold'
                              : 'bg-muted/80 border border-border text-foreground font-bold'
                          }`}>
                            <div className="text-[11px] leading-tight">
                              {safeFormat(apt.date, 'dd MMM')}
                            </div>
                            <div className="text-[9px] font-normal opacity-80">
                              {safeFormat(apt.date, 'yyyy')}
                            </div>
                          </div>
                          <div>
                            <div className="flex items-center gap-1 font-bold text-foreground text-xs">
                              <Clock className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                              <span>{apt.time}</span>
                            </div>
                            <div className="text-[10px] text-muted-foreground mt-0.5">
                              {safeFormat(apt.date, 'EEEE')}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Customer Info */}
                      <td className="py-3.5 px-3.5">
                        <div className="max-w-[170px]">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className={`font-bold text-xs truncate group-hover:text-amber-500 transition-colors ${
                              isCancelled ? 'text-rose-900 dark:text-rose-200' : 'text-foreground'
                            }`} title={customerName}>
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
                                title={`Message via WhatsApp`}
                              >
                                <WhatsAppIcon className="w-2.5 h-2.5" /> WhatsApp
                              </Button>
                            </div>
                          )}
                        </div>
                      </td>

                      {/* Services Delivered */}
                      <td className="py-3.5 px-3.5">
                        <div className="max-w-[200px]">
                          {bookedServices.length > 0 ? (
                            <div className="space-y-1">
                              <div className="flex flex-wrap gap-1">
                                {bookedServices.map((srv) => (
                                  <Badge
                                    key={srv.id}
                                    variant="outline"
                                    className={`text-[10px] font-semibold px-1.5 py-0 ${
                                      isCancelled
                                        ? 'line-through opacity-70 border-rose-300 text-rose-700'
                                        : 'bg-muted/50 border-slate-300 dark:border-slate-700'
                                    }`}
                                  >
                                    {srv.name} (₹{srv.price})
                                  </Badge>
                                ))}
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
                          <div className="w-7 h-7 rounded-full bg-muted text-muted-foreground flex items-center justify-center font-bold text-xs shrink-0">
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
                        {isCompleted ? (
                          <Badge className="bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800 font-bold px-2.5 py-0.5">
                            <CheckCircle2 className="w-3 h-3 mr-1" /> Completed
                          </Badge>
                        ) : isCancelled ? (
                          <Badge className="bg-rose-100 dark:bg-rose-950/70 text-rose-800 dark:text-rose-300 border-rose-300 dark:border-rose-800 font-bold px-2.5 py-0.5">
                            <XCircle className="w-3 h-3 mr-1" /> Cancelled
                          </Badge>
                        ) : (
                          <Badge className="bg-indigo-100 dark:bg-indigo-950/70 text-indigo-800 dark:text-indigo-300 border-indigo-300 dark:border-indigo-800 font-bold px-2.5 py-0.5">
                            <Clock className="w-3 h-3 mr-1" /> Scheduled
                          </Badge>
                        )}
                      </td>

                      {/* Total & Payment */}
                      <td className="py-3.5 px-3.5 whitespace-nowrap">
                        <p className={`font-extrabold text-sm ${
                          isCancelled ? 'text-muted-foreground line-through' : 'text-foreground'
                        }`}>
                          ₹{safePrice(apt.total)}
                        </p>
                        {Number(apt.originalTotal || 0) > Number(apt.total) && (
                          <p className="text-[10px] text-muted-foreground">
                            Service ₹{safePrice(apt.originalTotal)} · Discount ₹{safePrice(Number(apt.originalTotal) - Number(apt.total))}
                          </p>
                        )}
                        <div className="mt-0.5">
                          {paymentInfo.isPaid ? (
                            <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-0.5">
                              <CheckCircle2 className="w-3 h-3" /> Paid ({paymentInfo.paymentMethod?.toUpperCase() || 'CASH'})
                            </span>
                          ) : isCancelled ? (
                            <span className="text-[10px] text-rose-500 font-semibold">Cancelled</span>
                          ) : (
                            <span className="text-[10px] font-semibold text-amber-600 dark:text-amber-400">
                              Balance ₹{safePrice(paymentInfo.pendingAmount)}
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Action */}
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
                            className="h-7 text-xs font-bold px-2.5 border-slate-300 dark:border-slate-700 hover:border-amber-500 hover:text-amber-600"
                            onClick={() => onManage(apt)}
                          >
                            Details
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Bottom Pagination Controls */}
          {renderPaginationControls('bottom')}
        </div>
      ) : (
        /* Empty State */
        <div className="p-12 text-center border-2 border-dashed border-slate-300 dark:border-slate-700 rounded-2xl bg-card/50 flex flex-col items-center justify-center space-y-3">
          <div className="w-14 h-14 rounded-2xl bg-muted text-muted-foreground flex items-center justify-center">
            <History className="w-7 h-7" />
          </div>
          <h3 className="font-extrabold text-base text-foreground">
            {allHistoryAppointments.length === 0
              ? 'No Past Appointments'
              : 'No History Matches Your Filters'}
          </h3>
          <p className="text-xs text-muted-foreground max-w-sm">
            {allHistoryAppointments.length === 0
              ? 'No historical appointment records found. Completed visits and past schedules will be listed here.'
              : 'Try adjusting your search terms or clearing status and date filters.'}
          </p>
          {allHistoryAppointments.length > 0 && (
            <div className="pt-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setSearchQuery('');
                  setDateFilter('all');
                  setStatusFilter('all');
                  setSelectedStaff('all');
                  setPaymentFilter('all');
                }}
                className="text-xs font-semibold"
              >
                Clear Filters
              </Button>
            </div>
          )}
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
