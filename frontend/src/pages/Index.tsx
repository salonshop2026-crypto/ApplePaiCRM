import {businessCalendarDate,collectionDay,money,sameBranch,storeCollectionDay} from '@/utils/reporting';
import {useActiveBranch} from '@/hooks/useActiveBranch';
import { stickyOnScrollUpClassName, useStickyOnScrollUp } from '@/hooks/useStickyOnScrollUp';
import React, { useState, useCallback, useEffect, useRef, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { format, isSameDay, isSameMonth, isSameYear, addDays } from "date-fns";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DownloadDataTab } from '@/components/DownloadDataTab';
import { TransactionsTab } from '@/components/TransactionsTab';
import { Calendar as CalendarComponent } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PaymentMethod } from "@/data/mockData";
import { toast } from "sonner";
import { 
  Award,
  Bell, 
  Calendar, 
  Clock, 
  CreditCard, 
  DollarSign, 
  Mail, 
  Phone, 
  Plus, 
  Scissors,
  Search, 
  Star,
  Store, 
  TrendingDown, 
  TrendingUp, 
  User,
  CalendarDays, 
  CalendarCheck,
  CalendarPlus,
  Download,
  BarChart3,
  X,
  Sun,
  CheckCircle2,
  Clock3,
  AlertCircle,
  Eye,
  EyeOff,
  MoreVertical,
  UserCheck,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  Layers,
  UserPlus,
  Package,
  ShoppingBag,
  Truck,
  MapPin,
  PhoneCall
} from "lucide-react";
import { PaymentDialog } from "@/components/PaymentDialog";
import { AppointmentDetailsModal } from "@/components/AppointmentDetailsModal";
import { AddCustomerButton } from "@/components/AddCustomerButton";
import { useAppointments, Appointment, BookingMode, getAppointmentBookingMode } from "@/contexts/AppointmentsContext";
import { useTally } from "@/contexts/TallyContext";
import { useCustomers } from "@/contexts/CustomersContext";
import { useStaff } from "@/contexts/StaffContext";
import { useServices } from '@/contexts/ServicesContext';
import { useAuth } from '@/contexts/AuthContext-Loginpage';
import { useStore, StoreOrder } from "@/contexts/StoreContext";
import { isAppointmentNewCustomer } from '@/utils/customerMatching';
import { RegisterCustomerModal } from '@/components/appointments/RegisterCustomerModal';
import { getAppointmentPaymentInfo, isStaffSlotBooked } from '@/utils/staffAvailability';
import { cn } from "@/lib/utils";

const AttendanceManagement = React.lazy(() => import('@/pages/AttendanceManagement'));

interface RevenueSummaryCardProps {
  title: string;
  value: number;
  description: string;
  icon: React.ReactNode;
  tone: 'appointment' | 'store';
}

const RevenueSummaryCard = ({ title, value, description, icon, tone }: RevenueSummaryCardProps) => (
  <Card className={cn(
    "h-[136px] overflow-hidden border shadow-xs transition-colors sm:h-[148px]",
    tone === 'appointment'
      ? "border-emerald-200 bg-emerald-50/60 dark:border-emerald-900 dark:bg-emerald-950/25"
      : "border-amber-200 bg-amber-50/60 dark:border-amber-900 dark:bg-amber-950/25",
  )}>
    <CardContent className="flex h-full items-start justify-between gap-3 p-3.5 sm:p-4">
      <div className="flex h-full min-w-0 flex-1 flex-col">
        <p className={cn(
          "line-clamp-2 min-h-8 text-[11px] font-bold leading-snug sm:text-xs",
          tone === 'appointment' ? "text-emerald-800 dark:text-emerald-200" : "text-amber-800 dark:text-amber-200",
        )}>{title}</p>
        <p className="mt-1 text-lg font-extrabold tracking-tight text-foreground sm:text-2xl">₹{value.toLocaleString('en-IN')}</p>
        <p className={cn(
          "mt-auto line-clamp-2 min-h-7 text-[10px] font-medium leading-snug sm:text-[11px]",
          tone === 'appointment' ? "text-emerald-700 dark:text-emerald-300" : "text-amber-700 dark:text-amber-300",
        )}>{description}</p>
      </div>
      <span className={cn(
        "grid h-9 w-9 shrink-0 place-items-center rounded-xl",
        tone === 'appointment' ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/60 dark:text-emerald-300" : "bg-amber-100 text-amber-700 dark:bg-amber-900/60 dark:text-amber-300",
      )}>{icon}</span>
    </CardContent>
  </Card>
);

const getTodayAppointmentSortPriority = (appointment: Appointment) => {
  if (appointment.status === 'cancelled') return 2;

  const isPaidOrCompleted =
    appointment.paymentStatus === 'completed' || appointment.status === 'completed';

  return isPaidOrCompleted ? 1 : 0;
};

// Format price with Indian Rupee symbol
const formatPrice = (price: number) => {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0
  }).format(price);
};

// Image modal component
const ImageModal = ({ src, alt, onClose }: { src: string; alt: string; onClose: () => void }) => {
  const handleBackdropClick = (e: React.MouseEvent | React.TouchEvent) => {
    if (e.target === e.currentTarget) {
      onClose();
    }
  };

  const handleKeyDown = useCallback((e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      onClose();
    }
  }, [onClose]);

  useEffect(() => {
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = '';
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [handleKeyDown]);

  return (
    <div 
      className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4 cursor-zoom-out touch-none"
      onClick={handleBackdropClick}
    >
      <div className="relative max-w-4xl w-full max-h-[90vh] flex flex-col">
        <div className="flex justify-end mb-2">
          <button 
            onClick={onClose}
            className="text-white hover:bg-white/20 rounded-full p-2 transition-colors"
          >
            <X className="h-6 w-6" />
          </button>
        </div>
        <div className="flex-1 overflow-hidden rounded-lg bg-white">
          <img 
            src={src} 
            alt={alt}
            className="w-full h-full object-contain max-h-[calc(90vh-60px)]"
          />
        </div>
      </div>
    </div>
  );
};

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
    console.error('[AppointmentDetailsModal Error caught by boundary]:', error, errorInfo);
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
              An unexpected error occurred while rendering the appointment card. The dashboard remains protected and active.
            </p>
            <div className="p-2.5 bg-rose-50 dark:bg-rose-950/40 rounded-lg text-[11px] font-mono text-rose-700 dark:text-rose-300 overflow-auto max-h-24">
              {this.state.error?.message || 'Unknown render error'}
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button
                variant="outline"
                size="sm"
                className="text-xs font-semibold"
                onClick={() => {
                  this.setState({ hasError: false, error: null });
                  this.props.onClose();
                }}
              >
                Dismiss
              </Button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const Dashboard = () => {
  // Real system clock tracker (for automatic midnight rollover)
  const [realCurrentDate, setRealCurrentDate] = useState<Date>(() => businessCalendarDate());
  // Active selected date on the dashboard
  const [selectedDate, setSelectedDate] = useState<Date>(() => new Date());
  // Tracks if the user is in live "Today" mode (so date rolls over automatically at midnight)
  const [isAutoTrackingToday, setIsAutoTrackingToday] = useState<boolean>(true);
  // View mode for upcoming appointments ('tomorrow' | 'week')
  const [upcomingViewMode, setUpcomingViewMode] = useState<'tomorrow' | 'week'>('tomorrow');
  const [revenueCardsVisible, setRevenueCardsVisible] = useState(true);

  const tabsRef = useRef<HTMLDivElement>(null);
  const { sentinelRef: dashboardTabsSentinelRef, isStuck: dashboardTabsStuck, isVisible: dashboardTabsVisible } = useStickyOnScrollUp();
  const scrollToTabs = useCallback(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }, []);
  
  const [transactionSearch, setTransactionSearch] = useState("");
  
  const { appointments, updateAppointment, addAppointment, adjustFinalPrice } = useAppointments();
  const { tallyItems, collectAppointmentPayment } = useTally();
  const { branchCustomers: customers, addPendingAmount } = useCustomers();
  const { employees } = useStaff();
  const { services } = useServices();
  const { user } = useAuth();
  const isStaff = user?.role === 'STAFF' || (typeof window !== 'undefined' && window.location.pathname.startsWith('/staff'));
  const isManagerView = user?.role === 'MANAGER' || (typeof window !== 'undefined' && window.location.pathname.startsWith('/manager'));
  const isAdmin = Boolean(user?.role === 'ADMIN' && !isManagerView);
  const { orders, updateOrderStatus } = useStore();
  const [updatingStoreOrderId, setUpdatingStoreOrderId] = useState<string | null>(null);
  const [mobileAptSubTab, setMobileAptSubTab] = useState<'today' | 'tomorrow' | 'history'>('today');
  const [orderStatusFilter, setOrderStatusFilter] = useState<StoreOrder['orderStatus'] | 'all'>('all');
  const navigate = useNavigate();
  const bookingBasePath = isManagerView ? '/manager/booking' : (isStaff ? '/staff/booking' : '/booking');
  const [paymentDialogOpen, setPaymentDialogOpen] = useState(false);
  const [zoomedImage, setZoomedImage] = useState<{ src: string; alt: string } | null>(null);
  const [isAddCustomerOpen, setIsAddCustomerOpen] = useState(false);
  const [registeringAppointment, setRegisteringAppointment] = useState<Appointment | null>(null);
  
  const [selectedAppointment, setSelectedAppointment] = useState<{
    id: string;
    customerName: string;
    customerPhone: string;
    amount: number;
  } | null>(null);

  // Filter state for Today's Appointments
  const [todayStaffFilter, setTodayStaffFilter] = useState<string>('all');
  const [todayModeFilter, setTodayModeFilter] = useState<string>('all');

  // Filter state for Upcoming Appointments
  const [upcomingStaffFilter, setUpcomingStaffFilter] = useState<string>('all');
  const [upcomingModeFilter, setUpcomingModeFilter] = useState<string>('all');

  // Appointment Details Modal state
  const [detailsModalOpen, setDetailsModalOpen] = useState(false);
  const [detailsAppointment, setDetailsAppointment] = useState<Appointment | null>(null);

  const handleOpenDetails = (apt: Appointment) => {
    setDetailsAppointment(apt);
    setDetailsModalOpen(true);
  };

  // Automatic midnight and date change listener
  useEffect(() => {
    const checkDateRollover = () => {
      const now = new Date();
      const prevKey = format(realCurrentDate, 'yyyy-MM-dd');
      const nowKey = format(now, 'yyyy-MM-dd');
      if (nowKey !== prevKey) {
        setRealCurrentDate(now);
        if (isAutoTrackingToday) {
          setSelectedDate(now);
          toast.info(`📅 Day updated: It's now ${format(now, 'EEEE, dd MMMM')}. Today's & Upcoming appointments updated.`);
        }
      }
    };

    // 15-second heartbeat
    const intervalId = setInterval(checkDateRollover, 15000);

    // Exact timer for next midnight (00:00:01)
    const now = new Date();
    const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 1);
    const msToMidnight = Math.max(1000, nextMidnight.getTime() - now.getTime());
    const midnightTimer = setTimeout(() => {
      checkDateRollover();
    }, msToMidnight);

    // Recheck on tab focus or visibility change (e.g. laptop opened next day)
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        checkDateRollover();
      }
    };
    const handleWindowFocus = () => {
      checkDateRollover();
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('focus', handleWindowFocus);

    return () => {
      clearInterval(intervalId);
      clearTimeout(midnightTimer);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('focus', handleWindowFocus);
    };
  }, [realCurrentDate, isAutoTrackingToday]);

  // Date Navigation handlers
  const handleSelectDate = (date: Date | undefined) => {
    if (!date) return;
    setSelectedDate(date);
    setIsAutoTrackingToday(isSameDay(date, realCurrentDate));
  };

  const handlePrevDay = () => {
    const prev = addDays(selectedDate, -1);
    setSelectedDate(prev);
    setIsAutoTrackingToday(isSameDay(prev, realCurrentDate));
  };

  const handleNextDay = () => {
    const next = addDays(selectedDate, 1);
    setSelectedDate(next);
    setIsAutoTrackingToday(isSameDay(next, realCurrentDate));
  };

  const handleResetToToday = () => {
    const now = new Date();
    setRealCurrentDate(now);
    setSelectedDate(now);
    setIsAutoTrackingToday(true);
    toast.success(`Reset schedule to today (${format(now, 'dd MMM yyyy')})`);
  };

  const selectedDateKey = format(selectedDate, "yyyy-MM-dd");
  const isTodaySelected = isSameDay(selectedDate, realCurrentDate);

  // Today's Appointments (Strictly matches selectedDate)
  const allTodaysAppointments = useMemo(() => {
    return appointments
      .filter((appointment) => appointment.date === selectedDateKey)
      .sort((a, b) => {
        const priorityDifference =
          getTodayAppointmentSortPriority(a) - getTodayAppointmentSortPriority(b);
        if (priorityDifference !== 0) return priorityDifference;

        if (a.createdAt && b.createdAt) {
          return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
        }
        return 0;
      });
  }, [appointments, selectedDateKey]);

  // Today's Appointments with Staff and Booking Mode filters applied
  const todaysAppointments = useMemo(() => {
    return allTodaysAppointments.filter((apt) => {
      // 1. Staff Filter
      if (todayStaffFilter !== 'all') {
        const targetEmployee = employees.find(e => e.id === todayStaffFilter);
        const matchesStaff =
          apt.employeeId === todayStaffFilter ||
          (targetEmployee && apt.employeeId === targetEmployee.name) ||
          (targetEmployee && (apt.employeeId || '').toLowerCase() === targetEmployee.name.toLowerCase());
        if (!matchesStaff) return false;
      }

      // 2. Booking Mode Filter
      if (todayModeFilter !== 'all') {
        const mode = getAppointmentBookingMode(apt);
        if (mode !== todayModeFilter) return false;
      }

      return true;
    });
  }, [allTodaysAppointments, todayStaffFilter, todayModeFilter, employees]);

  const isTodayFiltered = todayStaffFilter !== 'all' || todayModeFilter !== 'all';

  // Upcoming Appointments: Dynamically linked to selectedDate + 1 day
  const tomorrow = addDays(selectedDate, 1);
  const tomorrowDateKey = format(tomorrow, "yyyy-MM-dd");

  const allTomorrowsAppointments = useMemo(() => {
    return appointments
      .filter((appointment) => appointment.date === tomorrowDateKey)
      .sort((a, b) => {
        if (a.status === 'cancelled' && b.status !== 'cancelled') return 1;
        if (a.status !== 'cancelled' && b.status === 'cancelled') return -1;
        if (a.time && b.time) {
          return a.time.localeCompare(b.time);
        }
        return 0;
      });
  }, [appointments, tomorrowDateKey]);

  // Next 7 days appointments (from selectedDate + 1 to selectedDate + 7)
  const sevenDaysEnd = addDays(selectedDate, 7);
  const sevenDaysEndKey = format(sevenDaysEnd, "yyyy-MM-dd");
  const allSevenDaysAppointments = useMemo(() => {
    return appointments
      .filter((appointment) => appointment.date > selectedDateKey && appointment.date <= sevenDaysEndKey)
      .sort((a, b) => {
        if (a.status === 'cancelled' && b.status !== 'cancelled') return 1;
        if (a.status !== 'cancelled' && b.status === 'cancelled') return -1;
        if (a.date !== b.date) return a.date.localeCompare(b.date);
        if (a.time && b.time) return a.time.localeCompare(b.time);
        return 0;
      });
  }, [appointments, selectedDateKey, sevenDaysEndKey]);

  // Upcoming filter helper
  const filterUpcomingAppointments = (list: typeof appointments) => {
    return list.filter((apt) => {
      // 1. Staff Filter
      if (upcomingStaffFilter !== 'all') {
        const targetEmployee = employees.find(e => e.id === upcomingStaffFilter);
        const matchesStaff =
          apt.employeeId === upcomingStaffFilter ||
          (targetEmployee && apt.employeeId === targetEmployee.name) ||
          (targetEmployee && (apt.employeeId || '').toLowerCase() === targetEmployee.name.toLowerCase());
        if (!matchesStaff) return false;
      }

      // 2. Booking Mode Filter
      if (upcomingModeFilter !== 'all') {
        const mode = getAppointmentBookingMode(apt);
        if (mode !== upcomingModeFilter) return false;
      }

      return true;
    });
  };

  const tomorrowsAppointments = useMemo(
    () => filterUpcomingAppointments(allTomorrowsAppointments),
    [allTomorrowsAppointments, upcomingStaffFilter, upcomingModeFilter, employees]
  );

  const sevenDaysAppointments = useMemo(
    () => filterUpcomingAppointments(allSevenDaysAppointments),
    [allSevenDaysAppointments, upcomingStaffFilter, upcomingModeFilter, employees]
  );

  const displayedUpcomingAppointments = upcomingViewMode === 'tomorrow' ? tomorrowsAppointments : sevenDaysAppointments;
  const isUpcomingFiltered = upcomingStaffFilter !== 'all' || upcomingModeFilter !== 'all';

  // Count of uncompleted appointments for today (not completed and not cancelled)
  const uncompletedAppointmentsCount = useMemo(() => {
    return allTodaysAppointments.filter(a => a.status !== 'completed' && a.status !== 'cancelled').length;
  }, [allTodaysAppointments]);

  // History appointments for mobile tab (past dates or completed/cancelled)
  const historyAppointments = useMemo(() => {
    return appointments
      .filter((apt) => {
        if (!apt) return false;
        return apt.status === 'completed' || apt.status === 'cancelled' || apt.date < selectedDateKey;
      })
      .sort((a, b) => {
        const dateCmp = (b.date || '').localeCompare(a.date || '');
        if (dateCmp !== 0) return dateCmp;
        return (b.time || '').localeCompare(a.time || '');
      });
  }, [appointments, selectedDateKey]);

  // Count every order that still needs fulfillment.
  const uncompletedOrdersCount = useMemo(() => {
    return orders.filter(o => ['pending', 'accepted', 'processing', 'ready_for_pickup'].includes(o.orderStatus)).length;
  }, [orders]);

  // Orders counts by status
  const orderCounts = useMemo(() => {
    return {
      all: orders.length,
      pending: orders.filter(o => o.orderStatus === 'pending').length,
      accepted: orders.filter(o => o.orderStatus === 'accepted').length,
      processing: orders.filter(o => o.orderStatus === 'processing').length,
      ready_for_pickup: orders.filter(o => o.orderStatus === 'ready_for_pickup').length,
      completed: orders.filter(o => o.orderStatus === 'completed').length,
      cancelled: orders.filter(o => o.orderStatus === 'cancelled').length,
    };
  }, [orders]);

  // Filtered orders list based on active filter (pending orders on top, completed down)
  const filteredOrders = useMemo(() => {
    const list = orderStatusFilter === 'all'
      ? [...orders]
      : orders.filter(o => o.orderStatus === orderStatusFilter);

    const statusPriority: Record<string, number> = {
      pending: 1,
      accepted: 2,
      processing: 3,
      ready_for_pickup: 4,
      completed: 5,
      cancelled: 6,
    };

    return list.sort((a, b) => {
      const priorityA = statusPriority[a.orderStatus] ?? 99;
      const priorityB = statusPriority[b.orderStatus] ?? 99;
      if (priorityA !== priorityB) {
        return priorityA - priorityB;
      }
      const timeA = new Date(a.orderDate || 0).getTime();
      const timeB = new Date(b.orderDate || 0).getTime();
      return timeB - timeA;
    });
  }, [orders, orderStatusFilter]);

  const reportingShopId=useActiveBranch();
  const appointmentRevenueRows = useMemo(() => tallyItems
    .filter(item => sameBranch(item, reportingShopId) && item.paymentStatus === 'completed' && collectionDay(item))
    .map(item => ({ date: collectionDay(item), amount: money(item.totalCost) })), [tallyItems, reportingShopId]);
  const storeRevenueRows = useMemo(() => orders
    .filter(order => sameBranch(order, reportingShopId) && order.paymentStatus === 'completed' && order.orderStatus !== 'cancelled' && storeCollectionDay(order))
    .map(order => ({ date: storeCollectionDay(order), amount: money(order.totalAmount) })), [orders, reportingShopId]);
  const weeklyStart = useMemo(() => format(addDays(selectedDate, -6), 'yyyy-MM-dd'), [selectedDate]);
  const summarizeRevenue = useCallback((rows: Array<{ date: string; amount: number }>) => ({
    today: rows.filter(row => row.date === selectedDateKey).reduce((sum, row) => sum + row.amount, 0),
    week: rows.filter(row => row.date >= weeklyStart && row.date <= selectedDateKey).reduce((sum, row) => sum + row.amount, 0),
    month: rows.filter(row => row.date.startsWith(selectedDateKey.slice(0, 7))).reduce((sum, row) => sum + row.amount, 0),
    year: rows.filter(row => row.date.startsWith(selectedDateKey.slice(0, 4))).reduce((sum, row) => sum + row.amount, 0),
  }), [selectedDateKey, weeklyStart]);
  const appointmentRevenue = useMemo(() => summarizeRevenue(appointmentRevenueRows), [appointmentRevenueRows, summarizeRevenue]);
  const storeRevenue = useMemo(() => summarizeRevenue(storeRevenueRows), [storeRevenueRows, summarizeRevenue]);

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'completed':
        return <Badge className="bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 border-emerald-200">Completed</Badge>;
      case 'in-progress':
        return <Badge className="bg-sky-100 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 hover:bg-sky-100 border-sky-200">In Progress</Badge>;
      case 'confirmed':
        return <Badge className="bg-teal-100 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 hover:bg-teal-100 border-teal-200">Confirmed</Badge>;
      case 'waiting':
        return <Badge className="bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 hover:bg-amber-100 border-amber-200">Waiting</Badge>;
      case 'cancelled':
        return <Badge variant="destructive" className="bg-rose-600 text-white font-bold border-rose-700">Cancelled</Badge>;
      default:
        return <Badge className="bg-purple-100 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 hover:bg-purple-100 border-purple-200">Booked</Badge>;
    }
  };

  return (
    <div className="min-w-0 max-w-full space-y-6 pb-12">
      {zoomedImage && (
        <ImageModal 
          src={zoomedImage.src} 
          alt={zoomedImage.alt}
          onClose={() => setZoomedImage(null)}
        />
      )}

      {/* Greeting Banner */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2.5 sm:gap-4 bg-gradient-to-r from-amber-500/10 via-amber-400/5 to-transparent p-3 sm:p-5 rounded-xl sm:rounded-2xl border border-amber-500/30 sm:border-2 sm:border-amber-500/40 shadow-xs sm:shadow-md">
        <div className="w-full sm:w-auto flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h1 className="text-base sm:text-2xl font-extrabold flex items-center gap-1.5 sm:gap-2">
              <Sun className="h-4 w-4 sm:h-6 sm:w-6 text-amber-500 animate-pulse shrink-0" />
              <span className="truncate">
                {isTodaySelected 
                  ? (user?.role === 'MANAGER' ? "Good morning, Manager" : "Good morning, Owner") 
                  : `Schedule for ${format(selectedDate, "EEE, dd MMM yyyy")}`}
              </span>
            </h1>
            <p className="text-xs sm:text-sm text-muted-foreground mt-0.5 hidden sm:block">
              {isTodaySelected 
                ? "Here's what's happening at your salon today." 
                : `Showing revenue, appointments & customer statistics for ${format(selectedDate, "dd MMMM yyyy")}.`}
            </p>
          </div>
          {!isTodaySelected && (
            <Button 
              variant="outline" 
              size="sm" 
              className="text-[10px] h-7 px-2 border border-amber-500/50 text-amber-600 dark:text-amber-400 hover:bg-amber-500/10 font-bold gap-1 shrink-0 sm:hidden"
              onClick={handleResetToToday}
            >
              <RotateCcw className="h-3 w-3" />
              Today
            </Button>
          )}
        </div>

        <div className="flex w-full flex-col items-stretch gap-1.5 sm:w-auto sm:items-end sm:gap-2">
          {!isTodaySelected && (
            <Button 
              variant="outline" 
              size="sm" 
              className="hidden h-9 self-end border-2 border-amber-500/50 text-xs font-bold text-amber-600 hover:bg-amber-500/10 dark:text-amber-400 sm:inline-flex"
              onClick={handleResetToToday}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset to Today
            </Button>
          )}

          {/* Stepper with Previous Day, Date Picker, and Next Day */}
          <div className="flex items-center w-full sm:w-auto justify-between sm:justify-start rounded-lg border border-slate-300 dark:border-slate-700 sm:border-2 bg-card overflow-hidden shadow-2xs sm:shadow-sm h-8 sm:h-9">
            <Button
              variant="ghost"
              size="sm"
              className="h-8 sm:h-9 px-2 sm:px-2.5 rounded-none border-r border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-muted gap-1 shrink-0"
              onClick={handlePrevDay}
              title="View Previous Day"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Prev</span>
            </Button>
            
            <Popover>
              <PopoverTrigger asChild>
                <Button variant="ghost" size="sm" className="h-8 sm:h-9 px-2 sm:px-3 rounded-none text-foreground font-bold text-[11px] sm:text-xs gap-1 sm:gap-1.5 hover:bg-muted flex-1 sm:flex-initial justify-center truncate">
                  <CalendarDays className="h-3.5 w-3.5 text-amber-500 shrink-0" />
                  <span className="truncate">{format(selectedDate, "EEE, dd MMM yyyy")}</span>
                  {isTodaySelected && (
                    <span className="text-[9px] sm:text-[10px] bg-amber-500/20 text-amber-600 dark:text-amber-400 font-extrabold px-1.5 py-0.2 rounded ml-1 shrink-0">Today</span>
                  )}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0" align="end">
                <CalendarComponent
                  mode="single"
                  selected={selectedDate}
                  onSelect={handleSelectDate}
                  initialFocus
                />
              </PopoverContent>
            </Popover>

            <Button
              variant="ghost"
              size="sm"
              className="h-8 sm:h-9 px-2 sm:px-2.5 rounded-none border-l border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-muted gap-1 shrink-0"
              onClick={handleNextDay}
              title="View Next Day"
            >
              <span className="hidden sm:inline">Next</span>
              <ChevronRight className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      </div>

      {revenueCardsVisible && (
        <div id="dashboard-revenue-cards" className="space-y-6">
          <section className="space-y-3" aria-labelledby="appointment-revenue-heading">
            <div>
              <h2 id="appointment-revenue-heading" className="text-sm font-extrabold text-foreground sm:text-base">Salon Appointments Revenue</h2>
              <p className="text-[11px] text-muted-foreground sm:text-xs">Completed appointment payments for the selected branch.</p>
            </div>
            <div className="grid grid-cols-2 gap-2.5 sm:gap-4 lg:grid-cols-4">
              <RevenueSummaryCard title="Today's Apt Revenue" value={appointmentRevenue.today} description={format(selectedDate, 'dd MMM yyyy')} icon={<Scissors className="h-4 w-4" />} tone="appointment" />
              <RevenueSummaryCard title="Weekly Apt Revenue" value={appointmentRevenue.week} description="Selected day + previous 6 days" icon={<TrendingUp className="h-4 w-4" />} tone="appointment" />
              <RevenueSummaryCard title="Monthly Apt Revenue" value={appointmentRevenue.month} description={format(selectedDate, 'MMMM yyyy')} icon={<CalendarDays className="h-4 w-4" />} tone="appointment" />
              <RevenueSummaryCard title="Yearly Apt Revenue" value={appointmentRevenue.year} description={format(selectedDate, 'yyyy')} icon={<BarChart3 className="h-4 w-4" />} tone="appointment" />
            </div>
          </section>

          {isAdmin && (
            <section className="space-y-3" aria-labelledby="store-revenue-heading">
              <div>
                <h2 id="store-revenue-heading" className="text-sm font-extrabold text-foreground sm:text-base">Store Sales Revenue</h2>
                <p className="text-[11px] text-muted-foreground sm:text-xs">Completed product orders for the selected branch.</p>
              </div>
              <div className="grid grid-cols-2 gap-2.5 sm:gap-4 lg:grid-cols-4">
                <RevenueSummaryCard title="Today's Store Revenue" value={storeRevenue.today} description={format(selectedDate, 'dd MMM yyyy')} icon={<Store className="h-4 w-4" />} tone="store" />
                <RevenueSummaryCard title="Weekly Store Revenue" value={storeRevenue.week} description="Selected day + previous 6 days" icon={<TrendingUp className="h-4 w-4" />} tone="store" />
                <RevenueSummaryCard title="Monthly Store Revenue" value={storeRevenue.month} description={format(selectedDate, 'MMMM yyyy')} icon={<CalendarDays className="h-4 w-4" />} tone="store" />
                <RevenueSummaryCard title="Yearly Store Revenue" value={storeRevenue.year} description={format(selectedDate, 'yyyy')} icon={<BarChart3 className="h-4 w-4" />} tone="store" />
              </div>
            </section>
          )}
        </div>
      )}

      {/* Compact revenue toggle anchored to the section divider. */}
      <div className={cn("relative h-4", revenueCardsVisible ? "!mt-3" : "!mt-0")}>
        <div className="absolute inset-x-0 top-1/2 border-b-2 border-slate-300 dark:border-slate-700" />
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="absolute right-0 top-1/2 h-7 w-7 -translate-y-1/2 rounded-lg bg-background text-muted-foreground shadow-none hover:text-foreground"
          aria-expanded={revenueCardsVisible}
          aria-controls="dashboard-revenue-cards"
          aria-label={`${revenueCardsVisible ? 'Hide' : 'Show'} ${isAdmin ? 8 : 4} revenue cards`}
          title={`${revenueCardsVisible ? 'Hide' : 'Show'} ${isAdmin ? 8 : 4} revenue cards`}
          onClick={() => setRevenueCardsVisible((visible) => !visible)}
        >
          {revenueCardsVisible ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
        </Button>
      </div>

      {/* Dashboard report tabs */}
      <div ref={tabsRef} id="tabs-section" className="!mt-0 scroll-mt-[calc(var(--app-header-height,56px)+16px)]">
        <Tabs defaultValue="schedule" className="space-y-6" onValueChange={scrollToTabs}>
          <div ref={dashboardTabsSentinelRef} className="h-0 w-full pointer-events-none" aria-hidden="true" />
          <div
            className={cn(
              stickyOnScrollUpClassName(dashboardTabsStuck, dashboardTabsVisible),
              "!mt-0 bg-background/95 backdrop-blur-md -mx-3 px-3 sm:-mx-5 sm:px-5 md:-mx-6 md:px-6 py-2 sm:py-2.5",
              dashboardTabsStuck && "shadow-md border-b border-border/60"
            )}
            style={{ top: 'var(--app-header-height, 56px)' }}
          >
          <TabsList className="flex w-full justify-start border-b-2 border-slate-300 dark:border-slate-700 rounded-none p-0 bg-transparent space-x-2 sm:space-x-4 overflow-x-auto scrollbar-none">
            <TabsTrigger 
              value="schedule" 
              className="px-3 sm:px-4 py-2 sm:py-2.5 text-xs sm:text-sm font-bold text-muted-foreground data-[state=active]:text-amber-500 data-[state=active]:border-b-4 data-[state=active]:border-amber-500 rounded-none bg-transparent whitespace-nowrap shrink-0"
            >
              <CalendarDays className="h-4 w-4 mr-1.5 sm:mr-2" />
              Appointments
              <span className="ml-1.5 px-1.5 py-0.5 text-[10px] font-black rounded-full bg-rose-500 text-white shadow-xs leading-none">
                {uncompletedAppointmentsCount}
              </span>
            </TabsTrigger>
            {isAdmin && (
              <TabsTrigger 
                value="orders" 
                className="px-3 sm:px-4 py-2 sm:py-2.5 text-xs sm:text-sm font-bold text-muted-foreground data-[state=active]:text-amber-500 data-[state=active]:border-b-4 data-[state=active]:border-amber-500 rounded-none bg-transparent whitespace-nowrap shrink-0"
              >
                <Package className="h-4 w-4 mr-1.5 sm:mr-2" />
                Orders
                <span className="ml-1.5 px-1.5 py-0.5 text-[10px] font-black rounded-full bg-rose-500 text-white shadow-xs leading-none">
                  {uncompletedOrdersCount}
                </span>
              </TabsTrigger>
            )}
            <TabsTrigger 
              value="transactions" 
              className="px-3 sm:px-4 py-2 sm:py-2.5 text-xs sm:text-sm font-bold text-muted-foreground data-[state=active]:text-amber-500 data-[state=active]:border-b-4 data-[state=active]:border-amber-500 rounded-none bg-transparent whitespace-nowrap shrink-0"
            >
              <CreditCard className="h-4 w-4 mr-1.5 sm:mr-2" />
              Transactions
            </TabsTrigger>
            <TabsTrigger
              value="attendance"
              className="px-3 sm:px-4 py-2 sm:py-2.5 text-xs sm:text-sm font-bold text-muted-foreground data-[state=active]:text-amber-500 data-[state=active]:border-b-4 data-[state=active]:border-amber-500 rounded-none bg-transparent whitespace-nowrap shrink-0"
            >
              <CalendarCheck className="h-4 w-4 mr-1.5 sm:mr-2" />
              Attendance
            </TabsTrigger>
            <TabsTrigger 
              value="download" 
              className="px-3 sm:px-4 py-2 sm:py-2.5 text-xs sm:text-sm font-bold text-muted-foreground data-[state=active]:text-amber-500 data-[state=active]:border-b-4 data-[state=active]:border-amber-500 rounded-none bg-transparent whitespace-nowrap shrink-0"
            >
              <Download className="h-4 w-4 mr-1.5 sm:mr-2" />
              Download
            </TabsTrigger>
          </TabsList>
          </div>

          {/* Tab 1: Today's Appointments Table & Widgets Grid */}
          <TabsContent value="schedule" className="space-y-6">
            {/* Row 1: Desktop Side-by-Side Appointment Cards (>=lg) */}
            <div className="hidden lg:grid lg:grid-cols-2 gap-6 items-stretch">
              {/* Left Column: Today's Appointments Card */}
              <Card className="border-2 border-slate-300 dark:border-slate-700 shadow-md flex flex-col h-full bg-card">
                <CardHeader className="p-3.5 sm:p-4 pb-2.5 flex flex-col gap-2.5 border-b border-slate-200 dark:border-slate-800">
                  {/* Top Row: Title, Badge and View All */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <CardTitle className="text-base font-bold text-foreground flex items-center gap-1.5 truncate">
                        <Clock className="h-4 w-4 text-amber-500 shrink-0" />
                        <span className="truncate">
                          {isTodaySelected ? "Today's Appointments" : `Appointments • ${format(selectedDate, "dd MMM")}`}
                        </span>
                      </CardTitle>
                      <Badge variant="outline" className="text-[11px] bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800 font-bold shrink-0">
                        {todaysAppointments.length}
                        {isTodayFiltered && ` of ${allTodaysAppointments.length}`}
                      </Badge>
                    </div>
                    <Button 
                      variant="ghost" 
                      size="sm" 
                      className="text-xs text-primary font-bold hover:bg-muted shrink-0 h-8 px-2.5" 
                      onClick={() => navigate(bookingBasePath)}
                    >
                      View All →
                    </Button>
                  </div>

                  {/* Filter Controls Row: Staff Filter + Booking Mode Filter + Reset */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      {/* Staff Filter Dropdown */}
                      <Select value={todayStaffFilter} onValueChange={setTodayStaffFilter}>
                        <SelectTrigger 
                          className={cn(
                            "h-8 text-xs font-semibold rounded-lg border-2 border-slate-300 dark:border-slate-700 bg-background hover:bg-muted/60 transition-all w-[135px] sm:w-[150px]",
                            todayStaffFilter !== 'all' && "border-amber-500 text-amber-600 dark:text-amber-400 font-bold bg-amber-500/10"
                          )}
                        >
                          <div className="flex items-center gap-1.5 truncate">
                            <User className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                            <SelectValue placeholder="All Staff" />
                          </div>
                        </SelectTrigger>
                        <SelectContent className="border-2 border-slate-300 dark:border-slate-700">
                          <SelectItem value="all" className="text-xs font-bold">All Staff</SelectItem>
                          {employees.map((emp) => (
                            <SelectItem key={emp.id} value={emp.id} className="text-xs">
                              {emp.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>

                      {/* Booking Mode Filter Dropdown */}
                      <Select value={todayModeFilter} onValueChange={setTodayModeFilter}>
                        <SelectTrigger 
                          className={cn(
                            "h-8 text-xs font-semibold rounded-lg border-2 border-slate-300 dark:border-slate-700 bg-background hover:bg-muted/60 transition-all w-[115px] sm:w-[130px]",
                            todayModeFilter !== 'all' && "border-amber-500 text-amber-600 dark:text-amber-400 font-bold bg-amber-500/10"
                          )}
                        >
                          <div className="flex items-center gap-1.5 truncate">
                            <Layers className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                            <SelectValue placeholder="All Modes" />
                          </div>
                        </SelectTrigger>
                        <SelectContent className="border-2 border-slate-300 dark:border-slate-700">
                          <SelectItem value="all" className="text-xs font-bold">All Modes</SelectItem>
                          <SelectItem value="offline" className="text-xs">Offline</SelectItem>
                          <SelectItem value="online" className="text-xs">Online</SelectItem>
                          <SelectItem value="scheduled" className="text-xs">Scheduled</SelectItem>
                        </SelectContent>
                      </Select>

                      {/* Reset Button */}
                      {isTodayFiltered && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setTodayStaffFilter('all');
                            setTodayModeFilter('all');
                          }}
                          className="h-8 px-2 text-[11px] font-bold text-muted-foreground hover:text-amber-600 dark:hover:text-amber-400 flex items-center gap-1 shrink-0"
                          title="Reset Today's Filters"
                        >
                          <RotateCcw className="w-3 h-3 text-amber-500" />
                          <span>Reset</span>
                        </Button>
                      )}
                    </div>

                    <CardDescription className="text-xs text-muted-foreground truncate hidden md:block">
                      {isTodaySelected ? "Today's schedule" : `Schedule for ${format(selectedDate, "dd MMM")}`}
                    </CardDescription>
                  </div>
                </CardHeader>
                <CardContent className="p-3 sm:p-4 pt-1 flex-1 flex flex-col">
                  {todaysAppointments.length > 0 ? (
                    <>
                      {/* Compact appointment cards at every viewport size */}
                      <div className="space-y-2.5 flex-1">
                        {todaysAppointments.map((apt) => {
                          const customer = customers.find(c => c.id === apt.customerId);
                          const employee = employees.find(e => e.id === apt.employeeId);
                          const serviceNames = apt.serviceIds
                            .map(id => services.find(s => s.id === id)?.name)
                            .filter(Boolean)
                            .join(', ');

                          const isCancelled = apt.status === 'cancelled';
                          const isNewCustomer = isAppointmentNewCustomer(apt, customers);
                          const customerName = customer?.name || apt.notes?.match(/Public Booking:\s*([^(]+)/)?.[1]?.trim() || 'Customer';
                          const customerPhone = customer?.phone || apt.notes?.match(/\(([^)]+)\)/)?.[1]?.trim() || '';
                          const paymentInfo = getAppointmentPaymentInfo(apt, tallyItems);
                          const aptMode = getAppointmentBookingMode(apt);

                          return (
                            <div
                              key={apt.id}
                              onClick={() => handleOpenDetails(apt)}
                              className={`p-3 rounded-xl border transition-all cursor-pointer space-y-2.5 ${
                                isCancelled
                                  ? 'bg-rose-50/60 dark:bg-rose-950/30 border-rose-300 dark:border-rose-900'
                                  : 'bg-card border-slate-200 dark:border-slate-800 hover:border-amber-500/50 shadow-2xs'
                              }`}
                              title="Click to view full appointment details"
                            >
                              {/* Top Row: Time, Mode badge, Status */}
                              <div className="flex items-center justify-between gap-1.5">
                                <div className="flex items-center gap-1.5">
                                  <span className={`text-xs font-black ${isCancelled ? 'line-through text-rose-600' : 'text-foreground'}`}>
                                    {apt.time}
                                  </span>
                                  <span
                                    className={cn(
                                      "text-[9px] font-extrabold px-1.5 py-0.2 rounded uppercase shrink-0 tracking-wider",
                                      aptMode === 'online' ? "bg-sky-100 text-sky-800 dark:bg-sky-950/80 dark:text-sky-300 border border-sky-300 dark:border-sky-800" :
                                      aptMode === 'scheduled' ? "bg-purple-100 text-purple-800 dark:bg-purple-950/80 dark:text-purple-300 border border-purple-300 dark:border-purple-800" :
                                      "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 border border-slate-300 dark:border-slate-700"
                                    )}
                                  >
                                    {aptMode}
                                  </span>
                                </div>
                                <div className="shrink-0">{getStatusBadge(apt.status)}</div>
                              </div>

                              {/* Customer & Stylist */}
                              <div className="flex items-start justify-between gap-2 text-xs">
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="font-extrabold text-foreground truncate hover:text-amber-500 transition-colors">
                                      {customerName}
                                    </span>
                                    {isNewCustomer && (
                                      <span className="inline-flex items-center px-1.5 py-0.2 rounded text-[9px] font-extrabold tracking-wider uppercase bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30 shrink-0">
                                        + NEW
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-[11px] text-muted-foreground mt-0.5 truncate">
                                    {serviceNames || 'Haircut'}
                                  </div>
                                </div>
                                <div className="text-right text-[11px] shrink-0 text-muted-foreground">
                                  <div className="font-medium text-foreground">{employee?.name || 'Stylist'}</div>
                                </div>
                              </div>

                              {/* Actions */}
                              <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-200 dark:border-slate-800 text-xs">
                                <div className="text-[11px] font-bold">
                                  {paymentInfo.isPaid ? (
                                    <span className="text-emerald-600 dark:text-emerald-400">Paid</span>
                                  ) : (
                                    <span className="text-amber-600 dark:text-amber-400">₹{paymentInfo.pendingAmount} Pending</span>
                                  )}
                                </div>

                                <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                                  {isNewCustomer && !isStaff && !isCancelled && (
                                    <Button
                                      variant="outline"
                                      size="sm"
                                      className="h-7 text-[10px] px-2 font-bold shadow-2xs border-amber-400 dark:border-amber-700 text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setRegisteringAppointment(apt);
                                      }}
                                    >
                                      <UserPlus className="w-3 h-3 mr-0.5 text-amber-600 dark:text-amber-400" />
                                      + Customer
                                    </Button>
                                  )}
                                  {!isCancelled ? (
                                    paymentInfo.isPaid ? (
                                      <Button
                                        variant="outline"
                                        size="sm"
                                        className="h-7 text-xs px-2.5 font-bold shadow-2xs border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 bg-emerald-50/50 dark:bg-emerald-950/30"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          handleOpenDetails(apt);
                                        }}
                                      >
                                        Manage
                                      </Button>
                                    ) : (
                                      <Button
                                        variant="outline"
                                        size="sm"
                                        className="h-7 text-xs px-2 font-bold shadow-2xs border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-300 bg-amber-50/60 dark:bg-amber-950/30 hover:bg-amber-100"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setSelectedAppointment({
                                            id: apt.id,
                                            customerName,
                                            customerPhone,
                                            amount: paymentInfo.pendingAmount
                                          });
                                          setPaymentDialogOpen(true);
                                        }}
                                      >
                                        Pay / Edit Price
                                      </Button>
                                    )
                                  ) : (
                                    <span className="text-[10px] font-bold text-rose-600 dark:text-rose-400 bg-rose-100 dark:bg-rose-900/40 px-2 py-0.5 rounded">
                                      Cancelled
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      {/* Legacy table retained only as an implementation reference; compact cards are used on desktop too. */}
                      <div className="hidden">
                        <table className="w-full text-xs text-left min-w-[460px]">
                        <thead>
                          <tr className="border-b-2 border-slate-300 dark:border-slate-700 text-foreground font-bold">
                            <th className="py-2.5 px-2">Time</th>
                            <th className="py-2.5 px-2">Customer</th>
                            <th className="py-2.5 px-2">Service(s)</th>
                            <th className="py-2.5 px-2">Stylist / Staff</th>
                            <th className="py-2.5 px-2 text-center">Status</th>
                            <th className="py-2.5 px-2 text-right">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                          {todaysAppointments.map((apt) => {
                            const customer = customers.find(c => c.id === apt.customerId);
                            const employee = employees.find(e => e.id === apt.employeeId);
                            const serviceNames = apt.serviceIds
                              .map(id => services.find(s => s.id === id)?.name)
                              .filter(Boolean)
                              .join(', ');

                            const isCancelled = apt.status === 'cancelled';
                            const isNewCustomer = isAppointmentNewCustomer(apt, customers);
                            const customerName = customer?.name || apt.notes?.match(/Public Booking:\s*([^(]+)/)?.[1]?.trim() || 'Customer';
                            const customerPhone = customer?.phone || apt.notes?.match(/\(([^)]+)\)/)?.[1]?.trim() || '';
                            const paymentInfo = getAppointmentPaymentInfo(apt, tallyItems);
                            const aptMode = getAppointmentBookingMode(apt);

                            return (
                              <tr 
                                key={apt.id} 
                                onClick={() => handleOpenDetails(apt)}
                                className={`transition-all border-b cursor-pointer ${
                                  isCancelled 
                                    ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-900 dark:text-rose-200 border-l-4 border-l-rose-500 hover:bg-rose-100/70' 
                                    : 'hover:bg-muted/70 hover:shadow-2xs'
                                }`}
                                title="Click to view full appointment details"
                              >
                                <td className={`py-3 px-2 font-bold whitespace-nowrap ${isCancelled ? 'text-rose-700 dark:text-rose-300 line-through' : 'text-foreground'}`}>
                                  {apt.time}
                                </td>
                                <td className={`py-3 px-2 font-medium truncate max-w-[130px] ${isCancelled ? 'text-rose-900 dark:text-rose-200 font-bold' : 'group-hover:text-primary'}`} title={customerName}>
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="hover:underline hover:text-primary transition-colors truncate">{customerName}</span>
                                    {isNewCustomer && (
                                      <span className="inline-flex items-center px-1.5 py-0.2 rounded text-[9px] font-extrabold tracking-wider uppercase bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30 shrink-0">
                                        + NEW CUSTOMER
                                      </span>
                                    )}
                                    <span 
                                      className={cn(
                                        "text-[9px] font-extrabold px-1.5 py-0.2 rounded uppercase shrink-0 tracking-wider",
                                        aptMode === 'online' ? "bg-sky-100 text-sky-800 dark:bg-sky-950/80 dark:text-sky-300 border border-sky-300 dark:border-sky-800" :
                                        aptMode === 'scheduled' ? "bg-purple-100 text-purple-800 dark:bg-purple-950/80 dark:text-purple-300 border border-purple-300 dark:border-purple-800" :
                                        "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 border border-slate-300 dark:border-slate-700"
                                      )}
                                      title={`Booking Mode: ${aptMode}`}
                                    >
                                      {aptMode}
                                    </span>
                                  </div>
                                </td>
                                <td className={`py-3 px-2 truncate max-w-[110px] ${isCancelled ? 'text-rose-700 dark:text-rose-300 font-medium' : 'text-muted-foreground'}`} title={serviceNames || 'Haircut'}>
                                  {serviceNames || 'Haircut'}
                                </td>
                                <td className={`py-3 px-2 truncate max-w-[95px] ${isCancelled ? 'text-rose-700 dark:text-rose-300' : 'text-muted-foreground'}`} title={employee?.name || 'Stylist'}>
                                  {employee?.name || 'Stylist'}
                                </td>
                                <td className="py-3 px-2 text-center whitespace-nowrap">{getStatusBadge(apt.status)}</td>
                                <td className="py-3 px-2 text-right space-x-1 whitespace-nowrap">
                                  {isNewCustomer && !isStaff && !isCancelled && (
                                    <Button
                                      variant="outline"
                                      size="sm"
                                      className="h-7 text-[11px] px-2 font-bold whitespace-nowrap shadow-2xs border-amber-400 dark:border-amber-700 text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-900/40"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setRegisteringAppointment(apt);
                                      }}
                                      title="Register customer in salon database"
                                    >
                                      <UserPlus className="w-3 h-3 mr-1 text-amber-600 dark:text-amber-400" />
                                      Add Customer
                                    </Button>
                                  )}
                                  {!isCancelled ? (
                                    paymentInfo.isPaid ? (
                                      <Button
                                        variant="outline"
                                        size="sm"
                                        className="h-7 text-[11px] px-2.5 font-bold whitespace-nowrap shadow-2xs border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 bg-emerald-50/50 dark:bg-emerald-950/30 hover:bg-emerald-100 dark:hover:bg-emerald-900/50"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          handleOpenDetails(apt);
                                        }}
                                      >
                                        Manage
                                      </Button>
                                    ) : (
                                      <Button
                                        variant="outline"
                                        size="sm"
                                        className="h-7 text-[11px] px-2 font-bold whitespace-nowrap shadow-2xs border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-300 bg-amber-50/60 dark:bg-amber-950/30 hover:bg-amber-100"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setSelectedAppointment({
                                            id: apt.id,
                                            customerName,
                                            customerPhone,
                                            amount: paymentInfo.pendingAmount
                                          });
                                          setPaymentDialogOpen(true);
                                        }}
                                      >
                                        Pay / Edit Price
                                      </Button>
                                    )
                                  ) : (
                                    <span 
                                      className="text-[11px] font-bold text-rose-600 dark:text-rose-400 bg-rose-100 dark:bg-rose-900/40 px-2 py-0.5 rounded cursor-default"
                                      onClick={(e) => e.stopPropagation()}
                                    >
                                      Cancelled
                                    </span>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </>
                  ) : (
                    <div className="p-8 text-center space-y-3 flex-1 flex flex-col items-center justify-center my-auto">
                      <Calendar className="h-10 w-10 mx-auto text-muted-foreground/60" />
                      {isTodayFiltered ? (
                        <>
                          <p className="text-xs font-semibold text-foreground">
                            No appointments match the selected filters
                          </p>
                          <p className="text-[11px] text-muted-foreground max-w-xs">
                            Try switching to "All Staff" or "All Modes" to see all scheduled appointments.
                          </p>
                          <Button
                            variant="outline"
                            size="sm"
                            className="text-xs font-bold border-amber-300 dark:border-amber-700 text-amber-700 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/40"
                            onClick={() => {
                              setTodayStaffFilter('all');
                              setTodayModeFilter('all');
                            }}
                          >
                            <RotateCcw className="h-3 w-3 mr-1.5 text-amber-500" />
                            Reset Filters
                          </Button>
                        </>
                      ) : (
                        <>
                          <p className="text-xs text-muted-foreground">
                            {isTodaySelected ? "No appointments scheduled for today" : `No appointments scheduled for ${format(selectedDate, "dd MMM yyyy")}`}
                          </p>
                          <Button 
                            size="sm" 
                            className="text-xs bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold" 
                            onClick={() => navigate(`${bookingBasePath}?date=${selectedDateKey}`)}
                          >
                            <Plus className="h-3.5 w-3.5 mr-1" /> Add Appointment
                          </Button>
                        </>
                      )}
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Right Column: Upcoming Appointments Card */}
              <Card className="border-2 border-slate-300 dark:border-slate-700 shadow-md flex flex-col h-full bg-card">
                <CardHeader className="p-4 pb-2.5 flex flex-col gap-2 border-b border-slate-200 dark:border-slate-800">
                  {/* Top Row: Title, Badge and Book Button */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <CardTitle className="text-base font-bold text-foreground flex items-center gap-1.5 truncate">
                        <CalendarDays className="h-4 w-4 text-indigo-500 shrink-0" />
                        <span className="truncate">Upcoming Appointments</span>
                      </CardTitle>
                      <Badge variant="outline" className="text-[10px] sm:text-[11px] bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800 font-bold shrink-0">
                        {isTodaySelected ? 'Tomorrow' : 'Next Day'} • {format(tomorrow, "EEE, dd MMM")}
                      </Badge>
                      <Badge variant="secondary" className="text-[10px] sm:text-[11px] font-bold shrink-0">
                        {displayedUpcomingAppointments.length} of {upcomingViewMode === 'tomorrow' ? allTomorrowsAppointments.length : allSevenDaysAppointments.length}
                      </Badge>
                    </div>
                    <Button 
                      variant="ghost" 
                      size="sm" 
                      className="text-xs text-primary font-bold hover:bg-muted shrink-0 h-8 px-2" 
                      onClick={() => navigate(`${bookingBasePath}?date=${tomorrowDateKey}`)}
                    >
                      Book for {isTodaySelected ? 'Tomorrow' : format(tomorrow, 'dd MMM')} +
                    </Button>
                  </div>

                  {/* Filter and View Toggle Row */}
                  <div className="flex items-center justify-between gap-2 flex-wrap pt-0.5">
                    {/* Filter controls */}
                    <div className="flex items-center gap-2 flex-wrap">
                      {/* Staff Filter */}
                      <Select value={upcomingStaffFilter} onValueChange={setUpcomingStaffFilter}>
                        <SelectTrigger className="h-8 text-xs w-[135px] border-2 border-slate-300 dark:border-slate-700 bg-background font-medium">
                          <div className="flex items-center gap-1.5 truncate">
                            <User className="w-3 h-3 text-indigo-500 shrink-0" />
                            <SelectValue placeholder="All Staff" />
                          </div>
                        </SelectTrigger>
                        <SelectContent className="border-2 border-slate-300 dark:border-slate-700">
                          <SelectItem value="all" className="text-xs font-bold">All Staff</SelectItem>
                          {employees.map((emp) => (
                            <SelectItem key={emp.id} value={emp.id} className="text-xs">
                              {emp.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>

                      {/* Booking Mode Filter */}
                      <Select value={upcomingModeFilter} onValueChange={setUpcomingModeFilter}>
                        <SelectTrigger className="h-8 text-xs w-[115px] border-2 border-slate-300 dark:border-slate-700 bg-background font-medium">
                          <div className="flex items-center gap-1.5 truncate">
                            <Layers className="w-3 h-3 text-indigo-500 shrink-0" />
                            <SelectValue placeholder="All Modes" />
                          </div>
                        </SelectTrigger>
                        <SelectContent className="border-2 border-slate-300 dark:border-slate-700">
                          <SelectItem value="all" className="text-xs font-bold">All Modes</SelectItem>
                          <SelectItem value="offline" className="text-xs">Offline</SelectItem>
                          <SelectItem value="online" className="text-xs">Online</SelectItem>
                          <SelectItem value="scheduled" className="text-xs">Scheduled</SelectItem>
                        </SelectContent>
                      </Select>

                      {/* Reset Button */}
                      {isUpcomingFiltered && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setUpcomingStaffFilter('all');
                            setUpcomingModeFilter('all');
                          }}
                          className="h-8 px-2 text-[11px] font-bold text-muted-foreground hover:text-indigo-600 dark:hover:text-indigo-400 flex items-center gap-1 shrink-0"
                          title="Reset Upcoming Filters"
                        >
                          <RotateCcw className="w-3 h-3 text-indigo-500" />
                          <span>Reset</span>
                        </Button>
                      )}
                    </div>

                    {/* Tomorrow / Next 7 Days Toggle */}
                    <div className="flex items-center rounded-lg border border-slate-300 dark:border-slate-700 bg-muted/50 p-0.5 text-xs shrink-0 ml-auto">
                      <button
                        type="button"
                        className={`px-2 py-0.5 rounded-md transition-all text-[11px] font-bold ${
                          upcomingViewMode === 'tomorrow'
                            ? 'bg-background text-foreground shadow-xs'
                            : 'text-muted-foreground hover:text-foreground'
                        }`}
                        onClick={() => setUpcomingViewMode('tomorrow')}
                      >
                        Tomorrow ({tomorrowsAppointments.length})
                      </button>
                      <button
                        type="button"
                        className={`px-2 py-0.5 rounded-md transition-all text-[11px] font-bold ${
                          upcomingViewMode === 'week'
                            ? 'bg-background text-foreground shadow-xs'
                            : 'text-muted-foreground hover:text-foreground'
                        }`}
                        onClick={() => setUpcomingViewMode('week')}
                      >
                        Next 7 Days ({sevenDaysAppointments.length})
                      </button>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="p-3 sm:p-4 pt-1 flex-1 flex flex-col">
                  {displayedUpcomingAppointments.length > 0 ? (
                    <>
                      {/* Compact appointment cards at every viewport size */}
                      <div className="space-y-2.5 flex-1">
                        {displayedUpcomingAppointments.map((apt) => {
                          const customer = customers.find(c => c.id === apt.customerId);
                          const employee = employees.find(e => e.id === apt.employeeId);
                          const serviceNames = apt.serviceIds
                            .map(id => services.find(s => s.id === id)?.name)
                            .filter(Boolean)
                            .join(', ');

                          const isCancelled = apt.status === 'cancelled';
                          const isNewCustomer = isAppointmentNewCustomer(apt, customers);
                          const customerName = customer?.name || apt.notes?.match(/Public Booking:\s*([^(]+)/)?.[1]?.trim() || 'Customer';
                          const customerPhone = customer?.phone || apt.notes?.match(/\(([^)]+)\)/)?.[1]?.trim() || '—';
                          const aptMode = getAppointmentBookingMode(apt);

                          return (
                            <div
                              key={apt.id}
                              onClick={() => handleOpenDetails(apt)}
                              className={`p-3 rounded-xl border transition-all cursor-pointer space-y-2.5 ${
                                isCancelled
                                  ? 'bg-rose-50/60 dark:bg-rose-950/30 border-rose-300 dark:border-rose-900'
                                  : 'bg-card border-slate-200 dark:border-slate-800 hover:border-indigo-500/50 shadow-2xs'
                              }`}
                              title="Click to view full appointment details"
                            >
                              {/* Top Row: Date/Time + Booking Mode + Status */}
                              <div className="flex items-center justify-between gap-1.5">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  {upcomingViewMode === 'week' && (
                                    <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                                      {format(new Date(`${apt.date}T00:00:00`), 'EEE, dd MMM')}
                                    </span>
                                  )}
                                  <div className="flex items-center gap-1 text-xs font-black text-foreground">
                                    <Clock className="w-3.5 h-3.5 text-indigo-500" />
                                    <span className={isCancelled ? 'line-through text-rose-600' : ''}>
                                      {apt.time}
                                    </span>
                                  </div>
                                  <span
                                    className={cn(
                                      "text-[9px] font-extrabold px-1.5 py-0.2 rounded uppercase shrink-0 tracking-wider",
                                      aptMode === 'online' ? "bg-sky-100 text-sky-800 dark:bg-sky-950/80 dark:text-sky-300 border border-sky-300 dark:border-sky-800" :
                                      aptMode === 'scheduled' ? "bg-purple-100 text-purple-800 dark:bg-purple-950/80 dark:text-purple-300 border border-purple-300 dark:border-purple-800" :
                                      "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 border border-slate-300 dark:border-slate-700"
                                    )}
                                  >
                                    {aptMode}
                                  </span>
                                </div>
                                <div className="shrink-0">{getStatusBadge(apt.status)}</div>
                              </div>

                              {/* Customer & Stylist */}
                              <div className="flex items-start justify-between gap-2 text-xs">
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="font-extrabold text-foreground truncate hover:text-indigo-500 transition-colors">
                                      {customerName}
                                    </span>
                                    {isNewCustomer && (
                                      <span className="inline-flex items-center px-1.5 py-0.2 rounded text-[9px] font-extrabold tracking-wider uppercase bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30 shrink-0">
                                        + NEW
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-[11px] text-muted-foreground mt-0.5 truncate">
                                    {serviceNames || 'Salon Service'}
                                  </div>
                                </div>
                                <div className="text-right text-[11px] shrink-0 text-muted-foreground">
                                  <div className="font-medium text-foreground">{employee?.name || 'Stylist'}</div>
                                  <div className="text-[10px] text-muted-foreground">{customerPhone}</div>
                                </div>
                              </div>

                              {/* Actions */}
                              <div className="flex items-center justify-end gap-1.5 pt-1 border-t border-slate-200 dark:border-slate-800 text-xs" onClick={(e) => e.stopPropagation()}>
                                {isNewCustomer && !isStaff && !isCancelled && (
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    className="h-7 text-[10px] px-2 font-bold shadow-2xs border-amber-400 dark:border-amber-700 text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setRegisteringAppointment(apt);
                                    }}
                                  >
                                    <UserPlus className="w-3 h-3 mr-0.5 text-amber-600 dark:text-amber-400" />
                                    + Customer
                                  </Button>
                                )}
                                {!isCancelled ? (
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    className="h-7 text-xs px-2.5 font-bold shadow-2xs border-slate-300 dark:border-slate-700 hover:border-amber-500 hover:text-amber-600 dark:hover:text-amber-400 bg-background"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleOpenDetails(apt);
                                    }}
                                  >
                                    Manage
                                  </Button>
                                ) : (
                                  <span className="text-[10px] font-bold text-rose-600 dark:text-rose-400 bg-rose-100 dark:bg-rose-900/40 px-2 py-0.5 rounded">
                                    Cancelled
                                  </span>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      {/* Legacy table retained only as an implementation reference; compact cards are used on desktop too. */}
                      <div className="hidden">
                        <table className="w-full text-xs text-left min-w-[500px]">
                        <thead>
                          <tr className="border-b-2 border-slate-300 dark:border-slate-700 text-foreground font-bold">
                            {upcomingViewMode === 'week' && <th className="py-2.5 px-2">Date</th>}
                            <th className="py-2.5 px-2">Time</th>
                            <th className="py-2.5 px-2">Customer & Phone</th>
                            <th className="py-2.5 px-2">Service(s)</th>
                            <th className="py-2.5 px-2">Stylist / Staff</th>
                            <th className="py-2.5 px-2 text-center">Status</th>
                            <th className="py-2.5 px-2 text-right">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                          {displayedUpcomingAppointments.map((apt) => {
                            const customer = customers.find(c => c.id === apt.customerId);
                            const employee = employees.find(e => e.id === apt.employeeId);
                            const serviceNames = apt.serviceIds
                              .map(id => services.find(s => s.id === id)?.name)
                              .filter(Boolean)
                              .join(', ');

                            const isCancelled = apt.status === 'cancelled';
                            const isNewCustomer = isAppointmentNewCustomer(apt, customers);
                            const customerName = customer?.name || apt.notes?.match(/Public Booking:\s*([^(]+)/)?.[1]?.trim() || 'Customer';
                            const customerPhone = customer?.phone || apt.notes?.match(/\(([^)]+)\)/)?.[1]?.trim() || '—';
                            const paymentInfo = getAppointmentPaymentInfo(apt, tallyItems);
                            const aptMode = getAppointmentBookingMode(apt);

                            return (
                              <tr 
                                key={apt.id} 
                                onClick={() => handleOpenDetails(apt)}
                                className={`transition-all border-b cursor-pointer ${
                                  isCancelled 
                                    ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-900 dark:text-rose-200 border-l-4 border-l-rose-500 hover:bg-rose-100/70' 
                                    : 'hover:bg-muted/70 hover:shadow-2xs'
                                }`}
                                title="Click to view full appointment details"
                              >
                                {upcomingViewMode === 'week' && (
                                  <td className="py-3 px-2 font-bold text-indigo-600 dark:text-indigo-400 whitespace-nowrap">
                                    {format(new Date(`${apt.date}T00:00:00`), 'EEE, dd MMM')}
                                  </td>
                                )}
                                <td className={`py-3 px-2 font-bold whitespace-nowrap ${isCancelled ? 'text-rose-700 dark:text-rose-300 line-through' : 'text-foreground'}`}>
                                  <div className="flex items-center gap-1.5">
                                    <Clock className="h-3.5 w-3.5 text-indigo-500 shrink-0" />
                                    <span>{apt.time}</span>
                                  </div>
                                </td>
                                <td className={`py-3 px-2 truncate max-w-[130px] ${isCancelled ? 'text-rose-900 dark:text-rose-200' : ''}`}>
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <p className="font-medium text-foreground text-xs truncate hover:underline hover:text-primary transition-colors" title={customerName}>{customerName}</p>
                                    {isNewCustomer && (
                                      <span className="inline-flex items-center px-1.5 py-0.2 rounded text-[9px] font-extrabold tracking-wider uppercase bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30 shrink-0">
                                        + NEW CUSTOMER
                                      </span>
                                    )}
                                    <span 
                                      className={cn(
                                        "text-[9px] font-extrabold px-1.5 py-0.2 rounded uppercase shrink-0 tracking-wider",
                                        aptMode === 'online' ? "bg-sky-100 text-sky-800 dark:bg-sky-950/80 dark:text-sky-300 border border-sky-300 dark:border-sky-800" :
                                        aptMode === 'scheduled' ? "bg-purple-100 text-purple-800 dark:bg-purple-950/80 dark:text-purple-300 border border-purple-300 dark:border-purple-800" :
                                        "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 border border-slate-300 dark:border-slate-700"
                                      )}
                                      title={`Booking Mode: ${aptMode}`}
                                    >
                                      {aptMode}
                                    </span>
                                  </div>
                                  <p className="text-[10px] text-muted-foreground truncate">{customerPhone}</p>
                                </td>
                                <td className={`py-3 px-2 truncate max-w-[110px] ${isCancelled ? 'text-rose-700 dark:text-rose-300 font-medium' : 'text-muted-foreground'}`} title={serviceNames || 'Salon Service'}>
                                  {serviceNames || 'Salon Service'}
                                </td>
                                <td className={`py-3 px-2 truncate max-w-[95px] ${isCancelled ? 'text-rose-700 dark:text-rose-300' : 'text-muted-foreground'}`} title={employee?.name || 'Stylist'}>
                                  {employee?.name || 'Stylist'}
                                </td>
                                <td className="py-3 px-2 text-center whitespace-nowrap">{getStatusBadge(apt.status)}</td>
                                <td className="py-3 px-2 text-right space-x-1 whitespace-nowrap">
                                  {isNewCustomer && !isStaff && !isCancelled && (
                                    <Button
                                      variant="outline"
                                      size="sm"
                                      className="h-7 text-[11px] px-2 font-bold whitespace-nowrap shadow-2xs border-amber-400 dark:border-amber-700 text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-900/40"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setRegisteringAppointment(apt);
                                      }}
                                      title="Register customer in salon database"
                                    >
                                      <UserPlus className="w-3 h-3 mr-1 text-amber-600 dark:text-amber-400" />
                                      Add Customer
                                    </Button>
                                  )}
                                  {!isCancelled ? (
                                    <Button
                                      variant="outline"
                                      size="sm"
                                      className="h-7 text-[11px] px-2.5 font-bold shadow-2xs border-slate-300 dark:border-slate-700 hover:border-amber-500 hover:text-amber-600 dark:hover:text-amber-400 bg-background"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleOpenDetails(apt);
                                      }}
                                    >
                                      Manage
                                    </Button>
                                  ) : (
                                    <span 
                                      className="text-[11px] font-bold text-rose-600 dark:text-rose-400 bg-rose-100 dark:bg-rose-900/40 px-2 py-0.5 rounded cursor-default"
                                      onClick={(e) => e.stopPropagation()}
                                    >
                                      Cancelled
                                    </span>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </>
                  ) : (
                    <div className="p-8 text-center space-y-3 flex-1 flex flex-col items-center justify-center my-auto">
                      <CalendarDays className="h-10 w-10 mx-auto text-muted-foreground/60" />
                      {isUpcomingFiltered ? (
                        <>
                          <p className="text-xs font-semibold text-foreground">
                            No upcoming appointments match the selected filters
                          </p>
                          <p className="text-[11px] text-muted-foreground max-w-xs">
                            Try switching to "All Staff" or "All Modes" to view all upcoming bookings.
                          </p>
                          <Button
                            variant="outline"
                            size="sm"
                            className="text-xs font-bold border-indigo-300 dark:border-indigo-700 text-indigo-700 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40"
                            onClick={() => {
                              setUpcomingStaffFilter('all');
                              setUpcomingModeFilter('all');
                            }}
                          >
                            <RotateCcw className="h-3 w-3 mr-1.5 text-indigo-500" />
                            Reset Filters
                          </Button>
                        </>
                      ) : (
                        <>
                          <p className="text-xs text-muted-foreground">
                            {upcomingViewMode === 'tomorrow'
                              ? `No appointments scheduled for ${isTodaySelected ? 'tomorrow' : format(tomorrow, "dd MMM yyyy")}`
                              : `No upcoming appointments scheduled over the next 7 days`}
                          </p>
                          <Button 
                            size="sm" 
                            className="text-xs bg-indigo-600 hover:bg-indigo-700 text-white font-bold" 
                            onClick={() => navigate(`${bookingBasePath}?date=${tomorrowDateKey}`)}
                          >
                            <Plus className="h-3.5 w-3.5 mr-1" /> Schedule for {isTodaySelected ? 'Tomorrow' : format(tomorrow, 'dd MMM')}
                          </Button>
                        </>
                      )}
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>

            {/* Row 1: Mobile Unified Appointments Card with 3 Sub-Tabs (<lg) */}
            <div className="block lg:hidden">
              <Card className="border-2 border-slate-300 dark:border-slate-700 shadow-md flex flex-col bg-card">
                {/* 3 Sub-tabs Navigation Bar */}
                <div className="p-2.5 pb-0">
                  <div className="p-1 bg-muted/80 rounded-xl border border-slate-300 dark:border-slate-700 flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setMobileAptSubTab('today')}
                      className={cn(
                        "flex-1 py-1.5 text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-1",
                        mobileAptSubTab === 'today'
                          ? "bg-amber-500 text-slate-950 shadow-xs"
                          : "text-muted-foreground hover:text-foreground hover:bg-muted"
                      )}
                    >
                      <Clock className="w-3.5 h-3.5 shrink-0" />
                      <span>Todays</span>
                      <span className={cn(
                        "text-[10px] px-1.5 py-0.2 rounded-full font-black shrink-0",
                        mobileAptSubTab === 'today' ? "bg-slate-950/20 text-slate-950" : "bg-amber-500/20 text-amber-700 dark:text-amber-300"
                      )}>
                        {todaysAppointments.length}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setMobileAptSubTab('tomorrow')}
                      className={cn(
                        "flex-1 py-1.5 text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-1",
                        mobileAptSubTab === 'tomorrow'
                          ? "bg-indigo-600 text-white shadow-xs"
                          : "text-muted-foreground hover:text-foreground hover:bg-muted"
                      )}
                    >
                      <CalendarDays className="w-3.5 h-3.5 shrink-0" />
                      <span>Tomorrow's</span>
                      <span className={cn(
                        "text-[10px] px-1.5 py-0.2 rounded-full font-black shrink-0",
                        mobileAptSubTab === 'tomorrow' ? "bg-white/25 text-white" : "bg-indigo-500/20 text-indigo-700 dark:text-indigo-300"
                      )}>
                        {displayedUpcomingAppointments.length}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setMobileAptSubTab('history')}
                      className={cn(
                        "flex-1 py-1.5 text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-1",
                        mobileAptSubTab === 'history'
                          ? "bg-purple-600 text-white shadow-xs"
                          : "text-muted-foreground hover:text-foreground hover:bg-muted"
                      )}
                    >
                      <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                      <span>History</span>
                      <span className={cn(
                        "text-[10px] px-1.5 py-0.2 rounded-full font-black shrink-0",
                        mobileAptSubTab === 'history' ? "bg-white/25 text-white" : "bg-purple-500/20 text-purple-700 dark:text-purple-300"
                      )}>
                        {historyAppointments.length}
                      </span>
                    </button>
                  </div>
                </div>

                {/* Sub-tab 1: Todays Appointments Content */}
                {mobileAptSubTab === 'today' && (
                  <>
                    <CardHeader className="p-3.5 pb-2 flex flex-col gap-2.5 border-b border-slate-200 dark:border-slate-800">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <CardTitle className="text-sm font-bold text-foreground flex items-center gap-1.5 truncate">
                            <Clock className="h-4 w-4 text-amber-500 shrink-0" />
                            <span className="truncate">
                              {isTodaySelected ? "Today's Appointments" : `Appointments • ${format(selectedDate, "dd MMM")}`}
                            </span>
                          </CardTitle>
                          <Badge variant="outline" className="text-[10px] bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800 font-bold shrink-0">
                            {todaysAppointments.length}
                            {isTodayFiltered && ` of ${allTodaysAppointments.length}`}
                          </Badge>
                        </div>
                        <Button 
                          variant="ghost" 
                          size="sm" 
                          className="text-xs text-primary font-bold hover:bg-muted shrink-0 h-7 px-2" 
                          onClick={() => navigate(bookingBasePath)}
                        >
                          View All →
                        </Button>
                      </div>

                      {/* Filter Controls Row */}
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Select value={todayStaffFilter} onValueChange={setTodayStaffFilter}>
                            <SelectTrigger 
                              className={cn(
                                "h-8 text-xs font-semibold rounded-lg border-2 border-slate-300 dark:border-slate-700 bg-background w-[130px]",
                                todayStaffFilter !== 'all' && "border-amber-500 text-amber-600 font-bold bg-amber-500/10"
                              )}
                            >
                              <div className="flex items-center gap-1.5 truncate">
                                <User className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                                <SelectValue placeholder="All Staff" />
                              </div>
                            </SelectTrigger>
                            <SelectContent className="border-2 border-slate-300 dark:border-slate-700">
                              <SelectItem value="all" className="text-xs font-bold">All Staff</SelectItem>
                              {employees.map((emp) => (
                                <SelectItem key={emp.id} value={emp.id} className="text-xs">
                                  {emp.name}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>

                          <Select value={todayModeFilter} onValueChange={setTodayModeFilter}>
                            <SelectTrigger 
                              className={cn(
                                "h-8 text-xs font-semibold rounded-lg border-2 border-slate-300 dark:border-slate-700 bg-background w-[115px]",
                                todayModeFilter !== 'all' && "border-amber-500 text-amber-600 font-bold bg-amber-500/10"
                              )}
                            >
                              <div className="flex items-center gap-1.5 truncate">
                                <Layers className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                                <SelectValue placeholder="All Modes" />
                              </div>
                            </SelectTrigger>
                            <SelectContent className="border-2 border-slate-300 dark:border-slate-700">
                              <SelectItem value="all" className="text-xs font-bold">All Modes</SelectItem>
                              <SelectItem value="offline" className="text-xs">Offline</SelectItem>
                              <SelectItem value="online" className="text-xs">Online</SelectItem>
                              <SelectItem value="scheduled" className="text-xs">Scheduled</SelectItem>
                            </SelectContent>
                          </Select>

                          {isTodayFiltered && (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                setTodayStaffFilter('all');
                                setTodayModeFilter('all');
                              }}
                              className="h-8 px-2 text-[11px] font-bold text-muted-foreground hover:text-amber-600 flex items-center gap-1 shrink-0"
                            >
                              <RotateCcw className="w-3 h-3 text-amber-500" />
                              <span>Reset</span>
                            </Button>
                          )}
                        </div>
                      </div>
                    </CardHeader>
                    <CardContent className="p-3 pt-2">
                      {todaysAppointments.length > 0 ? (
                        <div className="space-y-2.5">
                          {todaysAppointments.map((apt) => {
                            const customer = customers.find(c => c.id === apt.customerId);
                            const employee = employees.find(e => e.id === apt.employeeId);
                            const serviceNames = apt.serviceIds
                              .map(id => services.find(s => s.id === id)?.name)
                              .filter(Boolean)
                              .join(', ');
                            const isCancelled = apt.status === 'cancelled';
                            const isNewCustomer = isAppointmentNewCustomer(apt, customers);
                            const customerName = customer?.name || apt.notes?.match(/Public Booking:\s*([^(]+)/)?.[1]?.trim() || 'Customer';
                            const customerPhone = customer?.phone || apt.notes?.match(/\(([^)]+)\)/)?.[1]?.trim() || '';
                            const paymentInfo = getAppointmentPaymentInfo(apt, tallyItems);
                            const aptMode = getAppointmentBookingMode(apt);

                            return (
                              <div
                                key={apt.id}
                                onClick={() => handleOpenDetails(apt)}
                                className={cn(
                                  "p-3 rounded-xl border transition-all cursor-pointer space-y-2.5",
                                  isCancelled
                                    ? 'bg-rose-50/60 dark:bg-rose-950/30 border-rose-300 dark:border-rose-900'
                                    : 'bg-card border-slate-200 dark:border-slate-800 hover:border-amber-500/50 shadow-2xs'
                                )}
                              >
                                <div className="flex items-center justify-between gap-1.5">
                                  <div className="flex items-center gap-1.5">
                                    <span className={`text-xs font-black ${isCancelled ? 'line-through text-rose-600' : 'text-foreground'}`}>
                                      {apt.time}
                                    </span>
                                    <span
                                      className={cn(
                                        "text-[9px] font-extrabold px-1.5 py-0.2 rounded uppercase shrink-0 tracking-wider",
                                        aptMode === 'online' ? "bg-sky-100 text-sky-800 dark:bg-sky-950/80 dark:text-sky-300 border border-sky-300 dark:border-sky-800" :
                                        aptMode === 'scheduled' ? "bg-purple-100 text-purple-800 dark:bg-purple-950/80 dark:text-purple-300 border border-purple-300 dark:border-purple-800" :
                                        "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 border border-slate-300 dark:border-slate-700"
                                      )}
                                    >
                                      {aptMode}
                                    </span>
                                  </div>
                                  <div className="shrink-0">{getStatusBadge(apt.status)}</div>
                                </div>

                                <div className="flex items-start justify-between gap-2 text-xs">
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      <span className="font-extrabold text-foreground truncate hover:text-amber-500 transition-colors">
                                        {customerName}
                                      </span>
                                      {isNewCustomer && (
                                        <span className="inline-flex items-center px-1.5 py-0.2 rounded text-[9px] font-extrabold tracking-wider uppercase bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30 shrink-0">
                                          + NEW
                                        </span>
                                      )}
                                    </div>
                                    <div className="text-[11px] text-muted-foreground mt-0.5 truncate">
                                      {serviceNames || 'Haircut'}
                                    </div>
                                  </div>
                                  <div className="text-right text-[11px] shrink-0 text-muted-foreground">
                                    <div className="font-medium text-foreground">{employee?.name || 'Stylist'}</div>
                                  </div>
                                </div>

                                <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-200 dark:border-slate-800 text-xs">
                                  <div className="text-[11px] font-bold">
                                    {paymentInfo.isPaid ? (
                                      <span className="text-emerald-600 dark:text-emerald-400">Paid</span>
                                    ) : (
                                      <span className="text-amber-600 dark:text-amber-400">₹{paymentInfo.pendingAmount} Pending</span>
                                    )}
                                  </div>

                                  <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                                    {isNewCustomer && !isStaff && !isCancelled && (
                                      <Button
                                        variant="outline"
                                        size="sm"
                                        className="h-7 text-[10px] px-2 font-bold shadow-2xs border-amber-400 text-amber-800 bg-amber-50 dark:bg-amber-950/40"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setRegisteringAppointment(apt);
                                        }}
                                      >
                                        <UserPlus className="w-3 h-3 mr-0.5 text-amber-600" />
                                        + Customer
                                      </Button>
                                    )}
                                    {!isCancelled ? (
                                      paymentInfo.isPaid ? (
                                        <Button
                                          variant="outline"
                                          size="sm"
                                          className="h-7 text-xs px-2.5 font-bold shadow-2xs border-emerald-300 text-emerald-700 bg-emerald-50/50"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            handleOpenDetails(apt);
                                          }}
                                        >
                                          Manage
                                        </Button>
                                      ) : (
                                        <Button
                                          variant="outline"
                                          size="sm"
                                          className="h-7 text-xs px-2 font-bold shadow-2xs border-amber-300 text-amber-800 bg-amber-50/60 hover:bg-amber-100"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            setSelectedAppointment({
                                              id: apt.id,
                                              customerName,
                                              customerPhone,
                                              amount: paymentInfo.pendingAmount
                                            });
                                            setPaymentDialogOpen(true);
                                          }}
                                        >
                                          Pay / Edit Price
                                        </Button>
                                      )
                                    ) : (
                                      <span className="text-[10px] font-bold text-rose-600 bg-rose-100 px-2 py-0.5 rounded">
                                        Cancelled
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="p-8 text-center space-y-3">
                          <Calendar className="h-9 w-9 mx-auto text-muted-foreground/60" />
                          <p className="text-xs text-muted-foreground">
                            {isTodaySelected ? "No appointments scheduled for today" : `No appointments for ${format(selectedDate, "dd MMM")}`}
                          </p>
                          <Button 
                            size="sm" 
                            className="text-xs bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold" 
                            onClick={() => navigate(`${bookingBasePath}?date=${selectedDateKey}`)}
                          >
                            <Plus className="h-3.5 w-3.5 mr-1" /> Add Appointment
                          </Button>
                        </div>
                      )}
                    </CardContent>
                  </>
                )}

                {/* Sub-tab 2: Tomorrow's Appointments Content */}
                {mobileAptSubTab === 'tomorrow' && (
                  <>
                    <CardHeader className="p-3.5 pb-2 flex flex-col gap-2.5 border-b border-slate-200 dark:border-slate-800">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <CardTitle className="text-sm font-bold text-foreground flex items-center gap-1.5 truncate">
                            <CalendarDays className="h-4 w-4 text-indigo-500 shrink-0" />
                            <span className="truncate">Upcoming Appointments</span>
                          </CardTitle>
                          <Badge variant="outline" className="text-[10px] bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800 font-bold shrink-0">
                            {format(tomorrow, "dd MMM")}
                          </Badge>
                        </div>
                        <Button 
                          variant="ghost" 
                          size="sm" 
                          className="text-xs text-primary font-bold hover:bg-muted shrink-0 h-7 px-2" 
                          onClick={() => navigate(`${bookingBasePath}?date=${tomorrowDateKey}`)}
                        >
                          Book +
                        </Button>
                      </div>

                      {/* Filters & View Mode Toggle */}
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                        <div className="flex items-center gap-1.5">
                          <Select value={upcomingStaffFilter} onValueChange={setUpcomingStaffFilter}>
                            <SelectTrigger className="h-8 text-xs w-[125px] border-2 border-slate-300 dark:border-slate-700 bg-background font-medium">
                              <div className="flex items-center gap-1.5 truncate">
                                <User className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                                <SelectValue placeholder="All Staff" />
                              </div>
                            </SelectTrigger>
                            <SelectContent className="border-2 border-slate-300 dark:border-slate-700">
                              <SelectItem value="all" className="text-xs font-bold">All Staff</SelectItem>
                              {employees.map((emp) => (
                                <SelectItem key={emp.id} value={emp.id} className="text-xs">
                                  {emp.name}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>

                          <div className="flex items-center rounded-lg border border-slate-300 dark:border-slate-700 bg-muted/50 p-0.5 text-xs">
                            <button
                              type="button"
                              className={cn(
                                "px-2 py-0.5 rounded text-[11px] font-bold transition-all",
                                upcomingViewMode === 'tomorrow' ? "bg-background text-foreground shadow-2xs" : "text-muted-foreground"
                              )}
                              onClick={() => setUpcomingViewMode('tomorrow')}
                            >
                              Tomorrow
                            </button>
                            <button
                              type="button"
                              className={cn(
                                "px-2 py-0.5 rounded text-[11px] font-bold transition-all",
                                upcomingViewMode === 'week' ? "bg-background text-foreground shadow-2xs" : "text-muted-foreground"
                              )}
                              onClick={() => setUpcomingViewMode('week')}
                            >
                              7 Days
                            </button>
                          </div>
                        </div>
                      </div>
                    </CardHeader>
                    <CardContent className="p-3 pt-2">
                      {displayedUpcomingAppointments.length > 0 ? (
                        <div className="space-y-2.5">
                          {displayedUpcomingAppointments.map((apt) => {
                            const customer = customers.find(c => c.id === apt.customerId);
                            const employee = employees.find(e => e.id === apt.employeeId);
                            const serviceNames = apt.serviceIds
                              .map(id => services.find(s => s.id === id)?.name)
                              .filter(Boolean)
                              .join(', ');
                            const isCancelled = apt.status === 'cancelled';
                            const isNewCustomer = isAppointmentNewCustomer(apt, customers);
                            const customerName = customer?.name || apt.notes?.match(/Public Booking:\s*([^(]+)/)?.[1]?.trim() || 'Customer';
                            const customerPhone = customer?.phone || apt.notes?.match(/\(([^)]+)\)/)?.[1]?.trim() || '—';
                            const aptMode = getAppointmentBookingMode(apt);

                            return (
                              <div
                                key={apt.id}
                                onClick={() => handleOpenDetails(apt)}
                                className={cn(
                                  "p-3 rounded-xl border transition-all cursor-pointer space-y-2.5",
                                  isCancelled
                                    ? 'bg-rose-50/60 dark:bg-rose-950/30 border-rose-300 dark:border-rose-900'
                                    : 'bg-card border-slate-200 dark:border-slate-800 hover:border-indigo-500/50 shadow-2xs'
                                )}
                              >
                                <div className="flex items-center justify-between gap-1.5">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    {upcomingViewMode === 'week' && (
                                      <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                                        {format(new Date(`${apt.date}T00:00:00`), 'EEE, dd MMM')}
                                      </span>
                                    )}
                                    <div className="flex items-center gap-1 text-xs font-black text-foreground">
                                      <Clock className="w-3.5 h-3.5 text-indigo-500" />
                                      <span className={isCancelled ? 'line-through text-rose-600' : ''}>
                                        {apt.time}
                                      </span>
                                    </div>
                                    <span
                                      className={cn(
                                        "text-[9px] font-extrabold px-1.5 py-0.2 rounded uppercase shrink-0 tracking-wider",
                                        aptMode === 'online' ? "bg-sky-100 text-sky-800 dark:bg-sky-950/80 dark:text-sky-300 border border-sky-300 dark:border-sky-800" :
                                        aptMode === 'scheduled' ? "bg-purple-100 text-purple-800 dark:bg-purple-950/80 dark:text-purple-300 border border-purple-300 dark:border-purple-800" :
                                        "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 border border-slate-300 dark:border-slate-700"
                                      )}
                                    >
                                      {aptMode}
                                    </span>
                                  </div>
                                  <div className="shrink-0">{getStatusBadge(apt.status)}</div>
                                </div>

                                <div className="flex items-start justify-between gap-2 text-xs">
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      <span className="font-extrabold text-foreground truncate hover:text-indigo-500 transition-colors">
                                        {customerName}
                                      </span>
                                      {isNewCustomer && (
                                        <span className="inline-flex items-center px-1.5 py-0.2 rounded text-[9px] font-extrabold tracking-wider uppercase bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30 shrink-0">
                                          + NEW
                                        </span>
                                      )}
                                    </div>
                                    <div className="text-[11px] text-muted-foreground mt-0.5 truncate">
                                      {serviceNames || 'Salon Service'}
                                    </div>
                                  </div>
                                  <div className="text-right text-[11px] shrink-0 text-muted-foreground">
                                    <div className="font-medium text-foreground">{employee?.name || 'Stylist'}</div>
                                    <div className="text-[10px] text-muted-foreground">{customerPhone}</div>
                                  </div>
                                </div>

                                <div className="flex items-center justify-end gap-1.5 pt-1 border-t border-slate-200 dark:border-slate-800 text-xs" onClick={(e) => e.stopPropagation()}>
                                  {!isCancelled ? (
                                    <Button
                                      variant="outline"
                                      size="sm"
                                      className="h-7 text-xs px-2.5 font-bold shadow-2xs border-slate-300 dark:border-slate-700 hover:border-amber-500 hover:text-amber-600 bg-background"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleOpenDetails(apt);
                                      }}
                                    >
                                      Manage
                                    </Button>
                                  ) : (
                                    <span className="text-[10px] font-bold text-rose-600 bg-rose-100 px-2 py-0.5 rounded">
                                      Cancelled
                                    </span>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="p-8 text-center space-y-3">
                          <CalendarDays className="h-9 w-9 mx-auto text-muted-foreground/60" />
                          <p className="text-xs text-muted-foreground">
                            {upcomingViewMode === 'tomorrow'
                              ? `No appointments for ${format(tomorrow, "dd MMM")}`
                              : `No upcoming appointments over next 7 days`}
                          </p>
                          <Button 
                            size="sm" 
                            className="text-xs bg-indigo-600 hover:bg-indigo-700 text-white font-bold" 
                            onClick={() => navigate(`${bookingBasePath}?date=${tomorrowDateKey}`)}
                          >
                            <Plus className="h-3.5 w-3.5 mr-1" /> Schedule Appointment
                          </Button>
                        </div>
                      )}
                    </CardContent>
                  </>
                )}

                {/* Sub-tab 3: History Appointments Content */}
                {mobileAptSubTab === 'history' && (
                  <>
                    <CardHeader className="p-3.5 pb-2 flex flex-col gap-2.5 border-b border-slate-200 dark:border-slate-800">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <CardTitle className="text-sm font-bold text-foreground flex items-center gap-1.5 truncate">
                            <RotateCcw className="h-4 w-4 text-purple-500 shrink-0" />
                            <span className="truncate">Appointment History</span>
                          </CardTitle>
                          <Badge variant="outline" className="text-[10px] bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border-purple-200 dark:border-purple-800 font-bold shrink-0">
                            {historyAppointments.length} Total
                          </Badge>
                        </div>
                        <Button 
                          variant="ghost" 
                          size="sm" 
                          className="text-xs text-primary font-bold hover:bg-muted shrink-0 h-7 px-2" 
                          onClick={() => navigate(bookingBasePath)}
                        >
                          View Full →
                        </Button>
                      </div>
                    </CardHeader>
                    <CardContent className="p-3 pt-2">
                      {historyAppointments.length > 0 ? (
                        <div className="space-y-2.5">
                          {historyAppointments.slice(0, 15).map((apt) => {
                            const customer = customers.find(c => c.id === apt.customerId);
                            const employee = employees.find(e => e.id === apt.employeeId);
                            const serviceNames = apt.serviceIds
                              .map(id => services.find(s => s.id === id)?.name)
                              .filter(Boolean)
                              .join(', ');
                            const isCancelled = apt.status === 'cancelled';
                            const isNewCustomer = isAppointmentNewCustomer(apt, customers);
                            const customerName = customer?.name || apt.notes?.match(/Public Booking:\s*([^(]+)/)?.[1]?.trim() || 'Customer';
                            const paymentInfo = getAppointmentPaymentInfo(apt, tallyItems);
                            const aptMode = getAppointmentBookingMode(apt);

                            return (
                              <div
                                key={apt.id}
                                onClick={() => handleOpenDetails(apt)}
                                className={cn(
                                  "p-3 rounded-xl border transition-all cursor-pointer space-y-2",
                                  isCancelled
                                    ? 'bg-rose-50/60 dark:bg-rose-950/30 border-rose-300 dark:border-rose-900'
                                    : 'bg-card border-slate-200 dark:border-slate-800 hover:border-purple-500/50 shadow-2xs'
                                )}
                              >
                                <div className="flex items-center justify-between gap-1.5">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800">
                                      {apt.date ? format(new Date(`${apt.date}T00:00:00`), 'dd MMM') : 'Past'}
                                    </span>
                                    <span className={`text-xs font-black ${isCancelled ? 'line-through text-rose-600' : 'text-foreground'}`}>
                                      {apt.time}
                                    </span>
                                    <span
                                      className={cn(
                                        "text-[9px] font-extrabold px-1.5 py-0.2 rounded uppercase shrink-0 tracking-wider",
                                        aptMode === 'online' ? "bg-sky-100 text-sky-800 dark:bg-sky-950/80 dark:text-sky-300 border border-sky-300 dark:border-sky-800" :
                                        aptMode === 'scheduled' ? "bg-purple-100 text-purple-800 dark:bg-purple-950/80 dark:text-purple-300 border border-purple-300 dark:border-purple-800" :
                                        "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 border border-slate-300 dark:border-slate-700"
                                      )}
                                    >
                                      {aptMode}
                                    </span>
                                  </div>
                                  <div className="shrink-0">{getStatusBadge(apt.status)}</div>
                                </div>

                                <div className="flex items-start justify-between gap-2 text-xs">
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      <span className="font-extrabold text-foreground truncate hover:text-purple-500 transition-colors">
                                        {customerName}
                                      </span>
                                      {isNewCustomer && (
                                        <span className="inline-flex items-center px-1.5 py-0.2 rounded text-[9px] font-extrabold tracking-wider uppercase bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30 shrink-0">
                                          + NEW
                                        </span>
                                      )}
                                    </div>
                                    <div className="text-[11px] text-muted-foreground mt-0.5 truncate">
                                      {serviceNames || 'Haircut'}
                                    </div>
                                  </div>
                                  <div className="text-right text-[11px] shrink-0 text-muted-foreground">
                                    <div className="font-medium text-foreground">{employee?.name || 'Stylist'}</div>
                                  </div>
                                </div>

                                <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-200 dark:border-slate-800 text-xs">
                                  <div className="text-[11px] font-bold">
                                    {paymentInfo.isPaid ? (
                                      <span className="text-emerald-600 dark:text-emerald-400 font-extrabold">Paid ₹{apt.total || 0}</span>
                                    ) : isCancelled ? (
                                      <span className="text-rose-500">Cancelled</span>
                                    ) : (
                                      <span className="text-amber-600 dark:text-amber-400">₹{paymentInfo.pendingAmount} Pending</span>
                                    )}
                                  </div>

                                  <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                                    <Button
                                      variant="outline"
                                      size="sm"
                                      className="h-7 text-xs px-2.5 font-bold shadow-2xs border-slate-300 dark:border-slate-700 hover:border-purple-500 hover:text-purple-600 bg-background"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleOpenDetails(apt);
                                      }}
                                    >
                                      Manage
                                    </Button>
                                  </div>
                                </div>
                              </div>
                            );
                          })}

                          {historyAppointments.length > 15 && (
                            <Button
                              variant="outline"
                              size="sm"
                              className="w-full text-xs font-bold text-primary mt-2"
                              onClick={() => navigate(bookingBasePath)}
                            >
                              View All {historyAppointments.length} History Appointments →
                            </Button>
                          )}
                        </div>
                      ) : (
                        <div className="p-8 text-center space-y-3">
                          <RotateCcw className="h-9 w-9 mx-auto text-muted-foreground/60" />
                          <p className="text-xs text-muted-foreground">No historical appointments recorded</p>
                        </div>
                      )}
                    </CardContent>
                  </>
                )}
              </Card>
            </div>

          </TabsContent>

          {/* Tab: Customer Orders Management (Only on Admin Dashboard) */}
          {isAdmin && (
            <TabsContent value="orders" className="space-y-6">
              <Card className="border-2 border-slate-300 dark:border-slate-700 shadow-md bg-card">
                <CardHeader className="p-3.5 sm:p-5 pb-3 border-b border-slate-200 dark:border-slate-800">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <Package className="h-5 w-5 text-amber-500 shrink-0" />
                      <div>
                        <CardTitle className="text-base sm:text-lg font-bold text-foreground">
                          Customer Store Orders
                        </CardTitle>
                        <CardDescription className="text-xs text-muted-foreground">
                          Manage online orders and delivery fulfillment from customer store
                        </CardDescription>
                      </div>
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => navigate('/admin/store')}
                      className="text-xs font-bold border-amber-300 dark:border-amber-700 text-amber-700 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/40 self-start sm:self-auto"
                    >
                      <Store className="w-3.5 h-3.5 mr-1.5" />
                      Manage Store & Products →
                    </Button>
                  </div>

                  {/* Status filters mirror the Store → Customer Orders workflow. */}
                  <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pt-3 pb-1">
                    {[
                      { id: 'all', label: 'All', count: orderCounts.all, color: 'text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 border-slate-300' },
                      { id: 'pending', label: 'Pending', count: orderCounts.pending, color: 'text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40 border-amber-300' },
                      { id: 'accepted', label: 'Accepted', count: orderCounts.accepted, color: 'text-violet-600 dark:text-violet-400 bg-violet-50 dark:bg-violet-950/40 border-violet-300' },
                      { id: 'processing', label: 'Processing', count: orderCounts.processing, color: 'text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/40 border-blue-300' },
                      { id: 'ready_for_pickup', label: 'Ready for Pickup', count: orderCounts.ready_for_pickup, color: 'text-teal-600 dark:text-teal-400 bg-teal-50 dark:bg-teal-950/40 border-teal-300' },
                      { id: 'completed', label: 'Completed', count: orderCounts.completed, color: 'text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300' },
                      { id: 'cancelled', label: 'Cancelled', count: orderCounts.cancelled, color: 'text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 border-rose-300' },
                    ].map((tab) => {
                      const isActive = orderStatusFilter === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setOrderStatusFilter(tab.id as typeof orderStatusFilter)}
                          className={cn(
                            "px-3 py-1.5 rounded-lg text-xs font-bold transition-all shrink-0 flex items-center gap-1.5 border",
                            isActive
                              ? "bg-amber-500 text-slate-950 border-amber-500 shadow-xs"
                              : "bg-background text-muted-foreground border-slate-300 dark:border-slate-700 hover:bg-muted"
                          )}
                        >
                          <span>{tab.label}</span>
                          <span
                            className={cn(
                              "text-[10px] font-black px-1.5 py-0.2 rounded-full",
                              isActive ? "bg-slate-950/20 text-slate-950" : tab.color
                            )}
                          >
                            {tab.count}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </CardHeader>

                <CardContent className="p-3.5 sm:p-5">
                  {filteredOrders.length === 0 ? (
                    <div className="text-center py-12 border-2 border-dashed border-slate-300 dark:border-slate-700 rounded-xl p-8 bg-muted/20">
                      <Package className="h-10 w-10 text-muted-foreground mx-auto mb-2 opacity-60" />
                      <h3 className="font-bold text-foreground text-sm">
                        {orderStatusFilter === 'all' ? 'No Customer Orders Found' : `No ${orderStatusFilter.toUpperCase()} Orders Found`}
                      </h3>
                      <p className="text-xs text-muted-foreground mt-1 max-w-sm mx-auto">
                        {orderStatusFilter === 'all' 
                          ? 'Orders placed by customers on the public store will automatically appear here in real-time.' 
                          : `There are currently no orders with "${orderStatusFilter}" status.`}
                      </p>
                      {orderStatusFilter !== 'all' && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setOrderStatusFilter('all')}
                          className="mt-3 text-xs font-bold border-amber-300 text-amber-700 hover:bg-amber-50"
                        >
                          View All Orders ({orderCounts.all})
                        </Button>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-3.5">
                      {filteredOrders.map((order) => {
                        const statusBadgeStyle = 
                          order.orderStatus === 'completed' ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 border-emerald-300' :
                          order.orderStatus === 'accepted' ? 'bg-violet-100 text-violet-800 dark:bg-violet-950/60 dark:text-violet-300 border-violet-300' :
                          order.orderStatus === 'ready_for_pickup' ? 'bg-teal-100 text-teal-800 dark:bg-teal-950/60 dark:text-teal-300 border-teal-300' :
                          order.orderStatus === 'processing' ? 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300 border-blue-300' :
                          order.orderStatus === 'cancelled' ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300 border-rose-300' :
                          'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border-amber-300';

                        const statusLabel = order.orderStatus === 'pending' ? 'ORDER PENDING' :
                          order.orderStatus === 'accepted' ? 'ORDER ACCEPTED' :
                          order.orderStatus === 'ready_for_pickup' ? 'READY FOR PICKUP' :
                          order.orderStatus === 'processing' ? 'PROCESSING' :
                          order.orderStatus === 'completed' ? 'COMPLETED' : 'ORDER CANCELLED';

                        return (
                          <div
                            key={order.id}
                            className="rounded-xl border-2 border-slate-200 dark:border-slate-800 bg-card overflow-hidden shadow-2xs hover:border-amber-500/40 transition-all"
                          >
                            {/* Order Card Header */}
                            <div className="p-3 sm:p-4 bg-muted/30 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                              <div className="flex items-center gap-2.5 min-w-0">
                                <Badge variant="outline" className="font-mono font-extrabold text-xs bg-background shrink-0">
                                  {order.orderNumber}
                                </Badge>
                                <div className="min-w-0">
                                  <h4 className="font-bold text-sm text-foreground truncate">{order.customerName}</h4>
                                  <p className="text-[11px] text-muted-foreground truncate">
                                    {order.customerPhone} • {order.orderDate}
                                  </p>
                                </div>
                              </div>

                              <div className="flex items-center gap-2 self-end sm:self-auto shrink-0">
                                <Badge className={cn('text-xs font-bold px-2 py-0.5 border', statusBadgeStyle)}>
                                  {order.orderStatus === 'ready_for_pickup'
                                    ? 'READY FOR PICKUP'
                                    : order.orderStatus === 'accepted'
                                      ? 'ORDER ACCEPTED'
                                      : order.orderStatus.toUpperCase()}
                                </Badge>

                                {/* Status Update Dropdown */}
                                <Select 
                                  value={order.orderStatus} 
                                  disabled={updatingStoreOrderId === order.id}
                                  onValueChange={async (val: StoreOrder['orderStatus']) => {
                                    setUpdatingStoreOrderId(order.id);
                                    try {
                                      await updateOrderStatus(order.id, val);
                                      toast.success(`Updated order #${order.orderNumber} to "${val.toUpperCase()}".`);
                                    } catch (error) {
                                      toast.error(error instanceof Error ? error.message : 'Failed to update order status.');
                                    } finally {
                                      setUpdatingStoreOrderId(null);
                                    }
                                  }}
                                >
                                  <SelectTrigger className="h-8 text-xs w-[150px] font-semibold bg-background border-slate-300 dark:border-slate-700">
                                    <SelectValue placeholder="Status" />
                                  </SelectTrigger>
                                  <SelectContent className="border-2 border-slate-300 dark:border-slate-700">
                                    <SelectItem value="pending" className="text-xs font-bold text-amber-600">Order Pending</SelectItem>
                                    <SelectItem value="accepted" className="text-xs font-bold text-violet-600">Order Accepted</SelectItem>
                                    <SelectItem value="processing" className="text-xs font-bold text-blue-600">Processing</SelectItem>
                                    <SelectItem value="ready_for_pickup" className="text-xs font-bold text-teal-600">Ready for Pickup</SelectItem>
                                    <SelectItem value="completed" className="text-xs font-bold text-emerald-600">Completed</SelectItem>
                                    <SelectItem value="cancelled" className="text-xs font-bold text-rose-600">Order Cancelled</SelectItem>
                                  </SelectContent>
                                </Select>
                              </div>
                            </div>

                            {/* Order Content: Purchased Items */}
                            <div className="p-3 sm:p-4 space-y-2.5">
                              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                                {order.items.map((item, idx) => (
                                  <div key={idx} className="py-2 first:pt-0 last:pb-0 flex items-center justify-between gap-2 text-xs">
                                    <div className="flex items-center gap-2.5 min-w-0">
                                      <img 
                                        src={item.productImage} 
                                        alt={item.productName} 
                                        className="w-10 h-10 rounded-lg object-cover border bg-muted shrink-0"
                                        onError={(e) => {
                                          (e.target as HTMLElement).style.display = 'none';
                                        }}
                                      />
                                      <div className="min-w-0">
                                        <p className="font-bold text-foreground text-xs truncate">{item.productName}</p>
                                        <p className="text-[11px] text-muted-foreground">Qty: {item.quantity} × ₹{item.price.toLocaleString('en-IN')}</p>
                                      </div>
                                    </div>
                                    <span className="font-extrabold text-foreground shrink-0">₹{(item.price * item.quantity).toLocaleString('en-IN')}</span>
                                  </div>
                                ))}
                              </div>

                              {/* Order Delivery & Payment Footer */}
                              <div className="pt-2.5 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs bg-muted/20 p-2.5 rounded-lg">
                                <div>
                                  <span className="text-[10px] text-muted-foreground block font-medium">Delivery</span>
                                  <span className="font-bold text-foreground flex items-center gap-1 mt-0.5">
                                    {order.deliveryType === 'delivery' ? <Truck className="h-3.5 w-3.5 text-amber-500 shrink-0" /> : <MapPin className="h-3.5 w-3.5 text-blue-500 shrink-0" />}
                                    {order.deliveryType === 'delivery' ? 'Home Delivery' : 'Salon Pickup'}
                                  </span>
                                  {order.address && <p className="text-[11px] text-muted-foreground line-clamp-1 mt-0.5" title={order.address}>{order.address}</p>}
                                </div>

                                <div>
                                  <span className="text-[10px] text-muted-foreground block font-medium">Payment</span>
                                  <div className="flex items-center gap-1.5 mt-0.5">
                                    <span className="font-bold text-foreground uppercase">{order.paymentMethod}</span>
                                    <Badge variant="outline" className={cn("text-[10px] py-0 px-1.5 font-bold", order.paymentStatus === 'completed' ? "bg-emerald-50 text-emerald-600 border-emerald-200" : "bg-amber-50 text-amber-600 border-amber-200")}>
                                      {order.paymentStatus}
                                    </Badge>
                                  </div>
                                </div>

                                <div className="sm:text-right">
                                  <span className="text-[10px] text-muted-foreground block font-medium">Total Amount</span>
                                  <span className="font-black text-amber-600 dark:text-amber-400 text-sm sm:text-base">₹{order.totalAmount.toLocaleString('en-IN')}</span>
                                </div>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </CardContent>
              </Card>
            </TabsContent>
          )}

          {/* Transactions */}
          <TabsContent value="transactions" className="space-y-6">
            <TransactionsTab enableStoreTransactions={isAdmin} />
          </TabsContent>

          {/* Attendance */}
          <TabsContent value="attendance" className="space-y-6">
            <React.Suspense fallback={<div role="status" className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">Loading attendance…</div>}>
              <AttendanceManagement />
            </React.Suspense>
          </TabsContent>

          {/* Download Data */}
          <TabsContent value="download" className="space-y-6">
            <DownloadDataTab enableStoreReport={isAdmin} />
          </TabsContent>
        </Tabs>
      </div>

      {/* Payment Dialog */}
      {selectedAppointment && (
        <PaymentDialog
          open={paymentDialogOpen}
          onOpenChange={setPaymentDialogOpen}
          amount={selectedAppointment.amount}
          appointmentTotal={appointments.find(a => a.id === selectedAppointment.id)?.total}
          originalTotal={appointments.find(a => a.id === selectedAppointment.id)?.originalTotal}
          alreadyPaid={Number(appointments.find(a => a.id === selectedAppointment.id)?.paidAmount || 0)}
          onAdjustFinalPrice={async (finalTotal, reason) => {
            const appointment = appointments.find(a => a.id === selectedAppointment.id);
            if (!appointment) throw new Error('Refresh this appointment before changing its price.');
            await adjustFinalPrice(appointment.id, finalTotal, appointment.total, reason);
            setSelectedAppointment(current => current?.id === appointment.id
              ? { ...current, amount: Math.max(0, finalTotal - Number(appointment.paidAmount || 0)) } : current);
          }}
          customerPhone={selectedAppointment.customerPhone}
          customerId={appointments.find(a => a.id === selectedAppointment.id)?.customerId}
          customerName={selectedAppointment.customerName}
          currentServiceIds={appointments.find(a => a.id === selectedAppointment.id)?.serviceIds}
          currentEmployeeId={appointments.find(a => a.id === selectedAppointment.id)?.employeeId}
          onBookNextAppointment={async (nextData) => {
            if (isStaffSlotBooked(appointments, nextData.employeeId, nextData.date, nextData.time)) {
              const staffName = employees.find(e => e.id === nextData.employeeId)?.name || 'Selected staff member';
              toast.error(`${staffName} is already booked at ${nextData.time} on ${format(new Date(nextData.date), 'dd MMM yyyy')}. Please select another time slot.`);
              return;
            }

            const newApt = {
              id: `apt-${Date.now()}`,
              customerId: nextData.customerId || appointments.find(a => a.id === selectedAppointment.id)?.customerId || '',
              employeeId: nextData.employeeId,
              serviceIds: nextData.serviceIds,
              date: nextData.date,
              time: nextData.time,
              status: 'scheduled' as const,
              bookingMode: 'scheduled' as const,
              paymentStatus: 'pending' as const,
              paidAmount: 0,
              total: nextData.total,
              notes: nextData.notes || `Next appointment for ${selectedAppointment.customerName}`,
              createdAt: new Date().toISOString()
            };
            addAppointment(newApt);
            toast.success(`Next appointment scheduled for ${selectedAppointment.customerName} on ${format(new Date(nextData.date), 'dd MMM yyyy')}!`);
          }}
          onCancelAppointment={async (): Promise<void> => {
            const appointment = appointments.find(item => item.id === selectedAppointment.id);
            if (!appointment) throw new Error('Appointment not found. Refresh and try again.');
            if (Number(appointment.paidAmount || 0) > 0 || appointment.paymentReconciliationRequired) {
              throw new Error('Review the payment and any refund before cancelling this appointment.');
            }
            await updateAppointment(appointment.id, { status: 'cancelled' });
            toast.success('Appointment cancelled.');
          }}
          onPaymentComplete={async (method: PaymentMethod | 'pending', upiTransactionId?: string, _pendingAmount?: number, requestId?: string, collectedAmount?: number): Promise<void> => {
            const appointment = appointments.find(item => item.id === selectedAppointment.id);
            if (!appointment || !requestId) throw new Error('Refresh the appointment before recording payment.');
            await collectAppointmentPayment({ appointmentId: appointment.id, method, requestId,
              amount: method === 'pending' ? 0 : collectedAmount ?? selectedAppointment.amount,
              expectedPaid: Number(appointment.paidAmount || 0), upiReference: upiTransactionId });
            toast.success(method === 'pending' ? 'Outstanding balance recorded.' : 'Payment receipt saved.');
          }}
        />
      )}

      {/* Appointment Details Modal protected by Error Boundary */}
      <ModalErrorBoundary key={detailsAppointment?.id || 'none'} isOpen={detailsModalOpen} onClose={() => setDetailsModalOpen(false)}>
        <AppointmentDetailsModal
          open={detailsModalOpen}
          onOpenChange={setDetailsModalOpen}
          appointment={detailsAppointment}
          onPayClick={(apt) => {
            const customer = customers.find(c => c.id === apt.customerId);
            const customerName = customer?.name || apt.notes?.match(/Public Booking:\s*([^(]+)/)?.[1]?.trim() || 'Customer';
            const customerPhone = customer?.phone || apt.notes?.match(/\(([^)]+)\)/)?.[1]?.trim() || '';
            const paymentInfo = getAppointmentPaymentInfo(apt, tallyItems);
            setSelectedAppointment({
              id: apt.id,
              customerName,
              customerPhone,
              amount: paymentInfo.pendingAmount
            });
            setPaymentDialogOpen(true);
          }}
        />
      </ModalErrorBoundary>

      {/* Register Customer Modal */}
      <RegisterCustomerModal
        appointment={registeringAppointment}
        open={Boolean(registeringAppointment)}
        onOpenChange={(open) => {
          if (!open) setRegisteringAppointment(null);
        }}
      />
    </div>
  );
};

export default Dashboard;
